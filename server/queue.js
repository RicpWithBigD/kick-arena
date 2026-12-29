// Warteschlange der Rangliste: Suchaufträge, gefundene Matches, Annahme, Abbruch, Verbindungsverlust, Sperren.
// Wer zu wem passt, rechnet server/matchmaker.js. Gespielt wird in einer ganz normalen Lobby (server/rooms.js), gewertet dort in rate() und settle().
// Alles läuft in einem Zug des Server-Takts, ohne Warten dazwischen: Ein Auftrag kann deshalb nie in zwei Matches landen.
import { plan, reach, unsure, RULES } from './matchmaker.js';
import { RANKED } from '../shared/progress.js';

const EVERY = 500, SOON = 100, TELL = 2000, HALF_HOUR = 18e5;
/** Sperre in Sekunden nach dem ersten, zweiten … nicht angenommenen Match in einer halben Stunde. */
const LOCK = [0, 30, 120, 300], CROWD = 4;      // CROWD: Für einen ganzen Internetanschluss zählt erst jedes vierte Mal, dort spielen vielleicht mehrere
const mean = l => l.reduce((a, b) => a + b, 0) / l.length;

export class Queue {
  constructor(rooms, { acceptMs = 12000, goneMs = 20000, rules } = {}) { Object.assign(this, { rooms, acceptMs, goneMs, rules: { ...RULES, ...rules }, tickets: new Set(), hits: new Set(), strikes: new Map(), nr: 0, due: 0, made: 0, last: [] }); }

  /** Suchende Menschen in einem Modus */
  waiting(mode) { let n = 0; for (const t of this.tickets) if (t.mode === mode && !t.hit) n += t.members.length; return n; }
  /** Für /health: Größe der Schlangen und Mittelwerte der letzten 200 Matches, ohne persönliche Daten */
  report() { return { suchend: RANKED.map(m => this.waiting(m)), matches: this.made, wartenS: Math.round(mean(this.last.flatMap(l => l.waits)) || 0), abstand: Math.round(mean(this.last.map(l => l.gap)) || 0) }; }

  // ---------- Suchen ----------
  /** c möchte suchen. d.duo: gemeinsam mit dem Mitspieler aus der privaten 2-gegen-2-Lobby. */
  enter(c, d, now = Date.now(), again = false) {
    const mode = RANKED.includes(String(d.mode)) ? String(d.mode) : '1', r = c.room, no = t => { c.send?.('err', t); this.off(c, ''); };
    if (this.rooms.closing) return no('Der Server startet gleich neu. Bitte in einer Minute erneut versuchen.');
    const s = this.rooms.social; if (!d.duo && s.size(c.pid) > 1) return s.search(c, mode);      // wer in einer Gruppe ist, sucht nur gemeinsam
    if (c.ticket) { if (c.ticket.hit || (c.ticket.mode === mode && !d.duo === !c.ticket.party)) return this.tell(c.ticket, now); this.cancel(c.ticket); }      // doppelter Druck: Es bleibt bei einem Auftrag
    if (r && ((r.match && r.match.ph !== 'end') || ((r.ranked || r.cup) && !r.played))) return no('Dein Match läuft noch');
    let party = null, l = [c];
    if (d.duo) {
      if (!r || r.quick || r.match || r.mode !== '2' || mode !== '2' || r.members.length !== 2) return no('Zu zweit suchen geht in einer 2-gegen-2-Lobby mit genau zwei Spielern');
      if (this.rooms.host(r) !== c) return no('Die Suche startet, wer die Lobby eröffnet hat'); l = [...r.members]; party = r;
      if (l.some(p => !p.send || (p !== c && !p.ready))) return no('Dein Mitspieler ist noch nicht bereit'); if (l[0].pid === l[1].pid) return no('Ihr benutzt dasselbe Profil');
      if (l.some(p => s.size(p.pid) > 1) && (s.group.get(l[0].pid) !== s.group.get(l[1].pid) || s.size(c.pid) !== 2)) return no('Deine Gruppe passt nicht zu dieser Lobby. Verlasse sie oder sucht genau zu zweit.');
    }
    if (l.some(p => !p.rate)) { if (again) return no('Dein Profil konnte nicht geladen werden. Bitte erneut versuchen.'); Promise.all(l.map(p => this.rooms.profiles.card(p.pid).then(q => this.rooms.take(p, q)))).then(() => c.send && !c.ticket && c.room === r && this.enter(c, d, Date.now(), true), () => no('Dein Profil konnte nicht geladen werden. Bitte erneut versuchen.')); return; }
    if (party && Math.abs(l[0].rate['2'].p - l[1].rate['2'].p) > RULES.duoGap) return no(`Ihr liegt mehr als ${RULES.duoGap} Punkte auseinander. Gegen Fremde wäre das kein faires Team, in der privaten Lobby geht es.`);
    const lock = Math.max(...l.map(p => this.locked(p, now))); if (lock) { for (const p of l) this.off(p, 'lock', lock); return; }
    const stop = this.rooms.guard.stop(c.pid, 'play'); if (stop) return no(stop); if (l.some(p => this.rooms.guard.stop(p.pid, 'play'))) return no('Dein Mitspieler darf gerade nicht in die Rangliste');
    if (l.some(p => this.rooms.cups.playing(p.pid))) return no('Dein Turnier läuft gerade. Danach geht es in der Rangliste weiter.');      // sonst würde ein Aufruf mitten im Ranglistenspiel verfallen
    if (l.some(p => this.busy(p))) return no('Mit diesem Profil läuft schon ein Ranglistenspiel');
    for (const t of [...this.tickets]) if (t.members.some(p => l.some(q => q !== p && q.pid === p.pid))) this.cancel(t, 'twin');      // dasselbe Profil sucht in einem anderen Fenster: Das neue zählt
    if (!party) { this.rooms.leave(c); this.rooms.dress(c, d); this.rooms.shop.keep(c); c.home = ''; }
    return this.add({ mode, at: now, members: l, party }, now);
  }
  add({ mode, at, members, party }, now) {
    const t = { id: ++this.nr, mode, at, members, party, hit: null, told: 0 }; for (const p of members) p.ticket = t; this.tickets.add(t); this.due = Math.min(this.due, now + SOON); if (party) { party.seek = t; this.rooms.push(party); } this.tell(t, now); return t;
  }
  /** Spielt dieses Profil gerade in einem gewerteten Match (auch in einem anderen Fenster)? */
  busy(c, except) { for (const r of this.rooms.rooms.values()) if (r !== except && r.ranked && (!r.played || (r.match && r.match.ph !== 'end')) && r.members.some(p => p.pid === c.pid)) return true; return false; }

  /** Revanche in der Rangliste: Ein zweites Fenster desselben Profils darf nicht zugleich spielen oder suchen. Eine Suche dort endet, ein Match dort geht vor. */
  clear(r) {
    const c = r.members.find(p => this.busy(p, r)); if (c) { for (const p of r.members) p.ready = p.again = 0; c.send?.('err', 'Mit diesem Profil läuft schon ein Ranglistenspiel'); this.rooms.push(r); return false; }
    for (const t of [...this.tickets]) if (t.members.some(p => r.members.some(q => q !== p && q.pid === p.pid))) this.cancel(t, 'twin'); return true;
  }

  // ---------- Beenden ----------
  off(c, why, left = 0) { c.send?.('seek', { st: 'off', why, left }); }
  /** Auftrag streichen. why: Grund für die Anzeige, culprits: wer ihn verursacht hat (die anderen lesen „mate“) */
  cancel(t, why = '', culprits = t.members, now = Date.now()) {
    if (!this.tickets.delete(t)) return; const h = t.hit; for (const p of t.members) { if (p.ticket === t) p.ticket = null; this.off(p, culprits.includes(p) ? why : 'mate', this.locked(p, now)); } if (t.party) { t.party.seek = null; if (this.rooms.rooms.has(t.party.code)) this.rooms.push(t.party); } if (h && this.hits.has(h)) this.fail(h, [], now);
    for (const p of t.members) if (!p.send && !p.room) this.rooms.forget(p);      // getrennt und ohne Auftrag: niemand wartet mehr auf die Rückkehr
  }
  /** Der Spieler bricht selbst ab, verlässt die Lobby oder ist endgültig weg. Ein schon gefundenes Match platzt dadurch. */
  drop(c, now = Date.now()) { const t = c.ticket; if (!t) return; if (t.hit) this.strike(c, now); this.cancel(t, t.hit ? 'declined' : '', [c], now); }

  strike(c, now) { for (const k of [c.pid, c.net && 'n' + c.net]) if (k) this.strikes.set(k, [...(this.strikes.get(k) || []).filter(s => now - s < HALF_HOUR), now]); }
  /** Restliche Sperre in Sekunden */
  locked(c, now = Date.now()) {
    const left = (k, per) => { const l = (this.strikes.get(k) || []).filter(s => now - s < HALF_HOUR), n = Math.floor(l.length / per); return n ? Math.max(0, Math.ceil((l.at(-1) + LOCK[Math.min(n, LOCK.length) - 1] * 1000 - now) / 1000)) : 0; };
    return Math.max(left(c.pid, 1), c.net ? left('n' + c.net, CROWD) : 0);
  }

  // ---------- Takt ----------
  tick(now = Date.now()) {
    if (now < this.due) return; this.due = now + EVERY; if (this.rooms.closing) { for (const t of [...this.tickets]) this.cancel(t, 'closing'); return; }
    for (const [k, l] of this.strikes) if (now - l.at(-1) > HALF_HOUR) this.strikes.delete(k);
    for (const t of [...this.tickets]) for (const p of t.members) if (!p.send && now - p.gone > this.goneMs && this.tickets.has(t)) this.cancel(t, 'gone', [p], now);
    for (const h of [...this.hits]) if (this.hits.has(h)) { if (this.ready(h)) this.commit(h, now); else if (now >= h.until) this.fail(h, h.members.filter(p => !h.yes.has(p) || !p.send), now); }
    if (!this.rooms.full) for (const mode of RANKED) {
      const free = [...this.tickets].filter(t => t.mode === mode && !t.hit && t.members.every(p => p.send)); if (free.reduce((n, t) => n + t.members.length, 0) < (mode === '2' ? 4 : 2)) continue;
      const view = new Map(free.map(t => [{ at: t.at, members: t.members.map(c => ({ c, pid: c.pid, p: c.rate[mode].p, n: c.rate[mode].n, net: c.net, foes: c.foes, ms: c.ms })) }, t]));
      for (const m of plan([...view.keys()], mode, now, this.rules)) this.offer({ mode, tickets: m.tickets.map(v => view.get(v)), teams: m.teams.map(l => l.map(p => p.c)), gap: m.gap, waits: m.waits }, now);
    }
    for (const t of this.tickets) if (!t.hit && now - t.told >= TELL) this.tell(t, now);
  }
  offer(m, now) { const h = { ...m, id: ++this.nr, until: now + this.acceptMs, yes: new Set(), members: m.teams.flat() }; for (const t of h.tickets) t.hit = h; this.hits.add(h); for (const t of h.tickets) this.tell(t, now); }

  /** Antwort auf ein gefundenes Match. Die Nummer muss stimmen, eine verspätete Antwort auf ein altes zählt nicht. */
  accept(c, d, now = Date.now()) {
    const h = c.ticket?.hit; if (!h || d.id !== h.id) return; if (!d.yes) return this.fail(h, [c], now, 'declined');
    h.yes.add(c); if (this.ready(h)) this.commit(h, now); else for (const t of h.tickets) this.tell(t, now);
  }
  ready(h) { return h.members.every(p => h.yes.has(p) && p.send); }
  /** Match geplatzt: Wer nicht angenommen hat, fliegt aus der Suche. Alle anderen suchen mit ihrer bisherigen Wartezeit weiter. */
  fail(h, bad, now = Date.now(), why = 'missed') {
    if (!this.hits.delete(h)) return; for (const t of h.tickets) t.hit = null; for (const c of bad) this.strike(c, now);
    for (const t of h.tickets) { const c = bad.filter(p => t.members.includes(p)); if (c.length) this.cancel(t, why, c, now); else if (this.tickets.has(t)) this.tell(t, now, 'again'); }
  }

  /** Alle haben angenommen: vorhandene Lobby anlegen und besetzen. Vorher wird noch einmal alles geprüft. */
  commit(h, now) {
    const l = h.members, ok = h.tickets.every(t => this.tickets.has(t) && t.hit === h && t.members.every(p => p.ticket === t && (t.party ? p.room === t.party : !p.room))) && h.teams.every(t => t.length === (h.mode === '2' ? 2 : 1)) && new Set(l.map(p => p.pid)).size === l.length;
    const r = ok && this.rooms.create(h.mode, true); if (!r) return this.fail(h, [], now); this.hits.delete(h); r.ranked = 1; r.played = 0; r.from = h.tickets.map(({ at, members, party }) => ({ at, members, home: party?.code || '' }));
    for (const t of h.tickets) { this.tickets.delete(t); if (t.party) { this.rooms.rooms.delete(t.party.code); t.members.forEach((p, i) => { p.home = t.party.code; p.lead = i; }); } }
    h.teams.forEach((t, team) => { for (const p of t) { Object.assign(p, { ticket: null, room: r, team, ready: 1, j: -1, again: 0, stay: 0, swap: 0 }); r.members.push(p); } });
    this.made++; this.last.push({ gap: h.gap, waits: h.waits }); this.last = this.last.slice(-200); this.rooms.log(`Suche ${h.mode}: Match nach ${h.waits.map(Math.round).join('/')} s, Abstand ${Math.round(h.gap)} Punkte, noch ${this.waiting(h.mode)} suchend`); this.rooms.push(r);
  }
  /** Jemand geht vor dem Anpfiff: Der Raum wird aufgelöst, alle anderen suchen mit ihrer Wartezeit weiter. */
  dissolve(r, c, now = Date.now()) {
    this.rooms.rooms.delete(r.code); this.strike(c, now); for (const p of r.members) Object.assign(p, { room: null, ready: 0, j: -1 }); r.members = [];
    for (const f of r.from) {
      if (!f.members.includes(c)) { const party = f.home ? this.rooms.home(f.members) : null; if (!f.home || party) { this.add({ mode: r.mode, at: f.at, members: f.members, party }, now); for (const p of f.members) p.send?.('note', 'Ein Gegner ist weg. Die Suche läuft weiter.'); } continue; }
      this.off(c, 'left', this.locked(c, now)); const rest = f.members.filter(p => p !== c); if (rest.length) { this.rooms.home(rest); for (const p of rest) this.off(p, 'mate'); }
    }
  }

  /** Stand an die Spieler dieses Auftrags schicken. Wer der Gegner ist, steht erst nach der Annahme fest, sonst ließe er sich aussuchen. */
  tell(t, now, note = '') {
    t.told = now; const h = t.hit, e = t.members.map(p => p.rate[t.mode]), wait = (now - t.at) / 1000, own = mean(e.map(x => x.p)), far = reach(wait, this.rules) + Math.max(...e.map(x => unsure(x.n, this.rules)));
    for (const p of t.members) p.send?.('seek', h ? { st: 'found', id: h.id, mode: t.mode, left: Math.max(0, h.until - now), total: this.acceptMs, need: h.members.length, yes: h.yes.size, me: h.yes.has(p) ? 1 : 0 }
      : { st: 'search', mode: t.mode, sec: Math.round(wait), lo: Math.round(own - far), hi: Math.round(own + far), n: this.waiting(t.mode), duo: t.party ? 1 : 0, note });
  }
}
