// Bewegungen: wählt aus dem Spielzustand die passenden Clips (assets/moves.glb), mischt sie und lässt die Füße auf dem Rasen stehen.
// Reine Darstellung. Ort und Drehung der Figur kommen immer aus der Spielphysik, kein Clip bewegt die Figur von der Stelle.
import * as THREE from 'three';
import { ACT, GK, wrap, clamp } from '../shared/core.js';

export const WALL = 40, CARRY = 41, AKIMBO = 42;                             // zusätzliche Posen nur für die Anzeige: Mauer, Ball unterm Arm, Hände in den Hüften
const UPPER = /^(spine|chest|neck|head|clav|arm|hand|fing)/, ease = u => u * u * (3 - 2 * u), quat = () => new THREE.Quaternion(), vec = () => new THREE.Vector3();

/** Mischung zweier Gangarten für ein Tempo und die Schrittzyklen pro Sekunde, bei denen der Standfuß nicht rutscht. names: nach Tempo sortiert. */
export function pace(v, names, info) {
  const at = names.map(n => Math.abs(info[n].speed ?? info[n].side)), step = names.map((n, i) => at[i] * info[n].dur);
  if (v <= at[0]) { const w = Math.sqrt(v / at[0]); return { w: [[names[0], w]], rate: v / (step[0] * Math.max(w, 0.25)) }; }
  let i = 0; while (i < names.length - 2 && v > at[i + 1]) i++;
  const u = names.length > 1 ? clamp((v - at[i]) / (at[i + 1] - at[i]), 0, 1) : 0; if (!u) return { w: [[names[i], 1]], rate: v / step[i] };
  return { w: [[names[i], 1 - u], [names[i + 1], u]], rate: v / (step[i] * (1 - u) + step[i + 1] * u) };
}

/** Einzelaktionen: Clip und wie er abläuft. at: Einstieg, speed: Tempo, fade/out: Ein- und Ausblenden in s, hold: bleibt, solange der Zustand gilt, part: nur Oberkörper, lock: Kopf folgt nicht dem Ball, both: linke und rechte Fassung nach s.sd, still: im Lauf nur mit dem Oberkörper, damit die Beine weiterlaufen. Mehrere Einträge: je Figur ein anderer. */
const full = (clip, fade = 0.22) => ({ clip, fade, hold: 1, lock: 1 }), CHEER = ['cheer0', 'cheer2', 'roar', 'cheer3'].map(c => full(c));
export const PLAYER = {
  [ACT.SHOOT]: { clip: 'shoot', at: 0.1, fade: 0.05, out: 0.24 }, [ACT.PASS]: { clip: 'pass', at: 0.07, speed: 1.1, fade: 0.05, out: 0.26 },
  [ACT.TACKLE]: { clip: 'tackle', speed: 1.25, fade: 0.07, out: 0.26, lock: 1 }, [ACT.FALL]: { clip: 'fall', speed: 1.2, fade: 0.08, out: 0.22, lock: 1 }, [ACT.TRICK]: { clip: 'trick', both: 1, speed: 0.96, fade: 0.08, out: 0.16 }, [ACT.STEPOVER]: { clip: 'stepover', both: 1, fade: 0.08, out: 0.16 }, [ACT.FLICK]: { clip: 'flick', fade: 0.08, out: 0.16 },
  [ACT.FEINT]: { clip: 'feint', both: 1, fade: 0.07, out: 0.16 }, [ACT.INOUT]: { clip: 'inout', both: 1, fade: 0.06, out: 0.16 }, [ACT.DRAG]: { clip: 'drag', both: 1, fade: 0.07, out: 0.18 }, [ACT.CHIP]: { clip: 'chip', at: 0.08, fade: 0.05, out: 0.26 },
  [ACT.CHEST]: { clip: 'chest', still: 1, at: 0.05, fade: 0.06, out: 0.2 }, [ACT.THIGH]: { clip: 'thigh', still: 1, at: 0.05, fade: 0.06, out: 0.2 },
  [ACT.HEADER]: { clip: 'header', at: 0.08, speed: 1.15, fade: 0.05, out: 0.2, lock: 1 }, [ACT.CHEER]: CHEER, [ACT.SAD]: [full('ohno', 0.35), full('sad', 0.6), full('squat', 0.5)], [WALL]: { clip: 'wall', fade: 0.3, hold: 1 }, [CARRY]: { clip: 'carry', fade: 0.4, hold: 1 }, [AKIMBO]: { clip: 'akimbo', fade: 0.4, hold: 1 },
  [ACT.JOY_ARMS]: { ...full('cheer1', 0.18), part: 1 }, [ACT.JOY_POINT]: { ...full('finger', 0.22), part: 1, out: 0.32 }, [ACT.SLIDE]: full('slide', 0.12), [ACT.HUG]: full('hug'), [ACT.GLOOM]: { ...full('gloom', 0.5), part: 1 }, [ACT.CHILL]: full('chill', 0.4), [ACT.LASSO]: { ...full('lasso', 0.22), part: 1, out: 0.3 }, [ACT.DRUM]: full('drum', 0.3), [ACT.GROOVE]: full('groove', 0.35), [ACT.LEAP]: full('leap', 0.16), [ACT.CLAP]: full('clap', 0.3),      // jubelnd laufen, Knierutscher, Umarmung, geknickt gehen
  [ACT.REF_CARD]: { clip: 'card', part: 1, fade: 0.16, hold: 1 }, [ACT.REF_WHISTLE]: { clip: 'whistle', part: 1, fade: 0.14, hold: 1 }, [ACT.REF_WARN]: { clip: 'warn', part: 1, fade: 0.2, hold: 1 }, [ACT.REF_POINT]: { clip: 'point', part: 1, fade: 0.2, hold: 1 }, [ACT.REF_POCKET]: { clip: 'pocket', part: 1, fade: 0.2, hold: 1 },
};
export const KEEPER = {
  [GK.DIVE]: { clip: 'kdive', low: 'klow', high: 'khigh', side: 1, fade: 0.07, hold: 1, lock: 1, air: 1 }, [GK.DOWN]: { clip: 'kdown', side: 1, fade: 0.12, hold: 1, lock: 1, air: 1 }, [GK.GETUP]: { clip: 'kup', held: 'krise', side: 1, fade: 0.08, out: 0.22, hold: 1 },
  [GK.CLUTCH]: { clip: 'kclutch', side: 1, fade: 0.1, hold: 1, lock: 1, air: 1 }, [GK.BLOCK]: { clip: 'kblock', side: 1, fade: 0.05, out: 0.2 },
  [GK.JUMP]: { clip: 'kjump', speed: 1.15, fade: 0.05, hold: 1, air: 1 }, [GK.HOLD]: { clip: 'khold', fade: 0.14, hold: 1 }, [GK.CELEBRATE]: CHEER, [GK.SAD]: [full('ohno', 0.35), full('sad', 0.5)],
};

export class Mover {
  /** root: Gruppe mit den Knochen darunter · bones: Name -> Knochen · clips: Name -> AnimationClip · info: moves.json · rest: Name -> Umkehrung der Ruhelage */
  constructor(root, bones, clips, info, rest, variant = 0) {
    this.b = bones; this.clips = clips; this.info = info; this.variant = variant; this.mixer = new THREE.AnimationMixer(root); this.act = new Map(); this.layers = []; this.phase = variant * 0.37; this.now = variant * 3.1;
    this.v = 0; this.way = { fwd: 1, back: 0, left: 0, right: 0 }; this.veer = this.lean = this.bank = this.brake = this.wind = this.sv = 0; this.vf = 0; this.ry = this.z = null; this.state = 0; this.own = false; this.headY = this.headX = 0;
    this.cheer = null; this.keep = ['hips', 'spine', 'chest', 'neck', 'head', 'legUL', 'legLL', 'footL', 'legUR', 'legLR', 'footR'].map(n => [bones[n], quat()]); this.hip = vec(); this.fresh = true;
    const J = n => vec().setFromMatrixPosition(rest[n].clone().invert()), foot = S => { const f = J('foot' + S), t = J('toe' + S); return [[f.x, 0, -0.045], [t.x, 0, t.z], [t.x, 0.012, t.z + 0.058]].map(p => vec().set(...p).applyMatrix4(rest['foot' + S])); };
    this.sole = { L: foot('L'), R: foot('R') };
    for (const n of ['idle', 'walk']) this.clip(n);
  }

  clip(name, part) {
    const key = part ? name + '^' : name; let a = this.act.get(key);
    if (!a) { let c = this.clips[name]; if (part) c = this.clips[key] ??= new THREE.AnimationClip(key, c.duration, c.tracks.filter(t => UPPER.test(t.name))); a = this.mixer.clipAction(c); a.play(); a.weight = 0; this.act.set(key, a); }
    return a;
  }

  /** Eigener Torjubel (CHEERS in shared/roster.js), ohne Angabe je Figur ein anderer. */
  joy(clip) { this.cheer = clip && this.clips[clip] ? full(clip) : null; }
  /** Aktion starten; laufende Aktionen klingen aus. */
  start(o, state, side = '') { for (const l of this.layers) l.to = 0; this.layers.push({ o, state, name: o.clip + side, t: o.at ?? 0, w: 0, to: 1 }); if (this.layers.length > 4) this.layers.shift(); }

  /** Reaktion mit dem Oberkörper (Hände an den Kopf, Protest, Applaus). Nur im Stehen oder Gehen, jede richtige Aktion geht vor. */
  gesture(clip, time) { if (!this.clips[clip] || this.v > SLOW || this.layers.some(l => l.to && (!l.o.part || l.o.hold))) return; this.layers.push({ o: { clip, part: 1, fade: 0.25, out: 0.35, hold: 1, lock: 1 }, name: clip, t: 0, w: 0, to: 1, left: time }); }
  /** Schnitt: Der nächste Zustand gilt sofort, nichts blendet über. */
  cut() { this.layers = []; this.state = undefined; this.sharp = true; this.ry = this.z = null; this.lean = this.bank = this.brake = 0; }

  /** s: { x, z, y, ry, vx, vz, act, dz, py, goalie, own, alert, wind } · py: Höhe des Hechtsprungs · look: Punkt, zu dem der Kopf schaut. Liefert die Kopfhöhe nicht, nur die Pose. */
  update(s, dt, look) {
    dt = Math.max(dt, 1e-4); this.now += dt; const soft = k => 1 - Math.exp(-dt * k), sin = Math.sin(s.ry), cos = Math.cos(s.ry); let { vx, vz } = s;
    if (s.goalie) { const d = this.z === null ? 0 : (s.z - this.z) / dt; this.z = s.z; this.sv += (clamp(d, -7, 7) - this.sv) * soft(14); vx = 0; vz = Math.abs(this.sv) < 0.12 ? 0 : this.sv; }
    // Tempo und Richtung gegenüber der Blickrichtung
    const speed = Math.hypot(vx, vz), fwd = vx * sin + vz * cos, left = vx * cos - vz * sin, ang = speed > 0.3 ? Math.atan2(left, fwd) : 0, wide = Math.abs(ang), slow = speed < 3.4 || s.goalie; if (this.sharp) { this.v = speed; this.vf = fwd; } this.v += (speed - this.v) * soft(16);
    const kind = wide < (s.goalie ? 0.5 : 1.15) ? 'fwd' : wide > 2.1 ? 'back' : !slow ? 'fwd' : left > 0 ? 'left' : 'right'; for (const k in this.way) this.way[k] += ((k === kind) - this.way[k]) * soft(13);
    const twist = speed > 0.6 ? (kind === 'fwd' ? clamp(ang, -1.15, 1.15) : kind === 'back' ? wrap(ang - Math.PI) : 0) * clamp(speed / 2, 0, 1) : 0; this.veer += (twist - this.veer) * soft(11);
    // Antritt nach vorn, Bremsen zurück und tief, Kurven zur Seite
    const acc = clamp((fwd - this.vf) / dt, -30, 30), turn = this.ry === null ? 0 : clamp(wrap(s.ry - this.ry) / dt, -8, 8), run = clamp(this.v / 7.5, 0, 1.15); this.vf = fwd; this.ry = s.ry; const busy = this.layers.some(l => l.to && !l.o.part);
    this.lean += ((busy || s.goalie ? 0 : clamp(acc * (acc < 0 ? 0.008 : 0.0125), -0.2, 0.26)) - this.lean) * soft(8); this.bank += ((busy ? 0 : clamp(turn * run * 0.075, -0.36, 0.36)) - this.bank) * soft(8);
    this.brake += ((busy || s.goalie ? 0 : clamp((-acc - 8) / 13, 0, 1) * clamp(speed / 2.5, 0.35, 1)) - this.brake) * soft(acc < -8 ? 20 : 7);

    // Grundbewegung: Stehen und Gangarten im gemeinsamen Schrittzyklus
    const base = new Map(), add = (n, w) => { if (w > 0.002) base.set(n, (base.get(n) || 0) + w); }, G = { fwd: ['stroll', 'walk', 'jog', 'run', 'sprint'], back: ['back', 'backrun'], left: [s.goalie ? 'kstepL' : 'sideL'], right: [s.goalie ? 'kstepR' : 'sideR'] }; let rate = 0, moving = 0;
    for (const k in G) if (this.way[k] > 0.004) { const p = pace(this.v, G[k], this.info); rate += p.rate * this.way[k]; for (const [n, w] of p.w) { add(n, w * this.way[k]); moving += w * this.way[k]; } }
    this.phase += dt * rate / (this.size ?? 1); const still = Math.max(0, 1 - moving), al = clamp(s.alert ?? 0, 0, 1); if (s.goalie) { add('kset', still * al); add('kready', still * (1 - al)); } else { add('ready', still * al); add('idle', still * (1 - al)); }

    // Aktionen aus dem Spielzustand
    if (s.act !== this.state) {
      const from = this.state; this.state = s.act; let o = s.goalie ? KEEPER[s.act] : PLAYER[s.act], side = ''; if (o === CHEER && this.cheer) o = this.cheer; if (Array.isArray(o)) o = o[this.variant % o.length];
      if (o?.still && speed > 3) o = { ...o, part: 1 }; if (o?.low) o = { ...o, clip: s.py < 0.3 ? o.low : s.py > 0.85 ? o.high : o.clip }; if (o?.held && from === GK.CLUTCH) o = { ...o, clip: o.held }; if (o?.side) side = -s.dz * sin >= 0 ? 'L' : 'R'; if (o?.both) side = s.sd < 0 ? 'R' : 'L'; for (const l of this.layers) if (l.o.hold) l.to = 0; if (o) { this.start(o, s.act, side); if (this.sharp) this.layers[this.layers.length - 1].w = 1; }
    } this.sharp = false;
    if (s.own && !this.own && speed < 2.6 && !busy) this.start({ clip: 'touch', fade: 0.07, out: 0.16, max: 0.85 }, 0); this.own = !!s.own;
    if (s.taps !== this.taps) { if (this.taps !== undefined && speed > 1.2 && !busy && !s.act) this.dab = { S: s.sd > 0 ? 'L' : 'R', t: 0, k: clamp(1.15 - speed * 0.05, 0.6, 1) }; this.taps = s.taps; } if (this.dab && (this.dab.t += dt) > DAB) this.dab = null;      // Ballkontakt im Lauf: der Fuß, der den Ball wirklich trifft, streckt sich nach ihm
    for (const l of this.layers) { if (l.left !== undefined && ((l.left -= dt) <= 0 || speed > SLOW || s.wind)) l.to = 0; const d = this.clips[l.name].duration, sp = l.o.speed ?? 1, loop = this.info[l.name].loop; l.t += dt * sp; if (loop) l.t %= d; else if (!l.o.hold && l.t > d - (l.o.out ?? 0.2) * sp) l.to = 0; l.w = clamp(l.w + (l.to ? dt / l.o.fade : -dt / (l.o.out ?? 0.2)), 0, 1); }
    this.layers = this.layers.filter(l => l.w > 0 || l.to); this.wind += ((s.wind && !busy ? Math.min(1, s.wind * 1.8) : 0) - this.wind) * soft(busy ? 30 : 16);

    // Gewichte verteilen: neueste Aktion zuerst, der Rest geht an die Grundbewegung
    for (const a of this.act.values()) a.weight = 0; let rest = 1, partial = 0; const cyc = (this.phase % 1 + 1) % 1, full = (a, w, t) => { a.weight += w; a.time = t; }, over = (n, w, t) => { const e = Math.min(0.985, w); partial = Math.max(partial, e); full(this.clip(n, 1), e / (1 - e), t); };
    for (let i = this.layers.length - 1; i >= 0; i--) { const l = this.layers[i], w = ease(l.w) * (l.o.max ?? 1), t = Math.min(l.t, this.clips[l.name].duration - 1e-4); if (l.o.part) over(l.name, w, t); else { full(this.clip(l.name), w * rest, t); rest *= 1 - w; } }
    if (this.wind > 0.01) { const w = this.wind * (0.8 - 0.62 * clamp((this.v - 1) / 3, 0, 1)); full(this.clip('wind'), w * rest, 0.1); rest *= 1 - w; over('wind', this.wind * 0.75, 0.1); }
    if (this.brake > 0.01) { const w = this.brake * 0.8; full(this.clip('brake'), w * rest, 0.1); rest *= 1 - w; }
    if (rest > 0.001) for (const [n, w] of base) { const d = this.clips[n].duration; full(this.clip(n), w * rest, this.info[n].speed || this.info[n].side ? cyc * d : (this.now * (n === 'idle' ? 1 : 1)) % d); }
    for (const [b, q] of this.keep) if (!this.fresh) b.quaternion.copy(q); if (!this.fresh) this.b.hips.position.copy(this.hip); this.fresh = false;      // Zusatzdrehungen vom letzten Bild zurücknehmen
    this.mixer.update(0); for (const [b, q] of this.keep) q.copy(b.quaternion); this.hip.copy(this.b.hips.position);
    this.extra(s, dt, look, rest, soft);
  }

  /** Neigung, Hüftdrehung, Blick zum Ball und Bodenkontakt, zusätzlich zu den Clips. */
  extra(s, dt, look, rest, soft) {
    const b = this.b, air = s.goalie && this.layers.some(l => l.o.air && l.w > 0.05), low = this.lowest(), lean = this.lean, bank = this.bank, Q = this.q ??= { a: quat(), b: quat(), c: quat(), p: quat(), e: new THREE.Euler(), v: vec() };
    const tilt = Q.a.setFromEuler(Q.e.set(lean * 0.45, 0, -bank, 'ZXY')), yaw = Q.b.setFromAxisAngle(UP, this.veer * rest); b.hips.position.applyQuaternion(tilt); b.hips.quaternion.premultiply(yaw).premultiply(tilt);
    // Oberkörper: dreht gegen die Hüfte, damit Brust und Blick beim Ball bleiben, und nimmt den Rest der Neigung auf
    const p = Q.p.copy(b.hips.quaternion); this.turn(b.spine, p, Q.e.set(lean * 0.35, -this.veer * rest * 0.4, bank * 0.2)); p.multiply(b.spine.quaternion); this.turn(b.chest, p, Q.e.set(lean * 0.3, -this.veer * rest * 0.35, bank * 0.2)); p.multiply(b.chest.quaternion);
    if (this.dab) { const { S, t, k } = this.dab, e = Math.sin(Math.min(1, t / DAB) * Math.PI) * k * rest, q = b.hips.quaternion; Q.p2 ??= quat(); this.turn(b['legU' + S], Q.p2.copy(q), Q.e.set(-0.34 * e, (S === 'L' ? 1 : -1) * 0.3 * e, 0)); Q.p2.multiply(b['legU' + S].quaternion); this.turn(b['legL' + S], Q.p2, Q.e.set(0.16 * e, 0, 0)); }
    let y = 0, x = 0; const lock = this.layers.some(l => l.o.lock && l.to);
    if (look && !lock) { const f = Q.v.set(0, 0, 1).applyQuaternion(b.head.getWorldQuaternion ? Q.c.copy(p).multiply(b.neck.quaternion).multiply(b.head.quaternion) : p), d = Math.hypot(look.x - s.x, look.z - s.z), a = wrap(Math.atan2(look.x - s.x, look.z - s.z) - s.ry); y = clamp(wrap(clamp(a, -1.25, 1.25) - Math.atan2(f.x, f.z)), -1.1, 1.1); x = clamp(Math.atan2(1.62 - look.y, Math.max(d, 1.2)) * 0.6 + Math.asin(clamp(f.y, -1, 1)) * 0.85, -0.65, 0.5); }
    this.headY += (y - this.headY) * soft(9); this.headX += (x - this.headX) * soft(9); this.turn(b.neck, p, Q.e.set(this.headX * 0.35 - lean * 0.2, this.headY * 0.4, bank * 0.25)); p.multiply(b.neck.quaternion); this.turn(b.head, p, Q.e.set(this.headX * 0.65 - lean * 0.3, this.headY * 0.6, bank * 0.35));
    if (!air) b.hips.position.y += Math.max(low, 0) - this.lowest();        // tiefster Punkt der Schuhe bleibt, wo der Clip ihn hat, aber nie unter dem Rasen
  }

  /** Knochen um Achsen der Figur drehen. p: Drehung des Vorgängers. */
  turn(bone, p, e) { const q = TQ.setFromEuler(e), i = TI.copy(p).invert(); bone.quaternion.premultiply(p).premultiply(q).premultiply(i); }

  /** Höhe des tiefsten Schuhpunkts über dem Rasen. */
  lowest() {
    let m = 9; const b = this.b, h = b.hips;
    for (const S of 'LR') { FP.copy(h.position); FQ.copy(h.quaternion); for (const n of ['legU', 'legL', 'foot']) { const k = b[n + S]; FP.add(FV.copy(k.position).applyQuaternion(FQ)); FQ.multiply(k.quaternion); } for (const p of this.sole[S]) m = Math.min(m, FP.y + FV.copy(p).applyQuaternion(FQ).y); }
    return m;
  }

  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.mixer.getRoot()); }
}
const DAB = 0.16, SLOW = 3.6, UP = new THREE.Vector3(0, 1, 0), TQ = quat(), TI = quat(), FQ = quat(), FP = vec(), FV = vec();
