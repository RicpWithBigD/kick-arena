// Ablage für Fair Play: Meldungen, Maßnahmen, Auffälligkeiten und das Protokoll der Moderation. Nur Speicherung (ledger.js) und Fristen; wer was darf, regelt guard.js.
// Eine Entscheidung der Moderation ist genau eine Zeile (act): Maßnahme, erledigte Meldungen und Protokolleintrag gehören zusammen und können nie getrennt verloren gehen.
// Aufbewahrung (KEEP): offene Meldungen 180 Tage, erledigte 90 Tage, Auffälligkeiten 30 Tage, Maßnahmen und Protokoll 1 Jahr nach ihrem Ende. Laufende Sperren bleiben, solange sie gelten.
import { DAY, Ledger, PID, num } from './ledger.js';
import { WHYS, cleanText } from '../shared/chat.js';
import { MARKS, SIGNS } from '../shared/fair.js';

export const KEEP = { open: 180 * DAY, done: 90 * DAY, sign: 30 * DAY, mark: 365 * DAY, audit: 365 * DAY, reports: 2000, signs: 2000, audits: 5000 };
const ID = /^[0-9a-f]{12}$/, text = (v, n = 300) => String(v ?? '').slice(0, n);
export const dayKey = (who, kind, t) => `${who}|${kind}|${Math.floor(t / DAY)}`;

/** reports: { id, t, by, who, name, why, x: Text, from, k: Art des Chats, log, match, st: 0 offen, 1 Maßnahme, 2 unbegründet, 3 missbräuchlich, end, mod } · marks: { id, who, kind, why, text, t, until: 0 = ohne Ende, by, off: aufgehoben, seen, name } · signs: { who, kind, n, t, first, info } · audit: { id, t, by, do, who, kind, until, note, refs } */
export class Cases extends Ledger {
  constructor(o) { super(o, 'Fair Play', 14); Object.assign(this, { reports: new Map(), marks: new Map(), signs: new Map(), audit: [], of: new Map() }); }
  get size() { return this.reports.size + this.marks.size + this.signs.size + this.audit.length; }
  /** Maßnahmen gegen einen Spieler, die neueste zuerst */
  list(pid) { return [...this.of.get(pid) || []].map(id => this.marks.get(id)).sort((a, b) => b.t - a.t); }
  open() { return super.open(); }

  apply([k, t, a, b]) {
    if (k === 'report') { if (!this.reports.has(a.id)) this.reports.set(a.id, a); }
    else if (k === 'sign') this.signs.set(dayKey(a.who, a.kind, a.first), a);
    else if (k === 'seen') { const m = this.marks.get(a); if (m) m.seen = t; }
    else if (k === 'act') { if (this.audit.some(e => e.id === a.id)) return; this.audit.push(a); if (b.mark) this.hold(b.mark); for (const id of b.close || []) { const r = this.reports.get(id); if (r) Object.assign(r, { st: b.how, end: t, mod: a.by }); } const m = b.lift && this.marks.get(b.lift); if (m) m.off = t; }
    else if (k === 'gone') { for (const r of this.reports.values()) if (r.by === a) { r.by = ''; r.x = ''; } }      // Profil gelöscht: Der Meldende verschwindet. Maßnahmen bleiben, sonst wäre Löschen ein Ausweg aus jeder Sperre
  }
  hold(m) { this.marks.set(m.id, m); const l = this.of.get(m.who); if (l) l.add(m.id); else this.of.set(m.who, new Set([m.id])); }

  tidy() {
    const t = this.now(), cap = (map, n, at) => { if (map.size > n) for (const [k] of [...map].sort((a, b) => at(a[1]) - at(b[1])).slice(0, map.size - n)) map.delete(k); };
    for (const [id, r] of this.reports) if (r.st ? t - r.end > KEEP.done : t - r.t > KEEP.open) this.reports.delete(id); cap(this.reports, KEEP.reports, r => (r.st ? 0 : 1e15) + r.t);      // wird es zu viel, fallen erledigte zuerst weg
    for (const [k, s] of this.signs) if (t - s.t > KEEP.sign) this.signs.delete(k); cap(this.signs, KEEP.signs, s => s.t);
    for (const [id, m] of this.marks) { const end = m.off || m.until || (m.kind === 'perm' || m.kind === 'name' ? Infinity : m.t); if (t - end > KEEP.mark) { this.marks.delete(id); const l = this.of.get(m.who); l?.delete(id); if (l && !l.size) this.of.delete(m.who); } }
    this.audit = this.audit.filter(e => t - e.t < KEEP.audit).slice(-KEEP.audits);
  }

  dump() { return { v: 1, n: this.n, reports: [...this.reports.values()], marks: [...this.marks.values()], signs: [...this.signs.values()], audit: this.audit }; }
  /** Gespeicherten Stand übernehmen. Ungültiges fällt weg. */
  restore(d) {
    if (d?.v !== 1 || !Array.isArray(d.reports) || !Array.isArray(d.marks)) throw new Error('unbekanntes Format'); for (const l of [this.reports, this.marks, this.signs, this.of]) l.clear(); const pid = v => (PID.test(v) ? v : ''), l = v => (Array.isArray(v) ? v : []);
    for (const r of d.reports) if (ID.test(r?.id) && PID.test(r.who) && Number.isInteger(r.why) && WHYS[r.why]) this.reports.set(r.id, { id: r.id, t: num(r.t), by: pid(r.by), who: r.who, name: text(r.name, 12), why: r.why, x: cleanText(r.x), from: text(r.from, 8), k: text(r.k, 1), log: l(r.log).filter(e => Array.isArray(e) && PID.test(e[1])).slice(-30).map(e => [num(e[0]), e[1], text(e[2])]), match: r.match && typeof r.match === 'object' ? r.match : null, st: [1, 2, 3].includes(r.st) ? r.st : 0, end: num(r.end), mod: pid(r.mod) });
    for (const m of d.marks) if (ID.test(m?.id) && PID.test(m.who) && Object.hasOwn(MARKS, m.kind)) this.hold({ id: m.id, who: m.who, kind: m.kind, why: num(m.why), text: text(m.text), t: num(m.t), until: num(m.until), by: pid(m.by), off: num(m.off), seen: num(m.seen), name: text(m.name, 12) });
    for (const s of l(d.signs)) if (PID.test(s?.who) && Object.hasOwn(SIGNS, s.kind)) this.signs.set(dayKey(s.who, s.kind, num(s.first)), { who: s.who, kind: s.kind, n: num(s.n), t: num(s.t), first: num(s.first), info: s.info && typeof s.info === 'object' ? s.info : {} });
    this.audit = l(d.audit).filter(e => ID.test(e?.id)); return num(d.n);
  }
}
