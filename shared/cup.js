// Turnierbaum im K.-o.-System: Auslosung, Freilose, Sieger weitertragen. Reine Rechnung ohne Uhr, Netz und eigenen Zufall.
// Server (server/cups.js) und Browser (client/cup.js) benutzen dieselben Funktionen, entschieden wird nur auf dem Server.
// Ein Match im Baum: { a, b: Team auf jeder Seite, w: Sieger (0 = a, 1 = b, -1 = keiner), sc, why, st: 'wait' | 'call' | 'live' | 'done', due }

export const SIZES = [4, 8, 16], LEAST = 3;          // LEAST: So viele vollständige Teams braucht es für einen Start
export const OPEN = -1, NONE = -2;                   // Seite noch offen / Seite bleibt leer (Freilos oder niemand angetreten)
export const perTeam = mode => (mode === '2' ? 2 : 1);
export const roundName = (r, total) => ['Finale', 'Halbfinale', 'Viertelfinale', 'Achtelfinale'][total - 1 - r] || `Runde ${r + 1}`;
export const teamName = t => t.m.map(p => p.name).join(' & ');

/** Setzplätze der ersten Runde: Der Erste und der Zweite treffen sich frühestens im Finale. Freilose fallen dadurch an die ersten Plätze. */
export function seeds(size) { let l = [0]; while (l.length < size) { const n = l.length * 2; l = l.flatMap(s => [s, n - 1 - s]); } return l; }

/** Reihenfolge der Teams für den Baum. strength: Stärke je Team · how: 'rang' setzt nach Stärke, sonst reines Los · pick(n): Zufallszahl von 0 bis n - 1 */
export function draw(strength, how, pick) {
  const l = strength.map((_, i) => i); for (let i = l.length - 1; i > 0; i--) { const k = pick(i + 1); [l[i], l[k]] = [l[k], l[i]]; }
  return how === 'rang' ? l.sort((a, b) => strength[b] - strength[a]) : l;      // Gleichstand entscheidet das Los davor
}

/** Baum aus der ausgelosten Reihenfolge. Sind weniger Teams da als Plätze, gibt es Freilose. */
export function plant(order) {
  const size = SIZES.find(s => s >= order.length), places = seeds(size).map(s => order[s] ?? NONE), rounds = [];
  for (let n = size / 2, r = 0; n >= 1; n /= 2, r++) rounds.push(Array.from({ length: n }, (_, i) => ({ a: r ? OPEN : places[i * 2], b: r ? OPEN : places[i * 2 + 1], w: -1, sc: null, why: '', st: 'wait', due: 0 })));
  return rounds;
}
const winner = m => (m.st !== 'done' ? OPEN : m.w < 0 ? NONE : m.w ? m.b : m.a);
/** Sieger in die nächste Runde tragen und Freilose auflösen. Liefert die Matches, deren Gegner jetzt feststehen: [Runde, Nummer]. */
export function advance(rounds) {
  const called = [];
  rounds.forEach((list, r) => list.forEach((m, i) => {
    if (r) { m.a = winner(rounds[r - 1][i * 2]); m.b = winner(rounds[r - 1][i * 2 + 1]); }
    if (m.st !== 'wait' || m.a === OPEN || m.b === OPEN) return;
    if (m.a >= 0 && m.b >= 0) { m.st = 'call'; called.push([r, i]); } else { m.st = 'done'; m.w = m.a >= 0 ? 0 : m.b >= 0 ? 1 : -1; m.why = 'free'; }
  }));
  return called;
}
/** Ergebnis eintragen, genau einmal. w: 0, 1 oder -1 (niemand kommt weiter) */
export function decide(rounds, r, i, w, sc = null, why = '') {
  const m = rounds[r]?.[i]; if (!m || (m.st !== 'call' && m.st !== 'live')) return false;
  Object.assign(m, { st: 'done', w, sc, why, due: 0 }); return true;
}
/** Turniersieger: Nummer des Teams, NONE = niemand, OPEN = läuft noch */
export const champion = rounds => (rounds.length ? winner(rounds.at(-1)[0]) : OPEN);

/** Wo steht ein Team? r, i: sein jüngstes Match · out: ausgeschieden · won: Turniersieger */
export function spot(rounds, team) {
  for (let r = rounds.length - 1; r >= 0; r--) { const i = rounds[r].findIndex(m => m.a === team || m.b === team); if (i >= 0) { const m = rounds[r][i], win = winner(m) === team, end = m.st === 'done'; return { r, i, m, side: m.a === team ? 0 : 1, out: end && !win, won: end && win && r === rounds.length - 1 }; } }
  return null;
}
/** Wie weit ein Team gekommen ist, als Text. */
export function placeName(rounds, team) { const s = spot(rounds, team), left = rounds.length - 1 - (s?.r ?? 0); return !s ? '' : s.won ? 'Turniersieg' : left ? `Aus im ${roundName(s.r, rounds.length)}` : s.out ? 'Platz 2' : 'Finale'; }

// ---------- Belohnung ----------
export const PAID_PER_DAY = 3, NETS = 3;      // höchstens so viele Turniere am Tag bringen Zusatz-XP, und nur mit Spielern an mindestens so vielen Internetanschlüssen
/** Zusatz-XP für ein Turnier: [Text, XP]. r: { wins: gewonnene, wirklich gespielte Matches · final · won } */
export const cupParts = r => [['Turnier gespielt', 30], [r.wins === 1 ? '1 Runde überstanden' : `${r.wins} Runden überstanden`, r.wins * 20], ['Finale erreicht', r.final ? 40 : 0], ['Turniersieg', r.won ? 100 : 0]].filter(p => p[1]);
export const CUP_WHY = { net: `Zusatz-XP und Pokale gibt es nur mit Spielern an mindestens ${NETS} verschiedenen Internetanschlüssen`, day: `Zusatz-XP gibt es für höchstens ${PAID_PER_DAY} Turniere am Tag` };
