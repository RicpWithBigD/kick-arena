// Training am Server: Der Browser spielt die Übung ohne Verzögerung selbst und schickt danach nur, was gedrückt wurde. Der Server spielt genau das nach,
// mit demselben Startwert und derselben Spiellogik, und zählt die Punkte selbst. Eine Punktzahl aus dem Browser gibt es nicht.
// Nachgespielt wird in kleinen Stücken zwischen den Takten, damit laufende Online-Matches nichts davon merken.
import { randomBytes, randomInt } from 'node:crypto';
import { createMatch, setInput, stepMatch } from '../shared/match.js';
import { createWatch, inspect } from '../shared/fair.js';
import { TICK } from '../shared/core.js';
import { CHUNK, DRILLS, MAX_TAPE, drillOf, drillRoster, readTape } from '../shared/training.js';

const SLICE = 1.5, STEPS = 30, LIFE = 3 * 36e5, OPEN = 2, MAX_JOBS = 60, GRACE = 3000;      // SLICE: Rechenzeit je Aufruf in ms · LIFE: So lange gilt eine Startnummer

/** Einen Durchlauf Stück für Stück nachspielen. next() liefert nach dem letzten Stück { pts } oder { bad: Grund }. */
export function* replay(id, seed, tape) {
  const def = drillOf(id), t = readTape(tape); if (!t || !def?.medals) return { bad: 'form' };
  const m = createMatch({ roster: drillRoster(def, { name: '' }), mode: 'train', drill: def, seed }), w = createWatch(); let n = 0, todo = STEPS;
  for (const [run, i] of t.list) for (let k = 0; k < run; k++) {
    if (m.ph === 'end') return { bad: 'long' };
    const e = { ...i, n: ++n }; w.credit = 60; setInput(m, 0, inspect(w, e, e, n * TICK)); stepMatch(m); m.events.length = 0; if (!--todo) { todo = STEPS; yield; }
  }
  return m.ph === 'end' ? { pts: m.drill.pts, ticks: n } : { bad: 'short' };
}
/** Am Stück nachspielen (Tests) */
export function verify(id, seed, tape) { const g = replay(id, seed, tape); for (;;) { const r = g.next(); if (r.done) return r.value; } }

export class Training {
  constructor(rooms, { log = console.error, clock = Date.now } = {}) { Object.assign(this, { rooms, log, clock, jobs: [], runs: 0 }); }
  no(c, t, why) { c.send?.('train', { a: 'no', t, why }); }

  handle(c, d) {
    const t = typeof d.t === 'string' ? d.t.slice(0, 16) : ''; if (!this.rooms.social.allow(c, 'train')) return this.no(c, t, 'fast');
    if (d.a === 'new') return this.issue(c, d.id); if (d.a === 'end') return this.part(c, t, d);
  }
  /** Startnummer und Startwert für einen Durchlauf. Gilt einmal und nur für diese Verbindung. */
  issue(c, id) {
    if (!DRILLS.some(q => q.id === id)) return this.no(c, '', 'form'); const s = c.train ??= { open: [], from: 0 }, e = { t: randomBytes(6).toString('hex'), id, seed: randomInt(2 ** 32 - 1), at: this.clock(), text: '', n: 0 };
    s.open.push(e); while (s.open.length > OPEN) s.open.shift(); c.send?.('train', { a: 'go', id, t: e.t, seed: e.seed });
  }
  /** Die Aufzeichnung kommt in Teilen: n fortlaufend ab 0, z beim letzten. */
  part(c, t, d) {
    const s = c.train, e = s?.open.find(q => q.t === t); if (!e || this.clock() - e.at > LIFE) return this.no(c, t, 'old'); const drop = why => { s.open = s.open.filter(q => q !== e); this.no(c, t, why); };
    if (typeof d.d !== 'string' || d.d.length > CHUNK || d.n !== e.n || e.text.length + d.d.length > MAX_TAPE) return drop('form'); e.n++; e.text += d.d; if (!d.z) return;
    s.open = s.open.filter(q => q !== e); const now = this.clock(), tape = readTape(e.text); if (!tape) return this.no(c, t, 'form');
    // Eine Übung dauert so lange, wie sie dauert: Schneller als die Uhr geht es nicht, auch nicht zweimal in derselben Zeit.
    if (now - Math.max(e.at, s.from) + GRACE < tape.ticks * TICK * 1000) return this.no(c, t, 'time'); s.from = now;
    if (this.jobs.length >= MAX_JOBS) return this.no(c, t, 'busy'); this.jobs.push({ c, pid: c.pid, t, id: e.id, run: replay(e.id, e.seed, e.text) });
  }
  /** Bei jedem Takt des Servers: ein kleines Stück weiterrechnen. */
  tick() {
    const j = this.jobs[0]; if (!j) return; const end = performance.now() + SLICE; let r; try { do r = j.run.next(); while (!r.done && performance.now() < end); } catch (e) { this.log('Training', j.id, e.message); r = { done: 1, value: { bad: 'form' } }; }
    if (!r.done) return; this.jobs.shift(); if (r.value.bad || j.c.pid !== j.pid) return this.no(j.c, j.t, r.value.bad || 'old'); this.runs++; this.book(j, r.value.pts);
  }
  book({ c, pid, t, id }, pts) {
    this.rooms.profiles.train(pid, id, pts).then(p => {
      if (p.no) return c.send?.('train', { a: 'done', t, id, pts, no: p.no }); for (const o of this.rooms.shop.mates(pid)) this.rooms.take(o, p); c.send?.('train', { a: 'done', t, id, pts, run: p.run });
    }, () => c.send?.('train', { a: 'done', t, id, pts, no: 'save' }));
  }
}
