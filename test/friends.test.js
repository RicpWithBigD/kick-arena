// Freundschaften als Regeln und Dateien: Anfragen, Blockieren, Grenzen, Abstürze, beschädigte Daten. Mit echten Verbindungen: social.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Friends, MAX } from '../server/friends.js';

const id = n => n.toString(16).padStart(32, '0'), [A, B, C] = [1, 2, 3].map(id), DAY = 864e5;
const folder = t => { const d = mkdtempSync(path.join(tmpdir(), 'ka-fr-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
const load = async (dir, o) => { const f = new Friends({ dir, log() {}, ...o }); await f.open(); assert.equal(f.fault, undefined); return f; };
const fresh = o => new Friends({ log() {}, ...o });

test('Anfrage, Annahme, Entfernen: immer auf beiden Seiten gleich', () => {
  const f = fresh(); assert.equal(f.ask(A, B), ''); assert.ok(f.of(A).o.has(B)); assert.deepEqual(f.inbox(B).map(e => e[0]), [A]); assert.match(f.ask(A, B), /schon unterwegs/); assert.match(f.ask(A, A), /selbst/); assert.match(f.accept(A, B), /nicht mehr/, 'die eigene Anfrage kann man nicht selbst annehmen');
  assert.equal(f.accept(B, A), ''); assert.ok(f.friends(A, B) && f.friends(B, A)); assert.equal(f.of(A).o.size + f.of(B).i.size, 0); assert.match(f.ask(B, A), /schon befreundet/); assert.equal(f.accept(B, A), '', 'doppelter Druck schadet nicht'); f.part(B, A); assert.ok(!f.friends(A, B) && !f.friends(B, A));
  assert.equal(f.ask(A, B), ''); f.withdraw(A, B); assert.equal(f.inbox(B).length, 0); assert.match(f.accept(B, A), /nicht mehr/);
});
test('Gleichzeitige Anfragen werden sofort zur Freundschaft', () => { const f = fresh(); assert.equal(f.ask(A, B), ''); assert.equal(f.ask(B, A), ''); assert.ok(f.friends(A, B) && f.friends(B, A)); assert.equal(f.of(A).o.size + f.of(A).i.size + f.of(B).o.size + f.of(B).i.size, 0); });
test('Abgelehnt heißt sieben Tage Ruhe, außer man fragt selbst', () => {
  let t = 1e12; const f = fresh({ now: () => t }); f.ask(A, B); f.decline(B, A); assert.equal(f.inbox(B).length, 0); assert.match(f.ask(A, B), /keine Anfrage/); assert.equal(f.ask(B, A), ''); assert.equal(f.accept(A, B), ''); assert.ok(f.friends(A, B)); f.part(A, B); f.ask(A, B); f.decline(B, A); t += 8 * DAY; assert.equal(f.ask(A, B), '');
});
test('Blockieren beendet alles, bleibt für den anderen unsichtbar und lässt sich aufheben', () => {
  const f = fresh(); f.ask(A, B); f.accept(B, A); f.block(B, A); assert.ok(!f.friends(A, B)); assert.ok(f.barred(A, B) && f.barred(B, A)); assert.equal(f.ask(A, B), '', 'der Blockierte merkt nichts'); assert.equal(f.inbox(B).length, 0); assert.match(f.ask(B, A), /blockiert/); assert.match(f.accept(B, A), /nicht mehr/); f.unblock(B, A); assert.equal(f.inbox(B).length, 1); assert.equal(f.accept(B, A), '');
  f.block(A, B); f.erase(B); assert.ok(f.of(A).b.has(B), 'Profil löschen hebt eine Blockierung nicht auf');
});
test('Grenzen: Freunde, offene Anfragen, zuletzt getroffene Spieler', () => {
  const f = fresh(); for (let i = 0; i < MAX.out; i++) assert.equal(f.ask(A, id(100 + i)), ''); assert.match(f.ask(A, B), /zu viele offene/); for (let i = 0; i < MAX.friends; i++) { f.ask(id(1000 + i), C); f.accept(C, id(1000 + i)); } assert.match(f.ask(B, C), /ist voll/); assert.match(f.ask(C, B), /voll/);
  for (let i = 0; i < MAX.in; i++) f.ask(id(5000 + i), B); assert.match(f.ask(id(9999), B), /zu viele offene/); for (let i = 0; i < 40; i++) f.meet('1', 'rank', [{ pid: A, name: 'A', team: 0 }, { pid: id(300 + i % 35), name: 'X', team: 1 }]); assert.equal(f.of(A).met.length, MAX.met); assert.equal(new Set(f.of(A).met.map(m => m[0])).size, MAX.met, 'jeder nur einmal');
});
test('Zuletzt gespielt: Mitspieler und Gegner richtig getrennt', () => { const f = fresh(), l = [A, B, C, id(4)].map((pid, i) => ({ pid, name: 'N' + i, team: i >> 1 })); f.meet('2', 'rank', l); assert.deepEqual(f.of(A).met.map(m => [m[0], m[4]]), [[B, 1], [C, 0], [id(4), 0]].sort((x, y) => f.of(A).met.findIndex(m => m[0] === x[0]) - f.of(A).met.findIndex(m => m[0] === y[0]))); assert.equal(f.of(B).name, 'N1'); });

test('Neustart: Freunde, Anfragen, Blockierungen und Namen sind noch da', async t => {
  const dir = folder(t); let f = await load(dir); f.ask(A, B); f.accept(B, A); f.face(A, 'Mia', [1, 2, 0, 0, 0]); f.ask(C, A); f.block(B, C); f.meet('1', '', [{ pid: A, name: 'Mia', team: 0 }, { pid: C, name: 'Cem', team: 1 }]); f.seen(A); const was = JSON.stringify(f.dump().people); await f.flush();
  for (let i = 0; i < 3; i++) { f = await load(dir); assert.equal(JSON.stringify(f.dump().people), was); await f.flush(); } assert.equal(readFileSync(path.join(dir, 'log.jsonl'), 'utf8'), ''); f = await load(dir); f.part(A, B); await f.flush(); f = await load(dir); assert.ok(!f.friends(A, B) && !f.friends(B, A)); assert.equal(f.inbox(A).length, 1); await f.flush();
});
test('Harter Absturz an jeder Stelle: Freundschaften stehen nie nur auf einer Seite', async t => {
  const dir = folder(t), f = await load(dir); for (let i = 0; i < 12; i++) { f.ask(A, id(20 + i)); f.accept(id(20 + i), A); } f.part(A, id(20)); await f.busy; const full = readFileSync(path.join(dir, 'log.jsonl')); await f.flush();
  for (let cut = 0; cut <= full.length; cut += 97) { const d = folder(t); writeFileSync(path.join(d, 'log.jsonl'), full.subarray(0, cut)); const g = await load(d); for (const [a, p] of g.people) { for (const b of p.f.keys()) assert.ok(g.friends(b, a)); for (const b of p.o.keys()) assert.ok(g.of(b).i.has(a)); } assert.equal(g.ask(B, C), ''); await g.flush(); const h = await load(d); assert.ok(h.of(B).o.has(C), 'danach wird normal weitergeschrieben'); await h.flush(); }
});
test('Absturz zwischen Zusammenfassen und Leeren: nichts zählt doppelt', async t => {
  const dir = folder(t); let f = await load(dir); f.ask(A, B); f.accept(B, A); await f.busy; const log = readFileSync(path.join(dir, 'log.jsonl')); f.part(A, B); f.ask(A, B); await f.busy; const all = readFileSync(path.join(dir, 'log.jsonl')); await f.compact(); assert.equal(readFileSync(path.join(dir, 'log.jsonl')).length, 0); await f.flush();
  writeFileSync(path.join(dir, 'log.jsonl'), all); assert.ok(all.length > log.length); f = await load(dir); assert.ok(!f.friends(A, B)); assert.ok(f.of(A).o.has(B)); await f.flush();
});
test('Beschädigter Stand: letzte Sicherung statt leerer Liste, fremde Werte fallen weg', async t => {
  const dir = folder(t); let f = await load(dir); f.ask(A, B); f.accept(B, A); await f.compact('2026-01-01'); await f.flush(); assert.ok(readdirSync(path.join(dir, 'sicherung')).length); writeFileSync(path.join(dir, 'stand.json'), '{"v":1,"peop'); f = await load(dir); assert.ok(f.friends(A, B)); assert.ok(existsSync(path.join(dir, 'stand.json.defekt'))); await f.flush();
  writeFileSync(path.join(dir, 'stand.json'), JSON.stringify({ v: 1, n: 5, people: { [A]: { name: '<b>x', f: [[B, 1], ['böse', 1], [A, 1]], o: [[C, 1]], met: [['x'], [C, 'q', {}, null, 7]] }, [B]: { f: [] }, 'x': {}, [C]: null } })); appendFileSync(path.join(dir, 'log.jsonl'), 'kaputt\n[6,"ask",1,' + JSON.stringify(B) + ',' + JSON.stringify(A) + ']\n[7,"as'); f = await load(dir, { now: () => 1000 });
  assert.equal(f.of(A).name, 'bx'); assert.equal(f.of(A).f.size, 0, 'einseitige Freundschaft gilt nicht'); assert.equal(f.inbox(A).length, 1); assert.equal(f.of(A).met.length, 1); await f.flush();
});
test('Kann der Stand nicht gelesen werden, wird nichts überschrieben', async t => { const dir = folder(t); let f = await load(dir); f.ask(A, B); await f.flush(); const file = path.join(dir, 'stand.json'), raw = readFileSync(file); rmSync(file); const { mkdirSync } = await import('node:fs'); mkdirSync(file); const g = new Friends({ dir, log() {} }); await g.open(); assert.ok(g.fault); assert.equal(g.loaded, false); g.ask(A, C); await g.flush(); rmSync(file, { recursive: true }); writeFileSync(file, raw); f = await load(dir); assert.ok(f.of(A).o.has(B)); await f.flush(); });
test('Aufräumen: alte Anfragen und Spieler ohne Verbindung verschwinden, Sicherungen bleiben begrenzt', async t => {
  let now = 1e12; const dir = folder(t), f = await load(dir, { now: () => now }); f.ask(A, B); f.meet('1', '', [{ pid: B, name: 'B', team: 0 }, { pid: C, name: 'C', team: 1 }]); f.ask(C, id(9)); f.accept(id(9), C); now += 61 * DAY; for (let i = 1; i < 20; i++) await f.compact(`2026-01-${String(i).padStart(2, '0')}`); assert.equal(f.inbox(B).length, 0); assert.deepEqual([...f.people.keys()].sort(), [C, id(9)].sort()); assert.equal(readdirSync(path.join(dir, 'sicherung')).length, 14); await f.flush();
});

test('abgebrochenes Schreiben (Platte voll) verliert keine Freundschaft', async t => {
  const dir = folder(t), f = await load(dir); f.ask(A, B); while (f.busy) await f.busy; const real = f.file; assert.ok(real);
  f.file = { appendFile: async s => { await real.appendFile(s.slice(0, 20)); f.file = real; throw new Error('ENOSPC'); }, datasync() {} };
  f.accept(B, A); f.ask(A, C); while (f.busy) await f.busy; const text = readFileSync(path.join(dir, 'log.jsonl'), 'utf8'); assert.ok(text.split('\n').some(l => l.length === 20), 'halbe Zeile steht da');
  await real.close(); f.file = null; clearInterval(f.timer);      // ohne flush(): wie nach einem Absturz
  const g = await load(dir); assert.ok(g.friends(A, B) && g.friends(B, A)); assert.ok(g.of(C).i.has(A)); await g.flush();
});
