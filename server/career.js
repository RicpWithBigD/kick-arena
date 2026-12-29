// Karriere auf dem Server: Saison beginnen und Ligaspiele anpfeifen. Regeln: shared/career.js. Gespielt wird in ganz normalen Räumen (rooms.js, r.car), gebucht mit demselben Eintrag wie jedes Match (profiles.js).
// Der Browser sagt nur „neue Saison“ oder „Anpfiff“. Gegner, Spieltag, Spielstärke und Ergebnis kommen allein vom Server.
import { randomInt } from 'node:crypto';
import { CLUBS, LEAGUES, begin, fixture, levelFor, powers, running, starsOf } from '../shared/career.js';

export const WHY = { name: 'Bitte trage zuerst im Hauptmenü einen Namen ein', fast: 'Das ging etwas zu schnell. Bitte kurz warten.', on: 'Diese Saison läuft noch', none: 'Beginne zuerst eine neue Saison', busy: 'Du spielst gerade schon ein Ligaspiel', full: 'Der Server ist gerade voll. Bitte später erneut versuchen.', close: 'Der Server startet gleich neu. Bitte in einer Minute erneut versuchen.', save: 'Speichern hat nicht geklappt. Bitte versuche es noch einmal.' };
const PACE = 0.6;      // Ligaspiele dauern 3 statt 5 Minuten, dafür gibt es im gleichen Verhältnis weniger XP

export class Career {
  constructor(rooms, { log = console.error } = {}) { Object.assign(this, { rooms, log, asks: new Set() }); }
  no(c, why) { c.send?.('career', { a: 'no', text: WHY[why] || why }); }

  handle(c, d) {
    const mode = LEAGUES.includes(d.mode) ? d.mode : null; if (!mode) return; if (!this.rooms.social.allow(c, 'career')) return this.no(c, 'fast'); if (this.asks.has(c.pid)) return;
    const f = d.a === 'new' ? this.season : d.a === 'play' ? this.play : null; if (!f) return; const pid = c.pid; this.asks.add(pid); f.call(this, c, mode, d).catch(e => { this.log('Karriere', e.message); this.no(c, 'save'); }).finally(() => this.asks.delete(pid));
  }
  async season(c, mode) {
    const p = await this.rooms.profiles.career(c.pid, car => (begin(car[mode], randomInt(2 ** 32 - 1)) ? '' : 'on')); if (p.no) return this.no(c, p.no); for (const o of this.rooms.shop.mates(c.pid)) this.rooms.take(o, p); c.send?.('career', { a: 'new', mode });
  }
  async play(c, mode, d) {
    const { rooms } = this, stop = rooms.guard.stop(c.pid, 'all'); if (rooms.closing) return this.no(c, 'close'); if (stop) return this.no(c, stop);
    if (this.busy(c.pid)) return this.no(c, 'busy'); rooms.queue.drop(c); rooms.leave(c); await Promise.allSettled([...rooms.profiles.busy]);      // erst muss das letzte Ergebnis im Profil stehen, sonst würde derselbe Spieltag noch einmal angepfiffen
    const p = await rooms.profiles.peek(c.pid), car = p.car[mode]; if (!c.send) return; if (!p.reg && !p.since) return this.no(c, 'name'); if (!running(car)) return this.no(c, 'none'); rooms.leave(c);
    const full = rooms.crowded(c.net); if (full) return this.no(c, full); const r = rooms.create(mode, true); if (!r) return this.no(c, 'full'); const day = car.res.length, f = fixture(day), foe = car.foes[f.foe - 1];
    r.car = { mode, n: car.n, day, foe, home: f.home ? 1 : 0, div: car.div, kit: CLUBS[foe][1] }; r.pace = PACE; r.level = levelFor(car.div, starsOf(powers(car)[f.foe - 1])); r.venue = f.home ? 0 : 1 + foe % 3;
    rooms.dress(c, d); rooms.shop.keep(c); c.home = ''; rooms.seat(r, c); c.team = 0; rooms.start(r);
  }
  /** Läuft für dieses Profil schon ein Ligaspiel, vielleicht auf einem anderen Gerät? */
  busy(pid) { for (const r of this.rooms.rooms.values()) if (r.car && r.match && r.match.ph !== 'end' && r.log.some(e => e.pid === pid && !e.done)) return true; return false; }
}
