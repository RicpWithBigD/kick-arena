// Zufallssimulation der sozialen Funktionen:  node tools/socialsim.js [Schritte] [Startzahl]
// Viele Spieler fragen an, blockieren, laden ein, bilden Gruppen, suchen, verlieren die Verbindung; dazwischen stürzt der Server ab und startet neu.
// Sie schreiben sich dabei direkt, in Gruppen und in Lobbys: Jede ankommende Nachricht wird darauf geprüft, ob der Empfänger sie in diesem Moment bekommen durfte.
// Nach jedem Schritt werden die Regeln geprüft, nach jedem Absturz der gespeicherte Stand. Echte Räume und Warteschlange, aber keine echten Verbindungen.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Rooms } from '../server/rooms.js';
import { Profiles } from '../server/profiles.js';

const STEPS = +process.argv[2] || 6000, SEED = +process.argv[3] || 1, N = 16, root = mkdtempSync(path.join(tmpdir(), 'ka-sim-'));
let seed = SEED * 2654435761 >>> 0, clock = 1.8e12, life = 0; const rnd = () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, any = l => l[Math.floor(rnd() * l.length)];
const real = Date.now; Date.now = () => clock; const count = {}, note = k => { count[k] = (count[k] || 0) + 1; };

class Player {
  constructor(i) { this.name = 'P' + i; this.key = Profiles.newKey(); this.pid = Profiles.id(this.key); this.net = '10.1.' + i; }
  connect(rooms) { const got = this.got = {}, send = (k, d) => { got[k] = d; if (k === 'pals') for (const p of d) { const f = got.social?.friends.find(q => q.id === p.id); if (f) Object.assign(f, p); } if (k === 'err') note('abgewiesen'); if (k === 'msg') this.heard(rooms, d); if (k === 'chatno') note('Chat abgewiesen'); }; send.raw = () => true; send.close = () => { this.c = null; }; this.c = rooms.attach(send, this.token, this.key, this.net); this.token = got.hi.token; this.tell(rooms, 'hello'); rooms.handle(this.c, 'chat', { a: 'hello' }); }
  /** Darf ich diese Nachricht gerade bekommen? */
  heard(rooms, d) {
    const s = rooms.social, o = players.find(q => rooms.profiles.tag(q.pid) === d.m.f); note('Nachricht ' + d.k); assert.ok(o && o !== this); assert.ok(!s.friends.barred(this.pid, o.pid), 'nichts von Blockierten'); if (d.k === 'd') assert.ok(s.friends.friends(this.pid, o.pid), 'direkt nur unter Freunden');
    else if (d.k === 'g') assert.ok(s.group.get(this.pid) && s.group.get(this.pid) === s.group.get(o.pid), 'nur in derselben Gruppe'); else assert.ok(this.c.room && !this.c.room.quick && this.c.room.members.some(q => q.pid === o.pid), 'nur in derselben Lobby'); if (rnd() < 0.8) rooms.handle(this.c, 'chat', { a: 'at', chat: d.chat, [rnd() < 0.5 ? 'got' : 'read']: d.m.n });
  }
  tell(rooms, a, d) { rooms.handle(this.c, 'social', { a, name: this.name, ...d }); }
}
const players = Array.from({ length: N }, (_, i) => new Player(i)), errors = [];
async function boot(dir) {
  const log = (...a) => { const t = a.map(x => x?.stack || String(x)).join(' '); if (/Fehler|nicht|besch/.test(t)) errors.push(t); }, rooms = new Rooms({ countdownMs: 200, versusMs: 300, log, profiles: new Profiles({ log }), social: { dir, offMs: 3000, leadMs: 9000, partyMs: 40000, inviteMs: 20000 }, chat: { dir: path.join(dir, 'chat') } }); await rooms.social.open(); await rooms.chat.open(); assert.equal(rooms.social.friends.fault, undefined); assert.ok(rooms.chat.store.loaded); return rooms;
}
/** Was immer gelten muss */
function rules(rooms) {
  const s = rooms.social, f = s.friends, q = rooms.queue; for (const [a, p] of f.people) { for (const b of p.f.keys()) { assert.ok(f.of(b).f.has(a), 'Freundschaft auf beiden Seiten'); assert.ok(!f.barred(a, b), 'nie befreundet und blockiert'); assert.ok(!p.o.has(b) && !p.i.has(b), 'keine Anfrage unter Freunden'); } for (const b of p.o.keys()) assert.ok(f.of(b).i.has(a)); for (const b of p.i.keys()) assert.ok(f.of(b).o.has(a)); }
  const g = [...s.groups].flatMap(x => x.m.map(p => p.pid)); assert.equal(new Set(g).size, g.length, 'höchstens eine Gruppe'); assert.equal(s.group.size, g.length); for (const x of s.groups) { assert.ok(x.m.length > 0 && x.m.length <= 4 && x.m.some(p => p.pid === x.lead)); for (const p of x.m) assert.equal(s.group.get(p.pid), x); }
  const seats = [...rooms.rooms.values()].flatMap(r => r.members); assert.equal(new Set(seats).size, seats.length, 'höchstens ein Raum'); for (const r of rooms.rooms.values()) { assert.ok(r.members.length <= rooms.size(r)); for (const p of r.members) assert.equal(p.room, r); }
  const t = [...q.tickets].flatMap(x => x.members.map(p => p.pid)); assert.equal(new Set(t).size, t.length, 'höchstens ein Suchauftrag'); for (const r of rooms.rooms.values()) if (r.ranked) assert.equal(new Set(r.members.map(p => p.pid)).size, r.members.length);
  for (const v of s.invites.values()) assert.notEqual(v.from, v.to);
  const c = rooms.chat; c.sync(clock); for (const g of s.groups) if (g.chat) assert.deepEqual(c.store.active(c.store.threads.get(g.chat)).sort(), g.m.map(q => q.pid).sort(), 'Gruppenchat = Gruppe'); for (const th of c.store.threads.values()) { assert.ok(th.l.length <= 200); if (th.k !== 'd' && !c.live.has(th.id)) assert.equal(c.store.active(th).length, 0, 'beendeter Chat ohne Mitglieder'); }
}
/** Was die Spieler sehen, stimmt mit dem Server überein */
function screens(rooms) {
  for (const p of players) if (p.c && !(p.c.room?.match && p.c.room.match.ph !== 'end')) {
    const f = rooms.social.friends, seen = p.got.social; assert.deepEqual(seen.friends.map(x => x.id).sort(), [...f.of(p.pid).f.keys()].map(b => rooms.profiles.tag(b)).sort(), 'Freundesliste'); assert.equal(seen.in.length, f.inbox(p.pid).length); for (const x of seen.friends) { const o = players.find(q => rooms.profiles.tag(q.pid) === x.id); assert.equal(x.s === 'off', !o.c && !rooms.social.last.has(o.pid), 'Status von ' + o.name); if (o.c && o.c.room?.match && o.c.room.match.ph !== 'end') assert.equal(x.s, 'match'); }
    const g = rooms.social.group.get(p.pid); assert.equal(p.got.group?.m.length || 0, g?.m.length || 0, 'Gruppe');
  }
}
let said = 0;
function act(rooms, p, o) {
  const tag = rooms.profiles.tag(o.pid), x = rnd(), tell = (a, d) => { note(a + (d?.do ? ':' + d.do : '')); p.tell(rooms, a, d); };
  if (x < 0.14) tell('ask', { id: tag }); else if (x < 0.24 && p.got.social?.in.length) tell(rnd() < 0.85 ? 'yes' : 'no', { id: any(p.got.social.in).id }); else if (x < 0.255) tell('end', { id: tag }); else if (x < 0.265) tell('block', { id: tag }); else if (x < 0.29 && p.got.social?.blocks.length) tell('free', { id: any(p.got.social.blocks).id }); else if (x < 0.3) tell('drop', { id: tag });
  else if (x < 0.42) { const f = p.got.social?.friends.filter(q => q.s !== 'off'); if (f?.length) tell('inv', { id: any(f).id, kind: rnd() < 0.6 ? 'group' : 'lobby' }); } else if (x < 0.56) { if (p.got.invites?.in.length) tell(rnd() < 0.85 ? 'take' : 'pass', { inv: any(p.got.invites.in).inv }); } else if (x < 0.58) tell('join', { id: tag });
  else if (x < 0.6) tell('group', { do: 'leave' }); else if (x < 0.62) tell('group', { do: any(['kick', 'lead']), id: tag }); else if (x < 0.72) tell('group', { do: 'go', what: rnd() < 0.75 ? 'rank' : 'lobby', mode: any(['1', '2', '2', '2']) }); else if (x < 0.76) { note('seek'); rooms.handle(p.c, 'seek', { mode: any(['1', '2']), name: p.name }); } else if (x < 0.78) rooms.handle(p.c, 'unseek', {});
  else if (x < 0.8) rooms.handle(p.c, 'join', { kind: 'create', mode: any(['1', '2', 'duel']), name: p.name }); else if (x < 0.83) rooms.handle(p.c, 'leave', {}); else if (x < 0.86) rooms.handle(p.c, 'set', { ready: 1 }); else if (x < 0.87) rooms.handle(p.c, 'start', {}); else if (x < 0.875) { note('wipe'); rooms.handle(p.c, 'wipe', {}); } else if (x < 0.91) { note('getrennt'); rooms.detach(p.c); p.c = null; }
  else { const l = [...(p.got.chats?.list || []).map(e => e.chat), ...(p.got.social?.friends || []).map(q => 'd:' + q.id), 'd:' + tag], near = (p.got.chats?.list || []).filter(e => e.on && e.k !== 'd'), chat = near.length && rnd() < 0.7 ? any(near).chat : any(l); if (x < 0.985) rooms.handle(p.c, 'chat', { a: 'say', chat, x: `Text ${++said} von ${p.name}`, c: 'sim' + String(said).padStart(8, '0') }); else rooms.handle(p.c, 'chat', { a: any(['open', 'open', 'open', 'cut']), chat }); }
}

let dir = path.join(root, '0'), rooms = await boot(dir), crashes = 0, texts = 0, matches = 0, duos = 0, kept = 0; for (const p of players) p.connect(rooms);
for (let i = 0; i < STEPS; i++) {
  clock += Math.floor(rnd() * 900); const p = any(players), o = any(players.filter(q => q !== p)); if (!p.c) { if (rnd() < 0.5) p.connect(rooms); } else act(rooms, p, o);
  for (const q of players) if (q.c && q.got.seek?.st === 'found' && !q.got.seek.me && rnd() < 0.7) rooms.handle(q.c, 'accept', { id: q.got.seek.id, yes: rnd() < 0.9 ? 1 : 0 });
  for (let k = 0; k < 3; k++) { clock += 150; rooms.tick(0.02, clock); } if (i % 4 === 0) await new Promise(setImmediate);
  for (const r of rooms.rooms.values()) if (r.match && r.match.ph !== 'end') { if (!r.counted) { r.counted = 1; matches++; if (r.ranked && r.mode === '2') for (const t of [0, 1]) { const [a, b] = r.members.filter(q => q.team === t), g = a && rooms.social.group.get(a.pid); if (g && b && g === rooms.social.group.get(b.pid)) duos++; } } if (rnd() < 0.04) { r.match.ph = 'play'; r.match.sc = rnd() < 0.5 ? [2, 1] : [1, 2]; r.match.tl = 0.01; } } else if (r.match) for (const q of [...r.members]) if (rnd() < 0.3) rooms.handle(q, 'back', { ready: rnd() < 0.3 ? 1 : 0 });
  assert.deepEqual(errors, []); rules(rooms); if (i % 10 === 0) { for (let k = 0; k < 2; k++) { rooms.social.due = 0; rooms.tick(0, clock); } screens(rooms); }
  if (i % 700 === 699) {      // Absturz: Dateien so, wie sie gerade liegen, neuer Server, alle melden sich neu an
    const f = rooms.social.friends; await f.busy; const m = rooms.chat.store; await m.saved(); const was = f.dump(), talk = structuredClone(m.dump()); dir = path.join(root, String(++life)); cpSync(path.join(root, String(life - 1)), dir, { recursive: true }); await f.flush(); await m.flush(); rooms = await boot(dir); for (const th of talk.threads) if (th.l.length) { assert.deepEqual(rooms.chat.store.threads.get(th.id)?.l, th.l, 'Verlauf überlebt'); texts += th.l.length; } const now = rooms.social.friends; for (const [a, q] of Object.entries(was.people)) { for (const [b] of q.f) { assert.ok(now.friends(a, b), 'Freundschaft überlebt'); kept++; } for (const [b] of q.b) assert.ok(now.of(a).b.has(b), 'Blockierung überlebt'); for (const [b] of q.o) assert.ok(now.of(a).o.has(b), 'Anfrage überlebt'); }
    crashes++; for (const q of players) { q.c = null; q.token = ''; if (rnd() < 0.8) q.connect(rooms); } clock += 5000; rooms.tick(0.01, clock); rules(rooms);
  }
}
Date.now = real; await rooms.social.flush(); await rooms.chat.flush(); rmSync(root, { recursive: true, force: true }); assert.deepEqual(errors, []);
console.log(`${STEPS} Schritte mit ${N} Spielern, Startzahl ${SEED}: keine Regel verletzt. ${matches} Matches, darin ${duos} Gruppen gemeinsam in der Rangliste, ${crashes} Abstürze (${kept / 2} Freundschaften und ${texts} Nachrichten danach geprüft), ${rooms.social.friends.people.size} Spieler gespeichert.`); console.log(Object.entries(count).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(' · ')); process.exit(0);
