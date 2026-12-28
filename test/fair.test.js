// Fair Play: Angriffe auf Spiel, Identität, Ergebnisse, Lobbys, Meldungen und Moderation. Oben reine Regeln und Dateien, unten echte WebSocket-Verbindungen mit einem Angreifer, der beliebige Nachrichten schickt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.js';
import { Cases, KEEP } from '../server/cases.js';
import { Messages } from '../server/messages.js';
import { Profiles } from '../server/profiles.js';
import { WHYS } from '../shared/chat.js';
import { MARKS, REASONS, SPANS, createWatch, inspect, leftText, refill, suspect } from '../shared/fair.js';
import { createMatch, queueInput, stepMatch } from '../shared/match.js';
import { cleanInput, emptyInput } from '../shared/player.js';
import { cleanName, reserved } from '../shared/names.js';
import { Input } from '../client/input.js';

const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (f, what, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return; await wait(12); } assert.fail('Zeitüberschreitung: ' + what); };
const folder = t => { const d = mkdtempSync(path.join(tmpdir(), 'ka-fair-')); t.after(() => rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })); return d; };
const H = 36e5, DAY = 24 * H, pid = n => n.toString(16).padStart(32, '0'), key = n => n.toString(16).padStart(12, '0'), CODE = 'nur-fuer-tests-1234';
const duo = [{ peer: 'a', name: 'A', team: 0 }, { peer: 'b', name: 'B', team: 1 }], playing = seed => { const m = createMatch({ roster: duo, seed }); while (m.ph !== 'play') stepMatch(m); return m; };

// ---------- Namen ----------
test('Namen: unsichtbare Zeichen, Schreibrichtung und Nachahmungen der Moderation', () => {
  for (const [v, w] of [['A\u200bnna\u202e', 'Anna'], ['  Jörg  K ', 'Jörg K'], ['<b>Tom</b>', 'bTom/b'], ['Ein sehr langer Name', 'Ein sehr lan'], ['👍🏽👍🏽👍🏽👍🏽', '👍🏽👍🏽👍🏽'], ['\u200b\u3164', ''], ['Z' + '\u0335'.repeat(40), 'Z\u0335'], [null, ''], [{}, ''], [['x'], ''], [7, '7'], ['\ud83d', '']]) assert.equal(cleanName(v), w, JSON.stringify(v));
  for (const v of ['Admin', 'ADM1N', 'admin_', 'Аdmin', 'Moderator', 'M0derator', 'Mod', 'System', 'Kick Arena', 'K1ck-Arena', 'Support', 'Ａdmin']) assert.ok(reserved(cleanName(v)), v); for (const v of ['Anna', 'Modeste', 'Adam', 'Systemo', 'Kicker', 'Arena', 'Ömer', '李小龙', 'Модест']) assert.ok(!reserved(v), v);
  for (const v of ['Anna', 'Jörg K', 'e\u0301', '👍🏽']) assert.equal(cleanName(cleanName(v)), cleanName(v));
});

// ---------- Eingaben ----------
/** Spielt mit der echten Steuerung aus dem Browser: unregelmäßige Bilder, zufällige Schüsse und eine Leitung, die stockt und Pakete bündelt. */
function honest(seed, { fps = 60, gap = 0, delay = 4 } = {}) {
  let r = seed; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, m = playing(seed), inp = Object.assign(Object.create(Input.prototype), { keys: {}, hits: {}, mouse: { x: 0, y: 0, used: 0 }, pan: { x: 0, y: 0 }, held: {}, binds: { keys: { up: ['W'], down: [], left: [], right: ['D'], sprint: [], shoot: ['S'], pass: ['P'], tackle: [], trick: [], curve: [], ask: [] }, pad: {} } });
  inp.reset(); let n = 0, acc = 0, hold = 0, lag = 0; const line = [];
  for (let k = 0, next = 0; k < 60 * 60; k++) {
    if (k >= next) { const dt = (0.7 + rnd() * 0.6) / fps; next += Math.max(1, Math.round(dt * 60)); hold -= dt; if (hold < -0.05 - rnd() * 0.4) hold = rnd() * 1.4; inp.keys = { W: rnd() < 0.7 ? 1 : 0, D: rnd() < 0.5 ? 1 : 0, S: hold > 0 ? 1 : 0, P: rnd() < 0.05 ? 1 : 0 }; const f = Math.min(0.1, dt); inp.read(f, [0, 1], m.ph === 'play', () => null); acc += f; while (acc >= 1 / 60) { acc -= 1 / 60; line.push([k + delay + (rnd() * delay | 0), { ...inp.state, n: ++n, vt: Math.max(0, m.time - 0.1) }]); } }
    if (gap && k % 400 === 399) lag = k + gap; const l = []; while (k > lag && line.length && line[0][0] <= k) l.push(line.shift()[1]); if (l.length) queueInput(m, 0, l); stepMatch(m); m.events = [];
  }
  return m.p[0].fp;
}
test('Kein Fehlalarm: echte Steuerung bei gutem Bild, schwachem Gerät, Aussetzern und schwankender Leitung', () => {
  for (const o of [{}, { fps: 144 }, { fps: 20 }, { fps: 9 }, { gap: 30 }, { gap: 100 }, { gap: 45, delay: 14, fps: 40 }]) for (const s of [3, 11]) { const w = honest(s, o); assert.ok(w.shots > 15, 'geschossen: ' + w.shots); assert.deepEqual([w.jump, w.power, w.view, w.form, suspect(w)], [0, 0, 0, 0, false], JSON.stringify([o, w])); }
});
test('Schusskraft: Dauerfeuer mit voller Kraft wird begrenzt und bemerkt, die Zählung vorzuspulen hilft nicht', () => {
  const fire = (every, jump) => { const m = playing(5), v = []; let n = 0, sh = 0; for (let k = 0; k < 1200; k++) { n += jump || 1; if (m.ph === 'play' && k % every === 0) { sh++; const p = m.p[0]; Object.assign(m.b, { x: p.x + 0.5, z: p.z, y: 0.24, own: -1 }); m.p[1].x = 25; } queueInput(m, 0, [{ ...emptyInput(), n, m: 1, tx: 30, ty: 1, sh, pw: 1 }]); const was = m.kicks; stepMatch(m); if (m.kicks > was && m.shot) v.push(m.shot.v); m.events = []; } return { v, w: m.p[0].fp }; };
  const a = fire(24); assert.ok(a.v.length > 10); assert.ok(Math.max(...a.v.slice(2)) < 25, a.v.join(' ')); assert.ok(a.w.power > 8 && suspect(a.w)); const b = fire(24, 60); assert.ok(b.v.length < 3 || Math.max(...b.v.slice(3)) < 26, b.v.join(' ')); assert.ok(b.w.jump > 20 && suspect(b.w)); const c = fire(62); assert.ok(Math.max(...c.v) > 29, 'voll aufgeladen bleibt volle Kraft'); assert.ok(!suspect(c.w));
});
test('Bewegung und Ball: Orte, Tempo, NaN und Riesenwerte aus der Leitung ändern nichts am Spiel', () => {
  const m = playing(8), p = m.p[0]; let n = 0, far = 0, was = [0, 0]; const evil = [{ x: 1e9, z: -1e9 }, { x: NaN }, { x: '5' }, { x: Infinity, s: 99 }, { px: 30, py: 9, vx: 500, vz: 500, speed: 99 }, { b: { x: 26, z: 0 }, sc: [9, 0], ph: 'end' }, { sh: 1e308, pw: 50 }, { sh: -5, pw: -3 }, null, 7, 'x', [], { tx: 1e300, ty: -1e300, m: 1, sh: 3 }];
  for (let k = 0; k < 900; k++) { const q = evil[k % evil.length]; if (k % 60 === 0 || m.ph !== 'play') was = [p.x, p.z]; queueInput(m, 0, [q && typeof q === 'object' && !Array.isArray(q) ? { n: ++n, ...q } : q]); stepMatch(m); m.events = []; assert.ok([p.x, p.z, p.vx, p.vz, m.b.x, m.b.y, m.b.z, m.b.vx].every(Number.isFinite)); if (m.ph === 'play') far = Math.max(far, Math.hypot(p.x - was[0], p.z - was[1])); }
  assert.ok(far < 11, 'Weg in einer Sekunde ' + far);      // Nachrechnen nach Lücken verschiebt die Figur kurz, weiter als im Sprint kommt sie nie
  assert.notEqual(m.ph, 'end'); assert.ok(m.sc[0] + m.sc[1] < 9); assert.ok(p.fp.form > 30 && suspect(p.fp)); for (const v of [null, 'x', 5, {}, { length: 1e9 }]) queueInput(m, 0, v);
});
test('Mehr Eingaben als Zeit: niemand läuft schneller, wiederholte und alte zählen nicht', () => {
  const run = many => { const m = playing(9), p = m.p[0]; Object.assign(p, { x: -20, z: 10, vx: 0, vz: 0 }); Object.assign(m.p[1], { x: 25, z: -15 }); Object.assign(m.b, { x: 0, z: -15 }); let n = 0; for (let k = 0; k < 120; k++) { queueInput(m, 0, Array.from({ length: many }, () => ({ n: ++n, x: 1, s: 1 }))); if (many === 1) queueInput(m, 0, [{ n, x: -1 }, { n: n - 1, x: -1 }]); stepMatch(m); m.events = []; } return [p.x, p.fp]; };
  const [a, w] = run(1), [b, v] = run(6); assert.ok(Math.abs(a - b) < 0.3, `${a} ${b}`); assert.ok(!suspect(w)); assert.ok(v.jump > 20 && suspect(v));
});
test('Bild aus der Zukunft oder ausgesuchter Vergangenheit: Die gezeigte Zeit läuft nur vorwärts', () => {
  const w = createWatch(), i = (n, vt) => inspect(w, cleanInput({ n, vt }), { n, vt }, 10); assert.equal(i(1, 9.9).vt, 9.9); assert.equal(i(2, 9.2).vt, 9.9); assert.equal(i(3, 10).vt, 10); assert.equal(w.view, 0); assert.equal(i(4, 50).vt, 10); assert.equal(w.view, 1); refill(w); assert.ok(w.credit <= 120);
});

// ---------- Dateien ----------
const load = async (dir, o) => { const c = new Cases({ dir, log() {}, ...o }); await c.open(); assert.equal(c.fault, undefined); return c; }, rep = (n, t, o) => ({ id: key(n), t, by: pid(1), who: pid(2), name: 'B', why: 6, x: 'Text', from: 'card', k: '', log: [], match: null, st: 0, end: 0, mod: '', ...o }), mark = (n, t, o) => ({ id: key(n), who: pid(2), kind: 'ban', why: 6, text: '', t, until: t + DAY, by: pid(9), off: 0, seen: 0, name: '', ...o });
test('Ablage: Neustart und Absturz an jeder Stelle, eine Entscheidung gilt ganz oder gar nicht', async t => {
  const dir = folder(t), now = () => 5e12, c = await load(dir, { now }); c.put('report', 5e12, rep(1, 5e12)); c.put('sign', 5e12, { who: pid(2), kind: 'cheat', n: 3, t: 5e12, first: 5e12, info: { jump: 9 } }); c.put('act', 5e12, { id: key(50), t: 5e12, by: pid(9), do: 'mark', who: pid(2), kind: 'ban', why: 6, until: 0, note: 'Grund', refs: [key(1)] }, { mark: mark(7, 5e12), close: [key(1)], how: 1 }); c.put('seen', 5e12, key(7)); await c.saved(); const full = readFileSync(path.join(dir, 'log.jsonl')), was = JSON.stringify(c.dump()); await c.flush();
  for (let i = 0; i < 2; i++) { const d = await load(dir, { now }); assert.equal(JSON.stringify({ ...d.dump(), n: 0 }), JSON.stringify({ ...JSON.parse(was), n: 0 })); await d.flush(); }
  for (let cut = 0; cut <= full.length; cut += 47) { const f = folder(t); writeFileSync(path.join(f, 'log.jsonl'), full.subarray(0, cut)); const g = await load(f, { now }); assert.equal(g.audit.length, g.marks.size); if (g.marks.size) assert.equal(g.reports.get(key(1)).st, 1); await g.flush(); }
});
test('Ablage wächst nicht unbegrenzt: Fristen und Obergrenzen, laufende Sperren bleiben', () => {
  let now = 5e12; const c = new Cases({ log() {}, now: () => now }); for (let i = 0; i < KEEP.reports + 300; i++) c.put('report', now, rep(1000 + i, now + i, { st: i < 500 ? 2 : 0, end: now })); for (let i = 0; i < KEEP.signs + 100; i++) c.put('sign', now, { who: pid(100 + i), kind: 'flood', n: 1, t: now + i, first: now, info: {} }); for (let i = 0; i < KEEP.audits + 100; i++) c.audit.push({ id: key(9e5 + i), t: now }); c.tidy();
  assert.equal(c.reports.size, KEEP.reports); assert.equal([...c.reports.values()].filter(r => !r.st).length, 1800, 'offene Meldungen bleiben'); assert.equal(c.signs.size, KEEP.signs); assert.equal(c.audit.length, KEEP.audits); c.hold(mark(1, now)); c.hold(mark(2, now, { kind: 'perm', until: 0 })); c.hold(mark(3, now, { kind: 'warn', until: 0 }));
  now += KEEP.mark + 2 * DAY; c.tidy(); assert.deepEqual([c.reports.size, c.signs.size, c.audit.length], [0, 0, 0]); assert.deepEqual([...c.marks.keys()], [key(2)], 'nur die dauerhafte Sperre gilt noch');
});
test('Beschädigte Ablage: Ungültiges fällt weg', async t => {
  const dir = folder(t); writeFileSync(path.join(dir, 'stand.json'), JSON.stringify({ v: 1, n: 4, reports: [null, rep(1, 5), rep(2, 5, { why: 'length' }), rep(3, 5, { who: 'x' })], marks: [mark(1, 5), mark(2, 5, { kind: 'constructor' }), mark(3, 5, { kind: '__proto__' })], signs: [{ who: pid(1), kind: 'toString' }, null], audit: [null, {}] })); const c = await load(dir, { now: () => 10 }); assert.deepEqual([c.reports.size, c.marks.size, c.signs.size, c.audit.length], [1, 1, 0, 0]); await c.flush();
});
test('Listen: Gründe und Dauer passen zusammen, bestehende Nummern bleiben', () => {
  assert.deepEqual(WHYS.slice(0, 8), ['Beleidigung', 'Drohung', 'Spam oder Werbung', 'Belästigung', 'Anstößiger Name', 'Etwas anderes', 'Cheating', 'Matchmanipulation']); for (const [i] of REASONS) assert.ok(WHYS[i]); assert.equal(new Set(REASONS.map(r => r[0])).size, REASONS.length); assert.deepEqual(Object.keys(MARKS), ['warn', 'chat', 'play', 'ban', 'perm', 'name']);
  assert.equal(leftText(H), 'noch 1 Stunde'.replace('1 Stunde', '1 Stunde')); assert.equal(leftText(59e3), 'noch 1 Minute'); assert.equal(leftText(5 * H), 'noch 5 Stunden'); assert.equal(leftText(7 * DAY), 'noch 7 Tage');
});

// ---------- Mit echten Verbindungen ----------
let nr = 0;
async function player(port, { key, name = 'P' + ++nr, ip = `6.${nr >> 8}.${nr++ & 255}.3`, plain = 0 } = {}) {
  const ws = new WebSocket('ws://127.0.0.1:' + port, { headers: { 'x-real-ip': ip } }), c = { ws, name, ip, got: {}, raw: [], errs: [], notes: [], mods: [], all: [], send: (k, d) => ws.readyState === 1 && ws.send(JSON.stringify({ k, d })), so: (a, d) => c.send('social', { a, name: c.name, ...d }), ch: (a, d) => c.send('chat', { a, ...d }), fp: (a, d) => c.send('guard', { a, ...d }) }; ws.on('error', () => {});
  ws.on('message', x => { const m = JSON.parse(x); if (m.k !== 's') c.raw.push(String(x)); c.got[m.k] = m.d; c.all.push(m.k); ({ err: c.errs, note: c.notes, mod: c.mods })[m.k]?.push(m.d); if (m.k === 'seek' && m.d.st === 'found' && !m.d.me) c.send('accept', { id: m.d.id, yes: 1 }); });
  c.mod = async (a, d) => { const n = c.mods.length; c.send('mod', { a, ...d }); await until(() => c.mods.length > n, 'Moderation ' + a); return c.mods.at(-1); }; c.err = async f => { const n = c.errs.length; f(); await until(() => c.errs.length > n, 'Ablehnung'); return c.errs.at(-1); }; c.gone = async () => { ws.terminate(); await wait(60); };
  await new Promise((ok, no) => { ws.on('open', ok); ws.on('close', no); }); c.send('hello', { key }); await until(() => c.got.hi && c.got.me, 'Anmeldung'); c.key = c.got.hi.key || key; c.pid = Profiles.id(c.key); if (plain) return c; c.so('hello'); c.ch('hello'); await until(() => c.got.social?.reg && c.got.chats, 'Listen'); c.id = c.got.social.id; return c;
}
async function setup(t, o = {}) {
  const logs = [], all = []; let app, open = false; const start = async (more = {}) => { app = createApp({ countdownMs: 30, versusMs: 60, proxy: true, log: (...a) => logs.push(a.map(String).join(' ')), ...o, ...more, social: { everyMs: 25, offMs: 120, ...o.social }, chat: { everyMs: 25 } }); await new Promise(r => app.http.listen(0, '127.0.0.1', r)); open = true; return app; }, close = async () => { if (open) { open = false; await app.close(); } }; await start(); t.after(close);
  const join = async p => { const c = await player(app.http.address().port, p); all.push(c); return c; }, many = n => Promise.all(Array.from({ length: n }, () => join()));
  const befriend = async (a, b) => { a.so('ask', { id: b.id }); await until(() => b.got.social.in.some(p => p.id === a.id), 'Anfrage'); b.so('yes', { id: a.id }); await until(() => [a, b].every(c => c.got.social.friends.length), 'Freunde'); };
  const match = async (a, b, mode = '1') => { for (const c of [a, b]) delete c.got.start; for (const c of [a, b]) c.send('seek', { mode, name: c.name }); await until(() => a.got.start && b.got.start, 'Match'); return [...app.rooms.rooms.values()].find(r => r.members.some(c => c.pid === a.pid)); };
  /** Interne Kennungen, Schlüssel, Adressen und der Zugangscode dürfen nie beim Browser ankommen. */
  const clean = () => { const secret = new RegExp([CODE, ...all.flatMap(c => [c.pid, c.pid.slice(0, 12), c.key])].join('|')); for (const c of all) for (const x of c.raw) if (!/^\{"k":"(hi|key)"/.test(x)) { assert.doesNotMatch(x, secret); assert.doesNotMatch(x, /6\.\d+\.\d+\.3/); } for (const l of logs) assert.doesNotMatch(l, new RegExp([CODE, ...all.map(c => c.key)].join('|'))); assert.deepEqual(logs.filter(x => /Fehler/.test(x)), []); };
  /** Moderator: Spieler-ID muss in den Einstellungen des Servers stehen. Hier wird sie dafür nachgetragen, im Betrieb geht das nur über die Umgebungsvariable. */
  const staff = async c => { app.rooms.guard.mods.add(c.id); const r = await c.mod('in', { code: CODE }); assert.equal(r.a, 'in'); return c; };
  return { get app() { return app; }, get guard() { return app.rooms.guard; }, start, join, many, befriend, match, clean, close, staff, logs, all };
}
const mods = { guard: { mods: ['AAA-AAA-AA2'], code: CODE } };

test('Gefälschte Ergebnisse: Kein Browser beendet ein Match, setzt Tore, Punkte oder XP', async t => {
  const s = await setup(t), [a, b] = await s.many(2), r = await s.match(a, b), was = JSON.stringify(s.app.profiles.faces.get(a.pid)); for (const k of ['end', 'result', 'settle', 'over', 'win', 'xp', 'score', 'book', 'me', 'forfeit', 's', 'decide', 'constructor', '__proto__']) a.send(k, { win: 1, sc: [9, 0], xp: 1e6, p: 9999, id: r.id }); a.send('in', { list: [{ n: 1, sc: [9, 0], ph: 'end', w: 0 }], sc: [9, 0] }); a.send('start'); a.send('social', { a: 'stats', xp: 1e6 }); a.send('cup', { a: 'result', win: 0 });
  await wait(250); assert.ok(r.match.ph !== 'end' && r.match.sc[0] === 0); assert.equal(JSON.stringify(s.app.profiles.faces.get(a.pid)), was); assert.equal(a.got.result, undefined); s.clean();
});
test('Ergebnis genau einmal: doppelte Buchung, Trennen und Wiederkommen ändern Punkte und XP nicht noch einmal', async t => {
  const dataDir = folder(t), s = await setup(t, { dataDir }), [a, b] = await s.many(2), r = await s.match(a, b), rooms = s.app.rooms; r.match.time = 95; b.send('leave'); await until(() => r.log.some(e => e.left), 'gegangen'); rooms.settle(r, r.log); const of = async () => JSON.stringify(await Promise.all([a, b].map(async c => { const p = await s.app.profiles.fetch(c.pid); return [p.xp, p.r['1']]; }))); await until(async () => JSON.parse(await of()).every(q => q[1].w + q[1].l === 1), 'gebucht'); const was = await of();
  for (let i = 0; i < 5; i++) { rooms.settle(r, r.log); b.send('leave'); a.send('leave'); } await wait(150); assert.equal(await of(), was); await s.close(); await s.start(); await s.app.profiles.ready; assert.equal(await of(), was, 'auch nach dem Neustart'); s.clean();
});
test('Falsche Identität: fremde Kennungen, Absender und erfundene Schlüssel helfen nicht', async t => {
  const s = await setup(t), [a, b, x] = await s.many(3); await s.befriend(a, b); x.ch('say', { chat: 'd:' + a.id, x: 'Ich bin B', c: 'c000000001', from: b.id, f: b.pid, by: b.pid, pid: b.pid, name: b.name }); await wait(150); assert.ok(!a.got.msg, 'kein fremder Absender'); x.so('yes', { id: a.id, pid: b.pid, from: b.id }); x.send('hello', { key: b.key, token: b.got.hi.token }); await wait(100); assert.equal([...s.app.rooms.tokens.values()].filter(c => c.pid === b.pid).length, 1, 'zweite Anmeldung auf derselben Leitung zählt nicht');
  const y = await s.join({ plain: 1, key: 'x'.repeat(40) }); assert.ok(y.got.hi.key && y.key !== 'x'.repeat(40), 'erfundener Schlüssel wird ersetzt'); const z = new WebSocket('ws://127.0.0.1:' + s.app.http.address().port, { headers: { 'x-real-ip': '6.9.9.3' } }); let hi; z.on('message', m => { const q = JSON.parse(m); if (q.k === 'hi') hi = q.d; }); await new Promise(r => z.on('open', r)); z.send(JSON.stringify({ k: 'hello', d: { token: b.got.hi.token } })); await until(() => hi, 'Antwort'); assert.notEqual(hi.token, b.got.hi.token, 'Marke ohne Schlüssel übernimmt keinen Platz'); z.close(); s.clean();
});
test('Fremde Lobbys: Codes raten wird gebremst und bemerkt, Fremde können nichts verstellen', async t => {
  const s = await setup(t), [a, b, x] = await s.many(3); a.send('join', { kind: 'create', mode: '1', name: a.name }); await until(() => a.got.lobby, 'Lobby'); const code = a.got.lobby.code; for (const [k, d] of [['set', { team: 1 }], ['kick', { id: a.got.lobby.players?.[0]?.id }], ['start', {}]]) x.send(k, d); await wait(80); assert.equal([...s.app.rooms.rooms.values()][0].members.length, 1);
  for (let i = 0; i < 30; i++) x.send('join', { kind: 'code', code: 'ZZ' + String(100 + i), name: 'X' }); await until(() => x.errs.some(e => /Zu viele falsche/.test(e)), 'gebremst'); assert.equal(x.errs.filter(e => /Keine Lobby/.test(e)).length, 20); x.send('join', { kind: 'code', code, name: 'X' }); await wait(80); assert.ok(!x.got.lobby, 'auch der richtige Code geht dann nicht mehr'); s.app.rooms.lost([...s.app.rooms.tokens.values()].find(c => c.pid === x.pid)); assert.equal([...s.guard.fresh.values()][0]?.s.kind, 'guess'); b.send('join', { kind: 'code', code, name: b.name }); await until(() => b.got.lobby, 'andere sind nicht betroffen'); s.clean();
});
test('Nachrichtenflut: Überschuss verfällt, Mitspieler und Server bleiben verschont, normale Nutzung geht weiter', async t => {
  const s = await setup(t), [a, b] = await s.many(2); a.send('join', { kind: 'create', mode: '1', name: a.name }); await until(() => a.got.lobby, 'Lobby'); b.send('join', { kind: 'code', code: a.got.lobby.code, name: b.name }); await until(() => b.got.lobby, 'Beitritt'); const n = b.all.length; for (let i = 0; i < 600; i++) a.send('set', { nr: i % 90 + 1 }); await wait(400); assert.ok(b.all.length - n < 90, 'Mitspieler bekam ' + (b.all.length - n)); assert.equal(a.ws.readyState, 1); assert.ok([...s.guard.fresh.values()].some(f => f.s.kind === 'flood' && f.s.who === a.pid)); await wait(300); const m = b.all.length; a.send('set', { nr: 7 }); await until(() => b.all.length > m, 'geht wieder'); s.clean();
});
test('Verbindungsflut: je Anschluss begrenzt, IPv6 zählt als Netz, Besucher hinterlassen nichts', async t => {
  const s = await setup(t, { maxPerIp: 3 }), port = s.app.http.address().port, tags = s.app.profiles.tags.size, go = ip => new Promise(ok => { const ws = new WebSocket('ws://127.0.0.1:' + port, { headers: { 'x-real-ip': ip } }); ws.on('open', () => ws.send('{"k":"hello","d":{}}')); ws.on('message', () => ok(ws)); ws.on('error', () => ok(null)); }); let ok = 0; const l = []; for (let i = 1; i < 12; i++) { const w = await go(`2001:db8:1:2::${i}`); if (w) { ok++; l.push(w); } } assert.equal(ok, 3); assert.ok(await go('2001:db8:1:3::1')); l.forEach(w => w.terminate()); await wait(60);
  let n = 0; for (let i = 0; i < 45; i++) { const w = await go('5.5.5.5'); if (w) { n++; w.terminate(); await wait(4); } } assert.equal(n, 30, 'höchstens zehnmal so viele Neuverbindungen in der Minute'); await wait(150); assert.ok(s.app.profiles.tags.size - tags <= 1);
});
test('Reservierte Namen: niemand nennt sich Admin, der Browser bekommt einen klaren Hinweis', async t => {
  const s = await setup(t), a = await s.join({ plain: 1, name: 'x' }); a.name = 'Adm1n'; assert.match(await a.err(() => a.so('hello')), /reserviert/); a.send('join', { kind: 'create', mode: '1', name: 'Moderator' }); await until(() => a.got.lobby, 'Lobby'); assert.ok(!/Moderator|Adm1n/.test(a.raw.filter(x => /"lobby"/.test(x)).join())); s.clean();
});

test('Melden: aus Karte, Chat und Match, mit echtem Zusammenhang statt Angaben des Browsers', async t => {
  const s = await setup(t), [a, b, x] = await s.many(3), r = await s.match(a, b), peer = a.got.start.roster.find(p => p.team !== a.got.start.roster.find(q => q.peer === a.got.start.id || q.name === a.name).team).peer; b.send('leave'); await until(() => a.got.result || a.got.over || r.match.ph === 'end' || r.log.some(e => e.left), 'Ende'); s.app.rooms.settle(r, r.log); s.app.rooms.recall(r, Date.now());
  a.fp('report', { peer, why: 6, x: ' Schießt <b>dauernd</b>\u202e ', from: 'match', match: { sc: [99, 0] }, by: b.pid }); await until(() => a.got.reported?.ok, 'bestätigt'); assert.equal(a.got.reported.id, b.id); const [m] = [...s.guard.store.reports.values()]; assert.deepEqual([m.by, m.who, m.why, m.x, m.from, m.match.id, m.match.kind, m.match.sc], [a.pid, b.pid, 6, 'Schießt <b>dauernd</b>', 'match', r.id, 'rank', [...r.match.sc]]);
  a.fp('report', { id: b.id, why: 6 }); await wait(80); assert.equal(s.guard.store.reports.size, 1, 'dieselbe Meldung zählt einmal'); for (const d of [{ id: a.id, why: 6 }, { id: 'AAA-AAA-AAA', why: 6 }, { id: b.id, why: 'length' }, { id: b.id, why: 99 }, { peer: 'p999', why: 6 }, { peer: {}, why: 1 }, {}]) assert.match(await a.err(() => a.fp('report', d)), /nicht möglich/); x.fp('report', { peer, why: 6 }); await wait(60); assert.equal(s.guard.store.reports.size, 1, 'nur wer dabei war, kann über das Match melden');
  for (let i = 0; i < 9; i++) x.fp('report', { id: b.id, why: i % 8, x: 'y'.repeat(5000) }); await until(() => x.errs.some(e => /mehrere Meldungen/.test(e)), 'gebremst'); const l = [...s.guard.store.reports.values()]; assert.ok(l.length <= 7); assert.ok(l.every(q => [...q.x].length <= 200)); assert.equal(s.guard.active(b.pid).length, 0, 'Meldungen allein bestrafen nie'); assert.ok(!b.raw.some(q => /Meldung|reported/.test(q)), 'der Gemeldete erfährt nichts'); const z = [...s.app.rooms.tokens.values()].find(c => c.pid === b.pid); assert.equal(s.guard.stop(z.pid, 'all'), ''); s.clean();
});

test('Moderation: ohne Eintrag und Code kommt niemand hinein, auch nicht mit nur einem von beiden', async t => {
  const s = await setup(t, mods), [a, b] = await s.many(2), ask = ['list', 'signs', 'audit', 'marks', 'find', 'player', 'act', 'close', 'lift', 'out', 'constructor']; for (const k of ask) assert.deepEqual(await a.mod(k, { id: b.id, kind: 'perm', why: 6, note: 'x'.repeat(30), severe: 1, mod: 1, admin: true }), { a: 'out', t: 'Kein Zugriff' });
  const w1 = await a.mod('in', { code: CODE }); s.guard.mods.add(b.id); const w2 = await b.mod('in', { code: 'falsch-falsch-falsch' }), w3 = await b.mod('in', { code: { length: 99 } }); assert.deepEqual([w1, w2, w3], Array(3).fill({ a: 'out', t: 'Kein Zugriff' }), 'überall dieselbe Antwort'); assert.equal(s.guard.store.marks.size, 0);
  a.send('social', { a: 'hello', name: a.name, mod: 1, staff: 1, id: 'AAA-AAA-AA2' }); a.send('set', { mod: 1 }); await wait(60); assert.equal((await a.mod('list')).a, 'out'); for (let i = 0; i < 6; i++) await b.mod('in', { code: 'rate' + i }); assert.match(b.mods.at(-1).t, /Zu viele Versuche/); assert.match((await b.mod('in', { code: CODE })).t, /Zu viele/, 'nach zu vielen Versuchen hilft auch der richtige Code nicht'); assert.ok([...s.guard.fresh.values()].some(f => f.s.kind === 'login')); s.clean();
});
test('Moderation ist ohne vollständige Einstellungen ganz aus', async t => {
  for (const guard of [{}, { mods: ['AAA-AAA-AA2'], code: 'kurz' }, { mods: [], code: CODE }, { mods: ['quatsch'], code: CODE }]) { const s = await setup(t, { guard }), a = await s.join(); s.guard.mods.add(a.id); if (!s.guard.secret) assert.equal((await a.mod('in', { code: guard.code || '' })).a, 'out'); else assert.fail('darf nicht an sein: ' + JSON.stringify(guard)); assert.equal(s.guard.stats().moderation, 0); await s.close(); }
});
test('Entscheidung: Begründung, Protokoll, Wirkung auf Chat und Spiel, Aufheben', async t => {
  const s = await setup(t, mods), [m, a, b] = await s.many(3); await s.befriend(a, b); a.fp('report', { id: b.id, why: 0, x: 'beleidigt' }); await until(() => a.got.reported?.ok, 'Meldung'); await s.staff(m); const list = await m.mod('list'); assert.deepEqual([list.total, list.list[0].who.id, list.list[0].n], [1, b.id, 1]); const d = await m.mod('player', { id: b.id }), ref = d.reports[0].id; assert.deepEqual([d.reports[0].x, d.reports[0].by.id], ['beleidigt', a.id]);
  const act = o => m.mod('act', { id: b.id, kind: 'chat', why: 0, span: DAY, note: 'Beleidigung im Chat belegt', refs: [ref], ...o }); for (const [o, x] of [[{ note: '' }, /begründe/], [{ span: 5 }, /Dauer/], [{ kind: 'constructor' }, /gibt es nicht/], [{ why: 77 }, /gibt es nicht/], [{ kind: 'perm' }, /dauerhafte/], [{ kind: 'perm', severe: 1 }, /./], [{ id: m.id }, /Mitglieder/], [{ id: 'AAA-AAA-AAA' }, /nicht gefunden/]]) { if (o.severe) continue; const r = await act(o); assert.equal(r.a, 'no'); assert.match(r.t, x); } assert.equal(s.guard.store.audit.filter(e => e.do === 'mark').length, 0);
  const r = await act({ text: 'Bitte bleib freundlich' }); assert.deepEqual([r.a, r.marks[0].kind, r.marks[0].on, r.reports[0].st], ['player', 'chat', 1, 1]); await until(() => b.got.care?.list.length, 'Hinweis'); const c = b.got.care.list[0]; assert.deepEqual([c.kind, c.why, c.text], ['chat', 'Beleidigung', 'Bitte bleib freundlich']); assert.ok(!JSON.stringify(b.got.care).includes(m.id), 'wer entschieden hat, steht nicht dabei'); b.ch('say', { chat: 'd:' + a.id, x: 'trotzdem', c: 'c000000009' }); await until(() => b.got.chatno, 'Chat gesperrt'); assert.match(b.got.chatno.t || JSON.stringify(b.got.chatno), /keine Nachrichten/); assert.match((await act({})).t, /gilt schon/);
  await s.match(a, b); a.send('leave'); b.send('leave'); const p = await act({ kind: 'perm', refs: [] }); assert.equal(p.a, 'player', 'nach einer früheren Sperre möglich'); for (const f of [() => b.send('seek', { mode: '1', name: b.name }), () => b.send('join', { kind: 'create', mode: '1', name: b.name }), () => b.so('inv', { id: a.id, kind: 'group' })]) assert.match(await b.err(f), /dauerhaft gesperrt/);
  const id = p.marks.find(q => q.kind === 'perm').id; assert.equal((await m.mod('lift', { mark: id, note: '' })).a, 'no'); assert.equal((await m.mod('lift', { mark: id, note: 'Irrtum, falscher Spieler' })).a, 'player'); assert.equal(s.guard.stop(b.pid, 'play'), ''); assert.match(s.guard.stop(b.pid, 'chat'), /Nachrichten/); const log = await m.mod('audit'); assert.deepEqual(log.list.map(e => e.do), ['lift', 'mark', 'mark', 'login']); assert.ok(log.list.every(e => e.by.id === m.id)); s.clean();
});
test('Sperre wirkt sofort: laufendes Match, Suche und Gruppe enden, Zeit läuft ab, neues Profil am selben Anschluss fällt auf', async t => {
  const s = await setup(t, mods), [m, a, b] = await s.many(3); await s.staff(m); await s.match(a, b); await m.mod('act', { id: b.id, kind: 'ban', why: 6, span: H, note: 'Manipulierte Eingaben im Protokoll' }); await until(() => !([...s.app.rooms.tokens.values()].find(c => c.pid === b.pid)?.room), 'raus'); assert.match(await b.err(() => b.send('seek', { mode: '1', name: b.name })), /noch 1 Stunde/); a.send('leave');
  const n = await s.join({ ip: b.ip }); await until(() => [...s.guard.fresh.values(), ...[...s.guard.store.signs.values()].map(q => ({ s: q }))].some(f => f.s.kind === 'evade' && f.s.who === n.pid), 'Hinweis'); assert.equal(s.guard.stop(n.pid, 'all'), '', 'andere am selben Anschluss sind nicht gesperrt'); const tick = s.guard.tick.bind(s.guard); s.guard.now = () => Date.now() + H + 5000; s.guard.tick = () => tick(); await until(() => b.got.care?.list.length === 0, 'abgelaufen'); assert.equal(s.guard.stop(b.pid, 'all'), ''); s.clean();
});
test('Gesperrter Name: zurückgesetzt und in keiner Schreibweise mehr möglich', async t => {
  const s = await setup(t, mods), [m, b] = [await s.join(), await s.join({ name: 'Boeses' })]; await s.staff(m); await m.mod('act', { id: b.id, kind: 'name', why: 4, note: 'Beleidigender Name' }); await until(() => s.app.profiles.faces.get(b.pid).name === 'Spieler', 'zurückgesetzt'); b.name = 'B0eses'; assert.match(await b.err(() => b.so('hello')), /gesperrt/); b.name = 'Berta'; b.so('hello'); await until(() => s.app.profiles.faces.get(b.pid).name === 'Berta', 'neuer Name'); s.clean();
});
test('Anmeldung der Moderation: Marke gilt nur für dieses Profil, läuft ab und endet mit dem Eintrag in den Einstellungen', async t => {
  const s = await setup(t, mods), [m, x] = await s.many(2); await s.staff(m); const { pass } = m.mods.find(r => r.a === 'in'); s.guard.mods.add(x.id); assert.equal((await x.mod('in', { pass })).a, 'out'); await m.gone(); const m2 = await s.join({ key: m.key, name: m.name }); assert.equal((await m2.mod('list')).a, 'out', 'neue Verbindung ist nicht angemeldet'); assert.equal((await m2.mod('in', { pass })).a, 'in'); assert.equal((await m2.mod('list')).a, 'list');
  const c = [...s.app.rooms.tokens.values()].find(q => q.pid === m.pid); c.mod.at -= 31 * 6e4; assert.equal((await m2.mod('list')).a, 'out', 'nach 30 Minuten ohne Aktion'); await m2.mod('in', { pass }); s.guard.mods.delete(m.id); assert.equal((await m2.mod('list')).a, 'out', 'Rechte entzogen'); s.guard.mods.add(m.id); await m2.mod('in', { pass }); await m2.mod('out'); assert.equal((await m2.mod('in', { pass })).a, 'out', 'abgemeldet'); s.clean();
});
test('Neustart: Meldungen, Sperren und Protokoll bleiben, alte Meldungen aus dem Chat ziehen einmal um', async t => {
  const dataDir = folder(t), old = new Messages({ dir: path.join(dataDir, '.chat'), log() {} }); await old.open(); old.put('report', 1, '', { t: Date.now() - DAY, by: pid(1), who: pid(2), name: 'Alt', why: 2, k: 'd', log: [] }); await old.flush();
  const s = await setup(t, { ...mods, dataDir }), [m, a, b] = await s.many(3); await until(() => s.guard.store.reports.size === 1 && !s.app.rooms.chat.store.reports.length, 'Umzug'); a.fp('report', { id: b.id, why: 7 }); await until(() => a.got.reported?.ok, 'Meldung'); await s.staff(m); await m.mod('act', { id: b.id, kind: 'ban', why: 7, span: DAY, note: 'Absprache mit Zweitprofil' }); s.guard.note(a.pid, 'cheat', { jump: 4 }); await s.close(); await s.start(); await s.guard.store.ready; await s.app.profiles.ready;
  assert.deepEqual([s.guard.store.reports.size, s.guard.store.marks.size, s.guard.store.audit.length, s.guard.store.signs.size], [2, 1, 2, 1]); const b2 = await s.join({ key: b.key, name: b.name }); await until(() => b2.got.care?.list[0]?.kind === 'ban', 'Hinweis beim nächsten Besuch'); assert.match(await b2.err(() => b2.send('seek', { mode: '1', name: b.name })), /gesperrt/); b2.send('wipe'); await wait(150); assert.match(s.guard.stop(b.pid, 'all'), /gesperrt/, 'Profil löschen hebt keine Sperre auf');
  const text = readdirSync(path.join(dataDir, '.schutz')).filter(f => /json/.test(f)).map(f => readFileSync(path.join(dataDir, '.schutz', f), 'utf8')).join(); assert.doesNotMatch(text, new RegExp([CODE, a.key, b.key, '6\\.\\d+\\.\\d+\\.3', createHash('sha256').update(CODE).digest('hex')].join('|'))); s.clean();
});
test('Absprache und Betrug landen als Hinweis bei der Moderation, ohne Strafe', async t => {
  const s = await setup(t), g = s.guard, [a, b] = await s.many(2), now = Date.now(), foes = p => ({ d: Math.floor(now / DAY), c: { [p.slice(0, 12)]: 3 } }), room = (sc, time, o = {}) => ({ ranked: 1, mode: '1', match: { p: [{ fp: { ...createWatch(), power: 9, shots: 12 } }, {}], sc, time }, log: [{ j: 0, pid: a.pid, team: 0, c: {}, foes: foes(b.pid) }, { j: 1, pid: b.pid, team: 1, c: {}, foes: foes(a.pid), left: 1, ...o }] });
  const r = room([0, 0], 20); g.review(r, r.log); g.review(r, r.log); const l = () => [...g.fresh.values()].map(f => f.s), kinds = p => l().filter(x => x.who === p).map(x => x.kind).sort(); assert.deepEqual(kinds(a.pid), ['cheat', 'deal']); assert.deepEqual(kinds(b.pid), ['deal']); assert.equal(l().find(x => x.kind === 'cheat').n, 1, 'je Match einmal'); assert.equal(g.active(a.pid).length, 0); g.fresh.clear(); const q = room([2, 1], 170, { left: 0 }); q.match.p[0] = {}; g.review(q, q.log); assert.equal(g.fresh.size, 0, 'normale Revanche ist unverdächtig');
});
