// Fortschritt und Wettbewerb: Bewertung, Ränge, Erfolge, Titel. Reine Rechnung ohne Zufall und ohne Uhr.
// Gebucht wird nur auf dem Server (server/profiles.js). Der Browser benutzt dieselben Funktionen allein zum Anzeigen.
// XP und Bewertung sind getrennt: XP gibt es für jedes beendete Online-Match, Bewertungspunkte nur für gewertete (server/rooms.js, "rated").
import { MODES, addResult, cleanStats, emptyStats, levelOf, total, xpParts } from './stats.js';
import { cleanReport } from './report.js';
import { PAID_PER_DAY, cupParts } from './cup.js';
import { BOTTOM, cleanCareer, emptyCareer, playDay } from './career.js';
import { emptySeason, cleanSeason } from './season.js';
import { award, cleanCoins, emptyCoins, PAY, payCareer, payTraining } from './shop.js';
import { CATS, applyRun, cleanTraining, drillOf, overview } from './training.js';

// ---------- Bewertung ----------
export const RANKED = ['1', '2'], START = 1000, FLOOR = 500, PLACE = 3;      // PLACE: so viele Spiele bis zum ersten Rang
export const STEP = 50, TIERS = [['Bronze', 750], ['Silber', 900], ['Gold', 1050], ['Platin', 1200], ['Diamant', 1350], ['Elite', 1500]];
const DAY = 864e5, ROMAN = ['', 'I', 'II', 'III'];
export const dayOf = t => Math.floor(t / DAY);

/** Rang aus Punkten: { tier, div: 3 bis 1 (Elite 0), name, at: Punkte in der Stufe, need, next: Name der nächsten, code: fortlaufend ab 0 } */
export function rankOf(p) {
  let tier = TIERS.length - 1; while (tier > 0 && p < TIERS[tier][1]) tier--; const [name, from] = TIERS[tier];
  if (tier === TIERS.length - 1) return { tier, div: 0, name, at: p - from, need: 0, next: '', code: tier * 3 };
  const k = Math.min(2, Math.max(0, Math.floor((p - from) / STEP))), div = 3 - k, at = Math.max(0, p - from - k * STEP);
  return { tier, div, name: `${name} ${ROMAN[div]}`, at, need: STEP, next: k < 2 ? `${name} ${ROMAN[div - 1]}` : TIERS[tier + 1][0] + (tier + 1 < TIERS.length - 1 ? ' III' : ''), code: tier * 3 + k };
}
export const placed = e => !!e && e.n >= PLACE;
/** Rangnummer für Lobby und Rangliste: -1, solange die Einstufung läuft. */
export const rankCode = e => (placed(e) ? rankOf(e.p).code : -1);
export const rankByCode = c => (c >= 15 ? rankOf(TIERS[5][1]) : rankOf(TIERS[Math.floor(c / 3)][1] + (c % 3) * STEP));

const mean = l => l.reduce((a, b) => a + b, 0) / l.length;
/** Erwarteter Punktanteil (Elo): 0,5 bei gleicher Stärke, 0,91 bei 400 Punkten Vorsprung. */
export const expected = (own, foe) => 1 / (1 + 10 ** ((foe - own) / 400));
/** Punkte für ein Match. own/foe: Punkte aller Spieler je Team beim Anpfiff, im 2 gegen 2 zählt der Schnitt des Teams.
 *  n: bisherige gewertete Spiele (am Anfang bewegt sich die Wertung schneller) · weight: 0 bis 1 bei häufigen Wiederholungen · fresh: alle Gegner noch in der Einstufung · alone: Mitspieler hat aufgegeben */
export function ratingChange({ own, foe, n, win, weight = 1, fresh = false, alone = false }) {
  const K = n < PLACE ? 64 : n < 30 ? 40 : 30, k = weight * (fresh && n >= PLACE ? 0.5 : 1) * (alone && !win ? 0.5 : 1); if (!k) return 0;
  const d = Math.round(K * k * ((win ? 1 : 0) - expected(mean(own), mean(foe)))); return win ? Math.max(1, d) : Math.min(-1, d);
}
/** Häufige Spiele gegen denselben Gegner am selben Tag. n: Spiele heute davor. */
export const rankWeight = n => (n < 3 ? 1 : n < 5 ? 0.5 : 0), xpWeight = n => (n < 6 ? 1 : n < 12 ? 0.5 : 0.25), FRESH_PER_DAY = 5;

// ---------- Erfolge ----------
const cars = p => Object.values(p.car), human = p => total(p, MODES), top = p => Math.max(...RANKED.map(m => (placed(p.r[m]) ? p.r[m].hi : 0)));
const got = (id, name, text, need, of, icon, from = 0) => ({ id, name, text, need, of, icon, from });      // from: ab hier füllt sich der Balken
/** Neue Erfolge irgendwo ergänzen, aber nie eine id ändern oder neu vergeben: Sie steht in gespeicherten Profilen. of(p) liefert den Stand, erreicht ist der Erfolg ab need. */
export const ACHIEVEMENTS = [
  got('start', 'Anpfiff', 'Beende dein erstes Match gegen andere Spieler', 1, p => human(p).n, 'ball'),
  got('win1', 'Erster Sieg', 'Gewinne ein Match gegen andere Spieler', 1, p => human(p).w, 'cup'),
  got('win10', 'Siegertyp', 'Gewinne 10 Matches', 10, p => human(p).w, 'cup'),
  got('win50', 'Seriensieger', 'Gewinne 50 Matches', 50, p => human(p).w, 'cup'),
  got('run5', 'Lauf', 'Gewinne 5 Matches in Folge', 5, p => p.best.streak, 'flame'),
  got('goal5', 'Eingeschossen', 'Erziele 5 Tore', 5, p => human(p).g, 'ball'),
  got('goal50', 'Torjäger', 'Erziele 50 Tore', 50, p => human(p).g, 'ball'),
  got('goal250', 'Tormaschine', 'Erziele 250 Tore', 250, p => human(p).g, 'ball'),
  got('hat', 'Dreierpack', 'Triff dreimal in einem Match', 3, p => p.best.g, 'star'),
  got('five', 'Gala', 'Triff fünfmal in einem Match', 5, p => p.best.g, 'star'),
  got('set1', 'Ruhender Ball', 'Triff in einem 1 gegen 1 oder 2 gegen 2 direkt per Freistoß', 1, p => p.best.fk, 'aim'),
  got('set25', 'Freistoßkünstler', 'Verwandle 25 Freistöße, das Freistoß-Duell zählt mit', 25, p => p.best.fk + p.m.duel.g, 'aim'),
  got('wall', 'Die Wand', 'Halte 20 Schüsse im Freistoß-Duell', 20, p => p.m.duel.sv, 'glove'),
  got('str1', 'Bolzplatz', 'Gewinne ein Straßenspiel', 1, p => p.m.street.w, 'ball'),
  got('str25', 'König der Straße', 'Gewinne 25 Straßenspiele', 25, p => p.m.street.w, 'cup'),
  got('assist10', 'Spielmacher', 'Bereite 10 Tore vor', 10, p => human(p).a, 'swap'),
  got('team10', 'Teamspieler', 'Gewinne 10 Matches im 2 gegen 2', 10, p => p.m['2'].w, 'friends'),
  got('tackle50', 'Abräumer', 'Erobere 50 Bälle', 50, p => human(p).tk, 'swap'),
  got('zero', 'Zu null', 'Gewinne, ohne ein Gegentor zu bekommen', 1, p => p.best.zero, 'glove'),
  got('big', 'Kantersieg', 'Gewinne mit 5 Toren Unterschied', 5, p => p.best.diff, 'flame'),
  got('gold', 'Golden Goal', 'Gewinne ein Match in der Verlängerung', 1, p => p.best.ot, 'star'),
  got('giant', 'Favoritenschreck', 'Schlage ein Team, das 150 Punkte besser bewertet ist', 1, p => p.best.giant, 'flame'),
  got('ranked', 'Eingestuft', `Beende ${PLACE} gewertete Matches in einem Modus`, PLACE, p => Math.max(...RANKED.map(m => p.r[m].n)), 'medal'),
  got('tier2', 'Gold erreicht', 'Erreiche den Rang Gold', TIERS[2][1], top, 'medal', TIERS[1][1]),
  got('tier3', 'Platin erreicht', 'Erreiche den Rang Platin', TIERS[3][1], top, 'medal', TIERS[2][1]),
  got('tier4', 'Diamant erreicht', 'Erreiche den Rang Diamant', TIERS[4][1], top, 'medal', TIERS[3][1]),
  got('tier5', 'Elite erreicht', 'Erreiche den Rang Elite', TIERS[5][1], top, 'medal', TIERS[4][1]),
  got('bots10', 'Trainingsfleiß', 'Beende 10 Online-Matches gegen Bots', 10, p => p.m.bots.n, 'bot'),
  got('cup1', 'Turnierluft', 'Spiele ein Turnier', 1, p => p.cup.n, 'tree'),
  got('cupr', 'Eine Runde weiter', 'Gewinne ein Turniermatch', 1, p => p.cup.r, 'tree'),
  got('cupf', 'Finalist', 'Erreiche das Finale eines Turniers', 1, p => p.cup.f, 'cup'),
  got('cupw', 'Pokalsieger', 'Gewinne ein Turnier', 1, p => p.cup.w, 'cup'),
  got('cupw5', 'Pokalsammler', 'Gewinne 5 Turniere', 5, p => p.cup.w, 'crown'),
  got('tr1', 'Erste Einheit', 'Beende eine Übung im Training', 1, p => overview(p.tr).done, 'cone'),
  got('tr6', 'Vielseitig', 'Hole in jeder Trainingsart eine Medaille', CATS.length, p => CATS.filter(([k]) => Object.keys(p.tr).some(id => drillOf(id)?.cat === k && p.tr[id][1])).length, 'medal'),
  got('trg', 'Goldjagd', 'Hole Gold in 6 Übungen', 6, p => overview(p.tr).medals[2], 'medal'),
  got('tra', 'Trainingsmeister', 'Hole Gold in allen Übungen', overview().of, p => overview(p.tr).medals[2], 'crown'),
  got('trn', 'Dranbleiben', 'Beende 100 Durchläufe im Training mit einer Medaille', 100, p => overview(p.tr).wins, 'flame'),
  got('lg1', 'Ligadebüt', 'Beende eine Saison in der Karriere', 1, p => cars(p).reduce((s, c) => s + c.past.length, 0), 'league'),
  got('lgup', 'Aufsteiger', 'Steige in der Karriere in eine höhere Liga auf', 1, p => Math.max(...cars(p).map(c => BOTTOM - c.best)), 'league'),
  got('lgtop', 'Erstklassig', 'Erreiche die Arena-Liga', BOTTOM - 1, p => Math.max(...cars(p).map(c => BOTTOM - c.best)), 'league'),
  got('lgwin', 'Meister', 'Werde Meister der Arena-Liga', 1, p => Math.max(...cars(p).map(c => c.cups)), 'crown'),
];
const IDS = new Set(ACHIEVEMENTS.map(a => a.id));

// ---------- Belohnungen: nur Aussehen ----------
/** Titel unter dem Namen. lv: ab Stufe, ach: mit Erfolg, pass: aus einer Saison. Schuhe mit Stufe stehen in BOOTS (shared/roster.js). */
export const TITLES = [
  { id: 'l1', name: 'Neuling', lv: 1 }, { id: 'l4', name: 'Stammspieler', lv: 4 }, { id: 'l8', name: 'Publikumsliebling', lv: 8 }, { id: 'l12', name: 'Kapitän', lv: 12 }, { id: 'l18', name: 'Weltklasse', lv: 18 }, { id: 'l30', name: 'Legende', lv: 30 },
  ...[['win10', 'Siegertyp'], ['run5', 'Unaufhaltsam'], ['goal50', 'Torjäger'], ['goal250', 'Tormaschine'], ['five', 'Galaspieler'], ['set25', 'Freistoßkünstler'], ['wall', 'Die Wand'], ['assist10', 'Spielmacher'], ['team10', 'Teamspieler'], ['tackle50', 'Abräumer'], ['giant', 'Favoritenschreck'], ['tier4', 'Diamantkicker'], ['tier5', 'Elitekicker'], ['cupw', 'Pokalsieger'], ['cupw5', 'Pokalsammler'], ['trg', 'Musterschüler'], ['tra', 'Trainingsmeister'], ['lgup', 'Aufsteiger'], ['lgwin', 'Ligakönig']].map(([ach, name]) => ({ id: ach, name, ach })),
  ...[['s1a', 'Flutlichtheld'], ['s1b', 'Nachtschwärmer'], ['s2a', 'Sturmspitze'], ['s2b', 'Wellenbrecher']].map(([id, name]) => ({ id, name, pass: 1 })),
];
export const titleName = id => TITLES.find(t => t.id === id)?.name || '';
export const titleOpen = (p, id) => { const t = TITLES.find(q => q.id === id); return !!t && (t.pass ? !!p.own?.['title:' + id] : t.ach ? !!p.ach?.[t.ach] : levelOf(p.xp).lv >= t.lv); };

// ---------- Profil ----------
const rating = () => ({ p: START, n: 0, w: 0, l: 0, hi: 0, t: 0 });
/** Alles, was ein Online-Profil über die Statistik hinaus speichert. r: Bewertung je Modus, ach: Erfolge mit Zeitpunkt, title: getragener Titel, seen: gebuchte Matches, foes: heutige Gegner, cup: Turniere (n gespielt, w gewonnen, f Finals, r überstandene Runden, d/c: Tag und Anzahl für die Tagesgrenze) · s, past, own: Saison und Sammlung (shared/season.js) · coins: Münzen (shared/shop.js) · tr: Bestwerte im Training (shared/training.js) · car: Karriere (shared/career.js) */
export const emptyProgress = () => ({ ...emptyStats(), r: Object.fromEntries(RANKED.map(m => [m, rating()])), ach: {}, title: '', seen: [], foes: { d: 0, c: {} }, cup: { n: 0, w: 0, f: 0, r: 0, d: 0, c: 0 }, tr: {}, car: emptyCareer(), ...emptySeason(), ...emptyCoins() });
const int = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : null);
export function cleanProgress(raw) {
  const p = { ...emptyProgress(), ...cleanStats(raw, cleanReport) }; if (!raw || typeof raw !== 'object') return p;
  for (const m of RANKED) { const e = raw.r?.[m], o = p.r[m]; if (!e) continue; o.p = int(e.p, FLOOR, 5000) ?? START; for (const k of ['n', 'w', 'l']) o[k] = int(e[k], 0, 1e9) ?? 0; o.hi = int(e.hi, 0, 5000) ?? 0; o.t = int(e.t, 0, 1e14) ?? 0; }
  if (raw.ach && typeof raw.ach === 'object') for (const [id, t] of Object.entries(raw.ach)) if (IDS.has(id) && Number.isFinite(t)) p.ach[id] = t;
  for (const k in p.cup) p.cup[k] = int(raw.cup?.[k], 0, 1e9) ?? 0;
  p.tr = cleanTraining(raw.tr); p.car = cleanCareer(raw.car); Object.assign(p, cleanSeason(raw), cleanCoins(raw)); award(p); if (titleOpen(p, raw.title)) p.title = raw.title;
  if (Array.isArray(raw.seen)) p.seen = raw.seen.filter(s => typeof s === 'string').map(s => s.slice(0, 24)).slice(-SEEN);
  if (raw.foes?.c && typeof raw.foes.c === 'object') p.foes = { d: int(raw.foes.d, 0, 1e6) ?? 0, c: Object.fromEntries(Object.entries(raw.foes.c).slice(0, 400).map(([k, n]) => [k.slice(0, 12), int(n, 0, 999) ?? 0])) };
  return p;
}
const SEEN = 80;
/** Wie oft heute schon gegen diesen Gegner gespielt. */
export const metToday = (foes, id, t) => (foes?.d === dayOf(t) ? foes.c[id] || 0 : 0);
export const count = (p, a) => Math.min(a.need, Math.max(0, Math.floor(a.of(p)))), share = (p, a) => Math.max(0, count(p, a) - a.from) / (a.need - a.from);

const unlock = (p, t) => { const l = ACHIEVEMENTS.filter(a => !p.ach[a.id] && a.of(p) >= a.need).map(a => { p.ach[a.id] = t; return a.id; }); award(p); return l; };      // manche Erfolge bringen einen Gegenstand (shared/shop.js)
/** Belohnung für ein Turnier genau einmal buchen, getrennt von den Matches und ohne Rangpunkte. r: { id, t, mode, name, place, wins, final, won, fair: genug verschiedene Anschlüsse }. null, wenn sie schon im Profil steht. */
export function applyCup(p, r) {
  if (p.seen.includes(r.id)) return null; p.seen.push(r.id); p.seen = p.seen.slice(-SEEN); const c = p.cup, lv = levelOf(p.xp).lv; if (c.d !== dayOf(r.t)) { c.d = dayOf(r.t); c.c = 0; }
  const why = !r.fair ? 'net' : c.c >= PAID_PER_DAY ? 'day' : '', parts = why ? [] : cupParts(r), xp = parts.reduce((s, q) => s + q[1], 0); p.xp += xp; c.n++; if (r.fair) { c.c++; c.r += r.wins; if (r.final) c.f++; if (r.won) c.w++; }
  return { cup: 1, id: r.id, mode: r.mode, name: r.name, place: r.place, won: r.won ? 1 : 0, xp, parts, why, lv: [lv, levelOf(p.xp).lv], ach: unlock(p, r.t) };
}
/** Durchlauf im Training buchen. XP und Münzen gibt es nur für neu erreichte Medaillen, also je Übung höchstens dreimal im Leben eines Profils. Rang, Matchstatistik, Saison und Turniere bleiben unberührt. */
export function applyTraining(p, id, pts, t) {
  const lv = levelOf(p.xp).lv, run = applyRun(p.tr, id, pts, t); if (!run) return null; p.xp += run.xp; const up = levelOf(p.xp).lv; payTraining(p, t, run.coins, up - lv);
  return { ...run, up: (up - lv) * PAY.level, lv: [lv, up], ach: unlock(p, t) };
}
/** Spieltag der Karriere, Teil derselben Buchung wie das Match. Belohnt werden nur Saisonziele am letzten Spieltag. Rang und Saisonpass bleiben davon unberührt. last wird um car ergänzt. */
export function applyCareer(p, r, last) {
  const c = p.car[r.car.mode], o = c && playDay(c, { n: r.car.n, day: r.car.day, sc: r.sc, ot: r.ot, left: r.left }, r.t); if (!o) return null; const lv = levelOf(p.xp).lv; p.xp += o.xp; const up = levelOf(p.xp).lv; last.lv[1] = up;
  payCareer(p, r.t, o.coins, up - lv); if (last.c) last.c.b = p.coins.b; last.ach.push(...unlock(p, r.t)); return last.car = { ...o, mode: r.car.mode, up: (up - lv) * PAY.level };
}
/** Ein Match genau einmal buchen. r wie bei addResult, dazu id: Nummer des Matches · rk: { d: Punkte, foe: Schnitt der Gegner } oder null · why: Grund, falls nicht gewertet · foes: Kurzkennungen der Gegner.
 *  Liefert, was sich geändert hat; null, wenn dieses Match schon im Profil steht. */
export function applyResult(p, r) {
  if (r.id) { if (p.seen.includes(r.id)) return null; p.seen.push(r.id); p.seen = p.seen.slice(-SEEN); }
  const lv = levelOf(p.xp).lv, xp = addResult(p, r); let rk = null;
  if (r.rk && RANKED.includes(r.mode)) {
    const e = p.r[r.mode], from = e.p, n0 = e.n; if (r.w && n0 >= PLACE && r.rk.foe - from >= 150) p.best.giant++; e.p = Math.max(FLOOR, e.p + r.rk.d); e.n++; if (r.w) e.w++; else e.l++; e.t = r.t; if (e.n >= PLACE) e.hi = Math.max(e.hi, e.p);
    p.hist[0].d = e.p - from; rk = { mode: r.mode, d: e.p - from, from, to: e.p, n: e.n };
  }
  if (p.foes.d !== dayOf(r.t)) p.foes = { d: dayOf(r.t), c: {} }; for (const f of r.foes || []) p.foes.c[f] = (p.foes.c[f] || 0) + 1; if (r.fresh && r.w) p.foes.c.neu = (p.foes.c.neu || 0) + 1;
  const ach = unlock(p, r.t);
  return { id: r.id, mode: r.mode, bots: r.bots ? 1 : 0, xp, parts: xpParts(r), lv: [lv, levelOf(p.xp).lv], rk, why: rk ? '' : r.why || '', ach };
}
/** Warum ein Online-Match keine Bewertungspunkte brachte. */
export const WHY = { duel: 'Freistoß-Duelle zählen nicht für die Rangliste', street: 'Straßenspiele zählen nicht für die Rangliste', lobby: 'Private Lobbys zählen nicht für die Rangliste', cup: 'Turniere zählen nicht für die Rangliste', car: 'Ligaspiele zählen nicht für die Rangliste', bots: 'Matches mit Bots zählen nicht für die Rangliste', net: 'Ihr spielt am selben Internetanschluss, deshalb ohne Rangpunkte', often: 'Heute schon oft gegeneinander gespielt, deshalb ohne Rangpunkte', fresh: 'Heute schon genug Siege gegen neue Spieler gewertet', fault: 'Rangpunkte konnten nicht berechnet werden' };
