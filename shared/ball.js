// Ballphysik: Flug, Effet, Aufprall, Banden, Torrahmen und Netz.
import { L, W, GW, GH, GD, BR, POST, GRAVITY, AIR_DRAG, ROLL_DRAG } from './core.js';

export const createBall = () => ({ x: 0, y: BR, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, own: -1 });

export function placeBall(b, x, z) {
  b.x = x; b.y = BR; b.z = z; b.vx = b.vy = b.vz = b.spin = 0; b.own = -1;
}

export const ballSpeed = b => Math.hypot(b.vx, b.vy, b.vz);

/** Freier Flug ohne Hindernisse. Wird auch vom Torwart zur Vorhersage genutzt. */
export function flyBall(b, dt) {
  b.vy -= GRAVITY * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  let impact = 0;
  if (b.y < BR) {
    b.y = BR;
    if (b.vy < -1.6) {
      impact = -b.vy;
      b.vy *= -0.58; b.vx *= 0.93; b.vz *= 0.93; b.spin *= 0.6;
    } else b.vy = 0;
  }
  const grounded = b.y <= BR + 0.02 && b.vy === 0;
  const f = Math.exp(-(grounded ? ROLL_DRAG : AIR_DRAG) * dt);
  b.vx *= f; b.vz *= f; if (!grounded) b.vy *= f;
  if (b.spin) {                                   // Effet dreht die Flugrichtung
    const a = b.spin * dt, c = Math.cos(a), s = Math.sin(a), vx = b.vx;
    b.vx = vx * c - b.vz * s; b.vz = vx * s + b.vz * c;
    b.spin *= Math.exp(-(grounded ? 3 : 0.35) * dt);
    if (Math.abs(b.spin) < 0.02) b.spin = 0;
  }
  if (grounded && Math.hypot(b.vx, b.vz) < 0.06) b.vx = b.vz = 0;
  return impact;
}

/** Abprall an einem Punkt eines runden Hindernisses. Liefert die Aufprallstärke. */
export function bounceOff(b, px, py, pz, radius, bounce) {
  let nx = b.x - px, ny = b.y - py, nz = b.z - pz;
  const d = Math.hypot(nx, ny, nz) || 0.001, min = radius + BR;
  if (d >= min) return 0;
  nx /= d; ny /= d; nz /= d;
  b.x = px + nx * min; b.y = Math.max(BR, py + ny * min); b.z = pz + nz * min;
  const vn = b.vx * nx + b.vy * ny + b.vz * nz;
  if (vn >= 0) return 0;
  const k = (1 + bounce) * vn;
  b.vx -= k * nx; b.vy -= k * ny; b.vz -= k * nz; b.spin *= 0.3;
  return -vn;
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
    if (Math.abs(b.x) > L + GD - BR) { b.x = sx * (L + GD - BR); b.vx *= -0.12; b.vz *= 0.6; }
    if (Math.abs(b.z) > GW - BR) { b.z = sz * (GW - BR); b.vz *= -0.15; }
    if (b.y > GH - BR) { b.y = GH - BR; b.vy = -Math.abs(b.vy) * 0.2; }
    return;
  }
  if (Math.abs(b.z) > W - BR) {
    b.z = sz * (W - BR);
    if (Math.abs(b.vz) > 3) hit('board', Math.abs(b.vz));
    b.vz = -sz * Math.abs(b.vz) * 0.6; b.spin *= 0.3;
  }
  const mouth = Math.abs(b.z) < GW && b.y < GH;
  if (Math.abs(b.x) > L - BR && !mouth) {
    b.x = sx * (L - BR);
    if (Math.abs(b.vx) > 3) hit('board', Math.abs(b.vx));
    b.vx = -sx * Math.abs(b.vx) * 0.6; b.spin *= 0.3;
  }
}

/** 0 = kein Tor, sonst 1 (Tor für Team 0, rechte Seite) oder 2 (Tor für Team 1). */
export const goalAt = b => Math.abs(b.x) > L + BR && Math.abs(b.z) < GW && b.y < GH ? (b.x > 0 ? 1 : 2) : 0;
