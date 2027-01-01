// Torwart: Stellungsspiel, Reaktion auf Schüsse, Hechten, Fangen und Abwurf.
// Er weiß nur, was man sieht: Vor dem Schuss kennt er den Ball und seine Lage, nie die Absicht des Schützen. Erst wenn der Ball fliegt, läuft
// seine Reaktionszeit, dann schätzt er aus der bisherigen Flugbahn ab, wo der Ball ankommt, mit Fehlern. Manchmal liest er den Schuss ganz falsch.
// Im Freistoß-Duell kann ein Mensch denselben Torwart mit denselben Reichweiten steuern.
import { L, GW, GH, BR, GRAVITY, GK, clamp, laneClear } from './core.js';
import { flyBall, stopBall, rollSpin, solveRoll } from './ball.js';

export const createKeeper = t => ({ t, x: 0, y: 0, z: 0, vz: 0, act: 0, dz: 1, tm: 0, td: 0.5, py: 0.5, hold: 0, kcd: 0, seen: -1, rt: 0, err: 0, ery: 0, fool: 0, mx: 0, mz: 0, human: -1, last: 0, off: 0, ease: 0 });      // ease: nur im freien Training wählbar

export function resetKeeper(g) {
  Object.assign(g, { x: (g.t ? 1 : -1) * (L - 1), y: 0, z: 0, vz: 0, act: 0, tm: 0, hold: 0, kcd: 0, rt: 0, fool: 0, mx: 0, mz: 0 });
}

/** Wo und wann erreicht der Ball die Ebene x = plane? Nutzt die echte Ballphysik. */
export function predictCrossing(ball, plane, maxT = 1.6, read = 1) {      // read: Anteil des Effets, den der Torwart erkennt
  const b = { ...ball, wy: ball.wy * read }, s = Math.sign(b.vx), dt = 1 / 40;
  for (let t = 0; t < maxT; t += dt) {
    if ((b.x - plane) * s >= 0) return { t, z: b.z, y: b.y };
    flyBall(b, dt);
    if (b.vx * s < 1) return null;
  }
  return null;
}

function dive(g, dz, speed, height, reach = 0.27) {   // reach: Zeit bis zum Ballkontakt = höchster Punkt
  g.mx = g.mz = 0; g.act = GK.DIVE; g.dz = dz < 0 ? -1 : 1; g.vz = g.dz * speed; g.td = g.tm = clamp(reach * 2.1, 0.45, 0.8); g.py = clamp(height, 0.05, 1.25);
}
function jump(g, height) { g.act = GK.JUMP; g.mx = g.mz = g.vz = 0; g.td = g.tm = 0.6; g.py = clamp(height, 0.3, 0.85); }

const PUSH_OFF = 0.06, SKID = 9, LIE = 0.32, RISE = 0.46;       // Abdruck vor dem Flug, Ausrutschen nach der Landung, Liegen und Aufstehen (s)
function airborne(g, dt) {
  const push = Math.min(1, (g.td - g.tm + dt) / PUSH_OFF); g.tm -= dt;
  const k = clamp(1 - g.tm / g.td, 0, 1);
  if (g.act === GK.DIVE) { g.z = clamp(g.z + g.vz * push * dt, -GW - 0.5, GW + 0.5); g.vz *= Math.exp(-0.9 * dt); }
  g.y = g.py * Math.sin(Math.PI * Math.min(1, k * 1.05));
  if (g.tm <= 0) { g.act = g.act === GK.DIVE ? GK.DOWN : GK.IDLE; g.tm = LIE; g.y = 0; }
}
/** Nach der Landung noch ein Stück über den Rasen rutschen. */
function skid(g, dt) { g.z = clamp(g.z + g.vz * dt, -GW - 0.5, GW + 0.5); g.vz *= Math.exp(-SKID * dt); }
/** Kleine Schritte: beschleunigen und bremsen wie ein Mensch, keine Richtungswechsel aus dem Nichts. */
function walk(g, tx, tz, top, dt) {
  const dx = tx - g.x, dz = tz - g.z, d = Math.hypot(dx, dz), v = d < 0.05 ? 0 : Math.min(top, d * 7), ax = (d ? dx / d * v : 0) - g.mx, az = (d ? dz / d * v : 0) - g.mz, a = Math.hypot(ax, az), k = a ? Math.min(1, STEP_ACC * dt / a) : 0;
  g.mx += ax * k; g.mz += az * k; g.x += g.mx * dt; g.z += g.mz * dt; g.y = 0; const speed = Math.hypot(g.mx, g.mz); if (Math.abs(g.mz) > 0.2) g.dz = g.mz < 0 ? -1 : 1; g.act = speed > 0.25 ? GK.STEP : GK.IDLE;
}
const STEP_ACC = 26;

function throwOut(m, g) {
  const b = m.b, sx = g.t ? 1 : -1, mates = m.p.filter(p => p.team === g.t && !p.off);
  const open = q => laneClear(m.p, g, q, g.t, 1.6);
  const to = mates.find(q => q.i.rq && !q.bot) || mates.filter(open).sort((a, c) => Math.abs(c.z) - Math.abs(a.z))[0];
  if (to) {
    const d = Math.hypot(to.x - g.x, to.z - g.z) || 1, { v, t: T } = solveRoll(d, 7, 21);
    b.vx = (to.x + to.vx * T * 0.6 - b.x) / d * v; b.vz = (to.z + to.vz * T * 0.6 - b.z) / d * v; b.vy = 0.5;
  } else { b.vx = -sx * 15; b.vz = (m.rng() - 0.5) * 12; b.vy = GRAVITY * 0.55; }
  b.y = 1; rollSpin(b); g.kcd = 0.9; g.act = GK.IDLE; m.touch = -1; m.kicks++; m.emit('pass', -1);
}

export function stepKeeper(m, g, dt) {
  if (g.off) return;
  const b = m.b, sx = g.t ? 1 : -1, line = sx * L;
  g.kcd -= dt;
  if (m.duel?.st === 'result' && g.act <= GK.STEP) g.act = m.duel.goal ? GK.SAD : GK.CELEBRATE; if (g.act === GK.SAD || g.act === GK.CELEBRATE) return;      // Reaktion im Duell
  if (g.hold > 0) {
    g.hold -= dt; g.y = Math.max(0, g.y - 3 * dt); g.mx = g.mz = 0; if (g.act === GK.CLUTCH) skid(g, dt);
    if ((g.act === GK.CLUTCH || g.act === GK.GETUP) && (g.tm -= dt) <= 0) { g.act = g.act === GK.CLUTCH ? GK.GETUP : GK.HOLD; g.tm = RISE; }      // im Liegen gefangen: erst sichern, dann mit dem Ball aufstehen
    const up = g.act === GK.HOLD ? 1 : g.act === GK.GETUP ? 1 - g.tm / RISE : 0, to = [g.x - sx * (0.3 + 0.12 * up), 0.34 + 0.76 * up + g.y, g.z + g.dz * 0.55 * (1 - up)], ex = to[0] - b.x, ey = to[1] - b.y, ez = to[2] - b.z, e = Math.hypot(ex, ey, ez), k = e ? Math.min(1, 7 * dt / e) : 1;
    b.x += ex * k; b.y += ey * k; b.z += ez * k; stopBall(b);      // der Ball wandert zügig in die Arme, statt dorthin zu springen
    if (g.hold <= 0) throwOut(m, g);
    return;
  }
  if (g.act === GK.DIVE || g.act === GK.JUMP) return airborne(g, dt);
  if (g.act === GK.DOWN || g.act === GK.GETUP) {
    skid(g, dt); g.tm -= dt; if (g.tm <= 0) { g.act = g.act === GK.DOWN ? GK.GETUP : GK.IDLE; g.tm = RISE; }
    return;
  }
  if (g.act === GK.BLOCK) { walk(g, g.x, g.z, 0, dt); g.act = (g.tm -= dt) > 0 ? GK.BLOCK : GK.IDLE; return; }
  if (g.human >= 0) return humanKeeper(m, g, dt);

  // --- Schuss erkennen ---
  let threat = null;
  if (b.own < 0 && b.vx * sx > 5) {
    const atLine = predictCrossing(b, line, 1.6, 0.45);        // Kurve wird unterschätzt; der Fehler schrumpft, je näher der Ball kommt
    if (atLine && Math.abs(atLine.z) < GW + 0.7 && atLine.y < GH + 0.5) threat = predictCrossing(b, g.x, 1.6, 0.45) || atLine;
  }
  if (threat && g.seen !== m.kicks) perceive(m, g, threat);
  if (threat) {
    g.rt -= dt; if (g.rt > 0) return walk(g, g.x, g.z, 0, dt);      // noch nichts erkannt: stehen bleiben, Gewicht auf beide Füße
    const sure = clamp(threat.t / 0.55, 0.7, 1);              // je näher der Ball, desto genauer die Einschätzung
    const goal = clamp(threat.z + g.err * sure, -GW, GW), need = Math.abs(goal - g.z), y = Math.max(0, threat.y + g.ery * sure), way = Math.sign(goal - g.z) || 1;
    if (g.fool > 0 && need > 0.5) {                           // Schuss falsch gelesen: auf dem falschen Fuß, bis er es merkt
      g.fool -= dt; if (threat.t < 0.26 && need > 1.2) return dive(g, -way, 3.4, y - 0.4, threat.t);
      return walk(g, g.x, g.z - way, 2.6, dt);
    }
    if (need > 0.75 && threat.t < 0.13 + (need - 0.6) / 5.5) return dive(g, goal - g.z, clamp((need - 0.55) / Math.max(0.08, threat.t - PUSH_OFF / 2), 3, 6.8), y - 0.4, threat.t);
    if (need <= 0.9 && y > 1.75 && threat.t < 0.32) return jump(g, y - 1.45);
    return walk(g, g.x, goal, 5, dt);
  }
  // --- Stellungsspiel auf der Linie Tormitte → Ball ---
  const bx = b.x - line, d = Math.hypot(bx, b.z) || 1, carrier = b.own >= 0 ? m.p[b.own] : null, foe = carrier && carrier.team !== g.t;
  const time = q => Math.hypot(q.x - b.x, q.z - b.z);
  const rival = Math.min(...m.p.filter(p => p.team !== g.t && !p.off).map(time), 99);
  const inBox = Math.abs(bx) < 8.5 && Math.abs(b.z) < 8.5;
  if (inBox && !carrier && b.y < 1.5 && Math.hypot(b.vx, b.vz) < 9 && time(g) < rival * 0.9) return walk(g, b.x, b.z, 6.4, dt);      // herauslaufen
  if (foe && inBox && b.y < 1 && time(g) < 2.6 && time(carrier) > 0.85) return walk(g, b.x, b.z, 6.4, dt);      // zu weit vorgelegt: zupacken, bevor der Angreifer wieder am Ball ist
  const alone = foe && d < 9 && laneClear(m.p, b, { x: line, z: 0 }, carrier.team, 1.2);
  const out = alone ? clamp(d * 0.42, 1, 3.4) : clamp(d * 0.17, 0.9, 2.2);      // je weiter der Ball, desto weiter vor dem Tor: verkürzt den Winkel, nah bleibt er auf der Linie
  walk(g, line + bx / d * out, clamp(b.z / d * out * 1.15, -GW + 0.4, GW - 0.4), alone ? 5.4 : foe && d < 16 ? 3.6 : 4.6, dt);      // droht ein Schuss: kleine Schritte, damit er jederzeit abspringen kann
}

const REACT = 0.185, QUICKEST = 0.1;                          // mittlere und kürzeste Reaktionszeit eines Menschen auf einen Schuss (s)
/** Ein neuer Schuss ist in der Luft: Wie schnell und wie gut erkennt ihn der Torwart? Würfelt einmal je Schuss. */
function perceive(m, g, threat) {
  const b = m.b, r = m.rng, v = Math.hypot(b.vx, b.vz), way = Math.sign(threat.z - g.z), hidden = m.p.some((q, j) => !q.off && j !== m.touch && inWay(b, g, q)) || (m.duel || m.drill)?.wall.some(([x, z]) => inWay(b, g, { x, z })), late = way * g.mz < 0 ? Math.min(1, Math.abs(g.mz) / 3.5) : 0, near = m.duel ? 0 : clamp((11 - Math.hypot(b.x - g.x, b.z - g.z)) / 4, 0, 1);      // near: aus der Nähe bleibt keine Zeit, er springt auf den ersten Eindruck hin ab. Das ist schneller, geht aber öfter daneben
  g.seen = m.kicks; g.rt = clamp(REACT - near * 0.035 + r.gauss() * 0.045 + (hidden ? 0.06 : 0) + late * 0.07 + (m.duel ? 0.135 : 0) + g.ease, QUICKEST, 0.5);      // Sicht verdeckt oder gerade in die andere Richtung unterwegs: später
  g.err = r.gauss() * (0.08 + v * 0.013 + Math.abs(b.wy) * 0.0025); g.ery = r.gauss() * (0.08 + v * 0.005);      // harte und angeschnittene Schüsse sind schwerer einzuschätzen als schwache
  g.fool = r() < clamp(0.02 + (v - 12) * 0.006 + (hidden ? 0.04 : 0) + late * 0.05 + near * 0.08, 0.02, 0.22) ? 0.14 + r() * 0.1 : 0;
}
/** Steht q zwischen Ball und Torwart? */
const inWay = (b, g, q) => { const x = g.x - b.x, z = g.z - b.z, l = x * x + z * z || 1, f = ((q.x - b.x) * x + (q.z - b.z) * z) / l; return f > 0.05 && f < 0.95 && Math.hypot(b.x + x * f - q.x, b.z + z * f - q.z) < 0.45; };

function humanKeeper(m, g, dt) {
  const i = m.p[g.human].i, presses = i.sh + i.p + i.t + i.k + i.hp, sx = g.t ? 1 : -1;
  g.mx = 0; g.vz += clamp(i.z * 4.8 - g.vz, -30 * dt, 30 * dt);
  g.z = clamp(g.z + g.vz * dt, -GW + 0.2, GW - 0.2); g.x = sx * (L - 0.6);
  g.act = Math.abs(g.vz) > 0.4 ? GK.STEP : GK.IDLE; g.y = 0;
  if (presses > g.last) {
    g.last = presses;
    const up = -i.x * sx;                                    // nach vorne drücken = hoch hechten, zurück = flach
    if (Math.abs(i.z) > 0.25) dive(g, i.z, 7, up > 0.3 ? 1.2 : up < -0.3 ? 0.08 : 0.6); else jump(g, 0.75);
  }
}

const REFLEX = 0.34;
/** Ballkontakt mit dem Torwartkörper (Kapsel, beim Hechten mit gestreckten Armen). */
export function keeperContact(m, g) {
  if (g.off || g.hold > 0 || g.kcd > 0) return false;
  const b = m.b, sx = g.t ? 1 : -1;
  if (Math.abs(b.x - g.x) > 1.2) return false;
  let y0, y1, z0, z1, r = 0.34;
  if (g.act === GK.DIVE || g.act === GK.DOWN) { y0 = y1 = g.y + 0.38; z0 = g.z - g.dz * 0.5; z1 = g.z + g.dz * 0.9; r = 0.28; }
  else { y0 = 0.2; y1 = (g.act === GK.JUMP ? 2.1 : 1.8) + g.y; z0 = z1 = g.z; if (g.act === GK.GETUP) y1 = 1; else if (g.human < 0 && g.rt <= 0) { z0 -= REFLEX; z1 += REFLEX; } }      // nach der Reaktionszeit: Arme und Beine zur Seite
  const cz = clamp(b.z, Math.min(z0, z1), Math.max(z0, z1)), cy = clamp(b.y, y0, y1);
  if (Math.hypot(b.x - g.x, b.y - cy, b.z - cz) > r + BR) return false;
  const v = Math.hypot(b.vx, b.vy, b.vz), standing = g.act !== GK.DIVE && g.act !== GK.DOWN;
  if (b.own >= 0) { m.p[b.own].kcd = 0.6; m.p[b.own].has = 0; b.own = -1; }
  m.touch = -1; m.kicks++; g.seen = m.kicks;
  if (Math.abs(b.x) > L - 9 && m.rng() < clamp((standing ? 1.75 : 1.25) - v / 24, 0, 1) * (v > 11 && m.shot ? clamp((m.time - m.shot.t) / 0.45, 0.1, 1) : 1)) {      // aus kurzer Distanz bleibt nur ein Reflex, kein sicherer Griff
    g.hold = standing ? 1.15 : 1.15 + 0.5 + RISE; g.py = b.y; if (standing) g.act = GK.HOLD; else { g.act = GK.CLUTCH; g.tm = 0.5; } m.emit('catch', -1);
  } else {                                                   // abwehren: möglichst zur Seite
    const side = Math.sign(b.z - g.z) || (m.rng() < 0.5 ? -1 : 1), y = b.y;
    b.vx = -sx * (2 + v * 0.16); b.vz = side * (3.5 + v * 0.22); b.vy = 1.5 + m.rng() * 3; b.wx = b.wy = b.wz = 0;
    b.x = g.x - sx * (r + BR + 0.05); g.kcd = 0.4; if (standing && g.act !== GK.JUMP) { g.act = GK.BLOCK; g.tm = 0.36; g.dz = side; g.py = clamp(y, 0, 2); } m.emit('save', -1);
  }
  return true;
}
