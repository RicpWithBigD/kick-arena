// Zählwerk: macht aus Spielereignissen die Statistik eines Matches. Reine Buchführung, wirkt nie auf das Spiel zurück und braucht nie Zufall.
// Grundsatz: Jeder Schuss bekommt höchstens einen Ausgang, jeder Pass auch. Was nicht eindeutig ist, zählt gar nicht.
import { L, GW, GH, attackDir } from './core.js';
import { predictCrossing } from './keeper.js';

/** shot: Schuss, dessen Ausgang noch offen ist · parry: letzte Parade (der Ball kann noch ins Tor trudeln) · pass: Pass, der noch unterwegs ist ·
 *  hold: wer den Ball zuletzt sicher hatte und ihn nicht selbst abgespielt hat · face: laufende Duelle des Ballführenden, je Gegner eines */
export const createLog = () => ({ shot: null, parry: null, pass: null, hold: -1, face: new Map(), tackler: -1, since: 0 });
export const createFlow = () => ({ who: -1, prev: -1, pass: -1 });
/** Nach Anstoß und Foul beginnt alles neu: Keine Vorlage und kein Ballverlust über eine Unterbrechung hinweg. */
export function afresh(m) { m.touch = -1; m.flow = createFlow(); const l = m.log; if (l.pass) m.stats.poss[2] += l.pass.fly; Object.assign(l, createLog()); }

const mates = (m, j) => m.p.some((p, k) => k !== j && !p.off && p.team === m.p[j].team), rivals = (m, a, b) => m.p[a] && m.p[b] && m.p[a].team !== m.p[b].team;
/** Fliegt der Ball so, wie er jetzt unterwegs ist, ins Tor? Gerechnet mit der echten Ballphysik. */
function into(m, dir) { if (m.b.vx * dir <= 0) return false; const q = predictCrossing(m.b, dir * L, 3); return !!q && Math.abs(q.z) < GW && q.y < GH; }
/** Ausgang eines Schusses festhalten: so aufs Tor, of daneben oder zu schwach, bl geblockt oder abgefangen. */
function close(m, how) { const s = m.log.shot; if (!s) return; m.log.shot = null; if (how && m.tally[s.by]) m.tally[s.by][how]++; }
const SURE = 0.6;                                             // erst wer den Ball so lange sicher hatte, kann ihn verlieren: Im Gestocher wechselt er sonst mehrmals je Sekunde
/** Ein Pass ist zu Ende. Die Flugzeit gehört nur dann zum Ballbesitz, wenn er angekommen ist. */
function landed(m, ok) { const q = m.log.pass; if (!q) return; m.log.pass = null; m.stats.poss[ok ? m.p[q.by].team : 2] += q.fly; }
function lost(m, by, to) {
  const l = m.log, fight = to >= 0 && (to === l.tackler || l.face.has(to)); if (m.time - l.since >= SURE) { m.tally[by].lo++; if (fight) { m.tally[by].df++; m.tally[to].dw++; } } l.face.clear();
}

/** Jedes Ereignis aus m.emit läuft hier durch. */
export function count(m, type, who, a, b, c) {
  const t = m.tally[who], l = m.log;
  if (type === 'shot' && t) {
    follow(m); landed(m, false); close(m, ''); t.sh++; m.stats.shots[m.p[who].team]++; const dir = attackDir(m, m.p[who]), on = into(m, dir);
    l.shot = { by: who, prev: m.flow.who === who ? m.flow.prev : -1, dir, on, aimed: on, post: 0, t: m.time }; l.parry = null; l.hold = -1; l.face.clear();
  } else if (type === 'pass') { landed(m, false); close(m, l.shot?.on ? 'bl' : 'of'); l.parry = null; l.hold = -1; l.face.clear(); if (t) { follow(m); m.flow.pass = who; if (m.ph !== 'duel' && mates(m, who)) l.pass = { by: who, fly: 0, t: m.time }; } }
  else if (type === 'tackle' && a && t) {
    t.tk++; close(m, l.shot?.on ? 'bl' : 'of'); l.parry = null; const q = l.pass;
    if (q && rivals(m, q.by, who)) { m.tally[q.by].pf++; t.ic++; } else if (rivals(m, l.hold, who)) { l.tackler = who; lost(m, l.hold, who); l.tackler = -1; } landed(m, false); l.hold = -1;
  } else if (type === 'card' && t) { if (a === 1) t.y++; else if (a === 2) t.r++; } else if (type === 'foul') { if (t) { t.fl++; m.stats.fouls[m.p[who].team]++; } afresh(m); }
  else if (type === 'save' || type === 'catch') saved(m);
  else if (type === 'post') { if (l.shot) l.shot.post = 1; }
  else if (type === 'board') close(m, 'of');
  else if (type === 'block') { const s = l.shot; if (s && who !== s.by) { if (into(m, s.dir)) s.on = true; else close(m, 'bl'); } }
  else if (type === 'miss') close(m, l.shot?.on && !l.shot.post ? 'bl' : 'of');
  else if (type === 'goal') {
    const s = l.shot, q = l.parry; if (t && a) { t.og++; close(m, s?.on ? 'so' : 'of'); }
    else if (t) { t.g++; if (s?.by === who) close(m, 'so'); else if (q?.by === who) undo(m, q); else { close(m, s?.on ? 'bl' : 'of'); t.sh++; t.so++; m.stats.shots[m.p[who].team]++; } }      // hineingestolpert oder hineingedribbelt: Ein Tor ist immer auch ein Schuss aufs Tor
    l.shot = l.parry = null; if (m.tally[c]) m.tally[c].a++; if (!m.duel) m.goals.push([m.gl, who, c ?? -1, Math.round(m.full - m.tl), a, b % 10]);
  }
}
/** Der Torwart hatte die Hand am Ball. Eine Parade ist das nur, wenn der Schuss sonst ins Tor gegangen wäre. */
function saved(m) {
  const l = m.log, s = l.shot, g = s ? m.g[s.dir > 0 ? 1 : 0] : null, k = m.duel ? 1 - m.duel.sh : -1; if (!s) return; if (!s.on || s.post) return close(m, 'of');
  close(m, 'so'); const team = k >= 0 ? m.p[k].team : g.t; m.stats.saves[team]++; if (m.tally[k]) m.tally[k].sv++; l.parry = { by: s.by, prev: s.prev, t: m.time, team, k };
}
/** Der abgewehrte Ball trudelt doch noch über die Linie: Dann war es keine Parade, sondern ein Tor des Schützen. */
function undo(m, q) { m.stats.saves[q.team]--; if (m.tally[q.k]) m.tally[q.k].sv--; }

/** Wer hatte den Ball vor wem? Daraus ergeben sich Vorlagen und angekommene Pässe. Eine Vorlage ist nur ein Pass, der ankommt, kein zufälliger Ballkontakt. Berührt ihn ein Gegner oder hält ihn der Torwart, beginnt die Kette neu. */
export function follow(m) {
  const f = m.flow; if (m.touch === f.who) return; const ok = m.p[m.touch] && m.p[f.who] && m.p[m.touch].team === m.p[f.who].team && f.pass === f.who;
  if (ok) { m.tally[f.who].ps++; landed(m, true); } f.prev = ok ? f.who : -1; f.who = m.touch; f.pass = -1;
}

/** Schütze eines Tors, wenn der Ball unterwegs noch berührt wurde: Ein Schuss aufs Tor bleibt auch abgefälscht das Tor des Schützen, ebenso ein Ball, den der Torwart nicht festhält. */
export function shooter(m, team, last) {
  const { shot: s, parry: q } = m.log; if (s?.aimed && m.p[s.by].team === team && m.p[last] && m.p[last].team !== team) return s.by;
  return last < 0 && q && m.time - q.t < 2 && m.p[q.by].team === team ? q.by : last;
}
/** Vorlagengeber zum Tor von by, sonst -1. */
export function assist(m, by) { const { shot: s, parry: q } = m.log; return m.flow.who === by ? m.flow.prev : s?.by === by ? s.prev : q?.by === by ? q.prev : -1; }

/** Einmal je Rechenschritt, solange der Ball im Spiel ist: Ballbesitz, Laufweg, Ballverluste und Duelle. */
export function watch(m, dt) {
  const l = m.log, b = m.b, own = b.own, poss = m.stats.poss, g = m.g.find(k => !k.off && k.hold > 0);
  if (m.ph === 'play') {
    m.p.forEach((p, j) => { if (!p.off) { const t = m.tally[j]; t.mt += dt; t.di += Math.hypot(p.vx, p.vz) * dt; } });
    if (g) poss[g.t] += dt; else if (own >= 0) poss[m.p[own].team] += dt; else if (l.pass) l.pass.fly += dt; else poss[2] += dt;      // freie Bälle und Schüsse gehören niemandem
  }
  if (l.shot && (own >= 0 || m.time - l.shot.t > 4)) close(m, l.shot.on && !l.shot.post ? 'bl' : 'of');
  if (g) { const q = l.pass; if (q) { if (m.p[q.by].team !== g.t) m.tally[q.by].pf++; landed(m, false); } else if (m.p[l.hold] && m.p[l.hold].team !== g.t) lost(m, l.hold, -1); l.hold = -1; l.face.clear(); return; }
  if (l.pass && m.time - l.pass.t > 6) landed(m, false); if (own < 0) return;
  if (own !== l.hold) { const q = l.pass; if (q) { if (rivals(m, q.by, own)) { m.tally[q.by].pf++; m.tally[own].ic++; } landed(m, false); } else if (rivals(m, l.hold, own)) lost(m, l.hold, own); l.hold = own; l.since = m.time; l.face.clear(); }
  if (m.ph === 'play') duels(m, own);
}

const NEAR = 2.8, PAST = 0.6, TIGHT = 1.7, GONE = 4.5;
/** Dribblings: Ein Gegner steht vor dem Ballführenden. Gewonnen ist das Duell, wenn der mit Ball eng an ihm vorbei ist oder sein Tackling ins Leere ging, verloren, wenn der Gegner den Ball bekommt (lost). Läuft man auseinander, zählt nichts. */
function duels(m, j) {
  const p = m.p[j], dir = attackDir(m, p), face = m.log.face, t = m.tally[j], win = f => { if (!f.done) { f.done = 1; f.t = m.time; t.dr++; t.dw++; } };
  m.p.forEach((q, k) => {
    if (q.team === p.team || q.off) return; const d = Math.hypot(q.x - p.x, q.z - p.z), rel = (q.x - p.x) * dir, f = face.get(k);
    if (!f) { if (rel > 0.5 && d < NEAR && q.stun <= 0) face.set(k, { t: m.time, near: d, tk: 0, done: 0 }); return; }
    f.near = Math.min(f.near, d); if (q.tk > 0 && d < 2.2) f.tk = 1; else if (f.tk && q.tk <= 0) { f.tk = 0; if (!q.tkHit) win(f); }
    if (rel < -PAST && f.near < TIGHT && m.time - f.t < 3.5) win(f); if (d > GONE || m.time - f.t > (f.done ? 2.5 : 6)) face.delete(k);
  });
}
