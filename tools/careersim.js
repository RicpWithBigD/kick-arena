// Karriere durchrechnen: node tools/careersim.js [Karrieren je Spielertyp] [Startzahl]
// Teil 1 spielt viele Karrieren mit verschieden starken Spielern über 30 Saisons: Platz, Liga, Belohnung. Nach jedem Spieltag wird der Stand gespeichert und neu gelesen, wie nach einem Neustart.
// Teil 2 lässt echte Ligaspiele (3 Minuten, nur Bots) laufen und vergleicht die Tore mit den gerechneten Ergebnissen der anderen Vereine.
import { pathToFileURL } from 'node:url';
import { createRng } from '../shared/core.js';
import { createMatch, stepMatch } from '../shared/match.js';
import { BOTTOM, DAYS, begin, cleanCareer, emptyCareer, fixture, levelFor, playDay, running, table } from '../shared/career.js';

const SEASONS = 30, TYPES = { schwach: 0.55, mittel: 0.72, stark: 0.88 }, DROP = 0.1;      // Siegchance in der untersten Liga, je Liga höher sinkt sie um DROP
export function careers(n = 40, seed = 1) {
  const r = createRng(seed), out = []; let bad = 0;
  for (const [name, base] of Object.entries(TYPES)) {
    const s = { name, div: Array(BOTTOM + 1).fill(0), xp: 0, coins: 0, ups: 0, downs: 0, first: 0, top: 0 };
    for (let k = 0; k < n; k++) {
      let c = emptyCareer()['1'], reached = 0;
      for (let q = 1; q <= SEASONS; q++) {
        if (!begin(c, Math.floor(r() * 2 ** 32)) || begin(c, 1)) bad++; const from = c.div; s.div[from]++;
        for (let d = 0; d < DAYS; d++) {
          const win = r() < base - (BOTTOM - from) * DROP, l = Math.floor(r() * 3), w = l + 1 + Math.floor(r() * 3), e = { n: c.n, day: d, sc: win ? [w, l] : [l, w], ot: w - l === 1 && r() < 0.4 }, o = playDay(c, e, q); if (!o || playDay(c, e, q)) bad++;
          const t = table(c.res); if (t.some(x => x.n !== d + 1 || x.w + x.l !== x.n) || t.reduce((a, x) => a + x.gd, 0) || t.reduce((a, x) => a + x.pts, 0) !== 12 * (d + 1)) bad++; if (o?.end) { s.xp += o.xp; s.coins += o.coins; if (o.end.move > 0) s.ups++; if (o.end.move < 0) s.downs++; if (o.end.place === 1) s.first++; if (c.div !== from - o.end.move) bad++; }
          const again = cleanCareer(JSON.parse(JSON.stringify({ 1: c })))['1']; if (JSON.stringify(again) !== JSON.stringify(c)) bad++; c = again;
        }
        if (running(c)) bad++; if (c.div === 1 && !reached) reached = q;
      }
      if (c.past.length !== SEASONS) bad++; s.top += reached ? 1 : 0;
    }
    out.push(s);
  }
  return { out, bad };
}
/** Echte Ligaspiele, nur Bots: Tore je Team und Anteil mit Golden Goal */
export function games(mode, div, n, seed) {
  let goals = 0, ot = 0; for (let k = 0; k < n; k++) { const N = +mode, roster = Array.from({ length: N * 2 }, (_, i) => ({ name: 'B' + i, team: i < N ? 0 : 1, bot: true, nr: i + 1 })), m = createMatch({ roster, time: 180, mode: 'match', level: levelFor(div, 2), seed: seed + k * 31 }); for (let i = 0; i < 60 * 900 && m.ph !== 'end'; i++) stepMatch(m); goals += m.sc[0] + m.sc[1]; if (m.ot) ot++; } return { avg: goals / n / 2, ot: ot / n };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const n = +process.argv[2] || 40, seed = +process.argv[3] || 1, { out, bad } = careers(n, seed);
  console.log(`${n} Karrieren je Spielertyp, ${SEASONS} Saisons`); for (const s of out) { const all = n * SEASONS; console.log(`${s.name.padEnd(8)} Saisons in Liga 5 bis 1: ${[5, 4, 3, 2, 1].map(d => Math.round(s.div[d] / all * 100) + ' %').join(', ')} · Aufstiege ${Math.round(s.ups / all * 100)} %, Abstiege ${Math.round(s.downs / all * 100)} %, Meister ${Math.round(s.first / all * 100)} % · je Saison ${Math.round(s.xp / all)} XP, ${Math.round(s.coins / all)} Münzen · Liga 1 erreicht ${Math.round(s.top / n * 100)} %`); }
  let g = 0, x = 0, c = 0; for (let k = 0; k < 60; k++) { const q = emptyCareer()['1']; begin(q, seed + k); for (let d = 0; d < DAYS; d++) { const at = fixture(d).at; playDay(q, { n: 1, day: d, sc: [1, 0], ot: 0 }, 1); q.res[d].forEach((v, i) => { if (i !== at) { g += v[0] + v[1]; x += v[2]; c++; } }); } } console.log(`Gerechnete Spiele: ${(g / c / 2).toFixed(2)} Tore je Team, Golden Goal ${Math.round(x / c * 100)} %`);
  for (const mode of ['1', '2']) for (const div of [5, 3, 1]) { const q = games(mode, div, 12, seed * 1000 + div); console.log(`Echte Botspiele ${mode} gegen ${mode}, Liga ${div}: ${q.avg.toFixed(2)} Tore je Team, Golden Goal ${Math.round(q.ot * 100)} %`); }
  console.log(bad ? `${bad} Fehler` : 'Alle Regeln eingehalten'); process.exit(bad ? 1 : 0);
}
