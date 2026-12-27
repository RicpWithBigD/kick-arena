// Turniersimulation mit dem echten Servercode, aber ohne Netz und mit vorgestellter Uhr: viele Turniere mit Leuten, die zu spät kommen, abbrechen, aufgeben, wiederkommen, dazu Serverneustarts.
// Aufruf: npm run cupsim -- 300 [Startzahl]. Nach jedem Schritt werden die Regeln geprüft, bei einem Verstoß bricht das Programm ab. Kein Ersatz für Turniere mit echten Verbindungen (test/cups.test.js).
import { Rooms } from '../server/rooms.js';
import { cleanCup } from '../server/cups.js';
import { Profiles } from '../server/profiles.js';
import { champion, spot } from '../shared/cup.js';

const COUNT = +process.argv[2] || 300, SEED = +process.argv[3] || 1, started = performance.now(); let s = SEED * 7919 + 13; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, pick = l => l[Math.floor(rnd() * l.length)];
let clock = 1.8e12; Date.now = () => clock; const breathe = () => new Promise(r => setImmediate(r));
const sum = { turniere: 0, ohneSieger: 0, gespielt: 0, kampflos: 0, neustarts: 0, dauer: [], abbrueche: 0 }, errors = []; const log = (...a) => { if (/Fehler|nicht gebucht|belohnung/i.test(a.join(' '))) errors.push(a.map(x => x?.stack || x).join(' ')); };
const fail = m => { console.error(`FEHLER in Turnier ${sum.turniere + 1} (Startzahl ${SEED}): ${m}`); process.exit(1); }, check = (ok, m) => ok || fail(m);

/** Ein Spieler mit eigenem Verhalten. slow: Sekunden bis „Bereit“, flaky: Neigung zu Abbrüchen */
class Player {
  constructor(i, profiles) { Object.assign(this, { i, key: null, got: {}, slow: rnd() < 0.85 ? 5 + rnd() * 90 : 100 + rnd() * 200, flaky: rnd() < 0.8 ? 0.0004 : 0.006, back: 0, profiles }); }
  connect(rooms, token) { const send = (k, d) => { this.got[k] = d; if (k === 'hi' && d.key) this.key = d.key; }; send.raw = () => true; send.close = () => { this.c = null; }; this.c = rooms.attach(send, token, this.key, '10.0.' + (this.i >> 2)); this.token = this.c.token; }
  drop(rooms) { if (this.c) rooms.detach(this.c); this.c = null; sum.abbrueche++; }
}

for (; sum.turniere < COUNT; sum.turniere++) {
  const profiles = new Profiles({ log }), options = { log, profiles, versusMs: 5000 }; let rooms = new Rooms(options), cups = rooms.cups; const mode = rnd() < 0.5 ? '1' : '2', size = pick([4, 8, 16]), want = Math.max(3, Math.ceil(size * (rnd() < 0.5 ? 1 : 0.4 + rnd() * 0.6))) * (mode === '2' ? 2 : 1), l = Array.from({ length: want }, (_, i) => new Player(i, profiles));
  for (const p of l) { p.connect(rooms); for (let k = 0; k < 200 && !p.c.rate; k++) await breathe(); } const say = (p, a, d) => p.c && rooms.handle(p.c, 'cup', { a, name: 'S' + p.i, ...d });
  say(l[0], 'new', { mode, size, open: 1, solo: 1, how: pick(['los', 'rang']), title: 'Probe' }); let t = [...cups.all.values()][0]; check(t, 'nicht eröffnet: ' + l[0].got.err); for (const p of l.slice(1)) say(p, 'join', { code: t.code, solo: 1 }); check(t.teams.length === want / (mode === '2' ? 2 : 1), 'Anmeldung unvollständig'); const from = clock; say(l[0], 'start', { code: t.code }); check(t.st === 'play', 'nicht gestartet');
  const cast = JSON.stringify(t.teams.map(x => x.m.map(p => p.pid))), done = new Map(); let steps = 0;
  while (t.st === 'play') {
    check(++steps < 60000, 'Turnier hängt: ' + JSON.stringify(t.rounds)); clock += 500; for (const p of l) {
      if (!p.c) { if (clock > p.back) p.connect(rooms, rnd() < 0.5 ? p.token : null); continue; } const seat = cups.seat(t, p.c.pid), at = seat && spot(t.rounds, seat.i); if (rnd() < p.flaky * 0.5) { p.drop(rooms); p.back = clock + pick([2, 20, 60, 400]) * 1000; continue; }
      if (rnd() < p.flaky * 0.05) say(p, 'quit', { code: t.code }); if (p.c?.room && rnd() < p.flaky * 0.1) rooms.handle(p.c, 'leave'); if (!at || at.out || !p.c) continue;
      if (at.m.st === 'call' && rnd() < 0.5 / p.slow) say(p, 'ready', { code: t.code }); if (at.m.st === 'live' && !p.c.room && rnd() < 0.05) say(p, 'ready', { code: t.code });
    }
    for (const r of rooms.rooms.values()) if (r.match) { r.match.time += 0.5; r.match.clockSim = (r.match.clockSim || 0) + 0.5; if (rnd() < 0.004) r.match.sc[rnd() < 0.5 ? 0 : 1]++; if (r.match.clockSim >= 300 && r.match.ph !== 'end') { if (r.match.sc[0] === r.match.sc[1]) r.match.sc[rnd() < 0.5 ? 0 : 1]++; r.match.ph = 'play'; r.match.ot = 0; r.match.tl = 0.001; } }
    rooms.tick(1 / 60, clock); if (steps % 4 === 0) await breathe();
    // Regeln: niemand doppelt, ein Raum je laufendem Match, Teams unverändert, Ergebnisse endgültig
    const seats = [...rooms.rooms.values()].filter(r => r.match?.ph !== 'end').flatMap(r => r.members); check(new Set(seats.map(c => c.pid)).size === seats.length, 'Spieler in zwei Räumen'); const live = t.rounds.flat().filter(m => m.st === 'live').length, own = [...rooms.rooms.values()].filter(r => r.cup && r.match?.ph !== 'end').length; check(live === own, `${live} laufende Matches, aber ${own} Räume`);
    check(JSON.stringify(t.teams.map(x => x.m.map(p => p.pid))) === cast, 'Team verändert'); t.rounds.forEach((q, r) => q.forEach((m, i) => { if (m.st !== 'done') return; const k = r + '.' + i, v = JSON.stringify([m.a, m.b, m.w, m.sc, m.why]); check(!done.has(k) || done.get(k) === v, 'Ergebnis geändert'); done.set(k, v); check(m.w < 0 || (m.w ? m.b : m.a) >= 0, 'leerer Platz gewinnt'); if (m.sc && !m.why) check((m.sc[1] > m.sc[0] ? 1 : 0) === m.w, 'falscher Sieger'); }));
    if (rnd() < 0.0004) { sum.neustarts++; const raw = JSON.parse(JSON.stringify(t)); await breathe(); rooms.closing = true; for (const p of l) p.c = null; rooms = new Rooms(options); cups = rooms.cups; const q = cleanCup(raw); check(q, 'nach Neustart unlesbar'); cups.all.set(q.code, q); cups.resume(q, clock); t = q; for (const p of l) p.back = clock + 1000 + rnd() * 20000; }
  }
  for (let k = 0; k < 40; k++) await breathe(); const c = champion(t.rounds); check(errors.length === 0, errors[0]); check(t.rounds.flat().every(m => m.st === 'done'), 'offenes Match am Ende'); if (c < 0) sum.ohneSieger++; sum.dauer.push((clock - from) / 60000);
  for (const m of t.rounds.flat()) if (m.why !== 'free') if (m.sc && !m.why) sum.gespielt++; else sum.kampflos++;
  const winners = []; for (const p of t.teams.flatMap(x => x.m)) { check(p.paid, 'Belohnung fehlt'); const q = await profiles.load(p.pid); check(q.cup.n === (p.pl && !p.gone ? 1 : 0) || (p.gone && q.cup.n < 2), `Belohnung ${q.cup.n}-mal bei ${p.pl} Matches`); check(q.r['1'].n + q.r['2'].n === 0, 'Rangpunkte aus einem Turnier'); if (q.cup.w) winners.push(p.pid); } check(winners.length <= (mode === '2' ? 2 : 1), 'mehrere Sieger');
}
sum.dauer.sort((a, b) => a - b); console.log(`${sum.turniere} Turniere ohne Regelverstoß in ${((performance.now() - started) / 1000).toFixed(1)} s`);
console.log(`Matches zu Ende gespielt: ${sum.gespielt}, durch Fehlen oder Aufgabe entschieden: ${sum.kampflos}, Verbindungsabbrüche: ${sum.abbrueche}, Serverneustarts mitten im Turnier: ${sum.neustarts}, ohne Sieger: ${sum.ohneSieger}`);
console.log(`Dauer eines Turniers: Mitte ${sum.dauer[sum.dauer.length >> 1].toFixed(0)} min, längstes ${sum.dauer.at(-1).toFixed(0)} min`);
