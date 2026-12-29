// Saisonbetrieb: dreht Tag, Woche und Saison weiter, gibt Belohnungen heraus und hebt vergangene Saisons auf. Gerechnet wird in shared/season.js, gespeichert im Profil (server/profiles.js).
// Maßgeblich ist allein die Uhr des Servers. Der Browser bekommt sie mitgeteilt und zeigt damit nur die Restzeit an.
// Am Ende einer Saison entsteht genau eine Datei mit den Besten (DATA_DIR/.saison/<Nummer>.json). Gespeichert sind interne Kennungen, Namen setzt erst der Versand ein: Wer sein Profil löscht oder umbenennt, steht auch im Archiv nicht mehr mit dem alten Namen.
import { mkdir, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { save } from './profiles.js';
import { RANKED, rankCode } from '../shared/progress.js';
import { EPOCH, LENGTH, calendar, seasonName, stepOf } from '../shared/season.js';

const TOP = 10, PID = /^[0-9a-f]{32}$/, num = v => (Number.isFinite(v) ? v : 0);

export class Seasons {
  /** dir: Ordner fürs Archiv, ohne Angabe nur im Arbeitsspeicher (Tests) */
  constructor(rooms, { dir = null, log = console.error } = {}) { Object.assign(this, { rooms, dir, log, past: new Map(), empty: new Set(), cal: null, busy: null, open_: null, ready: false }); }
  get profiles() { return this.rooms.profiles; }
  now() { return this.rooms.clock(); }

  /** Beim Start: Archiv laden und nachholen, was während einer Pause des Servers zu Ende ging. */
  open() {
    return this.open_ = (async () => {
      if (this.dir) { await mkdir(this.dir, { recursive: true }); for (const f of await readdir(this.dir)) { const m = /^(\d+)\.json$/.exec(f); if (m) try { this.past.set(+m[1], this.clean(JSON.parse(await readFile(path.join(this.dir, f), 'utf8')), +m[1])); } catch (e) { this.log('Saisonarchiv unlesbar', f, e.message); this.empty.add(+m[1]); } } }      // unlesbar: nicht überschreiben
      await this.profiles.ready; this.cal = calendar(this.now()); await this.shelve(); this.ready = true;
    })().catch(e => this.log('Saison laden', e.message));
  }
  clean(d, n) { const rows = l => (Array.isArray(l) ? l : []).filter(q => PID.test(q?.[0])).slice(0, TOP).map(q => [q[0], num(q[1]), num(q[2])]); return { n, players: num(d.players), at: num(d.at), top: Object.fromEntries(['xp', ...RANKED].map(k => [k, rows(d.top?.[k])])) }; }

  /** Vom Server-Takt aufgerufen. Tut nur an einer Tagesgrenze etwas. */
  tick() {
    if (!this.ready || this.busy) return; const t = this.now(), c = calendar(t), old = this.cal; if (c.day <= old.day) return; this.cal = c; this.log(c.n > old.n ? `Saison ${c.n} beginnt` : c.week > old.week ? 'Neue Woche der Saison' : 'Neuer Tag der Saison');
    this.busy = (async () => { if (c.n > old.n) await this.shelve(); for (const m of [...this.rooms.tokens.values()]) if (m.send) this.rooms.tell(m); })().catch(e => this.log('Saisonwechsel', e.message)).finally(() => { this.busy = null; });
  }
  /** Alle beendeten Saisons ohne Archiv nachtragen. Rangplätze kennt nur, wer beim Wechsel dabei war: für weiter zurückliegende Saisons gibt es nur den Saisonfortschritt. */
  async shelve() {
    const cur = this.cal.n; for (let n = 1; n < cur; n++) {
      if (this.past.has(n) || this.empty.has(n)) continue; await Promise.allSettled([...this.profiles.busy]); const board = this.profiles.board, l = [];
      for (const [pid, f] of this.profiles.faces) { const xp = f.s.n === n ? f.s.xp : f.past.find(q => q.n === n)?.xp || 0; if (xp) l.push([pid, xp, stepOf(xp)]); } if (!l.length) { this.empty.add(n); continue; }
      const e = { n, at: this.now(), players: l.length, top: { xp: l.filter(q => !board.banned.has(q[0])).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, TOP) } }; for (const m of RANKED) e.top[m] = n === cur - 1 ? board.list(m).slice(0, TOP).map(q => [q.id, q.r[m].p, rankCode(q.r[m])]) : [];
      if (this.dir) await save(path.join(this.dir, n + '.json'), JSON.stringify(e)); this.past.set(n, e); this.log(`Saison ${n} archiviert, ${l.length} Spieler`);
    }
  }

  handle(c, d) {
    if (!this.rooms.social.allow(c, 'season')) return c.send?.('err', 'Das ging etwas zu schnell. Bitte kurz warten.');
    if (d.a === 'take') return void this.profiles.redeem(c.pid, d.step === 'all' ? 'all' : d.step).then(p => { for (const o of this.rooms.tokens.values()) if (o.send && o.pid === c.pid) this.rooms.take(o, p); c.send?.('season', { a: 'took', n: p.view.s.n, l: p.took }); if (c.room && !c.room.match) this.rooms.push(c.room); }, () => c.send?.('err', 'Die Belohnung konnte nicht gespeichert werden. Bitte versuche es gleich noch einmal.'));
    if (d.a === 'past') c.send?.('season', this.archive(c.pid, d.n));
  }
  /** Eine vergangene Saison, ohne Angabe die letzte */
  archive(own, want) {
    const list = [...this.past.keys()].sort((a, b) => b - a), n = this.past.has(want) ? want : list[0], e = this.past.get(n), f = this.profiles.faces, row = ([pid, v, w]) => ({ ...this.rooms.social.face(pid), v, w, me: pid === own ? 1 : 0 });
    return { a: 'past', list, ...(e ? { n, name: seasonName(n), from: EPOCH + (n - 1) * LENGTH, to: EPOCH + n * LENGTH, players: e.players, top: Object.fromEntries(Object.entries(e.top).map(([k, l]) => [k, l.filter(q => f.has(q[0])).map(row)])) } : {}) };
  }
  /** Profil gelöscht: auch aus dem Archiv nehmen */
  wipe(c) { for (const e of this.past.values()) { let hit = 0; for (const k in e.top) { const l = e.top[k].filter(q => q[0] !== c.pid); if (l.length < e.top[k].length) { e.top[k] = l; hit = 1; } } if (hit && this.dir) this.saving = (this.saving || Promise.resolve()).then(() => save(path.join(this.dir, e.n + '.json'), JSON.stringify(e))).catch(x => this.log('Saisonarchiv', x.message)); } }
  report() { return { nr: this.cal?.n || 0, tage: this.cal ? Math.ceil((this.cal.to - this.now()) / 864e5) : 0, archiv: this.past.size }; }
  async flush() { await this.open_; await this.busy; await this.saving; }
}
