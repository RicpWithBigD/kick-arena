// Spielerprofile: Name, Statistik und Verlauf der Online-Matches, dauerhaft auf der Festplatte (je Profil eine Datei).
// Es gibt kein Konto und kein Passwort. Der Browser besitzt einen zufälligen Schlüssel, gespeichert wird davon nur der Fingerabdruck:
// Wer die Dateien liest, kann sich damit nicht als jemand anderes ausgeben. Ergebnisse schreibt allein rooms.js aus dem eigenen Match, nie der Browser.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { cleanStats, addResult } from '../shared/stats.js';

const KEY = /^[0-9a-f]{48}$/, LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', CACHE = 3000;
const wait = ms => new Promise(r => setTimeout(r, ms));

export class Profiles {
  /** dir: Ordner für die Dateien, ohne Angabe nur im Arbeitsspeicher (Tests). keep: Überstehen die Dateien ein Update des Servers? Der Browser zeigt sonst einen Hinweis. */
  constructor({ dir = null, keep = false, linkMs = 600000, log = console.error } = {}) { Object.assign(this, { dir, keep, linkMs, log, cache: new Map(), jobs: new Map(), links: new Map() }); }

  static newKey() { return randomBytes(24).toString('hex'); }
  static id(key) { return KEY.test(key) ? createHash('sha256').update(key).digest('hex').slice(0, 32) : null; }
  file(id) { return path.join(this.dir, id.slice(0, 2), id + '.json'); }

  /** Alles zu einem Profil läuft nacheinander, damit zwei Ergebnisse sich nie überschreiben. */
  queue(id, job) { const p = (this.jobs.get(id) || Promise.resolve()).then(job); const end = p.catch(e => this.log('Profil', id.slice(0, 6), e.message)).then(() => { if (this.jobs.get(id) === end) this.jobs.delete(id); }); this.jobs.set(id, end); return p; }

  async read(id) {
    let p = this.cache.get(id); if (p) { this.cache.delete(id); this.cache.set(id, p); return p; } let raw = null;
    if (this.dir) try { raw = JSON.parse(await readFile(this.file(id), 'utf8')); } catch (e) {
      if (e instanceof SyntaxError) { this.log('Profil beschädigt, wird beiseitegelegt:', id.slice(0, 6)); await rename(this.file(id), this.file(id) + '.defekt').catch(() => {}); } else if (e.code !== 'ENOENT') throw e;      // Lesefehler: lieber nichts anzeigen, als mit leeren Werten zu überschreiben
    }
    p = { name: typeof raw?.name === 'string' ? raw.name.slice(0, 12) : '', since: Number(raw?.since) || 0, ...cleanStats(raw) }; this.cache.set(id, p);
    if (this.cache.size > CACHE) for (const k of this.cache.keys()) if (k !== id && !this.jobs.has(k)) { this.cache.delete(k); break; }
    return p;
  }
  /** Erst vollständig daneben schreiben, dann umbenennen: Ein Absturz hinterlässt nie eine halbe Datei. */
  async write(id, p) {
    if (!this.dir) return; const f = this.file(id), tmp = f + '.neu'; await mkdir(path.dirname(f), { recursive: true }); await writeFile(tmp, JSON.stringify(p));
    for (let n = 0; ; n++) try { await rename(tmp, f); return; } catch (e) { if (n > 4) throw e; await wait(60 * (n + 1)); }      // Virenscanner oder Cloud-Abgleich halten die Datei unter Windows kurz fest
  }

  /** Das eigene Profil, wie es der Browser bekommt. */
  view(p) { return { name: p.name, since: p.since, xp: p.xp, m: p.m, hist: p.hist, keep: this.keep ? 1 : 0 }; }
  load(id) { return this.queue(id, async () => this.view(await this.read(id))); }
  /** Ergebnis eines Matches eintragen (Aufbau: addResult in shared/stats.js). Ein Profil entsteht erst mit dem ersten Ergebnis. */
  record(id, name, result) { return this.queue(id, async () => { const p = await this.read(id); p.name = name; p.since ||= result.t; const xp = addResult(p, result); try { await this.write(id, p); } catch (e) { this.log('Profil nicht gespeichert', id.slice(0, 6), e.message); } return { ...this.view(p), gain: xp }; }); }
  remove(id) { return this.queue(id, async () => { this.cache.delete(id); if (this.dir) await rm(this.file(id), { force: true }); }); }

  /** Einmaliger Code, mit dem ein zweites Gerät dasselbe Profil übernimmt. */
  link(key) { const now = Date.now(); for (const [c, l] of this.links) if (l.until < now || l.key === key) this.links.delete(c); if (this.links.size > 2000) return null; const code = Array.from({ length: 8 }, () => LETTERS[randomInt(32)]).join(''); this.links.set(code, { key, until: now + this.linkMs }); return { code, ms: this.linkMs }; }
  claim(code) { const c = String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8), l = this.links.get(c); this.links.delete(c); return l && l.until >= Date.now() ? l.key : null; }

  /** Vor dem Beenden: alles Angefangene fertig schreiben. */
  async flush() { while (this.jobs.size) await Promise.all(this.jobs.values()); }
}
