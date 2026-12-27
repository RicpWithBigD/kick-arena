// Turnierbaum und Belohnungen als reine Rechnung. Ablauf auf dem Server mit echten Verbindungen: cups.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { SIZES, NONE, OPEN, advance, champion, cupParts, decide, draw, placeName, plant, roundName, seeds, spot, PAID_PER_DAY } from '../shared/cup.js';
import { applyCup, applyResult, cleanProgress, emptyProgress } from '../shared/progress.js';
import { createTally } from '../shared/stats.js';

const rng = s => () => (s = s * 16807 % 2147483647) / 2147483647, picker = r => n => Math.floor(r() * n), flat = rounds => rounds.flat();
/** Baum bis zum Ende spielen. win(a, b): Sieger 0 oder 1, -1 = keiner erscheint */
function play(rounds, win, r = () => 0) { const list = advance(rounds), done = []; while (list.length) { const [[x, i]] = list.splice(Math.floor(r() * list.length), 1), m = rounds[x][i]; assert.equal(m.st, 'call'); const w = win(m.a, m.b); assert.ok(decide(rounds, x, i, w, w < 0 ? null : w ? [0, 1] : [1, 0])); done.push([m.a, m.b, w]); list.push(...advance(rounds)); } return done; }

test('Setzplätze: jeder genau einmal, Erster und Zweiter erst im Finale, Erste Vier erst im Halbfinale', () => {
  for (const n of SIZES) { const l = seeds(n); assert.deepEqual([...l].sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i)); for (let i = 0; i < n; i += 2) assert.equal(l[i] + l[i + 1], n - 1); assert.notEqual(l.indexOf(0) < n / 2, l.indexOf(1) < n / 2); assert.equal(new Set([0, 1, 2, 3].map(s => Math.floor(l.indexOf(s) / (n / 4)))).size, 4); }
  assert.deepEqual([0, 1, 2, 3].map(r => roundName(r, 4)), ['Achtelfinale', 'Viertelfinale', 'Halbfinale', 'Finale']); assert.equal(roundName(0, 2), 'Halbfinale');
});
test('Vollständige Turniere mit 3 bis 16 Teams: n - 1 Spiele, jeder Verlierer einmal, genau ein Sieger, egal in welcher Reihenfolge gespielt wird', () => {
  for (let n = 3; n <= 16; n++) for (let k = 0; k < 20; k++) {
    const r = rng(n * 100 + k + 1), order = draw(Array(n).fill(0), 'los', picker(r)), rounds = plant(order), games = play(rounds, () => (r() < 0.5 ? 0 : 1), r); assert.equal(rounds[0].length * 2, SIZES.find(s => s >= n));
    assert.equal(games.length, n - 1); const lost = games.map(([a, b, w]) => (w ? a : b)); assert.equal(new Set(lost).size, n - 1); const c = champion(rounds); assert.ok(c >= 0 && !lost.includes(c)); assert.ok(flat(rounds).every(m => m.st === 'done'));
    for (let t = 0; t < n; t++) { const s = spot(rounds, t); assert.equal(s.won, t === c); assert.equal(s.out, t !== c); } assert.equal(placeName(rounds, c), 'Turniersieg');
  }
});
test('Freilose: nur in der ersten Runde, nie zwei in einem Match, bei Setzung an die Stärksten', () => {
  for (let n = 3; n < 16; n++) { const p = Array.from({ length: n }, (_, i) => 1000 + i * 10), rounds = plant(draw(p, 'rang', picker(rng(n)))); advance(rounds); const free = rounds[0].filter(m => m.why === 'free'); assert.equal(free.length, rounds[0].length * 2 - n); const lucky = free.map(m => (m.w ? m.b : m.a)); assert.ok(lucky.every(t => t >= n - free.length)); assert.ok(rounds.slice(1).flat().every(m => m.why !== 'free')); }
});
test('Setzung nach Rang: der Bessere gewinnt immer, dann stehen Erster und Zweiter im Finale. Das Los ist gleichverteilt', () => {
  const p = [900, 1500, 1100, 1300, 1000, 1200, 1400, 800], rounds = plant(draw(p, 'rang', picker(rng(3)))); play(rounds, (a, b) => (p[a] > p[b] ? 0 : 1)); assert.deepEqual([rounds[2][0].a, rounds[2][0].b].sort(), [1, 6]); assert.equal(champion(rounds), 1);
  const r = rng(77), first = Array(8).fill(0); for (let i = 0; i < 8000; i++) first[draw(p, 'los', picker(r))[0]]++; assert.ok(Math.min(...first) > 880 && Math.max(...first) < 1120, first.join()); const even = Array(4).fill(0); for (let i = 0; i < 4000; i++) even[draw([5, 5, 5, 5], 'rang', picker(r))[0]]++; assert.ok(Math.min(...even) > 880, 'Gleichstand entscheidet das Los');
});
test('Ergebnisse zählen genau einmal und nur, wenn beide Gegner feststehen', () => {
  const rounds = plant([0, 1, 2, 3]); assert.equal(decide(rounds, 0, 0, 0), false, 'vor dem Aufruf'); advance(rounds); assert.equal(decide(rounds, 1, 0, 0), false); assert.equal(decide(rounds, 5, 0, 0), false); assert.ok(decide(rounds, 0, 0, 1, [1, 2])); assert.equal(decide(rounds, 0, 0, 0, [3, 0]), false, 'zweites Ergebnis'); assert.deepEqual(rounds[0][0].sc, [1, 2]); assert.deepEqual(advance(rounds), []); assert.equal(rounds[1][0].a, 3); assert.equal(rounds[1][0].b, OPEN);
});
test('Niemand erschienen: Der nächste Gegner kommt kampflos weiter, im Extremfall gibt es keinen Sieger', () => {
  const rounds = plant([0, 1, 2, 3, 4, 5, 6, 7]); play(rounds, (a, b) => ([0, 7].includes(a) && [0, 7].includes(b) ? -1 : 0)); assert.equal(rounds[1][0].why, 'free'); assert.ok(champion(rounds) >= 0); const none = plant([0, 1, 2, 3]); play(none, () => -1); assert.equal(champion(none), NONE); assert.equal(spot(none, 0).out, true);
});

const res = o => ({ cup: 1, id: 'abc-c', t: 1.7e12, mode: '1', name: 'Test', place: 'Turniersieg', wins: 2, final: 1, won: 1, fair: 1, ...o });
test('Belohnung: genau einmal, gestaffelt nach Runden, höchstens drei Turniere am Tag', () => {
  const p = emptyProgress(), a = applyCup(p, res()); assert.equal(a.xp, 30 + 40 + 40 + 100); assert.equal(p.xp, a.xp); assert.equal(applyCup(p, res()), null, 'dieselbe Kennung'); assert.equal(p.xp, 210); assert.deepEqual([p.cup.n, p.cup.w, p.cup.f, p.cup.r], [1, 1, 1, 2]); assert.deepEqual(a.ach, ['cup1', 'cupr', 'cupf', 'cupw']); assert.equal(p.r['1'].p, 1000, 'keine Rangpunkte');
  for (let i = 1; i < 5; i++) { const g = applyCup(p, res({ id: 'x' + i })); assert.equal(g.xp > 0, i < PAID_PER_DAY); assert.equal(g.why, i < PAID_PER_DAY ? '' : 'day'); } const next = applyCup(p, res({ id: 'y', t: 1.7e12 + 864e5 })); assert.equal(next.xp, 210); assert.ok(p.ach.cupw5);
  assert.deepEqual(cupParts({ wins: 0 }), [['Turnier gespielt', 30]]); const c = cleanProgress(JSON.parse(JSON.stringify(p))); assert.deepEqual(c.cup, p.cup); assert.deepEqual(cleanProgress({ cup: { n: -4, w: 'x' } }).cup.n, 0);
});
test('Farmen: am selben Anschluss weder Zusatz-XP noch Pokal, die Teilnahme zählt', () => { const p = emptyProgress(), g = applyCup(p, res({ fair: 0 })); assert.deepEqual([g.xp, g.why, p.xp, p.cup.w, p.cup.r, p.cup.n], [0, 'net', 0, 0, 0, 1]); assert.deepEqual(g.ach, ['cup1']); });
test('Turniermatches stehen als solche im Verlauf und bringen XP, aber keine Rangpunkte', () => {
  const p = emptyProgress(), l = applyResult(p, { t: 1.7e12, id: 'a-0-0', mode: '1', bots: 0, cup: 1, sc: [2, 1], w: 1, left: 0, sec: 300, why: 'cup', rk: null, st: { ...createTally(), g: 2 }, foes: ['x'], vs: ['Ben'] }); assert.ok(l.xp > 0); assert.equal(l.why, 'cup'); assert.equal(p.r['1'].n, 0); assert.equal(cleanProgress(p).hist[0].cup, 1);
});
