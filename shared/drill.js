// Ablauf der Trainingsübungen im Match: Aufgaben stellen, Ergebnis feststellen, Punkte vergeben.
// Bewegung, Schuss, Pass, Ballphysik und Torwart kommen unverändert aus dem Spiel. Hier entsteht nur, was darum herum passiert.
// Punkte zählen allein, was tatsächlich geschehen ist, nie ein Würfelwurf.
import { L, GW, BR, GK, clamp, wrap } from './core.js';
import { placeBall, ballSpeed } from './ball.js';
import { resetPlayer } from './player.js';
import { resetKeeper } from './keeper.js';
import { shoot, pass, lob, canKick } from './kick.js';
import { thinkBot } from './bot.js';
import { ZONES, SPOTS, TARGETS, triesOf, cleanOpen } from './training.js';

/** Ergebnis eines Versuchs. Neue Arten hinten anhängen, Texte in client/training.js. */
export const HIT = { MISS: 0, ZONE: 1, GOAL: 2, HELD: 3, POST: 4, WALL: 5, PASS: 6, LOST: 7, LET_IN: 8, SAVE: 9, STAND: 10, LATE: 11, GATE: 12, CONE: 13, WRONG: 14, REDO: 15, FAR: 16 };
const AIM = 12, ROOM = 3.5, REST = 1.3, CONE = 0.2, REACT = 50, LIMIT = 75;

const mix = (list, r) => { const l = [...list]; for (let a = l.length - 1; a > 0; a--) { const c = Math.floor(r() * (a + 1)); [l[a], l[c]] = [l[c], l[a]]; } return l; };
/** Mauer aus Übungspuppen, 6,5 m vor dem Ball und etwas zur kurzen Ecke versetzt (wie im Freistoß-Duell). */
export function wallAt(bx, bz, men) {
  const a = Math.atan2(L - bx, -bz), side = bz ? Math.sign(bz) : 1, wx = bx + Math.sin(a) * 6.5, wz = bz + Math.cos(a) * 6.5 + side * 0.7;
  return Array.from({ length: men }, (_, k) => { const n = k - (men - 1) / 2; return [wx - Math.cos(a) * n * 0.62, wz + Math.sin(a) * n * 0.62]; });
}
/** Tore entlang eines Weges, quer zur Laufrichtung: [x1, z1, x2, z2] */
const along = (path, from, wide = 1.35) => path.map(([x, z], n) => { const a = path[n - 1] || from, b = path[n + 1] || [x + x - a[0], z + z - a[1]], dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz) || 1; return [x - dz / d * wide, z + dx / d * wide, x + dz / d * wide, z - dx / d * wide]; });

export function startDrill(m, def, open) {
  const flip = def.kind === 'run' && m.rng() < 0.5 ? -1 : 1, d = m.drill = { def, st: 'prep', t: 0, n: -1, of: triesOf(def), pts: 0, res: [], good: 0, clock: 0, pen: 0, last: null, seq: 0, wall: def.wall || [], gates: [], cones: [], down: [], gate: 0, at: [0, 0], on: -1, q: -1, kicks: 0, rest: 0, stand: 1, flip, tasks: def.kind === 'open' || !def.tasks ? [] : mix(def.tasks, m.rng), open: def.kind === 'open' ? cleanOpen(open) : null, over: 0 }; if (d.open?.task) Object.assign(d.open, { spot: 0, men: 0 });
  const g = m.g[1]; m.g[0].off = 1; g.off = def.keeper || def.kind === 'save' ? 0 : 1; g.human = def.kind === 'save' ? 0 : -1; g.ease = def.ease || 0;
  if (d.open) { g.off = d.open.keeper ? 0 : 1; g.ease = [0, 0.22, 0, -0.08][d.open.keeper]; }
  m.p.forEach((p, k) => { if (k) { p.back = 1e9; resetPlayer(p, ...(def.mates?.[k - 1] || [0, 6]), Math.PI / 2); } });
  if (def.kind === 'run') {
    const list = def.gates || along(def.path, def.from); d.gates = list.map(([a, b, c, e]) => [a, b * flip, c, e * flip]);
    for (const [a, b, c, e] of d.gates) for (const q of [[a, b], [c, e]]) if (!d.cones.some(o => Math.hypot(o[0] - q[0], o[1] - q[1]) < 0.3)) d.cones.push(q);
    d.down = d.cones.map(() => 0);
  }
  d.ph = m.ph; next(m); m.ph = 'cd'; m.ct = def.kind === 'run' || def.time ? 3 : def.kind === 'open' ? 0.4 : 1.4;
}

const face = (m, p, x, z, a, back) => { resetPlayer(p, x - Math.sin(a) * back, z - Math.cos(a) * back, a); p.off = 0; p.last.sh = p.i.sh; p.last.p = p.i.p; p.last.hp = p.i.hp; };
/** Ruhender Ball: wie Freistoß und Elfmeter im Match. Der Torwart bewegt sich erst nach dem Schuss. */
function setPiece(m, x, z, men) {
  const d = m.drill, a = Math.atan2(L - x, -z); placeBall(m.b, x, z); face(m, m.p[0], x, z, a, 1.2);
  d.wall = men ? wallAt(x, z, men) : []; m.fk = { k: 0, pen: x === L - 7 && z === 0 ? 1 : 0, kicks: m.kicks, t: 0 }; d.ph = 'fk'; m.ct = 999;
}

/** Nächsten Versuch aufbauen oder die Übung beenden. */
function next(m) {
  const d = m.drill, { def } = d, p = m.p[0], g = m.g[1]; d.n++;
  if (d.of && d.n >= d.of) return end(m);
  const task = d.tasks.length ? d.tasks[d.n % d.tasks.length] : null; d.task = task; d.st = 'prep'; d.t = def.time || def.fast ? 0.15 : 0.5; d.rest = 0; d.ph = 'play'; d.kicks = m.kicks; m.shot = null; m.touch = -1; g.hold = 0;
  if (!g.off && (!def.fast || !d.n)) { resetKeeper(g); g.x = L - (def.kind === 'save' ? 0.6 : 1); }
  if (def.kind === 'shot') {
    const [x, z] = task.b; d.on = task.z; placeBall(m.b, x, z);
    if (!def.time || !d.n) face(m, p, x, z, Math.atan2(L - x, -z), 2.2);
  } else if (def.kind === 'free' || def.kind === 'pen') { d.on = task.z; setPiece(m, ...task.b, def.men); }
  else if (def.kind === 'gate') {
    const [x, z] = def.from, [a, r] = task.g, gx = x + Math.cos(a) * r, gz = z + Math.sin(a) * r, s = Math.sin(a) * 1.1, c = Math.cos(a) * 1.1;
    placeBall(m.b, x, z); face(m, p, x, z, Math.PI / 2, 0.7); d.gates = [[gx - s, gz + c, gx + s, gz - c]]; d.cones = [[gx - s, gz + c], [gx + s, gz - c]]; d.down = [0, 0];
  } else if (def.kind === 'mate') {
    placeBall(m.b, ...def.from); face(m, p, ...def.from, Math.PI / 2, 0.7); d.q = task.q + 1;
    if (!def.runs || !d.n) m.p.forEach((q, k) => { if (k) { const [x, z] = def.mates[k - 1]; resetPlayer(q, x, z, -Math.PI / 2); } });
  } else if (def.kind === 'run') { const [x, z] = def.from; placeBall(m.b, x, z * d.flip); face(m, p, x, z * d.flip, Math.PI / 2, 0.8); }
  else if (def.kind === 'save') {
    Object.assign(p, { off: 2, x: L + 5, z: 0, vx: 0, vz: 0 }); const who = m.p[1 + (task.q || 0)], [x, z] = task.b; d.q = 1 + (task.q || 0); placeBall(m.b, x, z);
    m.p.forEach((q, k) => { if (k && (q === who || !d.n)) { const at = q === who ? task.b : def.tasks.find(t => t.q === k - 1).b; face(m, q, ...at, Math.atan2(L - at[0], -at[1]), 1.3); } }); d.t = def.fast ? 0.55 : 1.2; g.last = presses(p);
  } else {                                                   // freies Training
    const [, x, z] = SPOTS[d.open.spot];
    if (d.open.spot) setPiece(m, x, z, x === L - 7 && !z ? 0 : d.open.men); else { if (!d.n) { face(m, p, 8, 0, Math.PI / 2, 0.8); d.wall = d.open.men ? wallAt(14, 0, d.open.men) : []; } const o = d.open.task === 2 ? m.p[1] : p; if (!d.n) themed(m); placeBall(m.b, o.x + Math.sin(o.ry) * 0.8, o.z + Math.cos(o.ry) * 0.8); }
    d.t = 0; d.rq = p.i.rq;
  }
  d.at = [m.b.x, m.b.z];
}
const presses = p => p.i.sh + p.i.p + p.i.t + p.i.k + p.i.hp;

function end(m) { const d = m.drill; if (d.def.kind === 'run') d.n = 1; d.over = 1; d.st = 'end'; m.ph = 'end'; m.emit('end', -1); }

/** Versuch werten: Art, Punkte, dazu Genauigkeit und Kraft oder Tempo in Prozent für die Anzeige. */
function score(m, kind, pts = 0, a = 0, b = 0, rest = REST) {
  const d = m.drill; if (d.rest) return; pts = Math.round(pts); d.pts += pts; d.last = [++d.seq, kind, pts, Math.round(a * 100), Math.round(b * 100)]; m.emit('drill', 0, kind, pts);
  if (kind === HIT.REDO) d.tasks.splice(d.n + 1, 0, d.task), d.of++, d.res.push(-1); else { d.res.push(pts > 0 ? 1 : 0); if (pts > 0) d.good++; }
  d.rest = 1; d.st = 'result'; d.t = d.def.time ? 0.45 : d.def.fast ? 0.75 : rest;
}
/** Kraft 0 bis 1 aus dem Tempo beim Schuss: 14 m/s gefühlvoll, 28 m/s Vollspann. */
const force = m => clamp(((m.shot?.v || 0) - 14) / 14, 0, 1);

/** Ball im Tor (aus stepMatch). */
export function drillGoal(m, side) {
  const d = m.drill, { def } = d, b = m.b; if (d.rest) return;
  if (def.kind === 'open') { m.sc[0]++; d.rest = 1; d.st = 'result'; d.t = 1.6; m.emit('drill', 0, HIT.GOAL, 0); return; }
  if (def.kind === 'run') { if (def.shoot && d.gate >= d.gates.length && side === 1) finish(m); return; }
  if (def.kind === 'save') return side === 1 ? score(m, HIT.LET_IN) : undefined;
  if (side !== 1 || !['shot', 'free', 'pen'].includes(def.kind)) return;
  const pow = force(m);
  if (d.on >= 0) {
    const [z, y, r] = ZONES[d.on], off = Math.hypot(b.z - z, b.y - y); if (off < r + BR / 2) { const near = 1 - clamp(off / r, 0, 1); return score(m, HIT.ZONE, 100 + near * 50 + pow * 30, near, pow); }
    return score(m, HIT.GOAL, def.kind === 'shot' ? 20 : 40, 0, pow);
  }
  const near = clamp((Math.abs(b.z) - 0.8) / (GW - 1.3), 0, 1);      // Abstand zur Tormitte: Genau dort steht der Torwart
  score(m, HIT.GOAL, 100 + near * 50 + pow * 30, near, pow);
}

/** Uhr bei Dribbelübungen anhalten: Sollzeit durch gebrauchte Zeit, samt Zuschlägen. */
function finish(m) { const d = m.drill, t = d.clock + d.pen; d.pts = Math.min(2000, Math.round(1000 * d.def.par / t)); d.good = 1; d.res = [1]; d.last = [++d.seq, HIT.GATE, d.pts, 0, 0]; m.emit('drill', 0, HIT.GATE, d.pts); end(m); }

/** Ballbahn zwischen zwei Schritten kreuzt die Strecke (x1, z1)-(x2, z2). Rückgabe: Lage 0 bis 1 auf der Strecke, sonst -1. */
function cross(o, b, [x1, z1, x2, z2]) {
  const rx = b.x - o.x, rz = b.z - o.z, sx = x2 - x1, sz = z2 - z1, q = rx * sz - rz * sx; if (Math.abs(q) < 1e-9) return -1;
  const t = ((x1 - o.x) * sz - (z1 - o.z) * sx) / q, u = ((x1 - o.x) * rz - (z1 - o.z) * rx) / q; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? u : -1;
}

/** Trainer und Mitspieler laufen: gleiche Eingaben wie jeder Spieler, kein eigener Bewegungsweg. */
function walk(p, x, z, pace = 0.6) { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), k = d < 0.4 ? 0 : Math.min(1, d) * pace; p.i.x = d ? dx / d * k : 0; p.i.z = d ? dz / d * k : 0; p.i.s = 0; }
const turn = (p, x, z, dt) => { p.ry = wrap(p.ry + wrap(Math.atan2(x - p.x, z - p.z) - p.ry) * Math.min(1, dt * 9)); };

/** Einmal je Takt vor den Spielern. Liefert false, wenn die Übung zu Ende ist. */
export function stepDrill(m, dt) {
  const d = m.drill, { def } = d, b = m.b, me = m.p[0], g = m.g[1], o = d.was || { x: b.x, z: b.z };
  if (d.ph) { m.ph = d.ph; d.ph = ''; }
  d.was = { x: b.x, z: b.z }; d.clock += dt; d.t -= dt; mates(m, dt); solid(m);
  if (def.time && d.clock >= def.time && d.st !== 'flight') { end(m); return false; }
  if (def.kind === 'open') { openPlay(m); return true; }
  if (def.kind === 'run') return course(m, o);
  if (def.kind === 'save') g.last = d.st === 'prep' && !def.fast ? presses(me) : g.last;
  if (d.st === 'result') { if (d.t <= 0) { next(m); if (d.ph) { m.ph = d.ph; d.ph = ''; } d.was = null; } return !d.over; }
  if (d.st === 'prep') { if (def.kind === 'save') aimed(m, dt); else if (d.t <= 0) { d.st = 'go'; d.t = AIM; } if (d.st === 'prep' && m.kicks > d.kicks && m.shot) d.st = 'go'; if (d.st === 'prep') return true; }
  if (d.st === 'go') {
    if (m.kicks > d.kicks && m.touch === 0 && b.own < 0) { d.st = 'flight'; d.took = AIM - d.t; d.t = 3.4; d.from = m.shot?.id; }
    else if (d.t <= 0) score(m, HIT.LATE);
    else if (def.kind === 'shot' && Math.hypot(b.x - d.task.b[0], b.z - d.task.b[1]) > ROOM) score(m, HIT.FAR);      // geschossen wird von der Stelle, nicht nach einem Lauf bis vor das Tor
    return true;
  }
  flight(m, o); return true;
}

/** Was ist aus dem Ball geworden? */
function flight(m, o) {
  const d = m.drill, { def } = d, b = m.b, g = m.g[1], slow = ballSpeed(b) < 1.2 && b.y < BR + 0.1, quick = clamp(1 - ((d.took || 0) - 0.9) / 2.6, 0, 1);
  if (def.kind === 'gate') {
    const u = cross(o, b, d.gates[0]);
    if (u >= 0) { const near = 1 - Math.abs(u - 0.5) * 2; return score(m, HIT.PASS, 100 + near * 30 + quick * REACT, near, quick); }
    if (slow || b.own >= 0 || d.t < 1 || Math.hypot(b.x - def.from[0], b.z - def.from[1]) > 14) score(m, HIT.LOST); return;
  }
  if (def.kind === 'mate') {
    if (b.own > 0 || (m.touch > 0 && m.touch !== d.seenTouch)) { const q = b.own > 0 ? b.own : m.touch; return q === d.q ? score(m, HIT.PASS, 100 + quick * REACT, 1, quick) : score(m, HIT.WRONG); }
    if (slow || b.own === 0 || d.t <= 0) score(m, HIT.LOST); return;
  }
  const saved = g.hold > 0 || (m.touch === -1 && m.kicks > (d.from ?? 1e9) && g.kcd > 0);
  if (def.kind === 'save') {
    if (saved) return score(m, d.stand ? HIT.STAND : HIT.SAVE, 100 + (d.stand ? def.stand : 0), 1, 0);
    d.stand = g.act !== GK.DIVE && g.act !== GK.DOWN && g.act !== GK.JUMP ? 1 : 0;
    if (slow || d.t <= 0 || (b.vx < -0.5 && b.x < L - 1)) score(m, HIT.REDO);      // Schuss ging am Tor vorbei oder an den Pfosten: zählt nicht, kommt noch einmal
    return;
  }
  if (saved && (g.hold > 0 || b.vx < 0)) return score(m, HIT.HELD);
  const away = b.vx < -0.5 && d.t < 3.1; if (slow || d.t <= 0 || away) score(m, m.wood >= m.shot?.t ? HIT.POST : d.block >= m.shot?.t ? HIT.WALL : HIT.MISS);
}

/** Torwarttraining: Der Schütze dreht sich kurz vor dem Schuss in die Ecke, in die er schießt. */
function aimed(m, dt) {
  const d = m.drill, q = m.p[d.q], { to, pw } = d.task; if (d.t < (d.def.fast ? 0.3 : 0.45)) turn(q, L, to[0], dt);
  if (d.t > 0 || !canKick(m, q)) return;
  d.stand = 1; shoot(m, q, { m: 1, tx: L, tz: to[0], ty: to[1], pw, fs: 0, x: 0, z: 0 }); d.st = 'flight'; d.t = 3; d.from = m.kicks;
}

/** Dribbelübungen: Tore der Reihe nach, mit Ball am Fuß. */
function course(m, o) {
  const d = m.drill, b = m.b, me = m.p[0], { def } = d; if (d.st === 'prep') d.st = 'go';
  if (d.clock + d.pen > LIMIT) { d.pts = Math.round(300 * d.gate / (d.gates.length + (def.shoot ? 1 : 0))); d.last = [++d.seq, HIT.LATE, d.pts, 0, 0]; end(m); return false; }
  d.cones.forEach(([x, z], k) => { if (!d.down[k] && ((b.y < 0.6 && Math.hypot(b.x - x, b.z - z) < CONE + BR - 0.06) || Math.hypot(me.x - x, me.z - z) < CONE + 0.2)) { d.down = d.down.map((v, n) => n === k ? 1 : v); d.pen++; d.last = [++d.seq, HIT.CONE, 0, 0, 0]; m.emit('drill', 0, HIT.CONE, 0); } });
  const left = d.gates[d.gate];
  if (left) {
    if (cross(o, b, left) >= 0 && Math.hypot(b.x - me.x, b.z - me.z) < 2.6) { d.gate++; if (d.gate < d.gates.length || def.shoot) { d.last = [++d.seq, HIT.GATE, 0, 0, 0]; m.emit('drill', 0, HIT.GATE, 0); } else { finish(m); return false; } }
    return true;
  }
  // Abschluss: Ging der Schuss daneben, liegt der Ball wieder am letzten Tor.
  if (m.shot && m.shot.id !== d.from && ((b.vx < 0.5 && m.time - m.shot.t > 0.4) || ballSpeed(b) < 1 || m.time - m.shot.t > 3)) { d.from = m.shot.id; d.pen += 2; const [a, c, e, f] = d.gates.at(-1); placeBall(b, (a + e) / 2, (c + f) / 2); d.last = [++d.seq, HIT.MISS, 0, 0, 0]; m.emit('drill', 0, HIT.MISS, 0); }
  return !d.over;
}

function mates(m, dt) {
  const d = m.drill, { def } = d, me = m.p[0], b = m.b;
  m.p.forEach((q, k) => {
    if (!k || def.kind === 'save') return;
    if (def.runs) { const lane = def.mates[k - 1][0]; q.way ??= k === 1 ? 1 : -1; if (Math.abs(q.z) > 10.5) q.way = -Math.sign(q.z); const at = d.st === 'flight' && k === d.q && b.vx > 1 ? b.z + b.vz / b.vx * (lane - b.x) : 99; if (b.own === k) walk(q, q.x, q.z); else if (Math.abs(at - q.z) < 2.5) walk(q, lane, at, 1);      // läuft dem Pass entgegen, wenn er in der Nähe ankommt
      else walk(q, lane, q.way * 12, 0.62); return; }
    if (def.kind !== 'open') { q.i.x = q.i.z = 0; turn(q, b.x, b.z, dt); return; }
    if (d.open.task) { theme(m, q, k, dt); return; }
    // Mitspieler im freien Training: hält Abstand, nimmt den Ball an und spielt ihn zurück.
    if (b.own === k) { q.i.x = q.i.z = 0; turn(q, me.x, me.z, dt); q.held = (q.held || 0) + dt; if (q.held > 0.55 && canKick(m, q)) { q.held = 0; pass(m, q, q.i, me); } return; }
    q.held = 0; const free = b.own < 0 && ballSpeed(b) < 9 && m.touch !== k && Math.hypot(b.x - q.x, b.z - q.z) < 5 && Math.hypot(b.x - me.x, b.z - me.z) > 3;
    if (free) walk(q, b.x, b.z, 0.9); else { walk(q, clamp(me.x + 3, -L + 4, L - 8), me.z > 0 ? me.z - 9 : me.z + 9, 0.8); if (!q.i.x && !q.i.z) turn(q, b.x, b.z, dt); }
  });
}

/** Themen im freien Training. Aufstellung beim Betreten: */
function themed(m) {
  const { task } = m.drill.open, me = m.p[0]; if (!task) return; resetPlayer(me, task === 2 ? 8 : -12, 0, task === 2 ? -Math.PI / 2 : Math.PI / 2);
  m.p.forEach((q, k) => { if (k) { const [x, z] = task === 1 ? TARGETS[k - 1] : task === 2 ? [-7, 0] : [0, 0]; resetPlayer(q, x, z, Math.atan2(me.x - x, me.z - z)); } });
}
/** Trainer und Mitspieler darin: dieselben Pässe, Laufwege und Zweikämpfe wie im Match, hier wird nur entschieden, wann. */
function theme(m, q, k, dt) {
  const d = m.drill, { task } = d.open, me = m.p[0], b = m.b, mine = b.own === k; q.held = mine ? (q.held || 0) + dt : 0;
  if (task === 3) {                                          // Gegner: verteidigt wie ein mittlerer Bot, gibt den Ball nach einem Gewinn zurück
    if (mine) { q.i.x = q.i.z = q.i.s = 0; turn(q, me.x, me.z, dt); if (q.held > 0.7 && canKick(m, q)) pass(m, q, q.i, me); return; }
    if (b.own === 0 && Math.hypot(q.x - me.x, q.z - me.z) < 11) return thinkBot(m, q, dt); return walk(q, clamp(me.x + 7, -L + 3, L - 6), me.z * 0.7, 0.8);
  }
  const home = task === 1 ? TARGETS[k - 1] : [clamp(me.x - 15, -L + 3, L - 18), me.z * 0.5], away = Math.hypot(b.x - me.x, b.z - me.z) > 3 && ballSpeed(b) < 7 && b.own < 0;
  if (mine) {
    q.i.x = q.i.z = 0; turn(q, me.x, me.z, dt); if (q.held < (task === 2 ? 1.1 : 0.6) || !canKick(m, q)) return; if (task === 1) return pass(m, q, q.i, me);
    const kind = d.serve = ((d.serve ?? -1) + 1) % 3, dx = me.x - q.x, dz = me.z - q.z, l = Math.hypot(dx, dz) || 1, off = [0.35, -0.3, -0.8][kind]; return lob(m, q, q.i, { x: me.x + dx / l * off, z: me.z + dz / l * off, vx: me.vx, vz: me.vz });      // der Reihe nach Brust, Oberschenkel, Fuß
  }
  const nearest = m.p.every((o, j) => !j || o === q || Math.hypot(o.x - b.x, o.z - b.z) >= Math.hypot(q.x - b.x, q.z - b.z));
  if (b.own < 0 && ((away && nearest && (task === 2 || ballSpeed(b) < 2 || Math.hypot(b.x - q.x, b.z - q.z) < 7)) || (m.touch === 0 && b.vx * (q.x - b.x) + b.vz * (q.z - b.z) > 0 && Math.hypot(b.x - q.x, b.z - q.z) < 4))) return walk(q, b.x, b.z, 0.9);
  if (Math.hypot(q.x - home[0], q.z - home[1]) > 1) walk(q, ...home, 0.8); else { q.i.x = q.i.z = 0; turn(q, b.x, b.z, dt); }
}

/** Übungspuppen sind fest: niemand läuft hindurch. */
function solid(m) { for (const [x, z] of m.drill.wall) for (const p of m.p) { if (p.off) continue; const dx = p.x - x, dz = p.z - z, r = Math.hypot(dx, dz); if (r < 0.6 && r > 0.001) { p.x = x + dx / r * 0.6; p.z = z + dz / r * 0.6; } } }

/** Freies Training: Ball auf Wunsch neu, nach einem Tor von selbst. */
function openPlay(m) {
  const d = m.drill, p = m.p[0], g = m.g[1], ask = p.i.rq && !d.rq; d.rq = p.i.rq; if (d.st === 'prep') d.st = 'go';
  const spot = d.open.spot, gone = spot && d.st === 'go' && m.kicks > d.kicks && m.shot && m.time - m.shot.t > 2.6; if (gone) { d.st = 'result'; d.t = 0.3; d.rest = 1; }
  if (ask || (d.st === 'result' && d.t <= 0)) { g.hold = 0; next(m); if (d.ph) { m.ph = d.ph; d.ph = ''; } d.st = 'go'; }
}

/** Zustand für die Anzeige. Listen werden nie verändert, sondern ersetzt: Die Wiederholung merkt sie sich. */
export function packDrill(m) {
  const d = m.drill, { def } = d; return { id: def.id, st: d.st, n: d.n, of: d.of, pts: d.pts, res: [...d.res], good: d.good, last: d.last, clock: d.clock, left: def.time ? Math.max(0, def.time - d.clock) : 0, aim: d.st === 'go' && AIM - d.t > 5 ? Math.max(0, d.t) : 0, pen: d.pen, on: d.on, q: def.kind === 'mate' || def.kind === 'save' ? d.q : -1, at: d.at, room: def.kind === 'shot' ? d.task?.b : null, w: d.wall, gates: d.gates, gate: d.gate, cones: d.cones, down: d.down, open: d.open, over: d.over };
}
/** Wie lange darf ein Durchlauf höchstens dauern (Sekunden)? Danach bricht auch der Server ab. */
export const longest = def => def.time ? def.time + 8 : def.kind === 'run' ? LIMIT + 8 : triesOf(def) * 18 + 10;
