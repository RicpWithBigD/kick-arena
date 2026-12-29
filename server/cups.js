// Turniere: Anmeldung, Auslosung, Aufruf der Matches, Ergebnisse, Belohnung, Speicherung. Der Baum selbst ist reine Rechnung (shared/cup.js).
// Gespielt wird in ganz normalen Räumen (server/rooms.js, r.cup), gebucht wird über dieselben Profile. Ein Ergebnis kommt nur aus einem Match, das hier gestartet wurde.
// Teilnehmer sind Profile (pid), nicht Verbindungen: Wer den Browser schließt und wiederkommt, ist noch dabei. Jede Änderung läuft ohne Pause (kein await) durch, deshalb können sich zwei Aktionen nie überschneiden.
import { randomBytes, randomInt } from 'node:crypto';
import { readFile, readdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { SIZES, LEAST, NETS, advance, champion, decide, draw, perTeam, placeName, plant, roundName, spot, teamName } from '../shared/cup.js';
import { cleanLook } from '../shared/roster.js';
import { cleanKit, cleanNumber } from '../shared/kits.js';
import { RANKED, rankCode } from '../shared/progress.js';
import { levelOf } from '../shared/stats.js';
import { pickVenue } from '../shared/venues.js';
import { save } from './profiles.js';
import { cleanName } from '../shared/names.js';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', FILE = /^([A-Z0-9]{6})\.json$/, MIN = 60000, DAY = 864e5;
const EVERY = 250, FLUSH = 120, MAX_OPEN = 300, KEEP_DAYS = 30, KEEP = 1000, PER_NET = 6;      // PER_NET: neue Turniere je Internetanschluss und Stunde
const text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>&"]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const key = (r, i) => r + '.' + i, mean = l => l.reduce((a, b) => a + b, 0) / l.length, short = c => text(c, 9).toUpperCase().replace(/[^A-Z0-9]/g, '');

export class Cups {
  /** callMs: so lange haben beide Seiten nach dem Aufruf Zeit · fullMs: volles Turnier startet von selbst · restartMs: Zeit zum Wiederkommen nach einem Neustart · awayMs: öffentliche Turniere geben den Platz Abwesender frei · hostMs: so lange darf der Gastgeber weg sein, bevor ihn jemand vertritt */
  constructor(rooms, { callMs = 180000, fullMs = 30000, restartMs = 300000, awayMs = 600000, hostMs = 120000, joinMs = 2 * DAY, dir = null, log = console.error } = {}) {
    Object.assign(this, { rooms, callMs, fullMs, restartMs, awayMs, hostMs, joinMs, dir, log, all: new Map(), active: new Set(), hot: new WeakMap(), saving: new Set(), dirty: new Set(), born: new Map(), due: 0, sent: 0, loaded: !dir, ready: Promise.resolve() });
  }

  // ---------- Speicherung: je Turnier eine Datei ----------
  open(now = Date.now()) {
    if (!this.dir) return this.ready;
    return this.ready = (async () => {
      for (const f of await readdir(this.dir).catch(() => [])) {
        if (!FILE.test(f)) continue;
        try { const t = cleanCup(JSON.parse(await readFile(path.join(this.dir, f), 'utf8'))); if (!t || t.code + '.json' !== f) throw new Error('ungültig'); this.all.set(t.code, t); } catch (e) { this.log('Turnier unlesbar, wird beiseitegelegt', f, e.message); await rename(path.join(this.dir, f), path.join(this.dir, f + '.defekt')).catch(() => {}); }
      }
      this.prune(now); this.loaded = true; for (const t of this.all.values()) this.resume(t, now); if (this.all.size) this.log(`Turniere geladen: ${this.all.size}, davon offen oder laufend ${this.active.size}`);
    })().catch(e => { this.loaded = true; this.log('Turniere laden', e.message); });
  }
  /** Nach einem Neustart: Laufende Matches gibt es nicht mehr, sie werden neu aufgerufen. Fehlende Belohnungen werden nachgeholt. */
  resume(t, now) {
    if (t.st === 'join' || t.st === 'play') this.active.add(t);
    if (t.st === 'play') { for (const m of t.rounds.flat()) if (m.st === 'call' || m.st === 'live') { m.st = 'call'; m.due = now + this.restartMs; } this.after(t, now); } else if (t.st === 'end') this.reward(t, now);
  }
  prune(now) {
    const old = [...this.all.values()].filter(t => t.st === 'end').sort((a, b) => a.done - b.done), extra = old.length - KEEP;
    old.forEach((t, i) => { if (i < extra || now - t.done > KEEP_DAYS * DAY) this.erase(t); });
  }
  store(t) {
    this.touch(t); if (!this.dir) return; const h = this.state(t); h.want = 1; if (h.busy) return;
    h.busy = (async () => { while (h.want) { h.want = 0; try { const f = path.join(this.dir, t.code + '.json'); if (h.dead) await rm(f, { force: true }); else await save(f, JSON.stringify(t)); } catch (e) { this.log('Turnier nicht gespeichert', t.code, e.message); } } this.saving.delete(h); h.busy = null; })(); this.saving.add(h);
  }
  erase(t) { t.st = 'off'; this.state(t).dead = 1; this.store(t); this.all.delete(t.code); this.active.delete(t); }
  async flush() { await this.ready; while (this.saving.size) await Promise.all([...this.saving].map(h => h.busy)); }
  /** Was nur im Arbeitsspeicher lebt: bereite Spieler und Räume je Match, Start-Countdown, seit wann jemand weg ist */
  state(t) { let h = this.hot.get(t); if (!h) this.hot.set(t, h = { ready: new Map(), rooms: new Map(), soon: 0, away: new Map(), paying: new Set(), score: '', want: 0, busy: null, dead: 0 }); return h; }
  touch(t) { this.dirty.add(t); }
  /** Jemand kommt oder geht: Der Stand zeigt, wer gerade da ist. */
  seen(c) { const t = c.pid && this.loaded && this.engaged(c.pid); if (t) this.touch(t); return t; }

  // ---------- Nachschlagen ----------
  find(code) { const c = short(code), t = this.all.get(c); if (t) return { t, team: '' }; for (const q of this.active) if (q.st === 'join' && q.teams.some(x => x.code && x.code === c)) return { t: q, team: c }; return null; }
  /** Turnier, in dem dieses Profil noch mitspielt oder angemeldet ist. Jeder kann nur in einem stecken, sonst könnten zwei Matches gleichzeitig rufen. */
  engaged(pid) { for (const t of this.active) { const s = this.seat(t, pid); if (s && !s.p.gone && (t.st === 'join' || !spot(t.rounds, s.i)?.out)) return t; } return null; }
  playing(pid) { const t = this.engaged(pid); return t?.st === 'play' ? t : null; }
  seat(t, pid) { for (const [i, x] of t.teams.entries()) for (const p of x.m) if (p.pid === pid) return { i, x, p }; return null; }
  /** Alle Verbindungen nach Profil */
  here() { const l = new Map(); for (const c of this.rooms.tokens.values()) if (c.send) { const q = l.get(c.pid); if (q) q.push(c); else l.set(c.pid, [c]); } return l; }
  /** Der Ersteller verwaltet das Turnier; ist er länger weg, vertritt ihn der erste anwesende Teilnehmer. */
  host(t, here, now = Date.now()) { const off = this.state(t).away.get(t.by); if (here.has(t.by) || (off !== undefined && now - off < this.hostMs)) return t.by; return t.teams.flatMap(x => x.m).find(p => here.has(p.pid))?.pid || t.by; }
  whole(t) { return t.teams.filter(x => x.m.length === perTeam(t.mode)); }

  // ---------- Nachrichten ----------
  handle(c, d) {
    if (!this.loaded) { this.ready.then(() => this.handle(c, d)); return; }
    const no = m => c.send?.('err', m), now = Date.now();
    if (d.a === 'list') return this.list(c); if (d.a === 'away') { c.watch = ''; return; }
    if (d.a === 'new') return this.make(c, d, now);
    if (!this.rooms.social.allow(c, 'code', now, true)) return no('Zu viele falsche Codes. Bitte in ein paar Minuten erneut versuchen.'); const f = this.find(d.code), t = f?.t; if (!t) { this.rooms.lost(c); c.watch = ''; no('Kein Turnier mit diesem Code gefunden'); return c.send?.('cup', null); }
    if (d.a === 'see') { c.watch = t.code; return this.show(c, t, f.team); }
    if (d.a === 'join') return this.join(c, t, { ...d, team: f.team || d.team }, now); if (d.a === 'quit') return this.quit(c, t, now); if (d.a === 'ready') return this.answer(c, t, d, now); if (d.a === 'solo') return this.lone(c, t);
    if (d.a === 'start' || d.a === 'kick' || d.a === 'stop') {
      if (t.st !== 'join') return no('Das Turnier läuft schon'); if (this.host(t, this.here(), now) !== c.pid) return no('Das darf nur, wer das Turnier leitet');
      if (d.a === 'start') { if (this.whole(t).length < LEAST) return no(`Zum Start braucht es mindestens ${LEAST} vollständige ${t.mode === '2' ? 'Teams' : 'Spieler'}`); return this.begin(t, now); }
      if (d.a === 'stop') return this.cancel(t, 'Das Turnier wurde abgesagt');
      const x = Number.isInteger(d.i) ? t.teams[d.i] : null; if (!x || x.m.some(p => p.pid === c.pid) || (d.n && x.m[0].name !== d.n)) return no('Dieser Platz hat sich gerade geändert'); t.ban.push(...x.m.map(p => p.pid)); t.teams.splice(d.i, 1); this.hush(x.m, 'Du wurdest aus dem Turnier entfernt'); this.store(t);
    }
  }
  hush(list, message) { const here = this.here(); for (const p of list) for (const c of here.get(p.pid) || []) c.send('note', message); }

  /** Angaben eines Teilnehmers. Name, Stufe und Rang stehen beim Beitritt fest, Trikot und Aussehen folgen vor jedem Match. */
  entry(c, d) { this.rooms.dress(c, d); return { pid: c.pid, name: c.name, look: this.rooms.style(c), kit: this.rooms.profiles.fitKit(c.pid, c.kit), nr: c.nr, pts: 0, rk: -1, lv: levelOf(c.xp).lv, gone: 0, pl: 0, wn: 0, paid: 0 }; }
  code() { for (;;) { const c = Array.from({ length: 6 }, () => LETTERS[randomInt(32)]).join(''); if (!this.find(c) && !this.rooms.rooms.has(c)) return c; } }
  /** Ohne geladenes Profil fehlen Rang und Stufe: kurz nachladen, dann noch einmal. */
  known(c, again) { if (c.rate) return true; if (!again) { c.send?.('err', 'Dein Profil lädt noch. Bitte gleich noch einmal versuchen.'); return false; } this.rooms.profiles.card(c.pid).then(q => { this.rooms.take(c, q); again(); }, () => c.send?.('err', 'Dein Profil konnte nicht geladen werden. Bitte erneut versuchen.')); return false; }
  free(c) { const stop = this.rooms.guard.stop(c.pid, 'play'); if (stop) { c.send?.('err', stop); return false; } const t = this.engaged(c.pid); if (t) c.send?.('err', `Du bist schon im Turnier „${t.name}“`); return !t; }

  make(c, d, now, late) {
    if (!this.known(c, late ? null : () => c.send && this.make(c, d, now, 1)) || !this.free(c)) return; const no = m => c.send?.('err', m), mode = RANKED.includes(String(d.mode)) ? String(d.mode) : '1', size = SIZES.includes(+d.size) ? +d.size : 8;
    if (this.rooms.closing) return no('Der Server startet gleich neu. Bitte in einer Minute erneut versuchen.'); if (this.active.size >= MAX_OPEN) return no('Gerade laufen zu viele Turniere. Bitte später erneut versuchen.');
    if (c.net) { const l = (this.born.get(c.net) || []).filter(x => now - x < 60 * MIN); if (l.length >= PER_NET) return no('Zu viele neue Turniere in kurzer Zeit. Bitte später erneut versuchen.'); this.born.set(c.net, [...l, now]); if (this.born.size > 5000) this.born.clear(); }
    const p = this.entry(c, d), t = { v: 1, code: this.code(), uid: randomBytes(5).toString('hex'), name: text(d.title, 24) || `Turnier von ${p.name}`, mode, size, open: d.open ? 1 : 0, how: d.how === 'rang' ? 'rang' : 'los', venue: randomInt(1000), st: 'join', at: now, until: now + this.joinMs, done: 0, by: c.pid, ban: [], fair: 0, teams: [], rounds: [] };
    this.all.set(t.code, t); this.active.add(t); this.place(t, c, p, d); c.watch = t.code; this.log(`Turnier ${t.code} eröffnet (${mode}, ${size} ${mode === '2' ? 'Teams' : 'Spieler'}, ${t.open ? 'öffentlich' : 'privat'})`); this.store(t); this.show(c, t);
  }
  /** Platz vergeben. 2 gegen 2: mit dem Code eines Freundes in dessen Team, allein zu jemandem, der auch allein kam, sonst ein neues Team. */
  place(t, c, p, d) {
    const two = t.mode === '2', mate = two && (d.team ? t.teams.find(x => x.code === short(d.team) && x.m.length < 2) : d.solo ? t.teams.find(x => x.solo && x.m.length < 2) : null);
    p.pts = c.rate[t.mode].p; p.rk = rankCode(c.rate[t.mode]); if (mate) { mate.m.push(p); return true; } if (d.team || t.teams.length >= t.size) return false; t.teams.push({ code: two ? this.code() : '', solo: two && d.solo ? 1 : 0, m: [p] }); return true;
  }
  join(c, t, d, now, late) {
    const no = m => c.send?.('err', m); if (this.seat(t, c.pid)) { c.watch = t.code; return this.show(c, t); } if (!this.known(c, late ? null : () => c.send && this.join(c, t, d, now, 1)) || !this.free(c)) return;
    if (t.st !== 'join') return no('Die Anmeldung ist schon geschlossen'); if (t.ban.includes(c.pid)) return no('Du wurdest aus diesem Turnier entfernt');
    if (!this.place(t, c, this.entry(c, d), d)) return no(d.team ? 'Dieses Team ist schon vollständig' : 'Alle Plätze sind belegt'); c.watch = t.code; this.store(t); this.show(c, t);
  }
  /** Kein Freund gekommen: mit jemandem zusammentun, der auch allein ist, oder auf den Nächsten warten. */
  lone(c, t) {
    const s = this.seat(t, c.pid); if (!s || t.st !== 'join' || t.mode !== '2' || s.x.m.length > 1 || s.x.solo) return; const mate = t.teams.find(x => x !== s.x && x.solo && x.m.length < 2);
    if (mate) { mate.m.push(s.p); t.teams.splice(s.i, 1); } else s.x.solo = 1; this.store(t);
  }
  /** Abmelden, solange die Anmeldung läuft. Danach heißt es aufgeben: Der Platz wird nie neu besetzt. */
  quit(c, t, now) {
    if (this.drop(t, c.pid)) this.show(c, t);
  }
  /** Teilnehmer herausnehmen, auch wenn er gerade nicht verbunden ist (Sperre durch die Moderation) */
  drop(t, pid) {
    const s = this.seat(t, pid); if (!s || s.p.gone) return false;
    if (t.st === 'join') { this.remove(t, pid); return true; } if (t.st !== 'play' || spot(t.rounds, s.i)?.out) return false;
    s.p.gone = 1; s.p.paid = 1; for (const h of this.state(t).ready.values()) h.delete(pid); for (const q of this.here().get(pid) || []) if (q.room?.cup?.t === t && q.room.match?.ph !== 'end') this.rooms.leave(q); this.log(`Turnier ${t.code}: Aufgabe`); this.store(t); this.due = 0; return true;
  }
  remove(t, pid) {
    const s = this.seat(t, pid); if (!s) return; s.x.m = s.x.m.filter(p => p.pid !== pid); if (!s.x.m.length) t.teams.splice(s.i, 1); const rest = t.teams.flatMap(x => x.m); if (!rest.length) return this.cancel(t, 'Das Turnier wurde aufgelöst, weil niemand mehr angemeldet ist'); if (t.by === pid) t.by = rest[0].pid; this.store(t);
  }
  cancel(t, why) { this.hush(t.teams.flatMap(x => x.m), why); this.erase(t); this.touch(t); }
  /** Profil gelöscht: aus offenen Turnieren abmelden, sonst aufgeben und den Namen entfernen. */
  wipe(c) { for (const t of [...this.all.values()]) { const s = this.seat(t, c.pid); if (!s) continue; if (t.st === 'join') this.remove(t, c.pid); else { if (t.st === 'play') this.quit(c, t, Date.now()); Object.assign(s.p, { name: 'Gelöscht', look: null, pid: 'x' + randomBytes(8).toString('hex'), gone: 1, paid: 1 }); this.store(t); } } }

  // ---------- Ablauf ----------
  /** Anmeldung schließen, auslosen, erste Runde aufrufen. */
  begin(t, now) {
    const here = this.here(), out = t.teams.filter(x => x.m.length < perTeam(t.mode)), teams = this.whole(t); this.hush(out.flatMap(x => x.m), 'Das Turnier hat ohne dich begonnen: Dein Team war nicht vollständig');
    for (const p of teams.flatMap(x => x.m)) for (const c of here.get(p.pid) || []) if (c.ticket && !c.ticket.hit) this.rooms.queue.cancel(c.ticket);      // das Turnier geht vor, eine laufende Suche endet
    const nets = new Set(); for (const p of teams.flatMap(x => x.m)) for (const c of here.get(p.pid) || []) { nets.add(c.net || p.pid); if (c.rate) { p.pts = c.rate[t.mode].p; p.rk = rankCode(c.rate[t.mode]); p.lv = levelOf(c.xp).lv; } break; }
    t.fair = nets.size >= NETS ? 1 : 0; t.teams = teams; t.rounds = plant(draw(teams.map(x => mean(x.m.map(p => p.pts))), t.how, n => randomInt(n))); t.st = 'play'; t.at = now; this.state(t).soon = 0; this.log(`Turnier ${t.code} startet mit ${teams.length} ${t.mode === '2' ? 'Teams' : 'Spielern'}`); this.after(t, now);
  }
  /** Nach jeder Änderung am Baum: Sieger weitertragen, neue Matches aufrufen, Ausgeschiedene belohnen, Ende erkennen. */
  after(t, now) {
    for (const [r, i] of advance(t.rounds)) t.rounds[r][i].due = now + this.callMs;
    if (t.st === 'play' && t.rounds.at(-1)[0].st === 'done') { const c = champion(t.rounds); t.st = 'end'; t.done = now; this.active.delete(t); this.log(`Turnier ${t.code} beendet, ${c < 0 ? 'ohne Sieger' : 'Sieger steht fest'}`); this.prune(now); }
    this.due = 0; this.store(t); this.reward(t, now);
  }

  tick(now = Date.now()) {
    if (this.dirty.size && now - this.sent >= FLUSH) this.push(now); if (now < this.due || !this.loaded || !this.active.size) return; this.due = now + EVERY; if (this.rooms.closing) return;
    const here = this.here(); for (const t of [...this.active]) try { if (t.st === 'join') this.gather(t, now, here); else this.call(t, now, here); } catch (e) { this.log('Fehler im Turnier', t.code, e); }
  }
  /** Anmeldung: Volle Turniere starten nach kurzer Frist von selbst, in öffentlichen verlieren Abwesende ihren Platz. */
  gather(t, now, here) {
    const h = this.state(t), was = h.soon; if (now > t.until) return this.cancel(t, 'Das Turnier ist nicht zustande gekommen und wurde geschlossen');
    for (const p of t.teams.flatMap(x => x.m)) { if (here.has(p.pid)) { if (h.away.delete(p.pid)) this.touch(t); } else if (!h.away.has(p.pid)) { h.away.set(p.pid, now); this.touch(t); } else if (t.open && now - h.away.get(p.pid) > this.awayMs) { this.remove(t, p.pid); if (t.st !== 'join') return; } }
    const full = this.whole(t).length === t.size; h.soon = full ? h.soon || now + this.fullMs : 0; if (!h.soon !== !was) this.touch(t); if (h.soon && now >= h.soon) this.begin(t, now);
  }
  /** Laufendes Turnier: aufgerufene Matches starten oder nach Ablauf der Frist entscheiden. */
  call(t, now, here) {
    const h = this.state(t); let done = 0;
    t.rounds.forEach((list, r) => list.forEach((m, i) => {
      if (m.st !== 'call') return; const ready = h.ready.get(key(r, i)), sides = [m.a, m.b].map(n => { const l = t.teams[n].m.filter(p => !p.gone); return { l, on: l.filter(p => ready?.has(p.pid) && this.pick(here, p.pid, ready.get(p.pid))) }; }), [a, b] = sides;
      const end = (w, why) => { h.ready.delete(key(r, i)); if (decide(t.rounds, r, i, w, null, why)) done = 1; };
      if (!a.l.length || !b.l.length) return end(a.l.length ? 0 : b.l.length ? 1 : -1, 'quit');
      const all = sides.every(s => s.on.length === s.l.length); if (!all && now < m.due) return;
      if (a.on.length && b.on.length) return this.launch(t, r, i, m, sides, ready, here); 
      if (sides.some(s => s.l.some(p => !s.on.includes(p) && (here.get(p.pid) || []).some(busy))) && (m.more = (m.more || 0) + 1) < 6) { m.due = now + MIN; this.touch(t); return; }      // wer gerade noch ein anderes Match spielt, bekommt höchstens fünf Minuten mehr
      end(a.on.length ? 0 : b.on.length ? 1 : -1, 'absent');
    }));
    if (done) this.after(t, now); const score = JSON.stringify([...h.rooms].map(([k, x]) => [k, x.match?.sc, Math.floor((x.match?.time || 0) / 60), x.match?.ot])); if (score !== h.score) { h.score = score; this.touch(t); }
  }
  /** Verbindung, mit der jemand spielt: die, auf der er „Bereit“ gedrückt hat, sonst eine andere freie desselben Profils (nach dem Neuladen der Seite). */
  pick(here, pid, want) { const l = (here.get(pid) || []).filter(c => !busy(c)); return l.includes(want) ? want : l[0]; }
  launch(t, r, i, m, sides, ready, here) {
    if (this.rooms.full) return; const cast = sides.map(s => s.on.map(p => [p, this.pick(here, p.pid, ready.get(p.pid))])); for (const [, c] of cast.flat()) this.rooms.leave(c);
    const room = this.rooms.create(t.mode, true); if (!room) return; const n = perTeam(t.mode); room.cup = { t, r, i, stand: sides.map(s => s.l.concat(t.teams[s === sides[0] ? m.a : m.b].m.filter(p => p.gone)).filter(p => !s.on.includes(p)).map(p => p.name)) }; room.venue = pickVenue(t.venue + r); room.fill = cast.map(l => n - l.length);
    cast.forEach((l, team) => { for (const [p, c] of l) { Object.assign(c, { name: p.name, room, team, ready: 1, j: -1, again: 0, stay: 0, swap: 0, home: '' }); room.members.push(c); } }); m.st = 'live'; this.state(t).rooms.set(key(r, i), room); this.touch(t); this.rooms.push(room);
  }

  /** „Bereit“ für das aufgerufene Match oder zurück ins laufende. */
  answer(c, t, d, now) {
    const s = this.seat(t, c.pid), no = m => c.send?.('err', m); if (!s || s.p.gone || t.st !== 'play') return; const at = spot(t.rounds, s.i), m = at.m, h = this.state(t), k = key(at.r, at.i);
    if (m.st === 'live') return this.back(c, t, s, h.rooms.get(k), no); if (m.st !== 'call') return this.show(c, t);
    if (d.no) { h.ready.get(k)?.delete(c.pid); this.touch(t); return; } if (busy(c)) return no('Dein anderes Match läuft noch');
    this.rooms.leave(c); this.rooms.dress(c, { ...d, name: s.p.name }); Object.assign(s.p, { look: this.rooms.style(c), kit: this.rooms.profiles.fitKit(c.pid, c.kit), nr: c.nr }); if (!h.ready.has(k)) h.ready.set(k, new Map()); h.ready.get(k).set(c.pid, c); this.due = 0; this.touch(t);
  }
  /** Zurück auf den eigenen Platz: nach geschlossenem Browser oder verspätet zu einem Match, das für einen selbst schon ein Bot begonnen hat. */
  back(c, t, s, room, no) {
    const old = room?.members.find(p => p.pid === c.pid), m = room?.match; if (!room || m?.ph === 'end') return this.show(c, t); if (old === c) { if (m) this.rooms.sendStart(room, c); return; } if (busy(c)) return no('Dein anderes Match läuft noch');
    if (!old && room.log.some(e => e.pid === c.pid)) return no('Du hast dieses Match verlassen. In der nächsten Runde bist du wieder dabei.'); this.rooms.leave(c); this.rooms.dress(c, { ...c, name: s.p.name }); const team = t.rounds[room.cup.r][room.cup.i].a === s.i ? 0 : 1;
    if (old) { old.send?.close?.(4001, 'An anderer Stelle geöffnet'); old.send = null; old.room = null; this.rooms.tokens.delete(old.token); Object.assign(c, { room, team, j: old.j, ready: 1, gone: 0 }); room.members[room.members.indexOf(old)] = c; for (const e of room.log) if (e.c === old) e.c = c; if (m) this.rooms.setBot(m, c.j, false); }
    else {
      Object.assign(c, { room, team, j: -1, ready: 1, gone: 0 }); room.members.push(c); if (!m) room.fill[team]--; else { c.j = room.roster.findIndex((x, j) => x.team === team && x.bot && !room.members.some(p => p.j === j)); Object.assign(room.roster[c.j], { peer: c.id, name: c.name, bot: 0, stand: 0 }); this.rooms.setBot(m, c.j, false); room.log.push({ c, j: c.j, pid: c.pid, name: c.name, look: this.rooms.style(c), team, rate: c.rate, foes: c.foes, net: c.net, left: 0, done: 0, base: { ...m.tally[c.j] }, from: m.time }); this.rooms.social.met(room); }
    }
    if (m) { this.rooms.sendStart(room, c); this.rooms.note(room, `${c.name} ist zurück`, c); } this.rooms.push(room); this.touch(t);
  }

  // ---------- Rückmeldungen aus dem Raum ----------
  matchId(room) { return `${room.cup.t.uid}-${room.cup.r}-${room.cup.i}`; }      // immer dieselbe Kennung: Muss ein Match nach einem Absturz neu gespielt werden, zählt es im Profil trotzdem nur einmal
  finished(room, w, why, sc = [...room.match.sc]) {
    const { t, r, i } = room.cup, h = this.state(t); if (h.rooms.get(key(r, i)) !== room) return; h.rooms.delete(key(r, i)); h.ready.delete(key(r, i)); if (!decide(t.rounds, r, i, w, sc, why)) return; const real = !why || room.match.time >= 60;
    if (real) for (const e of room.log) { const p = t.teams[e.team ? t.rounds[r][i].b : t.rounds[r][i].a].m.find(q => q.pid === e.pid); if (p && !e.left) { p.pl++; if (e.team === w) p.wn++; } } this.after(t, Date.now());
  }
  /** Abpfiff: Der Endstand steht fest. */
  result(room) { this.finished(room, room.match.sc[0] > room.match.sc[1] ? 0 : 1, ''); }
  /** Auf einer Seite spielt kein Mensch mehr mit: Die andere kommt weiter, niemand muss gegen Bots zu Ende spielen. */
  forfeit(room, team) { this.rooms.settle(room, room.log); this.finished(room, 1 - team, 'left'); this.close(room, 'Der Gegner hat aufgegeben. Du bist weiter!'); }
  /** Alle sind weg: Wer führt, kommt weiter. Bei Gleichstand wird das Match neu aufgerufen. */
  deserted(room) { const [a, b] = room.match.sc; if (a !== b) { this.rooms.settle(room, room.log); this.finished(room, a > b ? 0 : 1, 'left'); } else this.recall(room); const l = [...room.members]; this.close(room, ''); for (const c of l) this.rooms.tokens.delete(c.token); }
  /** Match zurück auf „aufgerufen“, z. B. wenn jemand kurz vor dem Anpfiff geht. */
  recall(room, more = this.callMs) { const { t, r, i } = room.cup, h = this.state(t), m = t.rounds[r][i]; if (h.rooms.get(key(r, i)) !== room) return; h.rooms.delete(key(r, i)); if (m.st === 'live') { m.st = 'call'; m.due = Math.max(m.due || 0, Date.now() + more); } this.store(t); }
  undo(room, c) { const { t, r, i } = room.cup; this.state(t).ready.get(key(r, i))?.delete(c.pid); this.recall(room, 20000); this.close(room, `${c.name} ist nicht bereit. Das Match startet, sobald alle da sind.`, c); }
  broken(room) { this.recall(room); this.state(room.cup.t).ready.delete(key(room.cup.r, room.cup.i)); this.close(room, 'Das Match wurde wegen eines Serverfehlers beendet. Es wird neu aufgerufen.'); }
  close(room, message, except) { this.rooms.rooms.delete(room.code); for (const c of room.members) { Object.assign(c, { room: null, j: -1, ready: 0, gone: 0 }); if (c !== except) c.send?.('cupback', { text: message }); else c.send?.('cupback', { text: '' }); } room.members = []; room.match = null; }

  /** Belohnung für alle, deren Turnier vorbei ist. Die Kennung im Profil verhindert eine zweite Buchung, auch nach einem Absturz dazwischen. */
  reward(t, now) {
    const h = this.state(t), list = [], who = [];
    t.teams.forEach((x, n) => { const s = spot(t.rounds, n); if (!s || (t.st !== 'end' && !s.out)) return; for (const p of x.m) { if (p.paid || h.paying.has(p.pid)) continue; if (!p.pl) { p.paid = 1; continue; } h.paying.add(p.pid); who.push(p); list.push({ pid: p.pid, name: p.name, look: p.look, res: { cup: 1, id: t.uid + '-c', t: this.rooms.clock(), mode: t.mode, name: t.name, place: placeName(t.rounds, n), wins: p.wn, final: s.r === t.rounds.length - 1 ? 1 : 0, won: s.won && p.wn ? 1 : 0, fair: t.fair } }); } });
    if (!list.length) return; this.rooms.profiles.book(`${t.uid}-c-${who[0].pid.slice(0, 8)}`, list).then(done => { const here = this.here(); done.forEach((q, i) => { h.paying.delete(who[i].pid); if (!q.view) return; who[i].paid = 1; for (const c of here.get(who[i].pid) || []) this.rooms.take(c, q); }); this.store(t); }).catch(e => this.log('Turnierbelohnung', e));
  }

  // ---------- Anzeige ----------
  /** Alle Kennungen bleiben auf dem Server: Der Browser kennt Teams nur über ihre Nummer. */
  view(t, here, now = Date.now()) {
    const h = this.state(t), host = this.host(t, here, now), lead = this.seat(t, host);
    return { code: t.code, name: t.name, mode: t.mode, size: t.rounds.length ? t.rounds[0].length * 2 : t.size, open: t.open, how: t.how, st: t.st, fair: t.fair, soon: h.soon ? Math.max(0, h.soon - now) : 0, until: t.until, done: t.done, host: lead ? lead.p.name : '',
      teams: t.teams.map(x => ({ solo: x.solo, m: x.m.map(p => ({ name: p.name, look: p.look, kit: p.kit, nr: p.nr, rk: p.rk, lv: p.lv, on: here.has(p.pid) ? 1 : 0, gone: p.gone, host: p.pid === host ? 1 : 0 })) })),
      rounds: t.rounds.map((l, r) => l.map((m, i) => { const o = { a: m.a, b: m.b, w: m.w, sc: m.sc, st: m.st, why: m.why }, x = h.rooms.get(key(r, i)), ready = h.ready.get(key(r, i)); if (m.st === 'call') Object.assign(o, { left: Math.max(0, m.due - now), ok: [m.a, m.b].map(n => t.teams[n].m.filter(p => p.gone || (ready?.has(p.pid) && here.has(p.pid))).length) }); if (m.st === 'live' && x?.match) o.live = { sc: x.match.sc, min: Math.floor(x.match.time / 60) + 1, ot: x.match.ot ? 1 : 0 }; return o; })) };
  }
  /** Persönlicher Teil: eigenes Team, Einladungscode fürs Team, ob das eigene Match ruft. */
  mine(t, c, host) {
    const s = this.seat(t, c.pid); if (!s) return null; const o = { team: s.i, host: host === c.pid ? 1 : 0, gone: s.p.gone, code: t.st === 'join' && s.x.m.length < perTeam(t.mode) && !s.x.solo ? s.x.code : '' }; if (t.st === 'join') return o;
    const at = spot(t.rounds, s.i), h = this.state(t), k = at && key(at.r, at.i), room = at && h.rooms.get(k); return { ...o, r: at?.r ?? 0, i: at?.i ?? 0, out: at?.out ? 1 : 0, won: at?.won ? 1 : 0, ready: h.ready.get(k)?.has(c.pid) ? 1 : 0, can: at?.m.st === 'live' && !s.p.gone && (!room?.log.some(e => e.pid === c.pid && e.left)) ? 1 : 0, place: t.st === 'end' || at?.out ? placeName(t.rounds, s.i) : '' };
  }
  show(c, t, team = '', here = this.here()) { if (t.st === 'off') return c.send?.('cup', { code: t.code, st: 'off' }); const v = this.view(t, here); c.send?.('cup', { ...v, me: this.mine(t, c, this.host(t, here)), team }); }
  /** Neuer Stand an alle Teilnehmer und Zuschauer. Wer gerade spielt, bekommt nichts, damit das Match die Leitung für sich hat. */
  push(now = Date.now()) {
    this.sent = now; const here = this.here(), all = [...this.dirty]; this.dirty.clear();
    for (const t of all) { const v = t.st === 'off' ? null : this.view(t, here, now), host = v && this.host(t, here, now), in_ = new Set(t.teams.flatMap(x => x.m.map(p => p.pid))); for (const c of this.rooms.tokens.values()) if (c.send && (c.watch === t.code || in_.has(c.pid)) && !(c.room?.match && c.room.match.ph !== 'end')) c.send('cup', v ? { ...v, me: this.mine(t, c, host), team: '' } : { code: t.code, st: 'off' }); }
  }
  /** Nach der Anmeldung im Browser: läuft für dieses Profil noch ein Turnier? */
  greet(c) { this.ready.then(() => { const t = c.send && this.seen(c); if (t) this.show(c, t); if (t && this.state(t).away.has(c.pid)) this.due = 0; }); }
  list(c) {
    const now = Date.now(); if (now - (c.listed || 0) < 250) return; c.listed = now; const here = this.here(), brief = t => ({ code: t.code, name: t.name, mode: t.mode, size: t.rounds.length ? t.rounds[0].length * 2 : t.size, n: this.whole(t).length, st: t.st, open: t.open, how: t.how, at: t.st === 'end' ? t.done : t.at, host: this.seat(t, this.host(t, here, now))?.p.name || '', round: t.st === 'play' ? roundName(t.rounds.findIndex(l => l.some(m => m.st !== 'done')), t.rounds.length) : '', won: t.st === 'end' && champion(t.rounds) >= 0 ? teamName(t.teams[champion(t.rounds)]) : '' });
    const mine = [...this.all.values()].filter(t => this.seat(t, c.pid)).sort((a, b) => (a.st === 'end') - (b.st === 'end') || b.at - a.at).slice(0, 8), open = [...this.active].filter(t => t.open).sort((a, b) => (a.st === 'play') - (b.st === 'play') || b.teams.length / b.size - a.teams.length / a.size || a.at - b.at).slice(0, 40);
    c.send?.('cups', { mine: mine.map(t => ({ ...brief(t), place: t.st === 'end' ? placeName(t.rounds, this.seat(t, c.pid).i) : '' })), open: open.map(brief) });
  }
  report() { let open = 0, play = 0; for (const t of this.active) if (t.st === 'join') open++; else play++; return { offen: open, laufend: play }; }
}
/** Spielt diese Verbindung gerade ein anderes Match oder steht kurz davor? */
const busy = c => !!c.room && ((!!c.room.match && c.room.match.ph !== 'end') || ((c.room.ranked || !!c.room.cup) && !c.room.played));

/** Gespeichertes Turnier prüfen. Was nicht zusammenpasst, wird nicht geladen, damit ein beschädigter Baum nie weiterläuft. */
export function cleanCup(t) {
  if (!t || t.v !== 1 || !/^[A-Z0-9]{6}$/.test(t.code) || !/^[0-9a-f]{10}$/.test(t.uid) || !RANKED.includes(t.mode) || !SIZES.includes(t.size) || !['join', 'play', 'end'].includes(t.st) || !Array.isArray(t.teams) || !Array.isArray(t.rounds)) return null;
  const n = v => (Number.isFinite(v) ? v : 0), flag = v => (v ? 1 : 0), teams = t.teams.map(x => ({ code: short(x.code), solo: flag(x.solo), m: x.m.map(p => ({ pid: String(p.pid), name: cleanName(p.name) || 'Spieler', look: cleanLook(p.look), kit: cleanKit(p.kit), nr: cleanNumber(p.nr), pts: n(p.pts), rk: Number.isFinite(p.rk) ? p.rk : -1, lv: n(p.lv) || 1, gone: flag(p.gone), pl: n(p.pl), wn: n(p.wn), paid: flag(p.paid) })) }));
  if (teams.some(x => !x.m.length || x.m.length > perTeam(t.mode)) || teams.length > t.size) return null; const side = v => Number.isInteger(v) && v >= -2 && v < teams.length;
  const rounds = t.rounds.map(l => l.map(m => { if (!side(m.a) || !side(m.b) || ![-1, 0, 1].includes(m.w) || !['wait', 'call', 'live', 'done'].includes(m.st)) throw new Error('Baum beschädigt'); return { a: m.a, b: m.b, w: m.w, sc: Array.isArray(m.sc) ? [n(m.sc[0]), n(m.sc[1])] : null, why: text(m.why, 8), st: m.st, due: n(m.due) }; }));
  if (t.st !== 'join' && (!SIZES.includes(rounds[0]?.length * 2) || rounds.some((l, r) => l.length !== rounds[0].length / 2 ** r) || rounds.at(-1).length !== 1)) return null;
  return { v: 1, code: t.code, uid: t.uid, name: text(t.name, 24) || 'Turnier', mode: t.mode, size: t.size, open: flag(t.open), how: t.how === 'rang' ? 'rang' : 'los', venue: n(t.venue), st: t.st, at: n(t.at), until: n(t.until), done: n(t.done), by: String(t.by), ban: Array.isArray(t.ban) ? t.ban.map(String) : [], fair: flag(t.fair), teams, rounds };
}
