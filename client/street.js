// Straßenplatz: Belag, Mauer, Häuser, Requisiten und ein paar Leute am Zaun. Formen aus Blender (art/pipeline/street.py), Farben von hier.
// Gegenstück zu buildArena (Stadien) und buildGround (Training). Maße immer aus shared/street.js, nie aus core.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { STREET, ZONE } from '../shared/street.js';
import { ASSET_V, FONT } from './figure.js';
import { canvas, dice } from './arena.js';
import { buildCrowd } from './crowd.js';

const { L, W, GW, GH, GD } = STREET, NEAR = 8.5;
let geo = null, job = null;
/** Erst laden, wenn jemand auf die Straße will: Der Start des Spiels bleibt gleich schnell. */
export const loadStreet = () => job ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(new URL(`./assets/street.glb?v=${ASSET_V}`, import.meta.url).href).then(m => { const g = {}; m.scene.traverse(o => { if (o.isMesh) { const [a, b] = o.name.split('_'); (g[a] ??= {})[b] = o.geometry; } }); geo = g; }).catch(e => { job = null; throw e; });
export const streetReady = () => !!geo;

const std = (color, roughness = 0.9, metalness = 0, more) => new THREE.MeshStandardMaterial({ color, roughness, metalness, vertexColors: true, ...more });
/** Putz mit Flecken und Regenspuren aus derselben Nachschlagetextur wie der Rasen */
function plaster(color, noise, more) {
  const m = std(color, 0.95, 0, { envMapIntensity: 0.6, ...more });
  m.onBeforeCompile = s => {
    s.uniforms.uNoise = { value: noise }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D uNoise; float vn(vec2 p){ return texture2D(uNoise, p / 64.0).r; }').replace('#include <color_fragment>', `#include <color_fragment>
      vec2 q = vec2(vW.x + vW.z, vW.y); float run = vn(vec2(q.x * 3.0, q.y * 0.35)), big = vn(q * 0.8), fine = vn(q * 7.0); diffuseColor.rgb *= 0.74 + 0.22 * big + 0.12 * fine + 0.10 * run;
      float bare = smoothstep(0.74, 0.80, vn(q * 0.55 + 9.0) * 0.7 + fine * 0.3); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.30, 0.25) * (0.7 + 0.5 * fine), bare * 0.75);`);
  }; m.customProgramCacheKey = () => 'putz'; return m;
}

/** Steht die Kamera außerhalb des Platzes, verschwindet weich gerastert, was dort direkt vor ihr steht (Zaun, Mauer, Pflanzen). Sonst wäre vor dem eigenen Tor nichts zu sehen. */
function clear(m) {
  const old = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    old.call(m, s, r); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vC;').replace('#include <project_vertex>', `#include <project_vertex>
      vec4 cw = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
      cw = instanceMatrix * cw;
      #endif
      vC = (modelMatrix * cw).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (abs(cameraPosition.x) > ${(L - 0.3).toFixed(1)} || abs(cameraPosition.z) > ${(W - 0.3).toFixed(1)}) { float gone = distance(vC, cameraPosition) - fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)))) * 1.6; if (gone < ${NEAR.toFixed(1)}) discard; }`);
  }; m.customProgramCacheKey = () => key + 'frei'; return m;
}

/** Bemalter Boden: Asphalt mit abgenutzter Farbe, ringsum Gehwegplatten und Straße */
function floor(group, noise) {
  const PW = 44, PH = 28, px = 46;
  const paint = canvas(PW * px, PH * px, (g, w, h) => {
    const X = v => (v + PW / 2) * px, Z = v => (v + PH / 2) * px, disc = (x, z, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(X(x), Z(z), r * px, 0, 7); g.fill(); }, ring = (x, z, r, a = 0, b = 7) => { g.beginPath(); g.arc(X(x), Z(z), r * px, a, b); g.stroke(); };
    g.clearRect(0, 0, w, h); g.save(); g.beginPath(); g.rect(X(-L), Z(-W), 2 * L * px, 2 * W * px); g.clip();
    g.fillStyle = '#1d5f8a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#174a78'; for (const s of [-1, 1]) for (const k of [0, 1, 2]) { const a = 4.2 + k * 3.6; g.beginPath(); g.moveTo(X(s * a), Z(-W)); g.lineTo(X(s * (a + 1.8)), Z(-W)); g.lineTo(X(s * (a - 3)), Z(W)); g.lineTo(X(s * (a - 4.8)), Z(W)); g.fill(); }
    for (const s of [-1, 1]) { disc(s * L, 0, ZONE, '#e8742e'); disc(s * L, 0, 5.2, '#f0b53a'); disc(s * L, 0, 2.7, '#1d5f8a'); }
    disc(0, 0, 4.1, '#e8742e'); disc(0, 0, 3.1, '#f0b53a'); disc(0, 0, 2.05, '#174a78');
    g.strokeStyle = g.fillStyle = '#f2efe4'; g.lineWidth = 0.13 * px; g.strokeRect(X(-L + 0.35), Z(-W + 0.35), (2 * L - 0.7) * px, (2 * W - 0.7) * px); g.beginPath(); g.moveTo(X(0), Z(-W)); g.lineTo(X(0), Z(W)); g.stroke(); ring(0, 0, 4.1); for (const s of [-1, 1]) ring(s * L, 0, ZONE);
    g.font = `italic 900 ${1.7 * px}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.save(); g.translate(X(0), Z(0)); g.fillStyle = '#c8ff3d'; g.fillText('KA', -0.1 * px, 0.12 * px); g.restore(); g.restore();
  });
  paint.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, envMapIntensity: 0.6 }); m.onBeforeCompile = s => {
    s.uniforms.uNoise = { value: noise }; s.uniforms.uPaint = { value: paint };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D uNoise, uPaint; float vn(vec2 p){ return texture2D(uNoise, p / 64.0).r; }').replace('#include <map_fragment>', `
      vec2 q = vW.xz; float px = max(length(dFdx(q)), length(dFdy(q))), soft = max(0.012, px), near_ = smoothstep(0.10, 0.02, px);
      float big = vn(q * 0.33), mid = vn(q * 1.9 + 7.0), fine = vn(q * 13.0), grit = vn(q * 41.0);
      vec3 tar = vec3(0.115, 0.115, 0.12) * (0.72 + 0.4 * big + 0.22 * mid + near_ * (0.42 * fine + 0.36 * grit - 0.38));
      float vein = abs(vn(q * 0.42 + 3.0) - 0.5 + (vn(q * 3.7) - 0.5) * 0.10), crack = smoothstep(0.010 + px * 0.25, 0.002, vein) * smoothstep(0.35, 0.6, vn(q * 0.21 + 40.0)); tar *= 1.0 - 0.62 * crack;
      vec4 c = texture2D(uPaint, vec2((q.x + ${PW / 2}.0) / ${PW}.0, 1.0 - (q.y + ${PH / 2}.0) / ${PH}.0));
      float worn = smoothstep(0.50, 0.86, vn(q * 0.62 + 17.0) * 0.55 + vn(q * 2.8) * 0.30 + fine * 0.22) * 0.72; worn = max(worn, 0.55 * smoothstep(2.6, 0.3, length(q - vec2(sign(q.x) * ${(L - 1.4).toFixed(1)}, 0.0)))); worn = max(worn, crack * 0.8);
      vec3 col = mix(tar, c.rgb * (0.66 + 0.26 * mid + 0.16 * fine), c.a * (1.0 - worn));
      vec2 rim = vec2(${L}.0, ${W}.0) - abs(q); float e = -min(rim.x, rim.y);
      if (e > 0.0) {      // draußen: Gehwegplatten, dahinter Straße, vor den Häusern wieder Gehweg
        vec2 slab = q / vec2(0.8, 0.8); slab.x += 0.5 * mod(floor(slab.y), 2.0); vec2 f = abs(fract(slab) - 0.5); vec3 pave = vec3(0.34, 0.31, 0.27) * (0.68 + 0.36 * vn(floor(slab) * 5.3 + 2.0) + 0.24 * mid) * (1.0 - 0.5 * smoothstep(0.462 - soft, 0.485, max(f.x, f.y)) * near_);
        float road = smoothstep(-soft, soft, e - 2.3) * smoothstep(soft, -soft, max(abs(q.x) - ${(L + 7.3).toFixed(1)}, -q.y - ${(W + 4.6).toFixed(1)})); col = mix(pave, tar * 1.12, road); col *= 0.55 + 0.45 * smoothstep(0.0, 0.7, e);
      } else col *= 0.66 + 0.34 * smoothstep(0.0, 0.9, -e);
      diffuseColor.rgb = col;`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(0.94 - c.a * (1.0 - worn) * 0.16 * step(e, 0.0), 0.05, 1.0);');
  };
  const p = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), m); p.rotation.x = -Math.PI / 2; p.receiveShadow = true; group.add(p); paint.anisotropy = 16; group.userData.paint = paint;
}

/** Wandbilder und Werbung mit eigenen Texten, flach vor der Mauer */
function murals(group) {
  const t = canvas(2048, 128, (g, w, h) => { g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; const words = [['KICK ARENA', '#c8ff3d', '#0b1f58'], ['BOLZPLATZ', '#f0b53a', '#8a2f14'], ['WER FÜNF HAT, GEWINNT', '#ffffff', '#1d5f8a'], ['KEIN FOUL, KEIN PFIFF', '#ff7a45', '#23172e']]; words.forEach(([s, c, b], i) => { const x = (i + 0.5) * w / 4; g.save(); g.translate(x, h / 2); g.transform(1, 0, -0.18, 1, 0, 0); g.font = `900 92px ${FONT}`; const k = Math.min(1, 440 / g.measureText(s).width); g.scale(k, 1); g.lineJoin = 'round'; g.lineWidth = 20; g.strokeStyle = b; g.strokeText(s, 0, 4); g.fillStyle = c; g.fillText(s, 0, 4); g.restore(); }); });
  t.colorSpace = THREE.SRGBColorSpace; const mat = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }); clear(mat);
  const at = (part, x, z, ry, len = 5.6) => { const g = new THREE.PlaneGeometry(len, 0.78), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setX(i, (part + uv.getX(i)) / 4); const m = new THREE.Mesh(g, mat); m.position.set(x, 0.46, z); m.rotation.y = ry; group.add(m); };
  const Q = 0.08;      // knapp vor den Pfeilern
  at(0, -9.6, -W + Q, 0); at(2, 0, -W + Q, 0, 6); at(1, 9.6, -W + Q, 0); for (const s of [-1, 1]) { at(s > 0 ? 3 : 0, s * (L - Q), -6, -s * Math.PI / 2); at(1, s * (L - Q), 6, -s * Math.PI / 2); }
}

const COATS = [0xd8432f, 0x2a6fb8, 0xf2f0ea, 0x2f8f5b, 0xe8a52a, 0x23262e, 0x7a4fa3, 0x4fb3c4, 0xd96a9a], LEGS = [0x24385c, 0x15171d, 0x8a7a5c, 0x3a4a66, 0xb9b2a2];
export function buildStreet(group, look, { low, phone, noise }) {
  floor(group, noise); const dark = { near: null };
  const M = { mauer: plaster(0xb9b2a6, noise, { vertexColors: false }), krone: std(0x8f8b84), pfeiler: plaster(0xa39c90, noise), zaun: std(0x2c6b4a, 0.5, 0.5), rahmen: std(0xeceae2, 0.6), stange: std(0x9aa3ad, 0.45, 0.6), fenster: std(0x22303e, 0.15, 0.6), licht: std(0xe6b878, 0.4, 0, { emissive: 0xffa94d, emissiveIntensity: 0.35 }), sims: std(0xddd5c4), laden: std(0x2f6f78, 0.8), sockel: std(0x7d776d), putz: std(0xcbbfa8), ziegel: std(0xa4502f, 0.9), ziegelwand: std(0x9a5a41), tank: std(0x3f7fb5, 0.6), stahl: std(0x8c949d, 0.5, 0.6), gelaender: std(0x23282e, 0.5, 0.6), kasten: std(0xb0603a), gruen: std(0x3f7a2a, 0.85, 0, { side: THREE.DoubleSide }), geraet: std(0xd9dad6, 0.6), weiss: std(0xf0eee6, 0.7), rollo: std(0x7f8b93, 0.55, 0.5), bordstein: std(0xa8a49b), kabel: std(0x15161a, 0.7), lampe: std(0xffe2b0, 0.4, 0, { emissive: 0xffd08a, emissiveIntensity: 0.6 }), orange: std(0xe8501c, 0.55), holz: std(0x9b6b3e, 0.85), sack: std(0x17191d, 0.4), tonne: std(0x2c6b4a, 0.6), markise0: std(0xc63d2e, 0.8), markise1: std(0x2f7d52, 0.8), tuer0: std(0x2b5f8f, 0.7), tuer1: std(0x7a3b22, 0.7),
    ...Object.fromEntries([0xe2a13c, 0xd2694a, 0x5fa3a8, 0xe6d3a8, 0xc9803a, 0x86a96a].map((c, i) => ['fassade' + i, plaster(c, noise, { vertexColors: false })])) };      // große Flächen: Ihre Ecken stecken in Pfeilern und Nachbarhäusern, die Verschattung gälte sonst für die ganze Wand
  for (const [n, m] of Object.entries(M)) if (n !== 'rahmen' && n !== 'stange') clear(m);      // die Tore bleiben immer sichtbar
  const o = new THREE.Object3D(), put = (parts, at, cast = true) => { for (const [n, g] of Object.entries(parts)) { const m = new THREE.InstancedMesh(g, M[n] || M.stahl, at.length); at.forEach(([x, z, ry = 0, s = 1], i) => { o.position.set(x, 0, z); o.rotation.set(0, ry, 0); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = true; group.add(m); } };
  const flat = new THREE.Mesh(new THREE.BufferGeometry()); let crowd = { thin() {}, dress() {}, all() {}, update() {}, uniforms: { uTime: { value: 0 }, uJoy: { value: new THREE.Vector2() } } };
  if (geo) {
    for (const [n, g] of Object.entries(geo.platz)) { const m = new THREE.Mesh(g, M[n] || M.stahl); m.castShadow = m.receiveShadow = true; group.add(m); }
    dark.near = new THREE.Group(); for (const [n, g] of Object.entries(geo.nah)) { const m = new THREE.Mesh(g, M[n]); m.castShadow = m.receiveShadow = true; dark.near.add(m); } group.add(dark.near);
    put(geo.tor, [[L, 0, 0], [-L, 0, Math.PI]]); const P = Math.PI, far = -(W + 1.5);
    put(geo.laterne, [[-13, -(W + 2.0)], [1.5, -(W + 2.0)], [14, -(W + 2.0)], [-(L + 2), -9, P / 2], [L + 2, 9, -P / 2]]); put(geo.poller, [[-(L + 1.3), W + 1.6], [L + 1.2, W + 1.4], [L + 3.4, -(W + 1.4)], [-(L + 3.2), -(W + 2.2)], [L + 2.6, 4.2]]);
    put(geo.bank, [[-6.4, far - 0.2], [7.2, far - 0.2], [-(L + 1.7), 4.6, P / 2], [L + 1.7, -6.2, -P / 2]]); put(geo.kiste, [[-3.6, far - 0.3, 0.3], [-3.0, far - 0.8, 0.1], [10.2, far - 0.2, 0.5], [L + 1.8, -3.6, 0.2], [-(L + 1.6), 8, 1.2]]);
    put(geo.sack, [[-15.6, far - 0.4], [-15.0, far - 0.9, 1, 0.8], [L + 2.2, 7.4, 2], [-(L + 2.4), -4.4, 1]]); put(geo.tonne, [[-16.6, far - 0.5, 0.1], [-(L + 2.2), -6, P / 2], [16.2, far - 0.7, -0.1]]); put(geo.palme, [[-9.8, far - 0.6, 0, 1.2], [4.4, far - 0.7, 1, 1.35], [12.2, far - 0.6, 2, 1.1], [L + 2, 1.8, 0, 1.2], [-(L + 2), 1.4, 2, 1.3]]);
    murals(group);
    // Nachbarn am Zaun: dieselben Figuren wie im Stadion, nur wenige
    const r = dice(23), pick = l => l[Math.floor(r() * l.length)], people = [], c = h => new THREE.Color(h), add = (x, z, yaw, y = 0, calm) => { people.push({ x, y, z, yaw: yaw + (r() - 0.5) * 0.5, who: Math.floor(r() * 10), calm: calm || pick(['steh', 'arme', 'steh', 'klatsch', 'handy']), wild: pick(['jubel', 'klatsch', 'faust', 'jubel']), top: c(pick(COATS)), leg: c(pick(LEGS)), team: c(0xe6e8ec), hair: r(), scale: 0.95 + r() * 0.09, seed: r(), side: r() < 0.5 ? 0 : 1, shade: 1, rank: r() * 0.5, fan: r() < 0.3 ? [r() < 0.5 ? 0 : 1, r()] : null }); };
    for (let x = -L + 1; x < L; x += low ? 3.2 : 1.5) if (r() < 0.8) add(x + r(), -(W + 0.75 + r() * 0.5), 0); for (const s of [-1, 1]) for (let z = -W + 1; z < W; z += low ? 3 : 1.7) if (Math.abs(z) > GW + 1 && r() < 0.62) add(s * (L + 0.8 + r() * 0.4), z, -s * P / 2);
    for (let x = -L + 2; x < L; x += 3.4) if (r() < 0.55) add(x + r(), W + 0.8 + r() * 0.4, P);
    crowd = buildCrowd(group, people, low ? [5, 12] : phone ? [8, 9] : [14, 30], (x, z) => (Math.abs(x) > L - 0.3 || Math.abs(z) > W - 0.3 ? NEAR : 0));
  }
  flat.geometry.dispose(); const time = crowd.uniforms.uTime;
  return { crowd, hide: [], screen: null, top: look.top || 10, near: dark.near, fans(...kits) { crowd.dress(kits.map(k => { const main = new THREE.Color(k.jersey); return { main, dark: main.clone().multiplyScalar(0.55), second: new THREE.Color(k.second) }; })); }, update(dt, cam) { time.value += dt; if (cam && geo) crowd.update(cam); } };
}
export { GH, GD };
