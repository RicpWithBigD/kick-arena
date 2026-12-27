// Gegnersuche als reine Rechnung: Wer passt zu wem? Ohne Uhr, Netz und Zufall, deshalb simulierbar (tools/matchsim.js, test/matchmaker.test.js).
// Benutzt die vorhandene Bewertung (shared/progress.js) und ändert sie nie. Warteschlange, Annahme und Abbruch stehen in server/queue.js.
import { PLACE, metToday, rankWeight } from '../shared/progress.js';

/** Alle Stellschrauben. Zeiten in Sekunden, Abstände in Rangpunkten. Werte aus tools/matchsim.js. */
export const RULES = {
  base: 70, hold: 3, grow: 8, max: 300,         // erlaubter Abstand: anfangs base, nach hold Sekunden je Sekunde grow mehr, höchstens max
  hard: 400,                                    // darüber nie, auch nicht mit unsicherer Bewertung
  unsure: [[PLACE, 120], [10, 60], [30, 20]],   // Zuschlag, solange die Bewertung wenige Spiele alt ist: [unter n Spielen, Punkte]
  later: 20,                                    // ungewertete Paarungen (gleicher Anschluss, heute zu oft) erst nach dieser Wartezeit und nur als letzte Wahl
  duo: 35, duoGap: 450,                         // Eingespieltes Duo zählt etwas stärker. Größter Unterschied innerhalb eines Duos
  team: 0.6,                                    // Teams dürfen sich nur um diesen Anteil des erlaubten Abstands unterscheiden
  near: 20, pool: 9, crowd: 80,                 // so viele Nachbarn werden im 1 gegen 1 bzw. 2 gegen 2 geprüft; ab crowd Aufträgen reichen sechs, damit das Rechnen kurz bleibt
};
const mean = l => l.reduce((a, b) => a + b, 0) / l.length;
export const unsure = (n, R = RULES) => R.unsure.find(([k]) => n < k)?.[1] ?? 0;
export const reach = (wait, R = RULES) => Math.min(R.max, R.base + R.grow * Math.max(0, wait - R.hold));
/** Stärke eines Teams oder Duos: Schnitt, Duos mit Zuschlag. */
const power = (l, R) => mean(l.map(p => p.p)) + (l.duo ? R.duo : 0);

/** Suchauftrag aufbereiten. t: { at: Beginn in ms, members: [{ pid, p, n, net, foes, ms }] } */
function prepare(t, now, R) { const wait = Math.max(0, (now - t.at) / 1000), l = t.members; return { t, l, wait, p: mean(l.map(m => m.p)), reach: reach(wait, R), soft: Math.max(...l.map(m => unsure(m.n, R))) }; }
/** Kosten zweier Gegner über den Abstand hinaus, oder unendlich, wenn sie (noch) nicht gegeneinander spielen sollen. */
function versus(a, b, wait, now, R) {
  if (a.pid === b.pid) return Infinity; let c = 0; const w = rankWeight(Math.max(metToday(a.foes, b.pid.slice(0, 12), now), metToday(b.foes, a.pid.slice(0, 12), now)));
  if (a.net && a.net === b.net) { if (wait < R.later) return Infinity; c += 500; } if (!w) { if (wait < R.later) return Infinity; c += 400; } else if (w < 1) c += 70;
  return c + (a.ms && b.ms ? Math.min(60, Math.abs(a.ms - b.ms) / 3) : 0);
}
const patience = q => Math.min(150, q.wait * 2);      // wer lange wartet, kommt vor

function solo(list, now, R) {
  const q = list.sort((a, b) => a.p - b.p || a.t.at - b.t.at), edges = [];
  for (let i = 0; i < q.length; i++) for (let j = i + 1; j < Math.min(q.length, i + 1 + R.near); j++) {
    const a = q[i], b = q[j], gap = b.p - a.p; if (gap > R.hard) break; if (gap > Math.min(a.reach, b.reach) + Math.max(a.soft, b.soft)) continue;
    const c = versus(a.l[0], b.l[0], Math.min(a.wait, b.wait), now, R); if (c < Infinity) edges.push({ a, b, gap, cost: gap + c - patience(a) - patience(b) });
  }
  const used = new Set(), out = []; for (const { a, b, gap } of edges.sort((x, y) => x.cost - y.cost || Math.min(x.a.t.at, x.b.t.at) - Math.min(y.a.t.at, y.b.t.at))) if (!used.has(a) && !used.has(b)) { used.add(a); used.add(b); const f = a.t.at <= b.t.at ? [a, b] : [b, a]; out.push({ tickets: f.map(e => e.t), teams: f.map(e => e.l), gap, waits: f.map(e => e.wait) }); }
  return out;
}

/** Alle Aufteilungen von zwei bis vier Aufträgen auf zwei Zweierteams. */
function splits(s) {
  const size = q => q.l.length; if (s.length === 2) return [[[s[0]], [s[1]]]]; if (s.length === 3) { const d = s.find(q => size(q) === 2); return [[[d], s.filter(q => q !== d)]]; }
  return [[[s[0], s[1]], [s[2], s[3]]], [[s[0], s[2]], [s[1], s[3]]], [[s[0], s[3]], [s[1], s[2]]]];
}
/** Beste Aufteilung dieser vier Spieler oder null. */
function four(s, now, R) {
  const mid = mean(s.flatMap(q => q.l.map(m => m.p))), room = Math.min(...s.map(q => q.reach)), soft = Math.max(...s.map(q => q.soft)), wait = Math.min(...s.map(q => q.wait)); let spread = 0;
  for (const q of s) { const d = Math.abs(q.p - mid); spread = Math.max(spread, d); if (d > Math.min(R.hard, q.reach + soft)) return null; } let best = null;
  for (const two of splits(s)) {
    const teams = two.map(t => { const l = t.flatMap(q => q.l); l.duo = t.length === 1; return l; }), gap = Math.abs(power(teams[0], R) - power(teams[1], R)); if (gap > room * R.team + soft / 2) continue;
    let c = 0; for (const a of teams[0]) for (const b of teams[1]) c = Math.max(c, versus(a, b, wait, now, R)); if (c === Infinity || teams[0].some(a => teams[0].some(b => a !== b && a.pid === b.pid)) || teams[1].some(a => teams[1].some(b => a !== b && a.pid === b.pid))) continue;
    const cost = gap * 1.6 + spread * 0.6 + c + (teams[0].duo !== teams[1].duo ? 45 : 0); if (!best || cost < best.cost - 1e-9) best = { cost, gap, teams, two, spread };
  }
  return best;
}
function pairs(list, now, R) {
  const free = new Set(list), out = [], most = list.length > R.crowd ? Math.min(6, R.pool) : R.pool, order = [...list].sort((a, b) => a.t.at - b.t.at || a.p - b.p), line = [...list].sort((a, b) => a.p - b.p);
  for (const a of order) {
    if (!free.has(a)) continue; const at = line.indexOf(a), pool = []; let lo = at - 1, hi = at + 1;      // nächste Nachbarn nach Stärke
    while (pool.length < most && (lo >= 0 || hi < line.length)) { const l = line[lo], h = line[hi], low = !h || (l && a.p - l.p <= h.p - a.p), q = low ? line[lo--] : line[hi++]; if (Math.abs(q.p - a.p) > 2 * R.hard) { if (low) lo = -1; else hi = line.length; continue; } if (free.has(q)) pool.push(q); }
    let best = null; const seen = (s, n, from) => { if (n === 4) { const b = four(s, now, R); if (b) { const cost = b.cost - s.reduce((c, q) => c + patience(q), 0) / s.length; if (!best || cost < best.total - 1e-9) best = { ...b, s, total: cost }; } return; } for (let i = from; i < pool.length; i++) if (n + pool[i].l.length <= 4) seen([...s, pool[i]], n + pool[i].l.length, i + 1); };
    seen([a], a.l.length, 0); if (!best) continue; for (const q of best.s) free.delete(q);
    out.push({ tickets: best.s.map(q => q.t), teams: best.teams.map(t => [...t]), gap: best.gap, spread: best.spread, waits: best.s.map(q => q.wait) });
  }
  return out;
}

/** Aus allen wartenden Aufträgen eines Modus die passenden Matches bilden. Jeder Auftrag kommt höchstens einmal vor, das Ergebnis hängt nicht von der Reihenfolge der Liste ab.
 *  Liefert [{ tickets, teams: [[Spieler], [Spieler]], gap: Abstand der Teams, waits }] */
export function plan(tickets, mode, now, R = RULES) { const l = tickets.map(t => prepare(t, now, R)); return mode === '2' ? pairs(l, now, R) : solo(l.filter(q => q.l.length === 1), now, R); }
