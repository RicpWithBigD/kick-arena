// Gegnersuche als Rechnung: wer zu wem passt, faire Teams, Wartezeit, Simulation. Ablauf mit Annahme und Abbruch: queue.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { plan, reach, unsure, RULES } from '../server/matchmaker.js';
import { dayOf } from '../shared/progress.js';
import { simulate } from '../tools/matchsim.js';

const NOW = 1.8e12, id = i => 'spieler' + String(i).padStart(9, '0'), P = (i, p, o = {}) => ({ pid: id(i), p, n: 50, net: '', foes: { d: 0, c: {} }, ms: 30, ...o });
const T = (members, wait = 0) => ({ at: NOW - wait * 1000, members: [members].flat() }), names = m => m.teams.map(t => t.map(p => +p.pid.slice(7)).sort((a, b) => a - b));
const met = (a, b, n) => { a.foes = { d: dayOf(NOW), c: { [b.pid.slice(0, 12)]: n } }; };

test('1 gegen 1: ähnlichste Gegner zuerst, zu große Unterschiede warten, der erlaubte Abstand wächst bis zur Grenze', () => {
  assert.deepEqual(plan([T(P(1, 1000)), T(P(2, 1300)), T(P(3, 1020)), T(P(4, 1290))], '1', NOW).map(m => names(m).flat().sort()).sort(), [[1, 3], [2, 4]]); const far = w => plan([T(P(1, 1000), w), T(P(2, 1250), w)], '1', NOW).length;
  assert.deepEqual([far(0), far(15), far(40)], [0, 0, 1]); assert.equal(plan([T(P(1, 1000), 9999), T(P(2, 1000 + RULES.max + 1), 9999)], '1', NOW).length, 0, 'extreme Unterschiede nie, egal wie lange'); let last = 0; for (let w = 0; w < 200; w++) { assert.ok(reach(w) >= last && reach(w) <= RULES.max); last = reach(w); }
  assert.equal(plan([T(P(1, 1000), 60), T(P(2, 1200), 0)], '1', NOW).length, 0, 'wer gerade erst sucht, bekommt nicht sofort ein unfaires Match, nur weil der andere lange wartet');
});
test('Unsichere Bewertung: Neue finden schneller jemanden, aber nie über die harte Grenze', () => {
  assert.ok(unsure(0) > unsure(5) && unsure(5) > unsure(20) && unsure(50) === 0); assert.equal(plan([T(P(1, 1000, { n: 0 })), T(P(2, 1150))], '1', NOW).length, 1); assert.equal(plan([T(P(1, 1000)), T(P(2, 1150))], '1', NOW).length, 0); assert.equal(plan([T(P(1, 1000, { n: 0 }), 999), T(P(2, 1000 + RULES.hard + 1, { n: 0 }), 999)], '1', NOW).length, 0);
});
test('Wer lange wartet, kommt vor; bei gleicher Stärke entscheidet die schnellere Leitung', () => {
  assert.deepEqual(names(plan([T(P(1, 1000), 50), T(P(2, 1010), 0), T(P(3, 1005), 0)], '1', NOW)[0]).flat().includes(1), true); const m = plan([T(P(1, 1000, { ms: 20 })), T(P(2, 1000, { ms: 190 })), T(P(3, 1000, { ms: 25 })), T(P(4, 1000, { ms: 180 }))], '1', NOW).map(names).map(t => t.flat().sort()).sort(); assert.deepEqual(m, [[1, 3], [2, 4]]);
});
test('Gleicher Anschluss oder heute zu oft: erst nach Wartezeit und nur als letzte Wahl, dasselbe Profil nie', () => {
  const net = w => plan([T(P(1, 1000, { net: 'x' }), w), T(P(2, 1000, { net: 'x' }), w)], '1', NOW).length; assert.deepEqual([net(0), net(RULES.later)], [0, 1]); const a = P(1, 1000), b = P(2, 1000); met(a, b, 5); assert.equal(plan([T(a, 5), T(b, 5)], '1', NOW).length, 0); assert.equal(plan([T(a, 30), T(b, 30)], '1', NOW).length, 1);
  assert.deepEqual(names(plan([T(a, 30), T(b, 30), T(P(3, 1150), 30)], '1', NOW)[0]).flat().includes(3), true, 'ein anderer Gegner geht vor'); assert.equal(plan([T(P(1, 1000), 999), T(P(1, 1000), 999)], '1', NOW).length, 0);
  assert.equal(plan([T(P(1, 1000, { net: 'x' })), T(P(2, 1000, { net: 'x' })), T(P(3, 1000)), T(P(4, 1000))], '2', NOW).map(names)[0].some(t => t.join() === '1,2'), true, 'im selben Team ist derselbe Anschluss erlaubt');
});
test('2 gegen 2: Teams gleich stark, Duos bleiben zusammen, Duos am liebsten gegen Duos', () => {
  assert.deepEqual(names(plan([T(P(1, 1080), 20), T(P(2, 1030), 20), T(P(3, 1010), 20), T(P(4, 960), 20)], '2', NOW)[0]).sort(), [[1, 4], [2, 3]]); const duo = T([P(5, 1100), P(6, 900)], 20), m = plan([duo, T(P(1, 1000), 20), T(P(2, 1020), 20), T(P(3, 1000), 20)], '2', NOW); assert.equal(m.length, 1); assert.ok(names(m[0]).some(t => t.join() === '5,6'));
  const two = plan([T([P(1, 1000), P(2, 1000)], 5), T(P(3, 1010), 5), T(P(4, 1010), 5), T([P(5, 1000), P(6, 1000)], 5)], '2', NOW); assert.deepEqual(names(two[0]).sort(), [[1, 2], [5, 6]]);
  assert.equal(plan([T([P(1, 1400), P(2, 1380)], 999), T(P(3, 900), 999), T(P(4, 900), 999)], '2', NOW).length, 0, 'starkes Duo trifft nie auf zwei Schwache'); assert.equal(plan([T(P(1, 1000)), T(P(2, 1000)), T(P(3, 1000))], '2', NOW).length, 0); assert.equal(plan([T(P(1, 1600), 999), T(P(2, 1000), 999), T(P(3, 1000), 999), T(P(4, 1000), 999)], '2', NOW).length, 0);
});
test('Zufällige Schlangen: jeder Auftrag höchstens einmal, Grenzen eingehalten, Reihenfolge der Liste egal', () => {
  let s = 5; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let round = 0; round < 120; round++) for (const mode of ['1', '2']) {
    let k = 0; const l = Array.from({ length: 2 + Math.floor(r() * 26) }, () => { const p = 700 + r() * 800; return T(mode === '2' && r() < 0.35 ? [P(k++, p), P(k++, p + r() * 200)] : P(k++, p, { n: Math.floor(r() * 40), net: r() < 0.2 ? 'n' + Math.floor(r() * 3) : '', ms: r() * 200 }), Math.floor(r() * 9000) / 100); }), out = plan(l, mode, NOW), used = out.flatMap(m => m.tickets), key = o => JSON.stringify(o.map(m => names(m).sort()).sort());
    assert.equal(new Set(used).size, used.length); assert.equal(key(plan([...l].reverse(), mode, NOW)), key(out)); for (const m of out) {
      assert.deepEqual(m.teams.map(t => t.length), mode === '2' ? [2, 2] : [1, 1]); const avg = m.teams.map(t => t.reduce((a, p) => a + p.p, 0) / t.length); assert.ok(Math.abs(avg[0] - avg[1]) <= RULES.hard); for (const t of m.tickets) if (t.members.length === 2) assert.ok(m.teams.some(q => t.members.every(p => q.includes(p)))); if (m.teams[0].some(a => a.net && m.teams[1].some(b => b.net === a.net))) assert.ok(m.waits.every(w => w >= RULES.later));
    }
  }
});
test('Simulation: kurze Wartezeit und ausgeglichene Matches, auch mit wenigen Spielern; große Schlange rechnet schnell', () => {
  const few = simulate({ n: 30, mode: '1', seconds: 5400 }), many = simulate({ n: 200, mode: '1', seconds: 1500 }), duo = simulate({ n: 60, mode: '2', duos: 0.3, seconds: 3600 }); assert.ok(few['Warten Mitte s'] < 25 && many['Warten Mitte s'] < 8 && duo['Warten Mitte s'] < 40, JSON.stringify([few, many, duo])); assert.ok(few['Abstand 95 %'] <= 330 && many['Abstand 95 %'] < 200 && duo['Abstand 95 %'] < 220); assert.ok([few, many, duo].every(s => s['laut Punkten %'] < 68));
  for (const mode of ['1', '2']) { const l = Array.from({ length: 400 }, (_, i) => T(P(i, 700 + i * 2), i % 60)), t = performance.now(), m = plan(l, mode, NOW); assert.ok(performance.now() - t < 400, 'Rechenzeit'); assert.ok(m.length >= (mode === '1' ? 150 : 75), String(m.length)); }
});
