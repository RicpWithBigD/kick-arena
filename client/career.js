// Ansichten der Karriere: Übersicht, Tabelle, Spielplan, Laufbahn, Abschluss einer Saison und Zeile im Ergebnis. Ablauf: league.js, Regeln: shared/career.js.
// c ist die Karriere eines Modus aus dem Profil (vom Server), me der eigene Verein: { name, kit }.
import { BOTTOM, CLUBS, DAYS, DIVS, DOWN, GOALS, TEAMS, UP, fixture, moveOf, pairs, prize, running, standing, table } from '../shared/career.js';
import { getKit } from '../shared/kits.js';
import { shirt } from './crests.js';
import { icon } from './icons.js';
import { esc } from './views.js';

const num = n => Math.round(n).toLocaleString('de-DE'), sign = n => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n), jersey = k => shirt(getKit(k * 2));
const clubOf = (c, i, me) => (i ? { name: CLUBS[c.foes[i - 1]][0], kit: CLUBS[c.foes[i - 1]][1] } : me), name = (c, i, me) => esc(clubOf(c, i, me).name);
/** Liga, in der die gezeigte Saison läuft oder lief (nach dem Abschluss steht in div schon die neue) */
export const divOf = c => (c.end ? c.end.from : c.div);
const arrow = (d, t = '') => `<i class="trend ${d > 0 ? 'up' : d < 0 ? 'dn' : 'eq'}" ${t ? `title="${t}"` : ''} aria-hidden="true"></i>`, form = l => `<span class="form">${l.map(w => `<i class="${w ? 'w' : 'l'}">${w ? 'S' : 'N'}</i>`).join('')}</span>`;
const stars = n => `<span class="power" aria-label="Stärke ${n} von 3">${[1, 2, 3].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
/** Zone eines Platzes: Meister, Aufstieg, Abstieg */
const zone = (p, div) => (div === 1 ? (p === 1 ? 'gold' : moveOf(p, 1) < 0 ? 'down' : '') : moveOf(p, div) > 0 ? 'up' : moveOf(p, div) < 0 ? 'down' : '');
export const MOVES = { 1: 'Aufstieg', 0: 'Klasse gehalten', '-1': 'Abstieg' };
const moveText = q => (q.move > 0 ? `Aufstieg in die ${DIVS[q.div - 1]}` : q.move < 0 ? `Abstieg in die ${DIVS[q.div + 1]}` : q.div === 1 && q.place === 1 ? 'Meister der höchsten Liga' : `Weiter in der ${DIVS[q.div]}`);

export const TABS = ['Übersicht', 'Tabelle', 'Spielplan', 'Laufbahn'];
export const tabsView = on => TABS.map((n, i) => `<button data-a="carTab:${i}" class="${i === on ? 'on' : ''}">${n}</button>`).join('');

/** Tabelle. small: nur Platz, Verein, Spiele, Differenz, Punkte. Der Pfeil zeigt die Bewegung seit dem letzten Spieltag. */
export function tableView(c, me, small) {
  const t = table(c.res), was = c.res.length > 1 ? table(c.res.slice(0, -1)) : null, div = divOf(c), move = q => (was ? was.find(o => o.i === q.i).place - q.place : 0);
  const label = p => (p === 1 && div === 1 ? 'Meister' : p === 1 ? 'Aufstieg' : p === TEAMS - DOWN + 1 && div < BOTTOM ? 'Abstieg' : p === (div > 1 ? UP : 1) + 1 ? 'Klassenerhalt' : ''), cols = small ? 5 : 10;
  return `<table class="ltab${small ? ' small' : ''}"><thead><tr><th>Pl.</th><th>Verein</th><th title="Spiele">Sp</th>${small ? '' : '<th title="Siege">S</th><th title="Niederlagen">N</th><th class="ot" title="Davon nach Golden Goal: Siege und Niederlagen">n. V.</th><th title="Tore">Tore</th>'}<th title="Tordifferenz">Diff.</th><th title="Punkte">Pkt.</th>${small ? '' : '<th class="fo">Form</th>'}</tr></thead><tbody>${t.map(q => `${small || !label(q.place) ? '' : `<tr class="zh"><td colspan="${cols}">${label(q.place)}</td></tr>`}<tr class="z-${zone(q.place, div) || 'no'}${q.i ? '' : ' me'}"><td><b>${q.place}</b>${arrow(move(q), 'Seit dem letzten Spieltag')}</td><th scope="row"><span>${jersey(clubOf(c, q.i, me).kit)}<em>${name(c, q.i, me)}</em></span></th><td>${q.n}</td>${small ? '' : `<td>${q.w}</td><td>${q.l}</td><td class="ot">${q.ow}–${q.ol}</td><td>${q.gf}:${q.ga}</td>`}<td>${sign(q.gd)}</td><td><strong>${q.pts}</strong></td>${small ? '' : `<td class="fo">${form(q.form)}</td>`}</tr>`).join('')}</tbody></table>`;
}
export const legend = div => `<p class="lleg">Sieg 3 Punkte, Sieg nach Golden Goal 2, Niederlage nach Golden Goal 1. ${div > 1 ? `Platz 1 und ${UP} steigen auf${div < BOTTOM ? `, Platz ${TEAMS - 1} und ${TEAMS} steigen ab` : ', aus der untersten Liga steigt niemand ab'}.` : `Platz 1 ist Meister, Platz ${TEAMS - 1} und ${TEAMS} steigen ab.`}</p>`;

/** Kopf: Liga, Saison, Platz und Fortschritt */
export function headView(c) {
  const div = divOf(c), q = c.n && c.foes.length ? table(c.res).find(x => !x.i) : null; return `<div class="ldiv d${div}"><b>${div}</b><span>Liga</span></div><div class="lhead"><h2>${DIVS[div]}</h2><p>${q ? `Saison ${c.n} · ${c.res.length} von ${DAYS} Spieltagen` : 'Noch keine Saison gespielt'}</p><i class="gauge"><u style="width:${Math.round(c.res.length / DAYS * 100)}%"></u></i></div>${q && q.n ? `<dl class="lnum"><div><dt>Platz</dt><dd>${q.place}</dd></div><div><dt>Punkte</dt><dd>${q.pts}</dd></div><div><dt>Siege</dt><dd>${q.w}</dd></div><div><dt>Tordiff.</dt><dd>${sign(q.gd)}</dd></div></dl>` : ''}`;
}
/** Nächstes Spiel mit dem Knopf zum Anpfiff */
function nextView(c, me, wait) {
  const day = c.res.length, f = fixture(day), foe = clubOf(c, f.foe, me), t = table(c.res), of = i => t.find(q => q.i === i), side = (i, k) => `<div class="${i ? '' : 'me'}">${jersey(k.kit)}<b>${esc(k.name)}</b><small>${day ? `Platz ${of(i).place}` : i ? 'Gegner' : 'Dein Verein'}</small>${form(of(i).form)}</div>`, l = [side(0, me), side(f.foe, foe)]; if (!f.home) l.reverse();
  return `<section class="lnext"><header><h2>${day + 1}. Spieltag</h2><span>${f.home ? 'Heimspiel' : 'Auswärtsspiel'}</span></header><div class="lduel">${l[0]}<i>gegen</i>${l[1]}</div><p class="lpow">Stärke des Gegners ${stars(c.stars[f.foe - 1] || 1)}</p><button class="primary" data-a="carPlay" ${wait ? 'disabled' : ''}>${icon('ball')}${wait ? 'Anpfiff …' : 'Anpfiff'}</button><p class="hint">3 Minuten gegen Bots. Wer das Spiel verlässt, verliert es.</p></section>`;
}
/** Saisonziele: Stand, Belohnung, schon geschafft */
export function goalsView(c) {
  const div = divOf(c), s = c.foes.length ? standing(c.res) : { place: TEAMS, gf: 0, run: 0, n: 0 }, had = c.paid[div] || [], done = c.end?.got;
  return `<section class="lgoals"><header><h2>Saisonziele</h2><span>${DIVS[div]}</span></header><ul>${GOALS.map(g => { const again = done ? false : had.includes(g.id), q = prize(g, div, again), v = Math.min(g.need, g.of(s)), late = g.need === 1, ok = done ? done.includes(g.id) : s.n > 0 && v >= g.need; return `<li class="${ok ? 'ok' : ''}"><i>${icon(ok ? 'check' : 'aim')}</i><div><b>${g.name}</b>${late ? `<small>${done ? (ok ? 'Geschafft' : 'Nicht geschafft') : ok ? 'Im Moment erfüllt' : 'Zählt am letzten Spieltag'}</small>` : `<span class="gauge"><u style="width:${Math.round(v / g.need * 100)}%"></u></span>`}</div><em>${late ? '' : `${v}/${g.need}`}</em>${done ? '' : `<strong>${q.xp} XP<small>${q.coins} ${q.coins === 1 ? 'Münze' : 'Münzen'}</small></strong>`}</li>`; }).join('')}</ul>${done ? '' : `<p class="hint">Abgerechnet wird nach dem ${DAYS}. Spieltag.${had.length ? ' Ziele, die du in dieser Liga schon einmal geschafft hast, bringen ein Viertel.' : ''}</p>`}</section>`;
}
/** Ein Ergebnis oder eine Ansetzung: Heim, Stand, Gast */
const game = (c, me, [h, a], g) => `<li><span class="${h ? '' : 'me'}">${name(c, h, me)}${jersey(clubOf(c, h, me).kit)}</span><b>${g ? `${g[0]}:${g[1]}${g[2] ? '<small>n. V.</small>' : ''}` : '–:–'}</b><span class="${a ? '' : 'me'}">${jersey(clubOf(c, a, me).kit)}${name(c, a, me)}</span></li>`;
export const dayView = (c, me, d) => `<ul class="lday">${pairs(d).map((p, k) => game(c, me, p, c.res[d]?.[k])).join('')}</ul>`;
/** Eigene Spiele der Saison */
export function planView(c, me, day) {
  return `<ol class="lplan">${Array.from({ length: DAYS }, (_, d) => { const f = fixture(d), g = c.res[d]?.[f.at], own = g && (f.home ? g : [g[1], g[0]]), k = clubOf(c, f.foe, me); return `<li><button data-a="carDay:${d}" class="${d === day ? 'on' : ''}${d === c.res.length && !c.end ? ' next' : ''}"><small>${d + 1}</small>${jersey(k.kit)}<b>${esc(k.name)}</b><span>${f.home ? 'Heim' : 'Ausw.'}</span><em class="${own ? (own[0] > own[1] ? 'w' : 'l') : ''}">${own ? `${own[0]}:${own[1]}` : d === c.res.length && !c.end ? 'Als Nächstes' : '–'}</em></button></li>`; }).join('')}</ol>`;
}
const emptyView = (c, wait) => `<section class="lstart"><h2>Deine Karriere beginnt in der ${DIVS[c.div]}</h2><p>Acht Vereine, ${DAYS} Spieltage, jeder zweimal gegen jeden. Die ersten beiden steigen auf. Vier Aufstiege trennen dich von der ${DIVS[1]}.</p>${stairs(c)}<button class="primary" data-a="carNew" ${wait ? 'disabled' : ''}>${c.n ? `Saison ${c.n + 1} beginnen` : 'Karriere beginnen'}</button><p class="hint">Du spielst gegen Bots, wann du willst. Dein Fortschritt liegt auf dem Server, nicht auf diesem Gerät.</p></section>`;
/** Ligen als Treppe mit der eigenen Stufe */
const stairs = c => `<ol class="lstairs">${[5, 4, 3, 2, 1].map(d => `<li class="${d === c.div ? 'on' : d >= c.best ? 'been' : ''}" style="--k:${BOTTOM - d}"><b>${d}</b><span>${DIVS[d]}</span></li>`).join('')}</ol>`;
/** Abschluss: Platz, Auf- oder Abstieg, Belohnung */
function endView(c, wait) {
  const e = c.end, q = c.past[0]; return `<section class="lend ${e.move > 0 || (e.from === 1 && e.place === 1) ? 'good' : e.move < 0 ? 'bad' : ''}"><small>Saison ${c.n} ist zu Ende</small><h2>${e.place === 1 ? 'Meister!' : e.move > 0 ? 'Aufgestiegen!' : e.move < 0 ? 'Abgestiegen' : `Platz ${e.place}`}</h2><p>${moveText({ ...q, move: e.move, div: e.from, place: e.place })}</p><div class="lpay"><span><b>+${num(e.xp)}</b>XP</span><span><b>+${num(e.coins)}</b>Münzen</span><span><b>${e.got.length}/${GOALS.length}</b>Ziele</span></div><button class="primary" data-a="carNew" ${wait ? 'disabled' : ''}>Saison ${c.n + 1} beginnen</button><p class="hint">${DIVS[c.div]}, sieben neue Gegner</p></section>`;
}
export function homeView(c, me, wait) {
  if (!c.foes.length) return emptyView(c, wait); const d = c.res.length - 1;
  return `<div class="lmain">${c.end ? endView(c, wait) : nextView(c, me, wait)}</div><section class="ltable"><header><h2>Tabelle</h2><button data-a="carTab:1">Ganze Tabelle</button></header>${tableView(c, me, 1)}</section>${goalsView(c)}${d >= 0 ? `<section class="llast"><header><h2>${d + 1}. Spieltag</h2><button data-a="carTab:2">Spielplan</button></header>${dayView(c, me, d)}</section>` : ''}`;
}
/** Laufbahn: Treppe, Summen, frühere Saisons */
export function pastView(c) {
  const sum = k => c.past.reduce((s, q) => s + q[k], 0), cell = (v, t) => `<div><dd>${v}</dd><dt>${t}</dt></div>`;
  return `<section class="lway"><h2>Höchste Liga: ${DIVS[c.best]}</h2>${stairs(c)}</section>${c.past.length ? `<dl class="lsum">${cell(c.past.length, 'Saisons')}${cell(c.past.filter(q => q.move > 0).length, 'Aufstiege')}${cell(c.past.filter(q => q.place === 1).length, 'Erste Plätze')}${cell(c.cups, `Titel in der ${DIVS[1]}`)}${cell(sum('w'), 'Siege')}${cell(sum('gf'), 'Tore')}</dl><section><h2>Frühere Saisons</h2><table class="lpast"><thead><tr><th>Saison</th><th>Liga</th><th>Platz</th><th>S–N</th><th class="ot">Tore</th><th>Pkt.</th><th class="ot">Ziele</th><th>Ausgang</th></tr></thead><tbody>${c.past.map(q => `<tr class="${q.move > 0 ? 'rise' : q.move < 0 ? 'fall' : ''}"><td>${q.n}</td><th scope="row">${DIVS[q.div]}</th><td><strong>${q.place}</strong></td><td>${q.w}–${q.l}</td><td class="ot">${q.gf}:${q.ga}</td><td>${q.pts}</td><td class="ot">${q.got.length}/${GOALS.length}</td><td><span>${arrow(q.move)}${q.div === 1 && q.place === 1 ? 'Meister' : MOVES[q.move]}</span></td></tr>`).join('')}</tbody></table></section>` : '<p class="empty">Hier erscheint jede abgeschlossene Saison mit Platz, Punkten und Toren.</p>'}`;
}
/** Kurz für das Hauptmenü */
export const navLine = car => { const c = Object.values(car || {}).filter(q => running(q)).sort((a, b) => a.div - b.div || b.res.length - a.res.length)[0]; return c ? `${DIVS[c.div]}, ${c.res.length + 1}. Spieltag` : 'Ligen, Auf- und Abstieg'; };
/** Abschnitt im Ergebnis nach einem Ligaspiel. r: Buchung aus playDay() */
export function dayGain(r) {
  const e = r.end, d = r.before ? r.before - r.place : 0; return `<section class="glg ${e && e.move > 0 ? 'good' : ''}"><div class="ldiv d${r.div | 0}"><b>${r.place | 0}</b><span>Platz</span></div><div><b>${e ? (e.place === 1 ? 'Meister!' : MOVES[e.move]) : `${DIVS[r.div]}, ${r.day + 1}. Spieltag`}</b><strong>${r.pts | 0} Punkte${d ? `<small class="${d > 0 ? 'up' : 'down'}">${d > 0 ? `${d} ${d === 1 ? 'Platz' : 'Plätze'} gewonnen` : `${-d} ${d === -1 ? 'Platz' : 'Plätze'} verloren`}</small>` : ''}</strong><span>${e ? `Saisonziele: +${num(r.xp)} XP, +${num(r.coins)} Münzen${r.up ? ` und ${num(r.up)} für neue Stufen` : ''}` : `Noch ${DAYS - r.day - 1} ${DAYS - r.day === 2 ? 'Spieltag' : 'Spieltage'}`}</span></div></section>`;
}
