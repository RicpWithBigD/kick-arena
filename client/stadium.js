// Stadion: Rasen, Tore mit beweglichem Netz, Banden, Himmel und Umgebung. Tribünen, Licht und Menschen: arena.js
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { L, W, GW, GH, GD } from '../shared/core.js';
import { ASSET_V, FONT } from './figure.js';
import { canvas, dice, shapes, loadArena, buildArena } from './arena.js';
import { buildGround } from './practice.js';
import { buildStreet } from './street.js';
import { STREET } from '../shared/street.js';

const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m; };

export const tex = {};
/** Rasen- und Balltexturen (tools/build_textures.py), Tribünen und Zuschauer (art/pipeline). Muss vor dem Stadion geladen sein. small: leichtere Zuschauer fürs Handy. */
export async function loadTextures(small = false) {
  const loader = new THREE.TextureLoader();
  await Promise.all([loadArena(n => new URL(`./assets/${n}?v=${ASSET_V}`, import.meta.url).href, small), ...['grass_c', 'grass_n', 'ball_c', 'ball_n'].map(async n => { const t = tex[n] ??= await loader.loadAsync(new URL(`./assets/${n}.webp?v=${ASSET_V}`, import.meta.url).href); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; if (n === 'ball_c') t.colorSpace = THREE.SRGBColorSpace; })]);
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
  const u = { uLines: { value: lines }, uNoise: { value: tex.noise }, uGrass: { value: tex.grass_c }, uBlade: { value: tex.grass_n }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uOut: { value: new THREE.Vector3() }, uApron: { value: new THREE.Vector3() }, uGlowA: { value: new THREE.Vector3() }, uWet: { value: 0 } };
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; uniform sampler2D uLines, uGrass, uBlade; uniform vec3 uTint, uOut, uApron, uGlowA; uniform float uWet;
      uniform sampler2D uNoise; float vn(vec2 p){ return texture2D(uNoise, p / 64.0).r; }`)
      .replace('#include <map_fragment>', `
      vec2 q = vW.xz; float px = max(length(dFdx(q)), length(dFdy(q)));
      vec2 q1 = q * 0.62, q2 = vec2(q.x * 0.809 - q.y * 0.588, q.x * 0.588 + q.y * 0.809) * 0.171;      // zweite, gedrehte Lage: keine sichtbaren Kacheln
      vec3 near1 = texture2D(uGrass, q1).rgb / 0.42, far1 = texture2D(uGrass, q2).rgb / 0.42; vec3 bl = texture2D(uBlade, q1).rgb;
      float big = vn(q * 0.35) * 0.6 + vn(q * 1.7) * 0.4, wob = (vn(q * 3.1) - 0.5) * 0.10;
      float soft = max(0.05, px * 1.2), stripe = smoothstep(-soft, soft, sin((q.x + wob) * 3.14159 / 3.0)), cross_ = smoothstep(-soft, soft, sin((q.y + wob) * 3.14159 / 3.0));
      vec3 toCam = normalize(cameraPosition - vW);
      float lane = vn(vec2(floor((q.x + wob) / 3.0) * 7.0 + 3.0, 11.0)) - 0.5, seam = smoothstep(0.05 + px, 0.02, abs(fract(q.x + wob) - 0.5) * -1.0 + 0.5) * smoothstep(0.22, 0.04, px);      // jede Bahn etwas anders, dazu die Radspuren des Mähers
      float lay = (stripe * 2.0 - 1.0) * toCam.x + (cross_ * 2.0 - 1.0) * toCam.z * 0.3;                  // gemähte Halme glänzen je nach Blickrichtung
      vec3 g = mix(vec3(0.035, 0.116, 0.012), vec3(0.063, 0.184, 0.018), stripe * 0.78 + cross_ * 0.22) * (1.0 + lay * 0.08 + lane * 0.16 - seam * 0.07);
      g *= 0.84 + big * 0.30; g = mix(g, g * vec3(1.22, 1.03, 0.74), vn(q * 0.8 + 31.0) * vn(q * 0.23 + 5.0) * 0.75); g = mix(g, g * vec3(0.82, 0.97, 1.05), smoothstep(0.45, 0.8, vn(q * 0.17 + 19.0)) * 0.6);      // trockenere und sattere Stellen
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
      float out_ = step(${W}.0, abs(q.y)) + step(${L}.0, abs(q.x)) * max(step(${GW.toFixed(1)}, abs(q.y)), step(${(L + GD + 0.25).toFixed(2)}, abs(q.x)));
      if (out_ > 0.5) {                                                                                   // farbiger Umlauf, dahinter Pflaster bis zur Tribüne
        float o_ = -edge, soft_ = max(px * 1.2, 0.012); vec3 run = uApron * (0.80 + 0.24 * vn(q * 7.0) + 0.16 * vn(q * 23.0)) * (0.92 + 0.16 * big);
        vec2 slab = abs(fract(q + 0.5) - 0.5); vec3 pave = uOut * (0.74 + 0.34 * vn(floor(q + 0.5) * 7.3) + 0.2 * vn(q * 5.0)) * (1.0 - 0.45 * smoothstep(0.02 + soft_, 0.02, min(slab.x, slab.y)) * smoothstep(0.35, 0.05, px));
        g = mix(run, pave, smoothstep(-soft_, soft_, o_ - 4.55)); g = mix(g, vec3(0.62, 0.66, 0.70), smoothstep(0.045 + soft_, 0.045, abs(o_ - 4.5)) * 0.9); g = mix(g, vec3(0.62, 0.66, 0.70), smoothstep(0.03 + soft_, 0.03, abs(o_ - 0.55)) * 0.75);
        float wallD = min(${(L + 7.4).toFixed(1)} - abs(q.x), ${(W + 5.8).toFixed(1)} - abs(q.y)); g *= (0.42 + 0.58 * smoothstep(0.0, 0.9, o_)) * (0.45 + 0.55 * smoothstep(0.0, 1.1, wallD));
      }
      diffuseColor.rgb = g;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (out_ < 0.5) { vec2 tilt = (bl.rg * 2.0 - 1.0) * 0.85 + vec2(stripe * 2.0 - 1.0, (cross_ * 2.0 - 1.0) * 0.4) * 0.07; normal = normalize((viewMatrix * vec4(tilt.x, 1.0, -tilt.y, 0.0)).xyz); }')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = out_ > 0.5 ? 0.72 : clamp(roughnessFactor - bl.b * 0.16, 0.05, 1.0);\nif (uWet > 0.0) { float pool = smoothstep(0.25, 0.85, vn(q * 0.4 + 7.0) * 0.55 + vn(q * 1.7) * 0.3 + vn(q * 6.0) * 0.15); roughnessFactor += uWet * (0.1 - 0.16 * pool); }');
  };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), mat); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; scene.add(m);
  return p => { u.uTint.value.set(...p.tint); u.uGlowA.value.set(...(p.glow || [0, 0, 0])); u.uOut.value.set(...p.out); u.uApron.value.set(...p.apron); u.uWet.value = p.rough < 0.6 ? 1 : 0; mat.roughness = p.rough; };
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

/** Netz eines Tors. F: Maße des Platzes, s: Seite (-1 oder 1). Rückgabe: wo und wie stark der Ball gerade ins Netz drückt. */
function hang(scene, { L, GW, GH, GD }, s) {
  const hit = { value: new THREE.Vector4(0, 0, 0, 0) }, B = s * (L + GD), mat = netMaterial(hit, s);
  const part = (w, h, x, y, z, rx, ry, sagN, sagY) => {
    const g = new THREE.PlaneGeometry(w, h, Math.ceil(w * 5), Math.ceil(h * 5)), uv = g.attributes.uv, sag = new Float32Array(uv.count * 3);
    for (let i = 0; i < uv.count; i++) { const a = uv.getX(i), b = uv.getY(i), k = Math.sin(a * Math.PI) * Math.sin(b * Math.PI) ** 0.8, fold = Math.sin(a * w * 5.1) * 0.02 * Math.sin(b * Math.PI); sag[i * 3 + 1] = sagY * k; sag[i * 3 + 2] = sagN * k + fold; uv.setXY(i, a * w, b * h); }
    g.setAttribute('sag', new THREE.BufferAttribute(sag, 3)); const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); scene.add(m);
  };
  part(2 * GW, GH, B, GH / 2, 0, 0, Math.PI / 2, s * 0.09, -0.05);
  for (const z of [-GW, GW]) part(GD, GH, s * (L + GD / 2), GH / 2, z, 0, 0, Math.sign(z) * 0.05, 0);
  part(GD, 2 * GW, s * (L + GD / 2), GH, 0, -Math.PI / 2, 0, -0.10, 0);
  return hit.value;
}

function goals(scene) {
  const part_ = shapes('tor'), nets = [], look = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness, vertexColors: true });
  const mats = { tor: new THREE.MeshPhysicalMaterial({ color: 0xf6f8fa, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2, emissive: 0x23262b }), alu: look(0xb9c1cb, 0.4, 0.5), huelse: look(0xe8ecf0, 0.5), gewicht: look(0x16203a, 0.7), tornaht: look(0x8b95a3, 0.5) };
  for (const s of [-1, 1]) {
    const X = s * L;
    for (const [n, g] of Object.entries(part_)) { const m = new THREE.Mesh(g, mats[n]); m.position.x = X; m.rotation.y = s > 0 ? 0 : Math.PI; m.castShadow = n === 'tor'; m.receiveShadow = true; scene.add(m); }
    nets.push(hang(scene, { L, GW, GH, GD }, s));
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
      g.font = `italic 800 100px ${FONT}`; const m = Math.min(1, (a - 190) / g.measureText(t).width); g.translate(x + a / 2, h / 2 + 3); g.scale(m, 1); const [l, r] = t === 'KICK ARENA' && !k ? ['KICK ', 'ARENA'] : [t, '']; const wl = g.measureText(l).width, wr = g.measureText(r).width; g.textAlign = 'left'; g.fillStyle = k ? '#071233' : '#ffffff'; g.fillText(l, -(wl + wr) / 2, 0); g.fillStyle = '#c8ff3d'; g.fillText(r, (wl - wr) / 2, 0); g.restore();
    });
    g.fillStyle = 'rgba(0,0,10,.16)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);      // Leuchtpunktzeilen
  });
  tex.wrapS = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
  // Im Training: schlichte Bande ohne Werbung
  const plain = canvas(2048, 64, (g, w, h) => { g.fillStyle = '#14301f'; g.fillRect(0, 0, w, h); g.fillStyle = '#c8ff3d'; g.fillRect(0, 0, w, 5); g.font = `italic 800 40px ${FONT}`; g.textBaseline = 'middle'; g.textAlign = 'center'; for (let i = 0; i < 4; i++) { g.globalAlpha = 0.85; g.fillText('KICK ARENA', i * 512 + 128, h / 2 + 5); g.globalAlpha = 0.35; g.fillText('TRAINING', i * 512 + 384, h / 2 + 5); } }); plain.colorSpace = THREE.SRGBColorSpace; plain.wrapS = THREE.RepeatWrapping;
  const faces = [], mats = [], frame = new THREE.MeshStandardMaterial({ color: 0x1a2133, roughness: 0.5, metalness: 0.5 }), glass = new THREE.MeshBasicMaterial({ color: 0x9fc6ff, transparent: true, opacity: 0.02, side: THREE.DoubleSide, depthWrite: false });
  const wall = (len, x, z, ry, bottom = 0) => {
    const t = tex.clone(); t.repeat.x = len / 42; t.needsUpdate = true; mats.push(t);
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
    if (!bottom) { const p = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.82), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.15, 1.15, 1.15) })); faces.push([p.material, t, len]); p.position.set(0, 0.45, 0.075); g.add(p, box(len, 0.95, 0.13, frame, 0, 0.475, 0)); }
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
  mats.plain = on => { for (const [m, t, len] of faces) { const old = m.map; if (on) { m.map = plain.clone(); m.map.repeat.x = len / 26; m.map.needsUpdate = true; } else m.map = t; m.color.setScalar(on ? 0.62 : 1.15); if (old !== t && old !== m.map) old.dispose(); } };
  return mats;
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
  root.traverse(o => { if (!o.isMesh || o.isInstancedMesh || o.geometry.isInstancedBufferGeometry || o.children.length || Array.isArray(o.material) || o.material.transparent) return; const k = [o.material.uuid, o.castShadow, o.receiveShadow].join(); if (!sets.has(k)) sets.set(k, []); sets.get(k).push(o); });
  for (const l of sets.values()) {
    if (l.length < 2) continue;
    const m = new THREE.Mesh(mergeGeometries(l.map(o => { const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.clearGroups(); return g.applyMatrix4(back.clone().multiply(o.matrixWorld)); })), l[0].material); m.castShadow = l[0].castShadow; m.receiveShadow = l[0].receiveShadow;
    for (const o of l) { o.removeFromParent(); o.geometry.dispose(); } root.add(m);
  }
}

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
function screens(scene, wall, [x0, y, legs]) {
  const dark = new THREE.MeshStandardMaterial({ color: 0x141926, roughness: 0.6, metalness: 0.4 });
  for (const s of [-1, 1]) {
    const g = new THREE.Group(); g.position.set(s * x0, y, 0); g.rotation.y = -s * Math.PI / 2; g.add(box(9.9, 3.1, 0.35, dark, 0, 0, -0.2)); for (const z of [-3.6, 3.6]) g.add(legs ? box(0.35, y, 0.35, dark, z, -y / 2, -0.35) : box(0.09, 2.2, 0.09, dark, z, 2.6, -0.2));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 2.8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 1.2, 1.2) })); m.material.map = wall.tex; g.add(m); scene.add(g);
  }
}
function wallScreen() {
  let old = ''; const w = { tex: canvas(960, 280, () => {}) }; w.tex.colorSpace = THREE.SRGBColorSpace;
  const F = FONT;
  w.draw = i => {
    const key = JSON.stringify(i ?? 0); if (key === old) return; old = key; const g = w.tex.image.getContext('2d'), bg = g.createLinearGradient(0, 0, 960, 280); bg.addColorStop(0, '#050b22'); bg.addColorStop(0.5, '#0c2160'); bg.addColorStop(1, '#050b22'); g.fillStyle = bg; g.fillRect(0, 0, 960, 280); g.textBaseline = 'middle'; g.textAlign = 'center';
    if (!i) { g.font = `italic 800 168px ${F}`; g.textAlign = 'left'; const a = g.measureText('KICK').width, b = g.measureText('ARENA').width, x = 480 - (a + b) / 2; g.fillStyle = '#fff'; g.fillText('KICK', x, 146); g.fillStyle = '#c8ff3d'; g.fillText('ARENA', x + a, 146); }
    else {      // Tor: Vereinsfarbe und Jubel. Den Spielstand zeigt allein die Anzeige oben im Bild.
      g.fillStyle = i.c; g.globalAlpha = 0.85; g.fillRect(0, 0, 960, 280); g.globalAlpha = 1; g.fillStyle = 'rgba(4,8,24,.55)'; for (let k = -2; k < 9; k++) { g.beginPath(); g.moveTo(k * 130, 280); g.lineTo(k * 130 + 150, 0); g.lineTo(k * 130 + 195, 0); g.lineTo(k * 130 + 45, 280); g.fill(); }
      g.fillStyle = '#fff'; g.font = `italic 800 200px ${F}`; g.fillText('TOR!', 480, 122); g.fillStyle = '#c8ff3d'; g.font = `700 54px ${F}`; g.fillText(i.n, 480, 232, 860);
    }
    w.tex.needsUpdate = true;
  }; w.draw(null); return w;
}

export function buildStadium(scene, quality) {
  const low = quality === 'low', phone = quality === 'auto', full = new THREE.Group(), heaven = sky(scene), turf = pitch(full), nets = goals(full), ads = boards(full, phone), wall = wallScreen(), joy = [0.1, 0.1], time = { value: 0 };
  let arena = null, group = null, small = null; scene.add(full);      // full: Rasen, Tore und Banden der Stadien · small: Netze auf der Straße
  return {
    board: wall.draw,                                          // Videowände: { n, c } = Tor für Team n in Farbe c, null = Logo
    get near() { return arena.near || ads.near; },             // Glaswand oder Zaun vor der TV-Kamera
    /** Tauscht die Kulisse aus. Rasen, Tore und Banden bleiben und bekommen nur andere Farben. */
    change(look) {
      if (group) { group.removeFromParent(); group.traverse(o => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { if (m.map !== wall.tex) m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); } o.dispose?.(); }); group.userData.paint?.dispose(); }
      group = new THREE.Group(); scene.add(group); heaven.set(look.sky, look.key[2]); turf(look.pitch);
      full.visible = !look.street; small = null; if (look.street) { arena = buildStreet(group, look, { low, phone, noise: tex.noise }); small = [-1, 1].map(s => hang(group, STREET, s)); arena.near?.removeFromParent(); fuse(group); if (arena.near) { fuse(arena.near); group.add(arena.near); } return; }
      ads.plain(!!look.ground); arena = look.ground ? buildGround(group, look) : buildArena(group, look, { low, phone, noise: tex.noise }); if (arena.screen) screens(group, wall, arena.screen); if (look.trees) trees(group, low, phone); if (look.city) city(group); if (look.rain) rain(group, low || phone, time); fuse(group);
    },
    joy(team, v) { if (team < 0) { joy[0] = Math.max(joy[0], v); joy[1] = Math.max(joy[1], v); } else joy[team] = Math.max(joy[team], v); },
    thin: f => arena.crowd.thin(f),                                  // Anteil der gezeichneten Zuschauer
    fans: (...kits) => arena.fans(...kits),
    /** Für die Spiegelungen: alle Zuschauer ringsum zeigen, Lichtkegel und Schein weglassen. */
    mirror(on) { for (const o of arena.hide) o.visible = !on; if (on) arena.crowd.all(); },
    get people() { return arena.crowd; },
    get mood() { return Math.max(joy[0], joy[1]); },
    netHit(ball, power) { const n = (small || nets)[ball.x > 0 ? 1 : 0]; n.set(ball.x, ball.y, ball.z, Math.min(0.75, power)); },
    update(dt, cam) {
      time.value += dt; heaven.time.value += dt; arena.update(dt, cam); for (const k of [0, 1]) joy[k] = Math.max(0.1, joy[k] - dt * 0.16); arena.crowd.uniforms.uJoy.value.set(joy[0], joy[1]);
      for (const n of small || nets) n.w *= Math.exp(-dt * 2.6);
      for (const t of ads) t.offset.x = (t.offset.x + dt * 0.012) % 1;
    },
  };
}
