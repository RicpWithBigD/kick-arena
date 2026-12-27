// Schießen, Passen, Ballkontrolle und Zweikämpfe.
import { L, W, GW, BR, ACT, clamp, wrap, laneClear, attackDir } from './core.js';
import { bounceOff, rollSpin, solveShot, solveRoll } from './ball.js';

export const REACH = 1.55, REACH_SET = 2.3, REACH_Y = 2.15;

export function canKick(m, p) {
  const b = m.b, reach = m.ph === 'play' ? REACH : REACH_SET;
  return p.kcd <= 0 && p.stun <= 0 && !p.off && b.y < REACH_Y && Math.hypot(b.x - p.x, b.z - p.z) < reach && !m.g.some(g => g.hold > 0);
}

function release(m, p, vx, vy, vz, kind, spin = null) {
  Object.assign(m.b, { vx, vy, vz, own: -1 }); if (spin) Object.assign(m.b, spin); else rollSpin(m.b);
  p.kcd = 0.32; p.has = 0; p.want = null;
  p.act = kind === 'pass' ? ACT.PASS : m.b.y > 1.35 ? ACT.HEADER : ACT.SHOOT; p.actT = 0.34;
  m.touch = m.p.indexOf(p); m.kicks++;
  m.emit(kind, m.touch);
}

/**
 * Drall je nach Treffpunkt am Ball (rad/s). side: seitlich getroffen = Effet, top: über der Mitte = Vorwärtsdrall (Ball senkt sich),
 * negativ = unter der Mitte = Rückwärtsdrall (Ball schwebt). Rückgabe: Funktion der Schussrichtung für solveShot().
 */
export const strike = (side, top) => (s, c) => ({ wx: c * top, wy: -side, wz: -s * top });

/** Streuung eines Schusses (Bogenmaß): Vollgas, Sprint, Gegnerdruck und Schüsse aus der Drehung sind ungenauer. Die Zielhilfe am Handy zeigt denselben Wert. */
export const shotSpread = (pw, run, twist, pressure = 0, head = false) => 0.012 + Math.max(0, pw - 0.82) * 0.16 + Math.max(0, run - 6.5) * 0.007 + pressure * 0.02 + Math.max(0, twist - 0.7) * 0.03 + (head ? 0.04 : 0);

export function shoot(m, p, i) {
  const b = m.b, r = m.rng, dir = attackDir(m, p), pw = clamp(i.pw, 0.15, 1), head = b.y > 1.35;
  let tx = i.tx, ty = i.ty, tz = i.tz;
  if (!i.m) {                                                // Controller / Tastatur: Zielhilfe aufs Tor
    const push = Math.hypot(i.x, i.z) > 0.3, a = push ? Math.atan2(i.x, i.z) : p.ry, dx = dir * L - b.x;
    if (Math.sin(a) * dir > 0.25) {
      tx = dir * L; tz = b.z + Math.cos(a) / Math.sin(a) * dx;
      if (Math.abs(tz) < GW + 3.5) tz = clamp(tz, -GW + 0.45, GW - 0.45);
      ty = 0.35 + pw * 1.5;
    } else { tx = b.x + Math.sin(a) * 20; tz = b.z + Math.cos(a) * 20; ty = 0.3; }
  }
  const dist = Math.hypot(tx - b.x, tz - b.z) || 1;
  let angle = Math.atan2(tx - b.x, tz - b.z), speed = (12 + pw * 19) * (head ? 0.62 : 1);
  const pressure = m.p.some(q => q.team !== p.team && !q.off && Math.hypot(q.x - p.x, q.z - p.z) < 1.4) ? 1 : 0;
  const twist = Math.abs(wrap(angle - p.ry)), run = Math.hypot(p.vx, p.vz);
  const wobble = shotSpread(pw, run, twist, pressure, head);
  if (twist > 1.9) speed *= 0.75;
  const high = ty > 0.6 || !i.m;
  // Treffpunkt: Effet seitlich mit etwas Vorwärtsdrall, harte Schüsse sauber oben, gefühlvolle Heber unter dem Ball
  const hit = strike(i.fs ? i.fs * (38 + pw * 38) : 0, head ? 0 : i.fs ? 16 : !high ? 20 : pw > 0.72 ? 14 : -(8 + (0.72 - pw) * 60));
  const aim = solveShot(b, tx, ty, tz, speed, hit, high ? null : 0.5 + pw * 1.3);
  angle = aim.yaw + r.gauss() * wobble;
  const vy = high ? clamp(aim.vy + r.gauss() * wobble * speed * 0.55, -6, 12) : 0.5 + pw * 1.3, s = Math.sin(angle), c = Math.cos(angle);
  release(m, p, s * speed, vy, c * speed, 'shot', hit(s, c));
  m.shot = { by: m.touch, id: m.kicks, t: m.time, v: speed, d: Math.hypot(dir * L - b.x, b.z), head, set: m.ph === 'fk' ? 1 + m.fk.pen : 0 };
}

/** Mitspieler suchen, auf den gezielt wird; Rückgabe inkl. Vorhaltepunkt. */
export function findReceiver(m, p, angle, cone = 0.75) {
  let best = null, score = 1e9;
  for (const q of m.p) {
    if (q === p || q.team !== p.team || q.off) continue;
    const d = Math.hypot(q.x - p.x, q.z - p.z), off = Math.abs(wrap(Math.atan2(q.x - p.x, q.z - p.z) - angle));
    if (off > cone) continue;
    const s = d + off * 12;
    if (s < score) { score = s; best = q; }
  }
  return best;
}

export function pass(m, p, i, target = null) {
  const b = m.b, r = m.rng;
  let angle = i.m ? Math.atan2(i.tx - p.x, i.tz - p.z) : Math.hypot(i.x, i.z) > 0.3 ? Math.atan2(i.x, i.z) : p.ry;
  const q = target || findReceiver(m, p, angle) || (m.p.some(o => o.i.rq && !o.bot && o !== p && o.team === p.team) ? findReceiver(m, p, angle, 4) : null);
  if (!q) { release(m, p, Math.sin(angle) * 14, 0.4, Math.cos(angle) * 14, 'pass'); return; }
  // In den Lauf: Wohin kommt der Mitspieler, bis der Ball da ist? Nah weicher, weit fester.
  let aim = q, plan = null, d = 0;
  for (let n = 0; n < 3; n++) {
    d = Math.hypot(aim.x - b.x, aim.z - b.z); plan = solveRoll(d, clamp(5.5 + d * 0.12, 6, 8.5));
    aim = { x: clamp(q.x + q.vx * plan.t * 0.85, -L + 1, L - 1), z: clamp(q.z + q.vz * plan.t * 0.85, -W + 1, W - 1) };
  }
  const wobble = r.gauss() * 0.018; angle = Math.atan2(aim.x - b.x, aim.z - b.z) + wobble;
  if (d > 7 && !laneClear(m.p, b, aim, p.team, 0.9)) {       // Passweg zu: mit Rückwärtsdrall über den Gegner heben
    const v = clamp(9 + d * 0.2, 10.5, 15), hit = strike(0, -26), f = 0.9, k = solveShot(b, b.x + (aim.x - b.x) * f, BR, b.z + (aim.z - b.z) * f, v, hit), s = Math.sin(k.yaw + wobble), c = Math.cos(k.yaw + wobble);
    release(m, p, s * v, k.vy, c * v, 'pass', hit(s, c));
  } else release(m, p, Math.sin(angle) * plan.v, 0, Math.cos(angle) * plan.v, 'pass');
}

/**
 * Ball trifft einen Körper (Beine, Rumpf, Kopf). Wer den Ball führt oder gerade geschossen hat, zählt nicht; langsame Bälle nimmt controlBall() an.
 * Gestürzte Spieler liegen flach, der Ball geht über sie hinweg. Bei mehreren zählt der nächste, nie die Reihenfolge.
 */
export function bodyContact(m) {
  const b = m.b; let who = -1, near = 0.3 + BR;
  m.p.forEach((p, k) => {
    if (p.off || k === b.own || (p.kcd > 0 && m.touch === k)) return;
    const top = p.act === ACT.FALL ? 0.35 : 1.75; if (b.y > top + BR) return;
    if (p.stun <= 0 && p.kcd <= 0 && b.y < 2 && Math.hypot(b.vx - p.vx, b.vz - p.vz) <= HARD) return;
    const d = Math.hypot(b.x - p.x, b.z - p.z); if (d < near) { near = d; who = k; }
  });
  if (who < 0) return false;
  const p = m.p[who], v = bounceOff(b, p.x, Math.min(b.y, p.act === ACT.FALL ? 0.35 : 1.75), p.z, 0.3, 0.3, 0.4, p.vx, p.vz);
  if (v < 3) return false;
  p.kcd = Math.max(p.kcd, 0.15); m.touch = who; m.kicks++; m.emit('block', who);
  return true;
}
const HARD = 15;                                               // ab diesem Tempo prallt der Ball vom Körper ab, statt angenommen zu werden

/** Abschirmen: Steht der Ballführende mit dem Körper zwischen Gegner und Ball? */
const shields = (o, p, b) => { const dx = b.x - p.x, dz = b.z - p.z, l = dx * dx + dz * dz || 1, f = ((o.x - p.x) * dx + (o.z - p.z) * dz) / l; return o.team !== p.team && f > 0 && f < 1 && Math.hypot(p.x + dx * f - o.x, p.z + dz * f - o.z) < 0.35; };

/** Wer den Ball führt. Entscheidend sind Abstand und Ballbesitz, nie die Reihenfolge der Spieler. */
export function controlBall(m, dt) {
  const b = m.b, prev = b.own;
  let best = -1, bestScore = 1e9;
  m.ownT = (m.ownT || 0) + dt;
  for (const k of m.order) {
    const p = m.p[k];
    if (p.off || p.kcd > 0 || p.stun > 0) continue;
    const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz) || 0.01;
    if (d > 1.1 || b.y > 2) continue;
    const rel = Math.hypot(b.vx - p.vx, b.vz - p.vz);
    if (k !== prev && rel > HARD) continue;                  // zu hart zum Annehmen: siehe bodyContact()
    if (b.y > 1.05) {                                        // Brustannahme
      if (d < 0.55 && b.vy < 3) { b.vx = b.vx * 0.3 + p.vx * 0.6; b.vz = b.vz * 0.3 + p.vz * 0.6; b.vy = Math.min(b.vy, 0) * 0.4; m.touch = k; }
      continue;
    }
    const facing = (dx * Math.sin(p.ry) + dz * Math.cos(p.ry)) / d;
    const score = d - facing * 0.18 - (k === prev ? (m.ownT < 0.35 ? 0.5 : 0.28) : 0) + (prev >= 0 && k !== prev && shields(m.p[prev], p, b) ? 0.3 : 0);
    if (score < bestScore - 0.015) { bestScore = score; best = k; }
  }
  if (best !== prev) { m.ownT = 0; if (best >= 0 && prev < 0) m.emit('touch', best); }
  b.own = best;
  m.p.forEach((p, k) => { p.has = k === best ? 1 : 0; });
  if (best < 0) return;
  const p = m.p[best], run = Math.hypot(p.vx, p.vz), lead = 0.62 + run * 0.035;
  const fx = p.x + Math.sin(p.ry) * lead, fz = p.z + Math.cos(p.ry) * lead;
  const grip = m.ownT > 0.3 ? 0.34 : clamp(0.42 - Math.hypot(b.vx - p.vx, b.vz - p.vz) * 0.02, 0.13, 0.34);      // erster Kontakt: Harte Bälle springen weiter weg
  b.vx += (p.vx * 1.02 + (fx - b.x) * 9 - b.vx) * grip;
  b.vz += (p.vz * 1.02 + (fz - b.z) * 9 - b.vz) * grip;
  rollSpin(b); m.touch = best;
  const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz) || 0.01;
  if (d < 0.5) { b.x = p.x + dx / d * 0.5; b.z = p.z + dz / d * 0.5; }
}

const REWIND = 0.25, REACH_NOW = 2.4;
/** Was der Spieler auf seinem Bildschirm sieht: Online ist das Bild etwas älter als der Stand auf dem Server. Begrenzt, damit niemand davon profitiert, langsam zu sein. */
export function seenBy(m, p) {
  const h = m.past; if (p.bot || !p.i.vt || !h.length) return null;
  const t = Math.max(p.i.vt, m.time - REWIND); if (t >= h[h.length - 1].t) return null;
  let k = h.length - 1; while (k > 0 && h[k - 1].t >= t) k--;
  return h[k];
}

/** Laufende Grätsche prüfen. Ruft foul(p, q, Winkel) auf, wenn nur der Gegner getroffen wurde. */
export function resolveTackle(m, p, foul) {
  if (p.tk <= 0 || p.tkHit) return;
  const b = m.b, then = seenBy(m, p), at = q => { const o = then?.p[m.p.indexOf(q)]; return o ? Math.hypot(o[0] - p.x, o[1] - p.z) : Math.hypot(q.x - p.x, q.z - p.z); };
  // Der Ball zählt an der gesehenen Stelle nur, wenn ihn seitdem niemand gespielt hat und er noch in der Nähe ist.
  const old = then && then.kicks === m.kicks && then.own === b.own && Math.hypot(b.x - p.x, b.z - p.z) < REACH_NOW ? then : null, ball = old || b;
  const dx = ball.x - p.x, dz = ball.z - p.z, d = Math.hypot(dx, dz), front = dx * p.tdx + dz * p.tdz;
  const rival = m.p.filter(q => q.team !== p.team && !q.off && q.stun <= 0 && q.trk <= 0).sort((a, c) => at(a) - at(c))[0];
  const dodged = b.own >= 0 && m.p[b.own].trk > 0;
  if (d < 1.15 && front > -0.2 && b.y < 1 && !dodged && !m.g.some(g => g.hold > 0)) {
    p.tkHit = 1;
    const side = (m.rng() - 0.5) * 5; if (old) { b.x += (old.x - b.x) * 0.7; b.z += (old.z - b.z) * 0.7; }
    Object.assign(b, { vx: p.tdx * 6.5 + p.tdz * side, vz: p.tdz * 6.5 - p.tdx * side, vy: 1.2, own: -1 }); rollSpin(b);
    p.has = 0; p.kcd = 0; m.touch = m.p.indexOf(p); m.kicks++;
    if (rival && at(rival) < 1.5) { rival.kcd = 0.55; rival.stun = 0.3; rival.has = 0; }
    m.emit('tackle', m.touch, 1);                              // 1 = Ball gewonnen
  } else if (rival && at(rival) < 0.95) {
    p.tkHit = 1; rival.stun = 0.95; rival.act = ACT.FALL; rival.actT = 0.95; rival.kcd = 0.8;
    m.emit('tackle', m.p.indexOf(p));
    foul(p, rival, Math.abs(wrap(p.ry - rival.ry)));
  }
}

export function trickOnBall(m, p) {
  const b = m.b;
  if (p.tt !== 3 || b.y > 1 || Math.hypot(b.x - p.x, b.z - p.z) > 1.3) return;
  rollSpin(b); Object.assign(b, { vy: 4.5, vx: p.vx * 0.5 + Math.sin(p.ry) * 3.4, vz: p.vz * 0.5 + Math.cos(p.ry) * 3.4, own: -1 });
  b.y = Math.max(b.y, BR + 0.01); p.kcd = 0.4; p.has = 0; m.touch = m.p.indexOf(p); m.kicks++;
}
