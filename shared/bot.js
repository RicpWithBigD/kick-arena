// Bot-KI für Feldspieler. Bots geben dieselben Eingaben wie Menschen und haben keine Sonderrechte.
import { L, W, GW, ROLL_DRAG, clamp, wrap, laneClear, attackDir } from './core.js';
import { canKick, pass } from './kick.js';

// Schwierigkeit: Denkpause, Zielfehler, Zweikampfhäufigkeit, Tempo
export const LEVELS = [
  { think: 0.3, aim: 0.95, tackle: 0.9, pace: 0.84, sprint: 0.45 },
  { think: 0.18, aim: 0.55, tackle: 1.7, pace: 0.94, sprint: 0.75 },
  { think: 0.1, aim: 0.28, tackle: 2.6, pace: 1, sprint: 1 },
];

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const spot = (b, t) => { const f = (1 - Math.exp(-ROLL_DRAG * t)) / ROLL_DRAG; return { x: clamp(b.x + b.vx * f, -L + 0.6, L - 0.6), z: clamp(b.z + b.vz * f, -W + 0.6, W - 0.6) }; };

/** Frühester Punkt, an dem der Spieler den rollenden Ball abfangen kann. */
function intercept(b, p) {
  for (let t = 0; t < 2.4; t += 0.12) { const s = spot(b, t); if (dist(p, s) < 0.6 + t * 7.4) return { ...s, t }; }
  return { ...spot(b, 2.4), t: 2.4 + dist(p, b) / 8 };
}

function go(p, x, z, sprint, lv, near = 0.35) {
  const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), k = d < near ? 0 : Math.min(1, d / 1.1) * lv.pace;
  p.i.x = d ? dx / d * k : 0; p.i.z = d ? dz / d * k : 0; p.i.s = sprint && d > 2.5 ? 1 : 0;
}

export function aimAtGoal(m, p, lv, pw) {
  const dir = attackDir(m, p), g = m.g[dir > 0 ? 1 : 0], r = m.rng;
  const side = Math.abs(g.z) > 0.35 && r() < 0.8 ? -Math.sign(g.z) : r() < 0.5 ? -1 : 1;
  Object.assign(p.i, { m: 1, tx: dir * L, tz: side * (GW - 0.75) + r.gauss() * lv.aim, ty: clamp((m.duel ? 1.75 : r() < 0.55 ? 0.65 : 1.55) + r.gauss() * lv.aim * 0.5, 0.3, 3), pw, sh: p.i.sh + 1 });
}

function withBall(m, p, dt, lv, mates, foes) {
  const a = p.ai, dir = p.team ? -1 : 1, goal = { x: dir * L, z: 0 }, r = m.rng, d = dist(p, goal);
  const near = foes.reduce((s, o) => Math.min(s, dist(o, p)), 99);
  a.hold = (a.hold || 0) + dt;
  const asked = mates.find(q => !q.bot && q.i.rq);
  if (asked && a.hold > 0.15 && canKick(m, p) && laneClear(foes, p, asked, p.team, 0.8)) { pass(m, p, p.i, asked); return; }

  a.t = (a.t || 0) - dt;
  if (a.t <= 0) {
    a.t = lv.think * (0.7 + r() * 0.6);
    const clear = laneClear(foes, p, goal, p.team, 0.8), view = Math.abs(p.z) / Math.max(1, Math.abs(goal.x - p.x));
    const chance = clamp(1.15 - d / 19, 0, 1) * clamp(1.25 - view, 0.1, 1) * (clear ? 1 : 0.35);
    const ready = a.hold > 0.3 && canKick(m, p) && Math.abs(wrap(Math.atan2(goal.x - p.x, -p.z) - p.ry)) < 1.3;
    if (ready && chance > 0.3 + r() * 0.35) { aimAtGoal(m, p, lv, clamp(0.45 + d / 40 + r() * 0.2, 0.4, 0.95)); a.hold = 0; return; }
    if (mates.length && a.hold > 0.35 && canKick(m, p)) {
      let best = null, value = 0;
      for (const q of mates) {
        const dq = dist(p, q);
        if (dq < 4 || dq > 24 || !laneClear(foes, p, q, p.team, 1.1)) continue;
        const space = Math.min(...foes.map(o => dist(o, q)), 12);
        const v = space * 0.12 + (d - dist(q, goal)) * 0.07 + (near < 2.6 ? 0.75 : 0) + (clear ? -0.25 : 0.2);
        if (v > value) { value = v; best = q; }
      }
      if (best && value > 0.85 + r() * 0.5) { pass(m, p, p.i, best); a.hold = 0; return; }
    }
    // Dribbelrichtung: vorwärts, aber um Gegner und Banden herum
    const want = Math.atan2(goal.x - p.x, -p.z * 0.9);
    let top = -1e9;
    for (let k = -5; k <= 5; k++) {
      const h = want + k * 0.32, x = p.x + Math.sin(h) * 3, z = p.z + Math.cos(h) * 3;
      let s = Math.cos(h - want) * 1.6 - (a.h !== undefined ? Math.abs(wrap(h - a.h)) * 0.18 : 0);
      for (const o of foes) s -= Math.max(0, 2.9 - Math.hypot(o.x + o.vx * 0.25 - x, o.z + o.vz * 0.25 - z)) * 0.85 + Math.max(0, 1.9 - Math.hypot(o.x - (p.x + x) / 2, o.z - (p.z + z) / 2)) * 0.6;
      if (Math.abs(z) > W - 1.2 || Math.abs(x) > L - 1) s -= 2;
      if (s > top) { top = s; a.h = h; }
    }
    const front = foes.find(o => dist(o, p) < 1.9 && Math.abs(wrap(Math.atan2(o.x - p.x, o.z - p.z) - p.ry)) < 0.8);
    if (front && p.trkcd <= 0 && r() < 0.16 * lv.tackle) p.i.k++;
  }
  const h = a.h ?? Math.atan2(dir, 0), pace = near < 3 ? 1 : 0.92;
  p.i.x = Math.sin(h) * pace * lv.pace; p.i.z = Math.cos(h) * pace * lv.pace; p.i.s = p.st > 0.3 && near < 5 && lv.sprint > 0.5 ? 1 : 0;
}

export function thinkBot(m, p, dt) {
  const lv = LEVELS[m.level], a = p.ai, me = m.p.indexOf(p), b = m.b, dir = p.team ? -1 : 1, own = { x: -dir * L, z: 0 };
  const mates = m.p.filter(q => q !== p && q.team === p.team && !q.off), foes = m.p.filter(q => q.team !== p.team && !q.off);
  p.i.rq = 0;
  if (b.own === me) return withBall(m, p, dt, lv, mates, foes);
  a.hold = 0; a.h = undefined;
  const carrier = b.own >= 0 ? m.p[b.own] : null, held = m.g.find(g => g.hold > 0);
  const mine = intercept(b, p);
  // Nur ein Spieler pro Team geht zum Ball; der Vorsprung verhindert ständiges Wechseln.
  const first = mates.every(q => mine.t + dist(p, b) * 0.02 - (a.first ? 0.25 : 0) <= intercept(b, q).t + dist(q, b) * 0.02);
  a.first = first;

  if (held || (carrier && carrier.team === p.team)) return support(m, p, lv, mates, foes, held);
  if (first && !carrier) return go(p, mine.x, mine.z, lv.sprint > 0.4 && p.st > 0.15, lv, 0.1);
  if (first) {                                               // Ballführenden stellen: zwischen Ball und eigenes Tor
    const d = dist(p, b), gx = own.x - carrier.x, gz = own.z - carrier.z, gl = Math.hypot(gx, gz) || 1;
    const goalSide = dist(p, own) < dist(carrier, own);
    const gap = goalSide && d < 2.4 ? 0.7 : 1.3;
    go(p, carrier.x + carrier.vx * 0.3 + gx / gl * gap, carrier.z + carrier.vz * 0.3 + gz / gl * gap, p.st > 0.2 && (d > 4 || !goalSide), lv, 0.1);
    const face = Math.abs(wrap(Math.atan2(b.x - p.x, b.z - p.z) - p.ry));
    if (d < 1.7 && d < dist(p, carrier) + 0.15 && face < 0.8 && p.tkcd <= 0 && m.rng() < lv.tackle * dt) p.i.t++;
    return;
  }
  // Absichern: freien Gegner decken, sonst Raum vor dem Tor schließen
  const mark = foes.filter(o => o !== carrier).sort((u, v) => dist(u, own) - dist(v, own))[0];
  const t = mark || b;
  go(p, t.x + (own.x - t.x) * 0.22, t.z + (own.z - t.z) * 0.22, dist(p, t) > 7 && p.st > 0.3, lv, 0.6);
}

function support(m, p, lv, mates, foes, held) {
  const a = p.ai, b = m.b, dir = p.team ? -1 : 1;
  if (!(a.pt > m.time)) {                                    // Anspielstation: freier Raum mit offenem Passweg
    a.pt = m.time + 0.45 + m.rng() * 0.3;
    let top = -1e9;
    const side = Math.sign(p.z - b.z) || 1;
    for (const ahead of [-3, 2, 6, 10]) for (const wide of [5, 8.5, 12]) for (const s of [side, -side]) {
      const c = { x: clamp(b.x + dir * ahead, -L + 5, L - 5), z: clamp(b.z + s * wide, -W + 2.5, W - 2.5) };
      const space = Math.min(...foes.map(o => dist(o, c)), 9);
      const v = space * 0.3 + (laneClear(foes, b, c, p.team, 1.2) ? 1.6 : 0) + ahead * 0.07 - dist(p, c) * 0.09 - (dist(c, b) < 5 ? 1.5 : 0);
      if (v > top) { top = v; a.px = c.x; a.pz = c.z; }
    }
  }
  if (held && held.t !== p.team) return go(p, dir * -6, p.z * 0.6, false, lv, 0.8);
  go(p, a.px, a.pz, p.st > 0.45, lv, 0.7);
}
