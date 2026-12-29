// Fortschritt und Wettbewerb: XP, Ränge, Erfolge, Rangliste. Jedes Match zählt genau einmal, auch nach Absturz und Neustart, und niemand kann sich Punkte zuspielen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { network } from '../server/app.js';
import { Profiles } from '../server/profiles.js';
import { Board, PAGE } from '../server/board.js';
import { createTally, emptyStats, addResult, xpFor, xpParts } from '../shared/stats.js';
import { ACHIEVEMENTS, FLOOR, PLACE, START, TIERS, TITLES, applyResult, cleanProgress, count, emptyProgress, expected, rankByCode, rankOf, rankWeight, ratingChange, titleOpen, xpWeight } from '../shared/progress.js';
import { BOOTS, PLAYERS, cleanLook } from '../shared/roster.js';
import { BONUS, fitLook, tasksOf } from '../shared/season.js';

const quiet = { log() {} };
const folder = t => { const d = mkdtempSync(path.join(tmpdir(), 'ka-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
/** XP aus erledigten Saisonaufgaben */
const bonus = s => ['d', 'w', 's'].reduce((n, kind) => { const o = kind === 's' ? s : s[kind]; return n + tasksOf(kind, o.k).filter(q => o.done.includes(q.id)).reduce((a, q) => a + q.xp, 0) + (o.done.includes('*') ? BONUS[kind] : 0); }, 0);
let nr = 0; const st = o => ({ ...createTally(), ...o });
const res = (o = {}) => ({ t: 1.8e12, id: 'm' + nr++, mode: '1', bots: 0, sc: [2, 1], w: 1, left: 0, ff: 0, sec: 300, st: st({ g: 2 }), vs: ['Ben'], foes: [], rk: { d: 20, foe: 1000 }, ...o });
// ---------- Regeln ----------
test('XP: Leistung zählt gedeckelt, Aufgabe und kaum gespielte Matches bringen nichts, Aufschlüsselung ergibt die Summe', () => {
  assert.equal(xpFor(res()), 120); assert.equal(xpFor(res({ w: 0 })), 70); assert.equal(xpFor(res({ sc: [2, 0] })), 135); assert.equal(xpFor(res({ st: st({ g: 40, a: 40 }) })), 175); assert.equal(xpFor(res({ left: 1 })), 0);
  assert.equal(xpFor(res({ ff: 1, sec: 20 })), 0); assert.equal(xpFor(res({ ff: 1 })), 50); assert.equal(xpFor(res({ bots: 1 })), 60); assert.equal(xpFor(res({ xk: 0.25 })), 30); assert.equal(xpFor(res({ mode: 'duel', st: st({ g: 3, sv: 2 }) })), 140);
  for (const r of [res(), res({ xk: 0.5 }), res({ bots: 1, st: st({ g: 1, a: 1 }) })]) assert.equal(xpParts(r).reduce((s, p) => s + p[1], 0), xpFor(r));
});
test('Ränge: lückenlos aufsteigend, Kürzel lässt sich zurückrechnen', () => {
  let last = -1; for (let p = FLOOR; p < 1800; p++) { const r = rankOf(p); assert.ok(r.code === last || r.code === last + 1 || last < 0, 'Sprung bei ' + p); assert.ok(r.div ? r.at >= 0 && r.at < r.need + 150 : 1); last = r.code; } assert.equal(last, 15);
  for (let c = 0; c < 16; c++) assert.equal(rankByCode(c).code, c); assert.equal(rankOf(START).name, 'Silber I'); assert.equal(rankOf(1050).name, 'Gold III'); assert.equal(TIERS.length, 6);
});
test('Bewertung: Gegnerstärke zählt, Sieg nie minus, Niederlage nie plus, zwei Gleiche tauschen Punkte', () => {
  const d = (own, foe, win, o = {}) => ratingChange({ own: [own], foe: [foe], n: 10, win, ...o }); assert.equal(d(1000, 1000, 1), 20); assert.equal(d(1000, 1000, 0), -20); assert.ok(d(1000, 1300, 1) > 30 && d(1000, 1300, 0) > -8); assert.ok(d(1300, 1000, 1) < 8 && d(1300, 1000, 0) < -30);
  for (let a = 500; a < 2500; a += 170) for (let b = 500; b < 2500; b += 170) { assert.ok(d(a, b, 1) >= 1); assert.ok(d(a, b, 0) <= -1); assert.ok(Math.abs(d(a, b, 1) + d(b, a, 0)) <= 1); } assert.equal(d(1000, 1000, 1, { weight: 0 }), 0); assert.equal(d(1000, 1000, 1, { fresh: true }), 10); assert.equal(d(1000, 1000, 0, { alone: true }), -10); assert.equal(d(1000, 1000, 1, { alone: true }), 20); assert.ok(d(1000, 1000, 1, { n: 0 }) > 30); assert.ok(Math.abs(expected(1400, 1000) - 0.909) < 0.01);
});
test('Bewertung im 2 gegen 2: Der Teamschnitt entscheidet, beide im Team bekommen dasselbe', () => {
  const own = [1300, 900], foe = [1100, 1100], d = n => ratingChange({ own, foe, n, win: 1 }); assert.equal(d(10), 20); assert.equal(d(10), d(20)); assert.equal(ratingChange({ own: [1300, 1300], foe, n: 10, win: 1 }), ratingChange({ own: [1300], foe: [1100], n: 10, win: 1 }));
});
test('Bewertung ordnet nach echter Stärke: Simulation mit bekannten Siegchancen', () => {
  let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, P = Array.from({ length: 40 }, (_, i) => ({ real: 700 + i * 16, p: START, n: 0 }));
  for (let k = 0; k < 6000; k++) { const a = P[Math.floor(rnd() * 40)], b = P[Math.floor(rnd() * 40)]; if (a === b) continue; const w = rnd() < expected(a.real, b.real) ? 1 : 0, x = ratingChange({ own: [a.p], foe: [b.p], n: a.n, win: w }), y = ratingChange({ own: [b.p], foe: [a.p], n: b.n, win: 1 - w }); a.p += x; b.p += y; a.n++; b.n++; }
  const top = P.slice(30).reduce((q, p) => q + p.p, 0) / 10, low = P.slice(0, 10).reduce((q, p) => q + p.p, 0) / 10, all = P.reduce((q, p) => q + p.p, 0) / 40; assert.ok(top - low > 300 && top - low < 650, `Abstand ${Math.round(top - low)}`); assert.ok(Math.abs(all - START) < 40, `Schnitt ${Math.round(all)}`);
});
test('Dasselbe Match wird nie zweimal gebucht; XP und Bewertung laufen getrennt', () => {
  const p = emptyProgress(), r = res(); assert.ok(applyResult(p, r)); const once = JSON.stringify(p); assert.equal(applyResult(p, r), null); assert.equal(JSON.stringify(p), once); assert.deepEqual([p.xp, p.r['1'].p, p.r['1'].n, p.r['2'].n], [120, 1020, 1, 0]);
  applyResult(p, res({ rk: null, why: 'lobby' })); assert.deepEqual([p.xp, p.r['1'].p, p.r['1'].n], [240, 1020, 1]); applyResult(p, res({ w: 0, left: 1, rk: { d: -30, foe: 1000 } })); assert.deepEqual([p.xp, p.r['1'].p, p.r['1'].l], [240, 990, 1]); for (let i = 0; i < 60; i++) applyResult(p, res({ w: 0, rk: { d: -30, foe: 1000 } })); assert.equal(p.r['1'].p, FLOOR); assert.ok(p.seen.length <= 80);
});
test('Erfolge: erreichbar, einmalig, mit Titel; Bot-Matches zählen nicht für Erfolge gegen Menschen', () => {
  assert.equal(new Set(ACHIEVEMENTS.map(a => a.id)).size, ACHIEVEMENTS.length); for (const t of TITLES) assert.ok(t.lv || t.pass || ACHIEVEMENTS.some(a => a.id === t.ach), t.id); const p = emptyProgress(); for (const a of ACHIEVEMENTS) assert.equal(count(p, a), 0, a.id);
  const first = applyResult(p, res({ st: st({ g: 5 }), sc: [5, 0], fk: 1, ot: 1 })); for (const id of ['start', 'win1', 'goal5', 'hat', 'five', 'zero', 'big', 'set1', 'gold']) assert.ok(first.ach.includes(id), id); assert.ok(titleOpen(p, 'five')); assert.ok(!titleOpen(p, 'goal50')); assert.ok(!titleOpen(p, 'quatsch')); assert.ok(!applyResult(p, res()).ach.includes('win1'));
  const b = emptyProgress(); assert.deepEqual(applyResult(b, res({ bots: 1, rk: null, st: st({ g: 9 }) })).ach, []); assert.equal(b.best.g, 0); for (let i = 0; i < 9; i++) applyResult(b, res({ bots: 1, rk: null })); assert.ok(b.ach.bots10); const s = emptyProgress(); for (let i = 0; i < 5; i++) applyResult(s, res()); assert.ok(s.ach.run5 && s.ach.ranked); applyResult(s, res({ w: 0 })); assert.deepEqual([s.best.run, s.best.streak], [0, 5]);
});
test('Alte Profile bleiben gültig, gefälschte Angaben fallen weg', () => {
  const old = emptyStats(); addResult(old, res()); const { best, ...before } = old, p = cleanProgress(JSON.parse(JSON.stringify(before))); assert.ok(best); assert.deepEqual([p.xp, p.m['1'].w, p.r['1'].p, p.r['1'].n], [120, 1, START, 0]);
  const x = cleanProgress({ xp: 5, title: 'l30', ach: { win1: 5, fremd: 1, goal5: 'x' }, r: { 1: { p: 1e9, n: -4, w: NaN }, 3: { p: 1 } }, seen: 'x', foes: { d: 'x', c: { abc: 'x' } }, hist: [{ mode: '1', sc: [1, 0], d: 1e6 }] }); assert.deepEqual([x.title, x.ach, x.r['1'].p, x.r['1'].n, x.r['1'].w, x.seen, x.hist[0].d], ['', { win1: 5 }, 5000, 0, 0, [], undefined]); assert.deepEqual(cleanProgress(null), emptyProgress());
  const full = emptyProgress(); applyResult(full, res()); assert.deepEqual(cleanProgress(JSON.parse(JSON.stringify(full))), full, 'Speichern und Laden ändert nichts');
});
test('Freigespielte Schuhe: ohne nötige Stufe trägt man die des Spielers', () => {
  const i = BOOTS.findIndex(b => b[4]), need = BOOTS[i][4], l = cleanLook([1, 2, 0, i, 0]); assert.ok(i > 7); assert.equal(fitLook(l, need - 1)[3], PLAYERS[1].boots); assert.equal(fitLook(l, need)[3], i); assert.equal(fitLook(null, 1), null); for (const p of PLAYERS) assert.ok(!BOOTS[p.boots][4]);
});
test('Internetanschluss: gleiche Adresse und gleiches IPv6-Netz erkannt, Heimnetz bleibt unbekannt', () => {
  assert.equal(network('::ffff:8.8.4.4'), '8.8.4.4'); assert.equal(network('2001:db8:1:2:3:4:5:6'), network('2001:0db8:1:2::9')); assert.notEqual(network('2001:db8:1:2::1'), network('2001:db8:1:3::1')); assert.equal(network('2001:db8::1'), '2001:db8:0:0'); for (const ip of ['127.0.0.1', '::1', '192.168.1.5', '10.0.0.2', '172.20.1.1', 'fe80::1', 'fd00::1', '']) assert.equal(network(ip), '', ip);
});

// ---------- Speicherung ----------
test('Buchung: zwanzigmal gleichzeitig dasselbe Match ergibt genau eines, verschiedene gehen nicht verloren', async t => {
  const dir = folder(t), id = Profiles.id(Profiles.newKey()), a = new Profiles({ dir, ...quiet }), same = res(); await Promise.all(Array.from({ length: 20 }, () => a.book(same.id, [{ pid: id, name: 'Mia', res: same }]))); await Promise.all(Array.from({ length: 15 }, () => { const r = res(); return a.book(r.id, [{ pid: id, name: 'Mia', res: r }]); })); await a.flush();
  const p = JSON.parse(readFileSync(a.file(id), 'utf8')), extra = bonus(p.s); assert.deepEqual([p.m['1'].n, p.r['1'].n, p.r['1'].p, p.xp], [16, 16, START + 320, 16 * 120 + extra]); assert.equal(p.s.xp, p.xp); assert.deepEqual(readdirSync(path.join(dir, '.journal')), []);
});
test('Absturz mitten im Buchen: Der Neustart holt das Match nach, ohne es doppelt zu zählen', async t => {
  const dir = folder(t), [x, y] = [1, 2].map(() => Profiles.id(Profiles.newKey())), a = new Profiles({ dir, ...quiet }), r = res(), list = [{ pid: x, name: 'Mia', res: r }, { pid: y, name: 'Ben', res: { ...r, w: 0, sc: [1, 2], rk: { d: -20, foe: 1000 } } }];
  await a.record(x, 'Mia', r); mkdirSync(path.join(dir, '.journal')); writeFileSync(path.join(dir, '.journal', r.id + '.json'), JSON.stringify({ id: r.id, list })); writeFileSync(path.join(dir, '.journal', 'kaputt.json'), '{"id":'); writeFileSync(path.join(dir, '.journal', 'halb.json.neu'), '{"id":'); const late = res(); writeFileSync(path.join(dir, '.journal', late.id + '.json.neu'), JSON.stringify({ id: late.id, list: [{ pid: y, name: 'Ben', res: late }] }));      // Stand direkt nach dem Absturz: Mia schon gebucht, Ben noch nicht
  const b = new Profiles({ dir, ...quiet }); await b.open(); const [p, q] = [await b.load(x), await b.load(y)]; assert.deepEqual([p.r['1'].n, p.r['1'].p, p.xp], [1, 1020, 120]); assert.deepEqual([q.r['1'].n, q.r['1'].p, q.m['1'].l], [2, 1000, 1]); assert.deepEqual(readdirSync(path.join(dir, '.journal')), ['kaputt.json.defekt']); assert.ok(!existsSync(path.join(dir, '.journal', r.id + '.json'))); await b.flush();
});
test('Rangliste: nur Eingestufte, richtige Reihenfolge, Seiten, eigener Platz; nach dem Neustart gleich; Löschen entfernt den Eintrag', async t => {
  const dir = folder(t), a = new Profiles({ dir, ...quiet }), ids = Array.from({ length: 27 }, () => Profiles.id(Profiles.newKey())); for (const [i, id] of ids.entries()) for (let k = 0; k < (i === 26 ? PLACE - 1 : PLACE); k++) await a.record(id, 'S' + i, res({ rk: { d: i % 9, foe: 1000 } }));
  const l = a.board.page('1', 0, ids[8]); assert.deepEqual([l.total, l.pages, l.rows.length, l.page], [26, 3, PAGE, 0]); assert.ok(l.rows.every((r, i) => r.pos === i + 1 && (!i || r.p <= l.rows[i - 1].p))); assert.ok(l.spot > 0 && l.spot < 4); assert.equal(a.board.page('1', 'me', ids[0]).rows.find(r => r.me).pos, a.board.spot(ids[0], '1')); assert.equal(a.board.page('1', 0, ids[26]).spot, 0); assert.equal(a.board.page('2', 0, ids[0]).total, 0); for (const p of [99, -3, NaN, 1e99]) assert.ok(a.board.page('1', p, '').rows.length);
  assert.doesNotMatch(JSON.stringify(l), new RegExp(ids.map(i => i.slice(0, 20)).join('|')), 'keine vollständige Kennung'); await a.flush(); const b = new Profiles({ dir, ...quiet }); await b.open(); assert.deepEqual(b.board.page('1', 1, ids[8]), a.board.page('1', 1, ids[8])); await b.remove(ids[8]); assert.equal(b.board.page('1', 0, ids[8]).total, 25); await b.flush(); assert.ok(new Board());
});
test('Tagessicherung: legt an, räumt auf, heilt ein beschädigtes Profil, Rückspielen holt Verlorenes', async t => {
  const dir = folder(t), id = Profiles.id(Profiles.newKey()), gone = Profiles.id(Profiles.newKey()), a = new Profiles({ dir, ...quiet }); await a.record(id, 'Mia', res()); await a.record(gone, 'Ben', res()); for (let d = 10; d < 28; d++) assert.equal(await a.backup(`2026-11-${d}`), true); assert.equal(await a.backup('2026-11-27'), false); const l = await a.backups(); assert.equal(l.length, 14); assert.equal(l[0], '2026-11-27.json.gz');
  writeFileSync(a.file(id), '{"name":"Mia","xp":'); const b = new Profiles({ dir, ...quiet }); assert.deepEqual([(await b.load(id)).xp, (await b.load(id)).name], [120, 'Mia']); assert.equal(JSON.parse(readFileSync(b.file(id), 'utf8')).xp, 120); rmSync(b.file(gone)); const run = (...o) => execFileSync(process.execPath, ['tools/restore.js', dir, ...o], { encoding: 'utf8' }); assert.match(run(), /2026-11-27 2 Profile/); assert.match(run('2026-11-27'), /1 von 2/); assert.equal(JSON.parse(readFileSync(b.file(gone), 'utf8')).name, 'Ben');
});
