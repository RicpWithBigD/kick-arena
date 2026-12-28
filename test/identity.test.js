// Spieler-ID: anmelden, finden, wiederfinden. Alles mit getrennten Verbindungen und verschiedenen Profilen, teils mit einem echten Serverprozess. Freundschaften selbst: friends.test.js, social.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.js';
import { Profiles } from '../server/profiles.js';
import { createTally } from '../shared/stats.js';

const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (f, what, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return; await wait(12); } assert.fail('Zeitüberschreitung: ' + what); };
const folder = t => { const d = mkdtempSync(path.join(tmpdir(), 'ka-id-')); t.after(() => rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })); return d; }, files = d => readdirSync(d, { recursive: true }).map(String).filter(f => /[0-9a-f]{32}\.json$/.test(f)), ID = /^[A-HJ-NP-Z2-9]{3}(-[A-HJ-NP-Z2-9]{3}){2}$/;
const result = o => ({ t: 1000, mode: '1', bots: 0, sc: [2, 1], w: 1, left: 0, st: { ...createTally(), g: 2 }, vs: ['Ben'], ...o });
let nr = 0;
/** Ein Spieler mit eigener Verbindung. Wartet, bis seine ID gespeichert ist (reg), außer ohne Namen. */
async function player(port, { key, name = '', ip = `8.8.${nr++ & 255}.1`, saved = !!name } = {}) {
  const ws = new WebSocket('ws://127.0.0.1:' + port, { headers: { 'x-real-ip': ip } }), c = { ws, name, got: {}, errs: [], send: (k, d) => ws.readyState === 1 && ws.send(JSON.stringify({ k, d })), so: (a, d) => c.send('social', { a, name: c.name, ...d }) }; ws.on('error', () => {}); ws.on('message', x => { const m = JSON.parse(x); c.got[m.k] = m.d; if (m.k === 'err') c.errs.push(m.d); });
  c.find = async q => { delete c.got.found; const n = c.errs.length; c.so('find', { q }); await until(() => c.got.found || c.errs.length > n, 'Antwort auf die Suche'); return c.got.found || { list: [], err: c.errs.at(-1) }; }; c.gone = async () => { ws.terminate(); await wait(60); };
  await new Promise((ok, no) => { ws.on('open', ok); ws.on('close', no); }); c.send('hello', { key }); await until(() => c.got.hi && c.got.me, 'Anmeldung'); c.key = c.got.hi.key; c.pid = Profiles.id(c.key); c.so('hello'); await until(() => c.got.social && (!saved || c.got.social.reg), 'Spieler-ID gespeichert'); c.id = c.got.social.id; return c;
}
async function serve(t, o = {}) {
  const logs = [], app = createApp({ proxy: true, log: (...a) => logs.push(a.map(String).join(' ')), ...o, social: { everyMs: 25, offMs: 80, ...o.social } }); await new Promise(r => app.http.listen(0, '127.0.0.1', r)); let open = true; const close = async () => { if (open) { open = false; await app.close(); } }; t.after(close); return { app, logs, close, port: app.http.address().port, join: p => player(app.http.address().port, p) };
}
const only = (r, p) => assert.deepEqual(r.list.map(q => [q.id, q.name]), [[p.id, p.name]]);

test('Zwei Spieler finden sich gegenseitig über die ID, in jeder Schreibweise', async t => {
  const { join } = await serve(t), a = await join({ name: 'Anna' }), b = await join({ name: 'Ben' }); assert.match(a.id, ID); assert.notEqual(a.id, b.id); only(await a.find(b.id), b); only(await b.find(a.id), a);
  for (const q of [b.id.toLowerCase(), b.id.replace(/-/g, ''), ` ${b.id.replace(/-/g, ' ')} `, b.id.replace(/-/g, '–'), `Meine Spieler-ID: ${b.id}`, `${b.id}.`]) only(await a.find(q), b);
});

test('Offline-Spieler ohne ein einziges Match werden gefunden, die Anfrage wartet auf sie', async t => {
  const { join, app } = await serve(t), a = await join({ name: 'Anna' }); let b = await join({ name: 'Ben' }); const { id, key } = b; await b.gone(); only(await a.find(id), b); await until(() => !app.rooms.social.last.has(b.pid), 'gilt als offline'); await wait(80); only(await a.find(id), b); only(await a.find('ben'), b);
  a.so('ask', { id }); await until(() => a.got.social.out.some(p => p.id === id), 'Anfrage an Offline-Spieler'); assert.deepEqual(a.errs, []); await a.gone(); await wait(150);
  b = await join({ name: 'Ben', key }); assert.equal(b.id, id, 'gleiche ID'); assert.deepEqual(b.got.social.in.map(p => p.name), ['Anna']); only(await b.find(a.id), a); b.so('yes', { id: a.id }); await until(() => b.got.social.friends.some(p => p.id === a.id), 'Freunde'); const a2 = await join({ name: 'Anna', key: a.key }); assert.deepEqual(a2.got.social.friends.map(p => p.id), [id]);
});

test('Nach Neustart und Update: gleiche IDs, alle auffindbar, auch Profile aus der Zeit davor; nichts doppelt, nichts verloren', async t => {
  const dataDir = folder(t), one = await serve(t, { dataDir }), a = await one.join({ name: 'Anna' }), b = await one.join({ name: 'Ben' }); await one.app.profiles.record(b.pid, 'Ben', result()); await one.close(); assert.equal(files(dataDir).length, 2);
  const old = Profiles.newKey(), pid = Profiles.id(old), alt = new Profiles({ log() {} }); await alt.record(pid, 'Clara', result({ t: 500 })); const raw = JSON.parse(JSON.stringify(await alt.read(pid))); delete raw.tag; delete raw.reg; mkdirSync(path.join(dataDir, pid.slice(0, 2)), { recursive: true }); writeFileSync(path.join(dataDir, pid.slice(0, 2), pid + '.json'), JSON.stringify(raw));      // so sahen Profile bisher aus
  const two = await serve(t, { dataDir }), a2 = await two.join({ name: 'Anna', key: a.key }); assert.equal(a2.id, a.id); only(await a2.find(b.id), b); only(await a2.find(alt.tag(pid)), { id: alt.tag(pid), name: 'Clara' });
  const c = await two.join({ name: 'Clara', key: old }); assert.equal(c.id, alt.tag(pid)); assert.deepEqual([c.got.me.m['1'].n, c.got.me.m['1'].g, c.got.me.since], [1, 2, 500]); const b2 = await two.join({ name: 'Benno', key: b.key }); await until(() => two.app.profiles.faces.get(b.pid).name === 'Benno', 'neuer Name'); assert.equal(b2.id, b.id); assert.equal(b2.got.me.m['1'].w, 1); await two.close(); assert.equal(files(dataDir).length, 3);
  const file = JSON.parse(readFileSync(path.join(dataDir, b.pid.slice(0, 2), b.pid + '.json'), 'utf8')); assert.deepEqual([file.name, file.tag, file.m['1'].w, file.hist.length], ['Benno', b.id, 1, 1]);
});

test('Echter Serverprozess, hart beendet: Eine angezeigte ID ist schon gespeichert', async t => {
  const dataDir = folder(t), root = fileURLToPath(new URL('..', import.meta.url)); let kid; t.after(() => kid?.kill('SIGKILL'));
  const start = async () => { const port = 20000 + Math.floor(Math.random() * 20000); kid = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, PORT: port, HOST: '127.0.0.1', DATA_DIR: dataDir, TRUST_PROXY: '1' }, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise((ok, no) => { kid.stdout.on('data', d => /läuft auf Port/.test(d) && ok()); kid.on('exit', no); }); return port; };
  let port = await start(); const b = await player(port, { name: 'Ben' }), dead = new Promise(r => kid.on('exit', r)); kid.removeAllListeners('exit'); kid.on('exit', () => {}); const over = new Promise(r => kid.on('exit', r)); kid.kill('SIGKILL'); await Promise.race([dead, over]);
  port = await start(); const a = await player(port, { name: 'Anna' }); only(await a.find(b.id), b); a.so('ask', { id: b.id }); await until(() => a.got.social.out.length, 'Anfrage'); const again = await player(port, { name: 'Ben', key: b.key }); assert.equal(again.id, b.id); assert.equal(again.got.social.in[0].name, 'Anna'); await a.gone(); await again.gone(); const end = new Promise(r => kid.on('exit', r)); kid.kill('SIGKILL'); await end;
});

test('Direkt nach dem Start wartet die Suche, bis alle Profile geladen sind', async t => {
  const dataDir = folder(t), one = await serve(t, { dataDir }), b = await one.join({ name: 'Ben' }); await one.close(); const scan = Profiles.prototype.scan; let go; const gate = new Promise(r => { go = r; }); Profiles.prototype.scan = async function () { await gate; return scan.call(this); }; t.after(() => { Profiles.prototype.scan = scan; }); const two = await serve(t, { dataDir });
  const a = await two.join({ name: 'Anna', saved: false }); assert.equal(a.got.social.reg, 0, 'noch keine ID zeigen'); a.so('find', { q: b.id }); await wait(120); assert.equal(a.got.found, undefined, 'keine voreilige Antwort'); go(); await until(() => a.got.found, 'Antwort'); only(a.got.found, b); await until(() => a.got.social.reg, 'angemeldet');
});

test('Ungültige, unbekannte und eigene IDs werden verständlich beantwortet', async t => {
  const { join } = await serve(t), a = await join({ name: 'Anna' }), b = await join({ name: 'Ben' }), why = async q => { const r = await a.find(q); assert.equal(r.list.length, 0, q); return r.why; };
  assert.equal(await why('AAA-AAA-AA2'), 'id'); assert.equal(await why('AB0-1IO-222'), 'form'); assert.equal(await why('PBH-BHW-E2'), 'form'); assert.equal(await why('PBHBHWE20'), 'form'); assert.equal(await why(a.id), 'own'); assert.equal(await why('Niemand'), 'name'); assert.equal(await why('Max und Ben'), 'name'); assert.equal(await why('Spieler42'), 'name');
  a.so('block', { id: b.id }); await until(() => a.got.social.blocks.length, 'blockiert'); assert.equal(await why(b.id), 'block'); assert.equal((await b.find(a.id)).why, 'id', 'wer blockiert ist, erfährt es nicht'); for (const q of [null, 5, {}, ['x'], '', '-', '\u0000'.repeat(90), '../../etc/passwd', 'A'.repeat(5000)]) assert.equal((await a.find(q)).list.length, 0); a.so('ask', { id: 'AB0-1IO-222' }); await until(() => a.errs.some(e => /nicht gefunden/.test(e)), 'ungültig');
});

test('Ohne Namen keine ID und keine Datei; mit Namen sofort angemeldet; Löschen entfernt den Spieler aus der Suche', async t => {
  const dataDir = folder(t), { join } = await serve(t, { dataDir }), a = await join({ name: 'Anna' }), b = await join(); await wait(80); assert.equal(b.got.social.reg, 0); assert.equal(files(dataDir).length, 1); b.name = 'Ben'; b.so('hello'); await until(() => b.got.social.reg, 'angemeldet'); assert.equal(b.got.social.id, b.id); only(await a.find(b.id), b); assert.equal(files(dataDir).length, 2);
  b.send('wipe'); b.name = ''; b.so('hello'); await until(() => files(dataDir).length === 1 && !b.got.social.reg, 'gelöscht'); await b.gone(); await wait(200); assert.equal((await a.find(b.id)).why, 'id');
});

test('Doppelte IDs sind ausgeschlossen, auch nach einem Neustart', async t => {
  const dir = folder(t), clash = () => { const p = new Profiles({ dir, log() {} }), real = p.derive.bind(p); p.derive = (id, n) => (n ? real(id, n) : 'AAA-AAA-AA2'); return p; }, ids = [1, 2, 3].map(() => Profiles.id(Profiles.newKey())), p = clash(); await p.open(); for (const [i, id] of ids.entries()) assert.ok(await p.register(id, 'S' + i, null));
  const tags = ids.map(id => p.tag(id)); assert.equal(new Set(tags).size, 3); await p.flush(); const q = clash(), guest = Profiles.id(Profiles.newKey()); assert.equal(q.tag(guest), 'AAA-AAA-AA2', 'Besucher war vor dem Laden da'); await q.open(); assert.deepEqual(ids.map(id => q.tag(id)), tags); for (const [i, id] of ids.entries()) assert.equal(q.whois(tags[i]), id); assert.ok(!tags.includes(q.tag(guest))); await q.flush();
  const many = new Profiles({ log() {} }), l = Array.from({ length: 20000 }, () => Profiles.id(Profiles.newKey())); assert.equal(new Set(l.map(id => many.tag(id))).size, l.length); assert.ok(l.every(id => many.whois(many.tag(id)) === id));
});

test('Anmelden ändert keine Statistik, auch nicht gleichzeitig mit einer Buchung; schlägt das Speichern fehl, gilt niemand als angemeldet', async t => {
  const dir = folder(t), p = new Profiles({ dir, log() {} }), id = Profiles.id(Profiles.newKey()); await p.open(); await Promise.all([p.register(id, 'Ben', null), p.record(id, 'Ben', result()), p.register(id, 'Benno', null), p.record(id, 'Ben', result({ t: 2000 }))]); await p.register(id, 'Bernd', null); const v = await p.load(id); assert.deepEqual([v.name, v.m['1'].n, v.m['1'].g, v.hist.length], ['Bernd', 2, 4, 2]); await p.flush(); const q = new Profiles({ dir, log() {} }); assert.deepEqual((await q.load(id)).m, v.m); assert.equal(files(dir).length, 1);
  const other = Profiles.id(Profiles.newKey()), write = q.write; q.write = async () => { throw new Error('ENOSPC'); }; assert.equal(await q.register(other, 'Mia', null), false); assert.equal(q.faces.has(other), false); q.write = write; assert.equal(await q.register(other, 'Mia', null), true); assert.ok(q.faces.has(other)); await q.flush();
});

test('Suche verrät nur Öffentliches und lässt sich nicht zum Durchprobieren benutzen', async t => {
  const { join, app } = await serve(t), a = await join({ name: 'Anna', ip: '7.7.7.1' }), b = await join({ name: 'Ben' }), [hit] = (await a.find(b.id)).list; assert.deepEqual(Object.keys(hit).sort(), ['id', 'look', 'lv', 'name', 'rk', 'title']); assert.doesNotMatch(JSON.stringify(a.got), new RegExp([b.key, b.pid, '8\\.8\\.'].join('|')));
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let n = 0, stop = ''; for (; n < 40 && !stop; n++) stop = (await a.find(`AAA-AA2-AA${L[n % 32]}`)).err || ''; assert.match(stop, /Zu viele unbekannte/); assert.equal(n, 21); assert.match((await a.find(b.id)).err, /Zu viele unbekannte/, 'auch ein Treffer kommt dann nicht mehr'); only(await a.find('ben'), b);
  app.rooms.social.rate.clear(); const l = []; while (l.length < 245) l.push(...await Promise.all(Array.from({ length: 35 }, (_, i) => player(app.http.address().port, { name: 'M' + (l.length + i), ip: '7.7.7.9', saved: false })))); await until(() => l.filter(c => c.got.social.reg).length === 240, 'höchstens 240 neue Spieler je Anschluss und Stunde'); await until(() => l.filter(c => c.errs.length).length === 5, 'verständlicher Hinweis');
});
