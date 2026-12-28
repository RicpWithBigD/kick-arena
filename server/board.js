// Weltrangliste im Arbeitsspeicher. Einzige Quelle sind die Profile (server/profiles.js): Sie wird beim Start aus den Dateien aufgebaut und nach jeder Buchung aktualisiert,
// kann also nie von den Profilen abweichen. Der Browser liest nur einzelne Seiten und erfährt weder Schlüssel noch vollständige Kennungen.
import { RANKED, placed, rankCode } from '../shared/progress.js';
import { levelOf } from '../shared/stats.js';

export const PAGE = 10;
export class Board {
  /** tag: öffentliche Spieler-ID zu einer Kennung */
  constructor(tag = () => '') { this.tag = tag; this.rows = new Map(); this.sorted = {}; this.known = new Set(); this.banned = new Set(); }
  /** Dauerhaft Gesperrte stehen nicht in der Rangliste, ihre Werte bleiben aber erhalten. */
  ban(id, on) { if (this.banned.has(id) === on) return; if (on) this.banned.add(id); else this.banned.delete(id); this.sorted = {}; }
  /** Profil übernehmen. In der Liste steht nur, wer in diesem Modus eingestuft ist. */
  put(id, p) {
    this.known.add(id); const r = Object.fromEntries(RANKED.map(m => [m, { ...p.r[m] }])); if (!RANKED.some(m => placed(r[m])) && !this.rows.has(id)) return;
    this.rows.set(id, { id, name: p.name || 'Spieler', lv: levelOf(p.xp).lv, title: p.title, look: p.look, r }); this.sorted = {};
  }
  remove(id) { this.known.delete(id); if (this.rows.delete(id)) this.sorted = {}; }
  /** Nach Punkten, bei Gleichstand nach Siegen, dann wer sie früher erreicht hat. */
  list(mode) { return this.sorted[mode] ??= [...this.rows.values()].filter(q => placed(q.r[mode]) && !this.banned.has(q.id)).sort((a, b) => b.r[mode].p - a.r[mode].p || b.r[mode].w - a.r[mode].w || a.r[mode].t - b.r[mode].t || (a.id < b.id ? -1 : 1)); }
  spot(id, mode) { const i = this.list(mode).findIndex(q => q.id === id); return i < 0 ? 0 : i + 1; }
  /** Eine Seite. page: Nummer ab 0 oder "me" für die Seite mit dem eigenen Platz. */
  page(mode, page, own) {
    const l = this.list(mode), pages = Math.max(1, Math.ceil(l.length / PAGE)), spot = this.spot(own, mode), k = page === 'me' ? Math.floor(Math.max(0, spot - 1) / PAGE) : Math.min(pages - 1, Math.max(0, Math.floor(page) || 0));
    return { mode, page: k, pages, total: l.length, spot, rows: l.slice(k * PAGE, (k + 1) * PAGE).map((q, i) => ({ pos: k * PAGE + i + 1, name: q.name, tag: this.tag(q.id), lv: q.lv, title: q.title, look: q.look, rk: rankCode(q.r[mode]), p: q.r[mode].p, w: q.r[mode].w, l: q.r[mode].l, me: q.id === own ? 1 : 0 })) };
  }
}
