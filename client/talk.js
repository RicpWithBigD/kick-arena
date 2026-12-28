// Chat als HTML: Übersicht, Kopfzeile, Verlauf, Teilnehmer und Meldung. Reine Funktionen ohne Browser (test/menu.test.js), Ablauf: chat.js.
// Texte und Namen kommen von anderen Spielern und laufen immer durch esc(). Links werden absichtlich nicht anklickbar.
import { icon } from './icons.js';
import { esc } from './views.js';
import { face, joinBtn, sorted, statusLine } from './social.js';
import { QUICK, WHYS } from '../shared/chat.js';

export const EMOJIS = [...'👍👏🙌💪🔥⚽🥅🏆🎉😀😂😅😎😍🤔😮😢😡🙈🤝🙏👋✅❌'];
const two = n => String(n).padStart(2, '0'), day = t => new Date(t).setHours(0, 0, 0, 0), hour = t => { const d = new Date(t); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
/** Tag über den Nachrichten */
export function dayLine(t, now = Date.now()) { const n = Math.round((day(now) - day(t)) / 864e5), d = new Date(t); return n <= 0 ? 'Heute' : n === 1 ? 'Gestern' : `${['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'][d.getDay()]}, ${d.getDate()}.${d.getMonth() + 1}.`; }
/** Kurze Zeit in der Übersicht */
export function stamp(t, now = Date.now()) { const s = (now - t) / 1000, d = new Date(t); return s < 60 ? 'Jetzt' : s < 3600 ? `${Math.floor(s / 60)} Min.` : day(t) === day(now) ? hour(t) : day(now) - day(t) < 1.5 * 864e5 ? 'Gestern' : `${d.getDate()}.${d.getMonth() + 1}.`; }

const others = (e, me) => (e.m || []).filter(p => p.id !== me), KIND = { g: 'Gruppe', l: 'Lobby' };
/** Name eines Chats */
export const titleOf = (e, me) => (e.k === 'd' ? e.who.name : `${KIND[e.k]}${others(e, me).length ? ' mit ' + others(e, me).map(p => p.name).join(', ') : ''}`);
export const miniView = (e, me) => `<b>${esc(titleOf(e, me))}</b>`;
const count = n => (n ? `<em class="count" aria-label="${n} ungelesen">${n > 99 ? '99+' : n}</em>` : ''), key = e => (e.k === 'd' ? `talk:${esc(e.who.id)}` : `chat:${esc(e.chat)}`);
const heads = l => `<span class="heads">${l.slice(0, 3).map(face).join('')}</span>`, dot = p => `<i class="on s-${p && p.s !== 'off' && p.s ? (p.s === 'on' ? 'on' : p.s === 'match' ? 'match' : 'menu') : 'off'}"></i>`;

/** Übersicht. l: Chats · x: { me, sel, pals: Freundesdaten, now } */
export function listView(l, x) {
  const now = x.now || Date.now(), pal = id => x.pals?.friends.find(p => p.id === id), row = e => {
    const m = e.last, who = !m ? '' : m.f === x.me ? 'Du: ' : e.k === 'd' ? '' : `${m.name}: `;
    return `<li class="talk k-${e.k}${e.chat === x.sel ? ' sel' : ''}${e.un ? ' new' : ''}${e.on ? '' : ' shut'}"><button data-a="${key(e)}">${e.k === 'd' ? `<span class="who">${face(e.who)}${pal(e.who.id) ? dot(pal(e.who.id)) : ''}</span>` : heads(others(e, x.me))}<span class="what"><b>${e.k === 'd' ? '' : `<i class="tag">${KIND[e.k]}</i>`}${esc(e.k === 'd' ? e.who.name : others(e, x.me).map(p => p.name).join(', ') || KIND[e.k])}</b><small>${m ? esc(who + m.x) : 'Noch keine Nachrichten'}</small></span><span class="when"><time>${m ? stamp(m.t, now) : ''}</time>${count(e.un)}</span></button></li>`;
  };
  const by = (a, b) => b.t - a.t, live = l.filter(e => e.k !== 'd' && e.on).sort(by), direct = l.filter(e => e.k === 'd').sort(by), old = l.filter(e => e.k !== 'd' && !e.on).sort(by), part = (t, a) => (a.length ? `<h2>${t}</h2><ul class="talks">${a.join('')}</ul>` : '');
  const has = new Set(direct.map(e => e.who.id)), s = sorted((x.pals?.friends || []).filter(p => !has.has(p.id))), rest = [...s.on, ...s.off].map(p => `<li class="talk${'d:' + p.id === x.sel ? ' sel' : ''}"><button data-a="talk:${esc(p.id)}"><span class="who">${face(p)}${dot(p)}</span><span class="what"><b>${esc(p.name)}</b><small>${esc(statusLine(p, now))}</small></span></button></li>`);
  return part('Jetzt zusammen', live.map(row)) + part('Direktnachrichten', direct.map(row)) + part(direct.length ? 'Weitere Freunde' : 'Freunde anschreiben', rest) + part('Beendet', old.map(row)) || `<div class="none">${icon('chat')}<b>Noch keine Chats</b><p>Schreiben kannst du mit Freunden, in deiner Gruppe und in privaten Lobbys.</p><button data-a="palTab:2">Freunde suchen</button></div>`;
}

/** Kopfzeile des offenen Chats. e: Chat (auch ein noch leerer) · x: { me, pal: Freundesdaten des anderen, inv: für joinBtn } */
export function headView(e, x) {
  const p = x.pal, live = e.k !== 'd', n = others(e, x.me).length; return `<button data-a="chatList" class="x cback" aria-label="Zur Übersicht">${icon('back')}</button>${live ? heads(others(e, x.me)) : face(p || e.who)}<div><b>${live ? `<i class="tag">${KIND[e.k]}</i>${esc(others(e, x.me).map(q => q.name).join(', '))}` : esc((p || e.who).name)}</b><small>${live ? (e.on ? `${n + 1} Spieler lesen mit` : 'Beendet, nur noch zum Nachlesen') : p ? `${dot(p)}${esc(statusLine(p))}` : 'Kein Freund'}</small></div>${!live && p ? `<span class="pacts">${joinBtn(p, 'group', x.inv || {})}</span>` : ''}<button data-a="chatInfo" class="x${x.info ? ' on' : ''}" aria-label="Teilnehmer, melden und blockieren">${icon('more')}</button><button data-a="chatShut" class="x cshut" aria-label="Chat schließen">${icon('close')}</button>`;
}

/** Verlauf. t: { l, more, names, mark: bis hierher schon gelesen } · wait: noch nicht bestätigte eigene Nachrichten { x, c, bad } · x: { me, k, got, look(id): Spieler für das Bild, online } */
export function logView(t, wait, x) {
  if (!t) return '<p class="quietline mid">Verlauf wird geladen …</p>'; const now = x.now || Date.now(), out = []; let last = null, fresh = false; const mine = t.l.filter(m => m.f === x.me), there = mine.findLast(m => m.n <= x.got), sent = mine.at(-1);
  if (t.more) out.push('<button data-a="chatMore" class="older">Ältere Nachrichten</button>'); if (!t.l.length && !wait.length) out.push(`<p class="quietline mid">${x.why ? '' : 'Noch keine Nachrichten. Schreib die erste!'}</p>`);
  for (const m of t.l) {
    const own = m.f === x.me, neu = !fresh && !own && m.n > t.mark; if (!last || day(last.t) !== day(m.t)) { out.push(`<p class="sep">${dayLine(m.t, now)}</p>`); last = null; } if (neu) { fresh = true; out.push('<p class="sep neu">Neu</p>'); last = null; }
    const head = !last || last.f !== m.f || m.t - last.t > 3e5; last = m; const name = esc(t.names[m.f] || 'Spieler');
    out.push(`<div class="msg${own ? ' own' : ''}${head ? ' head' : ''}">${own ? '' : head ? face(x.look(m.f)) : '<span></span>'}<div>${head ? `<small>${own ? '' : `<b>${name}</b> `}<time>${hour(m.t)}</time></small>` : ''}<p>${esc(m.x)}</p>${m === there ? `<small class="state">${x.k === 'd' ? 'Zugestellt' : 'An alle zugestellt'}</small>` : m === sent && !wait.length ? '<small class="state">Gesendet</small>' : ''}</div></div>`);
  }
  for (const w of wait) out.push(`<div class="msg own wait${w.bad ? ' bad' : ''}"><div><p>${esc(w.x)}</p>${w.bad ? `<small class="state">${esc(w.bad)}</small><span class="row"><button data-a="chatAgain:${esc(w.c)}">Erneut senden</button><button data-a="chatDrop:${esc(w.c)}">Verwerfen</button></span>` : `<small class="state">${x.online ? 'Wird gesendet …' : 'Wird gesendet, sobald die Verbindung steht'}</small>`}</div></div>`); return out.join('');
}

/** Teilnehmer und alles, was man gegen Ärger tun kann. x: { me, pals, ask: Kennung, die gerade gemeldet wird } */
export function infoView(e, x) {
  const l = e.k === 'd' ? [x.pals?.friends.find(p => p.id === e.who.id) || e.who] : e.m, blocked = id => x.pals?.blocks.some(p => p.id === id);
  if (x.ask) { const p = l.find(q => q.id === x.ask); return `<h2>${esc(p?.name)} melden</h2><p class="quietline">Was ist passiert? Gespeichert werden der Grund und die letzten Nachrichten dieses Chats, die du sehen konntest. Der andere erfährt davon nichts.</p><div class="whys">${WHYS.map((w, i) => `<button data-a="chatWhy:${i}">${w}</button>`).join('')}</div><button data-a="chatAsk:" class="quiet">Zurück</button>`; }
  return `<h2>${e.k === 'd' ? 'Spieler' : `Teilnehmer <small>${l.length}</small>`}</h2><ul class="folk">${l.map(p => `<li>${face(p)}<span><b>${esc(p.name)}</b><small>${p.id === x.me ? 'Du' : esc(p.id)}</small></span>${p.id === x.me ? '' : `<button data-a="chatAsk:${esc(p.id)}">${icon('flag')}Melden</button>${blocked(p.id) ? `<button data-a="palFree:${esc(p.id)}">Freigeben</button>` : `<button data-a="chatBlock:${esc(p.id)}" id="chatBlock-${esc(p.id)}" class="danger">Blockieren</button>`}`}</li>`).join('')}</ul><p class="quietline">Wen du blockierst, der kann dir nicht mehr schreiben, auch nicht in Gruppen und Lobbys. Er wird nicht darüber informiert.</p><button data-a="chatCut" id="chatCutBtn" class="quiet">Verlauf für mich leeren</button>`;
}
/** Kurze Meldung über eine neue Nachricht */
export const popView = (d, p) => `${face(p)}<span><b>${d.k === 'd' ? '' : `<i class="tag">${KIND[d.k]}</i>`}${esc(d.name)}</b><small>${esc(d.m.x)}</small></span>`;
export const quickView = () => QUICK.map((q, i) => `<button data-a="chatQuick:${i}">${q}</button>`).join('');
export const emojiView = () => EMOJIS.map(e => `<button data-a="chatEmoji:${e}">${e}</button>`).join('');
