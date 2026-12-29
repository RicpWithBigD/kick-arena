// Rangliste mit echten Verbindungen: 1 gegen 1, 2 gegen 2, Neustart, viele Spieler gleichzeitig, Manipulation und Punkteschieberei. Regeln und Speicherung: progress.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.js';
import { Profiles } from '../server/profiles.js';
import { Rooms } from '../server/rooms.js';
import { PLACE, START, rankWeight, xpWeight } from '../shared/progress.js';
import { BOOTS, PLAYERS } from '../shared/roster.js';

const wait = ms => new Promise(r => setTimeout(r, ms)), quiet = { log() {} };
const until = async (f, what) => { for (let i = 0; i < 400; i++) { if (await f()) return; await wait(15); } assert.fail('Zeitüberschreitung: ' + what); };
const folder = t => { const d = mkdtempSync(path.join(tmpdir(), 'ka-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
let nr = 0;
const over = (m, sc) => { m.ph = 'play'; m.tl = 0.01; m.ot = 0; m.sc = sc; };
async function setup(t, options = {}) {
  const app = createApp({ countdownMs: 20, seekRules: { base: 400, later: 0 }, ...quiet, ...options }); await new Promise(r => app.http.listen(0, '127.0.0.1', r)); let shut = false; const close = () => (shut ? null : (shut = true, app.close())); t.after(close);
  /** ip: vorgetäuschte öffentliche Adresse, wie sie der Verteiler eines Anbieters mitschickt */
  const client = async ({ key, ip = `9.9.${nr >> 8}.${nr++ & 255}` } = {}) => {
    const ws = new WebSocket('ws://127.0.0.1:' + app.http.address().port, { headers: { 'x-real-ip': ip } }), c = { ws, ip, got: {}, n: {}, send: (k, d) => ws.readyState === 1 && ws.send(JSON.stringify({ k, d })) }; ws.on('error', () => {});
    ws.on('message', d => { const m = JSON.parse(d); c.got[m.k] = m.d; c.n[m.k] = (c.n[m.k] || 0) + 1; if (m.k === 'seek' && m.d.st === 'found' && !m.d.me) c.send('accept', { id: m.d.id, yes: 1 }); }); await new Promise(r => ws.on('open', r)); c.send('hello', { key }); await until(() => c.got.hi && c.got.me, 'Anmeldung'); c.key = c.got.hi.key; c.pid = Profiles.id(c.key); return c;
  };
  const roomOf = c => [...app.rooms.rooms.values()].find(r => r.log.some(e => e.pid === c.pid && !e.done) && r.match);
  /** Match aus der Gegnersuche bis zum gebuchten Ergebnis. win: Verbindung, die gewinnt */
  const play = async (list, win, mode = '1') => {
    const n = list.map(c => c.n.start || 0), b = list.map(c => c.n.me); for (const c of list) c.send(mode === 'duel' ? 'join' : 'seek', { kind: 'quick', mode, name: c.name || 'X' }); await until(() => list.every((c, i) => (c.n.start || 0) > n[i]), 'Match'); const r = roomOf(list[0]);
    over(r.match, win.got.start.roster[win.got.start.me].team ? [0, 1] : [1, 0]); await until(() => list.every((c, i) => c.n.me > b[i] && c.got.me.last?.id === r.id), 'Buchung'); list.forEach(c => c.send('leave')); await wait(10); return r;
  };
  return { app, client, play, roomOf, close };
}

test('Online 1 gegen 1: Punkte, Einstufung, Rangliste und Neustart', async t => {
  const dataDir = folder(t), one = await setup(t, { dataDir, proxy: true }), a = await one.client(), b = await one.client(); a.name = 'Anna'; b.name = 'Ben';
  await one.play([a, b], a); assert.deepEqual([a.got.me.last.rk.d, b.got.me.last.rk.d], [32, -32]); assert.equal(a.got.me.r['1'].p + b.got.me.r['1'].p, 2 * START); assert.equal(a.got.me.r['2'].n, 0); assert.equal(a.got.start.rated, 1); a.send('top', { mode: '1' }); await until(() => a.got.top, 'Liste'); assert.equal(a.got.top.total, 0, 'noch niemand eingestuft');
  await one.play([a, b], a); await one.play([a, b], b); assert.ok(a.got.me.ach.ranked); assert.equal(a.got.me.r['1'].n, 3); a.got.top = null; await wait(150); a.send('top', { mode: '1', page: 'me' }); await until(() => a.got.top, 'Liste'); const top = a.got.top; assert.deepEqual(top.rows.map(r => [r.name, r.w, r.l, r.me]), [['Anna', 2, 1, 1], ['Ben', 1, 2, 0]]); assert.equal(top.rows[0].p, a.got.me.r['1'].p);
  await one.close(); const two = await setup(t, { dataDir, proxy: true }), back = await two.client({ key: a.key }); assert.deepEqual(back.got.me.r, a.got.me.r); assert.deepEqual(back.got.me.ach, a.got.me.ach); back.send('top', { mode: '1' }); await until(() => back.got.top, 'Liste nach Neustart'); assert.deepEqual(back.got.top.rows, top.rows);
});
test('Online 2 gegen 2: eigener Rang, Stärkste und Schwächste zusammen, Verlassen kostet, der Verlassene verliert nur die Hälfte', async t => {
  const { app, client, play, roomOf } = await setup(t, { proxy: true }), l = await Promise.all([1, 2, 3, 4].map(() => client())); for (const [i, p] of [1150, 1000, 950, 900].entries()) { const c = [...app.rooms.tokens.values()].find(c => c.pid === l[i].pid), q = await app.profiles.read(l[i].pid); q.r['2'].p = c.rate['2'].p = p; }
  await play(l, l[0], '2'); const team = c => c.got.start.roster[c.got.start.me].team; assert.equal(team(l[0]), team(l[3])); assert.equal(team(l[1]), team(l[2])); assert.deepEqual(l.map(c => c.got.me.last.rk.d > 0), [true, false, false, true]); assert.equal(l[0].got.me.last.rk.d, l[3].got.me.last.rk.d); assert.ok(l.every(c => c.got.me.r['1'].n === 0 && c.got.me.r['2'].n === 1));
  const n = l.map(c => c.n.start); for (const c of l) c.send('seek', { mode: '2', name: 'X' }); await until(() => l.every((c, i) => c.n.start > n[i]), 'zweites Match'); const r = roomOf(l[0]), mate = l.find(c => c !== l[0] && team(c) === team(l[0])); l[0].send('leave'); await until(() => l[0].got.me.last.id === r.id, 'Aufgabe'); const cost = l[0].got.me.last; assert.ok(cost.rk.d < -20 && cost.xp === 0); over(r.match, team(mate) ? [1, 0] : [0, 1]); await until(() => l.every(c => c.got.me.last.id === r.id), 'Buchung'); assert.equal(Math.abs(mate.got.me.last.rk.d * 2 - cost.rk.d) <= 1, true, `${mate.got.me.last.rk.d} / ${cost.rk.d}`); assert.equal(l[0].got.me.r['2'].n, 2, 'die Aufgabe zählt einmal, nicht noch einmal beim Abpfiff');
});
test('Keine Rangpunkte: private Lobby, Bots, Duell, gleicher Anschluss; XP gibt es trotzdem', async t => {
  const { client, app, play, roomOf } = await setup(t, { proxy: true }), a = await client(), b = await client(), twin = await client({ ip: a.ip }); await play([a, b], a, 'duel').catch(() => {}); assert.equal(a.got.me.last?.why, 'duel'); await play([a, twin], a); assert.deepEqual([a.got.me.last.why, a.got.me.last.rk, a.got.me.last.xp > 0, a.got.start.rated], ['net', null, true, 0]);
  const m0 = a.n.me; a.send('join', { kind: 'create', mode: '1', name: 'A' }); await until(() => a.got.lobby?.players.length === 1 && !a.got.lobby.quick, 'Lobby'); b.send('join', { kind: 'code', code: a.got.lobby.code }); await until(() => a.got.lobby.players.length === 2, 'Beitritt'); b.send('set', { ready: 1 }); await until(() => a.got.lobby.ok, 'bereit'); const s = a.n.start; a.send('start'); await until(() => a.n.start > s, 'Start'); over(roomOf(a).match, [1, 0]); await until(() => a.n.me > m0 && b.got.me.last?.why === 'lobby', 'Buchung'); assert.equal(a.got.me.r['1'].n, 0);
  for (const c of [a, b]) c.send('leave'); a.send('join', { kind: 'create', mode: '1', name: 'A' }); await wait(30); a.send('set', { bots: 1 }); await until(() => a.got.lobby.ok, 'Bot'); const m1 = a.n.me; a.send('start'); await until(() => roomOf(a), 'Botmatch'); a.send('in', { list: Array.from({ length: 200 }, (_, n) => ({ n: n + 1, x: 1 })) }); await until(() => roomOf(a).match.p[0].fp?.on >= 200, 'mitgespielt'); over(roomOf(a).match, [9, 0]); await until(() => a.n.me > m1 && a.got.me.last.why === 'bots', 'Botmatch'); assert.equal(a.got.me.r['1'].n, 0); assert.equal(app.profiles.board.page('1', 0, a.pid).total, 0);
});
test('Punkte zuspielen: wiederholte Gegner zählen erst halb, dann nicht mehr; Gegnersuche nicht per Code oder Bot zu umgehen', async t => {
  assert.deepEqual([0, 2, 3, 4, 5].map(rankWeight), [1, 1, 0.5, 0.5, 0]); assert.deepEqual([0, 6, 12].map(xpWeight), [1, 0.5, 0.25]); const { client, play, app } = await setup(t, { proxy: true }), a = await client(), b = await client(), d = [];
  for (let i = 0; i < 7; i++) { await play([a, b], a); d.push(a.got.me.last.rk?.d ?? a.got.me.last.why); } assert.ok(d[4] < d[2] / 1.5, d.join()); assert.deepEqual(d.slice(5), ['often', 'often']); assert.equal(a.got.me.r['1'].n, 5); assert.equal(b.got.me.r['1'].n, 5); assert.ok(a.got.me.last.xp < a.got.me.hist.at(-1).xp);
  a.send('join', { kind: 'quick', mode: 'duel', name: 'A' }); await until(() => a.got.lobby?.quick && a.got.lobby.players.length === 1, 'Suche'); b.send('join', { kind: 'code', code: a.got.lobby.code }); await until(() => /Keine Lobby/.test(b.got.err || ''), 'kein Beitritt per Code'); a.send('set', { bots: 1, bot: [1, 1], mode: '2', level: 0 }); a.send('start'); await wait(60); assert.deepEqual([a.got.lobby.mode, a.got.lobby.quick, a.got.lobby.fill, a.got.lobby.ok], ['duel', 1, [0, 0], 0]); assert.equal(app.rooms.active, 0);
});
test('Neue Profile als Punktelieferanten: Siege gegen frische Gegner bringen halb so viel und höchstens fünf am Tag', async t => {
  const { client, play, app } = await setup(t, { proxy: true }), a = await client(); for (let i = 0; i < PLACE; i++) await play([a, await client()], a); assert.equal(a.got.me.r['1'].n, PLACE); const d = []; for (let i = 0; i < 6; i++) { await play([a, await client()], a); d.push(a.got.me.last.rk?.d ?? a.got.me.last.why); } assert.ok(d[0] <= 10 && d[0] > 0, d.join()); assert.equal(d[5], 'fresh'); assert.ok(app.profiles.board.page('1', 0, a.pid).total === 1);
});
test('Manipulation: Der Browser kann weder Ergebnisse noch Punkte, Titel oder Schuhe erschleichen', async t => {
  const { client, app, play } = await setup(t, { proxy: true }), a = await client(), b = await client(); for (const k of ['last', 'record', 'book', 'result', 'settle', 'rate', '__proto__', 'constructor']) a.send(k, { xp: 9e9, r: { 1: { p: 3000, n: 50 } }, id: 'x', list: [] }); a.send('set', { xp: 9e9, rate: { 1: { p: 3000 } }, pid: b.pid, net: '', title: 'l30' }); a.send('title', { id: 'l30' }); a.send('title', { id: { x: 1 } }); a.send('top', { mode: '__proto__', page: { x: 1 } }); a.send('top', null); await wait(60);
  await play([a, b], a); assert.deepEqual([a.got.me.r['1'].p, a.got.me.title, b.got.me.r['1'].n], [START + 32, '', 1]); a.send('title', { id: 'win10' }); await wait(40); assert.equal(a.got.me.title, ''); a.send('title', { id: 'l1' }); await until(() => a.got.me.title === 'l1', 'freigespielter Titel');
  const boots = BOOTS.length - 1; a.send('join', { kind: 'create', mode: '1', name: 'A', look: [0, 0, 0, boots, 0] }); await until(() => a.got.lobby && !a.got.lobby.quick, 'Lobby'); assert.equal(a.got.lobby.players[0].look[3], PLAYERS[0].boots); assert.equal(a.got.lobby.players[0].title, 'l1'); assert.equal((await app.profiles.card(a.pid)).view.xp, a.got.me.xp); assert.equal('seen' in a.got.me || 'foes' in a.got.me, false);
});
test('Wiederherstellungsschlüssel holt nur vorhandene Profile und lässt sich nicht durchprobieren', async t => {
  const { client, play } = await setup(t, { proxy: true }), a = await client(), b = await client(); await play([a, b], a); const c = await client(); c.send('claim', { key: Profiles.newKey() }); await until(() => /kein Profil/.test(c.got.err || ''), 'unbekannt'); c.send('claim', { key: a.key }); await until(() => c.got.key, 'Schlüssel'); assert.equal(c.got.key.key, a.key); for (let i = 0; i < 9; i++) c.send('claim', { key: Profiles.newKey() }); await wait(60); c.send('claim', { key: a.key }); await until(() => /Zu viele/.test(c.got.err), 'Bremse');
});
test('Viele Spieler gleichzeitig: 30 Matches parallel, jedes in genau zwei Profilen, Punkte bleiben in der Summe gleich', async t => {
  const dataDir = folder(t), { client, app } = await setup(t, { proxy: true, dataDir }), l = await Promise.all(Array.from({ length: 60 }, () => client())); for (const c of l) c.send('seek', { mode: '1', name: 'X' }); await until(() => app.rooms.active === 30 && l.every(c => c.got.start), 'alle Matches'); for (const r of app.rooms.rooms.values()) over(r.match, [1, 0]);
  await until(() => l.every(c => c.got.me.last), 'alle gebucht'); assert.ok(l.every(c => c.got.me.m['1'].n === 1 && c.got.me.r['1'].n === 1)); assert.equal(l.reduce((s, c) => s + c.got.me.r['1'].p, 0), 60 * START); assert.equal(l.reduce((s, c) => s + c.got.me.r['1'].w, 0), 30); await app.profiles.flush(); assert.equal((await app.profiles.ids()).length, 60); assert.deepEqual(readdirSync(path.join(dataDir, '.journal')), []);
});
test('Bricht der Server ein laufendes Match ab, wird nichts gewertet', async t => {
  const dataDir = folder(t), one = await setup(t, { proxy: true, dataDir }), a = await one.client(), b = await one.client(); for (const c of [a, b]) c.send('seek', { mode: '1', name: 'X' }); await until(() => a.got.start && b.got.start, 'Match'); await one.app.drain(0); await one.close(); const p = new Profiles({ dir: dataDir, ...quiet }); assert.equal((await p.load(a.pid)).m['1'].n, 0); assert.ok(new Rooms(quiet));
});
test('Schnellsuche im Freistoß-Duell: Wer nach einem Match weitersucht, findet auch jemanden, der schon woanders wartet', async t => {
  const { client, app, roomOf } = await setup(t, { proxy: true }), a = await client(), b = await client(), c = await client(); for (const x of [a, b]) x.send('join', { kind: 'quick', mode: 'duel', name: 'X' }); await until(() => a.got.start && b.got.start, 'Match'); const r = roomOf(a); over(r.match, [1, 0]); await until(() => a.got.me.last && b.got.me.last, 'Buchung');
  b.send('leave'); a.send('back', { ready: 0 }); await until(() => a.got.lobby.players.length === 1 && !a.got.lobby.playing, 'allein'); c.send('join', { kind: 'quick', mode: 'duel', name: 'C' }); await until(() => c.got.lobby, 'Suche'); await wait(40); assert.equal(app.rooms.rooms.size, 2, 'niemand wird zu jemandem gesetzt, der noch das Ergebnis ansieht');
  a.send('back', { ready: 1 }); await until(() => c.got.start && a.n.start === 2, 'neues Match'); assert.equal(app.rooms.rooms.size, 1);
});
