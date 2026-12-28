// Meldefenster und Hinweise der Moderation als HTML. Reine Funktionen ohne Browser (test/menu.test.js), Ablauf: fair.js.
// Namen und Texte kommen von anderen und laufen immer durch esc().
import { icon } from './icons.js';
import { esc, ago, MODE } from './views.js';
import { face } from './social.js';
import { MARKS, MAX_NOTE, REASONS, leftText } from '../shared/fair.js';

const btn = (a, text, cls = '', more = '') => `<button data-a="${a}"${cls ? ` class="${cls}"` : ''}${more}>${text}</button>`, head = (h, t = '') => `<header><div><h1 id="fairTitle">${h}</h1>${t ? `<p>${t}</p>` : ''}</div>${btn('fairShut', icon('close'), 'x', ' aria-label="Schließen"')}</header>`;
const KIND = { rank: 'Rangliste', cup: 'Turnier', quick: 'Schnellsuche', lobby: 'Private Lobby' };
/** Worauf sich die Meldung bezieht. Das hält der Server selbst fest, hier steht es nur zur Kontrolle. */
export function contextLine(p, from, now = Date.now()) {
  if (from === 'match') return `Letztes Match · ${p.same ? 'Mitspieler' : 'Gegner'}`; if (from === 'chat') return 'Aus dem Chat · die letzten Nachrichten werden mitgeschickt'; if (p.met) return `${KIND[p.met.kind] || ''}${KIND[p.met.kind] ? ' · ' : ''}${MODE[p.met.mode] || ''} · ${ago(p.met.t, now)}`; return 'Aus dem Spielerprofil';
}
/** Nach dem Match: Wen meinst du? Nur Menschen, keine Bots. */
export const pickWho = l => `${head('Spieler melden', 'Um wen geht es?')}<ul class="pals">${l.map(p => `<li class="pal"><button class="pmain" data-a="fairWho:${esc(p.peer)}">${face(p)}<span><b>${esc(p.name)}</b><small>${p.same ? 'Mitspieler' : 'Gegner'}</small></span></button></li>`).join('')}</ul>`;
/** Das Meldefenster. p: { id?, name, look, rk, met?, same? } · x: { from, block: schon blockiert } */
export function reportView(p, x, now = Date.now()) {
  return `${head('Spieler melden')}<div class="fbody"><div class="fwho">${face(p)}<div><b>${esc(p.name)}</b><small>${p.id ? `${esc(p.id)} · ` : ''}${contextLine(p, x.from, now)}</small></div>${x.block ? `<em>${icon('lock')}Blockiert</em>` : ''}</div>
    <div class="fwhys" role="radiogroup" aria-label="Grund der Meldung">${REASONS.map(([i, t, s]) => btn(`fairWhy:${i}`, `<i></i><span><b>${t}</b><small>${s}</small></span>`, '', ' role="radio" aria-checked="false"')).join('')}</div>
    <label class="fnote"><span>Was ist passiert? <small>freiwillig</small></span><textarea id="fairText" rows="2" maxlength="${MAX_NOTE}" autocomplete="off" placeholder="Kurz beschreiben, zum Beispiel wann im Match"></textarea><small id="fairLeft">${MAX_NOTE}</small></label></div>
    <footer>${btn('fairSend', 'Meldung senden', 'primary', ' id="fairSend" disabled')}${x.block ? '' : btn('fairSend:block', `${icon('lock')}Melden und blockieren`, 'danger', ' disabled')}<p>Ein Mensch prüft jede Meldung. Eine Meldung allein führt nie zu einer Strafe, und der andere erfährt nichts davon.</p></footer>`;
}
/** Bestätigung. o: { block: jetzt blockiert, id } */
export const thanksView = (p, o) => `${head('Danke für deine Meldung')}<div class="fdone">${icon('check')}<p>Die Meldung über <b>${esc(p.name)}</b> ist gespeichert und wird geprüft.</p><p>${o.block ? `${esc(p.name)} ist jetzt blockiert und kann dir weder schreiben noch dich einladen. Unter „Freunde“, „Anfragen“ kannst du das wieder aufheben.` : 'Du kannst den Spieler zusätzlich blockieren. Dann kann er dir weder schreiben noch dich einladen.'}</p></div><footer>${btn('fairShut', 'Fertig', 'primary')}${o.block || !o.id ? '' : btn(`fairBlock:${esc(o.id)}`, `${icon('lock')}Blockieren`, 'danger')}</footer>`;

const TITLE = { warn: 'Verwarnung', chat: 'Chatsperre', play: 'Spielbeschränkung', ban: 'Temporäre Sperre', perm: 'Dauerhafte Sperre', name: 'Dein Name wurde zurückgesetzt' };
const MEANS = { warn: 'Es ist nichts gesperrt. Bei weiteren Verstößen kann eine Beschränkung folgen.', chat: 'Lesen und spielen kannst du weiter, nur schreiben nicht.', play: 'Rangliste, Schnellsuche und Turniere sind gesperrt. Private Lobbys und Training gegen Bots gehen weiter.', ban: 'Online-Spiel und Chat sind gesperrt. Training gegen Bots geht weiter.', perm: 'Online-Spiel und Chat sind gesperrt. Training gegen Bots geht weiter.', name: 'Bitte wähle im Profil einen neuen Namen.' };
/** Hinweise der Moderation an den Spieler selbst. l: vom Server · gone: seit dem Empfang vergangene Zeit */
export const careView = (l, gone = 0) => `${head('Hinweis der Moderation')}<div class="fbody">${l.map(m => `<article class="care c-${Object.hasOwn(MARKS, m.kind) ? m.kind : 'warn'}"><h2>${TITLE[m.kind] || 'Hinweis'}${m.left ? ` <small>${leftText(Math.max(0, m.left - gone))}</small>` : ''}</h2><p><b>Grund:</b> ${esc(m.why)}</p>${m.text ? `<p>„${esc(m.text)}“</p>` : ''}<p>${MEANS[m.kind] || ''}</p></article>`).join('')}</div><footer>${btn('fairSeen', 'Verstanden', 'primary')}</footer>`;
/** Dauerhafte Zeile im Hauptmenü, solange etwas gilt */
export function careLine(l, gone = 0) { const m = l.filter(q => ['perm', 'ban', 'play', 'chat'].includes(q.kind)).sort((a, b) => ['perm', 'ban', 'play', 'chat'].indexOf(a.kind) - ['perm', 'ban', 'play', 'chat'].indexOf(b.kind))[0]; return m ? `${icon('lock')}<span><b>${TITLE[m.kind]}</b><small>${m.left ? leftText(Math.max(0, m.left - gone)) : 'Tippen für Einzelheiten'}</small></span>` : ''; }
