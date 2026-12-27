// Räume, Lobbys, Matchstart, Rematch und Wiedereinstieg.
import { randomBytes, randomInt } from 'node:crypto';
import { createMatch, stepMatch, snapshot, selfState, queueInput, setBot } from '../shared/match.js';
import { TICK } from '../shared/core.js';
import { cleanVenue, pickVenue } from '../shared/venues.js';
import { pickKits, cleanKit, cleanNumber } from '../shared/kits.js';
import { cleanLook, dressRoster, PLAYERS } from '../shared/roster.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MODES = ['1', '2', 'duel'];
const MAX_ROOMS = 500, SNAP = 1 / 30;
const code = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(32)]).join('');
const cleanName = n => String(n ?? '').replace(/[\u0000-\u001f\u007f<>&"]/g, '').trim().slice(0, 12) || 'Spieler';
const cleanMode = v => MODES.includes(String(v)) ? String(v) : '1';

export class Rooms {
  constructor({ graceMs = 45000, lobbyGraceMs = 180000, countdownMs = 3000, matchTime = 300, log = console.error } = {}) {
    Object.assign(this, { closing: false, graceMs, lobbyGraceMs, countdownMs, matchTime, log, rooms: new Map(), tokens: new Map(), nextId: 1 });
  }

  /** Laufende Matches */
  get active() { let n = 0; for (const r of this.rooms.values()) if (r.match && r.match.ph !== 'end') n++; return n; }
  /** Gastgeber ist der erste verbundene Spieler. */
  host(r) { return r.members.find(p => p.send) || r.members[0]; }

  /** Neue Verbindung oder Rückkehr mit bekanntem Token. */
  attach(send, token) {
    const old = typeof token === 'string' ? this.tokens.get(token) : null;
    if (old && old.room) {
      old.send?.close?.(4001, 'An anderer Stelle geöffnet');  // Leitung brach unbemerkt weg: die neue Verbindung zählt
      old.send = send; old.gone = 0; old.missed = null;
      send('hi', { id: old.id, token: old.token, resumed: 1 });
      const r = old.room;
      if (r.match && old.j >= 0) { setBot(r.match, old.j, false); this.sendStart(r, old); this.note(r, `${old.name} ist zurück`, old); }
      this.push(r);
      return old;
    }
    const c = { id: 'p' + this.nextId++, token: randomBytes(16).toString('hex'), send, name: 'Spieler', team: 0, ready: 0, pad: 0, kit: 0, nr: 0, look: null, room: null, j: -1, gone: 0 };
    this.tokens.set(c.token, c);
    send('hi', { id: c.id, token: c.token, resumed: 0 });
    return c;
  }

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
    else if (k === 'ping') c.send('pong', { t: +d.t || 0 });
  }

  size(r) { return r.mode === '2' ? 4 : 2; }
  count(r, t) { return r.members.filter(p => p.team === t).length; }
  cast(r, k, d) { for (const p of r.members) p.send?.(k, d); }
  note(r, text, except) { for (const p of r.members) if (p !== except) p.send?.('note', text); }

  create(mode, quick) {
    if (this.closing || this.rooms.size >= MAX_ROOMS) return null;
    let id; do id = code(); while (this.rooms.has(id));
    const r = { code: id, mode, quick, bots: 0, level: 1, venue: -1, members: [], match: null, startAt: 0 };
    this.rooms.set(id, r);
    return r;
  }

  join(c, d) {
    this.leave(c);
    let r;
    const mode = cleanMode(d.mode);
    if (d.kind === 'quick') r = [...this.rooms.values()].find(x => x.quick && !x.match && x.mode === mode && x.members.length < this.size(x)) || this.create(mode, true);
    else if (d.kind === 'create') r = this.create(mode, false);
    else {
      r = this.rooms.get(String(d.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''));
      if (!r) return c.send('err', 'Keine Lobby mit diesem Code gefunden');
      if (r.match) return c.send('err', 'Dort läuft gerade ein Match');
      if (r.members.length >= this.size(r)) return c.send('err', 'Lobby ist voll');
    }
    if (!r) return c.send('err', 'Der Server ist gerade voll. Bitte später erneut versuchen.');
    Object.assign(c, { name: cleanName(d.name), pad: d.pad ? 1 : 0, kit: cleanKit(d.kit), nr: cleanNumber(d.nr), look: cleanLook(d.look), ready: r.quick ? 1 : 0, team: this.count(r, 0) <= this.count(r, 1) ? 0 : 1, room: r, j: -1 });
    r.members.push(c);
    this.push(r);
  }

  leave(c) {
    const r = c.room;
    if (!r) return;
    r.members = r.members.filter(p => p !== c);
    if (r.match && c.j >= 0 && r.match.ph !== 'end') { setBot(r.match, c.j, true); this.note(r, `${c.name} hat das Match verlassen – Bot übernimmt`); }
    c.room = null; c.j = -1; c.ready = 0; c.gone = 0;
    if (!r.members.length) this.rooms.delete(r.code); else this.push(r);
  }

  set(c, d) {
    const r = c.room;
    if ('pad' in d) c.pad = d.pad ? 1 : 0;
    if ('kit' in d) c.kit = cleanKit(d.kit);
    if ('nr' in d) c.nr = cleanNumber(d.nr);
    if ('look' in d) c.look = cleanLook(d.look);
    if (!r) return;
    if (!r.match) {
      if ('ready' in d) c.ready = d.ready ? 1 : 0;
      if ('team' in d) { const t = d.team ? 1 : 0; if (t !== c.team) { if (this.count(r, t) < this.size(r) / 2) c.team = t; else c.send('err', 'Das andere Team ist voll'); } }
      if (this.host(r) === c) {
        if ('mode' in d) { const mode = cleanMode(d.mode); if (mode !== r.mode && r.members.length <= (mode === '2' ? 4 : 2)) { r.mode = mode; r.quick = false; this.rebalance(r); r.members.forEach(p => { p.ready = 0; }); } }
        if ('bots' in d) r.bots = d.bots ? 1 : 0;
        if ('venue' in d) r.venue = cleanVenue(d.venue);
        if ('level' in d) r.level = [0, 1, 2].includes(d.level) ? d.level : 1;
      }
    }
    this.push(r);
  }

  rebalance(r) { for (const t of [0, 1]) while (this.count(r, t) > this.size(r) / 2) r.members.filter(p => p.team === t).pop().team = 1 - t; }

  back(c, d) {
    const r = c.room;
    if (!r) return;
    if (r.match && r.match.ph === 'end') { r.match = null; r.members.forEach(p => { p.j = -1; p.ready = 0; }); if (r.quick) for (const p of [...r.members]) if (!p.send) this.forget(p); for (const p of r.members) if (!p.send) p.gone = Date.now(); }
    if (!r.match) c.ready = d.ready ? 1 : 0;
    this.push(r);
  }

  canStart(r) {
    return !this.closing && !r.match && r.members.length > 0 && (r.members.length === this.size(r) || r.bots) && r.members.every(p => p.ready && p.send) &&
      this.count(r, 0) <= this.size(r) / 2 && this.count(r, 1) <= this.size(r) / 2;
  }

  push(r) {
    const full = r.quick && r.members.length === this.size(r) && this.canStart(r);
    r.startAt = full ? r.startAt || Date.now() + this.countdownMs : 0;
    this.cast(r, 'lobby', { code: r.code, mode: r.mode, quick: r.quick ? 1 : 0, bots: r.bots, level: r.level, venue: r.venue, host: this.host(r)?.id, playing: r.match ? 1 : 0, size: this.size(r), ok: this.canStart(r) ? 1 : 0,
      soon: r.startAt ? Math.max(0, r.startAt - Date.now()) : 0, players: r.members.map(p => ({ id: p.id, name: p.name, team: p.team, ready: p.ready, pad: p.pad, kit: p.kit, on: p.send ? 1 : 0 })) });
  }

  start(r) {
    r.startAt = 0;
    const roster = r.members.map((p, j) => { p.j = j; return { peer: p.id, name: p.name, team: p.team, nr: p.nr, look: p.look, bot: 0 }; });
    let n = 0;
    for (const t of [0, 1]) while (roster.filter(x => x.team === t).length < this.size(r) / 2) roster.push({ peer: 'bot' + n, name: 'Bot ' + ++n, team: t, bot: 1 });
    r.roster = dressRoster(roster, randomInt(PLAYERS.length));      // Aussehen legt der Server fest, damit alle dieselben Spieler sehen
    r.ground = pickVenue(r.venue);
    r.kits = pickKits(...[0, 1].map(t => r.members.find(p => p.team === t)?.kit ?? null));     // der erste Spieler eines Teams bestimmt das Trikot
    r.match = createMatch({ roster, time: this.matchTime, mode: r.mode === 'duel' ? 'duel' : 'match', level: r.level });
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
        r.match = null; r.members.forEach(p => { p.j = -1; p.ready = 0; });
        this.cast(r, 'abort', 'Das Match wurde wegen eines Serverfehlers beendet.'); this.push(r);
      }
    }
  }

  tickRoom(r, dt, now) {
    for (const p of [...r.members]) if (!p.send && now - p.gone > (r.match && r.match.ph !== 'end' ? this.graceMs : r.quick ? 0 : this.lobbyGraceMs)) this.forget(p);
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
    if (last) this.log(`Match ${r.code} beendet ${m.sc.join(':')}`);
    if (m.ph === 'end') r.over = m;                          // Endstand wurde verschickt, danach keine Last mehr
  }
}
