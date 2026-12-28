// Beziehungen zwischen Spielern: Freunde, Anfragen, Blockierungen, zuletzt getroffene Spieler. Nur Regeln und Speicherung; wer online ist, einlädt oder eine Gruppe bildet, regelt social.js.
// Spieler sind Profile (pid aus server/profiles.js), eine zweite Anmeldung gibt es nicht.
// Speicherung: Jede Änderung ist genau eine Zeile in log.jsonl, auch wenn sie zwei Spieler betrifft. Ein Absturz kann eine Freundschaft deshalb nie nur auf einer Seite hinterlassen.
// Beim Start und einmal am Tag wird alles in stand.json zusammengefasst. Zeilen tragen Nummern: Was schon im Stand steckt, zählt nicht doppelt.
import { mkdir, open, readFile, readdir, rename, rm } from 'node:fs/promises';
import { gunzip, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import path from 'node:path';
import { cleanLook } from '../shared/roster.js';

export const MAX = { friends: 100, out: 30, in: 50, blocks: 200, met: 24 };
const DAY = 864e5, STALE = 60 * DAY, COOL = 7 * DAY, BACKUPS = 14, PID = /^[0-9a-f]{32}$/, pack = promisify(gzip), unpack = promisify(gunzip);      // STALE: so lange gelten offene Anfragen · COOL: Pause nach einer Ablehnung
const wait = ms => new Promise(r => setTimeout(r, ms)), num = v => (Number.isFinite(v) ? v : 0), title = v => String(v ?? '').replace(/[\u0000-\u001f\u007f<>&"]/g, '').trim().slice(0, 12);
/** f: Freunde seit · o: gesendete Anfragen · i: erhaltene (ergibt sich aus o der anderen) · b: blockiert · no: abgelehnte Absender · met: zuletzt getroffen */
const person = () => ({ name: '', look: null, seen: 0, f: new Map(), o: new Map(), i: new Map(), b: new Map(), no: new Map(), met: [] });
const NONE = Object.freeze(person());

/** Vollständig und bis auf die Platte geschrieben, erst dann an die richtige Stelle. */
async function safe(f, data) {
  const h = await open(f + '.neu', 'w'); try { await h.writeFile(data); await h.sync(); } finally { await h.close(); }
  for (let n = 0; ; n++) try { await rename(f + '.neu', f); return; } catch (e) { if (n > 4) throw e; await wait(60 * (n + 1)); }
}

export class Friends {
  /** dir: Ordner, ohne Angabe nur im Arbeitsspeicher (Tests) */
  constructor({ dir = null, log = console.error, now = Date.now } = {}) { Object.assign(this, { dir, log, now, people: new Map(), n: 0, lines: [], loaded: !dir, ready: Promise.resolve(), busy: null, due: 0 }); }
  of(pid) { return this.people.get(pid) || NONE; }
  get(pid) { let p = this.people.get(pid); if (!p) this.people.set(pid, p = person()); return p; }

  // ---------- Regeln: liefern einen Hinweis oder '' ----------
  friends(a, b) { return this.of(a).f.has(b); }
  /** Hat einer von beiden den anderen blockiert? */
  barred(a, b) { return this.of(a).b.has(b) || this.of(b).b.has(a); }
  /** Anfragen, die a sehen soll. Wer blockiert ist, erfährt davon nichts: Seine Anfrage bleibt für ihn einfach offen. */
  inbox(a) { const p = this.of(a); return [...p.i].filter(([b]) => !p.b.has(b)); }

  /** Anfrage von a an b. Hat b schon a gefragt, sind beide sofort befreundet; gleichzeitige Anfragen treffen sich also. */
  ask(a, b) {
    const A = this.of(a), B = this.of(b), t = this.now(); if (a === b) return 'Das bist du selbst'; if (A.f.has(b)) return 'Ihr seid schon befreundet'; if (A.b.has(b)) return 'Diesen Spieler hast du blockiert'; if (A.i.has(b)) return this.accept(a, b);
    if (A.o.has(b)) return 'Deine Anfrage ist schon unterwegs'; if (A.f.size >= MAX.friends) return `Deine Freundesliste ist voll (${MAX.friends})`; if (A.o.size >= MAX.out) return 'Du hast zu viele offene Anfragen. Zieh erst eine zurück.';
    if (B.f.size >= MAX.friends) return 'Die Freundesliste dieses Spielers ist voll'; if (t - (B.no.get(a) ?? -Infinity) < COOL) return 'Dieser Spieler möchte gerade keine Anfrage von dir'; if (this.inbox(b).length >= MAX.in && !B.b.has(a)) return 'Dieser Spieler hat gerade zu viele offene Anfragen';
    this.put('ask', t, a, b); return '';
  }
  accept(a, b) {
    const A = this.of(a), B = this.of(b); if (A.f.has(b)) return ''; if (!A.i.has(b) || A.b.has(b)) return 'Diese Anfrage gibt es nicht mehr'; if (A.f.size >= MAX.friends) return `Deine Freundesliste ist voll (${MAX.friends})`; if (B.f.size >= MAX.friends) return 'Die Freundesliste dieses Spielers ist voll';
    this.put('yes', this.now(), a, b); return '';
  }
  decline(a, b) { if (this.of(a).i.has(b)) this.put('no', this.now(), a, b); return ''; }
  withdraw(a, b) { if (this.of(a).o.has(b)) this.put('drop', this.now(), a, b); return ''; }
  part(a, b) { if (this.of(a).f.has(b)) this.put('end', this.now(), a, b); return ''; }
  block(a, b) { if (a === b) return 'Das bist du selbst'; if (this.of(a).b.has(b)) return ''; if (this.of(a).b.size >= MAX.blocks) return 'Du hast schon sehr viele Spieler blockiert'; this.put('block', this.now(), a, b); return ''; }
  unblock(a, b) { if (this.of(a).b.has(b)) this.put('free', this.now(), a, b); return ''; }
  /** Name und Aussehen für Listen, in denen jemand gerade nicht da ist. Nur für Spieler, die hier schon vorkommen. */
  face(a, name, look) { const p = this.people.get(a); if (p && name && (p.name !== name || String(p.look) !== String(look))) this.put('who', this.now(), a, name, look); }
  seen(a) { if (this.of(a).f.size) this.put('seen', this.now(), a); }
  /** Gemeinsames Match: jeder merkt sich die anderen. list: [{ pid, name, look, team }] */
  meet(mode, kind, list) { const l = list.filter((e, i) => list.findIndex(o => o.pid === e.pid) === i); if (l.length > 1) this.put('met', this.now(), mode, kind, l.map(e => [e.pid, e.team])); for (const e of l) this.face(e.pid, e.name, e.look); }
  erase(a) { if (this.people.has(a)) this.put('gone', this.now(), a); }

  // ---------- Änderungen ----------
  put(...op) { if (!this.loaded) return; this.apply(op); this.lines.push(JSON.stringify([++this.n, ...op])); this.write(); }
  /** Eine Änderung ausführen, beim Spielen wie beim Nachholen nach einem Neustart. Doppelt ausgeführt ändert sich nichts. */
  apply([k, t, a, b, c]) {
    const cut = (x, y) => { const X = this.people.get(x), Y = this.people.get(y); X?.o.delete(y); X?.i.delete(y); Y?.o.delete(x); Y?.i.delete(x); };
    if (k === 'who') Object.assign(this.get(a), { name: title(b), look: cleanLook(c) });
    else if (k === 'ask') { this.get(a).o.set(b, t); this.get(b).i.set(a, t); this.get(a).no.delete(b); }
    else if (k === 'drop') { this.get(a).o.delete(b); this.get(b).i.delete(a); }
    else if (k === 'no') { cut(a, b); this.get(a).no.set(b, t); }
    else if (k === 'yes') { cut(a, b); this.get(a).f.set(b, t); this.get(b).f.set(a, t); this.get(a).no.delete(b); this.get(b).no.delete(a); }
    else if (k === 'end') { this.get(a).f.delete(b); this.get(b).f.delete(a); }
    else if (k === 'block') { cut(a, b); this.get(a).f.delete(b); this.get(b).f.delete(a); this.get(a).b.set(b, t); }
    else if (k === 'free') this.get(a).b.delete(b);
    else if (k === 'seen') this.get(a).seen = t;
    else if (k === 'met') { for (const [x, tx] of c) { const p = this.get(x); for (const [y, ty] of c) if (y !== x) p.met = [[y, t, a, b, tx === ty ? 1 : 0], ...p.met.filter(m => m[0] !== y)].slice(0, MAX.met); } }
    else if (k === 'gone') {      // Blockierungen bleiben: Sonst könnte sich jemand durch Löschen des Profils davon befreien
      this.people.delete(a); for (const p of this.people.values()) { for (const l of [p.f, p.o, p.i]) l.delete(a); if (p.met.some(m => m[0] === a)) p.met = p.met.filter(m => m[0] !== a); } }
  }

  // ---------- Speicherung ----------
  /** Zeilen der Reihe nach anhängen. Klappt es nicht (Platte voll, gesperrt), bleiben sie im Speicher und werden erneut versucht.
   *  Danach beginnt der nächste Versuch auf einer neuen Zeile, weil von der letzten schon ein Stück dastehen kann (torn). */
  write() {
    if (!this.dir) { this.lines.length = 0; return; } if (this.busy) return;
    this.busy = (async () => {
      let bad = 0; while (this.lines.length && bad < 5) { const l = this.lines.splice(0); try { this.file ??= await open(path.join(this.dir, 'log.jsonl'), 'a'); await this.file.appendFile((this.torn ? '\n' : '') + l.join('\n') + '\n'); await this.file.datasync(); bad = 0; this.torn = false; } catch (e) { this.torn = true; this.lines.unshift(...l); bad++; this.log('Freunde nicht gespeichert', e.message); await wait(200 * bad); } }
      this.busy = null; if (this.lines.length) { clearTimeout(this.again); this.again = setTimeout(() => this.write(), 5000); this.again.unref(); }
    })();
  }
  open() {
    if (!this.dir) return this.ready;
    return this.ready = (async () => {
      await mkdir(this.dir, { recursive: true }); const at = f => path.join(this.dir, f); let from = 0;
      const raw = await readFile(at('stand.json'), 'utf8').catch(e => { if (e.code === 'ENOENT') return null; throw e; }); if (raw !== null) try { from = this.restore(JSON.parse(raw)); } catch (e) { this.log('Freunde: Stand beschädigt, die letzte Sicherung wird benutzt', e.message); await rename(at('stand.json'), at('stand.json.defekt')).catch(() => {}); from = await this.rescue(); }
      let skip = 0; const text = await readFile(at('log.jsonl'), 'utf8').catch(e => { if (e.code === 'ENOENT') return ''; throw e; });
      for (const l of text.split('\n')) if (l) try { const [n, ...op] = JSON.parse(l); if (n > from) { this.apply(op); from = n; } } catch { skip++; }      // die letzte Zeile kann beim Absturz abgeschnitten sein
      if (skip) this.log('Freunde: unvollständige Zeilen übersprungen', skip); this.n = from;
      await this.compact(); this.loaded = true; if (this.people.size) this.log(`Freunde geladen: ${this.people.size} Spieler`);
      this.timer = setInterval(() => this.compact().catch(e => this.log('Freunde zusammenfassen', e.message)), DAY / 4); this.timer.unref();
    })().catch(e => { this.log('Freunde laden', e.message); this.fault = e; });      // lieber gar nicht anbieten als mit leerem Stand die Datei überschreiben
  }
  /** Alles in eine Datei fassen und das Protokoll leeren. Stirbt der Server dazwischen, überspringt der nächste Start die schon enthaltenen Zeilen. */
  async compact(day = new Date(this.now()).toISOString().slice(0, 10)) {
    while (this.busy) await this.busy; let free; this.busy = new Promise(r => { free = r; });
    try {
      this.tidy(); const had = this.lines.length, text = JSON.stringify(this.dump()), log = path.join(this.dir, 'log.jsonl'); await safe(path.join(this.dir, 'stand.json'), text); this.lines.splice(0, had); const h = this.file; this.file = null; await h?.close(); await (await open(log, 'w')).close(); this.torn = false;
      const dir = path.join(this.dir, 'sicherung'); await mkdir(dir, { recursive: true }); const old = (await readdir(dir)).filter(f => /^\d{4}-\d\d-\d\d\.json\.gz$/.test(f)).sort().reverse(); if (this.people.size && !old.includes(day + '.json.gz')) { await safe(path.join(dir, day + '.json.gz'), await pack(text)); for (const f of old.slice(BACKUPS - 1)) await rm(path.join(dir, f), { force: true }); }
    } finally { this.busy = null; free(); if (this.lines.length) this.write(); }
  }
  async rescue() { const dir = path.join(this.dir, 'sicherung'); for (const f of (await readdir(dir).catch(() => [])).filter(f => f.endsWith('.json.gz')).sort().reverse()) try { return this.restore(JSON.parse(await unpack(await readFile(path.join(dir, f))))); } catch { /* nächste */ } return 0; }
  dump() { return { v: 1, n: this.n, people: Object.fromEntries([...this.people].map(([id, p]) => [id, { name: p.name, look: p.look, seen: p.seen, f: [...p.f], o: [...p.o], b: [...p.b], no: [...p.no], met: p.met }])) }; }
  /** Gespeicherten Stand übernehmen. Ungültiges fällt weg, eine Freundschaft muss auf beiden Seiten stehen. */
  restore(d) {
    if (d?.v !== 1 || !d.people || typeof d.people !== 'object') throw new Error('unbekanntes Format'); this.people.clear();
    const map = l => new Map((Array.isArray(l) ? l : []).filter(e => PID.test(e?.[0])).map(([k, t]) => [k, num(t)]));
    for (const [id, p] of Object.entries(d.people)) if (PID.test(id) && p) this.people.set(id, { ...person(), name: title(p.name), look: cleanLook(p.look), seen: num(p.seen), f: map(p.f), o: map(p.o), b: map(p.b), no: map(p.no), met: (Array.isArray(p.met) ? p.met : []).filter(m => PID.test(m?.[0])).slice(0, MAX.met).map(m => [m[0], num(m[1]), String(m[2]).slice(0, 5), String(m[3]).slice(0, 6), m[4] ? 1 : 0]) });
    for (const [a, p] of this.people) { for (const b of p.f.keys()) if (a === b || !this.of(b).f.has(a)) p.f.delete(b); for (const [b, t] of p.o) { const q = this.people.get(b); if (q && a !== b && !p.f.has(b)) q.i.set(a, t); else p.o.delete(b); } }
    return num(d.n);
  }
  /** Abgelaufene Anfragen und Spieler ohne jede Verbindung entfernen. */
  tidy() {
    const t = this.now(); for (const [a, p] of this.people) { for (const [b, s] of p.o) if (t - s > STALE) { p.o.delete(b); this.people.get(b)?.i.delete(a); } for (const [b, s] of p.no) if (t - s > COOL) p.no.delete(b); p.met = p.met.filter(m => t - m[1] < STALE); }
    const used = new Set(); for (const p of this.people.values()) for (const l of [p.f.keys(), p.o.keys(), p.b.keys(), p.met.map(m => m[0])]) for (const b of l) used.add(b); for (const [a, p] of this.people) if (!used.has(a) && !p.f.size && !p.o.size && !p.i.size && !p.b.size && !p.met.length && !p.no.size) this.people.delete(a);
  }
  async flush() { await this.ready; clearInterval(this.timer); clearTimeout(this.again); for (let n = 0; n < 3 && (this.busy || this.lines.length); n++) { this.write(); await this.busy; } await this.file?.close().catch(() => {}); this.file = null; }
}
