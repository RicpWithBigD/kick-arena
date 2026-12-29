// Spielerfigur: Modelle aus Blender (art/README.md, assets/LIZENZEN.md) laden, einfärben und bewegen (moves.js).
// Figuren sind aus Bausteinen zusammengesetzt (Körper, Gesicht, Frisur, Trikot, Schuhe, Zubehör). Netze, Bilder und Clips gibt es nur einmal; jede Figur hat ein eigenes Skelett und eigene Farben.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Mover, WALL, CARRY, AKIMBO } from './moves.js';
import { PLAYERS, TINT, BOOTS, GEAR, FACE, NECK, LIMB, TALL, CHEERS, defaultLook } from '../shared/roster.js';

export { WALL, CARRY, AKIMBO };
/** Erhöhen, wenn sich Modelle oder Texturen ändern: Browser behalten sie sonst bis zu einer Stunde und mischen alt mit neu. */
export const ASSET_V = 16;

/** Dummys der Freistoßmauer. Alle übrigen Trikots stehen in shared/kits.js. */
export const DUMMY = { pat: 1, jersey: 0x59626f, second: 0x434b57, trim: 0xf0b400, shorts: 0x333944, sock: 0x59626f, boot: 0x23272e, accent: 0x8a919c, plain: 1 };

let data = null;
/** Lädt Modelle, Texturen und Bewegungen einmalig. Muss vor der ersten Figur abgeschlossen sein. small: halbe Texturgröße fürs Handy, first: Aussehen, die sofort gebraucht werden. Die übrigen folgen im Hintergrund. */
export async function loadFigures(small = false, first = []) {
  if (data) return; const fonts = globalThis.document?.fonts, type = fonts && Promise.all(['600', '700', 'italic 800'].map(w => fonts.load(`${w} 40px 'Barlow Condensed'`))).catch(() => {});      // muss da sein, bevor Rückennummern gezeichnet werden
  const url = n => new URL(`./assets/${n}?v=${ASSET_V}`, import.meta.url).href, json = async n => { const r = await fetch(url(n)); if (!r.ok) throw new Error('Spielermodell fehlt: ' + n); return r.json(); };
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), glb = n => loader.loadAsync(url(n)), pic = async (n, size, color, high = size) => {
    const r = await fetch(url(n)); if (!r.ok) throw new Error('Textur fehlt: ' + n); const k = small ? 0.5 : 1, t = new THREE.Texture(await createImageBitmap(await r.blob(), { resizeWidth: size * k, resizeHeight: high * k, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
    t.flipY = false; t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = small ? 4 : 8; t.needsUpdate = true; return t;
  };
  const [meta, heads, info, model, tops, anim, kitM, kitN, bodyC, bodyN, headN, hairT, scalp] = await Promise.all([json('players.json'), json('heads.json'), json('moves.json'), glb('players.glb'), glb('heads.glb'), glb('moves.glb'), pic('kit_m.webp', 2048), pic('kit_n.webp', 2048), pic('body_c.webp', 1024, 1), pic('body_n.webp', 512), pic('head_n.webp', 1024), pic('hair.webp', 1024), pic('scalp.webp', 1024), type]);
  data = prepare({ ...meta, ...heads, tris: { ...meta.tris, ...heads.tris } }, info, [model.scene, tops.scene], anim.animations);
  Object.assign(data, { kitM, kitN, headN, hairT, scalp, small, shard: shards(small ? 256 : 512), skins: heads.faces.map(c => skin({ map: bodyC, normalMap: bodyN, color: new THREE.Color(...c.tone).multiplyScalar(2) })) });
  data.faces = heads.faces.map((c, i) => { const map = { value: plain(c.tone) }; let job = null; const f = { map, ready: false, load: () => (job ??= pic(`face${i}_c.webp`, 1024, 1).then(t => { map.value = t; f.ready = true; }, e => { job = null; throw e; })) }; return f; });
  let job = null; data.pack = { ready: false, load: () => (job ??= Promise.all([json('gear.json'), glb('gear.glb'), pic('gear_m.webp', 1024), pic('gear_n.webp', 1024), pic('scalp2.webp', 1024, 0, 256)]).then(([m, g, mask, bump, sc]) => { add(data, g.scene); Object.assign(data.pack, { mask, bump, scalp: sc, atlas: m.atlas, ready: true }); }, e => { job = null; throw e; })) };
  await Promise.all([...new Set(first.map(l => l[0]))].map(i => data.faces[i]?.load()).concat(first.some(needsGear) ? data.pack.load().catch(e => console.warn(e)) : []));
}
/** Ausrüstung aus dem Shop (gear.glb) lädt erst, wenn jemand etwas daraus trägt oder ansieht. Bis dahin steht ein ähnlicher Baustein dafür ein. */
const HAIR2 = 16, BOOT2 = 3, STAND_IN = [4, 6, 12];
export const needsGear = l => l[1] >= HAIR2 || BOOTS[l[3]][1] >= BOOT2 || !!(l[9] || l[10] || (l[11] && LIMB[l[11]][1].part !== 'glove'));
export const lookReady = l => { const ok = data.faces[l[0]].ready, g = needsGear(l); if (g && !data.pack.ready) data.pack.load().catch(() => {}); return ok && (!g || data.pack.ready); };
/** Restliche Gesichter nacheinander holen, ohne den Start aufzuhalten. */
export async function loadRest() { for (const f of data.faces) try { await f.load(); } catch (e) { console.warn(e); } }
/** Platzhalter in Hautfarbe, bis das Gesicht geladen ist. */
function plain(tone) { const c = new THREE.Color(...tone).convertLinearToSRGB(), t = new THREE.DataTexture(new Uint8Array([c.r * 255, c.g * 255, c.b * 255, 255]), 1, 1); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }

/** Netze und Skelett aus den geladenen Szenen lesen. Auch von den Tests benutzt. */
export function prepare(meta, info, scenes, animations) {
  const d = { geo: {}, morph: {} }, bones = [], sk = scenes.map(s => add(d, s))[0].skeleton; for (const b of sk.bones) bones.push({ name: b.name, parent: sk.bones.indexOf(b.parent), pos: b.position.clone(), rot: b.quaternion.clone() });
  return Object.assign(d, { meta, info, bones, inv: sk.boneInverses, rest: Object.fromEntries(sk.bones.map((b, i) => [b.name, sk.boneInverses[i]])), clips: Object.fromEntries(animations.map(a => [a.name, a])) });
}
/** Netze einer geladenen Szene in den Vorrat aufnehmen. Liefert das erste Netz. */
export function add({ geo, morph }, scene) {
  let first = null; scene.updateMatrixWorld(true); scene.traverse(o => { if (o.isSkinnedMesh) {
    first ??= o; const g = o.geometry; if (g.attributes.uv1) { g.setAttribute('ex', g.attributes.uv1); g.deleteAttribute('uv1'); } g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.6);
    if (g.morphAttributes.position) { morph[o.name] = Object.keys(o.morphTargetDictionary).map(k => ({ name: k, by: g.morphAttributes.position[o.morphTargetDictionary[k]] })); g.morphAttributes = {}; } geo[o.name] = g;
  } }); return first;
}

/** Netz eines Bausteins in Detailstufe l. k: Form (Gesicht oder Körperbau, 0 = Grundform). Formen teilen sich alles außer den Punkten und entstehen erst, wenn sie jemand trägt. */
export function shape(d, name, l, k = 0) {
  const key = `${name}_${l}`, base = d.geo[key], by = k && d.morph[key]?.[k - 1].by; if (!by) return base; const id = `${key}:${k}`; if (d.geo[id]) return d.geo[id];
  const g = d.geo[id] = new THREE.BufferGeometry(), p = base.attributes.position, n = p.count, pos = new Float32Array(n * 3), old = new Float32Array(n * 3); g.setIndex(base.index); for (const a in base.attributes) g.setAttribute(a, base.attributes[a]); g.boundingSphere = base.boundingSphere;
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) pos[i * 3 + a] = (old[i * 3 + a] = p.getComponent(i, a)) + by.getComponent(i, a);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); if (name !== 'head') return g;
  const weld = d.geo[key].userData.weld ??= welded(old), N = base.attributes.normal, was = normals(old, base.index, weld), now = normals(pos, base.index, weld), out = new Float32Array(n * 3), v = new THREE.Vector3();      // Lichtkanten folgen dem neuen Gesicht
  for (let i = 0; i < n; i++) v.set(N.getX(i) + now[i * 3] - was[i * 3], N.getY(i) + now[i * 3 + 1] - was[i * 3 + 1], N.getZ(i) + now[i * 3 + 2] - was[i * 3 + 2]).normalize().toArray(out, i * 3);
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3)); return g;
}
/** Punkte an Bildnähten liegen doppelt im Netz: gemeinsame Nummer je Ort. */
function welded(p) { const seen = new Map(), out = new Uint32Array(p.length / 3); for (let i = 0; i < out.length; i++) { const k = `${Math.round(p[i * 3] * 2e4)},${Math.round(p[i * 3 + 1] * 2e4)},${Math.round(p[i * 3 + 2] * 2e4)}`; if (!seen.has(k)) seen.set(k, i); out[i] = seen.get(k); } return out; }
function normals(p, index, weld) {
  const s = new Float32Array(p.length), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < index.count; i += 3) { const [x, y, z] = [0, 1, 2].map(k => index.getX(i + k)); a.fromArray(p, x * 3); b.fromArray(p, y * 3).sub(a); c.fromArray(p, z * 3).sub(a); b.cross(c); for (const j of [x, y, z]) { const w = weld[j] * 3; s[w] += b.x; s[w + 1] += b.y; s[w + 2] += b.z; } }
  const out = new Float32Array(p.length); for (let i = 0; i < weld.length; i++) a.fromArray(s, weld[i] * 3).normalize().toArray(out, i * 3); return out;
}

/** Eigenes Skelett für eine Figur. */
export function buildBones(d) {
  const list = d.bones.map(k => { const b = new THREE.Bone(); b.name = k.name; b.position.copy(k.pos); b.quaternion.copy(k.rot); return b; }); let top = null;
  d.bones.forEach((k, i) => { if (k.parent >= 0) list[k.parent].add(list[i]); else top = list[i]; }); return { list, top, by: Object.fromEntries(list.map(b => [b.name, b])) };
}

// ---------- Materialien ----------
const VARY = 'attribute vec2 ex; varying vec2 vEx; varying vec3 vRest;', after = (src, chunk, add) => src.replace(`#include <${chunk}>`, `#include <${chunk}>\n${add}`), before = (src, chunk, add) => src.replace(`#include <${chunk}>`, `${add}\n#include <${chunk}>`);
/** Gemeinsames: Verschattung occ wirkt voll auf Umgebungslicht, halb auf direktes Licht. Aus Spielentfernung heben sich die Figuren vom Rasen ab. */
function shade(s, occ = 'vEx.x') {
  s.vertexShader = after(after(s.vertexShader, 'common', VARY), 'begin_vertex', 'vEx = ex; vRest = position;');
  s.fragmentShader = after(s.fragmentShader, 'common', 'varying vec2 vEx; varying vec3 vRest; float occ;').replace('#include <map_fragment>', `occ = ${occ};\n#include <map_fragment>`)
    .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= occ; reflectedLight.indirectSpecular *= occ * occ; reflectedLight.directDiffuse *= 0.45 + 0.55 * smoothstep(0.05, 0.7, occ); reflectedLight.directSpecular *= occ;')
    .replace('#include <opaque_fragment>', `float away = smoothstep(7.0, 24.0, length(vViewPosition)), brim = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.2);
      outgoingLight += diffuseColor.rgb * away * (0.10 + 0.34 * brim) + vec3(0.62, 0.72, 0.9) * brim * (0.010 + 0.045 * away) * occ * smoothstep(0.0, 0.16, dot(diffuseColor.rgb, vec3(0.33)));
      #include <opaque_fragment>`);
}

/** Haut: Licht streut an der Schattengrenze rötlich weiter, sonst wirkt sie wie Plastik. Beim Kopf (face: Kopfhaut der Frisur und Haarfarbe) ist vEx.y = 1 das Auge: glatt und nass. */
function skin(o, face) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.5, ...o }); m.normalScale.setScalar(0.8);
  m.onBeforeCompile = s => {
    shade(s); if (face) { Object.assign(s.uniforms, face); s.fragmentShader = after(s.fragmentShader, 'common', 'uniform sampler2D uScalp; uniform vec2 uTile, uGrid; uniform vec3 uTint, uSkin;').replace('#include <map_fragment>', `#include <map_fragment>
      vec2 hairy = texture2D(uScalp, (uTile + clamp(vMapUv, 0.01, 0.99)) * uGrid).rg; float stub = hairy.r * (1.0 - vEx.y); diffuseColor.rgb = diffuseColor.rgb * (1.0 - 0.78 * stub) + uTint * 0.5 * stub; diffuseColor.rgb = mix(diffuseColor.rgb, uSkin, smoothstep(0.2, 0.6, hairy.g - hairy.r) * (1.0 - vEx.y));      // Einrasiertes zeigt den Hautton`); }
    if (face) s.fragmentShader = after(after(s.fragmentShader, 'roughnessmap_fragment', 'roughnessFactor = mix(roughnessFactor, 0.07, vEx.y);'), 'normal_fragment_maps', 'normal = normalize(mix(normal, nonPerturbedNormal, vEx.y));');
    s.fragmentShader = before(s.fragmentShader, 'opaque_fragment', `float edge = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.5); vec3 lit = reflectedLight.directDiffuse; float mid = dot(lit, vec3(0.33)) / max(dot(diffuseColor.rgb, vec3(0.33)), 0.01);
      outgoingLight += diffuseColor.rgb * vec3(0.15, 0.035, 0.018) * (0.3 + edge + 0.9 * smoothstep(0.0, 0.12, mid) * smoothstep(0.42, 0.12, mid)) * occ${face ? ' * (1.0 - vEx.y)' : ''};`);
  }; m.customProgramCacheKey = () => (face ? 'kopf' : 'haut'); return m;
}

/** Haare. Bild: Rot = Helligkeit im Strang, Grün = Kennzahl des Haars, Blau = Tiefe, Alpha = Deckung. Jedes Haar bekommt einen leicht eigenen Ton; Glanz läuft wie bei echtem Haar als Band quer zu den Strähnen
 *  (zwei Glanzlichter nach Kajiya-Kay: eines hell an der Oberfläche, eines in Haarfarbe). Am Ansatz läuft die Kappe aus. */
const HAIR_LIGHT = `vec3 hairT; float hairId, hairGloss;
  float strandLobe(vec3 t, vec3 h, float e) { float c = dot(t, h); return pow(sqrt(max(0.0, 1.0 - c * c)), e) * smoothstep(-1.0, 0.0, c); }
  void RE_Direct_Hair(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
    vec3 l = directLight.direction, h = normalize(l + geometryViewDir); float nl = dot(geometryNormal, l), tl = dot(hairT, l), shift = (hairId - 0.5) * 0.30;
    reflectedLight.directDiffuse += directLight.color * clamp((nl + 0.30) / 1.30, 0.0, 1.0) * mix(0.72, 1.0, sqrt(max(0.0, 1.0 - tl * tl))) * BRDF_Lambert(diffuseHair(material));
    float open = clamp(nl * 1.5 + 0.2, 0.0, 1.0) * hairGloss;
    reflectedLight.directSpecular += directLight.color * open * (0.016 * strandLobe(normalize(hairT + geometryNormal * (shift - 0.10)), h, 110.0) + (diffuseHair(material) * 0.30 + 0.004) * strandLobe(normalize(hairT + geometryNormal * (shift + 0.16)), h, 26.0));
  }
  #undef RE_Direct
  #define RE_Direct RE_Direct_Hair`;
function hair(map, u) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.62, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u); shade(s); s.vertexShader = after(after(s.vertexShader, 'common', 'uniform float uHang; uniform vec2 uMove;'), 'begin_vertex', 'float hang = uHang * smoothstep(1.70, 1.56, position.y); transformed += hang * vec3(0.013 * sin(uMove.x + position.y * 9.0) * uMove.y, 0.006 * abs(sin(uMove.x)) * uMove.y, -0.022 * uMove.y);');      // hängendes Haar schwingt im Schritt
    s.fragmentShader = after(after(s.fragmentShader, 'normal_fragment_begin', 'normal *= faceDirection;'), 'lights_physical_pars_fragment', HAIR_LIGHT.replaceAll('diffuseHair(material)', 'material.' + (/diffuseContribution/.test(THREE.ShaderChunk.lights_physical_pars_fragment) ? 'diffuseContribution' : 'diffuseColor')));      // Karten sind von beiden Seiten gleich hell, sonst werden die Spitzen schwarz
    s.fragmentShader = before(s.fragmentShader, 'lights_fragment_begin', `vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); vec2 ux = dFdx(vMapUv), uy = dFdy(vMapUv); hairT = (py * ux.x - px * uy.x) * sign(ux.x * uy.y - ux.y * uy.x + 1e-20); hairT = normalize(hairT - normal * dot(hairT, normal) + 1e-7);
      hairId = strand.g; hairGloss = (0.35 + 0.65 * strand.b) * (vMapUv.x > 0.5 && vMapUv.y > 0.5 || vMapUv.x > 0.75 ? 0.35 : 1.0);`)
      .replace('#include <map_fragment>', `vec4 strand = texture2D(map, vMapUv); diffuseColor.rgb *= pow(strand.r, 1.1) * 1.75 * mix(vec3(0.80, 0.82, 0.86), vec3(1.24, 1.18, 1.08), strand.g); float mip = max(0.0, log2(length(fwidth(vMapUv) * vec2(textureSize(map, 0))) * 0.7));
      diffuseColor.a = strand.a * (1.0 + 0.45 * mip) * smoothstep(0.15, 0.85, vEx.y + (strand.r - 0.5) * 0.9 * step(vEx.y, 0.98));`)
      .replace('reflectedLight.indirectSpecular *= occ * occ;', 'reflectedLight.indirectSpecular *= occ * occ * 0.4;');
  }; m.customProgramCacheKey = () => 'haar'; return m;
}

/** Kristallsplitter, das eigene Muster von Kick Arena: Rot = zweite Farbe, Grün = Besatzfarbe. Deckt 1 m Breite und 1 m Höhe am Körper ab. */
function shards(n) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, n, n); x.scale(n, n); x.globalCompositeOperation = 'source-over'; let seed = 11; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) {                                              // Bänder steigen von links unten nach rechts oben, um Brust und Rücken bleibt Platz für die Nummer
    const t = r(), side = i % 2 ? 1 : -1, px = 0.5 + side * (0.1 + 0.36 * r()) * (1.15 - t * 0.5), py = 0.98 - t * 0.86, l = 0.05 + 0.17 * r() * (1.2 - t * 0.6), w = l * (0.16 + 0.24 * r()), a = -0.95 - side * 0.28 + (r() - 0.5) * 0.35, ca = Math.cos(a), sa = Math.sin(a), k = r();
    x.fillStyle = k < 0.55 ? '#f00' : k < 0.85 ? '#0f0' : '#600'; x.beginPath(); for (const [u, v] of [[-1, -0.15], [-0.1 + 0.4 * r(), -1], [1, 0.1], [0.05 - 0.4 * r(), 0.75]]) x.lineTo(px + ca * u * l - sa * v * w, py + sa * u * l + ca * v * w); x.closePath(); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}

/** Trikot, Hose, Stutzen, Schuhe und Handschuhe in einem Material. vRest = Lage am Körper in Metern, vEx.x = Kleidungsstück / 8 (REG in art/pipeline/build_player.py), Bild uMask: Verschattung, Besatz, helle Teile. */
function kitShader(s) {
  Object.assign(s.uniforms, this.userData.u); shade(s, '0.12 + 0.88 * mk.r');
  s.vertexShader = after(s.vertexShader, 'common', 'uniform vec2 uMove;'); s.vertexShader = after(s.vertexShader, 'begin_vertex', 'float loose = ex.y * uMove.y; transformed += normal * loose * (0.008 + 0.010 * sin(uMove.x * 2.0 + position.y * 14.0 + position.x * 9.0)); transformed.z -= loose * 0.010;');      // Saum flattert beim Laufen
  s.fragmentShader = after(s.fragmentShader, 'common', `uniform vec3 uJersey, uDark, uTrim, uShorts, uSock, uGlove, uCuff, uBoot, uAccent, uBand; uniform sampler2D uNum, uMask, uShard; uniform float uHasNum, uPat, uSize; vec3 mk; float reg;
    float inked(vec2 p, vec2 v) { return all(greaterThan(p, vec2(0.0))) && all(lessThan(p, vec2(1.0))) ? texture2D(uNum, vec2(p.x, v.x + p.y * v.y)).a * uHasNum : 0.0; }
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float comb(vec2 p) { vec2 r = vec2(1.0, 1.7320508), h = r * 0.5, a = mod(p, r) - h, b = mod(p - h, r) - h, g = abs(dot(a, a) < dot(b, b) ? a : b); return 0.5 - max(dot(g, vec2(0.5, 0.8660254)), g.x); }
    float printed(vec2 p) { return inked(p, vec2(0.0, 0.8)); }`)
    .replace('occ = ', 'mk = texture2D(uMask, vNormalMapUv).rgb; reg = floor(vEx.x * 8.0 + 0.5); occ = ')
    .replace('#include <color_fragment>', `#include <color_fragment>
    float x = vRest.x, y = vRest.y, z = vRest.z, front = step(0.004, z); vec3 col; float w = length(fwidth(vNormalMapUv)) * uSize;
    if (reg < 1.5 || reg > 4.5 && reg < 5.5) {
      float m = 0.0, body = 1.0 - step(0.5, reg), blank = front < 0.5 && abs(x) < 0.16 && y < 1.47 && body > 0.5 ? 0.0 : 1.0, ax = max(w * 7.0, 0.02); vec3 mid = uDark;      // Rückennummer steht immer auf einfarbigem Feld
      if (uPat < 0.5) m = 0.32 * smoothstep(0.35, 0.65, abs(fract(x * 11.0) - 0.5) * 2.0);
      else if (uPat < 1.5) m = 0.0;
      else if (uPat < 2.5) m = blank * smoothstep(0.5 - ax, 0.5 + ax, abs(fract(y * 7.5) - 0.5) * 2.0);
      else if (uPat < 3.5) m = blank * smoothstep(-0.002, 0.002, x);
      else if (uPat < 4.5) m = body * blank * smoothstep(0.052, 0.048, abs(y - 1.24 - x * 1.15));
      else if (uPat < 5.5) m = blank * smoothstep(0.5 - ax, 0.5 + ax, abs(fract(x * 7.4 + 0.5) - 0.5) * 2.0);
      else if (uPat < 6.5) m = smoothstep(1.5, 0.98, y);
      else if (uPat > 7.5) {                                    // Saison und Shop: Zacken, Waben, Wellen, Karo, Schweif, Pixel, Brustring, Nordlicht. Brustnummer und Wappen bleiben frei
        float chest = front > 0.5 ? smoothstep(0.052, 0.078, max(abs(abs(x) - 0.08), abs(y - 1.373))) : 1.0;
        if (uPat < 8.5) m = smoothstep(0.5 - ax, 0.5 + ax, abs(fract((y + abs(fract(x * 7.0) - 0.5) * 0.11) * 6.4) - 0.5) * 2.0);
        else if (uPat < 9.5) m = smoothstep(0.085 + ax * 0.5, 0.085 - ax * 0.5, comb(vec2(x, y) * 15.0)) * smoothstep(1.52, 1.02, y);
        else if (uPat < 10.5) m = smoothstep(0.5 - ax, 0.5 + ax, abs(fract((y + 0.016 * sin(x * 26.0)) * 7.0) - 0.5) * 2.0) * smoothstep(1.56, 1.16, y);
        else if (uPat < 11.5) m = smoothstep(-ax * 1.6, ax * 1.6, sin(x * 39.0) * sin((y - 0.02) * 39.0));
        else if (uPat < 12.5) {                                  // Schweif: steigt von der Hüfte schräg auf und endet in einem hellen Kopf
          vec2 q = vec2(front > 0.5 ? x : -x, y) - vec2(0.105, 1.265); float u = dot(q, vec2(-0.72, -0.694)), v = dot(q, vec2(0.694, -0.72)), wide = 0.034 + 0.16 * u, core = smoothstep(0.036 + ax * 0.05, 0.034, length(q)), hair = 0.5 + 0.5 * sin(v / max(wide, 0.01) * 15.0);
          float tail = smoothstep(1.0, 0.86, abs(v) / max(wide, 0.001)) * step(0.0, u) * smoothstep(0.46, 0.05, u) * mix(1.0, smoothstep(0.25, 0.75, hair), smoothstep(0.03, 0.20, u)); m = max(core, tail) * body; mid = mix(uDark, uTrim, max(core, tail * smoothstep(0.16, 0.0, u))); }
        else if (uPat < 13.5) { vec2 c = floor(vec2(x, y) / 0.033); float h = hash(c + 3.0); m = step(h, smoothstep(1.46, 0.94, (c.y + 0.5) * 0.033) * 1.05); mid = mix(uDark, mix(uJersey, uDark, 0.5), step(0.72, hash(c + 40.0))); }
        else if (uPat < 14.5) { float d = abs(y - 1.262), e = max(w, 0.001); m = body * smoothstep(0.050 + e, 0.050 - e, d); mid = mix(uDark, uTrim, smoothstep(0.041 - e, 0.041 + e, d)); chest = 1.0; }
        else {                                                   // Nordlicht: wehende Vorhänge, unten scharf, nach oben auslaufend
          float s = front > 0.5 ? x : 0.7 - x, h = y - 0.2 * step(0.5, reg), low = 1.02 + 0.05 * sin(s * 13.0 + 0.6) + 0.02 * sin(s * 31.0), u = h - low, ray = 0.5 + 0.5 * sin(s * 95.0 + 5.0 * sin(s * 17.0)); m = smoothstep(-0.012, 0.020, u) * smoothstep(0.26, 0.02, u) * (0.62 + 0.38 * ray);
          float u2 = h - low - 0.12 - 0.03 * sin(s * 19.0); m = max(m, 0.85 * smoothstep(-0.012, 0.02, u2) * smoothstep(0.20, 0.02, u2) * (0.55 + 0.45 * ray)) * smoothstep(1.35, 1.24, h); mid = mix(uDark, uTrim, smoothstep(0.03, 0.17, u)); }
        m *= blank * chest; }
      else { vec2 q = texture2D(uShard, vec2((front > 0.5 ? x : -x) + 0.5, 1.72 - y)).rg; float keep = front > 0.5 ? smoothstep(0.05, 0.16, length(vec2(x * 0.9, y - 1.27))) * smoothstep(0.055, 0.085, max(abs(abs(x) - 0.08), abs(y - 1.373))) : smoothstep(0.12, 0.19, max(abs(x), abs(y - 1.3))); q *= keep; m = q.r; mid = mix(uDark, uTrim, step(q.r, q.g)); m = max(q.r, q.g); }
      col = mix(uJersey, mid, m);
      if ((uPat < 1.5 || uPat > 5.5 && uPat < 6.5) && body > 0.5 && y < 1.36) col = mix(uDark, col, smoothstep(0.022, 0.026, abs(z - 0.002) + 0.06 * smoothstep(1.24, 1.36, y)));      // Seitenteile
      float tone = abs(fract((x * 0.9 + y) * 9.0) - 0.5) * abs(fract((y - x * 0.9) * 9.0) - 0.5) * 4.0; col *= 0.965 + 0.07 * smoothstep(0.25, 0.75, tone);      // dezentes eingewebtes Rautenmuster
      col = mix(col, uTrim, mk.g);
      if (body > 0.5) {
        float ink = front < 0.5 ? max(printed(vec2(0.5 - x / 0.25, (y - 1.29) / 0.27 + 0.5)), inked(vec2(0.5 - x / 0.29, (y - 1.42) / 0.058 + 0.5), vec2(0.8, 0.2))) : printed(vec2(0.5 + (x + 0.075) / 0.088, (y - 1.372) / 0.092 + 0.5));
        if (uPat > 3.5 && uPat < 4.5 && front > 0.5) ink = 0.0;                          // die Schärpe ersetzt die Brustnummer
        col = mix(col, uTrim, ink);
        if (front > 0.5) {                                       // Wappen: Schild mit Rand und Balken
          vec2 q = vec2(x - 0.085, y - 1.375); float shield = max(abs(q.x) - 0.021 * sqrt(clamp((q.y + 0.03) / 0.034, 0.0, 1.0)), abs(q.y) - 0.028);
          float a = uHasNum * smoothstep(0.0008, -0.0008, shield); vec3 crest = mix(uDark, uTrim, step(-0.0035, shield)); crest = mix(crest, vec3(0.95, 0.72, 0.2), step(abs(q.y - 0.004 - q.x * 0.5), 0.0045) * step(shield, -0.005)); col = mix(col, crest, a);
        }
      }
    } else if (reg < 2.5) { if (y > 0.905) discard; col = mix(uShorts, uJersey, mk.b); col = mix(col, uTrim, mk.g); col = mix(col, distance(uTrim, uShorts) > 0.35 ? uTrim : uJersey, front * printed(vec2(0.5 + (x - 0.135) / 0.078, (y - 0.745) / 0.082 + 0.5))); }
    else if (reg < 3.5) {                                        // Stutzen greifen das Muster des Trikots auf
      float s = 0.0, e = max(w, 0.0015); if (uPat > 1.5 && uPat < 2.5) s = smoothstep(0.5 - e * 26.0, 0.5 + e * 26.0, abs(fract(y * 13.0) - 0.5) * 2.0); else if (uPat > 2.5 && uPat < 3.5) s = smoothstep(0.29 + e, 0.29 - e, y); else if (uPat > 3.5 && uPat < 4.5) s = smoothstep(0.024 + e, 0.024 - e, abs(y - 0.33 - abs(z) * 0.5)); else if (uPat > 4.5 && uPat < 5.5) s = smoothstep(0.012 + e, 0.012 - e, min(abs(y - 0.40), abs(y - 0.35))); else if (uPat > 5.5 && uPat < 6.5) s = smoothstep(0.42, 0.14, y); else if (uPat > 7.5) s = smoothstep(0.014 + e, 0.014 - e, min(abs(y - 0.40), abs(y - 0.345))); else if (uPat > 6.5) s = smoothstep(e, -e, max(abs(z + (y - 0.31) * 0.4) - 0.045 * clamp((0.40 - y) / 0.16, 0.0, 1.0), abs(y - 0.31) - 0.085));
      col = mix(uSock, distance(uSock, uDark) > 0.22 ? uDark : uJersey, s); col = mix(col, uTrim, mk.g); col *= 1.0 - 0.13 * smoothstep(0.004, 0.0012, w) * (0.5 + 0.5 * sin(x * 1150.0)); }      // Rippstrick
    else if (reg < 4.5) {                                        // Schuh: Schaft, Strick und Schnürung (part < 0), Sohle und Stollen (part > 0)
      col = mix(mix(uBoot, uAccent, mk.g), vec3(0.86), mk.b); float part = vEx.x * 8.0 - 4.0; vec2 k = vNormalMapUv * uSize; float near = smoothstep(0.0016, 0.0005, w);
      if (part < -0.1) col *= 1.0 - 0.22 * near * (0.5 - 0.5 * sin(k.x * 2600.0) * sin(k.y * 2100.0)); else if (part < 0.1) col *= 1.0 - 0.05 * near * (0.5 + 0.5 * sin(k.x * 1900.0) * sin(k.y * 1900.0)); }
    else if (reg < 6.5) col = mix(uGlove, uCuff, mk.g);
    else col = uBand;
    if (reg < 2.5 || reg > 4.5 && reg < 5.5) { vec2 k = vNormalMapUv * uSize * vec2(1500.0, 1150.0); col *= 1.0 - 0.12 * smoothstep(0.0022, 0.0008, w) * (0.5 - 0.5 * sin(k.x) * sin(k.y + 1.57 * step(0.0, sin(k.x * 0.5)))); }
    diffuseColor.rgb = col * (0.8 + 0.2 * smoothstep(0.1, 0.8, mk.r));`);
  s.fragmentShader = after(s.fragmentShader, 'roughnessmap_fragment', 'if (reg > 3.5 && reg < 4.5) { float part = vEx.x * 8.0 - 4.0; roughnessFactor = part < -0.1 ? 0.86 : part > 0.1 ? 0.30 : 0.42; } else if (reg > 5.5 && reg < 6.5) roughnessFactor = 0.62;');
  s.fragmentShader = before(s.fragmentShader, 'opaque_fragment', 'if (reg < 3.5) outgoingLight += diffuseColor.rgb * occ * 0.16 * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);');
}

/** Brille, Maske, Schal, Bandagen, Armling. vEx.y = Kennzahl aus art/pipeline/build_gear.py: 0/1 Kunststoff in Haupt- und Zweitfarbe, 2/3 Stoff in Haupt- und Zweitfarbe, 4 Karbongewebe. */
function gearShader(s) {
  Object.assign(s.uniforms, this.userData.u); shade(s);
  s.fragmentShader = after(s.fragmentShader, 'common', 'uniform vec3 uMain, uSide; uniform float uMetal; float zone, weave;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      zone = floor((1.0 - vEx.y) * 8.0 + 0.5); float two = step(0.5, zone) * step(zone, 1.5) + step(2.5, zone) * step(zone, 3.5), far = length(fwidth(vRest)); vec3 col = mix(uMain, uSide, two); weave = 0.0;
      if (zone > 3.5) { vec2 c = vec2(vRest.x + vRest.z * 0.6, vRest.y) * 210.0; weave = (step(0.5, fract((floor(c.x) + floor(c.y)) * 0.25)) - 0.5) * smoothstep(0.004, 0.001, far) * (1.0 - uMetal); col = mix(uMain, uSide, 0.28 + 0.55 * weave); if (uMetal > 0.5) col = uMain; }
      else if (zone > 1.5) { float a = atan(vRest.x, vRest.z); col *= 1.0 - 0.20 * smoothstep(0.0024, 0.0008, far) * (0.5 - 0.5 * sin(vRest.y * 1500.0 + 1.6 * sin(a * 160.0))); }
      diffuseColor.rgb = col;`);
  s.fragmentShader = after(after(s.fragmentShader, 'roughnessmap_fragment', 'roughnessFactor = zone > 3.5 ? mix(0.30 + 0.16 * weave, 0.26, uMetal) : zone > 1.5 ? 0.92 : 0.36;'), 'metalnessmap_fragment', 'metalnessFactor = zone > 3.5 || zone < 1.5 ? uMetal * 0.92 : 0.0;');
}

/** Eigene Schrift (assets/fonts, OFL), damit Nummern auf jedem Gerät gleich aussehen. */
export const FONT = "'Barlow Condensed','Arial Narrow',sans-serif";
/** Rückennummer (untere vier Fünftel) und Name darüber in einem Bild. */
function print(number, name) {
  const w = data.small ? 256 : 512, k = w / 256, c = document.createElement('canvas'); c.width = w; c.height = w * 1.25; const x = c.getContext('2d'); x.scale(k, k); x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff';
  x.font = `700 268px ${FONT}`; x.fillText(number, 128, 288, 240); x.font = `700 56px ${FONT}`; x.fillText(name.toUpperCase(), 128, 48, 248);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}

const SHOULDER = [0, -0.007, 0.012], WIDE = [1, 0.95, 1.055], HANG = [10, 13, 17], NUDE = new THREE.MeshBasicMaterial();      // Schulterbreite und Statur je Körperbau, Frisuren mit hängendem Haar

export class Figure {
  /** kit: Trikot · look: Aussehen aus shared/roster.js · variant: sorgt dafür, dass nicht alle gleich jubeln und atmen */
  constructor(kit, number = '', look = defaultLook(0), { name = '', variant = 0 } = {}) {
    const col = () => ({ value: new THREE.Color() }), num = v => ({ value: v }); this.move = new THREE.Vector2(); this.tint = col(); this.tile = num(new THREE.Vector2()); this.hang = num(0); this.face = num(null); this.scalp = num(data.scalp); this.grid = num(new THREE.Vector2(0.25, 0.25));
    this.u = { uJersey: col(), uDark: col(), uTrim: col(), uShorts: col(), uSock: col(), uGlove: col(), uCuff: col(), uBoot: col(), uAccent: col(), uBand: col(), uNum: num(null), uMask: num(data.kitM), uShard: num(data.shard), uHasNum: num(0), uPat: num(0), uSize: num(data.meta.atlas), uMove: num(this.move) };
    this.cloth = new THREE.MeshStandardMaterial({ roughness: 0.82, side: THREE.DoubleSide, normalMap: data.kitN, normalScale: new THREE.Vector2(1.7, 1.7) }); this.cloth.userData.u = this.u; this.cloth.onBeforeCompile = kitShader; this.cloth.customProgramCacheKey = () => 'trikot';
    this.headMat = skin({ map: data.faces[0].map.value, normalMap: data.headN }, { uScalp: this.scalp, uGrid: this.grid, uTile: this.tile, uTint: this.tint, uSkin: this.bare = col() }); this.hairMat = hair(data.hairT, { uHang: this.hang, uMove: num(this.move) }); this.trimMat = hair(data.hairT, { uHang: num(0), uMove: num(this.move) });
    this.gear = [0, 1, 2].map(() => { const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }); m.userData.u = { uMain: col(), uSide: col(), uMetal: num(0) }; m.onBeforeCompile = gearShader; m.customProgramCacheKey = () => 'ausruestung'; return m; }); this.lens = new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.04, metalness: 0.15, envMapIntensity: 1.6, depthWrite: false });
    const { list, top, by } = buildBones(data); this.b = by; this.root = new THREE.Group(); this.skeleton = new THREE.Skeleton(list, data.inv); this.body = new THREE.Group(); this.body.add(top); this.root.add(this.body); this.level = 0;
    this.meshes = Object.fromEntries([['body', NUDE], ['kit', this.cloth], ['boot', this.cloth], ['long', this.cloth], ['glove', this.cloth], ['band', this.cloth], ['tape', this.cloth], ['head', this.headMat], ['hair', this.hairMat], ['trim', this.trimMat], ['face', this.gear[0]], ['neck', this.gear[1]], ['limb', this.gear[2]], ['lens', this.lens]].map(([part, mat]) => {
      const m = new THREE.SkinnedMesh(data.geo.body_0, mat); m.bind(this.skeleton, new THREE.Matrix4()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (part === 'lens') m.castShadow = false; this.body.add(m); return [part, m];
    }));
    this.mover = new Mover(this.body, by, data.clips, data.info, data.rest, variant); this.arms = ['L', 'R'].map(S => [by['armU' + S], by['armU' + S].position.clone(), new THREE.Vector3(S === 'L' ? 1 : -1, 0, 0).transformDirection(data.rest['clav' + S])]);
    this.wear(kit, number, name); this.dress(look);
  }

  /** Trikot, Nummer und Name wechseln, ohne die Figur neu zu bauen. */
  wear(kit, number = '', name = '') {
    const u = this.u; this.kit = kit; for (const [k, v] of [['uJersey', kit.jersey], ['uDark', kit.second], ['uTrim', kit.trim], ['uShorts', kit.shorts], ['uSock', kit.sock], ['uGlove', kit.glove ?? 0xffffff]]) u[k].value.set(v);
    u.uPat.value = kit.pat; u.uHasNum.value = kit.plain ? 0 : 1; const text = kit.plain ? '' : `${number}|${name}`; if (text !== this.text) { this.text = text; u.uNum.value?.dispose(); u.uNum.value = print(kit.plain ? '' : String(number), kit.plain ? '' : name); } if (this.look) this.dress(this.look);
  }

  /** Gesicht, Körperbau, Frisur, Haarfarbe, Schuhe und Zubehör wechseln: nur andere Netze und Farben, Skelett und Bewegung laufen weiter. */
  dress(look) {
    if (needsGear(look) && !data.pack.ready) { data.pack.load().then(() => { if (this.look === look && !this.gone) this.dress(look); }, e => console.warn(e)); }
    const has = data.pack.ready, worn = (l, i) => { const o = l[i || 0][1]; return o.part && (has || o.part === 'glove') ? o : null; }, who = look[0], style = look[1] < HAIR2 || has ? look[1] : STAND_IN[look[1] - HAIR2], tint = look[2], boots = look[3], gear = look[4], face = worn(FACE, look[9]), neck = worn(NECK, look[10]), limb = worn(LIMB, look[11]); this.look = look; const p = PLAYERS[who], g = GEAR[gear][1], shoe = BOOTS[boots], kit = this.kit, f = data.faces[who], natural = data.meta.faces[who].hair; f.load().then(() => { if (this.look?.[0] === who && !this.gone) this.headMat.map = f.map.value; }, e => console.warn(e)); this.headMat.map = f.map.value;
    this.meshes.body.material = data.skins[who]; this.tint.value.setRGB(...(TINT[tint][1] ?? natural)); this.hairMat.color.copy(this.tint.value); this.trimMat.color.setRGB(...natural); this.bare.value.setRGB(...data.meta.faces[who].tone).multiplyScalar(1.25); const own = style >= HAIR2; this.scalp.value = own ? data.pack.scalp : data.scalp; this.grid.value.set(0.25, own ? 1 : 0.25); if (own) this.tile.value.set(style - HAIR2, 0); else this.tile.value.set(style % 4, Math.floor(style / 4)); this.hang.value = HANG.includes(style) ? 1 : 0;
    this.mover.joy(CHEERS[look[5] || 0]?.[1]); this.u.uBand.value.set(g.col ?? kit.trim); this.u.uBoot.value.set(shoe[2] ?? kit.boot); this.u.uAccent.value.set(shoe[3] ?? kit.accent);
    const model = shoe[1] >= BOOT2 && !has ? 1 : shoe[1]; this.meshes.boot.material = model < BOOT2 ? this.cloth : this.shoe ??= this.cleat(); const hands = limb?.part === 'glove' && kit.glove === undefined, sleeved = g.sleeve || kit.glove !== undefined;
    this.u.uGlove.value.set(kit.glove ?? limb?.a ?? 0xffffff); this.u.uCuff.value.set(hands ? limb.b : kit.second); [face, neck, limb].forEach((o, i) => { const u = this.gear[i].userData.u; if (o) { u.uMain.value.set(o.a ?? kit.second); u.uSide.value.set(o.b ?? kit.trim); u.uMetal.value = o.metal || 0; } }); if (face?.lens) { this.lens.color.set(face.lens[0]); this.lens.opacity = face.lens[1]; }
    this.parts = { body: ['body', p.build], kit: ['kit', p.build], boot: ['boot' + model], head: ['head', who], hair: ['hair' + style], trim: ['trim' + who], long: (g.sleeve || kit.glove !== undefined) && ['long', p.build], glove: (hands || kit.glove !== undefined) && ['glove'], band: g.band && ['band'], tape: g.tape && !sleeved && !hands && ['tape'],
      face: face && [face.part, who], lens: face?.lens && ['glas', who], neck: neck && [neck.part], limb: limb && !hands && limb.part !== 'glove' && !(limb.part === 'armling' && sleeved) && [limb.part, p.build] };
    this.size = p.tall / TALL; const w = this.size * WIDE[p.build]; this.body.scale.set(w, this.size, w); this.mover.size = w; this.b.head.scale.setScalar(this.size ** -0.6); for (const [bone, at, way] of this.arms) bone.position.copy(at).addScaledVector(way, SHOULDER[p.build]);      // kleine Spieler haben im Verhältnis größere Köpfe
    this.level = -1; this.detail(0);
  }

  /** Schuhe aus dem Shop haben ein eigenes Bild, sonst ist alles wie beim übrigen Stoff. */
  cleat() { const m = new THREE.MeshStandardMaterial({ roughness: 0.82, side: THREE.DoubleSide, normalMap: data.pack.bump, normalScale: new THREE.Vector2(1.7, 1.7) }); m.userData.u = { ...this.u, uMask: { value: data.pack.mask }, uSize: { value: data.pack.atlas } }; m.onBeforeCompile = kitShader; m.customProgramCacheKey = () => 'trikot'; return m; }

  /** Detailstufe: true = voll, false = leicht, 2 = nur Umriss (Schatten). Bausteine ohne diese Stufe fallen weg. */
  detail(v) { const l = v === true ? 0 : v === false ? 1 : v; if (l === this.level) return; this.level = l; for (const part in this.meshes) { const p = this.parts[part], g = p && shape(data, p[0], l, p[1]); this.meshes[part].visible = !!g; if (g) this.meshes[part].geometry = g; } }

  dispose() { this.gone = true; this.root.removeFromParent(); this.skeleton.dispose(); this.mover.dispose(); for (const m of [this.cloth, this.headMat, this.hairMat, this.trimMat, ...this.gear, this.lens, this.shoe]) m?.dispose(); this.u.uNum.value.dispose(); }

  /** s: { x, z, y, ry, vx, vz, act, dz, goalie, own, alert, wind } · look: Punkt, zu dem der Kopf schaut */
  update(s, dt, look) {
    this.mover.update(s, dt, look); this.move.set(this.mover.phase * 6.283, Math.min(1.1, this.mover.v / 7.5) + 0.06);
    this.root.position.set(s.x, s.y || 0, s.z); this.root.rotation.y = s.ry;
  }
}
