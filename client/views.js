// Inhalte von Lobby, Profil und Ergebnis als HTML. Reine Funktionen ohne Browser (test/menu.test.js): Eingabe sind nur echte Match- und Profildaten.
import { icon } from './icons.js';
import { avatar, emblem } from './crests.js';
import { levelOf, total } from '../shared/stats.js';
import { clubName } from '../shared/career.js';
import { rankByCode, titleName } from '../shared/progress.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
/** Gesicht eines Spielers mit Profilbild und Rahmen. p.look wie in shared/roster.js · tier: Rangfarbe des Rands */
export const portrait = (p, tier = '') => { const l = p.look || [0, 0, 0, 0, 0], ava = avatar(l[6]), f = l[7] | 0; return `<span class="hex${tier === '' ? '' : ' tier' + tier}${f ? ' f' + f : ''}">${ava || `<img alt="" data-look="${esc(l.join('.'))}">`}</span>`; };
/** Emblem neben dem Namen */
export const crest = p => emblem(p.look?.[8]);
export const MODE = { 1: '1 gegen 1', 2: '2 gegen 2', duel: 'Freistoß-Duell', bots: 'Gegen Bots', street: 'Straßenkick', s1: 'Straßenkick 1 gegen 1', s2: 'Straßenkick 2 gegen 2' };
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;

// ---------- Lobby ----------
/** Plätze der Reihe nach: erst Team 1, dann Team 2. Zu jedem Platz: Spieler, Bot oder frei. */
export function seats(d) {
  return [0, 1].flatMap(t => { const l = d.players.filter(p => p.team === t), n = d.size / 2; return Array.from({ length: n }, (_, i) => ({ t, p: l[i] || null, bot: !l[i] && i < l.length + (d.fill?.[t] || 0) })); });
}
export function slots(d, me) {
  const host = d.host === me, state = p => (!p.on ? ['off', 'Verbindung weg'] : p.stay ? ['wait', 'sieht das Ergebnis an'] : p.id === d.host && !d.quick ? ['ok', 'Gastgeber'] : p.ready ? ['ok', 'Bereit'] : ['wait', 'Nicht bereit']);
  return seats(d).map(({ t, p, bot }) => {
    if (p) { const [c, text] = state(p), kick = host && !p.on ? `<button class="mini" data-a="kick:${esc(p.id)}" aria-label="Platz von ${esc(p.name)} freigeben">${icon('close')}</button>` : ''; return `<div class="slot t${t}${p.id === me ? ' mine' : ''}"><b>${p.id === d.host ? icon('crown') : ''}<span>${esc(p.name)}</span>${crest(p)}</b><small>${p.rk >= 0 ? rankByCode(p.rk | 0).name : `Stufe ${p.lv | 0}`}${titleName(p.title) ? ' · ' + titleName(p.title) : ''}${p.id === me ? ' · du' : ''}</small><em class="${c}">${p.swap ? 'möchte tauschen' : text}</em>${kick}</div>`; }
    if (bot) return `<div class="slot t${t} bot"><b>${icon('bot')}<span>Bot</span></b><small>${['Leicht', 'Normal', 'Schwer'][d.level] || 'Normal'}</small><em class="ok">Bereit</em>${host ? `<button class="mini" data-a="bot:${t}.-1" aria-label="Bot aus Team ${t + 1} entfernen">${icon('close')}</button>` : ''}</div>`;
    return `<div class="slot t${t} free${d.quick ? ' seek' : ''}"><b><span>${d.quick ? 'Gegner wird gesucht' : 'Freier Platz'}</span></b>${!d.quick && host ? `<button data-a="bot:${t}.1">${icon('plus')}Bot</button>` : ''}</div>`;
  }).join('');
}
export function lobbyLine(d, me) {
  const host = d.host === me, mine = d.players.find(p => p.id === me), open = d.size - d.players.length - (d.fill?.[0] || 0) - (d.fill?.[1] || 0), late = d.players.filter(p => p.id !== d.host && !p.ready), gone = d.players.filter(p => !p.on);
  if (d.seek) return 'Ihr sucht gemeinsam ein Ranglistenspiel'; if (d.soon) return 'Alle da, es geht los!'; if (d.quick && d.players.length < d.size) return `${many(d.players.length, 'Spieler', 'Spieler')} von ${d.size}. Das Match startet von selbst.`;
  if (gone.length) return `${gone.map(p => p.name).join(' und ')}: Verbindung weg`; if (open > 0) return host ? `Noch ${many(open, 'freier Platz', 'freie Plätze')}: Freunde einladen oder Bots einsetzen` : `Noch ${many(open, 'freier Platz', 'freie Plätze')}`;
  if (late.length) return mine && !mine.ready && !host ? 'Tippe auf „Bereit“, wenn du so weit bist' : `Warte auf ${late.map(p => p.name).join(' und ')}`; return host ? 'Alle bereit. Du kannst starten.' : 'Der Gastgeber startet gleich das Match';
}

// ---------- Profil ----------
export const winRate = s => (s.n ? Math.round(s.w / s.n * 100) + ' %' : '–');
export function levelBar(xp) { const l = levelOf(xp); return `<div class="xp"><span>Stufe ${l.lv}</span><i><u style="width:${Math.round(l.at / l.need * 100)}%"></u></i><small>${l.at} / ${l.need} XP</small></div>`; }
export function ago(t, now = Date.now()) { const m = Math.floor((now - t) / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24); return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} min` : h < 24 ? `vor ${h} Std.` : d < 7 ? `vor ${many(d, 'Tag', 'Tagen')}` : new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' }); }
/** Gegner eines Eintrags: in der Karriere der Verein, sonst die Namen */
export const rivals = h => (h.car && clubName(h.club) ? [clubName(h.club)] : h.vs).map(esc).join(' & ');
const row = h => `<li class="${h.w ? 'won' : 'lost'}${h.id ? ' open' : ''}">${h.id ? `<button data-a="report:${esc(h.id)}" aria-label="Spielbericht öffnen"></button>` : ''}<b>${h.w ? 'Sieg' : h.left ? 'Verlassen' : 'Niederlage'}</b><strong>${h.sc[0]} : ${h.sc[1]}</strong><span>${MODE[h.mode]}${rivals(h) ? ' · gegen ' + rivals(h) : ''}<small>${[ago(h.t), h.bots ? 'mit Bots' : '', h.g ? many(h.g, 'Tor', 'Tore') : '', h.a ? many(h.a, 'Vorlage', 'Vorlagen') : ''].filter(Boolean).join(' · ')}</small></span><em>${h.rt ? `<i class="rt" title="Note">${(h.rt / 10).toFixed(1).replace('.', ',')}${h.mvp ? ' MVP' : ''}</i>` : ''}${h.d ? `<b class="${h.d < 0 ? 'down' : 'up'}">${h.d < 0 ? '−' : '+'}${Math.abs(h.d)}</b>` : ''}${h.xp ? `${h.xp} XP` : ''}</em></li>`;
/** s: Statistik (shared/stats.js) · groups: welche Modi · empty: Text, solange nichts gespielt wurde · form: Entwicklung (formView in result.js) */
export function statsView(s, groups, empty, form = '') {
  const t = total(s, groups); if (!t.n) return `<p class="empty">${empty}</p>`;
  const tile = (v, n) => `<div><b>${v}</b><span>${n}</span></div>`, two = s.m['2'].n + s.m.bots.n + s.m.street.n > 0;
  return `<div class="tiles6">${tile(t.w, 'Siege')}${tile(t.l, 'Niederlagen')}${tile(winRate(t), 'Siegquote')}${tile(t.g, 'Tore')}${tile(t.a, 'Vorlagen')}${tile(t.n ? (t.g / t.n).toFixed(1).replace('.', ',') : '–', 'Tore je Spiel')}</div>
    <h2>Nach Spielmodus</h2><div class="scrollx"><table class="modes"><thead><tr><th>Modus</th>${['Spiele', 'Siege', 'Niederl.', 'Tore', 'Vorl.', 'Schüsse', 'Ballgew.', 'Paraden'].map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${groups.filter(g => s.m[g].n).map(g => `<tr><th>${MODE[g]}</th>${['n', 'w', 'l', 'g', 'a', 'sh', 'tk', 'sv'].map(k => `<td>${k === 'sv' && g !== 'duel' && g !== 'bots' || k === 'a' && !two || (g === 'duel' && (k === 'a' || k === 'tk')) ? '–' : s.m[g][k]}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${form}<h2>Letzte Spiele${s.hist.some(h => h.id) ? '<small>Antippen öffnet den Spielbericht</small>' : ''}</h2><ul class="hist">${s.hist.map(row).join('')}</ul>`;
}

// ---------- Ergebnis (Ansichten: result.js) ----------
/** Wie es online weitergeht: Zeile unter den Knöpfen des Ergebnisses. */
export function rematchLine(d, me) {
  if (!d) return ''; const rest = d.players.filter(p => p.id !== me), mine = d.players.find(p => p.id === me); if (d.soon) return 'Revanche startet …'; if (d.ranked && d.players.length < d.size) return d.size > 2 ? 'Nicht mehr alle da, eine Revanche geht nicht mehr' : 'Der Gegner ist gegangen';
  if (!rest.length && d.size - 1 > (d.fill?.[0] || 0) + (d.fill?.[1] || 0)) return d.quick ? (mine?.again ? 'Der Gegner ist gegangen. Ein neuer wird gesucht …' : 'Der Gegner ist gegangen') : 'Die anderen sind gegangen. In der Lobby kannst du neu einladen oder Bots einsetzen.';
  const want = rest.filter(p => p.again), lobby = d.ranked || d.playing ? [] : rest.filter(p => !p.again && !p.stay && p.on), n = l => l.map(p => p.name).join(' und ');
  return [want.length ? `${n(want)} ${want.length > 1 ? 'wollen' : 'will'} eine Revanche` : '', lobby.length ? `${n(lobby)} ${lobby.length > 1 ? 'sind' : 'ist'} in der Lobby` : '', mine?.again && want.length < rest.length ? 'Warte auf die anderen …' : ''].filter(Boolean).join(' · ');
}

/** Kurzanleitung in den Einstellungen. kind: 'keys', 'pad' oder 'touch' · key(Aktion): schon gesicherte Beschriftung */
export function howto(kind, key) {
  const t = kind === 'touch', n = a => (t ? { pass: 'Pass', high: 'Hoch', trick: 'Trick' }[a] : key(a)), dir = kind === 'keys' ? 'Richtung' : 'Stick', eng = kind === 'keys' ? key('close') : 'Stick sanft';
  const block = (h, l) => `<section><h3>${h}</h3><dl>${l.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></section>`;
  return block('Passen', [[`${n('pass')} tippen`, 'kurzer, schwacher Pass'], [`${n('pass')} halten`, 'fester und weiter, nach 0,7 Sekunden voll'], [`${n('high')} halten`, 'hoher Pass über den Gegner, Halten bestimmt die Weite'], ['Strich im Balken', 'diese Stärke passt zum Mitspieler'], ['Abbrechen', t ? '„Schuss“ oder „Tackling“ antippen' : `${key('shoot')} oder ${key('tackle')} drücken`]])
    + block('Ball führen', [[eng + (kind === 'pad' ? ` oder ${key('close')}` : ''), 'eng am Fuß, langsam, für enge Haken'], [t ? 'Stick voll' : 'Laufen', 'normales Dribbling'], [t ? 'Sprint' : key('sprint'), 'weite Kontakte, schnell, schwerer zu stoppen']])
    + block('Tricks', [[`${dir} nach vorn + ${n('trick')}`, 'Übersteiger, schräg gehalten bricht er seitlich aus'], [`${dir} zur Seite + ${n('trick')}`, 'Haken: schneller Richtungswechsel'], [`${dir} zurück + ${n('trick')}`, 'Rückzieher mit der Sohle'], [`eng geführt, nach vorn + ${n('trick')}`, 'Körperfinte'], [`eng geführt, zur Seite + ${n('trick')}`, 'Innen-Außen'], [`ohne Richtung + ${n('trick')}`, 'Lupfer'], ['Achtung', 'im Sprint und unter Druck misslingt ein Trick öfter']])
    + block('Hohe Bälle annehmen', [['Stehen bleiben', 'die Figur dreht sich zum Ball, der Ring am Boden zeigt, wo er herunterkommt'], ['Höhe entscheidet', 'Brust, Oberschenkel oder Fuß'], [dir, 'nimmt den Ball in diese Richtung mit']]);
}
