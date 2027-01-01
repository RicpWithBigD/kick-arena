// Feldspieler: Eingaben, Bewegung, Tackling und Tricks.
// stepPlayer() läuft identisch auf Server UND Client (Vorausberechnung der eigenen Figur).
// Deshalb darf die Funktion nur vom Spieler und seiner Eingabe abhängen, nicht vom übrigen Match.
import { L, W, ACT, clamp, wrap } from './core.js';

export const emptyInput = () => ({ n: 0, x: 0, z: 0, s: 0, sh: 0, pw: 0, p: 0, t: 0, k: 0, fs: 0, m: 0, tx: 0, ty: 0, tz: 0, rq: 0, vt: 0, sk: 0 });   // sk: Szene überspringen (Zähler) · vt: Spielzeit des Bildes, das der Spieler gerade sieht

/** Eingaben aus dem Netz sind nicht vertrauenswürdig: alles begrenzen. */
export function cleanInput(d) {
  d = d && typeof d === 'object' ? d : {};
  let x = clamp(d.x, -1, 1), z = clamp(d.z, -1, 1);
  const len = Math.hypot(x, z);
  if (len > 1) { x /= len; z /= len; }
  const count = v => clamp(Math.floor(+v || 0), 0, 1e6);
  return { n: count(d.n), x, z, s: d.s ? 1 : 0, sh: count(d.sh), pw: clamp(d.pw, 0, 1), p: count(d.p), t: count(d.t), k: count(d.k),
    fs: Math.sign(+d.fs || 0), m: d.m ? 1 : 0, tx: clamp(d.tx, -L - 4, L + 4), ty: clamp(d.ty, 0, 8), tz: clamp(d.tz, -W - 4, W + 4), rq: d.rq ? 1 : 0, vt: clamp(d.vt, 0, 1e6), sk: count(d.sk) };
}

export function createPlayer(r) {
  return { team: r.team ? 1 : 0, name: r.name, peer: r.peer, bot: r.bot ? 1 : 0, show: r.look?.[5] ? 1 : 0,      // show: hat einen eigenen Jubel gewählt, zählt nur nach einem Tor (party.js)
    x: 0, z: 0, ry: 0, vx: 0, vz: 0, st: 1, tired: 0, has: 0,
    stun: 0, tk: 0, tkcd: 0, tkHit: 0, tkD: 0, trk: 0, trkcd: 0, tt: 0, tdx: 0, tdz: 0, tv: 0, tap: 0, way: null,
    kcd: 0, act: 0, actT: 0, want: null, last: { sh: 0, p: 0, t: 0, k: 0 }, i: emptyInput(), queue: [], ack: 0, idle: 0, low: 99, lowT: 0, mark: null,
    skip: 0, off: 0, back: 0, fc: 0, wn: 0, yc: 0, rc: 0, ai: {}, fp: null };      // fp: Beobachtung der Eingaben, nur online (fair.js)
}

export function resetPlayer(p, x, z, ry) {
  Object.assign(p, { x, z, ry, vx: 0, vz: 0, stun: 0, tk: 0, trk: 0, act: 0, actT: 0, kcd: 0, tap: 0, way: null, want: null, has: 0, ai: {} });
}

const approach = (p, tx, tz, step) => {
  const dx = tx - p.vx, dz = tz - p.vz, d = Math.hypot(dx, dz);
  if (d <= step) { p.vx = tx; p.vz = tz; } else { p.vx += dx / d * step; p.vz += dz / d * step; }
};

export const FAST = 8.7, JOG = 6.3, CARRY = 0.94;                              // Vollsprint in m/s und Anteil, der mit Ball am Fuß bleibt
/** Tricks leben von der Täuschung, nicht vom Tempo: Jeder nimmt den Schwung mit, den der Spieler hat, und keiner ist schneller als ein Sprint mit Ball. Der Vorteil: Während des Tricks greift keine Grätsche.
 *  time: Dauer in s, cd: Pause bis zum nächsten, ab Beginn, act: Bewegung. Ausgeführt in dribble(). */
export const TRICKS = { 1: { time: 0.5, cd: 1.25, act: ACT.STEPOVER }, 2: { time: 0.46, cd: 1.2, act: ACT.TRICK }, 3: { time: 0.44, cd: 1.2, act: ACT.FLICK } };
/** Tempo und Beschleunigung während des Tricks. tv: Tempo beim Beginn. */
function dribble(p) {
  const v = p.tv, u = 1 - p.trk / TRICKS[p.tt].time;
  if (p.tt === 1) return [clamp(v * (u < 0.5 ? 0.9 : 1.1), 3.6, FAST * CARRY), 20];      // Übersteiger: kurz verzögern, dann mit Schwung weiter
  if (p.tt === 2) return [clamp(v * 0.82, 3.8, 6.8), 25 + v * 2];                       // Haken: enger, als es laufend ginge, kostet aber Tempo
  return [v * 0.85, 16];                                                               // Lupfer: läuft dem Ball nach, statt stehen zu bleiben
}
const STEER = 2.6;                                           // so schnell lässt sich die Richtung im Trick noch ändern (rad/s)

// Antritt in m/s² aus dem Stand, Verlust bis zum vollen Sprint und weniger Halt beim Bremsen und Drehen aus hohem Tempo.
const PUSH = 28, PUSH_FADE = 17, SLIP = 8;
/** Die ersten Schritte sind explosiv, die letzten m/s bis zum Sprint dauern. Aus dem Lauf bremst und dreht man knackig, aus dem Sprint braucht es einen Schritt mehr. */
function thrust(p, ix, iz) {
  const v = Math.hypot(p.vx, p.vz), to = p.vx * ix + p.vz * iz, along = v > 0.1 ? Math.max(0, to / v / (Math.hypot(ix, iz) || 1)) : 1;
  return PUSH - PUSH_FADE * clamp(to / FAST, 0, 1) - SLIP * clamp((v - 4.5) / 4.2, 0, 1) * (1 - along);
}
/** Ein Bewegungsschritt. Liefert 'tackle' / 'trick', wenn eine solche Aktion gerade beginnt. */
export function stepPlayer(p, i, dt, frozen = false) {
  let started = '';
  p.tkcd -= dt; p.trkcd -= dt;
  const free = !frozen && p.stun <= 0 && p.tk <= 0 && p.trk <= 0;
  if (i.t > p.last.t) {
    p.last.t = i.t;
    if (free && p.tkcd <= 0) { p.tk = 0.36; p.tkcd = 1.15; p.tkHit = 0; p.tdx = Math.sin(p.ry); p.tdz = Math.cos(p.ry); started = 'tackle'; }
  }
  if (i.k > p.last.k) {
    p.last.k = i.k;
    if (free && !started && p.trkcd <= 0) {
      const m = Math.hypot(i.x, i.z);
      p.tt = m > 0.3 ? (Math.abs(wrap(Math.atan2(i.x, i.z) - p.ry)) < 0.7 ? 1 : 2) : 3; p.tv = Math.hypot(p.vx, p.vz);   // 1 Übersteiger, 2 Haken, 3 Lupfer
      if (m > 0.3) { p.tdx = i.x / m; p.tdz = i.z / m; } else { p.tdx = p.tv > 0.4 ? p.vx / p.tv : 0; p.tdz = p.tv > 0.4 ? p.vz / p.tv : 0; }
      p.trk = TRICKS[p.tt].time; p.trkcd = TRICKS[p.tt].cd; started = 'trick';
    }
  }

  let ix = frozen ? 0 : i.x, iz = frozen ? 0 : i.z;
  const move = Math.hypot(ix, iz);
  if (p.st <= 0.02) p.tired = 1; else if (p.st > 0.2) p.tired = 0;
  const sprint = i.s && move > 0.1 && !p.tired && !frozen;
  p.st = clamp(p.st + (sprint ? -dt / 6.5 : dt / (move > 0.1 ? 11 : 7)), 0, 1);
  let speed = (sprint ? FAST : JOG) * (p.has ? CARRY : 1), accel = PUSH;
  if (p.stun > 0) { p.stun -= dt; ix = iz = 0; accel = 14; }
  else if (p.tk > 0) { p.tk -= dt; ix = p.tdx; iz = p.tdz; speed = 10.8; accel = 70; }
  else if (p.trk > 0) {
    if (move > 0.3 && p.tt < 3) { const a = Math.atan2(p.tdx, p.tdz), h = a + clamp(wrap(Math.atan2(ix, iz) - a), -STEER * dt, STEER * dt); p.tdx = Math.sin(h); p.tdz = Math.cos(h); }
    [speed, accel] = dribble(p); p.trk -= dt; ix = p.tdx; iz = p.tdz;
  }
  else if (p.tkcd > 0.6) { speed *= 0.45; }                                               // nach dem Grätschen erst wieder aufstehen
  if (accel === PUSH) accel = thrust(p, ix, iz);
  approach(p, ix * speed, iz * speed, accel * dt);
  p.x += p.vx * dt; p.z += p.vz * dt;
  if (!p.off) {
    const bx = L - 0.5, bz = W - 0.5;
    if (Math.abs(p.x) > bx) { p.x = Math.sign(p.x) * bx; p.vx = 0; }
    if (Math.abs(p.z) > bz) { p.z = Math.sign(p.z) * bz; p.vz = 0; }
  }
  if (move > 0.1 && p.stun <= 0 && p.tk <= 0) p.ry = wrap(p.ry + wrap(Math.atan2(ix, iz) - p.ry) * Math.min(1, dt * (14 - 5 * Math.min(1, Math.hypot(p.vx, p.vz) / FAST))));
  return started;
}

/** Zustand der eigenen Figur für die exakte Korrektur beim Client. */
const SELF = ['x', 'z', 'ry', 'vx', 'vz', 'st', 'tired', 'has', 'stun', 'tk', 'tkcd', 'trk', 'trkcd', 'tt', 'tdx', 'tdz', 'tv'];
export const packSelf = p => [p.ack, p.last.t, p.last.k, ...SELF.map(k => Math.round(p[k] * 1000) / 1000)];
/** Alles, was stepPlayer() verändert. */
export const packMove = p => ({ ...Object.fromEntries([...SELF, 'tkHit'].map(k => [k, p[k]])), last: { ...p.last } });
export function unpackSelf(p, a) {
  p.ack = a[0]; p.last.t = a[1]; p.last.k = a[2];
  SELF.forEach((k, n) => { p[k] = a[n + 3]; });
}

export const isBusy = p => p.act === ACT.TACKLE || p.act === ACT.FALL;
