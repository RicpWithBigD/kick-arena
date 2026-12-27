// Menüs: Inhalte entstehen nur aus echten Daten, fremde Namen bleiben harmlos, jeder Knopf hat eine Funktion, jedes Bild gibt es.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { esc, seats, slots, lobbyLine, statsView, report, resultView, rematchLine, ago, winRate } from '../client/views.js';
import { ICONS, icon, logo, LOGO } from '../client/icons.js';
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
test('Jeder Knopf hat eine Funktion, jedes Symbol und Bild ist vorhanden', () => {
  const act = main.slice(main.indexOf('const act = {'), main.indexOf('\n};\nfor (const t of')); assert.ok(act.length > 500); const names = new Set([...html.matchAll(/data-a="([a-zA-Z]+)/g)].map(m => m[1])); assert.ok(names.size > 25);
  for (const n of [...names, 'bot', 'kick']) assert.match(act, new RegExp(`(^|[\\s,{])${n}(:|,|\\()`), 'Knopf ohne Funktion: ' + n);
  for (const [, n] of html.matchAll(/data-i="(\w+)"/g)) assert.ok(ICONS.includes(n), n); for (const n of ICONS) assert.match(icon(n), /<(path|g)/);
  for (const [, u] of html.matchAll(/(?:img src|as="font"[^>]*href)="\/([^"]+)"/g)) assert.ok(existsSync(u), u); for (const [, u] of css.matchAll(/url\(\/([^)]+)\)/g)) assert.ok(existsSync(u), u); assert.ok(['m1', 'm2', 'duel', 'bots'].reduce((n, f) => n + statSync(`client/assets/menu/${f}.webp`).size, 0) < 300000, 'Bilder der Moduskarten bleiben klein');
  for (const s of ['main', 'play', 'friends', 'lobby', 'profile', 'options', 'result']) assert.match(html, new RegExp(`<main id="${s}"[\\s\\S]*?class="hole"[\\s\\S]*?</main>`), s);
});
test('Logo: gültige Pfade, eindeutige Verweise bei mehreren Logos', () => {
  assert.doesNotMatch(LOGO.kick + LOGO.arena, /NaN|undefined/); const a = logo(), b = logo(), id = s => [...s.matchAll(/id="(\w+)"/g)].map(m => m[1]); assert.ok(id(a).every(i => !id(b).includes(i))); for (const [, i] of a.matchAll(/url\(#(\w+)\)/g)) assert.ok(id(a).includes(i));
});
