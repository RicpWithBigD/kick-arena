// Torszenen: Aufzeichnung im Match, vier Kameras, automatische Wiederholung und Abspieler. Alles ohne Grafik.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMatch, stepMatch } from '../shared/match.js';
import { onField } from '../shared/street.js';
import { HZ, createFilm, open } from '../shared/film.js';
import { LONG } from '../shared/party.js';
import { LENSES, lens } from '../client/lenses.js';
import { Reel, frameAt, unpack } from '../client/replay.js';
import { CAMS, Projector } from '../client/theatre.js';

const people = n => Array.from({ length: n * 2 }, (_, i) => ({ team: i < n ? 0 : 1, bot: 1, name: 'Bot ' + i })), made = new Map();
const play = (mode, n, seed) => { const k = [mode, n, seed].join(); if (!made.has(k)) { const m = createMatch({ roster: people(n), seed, level: seed % 3, mode, time: mode === 'street' ? 150 : 180 }); while (m.ph !== 'end') { stepMatch(m); m.events = []; } made.set(k, m); } return made.get(k); };
const LIST = [['match', 2, 1], ['match', 2, 4], ['match', 1, 2], ['duel', 1, 1], ['duel', 1, 3], ['street', 1, 1], ['street', 2, 2]], scenes = f => { let n = 0; for (const [mode, k, s] of LIST) { const m = play(mode, k, s); onField(m, () => { for (const c of m.film.done) { f(c, m, mode); n++; } }); } assert.ok(n > 15, `nur ${n} Szenen`); };

test('Aufzeichnung: Jedes gewertete Tor ergibt genau eine Szene, im Duell auch jede Parade', () => {
  for (const [mode, n, seed] of LIST) { const m = play(mode, n, seed), l = m.film.done; assert.deepEqual(l.map(c => c.n), [...new Set(l.map(c => c.n))].sort((a, b) => a - b)); const goals = l.filter(c => c.k === 'goal').length, all = m.sc[0] + m.sc[1]; assert.ok(l.length <= 14); if (all <= 14 && mode !== 'duel') assert.equal(goals, all, mode); if (mode === 'duel') { assert.equal(goals, all); assert.equal(l.length - goals, m.stats.saves[0] + m.stats.saves[1], 'Paraden'); } }
});
test('Aufzeichnung: gleichmäßige Bilder, Vorlauf, Schuss, Torwart, Netz und erster Jubel sind drauf, ohne Sprünge', () => {
  scenes((c, m, mode) => { const o = open(c, mode); assert.ok(o, 'lesbar'); assert.equal(o.frames.length, c.len); assert.ok(Math.abs(o.end - (c.len - 1) / HZ) < 1e-9); assert.ok(o.at >= 1.5 && o.end - o.at > 0.9, `${o.at.toFixed(2)} von ${o.end.toFixed(2)}`); if (o.shot) assert.ok(o.shot.t >= 0 && o.shot.t <= o.at + 0.02);
    for (let i = 1; i < o.frames.length; i++) { const a = o.frames[i - 1], b = o.frames[i]; assert.ok(Math.hypot(a.b.x - b.b.x, a.b.z - b.b.z) < 2.3, 'Ball springt'); b.p.forEach((p, j) => assert.ok(Math.hypot(p.x - a.p[j].x, p.z - a.p[j].z) < 0.95, 'Spieler springt')); }
    if (c.k === 'goal') { const b = frameAt(o, o.at + 0.06).b; assert.ok(Math.abs(b.x) > Math.abs(frameAt(o, Math.max(0, o.at - 0.3)).b.x) - 0.2, 'der Ball geht zum Tor'); assert.ok(o.cues.some(q => q.type === 'goal')); } });
});
test('Aufzeichnung: Größe und Speicher bleiben begrenzt', () => {
  let most = 0; scenes(c => { most = Math.max(most, JSON.stringify(c).length); }); assert.ok(most < 45000, `${most} Zeichen je Szene`); const m = createMatch({ roster: people(2), seed: 2, time: 600 }); let roll = 0; for (let i = 0; i < 60 * 90; i++) { stepMatch(m); m.events = []; roll = Math.max(roll, m.film.roll.length); assert.ok(m.film.cues.length <= 300); } assert.ok(roll <= 260, String(roll));
});
test('Aufzeichnung verändert das Match nicht: Mit und ohne sie läuft es Schritt für Schritt gleich', () => {
  const run = off => { const m = createMatch({ roster: people(2), seed: 9 }); if (off) Object.defineProperty(m, 'film', { get: () => createFilm(), set() {} }); for (let i = 0; i < 60 * 60; i++) { stepMatch(m); m.events = []; } return JSON.stringify([m.b, m.p.map(p => [p.x, p.z, p.ry, p.act]), m.sc, m.tally, m.g.map(g => [g.x, g.z])]); }; assert.equal(run(false), run(true));
});
test('Fremde oder kaputte Szenen werden abgelehnt statt abgespielt', () => {
  const c = play('match', 2, 1).film.done[0]; for (const bad of [null, {}, { ...c, v: 2 }, { ...c, f: 'x' }, { ...c, len: 1e9 }, { ...c, np: 40 }, { ...c, f: c.f.slice(1) }, { ...c, f: c.f.map(() => '1 z99999999') }, { ...c, f: c.f.map(() => '') }]) assert.equal(unpack(bad, '2'), null); const p = new Projector([{}], '2'); assert.equal(p.load(0), false); assert.equal(p.frame(0.016, 1.7), null);
});

test('Kameras: vier eigene Blickwinkel, ruhig geführt, nie im Boden, Ball im Bild', () => {
  assert.equal(new Set(LENSES.map(l => l[0])).size, 4); let seen = 0, hit = 0, worst = 0, far = 0, pairs = 0;
  scenes((c, m, mode) => { const o = unpack(c, mode); for (const [name] of LENSES) for (const aspect of [1.78, 0.46]) { let was = null; for (let t = 0; t <= o.end; t += 1 / 30) {
    const k = lens(name, o.eye, t, aspect), d = [k.lx - k.x, k.ly - k.y, k.lz - k.z], n = Math.hypot(...d); for (const v of Object.values(k)) assert.ok(Number.isFinite(v)); assert.ok(k.y > 0.6 && k.fov > 15 && k.fov < 86, name); assert.ok(n > 0.5); const u = d.map(v => v / n); if (was) worst = Math.max(worst, Math.acos(Math.min(1, u[0] * was[0] + u[1] * was[1] + u[2] * was[2])) * 180 / Math.PI * 30); was = u;
    if (t > o.eye.kick.t - 0.1 && t < o.at) { const b = frameAt(o, t).b, q = [b.x - k.x, b.y - k.y, b.z - k.z], z = q[0] * u[0] + q[1] * u[1] + q[2] * u[2], flat = Math.hypot(u[0], u[2]), sx = (q[0] * -u[2] + q[2] * u[0]) / flat, sy = Math.sqrt(Math.max(0, q[0] ** 2 + q[1] ** 2 + q[2] ** 2 - z * z - sx * sx)), h = Math.tan(k.fov * Math.PI / 360) * z; seen++; if (z > 0 && Math.abs(sx) < h * aspect && sy < h) hit++; } } }
    const at = LENSES.map(([name]) => lens(name, o.eye, o.eye.kick.t, 1.78)); for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) { pairs++; if (Math.hypot(at[i].x - at[j].x, at[i].y - at[j].y, at[i].z - at[j].z) > 1.5) far++; } });
  assert.ok(worst < 260, `größter Schwenk ${worst.toFixed(0)} Grad je Sekunde`); assert.ok(hit / seen > 0.96, `Ball nur in ${(hit / seen * 100).toFixed(1)} % der Bilder`); assert.ok(far / pairs > 0.9, 'Kameras stehen an verschiedenen Orten');
});

test('Automatische Wiederholung: spielt zum Ende, zeigt das Tor je Einstellung einmal und passt in die Jubelpause', () => {
  scenes((c, m, mode) => { for (const twice of [false, true]) for (let nr = 0; nr < 4; nr++) { const o = unpack(c, mode), r = new Reel(o, { nr, twice }); let t = 0, net = 0, parts = new Set(), last; for (let q = r.view(1 / 60); q; q = r.view(1 / 60)) { t += 1 / 60; net += q.net; parts.add(q.part); last = q; assert.ok(LENSES.some(l => l[0] === q.cam) && q.dt > 0 && Number.isFinite(q.v.b.x)); assert.ok(t < 12); } assert.equal(net, c.k === 'goal' ? (twice ? 2 : 1) : 0); assert.ok(parts.size >= 2 || o.eye.kick.t < 0.7); assert.ok(t < (twice ? LONG : 6.6), `${t.toFixed(1)} s`); assert.ok(last.t > o.at); } });
});
test('Abspieler: Pause, Spulen, Zeitlupe, Kamerawahl, Weiterschalten und Ende', () => {
  const m = play('match', 2, 1), before = JSON.stringify(m.film.done), p = new Projector(m.film.done, '2'), go = n => { let f; for (let i = 0; i < n; i++) f = p.frame(1 / 60, 1.78); return f; }; assert.ok(p.load(0)); const a = p.t; go(30); const fast = p.t - a; assert.ok(fast > 0.3); p.toggle(); const b = p.t; go(60); assert.equal(p.t, b, 'Pause hält'); p.toggle(); go(1); assert.ok(p.t > b);
  p.pick('tv'); p.slow = true; const s = p.t; go(30); assert.ok(Math.abs(p.t - s - 0.5 * 0.3) < 0.01, 'Zeitlupe'); p.slow = false; p.step(-99); assert.equal(p.at, 0); p.step(99); assert.ok(p.done && !p.run && p.at === 1); p.toggle(); assert.ok(p.run && p.at === 0, 'von vorn'); p.step(1); assert.ok(Math.abs(p.t - p.start - 1) < 1e-9);
  const key = go(1).cam.key; for (const [c] of CAMS) { p.pick(c); const f = go(1); assert.ok(f.warm && Number.isFinite(f.cam.x)); } assert.notEqual(go(1).cam.key, key); p.pick('gibtsnicht'); assert.ok(CAMS.some(c => c[0] === p.cam)); p.pick('auto'); p.turn(-1); assert.equal(p.cam, CAMS.at(-1)[0]); p.turn(1); assert.equal(p.cam, 'auto');
  p.load(99); assert.equal(p.i, p.clips.length - 1); p.load(-5); assert.equal(p.i, 0); go(900); assert.ok(p.done); p.free(); assert.equal(p.frame(1 / 60, 1), null); assert.equal(JSON.stringify(m.film.done), before, 'die Szenen selbst bleiben unverändert');
});
test('Abspieler: Dieselbe Stelle sieht immer gleich aus, egal ob abgespielt, gespult oder zurückgespult', () => {
  const m = play('street', 2, 2); onField(m, () => { for (const [c] of LENSES) { const p = new Projector(m.film.done, 'street'), pic = f => JSON.stringify([f.v.b, f.v.p.map(q => [q.x, q.z, q.ry, q.act]), f.cam.x, f.cam.y, f.cam.z, f.cam.lx, f.cam.fov]); p.load(0); p.pick(c); let f; for (let i = 0; i < 50; i++) f = p.frame(1 / 50, 1.78); const at = p.at, a = pic(f); p.toggle(); p.seek(0.95); p.frame(1 / 60, 1.78); p.seek(0.01); p.frame(1 / 60, 1.78); p.seek(at); const g = p.frame(1 / 60, 1.78); const [x, y] = [JSON.parse(a), JSON.parse(pic(g))]; assert.ok(Math.abs(x[0].x - y[0].x) < 1e-6 && Math.abs(x[2] - y[2]) < 1e-6 && Math.abs(x[3] - y[3]) < 1e-6, c); } });
});
test('Abspieler kennt weder Netz noch Match und kann nichts auslösen', () => {
  for (const f of ['client/theatre.js', 'client/lenses.js']) { const s = readFileSync(f, 'utf8'); assert.doesNotMatch(s, /from '[^']*(net|game|match|rooms|kick|player)\.js'/, f); assert.doesNotMatch(s, /net\.send|stepMatch|setInput|\.emit\(/, f); }
  const main = readFileSync('client/main.js', 'utf8'); assert.match(main, /input\.playing = name === 'game'/, 'im Abspieler liest das Spiel keine Eingaben');
});
