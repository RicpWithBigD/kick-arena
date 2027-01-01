// Noten von 1,0 bis 10,0 und Auszeichnungen. Reine Rechnung aus den Zahlen des Spielberichts: gleiche Zahlen, gleiche Note.
// Jeder Teil ist gedeckelt und wächst immer langsamer: Ein einzelner Bereich entscheidet nie allein, und bloßes Wiederholen einer Aktion lohnt sich nicht.
import { clamp } from './core.js';

export const BASE = 6;
const r1 = v => Math.round(v * 10) / 10 || 0;
/** Wächst mit jeder Aktion weniger, erreicht höchstens top. */
const grow = (n, top, k) => top * (1 - Math.exp(-n / k));
/** Quote im Vergleich zum Üblichen. Wenige Versuche zählen wenig. */
const share = (good, all, usual, top, few) => (all ? clamp((good / all - usual) * top / (1 - usual), -top, top) * all / (all + few) : 0);
const FULL_TIME = 30;                                         // ab so vielen Sekunden auf dem Platz zählt die Leistung voll

function total(parts) { const l = parts.map(([n, v]) => [n, r1(v)]).filter(p => p[1]); return { v: clamp(r1(l.reduce((s, p) => s + p[1], BASE)), 1, 10), parts: l }; }

/** Note eines Feldspielers. st: Werte aus stats.js. Liefert { v: Note, parts: [[Text, Beitrag]] }; Grundnote plus alle Beiträge ergibt genau die Note. */
export function grade(st) {
  const parts = [['Tore', grow(st.g, 2.3, 3)], ['Vorlagen', grow(st.a, 1.5, 2.5)], ['Schüsse', share(st.so, st.sh, 0.5, 0.5, 2)], ['Pässe', share(st.ps, st.ps + st.pf, 0.65, 0.6, 5)],
    ['Dribblings', grow(st.dr, 1, 5) - grow(st.df, 0.8, 7)], ['Defensive', grow(st.tk + st.ic, 1.1, 8)], ['Ballverluste', -grow(Math.max(0, st.lo - st.df), 1, 9)], ['Eigentore', -Math.min(1.4, st.og * 0.7)], ['Fouls und Karten', -Math.min(2, st.fl * 0.15 + st.y * 0.3 + st.r)]];
  const k = clamp(st.mt / FULL_TIME, 0, 1); if (k < 1) parts.push(['Kurze Einsatzzeit', parts.reduce((s, p) => s + p[1], 0) * (k - 1)]); return total(parts);
}
/** Note im Freistoß-Duell: Trefferquote als Schütze und gehaltene Schüsse als Torwart. foe: Werte des Gegners. */
export const gradeDuel = (st, foe) => total([['Treffer', share(st.g, st.sh, 0.35, 2.2, 1)], ['Paraden', share(st.sv, st.sv + foe.g, 0.4, 2.2, 1.5)], ['Gehaltene Schüsse', grow(st.sv, 1.6, 2.5)]]);      // auch ohne eigenen Treffer soll ein starker Torwart herausragen
/** Note eines Torwarts, den der Computer spielt: gehaltene Schüsse im Verhältnis zu den Gegentoren. */
export const gradeKeeper = (saves, against) => total([['Paraden', grow(saves, 2, 3)], ['Gehaltene Schüsse', share(saves, saves + against, 0.4, 1.8, 2)], ['Zu null', saves && !against ? 0.5 : 0]]);

/** Bester Spieler. l: [{ j, team, v, st }] · win: Siegerteam oder -1. Bei gleicher Note zählen der Reihe nach: Sieg, Tore und Vorlagen, Tore, Paraden, weniger Ballverluste, Platz in der Aufstellung. */
export function best(l, win) {
  const key = p => [p.v, p.team === win ? 1 : 0, p.st.g + p.st.a, p.st.g, p.st.sv, -p.st.lo, -p.j]; return [...l].sort((a, b) => { const x = key(a), y = key(b), k = x.findIndex((q, i) => q !== y[i]); return k < 0 ? 0 : y[k] - x[k]; })[0] || null;
}
/** Warum gerade dieser Spieler? Die stärksten Beiträge zur Note, höchstens drei. */
export const strengths = parts => parts.filter(p => p[1] >= 0.2).sort((a, b) => b[1] - a[1]).slice(0, 3).map(p => p[0]);

/** Weitere Auszeichnungen. Jede braucht eine Mindestleistung, sonst entfällt sie. keepers: [{ team, v, saves, against }] der Computer-Torwarte. */
export function awards(l, keepers, duel) {
  const top = (f, least) => { const o = l.filter(p => f(p.st) >= least).sort((a, b) => f(b.st) - f(a.st) || b.v - a.v || a.j - b.j)[0]; return o ? [o.j, f(o.st)] : null; }, out = [], add = (id, q) => q && out.push({ id, j: q[0], n: q[1], ...(q[2] ? { more: q[2] } : {}) });
  add('goals', top(s => s.g, 1)); if (duel) { add('keeper', top(s => s.sv, 1)); return out; }
  const maker = l.filter(p => p.st.a >= 1 || p.st.ps >= 6).sort((a, b) => b.st.a - a.st.a || b.st.ps - a.st.ps || b.v - a.v || a.j - b.j)[0]; if (maker) add('maker', [maker.j, maker.st.a, maker.st.ps]);
  const k = [...keepers].filter(q => q.saves >= 2).sort((a, b) => b.v - a.v || b.saves - a.saves || a.team - b.team)[0]; if (k) out.push({ id: 'keeper', team: k.team, n: k.saves });
  add('wall', top(s => s.tk + s.ic, 3)); const d = l.filter(p => p.st.dr >= 2).sort((a, b) => b.st.dr - a.st.dr || a.st.df - b.st.df || b.v - a.v || a.j - b.j)[0]; if (d) add('dribble', [d.j, d.st.dr]); return out;
}
