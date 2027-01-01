// Grafik: Spielermodelle, Skelett, Bewegungen und fertige Texturen, soweit ohne Browser prüfbar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { add, needsGear, prepare, buildBones, shape } from '../client/figure.js';
import { Mover, PLAYER, KEEPER, WALL } from '../client/moves.js';
import { ACT, GK } from '../shared/core.js';
import { PLAYERS, HAIR, BOOTS, BUILD, FACE, NECK, LIMB, PART, TALL, defaultLook } from '../shared/roster.js';
import { SHOP } from '../shared/shop.js';

globalThis.self ??= globalThis;
const asset = n => new URL('../client/assets/' + n, import.meta.url), json = n => JSON.parse(readFileSync(asset(n), 'utf8'));
const glb = n => { const b = readFileSync(asset(n)); return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); };
const [model, tops, anim, pack] = await Promise.all([glb('players.glb'), glb('heads.glb'), glb('moves.glb'), glb('gear.glb')]), meta = json('players.json'), heads = json('heads.json'), D = prepare({ ...meta, ...heads }, json('moves.json'), [model.scene, tops.scene], anim.animations); const gear = json('gear.json'); add(D, pack.scene);      // Shop-Teile lädt der Browser erst, wenn sie jemand trägt oder ansieht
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

test('Stehende Figur atmet ruhig: kein Zittern, Füße bleiben stehen', () => {
  for (const variant of [0, 1, 2, 3]) {
    const f = figure(variant), s = still(), names = ['hips', 'head', 'handL', 'handR', 'footL', 'footR'], track = Object.fromEntries(names.map(n => [n, []])); for (let i = 0; i < 90; i++) step(f, s);
    for (let i = 0; i < 480; i++) { step(f, s); for (const n of names) track[n].push(f.b[n].getWorldPosition(new THREE.Vector3())); }
    for (const n of names) {
      const p = track[n], span = Math.max(...p.map(a => a.distanceTo(p[0]))); let jerk = 0; for (let i = 2; i < p.length; i++) jerk += p[i].clone().addScaledVector(p[i - 1], -2).add(p[i - 2]).length(); jerk = jerk / (p.length - 2) * 1000;
      if (process.env.ZEIG) console.log(variant, n, 'Ruck', jerk.toFixed(3), 'mm, Weg', (span * 1000).toFixed(1), 'mm');
      assert.ok(jerk < 0.35, `Figur ${variant}, ${n}: zittert mit ${jerk.toFixed(2)} mm je Bild`); if (/foot/.test(n)) assert.ok(span < 0.008, `Figur ${variant}, ${n}: Fuß wandert ${(span * 1000).toFixed(1)} mm`);
    }
  }
});

test('Jeder Spielzustand hat eine Bewegung und jeder Clip bewegt das gemeinsame Skelett', () => {
  for (const o of [...Object.values(PLAYER), ...Object.values(KEEPER)].flat()) for (const k of o.side || o.both ? ['L', 'R'] : ['']) assert.ok(D.clips[o.clip + k] && D.info[o.clip + k], o.clip + k);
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
  const hairs = HAIR.map((_, i) => 'hair' + i).filter(n => !['hair4', 'hair5', 'hair16'].includes(n)), parts = ['body', 'kit', 'long', 'glove', 'head', ...hairs, 'boot0', 'boot1', 'boot2', 'tape', 'band'];      // Glatze, Raspelkurz und Blitzrasur sind nur gemalt
  for (const p of parts) for (let l = 0; l < (/boot|tape|band/.test(p) ? 2 : 3); l++) {
    const g = D.geo[`${p}_${l}`]; assert.ok(g, `${p}_${l} fehlt`); const w = g.attributes.skinWeight, ex = g.attributes.ex; let dark = 0;
    for (let i = 0; i < w.count; i++) { assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 0.004, `${p}_${l}: Gewicht`); if (ex.getX(i) < 0.6) dark++; assert.ok(ex.getX(i) >= -0.01 && ex.getX(i) <= 1.01); }
    if (p === 'head') assert.ok(dark > 10, `${p}_${l}: keine Verschattung`); if (l) assert.ok(g.index.count < D.geo[`${p}_${l - 1}`].index.count * 0.72, `${p}_${l}: kaum leichter`);
  }
  const reg = new Set(), e = D.geo.kit_0.attributes.ex; for (let i = 0; i < e.count; i++) reg.add(Math.round(e.getX(i) * 8)); assert.deepEqual([...reg].sort(), [0, 1, 2, 3]);
  for (const h of hairs) { const tri = l => ['body', 'kit', 'head', h, 'boot1', 'trim6'].reduce((n, p) => n + (D.geo[`${p}_${l}`]?.index.count ?? 0) / 3, 0); assert.ok(tri(0) < 48000 && tri(1) < 13000 && tri(2) < 4800, h + ' ' + [0, 1, 2].map(tri).join()); }      // Stufe 0 gilt nur aus der Nähe und auf „Hoch“: gemessen 0,1 ms je Bild mehr als mit 42000
});

test('Kader: jeder Baustein aus shared/roster.js ist im Modell vorhanden, alle Gesichter und Körperbauten sind verschieden', () => {
  assert.equal(heads.faces.length, PLAYERS.length); assert.equal(heads.styles.length + gear.styles.length, HAIR.length); assert.equal(meta.builds.length, BUILD.length); for (const b of BOOTS) assert.ok(D.geo[`boot${b[1]}_0`], b[0]);
  const far = (a, b) => { const p = a.attributes.position, q = b.attributes.position; let m = 0; for (let i = 0; i < p.count; i++) m = Math.max(m, Math.hypot(p.getX(i) - q.getX(i), p.getY(i) - q.getY(i), p.getZ(i) - q.getZ(i))); return m; };
  const faces = PLAYERS.map((_, i) => shape(D, 'head', 0, i)); for (let i = 0; i < faces.length; i++) for (let j = 0; j < i; j++) assert.ok(far(faces[i], faces[j]) > 0.004, `${PLAYERS[i].name} und ${PLAYERS[j].name} sind fast gleich`);
  for (const g of faces) { const n = g.attributes.normal; for (let i = 0; i < n.count; i += 7) assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 0.02); }
  for (const p of ['body', 'kit', 'long']) for (const k of [1, 2]) { const d = far(shape(D, p, 0, 0), shape(D, p, 0, k)); assert.ok(d > 0.006 && d < 0.08, `${p} ${BUILD[k]}: ${d}`); }
  assert.equal(shape(D, 'head', 0, 3), shape(D, 'head', 0, 3), 'Formen werden nur einmal berechnet'); assert.equal(PLAYERS[0].tall, TALL);
});

test('Modelle, Bewegungen und Bilder der Spieler bleiben bei der Übertragung zusammen unter 5,5 MB', () => {
  const sum = ['players.glb', 'moves.glb', 'players.json', 'heads.glb', 'heads.json', 'moves.json', 'kit_m.webp', 'kit_n.webp', 'body_c.webp', 'body_n.webp', 'head_n.webp', 'hair.webp', 'scalp.webp', ...PLAYERS.map((_, i) => `face${i}_c.webp`)].reduce((n, f) => n + (/glb|json/.test(f) ? gzipSync(readFileSync(asset(f))).length : statSync(asset(f)).size), 0);      // der Server packt Modelle beim Ausliefern
  assert.ok(sum < 5.5e6, `${sum}`);
});

test('Shop-Teile: Brillen, Masken, Schal, Bandagen, Armling, Schuhe und Frisuren mit Detailstufen, Gewichten und passenden Formen, nachgeladen unter 1,6 MB', () => {
  const parts = [FACE, NECK, LIMB].flatMap(l => l.slice(1).map(q => q[1].part)).filter(p => p !== 'glove'), list = [...new Set([...parts, 'glas'])]; assert.deepEqual([...list].sort(), ['armling', 'brille', 'glas', 'knie', 'maske', 'schal']);
  for (const p of list) for (const l of [0, 1]) { const g = D.geo[`${p}_${l}`]; assert.ok(g, `${p}_${l} fehlt`); const w = g.attributes.skinWeight, P = g.attributes.position; for (let i = 0; i < w.count; i++) assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 0.004 && Number.isFinite(P.getX(i)), `${p}_${l}: Gewicht`); assert.ok(g.index.count / 3 < (l ? 900 : 3100), `${p}_${l}: zu schwer`); }
  for (const p of ['brille', 'maske']) for (let i = 1; i < PLAYERS.length; i++) { const g = shape(D, p, 0, i); assert.ok(g && g.attributes.position.count === D.geo[p + '_0'].attributes.position.count, `${p} für ${PLAYERS[i].name}`); } assert.notEqual(shape(D, 'brille', 0, 1), shape(D, 'brille', 0, 2), 'jedes Gesicht hat seine eigene Passform');
  const sum = ['gear.glb', 'gear.json', 'gear_m.webp', 'gear_n.webp', 'scalp2.webp'].reduce((n, f) => n + (/glb|json/.test(f) ? gzipSync(readFileSync(asset(f))).length : statSync(asset(f)).size), 0); assert.ok(sum < 1.6e6, `${sum}`);
  assert.equal(needsGear(defaultLook(0)), false, 'ohne Shop-Teile wird nichts nachgeladen'); for (const w of SHOP.filter(q => ['face', 'neck', 'boots'].includes(q.kind))) { const l = defaultLook(0); l[PART[w.kind]] = w.i; if (w.kind !== 'boots' || BOOTS[w.i][1] > 2) assert.ok(needsGear(l), w.id); }
});

test('Modelle und Texturen werden mit Versionsnummer geladen', () => {
  for (const f of ['figure.js', 'stadium.js']) { const s = readFileSync(new URL('../client/' + f, import.meta.url), 'utf8'), all = s.match(/\.\/assets\/[^\`']*[\`']/g); assert.ok(all?.length); for (const a of all) assert.match(a, /\?v=\$\{ASSET_V\}/, f + ' ' + a); }
});
