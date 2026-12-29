// Ablauf der Karriere im Browser: Modus und Reiter wählen, neue Saison, Anpfiff. HTML: career.js, Regeln: shared/career.js, Wahrheit: server/career.js.
// Der Browser schickt nur „neue Saison“ und „Anpfiff“. Tabelle und Spielplan rechnet er aus den gebuchten Ergebnissen im Profil.
import { dayView, headView, homeView, legend, navLine, pastView, planView, divOf, tableView, tabsView } from './career.js';
import { BOTTOM, CLUBS, DAYS, DIVS, LEAGUES, emptyCareer } from '../shared/career.js';

const $ = s => document.querySelector(s), WAIT = 8000;
/** app: { net, say, put, store, show, screen(), profile(), me(): { name, kit }, who(): eigene Angaben für den Server, leave(): Lobby und Suche verlassen } */
export function createLeague(app) {
  const { net, say, put, store } = app; let mode = LEAGUES.includes(store.get('league', '1')) ? store.get('league', '1') : '1', tab = 0, day = -1, wait = 0;
  const all = () => app.profile()?.car || null, car = () => all()?.[mode], me = () => { const m = app.me(); return mode === '2' ? { ...m, name: `Team ${m.name}` } : m; };
  function draw() {
    if (app.screen() !== 'career') return; const c = car(), el = $('#career'); document.querySelectorAll('#carMode button').forEach((b, i) => b.classList.toggle('on', LEAGUES[i] === mode)); if (c && !c.foes.length && tab < 3) tab = 0; el.dataset.tab = tab; put('#carTabs', tabsView(tab));
    if (!c) { put('#carHead', ''); put('#carBody', '<p class="empty">Die Karriere erscheint, sobald der Server erreichbar ist.</p>'); return; } $('#carTabs').style.display = c.foes.length || c.past.length ? '' : 'none'; put('#carHead', headView(c));
    const d = day < 0 ? Math.min(c.res.length, DAYS - 1) : day, m = me(); el.dataset.empty = c.foes.length ? '' : 1;
    put('#carBody', tab === 3 ? pastView(c) : !tab ? homeView(c, m, wait) : tab === 1 ? tableView(c, m) + legend(divOf(c)) : `${planView(c, m, d)}<section class="lone"><header><button data-a="carDay:${Math.max(0, d - 1)}" ${d ? '' : 'disabled'} aria-label="Vorheriger Spieltag">‹</button><h2>${d + 1}. Spieltag</h2><button data-a="carDay:${Math.min(DAYS - 1, d + 1)}" ${d < DAYS - 1 ? '' : 'disabled'} aria-label="Nächster Spieltag">›</button></header>${dayView(c, m, d)}</section>`);
  }
  const free = () => { clearTimeout(wait); wait = 0; draw(); }, ask = (a, more) => { if (wait) return; if (!net.online) return say('Dafür brauchst du eine Verbindung zum Server'); wait = setTimeout(() => { free(); say('Der Server antwortet nicht. Bitte versuche es noch einmal.'); }, WAIT); net.send('career', { ...more, a, mode }); draw(); };
  const play = () => { app.leave(); ask('play', app.who()); };
  return {
    draw, enter() { day = -1; draw(); $('#carBody').scrollTop = 0; }, on(d) { free(); if (d.a === 'no') say(d.text); else if (d.a === 'new') { tab = 0; day = -1; draw(); $('#carBody').scrollTop = 0; } },
    /** Anpfiff vom Server. Wer nach einem Verbindungsabbruch zurückkommt, sieht danach die passende Karriere. */
    began(g) { clearTimeout(wait); wait = 0; mode = g.mode; tab = 0; day = -1; }, lost: () => { if (wait) free(); },
    nav: () => navLine(all()), over: () => !!(all() || emptyCareer())[mode].end, title: g => `${DIVS[g.div] || DIVS[BOTTOM]}, ${g.day + 1}. Spieltag`, foe: g => CLUBS[g.foe]?.[0] || 'Gegner', own: () => me().name, next: play,
    act: { carMode: v => { if (!LEAGUES.includes(v)) return; mode = v; store.set('league', v); day = -1; draw(); }, carTab: v => { tab = +v; day = -1; draw(); $('#carBody').scrollTop = 0; if (tab === 2 && !document.body.classList.contains('phone')) $('.lplan .next')?.scrollIntoView({ block: 'nearest' }); }, carDay: v => { day = +v; draw(); }, carNew: () => ask('new'), carPlay: play },
  };
}
