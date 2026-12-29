// Gesamtdurchlauf über alle Systeme zugleich:  npm run gesamtsim -- 12000 [Startzahl]
// Dieselben Spieler suchen Ranglistenspiele, spielen Karriere, Turniere, private Lobbys, Duell und Straße, trainieren, kaufen ein, ziehen sich um, holen Belohnungen ab, bilden Gruppen, schreiben,
// öffnen zweite Fenster, verlieren die Verbindung und löschen ihr Profil. Dazwischen vergehen Tage und Saisons, und der Server stürzt mitten in der Arbeit ab.
// Nebenher führt die Simulation ein eigenes Kassenbuch: Matches, XP, Rangspiele und Münzen jedes Profils müssen am Ende genau dazu passen, auch nach jedem Absturz.
// Echter Servercode mit echten Dateien und vorgestellter Uhr, aber ohne Netz. Die einzelnen Systeme prüfen cupsim, socialsim, seasonsim und careersim genauer; hier geht es um das Zusammenspiel.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Rooms } from '../server/rooms.js';
import { Profiles } from '../server/profiles.js';
import { SHOP, WARE, START } from '../shared/shop.js';
import { PASS, keyOf, passOf, stepOf } from '../shared/season.js';
import { DRILLS } from '../shared/training.js';
import { ROOM_MODES } from '../shared/street.js';
import { spot } from '../shared/cup.js';
import { playDrill, SKILLS } from './drillbots.js';

const STEPS = +process.argv[2] || 6000, SEED = +process.argv[3] || 1, N = 18, root = mkdtempSync(path.join(tmpdir(), 'ka-gesamt-')), DAY = 864e5;
let seed = SEED * 2654435761 >>> 0, clock = 1.8e12, life = 0, step = 0; const rnd = () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, any = l => l[Math.floor(rnd() * l.length)], maybe = p => rnd() < p;
const real = Date.now; Date.now = () => clock; const breathe = () => new Promise(setImmediate), count = {}, note = (k, n = 1) => { count[k] = (count[k] || 0) + n; }, errors = [];

// ---------- Kassenbuch: was jedes Profil haben muss, mitgeschrieben an der Tür zu server/profiles.js ----------
const blank = () => ({ ids: new Set(), rank: new Set(), xp: 0, coins: START, open: 0 }), books = new Map(), book = pid => books.get(pid) || (books.set(pid, blank()), books.get(pid)), pending = new Map();
function watch(profiles) {
  let alive = true; const wrap = (name, after) => { const f = profiles[name].bind(profiles); profiles[name] = (pid, ...a) => { const b = book(pid); b.open++; return f(pid, ...a).then(q => { if (alive) { b.open--; try { after?.(pid, q, a); } catch (e) { errors.push(`${name} ${pid.slice(0, 6)}: ${e.message}`); } } return q; }, e => { if (alive) b.open--; throw e; }); }; };
  wrap('record', (pid, q, [, res]) => { const b = book(pid), l = q.last; assert.ok(q.ok, 'gespeichert'); if (b.ids.has(res.id)) return assert.ok(!l, 'nie doppelt gebucht'); if (!l && booting) return void booting.add(pid); assert.ok(l, 'jedes Ergebnis zählt einmal'); b.ids.add(res.id); if (l.rk) b.rank.add(res.id); b.xp += l.s.xp + (l.car?.xp || 0); b.coins += l.c.n + (l.car ? l.car.coins + l.car.up : 0); note(l.cup === 1 ? 'Turnierbelohnung' : 'Matchbuchung'); if (l.car?.end) note('Ligasaison beendet'); });
  wrap('train', (pid, q) => { if (!q.run) return; const b = book(pid); b.xp += q.run.xp; b.coins += q.run.coins + q.run.up; note('Training gebucht'); }); wrap('buy', (_, q) => note(q.no ? 'Kauf abgelehnt' : 'Kauf')); wrap('redeem', (_, q) => { if (q.took.length) note('Belohnung abgeholt', q.took.length); }); wrap('career'); wrap('outfit'); wrap('wear');
  const remove = profiles.remove.bind(profiles); profiles.remove = pid => { book(pid).dying = 1; return remove(pid); }; wrap('remove', pid => { note('Profil gelöscht'); const o = book(pid).open; books.set(pid, { ...blank(), open: o }); });
  const all = profiles.book.bind(profiles); profiles.book = (id, list) => { pending.set(id, list); return all(id, list).then(d => { if (alive) pending.delete(id); return d; }); }; return () => { alive = false; };
}
/** Passt ein Profil zum Kassenbuch und zu sich selbst? */
function audit(pid, p) {
  const b = book(pid), n = Object.values(p.m).reduce((s, g) => s + g.n, 0), paid = SHOP.filter(w => !w.ach && p.own[w.id]), cups = [...b.ids].filter(i => i.endsWith('-c')).length;
  assert.equal(n, b.ids.size - cups, 'Matches in der Statistik'); assert.equal(p.cup.n, cups, 'Turniere'); assert.equal(p.r['1'].n + p.r['2'].n, b.rank.size, 'Rangspiele'); assert.equal(p.xp, b.xp, 'XP'); assert.equal(p.coins.in, b.coins, 'eingenommene Münzen');
  sane(p, paid);
}
function sane(p, paid = SHOP.filter(w => !w.ach && p.own[w.id])) {
  assert.equal(p.coins.out, paid.reduce((s, w) => s + w.cost, 0), 'jeder Gegenstand aus dem Shop ist bezahlt, kein bezahlter fehlt'); assert.equal(p.coins.b, p.coins.in - p.coins.out); assert.ok(p.coins.b >= 0); for (const g of Object.values(p.m)) assert.equal(g.w + g.l, g.n);
  for (const i of p.s.got) assert.ok(i <= stepOf(p.s.xp) && p.own[keyOf(passOf(p.s.n)[i - 1])], 'abgeholt heißt im Inventar'); for (const e of p.past) for (let i = 0; i < stepOf(e.xp); i++) assert.ok(p.own[keyOf(passOf(e.n)[i])], 'Belohnungen vergangener Saisons sind da');
  for (const k in p.own) { const w = WARE.get(k); assert.ok(!w?.ach || p.ach[w.ach], 'Belohnung nur mit Erfolg'); }
}

// ---------- Spieler ----------
class Player {
  constructor(i) { Object.assign(this, { i, name: 'P' + i, key: Profiles.newKey(), net: '10.2.' + (i >> 1), got: {}, tapes: [] }); this.pid = Profiles.id(this.key); this.eq = 0; }
  connect(rooms, token = this.token) {
    const got = this.got = {}, send = (k, d) => { got[k] = d; if (k === 'err') note('abgewiesen'); if (k === 'start') note('Anpfiff erhalten'); if (k === 'note' && /zählt nicht/.test(d)) note(/Fenster/.test(d) ? 'nicht gezählt, zwei Fenster' : 'nicht gezählt, nur zugeschaut'); if (k === 'abort') { if (/gelöscht/.test(d)) note('Match endet, weil das Profil gelöscht wurde'); else errors.push('Match abgebrochen: ' + d); } if (k === 'gear') this.eq = d.at; if (k === 'train') this.drill(d); if (k === 'cup' && d?.code) this.cup = d.code; }; send.raw = t => { got.st = t; return true; }; send.close = () => { if (this.c?.send === send) this.c = null; };
    this.c = rooms.attach(send, token, this.key, this.net); this.token = got.hi.token; note(got.hi.resumed ? 'wieder eingestiegen' : 'verbunden'); rooms.handle(this.c, 'social', { a: 'hello', ...this.id }); rooms.handle(this.c, 'chat', { a: 'hello' });
  }
  get id() { return { name: this.name, look: this.look, kit: this.kit || 0, nr: 1 + this.i, eq: this.eq }; }
  drill(d) { if (d.a === 'go') { const r = playDrill(d.id, d.seed, any(Object.values(SKILLS))); this.tapes.push({ c: this.c, t: d.t, d: r.tape, due: clock + r.ticks * 1000 / 60 }); } else if (d.a === 'no') { note('Training abgelehnt: ' + d.why); if (!['old', 'fast'].includes(d.why)) errors.push('Training abgelehnt: ' + d.why); } }
}
const players = Array.from({ length: N }, (_, i) => new Player(i)); for (const i of [0, 1, 2]) { const t = new Player(i); t.key = players[i].key; t.pid = players[i].pid; t.name = players[i].name; t.twin = 1; players.push(t); }      // drei haben dasselbe Profil zusätzlich in einem zweiten Fenster offen
let silence, booting = null;      // booting: wessen Buchung beim Neustart schon im Profil stand, obwohl der alte Server sie nicht mehr bestätigen konnte
async function boot(dir) {
  const log = (...a) => { const t = a.map(x => x?.stack || String(x)).join(' '); if (/^Journal unlesbar \S+\.neu /.test(t)) note('halb geschriebenes Journal verworfen'); else if (a.some(x => x instanceof Error) || /Fehler|nicht|besch|unlesbar/.test(t)) errors.push(t); else if (/nachgebucht/.test(t)) note('nach Absturz nachgebucht'); }, profiles = new Profiles({ dir, keep: true, log }), at = n => ({ dir: path.join(dir, n) });
  const rooms = new Rooms({ countdownMs: 200, versusMs: 300, log, profiles, cups: { ...at('.turniere'), callMs: 60000, fullMs: 3000, restartMs: 60000 }, social: { ...at('.freunde'), offMs: 3000 }, chat: at('.chat'), guard: at('.schutz'), season: at('.saison') }); await profiles.open(); silence = watch(profiles); await Promise.all([rooms.cups.open(), rooms.social.open(), rooms.chat.open(), rooms.guard.open(), rooms.seasons.open()]); return rooms;
}
const quiet = async rooms => { await rooms.shop.flush(); while (rooms.profiles.jobs.size || rooms.profiles.busy.size) await breathe(); await breathe(); };

function act(rooms, p) {
  const c = p.c, x = rnd(), say = (k, d = {}) => rooms.handle(c, k, d), o = any(players.filter(q => q.pid !== p.pid)), tag = rooms.profiles.tag(o.pid), social = (a, d) => say('social', { a, ...p.id, ...d }); if (maybe(0.5)) p.look = undefined;
  if (x < 0.16) { note('Suche'); say('seek', { mode: any(['1', '1', '2']), ...p.id }); } else if (x < 0.17) say('unseek');
  else if (x < 0.27) { const m = any(['1', '2']); note('Karriere'); say('career', { a: maybe(0.25) ? 'new' : 'play', mode: m, ...p.id }); }
  else if (x < 0.33) { say('join', { kind: 'create', mode: any(ROOM_MODES), ...p.id }); note('Lobby'); if (maybe(0.5)) say('set', { bots: 1, ready: 1 }); } else if (x < 0.41) { const r = any([...rooms.rooms.values()].filter(q => !q.quick && !q.match)); if (r) { say('join', { kind: 'code', code: r.code, ...p.id }); say('set', { ready: 1 }); } }
  else if (x < 0.46) say('join', { kind: 'quick', mode: any(['duel', 's1', 's2']), ...p.id }); else if (x < 0.5) say('set', { ready: 1 }); else if (x < 0.53) say('start');
  else if (x < 0.545) say('cup', { a: 'new', mode: any(['1', '2']), size: 4, open: 1, solo: 1, title: 'Probe', ...p.id }); else if (x < 0.6) { const t = any([...rooms.cups.active].filter(q => q.st === 'join')); if (t) say('cup', { a: 'join', code: t.code, solo: 1, ...p.id }); } else if (x < 0.615) { const t = rooms.cups.engaged(p.pid); if (t) say('cup', { a: maybe(0.7) ? 'start' : 'quit', code: t.code }); }
  else if (x < 0.64) { if (!p.tapes.length) say('train', { a: 'new', id: any(DRILLS).id }); }
  else if (x < 0.7) { const b = p.got.me?.coins.b || 0, w = any(maybe(0.8) ? SHOP.filter(q => q.cost && q.cost <= b) : SHOP); if (w) for (let k = maybe(0.2) ? 3 : 1; k--;) say('shop', { a: 'buy', id: w.id, cost: maybe(0.95) ? w.cost : 1 }); }
  else if (x < 0.74) { const own = Object.keys(p.got.me?.own || {}).filter(k => k.startsWith('kit:')); p.kit = own.length ? +any(own).slice(4) : any([0, 1, 2, 18]); p.look = p.got.me?.gear?.look?.map((v, i) => (i < 4 && maybe(0.3) ? Math.floor(rnd() * 4) : v)); say('set', { look: p.look, kit: p.kit, nr: 1 + p.i }); }
  else if (x < 0.77) say('season', { a: 'take', step: maybe(0.5) ? 'all' : 1 + Math.floor(rnd() * 9) }); else if (x < 0.775) say('title', { id: any(['', 'neu', 'profi']) }); else if (x < 0.79) say('top', { mode: any(['1', '2']), page: 'me' });
  else if (x < 0.82) social('ask', { id: tag }); else if (x < 0.85) { if (p.got.social?.in.length) social('yes', { id: any(p.got.social.in).id }); } else if (x < 0.87) { const f = p.got.social?.friends.filter(q => q.s !== 'off'); if (f?.length) social('inv', { id: any(f).id, kind: maybe(0.7) ? 'group' : 'lobby' }); } else if (x < 0.89) { if (p.got.invites?.in.length) social('take', { inv: any(p.got.invites.in).inv }); }
  else if (x < 0.905) social('group', { do: 'go', what: maybe(0.7) ? 'rank' : 'lobby', mode: any(['2', 's2']) }); else if (x < 0.915) social('group', { do: 'leave' }); else if (x < 0.935) { const l = p.got.chats?.list; if (l?.length) say('chat', { a: 'say', chat: any(l).chat, x: 'Hallo ' + step, c: 'ges' + String(step).padStart(8, '0') }); }
  else if (x < 0.95) say('leave'); else if (x < 0.952) { say('wipe'); social('hello', { name: '' }); for (const q of players) if (q.pid === p.pid) q.anon = 1; } else if (x < 0.975) { rooms.detach(c); p.c = null; if (maybe(0.3)) p.token = ''; }
}
/** Was immer gelten muss */
function rules(rooms) {
  const all = [...rooms.rooms.values()], seats = all.flatMap(r => r.members), live = r => r.match && r.match.ph !== 'end'; assert.equal(new Set(seats).size, seats.length, 'höchstens ein Raum je Verbindung'); for (const r of all) { assert.ok(r.members.length > 0 && r.members.length <= rooms.size(r), 'kein leerer und kein überfüllter Raum'); for (const c of r.members) { assert.equal(c.room, r); assert.ok(!c.ticket || r.seek === c.ticket, 'nie Suche und anderer Raum zugleich'); } }
  const rated = [...all.filter(r => r.ranked && (!r.played || live(r))).flatMap(r => r.members.map(c => c.pid)), ...[...rooms.queue.tickets].flatMap(t => t.members.map(c => c.pid))]; assert.equal(new Set(rated).size, rated.length, 'je Profil nur eine Suche oder ein Ranglistenspiel');
  const cars = all.filter(r => r.car && live(r)).map(r => r.members[0].pid); assert.equal(new Set(cars).size, cars.length, 'je Profil nur ein Ligaspiel'); const cup = all.filter(r => r.cup && live(r)).flatMap(r => r.members.map(c => c.pid)); assert.equal(new Set(cup).size, cup.length, 'je Profil nur ein Turniermatch');
  for (const [k, c] of rooms.tokens) { assert.equal(c.token, k); assert.ok(c.send || c.room || c.ticket, 'keine vergessene Verbindung: ' + c.trail); }
}

let dir = path.join(root, '0'), rooms = await boot(dir), crashes = 0, checks = 0, seen = new Set(); const kinds = {}; for (const p of players) p.connect(rooms);
const kind = r => (r.car ? 'Karriere' : r.cup ? 'Turnier' : r.ranked ? 'Rangliste' : r.quick ? 'Schnellsuche' : 'Lobby') + ' ' + r.mode;
/** Ein Schritt der Zeit. busy: Handeln die Spieler von sich aus? */
async function turn(busy) {
  step++; clock += Math.floor(rnd() * 900); if (busy) for (let k = 0; k < 2; k++) { const p = any(players); if (!p.c) { if (maybe(0.4)) p.connect(rooms); } else act(rooms, p); } if (busy && maybe(0.0012)) { clock += any([DAY / 2, DAY, 3 * DAY, 12 * DAY]); note('Zeitsprung'); }
  for (const q of players) { if (!q.c) continue; if (q.anon && maybe(busy ? 0.1 : 1)) { q.anon = 0; rooms.handle(q.c, 'social', { a: 'hello', ...q.id }); } const k = q.got.seek; if (k?.st === 'found' && !k.me && maybe(0.7)) rooms.handle(q.c, 'accept', { id: k.id, yes: maybe(0.95) ? 1 : 0 }); const t = rooms.cups.engaged(q.pid), at = t?.st === 'play' && spot(t.rounds, rooms.cups.seat(t, q.pid).i); if (at && !at.out && ['call', 'live'].includes(at.m.st) && !q.twin && !(q.c.room?.cup) && maybe(0.2)) rooms.handle(q.c, 'cup', { a: 'ready', code: t.code, ...q.id }); for (const e of [...q.tapes]) if (e.c !== q.c) q.tapes.splice(q.tapes.indexOf(e), 1); else if (clock > e.due) { q.tapes.splice(q.tapes.indexOf(e), 1); rooms.handle(q.c, 'train', { a: 'end', t: e.t, n: 0, d: e.d, z: 1 }); } }
  for (let k = 0; k < 3; k++) { clock += 150; rooms.tick(0.02, clock); } if (step % 3 === 0) await breathe();
  for (const r of rooms.rooms.values()) if (r.match && r.match.ph !== 'end') { if (!seen.has(r.id + r.code)) { seen.add(r.id + r.code); kinds[kind(r)] = (kinds[kind(r)] || 0) + 1; } if (maybe(busy ? 0.05 : 0.3)) { const m = r.match, w = maybe(0.5) ? 0 : 1; for (const c of r.members) if (c.send && maybe(0.85)) rooms.handle(c, 'in', { list: Array.from({ length: 200 }, (_, i) => ({ n: i + 1, x: 1 })) }); m.time = 60 + rnd() * 240; m.ph = 'play'; m.sc = w ? [1, 3] : [3, 1]; for (const [j, q] of m.p.entries()) if (q.team === w) m.tally[j].g = 1 + Math.floor(rnd() * 2); m.tl = 0.01; } } else if (r.match) for (const q of [...r.members]) if (q.send && maybe(0.4)) rooms.handle(q, 'back', { ready: busy && maybe(0.3) ? 1 : 0 });
  assert.deepEqual(errors, []); rules(rooms);
}
async function audits() { await quiet(rooms); for (const pid of new Set(players.map(p => p.pid))) { const p = await rooms.profiles.peek(pid); audit(pid, p); checks++; const l = players.filter(q => q.pid === pid && q.c); if (l.length === 1) { const me = l[0].got.me; for (const k of ['xp', 'coins', 'own', 's', 'r', 'm', 'tr']) assert.deepEqual(me[k], p[k], `Anzeige im Browser stimmt (${k})`); } } }
/** Absturz: Dateien so, wie sie in diesem Augenblick liegen. Was fertig gemeldet war, muss da sein; ein angefangenes Match steht bei allen Beteiligten oder bei keinem. */
async function crash() {
  silence(); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40); const old = rooms, half = new Map(pending), open = new Set([...books].filter(([, b]) => b.open).map(([k]) => k)); dir = path.join(root, String(++life)); cpSync(path.join(root, String(life - 1)), dir, { recursive: true });
  for (const [, w] of old.shop.wait) clearTimeout(w.timer); clearInterval(old.profiles.timer); for (const q of players) { q.c = null; q.token = ''; q.tapes = []; } rooms = null; pending.clear(); booting = new Set(); for (const l of half.values()) for (const e of l) open.add(e.pid); rooms = await boot(dir); await quiet(rooms); for (const pid of booting) { if (!open.has(pid)) errors.push('Buchung ohne Beleg vor dem Absturz'); open.add(pid); } booting = null; crashes++;
  for (const [id, list] of half) { note('Buchung mitten im Absturz'); const has = []; for (const e of list) { const p = await rooms.profiles.peek(e.pid); if (!book(e.pid).dying && !book(e.pid).ids.has(e.res.id)) has.push(p.seen.includes(e.res.id)); } assert.ok(has.every(v => v === has[0]), `Match ${id} nur bei einem Teil der Spieler gebucht`); }
  for (const pid of new Set(players.map(p => p.pid))) { const p = await rooms.profiles.peek(pid), b = book(pid); if (!open.has(pid)) { audit(pid, p); checks++; continue; } sane(p); if (b.dying && !p.reg && !p.since) { note('Absturz mitten im Löschen'); books.set(pid, blank()); continue; } assert.ok(p.xp >= b.xp, 'nichts Bestätigtes verloren'); for (const i of p.seen) b.ids.add(i); const n = Object.values(p.m).reduce((s, g) => s + g.n, 0); books.set(pid, resync(p, b, n)); }
  for (const q of players) if (maybe(0.85)) q.connect(rooms);
}
/** Nach einem Absturz mitten in einer Buchung gilt der gespeicherte Stand als neuer Ausgangspunkt */
function resync(p, b, n) { const ids = new Set(b.ids), c = [...ids].filter(i => i.endsWith('-c')).length; assert.equal(n, ids.size - c, 'Matches nach dem Absturz'); assert.equal(p.cup.n, c, 'Turniere nach dem Absturz'); const rank = new Set(b.rank); while (rank.size < p.r['1'].n + p.r['2'].n) rank.add('nach' + rank.size); return { ids, rank, xp: p.xp, coins: p.coins.in, open: 0 }; }

for (let i = 0; i < STEPS; i++) { await turn(true); if (i % 40 === 39) { await rooms.shop.flush(); await audits(); } if (maybe(0.003)) await crash(); }
// Ausklang: Niemand fängt Neues an, alles Laufende geht zu Ende. Danach darf niemand festhängen: Jeder kommt in jede Spielart.
for (let i = 0; i < 1500; i++) await turn(false); await audits(); for (const p of players) { if (!p.c) p.connect(rooms); rooms.handle(p.c, 'social', { a: 'group', do: 'leave' }); rooms.handle(p.c, 'leave'); } clock += 40 * 60000; for (let k = 0; k < 20; k++) { clock += 500; rooms.tick(0.01, clock); await breathe(); }
assert.equal(rooms.rooms.size, 0, 'keine Räume übrig'); assert.equal(rooms.queue.tickets.size, 0); for (const p of players.filter(q => !q.twin)) { const say = (k, d) => rooms.handle(p.c, k, { ...p.id, ...d }), wait = async (f, t) => { for (let k = 0; k < 400 && !f(); k++) { clock += 100; rooms.tick(0.01, clock); await breathe(); } assert.ok(f(), `${p.name}: ${t} (${JSON.stringify([p.got.err, p.got.career, p.got.note])})`); }; p.got.start = null; say('career', { a: 'new', mode: '1' }); await quiet(rooms); say('career', { a: 'play', mode: '1' }); await wait(() => p.got.start, 'Ligaspiel startet'); p.got.start = null; say('leave'); await quiet(rooms); say('join', { kind: 'create', mode: 's1' }); say('set', { bots: 1, ready: 1 }); say('start'); await wait(() => p.got.start, 'Straßenspiel startet'); say('leave'); }
const free = players.filter(q => !q.twin && !rooms.cups.playing(q.pid)); for (const p of free) { p.got.start = null; rooms.handle(p.c, 'seek', { mode: '1', ...p.id }); } for (let k = 0; k < 4000 && free.filter(p => p.got.start).length < free.length - 1; k++) { clock += 200; rooms.tick(0.01, clock); for (const p of free) if (p.got.seek?.st === 'found' && !p.got.seek.me) rooms.handle(p.c, 'accept', { id: p.got.seek.id, yes: 1 }); await breathe(); } const ranked = free.filter(p => p.got.start).length; assert.ok(ranked >= 2, 'Rangliste findet noch Gegner');
await audits(); await crash(); await quiet(rooms); assert.deepEqual(errors, []); Date.now = real;
console.log(`${STEPS} Schritte mit ${N} Spielern (3 davon mit zwei Fenstern), Startzahl ${SEED}: keine Regel verletzt. ${crashes} Abstürze, ${checks} Profile mit dem Kassenbuch verglichen, danach fanden ${ranked} von ${free.length} noch ein Ranglistenspiel.`); console.log('Matches: ' + Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(' · ')); console.log(Object.entries(count).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(' · '));
for (let k = 0; k < 5; k++) try { rmSync(root, { recursive: true, force: true }); break; } catch { await new Promise(r => setTimeout(r, 300)); } process.exit(0);
