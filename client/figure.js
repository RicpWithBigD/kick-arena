// Spielerfigur: ein zusammenhängendes, glattes Modell mit 13 Gelenken und berechneten Animationen.
import * as THREE from 'three';
import { cone, ellipsoid, blend, clip, surfaceNet } from './sdf.js';
import { ACT, GK, wrap, clamp } from '../shared/core.js';

export const WALL = 40, WAIT = 41;   // zusätzliche Posen nur für die Anzeige

// Gelenke in Ruhehaltung (Blick nach +z). s = Körperseite: +1 / -1
const J = { hips: [0, 0.97, 0], spine: [0, 1.1, 0], neck: [0, 1.5, 0],
  sh: s => [0.185 * s, 1.43, 0], el: s => [0.25 * s, 1.16, 0], wr: s => [0.285 * s, 0.93, 0.015],
  hip: s => [0.095 * s, 0.94, 0], kn: s => [0.1 * s, 0.51, 0.01], an: s => [0.1 * s, 0.09, -0.01] };
const BONES = [['hips', -1, J.hips], ['spine', 0, J.spine], ['head', 1, J.neck]];
for (const s of [1, -1]) {
  const n = s > 0 ? 'L' : 'R', b = BONES.length;
  BONES.push(['armU' + n, 1, J.sh(s)], ['armL' + n, b, J.el(s)], ['legU' + n, 0, J.hip(s)], ['legL' + n, b + 2, J.kn(s)], ['foot' + n, b + 3, J.an(s)]);
}
const BONE = Object.fromEntries(BONES.map((b, i) => [b[0], i]));
const SEGMENT = i => {                                        // Knochenlinie für die Gewichtung der Haut
  const n = BONES[i][0], s = n.endsWith('L') ? 1 : -1, a = BONES[i][2];
  if (n === 'hips') return [[0, 0.9, 0], [0, 1.04, 0]];
  if (n === 'spine') return [[0, 1.12, 0], [0, 1.46, 0]];
  if (n === 'head') return [[0, 1.53, 0], [0, 1.78, 0]];
  if (n.startsWith('armU')) return [a, J.el(s)];
  if (n.startsWith('armL')) return [a, [0.3 * s, 0.82, 0.02]];
  if (n.startsWith('legU')) return [a, J.kn(s)];
  if (n.startsWith('legL')) return [a, J.an(s)];
  return [[a[0], 0.05, 0], [a[0], 0.04, 0.15]];
};

let shared = null;
function buildShared() {
  const out = { pos: [], nor: [], idx: [], reg: [] };
  const add = (reg, f, min, max, step) => {
    const g = surfaceNet(f, min, max, step), base = out.pos.length / 3;
    for (const v of g.pos) out.pos.push(v); for (const v of g.nor) out.nor.push(v); for (const v of g.idx) out.idx.push(v + base);
    for (let i = 0; i < g.pos.length / 3; i++) out.reg.push(reg);
  };
  const chest = grow => blend(0.09, ellipsoid([0, 1.31, 0.005], [0.178 + grow, 0.19 + grow, 0.112 + grow]), ellipsoid([0, 1.1, 0], [0.138 + grow, 0.17 + grow, 0.094 + grow]),
    cone([0.14, 1.415, -0.01], [-0.14, 1.415, -0.01], 0.062 + grow, 0.062 + grow), cone([0, 1.51, -0.012], [0.12, 1.44, -0.012], 0.05 + grow, 0.05 + grow), cone([0, 1.51, -0.012], [-0.12, 1.44, -0.012], 0.05 + grow, 0.05 + grow));
  const arm = (s, g) => blend(0.03, cone(J.sh(s), J.el(s), 0.062 + g, 0.046 + g), cone(J.el(s), J.wr(s), 0.045 + g, 0.032 + g));
  const thigh = (s, g) => cone(J.hip(s), J.kn(s), 0.096 + g, 0.06 + g);
  const calf = (s, g) => blend(0.04, cone(J.kn(s), J.an(s), 0.057 + g, 0.036 + g), ellipsoid([0.1 * s, 0.36, -0.018], [0.056 + g, 0.13 + g, 0.058 + g]));

  const torso = blend(0.045, chest(0.012), cone(J.sh(1), J.el(1), 0.074, 0.074), cone(J.sh(-1), J.el(-1), 0.074, 0.074));
  add('jersey', clip(torso, (x, y) => 0.93 - y, (x, y) => (1.245 - y) * (Math.abs(x) > 0.2 ? 1 : 0) - (Math.abs(x) > 0.2 ? 0 : 1), (x, y, z) => 0.082 - Math.hypot(x, (y - 1.565) * 0.9, z - 0.01)), [-0.42, 0.88, -0.24], [0.42, 1.6, 0.24], 0.019);
  const pants = blend(0.05, ellipsoid([0, 0.94, -0.005], [0.15, 0.12, 0.112]), thigh(1, 0.026), thigh(-1, 0.026));
  add('shorts', clip(pants, (x, y) => 0.63 - y, (x, y) => y - 0.985), [-0.3, 0.58, -0.2], [0.3, 1.04, 0.2], 0.019);
  for (const s of [1, -1]) {
    const lo = Math.min(0, s * 0.45), hi = Math.max(0, s * 0.45);
    add('skin', clip(blend(0.02, thigh(s, 0), calf(s, 0)), (x, y) => 0.4 - y, (x, y) => y - 0.68), [0.1 * s - 0.14, 0.38, -0.14], [0.1 * s + 0.14, 0.7, 0.14], 0.018);
    add('sock', clip(calf(s, 0.009), (x, y) => 0.07 - y, (x, y) => y - 0.43), [0.1 * s - 0.12, 0.04, -0.14], [0.1 * s + 0.12, 0.46, 0.12], 0.017);
    const foot = blend(0.04, cone([0.1 * s, 0.05, -0.045], [0.106 * s, 0.038, 0.15], 0.048, 0.036), cone([0.1 * s, 0.1, -0.015], [0.102 * s, 0.06, 0.07], 0.043, 0.04));
    add('boot', clip(foot, (x, y) => 0.006 - y), [0.1 * s - 0.09, -0.02, -0.12], [0.1 * s + 0.09, 0.17, 0.22], 0.0145);
    const hand = blend(0.025, ellipsoid([0.296 * s, 0.862, 0.022], [0.026, 0.058, 0.036]), cone([0.286 * s, 0.89, 0.04], [0.282 * s, 0.852, 0.068], 0.014, 0.011));
    add('hand', clip(blend(0.02, arm(s, 0), hand), (x, y) => y - 0.93), [lo, 0.77, -0.08], [hi, 0.95, 0.12], 0.0135);
    add('arm', clip(arm(s, 0), (x, y) => y - 1.3, (x, y) => 0.915 - y), [lo, 0.89, -0.09], [hi, 1.32, 0.1], 0.016);
  }
  const skull = blend(0.05, ellipsoid([0, 1.71, 0], [0.1, 0.125, 0.115]), ellipsoid([0, 1.645, 0.028], [0.074, 0.075, 0.08]));
  const face = blend(0.016, skull, cone([0, 1.695, 0.108], [0, 1.672, 0.126], 0.012, 0.017), ellipsoid([0.1, 1.69, -0.005], [0.016, 0.032, 0.022]), ellipsoid([-0.1, 1.69, -0.005], [0.016, 0.032, 0.022]),
    cone([0, 1.42, -0.012], [0, 1.6, 0], 0.06, 0.06));
  add('skin', face, [-0.14, 1.38, -0.15], [0.14, 1.88, 0.18], 0.0125);
  const hair = blend(0.03, ellipsoid([0, 1.725, -0.012], [0.112, 0.13, 0.124]), ellipsoid([0, 1.82, 0.03], [0.08, 0.04, 0.075]));
  add('hair', clip(hair, (x, y, z) => (z - 0.052) * 0.8 - (y - 1.765) * 1.25, (x, y) => 1.655 - y), [-0.16, 1.62, -0.18], [0.16, 1.9, 0.16], 0.0125);
  add('lip', cone([-0.022, 1.632, 0.1], [0.022, 1.632, 0.1], 0.007, 0.007), [-0.05, 1.61, 0.07], [0.05, 1.655, 0.125], 0.006);
  for (const s of [1, -1]) {
    add('eye', ellipsoid([0.036 * s, 1.708, 0.099], [0.0165, 0.013, 0.012]), [0.036 * s - 0.03, 1.68, 0.075], [0.036 * s + 0.03, 1.735, 0.125], 0.006);
    add('pupil', ellipsoid([0.035 * s, 1.708, 0.106], [0.0085, 0.0095, 0.009]), [0.035 * s - 0.02, 1.69, 0.085], [0.035 * s + 0.02, 1.727, 0.125], 0.005);
    add('hair', cone([0.018 * s, 1.734, 0.112], [0.056 * s, 1.738, 0.096], 0.006, 0.005), [Math.min(0, 0.08 * s), 1.71, 0.07], [Math.max(0, 0.08 * s), 1.76, 0.135], 0.006);
  }

  const n = out.pos.length / 3, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), segs = BONES.map((_, i) => SEGMENT(i));
  const allow = { jersey: ['hips', 'spine', 'armU'], shorts: ['hips', 'legU'], sock: ['legL', 'foot'], boot: ['foot', 'legL'], hand: ['armL'], arm: ['armU', 'armL'], hair: ['head'], eye: ['head'], pupil: ['head'], lip: ['head'] };
  for (let v = 0; v < n; v++) {
    const [x, y, z] = [out.pos[v * 3], out.pos[v * 3 + 1], out.pos[v * 3 + 2]], reg = out.reg[v];
    const names = reg === 'skin' ? (y > 1.3 ? (y > 1.56 ? ['head'] : ['head', 'spine']) : ['legU', 'legL']) : allow[reg], w = [];
    for (let b = 0; b < BONES.length; b++) {
      const name = BONES[b][0];
      if (!names.some(k => name.startsWith(k))) continue;
      const side = name.endsWith('L') ? 1 : name.endsWith('R') ? -1 : 0;
      if (side && x * side < (name.startsWith('legU') ? -0.03 : 0)) continue;
      const [a, c] = segs[b], d = cone(a, c, 0, 0)(x, y, z);
      w.push([b, 1 / (d ** 4 + 1e-7)]);
    }
    w.sort((p, q) => q[1] - p[1]); w.length = Math.min(4, w.length);
    const sum = w.reduce((s, q) => s + q[1], 0);
    w.forEach((q, i) => { si[v * 4 + i] = q[0]; sw[v * 4 + i] = q[1] / sum; });
  }
  // Rückennummer: Fläche, die sich an den Rücken anschmiegt
  const plate = new THREE.PlaneGeometry(0.25, 0.27, 8, 8), pp = plate.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const x = pp.getX(i), y = pp.getY(i) + 1.27; let z = -0.35;
    for (let k = 0; k < 60; k++) { const d = torso(-x, y, z); if (d < 0.0005) break; z += d * 0.8; }
    pp.setXYZ(i, -x, y - J.spine[1], z - 0.007);
  }
  plate.computeVertexNormals();
  shared = { pos: new THREE.Float32BufferAttribute(out.pos, 3), nor: new THREE.Float32BufferAttribute(out.nor, 3), idx: out.idx, reg: out.reg, si: new THREE.BufferAttribute(si, 4), sw: new THREE.BufferAttribute(sw, 4), plate };
}

export const KITS = {
  blue: { jersey: 0x1557e0, trim: 0xffffff, shorts: 0xf2f5fb, sock: 0x1557e0, boot: 0xd8ff3e, num: '#ffffff' },
  red: { jersey: 0xd81f34, trim: 0x1a1016, shorts: 0x17131a, sock: 0xd81f34, boot: 0xffffff, num: '#ffffff' },
  gk0: { jersey: 0xf2a900, trim: 0x20222a, shorts: 0x20222a, sock: 0xf2a900, boot: 0x20222a, num: '#20222a', glove: 0xf6f7fb, sleeve: 1 },
  gk1: { jersey: 0x12a86b, trim: 0x0c2b22, shorts: 0x0c2b22, sock: 0x12a86b, boot: 0xf5f5f5, num: '#ffffff', glove: 0xf6f7fb, sleeve: 1 },
  ref: { jersey: 0x15171d, trim: 0xe8f04a, shorts: 0x15171d, sock: 0x15171d, boot: 0x0b0b0d, num: '' },
  wall: { jersey: 0x5b6472, trim: 0xffc400, shorts: 0x3a414d, sock: 0x5b6472, boot: 0x23272e, num: '' },
};
const SKIN = [0xf0c4a0, 0xd9a074, 0xa86f45, 0x7a4b2c, 0xffd9ba], HAIR = [0x2a1c12, 0x0f0c0a, 0x6b4423, 0xb98a45, 0x3a2a1c];

function numberTexture(text, color) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.font = "900 108px 'Bahnschrift','Arial Black',sans-serif"; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = color; x.fillText(text, 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

let material = null;
function figureMaterial() {
  if (material) return material;
  material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 });
  material.onBeforeCompile = s => {                          // heller Rand hebt Figuren vom Rasen ab
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float rim = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
      outgoingLight += rim * vec3(0.30, 0.38, 0.5) * (0.2 + 0.5 * clamp(normal.y, 0.0, 1.0));
      #include <opaque_fragment>`);
  };
  return material;
}

export class Figure {
  constructor(kit, number = '', look = 0) {
    if (!shared) buildShared();
    const geo = new THREE.BufferGeometry(), n = shared.reg.length, col = new Float32Array(n * 3), c = new THREE.Color(), p = shared.pos;
    const skin = SKIN[look % SKIN.length], hair = HAIR[(look * 3 + 1) % HAIR.length];
    for (let v = 0; v < n; v++) {
      const r = shared.reg[v], x = p.getX(v), y = p.getY(v), z = p.getZ(v);
      let h = { skin, hair, lip: 0x9c5a48, eye: 0xffffff, pupil: 0x1a1410, hand: kit.glove ?? skin, arm: kit.sleeve ? kit.jersey : skin, jersey: kit.jersey, shorts: kit.shorts, sock: kit.sock, boot: kit.boot }[r];
      if (r === 'jersey' && ((Math.abs(x) > 0.2 && y < 1.268) || Math.hypot(x, (y - 1.565) * 0.9, z - 0.01) < 0.098 || (Math.abs(z) < 0.03 && Math.abs(x) < 0.21 && y < 1.3))) h = kit.trim;
      if (r === 'sock' && y > 0.39) h = kit.trim;
      if (r === 'shorts' && Math.abs(x) > 0.12 && Math.abs(z) < 0.028) h = kit.jersey;
      if (r === 'boot' && y < 0.018) h = 0x15161a;
      c.set(h); col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
    }
    geo.setAttribute('position', shared.pos); geo.setAttribute('normal', shared.nor); geo.setAttribute('skinIndex', shared.si); geo.setAttribute('skinWeight', shared.sw);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setIndex(shared.idx);
    const bones = BONES.map(() => new THREE.Bone());
    BONES.forEach(([, parent, at], i) => {
      const b = bones[i], q = parent < 0 ? [0, 0, 0] : BONES[parent][2];
      b.position.set(at[0] - q[0], at[1] - q[1], at[2] - q[2]); if (parent >= 0) bones[parent].add(b);
    });
    this.root = new THREE.Group();
    this.mesh = new THREE.SkinnedMesh(geo, figureMaterial());
    this.mesh.add(bones[0]); this.mesh.bind(new THREE.Skeleton(bones));
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.root.add(this.mesh);
    bones[2].scale.setScalar(1.12); bones[2].position.y -= 0.035;   // etwas größerer, tiefer sitzender Kopf
    this.b = Object.fromEntries(Object.entries(BONE).map(([k, i]) => [k, bones[i]]));
    if (number && kit.num) {
      this.numMat = new THREE.MeshStandardMaterial({ map: numberTexture(number, kit.num), transparent: true, roughness: 0.7, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
      this.b.spine.add(new THREE.Mesh(shared.plate, this.numMat));
    }
    this.phase = look * 1.7; this.act = 0; this.actT = 0; this.cur = {}; this.hy = 0;
  }

  dispose() { this.root.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.skeleton.dispose(); if (this.numMat) { this.numMat.map.dispose(); this.numMat.dispose(); } }

  set(name, axis, value, k) {
    const key = name + axis, v = this.cur[key] = (this.cur[key] ?? 0) + (value - (this.cur[key] ?? 0)) * k;
    this.b[name].rotation[axis] = v;
  }

  /** s: { x, z, y, ry, vx, vz, act, dz, goalie, py } · look: Punkt, zu dem der Kopf schaut */
  update(s, dt, look) {
    if (s.act !== this.act) { this.act = s.act; this.actT = 0; }
    this.actT += dt;
    const t = this.actT, now = performance.now() / 1000, speed = Math.hypot(s.vx, s.vz), fwd = s.vx * Math.sin(s.ry) + s.vz * Math.cos(s.ry);
    const run = clamp(speed / 7.5, 0, 1.15), dir = fwd < -0.5 ? -1 : 1;
    this.phase += dt * dir * Math.PI * speed / (0.62 + speed * 0.165);
    const ph = this.phase, A = run * 0.98, breathe = Math.sin(now * 2 + this.phase * 0.01);
    const leg = o => { const f = ph + o, swing = Math.pow(0.5 + 0.5 * Math.cos(f + 0.45), 1.6); return [-A * Math.sin(f) - run * 0.22, run * 0.18 + swing * run * 1.85 + 0.05, -Math.sin(f) * run * 0.25]; };
    const [hL, kL, fL] = leg(0), [hR, kR, fR] = leg(Math.PI);
    const p = { hipY: 0.97 - run * 0.055 + Math.abs(Math.cos(ph)) * run * 0.075 + breathe * 0.003 * (1 - run), hx: 0, hz: 0, hy: Math.sin(ph) * run * -0.12,
      sx: 0.06 + run * 0.24, sy: Math.sin(ph) * run * 0.34, sz: 0, headX: -run * 0.14, headY: 0,
      lUx: hL, lUz: 0.03, lLx: kL, lF: fL, rUx: hR, rUz: -0.03, rLx: kR, rF: fR,
      aLx: Math.sin(ph) * run * 0.95 + breathe * 0.02, aLz: 0.12 + run * 0.08, eL: -0.22 - run * 1.35, aRx: -Math.sin(ph) * run * 0.95 + breathe * 0.02, aRz: -0.12 - run * 0.08, eR: -0.22 - run * 1.35 };
    let rate = 17;
    if (s.goalie) this.keeperPose(s, p, t, now, run); else rate = this.playerPose(s, p, t, now, rate);
    if (look && !p.lock) {
      const a = wrap(Math.atan2(look.x - s.x, look.z - s.z) - s.ry);
      p.headY = clamp(a, -1.1, 1.1) * 0.75 - p.sy; p.headX += clamp(0.35 - (look.y - 1) * 0.12 - Math.hypot(look.x - s.x, look.z - s.z) * 0.03, -0.5, 0.4) * 0.6;
    }
    const k = 1 - Math.exp(-dt * rate), b = this.b;
    this.hy = this.hy ? this.hy + (p.hipY - this.hy) * Math.min(1, k * 1.3) : p.hipY;
    b.hips.position.y = this.hy;
    this.set('hips', 'x', p.hx, k); this.set('hips', 'y', p.hy, k); this.set('hips', 'z', p.hz, k);
    this.set('spine', 'x', p.sx, k); this.set('spine', 'y', p.sy, k); this.set('spine', 'z', p.sz, k);
    this.set('head', 'x', p.headX, k); this.set('head', 'y', p.headY, k * 0.5);
    this.set('legUL', 'x', p.lUx, k); this.set('legUL', 'z', p.lUz, k); this.set('legLL', 'x', p.lLx, k); this.set('footL', 'x', p.lF, k);
    this.set('legUR', 'x', p.rUx, k); this.set('legUR', 'z', p.rUz, k); this.set('legLR', 'x', p.rLx, k); this.set('footR', 'x', p.rF, k);
    this.set('armUL', 'x', p.aLx, k); this.set('armUL', 'z', p.aLz, k); this.set('armLL', 'x', p.eL, k);
    this.set('armUR', 'x', p.aRx, k); this.set('armUR', 'z', p.aRz, k); this.set('armLR', 'x', p.eR, k);
    this.root.position.set(s.x, s.y || 0, s.z); this.root.rotation.y = s.ry;
  }

  playerPose(s, p, t, now, rate) {
    const a = s.act;
    if (a === ACT.SHOOT || a === ACT.PASS) {
      const big = a === ACT.SHOOT ? 1 : 0.55, f = Math.min(1, t / 0.1), back = clamp((t - 0.2) / 0.16, 0, 1);
      Object.assign(p, { rUx: (0.5 - 2.05 * f) * big * (1 - back * 0.6), rLx: (1 - f) * 1.2 * big + 0.12, rF: 0.5, lUx: 0.12, lLx: 0.28, sx: -0.12 * big, sy: -0.4 * big, aLx: -1.15 * big, aLz: 0.55, eL: -0.35, aRx: 0.9 * big, aRz: -0.4, eR: -0.5 });
      return 34;
    }
    if (a === ACT.TACKLE) { Object.assign(p, { hipY: 0.27, hx: -0.95, sx: 0.35, sy: 0.3, headX: 0.5, rUx: -0.62, rLx: 0.06, rF: 0.35, lUx: -0.85, lLx: 1.95, aLx: 0.9, aLz: 0.8, eL: -0.3, aRx: -0.5, aRz: -1.1, eR: -0.4 }); return 24; }
    if (a === ACT.FALL) { const up = clamp((t - 0.55) / 0.35, 0, 1); Object.assign(p, { hipY: 0.2 + up * 0.35, hx: 1.42 - up * 0.8, sx: -0.1, headX: -0.5, lUx: -0.1 - up, rUx: 0.12, lLx: 0.5 + up, rLx: 0.3 + up, aLx: -2.3 + up, aRx: -2.5 + up, aLz: 0.4, aRz: -0.4, eL: -0.6, eR: -0.5, lock: 1 }); return 15; }
    if (a === ACT.TRICK) { p.hz = Math.sin(t * 22) * 0.16; p.lUz += Math.sin(t * 24) * 0.25; p.rUz += Math.sin(t * 24) * 0.25; p.sx += 0.15; p.aLz = 0.7; p.aRz = -0.7; return 24; }
    if (a === ACT.HEADER) { const f = Math.min(1, t / 0.12); Object.assign(p, { hipY: 1.22, sx: -0.35 + f * 0.85, headX: -0.3 + f * 0.7, lUx: -0.3, lLx: 0.9, rUx: 0.2, rLx: 0.7, aLx: -0.6, aRx: -0.6, aLz: 0.8, aRz: -0.8, eL: -1.2, eR: -1.2, lock: 1 }); return 26; }
    if (a === ACT.CHEER) { const j = Math.abs(Math.sin(t * 6)); Object.assign(p, { hipY: 0.94 + j * 0.3, sx: -0.12, headX: -0.25, aLx: -2.85, aRx: -2.85 - j * 0.2, aLz: 0.4, aRz: -0.4, eL: -0.25, eR: -0.25, lUx: -0.15 - j * 0.2, rUx: -0.05, lLx: 0.2 + j * 0.6, rLx: 0.15 + j * 0.7, lock: 1 }); return 15; }
    if (a === ACT.SAD) { Object.assign(p, { sx: 0.32, headX: 0.5, aLx: -0.25, aRx: -0.25, aLz: 0.55, aRz: -0.55, eL: -1.3, eR: -1.3, lock: 1 }); return 6; }
    if (a === WALL) { Object.assign(p, { sx: 0.05, aLx: -0.42, aRx: -0.42, aLz: -0.28, aRz: 0.28, eL: -0.5, eR: -0.5, hipY: 0.96, lUz: 0.03, rUz: -0.03 }); return 12; }
    if (a === ACT.REF_CARD) { Object.assign(p, { aRx: -2.95, aRz: -0.08, eR: -0.08, sx: -0.03 }); return 13; }
    if (a === ACT.REF_WHISTLE) { Object.assign(p, { aRx: -1.35, aRz: 0.25, eR: -2.0 }); return 16; }
    if (a === ACT.REF_WARN) { Object.assign(p, { aRx: -1.4 + Math.sin(now * 10) * 0.22, eR: -0.5, sx: 0.1 }); return 14; }
    if (a === ACT.REF_POINT) { Object.assign(p, { aRx: -1.55, aRz: -0.2, eR: 0 }); return 12; }
    if (a === ACT.REF_POCKET) { Object.assign(p, { aRx: -0.55, aRz: 0.3, eR: -2.05, headX: 0.3 }); return 14; }
    return rate;
  }

  keeperPose(s, p, t, now, run) {
    const side = -s.dz * Math.sin(s.ry) >= 0 ? 1 : -1, a = s.act, ready = { hipY: 0.85, sx: 0.34, aLx: -0.55, aRx: -0.55, aLz: 0.5, aRz: -0.5, eL: -0.95, eR: -0.95 };
    if (a === GK.IDLE) Object.assign(p, ready, { lUx: -0.42, rUx: -0.42, lUz: 0.18, rUz: -0.18, lLx: 0.78, rLx: 0.78, lF: -0.3, rF: -0.3, hipY: 0.85 + Math.sin(now * 5) * 0.012 });
    else if (a === GK.STEP) { const w = Math.sin(now * 13) * 0.3; Object.assign(p, ready, { lUx: -0.45, rUx: -0.45, lUz: 0.2 + w, rUz: -0.2 + w, lLx: 0.8, rLx: 0.8 }); }
    else if (a === GK.DIVE) Object.assign(p, { hipY: 0.4, hz: -side * 1.38, sx: 0.05, sz: -side * 0.15, aLx: -2.85, aRx: -2.85, aLz: 0.12, aRz: -0.12, eL: -0.1, eR: -0.1, lUx: side > 0 ? -0.9 : 0.1, rUx: side > 0 ? 0.1 : -0.9, lLx: side > 0 ? 1.2 : 0.25, rLx: side > 0 ? 0.25 : 1.2, lock: 1 });
    else if (a === GK.JUMP) Object.assign(p, { hipY: 1.0, sx: -0.08, aLx: -3.0, aRx: -3.0, aLz: 0.1, aRz: -0.1, eL: -0.08, eR: -0.08, lUx: -0.35, lLx: 0.8, rUx: 0.1, rLx: 0.5 });
    else if (a === GK.HOLD) Object.assign(p, { sx: 0.12, aLx: -0.72, aRx: -0.72, aLz: -0.12, aRz: 0.12, eL: -0.95, eR: -0.95 });
    else if (a === GK.DOWN) Object.assign(p, { hipY: 0.24, hz: -side * 1.45, aLx: -2.4, aRx: -2.4, eL: -0.5, eR: -0.5, lUx: -0.5, rUx: -0.2, lLx: 0.9, rLx: 0.5, lock: 1 });
    else if (a === GK.GETUP) Object.assign(p, { hipY: 0.55, hz: -side * 0.45, sx: 0.5, lUx: -1.2, lLx: 1.8, rUx: -0.6, rLx: 1.6, aLx: -0.7, aRx: -0.7, eL: -0.4, eR: -0.4 });
    else if (a === GK.CELEBRATE) this.playerPose({ act: ACT.CHEER }, p, t, now, 15);
  }
}
