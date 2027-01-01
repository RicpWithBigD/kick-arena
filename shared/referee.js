// Schiedsrichter: Fouls, Karten, Freistöße und Elfmeter.
import { L, W, ACT, clamp, wrap } from './core.js';
import { placeBall, stopBall } from './ball.js';
import { resetKeeper } from './keeper.js';
import { aimAtGoal, LEVELS } from './bot.js';

export const createRef = () => ({ x: 0, z: -W + 3, ry: 0, act: 0 });
const CARD = { NONE: 0, YELLOW: 1, RED: 2, WARNING: 3 };

/** Gründe, wie sie die Anzeige nennt. Reihenfolge ist Teil des Netzwerkformats. */
export const REASONS = ['', 'Grätsche von hinten', 'Ohne Chance auf den Ball', 'Notbremse', 'Foul im Strafraum', 'Wiederholtes Foul'];
export const SECOND = 10;                                    // im Kartenereignis zum Grund addiert: zweite Gelbe

/**
 * Schwere eines Fouls, ohne Zufall. Punkte für die Szene:
 * von hinten 2 (schräg von hinten 1) · Ball beim Absprung schon unerreichbar 2 · Notbremse 2 · im Strafraum 1
 * Ab 4 Punkten Rot. Sonst zählen frühere Fouls mit (je 1, höchstens 2): ab 2 Gelb, bei 1 Verwarnung, bei 0 nur Freistoß.
 * angle: Winkel zwischen beiden Laufrichtungen (0 = genau von hinten)
 */
export function judge(m, p, q, angle, pen) {
  const dir = q.team ? -1 : 1, me = m.p.indexOf(q), goal = o => Math.hypot(dir * L - o.x, o.z);
  const chance = !pen && (m.b.own === me || m.touch === me) && Math.hypot(m.b.x - q.x, m.b.z - q.z) < 2.2 && goal(q) < 16 && q.vx * dir > 2.5 &&
    !m.p.some(o => o !== p && o.team === p.team && !o.off && goal(o) < goal(q));      // läuft mit Ball aufs Tor zu, nur noch der Torwart davor
  const parts = [[1, angle < 0.6 ? 2 : angle < 1.1 ? 1 : 0], [2, p.tkD > 5 ? 2 : 0], [3, chance ? 2 : 0], [4, pen ? 1 : 0]];
  const scene = parts.reduce((s, a) => s + a[1], 0), before = Math.min(2, p.fc), sum = scene + before;
  const card = scene >= 4 ? CARD.RED : sum >= 2 ? CARD.YELLOW : sum ? CARD.WARNING : CARD.NONE;
  const top = [...parts, [5, before]].sort((a, b) => b[1] - a[1])[0];
  return { card, reason: top[1] ? top[0] : 0 };
}

export function callFoul(m, p, q, angle = Math.PI) {
  if (m.ph !== 'play' || p.off || q.off) return;              // schützt auch vor doppelten Karten: Nach dem Pfiff ist die Phase 'foul'
  const attack = p.team ? 1 : -1;                            // Tor, das der Foulende verteidigt
  const pen = Math.sign(q.x) === attack && Math.abs(q.x) > L - 9 && Math.abs(q.z) < 9;
  let { card, reason } = judge(m, p, q, angle, pen), second = 0;
  p.fc++;
  if (card === CARD.YELLOW) { p.yc++; if (p.yc > 1) { card = CARD.RED; second = 1; } }
  if (card === CARD.RED) p.rc++; else if (card === CARD.WARNING) p.wn++;
  m.ph = 'foul';
  m.foul = { step: 0, t: 0, near: 0, card, second, reason, by: m.p.indexOf(p), on: m.p.indexOf(q), x: q.x, z: q.z, pen: pen ? 1 : 0 };
  stopBall(m.b);
  m.p.forEach(o => { o.tk = o.trk = 0; o.want = null; o.has = 0; });
  m.emit('foul', m.foul.by);
}

/** Schritte: 0 Pfiff · 1 hinlaufen · 2 Karte ziehen · 3 zeigen · 4 Platzverweis · 5 Ausführung vorbereiten */
export function stepFoul(m, dt) {
  const f = m.foul, p = m.p[f.by], next = s => { f.step = s; f.t = 0; };
  f.t += dt;
  m.p.forEach(o => { if (o.stun > 0) o.stun -= dt; if (!(o === p && f.step === 4)) o.vx = o.vz = 0; });
  if (f.step === 0 && f.t > 0.7) next(f.card ? 1 : 3);
  else if (f.step === 1) { if (f.near || f.t > 5) next(f.card === CARD.WARNING ? 3 : 2); }
  else if (f.step === 2) { if (f.t > 0.8) { next(3); m.emit('card', f.by, f.card, f.reason + (f.second ? SECOND : 0)); } }
  else if (f.step === 3) {
    if (f.card === CARD.WARNING && !f.told) { f.told = 1; m.emit('card', f.by, f.card, f.reason); }
    if (f.t > (f.card === CARD.NONE ? 0.9 : f.card === CARD.WARNING ? 1.4 : 1.9)) next(f.card === CARD.RED ? 4 : 5);
  } else if (f.step === 4) {
    const dx = (p.team ? 5 : -5) - p.x, dz = W + 2 - p.z, d = Math.hypot(dx, dz);
    if (d > 0.3 && f.t < 8) { const v = 6.8; p.off = 1; p.vx = dx / d * v; p.vz = dz / d * v; p.x += p.vx * dt; p.z += p.vz * dt; p.ry += wrap(Math.atan2(dx, dz) - p.ry) * Math.min(1, dt * 10); }
    else { p.vx = p.vz = 0; p.off = 1; p.back = m.round + 1; next(5); }      // eine Runde = bis zum nächsten Tor
  } else if (f.step === 5 && f.t > 0.3) setPiece(m);
  if (f.card && f.step >= 1 && f.step < 4) p.ry += wrap(Math.atan2(m.rf.x - p.x, m.rf.z - p.z) - p.ry) * Math.min(1, dt * 6);
}

function setPiece(m) {
  const f = m.foul, k = m.p[f.on], dir = k.team ? -1 : 1;
  const bx = f.pen ? dir * (L - 7) : clamp(f.x, -L + 2, L - 2), bz = f.pen ? 0 : clamp(f.z, -W + 2, W - 2);
  placeBall(m.b, bx, bz);
  const a = Math.atan2(dir * L - bx, -bz);
  Object.assign(k, { x: bx - Math.sin(a) * 1.2, z: bz - Math.cos(a) * 1.2, ry: a, vx: 0, vz: 0, stun: 0, kcd: 0, act: 0, want: null });
  k.last.sh = k.i.sh; k.last.p = k.i.p; k.last.hp = k.i.hp;
  let n = 0;
  for (const q of m.p) {
    if (q === k || q.off) continue;
    n++; q.stun = 0; q.act = 0;
    if (f.pen) { q.x = bx - dir * (4 + n); q.z = (n % 2 ? 1 : -1) * (3 + n * 1.5); }
    else if (q.team !== k.team) { const dx = q.x - bx, dz = q.z - bz, d = Math.hypot(dx, dz) || 1; if (d < 7) { q.x = bx + dx / d * 7; q.z = bz + dz / d * 7; } }
    q.x = clamp(q.x, -L + 1, L - 1); q.z = clamp(q.z, -W + 1, W - 1);
  }
  if (f.pen) resetKeeper(m.g[1 - k.team]);
  m.ph = 'fk'; m.ct = 9; m.fk = { k: f.on, pen: f.pen, kicks: m.kicks, t: 0 };
}

/** Bot-Schütze beim Standard. */
export function botSetPiece(m, dt) {
  const k = m.p[m.fk.k];
  m.fk.t += dt;
  if (!k.bot || m.fk.t < 1.3 || m.fk.done) return;
  m.fk.done = 1;
  const d = Math.hypot((k.team ? -L : L) - k.x, k.z);
  if (d < 25) aimAtGoal(m, k, LEVELS[m.level], 0.72 + m.rng() * 0.15); else k.i.p++;
}

export function stepRef(m, dt) {
  const r = m.rf, f = m.ph === 'foul' ? m.foul : null, p = f && f.card ? m.p[f.by] : null, b = m.b;
  let tx = clamp(b.x * 0.6, -L + 5, L - 5), tz = b.z > 0 ? -10 : 10, speed = 5.2, ax = b.x, az = b.z;
  if (r.side === undefined || Math.abs(b.z) > 4) r.side = tz; tz = r.side;
  if (m.ph === 'goal' && m.party) { tx = 0; tz = m.party.z > 0 ? -5 : 5; }      // nach einem Tor zurück zur Mitte: an der Jubelecke stünde er der Kamera im Bild
  if (f) {
    tx = r.x; tz = r.z;
    if (f.step === 1 && p) { const dx = p.x - r.x, dz = p.z - r.z, d = Math.hypot(dx, dz) || 1; tx = p.x - dx / d * 2; tz = p.z - dz / d * 2; speed = 10; f.near = Math.hypot(tx - r.x, tz - r.z) < 0.35 ? 1 : 0; }
    if (p) { ax = p.x; az = p.z; } else { ax = f.x; az = f.z; }
  }
  const dx = tx - r.x, dz = tz - r.z, d = Math.hypot(dx, dz), s = Math.min(d, speed * dt);
  if (d > 0.3) { r.x += dx / d * s; r.z += dz / d * s; }
  r.ry = wrap(r.ry + wrap(Math.atan2(ax - r.x, az - r.z) - r.ry) * Math.min(1, dt * 8));
  r.act = !f ? 0 : f.step === 0 ? ACT.REF_WHISTLE : f.step === 2 ? ACT.REF_POCKET : f.step === 3 ? (f.card === 1 || f.card === 2 ? ACT.REF_CARD : f.card === 3 ? ACT.REF_WARN : ACT.REF_POINT) : f.step === 4 ? ACT.REF_POINT : 0;
}
