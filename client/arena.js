// Stadion rund ums Feld: Tribünen, Dach, Strahler, Lichtkegel, Trainerbänke, Personal, Fahnen und Banner.
// Formen aus Blender (art/pipeline/stadium.py), Farben und Leuchten von hier. Figuren zeichnet crowd.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { L, W } from '../shared/core.js';
import { buildCrowd, loadCrowd } from './crowd.js';

export const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.anisotropy = 16; return t; };
export const dice = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };       // immer dieselbe Kulisse
let A = null;

export async function loadArena(url, small) {
  if (A) return; const [info, model] = await Promise.all([fetch(url('stadium.json')).then(r => { if (!r.ok) throw new Error('Stadion fehlt'); return r.json(); }), new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url('stadium.glb')), loadCrowd(url, small)]);
  const geo = {}; model.scene.traverse(o => { if (!o.isMesh) return; const [a, b] = o.name.split('_'); (geo[a] ??= {})[b] = o.geometry; }); A = { info, geo };
}
/** Teile eines Gegenstands: { Materialname: Geometrie }. */
export const shapes = n => A.geo[n];

/** Plätze einer Bauform: [x, y, z, Blickrichtung, Reihe]. Auch von den Tests benutzt. */
export function places(kind) {
  const out = [];
  for (const r of kind.runs) {
    if (!r[2]) { const [y, row, , x, z, dx, dz, ry, n] = r; for (let i = 0; i < n; i++) out.push([x + dx * i, y, z + dz * i, ry, row]); }
    else { const [y, row, , cx, cz, R, a, da, n] = r; for (let i = 0; i < n; i++) { const t = a + da * i, c = Math.cos(t), s = Math.sin(t); out.push([cx + c * R, y, cz + s * R, Math.atan2(-c, -s), row]); } }
  }
  return out;
}

const F = "'Barlow Condensed','Arial Narrow',sans-serif", LIME = '#c8ff3d';
const art = {
  /** Stehende Werbung an der Tribünenwand, nur eigene Texte. */
  front: () => canvas(2048, 96, (g, w, h) => { const t = [['KICK ARENA', '#0b2a86', '#fff'], ['FAIR PLAY', '#f2f5fa', '#0b1f58'], ['1 GEGEN 1', '#0b2a86', LIME], ['SPIELTAG', '#c8ff3d', '#071233'], ['KICK ARENA', '#0a1430', '#fff'], ['2 GEGEN 2', '#0b2a86', '#fff'], ['ANPFIFF', '#f2f5fa', '#0b1f58'], ['FREISTOSS-DUELL', '#0b2a86', LIME]], a = w / t.length; g.textAlign = 'center'; g.textBaseline = 'middle'; t.forEach(([s, b, c], i) => { g.fillStyle = b; g.fillRect(i * a, 0, a, h); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(i * a, 0, 2, h); g.fillStyle = c; g.font = `italic 900 50px ${F}`; g.fillText(s, (i + 0.5) * a, h / 2 + 3, a - 26); }); }),
  ribbon: () => canvas(2048, 64, (g, w, h) => { g.fillStyle = '#04081a'; g.fillRect(0, 0, w, h); g.font = `italic 900 46px ${F}`; g.textBaseline = 'middle'; for (let i = 0; i < 4; i++) { const x = i * 512; g.fillStyle = '#fff'; g.fillText('KICK', x + 40, h / 2 + 3); const k = g.measureText('KICK').width; g.fillStyle = LIME; g.fillText('ARENA', x + 40 + k, h / 2 + 3); g.fillStyle = '#2a62ff'; for (let j = 0; j < 5; j++) { g.globalAlpha = 1 - j * 0.17; g.beginPath(); g.moveTo(x + 330 + j * 32, h); g.lineTo(x + 352 + j * 32, h); g.lineTo(x + 376 + j * 32, 0); g.lineTo(x + 354 + j * 32, 0); g.fill(); } g.globalAlpha = 1; } g.fillStyle = 'rgba(0,0,8,.25)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1); }),
  /** Logen: warm beleuchtete Fenster mit Gästen */
  logen: () => canvas(1024, 64, (g, w, h) => { g.fillStyle = '#0a0d14'; g.fillRect(0, 0, w, h); const r = dice(11); for (let i = 0; i < 16; i++) { const x = i * 64 + 2, on = r(); if (on < 0.1) continue; const warm = on < 0.8, l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, warm ? '#ffe2b0' : '#dbe8ff'); l.addColorStop(1, warm ? '#a8703a' : '#5f7596'); g.globalAlpha = 0.5 + r() * 0.5; g.fillStyle = l; g.fillRect(x, 3, 60, h - 6); g.globalAlpha = 1; g.fillStyle = '#17120f'; for (let k = 0; k < 5; k++) if (r() < 0.6) { const q = x + 6 + r() * 48, y = 24 + r() * 8; g.beginPath(); g.arc(q, y, 4, 0, 7); g.fill(); g.fillRect(q - 6, y + 4, 12, 40); } g.fillRect(x + 29, 3, 2, h - 6); } }),
  banner: () => canvas(1024, 512, (g, w, h) => { g.textAlign = 'center'; g.textBaseline = 'middle'; [['KICK ARENA ULTRAS', '#0a0c12', LIME], ['IMMER LAUT · IMMER DA', '#f0f2f6', '#0b1f58'], ['BLOCK SIEBEN', '#0b2a86', '#fff'], ['EIN PLATZ · EIN BALL', '#0a0c12', '#fff']].forEach(([t, b, c], i) => { const y = i * h / 4; g.fillStyle = b; g.fillRect(0, y, w, h / 4); g.strokeStyle = c; g.globalAlpha = 0.6; g.lineWidth = 5; g.strokeRect(9, y + 9, w - 18, h / 4 - 18); g.globalAlpha = 1; g.fillStyle = c; g.font = `900 82px ${F}`; g.fillText(t, w / 2, y + h / 8 + 5, w - 60); }); }),
};
const lit = (t, k, u) => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.x = -1 / u; return new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(k, k, k) }); };

/** Beton mit Flecken, Schlieren und Fugen; Rauschen aus derselben Nachschlagetextur wie der Rasen. */
function concrete(color, noise, rough = 0.92) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, vertexColors: true, envMapIntensity: 0.7 });
  m.onBeforeCompile = s => {
    s.uniforms.uNoise = { value: noise }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D uNoise; float vn(vec2 p){ return texture2D(uNoise, p / 64.0).r; }').replace('#include <color_fragment>', '#include <color_fragment>\nvec2 q = vW.xz + vW.y * vec2(0.7, 1.3); diffuseColor.rgb *= 0.72 + 0.34 * vn(q * 0.9) + 0.22 * vn(q * 5.0);');
  };
  return m;
}

/** Stoff an einer Stange. Wind und Schwenken rechnet die Grafikkarte: position.x = Abstand vom Mast. */
function cloth(time, swing) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.6 });
  m.onBeforeCompile = s => {
    s.uniforms.uTime = time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying vec2 vF; varying float vK;').replace('#include <beginnormal_vertex>', `
      vF = uv; vK = fract(instanceMatrix[3].x * 3.7 + instanceMatrix[3].z * 5.3); float ph = vK * 6.283, len = position.x, a = len * 3.1 - uTime * (4.6 + vK) + ph, amp = 0.10 * min(len, 1.6); vec3 objectNormal = normalize(vec3(-amp * 3.1 * cos(a), 0.12 * sin(a), 1.0));`)
      .replace('#include <begin_vertex>', `vec3 transformed = position; transformed.z += amp * sin(a) + amp * 0.4 * sin(a * 1.7 + position.y * 2.0); transformed.y -= 0.05 * len * len;
      ${swing ? 'float w = 0.62 * sin(uTime * (1.5 + vK * 0.6) + ph), cw = cos(w), sw = sin(w); transformed.xy = mat2(cw, sw, -sw, cw) * transformed.xy; objectNormal.xy = mat2(cw, sw, -sw, cw) * objectNormal.xy;' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vF; varying float vK;').replace('#include <color_fragment>', `#include <color_fragment>
      ${swing ? 'float mark = vK < 0.34 ? step(abs(vF.y - 0.5), 0.17) : vK < 0.67 ? step(abs(vF.x - vF.y), 0.16) : step(0.5, vF.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78), mark);' : ''}`);
  };
  m.customProgramCacheKey = () => 'stoff' + swing; return m;
}
const sheetOf = (w, h, x0, y0, nx = 12, ny = 3) => new THREE.PlaneGeometry(w, h, nx, ny).translate(x0 + w / 2, y0, 0);

/** Lichtkegel der Strahler im Dunst. Nur die Rückseiten: halbe Füllkosten, und die Kamera darf im Kegel stehen. */
function beams(list, strength, len, wide) {
  const g = new THREE.CylinderGeometry(0.75, wide, len, 20, 1, true).translate(0, -len / 2, 0), o = new THREE.Object3D(), q = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0);
  const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, fog: false, uniforms: { uK: { value: strength * 2 } },
    vertexShader: `varying vec3 vN, vV; varying float vT; void main(){ vT = -position.y / ${len.toFixed(1)}; vec4 p = viewMatrix * instanceMatrix * vec4(position, 1.0); vN = normalize(mat3(viewMatrix) * mat3(instanceMatrix) * vec3(normal.x, 0.0, normal.z)); vV = p.xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: 'varying vec3 vN, vV; varying float vT; uniform float uK; void main(){ float d = length(vV), f = abs(dot(normalize(vN), vV / d)); float a = uK * f * f * f * f * pow(clamp(1.0 - vT, 0.0, 1.0), 1.7) * smoothstep(3.0, 16.0, d); gl_FragColor = vec4(vec3(0.30, 0.52, 1.0) * a, 1.0); }' }), list.length);
  list.forEach(([p, t], i) => { o.position.copy(p); o.quaternion.setFromUnitVectors(down, q.subVectors(t, p).normalize()); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.frustumCulled = false; m.renderOrder = 4; return m;
}
const glow = () => canvas(128, 128, g => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(225,238,255,.9)'); r.addColorStop(0.18, 'rgba(180,208,255,.32)'); r.addColorStop(0.5, 'rgba(150,190,255,.07)'); r.addColorStop(1, 'rgba(150,190,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });

const COATS = [[0x14161c, 5], [0x1c2a4c, 4], [0x3b4250, 3], [0x7d838c, 3], [0xe4e6ea, 3], [0xd8a414, 3], [0xd9591c, 3], [0x1d57c4, 3], [0xb51f22, 3], [0x1f6b45, 1.5], [0x2a8aa8, 1.5], [0x7a5a38, 2], [0xb79a72, 2], [0x6a2140, 1.5], [0xd6d13a, 1]], LEGS = [0x1b2a47, 0x24385c, 0x15171d, 0x15171d, 0x2e3138, 0x5c4c3a, 0x39424f];
const chooser = list => { const sum = list.reduce((s, c) => s + c[1], 0), cols = list.map(c => new THREE.Color(c[0])); return r => { let k = r * sum; for (let i = 0; i < list.length; i++) { k -= list[i][1]; if (k <= 0) return cols[i]; } return cols[0]; }; };

/** look: Eintrag aus client/venues.js. Rückgabe: Zuschauer, Uhrzeit und was in Spiegelungen fehlen soll. */
export function buildArena(group, look, { low, phone, noise }) {
  const S = look.stands, K = A.info.kinds[S.kind], G = A.geo[S.kind], time = { value: 0 }, hide = [], r = dice(41), o = new THREE.Object3D(), c = new THREE.Color(), moving = [], v3 = (...a) => new THREE.Vector3(...a);
  const std = (color, rough, metal = 0, more) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, vertexColors: true, ...more }), night = S.kind === 'arena';
  // ---- Materialien nach Namen aus Blender ----
  const M = {
    beton: concrete(S.concrete, noise), wand: concrete(S.wall, noise, 0.8), aussen: std(S.wall, 0.95), stahl: std(S.steel ?? 0x8d99ab, 0.45, 0.6), fach: std(0x6d7890, 0.5, 0.55), gelb: std(0xd8b21e, 0.7), gang: std(0x0b0d12, 1), dachoben: std(0x1a1f2a, 0.9), blende: std(0x39455c, 0.5, 0.4),
    dach: std(0x8b98a6, 0.7, 0.1, { emissive: 0x0f1a1c }), kante: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 1.55, 0.22) }), schild: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 1.1, 0.35) }), alu: std(0xc9d0d8, 0.32, 0.75), blau: std(0x0d2f8c, 0.55), leder: std(0x10131a, 0.42), teppich: std(0x1b2c55, 0.95), schwarz: std(0x15171b, 0.5), weiss: std(0xe8eaee, 0.5), rot: new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 0.05, 0.03) }), gelbgruen: std(0xb4ee1c, 0.6), gummi: std(0x1a1c20, 0.85), stange: std(0xf2f4f6, 0.4), glas: std(0x0a1022, 0.08, 0.3), plane: std(0x0e2a78, 0.7), planeinnen: std(0xdfe4ec, 0.8), strahler: std(0x2a303b, 0.5, 0.5),
    acryl: new THREE.MeshPhysicalMaterial({ color: 0xcfe2ff, roughness: 0.06, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }), licht: new THREE.MeshBasicMaterial({ color: look.flood ? new THREE.Color(8, 8.6, 9.8) : new THREE.Color(0.5, 0.52, 0.55) }),
  };
  M.front = new THREE.MeshStandardMaterial({ map: art.front(), roughness: 0.55, vertexColors: true, emissive: 0xffffff, emissiveIntensity: night ? 0.16 : 0.05 }); M.front.emissiveMap = M.front.map; M.front.map.flipY = false; M.front.map.colorSpace = THREE.SRGBColorSpace; M.front.map.wrapS = THREE.RepeatWrapping; M.front.map.repeat.x = -1 / 24;
  if (G.ribbon) { M.ribbon = lit(art.ribbon(), 1.15, 24); moving.push(M.ribbon.map); } if (G.logen) { M.logen = lit(art.logen(), 0.85, 40); M.logen2 = lit(art.logen(), 0.5, 26); }
  const add = (geo, mat, shadow) => { const m = new THREE.Mesh(geo, mat); m.receiveShadow = !!shadow; group.add(m); return m; };
  for (const [n, g] of Object.entries(G)) add(g, M[n]);
  /** Gegenstand mehrfach aufstellen: at = [[x, y, z, Drehung, Größe?], ...] */
  const put = (name, at, cast = false) => { for (const [n, g] of Object.entries(A.geo[name])) { const m = new THREE.InstancedMesh(g, M[n], at.length); at.forEach(([x, y, z, ry, s = 1], i) => { o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = true; if (n === 'acryl') m.renderOrder = 2; group.add(m); } };

  // ---- Flutlicht ----
  if (look.flood || K.mast) {
    const lamps = [], heads = [];
    for (const [x, y, z, dx, dz] of K.lamps) { heads.push([v3(x, y, z), v3(x + dx * 30, 0, z + dz * 30)]); for (let i = 0; i < 4; i++) for (const h of [-0.22, 0.22]) lamps.push([v3(x + dz * (i - 1.5) * 0.58, y + h, z - dx * (i - 1.5) * 0.58), v3(x * 0.45, 0, z * 0.3), 1]); }
    if (K.mast && look.flood) {
      const at = [], cs = Math.cos(0.42), sn = Math.sin(0.42); for (const a of [-1, 1]) for (const b of [-1, 1]) { const x = a * K.mast[0], z = b * K.mast[1], ry = Math.atan2(-x, -z); at.push([x, 0, z, ry]); const w = (lx, ly, lz) => v3(x + lx * Math.cos(ry) + lz * Math.sin(ry), ly, z - lx * Math.sin(ry) + lz * Math.cos(ry)); heads.push([w(0, 26.6, 1.4), v3(x * 0.2, 0, z * 0.1)]); for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { const y = 0.5 + j * 1.12; lamps.push([w((i - 2) * 1.32, 24.6 + y * cs, 0.72 + y * sn), v3(x * 0.1, 0, z * 0.1), 2.1]); } } put('mast', at);
    }
    for (const n of ['strahler', 'licht']) { const m = new THREE.InstancedMesh(A.geo.strahler[n], M[n], lamps.length); lamps.forEach(([p, t, s], i) => { o.position.copy(p); o.lookAt(t); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.frustumCulled = false; group.add(m); }
    if (look.flood) {
      const pts = new THREE.Points(new THREE.BufferGeometry().setFromPoints(heads.map(h => h[0])), new THREE.PointsMaterial({ map: glow(), size: K.mast ? 26 : 7.5, transparent: true, opacity: K.mast ? 0.5 : 0.3, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); pts.frustumCulled = false; pts.renderOrder = 4; group.add(pts); hide.push(pts);
      if (look.beam && !low) { const b = beams(heads.filter((_, i) => K.mast || i % (phone ? 4 : 2) === 0), look.beam, K.mast ? 46 : 30, K.mast ? 13 : 7.5); group.add(b); hide.push(b); }
    }
  }

  // ---- Sitze ----
  const seats = places(K), top = K.top, seat = new THREE.InstancedMesh(A.geo.sitzplatz.sitz, new THREE.MeshStandardMaterial({ roughness: 0.5 }), seats.length), dim = y => (night ? 1.0 - 0.38 * Math.min(1, Math.max(0, (y - 2) / (top - 2))) : 1);
  seats.forEach(([x, y, z, ry], i) => { o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.setScalar(1); o.updateMatrix(); seat.setMatrixAt(i, o.matrix); seat.setColorAt(i, c.set(S.seats[x < 0 ? 0 : 1]).multiplyScalar((0.85 + r() * 0.25) * dim(y))); }); seat.frustumCulled = false; group.add(seat);

  // ---- Zuschauer ----
  const people = [], coat = chooser(COATS), legs = LEGS.map(h => new THREE.Color(h)), white = new THREE.Color(0xe6e8ec), fanWho = [1, 3, 5, 7], plain = [0, 2, 4, 6, 8, 9], density = S.density * (low ? 0.7 : 0.955), sit = ['sitz', 'sitz', 'vor', 'handy', 'sitz', 'sitzklatsch'], up = ['jubel', 'klatsch', 'jubel', 'faust', 'schal', 'jubel'], waving = [];
  const person = (x, y, z, yaw, who, calm, wild, top_, more) => people.push({ x, y, z, yaw, who, calm, wild, top: top_, leg: legs[Math.floor(r() * legs.length)], team: white, hair: r() * (r() < 0.7 ? 0.5 : 1), scale: 0.95 + r() * 0.1, seed: r(), side: 0, shade: 1, rank: -1, ...more });
  const summer = S.kind === 'park';
  for (const [x, y, z, ry, row] of seats) {
    if (r() > density) continue; const team = x + (r() - 0.5) * 9 > 0 ? 1 : 0, end = Math.abs(x) > L + 7 && Math.abs(z) < 13.5 && row < 12, ultra = end && !summer, fan = r() < (ultra ? 0.9 : 0.44), who = (fan && !summer ? r() < 0.72 : r() < 0.2) ? fanWho[Math.floor(r() * 4)] : plain[Math.floor(r() * 6)], stand = ultra || r() < (summer ? 0.12 : 0.3);
    if (ultra && row >= 2 && row <= 9 && r() < (phone || low ? 0.02 : 0.045)) waving.push([x, y, z, ry, team]);
    person(x + (r() - 0.5) * 0.1, y, z + (r() - 0.5) * 0.06, ry + (r() - 0.5) * 0.35 + (stand ? 0 : -Math.sign(x) * Math.cos(ry) * 0.1), who, stand ? (ultra ? ['klatsch', 'steh', 'schal', 'klatsch'][Math.floor(r() * 4)] : r() < 0.5 ? 'steh' : 'arme') : sit[Math.floor(r() * 6)], up[Math.floor(r() * 6)], coat(r()), { fan: fan ? [team, r()] : null, side: team, shade: dim(y) * (0.86 + r() * 0.14), rank: r() });
  }

  // ---- Am Spielfeldrand ----
  const AX = A.info.ax, AZ = A.info.az, spots = [], navy = new THREE.Color(0x14234a), black = new THREE.Color(0x14161b), vest = new THREE.Color(0xc6ef16), orange = new THREE.Color(0xf0640f), staff = (x, z, yaw, who, clip, col, more = {}) => { person(x, 0, z, yaw, who, clip, clip, col, { side: -1, leg: black, team: navy, ...more }); spots.push([x, z, 0.62]); }, far = -(W + 3.45), full = !summer;
  const bx = full ? [-8.6, 8.6] : [-7]; put('bank', bx.map(x => [x, 0, far, 0])); if (full) put('tunnel', [[0, 0, -AZ + 1.75, 0]]); put('kiste', bx.map(x => [x + 4.3, 0, far + 0.2, 0.2])); bx.forEach(x => spots.push([x, far, 3.6, 1.1]));
  bx.forEach((x, t) => {                                     // Trainerbank: Ersatzspieler, Betreuer, Trainer in der Coachingzone
    for (let i = 0; i < 8; i++) { if (r() < 0.12) continue; const sub = i < 6; person(x - 2.78 + i * 5.56 / 7, 0.11, far - 0.20, (r() - 0.5) * 0.3, sub ? [11, 4, 11, 0, 2, 11][i] : [0, 8][i - 6], ['sitz', 'vor', 'sitz'][Math.floor(r() * 3)], 'jubel', navy, { kit: sub ? t : undefined, side: t, scale: 0.97, leg: sub ? navy : black }); }
    staff(x + 1.2, -(W + 1.75), 0.15, 2, 'trainer', black, { scale: 1 }); staff(x - 1.7, -(W + 2.1), -0.2, 11, 'arme', navy, { kit: t });
  });
  if (full) {
    const snap = [], tv = [[AX - 3.1, -(W - 2.2)], [-(AX - 3.1), W - 2.2], [-3.4, AZ - 2.6], [L + 2.6, AZ - 2.0], [-(L + 2.6), -(AZ - 2.0)]].map(([x, z]) => [x, 0, z, Math.atan2(-x * 0.7, -z)]);
    for (const s of [-1, 1]) for (const z of low ? [-6, 6.5, 9] : [-15.2, -13.6, -9.4, -7.9, -6.2, -4.7, 4.9, 6.3, 8.2, 9.6, 12.4, 14.4]) { const x = s * (L + 1.75 + (r() - 0.5) * 0.5), y = Math.atan2(-s, -z * 0.03 + (r() - 0.5) * 0.3); snap.push([x, 0, z, y]); const bib = r(); staff(x, z, y, bib < 0.4 ? 10 : [0, 2, 9, 7][Math.floor(r() * 4)], 'foto', bib < 0.4 ? orange : r() < 0.5 ? black : navy, { scale: 1 }); }
    put('foto', snap); put('kamera', tv); tv.forEach(([x, , z, y]) => { spots.push([x, z, 1.1]); person(x - Math.sin(y) * 0.85, 0.33, z - Math.cos(y) * 0.85, y, 10, 'arme', 'arme', orange, { side: -1, leg: black, team: navy }); });
    const step = low ? 11 : 6.8; for (let x = -AX + 6; x < AX - 5; x += step) for (const s of [-1, 1]) if (s > 0 || Math.abs(x) > 14) staff(x + (r() - 0.5) * 2, s * (AZ - 0.75), s > 0 ? (r() < 0.6 ? 0 : Math.PI) : (r() < 0.6 ? Math.PI : 0), 10, r() < 0.6 ? 'steh' : 'arme', r() < 0.72 ? vest : orange);
    for (let z = -AZ + 5; z < AZ - 4; z += step) for (const s of [-1, 1]) staff(s * (AX - 0.75), z + (r() - 0.5) * 2, s * (r() < 0.6 ? 1 : -1) * Math.PI / 2, 10, r() < 0.6 ? 'steh' : 'arme', r() < 0.72 ? vest : orange);
    if (!low) for (const [cx, cz] of [[-(L + 3.6), -(W + 2.6)], [L + 3.4, W + 2.4], [L + 4.0, -(W + 2.2)], [-(L + 3.4), W + 2.6]]) for (let i = 0; i < 7; i++) { const a = r() * 6.28, d = 0.5 + r() * 1.7; staff(cx + Math.cos(a) * d, cz + Math.sin(a) * d * 0.8, Math.atan2(-cx, -cz) + (r() - 0.5) * 1.5, [0, 2, 5, 7, 8, 9, 10][i], ['steh', 'arme', 'steh', 'trainer'][Math.floor(r() * 4)], i === 6 ? vest : [black, navy, orange, black][Math.floor(r() * 4)]); }
  }
  put('fahne', [-1, 1].flatMap(x => [-1, 1].map(z => [x * (L - 0.06), 0, z * (W - 0.06), 0, 0.86])), true);
  const flags = (n, geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; group.add(m); return m; };
  const small = flags(4, sheetOf(0.44, 0.32, 0.015, 1.1, 8, 2), cloth(time, false)); [-1, 1].forEach((x, i) => [-1, 1].forEach((z, j) => { o.position.set(x * (L - 0.06), 0, z * (W - 0.06)); o.rotation.set(0, x > 0 ? Math.PI - z * 0.5 : z * 0.5, 0); o.scale.setScalar(1); o.updateMatrix(); small.setMatrixAt(i * 2 + j, o.matrix); small.setColorAt(i * 2 + j, c.set(0xb4ee1c)); })); small.castShadow = true;
  let big = null; if (waving.length) {                       // Schwenkfahnen der Fankurven
    big = flags(waving.length, sheetOf(1.9, 1.25, 0.02, 2.35), cloth(time, true)); const pole = flags(waving.length, new THREE.CylinderGeometry(0.018, 0.022, 3, 5).translate(0, 1.5, 0), cloth(time, true)); pole.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pole.geometry.attributes.uv.count * 2).fill(9), 2));
    waving.forEach(([x, y, z, ry, t], i) => { o.position.set(x, y + 1.0, z); o.rotation.set(0.12 * (r() - 0.5), ry + (r() - 0.5) * 0.7, 0); o.updateMatrix(); big.setMatrixAt(i, o.matrix); pole.setMatrixAt(i, o.matrix); big.setColorAt(i, c.set(0xffffff)); pole.setColorAt(i, c.set(0x7a6a50)); });
  }
  if (K.poles) {                                             // Fahnenkranz auf dem offenen Rund
    const p = K.poles, cl = flags(p.length, sheetOf(1.7, 1.05, 0.04, 4.3), cloth(time, false)), st = flags(p.length, new THREE.CylinderGeometry(0.035, 0.05, 5, 7).translate(0, 2.5, 0), M.weiss2 = new THREE.MeshStandardMaterial({ color: 0xdfe4ec, roughness: 0.5 })), cols = [0x0d2f8c, 0xb4ee1c, 0xf2f4f8]; p.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.rotation.set(0, 0.5 + r() * 0.3, 0); o.scale.setScalar(1); o.updateMatrix(); cl.setMatrixAt(i, o.matrix); st.setMatrixAt(i, o.matrix); cl.setColorAt(i, c.set(cols[i % 3])); });
  }
  if (full) {                                                // Banner am Geländer der Fankurven
    const t = art.banner(), g = []; t.colorSpace = THREE.SRGBColorSpace; const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.05 });
    [-1, 1].forEach((s, a) => [-9.6, -3.2, 3.2, 9.6].forEach((z, i) => { const q = new THREE.PlaneGeometry(5.6, 0.95, 14, 1), u = q.attributes.uv, k = (i + a) % 4; for (let j = 0; j < u.count; j++) { u.setY(j, 1 - (k + 1 - u.getY(j)) / 4); q.attributes.position.setZ(j, 0.03 * Math.sin(q.attributes.position.getX(j) * 2.6 + i)); } q.computeVertexNormals(); g.push(q.rotateY(-s * Math.PI / 2).translate(s * (AX - 0.06), 1.52, z)); }));
    for (const q of g) add(q, mat);
  }
  // Weiche Flecken unter allem, was am Rand steht
  const shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, vertexShader: 'varying vec2 vP; void main(){ vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vP; void main(){ float k = max(0.0, 1.0 - dot(vP, vP)); gl_FragColor = vec4(0.0, 0.004, 0.012, k * k * 0.7); }' }), spots.length);
  spots.forEach(([x, z, a, b = a], i) => { o.position.set(x, 0.012, z); o.rotation.set(0, 0, 0); o.scale.set(a, 1, b); o.updateMatrix(); shade.setMatrixAt(i, o.matrix); }); shade.frustumCulled = false; group.add(shade); o.scale.setScalar(1);

  const crowd = buildCrowd(group, people, low ? [6, 16] : phone ? [9, 9] : [12, 30]);
  return {
    crowd, hide, screen: K.screen, top,
    fans(...kits) {
      const teams = kits.map(k => { const main = new THREE.Color(k.jersey).lerp(c.set(0x3a3d46), 0.24); return { main, dark: main.clone().multiplyScalar(0.55), second: new THREE.Color(k.second) }; });
      crowd.dress(teams);
      if (big) { waving.forEach((w, i) => big.setColorAt(i, c.copy(teams[w[4]].main))); big.instanceColor.needsUpdate = true; }
    },
    update(dt, cam) { time.value += dt; crowd.uniforms.uTime.value = time.value; for (const t of moving) t.offset.x = (t.offset.x + dt * 0.006) % 1; crowd.update(cam); },
  };
}
