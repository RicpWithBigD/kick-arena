// Räume, Lobbys, Matchstart, Rematch und Wiedereinstieg.
import { randomBytes, randomInt } from 'node:crypto';
import { createMatch, stepMatch, snapshot, selfState, queueInput, setBot } from '../shared/match.js';
import { TICK } from '../shared/core.js';
import { cleanVenue, pickVenue } from '../shared/venues.js';
import { pickKits, cleanKit, cleanNumber } from '../shared/kits.js';
import { cleanLook, dressRoster, PLAYERS } from '../shared/roster.js';
import { levelOf } from '../shared/stats.js';
import { Profiles } from './profiles.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MODES = ['1', '2', 'duel'];
const MAX_ROOMS = 500, SNAP = 1 / 30;
const code = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(32)]).join('');
const cleanName = n => String(n ?? '').replace(/[\u0000-\u001f\u007f<>&"]/g, '').trim().slice(0, 12) || 'Spieler';
const cleanMode = v => MODES.includes(String(v)) ? String(v) : '1';

export class Rooms {
  constructor({ graceMs = 45000, lobbyGraceMs = 180000, countdownMs = 3000, matchTime = 300, log = console.error, profiles = new Profiles({ log }) } = {}) {
    Object.assign(this, { closing: false, graceMs, lobbyGraceMs, countdownMs, matchTime, log, profiles, rooms: new Map(), tokens: new Map(), nextId: 1 });
  }

  /** Laufende Matches */
  get active() { let n = 0; for (const r of this.rooms.values()) if (r.match && r.match.ph !== 'end') n++; return n; }
  /** Gastgeber ist der erste verbundene Spieler. */
  host(r) { return r.members.find(p => p.send) || r.members[0]; }

  /** Neue Verbindung oder Rückkehr mit bekanntem Token. key: Schlüssel des Profils aus dem Browser; fehlt er, bekommt der Browser einen neuen. */
  attach(send, token, key) {
    const old = typeof token === 'string' ? this.tokens.get(token) : null;
    if (old && old.room) {
      old.send?.close?.(4001, 'An anderer Stelle geöffnet');  // Leitung brach unbemerkt weg: die neue Verbindung zählt
      old.send = send; old.gone = 0; old.missed = null;
      send('hi', { id: old.id, token: old.token, resumed: 1 });
      const r = old.room;
      if (r.match && r.match.ph === 'end') { if (r.final) send.raw(r.final, true); this.finish(r); }      // Abpfiff verpasst: Endstand nachreichen
      else if (r.match && old.j >= 0) { setBot(r.match, old.j, false); this.sendStart(r, old); this.note(r, `${old.name} ist zurück`, old); }
      this.tell(old); this.push(r);
      return old;
    }
    const c = { id: 'p' + this.nextId++, token: randomBytes(16).toString('hex'), send, name: 'Spieler', team: 0, ready: 0, pad: 0, kit: 0, nr: 0, look: null, room: null, j: -1, gone: 0, again: 0, stay: 0, swap: 0, xp: 0, tries: 0 };
    this.tokens.set(c.token, c); const own = Profiles.id(key) ? key : Profiles.newKey(); c.key = own; c.pid = Profiles.id(own);
    send('hi', { id: c.id, token: c.token, resumed: 0, key: own }); this.tell(c);
    return c;
  }

  /** Dem Browser sein Profil schicken. */
  tell(c) { this.profiles.load(c.pid).then(p => { c.xp = p.xp; c.send?.('me', p); if (c.room && !c.room.match) this.push(c.room); }, () => {}); }

  /** Verbindung verloren: im laufenden Match übernimmt vorübergehend ein Bot. */
  detach(c) {
    c.send = null;
    const r = c.room;
    if (r && r.match && r.match.ph !== 'end' && c.j >= 0) {
      c.gone = Date.now(); setBot(r.match, c.j, true);
      this.note(r, `${c.name}: Verbindung verloren – Bot übernimmt`); this.push(r);
    } else if (r && !r.quick) { c.gone = Date.now(); c.ready = 0; this.push(r); }      // private Lobby: Platz bleibt frei, z. B. wenn jemand am Handy kurz den Code verschickt
    else this.forget(c);
  }

  forget(c) { this.leave(c); this.tokens.delete(c.token); }

  handle(c, k, d) {
    d = d && typeof d === 'object' ? d : {};
    if (k === 'in') { if (c.room?.match && c.j >= 0) queueInput(c.room.match, c.j, d.list); }
    else if (k === 'join') this.join(c, d);
    else if (k === 'leave') { this.leave(c); }
    else if (k === 'start') { if (c.room && this.host(c.room) === c && this.canStart(c.room)) this.start(c.room); else c.send('err', 'Start nicht möglich'); }
    else if (k === 'back') this.back(c, d);
    else if (k === 'set') this.set(c, d);
    else if (k === 'kick') this.kick(c, d);
    else if (k === 'link') { const l = this.profiles.link(c.key); if (l) c.send('link', l); else c.send('err', 'Gerade nicht möglich. Bitte später erneut versuchen.'); }
    else if (k === 'claim') { const key = ++c.tries > 8 ? null : this.profiles.claim(d.code); if (key) c.send('key', { key }); else c.send('err', c.tries > 8 ? 'Zu viele Versuche. Bitte später erneut probieren.' : 'Dieser Code ist falsch oder abgelaufen'); }
    else if (k === 'wipe') this.profiles.remove(c.pid).then(() => this.tell(c), () => c.send?.('err', 'Löschen hat nicht geklappt'));
    else if (k === 'ping') c.send('pong', { t: +d.t || 0 });
  }

  size(r) { return r.mode === '2' ? 4 : 2; }
  count(r, t) { return r.members.filter(p => p.team === t).length; }
  /** Bots nur auf freien Plätzen: Kommt ein Mensch dazu, macht einer Platz. r.bots: alle freien Plätze gehören Bots. */
  fit(r) { for (const t of [0, 1]) { const free = Math.max(0, this.size(r) / 2 - this.count(r, t)); r.fill[t] = r.bots ? free : Math.min(r.fill[t], free); } }
  cast(r, k, d) { for (const p of r.members) p.send?.(k, d); }
  note(r, text, except) { for (const p of r.members) if (p !== except) p.send?.('note', text); }

  create(mode, quick) {
    if (this.closing || this.rooms.size >= MAX_ROOMS) return null;
    let id; do id = code(); while (this.rooms.has(id));
    const r = { code: id, mode, quick, bots: 0, fill: [0, 0], log: [], final: '', level: 1, venue: -1, members: [], match: null, startAt: 0 };
    this.rooms.set(id, r);
    return r;
  }

  join(c, d) {
    this.leave(c);
    if (this.closing) return c.send('err', 'Der Server startet gleich neu. Bitte in einer Minute erneut versuchen.');
    let r;
    const mode = cleanMode(d.mode);
    if (d.kind === 'quick') r = [...this.rooms.values()].find(x => x.quick && !x.match && x.mode === mode && x.members.length < this.size(x)) || this.create(mode, true);
    else if (d.kind === 'create') r = this.create(mode, false);
    else {
      r = this.rooms.get(String(d.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''));
      if (!r) return c.send('err', 'Keine Lobby mit diesem Code gefunden');
      if (r.match?.ph === 'end') this.finish(r);
      if (r.match) return c.send('err', 'Dort läuft gerade ein Match');
      if (r.members.length >= this.size(r)) return c.send('err', 'Lobby ist voll');
    }
    if (!r) return c.send('err', 'Der Server ist gerade voll. Bitte später erneut versuchen.');
    Object.assign(c, { name: cleanName(d.name), pad: d.pad ? 1 : 0, kit: cleanKit(d.kit), nr: cleanNumber(d.nr), look: cleanLook(d.look), ready: r.quick ? 1 : 0, team: this.count(r, 0) <= this.count(r, 1) ? 0 : 1, room: r, j: -1, again: 0, stay: 0, swap: 0 });
    r.members.push(c); this.fit(r);
    this.push(r);
  }

  leave(c) {
    const r = c.room;
    if (!r) return;
    if (r.match && r.match.ph !== 'end') this.settle(r, r.log.find(e => e.c === c), true);
    r.members = r.members.filter(p => p !== c);
    if (r.match && c.j >= 0 && r.match.ph !== 'end') { setBot(r.match, c.j, true); this.note(r, `${c.name} hat das Match verlassen – Bot übernimmt`); }
    c.room = null; c.j = -1; c.ready = c.again = c.stay = c.swap = 0; c.gone = 0;
    if (!r.members.length) this.rooms.delete(r.code); else { if (!r.match) this.fit(r); this.push(r); }
  }
  /** Der Gastgeber räumt den Platz eines Spielers, dessen Verbindung weg ist, damit die anderen nicht warten müssen. */
  kick(c, d) { const r = c.room, p = r?.members.find(q => q.id === d.id); if (r && !r.match && p && !p.send && this.host(r) === c) this.forget(p); }

  set(c, d) {
    const r = c.room;
    if ('pad' in d) c.pad = d.pad ? 1 : 0;
    if ('kit' in d) c.kit = cleanKit(d.kit);
    if ('nr' in d) c.nr = cleanNumber(d.nr);
    if ('look' in d) c.look = cleanLook(d.look);
    if (!r) return;
    if (!r.match) {
      if ('name' in d) c.name = cleanName(d.name);
      if ('ready' in d) { c.ready = d.ready ? 1 : 0; c.stay = 0; if (!c.ready) c.again = 0; }
      if ('team' in d) { const t = d.team ? 1 : 0; if (t !== c.team) { if (this.count(r, t) < this.size(r) / 2) { c.team = t; r.members.forEach(p => { p.swap = 0; }); } else this.trade(r, c); } }
      if (this.host(r) === c) {
        if ('mode' in d) { const mode = cleanMode(d.mode); if (mode !== r.mode && r.members.length <= (mode === '2' ? 4 : 2)) { r.mode = mode; r.quick = false; this.rebalance(r); r.members.forEach(p => { p.ready = p.again = p.swap = 0; }); } }
        if ('bots' in d) { r.bots = d.bots ? 1 : 0; if (!r.bots) r.fill = [0, 0]; }
        if (Array.isArray(d.bot)) { const t = d.bot[0] ? 1 : 0; this.fit(r); r.bots = 0; r.fill[t] = Math.max(0, r.fill[t] + (d.bot[1] > 0 ? 1 : -1)); }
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
    if (!r) return;
    if (r.match && r.match.ph === 'end') this.finish(r);
    if (!r.match) { c.ready = c.again = d.ready ? 1 : 0; c.stay = 0; }
    this.push(r);
  }

  /** Beendetes Match abräumen, die Lobby gilt wieder. stay: sieht noch das Ergebnis an. */
  finish(r) {
    r.match = null; r.final = ''; r.members.forEach(p => { p.j = -1; p.ready = p.again = 0; p.stay = 1; }); if (r.quick) for (const p of [...r.members]) if (!p.send) this.forget(p); for (const p of r.members) if (!p.send) p.gone = Date.now(); this.fit(r);
  }

  /** Ergebnis ins Profil eintragen: nach dem Abpfiff oder wenn jemand das laufende Match verlässt (zählt als Niederlage). */
  settle(r, e, left = false) {
    if (!e || e.done) return; e.done = 1; e.left = left ? 1 : 0; const m = r.match, foes = r.log.filter(o => o.team !== e.team);
    if (r.log.some(o => o !== e && o.pid === e.pid)) return;                                 // dasselbe Profil spielt gegen oder mit sich selbst
    if (left && foes.length && foes.every(o => o.left)) return;                              // die Gegner sind vorher gegangen: Aufhören ist keine Niederlage
    const sc = [m.sc[e.team], m.sc[1 - e.team]], res = { t: Date.now(), mode: r.mode, bots: foes.length ? 0 : 1, sc, w: !left && sc[0] > sc[1] ? 1 : 0, left: e.left, st: { ...m.tally[e.j] }, vs: r.roster.filter(q => q.team !== e.team).map(q => q.name) };
    this.profiles.record(e.pid, e.name, res).then(p => { if (e.c.pid === e.pid) { e.c.xp = p.xp; e.c.send?.('me', p); } }, () => {});
  }

  canStart(r) {
    return !this.closing && !r.match && r.members.length > 0 && r.members.length + r.fill[0] + r.fill[1] === this.size(r) && r.members.every(p => p.send && (p.ready || (!r.quick && p === this.host(r)))) &&
      this.count(r, 0) <= this.size(r) / 2 && this.count(r, 1) <= this.size(r) / 2;
  }

  push(r) {
    const auto = (r.quick && r.members.length === this.size(r) || r.members.every(p => p.again)) && this.canStart(r);      // Schnellsuche voll oder alle wollen eine Revanche
    r.startAt = auto ? r.startAt || Date.now() + (r.members.length > 1 ? this.countdownMs : 0) : 0;
    this.cast(r, 'lobby', { code: r.code, mode: r.mode, quick: r.quick ? 1 : 0, bots: r.bots, fill: r.fill, level: r.level, venue: r.venue, host: this.host(r)?.id, playing: r.match ? 1 : 0, size: this.size(r), ok: this.canStart(r) ? 1 : 0,
      soon: r.startAt ? Math.max(0, r.startAt - Date.now()) : 0, players: r.members.map(p => ({ id: p.id, name: p.name, team: p.team, ready: p.ready, pad: p.pad, kit: p.kit, nr: p.nr, look: p.look, lv: levelOf(p.xp).lv, again: p.again, stay: p.stay, swap: p.swap, on: p.send ? 1 : 0 })) });
  }

  start(r) {
    r.startAt = 0; r.members.forEach(p => { p.again = p.stay = p.swap = 0; });
    const roster = r.members.map((p, j) => { p.j = j; return { peer: p.id, name: p.name, team: p.team, nr: p.nr, look: p.look, bot: 0 }; });
    let n = 0;
    for (const t of [0, 1]) while (roster.filter(x => x.team === t).length < this.size(r) / 2) roster.push({ peer: 'bot' + n, name: 'Bot ' + ++n, team: t, bot: 1 });
    r.roster = dressRoster(roster, randomInt(PLAYERS.length));      // Aussehen legt der Server fest, damit alle dieselben Spieler sehen
    r.ground = pickVenue(r.venue);
    r.kits = pickKits(...[0, 1].map(t => r.members.find(p => p.team === t)?.kit ?? null));     // der erste Spieler eines Teams bestimmt das Trikot
    r.match = createMatch({ roster, time: this.matchTime, mode: r.mode === 'duel' ? 'duel' : 'match', level: r.level });
    r.log = r.members.map((c, j) => ({ c, j, pid: c.pid, name: c.name, team: c.team, left: 0, done: 0 }));
    r.acc = 0; r.since = 0; this.log(`Match ${r.code} startet (${r.mode}, ${r.members.length} Spieler), laufend: ${this.active}`);
    for (const p of r.members) this.sendStart(r, p);
    this.push(r);
  }

  sendStart(r, p) { p.send?.('start', { roster: r.roster, kits: r.kits, venue: r.ground, me: p.j, mode: r.mode === 'duel' ? 'duel' : 'match' }); }

  /** Vom Server-Takt aufgerufen. Ein Fehler in einem Raum darf nie andere Räume treffen. */
  tick(dt, now = Date.now()) {
    if (!this.rooms.size) return;
    for (const r of [...this.rooms.values()]) {
      try { this.tickRoom(r, dt, now); } catch (e) {
        this.log('Fehler in Raum', r.code, e);
        r.match = null; r.log = []; r.members.forEach(p => { p.j = -1; p.ready = 0; });
        this.cast(r, 'abort', 'Das Match wurde wegen eines Serverfehlers beendet.'); this.push(r);
      }
    }
  }

  tickRoom(r, dt, now) {
    for (const p of [...r.members]) if (!p.send && now - p.gone > (r.match ? this.graceMs : r.quick ? 0 : this.lobbyGraceMs)) this.forget(p);
    if (!this.rooms.has(r.code)) return;
    if (r.startAt && now >= r.startAt) { if (this.canStart(r)) this.start(r); else r.startAt = 0; }
    const m = r.match;
    if (!m || r.over === m) return;
    r.acc += Math.min(dt, 0.25);
    let n = 0;
    while (r.acc >= TICK && n++ < 15) { stepMatch(m); r.acc -= TICK; }
    if (n >= 15) r.acc = 0;
    r.since += dt;
    if (r.since < SNAP && m.ph !== 'end') return;
    r.since = r.since > 2 * SNAP ? 0 : r.since - SNAP;
    const snap = snapshot(m), shared = JSON.stringify(snap), last = m.ph === 'end';
    for (const p of r.members) if (p.send) {                 // ausgelassene Spielstände dürfen keine Ereignisse (Tor, Karte) verschlucken
      const body = p.missed ? JSON.stringify({ ...snap, ev: [...p.missed, ...snap.ev] }) : shared;
      const ok = p.send.raw(`{"k":"st","d":${body},"me":${p.j >= 0 ? JSON.stringify(selfState(m, p.j)) : 0}}`, last);
      p.missed = ok ? null : [...(p.missed || []), ...snap.ev].slice(-30);
    }
    if (last) { this.log(`Match ${r.code} beendet ${m.sc.join(':')}`); r.final = `{"k":"st","d":${shared},"me":0}`; for (const e of r.log) this.settle(r, e); }
    if (m.ph === 'end') r.over = m;                          // Endstand wurde verschickt, danach keine Last mehr
  }
}
