// Leistungsdaten: was jeder im Match geleistet hat und wie daraus Statistik, Stufe und Verlauf werden.
// Auf dem Server für Online-Matches (server/profiles.js), im Browser für die getrennt geführten Solo-Matches.

/** Werte je Spieler, Reihenfolge = Netzwerkformat. Neues nur hinten anhängen.
 *  g Tore, a Vorlagen, og Eigentore, sh Schüsse, ps angekommene Pässe, tk Ballgewinne, sv Paraden (nur Duell), fl Fouls, y/r Karten */
export const TALLY = ['g', 'a', 'og', 'sh', 'ps', 'tk', 'sv', 'fl', 'y', 'r'];
export const createTally = () => Object.fromEntries(TALLY.map(k => [k, 0]));
export const packTally = t => TALLY.map(k => t[k]);
export const readTally = a => Object.fromEntries(TALLY.map((k, i) => [k, a?.[i] || 0]));

export const MODES = ['1', '2', 'duel'], GROUPS = [...MODES, 'bots'];
/** Was je Spielmodus aufsummiert wird: Spiele, Siege, Niederlagen und die Werte aus TALLY. */
export const SUMS = ['n', 'w', 'l', 'g', 'a', 'sh', 'ps', 'tk', 'sv'];
export const HISTORY = 20;
const blank = () => Object.fromEntries(SUMS.map(k => [k, 0]));
export const emptyStats = () => ({ xp: 0, m: Object.fromEntries(GROUPS.map(g => [g, blank()])), hist: [] });

/** Erfahrung eines Matches: nur aus echten Ergebnissen. Gegen Bots die Hälfte, wer aufgibt, bekommt nichts. */
export function xpFor(r) { if (r.left) return 0; const x = 50 + (r.w ? 50 : 0) + Math.min(r.st.g, 5) * 10 + Math.min(r.st.a, 5) * 5; return r.bots ? Math.round(x / 2) : x; }
/** Stufe aus der Erfahrung: { lv, at: Erfahrung in dieser Stufe, need: nötig bis zur nächsten } */
export function levelOf(xp) { let lv = 1, at = Math.max(0, Math.floor(xp) || 0), need = 200; while (at >= need && lv < 99) { at -= need; lv++; need += 100; } return { lv, at: Math.min(at, need), need }; }

/** Ergebnis eintragen. r: { t: Zeitpunkt, mode, bots: ohne menschliche Gegner, sc: [eigene, fremde], w: gewonnen, left: aufgegeben, st: TALLY-Werte, vs: Namen der Gegner }. Liefert die Erfahrung. */
export function addResult(s, r) {
  const g = s.m[r.bots ? 'bots' : r.mode], xp = xpFor(r); g.n++; if (r.w) g.w++; else g.l++; for (const k of SUMS.slice(3)) g[k] += r.st[k] || 0;
  s.xp += xp; s.hist.unshift({ t: r.t, mode: r.mode, bots: r.bots ? 1 : 0, sc: r.sc, w: r.w ? 1 : 0, left: r.left ? 1 : 0, g: r.st.g, a: r.st.a, xp, vs: r.vs.slice(0, 2) }); s.hist.length = Math.min(s.hist.length, HISTORY); return xp;
}
/** Summe über mehrere Gruppen. */
export const total = (s, groups = GROUPS) => groups.reduce((o, g) => { for (const k of SUMS) o[k] += s.m[g][k]; return o; }, blank());

const int = (v, max = 1e9) => (Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0), text = v => String(v ?? '').replace(/[\u0000-\u001f\u007f<>&"]/g, '').slice(0, 12);
/** Gespeicherte Daten prüfen (Datei oder Browserspeicher): Unbekanntes fällt weg, Fehlendes wird 0. */
export function cleanStats(raw) {
  const s = emptyStats(); if (!raw || typeof raw !== 'object') return s; s.xp = int(raw.xp);
  for (const g of GROUPS) for (const k of SUMS) s.m[g][k] = int(raw.m?.[g]?.[k]);
  if (Array.isArray(raw.hist)) s.hist = raw.hist.filter(h => h && MODES.includes(h.mode) && Array.isArray(h.sc)).slice(0, HISTORY).map(h => ({ t: int(h.t, 1e14), mode: h.mode, bots: h.bots ? 1 : 0, sc: [int(h.sc[0], 999), int(h.sc[1], 999)], w: h.w ? 1 : 0, left: h.left ? 1 : 0, g: int(h.g, 999), a: int(h.a, 999), xp: int(h.xp, 9999), vs: Array.isArray(h.vs) ? h.vs.slice(0, 2).map(text) : [] }));
  return s;
}
