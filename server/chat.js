// Chat: Direktnachrichten zwischen Freunden, Gruppen- und Lobby-Chat. Verläufe speichert messages.js, Freundschaften und Blockierungen kennt friends.js, Gruppen social.js, Lobbys rooms.js.
// Wer in einem Gruppen- oder Lobby-Chat ist, wird nie gemeldet, sondern vor jeder Nachricht und mehrmals in der Sekunde aus den echten Gruppen und Räumen abgelesen (sync). Eine Mitgliedschaft kann deshalb nicht hängen bleiben.
// Nach außen heißen Direktchats "d:<Spieler-ID des anderen>", alle anderen tragen eine zufällige Kennung. Interne Kennungen verlassen den Server nie.
import { randomBytes } from 'node:crypto';
import { Messages, NONCE } from './messages.js';
import { MAX_TEXT, WHYS, cleanText } from '../shared/chat.js';

const DOWN = 'Der Chat ist gerade nicht verfügbar. Bitte später erneut versuchen.', PAGE = 40, SAME = 20000;

export class Chat {
  constructor(rooms, { dir = null, everyMs = 300, log = console.error, now = Date.now } = {}) { Object.assign(this, { rooms, everyMs, log, store: new Messages({ dir, log, now }), live: new Set(), past: new Map(), dirty: new Set(), due: 0 }); }
  get social() { return this.rooms.social; }
  get friends() { return this.rooms.social.friends; }
  tag(pid) { return this.rooms.profiles.tag(pid); }
  /** Nach einem Neustart: Gruppen leben weiter, ihre Mitglieder haben die übliche Frist zum Zurückkommen. Lobbys gibt es nicht mehr, ihr Verlauf bleibt lesbar. */
  open() {
    return this.store.open().then(() => {
      if (!this.store.loaded) return; const s = this.social, t = Date.now(); for (const th of [...this.store.threads.values()]) {
        if (th.k === 'd' || th.end) continue; const l = this.store.active(th); if (th.k === 'l' || l.length < 2 || l.some(p => s.group.has(p))) { this.store.put('end', t, th.id); continue; }
        const g = { id: ++s.nr, lead: l.includes(th.lead) ? th.lead : l[0], chat: th.id, m: l.map(pid => ({ pid, c: null, gone: t })) }; s.groups.add(g); for (const p of l) s.group.set(p, g); this.live.add(th.id);
      }
    });
  }

  // ---------- Mitglieder ----------
  /** Verläufe an die echten Gruppen und Lobbys angleichen. Einen Verlauf gibt es, sobald zwei Menschen da sind. */
  sync(now = Date.now()) {
    const s = this.store, seen = new Set(); if (!s.loaded) return;
    const follow = (o, k, l, lead) => {
      const pids = [...new Set(l)]; if (!o.chat) {
        if (pids.length < 2) return; const old = k === 'l' && s.threads.get(this.past.get(o.code)); if (old && pids.every(p => old.m.has(p))) o.chat = old.id;      // dasselbe Team kehrt nach dem Ranglistenspiel in seine Lobby zurück
        else { o.chat = k + randomBytes(8).toString('hex'); s.put('new', now, o.chat, k, pids, lead); for (const p of pids) this.dirty.add(p); }
      }
      const th = s.threads.get(o.chat); if (!th) { o.chat = ''; return; } seen.add(o.chat); if (k === 'l') this.past.set(o.code, o.chat); let moved = false;
      for (const p of s.active(th)) if (!pids.includes(p)) { s.put('out', now, th.id, p); moved = true; } for (const p of pids) if (!s.within(th, p)) { s.put('in', now, th.id, p); moved = true; }
      if (lead && th.lead !== lead) s.put('lead', now, th.id, lead); if (moved) this.touch(th);
    };
    for (const g of this.social.groups) follow(g, 'g', g.m.map(p => p.pid), g.lead); for (const r of this.rooms.rooms.values()) if (!r.quick && !r.cup) follow(r, 'l', r.members.map(p => p.pid), '');
    for (const id of this.live) if (!seen.has(id)) { const th = s.threads.get(id); if (th && !th.end) { this.touch(th); s.put('end', now, id); } }
    this.live = seen; if (this.past.size > 2000) this.past.clear();
  }
  /** Übersicht aller Beteiligten auffrischen */
  touch(th) { for (const p of th.m.keys()) this.dirty.add(p); this.due = 0; }

  // ---------- Nachschlagen ----------
  /** Kennung aus dem Browser auflösen: { th, pid (nur direkt) } oder null. Fremde Verläufe gibt es für niemanden. */
  find(c, ref) {
    const s = String(ref ?? ''); if (s.startsWith('d:')) { const pid = this.rooms.profiles.whois(s.slice(2)); return pid && pid !== c.pid ? { pid, th: this.store.threads.get(Messages.direct(c.pid, pid)) } : null; }
    const th = this.store.threads.get(s); return th && th.k !== 'd' && th.m.has(c.pid) ? { th } : null;
  }
  other(th, pid) { return [...th.m.keys()].find(p => p !== pid); }
  ref(th, pid) { return th.k === 'd' ? 'd:' + this.tag(this.other(th, pid)) : th.id; }
  /** Warum c hier nicht schreiben darf, sonst '' */
  bar(c, { th, pid }) {
    if (pid) return this.friends.of(c.pid).b.has(pid) ? 'Du hast diesen Spieler blockiert' : this.friends.friends(c.pid, pid) ? '' : 'Schreiben könnt ihr euch nur als Freunde'; return this.store.within(th, c.pid) ? '' : th.k === 'g' ? 'Du bist nicht mehr in dieser Gruppe' : 'Du bist nicht mehr in dieser Lobby';
  }
  conns(pid) { return this.social.conns(pid).filter(c => c.chat); }
  /** Bis wohin alle anderen empfangen haben */
  got(th, pid) { const l = th.k === 'd' ? [this.other(th, pid)] : this.store.active(th).filter(p => p !== pid); return l.length ? Math.min(...l.map(p => th.m.get(p).got)) : 0; }
  line(x, pid) { return { n: x.n, t: x.t, f: this.tag(x.f), x: x.x, ...(x.f === pid ? { c: x.c } : {}) }; }
  name(pid) { return this.social.face(pid, this.social.conns(pid)).name; }

  /** Eintrag in der Übersicht, oder null, wenn es für diesen Spieler nichts zu zeigen gibt */
  entry(th, pid, here) {
    const s = this.store, m = th.m.get(pid), on = s.within(th, pid) ? 1 : 0, l = th.l.filter(x => s.sees(th, pid, x)), last = l.at(-1), pal = th.k === 'd' ? this.other(th, pid) : ''; if (pal ? !last || this.friends.of(pid).b.has(pal) : !on && !last) return null; const face = p => this.social.face(p, here.get(p));
    return { chat: this.ref(th, pid), k: th.k, on, n: last?.n || 0, un: l.filter(x => x.n > m.read && x.f !== pid).length, read: m.read, got: this.got(th, pid), t: last?.t || th.t, ...(pal ? { who: face(pal) } : { m: [...th.m.keys()].filter(p => (on ? s.within(th, p) : true)).map(face) }), last: last ? { ...this.line(last, pid), x: last.x.slice(0, 90), name: this.name(last.f) } : null };
  }
  /** Übersicht an alle Fenster eines Spielers */
  show(pid, here = this.social.here()) { const to = this.conns(pid); if (!to.length) return; const l = this.store.list(pid).map(th => this.entry(th, pid, here)).filter(Boolean); for (const c of to) c.send('chats', { me: this.tag(pid), list: l }); }

  // ---------- Nachrichten vom Browser ----------
  handle(c, d, now = Date.now()) {
    const s = this.store, no = (t, more) => c.send?.('chatno', { chat: String(d.chat ?? '').slice(0, 40), ...(typeof d.c === 'string' ? { c: d.c.slice(0, 24) } : {}), t, ...more });
    if (d.a === 'hello') { c.chat = 1; if (s.loaded && !this.rooms.profiles.opening) { this.dirty.add(c.pid); this.due = 0; } else if (!s.fault) Promise.all([s.ready, this.rooms.profiles.ready]).then(() => { this.dirty.add(c.pid); }); return; }
    if (!s.loaded || !this.friends.loaded || this.rooms.profiles.opening) return no(DOWN, { again: 1 }); if (d.a === 'at') return this.at(c, d, now);
    if (d.a === 'report') return this.report(c, d, now); this.sync(now); const at = this.find(c, d.chat); if (!at) return no('Diesen Chat gibt es nicht mehr');
    if (d.a === 'open') return this.social.allow(c, 'see', now) ? this.page(c, at, d) : no('Das ging etwas zu schnell. Bitte kurz warten.');
    if (d.a === 'cut') { if (at.th && this.social.allow(c, 'see', now)) { s.put('cut', now, at.th.id, c.pid, at.th.n); this.dirty.add(c.pid); this.due = 0; } return; }
    if (d.a === 'say') this.say(c, at, d, no, now);
  }

  say(c, at, d, no, now) {
    const s = this.store, text = cleanText(d.x), done = x => s.saved().then(() => { for (const o of this.conns(c.pid)) o.send('sent', { chat: this.ref(at.th, c.pid), c: x.c, n: x.n, t: x.t }); }); if (typeof d.c !== 'string' || !NONCE.test(d.c)) return no('Ungültige Nachricht');
    const twin = s.twin(at.th, c.pid, d.c); if (twin) return void done(twin); const bar = this.bar(c, at); if (bar) return no(bar); if (!text) return no(typeof d.x === 'string' && [...d.x].length > MAX_TEXT ? `Höchstens ${MAX_TEXT} Zeichen` : 'Diese Nachricht ist leer');
    if (at.th?.l.slice(-6).some(x => x.f === c.pid && x.x === text && now - x.t < SAME)) return no('Das hast du gerade schon geschrieben'); if (!this.social.allow(c, 'say', now)) return no('Zu viele Nachrichten. Bitte kurz warten.'); if (!this.social.allow(c, 'talk', now)) return no('Für heute sind es zu viele Nachrichten');
    if (!at.th) { const id = Messages.direct(c.pid, at.pid); s.put('new', now, id, 'd', [c.pid, at.pid], ''); at.th = s.threads.get(id); }
    const th = at.th, to = s.active(th), skip = to.filter(p => p !== c.pid && this.friends.barred(c.pid, p)), first = to.filter(p => !th.l.some(x => s.sees(th, p, x))); s.put('say', now, th.id, c.pid, th.n + 1, text, d.c, skip.length ? skip : 0);
    const x = th.l.at(-1), name = this.name(c.pid); for (const p of to) { if (skip.includes(p)) continue; if (first.includes(p)) { this.dirty.delete(p); this.show(p); } for (const o of this.conns(p)) if (o !== c) o.send('msg', { chat: this.ref(th, p), k: th.k, name, m: this.line(x, p) }); }
    done(x);
  }
  /** Empfangen und gelesen. Der Browser bestätigt nur für sich selbst, und nie weiter, als es Nachrichten gibt. */
  at(c, d, now) {
    const at = this.find(c, d.chat), th = at?.th, m = th?.m.get(c.pid); if (!m || !this.social.allow(c, 'at', now)) return; const up = v => (Number.isInteger(v) ? Math.min(th.n, v) : 0), read = Math.max(m.read, up(d.read)), got = Math.max(m.got, read, up(d.got)); if (read === m.read && got === m.got) return;
    const far = got > m.got, seen = read > m.read; this.store.put('at', now, th.id, c.pid, got, read); if (seen) for (const o of this.conns(c.pid)) if (o !== c) o.send('chatat', { chat: this.ref(th, c.pid), read });
    if (far) for (const p of this.store.active(th)) if (p !== c.pid && !this.friends.barred(c.pid, p)) for (const o of this.conns(p)) o.send('chatat', { chat: this.ref(th, p), got: this.got(th, p) });
  }
  /** Verlauf, die neuesten zuerst geladen. before: ältere Seite */
  page(c, at, d) {
    const { th, pid } = at, s = this.store, before = Number.isInteger(d.before) && d.before > 0 ? d.before : Infinity, l = th ? th.l.filter(x => x.n < before && s.sees(th, c.pid, x)) : [], part = l.slice(-PAGE), why = this.bar(c, at);
    c.send?.('thread', { chat: th ? this.ref(th, c.pid) : 'd:' + this.tag(pid), before: before === Infinity ? 0 : before, more: l.length > part.length ? 1 : 0, why, got: th ? this.got(th, c.pid) : 0, read: th?.m.get(c.pid).read || 0, names: Object.fromEntries([...new Set(part.map(x => x.f))].map(p => [this.tag(p), this.name(p)])), l: part.map(x => this.line(x, c.pid)) });
  }
  /** Spieler melden. Der Server hält selbst fest, was der Meldende im genannten Chat sehen konnte; Texte vom Browser zählen nicht. */
  report(c, d, now) {
    const say = t => c.send?.('note', t), pid = this.rooms.profiles.whois(d.id); if (!pid || pid === c.pid || !this.social.known(pid) || !Number.isInteger(d.why) || !WHYS[d.why]) return c.send?.('err', 'Diese Meldung ist nicht möglich'); if (!this.social.allow(c, 'report', now)) return c.send?.('err', 'Du hast gerade schon mehrere Meldungen geschickt');
    const th = this.find(c, d.chat)?.th, log = th?.m.has(pid) ? th.l.filter(x => this.store.sees(th, c.pid, x)).slice(-30).map(x => [x.t, x.f, x.x]) : [];
    if (!this.store.reports.some(r => r.by === c.pid && r.who === pid && r.why === d.why && now - r.t < 864e5)) { this.store.put('report', now, '', { t: now, by: c.pid, who: pid, name: this.name(pid), why: d.why, k: th?.k || '', log }); this.log('Meldung eingegangen', WHYS[d.why]); } this.store.saved().then(() => say('Danke, deine Meldung ist gespeichert'));
  }

  // ---------- Takt ----------
  tick(now = Date.now()) { if (now < this.due || !this.store.loaded) return; this.due = now + this.everyMs; this.sync(now); if (!this.dirty.size) return; const l = [...this.dirty], here = this.social.here(); this.dirty.clear(); for (const p of l) this.show(p, here); }
  /** Profil gelöscht: Direktchats verschwinden auf beiden Seiten, eigene Nachrichten aus Gruppen ebenso. */
  wipe(c) { if (!this.store.loaded) return void this.store.ready.then(() => { if (this.store.loaded) this.wipe(c); }); for (const th of this.store.list(c.pid)) this.touch(th); if (this.store.of.has(c.pid)) this.store.put('gone', Date.now(), c.pid); this.dirty.add(c.pid); this.due = 0; }
  stats() { return { verlaeufe: this.store.threads.size, nachrichten: this.store.total, meldungen: this.store.reports.length, ...(this.store.fault ? { stoerung: 1 } : {}) }; }
  flush() { return this.store.flush(); }
}
