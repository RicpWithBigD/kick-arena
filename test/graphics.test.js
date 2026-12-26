// Grafik: Laufbewegung und fertige Texturen, soweit ohne Browser prüfbar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { gait, cadence } from '../client/figure.js';

const asset = n => new URL('../client/assets/' + n, import.meta.url);
const styles = [[0.8, 0, 0.73], [1.5, 0, 1], [3.5, 0.98, 0.73], [5, 1, 0.8], [7.5, 1, 0.93]];      // Tempo, Laufanteil, Ausschlag

test('Standfuß rutscht in keinem Tempo mehr als 8 cm', () => {
  const foot = (c, w, a) => { const [h, k] = gait(c, w, a); return 0.45 * Math.sin(h) + 0.47 * Math.sin(h - k); };
  for (const [v, w, a] of styles) {
    const f = cadence(v, w, a), duty = 0.6 - 0.3 * w;
    for (let i = 1; i < 50; i++) { const c = i / 50 * duty, slip = foot(0, w, a) - foot(c, w, a) - v * c / f; assert.ok(Math.abs(slip) < 0.08, `${v} m/s: ${(slip * 100).toFixed(1)} cm`); }
  }
});

test('Gelenkwinkel bleiben menschlich und der Schrittzyklus läuft ohne Sprung', () => {
  for (const [, w, a] of styles) for (let i = 0; i < 200; i++) {
    const p = gait(i / 200, w, a), q = gait((i + 1) / 200, w, a);
    assert.ok(p[1] > -0.06 && p[1] < 2.3, `Knie ${p[1]}`); assert.ok(Math.abs(p[0]) < 1.3, `Hüfte ${p[0]}`);
    p.forEach((x, k) => assert.ok(Math.abs(x - q[k]) < 0.16, `Sprung bei ${i / 200}`));
  }
});

test('Texturen sind da und zusammen kleiner als 1,2 MB', () => {
  const sum = ['grass_c', 'grass_n', 'ball_c', 'ball_n'].reduce((n, f) => n + statSync(asset(f + '.webp')).size, 0);
  assert.ok(sum < 1.2e6, `${sum}`);
});

test('Spielermodelle enthalten die Körperschatten (tools/bake_ao.py)', () => {
  const buf = readFileSync(asset('players.bin')), meta = JSON.parse(readFileSync(asset('players.json'), 'utf8'));
  for (const c of meta.chars) { const [o, n] = c.nor; let dark = 0, light = 0; for (let i = 3; i < n; i += 4) { const v = buf.readInt8(o + i); assert.ok(v >= 0); if (v < 50) dark++; if (v > 110) light++; } assert.ok(dark > n / 400 && light > n / 16, `${dark} ${light}`); }
});

test('Modelle und Texturen werden mit Versionsnummer geladen', () => {
  for (const f of ['figure.js', 'stadium.js']) { const s = readFileSync(new URL('../client/' + f, import.meta.url), 'utf8'), all = s.match(/\.\/assets\/[^\`']*[\`']/g); assert.ok(all?.length); for (const a of all) assert.match(a, /\?v=\$\{ASSET_V\}/, f + ' ' + a); }
});
