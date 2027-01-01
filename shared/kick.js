// Schießen, Passen, Ballkontrolle und Zweikämpfe.
import { L, W, GW, BR, ACT, clamp, wrap, laneClear, attackDir } from './core.js';
import { bounceOff, rollSpin, tapSpin, solveShot, solveRoll, solveTap, solveLob, rollTime, flyBall } from './ball.js';
import { FAST, JOG, CARRY, CLOSE, TRICKS, trickTime, dodging } from './player.js';

export const REACH = 1.55, REACH_SET = 2.3, REACH_Y = 2.15;

export function canKick(m, p) {
  const b = m.b, reach = m.ph === 'play' ? REACH : REACH_SET;
  return p.kcd <= 0 && p.stun <= 0 && !p.off && b.y < REACH_Y && Math.hypot(b.x - p.x, b.z - p.z) < reach && !m.g.some(g => g.hold > 0);
}

function release(m, p, vx, vy, vz, kind, spin = null) {
  Object.assign(m.b, { vx, vy, vz, own: -1 }); if (spin) Object.assign(m.b, spin); else rollSpin(m.b);
  p.kcd = 0.32; p.has = 0; p.want = null;
  p.act = m.b.y > 1.35 ? ACT.HEADER : kind === 'pass' ? ACT.PASS : kind === 'lob' ? ACT.CHIP : ACT.SHOOT; p.actT = 0.34;
  m.touch = m.p.indexOf(p); m.kicks++;
  m.emit(kind === 'lob' ? 'pass' : kind, m.touch, kind === 'lob' ? 1 : 0);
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

/** Streuung eines Passes (Bogenmaß): Im Lauf und in Blickrichtung genau, aus vollem Sprint oder über die Schulter etwas weniger. Viel Kraft und ein Ball, der weit vom Fuß liegt, kosten ebenfalls Genauigkeit. */
export const passSpread = (run, twist, pw = 0, off = 0) => 0.016 + Math.max(0, run - 6.3) * 0.006 + Math.max(0, twist - 1.2) * 0.014 + Math.max(0, pw - 0.7) * 0.07 + off * 0.05;

// Die Passstärke (0 bis 1) heißt: Für welche Entfernung ist der Ball gedacht? Auf dem kleinen Straßenplatz sind die Wege kürzer.
const NEAREST = { pass: 3, lob: 5 };
export const passReach = pw => NEAREST.pass + L * 1.05 * pw, lobReach = pw => NEAREST.lob + L * 0.95 * pw;
/** Umgekehrt: Welche Stärke passt zu dieser Entfernung? Zeigt die Markierung im Kraftbalken. */
export const powerFor = (d, high) => clamp(high ? (d - NEAREST.lob) / (L * 0.95) : (d - NEAREST.pass) / (L * 1.05), 0, 1);
/** Starttempo eines flachen Passes: kommt nach passReach(pw) Metern noch gut spielbar an. Zu fest für einen nahen Mitspieler heißt: schwer anzunehmen. */
export const passSpeed = pw => { const d = passReach(pw); return solveRoll(d, clamp(3.2 + d * 0.18, 3.5, 8.2)).v; };

/** Stärke eines Menschen ist immer seine eigene Haltezeit. Nur Bots und angeforderte Pässe (target) wählen sie passend zur Entfernung: -1. Ohne Angabe gilt eine mittlere, sonst wäre Weglassen ein Vorteil. */
const strength = (p, i, target) => p.bot || target ? -1 : i.pp >= 0 ? i.pp : 0.35;
const heading = (p, i) => i.m ? Math.atan2(i.tx - p.x, i.tz - p.z) : Math.hypot(i.x, i.z) > 0.3 ? Math.atan2(i.x, i.z) : p.ry;
const mateFor = (m, p, angle) => findReceiver(m, p, angle) || (m.p.some(o => o.i.rq && !o.bot && o !== p && o.team === p.team) ? findReceiver(m, p, angle, 4) : null);
/** In den Lauf: Wohin kommt der Mitspieler, bis der Ball da ist? time(d): Laufzeit des Balls für d Meter. */
function lead(b, q, time) {
  let aim = q, d = 0; for (let n = 0; n < 3; n++) { d = Math.hypot(aim.x - b.x, aim.z - b.z); const t = Math.min(time(d), 2.6) * 0.85; aim = { x: clamp(q.x + q.vx * t, -L + 1, L - 1), z: clamp(q.z + q.vz * t, -W + 1, W - 1) }; }
  return { aim, d: Math.hypot(aim.x - b.x, aim.z - b.z), yaw: Math.atan2(aim.x - b.x, aim.z - b.z) };
}
/** Wie sauber trifft der Spieler den Ball? Streuung aus Lauftempo, Drehung, Kraft und Lage des Balls. */
function strikeError(m, p, yaw, pw) { const b = m.b; return passSpread(Math.hypot(p.vx, p.vz), Math.abs(wrap(yaw - p.ry)), pw, Math.max(0, Math.hypot(b.x - p.x, b.z - p.z) - 0.9)); }

/** Flacher Pass. i.pp: Stärke 0 bis 1 aus der Haltezeit. Die Richtung hilft zum Mitspieler, die Stärke bestimmt allein der Spieler. */
export function pass(m, p, i, target = null) {
  const b = m.b, r = m.rng, angle = heading(p, i), q = target || mateFor(m, p, angle), pw = strength(p, i, target), auto = pw < 0;
  if (!q) { const v = auto ? 14 : passSpeed(pw), a = angle + (auto ? 0 : r.gauss() * strikeError(m, p, angle, pw)); release(m, p, Math.sin(a) * v, auto ? 0.4 : 0, Math.cos(a) * v, 'pass'); return; }
  const roll = d => solveRoll(d, clamp(5.5 + d * 0.12, 6, 8.5)), fixed = auto ? 0 : passSpeed(pw), to = lead(b, q, d => auto ? roll(d).t : rollTime(fixed, d));
  if (auto && to.d > 7 && !laneClear(m.p, b, to.aim, p.team, 0.9)) return lob(m, p, i, q, true);      // Passweg zu: über den Gegner heben
  const a = to.yaw + r.gauss() * strikeError(m, p, angle, Math.max(0, pw)), v = (auto ? roll(to.d).v : fixed) * (auto || Math.abs(wrap(to.yaw - p.ry)) < 1.9 ? 1 : 0.82);      // mit der Hacke fehlt Kraft
  release(m, p, Math.sin(a) * v, 0, Math.cos(a) * v, 'pass');
}

const CHIN = 0.95;                                           // in dieser Höhe kommt ein hoher Pass beim Empfänger an: Brust, kurz danach Oberschenkel
/** Hoher Pass: Kurze steigen steil, weite flacher. Die Stärke bestimmt die Weite, bis 4 m daneben (ein Fünftel der Kraft) gleicht die Hilfe zum Mitspieler aus, die Flugbahn rechnet solveLob() mit der echten Ballphysik. */
export function lob(m, p, i, target = null, fit = false) {
  const b = m.b, r = m.rng, angle = heading(p, i), q = target || mateFor(m, p, angle), hit = strike(0, -14), plan = d => solveLob(b.y, d, CHIN, 1.2 - 0.6 * powerFor(d, true), hit);
  const to = q ? lead(b, q, d => 0.9 + d * 0.035) : { yaw: angle, d: 14 }, power = fit ? -1 : strength(p, i, target), auto = power < 0, want = lobReach(Math.max(0, power)), d = auto ? clamp(to.d, 5, lobReach(1)) : q ? want + clamp(to.d - want, -L * 0.18, L * 0.18) : want, pw = powerFor(d, true), k = plan(d);
  const e = strikeError(m, p, angle, pw) * 0.9, yaw = to.yaw + r.gauss() * e, f = (1 + r.gauss() * e * 0.9) * (Math.abs(wrap(to.yaw - p.ry)) < 1.9 ? 1 : 0.85), s = Math.sin(yaw), c = Math.cos(yaw);
  release(m, p, s * k.v * f, k.vy * f, c * k.v * f, 'lob', hit(s, c));
}

/** Wo kommt ein hoher Ball herunter? Liefert Ort, Zeit und ob er überhaupt hoch ist. Nutzen Torwart und die Anzeige im Browser. */
export function landing(ball, y = CHIN, max = 3) {
  const q = { ...ball }; let t = 0, top = q.y; if (q.y <= BR + 0.05 && q.vy <= 0.5) return null;
  while (t < max && !(q.vy < 0 && q.y <= y)) { flyBall(q, 1 / 30); t += 1 / 30; top = Math.max(top, q.y); }
  return { x: q.x, z: q.z, t, top };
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
    if (p.stun <= 0 && p.kcd <= 0 && b.y < NECK && Math.hypot(b.vx - p.vx, b.vz - p.vz) <= HARD) return;
    if (b.y > NECK && Math.hypot(b.vx - p.vx, b.vy, b.vz - p.vz) < 2) return;      // liegt fast auf dem Kopf: fällt herunter auf die Brust, statt dort für immer liegen zu bleiben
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
  const trick = p.trk > 0 && p.tt !== 3, close = !trick && p.i.c, x = trick ? p.tdx : p.i.x, z = trick ? p.tdz : p.i.z, move = Math.hypot(x, z), go = move > 0.15, top = go ? (trick ? Math.max(p.tv, 4) : close ? Math.min(CLOSE, JOG * CARRY * move) : (p.i.s && !p.tired ? FAST : JOG) * CARRY * Math.min(1, move)) : 0;
  return { trick, go, top, close, x: go ? x / move : Math.sin(p.ry), z: go ? z / move : Math.cos(p.ry), sprint: go && !trick && !close && p.i.s && !p.tired };
}
/** Stoß, nach dem der Ball in t Sekunden wieder vor dem Fuß liegt, side: so weit links (+) oder rechts (-) der Laufrichtung. Rechnet mit, wie schnell die Figur bis dahin läuft. */
function tapTo(b, p, w, t, lead, side = 0) {
  const dx = w.x * w.top - p.vx, dz = w.z * w.top - p.vz, d = Math.hypot(dx, dz), k = d ? Math.min(1, 20 * t / d) : 0, f = k * (d > 20 * t ? 0.5 : 1 - d / (40 * t));      // mittleres Tempo bis zum nächsten Kontakt
  const sx = p.x + (p.vx + dx * f) * t + w.x * lead + w.z * side - b.x, sz = p.z + (p.vz + dz * f) * t + w.z * lead - w.x * side - b.z, s = Math.hypot(sx, sz), v = s > 0.02 ? Math.min(solveTap(s, t), 14) : 0;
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
  const [vx, vz] = tapTo(b, p, w, t, (w.close ? NIP : LEAD) + (w.sprint ? 0.25 : 0)); step(p, w); push(m, b, [vx + rx, vz + rz], 0.02 + r * 0.5);
  p.tap = 0.13 + r * 0.45; p.way = w.go ? Math.atan2(w.x, w.z) : null; return r;
}
const THIGH = 0.62, CHEST = 1.05, NECK = 1.6, TORSO = 0.45;               // ab dieser Ballhöhe nimmt der Oberschenkel, ab dieser die Brust an, darüber geht der Ball an den Kopf oder vorbei. TORSO: so nah muss er sein, damit er den Körper wirklich berührt
/**
 * Hohe Bälle: Ein einziger Kontakt mit Brust oder Oberschenkel lässt den Ball vor die Füße fallen, in die Richtung der Eingabe. Welcher Körperteil, entscheidet allein die Höhe beim Kontakt.
 * Kommt der Ball von hinten, prallt er vom Rücken ab.
 */
function cushion(m, p, d) {
  const b = m.b, w = intent(p), chest = b.y > CHEST, behind = Math.abs(wrap(Math.atan2(b.x - p.x, b.z - p.z) - p.ry)) > 2.1, r = behind ? 0.4 : roughness(m, p, d) * 0.65, [rx, rz] = rebound(b, p, r), out = behind ? 0 : w.go ? (w.sprint ? 1.6 : 1.2) * clamp(1.1 - Math.hypot(p.vx, p.vz) / 7, 0.1, 1) : 0.3;
  push(m, b, [p.vx * 0.9 + w.x * out + rx, p.vz * 0.9 + w.z * out + rz], 0.04 + r * 0.5); b.vy = behind ? 0 : chest ? 0.4 : 1.1; b.wx = b.wy = b.wz = 0; p.taps++;
  p.tap = 0.24; p.soft = 0.7; p.way = null; if (!p.act && !behind) { p.act = chest ? ACT.CHEST : ACT.THIGH; p.actT = 0.36; m.emit('trap', m.p.indexOf(p), chest ? 2 : 1); }
}
/** Wer ohne Eingabe auf einen hohen Ball wartet, dreht sich zu ihm: Annehmen kann man ihn nur von vorn. */
function turnTo(m, p, dt) {
  const b = m.b; if (b.own >= 0 || b.y < 0.7 || p.act || p.trk > 0 || p.tk > 0 || Math.hypot(p.i.x, p.i.z) > 0.1) return;
  const dx = b.x - p.x, dz = b.z - p.z; if (Math.hypot(dx, dz) < 9 && dx * b.vx + dz * b.vz < 0) p.ry = wrap(p.ry + clamp(wrap(Math.atan2(dx, dz) - p.ry), -9 * dt, 9 * dt));
}

const NIP = 0.46;                                            // enge Ballführung: so dicht liegt der Ball vor dem Fuß
/** Nächster Fuß: abwechselnd links und rechts, beim Abbiegen der äußere. Liefert, wie weit der Ball neben die Laufrichtung gelegt wird. */
function step(p, w, turned = 0) { p.taps++; p.foot = Math.abs(turned) > 0.3 ? -Math.sign(turned) : -p.foot; return p.foot * (w.close ? 0.13 : w.sprint ? 0.12 : 0.09); }
/** Ballführung: Wann setzt der Fuß den nächsten Kontakt, und wie gut gelingt er? Eng: kurze, schnelle Kontakte. Sprint: weite Stöße in den Lauf. */
function carry(m, p, d) {
  const b = m.b, w = intent(p), run = Math.hypot(p.vx, p.vz), way = w.go ? Math.atan2(w.x, w.z) : null, delta = way === null || p.way === null ? 0 : wrap(way - p.way), turned = way === null || p.way === null ? (way === p.way ? 0 : Math.PI / 2) : Math.abs(delta);
  const ahead = (b.x - p.x) * w.x + (b.z - p.z) * w.z, side = Math.abs((b.x - p.x) * w.z - (b.z - p.z) * w.x), slip = Math.hypot(b.vx - p.vx, b.vz - p.vz), near = w.close ? NIP : LEAD;
  const turn = turned > 0.3; if (p.tap > (turn ? 0.15 : 0)) return;      // ein Haken unterbricht den Rhythmus, doppelte Kontakte gibt es trotzdem nicht
  if (!w.go && run < 0.6 && slip < 0.5 && d < 0.95) { b.vx *= 0.8; b.vz *= 0.8; return; }      // steht mit dem Ball: Sohle drauf
  const reach = turn || !w.go ? 1.05 + run * 0.035 : 0.98;      // für einen Haken streckt sich der Spieler nach dem Ball
  if (d > reach || !(turn || !w.go || ahead < near + 0.08 || side > 0.34)) return;
  const t = w.sprint ? 0.2 + run * 0.048 : w.close ? 0.17 + run * 0.015 : w.go ? 0.2 + run * 0.02 : 0.24, quick = turn ? Math.min(t, 0.3) : t, calm = w.close ? 0.4 : 1, keep = clamp(run * 0.05 * Math.min(1, turned / Math.PI * 1.3), 0, 0.3) * calm;
  const [vx, vz] = tapTo(b, p, w, quick, near, step(p, w, delta)), hard = (0.012 + Math.max(0, run - 5.5) * 0.016 + turned * run * 0.003 + press(m, p) * 0.02) * calm;
  push(m, b, [vx * (1 - keep) + b.vx * keep, vz * (1 - keep) + b.vz * keep], hard); p.tap = turn ? 0.09 : quick * 0.45; p.way = way;
}

/** Risiko, dass der entscheidende Kontakt einer Technik misslingt: Tempo, Gegnerdruck, Lage des Balls und Müdigkeit. */
export const trickRisk = (m, p, d) => clamp(TRICKS[p.tt].risk + Math.max(0, p.tv - 5.5) * 0.045 + press(m, p) * 0.06 + Math.max(0, d - 1) * 0.3 + (p.tired ? 0.08 : 0) - (p.i.c ? 0.03 : 0), 0.01, 0.5);
/** Ballkontakte während einer Technik. Jede hat ihren eigenen Ablauf (hits in TRICKS), dazwischen rollt der Ball frei. */
function trickTouch(m, p, d) {
  const b = m.b, h = TRICKS[p.tt].hits[p.tc]; if (!h || trickTime(p) < h.at || d > 1.25 + p.tv * 0.04) return; p.tc++;
  const w = intent(p), old = h.fake ? { x: Math.sin(p.th), z: Math.cos(p.th) } : w, way = { x: old.x, z: old.z, top: h.drag ? 0 : h.fake ? p.tv * 0.92 : w.top };
  let [vx, vz] = tapTo(b, p, way, h.t, h.lead, h.fake ? -p.ts * h.fake : h.drag ? p.ts * 0.3 : 0); p.taps++; p.foot = h.fake ? -p.ts : p.ts; p.tap = 0.12; p.way = Math.atan2(w.x, w.z);
  if (h.key && m.rng() < trickRisk(m, p, d)) { const a = (0.5 + m.rng() * 0.5) * (m.rng() < 0.5 ? -1 : 1) * (p.team ? -1 : 1), s = Math.sin(a), c = Math.cos(a), f = 1.35; [vx, vz] = [(vx * c + vz * s) * f, (vz * c - vx * s) * f]; p.tc = 9; p.tap = 0.3; m.emit('slip', m.p.indexOf(p)); }      // verstolpert: Der Ball springt weg
  push(m, b, [vx, vz], 0.01);
}

/** Wer den Ball führt. Entscheidend sind Abstand und Ballbesitz, nie die Reihenfolge der Spieler. */
export function controlBall(m, dt) {
  const b = m.b, prev = b.own; let best = -1, low = 1e9, high = -1, near = 0.62, held = false;
  m.ownT = (m.ownT || 0) + dt;
  for (const k of m.order) {
    const p = m.p[k]; p.tap -= dt;
    if (p.off || p.stun > 0) continue; turnTo(m, p, dt); if (p.kcd > 0) continue;
    const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz) || 0.01, rvx = b.vx - p.vx, rvz = b.vz - p.vz, rel = Math.hypot(rvx, rvz);
    if (d > (k === prev ? leash(Math.hypot(p.vx, p.vz)) : NEAR) || b.y > 2 || (k !== prev && rel > HARD)) continue;      // zu hart zum Annehmen: siehe bodyContact()
    if (b.y > THIGH) { if (k === prev) held = true; if (d < TORSO && b.y < NECK && b.vy < 3 && p.tap <= 0 && p.soft <= 0) { near = d; high = k; } continue; }
    if (k === prev) held = true; else if (p.tap > 0 || (d > FOOT && dx * rvx + dz * rvz < 0 && rel > 1.5)) continue;      // der Ball kommt noch näher: erst dann hingehen
    const mine = k === prev ? (m.ownT < 0.35 ? 0.5 : (p.i.c ? 0.4 : 0.28) * clamp((1.25 - d) / 0.35, 0, 1)) : 0;      // Vorteil des Führenden, solange der Ball nah am Fuß ist: Weit vorgelegt gehört er dem, der zuerst da ist
    const score = d - (dx * Math.sin(p.ry) + dz * Math.cos(p.ry)) / d * 0.18 - mine + (prev >= 0 && k !== prev && shields(m.p[prev], p, b) ? 0.3 : 0);
    if (score < low - 0.015) { low = score; best = k; }
  }
  if (high >= 0) { cushion(m, m.p[high], near); m.touch = high; if (prev < 0) m.emit('touch', high); }
  if (best < 0 && held) best = prev;                           // Ball springt kurz hoch, bleibt aber bei ihm
  m.p.forEach((p, k) => { p.has = k === best ? 1 : 0; }); b.own = best;
  if (best < 0) return;
  const p = m.p[best], d = Math.hypot(b.x - p.x, b.z - p.z);
  if (best !== prev) { m.ownT = 0; receive(m, p, d); if (prev < 0) m.emit('touch', best); } else if (b.y <= THIGH) { if (p.trk > 0 && p.tt !== 3) trickTouch(m, p, d); else carry(m, p, d); }
  m.touch = best;
  const dx = b.x - p.x, dz = b.z - p.z; const body = p.trk > 0 && p.tt > 3 ? 0.3 : 0.4; if (d < body) { const q = d || 0.01; b.x = p.x + dx / q * body; b.z = p.z + dz / q * body; }      // nicht durch die Beine der eigenen Figur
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
  const rival = m.p.filter(q => q.team !== p.team && !q.off && q.stun <= 0 && !dodging(q)).sort((a, c) => at(a) - at(c))[0];
  const dodged = b.own >= 0 && dodging(m.p[b.own]);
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
