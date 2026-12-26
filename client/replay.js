// Torinszenierung: erst der Jubel in Nahaufnahme, dann die Szene in Zeitlupe. Reine Anzeige, das Spiel läuft unverändert weiter.
import { lerp, wrap } from '../shared/core.js';

const KEEP = 2.6, BEFORE = 1.25, AFTER = 0.22, SPEED = 0.42;
export const CHEER_TIME = 1.9;

export class Replay {
  constructor() { this.rec = []; this.time = 0; this.on = null; this.count = 0; }

  record(v, dt) {
    this.time += dt;
    if (this.on && this.time > this.on.at + AFTER) return;
    this.rec.push([this.time, v]); while (this.rec.length && this.rec[0][0] < this.time - KEEP) this.rec.shift();
  }

  goal(who, side) { this.on = { at: this.time, who, side, t: 0, angle: this.count++ % 2 }; }
  skip() { if (this.on) this.on.t = Infinity; }
  stop() { this.on = null; this.rec.length = 0; }

  /** Liefert { v, dt, cam } für die Sonderansicht oder null für das normale Bild. */
  view(v, dt) {
    const o = this.on; if (!o) return null;
    o.t += dt;
    if (o.t < CHEER_TIME) return { v, dt, cam: { mode: 'cheer', who: o.who, t: o.t } };
    const from = Math.max(this.rec[0]?.[0] ?? Infinity, o.at - BEFORE), t = from + (o.t - CHEER_TIME) * SPEED, end = this.rec[this.rec.length - 1]?.[0] ?? 0;
    if (!(t < end)) return null;
    let k = 1; while (k < this.rec.length - 1 && this.rec[k][0] < t) k++;
    const [ta, a] = this.rec[k - 1], [tb, b] = this.rec[k], f = Math.min(1, Math.max(0, (t - ta) / (tb - ta || 1))), mix = (p, q) => ({ ...q, x: lerp(p.x, q.x, f), z: lerp(p.z, q.z, f), ry: p.ry + wrap(q.ry - p.ry) * f });
    const between = { ...b, b: { ...b.b, x: lerp(a.b.x, b.b.x, f), y: lerp(a.b.y, b.b.y, f), z: lerp(a.b.z, b.b.z, f) }, p: b.p.map((q, j) => mix(a.p[j], q)), g: b.g.map((q, j) => ({ ...q, x: lerp(a.g[j].x, q.x, f), y: lerp(a.g[j].y, q.y, f), z: lerp(a.g[j].z, q.z, f) })) };
    return { v: between, dt: dt * SPEED, cam: { mode: 'replay', side: o.side, angle: o.angle }, slow: true };
  }
}
