// Bot-KI für Feldspieler. Bots geben dieselben Eingaben wie Menschen und haben keine Sonderrechte.
import { L, W, GW, clamp, wrap, laneClear, attackDir } from './core.js';
import { canKick, pass, lob } from './kick.js';
import { flyBall, collideArena, solveRoll } from './ball.js';
import { inZone } from './street.js';
import { TRICKS } from './player.js';

// Schwierigkeit: Denkpause, Zielfehler, Zweikampfhäufigkeit, Tempo
export const LEVELS = [
  { think: 0.3, aim: 1.35, tackle: 0.9, pace: 0.84, sprint: 0.45 },
  { think: 0.18, aim: 0.95, tackle: 1.7, pace: 0.94, sprint: 0.75 },
  { think: 0.1, aim: 0.55, tackle: 2.6, pace: 1, sprint: 1 },
  { think: 0.24, aim: 1.15, tackle: 1.3, pace: 0.89, sprint: 0.6 },      // 3 und 4: Zwischenstufen für die Karriere
  { think: 0.14, aim: 0.75, tackle: 2.15, pace: 0.97, sprint: 0.88 },
];

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const STEP = 0.05;
/** Weg des freien Balls in den nächsten 2,6 s mit der echten Ballphysik, einmal je Simulationsschritt berechnet. */
function ballPath(m) {
  if (m.path?.at === m.time && m.path.kicks === m.kicks) return m.path.list;
  const q = { ...m.b }, list = []; for (let t = 0; t < 2.6; t += STEP) { list.push([q.x, q.y, q.z]); flyBall(q, STEP); collideArena(q, () => {}); }
  m.path = { at: m.time, kicks: m.kicks, list, hit: new Map() }; return list;
}

/** Frühester Punkt, an dem der Spieler den Ball erreicht und annehmen kann. Hohe Bälle erwartet er dort, wo sie herunterkommen. */
function intercept(m, p) { const list = ballPath(m), known = m.path.hit; if (!known.has(p)) known.set(p, reachBall(list, p)); return known.get(p); }
function reachBall(list, p) {
  let k = 0;
  for (; k < list.length; k++) { const [x, y, z] = list[k]; const reach = 0.6 + Math.max(0, k * STEP - 0.08) * 7.4; if (y < 1.3 && (p.x - x) ** 2 + (p.z - z) ** 2 < reach * reach) return { x: clamp(x, -L + 0.6, L - 0.6), z: clamp(z, -W + 0.6, W - 0.6), t: k * STEP }; }
  const [x, , z] = list[k - 1]; return { x: clamp(x, -L + 0.6, L - 0.6), z: clamp(z, -W + 0.6, W - 0.6), t: 2.6 + Math.hypot(p.x - x, p.z - z) / 8 };
}

/** Torchance 0 bis 1 aus dem Winkel, unter dem das Tor zu sehen ist. Verstellte Schussbahn zählt ein Drittel. */
function goalChance(foes, q, team) {
  const dx = L - q.x * (team ? -1 : 1), open = Math.abs(Math.atan2(GW - q.z, dx) - Math.atan2(-GW - q.z, dx));
  return clamp(open * 1.1 * Math.sqrt(3.6 / GW) - 0.1, 0, 1) * (laneClear(foes, q, { x: team ? -L : L, z: 0 }, team, 0.7) ? 1 : 0.35);
}

/** Sicherheit eines flachen Passes in Sekunden: Vorsprung des Balls vor dem schnellsten Gegner entlang des Weges. */
function passMargin(foes, a, q) {
  const d = dist(a, q), t = solveRoll(d, clamp(5.5 + d * 0.12, 6, 8.5)).t, to = { x: q.x + (q.vx || 0) * t * 0.85, z: q.z + (q.vz || 0) * t * 0.85 }; let safe = 2;
  for (const o of foes) for (let f = 0.15; f <= 1; f += 0.17) safe = Math.min(safe, Math.max(0, Math.hypot(a.x + (to.x - a.x) * f - o.x, a.z + (to.z - a.z) * f - o.z) - 0.9) / 6.5 + 0.12 - t * f * (0.8 + 0.2 * f));
  return safe;
}

/** Dasselbe für einen hohen Pass: Unterwegs erreicht ihn niemand, es zählt nur, wer zuerst am Landepunkt ist. */
function lobMargin(foes, a, q) {
  const d = dist(a, q), t = 0.9 + d * 0.035, to = { x: q.x + (q.vx || 0) * t * 0.85, z: q.z + (q.vz || 0) * t * 0.85 }; if (d < 9) return -1;
  return Math.min(...foes.map(o => Math.max(0, dist(o, to) - 1.2) / 6.5 + 0.1), 2) - Math.max(0, dist(q, to) - 0.6) / 6.5 - (foes.some(o => dist(o, a) < 1.5) ? 0.15 : 0) - 0.1;
}

function go(p, x, z, sprint, lv, near = 0.35) {
  const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), k = d < near ? 0 : Math.min(1, d / 1.1) * lv.pace;
  p.i.x = d ? dx / d * k : 0; p.i.z = d ? dz / d * k : 0; p.i.s = sprint && d > 2.5 ? 1 : 0;
}

/** Freier Winkel neben dem Torwart zur linken und rechten Ecke, vom Ball aus gesehen (Bogenmaß). */
function gaps(m, p, g) {
  const dir = attackDir(m, p), at = (x, z) => Math.atan2(z - p.z, (x - p.x) * dir), d = Math.max(0.5, Math.hypot(g.x - p.x, g.z - p.z)), k = at(g.x, g.z), body = Math.atan(0.75 / d);
  if (g.off || (g.x - p.x) * dir < 0) return [1, 1];
  return [-1, 1].map(s => Math.max(0, (at(dir * L, s * (GW - 0.4)) - k) * s - body));
}

export function aimAtGoal(m, p, lv, pw) {
  const dir = attackDir(m, p), g = m.g[dir > 0 ? 1 : 0], r = m.rng, miss = lv.aim * (m.duel ? 0.6 : 1);      // ruhender Ball: genauer
  if (m.street) { Object.assign(p.i, { m: 1, tx: dir * L, tz: (r() < 0.5 ? -1 : 1) * GW * 0.5 + r.gauss() * miss * 0.5, ty: clamp(0.55 + r.gauss() * miss * 0.3, 0.3, 2), pw, sh: p.i.sh + 1 }); return; }      // kleines leeres Tor: flach und mittiger
  const [low, high] = gaps(m, p, g), side = Math.abs(low - high) > 0.06 && r() < 0.85 ? (low > high ? -1 : 1) : r() < 0.5 ? -1 : 1;      // Ecke mit der größeren Lücke neben dem Torwart
  Object.assign(p.i, { m: 1, tx: dir * L, tz: side * (GW - 1) + r.gauss() * miss, ty: clamp((m.duel ? 1.75 : r() < 0.55 ? 0.65 : 1.55) + r.gauss() * miss * 0.5, 0.3, 3), pw, sh: p.i.sh + 1 });
}

function withBall(m, p, dt, lv, mates, foes) {
  const a = p.ai, b = m.b, dir = p.team ? -1 : 1, goal = { x: dir * L, z: 0 }, r = m.rng, d = dist(p, goal);
  const near = foes.reduce((s, o) => Math.min(s, dist(o, p)), 99);
  a.hold = (a.hold || 0) + dt;
  const asked = mates.find(q => !q.bot && q.i.rq);
  if (asked && a.hold > 0.15 && canKick(m, p) && laneClear(foes, p, asked, p.team, 0.8)) { pass(m, p, p.i, asked); return; }

  a.t = (a.t || 0) - dt;
  if (a.t <= 0) {
    a.t = lv.think * (0.7 + r() * 0.6);
    const keeper = m.g[p.team ? 0 : 1], open = goalChance(foes, p, p.team), chance = m.street ? (inZone(p.team, b.x, b.z) ? open + Math.min(0.5, a.hold * 0.1) : 0) : open * clamp(Math.max(...gaps(m, p, keeper)) / 0.16, 0.3, 1), ready = a.hold > 0.3 && canKick(m, p) && Math.abs(wrap(Math.atan2(goal.x - p.x, -p.z) - p.ry)) < 1.3;
    let best = null, value = 0, square = 0, high = false;
    if (mates.length && a.hold > 0.25 && canKick(m, p)) for (const q of mates) {
      const dq = dist(p, q); if (dq < 4 || dq > 26) continue;
      let safe = passMargin(foes, p, q), up = false; if (safe < 0.04) { safe = lobMargin(foes, p, q) * 0.7; up = true; if (safe < 0.34) continue; }      // flach zugestellt: über den Gegner
      const theirs = m.street && !inZone(q.team, q.x, q.z) ? 0 : goalChance(foes, q, q.team), space = Math.min(...foes.map(o => dist(o, q)), 10);
      const v = Math.min(safe, 0.6) * 0.8 + space * 0.06 + (d - dist(q, goal)) * 0.05 + (theirs - chance) * 1.4 + (near < 2.6 ? 0.55 : 0);
      if (v > value) { value = v; best = q; square = theirs; high = up; }
    }
    if (best && square > chance + 0.15 && value > 0.7) { (high ? lob : pass)(m, p, p.i, best); a.hold = 0; return; }      // Mitspieler steht deutlich besser: querlegen statt selbst schießen
    if (ready && chance > 0.38 + r() * 0.34) { aimAtGoal(m, p, lv, clamp(0.5 + d / 42 + r() * 0.2, 0.45, 0.95)); if (d > 9 && r() < 0.3) p.i.fs = -Math.sign(p.i.tz) * dir; else p.i.fs = 0; a.hold = 0; return; }
    if (best && value > 0.8 + r() * 0.45) { (high ? lob : pass)(m, p, p.i, best); a.hold = 0; return; }
    // Dribbelrichtung: vorwärts, aber um Gegner und Banden herum
    const want = Math.atan2(goal.x - p.x, -p.z * 0.9);
    const old = a.h; let top = -1e9;
    for (let k = -5; k <= 5; k++) {
      const h = want + k * 0.32, x = p.x + Math.sin(h) * 3, z = p.z + Math.cos(h) * 3;
      let s = Math.cos(h - want) * 1.6 - (old !== undefined ? Math.abs(wrap(h - old)) * 0.18 : 0);
      if (!keeper.off) s -= Math.max(0, 2.2 - Math.hypot(keeper.x - x, keeper.z - z)) * 0.9;      // am Torwart vorbei statt in ihn hinein
      for (const o of foes) s -= Math.max(0, 2.9 - Math.hypot(o.x + o.vx * 0.25 - x, o.z + o.vz * 0.25 - z)) * 0.85 + Math.max(0, 1.9 - Math.hypot(o.x - (p.x + x) / 2, o.z - (p.z + z) / 2)) * 0.6;
      if (Math.abs(z) > W - 1.2 || Math.abs(x) > L - 1) s -= 2;
      if (m.street) s -= Math.max(0, 3.2 - Math.hypot(-dir * L - x, z)) * 1.4 + Math.max(0, 2.4 - Math.hypot(-dir * L - (p.x + x) / 2, (p.z + z) / 2)) * 1.4;      // nicht mit dem Ball durchs eigene leere Tor
      if (s > top) { top = s; a.h = h; }
    }
    const front = foes.find(o => dist(o, p) < 1.9 && Math.abs(wrap(Math.atan2(o.x - p.x, o.z - p.z) - p.ry)) < 0.8);
    if (front && p.trkcd <= 0 && r() < 0.16 * lv.tackle) { p.i.k++; a.trick = { h: p.ry + side(p, front) * [0.5, 0.5, 1.1, 1.1, 2.7][Math.floor(r() * 5)], c: r() < 0.5 ? 1 : 0, t: m.time + 0.05 }; }      // jede Technik kommt vor, immer vom Gegner weg
  }
  if (a.trick?.t > m.time) { p.i.x = Math.sin(a.trick.h); p.i.z = Math.cos(a.trick.h); p.i.s = 0; p.i.c = a.trick.c; return; }
  const h = a.h ?? Math.atan2(dir, 0), pace = near < 3 ? 1 : 0.92;
  p.i.x = Math.sin(h) * pace * lv.pace; p.i.z = Math.cos(h) * pace * lv.pace; p.i.s = p.st > 0.3 && near < 5 && lv.sprint > 0.5 ? 1 : 0; p.i.c = 0;
}
/** Seite, auf der der Gegner nicht steht: 1 links, -1 rechts der Blickrichtung */
const side = (p, o) => { const a = wrap(Math.atan2(o.x + o.vx * 0.3 - p.x, o.z + o.vz * 0.3 - p.z) - p.ry); return a ? -Math.sign(a) : p.team ? -1 : 1; };

/**
 * Dribbling-Techniken wirken auf Bots wie auf Menschen: Wer hereinfällt, verteidigt noch kurz gegen den alten Laufweg und bei Finten gegen die vorgetäuschte Seite.
 * Ob er hereinfällt, entscheidet sich einmal je Technik. Gute Bots lesen sie öfter. Liefert den Ballführenden, wie ihn der Bot gerade sieht.
 */
function fooled(m, p, q, lv) {
  const a = p.ai, on = q.trk > 0;
  if (on && !a.saw && dist(p, q) < 5) { const s = [1, 5, 6].includes(q.tt) ? -q.ts : 0, h = q.th + s * Math.PI / 2; a.fool = m.rng() < 0.85 - lv.tackle * 0.12 ? { t: m.time, end: m.time + TRICKS[q.tt].time + 0.22, x: q.x, z: q.z, vx: q.vx + (s ? Math.sin(h) * 2.2 : 0), vz: q.vz + (s ? Math.cos(h) * 2.2 : 0) } : null; }
  a.saw = on; const f = a.fool; if (!f || m.time > f.end) return q;
  const t = m.time - f.t; return { ...q, ghost: 1, x: f.x + f.vx * t, z: f.z + f.vz * t, vx: f.vx, vz: f.vz };
}

export function thinkBot(m, p, dt) {
  const lv = LEVELS[m.level], a = p.ai, me = m.p.indexOf(p), b = m.b, dir = p.team ? -1 : 1, own = { x: -dir * L, z: 0 };
  const mates = m.p.filter(q => q !== p && q.team === p.team && !q.off), foes = m.p.filter(q => q.team !== p.team && !q.off);
  p.i.rq = p.i.c = 0;
  if (b.own === me) return withBall(m, p, dt, lv, mates, foes);
  a.hold = 0; a.h = undefined;
  let carrier = b.own >= 0 ? m.p[b.own] : null; const held = m.g.find(g => g.hold > 0);
  const mine = intercept(m, p);
  // Nur ein Spieler pro Team geht zum Ball; der Vorsprung verhindert ständiges Wechseln.
  // Auf der Straße rückt der zweite Mann nicht von selbst auf: Steht der menschliche Mitspieler nur herum, holt der Bot den Ball, sonst liegt er ewig.
  const first = mates.every(q => (m.street && !q.bot && Math.hypot(q.vx, q.vz) < 0.5 && dist(q, b) > 1.2) || mine.t + dist(p, b) * 0.02 - (a.first ? 0.25 : 0) <= intercept(m, q).t + dist(q, b) * 0.02);
  a.first = first;

  if (held || (carrier && carrier.team === p.team)) return support(m, p, lv, mates, foes, held);
  if (first && !carrier) return go(p, mine.x, mine.z, lv.sprint > 0.4 && p.st > 0.15, lv, 0.1);
  if (first) carrier = fooled(m, p, carrier, lv);
  if (first) {                                               // Ballführenden stellen: zwischen Ball und eigenes Tor
    const d = dist(p, b), gx = own.x - carrier.x, gz = own.z - carrier.z, gl = Math.hypot(gx, gz) || 1;
    const goalSide = dist(p, own) < dist(carrier, own);
    const gap = goalSide ? (d < 2.4 ? 0.8 : 1.8) : 3.2;       // überspielt: erst tief zurück, dann stellen
    const far = dist(p, carrier), slow = Math.hypot(carrier.vx, carrier.vz) < 1 && d < 2.6 && d >= far + 0.1, at = Math.atan2(p.x - carrier.x, p.z - carrier.z), to = at + clamp(wrap(Math.atan2(b.x - carrier.x, b.z - carrier.z) - at), -0.9, 0.9);
    if (slow) go(p, carrier.x + Math.sin(to) * 1.15, carrier.z + Math.cos(to) * 1.15, false, lv, 0.1);      // er steht und schirmt den Ball ab: um ihn herumgehen, sonst warten beide ewig
    else go(p, carrier.x + carrier.vx * 0.45 + gx / gl * gap, carrier.z + carrier.vz * 0.45 + gz / gl * gap, p.st > 0.2 && (d > 4 || !goalSide), lv, 0.1);
    const face = Math.abs(wrap(Math.atan2(b.x - p.x, b.z - p.z) - p.ry));
    if (d < 1.7 && d < dist(p, carrier) + 0.15 && face < 0.8 && !carrier.ghost && p.tkcd <= 0 && m.rng() < lv.tackle * dt) p.i.t++;
    return;
  }
  // Absichern: freien Gegner decken, sonst Raum vor dem Tor schließen
  const mark = foes.filter(o => o !== carrier).sort((u, v) => dist(u, own) - dist(v, own))[0];
  const t = mark || b;
  if (m.street) { const x = b.x - own.x, z = b.z - own.z, d = Math.hypot(x, z) || 1, k = clamp(d * 0.3, 1.4, 3.4) / d; return go(p, own.x + x * k, own.z + z * k, dist(p, own) > 6 && p.st > 0.2, lv, 0.4); }      // kein Torwart: Der zweite Mann steht zwischen Ball und leerem Tor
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
      const v = space * 0.3 + (laneClear(foes, b, c, p.team, 1.2) ? 1.6 : 0) + goalChance(foes, c, p.team) * 1.2 + ahead * 0.05 - dist(p, c) * 0.09 - (dist(c, b) < 5 ? 1.5 : 0);
      if (v > top) { top = v; a.px = c.x; a.pz = c.z; }
    }
  }
  if (held && held.t !== p.team) return go(p, dir * -6, p.z * 0.6, false, lv, 0.8);
  go(p, a.px, a.pz, p.st > 0.45, lv, 0.7);
}
