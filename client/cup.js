// Turniere als HTML und Text: Übersicht, Anmeldung, Turnierbaum, Rundenansicht fürs Handy, Spiele, Match-Detail, Siegerehrung, Aufrufleiste.
// Reine Funktionen ohne Browser (test/menu.test.js). Der Server liefert den ganzen Stand (view() in server/cups.js), hier wird nichts entschieden. Restzeiten füllt main.js in [data-due] ein.
import { icon, badge } from './icons.js';
import { esc, MODE, ago } from './views.js';
import { gainView } from './ladder.js';
import { LEAST, NONE, champion, perTeam, roundName, teamName } from '../shared/cup.js';
import { rankByCode } from '../shared/progress.js';

const many = (n, one, more) => `${n} ${n === 1 ? one : more}`, SHORT = { Finale: 'Finale', Halbfinale: 'HF', Viertelfinale: 'VF', Achtelfinale: 'AF' };
const units = (d, n) => (d.mode === '2' ? many(n, 'Team', 'Teams') : `${n} Spieler`), full = d => d.teams.filter(t => t.m.length === perTeam(d.mode)).length;
const face = p => `<span class="hex"><img alt="" data-look="${esc((p.look || [0, 0, 0, 0, 0]).join('.'))}"></span>`, rank = p => (p.rk >= 0 ? rankByCode(p.rk | 0).name : 'ohne Rang');
export const myMatch = d => (d?.me && d.st === 'play' ? d.rounds[d.me.r]?.[d.me.i] : null);
/** Steckt man noch drin: angemeldet oder im laufenden Turnier nicht ausgeschieden */
export const inCup = d => !!d?.me && !d.me.gone && (d.st === 'join' || (d.st === 'play' && !d.me.out));
export const short = (r, i, total) => { const n = SHORT[roundName(r, total)]; return r === total - 1 ? n : `${n} ${i + 1}`; };

// ---------- Übersicht ----------
const row = (t, own) => `<button class="crow${own && t.st !== 'end' ? ' mine' : ''}" data-a="cupOpen:${esc(t.code)}"><i>${icon(t.st === 'end' ? 'cup' : t.open ? 'tree' : 'lock')}</i><span class="cn"><b>${esc(t.name)}</b><small>${MODE[t.mode] || ''} · ${t.st === 'end' ? (own && t.place ? esc(t.place) : `Sieger ${esc(t.won || '–')}`) : `von ${esc(t.host)}`}${t.st === 'join' && t.how === 'rang' ? ' · gesetzt nach Rang' : ''}</small></span><span class="cf"><em>${t.n | 0} / ${t.size | 0}</em><span class="gauge"><u style="width:${Math.min(100, Math.round(t.n / t.size * 100))}%"></u></span></span><strong class="${t.st}">${t.st === 'join' ? (t.n < t.size ? 'Plätze frei' : 'Voll') : t.st === 'play' ? esc(t.round) : ago(t.at)}</strong></button>`;
/** d: Liste vom Server, null = noch unterwegs */
export function cupsView(d) {
  if (!d) return '<p class="empty">Turniere werden geladen …</p>'; const now = d.mine.filter(t => t.st !== 'end'), old = d.mine.filter(t => t.st === 'end'), open = d.open.filter(t => !d.mine.some(m => m.code === t.code)), part = (h, l, own) => (l.length ? `<h2>${h}</h2><div class="crows">${l.map(t => row(t, own)).join('')}</div>` : '');
  return part('Dein Turnier', now, 1) + (open.length ? part('Öffentliche Turniere', open, 0) : '<h2>Öffentliche Turniere</h2><p class="empty">Gerade ist kein öffentliches Turnier offen. Eröffne selbst eins, andere sehen es hier sofort.</p>') + part('Deine letzten Turniere', old, 1);
}

// ---------- Kopf und Anmeldung ----------
export const cupMeta = d => `${MODE[d.mode] || ''} · ${d.st === 'join' ? `${d.size} ${d.mode === '2' ? 'Teams' : 'Spieler'}` : units(d, d.teams.length)} · ${d.how === 'rang' ? 'gesetzt nach Rang' : 'ausgelost'} · ${d.open ? 'öffentlich' : 'privat'}`;
/** Eine Zeile zum Stand des Turniers */
export function cupState(d) {
  if (d.st === 'join') { const n = full(d), half = d.teams.length - n; return `${n} von ${d.size} ${d.mode === '2' ? 'Teams' : 'Plätzen'} ${d.mode === '2' ? 'vollständig' : 'belegt'}${half ? `, ${many(half, 'Team sucht', 'Teams suchen')} noch einen Partner` : ''}`; }
  if (d.st === 'end') { const c = champion(d.rounds); return c < 0 ? 'Kein Sieger: Zum Schluss ist niemand mehr angetreten' : ''; }
  const l = d.rounds.flat(), live = l.filter(m => m.st === 'live').length, call = l.filter(m => m.st === 'call').length, r = d.rounds.findIndex(q => q.some(m => m.st !== 'done')); return [roundName(r, d.rounds.length), live ? many(live, 'Spiel läuft', 'Spiele laufen') : '', call ? many(call, 'Spiel ruft', 'Spiele rufen') : ''].filter(Boolean).join(' · ');
}
const seat = (d, p, i, first) => `<div class="cp${p.on ? '' : ' off'}">${face(p)}<span><b>${esc(p.name)}${p.host ? icon('crown') : ''}</b><small>${p.on ? `Stufe ${p.lv | 0} · ${rank(p)}` : 'gerade nicht da'}</small></span>${badge(p.rk ?? -1, 0)}${first && d.me?.host && d.st === 'join' && i !== d.me.team ? `<button class="mini" data-a="cupKick:${i}" aria-label="${esc(teamName(d.teams[i]))} entfernen">${icon('close')}</button>` : ''}</div>`;
/** Teilnehmer und freie Plätze */
export function entrants(d) {
  const two = d.mode === '2', free = d.st === 'join' ? d.size - d.teams.length : 0;
  return `<div class="plist${two ? ' two' : ''}">${d.teams.map((t, i) => `<div class="pteam${d.me?.team === i ? ' mine' : ''}">${t.m.map((p, k) => seat(d, p, i, !k)).join('')}${two && t.m.length < 2 ? `<div class="cp free"><span><b>${t.solo ? 'Partner wird zugelost' : 'Wartet auf Freund'}</b></span></div>` : ''}</div>`).join('')}${`<div class="pteam free">${icon('plus')}Frei</div>`.repeat(Math.max(0, free))}</div>`;
}
/** Knöpfe und Hinweise während der Anmeldung. */
export function joinBar(d) {
  const two = d.mode === '2', me = d.me, n = full(d), out = [], b = (a, t, c = '') => `<button data-a="${a}" class="${c}">${t}</button>`;
  if (d.soon) out.push(`<p class="csoon">Alle da! Auslosung in <b data-due="soon"></b></p>`);
  if (!me) {
    const room = d.teams.length < d.size, lone = d.teams.some(x => x.solo && x.m.length < 2);
    if (d.team) out.push(`<p>Du bist als Partner eingeladen.</p><div class="row">${b('cupJoin:team', 'Team beitreten', 'primary')}</div>`); else if (!room && !lone) out.push('<p>Alle Plätze sind belegt. Du kannst zuschauen.</p>');
    else out.push(two ? `<p>Ein Team bleibt bis zum Ende zusammen.</p><div class="row">${room ? b('cupJoin:duo', 'Mit Freund anmelden', 'primary') : ''}${b('cupJoin:solo', 'Allein, Partner zulosen')}</div>` : `<div class="row">${b('cupJoin:', 'Mitspielen', 'primary')}</div>`);
  } else {
    if (me.code) out.push(`<div class="cmate"><p>Dir fehlt noch ein Partner. Schick ihm deinen Team-Code: <b>${esc(me.code)}</b></p><div class="row">${b('cupMate', 'Partner einladen', 'primary')}${b('cupSolo', 'Partner zulosen')}</div></div>`);
    if (me.host) out.push(`<div class="row"><button data-a="cupStart" id="cupStartBtn" class="${me.code ? '' : 'primary'}" ${n < LEAST ? 'disabled' : ''}>Turnier starten</button>${b('cupInvite', icon('share') + 'Einladen')}<button data-a="cupQuit" id="cupQuitBtn" class="quiet">Abmelden</button><button data-a="cupStop" id="cupStopBtn" class="quiet">Absagen</button></div><p class="hint">${n < LEAST ? `Start ab ${LEAST} ${two ? 'vollständigen Teams' : 'Spielern'}.` : n < d.size ? `Du kannst schon starten. ${n < d.teams.length ? 'Teams ohne Partner sind dann nicht dabei, fehlende' : 'Fehlende'} Plätze werden zu Freilosen.` : 'Alle Plätze sind belegt.'}</p>`);
    else out.push(`<div class="row">${b('cupInvite', icon('share') + 'Einladen')}<button data-a="cupQuit" id="cupQuitBtn" class="quiet">Abmelden</button></div><p class="hint">${esc(d.host)} startet das Turnier. Sind alle Plätze belegt, geht es von selbst los.</p>`);
  }
  return out.join('');
}

// ---------- Turnierbaum ----------
const WO = { free: 'Freilos', absent: 'kampflos', quit: 'Aufgabe', left: 'Aufgabe' };
/** Name auf einer Seite: Team, Freilos oder wessen Sieger hier hinkommt */
function label(d, r, i, s) { const m = d.rounds[r][i], n = s ? m.b : m.a; return n >= 0 ? esc(teamName(d.teams[n])) : n === NONE ? (r ? 'niemand' : 'Freilos') : `Sieger ${short(r - 1, i * 2 + s, d.rounds.length)}`; }
function side(d, r, i, s, big) {
  const m = d.rounds[r][i], n = s ? m.b : m.a, t = n >= 0 ? d.teams[n] : null, sc = m.live?.sc || m.sc, done = m.st === 'done', win = done && m.w === s, gone = t?.m.every(p => p.gone);
  const mark = sc ? sc[s] : done && win && m.why && m.why !== 'free' ? '✓' : m.st === 'call' && m.ok?.[s] === perTeam(d.mode) ? icon('check') : '';
  return `<span class="ts${t ? '' : ' tba'}${win ? ' win' : done ? ' lost' : ''}${t && d.me?.team === n ? ' me' : ''}" ${t ? `data-t="${n}"` : ''}>${t ? (big ? t.m : t.m.slice(0, 1)).map(face).join('') : ''}<b>${label(d, r, i, s)}</b>${gone ? '<small>raus</small>' : ''}<em>${mark}</em></span>`;
}
/** Zustand eines Matches in Worten; die Restzeit setzt main.js ein. */
export function matchState(d, r, i) {
  const m = d.rounds[r][i]; return m.st === 'live' ? `<i class="dot"></i>${m.live ? (m.live.ot ? 'Golden Goal' : `${m.live.min | 0}. Minute`) : 'Gleich Anpfiff'}` : m.st === 'call' ? `Aufgerufen, noch <time data-due="${r}.${i}"></time>` : m.st === 'done' ? (m.why ? WO[m.why] || '' : 'Endstand') : 'Wartet';
}
function card(d, r, i, big) {
  const m = d.rounds[r][i], own = d.me && !d.me.gone && [m.a, m.b].includes(d.me.team); return `<button class="mc ${m.st}${own ? ' own' : ''}${m.why === 'free' ? ' bye' : ''}" data-a="cupMatch:${r}.${i}" aria-label="${short(r, i, d.rounds.length)}: ${label(d, r, i, 0)} gegen ${label(d, r, i, 1)}">${side(d, r, i, 0, big)}${side(d, r, i, 1, big)}<small class="ms">${matchState(d, r, i)}</small></button>`;
}
const plate = d => { const c = champion(d.rounds); return `<div class="champ${c >= 0 ? ' on' : ''}">${icon('cup')}<span><small>Turniersieger</small><b>${c >= 0 ? esc(teamName(d.teams[c])) : d.st === 'end' ? 'Niemand' : 'Noch offen'}</b></span></div>`; };
/** Siegerehrung: neben den Figuren mit dem Pokal stehen Sieger, Finale und die eigene Belohnung. */
export const honours = (d, prize = '') => `<div class="cere">${plate(d)}<div><small>Finale</small>${card(d, d.rounds.length - 1, 0, 1)}</div>${prize}</div>`;
/** Großer Baum für den Bildschirm: eine Hälfte links, eine rechts, das Finale in der Mitte unter dem Pokal. */
export function treeView(d) {
  const n = d.rounds.length, col = (r, right) => { const l = d.rounds[r], half = l.length / 2, from = right ? half : 0; return `<div class="tc ${right ? 'r' : 'l'}${l.length === 2 ? ' last' : ''}"><h3>${roundName(r, n)}</h3><div class="tm">${l.slice(from, from + half).map((m, k) => `<div class="mt${m.st === 'done' && m.w >= 0 ? ' lit' : ''}">${card(d, r, from + k)}</div>`).join('')}</div></div>`; };
  const ids = d.rounds.slice(0, -1).map((_, r) => r); return `<div class="tree n${n}">${ids.map(r => col(r, 0)).join('')}<div class="tc mid"><h3>Finale</h3><div class="tm"><div class="mt">${card(d, n - 1, 0, 1)}</div></div>${plate(d)}</div>${[...ids].reverse().map(r => col(r, 1)).join('')}</div>`;
}
/** Handy: eine Runde je Seite, zum Wischen. Jede Karte sagt, wohin der Sieger kommt. */
export function roundsView(d) {
  const n = d.rounds.length; return `<div class="pages">${d.rounds.map((l, r) => `<section class="rp" data-r="${r}"><h3>${roundName(r, n)}<small>${r === n - 1 ? 'Alles oder nichts' : `${l.filter(m => m.st === 'done').length} von ${l.length} entschieden`}</small></h3><div class="rl">${l.map((m, i) => `<div>${card(d, r, i, 1)}${r < n - 1 && m.why !== 'free' ? `<p class="goto">${icon('next')}Sieger spielt ${short(r + 1, i >> 1, n) === 'Finale' ? 'im Finale' : `in ${short(r + 1, i >> 1, n)}`}${l[i ^ 1].st === 'done' && l[i ^ 1].w >= 0 ? ` gegen ${label(d, r, i ^ 1, l[i ^ 1].w)}` : ''}</p>` : ''}</div>`).join('')}</div>${r === n - 1 ? plate(d) : ''}</section>`).join('')}</div>`;
}
export const roundTabs = (d, at) => d.rounds.map((l, r) => `<button data-a="cupRound:${r}" class="${r === at ? 'on' : ''}">${SHORT[roundName(r, d.rounds.length)]}${l.some(m => m.st === 'live') ? '<i class="dot"></i>' : ''}</button>`).join('');
/** Runde, die gerade interessiert: die eigene, sonst die erste unfertige */
export const roundNow = d => (d.me && d.st === 'play' && !d.me.out ? d.me.r : Math.max(0, d.st === 'end' ? d.rounds.length - 1 : d.rounds.findIndex(l => l.some(m => m.st !== 'done'))));
/** Alle Spiele als Liste: was läuft zuerst, dann was ruft, was kommt, was war. */
export function gamesView(d) {
  const order = ['live', 'call', 'wait', 'done'], head = { live: 'Läuft gerade', call: 'Gleich geht es los', wait: 'Kommt noch', done: 'Gespielt' }, l = d.rounds.flatMap((q, r) => q.map((m, i) => ({ m, r, i }))).filter(x => x.m.why !== 'free');
  return order.map(s => { const q = l.filter(x => x.m.st === s); if (s === 'done') q.reverse(); return q.length ? `<h2>${head[s]}</h2><div class="glist">${q.map(x => `<div><small>${short(x.r, x.i, d.rounds.length)}</small>${card(d, x.r, x.i, 1)}</div>`).join('')}</div>` : ''; }).join('');
}
/** Einzelnes Match: beide Seiten mit allen Spielern und wie es ausging. */
export function matchView(d, r, i) {
  const m = d.rounds[r]?.[i]; if (!m) return ''; const sc = m.live?.sc || m.sc, team = n => { const t = d.teams[n]; return t ? `<div class="mv${m.st === 'done' && (m.w ? m.b : m.a) === n && m.w >= 0 ? ' win' : ''}">${t.m.map(p => `<div class="cp${p.on || d.st === 'end' ? '' : ' off'}">${face(p)}<span><b>${esc(p.name)}</b><small>${p.gone ? 'hat das Turnier verlassen' : `Stufe ${p.lv | 0} · ${rank(p)}`}</small></span>${badge(p.rk ?? -1, 0)}</div>`).join('')}</div>` : ''; };
  const why = { free: 'Freilos: Kommt ohne Spiel weiter.', absent: m.w < 0 ? 'Niemand ist angetreten.' : 'Kampflos: Der Gegner war nicht rechtzeitig da.', quit: 'Der Gegner hat das Turnier verlassen.', left: 'Der Gegner hat das Match verlassen.' }[m.why] || '';
  return `<h1>${roundName(r, d.rounds.length)}</h1><p>${matchState(d, r, i)}</p><div class="mvs">${team(m.a) || `<div class="mv tba">${label(d, r, i, 0)}</div>`}<strong>${sc ? `${sc[0] | 0} : ${sc[1] | 0}` : 'gegen'}</strong>${team(m.b) || `<div class="mv tba">${label(d, r, i, 1)}</div>`}</div>${why ? `<p>${why}</p>` : ''}${d.teams.some((t, k) => [m.a, m.b].includes(k) && t.m.some(p => p.gone)) && !m.why && d.mode === '2' ? '<p>Für fehlende Partner spielt ein Bot mit ihrem Namen.</p>' : ''}<button data-a="cupMatch:" class="primary">Schließen</button>`;
}

// ---------- Aufruf, Gegenüberstellung, Ergebnis ----------
const foe = (d, m) => { const n = m.a === d.me.team ? m.b : m.a; return n >= 0 ? teamName(d.teams[n]) : ''; };
/** Leiste oben, sobald das eigene Match ruft oder man zurück ins laufende kann. */
export function callLine(d) {
  const m = myMatch(d); if (!m || d.me.gone || d.me.out) return null; const round = roundName(d.me.r, d.rounds.length), s = m.a === d.me.team ? 0 : 1, need = perTeam(d.mode);
  if (m.st === 'live') return d.me.can ? { b: `${round} läuft`, small: `gegen ${foe(d, m)}`, btn: 'Ins Match', go: 1, due: '' } : null; if (m.st !== 'call') return null;
  const mate = need > 1 && m.ok[s] < need, other = m.ok[1 - s] < need; return { b: `${round}${d.me.ready ? ': Du bist bereit' : ''}`, small: !d.me.ready ? `gegen ${foe(d, m)}` : mate ? 'Warte auf deinen Partner' : other ? `Warte auf ${foe(d, m)}` : 'Gleich geht es los', btn: d.me.ready ? 'Doch nicht' : 'Bereit', go: d.me.ready ? 0 : 1, due: `${d.me.r}.${d.me.i}` };
}
export const cupStake = c => (c.r === c.of - 1 ? 'Der Sieger holt den Pokal' : `Der Sieger steht im ${roundName(c.r + 1, c.of)}`);
/** Zeile unter dem Ergebnis eines Turniermatches */
export const cupAfter = (c, won) => (won ? (c.r === c.of - 1 ? `Du hast „${c.name}“ gewonnen!` : `Weiter im Turnier: Du stehst im ${roundName(c.r + 1, c.of)}`) : c.r === c.of - 1 ? 'Platz 2 im Turnier' : `Ausgeschieden im ${roundName(c.r, c.of)}`);
/** Belohnung nach dem Turnier: l aus applyCup (shared/progress.js), p: Profil danach */
export const prizeView = (l, p) => `<section class="prize"><h2>${esc(l.place)}<small>deine Belohnung</small></h2>${gainView(l, p)}</section>`;
