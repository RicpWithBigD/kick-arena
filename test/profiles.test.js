// Leistungsdaten, Spielerprofile und Lobby: Vorlagen, Speicherung, Wertung nur durch den Server, Bots, Tausch, Revanche.
import test from 'node:test';
import assert from 'node:assert/strict';
import { keyOf, learn } from './keys.js';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.js';
import { Profiles } from '../server/profiles.js';
import { createMatch, stepMatch, snapshot } from '../shared/match.js';
import { pass, shoot } from '../shared/kick.js';
import { L } from '../shared/core.js';
import { TALLY, readTally, emptyStats, addResult, cleanStats, levelOf, xpFor, total, HISTORY, createTally } from '../shared/stats.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, what) => { for (let i = 0; i < 300; i++) { if (await f()) return; await wait(20); } assert.fail('Zeitüberschreitung: ' + what); };
const folder = t => { const d = mkdtempSync(path.join(tmpdir(), 'ka-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
async function setup(t, options = {}) {
  const app = createApp({ countdownMs: 50, log: () => {}, ...options }); await new Promise(r => app.http.listen(0, '127.0.0.1', r)); t.after(() => app.close()); const url = 'ws://127.0.0.1:' + app.http.address().port;
  const client = async ({ token, key } = {}) => {
    const ws = new WebSocket(url), c = { ws, got: {}, n: {}, send: (k, d) => ws.readyState === 1 && ws.send(JSON.stringify({ k, d })) }; ws.on('error', () => {});
    ws.on('message', d => { const m = learn(JSON.parse(d)); c.got[m.k] = m.d; c.n[m.k] = (c.n[m.k] || 0) + 1; if (m.k === 'seek' && m.d.st === 'found' && !m.d.me) c.send('accept', { id: m.d.id, yes: 1 }); }); await new Promise(r => ws.on('open', r)); c.send('hello', { token, key: key || keyOf(token) }); await until(() => c.got.hi && c.got.me, 'Anmeldung'); return c;
  };
  return { app, client, match: () => [...app.rooms.rooms.values()][0].match, room: () => [...app.rooms.rooms.values()][0] };
}
/** Laufendes Match zum Abpfiff bringen. */
const over = (m, sc) => { m.ph = 'play'; m.tl = 0.01; m.sc = sc; };

// ---------- Zählen im Match ----------
const four = () => { const m = createMatch({ roster: [0, 1, 2, 3].map(i => ({ team: i < 2 ? 0 : 1, bot: 0 })), seed: 3, level: 0 }); while (m.ph !== 'play') stepMatch(m); m.g.forEach(g => { g.off = 1; }); m.p[2].x = m.p[3].x = -20; m.p[2].z = 14; m.p[3].z = -14; m.events.length = 0; return m; };
const place = (m, j, x, z) => { Object.assign(m.p[j], { x, z, vx: 0, vz: 0, ry: Math.PI / 2, kcd: 0, stun: 0 }); }, ball = (m, x, z) => Object.assign(m.b, { x, y: 0.24, z, vx: 0, vy: 0, vz: 0, own: -1 });
const fire = (m, j) => { m.p[j].kcd = 0; shoot(m, m.p[j], { ...m.p[j].i, pw: 0.7, m: 1, tx: L, ty: 1, tz: 0 }); for (let i = 0; i < 200 && m.ph === 'play'; i++) stepMatch(m); };

test('Vorlage: Pass, Annahme, Tor. Vorlage und Pass zählen beim Passgeber, Tor und Schuss beim Schützen', () => {
  const m = four(); place(m, 0, 10, 0); place(m, 1, 18, 0); ball(m, 10.8, 0); pass(m, m.p[0], m.p[0].i, m.p[1]); for (let i = 0; i < 240 && m.b.own !== 1; i++) stepMatch(m); assert.equal(m.b.own, 1, 'Pass kommt an'); fire(m, 1);
  assert.equal(m.ph, 'goal'); const e = m.events.find(q => q[0] === 'goal'); assert.deepEqual([e[1], e[4]], [1, 0]); assert.deepEqual([m.tally[0].a, m.tally[0].ps, m.tally[1].g, m.tally[1].sh, m.tally[0].g], [1, 1, 1, 1, 0]); assert.deepEqual(m.goals[0].slice(0, 3), [0, 1, 0]);
});
test('Keine Vorlage, wenn der Gegner dazwischen am Ball war oder der Anstoß alles zurücksetzt', () => {
  const m = four(); place(m, 0, 10, 0); place(m, 1, 20, 0); m.touch = 0; stepMatch(m); m.touch = 2; stepMatch(m); ball(m, 20.7, 0); fire(m, 1); assert.equal(m.ph, 'goal'); assert.equal(m.tally[0].a, 0); assert.equal(m.tally[1].g, 1);
  while (m.ph !== 'play') stepMatch(m); assert.equal(m.flow.prev, -1); m.g.forEach(g => { g.off = 1; }); place(m, 0, 20, 0); place(m, 2, -20, 14); place(m, 3, -20, -14); place(m, 1, 0, 10); ball(m, 20.7, 0); fire(m, 0); assert.equal(m.tally[1].a, 0, 'das alte Tor ist keine Vorlage fürs neue');
});
test('Eigentor zählt nicht als Tor, Endstand liefert Werte aller Spieler und die Torfolge', () => {
  const m = four(); m.touch = 2; m.shot = null; Object.assign(m.b, { x: L - 0.6, y: 0.5, z: 0, vx: 20, vz: 0, own: -1 }); for (let i = 0; i < 20 && m.ph === 'play'; i++) stepMatch(m); assert.deepEqual([m.sc[0], m.tally[2].og, m.tally[2].g], [1, 1, 0]);
  while (m.ph !== 'play') stepMatch(m); m.tl = 0.01; while (m.ph !== 'end') stepMatch(m); const s = snapshot(m).s; assert.equal(s.pl.length, 4); assert.equal(readTally(s.pl[2]).og, 1); assert.equal(s.pl[0].length, TALLY.length); assert.equal(s.goals.length, 1); assert.equal(s.goals[0][4], 1);
});
test('Zählen ändert das Spiel nicht: gleicher Startwert, Summen passen zum Ergebnis', () => {
  const m = createMatch({ roster: [0, 1, 2, 3].map(i => ({ team: i < 2 ? 0 : 1, bot: 1 })), seed: 21, time: 120, level: 2 }); for (let i = 0; i < 60 * 260 && m.ph !== 'end'; i++) stepMatch(m); assert.equal(m.ph, 'end');
  const sum = k => m.tally.reduce((s, t) => s + t[k], 0); assert.equal(sum('g') + sum('og'), m.sc[0] + m.sc[1]); assert.equal(m.goals.length, m.sc[0] + m.sc[1]); assert.ok(sum('a') <= sum('g')); assert.equal(sum('sh'), m.stats.shots[0] + m.stats.shots[1]); assert.ok(sum('ps') > 5, 'Pässe ' + sum('ps'));
});

// ---------- Statistik und Speicherung ----------
const res = (o = {}) => ({ t: 1000, mode: '1', bots: 0, sc: [2, 1], w: 1, left: 0, st: { ...createTally(), g: 2, a: 1, sh: 4 }, vs: ['Ben'], ...o });
test('Statistik: je Modus getrennt, Bots eigene Gruppe, Verlauf begrenzt, Stufe steigt', () => {
  const s = emptyStats(); addResult(s, res()); addResult(s, res({ mode: '2', w: 0, sc: [0, 3] })); addResult(s, res({ bots: 1 })); assert.deepEqual([s.m['1'].w, s.m['2'].l, s.m.bots.n, s.m.duel.n], [1, 1, 1, 0]); assert.equal(total(s).g, 6);
  assert.equal(xpFor(res()), 125); assert.equal(xpFor(res({ bots: 1 })), 63); assert.equal(xpFor(res({ left: 1 })), 0); assert.deepEqual(levelOf(0), { lv: 1, at: 0, need: 200 }); assert.deepEqual(levelOf(250), { lv: 2, at: 50, need: 300 });
  for (let i = 0; i < 40; i++) addResult(s, res()); assert.equal(s.hist.length, HISTORY);
});
test('Beschädigte oder gefälschte Daten werden bereinigt', () => {
  const s = cleanStats({ xp: -5, m: { 1: { n: 'x', w: Infinity, g: 3.7 }, fremd: { n: 9 } }, hist: [null, { mode: 'x' }, { mode: '1', sc: [1, 'a'], vs: ['<b>Böse</b>'], t: 5 }] }); assert.equal(s.xp, 0); assert.deepEqual([s.m['1'].n, s.m['1'].w, s.m['1'].g], [0, 0, 3]); assert.equal(s.hist.length, 1); assert.doesNotMatch(s.hist[0].vs[0], /[<>]/); assert.deepEqual(cleanStats(null), emptyStats());
});
test('Profile überstehen einen Neustart; in den Dateien steht kein Schlüssel; Löschen entfernt die Datei', async t => {
  const dir = folder(t), key = Profiles.newKey(), id = Profiles.id(key), files = () => readdirSync(dir, { recursive: true }).map(String).filter(f => f.endsWith('.json')), a = new Profiles({ dir, log() {} });
  await a.load(id); assert.equal(files().length, 0, 'ohne Match keine Datei'); await Promise.all([1, 2, 3].map(() => a.record(id, 'Mia', res()))); await a.flush();
  const f = files(); assert.equal(f.length, 1); assert.doesNotMatch(readFileSync(path.join(dir, f[0]), 'utf8'), new RegExp(key)); const b = new Profiles({ dir, log() {} }), p = await b.load(id); assert.deepEqual([p.name, p.m['1'].n, p.hist.length], ['Mia', 3, 3]);
  await b.remove(id); assert.equal(files().length, 0); assert.equal((await b.load(id)).m['1'].n, 0);
});
test('Beschädigte Profildatei wird beiseitegelegt statt überschrieben', async t => {
  const dir = folder(t), id = Profiles.id(Profiles.newKey()), a = new Profiles({ dir, log() {} }); await a.record(id, 'X', res()); writeFileSync(a.file(id), '{"name":"X","xp":'); const b = new Profiles({ dir, log() {} }); assert.equal((await b.load(id)).xp, 0); assert.ok(readdirSync(path.dirname(b.file(id))).some(f => f.endsWith('.defekt')));
});
test('Gerätewechsel: Code gilt einmal und läuft ab', async () => {
  const p = new Profiles({ log() {} }), key = Profiles.newKey(), { code } = p.link(key); assert.equal(p.claim('FALSCH22'), null); assert.equal(p.claim(code.toLowerCase()), key); assert.equal(p.claim(code), null); const q = new Profiles({ linkMs: -1, log() {} }); assert.equal(q.claim(q.link(key).code), null); assert.equal(Profiles.id('kurz'), null); assert.equal(Profiles.id(null), null);
});

// ---------- Online ----------
test('Online-Ergebnis: Sieg und Niederlage stehen in beiden Profilen, auch nach einem Neustart des Servers', async t => {
  const dataDir = folder(t), one = await setup(t, { dataDir }), a = await one.client(), b = await one.client(); a.send('seek', { mode: '1', name: 'Anna' }); b.send('seek', { mode: '1', name: 'Ben' }); await until(() => a.got.st && b.got.st, 'Match');
  const m = one.match(); m.tally[a.got.start.me].g = 2; over(m, a.got.start.me ? [1, 2] : [2, 1]); await until(() => a.got.me.gain !== undefined && b.got.me.gain !== undefined, 'Profil'); assert.deepEqual([a.got.me.m['1'].w, a.got.me.m['1'].g, b.got.me.m['1'].l], [1, 2, 1]); assert.deepEqual(a.got.me.hist[0].vs, ['Ben']); assert.deepEqual(a.got.me.hist[0].sc, [2, 1]); assert.equal(a.got.me.gain, 120); assert.equal(m.g.length, 2);
  await one.app.profiles.flush(); const two = await setup(t, { dataDir }), back = await two.client({ key: a.got.hi.key }); assert.equal(back.got.me.name, 'Anna'); assert.equal(back.got.me.m['1'].w, 1); const other = await two.client(); assert.equal(other.got.me.m['1'].n, 0); assert.notEqual(other.got.hi.key, a.got.hi.key);
});
test('Der Browser kann keine Ergebnisse einreichen', async t => {
  const { client } = await setup(t), a = await client(); for (const k of ['me', 'record', 'result', 'st']) a.send(k, { xp: 9999, m: { 1: { w: 99 } } }); a.send('set', { xp: 9999, pid: 'x', hist: [1] }); await wait(60); const again = await client({ key: a.got.hi.key }); assert.equal(again.got.me.xp, 0);
});
test('Verlassen zählt als Niederlage, der Verbliebene wird normal gewertet', async t => {
  const { client, match } = await setup(t), a = await client(), b = await client(); for (const c of [a, b]) c.send('seek', { mode: '1', name: 'X' }); await until(() => a.got.st && b.got.st, 'Match');
  b.send('leave'); await until(() => b.got.me.gain !== undefined, 'Niederlage'); assert.deepEqual([b.got.me.m['1'].l, b.got.me.hist[0].left, b.got.me.gain], [1, 1, 0]); over(match(), a.got.start.me ? [0, 1] : [1, 0]); await until(() => a.got.me.gain !== undefined, 'Sieg'); assert.equal(a.got.me.m['1'].w, 1);
});
test('Sind alle Gegner vorher gegangen, ist Aufhören ein Sieg, aber ohne XP für ein kaum gespieltes Match; dasselbe Profil gegen sich selbst zählt nicht', async t => {
  const { client, match } = await setup(t), a = await client(), b = await client(); for (const c of [a, b]) c.send('seek', { mode: '1', name: 'X' }); await until(() => a.got.st && b.got.st, 'Match'); b.send('leave'); await until(() => b.got.me.gain !== undefined, 'Niederlage'); a.send('leave'); await until(() => a.got.me.gain !== undefined, 'Sieg'); assert.deepEqual([a.got.me.m['1'].w, a.got.me.m['1'].l, a.got.me.gain, a.got.me.hist[0].left], [1, 0, 0, 0]);
  const c = await client({ key: a.got.hi.key }); a.got.lobby = null; a.send('join', { kind: 'create', mode: '1', name: 'X' }); await until(() => a.got.lobby, 'Lobby'); c.send('join', { kind: 'code', code: a.got.lobby.code, name: 'X' }); await until(() => a.got.lobby.players.length === 2, 'Beitritt'); c.send('set', { ready: 1 }); await until(() => a.got.lobby.ok, 'bereit'); a.send('start'); await until(() => c.got.st, 'Match gegen sich selbst'); over(match(), [1, 0]); await until(() => c.got.st.ph === 'end', 'Ende'); await wait(60); assert.equal((await client({ key: a.got.hi.key })).got.me.m['1'].n, 1);
});
test('Match nur mit Bots: Host startet ohne eigene Bereitmeldung, Ergebnis landet in der Bot-Gruppe, Revanche startet von selbst', async t => {
  const { client, match, room } = await setup(t), a = await client(); a.send('join', { kind: 'create', mode: '2', name: 'A' }); await until(() => a.got.lobby, 'Lobby'); assert.equal(a.got.lobby.ok, 0); a.send('set', { bot: [1, 1] }); await until(() => a.got.lobby.fill[1] === 1, 'ein Bot'); assert.equal(a.got.lobby.ok, 0);
  a.send('set', { bot: [1, 1] }); a.send('set', { bot: [0, 1] }); a.send('set', { bot: [0, 1] }); await until(() => a.got.lobby.ok, 'voll'); assert.deepEqual(a.got.lobby.fill, [1, 2], 'nie mehr Bots als Plätze'); a.send('start'); await until(() => a.got.st, 'Match'); assert.equal(a.got.start.roster.filter(r => r.bot).length, 3);
  a.send('in', { list: Array.from({ length: 200 }, (_, n) => ({ n: n + 1, x: 1 })) }); await until(() => match().p[0].fp?.on >= 200, 'mitgespielt'); over(match(), [1, 0]); await until(() => a.got.me.gain !== undefined, 'Profil'); assert.deepEqual([a.got.me.m.bots.n, a.got.me.m['2'].n], [1, 0]); a.send('back', { ready: 1 }); await until(() => a.n.start === 2, 'Revanche'); assert.equal(room().members.length, 1);
});
test('Lobby: Mensch verdrängt Bot, Plätze einzeln verwaltbar, Aussehen und Stufe für alle sichtbar', async t => {
  const { client } = await setup(t), a = await client(), b = await client(); a.send('join', { kind: 'create', mode: '1', name: 'A', look: [2, 2, 0, 5, 0], nr: 8 }); a.send('set', { bot: [1, 1], level: 2 }); await until(() => a.got.lobby?.fill[1] === 1, 'Bot'); b.send('set', { bot: [1, -1] });
  b.send('join', { kind: 'code', code: a.got.lobby.code, name: 'B' }); await until(() => b.got.lobby, 'Beitritt'); assert.deepEqual(b.got.lobby.fill, [0, 0]); assert.equal(b.got.lobby.level, 2); const p = b.got.lobby.players; assert.deepEqual([p[0].look[0], p[0].nr, p[0].lv, p[1].team], [2, 8, 1, 1]);
  assert.equal(b.got.lobby.ok, 0); b.send('set', { bot: [0, 1], bots: 1, ready: 1 }); await until(() => a.got.lobby.ok, 'nur der Host verwaltet Bots, Gast ist bereit'); assert.equal(a.got.lobby.bots, 0); a.send('start'); await until(() => b.got.st, 'Match');
});
test('Volle Teams tauschen nur mit Zustimmung beider Seiten', async t => {
  const { client } = await setup(t), a = await client(), b = await client(); a.send('join', { kind: 'create', mode: '1', name: 'A' }); await until(() => a.got.lobby, 'Lobby'); b.send('join', { kind: 'code', code: a.got.lobby.code, name: 'B' }); await until(() => b.got.lobby?.players.length === 2, 'Beitritt');
  const team = i => a.got.lobby.players[i].team; b.send('set', { team: 0 }); await until(() => a.got.lobby.players[1].swap && /tauschen/.test(a.got.note), 'Anfrage'); assert.deepEqual([team(0), team(1)], [0, 1]); a.send('set', { team: 1 }); await until(() => team(0) === 1, 'Tausch'); assert.equal(team(1), 0); assert.ok(a.got.lobby.players.every(p => !p.swap));
});
test('Host räumt nur den Platz eines getrennten Spielers', async t => {
  const { client } = await setup(t), a = await client(), b = await client(); a.send('join', { kind: 'create', mode: '1' }); await until(() => a.got.lobby, 'Lobby'); b.send('join', { kind: 'code', code: a.got.lobby.code }); await until(() => a.got.lobby.players.length === 2, 'Beitritt'); const id = b.got.hi.id;
  a.send('kick', { id }); await wait(50); assert.equal(a.got.lobby.players.length, 2, 'Anwesende nicht'); b.ws.terminate(); await until(() => !a.got.lobby.players[1].on, 'weg'); a.send('kick', { id }); await until(() => a.got.lobby.players.length === 1, 'Platz frei');
});
test('Revanche in der privaten Lobby startet, wenn alle wollen; wer noch schaut, wird angezeigt', async t => {
  const { client, match } = await setup(t), a = await client(), b = await client(); a.send('join', { kind: 'create', mode: '1', name: 'A' }); await until(() => a.got.lobby, 'Lobby'); b.send('join', { kind: 'code', code: a.got.lobby.code, name: 'B' }); await until(() => b.got.lobby, 'Beitritt'); b.send('set', { ready: 1 }); await until(() => a.got.lobby.ok, 'bereit'); a.send('start'); await until(() => b.got.st, 'Match'); over(match(), [1, 0]); await until(() => b.got.st.ph === 'end' && a.got.st.ph === 'end', 'Ende');
  a.send('back', { ready: 1 }); await until(() => b.got.lobby.players[0].again, 'Wunsch sichtbar'); assert.equal(b.got.lobby.players[1].stay, 1); assert.equal(b.n.start, 1); b.send('back', { ready: 1 }); await until(() => a.n.start === 2 && b.n.start === 2, 'Revanche');
});
test('Abpfiff verpasst: Wer zurückkommt, erhält den Endstand', async t => {
  const { client, match } = await setup(t), a = await client(), b = await client(); for (const c of [a, b]) c.send('seek', { mode: '1', name: 'X' }); await until(() => a.got.st && b.got.st, 'Match'); b.ws.terminate(); await until(() => a.got.note, 'Abbruch'); over(match(), [3, 0]); await until(() => a.got.st.ph === 'end', 'Ende');
  const back = await client({ token: b.got.hi.token }); await until(() => back.got.st?.ph === 'end', 'Endstand'); assert.deepEqual(back.got.st.sc, [3, 0]); assert.ok(back.got.st.s.pl); assert.equal(back.got.me.m['1'].n, 1);
});
test('Gerätewechsel und Löschen über die Verbindung', async t => {
  const { client, app } = await setup(t), a = await client(), id = Profiles.id(a.got.hi.key); await app.profiles.record(id, 'Mia', res()); a.send('link'); await until(() => a.got.link, 'Code'); const b = await client(); b.send('claim', { code: 'NEINNEIN' }); await until(() => b.got.err, 'falscher Code'); b.send('claim', { code: a.got.link.code }); await until(() => b.got.key, 'Schlüssel'); assert.equal(b.got.key.key, a.got.hi.key);
  const c = await client({ key: b.got.key.key }); assert.equal(c.got.me.name, 'Mia'); const n = c.n.me; c.send('wipe'); await until(() => c.n.me > n, 'gelöscht'); assert.equal(c.got.me.xp, 0); for (let i = 0; i < 10; i++) b.send('claim', { code: 'X' }); await until(() => /Zu viele/.test(b.got.err), 'Bremse gegen Durchprobieren');
});
