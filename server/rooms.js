// Räume, Lobbys, Matchstart, Rematch und Wiedereinstieg. Gegner für die Rangliste sucht server/queue.js.
import { randomBytes, randomInt } from 'node:crypto';
import { createMatch, stepMatch, snapshot, selfState, summary, queueInput, setBot } from '../shared/match.js';
import { TICK } from '../shared/core.js';
import { cleanVenue, pickVenue } from '../shared/venues.js';
import { pickKits, cleanKit, cleanNumber } from '../shared/kits.js';
import { cleanLook, dressRoster, PLAYERS } from '../shared/roster.js';
import { levelOf } from '../shared/stats.js';
import { makeReport, verdict } from '../shared/report.js';
import { RANKED, PLACE, FRESH_PER_DAY, metToday, rankCode, rankWeight, ratingChange, xpWeight } from '../shared/progress.js';
import { Profiles } from './profiles.js';
import { Queue } from './queue.js';
import { Cups } from './cups.js';
import { Social } from './social.js';
import { Chat } from './chat.js';
import { Guard } from './guard.js';
import { Seasons } from './seasons.js';
import { Shop } from './shop.js';
import { Training } from './training.js';
import { Career } from './career.js';
import { ROOM_MODES, SHARE, sizeOf, kindOf } from '../shared/street.js';
import { cleanName, reserved } from '../shared/names.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ROOMS = 500, SNAP = 1 / 30;
const code = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(32)]).join('');
const TOOK_PART = 180;      // drei Sekunden Bewegung oder drei Aktionen im ganzen Match: Wer weniger tut, hat nicht gespielt
const PER_NET = 12, HEAVY = 0.8;      // so viele Matches außerhalb von Rangliste und Turnier laufen je Internetanschluss gleichzeitig · ab dieser Auslastung beginnen keine weiteren davon
const HOME = 'anschluss', short = pid => pid.slice(0, 12), avg = l => l.reduce((a, b) => a + b, 0) / l.length;
const live = r => !!r?.match && r.match.ph !== 'end';
const street = r => kindOf(r.mode) === 'street', matchMode = r => (r.mode === 'duel' || street(r) ? kindOf(r.mode) : 'match');
const cleanMode = v => ROOM_MODES.includes(String(v)) ? String(v) : '1';

export class Rooms {
  constructor({ graceMs = 45000, lobbyGraceMs = 180000, countdownMs = 3000, versusMs = countdownMs * 5 / 3, versusGraceMs = 8000, matchTime = 300, acceptMs, seekGraceMs, seekRules, cups, social, chat, guard, season, clock = Date.now, log = console.error, profiles = new Profiles({ clock, log }) } = {}) {
    Object.assign(this, { clock, closing: false, graceMs, lobbyGraceMs, countdownMs, versusMs, versusGraceMs, matchTime, log, profiles, rooms: new Map(), tokens: new Map(), nextId: 1, guesses: [], load: 0, ends: new Map() }); this.queue = new Queue(this, { acceptMs, goneMs: seekGraceMs, rules: seekRules }); this.setBot = setBot; this.cups = new Cups(this, { ...cups, log }); this.social = new Social(this, { ...social, log }); this.chat = new Chat(this, { ...chat, log }); this.guard = new Guard(this, { ...guard, log }); this.seasons = new Seasons(this, { ...season, log }); this.shop = new Shop(this, { log }); this.training = new Training(this, { log, clock }); this.career = new Career(this, { log });
  }

  /** Laufende Matches */
  get active() { let n = 0; for (const r of this.rooms.values()) if (r.match && r.match.ph !== 'end') n++; return n; }
  get full() { return this.closing || this.rooms.size >= MAX_ROOMS; }
  /** Gastgeber ist der erste verbundene Spieler. */
  host(r) { return r.members.find(p => p.send) || r.members[0]; }

  /** Neue Verbindung oder Rückkehr mit bekanntem Token. key: Schlüssel des Profils aus dem Browser; fehlt er, bekommt der Browser einen neuen. */
  attach(send, token, key, net = '') {
    const old = typeof token === 'string' ? this.tokens.get(token) : null;
    if (old && (old.room || old.ticket) && Profiles.id(key) === old.pid) {      // die Marke allein reicht nicht: Zurück auf den Platz darf nur, wer auch den Schlüssel des Profils hat
      old.send?.close?.(4001, 'An anderer Stelle geöffnet');  // Leitung brach unbemerkt weg: die neue Verbindung zählt
      if (old.gone) old.away += Date.now() - old.gone; old.send = send; old.gone = 0; old.missed = null; old.net = net;
      send('hi', { id: old.id, token: old.token, resumed: 1 });
      const r = old.room; if (old.ticket) this.queue.tell(old.ticket, Date.now()); this.cups.greet(old); if (!r) { this.tell(old); return old; }
      if (r.match && r.match.ph === 'end') { this.reel(r, r.match.film.done, [old]); if (r.final) send.raw(r.final, true); if (!r.cup && !r.car) this.finish(r); }      // Abpfiff verpasst: Endstand nachreichen. Ein Turnierraum wird nie wieder zur Lobby
      else if (r.match && old.j >= 0) { setBot(r.match, old.j, false); this.sendStart(r, old); this.note(r, `${old.name} ist zurück`, old); }
      this.tell(old); this.push(r);
      return old;
    }
    const c = { id: 'p' + this.nextId++, token: randomBytes(16).toString('hex'), send, name: 'Spieler', team: 0, ready: 0, pad: 0, kit: 0, nr: 0, look: null, room: null, j: -1, gone: 0, again: 0, stay: 0, swap: 0, xp: 0, title: '', rate: null, foes: null, net, seen: 0, ask: null, wait: 0, ticket: null, home: '', lead: 9, rev: 0, ms: 0, watch: '', named: 0, at: 'menu', soc: 0, chat: 0, away: 0, played: null, mod: null };
    this.tokens.set(c.token, c); const own = Profiles.id(key) ? key : Profiles.newKey(); c.key = own; c.pid = Profiles.id(own); this.profiles.tag(c.pid);
    send('hi', { id: c.id, token: c.token, resumed: 0, key: own }); this.tell(c); this.cups.greet(c);
    return c;
  }

  /** Dem Browser sein Profil schicken. */
  tell(c) { this.profiles.card(c.pid).then(p => { this.take(c, p); if (c.room && !c.room.match) this.push(c.room); }, () => {}); }
  /** Werte aus dem Profil übernehmen: Stufe, Titel und Bewertung für Lobby und Wertung. rev zählt die Fassungen: Eine Buchung antwortet erst, wenn alle Beteiligten gespeichert sind. Kam inzwischen Neueres (Kauf, Training), wird frisch gelesen statt zurückgesprungen. */
  take(c, { view, info, rev }) {
    if (rev < c.rev) { if (view.last) this.profiles.card(c.pid).then(p => this.take(c, { ...p, view: { ...p.view, gain: view.gain, last: view.last } }), () => {}); return; }
    c.rev = rev; c.xp = info.xp; c.title = info.title; c.rate = info.r; c.foes = info.foes; c.send?.('me', view);
  }

  /** Verbindung verloren: im laufenden Match übernimmt vorübergehend ein Bot. */
  detach(c) {
    c.send = null; this.cups.seen(c);
    const r = c.room;
    if (r && r.match && r.match.ph !== 'end' && c.j >= 0) {
      c.gone = Date.now(); setBot(r.match, c.j, true);
      this.note(r, `${c.name}: Verbindung verloren – Bot übernimmt`); this.push(r);
    } else if (r && (r.ranked || r.cup) && !r.played) { c.gone = Date.now(); this.push(r); }      // kurz vor dem Anpfiff: Der Countdown wartet einen Moment auf die Rückkehr
    else if (r && !r.quick) { c.gone = Date.now(); c.ready = 0; this.push(r); }      // private Lobby: Platz bleibt frei, z. B. wenn jemand am Handy kurz den Code verschickt
    else if (c.ticket) c.gone = Date.now();      // in der Suche: server/queue.js räumt nach kurzer Frist auf
    else this.forget(c);
  }

  forget(c) { this.leave(c); this.tokens.delete(c.token); if (!this.social.last.has(c.pid)) this.social.fade(c.pid); }

  handle(c, k, d) {
    d = d && typeof d === 'object' ? d : {};
    if (k === 'in') { if (c.room?.match && c.j >= 0) queueInput(c.room.match, c.j, d.list); }
    else if (k === 'join') this.join(c, d);
    else if (k === 'leave') this.leave(c);
    else if (k === 'seek') this.queue.enter(c, d);
    else if (k === 'unseek') this.queue.drop(c);
    else if (k === 'accept') this.queue.accept(c, d);
    else if (k === 'cup') this.cups.handle(c, d);
    else if (k === 'social') this.social.handle(c, d);
    else if (k === 'chat') this.chat.handle(c, d);
    else if (k === 'guard') this.guard.handle(c, d);
    else if (k === 'mod') this.guard.mod(c, d);
    else if (k === 'season') this.seasons.handle(c, d);
    else if (k === 'shop') this.shop.handle(c, d);
    else if (k === 'train') this.training.handle(c, d);
    else if (k === 'career') this.career.handle(c, d);
    else if (k === 'start') { if (c.room && !c.room.quick && this.host(c.room) === c && this.canStart(c.room)) { const t = this.crowded(c.net); if (t) c.send('err', t); else this.start(c.room); } else c.send('err', 'Start nicht möglich'); }
    else if (k === 'back') this.back(c, d);
    else if (k === 'set') this.set(c, d);
    else if (k === 'kick') this.kick(c, d);
    else if (k === 'link') { const l = this.social.allow(c, 'link') && this.profiles.link(c.key); if (l) c.send('link', l); else c.send('err', 'Gerade nicht möglich. Bitte später erneut versuchen.'); }
    else if (k === 'top') this.top(c, d);
    else if (k === 'report') this.profiles.report(c.pid, String(d.id ?? '').slice(0, 24)).then(rep => c.send?.('report', rep || { id: String(d.id ?? '').slice(0, 24), none: 1 }), () => c.send?.('err', 'Der Spielbericht lässt sich gerade nicht laden'));
    else if (k === 'title') this.profiles.wear(c.pid, String(d.id ?? '').slice(0, 12)).then(p => { for (const o of new Set([c, ...this.shop.mates(c.pid)])) this.take(o, p); if (c.room) this.push(c.room); }, () => c.send?.('err', 'Speichern hat nicht geklappt'));
    else if (k === 'claim' && !this.guess(c)) c.send('err', 'Zu viele Versuche. Bitte später erneut probieren.');
    else if (k === 'claim' && typeof d.key === 'string') { this.profiles.exists(d.key).then(ok => (ok ? this.adopt(c, d.key) : c.send?.('err', 'Zu diesem Schlüssel gibt es kein Profil')), () => {}); }
    else if (k === 'claim') { const key = this.profiles.claim(d.code); if (key) this.adopt(c, key); else c.send('err', 'Dieser Code ist falsch oder abgelaufen'); }
    else if (k === 'wipe') { if (!this.social.allow(c, 'wipe')) return c.send('err', 'Das ging etwas zu schnell. Bitte später erneut versuchen.'); this.vanish(c); this.guard.wipe(c); this.cups.wipe(c); this.social.wipe(c); this.chat.wipe(c); this.seasons.wipe(c); this.profiles.remove(c.pid).then(() => { this.social.full.add(c.pid); for (const o of new Set([c, ...this.shop.mates(c.pid)])) this.tell(o); }, () => c.send?.('err', 'Löschen hat nicht geklappt')); }
    else if (k === 'ping') c.send('pong', { t: +d.t || 0 });
  }

  /** Vor dem Löschen eines Profils: Läuft in einem anderen Fenster noch ein Match oder eine Suche, endet das jetzt ohne Buchung. Sonst würde der Abpfiff das gelöschte Profil wieder anlegen. Für die Gegner gilt es als Aufgabe. */
  vanish({ pid }) {
    for (const r of this.rooms.values()) if (live(r)) for (const e of r.log) if (e.pid === pid && !e.done) Object.assign(e, { done: 1, left: 1 });
    for (const o of [...this.tokens.values()]) if (o.pid === pid && (o.ticket || live(o.room) || ((o.room?.ranked || o.room?.cup) && !o.room.played))) { const m = live(o.room); this.leave(o); if (m) o.send?.('abort', 'Das Match endet hier, weil du dein Profil gelöscht hast.'); if (!o.send) this.forget(o); }
  }
  /** Gegen das Durchprobieren von Gerätecodes: Neu verbinden hilft nicht, gezählt wird auch je Internetanschluss und insgesamt. */
  guess(c, now = Date.now()) {
    this.guesses = this.guesses.filter(g => now - g.t < 6e5); const mine = this.guesses.filter(g => g.c === c.id || (c.net && g.net === c.net)).length; if (mine >= 8 || this.guesses.length >= 500) return false; this.guesses.push({ t: now, c: c.id, net: c.net }); return true;
  }
  /** Profil auf ein weiteres Gerät holen. Die anderen Geräte erfahren davon, damit niemand unbemerkt mitbenutzt wird. */
  adopt(c, key) { const pid = Profiles.id(key); for (const o of this.tokens.values()) if (o !== c && o.pid === pid) o.send?.('note', 'Dein Profil wurde gerade auf einem weiteren Gerät geöffnet'); c.send?.('key', { key }); }

  /** Seite der Weltrangliste. Höchstens etwa sieben Antworten in der Sekunde je Spieler; wer schneller blättert, bekommt die zuletzt gewünschte Seite. */
  top(c, d) {
    c.ask = { mode: RANKED.includes(d.mode) ? d.mode : '1', page: d.page === 'me' ? 'me' : +d.page || 0 }; if (c.wait) return;
    c.wait = setTimeout(() => this.profiles.ready.then(() => { c.wait = 0; c.seen = Date.now(); c.send?.('top', this.profiles.board.page(c.ask.mode, c.ask.page, c.pid)); }), Math.max(0, c.seen + 140 - Date.now())); c.wait.unref?.();
  }

  /** Name, unter dem jemand spielt. Namen, die nach dem Betreiber klingen oder von der Moderation gesperrt sind, werden zu „Spieler“. */
  title(pid, v) { const n = cleanName(v); return n && !reserved(n) && !this.guard.named(pid, n) ? n : 'Spieler'; }
  /** Falsch geratene Codes für Lobbys, Turniere und Teams: Nach 20 in zehn Minuten ist Schluss, je Anschluss nach 80. */
  lost(c) { const ok = this.social.allow(c, 'code'); if (!ok) this.guard.note(c.pid, 'guess'); return ok; }

  size(r) { return sizeOf(r.mode); }
  count(r, t) { return r.members.filter(p => p.team === t).length; }
  /** Bots nur auf freien Plätzen: Kommt ein Mensch dazu, macht einer Platz. r.bots: alle freien Plätze gehören Bots. */
  fit(r) { for (const t of [0, 1]) { const free = Math.max(0, this.size(r) / 2 - this.count(r, t)); r.fill[t] = r.bots ? free : Math.min(r.fill[t], free); } }
  cast(r, k, d) { for (const p of r.members) p.send?.(k, d); }
  note(r, text, except) { for (const p of r.members) if (p !== except) p.send?.('note', text); }

  /** Warum gerade niemand in diese private Lobby kommt, sonst ''. */
  shut(r) { return live(r) ? 'Dort läuft gerade ein Match' : r.seek ? 'Dieses Team sucht gerade ein Ranglistenspiel' : r.members.length >= this.size(r) ? 'Lobby ist voll' : ''; }

  create(mode, quick, want = '') {
    if (this.full) return null;
    let id = want; while (!id || this.rooms.has(id)) id = code();
    const r = { code: id, ranked: 0, cup: null, car: null, pace: 1, played: 0, seek: null, mode, quick, door: 1, bots: 0, fill: [0, 0], log: [], final: '', level: 1, venue: -1, members: [], match: null, startAt: 0 };
    this.rooms.set(id, r);
    return r;
  }

  join(c, d) {
    this.leave(c);
    if (this.closing) return c.send('err', 'Der Server startet gleich neu. Bitte in einer Minute erneut versuchen.');
    let r;
    const mode = cleanMode(d.mode), stop = this.guard.stop(c.pid, d.kind === 'quick' ? 'play' : 'all'); if (stop) return c.send('err', stop);
    if (d.kind === 'quick') { if (RANKED.includes(mode)) return c.send('err', 'Es gibt eine neue Version. Bitte lade die Seite neu.'); r = [...this.rooms.values()].find(x => x.mode === mode && this.open(x)) || this.create(mode, true); }      // nur Freistoß-Duell und Straße; die Rangliste sucht über server/queue.js
    else if (d.kind === 'create') r = this.create(mode, false);
    else {
      if (!this.social.allow(c, 'code', Date.now(), true)) return c.send('err', 'Zu viele falsche Codes. Bitte in ein paar Minuten erneut versuchen.'); r = this.rooms.get(String(d.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''));
      if (!r && this.cups.find(d.code)) return this.cups.handle(c, { a: 'see', code: d.code });      // Turnier- und Team-Codes gelten überall, wo ein Code gefragt ist
      if (!r || r.quick || this.social.friends.of(this.host(r).pid).b.has(c.pid)) { this.lost(c); return c.send('err', 'Keine Lobby mit diesem Code gefunden'); }      // in die Gegnersuche kommt man nicht gezielt, sonst könnten sich Freunde Rangpunkte zuspielen
      if (r.match?.ph === 'end') this.finish(r); const t = this.shut(r); if (t) return c.send('err', t);
    }
    if (!r) return c.send('err', 'Der Server ist gerade voll. Bitte später erneut versuchen.');
    this.dress(c, d); this.shop.keep(c); c.home = ''; this.seat(r, c); this.push(r);
  }
  /** Name und Ausrüstung übernehmen. Kennt der Browser nur eine ältere Fassung (eq) als das Profil, wurde inzwischen auf einem anderen Gerät umgezogen: Dann gilt das Profil. Ohne Angabe (Seite von vor dem Shop noch offen) gilt der Browser wie früher. */
  dress(c, d) { const f = this.profiles.faces.get(c.pid), g = Number.isFinite(d.eq) && f?.eq > Math.max(d.eq, c.worn?.[0] === c.pid ? c.worn[1] : 0) ? f : d; Object.assign(c, { name: this.title(c.pid, d.name), pad: d.pad ? 1 : 0, kit: cleanKit(g.kit), nr: cleanNumber(g.nr), look: cleanLook(g.look) }); }
  seat(r, c) { Object.assign(c, { ready: r.quick ? 1 : 0, team: this.count(r, 0) <= this.count(r, 1) ? 0 : 1, room: r, j: -1, again: 0, stay: 0, swap: 0 }); r.members.push(c); this.fit(r); }
  /** Ein Duo kehrt nach dem Ranglistenspiel in seine private Lobby zurück. Sie hat denselben Code wie vorher. */
  home(list) {
    const want = list[0].home; let r = this.rooms.get(want); if (r && (r.quick || r.match || r.seek || r.members.length + list.length > 4)) r = null; r ??= this.create('2', false, want); if (!r) { for (const c of list) c.send?.('err', 'Der Server ist gerade voll. Bitte später erneut versuchen.'); return null; }
    for (const c of list) { this.seat(r, c); if (!c.send) c.gone = Date.now(); } for (const c of list) c.ready = 1; const at = p => (p.home === r.code ? p.lead : 9); r.members.sort((a, b) => at(a) - at(b)); this.push(r); return r;      // Gastgeber bleibt, wer die Lobby eröffnet hat
  }

  /** Wartet hier niemand mehr auf ein altes Ergebnis? Nur dann kommen Fremde dazu. */
  open(r, n = 1) { return r.quick && !r.ranked && !r.cup && !r.car && !r.match && r.members.length + n <= this.size(r) && r.members.every(p => p.send && p.ready); }
  /** Zwei Gruppen, die beide Gegner suchen (z. B. nach einer Revanche, zu der niemand kam), in einem Raum zusammenführen. */
  gather(r) {
    if (!r.members.length || r.members.length === this.size(r) || !this.open(r, 0)) return r; const o = [...this.rooms.values()].find(x => x !== r && x.mode === r.mode && this.open(x, r.members.length)); if (!o) return r;
    this.rooms.delete(r.code); for (const p of r.members) { Object.assign(p, { room: o, team: this.count(o, 0) <= this.count(o, 1) ? 0 : 1, again: 0, stay: 0, swap: 0 }); o.members.push(p); } return o;
  }

  leave(c) {
    this.queue.drop(c); const r = c.room;
    if (!r) return; if (r.cup && !r.played) return this.cups.undo(r, c); if (r.ranked && !r.played) return this.queue.dissolve(r, c); const team = c.team, live = r.match && r.match.ph !== 'end';
    if (r.match && r.match.ph !== 'end') { this.settle(r, r.log.filter(e => e.c === c), true); if (r.ranked && !r.why && r.log.filter(e => e.c !== c && !e.left).length) this.queue.strike(c, Date.now()); }      // wer Ranglistenspiele wiederholt verlässt, muss vor der nächsten Suche warten
    r.members = r.members.filter(p => p !== c);
    if (r.match && c.j >= 0 && r.match.ph !== 'end') { setBot(r.match, c.j, true); this.note(r, `${c.name} hat das Match verlassen – Bot übernimmt`); }
    c.room = null; c.j = -1; c.ready = c.again = c.stay = c.swap = 0; c.gone = 0;
    if (r.cup && live && !r.members.some(p => p.team === team)) return this.cups.forfeit(r, team);      // im Turnier endet das Match, sobald eine Seite ganz weg ist
    if (!r.members.length) this.rooms.delete(r.code); else { if (!r.match) this.fit(r); this.push(this.gather(r)); }
  }
  /** Der Gastgeber räumt den Platz eines Spielers, dessen Verbindung weg ist, damit die anderen nicht warten müssen. */
  kick(c, d) { const r = c.room, p = r?.members.find(q => q.id === d.id); if (r && !r.match && p && !p.send && this.host(r) === c) this.forget(p); }

  set(c, d) {
    const r = c.room;
    if ('pad' in d) c.pad = d.pad ? 1 : 0;
    if ('kit' in d) c.kit = cleanKit(d.kit);
    if ('nr' in d) c.nr = cleanNumber(d.nr);
    if ('look' in d) c.look = cleanLook(d.look);
    if ('look' in d || 'kit' in d || 'nr' in d) this.shop.keep(c);
    if (!r) return;
    if (!r.match && !r.quick && !r.seek) {      // in der Gegnersuche legt der Server alles fest
      if ('name' in d) c.name = this.title(c.pid, d.name);
      if ('ready' in d) { c.ready = d.ready ? 1 : 0; c.stay = 0; if (!c.ready) c.again = 0; }
      if ('team' in d) { const t = d.team ? 1 : 0; if (t !== c.team) { if (this.count(r, t) < this.size(r) / 2) { c.team = t; r.members.forEach(p => { p.swap = 0; }); } else this.trade(r, c); } }
      if (this.host(r) === c) {
        if ('mode' in d) { const mode = cleanMode(d.mode); if (mode !== r.mode && r.members.length <= sizeOf(mode)) { r.mode = mode; r.quick = false; this.rebalance(r); r.members.forEach(p => { p.ready = p.again = p.swap = 0; }); } }
        if ('bots' in d) { r.bots = d.bots ? 1 : 0; if (!r.bots) r.fill = [0, 0]; }
        if (Array.isArray(d.bot)) { const t = d.bot[0] ? 1 : 0; this.fit(r); r.bots = 0; r.fill[t] = Math.max(0, r.fill[t] + (d.bot[1] > 0 ? 1 : -1)); }
        if ('door' in d) r.door = d.door ? 1 : 0;      // dürfen Freunde ohne Einladung dazukommen?
        if ('venue' in d) r.venue = cleanVenue(d.venue);
        if ('level' in d) r.level = [0, 1, 2].includes(d.level) ? d.level : 1;
      }
      this.fit(r);
    }
    this.push(r);
  }

  /** Beide Teams voll: Wechseln geht nur als Tausch, sobald jemand von drüben auch möchte. */
  trade(r, c) {
    if (c.swap) { c.swap = 0; return; } const o = r.members.find(p => p.team !== c.team && p.swap);
    if (o) { [o.team, c.team] = [c.team, o.team]; r.members.forEach(p => { p.swap = 0; }); return; }
    c.swap = 1; c.send('note', 'Das andere Team ist voll. Getauscht wird, sobald dort jemand auch wechseln möchte.'); for (const p of r.members) if (p.team !== c.team) p.send?.('note', `${c.name} möchte mit dir das Team tauschen`);
  }

  rebalance(r) { for (const t of [0, 1]) while (this.count(r, t) > this.size(r) / 2) r.members.filter(p => p.team === t).pop().team = 1 - t; }

  back(c, d) {
    const r = c.room;
    if (!r) return; if (r.cup || r.car) { if (r.match?.ph === 'end' && !d.ready) this.leave(c); return; }      // im Turnier gibt es keine Revanche
    if (r.match && r.match.ph === 'end') this.finish(r); if (r.ranked && !r.match && r.played && !d.ready) { this.leave(c); if (c.home) this.home([c]); return; }      // Duo zurück ins Team, Einzelne suchen neu
    if (!r.match) { c.ready = c.again = d.ready ? 1 : 0; c.stay = 0; }
    this.push(this.gather(r));
  }

  /** Beendetes Match abräumen, die Lobby gilt wieder. stay: sieht noch das Ergebnis an. */
  finish(r) {
    r.match = null; r.final = ''; r.members.forEach(p => { p.j = -1; p.ready = p.again = 0; p.stay = 1; }); if (r.quick) for (const p of [...r.members]) if (!p.send) this.forget(p); for (const p of r.members) if (!p.send) p.gone = Date.now(); this.fit(r);
  }

  /** Aussehen eines Spielers, ohne alles, was noch nicht freigespielt ist */
  style(c) { return this.profiles.fit(c.pid, c.look); }
  /** Teilnehmerliste mit dem Stand der Profile beim Anpfiff. Sie ist die Grundlage der Buchung. */
  enlist(r) { r.log = r.members.map((c, j) => ({ c, j, pid: c.pid, name: c.name, look: this.style(c), team: c.team, rate: c.rate, foes: c.foes, net: c.net, left: 0, done: 0 })); this.rate(r); }
  /** Zählt dieses Match für die Rangliste? Nur Matches aus der Gegnersuche mit lauter verschiedenen Menschen. Festgelegt beim Anpfiff, zusammen mit den Punkten aller Spieler. */
  rate(r) {
    const l = r.log, now = this.clock(), met = (a, b) => Math.max(metToday(a.foes, short(b.pid), now), metToday(b.foes, short(a.pid), now)), pairs = l.flatMap(a => l.filter(b => b.team > a.team).map(b => [a, b]));
    r.weight = pairs.length ? Math.min(...pairs.map(([a, b]) => rankWeight(met(a, b)))) : 1; r.xk = pairs.length ? Math.min(...pairs.map(([a, b]) => xpWeight(Math.max(met(a, b), a.net && a.net === b.net ? Math.max(metToday(a.foes, HOME, now), metToday(b.foes, HOME, now)) : 0)))) : 1;      // am selben Anschluss zählen alle Profile zusammen, sonst bringt jedes neue Zweitprofil wieder volle XP
    if (r.car) r.xk = r.pace; r.why = r.car ? 'car' : r.cup ? 'cup' : r.mode === 'duel' || kindOf(r.mode) === 'street' ? kindOf(r.mode) : l.length < this.size(r) ? 'bots' : !r.ranked ? 'lobby' : l.some(e => !e.rate) ? 'fault' : l.some((a, i) => l.some((b, k) => k > i && (a.pid === b.pid || (a.net && a.net === b.net && a.team !== b.team)))) ? 'net' : !r.weight ? 'often' : '';
  }

  /** Punkte eines Teilnehmers bei Sieg oder Niederlage, mit den Werten vom Anpfiff. Gilt für die Anzeige im Countdown und für die Buchung. */
  worth(r, e, win, alone = false) {
    const foes = r.log.filter(o => o.team !== e.team), all = l => l.map(o => o.rate[r.mode].p), own = e.rate[r.mode], fresh = own.n >= PLACE && foes.every(o => o.rate[r.mode].n < PLACE) ? 1 : 0;
    return { fresh, foe: avg(all(foes)), d: ratingChange({ own: all(r.log.filter(o => o.team === e.team)), foe: all(foes), n: own.n, win, weight: r.weight, fresh: !!fresh, alone }) };
  }

  /** Ergebnisse ins Profil eintragen: nach dem Abpfiff für alle gemeinsam oder für jemanden, der das laufende Match verlässt (Niederlage). Jeder Eintrag wird genau einmal gewertet. */
  settle(r, list, left = false) {
    const m = r.match, now = this.clock(), book = [], news = list.filter(e => !e.done), sec = Math.max(0, Math.round(m.time));
    for (const e of list) {
      if (e.done) continue; e.done = 1; const foes = r.log.filter(o => o.team !== e.team), mates = r.log.filter(o => o.team === e.team), ff = foes.length > 0 && foes.every(o => o.left); e.left = left && !ff ? 1 : 0;
      if (r.log.some(o => o !== e && o.pid === e.pid)) continue;                             // dasselbe Profil spielt gegen oder mit sich selbst
      if (left && !foes.length && !r.car) continue;                                                    // Übungsmatch gegen Bots abgebrochen
      if (!foes.length && !r.car && !r.cup && (m.p[e.j]?.fp?.on || 0) < TOOK_PART) { e.c.send?.('note', 'Dieses Match zählt nicht: Du hast nicht mitgespielt.'); continue; }      // sonst brächte ein Spiel gegen Bots auch XP und Münzen, wenn niemand am Gerät sitzt
      if (!e.left) { if (this.twice(r, e)) { e.c.send?.('note', 'Dieses Match zählt nicht: Mit deinem Profil wurde gleichzeitig in einem anderen Fenster gespielt.'); continue; } if (this.ends.size > 5000) this.ends.clear(); this.ends.set(e.pid, now); }
      const sc = [m.sc[e.team], m.sc[1 - e.team]], w = ff || (!left && sc[0] > sc[1]) ? 1 : 0; let rk = null, why = r.why, fresh = 0;      // haben alle Gegner aufgegeben, ist es ein Sieg, egal wie es steht
      if (!why) {
        const q = this.worth(r, e, w, !e.left && mates.some(o => o.left)); fresh = q.fresh; if (fresh && w && metToday(e.foes, 'neu', now) >= FRESH_PER_DAY) why = 'fresh'; else rk = { foe: q.foe, d: q.d };
      }
      const res = { t: now, id: r.id, mode: kindOf(r.mode), bots: foes.length ? 0 : 1, sc, w, left: e.left, ff: ff ? 1 : 0, sec, ot: m.ot ? 1 : 0, xk: r.xk, fresh, rk, why, foes: [...foes.map(o => short(o.pid)), ...(foes.some(o => e.net && o.net === e.net) ? [HOME] : [])], ...this.minutes(r, e, w, ff), fk: m.goals.filter(g => g[1] === e.j && !g[4] && g[5] === 2 && g[3] >= (e.from || 0)).length, ...(r.cup ? { cup: 1 } : {}), ...(r.car ? { car: { mode: r.car.mode, n: r.car.n, day: r.car.day, foe: r.car.foe } } : {}), st: Object.fromEntries(Object.entries(m.tally[e.j]).map(([k, v]) => [k, v - (e.base?.[k] || 0)])), vs: r.roster.filter(q => q.team !== e.team).map(q => q.name) };
      book.push({ pid: e.pid, name: e.name, look: e.look, res });
    }
    this.guard.review(r, news); this.recall(r, Date.now()); if (!book.length) return; const who = r.log.filter(e => book.some(b => b.pid === e.pid));
    this.profiles.book(left ? `${r.id}-${who[0].j}` : r.id, book).then(done => done.forEach((p, i) => { const e = who.find(q => q.pid === book[i].pid); if (!p.view) return; if (e.c.pid === e.pid) this.take(e.c, p); const { gain, last, ...view } = p.view; for (const o of this.shop.mates(e.pid)) if (o !== e.c) this.take(o, { ...p, view }); })).catch(e => this.log('Buchung', e));      // andere Fenster desselben Profils: sonst rechnen sie mit altem Rang und alten Tagesgrenzen weiter
  }

  /** Spielbericht und Note für das Profil. Wer vorzeitig geht, bekommt keinen: Seine Zahlen wären nur ein Ausschnitt. */
  minutes(r, e, w, ff) {
    if (e.left) return {}; const m = r.match, rep = makeReport({ id: r.id, t: this.clock(), mode: kindOf(r.mode), kind: r.ranked ? 'rank' : r.cup ? 'cup' : r.car ? 'car' : !r.log.some(o => o.team !== e.team) ? 'bots' : r.quick ? 'quick' : 'lobby', roster: r.roster, kits: r.kits, sc: m.sc, win: w ? e.team : 1 - e.team, ot: m.ot, ff, end: summary(m), res: m.duel?.res, me: e.j, club: r.car?.foe }), [rt, mvp] = verdict(rep, e.j); return { rep, rt, mvp };
  }

  /** Wer dabei war, bleibt nach dem Match kurz bekannt, damit eine Meldung vom Ergebnis aus den Richtigen trifft. */
  recall(r, now) { for (const e of r.log) if (e.c.pid === e.pid) e.c.played = { id: r.id, t: now, mode: kindOf(r.mode), kind: r.ranked ? 'rank' : r.cup ? 'cup' : r.car ? 'car' : r.quick ? 'quick' : 'lobby', sc: [...r.match.sc], list: r.log.filter(o => o.pid !== e.pid).map(o => ({ peer: o.c.id, pid: o.pid, same: o.team === e.team ? 1 : 0 })) }; }

  canStart(r) {
    return !this.closing && !r.match && !r.seek && (!r.ranked || r.members.length === this.size(r)) && r.members.length > 0 && r.members.length + r.fill[0] + r.fill[1] === this.size(r) && r.members.every(p => p.send && (p.ready || (!r.quick && p === this.host(r)))) &&
      this.count(r, 0) <= this.size(r) / 2 && this.count(r, 1) <= this.size(r) / 2;
  }

  push(r) {
    if (r.car) return;                                       // Ligaspiele haben keine Lobby
    const auto = (r.quick && (r.members.length === this.size(r) || (r.cup && !r.played)) || r.members.every(p => p.again)) && this.canStart(r);      // Schnellsuche voll oder alle wollen eine Revanche
    if (auto && r.ranked && !r.startAt) this.enlist(r);      // schon im Countdown soll zu sehen sein, falls es keine Punkte gibt
    r.startAt = auto ? r.startAt || Date.now() + (r.ranked || r.cup ? this.versusMs : r.members.length > 1 ? this.countdownMs : 0) : 0;
    const stake = r.ranked && r.startAt && !r.why ? r.log.map(e => [1, 0].map(w => this.worth(r, e, w).d)) : null;
    this.cast(r, 'lobby', { code: r.code, mode: r.mode, quick: r.quick ? 1 : 0, ranked: r.ranked, cup: r.cup ? { code: r.cup.t.code, name: r.cup.t.name, r: r.cup.r, of: r.cup.t.rounds.length } : null, why: r.ranked && r.startAt ? r.why : '', seek: r.seek ? 1 : 0, door: r.door, bots: r.bots, fill: r.fill, level: r.level, venue: r.venue, host: this.host(r)?.id, playing: r.match ? 1 : 0, size: this.size(r), ok: this.canStart(r) ? 1 : 0,
      soon: r.startAt ? Math.max(0, r.startAt - Date.now()) : 0, players: r.members.map((p, i) => ({ id: p.id, ...(r.quick ? {} : { tag: this.profiles.tag(p.pid) }), ...(stake ? { stake: stake[i] } : {}), name: p.name, team: p.team, ready: p.ready, pad: p.pad, kit: this.profiles.fitKit(p.pid, p.kit), nr: p.nr, look: this.style(p), lv: levelOf(p.xp).lv, title: p.title, rk: !RANKED.includes(r.mode) ? -1 : rankCode(p.rate?.[r.mode]), ...((r.ranked || r.cup) && p.rate ? { p: p.rate[r.mode].p, n: p.rate[r.mode].n, w: p.rate[r.mode].w, l: p.rate[r.mode].l, duo: p.home ? 1 : 0 } : {}), again: p.again, stay: p.stay, swap: p.swap, on: p.send ? 1 : 0 })) });
  }

  /** Warum gerade kein weiteres freies Match beginnt, sonst ''. Ohne Grenze könnte ein einziger Rechner mit ständig neuen Botspielen den ganzen Server auslasten. Verlassene Matches zählen mit; ist es voll, endet zuerst das am längsten verlassene. */
  crowded(net) {
    if (this.load > HEAVY) return 'Der Server ist gerade voll. Bitte später erneut versuchen.'; if (!net) return '';
    const l = [...this.rooms.values()].filter(r => live(r) && !r.ranked && !r.cup && r.log[0]?.net === net), gone = r => Math.max(...r.members.map(p => p.gone)); let n = l.length;
    for (const r of l.filter(r => r.members.every(p => !p.send)).sort((a, b) => gone(a) - gone(b))) { if (n < PER_NET) break; for (const p of [...r.members]) this.forget(p); n--; } return n < PER_NET ? '' : 'An deinem Internetanschluss laufen gerade sehr viele Spiele. Bitte warte, bis eines zu Ende ist.';
  }
  /** Hat dieses Profil gleichzeitig in einem anderen Fenster gespielt? Dann zählt das freie Match nicht, sonst brächten zehn offene Fenster zehnmal so viel XP. Rangliste, Turnier und Karriere zählen immer, sie haben eigene Sperren. */
  twice(r, e) {
    if (r.ranked || r.cup || r.car) return false; if ((this.ends.get(e.pid) || 0) > r.begun) return true;
    for (const o of this.rooms.values()) if (o !== r && live(o) && (o.ranked || o.cup || o.car) && o.log.some(q => q.pid === e.pid && !q.done && q.c.send)) return true; return false;
  }

  start(r) {
    r.startAt = 0; if (r.ranked && !this.queue.clear(r)) return; r.played = 1; r.begun = this.clock(); r.from = null; r.members.forEach(p => { p.again = p.stay = p.swap = p.away = 0; });
    const roster = r.members.map((p, j) => { p.j = j; return { peer: p.id, name: p.name, team: p.team, nr: p.nr, look: this.style(p), bot: 0 }; });
    let n = 0;
    for (const t of [0, 1]) for (let i = 0; roster.filter(x => x.team === t).length < this.size(r) / 2; i++, n++) roster.push({ peer: 'bot' + n, name: 'Bot ' + (n + 1), team: t, bot: 1, ...(r.cup?.stand[t][i] ? { stand: r.cup.stand[t][i] } : {}) });
    r.roster = dressRoster(roster, randomInt(PLAYERS.length));      // Aussehen legt der Server fest, damit alle dieselben Spieler sehen
    for (const x of roster) if (x.stand) { x.name = x.stand; x.stand = 1; }      // im Turnier trägt der Vertreter den Namen des fehlenden Partners
    r.ground = pickVenue(r.venue);
    r.kits = pickKits(...[0, 1].map(t => { if (r.car && t) return r.car.kit; const p = r.members.find(q => q.team === t); return p ? this.profiles.fitKit(p.pid, p.kit) : null; }));     // der erste Spieler eines Teams bestimmt das Trikot
    r.match = createMatch({ roster, time: this.matchTime * (street(r) ? SHARE : r.pace), mode: matchMode(r), level: r.level });
    r.id = r.cup ? this.cups.matchId(r) : randomBytes(8).toString('hex'); this.enlist(r); this.social.met(r);
    r.acc = 0; r.since = 0; r.shown = -1; this.log(`Match ${r.code} startet (${r.mode}, ${r.members.length} Spieler), laufend: ${this.active}`);
    for (const p of r.members) this.sendStart(r, p);
    this.push(r);
  }

  /** Torszenen verschicken, jede genau einmal. Sie gehen an alle im Raum, immer vollständig, denn sie lassen sich nicht nachberechnen. */
  reel(r, list, to) { for (const c of list) { const s = `{"k":"clip","d":${JSON.stringify(c)}}`; for (const p of to) p.send?.raw(s, true); } }

  sendStart(r, p) { p.send?.('start', { roster: r.roster, kits: r.kits, venue: r.ground, me: p.j, mode: matchMode(r), rated: r.why ? 0 : 1, ...(r.car ? { car: r.car } : {}) }); if (r.match?.film.done.length && p.send) this.reel(r, r.match.film.done.filter(c => c.n <= r.shown), [p]); }

  /** Vom Server-Takt aufgerufen. Ein Fehler in einem Raum darf nie andere Räume treffen. */
  tick(dt, now = Date.now()) {
    try { this.queue.tick(now); } catch (e) { this.log('Fehler in der Gegnersuche', e); } this.cups.tick(now);
    this.training.tick(); try { this.seasons.tick(); } catch (e) { this.log('Fehler in der Saison', e); }
    try { this.social.tick(now); } catch (e) { this.log('Fehler bei den Freunden', e); }
    try { this.chat.tick(now); } catch (e) { this.log('Fehler im Chat', e); }
    try { this.guard.tick(now); } catch (e) { this.log('Fehler beim Fair Play', e); }
    if (!this.rooms.size) return;
    for (const r of [...this.rooms.values()]) {
      try { this.tickRoom(r, dt, now); } catch (e) {
        this.log('Fehler in Raum', r.code, e); if (r.cup) { this.cups.broken(r); continue; }
        r.match = null; r.log = []; r.members.forEach(p => { p.j = -1; p.ready = 0; });
        this.cast(r, 'abort', 'Das Match wurde wegen eines Serverfehlers beendet.'); this.push(r);
      }
    }
  }

  /** Turniermatch mit Abwesenden: Ein Partner darf bis zum Abpfiff zurückkommen, solange sein Team noch besetzt ist. Verloren hat eine Seite erst, wenn sie ganz weg ist und drüben jemand wartet. */
  absent(r, now) {
    const away = p => !p.send && this.over(p, now), lost = r.members.filter(away); if (!lost.length) return false; if (lost.length === r.members.length) { this.cups.deserted(r); return true; }
    const team = [0, 1].find(t => r.members.filter(p => p.team === t).every(away) && r.members.some(p => p.team !== t && p.send)); if (team === undefined) return false; for (const p of lost) if (p.team === team) this.forget(p); return !this.rooms.has(r.code);
  }

  /** Zu lange weg: am Stück oder in einem gewerteten Match insgesamt. Sonst könnte jemand die Leitung immer wieder kurz trennen und den Bot für sich spielen lassen. */
  over(p, now) { const gone = now - p.gone; return gone > this.graceMs || p.away + gone > this.graceMs * 2; }

  tickRoom(r, dt, now) {
    if (r.cup && r.match && r.match.ph !== 'end') { if (this.absent(r, now)) return; }
    else for (const p of [...r.members]) if (!p.send && live(r) && r.ranked && now - p.gone <= this.graceMs && this.over(p, now)) { this.guard.note(p.pid, 'away', { sec: Math.round((p.away + now - p.gone) / 1000) }); this.forget(p); } else if (!p.send && now - p.gone > (r.match ? this.graceMs : (r.ranked || r.cup) && !r.played ? this.versusGraceMs : r.quick ? 0 : this.lobbyGraceMs)) this.forget(p);
    if (!this.rooms.has(r.code)) return;
    if (r.startAt && now >= r.startAt) { const t = r.ranked || r.cup ? '' : this.crowded(r.members[0]?.net); if (t) { r.startAt = 0; for (const p of r.members) { p.ready = p.again = 0; p.send?.('err', t); } this.push(r); } else if (this.canStart(r)) this.start(r); else r.startAt = 0; }
    const m = r.match;
    if (!m || r.over === m) return;
    r.acc += Math.min(dt, 0.25);
    let n = 0;
    while (r.acc >= TICK && n++ < 15) { stepMatch(m); r.acc -= TICK; }
    if (n >= 15) r.acc = 0;
    const fresh = m.film.done.filter(c => c.n > r.shown); if (fresh.length) { r.shown = fresh[fresh.length - 1].n; this.reel(r, fresh, r.members); }
    r.since += dt;
    if (r.since < SNAP && m.ph !== 'end') return;
    r.since = r.since > 2 * SNAP ? 0 : r.since - SNAP;
    const snap = snapshot(m), shared = JSON.stringify(snap), last = m.ph === 'end';
    for (const p of r.members) if (p.send) {                 // ausgelassene Spielstände dürfen keine Ereignisse (Tor, Karte) verschlucken
      const body = p.missed ? JSON.stringify({ ...snap, ev: [...p.missed, ...snap.ev] }) : shared;
      const ok = p.send.raw(`{"k":"st","d":${body},"me":${p.j >= 0 ? JSON.stringify(selfState(m, p.j)) : 0}}`, last);
      p.missed = ok ? null : [...(p.missed || []), ...snap.ev].slice(-30);
    }
    if (last) { this.log(`Match ${r.code} beendet ${m.sc.join(':')}`); r.final = `{"k":"st","d":${shared},"me":0}`; if (r.cup) this.settle(r, r.log.filter(e => !e.c.send && e.c.room === r && now - e.c.gone > this.graceMs), true); this.settle(r, r.log); if (r.cup) this.cups.result(r); }
    if (m.ph === 'end') r.over = m;                          // Endstand wurde verschickt, danach keine Last mehr
  }
}
