// Spielerprofile: Name, Statistik, XP, Bewertung und Verlauf der Online-Matches, dauerhaft auf der Festplatte (je Profil eine Datei).
// Angemeldet ist, wer einen Namen hat (register): Ab dann liegt das Profil auf der Platte und ist über die Spieler-ID zu finden, auch offline und ohne ein einziges Match.
// Drei Kennungen: Spieler-ID (tag, öffentlich, dauerhaft), interne Kennung (id, Fingerabdruck des Schlüssels, Dateiname) und die Marke einer Verbindung (token in rooms.js, nur für den Wiedereinstieg).
// Es gibt kein Konto und kein Passwort. Der Browser besitzt einen zufälligen Schlüssel, gespeichert wird davon nur der Fingerabdruck:
// Wer die Dateien liest, kann sich damit nicht als jemand anderes ausgeben. Ergebnisse schreibt allein rooms.js aus dem eigenen Match, nie der Browser.
// Ein Match steht vor dem Buchen im Journal (Ordner .journal). Stürzt der Server mittendrin ab, wird es beim Start nachgeholt; die Matchnummer im Profil verhindert, dass es doppelt zählt.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename, rm, statfs } from 'node:fs/promises';
import { gunzip, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import path from 'node:path';
import { RANKED, cleanProgress, applyCareer, applyCup, applyResult, applyTraining, titleOpen } from '../shared/progress.js';
import { GROUPS, levelOf, total } from '../shared/stats.js';
import { cleanLook } from '../shared/roster.js';
import { cleanKit, cleanNumber } from '../shared/kits.js';
import { buy, pay } from '../shared/shop.js';
import { advance, fitKit, fitLook, roll, take } from '../shared/season.js';
import { careerView } from '../shared/career.js';
import { cleanName } from '../shared/names.js';
import { Board } from './board.js';

const TAG = /^[A-HJ-NP-Z2-9]{3}(-[A-HJ-NP-Z2-9]{3}){2}$/, KEY = /^[0-9a-f]{48}$/, FILE = /^([0-9a-f]{32})\.json$/, LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', CACHE = 3000, BACKUPS = 14, TIGHT = 40 << 20;      // TIGHT: Ist weniger frei, gibt es keine neuen Spieler und keine neue Sicherung mehr, damit der Fortschritt der vorhandenen weiter gespeichert werden kann
const wait = ms => new Promise(r => setTimeout(r, ms)), pack = promisify(gzip), unpack = promisify(gunzip), names = d => readdir(d).catch(() => []);

/** Erst vollständig daneben schreiben, dann umbenennen: Ein Absturz hinterlässt nie eine halbe Datei. */
export async function save(f, data) {
  const tmp = f + '.neu'; await mkdir(path.dirname(f), { recursive: true }); const h = await open(tmp, 'w'); try { await h.writeFile(data); await h.sync(); } finally { await h.close(); }      // erst wirklich auf der Platte, dann an die richtige Stelle: Fällt der ganze Rechner aus, bliebe sonst eine leere Datei zurück
  for (let n = 0; ; n++) try { await rename(tmp, f); return; } catch (e) { if (n > 9) throw e; await wait(60 * (n + 1)); }      // Virenscanner oder Cloud-Abgleich halten die Datei unter Windows kurz fest, bei viel Betrieb auch über eine Sekunde
}

export class Profiles {
  /** dir: Ordner für die Dateien, ohne Angabe nur im Arbeitsspeicher (Tests). keep: Überstehen die Dateien ein Update des Servers? Der Browser zeigt sonst einen Hinweis. */
  constructor({ dir = null, keep = false, linkMs = 600000, clock = Date.now, log = console.error } = {}) { Object.assign(this, { dir, keep, linkMs, clock, log, cache: new Map(), jobs: new Map(), links: new Map(), tags: new Map(), owners: new Map(), faces: new Map(), want: new Map(), opening: false, free: null, rev: 0, wiped: new Map(), busy: new Set(), board: new Board(id => this.tag(id)), ready: Promise.resolve() }); }

  static newKey() { return randomBytes(24).toString('hex'); }
  static id(key) { return KEY.test(key) ? createHash('sha256').update(key).digest('hex').slice(0, 32) : null; }
  /** Öffentliche Spieler-ID, z. B. "K7M-2QX-9RT": eindeutig, bleibt gleich und verrät weder Schlüssel noch interne Kennung. Nur diese ID verlässt den Server. */
  tag(id) {
    let t = this.tags.get(id); if (t) return t; for (let n = 0, o; ; n++) { t = this.derive(id, n); o = this.owners.get(t); if (!o || o === id) break; }      // schon vergeben (praktisch nie): die nächste nehmen
    this.tags.set(id, t); this.owners.set(t, id); return t;
  }
  derive(id, n) { const h = createHash('sha256').update('spieler:' + id + (n ? ':' + n : '')).digest(); return Array.from({ length: 9 }, (_, i) => LETTERS[h[i] & 31]).join('').replace(/(...)(?!$)/g, '$1-'); }
  /** Die im Profil gespeicherte ID gilt. Ein Besucher ohne Profil, der zufällig dieselbe hätte, bekommt eine andere. */
  pin(id, t) {
    const o = this.owners.get(t), old = this.tags.get(id); if (!TAG.test(t) || (o === id && old === t)) return this.tag(id); if (o && o !== id) { if (this.faces.has(o)) { this.log('Spieler-ID doppelt gespeichert, neue vergeben', id.slice(0, 6)); return this.tag(id); } this.tags.delete(o); }
    if (old && this.owners.get(old) === id) this.owners.delete(old); this.tags.set(id, t); this.owners.set(t, id); return t;
  }
  /** Besucher ohne Profil und ohne Freunde wieder vergessen */
  untag(id) { const t = this.tags.get(id); this.tags.delete(id); if (this.owners.get(t) === id) this.owners.delete(t); }
  /** Eingetippte oder eingefügte Spieler-ID lesen: Groß- und Kleinschreibung, Striche und Leerzeichen sind egal, Text davor stört nicht. tag: gültige Schreibweise oder '' · like: sieht wie eine ID aus */
  static parse(text) {
    const s = String(text ?? '').slice(0, 60).normalize('NFKC').trim(), up = s.toUpperCase(), P = '([A-HJ-NP-Z2-9]{3})', D = '\\s?[-\u2010-\u2015\u2212]\\s?', split = new RegExp(`(?:^|[^A-Z0-9])${P}${D}${P}${D}${P}(?![A-Z0-9])`).exec(up), m = split || new RegExp(`^${P}${P}${P}$`).exec(up.replace(/[^A-Z0-9]/g, ''));
    return { tag: m ? m.slice(1).join('-') : '', like: m ? !!split || /\d/.test(m[0]) : /^[A-Z0-9]{2,4}([-\u2010-\u2015\u2212][A-Z0-9]{2,4}){2}$/.test(up) || (/^[A-Z0-9]{8,10}$/.test(s) && /\d/.test(s)) };
  }
  /** Interne Kennung zu einer Spieler-ID */
  whois(text) { return this.owners.get(Profiles.parse(text).tag) || null; }
  /** Aussehen und Trikot, wie sie jemand wirklich tragen darf. Alles, was der Server verschickt oder speichert, läuft hier durch: Der Browser kann sich nichts selbst freischalten. */
  fit(id, look) { const f = this.faces.get(id); return fitLook(look, f?.lv || 1, f?.own); }
  fitKit(id, kit) { return fitKit(kit, this.faces.get(id)?.own); }
  /** Öffentliches Gesicht eines Profils für Rangliste, Suche und Freundesliste. Nach jeder Änderung am Profil aufrufen. */
  note(id, p) { this.board.put(id, p); this.pin(id, p.tag); const t = total(p, GROUPS); this.faces.set(id, { name: p.name, look: p.look, lv: levelOf(p.xp).lv, title: p.title, r: Object.fromEntries(RANKED.map(m => [m, { p: p.r[m].p, n: p.r[m].n, w: p.r[m].w, l: p.r[m].l }])), n: t.n, w: t.w, g: t.g, cups: p.cup.w, at: p.hist[0]?.t || p.since || p.reg, own: p.own, s: p.s, past: p.past, eq: p.eq, kit: p.kit, nr: p.nr }); }
  file(id) { return path.join(this.dir, id.slice(0, 2), id + '.json'); }

  // ---------- Start, Sicherung ----------
  /** Beim Serverstart: angefangene Buchungen nachholen, Rangliste aus den Profilen aufbauen, Tagessicherung anlegen. */
  open() {
    if (!this.dir) return this.ready; this.timer = setInterval(() => this.backup().catch(e => this.log('Sicherung', e.message)), 3600000); this.timer.unref(); this.meter = setInterval(() => this.space(), 60000); this.meter.unref(); this.opening = true;
    return this.ready = (async () => { await this.space(); await this.replay(); await this.scan(); this.opening = false; await this.backup(); })().catch(e => this.log('Profile laden', e.message)).finally(() => { this.opening = false; });
  }
  /** Freier Platz auf dem Datenträger. Ohne Angabe des Systems (null) gilt er als ausreichend. */
  async space() { const was = this.tight; try { await mkdir(this.dir, { recursive: true }); const s = await statfs(this.dir); this.free = s.bavail * s.bsize; } catch { this.free = null; } if (this.tight && !was) this.log(`Speicher fast voll: nur noch ${Math.round(this.free / 1048576)} MB frei`); }
  get tight() { return this.free !== null && this.free < TIGHT; }
  async ids() { const l = []; for (const d of await names(this.dir)) if (/^[0-9a-f]{2}$/.test(d)) for (const f of await names(path.join(this.dir, d))) { const m = FILE.exec(f); if (m) l.push(m[1]); } return l; }
  async each(list, f) { for (let i = 0; i < list.length; i += 32) await Promise.all(list.slice(i, i + 32).map(f)); }
  /** Verzeichnis aller Profile aufbauen: Nur was hier steht, findet die Suche. Klappt das Lesen einer Datei nicht, wird es noch zweimal versucht. */
  async scan() {
    const l = await this.ids(); let open = l; for (let n = 0; open.length && n < 3; n++) { if (n) await wait(200 * n); const bad = []; await this.each(open, id => (this.board.known.has(id) ? 0 : this.queue(id, async () => { if (!this.board.known.has(id)) this.note(id, this.cache.get(id) || await this.fetch(id)); }).catch(() => bad.push(id)))); open = bad; }
    if (l.length) this.log(`Profile geladen: ${l.length - open.length}${open.length ? `, nicht lesbar: ${open.length}` : ''}`);
  }
  async replay() {
    const dir = path.join(this.dir, '.journal');
    for (const f of await names(dir)) if (/\.json(\.neu)?$/.test(f)) try { const j = JSON.parse(await readFile(path.join(dir, f), 'utf8')); await this.post(j.id, j.list); if (f.endsWith('.neu')) await rm(path.join(dir, f), { force: true }); this.log('Match nachgebucht', j.id); } catch (e) {      // .neu: beim Absturz schon geschrieben, aber noch nicht umbenannt
      this.log('Journal unlesbar', f, e.message); await (f.endsWith('.neu') ? rm(path.join(dir, f), { force: true }) : rename(path.join(dir, f), path.join(dir, f + '.defekt'))).catch(() => {});      // halb geschrieben: Das Match wurde nirgends gebucht
    }
  }
  backups() { return names(path.join(this.dir, '.sicherung')).then(l => l.filter(f => /^\d{4}-\d\d-\d\d\.json\.gz$/.test(f)).sort().reverse()); }
  /** Einmal am Tag alle Profile in eine gepackte Datei; die letzten 14 bleiben. Zurückspielen: tools/restore.js */
  async backup(day = new Date().toISOString().slice(0, 10)) {
    if (!this.dir) return false; const dir = path.join(this.dir, '.sicherung'), old = await this.backups(); if (this.tight || old.includes(day + '.json.gz')) return false; const all = {};
    await this.each(await this.ids(), async id => { try { all[id] = JSON.parse(await readFile(this.file(id), 'utf8')); } catch { /* gerade gelöscht oder beschädigt */ } }); if (!Object.keys(all).length) return false;
    await save(path.join(dir, day + '.json.gz'), await pack(JSON.stringify({ day, profiles: all }))); for (const f of (await this.backups()).slice(BACKUPS)) await rm(path.join(dir, f), { force: true }); return true;
  }
  /** Beschädigtes Profil aus der jüngsten Sicherung holen, die es enthält. */
  async rescue(id) { for (const f of await this.backups()) try { const p = JSON.parse(await unpack(await readFile(path.join(this.dir, '.sicherung', f)))).profiles[id]; if (p) { this.log('Profil aus Sicherung geholt', id.slice(0, 6), f); return p; } } catch { /* nächste */ } return null; }

  // ---------- Lesen und Schreiben ----------
  /** Alles zu einem Profil läuft nacheinander, damit zwei Ergebnisse sich nie überschreiben. */
  queue(id, job) { const p = (this.jobs.get(id) || Promise.resolve()).then(job); const end = p.catch(e => this.log('Profil', id.slice(0, 6), e.message)).then(() => { if (this.jobs.get(id) === end) this.jobs.delete(id); }); this.jobs.set(id, end); return p; }

  async fetch(id) {
    let raw = null;
    if (this.dir) try { raw = JSON.parse(await readFile(this.file(id), 'utf8')); } catch (e) {
      if (e instanceof SyntaxError) { this.log('Profil beschädigt, wird beiseitegelegt:', id.slice(0, 6)); await rename(this.file(id), this.file(id) + '.defekt').catch(() => {}); raw = await this.rescue(id); if (raw) await save(this.file(id), JSON.stringify(raw)).catch(() => {}); } else if (e.code !== 'ENOENT') throw e;      // Lesefehler: lieber nichts anzeigen, als mit leeren Werten zu überschreiben
    }
    if (TAG.test(raw?.tag)) this.pin(id, raw.tag); const q = cleanProgress(raw); return { reg: Number(raw?.reg) || 0, tag: TAG.test(raw?.tag) ? raw.tag : '', name: cleanName(raw?.name), since: Number(raw?.since) || 0, look: fitLook(cleanLook(raw?.look), levelOf(q.xp).lv, q.own), kit: fitKit(cleanKit(raw?.kit), q.own), nr: cleanNumber(raw?.nr), eq: Number(raw?.eq) || 0, ...q };
  }
  async read(id) {
    let p = this.cache.get(id); if (p) { this.cache.delete(id); this.cache.set(id, p); return p; } p = await this.fetch(id); this.cache.set(id, p);
    if (this.cache.size > CACHE) for (const k of this.cache.keys()) if (k !== id && !this.jobs.has(k)) { this.cache.delete(k); break; }
    return p;
  }
  async write(id, p) { p.tag = this.tag(id); if (this.dir) await save(this.file(id), JSON.stringify(p)); }

  /** Das eigene Profil, wie es der Browser bekommt. */
  view(id, p) { return { name: p.name, since: p.since, tag: this.tag(id), xp: p.xp, m: p.m, best: p.best, r: p.r, ach: p.ach, title: p.title, cup: p.cup, hist: p.hist, s: p.s, past: p.past, own: p.own, coins: p.coins, tr: p.tr, car: careerView(p.car), gear: { at: p.eq, look: p.look, kit: p.kit, nr: p.nr }, now: this.clock(), keep: this.keep ? 1 : 0 }; }
  /** Für den Server: Ansicht fürs Senden und die Werte, mit denen gewertet wird. */
  card(id) { return this.queue(id, async () => this.pair(id, await this.today(id))); }
  /** Profil auf dem Stand von heute. Endete inzwischen eine Saison, liegen deren Belohnungen jetzt in der Sammlung; das wird gleich gespeichert. Klappt das nicht, rechnet der nächste Aufruf dasselbe noch einmal aus. */
  async today(id) { const p = await this.read(id); if (roll(p, this.clock())) { this.note(id, p); await this.write(id, p).catch(e => this.log('Saisonwechsel nicht gespeichert', id.slice(0, 6), e.message)); } return p; }
  pair(id, p) { return { rev: ++this.rev, view: this.view(id, p), info: { xp: p.xp, title: p.title, r: structuredClone(p.r), foes: structuredClone(p.foes) } }; }
  /** Gespeicherter Spielbericht eines eigenen Matches, sonst null. */
  report(id, match) { return this.queue(id, async () => (await this.read(id)).reps.find(r => r.id === match) || null); }
  load(id) { return this.card(id).then(c => c.view); }
  /** Gibt es dieses Profil schon? */
  exists(key) { const id = Profiles.id(key); return id ? this.queue(id, async () => (this.cache.get(id) || await this.fetch(id))).then(p => p.since > 0 || p.reg > 0) : Promise.resolve(false); }

  // ---------- Anmelden ----------
  /** Spieler anlegen oder Name und Aussehen übernehmen. Ergebnisse bleiben unberührt, ein vorhandenes Profil wird nie neu angelegt. Liefert erst dann wahr, wenn es gespeichert ist.
   *  Viele Änderungen kurz hintereinander werden zu einer. */
  register(id, name, look, gear = null) {
    const w = this.want.get(id); if (w) { Object.assign(w, { name, look, gear: gear || w.gear }); return w.job; } const e = { name, look, gear }; this.want.set(id, e);
    return e.job = this.queue(id, async () => {
      const p = await this.read(id); this.want.delete(id); const old = { name: p.name, reg: p.reg, look: p.look, kit: p.kit, nr: p.nr, eq: p.eq }, had = this.faces.has(id) && p.reg && p.name === e.name; if (!this.clad(p, { look: e.look, ...e.gear }) && had) return true;
      p.name = e.name; p.reg ||= p.since || Date.now(); try { await this.write(id, p); } catch (x) { Object.assign(p, old); this.log('Spieler nicht gespeichert', id.slice(0, 6), x.message); return false; } this.note(id, p); return true;
    }).finally(() => { if (this.want.get(id) === e) this.want.delete(id); });
  }

  // ---------- Ausrüstung ----------
  /** Aussehen, Trikot und Nummer ins Profil übernehmen, ohne alles, was jemand noch nicht tragen darf. eq: Zeitpunkt der letzten Änderung, daran erkennt ein zweites Gerät, was neuer ist. Liefert, ob sich etwas geändert hat. */
  clad(p, { look, kit, nr }) {
    const l = look ? fitLook(look, levelOf(p.xp).lv, p.own) : p.look, k = kit === undefined ? p.kit : fitKit(kit, p.own), n = nr === undefined ? p.nr : nr; if (String(l) === String(p.look) && k === p.kit && n === p.nr && (p.eq || kit === undefined)) return false;
    Object.assign(p, { look: l, kit: k, nr: n, eq: Math.max(p.eq + 1, this.clock()) }); return true;
  }
  /** Ausrüstung speichern. Nur für angemeldete Spieler; Besucher behalten sie im Browser. Liefert den Zeitpunkt der gespeicherten Fassung oder 0. */
  outfit(id, gear) {
    return this.queue(id, async () => {
      const p = await this.read(id), old = { look: p.look, kit: p.kit, nr: p.nr, eq: p.eq }; if (!p.reg && !p.since) return 0;
      if (this.clad(p, gear)) try { await this.write(id, p); this.note(id, p); } catch (e) { Object.assign(p, old); this.log('Ausrüstung nicht gespeichert', id.slice(0, 6), e.message); throw e; } return p.eq;
    });
  }

  // ---------- Buchen ----------
  /** Ergebnis eines Spielers eintragen (Aufbau: applyResult in shared/progress.js) oder die Belohnung eines Turniers (applyCup). since: erstes Ergebnis. Steht das Match schon drin, ändert sich nichts. */
  record(id, name, result, look = null) {
    return this.queue(id, async () => {
      const p = await this.read(id), last = (result.cup === 1 && result.wins !== undefined ? applyCup : applyResult)(p, result); let ok = true;
      if (last) { advance(p, result, last); pay(p, result, last); if (result.car) applyCareer(p, result, last); p.name = name; p.since ||= result.t; if (look && !p.eq) p.look = fitLook(look, levelOf(p.xp).lv, p.own); this.note(id, p); try { await this.write(id, p); } catch (e) { ok = false; this.log('Profil nicht gespeichert', id.slice(0, 6), e.message); } }
      roll(p, this.clock()); const c = this.pair(id, p); if (last) Object.assign(c.view, { gain: last.xp, last }); return { ...c, ...c.view, ok };
    });
  }
  /** at: Stand beim Buchen. Wer sein Profil seitdem gelöscht hat, bekommt nichts mehr eingetragen, sonst wäre es wieder da. */
  async post(id, list, at = Infinity) {
    const done = await Promise.all(list.map(e => this.wiped.get(e.pid) > at ? { ok: true } : this.record(e.pid, e.name, e.res, e.look).catch(() => ({ ok: false })))); if (this.dir && done.every(d => d.ok)) await rm(path.join(this.dir, '.journal', id + '.json'), { force: true }); return done;
  }
  /** Ein Match für alle Beteiligten gemeinsam buchen. id: eindeutiger Name der Buchung, list: [{ pid, name, look, res }] */
  book(id, list) {
    const at = this.rev, job = (async () => { if (this.dir) try { await save(path.join(this.dir, '.journal', id + '.json'), JSON.stringify({ id, list })); } catch (e) { this.log('Journal', e.message); } return this.post(id, list, at); })(); this.busy.add(job); job.finally(() => this.busy.delete(job)).catch(() => {}); return job;
  }
  /** Belohnungen der laufenden Saison abholen. step: Stufe oder 'all'. took: was davon neu ist. Gilt erst, wenn es gespeichert ist; ein zweiter Versuch liefert nichts mehr. */
  redeem(id, step) {
    return this.queue(id, async () => {
      const p = await this.today(id), old = [p.s.got, p.own]; p.s.got = [...p.s.got]; p.own = { ...p.own }; const took = take(p, step, this.clock());
      if (took.length) try { await this.write(id, p); } catch (e) { [p.s.got, p.own] = old; this.log('Belohnung nicht gespeichert', id.slice(0, 6), e.message); throw e; } if (took.length) this.note(id, p); return { ...this.pair(id, p), took };
    });
  }
  /** Kaufen. Bezahlen und Bekommen sind ein Schritt und eine Datei: Entweder steht beides auf der Platte oder nichts. Weil je Profil alles nacheinander läuft, können auch viele gleichzeitige Käufe weder doppelt kosten noch das Guthaben überziehen.
   *  cost: Preis, den der Käufer gesehen hat. no: Grund, falls nichts geschah (NO in shared/shop.js). */
  buy(id, item, cost) {
    return this.queue(id, async () => {
      const p = await this.today(id), old = [p.coins, p.own]; if (!p.reg && !p.since) return { ...this.pair(id, p), no: 'name' }; p.coins = structuredClone(p.coins); p.own = { ...p.own }; const no = buy(p, item, cost, this.clock()); if (no) { [p.coins, p.own] = old; return { ...this.pair(id, p), no }; }
      try { await this.write(id, p); } catch (e) { [p.coins, p.own] = old; this.log('Kauf nicht gespeichert', id.slice(0, 6), e.message); throw e; } this.note(id, p); return { ...this.pair(id, p), no: '' };
    });
  }
  /** Durchlauf im Training eintragen. pts hat der Server selbst nachgerechnet (server/training.js). Bestwert, Medaille und Belohnung stehen gemeinsam auf der Platte oder gar nicht. */
  train(id, drill, pts) {
    return this.queue(id, async () => {
      const p = await this.today(id); if (!p.reg && !p.since) return { ...this.pair(id, p), no: 'name' }; const old = { xp: p.xp, tr: p.tr, ach: p.ach, coins: p.coins, own: p.own }; Object.assign(p, { tr: { ...p.tr }, ach: { ...p.ach }, coins: structuredClone(p.coins), own: { ...p.own } });
      const run = applyTraining(p, drill, pts, this.clock()); try { await this.write(id, p); } catch (e) { Object.assign(p, old); this.log('Training nicht gespeichert', id.slice(0, 6), e.message); throw e; } this.note(id, p); return { ...this.pair(id, p), run };
    });
  }
  /** Eine Änderung an der Karriere, die kein Match ist (neue Saison). f bekommt eine Kopie und liefert '' oder den Grund, warum nichts geschah. Gilt erst, wenn es gespeichert ist. */
  career(id, f) {
    return this.queue(id, async () => {
      const p = await this.today(id), old = p.car; if (!p.reg && !p.since) return { ...this.pair(id, p), no: 'name' }; p.car = structuredClone(old); const no = f(p.car); if (no) { p.car = old; return { ...this.pair(id, p), no }; }
      try { await this.write(id, p); } catch (e) { p.car = old; this.log('Karriere nicht gespeichert', id.slice(0, 6), e.message); throw e; } return { ...this.pair(id, p), no: '' };
    });
  }
  /** Profil nur lesen, nachdem alle offenen Buchungen durch sind */
  peek(id) { return this.queue(id, () => this.today(id)); }
  /** Titel tragen, sofern freigespielt; leer = keiner. */
  wear(id, title) { return this.queue(id, async () => { const p = await this.today(id); if (p.since && p.title !== title && (title === '' || titleOpen(p, title))) { p.title = title; this.note(id, p); await this.write(id, p); } return this.pair(id, p); }); }
  remove(id) { if (this.wiped.size > 5000) this.wiped.clear(); this.wiped.set(id, ++this.rev); return this.queue(id, async () => { this.cache.delete(id); this.board.remove(id); this.faces.delete(id); if (this.dir) await rm(this.file(id), { force: true }); }); }

  /** Einmaliger Code, mit dem ein zweites Gerät dasselbe Profil übernimmt. */
  link(key) { const now = Date.now(); for (const [c, l] of this.links) if (l.until < now || l.key === key) this.links.delete(c); if (this.links.size > 2000) return null; const code = Array.from({ length: 8 }, () => LETTERS[randomInt(32)]).join(''); this.links.set(code, { key, until: now + this.linkMs }); return { code, ms: this.linkMs }; }
  claim(code) { const c = String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8), l = this.links.get(c); this.links.delete(c); return l && l.until >= Date.now() ? l.key : null; }

  /** Vor dem Beenden: alles Angefangene fertig schreiben. */
  async flush() { clearInterval(this.timer); clearInterval(this.meter); await this.ready; while (this.jobs.size || this.busy.size) await Promise.allSettled([...this.jobs.values(), ...this.busy]); }
}
