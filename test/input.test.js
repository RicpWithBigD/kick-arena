// Freie Tastenbelegung.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Input, cleanBinds, defaultBinds, ACTIONS } from '../client/input.js';
import { Touch } from '../client/touch.js';

function setup(t, binds) {
  const on = {}, old = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), pad = { connected: true, mapping: 'standard', id: 'Xbox', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) }, state = { pad: null };
  globalThis.addEventListener = (k, f) => { (on[k] ||= []).push(f); }; Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [state.pad] } });
  t.after(() => { delete globalThis.addEventListener; if (old) Object.defineProperty(globalThis, 'navigator', old); else delete globalThis.navigator; });
  const i = new Input({ addEventListener() {} }, binds), ev = (type, o) => on[type].forEach(f => f({ target: { tagName: 'BODY' }, preventDefault() {}, stopPropagation() {}, ...o }));
  return { i, pad, state, down: code => ev('keydown', { code }), up: code => ev('keyup', { code }), mouse: button => ev('mousedown', { button }), read: () => i.read(1 / 60, [1, 0], true, () => null) };
}

test('Neue Taste wirkt, die alte nicht mehr', t => {
  const { i, down, up, read } = setup(t); read(); let res; i.listen('tackle', 0, ok => { res = ok; }); down('KeyG'); up('KeyG'); assert.equal(res, true); read();
  down('KeyQ'); up('KeyQ'); read(); assert.equal(i.state.t, 0); read(); down('KeyG'); up('KeyG'); read(); assert.equal(i.state.t, 1);
});

test('Vergebene Taste wird getauscht, keine Aktion bleibt ohne Taste', t => {
  const { i, down } = setup(t); let note; i.listen('tackle', 0, (ok, n) => { note = n; }); down('KeyE');
  assert.deepEqual([i.binds.keys.tackle[0], i.binds.keys.pass[1]], ['KeyE', 'KeyQ']); assert.match(note, /Pass/);
  i.listen('shoot', 0, () => {}); down('Space'); assert.deepEqual(i.binds.keys.shoot, ['Space', '']);
  const all = Object.values(i.binds.keys).flat().filter(Boolean); assert.equal(new Set(all).size, all.length); for (const a in ACTIONS) assert.ok(i.binds.keys[a].some(Boolean), a);
});

test('Gesperrte Tasten, Abbrechen, Leeren und Maustasten', t => {
  const { i, down, mouse } = setup(t), start = JSON.stringify(i.binds), run = (slot, f) => { let r; i.listen('tackle', slot, (...a) => { r = a; }); f(); return r; };
  assert.equal(run(0, () => down('ControlLeft'))[0], false); assert.equal(run(0, () => down('F5'))[0], false); assert.equal(run(0, () => down('Escape'))[0], false); assert.equal(run(0, () => down('Delete'))[0], false, 'letzte Taste bleibt'); assert.equal(JSON.stringify(i.binds), start);
  assert.equal(run(1, () => mouse(1))[0], true); assert.deepEqual([i.binds.keys.tackle[1], i.binds.keys.trick[1]], ['M1', '']); assert.equal(run(1, () => down('Delete'))[0], true); assert.equal(i.binds.keys.tackle[1], '');
});

test('Controller: umbelegen, tauschen, gehaltene Taste zählt nicht', t => {
  const { i, pad, state, read } = setup(t); state.pad = pad; pad.buttons[0].pressed = true; let res; i.listen('shoot', 'pad', ok => { res = ok; }); i.menu([], null); assert.equal(res, undefined);
  pad.buttons[0].pressed = false; i.menu([], null); pad.buttons[1].pressed = true; i.menu([], null); assert.equal(res, true); assert.deepEqual([i.binds.pad.shoot, i.binds.pad.tackle], [1, 2]);
  pad.buttons[1].pressed = false; read(); pad.buttons[2].pressed = true; read(); assert.equal(i.state.t, 1); assert.equal(i.label('tackle'), 'X');
});

test('Kaputte Speicherdaten richten keinen Schaden an', () => {
  for (const x of [null, 5, 'x', {}, { keys: 3 }]) assert.deepEqual(cleanBinds(x), defaultBinds());
  const b = cleanBinds({ keys: { up: ['KeyW', 'KeyW'], tackle: ['ControlLeft', 'KeyX'], pass: 'x' }, pad: { shoot: 9, pass: 3, trick: 3 } });
  assert.deepEqual([b.keys.up, b.keys.tackle, b.pad.shoot, b.pad.pass, b.pad.trick], [['KeyW', ''], ['', 'KeyX'], -1, 3, -1]);
});

test('Touch: Stick, Sprint, kurze Tipper und Effet', t => {
  const { i, read } = setup(t), h = i.touch = new Touch(); read(); h.press('shoot'); h.lift('shoot'); read(); read(); assert.equal(i.state.sh, 0, 'ohne Touch-Modus wirkungslos');
  h.enable(true); h.clear(); h.move(0.1, 0); read(); assert.equal(i.state.x, 0, 'Ruhezone'); assert.equal(i.state.z, 0);
  h.move(0, 1); read(); assert.ok(Math.abs(i.state.x - 1) < 1e-9, 'nach oben = Blickrichtung'); assert.equal(i.state.s, 0); h.move(1.5, 0); read(); assert.ok(Math.abs(i.state.z - 1) < 1e-9); assert.equal(i.state.s, 1);
  h.press('pass'); h.lift('pass'); read(); read(); h.press('tackle'); h.lift('tackle'); read(); read(); assert.deepEqual([i.state.p, i.state.t], [1, 1]);
  h.press('curve'); h.press('shoot'); for (let n = 0; n < 30; n++) read(); assert.ok(i.charge > 0.4); h.lift('shoot'); read(); assert.deepEqual([i.state.sh, i.state.fs, h.curve], [1, 1, false]);
  h.press('shoot'); read(); h.lift('shoot'); read(); assert.deepEqual([i.state.sh, i.state.fs, i.state.m], [2, 0, 0]);
});

test('Touch: Sprintknopf wirkt nur gehalten, neben Lenken und Schuss, und bleibt nie hängen', t => {
  const { i, read } = setup(t), h = i.touch = new Touch(); h.enable(true); h.clear(); h.move(0, 0.9); read(); assert.equal(i.state.s, 0);
  h.press('sprint'); read(); assert.deepEqual([i.state.s, i.state.x > 0.7], [1, true], 'lenken und sprinten'); h.press('shoot'); read(); h.lift('shoot'); read(); assert.deepEqual([i.state.s, i.state.sh], [1, 1]); h.lift('sprint'); read(); assert.deepEqual([i.state.s, i.state.x > 0.7], [0, true], 'nur der Sprint endet');
  h.move(0, 1.5); read(); assert.equal(i.state.s, 1, 'Stick weit ziehen geht weiterhin'); h.press('sprint'); read(); h.lift('sprint'); read(); assert.equal(i.state.s, 0, 'Loslassen gilt auch bei weitem Stick'); h.move(0, 1.5); read(); assert.equal(i.state.s, 0); h.move(0, 0.8); h.move(0, 1.5); read(); assert.equal(i.state.s, 1);
  h.move(0, 0.8); h.press('sprint'); read(); assert.equal(i.state.s, 1); h.clear(); read(); assert.equal(i.state.s, 0, 'Unterbrechung');
});

test('Touch: Pause lässt nichts hängen, Controller übernimmt', t => {
  const { i, pad, state, read } = setup(t), h = i.touch = new Touch(); let menu = 0; h.onMenu = () => { menu++; }; h.enable(true); h.move(1, 0); h.press('shoot'); h.press('menu');
  assert.deepEqual([menu, h.x, h.frame().shoot], [1, 0, undefined]); h.move(1, 0); i.menu([], null); read(); assert.equal(i.state.z, 0);
  state.pad = pad; pad.buttons[3].pressed = true; read(); assert.equal(h.active, false);
});

test('Touch: Zielpunkt im Duell bleibt nach dem Loslassen stehen', t => {
  const { i, read } = setup(t), h = i.touch = new Touch(); h.enable(true); read(); assert.equal(i.state.m, 0); h.show('shooter'); read(); assert.deepEqual([i.state.m, i.state.tz], [1, 0]);
  h.move(0.8, 0.8); read(); const { tz, ty } = i.state; assert.ok(tz > 2 && ty > 1.8, `${tz} ${ty}`); h.move(0, 0); read(); assert.equal(i.state.tz, tz); h.move(0, -1); read(); assert.ok(i.state.ty <= 0.3);
  h.show('keeper'); read(); assert.equal(i.state.m, 0); h.show('shooter'); read(); assert.equal(i.state.tz, 0);
});
test('Start am Controller öffnet die Pause einmal je Druck, auch gehalten und nach dem Weiterspielen', t => {
  const { i, pad, state, read } = setup(t); let paused = false, n = 0; i.onMenu = () => { paused = !paused; n++; }; state.pad = pad; const frame = () => (paused ? i.menu([], null) : read()), run = k => { for (let j = 0; j < k; j++) frame(); };
  run(3); assert.equal(n, 0); pad.buttons[9].pressed = true; run(20); assert.deepEqual([paused, n], [true, 1]); pad.buttons[9].pressed = false; run(3); assert.equal(n, 1);
  pad.buttons[9].pressed = true; run(20); assert.deepEqual([paused, n], [false, 2]); pad.buttons[9].pressed = false; run(3); pad.buttons[9].pressed = true; run(1); assert.deepEqual([paused, n], [true, 3]);
});
