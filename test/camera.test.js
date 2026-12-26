// Kamera: Die eigene Figur ist überall auf dem Platz im Bild, am Handy außerdem frei von Stick und Knöpfen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chase, project, viewFor, VIEWS } from '../client/camera.js';

const screens = [['PC', 16 / 9, 0], ['Handy quer', 740 / 360, 1], ['Handy quer breit', 932 / 430, 1], ['Handy hochkant', 390 / 844, 1], ['Handy hochkant klein', 320 / 568, 1]];
const spots = []; for (const x of [-29, -18, -6, 6, 18, 29]) for (const z of [-17, -8, 0, 8, 17]) spots.push([x, z]);

for (const [name, aspect, touch] of screens) test(`${name}: eigene Figur bleibt im freien Bildbereich`, () => {
  const view = viewFor(aspect, touch), V = VIEWS[view]; let worst = 9, seen = 0, n = 0;
  for (const dir of [1, -1]) for (const [x, z] of spots) for (const [bx, bz] of spots) {
    const k = chase({ x, z }, { x: bx, y: 0.24, z: bz }, dir, view, aspect), m = project(k, { x, y: 0.9, z }, aspect), b = project(k, { x: bx, y: 0.24, z: bz }, aspect), feet = project(k, { x, y: 0, z }, aspect), head = project(k, { x, y: 1.85, z }, aspect);
    assert.ok(m.depth > 0 && m.x > V.me[0] - 0.12 && m.x < V.me[1] + 0.12, `${dir} (${x}, ${z}) Ball (${bx}, ${bz}): seitlich ${m.x.toFixed(2)}`);
    assert.ok(feet.y > V.me[2] - 0.34 && head.y < 0.78, `${dir} (${x}, ${z}) Ball (${bx}, ${bz}): Füße ${feet.y.toFixed(2)}, Kopf ${head.y.toFixed(2)}`);
    worst = Math.min(worst, (head.y - feet.y) / 2); n++; if (b.depth > 0 && Math.abs(b.x) < 1 && Math.abs(b.y) < 1) seen++;
    const near = Math.hypot(x - bx, z - bz) < (view === 'tall' ? 5 : 9.5); if (near) assert.ok(b.depth > 0 && Math.abs(b.x) < 0.97 && b.y > -0.97 && b.y < 0.9, `${dir} (${x}, ${z}): naher Ball (${bx}, ${bz}) nicht im Bild ${b.x.toFixed(2)} ${b.y.toFixed(2)}`);
  }
  assert.ok(worst > 0.062, `Figur nur ${(worst * 100).toFixed(1)} % der Bildhöhe`); assert.ok(seen / n > (view === 'tall' ? 0.27 : 0.56), `Ball in ${(seen / n * 100).toFixed(0)} % der Lagen sichtbar`);
});

test('Beide Angriffsrichtungen sehen spiegelgleich aus, kleine Schritte bewegen die Kamera nur wenig', () => {
  for (const [, aspect, touch] of screens) {
    const view = viewFor(aspect, touch), a = chase({ x: 3, z: 5 }, { x: 9, y: 0, z: -4 }, 1, view, aspect), b = chase({ x: -3, z: -5 }, { x: -9, y: 0, z: 4 }, -1, view, aspect);
    for (const [p, q] of [['x', -1], ['y', 1], ['z', -1], ['lx', -1], ['lz', -1]]) assert.ok(Math.abs(a[p] - q * b[p]) < 1e-9, p);
    let old = null; for (let i = 0; i <= 600; i++) { const t = i / 600, k = chase({ x: -28 + 56 * t, z: 15 - 30 * t }, { x: 20 - 45 * t, y: 0, z: -14 + 20 * t }, 1, view, aspect); if (old) assert.ok(Math.hypot(k.x - old.x, k.y - old.y, k.z - old.z) < 1.4, `Sprung ${view} bei ${t.toFixed(2)}: ${Math.hypot(k.x - old.x, k.y - old.y, k.z - old.z).toFixed(2)}`); old = k; }
  }
});
