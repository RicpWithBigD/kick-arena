// Freunde, Online-Status, Einladungen und Gruppen. Beziehungen speichert friends.js, gespielt und gesucht wird in den vorhandenen Lobbys (rooms.js) und der vorhandenen Warteschlange (queue.js).
// Der Status wird nie gemeldet, sondern mehrmals in der Sekunde aus den Verbindungen, Räumen und Suchaufträgen abgelesen und nur bei Änderungen verschickt. Kein Ablauf kann deshalb vergessen, ihn zu setzen.
// Nach außen gehen nur öffentliche Spieler-IDs (profiles.tag). Einladungen leben im Arbeitsspeicher, Freundschaften auf der Platte. Gruppen stellt chat.js nach einem Neustart aus ihrem Verlauf wieder her.
import { randomBytes } from 'node:crypto';
import { Friends, MAX } from './friends.js';
import { Profiles } from './profiles.js';
import { cleanName, reserved } from '../shared/names.js';
import { RANKED, rankCode } from '../shared/progress.js';
import { ROOM_MODES, sizeOf, kindOf } from '../shared/street.js';

const GROUP = 4, DOWN = 'Freunde sind gerade nicht verfügbar. Bitte später erneut versuchen.', GONE = 'Diese Einladung ist nicht mehr gültig', NOBODY = 'Spieler nicht gefunden';
/** Höchstens so viele Aktionen je Zeitraum und Profil. Für einen Internetanschluss gilt das Vierfache, dort spielen vielleicht mehrere. */
const LIMIT = { find: [30, 6e4], ask: [20, 36e5], inv: [20, 6e4], card: [60, 6e4], any: [120, 6e4], miss: [20, 6e5], name: [12, 6e4], reg: [60, 36e5], say: [8, 1e4], talk: [1000, 864e5], at: [240, 6e4], see: [90, 6e4], report: [6, 36e5], code: [20, 6e5], link: [12, 36e5], wipe: [6, 36e5], mod: [240, 6e4], login: [5, 9e5], season: [60, 6e4], shop: [40, 6e4], train: [60, 6e4], career: [30, 6e4] }, NEW = 600;      // miss: unbekannte Spieler-IDs, gegen Durchprobieren · reg, NEW: neue Spieler je Stunde, je Anschluss (das Vierfache, viele Handys teilen sich eine Adresse) und insgesamt · say, talk: Chatnachrichten in zehn Sekunden und am Tag
const plain = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const live = r => !!r?.match && r.match.ph !== 'end', busy = c => !!c.room && (live(c.room) || ((c.room.ranked || !!c.room.cup) && !c.room.played)), own = r => !!r && !r.quick;      // own: private Lobby

export class Social {
  /** everyMs: so oft wird der Stand verglichen · inviteMs: so lange gilt eine Einladung · offMs: kurze Aussetzer (Seite neu laden) zählen noch als online · leadMs: danach übernimmt jemand anderes die Leitung · partyMs: danach ist der Platz in der Gruppe weg */
  constructor(rooms, { dir = null, everyMs = 300, inviteMs = 120000, offMs = 8000, leadMs = 30000, partyMs = 180000, log = console.error } = {}) {
    Object.assign(this, { rooms, everyMs, inviteMs, offMs, leadMs, partyMs, log, friends: new Friends({ dir, log }), last: new Map(), off: new Map(), pals: new Map(), full: new Set(), invites: new Map(), groups: new Set(), group: new Map(), shown: new WeakMap(), rate: new Map(), no: new Map(), due: 0, nr: 0 });
  }
  open() { return this.friends.open().then(() => { for (const pid of this.friends.people.keys()) this.profiles.tag(pid); }); }
  get profiles() { return this.rooms.profiles; }

  // ---------- Nachschlagen ----------
  /** Alle Verbindungen nach Profil */
  here() { return this.rooms.cups.here(); }
  conns(pid) { return [...this.rooms.tokens.values()].filter(c => c.send && c.pid === pid); }
  /** Wie jemand heißt und aussieht: zuerst die offene Verbindung, dann Freundesdaten, dann das Profil. */
  face(pid, l) {
    const p = this.profiles.faces.get(pid), f = this.friends.of(pid), c = l?.find(x => x.named) || l?.[0]; const rk = Math.max(-1, ...RANKED.map(m => rankCode(p?.r[m])));
    return { id: this.profiles.tag(pid), name: (c?.named && c.name) || f.name || p?.name || 'Spieler', look: this.profiles.fit(pid, (c?.named && c.look) || f.look || p?.look || null), lv: p?.lv || 1, title: p?.title || '', rk };
  }
  known(pid) { return this.profiles.faces.has(pid) || this.friends.people.has(pid) || this.conns(pid).length > 0; }

  /** Was jemand gerade tut. Bei mehreren Fenstern zählt das Wichtigste. */
  status(l) {
    const of = c => {
      const r = c.room; if (busy(c)) return [6, { s: 'match', mode: r.mode, kind: r.ranked ? 'rank' : r.cup ? 'cup' : r.car ? 'car' : '' }]; if (c.ticket) return [5, { s: 'seek', mode: c.ticket.mode }];
      if (own(r)) return [4, { s: 'lobby', mode: r.mode, n: r.members.length, size: this.rooms.size(r), open: r.door && !this.rooms.shut(r) ? 1 : 0 }]; if (r && !r.played) return [3, { s: 'seek', mode: r.mode }];
      return c.at === 'solo' ? [2, { s: 'solo' }] : c.at === 'back' ? [0, { s: 'on' }] : [1, { s: 'menu' }];
    };
    return l.map(of).reduce((a, b) => (b[0] > a[0] ? b : a))[1];
  }
  stat(pid) { return this.last.get(pid)?.v || { s: 'off', t: this.friends.of(pid).seen }; }

  /** Bremse gegen Massenanfragen */
  allow(c, kind, now = Date.now(), look = false) {
    const [n, ms] = LIMIT[kind], keys = [[`${kind}|${c.pid}`, n], ...(c.net ? [[`${kind}|n${c.net}`, n * 4]] : []), ...(kind === 'reg' ? [['reg|', NEW]] : [])], l = keys.map(([k]) => (this.rate.get(k) || []).filter(t => now - t < ms)); if (l.some((q, i) => q.length >= keys[i][1])) return false;
    if (!look) keys.forEach(([k], i) => this.rate.set(k, [...l[i], now])); return true;      // look: nur nachsehen, nicht zählen
  }

  /** Wer einen Namen hat, wird dauerhaft angemeldet und ist ab dann über seine Spieler-ID zu finden, egal ob online. Vorher zeigt der Browser keine ID an. */
  async enroll(c) {
    await this.profiles.ready; if (!c.named) return; const pid = c.pid, p = this.profiles.faces.get(pid); if (p && p.name === c.name && (!c.look || String(p.look) === String(this.profiles.fit(pid, c.look)))) return;
    if (!p && (this.profiles.tight || !this.allow(c, 'reg'))) return c.send?.('err', 'Gerade melden sich sehr viele neue Spieler an. Deine Spieler-ID bekommst du beim nächsten Öffnen.');
    if (await this.profiles.register(pid, c.name, c.look, { kit: c.kit, nr: c.nr })) { const f = this.profiles.faces.get(pid); if (c.pid === pid && f && String(f.look) === String(c.look) && f.kit === c.kit) c.worn = [pid, f.eq]; this.full.add(pid); this.due = 0; if (!p) this.rooms.guard.newcomer(c); } else c.send?.('err', 'Deine Spieler-ID konnte nicht gespeichert werden. Bitte lade die Seite später neu.');
  }

  // ---------- Nachrichten ----------
  handle(c, d, now = Date.now()) {
    const no = t => { if (t) c.send?.('err', t); }, f = this.friends;
    if (!f.loaded) { if (d.a !== 'hello' && d.a !== 'at') return no(DOWN); if (!f.fault) f.ready.then(() => c.send && f.loaded && this.handle(c, d)); return; }
    if (d.a === 'hello') { const name = cleanName(d.name), free = name && this.rooms.title(c.pid, name) === name; if (name && !free) c.send?.('err', reserved(name) ? 'Dieser Name ist für die Moderation reserviert. Bitte wähle einen anderen.' : 'Dieser Name ist für dich gesperrt. Bitte wähle einen anderen.'); if (!c.room && !c.ticket) { this.rooms.dress(c, d); this.rooms.shop.keep(c); } c.named = free && (c.named || !c.room && !c.ticket || name === c.name) ? 1 : 0; c.soc = 1; if (c.named && this.fresh(c, now)) { f.face(c.pid, c.name, c.look); this.enroll(c).catch(e => this.log('Anmeldung', e.message)); } this.full.add(c.pid); this.shown.delete(c); this.due = 0; this.rooms.guard.greet(c); return; }
    if (d.a === 'at') { c.at = ['menu', 'solo', 'back'].includes(d.v) ? d.v : 'menu'; return; }
    if (this.profiles.opening) return void this.profiles.ready.then(() => c.send && this.handle(c, d)).catch(e => this.log('Fehler nach dem Laden', e));      // gleich nach einem Neustart: erst wenn alle Profile im Verzeichnis stehen
    if (!this.allow(c, 'any', now)) return no('Das ging etwas zu schnell. Bitte kurz warten.'); this.due = 0; if (['ask', 'yes', 'inv', 'take', 'join'].includes(d.a) || (d.a === 'group' && ['new', 'go'].includes(d.do))) { const t = this.rooms.guard.stop(c.pid, 'all'); if (t) return no(t); }
    if (d.a === 'find') return this.find(c, d, now); if (d.a === 'take' || d.a === 'pass' || d.a === 'undo') return this.answer(c, d, now); if (d.a === 'group') return this.lead(c, d);
    const pid = this.profiles.whois(d.id); if (!pid || !this.known(pid)) return no(NOBODY);
    if (d.a === 'card') return this.allow(c, 'card', now) ? this.card(c, pid) : undefined; if (d.a === 'inv') return this.invite(c, pid, d.kind === 'group' ? 'group' : 'lobby', now); if (d.a === 'join') return this.follow(c, pid, d);
    if (d.a === 'ask') {
      if (!c.named) return no('Gib dir zuerst im Profil einen Namen'); if (!f.of(c.pid).i.has(pid) && !this.allow(c, 'ask', now)) return no('Du hast gerade viele Anfragen verschickt. Bitte später weitermachen.');
      const t = f.ask(c.pid, pid); if (t) return no(t); this.keep(c.pid); this.keep(pid); if (f.friends(c.pid, pid)) { c.send?.('note', `Du und ${this.face(pid, this.conns(pid)).name} seid jetzt Freunde`); this.tell(pid, `Du und ${c.name} seid jetzt Freunde`); } else { c.send?.('note', 'Freundschaftsanfrage gesendet'); if (!f.of(pid).b.has(c.pid)) this.tell(pid, `${c.name} möchte mit dir befreundet sein`); }
    } else if (d.a === 'yes') { const t = f.accept(c.pid, pid); if (t) return no(t); this.keep(c.pid); this.keep(pid); this.tell(pid, `${this.face(c.pid, [c]).name} hat deine Anfrage angenommen`); }
    else if (d.a === 'no') f.decline(c.pid, pid); else if (d.a === 'drop') f.withdraw(c.pid, pid); else if (d.a === 'free') f.unblock(c.pid, pid);
    else if (d.a === 'end' || d.a === 'block') { if (d.a === 'end') f.part(c.pid, pid); else { const t = f.block(c.pid, pid); if (t) return no(t); this.keep(pid); const g = this.group.get(c.pid); if (g && this.group.get(pid) === g) this.leave(c.pid); } for (const v of [...this.invites.values()]) if ((v.from === c.pid && v.to === pid) || (v.from === pid && v.to === c.pid)) this.invites.delete(v.id); }
    else return; for (const p of [c.pid, pid]) { this.full.add(p); this.rooms.chat.dirty.add(p); }      // blockiert oder entfernt: Auch die Chatliste ändert sich
  }
  /** Darf der Name oder das Aussehen gerade gespeichert werden? Unverändertes kostet nichts, ständiges Wechseln wird gebremst. Für neue Spieler gilt die Grenze in enroll(). */
  fresh(c, now) { const same = p => p && p.name === c.name && (!c.look || String(p.look) === String(c.look)), p = this.friends.people.get(c.pid); return !this.profiles.faces.has(c.pid) || (same(this.profiles.faces.get(c.pid)) && (!p || same(p))) || this.allow(c, 'name', now); }
  /** Besucher ohne Spuren wieder vergessen */
  fade(pid) { if (!this.profiles.faces.has(pid) && !this.friends.people.has(pid) && !this.conns(pid).length) this.profiles.untag(pid); }
  /** Name und Aussehen dauerhaft merken, damit die Liste auch stimmt, wenn der andere offline ist. */
  keep(pid) { const e = this.face(pid, this.conns(pid)); this.friends.face(pid, e.name, e.look); }
  tell(pid, text, kind = 'note') { for (const c of this.conns(pid)) if (!live(c.room)) c.send(kind, text); }

  // ---------- Suche und Spielerkarte ----------
  /** Nach Name oder Spieler-ID. Wer blockiert ist oder blockiert hat, taucht nicht auf. Der Online-Status bleibt Freunden vorbehalten. */
  find(c, d, now) {
    if (!this.allow(c, 'find', now)) return c.send?.('err', 'Bitte kurz warten und dann weitersuchen'); const raw = String(d.q ?? '').slice(0, 60), q = plain(raw), { tag, like } = Profiles.parse(raw); if (tag && like && !this.allow(c, 'miss', now, true)) return c.send?.('err', 'Zu viele unbekannte Spieler-IDs. Bitte warte ein paar Minuten.');
    const here = this.here(), out = [], id = this.profiles.whois(raw), done = new Set([c.pid]);
    const add = (pid, w) => { if (done.has(pid)) return; done.add(pid); if (!this.friends.barred(c.pid, pid)) out.push([w, pid]); }; if (id && this.known(id)) add(id, 0);
    if (q.length > 1) { const look = (pid, name) => { const n = plain(name); if (n.includes(q)) add(pid, n === q ? 1 : n.startsWith(q) ? 2 : 3); }; for (const [pid, l] of here) { const x = l.find(o => o.named); if (x) look(pid, x.name); } for (const [pid, p] of this.profiles.faces) if (!here.get(pid)?.some(o => o.named)) look(pid, p.name); for (const [pid, p] of this.friends.people) if (p.name && !this.profiles.faces.has(pid) && !here.get(pid)?.some(o => o.named)) look(pid, p.name); }
    const l = out.map(([w, pid]) => [w, this.face(pid, here.get(pid))]).sort((a, b) => a[0] - b[0] || b[1].lv - a[1].lv || (a[1].name + a[1].id < b[1].name + b[1].id ? -1 : 1)); const why = l.length ? '' : id === c.pid ? 'own' : id && this.friends.of(c.pid).b.has(id) ? 'block' : tag && like ? 'id' : like ? 'form' : 'name'; if (why === 'id') this.allow(c, 'miss', now);      // Wer mich blockiert hat, sieht für mich aus wie nicht vorhanden
    c.send?.('found', { q: raw, why, more: Math.max(0, l.length - 20), list: l.slice(0, 20).map(e => e[1]) });
  }
  /** Spielerkarte. Ränge und Titel stehen ohnehin in der Weltrangliste, alles Weitere sehen nur Freunde. */
  card(c, pid) {
    if (this.friends.of(pid).b.has(c.pid)) return c.send?.('err', NOBODY); const p = this.profiles.faces.get(pid), mate = this.friends.friends(c.pid, pid) || pid === c.pid, met = this.friends.of(c.pid).met.find(m => m[0] === pid);
    c.send?.('card', { ...this.face(pid, this.conns(pid)), me: pid === c.pid ? 1 : 0, r: p?.r || null, ...(met ? { met: { t: met[1], mode: met[2], kind: met[3], same: met[4] } } : {}), ...(mate ? { since: this.friends.of(c.pid).f.get(pid) || 0, n: p?.n || 0, w: p?.w || 0, g: p?.g || 0, cups: p?.cups || 0 } : {}) });
  }

  // ---------- Einladungen ----------
  invite(c, to, kind, now) {
    const no = t => c.send?.('err', t), l = this.conns(to), name = this.face(to, l).name; if (!this.friends.friends(c.pid, to)) return no('Einladen kannst du nur Freunde'); if (!l.length) return no(`${name} ist gerade offline`); if (l.some(busy)) return no(`${name} spielt gerade ein Match`);
    let r = null, g = null; if (kind === 'lobby') { r = c.room; if (!own(r)) return no('Eröffne zuerst eine private Lobby'); if (r.members.some(p => p.pid === to)) return no(`${name} ist schon in deiner Lobby`); const t = this.rooms.shut(r); if (t) return no(t); }
    else { g = this.group.get(c.pid); if (g?.m.some(p => p.pid === to)) return no(`${name} ist schon in deiner Gruppe`); if (g && g.m.length >= GROUP) return no(`Deine Gruppe ist voll (${GROUP})`); }
    const at = v => v.kind === kind && (kind === 'lobby' ? v.code === r.code : v.g === g), old = [...this.invites.values()].find(v => v.from === c.pid && v.to === to && v.kind === kind); if (old && at(old) && old.until > now) return no(`${name} hat deine Einladung schon`);
    if (now < (this.no.get(c.pid + to) || 0)) return no(`${name} hat gerade abgelehnt. Bitte etwas warten.`); if (!this.allow(c, 'inv', now)) return no('Zu viele Einladungen in kurzer Zeit. Bitte kurz warten.');
    if (old) this.invites.delete(old.id); if (kind === 'group' && !g) g = this.found(c); const v = { id: randomBytes(8).toString('hex'), kind, from: c.pid, to, code: r?.code || '', g, until: now + this.inviteMs }; this.invites.set(v.id, v); c.send?.('note', `Einladung an ${name} gesendet`);
  }
  /** Wohin führt die Einladung noch? */
  valid(v, now) { return v.until > now && this.friends.friends(v.from, v.to) && (v.kind === 'lobby' ? this.rooms.rooms.has(v.code) : this.groups.has(v.g)); }
  answer(c, d, now) {
    const no = t => c.send?.('err', t), v = this.invites.get(String(d.inv ?? '')); if (d.a === 'undo') { if (v?.from === c.pid) this.invites.delete(v.id); return; }
    if (!v || v.to !== c.pid) { if (d.a === 'take' && c.took !== d.inv) no(GONE); return; }      // zweiter Druck auf „Annehmen“: schon erledigt, kein Fehler
    if (d.a === 'pass') { this.invites.delete(v.id); this.no.set(v.from + v.to, now + 20000); return this.tell(v.from, `${this.face(c.pid, [c]).name} hat gerade keine Zeit`); }
    if (!this.valid(v, now)) { this.invites.delete(v.id); return no(GONE); } if (busy(c)) return no('Dein Match läuft noch'); if (c.ticket?.hit) return no('Beantworte zuerst das gefundene Match');
    if (v.kind === 'lobby') { const r = this.rooms.rooms.get(v.code); if (c.room !== r) { const t = this.rooms.shut(r); if (t) return no(t); this.invites.delete(v.id); c.took = v.id; this.rooms.join(c, { ...d, kind: 'code', code: v.code }); } else this.invites.delete(v.id); return; }
    const t = this.enter(v.g, c); if (t) return no(t); this.invites.delete(v.id); c.took = v.id;
  }
  /** In die offene Lobby eines Freundes, ohne Einladung und ohne Code. */
  follow(c, pid, d) {
    const no = t => c.send?.('err', t), name = this.face(pid, this.conns(pid)).name; if (!this.friends.friends(c.pid, pid)) return no('Beitreten kannst du nur bei Freunden'); if (busy(c)) return no('Dein Match läuft noch'); if (c.ticket?.hit) return no('Beantworte zuerst das gefundene Match');
    const r = this.conns(pid).map(x => x.room).find(own); if (!r) return no(`${name} ist in keiner Lobby mehr`); if (c.room === r) return; if (!r.door || r.members.some(p => this.friends.barred(c.pid, p.pid))) return no('In diese Lobby kommt man nur mit Einladung'); const t = this.rooms.shut(r); if (t) return no(t);
    this.rooms.join(c, { ...d, kind: 'code', code: r.code });
  }

  // ---------- Gruppe ----------
  size(pid) { return this.group.get(pid)?.m.length || 0; }
  found(c) { const g = { id: ++this.nr, lead: c.pid, m: [] }; this.groups.add(g); this.add(g, c); return g; }
  add(g, c) { g.m.push({ pid: c.pid, c, gone: 0 }); this.group.set(c.pid, g); }
  /** Beitreten. Wer schon in einer Gruppe ist, verlässt sie; laufende Suchen passen danach nicht mehr und enden. */
  enter(g, c) {
    if (g.m.some(p => p.pid === c.pid)) return ''; if (g.m.length >= GROUP) return 'Diese Gruppe ist schon voll'; if (g.m.some(p => this.friends.barred(c.pid, p.pid))) return 'In dieser Gruppe ist jemand, mit dem du nicht spielen möchtest oder umgekehrt';
    this.leave(c.pid); this.stop([c.pid, ...g.m.map(p => p.pid)]); for (const p of g.m) this.tell(p.pid, `${this.face(c.pid, [c]).name} ist jetzt in der Gruppe`); this.add(g, c); return '';
  }
  leave(pid, why = '') {
    const g = this.group.get(pid); if (!g) return; this.stop(g.m.map(p => p.pid)); this.group.delete(pid); g.m = g.m.filter(p => p.pid !== pid); if (why) this.tell(pid, why); this.due = 0;
    if (!g.m.length) { this.groups.delete(g); return; } const name = this.face(pid, this.conns(pid)).name; for (const p of g.m) this.tell(p.pid, `${name} ist nicht mehr in der Gruppe`); if (g.lead === pid) this.hand(g, (g.m.find(p => !p.gone) || g.m[0]).pid);
  }
  hand(g, pid) { if (g.lead === pid) return; this.stop(g.m.map(p => p.pid)); g.lead = pid; const name = this.face(pid, this.conns(pid)).name; for (const p of g.m) this.tell(p.pid, p.pid === pid ? 'Du leitest jetzt die Gruppe' : `${name} leitet jetzt die Gruppe`); }
  /** Suche beenden, weil sich die Gruppe geändert hat. Ein schon gefundenes Match bleibt gültig, dafür wird niemand bestraft. */
  stop(pids) { for (const t of [...this.rooms.queue.tickets]) if (!t.hit && t.members.some(p => pids.includes(p.pid))) this.rooms.queue.cancel(t, 'group'); }

  /** Aktionen der Gruppe. Entfernen, Leitung abgeben und Starten darf nur, wer sie leitet. */
  lead(c, d) {
    const no = t => c.send?.('err', t), g = this.group.get(c.pid); if (d.do === 'new') { if (!g) this.found(c); return; } if (!g) return no('Du bist in keiner Gruppe'); if (d.do === 'leave') return this.leave(c.pid);
    if (g.lead !== c.pid) return no('Das darf nur, wer die Gruppe leitet'); if (d.do === 'go') return d.what === 'lobby' ? this.gather(g, c, d) : g.m.length > 1 ? this.search(c, d.mode) : this.rooms.queue.enter(c, d);
    const q = g.m.find(p => p.pid === this.profiles.whois(d.id)); if (!q || q.pid === c.pid) return no('Dieser Spieler ist nicht mehr in der Gruppe'); if (d.do === 'lead') return q.gone ? no('Dieser Spieler ist gerade nicht verbunden') : this.hand(g, q.pid); if (d.do === 'kick') this.leave(q.pid, 'Du bist nicht mehr in der Gruppe');
  }
  /** Mit welcher Verbindung ein Mitglied mitspielt: die, mit der es beigetreten ist, sonst eine andere freie. */
  pick(p) { const l = this.conns(p.pid).filter(c => c.soc); return l.find(c => c === p.c && !busy(c)) || l.find(c => !busy(c)) || l[0]; }
  /** Warum ein Mitglied gerade nicht mitkommen kann. mine: Lobby, in der es schon sein darf */
  stuck(p, c, mine) { const n = this.face(p.pid, c ? [c] : []).name; return !c ? `${n} ist gerade nicht verbunden` : this.rooms.guard.stop(p.pid, 'all') ? `${n} kann gerade nicht mitspielen` : busy(c) ? `${n} spielt gerade ein Match` : c.ticket?.hit ? `${n} hat gerade ein Match gefunden` : own(c.room) && c.room !== mine && c.room.members.some(o => o.pid !== p.pid) ? `${n} ist in einer anderen Lobby` : ''; }

  /** Ranglistensuche einer Gruppe: Beide kommen in eine private 2-gegen-2-Lobby, von dort sucht der vorhandene Weg für Teams. */
  search(c, mode) {
    const g = this.group.get(c.pid), no = t => { c.send?.('err', t); if (c.ticket) this.rooms.queue.tell(c.ticket, Date.now()); else this.rooms.queue.off(c, ''); }; if (String(mode) !== '2') return no('Als Gruppe geht in der Rangliste nur 2 gegen 2'); if (g.lead !== c.pid) return no('Die Suche startet, wer die Gruppe leitet');
    if (g.m.length > 2) return no('In der Rangliste spielt ihr zu zweit. Zu dritt oder viert geht eine private Lobby.'); if (this.rooms.closing) return no('Der Server startet gleich neu. Bitte in einer Minute erneut versuchen.'); if (busy(c)) return no('Dein Match läuft noch');
    const p = g.m.find(q => q.pid !== c.pid), o = this.pick(p), t = this.stuck(p, o, c.room); if (t) return no(t); if (own(c.room) && c.room.members.some(q => q !== c && q !== o)) return no('In deiner Lobby sind noch andere Spieler. Verlasse sie zuerst.');
    if (c.ticket?.party && c.ticket === o.ticket) return this.rooms.queue.tell(c.ticket, Date.now()); let r = c.room; if (own(r) && r.match) this.rooms.finish(r);
    if (!own(r) || r.mode !== '2' || o.room !== r || r.members.length !== 2) { for (const q of [c, o]) this.rooms.leave(q); r = this.rooms.create('2', false); if (!r) return no('Der Server ist gerade voll. Bitte später erneut versuchen.'); for (const q of [c, o]) { q.home = ''; this.rooms.seat(r, q); } }
    r.bots = 0; r.fill = [0, 0]; c.ready = o.ready = 1; this.rooms.push(r); this.rooms.queue.enter(c, { mode: '2', duo: 1 });
  }
  /** Private Lobby für die ganze Gruppe. Wer gerade nicht kann, bekommt eine Einladung, sobald er wieder frei ist. */
  gather(g, c, d) {
    const no = t => c.send?.('err', t); if (busy(c) || c.ticket?.hit) return no('Dein Match läuft noch'); const mode = g.m.length > 2 ? (kindOf(d.mode) === 'street' ? 's2' : '2') : ROOM_MODES.includes(String(d.mode)) ? String(d.mode) : '1'; this.stop(g.m.map(p => p.pid)); let r = c.room; if (own(r) && r.match) this.rooms.finish(r);
    if (!own(r) || this.rooms.host(r) !== c) { this.rooms.leave(c); if (this.rooms.closing) return no('Der Server startet gleich neu. Bitte in einer Minute erneut versuchen.'); r = this.rooms.create(mode, false); if (!r) return no('Der Server ist gerade voll. Bitte später erneut versuchen.'); c.home = ''; this.rooms.seat(r, c); }
    if (r.mode !== mode && r.members.length <= sizeOf(mode)) { r.mode = mode; this.rooms.rebalance(r); }
    for (const p of g.m) { if (p.pid === c.pid) continue; const o = this.pick(p); if (o?.room === r) continue; const t = this.stuck(p, o, r) || this.rooms.shut(r); if (t) { c.send?.('note', t); continue; } this.rooms.leave(o); o.home = ''; this.rooms.seat(r, o); } this.rooms.push(r);
  }

  // ---------- Takt ----------
  /** Einziger Ort, an dem Status, Gruppen und Einladungen verschickt werden: ablesen, mit dem zuletzt Gesendeten vergleichen, nur Unterschiede senden. */
  tick(now = Date.now()) {
    if (now < this.due || !this.friends.loaded) return; this.due = now + this.everyMs; const here = this.here(), f = this.friends;
    for (const [pid, l] of here) { const v = this.status(l), text = JSON.stringify(v); this.off.delete(pid); if (this.last.get(pid)?.text !== text) { this.last.set(pid, { text, v }); this.news(pid); } }
    for (const pid of this.last.keys()) if (!here.has(pid)) { if (!this.off.has(pid)) this.off.set(pid, now); else if (now - this.off.get(pid) >= this.offMs) { this.last.delete(pid); this.off.delete(pid); f.seen(pid); this.news(pid); this.fade(pid); } }
    for (const g of [...this.groups]) this.watch(g, here, now); for (const v of this.invites.values()) if (!this.valid(v, now) || !here.has(v.from) && !this.off.has(v.from)) this.invites.delete(v.id);
    for (const t of [...this.rooms.queue.tickets]) if (!t.hit && !t.party && t.members.some(p => this.size(p.pid) > 1)) this.rooms.queue.cancel(t, 'group');      // allein suchen geht nicht, solange jemand in der Gruppe wartet
    const inv = new Map(); for (const v of this.invites.values()) for (const [pid, k] of [[v.to, 'in'], [v.from, 'out']]) { let e = inv.get(pid); if (!e) inv.set(pid, e = { in: [], out: [] }); e[k].push(v); }
    for (const [pid, l] of here) for (const c of l) {
      if (!c.soc) continue; if (live(c.room)) { c.late = 1; continue; }      // im Match gehört die Leitung dem Spiel, danach kommt alles frisch
      if (c.late || this.full.has(pid)) { c.late = 0; c.send('social', this.view(pid, here)); } else { const q = this.pals.get(pid); if (q) c.send('pals', [...q].filter(b => f.friends(pid, b)).map(b => ({ id: this.profiles.tag(b), ...this.stat(b) }))); }
      const i = inv.get(pid), g = this.group.get(pid), old = this.shown.get(c) || { i: '', g: '' }, iv = i ? { in: i.in.map(v => this.brief(v, v.from, here)), out: i.out.map(v => ({ inv: v.id, kind: v.kind, id: this.profiles.tag(v.to) })) } : { in: [], out: [] }, gv = g ? this.party(g, pid, here) : null, it = JSON.stringify(iv), gt = JSON.stringify(gv);
      if (it !== old.i && (old.i || i)) c.send('invites', { ...iv, in: iv.in.map(v => ({ ...v, left: Math.max(0, this.invites.get(v.inv).until - now), total: this.inviteMs })) }); if (gt !== old.g && (old.g || g)) c.send('group', gv); this.shown.set(c, { i: it, g: gt });
    }
    this.pals.clear(); this.full.clear(); if (this.rate.size > 4000) for (const [k, l] of this.rate) if (now - l.at(-1) > (k.startsWith('talk') ? 864e5 : 36e5)) this.rate.delete(k); if (this.no.size > 2000) for (const [k, t] of this.no) if (t < now) this.no.delete(k);
  }
  /** Status geändert: alle Freunde vormerken */
  news(pid) { for (const b of this.friends.of(pid).f.keys()) { const q = this.pals.get(b); if (q) q.add(pid); else this.pals.set(b, new Set([pid])); } }
  /** Wer weg ist, behält seinen Platz eine Weile; die Leitung wechselt früher, damit die anderen weitermachen können. */
  watch(g, here, now) {
    for (const p of [...g.m]) { if (here.has(p.pid)) { p.gone = 0; continue; } p.gone ||= now; if (now - p.gone > this.partyMs) this.leave(p.pid); }
    const p = g.m.find(q => q.pid === g.lead), o = g.m.find(q => !q.gone); if (this.groups.has(g) && p?.gone && now - p.gone > this.leadMs && o) this.hand(g, o.pid);
  }

  // ---------- Anzeige ----------
  view(pid, here) {
    const f = this.friends, p = f.of(pid), face = b => this.face(b, here.get(b));
    return { id: this.profiles.tag(pid), reg: this.profiles.faces.has(pid) ? 1 : 0, max: MAX.friends, friends: [...p.f].map(([b, t]) => ({ ...face(b), since: t, ...this.stat(b) })), in: f.inbox(pid).map(([b, t]) => ({ ...face(b), t })), out: [...p.o].map(([b, t]) => ({ ...face(b), t })), blocks: [...p.b.keys()].map(b => ({ id: this.profiles.tag(b), name: face(b).name })),
      met: p.met.filter(m => !f.barred(pid, m[0])).map(([b, t, mode, kind, same]) => ({ ...face(b), t, mode, kind, same })) };
  }
  brief(v, pid, here) { const r = v.kind === 'lobby' ? this.rooms.rooms.get(v.code) : null; return { inv: v.id, kind: v.kind, ...this.face(pid, here.get(pid)), mode: r?.mode || '', n: r ? r.members.length : v.g?.m.length || 0, size: r ? this.rooms.size(r) : GROUP, shut: r ? this.rooms.shut(r) : v.g?.m.length >= GROUP ? 'Die Gruppe ist voll' : '' }; }
  party(g, pid, here) {
    return { max: GROUP, lead: this.profiles.tag(g.lead), me: this.profiles.tag(pid), m: g.m.map(p => ({ ...this.face(p.pid, here.get(p.pid)), on: p.gone ? 0 : 1, ...(this.last.get(p.pid)?.v || { s: 'off' }) })), out: [...this.invites.values()].filter(v => v.g === g).map(v => ({ id: this.profiles.tag(v.to), name: this.face(v.to, here.get(v.to)).name, inv: v.from === pid ? v.id : '' })) };
  }

  /** Anpfiff: Alle Menschen im Match merken sich gegenseitig für „Zuletzt gespielt“. */
  met(r) { this.friends.meet(kindOf(r.mode), r.ranked ? 'rank' : r.cup ? 'cup' : r.quick ? 'quick' : 'lobby', r.log.map(e => ({ pid: e.pid, name: e.name, look: e.look, team: e.team }))); for (const e of r.log) this.full.add(e.pid); }
  /** Profil gelöscht: Freundschaften, Anfragen und Spuren bei anderen verschwinden mit. */
  wipe(c) { const p = this.friends.of(c.pid), near = [...p.f.keys(), ...p.o.keys(), ...p.i.keys(), ...p.met.map(m => m[0])]; this.leave(c.pid); for (const v of [...this.invites.values()]) if (v.from === c.pid || v.to === c.pid) this.invites.delete(v.id); this.friends.erase(c.pid); for (const b of [c.pid, ...near]) this.full.add(b); this.due = 0; }
  report() { let f = 0; for (const p of this.friends.people.values()) f += p.f.size; return { freundschaften: f / 2, gruppen: this.groups.size, einladungen: this.invites.size, ...(this.friends.fault ? { stoerung: 1 } : {}) }; }
  flush() { return this.friends.flush(); }
}
