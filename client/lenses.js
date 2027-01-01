// Kameras für Torwiederholungen. Reine Rechnung ohne Three.js: Jede Einstellung hängt nur von der Szene und dem Zeitpunkt ab.
// Deshalb sieht das Bild an einer Stelle immer gleich aus, egal ob man dorthin spult, anhält oder in Zeitlupe ankommt.
import { L, W, GD, clamp, lerp } from '../shared/core.js';
import { HZ } from '../shared/film.js';

export const LENSES = [['tv', 'Übertragung'], ['net', 'Hinter dem Tor'], ['kino', 'Kinofahrt'], ['nah', 'Nah dran']];
const ease = u => { const k = clamp(u, 0, 1); return k * k * (3 - 2 * k); };

/** Weicher Verlauf einer Größe: gleitender Mittelwert, zweimal, damit die Kamera weder Ballkontakte noch Schritte mitmacht. */
function smooth(a, sec) {
  const r = Math.max(1, Math.round(sec * HZ)); for (let n = 0; n < 2; n++) { const o = [], sum = [0]; for (const v of a) sum.push(sum[sum.length - 1] + v); for (let i = 0; i < a.length; i++) { const k = Math.min(r, i, a.length - 1 - i); o.push((sum[i + k + 1] - sum[i - k]) / (2 * k + 1)); } a = o; } return a;
}
const along = (a, t) => { const k = clamp(t * HZ, 0, a.length - 1), i = Math.min(a.length - 2, Math.floor(k)); return lerp(a[i], a[i + 1], k - i); };

/** Einmal je Szene: geglättete Wege von Ball und Schütze und die Schussrichtung. */
export function survey(o) {
  const f = o.frames, by = o.shot?.by ?? o.by, who = f[0].p[by] ? by : -1, t = o.shot?.t ?? Math.max(0, o.at - 0.9), i = Math.round(t * HZ), b = f[Math.min(f.length - 1, i)].b, s = o.shot || { t, x: b.x, z: b.z }, side = o.side, path = (g, sec) => smooth(f.map(g), sec);
  const dx = side * L - s.x, dz = (o.gz || 1) * 0.4 - s.z, d = Math.hypot(dx, dz) || 1, kick = { t, x: s.x, z: s.z, dx: dx / d, dz: dz / d, d };
  const near = f.map((v, n) => { const k = ease((n / HZ - t + 0.1) / 0.45), p = who < 0 ? v.b : v.p[who]; return [lerp(p.x, v.b.x, k), lerp(p.z, v.b.z, k)]; });
  return { side, kick, at: o.at, end: o.end, lane: s.z > 0 ? -1 : 1, wx: path(v => v.b.x, 0.55), wz: path(v => v.b.z, 0.55), nx: smooth(near.map(p => p[0]), 0.2), nz: smooth(near.map(p => p[1]), 0.2), bx: path(v => v.b.x, 0.3), by: path(v => v.b.y, 0.12), bz: path(v => v.b.z, 0.3), fx: path(v => v.b.x, 0.07), fz: path(v => v.b.z, 0.07), f };
}

/** Hochkant ist das Bild schmal: Dort schaut die Kamera näher am Ball entlang. */
const slim = (aspect, v, n) => (aspect < 0.8 ? n : v);
const wide = (fov, aspect) => (aspect < 0.8 ? Math.min(74, fov * 1.45) : fov), inside = (v, m) => clamp(v, -m, m);
/** Körper vor der Linse? Dann steigt die Kamera sanft darüber, statt hindurchzufahren. */
function rise(q, c, t) { const v = q.f[clamp(Math.round(t * HZ), 0, q.f.length - 1)]; let up = 0; for (const p of [...v.p, ...v.g, ...(v.street || v.duel ? [] : [v.r])]) if (!p.off) up = Math.max(up, 1.9 - Math.hypot(p.x - c.x, p.z - c.z)); if (up > 0) c.y += up * 1.1; return c; }

const VIEW = {
  /** Übertragung: von der Haupttribüne, schwenkt mit und zieht zum Abschluss etwas heran. */
  tv(q, t, aspect) {
    const x = along(q.bx, t), z = along(q.bz, t), goal = q.side * L, k = ease((t - q.kick.t + 0.5) / 1.1), tall = aspect < 0.8, near = L < 25 ? 0.72 : 1;
    return { x: inside(lerp(x * 0.66, goal * 0.66, k * 0.55), L - 6), y: 9.8 * near + (tall ? 1.5 : 0), z: W + 9 * near, lx: lerp(x, goal, k * 0.4), ly: 0.7, lz: lerp(z * 0.72, 0, k * 0.35), fov: (tall ? 50 : 34) - k * (tall ? 8 : 7), ease: 7, far: 1 };
  },
  /** Hinter dem Tor: erst über die Latte hinweg auf das Spiel, vor dem Schuss sinkt die Kamera unter das Netzdach. Der Ball kommt auf sie zu. */
  net(q, t, aspect) { const x = along(q.bx, t), z = along(q.bz, t), y = along(q.by, t), k = ease((t - q.kick.t) / Math.max(0.3, q.at - q.kick.t)), d = ease((t - q.kick.t + 1) / 0.85); return { x: q.side * (L + GD + 1.9), y: lerp(4.7, 1.75, d), z: lerp(q.lane * 2.6, q.lane * 1.7, k), lx: lerp(x, q.side * (L - 2), 0.25 + k * 0.35), ly: lerp(0.9, Math.max(0.8, y * 0.8), k), lz: lerp(z, z * 0.6, k), fov: wide(L < 25 ? 56 : 48, aspect), ease: 9 }; },
  /** Kinofahrt: beginnt tief hinter dem Spielzug und kreist in einem einzigen ruhigen Bogen zur Seite und hinauf. */
  kino(q, t, aspect) {
    const s = q.kick, u = ease(t / q.end), k = ease((t - s.t) / Math.max(0.4, q.at - s.t + 0.2)), a = lerp(2.95, 1.85, u), far = lerp(6.4, 5.2, k), ca = Math.cos(a) * far, sa = Math.sin(a) * far * q.lane, h = slim(aspect, 0, 0.75), goal = q.side * (L - 1.5), m = slim(aspect, 0.55, 0.3), fx = lerp(lerp(along(q.wx, t), along(q.bx, t), h), goal, k * m), fz = lerp(lerp(along(q.wz, t), along(q.bz, t), h), 0, k * m * 0.6);
    return rise(q, { x: inside(fx + s.dx * ca - s.dz * sa, L - 0.7), y: lerp(0.95, 3, ease((t - s.t + 0.6) / 1.9)), z: inside(fz + s.dz * ca + s.dx * sa, W - 0.7), lx: fx, ly: lerp(0.95, Math.max(0.9, along(q.by, t) * 0.7), k), lz: fz, fov: wide(50 - k * 5, aspect), ease: 9 }, t);
  },
  /** Nah dran: erst am Schützen, mit dem Schuss hinter dem Ball her. */
  nah(q, t, aspect) {
    const s = q.kick, k = ease((t - s.t + 0.1) / 0.55), fx = along(q.nx, t), fz = along(q.nz, t), back = lerp(3.6, 4.6, k), off = lerp(1.5, 0.8, k) * q.lane, y = along(q.by, t), w = slim(aspect, 0.5, 0.9) * k;
    return rise(q, { x: inside(fx - s.dx * back - s.dz * off, L - 0.9), y: lerp(1.5, 1.6 + Math.max(0, y - 1) * 0.5, k), z: inside(fz - s.dz * back + s.dx * off, W - 0.7), lx: lerp(fx + s.dx * 1.6, along(q.fx, t) + s.dx * 1.6, w), ly: lerp(1, Math.max(0.6, y * 0.85), k), lz: lerp(fz + s.dz * 1.6, along(q.fz, t), w), fov: wide(46, aspect), ease: 12 }, t);
  },
};
/** Einstellung zum Zeitpunkt t (s) der Szene: { x, y, z, lx, ly, lz, fov, ease, far }. far: Der Zaun vor der Tribüne stünde im Bild. */
export const lens = (name, q, t, aspect = 1.78) => (VIEW[name] || VIEW.tv)(q, t, aspect);
