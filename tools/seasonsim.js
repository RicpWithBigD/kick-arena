// Spielt ganze Saisons mit gestellter Uhr durch: verschiedene Spielertypen, Wechsel von Tag, Woche und Saison, Abholen, doppelte Buchungen, Neuladen.
// Zeigt, wie weit man mit welchem Aufwand kommt, und prüft dabei die Regeln.   node tools/seasonsim.js [Spieler je Typ] [Startzahl]
import assert from 'node:assert/strict';
import { applyCup, applyResult, cleanProgress, emptyProgress, xpWeight } from '../shared/progress.js';
import { DAILY, START, pay } from '../shared/shop.js';
import { EPOCH, LENGTH, REPEAT, STEPS, STEP_XP, WEEKS, advance, keyOf, passOf, roll, stepOf, take, tasksOf } from '../shared/season.js';

const N = +process.argv[2] || 200; let seed = +process.argv[3] || 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, int = n => Math.floor(rnd() * n), DAY = 864e5;
/** days: Spieltage je Woche · per: Matches je Spieltag · win: Siegquote · cup: Turniere je Woche · foes: so viele verschiedene Gegner gibt es · duo, duel, bots: Anteile */
const TYPES = {
  'Gelegentlich (2 Tage, je 3 Matches)': { days: 2, per: 3, win: 0.45, cup: 0.1, foes: 99, duo: 0.25, duel: 0.1, bots: 0.2 }, 'Regelmäßig (3 Tage, je 4 Matches)': { days: 3, per: 4, win: 0.5, cup: 0.25, foes: 99, duo: 0.3, duel: 0.1, bots: 0.05 },
  'Fleißig (5 Tage, je 5 Matches)': { days: 5, per: 5, win: 0.5, cup: 0.5, foes: 99, duo: 0.3, duel: 0.1, bots: 0.05 }, 'Verliert meistens (3 Tage, je 4)': { days: 3, per: 4, win: 0.2, cup: 0.25, foes: 99, duo: 0.3, duel: 0.1, bots: 0.05 },
  'Zwei Freunde schieben sich Siege zu (7 Tage, je 40)': { days: 7, per: 40, win: 1, cup: 0, foes: 1, duo: 0, duel: 0, bots: 0 },
};
function season(y, n) {
  let p = emptyProgress(), id = 0, matches = 0, done = { d: 0, w: 0, s: 0 }, extra = 0; const from = EPOCH + (n - 1) * LENGTH, at = [];
  for (let day = 0; day < WEEKS * 7; day++) {
    if (rnd() >= y.days / 7) continue; let t = from + day * DAY + (8 + int(12)) * 36e5;
    for (let k = 0; k < y.per; k++) {
      t += 3e5; const u = rnd(), mode = u < y.duo ? '2' : u < y.duo + y.duel ? 'duel' : '1', bots = rnd() < y.bots ? 1 : 0, w = rnd() < y.win ? 1 : 0, lo = int(3), hi = lo + 1 + int(3), g = w ? hi : lo, foes = bots ? [] : [`g${int(y.foes)}`], xk = bots ? 1 : xpWeight(p.foes.d === Math.floor(t / DAY) ? p.foes.c[foes[0]] || 0 : 0);
      const st = { g: mode === '2' ? int(g + 1) : g, a: mode === '2' ? int(2) : 0, og: 0, sh: 4 + int(8), ps: mode === '2' ? 4 + int(8) : 0, tk: int(5), sv: mode === 'duel' ? int(4) : 0, fl: 0, y: 0, r: 0 }, r = { t, id: 'm' + id++, mode, bots, sc: w ? [hi, lo] : [lo, hi], w, left: 0, ff: 0, sec: 300, ot: 0, xk, fresh: 0, rk: !bots && mode !== 'duel' && y.foes > 9 ? { d: w ? 12 : -12, foe: 1000 } : null, why: '', foes, fk: 0, st, vs: ['X'] };
      const was = p.xp, s0 = p.s.n === n ? p.s.xp : 0, l = applyResult(p, r), s = advance(p, r, l), b0 = p.coins.b; pay(p, r, l); assert.equal(p.coins.b - b0, l.c.n); assert.ok(p.coins.n <= DAILY && p.coins.b === p.coins.in - p.coins.out); matches++; assert.equal(p.xp - was, s.xp); assert.equal(p.s.xp - s0, s.xp, 'Stufe und Saison zählen dasselbe'); for (const [kind, , xp] of s.done) { done[kind]++; extra += xp; }
      assert.equal(applyResult(p, r), null); if (rnd() < 0.05) p = cleanProgress(JSON.parse(JSON.stringify(p))); if (rnd() < 0.1) { const own = Object.keys(p.own).length, a = take(p, 'all', t), b = take(p, 'all', t); assert.equal(b.length, 0); assert.equal(Object.keys(p.own).length, own + a.length); }
      for (const q of ['d', 'w']) assert.ok(new Set(p.s[q].done).size === p.s[q].done.length && p.s[q].done.length <= 4); const st1 = stepOf(p.s.xp); while (at.length < st1) at.push(day);
    }
    if (rnd() < y.cup / y.days) { const wins = int(4), r = { cup: 1, id: 'c' + id++, t, mode: '1', name: 'T', place: '', wins, final: wins > 1 ? 1 : 0, won: wins > 2 ? 1 : 0, fair: 1 }; const l = applyCup(p, r); advance(p, r, l); pay(p, r, l); for (const [kind, , xp] of l.s.done) { done[kind]++; extra += xp; } }
  }
  const xp = p.s.xp, lv = p.xp, hist = JSON.stringify([p.r, p.m, p.cup, p.ach]); roll(p, from + LENGTH); assert.equal(p.xp, lv); assert.equal(JSON.stringify([p.r, p.m, p.cup, p.ach]), hist, 'Saisonwechsel lässt alles Dauerhafte in Ruhe'); assert.equal(p.s.xp, 0); for (let i = 1; i <= STEPS; i++) assert.equal(!!p.own[keyOf(passOf(n)[i - 1])], i <= stepOf(xp), 'Erreichtes geht nie verloren, Unerreichtes gibt es nicht');
  return { coins: p.coins.in - START, xp, matches, step: stepOf(xp), done, extra, full: at[STEPS - 1] };
}
console.log(`${STEPS} Stufen zu ${STEP_XP} XP = ${STEPS * STEP_XP} XP in ${WEEKS} Wochen, höchstens ${REPEAT} Matches am Tag gegen denselben Gegner zählen für Aufgaben\n`);
for (const [name, y] of Object.entries(TYPES)) {
  const l = Array.from({ length: N }, (_, i) => season(y, 1 + (i % 4))), avg = f => l.reduce((s, q) => s + f(q), 0) / N, steps = l.map(q => q.step).sort((a, b) => a - b), full = l.filter(q => q.full !== undefined);
  console.log(`${name}\n   Matches ${avg(q => q.matches).toFixed(0)} · Saison-XP ${avg(q => q.xp).toFixed(0)} (davon Aufgaben ${avg(q => q.extra).toFixed(0)}) · Stufe im Mittel ${avg(q => q.step).toFixed(1)}, Bereich ${steps[Math.floor(N * 0.1)]} bis ${steps[Math.floor(N * 0.9)]} · Pass voll: ${Math.round(full.length / N * 100)} %${full.length ? `, im Mittel nach ${(full.reduce((s, q) => s + q.full, 0) / full.length / 7).toFixed(1)} Wochen` : ''}\n   Münzen ${avg(q => q.coins).toFixed(0)} je Saison, ${(avg(q => q.coins) / avg(q => q.matches)).toFixed(1)} je Match, ${(avg(q => q.coins) / WEEKS).toFixed(0)} je Woche\n   Aufgaben: Tag ${avg(q => q.done.d).toFixed(0)}, Woche ${avg(q => q.done.w).toFixed(0)} von ${WEEKS * 4}, Saison ${avg(q => q.done.s).toFixed(1)} von ${tasksOf('s', 1).length}`);
}
