// Shop und Inventar als HTML. Reine Funktionen ohne Browser (test/menu.test.js). Ablauf: shop.js, Katalog und Preise: shared/shop.js.
// Guthaben und Besitz kommen immer vom Server (Profil). Der Browser zeigt sie nur.
import { icon } from './icons.js';
import { esc } from './views.js';
import { KIND, WEAR, nameOf, pic, worn } from './season.js';
import { ACHIEVEMENTS } from '../shared/progress.js';
import { BADGE, HAIR, PART, PLAYERS } from '../shared/roster.js';
import { PRIZE, allowed, seasonName } from '../shared/season.js';
import { BOTS, DAILY, PAY, RARE, SHOP, WARE } from '../shared/shop.js';

const num = n => String(Math.abs(n | 0)).replace(/\B(?=(\d{3})+$)/g, '.');
export const coins = n => `<span class="coins">${icon('coin')}${num(n)}</span>`;
/** Abteilungen: Name und Arten von Gegenständen */
export const CATS = [['Alles', Object.keys(KIND)], ['Trikots', ['kit']], ['Schuhe', ['boots']], ['Kopf', ['hair', 'tint', 'face']], ['Outfit', ['neck', 'limb', 'gear']], ['Jubel', ['cheer']], ['Profil', ['ava', 'frame', 'emblem', 'title']]];
export const SORTS = [[['pick', 'Empfohlen'], ['cheap', 'Günstig zuerst'], ['dear', 'Teuer zuerst'], ['rare', 'Seltenheit']], [['new', 'Neueste zuerst'], ['rare', 'Seltenheit'], ['kind', 'Nach Art'], ['name', 'Von A bis Z']]];
const FROM = ['Alle', 'Aus dem Shop', 'Aus Saisons', 'Für Erfolge'];
export const itemOf = k => { const [kind, i] = k.split(/[:.]/); return [kind, kind === 'title' ? i : +i]; }, keyOf = it => it.join(':');
const wareOf = it => WARE.get(keyOf(it)), won = id => ACHIEVEMENTS.find(a => a.id === id);
/** Woher ein Teil kommt: 1 Shop, 2 Saison, 3 Erfolg, 0 Grundausstattung */
export const source = it => { const w = wareOf(it); return w ? (w.ach ? 3 : 1) : PRIZE.has(keyOf(it)) || (it[0] === 'emblem' && it[1] > BADGE) ? 2 : 0; };
/** Was übrig bleibt, wenn man etwas ablegt: die Grundausstattung des gewählten Spielers */
export const bare = (kind, look) => (kind === 'title' ? '' : kind === 'hair' || kind === 'boots' ? PLAYERS[look[0]][kind] : 0);

// ---------- Listen ----------
const rank = it => wareOf(it)?.rare || (source(it) ? 2 : 0), by = { cheap: (a, b) => a.cost - b.cost || a.at - b.at, dear: (a, b) => b.cost - a.cost || a.at - b.at, rare: (a, b) => b.rare - a.rare || a.at - b.at, pick: (a, b) => a.of - b.of || a.at - b.at };      // Empfohlen: bunt gemischt, erst von jeder Art das erste Teil
/** Angebot einer Abteilung. s: { cat, sort, hide } · hide: Gekauftes ausblenden */
export function offers(p, s) { return SHOP.map((w, at) => ({ ...w, at, of: SHOP.slice(0, at).filter(q => q.kind === w.kind).length, it: [w.kind, w.i] })).filter(w => CATS[s.cat][1].includes(w.kind) && !(s.hide && p?.own[w.id])).sort(by[s.sort] || by.pick); }
/** Besitz einer Abteilung. s: { cat, sort, from } */
export function hoard(p, s) {
  const kinds = Object.keys(KIND), l = Object.entries(p?.own || {}).map(([k, t]) => ({ id: k, it: itemOf(k), t })).filter(e => CATS[s.cat][1].includes(e.it[0]) && (!s.from || source(e.it) === s.from)), order = { new: (a, b) => b.t - a.t, rare: (a, b) => rank(b.it) - rank(a.it), kind: (a, b) => kinds.indexOf(a.it[0]) - kinds.indexOf(b.it[0]), name: (a, b) => nameOf(a.it).localeCompare(nameOf(b.it), 'de') };
  return l.sort((a, b) => (order[s.sort] || order.new)(a, b) || a.id.localeCompare(b.id));
}

// ---------- Startseite des Shops ----------
const DAY = 864e5, dice = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822507); return (h ^ (h >>> 13)) >>> 0; };
/** Hervorgehobene Teile: zwei seltene je Woche (ab Montag), sechs je Tag, jedes von anderer Art. Reine Anzeige aus der Serverzeit: Alles bleibt immer zu haben und kostet immer gleich viel. */
export function spots(t) {
  const day = Math.floor(t / DAY), week = Math.floor((day + 3) / 7), draw = (l, seed, n) => { const out = [], kinds = new Set(); for (const w of l.map(w => [dice(`${seed}/${w.id}`), w]).sort((a, b) => a[0] - b[0] || (a[1].id < b[1].id ? -1 : 1)).map(e => e[1])) if (out.length < n && !kinds.has(w.kind)) { out.push(w.id); kinds.add(w.kind); } return out; };
  const free = SHOP.filter(w => !w.ach), top = draw(free.filter(w => w.rare > 2), 'w' + week, 2); return { top, daily: draw(free.filter(w => !top.includes(w.id)), 'd' + day, 6), week: (week * 7 + 4) * DAY - t, day: (day + 1) * DAY - t };
}
const left = ms => { const h = ms / 36e5; return h >= 48 ? `${Math.floor(h / 24)} Tagen` : h >= 1 ? `${Math.floor(h)} Std.` : `${Math.max(1, Math.ceil(ms / 6e4))} Min.`; }, title = (n, note) => `<header class="shead"><h2>${n}</h2><small>${note}</small></header>`;

const card = (it, own, sel, cls, foot, label) => `<button class="ware r${wareOf(it)?.rare || 0} k-${it[0]}${cls}${sel === keyOf(it) ? ' sel' : ''}" data-a="shopPick:${esc(it.join('.'))}" aria-pressed="${sel === keyOf(it)}" aria-label="${esc(`${KIND[it[0]]} ${nameOf(it)}, ${label}`)}"><span class="pc">${pic(it, own.look)}</span><b>${esc(nameOf(it))}</b><small>${KIND[it[0]]}</small><em>${foot}</em></button>`;
/** Regal: alle Angebote. own: { look, kit, title } */
export function shelfView(p, own, s, sel, t = 0) {
  const l = offers(p, s); if (!l.length) return '<p class="empty">Hier hast du schon alles. Schau in deinem Inventar nach.</p>';
  const show = (w, big = '') => { const on = worn(w.it, own), have = !!p?.own[w.id], poor = p && !w.ach && p.coins.b < w.cost; return card(w.it, own, sel, big + (have ? (on ? ' have on' : ' have') : poor ? ' poor' : ''), have ? `${icon('check')}${on ? 'Angelegt' : 'Gehört dir'}` : w.ach ? `${icon('lock')}Erfolg` : coins(w.cost), have ? (on ? 'angelegt' : 'gehört dir') : w.ach ? `für den Erfolg ${won(w.ach).name}` : `${w.cost} Münzen`); }, grid = (q, more = '') => `<div class="wares${more}">${q.map(w => show(w)).join('')}</div>`;
  if (s.cat || s.hide || s.sort !== 'pick') return grid(l);
  const h = spots(t), of = ids => ids.map(id => l.find(w => w.id === id)), rest = l.filter(w => !h.top.includes(w.id) && !h.daily.includes(w.id));
  return `${title('Highlights der Woche', `Neue in ${left(h.week)}`)}<div class="wares duo">${of(h.top).map(w => show(w, ' big')).join('')}</div>${title('Auswahl des Tages', `Neue in ${left(h.day)}`)}${grid(of(h.daily), ' six')}${title('Alles im Shop', 'Immer da, immer gleicher Preis')}${grid(rest)}`;
}
/** Inventar: erst was angelegt ist (view 0), sonst der Besitz (view 1) */
export function stockView(p, own, s, sel) {
  if (!p) return '<p class="empty">Dein Inventar erscheint, sobald der Server erreichbar ist.</p>';
  if (!s.view) return `<div class="slots">${CATS[s.cat][1].map(kind => { const i = kind === 'kit' ? own.kit : kind === 'title' ? own.title : own.look[PART[kind]], it = [kind, i], none = kind === 'title' ? !i : !i && !['kit', 'hair', 'boots'].includes(kind); return none ? `<button class="ware vac k-${kind}" data-a="shopFind:${kind}"><span class="pc">${icon('plus')}</span><small>${KIND[kind]}</small><b>Nichts angelegt</b><em>${icon('next')}</em></button>` : card(it, own, sel, ' have', icon('next'), 'angelegt'); }).join('')}</div>`;
  const l = hoard(p, s); if (!l.length) return `<p class="empty">${Object.keys(p.own).length ? 'Zu dieser Auswahl hast du noch nichts.' : 'Noch leer. Hier landet alles, was du kaufst, im Saisonpass abholst oder für Erfolge bekommst. Es bleibt für immer.'}</p>`;
  return `<div class="wares">${l.map(e => { const on = worn(e.it, own); return card(e.it, own, sel, on ? ' have on' : ' have', on ? `${icon('check')}Angelegt` : ['', 'Shop', 'Saison', 'Erfolg'][source(e.it)], on ? 'angelegt' : 'im Inventar'); }).join('')}</div>`;
}

// ---------- Auswahl ----------
const about = it => { const k = keyOf(it), w = WARE.get(k); if (w) return w.text; if (PRIZE.has(k)) { const [n, step] = PRIZE.get(k); return `Belohnung aus Saison ${n} „${seasonName(n)}“, Stufe ${step}.`; } return it[0] === 'emblem' && it[1] > BADGE ? `Abzeichen aus Saison ${it[1] - BADGE}.` : 'Gehört zur Grundausstattung.'; };
/** Einzelheiten und Knöpfe zum gewählten Teil. tried: Anzahl der Teile in der Anprobe, die man nicht trägt */
export function infoView(p, own, k, tried, lv = 1) {
  const reset = tried ? `<button class="quiet" data-a="shopReset">${icon('swap')}Anprobe beenden</button>` : ''; if (!k) return `<p class="lead">Tippe auf ein Teil, um es an deiner Figur zu sehen.</p>${reset}`;
  const it = itemOf(k), [kind, i] = it, w = WARE.get(k), have = !!p?.own[k] || (!source(it) && (kind === 'title' || allowed(kind, i, lv, p?.own))), on = worn(it, own), flat = ['ava', 'frame', 'emblem', 'title'].includes(kind), a = w?.ach && won(w.ach), swap = `<button class="quiet" data-a="shopFind:${kind}">${icon('swap')}Wechseln</button>`; let go = '';
  if (on) go = bare(kind, own.look) !== i ? `<button data-a="shopOff:${kind}">Ablegen</button>${swap}` : swap; else if (have) go = `<button class="primary" data-a="shopWear:${esc(it.join('.'))}">${WEAR[kind]}</button>`;
  else if (a) go = `<p class="lockline">${icon('lock')}<span><b>${esc(a.name)}</b> ${esc(a.text)}</span></p>`; else if (!p) go = '<p class="lockline">Kaufen geht, sobald der Server erreichbar ist.</p>'; else if (p.coins.b < w.cost) go = `<p class="lockline">${coins(w.cost)}<span>Dir fehlen noch ${num(w.cost - p.coins.b)} Münzen.</span></p>`; else go = `<button class="primary" id="shopBuy" data-a="shopBuy:${k.replace(':', '.')}">Kaufen ${coins(w.cost)}</button>`;
  return `${flat ? `<div class="bigpic k-${kind}">${pic(it, own.look)}</div>` : ''}<small class="rtag r${w?.rare || 0}">${w ? `${RARE[w.rare]} · ` : ''}${KIND[kind]}${on ? `<span class="yes"> · ${icon('check')}Angelegt</span>` : ''}</small><h2>${esc(nameOf(it))}</h2><p class="lead">${esc(about(it))}${kind === 'tint' && HAIR[own.look[1]] === 'Glatze' ? ' Auf einer Glatze sieht man sie nicht, deshalb trägt deine Figur dazu einen Seitenscheitel.' : ''}</p><div class="go">${go}${reset}</div>`;
}

// ---------- Münzen ----------
const when = t => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' }), why = w => (w === 'm' ? 'Match' : w === 'c' ? 'Turnier' : w === 't' ? 'Training' : w === 'l' ? 'Karriere' : WARE.has(w) ? `${KIND[w.split(':')[0]]} „${nameOf(itemOf(w))}“` : 'Einkauf');
export function purseView(p, t) {
  if (!p) return '<p class="empty">Dein Guthaben erscheint, sobald der Server erreichbar ist.</p>'; const c = p.coins, today = Math.floor(t / 864e5) === c.d ? c.n : 0, row = (n, v) => `<li><span>${n}</span><b>${v}</b></li>`;
  return `<section><h2>So bekommst du Münzen</h2><ul class="earn">${row('Online-Match beendet', `+${PAY.match}`)}${row('Sieg', `+${PAY.win}`)}${row(`Je Tor, höchstens ${PAY.goals}`, `+${PAY.goal}`)}${row(`Match gegen Bots, höchstens ${BOTS} am Tag`, `+${PAY.bots}`)}${row('Tagesaufgabe', `+${PAY.d}`)}${row('Wochenaufgabe', `+${PAY.w}`)}${row('Saisonaufgabe', `+${PAY.s}`)}${row('Alle Aufgaben eines Tages oder einer Woche', `+${PAY.dayAll} / +${PAY.weekAll}`)}${row('Neue Stufe', `+${PAY.level}`)}${row('Turnier, je nach Erfolg', 'ab +15')}</ul><p class="hint">Aus Matches gibt es höchstens ${DAILY} Münzen am Tag, heute hast du ${today}. Gegen immer denselben Gegner werden es weniger, Aufgeben bringt nichts, Übungsspiele auch nicht. Münzen kann man nicht mit Geld kaufen, und nichts im Shop macht dich im Spiel stärker.</p></section>
    <section><h2>Letzte Bewegungen</h2>${c.log.length ? `<ul class="earn log">${c.log.map(([at, n, w]) => `<li><time>${when(at)}</time><span>${esc(why(w))}</span><b class="${n < 0 ? 'out' : ''}">${n < 0 ? '−' : '+'}${num(n)}</b></li>`).join('')}</ul>` : '<p class="empty">Noch keine. Dein Startguthaben reicht für ein erstes Teil.</p>'}</section>`;
}
export const filterView = (tab, s, p) => {
  const pick = (id, l, v) => `<select data-shop="${id}" aria-label="${id === 'sort' ? 'Sortierung' : 'Herkunft'}">${l.map(([k, n]) => `<option value="${k}"${String(k) === String(v) ? ' selected' : ''}>${n}</option>`).join('')}</select>`, view = tab ? `<div class="seg" id="shopView"><button data-a="shopView:0" class="${s.view ? '' : 'on'}">Angelegt</button><button data-a="shopView:1" class="${s.view ? 'on' : ''}">Alles<em class="count">${p ? Object.keys(p.own).length || '' : ''}</em></button></div>` : '';
  return `${view}<div class="chips">${CATS.map(([n], i) => `<button data-a="shopCat:${i}" class="${i === s.cat ? 'on' : ''}" aria-pressed="${i === s.cat}">${n}</button>`).join('')}</div>${tab && !s.view ? '' : `<div class="sorts">${tab ? pick('from', FROM.map((n, i) => [i, n]), s.from) : `<label class="check"><input type="checkbox" data-shop="hide"${s.hide ? ' checked' : ''}> Gekauftes ausblenden</label>`}${pick('sort', SORTS[tab], s.sort)}</div>`}`;
};
/** Abschnitt nach dem Match. c: { n, parts, b } aus der Buchung */
export const coinPart = c => (c && (c.n || c.parts.length) ? `<section class="gcoins"><b>${coins(c.n)}<span>${c.n === 1 ? 'Münze' : 'Münzen'} verdient</span></b><p>${c.parts.map(([n, v]) => `<span>${esc(n)} <em>${v < 0 ? '−' : '+'}${num(v)}</em></span>`).join('')}</p><small>Guthaben: ${num(c.b)}</small></section>` : '');
/** Zeile unter „Shop“ im Hauptmenü */
export const shopLine = p => { if (!p) return 'Trikots, Schuhe und Jubel'; const n = SHOP.filter(w => !w.ach && !p.own[w.id] && w.cost <= p.coins.b).length; return n ? `${n} ${n === 1 ? 'Teil' : 'Teile'} kannst du dir leisten` : 'Neue Ausrüstung für Münzen'; };
