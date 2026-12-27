// Spielkamera hinter der eigenen Figur. Reine Rechnung ohne Three.js, damit sie sich testen lässt (test/camera.test.js).
// Statt fester Abstände wird gelöst: Wie nah darf die Kamera heran, damit Figur und Ball im freien Teil des Bildes liegen?
import { L, W, clamp } from '../shared/core.js';

// Bildlage in halben Bildbreiten/-höhen (-1 bis 1). me/ball: [links, rechts, unten, oben], y: Wunschhöhe der eigenen Figur,
// near/far: Abstand zur Figur in Metern, pitch: Neigung nah und weit. Bei "land" und "tall" bleiben Stick und Knöpfe frei.
export const VIEWS = {
  desk: { fov: 46, near: 10, far: 25, pitch: [0.262, 0.44], y: -0.33, me: [-0.72, 0.72, -0.56, 0.56], ball: [-0.9, 0.9, -0.74, 0.74] },
  land: { fov: 45, near: 8.8, far: 22, pitch: [0.262, 0.44], y: -0.3, me: [-0.46, 0.40, -0.45, 0.5], ball: [-0.88, 0.88, -0.72, 0.66] },
  tall: { fov: 60, near: 9.4, far: 20, pitch: [0.36, 0.56], y: -0.06, me: [-0.62, 0.62, -0.2, 0.46], ball: [-0.86, 0.86, -0.3, 0.68] },
};
export const viewFor = (aspect, touch) => (aspect < 0.8 ? 'tall' : touch ? 'land' : 'desk');

/** me, ball: { x, y?, z, vx?, vz? } · dir: Angriffsrichtung (1/-1) · pan: Blick mit dem rechten Stick.
 *  Liefert Kamerapunkt (x, y, z), Blickpunkt (lx, ly, lz) und fov. */
export function chase(me, ball, dir, view, aspect, pan = [0, 0]) {
  const V = VIEWS[view], ty = Math.tan(V.fov * Math.PI / 360), tx = ty * aspect, mx = me.x + (me.vx || 0) * 0.18, mz = me.z + (me.vz || 0) * 0.18, away = clamp((Math.hypot(mx - ball.x, mz - ball.z) - 5) / 16, 0, 1);
  const room = mx * dir + L + 5.5, tight = clamp(1 - (room - 5) / 7, 0, 1);      // vor dem eigenen Tor ist hinten Tribüne: steiler schauen statt weiter zurück
  const th = V.pitch[0] + (V.pitch[1] - V.pitch[0]) * away * away * (3 - 2 * away) * (1 - tight) + tight * 0.24, s = Math.sin(th), c = Math.cos(th);
  // Punkte im Kamerasystem: a = Tiefe, b = hoch, r = rechts
  const at = (x, y, z) => { const f = x * dir; return { a: f * c - y * s, b: f * s + y * c, r: z * dir }; };
  const M = at(mx, 0.9, mz), B = at(ball.x, Math.min(ball.y || 0, 3), ball.z), P = [[M, V.me], [B, V.ball]];
  let A = M.a - V.near;
  for (const [p, q] of P) for (const [o, e] of P) {                       // je zwei Ränder ergeben eine Grenze für den Abstand
    A = Math.min(A, (o.r - e[0] * tx * o.a - p.r + q[1] * tx * p.a) / ((q[1] - e[0]) * tx), (o.b - e[2] * ty * o.a - p.b + q[3] * ty * p.a) / ((q[3] - e[2]) * ty));
  }
  // Passt der Ball auch aus der weitesten Ansicht nicht ins Bild, geht die Kamera wieder näher zur Figur: Dann zeigt ein Pfeil zum Ball.
  const need = M.a - A, lost = clamp((need - V.far) / (V.far * 0.7), 0, 1); A = M.a - Math.min(need, V.far - lost * (V.far - V.near) * 0.75, room / c + 1.2);
  const fit = (want, k, i, t) => { const lo = ([p, q]) => p[k] - q[i + 1] * t * (p.a - A), hi = ([p, q]) => p[k] - q[i] * t * (p.a - A); const u = lo(P[1]), o = hi(P[1]), w = clamp((B.a - A - 0.3) / 2.2, 0, 1) * (1 - lost); return clamp(want + (clamp(want, Math.min(u, o), Math.max(u, o)) - want) * w, lo(P[0]), hi(P[0])); };      // zuletzt die Figur, sie hat Vorrang
  const R = fit(M.r * 0.62 + B.r * 0.38 + pan[0] * 5, 'r', 0, tx), H = fit(M.b - V.y * ty * (M.a - A) + pan[1] * 2.5, 'b', 2, ty);
  const f = A * c + H * s, y = H * c - A * s, g = y / Math.tan(th);        // g: Strecke bis zum Punkt, an dem die Blickmitte den Rasen trifft
  let x = f * dir, z = R * dir; const over = Math.max(0, -L - 5.5 - f);
  if (over) x = dir * (-L - 5.5);
  return { x, y: y + over * 0.62, z: clamp(z, -W - 1.2, W + 1.2), lx: dir * (f + g - over * 0.7), ly: 0, lz: z, fov: V.fov };
}

/** Eigener Freistoß oder Elfmeter: tief hinter dem Ball, der Schütze steht seitlich im Bild und verdeckt weder Ball noch Tor. */
export function setPiece(ball, dir, aspect) {
  const a = Math.atan2(dir * L - ball.x, -ball.z), tall = aspect < 0.8, back = tall ? 7.6 : 5.6, side = (ball.z * dir > 0 ? 1 : -1) * (tall ? 0.5 : 1.15), s = Math.sin(a), c = Math.cos(a);
  return { x: ball.x - s * back + c * side, y: tall ? 3.9 : 2.5, z: clamp(ball.z - c * back - s * side, -W - 1.2, W + 1.2), lx: dir * L, ly: tall ? -2.2 : 0.2, lz: 0, fov: tall ? 56 : 44 };
}
export const SET_RANGE = 25;                                   // weiter weg wird eher gepasst: dann bleibt die Spielkamera

/** Lage eines Punktes im Bild, -1 bis 1. Für Tests und für den Pfeil zum Ball. */
export function project(k, p, aspect) {
  const fx = k.lx - k.x, fy = k.ly - k.y, fz = k.lz - k.z, d = Math.hypot(fx, fy, fz), h = Math.hypot(fx, fz), F = [fx / d, fy / d, fz / d], R = [-fz / h, 0, fx / h], U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]], q = [p.x - k.x, (p.y || 0) - k.y, p.z - k.z], dot = v => v[0] * q[0] + v[1] * q[1] + v[2] * q[2], t = Math.tan(k.fov * Math.PI / 360), w = dot(F);
  return { x: dot(R) / (Math.abs(w) * t * aspect), y: dot(U) / (Math.abs(w) * t), depth: w };
}
