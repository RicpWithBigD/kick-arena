// Stadion und Zuschauer: Plätze, Tormaße, Haltungen und Dateigrößen, soweit ohne Browser prüfbar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { bakeCrowd } from '../client/crowd.js';
import { places } from '../client/arena.js';
import { LOOKS } from '../client/venues.js';
import { L, W, GW, GH, GD } from '../shared/core.js';

globalThis.self ??= globalThis;
const asset = n => new URL('../client/assets/' + n, import.meta.url), json = n => JSON.parse(readFileSync(asset(n), 'utf8')), code = n => readFileSync(new URL('../client/' + n, import.meta.url), 'utf8');
const glb = n => { const b = readFileSync(asset(n)); return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); };
const [stad, crowd] = await Promise.all([glb('stadium.glb'), glb('crowd.glb')]), info = json('stadium.json'), people = json('crowd.json');
const names = []; stad.scene.traverse(o => { if (o.isMesh) names.push(o); });

test('Plätze: hinter dem Umlauf, Blick zum Feld, niemand sitzt im anderen', () => {
  const need = { arena: 7000, offen: 4500, park: 1400 };
  for (const [kind, k] of Object.entries(info.kinds)) {
    const all = places(k), grid = new Map(); assert.ok(all.length > need[kind], `${kind}: ${all.length} Plätze`);
    for (const [x, y, z, ry] of all) {
      assert.ok([x, y, z, ry].every(Number.isFinite)); assert.ok(Math.abs(x) > L + 6 || Math.abs(z) > W + 4, `${kind}: Platz am Feld ${x.toFixed(1)}/${z.toFixed(1)}`);
      assert.ok(Math.sin(ry) * -x + Math.cos(ry) * -z > 0, `${kind}: Platz schaut weg ${x.toFixed(1)}/${z.toFixed(1)}`);
      const a = Math.round(x), b = Math.round(z); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const q of grid.get(`${a + i}/${b + j}`) ?? []) assert.ok(Math.abs(q[1] - y) > 1 || Math.hypot(q[0] - x, q[2] - z) > 0.4, `${kind}: Plätze zu eng bei ${x.toFixed(1)}/${y.toFixed(1)}/${z.toFixed(1)}`);
      const key = `${a}/${b}`; grid.set(key, [...grid.get(key) ?? [], [x, y, z]]);
    }
  }
  assert.ok(info.ax > L + 5.5 && info.az > W + 1.2, 'Tribüne ragt in den Bereich der Spielkamera');
});

test('Tor aus Blender passt genau zur Ballphysik', () => {
  const box = n => { const g = names.find(o => o.name === n).geometry; g.computeBoundingBox(); return g.boundingBox; }, b = box('tor_tor'), near = (a, c, t) => assert.ok(Math.abs(a - c) < 0.13, `${t}: ${a.toFixed(3)} statt ${c}`);
  near(b.max.z, GW, 'Pfosten rechts'); near(b.min.z, -GW, 'Pfosten links'); near(b.max.y, GH, 'Latte'); assert.ok(b.min.x > -0.13 && b.min.y > -0.05); for (const n of names.filter(o => o.name.startsWith('tor_'))) { const c = box(n.name); assert.ok(c.max.x < GD + 0.45, `${n.name} ragt ${c.max.x.toFixed(2)} m nach hinten`); assert.ok(c.max.y < GH + 0.15); }
});

test('Jedes Stadion nutzt eine vorhandene Bauform, jedes Material hat eine Farbe', () => {
  const src = code('arena.js') + code('stadium.js'); for (const v of LOOKS) { const k = info.kinds[v.stands.kind]; assert.ok(k, v.stands.kind); if (v.flood) assert.ok(k.lamps.length || k.mast, 'Flutlicht ohne Lampen'); }
  for (const m of new Set(names.map(o => o.name.split('_')[1]))) assert.match(src, new RegExp(`\\b${m}\\b\\s*[:=]|M\\.${m}\\b|\\.${m}\\b`), `Material ${m}`);
});

test('Zuschauer: zwölf Personen, jede Haltung vollständig, Stehende stehen, Sitzende sitzen', () => {
  const D = bakeCrowd(people, crowd.scene, 0), H = 2048; assert.equal(people.people.length, 12); assert.equal(D.list.length, 36); assert.equal(D.lods, 3); assert.ok(D.H <= 4096, `Datentextur ${D.H}`); assert.ok(D.data.every(Number.isFinite));
  const span = (e, clip) => { let lo = 9, hi = -9; const r = D.rows[D.clips[clip]]; for (let f = 0; f < r.y; f++) for (let v = 0; v < e.g.attributes.position.count; v++) { const y = D.data[((r.x + f) * D.total + e.at + v) * 4 + 1]; lo = Math.min(lo, y); hi = Math.max(hi, y); } return [lo, hi]; };
  for (const e of D.list) { const a = span(e, 'steh'), b = span(e, 'sitz'); assert.ok(a[0] > -0.06 && a[0] < 0.08, `p${e.who}_${e.lod} steht bei ${a[0].toFixed(3)}`); assert.ok(a[1] > 1.5 && a[1] < 2.1, `p${e.who}: ${a[1].toFixed(2)} m groß`); assert.ok(b[1] < a[1] - 0.25, `p${e.who} sitzt nicht`); }
  const tri = l => D.list.filter(e => e.lod === l).reduce((n, e) => n + e.g.index.count / 3, 0) / 12; assert.ok(tri(0) < 800 && tri(1) < 300 && tri(2) < 100, [0, 1, 2].map(tri).join()); assert.equal(D.data.length % (H * 4), 0);
});

test('Stadion und Zuschauer bleiben klein, laden mit Versionsnummer und haben eine Herkunftsangabe', () => {
  const gz = ['stadium.glb', 'stadium.json', 'crowd.glb', 'crowd.json'].reduce((n, f) => n + gzipSync(readFileSync(asset(f))).length, 0) + ['crowd_c.webp', 'crowd_m.webp'].reduce((n, f) => n + statSync(asset(f)).size, 0); assert.ok(gz < 850e3, `${gz}`);
  for (const f of ['arena.js', 'crowd.js']) assert.doesNotMatch(code(f), /assets\//, f + ' muss Dateien über url() laden'); const doc = readFileSync(asset('LIZENZEN.md'), 'utf8'); for (const f of ['stadium.glb', 'crowd.glb', 'crowd_c.webp']) assert.ok(doc.includes(f), f);
});
