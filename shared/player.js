// Feldspieler: Eingaben, Bewegung, Tackling und Tricks.
// stepPlayer() läuft identisch auf Server UND Client (Vorausberechnung der eigenen Figur).
// Deshalb darf die Funktion nur vom Spieler und seiner Eingabe abhängen, nicht vom übrigen Match.
import { L, W, ACT, clamp, wrap } from './core.js';

export const emptyInput = () => ({ n: 0, x: 0, z: 0, s: 0, sh: 0, pw: 0, p: 0, t: 0, k: 0, fs: 0, m: 0, tx: 0, ty: 0, tz: 0, rq: 0, vt: 0, sk: 0, hp: 0, pp: -1, c: 0 });   // p/hp: flacher und hoher Pass (Zähler), pp: Passstärke 0 bis 1, -1 = passend zur Entfernung (Bots) · c: enge Ballführung · sk: Szene überspringen (Zähler) · vt: Spielzeit des Bildes, das der Spieler gerade sieht

/** Eingaben aus dem Netz sind nicht vertrauenswürdig: alles begrenzen. */
export function cleanInput(d) {
  d = d && typeof d === 'object' ? d : {};
  let x = clamp(d.x, -1, 1), z = clamp(d.z, -1, 1);
  const len = Math.hypot(x, z);
  if (len > 1) { x /= len; z /= len; }
  const count = v => clamp(Math.floor(+v || 0), 0, 1e6);
  return { n: count(d.n), x, z, s: d.s ? 1 : 0, sh: count(d.sh), pw: clamp(d.pw, 0, 1), p: count(d.p), t: count(d.t), k: count(d.k),
    fs: Math.sign(+d.fs || 0), m: d.m ? 1 : 0, tx: clamp(d.tx, -L - 4, L + 4), ty: clamp(d.ty, 0, 8), tz: clamp(d.tz, -W - 4, W + 4), rq: d.rq ? 1 : 0, vt: clamp(d.vt, 0, 1e6), sk: count(d.sk),
    hp: count(d.hp), pp: d.pp === undefined ? -1 : clamp(d.pp, -1, 1), c: d.c ? 1 : 0 };
}

export function createPlayer(r) {
  return { team: r.team ? 1 : 0, name: r.name, peer: r.peer, bot: r.bot ? 1 : 0, show: r.look?.[5] ? 1 : 0,      // show: hat einen eigenen Jubel gewählt, zählt nur nach einem Tor (party.js)
    x: 0, z: 0, ry: 0, vx: 0, vz: 0, st: 1, tired: 0, has: 0,
    stun: 0, tk: 0, tkcd: 0, tkHit: 0, tkD: 0, trk: 0, trkcd: 0, tt: 0, tdx: 0, tdz: 0, tv: 0, th: 0, ts: r.team ? -1 : 1, tap: 0, way: null, foot: r.team ? -1 : 1, taps: 0, tc: 0, soft: 0,      // foot: Fuß des letzten Kontakts (1 links, -1 rechts), taps: Kontakte, tc: Kontakte im laufenden Trick, soft: Pause nach Brust oder Oberschenkel
    kcd: 0, act: 0, actT: 0, want: null, last: { sh: 0, p: 0, t: 0, k: 0, hp: 0 }, i: emptyInput(), queue: [], ack: 0, idle: 0, low: 99, lowT: 0, mark: null,
    skip: 0, off: 0, back: 0, fc: 0, wn: 0, yc: 0, rc: 0, ai: {}, fp: null };      // fp: Beobachtung der Eingaben, nur online (fair.js)
}

export function resetPlayer(p, x, z, ry) {
  Object.assign(p, { x, z, ry, vx: 0, vz: 0, stun: 0, tk: 0, trk: 0, act: 0, actT: 0, kcd: 0, tap: 0, soft: 0, way: null, want: null, has: 0, ai: {} });
}

const approach = (p, tx, tz, step) => {
  const dx = tx - p.vx, dz = tz - p.vz, d = Math.hypot(dx, dz);
  if (d <= step) { p.vx = tx; p.vz = tz; } else { p.vx += dx / d * step; p.vz += dz / d * step; }
};

export const FAST = 8.7, JOG = 6.3, CARRY = 0.94;                              // Vollsprint in m/s und Anteil, der mit Ball am Fuß bleibt
/**
 * Dribbling-Techniken. Sie leben von der Täuschung, nicht vom Tempo: Jede nimmt den Schwung mit, den der Spieler hat, und keine ist schneller als ein Sprint mit Ball.
 * time: Dauer in s · cd: Pause bis zur nächsten, ab Beginn · act: Bewegung · safe: Anteil der Dauer, in dem eine Grätsche ins Leere geht, davor und danach ist der Ball angreifbar
 * risk: Grundrisiko, dass der entscheidende Kontakt misslingt · hits: Ballkontakte für trickTouch() (kick.js). Laufweg und Tempo stehen in dribble().
 */
export const TRICKS = {
  1: { name: 'Übersteiger', time: 0.5, cd: 1.25, act: ACT.STEPOVER, safe: [0.1, 0.75], risk: 0.02, hits: [{ at: 0.55, lead: 0.7, t: 0.28, key: 1 }] },                                              // Fuß kreist über den rollenden Ball, erst danach wird er berührt
  2: { name: 'Haken', time: 0.46, cd: 1.2, act: ACT.TRICK, safe: [0, 0.7], risk: 0.04, hits: [{ at: 0, lead: 0.55, t: 0.2, key: 1 }, { at: 0.55, lead: 0.6, t: 0.24 }] },                         // ein harter Kontakt quer zum Laufweg
  3: { name: 'Lupfer', time: 0.44, cd: 1.2, act: ACT.FLICK, safe: [0, 1], risk: 0, hits: [] },
  4: { name: 'Rückzieher', time: 0.62, cd: 1.35, act: ACT.DRAG, safe: [0.12, 0.7], risk: 0.03, hits: [{ at: 0.04, drag: 1, lead: 0.3, t: 0.26, key: 1 }, { at: 0.5, lead: 0.6, t: 0.28 }] },      // Sohle zieht den Ball zurück, der Spieler dreht ab
  5: { name: 'Körperfinte', time: 0.52, cd: 1.25, act: ACT.FEINT, safe: [0.3, 0.85], risk: 0.03, hits: [{ at: 0.44, lead: 0.62, t: 0.26, key: 1 }] },                                            // nur der Körper täuscht, der Ball rollt geradeaus weiter
  6: { name: 'Innen-Außen', time: 0.46, cd: 1.3, act: ACT.INOUT, safe: [0.15, 0.8], risk: 0.06, hits: [{ at: 0, fake: 0.42, lead: 0.55, t: 0.16 }, { at: 0.36, lead: 0.6, t: 0.26, key: 1 }] },   // Ball erst zur einen, dann zur anderen Seite
};
export const trickTime = p => p.trk > 0 ? 1 - p.trk / TRICKS[p.tt].time : 1;
/** Geht eine Grätsche gerade ins Leere? */
export const dodging = p => { if (p.trk <= 0) return false; const u = trickTime(p), [a, b] = TRICKS[p.tt].safe; return u >= a && u <= b; };
/** Welche Technik? Richtung des Sticks gegenüber der Laufrichtung, dazu die enge Ballführung:
 *  nach vorn, auch schräg (Tastatur: zwei Tasten, 0,79) Übersteiger (eng: Körperfinte) · zur Seite Haken (eng: Innen-Außen) · zurück Rückzieher · ohne Richtung Lupfer (eng: Körperfinte) */
export function chooseTrick(rel, close) { if (rel === null) return close ? 5 : 3; const a = Math.abs(rel); return a >= 2.3 ? 4 : a >= 0.85 ? (close ? 6 : 2) : close ? 5 : 1; }
function startTrick(p, i) {
  const v = p.tv = Math.hypot(p.vx, p.vz), head = p.th = v > 2 ? Math.atan2(p.vx, p.vz) : p.ry, rel = Math.hypot(i.x, i.z) > 0.3 ? wrap(Math.atan2(i.x, i.z) - head) : null, tt = p.tt = chooseTrick(rel, i.c);
  p.ts = rel !== null && Math.abs(rel) > 0.12 ? Math.sign(rel) : -p.ts;      // Seite, zu der es am Ende geht: 1 links, -1 rechts. Ohne Vorgabe abwechselnd
  const out = tt === 5 ? head + p.ts * 0.7 : tt === 6 ? head + p.ts * clamp(Math.abs(rel), 0.5, 1) : rel === null ? head : head + rel;
  if (tt === 3 && v <= 0.4) p.tdx = p.tdz = 0; else { p.tdx = Math.sin(out); p.tdz = Math.cos(out); }
  p.trk = TRICKS[tt].time; p.trkcd = TRICKS[tt].cd;
}
/** Tempo, Beschleunigung und Richtung während der Technik. tv: Tempo beim Beginn, th: Laufrichtung beim Beginn, td: Richtung, in die es am Ende geht. */
function dribble(p) {
  const v = p.tv, u = trickTime(p), x = p.tdx, z = p.tdz, way = a => [Math.sin(a), Math.cos(a)];
  if (p.tt === 1) return [clamp(v * (u < 0.5 ? 0.9 : 1.1), 3.6, FAST * CARRY), 20, x, z];      // kurz verzögern, dann mit Schwung weiter
  if (p.tt === 2) return [clamp(v * 0.82, 3.8, 6.8), 25 + v * 2, x, z];                       // enger, als es laufend ginge, kostet aber Tempo
  if (p.tt === 4) return u < 0.45 ? [0.3, 28, ...way(p.th)] : [4.8, 26, x, z];               // abstoppen, dann mit dem Ball weg vom Gegner
  if (p.tt === 5) return u < 0.42 ? [clamp(v * 0.92, 2.6, 7.6), 24, ...way(p.th - p.ts * 0.7)] : [clamp(v * 0.97, 3.8, 7.4), 32, x, z];      // Ausfallschritt zur falschen Seite, dann zur anderen weg
  if (p.tt === 6) return u < 0.36 ? [clamp(v * 0.92, 2.4, 7), 22, ...way(p.th)] : [clamp(v * 0.94, 3.4, 7.4), 28, x, z];
  return [v * 0.85, 16, x, z];                                                               // läuft dem Ball nach, statt stehen zu bleiben
}
const STEER = 2.6;                                           // so schnell lässt sich die Richtung in einer Technik noch ändern (rad/s)
/** Höchsttempo bei enger Ballführung: langsam, dafür kurze Kontakte und engere Haken */
export const CLOSE = 4.1;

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
  p.tkcd -= dt; p.trkcd -= dt; p.soft -= dt;
  const free = !frozen && p.stun <= 0 && p.tk <= 0 && p.trk <= 0;
  if (i.t > p.last.t) {
    p.last.t = i.t;
    if (free && p.tkcd <= 0) { p.tk = 0.36; p.tkcd = 1.15; p.tkHit = 0; p.tdx = Math.sin(p.ry); p.tdz = Math.cos(p.ry); started = 'tackle'; }
  }
  if (i.k > p.last.k) {
    p.last.k = i.k;
    if (free && !started && p.trkcd <= 0) {
      startTrick(p, i); started = 'trick';
    }
  }

  let ix = frozen ? 0 : i.x, iz = frozen ? 0 : i.z;
  const move = Math.hypot(ix, iz);
  if (p.st <= 0.02) p.tired = 1; else if (p.st > 0.2) p.tired = 0;
  const close = i.c && p.has && move > 0.1, sprint = i.s && !close && move > 0.1 && !p.tired && !frozen;
  p.st = clamp(p.st + (sprint ? -dt / 6.5 : dt / (move > 0.1 ? 11 : 7)), 0, 1);
  let speed = (sprint ? FAST : JOG) * (p.has ? CARRY : 1), accel = PUSH;
  if (close) speed = Math.min(speed, CLOSE / move);
  if (p.stun > 0) { p.stun -= dt; ix = iz = 0; accel = 14; }
  else if (p.tk > 0) { p.tk -= dt; ix = p.tdx; iz = p.tdz; speed = 10.8; accel = 70; }
  else if (p.trk > 0) {
    if (move > 0.3 && p.tt !== 3 && (p.tt < 3 || trickTime(p) > 0.45)) { const a = Math.atan2(p.tdx, p.tdz), to = Math.atan2(ix, iz), h = a + clamp(wrap(to - a), -STEER * dt, STEER * dt); if (p.tt !== 5 || Math.abs(wrap(to - p.th)) > 0.5) { p.tdx = Math.sin(h); p.tdz = Math.cos(h); } }      // wer bei der Körperfinte nur geradeaus hält, geht trotzdem zur anderen Seite weg
    [speed, accel, ix, iz] = dribble(p); p.trk -= dt;
  }
  else if (p.tkcd > 0.6) { speed *= 0.45; }                                               // nach dem Grätschen erst wieder aufstehen
  if (accel === PUSH) accel = thrust(p, ix, iz) * (close ? 1.15 : 1);
  if (p.soft > 0.3) accel = Math.min(accel, 3.5);               // der Ball fällt gerade von Brust oder Oberschenkel: erst kommt er herunter, dann läuft der Spieler los
  approach(p, ix * speed, iz * speed, accel * dt);
  p.x += p.vx * dt; p.z += p.vz * dt;
  if (!p.off) {
    const bx = L - 0.5, bz = W - 0.5;
    if (Math.abs(p.x) > bx) { p.x = Math.sign(p.x) * bx; p.vx = 0; }
    if (Math.abs(p.z) > bz) { p.z = Math.sign(p.z) * bz; p.vz = 0; }
  }
  if ((move > 0.1 || (p.trk > 0 && p.tt > 3)) && p.stun <= 0 && p.tk <= 0) p.ry = wrap(p.ry + wrap(Math.atan2(ix, iz) - p.ry) * Math.min(1, dt * (14 - 5 * Math.min(1, Math.hypot(p.vx, p.vz) / FAST))));
  return started;
}

/** Zustand der eigenen Figur für die exakte Korrektur beim Client. */
const SELF = ['x', 'z', 'ry', 'vx', 'vz', 'st', 'tired', 'has', 'stun', 'tk', 'tkcd', 'trk', 'trkcd', 'tt', 'tdx', 'tdz', 'tv', 'th', 'ts', 'soft'];
export const packSelf = p => [p.ack, p.last.t, p.last.k, ...SELF.map(k => Math.round(p[k] * 1000) / 1000)];
/** Alles, was stepPlayer() verändert. */
export const packMove = p => ({ ...Object.fromEntries([...SELF, 'tkHit'].map(k => [k, p[k]])), last: { ...p.last } });
export function unpackSelf(p, a) {
  p.ack = a[0]; p.last.t = a[1]; p.last.k = a[2];
  SELF.forEach((k, n) => { p[k] = a[n + 3]; });
}

export const isBusy = p => p.act === ACT.TACKLE || p.act === ACT.FALL;
