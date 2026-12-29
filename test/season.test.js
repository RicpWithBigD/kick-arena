// Saison mit gestellter Uhr: Tag, Woche und Saison wechseln in Millisekunden. Geprüft werden Aufgaben, Abholen, Wechsel, Archiv, Neustart, Schreibfehler und Fälschungen, zum Teil mit echten Verbindungen und echten Matches.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.js';
import { Profiles } from '../server/profiles.js';
import { createTally, levelOf } from '../shared/stats.js';
import { TITLES, applyCup, applyResult, cleanProgress, emptyProgress, titleOpen } from '../shared/progress.js';
import { KITS, OPEN } from '../shared/kits.js';
import { AVATARS, BADGE, BOOTS, CHEERS, EMBLEMS, FRAMES, GEAR, HAIR, PART, TINT, cleanLook, defaultLook } from '../shared/roster.js';
import { BONUS, EPOCH, LENGTH, PASS, PRIZE, REPEAT, STEPS, STEP_XP, WEEKS, advance, allowed, calendar, fitKit, fitLook, keyOf, passOf, roll, stepOf, take, tasksOf, waiting } from '../shared/season.js';
import { gainPart, headView, hoardView, left, navLine, pastView, stepView, tasksView, trackView, unlockView } from '../client/season.js';

const DAY = 864e5, NOON = EPOCH + DAY / 2, wait = ms => new Promise(r => setTimeout(r, ms)), quiet = { log() {} };
const until = async (f, what) => { for (let i = 0; i < 400; i++) { if (await f()) return; await wait(15); } assert.fail('Zeitüberschreitung: ' + what); };
const folder = t => { const d = mkdtempSync(path.join(tmpdir(), 'ka-')); t.after(() => rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })); return d; };
let nr = 0; const st = o => ({ ...createTally(), ...o }), foe = () => String(++nr).padStart(12, '0');
const res = (o = {}) => ({ t: NOON, id: 'm' + nr++, mode: '1', bots: 0, sc: [2, 1], w: 1, left: 0, ff: 0, sec: 300, st: st({ g: 2, sh: 5, tk: 3 }), vs: ['Ben'], foes: [foe()], rk: null, why: '', ...o });
/** Ein Match so buchen wie der Server (server/profiles.js) */
const play = (p, o) => { const r = res(o), l = applyResult(p, r); if (l) advance(p, r, l); return l; };

// ---------- Regeln ----------
test('Kalender: Tage um 0 Uhr UTC, Wochen montags, sechs Wochen je Saison, ohne Lücke', () => {
  assert.equal(new Date(EPOCH).getUTCDay(), 1); assert.equal(calendar(EPOCH).n, 1); assert.equal(calendar(EPOCH + LENGTH - 1).n, 1); assert.equal(calendar(EPOCH + LENGTH).n, 2); assert.equal(calendar(0).n, 1, 'eine falsch gestellte Serveruhr ergibt nie Saison 0');
  let last = calendar(EPOCH); for (let t = EPOCH; t < EPOCH + 3 * LENGTH; t += 36e5) { const c = calendar(t); assert.ok(t >= c.from && t < c.to && t < c.dayTo && t < c.weekTo && c.day - last.day <= 1 && c.week - last.week <= 1 && c.n >= last.n); if (c.n > last.n) assert.ok(c.week > last.week && c.day > last.day); last = c; }
});
test('Belohnungen: jede genau einmal in der Liste, alle vorhanden, nichts davon ändert das Spiel', () => {
  const all = PASS.flatMap(p => p.items.map(keyOf)); assert.equal(new Set(all).size, all.length); const list = { hair: HAIR, tint: TINT, boots: BOOTS, gear: GEAR, cheer: CHEERS, ava: AVATARS, frame: FRAMES, emblem: EMBLEMS, kit: KITS };
  for (const p of PASS) for (const [kind, i] of p.items) assert.ok(kind === 'title' ? TITLES.some(t => t.id === i && t.pass) : list[kind][i], kind + i); assert.equal(passOf(1).length, STEPS); assert.deepEqual(passOf(3).at(-1), ['emblem', BADGE + 3]);
  for (const kind in list) if (kind !== 'boots') for (let i = 0; i < list[kind].length; i++) if (allowed(kind, i, 99, {})) assert.ok(!PRIZE.has(`${kind}:${i}`)); for (let i = OPEN; i < KITS.length; i++) assert.ok(PRIZE.has('kit:' + i), 'Trikot ohne Quelle');
  const src = ['match', 'kick', 'ball', 'keeper', 'bot', 'duel', 'referee'].map(f => readFileSync(`shared/${f}.js`, 'utf8')).join(); assert.doesNotMatch(src, /season\.js/, 'Spiellogik kennt keine Belohnungen');
});
test('Tragen darf man nur, was in der Sammlung liegt', () => {
  const l = cleanLook([0, 14, 9, 14, 5, 5, 3, 1, 1]), fit = fitLook(l, 99, {}), base = defaultLook(0); for (const k in PART) if (k !== 'who') assert.ok(allowed(k, fit[PART[k]], 99, {}), k); assert.equal(fit[PART.hair], base[PART.hair]);
  const own = Object.fromEntries(passOf(1).map(it => [keyOf(it), 1])); assert.equal(fitLook(l, 99, own), l); assert.equal(fitKit(9, {}), 0); assert.equal(fitKit(9, own), 9); assert.equal(fitKit(3, {}), 3); assert.equal(fitLook(cleanLook([0, 0, 0, 0, 0, 0, 0, 0, BADGE + 7]), 99, own)[8], 0, 'fremdes Saisonabzeichen');
});
test('Aufgaben zählen aus dem Ergebnis, zahlen genau einmal, der Bonus kommt beim letzten', () => {
  const p = emptyProgress(), day = calendar(NOON).day, l = tasksOf('d', day), seen = []; let sum = 0; for (let i = 0; i < 8; i++) for (const mode of ['1', '2', 'duel']) { const last = play(p, { mode, st: st({ g: 3, a: 2, sh: 9, tk: 5, ps: 9, sv: 3 }) }); for (const [kind, id, xp] of last.s.done) if (kind === 'd') { seen.push(id); sum += xp; } assert.equal(last.s.xp >= last.xp, true); }
  assert.deepEqual([...seen].sort(), [...l.map(q => q.id), '*'].sort()); assert.equal(sum, l.reduce((s, q) => s + q.xp, 0) + BONUS.d); assert.equal(p.xp, p.s.xp, 'Stufe und Saison zählen dieselben XP');
  const xp = p.xp, r = res({ id: 'gleich' }), a = applyResult(p, r); advance(p, r, a); const once = JSON.stringify(p); assert.equal(applyResult(p, r), null); assert.equal(JSON.stringify(p), once); assert.ok(p.xp > xp);
});
test('Aufgabe, Verlassen, Bots und Dauergegner bringen Aufgaben nicht voran', () => {
  const p = emptyProgress(), same = foe(); play(p, { left: 1, w: 0 }); play(p, { ff: 1, sec: 20 }); assert.deepEqual([p.s.c, p.s.d.c], [{}, {}]); play(p, { bots: 1, foes: [] }); assert.equal(p.s.d.c.n, 1); assert.equal(p.s.d.c.w || 0, 0, 'Siege gegen Bots zählen nicht'); assert.equal(p.s.c.n || 0, 0); assert.equal(p.s.w.c.n || 0, 0);
  const why = []; for (let i = 0; i < REPEAT + 3; i++) why.push(play(p, { foes: [same] }).s.why); assert.deepEqual(why, [...Array(REPEAT).fill(''), 'often', 'often', 'often']); assert.equal(p.s.c.n, REPEAT); play(p); assert.equal(p.s.c.n, REPEAT + 1); play(p, { t: NOON + DAY, foes: [same] }); assert.equal(p.s.c.n, REPEAT + 2, 'morgen wieder');
  const q = emptyProgress(); for (let i = 0; i < 3; i++) play(q, { st: st({ g: 60 }), foes: [foe()] }); assert.ok(q.s.c.g <= 15, 'Tore je Match gedeckelt');
});
test('Turniere zählen einmal, ein Turnier ohne Fairness gar nicht', () => {
  const p = emptyProgress(), r = { cup: 1, id: 'c1', t: NOON, mode: '1', name: 'Cup', place: '', wins: 2, final: 1, won: 0, fair: 1 }, l = applyCup(p, r); advance(p, r, l); assert.deepEqual([p.s.c.cupn, p.s.c.cupr], [1, 2]); assert.equal(applyCup(p, r), null); const q = { ...r, id: 'c2', fair: 0 }, m = applyCup(p, q); if (m) advance(p, q, m); assert.equal(p.s.c.cupn, 1);
});
test('Tag und Woche: Zähler beginnen neu, der Rest der Saison läuft weiter, die Uhr geht nie zurück', () => {
  const p = emptyProgress(); play(p); const xp = p.s.xp; assert.equal(p.s.d.c.n, 1); assert.equal(roll(p, NOON + DAY), false); assert.deepEqual(p.s.d.c, {}); assert.equal(p.s.w.c.n, 1); assert.equal(p.s.xp, xp); roll(p, NOON); assert.equal(p.s.d.k, calendar(NOON + DAY).day, 'zurückgestellte Uhr öffnet keinen alten Tag');
  roll(p, NOON + 7 * DAY); assert.deepEqual(p.s.w.c, {}); assert.equal(p.s.c.n, 1); const n = JSON.stringify(p); roll(p, NOON + 7 * DAY); assert.equal(JSON.stringify(p), n);
});
test('Abholen: nur Erreichtes, nur einmal, einzeln oder alles', () => {
  const p = emptyProgress(); roll(p, NOON); p.s.xp = STEP_XP * 3 + 5; assert.equal(waiting(p.s), 3); for (const bad of [0, -1, 4, 25, 1.5, '1', null, NaN, 1e9, 'alle', undefined, {}]) assert.deepEqual(take(p, bad, NOON), [], String(bad)); assert.deepEqual(take(p, 2, NOON), [2]); assert.deepEqual(take(p, 2, NOON), []); assert.deepEqual(take(p, 'all', NOON), [1, 3]); assert.deepEqual(take(p, 'all', NOON), []); assert.equal(Object.keys(p.own).length, 3);
});
test('Saisonende: Erreichtes landet in der Sammlung, Stufe, Statistik und Rang bleiben, auch nach langer Pause', () => {
  const p = emptyProgress(); for (let i = 0; i < 12; i++) play(p, { rk: { d: 12, foe: 1000 } }); const step = stepOf(p.s.xp), xp = p.s.xp, keep = JSON.stringify([p.xp, p.r, p.m, p.best, p.ach, p.hist, p.cup]); assert.ok(step > 2); take(p, 1, NOON); assert.equal(roll(p, EPOCH + LENGTH * 4 + 5), true);
  assert.equal(JSON.stringify([p.xp, p.r, p.m, p.best, p.ach, p.hist, p.cup]), keep); assert.deepEqual([p.s.n, p.s.xp, p.s.got, p.s.done, p.s.c], [5, 0, [], [], {}]); assert.deepEqual(p.past.map(q => [q.n, q.xp]), [[1, xp]]); assert.deepEqual(Object.keys(p.own), passOf(1).slice(0, step).map(keyOf)); assert.equal(roll(p, EPOCH + LENGTH * 4 + 6), false); assert.equal(p.past.length, 1);
});
test('Match der alten Saison, erst nach dem Wechsel gebucht: zählt für die alte, nicht für die neue', () => {
  const p = emptyProgress(); play(p, { t: EPOCH + LENGTH - 5000 }); const old = p.s.xp; roll(p, EPOCH + LENGTH + 5000); const l = play(p, { t: EPOCH + LENGTH - 1000 }); assert.equal(l.s.why, 'late'); assert.equal(p.s.xp, 0); assert.equal(p.past[0].xp, old + l.xp);
  const q = emptyProgress(); roll(q, EPOCH + LENGTH + 5000); play(q, { t: EPOCH + LENGTH - 1000 }); assert.equal(q.past[0].n, 1); assert.deepEqual(q.s.c, {});
});
test('Beschädigte oder gefälschte Speicherstände werden bereinigt, alte Profile ohne Saison bleiben gültig', () => {
  const p = emptyProgress(); play(p); take(p, 'all', NOON); assert.deepEqual(cleanProgress(JSON.parse(JSON.stringify(p))), p); const { s, past, own, ...before } = JSON.parse(JSON.stringify(p)); assert.ok(s && past && own); const alt = cleanProgress(before); assert.deepEqual([alt.xp, alt.s.xp, alt.past, alt.own], [p.xp, 0, [], {}]);
  const x = cleanProgress({ xp: 5, s: { n: 1, xp: 'viel', got: [1, 1, 99, -1, 'x', 2.5], done: ['*', '<b>', {}], c: { n: -5, __proto__: 1, fremd: 3 }, d: null, w: 7 }, past: [{ n: 0 }, { n: 1, xp: NaN }, 'x'], own: { 'kit:9': 1, 'kit:0': 1, 'kit:10': 'x', quatsch: 1, 'emblem:101': 5, 'emblem:5000': 1 } });
  assert.deepEqual([x.s.xp, x.s.got, x.s.done, x.s.c, x.past], [0, [1], ['*'], {}, [{ n: 1, xp: 0, done: 0 }]]); assert.deepEqual(Object.keys(x.own), ['kit:9', 'emblem:101']);
});

// ---------- Speicherung ----------
test('Speichern: Neustart behält alles, doppeltes Abholen gleichzeitig gibt nur einmal, Schreibfehler nimmt zurück', async t => {
  const dir = folder(t); let now = NOON; const clock = () => now, open = async () => { const p = new Profiles({ dir, keep: true, clock, ...quiet }); await p.open?.(); await p.ready; return p; }, id = 'a'.repeat(32); let ps = await open(); for (let i = 0; i < 6; i++) await ps.record(id, 'Anna', res()); const v = await ps.load(id), n = stepOf(v.s.xp); assert.ok(n >= 2);
  const both = await Promise.all([ps.redeem(id, 1), ps.redeem(id, 1), ps.redeem(id, 'all'), ps.redeem(id, 'all')]); assert.deepEqual(both.map(b => b.took.length), [1, 0, n - 1, 0]); const own = (await ps.load(id)).own; ps = await open(); const back = await ps.load(id); assert.deepEqual([back.own, back.s.got, back.s.xp, back.xp], [own, both[2].view.s.got, v.s.xp, v.xp]);
  for (let i = 0; i < 6; i++) await ps.record(id, 'Anna', res()); const real = ps.write; ps.write = async () => { throw new Error('Platte voll'); }; const vor = await ps.load(id); await assert.rejects(ps.redeem(id, 'all')); assert.deepEqual((await ps.load(id)).own, vor.own); ps.write = real; assert.ok((await ps.redeem(id, 'all')).took.length > 0);
  now = EPOCH + LENGTH + 5; const neu = await ps.load(id); assert.deepEqual([neu.s.n, neu.s.xp, neu.past[0].n], [2, 0, 1]); ps = await open(); assert.deepEqual((await ps.load(id)).past, neu.past); assert.equal((await ps.load(id)).xp, neu.xp);
});

// ---------- Echte Verbindungen ----------
const over = (m, sc) => { m.ph = 'play'; m.tl = 0.01; m.ot = 0; m.sc = sc; };
async function setup(t, options = {}) {
  const time = { t: NOON }, app = createApp({ countdownMs: 20, proxy: true, clock: () => time.t, ...quiet, ...options }); await new Promise(r => app.http.listen(0, '127.0.0.1', r)); let shut = false; const close = () => (shut ? null : (shut = true, app.close())); t.after(close);
  const client = async (name, key) => {
    const ws = new WebSocket('ws://127.0.0.1:' + app.http.address().port, { headers: { 'x-real-ip': `9.8.${nr >> 8}.${nr++ & 255}` } }), c = { ws, name, got: {}, n: {}, seen: [], errs: [], send: (k, d) => ws.readyState === 1 && ws.send(JSON.stringify({ k, d })) }; ws.on('error', () => {});
    ws.on('message', d => { const m = JSON.parse(d); c.got[m.k] = m.d; c.n[m.k] = (c.n[m.k] || 0) + 1; if (m.k === 'season') c.seen.push(m.d); if (m.k === 'err') c.errs.push(m.d); }); await new Promise(r => ws.on('open', r)); c.send('hello', key ? { key } : {}); await until(() => c.got.me, 'Profil'); c.key = key || c.got.hi.key; c.pid = Profiles.id(c.key); return c;
  };
  /** Match in einer privaten Lobby bis zum gebuchten Ergebnis, a gewinnt */
  const match = async (a, b, sc = [2, 0]) => { const na = a.n.me, nb = b.n.me, s = a.n.start || 0; a.got.lobby = null; a.send('join', { kind: 'create', mode: '1', name: a.name, kit: a.kit, look: a.look }); await until(() => a.got.lobby, 'Lobby'); b.send('join', { kind: 'code', code: a.got.lobby.code, name: b.name }); await until(() => a.got.lobby.players.length === 2, 'Beitritt'); b.send('set', { ready: 1 }); await until(() => a.got.lobby.players.every(p => p.ready || p.id === a.got.lobby.host), 'Bereit'); a.send('start'); await until(() => (a.n.start || 0) > s, 'Anpfiff');
    const r = [...app.rooms.rooms.values()].find(q => q.match && q.log.some(e => e.pid === a.pid)); over(r.match, a.got.start.roster[a.got.start.me].team ? [sc[1], sc[0]] : sc); await until(() => a.n.me > na && b.n.me > nb && a.got.me.last && b.got.me.last, 'Buchung'); const roster = a.got.start; for (const c of [a, b]) c.send('leave'); await wait(20); return roster; };
  const give = async (c, xp) => { await app.profiles.queue(c.pid, async () => { const p = await app.profiles.read(c.pid); p.s.xp += xp; await app.profiles.write(c.pid, p); }); };
  return { app, time, client, match, give, close };
}
test('Online: zwei Spieler, echtes Match, Fortschritt vom Server, Belohnung abholen und im nächsten Match tragen', async t => {
  const { client, match, give, app } = await setup(t), a = await client('Anna'), b = await client('Ben'); assert.equal(a.got.me.now, NOON); assert.equal(a.got.me.s.n, 1); await match(a, b); const l = a.got.me.last; assert.equal(l.s.n, 1); assert.equal(a.got.me.s.xp, l.s.xp); assert.equal(a.got.me.s.d.c.w, 1); assert.equal(b.got.me.s.d.c.w || 0, 0); assert.equal(a.got.me.xp, a.got.me.s.xp);
  Object.assign(a, { kit: 9, look: [0, 14, 9, 14, 5, 5, 3, 1, 101] }); let s = await match(a, b); let me = s.roster[s.me]; assert.ok(!s.kits.includes(18) && !s.kits.includes(19), 'gesperrtes Trikot'); for (const k of ['hair', 'tint', 'boots', 'gear', 'cheer', 'ava', 'frame', 'emblem']) assert.ok(allowed(k, me.look[PART[k]], 1, {}), k);
  await give(a, STEPS * STEP_XP); a.send('season', { a: 'take', step: 'all' }); await until(() => a.got.me.s.got.length === STEPS, 'Abholen'); assert.equal(a.seen.at(-1).l.length, STEPS); a.send('season', { a: 'take', step: 'all' }); await until(() => a.seen.length === 2, 'zweite Antwort'); assert.deepEqual(a.seen.at(-1).l, []);
  const look = [0, 14, 9, 14, 5, 5, 3, 1, 101]; s = await match(a, b); me = s.roster[s.me]; assert.deepEqual(me.look, look); assert.ok(s.kits.some(k => k === 18 || k === 19), 'Saisontrikot im Match'); a.send('title', { id: 's1a' }); await until(() => a.got.me.title === 's1a', 'Titel'); b.send('title', { id: 's1a' }); await wait(60); assert.notEqual(b.got.me.title, 's1a'); assert.ok(app.rooms.seasons.report().nr === 1);
});
test('Online: Fälschungen des Browsers bewirken nichts', async t => {
  const { client } = await setup(t), a = await client('Anna'), vor = JSON.stringify([a.got.me.xp, a.got.me.s, a.got.me.own]);
  for (const d of [null, 5, [], {}, { a: 'take' }, { a: 'take', step: 25 }, { a: 'take', step: '1' }, { a: 'take', step: { valueOf: 1 } }, { a: 'take', step: 'all', t: EPOCH + LENGTH * 9, now: 1e15 }, { a: 'xp', xp: 9e9 }, { a: 'roll', n: 9 }, { a: 'past', n: '__proto__' }, { a: 'past', n: -1 }, { a: 'give', key: 'kit:9' }]) a.send('season', d);
  for (const k of ['task', 'done', 'advance', 'redeem', 'own']) a.send(k, { n: 99, xp: 99999, own: { 'kit:9': 1 } }); a.send('hello', { key: a.key, now: EPOCH + LENGTH * 3, s: { xp: 1e6 }, own: { 'kit:9': 1 } }); await wait(150); const c = await client('Anna', a.key); assert.equal(JSON.stringify([c.got.me.xp, c.got.me.s, c.got.me.own]), vor); assert.ok(a.seen.every(d => !d.l?.length));
  const e = a.errs.length; for (let i = 0; i < 90; i++) c.send('season', { a: 'take', step: 'all' }); await until(() => c.errs.some(x => /schnell/.test(x)), 'Bremse'); assert.equal(e, a.errs.length);
});
test('Online: Saisonwechsel bei laufendem Server, Archiv, Neustart mit verpasstem Wechsel, Löschen', async t => {
  const dataDir = folder(t), one = await setup(t, { dataDir }), a = await one.client('Anna'), b = await one.client('Ben'); await one.match(a, b); await one.give(a, STEP_XP * 2); const lv = a.got.me.xp; await one.app.profiles.record(a.pid, 'Anna', res()); const xp = (await one.app.profiles.load(a.pid)).xp; assert.ok(xp > lv);
  one.time.t = EPOCH + DAY + 5; await until(() => a.got.me.s.d.k === calendar(one.time.t).day, 'neuer Tag ohne Neuladen'); assert.equal(a.got.me.s.n, 1);
  const n = a.n.me; one.time.t = EPOCH + LENGTH + 5; await until(() => a.n.me > n && a.got.me.s.n === 2, 'neue Saison'); assert.equal(a.got.me.xp, xp); assert.equal(a.got.me.s.xp, 0); assert.ok(Object.keys(a.got.me.own).length >= 2, 'nicht Abgeholtes ist gutgeschrieben'); await until(() => existsSync(path.join(dataDir, '.saison', '1.json')), 'Archiv');
  b.send('season', { a: 'past' }); await until(() => b.seen.length, 'Antwort'); const p = b.seen.at(-1); assert.deepEqual([p.n, p.players, p.top.xp[0].name, p.top.xp[1].me], [1, 2, 'Anna', 1]); assert.ok(!JSON.stringify(p).includes(a.pid)); await one.match(a, b); const own = a.got.me.own, s2 = a.got.me.s.xp; assert.ok(s2 > 0); await one.close();
  const two = createApp({ clock: () => EPOCH + 2 * LENGTH + 9, dataDir, ...quiet }); t.after(() => two.close()); await two.rooms.seasons.flush(); assert.deepEqual(readdirSync(path.join(dataDir, '.saison')).filter(f => /^\d+\.json$/.test(f)).sort(), ['1.json', '2.json']); const v = await two.profiles.load(a.pid); assert.deepEqual(v.past.map(q => q.n), [2, 1]); assert.equal(v.past[0].xp, s2); for (const k in own) assert.ok(v.own[k]); assert.equal(levelOf(v.xp).lv >= 1, true);
  two.rooms.seasons.wipe({ pid: a.pid }); await two.rooms.seasons.flush(); assert.ok(!readFileSync(path.join(dataDir, '.saison', '1.json'), 'utf8').includes(a.pid)); assert.ok(titleOpen(emptyProgress(), '') !== undefined);
});
test('Unlesbares Archiv wird weder überschrieben noch zum Absturz', async t => {
  const dataDir = folder(t), one = await setup(t, { dataDir }), a = await one.client('Anna'), b = await one.client('Ben'); await one.match(a, b); one.time.t = EPOCH + LENGTH + 5; const f = path.join(dataDir, '.saison', '1.json'); await until(() => existsSync(f), 'Archiv'); await one.close(); writeFileSync(f, '{kaputt'); const two = createApp({ clock: () => EPOCH + LENGTH + 99, dataDir, ...quiet }); t.after(() => two.close()); await two.rooms.seasons.flush(); assert.equal(readFileSync(f, 'utf8'), '{kaputt'); assert.equal(two.rooms.seasons.archive('x').n, undefined);
});

// ---------- Ansicht ----------
test('Ansicht: alle Stufen, Sperren, Aufgaben und Restzeit; fremde Namen werden entschärft', () => {
  const p = emptyProgress(); roll(p, NOON); play(p); p.s.xp = STEP_XP * 4 + 90; take(p, 1, NOON); const own = { look: defaultLook(4), kit: 0, title: '' }, track = trackView(p, own.look, 2); assert.equal((track.match(/data-a="passStep:/g) || []).length, STEPS); assert.equal((track.match(/class="step open/g) || []).length, 3); assert.equal((track.match(/class="step got/g) || []).length, 1);
  assert.match(stepView(p, 2, own), /passTake:2/); assert.match(stepView(p, 1, own), /passWear:ava\.3/); assert.match(stepView(p, 9, own), /Noch 2\.160 XP/); assert.doesNotMatch(stepView(p, 9, own), /passTake|passWear/); assert.match(headView(p, NOON), /90 \/ 450 XP/); assert.match(navLine(p, NOON), /3 Belohnungen warten/); assert.equal(left(2 * DAY), '2 Tage'); assert.equal(left(DAY), '1 Tag 0 Std.'); assert.equal(left(6 * DAY, 'n'), '6 Tagen'); assert.equal(left(90 * 6e4), '1 Std. 30 min'); assert.equal(left(-5), '0 min');
  const tv = tasksView(p, NOON); assert.equal((tv.match(/<section/g) || []).length, 3); assert.match(tv, /3\/5/); const g = gainPart({ n: 1, xp: 330, done: [['d', 'tk', 40], ['w', '*', 150], ['s', 'g60', 250]], step: [2, 4], why: '' }, NOON); for (const x of [/\+330 XP/, /Erobere 5 Bälle/, /Alle Wochenaufgaben/, /Erziele 60 Tore/, /2 Belohnungen/]) assert.match(g, x); assert.equal(gainPart(null), ''); assert.match(gainPart({ n: 1, xp: 0, done: [], step: [2, 2], why: 'often' }, NOON), /dreimal/); assert.match(hoardView(p, own), /Fuchs/); assert.match(unlockView([['kit', 9]], own), /passWear:kit\.9/); const d = { list: [1], n: 1, name: 'Flutlicht', from: EPOCH, to: EPOCH + LENGTH, players: 1, top: { xp: [{ name: '<img onerror=x>', look: [0, 0, 0, 0, 0, 0, 0, 0, 0], v: 5, w: 0, me: 0 }], 1: [], 2: [] } };
  const pv = pastView(p, d); assert.doesNotMatch(pv, /<img onerror/); for (const h of [track, tv, pv, headView(p, NOON), hoardView(p, own), ...passOf(2).map((_, i) => stepView({ ...p, s: { ...p.s, n: 2 } }, i + 1, own))]) assert.doesNotMatch(h, /undefined|NaN/); assert.equal(WEEKS, 6);
});
