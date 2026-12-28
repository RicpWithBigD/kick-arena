// Fair Play am Server: Meldungen annehmen, Auffälligkeiten festhalten, Maßnahmen durchsetzen, Moderation. Speicherung: cases.js, Listen und Eingabeprüfung: shared/fair.js.
// Grundsätze: Bestraft wird nie automatisch, weder wegen einer Meldung noch wegen einer Auffälligkeit; jede Maßnahme trifft ein Mensch und steht mit Begründung im Protokoll.
// Moderieren darf nur, wer beides hat: ein Profil, dessen Spieler-ID der Betreiber in MODERATORS eingetragen hat, und den Zugangscode MODERATOR_CODE. Beides steht nur in den Einstellungen des Servers.
// Kein Weg im Spiel ändert diese Liste. Ohne diese Angaben ist die Moderation ganz abgeschaltet.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Cases, dayKey } from './cases.js';
import { Profiles } from './profiles.js';
import { WHYS, cleanText } from '../shared/chat.js';
import { MARKS, MAX_NOTE, REASONS, SIGNS, SPANS, leftText, suspect } from '../shared/fair.js';
import { cleanName, shape } from '../shared/names.js';
import { metToday } from '../shared/progress.js';

const DAY = 864e5, IDLE = 18e5, SHIFT = 8 * 36e5, PAGE = 25, LEAST = 12, NO = 'Kein Zugriff', LATER = 'Meldungen sind gerade nicht möglich. Bitte später erneut versuchen.';      // IDLE: Moderation meldet sich nach 30 Minuten ohne Aktion ab, SHIFT: spätestens nach 8 Stunden · LEAST: Mindestlänge des Zugangscodes
const mint = () => randomBytes(6).toString('hex'), digest = v => createHash('sha256').update(String(v)).digest();

export class Guard {
  constructor(rooms, { dir = null, mods = [], code = '', log = console.error, now = Date.now } = {}) {
    Object.assign(this, { rooms, log, now, store: new Cases({ dir, log, now }), mods: new Set(mods.map(m => Profiles.parse(m).tag).filter(Boolean)), secret: '', passes: new Map(), traces: new Map(), fresh: new Map(), due: 0, last: now() });
    if (this.mods.size && String(code).length >= LEAST) this.secret = digest(code); else if (mods.length || code) log(`Moderation bleibt abgeschaltet: ${this.mods.size ? `MODERATOR_CODE braucht mindestens ${LEAST} Zeichen` : 'MODERATORS enthält keine gültige Spieler-ID'}`);
  }
  get social() { return this.rooms.social; }
  get profiles() { return this.rooms.profiles; }
  /** Laden, dauerhaft Gesperrte aus der Rangliste nehmen und Meldungen aus der früheren Ablage beim Chat übernehmen. */
  open() {
    return this.store.open().then(async () => {
      if (!this.store.loaded) return; for (const pid of this.store.of.keys()) this.hide(pid); const chat = this.rooms.chat.store; await chat.ready; if (!chat.loaded || !chat.reports.length) return;
      for (const r of chat.reports) this.store.put('report', this.now(), { id: createHash('sha256').update(`${r.t}|${r.by}|${r.who}|${r.why}`).digest('hex').slice(0, 12), t: r.t, by: r.by, who: r.who, name: r.name, why: r.why, x: '', from: 'chat', k: r.k, log: r.log || [], match: null, st: 0, end: 0, mod: '' });
      const n = chat.reports.length; await this.store.saved(); chat.put('moved', this.now()); this.log(`Meldungen übernommen: ${n}`);      // erst wenn sie hier sicher liegen, verschwinden sie dort
    });
  }

  // ---------- Maßnahmen ----------
  /** Was gerade gegen jemanden gilt */
  active(pid, t = this.now()) { return this.store.of.has(pid) ? this.store.list(pid).filter(m => !m.off && m.kind !== 'warn' && (!m.until || m.until > t)) : []; }
  /** Darf jemand das nicht? what: 'chat' | 'play' (Rangliste, Schnellsuche, Turniere) | 'all' (alles Gemeinsame). Liefert den Hinweis für ihn oder ''. */
  stop(pid, what, t = this.now()) {
    const l = this.active(pid, t).filter(m => MARKS[m.kind].stops.includes(what)); if (!l.length) return ''; const m = l.reduce((a, b) => (!a.until || (b.until && b.until <= a.until) ? a : b)); return `${MARKS[m.kind].text}${m.until ? ` (${leftText(m.until - t)})` : ''}. Grund: ${WHYS[m.why]}`;
  }
  /** Gesperrter Name: Für diesen Spieler geht er in keiner Schreibweise mehr. */
  named(pid, name) { return this.active(pid).some(m => m.kind === 'name' && (m.name === name || (shape(name) && shape(m.name) === shape(name)))); }
  hide(pid) { this.profiles.board.ban(pid, this.active(pid).some(m => m.kind === 'perm')); }

  /** Dem Spieler zeigen, was gegen ihn vorliegt: Geltendes und ungelesene Verwarnungen. Wer moderiert hat, erfährt er nicht. */
  view(pid, t = this.now()) { return this.store.list(pid).filter(m => !m.off && (m.kind === 'warn' ? !m.seen : !m.until || m.until > t)).map(m => ({ id: m.id, kind: m.kind, why: WHYS[m.why], text: m.text, t: m.t, left: m.until ? m.until - t : 0, seen: m.seen ? 1 : 0 })); }
  show(pid) { const l = this.view(pid); for (const c of this.social.conns(pid)) c.send('care', { list: l }); }
  greet(c) { if (!this.store.loaded) return; const l = this.view(c.pid); if (l.length) c.send?.('care', { list: l }); this.trace(c); }
  /** Anschluss eines Gesperrten merken, nur im Arbeitsspeicher: Taucht dort ein neues Profil auf, bekommt die Moderation einen Hinweis, mehr nicht. Dort können auch andere Menschen spielen. */
  trace(c) { if (c.net && this.stop(c.pid, 'all')) { this.traces.set(c.net, { pid: c.pid, t: this.now() }); if (this.traces.size > 2000) this.traces.delete(this.traces.keys().next().value); } }
  newcomer(c) { const e = c.net && this.traces.get(c.net); if (e && e.pid !== c.pid && this.now() - e.t < 7 * DAY && this.stop(e.pid, 'all')) this.note(c.pid, 'evade', { of: this.profiles.tag(e.pid) }); }

  // ---------- Auffälligkeiten ----------
  /** Festhalten, dass etwas nicht stimmt. Je Spieler, Art und Tag ein Eintrag mit Zähler, auf die Platte höchstens einmal in der Minute: Niemand kann den Speicher füllen. */
  note(pid, kind, info = {}, t = this.now()) {
    if (!pid || !this.store.loaded || !this.profiles.faces.has(pid)) return; const k = dayKey(pid, kind, t), old = this.fresh.get(k)?.s || this.store.signs.get(k), s = old ? { ...old, n: old.n + 1, t, info: { ...old.info, ...info } } : { who: pid, kind, n: 1, t, first: t, info };
    const f = this.fresh.get(k); if (f) f.s = s; else { this.fresh.set(k, { s, at: old ? t + 6e4 : t }); if (!old) this.log('Auffälligkeit', SIGNS[kind], this.profiles.tag(pid)); }
  }
  /** Nach jedem Match (server/rooms.js): Eingaben und Verlauf ansehen. list: Teilnehmer, für die gerade gebucht wird */
  review(r, list) {
    const m = r.match, t = this.now(); for (const e of list) { const w = m.p[e.j]?.fp; if (w && !w.told && suspect(w)) { w.told = 1; this.note(e.pid, 'cheat', { jump: w.jump, power: w.power, view: w.view, form: w.form, gaps: w.gaps, shots: w.shots, ms: e.c.ms || 0, mode: r.mode, rank: r.ranked ? 1 : 0 }, t); } }
    if (!r.ranked || r.log.length < 2) return;      // Absprache: immer dieselben, dazu schnelles Aufgeben oder ein haushohes Ergebnis. Ein einzelnes Anzeichen reicht nie
    for (const e of list) for (const o of r.log) { if (o.team === e.team) continue; const again = Math.max(metToday(e.foes, o.pid.slice(0, 12), t), metToday(o.foes, e.pid.slice(0, 12), t)) >= 2, quick = (e.left || o.left) && m.time < 90, wide = Math.abs(m.sc[0] - m.sc[1]) >= 7; if (again && (quick || wide)) this.note(e.pid, 'deal', { with: this.profiles.tag(o.pid), sc: m.sc.join(':'), sec: Math.round(m.time) }, t); }
  }

  // ---------- Vom Spieler ----------
  handle(c, d, t = this.now()) {
    if (d.a === 'report') return this.report(c, d, t); if (d.a === 'seen') { const m = this.store.marks.get(String(d.id ?? '')); if (m?.who === c.pid && !m.seen) { this.store.put('seen', t, m.id); this.show(c.pid); } }
  }
  /** Spieler melden. d: { id: Spieler-ID oder peer: Kennung aus dem Match, why, x: eigene Worte, block: zugleich blockieren (geht auch, wenn die Meldung nicht mehr zählt), chat: gemeinsamer Verlauf, from }. Was im Chat stand und welches Match gemeint ist, weiß der Server selbst; Angaben dazu aus dem Browser zählen nicht. */
  report(c, d, t = this.now()) {
    const no = m => { c.send?.('reported', { ok: 0, t: m }); c.send?.('err', m); }, last = c.played, e = typeof d.peer === 'string' ? last?.list.find(p => p.peer === d.peer) : null, pid = e ? e.pid : this.profiles.whois(d.id); if (!this.store.loaded) return no(LATER);
    if (!pid || pid === c.pid || !this.social.known(pid) || !Number.isInteger(d.why) || !REASONS.some(r => r[0] === d.why) && d.why !== 3) return no('Diese Meldung ist nicht möglich'); if (!this.profiles.faces.has(c.pid)) return no('Gib dir zuerst im Profil einen Namen'); if (d.block) this.social.handle(c, { a: 'block', id: this.profiles.tag(pid) }, t); if (!this.social.allow(c, 'report', t)) return no('Du hast gerade schon mehrere Meldungen geschickt');
    const x = cleanText(typeof d.x === 'string' ? [...d.x].slice(0, MAX_NOTE).join('') : ''), chat = this.rooms.chat, th = d.chat ? chat.find(c, d.chat)?.th : null, log = th?.m.has(pid) ? th.l.filter(m => chat.store.sees(th, c.pid, m)).slice(-30).map(m => [m.t, m.f, m.x]) : [];
    const own = e || last?.list.find(p => p.pid === pid), met = this.social.friends.of(c.pid).met.find(m => m[0] === pid), match = own ? { id: last.id, t: last.t, mode: last.mode, kind: last.kind, same: own.same, sc: last.sc } : met ? { t: met[1], mode: met[2], kind: met[3], same: met[4] } : null, tag = this.profiles.tag(pid);
    const twin = [...this.store.reports.values()].some(r => r.by === c.pid && r.who === pid && r.why === d.why && !r.st && t - r.t < DAY); if (!twin) { this.store.put('report', t, { id: mint(), t, by: c.pid, who: pid, name: this.social.face(pid, this.social.conns(pid)).name, why: d.why, x, from: ['card', 'chat', 'match'].includes(d.from) ? d.from : '', k: th?.k || '', log, match, st: 0, end: 0, mod: '' }); this.log('Meldung eingegangen', WHYS[d.why]); }
    this.store.saved().then(() => { c.send?.('reported', { ok: 1, id: tag }); if (d.old) c.send?.('note', 'Danke, deine Meldung ist gespeichert'); });
  }

  // ---------- Moderation ----------
  /** Steht dieses Profil auf der Liste des Betreibers? Es muss vollständig geladen und wirklich der Besitzer dieser Spieler-ID sein. */
  staff(pid) { return !!this.secret && !this.profiles.opening && this.profiles.faces.has(pid) && this.mods.has(this.profiles.tag(pid)); }
  allowed(c, t) { return !!c.mod && c.mod.until > t && t - c.mod.at < IDLE && this.staff(c.pid); }
  mod(c, d, t = this.now()) {
    const say = o => c.send?.('mod', o); if (d.a === 'in') return this.enter(c, d, t, say); if (!this.allowed(c, t)) { c.mod = null; return say({ a: 'out', t: NO }); } if (!this.store.loaded) return say({ a: 'no', t: LATER }); c.mod.at = t; const no = m => say({ a: 'no', t: m });
    if (d.a === 'out') { for (const [p, q] of this.passes) if (q.pid === c.pid) this.passes.delete(p); c.mod = null; return say({ a: 'out', t: '' }); } if (!this.social.allow(c, 'mod', t)) return no('Bitte kurz warten');
    if (d.a === 'list') return this.queue(say, d); if (d.a === 'signs') return this.odd(say, d); if (d.a === 'audit') return this.log_(say, d); if (d.a === 'marks') return this.running(say, d, t); if (d.a === 'find') return this.find(say, d);
    if (d.a === 'player') { const pid = this.profiles.whois(d.id); return pid ? this.dossier(say, pid, c) : no('Spieler nicht gefunden'); } if (d.a === 'act') return this.act(c, d, t, say, no); if (d.a === 'close') return this.close(c, d, t, say, no); if (d.a === 'lift') return this.lift(c, d, t, say, no);
  }
  /** Anmelden mit Zugangscode, nach einem Verbindungsabbruch mit der kurzlebigen Marke. Warum es nicht klappt, erfährt nur das Protokoll des Servers. */
  enter(c, d, t, say) {
    const deny = why => { this.log('Moderation abgelehnt', this.profiles.tag(c.pid), why); if (this.profiles.faces.has(c.pid)) this.note(c.pid, 'login', {}, t); say({ a: 'out', t: NO }); }; c.mod = null; for (const [p, q] of this.passes) if (q.until < t) this.passes.delete(p);
    if (typeof d.pass === 'string') { const q = this.passes.get(d.pass); if (!q || q.pid !== c.pid || !this.staff(c.pid)) return say({ a: 'out', t: 'Bitte neu anmelden' }); c.mod = { at: t, until: q.until }; return say({ a: 'in', pass: d.pass, name: this.face(c.pid).name }); }
    if (!this.social.allow(c, 'login', t)) return say({ a: 'out', t: 'Zu viele Versuche. Bitte später erneut probieren.' }); const right = typeof d.code === 'string' && d.code.length < 200 && !!this.secret && timingSafeEqual(digest(d.code), this.secret); if (!this.staff(c.pid)) return deny('nicht berechtigt'); if (!right) return deny('falscher Code');
    const pass = randomBytes(24).toString('hex'), until = t + SHIFT; this.passes.set(pass, { pid: c.pid, until }); c.mod = { at: t, until }; this.record(c, t, { do: 'login' }); this.log('Moderation angemeldet', this.profiles.tag(c.pid)); say({ a: 'in', pass, name: this.face(c.pid).name });
  }
  face(pid) { return pid ? this.social.face(pid, this.social.conns(pid)) : { id: '', name: 'Gelöscht', look: null, lv: 1, rk: -1 }; }
  brief(pid) { const f = this.face(pid); return { id: f.id, name: f.name }; }
  /** Meldung für die Anzeige. Interne Kennungen bleiben auch hier auf dem Server. */
  sheet(r) { return { id: r.id, t: r.t, why: r.why, x: r.x, from: r.from, k: r.k, by: this.brief(r.by), who: this.brief(r.who), was: r.name, match: r.match, st: r.st, end: r.end, mod: r.mod ? this.brief(r.mod).name : '', log: r.log.map(([t, f, x]) => ({ t, f: this.brief(f), x, bad: f === r.who ? 1 : 0 })) }; }
  page(l, d) { const p = Math.max(0, Math.floor(+d.page) || 0); return { page: p, pages: Math.max(1, Math.ceil(l.length / PAGE)), total: l.length, list: l.slice(p * PAGE, (p + 1) * PAGE) }; }
  /** Offene Meldungen, nach Spieler gebündelt: Wer von mehreren verschiedenen Menschen gemeldet wurde, steht oben. */
  queue(say, d) {
    const done = !!d.done, by = new Map(); for (const r of this.store.reports.values()) if (!r.st === !done) { const l = by.get(r.who); if (l) l.push(r); else by.set(r.who, [r]); }
    const l = [...by].map(([pid, q]) => ({ pid, n: q.length, from: new Set(q.map(r => r.by)).size, t: Math.max(...q.map(r => (done ? r.end : r.t))), whys: [...new Set(q.map(r => r.why))], signs: [...this.store.signs.values()].some(s => s.who === pid) ? 1 : 0, on: this.active(pid).length ? 1 : 0 })).sort((a, b) => (done ? 0 : b.from - a.from) || b.t - a.t), p = this.page(l, d);
    say({ a: 'list', done: done ? 1 : 0, ...p, list: p.list.map(({ pid, ...e }) => ({ ...e, who: this.face(pid) })) });
  }
  odd(say, d) { const p = this.page([...this.store.signs.values(), ...[...this.fresh.values()].map(f => f.s).filter(s => !this.store.signs.has(dayKey(s.who, s.kind, s.first)))].sort((a, b) => b.t - a.t), d); say({ a: 'signs', ...p, list: p.list.map(s => ({ who: this.brief(s.who), kind: s.kind, n: s.n, t: s.t, info: s.info })) }); }
  running(say, d, t) { const p = this.page([...this.store.marks.values()].filter(m => m.kind !== 'warn' && !m.off && (!m.until || m.until > t)).sort((a, b) => b.t - a.t), d); say({ a: 'marks', ...p, list: p.list.map(m => ({ ...this.stamp(m), who: this.brief(m.who) })) }); }
  log_(say, d) { const p = this.page([...this.store.audit].reverse(), d); say({ a: 'audit', ...p, list: p.list.map(e => ({ t: e.t, by: this.brief(e.by), do: e.do, who: e.who ? this.brief(e.who) : null, kind: e.kind, why: e.why, until: e.until, note: e.note, n: e.refs?.length || 0, how: e.how })) }); }
  find(say, d) { const q = String(d.q ?? '').slice(0, 60), pid = this.profiles.whois(q), n = cleanName(q).toLowerCase(), l = pid ? [pid] : n.length > 1 ? [...this.profiles.faces].filter(([, p]) => p.name.toLowerCase().includes(n)).slice(0, 20).map(e => e[0]) : []; say({ a: 'found', list: l.map(p => this.face(p)) }); }
  stamp(m) { return { id: m.id, kind: m.kind, why: m.why, text: m.text, t: m.t, until: m.until, off: m.off, seen: m.seen, by: this.brief(m.by).name, name: m.name }; }
  /** Alles, was für eine Entscheidung über einen Spieler nötig ist, und nicht mehr: keine Freunde, keine Privatchats außer den gemeldeten Stellen, keine Adressen. */
  dossier(say, pid, c, t = this.now()) {
    const all = [...this.store.reports.values()], f = this.profiles.faces.get(pid), by = all.filter(r => r.by === pid); say({ a: 'player', who: this.face(pid), on: this.social.conns(pid).length ? 1 : 0, n: f?.n || 0, r: f?.r || null, staff: pid === c.pid ? 2 : this.staff(pid) ? 1 : 0, reports: all.filter(r => r.who === pid).sort((a, b) => !!a.st - !!b.st || b.t - a.t).slice(0, 50).map(r => this.sheet(r)),
      marks: this.store.list(pid).map(m => ({ ...this.stamp(m), on: !m.off && m.kind !== 'warn' && (!m.until || m.until > t) ? 1 : 0 })), signs: [...this.store.signs.values()].filter(s => s.who === pid).sort((a, b) => b.t - a.t).map(s => ({ kind: s.kind, n: s.n, t: s.t, info: s.info })), made: { n: by.length, ok: by.filter(r => r.st === 1).length, no: by.filter(r => r.st === 2).length, bad: by.filter(r => r.st === 3).length } });
  }

  /** Eine Entscheidung, eine Zeile: Protokoll und Wirkung stehen gemeinsam auf der Platte. */
  record(c, t, o, more = {}) { this.store.put('act', t, { id: mint(), t, by: c.pid, ...o }, more); }
  act(c, d, t, say, no) {
    const pid = this.profiles.whois(d.id), kind = Object.hasOwn(MARKS, String(d.kind)) ? String(d.kind) : '', m = MARKS[kind], note = cleanText(d.note), text = cleanText(d.text), refs = this.refs(d, pid); if (!pid || !this.social.known(pid) && !this.store.of.has(pid) && !refs.length) return no('Spieler nicht gefunden');
    if (!m || !Number.isInteger(d.why) || !WHYS[d.why]) return no('Diese Maßnahme gibt es nicht'); if (pid === c.pid || this.staff(pid)) return no('Gegen Mitglieder der Moderation geht das hier nicht'); if (note.length < 5) return no('Bitte begründe die Entscheidung für das Protokoll'); if (m.span && !SPANS.some(s => s[0] === d.span)) return no('Bitte wähle eine Dauer');
    if (kind === 'perm') { const before = this.store.list(pid).some(q => ['chat', 'play', 'ban'].includes(q.kind) && !q.off); if (!before && (!d.severe || note.length < 20)) return no('Eine dauerhafte Sperre braucht eine frühere Sperre oder einen nachgewiesen schweren Verstoß mit ausführlicher Begründung (mindestens 20 Zeichen)'); }
    if (this.active(pid, t).some(q => q.kind === kind && kind !== 'name')) return no('Diese Maßnahme gilt schon. Hebe sie zuerst auf, wenn du sie ändern möchtest.'); const name = kind === 'name' ? this.face(pid).name : '', until = m.span ? t + d.span : 0, mark = { id: mint(), who: pid, kind, why: d.why, text, t, until, by: c.pid, off: 0, seen: 0, name };
    this.record(c, t, { do: 'mark', who: pid, kind, why: d.why, until, note, refs }, { mark, close: refs, how: 1 }); this.enforce(pid, kind); this.store.saved().then(() => { this.show(pid); this.dossier(say, pid, c); });
  }
  refs(d, pid) { return (Array.isArray(d.refs) ? d.refs : []).slice(0, 50).filter(id => { const r = typeof id === 'string' && this.store.reports.get(id); return r && r.who === pid && !r.st; }); }
  /** Meldungen ohne Maßnahme erledigen. how: 2 unbegründet, 3 missbräuchlich. Auch das trifft den Meldenden nicht von selbst. */
  close(c, d, t, say, no) { const pid = this.profiles.whois(d.id), refs = this.refs(d, pid), how = d.how === 3 ? 3 : 2, note = cleanText(d.note); if (pid === c.pid) return no('Meldungen gegen dich selbst kann nur jemand anderes erledigen'); if (!refs.length) return no('Diese Meldungen sind schon erledigt'); this.record(c, t, { do: 'close', who: pid, how, note, refs }, { close: refs, how }); this.store.saved().then(() => this.dossier(say, pid, c)); }
  lift(c, d, t, say, no) {
    const m = this.store.marks.get(String(d.mark ?? '')), note = cleanText(d.note); if (!m || m.off) return no('Diese Maßnahme ist schon aufgehoben'); if (m.who === c.pid) return no('Eigene Maßnahmen kann nur jemand anderes aufheben'); if (note.length < 5) return no('Bitte begründe die Entscheidung für das Protokoll');
    this.record(c, t, { do: 'lift', who: m.who, kind: m.kind, why: m.why, note }, { lift: m.id }); this.hide(m.who); this.store.saved().then(() => { this.show(m.who); this.dossier(say, m.who, c); });
  }
  /** Maßnahme sofort wirksam machen: Suche beenden, Turnier und Match verlassen, Name zurücksetzen. */
  enforce(pid, kind) {
    const s = MARKS[kind].stops, l = this.social.conns(pid), rooms = this.rooms; if (s.includes('play')) { for (const c of [...rooms.tokens.values()].filter(q => q.pid === pid)) { if (c.ticket) rooms.queue.cancel(c.ticket, 'guard', [c]); const r = c.room; if (r && (s.includes('all') || r.quick)) { rooms.leave(c); c.send?.('out', {}); } } const cup = rooms.cups.engaged(pid); if (cup) rooms.cups.drop(cup, pid); }
    if (s.includes('all')) { this.social.leave(pid); for (const c of l) this.trace(c); } this.hide(pid); if (kind === 'name') this.rename(pid, l);
  }
  rename(pid, l) { const look = this.profiles.faces.get(pid)?.look; for (const c of l) { c.name = 'Spieler'; if (c.room && !c.room.match) this.rooms.push(c.room); } this.profiles.register(pid, 'Spieler', look); this.social.friends.face(pid, 'Spieler', look || null); this.social.full.add(pid); }

  // ---------- Takt ----------
  tick(t = this.now()) {
    if (t < this.due || !this.store.loaded) return; this.due = t + 1000; for (const [k, f] of this.fresh) if (t >= f.at) { this.fresh.delete(k); this.store.put('sign', t, f.s); }
    for (const [pid, l] of this.store.of) for (const id of l) { const m = this.store.marks.get(id); if (m.until > this.last && m.until <= t && !m.off) this.show(pid); } this.last = t;      // abgelaufen: Der Hinweis verschwindet von selbst
  }
  wipe(c) { if (this.store.loaded && [...this.store.reports.values()].some(r => r.by === c.pid)) this.store.put('gone', this.now(), c.pid); }
  stats() { let open = 0; for (const r of this.store.reports.values()) if (!r.st) open++; return { offen: open, moderation: this.secret ? 1 : 0, ...(this.store.fault ? { stoerung: 1 } : {}) }; }
  async flush() { for (const [k, f] of this.fresh) { this.fresh.delete(k); this.store.put('sign', this.now(), f.s); } await this.store.flush(); }
}
