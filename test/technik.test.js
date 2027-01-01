// Passstärke, hohe Pässe, Annahme mit Brust und Oberschenkel, Dribbling-Techniken: im echten Spielablauf, nicht nur als Formel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, stepMatch, setInput, queueInput, snapshot } from '../shared/match.js';
import { emptyInput, cleanInput, chooseTrick, TRICKS, FAST, CARRY, CLOSE } from '../shared/player.js';
import { passSpread, passReach, lobReach, powerFor, trickRisk, landing } from '../shared/kick.js';
import { createWatch, inspect, refill } from '../shared/fair.js';
import { createTape, readTape, drillRoster, cleanOpen, OPEN, TASKS } from '../shared/training.js';
import { ACT, BR, L, TICK } from '../shared/core.js';

const team = n => Array.from({ length: n * 2 }, (_, i) => ({ name: 'S' + i, team: i < n ? 0 : 1, bot: 0 }));
function game(seed = 1, n = 1, mode = 'match') { const m = createMatch({ roster: team(n), seed, mode }); m.ph = 'play'; m.g.forEach(g => { g.off = 1; }); m.p.forEach((p, j) => { if (j) Object.assign(p, { x: p.team ? -L + 2 : 16, z: m.street ? 9 : 14 }); }); return m; }
const put = (m, o = {}, j = 0) => setInput(m, j, { ...m.p[j].i, x: 0, z: 0, s: 0, c: 0, ...o }), gap = (m, j = 0) => Math.hypot(m.b.x - m.p[j].x, m.b.z - m.p[j].z);
function stand(m, x = -20) { Object.assign(m.p[0], { x, z: 0, ry: Math.PI / 2 }); Object.assign(m.b, { x: x + 0.7, z: 0 }); for (let n = 0; n < 6; n++) { put(m); stepMatch(m); } return m; }
/** Pass aus dem Stand nach vorn. Liefert Starttempo, größte Höhe und Strecke bis zum ersten Aufkommen oder Ausrollen. */
function kick(key, pp, { seed = 1, mode } = {}) {
  const m = stand(game(seed, 1, mode), mode === 'street' ? -15 : -20), x = m.b.x; put(m, { x: 1, [key]: m.p[0].i[key] + 1, pp }); stepMatch(m); const v = Math.hypot(m.b.vx, m.b.vz); let top = 0, land = 0, t = 0, jump = 0;
  for (let n = 0; n < 420; n++) { const ox = m.b.x, oy = m.b.y; put(m); stepMatch(m); jump = Math.max(jump, Math.hypot(m.b.x - ox, m.b.y - oy)); top = Math.max(top, m.b.y); if (!land && m.b.vy > 0.5 && n > 15 && m.b.y < 0.6) { land = m.b.x - x; t = n * TICK; } }
  return { m, v, top, land, t, roll: m.b.x - x, jump };
}

test('Passstärke: kurz, mittel und voll sind klar verschieden, Halten über das Maximum bringt nichts', () => {
  const l = [0, 0.25, 0.5, 0.75, 1].map(pp => kick('p', pp)); for (let k = 1; k < 5; k++) assert.ok(l[k].v > l[k - 1].v + 2, `${l.map(q => q.v.toFixed(1))}`);
  assert.ok(l[0].v > 4 && l[0].v < 7 && l[0].roll < 9, `schwach: ${l[0].v} m/s, ${l[0].roll} m`); assert.ok(l[2].roll > 20, 'mittel'); assert.ok(l[4].v < 24, 'Höchststärke'); assert.ok(l.every(q => q.top < 0.5), 'bleibt flach');
  for (const pp of [1, 5, 1e9, Infinity]) assert.ok(Math.abs(kick('p', cleanInput({ pp }).pp).v - (pp === Infinity ? kick('p', cleanInput({ pp }).pp).v : l[4].v)) < 1e-9); assert.equal(cleanInput({ pp: 'x' }).pp <= 1, true);
});
test('Passstärke: Der passende Pass kommt an, ein zu schwacher bleibt liegen, ein viel zu harter springt weg', () => {
  const arrive = (d, pp) => { let ok = 0; for (let seed = 1; seed <= 12; seed++) { const m = game(seed, 2); Object.assign(m.p[1], { x: -20 + d, z: 0, ry: -Math.PI / 2 }); m.p[2].z = m.p[3].z = 15; stand(m); put(m, { x: 1, p: 1, pp }); for (let n = 0; n < 220; n++) { stepMatch(m); put(m); if (m.b.own === 1) { ok++; break; } } } return ok; };
  for (const d of [6, 10, 16, 24, 30]) assert.ok(arrive(d, powerFor(d)) >= 10, `${d} m mit passender Kraft`); assert.equal(arrive(20, 0), 0, 'zu schwach'); assert.ok(arrive(8, 1) <= 2, 'zu fest');
  for (const d of [6, 12, 20]) { assert.ok(Math.abs(passReach(powerFor(d)) - d) < 1e-9); assert.ok(Math.abs(lobReach(powerFor(d, true)) - d) < 1e-9); }
});
test('Passstärke und Genauigkeit sind zweierlei: Kraft, Sprint, Drehung und ein weit entfernter Ball streuen mehr', () => {
  const calm = passSpread(3, 0.2, 0.4, 0); for (const [n, v] of Object.entries({ Kraft: passSpread(3, 0.2, 1, 0), Sprint: passSpread(9, 0.2, 0.4, 0), Drehung: passSpread(3, 2.6, 0.4, 0), Ball: passSpread(3, 0.2, 0.4, 0.3) })) assert.ok(v > calm + 0.01, n); assert.equal(passSpread(3, 0.2, 0, 0), passSpread(3, 0.2, 0.7, 0), 'mittlere Kraft kostet nichts');
});
test('Ein Mensch ohne Angabe der Stärke bekommt keinen maßgeschneiderten Pass', () => { const a = kick('p', -1), b = kick('p', 0.35); assert.ok(Math.abs(a.v - b.v) < 1e-9); });

test('Hoher Pass: Chip, halbhoch und weit: echte Höhe, Weite und Flugzeit, springt auf und teleportiert nie', () => {
  const l = [0, 0.3, 0.6, 1].map(pp => kick('hp', pp)); for (let k = 1; k < 4; k++) { assert.ok(l[k].land > l[k - 1].land + 4, `Weiten ${l.map(q => q.land.toFixed(1))}`); assert.ok(l[k].t > l[k - 1].t, 'Flugzeit'); assert.ok(l[k].top > l[k - 1].top, 'Höhe'); }
  assert.ok(l[0].top > 1.8 && l[0].land < 8, `Chip ${l[0].top} m hoch, ${l[0].land} m weit`); assert.ok(l[3].top > 4 && l[3].top < 9 && l[3].land > 28, `weit ${l[3].top}/${l[3].land}`); assert.ok(l.every(q => q.jump < 0.6), 'kein Sprung im Flug');
  for (const q of l) { assert.ok(q.t > 0.9 && q.t < 2.6, `Flugzeit ${q.t}`); } assert.ok(kick('hp', 1, { mode: 'street' }).land < 27, 'kleiner Platz, kürzere Wege');
  assert.ok(kick('hp', 0.5).top > kick('p', 0.5).top + 3, 'andere Flugbahn als der flache Pass');
});
/** Hoher Ball auf einen stehenden Spieler, der Trainer trifft ihn in Höhe y. */
function drop(y, { seed = 1, v = 7, o = {}, ry = -Math.PI / 2, run = null } = {}) {
  const m = game(seed), p = m.p[0]; Object.assign(p, { x: 0, z: 0, ry }); const t = 0.35, vy = -3; Object.assign(m.b, { x: -0.44 - v * t, z: 0, y: y - vy * t + 6 * t * t, vx: v, vy, vz: 0 }); let act = 0, at = 0, trap = 0, kept = 0;
  for (let n = 0; n < 110; n++) { put(m, trap ? o : {}); const own = m.touch === 0; stepMatch(m); for (const e of m.events) if (e[0] === 'trap') { trap = e[2]; at = m.b.y; act = p.act; } m.events.length = 0; if (n > 60) kept += m.b.own === 0 ? 1 : 0; if (run && trap) { const r = run(m, n, own); if (r !== undefined) return r; } }
  return { m, p, act, trap, at, kept };
}
test('Annahme: Allein die Höhe entscheidet über Fuß, Oberschenkel oder Brust, danach liegt der Ball spielbar vor den Füßen', () => {
  for (const [y, trap, act] of [[1.35, 2, ACT.CHEST], [1.2, 2, ACT.CHEST], [0.85, 1, ACT.THIGH]]) for (let seed = 1; seed <= 5; seed++) { const r = drop(y, { seed }); assert.equal(r.trap, trap, `Höhe ${y}`); assert.equal(r.act, act); assert.ok(r.kept > 40, `am Ball ${r.kept}/49 bei ${y}`); assert.ok(gap(r.m) < 1.3); assert.ok(r.m.b.y < 0.4); }
  for (const y of [0.3, 2.2]) assert.equal(drop(y).trap, 0, `bei ${y} m berührt er weder Brust noch Oberschenkel, also keine Bewegung`);
  const far = game(); Object.assign(far.p[0], { x: 0, z: 0 }); Object.assign(far.b, { x: -4, z: 0.9, y: 1.8, vx: 8, vy: 0 }); for (let n = 0; n < 60; n++) { put(far); stepMatch(far); assert.ok(![ACT.CHEST, ACT.THIGH].includes(far.p[0].act), 'einen Meter daneben passiert nichts'); }
});
test('Annahme: Die Eingabe lenkt den Ball, im Rücken prallt er nur ab', () => {
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const r = drop(1.3, { o: { x, z } }); assert.ok(r.p.x * x + r.p.z * z > 1.5 && r.kept > 30, `${x}/${z}: ${r.p.x.toFixed(1)}/${r.p.z.toFixed(1)}, am Ball ${r.kept}`); }
  const back = drop(1.3, { ry: -Math.PI / 2, o: {} }), m = game(); Object.assign(m.p[0], { x: 0, z: 0, ry: Math.PI / 2 }); Object.assign(m.b, { x: -0.5, y: 1.3, vx: 7, vy: -1 }); put(m, { x: 0.2 }); stepMatch(m); assert.ok(![ACT.CHEST, ACT.THIGH].includes(m.p[0].act)); assert.equal(back.trap, 2);
});
test('Nach Brust oder Oberschenkel geht es direkt weiter: Schuss, Pass, hoher Pass und Technik', () => {
  for (const y of [1.3, 0.85]) for (const [key, type] of [['sh', 'shot'], ['p', 'pass'], ['hp', 'pass'], ['k', 'trick']]) {
    const m = game(3), p = m.p[0]; Object.assign(p, { x: 0, z: 0, ry: -Math.PI / 2 }); const t = 0.35; Object.assign(m.b, { x: -0.44 - 7 * t, y: y + 3 * t + 6 * t * t, vx: 7, vy: -3 }); let trap = 0, done = 0;
    for (let n = 0; n < 120 && !done; n++) { put(m, trap ? { [key]: p.i[key] + (n - trap === (key === 'k' ? 40 : 25) ? 1 : 0), pw: 0.5, pp: 0.4, x: -0.5 } : {}); stepMatch(m); for (const e of m.events) { if (e[0] === 'trap') trap = n; if (trap && e[0] === type) done = n; } m.events.length = 0; } assert.ok(done, `${type} nach Annahme in ${y} m`);
  }
});
test('Hoher Pass zum Mitspieler wird im Spiel mit Brust oder Oberschenkel angenommen, auf dem großen und dem kleinen Platz', () => {
  for (const mode of ['match', 'street']) { let body = 0, kept = 0; for (let seed = 1; seed <= 30; seed++) { const m = game(seed, 2, mode); Object.assign(m.p[1], { x: -2, z: 0, ry: -Math.PI / 2 }); stand(m, -14); put(m, { x: 1, hp: 1, pp: powerFor(11.3, true) }); let b = 0, k = 0; for (let n = 0; n < 220; n++) { stepMatch(m); put(m); b |= m.events.some(e => e[0] === 'trap' && e[1] === 1) ? 1 : 0; k |= m.b.own === 1 && m.b.y < 0.5 ? 1 : 0; m.events.length = 0; } body += b; kept += k; } assert.ok(body >= 8, `${mode}: ${body} von 30 mit dem Körper`); assert.ok(kept >= 20, `${mode}: ${kept} von 30 unter Kontrolle`); }
});
test('Landepunkt stimmt mit dem echten Flug überein, flache Bälle haben keinen', () => {
  const m = stand(game()); put(m, { x: 1, hp: 1, pp: 0.5 }); stepMatch(m); const l = landing(m.b); while (m.b.vy > 0 || m.b.y > 0.95) { put(m); stepMatch(m); } assert.ok(Math.hypot(l.x - m.b.x, l.z - m.b.z) < 0.6, `${l.x} statt ${m.b.x}`); assert.equal(landing({ x: 0, y: BR, z: 0, vx: 9, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }), null);
});

/** Anlauf geradeaus, dann Technik. way: Stick gegenüber der Laufrichtung, c: eng geführt */
function trick(way, c, { seed = 1, s = 0, foe = null, m = game(seed) } = {}) {
  const p = m.p[0]; Object.assign(p, { x: -16, z: 0, ry: Math.PI / 2 }); Object.assign(m.b, { x: -15.4, z: 0 }); for (let n = 0; n < 70; n++) { put(m, { x: 1, s, c }); stepMatch(m); } if (foe) Object.assign(m.p[1], { x: p.x + foe[0], z: p.z + foe[1] }); m.events.length = 0;
  const from = { x: p.x, z: p.z, v: Math.hypot(p.vx, p.vz) }, t0 = p.taps, o = { k: 1, c, x: way === null ? 0 : Math.cos(way), z: way === null ? 0 : Math.sin(way) }, hits = []; put(m, o); stepMatch(m); const tt = p.tt, act = p.act; let top = 0, left = 0, right = 0, n = 0, was = t0, slip = 0; const note = () => { if (p.taps !== was) { hits.push([+(n * TICK).toFixed(2), Math.round(Math.atan2(m.b.vz, m.b.vx) * 180 / Math.PI)]); was = p.taps; } }; note();
  for (; n < 50; n++) { put(m, n < 30 ? o : { x: p.tdx, z: p.tdz, k: 1 }); stepMatch(m); if (p.trk > 0) top = Math.max(top, Math.hypot(p.vx, p.vz)); left = Math.max(left, p.z - from.z); right = Math.min(right, p.z - from.z); note(); slip |= m.events.some(e => e[0] === 'slip') ? 1 : 0; m.events.length = 0; }
  return { m, p, tt, act, top, from, hits, left, right, dx: p.x - from.x, dz: p.z - from.z, lost: gap(m) > 1.5 || m.b.own !== 0, slip, taps: p.taps - t0 };
}
const MOVES = { Übersteiger: [0, 0], Haken: [1.4, 0], Rückzieher: [Math.PI, 0], Körperfinte: [0.1, 1], 'Innen-Außen': [0.9, 1] };
test('Techniken: Stickrichtung und enge Führung wählen sechs verschiedene aus, jede mit eigener Bewegung', () => {
  assert.deepEqual([chooseTrick(Math.PI / 4, 0), chooseTrick(0, 0), chooseTrick(1.4, 0), chooseTrick(-1.4, 0), chooseTrick(3, 0), chooseTrick(3, 1), chooseTrick(0, 1), chooseTrick(1, 1), chooseTrick(null, 0), chooseTrick(null, 1)], [1, 1, 2, 2, 4, 4, 5, 6, 3, 5]);
  const seen = Object.entries(MOVES).map(([name, [w, c]]) => { const r = trick(w, c); assert.equal(TRICKS[r.tt].name, name); assert.equal(r.act, TRICKS[r.tt].act); return r.act; }); assert.equal(new Set(seen).size, 5);
});
test('Techniken unterscheiden sich in Laufweg und Ballkontakten, nicht nur im Aussehen', () => {
  const r = Object.fromEntries(Object.entries(MOVES).map(([n, [w, c]]) => { let seed = 1, q; do q = trick(w, c, { seed: seed++ }); while (q.slip); return [n, q]; }));
  assert.ok(Math.abs(r.Übersteiger.dz) < 0.5 && r.Übersteiger.dx > 3, 'Übersteiger geht geradeaus'); assert.ok(r.Haken.dz > 2 && r.Haken.dx < 1.8, `Haken geht zur Seite ${r.Haken.dx}/${r.Haken.dz}`); assert.ok(r.Rückzieher.dx < 0.3, `Rückzieher geht zurück ${r.Rückzieher.dx}`);
  assert.ok(Math.min(r.Körperfinte.left, -r.Körperfinte.right) > 0.1, `Finte erst zur falschen Seite ${r.Körperfinte.left}/${r.Körperfinte.right}`); const io = r['Innen-Außen'].hits; assert.ok(io[0][1] < 0 && io[1][1] > 0, `Innen-Außen: Ball erst zur einen, dann zur anderen Seite ${JSON.stringify(io)}`);
  const first = n => r[n].hits[0][0]; assert.ok(first('Haken') < 0.05 && first('Übersteiger') > 0.2 && first('Körperfinte') > 0.15, 'Zeitpunkt des ersten Kontakts');
});
test('Techniken sind fair: kein Tempogewinn, Pause dazwischen, nur ein Teil der Dauer ist geschützt', () => {
  for (const [n, [w, c]] of Object.entries(MOVES)) for (const s of [0, 1]) for (let seed = 1; seed <= 6; seed++) { const r = trick(w, c, { s, seed }); assert.ok(r.top <= Math.max(r.from.v, FAST * CARRY) + 0.35, `${n}: ${r.top.toFixed(1)} aus ${r.from.v.toFixed(1)}`); }
  for (const t of Object.values(TRICKS)) assert.ok(t.cd >= t.time + 0.6 && t.time >= 0.4 && t.time <= 0.7); for (const k of [1, 2, 4, 5, 6]) assert.ok(TRICKS[k].safe[1] - TRICKS[k].safe[0] < 0.75);
  const m = game(); Object.assign(m.p[0], { x: 0, z: 0, ry: Math.PI / 2 }); m.b.x = 0.6; let n = 0; for (let k = 0; k < 120; k++) { put(m, { x: 1, k: k + 1 }); stepMatch(m); n += m.events.filter(e => e[0] === 'trick').length; m.events.length = 0; } assert.equal(n, 2, 'auch wer ständig drückt, schafft in zwei Sekunden nur zwei');
});
test('Techniken können misslingen: im Sprint und unter Druck öfter, langsam fast nie, und dann ist der Ball weg vom Fuß', () => {
  const rate = (s, c) => { let n = 0; for (let seed = 1; seed <= 60; seed++) n += trick(1.4, c, { s, seed }).slip; return n / 60; }, slow = rate(0, 1), fast = rate(1, 0); assert.ok(slow < 0.12, `langsam ${slow}`); assert.ok(fast > slow + 0.05 && fast < 0.4, `Sprint ${fast}`);
  const m = game(), p = m.p[0]; Object.assign(p, { x: 0, z: 0, tt: 2, tv: 5, i: emptyInput() }); const free = trickRisk(m, p, 0.7); Object.assign(m.p[1], { x: 0.8, z: 0.3 }); assert.ok(trickRisk(m, p, 0.7) > free + 0.02, 'Gegnerdruck'); p.tv = 9; assert.ok(trickRisk(m, p, 0.7) > free + 0.1, 'Tempo');
});
test('Enge Führung: kleinere, häufigere Kontakte, langsamer, engerer Haken. Sprint: das Gegenteil', () => {
  const run = o => { const m = game(3), p = m.p[0]; Object.assign(p, { x: -20, z: 0, ry: Math.PI / 2 }); Object.assign(m.b, { x: -19.4, z: 0 }); let d = 0, n = 0, t0 = 0, l = 0, r = 0, turn = 0; for (let k = 0; k < 200; k++) { const was = p.taps; put(m, { x: 1, ...o }); stepMatch(m); if (k === 50) t0 = p.taps; if (k > 50) { d += gap(m); n++; if (p.taps !== was) p.foot > 0 ? l++ : r++; } } const taps = p.taps - t0, v = Math.hypot(p.vx, p.vz); for (let k = 1; k < 90 && !turn; k++) { put(m, { z: 1, ...o }); stepMatch(m); if (p.vz > v * 0.9 && Math.abs(p.vx) < 1) turn = k * TICK; } return { d: d / n, taps, v, l, r, turn, own: m.b.own === 0 }; };
  const close = run({ c: 1 }), jog = run({}), fast = run({ s: 1 }); assert.ok(close.d < jog.d - 0.1 && jog.d < fast.d - 0.1, `${close.d} ${jog.d} ${fast.d}`); assert.ok(close.taps > jog.taps * 1.3 && jog.taps > fast.taps * 1.3); assert.ok(close.v <= CLOSE + 0.1 && close.v > 3.5); assert.ok(close.turn < jog.turn && jog.turn < fast.turn, `${close.turn} ${jog.turn} ${fast.turn}`);
  for (const q of [close, jog, fast]) { assert.ok(q.own); assert.ok(q.l > 1 && q.r > 1 && Math.abs(q.l - q.r) <= 2, `linker und rechter Fuß im Wechsel ${q.l}/${q.r}`); }
  const m = game(); Object.assign(m.p[0], { x: 0, z: 5 }); for (let k = 0; k < 90; k++) { put(m, { x: 1, c: 1 }); stepMatch(m); } assert.ok(m.p[0].vx > 5.5, 'ohne Ball bremst die enge Führung nicht');
});

test('Netz: Stärke, hoher Pass und enge Führung kommen an, auch wenn Eingaben fehlen, und niemand kann schneller laden als erlaubt', () => {
  const m = stand(game()); for (const q of m.p) q.i = emptyInput(); queueInput(m, 0, [{ ...emptyInput(), n: 1, x: 1, hp: 1, pp: 0.4 }]); for (let n = 0; n < 12; n++) stepMatch(m); assert.ok(m.b.y > 1 && m.b.vx > 4, 'hoher Pass aus der Warteschlange'); assert.equal(snapshot(m).p[0].length, 13);
  const w = createWatch(); let n = 0; const send = (hp, pp) => { const i = cleanInput({ ...emptyInput(), n: ++n, hp, pp }); refill(w); return inspect(w, i, i, n / 60); };
  for (let k = 0; k < 90; k++) send(0, 0); assert.equal(send(1, 1).pp, 1, 'lange gewartet: volle Kraft erlaubt'); assert.equal(w.power, 0); send(1, 1); const quick = send(2, 1); assert.ok(quick.pp < 0.5, `zwei volle Pässe direkt hintereinander gibt es nicht: ${quick.pp}`);
  for (let k = 0; k < 45; k++) send(2, 0); assert.equal(send(3, 1).pp, 1, 'ehrlich geladen zählt voll'); assert.equal(w.power, 1);
});
test('Aufzeichnung des Trainings enthält Passstärke, hohen Pass und enge Führung', () => {
  const t = createTape(), want = []; const i = emptyInput(); for (let n = 0; n < 40; n++) { i.c = n > 10 && n < 20 ? 1 : 0; if (n === 12) { i.hp++; i.pp = 0.37; } if (n === 25) { i.p++; i.pp = 0.81; } want.push(t.put({ ...i, x: 0.5 })); } const r = readTape(t.text()), got = r.list.flatMap(([n, q]) => Array(n).fill(q)); assert.equal(got.length, 40); got.forEach((q, k) => assert.deepEqual([q.hp, q.p, q.c, q.pp], [want[k].hp, want[k].p, want[k].c, want[k].pp])); assert.ok(Math.abs(want[12].pp - 0.37) < 0.001);
});
test('Themen im freien Training: Der Trainer bringt hohe Bälle, Mitspieler spielen zurück, der Gegner verteidigt', () => {
  for (let task = 1; task < TASKS.length; task++) { const open = cleanOpen({ task, keeper: 0, spot: 4, men: 3 }), m = createMatch({ roster: drillRoster(OPEN, { name: 'A' }, open), mode: 'train', drill: OPEN, open, seed: 4 }), ev = {}; let near = 99; assert.equal(m.drill.open.spot, 0);
    for (let n = 0; n < 60 * 25; n++) { put(m, task === 1 && n % 90 === 60 ? { x: 1, z: 0.25, p: m.p[0].i.p + 1, pp: 0.4 } : task === 3 ? { x: 0.7 } : {}); stepMatch(m); for (const e of m.events) ev[e[0] + (e[1] ?? '') + (e[2] === 1 ? 'hoch' : '')] = 1; m.events.length = 0; if (task === 3) near = Math.min(near, Math.hypot(m.p[0].x - m.p[1].x, m.p[0].z - m.p[1].z)); }
    if (task === 2) assert.ok(ev.pass1hoch, 'Zuspiel'); if (task === 1) assert.ok(ev.pass0 && (ev.pass1 || ev.pass2 || ev.pass3), 'Rückpass'); if (task === 3) assert.ok(near < 2.2, `Gegner kommt ${near}`); assert.ok(m.p.every(p => Number.isFinite(p.x + p.z)) && Number.isFinite(m.b.x)); }
  assert.equal(cleanOpen({ task: 9 }).task, TASKS.length - 1); assert.equal(cleanOpen({}).task, 0);
});
