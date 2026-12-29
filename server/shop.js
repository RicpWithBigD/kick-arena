// Shop am Server: Käufe entgegennehmen und Ausrüstung speichern. Was etwas kostet und wer was besitzt, steht in shared/shop.js und im Profil (server/profiles.js); der Browser fragt nur.
import { NO, WARE } from '../shared/shop.js';

const PAUSE = 400;      // so lange nach der letzten Änderung wird gewartet: Wer durch Trikots blättert, löst nicht jedes Mal ein Speichern aus

export class Shop {
  constructor(rooms, { log = console.error } = {}) { Object.assign(this, { rooms, log, wait: new Map(), n: 0 }); }
  get profiles() { return this.rooms.profiles; }
  mates(pid) { return [...this.rooms.tokens.values()].filter(o => o.send && o.pid === pid); }

  handle(c, d) {
    if (d.a !== 'buy') return; if (!this.rooms.social.allow(c, 'shop')) return c.send?.('shop', { a: 'no', id: '', text: 'Das ging etwas zu schnell. Bitte kurz warten.' });
    const id = typeof d.id === 'string' ? d.id.slice(0, 16) : '', no = text => c.send?.('shop', { a: 'no', id, text });
    this.profiles.buy(c.pid, id, d.cost).then(p => {
      if (p.no) { if (p.no !== 'none') this.rooms.take(c, p); return no(p.no === 'name' ? 'Gib dir zuerst im Profil einen Namen. Dann werden Münzen und Einkäufe gespeichert.' : NO[p.no]); }
      this.n++; for (const o of this.mates(c.pid)) this.rooms.take(o, p); c.send?.('shop', { a: 'got', id, cost: WARE.get(id).cost, b: p.view.coins.b }); if (c.room && !c.room.match) this.rooms.push(c.room);
    }, () => no('Der Kauf konnte nicht gespeichert werden. Es wurde nichts abgezogen.'));
  }

  /** Ausrüstung einer Verbindung ins Profil übernehmen, sobald kurz Ruhe ist. */
  keep(c) { if (!c.look) return; const w = this.wait.get(c.pid); clearTimeout(w?.timer); const e = { c, timer: setTimeout(() => this.store(c.pid), PAUSE) }; e.timer.unref?.(); this.wait.set(c.pid, e); }
  async store(pid) {
    const w = this.wait.get(pid); if (!w) return; clearTimeout(w.timer); this.wait.delete(pid); const { c } = w; if (c.pid !== pid) return; const gear = { look: c.look, kit: c.kit, nr: c.nr };
    try {
      const was = this.profiles.faces.get(pid)?.eq || 0, at = await this.profiles.outfit(pid, gear); if (!at) return; c.worn = [pid, at]; c.send?.('gear', { at }); if (at === was) return;
      const l = this.mates(pid).filter(o => o !== c); if (l.length) { const p = await this.profiles.card(pid); for (const o of l) { const g = p.view.gear; if (!o.room?.match) Object.assign(o, { look: g.look, kit: g.kit, nr: g.nr }); this.rooms.take(o, p); } }      // andere offene Geräte ziehen mit um
    } catch { c.send?.('err', 'Deine Ausrüstung konnte nicht gespeichert werden. Bitte versuche es gleich noch einmal.'); }
  }
  async flush() { await Promise.all([...this.wait.keys()].map(pid => this.store(pid))); }
}
