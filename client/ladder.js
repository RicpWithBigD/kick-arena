// Fortschritt und Wettbewerb als HTML: Rangkarten, Weltrangliste, Rangübersicht, Erfolge, Belohnungen, Gewinn nach dem Match.
// Reine Funktionen ohne Browser (test/menu.test.js). Alle Werte kommen vom Server; hier wird nur angezeigt.
import { CUP_WHY } from '../shared/cup.js';
import { icon, badge } from './icons.js';
import { crest, esc, levelBar, portrait } from './views.js';
import { ACHIEVEMENTS, PLACE, RANKED, START, STEP, TIERS, TITLES, WHY, count, placed, share, rankByCode, rankOf, titleName, titleOpen } from '../shared/progress.js';
import { gainPart } from './season.js';
import { coinPart } from './wares.js';
import { dayGain } from './career.js';
import { BOOTS } from '../shared/roster.js';
import { levelOf } from '../shared/stats.js';

const NAME = { 1: '1 gegen 1', 2: '2 gegen 2' }, num = n => String(n).replace(/\B(?=(\d{3})+$)/g, '.'), signed = d => (d < 0 ? '−' : '+') + Math.abs(d), bar = v => `<i class="gauge"><u style="width:${Math.round(Math.min(1, Math.max(0, v)) * 100)}%"></u></i>`;
/** Rang mit Fortschritt zur nächsten Stufe. e: Bewertung eines Modus */
export function rankInfo(e) {
  if (!placed(e)) return { code: -1, tier: -1, name: 'Ohne Rang', part: e.n / PLACE, line: `Einstufung: ${e.n} von ${PLACE} Spielen` };
  const r = rankOf(e.p); if (!r.need) return { ...r, part: 1, line: 'Höchster Rang' }; return { ...r, part: r.at / r.need, line: `Noch ${TIERS[0][1] + (r.code + 1) * STEP - e.p} bis ${r.next}` };
}
export function rankCard(e, mode, spot = 0) {
  const r = rankInfo(e); return `<div class="rcard tier${r.tier}">${badge(r.code, e.n)}<div><small>${NAME[mode]}</small><b>${r.name}</b>${r.code < 0 ? '' : `<strong>${num(e.p)} Punkte</strong>`}${bar(r.part)}<span>${r.line}</span><span class="wl">${e.w} ${e.w === 1 ? 'Sieg' : 'Siege'} · ${e.l} ${e.l === 1 ? 'Niederlage' : 'Niederlagen'}${spot ? ` · Platz ${num(spot)}` : ''}</span></div></div>`;
}

// ---------- Weltrangliste ----------
export function boardView(d) {
  if (!d) return '<p class="empty">Rangliste wird geladen …</p>'; if (!d.total) return `<p class="empty">Noch ist niemand eingestuft. Spiele ${PLACE} Matches über „Spielen“ im ${NAME[d.mode]}, dann stehst du hier als Erstes.</p>`;
  const row = r => `<tr class="${r.me ? 'me ' : ''}${r.pos < 4 ? 'p' + r.pos : ''}"><td>${num(r.pos)}</td><th>${portrait(r, rankByCode(r.rk).tier)}<span class="who"><b>${esc(r.name)}${crest(r)}${r.me ? '<em>du</em>' : ''}</b><small>Stufe ${r.lv | 0}${titleName(r.title) ? ' · ' + esc(titleName(r.title)) : ''}<i>${esc(r.tag)}</i></small></span></th><td class="rk"><span>${badge(r.rk)}<b>${rankByCode(r.rk).name}</b></span></td><td>${num(r.w)}</td><td>${num(r.l)}</td><td class="pts">${num(r.p)}</td></tr>`;
  const go = (p, i, label, off) => `<button data-a="page:${p}" aria-label="${label}" ${off ? 'disabled' : ''}>${i}</button>`, me = d.rows.some(r => r.me);
  return `<table class="ladder"><thead><tr><th scope="col">Platz</th><th scope="col">Spieler</th><th scope="col">Rang</th><th scope="col"><abbr title="Siege">S</abbr></th><th scope="col"><abbr title="Niederlagen">N</abbr></th><th scope="col">Punkte</th></tr></thead><tbody>${d.rows.map(row).join('')}</tbody></table>
    <nav class="pager" aria-label="Seiten">${go(0, 'Spitze', 'Zur Spitze der Rangliste', !d.page)}${go(d.page - 1, icon('back'), 'Vorige Seite', !d.page)}<span>${d.page + 1} von ${num(d.pages)}</span>${go(d.page + 1, icon('next'), 'Nächste Seite', d.page >= d.pages - 1)}${d.spot ? go('me', 'Mein Platz', 'Seite mit meinem Platz', me) : ''}</nav>`;
}
/** Alle Ränge auf einen Blick, der eigene hervorgehoben. */
export function tiersView(e) {
  const own = rankInfo(e); return `<div class="tiers">${TIERS.map(([n, from], i) => `<div class="tcard tier${i}${own.tier === i ? ' on' : ''}${own.tier > i ? ' done' : ''}">${badge(own.tier === i ? own.code : i * 3 + (i < 5 ? 2 : 0))}<b>${own.tier === i ? own.name : n}</b><small>${i ? `ab ${num(from)}` : `unter ${num(TIERS[1][1])}`} Punkte</small>${own.tier === i ? bar(own.part) + `<small>${own.line}</small>` : ''}</div>`).join('')}</div>
    <ul class="rules"><li><b>Gewertet</b> wird jedes Match über „Spielen“, 1 gegen 1 und 2 gegen 2 getrennt. Private Lobbys, Bots und Freistoß-Duelle bringen nur XP.</li><li><b>Start</b> bei ${num(START)} Punkten, nach ${PLACE} Spielen steht dein erster Rang fest.</li><li><b>Gegnerstärke zählt:</b> Ein Sieg gegen Bessere bringt mehr, eine Niederlage gegen Schwächere kostet mehr. Im 2 gegen 2 zählt der Schnitt des Teams.</li><li><b>Verlassen</b> gilt als Niederlage. Gegen denselben Gegner zählen am Tag drei Spiele voll und zwei halb.</li></ul>`;
}

// ---------- Erfolge und Belohnungen ----------
/** Alles, was es mit Stufen gibt, aufsteigend: [Stufe, Art, Name] */
export const ROAD = [...TITLES.filter(t => t.lv > 1).map(t => [t.lv, 'Titel', t.name]), ...BOOTS.filter(b => b[4]).map(b => [b[4], 'Schuhe', b[0]])].sort((a, b) => a[0] - b[0]);
export const rewardsFor = (from, to) => ROAD.filter(r => r[0] > from && r[0] <= to);
export function nextReward(xp) { const lv = levelOf(xp).lv, r = ROAD.find(q => q[0] > lv); return r ? `Ab Stufe ${r[0]}: ${r[1]} „${r[2]}“` : 'Alle Stufenbelohnungen freigespielt'; }
export function achieveView(p) {
  const lv = levelOf(p.xp).lv, open = ACHIEVEMENTS.filter(a => p.ach[a.id]).length, day = t => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
  const card = a => { const t = p.ach[a.id], n = t ? a.need : count(p, a), gift = TITLES.find(q => q.ach === a.id); return `<li class="${t ? 'got' : ''}"><i>${icon(t ? a.icon : 'lock')}</i><div><b>${a.name}</b><p>${a.text}</p>${t ? `<small>Erreicht am ${day(t)}</small>` : `${bar(share(p, a))}<small>${num(n)} von ${num(a.need)}</small>`}${gift ? `<small class="gift">Titel „${gift.name}“</small>` : ''}</div></li>`; };
  return `<h2>Belohnungen für Stufen</h2><ol class="road">${ROAD.map(([l, kind, name]) => `<li class="${l <= lv ? 'got' : ''}"><b>${l}</b><span>${name}</span><small>${kind}</small></li>`).join('')}</ol>
    <h2>Erfolge <small>${open} von ${ACHIEVEMENTS.length}</small></h2><ul class="achs">${[...ACHIEVEMENTS].sort((a, b) => (p.ach[b.id] || 0) - (p.ach[a.id] || 0) || share(p, b) - share(p, a)).map(card).join('')}</ul>`;
}
export const titleOptions = p => `<option value="">Ohne Titel</option>${TITLES.filter(t => titleOpen(p, t.id)).map(t => `<option value="${t.id}"${p.title === t.id ? ' selected' : ''}>${t.name}</option>`).join('')}`;
/** Startseite des Profils: beide Ränge, Bestwerte, frische Erfolge. */
export function overview(p) {
  const b = p.best, tile = (v, n) => `<div><b>${v}</b><span>${n}</span></div>`, fresh = Object.entries(p.ach).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([id]) => ACHIEVEMENTS.find(a => a.id === id)).filter(Boolean), hi = Math.max(...RANKED.map(m => p.r[m].hi));
  return `<div class="rcards">${RANKED.map(m => `<button data-a="board:${m}" aria-label="Rangliste ${NAME[m]} öffnen">${rankCard(p.r[m], m)}</button>`).join('')}</div>
    <h2>Bestwerte</h2><div class="tiles6 five">${tile(b.g, 'Tore im Match')}${tile(b.a, 'Vorlagen im Match')}${tile(b.diff ? '+' + b.diff : '–', 'Höchster Sieg')}${tile(b.streak, 'Siege in Folge')}${tile(hi ? num(hi) : '–', 'Höchste Punkte')}</div>
    ${fresh.length ? `<h2>Zuletzt freigespielt</h2><ul class="achs few">${fresh.map(a => `<li class="got"><i>${icon(a.icon)}</i><div><b>${a.name}</b><p>${a.text}</p></div></li>`).join('')}</ul>` : ''}`;
}

// ---------- Nach dem Match ----------
/** l: Buchung des Servers (applyResult in shared/progress.js, l.s aus shared/season.js) · p: Profil danach */
export function gainView(l, p) {
  const up = l.lv[1] > l.lv[0], gifts = [...rewardsFor(...l.lv).map(r => `${r[1]} „${r[2]}“`), ...l.ach.flatMap(id => TITLES.filter(t => t.ach === id).map(t => `Titel „${t.name}“`))]; let rank = '';
  if (l.car) rank = dayGain(l.car); else if (l.rk) {
    const e = { ...p.r[l.rk.mode], p: l.rk.to, n: l.rk.n }, r = rankInfo(e), was = l.rk.n > PLACE ? rankOf(l.rk.from).code : -1, move = r.code < 0 || was < 0 ? 0 : Math.sign(r.code - was);
    rank = `<section class="grk tier${r.tier}">${badge(r.code, e.n)}<div><b>${r.code >= 0 && was < 0 ? `Eingestuft: ${r.name}` : move > 0 ? `Aufstieg: ${r.name}` : move < 0 ? `Abstieg: ${r.name}` : r.name}</b><strong class="${l.rk.d < 0 ? 'down' : 'up'}">${signed(l.rk.d)}<small>${num(l.rk.to)} Punkte</small></strong>${bar(r.part)}<span>${r.line}</span></div></section>`;
  } else rank = l.why ? `<section class="grk none"><p>${(l.cup ? CUP_WHY : WHY)[l.why] || ''}</p></section>` : '';
  return `<div class="gains"><section class="gxp"><b class="gain">${l.xp ? `+${l.xp} XP` : 'Keine XP'}</b><p>${l.parts.map(([n, v]) => `<span>${esc(n)} <em>${signed(v)}</em></span>`).join('')}</p>${levelBar(p.xp)}${up ? `<strong class="lvup">Stufe ${l.lv[1]} erreicht</strong>` : ''}</section>${rank}
    ${l.ach.length || gifts.length ? `<section class="gach">${l.ach.map(id => ACHIEVEMENTS.find(a => a.id === id)).filter(Boolean).map(a => `<span title="${esc(a.text)}">${icon(a.icon)}${a.name}</span>`).join('')}${gifts.length ? `<small>Freigespielt: ${gifts.join(', ')}</small>` : ''}</section>` : ''}${coinPart(l.c)}${gainPart(l.s, p.now)}</div>`;
}
