// Spielerfigur: anatomisches Modell (siehe assets/LIZENZEN.md) mit 17 Gelenken und berechneten Animationen.
import * as THREE from 'three';
import { ACT, GK, wrap, clamp } from '../shared/core.js';

export const WALL = 40, WAIT = 41;   // zusätzliche Posen nur für die Anzeige

/** Dummys der Freistoßmauer. Alle übrigen Trikots stehen in shared/kits.js. */
export const DUMMY = { pat: 1, jersey: 0x59626f, second: 0x434b57, trim: 0xf0b400, shorts: 0x333944, sock: 0x59626f, boot: 0x23272e, accent: 0x8a919c, plain: 1 };

let data = null;
/** Lädt Modelle und Texturen einmalig. Muss vor der ersten Figur abgeschlossen sein. */
export async function loadFigures() {
  if (data) return;
  const url = n => new URL('./assets/' + n, import.meta.url).href, get = async n => { const r = await fetch(url(n)); if (!r.ok) throw new Error('Spielermodell fehlt: ' + n); return r; };
  const [meta, buf] = await Promise.all([get('players.json').then(r => r.json()), get('players.bin').then(r => r.arrayBuffer())]), loader = new THREE.TextureLoader(), cache = {};
  const tex = n => cache[n] ??= loader.loadAsync(url(n)).then(t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; });
  const chars = await Promise.all(meta.chars.map(async c => {
    const raw = (T, k) => new T(buf, c[k][0], c[k][1]), q = raw(Int16Array, 'pos'), u = raw(Int16Array, 'uv'), n = q.length / 3;
    const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), ex = new Float32Array(n * 2);
    for (let i = 0; i < pos.length; i++) pos[i] = q[i] / 8192;
    for (let i = 0; i < n; i++) { uv[i * 2] = u[i * 4] / 8192; uv[i * 2 + 1] = u[i * 4 + 1] / 8192; ex[i * 2] = u[i * 4 + 2] / 8192; ex[i * 2 + 1] = u[i * 4 + 3] / 8192; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(raw(Int8Array, 'nor'), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('ex', new THREE.BufferAttribute(ex, 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(raw(Uint8Array, 'si'), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(raw(Uint8Array, 'sw'), 4, true)); g.setIndex(new THREE.BufferAttribute(raw(Uint16Array, 'idx'), 1));
    c.groups.forEach(([a, b], i) => g.addGroup(a, b, i));
    const low = new THREE.BufferGeometry(); for (const k in g.attributes) low.setAttribute(k, g.attributes[k]);       // leichte Fassung: gleiche Punkte, weniger Dreiecke
    low.setIndex(new THREE.BufferAttribute(raw(Uint16Array, 'idxLow'), 1)); c.groupsLow.forEach(([a, b], i) => low.addGroup(a, b, i));
    const J = c.joints.map(j => new THREE.Vector3(...j)), Q = c.quats.map(k => new THREE.Quaternion(...k)), one = new THREE.Vector3(1, 1, 1);
    // Ruhehaltung ist ein A; durch die Knochendrehung Q bedeutet Winkel 0 trotzdem "Arm hängt gerade nach unten".
    const inv = J.map((j, i) => new THREE.Matrix4().compose(j, Q[i], one).invert()), local = J.map((j, i) => { const p = meta.parent[i]; return p < 0 ? j.clone() : j.clone().sub(J[p]).applyQuaternion(Q[p].clone().invert()); });
    const [skin, hair, brow] = await Promise.all([tex(c.skin), tex(c.hair), tex(c.brow)]), at = b => J[meta.bones.indexOf(b)];
    const mat = o => new THREE.MeshStandardMaterial(o), tint = new THREE.Color(...c.tint);
    return { geo: g, low, inv, local, hip: at('hips').y, thigh: at('legUL').distanceTo(at('legLL')), shin: at('legLL').distanceTo(at('footL')), drop: at('hips').y - at('legUL').y, sole: at('footL').y,
      skin: skinMaterial(skin), hair: mat({ map: hair, color: tint, roughness: 0.62, alphaTest: 0.35, alphaToCoverage: true, side: THREE.DoubleSide }), brow: mat({ map: brow, color: tint, roughness: 0.9, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }) };
  }));
  const eye = await tex('eye.webp');
  data = { bones: meta.bones, parent: meta.parent, chars, eye: new THREE.MeshStandardMaterial({ map: eye, roughness: 0.12 }), none: new THREE.MeshBasicMaterial({ visible: false }) };
}

/** Haut: Licht streut an der Schattengrenze rötlich weiter, sonst wirkt sie wie Plastik. */
function skinMaterial(map) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.56 });
  m.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float edge = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.5);
      outgoingLight += diffuseColor.rgb * vec3(0.16, 0.05, 0.03) * (0.35 + edge);
      #include <opaque_fragment>`);
  };
  return m;
}

/** Trikot, Hose und Stutzen. vKit = Lage am Körper, Bereich + Blickrichtung, Abstand zum Saum (Meter). */
function kitShader(s) {
  Object.assign(s.uniforms, this.userData.u);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 ex; varying vec4 vKit;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvKit = vec4(uv, ex);');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
    varying vec4 vKit; uniform vec3 uJersey, uDark, uTrim, uShorts, uSock, uGlove; uniform sampler2D uNum; uniform float uHasNum, uPat;
    float printed(vec2 p) { return all(greaterThan(p, vec2(0.0))) && all(lessThan(p, vec2(1.0))) ? texture2D(uNum, p).a * uHasNum : 0.0; }
    float cloth(vec2 p) { return sin(p.x * 46.0 + 2.2 * sin(p.y * 31.0)) * sin(p.y * 38.0 + 1.7 * sin(p.x * 27.0)) * 0.0011; }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
    float region = floor(vKit.z + 0.5), face = (vKit.z - region) / 0.4, x = vKit.x, y = vKit.y, d = vKit.w, ink = 0.0; vec3 col;
    if (region < 0.5) {
      float m = 0.0, blank = face < 0.0 && abs(x) < 0.16 && y < 1.47 ? 0.0 : 1.0;      // Rückennummer steht immer auf einfarbigem Feld
      if (uPat < 0.5) m = 0.32 * smoothstep(0.35, 0.65, abs(fract(x * 11.0) - 0.5) * 2.0);
      else if (uPat < 1.5) m = 0.0;
      else if (uPat < 2.5) m = blank * smoothstep(0.46, 0.54, abs(fract(y * 7.5) - 0.5) * 2.0);
      else if (uPat < 3.5) m = blank * smoothstep(-0.002, 0.002, x);
      else if (uPat < 4.5) m = blank * step(abs(x), 0.21) * smoothstep(0.052, 0.048, abs(y - 1.24 - x * 1.15));
      else if (uPat < 5.5) m = blank * smoothstep(0.46, 0.54, abs(fract(x * 7.4 + 0.5) - 0.5) * 2.0);
      else m = smoothstep(1.5, 0.98, y);
      col = mix(uJersey, uDark, m);
      if ((uPat < 1.5 || uPat > 5.5) && abs(x) < 0.225 && y < 1.34) col = mix(uDark, col, smoothstep(0.2, 0.26, abs(face)));
      col = mix(uTrim, col, smoothstep(0.013, 0.015, d));
      ink = face < 0.0 ? printed(vec2(0.5 - x / 0.25, (y - 1.3) / 0.27 + 0.5)) : printed(vec2(0.5 + x / 0.095, (y - 1.27) / 0.1 + 0.5));
      if (uPat > 3.5 && uPat < 4.5 && face > 0.0) ink = 0.0;                          // die Schärpe ersetzt die Brustnummer
      col = mix(col, uTrim, ink);
      if (face > 0.0) {                                       // Wappen: Schild mit Rand und Balken
        vec2 q = vec2(x - 0.085, y - 1.375); float shield = max(abs(q.x) - 0.021 * sqrt(clamp((q.y + 0.03) / 0.034, 0.0, 1.0)), abs(q.y) - 0.028);
        float a = uHasNum * smoothstep(0.0008, -0.0008, shield); vec3 crest = mix(uDark, uTrim, step(-0.0035, shield)); crest = mix(crest, vec3(0.95, 0.72, 0.2), step(abs(q.y - 0.004 - q.x * 0.5), 0.0045) * step(shield, -0.005)); col = mix(col, crest, a);
      }
    } else if (region < 1.5) { col = mix(uTrim, uShorts, smoothstep(0.009, 0.011, d)); if (abs(x) > 0.12) col = mix(uJersey, col, smoothstep(0.1, 0.13, abs(face))); }
    else if (region < 2.5) col = mix(uSock, uTrim, max(step(d, 0.012), step(0.026, d) * step(d, 0.04)));
    else col = mix(uGlove, uDark, step(d, 0.035));
    diffuseColor.rgb = col;`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    if (vKit.z < 1.5) { vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), r1 = cross(dy, normal), r2 = cross(normal, dx); float h = cloth(vKit.xy), det = dot(dx, r1);
      normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)); }`)
    .replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * 0.22 * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
      #include <opaque_fragment>`);
}

function bootShader(s) {
  Object.assign(s.uniforms, this.userData.u);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 ex; varying vec4 vPart;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvPart = vec4(uv, ex);');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vPart; uniform vec3 uBoot, uAccent;')
    .replace('#include <color_fragment>', '#include <color_fragment>\nvec4 q = smoothstep(0.35, 0.65, vPart); diffuseColor.rgb = mix(mix(mix(uBoot, uAccent, q.y), uAccent * 0.6, q.z), vec3(0.92), q.w * 0.8); diffuseColor.rgb = mix(diffuseColor.rgb, uAccent * 0.8, q.x);');
}

function numberTexture(text, color) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'); x.font = "700 236px 'Bahnschrift Condensed','Bahnschrift','Arial Narrow',sans-serif"; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = color; x.fillText(text, 128, 212, 240);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}

export class Figure {
  constructor(kit, number = '', look = 0) {
    const c = this.char = data.chars[look % data.chars.length], col = h => ({ value: new THREE.Color(h) });
    this.num = numberTexture(kit.plain ? '' : number, '#fff');
    const u = { uJersey: col(kit.jersey), uDark: col(kit.second), uTrim: col(kit.trim), uShorts: col(kit.shorts), uSock: col(kit.sock), uGlove: col(kit.glove ?? 0xffffff), uNum: { value: this.num }, uHasNum: { value: kit.plain ? 0 : 1 }, uPat: { value: kit.pat } };
    const cloth = this.cloth = new THREE.MeshStandardMaterial({ roughness: 0.82, side: THREE.DoubleSide }); cloth.userData.u = u; cloth.onBeforeCompile = kitShader; cloth.defines = { USE_UV: '' };
    const boot = this.boot = new THREE.MeshStandardMaterial({ roughness: 0.36 }); boot.userData.u = { uBoot: col(kit.boot), uAccent: col(kit.accent) }; boot.onBeforeCompile = bootShader; boot.defines = { USE_UV: '' };
    const bones = data.bones.map(() => new THREE.Bone());
    bones.forEach((b, i) => { b.position.copy(c.local[i]); if (data.parent[i] >= 0) bones[data.parent[i]].add(b); });
    this.root = new THREE.Group();
    this.mesh = new THREE.SkinnedMesh(c.geo, [c.skin, cloth, boot, data.eye, c.brow, c.hair, kit.glove ? cloth : data.none, kit.glove ? cloth : data.none]);
    this.mesh.add(bones[0]); this.mesh.bind(new THREE.Skeleton(bones, c.inv), new THREE.Matrix4());
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.root.add(this.mesh); this.b = Object.fromEntries(data.bones.map((k, i) => [k, bones[i]]));
    this.phase = look * 1.7; this.act = 0; this.actT = 0; this.cur = {}; this.hy = 0; this.lean = 0; this.bank = 0; this.vf = 0; this.ry = null; this.variant = look;
  }

  /** Leichte Fassung für schwache PCs und weit entfernte Figuren. */
  detail(full) { this.mesh.geometry = full ? this.char.geo : this.char.low; }

  dispose() { this.root.removeFromParent(); this.mesh.skeleton.dispose(); this.cloth.dispose(); this.boot.dispose(); this.num.dispose(); }

  set(name, axis, value, k) {
    const key = name + axis, v = this.cur[key] = (this.cur[key] ?? 0) + (value - (this.cur[key] ?? 0)) * k;
    this.b[name].rotation[axis] = v; return v;
  }

  /** Höhe der Hüfte, bei der dieses Bein den Boden gerade berührt. */
  reach(hip, knee, foot) { const c = this.char, a = -hip, b = a - knee; return c.drop + c.thigh * Math.cos(a) + c.shin * Math.cos(b) + c.sole + Math.max(0, Math.sin(foot - b)) * 0.13 - Math.min(0, Math.sin(foot - b)) * 0.05; }

  /** s: { x, z, y, ry, vx, vz, act, dz, goalie, py } · look: Punkt, zu dem der Kopf schaut */
  update(s, dt, look) {
    if (s.act !== this.act) { this.act = s.act; this.actT = 0; }
    this.actT += dt;
    const t = this.actT, now = performance.now() / 1000, speed = Math.hypot(s.vx, s.vz), fwd = s.vx * Math.sin(s.ry) + s.vz * Math.cos(s.ry);
    const run = clamp(speed / 7.5, 0, 1.12), dir = fwd < -0.5 ? -1 : 1, soft = 1 - Math.exp(-dt * 7);
    // Körper neigt sich beim Antritt nach vorn, beim Bremsen zurück und in Kurven zur Seite
    const acc = clamp((fwd - this.vf) / Math.max(dt, 0.004), -25, 25), turn = this.ry === null ? 0 : clamp(wrap(s.ry - this.ry) / Math.max(dt, 0.004), -8, 8); this.vf = fwd; this.ry = s.ry;
    this.lean += (acc * 0.012 - this.lean) * soft; this.bank += (turn * run * 0.055 - this.bank) * soft;
    this.phase += dt * dir * Math.PI * speed / (0.66 + speed * 0.172);
    const ph = this.phase, breathe = Math.sin(now * 2 + this.variant), shift = Math.sin(now * 0.55 + this.variant * 2) * (1 - Math.min(1, run * 4));
    // Schrittzyklus: Oberschenkel schwingt, Knie beugt sich in der Schwungphase stark und beim Auftreten leicht
    const leg = o => {
      const f = ph + o, sw = Math.max(0, Math.cos(f + 0.35)), load = Math.max(0, Math.cos(f + Math.PI + 0.3));
      return [-run * (0.24 + 0.82 * Math.sin(f)) - 0.03, 0.07 + run * (0.2 + 1.75 * sw ** 1.5 + 0.28 * load * load), run * (0.12 + 0.62 * Math.max(0, -Math.sin(f)) - 0.12 * Math.max(0, Math.sin(f)))];
    };
    const [hL, kL, fL] = leg(0), [hR, kR, fR] = leg(Math.PI), sn = Math.sin(ph), flat = 1 - Math.min(1, run * 3);
    const p = { hipY: null, hx: 0.02 + run * 0.07, hz: shift * 0.035 - this.bank, hy: -sn * run * 0.16, sx: 0.03 + run * 0.13 + this.lean, sy: sn * run * 0.42, sz: -shift * 0.05 + this.bank * 0.35, headX: -run * 0.12 - this.lean * 0.6, headY: 0,
      lUx: hL, lUz: 0.05 + flat * 0.03 - shift * 0.03, lLx: kL, lF: fL, rUx: hR, rUz: -0.05 - flat * 0.03 - shift * 0.03, rLx: kR, rF: fR,
      aLx: sn * run * 0.92 + breathe * 0.02 + 0.03, aLz: 0.17 + run * 0.1, eL: -0.24 - run * 1.25 + sn * run * 0.25, aRx: -sn * run * 0.92 + breathe * 0.02 + 0.03, aRz: -0.17 - run * 0.1, eR: -0.24 - run * 1.25 - sn * run * 0.25 };
    let rate = 20;
    if (s.goalie) this.keeperPose(s, p, t, now, run); else rate = this.playerPose(s, p, t, now, rate);
    if (look && !p.lock) {
      const a = wrap(Math.atan2(look.x - s.x, look.z - s.z) - s.ry);
      p.headY = clamp(a, -1.2, 1.2) * 0.78 - p.sy - p.hy; p.headX += clamp(0.35 - (look.y - 1) * 0.12 - Math.hypot(look.x - s.x, look.z - s.z) * 0.03, -0.5, 0.4) * 0.7;
    }
    const k = 1 - Math.exp(-dt * rate), b = this.b;
    this.set('hips', 'x', p.hx, k); this.set('hips', 'y', p.hy, k); this.set('hips', 'z', p.hz, k);
    for (const n of ['spine', 'chest']) { this.set(n, 'x', p.sx * 0.5 + (n === 'chest' ? breathe * 0.006 : 0), k); this.set(n, 'y', p.sy * 0.5, k); this.set(n, 'z', p.sz * 0.5, k); }
    this.set('neck', 'x', p.headX * 0.4, k); this.set('neck', 'y', p.headY * 0.4, k * 0.5); this.set('head', 'x', p.headX * 0.6, k); this.set('head', 'y', p.headY * 0.6, k * 0.5);
    const free = p.hipY === null ? 1 : 0, hx = this.cur.hipsx, lu = this.set('legUL', 'x', p.lUx - p.hx * free, k) + hx, ll = this.set('legLL', 'x', p.lLx, k), lf = this.set('footL', 'x', p.lF + (p.hipY === null ? flat * -(p.lUx + p.lLx) : 0), k); this.set('legUL', 'z', p.lUz - p.hz * free, k);
    const ru = this.set('legUR', 'x', p.rUx - p.hx * free, k) + hx, rl = this.set('legLR', 'x', p.rLx, k), rf = this.set('footR', 'x', p.rF + (p.hipY === null ? flat * -(p.rUx + p.rLx) : 0), k); this.set('legUR', 'z', p.rUz - p.hz * free, k);
    this.set('armUL', 'x', p.aLx, k); this.set('armUL', 'z', p.aLz, k); this.set('armLL', 'x', p.eL, k); this.set('handL', 'x', p.wL ?? -0.05, k);
    this.set('armUR', 'x', p.aRx, k); this.set('armUR', 'z', p.aRz, k); this.set('armLR', 'x', p.eR, k); this.set('handR', 'x', p.wR ?? -0.05, k);
    // Füße stehen auf dem Rasen: Hüfthöhe folgt aus der Beinstellung, nur Sprung- und Bodenposen geben sie vor
    const stand = Math.max(this.reach(lu, ll, lf), this.reach(ru, rl, rf)) + run * run * 0.035 * Math.max(0, Math.cos(ph * 2 + 0.5)), goal = p.hipY === null ? stand : p.hipY + this.char.hip - 0.97;
    this.hy = !this.hy ? goal : this.hy + (goal - this.hy) * (p.hipY === null ? Math.min(1, dt * 30) : Math.min(1, k * 1.3)); b.hips.position.y = this.hy;
    this.root.position.set(s.x, s.y || 0, s.z); this.root.rotation.y = s.ry;
  }

  playerPose(s, p, t, now, rate) {
    const a = s.act;
    if (a === ACT.SHOOT || a === ACT.PASS) {
      const big = a === ACT.SHOOT ? 1 : 0.55, f = Math.min(1, t / 0.1), back = clamp((t - 0.2) / 0.16, 0, 1);
      Object.assign(p, { rUx: (0.5 - 2.05 * f) * big * (1 - back * 0.6), rLx: (1 - f) * 1.2 * big + 0.12, rF: 0.5, lUx: 0.12, lLx: 0.28, sx: -0.12 * big, sy: -0.4 * big, aLx: -1.15 * big, aLz: 0.55, eL: -0.35, aRx: 0.9 * big, aRz: -0.4, eR: -0.5 });
      return 34;
    }
    if (a === ACT.TACKLE) { Object.assign(p, { hipY: 0.27, hx: -0.95, sx: 0.35, sy: 0.3, headX: 0.5, rUx: -0.62, rLx: 0.06, rF: 0.35, lUx: -0.8, lUz: 0.35, lLx: 2.45, aLx: 0.9, aLz: 0.8, eL: -0.3, aRx: -0.5, aRz: -1.1, eR: -0.4 }); return 24; }
    if (a === ACT.FALL) { const up = clamp((t - 0.55) / 0.35, 0, 1); Object.assign(p, { hipY: 0.2 + up * 0.35, hx: 1.42 - up * 0.8, sx: -0.1, headX: -0.5, lUx: -0.1 - up, rUx: 0.12, lLx: 0.5 + up, rLx: 0.3 + up, aLx: -2.3 + up, aRx: -2.5 + up, aLz: 0.4, aRz: -0.4, eL: -0.6, eR: -0.5, lock: 1 }); return 15; }
    if (a === ACT.TRICK) { p.hz = Math.sin(t * 22) * 0.16; p.lUz += Math.sin(t * 24) * 0.25; p.rUz += Math.sin(t * 24) * 0.25; p.sx += 0.15; p.aLz = 0.7; p.aRz = -0.7; return 24; }
    if (a === ACT.HEADER) { const f = Math.min(1, t / 0.12); Object.assign(p, { hipY: 1.22, sx: -0.35 + f * 0.85, headX: -0.3 + f * 0.7, lUx: -0.3, lLx: 0.9, rUx: 0.2, rLx: 0.7, aLx: -0.6, aRx: -0.6, aLz: 0.8, aRz: -0.8, eL: -1.2, eR: -1.2, lock: 1 }); return 26; }
    if (a === ACT.CHEER) {                                    // vier Jubelarten, je Figur verschieden
      const j = Math.abs(Math.sin(t * 5.2)), kind = this.variant % 4;
      if (kind === 0) Object.assign(p, { hipY: 0.95 + j * 0.3, sx: -0.12, headX: -0.25, aLx: -2.75, aRx: -2.75 - j * 0.25, aLz: 0.35, aRz: -0.35, eL: -0.3, eR: -0.3, lUx: -0.15 - j * 0.2, rUx: -0.05, lLx: 0.2 + j * 0.6, rLx: 0.15 + j * 0.7 });
      else if (kind === 1) { const w = Math.sin(t * 7); Object.assign(p, { sx: 0.12, sz: w * 0.16, aLx: -0.1, aRx: -0.1, aLz: 1.5 + w * 0.22, aRz: -1.5 + w * 0.22, eL: -0.1, eR: -0.1, lUx: -0.25 - Math.max(0, w) * 0.7, lLx: 0.35 + Math.max(0, w) * 1.1, rUx: -0.25 - Math.max(0, -w) * 0.7, rLx: 0.35 + Math.max(0, -w) * 1.1 }); }
      else if (kind === 2) { const f = Math.max(0, Math.sin(t * 6)); Object.assign(p, { sx: 0.08 + f * 0.12, aRx: -1.9 + f * 1.1, aRz: -0.45, eR: -1.9 + f * 0.5, aLx: -0.5, aLz: 0.4, eL: -1.6, lUx: -0.32, lLx: 0.4, rUx: 0.05, rLx: 0.25 + f * 0.1, headX: -0.1 }); }
      else Object.assign(p, { sx: -0.2, headX: -0.45, aLx: -2.95, aRx: -2.95, aLz: 0.16, aRz: -0.16, eL: -0.08, eR: -0.08, lUx: -0.06, rUx: 0.02, wL: -0.2, wR: -0.2 });
      p.lock = 1; return 13;
    }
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
