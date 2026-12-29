// Spielerkader: Prüfung fremder Angaben, Besetzung ohne Doppelte, Online-Übertragung des Aussehens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYERS, HAIR, TINT, BOOTS, GEAR, BUILD, CHEERS, AVATARS, FRAMES, EMBLEMS, FACE, NECK, LIMB, PART, cleanLook, defaultLook, castRoster, dressRoster } from '../shared/roster.js';
import { Rooms } from '../server/rooms.js';

const valid = l => Array.isArray(l) && l.length === Object.keys(PART).length && [PLAYERS, HAIR, TINT, BOOTS, GEAR, CHEERS, AVATARS, FRAMES, EMBLEMS, FACE, NECK, LIMB].every((a, i) => a[l[i]]);

test('Jeder Spieler ist vollständig und auf den ersten Blick anders', () => {
  assert.ok(PLAYERS.length >= 12); assert.equal(new Set(PLAYERS.map(p => p.name)).size, PLAYERS.length); assert.equal(new Set(PLAYERS.map(p => p.hair)).size, PLAYERS.length, 'gleiche Frisur');
  for (const [i, p] of PLAYERS.entries()) { assert.ok(valid(defaultLook(i)), p.name); assert.ok(BUILD[p.build] && p.tall > 1.7 && p.tall < 1.95 && p.nr > 1 && p.nr < 100 && p.name.length <= 12, p.name); }
});

test('Aussehen aus fremder Hand wird geprüft', () => {
  for (const v of [null, undefined, 5, 'x', {}, [], [99], [-1], [1.5], ['0'], [NaN]]) assert.equal(cleanLook(v), null);
  assert.deepEqual(cleanLook([2]), defaultLook(2)); assert.deepEqual(cleanLook([2, 999, '1', -4, null, 99]), defaultLook(2)); assert.deepEqual(cleanLook([0, 9, 3, 1, 2]), [0, 9, 3, 1, 2, 0, 0, 0, 0, 0, 0, 0], 'ältere Angaben mit fünf Werten bleiben gültig'); assert.deepEqual(cleanLook([0, 9, 3, 1, 2, 3, 1, 99, 1e9]), [0, 9, 3, 1, 2, 3, 1, 0, 0, 0, 0, 0]); assert.equal(cleanLook([0, 0, 0, 0, 0, 0, 0, 0, 101])[8], 101, 'Saisonabzeichen');
});

test('Besetzung: kein Gesicht doppelt, gleiche Eingabe gibt gleiches Ergebnis, eigene Wahl bleibt', () => {
  for (let who = 0; who < PLAYERS.length; who++) for (let seed = 0; seed < 12; seed++) {
    const mine = cleanLook([who, 7, 3, 1, 2]), a = castRoster([mine, null, null, null], 3, seed); assert.deepEqual(a, castRoster([mine, null, null, null], 3, seed)); assert.deepEqual(a[0], mine); assert.equal(new Set(a.map(l => l[0])).size, 7); assert.ok(a.every(valid));
  }
  assert.equal(castRoster(Array(4).fill(null), 12).length, 16);
  const r = dressRoster([{ name: 'Ich', nr: 5, look: [3] }, { name: 'Bot 1', bot: 1 }]); assert.equal(r[0].name, 'Ich'); assert.equal(r[0].nr, 5); assert.equal(r[1].name, PLAYERS[r[1].look[0]].name); assert.equal(r[1].nr, PLAYERS[r[1].look[0]].nr);
});

test('Online: alle bekommen dieselbe Aufstellung, auch nach Wiedereinstieg, alte Clients ohne Angabe eingeschlossen', () => {
  const rooms = new Rooms({ log() {} }), client = (token, key) => { const got = {}, send = (k, d) => { got[k] = d; }; send.raw = () => true; return { got, c: rooms.attach(send, token, key) }; };
  const a = client(), b = client(); rooms.handle(a.c, 'join', { kind: 'create', mode: '2', name: 'A', look: [4, 9, 3, 1, 2] }); rooms.handle(b.c, 'join', { kind: 'code', code: a.got.lobby.code, name: 'B' }); rooms.handle(b.c, 'set', { look: 'kaputt' });
  rooms.handle(a.c, 'set', { bots: 1, look: [4, 1, 3, 1, 2], ready: 1 }); rooms.handle(b.c, 'set', { ready: 1 }); rooms.handle(a.c, 'start');
  const r = a.got.start.roster; assert.deepEqual(r, b.got.start.roster); assert.deepEqual(r.find(p => p.name === 'A').look, [4, 1, 3, 1, 2, 0, 0, 0, 0, 0, 0, 0]); assert.ok(r.every(p => valid(p.look))); assert.equal(new Set(r.map(p => p.look[0])).size, 4);
  rooms.detach(b.c); const back = client(b.c.token, b.c.key); assert.deepEqual(back.got.start.roster, r);
});
