// Misst Spielbalance ohne Grafik: node tools/balance.js [Matches pro Modus]
import { createMatch, stepMatch } from '../shared/match.js';
import { L, TICK } from '../shared/core.js';

const N = +process.argv[2] || 30;
const roster = (n, first = 0) => [...Array(n * 2)].map((_, i) => ({ peer: 'b' + i, name: 'B' + i, team: i < n ? first : 1 - first, bot: 1 }));

export function playMatches(size, count, first = 0, level = 1, mode = 'match') {
  const out = { wins: [0, 0], goals: 0, ot: 0, unfinished: 0, ev: {} };
  for (let k = 0; k < count; k++) {
    const m = createMatch({ roster: roster(size, first), seed: 1000 + k, level, mode });
    let n = 0;
    while (m.ph !== 'end' && n++ < 60 * 1500) { stepMatch(m); for (const e of m.events) out.ev[e[0]] = (out.ev[e[0]] || 0) + 1; m.events.length = 0; }
    if (m.ph !== 'end') out.unfinished++;
    out.goals += m.sc[0] + m.sc[1]; out.ot += m.ot; if (m.sc[0] !== m.sc[1]) out.wins[m.sc[0] > m.sc[1] ? 0 : 1]++;
  }
  return out;
}

/** Gezielter Schuss in die Ecke; Rückgabe: Trefferquote */
export function shotRate(distance, pw = 0.8, count = 300, fs = 0) {
  let goals = 0;
  for (let k = 0; k < count; k++) {
    const m = createMatch({ roster: [{ peer: 'a', name: 'A', team: 0 }, { peer: 'b', name: 'B', team: 1 }], seed: k });
    m.ph = 'play';
    const p = m.p[0], z = (m.rng() - 0.5) * 8;
    Object.assign(p, { x: L - distance - 0.7, z, ry: Math.PI / 2 }); m.p[1].x = -20; m.p[1].z = 15; m.b.x = L - distance; m.b.z = z;
    for (let i = 0; i < 40; i++) stepMatch(m, TICK);
    const side = m.rng() < 0.5 ? -1 : 1;
    Object.assign(p.i, { m: 1, tx: L, tz: side * (2.2 + m.rng() * 0.9), ty: 0.4 + m.rng() * 1.5, pw, fs, sh: 1 });
    for (let i = 0; i < 130 && !m.sc[0]; i++) stepMatch(m, TICK);
    goals += m.sc[0];
  }
  return goals / count;
}

if (process.argv[1] && process.argv[1].endsWith('balance.js')) {
  for (const size of [1, 2]) for (const first of [0, 1]) {
    const r = playMatches(size, N, first), e = r.ev, per = k => ((e[k] || 0) / N).toFixed(1);
    console.log(`${size}v${size} zuerst=${first ? 'ROT' : 'BLAU'}: Siege ${r.wins} | Tore ${(r.goals / N).toFixed(1)} Schüsse ${per('shot')} Pässe ${per('pass')} Tackles ${per('tackle')} Paraden ${per('save')} Gefangen ${per('catch')} Fouls ${per('foul')} Pfosten ${per('post')} | Verl. ${r.ot} offen ${r.unfinished}`);
  }
  const d = playMatches(1, N, 0, 1, 'duel');
  console.log(`Duell: Siege ${d.wins} Tore ${(d.goals / N).toFixed(1)} offen ${d.unfinished}`);
  for (const dist of [7, 11, 14, 18, 22, 26]) console.log(`Eckschuss ${dist} m: ${Math.round(shotRate(dist) * 100)} %`);
}
