// Stadion: Rasen, Tore mit beweglichem Netz, Banden, Tribünen, Zuschauer, Dach und Flutlicht.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { L, W, GW, GH, GD, POST } from '../shared/core.js';
import { ASSET_V } from './figure.js';

const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.anisotropy = 16; return t; };
const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m; };

export const tex = {};
/** Rasen- und Balltexturen (tools/build_textures.py). Muss vor dem Stadion geladen sein. */
export async function loadTextures() {
  const loader = new THREE.TextureLoader();
  await Promise.all(['grass_c', 'grass_n', 'ball_c', 'ball_n'].map(async n => { const t = tex[n] ??= await loader.loadAsync(new URL(`./assets/${n}.webp?v=${ASSET_V}`, import.meta.url).href); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; if (n === 'ball_c') t.colorSpace = THREE.SRGBColorSpace; }));
  // weiches Zufallsmuster zum Nachschlagen (64 Zellen, kachelt): viel billiger als im Shader zu rechnen
  const N = 256, r = dice(9), grid = Float32Array.from({ length: 4096 }, r), d = new Uint8Array(N * N), at = (x, y) => grid[(y & 63) * 64 + (x & 63)], s = t => t * t * (3 - 2 * t);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = x >> 2, j = y >> 2, a = s((x & 3) / 4), b = s((y & 3) / 4); d[y * N + x] = 255 * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b); }
  tex.noise = new THREE.DataTexture(d, N, N, THREE.RedFormat); Object.assign(tex.noise, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, unpackAlignment: 1, needsUpdate: true });
  return tex;
}

function pitch(scene) {
  const PW = 72, PH = 46, px = 56;
  const lines = canvas(PW * px, PH * px, (g, w, h) => {
    const X = v => (v + PW / 2) * px, Z = v => (v + PH / 2) * px;
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 0.12 * px;
    const rect = (x, z, a, b) => g.strokeRect(X(x), Z(z), a * px, b * px), arc = (x, z, r, a = 0, b = 7) => { g.beginPath(); g.arc(X(x), Z(z), r * px, a, b); g.stroke(); }, dot = (x, z) => { g.beginPath(); g.arc(X(x), Z(z), 0.18 * px, 0, 7); g.fill(); };
    rect(-L, -W + 0.1, 2 * L, 2 * W - 0.2); g.beginPath(); g.moveTo(X(0), Z(-W)); g.lineTo(X(0), Z(W)); g.stroke(); arc(0, 0, 5); dot(0, 0);
    for (const s of [-1, 1]) {
      rect(s > 0 ? L - 9 : -L, -9, 9, 18); rect(s > 0 ? L - 3.5 : -L, -5.2, 3.5, 10.4); dot(s * (L - 7), 0);
      const a = Math.acos(2 / 4.5); arc(s * (L - 7), 0, 4.5, (s > 0 ? Math.PI : 0) - a, (s > 0 ? Math.PI : 0) + a);
    }
  });
  lines.colorSpace = THREE.NoColorSpace;
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, envMapIntensity: 0.6 });
  const u = { uLines: { value: lines }, uNoise: { value: tex.noise }, uGrass: { value: tex.grass_c }, uBlade: { value: tex.grass_n }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uOut: { value: new THREE.Vector3() }, uGlowA: { value: new THREE.Vector3() }, uWet: { value: 0 } };
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; uniform sampler2D uLines, uGrass, uBlade; uniform vec3 uTint, uOut, uGlowA; uniform float uWet;
      uniform sampler2D uNoise; float vn(vec2 p){ return texture2D(uNoise, p / 64.0).r; }`)
      .replace('#include <map_fragment>', `
      vec2 q = vW.xz; float px = max(length(dFdx(q)), length(dFdy(q)));
      vec2 q1 = q * 0.62, q2 = vec2(q.x * 0.809 - q.y * 0.588, q.x * 0.588 + q.y * 0.809) * 0.171;      // zweite, gedrehte Lage: keine sichtbaren Kacheln
      vec3 near1 = texture2D(uGrass, q1).rgb / 0.42, far1 = texture2D(uGrass, q2).rgb / 0.42; vec3 bl = texture2D(uBlade, q1).rgb;
      float big = vn(q * 0.35) * 0.6 + vn(q * 1.7) * 0.4, wob = (vn(q * 3.1) - 0.5) * 0.10;
      float soft = max(0.05, px * 1.2), stripe = smoothstep(-soft, soft, sin((q.x + wob) * 3.14159 / 3.0)), cross_ = smoothstep(-soft, soft, sin((q.y + wob) * 3.14159 / 3.0));
      vec3 toCam = normalize(cameraPosition - vW);
      float lay = (stripe * 2.0 - 1.0) * toCam.x + (cross_ * 2.0 - 1.0) * toCam.z * 0.4;                  // gemähte Halme glänzen je nach Blickrichtung
      vec3 g = mix(vec3(0.034, 0.102, 0.013), vec3(0.058, 0.152, 0.019), stripe * 0.72 + cross_ * 0.28) * (1.0 + lay * 0.26);
      g *= 0.80 + big * 0.36; g = mix(g, g * vec3(1.28, 1.03, 0.72), vn(q * 0.8 + 31.0) * vn(q * 0.23 + 5.0) * 0.8);
      vec3 leaf = near1 * mix(vec3(1.0), far1, 0.55); g *= mix(leaf, leaf * leaf * 0.92, 0.35);
      float hole = smoothstep(0.66, 0.9, vn(q * 0.9 + 3.0)) * smoothstep(0.55, 0.8, vn(q * 4.3));
      float wear = max(smoothstep(5.0, 0.0, length((q - vec2(sign(q.x) * ${(L - 1.2).toFixed(1)}, 0.0)) * vec2(1.4, 0.8))), 0.35 * smoothstep(2.0, 0.0, length(q)));
      wear = clamp(wear * (0.35 + vn(q * 2.6)) * 0.62 + hole * 0.16, 0.0, 0.62) * (1.0 - bl.b * 0.55);
      g = mix(g, vec3(0.105, 0.082, 0.042) * (0.55 + near1.g * 0.45), wear);
      g *= uTint;
      vec2 uvL = vec2((q.x + ${PW / 2}.0) / ${PW}.0, 1.0 - (q.y + ${PH / 2}.0) / ${PH}.0);
      float line = texture2D(uLines, uvL).r; line *= smoothstep(-0.05, 0.42, bl.b + (vn(q * 9.0) - 0.35) * 0.5);      // Kreide sitzt auf den Halmspitzen
      g = mix(g, vec3(0.70, 0.735, 0.70) * (0.62 + 0.38 * near1.g), line * 0.92);
      vec2 rim = vec2(${L}.0, ${W}.0) - abs(q); float edge = min(rim.x, rim.y);
      g += g * uGlowA * exp(-max(edge, 0.0) * 0.85) * 1.6; g *= 0.62 + 0.38 * smoothstep(-0.1, 0.9, edge);      // Schein und Schatten der Banden
      float out_ = step(${W}.0, abs(q.y)) + step(${L}.0, abs(q.x)) * step(${GW.toFixed(1)}, abs(q.y));
      g = mix(g, uOut * (0.8 + big * 0.4), clamp(out_, 0.0, 1.0));
      diffuseColor.rgb = g;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (out_ < 0.5) { vec2 tilt = (bl.rg * 2.0 - 1.0) * 0.85 + vec2(stripe * 2.0 - 1.0, (cross_ * 2.0 - 1.0) * 0.4) * 0.07; normal = normalize((viewMatrix * vec4(tilt.x, 1.0, -tilt.y, 0.0)).xyz); }')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor - bl.b * 0.16, 0.05, 1.0);\nif (uWet > 0.0) { float pool = smoothstep(0.25, 0.85, vn(q * 0.4 + 7.0) * 0.55 + vn(q * 1.7) * 0.3 + vn(q * 6.0) * 0.15); roughnessFactor += uWet * (0.1 - 0.16 * pool); }');
  };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), mat); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; scene.add(m);
  return p => { u.uTint.value.set(...p.tint); u.uGlowA.value.set(...(p.glow || [0, 0, 0])); u.uOut.value.set(...p.out); u.uWet.value = p.rough < 0.6 ? 1 : 0; mat.roughness = p.rough; };
}

/** Netz aus Sechsecken, im Shader gerechnet: Fäden werden in der Ferne nie dünner als ein Bildpunkt, sondern nur blasser. */
function netMaterial(hit, s) {
  const m = new THREE.MeshLambertMaterial({ color: 0xf2f5fa, transparent: true, side: THREE.DoubleSide, depthWrite: false, emissive: 0x4a5058 }); m.defines = { USE_UV: '' };
  m.onBeforeCompile = sh => {
    sh.uniforms.uHit = hit;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uHit; attribute vec3 sag; varying vec2 vN;').replace('#include <project_vertex>', `
      vN = uv; vec4 wp = modelMatrix * vec4(transformed + sag, 1.0); float d = distance(wp.xyz, uHit.xyz);
      float a = uHit.w * exp(-d * d * 0.7); wp.x += ${s}.0 * a * (0.55 + 0.45 * cos(d * 4.0)); wp.y += a * 0.12;
      vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vN;').replace('#include <map_fragment>', `
      const vec2 r = vec2(1.0, 1.7320508); vec2 p = vN / 0.115, h = r * 0.5, a1 = mod(p, r) - h, b1 = mod(p - h, r) - h, g = dot(a1, a1) < dot(b1, b1) ? a1 : b1; g = abs(g);
      float d = 0.5 - max(dot(g, vec2(0.5, 0.8660254)), g.x), px = max(length(dFdx(p)), length(dFdy(p))) * 0.5, w = 0.034, ww = max(w, px * 0.9);
      float cord = 1.0 - smoothstep(ww - px * 0.7, ww + px * 0.7, d); float haze = smoothstep(0.14, 0.42, px); diffuseColor.a = mix(cord * mix(1.0, w / ww, 0.55) * 0.92, 0.25, haze); diffuseColor.rgb *= 0.75 + 0.35 * smoothstep(ww, 0.0, d);`);
  };
  return m;
}

function goals(scene) {
  const white = new THREE.MeshPhysicalMaterial({ color: 0xf4f6f8, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2 }), steel = new THREE.MeshStandardMaterial({ color: 0xaab2bd, roughness: 0.42, metalness: 0.55 }), nets = [];
  const tube = (a, b, r, mat, shadow) => { const d = new THREE.Vector3().subVectors(b, a), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), r > 0.05 ? 28 : 10), mat); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); m.castShadow = shadow; m.receiveShadow = true; scene.add(m); };
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  for (const s of [-1, 1]) {
    const hit = { value: new THREE.Vector4(0, 0, 0, 0) }, X = s * L, B = s * (L + GD), mat = netMaterial(hit, s);
    for (const z of [-GW, GW]) {
      const o = z + Math.sign(z) * 0.03; tube(v(X, 0, z), v(X, GH + POST, z), POST, white, true); tube(v(B, 0, o), v(B, GH - 0.03, o), 0.028, steel); tube(v(X, GH, o), v(B, GH, o), 0.024, steel); tube(v(X, 0.03, o), v(B, 0.03, o), 0.03, steel);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(POST, 20, 14), white); ball.position.set(X, GH, z); scene.add(ball);
    }
    tube(v(X, GH, -GW - POST), v(X, GH, GW + POST), POST, white, true); tube(v(B, GH, -GW), v(B, GH, GW), 0.024, steel); tube(v(B, 0.03, -GW), v(B, 0.03, GW), 0.03, steel);
    const part = (w, h, x, y, z, rx, ry, sagN, sagY) => {
      const g = new THREE.PlaneGeometry(w, h, Math.ceil(w * 5), Math.ceil(h * 5)), uv = g.attributes.uv, sag = new Float32Array(uv.count * 3);
      for (let i = 0; i < uv.count; i++) { const a = uv.getX(i), b = uv.getY(i), k = Math.sin(a * Math.PI) * Math.sin(b * Math.PI) ** 0.8, fold = Math.sin(a * w * 5.1) * 0.02 * Math.sin(b * Math.PI); sag[i * 3 + 1] = sagY * k; sag[i * 3 + 2] = sagN * k + fold; uv.setXY(i, a * w, b * h); }
      g.setAttribute('sag', new THREE.BufferAttribute(sag, 3)); const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); scene.add(m);
    };
    part(2 * GW, GH, B, GH / 2, 0, 0, Math.PI / 2, s * 0.09, -0.05);
    for (const z of [-GW, GW]) part(GD, GH, s * (L + GD / 2), GH / 2, z, 0, 0, Math.sign(z) * 0.05, 0);
    part(GD, 2 * GW, s * (L + GD / 2), GH, 0, -Math.PI / 2, 0, -0.10, 0);
    nets.push(hit.value);
  }
  return nets;
}

function boards(scene, phone) {
  // LED-Banden in den eigenen Farben: Nachtblau, Limette, Weiß
  const ads = [['KICK ARENA', 1], ['1 GEGEN 1', 0], ['FAIR PLAY', 2], ['KICK ARENA', 0], ['2 GEGEN 2', 2], ['FREISTOSS-DUELL', 0]];
  const tex = canvas(4096, 128, (g, w, h) => {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    ads.forEach(([t, k], i) => {
      const a = w / ads.length, x = i * a, bg = g.createLinearGradient(x, 0, x + a, 0); for (const [p, c] of [['#071233', '#0b1f58', '#071233'], ['#a9e612', '#c8ff3d', '#a9e612'], ['#e9eef7', '#ffffff', '#e9eef7']][k].map((c, j) => [j / 2, c])) bg.addColorStop(p, c); g.fillStyle = bg; g.fillRect(x, 0, a + 1, h);
      g.save(); g.beginPath(); g.rect(x, 0, a, h); g.clip(); g.fillStyle = ['#c8ff3d', '#071233', '#0b1f58'][k]; for (const e of [0, 1]) for (let j = 0; j < 3; j++) { const q = e ? x + a - 22 - j * 26 : x + 8 + j * 26; g.globalAlpha = 0.9 - j * 0.28; g.beginPath(); g.moveTo(q + 30, 0); g.lineTo(q + 44, 0); g.lineTo(q + 14, h); g.lineTo(q, h); g.fill(); } g.globalAlpha = 1;
      g.font = "italic 900 80px 'Bahnschrift','Arial Black',sans-serif"; const m = Math.min(1, (a - 190) / g.measureText(t).width); g.translate(x + a / 2, h / 2 + 5); g.scale(m, 1); const [l, r] = t === 'KICK ARENA' && !k ? ['KICK ', 'ARENA'] : [t, '']; const wl = g.measureText(l).width, wr = g.measureText(r).width; g.textAlign = 'left'; g.fillStyle = k ? '#071233' : '#ffffff'; g.fillText(l, -(wl + wr) / 2, 0); g.fillStyle = '#c8ff3d'; g.fillText(r, (wl - wr) / 2, 0); g.restore();
    });
    g.fillStyle = 'rgba(0,0,10,.16)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);      // Leuchtpunktzeilen
  });
  tex.wrapS = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
  const mats = [], frame = new THREE.MeshStandardMaterial({ color: 0x1a2133, roughness: 0.5, metalness: 0.5 }), glass = new THREE.MeshBasicMaterial({ color: 0x9fc6ff, transparent: true, opacity: 0.02, side: THREE.DoubleSide, depthWrite: false });
  const wall = (len, x, z, ry, bottom = 0) => {
    const t = tex.clone(); t.repeat.x = len / 42; t.needsUpdate = true; mats.push(t);
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
    if (!bottom) { const p = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.82), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.15, 1.15, 1.15) })); p.position.set(0, 0.45, 0.075); g.add(p, box(len, 0.95, 0.13, frame, 0, 0.475, 0)); }
    const y0 = bottom || 0.95, h = 3.4 - y0, pane = new THREE.Mesh(new THREE.PlaneGeometry(len, h), glass); pane.position.y = y0 + h / 2; g.add(pane, box(len, 0.05, 0.07, frame, 0, 3.4, 0));
    for (let i = 0, n = Math.max(1, Math.round(len / 5)); i <= n; i++) g.add(box(0.06, h, 0.06, frame, -len / 2 + i * len / n, y0 + h / 2, 0));
    scene.add(g); if (phone) fuse(g); return g;
  };
  wall(2 * L, 0, -W - 0.08, 0); mats.near = wall(2 * L, 0, W + 0.08, Math.PI);
  const side = W - GW - 0.1;
  for (const s of [-1, 1]) {
    for (const z of [-1, 1]) wall(side, s * (L + 0.08), z * (GW + 0.1 + side / 2), -s * Math.PI / 2);
    wall(2 * GW + 0.2, s * (L + 0.08), 0, -s * Math.PI / 2, GH + 0.1);
  }
  return mats;
}

const ribbon = len => {
  const t = canvas(1024, 48, (g, w, h) => { g.fillStyle = '#060a16'; g.fillRect(0, 0, w, h); g.font = "700 30px 'Bahnschrift','Arial',sans-serif"; g.textBaseline = 'middle'; for (let i = 0; i < 4; i++) { g.fillStyle = '#e8eefc'; g.fillText('KICK', 40 + i * 256, h / 2 + 2); g.fillStyle = '#c8ff3d'; g.fillText('ARENA', 124 + i * 256, h / 2 + 2); } });
  t.wrapS = THREE.RepeatWrapping; t.repeat.x = len / 22; t.colorSpace = THREE.SRGBColorSpace; return t;
};
const RISE = 0.52, DEPTH = 0.85;
function stands(scene, density, phone, { rows: ROWS, roof: covered, wall, seats: seatCols, concrete: grey }) {
  const concrete = new THREE.MeshStandardMaterial({ color: grey, roughness: 0.95 }), roofMat = new THREE.MeshStandardMaterial({ color: 0x11151f, roughness: 0.8, metalness: 0.2 }), trim = new THREE.MeshStandardMaterial({ color: 0x5a6478, roughness: 0.55, metalness: 0.5 }), spots = [], seats = [];
  const lamps = [], glass = covered && canvas(1024, 64, (g, w, h) => {                  // Logen: warm beleuchtete Fenster mit Gästen
    g.fillStyle = '#0a0d14'; g.fillRect(0, 0, w, h); const r = dice(11);
    for (let i = 0; i < 16; i++) { const x = i * 64 + 3, on = r(); if (on < 0.16) continue; const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, on < 0.75 ? '#ffd9a0' : '#cfe0ff'); l.addColorStop(1, on < 0.75 ? '#a8703a' : '#5f7596'); g.globalAlpha = 0.45 + r() * 0.55; g.fillStyle = l; g.fillRect(x, 5, 58, h - 10); g.globalAlpha = 1; g.fillStyle = '#14110f'; for (let k = 0; k < 4; k++) if (r() < 0.6) { const q = x + 6 + r() * 44, y = 28 + r() * 8; g.beginPath(); g.arc(q, y, 5, 0, 7); g.fill(); g.fillRect(q - 8, y + 5, 16, 40); } g.fillRect(x + 28, 5, 2, h - 10); }
  });
  const block = (len, x, z, ry) => {                        // Tribünenblock; lokale +z-Richtung zeigt nach hinten
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g); g.updateMatrixWorld();
    const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.lineTo(0, 1.2);
    for (let r = 0; r < ROWS; r++) { shape.lineTo(r * DEPTH, 1.2 + r * RISE); shape.lineTo((r + 1) * DEPTH, 1.2 + r * RISE); }
    shape.lineTo(ROWS * DEPTH, 0);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false }); geo.rotateY(-Math.PI / 2); geo.translate(len / 2, 0, 0);
    const m = new THREE.Mesh(geo, concrete); m.receiveShadow = true; g.add(m);
    for (let r = 0; r < ROWS; r++) for (let i = 0; i < len / 0.62 - 1; i++) {
      const lx = -len / 2 + 0.5 + i * 0.62; if (Math.abs(((lx + 200) % 12) - 6) < 0.6) continue;     // Treppenaufgänge
      const v = new THREE.Vector3(lx, 1.2 + r * RISE, (r + 0.55) * DEPTH).applyMatrix4(g.matrixWorld); seats.push([v, ry]);
      if (Math.random() < density) spots.push([v, ry]);
    }
    const depth = ROWS * DEPTH, top = 1.2 + ROWS * RISE;
    if (wall) g.add(box(len, wall, 0.4, concrete, 0, top - 1.55 + wall / 2, depth + 0.2)); else g.add(box(len, 0.06, 0.06, concrete, 0, top + 0.75, depth), box(len, 0.06, 0.06, concrete, 0, top + 0.25, depth));
    if (!covered) return;
    const back = (h, map, y, c) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(len, h), new THREE.MeshBasicMaterial({ map, color: c })); m.position.set(0, y, depth - 0.02); m.rotation.y = Math.PI; g.add(m); };
    const w2 = glass.clone(); w2.wrapS = THREE.RepeatWrapping; w2.repeat.x = len / 40; w2.colorSpace = THREE.SRGBColorSpace; w2.needsUpdate = true; back(1.15, w2, top + 1.45, 0xd8d8d8); back(0.55, ribbon(len), top + 2.6, 0xb8bcc6);
    // Dach mit Fachwerk und Strahlerreihe an der Vorderkante
    const tilt = new THREE.Group(); tilt.position.set(0, top + 4.6, depth / 2 - 0.4); tilt.rotation.x = 0.09; g.add(tilt); const D = depth + 3;
    tilt.add(box(len + 1, 0.3, D, roofMat, 0, 0, 0), box(len + 1, 0.55, 0.16, trim, 0, 0.02, -D / 2 - 0.08), box(len, 0.1, 0.12, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 2.1, 0.32) }), 0, -0.3, -D / 2 - 0.08));
    for (let i = 0, n = Math.max(2, Math.round(len / 5.5)); i <= n; i++) {
      const lx = -len / 2 + i * len / n; tilt.add(box(0.09, 0.09, D - 1, trim, lx, -0.95, 0)); for (let k = 0; k < 7; k++) { const q = box(0.06, 0.06, Math.hypot(D / 7, 0.8), trim, lx, -0.55, (k - 3) * D / 7.4); q.rotation.x = (k % 2 ? 1 : -1) * Math.atan2(0.8, D / 7); tilt.add(q); }
    }
    tilt.add(box(len, 0.08, 0.08, trim, 0, -0.95, -D / 2 + 0.7), box(len, 0.08, 0.08, trim, 0, -0.95, 0)); tilt.updateWorldMatrix(true, true);
    for (let i = 0, n = Math.max(1, Math.round(len / 3.4)); i < n; i++) for (const o of [-0.52, 0, 0.52]) lamps.push([new THREE.Vector3((i + 0.5) * len / n - len / 2 + o, -0.62, -D / 2 + 0.25).applyMatrix4(tilt.matrixWorld), o]);
  };
  const bz = W + 2.6, bx = L + 5;
  block(2 * L + 8, 0, bz, 0); block(2 * L + 8, 0, -bz, Math.PI); block(2 * W + 4, bx, 0, Math.PI / 2); block(2 * W + 4, -bx, 0, -Math.PI / 2);
  for (const x of [-1, 1]) for (const z of [-1, 1]) block(9.5, x * (L + 6.6), z * (W + 4.6), Math.atan2(x, z));

  if (covered) {                                              // Außenwand schließt die Ecken, Strahler hängen an der Dachkante
    const X = bx + ROWS * DEPTH + 2.6, Z = bz + ROWS * DEPTH + 4.4, H = 1.2 + ROWS * RISE + 5, shell = new THREE.Mesh(new THREE.BoxGeometry(2 * X, H, 2 * Z), [0, 1, 2, 3, 4, 5].map(i => i === 2 || i === 3 ? new THREE.MeshBasicMaterial({ visible: false }) : new THREE.MeshStandardMaterial({ color: 0x0d1018, roughness: 1, side: THREE.BackSide }))); shell.position.y = H / 2; scene.add(shell);
    const n = lamps.length, disc = new THREE.InstancedMesh(new THREE.CircleGeometry(0.21, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 7.4, 8.2) }), n), hood = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.17, 0.3, 12, 1).rotateX(Math.PI / 2).translate(0, 0, -0.16), trim, n), q = new THREE.Object3D();
    lamps.forEach(([v], i) => { q.position.copy(v); q.lookAt(v.x * 0.25, 0, v.z * 0.1); q.updateMatrix(); disc.setMatrixAt(i, q.matrix); hood.setMatrixAt(i, q.matrix); });
    const cloud = new THREE.BufferGeometry().setFromPoints(lamps.filter(l => l[1] === 0).map(l => l[0])); cloud.computeBoundingSphere(); const halo = new THREE.Points(cloud, new THREE.PointsMaterial({ map: glowMap(), size: 4.6, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); disc.frustumCulled = hood.frustumCulled = halo.frustumCulled = false; scene.add(disc, hood, halo);
  }
  const seatGeo = new THREE.BoxGeometry(0.5, 0.42, 0.12); seatGeo.translate(0, 0.34, 0.2);
  const seat = new THREE.InstancedMesh(seatGeo, new THREE.MeshStandardMaterial({ roughness: 0.6 }), seats.length), o = new THREE.Object3D(), c = new THREE.Color();
  seats.forEach(([v, ry], i) => { o.position.copy(v); o.rotation.y = ry; o.updateMatrix(); seat.setMatrixAt(i, o.matrix); seat.setColorAt(i, c.set(seatCols[v.x < 0 ? 0 : 1]).multiplyScalar((0.8 + Math.random() * 0.3) * (covered ? 1.05 - 0.075 * (v.y - 1.2) : 1))); });
  scene.add(seat);

  // Zuschauer: eine einzige Zeichenoperation, Bewegung komplett auf der Grafikkarte
  // kind: 0 Kleidung, 1 Haut, 2 Haare, 3 Hose · arm: 1 = hebt sich beim Jubeln. Blick nach -z.
  const pos = [], nor = [], kind = [], idx = [], put = (g, k, arm = 0) => { const base = pos.length / 3; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) kind.push(k, arm); for (const i of g.index.array) idx.push(i + base); };
  if (phone) {                                               // Handy: gleiche Form und Farben mit einem Drittel der Dreiecke
    put(new THREE.CapsuleGeometry(0.14, 0.3, 1, 5).scale(1.42, 1, 0.92).translate(0, 0.64, 0), 0); put(new THREE.SphereGeometry(0.105, 5, 4).scale(0.9, 1.2, 1).translate(0, 1.055, -0.015), 1); put(new THREE.SphereGeometry(0.115, 5, 3, 0, 6.2832, 0, 1.9).scale(0.95, 1.12, 1.02).rotateX(0.35).translate(0, 1.075, 0.008), 2);
    for (const s of [-1, 1]) { put(new THREE.CylinderGeometry(0.05, 0.05, 0.28, 3, 1, true).rotateX(0.25).translate(s * 0.205, 0.7, -0.03), 0, 1); put(new THREE.CylinderGeometry(0.038, 0.038, 0.26, 3, 1, true).rotateX(1.15).translate(s * 0.19, 0.55, -0.16), 1, 1); put(new THREE.CylinderGeometry(0.07, 0.07, 0.36, 4, 1, true).rotateX(1.35).translate(s * 0.09, 0.42, -0.17), 3); }
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }      // gemischt, damit thin() überall gleichmäßig ausdünnt
  } else {
  put(new THREE.CapsuleGeometry(0.135, 0.3, 2, 8).scale(1.42, 1, 0.92).translate(0, 0.64, 0), 0);
  put(new THREE.SphereGeometry(0.1, 8, 6).scale(0.9, 1.2, 1).translate(0, 1.055, -0.015), 1);
  put(new THREE.SphereGeometry(0.108, 8, 5, 0, 6.2832, 0, 1.9).scale(0.95, 1.12, 1.02).rotateX(0.35).translate(0, 1.075, 0.008), 2);
  for (const s of [-1, 1]) {
    put(new THREE.CapsuleGeometry(0.048, 0.2, 1, 5).rotateX(0.25).translate(s * 0.205, 0.7, -0.03), 0, 1);
    put(new THREE.CapsuleGeometry(0.036, 0.2, 1, 5).rotateX(1.15).translate(s * 0.19, 0.55, -0.16), 1, 1);
    put(new THREE.CapsuleGeometry(0.068, 0.26, 1, 5).rotateX(1.35).translate(s * 0.09, 0.42, -0.17), 3);
  }
  }
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 2)); geo.setIndex(idx);
  const seed = new Float32Array(spots.length * 3), uniforms = { uTime: { value: 0 }, uDeep: { value: covered ? 0.42 : 0.85 }, uJoy: { value: new THREE.Vector2(0.1, 0.1) } };
  const mat = new THREE.MeshLambertMaterial({ color: 0xb4b4bc });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aKind; attribute vec3 aSeed; uniform float uTime, uDeep; uniform vec2 uJoy;')
      .replace('#include <color_vertex>', `#include <color_vertex>
        vec3 skin = mix(vec3(0.62, 0.38, 0.27), vec3(0.16, 0.08, 0.05), aSeed.y * aSeed.y), hair = mix(vec3(0.02, 0.015, 0.012), vec3(0.2, 0.12, 0.06), fract(aSeed.x * 7.3) * fract(aSeed.y * 5.1));
        vec3 own = vColor.rgb; if (aKind.x > 0.5) own = skin * 0.8; if (aKind.x > 1.5) own = hair; if (aKind.x > 2.5) own = vec3(0.018, 0.022, 0.035); vColor.rgb = own * mix(1.0, uDeep, smoothstep(1.5, 7.5, instanceMatrix[3].y)) * (0.62 + 0.38 * smoothstep(0.35, 0.95, position.y));`)      // unter dem Dach und zwischen den Reihen ist es dunkler
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float joy = aSeed.z < 0.5 ? uJoy.x : uJoy.y; joy *= 0.5 + 0.5 * aSeed.y;
        float ph = aSeed.x * 6.283, up = aKind.y * smoothstep(0.16, 0.45, joy) * (2.5 + 0.35 * sin(uTime * 7.0 + ph)); vec2 sh = transformed.yz - vec2(0.8, 0.0); transformed.yz = vec2(0.8, 0.0) + vec2(sh.x * cos(up) + sh.y * sin(up), sh.y * cos(up) - sh.x * sin(up)); transformed.y += abs(sin(uTime * (4.0 + aSeed.y * 3.0) + ph)) * joy * 0.55 + joy * 0.12;
        transformed.x += sin(uTime * 1.3 + ph) * 0.04 * transformed.y;`);
  };
  const crowd = new THREE.InstancedMesh(geo, mat, spots.length); crowd.frustumCulled = false;
  const mix = [0x555b66, 0xa4a8ae, 0x2a2b30, 0x6f5b3e, 0x23362c, 0x1a1c22, 0x3d4a5e, 0x787068];
  const fan = [];                                            // Anhänger tragen die Farben ihres Teams
  spots.forEach(([v, ry], i) => {
    const red_ = v.x + (Math.random() - 0.5) * 16 > 0 ? 1 : 0, own = Math.random() < 0.55, k = 0.9 + Math.random() * 0.22;
    o.position.set(v.x + (Math.random() - 0.5) * 0.12, v.y, v.z); o.rotation.y = ry + (Math.random() - 0.5) * 0.5; o.scale.setScalar(k); o.updateMatrix(); crowd.setMatrixAt(i, o.matrix); crowd.setColorAt(i, c.set(mix[Math.floor(Math.random() * mix.length)])); if (own) fan.push([i, red_, Math.random()]);
    seed.set([Math.random(), Math.random(), red_], i * 3);
  });
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 3));
  scene.add(crowd);
  const fans = (...kits) => {
    const pal = kits.map(k => [k.jersey, k.jersey, k.second, k.trim, k.shorts].map((h, i) => new THREE.Color(h).lerp(new THREE.Color(0x3a3d46), 0.12).multiplyScalar(i === 1 ? 0.72 : 0.92)));
    for (const [i, side, r] of fan) crowd.setColorAt(i, pal[side][Math.floor(r * 5)]); crowd.instanceColor.needsUpdate = true;
  };
  return { uniforms, crowd, fans, thin: f => { crowd.count = Math.round(spots.length * f); } };
}

const glowMap = () => canvas(128, 128, g => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(220,235,255,.8)'); r.addColorStop(0.25, 'rgba(170,200,255,.25)'); r.addColorStop(1, 'rgba(150,190,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
function floodlights(scene) {
  const mast = new THREE.MeshStandardMaterial({ color: 0x3a4358, roughness: 0.5, metalness: 0.6 }), lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5.2, 5.6) });
  const glow = glowMap();
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const g = new THREE.Group(); g.position.set(x * (L + 13), 0, z * (W + 12)); scene.add(g);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.6, 26, 10), mast); pole.position.y = 13; g.add(pole);
    const head = new THREE.Group(); head.position.y = 27; g.add(head); head.add(box(6.4, 4, 0.3, mast, 0, 0, -0.25));
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.46, 14), lamp); l.position.set((i - 2) * 1.2, (j - 1) * 1.2, 0); head.add(l); }
    head.lookAt(0, 2, 0);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 })); sp.scale.setScalar(20); sp.position.y = 27; g.add(sp);
  }
}

/** Himmel: Verlauf, Sonne, Wolken und Sterne aus einer Formel. */
function sky(scene) {
  const c = () => ({ value: new THREE.Vector3() }), u = { uLow: c(), uTop: c(), uGlow: c(), uCloudCol: c(), uSunCol: c(), uSun: c(), uStars: { value: 1 }, uCloud: { value: 0 }, uTime: { value: 0 } };
  const m = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: u,
    vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 v; uniform vec3 uLow, uTop, uGlow, uCloudCol, uSunCol, uSun; uniform float uStars, uCloud, uTime;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(vec3(i, 0.0)), h(vec3(i + vec2(1, 0), 0.0)), f.x), mix(h(vec3(i + vec2(0, 1), 0.0)), h(vec3(i + vec2(1, 1), 0.0)), f.x), f.y); }
      void main(){
        vec3 d = normalize(v); float y = max(d.y, 0.0); vec3 c = mix(uLow, uTop, pow(y, 0.55)) + uGlow * exp(-y * 7.0);
        vec3 q = floor(d * 190.0); c += uStars * step(0.9985, h(q)) * vec3(0.5, 0.55, 0.7) * smoothstep(0.15, 0.5, y) * h(q + 1.0);
        float s = max(dot(d, uSun), 0.0); c += uSunCol * (pow(s, 1400.0) * 6.0 + pow(s, 40.0) * 0.35 + pow(s, 6.0) * 0.16);
        if (uCloud > 0.0) { vec2 p = d.xz / (y + 0.16) * 1.5 + uTime * 0.006; float f = n2(p) * 0.5 + n2(p * 2.1 + 3.0) * 0.27 + n2(p * 4.3 + 9.0) * 0.15 + n2(p * 9.0) * 0.08; float a = smoothstep(0.46, 0.78, f) * smoothstep(0.0, 0.14, y) * uCloud; c = mix(c, uCloudCol * (0.72 + 0.5 * smoothstep(0.85, 0.5, f)), a); }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }` }));
  scene.add(m);
  const set = (l, sun) => { u.uLow.value.set(...l.low); u.uTop.value.set(...l.top); u.uGlow.value.set(...l.glow); u.uCloudCol.value.set(...l.cloudCol); u.uSunCol.value.set(...l.sunCol); u.uSun.value.set(...sun).normalize(); u.uStars.value = l.stars; u.uCloud.value = l.cloud; };
  return { set, time: u.uTime };
}

/** Fasst feste Teile mit gleichem Material zu einem zusammen: gleiches Bild, viel weniger Zeichenaufrufe. */
function fuse(root) {
  root.updateMatrixWorld(true); const back = root.matrixWorld.clone().invert(), sets = new Map();
  root.traverse(o => { if (!o.isMesh || o.isInstancedMesh || o.children.length || Array.isArray(o.material) || o.material.transparent) return; const k = [o.material.uuid, o.castShadow, o.receiveShadow].join(); if (!sets.has(k)) sets.set(k, []); sets.get(k).push(o); });
  for (const l of sets.values()) {
    if (l.length < 2) continue;
    const m = new THREE.Mesh(mergeGeometries(l.map(o => { const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.clearGroups(); return g.applyMatrix4(back.clone().multiply(o.matrixWorld)); })), l[0].material); m.castShadow = l[0].castShadow; m.receiveShadow = l[0].receiveShadow;
    for (const o of l) { o.removeFromParent(); o.geometry.dispose(); } root.add(m);
  }
}

const dice = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };       // immer dieselbe Kulisse
function trees(scene, low, phone) {
  const r = dice(77), blobs = [], trunks = [], o = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < (low ? 80 : phone ? 120 : 190); i++) {
    const a = r() * 6.283, far = r(), x = Math.cos(a) * (L + 17 + far * 48), z = Math.sin(a) * (W + 15 + far * 46), s = 0.8 + r() * 0.75; if (Math.abs(x) < L + 13 && Math.abs(z) < W + 11) continue;
    trunks.push([x, z, s]); const tone = r(); for (let k = 0; k < 9; k++) { const b = r() * 6.283, h = r(), w = 2.1 * Math.sin(0.5 + h * 2.3); blobs.push([x + Math.cos(b) * w * s, (3.7 + h * 4.3) * s, z + Math.sin(b) * w * s, (1.75 - h * 0.55) * s, tone + (r() - 0.5) * 0.3]); }
  }
  const g = new THREE.SphereGeometry(1, low || phone ? 8 : 14, low || phone ? 6 : 10), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const w = 1 + 0.16 * Math.sin(v.x * 7 + v.y * 3) * Math.sin(v.y * 8 + v.z * 5) + 0.09 * Math.sin(v.z * 17 + v.x * 13) * Math.sin(v.y * 19); p.setXYZ(i, v.x * w, v.y * w * 0.86, v.z * w); }
  // Laub: Rauschen färbt die Blätter und franst den Umriss aus, statt jedes Blatt zu modellieren
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.4 }); mat.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = (instanceMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vL; float lh(vec3 p){ p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float ln(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(mix(lh(i), lh(i+vec3(1,0,0)), f.x), mix(lh(i+vec3(0,1,0)), lh(i+vec3(1,1,0)), f.x), f.y), mix(mix(lh(i+vec3(0,0,1)), lh(i+vec3(1,0,1)), f.x), mix(lh(i+vec3(0,1,1)), lh(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float leafy = ln(vL * 5.5) * 0.6 + ln(vL * 13.0) * 0.4; if (dot(normalize(vNormal), normalize(vViewPosition)) < leafy * 0.85 - 0.08) discard;
      diffuseColor.rgb *= 0.35 + leafy * 1.35;`); };
  const leaf = new THREE.InstancedMesh(g, mat, blobs.length), wood = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.28, 5, 7), new THREE.MeshStandardMaterial({ color: 0x4a3526, roughness: 1 }), trunks.length);
  blobs.forEach(([x, y, z, s, t], i) => { o.position.set(x, y, z); o.rotation.set(t * 9, t * 23, 0); o.scale.setScalar(s); o.updateMatrix(); leaf.setMatrixAt(i, o.matrix); leaf.setColorAt(i, c.setHSL(0.235 + t * 0.06, 0.45, 0.13 + t * 0.07)); });
  trunks.forEach(([x, z, s], i) => { o.position.set(x, 2.4 * s, z); o.rotation.set(0, 0, 0); o.scale.setScalar(s); o.updateMatrix(); wood.setMatrixAt(i, o.matrix); });
  leaf.frustumCulled = wood.frustumCulled = false; scene.add(leaf, wood);
}

function city(scene) {
  const r = dice(5), n = 110, tex = canvas(256, 512, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); for (let y = 6; y < h - 4; y += 9) for (let x = 5; x < w - 4; x += 8) if (r() < 0.22) { g.fillStyle = r() < 0.75 ? '#ffcf8a' : '#cfe0ff'; g.globalAlpha = 0.2 + r() * 0.8; g.fillRect(x, y, 3, 4); } });
  tex.colorSpace = THREE.SRGBColorSpace; const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
  const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x352c3c, roughness: 0.9, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.75 }), n), o = new THREE.Object3D();
  for (let i = 0; i < n; i++) { const a = (i + r()) / n * 6.283, d = 150 + r() * 75, h = 9 + r() ** 3 * 34; o.position.set(Math.cos(a) * d * 1.12, 0, Math.sin(a) * d); o.rotation.y = -a; o.scale.set(9 + r() * 10, h, 9 + r() * 11); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }
  m.frustumCulled = false; scene.add(m);
}

function rain(scene, low, time) {
  const n = low ? 700 : 2200, pos = new Float32Array(n * 6), end = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const x = (Math.random() - 0.5) * 84, y = Math.random() * 18, z = (Math.random() - 0.5) * 60; pos.set([x, y, z, x, y, z], i * 6); end[i * 2 + 1] = 1; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('tip', new THREE.BufferAttribute(end, 1));
  const m = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: time },
    vertexShader: 'attribute float tip; uniform float uTime; varying float a; void main(){ vec3 p = position; float s = 21.0 + fract(p.x * 3.7) * 7.0; p.y = mod(p.y - uTime * s, 18.0) + tip * 0.62; p.x += p.y * 0.07; a = tip; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); a = (0.06 + 0.24 * tip) * smoothstep(1.0, 4.0, gl_Position.w); }',
    fragmentShader: 'varying float a; void main(){ gl_FragColor = vec4(0.72, 0.8, 0.95, a); }' }));
  m.frustumCulled = false; m.renderOrder = 3; scene.add(m);
}

/** Videowände hinter beiden Toren: Logo, nach einem Tor der Jubel. */
function screens(scene, wall, { rows, roof }) {
  const dark = new THREE.MeshStandardMaterial({ color: 0x141926, roughness: 0.6, metalness: 0.4 }), top = 1.2 + rows * RISE, x0 = L + 5 + rows * DEPTH - (roof ? 1.1 : -0.8), y = roof ? top + 2.05 : top + 3.6;
  for (const s of [-1, 1]) {
    const g = new THREE.Group(); g.position.set(s * x0, y, s * 10.6); g.rotation.y = -s * Math.PI / 2; g.add(box(9.9, 3.1, 0.35, dark, 0, 0, -0.2)); if (!roof) for (const z of [-3.6, 3.6]) g.add(box(0.35, y, 0.35, dark, z, -y / 2, -0.35));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 2.8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 1.2, 1.2) })); m.material.map = wall.tex; g.add(m); scene.add(g);
  }
}
function wallScreen() {
  let old = ''; const w = { tex: canvas(960, 280, () => {}) }; w.tex.colorSpace = THREE.SRGBColorSpace;
  const F = "'Bahnschrift','Arial Narrow',sans-serif";
  w.draw = i => {
    const key = JSON.stringify(i ?? 0); if (key === old) return; old = key; const g = w.tex.image.getContext('2d'), bg = g.createLinearGradient(0, 0, 960, 280); bg.addColorStop(0, '#050b22'); bg.addColorStop(0.5, '#0c2160'); bg.addColorStop(1, '#050b22'); g.fillStyle = bg; g.fillRect(0, 0, 960, 280); g.textBaseline = 'middle'; g.textAlign = 'center';
    if (!i) { g.font = `italic 900 128px ${F}`; g.textAlign = 'left'; const a = g.measureText('KICK').width, b = g.measureText('ARENA').width, x = 480 - (a + b) / 2; g.fillStyle = '#fff'; g.fillText('KICK', x, 146); g.fillStyle = '#c8ff3d'; g.fillText('ARENA', x + a, 146); }
    else {      // Tor: Vereinsfarbe und Jubel. Den Spielstand zeigt allein die Anzeige oben im Bild.
      g.fillStyle = i.c; g.globalAlpha = 0.85; g.fillRect(0, 0, 960, 280); g.globalAlpha = 1; g.fillStyle = 'rgba(4,8,24,.55)'; for (let k = -2; k < 9; k++) { g.beginPath(); g.moveTo(k * 130, 280); g.lineTo(k * 130 + 150, 0); g.lineTo(k * 130 + 195, 0); g.lineTo(k * 130 + 45, 280); g.fill(); }
      g.fillStyle = '#fff'; g.font = `italic 900 170px ${F}`; g.fillText('TOR!', 480, 122); g.fillStyle = '#c8ff3d'; g.font = `700 54px ${F}`; g.fillText(i.n, 480, 232, 860);
    }
    w.tex.needsUpdate = true;
  }; w.draw(null); return w;
}

/** Eckfahnen */
function flags(scene) {
  const pole = new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: 0.5 }), cloth = new THREE.MeshStandardMaterial({ color: 0xb4ee1c, roughness: 0.8, side: THREE.DoubleSide });
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.25, 8), pole); p.position.set(x * (L - 0.06), 0.625, z * (W - 0.06)); p.castShadow = true;
    const g = new THREE.PlaneGeometry(0.42, 0.3, 6, 1); for (let i = 0; i < g.attributes.position.count; i++) g.attributes.position.setZ(i, Math.sin((g.attributes.position.getX(i) + 0.21) * 13) * 0.035); g.translate(0.21, 0, 0); g.computeVertexNormals();
    const f = new THREE.Mesh(g, cloth); f.position.set(p.position.x, 1.1, p.position.z); f.rotation.y = x > 0 ? Math.PI - z * 0.5 : z * 0.5; f.castShadow = true; scene.add(p, f);
  }
}

export function buildStadium(scene, quality) {
  const low = quality === 'low', phone = quality === 'auto', heaven = sky(scene), turf = pitch(scene), nets = goals(scene), ads = boards(scene, phone), wall = wallScreen(), joy = [0.1, 0.1], time = { value: 0 };
  let crowd = null, group = null; flags(scene);
  return {
    board: wall.draw,                                          // Videowände: { n, c } = Tor für Team n in Farbe c, null = Logo
    near: ads.near,                                            // Glaswand vor der TV-Kamera
    /** Tauscht die Kulisse aus. Rasen, Tore und Banden bleiben und bekommen nur andere Farben. */
    change(look) {
      if (group) { group.removeFromParent(); group.traverse(o => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { if (m.map !== wall.tex) m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); } o.dispose?.(); }); }
      group = new THREE.Group(); scene.add(group); heaven.set(look.sky, look.key[2]); turf(look.pitch);
      crowd = stands(group, (low ? 0.35 : 0.82) * look.stands.density, phone, look.stands);
      if (look.flood && !look.stands.roof) floodlights(group); if (!look.trees) screens(group, wall, look.stands); if (look.trees) trees(group, low, phone); if (look.city) city(group); if (look.rain) rain(group, low || phone, time); fuse(group);
    },
    joy(team, v) { if (team < 0) { joy[0] = Math.max(joy[0], v); joy[1] = Math.max(joy[1], v); } else joy[team] = Math.max(joy[team], v); },
    thin: f => crowd.thin(f),                                  // Anteil der gezeichneten Zuschauer
    fans: (...kits) => crowd.fans(...kits),
    get mood() { return Math.max(joy[0], joy[1]); },
    netHit(ball, power) { const n = nets[ball.x > 0 ? 1 : 0]; n.set(ball.x, ball.y, ball.z, Math.min(0.75, power)); },
    update(dt) {
      time.value += dt; heaven.time.value += dt; crowd.uniforms.uTime.value += dt; for (const k of [0, 1]) joy[k] = Math.max(0.1, joy[k] - dt * 0.16); crowd.uniforms.uJoy.value.set(joy[0], joy[1]);
      for (const n of nets) n.w *= Math.exp(-dt * 2.6);
      for (const t of ads) t.offset.x = (t.offset.x + dt * 0.012) % 1;
    },
  };
}
