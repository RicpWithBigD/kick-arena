// Freistoß-Duell: je fünf Schüsse im Wechsel, bei Gleichstand Sudden Death (immer paarweise).
import { finale } from './party.js';
import { L, BR, ACT, clamp } from './core.js';
import { placeBall, bounceOff } from './ball.js';
import { resetKeeper } from './keeper.js';
import { aimAtGoal, LEVELS } from './bot.js';

export const SHOTS = 5, AIM_TIME = 12;
// Beide Spieler schießen in jeder Runde vom gleichen Punkt.
const SPOTS = [[12, 0], [12, 6.5], [12, -6.5], [9.5, 3], [9.5, -3]];

export function startDuel(m) {
  m.duel = { turn: 0, res: [[], []], st: 'prep', t: 0, sh: 0, wall: [] };
  m.g[0].off = 1;
  setup(m);
}

function setup(m) {
  const d = m.duel, [bx, bz] = SPOTS[Math.floor(d.turn / 2) % SPOTS.length];
  d.sh = d.turn % 2; d.st = 'prep'; d.t = 2.2; m.ph = 'duel';
  placeBall(m.b, bx, bz);
  const s = m.p[d.sh], k = m.p[1 - d.sh], g = m.g[1], a = Math.atan2(L - bx, -bz);
  Object.assign(s, { off: 0, x: bx - Math.sin(a) * 1.3, z: bz - Math.cos(a) * 1.3, ry: a, vx: 0, vz: 0, stun: 0, kcd: 0, act: 0, actT: 0, want: null, ai: {} });
  Object.assign(k, { off: 2, x: L + 5, z: 0, vx: 0, vz: 0, act: 0, actT: 0 });      // steht als Torwart im Tor
  resetKeeper(g); g.x = L - 0.6; g.human = k.bot ? -1 : 1 - d.sh; g.last = k.i.sh + k.i.p + k.i.t + k.i.k + k.i.hp;
  // Mauer: drei Dummys, etwas zur kurzen Ecke versetzt
  const side = bz === 0 ? (Math.floor(d.turn / 2) % 2 ? 1 : -1) : Math.sign(bz), wx = bx + Math.sin(a) * 6.5, wz = bz + Math.cos(a) * 6.5 + side * 0.7;
  d.wall = [-1, 0, 1].map(n => [Math.round((wx - Math.cos(a) * n * 0.62) * 100) / 100, Math.round((wz + Math.sin(a) * n * 0.62) * 100) / 100]);
}

export function wallContact(m, wall) {
  const b = m.b;
  for (const [x, z] of wall) {
    if (b.y < 1.95 && bounceOff(b, x, Math.min(b.y, 1.75), z, 0.26, 0.35) > 2) { m.emit('block', -1); m.kicks++; }
  }
}

function finish(m, goal) {
  const d = m.duel;
  if (d.st !== 'flight' && d.st !== 'aim') return;
  d.res[d.sh].push(goal ? 1 : 0); d.st = 'result'; d.t = 2.4; d.goal = goal ? 1 : 0;
  if (goal) { m.sc[m.p[d.sh].team]++; m.gl = m.p[d.sh].team; }
  const s = m.p[d.sh]; s.act = goal ? ACT.CHEER : ACT.SAD; s.actT = 9;
  m.emit(goal ? 'goal' : 'miss', d.sh);
}

export const duelGoal = m => finish(m, true);

export function stepDuel(m, dt) {
  const d = m.duel, s = m.p[d.sh], b = m.b;
  d.t -= dt;
  if (d.st === 'prep') { s.last.sh = s.i.sh; s.last.p = s.i.p; s.last.hp = s.i.hp; if (d.t <= 0) { d.st = 'aim'; d.t = AIM_TIME; d.kicks = m.kicks; m.emit('whistle', -1); } return; }
  if (d.st === 'aim') {
    if (s.bot && d.t < AIM_TIME - 1.6 && !d.shotBy) { d.shotBy = 1; aimAtGoal(m, s, LEVELS[m.level], 0.74 + m.rng() * 0.12); s.i.fs = m.rng() < 0.6 ? -Math.sign(s.i.tz) : 0; }
    if (m.kicks > d.kicks) { d.st = 'flight'; d.t = 3.2; } else if (d.t <= 0) finish(m, false);
    return;
  }
  if (d.st === 'flight') {
    const slow = Math.hypot(b.vx, b.vz) < 1.2 && b.y < BR + 0.1, away = b.vx < -0.5 && b.x < L - 1;
    if (m.g[1].hold > 0 || d.t <= 0 || slow || (away && d.t < 2.6)) finish(m, false);
    return;
  }
  if (d.t > 0) return;
  d.turn++; d.shotBy = 0;
  const pair = d.turn % 2 === 0;
  if (d.turn >= SHOTS * 2 && pair && m.sc[0] !== m.sc[1]) { m.ph = 'end'; finale(m); m.emit('end', -1); return; }
  setup(m);
  if (d.turn === SHOTS * 2) m.emit('sudden', -1);
}

export const packDuel = d => ({ n: d.turn, res: d.res, st: d.st, t: Math.round(clamp(d.t, 0, 99) * 10) / 10, sh: d.sh, w: d.wall, g: d.goal || 0 });
