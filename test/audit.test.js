// Schutz gegen Überlastung und Mehrfachwertung, jeweils so nachgestellt, wie es in der Prüfung 1.0 vorher gelungen ist
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { gunzipSync } from 'node:zlib';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.js';
import { Profiles, save } from '../server/profiles.js';

const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (f, what, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(10)) if (await f()) return; assert.fail('Zeit abgelaufen: ' + what); };
const folder = t => { const d = mkdtempSync(path.join(tmpdir(), 'ka-audit-')); t.after(() => rmSync(d, { recursive: true, force: true, maxRetries: 8, retryDelay: 80 })); return d; };
let nr = 0; async function setup(t, o = {}) {
  const logs = [], all = [], app = createApp({ proxy: true, countdownMs: 20, log: (...a) => logs.push(a.map(String).join(' ')), ...o }); await new Promise(r => app.http.listen(0, '127.0.0.1', r)); const port = app.http.address().port; t.after(async () => { for (const c of all) c.ws.terminate(); await app.close(); });
  const join = async ({ key, ip = `8.8.${++nr >> 8}.${nr & 255}`, name } = {}) => { const ws = new WebSocket('ws://127.0.0.1:' + port, { headers: { 'x-real-ip': ip } }), c = { ws, got: {}, errs: [], notes: [], send: (k, d) => ws.readyState === 1 && ws.send(JSON.stringify({ k, d })) }; all.push(c); ws.on('error', () => {}); ws.on('message', x => { const m = JSON.parse(x); c.got[m.k] = m.d; if (m.k === 'err') c.errs.push(m.d); if (m.k === 'note') c.notes.push(m.d); }); await new Promise(r => ws.on('open', r)); c.send('hello', { key }); await until(() => c.got.hi, 'Anmeldung'); c.key = c.got.hi.key || key; c.pid = Profiles.id(c.key); if (name) { c.send('social', { a: 'hello', name }); await until(() => c.got.social?.reg, 'Name'); } return c; };
  const bots = async c => { delete c.got.start; delete c.got.lobby; const n = c.errs.length; c.send('join', { kind: 'create', mode: '1', name: 'Solo' }); await until(() => c.got.lobby || c.errs.length > n, 'Lobby'); c.send('set', { bots: 1 }); c.send('set', { ready: 1 }); c.send('start'); await until(() => c.got.start || c.errs.length > n, 'Anpfiff'); return c.got.start && app.rooms.rooms.get(c.got.lobby.code); };
  const get = (p, ip, { read = true, headers = {} } = {}) => new Promise((ok, no) => { const r = http.get({ host: '127.0.0.1', port, path: p, headers: { 'x-real-ip': ip, ...headers } }, s => { if (!read) return ok({ st: s.statusCode, s, r }); const l = []; s.on('data', d => l.push(d)); s.on('end', () => ok({ st: s.statusCode, h: s.headers, b: Buffer.concat(l) })); s.on('error', no); }); r.on('error', no); });
  return { app, rooms: app.rooms, logs, join, bots, get, port };
}

test('Dateien: unverändert ausgeliefert, gepackt nur einmal, nie abgeholte Downloads füllen den Speicher nicht', async t => {
  const s = await setup(t), glb = readFileSync('client/assets/heads.glb'), a = await s.get('/client/assets/heads.glb', '1.1.1.1'); assert.equal(a.st, 200); assert.ok(a.b.equals(glb)); assert.equal(+a.h['content-length'], glb.length);
  const many = await Promise.all(Array.from({ length: 12 }, () => s.get('/client/main.js', '1.1.1.1', { headers: { 'accept-encoding': 'gzip' } }))), src = readFileSync('client/main.js'); for (const r of many) { assert.equal(r.h['content-encoding'], 'gzip'); assert.ok(gunzipSync(r.b).equals(src)); }
  assert.ok((await s.get('/client/main.js', '1.1.1.1')).b.equals(src), 'ohne gzip'); assert.equal((await s.get('/client/main.js', '1.1.1.1', { headers: { 'if-none-match': a.h.etag } })).st, 200); assert.equal((await s.get('/client/assets/heads.glb', '1.1.1.1', { headers: { 'if-none-match': a.h.etag } })).st, 304);
  const was = process.memoryUsage().rss, open = await Promise.all(Array.from({ length: 80 }, (_, i) => s.get('/client/assets/heads.glb', '1.1.2.' + i, { read: false }))); await wait(300); const more = (process.memoryUsage().rss - was) / 1048576; for (const o of open) o.r.destroy(); assert.ok(more < 90, `80 offene Downloads belegen ${Math.round(more)} MB, früher über 220`); assert.equal((await s.get('/health', '1.1.1.1')).st, 200);
});
test('Verbrauch je Anschluss: normale Besuche bleiben weit darunter, ein Dauerdownload wird gebremst, andere merken nichts', async t => {
  const s = await setup(t, { traffic: 0.05 }); let n = 0, last; for (; n < 40; n++) { last = await s.get('/client/assets/heads.glb', '2.2.2.2'); if (last.st !== 200) break; } assert.equal(last.st, 429); assert.equal(n, Math.ceil(30e6 / (statSync('client/assets/heads.glb').size + 8000))); assert.ok(+last.h['retry-after'] > 0);
  assert.equal((await s.get('/', '2.2.2.2')).st, 429); assert.equal((await s.get('/health', '2.2.2.2')).st, 200); assert.equal((await s.get('/', '2.2.2.3')).st, 200); const c = await s.join({ ip: '2.2.2.2' }); assert.ok(c.got.hi, 'spielen geht weiter');
});
test('Zwölf freie Matches je Anschluss, verlassene machen zuerst Platz, bei Überlast beginnt keines', async t => {
  const s = await setup(t), ip = '3.3.3.3', l = [], live = () => [...s.rooms.rooms.values()].filter(r => r.match && r.match.ph !== 'end').length; for (let i = 0; i < 12; i++) { const c = await s.join({ ip }); assert.ok(await s.bots(c)); l.push(c); }
  const x = await s.join({ ip }); await s.bots(x); assert.match(x.errs.at(-1), /sehr viele Spiele/); assert.equal(live(), 12); const other = await s.join(); assert.ok(await s.bots(other), 'anderer Anschluss'); assert.equal(live(), 13);
  l[4].ws.terminate(); await until(() => [...s.rooms.rooms.values()].some(r => r.match && r.members.every(p => !p.send)), 'verlassen'); x.send('start'); await until(() => x.got.start, 'Platz wurde frei'); assert.equal(live(), 13); assert.ok(l.every((c, i) => i === 4 || [...s.rooms.rooms.values()].some(r => r.match && r.members.some(p => p.pid === c.pid))), 'keinem Anwesenden wird das Spiel genommen');
  s.rooms.load = 5; const y = await s.join(); y.send('join', { kind: 'create', mode: '1', name: 'Y' }); await until(() => y.got.lobby, 'Lobby'); y.send('set', { bots: 1 }); y.send('set', { ready: 1 }); s.rooms.load = 5; y.send('start'); await until(() => y.errs.length || y.got.start, 'Antwort'); assert.match(y.errs[0], /gerade voll/); assert.equal(live(), 13);
});
test('Ein Profil in mehreren Fenstern: gleichzeitige Botspiele zählen einmal, nacheinander zählen alle', async t => {
  const s = await setup(t), a = await s.join({ name: 'Anna' }), l = [a]; for (let i = 0; i < 4; i++) l.push(await s.join({ key: a.key })); const rooms = [], play = async (c, r) => { c.send('in', { list: Array.from({ length: 200 }, (_, n) => ({ n: n + 1, x: 1 })) }); await until(() => r.match.p[0].fp?.on >= 200, 'mitgespielt'); }; for (const c of l) { const r = await s.bots(c); await play(c, r); rooms.push(r); } assert.equal(new Set(rooms).size, 5);
  const end = r => { Object.assign(r.match, { time: 120, ph: 'end' }); r.match.sc = [3, 1]; s.rooms.settle(r, r.log); }, card = () => s.app.profiles.peek(a.pid); await wait(5); for (const r of rooms) end(r); await until(async () => (await card()).hist.length, 'gebucht'); await wait(80); const xp = (await card()).xp, h = (await card()).hist.length; assert.equal(h, 1); assert.equal(l.reduce((n, c) => n + c.notes.filter(x => /anderen Fenster/.test(x)).length, 0), 4);
  a.send('leave'); await wait(40); let r = await s.bots(a); await play(a, r); end(r); await until(async () => (await card()).hist.length === 2, 'nächstes Spiel zählt'); const two = (await card()).xp; assert.ok(two > xp);
  a.send('leave'); await wait(40); r = await s.bots(a); a.send('in', { list: Array.from({ length: 300 }, (_, n) => ({ n: n + 1 })) }); await wait(60); end(r); await until(() => a.notes.some(x => /nicht mitgespielt/.test(x)), 'Hinweis'); await wait(60); assert.equal((await card()).xp, two, 'Herumstehen bringt nichts');
});
test('Sechsmal so viele Eingaben über eine echte Verbindung machen nicht schneller, Ball und Ort lassen sich nicht setzen', async t => {
  const s = await setup(t), run = async many => { const c = await s.join(), r = await s.bots(c), m = r.match, p = m.p[0]; await until(() => m.ph === 'play', 'Anstoß', 15000); m.p.slice(1).forEach(q => Object.assign(q, { x: 30, z: -18 })); Object.assign(p, { x: -20, z: 12, vx: 0, vz: 0 }); Object.assign(m.b, { x: 30, z: -18, vx: 0, vz: 0 }); const t0 = m.time, x0 = p.x; let n = 0; for (const end = Date.now() + 1500; Date.now() < end; await wait(16)) c.send('in', { list: Array.from({ length: many }, () => ({ n: ++n, x: 1, z: 0, s: 1, px: 40, vx: 99, st: 1, b: { x: 40 } })), b: { x: 40 }, px: 40 }); return [(p.x - x0) / Math.abs(m.time - t0), m.sc[0]]; };
  const [[a, g1], [b, g2]] = [await run(1), await run(6)]; assert.ok(a > 3, `ehrlich ${a}`); assert.ok(b < a * 1.12, `${b.toFixed(2)} statt ${a.toFixed(2)} m/s`); assert.equal(g1 + g2, 0);
});
test('Wer nichts abholt, wird getrennt; Unsinn füllt das Protokoll nicht', async t => {
  const s = await setup(t), a = await s.join(); a.ws._socket.pause(); const c = [...s.rooms.tokens.values()].find(q => q.pid === a.pid); for (let i = 0; i < 4000 && c.send; i++) { c.send('note', 'x'.repeat(4000)); if (i % 200 === 0) await wait(1); } await until(() => !c.send || !s.app.wss?.clients.size || s.rooms.tokens.get(c.token)?.gone, 'getrennt');
  const b = await s.join(); for (let i = 0; i < 12; i++) { for (const k of ['ping', 'top', 'set', 'claim']) b.send(k, { mode: { toString: 1 }, t: { toString: 1 }, code: { toString: 1 } }); await wait(60); } await wait(100); const n = s.logs.filter(x => /Fehler bei Nachricht/.test(x)).length; assert.ok(n > 0 && n <= 20, `${n} Zeilen`); assert.equal((await s.get('/health', '9.1.1.1')).st, 200);
});
test('Fast voller Datenträger: Fortschritt wird weiter gespeichert, neue Spieler und Sicherungen warten', async t => {
  const dir = folder(t), s = await setup(t, { dataDir: dir }), p = s.app.profiles; await p.ready; assert.ok(p.free > 0 && !p.tight); assert.ok(JSON.parse((await s.get('/health?json', '1.1.1.9')).b).platzMB > 0); const a = await s.join({ name: 'Anna' }); p.free = 1e6; assert.ok(p.tight);
  const b = await s.join(); b.send('social', { a: 'hello', name: 'Ben' }); await until(() => b.errs.length, 'Absage'); assert.ok(!existsSync(p.file(b.pid))); a.send('social', { a: 'hello', name: 'Anne' }); await until(async () => JSON.parse(readFileSync(p.file(a.pid), 'utf8')).name === 'Anne', 'vorhandene Spieler'); assert.equal(await p.backup(), false);
});
test('Wiederherstellung geübt: Alle Profile verschwinden, tools/restore.js holt sie aus der Tagessicherung zurück', async t => {
  const dir = folder(t), quiet = { log() {} }, p = new Profiles({ dir, ...quiet }); await p.ready; const ids = []; for (let i = 0; i < 5; i++) { const id = Profiles.id(Profiles.newKey()); ids.push(id); await p.register(id, 'Spieler' + i, null); const f = p.file(id), d = JSON.parse(readFileSync(f, 'utf8')); await save(f, JSON.stringify({ ...d, xp: 1000 + i })); } await p.flush();
  const q = new Profiles({ dir, ...quiet }); await q.open(); await q.flush(); const day = readdirSync(path.join(dir, '.sicherung')).find(n => n.endsWith('.json.gz')).slice(0, 10); for (const id of ids) rmSync(p.file(id)); assert.ok(ids.every(id => !existsSync(p.file(id))));
  execFileSync(process.execPath, ['tools/restore.js', dir, day]); ids.forEach((id, i) => { const d = JSON.parse(readFileSync(p.file(id), 'utf8')); assert.deepEqual([d.name, d.xp], ['Spieler' + i, 1000 + i]); });
});
