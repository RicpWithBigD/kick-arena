// Spielerfigur: anatomisches Modell (siehe assets/LIZENZEN.md) mit 17 Gelenken und berechneten Animationen.
import * as THREE from 'three';
import { ACT, GK, wrap, clamp } from '../shared/core.js';

/** Erhöhen, wenn sich Modelle oder Texturen ändern: Browser behalten sie sonst bis zu einer Stunde und mischen alt mit neu. */
export const ASSET_V = 2;
export const WALL = 40, WAIT = 41;   // zusätzliche Posen nur für die Anzeige

/** Dummys der Freistoßmauer. Alle übrigen Trikots stehen in shared/kits.js. */
export const DUMMY = { pat: 1, jersey: 0x59626f, second: 0x434b57, trim: 0xf0b400, shorts: 0x333944, sock: 0x59626f, boot: 0x23272e, accent: 0x8a919c, plain: 1 };

let data = null;
/** Lädt Modelle und Texturen einmalig. Muss vor der ersten Figur abgeschlossen sein. */
export async function loadFigures() {
  if (data) return;
  const url = n => new URL(`./assets/${n}?v=${ASSET_V}`, import.meta.url).href, get = async n => { const r = await fetch(url(n)); if (!r.ok) throw new Error('Spielermodell fehlt: ' + n); return r; };
  const [meta, buf] = await Promise.all([get('players.json').then(r => r.json()), get('players.bin').then(r => r.arrayBuffer())]), loader = new THREE.TextureLoader(), cache = {};
  const tex = n => cache[n] ??= loader.loadAsync(url(n)).then(t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; });
  const chars = await Promise.all(meta.chars.map(async c => {
    const raw = (T, k) => new T(buf, c[k][0], c[k][1]), q = raw(Int16Array, 'pos'), u = raw(Int16Array, 'uv'), n = q.length / 3;
    const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), ex = new Float32Array(n * 2);
    for (let i = 0; i < pos.length; i++) pos[i] = q[i] / 8192;
    for (let i = 0; i < n; i++) { uv[i * 2] = u[i * 4] / 8192; uv[i * 2 + 1] = u[i * 4 + 1] / 8192; ex[i * 2] = u[i * 4 + 2] / 8192; ex[i * 2 + 1] = u[i * 4 + 3] / 8192; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(raw(Int8Array, 'nor'), 4, true)); g.setAttribute('ao', new THREE.BufferAttribute(raw(Int8Array, 'nor').filter((_, i) => i % 4 === 3), 1, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('ex', new THREE.BufferAttribute(ex, 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(raw(Uint8Array, 'si'), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(raw(Uint8Array, 'sw'), 4, true)); g.setIndex(new THREE.BufferAttribute(raw(Uint16Array, 'idx'), 1));
    c.groups.forEach(([a, b], i) => g.addGroup(a, b, i)); relax(g, c, meta.bones);
    const low = new THREE.BufferGeometry(); for (const k in g.attributes) low.setAttribute(k, g.attributes[k]);       // leichte Fassung: gleiche Punkte, weniger Dreiecke
    low.setIndex(new THREE.BufferAttribute(raw(Uint16Array, 'idxLow'), 1)); c.groupsLow.forEach(([a, b], i) => low.addGroup(a, b, i));
    const J = c.joints.map(j => new THREE.Vector3(...j)), Q = c.quats.map(k => new THREE.Quaternion(...k)), one = new THREE.Vector3(1, 1, 1);
    // Ruhehaltung ist ein A; durch die Knochendrehung Q bedeutet Winkel 0 trotzdem "Arm hängt gerade nach unten".
    const inv = J.map((j, i) => new THREE.Matrix4().compose(j, Q[i], one).invert()), local = J.map((j, i) => { const p = meta.parent[i]; return p < 0 ? j.clone() : j.clone().sub(J[p]).applyQuaternion(Q[p].clone().invert()); });
    const [skin, hair, brow] = await Promise.all([tex(c.skin), tex(c.hair), tex(c.brow)]), at = b => J[meta.bones.indexOf(b)];
    const mat = o => { const m = new THREE.MeshStandardMaterial(o); m.onBeforeCompile = shade; return m; }, tint = new THREE.Color(...c.tint);
    return { geo: g, low, inv, local, hip: at('hips').y, thigh: at('legUL').distanceTo(at('legLL')), shin: at('legLL').distanceTo(at('footL')), drop: at('hips').y - at('legUL').y, sole: at('footL').y,
      skin: skinMaterial(skin), hair: Object.assign(new THREE.MeshStandardMaterial({ map: hair, color: tint, roughness: 0.84, envMapIntensity: 0.3, alphaTest: 0.35, alphaToCoverage: true, side: THREE.DoubleSide }), { onBeforeCompile: hairShader }), brow: mat({ map: brow, color: tint, roughness: 0.9, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }) };
  }));
  const eye = await tex('eye.webp');
  data = { bones: meta.bones, parent: meta.parent, chars, eye: new THREE.MeshStandardMaterial({ map: eye, roughness: 0.12 }), none: new THREE.MeshBasicMaterial({ visible: false }) };
}

/** Hände lockern: Das Modell spreizt die Finger. Hinter den Knöcheln werden sie zur Handfläche gerollt und zusammengeführt. */
function relax(g, c, bones) {
  const P = g.attributes.position, N = g.attributes.normal, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, v = new THREE.Vector3(), n = new THREE.Vector3();
  for (const S of 'LR') {
    const b = bones.indexOf('hand' + S), j = new THREE.Vector3(...c.joints[b]), q = new THREE.Quaternion(...c.quats[b]), back = q.clone().invert(), at = [];
    for (let i = 0; i < P.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === b) w += sw.getComponent(i, k); if (w > 0.6) { v.fromBufferAttribute(P, i).sub(j).applyQuaternion(back); if (v.y < -0.03) at.push([i, v.x, v.y, v.z]); } }
    const tip = -Math.min(...at.map(a => a[2])), k0 = tip * 0.52, mean = (f, a) => { const l = at.filter(f); return l.reduce((s, p) => s + p[a], 0) / l.length; }, palm = p => -p[2] > 0.03 && -p[2] < k0, mx = mean(palm, 1), mz = mean(palm, 3);
    let xx = 0, zz = 0, xz = 0; for (const p of at) if (palm(p)) { const x = p[1] - mx, z = p[3] - mz; xx += x * x; zz += z * z; xz += x * z; }
    const wide = 0.5 * Math.atan2(2 * xz, xx - zz), ax = Math.cos(wide), az = Math.sin(wide); let nx = -az, nz = ax;      // quer über die Hand, nx/nz senkrecht zur Handfläche
    const far = p => -p[2] > tip * 0.88, off = (mean(far, 1) - mx) * nx + (mean(far, 3) - mz) * nz; if (off < 0) { nx = -nx; nz = -nz; }      // die Fingerspitzen zeigen schon leicht zur Handfläche
    const len = tip - k0, bend = 0.95 / len;
    for (const [i, x, y, z] of at) {
      const s = -y - k0; if (s <= 0) continue; const f = s / len, a = bend * s, u = ((x - mx) * ax + (z - mz) * az) * (1 - 0.26 * Math.min(1, f)), h = (x - mx) * nx + (z - mz) * nz, r = (1 - Math.cos(a)) / bend + h * Math.cos(a), d = k0 + Math.sin(a) / bend - h * Math.sin(a);
      v.set(mx + u * ax + r * nx, -d, mz + u * az + r * nz).applyQuaternion(q).add(j); P.setXYZ(i, v.x, v.y, v.z);
      n.set(N.getX(i), N.getY(i), N.getZ(i)).applyQuaternion(back); const nh = n.x * nx + n.z * nz, nu = n.x * ax + n.z * az, nd = -n.y, h2 = nh * Math.cos(a) + nd * Math.sin(a), d2 = nd * Math.cos(a) - nh * Math.sin(a); n.set(nu * ax + h2 * nx, -d2, nu * az + h2 * nz).applyQuaternion(q).normalize(); N.setXYZ(i, n.x, n.y, n.z);
    }
  }
}

/** Vorberechnete Verschattung (tools/bake_ao.py): wirkt voll auf Umgebungslicht, halb auf direktes Licht. */
function shade(s) {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float ao; varying float vAo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAo = ao;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAo;')
    .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vAo; reflectedLight.indirectSpecular *= vAo * vAo; reflectedLight.directDiffuse *= 0.45 + 0.55 * smoothstep(0.1, 0.85, vAo); reflectedLight.directSpecular *= vAo;')
    .replace('#include <opaque_fragment>', `float away = smoothstep(7.0, 24.0, length(vViewPosition)), brim = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.2);
      outgoingLight += diffuseColor.rgb * away * (0.10 + 0.34 * brim) + vec3(0.62, 0.72, 0.9) * brim * (0.012 + 0.045 * away) * vAo * smoothstep(0.0, 0.16, dot(diffuseColor.rgb, vec3(0.33)));      // aus Spielentfernung heben sich die Figuren so vom Rasen ab
      #include <opaque_fragment>`);
}

/** Haare: Strähnen vom Scheitel abwärts, am Umriss fransen sie aus, statt wie ein Helm abzuschließen. */
function hairShader(s) {
  shade(s);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vRest;
    float hh(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 19.19); return fract(p.x * p.y); }
    float hn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }`)
    .replace('#include <map_fragment>', `#include <map_fragment>
    float around = atan(vRest.x, vRest.z - 0.02), wave = hn(vec2(around * 5.0, vRest.y * 26.0)) * 0.9; vec2 sp = vec2(around * 34.0 + wave * 5.0, vRest.y * 30.0);
    float strand = hn(sp) * 0.6 + hn(sp * vec2(3.1, 1.3)) * 0.4, lock = hn(vec2(around * 9.0 + wave * 2.0, vRest.y * 11.0));
    diffuseColor.rgb = diffuseColor.rgb * (0.62 + 0.75 * strand) * (0.8 + 0.4 * lock) + vec3(0.012, 0.009, 0.007) * strand;`)
    .replace('#include <alphatest_fragment>', `float graze = abs(dot(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), normalize(vViewPosition))); diffuseColor.a *= mix(1.0, step(0.42, strand), smoothstep(0.42, 0.12, graze) * smoothstep(9.0, 4.0, length(vViewPosition)));
    #include <alphatest_fragment>`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    { vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), r1 = cross(dy, normal), r2 = cross(normal, dx); float h = (strand + lock * 1.4) * 0.0034, det = dot(dx, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)); }`);
}

/** Haut: Licht streut an der Schattengrenze rötlich weiter, sonst wirkt sie wie Plastik. */
function skinMaterial(map) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.5 });
  m.onBeforeCompile = s => {
    shade(s);
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float edge = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.5);
      outgoingLight += diffuseColor.rgb * vec3(0.13, 0.04, 0.022) * (0.35 + edge) * vAo;
      #include <opaque_fragment>`);
  };
  return m;
}

/** Trikot, Hose und Stutzen. vKit = Lage am Körper, Bereich + Blickrichtung, Abstand zum Saum (Meter). */
function kitShader(s) {
  Object.assign(s.uniforms, this.userData.u); shade(s);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 ex; varying vec4 vKit; uniform vec2 uMove;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvKit = vec4(uv, ex);')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      if (ex.x < 1.5) { float loose = exp(-ex.y * 9.0) * uMove.y; transformed += normal * loose * (0.010 + 0.011 * sin(uMove.x * 2.0 + position.y * 14.0 + position.x * 9.0)); transformed.z -= loose * 0.012; }      // Saum flattert beim Laufen`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
    varying vec4 vKit; uniform vec3 uJersey, uDark, uTrim, uShorts, uSock, uGlove, uBoot; uniform sampler2D uNum; uniform float uHasNum, uPat; uniform vec2 uMove;
    float printed(vec2 p) { return all(greaterThan(p, vec2(0.0))) && all(lessThan(p, vec2(1.0))) ? texture2D(uNum, p).a * uHasNum : 0.0; }
    float ch(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 19.19); return fract(p.x * p.y); }
    float cn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(ch(i), ch(i + vec2(1,0)), f.x), mix(ch(i + vec2(0,1)), ch(i + vec2(1,1)), f.x), f.y); }
    float fold(vec2 p) { float n = abs(cn(p) * 2.0 - 1.0); return 1.0 - sqrt(n * n + 0.012); }                       // schmale Grate, breite Täler wie bei Stoff
    float cloth(vec2 p, float reg, float fc) {                                                      // Faltenhöhe in Metern
      p.x += fc > 0.0 ? 0.0 : 3.7; float side = abs(fc > 0.0 ? p.x : p.x - 3.7), sway = sin(uMove.x) * uMove.y * 0.25, h;
      if (reg < 0.5) {
        vec2 arm = vec2(side - 0.165, p.y - 1.33); float r = length(arm), a = atan(arm.y, -arm.x);
        h = cn(vec2(a * 3.4 + sway, r * 4.0)) * smoothstep(0.02, 0.09, r) * exp(-r * 8.0) * 1.5;                              // Zugfalten aus der Achsel
        h += fold(vec2(p.x * 7.0 + p.y * 4.5 + sway, p.y * 3.1 - p.x * 1.4)) * 0.62 * smoothstep(1.52, 1.22, p.y);
        h += fold(vec2(p.x * 5.0 - sway, p.y * 19.0 + p.x * 5.0)) * 0.5 * smoothstep(1.2, 1.02, p.y);      // Stauchfalten am Bund
        h += cn(p * 31.0) * 0.10;
      } else h = fold(vec2(p.x * 11.0 + p.y * 3.0 + sway, p.y * 3.6)) * 0.9 + fold(vec2(p.x * 6.0 - p.y * 7.0, p.y * 8.0)) * 0.4;
      return h * 0.0175;
    }`)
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
      float tone = abs(fract((x * 0.9 + y) * 9.0) - 0.5) * abs(fract((y - x * 0.9) * 9.0) - 0.5) * 4.0; col *= 0.965 + 0.07 * smoothstep(0.25, 0.75, tone);      // dezentes eingewebtes Rautenmuster
      float yoke = abs(y - 1.475 + abs(x) * 0.62 - 0.012 * face); col *= 1.0 - 0.3 * smoothstep(0.0032, 0.0008, abs(yoke - 0.004)) * step(0.075, abs(x)) * step(abs(x), 0.2);      // Schulternaht
      col = mix(uTrim, col, smoothstep(0.013, 0.015, d));
      ink = face < 0.0 ? printed(vec2(0.5 - x / 0.25, (y - 1.3) / 0.27 + 0.5)) : printed(vec2(0.5 + x / 0.095, (y - 1.27) / 0.1 + 0.5));
      if (uPat > 3.5 && uPat < 4.5 && face > 0.0) ink = 0.0;                          // die Schärpe ersetzt die Brustnummer
      col = mix(col, uTrim, ink);
      if (face > 0.0) {                                       // Wappen: Schild mit Rand und Balken
        vec2 q = vec2(x - 0.085, y - 1.375); float shield = max(abs(q.x) - 0.021 * sqrt(clamp((q.y + 0.03) / 0.034, 0.0, 1.0)), abs(q.y) - 0.028);
        float a = uHasNum * smoothstep(0.0008, -0.0008, shield); vec3 crest = mix(uDark, uTrim, step(-0.0035, shield)); crest = mix(crest, vec3(0.95, 0.72, 0.2), step(abs(q.y - 0.004 - q.x * 0.5), 0.0045) * step(shield, -0.005)); col = mix(col, crest, a);
      }
    } else if (region < 1.5) { col = mix(uTrim, uShorts, smoothstep(0.009, 0.011, d)); if (abs(x) > 0.12) col = mix(uJersey, col, smoothstep(0.1, 0.13, abs(face))); }
    else if (region < 2.5) { col = mix(uSock, uTrim, max(step(d, 0.012), step(0.026, d) * step(d, 0.04))); float w = length(fwidth(vKit.xy)); col *= 1.0 - 0.16 * smoothstep(0.004, 0.0015, w) * (0.5 + 0.5 * sin(x * 1150.0)); col = mix(uBoot, col, smoothstep(0.093, 0.097, y)); }      // Rippstrick
    else col = mix(uGlove, uDark, step(d, 0.035));
    float wr = 0.0; if (region < 1.5) {
      wr = cloth(vKit.xy, region, face); col *= 0.86 + 0.21 * smoothstep(0.002, 0.016, wr);                    // in den Tälern sammelt sich Schatten
      float w = length(fwidth(vKit.xy)), knit = smoothstep(0.0022, 0.0008, w); vec2 k = vKit.xy * vec2(1500.0, 1150.0); col *= 1.0 - 0.13 * knit * (0.5 - 0.5 * sin(k.x) * sin(k.y + 1.57 * step(0.0, sin(k.x * 0.5))));
      col *= 1.0 - 0.18 * smoothstep(0.0035, 0.0, abs(d - 0.02)) * step(region, 0.5) * step(y, 1.2);                          // Saumnaht
    }
    diffuseColor.rgb = col;`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    if (vKit.z < 1.5) { vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), r1 = cross(dy, normal), r2 = cross(normal, dx); float h = wr, det = dot(dx, r1);
      normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)); }`)
    .replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * vAo * 0.16 * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
      #include <opaque_fragment>`);
}

function bootShader(s) {
  Object.assign(s.uniforms, this.userData.u); shade(s);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 ex; varying vec4 vPart; varying vec3 vRest;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvPart = vec4(uv, ex); vRest = position;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vPart; varying vec3 vRest; uniform vec3 uBoot, uAccent;')
    .replace('#include <color_fragment>', '#include <color_fragment>\nvec4 q = smoothstep(0.35, 0.65, vPart); float heel = smoothstep(0.012, -0.03, vRest.z + (vRest.y - 0.05) * 0.5), grip = 0.5 + 0.5 * sin(vRest.z * 420.0 + vRest.y * 260.0); vec3 skinB = mix(uBoot * (0.93 + 0.1 * smoothstep(0.3, 0.7, grip) * smoothstep(0.03, 0.08, vRest.z)), uAccent * 0.85, heel * 0.9); diffuseColor.rgb = mix(mix(mix(skinB, uAccent, q.y), uAccent * 0.6, q.z), vec3(0.92), q.w * 0.8); diffuseColor.rgb = mix(diffuseColor.rgb, uAccent * 0.8, q.x);');
}

function numberTexture(text, color) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'); x.font = "700 236px 'Bahnschrift Condensed','Bahnschrift','Arial Narrow',sans-serif"; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = color; x.fillText(text, 128, 212, 240);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}

// Gelenkwinkel über einen Doppelschritt aus der Ganganalyse, in Grad ab dem Auftreten: Hüfte, Knie, Sprunggelenk (Zehen nach unten positiv)
const cycle = keys => { const n = 64, out = new Float32Array(n), m = keys.length, at = i => { const k = keys[(i % m + m) % m]; return [k[0] + Math.floor(i / m), k[1] * Math.PI / 180]; };
  for (let j = 0; j < n; j++) { const t = j / n; let i = m - 1; for (let q = 0; q < m; q++) if (keys[q][0] <= t) i = q; const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], u = (t - b[0]) / (c[0] - b[0]), s1 = (c[1] - a[1]) / (c[0] - a[0]) * (c[0] - b[0]), s2 = (d[1] - b[1]) / (d[0] - b[0]) * (c[0] - b[0]); out[j] = (2 * u ** 3 - 3 * u * u + 1) * b[1] + (u ** 3 - 2 * u * u + u) * s1 + (3 * u * u - 2 * u ** 3) * c[1] + (u ** 3 - u * u) * s2; }
  return out; };
const WALK = [[[0, 28], [0.1, 24], [0.2, 14], [0.3, 3], [0.4, -6], [0.5, -11], [0.6, -5], [0.7, 12], [0.8, 25], [0.9, 30]], [[0, 5], [0.1, 17], [0.2, 16], [0.3, 8], [0.4, 6], [0.5, 13], [0.6, 38], [0.7, 58], [0.8, 48], [0.9, 15]], [[0, 0], [0.07, 6], [0.2, -3], [0.4, -10], [0.5, -4], [0.6, 17], [0.7, 6], [0.85, -2]]].map(cycle);
const RUN = [[[0, 42], [0.08, 34], [0.16, 16], [0.24, 0], [0.31, -11], [0.4, -10], [0.5, 6], [0.6, 34], [0.7, 56], [0.8, 62], [0.9, 54]], [[0, 24], [0.08, 36], [0.15, 38], [0.24, 33], [0.31, 34], [0.4, 48], [0.5, 96], [0.6, 118], [0.7, 98], [0.8, 58], [0.9, 24]], [[0, -4], [0.08, -18], [0.16, -20], [0.24, -6], [0.32, 16], [0.42, 20], [0.55, 10], [0.7, 0], [0.88, -6]]].map(cycle);
const read = (t, c) => { c = (c - Math.floor(c)) * 64; const i = Math.floor(c), f = c - i; return t[i] * (1 - f) + t[(i + 1) % 64] * f; };
/** Beinhaltung im Schrittzyklus c. w = Anteil Laufen gegenüber Gehen, a = Ausschlag. */
export const gait = (c, w, a) => [0, 1, 2].map(k => (read(WALK[k], c) * (1 - w) + read(RUN[k], c) * w) * a);
/** Doppelschritte pro Sekunde, bei denen der Standfuß nicht rutscht. */
export function cadence(v, w, a) { const duty = 0.6 - 0.3 * w, foot = c => { const [h, k] = gait(c, w, a); return 0.45 * Math.sin(h) + 0.47 * Math.sin(h - k); }; return v * duty / Math.max(0.35, foot(0) - foot(duty)); }

export class Figure {
  constructor(kit, number = '', look = 0) {
    const c = this.char = data.chars[look % data.chars.length], col = h => ({ value: new THREE.Color(h) });
    this.num = numberTexture(kit.plain ? '' : number, '#fff');
    const u = { uJersey: col(kit.jersey), uDark: col(kit.second), uTrim: col(kit.trim), uShorts: col(kit.shorts), uSock: col(kit.sock), uGlove: col(kit.glove ?? 0xffffff), uBoot: col(kit.boot), uNum: { value: this.num }, uHasNum: { value: kit.plain ? 0 : 1 }, uPat: { value: kit.pat }, uMove: { value: this.move = new THREE.Vector2() } };
    const cloth = this.cloth = new THREE.MeshStandardMaterial({ roughness: 0.82, side: THREE.DoubleSide }); cloth.userData.u = u; cloth.onBeforeCompile = kitShader; cloth.defines = { USE_UV: '' };
    const boot = this.boot = new THREE.MeshStandardMaterial({ roughness: 0.36 }); boot.userData.u = { uBoot: col(kit.boot), uAccent: col(kit.accent) }; boot.onBeforeCompile = bootShader; boot.defines = { USE_UV: '' };
    const bones = data.bones.map(() => new THREE.Bone());
    bones.forEach((b, i) => { b.position.copy(c.local[i]); if (data.parent[i] >= 0) bones[data.parent[i]].add(b); });
    this.root = new THREE.Group();
    this.mesh = new THREE.SkinnedMesh(c.geo, [c.skin, cloth, boot, data.eye, c.brow, c.hair, kit.glove ? cloth : data.none, kit.glove ? cloth : data.none]);
    this.mesh.add(bones[0]); this.mesh.bind(new THREE.Skeleton(bones, c.inv), new THREE.Matrix4());
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.root.add(this.mesh); this.b = Object.fromEntries(data.bones.map((k, i) => [k, bones[i]]));
    this.phase = look * 1.7; this.kick = null; this.veer = 0; this.act = 0; this.actT = 0; this.cur = {}; this.hy = 0; this.lean = 0; this.bank = 0; this.vf = 0; this.ry = null; this.variant = look;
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
    this.lean += (acc * (acc < 0 ? 0.017 : 0.014) - this.lean) * soft; this.bank += (clamp(turn * run * 0.085, -0.4, 0.4) - this.bank) * soft;
    const side = speed > 0.8 ? wrap(Math.atan2(s.vx, s.vz) - s.ry) : 0, twist = Math.abs(side) < 1.7 ? side * 0.55 * clamp(speed / 2.5, 0, 1) : 0; this.veer = (this.veer ?? 0) + (twist - (this.veer ?? 0)) * soft;      // Hüfte zeigt in Laufrichtung, Oberkörper bleibt beim Ball
    const dip = clamp(Math.abs(this.bank) * 0.75 + Math.abs(Math.min(0, this.lean)) * 1.1, 0, 0.32), brake = clamp(-this.lean * 3.4, 0, 1);      // tiefer Schwerpunkt beim Abbremsen und Wenden
    const w = clamp((speed - 1.7) / 1.9, 0, 1), jog = w * w * (3 - 2 * w), amp = clamp(speed / 1.1, 0, 1) * (1 - jog) + (0.7 + 0.32 * clamp((speed - 3) / 4.5, 0, 1)) * jog, go = clamp(speed / 0.6, 0, 1);
    this.phase += dt * dir * cadence(speed, jog, Math.max(amp, 0.3)); this.move.set(this.phase * 6.283, run);
    const ph = this.phase, breathe = Math.sin(now * 2 + this.variant), shift = Math.sin(now * 0.55 + this.variant * 2) * (1 - Math.min(1, run * 4));
    const leg = o => { const [h, k, f] = gait(ph + o, jog, amp); return [-h - 0.03 * (1 - go), k + 0.07 * (1 - go), f]; };
    const [hL, kL, fL] = leg(0), [hR, kR, fR] = leg(0.5), sn = clamp((hR - hL) / 1.25, -1, 1), flat = 1 - go, sway = Math.cos((ph - 0.15) * 6.283) * go;      // sway > 0: links steht
    const p = { hipY: null, hx: 0.02 + run * 0.08, hz: shift * 0.035 - this.bank - sway * (0.035 + run * 0.02), hy: -sn * (0.06 + run * 0.12), sx: 0.04 + run * 0.17 + this.lean, sy: sn * (0.1 + run * 0.34), sz: -shift * 0.05 + this.bank * 0.35 + sway * (0.03 + run * 0.025), headX: -run * 0.17 - this.lean * 0.6, headY: 0,
      lUx: hL, lUz: 0.05 + flat * 0.03 - shift * 0.03, lLx: kL, lF: fL, rUx: hR, rUz: -0.05 - flat * 0.03 - shift * 0.03, rLx: kR, rF: fR,
      aLx: sn * (0.38 * go + run * 0.55) + run * 0.12 + breathe * 0.02 + 0.03, aLz: 0.16 + run * 0.09, eL: -0.24 - jog * 1.3 + sn * (0.12 * go + run * 0.36), aRx: -sn * (0.38 * go + run * 0.55) + run * 0.12 + breathe * 0.02 + 0.03, aRz: -0.16 - run * 0.09, eR: -0.24 - jog * 1.3 - sn * (0.12 * go + run * 0.36) };
    p.hy += this.veer; p.sy -= this.veer; p.headY -= 0; p.aLz += brake * 0.4 + Math.abs(this.bank) * 0.5; p.aRz -= brake * 0.4 + Math.abs(this.bank) * 0.5;
    if (dip > 0.01) for (const S of 'lr') { p[S + 'Ux'] -= dip * 0.8; p[S + 'Lx'] += dip * 1.5; p[S + 'F'] -= dip * 0.7; }
    if (s.alert && flat > 0) { const r = flat * s.alert; p.sx += 0.13 * r; p.lUx -= 0.2 * r; p.rUx -= 0.2 * r; p.lLx += 0.36 * r; p.rLx += 0.36 * r; p.lUz += 0.07 * r; p.rUz -= 0.07 * r; p.aLx -= 0.1 * r; p.aRx -= 0.1 * r; p.aLz += 0.1 * r; p.aRz -= 0.1 * r; p.eL -= 0.5 * r; p.eR -= 0.5 * r; }      // sprungbereit statt stramm
    if (s.wind && !s.act) { const q = Math.min(1, s.wind * 1.8), still = 1 - jog * 0.75; p.sy += 0.42 * q; p.sx += 0.05 * q; p.rUx += 0.62 * q * still; p.rLx += 0.95 * q * still; p.aLx -= 0.55 * q; p.aLz += 0.6 * q; p.aRx += 0.5 * q; }      // Ausholen, solange die Schusskraft lädt
    let rate = 20;
    if (s.goalie) this.keeperPose(s, p, t, now, run); else rate = this.playerPose(s, p, t, now, rate);
    if (s.act === ACT.SHOOT || s.act === ACT.PASS) { if (t <= dt) this.kick = { t: 0, big: s.act === ACT.SHOOT ? 1 : 0.5 }; } else if (s.act) this.kick = null;
    if (this.kick) rate = this.swing(p, dt, rate);
    if (look && !p.lock) {
      const a = wrap(Math.atan2(look.x - s.x, look.z - s.z) - s.ry);
      p.headY = clamp(a, -1.2, 1.2) * 0.78 - p.sy - p.hy; p.headX += clamp(0.35 - (look.y - 1) * 0.12 - Math.hypot(look.x - s.x, look.z - s.z) * 0.03, -0.5, 0.4) * 0.7;
    }
    const k = 1 - Math.exp(-dt * rate), b = this.b;
    this.set('hips', 'x', p.hx, k); this.set('hips', 'y', p.hy, k); this.set('hips', 'z', p.hz, k);
    for (const n of ['spine', 'chest']) { this.set(n, 'x', p.sx * 0.5 + (n === 'chest' ? breathe * 0.006 : 0), k); this.set(n, 'y', p.sy * 0.5, k); this.set(n, 'z', p.sz * 0.5, k); }
    this.set('neck', 'x', p.headX * 0.4, k); this.set('neck', 'y', p.headY * 0.4, k * 0.5); this.set('head', 'x', p.headX * 0.6, k); this.set('head', 'y', p.headY * 0.6, k * 0.5);
    const free = p.hipY === null ? 1 : 0, hx = this.cur.hipsx, lu = this.set('legUL', 'x', p.lUx - p.hx * free, k) + hx, ll = this.set('legLL', 'x', p.lLx, k), lf = this.set('footL', 'x', p.lF + (p.hipY === null ? flat * -(p.lUx + p.lLx) : 0), k); this.set('legUL', 'z', p.lUz - p.hz * free, k);
    const ru = this.set('legUR', 'x', p.rUx - p.hx * free, k) + hx, rl = this.set('legLR', 'x', p.rLx, k), rf = this.set('footR', 'x', p.rF + (p.hipY === null ? flat * -(p.rUx + p.rLx) : 0), k); this.set('legUR', 'z', p.rUz - p.hz * free, k); this.set('legUR', 'y', p.rUy ?? 0, k);
    this.set('armUL', 'x', p.aLx, k); this.set('armUL', 'z', p.aLz, k); this.set('armLL', 'x', p.eL, k); this.set('handL', 'x', p.wL ?? -0.05, k);
    this.set('armUR', 'x', p.aRx, k); this.set('armUR', 'z', p.aRz, k); this.set('armLR', 'x', p.eR, k); this.set('handR', 'x', p.wR ?? -0.05, k);
    // Füße stehen auf dem Rasen: Hüfthöhe folgt aus der Beinstellung, nur Sprung- und Bodenposen geben sie vor
    const stand = Math.max(this.reach(lu, ll, lf), this.reach(ru, rl, rf)) + jog * amp * 0.075 * Math.sin(clamp(((ph * 2 % 1 + 1) % 1 - 0.6) / 0.4, 0, 1) * Math.PI), goal = p.hipY === null ? stand : p.hipY + this.char.hip - 0.97;
    this.hy = !this.hy ? goal : this.hy + (goal - this.hy) * (p.hipY === null ? Math.min(1, dt * (30 - 15 * jog)) : Math.min(1, k * 1.3)); b.hips.position.y = this.hy;
    this.root.position.set(s.x, s.y || 0, s.z); this.root.rotation.y = s.ry;
  }

  /** Schuss und Pass ab dem Ballkontakt: Durchschwung, Ausklang und zurück in den Lauf. Läuft weiter, auch wenn das Spiel die Aktion schon beendet hat. */
  swing(p, dt, rate) {
    const o = this.kick, t = o.t += dt, big = o.big, end = big > 0.8 ? 0.62 : 0.42; if (t >= end) { this.kick = null; return rate; }
    const at = (...k) => { let i = 0; while (i < k.length - 2 && t > k[i + 1][0]) i++; const [a, b] = [k[i], k[i + 1]], u = clamp((t - a[0]) / (b[0] - a[0]), 0, 1); return a[1] + (b[1] - a[1]) * u * u * (3 - 2 * u); }, w = 1 - clamp((t - end * 0.55) / (end * 0.45), 0, 1), hold = w * w * (3 - 2 * w);
    const pose = big > 0.8 ? { rUx: at([0, -0.15], [0.09, -1.35], [0.17, -1.62], [0.4, -0.7]), rLx: at([0, 0.95], [0.08, 0.12], [0.2, 0.16], [0.4, 0.85]), rF: at([0, 0.65], [0.2, 0.5], [0.4, 0]), rUz: at([0, -0.16], [0.16, 0.12], [0.4, 0]), lUx: at([0, -0.22], [0.16, 0.1], [0.4, 0.05]), lLx: at([0, 0.5], [0.16, 0.16], [0.4, 0.3]), lF: at([0, 0], [0.16, 0.42], [0.4, 0]),
      hx: at([0, 0.02], [0.17, -0.16], [0.4, 0]), hy: at([0, -0.3], [0.17, 0.42], [0.4, 0.1]), sx: at([0, 0.16], [0.17, 0.26], [0.4, 0.12]), sy: at([0, 0.45], [0.17, -0.62], [0.4, -0.15]), sz: at([0, 0.12], [0.2, -0.05]), aLx: at([0, 0.35], [0.17, -1.25], [0.4, -0.3]), aLz: at([0, 1.05], [0.17, 0.5], [0.4, 0.3]), eL: -0.45, aRx: at([0, -0.35], [0.17, 0.95], [0.4, 0.2]), aRz: at([0, -0.4], [0.17, -0.65], [0.4, -0.25]), eR: -0.55 }
      : { rUx: at([0, -0.05], [0.1, -0.72], [0.3, -0.3]), rLx: at([0, 0.55], [0.1, 0.2], [0.3, 0.4]), rF: -0.2, rUz: -0.12, rUy: -0.85, lUx: -0.12, lLx: 0.34, sx: 0.16, sy: at([0, 0.2], [0.12, -0.25]), aLx: at([0, 0.2], [0.12, -0.5]), aLz: 0.55, eL: -0.5, aRx: at([0, -0.2], [0.12, 0.4]), aRz: -0.45, eR: -0.6 };
    for (const k in pose) p[k] = (p[k] ?? 0) + (pose[k] - (p[k] ?? 0)) * hold;
    return t < 0.12 ? 46 : 26;
  }

  playerPose(s, p, t, now, rate) {
    const a = s.act;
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
