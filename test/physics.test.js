// Ballphysik, Kollisionen, Schuss und Pass, Spielerbewegung und Torwart mit messbaren Grenzen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBall, flyBall, bounceOff, collideArena, ballSpeed, solveShot, solveRoll, dragCoefficient } from '../shared/ball.js';
import { strike, bodyContact } from '../shared/kick.js';
import { createMatch, stepMatch, setInput } from '../shared/match.js';
import { createPlayer, stepPlayer, emptyInput } from '../shared/player.js';
import { L, W, GW, GH, BR, POST, GRAVITY, TICK, ACT } from '../shared/core.js';
import { roll, shots } from '../tools/physics.js';
import { shotRate } from '../tools/balance.js';

const R = 0.11, ball = o => Object.assign(createBall(), o), near = (a, b, tol, text) => assert.ok(Math.abs(a - b) <= tol, `${text}: ${a} statt ${b}`);
const energy = b => (b.vx ** 2 + b.vy ** 2 + b.vz ** 2) / 2 + GRAVITY * (b.y - BR) + R * R / 3 * (b.wx ** 2 + b.wy ** 2 + b.wz ** 2);
const game = (seed = 1) => { const m = createMatch({ roster: [{ peer: 'a', name: 'A', team: 0 }, { peer: 'b', name: 'B', team: 1 }], seed }); m.ph = 'play'; return m; };

test('Bildrate: gleiche Bahn bei 30, 60, 144 und 240 Schritten pro Sekunde', () => {
  const run = hz => { const b = ball({ y: 0.5, vx: 24, vy: 5, vz: 3, wy: 60, wz: 20 }); for (let k = 0; k < hz * 1.5; k++) flyBall(b, 1 / hz); return b; }, ref = run(960);
  for (const hz of [30, 60, 144, 240]) { const b = run(hz); assert.ok(Math.hypot(b.x - ref.x, b.y - ref.y, b.z - ref.z) < 0.2, `${hz}: ${Math.hypot(b.x - ref.x, b.y - ref.y, b.z - ref.z)}`); }
});
test('Energie nimmt nie zu: Flug, Aufprall, Rutschen, Banden und Pfosten bei bis zu 45 m/s', () => {
  for (let k = 0; k < 400; k++) {
    const r = n => Math.sin(k * 12.9898 + n * 78.233) * 43758.5453 % 1, b = ball({ x: r(1) * 25, y: 0.3 + Math.abs(r(2)) * 3, z: r(3) * 15, vx: r(4) * 45, vy: r(5) * 12, vz: r(6) * 45, wx: r(7) * 80, wy: r(8) * 80, wz: r(9) * 80 }); let e = energy(b);
    for (let i = 0; i < 240; i++) { for (let q = 0; q < 4; q++) { flyBall(b, TICK / 4); collideArena(b, () => {}); } const now = energy(b); assert.ok(now <= e * 1.002 + 0.12, `Fall ${k}, Schritt ${i}: ${e} -> ${now}`); e = now; assert.ok(Number.isFinite(e) && b.y >= BR - 1e-9 && Math.abs(b.x) < L + 3 && Math.abs(b.z) <= W, 'im Spielfeld'); }
  }
});
test('Luftwiderstand: hoher Beiwert langsam, niedriger schnell; Bremsung wächst mit dem Tempo', () => {
  assert.ok(dragCoefficient(5) > 0.45 && dragCoefficient(25) < 0.21); const loss = v => { const b = ball({ y: 3, vx: v }); flyBall(b, TICK); return (v - b.vx) / TICK; }; assert.ok(loss(30) > loss(20) && loss(20) > loss(8)); near(loss(30), 9.5, 1.5, 'Bremsung bei 30 m/s');
});
test('Magnus: Effet krümmt seitlich, Rückwärtsdrall trägt, Vorwärtsdrall senkt, spiegelgleich', () => {
  const fly = w => { const b = ball({ y: 1.5, vx: 25, vy: 5, ...w }); while (b.x < 15) flyBall(b, TICK); return b; }, none = fly({}), left = fly({ wy: 60 }), right = fly({ wy: -60 });
  assert.ok(right.z > 0.7 && right.z < 3, `${right.z}`); near(left.z, -right.z, 1e-9, 'Spiegelung'); assert.ok(fly({ wz: 40 }).y > none.y + 0.4); assert.ok(fly({ wz: -40 }).y < none.y - 0.4); near(none.z, 0, 1e-9, 'ohne Drall gerade');
});
test('Boden: Fall aus 2 m springt 45 bis 75 cm, Rutschen geht in Rollen über, Ball kommt zur Ruhe', () => {
  const b = ball({ y: 2 + BR }); let up = 0, h = 0; for (let k = 0; k < 200 && up < 2; k++) if (flyBall(b, TICK)) up++; else if (up) h = Math.max(h, b.y - BR); assert.ok(h > 0.45 && h < 0.75, `${h}`);
  const s = roll({ vx: 14 }, 1.5); near(-s.wz * R, s.vx, 0.15, 'rollt ohne Rutschen'); assert.ok(s.vx < 14 * 0.65); const still = roll({ vx: 15, vz: 4, wz: -15 / R }, 20); assert.ok(still.t < 12 && ballSpeed(still) < 0.011, `${still.t}`);
});
test('Drall wirkt beim Aufspringen: Vorwärtsdrall beschleunigt, Rückwärtsdrall bremst', () => {
  const hop = w => { const b = ball({ y: BR + 0.02, vx: 10, vy: -6, wz: w }); while (!flyBall(b, TICK)); return b.vx; }; assert.ok(hop(-150) > hop(0) + 1.5); assert.ok(hop(80) < hop(0));
});
test('Pfosten und Latte: Einfallswinkel, Innenpfosten, Unterkante, nichts fliegt hindurch', () => {
  let post = 0; for (let v = 15; v <= 50; v += 5) for (let k = -12; k <= 8; k++) for (const bar of [false, true]) {
    const o = k * 0.025, b = ball(bar ? { x: L - 6, y: GH + o, z: 0.5, vx: v } : { x: L - 6, y: 1, z: GW + o, vx: v }); let hit = false;
    for (let i = 0; i < 400 && !hit && b.x < L + 1; i++) { b.vy = 0; b.x += b.vx * 0.16 / v; const y = b.y; collideArena(b, t => { if (t === 'post') hit = true; }); if (!hit) b.y = y; }
    assert.ok(hit, `${bar ? 'Latte' : 'Pfosten'} Tempo ${v} Versatz ${o}`); post++;
  } assert.equal(post, 336);      // weiter außen steht die Bande vor dem Pfosten
  const p = ball({ x: L - 0.33, y: 1, z: GW - 0.05, vx: 20 }); assert.ok(bounceOff(p, L, 1, GW, POST, 0.65) > 5); assert.ok(p.vx < 0 && p.vz < 0, 'springt zurück und zur Tormitte');
  const under = ball({ x: L - 0.1, y: GH - 0.3, z: 0, vx: 18 }); assert.ok(bounceOff(under, L, GH, 0, POST, 0.65) > 0); assert.ok(under.vy < 0, 'von der Unterkante nach unten');
});
test('Schussrechner trifft das Ziel auf 10 cm genau: Entfernung, Winkel, Tempo, Effet', () => {
  for (const d of [8, 14, 20, 27]) for (const z of [-6, 0, 6]) for (const side of [-70, 0, 70]) for (const v of [21, 27, 31]) {
    const b = ball({ x: L - d, z }), hit = strike(side, 12), k = solveShot(b, L, 1.4, 2, v, hit), s = Math.sin(k.yaw), c = Math.cos(k.yaw); Object.assign(b, { vx: s * v, vy: k.vy, vz: c * v }, hit(s, c)); let q = { ...b }; while (b.x < L) { q = { ...b }; flyBall(b, TICK); }
    const f = (L - q.x) / (b.x - q.x); near(q.z + (b.z - q.z) * f, 2, 0.1, `z ${d}/${z}/${side}/${v}`); near(q.y + (b.y - q.y) * f, 1.4, 0.1, `y ${d}/${z}/${side}/${v}`);
  }
});
test('Pässe: berechenbares Tempo beim Empfänger auf 5 bis 25 m', () => {
  for (const d of [5, 10, 15, 20, 25]) { const p = solveRoll(d, 7), b = ball({ vx: p.v, wz: -p.v / R }); let t = 0; while (b.x < d && t < 6) { flyBall(b, TICK); t += TICK; } near(b.vx, 7, 0.5, `Tempo ${d} m`); near(t, p.t, 0.12, `Dauer ${d} m`); }
});
test('Körper: harter Ball prallt ab, auch vom Gestürzten; wer schoss, trifft sich nicht selbst; kein Durchschlag', () => {
  for (const v of [18, 30, 45]) for (const o of [-0.4, 0, 0.4]) { const m = game(); Object.assign(m.p[0], { x: -20, z: 10 }); Object.assign(m.p[1], { x: 5, z: o }); Object.assign(m.b, { x: 0, y: 1, z: 0, vx: v }); m.g.forEach(g => { g.off = 1; }); let blocked = false; for (let i = 0; i < 40 && !blocked; i++) { stepMatch(m); blocked = m.events.some(e => e[0] === 'block'); } assert.ok(blocked, `${v} m/s, Versatz ${o}`); assert.ok(m.b.x < 6); }
  const m = game(); Object.assign(m.p[1], { x: 5, z: 0, act: ACT.FALL, stun: 0.9 }); Object.assign(m.b, { x: 4.6, y: BR, z: 0, vx: 9 }); assert.ok(bodyContact(m)); assert.ok(m.b.vx < 0); Object.assign(m.b, { x: 4.6, y: 1.2, vx: 9 }); assert.equal(bodyContact(m), false, 'über den Liegenden hinweg');
  const k = game(); Object.assign(k.p[0], { x: 0, z: 0, kcd: 0.3 }); Object.assign(k.b, { x: 0.3, z: 0, vx: 25 }); k.touch = 0; assert.equal(bodyContact(k), false);
});
test('Spieler: Antritt, Bremsweg und Wende in realistischen Grenzen', () => {
  const p = createPlayer({ team: 0, name: 'x' }), go = x => ({ ...emptyInput(), x, s: 1 }); let t = 0; while (p.vx < 8.5 && t < 2) { stepPlayer(p, go(1), TICK); t += TICK; } assert.ok(t > 0.4 && t < 0.65, `Antritt ${t}`);
  const x = p.x; while (p.vx > 0) stepPlayer(p, go(-1), TICK); assert.ok(p.x - x > 1 && p.x - x < 2, `Bremsweg ${p.x - x}`); for (let k = 0; k < 90; k++) stepPlayer(p, go(-1), TICK); assert.ok(p.vx > -8.71, 'Höchsttempo');
});
test('Körperkontakt: Impuls bleibt erhalten, Reihenfolge egal', () => {
  const run = flip => { const m = game(); const [a, b] = flip ? [m.p[1], m.p[0]] : m.p; Object.assign(a, { x: -0.6, z: 0, vx: 8 }); Object.assign(b, { x: 0.6, z: 0.1, vx: -2 }); m.b.x = 20; for (let k = 0; k < 20; k++) { a.i.x = 1; a.i.s = 1; b.i.x = 0; stepMatch(m); } return [a.x, a.z, b.x, b.z].map(v => Math.round(v * 1e6)); };
  assert.deepEqual(run(false), run(true)); const [ax, , bx] = run(false); assert.ok(bx > ax && bx / 1e6 > 0.6, 'der Stehende wird weggeschoben');
});
test('Abschirmen: Mit dem Körper zwischen Gegner und Ball bleibt der Ball beim Führenden', () => {
  const keeps = shield => { const m = game(); Object.assign(m.p[0], { x: 0, z: 0, ry: Math.PI / 2 }); m.b.x = 0.62; m.ownT = 1; for (let k = 0; k < 10; k++) stepMatch(m); Object.assign(m.p[1], shield ? { x: m.p[0].x - 0.42, z: 0, ry: Math.PI / 2 } : { x: m.b.x + 0.25, z: 0, ry: -Math.PI / 2 }); for (let k = 0; k < 25; k++) stepMatch(m); return m.b.own === 0; }; assert.ok(keeps(true)); assert.equal(keeps(false), false);
});
test('Torwart: Quote fällt mit der Entfernung, bleibt aber überall schlagbar und haltbar', () => {
  const q = [7, 11, 15, 22].map(d => shotRate(d, 0.8, 150)); assert.ok(q[0] > 0.55 && q[0] < 0.95, `${q}`); assert.ok(q[0] > q[1] + 0.15 && q[1] > q[2] + 0.05 && q[3] < 0.25, `${q}`); assert.ok(q[2] > 0.02, `${q}`);
});
test('Bot-Matches: Torquote, Pässe und Rechenzeit im gesunden Bereich', () => {
  const r = shots(2, 14), goals = r.list.filter(s => s.out === 'goal').length / r.list.length; assert.ok(goals > 0.22 && goals < 0.52, `Torquote ${goals}`); assert.ok(r.passOk / r.pass > 0.6, `Pässe ${r.passOk / r.pass}`); assert.ok(r.ms / r.n < 0.4, `${r.ms / r.n} ms je Schritt`);
});
test('Effet am Freistoß: Kurve nach innen schlägt den geraden Schuss mindestens gleich gut', () => {
  const rate = fs => { let goals = 0; for (let k = 0; k < 90; k++) { const m = createMatch({ roster: [{ peer: 'a', name: 'A', team: 0 }, { peer: 'b', name: 'B', team: 1, bot: 1 }], mode: 'duel', seed: k }), s = k % 2 ? 1 : -1; while (m.duel.st !== 'aim') stepMatch(m); setInput(m, 0, { sh: 1, pw: 0.65, m: 1, tx: L, tz: s * 2.8, ty: 1.9, fs: -fs * s }); while (m.duel.st !== 'result') stepMatch(m); goals += m.duel.goal; } return goals / 90; };
  const bent = rate(1), straight = rate(0); assert.ok(bent > 0.25 && bent < 0.8, `${bent}`); assert.ok(bent >= straight - 0.05, `${bent} gegen ${straight}`);
});
test('Bots beider Teams drehen den Ball nach innen, nicht nach außen', () => {
  const inward = [0, 0], total = [0, 0];
  for (let seed = 0; seed < 14; seed++) { const m = createMatch({ roster: [0, 1].map(t => ({ peer: 'b' + t, name: 'B', team: t, bot: 1 })), seed }); while (m.ph !== 'end') { stepMatch(m); for (const [e, who] of m.events.splice(0)) if (e === 'shot') { const i = m.p[who].i, team = m.p[who].team, side = Math.sign(m.b.wx * m.b.vy + m.b.wy * -m.b.vx); if (i.fs && Math.abs(m.b.wy) > 30) { total[team]++; if (side !== Math.sign(i.tz)) inward[team]++; } } } }
  for (const t of [0, 1]) { assert.ok(total[t] > 5, `${total}`); assert.ok(inward[t] / total[t] > 0.95, `Team ${t}: ${inward[t]}/${total[t]}`); }
});
test('Spiegelprobe: vertauschte Farben ergeben bis zur ersten Grätsche oder zum ersten Tor exakt das gespiegelte Match', () => {
  let steps = 0;      // danach springt der Ball zufällig nach links oder rechts ab, das ist im Mittel fair, aber nicht spiegelgleich
  for (const size of [1, 2]) for (let seed = 1; seed <= 30; seed++) {
    const make = first => { const m = createMatch({ roster: [...Array(size * 2)].map((_, i) => ({ peer: 'b' + i, name: 'B', team: i < size ? first : 1 - first, bot: 1 })), seed }); m.rng.gauss = () => 0; if (size === 1) m.p.forEach((p, i) => { p.z = i ? -0.4 : 0.7; }); return m; }, a = make(0), b = make(1); let loose = false;
    for (let k = 0; k < 4000 && !loose; k++) { stepMatch(a); stepMatch(b); steps++; loose = [...a.events, ...b.events].some(e => e[0] === 'tackle' || e[0] === 'goal'); a.events.length = b.events.length = 0; if (loose) break; a.p.forEach((p, i) => assert.ok(Math.abs(p.x + b.p[i].x) + Math.abs(p.z - b.p[i].z) < 1e-3, `${size} gegen ${size}, Startwert ${seed}, Schritt ${k}, Spieler ${i}`)); }
  }
  assert.ok(steps > 8000, `${steps}`);
});
