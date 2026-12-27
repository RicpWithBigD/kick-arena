// Simulation der Gegnersuche: node tools/matchsim.js [Sekunden je Fall, Standard 7200]
// Misst Wartezeit und Fairness für wenige und viele Spieler. Rein rechnerisch mit erfundenen Spielern, ersetzt keine echten Online-Matches.
import { plan, RULES } from '../server/matchmaker.js';
import { expected, ratingChange, START, FLOOR } from '../shared/progress.js';

const span = +process.argv[2] || 7200, rng = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const q = (l, f) => (l.length ? [...l].sort((a, b) => a - b)[Math.floor((l.length - 1) * f)] : 0), mean = l => l.reduce((a, b) => a + b, 0) / (l.length || 1);

/** n Spieler sind online: suchen, spielen 5 Minuten, machen Pause, suchen wieder. skill: wahre Stärke, p: Rangpunkte, die sich durch die vorhandene Wertung einpendeln. */
export function simulate({ n, mode, duos = 0, seed = 1, seconds = span, give = 240, rules = RULES }) {
  const r = rng(seed), gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.2832 * r()), P = Array.from({ length: n }, (_, i) => { const skill = 1050 + gauss() * 170, games = r() < 0.2 ? Math.floor(r() * 3) : Math.floor(3 + r() * 60); return { pid: String(i).padStart(12, '0') + 'x', skill, p: Math.max(FLOOR, games ? skill + gauss() * (20 + 160 / Math.sqrt(games)) : START), n: games, net: '', foes: { d: 0, c: {} }, ms: 20 + r() * 60, next: r() * 300 }; });
  const units = []; for (let i = 0; i < n;) { const two = mode === '2' && i + 1 < n && r() < duos; units.push({ l: two ? [P[i], P[i + 1]] : [P[i]], next: r() * 240 }); i += two ? 2 : 1; } for (const u of units) if (u.l.length === 2) u.l[1].p = Math.max(FLOOR, u.l[0].p + gauss() * 120);
  const wait = [], gap = [], fair = [], real = []; let queue = [], quit = 0, played = 0, cpu = 0;
  for (let s = 0; s < seconds; s++) {
    const now = s * 1000; for (const u of units) if (!u.t && s >= u.next) { u.t = { at: now, members: u.l, u }; queue.push(u.t); }
    queue = queue.filter(t => { if (now - t.at < give * 1000) return true; quit++; t.u.t = null; t.u.next = s + 200 + r() * 400; return false; });
    const c = performance.now(), found = plan(queue, mode, now, rules); cpu = Math.max(cpu, performance.now() - c);
    for (const m of found) {
      played++; for (const w of m.waits) wait.push(w); const [a, b] = m.teams, ra = a.map(p => p.p), rb = b.map(p => p.p); gap.push(Math.abs(mean(ra) - mean(rb))); fair.push(Math.abs(expected(mean(ra), mean(rb)) - 0.5) + 0.5); const e = expected(mean(a.map(p => p.skill)), mean(b.map(p => p.skill))), win = r() < e; real.push(Math.abs(e - 0.5) + 0.5);
      const d = [...a.map(p => ratingChange({ own: ra, foe: rb, n: p.n, win })), ...b.map(p => ratingChange({ own: rb, foe: ra, n: p.n, win: !win }))]; [...a, ...b].forEach((p, i) => { p.p = Math.max(FLOOR, p.p + d[i]); p.n++; });
      for (const t of m.tickets) { t.u.t = null; t.u.next = s + 330 + r() * 120; } const gone = new Set(m.tickets); queue = queue.filter(t => !gone.has(t));
    }
  }
  return { spieler: n, modus: mode, duos: Math.round(duos * 100) + ' %', matches: played, 'Warten Mitte s': +q(wait, 0.5).toFixed(0), '95 % s': +q(wait, 0.95).toFixed(0), 'Abstand Mitte': Math.round(q(gap, 0.5)), 'Abstand 95 %': Math.round(q(gap, 0.95)), 'Abstand max': Math.round(q(gap, 1)), 'Favorit gewinnt %': Math.round(mean(real) * 100), 'laut Punkten %': Math.round(mean(fair) * 100), 'aufgegeben %': Math.round(quit / (quit + wait.length || 1) * 100), 'Rechnen max ms': +cpu.toFixed(1) };
}
if (process.argv[1]?.endsWith('matchsim.js')) {
  const none = { ...RULES, base: 9999, max: 9999, hard: 9999, unsure: [], team: 9999 };      // zum Vergleich: jeder gegen jeden
  console.log('Regeln:', JSON.stringify(RULES)); console.table([[6, '1'], [12, '1'], [30, '1'], [100, '1'], [500, '1'], [8, '2'], [16, '2', 0.3], [40, '2', 0.3], [120, '2', 0.3], [500, '2', 0.3]].map(([n, mode, duos]) => simulate({ n, mode, duos, seconds: n > 200 ? Math.min(span, 1800) : span })));
  console.log('Zum Vergleich ohne Grenzen:'); console.table([[12, '1'], [30, '1'], [16, '2', 0.3], [40, '2', 0.3]].map(([n, mode, duos]) => simulate({ n, mode, duos, rules: none })));
}
