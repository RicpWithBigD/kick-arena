// Gegnersuche als HTML und Text: Suchleiste, gefundenes Match, Gegenüberstellung vor dem Anpfiff, Ranglistenkarten der Moduswahl.
// Reine Funktionen ohne Browser (test/menu.test.js). Alle Werte kommen vom Server, hier wird nichts berechnet, was zählt.
import { badge } from './icons.js';
import { crest, esc } from './views.js';
import { rankInfo } from './ladder.js';
import { FLOOR, WHY, rankByCode } from '../shared/progress.js';

const NAME = { 1: '1 gegen 1', 2: '2 gegen 2' }, num = n => String(n).replace(/\B(?=(\d{3})+$)/g, '.'), signed = d => (d < 0 ? '−' : '+') + Math.abs(d);
export const clock = s => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
export const seekTitle = s => `${s.duo ? 'Team sucht' : 'Suche'} ${NAME[s.mode] || ''}`;
/** Zweite Zeile der Suchleiste: wie weit gesucht wird und ob überhaupt jemand da ist. sec: Wartezeit */
export function seekLine(s, sec) {
  const need = s.mode === '2' ? 4 : 2, range = `${num(Math.max(FLOOR, s.lo | 0))} bis ${num(s.hi | 0)} Punkte`;
  if (s.n < need) return sec > 20 ? (need > 2 ? `${s.n} von 4 Spielern da` : 'Gerade sucht sonst niemand') + (s.duo ? '' : ', du kannst so lange üben') : range; return `${range} · ${s.n} suchen`;
}
/** Warum die Suche zu Ende ist. left: Sperre in Sekunden */
export function offText(why, left = 0) {
  const t = { missed: 'Match nicht rechtzeitig angenommen.', declined: 'Match abgelehnt.', left: 'Du hast das Match vor dem Anpfiff verlassen.', gone: 'Suche beendet: Verbindung war zu lange weg.', twin: 'Dieses Profil sucht jetzt in einem anderen Fenster.', closing: 'Der Server startet neu. Bitte gleich noch einmal suchen.', group: 'Suche beendet: Eure Gruppe hat sich geändert.', mate: 'Suche beendet: Dein Mitspieler hat abgebrochen oder nicht angenommen.' }[why] || '';
  return why === 'lock' || left > 0 ? `${t} Neue Suche in ${left < 90 ? `${left} Sekunden` : `${Math.ceil(left / 60)} Minuten`} möglich.`.trim() : t;
}
export const foundLine = s => (s.me ? (s.need - s.yes > 1 ? `Dabei. Warte auf ${s.need - s.yes} Spieler …` : 'Dabei. Warte auf den letzten Spieler …') : `Rangliste ${NAME[s.mode] || ''}`);
export const pips = s => Array.from({ length: s.need | 0 }, (_, i) => `<i class="${i < s.yes ? 'on' : ''}"></i>`).join('');

/** Ein Team der Gegenüberstellung. */
export function versusTeam(d, t, me) {
  return d.players.filter(p => p.team === t).map(p => { const r = p.rk >= 0 ? rankByCode(p.rk | 0) : null; return `<div class="vp tier${r ? r.tier : -1}${p.id === me ? ' mine' : ''}">${badge(p.rk ?? -1, p.n | 0)}<div><b>${esc(p.name)}${crest(p)}</b><strong>${r ? r.name : 'Einstufung'}</strong><small>${num(p.p | 0)} Punkte<span> · ${p.w | 0} ${p.w === 1 ? 'Sieg' : 'Siege'} · ${p.l | 0} ${p.l === 1 ? 'Niederlage' : 'Niederlagen'}</span></small></div><em class="${p.on ? 'ok' : 'off'}">${p.on ? 'Bereit' : 'Verbindung weg'}</em></div>`; }).join('');
}
/** Worum es geht: Punkte für Sieg und Niederlage oder der Grund, warum es keine gibt. */
export function stakeLine(d, me) {
  if (d.why) return esc(WHY[d.why] || 'Ohne Rangpunkte'); const s = d.players.find(p => p.id === me)?.stake; return s ? `<span class="up">Sieg ${signed(s[0])}</span><span class="down">Niederlage ${signed(s[1])}</span>` : '';
}
/** Inhalt der Ranglistenkarten in der Moduswahl. */
export function rankedTag(e, on) { const r = rankInfo(e); return `<span class="tagline">${on ? 'Suche läuft' : 'Rangliste'}</span><span class="myrk tier${r.tier}">${badge(r.code, e.n)}<span><em>${r.name}</em>${r.code < 0 ? '' : `<strong>${num(e.p)} Punkte</strong>`}<i class="gauge"><u style="width:${Math.round(r.part * 100)}%"></u></i><small>${r.line}</small></span></span>`; }
