// Auftritte in den Menüs: Figuren, Ball und Kamera für Hauptmenü, Profil, Lobby und Ergebnis.
// Nur Anzeige. Die freie Fläche gibt das Layout vor (Element mit der Klasse "hole" im sichtbaren Bildschirm); die Kamera rückt die Figuren genau dort hinein,
// deshalb passt derselbe Auftritt auf Monitor und Handy.
import * as THREE from 'three';
import { Figure, DUMMY, CARRY, AKIMBO, FONT } from './figure.js';
import { getKit } from '../shared/kits.js';
import { ACT, BR, wrap } from '../shared/core.js';

const HOME = [-15, 3.5], BALL = 0.125, NORTH = Math.PI / 2;            // Wer in die Kamera schaut, blickt nach Westen: von dort kommt das Hauptlicht. BALL: Größe in der Hand (im Spiel ist der Ball zur besseren Sicht größer)
/** yaw: Blickrichtung der Kamera · eye: Augenhöhe · y: Mitte des Ausschnitts · h/w: Meter, die in die freie Fläche passen müssen · fov: Bildwinkel (klein = ruhiger Hintergrund) */
export const SHOTS = {
  main: { at: HOME, yaw: NORTH, eye: 1.3, y: 1.27, h: 1.34, w: 1.05, fov: 33 },
  season: { at: HOME, yaw: NORTH + 0.3, eye: 1.25, y: 1.0, h: 2.16, w: 1.0, fov: 28 },
  seasonHead: { at: HOME, yaw: NORTH + 0.3, eye: 1.55, y: 1.52, h: 0.86, w: 0.7, fov: 26 },
  seasonFeet: { at: HOME, yaw: NORTH + 0.3, eye: 0.62, y: 0.3, h: 0.74, w: 0.8, fov: 26 },
  shop: { at: HOME, yaw: NORTH + 0.3, eye: 1.25, y: 0.98, h: 2.1, w: 0.95, fov: 28 },
  shopHead: { at: HOME, yaw: NORTH + 0.3, eye: 1.55, y: 1.5, h: 0.92, w: 0.74, fov: 26 },
  shopFeet: { at: HOME, yaw: NORTH + 0.3, eye: 0.62, y: 0.3, h: 0.74, w: 0.8, fov: 26 },
  train: { at: HOME, yaw: NORTH + 0.42, eye: 1.4, y: 1.22, h: 1.5, w: 0.86, fov: 30 },
  drillEnd: { at: [-6, -2], yaw: NORTH, eye: 1.2, y: 1.2, h: 2.75, w: 1.0, fov: 30 },
  career: { at: HOME, yaw: NORTH + 0.42, eye: 1.4, y: 1.22, h: 1.5, w: 0.86, fov: 30 },
  play: { at: HOME, yaw: NORTH + 0.42, eye: 1.4, y: 1.22, h: 1.5, w: 0.86, fov: 30 },
  friends: { at: HOME, yaw: NORTH - 0.5, eye: 1.4, y: 1.22, h: 1.5, w: 0.86, fov: 30 },
  profile: { at: HOME, yaw: NORTH - 0.3, eye: 1.5, y: 1.16, h: 1.62, w: 1.1, fov: 27 },
  rank: { at: HOME, yaw: NORTH + 0.3, eye: 1.4, y: 1.2, h: 1.56, w: 0.95, fov: 28 },
  options: { at: HOME, yaw: NORTH - 1.5, eye: 1.45, y: 1.22, h: 1.55, w: 0.95, fov: 30 },
  lobby: { at: [-6, 2], yaw: NORTH, eye: 1.3, y: 0.98, h: 2.12, w: 0, fov: 26, row: 1.5 },
  versus: { at: [-6, 6], yaw: NORTH, eye: 1.2, y: 0.95, h: 2.04, w: 0, fov: 26, row: 1.6, mid: 0.9 },      // mid: freie Mitte in Figurenbreiten für Trikots und Countdown
  cups: { at: HOME, yaw: NORTH + 0.42, eye: 1.4, y: 1.22, h: 1.5, w: 0.86, fov: 30 },
  cupnew: { at: HOME, yaw: NORTH - 0.5, eye: 1.4, y: 1.22, h: 1.5, w: 0.86, fov: 30 },
  trophy: { at: [-8, 4], yaw: NORTH, eye: 1.35, y: 1.12, h: 1.06, w: 0.8, fov: 26 },      // nur der Pokal, solange der Sieger offen ist
  cup: { at: [-8, 4], yaw: NORTH, eye: 1.05, y: 1.32, h: 2.86, w: 1.9, fov: 28, row: 1.05, mid: 0.7 },      // Sieger mit Pokal
  result: { at: [-6, -2], yaw: NORTH, eye: 0.95, y: 1.2, h: 2.5, w: 1.1, fov: 30, row: 1.05 },
};
export const isShot = name => name in SHOTS;

const BACK = 15, NEAR = 10.5;      // weiter weg steht die Kamera im Shop und im Profil nie, in Metern (im Profil stünde sie sonst hinter dem Tornetz)
const SEG = 32, ROWS = 4, CUFFS = new Map();
/** Kapitänsbinde für den Körperbau dieser Figur: liegt rundum auf dem Ärmel, der locker und nicht mittig um den Arm hängt. Gerechnet in der Ruhehaltung, im Raum des Oberarmknochens. */
export function cuff(f) {
  const build = f.parts.kit[1]; if (CUFFS.has(build)) return CUFFS.get(build); f.detail(0); const mesh = f.meshes.kit, sk = mesh.skeleton, bi = sk.bones.indexOf(f.b.armUL), g = mesh.geometry, P = g.attributes.position, I = g.index, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const l = f.b.armLL.position, up = l.clone().normalize().negate(), side = new THREE.Vector3(0, 0, 1).cross(up).normalize(), out = side.clone().cross(up), mid = l.clone().multiplyScalar(0.4), tri = [], heavy = i => { let w = 0; for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === bi) w += sw.getComponent(i, k); return w > 0.6; };
  for (let i = 0; i < I.count; i += 3) { const v = [0, 1, 2].map(k => I.getX(i + k)); if (v.every(heavy)) tri.push(v.map(j => new THREE.Vector3().fromBufferAttribute(P, j).applyMatrix4(sk.boneInverses[bi]))); }
  const ray = new THREE.Ray(), hit = new THREE.Vector3(), pos = [], uv = [], index = [], dir = a => side.clone().multiplyScalar(Math.cos(a)).addScaledVector(out, Math.sin(a));
  for (let r = 0; r <= ROWS; r++) {
    const c = mid.clone().addScaledVector(up, 0.036 - 0.072 * r / ROWS), far = Array.from({ length: SEG }, (_, s) => { ray.set(c, dir(s / SEG * Math.PI * 2)); let d = 0; for (const [x, y, z] of tri) if (ray.intersectTriangle(x, y, z, false, hit)) { const q = hit.distanceTo(c); if (q < 0.12) d = Math.max(d, q); } return d; });
    const top = far.map((_, s) => Math.max(0.056, ...[-1, 0, 1].map(k => far[(s + k + SEG) % SEG]))), soft = top.map((_, s) => (top[(s + SEG - 1) % SEG] + 2 * top[s] + top[(s + 1) % SEG]) / 4 + 0.003);
    for (let s = 0; s <= SEG; s++) { const q = c.clone().addScaledVector(dir(s / SEG * Math.PI * 2), soft[s % SEG]); pos.push(q.x, q.y, q.z); uv.push(1 - s / SEG, 1 - r / ROWS); if (r < ROWS && s < SEG) { const a = r * (SEG + 1) + s, b = a + SEG + 1; index.push(a, a + 1, b, b, a + 1, b + 1); } }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(index); geo.computeVertexNormals(); CUFFS.set(build, geo); return geo;
}

export class Stage {
  constructor(world) { this.w = world; this.cast = []; this.list = []; this.name = ''; this.p = null; this.turn = 0; this.t = 0; this.gap = 1; this.px = 150; this.spin = 0; }

  /** Kapitänsbinde und Ball gibt es einmal; sie wandern zur Figur, die sie trägt. */
  props() {
    if (this.ball) return; const w = this.w; this.ball = new THREE.Mesh(w.ball.geometry, w.ball.material); this.ball.scale.setScalar(BALL / BR); this.ball.castShadow = this.ball.receiveShadow = true; this.ball.visible = false; w.scene.add(this.ball);
    this.trophy = trophy(); this.trophy.visible = false; w.scene.add(this.trophy);
    const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#b4ea22'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#7fae0c'; g.fillRect(0, 0, 512, 9); g.fillRect(0, 119, 512, 9); g.fillStyle = '#0a1226'; g.font = `700 112px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const x of [64, 192, 320, 448]) g.fillText('C', x, 70);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; this.band = new THREE.Mesh(undefined, new THREE.MeshStandardMaterial({ map: t, roughness: 0.75, side: THREE.DoubleSide })); this.band.castShadow = true;
  }

  /** Neue Besetzung. list: { kit, nr, name, look, act, ball, band, dummy, turn }. Bleibt die Anzahl gleich, wechseln die Figuren nur ihr Aussehen. */
  show(name, list) {
    this.props(); const w = this.w; if (w.players.length) w.clear(); const far = SHOTS[name].at !== SHOTS[this.name]?.at; if (far) { this.p = null; this.clear(); } this.name = name; this.list = list;
    while (this.cast.length > list.length) w.retire(this.cast.pop());
    list.forEach((o, i) => {
      const kit = o.dummy ? DUMMY : getKit(o.kit), nr = String(o.nr ?? ''), key = JSON.stringify([o.dummy ? -1 : o.kit, nr, o.name, o.look]); let f = this.cast[i];
      if (!f) { f = this.cast[i] = new Figure(kit, nr, o.look, { name: o.name || '', variant: i }); w.scene.add(f.root); f.mover.cut(); } else if (f.key !== key) { f.wear(kit, nr, o.name || ''); f.dress(o.look); }
      f.key = key; const holds = o.band && f.b.armUL; if (holds) { this.band.geometry = cuff(f); holds.add(this.band); }
    });
    this.trophy.visible = name === 'trophy' || name === 'cup';
    if (name !== 'result' && name !== 'cup' && w.conf.t > 0) { w.conf.t = 0; w.confMesh.visible = false; }
    if (!list.some(o => o.band)) this.band.removeFromParent(); this.ball.visible = false; w.ball.visible = w.marker.visible = w.guilty.visible = w.way.visible = w.aim.visible = false; w.trail.material.opacity = 0;
  }
  clear() { for (const f of this.cast) this.w.retire(f); this.cast = []; if (this.ball) { this.ball.visible = this.trophy.visible = false; this.band.removeFromParent(); } }

  /** Figuren bewegen. Muss nach camera() laufen, weil sich die Abstände in der Lobby nach der freien Fläche richten. */
  update(dt) {
    const s = SHOTS[this.name], n = this.cast.length, side = [-Math.cos(s.yaw), Math.sin(s.yaw)], cam = this.w.camera.position; this.t += dt; const heavy = this.w.auto && (n > 2 || this.w.tier > 2);
    if (this.trophy.visible) { const off = n === 1 ? -0.62 * this.gap : 0; this.trophy.position.set(s.at[0] + side[0] * off, 0, s.at[1] + side[1] * off); this.trophy.children[0].rotation.y = this.t * 0.35; }
    this.cast.forEach((f, i) => {
      const o = this.list[i], off = s.row ? (i + 0.5 - n / 2 + (i < n / 2 ? -1 : 1) * (s.mid || 0) / 2) * this.gap : 0, x = s.at[0] + side[0] * off, z = s.at[1] + side[1] * off, front = s.row ? wrap(s.yaw + Math.PI - (off * 0.1)) : NORTH + 0.16, to = front + (o.turn || 0) + (this.name.startsWith('shop') ? this.spin : 0), ry = f.ang = f.ang === undefined ? to : f.ang + wrap(to - f.ang) * (1 - Math.exp(-dt * 5));      // dreht sich weich um, wenn der Bildschirm wechselt
      const look = s.row || o.turn ? cam : { x: x + 9, y: 1.9, z: z - 7.5 + Math.sin(this.t * 0.23) * 3 };      // im Hauptmenü blickt er ins Stadion, sonst in die Kamera
      f.root.visible = !o.none; f.full = heavy ? false : this.w.quality !== 'low'; f.update({ x, y: 0, z, ry, vx: 0, vz: 0, act: o.act ?? (o.ball ? CARRY : 0) }, dt, look);
      if (o.ball) { f.root.updateMatrixWorld(true); const h = f.b.fingL.getWorldPosition(V), a = f.root.rotation.y; this.ball.position.set(h.x - Math.cos(a) * 0.055 - Math.sin(a) * 0.035, h.y + 0.105, h.z + Math.sin(a) * 0.055 - Math.cos(a) * 0.035); this.ball.rotation.set(0.5, a + 0.6, 0.25); this.ball.visible = true; }
    });
  }

  /** Kamera so stellen, dass der Ausschnitt in rect (Bildschirmpixel) liegt. mouse: leichte Bewegung mit dem Mauszeiger. */
  camera(dt, rect, mouse) {
    const s = SHOTS[this.name], W1 = innerWidth, H1 = innerHeight, r = rect?.width > 20 && rect.height > 20 ? rect : { left: 0, top: 0, width: W1, height: H1 }, n = Math.max(1, this.cast.length) + (s.mid || 0), wide = s.row ? Math.max(s.w, n * 0.78) : s.w, size = this.cast[0]?.size ?? 1;
    const H = Math.max(s.h * (s.row ? 1 : size) * H1 / r.height, wide * H1 / r.width), to = { x: s.at[0], z: s.at[1], yaw: s.yaw, eye: s.eye, y: s.y * (s.row ? 1 : size), H, u: ((r.left + r.width / 2) / W1 - 0.5) * W1 / H1, v: 0.5 - (r.top + r.height / 2) / H1, fov: s.fov }; if (this.name.startsWith('shop')) to.fov = Math.max(s.fov, Math.atan(H / 2 / BACK) * 360 / Math.PI); if (this.name === 'profile') to.fov = Math.max(s.fov, Math.atan(H / 2 / NEAR) * 360 / Math.PI);      // kleine freie Fläche am Handy: lieber weiter öffnen, als mit der Kamera in der Tribüne zu stehen
    if (s.row) { this.gap = Math.min(Math.max(s.row * (n > 2 ? 0.86 : 1), 112 * H / H1), H * r.width / H1 / n); this.px = this.gap / H * H1; }
    const p = this.p ??= { ...to }, k = 1 - Math.exp(-dt * 4.2); for (const a in to) p[a] += (a === 'yaw' ? wrap(to.yaw - p.yaw) : to[a] - p[a]) * k;
    const mx = mouse?.used ? mouse.x : 0, my = mouse?.used ? mouse.y : 0; this.mx = (this.mx || 0) + (mx - (this.mx || 0)) * Math.min(1, dt * 2.5); this.my = (this.my || 0) + (my - (this.my || 0)) * Math.min(1, dt * 2.5);
    const yaw = p.yaw + Math.sin(this.t * 0.21) * 0.022 - this.mx * 0.03, eye = p.eye + Math.sin(this.t * 0.33) * 0.02 + this.my * 0.04, dx = Math.sin(yaw), dz = Math.cos(yaw), d = p.H / 2 / Math.tan(p.fov * Math.PI / 360), c = this.w.camera;
    c.position.set(p.x + dz * p.H * p.u - dx * d, eye, p.z - dx * p.H * p.u - dz * d); c.lookAt(c.position.x + dx, eye, c.position.z + dz); c.fov = p.fov;
    c.setViewOffset(W1, H1, 0, (p.v - (p.y - eye) / p.H) * H1, W1, H1);      // Bild senkrecht verschieben statt kippen: Pfosten und Figuren bleiben gerade
  }

  /** Konfetti über den Siegern. */
  confetti(colors) {
    const { p, v, n } = this.w.conf, s = SHOTS[this.name], c = [...colors, '#ffffff', '#ffd23e'].map(k => new THREE.Color(k)); for (let i = 0; i < n; i++) { p.set([s.at[0] + (Math.random() - 0.6) * 7, 3 + Math.random() * 16, s.at[1] + (Math.random() - 0.5) * 9], i * 3); v.set([(Math.random() - 0.5) * 2, -1, (Math.random() - 0.5) * 2], i * 3); this.w.confMesh.setColorAt(i, c[i % c.length]); }
    this.w.confMesh.instanceColor.needsUpdate = true; this.w.conf.t = 9; this.w.confMesh.visible = true;
  }
}
const V = new THREE.Vector3();
/** Turnierpokal auf einem Sockel, selbst entworfen: goldener Kelch mit blauem Band und limettengrünem Streifen. */
function trophy() {
  const lathe = (p, m) => new THREE.Mesh(new THREE.LatheGeometry(p.map(q => new THREE.Vector2(...q)), 56), m), gold = new THREE.MeshStandardMaterial({ color: 0xf2b632, metalness: 1, roughness: 0.24, side: THREE.DoubleSide }), blue = new THREE.MeshStandardMaterial({ color: 0x1556f0, metalness: 0.55, roughness: 0.32 }), lime = new THREE.MeshStandardMaterial({ color: 0xc8ff3d, roughness: 0.4, emissive: 0x4a6a08 }), dark = new THREE.MeshStandardMaterial({ color: 0x101d44, metalness: 0.3, roughness: 0.42 });
  const cup = new THREE.Group(); cup.add(lathe([[0, 0], [0.125, 0], [0.13, 0.02], [0.12, 0.05], [0.07, 0.075], [0.036, 0.105], [0.03, 0.15], [0.046, 0.165], [0.046, 0.18], [0.032, 0.195], [0.05, 0.225], [0.105, 0.27], [0.142, 0.335], [0.156, 0.41], [0.158, 0.47], [0.166, 0.5], [0.158, 0.503], [0.15, 0.47], [0.146, 0.41], [0.13, 0.34], [0.09, 0.29], [0, 0.26]], gold), lathe([[0.1545, 0.375], [0.1585, 0.385], [0.1605, 0.44], [0.1595, 0.45]], blue), lathe([[0.1605, 0.45], [0.1615, 0.4525], [0.1615, 0.459], [0.16, 0.4615]], lime));
  for (const s of [1, -1]) { const h = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.152, 0.45], [0.215, 0.462], [0.246, 0.42], [0.228, 0.35], [0.17, 0.3], [0.118, 0.288]].map(([x, y]) => new THREE.Vector3(x * s, y, 0))), 40, 0.0115, 10), gold); cup.add(h); }
  const foot = lathe([[0, 0], [0.24, 0], [0.24, 0.05], [0.2, 0.08], [0.185, 0.12], [0.185, 0.78], [0.21, 0.81], [0.21, 0.85], [0, 0.85]], dark), ring = lathe([[0.186, 0.68], [0.189, 0.682], [0.189, 0.698], [0.186, 0.7]], lime), g = new THREE.Group(); cup.position.y = 0.85; g.add(cup, foot, ring); g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); return g;
}
/** Haltung im Ergebnis und in der Lobby. */
export const POSE = { win: ACT.CHEER, lose: ACT.SAD, hands: AKIMBO };
