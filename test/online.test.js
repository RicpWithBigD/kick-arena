// Öffentlicher Betrieb: Lobby mit Aussetzern, Schutz vor Missbrauch, sauberes Beenden, vollständiges 2 gegen 2.
import test from 'node:test';
import assert from 'node:assert/strict';
import { keyOf, learn } from './keys.js';
import { readdirSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.js';
import { resolveFile } from '../server/static.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, what) => { for (let i = 0; i < 300; i++) { if (await f()) return; await wait(20); } assert.fail('Zeitüberschreitung: ' + what); };
function connect(url, { token, hello = true, headers } = {}) {
  const ws = new WebSocket(url, { headers }), c = { ws, got: {}, n: {}, closed: 0, status: 0 };
  c.send = (k, d) => ws.readyState === 1 && ws.send(JSON.stringify({ k, d }));
  ws.on('open', () => { c.open = 1; if (hello) c.send('hello', { token, key: keyOf(token) }); }); ws.on('error', () => {}); ws.on('close', code => { c.closed = code; }); ws.on('unexpected-response', (_, r) => { c.status = r.statusCode; });
  ws.on('message', d => { const m = learn(JSON.parse(d)); c.got[m.k] = m.d; c.n[m.k] = (c.n[m.k] || 0) + 1; if (m.k === 'seek' && m.d.st === 'found' && !m.d.me) c.send('accept', { id: m.d.id, yes: 1 }); }); return c;
}
async function setup(t, options = {}) {
  const app = createApp({ countdownMs: 50, log: () => {}, ...options }); await new Promise(r => app.http.listen(0, '127.0.0.1', r)); t.after(() => app.close());
  const url = 'ws://127.0.0.1:' + app.http.address().port; return { app, url, http: url.replace('ws', 'http'), client: async o => { const c = connect(url, o); await until(() => c.got.hi, 'Anmeldung'); return c; } };
}

test('Private Lobby übersteht den Wechsel in eine andere App, Gastgeber wechselt nur vorübergehend', async t => {
  const { client } = await setup(t), a = await client(); a.send('join', { kind: 'create', mode: '1', name: 'A' }); await until(() => a.got.lobby, 'Lobby');
  const code = a.got.lobby.code; a.ws.terminate(); await wait(120);
  const b = await client(); b.send('join', { kind: 'code', code, name: 'B' }); await until(() => b.got.lobby?.players.length === 2, 'Beitritt trotz Abwesenheit');
  assert.equal(b.got.lobby.host, b.got.hi.id); assert.equal(b.got.lobby.players[0].on, 0);
  const back = await client({ token: a.got.hi.token }); assert.equal(back.got.hi.resumed, 1); await until(() => b.got.lobby.players[0].on === 1, 'Rückkehr'); assert.equal(b.got.lobby.host, back.got.hi.id);
  back.send('set', { ready: 1 }); b.send('set', { ready: 1 }); await until(() => back.got.lobby?.ok, 'bereit'); back.send('start'); await until(() => b.got.st && back.got.st, 'Match');
});
test('Wer zu lange wegbleibt, gibt seinen Platz frei; leere Lobbys verschwinden', async t => {
  const { client, app } = await setup(t, { lobbyGraceMs: 80 }), a = await client(); a.send('join', { kind: 'create', mode: '1' }); await until(() => a.got.lobby, 'Lobby'); a.ws.terminate(); await until(() => !app.rooms.rooms.size, 'Lobby weg'); assert.equal(app.rooms.tokens.size, 0);
});
test('Schnellsuche wartet nicht auf getrennte Spieler', async t => {
  const { client, app } = await setup(t), a = await client(); a.send('join', { kind: 'quick', mode: 'duel' }); await until(() => a.got.lobby, 'Suche'); a.ws.terminate(); await until(() => !app.rooms.rooms.size, 'Platz frei');
});
test('2 gegen 2 mit vier Spielern: Code, Teamwechsel, volles Match, Rematch', async t => {
  const { client, app } = await setup(t, { matchTime: 1 }), a = await client(); a.send('join', { kind: 'create', mode: '2', name: 'A' }); await until(() => a.got.lobby, 'Lobby');
  const all = [a]; for (const n of 'BCD') { const c = await client(); c.send('join', { kind: 'code', code: a.got.lobby.code, name: n }); await until(() => c.got.lobby, n); all.push(c); }
  const extra = await client(); extra.send('join', { kind: 'code', code: a.got.lobby.code }); await until(() => extra.got.err, 'Lobby voll'); assert.match(extra.got.err, /voll/);
  const id = all[1].got.hi.id, team = () => a.got.lobby.players.find(p => p.id === id).team, was = team();
  all[1].send('set', { team: 1 - was }); await until(() => all[1].got.note, 'Team voll'); assert.match(all[1].got.note, /voll/); assert.equal(team(), was); all[1].send('set', { team: 1 - was }); await until(() => a.got.lobby.players.every(p => !p.swap), 'Anfrage zurückgezogen');
  const ready = async () => { for (const c of all) c.send('set', { ready: 1 }); await until(() => a.got.lobby.ok, 'bereit'); a.send('start'); };
  await ready(); await until(() => all.every(c => c.got.start), 'Start'); assert.deepEqual(all.map(c => c.got.start.me).sort(), [0, 1, 2, 3]); assert.ok(a.got.start.roster.every(r => !r.bot));
  const m = [...app.rooms.rooms.values()][0].match; m.sc = [1, 0]; await until(() => all.every(c => c.got.st?.ph === 'end'), 'Abpfiff'); assert.deepEqual(all.map(c => c.got.st.sc.join()), Array(4).fill(a.got.st.sc.join()));
  for (const c of all) c.send('back', { ready: 1 }); await until(() => a.got.lobby.ok, 'Rematch bereit'); a.send('start'); await until(() => all.every(c => c.n.start === 2), 'zweites Match');
});
test('Fremde Webseiten und zu viele Verbindungen werden abgewiesen, eigene Seite nicht', async t => {
  const { url, http } = await setup(t, { maxPerIp: 2, proxy: true, origins: ['https://erlaubt.example'] });
  const bad = connect(url, { headers: { origin: 'https://fremd.example' } }); await until(() => bad.status, 'Ablehnung'); assert.equal(bad.status, 403);
  for (const origin of [http, 'https://erlaubt.example']) { const c = connect(url, { headers: { origin } }); await until(() => c.open, origin); }
  const ip = { 'x-real-ip': '203.0.113.5' }, l = [connect(url, { headers: ip }), connect(url, { headers: ip })]; await until(() => l.every(c => c.open), 'zwei erlaubt');
  const third = connect(url, { headers: ip }); await until(() => third.status, 'dritte'); assert.equal(third.status, 429); l[0].ws.close(); await until(() => l[0].closed, 'zu'); await wait(30); const again = connect(url, { headers: ip }); await until(() => again.open, 'Platz wieder frei');
});
test('Verbindung ohne Anmeldung, Nachrichtenflut und Riesennachricht werden getrennt', async t => {
  const { url, http, client } = await setup(t, { helloMs: 80 }), mute = connect(url, { hello: false }); await until(() => mute.closed, 'stumm'); assert.equal(mute.closed, 1008);
  const flood = await client(); for (let i = 0; i < 1200; i++) flood.send('ping', { t: 1 }); await until(() => flood.closed, 'Flut'); const big = await client(); big.ws.send('x'.repeat(20000)); await until(() => big.closed, 'zu groß');
  assert.equal((await fetch(http + '/health')).status, 200);
});
test('Manipulierte Eingaben ändern weder Tempo noch Spielstand', async t => {
  const { client, app } = await setup(t), a = await client(); a.send('join', { kind: 'create', mode: '1' }); a.send('set', { bots: 1, ready: 1 }); a.send('start'); await until(() => a.got.st, 'Match');
  const m = [...app.rooms.rooms.values()][0].match, p = m.p[a.got.start.me]; m.ph = 'play'; let top = 0, n = 0;
  for (let i = 0; i < 40; i++) { a.send('in', { list: Array.from({ length: 30 }, () => ({ n: ++n, x: 1e9, z: -1e9, s: 99, st: 1, sc: [9, 9], tx: 'NaN', pw: Infinity })) }); await wait(15); top = Math.max(top, Math.hypot(p.vx, p.vz)); }
  a.send('st', { sc: [9, 9] }); a.send('set', { sc: [9, 9], level: 99 }); await wait(50); assert.ok(top > 1 && top < 11, 'Tempo ' + top); assert.ok(m.sc.every(s => s < 2)); assert.ok(Number.isFinite(m.b.x + p.x));
});
test('Neustart: laufende Spieler werden sauber verabschiedet, neue Matches abgelehnt', async t => {
  const { client, app } = await setup(t), a = await client(), late = await client(); a.send('join', { kind: 'create', mode: '1' }); a.send('set', { bots: 1, ready: 1 }); a.send('start'); await until(() => a.got.st, 'Match');
  const done = app.drain(150); late.send('join', { kind: 'create', mode: '1' }); await until(() => late.got.err, 'Ablehnung'); assert.equal(a.closed, 0); await done; assert.equal(a.closed, 1012);
});
test('Produktionsstart: Port und Adresse über Umgebungsvariablen, Zustand abrufbar', async t => {
  const port = 9000 + process.pid % 900, child = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: port, HOST: '0.0.0.0' }, stdio: 'ignore' }); t.after(() => child.kill());
  let s; await until(async () => { try { s = await (await fetch(`http://127.0.0.1:${port}/health?json`)).json(); return true; } catch { return false; } }, 'Start'); assert.equal(s.matches, 0); assert.ok(s.mb > 0);
});
test('Alle Programmteile werden vorgeladen und keine Adresse ist fest eingebaut', () => {
  const html = readFileSync('client/index.html', 'utf8'), pre = [...html.matchAll(/modulepreload" href="([^"]+)"/g)].map(m => m[1]); for (const u of pre) assert.ok(resolveFile(u), u);
  for (const d of ['client', 'shared']) for (const f of readdirSync(d).filter(f => f.endsWith('.js'))) assert.ok(pre.includes(`/${d}/${f}`) || f === 'main.js', f);
  for (const d of ['client', 'shared', 'server']) for (const f of readdirSync(d).filter(f => /\.(js|html)$/.test(f))) assert.doesNotMatch(readFileSync(`${d}/${f}`, 'utf8'), /192\.168\.|https?:\/\/localhost/, f);
});
