// Saison: Kalender, Aufgaben, Saisonpass und was man schon tragen darf. Reine Rechnung ohne Uhr und ohne Zufall: Die Zeit gibt immer der Server vor.
// Es gibt nur eine Sorte XP. Jede Buchung (server/profiles.js) zählt gleichzeitig für die Stufe, die für immer bleibt, und für den Fortschritt der laufenden Saison.
// Aufgaben zählen allein aus Ergebnissen, die der Server selbst festgestellt hat. Der Browser zeigt nur an.
import { PART, HAIR, TINT, BOOTS, GEAR, CHEERS, AVATARS, FRAMES, EMBLEMS, FACE, NECK, LIMB, BADGE, PLAYERS } from './roster.js';
import { KITS } from './kits.js';
import { levelOf } from './stats.js';
import { WARE } from './shop.js';

// ---------- Kalender ----------
const DAY = 864e5, WEEK = 7 * DAY;
/** Beginn der ersten Saison: Montag, 28. Dezember 2026, 0 Uhr UTC. Nie ändern, sonst verschieben sich alle Saisons. */
export const EPOCH = Date.UTC(2026, 11, 28), WEEKS = 6, LENGTH = WEEKS * WEEK;
/** Wann ist was? n: Nummer der Saison ab 1 · day, week: fortlaufende Nummern · from/to, dayTo, weekTo: Grenzen. Tage wechseln um 0 Uhr UTC, Wochen montags. */
export function calendar(t) {
  const day = Math.floor(t / DAY), week = Math.floor((t - EPOCH) / WEEK), n = Math.max(1, Math.floor((t - EPOCH) / LENGTH) + 1), from = EPOCH + (n - 1) * LENGTH;
  return { n, from, to: from + LENGTH, day, dayTo: (day + 1) * DAY, week, weekTo: EPOCH + (week + 1) * WEEK };
}

// ---------- Saisonpass ----------
export const STEP_XP = 450;
/** Belohnungen: [Art, Nummer]. Zwei Saisons mit eigenen Sachen, danach wiederholen sie sich, damit später Gekommene nichts verpassen. Die letzte Stufe ist immer das Abzeichen mit der Nummer der Saison. */
export const PASS = [
  { name: 'Flutlicht', items: [['ava', 3], ['tint', 9], ['cheer', 5], ['emblem', 1], ['boots', 14], ['ava', 5], ['title', 's1a'], ['gear', 5], ['kit', 9], ['frame', 1], ['ava', 4], ['hair', 14], ['cheer', 6], ['tint', 10], ['boots', 15], ['emblem', 2], ['kit', 10], ['ava', 6], ['gear', 6], ['cheer', 7], ['title', 's1b'], ['frame', 2], ['boots', 16], ['kit', 11]] },
  { name: 'Sturmzeit', items: [['ava', 7], ['tint', 11], ['cheer', 9], ['emblem', 3], ['boots', 17], ['ava', 10], ['title', 's2a'], ['gear', 7], ['kit', 12], ['frame', 3], ['ava', 8], ['hair', 15], ['cheer', 8], ['tint', 12], ['boots', 18], ['emblem', 4], ['kit', 13], ['ava', 9], ['gear', 8], ['cheer', 10], ['title', 's2b'], ['frame', 4], ['boots', 19], ['kit', 14]] },
];
const table = n => PASS[(n - 1) % PASS.length];
export const seasonName = n => table(n).name, STEPS = PASS[0].items.length + 1;
/** Belohnungen einer Saison der Reihe nach, Stufe 1 zuerst */
export const passOf = n => [...table(n).items, ['emblem', BADGE + n]];
export const keyOf = ([kind, i]) => `${kind}:${i}`;
/** Erreichte Stufe, 0 = noch keine */
export const stepOf = xp => Math.min(STEPS, Math.floor(xp / STEP_XP));

// ---------- Was darf wer tragen? ----------
/** Alles, was es nur in einer Saison gibt: Schlüssel -> [erste Saison, Stufe] */
export const PRIZE = new Map(PASS.flatMap((p, s) => p.items.map((it, i) => [keyOf(it), [s + 1, i + 1]])));
/** Alle Listen, aus denen man sich etwas aussuchen kann */
export const LISTS = { hair: HAIR, tint: TINT, boots: BOOTS, gear: GEAR, cheer: CHEERS, ava: AVATARS, frame: FRAMES, emblem: EMBLEMS, face: FACE, neck: NECK, limb: LIMB, kit: KITS };
/** Darf man das tragen? own: eigene Sammlung aus dem Profil, lv: Stufe */
export const allowed = (kind, i, lv, own) => { const k = `${kind}:${i}`; return (kind === 'emblem' && i > BADGE) || PRIZE.has(k) || WARE.has(k) ? !!own?.[k] : kind !== 'boots' || (BOOTS[i]?.[4] || 0) <= lv; };
/** Was noch nicht freigespielt ist, gegen die Grundausstattung tauschen. Online entscheidet das der Server. Ohne Änderung kommt dieselbe Liste zurück. */
export function fitLook(look, lv, own) {
  if (!look) return look; let out = look; const p = PLAYERS[look[0]];
  for (const kind in PART) { const k = PART[kind]; if (k && !allowed(kind, look[k], lv, own)) { if (out === look) out = [...look]; out[k] = p[kind] ?? 0; } } return out;
}
export const fitKit = (kit, own) => (allowed('kit', kit, 0, own) ? kit : 0);
const real = k => { const [kind, i] = k.split(':'); return PRIZE.has(k) || WARE.has(k) || (kind === 'emblem' && +i > BADGE && +i < BADGE + 1000); };
/** Name einer Belohnung. Titel kennt shared/progress.js. */
export const itemName = ([kind, i]) => (kind === 'emblem' && i > BADGE ? `Saisonabzeichen ${i - BADGE}` : kind === 'kit' ? KITS[i][0].name : kind === 'title' ? '' : [LISTS[kind][i]].flat()[0]);

// ---------- Aufgaben ----------
const task = (id, key, need, xp, text) => ({ id, key, need, xp, text });
const D = Object.fromEntries([
  task('n2', 'n', 2, 40, 'Beende 2 Matches'), task('n3', 'n', 3, 60, 'Beende 3 Matches'), task('m2', 'm2', 1, 40, 'Beende ein Match im 2 gegen 2'), task('duel', 'duel', 1, 40, 'Beende ein Freistoß-Duell'),
  task('g3', 'g', 3, 40, 'Erziele 3 Tore'), task('g5', 'g', 5, 60, 'Erziele 5 Tore'), task('sh', 'sh', 10, 40, 'Gib 10 Schüsse ab'), task('sv', 'sv', 2, 50, 'Halte 2 Schüsse im Freistoß-Duell'),
  task('w1', 'w', 1, 60, 'Gewinne gegen andere Spieler'), task('tk', 'tk', 5, 40, 'Erobere 5 Bälle'), task('ps', 'ps', 6, 50, 'Spiele 6 Pässe im 2 gegen 2'), task('a1', 'a', 1, 50, 'Bereite im 2 gegen 2 ein Tor vor'),
].map(t => [t.id, t]));
/** Zehn Tage mit je drei Aufgaben, die zusammen in zwei bis drei Matches zu schaffen sind */
const DAYS = ['n2 g3 w1', 'm2 ps g3', 'duel sv g5', 'n3 tk g3', 'n2 sh w1', 'm2 a1 tk', 'n3 g5 w1', 'duel sv n2', 'n2 ps tk', 'n3 sh g3'].map(l => l.split(' ').map(k => D[k]));
const n8 = task('n8', 'n', 8, 150, 'Beende 8 Matches'), cup1 = task('cup', 'cupn', 1, 200, 'Spiele ein Turnier'), w3 = task('w3', 'w', 3, 150, 'Gewinne 3 Matches');
/** Je Woche der Saison drei Aufgaben */
const WEEKLY = [
  [n8, w3, task('zero', 'zero', 1, 200, 'Gewinne ohne Gegentor')], [n8, task('g15', 'g', 15, 150, 'Erziele 15 Tore'), task('new', 'fresh', 4, 200, 'Spiele gegen 4 wechselnde Gegner')],
  [n8, task('rw3', 'rw', 3, 150, 'Gewinne 3 Ranglistenspiele'), cup1], [n8, w3, task('hat', 'hat', 1, 200, 'Triff dreimal in einem Match')],
  [n8, task('tk20', 'tk', 20, 150, 'Erobere 20 Bälle'), task('big', 'big', 1, 200, 'Gewinne mit 3 Toren Unterschied')], [n8, task('w4', 'w', 4, 150, 'Gewinne 4 Matches'), cup1],
];
const LONG = [
  task('n40', 'n', 40, 300, 'Beende 40 Matches'), task('w15', 'w', 15, 300, 'Gewinne 15 Matches'), task('g60', 'g', 60, 250, 'Erziele 60 Tore'), task('d15', 'days', 15, 250, 'Spiele an 15 verschiedenen Tagen'), task('sp5', 'show', 5, 250, 'Glänze in 5 Matches: Dreierpack, zu null oder 3 Tore Vorsprung'),
  task('rk15', 'rk', 15, 250, 'Beende 15 Ranglistenspiele'), task('rw8', 'rw', 8, 300, 'Gewinne 8 Ranglistenspiele'), task('cup3', 'cupn', 3, 250, 'Spiele 3 Turniere'), task('cupr3', 'cupr', 3, 300, 'Gewinne 3 Turniermatches'),
];
/** Bonus, sobald alle Aufgaben eines Tages oder einer Woche geschafft sind */
export const BONUS = { d: 50, w: 150, s: 0 };
const mod = (a, b) => ((a % b) + b) % b;
/** Aufgaben eines Zeitraums. kind: d Tag, w Woche, s Saison · k: Nummer des Tages oder der Woche */
export const tasksOf = (kind, k) => (kind === 'd' ? DAYS[mod(k * 3, DAYS.length)] : kind === 'w' ? WEEKLY[mod(k, WEEKLY.length)] : LONG);

/** Gegen denselben Gegner zählen am Tag nur so viele Matches für Aufgaben. Sonst könnten sich zwei Freunde alles gegenseitig zuspielen. */
export const REPEAT = 3;
/** Was ein Match zu den Aufgaben beiträgt. r wie bei applyResult (shared/progress.js), foes: heutige Gegner einschließlich dieses Matches. day: gilt nur für Tagesaufgaben, dort zählen auch Online-Matches gegen Bots. */
export function eventsOf(r, foes) {
  const none = why => ({ why, day: {}, all: {} }); if (r.left || (r.ff && r.sec < 60)) return none('short'); const near = r.bots ? 0 : Math.max(0, ...(r.foes || []).map(f => foes?.c[f] || 0)); if (near > REPEAT) return none('often');
  const st = r.st, duel = r.mode === 'duel', street = r.mode === 'street', e = { n: 1, g: Math.min(5, st.g || 0) }; if (duel) { e.duel = 1; e.sv = Math.min(5, st.sv || 0); } else { e.sh = Math.min(12, st.sh || 0); e.tk = Math.min(10, st.tk || 0); if (r.mode === '2') { e.m2 = 1; e.ps = Math.min(15, st.ps || 0); e.a = Math.min(5, st.a || 0); } } if (r.bots) return { why: 'bots', day: e, all: {} };
  const lead = r.sc[0] - r.sc[1], w = r.w && (!r.ff || lead > 0) ? 1 : 0, zero = w && !r.ff && !r.sc[1] ? 1 : 0, hat = !duel && !street && st.g >= 3 ? 1 : 0, big = w && !r.ff && !duel && !street && lead >= 3 ? 1 : 0;      // geschenkte Siege nach einer Aufgabe zählen nur bei Führung
  Object.assign(e, { w, zero, hat, big, show: zero || hat || big ? 1 : 0, fresh: near <= 1 ? 1 : 0, rk: r.rk ? 1 : 0, rw: r.rk && w ? 1 : 0 }); return { why: '', day: e, all: e };
}
const KEYS = ['n', 'g', 'duel', 'sv', 'sh', 'tk', 'm2', 'ps', 'a', 'w', 'zero', 'hat', 'big', 'show', 'fresh', 'rk', 'rw', 'days', 'cupn', 'cupr'];

// ---------- Stand im Profil ----------
const term = k => ({ k, c: {}, done: [] }), blank = n => ({ n, xp: 0, day: -1, got: [], ...term(n), d: term(-1), w: term(-1e6) });
/** s: laufende Saison (n Nummer, xp, got abgeholte Stufen, c Zähler, done erledigte Aufgaben, d/w dasselbe für Tag und Woche, day zuletzt gespielter Tag) · past: frühere Saisons · own: Sammlung für immer, Schlüssel -> Zeitpunkt */
export const emptySeason = () => ({ s: blank(0), past: [], own: {} });
const int = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : lo), list = (v, ok) => (Array.isArray(v) ? [...new Set(v)].filter(ok) : []);
export function cleanSeason(raw) {
  const o = emptySeason(), s = raw?.s, named = v => typeof v === 'string' && /^[a-z0-9*]{1,8}$/.test(v), part = (v, lo) => ({ k: int(v?.k, lo, 1e6), c: Object.fromEntries(KEYS.filter(k => v?.c?.[k] > 0).map(k => [k, int(v.c[k], 0, 1e6)])), done: list(v?.done, named).slice(0, 20) });
  if (s && typeof s === 'object') o.s = { ...part(s, 0), n: int(s.n, 0, 999), xp: int(s.xp, 0, 1e7), day: int(s.day, -1, 1e6), got: list(s.got, k => Number.isInteger(k) && k > 0 && k <= STEPS), d: part(s.d, -1), w: part(s.w, -1e6) }; o.s.k = o.s.n;
  if (Array.isArray(raw?.past)) o.past = raw.past.filter(q => Number.isInteger(q?.n) && q.n > 0).slice(0, 60).map(q => ({ n: int(q.n, 1, 999), xp: int(q.xp, 0, 1e7), done: int(q.done, 0, 1e4) }));
  if (raw?.own && typeof raw.own === 'object') for (const [k, t] of Object.entries(raw.own)) if (real(k) && Number.isFinite(t)) o.own[k] = t;
  return o;
}
const give = (p, n, step, t) => { const k = keyOf(passOf(n)[step - 1]); p.own[k] ??= t; return k; };

/** Zeit weiterdrehen: neuer Tag, neue Woche, neue Saison. Zurück geht es nie. Beim Wechsel der Saison kommen erreichte, aber nicht abgeholte Belohnungen in die Sammlung, der Rest wandert ins Archiv. Stufe, Statistik und Rang bleiben unberührt.
 *  Rechnet nur mit den Grenzen des Kalenders, deshalb ergibt es immer dasselbe, egal wann es läuft. Liefert true, wenn eine Saison zu Ende ging. */
export function roll(p, t) {
  const c = calendar(t); let s = p.s, ended = false;
  if (c.n > s.n) { if (s.n && s.xp) { const end = calendar(EPOCH + (s.n - 1) * LENGTH).to; for (let i = 1; i <= stepOf(s.xp); i++) if (!s.got.includes(i)) give(p, s.n, i, end); p.past.unshift({ n: s.n, xp: s.xp, done: s.done.length }); p.past.length = Math.min(60, p.past.length); } ended = s.n > 0; s = p.s = blank(c.n); }
  if (c.day > s.d.k) s.d = term(c.day); if (c.week > s.w.k) s.w = term(c.week); return ended;
}

/** Eine frische Buchung für die Saison zählen. last: Ergebnis von applyResult oder applyCup, wird um s ergänzt: { n, xp: samt Aufgaben, done: [[Zeitraum, Aufgabe, XP]], step: [vorher, nachher], why }. Ruft nur server/profiles.js auf, genau einmal je Buchung. */
export function advance(p, r, last) {
  const c = calendar(r.t), cup = last.cup === 1; roll(p, r.t); const s = p.s;
  if (c.n < s.n) {                                                        // Match der vorigen Saison, das erst nach dem Wechsel gebucht wird (Absturz genau um Mitternacht)
    const q = p.past.find(e => e.n === c.n); if (!q) { if (last.xp) p.past.push({ n: c.n, xp: last.xp, done: 0 }); p.past.sort((a, b) => b.n - a.n); } else q.xp += last.xp; for (let i = 1; i <= stepOf(q?.xp ?? last.xp); i++) give(p, c.n, i, c.to); return last.s = { n: c.n, xp: last.xp, done: [], step: [0, 0], why: 'late' };
  }
  const e = cup ? { why: '', day: {}, all: r.fair ? { cupn: 1, cupr: r.wins } : {} } : eventsOf(r, p.foes), done = [], from = stepOf(s.xp); let extra = 0;
  if (e.all.n && c.day > s.day) { e.all = { ...e.all, days: 1 }; s.day = c.day; }
  for (const [kind, o, k, ev] of [['d', s.d, c.day, e.day], ['w', s.w, c.week, e.all], ['s', s, c.n, e.all]]) {
    if (o.k !== k) continue; for (const q in ev) if (ev[q]) o.c[q] = (o.c[q] || 0) + ev[q]; const l = tasksOf(kind, k), win = (id, xp) => { o.done.push(id); done.push([kind, id, xp]); extra += xp; };
    for (const q of l) if (!o.done.includes(q.id) && (o.c[q.key] || 0) >= q.need) win(q.id, q.xp); if (BONUS[kind] && !o.done.includes('*') && l.every(q => o.done.includes(q.id))) win('*', BONUS[kind]);
  }
  p.xp += extra; s.xp += last.xp + extra; last.lv[1] = levelOf(p.xp).lv; return last.s = { n: s.n, xp: last.xp + extra, done, step: [from, stepOf(s.xp)], why: e.why };
}

/** Belohnungen abholen. step: Nummer der Stufe oder 'all'. Liefert die neu abgeholten Stufen: Was nicht erreicht oder schon abgeholt ist, fehlt darin. */
export function take(p, step, t) {
  roll(p, t); const s = p.s, top = stepOf(s.xp), want = step === 'all' ? Array.from({ length: top }, (_, i) => i + 1) : Number.isInteger(step) && step > 0 && step <= top ? [step] : [], l = want.filter(i => !s.got.includes(i));
  for (const i of l) { s.got.push(i); give(p, s.n, i, t); } return l;
}
/** Wie viele Belohnungen liegen bereit? */
export const waiting = s => stepOf(s.xp) - s.got.length;
