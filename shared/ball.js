// Ballphysik: Flug mit Luftwiderstand und Magnus-Effekt, Aufprall mit Reibung und Drall, Rutschen und Rollen, Banden, Torrahmen, Netz.
// Drehung (wx, wy, wz) in rad/s, rechtshändig. Rollt der Ball nach +x, ist wz negativ. wy dreht um die Hochachse (Effet).
import { L, W, GW, GH, GD, BR, POST, GRAVITY, TICK } from './core.js';

const R = 0.11;                      // echter Ballradius für die Drehung; BR ist nur der größer dargestellte Ball
const AIR = 0.053;                   // Luftdichte · Querschnitt / (2 · Masse) = 1,2 · 0,038 / 0,86
const HOLLOW = 0.4;                  // Hohlkugel: Anteil der Rutschgeschwindigkeit, der bis zum Rollen verloren geht
const GRASS = 0.45;                  // Reibwert Ball auf Rasen
const ROLL = 1.2, ROLL_V = 0.12;     // Rollwiderstand: fester Anteil (m/s²) und Anteil je m/s

export const createBall = () => ({ x: 0, y: BR, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, own: -1 });
export const stopBall = b => Object.assign(b, { vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, own: -1 });
export function placeBall(b, x, z) { stopBall(b); b.x = x; b.y = BR; b.z = z; }
const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z);      // in der Ballberechnung deutlich schneller als Math.hypot
export const ballSpeed = b => len(b.vx, b.vy, b.vz);
/** Drehung passend zum Rollen, damit ein flacher Pass nicht erst rutscht. */
export function rollSpin(b) { b.wx = b.vz / R; b.wz = -b.vx / R; b.wy = 0; }

/** Luftwiderstandsbeiwert: Ab etwa 13 m/s wird die Strömung turbulent und der Widerstand fällt deutlich (wie beim echten Fußball). */
export const dragCoefficient = v => 0.2 + 0.27 / (1 + Math.exp((v - 13) / 2));

/** Beschleunigung in der Luft: Schwerkraft + Luftwiderstand (∝ v²) + Magnus-Kraft (ω × v, begrenzt). */
function accel(b, vx, vy, vz, out) {
  const v = len(vx, vy, vz), w = len(b.wx, b.wy, b.wz), k = -AIR * dragCoefficient(v) * v;
  const s = w * R / (v || 1), m = AIR * R * (s > 0.35 ? 0.35 / s : 1);
  out[0] = k * vx + m * (b.wy * vz - b.wz * vy); out[1] = k * vy + m * (b.wz * vx - b.wx * vz) - GRAVITY; out[2] = k * vz + m * (b.wx * vy - b.wy * vx);
}
const a = [0, 0, 0];
/** Ein Schritt durch die Luft (Mittelpunktverfahren: genau auch bei gröberen Schritten). */
export function glide(b, dt) {
  accel(b, b.vx, b.vy, b.vz, a);
  const mx = b.vx + a[0] * dt / 2, my = b.vy + a[1] * dt / 2, mz = b.vz + a[2] * dt / 2;
  accel(b, mx, my, mz, a);
  b.x += mx * dt; b.y += my * dt; b.z += mz * dt; b.vx += a[0] * dt; b.vy += a[1] * dt; b.vz += a[2] * dt;
  const f = Math.exp(-0.25 * dt); b.wx *= f; b.wy *= f; b.wz *= f;
}

/** Reibung am Berührpunkt mit Normale n: bremst das Rutschen und überträgt es auf den Drall. limit: größte Änderung in m/s. ox, oz: Tempo des Hindernisses. */
function rub(b, nx, ny, nz, limit, ox = 0, oz = 0) {
  const rx = b.vx - ox, rz = b.vz - oz, vn = rx * nx + b.vy * ny + rz * nz;
  const ux = rx - vn * nx - R * (b.wy * nz - b.wz * ny), uy = b.vy - vn * ny - R * (b.wz * nx - b.wx * nz), uz = rz - vn * nz - R * (b.wx * ny - b.wy * nx);
  const u = len(ux, uy, uz); if (u < 1e-6) return;
  const j = -Math.min(limit, HOLLOW * u) / u, x = ux * j, y = uy * j, z = uz * j, q = -1.5 / R;
  b.vx += x; b.vy += y; b.vz += z;
  b.wx += q * (ny * z - nz * y); b.wy += q * (nz * x - nx * z); b.wz += q * (nx * y - ny * x);
}

/** Aufprall auf eine Fläche mit Normale n. bounce: Rückprallzahl, mu: Reibwert. Liefert die Aufprallstärke. */
export function impact(b, nx, ny, nz, bounce, mu, ox = 0, oz = 0) {
  const vn = (b.vx - ox) * nx + b.vy * ny + (b.vz - oz) * nz;
  if (vn >= 0) return 0;
  const k = (1 + bounce) * vn;
  b.vx -= k * nx; b.vy -= k * ny; b.vz -= k * nz;
  rub(b, nx, ny, nz, -mu * k, ox, oz);
  return -vn;
}

/** Freier Ball ohne Hindernisse: fliegen, aufspringen, rutschen, rollen. Nutzen auch Torwart und Bots zur Vorhersage. Liefert die Aufprallstärke. */
export function flyBall(b, dt) {
  if (b.y <= BR && b.vy <= 0) {                               // am Boden
    b.y = BR; b.vy = 0; rub(b, 0, 1, 0, GRASS * GRAVITY * dt);
    const v = len(b.vx, 0, b.vz), slow = (ROLL + (ROLL_V + AIR * dragCoefficient(v) * v) * v) * dt;
    if (v <= slow) { b.vx = b.vz = b.wx = b.wz = 0; } else { const f = 1 - slow / v; b.vx *= f; b.vz *= f; b.wx *= f; b.wz *= f; }
    const c = AIR * R * b.wy * dt, x = b.vx; b.vx += c * b.vz; b.vz -= c * x; b.wy *= Math.exp(-3 * dt);
    b.x += b.vx * dt; b.z += b.vz * dt;
    return 0;
  }
  const y0 = b.y; glide(b, dt);
  if (b.y >= BR) return 0;
  const hit = -b.vy, rest = (BR - b.y) / Math.max(1e-6, y0 - b.y) * dt; b.y = BR;      // Anteil des Schritts nach der Bodenberührung
  if (hit < 0.9) { b.vy = 0; return 0; }
  impact(b, 0, 1, 0, Math.max(0.42, 0.62 - 0.012 * hit), GRASS);      // harte Aufpraller schluckt der Rasen stärker
  b.y += Math.max(0, b.vy) * Math.min(rest, dt);
  return hit;
}

/** Abprall an einem Punkt eines runden Hindernisses (Pfosten, Latte, Körper). Liefert die Aufprallstärke. */
export function bounceOff(b, px, py, pz, radius, bounce, mu = 0.25, ox = 0, oz = 0) {
  let nx = b.x - px, ny = b.y - py, nz = b.z - pz;
  const d = len(nx, ny, nz) || 0.001, min = radius + BR;
  if (d >= min) return 0;
  nx /= d; ny /= d; nz /= d;
  b.x = px + nx * min; b.y = Math.max(BR, py + ny * min); b.z = pz + nz * min;
  return impact(b, nx, ny, nz, bounce, mu, ox, oz);
}

/** Banden, Pfosten, Latte und Netz. `hit(art, stärke)` meldet hörbare Treffer. */
export function collideArena(b, hit) {
  const sx = Math.sign(b.x) || 1, sz = Math.sign(b.z) || 1;
  if (Math.abs(Math.abs(b.x) - L) < 0.6) {
    let v = 0;
    for (const pz of [-GW, GW]) if (b.y < GH + 0.3) v = Math.max(v, bounceOff(b, sx * L, Math.min(b.y, GH), pz, POST, 0.65));
    if (Math.abs(b.z) < GW) v = Math.max(v, bounceOff(b, sx * L, GH, b.z, POST, 0.65));
    if (v > 1.5) hit('post', v);
  }
  if (Math.abs(b.x) > L + 0.05 && Math.abs(b.z) < GW + 0.2 && b.y < GH + 0.2) {   // im Tor: das Netz fängt den Ball
    if (Math.abs(b.x) > L + GD - BR) { b.x = sx * (L + GD - BR); b.vx *= -0.12; b.vz *= 0.6; b.wx = b.wy = b.wz = 0; }
    if (Math.abs(b.z) > GW - BR) { b.z = sz * (GW - BR); b.vz *= -0.15; }
    if (b.y > GH - BR) { b.y = GH - BR; b.vy = -Math.abs(b.vy) * 0.2; }
    return;
  }
  if (Math.abs(b.z) > W - BR) { b.z = sz * (W - BR); const v = impact(b, 0, 0, -sz, 0.6, 0.3); if (v > 3) hit('board', v); }
  const mouth = Math.abs(b.z) < GW && b.y < GH;
  if (Math.abs(b.x) > L - BR && !mouth) { b.x = sx * (L - BR); const v = impact(b, -sx, 0, 0, 0.6, 0.3); if (v > 3) hit('board', v); }
}

/** 0 = kein Tor, sonst 1 (Tor für Team 0, rechte Seite) oder 2 (Tor für Team 1). */
export const goalAt = b => Math.abs(b.x) > L + BR && Math.abs(b.z) < GW && b.y < GH ? (b.x > 0 ? 1 : 2) : 0;

/**
 * Abschuss berechnen: Mit welcher Richtung und Steigung trifft ein Ball mit Tempo speed und Drall das Ziel? Rechnet die echte Flugbahn mehrfach
 * durch und korrigiert den Fehler. lift: feste Steigung statt Zielhöhe. spin(sin, cos): Drall passend zur Richtung.
 */
export function solveShot(b, tx, ty, tz, speed, spin, lift = null) {
  const dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz) || 1, base = Math.atan2(dx, dz), ux = dx / d, uz = dz / d;
  let yaw = base, vy = lift ?? 3, t = d / speed;
  for (let n = 0; n < 7; n++) {
    const q = { x: b.x, y: b.y, z: b.z, vx: Math.sin(yaw) * speed, vy, vz: Math.cos(yaw) * speed, ...spin(Math.sin(yaw), Math.cos(yaw)) };
    let along = 0, before = 0, y0 = q.y, s0 = 0, side = 0; t = 0;
    while (along < d && t < 2.6) { before = along; y0 = q.y; s0 = side; if (lift === null) glide(q, TICK); else flyBall(q, TICK); along = (q.x - b.x) * ux + (q.z - b.z) * uz; side = (q.x - b.x) * uz - (q.z - b.z) * ux; t += TICK; }
    const f = along > d ? (d - before) / (along - before) : 1, y = y0 + (q.y - y0) * f, off = s0 + (side - s0) * f; t += (f - 1) * TICK;
    yaw -= Math.atan2(off, d); if (lift === null) vy = Math.min(12, Math.max(-6, vy + (ty - y) / Math.max(0.1, t)));
    if (Math.abs(off) < 0.01 && (lift !== null || Math.abs(ty - y) < 0.01)) break;
  }
  return { yaw, vy, t };
}

/** Kurzer Stoß beim Dribbeln: Tempo, mit dem ein flacher Ball nach t Sekunden s Meter weit ist. Er rutscht erst und rollt dann (TAP_SPIN), deshalb wird er schnell langsamer. */
export const TAP_SPIN = 0.4;
export function tapSpin(b) { rollSpin(b); b.wx *= TAP_SPIN; b.wz *= TAP_SPIN; }
export function solveTap(s, t) {
  let lo = 0, hi = s / t + 6;
  for (let n = 0; n < 9; n++) { const v = (lo + hi) / 2, q = { x: 0, y: BR, z: 0, vx: v, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }; tapSpin(q); for (let k = 0; k < t; k += TICK * 2) flyBall(q, TICK * 2); if (q.x < s) lo = v; else hi = v; }
  return (lo + hi) / 2;
}

/** Flacher Ball mit Starttempo v: Wann ist er d Meter weit? Rollt er nicht so weit, gilt die Zeit bis zum Stillstand. */
export function rollTime(v, d) {
  let s = 0, t = 0; while (s < d && v > 0.3 && t < 6) { s += v * TICK; v -= (ROLL + (ROLL_V + AIR * dragCoefficient(v) * v) * v) * TICK; t += TICK; }
  return t;
}
/** Hoher Ball: Tempo, mit dem er beim Herunterfallen nach d Metern noch in Höhe y ist. rise: Steigung (vy je m/s nach vorn), spin: wie bei solveShot(). Rechnet die echte Flugbahn. */
export function solveLob(from, d, y, rise, spin) {
  let lo = 1, hi = 32, t = 0; for (let n = 0; n < 13; n++) {
    const v = (lo + hi) / 2, q = { x: 0, y: from, z: 0, vx: v, vy: v * rise, vz: 0, ...spin(1, 0) }; t = 0; while ((q.vy > 0 || q.y > y) && t < 4) { glide(q, TICK); t += TICK; }
    if (q.x < d) lo = v; else hi = v;
  }
  return { v: (lo + hi) / 2, vy: (lo + hi) / 2 * rise, t };
}

/** Rollstrecke planen: Starttempo, mit dem ein flacher Ball nach d Metern noch `arrive` schnell ist, und die Dauer. */
export function solveRoll(d, arrive, max = 24) {
  let v = arrive, s = 0, t = 0; const dt = TICK;
  while (s < d && v < max) { s += v * dt; v += (ROLL + (ROLL_V + AIR * dragCoefficient(v) * v) * v) * dt; t += dt; }      // rückwärts gerechnet
  return { v: Math.min(v, max), t: s < d ? t + (d - s) / max : t };
}
