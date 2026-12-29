// Shop: was es zu kaufen gibt und wofür es Münzen gibt. Reine Rechnung ohne Uhr und ohne Zufall.
// Münzen gibt es nur im Spiel. Man kann sie nicht mit Geld kaufen, nicht verschenken und nicht tauschen. Alles hier ist nur Aussehen.
// Gekauftes landet in derselben Sammlung (own) wie die Belohnungen der Saison (shared/season.js): Schlüssel "Art:Nummer" -> Zeitpunkt. Es gibt kein zweites Inventar.
// Der Browser schickt nur den Schlüssel und den Preis, den er angezeigt hat. Preis, Guthaben und Besitz bestimmt allein der Server (server/profiles.js, buy).

/** Seltenheit und üblicher Preis */
export const RARE = ['', 'Gewöhnlich', 'Selten', 'Episch', 'Legendär'], PRICE = [0, 150, 350, 700, 1400];
/** kind, i: Art und Platz in der Liste (shared/roster.js, shared/kits.js) · rare: Seltenheit · cost: Preis in Münzen · ach: gibt es nur für diesen Erfolg (shared/progress.js), dann ohne Preis */
const ware = (kind, i, rare, text, more) => ({ id: `${kind}:${i}`, kind, i, rare, cost: PRICE[rare], text, ...more }), won = ach => ({ ach, cost: 0 });
/** Reihenfolge = Reihenfolge im Shop. Neues überall möglich, aber nie einen Eintrag entfernen: Wer ihn besitzt, würde ihn verlieren. Vergeben sind nur Plätze, die in keiner Saison stecken (Test vorhanden). */
export const SHOP = [
  ware('kit', 15, 3, 'Ein Schweif aus Licht zieht quer über die Brust.'), ware('kit', 16, 2, 'Kleine Quadrate lösen sich zum Saum hin auf.'), ware('kit', 17, 1, 'Schlicht und klassisch: ein breiter Ring um die Brust.'), ware('kit', 18, 4, 'Grüne und violette Bänder wie am Nachthimmel im Norden.'), ware('kit', 19, 3, 'Schwarzer Stein mit goldenen Splittern.'),
  ware('boots', 20, 2, 'Breiter Riegel über dem Spann statt langer Schnürung.'), ware('boots', 21, 2, 'Derselbe Schuh in kräftigem Korallenrot.'), ware('boots', 22, 3, 'Ein Käfig aus Rippen hält den Fuß, darunter weicher Strick.'), ware('boots', 23, 3, 'Schwarzer Käfigschuh mit violetten Rippen.'), ware('boots', 24, 4, 'Goldener Riegelschuh. Nur wer ein Turnier gewinnt, darf ihn tragen.', won('cupw')), ware('boots', 25, 1, 'Lederschuh in hellem Mintgrün.'),
  ware('face', 1, 2, 'Leichte Sportbrille mit klaren Gläsern und Halteband.'), ware('face', 2, 3, 'Weiße Sportbrille mit bernsteinfarbenen Gläsern gegen das Flutlicht.'), ware('face', 3, 3, 'Schutzmaske aus schwarzem Karbon, angepasst an dein Gesicht.'), ware('face', 4, 4, 'Dieselbe Maske, ganz in Gold.'),
  ware('neck', 1, 1, 'Warmer Schlauchschal in Nachtblau.'), ware('neck', 2, 2, 'Schlauchschal, der immer zu deinem Trikot passt.'),
  ware('limb', 1, 1, 'Dünne schwarze Handschuhe für kalte Abende.'), ware('limb', 2, 1, 'Bandagen für beide Knie.'), ware('limb', 3, 2, 'Eng anliegender Ärmel am linken Arm.'),
  ware('hair', 16, 2, 'Raspelkurz mit einrasierten Blitzen an den Seiten.'), ware('hair', 17, 3, 'Vorne kurz, hinten lang.'), ware('hair', 18, 2, 'Seiten kurz, oben zum Knoten gebunden.'), ware('tint', 13, 1, 'Leuchtet auch in der letzten Reihe.'), ware('tint', 14, 1, 'Sanftes Rosa.'),
  ware('cheer', 11, 1, 'Hand ans Ohr: Ist da jemand?'), ware('cheer', 12, 2, 'Eckige Bewegungen wie eine Maschine. Belohnung für fleißiges Training.', won('bots10')), ware('cheer', 13, 2, 'Auf ein Knie, Blick und Hände zum Himmel.'), ware('cheer', 14, 3, 'Ein Solo auf der unsichtbaren Gitarre.'),
  ware('ava', 11, 1, 'Der König der Kurve.'), ware('ava', 12, 1, 'Ruhig, stark, schwer zu überwinden.'), ware('ava', 13, 2, 'Unterwegs mit vollem Tempo.'), ware('ava', 14, 3, 'Drache mit glühenden Augen.'),
  ware('frame', 5, 1, 'Kühler Ring aus Eis.'), ware('frame', 6, 2, 'Leuchtet in Pink und Türkis.'), ware('frame', 7, 3, 'Goldener Kranz für alle, die den Rang Gold erreicht haben.', won('tier2')),
  ware('emblem', 5, 2, 'Eine Krone neben deinem Namen.'), ware('emblem', 6, 1, 'Ein Stern für den Anfang.'), ware('emblem', 7, 3, 'Das Zeichen der Torjäger. Gibt es für 50 Tore.', won('goal50')),
];
export const WARE = new Map(SHOP.map(w => [w.id, w]));

// ---------- Münzen ----------
/** Startguthaben, reicht für ein erstes Teil. Obergrenze je Tag für Matches, davon höchstens BOTS aus Matches gegen Bots. Aufgaben, Stufen und Turniere zählen extra: Sie sind von selbst begrenzt. */
export const START = 150, DAILY = 150, BOTS = 20, LOG = 30;
export const PAY = { match: 10, win: 8, goal: 1, goals: 4, bots: 4, d: 10, w: 35, s: 60, dayAll: 15, weekAll: 40, level: 20 };
const dayOf = t => Math.floor(t / 864e5);
/** b: Guthaben · in, out: insgesamt verdient und ausgegeben, b ist immer in - out · d, n, m: Tag, Münzen aus Matches an diesem Tag, davon gegen Bots · log: letzte Bewegungen [Zeit, Betrag, Grund], Grund: m Match, c Turnier, t Training, l Karriere, sonst der gekaufte Schlüssel */
export const emptyCoins = () => ({ coins: { b: START, in: START, out: 0, d: 0, n: 0, m: 0, log: [] } });
const int = (v, hi = 1e9) => (Number.isFinite(v) ? Math.min(hi, Math.max(0, Math.round(v))) : 0);
/** Gespeicherten Stand prüfen. Ein Profil ohne Münzen (von früher) bekommt das Startguthaben. */
export function cleanCoins(raw) {
  const o = emptyCoins(), v = raw?.coins; if (!v || typeof v !== 'object') return o; const c = o.coins; c.in = int(v.in); c.out = Math.min(c.in, int(v.out)); c.b = c.in - c.out; c.d = int(v.d, 1e6); c.n = int(v.n, DAILY); c.m = int(v.m, BOTS);
  if (Array.isArray(v.log)) c.log = v.log.filter(l => Array.isArray(l) && Number.isFinite(l[0]) && Number.isInteger(l[1]) && typeof l[2] === 'string').slice(0, LOG).map(l => [l[0], l[1], l[2].slice(0, 16)]); return o;
}
const move = (c, t, n, why) => { if (n > 0) c.in += n; else c.out -= n; c.b = c.in - c.out; c.log.unshift([t, n, why]); c.log.length = Math.min(LOG, c.log.length); };

/** Münzen für ein Match ohne Tagesgrenze: [Text, Münzen]. r wie bei applyResult (shared/progress.js). Wer aufgibt, bekommt nichts; geschenkte Blitzsiege auch nicht. Immer derselbe Gegner bringt erst die Hälfte und dann nichts mehr (xk). */
export function matchPay(r) {
  if (r.left || (r.ff && r.sec < 60)) return []; if (r.bots) return [['Match gegen Bots', PAY.bots]]; const k = r.xk ?? 1, g = Math.min(PAY.goals, r.st?.g || 0) * PAY.goal, l = [['Match beendet', PAY.match], ['Sieg', r.w ? PAY.win : 0], [g === 1 ? '1 Tor' : 'Tore', g]].filter(q => q[1]), sum = l.reduce((s, q) => s + q[1], 0), cut = (k < 0.5 ? 0 : Math.round(sum * k)) - sum;
  return cut ? [...l, ['Oft derselbe Gegner', cut]] : l;
}
/** Münzen für ein Turnier. Bekommt es keine Zusatz-XP (why), gibt es auch keine Münzen. */
export const cupPay = (r, why) => (why ? [] : [['Turnier gespielt', 15], [r.wins === 1 ? '1 Runde überstanden' : `${r.wins} Runden überstanden`, r.wins * 10], ['Finale erreicht', r.final ? 20 : 0], ['Turniersieg', r.won ? 60 : 0]].filter(q => q[1]));
/** Eine frische Buchung in Münzen auszahlen. last: Ergebnis von applyResult oder applyCup, schon um die Saison ergänzt (advance). Wird um c ergänzt: { n, parts, b }. Ruft nur server/profiles.js auf, genau einmal je Buchung. */
export function pay(p, r, last) {
  const c = p.coins, cup = last.cup === 1, l = cup ? cupPay(r, last.why) : matchPay(r), day = dayOf(r.t), sum = q => q.reduce((s, e) => s + e[1], 0); if (day > c.d) Object.assign(c, { d: day, n: 0, m: 0 });
  if (!cup) { const want = sum(l), room = Math.min(DAILY - c.n, r.bots ? BOTS - c.m : DAILY), get = Math.max(0, Math.min(want, room)); if (get < want) l.push(['Tagesgrenze erreicht', get - want]); c.n += get; if (r.bots) c.m += get; }
  const done = last.s?.done || [], jobs = done.reduce((s, [kind, id]) => s + (id === '*' ? (kind === 'd' ? PAY.dayAll : PAY.weekAll) : PAY[kind]), 0), up = last.lv[1] - last.lv[0]; if (jobs) l.push([done.length > 1 ? `${done.length} Aufgaben` : 'Aufgabe', jobs]); if (up > 0) l.push([up > 1 ? `${up} neue Stufen` : 'Neue Stufe', up * PAY.level]);
  const n = sum(l); if (n) move(c, r.t, n, cup ? 'c' : 'm'); return last.c = { n, parts: l, b: c.b };
}

/** Münzen für neu erreichte Medaillen im Training. up: dabei gewonnene Stufen. */
export function payTraining(p, t, n, up, why = 't') { const sum = n + up * PAY.level; if (sum) move(p.coins, t, sum, why); return sum; }
/** Münzen für Saisonziele der Karriere */
export const payCareer = (p, t, n, up) => payTraining(p, t, n, up, 'l');

/** Belohnungen für Erfolge in die Sammlung legen. Mehrfach aufgerufen ändert sich nichts. Liefert die neuen Schlüssel. */
export function award(p) { const out = []; for (const w of SHOP) if (w.ach && p.ach[w.ach] && !p.own[w.id]) { p.own[w.id] = p.ach[w.ach]; out.push(w.id); } return out; }

/** Kaufen: alles oder nichts, ohne Zwischenstand. seen: Preis, den der Käufer gesehen hat. Liefert '' oder den Grund, warum nichts geschah. */
export function buy(p, id, seen, t) {
  const w = typeof id === 'string' ? WARE.get(id) : null; if (!w) return 'none'; if (p.own[id]) return 'own'; if (w.ach) return 'ach'; if (seen !== w.cost) return 'price'; if (!(p.coins.b >= w.cost)) return 'poor';
  p.own[id] = t; move(p.coins, t, -w.cost, id); return '';
}
export const NO = { none: 'Diesen Gegenstand gibt es nicht', own: 'Das gehört dir schon', ach: 'Das gibt es nur als Belohnung für einen Erfolg', price: 'Der Preis hat sich geändert. Bitte sieh noch einmal nach.', poor: 'Dafür reichen deine Münzen noch nicht' };
