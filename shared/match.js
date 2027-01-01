// Match-Simulation. Läuft auf dem Server (online) und im Browser (solo) mit exakt demselben Code.
// Straßenfußball (street.js) läuft mit denselben Phasen auf einem kleineren Platz.
// Phasen: cd (Countdown) · play · goal · foul · fk (Standard) · duel (Freistoß-Duell) · end
import { L, GW, TICK, ACT, BR, createRng } from './core.js';
import { createBall, placeBall, flyBall, collideArena, goalAt, ballSpeed } from './ball.js';
import { TRICKS, createPlayer, resetPlayer, stepPlayer, cleanInput, emptyInput, packSelf, packMove } from './player.js';
import { canKick, shoot, pass, lob, controlBall, bodyContact, resolveTackle, trickOnBall } from './kick.js';
import { createKeeper, resetKeeper, stepKeeper, keeperContact } from './keeper.js';
import { createRef, callFoul, stepFoul, stepRef, botSetPiece } from './referee.js';
import { startDuel, stepDuel, duelGoal, wallContact, packDuel } from './duel.js';
import { startDrill, stepDrill, drillGoal, packDrill } from './drill.js';
import { STREET, START, startStreet, trace, scorer, counts, goalKick, stumble, won, onField } from './street.js';
import { thinkBot } from './bot.js';
import { startParty, stepParty, finale, rate, LONG, SHORT } from './party.js';
import { createTally, packTally } from './stats.js';
import { createWatch, inspect, refill, resumeWatch } from './fair.js';

export const OPENING = 5.2;                                   // erster Anstoß: Einlauf-Kamera, dann Countdown ab 3
const MAX_QUEUE = 8, KEEP = 3, CATCH_UP = 36, WINDOW = 45, HISTORY = 20;

export function createMatch(o) { const m = { field: o.mode === 'street' ? STREET : null }; return onField(m, () => build(m, o)); }
function build(m, { roster, time = 300, mode = 'match', level = 1, drill = null, open, seed = (Math.random() * 2 ** 32) >>> 0 }) {
  Object.assign(m, { mode, level, rng: createRng(seed), time: 0, tl: time, ph: 'cd', ct: OPENING, ot: 0, sc: [0, 0], gl: 0, round: 0,
    p: roster.map(createPlayer), g: [createKeeper(0), createKeeper(1)], b: createBall(), rf: createRef(),
    order: roster.map((_, i) => i), kicks: 0, touch: -1, shot: null, ownT: 9, foul: null, fk: null, duel: null, drill: null, street: null, events: [], past: [], full: time, tally: roster.map(createTally), goals: [], flow: { who: -1, prev: -1, pass: -1 }, stats: { shots: [0, 0], saves: [0, 0], fouls: [0, 0], poss: [0, 0] } });
  m.emit = (type, who = -1, a = 0, b = 0, c) => {
    m.events.push(c === undefined ? [type, who, a, b] : [type, who, a, b, c]); if (type === 'post') m.wood = m.time; count(m, type, who, a, b, c);
    if (m.events.length > 60) m.events.shift();
    const p = m.p[who];
    if (m.street && p && ['shot', 'pass', 'block', 'tackle'].includes(type)) trace(m, who);
    if (type === 'shot' && p) m.stats.shots[p.team]++;
    if (type === 'foul' && p) m.stats.fouls[p.team]++;
    if ((type === 'save' || type === 'catch') && m.shot) { m.stats.saves[1 - m.p[m.shot.by].team]++; m.shot = null; }
  };
  if (mode === 'street') startStreet(m);
  kickoff(m);
  if (mode === 'duel') startDuel(m); else if (drill) startDrill(m, drill, open);
  return m;
}

/** Leistung der einzelnen Spieler mitzählen. Reine Buchführung, wirkt nie auf das Spiel zurück. */
function count(m, type, who, a, b, c) {
  const t = m.tally[who];
  if (type === 'shot' && t) t.sh++; else if (type === 'pass' && t) { follow(m); m.flow.pass = who; } else if (type === 'tackle' && a && t) t.tk++;
  else if (type === 'card' && t) { if (a === 1) t.y++; else if (a === 2) t.r++; } else if (type === 'foul') { if (t) t.fl++; afresh(m); }
  else if ((type === 'save' || type === 'catch') && m.duel && m.tally[m.g[1].human]) m.tally[m.g[1].human].sv++;
  else if (type === 'goal') { if (t) t[a ? 'og' : 'g']++; if (m.tally[c]) m.tally[c].a++; if (!m.duel) m.goals.push([m.gl, who, c ?? -1, Math.round(m.full - m.tl), a, b % 10]); }
}
/** Wer hatte den Ball vor wem? Daraus ergeben sich Vorlagen und angekommene Pässe. Berührt ihn ein Gegner oder hält ihn der Torwart, beginnt die Kette neu. */
function follow(m) {
  const f = m.flow; if (m.touch === f.who) return; const mate = m.p[m.touch] && m.p[f.who] && m.p[m.touch].team === m.p[f.who].team;
  if (mate && f.pass === f.who) m.tally[f.who].ps++; f.prev = mate ? f.who : -1; f.who = m.touch; f.pass = -1;
}
const afresh = m => { m.touch = -1; m.flow = { who: -1, prev: -1, pass: -1 }; };

function kickoff(m) {
  const size = m.p.length / 2, seen = [0, 0];
  for (const p of m.p) {
    const k = seen[p.team]++, s = p.team ? 1 : -1;
    if (p.off && p.back <= m.round) { p.off = p.yc = p.fc = p.wn = 0; m.emit('back', m.p.indexOf(p)); }      // Strafe verbüßt, neuer Anfang
    if (m.street) resetPlayer(p, s * START[k][0], size === 1 ? 0 : START[k][1], p.team ? -Math.PI / 2 : Math.PI / 2); else if (p.off) resetPlayer(p, s * 5, 20, Math.PI); else resetPlayer(p, s * (k ? 13 : 8), size === 1 ? 0 : k ? -5 : 5, p.team ? -Math.PI / 2 : Math.PI / 2);
  }
  placeBall(m.b, 0, 0); m.g.forEach(resetKeeper); m.shot = null; afresh(m);
}

export function setInput(m, j, raw) { const p = m.p[j]; if (p && !p.bot) p.i = cleanInput(raw); }

/** Online: Eingaben werden der Reihe nach verarbeitet, genau eine pro Simulationsschritt. */
export function queueInput(m, j, list) {
  const p = m.p[j];
  if (!p || p.bot || !Array.isArray(list)) return; p.fp ??= createWatch();
  let last = p.queue.length ? p.queue[p.queue.length - 1].n : p.ack; const l = [];
  for (const raw of list.slice(-600)) { const i = cleanInput(raw); if (i.n > last) { last = i.n; l.push(inspect(p.fp, i, raw, m.time)); } }      // wiederholte und alte Eingaben zählen nicht
  p.queue.push(...l.slice(-CATCH_UP - KEEP));      // geprüft wird alles, gespielt nur, was noch aufzuholen ist: Sonst sähe der nächste Schuss zu früh aus
  while (p.queue.length > (p.idle ? CATCH_UP + KEEP : MAX_QUEUE)) p.queue.shift();
}

/**
 * Nächste Eingabe holen. Fehlt sie, läuft die Figur mit der letzten Eingabe weiter, und p.mark merkt sich den Stand bis zur
 * letzten echten Eingabe. Kommen die Eingaben nach, wird ab dort neu gerechnet: Keine Zeit zählt doppelt, nichts geht verloren.
 */
function nextInput(m, p) {
  if (m.ph !== 'play' || p.stun > 0) p.mark = null;
  if (p.idle && p.queue.length) catchUp(m, p);
  if (!p.queue.length) {
    p.low = 0;
    if (!p.ack) return;
    if (!p.idle++ && m.ph === 'play' && p.stun <= 0) p.mark = packMove(p);
    if (p.idle === 12 && p.fp) p.fp.gaps++; if (p.idle > CATCH_UP) p.mark = null;
    if (p.idle > 30) p.i = { ...p.i, x: 0, z: 0, s: 0 };       // halbe Sekunde ohne Nachricht: stehen bleiben statt blind weiterlaufen
    return;
  }
  p.i = p.queue.shift(); p.idle = 0; p.mark = null; p.low = Math.min(p.low, p.queue.length);
  // Der Puffer passt sich an: Schwankt die Leitung weniger, wird er wieder kürzer.
  if (++p.lowT >= WINDOW) { if (p.low > 1) p.i = p.queue.shift(); p.lowT = 0; p.low = 99; }
  p.ack = p.i.n;
}

function catchUp(m, p) {
  if (!p.mark) { while (p.queue.length > KEEP) p.i = p.queue.shift(); return; }   // zu lange weg: Altes verwerfen, sonst bliebe die Steuerung verzögert
  const { x, z, has } = p, mine = m.b.own === m.p.indexOf(p), run = () => { const s = stepPlayer(p, p.i, TICK, false); if (s) startAct(m, p, s); };
  Object.assign(p, p.mark, { last: { ...p.last, ...p.mark.last } });
  while (p.idle && p.queue.length) { p.i = p.queue.shift(); p.ack = p.i.n; p.idle--; run(); }
  if (p.idle) { p.mark = packMove(p); for (let n = p.idle; n > 0; n--) run(); }
  p.has = has; if (mine) { m.b.x += p.x - x; m.b.z += p.z - z; }     // Ball am Fuß bleibt am Fuß
}

function startAct(m, p, started) {
  p.act = started === 'tackle' ? ACT.TACKLE : TRICKS[p.tt].act; p.actT = started === 'tackle' ? 0.55 : TRICKS[p.tt].time;
  if (started === 'tackle') p.tkD = Math.hypot(m.b.x - p.x, m.b.z - p.z);      // war der Ball beim Absprung überhaupt erreichbar? (referee.js)
  if (started === 'trick') { p.tc = 0; trickOnBall(m, p); m.emit('trick', m.p.indexOf(p), p.tt); }
}

/** Kurzes Gedächtnis für den Verzögerungsausgleich bei Zweikämpfen (siehe seenBy in kick.js). */
function remember(m) {
  if (!m.p.some(p => !p.bot && p.i.vt)) return;
  m.past.push({ t: m.time, x: m.b.x, z: m.b.z, y: m.b.y, kicks: m.kicks, own: m.b.own, p: m.p.map(q => [q.x, q.z]) });
  if (m.past.length > HISTORY) m.past.shift();
}

export function setBot(m, j, on) {
  const p = m.p[j];
  if (!p) return;
  p.bot = on ? 1 : 0; p.queue = []; p.ai = {}; p.idle = 0; p.low = 99; p.lowT = 0; p.mark = null;
  if (p.fp) resumeWatch(p.fp); p.i = { ...emptyInput(), sh: p.last.sh, p: p.last.p, t: p.last.t, k: p.last.k, hp: p.last.hp };
  if (!on) { p.ack = 0; p.last = { sh: 0, p: 0, t: 0, k: 0, hp: 0 }; p.i = emptyInput(); }
  if (m.duel) { const g = m.g[1], k = 1 - m.duel.sh; g.human = m.p[k].bot ? -1 : k; g.last = 0; }
}

function actions(m, p, i, kicker) {
  if (i.sh > p.last.sh) { p.last.sh = i.sh; p.want = { k: 'shot', i: { ...i }, t: 0.28 }; }
  if (i.p > p.last.p) { p.last.p = i.p; p.want = { k: 'pass', i: { ...i }, t: 0.28 }; }
  if (i.hp > p.last.hp) { p.last.hp = i.hp; if (m.ph !== 'duel') p.want = { k: 'lob', i: { ...i }, t: 0.28 }; }
  if (!p.want) return;
  if (!kicker && m.ph !== 'play') { p.want = null; return; }
  if (canKick(m, p)) { const w = p.want; p.want = null; if (w.k === 'shot') shoot(m, p, w.i); else if (w.k === 'lob') lob(m, p, w.i); else pass(m, p, w.i); }
  else if ((p.want.t -= TICK) <= 0) { if (!p.act) { p.act = p.want.k === 'shot' ? ACT.SHOOT : p.want.k === 'lob' ? ACT.CHIP : ACT.PASS; p.actT = 0.3; } p.want = null; }
}

function stepPlayers(m, dt) {
  const kicker = m.ph === 'fk' ? m.p[m.fk.k] : m.ph === 'duel' && m.duel.st === 'aim' ? m.p[m.duel.sh] : null;
  // Zufällige Reihenfolge pro Schritt: kein Team hat einen eingebauten Vorteil.
  for (let a = m.order.length - 1; a > 0; a--) { const c = Math.floor(m.rng() * (a + 1)); [m.order[a], m.order[c]] = [m.order[c], m.order[a]]; }
  if (m.ph === 'play' && !m.drill) for (const k of m.order) { const p = m.p[k]; if (p.bot && !p.off) thinkBot(m, p, dt); }
  for (const k of m.order) {
    const p = m.p[k];
    p.kcd -= dt; p.actT -= dt; if (p.actT <= 0) p.act = 0;
    if (p.off) continue;
    const started = stepPlayer(p, p.i, dt, m.ph !== 'play');
    if (started) startAct(m, p, started);
  }
  for (const k of m.order) if (!m.p[k].off) { actions(m, m.p[k], m.p[k].i, m.p[k] === kicker); }
  if (m.ph === 'play') for (const k of m.order) resolveTackle(m, m.p[k], (p, q, angle) => (m.street ? stumble(p) : callFoul(m, p, q, angle)));
  separate(m);
}

/** Körperkontakt: Alle Paare werden aus demselben Stand berechnet und dann gemeinsam angewendet, damit die Reihenfolge nichts ändert. */
function separate(m) {
  const add = m.p.map(() => [0, 0, 0, 0]);
  for (let a = 0; a < m.p.length; a++) for (let c = a + 1; c < m.p.length; c++) {
    const p = m.p[a], q = m.p[c], dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
    if (p.off || q.off || d >= 0.8 || d < 0.001) continue;
    const nx = dx / d, nz = dz / d, k = (0.8 - d) / 2, push = Math.max(0, (p.vx - q.vx) * nx + (p.vz - q.vz) * nz) * 0.5;      // gleich schwere Körper teilen sich das Tempo aufeinander zu
    const A = add[a], C = add[c]; A[0] -= nx * k; A[1] -= nz * k; A[2] -= nx * push; A[3] -= nz * push; C[0] += nx * k; C[1] += nz * k; C[2] += nx * push; C[3] += nz * push;
  }
  m.p.forEach((p, n) => { p.x += add[n][0]; p.z += add[n][1]; p.vx += add[n][2]; p.vz += add[n][3]; });
}

/** Szene überspringen: erst wenn alle Menschen im Match weiter wollen. Bots stimmen immer zu. */
const allSkip = m => { const l = m.p.filter(p => !p.bot); return l.length > 0 && l.every(p => p.i.sk > p.skip); };
const ending = m => { m.ph = 'end'; m.ct = 0; finale(m); m.emit('end', -1); };

/** Ball in kleinen Teilschritten bewegen, damit harte Schüsse nichts durchschlagen. */
function stepBall(m, dt) {
  const b = m.b;
  if (m.g.some(g => g.hold > 0)) return 0;
  const n = Math.min(6, Math.max(1, Math.ceil(ballSpeed(b) * dt / 0.16)));
  const hit = (type, v) => { m.kicks++; m.emit(type, -1, Math.round(v)); };
  for (let k = 0; k < n; k++) {
    const thump = flyBall(b, dt / n);
    if (thump > 4) m.emit('bounce', -1, Math.round(thump));
    if (m.duel) wallContact(m, m.duel.wall); else if (m.drill?.wall.length) { const k = m.kicks; wallContact(m, m.drill.wall); if (m.kicks > k) m.drill.block = m.time; }
    collideArena(b, hit);
    if (m.ph === 'play') bodyContact(m);
    if (m.ph !== 'goal') for (const g of m.g) if (keeperContact(m, g)) return 0;
    const goal = goalAt(b);
    if (goal && m.ph !== 'goal' && !m.drill?.rest) return goal;
  }
  if (!Number.isFinite(b.x + b.y + b.z + b.vx + b.vy + b.vz) || Math.abs(b.x) > L + 6) placeBall(b, 0, 0);
  return 0;
}

export function stepMatch(m, dt = TICK) { onField(m, () => step(m, dt)); }
function step(m, dt) {
  if (m.ph === 'end') return;
  remember(m); m.time += dt;
  for (const p of m.p) if (!p.bot) { if (p.fp) refill(p.fp); nextInput(m, p); }
  stepRef(m, dt);
  if (m.ph === 'cd') {
    for (const p of m.p) { p.last = { sh: p.i.sh, p: p.i.p, t: p.i.t, k: p.i.k, hp: p.i.hp }; }
    if (m.ct > 3 && allSkip(m)) m.ct = 3; m.ct -= dt; if (m.ct <= 0) { m.ph = 'play'; m.emit('whistle', -1); }
    return;
  }
  if (m.ph === 'foul') { m.p.forEach(p => { p.actT -= dt; if (p.actT <= 0) p.act = 0; }); return stepFoul(m, dt); }
  if (m.ph === 'goal') {
    m.ct -= dt; stepBall(m, dt);
    stepParty(m, dt); if (m.party.t > 1.2 && m.ct > 0.3 && allSkip(m)) m.ct = 0.3;
    if (m.ct <= 0) { if (m.ot || (m.street && won(m))) ending(m); else { kickoff(m); m.ph = 'cd'; m.ct = 2; } }
    return;
  }
  if (m.ph === 'fk') botSetPiece(m, dt);
  if (m.ph === 'duel') { stepDuel(m, dt); if (m.ph !== 'duel') return; }
  if (m.drill && !stepDrill(m, dt)) return;
  stepPlayers(m, dt);
  if (m.ph === 'foul') return;
  if (m.ph === 'play') {
    controlBall(m, dt); if (m.street && m.b.own >= 0) trace(m, m.b.own);
    if (m.b.own >= 0) m.stats.poss[m.p[m.b.own].team] += dt;
    if (!m.drill) m.tl -= dt;
    if (m.tl <= 0 && !m.ot) {
      m.tl = 0;
      if (m.sc[0] !== m.sc[1]) return ending(m);
      m.ot = 1; m.emit('golden', -1);
    }
  }
  if (m.ph !== 'fk' || m.kicks > m.fk.kicks) m.g.forEach(g => stepKeeper(m, g, dt));
  const goal = stepBall(m, dt); follow(m);
  if (m.ph === 'fk') { m.ct -= dt; if (m.ct <= 0 || m.kicks > m.fk.kicks) m.ph = 'play'; }
  if (!goal) return;
  if (m.duel) return duelGoal(m); if (m.drill) return drillGoal(m, goal);
  const team = goal - 1, last = m.touch >= 0 ? m.touch : m.shot ? m.shot.by : -1, by = m.street ? scorer(m, team, last) : last; if (m.street && !counts(m, team, by)) return goalKick(m, team, by);
  m.sc[team]++; m.gl = team; m.ph = 'goal'; m.round++; const own = m.p[by] && m.p[by].team !== team ? 1 : 0, kind = own ? 0 : rate(m, by, team), far = m.shot?.by === by ? Math.min(60, Math.round(m.shot.d)) : 0;
  m.ct = kind ? LONG : SHORT; m.b.own = -1; m.p.forEach(p => { p.skip = p.i.sk; }); startParty(m, team, by);
  m.emit('goal', by, own, kind + far * 10, !own && by >= 0 && (!m.street || m.flow.who === by) ? m.flow.prev : -1);
}

const round2 = v => Math.round(v * 100) / 100;
/** Kompakter Zustand für Anzeige und Netzwerk. Leert die Ereignisliste. */
export function snapshot(m, exact = false) {
  const b = m.b, ev = m.events, r2 = exact ? v => v : round2; m.events = [];
  return { ts: Math.round(m.time * 1000) / 1000, ph: m.ph, ct: r2(m.ct), tl: r2(m.tl), sc: [...m.sc], ot: m.ot, gl: m.gl, ow: b.own, ev,
    b: [b.x, b.y, b.z, b.vx, b.vy, b.vz].map(r2),
    p: m.p.map(p => [r2(p.x), r2(p.z), r2(p.ry), r2(p.vx), r2(p.vz), p.act, p.off, p.yc, p.rc, r2(p.st), p.bot, p.trk > 0 ? p.ts : p.foot, p.taps % 1000]),
    g: m.g.map(g => [r2(g.x), r2(g.y), r2(g.z), g.act, g.dz, g.off, r2(g.py)]),
    r: [r2(m.rf.x), r2(m.rf.z), r2(m.rf.ry), m.rf.act], fc: m.ph === 'foul' ? m.foul.card : 0, fw: m.ph === 'foul' ? m.foul.by : -1, fo: m.ph === 'foul' ? m.foul.on : -1, he: m.ph === 'goal' ? m.party.hero : -1,
    fk: m.ph === 'fk' ? [m.fk.k, m.fk.pen] : 0, d: m.duel ? packDuel(m.duel) : 0, ...(m.drill && { dr: packDrill(m) }),
    s: m.ph === 'end' ? { shots: m.stats.shots, saves: m.stats.saves, fouls: m.stats.fouls, poss: m.stats.poss.map(Math.round), pl: m.tally.map(packTally), goals: m.goals } : 0 };
}
/** Stand der eigenen Figur passend zur letzten bestätigten Eingabe, nicht zur überbrückten Zeit. */
export const selfState = (m, j) => { const p = m.p[j]; return packSelf(p.mark ? { ...p, ...p.mark } : p); };
export { GW, BR };
