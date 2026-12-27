// Menüs: Inhalte entstehen nur aus echten Daten, fremde Namen bleiben harmlos, jeder Knopf hat eine Funktion, jedes Bild gibt es.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { esc, seats, slots, lobbyLine, statsView, report, resultView, rematchLine, ago, winRate } from '../client/views.js';
import { ICONS, icon, logo, LOGO, badge } from '../client/icons.js';
import { boardView, tiersView, rankCard, achieveView, overview, titleOptions, gainView, nextReward } from '../client/ladder.js';
import { clock, seekTitle, seekLine, offText, foundLine, pips, versusTeam, stakeLine, rankedTag } from '../client/search.js';
import { ACHIEVEMENTS, START, applyResult, emptyProgress } from '../shared/progress.js';
import { emptyStats, addResult, createTally, TALLY, MODES, GROUPS } from '../shared/stats.js';

const html = readFileSync('client/index.html', 'utf8'), main = readFileSync('client/main.js', 'utf8'), css = readFileSync('client/menu.css', 'utf8');
const P = (id, o = {}) => ({ id, name: id, team: 0, ready: 1, on: 1, lv: 3, kit: 0, again: 0, stay: 0, swap: 0, ...o }), room = o => ({ code: 'ABC234', mode: '1', quick: 0, size: 2, host: 'A', ok: 0, soon: 0, level: 1, fill: [0, 0], players: [P('A')], ...o });
const pack = o => TALLY.map(k => o[k] || 0);

test('Lobby: Plätze nach Team, Bots und freie Plätze; nur der Gastgeber darf verwalten', () => {
  const d = room({ size: 4, mode: '2', fill: [0, 1], players: [P('A'), P('B', { team: 1, ready: 0 })] }), s = seats(d); assert.deepEqual(s.map(x => [x.t, x.p?.id || (x.bot ? 'bot' : '')]), [[0, 'A'], [0, ''], [1, 'B'], [1, 'bot']]);
  assert.match(slots(d, 'A'), /bot:0\.1/); assert.match(slots(d, 'A'), /bot:1\.-1/); assert.doesNotMatch(slots(d, 'B'), /data-a/); assert.match(slots(d, 'B'), /Nicht bereit/); assert.match(slots(room({ players: [P('A'), P('B', { team: 1, on: 0 })] }), 'A'), /kick:B/);
});
test('Lobby: Die Statuszeile nennt, worauf gewartet wird', () => {
  assert.match(lobbyLine(room({}), 'A'), /1 freier Platz/); assert.match(lobbyLine(room({ players: [P('A'), P('B', { team: 1, ready: 0 })] }), 'A'), /Warte auf B/); assert.match(lobbyLine(room({ players: [P('A'), P('B', { team: 1, ready: 0 })] }), 'B'), /Bereit/); assert.match(lobbyLine(room({ ok: 1, players: [P('A'), P('B', { team: 1 })] }), 'A'), /kannst starten/); assert.match(lobbyLine(room({ quick: 1 }), 'A'), /1 Spieler von 2/);
});
test('Ergebnis: Sieger, Torfolge mit Vorlage, Eigentor und Tabelle stammen aus dem Endstand', () => {
  const roster = [{ name: 'Mia', team: 0 }, { name: 'Bot 1', team: 0, bot: 1 }, { name: 'Ben', team: 1 }, { name: 'Bot 2', team: 1, bot: 1 }], s = { sc: [2, 1], ot: 0, s: { poss: [30, 10], shots: [5, 2], saves: [1, 3], fouls: [0, 1], pl: [pack({ g: 1, sh: 3, y: 1 }), pack({ a: 1 }), pack({ g: 1 }), pack({ og: 1 })], goals: [[0, 0, 1, 61, 0, 0], [1, 2, -1, 130, 0, 0], [0, 3, -1, 200, 1, 0]] } };
  const teams = [{ name: 'Azur', color: '#00f' }, { name: 'Rubin', color: '#f00' }], r = report({ roster, me: 2, mode: '2', s, teams }), h = resultView(r); assert.deepEqual([r.w, r.won, r.title], [0, false, 'Niederlage']); assert.equal(report({ roster, me: 0, mode: '2', s, teams }).title, 'Sieg'); assert.deepEqual(r.goals.map(g => [g.min, g.by, g.as, g.own]), [[2, 'Mia', 'Bot 1', false], [3, 'Ben', '', false], [4, 'Bot 2', '', true]]);
  assert.equal(r.players[0].name, 'Mia'); assert.equal(r.bars[0][1] + r.bars[0][2], 100); assert.equal(r.bars[0][1], 75); assert.match(h, /Vorlage Bot 1/); assert.match(h, /Eigentor Bot 2/); assert.match(h, /class="y"/); assert.equal((h.match(/<tr class/g) || []).length, 4);
});
test('Ergebnis im Freistoß-Duell zeigt die Schüsse, keine leere Teamstatistik', () => {
  const r = report({ roster: [{ name: 'A', team: 0 }, { name: 'B', team: 1 }], me: 0, mode: 'duel', s: { sc: [3, 2], d: { res: [[1, 1, 0, 1, 0], [1, 0, 1, 0, 0]] }, s: { pl: [pack({ g: 3, sv: 2 }), pack({ g: 2 })] } }, teams: [{ name: 'A', color: '#00f' }, { name: 'B', color: '#f00' }] }), h = resultView(r); assert.equal(r.bars.length, 0); assert.equal((h.match(/<i class="[gx]"/g) || []).length, 10); assert.match(h, /Paraden/);
});
test('Revanche-Zeile: Wunsch, Lobby, Weggang und Start', () => {
  const two = o => room({ players: [P('A'), P('B', { team: 1, ...o })] }); assert.match(rematchLine(two({ again: 1 }), 'A'), /B will eine Revanche/); assert.match(rematchLine(two({ stay: 1 }), 'A'), /^$/); assert.match(rematchLine(two({}), 'A'), /in der Lobby/); assert.match(rematchLine(room({}), 'A'), /gegangen/); assert.match(rematchLine(room({ soon: 900, players: [P('A'), P('B', { team: 1 })] }), 'A'), /startet/); assert.equal(rematchLine(null, 'A'), '');
});
test('Profil: leer bleibt leer, sonst echte Summen; keine erfundenen Werte', () => {
  const s = emptyStats(); assert.match(statsView(s, GROUPS, 'Noch nichts'), /^<p class="empty">Noch nichts<\/p>$/); assert.equal(winRate(s.m['1']), '–'); addResult(s, { t: Date.now() - 7200000, mode: '2', bots: 0, sc: [3, 1], w: 1, left: 0, st: { ...createTally(), g: 2, a: 1 }, vs: ['Ben', 'Eva'] }); const h = statsView(s, GROUPS, ''); assert.match(h, /3 : 1/); assert.match(h, /Ben &#38; Eva|Ben & Eva/); assert.match(h, /vor 2 Std\./); assert.match(h, /100 %/); assert.equal((h.match(/<tbody>.*?<\/tbody>/)[0].match(/<tr>/g)).length, 1); assert.equal(statsView(s, MODES, '').includes('Gegen Bots'), false); assert.equal(ago(1000, 1000), 'gerade eben');
});
test('Fremde Namen können keinen Code einschleusen', () => {
  const x = '<img src=x onerror=1>"\''; assert.doesNotMatch(esc(x), /[<>"']/); const d = room({ players: [P('A', { name: x }), P('B', { team: 1, name: x, on: 0, id: '"><b>' })] }); assert.doesNotMatch(slots(d, 'A'), /<img|kick:"/);
  const s = emptyStats(); addResult(s, { t: 1, mode: '1', bots: 0, sc: [1, 0], w: 1, left: 0, st: createTally(), vs: [x] }); assert.doesNotMatch(statsView(s, GROUPS, ''), /<img/); const r = report({ roster: [{ name: x, team: 0 }, { name: x, team: 1 }], me: 0, mode: '1', s: { sc: [1, 0], s: { poss: [1, 1], shots: [0, 0], saves: [0, 0], fouls: [0, 0], pl: [pack({}), pack({})], goals: [[0, 0, 1, 5, 0, 0]] } }, teams: [{ name: x, color: '#00f' }, { name: x, color: '"><img' }] }); assert.doesNotMatch(resultView(r), /<img/);
});
test('Rangliste und Rangkarten: echte Werte, eigener Platz, Einstufung, leere Liste; fremde Namen bleiben harmlos', () => {
  const x = '<img src=x onerror=1>"', row = o => ({ pos: 1, name: 'Mia', tag: 'AB12', lv: 7, title: 'win10', look: [1, 2, 0, 0, 0], rk: 6, p: 1061, w: 9, l: 4, me: 0, ...o }), d = { mode: '1', page: 1, pages: 3, total: 23, spot: 12, rows: [row({ pos: 11, name: x, title: x, tag: x }), row({ pos: 12, me: 1 })] }, h = boardView(d);
  assert.doesNotMatch(h, /<img src/); assert.match(h, /Gold III/); assert.match(h, /1\.061/); assert.match(h, /2 von 3/); assert.match(h, /data-a="page:0"/); assert.match(h, /data-a="page:2"/); assert.match(h, /data-a="page:me"[^>]*disabled/); assert.equal((h.match(/class="me /g) || []).length, 1); assert.match(boardView({ ...d, total: 0 }), /Noch ist niemand eingestuft/); assert.match(boardView(null), /geladen/); assert.doesNotMatch(boardView({ ...d, spot: 0 }), /Mein Platz/);
  assert.match(rankCard({ p: START, n: 1, w: 1, l: 0, hi: 0 }, '1'), /Einstufung: 1 von 3/); assert.doesNotMatch(rankCard({ p: START, n: 1, w: 1, l: 0 }, '1'), /Punkte/); assert.match(rankCard({ p: 1040, n: 9, w: 5, l: 4 }, '2', 4), /Noch 10 bis Gold III.*Platz 4/); assert.match(rankCard({ p: 1600, n: 9, w: 5, l: 4 }, '2'), /Höchster Rang/); assert.equal((tiersView({ p: 1100, n: 5, w: 1, l: 4 }).match(/tcard/g) || []).length, 6); assert.match(tiersView({ p: 1100, n: 5, w: 1, l: 4 }), /tier2 on/);
  for (let c = -1; c < 16; c++) assert.doesNotMatch(badge(c, 2), /NaN|undefined/);
});
test('Gewinn nach dem Match, Übersicht und Erfolge zeigen genau die Buchung des Servers', () => {
  const p = emptyProgress(), r = o => ({ t: 1.8e12, id: 'x' + p.xp + p.r['1'].n, mode: '1', bots: 0, sc: [3, 0], w: 1, left: 0, sec: 300, st: { ...createTally(), g: 3 }, vs: ['Ben'], foes: [], rk: { d: 32, foe: 1000 }, ...o }); assert.match(overview(p), /–/); const a = gainView(applyResult(p, r()), p); assert.match(a, /\+145 XP/); assert.match(a, /\+32/); assert.match(a, /Dreierpack/); assert.match(a, /Einstufung: 1 von 3/);
  applyResult(p, r()); assert.match(gainView(applyResult(p, r()), p), /Eingestuft: Gold III</); const lost = gainView(applyResult(p, r({ w: 0, sc: [0, 1], rk: { d: -60, foe: 900 }, st: createTally() })), p); assert.match(lost, /Abstieg: Silber I/); assert.match(lost, /−60/); assert.match(gainView(applyResult(p, r({ rk: null, why: 'lobby', id: 'l' })), p), /Private Lobbys/); assert.match(gainView(applyResult(p, r({ left: 1, w: 0, id: 'g' })), p), /Keine XP/);
  assert.match(overview(p), /Zuletzt freigespielt/); assert.equal((achieveView(p).match(/<li class="[^"]*"><i>/g) || []).length, ACHIEVEMENTS.length); assert.doesNotMatch(achieveView(p) + overview(p), /NaN|undefined/); assert.match(titleOptions(p), /Neuling/); assert.doesNotMatch(titleOptions(p), /Legende/); assert.match(nextReward(p.xp), /Ab Stufe/); assert.match(nextReward(1e9), /Alle/);
});
test('Jeder Knopf hat eine Funktion, jedes Symbol und Bild ist vorhanden', () => {
  const act = main.slice(main.indexOf('const act = {'), main.indexOf('\n};\nfor (const t of')); assert.ok(act.length > 500); const names = new Set([...html.matchAll(/data-a="([a-zA-Z]+)/g)].map(m => m[1])); assert.ok(names.size > 25);
  for (const n of [...names, 'bot', 'kick', 'page', 'board']) assert.match(act, new RegExp(`(^|[\\s,{])${n}(:|,|\\()`), 'Knopf ohne Funktion: ' + n);
  for (const [, n] of html.matchAll(/data-i="(\w+)"/g)) assert.ok(ICONS.includes(n), n); for (const n of ICONS) assert.match(icon(n), /<(path|g)/);
  for (const [, u] of html.matchAll(/(?:img src|as="font"[^>]*href)="\/([^"]+)"/g)) assert.ok(existsSync(u), u); for (const [, u] of css.matchAll(/url\(\/([^)]+)\)/g)) assert.ok(existsSync(u), u); assert.ok(['m1', 'm2', 'duel', 'bots'].reduce((n, f) => n + statSync(`client/assets/menu/${f}.webp`).size, 0) < 300000, 'Bilder der Moduskarten bleiben klein');
  for (const s of ['main', 'play', 'friends', 'lobby', 'rank', 'profile', 'options', 'result']) assert.match(html, new RegExp(`<main id="${s}"[\\s\\S]*?class="hole"[\\s\\S]*?</main>`), s);
});
test('Logo: gültige Pfade, eindeutige Verweise bei mehreren Logos', () => {
  assert.doesNotMatch(LOGO.kick + LOGO.arena, /NaN|undefined/); const a = logo(), b = logo(), id = s => [...s.matchAll(/id="(\w+)"/g)].map(m => m[1]); assert.ok(id(a).every(i => !id(b).includes(i))); for (const [, i] of a.matchAll(/url\(#(\w+)\)/g)) assert.ok(id(a).includes(i));
});
test('Gegnersuche: Zeit, Bereich, Gründe, Annahme und Gegenüberstellung; fremde Namen bleiben harmlos', () => {
  assert.deepEqual([clock(0), clock(65.9), clock(-3)], ['0:00', '1:05', '0:00']); const s = { mode: '1', lo: 420, hi: 1180, n: 5, duo: 0 }; assert.equal(seekLine(s, 3), '500 bis 1.180 Punkte · 5 suchen'); assert.match(seekLine({ ...s, n: 1 }, 40), /niemand, du kannst so lange üben/); assert.match(seekLine({ ...s, mode: '2', n: 3 }, 40), /3 von 4/); assert.doesNotMatch(seekLine({ ...s, mode: '2', n: 2, duo: 1 }, 40), /üben/); assert.match(seekTitle({ mode: '2', duo: 1 }), /Team sucht 2 gegen 2/);
  assert.equal(offText('', 0), ''); assert.equal(offText('missed', 0), 'Match nicht rechtzeitig angenommen.'); assert.match(offText('declined', 28), /abgelehnt\. Neue Suche in 28 Sekunden/); assert.match(offText('lock', 270), /^Neue Suche in 5 Minuten/); const queue = readFileSync('server/queue.js', 'utf8'); for (const w of ['missed', 'declined', 'gone', 'twin', 'closing', 'mate', 'left']) { assert.ok(queue.includes(`'${w}'`), w); assert.ok(offText(w).length > 9, w); }
  assert.match(foundLine({ mode: '2', need: 4, yes: 2, me: 1 }), /2 Spieler/); assert.match(foundLine({ mode: '2', need: 4, yes: 3, me: 1 }), /letzten/); assert.equal((pips({ need: 4, yes: 3 }).match(/"on"/g) || []).length, 3);
  const x = '<img src=x onerror=1>', d = room({ ranked: 1, players: [P('A', { name: x, rk: 7, p: 1120, n: 9, w: 5, l: 4, stake: [18, -14] }), P('B', { team: 1, rk: -1, p: 1000, n: 1, w: 1, l: 0, on: 0 })] }), a = versusTeam(d, 0, 'A'), b = versusTeam(d, 1, 'A'); assert.doesNotMatch(a, /<img/); assert.match(a, /1\.120 Punkte/); assert.match(a, /mine/); assert.match(b, /Einstufung/); assert.match(b, /Verbindung weg/); assert.match(b, /1 Sieg · 0 Niederlagen/);
  assert.match(stakeLine(d, 'A'), /Sieg \+18.*Niederlage −14/); assert.equal(stakeLine(d, 'B'), ''); assert.match(stakeLine({ ...d, why: 'net' }, 'A'), /Internetanschluss/); const e = emptyProgress().r['1']; assert.match(rankedTag(e, 0), /Rangliste/); assert.match(rankedTag({ ...e, n: 5, p: 1070 }, 1), /Suche läuft.*Gold III.*1\.070 Punkte/s);
  assert.match(rematchLine(room({ ranked: 1, quick: 1, players: [P('A', { again: 1 })] }), 'A'), /^Der Gegner ist gegangen$/); assert.match(lobbyLine(room({ seek: 1, mode: '2', size: 4 }), 'A'), /gemeinsam/);
});
