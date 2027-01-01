// Spielbericht und Torszenen über echte Verbindungen: wer was bekommt, wann gebucht wird und was ein Browser nicht darf.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.js';
import { L } from '../shared/core.js';
import { analyse, cleanReport } from '../shared/report.js';
import { open } from '../shared/film.js';

const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (f, what, ms = 9000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(10)) if (await f()) return; assert.fail('Zeit abgelaufen: ' + what); };
let nr = 0; async function setup(t, o = {}) {
  const all = [], app = createApp({ proxy: true, countdownMs: 20, log() {}, ...o }); await new Promise(r => app.http.listen(0, '127.0.0.1', r)); const port = app.http.address().port; t.after(async () => { for (const c of all) c.ws.terminate(); await app.close(); });
  const join = async ({ key, token } = {}) => { const ws = new WebSocket('ws://127.0.0.1:' + port, { headers: { 'x-real-ip': `9.9.${++nr >> 8}.${nr & 255}` } }), c = { ws, got: {}, clips: [], reports: [], errs: [], send: (k, d) => ws.readyState === 1 && ws.send(JSON.stringify({ k, d })) }; all.push(c); ws.on('error', () => {}); ws.on('message', x => { const m = JSON.parse(x); c.got[m.k] = m.d; if (m.k === 'clip') c.clips.push(m.d); if (m.k === 'report') c.reports.push(m.d); if (m.k === 'err') c.errs.push(m.d); }); await new Promise(r => ws.on('open', r)); c.send('hello', { key, token }); await until(() => c.got.hi, 'Anmeldung'); c.key = c.got.hi.key || key; c.token = c.got.hi.token; c.pid = [...app.rooms.tokens.values()].find(q => q.token === c.token)?.pid; return c; };
  /** Zwei Menschen in einer privaten Lobby, Spiel läuft. */
  const duo = async (mode = '1') => { const a = await join(), b = await join(); a.send('join', { kind: 'create', mode, name: 'Anna' }); await until(() => a.got.lobby, 'Lobby'); b.send('join', { kind: 'code', code: a.got.lobby.code, name: 'Ben' }); await until(() => b.got.lobby || b.errs.length, 'Beitritt'); assert.deepEqual(b.errs, []); a.send('set', { ready: 1 }); b.send('set', { ready: 1 }); await until(() => a.got.lobby.players.length === 2 && a.got.lobby.players.every(p => p.ready), 'bereit'); a.send('start'); await until(() => a.got.start && b.got.start, 'Anpfiff'); const r = app.rooms.rooms.get(a.got.lobby.code); for (const c of [a, b]) c.send('in', { list: Array.from({ length: 200 }, (_, n) => ({ n: n + 1, x: 1 })) }); await until(() => r.match.p.every(p => p.fp?.on >= 200), 'mitgespielt'); return { a, b, r, m: r.match }; };
  return { app, rooms: app.rooms, join, duo };
}
/** Anna (Team 0) trifft: Ball kurz vor der Linie, der Server wertet selbst. */
const shoot = async m => { const n = m.sc[0]; await until(() => m.ph === 'play', 'Anstoß', 15000); m.g.forEach(g => { g.off = 1; }); m.touch = 0; Object.assign(m.b, { x: L - 0.8, y: 0.5, z: 0, vx: 20, vy: 0, vz: 0, own: -1 }); await until(() => m.sc[0] > n, 'Tor'); m.g.forEach(g => { g.off = 0; }); }, over = (s, r) => { Object.assign(r.match, { time: Math.max(120, r.match.time), ph: 'end' }); s.rooms.settle(r, r.log); };

test('Tor: Beide Spieler bekommen dieselbe Szene, genau einmal; gebucht wird ein Bericht je Profil', async t => {
  const s = await setup(t), { a, b, r, m } = await s.duo(); await shoot(m); await until(() => a.clips.length && b.clips.length, 'Szene'); await wait(400); assert.equal(a.clips.length, 1); assert.deepEqual(a.clips, b.clips); const c = a.clips[0]; assert.deepEqual([c.k, c.by, c.sc], ['goal', 0, [1, 0]]); assert.ok(open(c, '1').frames.length >= 30);      // der Ball wird hier ins Bild gesetzt, deshalb beginnt die Szene erst dort
  over(s, r); const card = c => s.app.profiles.peek(c.pid); await until(async () => (await card(a)).hist.length && (await card(b)).hist.length, 'gebucht'); const pa = await card(a), pb = await card(b); assert.deepEqual([pa.hist.length, pa.reps.length, pb.reps.length], [1, 1, 1]); assert.equal(pa.hist[0].id, pa.reps[0].id); assert.deepEqual([pa.reps[0].me, pb.reps[0].me], [0, 1]); assert.equal(analyse(pa.reps[0]).players[0].st.g, 1); assert.ok(pa.hist[0].rt >= 10 && pa.hist[0].rt <= 100);
  const xp = pa.xp; s.rooms.settle(r, r.log); await wait(120); assert.equal((await card(a)).xp, xp, 'zweite Abrechnung desselben Spiels'); assert.equal((await card(a)).reps.length, 1);
  a.send('report', { id: pa.hist[0].id }); a.send('report', { id: pa.hist[0].id }); await until(() => a.reports.length === 2, 'Bericht'); assert.deepEqual(cleanReport(a.reports[0]), cleanReport(JSON.parse(JSON.stringify(pa.reps[0])))); assert.equal((await card(a)).xp, xp, 'Öffnen bringt nichts');
  const x = await s.join(); x.send('report', { id: pa.hist[0].id }); x.send('report', { id: { toString: 1 } }); await until(() => x.reports.length || x.errs.length, 'Antwort'); assert.ok(x.reports.every(q => q.none), 'fremde Berichte bleiben verschlossen'); assert.ok(!JSON.stringify(a.reports).includes(b.pid) && !JSON.stringify(a.clips).includes(b.pid), 'keine Kennungen');
});
test('Verbindung weg und wieder da: Szenen kommen nach, abgerechnet wird trotzdem nur einmal', async t => {
  const s = await setup(t), { a, b, r, m } = await s.duo(); await shoot(m); await until(() => a.clips.length, 'Szene'); b.ws.terminate(); await wait(60); let q = await s.join({ key: b.key, token: b.token }); await until(() => q.got.start, 'Wiedereinstieg'); await until(() => q.clips.length === 1, 'Szene nachgereicht'); assert.deepEqual(q.clips[0], a.clips[0]);
  over(s, r); const pid = b.pid || q.pid; await until(async () => (await s.app.profiles.peek(pid)).hist.length, 'gebucht'); const one = await s.app.profiles.peek(pid); q.ws.terminate(); await wait(60); q = await s.join({ key: b.key, token: b.token }); await wait(300); const two = await s.app.profiles.peek(pid); assert.deepEqual([two.xp, two.hist.length, two.reps.length], [one.xp, 1, 1]); q.send('report', { id: one.hist[0].id }); await until(() => q.reports.length, 'Bericht nach dem Neustart'); assert.ok(!q.reports[0].none);
});
test('Ein Browser kann weder Szenen noch Berichte, Tore oder Noten erfinden', async t => {
  const s = await setup(t), { a, b, r, m } = await s.duo(), sc = JSON.stringify(m.sc), tally = JSON.stringify(m.tally.map(q => [q.g, q.a, q.sv])), clip = { v: 1, n: 0, k: 'goal', by: 0, sc: [9, 0], f: [] }; for (const [k, d] of [['clip', clip], ['report', { id: 'x', rep: { sc: [9, 0] }, pl: [] }], ['report', null], ['goal', { by: 0 }], ['end', { sc: [9, 0] }], ['result', { w: 1 }], ['settle', {}], ['skip', {}]]) a.send(k, d); await wait(250);
  assert.equal(JSON.stringify(m.sc), sc); assert.equal(JSON.stringify(m.tally.map(q => [q.g, q.a, q.sv])), tally); assert.equal(b.clips.length, 0); assert.ok(r.match && m.ph !== 'end'); const c = await s.app.profiles.peek(a.pid); assert.equal(c?.reps?.length || 0, 0);
});
test('Szenen gehören zum Spiel, nicht ins Profil: Nichts davon wird gespeichert', async t => {
  const s = await setup(t), { a, r, m } = await s.duo(); await shoot(m); await until(() => a.clips.length, 'Szene'); over(s, r); await until(async () => (await s.app.profiles.peek(a.pid)).hist.length, 'gebucht'); const text = JSON.stringify(await s.app.profiles.peek(a.pid)); assert.ok(!text.includes('"cues"') && text.length < 8000, String(text.length)); assert.ok(!JSON.stringify(a.got.me || {}).includes('"reps"'), 'Berichte gehen nur auf Anfrage hinaus');
});
