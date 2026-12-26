// Schlechte Verbindungen: Aussetzer, verlorene Leitungen, Zweikämpfe mit Verzögerung, Torszene.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.js';
import { createMatch, stepMatch, queueInput, selfState } from '../shared/match.js';
import { createPlayer, stepPlayer, unpackSelf, emptyInput, cleanInput } from '../shared/player.js';
import { seenBy } from '../shared/kick.js';
import { TICK } from '../shared/core.js';
import { Input } from '../client/input.js';
import { Replay, CHEER_TIME } from '../client/replay.js';
import { measure, tackleRate, LINES } from '../tools/netcheck.js';

const duo = [{ peer: 'a', name: 'A', team: 0 }, { peer: 'b', name: 'B', team: 1 }];
const playing = seed => { const m = createMatch({ roster: duo, seed }); while (m.ph !== 'play') stepMatch(m); Object.assign(m.p[0], { x: 0, z: 0 }); Object.assign(m.p[1], { x: 25, z: 15 }); Object.assign(m.b, { x: -25, z: -15 }); return m; };
const wish = n => ({ ...emptyInput(), n, x: Math.sin(n / 9), z: Math.cos(n / 7), s: 1, t: n > 70 ? 1 : 0 });

test('Aussetzer: verspätete Eingaben werden nachgerechnet, keine Zeit zählt doppelt', () => {
  const m = playing(4), me = createPlayer(duo[0]); unpackSelf(me, selfState(m, 0));
  const late = []; let n = 0;
  for (let k = 1; k <= 150; k++) {                            // Schritt 40 bis 65: nichts kommt an, danach alles auf einmal
    const i = wish(++n); stepPlayer(me, cleanInput(i), TICK); late.push(i);
    if (k < 40 || k > 65) queueInput(m, 0, late.splice(0));
    stepMatch(m);
    if (k === 60) { const seen = createPlayer(duo[0]); unpackSelf(seen, selfState(m, 0)); for (const q of late) if (q.n > seen.ack) stepPlayer(seen, cleanInput(q), TICK); assert.ok(Math.hypot(seen.x - me.x, seen.z - me.z) < 0.02, 'Stand während des Aussetzers passt zur Bestätigung'); }
  }
  assert.equal(m.p[0].ack, 150); assert.ok(Math.hypot(m.p[0].x - me.x, m.p[0].z - me.z) < 0.05, `Abweichung ${Math.hypot(m.p[0].x - me.x, m.p[0].z - me.z)}`);
  assert.ok(m.p[0].queue.length <= 3, 'keine dauerhafte Verzögerung');
});

test('Lange ohne Nachricht: Figur bleibt stehen, danach wieder normal', () => {
  const m = playing(5); let n = 0;
  for (let k = 0; k < 20; k++) { queueInput(m, 0, [{ n: ++n, x: 1 }]); stepMatch(m); }
  for (let k = 0; k < 90; k++) stepMatch(m);
  assert.ok(Math.hypot(m.p[0].vx, m.p[0].vz) < 0.1); const x = m.p[0].x;
  queueInput(m, 0, Array.from({ length: 8 }, () => ({ n: ++n, x: 1 }))); stepMatch(m);
  assert.ok(m.p[0].x - x < 0.5, 'kein Zeitsprung als Vorteil'); assert.ok(m.p[0].queue.length <= 3);
});

test('Zweikampf: verzögertes Bild wird ausgeglichen, aber nur begrenzt', () => {
  const fair = tackleRate(0, true, 120), late = tackleRate(0.15, true, 120), none = tackleRate(0.15, false, 120);
  assert.ok(late.ballgewinn > none.ballgewinn + 15, `${none.ballgewinn} -> ${late.ballgewinn}`); assert.ok(Math.abs(late.ballgewinn - fair.ballgewinn) < 12); assert.ok(late.foul < 10);
  const m = playing(6); for (let n = 1; n < 60; n++) { queueInput(m, 0, [{ n, vt: 0.001 }]); stepMatch(m); }
  assert.ok(m.time - seenBy(m, m.p[0]).t < 0.29, 'gefälschte alte Bildzeit bringt nichts');
  queueInput(m, 0, [{ n: 99, vt: 1e9 }]); stepMatch(m); assert.equal(seenBy(m, m.p[0]), null);
});

test('Mobilfunk-Leitung: flüssiges Bild ohne Sprünge', async () => {
  const r = await measure(LINES['Mobilfunk (140 ms, 3 %)'], 7);
  assert.ok(r.eingefroren < 8, `eingefroren ${r.eingefroren} %`); assert.ok(r.sprungMax < 0.6, `Sprung ${r.sprungMax} m`); assert.ok(r.wartezeitMs < 60, `Wartezeit ${r.wartezeitMs} ms`);
});

async function lobby(t) {
  const app = createApp({ countdownMs: 50, log: () => {} }); await new Promise(r => app.http.listen(0, '127.0.0.1', r)); const open = []; t.after(() => { open.forEach(w => w.terminate()); return app.close(); });
  const client = token => new Promise(ok => {
    const ws = new WebSocket('ws://127.0.0.1:' + app.http.address().port), c = { ws, got: {}, ev: [], closed: 0, n: open.push(ws), send: (k, d) => ws.send(JSON.stringify({ k, d })) };
    ws.on('error', () => {}); ws.on('close', code => { c.closed = code; }); ws.on('open', () => c.send('hello', { token }));
    ws.on('message', d => { const m = JSON.parse(d); c.got[m.k] = m.d; if (m.k === 'st') c.ev.push(...m.d.ev); if (m.k === 'hi') ok(c); });
  });
  const until = async (f, what) => { for (let i = 0; i < 200; i++) { if (f()) return; await new Promise(r => setTimeout(r, 20)); } assert.fail('Zeitüberschreitung: ' + what); };
  const a = await client(), b = await client(); for (const c of [a, b]) c.send('join', { kind: 'quick', mode: '1', name: 'X' });
  await until(() => a.got.st && b.got.st, 'Match'); return { app, a, b, client, until, room: [...app.rooms.rooms.values()][0] };
}

test('Leitung bricht unbemerkt weg: neue Verbindung übernimmt das laufende Match', async t => {
  const { b, client, until, room } = await lobby(t), m = room.match, back = await client(b.got.hi.token);
  assert.equal(back.got.hi.resumed, 1); await until(() => back.got.start && back.got.st, 'Wiedereinstieg'); await until(() => b.closed === 4001, 'alte Verbindung beendet');
  await new Promise(r => setTimeout(r, 100)); assert.equal(room.match, m); assert.equal(m.p[back.got.start.me].bot, 0, 'Schließen der alten Leitung wirft den Spieler nicht raus');
});

test('Abgelöste Verbindung kann keine Eingaben mehr einschleusen', async t => {
  const { b, client, until, room } = await lobby(t); room.members[1].send.close = () => {};      // alte Leitung bleibt offen
  const back = await client(b.got.hi.token); await until(() => back.got.start, 'Wiedereinstieg'); const p = room.match.p[back.got.start.me];
  b.send('in', { list: [{ n: 1e6, x: 1 }] }); await new Promise(r => setTimeout(r, 100)); assert.equal(p.ack, 0);
  back.send('in', { list: [{ n: 5, x: 1 }] }); await until(() => p.ack === 5, 'neue Steuerung zählt');
});

test('Tastendruck kürzer als ein Bild geht nicht verloren', t => {
  const on = {}; globalThis.addEventListener = (k, f) => { on[k] = f; }; t.after(() => { delete globalThis.addEventListener; });
  const i = new Input({ addEventListener() {} }), read = () => i.read(1 / 20, [1, 0], true, () => null), hit = code => { on.keydown({ code, target: { tagName: 'BODY' }, preventDefault() {} }); on.keyup({ code }); };
  read(); hit('KeyQ'); hit('KeyE'); hit('Space'); assert.equal(read().tap, true); assert.equal(read().tap, false); read();
  assert.deepEqual([i.state.t, i.state.p, i.state.sh], [1, 1, 1]);
  hit('KeyQ'); i.menu([], null); read(); assert.equal(i.state.t, 1, 'Drücken im Menü wirkt nicht nach');
});

test('Verstopfte Leitung: Spielstände fallen aus, das Torereignis und das Ende kommen trotzdem an', async t => {
  const { b, until, room } = await lobby(t), p = room.members[1], raw = p.send.raw; let dropped = 0;
  p.send.raw = (text, force) => { if (!force) { dropped++; return false; } return raw(text, true); };
  room.match.emit('goal', 0, 0); await until(() => dropped > 5, 'Ausfälle'); assert.ok(!b.ev.some(e => e[0] === 'goal'));
  p.send.raw = raw; await until(() => b.ev.some(e => e[0] === 'goal'), 'Torereignis'); assert.equal(b.ev.filter(e => e[0] === 'goal').length, 1);
  p.send.raw = (text, force) => (force ? raw(text, true) : false); Object.assign(room.match, { ph: 'play', tl: 0.01, sc: [1, 0] }); await until(() => b.got.st.ph === 'end', 'Endstand');
});

test('Schwall nach einem Aussetzer trennt die Verbindung nicht, Dauerfeuer schon', async t => {
  const { a, until } = await lobby(t);
  for (let i = 0; i < 500; i++) a.send('ping', { t: i }); await until(() => a.got.pong?.t === 499, 'Antworten'); assert.equal(a.closed, 0);
  for (let i = 0; i < 1500; i++) a.send('ping', { t: i }); await until(() => a.closed === 1008, 'Trennung');
});

test('Torszene: Jubel, Zeitlupe mit Tor, Überspringen und Abbruch', () => {
  const view = x => ({ ph: 'goal', b: { x, y: 0.3, z: 0 }, p: [{ x, z: 0, ry: 0 }], g: [{ x: 0, y: 0, z: 0 }] }), dt = 1 / 60;
  const run = skipAt => { const r = new Replay(), seen = []; let x = 0; for (let k = 0; k < 100; k++) r.record(view(x += 0.1), dt); r.goal(0, 1); const at = x; for (let k = 0; k < 330; k++) { r.record(view(x += 0.1), dt); if (k === skipAt) r.skip(); const s = r.view(view(x), dt); seen.push(s); } return { seen, at }; };
  const { seen, at } = run(-1), slow = seen.filter(s => s?.slow);
  assert.equal(seen[5].cam.mode, 'cheer'); assert.ok(seen.filter(s => s?.cam.mode === 'cheer').length * dt <= CHEER_TIME + 0.05); assert.ok(slow.length > 150);
  assert.ok(slow[0].v.b.x < at - 5 && slow.at(-1).v.b.x > at, 'zeigt Anlauf und Tor'); for (let k = 1; k < slow.length; k++) assert.ok(slow[k].v.b.x >= slow[k - 1].v.b.x && slow[k].v.b.x - slow[k - 1].v.b.x < 0.2, 'gleichmäßig');
  assert.ok(run(40).seen.slice(41).every(s => s === null), 'Überspringen'); const r = new Replay(); r.goal(0, 1); r.stop(); assert.equal(r.view(view(0), dt), null);
});
