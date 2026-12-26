// Stadion: Rasen, Tore mit beweglichem Netz, Banden, Tribünen, Zuschauer, Dach und Flutlicht.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { L, W, GW, GH, GD, POST } from '../shared/core.js';

const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.anisotropy = 16; return t; };
const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m; };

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
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, envMapIntensity: 0.25 });
  const u = { uLines: { value: lines }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uOut: { value: new THREE.Vector3() }, uWet: { value: 0 } };
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; uniform sampler2D uLines; uniform vec3 uTint, uOut; uniform float uWet;
      float h21(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `
      vec2 q = vW.xz; float px = max(length(dFdx(q)), length(dFdy(q)));
      float stripe = smoothstep(-0.03, 0.03, sin(q.x * 3.14159 / 3.0)) ;
      float cross_ = smoothstep(-0.03, 0.03, sin(q.y * 3.14159 / 3.0));
      vec3 toCam = normalize(cameraPosition - vW);
      float lay = (stripe * 2.0 - 1.0) * toCam.x + (cross_ * 2.0 - 1.0) * toCam.z * 0.45;                  // gemähte Halme glänzen je nach Blickrichtung
      vec3 g = mix(vec3(0.034, 0.104, 0.020), vec3(0.050, 0.140, 0.028), stripe * 0.7 + cross_ * 0.3) * (1.0 + lay * 0.2);
      float big = vn(q * 0.35) * 0.6 + vn(q * 1.7) * 0.4;
      float fine = vn(q * vec2(34.0, 16.0)) * 0.55 + vn(q * vec2(75.0, 40.0)) * 0.45;
      float near_ = clamp(1.0 - px * 22.0, 0.0, 1.0);
      g *= 0.84 + big * 0.30; g = mix(g, g * vec3(1.18, 1.02, 0.82), vn(q * 0.8 + 31.0) * 0.45);
      float near2 = clamp(1.0 - px * 70.0, 0.0, 1.0), blade = near2 > 0.0 ? vn(q * vec2(120.0, 46.0) + vn(q * 9.0) * 5.0) : 0.0;
      g *= mix(1.0, 0.58 + fine * 0.84, near_); g *= mix(1.0, 0.55 + blade * 0.95, near2);
      float wear = smoothstep(5.0, 0.0, length((q - vec2(sign(q.x) * ${(L - 1.2).toFixed(1)}, 0.0)) * vec2(1.4, 0.8))) * vn(q * 2.6);
      g = mix(g, vec3(0.16, 0.15, 0.07), wear * 0.28);
      g *= uTint;
      vec2 uvL = vec2((q.x + ${PW / 2}.0) / ${PW}.0, 1.0 - (q.y + ${PH / 2}.0) / ${PH}.0);
      float line = texture2D(uLines, uvL).r;
      g = mix(g, vec3(0.74, 0.78, 0.74) * (0.72 + 0.32 * fine), line * (0.80 + 0.14 * fine));
      float out_ = step(${W}.0, abs(q.y)) + step(${L}.0, abs(q.x)) * step(${GW.toFixed(1)}, abs(q.y));
      g = mix(g, uOut * (0.8 + big * 0.4), clamp(out_, 0.0, 1.0));
      diffuseColor.rgb = g;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (uWet > 0.0) { float pool = smoothstep(0.25, 0.85, vn(q * 0.4 + 7.0) * 0.55 + vn(q * 1.7) * 0.3 + vn(q * 6.0) * 0.15); roughnessFactor += uWet * (0.1 - 0.16 * pool + (vn(q * vec2(60.0, 28.0)) - 0.5) * 0.22 * clamp(1.0 - px * 22.0, 0.0, 1.0)); }');
  };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), mat); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; scene.add(m);
  return p => { u.uTint.value.set(...p.tint); u.uOut.value.set(...p.out); u.uWet.value = p.rough < 0.6 ? 1 : 0; mat.roughness = p.rough; };
}

function goals(scene) {
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0.1 }), nets = [];
  const mesh = canvas(256, 256, (g, w) => { g.clearRect(0, 0, w, w); g.strokeStyle = 'rgba(255,255,255,1)'; g.lineWidth = 9; g.strokeRect(0, 0, w, w); });
  mesh.wrapS = mesh.wrapT = THREE.RepeatWrapping; mesh.colorSpace = THREE.SRGBColorSpace;
  for (const s of [-1, 1]) {
    const u = { uHit: { value: new THREE.Vector4(0, 0, 0, 0) } };
    for (const z of [-GW, GW]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(POST, POST, GH + POST, 20), white); p.position.set(s * L, (GH + POST) / 2, z); p.castShadow = true; scene.add(p);
      const back = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, GH, 8), white); back.position.set(s * (L + GD), GH / 2, z); scene.add(back);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, GD, 8), white); top.rotation.z = Math.PI / 2; top.position.set(s * (L + GD / 2), GH, z); scene.add(top);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(POST, POST, 2 * GW + 2 * POST, 20), white); bar.rotation.x = Math.PI / 2; bar.position.set(s * L, GH, 0); bar.castShadow = true; scene.add(bar);
    const part = (w, h, x, y, z, rx, ry) => {
      const t = mesh.clone(); t.repeat.set(w / 0.16, h / 0.16); t.needsUpdate = true;
      const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
      mat.onBeforeCompile = sh => {
        sh.uniforms.uHit = u.uHit;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uHit;').replace('#include <project_vertex>', `
          vec4 wp = modelMatrix * vec4(transformed, 1.0); float d = distance(wp.xyz, uHit.xyz);
          float a = uHit.w * exp(-d * d * 0.7); wp.x += ${s}.0 * a * (0.55 + 0.45 * cos(d * 4.0)); wp.y += a * 0.12;
          vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;`);
      };
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h, Math.ceil(w * 4), Math.ceil(h * 4)), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); scene.add(m);
    };
    part(2 * GW, GH, s * (L + GD), GH / 2, 0, 0, Math.PI / 2);
    for (const z of [-GW, GW]) part(GD, GH, s * (L + GD / 2), GH / 2, z, 0, 0);
    part(GD, 2 * GW, s * (L + GD / 2), GH, 0, -Math.PI / 2, 0);
    nets.push(u.uHit.value);
  }
  return nets;
}

function boards(scene, phone) {
  const ads = ['KICK ARENA', '★ 1v1 ★', 'SPIEL FAIR', 'KICK ARENA', '⚽ 2v2 ⚽', 'FREISTOSS-DUELL'];
  const tex = canvas(4096, 128, (g, w, h) => {
    g.font = "900 78px 'Bahnschrift','Arial Black',sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle';
    ads.forEach((t, i) => { const a = w / ads.length; g.fillStyle = ['#0a1a4a', '#0b3d2e', '#3b0a24'][i % 3]; g.fillRect(i * a, 0, a, h); g.fillStyle = ['#7db4ff', '#5dffb0', '#ff8fb4'][i % 3]; g.fillText(t, (i + 0.5) * a, h / 2 + 5); });
  });
  tex.wrapS = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
  const mats = [], frame = new THREE.MeshStandardMaterial({ color: 0x1a2133, roughness: 0.5, metalness: 0.5 }), glass = new THREE.MeshBasicMaterial({ color: 0x9fc6ff, transparent: true, opacity: 0.035, side: THREE.DoubleSide, depthWrite: false });
  const wall = (len, x, z, ry, bottom = 0) => {
    const t = tex.clone(); t.repeat.x = len / 42; t.needsUpdate = true; mats.push(t);
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
    if (!bottom) { const p = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.82), new THREE.MeshBasicMaterial({ map: t, color: 0xc8c8c8 })); p.position.set(0, 0.45, 0.075); g.add(p, box(len, 0.95, 0.13, frame, 0, 0.475, 0)); }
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
  const t = canvas(1024, 48, (g, w, h) => { g.fillStyle = '#060a16'; g.fillRect(0, 0, w, h); g.font = "700 30px 'Bahnschrift','Arial',sans-serif"; g.textBaseline = 'middle'; g.fillStyle = '#a9c8ff'; for (let i = 0; i < 4; i++) g.fillText('KICK ARENA', 40 + i * 256, h / 2 + 2); });
  t.wrapS = THREE.RepeatWrapping; t.repeat.x = len / 22; t.colorSpace = THREE.SRGBColorSpace; return t;
};
const RISE = 0.52, DEPTH = 0.85;
function stands(scene, density, phone, { rows: ROWS, roof: covered, wall, seats: seatCols, concrete: grey }) {
  const concrete = new THREE.MeshStandardMaterial({ color: grey, roughness: 0.95 }), spots = [], seats = [];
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
    const band = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.55), new THREE.MeshBasicMaterial({ map: ribbon(len), color: 0x8a8f9c })); band.position.set(0, top + 2.3, depth - 0.02); band.rotation.y = Math.PI; g.add(band);
    const roof = box(len + 1, 0.3, depth + 3, new THREE.MeshStandardMaterial({ color: 0x151b2a, roughness: 0.6, metalness: 0.4 }), 0, top + 4.6, depth / 2 - 0.4); roof.rotation.x = 0.09; g.add(roof);
    const strip = box(len, 0.16, 0.3, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.9, 3.4) }), 0, top + 4.95, -1.75); g.add(strip);
  };
  const bz = W + 2.6, bx = L + 5;
  block(2 * L + 8, 0, bz, 0); block(2 * L + 8, 0, -bz, Math.PI); block(2 * W + 4, bx, 0, Math.PI / 2); block(2 * W + 4, -bx, 0, -Math.PI / 2);
  for (const x of [-1, 1]) for (const z of [-1, 1]) block(9.5, x * (L + 6.6), z * (W + 4.6), Math.atan2(x, z));

  const seatGeo = new THREE.BoxGeometry(0.5, 0.42, 0.12); seatGeo.translate(0, 0.34, 0.2);
  const seat = new THREE.InstancedMesh(seatGeo, new THREE.MeshStandardMaterial({ roughness: 0.6 }), seats.length), o = new THREE.Object3D(), c = new THREE.Color();
  seats.forEach(([v, ry], i) => { o.position.copy(v); o.rotation.y = ry; o.updateMatrix(); seat.setMatrixAt(i, o.matrix); seat.setColorAt(i, c.set(seatCols[v.x < 0 ? 0 : 1]).multiplyScalar(0.8 + Math.random() * 0.3)); });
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
  const seed = new Float32Array(spots.length * 3), uniforms = { uTime: { value: 0 }, uJoy: { value: new THREE.Vector2(0.1, 0.1) } };
  const mat = new THREE.MeshLambertMaterial({ color: 0xb4b4bc });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aKind; attribute vec3 aSeed; uniform float uTime; uniform vec2 uJoy;')
      .replace('#include <color_vertex>', `#include <color_vertex>
        vec3 skin = mix(vec3(0.62, 0.38, 0.27), vec3(0.16, 0.08, 0.05), aSeed.y * aSeed.y), hair = mix(vec3(0.02, 0.015, 0.012), vec3(0.2, 0.12, 0.06), fract(aSeed.x * 7.3) * fract(aSeed.y * 5.1));
        vec3 own = vColor.rgb; if (aKind.x > 0.5) own = skin * 0.8; if (aKind.x > 1.5) own = hair; if (aKind.x > 2.5) own = vec3(0.018, 0.022, 0.035); vColor.rgb = own;`)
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

function floodlights(scene) {
  const mast = new THREE.MeshStandardMaterial({ color: 0x3a4358, roughness: 0.5, metalness: 0.6 }), lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5.2, 5.6) });
  const glow = canvas(128, 128, g => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(220,235,255,.8)'); r.addColorStop(0.25, 'rgba(170,200,255,.25)'); r.addColorStop(1, 'rgba(150,190,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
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

export function buildStadium(scene, quality) {
  const low = quality === 'low', phone = quality === 'auto', heaven = sky(scene), turf = pitch(scene), nets = goals(scene), ads = boards(scene, phone), joy = [0.1, 0.1], time = { value: 0 };
  let crowd = null, group = null;
  return {
    near: ads.near,                                            // Glaswand vor der TV-Kamera
    /** Tauscht die Kulisse aus. Rasen, Tore und Banden bleiben und bekommen nur andere Farben. */
    change(look) {
      if (group) { group.removeFromParent(); group.traverse(o => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); } o.dispose?.(); }); }
      group = new THREE.Group(); scene.add(group); heaven.set(look.sky, look.key[2]); turf(look.pitch);
      crowd = stands(group, (low ? 0.35 : 0.82) * look.stands.density, phone, look.stands);
      if (look.flood) floodlights(group); if (look.trees) trees(group, low, phone); if (look.city) city(group); if (look.rain) rain(group, low || phone, time); if (phone) fuse(group);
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
