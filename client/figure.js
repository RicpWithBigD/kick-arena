// Spielerfigur: Modelle aus Blender (art/README.md, assets/LIZENZEN.md) laden, einfärben und bewegen (moves.js).
// Alle Figuren teilen sich Netze, Bilder und Clips; jede hat nur ein eigenes Skelett und eigene Trikotfarben.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Mover, WALL } from './moves.js';

export { WALL };
/** Erhöhen, wenn sich Modelle oder Texturen ändern: Browser behalten sie sonst bis zu einer Stunde und mischen alt mit neu. */
export const ASSET_V = 4;

/** Dummys der Freistoßmauer. Alle übrigen Trikots stehen in shared/kits.js. */
export const DUMMY = { pat: 1, jersey: 0x59626f, second: 0x434b57, trim: 0xf0b400, shorts: 0x333944, sock: 0x59626f, boot: 0x23272e, accent: 0x8a919c, plain: 1 };

let data = null;
/** Lädt Modelle, Texturen und Bewegungen einmalig. Muss vor der ersten Figur abgeschlossen sein. small: halbe Texturgröße fürs Handy. */
export async function loadFigures(small = false) {
  if (data) return;
  const url = n => new URL(`./assets/${n}?v=${ASSET_V}`, import.meta.url).href, json = async n => { const r = await fetch(url(n)); if (!r.ok) throw new Error('Spielermodell fehlt: ' + n); return r.json(); };
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), pic = async (n, size, color) => {
    const r = await fetch(url(n)); if (!r.ok) throw new Error('Textur fehlt: ' + n); const w = small ? size / 2 : size, t = new THREE.Texture(await createImageBitmap(await r.blob(), { resizeWidth: w, resizeHeight: w, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
    t.flipY = false; t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = small ? 4 : 8; t.needsUpdate = true; return t;
  };
  const [meta, info, model, anim, kitM, kitN, bodyC, bodyN, headN, hairT] = await Promise.all([json('players.json'), json('moves.json'), loader.loadAsync(url('players.glb')), loader.loadAsync(url('moves.glb')), pic('kit_m.webp', 2048), pic('kit_n.webp', 2048), pic('body_c.webp', 1024, 1), pic('body_n.webp', 512), pic('head_n.webp', 1024), pic('hair.webp', 512)]);
  const heads = await Promise.all(meta.chars.map((c, i) => pic(`head${i}_c.webp`, 1024, 1)));
  data = prepare(meta, info, model.scene, anim.animations);
  Object.assign(data, { kitM, kitN, shard: shards(small ? 256 : 512) });
  data.chars = meta.chars.map((c, i) => ({ ...c, skin: skin({ map: bodyC, normalMap: bodyN, color: new THREE.Color(...c.tone).multiplyScalar(2) }), head: skin({ map: heads[i], normalMap: headN }, true), hair: hair(hairT, c) }));
}

/** Netze und Skelett aus der geladenen Szene lesen. Auch von den Tests benutzt. */
export function prepare(meta, info, scene, animations) {
  const geo = {}, bones = []; let first = null; scene.updateMatrixWorld(true);
  scene.traverse(o => { if (o.isSkinnedMesh) { first ??= o; const g = o.geometry; if (g.attributes.uv1) { g.setAttribute('ex', g.attributes.uv1); g.deleteAttribute('uv1'); } g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.6); geo[o.name] = g; } });
  const sk = first.skeleton; for (const b of sk.bones) bones.push({ name: b.name, parent: sk.bones.indexOf(b.parent), pos: b.position.clone(), rot: b.quaternion.clone() });
  return { meta, info, geo, bones, inv: sk.boneInverses, rest: Object.fromEntries(sk.bones.map((b, i) => [b.name, sk.boneInverses[i]])), clips: Object.fromEntries(animations.map(a => [a.name, a])) };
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

/** Haut: Licht streut an der Schattengrenze rötlich weiter, sonst wirkt sie wie Plastik. Beim Kopf ist vEx.y = 1 das Auge: glatt und nass. */
function skin(o, face) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.5, ...o }); m.normalScale.setScalar(0.8);
  m.onBeforeCompile = s => {
    shade(s); if (face) s.fragmentShader = after(after(s.fragmentShader, 'roughnessmap_fragment', 'roughnessFactor = mix(roughnessFactor, 0.07, vEx.y);'), 'normal_fragment_maps', 'normal = normalize(mix(normal, nonPerturbedNormal, vEx.y));');
    s.fragmentShader = before(s.fragmentShader, 'opaque_fragment', `float edge = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.5); vec3 lit = reflectedLight.directDiffuse; float mid = dot(lit, vec3(0.33)) / max(dot(diffuseColor.rgb, vec3(0.33)), 0.01);
      outgoingLight += diffuseColor.rgb * vec3(0.15, 0.035, 0.018) * (0.3 + edge + 0.9 * smoothstep(0.0, 0.12, mid) * smoothstep(0.42, 0.12, mid)) * occ${face ? ' * (1.0 - vEx.y)' : ''};`);
  }; m.customProgramCacheKey = () => (face ? 'kopf' : 'haut'); return m;
}

/** Haare: Strähnenbild (Helligkeit, Deckung) mal Haarfarbe, am Ansatz läuft die Kappe aus. Glanz sitzt quer zur Strähne. */
function hair(map, c) {
  const m = new THREE.MeshStandardMaterial({ map, color: new THREE.Color(...c.hair), roughness: 0.78, envMapIntensity: 0.35, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    shade(s); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'vec4 h = texture2D(map, vMapUv); diffuseColor.rgb *= pow(h.r, 1.3) * 2.1; float mip = max(0.0, log2(length(fwidth(vMapUv)) * 360.0)); diffuseColor.a = h.a * (1.0 + 0.45 * mip) * smoothstep(0.15, 0.85, vEx.y + (h.r - 0.5) * 0.7 * step(vEx.y, 0.98));');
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
  s.fragmentShader = after(s.fragmentShader, 'common', `uniform vec3 uJersey, uDark, uTrim, uShorts, uSock, uGlove, uBoot, uAccent; uniform sampler2D uNum, uMask, uShard; uniform float uHasNum, uPat, uSize; vec3 mk; float reg;
    float printed(vec2 p) { return all(greaterThan(p, vec2(0.0))) && all(lessThan(p, vec2(1.0))) ? texture2D(uNum, p).a * uHasNum : 0.0; }`)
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
      else { vec2 q = texture2D(uShard, vec2((front > 0.5 ? x : -x) + 0.5, 1.72 - y)).rg; float keep = front > 0.5 ? smoothstep(0.05, 0.16, length(vec2(x * 0.9, y - 1.27))) * smoothstep(0.055, 0.085, max(abs(abs(x) - 0.08), abs(y - 1.373))) : smoothstep(0.12, 0.19, max(abs(x), abs(y - 1.3))); q *= keep; m = q.r; mid = mix(uDark, uTrim, step(q.r, q.g)); m = max(q.r, q.g); }
      col = mix(uJersey, mid, m);
      if ((uPat < 1.5 || uPat > 5.5 && uPat < 6.5) && body > 0.5 && y < 1.36) col = mix(uDark, col, smoothstep(0.022, 0.026, abs(z - 0.002) + 0.06 * smoothstep(1.24, 1.36, y)));      // Seitenteile
      float tone = abs(fract((x * 0.9 + y) * 9.0) - 0.5) * abs(fract((y - x * 0.9) * 9.0) - 0.5) * 4.0; col *= 0.965 + 0.07 * smoothstep(0.25, 0.75, tone);      // dezentes eingewebtes Rautenmuster
      col = mix(col, uTrim, mk.g);
      if (body > 0.5) {
        float ink = front < 0.5 ? printed(vec2(0.5 - x / 0.25, (y - 1.3) / 0.27 + 0.5)) : printed(vec2(0.5 + (x + 0.075) / 0.088, (y - 1.372) / 0.092 + 0.5));
        if (uPat > 3.5 && uPat < 4.5 && front > 0.5) ink = 0.0;                          // die Schärpe ersetzt die Brustnummer
        col = mix(col, uTrim, ink);
        if (front > 0.5) {                                       // Wappen: Schild mit Rand und Balken
          vec2 q = vec2(x - 0.085, y - 1.375); float shield = max(abs(q.x) - 0.021 * sqrt(clamp((q.y + 0.03) / 0.034, 0.0, 1.0)), abs(q.y) - 0.028);
          float a = uHasNum * smoothstep(0.0008, -0.0008, shield); vec3 crest = mix(uDark, uTrim, step(-0.0035, shield)); crest = mix(crest, vec3(0.95, 0.72, 0.2), step(abs(q.y - 0.004 - q.x * 0.5), 0.0045) * step(shield, -0.005)); col = mix(col, crest, a);
        }
      }
    } else if (reg < 2.5) { if (y > 0.905) discard; col = mix(uShorts, uJersey, mk.b); col = mix(col, uTrim, mk.g); col = mix(col, distance(uTrim, uShorts) > 0.35 ? uTrim : uJersey, front * printed(vec2(0.5 + (x - 0.135) / 0.078, (y - 0.745) / 0.082 + 0.5))); }
    else if (reg < 3.5) { col = mix(uSock, uTrim, mk.g); col *= 1.0 - 0.13 * smoothstep(0.004, 0.0012, w) * (0.5 + 0.5 * sin(x * 1150.0)); }      // Rippstrick
    else if (reg < 4.5) { col = mix(mix(uBoot, uAccent, mk.g), vec3(0.9), mk.b); }
    else col = mix(uGlove, uDark, mk.g);
    if (reg < 2.5 || reg > 4.5 && reg < 5.5) { vec2 k = vNormalMapUv * uSize * vec2(1500.0, 1150.0); col *= 1.0 - 0.12 * smoothstep(0.0022, 0.0008, w) * (0.5 - 0.5 * sin(k.x) * sin(k.y + 1.57 * step(0.0, sin(k.x * 0.5)))); }
    diffuseColor.rgb = col * (0.8 + 0.2 * smoothstep(0.1, 0.8, mk.r));`);
  s.fragmentShader = after(s.fragmentShader, 'roughnessmap_fragment', 'if (reg > 3.5 && reg < 4.5) roughnessFactor = 0.34; else if (reg > 5.5) roughnessFactor = 0.62;');
  s.fragmentShader = before(s.fragmentShader, 'opaque_fragment', 'if (reg < 3.5) outgoingLight += diffuseColor.rgb * occ * 0.16 * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);');
}

function numberTexture(text, color) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'); x.font = "700 236px 'Bahnschrift Condensed','Bahnschrift','Arial Narrow',sans-serif"; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = color; x.fillText(text, 128, 212, 240);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}

export class Figure {
  constructor(kit, number = '', look = 0) {
    const n = data.chars.length, c = this.char = data.chars[look % n], col = h => ({ value: new THREE.Color(h) }), k = look % n;
    this.num = numberTexture(kit.plain ? '' : number, '#fff'); this.move = new THREE.Vector2(); this.variant = look;
    const u = { uJersey: col(kit.jersey), uDark: col(kit.second), uTrim: col(kit.trim), uShorts: col(kit.shorts), uSock: col(kit.sock), uGlove: col(kit.glove ?? 0xffffff), uBoot: col(kit.boot), uAccent: col(kit.accent), uNum: { value: this.num }, uMask: { value: data.kitM }, uShard: { value: data.shard }, uHasNum: { value: kit.plain ? 0 : 1 }, uPat: { value: kit.pat }, uSize: { value: data.meta.atlas }, uMove: { value: this.move } };
    const cloth = this.cloth = new THREE.MeshStandardMaterial({ roughness: 0.82, side: THREE.DoubleSide, normalMap: data.kitN, normalScale: new THREE.Vector2(1.7, 1.7) }); cloth.userData.u = u; cloth.onBeforeCompile = kitShader; cloth.customProgramCacheKey = () => 'trikot';
    const { list, top, by } = buildBones(data); this.b = by; this.root = new THREE.Group(); this.skeleton = new THREE.Skeleton(list, data.inv); this.body = new THREE.Group(); this.body.add(top); this.root.add(this.body); this.meshes = [];
    for (const [name, mat] of [['body', c.skin], ['kit', cloth], ...(kit.glove ? [['keeper', cloth]] : []), ['head' + k, c.head], ['hair' + k, c.hair]]) {
      const m = new THREE.SkinnedMesh(data.geo[name + '_0'], mat); m.userData.part = name; m.bind(this.skeleton, new THREE.Matrix4()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.body.add(m); this.meshes.push(m);
    }
    this.size = [1, 0.985, 0.975, 1.015][k]; this.body.scale.setScalar(this.size); this.mover = new Mover(this.body, by, data.clips, data.info, data.rest, look); this.mover.size = this.size; this.level = 0;
  }

  /** Detailstufe: true = voll, false = leicht, 2 = nur Umriss (Schatten, weit weg). */
  detail(v) { const l = v === true ? 0 : v === false ? 1 : v; if (l === this.level) return; this.level = l; for (const m of this.meshes) m.geometry = data.geo[`${m.userData.part}_${l}`]; }

  dispose() { this.root.removeFromParent(); this.skeleton.dispose(); this.mover.dispose(); this.cloth.dispose(); this.num.dispose(); }

  /** s: { x, z, y, ry, vx, vz, act, dz, goalie, own, alert, wind } · look: Punkt, zu dem der Kopf schaut */
  update(s, dt, look) {
    this.mover.update(s, dt, look); this.move.set(this.mover.phase * 6.283, Math.min(1.1, this.mover.v / 7.5) + 0.06);
    this.root.position.set(s.x, s.y || 0, s.z); this.root.rotation.y = s.ry;
  }
}
