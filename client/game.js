// Laufendes Match im Browser: solo (lokale Simulation) oder online (Vorausberechnung + Glättung).
import { createMatch, stepMatch, snapshot, setInput } from '../shared/match.js';
import { createPlayer, stepPlayer, unpackSelf, emptyInput } from '../shared/player.js';
import { TICK, lerp, wrap, clamp } from '../shared/core.js';
import { createTape } from '../shared/training.js';

// Online läuft die Anzeige etwas hinterher, um Schwankungen zu verstecken. Wie viel, richtet sich nach der Leitung.
const MIN_DELAY = 0.075, MAX_DELAY = 0.32, AHEAD = 0.2, SNAP_DIST = 4;

export class Game {
  constructor({ roster, me, mode, solo, level = 1, time = 300, send, drill = null, open, seed }) {
    Object.assign(this, { roster, me, mode, solo, send, buf: [], acc: 0, n: 0, out: [], pending: [], fired: -1, cur: null, dead: false, lastRx: performance.now(), late: [], delay: 0.1, time: undefined, drill, clips: [], tape: drill?.medals ? createTape() : null });      // tape: Aufzeichnung einer Trainingsübung, der Server spielt sie nach
    if (solo) { this.match = createMatch({ roster, mode, level, time, ...(drill && { drill, open, seed }) }); this.receive(snapshot(this.match, true)); }
    else if (me >= 0) { this.self = createPlayer(roster[me]); this.old = { x: 0, z: 0, ry: 0 }; this.err = { x: 0, z: 0 }; this.stick = 0; }
  }

  /** Fertige Torszene: online vom Server, solo aus dem eigenen Match. Gehört zum Spielstand nach dem Tor. */
  clip(c) { if (c && !this.clips.some(q => q.n === c.n)) { this.clips.push(c); this.clips.sort((a, b) => a.n - b.n); if (this.clips.length > 16) this.clips.shift(); } }
  scene(sc) { return this.clips.find(c => c.k === 'goal' && c.sc[0] === sc[0] && c.sc[1] === sc[1]) || null; }

  receive(s, me) {
    const now = performance.now() / 1000; this.lastRx = performance.now();
    if (this.buf.length && s.ts <= this.buf[this.buf.length - 1].ts) return;
    this.buf.push(s); if (this.buf.length > 40) this.buf.shift();
    if (this.solo) return;
    const off = s.ts - now;                                   // kleinste Laufzeit bestimmt die Uhr, langsam nachgeführt
    this.clock = this.clock === undefined || Math.abs(off - this.clock) > 1 ? off : Math.max(off, this.clock - 0.0004);
    this.late.push(this.clock - off); if (this.late.length > 120) this.late.shift();
    const want = clamp([...this.late].sort((a, b) => a - b)[Math.floor(this.late.length * 0.95)] + 0.045, MIN_DELAY, MAX_DELAY);
    this.delay += (want - this.delay) * (want > this.delay ? 0.2 : 0.01);                      // schnell vorsichtig werden, langsam wieder mutig
    if (!me || !this.self) return;
    const p = this.self, bx = p.x, bz = p.z;
    unpackSelf(p, me); this.pending = this.pending.filter(i => i.n > p.ack);
    this.phase = s.ph;
    if (s.ph === 'play') for (const i of this.pending) stepPlayer(p, i, TICK, false);
    const ex = bx + this.err.x - p.x, ez = bz + this.err.z - p.z;
    if (Math.hypot(ex, ez) < SNAP_DIST) { this.err.x = ex; this.err.z = ez; } else { this.err.x = this.err.z = 0; }
    this.old.x += p.x - bx; this.old.z += p.z - bz;
  }

  /** input(): aktuelle Eingabe. Liefert den Anzeigezustand. */
  update(dt, input) {
    this.acc = Math.min(this.acc + dt, 0.2);
    while (this.acc >= TICK) {
      this.acc -= TICK;
      const i = { ...input() };
      if (this.solo) { if (this.me >= 0) { if (this.match.ph !== 'end') setInput(this.match, this.me, this.tape ? this.tape.put(i) : i); } if (this.match.ph !== 'end') { stepMatch(this.match); for (const c of this.match.film?.done || []) if (!(c.n <= this.seen)) { this.seen = c.n; this.clip(c); } this.receive(snapshot(this.match, true)); } continue; }
      if (!this.self || this.dead) continue;
      i.n = ++this.n; i.vt = Math.round((this.time || 0) * 1000) / 1000; this.pending.push(i); if (this.pending.length > 90) this.pending.shift();
      Object.assign(this.old, { x: this.self.x, z: this.self.z, ry: this.self.ry });
      if (this.phase === 'play') stepPlayer(this.self, i, TICK, false);
      this.out.push(i); if (this.out.length >= 2) { this.send('in', { list: this.out }); this.out = []; }
    }
    return this.view(dt);
  }

  /** Anzeigezeit: folgt dem Ziel gleitend, damit eine Anpassung nie als Ruck sichtbar wird. */
  playTime(dt) {
    const goal = performance.now() / 1000 + this.clock - this.delay, off = this.time === undefined ? 9 : goal - this.time - dt;
    return this.time = Math.abs(off) > 0.8 ? goal : this.time + dt * (1 + clamp(off * 2, -0.15, 0.3));
  }

  /** Sekunden ohne Nachricht vom Server. */
  get silence() { return this.solo ? 0 : (performance.now() - this.lastRx) / 1000; }

  view(dt) {
    if (!this.buf.length) return null;
    const newest = this.buf[this.buf.length - 1].ts, t = !this.solo ? this.playTime(dt) : this.match.ph === 'end' ? newest : newest - TICK + this.acc;      // nach dem Abpfiff kommt nichts mehr nach: beim letzten Stand bleiben
    let k = this.buf.length - 1; while (k > 0 && this.buf[k - 1].ts >= t) k--;
    const b = this.buf[k], a = this.buf[Math.max(0, k - 1)], span = b.ts - a.ts, f = span > 0 ? clamp((t - a.ts) / span, 0, 1) : 1, ahead = clamp(t - b.ts, 0, AHEAD), dt_ = dt;
    const mix = (u, v, max = 3) => Math.abs(u - v) > max ? v : lerp(u, v, f);
    this.events = [];
    for (const s of this.buf) if (s.ts > this.fired && (s.ts <= t || s === b)) { this.fired = s.ts; for (const e of s.ev) this.events.push(e); }
    const v = { s: b, ph: b.ph, fc: b.fc,
      b: { x: mix(a.b[0], b.b[0]) + b.b[3] * ahead, y: Math.max(0.24, mix(a.b[1], b.b[1]) + b.b[4] * ahead), z: mix(a.b[2], b.b[2]) + b.b[5] * ahead, vx: b.b[3], vy: b.b[4], vz: b.b[5] },
      p: b.p.map((q, j) => { const o = a.p[j]; return { x: mix(o[0], q[0]) + q[3] * ahead, z: mix(o[1], q[1]) + q[4] * ahead, ry: o[2] + wrap(q[2] - o[2]) * f, vx: q[3], vz: q[4], act: q[5], off: q[6], yc: q[7], rc: q[8], st: q[9], sd: q[11] ?? 1, taps: q[12] ?? 0 }; }),
      g: b.g.map((q, j) => { const o = a.g[j]; return { x: mix(o[0], q[0]), y: mix(o[1], q[1]), z: mix(o[2], q[2]), act: q[3], dz: q[4], off: q[5], py: q[6] }; }),
      r: { x: mix(a.r[0], b.r[0]), z: mix(a.r[1], b.r[1]), ry: a.r[2] + wrap(b.r[2] - a.r[2]) * f, vx: span ? (b.r[0] - a.r[0]) / span : 0, vz: span ? (b.r[1] - a.r[1]) / span : 0, act: b.r[3] } };
    if (this.mode === 'street') v.street = 1;
    if (b.d) { v.duel = b.d; if (b.d.st === 'prep') this.spot = [b.b[0], b.b[2]]; v.duel.bx = this.spot?.[0] ?? b.b[0]; v.duel.bz = this.spot?.[1] ?? b.b[2]; }
    // Training: Standards und Torwartübungen sehen aus wie das Freistoß-Duell (v.set: Kamera und Bedienung für ruhende Bälle)
    if (b.dr) { v.drill = b.dr; [v.drill.bx, v.drill.bz] = b.dr.at; const k = this.drill.kind; if (k === 'free' || k === 'pen' || k === 'save' || (k === 'open' && b.dr.open.spot)) v.set = { ...b.dr, sh: k === 'save' ? -1 : 0, st: b.ph !== 'play' ? 'aim' : b.dr.st === 'result' ? 'result' : 'flight' }; } else v.set = v.duel;
    if (this.self && b.ph === 'play' && this.phase === 'play' && !v.p[this.me].off) {   // eigene Figur: sofortige Reaktion
      const p = this.self, me = v.p[this.me], q = this.acc / TICK, sx = me.x, sz = me.z, decay = Math.exp(-dt_ * 9);
      this.err.x *= decay; this.err.z *= decay;
      me.x = lerp(this.old.x, p.x, q) + this.err.x; me.z = lerp(this.old.z, p.z, q) + this.err.z; me.ry = this.old.ry + wrap(p.ry - this.old.ry) * q; me.vx = p.vx; me.vz = p.vz; me.st = p.st;
      this.stick += ((b.ow === this.me ? 1 : 0) - this.stick) * Math.min(1, dt_ * 9);     // Ball am Fuß wandert mit der eigenen Figur mit
      v.b.x += (me.x - sx) * this.stick; v.b.z += (me.z - sz) * this.stick;
    }
    this.cur = v; return v;
  }
}
export { emptyInput };
