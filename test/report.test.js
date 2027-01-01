// Spielbericht: Zählwerk, Noten, bester Spieler, gespeicherte Berichte und ihre Ansichten.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, stepMatch, snapshot } from '../shared/match.js';
import { L } from '../shared/core.js';
import { follow, watch } from '../shared/tally.js';
import { awards, best, grade, gradeDuel, gradeKeeper } from '../shared/rating.js';
import { analyse, cleanReport, makeReport, verdict, VERSION } from '../shared/report.js';
import { HISTORY, TALLY, addResult, cleanStats, createTally, emptyStats, readTally } from '../shared/stats.js';
import { applyResult, cleanProgress, emptyProgress } from '../shared/progress.js';
import { dressRoster } from '../shared/roster.js';
import { TABS, bodyView, clipView, dossier, formView, tabBar, tabsOf } from '../client/result.js';

const MODES = [['match', 1], ['match', 2], ['duel', 1], ['street', 1], ['street', 2]], people = (n, o = {}) => dressRoster(Array.from({ length: n * 2 }, (_, i) => ({ team: i < n ? 0 : 1, bot: 1, name: 'Bot ' + i, ...o })), 5);
/** Ganzes Match zwischen Bots, danach der Bericht. */
const played = new Map(), play = (mode, n, seed) => { const key = [mode, n, seed].join(); if (!played.has(key)) { const roster = people(n), m = createMatch({ roster, seed, level: seed % 3, mode, time: mode === 'street' ? 150 : 180 }); while (m.ph !== 'end') { stepMatch(m); if (m.ph !== 'end') m.events = []; } const s = snapshot(m); played.set(key, { m, rep: makeReport({ id: 'probe' + seed, t: 1.8e12, mode: mode === 'match' ? String(n) : mode, kind: 'quick', roster, kits: [0, 2], sc: m.sc, ot: m.ot, end: s.s, res: s.d?.res, me: 0 }) }); } return played.get(key); };
const st = o => ({ ...createTally(), mt: 300, ...o }), pl = (j, team, v, s = {}) => ({ j, team, v, st: st(s) });

test('Zählwerk: In jedem Modus passen alle Zahlen zusammen, nichts zählt doppelt', () => {
  for (const [mode, n] of MODES) for (const seed of [1, 2, 3]) {
    const { m } = play(mode, n, seed), what = `${mode} ${n} ${seed}`, sum = (k, t) => m.tally.reduce((s, q, j) => s + (t === undefined || m.p[j].team === t ? q[k] : 0), 0);
    for (const t of [0, 1]) assert.equal(sum('g', t) + sum('og', 1 - t), m.sc[t], what + ': Tore'); if (mode !== 'duel') assert.equal(m.goals.length, m.sc[0] + m.sc[1], what + ': Torfolge');
    m.tally.forEach((q, j) => { assert.ok(q.g <= q.so && q.so + q.of + q.bl <= q.sh, `${what}: Schüsse ${JSON.stringify(q)}`); assert.ok(q.a <= q.ps, what + ': Vorlage ohne angekommenen Pass ' + j); for (const k of TALLY) assert.ok(Number.isFinite(q[k]) && q[k] >= 0, what + k); });
    for (const t of [0, 1]) assert.equal(m.stats.shots[t], sum('sh', t), what); assert.ok(sum('a') <= sum('g')); assert.ok(sum('ic') <= sum('pf') && sum('df') <= sum('dw'), what); if (n === 1) assert.equal(sum('a') + sum('ps') + sum('pf') + sum('ic'), 0, what + ': ohne Mitspieler gibt es keine Pässe');
    if (mode !== 'duel') { const t = m.stats.poss.reduce((a, b) => a + b, 0), most = Math.max(...m.tally.map(q => q.mt)); assert.ok(Math.abs(t - most) < 1.5, `${what}: Ballbesitz ${t.toFixed(1)} von ${most.toFixed(1)} s`); assert.ok(m.stats.poss[2] > 0, 'freie Bälle gehören niemandem'); } else assert.equal(m.stats.saves[0] + m.stats.saves[1], sum('sv'));
  }
});

/** Feld ohne Gegner im Weg, um einzelne Spielzüge von Hand durchzugehen. */
const bare = () => { const m = createMatch({ roster: people(2), seed: 1 }); while (m.ph !== 'play') stepMatch(m); m.events = []; m.goals.length = 0; m.tally.forEach(t => Object.assign(t, createTally())); return m; }, own = (m, j, sec = 1) => { m.b.own = j; m.touch = j; follow(m); for (let t = 0; t < sec; t += 1 / 60) { m.time += 1 / 60; watch(m, 1 / 60); } }, free = m => { m.b.own = -1; }, aim = (m, z = 0) => Object.assign(m.b, { x: L - 8, y: 0.3, z: 0, vx: 24, vy: 0, vz: z });
test('Pass zählt erst beim Mitspieler, beim Gegner ist er ein Fehlpass, im Aus gar nichts', () => {
  const m = bare(), t = m.tally; own(m, 0); free(m); m.emit('pass', 0); assert.equal(t[0].ps + t[0].pf, 0, 'noch unterwegs'); own(m, 1); assert.deepEqual([t[0].ps, t[0].pf], [1, 0]); free(m); m.emit('pass', 1); own(m, 2); assert.deepEqual([t[1].ps, t[1].pf, t[2].ic], [0, 1, 1]);
  free(m); m.emit('pass', 2); m.time += 7; watch(m, 1 / 60); own(m, 3); assert.deepEqual([t[2].ps, t[2].pf], [1, 0], 'kommt der Ball nach langem Kullern doch an, war es ein Pass'); assert.equal(t[0].lo + t[1].lo + t[2].lo, 0, 'ein Fehlpass ist kein zusätzlicher Ballverlust');
});
test('Vorlage nur nach einem Pass, der ankam; eine Berührung oder ein Gegner dazwischen zählt nicht', () => {
  const go = f => { const m = bare(); f(m); aim(m); m.emit('shot', 1, 8); m.emit('goal', 1, 0, 0, m.flow.who === 1 ? m.flow.prev : -1); return m; };
  let m = go(m => { own(m, 0); free(m); m.emit('pass', 0); own(m, 1); free(m); }); assert.deepEqual([m.tally[0].a, m.tally[1].g, m.goals.at(-1)[2]], [1, 1, 0]);
  m = go(m => { own(m, 0); free(m); own(m, 1); free(m); }); assert.equal(m.tally[0].a, 0, 'nur berührt'); m = go(m => { own(m, 0); free(m); m.emit('pass', 0); own(m, 2, 0.1); free(m); own(m, 1); free(m); }); assert.equal(m.tally[0].a, 0, 'Gegner dazwischen');
});
test('Jeder Schuss hat höchstens einen Ausgang: Tor, gehalten, daneben, geblockt', () => {
  const m = bare(), t = m.tally; own(m, 0); free(m); aim(m); m.emit('shot', 0, 8); m.emit('save', -1, 1); assert.deepEqual([t[0].sh, t[0].so, m.stats.saves[1]], [1, 1, 1]); m.emit('save', -1, 1); m.emit('catch', -1, 1); assert.deepEqual([t[0].so, m.stats.saves[1]], [1, 1], 'zweite Berührung des Torwarts');
  m.emit('goal', 0, 0, 0, -1); assert.deepEqual([t[0].g, t[0].sh, t[0].so, m.stats.saves[1]], [1, 1, 1, 0], 'der Ball trudelt doch hinein: Tor statt Parade'); own(m, 0); free(m); aim(m, 30); m.emit('shot', 0, 8); m.emit('save', -1, 1); assert.deepEqual([t[0].of, m.stats.saves[1]], [1, 0], 'neben das Tor ist keine Parade');
  own(m, 0); free(m); aim(m); m.emit('shot', 0, 8); m.emit('block', 2); own(m, 2, 0.2); assert.equal(t[0].so + t[0].of + t[0].bl, t[0].sh); free(m); m.emit('goal', 0, 1, 0, -1); assert.deepEqual([t[0].og, t[0].g], [1, 1], 'Eigentor ist kein Tor des Spielers');
});

test('Note: zwischen 1 und 10, gleiche Zahlen ergeben gleiche Note, Beiträge ergeben zusammen genau die Note', () => {
  for (const [mode, n] of MODES) for (const seed of [1, 2, 3]) { const { rep } = play(mode, n, seed), a = analyse(rep); assert.deepEqual(analyse(structuredClone(rep)), a); for (const p of [...a.players, ...a.keepers]) { assert.ok(p.v >= 1 && p.v <= 10); const s = 6 + p.parts.reduce((q, x) => q + x[1], 0); assert.ok(Math.abs(Math.min(10, Math.max(1, s)) - p.v) < 0.051, `${s} statt ${p.v}`); } }
  for (const extreme of [st({ g: 99, a: 99, so: 99, sh: 99, ps: 999, dr: 999, tk: 999 }), st({ og: 50, fl: 99, y: 9, r: 3, lo: 999, df: 999, pf: 999, sh: 99 })]) assert.ok(grade(extreme).v >= 1 && grade(extreme).v <= 10);
});
test('Note: Tore allein entscheiden nicht, Wiederholen lohnt nicht, wenige Aktionen bleiben unauffällig', () => {
  const only = grade(st({ g: 2, sh: 9, so: 2, of: 7, ps: 1, pf: 7, lo: 9 })).v, round = grade(st({ g: 1, a: 2, sh: 3, so: 3, ps: 14, pf: 2, dr: 4, tk: 5, ic: 3, lo: 1 })).v; assert.ok(round > only + 1, `${round} gegen ${only}`);
  for (const k of ['tk', 'dr', 'ps']) { const a = grade(st({ [k]: 20 })).v, b = grade(st({ [k]: 400 })).v; assert.ok(b - a <= 0.3, `${k}: ${a} -> ${b}`); } assert.ok(grade(st({ tk: 400, dr: 400, ps: 400 })).v < grade(st({ g: 3, a: 1, so: 4, sh: 4, tk: 5, dr: 3, ps: 10 })).v);
  assert.equal(grade(st({})).v, 6); assert.ok(Math.abs(grade(st({ ps: 1 })).v - 6) < 0.2); assert.ok(grade(st({ mt: 5, g: 1, sh: 1, so: 1 })).v < 6.5, 'kurz auf dem Platz');
});
test('Torwart kann ohne ein einziges Tor herausragen', () => {
  assert.ok(gradeKeeper(7, 1).v >= 8.5); assert.ok(gradeKeeper(0, 5).v < 5.5); assert.equal(gradeKeeper(0, 0).v, 6); const a = st({ sv: 5, sh: 5 }), b = st({ g: 0, sh: 5 }); assert.ok(gradeDuel(a, b).v >= 7.5, String(gradeDuel(a, b).v)); assert.ok(gradeDuel(a, b).v > gradeDuel(b, a).v);
});
test('Bester Spieler: nachvollziehbarer Gleichstand, unabhängig von der Reihenfolge, Unentschieden erlaubt', () => {
  assert.equal(best([pl(0, 0, 8), pl(1, 1, 8)], 1).j, 1, 'Sieg'); assert.equal(best([pl(0, 0, 8, { g: 1 }), pl(1, 1, 8, { g: 1, a: 1 })], -1).j, 1, 'mehr Torbeteiligungen'); assert.equal(best([pl(0, 0, 8, { lo: 4 }), pl(1, 1, 8, { lo: 1 })], -1).j, 1, 'weniger Ballverluste'); assert.equal(best([pl(1, 1, 8), pl(0, 0, 8)], -1).j, 0); assert.equal(best([pl(0, 0, 9), pl(1, 1, 8)], 1).j, 0, 'auch ein Verlierer kann der Beste sein'); assert.equal(best([], 0), null);
  const l = [pl(0, 0, 7, { g: 1 }), pl(1, 0, 7.4, { a: 2 }), pl(2, 1, 7.4, { g: 2 }), pl(3, 1, 6)]; for (const o of [[3, 1, 0, 2], [2, 0, 1, 3]]) assert.equal(best(o.map(i => l[i]), 0).j, best(l, 0).j);
  assert.deepEqual(awards([pl(0, 0, 6), pl(1, 1, 6)], [{ team: 0, v: 6, saves: 0, against: 0 }], false), [], 'ohne Leistung keine Auszeichnung'); assert.deepEqual(awards(l, [], false).map(a => [a.id, a.j]), [['goals', 2], ['maker', 1]]);
});

test('Gespeicherter Bericht: kommt unverändert zurück, Unbrauchbares und fremde Fassungen fallen weg', () => {
  for (const [mode, n] of MODES) { const { rep } = play(mode, n, 1), back = cleanReport(JSON.parse(JSON.stringify(rep))); assert.deepEqual(back, JSON.parse(JSON.stringify(rep))); assert.deepEqual(analyse(back), analyse(rep)); assert.ok(JSON.stringify(rep).length < 1300, `${JSON.stringify(rep).length} Zeichen`); }
  const { rep } = play('match', 2, 1); for (const bad of [null, 1, 'x', [], {}, { ...rep, v: VERSION + 1 }, { ...rep, mode: 'x' }, { ...rep, pl: [] }, { ...rep, sc: 3 }]) assert.equal(cleanReport(bad), null);
  const odd = cleanReport({ ...rep, me: 99, w: 7, pl: rep.pl.map(p => ({ ...p, n: '<img src=x>' + 'y'.repeat(50), st: [1e99, -4, 'a', null, NaN] })), gl: [[0, 9, -7, 'x', 2, 99], 5, null], sv: 'x', po: null }); assert.ok(odd.pl.every(p => !/[<>]/.test(p.n) && p.n.length <= 12 && p.st.every(v => Number.isInteger(v) && v >= 0))); assert.ok(odd.me < 4 && odd.gl.length === 1); assert.doesNotThrow(() => analyse(odd));
  const old = cleanReport({ ...rep, pl: rep.pl.map(p => ({ ...p, st: p.st.slice(0, 10) })) }); assert.ok(old.pl.every(p => p.st.length === TALLY.length), 'ältere Berichte ohne neue Zähler bleiben lesbar');
});
test('Historie: höchstens zwanzig Berichte, alte Profile bleiben vollständig erhalten', () => {
  const s = emptyStats(), { rep } = play('match', 2, 2), [rt, mvp] = verdict(rep, 0); for (let i = 0; i < HISTORY + 15; i++) addResult(s, { t: i, id: 'm' + i, mode: '2', bots: 0, sc: [1, 0], w: 1, left: 0, st: createTally(), vs: ['Ben'], rep: { ...rep, id: 'm' + i }, rt, mvp }); assert.equal(s.reps.length, HISTORY); assert.equal(s.hist.length, HISTORY); assert.deepEqual(s.reps.map(r => r.id), s.hist.map(h => h.id)); assert.equal(s.hist[0].rt, rt);
  const old = emptyProgress(); applyResult(old, { t: 1.8e12, id: 'alt', mode: '1', bots: 0, sc: [3, 0], w: 1, left: 0, sec: 300, st: { ...createTally(), g: 3 }, vs: ['Ben'], foes: [], rk: { d: 32, foe: 1000 } }); const raw = JSON.parse(JSON.stringify(old)); delete raw.reps; for (const h of raw.hist) { delete h.rt; delete h.mvp; delete h.id; } const now = cleanProgress(raw); assert.deepEqual([now.xp, now.m['1'].g, now.hist.length, now.r['1'].p, now.reps], [old.xp, 3, 1, old.r['1'].p, []]);
  const back = cleanStats(JSON.parse(JSON.stringify(s)), cleanReport); assert.equal(back.reps.length, HISTORY); assert.deepEqual(back.reps[0], JSON.parse(JSON.stringify(s.reps[0])));
});
test('Bericht und Note verändern keine Belohnung: gleiche XP, Münzen und Rangpunkte mit und ohne', () => {
  const r = { t: 1.8e12, id: 'a', mode: '1', bots: 0, sc: [3, 0], w: 1, left: 0, sec: 300, st: { ...createTally(), g: 3 }, vs: ['Ben'], foes: ['x'], rk: { d: 32, foe: 1000 } }, { rep } = play('match', 1, 1), a = emptyProgress(), b = emptyProgress(), x = applyResult(a, r), y = applyResult(b, { ...r, rep, rt: 99, mvp: 1 }); assert.deepEqual([b.xp, b.r, b.c, y.xp], [a.xp, a.r, a.c, x.xp]); const before = JSON.stringify(b); assert.equal(applyResult(b, { ...r, rep, rt: 99, mvp: 1 }), applyResult(a, r)); assert.equal(JSON.stringify(b), before, 'zweite Buchung ändert nichts');
});

const all = (r, gain = null) => TABS.map(([id]) => bodyView({ ...r, tab: id }, gain, '')).join('') + tabBar(r);
test('Ansichten: alle sieben Seiten in jedem Modus, ohne Lücken und ohne erfundene Werte', () => {
  for (const [mode, n] of MODES) for (const seed of [1, 2, 3]) { const { m, rep } = play(mode, n, seed), r = { ...dossier(rep), tab: 'sum', pick: 1, clips: m.film.done, folk: [] }, h = all(r); assert.doesNotMatch(h, /NaN|undefined|null|Infinity/, mode); assert.equal((bodyView({ ...r, tab: 'who' }).match(/resWho:/g) || []).length, n * 2); assert.equal((clipView(r).match(/data-a="film:/g) || []).length, m.film.done.length ? m.film.done.length + 1 : 0); assert.match(bodyView({ ...r, tab: 'mvp' }), /Bester Spieler/); }
  const t = (mode, n) => bodyView({ ...dossier(play(mode, n, 1).rep), tab: 'team' }); assert.match(t('match', 2), /Ballbesitz[\s\S]*Passgenauigkeit[\s\S]*Dribblings gelungen[\s\S]*Ballverluste[\s\S]*Paraden/); assert.doesNotMatch(t('match', 1), /Pass|Abgefangen/); assert.doesNotMatch(t('street', 2), /Paraden|Foul|Karte/); assert.match(t('duel', 1), /Treffer[\s\S]*Paraden/); assert.doesNotMatch(t('duel', 1), /Ballbesitz|Pass/);
});
test('Ansichten: Sieg, Niederlage, Unentschieden, Aufgabe und gespeicherter Bericht', () => {
  const { rep } = play('match', 2, 1), v = o => dossier({ ...rep, ...o }); assert.deepEqual([v({ w: 0 }).title, v({ w: 1 }).title, v({ w: -1 }).title, v({ w: 1, me: -1 }).won], ['Sieg', 'Niederlage', 'Unentschieden', null]); assert.match(v({ w: 0, ff: 1 }).note, /aufgegeben/); assert.match(v({ ot: 1, ff: 0 }).note, /Golden Goal/); assert.doesNotThrow(() => all({ ...v({ w: -1 }), tab: 'sum', clips: [] }));
  const past = { ...v({}), past: 1, tab: 'sum' }; assert.deepEqual(tabsOf(past).map(t => t[0]), ['sum', 'team', 'who', 'note', 'mvp']); assert.match(clipView({ ...v({}), clips: [] }), /kein Tor/); const g = { xp: 120, lv: [3, 4], c: { n: 30, b: 90 }, rk: { d: -14, from: 1040, to: 1026 } }, h = bodyView({ ...v({}), tab: 'sum' }, g); assert.match(h, /\+120 XP/); assert.match(h, /−14/); assert.match(h, /1\.040 → 1\.026/); assert.match(h, /Stufe 4 erreicht/);
});
test('Ansichten: fremde Namen bleiben harmlos', () => {
  const x = '<img src=x onerror=1>"\'', { rep, m } = play('match', 2, 1), r = { ...dossier({ ...rep, pl: rep.pl.map(p => ({ ...p, n: x })) }, { names: [x, x], tint: () => x }), pick: 0, clips: m.film.done }, h = all(r); assert.doesNotMatch(h, /<img src=x/); assert.doesNotMatch(h, /onerror=1>"/);
});
test('Entwicklung: erst ab zwei benoteten Spielen, älteste links, Werte stehen auch als Text da', () => {
  const g = (rt, w, mvp = 0) => ({ rt, w, mvp, sc: [1, 0] }); assert.equal(formView([]), ''); assert.equal(formView([g(70, 1)]), ''); assert.equal(formView([{ rt: 0, w: 1, sc: [1, 0] }, g(70, 1)]), ''); const h = formView([g(82, 1, 1), g(60, 0), g(71, 1)]); assert.match(h, /7,1, 6,0, 8,2/); assert.match(h, /<b>2<\/b> von 3 gewonnen/); assert.match(h, /<b>1<\/b>-mal MVP/); assert.equal((h.match(/<u style/g) || []).length, 3); assert.doesNotMatch(h, /NaN|undefined/);
  assert.deepEqual(readTally(TALLY.map((_, i) => i)).g, TALLY.indexOf('g'));
});
