// Inhalte von Lobby, Profil und Ergebnis als HTML. Reine Funktionen ohne Browser (test/menu.test.js): Eingabe sind nur echte Match- und Profildaten.
import { icon } from './icons.js';
import { avatar, emblem } from './crests.js';
import { TALLY, readTally, levelOf, total, SUMS } from '../shared/stats.js';
import { rankByCode, titleName } from '../shared/progress.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
/** Gesicht eines Spielers mit Profilbild und Rahmen. p.look wie in shared/roster.js · tier: Rangfarbe des Rands */
export const portrait = (p, tier = '') => { const l = p.look || [0, 0, 0, 0, 0], ava = avatar(l[6]), f = l[7] | 0; return `<span class="hex${tier === '' ? '' : ' tier' + tier}${f ? ' f' + f : ''}">${ava || `<img alt="" data-look="${esc(l.join('.'))}">`}</span>`; };
/** Emblem neben dem Namen */
export const crest = p => emblem(p.look?.[8]);
export const MODE = { 1: '1 gegen 1', 2: '2 gegen 2', duel: 'Freistoß-Duell', bots: 'Gegen Bots', street: 'Straßenkick', s1: 'Straßenkick 1 gegen 1', s2: 'Straßenkick 2 gegen 2' };
const pct = (a, b) => (a + b ? Math.round(a / (a + b) * 100) : 50), many = (n, one, more) => `${n} ${n === 1 ? one : more}`;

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
const row = h => `<li class="${h.w ? 'won' : 'lost'}"><b>${h.w ? 'Sieg' : h.left ? 'Verlassen' : 'Niederlage'}</b><strong>${h.sc[0]} : ${h.sc[1]}</strong><span>${MODE[h.mode]}${h.vs.length ? ' · gegen ' + h.vs.map(esc).join(' & ') : ''}<small>${[ago(h.t), h.bots ? 'mit Bots' : '', h.g ? many(h.g, 'Tor', 'Tore') : '', h.a ? many(h.a, 'Vorlage', 'Vorlagen') : ''].filter(Boolean).join(' · ')}</small></span><em>${h.d ? `<b class="${h.d < 0 ? 'down' : 'up'}">${h.d < 0 ? '−' : '+'}${Math.abs(h.d)}</b>` : ''}${h.xp ? `${h.xp} XP` : ''}</em></li>`;
/** s: Statistik (shared/stats.js) · groups: welche Modi · empty: Text, solange nichts gespielt wurde */
export function statsView(s, groups, empty) {
  const t = total(s, groups); if (!t.n) return `<p class="empty">${empty}</p>`;
  const tile = (v, n) => `<div><b>${v}</b><span>${n}</span></div>`, two = s.m['2'].n + s.m.bots.n + s.m.street.n > 0;
  return `<div class="tiles6">${tile(t.w, 'Siege')}${tile(t.l, 'Niederlagen')}${tile(winRate(t), 'Siegquote')}${tile(t.g, 'Tore')}${tile(t.a, 'Vorlagen')}${tile(t.n ? (t.g / t.n).toFixed(1).replace('.', ',') : '–', 'Tore je Spiel')}</div>
    <h2>Nach Spielmodus</h2><div class="scrollx"><table class="modes"><thead><tr><th>Modus</th>${['Spiele', 'Siege', 'Niederl.', 'Tore', 'Vorl.', 'Schüsse', 'Ballgew.', 'Paraden'].map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${groups.filter(g => s.m[g].n).map(g => `<tr><th>${MODE[g]}</th>${['n', 'w', 'l', 'g', 'a', 'sh', 'tk', 'sv'].map(k => `<td>${k === 'sv' && g !== 'duel' && g !== 'bots' || k === 'a' && !two || (g === 'duel' && (k === 'a' || k === 'tk')) ? '–' : s.m[g][k]}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <h2>Letzte Spiele</h2><ul class="hist">${s.hist.map(row).join('')}</ul>`;
}

// ---------- Ergebnis ----------
/** Alles, was die Ergebnistafel zeigt, aus dem Endstand des Servers. teams: Anzeigename und Farbe je Team. */
export function report({ roster, me, mode, s, teams }) {
  const w = s.sc[0] > s.sc[1] ? 0 : 1, mine = roster[me], won = mine ? mine.team === w : null, st = s.s, duel = mode === 'duel', street = mode === 'street';
  return { w, won, duel, street, sc: s.sc, teams, title: won === null ? `${teams[w].name} gewinnt` : won ? 'Sieg' : 'Niederlage', note: duel ? (s.d?.res?.[0]?.length > 5 ? 'Entschieden im Sudden Death' : 'Freistoß-Duell') : s.ot ? 'Entschieden durch Golden Goal' : street ? 'Straßenkick' : 'Endstand',
    players: roster.map((r, j) => ({ j, name: r.name, team: r.team, bot: !!r.bot, me: j === me, st: readTally(st?.pl?.[j]) })).sort((a, b) => (a.team !== w) - (b.team !== w) || b.st.g - a.st.g || b.st.a - a.st.a || a.j - b.j),
    goals: (st?.goals || []).map(([t, by, as, sec, own]) => ({ t, by: roster[by]?.name ?? '', as: roster[as]?.name ?? '', min: Math.floor(Math.max(0, sec) / 60) + 1, own: !!own })),
    rounds: duel && s.d ? roster.map((r, j) => ({ name: r.name, team: r.team, res: s.d.res[j] || [] })) : null, bars: st && !duel ? [['Ballbesitz', pct(st.poss[0], st.poss[1]), 100 - pct(st.poss[0], st.poss[1]), ' %'], ['Schüsse', ...st.shots, ''], ...(street ? [] : [['Paraden', ...st.saves, ''], ['Fouls', ...st.fouls, '']])] : [] };
}
export function resultView(r) {
  const col = r.duel ? [['g', 'Treffer'], ['sv', 'Paraden']] : [['g', 'Tore'], ...(r.players.length > 2 ? [['a', 'Vorlagen']] : []), ['sh', 'Schüsse'], ...(r.players.length > 2 ? [['ps', 'Pässe']] : []), ['tk', 'Ballgewinne'], ...(r.street ? [] : [['fl', 'Fouls']])], c = t => `style="--c:${esc(r.teams[t].color)}"`;
  const cards = p => '<i class="y"></i>'.repeat(p.st.y) + '<i class="r"></i>'.repeat(p.st.r);
  return `<div class="final"><div ${c(0)}><span>${esc(r.teams[0].name)}</span></div><b>${r.sc[0]}<i>:</i>${r.sc[1]}</b><div ${c(1)}><span>${esc(r.teams[1].name)}</span></div></div><div id="resGain"></div>
    ${r.goals.length ? `<ul class="goals">${r.goals.map(g => `<li class="t${g.t}" ${c(g.t)}><b>${g.min}.</b> ${g.own ? `Eigentor ${esc(g.by)}` : esc(g.by) || 'Tor'}${g.as ? `<small>Vorlage ${esc(g.as)}</small>` : ''}</li>`).join('')}</ul>` : ''}
    ${r.rounds ? `<ul class="rounds">${r.rounds.map(q => `<li ${c(q.team)}><span>${esc(q.name)}</span>${q.res.map(x => `<i class="${x ? 'g' : 'x'}">${icon(x ? 'check' : 'close')}</i>`).join('')}</li>`).join('')}</ul>` : ''}
    <table class="who"><thead><tr><th>Spieler</th>${col.map(k => `<th>${k[1]}</th>`).join('')}</tr></thead><tbody>${r.players.map(p => `<tr class="${p.me ? 'me' : ''}" ${c(p.team)}><th><span>${esc(p.name)}</span>${p.me ? '<small>du</small>' : p.bot ? '<small>Bot</small>' : ''}${cards(p)}</th>${col.map(k => `<td>${p.st[k[0]]}</td>`).join('')}</tr>`).join('')}</tbody></table>
    ${r.bars.length ? `<dl class="bars" style="--a:${esc(r.teams[0].color)};--b:${esc(r.teams[1].color)}">${r.bars.map(([n, a, b, u]) => `<div><dd>${a}${u}</dd><dt>${n}</dt><dd>${b}${u}</dd><i style="--v:${pct(a, b)}%"></i></div>`).join('')}</dl>` : ''}${r.folk?.length ? `<button data-a="fair:match" class="rep">${icon('flag')}Spieler melden</button>` : ''}`;
}
/** Wie es online weitergeht: Zeile unter den Knöpfen des Ergebnisses. */
export function rematchLine(d, me) {
  if (!d) return ''; const rest = d.players.filter(p => p.id !== me), mine = d.players.find(p => p.id === me); if (d.soon) return 'Revanche startet …'; if (d.ranked && d.players.length < d.size) return d.size > 2 ? 'Nicht mehr alle da, eine Revanche geht nicht mehr' : 'Der Gegner ist gegangen';
  if (!rest.length && d.size - 1 > (d.fill?.[0] || 0) + (d.fill?.[1] || 0)) return d.quick ? (mine?.again ? 'Der Gegner ist gegangen. Ein neuer wird gesucht …' : 'Der Gegner ist gegangen') : 'Die anderen sind gegangen. In der Lobby kannst du neu einladen oder Bots einsetzen.';
  const want = rest.filter(p => p.again), lobby = d.ranked || d.playing ? [] : rest.filter(p => !p.again && !p.stay && p.on), n = l => l.map(p => p.name).join(' und ');
  return [want.length ? `${n(want)} ${want.length > 1 ? 'wollen' : 'will'} eine Revanche` : '', lobby.length ? `${n(lobby)} ${lobby.length > 1 ? 'sind' : 'ist'} in der Lobby` : '', mine?.again && want.length < rest.length ? 'Warte auf die anderen …' : ''].filter(Boolean).join(' · ');
}
export const checked = [TALLY, SUMS];

/** Kurzanleitung in den Einstellungen. kind: 'keys', 'pad' oder 'touch' · key(Aktion): schon gesicherte Beschriftung */
export function howto(kind, key) {
  const t = kind === 'touch', n = a => (t ? { pass: 'Pass', high: 'Hoch', trick: 'Trick' }[a] : key(a)), dir = kind === 'keys' ? 'Richtung' : 'Stick', eng = kind === 'keys' ? key('close') : 'Stick sanft';
  const block = (h, l) => `<section><h3>${h}</h3><dl>${l.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></section>`;
  return block('Passen', [[`${n('pass')} tippen`, 'kurzer, schwacher Pass'], [`${n('pass')} halten`, 'fester und weiter, nach 0,7 Sekunden voll'], [`${n('high')} halten`, 'hoher Pass über den Gegner, Halten bestimmt die Weite'], ['Strich im Balken', 'diese Stärke passt zum Mitspieler'], ['Abbrechen', t ? '„Schuss“ oder „Tackling“ antippen' : `${key('shoot')} oder ${key('tackle')} drücken`]])
    + block('Ball führen', [[eng + (kind === 'pad' ? ` oder ${key('close')}` : ''), 'eng am Fuß, langsam, für enge Haken'], [t ? 'Stick voll' : 'Laufen', 'normales Dribbling'], [t ? 'Sprint' : key('sprint'), 'weite Kontakte, schnell, schwerer zu stoppen']])
    + block('Tricks', [[`${dir} nach vorn + ${n('trick')}`, 'Übersteiger, schräg gehalten bricht er seitlich aus'], [`${dir} zur Seite + ${n('trick')}`, 'Haken: schneller Richtungswechsel'], [`${dir} zurück + ${n('trick')}`, 'Rückzieher mit der Sohle'], [`eng geführt, nach vorn + ${n('trick')}`, 'Körperfinte'], [`eng geführt, zur Seite + ${n('trick')}`, 'Innen-Außen'], [`ohne Richtung + ${n('trick')}`, 'Lupfer'], ['Achtung', 'im Sprint und unter Druck misslingt ein Trick öfter']])
    + block('Hohe Bälle annehmen', [['Stehen bleiben', 'die Figur dreht sich zum Ball, der Ring am Boden zeigt, wo er herunterkommt'], ['Höhe entscheidet', 'Brust, Oberschenkel oder Fuß'], [dir, 'nimmt den Ball in diese Richtung mit']]);
}
