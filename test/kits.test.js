// Trikots: jede Paarung muss auf dem Platz unterscheidbar sein.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KITS, getKit, pickKits, pickOthers, contrast, MIN_CONTRAST, cleanKit, cleanNumber } from '../shared/kits.js';

const n = KITS.length, hex = h => '#' + h.toString(16).padStart(6, '0');

test('Jede Trikotpaarung ist gut unterscheidbar', () => {
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const [x, y] = pickKits(a, b), d = contrast(getKit(x).jersey, getKit(y).jersey); assert.equal(x >> 1, a); assert.equal(y >> 1, b); assert.ok(d >= MIN_CONTRAST, `${KITS[a][0].name} - ${KITS[b][0].name}: ${Math.round(d)}`); }
  for (let a = 0; a < n; a++) for (const r of [0, 0.5, 0.999]) for (const [x, y] of [pickKits(a, null, () => r), pickKits(null, a, () => r)]) assert.ok(contrast(getKit(x).jersey, getKit(y).jersey) >= MIN_CONTRAST);
  assert.deepEqual(pickKits(null, null), [0, 2]);
});

test('Nummer hebt sich vom Trikot ab', () => { for (const k of KITS.flat()) { assert.ok(contrast(k.trim, k.jersey) > 250, `${k.name} ${hex(k.jersey)}`); } });

test('Torwarte und Schiedsrichter heben sich von beiden Teams ab', () => {
  for (let a = 0; a < n * 2; a++) for (let b = 0; b < n * 2; b++) { const o = pickOthers(a, b); assert.notEqual(o.goalies[0], o.goalies[1]); for (const g of [...o.goalies, o.referee]) for (const t of [a, b]) assert.ok(contrast(g.jersey, getKit(t).jersey) > 110, `${a}/${b}: ${hex(g.jersey)}`); }
});

test('Fremde Werte werden abgefangen', () => { for (const v of [-1, 99, 1.5, '1', null, undefined, NaN]) assert.equal(cleanKit(v), 0); assert.deepEqual([0, 100, 7, '7', 2.5].map(cleanNumber), [0, 0, 7, 0, 0]); assert.equal(getKit(999), KITS[0][0]); });
