// Spielbericht: alles, was nach einem Match bleibt. Dieselben Daten zeigt der Ergebnisbildschirm gleich nach dem Abpfiff und die Historie Wochen später.
// Gespeichert werden nur gezählte Werte. Noten, MVP und Auszeichnungen rechnet analyse() jedes Mal neu daraus, es gibt also nie zwei Wahrheiten.
import { MODES, TALLY, readTally } from './stats.js';
import { cleanLook } from './roster.js';
import { clamp } from './core.js';
import { awards, best, grade, gradeDuel, gradeKeeper, strengths } from './rating.js';

export const VERSION = 1, KINDS = ['quick', 'rank', 'lobby', 'bots', 'cup', 'car', 'solo'];

/** Bericht aus dem Endstand. win: Siegerteam, wenn es nicht am Spielstand liegt (ff: Gegner hat aufgegeben). end: Ergebnisteil eines Schnappschusses (snapshot().s in match.js) · res: Schüsse im Duell · me: eigener Platz in der Aufstellung · club: gegnerischer Verein in der Karriere (Nummer in CLUBS) */
export function makeReport({ id = '', t, mode, kind, roster, kits, sc, win = sc[0] > sc[1] ? 0 : sc[1] > sc[0] ? 1 : -1, ot, ff = 0, end, res = null, me = -1, club = -1 }) {
  return { v: VERSION, id, t, mode, kind, sc: [...sc], w: win, ot: ot ? 1 : 0, ff: ff ? 1 : 0, kits: [...kits], me, pl: roster.map((r, j) => ({ n: r.name, t: r.team ? 1 : 0, b: r.bot ? 1 : 0, nr: r.nr | 0, l: r.look, st: end.pl[j] })), gl: end.goals.slice(0, 40), sv: [...end.saves], po: end.poss.map(Math.round), ...(res ? { du: res } : {}), ...(club >= 0 ? { club } : {}) };
}

const int = (v, a, b) => (Number.isFinite(v) ? clamp(Math.round(v), a, b) : 0), text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>&"]/g, '').slice(0, n), list = v => (Array.isArray(v) ? v : []);
/** Gespeicherten Bericht prüfen. Unbekannte Fassungen und Unbrauchbares fallen weg (null), fehlende Werte neuerer Zähler werden 0. */
export function cleanReport(r) {
  if (!r || typeof r !== 'object' || r.v !== VERSION || !MODES.includes(r.mode) || !Array.isArray(r.sc)) return null; const pl = list(r.pl).slice(0, 4).map(p => ({ n: text(p?.n, 12), t: p?.t ? 1 : 0, b: p?.b ? 1 : 0, nr: int(p?.nr, 0, 99), l: cleanLook(p?.l), st: TALLY.map((_, i) => int(list(p?.st)[i], 0, 1e5)) })); if (pl.length < 2) return null; const n = pl.length, who = v => int(v ?? -1, -1, n - 1);
  return { v: VERSION, id: text(r.id, 24), t: int(r.t, 0, 1e14), mode: r.mode, kind: KINDS.includes(r.kind) ? r.kind : 'quick', sc: [int(r.sc[0], 0, 999), int(r.sc[1], 0, 999)], w: int(r.w, -1, 1), ot: r.ot ? 1 : 0, ff: r.ff ? 1 : 0, kits: [int(list(r.kits)[0], 0, 99), int(list(r.kits)[1], 0, 99)], me: who(r.me), pl,
    gl: list(r.gl).slice(0, 40).filter(Array.isArray).map(g => [g[0] ? 1 : 0, who(g[1]), who(g[2]), int(g[3], 0, 9999), g[4] ? 1 : 0, int(g[5], 0, 9)]), sv: [int(list(r.sv)[0], 0, 999), int(list(r.sv)[1], 0, 999)], po: [0, 1, 2].map(i => int(list(r.po)[i], 0, 1e5)), ...(Array.isArray(r.du) ? { du: [0, 1].map(i => list(r.du[i]).slice(0, 40).map(x => (x ? 1 : 0))) } : {}), ...(Number.isInteger(r.club) && r.club >= 0 ? { club: int(r.club, 0, 999) } : {}) };
}

const KEYS = ['g', 'so', 'of', 'bl', 'sh', 'ps', 'pf', 'tk', 'ic', 'dr', 'df', 'dw', 'lo', 'fl', 'y', 'r', 'di', 'sv', 'og', 'a'];
/** Bericht auswerten: Spieler mit Noten, Torwarte, bester Spieler, Auszeichnungen und die Summen beider Teams. */
export function analyse(r) {
  const duel = r.mode === 'duel', street = r.mode === 'street', raw = r.pl.map((p, j) => ({ j, name: p.n, team: p.t, bot: !!p.b, nr: p.nr, look: p.l, me: j === r.me, st: readTally(p.st) })), players = raw.map(p => ({ ...p, ...(duel ? gradeDuel(p.st, raw[1 - p.j].st) : grade(p.st)) }));
  const keepers = duel || street ? [] : [0, 1].map(team => ({ team, saves: r.sv[team], against: r.sc[1 - team], ...gradeKeeper(r.sv[team], r.sc[1 - team]) })), top = best(players, r.w);
  const sum = [0, 1].map(t => Object.fromEntries(KEYS.map(k => [k, players.reduce((s, p) => s + (p.team === t ? p.st[k] : 0), 0)]))), held = r.po[0] + r.po[1], all = held + r.po[2], poss = held ? [Math.round(r.po[0] / held * 100), 100 - Math.round(r.po[0] / held * 100)] : null;
  return { players, keepers, mvp: top && { j: top.j, why: strengths(top.parts) }, awards: awards(players, keepers, duel), teams: sum, saves: duel ? sum.map(s => s.sv) : r.sv, poss, free: all ? Math.round(r.po[2] / all * 100) : 0, sec: duel ? 0 : all };
}
/** Note eines Spielers fürs Profil: [Note mal zehn, 1 = bester Spieler] */
export function verdict(r, j) { const a = analyse(r), p = a.players[j]; return p ? [Math.round(p.v * 10), a.mvp?.j === j ? 1 : 0] : [0, 0]; }
