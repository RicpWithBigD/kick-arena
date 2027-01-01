// Straßenkick: kleiner Platz, eigene Regeln, Fairness, Buchung und Lobbys. Und vor allem: Die anderen Modi merken nichts davon.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { WebSocket } from 'ws';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as core from '../shared/core.js';
import { createMatch, setInput, snapshot, stepMatch } from '../shared/match.js';
import { emptyInput } from '../shared/player.js';
import { ROOM_MODES, START, STREET, STREET_TIME, TARGET, inHalf, inZone, kindOf, onField, sizeOf } from '../shared/street.js';
import { MODES, GROUPS, addResult, cleanStats, createTally, emptyStats, xpFor } from '../shared/stats.js';
import { applyResult, cleanProgress, emptyProgress } from '../shared/progress.js';
import { EPOCH, advance } from '../shared/season.js';
import { MODE, statsView } from '../client/views.js';
import { bodyView, dossier } from '../client/result.js';
import { makeReport } from '../shared/report.js';
import { createApp } from '../server/app.js';
import { keyOf, learn } from './keys.js';

const men = (n, bot = 1) => Array.from({ length: n * 2 }, (_, i) => ({ team: i % 2, name: 'P' + i, bot })), wait = ms => new Promise(r => setTimeout(r, ms));
const street = (n = 1, o = {}) => createMatch({ mode: 'street', roster: men(n, o.bot ?? 1), time: STREET_TIME, level: 1, seed: 5, ...o });
const play = m => { let n = 0; while (m.ph !== 'play' && n++ < 2000) stepMatch(m); return m; };
/** Ball fliegt nach einem Schuss von Spieler j aus (x, z) ins rechte Tor */
function shoot(m, j, x, z = 0) { play(m); m.p.forEach((p, k) => { p.x = k === j ? x - 0.4 : -12; p.z = k === j ? z : 9 - k; }); m.events = []; Object.assign(m.b, { x, y: 0.24, z, vx: 0, vy: 0, vz: 0, own: -1 }); setInput(m, j, { ...m.p[j].i, m: 1, tx: STREET.L, ty: 0.5, tz: 0, pw: 0.8, sh: m.p[j].i.sh + 1 }); const ev = []; for (let i = 0; i < 240 && m.ph === 'play'; i++) { stepMatch(m); ev.push(...m.events); m.events = []; } return ev; }

test('Der Platz gilt nur während der Rechnung: danach stehen überall wieder die normalen Maße, auch nach einem Fehler', () => {
  const full = () => assert.deepEqual([core.L, core.W, core.GW, core.GH, core.GD], [30, 18, 3.6, 2.4, 2.2]); full(); const m = street(2); full(); for (let i = 0; i < 600; i++) stepMatch(m); full();
  assert.throws(() => onField(m, () => { assert.equal(core.L, STREET.L); throw new Error('x'); })); full(); onField({ field: null }, full);
});
test('Ein Straßenspiel nebenan ändert an anderen Matches nichts', () => {
  for (const mode of ['match', 'duel']) {
    const o = { mode, roster: men(1), time: 60, level: 1, seed: 9 }, a = createMatch(o), b = createMatch(o), s = street(2); for (let i = 0; i < 3000; i++) { stepMatch(a); stepMatch(s); stepMatch(b); stepMatch(s); }
    assert.equal(JSON.stringify(snapshot(a, true)), JSON.stringify(snapshot(b, true))); assert.equal(a.street, null);
  }
  const alone = createMatch({ roster: men(2), time: 60, level: 1, seed: 3 }), mixed = createMatch({ roster: men(2), time: 60, level: 1, seed: 3 }), s = street(); for (let i = 0; i < 3000; i++) stepMatch(alone); for (let i = 0; i < 3000; i++) { stepMatch(s); stepMatch(mixed); } assert.equal(JSON.stringify(snapshot(alone, true)), JSON.stringify(snapshot(mixed, true)));
});
test('Anstoß: gespiegelt aufgestellt, keine Torwarte, alle auf dem Platz', () => {
  for (const n of [1, 2]) { const m = street(n); assert.ok(m.g.every(g => g.off)); for (const p of m.p) assert.ok(Math.abs(p.x) < STREET.L && Math.abs(p.z) < STREET.W); const [a, b] = [0, 1].map(t => m.p.filter(p => p.team === t).map(p => [Math.abs(p.x), Math.abs(p.z)])); assert.deepEqual(a, b); assert.equal(a[0][0], START[0][0]); }
});
test('Bots spielen ganze Matches: Ende spätestens nach Golden Goal, Ball und Spieler bleiben auf dem Platz, nie Karte, Foul oder Standard', () => {
  let draws = 0; for (let s = 0; s < 10; s++) {
    const m = street(1 + s % 2, { seed: 100 + s, level: s % 3 }), seen = new Set(); let n = 0;
    while (m.ph !== 'end' && n++ < 60 * 1200) { stepMatch(m); seen.add(m.ph); for (const e of m.events) seen.add(e[0]); m.events = []; assert.ok(Math.abs(m.b.x) < STREET.L + STREET.GD + 0.5 && Math.abs(m.b.z) < STREET.W + 0.5, `Ball ${m.b.x} ${m.b.z}`); for (const p of m.p) assert.ok(Math.abs(p.x) <= STREET.L && Math.abs(p.z) <= STREET.W && !p.off); }
    assert.equal(m.ph, 'end'); assert.notEqual(m.sc[0], m.sc[1]); assert.ok(Math.max(...m.sc) <= TARGET); for (const k of ['fk', 'foul', 'card', 'save']) assert.ok(!seen.has(k), k); if (m.ot) draws++; assert.ok(m.tally.every(t => !t.y && !t.r && !t.fl && !t.sv));
  } assert.ok(draws < 6);
});
test('Beide Seiten gewinnen gleich oft', () => {
  const w = [0, 0]; for (let s = 0; s < 60; s++) { const m = street(1, { seed: s * 31 + 7, level: 2 }); let n = 0; while (m.ph !== 'end' && n++ < 60 * 1200) { stepMatch(m); m.events = []; } w[m.sc[0] > m.sc[1] ? 0 : 1]++; } assert.ok(Math.min(...w) >= 17, String(w));
});
test('Tore zählen ab der gegnerischen Hälfte, sonst geht es vor dem Tor weiter', () => {
  const ok = street(1, { bot: 0 }), a = shoot(ok, 0, 1); assert.ok(a.some(e => e[0] === 'goal')); assert.deepEqual(ok.sc, [1, 0]); assert.equal(ok.tally[0].g, 1);
  const no = street(1, { bot: 0 }), b = shoot(no, 0, -1); assert.ok(b.some(e => e[0] === 'far'), JSON.stringify(b)); assert.ok(!b.some(e => e[0] === 'goal')); assert.deepEqual(no.sc, [0, 0]); assert.equal(no.ph, 'cd'); assert.ok(no.b.x > 0 && Math.abs(no.b.x) < STREET.L); play(no); assert.equal(no.ph, 'play');
  assert.ok(inZone(0, STREET.L - 2, 0) && !inZone(1, STREET.L - 2, 0) && inZone(1, -STREET.L + 2, 1) && !inZone(0, 0, 0)); assert.ok(inHalf(0, 1) && inHalf(1, -1) && !inHalf(0, -1) && !inHalf(1, 1) && !inHalf(0, 0) && !inHalf(1, 0), 'Anstoßpunkt gehört keinem');
});
/** Ein Mensch schießt für sein Team aus d Metern vor dem gegnerischen Tor, der Gegner steht abseits */
function score(m, team, d) { let n = 0; while (m.ph !== 'play' && n++ < 2000) stepMatch(m); const k = team ? -1 : 1, x = k * (STREET.L - d); Object.assign(m.p[team], { x: x - k * 0.4, z: 0, vx: 0, vz: 0, kcd: 0, ry: k * Math.PI / 2 }); Object.assign(m.p[1 - team], { x: -k * 14, z: 9, vx: 0, vz: 0 }); placeAt(m, x); setInput(m, team, { ...m.p[team].i, m: 1, tx: k * STREET.L, ty: 0.5, tz: 0, pw: 0.6, sh: m.p[team].i.sh + 1 }); const ev = []; m.events = []; for (let i = 0; i < 1500 && (i < 200 || m.ph === 'goal'); i++) { stepMatch(m); ev.push(...m.events.filter(e => e[0] === 'goal' || e[0] === 'far')); m.events = []; if (m.ph === 'cd' && ev.length) break; } return ev; }
const placeAt = (m, x) => Object.assign(m.b, { x, y: 0.24, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, own: -1 });
test('Beide Teams treffen aus jeder Entfernung der gegnerischen Hälfte: je Tor genau ein Ereignis, der Stand bleibt über den Anstoß erhalten', () => {
  for (const d of [3, 7, 9, 12, 16]) { const m = street(1, { bot: 0 }), want = [0, 0]; for (const team of [0, 1, 1, 0, 0, 1]) { const ev = score(m, team, d); want[team]++; assert.deepEqual(ev.map(e => [e[0], e[1]]), [['goal', team]], `${d} m`); assert.deepEqual(m.sc, want); assert.deepEqual(snapshot(m).sc, want); assert.equal(m.ph, 'cd'); assert.equal(m.goals.length, want[0] + want[1]); } play(m); assert.deepEqual(m.sc, want, 'nach dem Anstoß'); }
  for (const team of [0, 1]) { const m = street(1, { bot: 0 }); assert.deepEqual(score(m, team, STREET.L + 2).map(e => e[0]), ['far']); assert.deepEqual(m.sc, [0, 0]); }
});
test('Lenkt der Gegner einen Schuss aus der eigenen Hälfte ins eigene Tor, zählt das Eigentor sofort', () => {
  const m = play(street(1, { bot: 0 })); m.p.forEach(p => { p.x = -5; p.z = 8; }); placeAt(m, STREET.L - 0.6); m.b.vx = 12; m.touch = 1; m.street.by[0] = [0, m.time - 0.4, 0]; for (let i = 0; i < 30 && m.ph === 'play'; i++) stepMatch(m); assert.deepEqual(m.sc, [1, 0]); assert.equal(m.tally[1].og, 1); assert.equal(m.tally[0].g, 0);
});
test('Eigentor zählt für den Gegner; wer kurz vorher schoss, bekommt das Tor auch abgefälscht', () => {
  const own = play(street(1, { bot: 0 })); own.p.forEach(p => { p.x = -5; p.z = 8; }); Object.assign(own.b, { x: STREET.L - 0.6, y: 0.24, z: 0, vx: 12, vy: 0, vz: 0, own: -1 }); own.touch = 1; for (let i = 0; i < 30 && own.ph === 'play'; i++) stepMatch(own); assert.deepEqual(own.sc, [1, 0]); assert.equal(own.tally[1].og, 1);
  const off = play(street(1, { bot: 0 })); off.p.forEach(p => { p.x = -5; p.z = 8; }); Object.assign(off.b, { x: STREET.L - 0.6, y: 0.24, z: 0, vx: 12, vy: 0, vz: 0, own: -1 }); off.touch = 1; off.street.by[0] = [0, off.time - 0.5, 1]; for (let i = 0; i < 30 && off.ph === 'play'; i++) stepMatch(off); assert.deepEqual(off.sc, [1, 0]); assert.equal(off.tally[0].g, 1); assert.equal(off.tally[1].og, 0);
});
test('Fünf Tore beenden das Match, Gleichstand nach Ablauf führt zum Golden Goal', () => {
  const m = street(1, { bot: 0 }); play(m); m.sc = [TARGET - 1, 2]; shoot(m, 0, STREET.L - 5); assert.equal(m.sc[0], TARGET); let n = 0; while (m.ph !== 'end' && n++ < 1500) stepMatch(m); assert.equal(m.ph, 'end');
  const g = play(street(1, { bot: 0 })); g.sc = [2, 2]; g.tl = 0.01; for (let i = 0; i < 5; i++) stepMatch(g); assert.equal(g.ot, 1); assert.notEqual(g.ph, 'end');
});
test('Die Vorausberechnung im Browser stößt an dieselbe Bande wie der Server', async () => {
  const { stepPlayer, createPlayer } = await import('../shared/player.js'), m = play(street(1, { bot: 0 })), me = createPlayer({ team: 0 }); Object.assign(me, structuredClone({ ...m.p[0], ai: undefined })); m.p[1].x = -15; const i = { ...emptyInput(), x: 0.6, z: 0.8, s: 1 }, old = core.useField(STREET);
  try { for (let k = 0; k < 200; k++) { setInput(m, 0, i); stepMatch(m); stepPlayer(me, i, core.TICK, false); } } finally { core.useField(old); } assert.ok(Math.hypot(me.x - m.p[0].x, me.z - m.p[0].z) < 0.05); assert.ok(Math.abs(me.z) <= STREET.W);
});

const st = o => ({ ...createTally(), ...o }); let nr = 0;
const res = o => ({ t: EPOCH + 1e6, id: 's' + nr++, mode: 'street', bots: 0, sc: [5, 1], w: 1, left: 0, ff: 0, sec: 150, st: st({ g: 5, sh: 8, tk: 3 }), vs: ['Ben'], foes: ['f' + nr], rk: null, why: 'street', ...o });
test('Statistik: eigene Zeile, alte Profile bleiben ganz, Bestwerte und Rang bleiben unberührt', () => {
  assert.equal(MODES.at(-1), 'street'); assert.deepEqual(MODES.slice(0, 3), ['1', '2', 'duel']); assert.equal(GROUPS.at(-1), 'bots');
  const old = emptyStats(); addResult(old, { t: 1, mode: '1', bots: 0, sc: [2, 1], w: 1, left: 0, st: st({ g: 2 }), vs: ['A'] }); delete old.m.street; const back = cleanStats(JSON.parse(JSON.stringify(old))); assert.equal(back.m.street.n, 0); assert.equal(back.m['1'].g, 2); assert.equal(back.xp, old.xp);
  const p = emptyProgress(), before = JSON.stringify(p.r), l = applyResult(p, res()); assert.deepEqual([p.m.street.n, p.m.street.w, p.m.street.g, p.m['1'].n], [1, 1, 5, 0]); assert.equal(JSON.stringify(p.r), before); assert.equal(p.best.g, 0); assert.equal(p.best.diff, 0); assert.ok(l.ach.includes('str1')); assert.ok(!l.ach.includes('hat') && !l.ach.includes('big')); assert.match(l.why, /street/);
  const again = cleanProgress(JSON.parse(JSON.stringify(p))); assert.equal(again.m.street.g, 5); assert.equal(again.hist[0].mode, 'street'); assert.equal(applyResult(p, res({ id: 's' + (nr - 1) })), null, 'zweimal gebucht');
});
test('Belohnung: Tore zählen halb, Hattrick und hoher Sieg zählen nicht für Saisonaufgaben', () => {
  assert.equal(xpFor(res()), 50 + 50 + 25); assert.equal(xpFor(res({ mode: '1' })), 50 + 50 + 50); const p = emptyProgress(), r = res(), l = applyResult(p, r); advance(p, r, l); const n = JSON.stringify(p.s); assert.doesNotMatch(n, /"hat":[1-9]|"big":[1-9]|"duel":[1-9]|"m2":[1-9]/); assert.match(n, /"n":1/);
});

test('Menü: Modus überall benannt, Ergebnis ohne Fouls und Paraden', () => {
  const html = readFileSync('client/index.html', 'utf8'); for (const a of ['quick:s1', 'pick:s1', 'pick:s2', 'newMode:s1', 'newMode:s2', 'mode:s1', 'mode:s2']) assert.ok(html.includes(`data-a="${a}"`), a); for (const m of [...ROOM_MODES, ...MODES]) assert.ok(MODE[m], m);
  const end = { poss: [6, 4, 2], shots: [9, 7], saves: [0, 0], fouls: [0, 0], pl: [[], []], goals: [] }, r = dossier(makeReport({ t: 1, mode: 'street', kind: 'quick', roster: [{ name: 'A', team: 0 }, { name: 'B', team: 1 }], kits: [0, 2], me: 0, sc: [5, 3], end })), h = ['sum', 'team', 'who', 'note', 'mvp'].map(tab => bodyView({ ...r, tab })).join(''); assert.match(h, /Ballbesitz/); assert.match(h, /Schüsse/); assert.doesNotMatch(h, /Foul|Parade|Torwart|undefined|NaN/);
  const x = emptyStats(); addResult(x, res()); assert.match(statsView(x, GROUPS, ''), /Straßenkick/); assert.deepEqual(ROOM_MODES.map(sizeOf), [2, 4, 2, 2, 4]); assert.deepEqual(ROOM_MODES.map(kindOf), ['1', '2', 'duel', 'street', 'street']);
});
test('Bleiben Menschen stehen, spielen die Bots trotzdem weiter und das Match endet', () => {
  for (const idle of [[0, 1], [0]]) for (const seed of [1, 2, 3]) {
    const m = createMatch({ mode: 'street', roster: men(2).map((p, i) => ({ ...p, bot: idle.includes(i) ? 0 : 1 })), time: STREET_TIME, level: 1, seed }); let n = 0; while (m.ph !== 'end' && n++ < 60 * 700) { stepMatch(m); m.events.length = 0; } assert.equal(m.ph, 'end', `still: ${idle}, Startwert ${seed}`);
  }
});
test('Modell: Tore und Bande passen zur Physik, Datei bleibt klein und lädt erst bei Bedarf', async () => {
  const b = readFileSync('client/assets/street.glb'); assert.ok(b.length < 1.5e6); assert.ok(statSync('client/assets/menu/street.webp').size < 9e4); const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''), geo = {}; g.scene.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); geo[o.name] = o.geometry.boundingBox; } });
  const t = geo.tor_rahmen; assert.ok(Math.abs(t.max.y - STREET.GH) < 0.08 && Math.abs(t.max.z - STREET.GW) < 0.12); const w = geo.platz_mauer; assert.ok(Math.abs(w.max.x - STREET.L) < 0.3 && Math.abs(w.min.z + STREET.W) < 0.3); assert.ok(geo.nah_zaun); assert.doesNotMatch(readFileSync('client/index.html', 'utf8'), /street\.glb/);
});

async function setup(t, options = {}) {
  const app = createApp({ countdownMs: 50, log: () => {}, ...options }); await new Promise(r => app.http.listen(0, '127.0.0.1', r)); t.after(() => app.close());
  const client = async token => {
    const ws = new WebSocket('ws://127.0.0.1:' + app.http.address().port), c = { ws, got: {}, n: {} }; ws.on('error', () => {}); ws.on('message', d => { const m = learn(JSON.parse(d)); c.got[m.k] = m.d; c.n[m.k] = (c.n[m.k] || 0) + 1; }); await new Promise(r => ws.on('open', r));
    c.send = (k, d) => ws.send(JSON.stringify({ k, d })); c.until = async (f, what) => { for (let i = 0; i < 300; i++) { if (f(c)) return; await wait(20); } assert.fail('Zeitüberschreitung: ' + what); }; c.send('hello', { token, key: keyOf(token) }); await c.until(x => x.got.hi, 'hi'); return c;
  }; return { app, client };
}
test('Online: Schnellsuche bringt zwei Spieler auf die Straße, das Ergebnis steht im Profil und bringt keine Rangpunkte', async t => {
  const { app, client } = await setup(t), a = await client(), b = await client(); a.send('join', { kind: 'quick', mode: 's1', name: 'Anna' }); b.send('join', { kind: 'quick', mode: 's1', name: 'Ben' }); await a.until(c => c.n.st > 10, 'Spielstände');
  assert.equal(a.got.start.mode, 'street'); assert.equal(a.got.start.roster.length, 2); assert.ok(!a.got.start.rated); const r = [...app.rooms.rooms.values()][0]; assert.ok(r.match.street); assert.ok(r.match.tl <= STREET_TIME && r.match.tl > STREET_TIME - 20); assert.equal(core.L, 30);
  Object.assign(r.match, { ph: 'play', sc: [5, 1], tl: 0.01, time: 150 }); await a.until(c => c.got.st?.ph === 'end', 'Ende'); await wait(300);
  const card = JSON.stringify([a.got.me, b.got.me]); assert.match(card, /"street":\{"n":1/); assert.match(card, /"why":"street"/);
});
test('Online: private Lobby zu viert mit Bots, Moduswechsel hält sich an die Plätze, Unsinn wird abgewiesen', async t => {
  const { app, client } = await setup(t), a = await client(), b = await client(), c = await client(); a.send('join', { kind: 'create', mode: 's2', name: 'A' }); await a.until(q => q.got.lobby, 'Lobby'); assert.equal(a.got.lobby.size, 4); assert.equal(a.got.lobby.mode, 's2'); const code = a.got.lobby.code;
  for (const q of [b, c]) { q.send('join', { kind: 'code', code, name: 'X' }); await q.until(k => k.got.lobby, 'Beitritt'); } a.send('set', { mode: 's1' }); await wait(120); assert.equal(a.got.lobby.mode, 's2', 'zu dritt passt nicht auf zwei Plätze'); c.send('leave'); await a.until(q => q.got.lobby.players.length === 2, 'zu zweit'); a.send('set', { mode: 's1' }); await a.until(q => q.got.lobby.mode === 's1' && q.got.lobby.size === 2, 'Wechsel');
  a.send('set', { mode: 'street9' }); await wait(80); assert.ok(ROOM_MODES.includes(a.got.lobby.mode)); a.send('set', { mode: 's2', bots: 1 }); await a.until(q => q.got.lobby.mode === 's2', 'zurück'); a.send('set', { bot: [0, 1] }); a.send('set', { bot: [1, 1] }); b.send('set', { ready: 1 }); await a.until(q => q.got.lobby.ok, 'bereit'); a.send('start'); await a.until(q => q.n.st > 5, 'Match'); assert.equal(a.got.start.roster.length, 4); assert.equal(a.got.start.mode, 'street'); assert.ok([...app.rooms.rooms.values()][0].match.g.every(g => g.off));
});
