// Karriere: Spielplan, Tabelle, Auf- und Abstieg, Saisonziele, Speicherung und Schutz vor falschen Ergebnissen
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.js';
import { KITS } from '../shared/kits.js';
import { LEVELS } from '../shared/bot.js';
import { TALLY, cleanStats } from '../shared/stats.js';
import { cleanReport, makeReport } from '../shared/report.js';
import { dossier } from '../client/result.js';
import { rivals } from '../client/views.js';
import { applyCareer, applyResult, cleanProgress, emptyProgress } from '../shared/progress.js';
import { BOTTOM, CLUBS, DAYS, DIVS, GOALS, TEAMS, begin, careerView, cleanCareer, emptyCareer, fixture, levelFor, moveOf, named, pairs, playDay, prize, running, standing, table } from '../shared/career.js';

import { dayGain, dayView, goalsView, headView, homeView, navLine, pastView, planView, tableView, tabsView } from '../client/career.js';

const until = async (f, what, ms = 9000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('Zeit abgelaufen: ' + what); await new Promise(r => setTimeout(r, 12)); } };
const fresh = (seed = 5, div = BOTTOM) => { const c = emptyCareer()['1']; c.div = c.best = div; begin(c, seed); return c; };
const day = (c, sc, x = {}) => playDay(c, { n: c.n, day: c.res.length, sc, ot: 0, ...x }, 7), season = (c, win) => { let o; for (let d = 0; d < DAYS; d++) o = day(c, win(d) ? [5, 0] : [0, 5]); return o; };

test('Spielplan: jeder zweimal gegen jeden, einmal daheim, einmal auswärts, abwechselnd', () => {
  const met = new Set(); for (let d = 0; d < DAYS; d++) { const l = pairs(d); assert.equal(new Set(l.flat()).size, TEAMS); l.forEach(p => met.add(p.join())); if (d) assert.notEqual(fixture(d).home, fixture(d - 1).home); } assert.equal(met.size, TEAMS * (TEAMS - 1));
});
test('Vereine: eindeutig, je Liga zehn, mit Trikot; Spielstärke steigt mit der Liga', () => {
  assert.equal(CLUBS.length, BOTTOM * 10); assert.equal(new Set(CLUBS.map(c => c[0])).size, CLUBS.length); for (const [n, k] of CLUBS) assert.ok(n.length <= 16 && KITS[k], n); assert.equal(DIVS.length, BOTTOM + 1);
  for (const s of [1, 2, 3]) for (let d = BOTTOM; d > 1; d--) assert.ok(LEVELS[levelFor(d - 1, s)].aim <= LEVELS[levelFor(d, s)].aim); assert.ok(LEVELS[levelFor(3, 3)].pace > LEVELS[levelFor(3, 1)].pace);
});
test('Tabelle: Punkte, Tordifferenz, Reihenfolge von Hand nachgerechnet', () => {
  const l = pairs(0), res = [l.map((p, k) => [[3, 1, 0], [2, 1, 1], [0, 4, 0], [1, 2, 1]][k])], t = table(res), of = i => t.find(q => q.i === i);
  assert.deepEqual([of(l[0][0]).pts, of(l[0][1]).pts, of(l[1][0]).pts, of(l[1][1]).pts], [3, 0, 2, 1]); assert.equal(t[0].i, l[2][1]); assert.equal(t[7].i, l[2][0]); assert.deepEqual([t[0].gf, t[0].ga, t[0].gd], [4, 0, 4]); assert.deepEqual(t.map(q => q.place), [1, 2, 3, 4, 5, 6, 7, 8]);
  const c = fresh(); for (let d = 0; d < DAYS; d++) { day(c, d % 3 ? [4, 1] : [1, 2]); const q = table(c.res); assert.equal(q.reduce((s, x) => s + x.gd, 0), 0); assert.equal(q.reduce((s, x) => s + x.pts, 0), (d + 1) * 12); assert.ok(q.every(x => x.n === d + 1 && x.w + x.l === x.n && x.ow <= x.w && x.ol <= x.l)); for (let i = 1; i < 8; i++) assert.ok(q[i - 1].pts > q[i].pts || (q[i - 1].pts === q[i].pts && q[i - 1].gd >= q[i].gd)); }
});
test('Auf- und Abstieg: Plätze, Grenzen oben und unten', () => {
  assert.deepEqual([1, 2, 3, 6, 7, 8].map(p => moveOf(p, 3)), [1, 1, 0, 0, -1, -1]); assert.deepEqual([moveOf(1, 1), moveOf(8, BOTTOM)], [0, 0]);
  const c = fresh(9, 3); let o = season(c, () => true); assert.deepEqual([o.end.place, o.end.move, c.div, c.best, running(c)], [1, 1, 2, 2, false]); assert.equal(c.past[0].div, 3); assert.equal(day(c, [1, 0]), null, 'nach Saisonende zählt nichts mehr'); assert.ok(begin(c, 4)); assert.ok(!begin(c, 4)); assert.ok(c.foes.every(i => i >= 30 && i < 40)); o = season(c, () => false); assert.deepEqual([o.end.move, c.div, c.best, c.n, c.past.length], [-1, 3, 2, 2, 2]);
  const top = fresh(1, 1); season(top, () => true); assert.deepEqual([top.div, top.cups], [1, 1]);
});
test('Saisonziele: erstes Mal voll, danach ein Viertel; Serie und Tore zählen richtig', () => {
  const c = fresh(3), a = season(c, () => true); assert.deepEqual(a.end.got, GOALS.map(g => g.id)); assert.equal(a.xp, GOALS.reduce((s, g) => s + g.xp, 0)); c.div = BOTTOM; begin(c, 8); const b = season(c, () => true); assert.equal(b.xp, GOALS.reduce((s, g) => s + prize(g, BOTTOM, 1).xp, 0)); assert.ok(b.xp < a.xp / 3);
  const d = fresh(3); [1, 1, 0, 1, 1, 1].forEach(w => day(d, w ? [1, 0] : [0, 1])); assert.equal(standing(d.res).run, 3); assert.equal(standing(d.res).gf, 5);
});
test('Falscher Spieltag, falsche Saison, doppelte Buchung: nichts geschieht; wer geht, verliert', () => {
  const c = fresh(), was = JSON.stringify(c); for (const e of [{ n: 2, day: 0 }, { n: 1, day: 1 }, { n: 1, day: -1 }, { n: 0, day: 0 }]) assert.equal(playDay(c, { ...e, sc: [9, 0] }, 1), null); assert.equal(JSON.stringify(c), was);
  let o = day(c, [4, 1], { left: 1 }); assert.deepEqual([o.sc, o.w], [[0, 3], 0]); o = day(c, [0, 6], { left: 1 }); assert.deepEqual(o.sc, [0, 6]);
  const x = fresh(77), y = fresh(77); day(x, [2, 1]); day(y, [2, 1]); assert.deepEqual(x, y, 'gleicher Stand, gleiches Ergebnis');
});
test('Gespeicherter Stand: übersteht das Säubern, Unsinn fällt weg, alte Profile bekommen eine leere Karriere', () => {
  const p = emptyProgress(); begin(p.car['2'], 12); for (let i = 0; i < 5; i++) day(p.car['2'], [2, i]); assert.deepEqual(cleanCareer(JSON.parse(JSON.stringify(p.car))), p.car); const full = fresh(); season(full, () => true); assert.deepEqual(cleanCareer({ 1: JSON.parse(JSON.stringify(full)) })['1'], full);
  const old = JSON.parse(JSON.stringify(emptyProgress())); delete old.car; assert.deepEqual(cleanProgress(old).car, emptyCareer());
  for (const bad of [null, 5, [], 'x', { 1: 4 }, { 1: { n: 1e99, div: -4, foes: [1, 1, 2, 3, 4, 5, 6], res: [[1]] } }, { 1: { n: 2, div: 9, foes: 'x', past: [null, { n: 'a' }] } }, JSON.parse('{"__proto__":{"n":1}}')]) { const c = cleanCareer(bad); for (const m of ['1', '2']) { assert.ok(c[m].div >= 1 && c[m].div <= BOTTOM); assert.ok(!c[m].res.length); } }
  assert.ok(!JSON.stringify(careerView(p.car)).includes('seed'));
});
test('Buchung: Match und Spieltag zusammen, dieselbe Kennung nur einmal, Rang und Pass unberührt', () => {
  const p = emptyProgress(), r = { id: 'm1', t: 5e12, mode: '1', team: 0, sc: [3, 1], w: 1, ot: 0, xk: 0.6, why: 'car', st: {}, vs: [], car: { mode: '1', n: 1, day: 0 } }; begin(p.car['1'], 6); const rk = JSON.stringify(p.r), last = applyResult(p, r); applyCareer(p, r, last); assert.equal(p.car['1'].res.length, 1); assert.equal(last.car.w, 1); assert.equal(applyResult(p, r), null); assert.equal(applyCareer(p, r, last), null); assert.equal(p.car['1'].res.length, 1); assert.equal(JSON.stringify(p.r), rk);
});

test('Ansichten: jeder Zustand ohne Lücken, fremde Namen bleiben harmlos', () => {
  const me = { name: '<img src=x>', kit: 3 }, view = c => careerView({ 1: c, 2: c })['1'], look = c => { const v = view(c), h = [homeView(v, me, 0), homeView(v, me, 1), headView(v), pastView(v), goalsView(v)]; if (v.foes.length) h.push(tableView(v, me), tableView(v, me, 1), planView(v, me, 3), ...Array.from({ length: DAYS }, (_, d) => dayView(v, me, d))); const s = h.join(''); assert.doesNotMatch(s, /<img|undefined|NaN|null/); return s; };
  assert.match(look(emptyCareer()['1']), /carNew/); for (let div = 1; div <= BOTTOM; div++) for (const p of [0, 0.5, 1]) { const c = fresh(div * 9, div); assert.match(look(c), /carPlay/); for (let d = 0; d < DAYS; d++) { const r = day(c, (d * 7 % 10) / 10 < p ? [3, 1] : [1, 2], { ot: d % 5 ? 0 : 1 }); for (const up of [0, 20]) assert.doesNotMatch(dayGain({ ...r, up }), /undefined|NaN/); look(c); } assert.match(look(c), /Saison 1 ist zu Ende/); assert.ok(begin(c, 2)); look(c); }
  assert.equal((tabsView(1).match(/class="on"/g) || []).length, 1); assert.match(navLine(null), /Ligen/); const car = emptyCareer(); begin(car['1'], 3); assert.match(navLine(car), /Hofliga, 1. Spieltag/);
});

// ---------- Echte Verbindungen ----------
async function setup(t, options = {}) {
  const app = createApp({ proxy: true, log() {}, ...options }); await new Promise(r => app.http.listen(0, '127.0.0.1', r)); let shut = 0, nr = 0; const close = () => (shut ? null : (shut = 1, app.close())); t.after(close);
  const client = async (name, key) => { const ws = new WebSocket('ws://127.0.0.1:' + app.http.address().port, { headers: { 'x-real-ip': '9.7.1.' + ++nr } }), c = { ws, got: {}, no: [], send: (k, d) => ws.send(JSON.stringify({ k, d })) }; ws.on('error', () => {}); ws.on('message', d => { const m = JSON.parse(d); c.got[m.k] = m.d; if (m.k === 'career' && m.d.a === 'no') c.no.push(m.d.text); }); await new Promise(r => ws.on('open', r)); c.send('hello', key ? { key } : {}); await until(() => c.got.me, 'Profil'); c.key = key || c.got.hi.key; if (name) { c.send('social', { a: 'hello', name }); await until(() => c.got.me.name === name || c.got.me.reg || [...app.profiles.faces.values()].some(f => f.name === name), 'Name'); } return c; };
  const room = () => [...app.rooms.rooms.values()].find(r => r.car && r.match?.ph !== 'end');
  const kick = async (c, mode = '1') => { c.got.start = null; c.send('career', { a: 'play', mode, name: 'Anna' }); await until(() => c.got.start, 'Anpfiff'); return room(); };
  const over = async (c, r, sc, mode = '1') => { const n = c.got.me.car[mode].res.length; r.match.sc = sc; r.match.tl = 0; r.match.ph = 'play'; await until(() => c.got.me.car[mode].res.length > n || c.got.me.car[mode].end, 'Buchung'); };
  return { app, client, room, kick, over, close };
}
test('Online: Saison beginnen, spielen, Neustart, ganze Saison mit Aufstieg', async t => {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'ka-')); t.after(() => rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })); const one = await setup(t, { dataDir }), a = await one.client('Anna'), rank = JSON.stringify(a.got.me.r);
  a.send('career', { a: 'play', mode: '1' }); await until(() => a.no.length === 1, 'ohne Saison kein Anpfiff'); a.send('career', { a: 'new', mode: '1' }); await until(() => a.got.me.car['1'].n === 1, 'Saison'); a.send('career', { a: 'new', mode: '1' }); await until(() => a.no.length === 2, 'keine zweite Saison'); assert.equal(a.got.me.car['1'].seed, undefined);
  let r = await one.kick(a); assert.ok(r.match.tl > 175 && r.match.tl <= 180); assert.equal(a.got.start.roster.length, 2); assert.equal(a.got.start.car.day, 0); await one.over(a, r, [2, 1]); assert.equal(a.got.me.car['1'].res.length, 1); assert.equal(JSON.stringify(a.got.me.r), rank); await one.close();
  const two = await setup(t, { dataDir }), b = await two.client('', a.key); assert.deepEqual(b.got.me.car, a.got.me.car); const coins = b.got.me.coins.b; for (let d = 1; d < DAYS; d++) { r = await two.kick(b); await two.over(b, r, [6, 0]); } const c = b.got.me.car['1']; assert.deepEqual([c.end.place, c.end.move, c.div, c.past.length], [1, 1, BOTTOM - 1, 1]); assert.ok(b.got.me.coins.b > coins); assert.ok(b.got.me.ach.lgup || JSON.stringify(b.got.me.ach).includes('lgup'));
});
test('Online: Fälschungen, Verlassen und zweites Gerät', async t => {
  const { client, kick, over, app, room } = await setup(t), a = await client('Anna'), b = await client('', a.key); a.send('career', { a: 'new', mode: '2' }); await until(() => a.got.me.car['2'].n && b.got.me.car['2'].n, 'beide Geräte'); const before = JSON.stringify(a.got.me.car);
  for (const d of [{ a: 'end', mode: '2', sc: [9, 0] }, { a: 'play', mode: 'duel' }, { a: 'play', mode: '__proto__' }, { a: 'book', mode: '2', day: 0 }, null, 7, { a: 'constructor', mode: '2' }]) a.send('career', d); a.send('result', { sc: [9, 0] }); await new Promise(r => setTimeout(r, 120)); assert.equal(JSON.stringify(a.got.me.car), before);
  let r = await kick(a, '2'); assert.equal(r.match.p.length, 4); assert.equal(r.match.p.filter(p => p.team === 0).length, 2); b.send('career', { a: 'play', mode: '2' }); await until(() => b.no.length, 'zweites Gerät'); assert.equal([...app.rooms.rooms.values()].filter(q => q.car).length, 1); r.match.sc = [7, 0]; r.match.ph = 'play'; a.send('leave'); await until(() => a.got.me.car['2'].res.length === 1, 'Niederlage'); const f = fixture(0), g = a.got.me.car['2'].res[0][f.at]; assert.deepEqual(f.home ? g.slice(0, 2) : [g[1], g[0]], [0, 3]);
  r = await kick(a, '2'); assert.equal(r.car.day, 1); await over(a, r, [1, 0], '2'); assert.equal(room(), undefined);
});
test('Online: Leitung weg über die Frist hinaus zählt als Niederlage, Serverabsturz im Spiel zählt nicht', async t => {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'ka-')); t.after(() => rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })); const one = await setup(t, { dataDir, graceMs: 150 }), a = await one.client('Anna'); a.send('career', { a: 'new', mode: '1' }); await until(() => a.got.me.car['1'].n, 'Saison'); await one.kick(a); a.ws.terminate(); await new Promise(r => setTimeout(r, 900));
  const b = await one.client('', a.key); await until(() => b.got.me.car['1'].res.length === 1, 'Niederlage'); { const f = fixture(0), g = b.got.me.car['1'].res[0][f.at]; assert.ok(f.home ? g[0] < g[1] : g[1] < g[0]); } const s = JSON.stringify(b.got.me.car); await one.kick(b); await one.close(); const two = await setup(t, { dataDir }), c = await two.client('', a.key); assert.equal(JSON.stringify(c.got.me.car), s); const r = await two.kick(c); assert.equal(r.car.day, 1);
});

test('Historie und Berichte nennen den Verein, auch bei Einträgen von früher, und bleiben lesbar', () => {
  const p = emptyProgress(), car = p.car['1']; begin(car, 6); const scs = [[3, 1], [0, 2], [2, 1]], want = []; scs.forEach((sc, d) => { const foe = car.foes[fixture(d).foe - 1], r = { id: 'm' + d, t: 5e12 + d, mode: '1', team: 0, sc, w: sc[0] > sc[1] ? 1 : 0, ot: 0, xk: 0.6, why: 'car', bots: 1, st: {}, vs: ['Davi'], car: { mode: '1', n: 1, day: d, ...(d ? { foe } : {}) } }, last = applyResult(p, r); applyCareer(p, r, last); want.unshift(foe); });
  const stored = cleanStats(JSON.parse(JSON.stringify(p))).hist, before = JSON.stringify(stored); assert.deepEqual(stored.map(h => h.club), [want[0], want[1], undefined], 'neue Einträge merken sich den Verein, alte bleiben, wie sie sind'); const l = named(stored, careerView(p.car)); assert.deepEqual(l.map(h => h.club), want); assert.equal(JSON.stringify(stored), before, 'nur Anzeige');
  assert.equal(rivals(l[2]), CLUBS[want[2]][0]); assert.equal(rivals(stored[2]), 'Davi'); assert.equal(rivals({ car: 1, club: 999, vs: ['<b>'] }), '&#60;b&#62;'); assert.deepEqual(named([{ ...stored[2], sc: [9, 0] }], careerView(p.car)).map(h => h.club), [undefined], 'im Zweifel der alte Name'); assert.deepEqual(named(stored.map(h => ({ ...h, club: undefined })), null).map(h => h.club), [undefined, undefined, undefined]); const gone = { 1: { ...careerView(p.car)['1'], foes: [], res: [] } }; assert.equal(named(stored, gone)[2].club, undefined);
  const roster = [{ name: 'Anna', team: 0 }, { name: 'Davi', team: 1, bot: 1 }], st = TALLY.map(() => 0), make = club => cleanReport(JSON.parse(JSON.stringify(makeReport({ id: 'm1', t: 1, mode: '1', kind: 'car', roster, kits: [0, 4], sc: [2, 1], end: { pl: [st, st], goals: [], saves: [0, 0], poss: [1, 1, 1] }, me: 0, club })))); assert.deepEqual(dossier(make(want[0])).teams.map(t => t.name), ['Anna', CLUBS[want[0]][0]]); assert.equal(make().club, undefined); assert.deepEqual(dossier(make()).teams.map(t => t.name), ['Anna', 'Davi'], 'Bericht von früher'); assert.deepEqual(dossier({ ...make(), club: 999 }).teams.map(t => t.name), ['Anna', 'Davi']);
  const duo = { ...make(want[0]) }; duo.pl = [duo.pl[0], { ...duo.pl[0], n: 'Bo' }, duo.pl[1], duo.pl[1]]; assert.deepEqual(dossier(duo).teams.map(t => t.name), ['Team Anna', CLUBS[want[0]][0]]);
});
