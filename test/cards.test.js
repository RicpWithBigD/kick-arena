// Fouls, Karten und Platzverweis: Regeln, Ablauf, Solo und online.
import test from 'node:test';
import assert from 'node:assert/strict';
import { keyOf, learn } from './keys.js';
import { WebSocket } from 'ws';
import { createMatch, stepMatch, snapshot, setInput } from '../shared/match.js';
import { callFoul, judge, REASONS, SECOND } from '../shared/referee.js';
import { L } from '../shared/core.js';
import { createApp } from '../server/app.js';

const YELLOW = 1, RED = 2, WARN = 3, BEHIND = 0, SLANT = 0.8, FRONT = 3;
const roster = (n, bot = 0) => [...Array(n * 2)].map((_, i) => ({ peer: 'p' + i, name: 'P' + i, team: i < n ? 0 : 1, bot }));
const until = (m, f, max = 9000) => { const ev = []; let n = 0; while (!f(m) && n++ < max) { stepMatch(m); ev.push(...m.events); m.events.length = 0; } assert.ok(f(m), 'Zustand nicht erreicht: ' + m.ph); return ev; };
const phase = ph => m => m.ph === ph;
/** Match mit ruhiger Ausgangslage: Foulender p, Gefoulter q in der Mitte, Ball bei q. */
function scene(n = 1, seed = 3) {
  const m = createMatch({ roster: roster(n), seed }); until(m, phase('play')); const p = m.p[0], q = m.p[n];
  Object.assign(p, { x: 0, z: 0 }); Object.assign(q, { x: 1, z: 0, vx: 0, vz: 0 }); Object.assign(m.b, { x: 1.6, z: 0 }); return { m, p, q };
}
const goalNow = m => { Object.assign(m.b, { x: L + 0.2, z: 0, y: 0.5, vx: 12, vz: 0, own: -1 }); return [...until(m, phase('goal')), ...until(m, phase('play'))]; };

test('Regeltabelle: gleiche Szene ergibt immer dieselbe Karte', () => {
  const { m, p, q } = scene(2), card = (angle, o = {}) => { Object.assign(p, { fc: o.fc || 0, tkD: o.far ? 9 : 1 }); return judge(m, p, q, angle, o.pen); };
  assert.equal(card(FRONT).card, 0, 'normaler Zweikampf: nur Freistoß'); assert.equal(card(SLANT).card, WARN); assert.equal(card(BEHIND).card, YELLOW); assert.equal(card(FRONT, { far: 1 }).card, YELLOW);
  assert.deepEqual(card(BEHIND, { far: 1 }), { card: RED, reason: 1 }); assert.equal(card(SLANT, { far: 1, pen: 1 }).card, RED); assert.equal(card(BEHIND, { pen: 1 }).card, YELLOW);
  assert.deepEqual([0, 1, 2, 3, 9].map(fc => card(FRONT, { fc }).card), [0, WARN, YELLOW, YELLOW, YELLOW], 'Wiederholung allein ist nie direkt Rot'); assert.equal(REASONS[card(FRONT, { fc: 2 }).reason], 'Wiederholtes Foul');
  for (let i = 0; i < 50; i++) assert.equal(card(BEHIND).card, YELLOW);
});
test('Notbremse: nur wer allein mit Ball aufs Tor zuläuft', () => {
  const { m, p, q } = scene(2), mate = m.p[1]; Object.assign(q, { x: -18, z: 1, vx: -6 }); Object.assign(m.b, { x: -18.6, z: 1, own: 2 }); Object.assign(mate, { x: 10, z: 0 }); p.tkD = 1;
  assert.deepEqual([judge(m, p, q, BEHIND, false).card, judge(m, p, q, FRONT, false).card], [RED, YELLOW]); assert.equal(judge(m, p, q, FRONT, false).reason, 3);
  mate.x = -25; assert.equal(judge(m, p, q, BEHIND, false).card, YELLOW, 'Mitspieler sichert ab'); mate.x = 10; q.vx = 6; assert.equal(judge(m, p, q, BEHIND, false).card, YELLOW, 'läuft vom Tor weg'); q.vx = -6; q.x = 5; m.b.x = 4.5; assert.equal(judge(m, p, q, BEHIND, false).card, YELLOW, 'zu weit weg');
});
for (const n of [1, 2]) {
  test(`${n} gegen ${n}: Gelb wird gespeichert, zweite Gelbe ist Gelb-Rot mit Sperre bis zum nächsten Tor`, () => {
    const { m, p, q } = scene(n); callFoul(m, p, q, BEHIND); callFoul(m, p, q, BEHIND); assert.deepEqual([p.fc, p.yc, p.off], [1, 1, 0], 'keine doppelte Karte');
    let ev = until(m, phase('play')); assert.deepEqual(ev.filter(e => e[0] === 'card'), [['card', 0, YELLOW, 1]]); assert.equal(snapshot(m).p[0][7], 1);
    callFoul(m, p, q, BEHIND); ev = until(m, phase('fk')); assert.deepEqual(ev.filter(e => e[0] === 'card'), [['card', 0, RED, 1 + SECOND]]); assert.deepEqual([p.off, p.rc], [1, 1]);
    until(m, phase('play')); const at = [p.x, p.z]; for (let i = 0; i < 300; i++) { setInput(m, 0, { x: 1, z: -1, s: 1, sh: i, t: i, p: i }); stepMatch(m); if (m.ph !== 'play') break; } assert.deepEqual([p.x, p.z], at, 'gesperrt: keine Bewegung, kein Schuss');
    if (m.ph !== 'play') until(m, phase('play')); if (p.off) { ev = goalNow(m); assert.deepEqual(ev.filter(e => e[0] === 'back'), [['back', 0, 0, 0]]); }
    assert.deepEqual([p.off, p.yc, p.fc], [0, 0, 0]); const x = p.x; for (let i = 0; i < 30; i++) { setInput(m, 0, { x: 1, z: 0 }); stepMatch(m); } assert.ok(p.x > x + 1, 'spielt wieder mit');
  });
  test(`${n} gegen ${n}: direkte Rote Karte`, () => {
    const { m, p, q } = scene(n); p.tkD = 9; callFoul(m, p, q, BEHIND); const ev = until(m, phase('fk')); assert.deepEqual(ev.filter(e => e[0] === 'card'), [['card', 0, RED, 1]]); assert.deepEqual([p.off, p.yc, p.rc], [1, 0, 1]);
  });
}
test('Zwei Sperren im selben Team: jeder kommt nach dem nächsten Tor zurück, das Spiel läuft weiter', () => {
  const { m, q } = scene(2); for (const j of [0, 1]) { m.p[j].tkD = 9; callFoul(m, m.p[j], q, BEHIND); until(m, phase('play')); } assert.deepEqual(m.p.map(p => p.off), [1, 1, 0, 0]); goalNow(m); assert.deepEqual(m.p.map(p => p.off), [0, 0, 0, 0]);
});
test('Solo: Bots spielen in Unterzahl zu Ende, auch wenn ein Team keinen Feldspieler hat', () => {
  for (const n of [1, 2]) for (let seed = 0; seed < 6; seed++) {
    const m = createMatch({ roster: roster(n, 1), seed, time: 120 }); until(m, phase('play')); let count = 0;
    for (const p of m.p.slice(0, n)) { p.tkD = 9; if (m.ph !== 'play') until(m, phase('play')); if (!p.off) { callFoul(m, p, m.p[n], BEHIND); count++; } } assert.ok(count); until(m, phase('end'), 60 * 1500); assert.ok(m.sc[0] !== m.sc[1]);
  }
});

// ---------- online ----------
const wait = ms => new Promise(r => setTimeout(r, ms)), eventually = async (f, what) => { for (let i = 0; i < 900; i++) { if (f()) return; await wait(20); } assert.fail('Zeitüberschreitung: ' + what); };
async function online(t, mode) {
  const app = createApp({ countdownMs: 50, log: () => {} }); await new Promise(r => app.http.listen(0, '127.0.0.1', r)); t.after(() => app.close()); const url = 'ws://127.0.0.1:' + app.http.address().port;
  const join = async (d, token) => { const ws = new WebSocket(url), c = { ws, ev: [], n: 0 }; c.send = (k, x) => ws.send(JSON.stringify({ k, d: x })); ws.on('open', () => c.send('hello', { token, key: keyOf(token) })); ws.on('message', b => { const m = learn(JSON.parse(b)); if (m.k === 'hi') { c.token = m.d.token; if (d) c.send('join', d); } else if (m.k === 'st') { c.st = m.d; c.ev.push(...m.d.ev); } else c[m.k] = m.d; }); await eventually(() => (d ? c.lobby : c.start), 'Beitritt'); return c; };
  const all = [await join({ kind: 'create', mode, name: 'A' })]; while (all.length < (mode === '2' ? 4 : 2)) all.push(await join({ kind: 'code', code: all[0].lobby.code, name: 'B' }));
  for (const c of all) c.send('set', { ready: 1 }); await eventually(() => all[0].lobby.ok, 'bereit'); all[0].send('start'); await eventually(() => all.every(c => c.st?.ph === 'play'), 'Anpfiff');
  return { all, join, m: [...app.rooms.rooms.values()][0].match };
}
for (const mode of ['1', '2']) test(`Online ${mode} gegen ${mode}: echte Grätschen, Gelb, Gelb-Rot, Sperre und Rückkehr bei allen gleich`, async t => {
  const { all, join, m } = await online(t, mode), by = all[0].start.me, p = m.p[by], on = m.p.findIndex(q => q.team !== p.team), q = m.p[on]; let presses = 0, n = 0;
  const slide = async (dist, far) => {
    m.p.forEach((o, j) => { if (j !== by && j !== on) Object.assign(o, { x: -20, z: 14 }); }); Object.assign(p, { x: 0, z: 0, vx: 0, vz: 0, ry: Math.PI / 2, tkcd: 0, stun: 0 }); Object.assign(q, { x: dist, z: 0, vx: 0, vz: 0, ry: Math.PI / 2, stun: 0 }); Object.assign(m.b, { x: far ? 10 : dist + 0.62, y: 0.24, z: far ? 9 : 0, vx: 0, vz: 0 });
    presses++; all[0].send('in', { list: [{ n: ++n, t: presses }] }); await eventually(() => m.ph === 'foul', 'Foul');
  };
  const cards = c => c.ev.filter(e => e[0] === 'card');
  await slide(1.5); await eventually(() => all.every(c => cards(c).length === 1 && c.st.p[by][7] === 1), 'Gelb bei allen'); for (const c of all) assert.deepEqual(cards(c)[0], ['card', by, YELLOW, 1]);
  await eventually(() => m.ph === 'play' || m.ph === 'fk', 'weiter'); m.ph = 'play'; await slide(1.5); await eventually(() => all.every(c => cards(c).length === 2 && c.st.p[by][6] === 1 && c.st.ph !== 'foul'), 'Gelb-Rot bei allen'); for (const c of all) assert.deepEqual(cards(c)[1], ['card', by, RED, 1 + SECOND]);
  // Wer gesperrt ist, kann sich auch mit gefälschten Eingaben oder durch Neuverbinden nicht zurückbringen.
  const x = p.x; all[0].send('in', { list: [{ n: ++n, x: 1, s: 1, sh: 5, t: 9, off: 0, back: 0 }] }); all[0].send('set', { off: 0, yc: 0 }); all[0].ws.terminate(); await wait(150); const again = await join(null, all[0].token); await eventually(() => again.st?.p[by][6] === 1, 'nach Rückkehr weiter gesperrt'); assert.equal(p.x, x); all[0] = again;
  m.ph = 'play'; Object.assign(m.b, { x: L + 0.2, z: 0, y: 0.5, vx: 12, vz: 0, own: -1 }); await eventually(() => all.every(c => c.ev.some(e => e[0] === 'back' && e[1] === by) && !c.st.p[by][6] && !c.st.p[by][7]), 'Rückkehr bei allen');
});
test('Online: direkte Rote Karte durch Grätsche ohne Chance auf den Ball', async t => {
  const { all, m } = await online(t, '1'), by = all[0].start.me, p = m.p[by], q = m.p[1 - by]; Object.assign(p, { x: 0, z: 0, vx: 0, vz: 0, ry: Math.PI / 2 }); Object.assign(q, { x: 1.5, z: 0, vx: 0, vz: 0, ry: Math.PI / 2 }); Object.assign(m.b, { x: -9, z: 8, vx: 0, vz: 0 });
  all[0].send('in', { list: [{ n: 1, t: 1 }] }); await eventually(() => all.every(c => c.ev.some(e => e[0] === 'card') && c.st.p[by][6]), 'Rot bei allen'); for (const c of all) assert.deepEqual(c.ev.filter(e => e[0] === 'card'), [['card', by, RED, 1]]);
});
