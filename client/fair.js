// Ablauf im Browser: Spieler melden, blockieren und Hinweise der Moderation anzeigen. HTML: report.js, Regeln und Wahrheit: server/guard.js.
// Aus dem Browser kommen nur der Spieler, der Grund und eigene Worte. Chatverlauf und Match ergänzt der Server aus seinen eigenen Daten.
import { careLine, careView, pickWho, reportView, thanksView } from './report.js';
import { MAX_NOTE } from '../shared/fair.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
/** app: Zugriff auf main.js { net, say, put, phone, sound, name(), show, screen(), busy(): Online-Match, res(): letztes Ergebnis, pals: friends.js, chat(): offener Chat } */
export function createFair(app) {
  const { net, say, put } = app, box = $('#fair'), view = globalThis.visualViewport; let mode = '', who = null, from = '', why = -1, wait = 0, blocked = 0, list = [], at = 0, asked = new Set(), sayT = 0;      // mode: '' | 'pick' | 'form' | 'done' | 'care'
  const blocks = id => !!id && !!app.pals.data?.blocks.some(p => p.id === id);
  function open(m, html) { mode = m; put('#fair > div', html); box.classList.toggle('on', !!m); if (m) { box.firstElementChild.scrollTop = 0; fit(); } else document.activeElement?.blur?.(); }
  function shut() { open('', ''); who = null; wait = 0; clearTimeout(sayT); }
  function ask(p, f) { if (!app.name()) { say('Gib dir zuerst einen Namen'); app.show('profile'); return; } who = p; from = f; why = -1; wait = 0; blocked = blocks(p.id) ? 1 : 0; open('form', reportView(p, { from: f, block: blocked })); const t = $('#fairText'); t.oninput = () => { $('#fairLeft').textContent = MAX_NOTE - [...t.value].length; }; t.onfocus = () => setTimeout(() => t.scrollIntoView({ block: 'center' }), 250); }
  function ready() { $$('#fair footer button').forEach(b => { b.disabled = why < 0 || !!wait; }); $$('.fwhys button').forEach(b => { const on = b.dataset.a === 'fairWhy:' + why; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); }
  /** Am Handy füllt das Fenster den sichtbaren Bereich, damit die Tastatur weder Text noch Knöpfe verdeckt. */
  function fit() { if (!mode) return; box.style.height = app.phone && view ? view.height + 'px' : ''; box.style.top = app.phone && view ? view.offsetTop + 'px' : ''; }
  view?.addEventListener('resize', fit); view?.addEventListener('scroll', fit);
  function care() { const gone = performance.now() - at, l = careLine(list, gone); put('#careChip', l); $('#careChip').classList.toggle('on', !!l && app.screen() === 'main'); }
  /** Neues sofort zeigen, aber nie mitten in ein Match hinein */
  function notice() { care(); if (mode || app.busy() || !list.some(m => !m.seen && !asked.has(m.id))) return; open('care', careView(list, performance.now() - at)); }

  const act = {
    /** fair:card.ID | met.ID | chat.ID | match */
    fair: v => {
      const [f, id] = v.split('.'); if (!net.online) return say('Server nicht erreichbar');
      if (f === 'match') { const l = app.res()?.folk || []; if (l.length === 1) ask(l[0], 'match'); else if (l.length) open('pick', pickWho(l)); return; }
      const d = app.pals.data, p = app.chat.member(id) || app.pals.anyone(id); if (!p) return; const m = d?.met.find(q => q.id === id); ask({ ...app.pals.anyone(id), ...p, id, met: p.met || (m && { t: m.t, mode: m.mode, kind: m.kind }) }, f === 'chat' ? 'chat' : 'card');
    },
    fairWho: peer => { const p = app.res()?.folk.find(q => q.peer === peer); if (p) ask(p, 'match'); },
    fairWhy: i => { why = +i; ready(); }, fairShut: () => { if (mode === 'care') act.fairSeen(); else shut(); },
    fairSend: v => {
      if (why < 0 || wait || mode !== 'form') return; if (!net.online) return say('Server nicht erreichbar'); wait = 1; ready(); const b = v === 'block' ? 1 : 0; blocked ||= b;
      net.send('guard', { a: 'report', ...(from === 'match' ? { peer: who.peer } : { id: who.id }), why, x: $('#fairText').value, from, ...(from === 'chat' ? { chat: app.chat.sel } : {}), block: b }); clearTimeout(sayT); sayT = setTimeout(() => { if (wait) { wait = 0; ready(); say('Keine Antwort vom Server. Bitte noch einmal versuchen.'); } }, 8000);
    },
    fairBlock: id => { app.pals.block(id); blocked = 1; open('done', thanksView(who, { block: 1, id })); },
    fairCare: () => list.length && open('care', careView(list, performance.now() - at)), fairSeen: () => { for (const m of list) { asked.add(m.id); if (!m.seen) net.send('guard', { a: 'seen', id: m.id }); } shut(); care(); },
  };
  box.onclick = e => { if (e.target === box && mode !== 'form') act.fairShut(); };      // ein halb ausgefülltes Formular verschwindet nicht durch einen Klick daneben
  box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); act.fairShut(); } else if (/^Arrow(Up|Down)$/.test(e.key) && e.target.getAttribute('role') === 'radio') { e.preventDefault(); e.stopPropagation(); const l = $$('.fwhys button'), b = l[(l.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length]; b.focus(); act.fairWhy(b.dataset.a.split(':')[1]); } });
  return {
    act, on: {
      reported(d) { if (!wait) return; wait = 0; clearTimeout(sayT); if (mode !== 'form') return; if (!d.ok) return ready(); app.sound.found?.(); open('done', thanksView(who, { block: blocked, id: d.id })); },
      care(d) { list = d.list; at = performance.now(); if (mode === 'care') { if (list.length) open('care', careView(list)); else shut(); } notice(); },
    },
    /** Seitenwechsel: Vor und in einem Match steht nichts davor, danach kommen aufgeschobene Hinweise. */
    moved() { if (mode && ['game', 'versus'].includes(app.screen())) shut(); notice(); },
    get open() { return !!mode; }, back() { if (!mode) return false; act.fairShut(); return true; },
  };
}
