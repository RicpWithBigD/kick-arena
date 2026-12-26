// Automatische Grafikstufe auf dem Handy: reagiert auf die Bildrate, pendelt aber nicht hin und her.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, TIERS } from '../client/world.js';

globalThis.document ??= { hidden: false };
/** Führt adapt() mit einer Bildrate aus, die von der Stufe abhängt. */
function run(tier, fps, seconds) {
  const w = Object.assign(Object.create(World.prototype), { auto: true, tier, meas: { t: -1.5, n: 0, good: 0, up: 0, stop: 0 }, log: [] });
  w.setTier = i => { w.tier = i; w.log.push(i); Object.assign(w.meas, { t: -1, n: 0, good: 0 }); };
  for (let t = 0; t < seconds;) { const dt = 1 / fps(w.tier); w.pace(dt); t += dt; } return w;
}

test('Starkes Handy steigt auf die schönste Stufe und bleibt dort', () => { const w = run(1, () => 60, 60); assert.deepEqual(w.log, [0]); });
test('Überlastetes Handy wird sparsamer, bis es flüssig läuft', () => { const w = run(0, t => [35, 41, 60, 60][t], 60); assert.equal(w.tier, 2); });
test('Ein misslungener Versuch nach oben wird nicht wiederholt', () => { const w = run(1, t => [45, 60, 60, 60][t], 180); assert.deepEqual(w.log, [0, 1]); });
test('Energiesparmodus mit 30 Bildern: Grafik wird nicht unnötig verschlechtert', () => { const w = run(1, () => 30, 60); assert.equal(w.tier, 1); assert.equal(w.meas.stop, 1); });
test('Kurze Hänger lösen nichts aus, Stufen werden durchgehend sparsamer', () => {
  let n = 0; assert.deepEqual(run(0, () => (++n % 200 ? 60 : 8), 30).log, []);
  for (const k of ['pr', 'crowd', 'shadow', 'near']) for (let i = 1; i < 4; i++) assert.ok(TIERS[i][k] <= TIERS[i - 1][k], k);
});
