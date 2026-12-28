// Freunde, Anfragen, Suche, Spielerkarte, Einladungen und Gruppe als HTML. Reine Funktionen ohne Browser (test/menu.test.js), Ablauf: friends.js.
// Alle Angaben kommen vom Server, fremde Namen und Kennungen laufen immer durch esc().
import { badge, icon } from './icons.js';
import { esc, ago, MODE } from './views.js';
import { rankInfo } from './ladder.js';
import { rankByCode, titleName } from '../shared/progress.js';

const many = (n, one, more) => `${n} ${n === 1 ? one : more}`, KIND = { rank: 'Rangliste ', cup: 'Turnier ', quick: '', lobby: '' };
const mode = p => (MODE[p.mode] ? (KIND[p.kind] || '') + MODE[p.mode] : '');
/** Was ein Freund gerade tut, in Worten. Farbe allein sagt es nie. */
export function statusLine(p, now = Date.now()) {
  if (p.s === 'match') return `Im Match${mode(p) ? ' · ' + mode(p) : ''}`; if (p.s === 'seek') return `Sucht ein Match${mode(p) ? ' · ' + mode(p) : ''}`; if (p.s === 'lobby') return `In einer Lobby${p.size ? ` · ${p.n | 0} von ${p.size | 0}` : ''}`;
  if (p.s === 'solo') return 'Übt gegen Bots'; if (p.s === 'menu') return 'Im Hauptmenü'; if (p.s === 'on') return 'Online, Spiel im Hintergrund'; return p.t ? `Zuletzt online ${ago(p.t, now)}` : 'Offline';
}
const online = p => !!p.s && p.s !== 'off', kind = p => (p.s === 'lobby' && p.open ? 'open' : online(p) ? p.s : 'off'), ORDER = ['open', 'menu', 'solo', 'lobby', 'seek', 'match', 'on'];
/** Reihenfolge online: zuerst, wer sofort mitspielen kann. */
export const sorted = l => { const by = (a, b) => (a.name + a.id < b.name + b.id ? -1 : 1); return { on: l.filter(online).sort((a, b) => ORDER.indexOf(kind(a)) - ORDER.indexOf(kind(b)) || by(a, b)), off: l.filter(p => !online(p)).sort((a, b) => (b.t || 0) - (a.t || 0) || by(a, b)) }; };
/** Wie jemand zu mir steht: 'friend' | 'in' (hat angefragt) | 'out' (angefragt) | 'block' | '' */
export const bond = (d, id) => (['friends', 'in', 'out', 'blocks'].find(k => d?.[k].some(p => p.id === id)) || '').replace('friends', 'friend').replace('blocks', 'block');

export const face = p => `<span class="hex tier${p.rk >= 0 ? Math.floor(p.rk / 3) : -1}"><img alt="" data-look="${esc((p.look || [0, 0, 0, 0, 0]).join('.'))}"></span>`;
const under = p => [p.rk >= 0 ? rankByCode(p.rk | 0).name : `Stufe ${p.lv | 0}`, titleName(p.title)].filter(Boolean).join(' · ');
const btn = (a, text, cls = '', label = '') => `<button data-a="${a}"${cls ? ` class="${cls}"` : ''}${label ? ` aria-label="${esc(label)}"` : ''}>${text}</button>`;
/** Knopf „Nachricht“ mit der Zahl der ungelesenen. n: Zahl */
export const sayBtn = (p, n = 0, word = 0) => btn(`talk:${esc(p.id)}`, `${icon('chat')}${word ? '<span>Nachricht</span>' : ''}${n ? `<em class="count">${n > 99 ? '99+' : n | 0}</em>` : ''}`, word ? 'say' : 'x say', `${p.name} schreiben${n ? `, ${n | 0} ungelesen` : ''}`);
/** Eine Zeile. line: zweite Zeile (fertiges HTML) · acts: Knöpfe rechts */
const row = (p, line, acts, x) => `<li class="pal s-${x.st || 'none'}${x.sel === p.id ? ' sel' : ''}"><button class="pmain" data-a="pal:${esc(p.id)}" aria-label="${esc(p.name)}, Einzelheiten">${face(p)}<span><b>${esc(p.name)}</b><small>${line}</small></span></button>${acts ? `<span class="pacts">${acts}</span>` : ''}</li>`;

/** Knopf zum gemeinsamen Spielen, passend zum Zustand. to: 'group' oder 'lobby' */
export function joinBtn(p, to, x) {
  const id = esc(p.id), sent = x.out?.find(v => v.id === p.id && v.kind === to), mate = to === 'group' && x.group?.m.some(m => m.id === p.id); if (!online(p)) return ''; if (mate && (kind(p) !== 'open' || x.here?.includes(p.id))) return '<em class="ok">In deiner Gruppe</em>'; if (to === 'lobby' && x.here?.includes(p.id)) return '<em class="ok">In deiner Lobby</em>';
  if (sent && !mate) return btn(`palUndo:${esc(sent.inv)}`, `${icon('check')}<span>Eingeladen</span>`, 'sent', `Einladung an ${p.name} zurücknehmen`); if (p.s === 'match') return ''; if (to === 'group' && kind(p) === 'open') return btn(`palJoin:${id}`, 'Beitreten', 'go', `Lobby von ${p.name} beitreten`); return btn(`palInv:${to}.${id}`, 'Einladen', '', `${p.name} einladen`);
}
const status = p => `<i class="dot"></i>${esc(statusLine(p))}`, head = (t, n) => `<h2>${t} <small>${n}</small></h2>`;
const none = (title, text, acts = '') => `<div class="none">${icon('friends')}<b>${title}</b><p>${text}</p>${acts ? `<div class="row">${acts}</div>` : ''}</div>`;

/** Tab „Freunde“: online und offline getrennt. x: { sel, group, out } */
export function palsView(d, x) {
  if (!d) return '<p class="empty">Freunde werden geladen …</p>'; const { on, off } = sorted(d.friends), l = (a, f) => `<ul class="pals">${a.map(f).join('')}</ul>`;
  if (!d.friends.length) return none('Noch keine Freunde', 'Suche Mitspieler über ihren Namen oder ihre Spieler-ID. Wer zuletzt mit dir gespielt hat, steht unter „Zuletzt“.', btn('palTab:2', 'Spieler suchen', 'primary') + btn('palTab:3', 'Zuletzt gespielt'));
  return head('Online', on.length) + (on.length ? l(on, p => row(p, status(p), sayBtn(p, x.un?.(p.id)) + joinBtn(p, 'group', x), { ...x, st: kind(p) })) : '<p class="quietline">Gerade ist niemand online. Lade Freunde über einen Lobby-Code ein.</p>') + (off.length ? head('Offline', off.length) + l(off, p => row(p, esc(statusLine(p)), sayBtn(p, x.un?.(p.id)), { ...x, st: 'off' })) : '');
}
/** Tab „Anfragen“ */
export function asksView(d, x) {
  if (!d) return '<p class="empty">Anfragen werden geladen …</p>'; const line = p => `${under(p)} · ${ago(p.t)}`; if (!d.in.length && !d.out.length && !d.blocks.length) return none('Keine offenen Anfragen', 'Bekommst du eine Anfrage, erscheint sie hier und als Zahl am Menüpunkt „Freunde“.');
  return (d.in.length ? head('Möchten mit dir befreundet sein', d.in.length) + `<ul class="pals">${d.in.map(p => row(p, line(p), btn(`palYes:${esc(p.id)}`, 'Annehmen', 'go', `Anfrage von ${p.name} annehmen`) + btn(`palNo:${esc(p.id)}`, icon('close'), 'x', `Anfrage von ${p.name} ablehnen`), { ...x, st: 'new' })).join('')}</ul>` : '')
    + (d.out.length ? head('Von dir gesendet', d.out.length) + `<ul class="pals">${d.out.map(p => row(p, line(p), btn(`palDrop:${esc(p.id)}`, 'Zurückziehen', '', `Anfrage an ${p.name} zurückziehen`), x)).join('')}</ul>` : '')
    + (d.blocks.length ? `<details class="blocked"><summary>Blockiert <small>${d.blocks.length}</small></summary><ul>${d.blocks.map(p => `<li><b>${esc(p.name)}</b><small>${esc(p.id)}</small>${btn(`palFree:${esc(p.id)}`, 'Freigeben', '', `${p.name} nicht mehr blockieren`)}</li>`).join('')}</ul></details>` : '');
}
/** Knopf für jemanden, der noch kein Freund ist */
export function askBtn(d, p) { const b = bond(d, p.id), id = esc(p.id); return b === 'friend' ? '<em class="ok">Befreundet</em>' : b === 'out' ? '<em>Angefragt</em>' : b === 'block' ? '<em>Blockiert</em>' : b === 'in' ? btn(`palYes:${id}`, 'Annehmen', 'go', `Anfrage von ${p.name} annehmen`) : btn(`palAsk:${id}`, `${icon('plus')}<span>Anfragen</span>`, '', `${p.name} eine Freundschaftsanfrage senden`); }
/** Warum eine Suche nichts ergab. q ist schon entschärft. */
const MISS = {
  name: q => ['Niemand gefunden', `Zu „${q}“ gibt es keinen Spieler. Prüfe die Schreibweise oder frage nach der Spieler-ID.`],
  id: q => ['ID nicht vergeben', `Zu „${q}“ gibt es keinen Spieler. Vergleiche jedes Zeichen. Die ID gilt, sobald der andere das Spiel geöffnet und sich einen Namen gegeben hat.`],
  form: () => ['Das ist keine Spieler-ID', 'Eine Spieler-ID hat neun Zeichen, zum Beispiel ABC-DEF-234. Die Ziffern 0 und 1 und die Buchstaben I und O kommen darin nicht vor.'],
  own: () => ['Das ist deine eigene ID', 'Schicke sie deinen Freunden und gib hier die ID ein, die sie dir schicken.'],
  block: () => ['Diesen Spieler hast du blockiert', 'Unter „Anfragen“ kannst du ihn wieder freigeben.'],
};
/** Tab „Suchen“. r: Antwort des Servers oder null */
export function foundView(d, r, x) {
  if (!r) return '<p class="quietline">Namen gibt es mehrfach, die Spieler-ID nur einmal. Am sichersten schickt ihr euch gegenseitig eure ID.</p>'; if (!r.list.length) return none(...(MISS[r.why] || MISS.name)(esc(r.q)));
  return head('Treffer', r.list.length) + `<ul class="pals">${r.list.map(p => row(p, `${under(p)} · ${esc(p.id)}`, askBtn(d, p), x)).join('')}</ul>` + (r.more ? `<p class="quietline">${many(r.more, 'weiterer Spieler', 'weitere Spieler')}. Gib mehr vom Namen oder die Spieler-ID ein.</p>` : '');
}
/** Tab „Zuletzt“: Gegner und Mitspieler der letzten Matches */
export function metView(d, x, now = Date.now()) {
  if (!d) return '<p class="empty">Wird geladen …</p>'; if (!d.met.length) return none('Noch niemand', 'Nach deinem ersten Online-Match stehen hier Gegner und Mitspieler.', btn('go:play', 'Spielen', 'primary'));
  return `<ul class="pals">${d.met.map(p => row(p, `<span class="${p.same ? 'mate' : 'foe'}">${p.same ? 'Mitspieler' : 'Gegner'}</span> · ${mode(p)} · ${ago(p.t, now)}`, askBtn(d, p) + btn(`fair:met.${esc(p.id)}`, icon('flag'), 'rep', `${p.name} melden`), x)).join('')}</ul>`;
}

/** Spielerkarte. c: Antwort des Servers · d: Freundesdaten · x: { group, out } */
export function cardView(c, d, x) {
  const p = { ...c, ...d?.friends.find(q => q.id === c.id) }, b = bond(d, c.id), id = esc(c.id), pal = b === 'friend', r = m => { const e = c.r?.[m]; if (!e) return ''; const i = rankInfo(e); return `<div class="tier${i.tier}">${badge(i.code, e.n)}<span><small>${MODE[m]}</small><b>${i.name}</b></span></div>`; }, cell = (v, t) => `<div><b>${v | 0}</b><span>${t}</span></div>`;
  return `<header>${face(p)}<div><b>${esc(p.name)}</b><small>${[`Stufe ${p.lv | 0}`, titleName(p.title)].filter(Boolean).join(' · ')}</small><button class="pid" data-a="palCopy:${id}" aria-label="Spieler-ID ${id} kopieren">${id}</button></div>${btn('pal:', icon('close'), 'x', 'Karte schließen')}</header>
    ${pal ? `<p class="pstat s-${kind(p)}">${status(p)}</p>` : c.met ? `<p class="pstat">${c.met.same ? 'Zusammen gespielt' : 'Gegeneinander gespielt'} ${ago(c.met.t)}</p>` : ''}<div class="pranks">${r('1')}${r('2')}</div>${pal || c.me ? `<div class="pnums">${cell(c.n, 'Spiele')}${cell(c.w, 'Siege')}${cell(c.g, 'Tore')}${cell(c.cups, 'Turniere')}</div>` : ''}
    ${c.me ? '' : `<div class="pdo">${pal ? joinBtn(p, 'group', x) + sayBtn(p, x.un?.(p.id), 1) : askBtn(d, p)}${pal ? btn(`palEnd:${id}`, 'Freundschaft beenden', 'quiet').replace('<button', '<button id="palEndBtn"') : ''}${b === 'block' ? btn(`palFree:${id}`, 'Freigeben') : btn(`palBlock:${id}`, 'Blockieren', 'quiet danger').replace('<button', '<button id="palBlockBtn"')}${btn(`fair:card.${id}`, `${icon('flag')}Melden`, 'quiet')}</div>`}`;
}

// ---------- Gruppe ----------
/** Vier Plätze der Gruppe mit allem, was man dort tun darf. g: null oder Nachricht des Servers · seek: läuft gerade eine Suche */
export function partyView(g, seek = 0, un = 0) {
  const boss = !g || g.lead === g.me, l = g?.m || [], n = l.length, free = Math.max(0, (g?.max || 4) - n), wait = g?.out || [];
  const cards = l.map(p => `<li class="${p.id === g.me ? 'mine ' : ''}${p.on ? '' : 'gone'}">${face(p)}<span><b>${esc(p.name)}</b><small>${p.on ? p.id === g.me ? 'Du' : esc(statusLine(p).split(' · ')[0]) : 'Verbindung weg'}</small></span>${p.id === g.lead ? `<i class="lead" title="Leitet die Gruppe">${icon('crown')}</i>` : boss ? `<span class="pacts">${p.on ? btn(`grp:lead.${esc(p.id)}`, icon('crown'), 'x', `${p.name} die Leitung geben`) : ''}${btn(`grp:kick.${esc(p.id)}`, icon('close'), 'x', `${p.name} aus der Gruppe entfernen`)}</span>` : ''}</li>`).join('');
  const open = Array.from({ length: free }, (_, i) => (wait[i] ? `<li class="wait"><span><b>${esc(wait[i].name)}</b><small>Eingeladen, wartet auf Antwort</small></span>${wait[i].inv ? btn(`palUndo:${esc(wait[i].inv)}`, icon('close'), 'x', `Einladung an ${wait[i].name} zurücknehmen`) : ''}</li>` : `<li class="free">${btn('palPick:group', `${icon('plus')}<span>Einladen</span>`)}</li>`)).join('');
  const line = n < 2 ? 'Zu zweit geht es gemeinsam in die Rangliste, bis zu viert in eine private Lobby.' : seek ? 'Eure Gruppe sucht gerade ein Match.' : !boss ? `${esc(l.find(p => p.id === g.lead)?.name)} leitet die Gruppe und startet.` : n > 2 ? 'Zu dritt oder viert spielt ihr in einer privaten Lobby.' : 'Bereit für 2 gegen 2.';
  return `<h2>Gruppe <small>${n} von ${g?.max || 4}</small></h2><ul class="party">${cards}${open}</ul><p class="quietline">${line}</p>${n > 1 ? btn('chat:g', `${icon('chat')}<span>Gruppenchat</span>${un ? `<em class="count">${un | 0}</em>` : ''}`, 'gchat') : ''}${n > 1 && boss && !seek ? `<div class="pgo">${n === 2 ? btn('grp:rank', 'Rangliste 2 gegen 2', 'primary') : ''}${btn('grp:lobby', 'Lobby für alle', n > 2 ? 'primary' : '')}</div>` : ''}${g ? btn('grp:leave', n > 1 ? 'Gruppe verlassen' : 'Gruppe auflösen', 'quiet') : ''}`;
}
/** Kurzfassung für Hauptmenü und Handy */
export function stripView(g, full = 1) { const n = g?.m.length || 0; return n > 1 ? `<span class="heads">${g.m.map(face).join('')}</span><span><b>Gruppe ${n} von ${g.max}</b><small>${g.m.filter(p => p.id !== g.me).map(p => esc(p.name)).join(', ')}</small></span>${icon('next')}` : full ? `${icon('friends')}<span><b>Gruppe und Lobby</b><small>Zusammen spielen, Code eingeben</small></span>${icon('next')}` : ''; }
/** Unterzeile und Zahl am Menüpunkt „Freunde“ */
export function navNote(d, g) { const on = d?.friends.filter(online).length || 0, n = d?.in.length || 0; return { n, text: g?.m.length > 1 ? `In einer Gruppe mit ${g.m.filter(p => p.id !== g.me).map(p => p.name).join(', ')}` : n ? `${many(n, 'neue Anfrage', 'neue Anfragen')}` : on ? `${many(on, 'Freund', 'Freunde')} online` : 'Einladen und zusammen spielen' }; }

// ---------- Einladungen ----------
export const inviteText = v => (v.kind === 'group' ? `Gruppe · ${v.n | 0} von ${v.size | 0}` : `Private Lobby · ${MODE[v.mode] || ''} · ${v.n | 0} von ${v.size | 0}`);
/** Eingegangene Einladung. more: wie viele noch warten */
export const inviteView = (v, more = 0) => `${face(v)}<div><b>${esc(v.name)} lädt dich ein</b><small>${v.shut ? esc(v.shut) : inviteText(v)}${more ? ` · ${more} weitere` : ''}</small></div>${btn(`invYes:${esc(v.inv)}`, 'Annehmen', 'primary').replace('<button', v.shut ? '<button disabled' : '<button')}${btn(`invNo:${esc(v.inv)}`, `<span>Ablehnen</span>${icon('close')}`, 'x', `Einladung von ${v.name} ablehnen`)}<i class="gauge"><u></u></i>`;
/** Auswahl, wer eingeladen wird. to: 'group' oder 'lobby' · door: null = nicht Gastgeber */
export function pickView(d, to, x) {
  const { on } = sorted(d?.friends || []), body = on.length ? `<ul class="pals">${on.map(p => row(p, status(p), joinBtn(p, to, x) || '<em>Spielt gerade</em>', { st: kind(p) })).join('')}</ul>` : `<p class="quietline">${d?.friends.length ? 'Gerade ist kein Freund online.' : 'Du hast noch keine Freunde in der Liste.'}${to === 'lobby' ? ' Mit dem Link kommt jeder in deine Lobby.' : ''}</p>`;
  return `<header><h1>${to === 'lobby' ? 'In die Lobby einladen' : 'In die Gruppe einladen'}</h1>${btn('palPick:', icon('close'), 'x', 'Schließen')}</header>${body}${to === 'lobby' ? `<div class="pickfoot">${x.door === null || x.door === undefined ? '' : `<span>Freunde dürfen ohne Einladung dazukommen</span><div class="seg"><button data-a="door:1"${x.door ? ' class="on"' : ''}>Ja</button><button data-a="door:0"${x.door ? '' : ' class="on"'}>Nein</button></div>`}<button data-a="invite" class="wide">${icon('share')}Link und Code ${esc(x.code || '')} teilen</button></div>` : `<div class="pickfoot"><button data-a="palTab:2" class="wide">Weitere Spieler suchen</button></div>`}`;
}
