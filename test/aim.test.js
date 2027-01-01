// Freies Zielen am Handy: Zug vom Schussknopf → Eingabe → Flugrichtung des Balls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../client/input.js';
import { Touch, targetFrom } from '../client/touch.js';
import { createMatch, stepMatch, setInput, queueInput } from '../shared/match.js';
import { L, W, GW, wrap, TICK } from '../shared/core.js';

function setup(t, origin = { x: 0, z: 0 }) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'navigator'); globalThis.addEventListener = () => {}; Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [] } });
  t.after(() => { delete globalThis.addEventListener; if (old) Object.defineProperty(globalThis, 'navigator', old); else delete globalThis.navigator; });
  const i = new Input({ addEventListener() {} }), h = i.touch = new Touch(); h.enable(true); h.show('solo');
  const read = (dt = 1 / 60, active = true) => i.read(dt, [1, 0], active, () => null, (p, pw) => targetFrom(origin, p.y, p.x, L, pw)); read(); return { i, h, read };      // Kamera blickt nach +x
}

test('Zielpunkt: aufs Tor in Schusshöhe, sonst flach hinter dem Rand, Richtung immer exakt', () => {
  for (const o of [{ x: 0, z: 0 }, { x: 22, z: 12 }, { x: -29, z: -17 }, { x: 29, z: 5 }]) for (let k = 0; k < 72; k++) {
    const a = k * Math.PI / 36 + 0.01, g = targetFrom(o, Math.sin(a), Math.cos(a), L, 0.5), d = Math.hypot(g.x - o.x, g.z - o.z);
    assert.ok(d > 1.4, `zu nah ${d}`); assert.ok(Math.abs(wrap(Math.atan2(g.x - o.x, g.z - o.z) - a)) < 1e-6); assert.ok(Math.abs(g.x) <= L + 4 && Math.abs(g.z) <= W + 4, 'übersteht die Prüfung des Servers');
  }
  assert.ok(targetFrom({ x: 15, z: 0 }, 1, 0.1, L, 0.5).y > 0.6); assert.equal(targetFrom({ x: 15, z: 0 }, 0, 1, L, 0.5).y, 0.25); assert.equal(targetFrom({ x: -15, z: 0 }, -1, 0, L, 0.5).y, 0.25, 'eigenes Tor: keine Hilfe');
});
test('Ziehen und Laufen gleichzeitig, Schuss genau beim Loslassen, danach wieder normal', t => {
  const { i, h, read } = setup(t); h.move(0, -1); h.press('shoot'); h.drag(60, 0); let r; for (let k = 0; k < 30; k++) r = read();
  assert.ok(r.target && i.state.sh === 0 && i.charge > 0.4); assert.ok(Math.abs(i.state.x + 1) < 1e-9, 'läuft zurück, zielt zur Seite'); assert.ok(i.state.tz > W);
  h.lift('shoot'); r = read(); assert.deepEqual([i.state.sh, i.state.m, h.pull], [1, 1, null]); assert.ok(i.state.pw > 0.4); const { tx, tz } = i.state;
  h.move(1, 0); r = read(); assert.equal(r.target, null, 'Pfeil verschwindet'); assert.deepEqual([i.state.m, i.state.tx, i.state.tz], [1, tx, tz], 'Ziel bleibt kurz erhalten, falls eine Eingabe verloren geht'); for (let k = 0; k < 25; k++) read(); assert.equal(i.state.m, 0); assert.equal(i.state.sh, 1, 'nur ein Schuss');
});
test('Kurzer Wisch zwischen zwei Bildern zählt, Tippen zielt wie bisher, Zurückziehen hebt das Zielen auf', t => {
  const { i, h, read } = setup(t); h.press('shoot'); h.drag(-40, 40); h.lift('shoot'); read(); read(); assert.deepEqual([i.state.sh, i.state.m], [1, 1]); assert.ok(i.state.tz < 0);
  for (let k = 0; k < 25; k++) read(); h.press('shoot'); h.drag(5, 3); read(); h.lift('shoot'); read(); assert.deepEqual([i.state.sh, i.state.m], [2, 0], 'Zittern ist kein Zielen');
  h.press('shoot'); h.drag(50, 0); read(); assert.equal(i.state.m, 1); h.drag(3, 0); read(); assert.equal(i.state.m, 0); h.lift('shoot'); read(); assert.equal(i.state.sh, 3);
  h.press('shoot'); h.drag(0, 50); h.lift('shoot'); read(); read(); h.press('pass'); read(); h.lift('pass'); read(); assert.deepEqual([i.state.p, i.state.m], [1, 0], 'der Pass danach folgt wieder dem Stick');
});
test('Szene, Pause und Duell: kein hängender Zug', t => {
  const { i, h, read } = setup(t); h.press('shoot'); h.drag(0, 50); read(); h.hide(true); assert.equal(h.pull, null); read(1 / 60, false); assert.deepEqual([i.state.sh, i.state.m], [0, 0]); h.hide(false);
  h.press('shoot'); h.drag(0, 50); h.press('menu'); assert.equal(h.pull, null); h.show('shooter'); h.press('shoot'); h.drag(50, 0); assert.equal(h.pull, null, 'Duell behält seinen Zielpunkt');
});

/** Schuss über die ganze Kette, Rückgabe: Abweichung der Flugrichtung vom Pfeil. */
function shot(angle, { online = false, team = 0, n = 1, pw = 0.5, seed = 1 } = {}) {
  const roster = [...Array(n * 2)].map((_, i) => ({ peer: 'p' + i, name: 'P', team: i < n ? 0 : 1 })), m = createMatch({ roster, seed }), j = team ? n : 0, p = m.p[j]; while (m.ph !== 'play') stepMatch(m);
  m.p.forEach((q, k) => { if (q !== p) Object.assign(q, { x: -25 + k * 2, z: -16 }); }); Object.assign(p, { x: 2, z: 1, ry: Math.PI / 2, vx: 0, vz: 0 }); Object.assign(m.b, { x: 2.62, z: 1, vx: 0, vz: 0 }); let c = 0;
  const put = i => { if (online) queueInput(m, j, [{ n: ++c, ...i }]); else setInput(m, j, i); stepMatch(m, TICK); }; for (let k = 0; k < 10; k++) put({ x: 0, z: 0 });
  const g = targetFrom(m.b, Math.sin(angle), Math.cos(angle), team ? -L : L, pw); for (let k = 0; k < 12 && !m.shot; k++) put({ sh: 1, pw, m: 1, tx: g.x, ty: g.y, tz: g.z }); assert.ok(m.shot, 'Schuss ausgelöst'); assert.ok(Math.hypot(m.b.vx, m.b.vz) > 12);
  return wrap(Math.atan2(m.b.vx, m.b.vz) - angle);
}
for (const n of [1, 2]) test(`${n} gegen ${n}: Ball fliegt in alle zwölf Richtungen dorthin, wohin der Pfeil zeigt (Solo und Server, beide Teams)`, () => {
  for (const online of [false, true]) for (const team of [0, 1]) for (let k = 0; k < 12; k++) { let sum = 0; for (let seed = 1; seed <= 8; seed++) { const e = shot(k * Math.PI / 6, { online, team, n, seed }); assert.ok(Math.abs(e) < 0.36, `Richtung ${k * 30}°: ${e}`); sum += e; } assert.ok(Math.abs(sum / 8) < 0.09, `Mittel bei ${k * 30}°: ${sum / 8}`); }
});
test('Nach vorn und zur Seite höchstens wenige Grad Streuung', () => { let worst = 0; for (let k = 1; k <= 5; k++) for (let seed = 1; seed <= 20; seed++) worst = Math.max(worst, Math.abs(shot(k * Math.PI / 6, { seed }))); assert.ok(worst < 0.1, `${worst}`); });
test('Gezielt ins linke und rechte Eck: der Ball kommt an der gezeigten Stelle an', () => {
  for (const side of [-1, 1]) { const m = createMatch({ roster: [{ peer: 'a', name: 'A', team: 0 }, { peer: 'b', name: 'B', team: 1 }], seed: 4 }); while (m.ph !== 'play') stepMatch(m); Object.assign(m.p[1], { x: -20, z: 15 }); m.g[1].off = 1; Object.assign(m.p[0], { x: 14, z: 0, ry: Math.PI / 2 }); Object.assign(m.b, { x: 14.6, z: 0 }); for (let k = 0; k < 10; k++) stepMatch(m);
    const g = targetFrom(m.b, L - m.b.x, side * (GW - 1), L, 0.6); setInput(m, 0, { sh: 1, pw: 0.6, m: 1, tx: g.x, ty: g.y, tz: g.z }); for (let k = 0; k < 150 && m.ph === 'play'; k++) stepMatch(m); assert.equal(m.ph, 'goal'); assert.equal(Math.sign(m.b.z), side); }
});
