// Zuschauer und Personal: zwölf Personen aus Blender (art/pipeline/crowd.py), tausendfach gezeichnet.
// Alle Haltungen liegen fertig gerechnet in einer Datentextur (je Punkt und Bild ein Texel). Die Grafikkarte sucht sich daraus für jede
// Person die passende Bewegung, der Browser verteilt nur, wer nah (feines Netz), weiter weg (grobes Netz) oder gar nicht zu sehen ist.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const VW = 2048;                     // Breite der Datentextur
let D = null;

/** Rechnet die Haltungen aller Personen und Detailstufen aus. first: erste Detailstufe (am Handy entfällt die feinste). Auch von den Tests benutzt. */
export function bakeCrowd(info, scene, first = 0) {
  const list = [], bones = info.bones.length, frames = info.clips.reduce((n, c) => n + c.n, 0); let total = 0; scene.updateMatrixWorld(true);
  scene.traverse(o => { const m = /^p(\d+)_(\d)$/.exec(o.name); if (!m || !o.isSkinnedMesh || +m[2] < first) return; list.push({ who: +m[1], lod: +m[2] - first, g: o.geometry, order: o.skeleton.bones.map(b => info.bones.indexOf(b.name.replace(/_\d+$/, ''))), at: 0 }); });
  list.sort((a, b) => a.who - b.who || a.lod - b.lod); for (const e of list) { e.at = total; total += e.g.attributes.position.count; }
  const H = Math.ceil(total * frames / VW), data = new Float32Array(VW * H * 4), R = new Float32Array(bones * 9), T = new Float32Array(bones * 3), q = new Float32Array(9);
  const oct = (x, y, z) => { const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let a = x / s, b = y / s; if (z < 0) { const c = (1 - Math.abs(b)) * (a < 0 ? -1 : 1); b = (1 - Math.abs(a)) * (b < 0 ? -1 : 1); a = c; } return Math.round((a * 0.5 + 0.5) * 4095) * 4096 + Math.round((b * 0.5 + 0.5) * 4095); };
  for (let w = 0; w < info.people.length; w++) {
    const J = info.people[w].J, hip = info.people[w].hip, mine = list.filter(e => e.who === w); let row = 0;
    for (const c of info.clips) for (let f = 0; f < c.n; f++, row++) {
      for (let b = 0; b < bones; b++) {                      // Skelett: Drehungen verketten, Gelenke mitführen
        const i = (f * bones + b) * 4, [x, y, z, k] = [c.q[i], c.q[i + 1], c.q[i + 2], c.q[i + 3]], l = 2 / (x * x + y * y + z * z + k * k), p = info.parent[b];
        q[0] = 1 - l * (y * y + z * z); q[1] = l * (x * y - z * k); q[2] = l * (x * z + y * k); q[3] = l * (x * y + z * k); q[4] = 1 - l * (x * x + z * z); q[5] = l * (y * z - x * k); q[6] = l * (x * z - y * k); q[7] = l * (y * z + x * k); q[8] = 1 - l * (x * x + y * y);
        if (p < 0) { R.set(q, b * 9); T[b * 3] = c.p[f * 3]; T[b * 3 + 1] = c.p[f * 3 + 1] * hip; T[b * 3 + 2] = c.p[f * 3 + 2]; continue; }
        for (let r = 0; r < 3; r++) { const a0 = R[p * 9 + r * 3], a1 = R[p * 9 + r * 3 + 1], a2 = R[p * 9 + r * 3 + 2]; for (let s = 0; s < 3; s++) R[b * 9 + r * 3 + s] = a0 * q[s] + a1 * q[3 + s] + a2 * q[6 + s]; T[b * 3 + r] = T[p * 3 + r] + a0 * (J[b * 3] - J[p * 3]) + a1 * (J[b * 3 + 1] - J[p * 3 + 1]) + a2 * (J[b * 3 + 2] - J[p * 3 + 2]); }
      }
      for (const e of mine) {
        const { position: P, normal: N, skinIndex: I, skinWeight: S } = e.g.attributes;
        for (let v = 0; v < P.count; v++) {
          const x = P.getX(v), y = P.getY(v), z = P.getZ(v), a = N.getX(v), b = N.getY(v), c_ = N.getZ(v); let px = 0, py = 0, pz = 0, nx = 0, ny = 0, nz = 0;
          for (let k = 0; k < 4; k++) {
            const g = S.getComponent(v, k); if (g < 0.01) continue; const j = e.order[I.getComponent(v, k)], m = j * 9, t = j * 3, dx = x - J[t], dy = y - J[t + 1], dz = z - J[t + 2];
            px += g * (R[m] * dx + R[m + 1] * dy + R[m + 2] * dz + T[t]); py += g * (R[m + 3] * dx + R[m + 4] * dy + R[m + 5] * dz + T[t + 1]); pz += g * (R[m + 6] * dx + R[m + 7] * dy + R[m + 8] * dz + T[t + 2]);
            nx += g * (R[m] * a + R[m + 1] * b + R[m + 2] * c_); ny += g * (R[m + 3] * a + R[m + 4] * b + R[m + 5] * c_); nz += g * (R[m + 6] * a + R[m + 7] * b + R[m + 8] * c_);
          }
          const o = (row * total + e.at + v) * 4; data[o] = px; data[o + 1] = py; data[o + 2] = pz; data[o + 3] = oct(nx, ny, nz);
        }
      }
    }
  }
  const lods = Math.max(...list.map(e => e.lod)) + 1; let start = 0; const clips = {}, rows = []; info.clips.forEach((c, i) => { clips[c.name] = i; rows.push(new THREE.Vector4(start, c.n, c.dur, 0)); start += c.n; });
  return { info, list, total, data, H, lods, clips, rows };
}

export async function loadCrowd(url, small = false) {
  if (D) return;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), pic = async (n, color) => { const r = await fetch(url(n)); if (!r.ok) throw new Error('Zuschauer fehlen: ' + n); const t = new THREE.Texture(await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })); t.flipY = false; t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = small ? 1 : 4; t.needsUpdate = true; return t; };
  const [info, model, color, mask] = await Promise.all([fetch(url('crowd.json')).then(r => r.json()), loader.loadAsync(url('crowd.glb')), pic('crowd_c.webp', 1), pic('crowd_m.webp')]);
  D = bakeCrowd(info, model.scene, small ? 1 : 0); D.color = color; D.mask = mask; D.small = small;
  D.vat = new THREE.DataTexture(D.data, VW, D.H, THREE.RGBAFormat, THREE.FloatType); D.vat.needsUpdate = true; D.data = null;
  for (const e of D.list) { const id = new Float32Array(e.g.attributes.position.count); for (let i = 0; i < id.length; i++) id[i] = e.at + i; e.id = new THREE.BufferAttribute(id, 1); }
}

const HEAD = `#include <common>
  uniform highp sampler2D uVat; uniform float uTime; uniform vec4 uClips[CLIPS]; uniform vec2 uJoy;
  attribute float aV; attribute vec4 iA, iB, iT1, iT2, iT3; varying vec3 vTop, vLeg, vHair, vTeam; varying float vShade;
  vec4 pick(float row){ float i = row * TOTAL + aV; float y = floor(i / ${VW}.0); return texelFetch(uVat, ivec2(int(i - y * ${VW}.0), int(y)), 0); }
  vec3 unoct(float w){ float a = floor(w / 4096.0); vec2 e = vec2(a, w - a * 4096.0) / 4095.0 * 2.0 - 1.0; vec3 v = vec3(e, 1.0 - abs(e.x) - abs(e.y)); if (v.z < 0.0) v.xy = (1.0 - abs(v.yx)) * vec2(v.x < 0.0 ? -1.0 : 1.0, v.y < 0.0 ? -1.0 : 1.0); return v; }
  void act(float clip, float speed, float ph, out vec3 p, out vec3 n){ vec4 c = uClips[int(clip + 0.5)]; float f = fract(uTime * speed / c.z + ph) * c.y, a = floor(f), b = mod(a + 1.0, c.y); f -= a; vec4 A = pick(c.x + a), B = pick(c.x + b); p = mix(A.xyz, B.xyz, f); n = mix(unoct(A.w), unoct(B.w), f); }`;
const MOVE = `
  float seed = iB.y, code = iB.w, calm = mod(code, 16.0), wild = floor(code / 16.0), rnd = fract(seed * 57.31), joy = iB.z < 0.5 ? uJoy.x : uJoy.y; vec3 cp, objectNormal, wp, wn;
  float k = iB.z > 1.5 ? 1.0 : iB.z < -0.5 ? 0.0 : max(smoothstep(0.0, 0.14, joy - 0.17 - rnd * 0.36), smoothstep(0.93, 0.97, sin(uTime * 0.23 + seed * 97.0)) * step(0.5, rnd));
  float speed = 0.88 + rnd * 0.26; act(k > 0.995 ? wild : calm, speed, seed * 13.7, cp, objectNormal);
  if (k > 0.0 && k < 0.995) { act(wild, speed, seed * 13.7, wp, wn); cp = mix(cp, wp, k); objectNormal = mix(objectNormal, wn, k); }
  float cy = cos(iA.w), sy = sin(iA.w); mat3 turn = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy); objectNormal = turn * normalize(objectNormal);
  vShade = iT1.a * (0.27 + 0.61 * smoothstep(0.05, 1.05, cp.y)); vTop = iT1.rgb * iT1.rgb; vLeg = iT2.rgb * iT2.rgb; vTeam = iT3.rgb * iT3.rgb; vHair = mix(vec3(0.018, 0.014, 0.012), mix(vec3(0.17, 0.09, 0.035), vec3(0.42, 0.29, 0.13), smoothstep(0.6, 1.0, iT2.a)), smoothstep(0.35, 0.7, iT2.a));`;
const DYE = 'float both = min(m.r, m.g); m.rg -= both; vec3 dyed = tx * (1.0 - clamp(m.r + m.g + m.b + both, 0.0, 1.0)) + 2.0 * tx * (m.r * vTop + m.g * vLeg + m.b * vHair + both * vTeam);';

function material(uniforms, far) {
  const m = new THREE.MeshLambertMaterial({ map: far ? null : D.color, vertexColors: far });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms, { uVat: { value: D.vat }, uClips: { value: D.rows }, uMask: { value: D.mask } });
    s.vertexShader = s.vertexShader.replace('#include <common>', HEAD.replace('CLIPS', D.rows.length).replace('TOTAL', D.total.toFixed(1)) + (far ? '\nattribute float aKind;' : '')).replace('#include <color_vertex>', '').replace('#include <beginnormal_vertex>', MOVE + (far ? '\nvec3 tx = color.rgb, m = vec3(0.0); if (aKind > 3.5) m = vec3(1.0, 1.0, 0.0); else if (aKind > 2.5) m.b = 1.0; else if (aKind > 1.5) m.g = 1.0; else if (aKind > 0.5) m.r = 1.0;' + DYE + 'vTop = dyed;' : '')).replace('#include <begin_vertex>', 'vec3 transformed = turn * cp * iB.x + iA.xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uMask; varying vec3 vTop, vLeg, vHair, vTeam; varying float vShade;').replace('#include <color_fragment>', '')
      .replace('#include <map_fragment>', far ? 'diffuseColor.rgb = vTop * vShade;' : 'vec3 tx = texture2D(map, vMapUv).rgb, m = texture2D(uMask, vMapUv).rgb;' + DYE + 'diffuseColor.rgb = dyed * vShade;');
  };
  m.customProgramCacheKey = () => 'crowd' + far; return m;
}

/** people: [{ x, y, z, yaw, who, scale, seed, side, calm, wild, top, leg, team, hair, shade, rank }]. side: 0/1 = Team, 2 = immer in Bewegung (wild), -1 = immer ruhig (calm).
 *  Farben sind THREE.Color, rank 0..1 bestimmt, wer beim Ausdünnen zuerst fehlt (-1 = nie). */
/** near(x, z): Abstand, unter dem niemand gezeichnet wird, je nach Standort der Kamera (Straßenplatz) */
export function buildCrowd(parent, people, far = [11, 30], near = null) {
  const n = people.length, F = new Float32Array(n * 8), U = new Uint32Array(n * 3), B = new Uint8Array(U.buffer), uniforms = { uTime: { value: 0 }, uJoy: { value: new THREE.Vector2(0.1, 0.1) } }, count = new Uint32Array(D.info.people.length), who = new Uint8Array(n), rank = new Float32Array(n);
  const dye = (i, o, c) => { B[i * 12 + o] = Math.sqrt(Math.min(1, c.r)) * 255; B[i * 12 + o + 1] = Math.sqrt(Math.min(1, c.g)) * 255; B[i * 12 + o + 2] = Math.sqrt(Math.min(1, c.b)) * 255; };
  people.forEach((p, i) => { F.set([p.x, p.y, p.z, p.yaw, p.scale, p.seed, p.side, D.clips[p.calm] + 16 * D.clips[p.wild]], i * 8); dye(i, 0, p.top); dye(i, 4, p.leg); dye(i, 8, p.team); B[i * 12 + 3] = p.shade * 255; B[i * 12 + 7] = p.hair * 255; who[i] = p.who; rank[i] = p.rank; count[p.who]++; });
  const mats = [material(uniforms, false), material(uniforms, true)], group = new THREE.Group(), slot = []; parent.add(group);
  for (const e of D.list) {
    const g = new THREE.InstancedBufferGeometry(), a = e.g.attributes, last = e.lod === D.lods - 1, m = Math.max(1, count[e.who]), f = new THREE.InstancedInterleavedBuffer(new Float32Array(m * 8), 8), u = new THREE.InstancedInterleavedBuffer(new Uint8Array(m * 12), 12);
    g.index = e.g.index; g.setAttribute('position', a.position); g.setAttribute('aV', e.id); if (last) { g.setAttribute('color', a.color); e.kind ??= new THREE.BufferAttribute(Float32Array.from({ length: a.color.count }, (_, i) => Math.round(a.color.getW(i) * 4)), 1); g.setAttribute('aKind', e.kind); } else g.setAttribute('uv', a.uv);
    f.setUsage(THREE.DynamicDrawUsage); u.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', new THREE.InterleavedBufferAttribute(f, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(f, 4, 4)); ['iT1', 'iT2', 'iT3'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(u, 4, i * 4, true)));
    g.instanceCount = 0; const mesh = new THREE.Mesh(g, mats[last ? 1 : 0]); mesh.frustumCulled = false; mesh.visible = false; group.add(mesh); (slot[e.who] ??= [])[e.lod] = { mesh, g, f, u, F: f.array, U: new Uint32Array(u.array.buffer), n: 0 };
  }
  const slots = slot.flat(), eye = new THREE.Vector3(9e9, 0, 0), dir = new THREE.Vector3(), now = new THREE.Vector3(), mat = new THREE.Matrix4(), fr = new THREE.Frustum(); let share = 1, dirty = true, fov = 0;
  /** Verteilt alle Personen neu auf die Detailstufen. cam = null: alle ringsum in der einfachsten Stufe (für die Spiegelungen). */
  const sort = cam => {
    for (const s of slots) s.n = 0; const L = D.lods - 1, close = cam && near ? near(cam.position.x, cam.position.z) ** 2 : 0, zoom = cam ? (Math.tan(cam.fov * Math.PI / 360) / 0.4245) ** 2 : 1, a = far[0] ** 2 / zoom, b = far[1] ** 2 / zoom, P = cam ? fr.setFromProjectionMatrix(mat.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)).planes : null;
    for (let i = 0; i < n; i++) {
      if (rank[i] >= share) continue; const o = i * 8, x = F[o], y = F[o + 1] + 0.9, z = F[o + 2]; let lod = L;
      if (P) { let out = false; for (let k = 0; k < 4; k++) { const p = P[k]; if (p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant < -3.2) { out = true; break; } } if (out) continue; const d = (x - cam.position.x) ** 2 + (y - cam.position.y) ** 2 + (z - cam.position.z) ** 2; if (d < close) continue; lod = L === 2 ? (d < a ? 0 : d < b ? 1 : 2) : d < a ? 0 : 1; }
      const s = slot[who[i]][lod], t = s.n++, q = t * 8, r = t * 3, v = i * 3; for (let k = 0; k < 8; k++) s.F[q + k] = F[o + k]; s.U[r] = U[v]; s.U[r + 1] = U[v + 1]; s.U[r + 2] = U[v + 2];
    }
    for (const s of slots) { s.g.instanceCount = s.n; s.mesh.visible = s.n > 0; if (!s.n) continue; s.f.clearUpdateRanges(); s.f.addUpdateRange(0, s.n * 8); s.f.needsUpdate = true; s.u.clearUpdateRanges(); s.u.addUpdateRange(0, s.n * 12); s.u.needsUpdate = true; }
  };
  return {
    uniforms, group, total: n,
    /** Neu verteilen, sobald sich die Kamera merklich bewegt hat. */
    update(cam) { cam.updateMatrixWorld(); cam.getWorldDirection(now); if (!dirty && Math.abs(fov - cam.fov) < 0.4 && eye.distanceToSquared(cam.position) < 0.36 && dir.dot(now) > 0.9994) return; dirty = false; fov = cam.fov; eye.copy(cam.position); dir.copy(now); sort(cam); },
    all() { sort(null); dirty = true; },
    thin(f) { share = f; dirty = true; },
    /** Anhänger (p.fan = [Team, Zufall]) in die Farben ihres Teams kleiden. */
    dress(teams) { people.forEach((p, i) => { if (p.kit !== undefined) { dye(i, 0, teams[p.kit].main); dye(i, 4, teams[p.kit].dark); } if (!p.fan) return; const c = teams[p.fan[0]], r = p.fan[1]; if (r < 0.8) dye(i, 0, r < 0.42 ? c.main : r < 0.6 ? c.dark : c.second); dye(i, 8, c.main); }); dirty = true; },
    get shown() { return slots.reduce((s, e) => { s[e.mesh.material === mats[1] ? 1 : 0] += e.n; return s; }, [0, 0]); },
  };
}
