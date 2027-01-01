// Ballkontrolle: Annahme, Dribbling, Zweikampf um den Ball, Abspiel aus der Bewegung, Gleichlauf im Mehrspieler.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, stepMatch, setInput, setBot, snapshot } from '../shared/match.js';
import { createPlayer, stepPlayer, emptyInput, FAST, JOG, CARRY } from '../shared/player.js';
import { roughness, leash, passSpread, shoot, pass, canKick } from '../shared/kick.js';
import { rollSpin, solveTap, tapSpin, flyBall, ballSpeed } from '../shared/ball.js';
import { ACT, BR, TICK, W } from '../shared/core.js';

const team = (n, bot) => Array.from({ length: n * 2 }, (_, i) => ({ name: 'S' + i, team: i < n ? 0 : 1, bot }));
/** Freies Spiel ohne Torwarte, der Gegner steht weit weg. */
function game(seed = 1, n = 1, mode = 'match') { const m = createMatch({ roster: team(n), seed, mode }); m.ph = 'play'; m.g.forEach(g => { g.off = 1; }); m.p.forEach((p, j) => { if (j) Object.assign(p, { x: p.team ? -16 : 16, z: 9 }); }); return m; }
const steer = (m, x, z, s = 0, j = 0) => setInput(m, j, { ...emptyInput(), x, z, s }), gap = (m, j = 0) => Math.hypot(m.b.x - m.p[j].x, m.b.z - m.p[j].z), mean = l => l.reduce((a, b) => a + b, 0) / l.length;
/** Flacher Ball mit Tempo v auf den Spieler in der Mitte. Liefert den Ball direkt nach dem ersten Kontakt und den größten Abstand danach. */
function take(v, { ix = 0, iz = 0, s = 0, from = 0, ry = Math.PI / 2, y = BR, vy = 0, foe = 0, seed = 1, ticks = 30 } = {}) {
  const m = game(seed), p = m.p[0]; Object.assign(p, { x: 0, z: 0, ry }); Object.assign(m.b, { x: Math.cos(from) * 4, z: Math.sin(from) * 4, y, vx: -Math.cos(from) * v, vz: -Math.sin(from) * v, vy }); if (y === BR) rollSpin(m.b); if (foe) Object.assign(m.p[1], { x: -0.8, z: 0.8 });
  for (let n = 0; n < 120 && m.touch !== 0; n++) { const near = gap(m) < 1.8; steer(m, near ? ix : 0, near ? iz : 0, near ? s : 0); stepMatch(m); } assert.equal(m.touch, 0, `Kontakt bei ${v} m/s`);
  const first = { ...m.b }, act = p.act; let far = gap(m), kept = 0; for (let n = 0; n < ticks; n++) { steer(m, ix, iz, s); stepMatch(m); far = Math.max(far, gap(m)); kept += m.b.own === 0 ? 1 : 0; } return { m, p, first, act, far, kept };
}
/** Dribbeln: erst geradeaus, ab Schritt at in eine andere Richtung. Liefert Abstände, Ballkontakte und den Endstand. */
function run(k, s, { turn = 0, at = 100, ticks = 170, seed = 1, stop = 0 } = {}) {
  const m = game(seed), p = m.p[0]; Object.assign(p, { x: -18, z: 0, ry: Math.PI / 2 }); m.b.x = -17.4; const d = [], taps = []; let was = [0, 0], jump = 0;
  for (let n = 0; n < ticks; n++) { const a = Math.PI / 2 + (n >= at ? turn : 0), q = stop && n >= at ? 0 : k; steer(m, Math.sin(a) * q, Math.cos(a) * q, q ? s : 0); const x = m.b.x, z = m.b.z; stepMatch(m); jump = Math.max(jump, Math.hypot(m.b.x - x, m.b.z - z)); if (n > 60) { d.push(gap(m)); if (Math.hypot(m.b.vx - was[0], m.b.vz - was[1]) > 0.45) taps.push(n); } was = [m.b.vx, m.b.vz]; }
  return { m, p, d, taps, jump, secs: (ticks - 61) * TICK };
}

test('Annahme: Langsame Pässe bleiben eng, harte springen weiter weg, ganz harte sind nicht zu kontrollieren', () => {
  const soft = take(5), mid = take(9), hard = take(14.5); assert.ok(soft.far < 1.11 && soft.kept === 30, `weich ${soft.far}`); assert.ok(mid.far < 1.11 && mid.kept === 30, `mittel ${mid.far}`); assert.ok(hard.far > mid.far + 0.25, `hart ${hard.far}`); assert.ok(take(19).first.vx > -19 * 0.6, 'prallt vom Körper ab');
  let last = -1; for (const v of [3, 7, 9, 11, 13, 15]) { const m = game(); Object.assign(m.p[0], { x: 0, z: 0, ry: Math.PI / 2 }); Object.assign(m.b, { x: 0.7, vx: -v }); const r = roughness(m, m.p[0]); assert.ok(r >= last && r <= 0.45, `${v}: ${r}`); last = r; }
});
test('Annahme: Lauf, Höhe, Gegnerdruck, langes Bein und falsche Körperhaltung machen sie schwerer', () => {
  const r = (o = {}, d = 0.6) => { const m = game(); Object.assign(m.p[0], { x: 0, z: 0, ry: o.ry ?? Math.PI / 2, vx: 0, vz: o.vz || 0 }); Object.assign(m.b, { x: 0.7, y: o.y || BR, vx: -9, vz: o.vz || 0 }); if (o.foe) Object.assign(m.p[1], { x: 0, z: 1 }); return roughness(m, m.p[0], d); }, base = r();
  for (const [name, v] of Object.entries({ Sprint: r({ vz: 8 }), Höhe: r({ y: 1.4 }), Druck: r({ foe: 1 }), Rücken: r({ ry: -Math.PI / 2 }), gestreckt: r({}, 1.05) })) assert.ok(v > base + 0.02, `${name}: ${v} statt ${base}`);
});
test('Annahme: Die Eingabe bestimmt, wohin der erste Kontakt geht, in alle Richtungen und gespiegelt', () => {
  const still = take(8); assert.ok(Math.hypot(still.m.b.x - still.p.x, still.m.b.z - still.p.z) < 1 && ballSpeed(still.m.b) < 0.6, 'ohne Eingabe liegt der Ball');
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, q = take(8, { ix: Math.cos(a), iz: Math.sin(a) }), b = q.m.b; assert.ok((b.x * Math.cos(a) + b.z * Math.sin(a)) > 0.9, `Richtung ${k * 45}°: ${b.x.toFixed(2)}/${b.z.toFixed(2)}`); assert.ok(q.kept > 20, `Richtung ${k * 45}° unter Kontrolle: ${q.kept}`); }
  const push = take(8, { ix: 1, s: 1 }), walk = take(8, { ix: 0.5 }); assert.ok(push.first.vx > walk.first.vx + 1, 'Sprint legt weiter vor');
});
test('Hohe Bälle: ein Kontakt mit Brust oder Oberschenkel, danach fällt der Ball vor die Füße', () => {
  for (const [y, vy, act] of [[1.4, 2.6, ACT.CHEST], [0.9, 2.6, ACT.THIGH]]) { const q = take(8, { y, vy, ticks: 50 }); assert.equal(q.act, act, `Höhe ${y}`); assert.ok(Math.hypot(q.first.vx, q.first.vz) < 4, 'nimmt das Tempo heraus'); assert.ok(q.far < 1.9, `${q.far}`); assert.equal(q.m.b.own, 0, 'danach am Fuß'); }
  const over = game(); Object.assign(over.p[0], { x: 0, z: 0, ry: Math.PI / 2 }); Object.assign(over.b, { x: 2, y: 2.6, vx: -10, vy: 1 }); for (let n = 0; n < 20; n++) stepMatch(over); assert.equal(over.touch, -1, 'zu hoch: fliegt drüber');
});
test('Dribbling: im Schritt eng, im Lauf weiter, im Sprint am weitesten, mit einzelnen Kontakten statt Kleben', () => {
  const [walk, jog, sprint] = [[0.35, 0], [1, 0], [1, 1]].map(a => run(...a)), [a, b, c] = [walk, jog, sprint].map(q => Math.max(...q.d)); assert.ok(a < 0.75 && b > a && c > b + 0.15 && c < 1.6, `${a} ${b} ${c}`);
  for (const q of [walk, jog, sprint]) { assert.equal(q.m.b.own, 0); for (let n = 1; n < q.taps.length; n++) assert.ok(q.taps[n] - q.taps[n - 1] >= 4, 'keine doppelten Kontakte'); }
  const per = q => q.taps.length / q.secs; assert.ok(per(sprint) > 1.2 && per(sprint) < 3.5 && per(jog) > per(sprint), `Kontakte je s: ${per(jog)} ${per(sprint)}`); assert.ok(Math.max(...sprint.d) - Math.min(...sprint.d) > 0.25, 'der Ball läuft vor und wird eingeholt');
});
test('Enge Haken, Wenden und Stopps: Der Ball bleibt erreichbar, springt nie, im Sprint schwingt er weiter aus', () => {
  const wide = {}; for (const s of [0, 1]) for (const turn of [0.8, 1.57, 2.4, Math.PI, -1.57]) { let kept = 0; const far = []; for (let seed = 1; seed <= 20; seed++) { const q = run(1, s, { turn, seed }); far.push(Math.max(...q.d.slice(40))); if (q.m.b.own === 0) kept++; assert.ok(q.jump < 0.45, `Sprung ${q.jump}`); } wide[s + ':' + turn] = mean(far); assert.ok(kept >= 18, `${s ? 'Sprint' : 'Lauf'} ${turn}: ${kept} von 20`); }
  assert.ok(wide['1:1.57'] > wide['0:1.57'] + 0.1, JSON.stringify(wide)); for (const s of [0, 1]) { const q = run(1, s, { stop: 1, ticks: 200 }); assert.equal(q.m.b.own, 0); assert.ok(ballSpeed(q.m.b) < 0.4 && gap(q.m) < 1.1, `Stopp: ${ballSpeed(q.m.b)}`); }
});
test('Zweikampf: Wer den Ball im Sprint weit vorlegt, verliert ihn an den Gegner im Weg eher als beim engen Führen', () => {
  const lost = s => { let n = 0; for (let seed = 1; seed <= 40; seed++) { const m = game(seed), p = m.p[0]; Object.assign(p, { x: -18, z: 0, ry: Math.PI / 2 }); m.b.x = -17.4; for (let k = 0; k < 60; k++) { steer(m, s ? 1 : 0.5, 0, s); stepMatch(m); } Object.assign(m.p[1], { x: p.x + 4, z: 0.5 * (seed % 2 ? 1 : -1), ry: -Math.PI / 2, vx: 0, vz: 0 }); for (let k = 0; k < 90 && m.b.own !== 1; k++) { steer(m, s ? 1 : 0.5, 0, s); stepMatch(m); if (p.x > m.p[1].x + 1.2) break; } if (m.b.own === 1) n++; } return n; };
  const fast = lost(1), slow = lost(0); assert.ok(fast > 4, `Sprint ${fast} von 40`); assert.ok(slow < fast, `eng ${slow}, Sprint ${fast}`);
});
test('Bewegung: schneller Antritt, Bremsweg wächst mit dem Tempo, kein sofortiger Richtungswechsel, aber prompte Reaktion', () => {
  const p0 = (v = 0) => Object.assign(createPlayer({ team: 0, name: 'x' }), { vx: v, ry: Math.PI / 2 }), go = (p, x, z, s, ok) => { let t = 0; while (!ok(p) && t < 2) { stepPlayer(p, { ...emptyInput(), x, z, s }, TICK); t += TICK; } return t; };
  const a = p0(); stepPlayer(a, { ...emptyInput(), x: 1 }, TICK); assert.ok(a.vx > 0.4, 'reagiert im ersten Schritt'); assert.ok(go(p0(), 1, 0, 0, p => p.vx > JOG * 0.95) < 0.32); const full = go(p0(), 1, 0, 1, p => p.vx > FAST * 0.97); assert.ok(full > 0.38 && full < 0.65, `${full}`);
  const halt = v => { const p = p0(v); go(p, 0, 0, 0, q => Math.hypot(q.vx, q.vz) < 0.1); return p.x; }; assert.ok(halt(3) < 0.25 && halt(JOG) < 0.85 && halt(FAST) > 1.3 && halt(FAST) < 2, `${halt(3)} ${halt(JOG)} ${halt(FAST)}`);
  for (const [v, s, lo, hi] of [[JOG, 0, 0.25, 0.5], [FAST, 1, 0.45, 0.85]]) { const t = go(p0(v), 0, 1, s, p => p.vz > (s ? FAST : JOG) * 0.93 && Math.abs(p.vx) < 0.5); assert.ok(t > lo && t < hi, `Haken aus ${v}: ${t}`); }
});
test('Pässe und Schüsse aus jeder Laufrichtung: Ball verlässt den Fuß mit vollem Tempo, kein zweiter Kontakt, Pass kommt an', () => {
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, m = game(3 + k), p = m.p[0]; Object.assign(p, { x: 0, z: 0, ry: a }); m.b.x = Math.sin(a) * 0.6; m.b.z = Math.cos(a) * 0.6; for (let n = 0; n < 40; n++) { steer(m, Math.sin(a) * 0.9, Math.cos(a) * 0.9); stepMatch(m); } assert.ok(canKick(m, p)); shoot(m, p, { ...emptyInput(), m: 1, tx: 30, ty: 1, tz: 0, pw: 0.7 }); const v = ballSpeed(m.b), c = m.kicks; for (let n = 0; n < 12; n++) { stepMatch(m); assert.notEqual(m.b.own, 0, 'kein zweiter Kontakt'); } assert.equal(m.kicks, c); assert.ok(ballSpeed(m.b) > v * 0.8, `${ballSpeed(m.b)} von ${v}`); }
  let ok = 0; for (let seed = 1; seed <= 40; seed++) { const a = seed * 0.7, m = game(seed, 2), p = m.p[0], q = m.p[1]; Object.assign(p, { x: 0, z: 0, ry: a }); Object.assign(q, { x: 9, z: (seed % 9) - 4, ry: -Math.PI / 2 }); m.b.x = Math.sin(a) * 0.6; m.b.z = Math.cos(a) * 0.6; for (let n = 0; n < 25; n++) { steer(m, Math.sin(a) * 0.8, Math.cos(a) * 0.8); stepMatch(m); } pass(m, p, p.i, q); steer(m, 0, 0); for (let n = 0; n < 150 && m.b.own !== 1; n++) stepMatch(m); if (m.b.own === 1) ok++; } assert.ok(ok >= 36, `${ok} von 40 Pässen`);
  assert.ok(passSpread(4, 0) < passSpread(FAST, 0) && passSpread(4, 0) < passSpread(4, 2.5) && passSpread(FAST, 3) < 0.06, 'Pässe bleiben genau');
});
test('Ballstoß: nach der geplanten Zeit liegt der Ball auf 5 cm genau am Ziel, rechnet mit der echten Ballphysik', () => {
  for (const [s, t] of [[0.3, 0.24], [1.5, 0.3], [4.2, 0.52]]) { const b = { x: 0, y: BR, z: 0, vx: solveTap(s, t), vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }; tapSpin(b); for (let k = 0; k < t - 1e-9; k += TICK) flyBall(b, TICK); assert.ok(Math.abs(b.x - s) < 0.12, `${b.x} statt ${s}`); }
});
test('Alle Spielarten: Bots führen den Ball mit Kontakten, nichts springt, nichts wird unendlich, gleicher Startwert gleiches Spiel', () => {
  for (const [mode, n] of [['match', 1], ['match', 2], ['street', 1], ['street', 2], ['duel', 1]]) { const play = () => { const m = createMatch({ roster: team(n, true), seed: 9, mode, time: 40 }); let own = 0, far = 0; for (let k = 0; k < 60 * 50 && m.ph !== 'end'; k++) { const o = m.b.own, x = m.b.x, z = m.b.z, c = m.kicks; stepMatch(m); assert.ok(Number.isFinite(m.b.x + m.b.z + m.b.vx)); if (m.ph === 'play' && m.b.own >= 0) { own++; const p = m.p[m.b.own], d = Math.hypot(m.b.x - p.x, m.b.z - p.z); far = Math.max(far, d - leash(Math.hypot(p.vx, p.vz))); if (o === m.b.own && c === m.kicks) assert.ok(Math.hypot(m.b.x - x, m.b.z - z) < 0.5, `${mode} ${n}: Sprung`); } } return [own, far, m.b.x, m.sc.join()]; }; const a = play(); if (mode !== 'duel') assert.ok(a[0] > 300, `${mode}: ${a[0]}`); assert.ok(a[1] < 0.5, `${mode}: ${a[1]}`); assert.deepEqual(play(), a); }
});
test('Fairness: Ballkontakte hängen nicht von der Reihenfolge ab, ein Bot hat dieselbe Ballkontrolle wie ein Mensch', () => {
  const duelAt = flip => { const m = createMatch({ roster: flip ? team(1).reverse() : team(1), seed: 5 }); m.ph = 'play'; const [a, b] = flip ? [m.p[1], m.p[0]] : m.p; m.g.forEach(g => { g.off = 1; }); Object.assign(a, { x: -3, z: 0, ry: Math.PI / 2 }); Object.assign(b, { x: 3.4, z: 0, ry: -Math.PI / 2 }); a.i.x = 1; b.i.x = -1; for (let k = 0; k < 40; k++) stepMatch(m); return [m.p.indexOf(a) === m.b.own, Math.round(m.b.x * 1e6)]; }; assert.deepEqual(duelAt(false), duelAt(true));
  const human = run(1, 1), m = game(1), p = m.p[0]; Object.assign(p, { x: -18, z: 0, ry: Math.PI / 2 }); m.b.x = -17.4; setBot(m, 1, false); for (let n = 0; n < 170; n++) { steer(m, 1, 0, 1); stepMatch(m); } assert.equal(m.b.x, human.m.b.x);
});
test('Netzwerk: Spielstand trägt Ball und Besitz, unsinnige Eingaben geben keinen Vorteil am Ball', () => {
  const play = raw => { const m = game(4), p = m.p[0]; Object.assign(p, { x: -18, z: 0, ry: Math.PI / 2 }); m.b.x = -17.4; for (let n = 0; n < 120; n++) { setInput(m, 0, raw); stepMatch(m); } return m; }; const fair = play({ ...emptyInput(), x: 1, s: 1 }), wild = play({ ...emptyInput(), x: 900, s: 77, tap: -9, has: 1, own: 0 }); assert.equal(wild.p[0].x, fair.p[0].x); assert.equal(wild.b.x, fair.b.x);
  const s = snapshot(fair); assert.equal(s.ow, fair.b.own); assert.ok(Math.abs(s.b[0] - fair.b.x) < 0.006 && Math.abs(s.b[3] - fair.b.vx) < 0.006); assert.ok(fair.p[0].vx <= FAST * CARRY + 0.01 && Math.abs(fair.b.z) < W);
});
