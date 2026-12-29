// Trainingsgelände und Übungsgeräte. Formen aus Blender (art/pipeline/training.py), Farben und Leuchten von hier.
// Props zeigt nur, was die Übung meldet (v.drill aus shared/drill.js), und ändert nie etwas am Spiel.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { L, W, GW } from '../shared/core.js';
import { ZONES, drillOf } from '../shared/training.js';
import { ASSET_V, FONT } from './figure.js';
import { canvas, shapes } from './arena.js';

let geo = null, job = null;
/** Geräte erst laden, wenn jemand trainieren will: Der Start des Spiels bleibt gleich schnell. */
export const loadPractice = () => job ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(new URL(`./assets/training.glb?v=${ASSET_V}`, import.meta.url).href).then(m => { const g = {}; m.scene.traverse(o => { if (o.isMesh) { const [a, b] = o.name.split('_'); (g[a] ??= {})[b] = o.geometry; } }); geo = g; }).catch(e => { job = null; throw e; });
export const practiceReady = () => !!geo;

const LIME = 0xc8ff3d, std = (color, roughness, metalness = 0, more) => new THREE.MeshStandardMaterial({ color, roughness, metalness, vertexColors: true, ...more });
const mats = () => ({ zaun: std(0x24382f, 0.55, 0.4), putz: std(0xe4e0d6, 0.92), sockel: std(0x8d9096, 0.9), holz: std(0x9a6a40, 0.8), rahmen: std(0x232933, 0.5, 0.4), fenster: std(0x31465c, 0.12, 0.7, { emissive: 0xffc98a, emissiveIntensity: 0.14 }), dach: std(0x3a404a, 0.8), blende: std(0x0d2a78, 0.5), stahl: std(0xaab3bf, 0.45, 0.6), tor2: std(0x5b6a7c, 0.6, 0.3), gummi: std(0x17191d, 0.85),
  signal: std(0xff5a12, 0.55), weiss: std(0xf1f4f6, 0.5), gelbgruen: std(0xb4ee1c, 0.5), puppe: std(0x1c4fd6, 0.42), streifen: std(LIME, 0.5), ball: std(0xf0f2f5, 0.5), netz: std(0xe8ecf2, 0.8), beton: std(0x9b9d98, 0.95), licht: std(0xdfe6ee, 0.4) });

/** Kulisse statt Tribünen (Gegenstück zu buildArena). Ohne Zuschauer. */
export function buildGround(group, look) {
  const M = mats(), o = new THREE.Object3D(), AX = L + 7.4, AZ = W + 5.8;
  const put = (parts, at, cast = true) => { for (const [n, g] of Object.entries(parts)) { const m = new THREE.InstancedMesh(g, M[n] || M.stahl, at.length); at.forEach(([x, z, ry = 0, s = 1], i) => { o.position.set(x, 0, z); o.rotation.set(0, ry, 0); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = true; group.add(m); } };
  for (const [n, g] of Object.entries(geo.anlage)) { const m = new THREE.Mesh(g, M[n]); m.castShadow = m.receiveShadow = true; group.add(m); }
  put(geo.wagen, [[-9, -(W + 2.4), 0.2], [L - 6, W + 2.6, 1.2]]); put(geo.holzbank, [[-3, -(W + 2.6)], [1, -(W + 2.6)], [5, -(W + 2.6)], [-4, W + 3, Math.PI], [6, W + 3, Math.PI]]); put(geo.minitor, [[14, -(W + 3.6), 0.35], [17.2, -(W + 3.9), 0.1], [-(L + 4.4), 11, Math.PI / 2]]);
  put(geo.huetchen, Array.from({ length: 9 }, (_, i) => [9 + (i % 5) * 0.42, -(W + 2.2) - Math.floor(i / 5) * 0.4, i])); put(geo.stange, Array.from({ length: 5 }, (_, i) => [11.6 + i * 0.4, -(W + 3), i])); put(geo.puppe, [[-14, -(W + 3.2), 0.4], [-13.2, -(W + 3.4), 0.2], [-15, -(W + 3.1), 0.6]]);
  put(shapes('mast'), [-1, 1].flatMap(a => [-1, 1].map(b => [a * (AX + 3.5), b * (AZ + 3.5), Math.atan2(-a, -b), 0.62])));
  const sign = canvas(1024, 128, (g, w, h) => { g.fillStyle = '#0d2a78'; g.fillRect(0, 0, w, h); g.font = `italic 800 96px ${FONT}`; g.textBaseline = 'middle'; const a = g.measureText('KICK').width, b = g.measureText('ARENA').width, c = g.measureText('  TRAINING').width; let x = (w - a - b - c) / 2; for (const [t, f, k] of [['KICK', '#fff', a], ['ARENA', '#c8ff3d', b], ['  TRAINING', '#fff', c]]) { g.fillStyle = f; g.fillText(t, x, h / 2 + 5); x += k; } });
  sign.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 0.94), new THREE.MeshStandardMaterial({ map: sign, roughness: 0.6 })); s.position.set(-3, 4.38, -(AZ + 9.5) + 3.5 + 1.62); group.add(s);
  // Wiese hinter dem Zaun und Hügel am Horizont, der Nebel verbindet beides mit dem Himmel
  const lawn = new THREE.Shape([[-210, -210], [210, -210], [210, 210], [-210, 210]].map(p => new THREE.Vector2(...p))), X = AX + 0.5, Z = AZ + 0.5; lawn.holes.push(new THREE.Path([[-X, -Z], [-X, Z], [X, Z], [X, -Z]].map(p => new THREE.Vector2(...p))));
  const meadow = canvas(256, 256, (g, w, h) => { g.fillStyle = '#5b7a35'; g.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { const k = Math.sin(i * 12.9898) * 43758.5453, a = k - Math.floor(k), q = Math.sin(i * 78.233) * 24634.6345, b = q - Math.floor(q); g.fillStyle = ['#6d8f3f', '#4a672b', '#7a9446', '#53722f'][i % 4]; g.globalAlpha = 0.5; g.fillRect(a * w, b * h, 2 + (i % 5) * 2, 2 + (i % 3)); } }); meadow.wrapS = meadow.wrapT = THREE.RepeatWrapping; meadow.repeat.set(0.12, 0.12); meadow.colorSpace = THREE.SRGBColorSpace;
  const grass = new THREE.Mesh(new THREE.ShapeGeometry(lawn), new THREE.MeshStandardMaterial({ map: meadow, roughness: 1 })); grass.rotation.x = -Math.PI / 2; grass.position.y = 0.02; grass.receiveShadow = true; group.add(grass);
  const hill = (r, h, k, color) => { const g = new THREE.CylinderGeometry(r, r + 30, 1, 96, 1, true), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); p.setY(i, p.getY(i) > 0 ? h * (1 + 0.45 * Math.sin(a * 3 + k) + 0.3 * Math.sin(a * 7 + k * 2) + 0.12 * Math.sin(a * 17 + k)) : -1); } g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.DoubleSide })); group.add(m); }; hill(150, 9, 1, 0x4a6b3c); hill(185, 19, 4, 0x4b6a56);
  const none = { thin() {}, dress() {}, all() {}, update() {}, uniforms: { uTime: { value: 0 }, uJoy: { value: new THREE.Vector2() } } };
  return { crowd: none, hide: [], screen: null, top: look.top || 8, fans() {}, update(dt) { none.uniforms.uTime.value += dt; } };
}

const flat = (g, y = 0) => g.rotateX(-Math.PI / 2).translate(0, y, 0), hot = (color, opacity, more) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, ...more });
const dashes = (r, w, n) => flat(mergeGeometries(Array.from({ length: n }, (_, i) => new THREE.RingGeometry(r - w, r, 5, 1, i / n * Math.PI * 2, Math.PI * 1.25 / n))));
const MAX = 40, MEN = 5;

/** Alles, was zur laufenden Übung gehört: Hütchen, Stangen, Puppen, Zielfelder, Markierungen. */
export class Props {
  constructor(scene) { this.root = new THREE.Group(); this.root.visible = false; scene.add(this.root); this.o = new THREE.Object3D(); this.fall = new Float32Array(MAX); this.seq = 0; this.pop = 0; }
  build() {
    const M = mats(), add = (m, shadow) => { m.castShadow = m.receiveShadow = !!shadow; m.frustumCulled = false; this.root.add(m); return m; }, many = (parts, n) => Object.entries(parts).map(([k, g]) => { const m = add(new THREE.InstancedMesh(g, M[k], n), true); m.count = 0; return m; });
    this.cones = many(geo.huetchen, MAX); this.poles = many(geo.stange, MAX); this.men = many(geo.puppe, MEN);
    // Zielfeld im Tor: Ring, Mitte und zarte Fläche. Keine Physik, der Ball fliegt hindurch.
    const z = this.zone = new THREE.Group(); z.rotation.y = -Math.PI / 2; z.add(new THREE.Mesh(new THREE.CircleGeometry(1, 40), hot(LIME, 0.2)), new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), hot(LIME, 0.95)), new THREE.Mesh(new THREE.RingGeometry(0.44, 0.5, 36), hot(0xffffff, 0.75)), new THREE.Mesh(new THREE.CircleGeometry(0.11, 20), hot(0xffffff, 0.9))); z.children.forEach((c, i) => { c.renderOrder = 3; c.position.z = i * 0.004; }); this.root.add(z);
    this.flash = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48), hot(LIME, 0)); this.flash.renderOrder = 4; this.root.add(this.flash);
    this.gates = [0, 1].map(i => { const g = new THREE.Group(); g.add(new THREE.Mesh(flat(new THREE.PlaneGeometry(1, 0.34), 0.016), hot(LIME, i ? 0.25 : 0.7)), new THREE.Mesh(new THREE.PlaneGeometry(1, 1.5).translate(0, 0.75, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying float h; void main(){ h = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying float h; void main(){ gl_FragColor = vec4(0.72, 1.0, 0.18, ${i ? '0.07' : '0.30'} * (1.0 - h) * (1.0 - h)); }` }))); g.children.forEach(c => { c.renderOrder = 2; }); this.root.add(g); return g; });
    this.ring = new THREE.Mesh(dashes(0.95, 0.12, 8), hot(LIME, 0.95)); this.tip = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.36, 4).rotateX(Math.PI), hot(LIME, 0.95)); this.room = new THREE.Mesh(dashes(3.5, 0.07, 36), hot(0xffffff, 0.5)); this.ring.position.y = this.room.position.y = 0.018; for (const m of [this.ring, this.tip, this.room]) { m.renderOrder = 2; this.root.add(m); }
    this.ready = true;
  }
  /** at: [[x, z, Drehung, Neigung]] */
  place(list, at) { const o = this.o; for (const m of list) { m.count = at.length; at.forEach(([x, z, ry = 0, tilt = 0], i) => { o.position.set(x, tilt ? 0.05 * Math.min(1, tilt) : 0, z); o.rotation.set(0, ry, 0); o.rotateX(tilt * 1.45); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.instanceMatrix.needsUpdate = true; } }
  update(dt, v, time, quiet) {
    const d = v?.drill; if (!d || !geo) { this.root.visible = false; return; } if (!this.ready) this.build(); this.root.visible = true; const def = drillOf(d.id);
    const face = (x, z) => Math.atan2(v.b.x - x, v.b.z - z), bx = d.bx ?? v.b.x, bz = d.bz ?? v.b.z;
    this.place(this.men, d.w.slice(0, MEN).map(([x, z]) => [x, z, def.kind === 'free' || def.kind === 'open' ? Math.atan2(bx - x, bz - z) : -Math.PI / 2]));
    d.down.forEach((q, i) => { this.fall[i] = q ? Math.min(1, this.fall[i] + dt * 4) : 0; }); const at = d.cones.map(([x, z], i) => [x, z, d.down[i] ? face(x, z) + Math.PI : 0, this.fall[i]]), run = def.kind === 'run'; this.place(this.cones, run ? [] : at); this.place(this.poles, run ? at : []);
    const live = !quiet && d.st !== 'end', z = ZONES[d.on]; this.zone.visible = live && !!z && d.st !== 'result'; if (z) { this.zone.position.set(L - 0.12, z[1], z[0]); this.zone.scale.setScalar(z[2] * (1 + Math.sin(time * 5) * 0.025)); }
    this.gates.forEach((g, i) => { const q = d.gates[d.gate + i]; g.visible = live && !!q && (run || !i) && d.st !== 'result'; if (!g.visible) return; const [a, b, c, e] = q; g.position.set((a + c) / 2, 0, (b + e) / 2); g.rotation.y = -Math.atan2(e - b, c - a); g.scale.x = Math.hypot(c - a, e - b); });
    const goal = run && def.shoot && d.gate >= d.gates.length; if (goal && live) { this.zone.visible = true; this.zone.position.set(L - 0.12, 1.2, 0); this.zone.scale.set(GW * 0.9, 1.1, 1); } else if (z) this.zone.scale.z = 1;
    const who = d.q > 0 ? v.p[d.q] : null; this.ring.visible = this.tip.visible = live && !!who && d.st !== 'result'; if (who) { this.ring.position.x = this.tip.position.x = who.x; this.ring.position.z = this.tip.position.z = who.z; this.ring.rotation.y = time * 1.2; this.tip.position.y = 2.75 + Math.sin(time * 5) * 0.08; this.tip.rotation.y = time * 2; }
    this.room.visible = live && !!d.room && (d.st === 'prep' || d.st === 'go'); if (d.room) { this.room.position.x = d.room[0]; this.room.position.z = d.room[1]; }
    if (d.last && d.last[0] !== this.seq) { this.seq = d.last[0]; if (d.last[2] > 0 || d.last[1] === 12) { this.pop = 1; const f = this.flash; if (d.last[1] === 12 && run) { const [a, b, c, e] = d.gates[Math.max(0, d.gate - 1)] || [0, 0, 0, 0]; f.position.set((a + c) / 2, 0.03, (b + e) / 2); f.rotation.set(-Math.PI / 2, 0, 0); } else { f.position.set(v.b.x, Math.max(0.05, v.b.y), v.b.z); f.rotation.set(0, Math.abs(v.b.x) > L - 2 ? -Math.PI / 2 : 0, 0); if (Math.abs(v.b.x) <= L - 2) f.rotation.x = -Math.PI / 2; } } }
    this.pop = Math.max(0, this.pop - dt * 1.7); this.flash.visible = this.pop > 0; this.flash.scale.setScalar(0.4 + (1 - this.pop) * 2.2); this.flash.material.opacity = this.pop * 0.9;
  }
}
