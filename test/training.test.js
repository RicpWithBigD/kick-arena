// Training: Übungen, Bewertung, Aufzeichnung, Nachrechnen am Server, Belohnung nur einmal, Ansichten. Die Durchläufe spielen künstliche Spieler (tools/drillbots.js) mit der echten Spiellogik.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.js';
import { verify } from '../server/training.js';
import { SKILLS, playDrill } from '../tools/drillbots.js';
import { L, TICK, W, GW, GH } from '../shared/core.js';
import { createMatch, setInput, snapshot, stepMatch } from '../shared/match.js';
import { HIT, longest } from '../shared/drill.js';
import { CATS, CHUNK, DRILLS, KEEPERS, MAX_TAPE, MAX_TICKS, MEDALS, OPEN, REWARD, SPOTS, ZONES, applyRun, cleanOpen, cleanTraining, createTape, drillOf, drillRoster, medalOf, overview, readTape, triesOf } from '../shared/training.js';
import { applyTraining, cleanProgress, emptyProgress } from '../shared/progress.js';
import { emptyInput } from '../shared/player.js';
import { cardsView, dotsView, endView, freeView, hitText, infoView, pace, reach, sumView, tabsView, taskLine, timeFor } from '../client/training.js';
import { staged } from '../client/touch.js';

const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (f, what) => { for (let i = 0; i < 400; i++) { if (await f()) return; await wait(15); } assert.fail('Zeitüberschreitung: ' + what); };
const clean = h => { assert.doesNotMatch(h, /undefined|NaN|\[object/); return h; };

test('Übungen: vollständig, eindeutig, Medaillen steigen, Ziele liegen im Tor', () => {
  assert.equal(new Set(DRILLS.map(d => d.id)).size, DRILLS.length); assert.ok(!DRILLS.includes(OPEN) && drillOf('offen') === OPEN && drillOf('__proto__') === null && drillOf('nichts') === null);
  for (const [k] of CATS) assert.equal(DRILLS.filter(d => d.cat === k).length, 3, k);
  for (const d of DRILLS) { assert.ok(d.name && d.text && d.how, d.id); assert.ok(d.medals.length === 3 && d.medals[0] < d.medals[1] && d.medals[1] < d.medals[2], d.id); assert.ok(d.time || d.kind === 'run' || triesOf(d) >= 5, d.id); assert.ok(longest(d) * 60 <= MAX_TICKS, 'passt in die Aufzeichnung: ' + d.id); assert.ok(existsSync(`client/assets/menu/t-${d.id}.webp`), 'Bild fehlt: ' + d.id); }
  assert.ok([...DRILLS, OPEN].reduce((n, d) => n + statSync(`client/assets/menu/t-${d.id}.webp`).size, 0) < 700000); for (const [z, y, r] of ZONES) assert.ok(Math.abs(z) + r * 0.5 < GW && y + r * 0.5 < GH);
});
test('Jede Übung endet, das Können entscheidet, Silber schafft auch ein künstlicher Spieler überall', () => {
  for (const d of DRILLS) {
    const sum = {}, best = {}; for (const k of ['schwach', 'mittel', 'stark']) { const l = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => { const r = playDrill(d.id, 1000 + n * 77, SKILLS[k]); assert.equal(r.m.ph, 'end', d.id); assert.ok(r.ticks * TICK <= longest(d), d.id); assert.ok(r.tape.length < 6000, 'Aufzeichnung bleibt klein'); return r.pts; }); sum[k] = l.reduce((a, b) => a + b) / 10; best[k] = medalOf(d, Math.max(...l)); }
    for (let n = 11; n <= 40 && best.stark < 2; n++) best.stark = medalOf(d, playDrill(d.id, 1000 + n * 77, SKILLS.stark).pts);      // Silber gelingt im Winkel nur jedem zehnten Durchlauf: zehn Versuche wären Glückssache
    assert.ok(sum.schwach <= sum.stark * (d.kind === 'mate' ? 1.1 : 0.95), d.id + JSON.stringify(sum)); assert.ok(best.stark >= 2, `${d.id}: stark schafft nur ${MEDALS[best.stark]}`);
  }
});
test('Ohne Eingabe gibt es keine Medaille', () => { for (const d of DRILLS) { const m = createMatch({ roster: drillRoster(d, { name: 'A' }), mode: 'train', drill: d, seed: 5 }); let n = 0; while (m.ph !== 'end' && n++ < 60 * 210) { setInput(m, 0, emptyInput()); stepMatch(m); } assert.equal(m.ph, 'end', d.id); assert.equal(medalOf(d, m.drill.pts), 0, `${d.id}: ${m.drill.pts}`); } });
test('Aufzeichnung: Server kommt auf genau dieselben Punkte, Veränderungen fallen auf', () => {
  for (const d of DRILLS) { const r = playDrill(d.id, 4242, SKILLS.mittel), v = verify(d.id, 4242, r.tape); assert.deepEqual([v.pts, v.ticks], [r.pts, r.ticks], d.id); }
  const r = playDrill('elf1', 99, SKILLS.stark); assert.notEqual(verify('elf1', 100, r.tape).pts, r.pts, 'anderer Startwert, anderes Ergebnis'); assert.ok(verify('elf1', 99, r.tape.slice(0, 40)).bad); assert.ok(verify('elf1', 99, r.tape + r.tape.slice(0, 80)).bad); assert.ok(verify('schuss1', 99, r.tape).bad || verify('schuss1', 99, r.tape).pts !== r.pts);
  for (const s of [null, 5, '', '!!', 'A', '\u0000'.repeat(9), 'x'.repeat(MAX_TAPE + 1), {}]) assert.equal(readTape(s), null); assert.equal(verify('offen', 1, r.tape).bad, 'form'); assert.equal(verify('nix', 1, r.tape).bad, 'form');
});
test('Aufzeichnung: Rundung und Zähler, auch bei Unsinn', () => {
  const t = createTape(), got = []; let sh = 0; for (let n = 0; n < 500; n++) got.push(t.put({ ...emptyInput(), x: Math.sin(n), z: Math.cos(n * 0.3), s: n % 3 ? 1 : 0, sh: n % 50 ? sh : ++sh, pw: 0.63, tx: L, ty: 1.234, tz: -2.71, m: 1, fs: -1 })); t.put({ x: NaN, z: 1e9, sh: 'x', tx: Infinity });
  const list = readTape(t.text()).list.flatMap(([n, i]) => Array(n).fill(i)); assert.equal(list.length, 501); got.forEach((g, n) => assert.deepEqual(list[n], g)); assert.equal(got.at(-1).sh, 10); assert.ok(Math.abs(got[0].ty - 1.234) < 0.01);
});
test('Dieselbe Physik wie im Match, normale Matches kennen keine Übung', () => {
  const roster = [{ name: 'A', team: 0 }, { name: 'B', team: 1 }], a = createMatch({ roster, seed: 3 }); assert.equal(a.drill, null); stepMatch(a); assert.ok(!('dr' in snapshot(a)), 'Netzwerkformat unverändert');
  const b = createMatch({ roster: drillRoster(OPEN, { name: 'A' }, cleanOpen({ keeper: 0 })), mode: 'train', drill: OPEN, open: cleanOpen({ keeper: 0 }), seed: 3 }); for (const m of [a, b]) { m.ph = 'play'; for (const g of m.g) g.off = 1; m.p.forEach((p, k) => { p.x = -15; p.z = 9 + k; }); Object.assign(m.b, { x: 0, y: 2, z: 0, vx: 13, vy: 4, vz: 2, own: -1, wx: 0, wy: 20, wz: 0 }); for (let i = 0; i < 40; i++) stepMatch(m); }
  assert.deepEqual([a.b.x, a.b.y, a.b.z], [b.b.x, b.b.y, b.b.z]);
});
test('Freies Training: jede Einstellung läuft, neuer Ball auf Wunsch', () => {
  for (let spot = 0; spot < SPOTS.length; spot++) for (let keeper = 0; keeper < KEEPERS.length; keeper++) { const open = cleanOpen({ spot, keeper, men: 3, mate: spot ? 0 : 1 }), r = playDrill('offen', 7, SKILLS.mittel, { ticks: 600, open }); assert.notEqual(r.m.ph, 'end'); assert.equal(r.m.g[1].off, keeper ? 0 : 1); assert.ok(Number.isFinite(r.m.b.x + r.m.b.y + r.m.b.z)); }
  assert.deepEqual(cleanOpen({ spot: 99, keeper: -4, men: 'x', mate: {} }).spot < SPOTS.length, true);
  const m = createMatch({ roster: drillRoster(OPEN, { name: 'A' }, cleanOpen({})), mode: 'train', drill: OPEN, open: cleanOpen({}), seed: 1 }), i = emptyInput(); for (let n = 0; n < 60; n++) stepMatch(m); Object.assign(m.b, { x: -20, z: 9, own: -1 }); setInput(m, 0, { ...i, rq: 1 }); for (let n = 0; n < 5; n++) stepMatch(m); assert.ok(Math.hypot(m.b.x - m.p[0].x, m.b.z - m.p[0].z) < 4, 'Ball liegt wieder bei dir');
});
test('Aufstellung: du bist immer Nummer 0 und beim Torwarttraining im rechten Team', () => { for (const d of [...DRILLS, OPEN]) for (const mate of [0, 1]) { const l = drillRoster(d, { name: 'A', nr: 7 }, cleanOpen({ mate })); assert.equal(l[0].name, 'A'); assert.equal(l[0].team, d.kind === 'save' ? 1 : 0, d.id); assert.ok(l.slice(1).every(r => r.bot && r.team === 0), d.id); } });
test('Belohnung: je Medaille einmal, Wiederholungen bringen nichts, Rang, Saison und Matches bleiben unberührt', () => {
  const p = emptyProgress(), before = JSON.stringify([p.r, p.s, p.foes, p.seen]), d = DRILLS[0], top = 3000; let r = applyTraining(p, d.id, d.medals[0], 1e12); assert.deepEqual([r.medal, r.xp, r.coins, r.best], [1, REWARD[1].xp, REWARD[1].coins, 1]);
  r = applyTraining(p, d.id, d.medals[0], 1e12); assert.deepEqual([r.xp, r.coins, r.best], [0, 0, 0]); r = applyTraining(p, d.id, top, 1e12); assert.equal(r.xp, REWARD[2].xp + REWARD[3].xp); const xp = p.xp, c = p.coins.b; for (let i = 0; i < 500; i++) applyTraining(p, d.id, top + i, 1e12); assert.deepEqual([p.xp, p.coins.b], [xp, c], '500 Wiederholungen bringen nichts'); assert.deepEqual(p.tr[d.id].slice(0, 4), [top + 499, 3, 503, 503]);
  applyTraining(p, d.id, 0, 1e12); assert.deepEqual(p.tr[d.id].slice(0, 4), [top + 499, 3, 504, 503], 'ein schlechter Lauf nimmt nichts weg'); for (const q of DRILLS) applyTraining(p, q.id, 9000, 1e12); assert.equal(p.xp, DRILLS.length * 100); assert.equal(JSON.stringify([p.r, p.s, p.foes, p.seen]), before); for (const a of ['tr1', 'tr6', 'trg', 'tra']) assert.ok(p.ach[a], a);
  assert.equal(overview(p.tr).percent, 100); assert.deepEqual(cleanProgress(JSON.parse(JSON.stringify(p))).tr, p.tr); assert.equal(applyTraining(p, 'offen', 1e6, 1), null);
});
test('Gespeicherte Bestwerte: Unsinn fällt weg', () => { assert.deepEqual(cleanTraining(null), {}); assert.deepEqual(cleanTraining({ nix: [1, 1, 1], schuss1: 'x', elf1: [1e9, 9, 3, 7, NaN], elf2: [1, 1, 0] }), { elf1: [1e5, 3, 3, 3, 0] }); assert.deepEqual(cleanTraining(JSON.parse('{"__proto__":[1,1,1,1,1]}')), {}); });

test('Ansichten: jede Übung, jeder Zustand', () => {
  const none = {}, all = {}; for (const d of DRILLS) applyRun(all, d.id, d.medals[1], 1); const how = [['WASD', 'laufen']], key = { shoot: 'A', pass: 'B', ask: 'C', up: 'W', down: 'S' };
  for (const tr of [none, all]) { clean(sumView(tr)); clean(tabsView(tr, 0)); CATS.forEach((c, i) => { const h = clean(cardsView(tr, i, DRILLS[0].id)); assert.equal((h.match(/data-a="trainPick:/g) || []).length, 3); }); for (const d of DRILLS) assert.match(clean(infoView(tr, d.id, how, '<b>')), new RegExp('trainGo:' + d.id)); } clean(freeView(cleanOpen({}), how)); assert.match(infoView(none, 'elf1', [['<img>', 'x']], ''), /&#60;img&#62;/);
  for (const d of DRILLS) {
    const m = createMatch({ roster: drillRoster(d, { name: 'A' }), mode: 'train', drill: d, seed: 2 }); for (let i = 0; i < 400; i++) { stepMatch(m); const s = snapshot(m).dr; for (const touch of [0, 1]) clean(taskLine(s, d, key, touch)); clean(dotsView(s)); reach(d, d.kind === 'run' ? pace(d, s) : s.pts); }
    const r = playDrill(d.id, 3, SKILLS.stark), s = snapshot(r.m).dr; for (const run of [null, applyRun({}, d.id, r.pts, 1)]) for (const state of ['wait', 'done', 'local']) { const h = clean(endView({ id: d.id, pts: r.pts, d: s, was: 0, state, run: run && { ...run, up: 0, ach: ['tr1'] } })); assert.match(h, new RegExp('trainGo:' + d.id)); }
  }
  for (const d of DRILLS) for (const kind of Object.values(HIT)) { const t = hitText({ last: [1, kind, 120, 50, 60] }, d); if (t) clean(t.join()); } assert.ok(timeFor(drillOf('drib1'), 3) < timeFor(drillOf('drib1'), 1));
});
test('Handy: Bedienung bleibt beim Üben, nur nach dem eigenen Standard weicht sie kurz', () => {
  const v = (ph, set) => ({ ph, drill: {}, set, p: [{ off: 2 }] }); assert.equal(staged(v('play'), 0), false, 'als Torwart ist die Feldfigur weg, der Knopf bleibt'); assert.equal(staged(v('cd'), 0), false); assert.equal(staged(v('play', { sh: -1, st: 'flight' }), 0), false); assert.equal(staged(v('fk', { sh: 0, st: 'aim' }), 0), false); assert.equal(staged(v('play', { sh: 0, st: 'flight' }), 0), true); assert.equal(staged(v('end'), 0), true);
});

// ---------- Echte Verbindungen ----------
async function setup(t, options = {}) {
  let now = 1.8e12; const app = createApp({ clock: () => now, proxy: true, log() {}, ...options }); await new Promise(r => app.http.listen(0, '127.0.0.1', r)); let shut = 0; const close = () => (shut ? null : (shut = 1, app.close())); t.after(close); let nr = 0;
  const client = async (name, key) => { const ws = new WebSocket('ws://127.0.0.1:' + app.http.address().port, { headers: { 'x-real-ip': '9.8.1.' + ++nr } }), c = { ws, got: {}, tr: [], send: (k, d) => ws.send(JSON.stringify({ k, d })) }; ws.on('error', () => {}); ws.on('message', d => { const m = JSON.parse(d); c.got[m.k] = m.d; if (m.k === 'train') c.tr.push(m.d); }); await new Promise(r => ws.on('open', r)); c.send('hello', key ? { key } : {}); await until(() => c.got.me, 'Profil'); c.key = key || c.got.hi.key; if (name) { c.send('social', { a: 'hello', name }); await until(() => c.got.me.name === name || c.got.me.reg || [...app.profiles.faces.values()].some(f => f.name === name), 'Name'); } return c; };
  const ticket = async (c, id) => { const n = c.tr.length; c.send('train', { a: 'new', id }); await until(() => c.tr.length > n, 'Startnummer'); return c.tr.at(-1); };
  const hand = async (c, t, tape) => { const n = c.tr.length; for (let i = 0, k = 0; i < tape.length; i += CHUNK) c.send('train', { a: 'end', t, n: k++, d: tape.slice(i, i + CHUNK), z: i + CHUNK >= tape.length ? 1 : 0 }); await until(() => c.tr.length > n, 'Antwort'); return c.tr.at(-1); };
  return { app, client, ticket, hand, close, skip: s => { now += s * 1000; } };
}
test('Online: spielen, prüfen, speichern; Neustart behält alles; Bestwert bleibt', async t => {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'ka-')); t.after(() => rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })); const one = await setup(t, { dataDir }), a = await one.client('Anna'), coins = a.got.me.coins.b, rank = JSON.stringify(a.got.me.r);
  let k = await one.ticket(a, 'elf1'), r = playDrill('elf1', k.seed, SKILLS.stark); one.skip(r.ticks * TICK + 1); const d = await one.hand(a, k.t, r.tape); assert.deepEqual([d.a, d.pts, d.run.medal], ['done', r.pts, medalOf(drillOf('elf1'), r.pts)]); assert.ok(d.run.xp > 0); await until(() => a.got.me.tr?.elf1, 'Profil'); assert.equal(a.got.me.coins.b, coins + d.run.coins + d.run.up); assert.equal(JSON.stringify(a.got.me.r), rank);
  assert.deepEqual([(await one.hand(a, k.t, r.tape)).why], ['old'], 'eine Startnummer gilt einmal'); k = await one.ticket(a, 'elf1'); const s = playDrill('elf1', k.seed, SKILLS.schwach); one.skip(s.ticks * TICK + 1); const e = await one.hand(a, k.t, s.tape); assert.equal(e.pts, s.pts); assert.ok(e.run.was === r.pts); const best = Math.max(r.pts, s.pts); assert.equal(a.got.me.tr.elf1[0], best); await one.close();
  const two = await setup(t, { dataDir }), b = await two.client('', a.key); assert.deepEqual([b.got.me.tr.elf1[0], b.got.me.tr.elf1[2]], [best, 2]);
});
test('Online: Fälschungen bringen nichts', async t => {
  const { client, ticket, hand, skip } = await setup(t), a = await client('Anna'), b = await client('Ben'), before = JSON.stringify([a.got.me.xp, a.got.me.coins, a.got.me.tr]);
  let k = await ticket(a, 'schuss1'); const r = playDrill('schuss1', k.seed, SKILLS.stark); assert.equal((await hand(a, k.t, r.tape)).why, 'time', 'schneller als die Uhr'); k = await ticket(a, 'schuss1'); skip(300); assert.equal((await hand(b, k.t, r.tape)).why, 'old', 'fremde Startnummer'); const f = await hand(a, k.t, r.tape); assert.ok(f.a === 'no' || f.run.medal < 3, 'Aufzeichnung zu anderem Startwert');
  const n = a.tr.length; for (const d of [null, 5, 'x', [], {}, { a: 'new' }, { a: 'new', id: 'offen' }, { a: 'new', id: '__proto__' }, { a: 'new', id: { toString: 1 } }, { a: 'end' }, { a: 'end', t: 'x', n: 0, d: '', z: 1 }, { a: 'end', t: { x: 1 }, pts: 9999 }, { a: 'done', id: 'schuss1', pts: 9999 }]) a.send('train', d); await wait(200); assert.ok(a.tr.slice(n).every(d => d.a === 'no'));
  if (f.a === 'no') assert.equal(JSON.stringify([a.got.me.xp, a.got.me.coins, a.got.me.tr]), before); for (let i = 0; i < 80; i++) a.send('train', { a: 'new', id: 'elf1' }); await until(() => a.tr.some(d => d.why === 'fast'), 'Bremse');
});
test('Online: Ohne Namen zählt nichts, Verbindung bleibt benutzbar', async t => { const { client, ticket, hand, skip } = await setup(t), a = await client(''), k = await ticket(a, 'elf2'), r = playDrill('elf2', k.seed, SKILLS.mittel); skip(300); const d = await hand(a, k.t, r.tape); assert.deepEqual([d.a, d.no, d.pts], ['done', 'name', r.pts]); assert.ok(!a.got.me.tr?.elf2); });
