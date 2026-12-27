// Grafik: Spielermodelle, Skelett, Bewegungen und fertige Texturen, soweit ohne Browser prüfbar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { prepare, buildBones } from '../client/figure.js';
import { Mover, PLAYER, KEEPER, WALL } from '../client/moves.js';
import { ACT, GK } from '../shared/core.js';

globalThis.self ??= globalThis;
const asset = n => new URL('../client/assets/' + n, import.meta.url), json = n => JSON.parse(readFileSync(asset(n), 'utf8'));
const glb = n => { const b = readFileSync(asset(n)); return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); };
const [model, anim] = await Promise.all([glb('players.glb'), glb('moves.glb')]), meta = json('players.json'), D = prepare(meta, json('moves.json'), model.scene, anim.animations);
const DT = 1 / 60, figure = (variant = 0) => { const root = new THREE.Group(), k = buildBones(D); root.add(k.top); return { root, b: k.by, m: new Mover(root, k.by, D.clips, D.info, D.rest, variant) }; };
/** Figur einen Bildschritt bewegen und an ihren Platz im Spiel stellen. */
const step = (f, s) => { s.x += s.vx * DT; s.z += s.vz * DT; f.m.update(s, DT, s.look ?? null); f.root.position.set(s.x, s.y || 0, s.z); f.root.rotation.y = s.ry; f.root.updateMatrixWorld(true); };
const still = () => ({ x: 0, z: 0, y: 0, ry: 0, vx: 0, vz: 0, act: 0 }), soles = f => ['L', 'R'].map(S => f.m.sole[S].map(p => p.clone().applyMatrix4(f.b['foot' + S].matrixWorld)));
/** Rutschen der Standfüße in m/s: Tempo des tiefsten Schuhpunkts, solange er auf dem Rasen steht. */
function slip(f, s, sec) {
  let old = null, sum = 0, n = 0, low = 9;
  for (let t = 0; t < sec; t += DT) { step(f, s); const now = soles(f); now.flat().forEach(p => { low = Math.min(low, p.y); }); if (old) now.forEach((foot, i) => { const k = foot.reduce((a, p, j) => (p.y < foot[a].y ? j : a), 0); if (foot[k].y < 0.012 && old[i][k].y < 0.012) { sum += Math.hypot(foot[k].x - old[i][k].x, foot[k].z - old[i][k].z) / DT; n++; } }); old = now; }
  return { slip: n ? sum / n : 0, stand: n, low };
}

test('Standfuß bleibt in jedem Lauftempo stehen, auch rückwärts und seitwärts', () => {
  for (const [vx, vz] of [[0, 1], [0, 1.5], [0, 2.5], [0, 3.5], [0, 5], [0, 6.3], [0, 8.7], [0, -1.5], [0, -3], [2, 0], [-2, 0]]) {
    const f = figure(), s = { ...still(), vx, vz }; for (let i = 0; i < 90; i++) step(f, s);
    const v = Math.hypot(vx, vz), r = slip(f, s, 2); if (process.env.ZEIG) console.log(vx, vz, r.slip.toFixed(2), r.stand, r.low.toFixed(4));
    assert.ok(r.stand > 20, `${vx}/${vz}: kein Bodenkontakt`); assert.ok(r.slip < Math.max(0.55, v * 0.13), `${vx}/${vz} m/s: Fuß rutscht mit ${r.slip.toFixed(2)} m/s`); assert.ok(r.low > -0.004, `${vx}/${vz}: Schuh ${(-r.low * 100).toFixed(1)} cm im Rasen`);
  }
});

test('Bewegungen verschieben die Figur nicht gegenüber der Spielphysik', () => {
  for (const [name, c] of Object.entries(D.clips)) { const v = c.tracks.find(k => k.name === 'hips.position').values; for (let i = 0; i < v.length; i += 3) assert.ok(Math.hypot(v[i], v[i + 2]) < 0.42, `${name}: Hüfte ${v[i].toFixed(2)}/${v[i + 2].toFixed(2)}`); }
});

test('Keine Sprünge beim Wechsel zwischen allen Zuständen', () => {
  const runs = [0, 1, 2, 3].flatMap(i => { const all = i < 2 ? () => true : o => Array.isArray(o), acts = o => Object.keys(o).map(Number).filter(a => all(o[a])); return [[i, acts(PLAYER), 0], [i, acts(KEEPER), 1]]; });
  for (const [i, acts, goalie] of runs) for (const act of acts) for (const vz of goalie ? [0] : [0, 6]) {
    const f = figure(i), s = { ...still(), vz, goalie, dz: 1, ry: goalie ? Math.PI / 2 : 0 }, last = {}; let worst = 0, who = '';
    for (let k = 0; k < 150; k++) { s.act = k > 30 && k < 85 ? act : 0; step(f, s); for (const n of meta.bones) { const q = f.b[n].quaternion; if (last[n]) { const a = q.angleTo(last[n]); if (a > worst) { worst = a; who = `${n} Bild ${k}`; } last[n].copy(q); } else last[n] = q.clone(); assert.ok(Number.isFinite(q.x + q.w), `${act}: ${n}`); } }
    if (process.env.ZEIG) console.log(goalie, act, vz, who, (worst * 57.3).toFixed(0)); assert.ok(worst < 1.0, `Figur ${i}, Zustand ${act} bei ${vz} m/s: ${who} springt um ${(worst * 57.3).toFixed(0)}°`);
  }
});

test('Jeder Spielzustand hat eine Bewegung und jeder Clip bewegt das gemeinsame Skelett', () => {
  for (const o of [...Object.values(PLAYER), ...Object.values(KEEPER)].flat()) for (const k of o.side ? ['L', 'R'] : ['']) assert.ok(D.clips[o.clip + k] && D.info[o.clip + k], o.clip + k);
  for (const a of Object.values(ACT)) if (a) assert.ok(PLAYER[a], `ACT ${a}`);
  for (const a of Object.values(GK)) assert.ok(KEEPER[a] || [GK.IDLE, GK.STEP].includes(a), `GK ${a}`);
  for (const n of ['ohno', 'clap', 'protest', 'cheer2']) assert.ok(D.clips[n], n);
  assert.ok(PLAYER[WALL]); for (const c of Object.values(D.clips)) for (const t of c.tracks) assert.ok(meta.bones.includes(t.name.split('.')[0]), t.name);
});

test('Texturen sind da und zusammen kleiner als 1,2 MB', () => {
  const sum = ['grass_c', 'grass_n', 'ball_c', 'ball_n'].reduce((n, f) => n + statSync(asset(f + '.webp')).size, 0);
  assert.ok(sum < 1.2e6, `${sum}`);
});

test('Modelle: drei Detailstufen, Gewichte ergeben 1, Verschattung und Kleidungsstücke vorhanden', () => {
  const parts = ['body', 'kit', 'keeper', ...meta.chars.flatMap((_, i) => ['head' + i, 'hair' + i])];
  for (const p of parts) for (let l = 0; l < 3; l++) {
    const g = D.geo[`${p}_${l}`]; assert.ok(g, `${p}_${l} fehlt`); const w = g.attributes.skinWeight, ex = g.attributes.ex; let dark = 0;
    for (let i = 0; i < w.count; i++) { assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 0.004, `${p}_${l}: Gewicht`); if (ex.getX(i) < 0.6) dark++; assert.ok(ex.getX(i) >= -0.01 && ex.getX(i) <= 1.01); }
    if (p.startsWith('head')) assert.ok(dark > 10, `${p}_${l}: keine Verschattung`); if (l) assert.ok(g.index.count < D.geo[`${p}_${l - 1}`].index.count * 0.7, `${p}_${l}: kaum leichter`);
  }
  const reg = new Set(), e = D.geo.kit_0.attributes.ex; for (let i = 0; i < e.count; i++) reg.add(Math.round(e.getX(i) * 8)); assert.deepEqual([...reg].sort(), [0, 1, 2, 3, 4]);
  const tri = l => ['body', 'kit', 'head0', 'hair0'].reduce((n, p) => n + D.geo[`${p}_${l}`].index.count / 3, 0); assert.ok(tri(0) < 36000 && tri(1) < 12000 && tri(2) < 4500, [0, 1, 2].map(tri).join());
});

test('Modelle, Bewegungen und Bilder der Spieler bleiben zusammen unter 4 MB', () => {
  const sum = ['players.glb', 'moves.glb', 'players.json', 'moves.json', 'kit_m.webp', 'kit_n.webp', 'body_c.webp', 'body_n.webp', 'head_n.webp', 'hair.webp', ...meta.chars.map((_, i) => `head${i}_c.webp`)].reduce((n, f) => n + statSync(asset(f)).size, 0);
  assert.ok(sum < 4e6, `${sum}`);
});

test('Modelle und Texturen werden mit Versionsnummer geladen', () => {
  for (const f of ['figure.js', 'stadium.js']) { const s = readFileSync(new URL('../client/' + f, import.meta.url), 'utf8'), all = s.match(/\.\/assets\/[^\`']*[\`']/g); assert.ok(all?.length); for (const a of all) assert.match(a, /\?v=\$\{ASSET_V\}/, f + ' ' + a); }
});
