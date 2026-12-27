// Bedienung am Handy: weicht nur bei Szenen aus, die der Spielzustand vorgibt, und kommt danach sicher zurück.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Touch, staged } from '../client/touch.js';
import { createMatch, stepMatch, snapshot } from '../shared/match.js';
import { L } from '../shared/core.js';

const view = m => { const s = snapshot(m, true); return { s, ph: s.ph, duel: s.d || undefined, p: s.p.map(q => ({ off: q[6] })) }; };
const duel = (st, sh, ph = 'duel') => ({ ph, duel: { st, sh }, p: [{ off: 0 }, { off: 2 }] });
const roster = [{ name: 'A', team: 0 }, { name: 'B', team: 1 }];

test('Echtes Tor: Bedienung weg, solange gejubelt wird, beim Anstoß wieder da', () => {
  const m = createMatch({ roster, seed: 5 }), log = [];
  for (let i = 0; i < 60 * 17; i++) {
    if (i === 60 * 7) { m.g.forEach(g => { g.off = 1; }); Object.assign(m.b, { x: L - 0.6, y: 0.5, z: 0, vx: 20, vy: 0, vz: 0, own: -1 }); }
    stepMatch(m); const v = view(m), key = `${v.ph}:${staged(v, 0)}`; if (log.at(-1) !== key) log.push(key);
  }
  assert.deepEqual(log, ['cd:true', 'cd:false', 'play:false', 'goal:true', 'cd:false', 'play:false']);
});
test('Normales Spiel, Countdown und Standards lassen die Bedienung stehen', () => { for (const ph of ['cd', 'play', 'fk']) assert.equal(staged({ ph, p: [{ off: 0 }] }, 0), false, ph); assert.equal(staged(null, 0), false); });
test('Foul, Abpfiff und eigener Platzverweis blenden aus, der eines anderen nicht', () => {
  for (const ph of ['foul', 'end']) assert.equal(staged({ ph, p: [{ off: 0 }] }, 0), true, ph);
  const v = { ph: 'play', p: [{ off: 1 }, { off: 0 }] }; assert.equal(staged(v, 0), true); assert.equal(staged(v, 1), false);
});
test('Duell: Der Torwart behält den Knopf, solange der Ball fliegt', () => {
  assert.equal(staged(duel('flight', 0), 0), true); assert.equal(staged(duel('flight', 0), 1), false);
  for (const me of [0, 1]) { assert.equal(staged(duel('prep', 0), me), false); assert.equal(staged(duel('aim', 0), me), false); assert.equal(staged(duel('result', 0), me), true); assert.equal(staged(duel('result', 0, 'end'), me), true); }
});
test('Ausblenden löst gedrückte Knöpfe, ein aufliegender Daumen steuert danach weiter', () => {
  const t = new Touch(); t.press('shoot'); t.finger = 1; t.move(1, 0); t.hide(true);
  assert.equal(t.frame().shoot, undefined); assert.ok(t.x > 0.9); t.hide(false); assert.equal(t.finger, 1); assert.equal(t.frame().shoot, undefined);
  t.press('shoot'); assert.equal(t.frame().shoot, true);
});

test('Touch-Geräte werden sicher erkannt, damit dort nie Tastaturhinweise stehen', async () => {
  const { isPhone } = await import('../client/touch.js'), mm = (...on) => q => ({ matches: on.some(o => q === o) }), coarse = '(pointer: coarse)', both = '(hover: none) and (pointer: coarse)';
  assert.equal(isPhone(mm(both, coarse), { maxTouchPoints: 5 }), true, 'iPhone und die meisten Android-Geräte');
  assert.equal(isPhone(mm(coarse), { maxTouchPoints: 5 }), true, 'Android, das fälschlich eine Maus meldet');
  assert.equal(isPhone(mm(), { maxTouchPoints: 5, userAgent: 'Mozilla/5.0 (Linux; Android 14)' }), true, 'Android ohne Zeigerangabe');
  assert.equal(isPhone(mm(), { maxTouchPoints: 10, userAgent: 'Mozilla/5.0 (Windows NT 10.0)' }), false, 'Windows-Laptop mit Touchscreen bleibt Desktop');
  assert.equal(isPhone(mm(), { maxTouchPoints: 0, userAgent: 'Mozilla/5.0 (Windows NT 10.0)' }), false);
  assert.equal(isPhone(undefined, undefined), false);
});