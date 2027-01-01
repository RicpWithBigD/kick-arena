// Fair Play: Listen für Meldungen und Maßnahmen (Browser und Server) und die Prüfung der Eingaben im Match (nur Server).
// Listen nur hinten erweitern oder über neue Kennungen: Sie stehen in gespeicherten Meldungen.

/** Auswahl im Meldefenster: [Nummer in WHYS (shared/chat.js), Überschrift, Erklärung] */
export const REASONS = [
  [6, 'Cheating', 'Unmögliche Aktionen oder manipuliertes Spiel'], [7, 'Matchmanipulation', 'Absichtlich verlieren, Absprachen, Punkte verschieben'], [0, 'Beleidigung oder Belästigung', 'Verletzende oder aufdringliche Nachrichten'],
  [1, 'Drohung', 'Jemand kündigt an, dir oder anderen zu schaden'], [2, 'Spam oder Werbung', 'Ständige Wiederholungen, Links, Werbung'], [4, 'Unangemessener Name', 'Beleidigender oder irreführender Spielername'], [5, 'Sonstiges Fehlverhalten', 'Etwas anderes, bitte kurz beschreiben'],
];
export const MAX_NOTE = 200;

/** Maßnahmen der Moderation. span: hat eine Dauer · stops: was gesperrt ist */
export const MARKS = {
  warn: { name: 'Verwarnung', stops: [] }, chat: { name: 'Chatsperre', span: 1, stops: ['chat'], text: 'Du kannst gerade keine Nachrichten schreiben' }, play: { name: 'Spielbeschränkung', span: 1, stops: ['play'], text: 'Rangliste, Schnellsuche und Turniere sind für dich gesperrt' },
  ban: { name: 'Temporäre Sperre', span: 1, stops: ['chat', 'play', 'all'], text: 'Online-Spiel und Chat sind für dich gesperrt' }, perm: { name: 'Dauerhafte Sperre', stops: ['chat', 'play', 'all'], text: 'Online-Spiel und Chat sind für dich dauerhaft gesperrt' }, name: { name: 'Name gesperrt', stops: [], text: 'Bitte wähle einen anderen Namen' },
};
const H = 36e5;
export const SPANS = [[H, '1 Stunde'], [24 * H, '1 Tag'], [72 * H, '3 Tage'], [168 * H, '7 Tage'], [720 * H, '30 Tage']];
/** Restzeit in Worten, unabhängig von der Uhr und Zeitzone des Geräts */
export function leftText(ms) { const m = Math.max(1, Math.ceil(ms / 6e4)), h = Math.round(m / 60), d = Math.round(h / 24); return m < 60 ? `noch ${m} ${m === 1 ? 'Minute' : 'Minuten'}` : h < 48 ? `noch ${h} ${h === 1 ? 'Stunde' : 'Stunden'}` : `noch ${d} Tage`; }

/** Auffälligkeiten, die der Server selbst bemerkt. Sie bestrafen nie, sondern landen zur Prüfung bei der Moderation. */
export const SIGNS = { cheat: 'Manipulierte Eingaben im Match', deal: 'Mögliche Absprache in der Rangliste', flood: 'Nachrichtenflut an den Server', guess: 'Viele falsche Codes ausprobiert', evade: 'Neues Profil am Anschluss eines gesperrten Spielers', away: 'Verbindung im Ranglistenspiel immer wieder getrennt', login: 'Fehlgeschlagene Anmeldung bei der Moderation' };

// ---------- Eingaben im Match ----------
const FULL = 54, PASS_FULL = 42, SLACK = 0.15, CREDIT = 120;      // FULL, PASS_FULL: Takte bis zur vollen Schusskraft (0,9 s) und Passstärke (0,7 s, client/input.js) · CREDIT: so viele Takte darf jemand nach einem Aussetzer nachliefern
/** Beobachtung eines Spielers. Zählt nur, was ein unverändertes Spiel nie schickt: jump mehr Zeit als vergangen ist · power Schuss stärker als aufgeladen · view Bild aus der Zukunft · form Werte außerhalb des Erlaubten. gaps: Aussetzer der Leitung, zur Entlastung */
export const createWatch = () => ({ jump: 0, power: 0, view: 0, form: 0, gaps: 0, shots: 0, on: 0, act: 0, n: -1, credit: 60, sh: 0, pw: 1, from: 0, at: 0, vt: 0, ps: 0, pp: 1, pfrom: 0, pat: 0 });
/** Neue Verbindung: Die Zählung der Eingaben beginnt von vorn, die Beobachtungen bleiben. */
export const resumeWatch = w => Object.assign(w, { n: -1, credit: 60, sh: 0, pw: 1, vt: 0, ps: 0, pp: 1 });

const odd = r => { const num = v => v === undefined || (typeof v === 'number' && Number.isFinite(v)); return !r || typeof r !== 'object' || !['x', 'z', 'pw', 'tx', 'ty', 'tz', 'n', 'vt', 'sh', 'p', 't', 'k', 'hp', 'pp'].every(k => num(r[k])) || Math.hypot(r.x || 0, r.z || 0) > 1.1 || r.pw > 1.01 || r.pw < 0 || Math.abs(r.pp || 0) > 1.01; };
/** Eingabe prüfen und auf das begrenzen, was möglich ist. i: bereits gesäubert (cleanInput), raw: wie empfangen, time: Spielzeit.
 *  Schusskraft: Aufladen dauert. Mehr Kraft, als seit dem letzten Schuss Zeit war, gibt es nicht. Gezählt wird großzügig: Es gilt die Zeit des Browsers oder die des Servers, je nachdem, welche mehr erlaubt. */
export function inspect(w, i, raw, time) {
  const act = i.sh + i.p + i.t + i.k + i.hp; if (i.x || i.z) w.on++; if (act > w.act) w.on += 60; w.act = act;      // on: wie viel jemand überhaupt gesteuert hat
  if (odd(raw)) w.form++; if (w.n < 0) { w.n = i.n; w.from = i.n - FULL; w.pfrom = i.n - PASS_FULL; w.at = w.pat = time - 1; }
  w.credit -= i.n - w.n; w.n = i.n; if (w.credit < 0) { w.jump++; w.from -= w.credit; w.pfrom -= w.credit; w.credit = 0; }      // Zeit, die es nicht gab, lädt auch keinen Schuss auf
  if (i.sh > w.sh) { const most = Math.max(0.2, SLACK + Math.max(i.n - w.from, (time - w.at) * 60) / FULL); w.shots++; if (i.pw > most) { w.power++; i.pw = most; } Object.assign(w, { sh: i.sh, pw: i.pw, from: i.n, at: time }); } else i.pw = Math.min(i.pw, w.pw);
  if (i.p + i.hp > w.ps) { const most = Math.max(0.2, SLACK + Math.max(i.n - w.pfrom, (time - w.pat) * 60) / PASS_FULL); if (i.pp > most) { w.power++; i.pp = most; } Object.assign(w, { ps: i.p + i.hp, pp: i.pp, pfrom: i.n, pat: time }); } else i.pp = Math.min(i.pp, w.pp);      // Passstärke genauso
  if (i.vt > time + 1.2) w.view++; if (i.vt) i.vt = w.vt = Math.max(w.vt, Math.min(i.vt, time)); return i;      // die gezeigte Zeit läuft nur vorwärts: Niemand sucht sich für eine Grätsche den günstigsten Moment aus
}
/** Einmal je Takt: Guthaben wächst minimal schneller als die Zeit, damit Aussetzer des Servers niemandem angelastet werden. */
export const refill = w => { w.credit = Math.min(CREDIT, w.credit + 1.05); };
/** Reicht das für einen Hinweis an die Moderation? Mindestens zwei unabhängige Anzeichen oder ein sehr deutliches. */
export function suspect(w) { const l = [w.jump >= 3, w.power >= 2, w.view >= 30, w.form >= 30].filter(Boolean).length; return l > 1 || w.power >= 8 || w.jump >= 20 || w.form >= 300; }
