// Karriere: Ligen, Spielplan, Tabelle, Auf- und Abstieg, Saisonziele. Reine Rechnung ohne Uhr und ohne eigenen Zufall: Startwert und Zeit gibt der Server vor.
// Je Modus (1 gegen 1, 2 gegen 2) gibt es eine eigene Karriere. Der Spieler ist immer Team 0, dazu kommen sieben erfundene Vereine, die Bots spielen.
// Das eigene Ergebnis stellt server/rooms.js im Match fest, die anderen Begegnungen eines Spieltags rechnet simulate(). Der Browser zeigt nur an.
import { clamp, createRng } from './core.js';

export const LEAGUES = ['1', '2'], TEAMS = 8, DAYS = (TEAMS - 1) * 2, BOTTOM = 5, UP = 2, DOWN = 2, HISTORY = 40;
/** Name der Ligen, Liga 1 zuerst */
export const DIVS = ['', 'Arena-Liga', 'Kronenliga', 'Stadionliga', 'Stadtliga', 'Hofliga'];
/** Punkte: Sieg, Sieg in der Verlängerung, Niederlage in der Verlängerung, Niederlage. Unentschieden gibt es nicht, weil das Golden Goal entscheidet. */
export const POINTS = [3, 2, 1, 0];

/** Frei erfundene Vereine, je zehn pro Liga, Liga 5 zuerst: [Name, Entwurf in KITS]. Die Nummer steht in gespeicherten Karrieren: nur hinten erweitern, nie umsortieren. */
export const CLUBS = [
  ['Hinterhof 09', 4], ['Bolzplatz Süd', 2], ['Kiesgrube SC', 5], ['Garagenkicker', 1], ['Wilde Wiese', 7], ['Eckstein FC', 0], ['Laternenelf', 6], ['Schulhof United', 3], ['Pfütze 04', 8], ['Rostige Tore', 2],
  ['Hafenlöwen', 0], ['Ziegelwerk SV', 1], ['Nordbrücke', 6], ['Altmarkt FC', 3], ['Gleis Sieben', 5], ['Mühlental SC', 4], ['Uferpark', 7], ['Turmviertel', 8], ['Südtor 21', 2], ['Kanalratten', 5],
  ['Falkenhöhe', 1], ['Sturm Westkap', 6], ['Eisenhain SV', 5], ['Rotfels FC', 2], ['Silbersee', 0], ['Donnerberg', 3], ['Wolfsgrund', 8], ['Blitz Marina', 4], ['Kupferstadt', 7], ['Ostwind 12', 6],
  ['Kronwald', 3], ['Königsfurt SC', 1], ['Adlerstein', 5], ['Goldhafen', 7], ['Sternburg FC', 0], ['Drachenfels', 2], ['Marmorhall', 6], ['Löwentor', 8], ['Phönix Tal', 1], ['Safirküste', 4],
  ['Olymp Nova', 6], ['Titan City', 5], ['Aurora FC', 3], ['Imperia 1900', 1], ['Galaxis SC', 8], ['Vulkan Prime', 2], ['Atlas Royal', 0], ['Komet Elite', 4], ['Obsidian FC', 5], ['Zenit Krone', 7],
];
const POOL = 10, pool = div => (BOTTOM - div) * POOL;

/** Saisonziele: erreicht, sobald of(Lage) mindestens need ist. xp/coins gelten in der untersten Liga und steigen je Liga um ein Viertel. */
const goal = (id, name, need, of, xp, coins) => ({ id, name, need, of, xp, coins }), up = n => s => (s.place <= n ? 1 : 0);
export const GOALS = [
  goal('stay', 'Platz 6 oder besser', 1, up(6), 40, 5), goal('top', 'Obere Tabellenhälfte', 1, up(4), 60, 10), goal('up', 'Platz 2 oder besser', 1, up(2), 120, 25), goal('first', 'Meisterschaft', 1, up(1), 150, 40),
  goal('goals', '30 Tore in einer Saison', 30, s => s.gf, 60, 10), goal('run', '4 Siege in Folge', 4, s => s.run, 60, 10),
];
/** Belohnung für ein Ziel. again: in dieser Liga schon einmal geschafft, dann gibt es ein Viertel. */
export function prize(g, div, again) { const k = (1 + (BOTTOM - div) * 0.25) * (again ? 0.25 : 1); return { xp: Math.round(g.xp * k), coins: Math.round(g.coins * k) }; }

// ---------- Stand im Profil ----------
/** n: Nummer der Saison (0 = noch keine) · div: Liga · seed: Startwert, bleibt auf dem Server · foes: sieben Vereine · res: gespielte Spieltage, je Spieltag vier [Heimtore, Gasttore, Verlängerung] in der Reihenfolge von pairs() · end: Abschluss der Saison oder null · paid: je Liga schon einmal geschaffte Ziele · past: frühere Saisons, neueste zuerst · best: höchste Liga · cups: Meistertitel in Liga 1 */
const blank = () => ({ n: 0, div: BOTTOM, seed: 0, foes: [], res: [], end: null, paid: {}, past: [], best: BOTTOM, cups: 0 });
export const emptyCareer = () => Object.fromEntries(LEAGUES.map(m => [m, blank()]));
const int = (v, lo, hi) => (Number.isFinite(v) ? clamp(Math.round(v), lo, hi) : lo), IDS = GOALS.map(g => g.id), goalsOf = v => (Array.isArray(v) ? IDS.filter(k => v.includes(k)) : []);
export function cleanCareer(raw) {
  const o = emptyCareer();
  for (const m of LEAGUES) {
    const v = raw?.[m], c = o[m]; if (!v || typeof v !== 'object') continue; c.div = Number.isFinite(v.div) ? int(v.div, 1, BOTTOM) : BOTTOM; c.best = Math.min(c.div, Number.isFinite(v.best) ? int(v.best, 1, BOTTOM) : BOTTOM); c.cups = int(v.cups, 0, 1e5);
    for (let d = 1; d <= BOTTOM; d++) { const l = goalsOf(v.paid?.[d]); if (l.length) c.paid[d] = l; }
    if (Array.isArray(v.past)) c.past = v.past.filter(q => q && Number.isInteger(q.n) && q.n > 0).slice(0, HISTORY).map(q => ({ n: int(q.n, 1, 1e5), div: int(q.div, 1, BOTTOM), place: int(q.place, 1, TEAMS), move: int(q.move, -1, 1), pts: int(q.pts, 0, 99), w: int(q.w, 0, DAYS), l: int(q.l, 0, DAYS), gf: int(q.gf, 0, 9999), ga: int(q.ga, 0, 9999), got: goalsOf(q.got), t: int(q.t, 0, 1e14) }));
    const foes = Array.isArray(v.foes) ? v.foes : [], fine = foes.length === TEAMS - 1 && new Set(foes).size === foes.length && foes.every(i => Number.isInteger(i) && CLUBS[i]), res = Array.isArray(v.res) ? v.res : [];
    const top = Math.max(0, ...c.past.map(q => q.n)); c.n = Math.max(top, int(v.n, 0, 1e5)); if (!c.n || !fine) { c.n = top; continue; }      // beschädigte Saison: Archiv und Liga bleiben, die Saison beginnt neu
    c.seed = int(v.seed, 0, 2 ** 32 - 1); c.foes = [...foes]; for (const day of res.slice(0, DAYS)) { if (!Array.isArray(day) || day.length !== TEAMS / 2 || !day.every(g => Array.isArray(g) && Number.isInteger(g[0]) && Number.isInteger(g[1]) && g[0] >= 0 && g[1] >= 0 && g[0] !== g[1])) break; c.res.push(day.map(g => [Math.min(99, g[0]), Math.min(99, g[1]), g[2] ? 1 : 0])); }
    if (v.end && c.res.length === DAYS) c.end = { place: int(v.end.place, 1, TEAMS), move: int(v.end.move, -1, 1), from: int(v.end.from, 1, BOTTOM), xp: int(v.end.xp, 0, 1e5), coins: int(v.end.coins, 0, 1e5), got: goalsOf(v.end.got) }; else if (c.res.length === DAYS) c.res.pop();      // nie eine volle Saison ohne Abschluss
  }
  return o;
}
/** Was der Browser bekommt: alles außer dem Startwert, damit niemand künftige Ergebnisse ausrechnen kann. Dafür die Stärke der Vereine in Sternen. */
export const careerView = car => Object.fromEntries(LEAGUES.map(m => { const { seed, ...c } = car[m]; return [m, { ...c, stars: c.foes.length ? powers(car[m]).map(starsOf) : [] }]; }));

// ---------- Spielplan ----------
/** Begegnungen eines Spieltags (0 bis 13): vier Paare [Heim, Gast]. Hin- und Rückrunde, jeder gegen jeden, abwechselnd daheim und auswärts. */
export function pairs(day) {
  const N = TEAMS - 1, r = day % N, back = day >= N, l = [[0, r + 1]]; for (let k = 1; k < TEAMS / 2; k++) l.push([(r + k) % N + 1, (r - k + N) % N + 1]);
  return l.map(([a, b], k) => ((k ? k % 2 : r % 2) !== (back ? 1 : 0) ? [b, a] : [a, b]));
}
/** Eigene Begegnung: { foe: Team 1 bis 7, home, at: Platz in der Liste } */
export function fixture(day) { const l = pairs(day), at = l.findIndex(p => p.includes(0)), [h, a] = l[at]; return { foe: h || a, home: h === 0, at }; }
export const running = c => c.n > 0 && c.foes.length > 0 && !c.end;

// ---------- Stärke und Ergebnisse der anderen ----------
/** Stärke der sieben Vereine von 0 bis 1, je Saison ein wenig anders */
export function powers(c) { const r = createRng(c.seed ^ 0x9e3779b9); return c.foes.map(i => clamp((i * 7 % POOL) / (POOL - 1) * 0.7 + r() * 0.3, 0, 1)); }
export const starsOf = p => (p > 0.68 ? 3 : p > 0.34 ? 2 : 1);
/** Spielstärke der Bots (LEVELS in shared/bot.js) von leicht nach schwer. Sie hängt an der Liga; starke Vereine liegen eine Stufe darüber, schwache eine darunter. */
const LADDER = [0, 3, 1, 4, 2];
export const levelFor = (div, stars) => LADDER[clamp(BOTTOM - div + stars - 2, 0, LADDER.length - 1)];
function poisson(r, mean) { let k = 0, p = r(); const e = Math.exp(-mean); while (p > e && k < 9) { p *= r(); k++; } return k; }
/** Ergebnis zweier Bot-Vereine. Gleichstand entscheidet das Golden Goal wie im Match. */
function simulate(r, a, b) { const d = (a - b) * 0.9 + 0.06, h = poisson(r, 1.7 * Math.exp(d)), g = poisson(r, 1.7 * Math.exp(-d)); return h !== g ? [h, g, 0] : r() < 0.5 + d * 0.3 ? [h + 1, g, 1] : [h, g + 1, 1]; }

// ---------- Tabelle ----------
/** Tabelle nach den gespielten Spieltagen, Erster zuerst. Je Team: { i, n, w, l, ow, ol: davon in der Verlängerung, gf, ga, gd, pts, form: letzte Ergebnisse (1 Sieg), place } */
export function table(res) {
  const t = Array.from({ length: TEAMS }, (_, i) => ({ i, n: 0, w: 0, l: 0, ow: 0, ol: 0, gf: 0, ga: 0, gd: 0, pts: 0, form: [], place: 0 }));
  res.forEach((day, d) => pairs(d).forEach(([h, a], k) => {
    const [x, y, ot] = day[k]; for (const [q, f, g] of [[t[h], x, y], [t[a], y, x]]) { const win = f > g; q.n++; q.gf += f; q.ga += g; q.gd = q.gf - q.ga; if (win) q.w++; else q.l++; if (ot) q[win ? 'ow' : 'ol']++; q.pts += POINTS[win ? (ot ? 1 : 0) : ot ? 2 : 3]; q.form.push(win ? 1 : 0); }
  }));
  t.sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || b.w - a.w || a.i - b.i).forEach((q, k) => { q.place = k + 1; q.form = q.form.slice(-5); }); return t;
}
/** Eigene Lage für die Saisonziele: Platz, Tore und längste Siegesserie */
export function standing(res) {
  const me = table(res).find(q => !q.i); let run = 0, now = 0; res.forEach((day, d) => { const f = fixture(d), g = day[f.at]; now = (g[0] > g[1]) === f.home ? now + 1 : 0; run = Math.max(run, now); }); return { ...me, run };
}
/** 1 Aufstieg, -1 Abstieg, 0 bleibt. Aus Liga 1 geht es nicht höher, aus der untersten nicht tiefer. */
export const moveOf = (place, div) => (place <= UP && div > 1 ? 1 : place > TEAMS - DOWN && div < BOTTOM ? -1 : 0);

// ---------- Vereine in der Historie ----------
export const clubName = i => (Number.isInteger(i) && CLUBS[i]?.[0]) || '';
/** Historie für die Anzeige. Einträge von früher kennen ihren Verein nicht. Solange die Saison im Profil steht, lässt er sich aus dem Spielplan ablesen: Das jüngste Ligaspiel gehört zum letzten Spieltag und so weiter.
 *  Passt ein Ergebnis nicht, bleibt es ab dort beim Namen des Gegenspielers. Ändert keine gespeicherten Daten. */
export function named(hist, car) {
  const at = {}; return hist.map(h => {
    const c = h.car && car?.[h.mode]; if (!c) return h; const d = at[h.mode] = (at[h.mode] ?? c.res.length) - 1, day = d >= 0 && c.foes.length ? c.res[d] : null; if (!day) return h;
    const f = fixture(d), [x, y] = f.home ? day[f.at] : [day[f.at][1], day[f.at][0]], club = c.foes[f.foe - 1]; if ((h.club ?? club) !== club || (!h.left && (x !== h.sc[0] || y !== h.sc[1]))) { at[h.mode] = 0; return h; } return { ...h, club };
  });
}

// ---------- Ablauf ----------
/** Neue Saison beginnen. seed kommt vom Server. Liefert false, solange noch eine läuft. */
export function begin(c, seed) {
  if (running(c)) return false; const r = createRng(seed), l = Array.from({ length: POOL }, (_, i) => pool(c.div) + i); for (let i = l.length - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [l[i], l[k]] = [l[k], l[i]]; }
  Object.assign(c, { n: c.n + 1, seed, foes: l.slice(0, TEAMS - 1), res: [], end: null }); return true;
}
/** Eigenes Ergebnis eintragen und den Spieltag zu Ende rechnen. e: { n, day: wofür das Match angepfiffen wurde, sc: [eigene, fremde], ot, left }. Passt es nicht zum Stand (schon gebucht, neue Saison), geschieht nichts und es kommt null.
 *  Rechnet nur aus Stand und Ergebnis, deshalb ergibt ein Nachholen nach einem Absturz dasselbe. Nach dem letzten Spieltag endet die Saison sofort: Platz, Ziele, Archiv und neue Liga gehören zu derselben Buchung. */
export function playDay(c, e, t) {
  if (!running(c) || e.n !== c.n || e.day !== c.res.length) return null; const day = e.day, f = fixture(day), before = day ? table(c.res).find(q => !q.i).place : 0, r = createRng((c.seed ^ Math.imul(day + 1, 0x45d9f3b)) >>> 0), pw = [0, ...powers(c)];
  let [own, foe] = e.sc.map(v => int(v, 0, 99)), ot = e.ot ? 1 : 0; if (e.left) { if (foe - own < 3) [own, foe] = [0, 3]; ot = 0; } else if (own === foe) foe++;      // wer geht, verliert mindestens 0:3
  c.res = [...c.res, pairs(day).map(([h, a], k) => (k === f.at ? (f.home ? [own, foe, ot] : [foe, own, ot]) : simulate(r, pw[h], pw[a])))];
  const me = standing(c.res), out = { n: c.n, day, div: c.div, foe: c.foes[f.foe - 1], home: f.home ? 1 : 0, sc: [own, foe], w: own > foe ? 1 : 0, place: me.place, before, pts: me.pts, end: null, xp: 0, coins: 0 }; if (c.res.length < DAYS) return out;
  const div = c.div, move = moveOf(me.place, div), got = GOALS.filter(g => g.of(me) >= g.need), had = c.paid[div] || []; for (const g of got) { const q = prize(g, div, had.includes(g.id)); out.xp += q.xp; out.coins += q.coins; }
  if (got.length) c.paid = { ...c.paid, [div]: IDS.filter(k => had.includes(k) || got.some(g => g.id === k)) }; c.div = div - move; c.best = Math.min(c.best, c.div); if (div === 1 && me.place === 1) c.cups++;
  c.end = { place: me.place, move, from: div, xp: out.xp, coins: out.coins, got: got.map(g => g.id) }; c.past = [{ n: c.n, div, place: me.place, move, pts: me.pts, w: me.w, l: me.l, gf: me.gf, ga: me.ga, got: c.end.got, t }, ...c.past].slice(0, HISTORY); out.end = c.end; return out;
}
