import test from 'node:test';
import assert from 'node:assert/strict';
import { keyOf, learn } from './keys.js';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.js';
import { VENUES, cleanVenue } from '../shared/venues.js';
import { LOOKS } from '../client/venues.js';
import { resolveFile } from '../server/static.js';

const wait = ms => new Promise(r => setTimeout(r, ms));

async function setup(t, options = {}) {
  const app = createApp({ countdownMs: 50, log: () => {}, ...options });
  await new Promise(r => app.http.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const url = `127.0.0.1:${app.http.address().port}`;
  const client = async token => {
    const ws = new WebSocket('ws://' + url), c = { ws, got: {}, n: {}, me: null };
    ws.on('error', () => {});
    ws.on('message', d => { const m = learn(JSON.parse(d)); c.got[m.k] = m.d; c.n[m.k] = (c.n[m.k] || 0) + 1; if (m.me) c.me = m.me; if (m.k === 'seek' && m.d.st === 'found' && !m.d.me) c.send('accept', { id: m.d.id, yes: 1 }); });
    await new Promise(r => ws.on('open', r));
    c.send = (k, d) => ws.send(JSON.stringify({ k, d }));
    c.until = async (f, what) => { for (let i = 0; i < 200; i++) { if (f(c)) return; await wait(20); } assert.fail('Zeitüberschreitung: ' + what); };
    c.send('hello', { token, key: keyOf(token) }); await c.until(x => x.got.hi, 'hi');
    return c;
  };
  return { app, url, client };
}

for (const mode of ['1', 'duel']) test(`Schnellsuche ${mode}: zwei Spieler starten automatisch und erhalten Spielstände`, async t => {
  const { client } = await setup(t), a = await client(), b = await client();
  a.send(mode === 'duel' ? 'join' : 'seek', { kind: 'quick', mode, name: 'Anna' }); b.send(mode === 'duel' ? 'join' : 'seek', { kind: 'quick', mode, name: 'Ben' });
  await a.until(c => c.n.st > 20, 'Spielstände'); await b.until(c => c.n.st > 20, 'Spielstände');
  assert.equal(a.got.start.roster.length, 2); assert.equal(!!a.got.st.d, mode === 'duel'); assert.ok(VENUES[a.got.start.venue]); assert.equal(a.got.start.venue, b.got.start.venue); assert.notEqual(a.got.start.me, b.got.start.me);
});

test('Private 2v2-Lobby mit Code, Teamwechsel, Bots und Eingaben', async t => {
  const { client, app } = await setup(t), a = await client(), b = await client();
  a.send('join', { kind: 'create', mode: '1', name: '<b>A</b>' }); await a.until(c => c.got.lobby, 'Lobby');
  assert.ok(!/[<>]/.test(a.got.lobby.players[0].name));
  a.send('set', { mode: '2', bots: 1, level: 2, venue: 2 });
  b.send('join', { kind: 'code', code: a.got.lobby.code.toLowerCase(), name: 'B' }); await b.until(c => c.got.lobby, 'Beitritt');
  b.send('set', { team: 0 }); await b.until(c => c.got.lobby.players[1]?.team === 0, 'Teamwechsel');
  b.send('start'); await b.until(c => c.got.err, 'nur Host startet');
  a.send('set', { ready: 1 }); b.send('set', { ready: 1 }); await a.until(c => c.got.lobby.ok, 'bereit');
  a.send('start'); await a.until(c => c.got.st, 'Match');
  assert.equal(a.got.start.roster.length, 4); assert.deepEqual([a.got.start.venue, b.got.start.venue], [2, 2]);
  a.send('in', { list: [{ n: 1, x: 1 }, { n: 2, x: 1 }] }); await a.until(c => c.me && c.me[0] === 2, 'Bestätigung der Eingabe');
  assert.equal([...app.rooms.rooms.values()][0].match.level, 2);
});

test('Trikots: beide sehen dieselbe Auswahl, Ähnliches weicht aus, auch nach Wiedereinstieg', async t => {
  const { client } = await setup(t), a = await client(), b = await client();
  a.send('seek', { mode: '1', name: 'A', kit: 3, nr: 23 }); await a.until(c => c.got.seek, 'Suche'); b.send('seek', { mode: '1', name: 'B', kit: 999, nr: 'x' }); b.send('set', { kit: 3, nr: 5 });
  await a.until(c => c.got.start, 'Start'); await b.until(c => c.got.start, 'Start');
  assert.deepEqual(a.got.start.kits, [6, 7]); assert.deepEqual(b.got.start.kits, [6, 7]); assert.deepEqual(a.got.start.roster.map(r => r.nr), [23, 5]);
  const token = b.got.hi.token; b.ws.terminate(); await a.until(c => c.got.note, 'Abbruch'); const back = await client(token); await back.until(c => c.got.start, 'Wiedereinstieg'); assert.deepEqual(back.got.start.kits, [6, 7]);
});

test('Verbindungsabbruch: Bot übernimmt, Rückkehr in dasselbe Match', async t => {
  const { client, app } = await setup(t), a = await client(), b = await client();
  a.send('seek', { mode: '1', name: 'A' }); b.send('seek', { mode: '1', name: 'B' });
  await b.until(c => c.got.st, 'Match');
  const token = b.got.hi.token, j = b.got.start.me, m = [...app.rooms.rooms.values()][0].match;
  b.ws.terminate(); await a.until(() => m.p[j].bot === 1, 'Bot');
  const back = await client(token);
  assert.equal(back.got.hi.resumed, 1); await back.until(c => c.got.st && c.got.start, 'Wiedereinstieg');
  assert.equal(back.got.start.me, j); assert.equal(m.p[j].bot, 0);
});

test('Rematch nach Spielende', async t => {
  const { client, app } = await setup(t), a = await client(), b = await client();
  for (const c of [a, b]) c.send('seek', { mode: '1', name: 'X' });
  await a.until(c => c.got.st, 'Match');
  const m = [...app.rooms.rooms.values()][0].match; m.ph = 'play'; m.tl = 0.01; m.sc = [2, 1];
  await a.until(c => c.got.st.ph === 'end', 'Ende'); await b.until(c => c.got.st.ph === 'end', 'Ende');
  assert.ok(a.got.st.s); a.send('back', { ready: 1 }); b.send('back', { ready: 1 });
  await a.until(c => c.n.start === 2, 'zweites Match');
});

test('Fehler in einem Raum beendet weder Server noch andere Räume', async t => {
  const { client, app, url } = await setup(t), a = await client(), b = await client();
  for (const c of [a, b]) { c.send('join', { kind: 'create', mode: '1' }); c.send('set', { bots: 1, ready: 1 }); c.send('start'); await c.until(x => x.got.st, 'Match'); }
  app.rooms.rooms.get(a.got.lobby.code).match.p = null;
  await a.until(c => c.got.abort, 'Abbruchmeldung');
  const n = b.n.st; await b.until(c => c.n.st > n + 5, 'anderer Raum läuft weiter');
  assert.equal(await (await fetch(`http://${url}/health`)).text(), 'ok');
});

test('Stadien: jedes hat ein Aussehen, fremde Werte werden zu Zufall', () => {
  assert.equal(LOOKS.length, VENUES.length); for (const v of [9, -5, 1.5, '1', null, NaN]) assert.equal(cleanVenue(v), -1);
});

test('Unsinnige Nachrichten bringen den Server nicht zum Absturz', async t => {
  const { client, url } = await setup(t), a = await client();
  for (const s of ['', '{', 'null', '5', '{"k":5}', '{"k":"in","d":{"list":[null,1,{"n":"x"}]}}', '{"k":"join","d":null}', '{"k":"set","d":[]}', '{"k":"in","d":{"list":"abc"}}', '{"k":"constructor"}']) a.ws.send(s);
  await wait(150);
  assert.equal(await (await fetch(`http://${url}/health`)).text(), 'ok');
});

test('Dateiauslieferung: nur freigegebene Ordner', async t => {
  const { url } = await setup(t);
  for (const p of ['/', '/client/main.js', '/shared/match.js', '/vendor/three/build/three.module.js']) assert.equal((await fetch(`http://${url}${p}`)).status, 200, p);
  for (const p of ['/server.js', '/package.json', '/.git/config', '/client/%2e%2e/server.js', '/client/..%2fpackage.json', '/shared']) assert.equal((await fetch(`http://${url}${p}`)).status, 404, p);
  assert.equal(resolveFile('/client/../server.js'), null); assert.equal(resolveFile('/%'), null);
});
