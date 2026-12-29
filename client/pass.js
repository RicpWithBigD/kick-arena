// Ablauf der Saison im Browser: Vorschau, Abholen, Anziehen, Restzeit. HTML: season.js, Regeln: shared/season.js, Wahrheit: server/seasons.js.
import { gainPart, headLine, headView, navLine, nameOf, pastView, restLine, stepView, tasksView, trackView, unlockView, wearing } from './season.js';
import { PART } from '../shared/roster.js';
import { STEPS, calendar, passOf, stepOf, waiting } from '../shared/season.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], FACE = ['ava', 'frame', 'emblem', 'title'];
/** app: Zugriff auf main.js { net, say, put, sound, calm, screen(), show, cast(), profile(), own(): { look, kit, title }, wear(item), confetti() } */
export function createPass(app) {
  const { net, say, put } = app, box = $('#unlock'); let tab = 0, sel = 0, gap = 0, past = null, wait = 0, timer = 0;      // gap: Uhr des Servers minus Laufzeit der Seite
  const now = () => performance.now() + gap, p = () => app.profile(), item = () => (p() && sel ? passOf(p().s.n)[sel - 1] : null);
  /** Zuerst das, was bereitliegt, sonst die nächste Stufe */
  const pick = () => { const s = p().s, lv = stepOf(s.xp); for (let i = 1; i <= lv; i++) if (!s.got.includes(i)) return i; return Math.min(STEPS, lv + 1); };
  function center(jump) { const t = $('#passTrack'), e = t.querySelector('.sel'); if (e) t.scrollTo({ left: e.offsetLeft - (t.clientWidth - e.offsetWidth) / 2, behavior: jump || app.calm() ? 'auto' : 'smooth' }); }
  function draw() {
    const q = p(), e = $('#season'); $$('#passTabs button').forEach((b, i) => b.classList.toggle('on', i === tab)); e.dataset.tab = tab; if (!q) { put('#passBody', '<p class="empty">Die Saison erscheint, sobald der Server erreichbar ist.</p>'); for (const id of ['#passHead', '#passTrack', '#passStep']) put(id, ''); return; }
    const t = now(), own = app.own(), fresh = !sel; if (!sel || sel > STEPS) sel = pick(); $('#passName').textContent = headLine(t); $('#passRest').textContent = restLine(t); put('#passHead', headView(q, t)); const n = waiting(q.s), all = $('#passAll'); all.style.display = n > 1 ? '' : 'none'; all.textContent = `Alle ${n} abholen`; const c = $('#passTabs .count'); c.textContent = n || '';
    if (!tab) { put('#passTrack', trackView(q, own.look, sel)); put('#passStep', stepView(q, sel, own)); if (fresh) center(1); put('#passBody', ''); } else put('#passBody', tab === 1 ? tasksView(q, t) : pastView(q, past));
  }
  /** Nur die Zeiten nachführen. Den Wechsel selbst macht der Server und schickt dann das neue Profil. */
  function tick() { if (app.screen() === 'season') { if (p()) { $('#passRest').textContent = restLine(now()); if (tab === 1) draw(); } } else if (app.screen() === 'main') nav(); }
  function nav() { const q = p(), e = $('#passNav'); e.querySelector('small').textContent = navLine(q, now()); const n = q ? waiting(q.s) : 0; e.querySelector('.count').textContent = n || ''; e.classList.toggle('hot', n > 0); }
  function open() { sel = 0; if (tab === 3) net.send('season', { a: 'past' }); draw(); clearInterval(timer); timer = setInterval(tick, 15000); }
  function shut() { box.classList.remove('on'); put('#unlock > div', ''); }
  const act = {
    passTab: v => { if (v === '2') return app.hoard(); tab = +v; $('#passBody').scrollTop = 0; if (tab === 3) net.send('season', { a: 'past', n: past?.n }); draw(); app.cast(); },
    passStep: i => { sel = +i; draw(); center(); app.cast(); },
    passTake: v => { if (!net.online) return say('Server nicht erreichbar'); if (performance.now() < wait) return; wait = performance.now() + 1500; net.send('season', { a: 'take', step: v === 'all' ? 'all' : +v }); },
    passWear: k => { const [kind, i] = k.split('.'), it = [kind, kind === 'title' ? i : +i]; app.wear(it); shut(); if (app.screen() === 'season') draw(); else app.redraw(); app.cast(); say(`${nameOf(it)} ausgewählt`); }, passShut: shut, passPast: n => net.send('season', { a: 'past', n: +n }),
  };
  box.onclick = e => { if (e.target === box) shut(); }; box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut(); } });
  const reveal = l => { put('#unlock > div', unlockView(l, app.own())); box.classList.add('on'); box.querySelector('.primary')?.focus({ preventScroll: true }); app.sound.found(); app.confetti(); };
  return {
    act, open, draw, nav, now, reveal,
    /** Neues Profil vom Server: Uhr stellen */
    clock: d => { if (Number.isFinite(d.now)) gap = d.now - performance.now(); if (p() && p().s.n !== d.s?.n) sel = 0; },
    back: () => (box.classList.contains('on') ? (shut(), true) : false),
    /** Figur für die freie Fläche: trägt, was gerade ausgewählt ist */
    model() { const own = app.own(), it = !tab && item(); if (!it || FACE.includes(it[0])) return { shot: 'season', kit: own.kit, look: own.look, cheer: 0 }; const [kind, i] = it; return { shot: kind === 'boots' ? 'seasonFeet' : kind === 'hair' || kind === 'tint' ? 'seasonHead' : 'season', kit: kind === 'kit' ? i : own.kit, look: PART[kind] ? wearing(own.look, it) : own.look, cheer: kind === 'cheer' ? 1 : 0 }; },
    gain: (l, t) => gainPart(l?.s, t),
    on(d) {
      if (d.a === 'past') { past = d; if (app.screen() === 'season' && tab === 3) draw(); return; } if (d.a !== 'took') return; wait = 0; if (!d.l.length) { draw(); return; }
      const l = d.l.map(i => passOf(d.n)[i - 1]); reveal(l); if (d.l.length === 1) sel = d.l[0]; draw();
    },
    week: () => calendar(now()).week,
  };
}
