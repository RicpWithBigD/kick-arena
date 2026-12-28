// Moderationsseite (/moderation). Alle Rechte prüft der Server bei jeder einzelnen Anfrage (server/guard.js), diese Seite zeigt nur an.
// Der Zugangscode wird nie gespeichert. Nach einem Verbindungsabbruch meldet eine kurzlebige Marke wieder an, die nur im Speicher dieser Seite liegt.
import { Net } from '../net.js';
import { fileView, listView, tabsView } from './views.js';

const $ = s => document.querySelector(s); let pass = '', tab = 'list', page = 0, list = null, file = null, sel = '', open = 0, pick = { kind: '', why: null, span: 0 }, sure = 0, idle = 0;
const send = (a, d) => net.send('mod', { a, ...d }), say = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => e.classList.remove('on'), 4000); };
const own = () => { try { return localStorage.getItem('ka_name') || ''; } catch { return ''; } }, has = () => { try { return !!localStorage.getItem('ka_key'); } catch { return false; } };
const load = () => { if (tab === 'find') return; send(tab === 'done' ? 'list' : tab, { page, ...(tab === 'done' ? { done: 1 } : {}) }); };
function drawList() { $('#tabs').innerHTML = tabsView(tab, open); $('#list').innerHTML = listView(tab, list, sel); }
/** Akte neu zeichnen, ohne begonnene Texte zu verlieren */
function drawFile(keep) { const old = keep ? ['#text', '#note'].map(s => $(s)?.value || '') : ['', ''], off = keep ? [...document.querySelectorAll('[data-ref]')].filter(e => !e.checked).map(e => e.dataset.ref) : [], hard = keep && $('#severe')?.checked, y = keep ? $('#file').scrollTop : 0; $('#file').innerHTML = fileView(file, pick); if ($('#text')) { $('#text').value = old[0]; $('#note').value = old[1]; } for (const id of off) { const e = document.querySelector(`[data-ref="${CSS.escape(id)}"]`); if (e) e.checked = false; } if (hard && $('#severe')) $('#severe').checked = true; $('#file').scrollTop = y; }
function gate(on, t = '') { $('#login').hidden = on; $('#work').hidden = !on; $('#out').hidden = !on; $('#bad').textContent = t; if (!on) { $('#who').textContent = ''; file = list = null; sel = ''; $('#file').innerHTML = $('#list').innerHTML = ''; } }
const refs = () => [...document.querySelectorAll('[data-ref]')].filter(e => e.checked).map(e => e.dataset.ref);
/** Zweiter Klick bestätigt, damit nichts aus Versehen passiert */
function twice(b, f) { if (sure === b) { sure = 0; f(); return; } sure = b; const was = b.textContent; b.textContent = 'Wirklich? Noch einmal klicken'; setTimeout(() => { if (sure === b) sure = 0; if (b.isConnected) b.textContent = was; }, 4000); }

const net = new Net({
  state(on) { $('#net').textContent = on ? 'Verbunden' : 'Keine Verbindung'; $('#net').classList.toggle('off', !on); if (on && pass) send('in', { pass }); },
  hi(d) { if (d.key || !has()) gate(false, 'In diesem Browser gibt es noch kein Spielerprofil. Öffne zuerst das Spiel und gib dir einen Namen.'); },
  err: say, note: say,
  mod(d) {
    if (d.a === 'in') { pass = d.pass; $('#code').value = ''; $('#who').textContent = d.name; const back = !$('#work').hidden; gate(true); if (!back || !list) load(); drawList(); drawFile(back); return; }
    if (d.a === 'out') { pass = ''; gate(false, d.t); return; } if (d.a === 'no') return say(d.t);
    if (d.a === 'player') { const same = file?.who.id === d.who.id; if (same && file.marks.length + file.reports.filter(r => r.st).length !== d.marks.length + d.reports.filter(r => r.st).length) { say('Gespeichert und protokolliert'); load(); pick = { kind: '', why: null, span: 0 }; } else if (!same) { const r = d.reports.find(q => !q.st); pick = { kind: '', why: r ? r.why : null, span: 0 }; } else if (same) load(); file = d; sel = d.who.id; drawFile(); $('#work').classList.add('file'); drawList(); return; }
    if (d.a === 'found') { list = { ...list, list: d.list }; drawList(); return; } const mine = d.a === 'list' ? (d.done ? 'done' : 'list') : d.a; if (mine === 'list') open = d.total; if (mine === tab) { list = d; page = d.page; } drawList();
  },
});
const act = {
  tab: v => { tab = v; page = 0; list = null; drawList(); load(); $('#work').classList.remove('file'); }, page: v => { page = Math.max(0, page + +v); load(); }, player: id => { sel = id; send('player', { id }); }, back: () => $('#work').classList.remove('file'),
  kind: v => { pick.kind = v; pick.span = 0; drawFile(1); }, why: v => { pick.why = +v; drawFile(1); }, span: v => { pick.span = +v; drawFile(1); },
  act: (v, b) => { const note = $('#note').value.trim(); if (note.length < 5) { say('Bitte begründe die Entscheidung für das Protokoll'); $('#note').focus(); return; } twice(b, () => send('act', { id: file.who.id, ...pick, note, text: $('#text').value, severe: $('#severe')?.checked ? 1 : 0, refs: refs() })); },
  close: (v, b) => { const l = refs(); if (!l.length) return say('Wähle mindestens eine Meldung aus'); twice(b, () => send('close', { id: file.who.id, how: +v, note: $('#note').value, refs: l })); },
  lift: (v, b) => { const note = $('#note')?.value.trim() || ''; if (note.length < 5) { say('Bitte begründe das Aufheben unten für das Protokoll'); $('#note')?.focus(); return; } twice(b, () => send('lift', { mark: v, note })); }, out: () => send('out'),
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; const i = b.dataset.a.indexOf(':'), k = i < 0 ? b.dataset.a : b.dataset.a.slice(0, i); act[k]?.(i < 0 ? '' : b.dataset.a.slice(i + 1), b); });
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'form') { if (!net.online) return say('Keine Verbindung zum Server'); $('#bad').textContent = ''; send('in', { code: $('#code').value }); $('#code').value = ''; } else if (e.target.id === 'find') { const q = $('#q').value.trim(); list = { q }; if (q.length > 1) send('find', { q }); } });
setInterval(() => { if (pass && tab === 'list' && !document.hidden && Date.now() - idle < 6e5) load(); }, 30000); for (const e of ['pointerdown', 'keydown']) document.addEventListener(e, () => { idle = Date.now(); }, true);      // Liste auffrischen, solange jemand davor sitzt; danach läuft die Anmeldung ab
gate(false); $('#own').textContent = own() ? `: ${own()}` : ''; if (has()) net.connect(); else { $('#net').textContent = ''; gate(false, 'In diesem Browser gibt es noch kein Spielerprofil. Öffne zuerst das Spiel und gib dir einen Namen.'); }
