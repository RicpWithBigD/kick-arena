// Match-Präsentation: Jubelszenen auf dem Server, Regie und Wiederholung im Browser. Alles ohne Grafik.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, stepMatch, setInput, snapshot, OPENING } from '../shared/match.js';
import { GOALS, LONG, SHORT, JOYS } from '../shared/party.js';
import { L, W, ACT, GK } from '../shared/core.js';
import { emptyInput } from '../shared/player.js';
import { callFoul } from '../shared/referee.js';
import { Game } from '../client/game.js';
import { Director } from '../client/director.js';
import { Replay, KEEP, STEP } from '../client/replay.js';

const DT = 1 / 60, team = (n, bots = 1) => Array.from({ length: n * 2 }, (_, i) => ({ peer: 'p' + i, name: 'P' + i, team: i < n ? 0 : 1, bot: bots && i ? 1 : 0 }));
const toPlay = m => { while (m.ph !== 'play') stepMatch(m); return m; };
/** Ball kurz vor der Linie ins rechte (0) oder linke (1) Tor schicken. */
const score = (m, t = 0, by = -1, shot = null) => { m.g.forEach(g => { g.off = 1; }); m.touch = by; m.shot = shot; Object.assign(m.b, { x: (t ? -1 : 1) * (L - 0.6), y: 0.5, z: 0, vx: t ? -20 : 20, vy: 0, vz: 0, own: -1 }); for (let i = 0; i < 20 && m.ph === 'play'; i++) stepMatch(m); assert.equal(m.ph, 'goal'); m.g.forEach(g => { g.off = 0; }); };

/** Solo-Match mit Regie, wie es der Browser jede 1/60 s macht. each(o, v) sieht jedes Bild. */
function stage(n, seed = 3) {
  const game = new Game({ roster: team(n), me: 0, mode: 'match', solo: true, level: 0 }), at = (k, j) => { const v = game.cur, q = k === 'p' ? v.p[j] : k === 'g' ? v.g[j] : v.r; return { x: q.x, z: q.z, ry: q.ry || 0, head: 1.7 }; };
  game.match = createMatch({ roster: team(n), seed, level: 0 }); game.buf = []; game.receive(snapshot(game.match, true)); const d = new Director(at); d.reset(game); const input = emptyInput();
  return { game, d, input, m: game.match, run(sec, each, aspect) { for (let i = 0; i < sec * 60; i++) { const v = game.update(DT, () => input); for (const e of game.events) d.event(e, v); const o = d.update(v, DT, aspect); check(o); each?.(o, v); } } };
}
function check({ cam, v, dt }) {
  assert.ok(dt > 0 && dt <= DT + 1e-9 && v); if (!cam) return;
  for (const k of ['x', 'y', 'z', 'lx', 'ly', 'lz', 'fov']) assert.ok(Number.isFinite(cam[k]), `${cam.key}: ${k} = ${cam[k]}`);
  assert.ok(cam.y > 0.4, cam.key + ' unter dem Rasen'); assert.ok(cam.fov > 20 && cam.fov < 85); if (cam.key === 'opening') return; if (cam.far) return assert.ok(Math.abs(cam.x) < L && cam.z < W + 10 && cam.y > 6, 'Übertragungskamera');
  assert.ok(Math.abs(cam.x) < L + 5 && Math.abs(cam.z) < W + 0.6, `${cam.key} außerhalb: ${cam.x.toFixed(1)}/${cam.z.toFixed(1)}`);
}

test('Jubel: Schütze läuft, Mitspieler umarmt, Gegner und Torwart sind enttäuscht, der Anstoß stellt alle neu auf', () => {
  for (const [n, t] of [[1, 0], [1, 1], [2, 0], [2, 1]]) for (const joy in JOYS) {
    const m = toPlay(createMatch({ roster: team(n), seed: 11, level: 0 })), by = t ? n : 0, J = JOYS[joy]; m.joys = [joy]; score(m, t, by); const seen = new Set(), other = new Set(), from = { ...m.p[by] }; let far = 0;
    assert.equal(m.party.hero, by); assert.equal(m.party.name, joy); const mate = new Set(); while (m.ph === 'goal') { const was = m.p.map(p => [p.x, p.z]); stepMatch(m); m.p.forEach((p, j) => { if (m.ph === 'goal') { assert.ok(Math.abs(p.x) <= L && Math.abs(p.z) <= W, 'auf dem Platz'); assert.ok(Math.hypot(p.x - was[j][0], p.z - was[j][1]) < 0.25, 'kein Sprung'); (p.team === t ? j === by ? seen : mate : other).add(p.act); if (j === by && p.act && p.act === J.end && m.party.t < 4) assert.ok(Math.hypot(p.vx, p.vz) < 1, joy + ': steht, bevor der Auftritt beginnt'); } }); if (m.ph === 'goal') far = Math.max(far, Math.hypot(m.p[by].x - from.x, m.p[by].z - from.z)); }
    assert.ok(far > (joy === 'chill' ? 0.4 : 2), `${joy}: Schütze läuft ${far}`); if (J.go) assert.ok(seen.has(J.go), joy); assert.ok(seen.has(J.slide ? ACT.SLIDE : J.hug && n === 2 ? ACT.HUG : J.end), joy + [...seen]); if (n === 2) assert.ok(mate.has(J.hug ? ACT.HUG : J.mates), `${joy}: Mitspieler ${[...mate]}`);
    assert.ok(other.has(ACT.SAD) && !other.has(ACT.CHEER) && !other.has(ACT.HUG)); assert.equal(m.ph, 'cd');
    const fresh = createMatch({ roster: team(n), seed: 1 }); m.p.forEach((p, j) => { assert.deepEqual([p.x, p.z, p.vx, p.vz], [fresh.p[j].x, fresh.p[j].z, 0, 0]); assert.equal(p.act, 0); }); assert.deepEqual([m.b.x, m.b.z], [0, 0]);
  }
});

test('Jubel wechseln sich ab: alle kommen dran, nie zweimal derselbe hintereinander', () => {
  for (let seed = 1; seed < 9; seed++) { const m = createMatch({ roster: team(1), seed, level: 0 }), l = []; for (let k = 0; k < 24; k++) { toPlay(m); score(m, 0, 0); l.push(m.party.name); if (l.length > 1) assert.notEqual(l[k], l[k - 1], l.join(' ')); m.ct = 0.02; m.sc = [0, 0]; } for (let k = 0; k < 24; k += 6) assert.equal(new Set(l.slice(k, k + 6)).size, Object.keys(JOYS).length); }
});

test('Jubel ist bei allen gleich: Jeder Zustand steht im Schnappschuss des Servers', () => {
  for (const joy in JOYS) { const m = toPlay(createMatch({ roster: team(2), seed: 4, level: 0 })); m.joys = [joy]; score(m, 0, 0); const seen = new Set(); while (m.ph === 'goal') { stepMatch(m); const s = JSON.parse(JSON.stringify(snapshot(m))); m.p.forEach((p, j) => { if (m.ph === 'goal') assert.equal(s.p[j][5], p.act); }); seen.add(s.p[0][5]); } assert.ok(seen.size > 1, joy); }
});

test('Eigentor: Der Gegner feiert, nicht der Unglücksrabe', () => { const m = toPlay(createMatch({ roster: team(2), seed: 2, level: 0 })); score(m, 0, 3); assert.equal(m.p[m.party.hero].team, 0); assert.equal(m.p[3].act, ACT.SAD); assert.equal(m.g[1].act, GK.SAD); });

test('Überspringen gilt erst, wenn alle Menschen zustimmen. Bots zählen nicht', () => {
  const left = (bots, who) => { const m = toPlay(createMatch({ roster: team(1, bots), seed: 5, level: 0 })); score(m, 0, 0); let n = 0; while (m.ph === 'goal') { if (n === 90) for (const j of who) setInput(m, j, { ...emptyInput(), sk: 1 }); stepMatch(m); n++; } return n * DT; };
  assert.ok(left(0, [0]) > SHORT - 0.1, 'einer allein reicht nicht'); assert.ok(left(0, [0, 1]) < 2); assert.ok(left(1, [0]) < 2, 'gegen Bots sofort');
  const m = createMatch({ roster: team(1), seed: 1 }); let n = 0; while (m.ph === 'cd') { stepMatch(m); n++; } assert.ok(Math.abs(n * DT - OPENING) < 0.05); const q = createMatch({ roster: team(1), seed: 1 }); setInput(q, 0, { ...emptyInput(), sk: 1 }); n = 0; while (q.ph === 'cd') { stepMatch(q); n++; } assert.ok(Math.abs(n * DT - 3) < 0.05, 'Einlauf übersprungen, Countdown bleibt');
});

test('Besondere Tore bekommen eine längere Wiederholung, die Art steht im Ereignis', () => {
  const kind = set => { const m = toPlay(createMatch({ roster: team(1), seed: 5, level: 0 })); m.g.forEach(g => { g.off = 1; }); Object.assign(m.b, { x: L - 0.6, y: 0.5, z: 0, vx: 20, vy: 0, vz: 0, own: -1 }); m.touch = 0; m.shot = { by: 0, t: m.time, v: 18, d: 8, head: 0, set: 0 }; set(m); let e; while (!(e = m.events.find(q => q[0] === 'goal'))) stepMatch(m); return [GOALS[e[3] % 10], Math.floor(e[3] / 10), m.ct > SHORT]; };
  assert.deepEqual(kind(() => {}), ['', 8, false]); assert.deepEqual(kind(m => { m.shot.d = 21; }), ['Fernschuss', 21, true]); assert.deepEqual(kind(m => { m.shot.head = 1; }), ['Kopfball', 8, true]);
  assert.deepEqual(kind(m => { m.shot.set = 1; }).slice(0, 1), ['Freistoß']); assert.deepEqual(kind(m => { m.shot.set = 2; }).slice(0, 1), ['Elfmeter']); assert.deepEqual(kind(m => { m.ot = 1; }).slice(0, 1), ['Golden Goal']); assert.ok(LONG > SHORT);
});

test('Regie beim Tor: Spielbild, Jubel, Zeitlupe, Gegner, dann sicher zurück zur Spielkamera', () => {
  for (const n of [1, 2]) for (const aspect of [1.78, 0.46]) for (let seed = 1; seed < 5; seed++) {
    const s = stage(n, seed), keys = []; let slow = 0, late = 0, cuts = 0, ball = -99, part = 0; s.run(OPENING + 1.2); s.m.emit('shot', 0, 20); s.run(0.2); score(s.m, 0, 0, { by: 0, t: s.m.time, v: 20, d: 20, head: 0, set: 0 }); assert.ok(s.m.ct > SHORT);
    s.run(LONG + 3, (o, v) => { const k = o.cam?.key || v.ph; if (keys.at(-1) !== k) keys.push(k); if (o.slow) { slow += DT; if (o.slow !== part) { part = o.slow; ball = -99; } if (o.v.b.x < ball - 0.1) cuts++; ball = o.v.b.x; } if (v.ph !== 'goal' && o.cam) late++; }, aspect);
    assert.equal(keys[0], 'goal'); assert.equal(keys[1], 'hero'); assert.ok(keys.includes('replay1') || keys.includes('replay2')); assert.deepEqual(keys.slice(-2), ['cd', 'play'], keys.join(' ')); assert.ok(slow > 2.4 && slow < 6.4, `Wiederholung ${slow}`); assert.equal(cuts, 0, 'Ball springt in der Zeitlupe nie zurück'); assert.equal(late, 0, 'beim Anstoß keine Szenenkamera');
  }
});

test('Überspringen bringt sofort die Spielkamera zurück', () => {
  const s = stage(2); s.run(OPENING + 1); score(s.m, 0, 0); s.run(1.5); assert.ok(s.d.skippable); s.d.skip(); s.input.sk++; s.run(3, (o, v) => { assert.equal(o.cam, null, v.ph); }); assert.equal(s.game.cur.ph === 'cd' || s.game.cur.ph === 'play', true);
});

test('Fouls mit Karten: Zweikampf, Karte, Bestrafter, bei Rot der Abgang, danach der Freistoß ohne Szenenkamera', () => {
  for (const [card, want] of [[1, ['pair', 'card', 'guilty']], [2, ['pair', 'card', 'guilty', 'off']]]) {
    const s = stage(2, 7), keys = []; s.run(OPENING + 0.5); const m = s.m, p = m.p[2], q = m.p[0]; Object.assign(q, { x: 9, z: -3, vx: 0, vz: 0 }); Object.assign(p, { x: 7.9, z: -3.1, tkD: card === 2 ? 9 : 1, fc: 1 }); Object.assign(m.b, { x: 10, z: -3 }); callFoul(m, p, q, 0.2); assert.equal(m.foul.card, card);
    s.run(14, (o, v) => { const k = o.cam?.key; if (k && keys.at(-1) !== k) keys.push(k); if (v.ph !== 'foul') assert.equal(o.cam, null, 'Szene nur während der Unterbrechung'); }); assert.deepEqual(keys, want);
  }
});

test('Mehrere Ereignisse hintereinander und Abpfiff: Die Regie räumt immer auf', () => {
  const s = stage(2, 9); s.run(OPENING + 0.5); for (let k = 0; k < 5; k++) { score(s.m, k % 2, k % 2 ? 2 : 0); s.run(k === 2 ? 0.4 : LONG + 0.2); while (s.m.ph !== 'play') s.run(DT * 2); s.run(0.1); assert.equal(s.d.scene, null); assert.equal(s.d.replay.on, null); assert.equal(s.d.update(s.game.cur, DT).cam, null); }
  Object.assign(s.m, { tl: 0.01, sc: [3, 2] }); const keys = new Set(); s.run(8, o => keys.add(o.cam?.key)); assert.ok(keys.has('winner') && keys.has('wide')); assert.equal(s.m.p[0].act, ACT.CHEER); assert.equal(s.m.p[2].act, ACT.SAD); s.d.reset(null); assert.equal(s.d.skippable, false);
});

test('Vergebene Chance: Schütze hadert, Mitspieler muntert auf, der Lauf wird nicht gestört', () => {
  const s = stage(2, 4); s.run(OPENING + 0.5); s.m.emit('shot', 0, 20); s.m.emit('post', -1, 20); const got = []; s.run(2, (o, v) => { got.push(...o.react.map(r => [r.kind, r.j, r.clip])); if (v.ph === 'play') assert.equal(o.cam, null); }); assert.deepEqual(got.map(String), ['p,0,ohno', 'p,1,clap']);
});

test('Aufzeichnung: begrenzter Speicher, gleiches Tempo auf schnellen Bildschirmen, leer nach dem Abbruch', () => {
  const view = x => ({ ph: 'goal', b: { x, y: 0.3, z: 0 }, p: [{ x, z: 0, ry: 0 }], g: [{ x: 0, y: 0, z: 0 }] });
  for (const hz of [30, 60, 144]) {
    const r = new Replay(); let x = 0; for (let k = 0; k < hz * 20; k++) r.record(view(x += 6 / hz), 1 / hz); assert.ok(r.rec.length <= KEEP / STEP + 2, `${r.rec.length} Bilder`); r.mark(x, 0); for (let k = 0; k < hz * 0.8; k++) r.record(view(x += 6 / hz), 1 / hz); const at = x; r.goal({ x, z: 0 }); for (let k = 0; k < hz; k++) r.record(view(x += 6 / hz), 1 / hz);
    assert.ok(r.start()); const xs = []; let q, nets = 0; while ((q = r.view(1 / hz))) { xs.push(q.v.b.x); nets += q.net; } assert.ok(xs[0] < at - 5 && xs.at(-1) > at, 'Anlauf bis Tor'); assert.equal(nets, 1); for (let k = 1; k < xs.length; k++) assert.ok(xs[k] >= xs[k - 1] && xs[k] - xs[k - 1] < 8 / hz, 'gleichmäßig und langsamer als echt'); assert.equal(r.view(1 / hz), null);
  }
  const r = new Replay(); r.goal({ x: 0, z: 0 }); assert.equal(r.start(), false); r.stop(); assert.equal(r.view(DT), null);
});

test('Abpfiff im Solo-Spiel: Die Anzeige springt bei keiner Bildrate zurück, die Siegerkamera bleibt ruhig', () => {
  for (const mode of ['match', 'duel']) for (const hz of [30, 40, 59.94, 144]) for (const late of [0, 1, 2]) {      // late: Abpfiff auf verschiedene Spielschritte legen, die Zeit wird auf ms gerundet
    const game = new Game({ roster: team(1), me: 0, mode, solo: true, level: 0 }), at = (k, j) => { const q = k === 'p' ? game.cur.p[j] : k === 'g' ? game.cur.g[j] : game.cur.r; return { ...q, head: 1.7 }; }, d = new Director(at), keys = [], input = emptyInput(); d.reset(game);
    for (let i = 0; i < hz * 7; i++) game.update(1 / hz, () => input);
    if (mode === 'duel') Object.assign(game.match.duel, { turn: 9, sh: 1, res: [[1, 0, 1, 1, 0], [0, 1, 0, 0]], st: 'result', t: 0.05 + late / 60 }); else game.match.tl = 0.05 + late / 60;
    game.match.sc = [3, 1]; let over = 0; for (let i = 0; i < hz * 7; i++) { const dt = (0.8 + 0.4 * ((i * 0.618034) % 1)) / hz, v = game.update(dt, () => input), o = d.update(v, dt);      // Bildabstände schwanken wie im Browser
      if (v.ph === 'end') over = 1; else assert.ok(!over, `${mode} mit ${hz} Bildern/s: nach dem Abpfiff wieder „${v.ph}“`); const k = o.cam?.key || ''; if (over && keys.at(-1) !== k) keys.push(k); }
    assert.deepEqual(keys, ['', 'winner', 'wide'], `${mode} ${hz}`);
  }
});

test('Jubel: Der Schiedsrichter läuft zur Mitte und steht nicht zwischen Kamera und Schütze', () => {
  for (const joy in JOYS) for (const z of [-9, 2, 9]) {
    const s = stage(1), m = s.m; while (m.ph !== 'play') s.run(0.5); m.joys = [joy]; Object.assign(m.p[0], { x: 14, z }); Object.assign(m.rf, { x: 17, z: z > 0 ? 10 : -10 }); score(m, 0, 0); let hidden = 0, seen = 0;
    s.run(3.6, ({ cam, v }) => { if (cam?.key !== 'hero') return; seen++; const dx = cam.lx - cam.x, dz = cam.lz - cam.z, l = Math.hypot(dx, dz), a = ((v.r.x - cam.x) * dx + (v.r.z - cam.z) * dz) / l; if (a > 0 && a < l - 0.9 && Math.abs((v.r.x - cam.x) * dz - (v.r.z - cam.z) * dx) / l < 0.35) hidden++; });
    assert.ok(seen > 60, joy + ': Jubelkamera war da'); assert.ok(hidden < 6, `${joy}, z ${z}: ${hidden} Bilder verdeckt`); while (m.ph === 'goal') stepMatch(m); assert.ok(Math.hypot(m.rf.x, m.rf.z) < 12, 'steht wieder in der Mitte');
  }
});
