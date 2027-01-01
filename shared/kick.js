// Schießen, Passen, Ballkontrolle und Zweikämpfe.
import { L, W, GW, BR, ACT, clamp, wrap, laneClear, attackDir } from './core.js';
import { bounceOff, rollSpin, tapSpin, solveShot, solveRoll, solveTap } from './ball.js';
import { FAST, JOG, CARRY } from './player.js';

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

/** Streuung eines Passes (Bogenmaß): Im Lauf und in Blickrichtung genau, aus vollem Sprint oder über die Schulter etwas weniger. */
export const passSpread = (run, twist) => 0.016 + Math.max(0, run - 6.3) * 0.006 + Math.max(0, twist - 1.2) * 0.014;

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
  const wobble = r.gauss() * passSpread(Math.hypot(p.vx, p.vz), Math.abs(wrap(angle - p.ry))); angle = Math.atan2(aim.x - b.x, aim.z - b.z) + wobble;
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

// ---------- Ballkontakte ----------
// Zwischen zwei Kontakten rollt der Ball frei nach seiner eigenen Physik. Der Fuß gibt ihm nur einzelne Stöße, nie zieht er ihn heran.
const NEAR = 1.1, FOOT = 0.8, LEAD = 0.6;                      // Reichweite beim Annehmen, Abstand für einen sicheren Kontakt und Lage des Balls vor dem Fuß
/** So weit darf der Ball dem Führenden vorauslaufen, bevor er frei ist. Im Sprint liegt er weiter vorn. */
export const leash = run => NEAR + 0.12 * run;

/** Wohin will der Spieler mit dem Ball? Aus seiner Eingabe, im Trick aus dessen Richtung. */
function intent(p) {
  const trick = p.trk > 0 && p.tt < 3, x = trick ? p.tdx : p.i.x, z = trick ? p.tdz : p.i.z, move = Math.hypot(x, z), go = move > 0.15, top = go ? (trick ? Math.max(p.tv, 4) : (p.i.s && !p.tired ? FAST : JOG) * CARRY * Math.min(1, move)) : 0;
  return { trick, go, top, x: go ? x / move : Math.sin(p.ry), z: go ? z / move : Math.cos(p.ry), sprint: go && !trick && p.i.s && !p.tired };
}
/** Stoß, nach dem der Ball in t Sekunden wieder vor dem Fuß liegt. Rechnet mit, wie schnell die Figur bis dahin läuft. */
function tapTo(b, p, w, t, lead) {
  const dx = w.x * w.top - p.vx, dz = w.z * w.top - p.vz, d = Math.hypot(dx, dz), k = d ? Math.min(1, 20 * t / d) : 0, f = k * (d > 20 * t ? 0.5 : 1 - d / (40 * t));      // mittleres Tempo bis zum nächsten Kontakt
  const sx = p.x + (p.vx + dx * f) * t + w.x * lead - b.x, sz = p.z + (p.vz + dz * f) * t + w.z * lead - b.z, s = Math.hypot(sx, sz), v = s > 0.02 ? Math.min(solveTap(s, t), 14) : 0;
  return s > 0.02 ? [sx / s * v, sz / s * v] : [0, 0];
}
const press = (m, p) => { let d = 9; for (const q of m.p) if (q.team !== p.team && !q.off && q.stun <= 0) d = Math.min(d, Math.hypot(q.x - p.x, q.z - p.z)); return clamp((2 - d) / 1.2, 0, 1); };
/** Richtung verwackeln: Kein Kontakt sitzt perfekt. */
function push(m, b, [vx, vz], wobble) {
  const a = clamp(m.rng.gauss(), -2.2, 2.2) * wobble, s = Math.sin(a), c = Math.cos(a); b.vx = vx * c + vz * s; b.vz = vz * c - vx * s;
  if (b.y > BR + 0.03) b.vy = b.vy < 0 ? -b.vy * 0.12 : b.vy * 0.35; tapSpin(b);
}

/**
 * Annahme. Wie viel vom Tempo des Balls übrig bleibt, hängt von Tempo, Höhe, Lauf, Körperhaltung, Reichweite und Gegnerdruck ab.
 * Die Eingabe bestimmt, wohin der erste Kontakt geht: Stick los = Ball stoppen, Stick in eine Richtung = dorthin mitnehmen, Sprint = weit vorlegen.
 */
export function roughness(m, p, d = 0.6) {
  const b = m.b, rx = b.vx - p.vx, rz = b.vz - p.vz, rel = Math.hypot(rx, rz, b.vy * 0.6), run = Math.hypot(p.vx, p.vz), back = rel > 2 ? Math.abs(wrap(Math.atan2(-rx, -rz) - p.ry)) / Math.PI : 0;
  return rel < 2.5 ? 0 : clamp(0.03 + Math.max(0, rel - 7) * 0.034 + Math.max(0, run - 5.5) * 0.012 + Math.max(0, b.y - 0.5) * 0.05 + back * 0.07 + Math.max(0, d - FOOT) * 0.25 + press(m, p) * 0.05, 0, 0.45);
}
/** Was vom Tempo des Balls übrig bleibt, prallt vom Körper ab, statt durch ihn hindurchzugehen. */
function rebound(b, p, r) {
  const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz) || 1, rx = b.vx - p.vx, rz = b.vz - p.vz, n = Math.min(0, (rx * dx + rz * dz) / d) * 2; return [(rx - n * dx / d) * r, (rz - n * dz / d) * r];
}
function receive(m, p, d) {
  const b = m.b, w = intent(p), r = roughness(m, p, d), [rx, rz] = rebound(b, p, r), t = w.sprint ? 0.5 : w.go ? 0.36 : 0.3;
  const [vx, vz] = tapTo(b, p, w, t, LEAD + (w.sprint ? 0.25 : 0)); push(m, b, [vx + rx, vz + rz], 0.02 + r * 0.5);
  p.tap = 0.13 + r * 0.45; p.way = w.go ? Math.atan2(w.x, w.z) : null; return r;
}
/** Hohe Bälle: ein einziger Kontakt mit Brust oder Oberschenkel lässt den Ball vor die Füße fallen, in die Richtung der Eingabe. */
function cushion(m, p, d) {
  const b = m.b, w = intent(p), r = roughness(m, p, d), chest = b.y > 1.05, [rx, rz] = rebound(b, p, r), out = w.go ? 1.3 : 0.7;
  push(m, b, [p.vx * 0.9 + w.x * out + rx, p.vz * 0.9 + w.z * out + rz], 0.04 + r * 0.5); b.vy = chest ? 0.4 : 1.1; b.wx = b.wy = b.wz = 0;
  p.tap = 0.24; p.way = null; if (!p.act) { p.act = chest ? ACT.CHEST : ACT.THIGH; p.actT = 0.36; }
}
/** Ballführung: Wann setzt der Fuß den nächsten Kontakt, und wie gut gelingt er? */
function carry(m, p, d) {
  const b = m.b, w = intent(p), run = Math.hypot(p.vx, p.vz), way = w.go ? Math.atan2(w.x, w.z) : null, turned = way === null || p.way === null ? (way === p.way ? 0 : Math.PI / 2) : Math.abs(wrap(way - p.way));
  const ahead = (b.x - p.x) * w.x + (b.z - p.z) * w.z, side = Math.abs((b.x - p.x) * w.z - (b.z - p.z) * w.x), slip = Math.hypot(b.vx - p.vx, b.vz - p.vz);
  const turn = turned > 0.3; if (p.tap > (turn ? 0.15 : 0)) return;      // ein Haken unterbricht den Rhythmus, doppelte Kontakte gibt es trotzdem nicht
  if (!w.go && run < 0.6 && slip < 0.5 && d < 0.95) { b.vx *= 0.8; b.vz *= 0.8; return; }      // steht mit dem Ball: Sohle drauf
  const reach = turn || !w.go ? 1.05 + run * 0.035 : 0.98;      // für einen Haken streckt sich der Spieler nach dem Ball
  if (d > reach || !(turn || !w.go || ahead < LEAD + 0.08 || side > 0.3)) return;
  const t = w.trick ? 0.2 : w.sprint ? 0.16 + run * 0.045 : w.go ? 0.2 + run * 0.02 : 0.24, quick = turn ? Math.min(t, 0.3) : t, keep = w.trick ? 0 : clamp(run * 0.05 * Math.min(1, turned / Math.PI * 1.3), 0, 0.3);
  const [vx, vz] = tapTo(b, p, w, quick, LEAD), hard = w.trick ? 0 : 0.012 + Math.max(0, run - 5.5) * 0.016 + turned * run * 0.003 + press(m, p) * 0.02;
  push(m, b, [vx * (1 - keep) + b.vx * keep, vz * (1 - keep) + b.vz * keep], hard); p.tap = turn ? 0.09 : quick * 0.45; p.way = way;
}

/** Wer den Ball führt. Entscheidend sind Abstand und Ballbesitz, nie die Reihenfolge der Spieler. */
export function controlBall(m, dt) {
  const b = m.b, prev = b.own; let best = -1, low = 1e9, high = -1, near = 0.62, held = false;
  m.ownT = (m.ownT || 0) + dt;
  for (const k of m.order) {
    const p = m.p[k]; p.tap -= dt;
    if (p.off || p.kcd > 0 || p.stun > 0) continue;
    const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz) || 0.01, rvx = b.vx - p.vx, rvz = b.vz - p.vz, rel = Math.hypot(rvx, rvz);
    if (d > (k === prev ? leash(Math.hypot(p.vx, p.vz)) : NEAR) || b.y > 2 || (k !== prev && rel > HARD)) continue;      // zu hart zum Annehmen: siehe bodyContact()
    if (b.y > 0.62) { if (k === prev) held = true; if (d < near && b.vy < 3 && p.tap <= 0) { near = d; high = k; } continue; }
    if (k === prev) held = true; else if (p.tap > 0 || (d > FOOT && dx * rvx + dz * rvz < 0 && rel > 1.5)) continue;      // der Ball kommt noch näher: erst dann hingehen
    const mine = k === prev ? (m.ownT < 0.35 ? 0.5 : 0.28 * clamp((1.25 - d) / 0.35, 0, 1)) : 0;      // Vorteil des Führenden, solange der Ball nah am Fuß ist: Weit vorgelegt gehört er dem, der zuerst da ist
    const score = d - (dx * Math.sin(p.ry) + dz * Math.cos(p.ry)) / d * 0.18 - mine + (prev >= 0 && k !== prev && shields(m.p[prev], p, b) ? 0.3 : 0);
    if (score < low - 0.015) { low = score; best = k; }
  }
  if (high >= 0) { cushion(m, m.p[high], near); m.touch = high; if (prev < 0) m.emit('touch', high); }
  if (best < 0 && held) best = prev;                           // Ball springt kurz hoch, bleibt aber bei ihm
  m.p.forEach((p, k) => { p.has = k === best ? 1 : 0; }); b.own = best;
  if (best < 0) return;
  const p = m.p[best], d = Math.hypot(b.x - p.x, b.z - p.z);
  if (best !== prev) { m.ownT = 0; receive(m, p, d); if (prev < 0) m.emit('touch', best); } else if (b.y <= 0.62) carry(m, p, d);
  m.touch = best;
  const dx = b.x - p.x, dz = b.z - p.z; if (d < 0.46) { const q = d || 0.01; b.x = p.x + dx / q * 0.46; b.z = p.z + dz / q * 0.46; }      // nicht durch die Beine der eigenen Figur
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
