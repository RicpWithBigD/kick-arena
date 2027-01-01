// Ansichten des Spielberichts: Ergebnisbildschirm nach dem Abpfiff und gespeicherte Berichte aus dem Profil. Reine Funktionen ohne Browser (test/report.test.js).
// Alle Zahlen kommen aus analyse() (shared/report.js). Was nicht gezählt wurde, erscheint nicht.
import { esc, portrait, crest, MODE } from './views.js';
import { icon } from './icons.js';
import { getKit } from '../shared/kits.js';
import { clubName } from '../shared/career.js';
import { analyse } from '../shared/report.js';
import { BASE } from '../shared/rating.js';
import { GOALS } from '../shared/party.js';

export const TABS = [['sum', 'Überblick'], ['team', 'Teams'], ['who', 'Spieler'], ['note', 'Noten'], ['mvp', 'MVP'], ['gain', 'Gewinn'], ['film', 'Torszenen']];
const AWARD = { goals: ['ball', 'Torjäger'], maker: ['star', 'Spielmacher'], keeper: ['glove', 'Bester Torwart'], wall: ['flag', 'Abräumer'], dribble: ['flame', 'Dribbelkönig'] };
const de = v => v.toFixed(1).replace('.', ','), num = n => String(Math.abs(n | 0)).replace(/\B(?=(\d{3})+$)/g, '.'), many = (n, one, more) => `${n} ${n === 1 ? one : more}`, sign = v => (v < 0 ? '−' : '+') + de(Math.abs(v)), pct = (a, n) => (n ? Math.round(a / n * 100) : null);
const time = s => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`, minute = s => Math.floor(Math.max(0, s) / 60) + 1, col = t => `style="--c:${esc(t.color)}"`;
/** Farbstufe einer Note. Die Zahl steht immer dabei, die Farbe ist nur Zugabe. */
const mark = (v, big = '') => `<b class="mr-v${big} ${v >= 8 ? 'top' : v >= 6.5 ? 'good' : v >= 5 ? 'fair' : 'low'}">${de(v)}</b>`;

/** Bericht für die Anzeige vorbereiten. names: eigene Teamnamen, sonst stehen Vereine der Karriere im Bericht · tint: Trikotnummer -> lesbare Farbe */
export function dossier(rep, { names = null, tint = () => '#8fb6ff' } = {}) {
  const club = clubName(rep.club), own = rep.pl[rep.me]; if (!names && club && own) { names = [0, 1].map(() => club); names[own.t] = rep.pl.length > 2 ? `Team ${own.n}` : own.n; }
  const a = analyse(rep), duo = rep.pl.length === 2, kit = t => getKit(rep.kits[t]).name + (t && rep.kits[0] >> 1 === rep.kits[1] >> 1 ? ' 2' : ''), teams = [0, 1].map(t => ({ name: names?.[t] || (duo ? rep.pl.find(p => p.t === t)?.n : '') || kit(t), color: tint(rep.kits[t]) })), mine = a.players[rep.me], won = mine && rep.w >= 0 ? mine.team === rep.w : null;
  const duel = rep.mode === 'duel', street = rep.mode === 'street';
  return { rep, a, teams, duel, street, won, mine: mine || null, title: rep.w < 0 ? 'Unentschieden' : won === null ? `${teams[rep.w].name} gewinnt` : won ? 'Sieg' : 'Niederlage', note: rep.ff ? 'Gegner hat aufgegeben' : duel ? (rep.du?.[0].length > 5 ? 'Entschieden im Sudden Death' : 'Freistoß-Duell') : rep.ot ? 'Entschieden durch Golden Goal' : street ? 'Straßenkick' : 'Endstand' };
}
/** Welche Ansichten gibt es? Gespeicherte Berichte haben weder Belohnung noch Torszenen, das gehört zum Abend des Spiels. */
export const tabsOf = r => TABS.filter(([id]) => !r.past || !['gain', 'film'].includes(id));
export const tabBar = r => tabsOf(r).map(([id, n]) => `<button data-a="resTab:${id}" role="tab" aria-selected="${r.tab === id}" class="${r.tab === id ? 'on' : ''}">${n}${id === 'film' && r.clips?.length ? `<em>${r.clips.length}</em>` : ''}</button>`).join('');

const face = (r, p) => `<span class="mr-face" ${col(r.teams[p.team])}>${portrait(p)}</span>`, tagOf = p => (p.me ? '<small>du</small>' : p.bot ? '<small>Bot</small>' : ''), full = (r, p) => `<span class="mr-name"><b>${esc(p.name)}${crest(p)}</b>${tagOf(p)}</span>`;
/** Team und Rückennummer. Im 1 gegen 1 heißt das Team wie der Spieler, dann steht der Name nicht doppelt da. */
const shirt = (r, p) => [r.teams[p.team].name === p.name ? '' : esc(r.teams[p.team].name), p.nr ? `Nr. ${p.nr}` : ''].filter(Boolean).join(' · ');
const line = p => [p.st.g ? many(p.st.g, 'Tor', 'Tore') : '', p.st.a ? many(p.st.a, 'Vorlage', 'Vorlagen') : '', p.st.sv ? many(p.st.sv, 'Parade', 'Paraden') : ''].filter(Boolean).join(' · ');

const gk = (r, t) => `Torwart ${r.rep.pl.length === 2 ? 'von ' : ''}${esc(r.teams[t].name)}`;

// ---------- Überblick ----------
/** gain: Buchung des Servers (profile.last), solange sie fehlt null */
export function sumView(r, gain = null) {
  const { rep, a, teams } = r, who = j => rep.pl[j]?.n ?? '', mvp = a.players[a.mvp?.j], tile = (n, v, x = '', go = '') => `<${go ? `button data-a="resTab:${go}"` : 'div'} class="mr-tile"><small>${n}</small><b>${v}</b>${x ? `<span>${x}</span>` : ''}</${go ? 'button' : 'div'}>`;
  const goals = r.duel ? '' : rep.gl.length ? `<ul class="goals">${rep.gl.map(([t, by, as, sec, own, kind]) => `<li class="t${t}" ${col(teams[t])}><b>${minute(sec)}.</b> ${own ? `Eigentor ${esc(who(by))}` : esc(who(by)) || 'Tor'}${as >= 0 || kind ? `<small>${[as >= 0 ? `Vorlage ${esc(who(as))}` : '', GOALS[kind] || ''].filter(Boolean).join(' · ')}</small>` : ''}</li>`).join('')}</ul>` : '<p class="mr-dim">Keine Tore</p>';
  const rk = gain?.rk, tiles = [mvp ? tile('Bester Spieler', esc(mvp.name), `Note ${de(mvp.v)}`, 'mvp') : '', r.mine ? tile('Deine Note', de(r.mine.v), line(r.mine) || 'ohne Tor', 'note') : '', a.sec ? tile('Spielzeit', time(a.sec)) : '', gain ? tile('Erfahrung', gain.xp ? `+${num(gain.xp)} XP` : 'Keine XP', gain.lv[1] > gain.lv[0] ? `Stufe ${gain.lv[1]} erreicht` : '', 'gain') : '', gain?.c?.n ? tile('Münzen', `+${num(gain.c.n)}`, `Guthaben ${num(gain.c.b)}`, 'gain') : '', rk ? tile('Rangpunkte', `${rk.d < 0 ? '−' : '+'}${num(rk.d)}`, `${num(rk.from)} → ${num(rk.to)}`, 'gain') : ''].join('');
  return `<div class="final"><div ${col(teams[0])} class="${rep.w === 0 ? 'win' : ''}"><span>${esc(teams[0].name)}</span></div><b>${rep.sc[0]}<i>:</i>${rep.sc[1]}</b><div ${col(teams[1])} class="${rep.w === 1 ? 'win' : ''}"><span>${esc(teams[1].name)}</span></div></div>
    ${shots(r)}<div class="mr-tiles">${tiles}</div>${goals}${r.folk?.length ? `<button data-a="fair:match" class="rep">${icon('flag')}Spieler melden</button>` : ''}`;
}
/** Freistoß-Duell: jeder Schuss als Zeichen */
const shots = r => (r.duel && r.rep.du ? `<ul class="rounds">${r.rep.du.map((res, j) => `<li ${col(r.teams[r.rep.pl[j].t])}><span>${esc(r.rep.pl[j].n)}</span>${res.map(x => `<i class="${x ? 'g' : 'x'}" title="${x ? 'Treffer' : 'kein Tor'}">${icon(x ? 'check' : 'close')}</i>`).join('')}</li>`).join('')}</ul>` : '');

// ---------- Teams ----------
/** Gruppen von Vergleichen: [Name, Wert links, Wert rechts, Einheit, weniger ist besser] */
function duels(r) {
  const { a, rep, duel, street } = r, [p, q] = a.teams, s = (n, k, low) => [n, p[k], q[k], '', low], rate = (n, f, g) => [n, pct(f(p), g(p)), pct(f(q), g(q)), ' %'], two = rep.pl.length > 2;
  if (duel) return [['Duell', [['Treffer', ...rep.sc, ''], s('Schüsse', 'sh'), rate('Trefferquote', x => x.g, x => x.sh), ['Paraden', ...a.saves, '']]]];
  return [['Angriff', [...(a.poss ? [['Ballbesitz', ...a.poss, ' %']] : []), ['Tore', ...rep.sc, ''], s('Schüsse', 'sh'), s('Aufs Tor', 'so'), s('Daneben', 'of', 1), s('Geblockt', 'bl', 1), rate('Schussgenauigkeit', x => x.so, x => x.so + x.of + x.bl)]],
    ...(two ? [['Passspiel', [s('Angekommene Pässe', 'ps'), s('Fehlpässe', 'pf', 1), rate('Passgenauigkeit', x => x.ps, x => x.ps + x.pf)]]] : []),
    ['Zweikampf', [s('Dribblings gelungen', 'dr'), s('Dribblings misslungen', 'df', 1), s('Gewonnene Zweikämpfe', 'dw'), s('Abgefangene Pässe', 'ic'), s('Ballverluste', 'lo', 1)].filter(x => two || x[0] !== 'Abgefangene Pässe')],
    ...(street ? [] : [['Torwart und Fairness', [['Paraden', ...a.saves, ''], s('Fouls', 'fl', 1), s('Gelbe Karten', 'y', 1), s('Rote Karten', 'r', 1)]]])];
}
export function teamView(r) {
  const row = ([n, a, b, u, low]) => { const x = a ?? 0, y = b ?? 0, m = Math.max(x, y) || 1, lead = a === null || b === null || x === y ? 0 : (x > y) !== !!low ? 1 : 2, v = z => (z === null ? '–' : z + u); return `<div class="mr-row"><dd class="${lead === 1 ? 'on' : ''}">${v(a)}</dd><dt>${n}</dt><dd class="${lead === 2 ? 'on' : ''}">${v(b)}</dd><i><u style="width:${Math.round(x / m * 100)}%"></u></i><i><u style="width:${Math.round(y / m * 100)}%"></u></i></div>`; };
  return `<div class="mr-vs" style="--a:${esc(r.teams[0].color)};--b:${esc(r.teams[1].color)}"><header><b>${esc(r.teams[0].name)}</b><strong>${r.rep.sc[0]} : ${r.rep.sc[1]}</strong><b>${esc(r.teams[1].name)}</b></header>${duels(r).map(([h, l]) => `<section><h2>${h}</h2><dl>${l.map(row).join('')}</dl></section>`).join('')}</div>${r.a.poss ? `<p class="mr-dim">Ballbesitz zählt nur, solange ein Team den Ball sicher hat. Frei war er ${r.a.free} % der Zeit.</p>` : ''}`;
}

// ---------- Spieler ----------
function values(r, p) {
  const s = p.st, two = r.rep.pl.length > 2; if (r.duel) return [['Als Schütze', [['Treffer', s.g], ['Schüsse', s.sh], ['Trefferquote', pct(s.g, s.sh), '%']]], ['Als Torwart', [['Paraden', s.sv]]]];
  return [['Angriff', [['Tore', s.g], ...(two ? [['Vorlagen', s.a]] : []), ['Schüsse', s.sh], ['Aufs Tor', s.so], ['Genauigkeit', pct(s.so, s.so + s.of + s.bl), '%']]], ...(two ? [['Passspiel', [['Angekommen', s.ps], ['Fehlpässe', s.pf], ['Genauigkeit', pct(s.ps, s.ps + s.pf), '%']]]] : []),
    ['Ball und Zweikampf', [['Dribblings', s.dr], ['Misslungen', s.df], ['Zweikämpfe gewonnen', s.dw], ['Ballverluste', s.lo], ...(two ? [['Abgefangen', s.ic]] : [])]], ['Einsatz', [['Spielzeit', time(s.mt)], ['Strecke', `${num(s.di)} m`], ...(r.street ? [] : [['Fouls', s.fl], ['Gelb', s.y], ['Rot', s.r]])]]];
}
export function playerView(r) {
  const l = r.a.players, p = l[r.pick] || r.mine || l[0]; return `<div class="mr-pick" role="tablist">${l.map(q => `<button data-a="resWho:${q.j}" class="${q === p ? 'on' : ''}" aria-pressed="${q === p}">${face(r, q)}${full(r, q)}${mark(q.v)}</button>`).join('')}</div>
    <article class="mr-card" ${col(r.teams[p.team])}><header>${full(r, p)}<span class="mr-dim">${shirt(r, p)}</span>${mark(p.v, ' big')}</header>${values(r, p).map(([h, v]) => `<section><h2>${h}</h2><dl class="mr-vals">${v.map(([n, x, u = '']) => `<div><dd>${x === null ? '–' : x}${x === null || !u ? '' : ' ' + u}</dd><dt>${n}</dt></div>`).join('')}</dl></section>`).join('')}</article>`;
}

// ---------- Noten ----------
export function gradeView(r) {
  const l = [...r.a.players.map(p => ({ ...p, head: face(r, p) + full(r, p) })), ...r.a.keepers.map(k => ({ ...k, head: `<span class="mr-face gk" ${col(r.teams[k.team])}>${icon('glove')}</span><span class="mr-name"><b>${gk(r, k.team)}</b><small>${many(k.saves, 'Parade', 'Paraden')}, ${many(k.against, 'Gegentor', 'Gegentore')}</small></span>` }))].sort((a, b) => b.v - a.v);
  return `<ol class="mr-grades">${l.map(p => `<li ${col(r.teams[p.team])} class="${p.me ? 'me' : ''}">${p.head}${mark(p.v)}<p>${p.parts.length ? p.parts.map(([n, v]) => `<span class="${v < 0 ? 'neg' : ''}">${n} <em>${sign(v)}</em></span>`).join('') : 'Keine besonderen Aktionen'}</p></li>`).join('')}</ol><p class="mr-dim">Jede Note beginnt bei ${de(BASE)}. Was dazukommt oder abgeht, steht darunter. Höchstens 10,0, mindestens 1,0.</p>`;
}

// ---------- MVP und Auszeichnungen ----------
export function awardView(r) {
  const p = r.a.players[r.a.mvp?.j]; if (!p) return '<p class="empty">Für dieses Spiel gibt es keinen besten Spieler.</p>'; const why = r.a.mvp.why, name = j => `${esc(r.rep.pl[j].n)}`;
  const text = w => ({ goals: () => many(w.n, r.duel ? 'Treffer' : 'Tor', r.duel ? 'Treffer' : 'Tore'), maker: () => [w.n ? many(w.n, 'Vorlage', 'Vorlagen') : '', many(w.more || 0, 'Pass', 'Pässe')].filter(Boolean).join(', '), keeper: () => many(w.n, 'Parade', 'Paraden'), wall: () => `${w.n} Ballgewinne`, dribble: () => `${w.n} gelungene Dribblings` })[w.id]();
  return `<article class="mr-mvp" ${col(r.teams[p.team])}><p>Bester Spieler</p><h2>${esc(p.name)}</h2><span class="mr-dim">${shirt(r, p)}${p.me ? ' · du' : ''}</span>${mark(p.v, ' big')}<strong>${line(p) || 'Starke Leistung ohne Tor'}</strong>${why.length ? `<ul>${why.map(w => `<li>${w}</li>`).join('')}</ul>` : ''}</article>
    ${r.a.awards.length ? `<ul class="mr-awards">${r.a.awards.map(w => { const t = w.j === undefined ? w.team : r.rep.pl[w.j].t; return `<li ${col(r.teams[t])}>${icon(AWARD[w.id][0])}<div><small>${AWARD[w.id][1]}</small><b>${w.j === undefined ? gk(r, t) : name(w.j)}</b><span>${text(w)}</span></div></li>`; }).join('')}</ul>` : ''}`;
}

// ---------- Torszenen ----------
export function clipView(r) {
  const l = r.clips || []; if (!l.length) return `<p class="empty">${r.duel ? 'Kein Treffer und keine Parade in diesem Duell.' : 'In diesem Spiel fiel kein Tor.'}</p>`; const who = j => esc(r.rep.pl[j]?.n ?? '');
  return `<button data-a="film:0" class="primary mr-all">${icon('play')}Alle ansehen</button><ul class="mr-clips">${l.map((c, i) => { const save = c.k === 'save', t = save ? r.rep.pl[c.gk]?.t ?? 1 - c.t : c.t; return `<li><button data-a="film:${i}" ${col(r.teams[t])}>${icon(save ? 'glove' : 'play')}<span class="mr-name"><b>${save ? `Parade ${who(c.gk)}` : c.own ? `Eigentor ${who(c.by)}` : who(c.by) || 'Tor'}</b><small>${[r.duel ? `Schuss ${c.sec + 1}` : `${minute(c.sec)}. Minute`, save ? `gegen ${who(c.by)}` : GOALS[c.kind] || '', !save && c.as >= 0 ? `Vorlage ${who(c.as)}` : ''].filter(Boolean).join(' · ')}</small></span><strong>${c.sc[0]} : ${c.sc[1]}</strong></button></li>`; }).join('')}</ul><p class="mr-dim">Die Szenen bleiben, bis du das nächste Spiel beginnst oder ins Hauptmenü gehst.</p>`;
}

/** Inhalt der gewählten Ansicht. gains: fertiges HTML der Belohnung (ladder.js) */
export function bodyView(r, gain, gains = '') { return ({ sum: () => sumView(r, gain), team: () => teamView(r), who: () => playerView(r), note: () => gradeView(r), mvp: () => awardView(r), film: () => clipView(r), gain: () => gains })[r.tab](); }

// ---------- Historie im Profil ----------
/** Entwicklung: Noten der letzten Spiele als Säulen, älteste links. Dazu Schnitt, Bilanz und MVP-Titel dieser Spiele. */
export function formView(hist) {
  const l = hist.filter(h => h.rt).slice(0, 20).reverse(); if (l.length < 2) return ''; const avg = a => a.reduce((s, h) => s + h.rt, 0) / a.length / 10, half = Math.floor(l.length / 2), trend = l.length >= 6 ? avg(l.slice(-half)) - avg(l.slice(0, half)) : 0, won = l.filter(h => h.w).length;
  return `<section class="mr-form"><header><h2>Deine Entwicklung</h2><p><b>${de(avg(l))}</b> Note im Schnitt${Math.abs(trend) >= 0.1 ? ` <span class="${trend > 0 ? 'up' : 'down'}">${sign(trend)} zuletzt</span>` : ''}</p><p><b>${won}</b> von ${l.length} gewonnen</p><p><b>${l.filter(h => h.mvp).length}</b>-mal MVP</p></header>
    <div class="mr-chart" role="img" aria-label="Noten der letzten ${l.length} Spiele, älteste zuerst: ${l.map(h => de(h.rt / 10)).join(', ')}"><i class="ln" style="bottom:${(6 - 1) / 9 * 100}%"><em>6</em></i>${l.map((h, i) => `<span class="${h.w ? 'w' : 'l'}" title="${h.w ? 'Sieg' : 'Niederlage'} ${h.sc[0]} : ${h.sc[1]}, Note ${de(h.rt / 10)}"><u style="height:${Math.max(2, (h.rt / 10 - 1) / 9 * 100).toFixed(1)}%">${i === l.length - 1 ? `<b>${de(h.rt / 10)}</b>` : ''}</u><small>${h.w ? 'S' : 'N'}</small></span>`).join('')}</div></section>`;
}
export const modeName = m => MODE[m] || '';
