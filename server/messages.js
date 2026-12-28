// Nachrichten: Verläufe, wer darin was sehen darf, bis wohin jemand empfangen und gelesen hat, und Meldungen. Nur Regeln und Speicherung (ledger.js); wer schreiben darf und wer gerade verbunden ist, regelt chat.js.
// Aufbewahrung (KEEP): je Verlauf die neuesten 200 Nachrichten, höchstens 180 Tage. Gruppen- und Lobby-Verläufe bleiben nach dem Ende noch 7 Tage lesbar. Insgesamt höchstens 40.000 Nachrichten, dann fallen die ältesten weg. Meldungen bleiben 90 Tage.
import { DAY, Ledger, PID, num } from './ledger.js';
import { MAX_TEXT, WHYS, cleanText } from '../shared/chat.js';

export const KEEP = { msgs: 200, direct: 180 * DAY, over: 7 * DAY, all: 40000, reports: 1000, report: 90 * DAY, spans: 12 };
const ID = /^(d[0-9a-f]{64}|[gl][0-9a-f]{16})$/, NONCE = /^[a-z0-9]{8,24}$/;

/** Verlauf. k: 'd' direkt, 'g' Gruppe, 'l' Lobby · n: Nummer der letzten Nachricht · end: beendet seit, sonst 0 · m: Mitglieder { s: Zeiträume [von, bis], bis null heißt noch dabei · got: empfangen bis · read: gelesen bis · cut: für sich geleert bis } · l: Nachrichten { n, t, f: Absender, x: Text, c: Kennung vom Browser, no: wem sie wegen einer Blockierung nicht zugestellt wurde } */
export class Messages extends Ledger {
  constructor(o) { super(o, 'Nachrichten', 3); Object.assign(this, { threads: new Map(), of: new Map(), reports: [] }); }
  get size() { return this.threads.size + this.reports.length; }
  static direct(a, b) { return 'd' + [a, b].sort().join(''); }
  /** Alle Verläufe eines Spielers */
  list(pid) { return [...this.of.get(pid) || []].map(id => this.threads.get(id)); }
  within(th, pid) { const m = th?.m.get(pid); return !!m && m.s.at(-1)[1] === null; }
  active(th) { return [...th.m.keys()].filter(p => this.within(th, p)); }
  /** Was jemand sehen darf: nur Nachrichten aus der eigenen Zeit im Verlauf, nichts von Blockierten, nichts selbst Geleertes */
  sees(th, pid, x) { const m = th.m.get(pid); return !!m && x.n > m.cut && !x.no?.includes(pid) && m.s.some(([a, b]) => x.n >= a && (b === null || x.n <= b)); }
  /** Schon angekommen? Der Browser schickt eine Nachricht nach einem Abbruch noch einmal mit derselben Kennung. */
  twin(th, pid, c) { return th?.l.findLast(x => x.f === pid && x.c === c); }

  // ---------- Änderungen ----------
  apply([k, t, a, b, c, d, e, f]) {
    if (k === 'report') { this.reports.push(b); if (this.reports.length > KEEP.reports) this.reports.shift(); return; }
    if (k === 'moved') { this.reports = []; return; }      // Meldungen liegen seit Fair Play 1.0 in cases.js
    if (k === 'gone') { for (const th of this.list(a)) { if (th.k === 'd') { this.drop(th); continue; } this.unlink(a, th); th.m.delete(a); th.l = th.l.filter(x => x.f !== a); if (!th.m.size) this.drop(th); } return; }
    if (k === 'new') { if (!this.threads.has(a)) { this.threads.set(a, { id: a, k: b, n: 0, t, end: 0, lead: d || '', m: new Map(), l: [] }); for (const p of c) this.join(this.threads.get(a), p); } return; }
    const th = this.threads.get(a), m = th?.m.get(b); if (!th) return;
    if (k === 'say') { if (c <= th.n) return; th.n = c; th.t = t; th.l.push({ n: c, t, f: b, x: d, c: e, ...(f ? { no: f } : {}) }); if (th.l.length > KEEP.msgs) th.l.shift(); if (m) m.got = m.read = c; }
    else if (k === 'at' && m) { m.got = Math.max(m.got, c); m.read = Math.max(m.read, d); }
    else if (k === 'cut' && m) { m.cut = m.got = m.read = Math.max(m.cut, c); const all = Math.min(...[...th.m.values()].map(q => q.cut)); th.l = th.l.filter(x => x.n > all); }
    else if (k === 'in') { th.end = 0; this.join(th, b); } else if (k === 'out') this.close(th, m); else if (k === 'lead') th.lead = b;
    else if (k === 'end') { for (const q of th.m.values()) this.close(th, q); th.end = t; if (!th.l.length) this.drop(th); }
  }
  join(th, p) { const m = th.m.get(p); if (m) { if (m.s.at(-1)[1] !== null) { m.s.push([th.n + 1, null]); if (m.s.length > KEEP.spans) m.s.shift(); m.got = m.read = th.n; } return; } th.m.set(p, { s: [[th.n + 1, null]], got: th.n, read: th.n, cut: 0 }); this.link(p, th); }
  close(th, m) { const s = m?.s.at(-1); if (s && s[1] === null) s[1] = th.n; }
  link(p, th) { const l = this.of.get(p); if (l) l.add(th.id); else this.of.set(p, new Set([th.id])); }
  unlink(p, th) { const l = this.of.get(p); l?.delete(th.id); if (l && !l.size) this.of.delete(p); }
  drop(th) { for (const p of th.m.keys()) this.unlink(p, th); this.threads.delete(th.id); }

  // ---------- Aufbewahrung ----------
  tidy() {
    const t = this.now(); this.reports = this.reports.filter(r => t - r.t < KEEP.report); let all = 0;
    for (const th of this.threads.values()) { th.l = th.l.filter(x => t - x.t < KEEP.direct); all += th.l.length; if (th.k === 'd' ? !th.l.length : th.end && (!th.l.length || t - th.end > KEEP.over)) { all -= th.l.length; this.drop(th); } }
    if (all > KEEP.all) { const edge = [...this.threads.values()].flatMap(th => th.l.map(x => x.t)).sort((a, b) => b - a)[KEEP.all]; for (const th of this.threads.values()) { th.l = th.l.filter(x => x.t > edge); if (!th.l.length && (th.k === 'd' || th.end)) this.drop(th); } }
  }
  get total() { let n = 0; for (const th of this.threads.values()) n += th.l.length; return n; }

  dump() { return { v: 1, n: this.n, threads: [...this.threads.values()].map(th => ({ ...th, m: [...th.m] })), reports: this.reports }; }
  /** Gespeicherten Stand übernehmen. Ungültiges fällt weg. */
  restore(d) {
    if (d?.v !== 1 || !Array.isArray(d.threads)) throw new Error('unbekanntes Format'); this.threads.clear(); this.of.clear();
    for (const r of d.threads) {
      if (!ID.test(r?.id) || r.id[0] !== r.k || !Array.isArray(r.m) || !Array.isArray(r.l)) continue; const n = num(r.n), at = v => Math.min(n, Math.max(0, num(v)));
      const th = { id: r.id, k: r.k, n, t: num(r.t), end: num(r.end), lead: PID.test(r.lead) ? r.lead : '', m: new Map(), l: r.l.filter(x => x && PID.test(x.f) && num(x.n) > 0 && x.n <= n && cleanText(x.x)).slice(-KEEP.msgs).map(x => ({ n: x.n, t: num(x.t), f: x.f, x: cleanText(x.x), c: NONCE.test(x.c) ? x.c : '', ...(Array.isArray(x.no) ? { no: x.no.filter(p => PID.test(p)) } : {}) })) };
      for (const [p, m] of r.m.filter(e => Array.isArray(e) && PID.test(e[0]) && Array.isArray(e[1]?.s))) { const s = m.s.filter(e => Array.isArray(e) && num(e[0]) > 0).map(([a, b]) => [a, b === null ? null : at(b)]).slice(-KEEP.spans); if (s.length) { th.m.set(p, { s, got: at(m.got), read: at(m.read), cut: at(m.cut) }); this.link(p, th); } } if (th.m.size) this.threads.set(th.id, th);
    }
    this.reports = (Array.isArray(d.reports) ? d.reports : []).filter(r => r && PID.test(r.by) && PID.test(r.who) && Number.isInteger(r.why) && WHYS[r.why]).slice(-KEEP.reports); return num(d.n);
  }
}
export { MAX_TEXT, NONCE };
