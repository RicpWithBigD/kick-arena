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
    stun: 0, tk: 0, tkcd: 0, tkHit: 0, tkD: 0, trk: 0, trkcd: 0, tt: 0, tdx: 0, tdz: 0,
    kcd: 0, act: 0, actT: 0, want: null, last: { sh: 0, p: 0, t: 0, k: 0 }, i: emptyInput(), queue: [], ack: 0, idle: 0, low: 99, lowT: 0, mark: null,
    skip: 0, off: 0, back: 0, fc: 0, wn: 0, yc: 0, rc: 0, ai: {}, fp: null };      // fp: Beobachtung der Eingaben, nur online (fair.js)
}

export function resetPlayer(p, x, z, ry) {
  Object.assign(p, { x, z, ry, vx: 0, vz: 0, stun: 0, tk: 0, trk: 0, act: 0, actT: 0, kcd: 0, want: null, has: 0, ai: {} });
}

const approach = (p, tx, tz, step) => {
  const dx = tx - p.vx, dz = tz - p.vz, d = Math.hypot(dx, dz);
  if (d <= step) { p.vx = tx; p.vz = tz; } else { p.vx += dx / d * step; p.vz += dz / d * step; }
};

const PUSH = 27, PUSH_FADE = 14;                             // Antritt in m/s² aus dem Stand und Verlust bis zum vollen Sprint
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
      p.tt = m > 0.3 ? (Math.abs(wrap(Math.atan2(i.x, i.z) - p.ry)) < 0.7 ? 1 : 2) : 3;   // 1 Antritt, 2 Haken, 3 Lupfer
      p.tdx = m > 0.3 ? i.x / m : 0; p.tdz = m > 0.3 ? i.z / m : 0;
      p.trk = p.tt === 3 ? 0.35 : 0.38; p.trkcd = 1.1; started = 'trick';
    }
  }

  let ix = frozen ? 0 : i.x, iz = frozen ? 0 : i.z;
  const move = Math.hypot(ix, iz);
  if (p.st <= 0.02) p.tired = 1; else if (p.st > 0.2) p.tired = 0;
  const sprint = i.s && move > 0.1 && !p.tired && !frozen;
  p.st = clamp(p.st + (sprint ? -dt / 6.5 : dt / (move > 0.1 ? 11 : 7)), 0, 1);
  let speed = (sprint ? 8.7 : 6.3) * (p.has ? 0.94 : 1), accel = PUSH;
  if (p.stun > 0) { p.stun -= dt; ix = iz = 0; accel = 14; }
  else if (p.tk > 0) { p.tk -= dt; ix = p.tdx; iz = p.tdz; speed = 10.8; accel = 70; }
  else if (p.trk > 0) { p.trk -= dt; ix = p.tdx; iz = p.tdz; speed = p.tt === 1 ? 10.4 : 8.6; accel = 75; }
  else if (p.tkcd > 0.6) { speed *= 0.45; }                                               // nach dem Grätschen erst wieder aufstehen
  // Beschleunigen fällt mit dem Tempo schwerer, Bremsen und Umdrehen nicht: Aus dem Sprint braucht ein Haken spürbar Zeit.
  if (accel === PUSH) accel -= PUSH_FADE * clamp((p.vx * ix + p.vz * iz) / 8.7, 0, 1);
  approach(p, ix * speed, iz * speed, accel * dt);
  p.x += p.vx * dt; p.z += p.vz * dt;
  if (!p.off) {
    const bx = L - 0.5, bz = W - 0.5;
    if (Math.abs(p.x) > bx) { p.x = Math.sign(p.x) * bx; p.vx = 0; }
    if (Math.abs(p.z) > bz) { p.z = Math.sign(p.z) * bz; p.vz = 0; }
  }
  if (move > 0.1 && p.stun <= 0 && p.tk <= 0) p.ry = wrap(p.ry + wrap(Math.atan2(ix, iz) - p.ry) * Math.min(1, dt * (14 - 4 * Math.min(1, Math.hypot(p.vx, p.vz) / 8.7))));
  return started;
}

/** Zustand der eigenen Figur für die exakte Korrektur beim Client. */
const SELF = ['x', 'z', 'ry', 'vx', 'vz', 'st', 'tired', 'has', 'stun', 'tk', 'tkcd', 'trk', 'trkcd', 'tt', 'tdx', 'tdz'];
export const packSelf = p => [p.ack, p.last.t, p.last.k, ...SELF.map(k => Math.round(p[k] * 1000) / 1000)];
/** Alles, was stepPlayer() verändert. */
export const packMove = p => ({ ...Object.fromEntries([...SELF, 'tkHit'].map(k => [k, p[k]])), last: { ...p.last } });
export function unpackSelf(p, a) {
  p.ack = a[0]; p.last.t = a[1]; p.last.k = a[2];
  SELF.forEach((k, n) => { p[k] = a[n + 3]; });
}

export const isBusy = p => p.act === ACT.TACKLE || p.act === ACT.FALL;
