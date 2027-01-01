// Training: Katalog der Übungen, Medaillen, Aufzeichnung eines Durchlaufs und die Regeln für Bestwerte und Belohnung (reine Rechnung).
// Den Ablauf im Spiel macht shared/drill.js. Kennungen nie ändern oder wiederverwenden: Sie stehen in gespeicherten Profilen.
import { L, clamp } from './core.js';
import { cleanInput, emptyInput } from './player.js';

export const MEDALS = ['', 'Bronze', 'Silber', 'Gold'], RATINGS = ['Leicht', 'Mittel', 'Schwer'];
export const CATS = [['schuss', 'Schuss'], ['pass', 'Pass'], ['drib', 'Dribbling'], ['frei', 'Freistoß'], ['elf', 'Elfmeter'], ['tor', 'Torwart']];

/** Zielfelder im Tor: [z, y, Radius] */
export const ZONES = [[-2.7, 0.75, 0.75], [2.7, 0.75, 0.75], [-2.7, 1.65, 0.75], [2.7, 1.65, 0.75]];
const ab = (list, zones) => list.map(([x, z], n) => ({ b: [x, z], z: zones ? zones[n % zones.length] : -1 }));
const both = l => l.flatMap(([x, z]) => [[x, z], [x, -z]]);

/**
 * kind: Ablauf in shared/drill.js · level: 0 leicht bis 2 schwer · of: Versuche · time: Sekunden (statt Versuchen) · medals: Punkte für Bronze, Silber, Gold
 * tasks: feste Aufgaben, nur die Reihenfolge wechselt. Damit ist jeder Durchlauf gleich schwer. ease: spätere Reaktion des Torwarts in Sekunden (bei Freistößen wie im Freistoß-Duell)
 */
export const DRILLS = [
  { id: 'schuss1', cat: 'schuss', kind: 'shot', level: 0, name: 'Zielschießen', text: 'Triff das leuchtende Zielfeld.', how: 'Zehn Bälle, kein Torwart. Je näher an der Mitte des Feldes und je härter, desto mehr Punkte.', keeper: 0, medals: [600, 1000, 1350],
    tasks: ab([[17, 0], [17, 4], [17, -4], [15, 6], [15, -6], [19, 2], [19, -2], [14, 0], [16, 5], [16, -5]], [0, 1, 2, 3, 0, 1, 2, 3, 1, 0]) },
  { id: 'schuss2', cat: 'schuss', kind: 'shot', level: 1, name: 'Winkel und Weite', text: 'Überwinde den Torwart aus jeder Lage.', how: 'Zehn Bälle aus verschiedenen Winkeln und Entfernungen. Tore dicht am Pfosten und harte Schüsse bringen mehr.', keeper: 1, medals: [300, 600, 950],
    tasks: ab([...both([[21, 8], [18, 5], [13, 9], [11, 3]]), [16, 0], [9, 0]]) },
  { id: 'schuss3', cat: 'schuss', kind: 'shot', level: 2, name: 'Eckenjäger', text: 'So viele Zielfelder wie möglich in 60 Sekunden.', how: 'Nach jedem Schuss liegt sofort der nächste Ball bereit und ein anderes Feld leuchtet auf.', keeper: 0, time: 60, medals: [900, 1500, 2200],
    tasks: ab([[17, -4], [17, 0], [17, 4], [17, 0], [17, -4], [17, 4]], [0, 3, 2, 1]) },
  { id: 'pass1', cat: 'pass', kind: 'gate', level: 0, name: 'Kurzpass', text: 'Spiele den Ball durch das leuchtende Hütchentor.', how: 'Zwölf Pässe. Halte „Pass“, bis die Kraft zur Entfernung passt. Zählt: mittig durch das Tor und schnell reagiert.', medals: [1300, 1750, 2000], from: [-6, 0],
    tasks: [-66, -40, -14, 14, 40, 66, -53, -27, 0, 27, 53, 0].map((a, n) => ({ g: [a * Math.PI / 180, n % 3 === 0 ? 7 : n % 3 === 1 ? 9 : 11] })) },
  { id: 'pass2', cat: 'pass', kind: 'mate', level: 1, name: 'Lange Bälle', text: 'Finde den markierten Mitspieler in der Ferne.', how: 'Zehn weite Pässe über 22 bis 27 Meter. Dafür „Pass“ länger halten, der Strich im Balken zeigt die passende Kraft. Nur der markierte Mitspieler zählt, schnelle Entscheidungen bringen mehr.', bots: 4, medals: [900, 1200, 1350], from: [-14, 0],
    mates: [[5, -14], [10, -5], [12, 5], [4, 13]], tasks: [0, 1, 2, 3, 0, 1, 2, 3, 1, 2].map(q => ({ q })) },
  { id: 'pass3', cat: 'pass', kind: 'mate', level: 2, name: 'In den Lauf', text: 'Passe zwischen den Übungspuppen in den Lauf.', how: 'Zehn Pässe auf laufende Mitspieler. Warte auf die Lücke, aber nicht zu lange.', bots: 2, runs: 1, medals: [400, 750, 1050], from: [-13, 0],
    mates: [[2, -9], [10, 9]], wall: [-8.8, -4.4, 0, 4.4, 8.8].map(z => [-3, z]), tasks: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1].map(q => ({ q })) },
  { id: 'drib1', cat: 'drib', kind: 'run', level: 0, name: 'Slalom', text: 'Mit Ball im Slalom durch die Stangen.', how: 'Durch jedes leuchtende Tor, auf Zeit. Jedes berührte Hütchen kostet eine Sekunde.', par: 8, medals: [550, 800, 1000], from: [-17, 0],
    gates: [...Array(8)].map((_, i) => [-12 + i * 3, 0, -12 + i * 3, i % 2 ? -2.8 : 2.8]).concat([[13, -2.4, 13, 2.4]]) },
  { id: 'drib2', cat: 'drib', kind: 'run', level: 1, name: 'Richtungswechsel', text: 'Enge Haken von Tor zu Tor.', how: 'Die Tore liegen weit auseinander. Bremse rechtzeitig ab und halte den Ball am Fuß.', par: 17, medals: [550, 800, 1000], from: [-20, 0],
    path: [[-15, -5], [-9, 5], [-5, -6], [1, 6], [-3, 11], [7, 10], [11, 0], [5, -8], [13, -11]] },
  { id: 'drib3', cat: 'drib', kind: 'run', level: 2, name: 'Parcours mit Abschluss', text: 'Erst der Parcours, dann das Tor.', how: 'Die Uhr stoppt erst, wenn der Ball im Netz liegt. Ein Fehlschuss kostet zwei Sekunden.', par: 15, shoot: 1, medals: [550, 800, 1000], from: [-20, 5],
    path: [[-15, 0], [-10, -6], [-5, 0], [-9, 7], [-1, 9], [4, 2], [1, -6], [9, -5], [14, 1]] },
  { id: 'frei1', cat: 'frei', kind: 'free', ease: 0.12, level: 0, name: 'Zentral vor dem Tor', text: 'Über oder neben der Mauer ins Tor.', how: 'Sechs Freistöße, Mauer mit drei Mann, Torwart im Tor. Je näher am Pfosten, desto mehr Punkte.', keeper: 1, men: 3, medals: [160, 330, 550], tasks: ab([[12, 0], [13, 3], [13, -3], [11, 1.5], [11, -1.5], [14, 0]]) },
  { id: 'frei2', cat: 'frei', kind: 'free', ease: 0.12, level: 1, name: 'In den Winkel', text: 'Triff das leuchtende obere Feld.', how: 'Sechs Freistöße, Mauer mit vier Mann. Das Zielfeld bringt am meisten, ein anderes Tor zählt weniger.', keeper: 1, men: 4, medals: [140, 320, 520], tasks: ab([[13, 4], [13, -4], [12, 0], [12, 2], [10, 5], [10, -5]], [2, 3, 3, 2, 2, 3]) },
  { id: 'frei3', cat: 'frei', kind: 'free', ease: 0.12, level: 2, name: 'Kunstschütze', text: 'Schwierige Lagen, große Mauer.', how: 'Acht Freistöße von außen und aus der Ferne gegen fünf Mann. Effet hilft um die Mauer.', keeper: 1, men: 5, medals: [160, 450, 750], tasks: ab([...both([[14, 9], [8, 4], [11, 7]]), [6, 0], [9, 0]]) },
  { id: 'elf1', cat: 'elf', kind: 'pen', level: 0, name: 'Fünf vom Punkt', text: 'Fünf Elfmeter gegen den Torwart.', how: 'Platzierte und harte Schüsse bringen Zusatzpunkte.', keeper: 1, medals: [250, 450, 620], tasks: ab(Array(5).fill([L - 7, 0])) },
  { id: 'elf2', cat: 'elf', kind: 'pen', level: 1, name: 'Mit Ansage', text: 'Verwandle in die angesagte Ecke.', how: 'Acht Elfmeter. Das leuchtende Feld ist Pflicht, sonst gibt es nur einen kleinen Teil der Punkte.', keeper: 1, medals: [350, 650, 900], tasks: ab(Array(8).fill([L - 7, 0]), [0, 1, 2, 3]) },
  { id: 'elf3', cat: 'elf', kind: 'save', level: 2, name: 'Elfmeterkiller', text: 'Du stehst im Tor. Halte, was geht.', how: 'Sechs Elfmeter gegen dich. Achte darauf, wohin sich der Schütze kurz vor dem Schuss dreht.', bots: 1, stand: 25, medals: [120, 300, 480],
    tasks: [[-2.5, 0.5], [2.5, 0.5], [-2.3, 1.4], [2.3, 1.4], [-1.2, 0.8], [1.2, 0.8]].map(to => ({ b: [L - 7, 0], to, pw: 0.35 })) },
  { id: 'tor1', cat: 'tor', kind: 'save', level: 0, name: 'Sicher fangen', text: 'Stell dich in die Flugbahn und fang den Ball.', how: 'Zehn ruhige Schüsse. Wer rechtzeitig steht statt zu hechten, bekommt Zusatzpunkte.', bots: 1, stand: 50, medals: [700, 1050, 1350],
    tasks: [[15, 0, -1.8, 0.8], [15, 0, 1.8, 0.8], [15, 5, -0.8, 1.1], [15, -5, 0.8, 1.1], [13, 3, 2, 1.3], [13, -3, -2, 1.3], [14, 7, 0, 0.7], [14, -7, 0, 0.7], [16, 2, -2.2, 0.9], [16, -2, 2.2, 0.9]].map(([x, z, a, y]) => ({ b: [x, z], to: [a, y], pw: 0.2 })) },
  { id: 'tor2', cat: 'tor', kind: 'save', level: 1, name: 'Nah und fern', text: 'Flach, hoch, nah und weit: Halte alles.', how: 'Zehn Schüsse aus wechselnden Winkeln. Nach vorn drücken heißt hoch hechten, nach hinten flach.', bots: 1, stand: 25, medals: [500, 800, 1050],
    tasks: [[8, 0, -2.6, 1.6, 0.6], [8, 0, 2.6, 1.6, 0.6], [16, 6, -2.4, 0.4, 0.4], [16, -6, 2.4, 0.4, 0.4], [20, 7, 1.6, 0.5, 0.25], [20, -7, -1.6, 0.5, 0.25], [19, 0, -1.7, 1.3, 0.2], [19, 0, 1.7, 1.3, 0.2], [5, 5, -2.7, 0.5, 0.7], [5, -5, 2.7, 0.5, 0.7]].map(([x, z, a, y, pw]) => ({ b: [x, z], to: [a, y], pw })) },
  { id: 'tor3', cat: 'tor', kind: 'save', level: 2, name: 'Dauerfeuer', text: 'Drei Schützen, kaum Pause.', how: 'Zwölf Schüsse in schneller Folge. Steh nach jeder Parade sofort wieder bereit.', bots: 3, fast: 1, stand: 25, medals: [500, 900, 1250],
    tasks: [[0, -2.3, 0.5], [1, 2.3, 0.5], [2, 0.9, 1.2], [0, 2.1, 1.4], [1, -2.1, 1.4], [2, -2.4, 0.6], [0, 0.4, 0.8], [1, -0.6, 0.6], [2, 2.4, 0.9], [0, -1.6, 1.5], [1, 1.6, 1.5], [2, -0.8, 0.5]].map(([q, a, y]) => ({ q, b: [[13, -7], [11, 0], [13, 7]][q], to: [a, y], pw: 0.38 })) },
];
/** Freies Training: ohne Punkte, Ende und Belohnung. Auswahl: keeper 0 kein, 1 träge, 2 normal, 3 stark · men 0 bis 5 · spot 0 offenes Spiel, sonst SPOTS · mate Mitspieler */
export const OPEN = { id: 'offen', cat: 'offen', kind: 'open', level: 0, name: 'Freies Training', text: 'Dribbeln, schießen, passen, ohne Zeitdruck.', how: 'Ein neuer Ball liegt auf Knopfdruck jederzeit bereit.' };
export const SPOTS = [['Offenes Spiel'], ['Zentral', 12, 0], ['Halblinks', 13, -6], ['Halbrechts', 13, 6], ['Außen links', 17, -11], ['Außen rechts', 17, 11], ['Weit weg', 5, 0], ['Elfmeter', L - 7, 0]];
export const KEEPERS = ['Kein Torwart', 'Träge', 'Normal', 'Stark'];
/** Themen im freien Training: Name und was man dabei ausprobieren kann. Bei einem Thema gelten Situation, Mauer und Mitspieler nicht. */
export const TASKS = [['Frei', ''], ['Passstärke', 'Drei Mitspieler, nah, mittel und weit: Halte den Pass passend lang'], ['Hohe Bälle', 'Der Trainer spielt dir hohe Bälle zu. Stell dich in den Ring und nimm sie an'], ['Techniken', 'Ein Gegner stellt sich dir in den Weg. Spiel ihn aus']];
/** Standorte der drei Mitspieler beim Thema Passstärke */
export const TARGETS = [[-4, -6], [5, 5], [17, -7]];
const whole = (v, max) => clamp(Math.floor(+v || 0), 0, max);
export const cleanOpen = o => ({ keeper: whole(o?.keeper ?? 2, 3), men: whole(o?.men, 5), spot: whole(o?.spot, SPOTS.length - 1), mate: o?.mate ? 1 : 0, task: whole(o?.task, TASKS.length - 1) });

export const drillOf = id => id === OPEN.id ? OPEN : DRILLS.find(d => d.id === id) || null;
export const triesOf = d => d.time || d.kind === 'run' ? 0 : d.tasks?.length || 0;
export const medalOf = (d, pts) => d.medals ? d.medals.filter(v => pts >= v).length : 0;
/** Aufstellung: Wer übt, steht immer an erster Stelle. Torwartübungen: selbst Team 1 im rechten Tor, Schützen Team 0. */
export function drillRoster(d, me, open = {}) {
  const save = d.kind === 'save', n = d.kind === 'open' ? (open.task ? [0, 3, 1, 1][open.task] : open.mate ? 1 : 0) : d.bots || 0;
  return [{ ...me, team: save ? 1 : 0, bot: 0 }, ...Array.from({ length: n }, (_, i) => ({ name: 'Trainer', team: d.kind === 'open' && open.task === 3 ? 1 : 0, bot: 1, n: i }))];
}

// ---------- Aufzeichnung ----------
// Der Browser zeichnet seine Eingaben auf, der Server spielt sie nach. Gerechnet wird auf beiden Seiten mit genau den gerundeten Werten.
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', NUM = new Map([...ABC].map((c, n) => [c, n]));
const num = (v, lo, hi) => { const n = Math.round((clamp(v, lo, hi) - lo) / (hi - lo) * 4095); return ABC[n >> 6] + ABC[n & 63]; }, back = (n, lo, hi) => lo + n / 4095 * (hi - lo);
export const MAX_TICKS = 60 * 240, MAX_TAPE = 6e4, CHUNK = 12000;
const KEYS = ['sh', 'p', 't', 'k', 'hp'], AIM = [['pp', -1, 1], ['pw', 0, 1], ['tx', -L - 4, L + 4], ['ty', 0, 8], ['tz', -22, 22]];

/** Aufzeichnung. put(Eingabe) liefert die gerundete Eingabe, mit der gespielt werden muss. */
export function createTape() {
  let out = '', last = '', run = 0, ticks = 0; const seen = { sh: 0, p: 0, t: 0, k: 0, hp: 0 }, now = emptyInput();
  const flush = () => { if (run) out += ABC[run] + last; run = 0; };
  return {
    put(raw) {
      const i = cleanInput(raw), hit = KEYS.map(k => i[k] > seen[k] ? 1 : 0); KEYS.forEach(k => { seen[k] = i[k]; });
      let s = ABC[Math.round(i.x * 31) + 31] + ABC[Math.round(i.z * 31) + 31] + ABC[i.s | i.rq << 1 | hit[0] << 2 | hit[1] << 3 | hit[2] << 4 | hit[3] << 5] + ABC[hit[4] | i.c << 1];
      if (hit[0] || hit[1] || hit[4]) s += ABC[i.fs + 1 | i.m << 2] + AIM.map(([k, lo, hi]) => num(i[k], lo, hi)).join('');
      if (s !== last || run === 63 || s.length > 4) { flush(); last = s; } run++; ticks++;
      return play(s, 0, now).i;
    },
    text() { flush(); last = ''; return out; }, get ticks() { return ticks; }, get size() { return out.length; },
  };
}
/** Eine Eingabe lesen. now merkt sich die Zähler. Liefert { i, at } oder null bei ungültigen Zeichen. */
function play(s, at, now) {
  const g = () => NUM.get(s[at++]) ?? NaN, two = () => g() * 64 + g(), x = (g() - 31) / 31, z = (g() - 31) / 31, f = g(), e = g(), i = { ...now, x, z, s: f & 1, rq: f >> 1 & 1, c: e >> 1 & 1, pw: 0, pp: -1, fs: 0, m: 0, tx: 0, ty: 0, tz: 0 };
  if (!(x <= 1 && z <= 1) || Number.isNaN(f) || !(e < 4)) return null;
  KEYS.forEach((k, n) => { if (n < 4 ? f >> n + 2 & 1 : e & 1) i[k] = ++now[k]; });
  if (f & 12 || e & 1) { const h = g(); i.fs = (h & 3) - 1; i.m = h >> 2 & 1; for (const [k, lo, hi] of AIM) i[k] = back(two(), lo, hi); if (Number.isNaN(h + i.pp + i.pw + i.tx + i.ty + i.tz) || i.fs > 1) return null; }
  return { i: cleanInput(i), at };
}
/** Aufzeichnung lesen: Liste aus [Takte, Eingabe] oder null, wenn etwas nicht stimmt. */
export function readTape(s) {
  if (typeof s !== 'string' || !s || s.length > MAX_TAPE) return null;
  const list = [], now = emptyInput(); let at = 0, ticks = 0;
  while (at < s.length) {
    const n = NUM.get(s[at]), r = n ? play(s, at + 1, now) : null; if (!r) return null;
    list.push([n, r.i]); at = r.at; if ((ticks += n) > MAX_TICKS) return null;
  }
  return { list, ticks };
}

// ---------- Bestwerte und Belohnung ----------
/** Einmal je Übung und Medaille, nie für Wiederholungen: Training kann keine Quelle für XP oder Münzen werden. */
export const REWARD = [{ xp: 0, coins: 0 }, { xp: 20, coins: 5 }, { xp: 30, coins: 10 }, { xp: 50, coins: 20 }];
/** Stand im Profil je Übung: [Bestwert, höchste Medaille, beendete Durchläufe, erfolgreiche Durchläufe (mit Medaille), Zeitpunkt des Bestwerts] */
export function cleanTraining(raw) {
  const out = {}; if (!raw || typeof raw !== 'object') return out;
  for (const d of DRILLS) { const e = raw[d.id]; if (!Array.isArray(e)) continue; const [best, medal, runs, wins, at] = e.map(v => clamp(Math.floor(+v || 0), 0, 1e14)); if (runs) out[d.id] = [Math.min(best, 1e5), Math.min(medal || 0, 3), Math.min(runs, 1e7), Math.min(wins || 0, runs), at || 0]; }
  return out;
}
/** Durchlauf eintragen. Liefert, was sich geändert hat, samt Belohnung für neu erreichte Medaillen. */
export function applyRun(tr, id, pts, now) {
  const d = drillOf(id); if (!d?.medals) return null;
  const old = tr[id] || [0, 0, 0, 0, 0], medal = medalOf(d, pts), best = pts > old[0]; let xp = 0, coins = 0;
  for (let k = old[1] + 1; k <= medal; k++) { xp += REWARD[k].xp; coins += REWARD[k].coins; }
  tr[id] = [Math.max(old[0], pts), Math.max(old[1], medal), old[2] + 1, old[3] + (medal ? 1 : 0), best ? now : old[4]];
  return { id, pts, medal, best: best ? 1 : 0, was: old[0], before: old[1], xp, coins };
}
/** Überblick: Medaillen je Stufe, beendete Übungen, Anteil am Ganzen (Gold überall = 100). */
export function overview(tr = {}) {
  const l = DRILLS.map(d => tr[d.id]?.[1] || 0);
  return { done: DRILLS.filter(d => tr[d.id]?.[2]).length, medals: [1, 2, 3].map(k => l.filter(m => m === k).length), with: l.filter(Boolean).length, wins: DRILLS.reduce((s, d) => s + (tr[d.id]?.[3] || 0), 0), percent: Math.floor(l.reduce((a, b) => a + b, 0) / (DRILLS.length * 3) * 100), of: DRILLS.length };
}
