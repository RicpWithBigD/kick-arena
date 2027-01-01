// Leistungsdaten: was jeder im Match geleistet hat und wie daraus Statistik, Stufe und Verlauf werden.
// Auf dem Server für Online-Matches (server/profiles.js), im Browser für die getrennt geführten Solo-Matches.

/** Werte je Spieler, Reihenfolge = Netzwerkformat. Neues nur hinten anhängen.
 *  g Tore, a Vorlagen, og Eigentore, sh Schüsse, ps angekommene Pässe, tk Ballgewinne, sv Paraden (nur Duell), fl Fouls, y/r Karten,
 *  so aufs Tor, of daneben, bl geblockt, pf Fehlpässe, ic abgefangene Pässe, dr/df gewonnene/verlorene Dribblings, dw gewonnene Zweikämpfe, lo Ballverluste, mt Spielzeit in s, di Laufweg in m. Gezählt wird in tally.js. */
export const TALLY = ['g', 'a', 'og', 'sh', 'ps', 'tk', 'sv', 'fl', 'y', 'r', 'so', 'of', 'bl', 'pf', 'ic', 'dr', 'df', 'dw', 'lo', 'mt', 'di'];
export const createTally = () => Object.fromEntries(TALLY.map(k => [k, 0]));
export const packTally = t => TALLY.map(k => Math.round(t[k]));
export const readTally = a => Object.fromEntries(TALLY.map((k, i) => [k, a?.[i] || 0]));

export const MODES = ['1', '2', 'duel', 'street'], GROUPS = [...MODES, 'bots'];
/** Was je Spielmodus aufsummiert wird: Spiele, Siege, Niederlagen und die Werte aus TALLY. */
export const SUMS = ['n', 'w', 'l', 'g', 'a', 'sh', 'ps', 'tk', 'sv'];
export const HISTORY = 20;
const blank = () => Object.fromEntries(SUMS.map(k => [k, 0]));
/** Bestwerte und Zähler aus Matches gegen Menschen: g/a meiste Tore/Vorlagen in einem Match, diff höchster Sieg, streak längste Siegesserie, run laufende Serie, zero Siege ohne Gegentor, ot Siege in der Verlängerung, fk Freistoßtore, giant Siege gegen deutlich Bessere. Nur hinten erweitern. */
export const BEST = ['g', 'a', 'diff', 'streak', 'run', 'zero', 'ot', 'fk', 'giant'];
export const emptyStats = () => ({ xp: 0, m: Object.fromEntries(GROUPS.map(g => [g, blank()])), best: Object.fromEntries(BEST.map(k => [k, 0])), hist: [], reps: [] });      // hist: kurze Zeilen · reps: ganze Spielberichte dazu (report.js), nur die letzten, gehen erst auf Nachfrage an den Browser

/** Erfahrung eines Matches, aufgeschlüsselt: [Text, XP]. Nur aus echten Ergebnissen, Leistung ist gedeckelt. Gegen Bots gibt es die Hälfte, bei ständig gleichen Gegnern weniger (xk), wer aufgibt, bekommt nichts.
 *  ff: Alle Gegner haben aufgegeben. Dann zählt nur das gespielte Match, unter einer Minute gar nicht. */
export function xpParts(r) {
  if (r.left || (r.ff && r.sec < 60)) return []; const g = Math.min(r.st.g, 5), a = Math.min(r.st.a, 5), sv = r.mode === 'duel' ? Math.min(r.st.sv, 5) : 0;
  const l = r.ff ? [['Match gespielt', 50]] : [['Match beendet', 50], ['Sieg', r.w ? 50 : 0], [g === 1 ? '1 Tor' : `${r.st.g} Tore`, g * (r.mode === 'street' ? 5 : 10)], [a === 1 ? '1 Vorlage' : `${r.st.a} Vorlagen`, a * 5], [sv === 1 ? '1 Parade' : `${r.st.sv} Paraden`, sv * 5], ['Zu null', r.w && !r.sc[1] ? 15 : 0]].filter(p => p[1]);
  const sum = l.reduce((s, p) => s + p[1], 0), k = (r.bots ? 0.5 : 1) * (r.xk ?? 1), cut = Math.round(sum * k) - sum; if (cut) l.push([r.bots ? 'Gegen Bots' : 'Oft derselbe Gegner', cut]); return l;
}
export const xpFor = r => xpParts(r).reduce((s, p) => s + p[1], 0);
/** Stufe aus der Erfahrung: { lv, at: Erfahrung in dieser Stufe, need: nötig bis zur nächsten } */
export function levelOf(xp) { let lv = 1, at = Math.max(0, Math.floor(xp) || 0), need = 200; while (at >= need && lv < 99) { at -= need; lv++; need += 100; } return { lv, at: Math.min(at, need), need }; }

/** Ergebnis eintragen. Auf der Straße fallen viel mehr Tore, deshalb zählen sie nicht für die Bestwerte „meiste Tore“ und „höchster Sieg“. r: { t: Zeitpunkt, mode, bots: ohne menschliche Gegner, sc: [eigene, fremde], w: gewonnen, left: aufgegeben, st: TALLY-Werte, vs: Namen der Gegner }. Liefert die Erfahrung. */
export function addResult(s, r) {
  const g = s.m[r.bots ? 'bots' : r.mode], xp = xpFor(r); g.n++; if (r.w) g.w++; else g.l++; for (const k of SUMS.slice(3)) g[k] += r.st[k] || 0;
  s.xp += xp; s.hist.unshift({ t: r.t, mode: r.mode, bots: r.bots ? 1 : 0, sc: r.sc, w: r.w ? 1 : 0, left: r.left ? 1 : 0, g: r.st.g, a: r.st.a, xp, ...(r.rep ? { id: r.rep.id, rt: r.rt, ...(r.mvp ? { mvp: 1 } : {}) } : {}), ...(r.cup ? { cup: 1 } : {}), ...(r.car ? { car: 1, ...(Number.isInteger(r.car.foe) ? { club: r.car.foe } : {}) } : {}), vs: r.vs.slice(0, 2) }); s.hist.length = Math.min(s.hist.length, HISTORY); if (r.rep) s.reps = [r.rep, ...s.reps].slice(0, HISTORY); if (r.bots) return xp;
  const b = s.best, short = r.mode === 'street'; if (!short) b.g = Math.max(b.g, r.st.g || 0); b.a = Math.max(b.a, r.st.a || 0); b.run = r.w ? b.run + 1 : 0; b.streak = Math.max(b.streak, b.run); b.fk += r.fk || 0; if (r.w && !r.ff) { if (!short) b.diff = Math.max(b.diff, r.sc[0] - r.sc[1]); if (!r.sc[1]) b.zero++; if (r.ot) b.ot++; } return xp;
}
/** Summe über mehrere Gruppen. */
export const total = (s, groups = GROUPS) => groups.reduce((o, g) => { for (const k of SUMS) o[k] += s.m[g][k]; return o; }, blank());

const int = (v, max = 1e9) => (Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0), text = v => String(v ?? '').replace(/[\u0000-\u001f\u007f<>&"]/g, '').slice(0, 12);
/** Gespeicherte Daten prüfen (Datei oder Browserspeicher): Unbekanntes fällt weg, Fehlendes wird 0. rep: prüft einen Spielbericht (cleanReport in report.js). */
export function cleanStats(raw, rep = () => null) {
  const s = emptyStats(); if (!raw || typeof raw !== 'object') return s; s.xp = int(raw.xp);
  for (const g of GROUPS) for (const k of SUMS) s.m[g][k] = int(raw.m?.[g]?.[k]);
  for (const k of BEST) s.best[k] = int(raw.best?.[k]);
  if (Array.isArray(raw.hist)) s.hist = raw.hist.filter(h => h && MODES.includes(h.mode) && Array.isArray(h.sc)).slice(0, HISTORY).map(h => ({ t: int(h.t, 1e14), mode: h.mode, bots: h.bots ? 1 : 0, sc: [int(h.sc[0], 999), int(h.sc[1], 999)], w: h.w ? 1 : 0, left: h.left ? 1 : 0, g: int(h.g, 999), a: int(h.a, 999), xp: int(h.xp, 9999), ...(typeof h.id === 'string' && h.rt ? { id: h.id.replace(/[^\w-]/g, '').slice(0, 24), rt: int(h.rt, 100), ...(h.mvp ? { mvp: 1 } : {}) } : {}), ...(Number.isInteger(h.d) && Math.abs(h.d) < 500 ? { d: h.d } : {}), ...(h.cup ? { cup: 1 } : {}), ...(h.car ? { car: 1, ...(Number.isInteger(h.club) && h.club >= 0 ? { club: int(h.club, 999) } : {}) } : {}), vs: Array.isArray(h.vs) ? h.vs.slice(0, 2).map(text) : [] }));
  if (Array.isArray(raw.reps)) s.reps = raw.reps.slice(0, HISTORY).map(rep).filter(Boolean);
  return s;
}
