// Grafik-Hauptteil: Renderer, Licht, Kamera, Figuren, Ball und Effekte.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildStadium, tex } from './stadium.js';
import { LOOKS, PRACTICE, STREETS } from './venues.js';
import { Props } from './practice.js';
import { Figure, DUMMY, WALL, FONT, lookReady } from './figure.js';
import { getKit, pickOthers } from '../shared/kits.js';
import { PLAYERS, castRoster } from '../shared/roster.js';
import { L, W, GD, BR, ACT, clamp } from '../shared/core.js';
import { chase, viewFor, setPiece } from './camera.js';
import { Stage } from './stage.js';

const lookOf = i => (i === 'training' ? PRACTICE : i === 'street' ? STREETS : LOOKS[i]);
const DUEL = { shooter: 1, keeper: 1 };                        // Rollenwechsel im Duell: Schnitt statt Flug über den Platz
export const css = h => '#' + h.toString(16).padStart(6, '0');

// Eigene Farbabstimmung statt der Standardkurve: satte Mitten, tiefe Schatten mit etwas Nachtblau, weich auslaufende Lichter.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `vec3 CustomToneMapping( vec3 color ) {
  color = max( color * toneMappingExposure, 0.0 ); float l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ); color = max( mix( vec3( l ), color, 1.06 ), 0.0 );
  vec3 c = pow( color, vec3( 1.16 ) ); c = c * 1.32 / ( pow( color, vec3( 1.16 * 0.98 ) ) * 1.06 + 0.62 ); float top = max( c.r, max( c.g, c.b ) );
  c = mix( c, vec3( top ), smoothstep( 0.92, 1.9, top ) * 0.7 ); c += vec3( 0.0, 0.0012, 0.0045 ) * ( 1.0 - smoothstep( 0.0, 0.22, l ) ); return clamp( c, 0.0, 1.0 ); }`);

/** Namensschild in gleichbleibender Bildschirmgröße. own: nur ein Pfeil über der eigenen Figur, der Ring am Boden zeigt den Rest. */
function nameTag(text, color, own) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 80;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true, toneMapped: false, sizeAttenuation: false })); s.renderOrder = own ? 6 : 5; s.center.set(0.5, 0); s.position.y = 2.0;
  s.draw = (txt, card = '') => {
    const g = c.getContext('2d'); g.clearRect(0, 0, 384, 80); g.font = `700 46px ${FONT}`;
    if (own) { g.fillStyle = '#c8ff3d'; g.strokeStyle = 'rgba(8,12,24,.75)'; g.lineWidth = 7; g.lineJoin = 'round'; g.beginPath(); g.moveTo(164, 26); g.lineTo(220, 26); g.lineTo(192, 62); g.closePath(); g.stroke(); g.fill(); if (card) { g.fillStyle = card; g.strokeRect(238, 20, 28, 40); g.fillRect(238, 20, 28, 40); } t.needsUpdate = true; return; }
    const extra = card ? 38 : 0, w = Math.min(370, g.measureText(txt).width + 44 + extra), x = 192 - w / 2;
    g.fillStyle = 'rgba(8,12,24,.78)'; g.beginPath(); g.roundRect(x, 10, w, 58, 12); g.fill(); g.save(); g.clip(); g.fillStyle = color; g.fillRect(x, 10, 11, 58); g.restore();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 196 - extra / 2, 41, 326);
    if (card) { g.fillStyle = card; g.fillRect(x + w - 40, 20, 22, 32); } t.needsUpdate = true;
  };
  s.draw(text); return s;
}

// Handy ("auto"): Auflösung, volle Figuren in der Nähe, Anteil der Zuschauer und Schattengröße. Die Stufe passt sich an die Bildrate an.
export const TIERS = [{ pr: 1.75, near: 1, crowd: 1, shadow: 2048 }, { pr: 1.5, near: 0, crowd: 0.94, shadow: 2048 }, { pr: 1.25, near: 0, crowd: 0.78, shadow: 1024 }, { pr: 1, near: 0, crowd: 0.55, shadow: 1024 }];

/** Vorschaubilder: Abstand, Höhe, Bildwinkel, Drehung, Knochen in der Bildmitte, Verschiebung, Stellen im Aussehen, von denen das Bild abhängt (PART) */
const SNAP = { side: [1.9, 0.08, 16, 1.75, 'head', [0, 0.02], [0, 1, 2]], head: [1.75, 0.02, 15.5, 0.5, 'head', [0, 0.055], [0, 1, 2, 4, 9, 10]], feet: [1.4, 0.5, 13, 0.95, 'footR', [0.05, 0.01], [3]], body: [2.7, 0.05, 23, 0.4, 'head', [0, -0.27], [0, 1, 2, 3, 4, 9, 10, 11]], cheer: [4.6, 0.1, 27, 0.3, '', [0, 1.04], [0, 1, 2, 5]],
  shirt: [3, 0.1, 15.5, 0.32, 'chest', [0, -0.09], [0]], knee: [2.4, 0.1, 13, 0.5, 'legLL', [-0.06, -0.02], [0, 11]], arm: [2.4, 0.15, 15, -0.75, 'armLL', [0, 0.04], [0, 11]], hand: [1.7, 0.1, 13, -0.6, 'handL', [0, 0], [0, 11]] };

export class World {
  constructor(canvas, quality = 'high', tier = 1) {
    const world = this; this.cold = 1; this.quality = quality; this.auto = quality === 'auto'; this.tier = clamp(Math.round(tier) || 0, 0, 3); this.meas = { t: -1.5, n: 0, good: 0, up: 0, stop: 0 };
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality === 'low' || this.auto, powerPreference: 'high-performance' });
    r.toneMapping = THREE.CustomToneMapping; r.toneMappingExposure = 1.04; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog(0x0a1020, 75, 190);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400); this.camera.position.set(-30, 14, 0);
    this.scene.add(this.hemi = new THREE.HemisphereLight(0xc4d2ee, 0x2c3d24, 0.55)); this.fills = [];
    const key = new THREE.DirectionalLight(0xfff6ea, 2.5); key.position.set(-24, 42, 26); key.castShadow = true; key.shadow.mapSize.setScalar(quality === 'high' ? 4096 : this.auto ? TIERS[this.tier].shadow : 2048);
    Object.assign(key.shadow.camera, { left: -38, right: 38, top: 28, bottom: -28, near: 5, far: 110 }); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; this.scene.add(key); this.key = key;
    for (const [x, z] of [[34, -26], [30, 28], [-32, -27]].slice(0, this.auto ? 2 : 3)) {      // Flutlicht aus allen Ecken; auf "Hoch" wirft jedes davon Schatten (der typische Schattenstern)
      const l = new THREE.DirectionalLight(0xe6eeff, 1); l.position.set(x, 36, z); this.scene.add(l); this.fills.push(l);
      if (quality === 'high') { l.shadow.mapSize.setScalar(2048); Object.assign(l.shadow.camera, { left: -38, right: 38, top: 28, bottom: -28, near: 5, far: 110 }); l.shadow.bias = -0.0005; l.shadow.normalBias = 0.035; }
    }
    // Schatten rechnen immer mit der leichten Figur: gleiche Silhouette, ein Fünftel der Dreiecke
    for (const l of [key, ...this.fills]) if (l.shadow) { const up = l.shadow.updateMatrices; l.shadow.updateMatrices = function (...a) { for (const f of world.bodies()) f.detail(2); return up.apply(this, a); }; }
    this.stadium = buildStadium(this.scene, quality);

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BR, 48, 32), new THREE.MeshPhysicalMaterial({ map: tex.ball_c, normalMap: tex.ball_n, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.42, clearcoat: this.auto || quality === 'low' ? 0 : 0.35, clearcoatRoughness: 0.35 })); this.ball.castShadow = this.ball.receiveShadow = true; this.scene.add(this.ball);
    // Kontaktschatten unter Füßen, Körpern und Ball: verankert alles auf dem Rasen, ein einziger Zeichenaufruf
    this.shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3,
      vertexShader: 'varying vec2 vP; varying float vA; void main(){ vP = uv * 2.0 - 1.0; vA = instanceColor.r; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vP; varying float vA; void main(){ float d = dot(vP, vP); if (d > 1.0) discard; float k = 1.0 - d; gl_FragColor = vec4(0.004, 0.012, 0.004, k * k * vA); }' }), 48);
    this.shade.setColorAt(0, new THREE.Color()); this.shade.frustumCulled = false; this.shade.renderOrder = 1; this.scene.add(this.shade); this.spotM = new THREE.Matrix4();
    this.buildTrail(); this.buildConfetti(); this.stage = new Stage(this);
    this.aim = new THREE.Group(); const am = new THREE.MeshBasicMaterial({ color: 0xffd23e, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthTest: false, toneMapped: false });
    this.aim.add(new THREE.Mesh(new THREE.RingGeometry(0.3, 0.37, 40), am), new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), am)); this.aim.children.forEach(m => { m.renderOrder = 4; }); this.scene.add(this.aim);
    this.drop = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 40), am.clone()); this.drop.material.color.set(0xffffff); this.drop.rotation.x = -Math.PI / 2; this.drop.renderOrder = 3; this.drop.visible = false; this.scene.add(this.drop);      // hier kommt ein hoher Ball herunter
    // Ring unter der eigenen Figur: Der helle Bogen ist die Ausdauer (vorn beginnend), die Spitze zeigt die Laufrichtung.
    this.marker = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, uniforms: { uSt: { value: 1 }, uNear: { value: new THREE.Vector2(-1, 0) }, uWay: { value: new THREE.Vector2(1, 0) }, uCol: { value: new THREE.Color(0xc8ff3d) }, uTime: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vP; uniform float uSt, uTime; uniform vec2 uNear, uWay; uniform vec3 uCol;
        void main(){ float r = length(vP), w = max(fwidth(r), 0.004); vec2 d = vP / max(r, 1e-4); float ring = smoothstep(0.03 + w, 0.03, abs(r - 0.6)), a = acos(clamp(dot(d, uNear), -1.0, 1.0)) / 3.14159, on = smoothstep(uSt + 0.012, uSt - 0.004, a);
          float low = step(uSt, 0.25), pulse = 1.0 - low * (0.35 + 0.35 * sin(uTime * 9.0)); vec3 c = mix(uCol, vec3(1.0, 0.27, 0.05), low);
          float along = dot(vP, uWay), across = abs(uWay.x * vP.y - uWay.y * vP.x), tip = smoothstep(w, -w, across - (0.93 - along) * 0.75) * smoothstep(0.73 - w, 0.73 + w, along);
          float glow = 0.12 * exp(-pow((r - 0.6) * 8.0, 2.0)), dark = 0.3 * smoothstep(0.06 + w, 0.045, abs(r - 0.6));
          float k = max(ring * mix(0.34, 0.95 * pulse, on), tip * 0.95); vec3 col = mix(vec3(0.0), mix(mix(vec3(0.75), c, on), c, tip), clamp(k * 1.2, 0.0, 1.0)); gl_FragColor = vec4(col + c * glow, max(k, max(dark, glow))); if (gl_FragColor.a < 0.01) discard;
          #include <colorspace_fragment>
        }` })); this.marker.position.y = 0.02; this.marker.renderOrder = 2; this.scene.add(this.marker);
    // Richtungspfeil beim Zielen am Handy und Ring unter dem Spieler, der eine Karte bekommt
    const wm = new THREE.MeshBasicMaterial({ color: 0xffd23e, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false }), wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(21), 3).setUsage(THREE.DynamicDrawUsage)); wg.setIndex([0, 1, 2, 1, 3, 2, 4, 5, 6]);
    this.way = new THREE.Mesh(wg, wm); this.way.frustumCulled = false; this.way.renderOrder = 3; this.way.visible = false; this.scene.add(this.way);
    this.guilty = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.82, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false })); this.guilty.rotation.x = -Math.PI / 2; this.guilty.position.y = 0.025; this.guilty.visible = false; this.scene.add(this.guilty);
    this.look = new THREE.Vector3(); this.want = new THREE.Vector3(); this.tmp = new THREE.Vector3(); this.ray = new THREE.Raycaster(); this.shake = 0; this.players = []; this.keepers = []; this.wall = []; this.ref = null; this.time = 0; this.turn = 0.35; this.held = false; this.thumbs = new Map(); this.jobs = []; this.old = []; this.oldAge = 0;
    if (quality !== 'low' && !this.auto) {
      this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
      this.composer.addPass(new RenderPass(this.scene, this.camera)); this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.16, 0.55, 1.6)); this.composer.addPass(new OutputPass());
    }
    this.props = new Props(this.scene); this.setVenue(0); this.resize(); addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = innerWidth || 1, h = innerHeight || 1, pr = Math.min(devicePixelRatio || 1, this.quality === 'high' ? 2 : this.quality === 'mid' ? 1.25 : this.auto ? TIERS[this.tier].pr : 1) * (this.sharp ?? 1);
    this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false); this.composer?.setPixelRatio(pr); this.composer?.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  buildTrail() {
    const n = this.trailN = 26, g = new THREE.BufferGeometry(); this.trailPts = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage)); const c = new Float32Array(n * 6), idx = [];
    for (let i = 0; i < n; i++) { const v = (1 - i / n) ** 2; c.fill(v, i * 6, i * 6 + 6); if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setIndex(idx);
    this.trail = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x9fd0ff, vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false })); this.trail.frustumCulled = false; this.scene.add(this.trail);
  }

  buildConfetti() {
    const n = 420; this.conf = { t: 0, p: new Float32Array(n * 3), v: new Float32Array(n * 3), n };
    this.confMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.08), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), n); this.confMesh.frustumCulled = false; this.confMesh.setColorAt(0, new THREE.Color(1, 1, 1)); this.scene.add(this.confMesh); this.dummy = new THREE.Object3D();
  }

  celebrate(team, ball) {
    const c = [new THREE.Color(this.kits[team].jersey), new THREE.Color('#fff'), new THREE.Color('#ffd23e')], { p, v, n } = this.conf;
    for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; p.set([ball.x ? Math.sign(ball.x) * (L - 1) : (Math.random() * 2 - 1) * (L - 3), 0.5, s * (W - 1)], i * 3); v.set([ball.x ? -Math.sign(ball.x) * Math.random() * 13 : 0, 9 + Math.random() * 9, -s * Math.random() * 15], i * 3); this.confMesh.setColorAt(i, c[i % 3]); }
    this.confMesh.instanceColor.needsUpdate = true; this.conf.t = 5; this.confMesh.visible = true; this.shake = 0.5; this.stadium.joy(team, 1); this.stadium.joy(1 - team, 0.15); if (ball.x) this.stadium.netHit(ball, 0.7);
  }

  /** Alte Figuren verschwinden sofort, ihr Speicher wird erst frei, wenn die neuen gezeichnet sind. Sonst verwirft der Browser die Shader und übersetzt sie neu (am PC etwa 20 ms mehr je Wechsel). */
  retire(f) { f.root.removeFromParent(); this.old.push(f); this.oldAge = 0; }
  sweep() { if (!this.old.length || ++this.oldAge < 3) return; for (const f of this.old) { if (f.tag) { f.tag.material.map.dispose(); if (this.tagMat) f.tag.material.dispose(); else this.tagMat = f.tag.material; } f.dispose(); } this.old.length = 0; }      // ein Namensschild bleibt: im Duell ist keines zu sehen

  clear() { for (const f of [...this.players, ...this.keepers, ...this.wall, this.ref]) if (f) this.retire(f); this.players = []; this.keepers = []; this.wall = []; this.ref = null; }

  /** Stadion wechseln (Index aus shared/venues.js oder 'training', 'street'): Kulisse, Licht, Himmel und Nebel. */
  setVenue(i, again = false) {
    if (i === this.venue && !again) return; this.venue = i;
    const v = lookOf(i), k = this.key; this.stadium.change(v); if (this.auto) { this.stadium.thin(TIERS[this.tier].crowd); this.meas.t = -1.5; this.meas.n = 0; }
    k.color.set(v.key[0]); k.intensity = v.key[1]; k.position.set(...v.key[2]); this.fills.forEach((l, j) => { l.color.set(v.fill[0]); l.intensity = v.fill[j + 1]; l.castShadow = this.quality === 'high' && v.fill[j + 1] > 0.8; });
    this.hemi.color.set(v.hemi[0]); this.hemi.groundColor.set(v.hemi[1]); this.hemi.intensity = v.hemi[2];
    this.scene.fog.color.set(v.fog[0]); this.scene.fog.near = v.fog[1]; this.scene.fog.far = v.fog[2]; this.scene.environmentIntensity = v.env; this.renderer.toneMappingExposure = v.exposure;
    if (this.kits) this.stadium.fans(...this.kits); this.reflect();
  }

  /** Umgebungslicht und Spiegelungen kommen aus dem Stadion selbst (Flutlicht, Himmel, Rasen, Ränge), einmal je Stadion aufgenommen. */
  reflect() {
    if (this.cold === 1) return; if (!this.cold) this.order();      // erst in prepare() · neue Kulisse: gleich mit anfordern, nicht erst nach der Aufnahme
    const s = this.scene, keep = [...this.bodies().map(f => f.root), ...(this.stage.ball ? [this.stage.ball, this.stage.trophy] : []), this.ball, this.shade, this.marker, this.aim, this.drop, this.way, this.guilty, this.trail, this.confMesh, this.props.root], was = keep.map(o => o.visible), old = this.envMap, i = s.environmentIntensity, gen = new THREE.PMREMGenerator(this.renderer);
    keep.forEach(o => { o.visible = false; }); this.stadium.mirror(true); s.environment = null; this.order(this.blank ??= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })); if (!this.cold) this.envMap = gen.fromScene(s, 0, 0.5, 400, { position: new THREE.Vector3(0, 2.2, 0) }); s.environment = this.envMap?.texture ?? null; s.environmentIntensity = i; keep.forEach((o, j) => { o.visible = was[j]; }); this.stadium.mirror(false); gen.dispose(); if (!this.cold) old?.dispose();
  }

  /** Alle Grafikprogramme für das, was gerade sichtbar ist, auf einmal anfordern. Der Treiber übersetzt sie dann nebeneinander statt einzeln beim ersten Zeichnen (erster Besuch am PC: 9 s Stillstand). Ändert nichts am Bild.
   *  target: wohin gezeichnet wird, davon hängt die Fassung ab (null: direkt auf die Leinwand). */
  order(target = this.composer?.readBuffer ?? null) {
    const r = this.renderer, s = this.scene, was = r.getRenderTarget();
    s.traverse = f => s.traverseVisible(f); r.setRenderTarget(target); try { r.compile(s, this.camera); } finally { delete s.traverse; r.setRenderTarget(was); }
  }
  /** Beim Start: warten, bis alles übersetzt ist, ohne die Seite anzuhalten. Danach erst Spiegelungen aufnehmen und zeichnen. */
  async prepare() {
    const s = this.scene, wait = async () => { for (const end = performance.now() + 20000; performance.now() < end && this.renderer.info.programs.some(p => !p.isReady());) await new Promise(ok => setTimeout(ok, 15)); };
    const gen = new THREE.PMREMGenerator(this.renderer); this.envMap = gen.fromScene(new THREE.Scene(), 0, 0.5, 400); gen.dispose(); s.environment = this.envMap.texture;      // leere Aufnahme als Platzhalter: Mit Umgebungslicht sind es andere Programme
    this.order(); this.cold = 2;
    if (this.composer) {      // Nachbearbeitung und Vorschaubilder (snap() zeichnet nur eine Figur, direkt auf die Leinwand)
      const b = this.composer.passes[1], g = new THREE.PlaneGeometry(2, 2).deleteAttribute('normal'), q = new THREE.Scene(); for (const m of [b.materialHighPassFilter, ...b.separableBlurMaterials, b.compositeMaterial, b.blendMaterial]) if (m) q.add(new THREE.Mesh(g, m)); const r = this.renderer; r.setRenderTarget(this.composer.readBuffer); r.compile(q, this.camera); r.setRenderTarget(null); g.dispose();
      const show = new Set(this.bodies().map(f => f.root)), rest = s.children.filter(o => !o.isLight && !show.has(o) && o.visible); for (const o of rest) o.visible = false; this.order(null); for (const o of rest) o.visible = true;
    } this.reflect(); await wait(); this.cold = 0; this.reflect(); await wait();
  }

  bodies() { return [...this.players, ...this.keepers, ...this.wall, this.ref, this.model, ...this.stage.cast].filter(Boolean); }

  /** Dunkle Flecken am Boden: d = Länge, w = Breite, a = Stärke. */
  spot(x, z, w, d, ry, a) { if (this.spots > 47 || a <= 0.01) return; const m = this.spotM.makeRotationY(ry); m.scale(this.tmp.set(w * 2, 1, d * 2)); m.setPosition(x, 0.011, z); this.shade.setMatrixAt(this.spots, m); this.shade.instanceColor.setX(this.spots++, a); }
  ground_() {
    this.spots = 0; const p = new THREE.Vector3();
    for (const f of this.bodies()) if (f.root.visible) {
      f.b.hips.getWorldPosition(p); this.spot(p.x, p.z, 0.85, 0.85, 0, 0.62 * clamp(1.75 - p.y, 0, 1));
      for (const k of ['footL', 'footR']) { f.b[k].getWorldPosition(p); const a = f.root.rotation.y; this.spot(p.x + Math.sin(a) * 0.06, p.z + Math.cos(a) * 0.06, 0.2, 0.33, a, 0.92 * clamp(1.25 - (p.y - 0.07) * 4.5, 0, 1)); }
    }
    if (this.ball.visible) { const b = this.ball.position, h = Math.max(0, b.y - BR), r = BR * (1.75 + h * 0.3); this.spot(b.x, b.z, r, r, 0, 0.95 * clamp(1 - h / 3.4, 0.16, 1)); }
    this.shade.count = this.spots; this.shade.instanceMatrix.needsUpdate = this.shade.instanceColor.needsUpdate = true;
  }

  /** kits: Trikotnummern beider Teams aus shared/kits.js · roster[].look: Aussehen aus shared/roster.js */
  setup(roster, me, duel, kits) {
    this.clear(); this.stage.clear(); this.ball.visible = true; this.me = me; this.kits = kits.map(getKit); const others = pickOthers(...kits); this.stadium.fans(...this.kits);
    const add = f => { this.scene.add(f.root); return f; }, used = [new Set(), new Set()];
    const looks = castRoster(roster.map(r => r.look ?? null), duel ? 6 : 3), rest = looks.slice(roster.length).map(l => [l[0], l[1], l[2], 0, 0]), first = l => PLAYERS[l[0]].name;      // Torwarte und Schiedsrichter: übrige Spieler in einheitlicher Ausrüstung
    const number = r => { const n = [r.nr, 10, 7, 9, 8].find(k => k && !used[r.team].has(k)); used[r.team].add(n); return String(n); };
    this.players = roster.map((r, j) => {
      const f = add(new Figure(this.kits[r.team], number(r), looks[j], { name: r.name || first(looks[j]), variant: j })); f.name = r.name; f.tag = nameTag(r.name, css(this.kits[r.team].jersey), j === me); f.tag.position.y = 2.0 * f.size + ([7, 8, 9, 12, 15, 18].includes(looks[j][1]) ? 0.05 : 0); f.tag.material.opacity = me >= 0 && r.team !== roster[me].team ? 0.82 : 1; f.root.add(f.tag); return f;
    });
    this.keepers = [0, 1].map(t => add(new Figure(others.goalies[t], '1', rest[t], { name: first(rest[t]), variant: 3 + t })));
    this.ref = add(new Figure(others.referee, '', rest[2], { variant: 1 }));
    this.card = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.125, 0.006), new THREE.MeshBasicMaterial({ color: 0xffd400 })); this.card.position.set(0, 0.17, 0.02); this.card.visible = false; this.ref.b.handR.add(this.card);
    if (duel) this.wall = [0, 1, 2].map(i => add(new Figure(DUMMY, '', rest[3 + i], { variant: i })));
    this.snapCam = true;
  }

  /** Farben der Fans in den Menüs: Hinter dem Tor, auf das die Kamera blickt, stehen die eigenen. */
  colors(kits) { this.kits = kits.map(getKit); this.stadium.fans(this.kits[1], this.kits[0]); }

  /** Umkleide: eine einzelne Figur mit dem gewählten Aussehen, Änderungen gelten sofort an derselben Figur. kit = null beendet die Ansicht. */
  showcase(kit, number, look, name) {
    this.ball.visible = false;
    if (kit === null) { for (const f of [this.model, this.mini]) if (f) this.retire(f); this.model = this.mini = null; this.jobs.length = 0; this.snapCam = true; this.dusk(false); return; }
    if (this.model) { this.model.wear(getKit(kit), String(number), name); this.model.dress(look); this.modelKit = kit; return; }
    this.snapCam = true; this.modelKit = kit; this.stage.clear();
    for (const f of [...this.players, ...this.keepers, ...this.wall, this.ref]) if (f) f.root.visible = false;
    this.marker.visible = this.guilty.visible = this.way.visible = false; this.model = new Figure(getKit(kit), String(number), look, { name }); this.model.full = null; this.scene.add(this.model.root);
  }

  /** Vorschaubild für die Umkleide: sofort, wenn es schon fertig ist, sonst später über done. kind: Ausschnitt aus SNAP. el: Bild, für das es gedacht ist; ist es nicht mehr da, fällt der Auftrag weg */
  thumb(look, kind, done, el = null, kit = this.modelKit) {
    const id = [kind, kit, ...SNAP[kind][6].map(k => look[k] || 0)].join(); if (this.thumbs.has(id)) return this.thumbs.get(id);
    const big = !!el?.closest?.('#unlock'); this.jobs.splice(big ? this.jobs.filter(j => j.big).length : this.jobs.length, 0, { id, look, kind, kit, done, el, big }); return '';      // was groß im Bild steht, kommt zuerst dran, der Reihe nach
  }
  /** Zeichnet ein Vorschaubild in die Ecke der Leinwand und liest es aus, bevor das eigentliche Bild darüberkommt. */
  snap() {
    if (this.jobs.length > 12) this.jobs = this.jobs.filter(j => !j.el || j.el.isConnected); const i = this.jobs.findIndex(j => lookReady(j.look)); if (i < 0 || !this.warm) return; const { id, look, kind, kit, done } = this.jobs.splice(i, 1)[0], r = this.renderer, el = r.domElement, px = Math.min(300, el.width, el.height), k = px / r.getPixelRatio();
    const m = this.mini ??= new Figure(getKit(kit), '', look), cam = this.miniCam ??= new THREE.PerspectiveCamera(18, 1, 0.1, 12); m.wear(getKit(kit)); m.dress(look); m.detail(0); m.mover.cut(); const [d, up, fov, turn, bone, off] = SNAP[kind];
    m.update({ x: 0, y: 0, z: 14, ry: turn, vx: 0, vz: 0, act: kind === 'cheer' ? ACT.CHEER : 0 }, kind === 'cheer' ? 0.72 : 0.3, kind === 'side' ? { x: Math.sin(turn) * 5, y: 1.6, z: 14 + Math.cos(turn) * 5 } : { x: 1, y: 1.7, z: 17 }); m.root.updateMatrixWorld(true); const p = bone ? m.b[bone].getWorldPosition(this.tmp) : this.tmp.set(0, 0, 0), x0 = p.x + off[0], y = p.y + off[1]; cam.fov = fov; cam.position.set(x0, y + up, 14 + d); cam.lookAt(x0, y, 14); cam.updateProjectionMatrix();
    const keep = this.scene.children.map(o => o.visible), old = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(); for (const o of this.scene.children) if (!o.isLight) o.visible = false; if (!m.root.parent) this.scene.add(m.root); m.root.visible = true;
    r.shadowMap.autoUpdate = false; r.setClearColor(0x22325c, 1); r.setViewport(0, 0, k, k); r.setScissor(0, 0, k, k); r.setScissorTest(true); r.render(this.scene, cam);
    const c = document.createElement('canvas'); c.width = c.height = 200; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(el, 0, el.height - px, px, px, 0, 0, 200, 200);
    r.shadowMap.autoUpdate = true; r.setScissorTest(false); r.setViewport(0, 0, innerWidth, innerHeight); r.setClearColor(old, a); keep.forEach((v, j) => { this.scene.children[j].visible = v; }); m.root.visible = false;
    const url = c.toDataURL('image/webp', 0.88); if (this.thumbs.size > 220) this.thumbs.clear(); this.thumbs.set(id, url); done(url);
  }

  /** Karten am Namensschild folgen dem Spielstand, nicht dem Ereignis: So stimmen sie auch nach einem Wiedereinstieg. */
  cards(v) {
    if (v.duel || (v.ph === 'foul' && v.r?.act !== ACT.REF_CARD && !v.p[v.s?.fw]?.off)) return;      // erst zeigen, wenn der Schiedsrichter sie zeigt
    v.p.forEach((p, j) => { const f = this.players[j], c = p.off ? '#e11d2e' : p.yc ? '#ffd400' : ''; if (f && (f.card || '') !== c) { f.card = c; f.tag.draw(f.name, c); } });
  }

  /** Zug auf dem Bildschirm (x rechts, y oben) in eine Richtung auf dem Rasen übersetzen: Der Pfeil zeigt dorthin, wohin der Daumen zieht. */
  ground(x, y) {
    const d = this.camera.getWorldDirection(this.tmp), h = Math.hypot(d.x, d.z) || 1, fx = d.x / h, fz = d.z / h, k = y / Math.max(0.3, Math.abs(d.y));
    return [fx * k - fz * x, fz * k + fx * x];
  }

  /** Zielpunkt unter dem Mauszeiger: Torebene, sonst Rasen. */
  pick(nx, ny, attackX) {
    this.ray.setFromCamera({ x: nx, y: ny }, this.camera);
    const { origin: o, direction: d } = this.ray.ray, tg = (attackX - o.x) / d.x, tf = (0.25 - o.y) / d.y;
    if (tg > 0) { const y = o.y + d.y * tg, z = o.z + d.z * tg; if (y > 0.25 && y < 7 && Math.abs(z) < W && (tf < 0 || tg < tf)) return { x: attackX, y, z }; }
    if (tf > 0) return { x: clamp(o.x + d.x * tf, -L - 3, L + 3), y: 0.25, z: clamp(o.z + d.z * tf, -W - 3, W + 3) };
    return { x: attackX, y: 1.2, z: clamp(o.z + d.z * Math.max(0, tg), -W, W) };
  }

  render(dt, v, cam, real) {
    if (cam.mode === 'show') return this.menu(dt, cam, real); if (this.shown) { this.shown = false; this.dusk(!!this.model); this.camera.clearViewOffset(); this.snapCam = true; }
    this.closeup = cam.mode === 'scene'; const key = this.closeup ? 'scene ' + cam.key : cam.mode; this.wind = cam.wind || 0;
    this.stadium.near.visible = cam.mode !== 'tv' && !cam.far;
    if (key !== this.mode) { if ((this.closeup || this.hard || DUEL[key] && DUEL[this.mode]) && !cam.soft) { this.snapCam = true; this.trailPts.length = 0; } this.hard = this.closeup && !cam.soft; this.mode = key; }
    if ((cam.slow || 0) !== (this.slowmo || 0)) { this.slowmo = cam.slow; for (const f of this.bodies()) f.mover.cut(); }      // Beginn und Ende jedes Teils der Wiederholung: Haltungen springen mit dem Schnitt
    if (cam.net) this.stadium.netHit(v.b, 0.7);
    this.time += dt; this.pace(real ?? dt);
    if (this.model) { const ry = cam.stage ? (this.held || this.modelAct ? this.turn : this.turn += dt * 0.45) : this.modelAct ? 0.15 : this.time * 0.7; this.model.update({ x: 0, y: 0, z: 0, ry, vx: 0, vz: 0, act: this.modelAct || 0 }, dt, { x: Math.sin(ry) * 5, y: 1.75, z: Math.cos(ry) * 5 }); }
    else if (v) this.pose(dt, v);
    this.moveCamera(this.closeup ? real ?? dt : dt, v, cam); this.labels(); this.effects(dt, v); this.stadium.update(dt, this.camera); this.props.update(dt, v, this.time, false); this.ground_();
    for (const f of this.bodies()) f.detail(f.full ?? this.quality !== 'low');
    if (this.jobs.length) this.snap();
    if (this.composer) this.composer.render(dt); else this.renderer.render(this.scene, this.camera);
    this.sweep();
    if (!this.warm) { this.warm = true; this.confMesh.visible = this.conf.t > 0; }      // Konfetti einmal unsichtbar klein mitzeichnen, damit beim ersten Tor kein Shader mehr übersetzt werden muss
  }

  /** Menü: nur Stadion und die Figuren des Auftritts (stage.js), keine Spielszene. */
  menu(dt, cam, real) {
    this.shown = true; this.props.root.visible = false; this.mode = 'show'; this.dusk(true); this.time += dt; this.pace(real ?? dt); this.stadium.near.visible = true; this.stage.camera(dt, cam.rect, cam.mouse); this.stage.update(dt); this.camera.getWorldDirection(this.look).multiplyScalar(6).add(this.camera.position);
    this.effects(dt); this.stadium.update(dt, this.camera); this.ground_(); for (const f of this.bodies()) f.detail(f.full ?? this.quality !== 'low'); if (this.jobs.length) this.snap();
    if (this.composer) this.composer.render(dt); else this.renderer.render(this.scene, this.camera); this.sweep(); if (!this.warm) { this.warm = true; this.confMesh.visible = this.conf.t > 0; }
  }

  /** Nachtblaue Luft in den Menüs: Ränge und Rasen treten zurück, die Figur hebt sich ab. */
  dusk(on) { const f = this.scene.fog, v = lookOf(this.venue).fog; if (on) { f.color.setHex(0x0a1c4c); f.near = 7; f.far = 78; } else { f.color.set(v[0]); f.near = v[1]; f.far = v[2]; } }

  /** Sprung in einer Torszene: Die Sekunden davor laufen ungesehen durch, damit jede Bewegung an der richtigen Stelle steht. */
  rewind(list, slow) { this.slowmo = slow; for (const f of this.bodies()) f.mover.cut(); for (const v of list) this.pose(1 / 30, v); }
  pose(dt, v) {
    const b = v.b;
    v.p.forEach((p, j) => { const f = this.players[j]; f.root.visible = p.off !== 2; if (f.root.visible) f.update({ ...p, act: p.act || (p.off === 1 ? ACT.GLOOM : 0), y: 0, own: v.s?.ow === j, ...(v.set && (v.ph === 'duel' || v.drill) && j === v.set.sh ? this.runUp(v.set, p, dt) : null), alert: v.set ? 0 : clamp(1.3 - Math.hypot(p.x - b.x, p.z - b.z) / 22, 0, 1), wind: j === this.me ? this.wind : 0 }, dt, b); f.tag.visible = !this.closeup && this.me >= 0 && !(v.set && j === this.me) && !(v.drill && j); });
    v.g.forEach((g, j) => { const f = this.keepers[j]; f.root.visible = !g.off; if (!g.off) f.update({ x: g.x, y: g.y, z: g.z, ry: g.x > 0 ? -Math.PI / 2 : Math.PI / 2, vx: 0, vz: 0, act: g.act, dz: g.dz, py: g.py, goalie: 1, alert: clamp(2 - Math.hypot(g.x - b.x, g.z - b.z) / 11, 0, 1) }, dt, b); });
    if (v.r) { this.ref.root.visible = !v.duel && !v.drill && !v.street; this.ref.update({ ...v.r, y: 0 }, dt, b); this.card.visible = v.r.act === ACT.REF_CARD || v.r.act === ACT.REF_POCKET; this.card.material.color.set(v.fc === 2 ? 0xe11d2e : 0xffd400); this.card.scale.setScalar(this.card.scale.x + ((v.r.act === ACT.REF_CARD ? (this.closeup ? 1.25 : 2.6) : 1) - this.card.scale.x) * Math.min(1, dt * 9)); }
    this.cards(v); const by = v.ph === 'foul' && v.fc ? v.p[v.s?.fw] : null, g = this.guilty; g.visible = !!by && (!this.closeup || this.mode === 'scene pair'); if (by) { g.position.x = by.x; g.position.z = by.z; g.scale.setScalar(1 + Math.sin(this.time * 7) * 0.08); if (v.r.act === ACT.REF_CARD || v.r.act === ACT.REF_WARN || by.off) g.material.color.set(['', '#ffd400', '#e11d2e', '#ff9f43'][v.fc]); else g.material.color.set(0xffffff); }
    if (v.duel) this.wall.forEach((f, i) => { const w = v.duel.w[i]; f.update({ x: w[0], z: w[1], y: 0, ry: Math.atan2(v.duel.bx - w[0], v.duel.bz - w[1]), vx: 0, vz: 0, act: WALL }, dt, b); });
    const prev = this.ball.position, dx = b.x - prev.x, dz = b.z - prev.z, d = Math.hypot(dx, dz);
    if (d > 0.0005 && d < 3) { this.tmp.set(dz / d, 0, -dx / d); this.ball.rotateOnWorldAxis(this.tmp, d / BR); }
    this.ball.position.set(b.x, b.y, b.z); 
    const me = v.p[this.me]; this.marker.visible = !!me && !me.off && !v.set && !this.closeup; if (me) { const u = this.marker.material.uniforms, c = this.camera.position, d = Math.hypot(c.x - me.x, c.z - me.z) || 1; this.marker.position.x = me.x; this.marker.position.z = me.z; u.uSt.value = me.st ?? 1; u.uNear.value.set((c.x - me.x) / d, (c.z - me.z) / d); u.uWay.value.set(Math.sin(me.ry), Math.cos(me.ry)); u.uTime.value = this.time; }
  }

  /** Landepunkt eines hohen Balls (l aus landing(), null = keiner): wird enger, je näher der Ball kommt. */
  showDrop(l) { this.drop.visible = !!l; if (!l) return; this.drop.position.set(l.x, 0.035, l.z); this.drop.scale.setScalar(0.8 + clamp(l.t, 0, 2) * 0.75); this.drop.material.opacity = clamp(1 - l.t * 0.3, 0.35, 0.9); }
  /** a.from gesetzt: am Handy frei gezielt. Der Pfeil liegt genau auf der Schussrichtung, wird mit der Kraft länger und zeigt vorn die mögliche Streuung. */
  showAim(a) {
    const w = this.way, o = a?.from; w.visible = !!o;
    if (o) {
      const len = 3.2 + a.pw * 5.5, n = 0.13, f = n + len * Math.tan(a.spread * 1.5), h = f + 0.34, at = (i, s, side) => w.geometry.attributes.position.setXYZ(i, o.x + a.dx * s - a.dz * side, 0.04, o.z + a.dz * s + a.dx * side);
      at(0, 0.45, n); at(1, 0.45, -n); at(2, len, f); at(3, len, -f); at(4, len, h); at(5, len, -h); at(6, len + 1.1 + f, 0); w.geometry.attributes.position.needsUpdate = true; w.material.color.set(a.pw > 0.82 ? 0xff7a2e : 0xffd23e);
    }
    this.aim.visible = !!a && !(o && a.y < 0.3); if (!a) return; const up = a.y > 0.3; this.aim.position.set(a.x, up ? a.y : 0.03, a.z); this.aim.rotation.set(up ? 0 : -Math.PI / 2, up ? Math.PI / 2 : 0, 0); this.aim.scale.setScalar((up ? 0.85 : 1.2) * (1 + Math.sin(this.time * 6) * 0.06)); }

  /** Bildschirmposition eines Punktes in Pixeln, z > 1 heißt hinter der Kamera. */
  screen(x, y, z) { const p = this.tmp.set(x, y, z).project(this.camera); return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight, z: p.z }; }

  /** Namensschilder behalten ihre Größe auf dem Bildschirm, egal wie weit die Figur entfernt ist. */
  labels() { const k = clamp(innerHeight * 0.027, 23, 36) / innerHeight * 2 * Math.tan(this.camera.fov * Math.PI / 360); for (const f of this.players) f.tag?.scale.set(k * 4.8, k, 1); }

  /** Liegt der Ball außerhalb des Bildes? Dann Richtung vom Spieler zum Ball als Winkel auf dem Bildschirm (0 = rechts, im Uhrzeigersinn), sonst null. */
  lostBall(v) {
    const me = v?.p[this.me], b = v?.b; if (!me || me.off || v.set || this.mode !== 'chase' || v.ph !== 'play') return null;
    const s = this.screen(b.x, b.y, b.z); if (s.z < 1 && s.x > 6 && s.x < innerWidth - 6 && s.y > 6 && s.y < innerHeight - 6) return null;
    const d = this.camera.getWorldDirection(this.tmp), h = Math.hypot(d.x, d.z) || 1, fx = d.x / h, fz = d.z / h, dx = b.x - me.x, dz = b.z - me.z; return Math.atan2(-(dx * fx + dz * fz), -dx * fz + dz * fx);
  }

  effects(dt, v) {
    if (v) {
      const b = this.ball.position, pts = this.trailPts, last = pts[0];
      if (last && last.distanceTo(b) > 4) pts.length = 0; pts.unshift(b.clone()); if (pts.length > this.trailN) pts.pop();
      const a = this.trail.geometry.attributes.position, speed = Math.hypot(v.b.vx, v.b.vy, v.b.vz), side = this.tmp, dir = new THREE.Vector3();
      for (let i = 0; i < this.trailN; i++) { const p = pts[Math.min(i, pts.length - 1)], q = pts[Math.min(i + 1, pts.length - 1)]; dir.subVectors(p, q); side.subVectors(this.camera.position, p).cross(dir).normalize().multiplyScalar(BR * 0.75 * (1 - i / this.trailN)); a.setXYZ(i * 2, p.x + side.x, p.y + side.y, p.z + side.z); a.setXYZ(i * 2 + 1, p.x - side.x, p.y - side.y, p.z - side.z); }
      a.needsUpdate = true; this.trail.material.opacity += (clamp((speed - 13) / 16, 0, 0.5) - this.trail.material.opacity) * Math.min(1, dt * 10);
    }
    const c = this.conf; if (c.t <= 0) return;
    c.t -= dt; const o = this.dummy;
    for (let i = 0; i < c.n; i++) { const k = i * 3; c.v[k + 1] -= 9 * dt; for (let a = 0; a < 3; a++) { c.v[k + a] *= Math.exp(-1.1 * dt); c.p[k + a] += c.v[k + a] * dt; } if (c.p[k + 1] < 0.03) { c.p[k + 1] = 0.03; c.v[k] = c.v[k + 1] = c.v[k + 2] = 0; } const air = c.p[k + 1] > 0.05; o.position.set(c.p[k], c.p[k + 1], c.p[k + 2]); o.rotation.set(air ? this.time * (3 + i % 5) + i : -Math.PI / 2, i, air ? this.time * 4 : 0); o.scale.setScalar(Math.min(1, c.t)); o.updateMatrix(); this.confMesh.setMatrixAt(i, o.matrix); }
    this.confMesh.instanceMatrix.needsUpdate = true; if (this.slowmo) c.t = 0; if (c.t <= 0) this.confMesh.visible = false;
  }

  /** Hoch: immer volle Figuren. Mittel: volle nur in der Nähe. Niedrig: immer die leichte Fassung. */
  levels() {
    for (const f of [...this.players, ...this.keepers, ...this.wall, this.ref]) if (f) {
      const near = this.quality === 'high' || ((this.quality === 'mid' || (this.auto && TIERS[this.tier].near)) && f.root.position.distanceTo(this.camera.position) < (f.full ? 9.5 : 8)); f.full = near;
    }
  }

  /** Bricht die Bildrate dauerhaft ein, wird die Auflösung schrittweise gesenkt (bis 60 %). */
  pace(dt) {
    if (this.auto) return this.adapt(dt);
    if (document.hidden || dt >= 0.1) { this.slow = 0; return; }
    this.avg = (this.avg ?? dt) + (dt - (this.avg ?? dt)) * 0.03; this.slow = this.avg > 1 / 42 ? (this.slow || 0) + dt : 0;
    if (this.slow > 2.5 && (this.sharp ?? 1) > 0.61) { this.sharp = Math.max(0.6, (this.sharp ?? 1) - 0.14); this.slow = 0; this.avg = 1 / 60; this.resize(); }
  }

  setTier(i) {
    const s = this.key.shadow; this.tier = i; if (s.mapSize.x !== TIERS[i].shadow) { s.mapSize.setScalar(TIERS[i].shadow); s.map?.dispose(); s.map = null; }
    this.stadium.thin(TIERS[i].crowd); this.resize(); Object.assign(this.meas, { t: -1, n: 0, good: 0 }); this.onTier?.(i);
  }

  /** Handy: misst alle 1,5 s die Bildrate. Zu langsam: sparsamere Stufe. 15 s lang flüssig: einmal eine schönere versuchen. */
  adapt(dt) {
    const m = this.meas; if (document.hidden || dt >= 0.25) { m.t = -1; m.n = 0; return; }
    m.t += dt; if (m.t < dt) { m.n = 0; return; } m.n++; if (m.t < 1.5) return;
    const fps = this.fps = m.n / m.t; m.t = m.n = 0;
    if (m.stop) { if (fps < 27 && this.tier < 3) this.setTier(3); return; }
    if (fps < 53) {
      m.good = 0; if (m.up) m.up = 2;                          // der Versuch nach oben war zu viel, nicht wiederholen
      if (this.tier < 3) this.setTier(this.tier + (fps < 38 && this.tier < 2 ? 2 : 1));
      else if (fps > 28.5 && fps < 31.5) { m.stop = 1; this.setTier(1); }      // Energiesparmodus begrenzt auf 30 Bilder: Sparen bringt dann nichts
    } else if (fps > 57 && ++m.good >= 10 && this.tier && m.up < 2) { m.up = 1; this.setTier(this.tier - 1); }
  }

  /** Freistoß, nur fürs Auge: Der Schütze wartet schräg neben dem Ball, statt ihn zu verdecken, und tritt beim Schuss heran. Die Spiellogik bleibt unberührt. */
  runUp(d, p, dt) {
    const go = d.st === 'flight' || d.st === 'result', r = this.step = go ? Math.min(1, (this.step ?? 0) + dt * 9) : 0, a = Math.atan2(L - d.bx, -d.bz), side = 0.62 * (1 - r * 0.72), on = 0.85 * r;
    const x = p.x + Math.sin(a) * on + Math.cos(a) * side, z = p.z + Math.cos(a) * on - Math.sin(a) * side; return { x, z, ry: Math.atan2(d.bx - x, d.bz - z) * (1 - r) + a * r };
  }

  /** Für die Regie: Lage und Kopfhöhe einer gezeichneten Figur. kind: 'p' Spieler, 'g' Torwart, 'r' Schiedsrichter */
  at(kind, j) { const f = kind === 'p' ? this.players[j] : kind === 'g' ? this.keepers[j] : this.ref, p = f.root.position; return { x: p.x, z: p.z, ry: f.root.rotation.y, head: f.b.head.getWorldPosition(this.tmp).y + 0.1 }; }
  react(kind, j, clip, time) { (kind === 'p' ? this.players : this.keepers)[j]?.mover.gesture(clip, time); }

  /** cam: { mode: 'chase'|'tv'|'kick'|'shooter'|'keeper'|'menu'|'scene', dir, panX, panY }, bei 'scene' liefert die Regie (director.js) Ort, Blick und Bildwinkel. */
  moveCamera(dt, v, cam) {
    const w = this.want, l = this.tmp; let fov = 50, ease = 4.5;
    if (cam.stage) {                                                    // Handy-Umkleide: Figur füllt genau die freie Fläche neben der Auswahl
      const s = cam.stage, W1 = innerWidth, H1 = innerHeight, [zoom, mid] = [[1, 0.95], [0.4, 1.6 * (this.model?.size ?? 1)], [0.36, 0.24]][cam.focus || 0], h = zoom * Math.max(2.12 * H1 / Math.max(80, s.height), 1.25 * H1 / Math.max(80, s.width)); fov = 26;
      const d = h / 2 / Math.tan(fov * Math.PI / 360), x = -((s.left + s.width / 2) / W1 - 0.5) * h * W1 / H1, y = mid + ((s.top + s.height / 2) / H1 - 0.5) * h; w.set(x, y + (cam.focus === 2 ? 0.42 : 0.12 * zoom), d); l.set(x, y, 0); ease = 12;
    }
    else if (cam.mode === 'kit') { const [d, y, up] = [[4.3, 0.98, 0.37], [1.75, 1.6 * (this.model?.size ?? 1), 0.04], [1.6, 0.2, 0.5]][cam.focus || 0], x = this.camera.aspect > 1 ? -0.42 * this.camera.aspect * d / 4.3 : 0; w.set(x, y + up, d); l.set(x, y, 0); fov = 34; }
    else if (!v || cam.mode === 'menu') { const a = this.time * 0.05; w.set(Math.cos(a) * 25, 7.5 + Math.sin(this.time * 0.11) * 2.5, Math.sin(a) * 15.5); l.set(v ? v.b.x * 0.35 : 0, 1, v ? v.b.z * 0.35 : 0); ease = 1.5; fov = 46; }
    else if (cam.mode === 'scene') { w.set(cam.x, cam.y, cam.z); l.set(cam.lx, cam.ly, cam.lz); fov = cam.fov; ease = cam.ease; }
    else if (cam.mode === 'kick') { const k = setPiece(v.b, cam.dir, this.camera.aspect); w.set(k.x, k.y, k.z); l.set(k.lx, k.ly, k.lz); fov = k.fov; ease = 3.5; }
    else if (cam.mode === 'shooter') { const d = v.set, a = Math.atan2(L - d.bx, -d.bz), fly = d.st === 'flight' || d.st === 'result' ? 1 : 0; const o = 1.25 * ((d.w[d.w.length >> 1]?.[1] ?? 1) > d.bz * 0.6 ? 1 : -1), back = 6.3 - fly * 1.2; w.set(d.bx - Math.sin(a) * back - Math.cos(a) * o, 2.7, d.bz - Math.cos(a) * back + Math.sin(a) * o); l.set(L, -0.9 + fly * 1.3, 0); fov = 44 - fly * 6; ease = 3;
      if (this.camera.aspect < 0.8) { const q = -0.2, far = back + 1.7; w.set(d.bx - Math.sin(a) * far - Math.cos(a) * q, 3.8, d.bz - Math.cos(a) * far + Math.sin(a) * q); l.set(L, -2.4 + fly * 1.6, 0); } }      // hochkant: Ball und Schütze stehen über den Knöpfen
    else if (cam.mode === 'keeper') { w.set(L + GD + 1.9, 3.8, v.g[1].z * 0.35); const far = Math.max(1, (L - v.set.bx) / 10); l.set(L - (L - v.set.bx) / far, 0.6, v.set.bz * 0.6 / far); fov = 52; }
    else {
      const by = v.ph === 'foul' && v.fc && v.r ? v.p[v.s?.fw] : null, me = v.p[this.me], b = by ? v.r : v.b, p = by || (me && !me.off ? me : b), gap = Math.hypot(p.x - b.x, p.z - b.z), cx = p.x * 0.58 + b.x * 0.42, cz = p.z * 0.58 + b.z * 0.42, zoom = clamp(gap / 16, 0, 1);
      const tall = this.camera.aspect < 0.8;
      if (cam.mode === 'tv' && tall) { w.set(clamp(p.x * 0.9, -L + 4, L - 4), 11.5, W + 9.2); l.set(p.x * 0.8 + b.x * 0.2, 0.4, p.z * 0.7 - 1.5); fov = 46; ease = 4; }      // hochkant ist die Seitenlinie zu schmal für beide: eigene Figur hat Vorrang
      else if (cam.mode === 'tv') { w.set(clamp(cx * 0.62, -L + 10, L - 10) + cam.panX * 6, 10.4, W + 9.2); l.set(cx * 0.95, 0.4, cz * 0.62 - 0.6); fov = 27 + zoom * 9 - clamp((cz + W) / (2 * W), 0, 1) * -5; ease = 3; }
      else if (by) { const far = (8.5 + zoom * 8) * (tall ? 1.35 : 1); w.set(clamp(cx - cam.dir * far, -L - 5.5, L + 5.5), 4.6 + zoom * 3, clamp(cz * 0.95, -W - 1, W + 1)); l.set(cx + cam.dir * 3, 2.2, cz); ease = 3; }      // Kartenszene: Bestrafter und Schiedsrichter unter der Kartentafel
      else { const k = chase(p, b, cam.dir, viewFor(this.camera.aspect, cam.touch), this.camera.aspect, [cam.panX, cam.panY]); w.set(k.x, k.y, k.z); l.set(k.lx, k.ly, k.lz); fov = k.fov; }
    }
    if (this.snapCam) { this.camera.position.copy(w); this.look.copy(l); this.camera.fov = fov + 0.1; if (cam.stage) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); } this.snapCam = false; }
    this.levels();
    this.camera.position.lerp(w, 1 - Math.exp(-dt * ease)); this.look.lerp(l, 1 - Math.exp(-dt * ease * 1.5));
    this.shake = Math.max(0, this.shake - dt); const s = this.shake * 0.12; this.camera.lookAt(this.look.x + Math.sin(this.time * 47) * s, this.look.y + Math.sin(this.time * 61) * s, this.look.z);
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-dt * 3)); this.camera.updateProjectionMatrix(); }
  }
}
