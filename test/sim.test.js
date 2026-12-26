import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, stepMatch, snapshot, setInput, queueInput, selfState } from '../shared/match.js';
import { createPlayer, stepPlayer, unpackSelf, emptyInput, cleanInput } from '../shared/player.js';
import { callFoul } from '../shared/referee.js';
import { L, W, GW, TICK } from '../shared/core.js';
import { playMatches, shotRate } from '../tools/balance.js';

const humans = n => [...Array(n * 2)].map((_, i) => ({ peer: 'p' + i, name: 'P' + i, team: i < n ? 0 : 1 }));
const until = (m, ph, max = 6000) => { let n = 0; while (m.ph !== ph && n++ < max) stepMatch(m); assert.equal(m.ph, ph); };

test('Match läuft vollständig und bleibt im Spielfeld', () => {
  const m = createMatch({ roster: humans(2).map(r => ({ ...r, bot: 1 })), seed: 7 });
  let n = 0;
  while (m.ph !== 'end' && n++ < 60 * 1500) {
    stepMatch(m);
    assert.ok(Number.isFinite(m.b.x + m.b.y + m.b.z), 'Ball ungültig');
    assert.ok(Math.abs(m.b.x) < L + 3 && Math.abs(m.b.z) <= W, `Ball außerhalb: ${m.b.x}/${m.b.z}`);
    if (n % 600 === 0) JSON.stringify(snapshot(m));
  }
  assert.equal(m.ph, 'end');
});

test('Gleicher Startwert ergibt das gleiche Match', () => {
  const run = () => { const m = createMatch({ roster: humans(2).map(r => ({ ...r, bot: 1 })), seed: 42 }); for (let i = 0; i < 6000; i++) stepMatch(m); return JSON.stringify(snapshot(m)); };
  assert.equal(run(), run());
});

test('Fairness: Reihenfolge und Farbe geben keinen Vorteil', () => {
  let first = 0, total = 0;
  for (const f of [0, 1]) for (const size of [1, 2]) { const r = playMatches(size, 25, f); first += r.wins[f]; total += r.wins[0] + r.wins[1]; assert.equal(r.unfinished, 0); }
  assert.ok(first / total > 0.33 && first / total < 0.67, `zuerst berechnetes Team gewann ${first}/${total}`);
});

test('Torquote: nah gefährlicher als fern', () => {
  const near = shotRate(9, 0.8, 200), far = shotRate(24, 0.8, 200);
  assert.ok(near > 0.5, `nah ${near}`); assert.ok(far < 0.45, `fern ${far}`); assert.ok(near > far + 0.2);
});

test('Bewegung und Schuss durch Eingaben', () => {
  const m = createMatch({ roster: humans(1), seed: 1 });
  until(m, 'play');
  const x = m.p[0].x;
  for (let i = 0; i < 60; i++) { setInput(m, 0, { x: 1, z: 0 }); stepMatch(m); }
  assert.ok(m.p[0].x > x + 4);
  Object.assign(m.p[0], { x: 5, z: 0 }); m.b.x = 5.7; m.b.z = 0; m.b.vx = m.b.vz = 0;
  for (let i = 0; i < 20; i++) { setInput(m, 0, {}); stepMatch(m); }
  setInput(m, 0, { sh: 1, pw: 1, m: 1, tx: L, tz: 1, ty: 1 }); stepMatch(m);
  assert.ok(m.b.vx > 20, `Schusstempo ${m.b.vx}`);
});

test('Foul führt über Karte zum Freistoß und zurück ins Spiel', () => {
  const m = createMatch({ roster: humans(2), seed: 3 });
  until(m, 'play');
  callFoul(m, m.p[0], m.p[2], true); callFoul(m, m.p[0], m.p[2], true);
  assert.equal(m.p[0].fc, 1, 'nur ein Foul gleichzeitig');
  until(m, 'fk'); until(m, 'play');
});

test('Rote Karte: Spieler fehlt bis zum nächsten Tor, Team ist nie leer', () => {
  const m = createMatch({ roster: humans(2), seed: 3 });
  until(m, 'play'); m.p[0].yc = 1;
  callFoul(m, m.p[0], m.p[2], true); assert.equal(m.foul.card, 1 + 1);
  until(m, 'fk'); assert.ok(m.p[0].off); until(m, 'play');
  m.p[1].yc = 1; callFoul(m, m.p[1], m.p[2], true); until(m, 'play');
  assert.ok(!m.p[1].off, 'letzter Spieler bleibt');
  Object.assign(m.b, { x: L + 0.2, z: 0, y: 0.5, vx: 12, vz: 0 }); until(m, 'goal'); until(m, 'play');
  assert.ok(!m.p[0].off, 'nach dem Tor wieder dabei');
});

test('Freistoß-Duell: je fünf Schüsse, danach Sudden Death in Paaren', () => {
  for (let seed = 0; seed < 25; seed++) {
    const m = createMatch({ roster: humans(1).map(r => ({ ...r, bot: 1 })), mode: 'duel', seed });
    let n = 0; while (m.ph !== 'end' && n++ < 60 * 1800) stepMatch(m);
    const [a, b] = m.duel.res, sum = x => x.reduce((s, v) => s + v, 0);
    assert.equal(m.ph, 'end'); assert.equal(a.length, b.length); assert.ok(a.length >= 5);
    assert.equal(sum(a), m.sc[0]); assert.equal(sum(b), m.sc[1]); assert.notEqual(m.sc[0], m.sc[1]);
    if (a.length > 5) assert.equal(sum(a.slice(0, 5)), sum(b.slice(0, 5)));
  }
});

test('Duell mit Menschen: Schütze trifft, Torwart lässt sich steuern, Zeitlimit greift', () => {
  const m = createMatch({ roster: humans(1), mode: 'duel', seed: 5 });
  while (m.duel.st !== 'aim') stepMatch(m);
  setInput(m, 1, { z: -1 }); for (let i = 0; i < 50; i++) stepMatch(m);
  assert.ok(m.g[1].z < -2, `Torwart ${m.g[1].z}`);
  setInput(m, 0, { sh: 1, pw: 0.75, m: 1, tx: L, tz: GW - 0.8, ty: 1.9 });
  while (m.duel.st !== 'result') stepMatch(m);
  assert.equal(m.duel.res[0].length, 1);
  while (m.duel.sh !== 1 || m.duel.st !== 'result') stepMatch(m);
  assert.deepEqual(m.duel.res[1], [0], 'ohne Schuss zählt es als Fehlschuss');
});

test('Client-Vorausberechnung stimmt exakt mit dem Server überein', () => {
  const m = createMatch({ roster: humans(1), seed: 9 });
  until(m, 'play'); m.p[1].x = 25; m.p[1].z = 15; m.b.x = -25; m.b.z = -15;
  const me = createPlayer({ team: 0, name: 'x' }); unpackSelf(me, JSON.parse(JSON.stringify(selfState(m, 0))));
  for (let n = 1; n <= 240; n++) {
    const i = { ...emptyInput(), n, x: Math.sin(n / 30), z: Math.cos(n / 40), s: n > 60 ? 1 : 0, k: n > 100 ? 1 : 0, t: n > 180 ? 1 : 0 };
    queueInput(m, 0, [i]); stepMatch(m); stepPlayer(me, cleanInput(i), TICK);
  }
  assert.equal(m.p[0].ack, 240);
  assert.ok(Math.hypot(me.x - m.p[0].x, me.z - m.p[0].z) < 0.02, `Abweichung ${me.x - m.p[0].x}/${me.z - m.p[0].z}`);
});

test('Manipulierte Eingaben werden begrenzt', () => {
  const i = cleanInput({ x: 1e9, z: -1e9, pw: 99, tx: Infinity, sh: 'abc', fs: 7, ty: NaN });
  assert.ok(Math.hypot(i.x, i.z) <= 1.0001); assert.equal(i.pw, 1); assert.equal(i.sh, 0); assert.equal(i.fs, 1); assert.ok(Number.isFinite(i.tx) && Number.isFinite(i.ty));
  for (const bad of [null, undefined, 5, 'x', []]) assert.doesNotThrow(() => cleanInput(bad));
});
