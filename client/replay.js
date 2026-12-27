// Aufzeichnung für Wiederholungen: Statt das Match noch einmal zu berechnen, merkt sich der Browser die letzten Sekunden
// der ohnehin fertigen Anzeigezustände (höchstens 60 je Sekunde) und spielt sie in Zeitlupe ab. Das Spiel läuft unberührt weiter.
import { lerp, wrap, clamp } from '../shared/core.js';

export const KEEP = 6, STEP = 1 / 61;                         // Sekunden im Speicher und kleinster Abstand zweier Bilder
const BEFORE = 0.65, AFTER = 0.34, MIN = 2.8, MAX = 3.7;

const mix = (p, q, f) => ({ ...q, x: lerp(p.x, q.x, f), z: lerp(p.z, q.z, f), ry: p.ry + wrap(q.ry - p.ry) * f });
function between(a, b, f) {
  if (Math.hypot(b.b.x - a.b.x, b.b.z - a.b.z) > 4) return b;      // Anstoß: nicht quer über den Platz gleiten
  return { ...b, b: { ...b.b, x: lerp(a.b.x, b.b.x, f), y: lerp(a.b.y, b.b.y, f), z: lerp(a.b.z, b.b.z, f) }, p: b.p.map((q, j) => mix(a.p[j], q, f)), g: b.g.map((q, j) => ({ ...q, x: lerp(a.g[j].x, q.x, f), y: lerp(a.g[j].y, q.y, f), z: lerp(a.g[j].z, q.z, f) })), ...(b.r && a.r ? { r: mix(a.r, b.r, f) } : null) };
}

export class Replay {
  constructor() { this.clear(); }
  clear() { this.rec = []; this.time = 0; this.shot = null; this.at = null; this.on = null; }

  record(v, dt) {
    this.time += dt; if (this.at !== null && this.time > this.at + AFTER) return;      // nach dem Tor bleibt die Szene liegen
    const n = this.rec.length; if (n && this.time - this.rec[n - 1][0] < STEP) return;
    this.rec.push([this.time, v]); while (this.rec[0][0] < this.time - KEEP) this.rec.shift();
  }
  /** Letzter Schuss: von hier an wird die Szene erzählt. */
  mark(x, z) { if (this.at === null) this.shot = { t: this.time, x, z }; }
  goal(b) { this.at = this.time; if (!this.shot || this.at - this.shot.t > 2.4) this.shot = { t: this.at - 0.9, x: b.x, z: b.z }; }

  /** Zeitlupe vorbereiten: am langsamsten beim Ballkontakt und beim Überqueren der Linie. */
  start() {
    if (this.at === null || this.rec.length < 20) return false;
    const s = this.shot.t, g = this.at, from = Math.max(this.rec[0][0], s - BEFORE), to = Math.min(this.rec[this.rec.length - 1][0], g + AFTER), n = 80, map = [0]; if (to - from < 0.6) return false;
    for (let i = 1; i <= n; i++) { const t = from + (to - from) * (i - 0.5) / n; map.push(map[i - 1] + 1 + 1.3 * Math.exp(-(((t - s) / 0.16) ** 2)) + 1.6 * Math.exp(-(((t - g) / 0.2) ** 2))); }
    this.on = { t: 0, from, to, map: map.map(v => v / map[n]), len: clamp((to - from) * 2.1, MIN, MAX), cut: g - s > 0.5 ? s + (g - s) * 0.55 : null, last: from, net: false }; return true;
  }
  stop() { this.clear(); }

  /** Nächstes Bild der Zeitlupe: { v, dt, second, net } oder null am Ende. second: zweite Kamera, net: der Ball schlägt gerade ein. */
  view(dt) {
    const o = this.on; if (!o) return null; o.t += dt; const u = o.t / o.len; if (u >= 1) { this.on = null; return null; }
    let i = 1; while (o.map[i] < u) i++; const t = o.from + (o.to - o.from) * (i - 1 + (u - o.map[i - 1]) / (o.map[i] - o.map[i - 1])) / (o.map.length - 1);
    let k = 1; while (k < this.rec.length - 1 && this.rec[k][0] < t) k++;
    const [ta, a] = this.rec[k - 1], [tb, b] = this.rec[k], net = !o.net && t >= this.at; if (net) o.net = true;
    const r = { v: between(a, b, clamp((t - ta) / (tb - ta || 1), 0, 1)), dt: Math.max(1e-4, t - o.last), second: o.cut !== null && t > o.cut, net }; o.last = t; return r;
  }
}
