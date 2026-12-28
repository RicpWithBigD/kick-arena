// Gemeinsame Speicherung für Freunde (friends.js) und Nachrichten (messages.js): Jede Änderung ist genau eine Zeile in log.jsonl, auch wenn sie mehrere Spieler betrifft. Ein Absturz kann sie deshalb nie nur halb hinterlassen.
// Beim Start und einmal am Tag wird alles in stand.json zusammengefasst. Zeilen tragen Nummern: Was schon im Stand steckt, zählt nicht doppelt.
// Wer erbt, liefert apply(Änderung), dump(), restore(Stand) → letzte Nummer, tidy() und size.
import { mkdir, open, readFile, readdir, rename, rm } from 'node:fs/promises';
import { gunzip, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import path from 'node:path';

export const DAY = 864e5, PID = /^[0-9a-f]{32}$/, num = v => (Number.isFinite(v) ? v : 0);
const pack = promisify(gzip), unpack = promisify(gunzip), wait = ms => new Promise(r => setTimeout(r, ms)), BIG = 20000;      // BIG: nach so vielen Zeilen wird sofort zusammengefasst

/** Vollständig und bis auf die Platte geschrieben, erst dann an die richtige Stelle. */
async function safe(f, data) {
  const h = await open(f + '.neu', 'w'); try { await h.writeFile(data); await h.sync(); } finally { await h.close(); }
  for (let n = 0; ; n++) try { await rename(f + '.neu', f); return; } catch (e) { if (n > 4) throw e; await wait(60 * (n + 1)); }
}

export class Ledger {
  /** dir: Ordner, ohne Angabe nur im Arbeitsspeicher (Tests) · title: Name in Meldungen · backups: so viele Tage bleiben Sicherungen */
  constructor({ dir = null, log = console.error, now = Date.now } = {}, title, backups) { Object.assign(this, { dir, log, now, title, backups, n: 0, done: 0, grown: 0, lines: [], waiting: [], loaded: !dir, ready: Promise.resolve(), busy: null }); }

  put(...op) { if (!this.loaded) return; this.apply(op); this.lines.push(JSON.stringify([++this.n, ...op])); this.grown++; this.write(); }
  /** Fertig, sobald alles bis hierher auf der Platte steht. */
  saved() { return !this.dir || this.done >= this.n ? Promise.resolve() : new Promise(ok => this.waiting.push([this.n, ok])); }
  mark() { this.done = this.n - this.lines.length; this.waiting = this.waiting.filter(([n, ok]) => n > this.done || ok()); }

  /** Zeilen der Reihe nach anhängen. Klappt es nicht (Platte voll, gesperrt), bleiben sie im Speicher und werden erneut versucht.
   *  Danach beginnt der nächste Versuch auf einer neuen Zeile, weil von der letzten schon ein Stück dastehen kann (torn). */
  write() {
    if (!this.dir) { this.lines.length = 0; return; } if (this.busy) return;
    this.busy = (async () => {
      let bad = 0; while (this.lines.length && bad < 5) { const l = this.lines.splice(0); try { this.file ??= await open(path.join(this.dir, 'log.jsonl'), 'a'); await this.file.appendFile((this.torn ? '\n' : '') + l.join('\n') + '\n'); await this.file.datasync(); bad = 0; this.torn = false; this.mark(); } catch (e) { this.torn = true; this.lines.unshift(...l); bad++; this.log(`${this.title} nicht gespeichert`, e.message); await wait(200 * bad); } }
      this.busy = null; if (this.lines.length) { clearTimeout(this.again); this.again = setTimeout(() => this.write(), 5000); this.again.unref(); } else if (this.grown > BIG && !this.shut) this.compact().catch(e => this.log(`${this.title} zusammenfassen`, e.message));
    })();
  }
  /** Stand und Protokoll lesen, ohne etwas zu ändern (look: Werkzeuge lesen neben dem laufenden Server mit). */
  async load(look = false) {
    const at = f => path.join(this.dir, f); let from = 0;
    const raw = await readFile(at('stand.json'), 'utf8').catch(e => { if (e.code === 'ENOENT') return null; throw e; }); if (raw !== null) try { from = this.restore(JSON.parse(raw)); } catch (e) { this.log(`${this.title}: Stand beschädigt, die letzte Sicherung wird benutzt`, e.message); if (!look) await rename(at('stand.json'), at('stand.json.defekt')).catch(() => {}); from = await this.rescue(); }
    let skip = 0; const text = await readFile(at('log.jsonl'), 'utf8').catch(e => { if (e.code === 'ENOENT') return ''; throw e; });
    for (const l of text.split('\n')) if (l) try { const [n, ...op] = JSON.parse(l); if (n > from) { this.apply(op); from = n; } } catch { skip++; }      // die letzte Zeile kann beim Absturz abgeschnitten sein
    if (skip) this.log(`${this.title}: unvollständige Zeilen übersprungen`, skip); this.n = this.done = from;
  }
  open() {
    if (!this.dir) return this.ready;
    return this.ready = (async () => {
      await mkdir(this.dir, { recursive: true }); await this.load(); await this.compact(); this.loaded = true; if (this.size) this.log(`${this.title} geladen: ${this.size}`);
      this.timer = setInterval(() => this.compact().catch(e => this.log(`${this.title} zusammenfassen`, e.message)), DAY / 4); this.timer.unref();
    })().catch(e => { this.log(`${this.title} laden`, e.message); this.fault = e; });      // lieber gar nicht anbieten als mit leerem Stand die Datei überschreiben
  }
  /** Alles in eine Datei fassen und das Protokoll leeren. Stirbt der Server dazwischen, überspringt der nächste Start die schon enthaltenen Zeilen. */
  async compact(day = new Date(this.now()).toISOString().slice(0, 10)) {
    while (this.busy) await this.busy; let free; this.busy = new Promise(r => { free = r; });
    try {
      this.tidy(); const had = this.lines.length, text = JSON.stringify(this.dump()), log = path.join(this.dir, 'log.jsonl'); await safe(path.join(this.dir, 'stand.json'), text); this.lines.splice(0, had); this.grown = this.lines.length; this.mark(); const h = this.file; this.file = null; await h?.close(); await (await open(log, 'w')).close(); this.torn = false;
      const dir = path.join(this.dir, 'sicherung'); await mkdir(dir, { recursive: true }); const old = (await readdir(dir)).filter(f => /^\d{4}-\d\d-\d\d\.json\.gz$/.test(f)).sort().reverse(); if (this.size && !old.includes(day + '.json.gz')) { await safe(path.join(dir, day + '.json.gz'), await pack(text)); for (const f of old.slice(this.backups - 1)) await rm(path.join(dir, f), { force: true }); }
    } finally { this.busy = null; free(); if (this.lines.length) this.write(); }
  }
  async rescue() { const dir = path.join(this.dir, 'sicherung'); for (const f of (await readdir(dir).catch(() => [])).filter(f => f.endsWith('.json.gz')).sort().reverse()) try { return this.restore(JSON.parse(await unpack(await readFile(path.join(dir, f))))); } catch { /* nächste */ } return 0; }
  async flush() { this.shut = true; await this.ready; clearInterval(this.timer); clearTimeout(this.again); for (let n = 0; n < 3 && (this.busy || this.lines.length); n++) { this.write(); await this.busy; } await this.file?.close().catch(() => {}); this.file = null; }
}
