// Shop und Inventar: Katalog, Münzen, Kaufregeln, Speicherung, gleichzeitige Käufe, Schreibfehler, Neustart, zweites Gerät und Fälschungen, zum Teil mit echten Verbindungen und echten Matches auf diesem Rechner.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.js';
import { Profiles } from '../server/profiles.js';
import { createTally } from '../shared/stats.js';
import { ACHIEVEMENTS, applyCup, applyResult, cleanProgress, emptyProgress } from '../shared/progress.js';
import { BADGE, BOOTS, PART, cleanLook, defaultLook } from '../shared/roster.js';
import { EPOCH, LISTS, PASS, PRIZE, STEPS, STEP_XP, advance, allowed, fitKit, fitLook, itemName, keyOf, roll, take } from '../shared/season.js';
import { BOTS, DAILY, PAY, PRICE, RARE, SHOP, START, WARE, award, buy, cleanCoins, emptyCoins, pay } from '../shared/shop.js';
import { CATS, SORTS, bare, coinPart, filterView, hoard, infoView, offers, purseView, shelfView, shopLine, source, spots, stockView } from '../client/wares.js';
import { pic } from '../client/season.js';

const DAY = 864e5, NOON = EPOCH + DAY / 2, wait = ms => new Promise(r => setTimeout(r, ms)), quiet = { log() {} };
const until = async (f, what) => { for (let i = 0; i < 400; i++) { if (await f()) return; await wait(15); } assert.fail('Zeitüberschreitung: ' + what); };
const folder = t => { const d = mkdtempSync(path.join(tmpdir(), 'ka-')); t.after(() => rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })); return d; };
let nr = 0; const st = o => ({ ...createTally(), ...o }), foe = () => String(++nr).padStart(12, '0');
const res = (o = {}) => ({ t: NOON, id: 's' + nr++, mode: '1', bots: 0, sc: [2, 1], w: 1, left: 0, ff: 0, sec: 300, st: st({ g: 2 }), vs: ['Ben'], foes: [foe()], rk: null, why: '', ...o });
/** Ein Match so buchen wie der Server (server/profiles.js) */
const play = (p, o) => { const r = res(o), l = applyResult(p, r); if (l) { advance(p, r, l); pay(p, r, l); } return l; };
const rich = (n = 5000) => { const p = emptyProgress(); p.coins.in += n; p.coins.b += n; return p; }, sane = p => { const c = p.coins; assert.ok(Number.isInteger(c.b) && c.b >= 0 && c.b === c.in - c.out, JSON.stringify(c)); };
const cheap = SHOP.filter(w => !w.ach && w.cost === 150).map(w => w.id), dear = SHOP.find(w => w.cost === 1400).id;

// ---------- Katalog ----------
test('Katalog: jede Kennung einmal, jedes Teil vorhanden, mit Name, Text, Seltenheit und Preis', () => {
  assert.equal(WARE.size, SHOP.length); assert.ok(SHOP.length >= 30); assert.ok(new Set(SHOP.map(w => w.kind)).size >= 10, 'genug verschiedene Arten');
  for (const w of SHOP) { assert.equal(w.id, `${w.kind}:${w.i}`); assert.ok(LISTS[w.kind][w.i], w.id); assert.ok(itemName([w.kind, w.i]).length > 2 && w.text.length > 10 && /[.?!]$/.test(w.text), w.id); assert.ok(RARE[w.rare]); assert.equal(w.cost, w.ach ? 0 : PRICE[w.rare], w.id); if (w.ach) assert.ok(ACHIEVEMENTS.some(a => a.id === w.ach), w.id); assert.ok(w.kind === 'kit' || w.i < 100, 'passt ins Aussehen'); }
  assert.ok(START >= Math.min(...SHOP.filter(w => !w.ach).map(w => w.cost)), 'Startguthaben reicht für ein erstes Teil');
});
test('Jedes Teil hat genau eine Quelle: Grundausstattung, Stufe, Saison, Shop oder Erfolg', () => {
  for (const w of SHOP) assert.ok(!PRIZE.has(w.id), w.id + ' gibt es auch in einer Saison'); for (const [kind, i] of PASS.flatMap(p => p.items)) assert.ok(!WARE.has(`${kind}:${i}`));
  for (const kind in LISTS) for (let i = 0; i < LISTS[kind].length; i++) { const k = `${kind}:${i}`, free = allowed(kind, i, 99, {}); assert.equal(free, !PRIZE.has(k) && !WARE.has(k), k); if (!free) assert.ok(allowed(kind, i, 0, { [k]: 1 }), k); }
  for (const w of SHOP.filter(q => q.kind === 'boots')) assert.ok(!BOOTS[w.i][4], 'gekaufte Schuhe brauchen keine Stufe');
});
test('Nichts aus dem Shop wirkt auf das Spiel', () => {
  for (const f of ['match', 'kick', 'ball', 'keeper', 'bot', 'duel', 'referee', 'player']) assert.doesNotMatch(readFileSync(`shared/${f}.js`, 'utf8'), /(shop|season)\.js/, f);
});

// ---------- Münzen ----------
test('Münzen: Match, Sieg, Tore und Aufgaben zählen, höchstens so viele wie erlaubt am Tag', () => {
  const p = emptyProgress(); assert.equal(p.coins.b, START); const l = play(p); assert.ok(l.c.n >= PAY.match + PAY.win + 2); assert.equal(l.c.b, p.coins.b); assert.equal(l.c.parts.reduce((s, q) => s + q[1], 0), l.c.n); assert.equal(p.coins.b, START + l.c.n);
  for (let i = 0; i < 40; i++) { play(p, { st: st({ g: 30 }) }); sane(p); assert.ok(p.coins.n <= DAILY); } assert.equal(p.coins.n, DAILY); const l2 = play(p); assert.ok(l2.c.parts.some(q => q[0] === 'Tagesgrenze erreicht')); const b = p.coins.b; play(p, { t: NOON + DAY }); assert.ok(p.coins.b > b, 'morgen gibt es wieder welche'); assert.ok(p.coins.log.length <= 30);
});
test('Farmen lohnt nicht: Aufgeben, Blitzsieg, Bots, derselbe Gegner, dieselbe Buchung', () => {
  const p = emptyProgress(); for (const o of [{ left: 1, w: 0 }, { ff: 1, sec: 20 }]) { const l = play(p, o); assert.equal(l.c.parts.filter(q => q[0] !== 'Neue Stufe' && !/Aufgabe/.test(q[0])).length, 0); }
  const q = emptyProgress(); for (let i = 0; i < 60; i++) play(q, { bots: 1, foes: [] }); assert.equal(q.coins.m, BOTS); assert.equal(q.coins.n, BOTS);
  const same = foe(), r = emptyProgress(), got = []; for (let i = 0; i < 14; i++) { const n = r.foes.c[same] || 0, xk = n < 3 ? 1 : n < 6 ? 0.5 : 0.1, l = play(r, { foes: [same], xk }); got.push(l.c.parts.filter(e => !/Aufgabe|Stufe/.test(e[0])).reduce((s, e) => s + e[1], 0)); } assert.ok(got[0] > 0 && got.at(-1) === 0, got.join()); assert.ok(got.every((v, i) => !i || v <= got[i - 1]));
  const once = res({ id: 'gleich' }), a = applyResult(p, once); advance(p, once, a); pay(p, once, a); const b = JSON.stringify(p); assert.equal(applyResult(p, once), null); assert.equal(JSON.stringify(p), b);
});
test('Turnier zahlt einmal, ohne Fairness nichts', () => {
  const p = emptyProgress(), r = { cup: 1, id: 'c1', t: NOON, mode: '1', name: 'Cup', place: '', wins: 2, final: 1, won: 1, fair: 1 }, l = applyCup(p, r); advance(p, r, l); pay(p, r, l); assert.ok(l.c.n >= 15 + 20 + 20 + 60); assert.equal(applyCup(p, r), null); const q = { ...r, id: 'c2', fair: 0 }, m = applyCup(p, q), b = p.coins.b; if (m) { advance(p, q, m); pay(p, q, m); assert.equal(m.c.parts.filter(e => /Turnier|Runde|Finale/.test(e[0])).length, 0); } assert.ok(p.coins.b - b < 60); sane(p);
});

// ---------- Kaufregeln ----------
test('Kaufen: nur mit echtem Preis, genug Guthaben, einmal; Erfolge kann man nicht kaufen', () => {
  const p = emptyProgress(), k = cheap[0], w = WARE.get(k), same = f => { const v = JSON.stringify(p); const n = f(); assert.equal(JSON.stringify(p), v, 'nichts verändert'); return n; };
  for (const id of [null, undefined, 5, {}, [], '', 'kit:0', 'kit:9', 'kit:999', '__proto__', 'constructor', k + ' ', [k]]) assert.equal(same(() => buy(p, id, 150, NOON)), 'none', String(id));
  for (const c of [0, -150, 149, 151, '150', null, undefined, NaN, Infinity, { valueOf: () => 150 }]) assert.equal(same(() => buy(p, k, c, NOON)), 'price', String(c));
  assert.equal(same(() => buy(p, dear, 1400, NOON)), 'poor'); for (const q of SHOP.filter(e => e.ach)) assert.equal(same(() => buy(p, q.id, q.cost, NOON)), 'ach');
  assert.equal(buy(p, k, w.cost, NOON), ''); assert.equal(p.coins.b, START - w.cost); assert.equal(p.own[k], NOON); assert.equal(same(() => buy(p, k, w.cost, NOON)), 'own'); assert.equal(same(() => buy(p, cheap[1], 150, NOON)), 'poor'); sane(p);
  const all = rich(50000); for (const q of SHOP) if (!q.ach) assert.equal(buy(all, q.id, q.cost, NOON), '', q.id); sane(all); assert.equal(all.coins.out, SHOP.reduce((s, q) => s + q.cost, 0));
});
test('Belohnungen für Erfolge kommen einmal in die Sammlung, Saisonbelohnungen und Käufe liegen nebeneinander', () => {
  const p = rich(); p.ach.goal50 = NOON; assert.deepEqual(award(p), ['emblem:7']); assert.deepEqual(award(p), []); assert.equal(p.own['emblem:7'], NOON); roll(p, NOON); p.s.xp = STEP_XP * STEPS; const n = take(p, 'all', NOON).length; assert.equal(buy(p, cheap[0], 150, NOON), ''); assert.equal(Object.keys(p.own).length, n + 2); assert.deepEqual(take(p, 'all', NOON), []); const back = cleanProgress(JSON.parse(JSON.stringify(p))); assert.deepEqual(back.own, p.own); assert.deepEqual(back.coins, p.coins);
});
test('Beschädigte oder gefälschte Guthaben werden bereinigt, alte Profile bekommen einmal das Startguthaben', () => {
  assert.deepEqual(cleanCoins({}), emptyCoins()); assert.deepEqual(cleanCoins(null), emptyCoins()); assert.equal(cleanCoins({ coins: { b: 1e9, in: 200, out: 50 } }).coins.b, 150, 'Guthaben ist immer Verdientes minus Ausgegebenes'); assert.equal(cleanCoins({ coins: { in: 100, out: 900 } }).coins.b, 0); assert.equal(cleanCoins({ coins: { in: -5, out: 'x', log: [[1, 2], 'x', [NOON, 5, 'm']] } }).coins.log.length, 1);
  const p = emptyProgress(); buy(p, cheap[0], 150, NOON); for (let i = 0; i < 3; i++) { const q = cleanProgress(JSON.parse(JSON.stringify(p))); assert.equal(q.coins.b, 0, 'kein zweites Startguthaben'); }
});
test('Tragen darf man Gekauftes erst nach dem Kauf', () => {
  const l = cleanLook([0, 16, 13, 22, 0, 11, 11, 5, 5, 3, 2, 3]), fit = fitLook(l, 99, {}); for (const k in PART) if (k !== 'who') assert.ok(allowed(k, fit[PART[k]], 99, {}), k); const own = Object.fromEntries(SHOP.map(w => [w.id, 1])); assert.deepEqual(fitLook(l, 0, own), l); assert.equal(fitKit(18, {}), 0); assert.equal(fitKit(18, own), 18);
  for (const kind of [...Object.keys(PART).slice(1), 'title', 'kit']) if (kind !== 'title') assert.ok(allowed(kind, bare(kind, defaultLook(3)), 99, {}), 'Ablegen geht immer: ' + kind);
});

// ---------- Speicherung ----------
test('Speichern: gleichzeitige Käufe, Schreibfehler, Neustart', async t => {
  const dir = folder(t), open = async () => { const p = new Profiles({ dir, keep: true, clock: () => NOON, ...quiet }); await p.ready; return p; }, id = 'b'.repeat(32); let ps = await open(); assert.equal((await ps.buy(id, cheap[0], 150)).no, 'name', 'ohne Namen kein gespeichertes Profil'); await ps.register(id, 'Anna', defaultLook(0));
  const l = await Promise.all(Array.from({ length: 30 }, () => ps.buy(id, cheap[0], 150))); assert.deepEqual(l.map(q => q.no).sort(), ['', ...Array(29).fill('own')]); assert.equal((await ps.load(id)).coins.b, 0);
  for (let i = 0; i < 6; i++) await ps.record(id, 'Anna', res()); let v = await ps.load(id); const can = Math.floor(v.coins.b / 150); assert.ok(can >= 1 && can < cheap.length - 1); const m = await Promise.all(cheap.slice(1).map(k => ps.buy(id, k, 150))); assert.equal(m.filter(q => !q.no).length, can, 'nur so viele, wie das Guthaben hergibt'); assert.ok(m.filter(q => q.no).every(q => q.no === 'poor')); v = await ps.load(id); assert.equal(v.coins.b, v.coins.in - v.coins.out);
  ps = await open(); const w = await ps.load(id); assert.deepEqual([w.own, w.coins], [v.own, v.coins]);
  for (let i = 0; i < 8; i++) await ps.record(id, 'Anna', res()); const vor = await ps.load(id), left = cheap.find(k => !vor.own[k]), real = ps.write; assert.ok(vor.coins.b >= 150); const copy = structuredClone([vor.own, vor.coins]); ps.write = async () => { throw new Error('Platte voll'); }; await assert.rejects(ps.buy(id, left, 150)); assert.deepEqual([(await ps.load(id)).own, (await ps.load(id)).coins], copy, 'nichts abgezogen, nichts bekommen'); ps.write = real; assert.equal((await ps.buy(id, left, 150)).no, '');
  const f = readdirSync(dir, { recursive: true }).map(String).find(n => n.includes(id) && n.endsWith('.json')), file = path.join(dir, f), raw = JSON.parse(readFileSync(file, 'utf8')); raw.coins.b = 999999; writeFileSync(file, JSON.stringify(raw)); ps = await open(); assert.notEqual((await ps.load(id)).coins.b, 999999);
});

// ---------- Echte Verbindungen ----------
async function setup(t, options = {}) {
  const app = createApp({ countdownMs: 20, proxy: true, clock: () => NOON, ...quiet, ...options }); await new Promise(r => app.http.listen(0, '127.0.0.1', r)); let shut = false; const close = () => (shut ? null : (shut = true, app.close())); t.after(close);
  const client = async (name, key, gear) => {
    const ws = new WebSocket('ws://127.0.0.1:' + app.http.address().port, { headers: { 'x-real-ip': `9.7.${nr >> 8}.${nr++ & 255}` } }), c = { ws, name, got: {}, shop: [], send: (k, d) => ws.readyState === 1 && ws.send(JSON.stringify({ k, d })) }; ws.on('error', () => {});
    ws.on('message', d => { const m = JSON.parse(d); c.got[m.k] = m.d; if (m.k === 'shop') c.shop.push(m.d); }); await new Promise(r => ws.on('open', r)); c.send('hello', key ? { key } : {}); await until(() => c.got.me, 'Profil'); c.key = key || c.got.hi.key; c.pid = Profiles.id(c.key); if (name) { c.send('social', { a: 'hello', name, ...gear }); await until(() => app.profiles.faces.get(c.pid), 'Anmeldung'); } return c;
  };
  const give = async (c, n) => { await app.profiles.queue(c.pid, async () => { const p = await app.profiles.read(c.pid); p.coins.in += n; p.coins.b += n; await app.profiles.write(c.pid, p); }); };
  return { app, client, give, close };
}
test('Online: kaufen, anziehen, im Match sehen; Neustart und zweites Gerät behalten alles', async t => {
  const dataDir = folder(t), one = await setup(t, { dataDir }), a = await one.client('Anna'), b = await one.client('Ben'); await one.give(a, 3000);
  a.send('shop', { a: 'buy', id: 'kit:18', cost: 1400 }); a.send('shop', { a: 'buy', id: 'kit:18', cost: 1400 }); await until(() => a.shop.length === 2, 'Antworten'); assert.deepEqual(a.shop.map(d => d.a), ['got', 'no']); assert.equal(a.shop[0].b, 1750); assert.equal(a.got.me.coins.b, 1750); a.send('shop', { a: 'buy', id: 'face:4', cost: 1400 }); await until(() => a.got.me.own['face:4'], 'Maske');
  const look = [2, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 0], mine = cleanLook(look); a.send('join', { kind: 'create', mode: '1', name: 'Anna', kit: 18, nr: 7, look }); await until(() => a.got.lobby, 'Lobby'); b.send('join', { kind: 'code', code: a.got.lobby.code, name: 'Ben', kit: 19, look }); await until(() => a.got.lobby.players.length === 2, 'Beitritt'); b.send('set', { ready: 1 }); a.send('set', { ready: 1 }); await until(() => { a.send('start'); return a.got.start && b.got.start; }, 'Anpfiff');
  const s = b.got.start, he = s.roster.find(p => p.name === 'Anna'), me = s.roster.find(p => p.name === 'Ben'); assert.deepEqual(he.look, mine, 'der Gegner sieht die Maske'); assert.equal(me.look[PART.face], 0, 'nicht gekauft, nicht getragen'); assert.ok(s.kits.some(k => k >> 1 === 18)); assert.ok(!s.kits.some(k => k >> 1 === 19));
  await until(() => a.got.gear?.at, 'Ausrüstung gespeichert'); const at = a.got.gear.at; await one.close();
  const two = await setup(t, { dataDir }), c = await two.client('', a.key), g = c.got.me.gear; assert.deepEqual([g.look, g.kit, g.nr, g.at], [mine, 18, 7, at]); assert.equal(c.got.me.coins.b, 350); assert.ok(c.got.me.own['kit:18'] && c.got.me.own['face:4']);
  c.send('join', { kind: 'create', mode: '1', name: 'Anna', kit: 0, nr: 3, look: defaultLook(5), eq: 0 }); await until(() => c.got.lobby, 'Lobby'); assert.equal(c.got.lobby.players[0].kit, 18, 'ein Gerät mit altem Stand überschreibt das Profil nicht');
  c.send('set', { kit: 3 }); await until(() => c.got.gear?.at > at, 'umgezogen'); const d = await two.client('', a.key); assert.equal(d.got.me.gear.kit, 3);
});
test('Online: Fälschungen, Dauerfeuer und Sammelbestellungen bringen nichts', async t => {
  const { client, give, app } = await setup(t), a = await client('Anna'), vor = JSON.stringify([a.got.me.coins, a.got.me.own]);
  for (const d of [null, 5, 'x', [], {}, { a: 'buy' }, { a: 'buy', id: dear, cost: 0 }, { a: 'buy', id: dear, cost: 1400 }, { a: 'buy', id: cheap[0], cost: -1000 }, { a: 'buy', id: cheap[0], cost: '150' }, { a: 'buy', id: { toString: 1 }, cost: 150 }, { a: 'buy', id: '__proto__', cost: 150 }, { a: 'buy', id: 'emblem:7', cost: 0 }, { a: 'give', id: cheap[0] }, { a: 'coins', n: 1e6 }]) a.send('shop', d);
  for (const k of ['buy', 'coins', 'own', 'pay', 'award', 'gear']) a.send(k, { b: 1e9, own: { [dear]: 1 }, at: 9e15 }); a.send('hello', { key: a.key, coins: { b: 1e9, in: 1e9 }, own: { [dear]: 1 } }); await wait(200); const c = await client('', a.key); assert.equal(JSON.stringify([c.got.me.coins, c.got.me.own]), vor); assert.ok(a.shop.every(d => d.a === 'no'));
  const all = SHOP.filter(w => !w.ach); await give(c, 600); for (const w of all) c.send('shop', { a: 'buy', id: w.id, cost: w.cost }); await until(() => c.shop.length >= all.length, 'alle Antworten'); const v = await app.profiles.load(c.pid); assert.ok(v.coins.b >= 0 && v.coins.out <= START + 600); assert.equal(v.coins.out, Object.keys(v.own).reduce((s, k) => s + WARE.get(k).cost, 0)); assert.equal(c.shop.filter(d => d.a === 'got').length, Object.keys(v.own).length);
  for (let i = 0; i < 90; i++) c.send('shop', { a: 'buy', id: cheap[0], cost: 150 }); await until(() => c.shop.some(d => /schnell/.test(d.text)), 'Bremse'); const f = await client(); f.send('shop', { a: 'buy', id: cheap[0], cost: 150 }); await until(() => f.shop.length, 'Antwort'); assert.match(f.shop[0].text, /Namen/);
});

// ---------- Ansicht ----------
test('Startseite: Highlights und Tagesauswahl wechseln pünktlich, ohne Doppelte, und verstecken nichts', () => {
  const seen = new Set(); for (let d = 0; d < 400; d++) { const t = NOON + d * DAY, h = spots(t), all = [...h.top, ...h.daily]; assert.equal(h.top.length, 2); assert.equal(h.daily.length, 6); assert.equal(new Set(all).size, 8); for (const l of [h.top, h.daily]) assert.equal(new Set(l.map(id => WARE.get(id).kind)).size, l.length, 'jedes von anderer Art'); for (const id of all) { assert.ok(!WARE.get(id).ach); seen.add(id); } assert.ok(h.top.every(id => WARE.get(id).rare > 2));
    assert.deepEqual(spots(t + h.day - 1).daily, h.daily); assert.notDeepEqual(spots(t + h.day).daily, h.daily); assert.deepEqual(spots(t + h.week - 1).top, h.top); assert.equal(new Date(t + h.week).getUTCDay(), 1, 'Wechsel am Montag'); assert.equal((t + h.day) % DAY, 0); }
  assert.equal(seen.size, SHOP.filter(w => !w.ach).length, 'jedes Teil kommt einmal dran');
  const p = rich(400), own = { look: defaultLook(4), kit: 0, title: '' }, s = { cat: 0, sort: 'pick', hide: 0 }, h = shelfView(p, own, s, '', NOON); assert.equal(new Set([...h.matchAll(/shopPick:([\w.]+)/g)].map(m => m[1])).size, SHOP.length); assert.match(h, /Neue in /); for (const other of [{ ...s, cat: 2 }, { ...s, hide: 1 }, { ...s, sort: 'cheap' }]) assert.doesNotMatch(shelfView(p, own, other, '', NOON), /shead/);
});
test('Ansicht: Preise, Besitz und Gründe stimmen, nichts Fremdes wird ausgeführt', () => {
  const p = rich(400), own = { look: defaultLook(4), kit: 0, title: '' }, s = { cat: 0, sort: 'pick', hide: 0 }, q = { cat: 0, sort: 'new', from: 0, view: 1 }; buy(p, 'kit:17', 150, NOON); p.own['kit:9'] = NOON - 5; p.own['title:s1a'] = NOON - 9; p.own[`emblem:${BADGE + 1}`] = 1;
  const h = shelfView(p, own, s, 'kit:17'); assert.equal((h.match(/data-a="shopPick:/g) || []).length, SHOP.length); assert.equal((h.match(/Gehört dir/g) || []).length, 1); assert.equal(offers(p, { ...s, hide: 1 }).length, SHOP.length - 1); assert.equal(offers(p, { ...s, cat: 1 }).length, 5); const cost = offers(p, { ...s, sort: 'dear' }).map(w => w.cost); assert.deepEqual(cost, [...cost].sort((a, b) => b - a));
  assert.deepEqual(hoard(p, q).map(e => e.id), ['kit:17', 'kit:9', 'title:s1a', `emblem:${BADGE + 1}`]); assert.deepEqual(hoard(p, { ...q, from: 1 }).map(e => e.id), ['kit:17']); assert.deepEqual([source(['kit', 9]), source(['kit', 17]), source(['emblem', 7]), source(['kit', 0])], [2, 1, 3, 0]);
  assert.match(infoView(p, own, 'kit:16', 1), /shopBuy:kit\.16/); assert.match(infoView(p, own, 'kit:16', 1), /shopReset/); assert.match(infoView(p, own, dear, 0), /Dir fehlen noch 1\.000 Münzen/); assert.doesNotMatch(infoView(p, own, dear, 0), /shopBuy:/); assert.match(infoView(p, own, 'kit:17', 0), /shopWear:kit\.17/); assert.match(infoView(p, { ...own, kit: 17 }, 'kit:17', 0), /shopOff:kit/); assert.doesNotMatch(infoView(p, own, 'kit:0', 0), /shopOff/); assert.match(infoView(p, own, 'emblem:7', 0), /50/); assert.match(infoView(p, own, 'kit:9', 0), /Belohnung aus Saison 1/); assert.doesNotMatch(infoView(null, own, 'kit:16', 0), /shopBuy/);
  const stock = stockView(p, own, { ...q, view: 0 }, ''); assert.match(stock, /shopFind:face/); assert.equal((stock.match(/<button/g) || []).length, 13); for (const [, v] of (stock + h).matchAll(/data-a="(\w+):/g)) assert.ok(['shopPick', 'shopFind'].includes(v));
  const evil = '"><img onerror=1>', bad = { ...p, own: { ...p.own }, coins: { ...p.coins, log: [[NOON, 5, evil]] } }; const every = [h, stock, purseView(bad, NOON), purseView(null), stockView(null, own, q, ''), stockView(p, own, q, ''), infoView(p, own, '', 0), shopLine(p), shopLine(null), coinPart(null), coinPart({ n: 20, parts: [['Match beendet', 10], [evil, 10]], b: 300 }), ...[0, 1].flatMap(tab => CATS.map((_, cat) => filterView(tab, tab ? { ...q, cat } : { ...s, cat }, p))), ...SHOP.map(w => infoView(p, own, w.id, 0) + pic([w.kind, w.i], own.look))]; for (const x of every) assert.doesNotMatch(x, /undefined|NaN|<img onerror/);
  for (const [i, l] of SORTS.entries()) for (const [k] of l) assert.equal((i ? hoard(p, { ...q, sort: k }) : offers(p, { ...s, sort: k })).length, i ? 4 : SHOP.length); assert.equal(CATS.slice(1).flatMap(c => c[1]).length, CATS[0][1].length, 'jede Art in genau einer Abteilung'); assert.match(shopLine(p), /leisten/); assert.equal(coinPart({ n: 0, parts: [], b: 5 }), '');
});
