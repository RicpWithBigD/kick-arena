// Ablauf des Chats im Browser: Fenster, Verlauf, Senden, Hinweise. HTML: talk.js, Regeln und Wahrheit: server/chat.js.
// Drei Formen: ganzes Fenster über den Menüs (offen), schmale Zeile im laufenden Match (mini), kurzer Hinweis auf neue Nachrichten (#chatPop).
import { emojiView, headView, infoView, listView, logView, miniView, popView, quickView } from './talk.js';
import { MAX_TEXT, QUICK, cleanText } from '../shared/chat.js';

const $ = s => document.querySelector(s);
/** app: Zugriff auf main.js { net, say, sure, put, sound, phone, show, screen(), online(): Online-Match läuft, paused(), lobby(), still(): Tasten loslassen, taken(code): Taste ist belegt, pals: friends.js } */
export function createChat(app) {
  const { net, say, put } = app, box = $('#chat'), text = $('#chatText'), log = $('#chatLog'), send = (a, d) => net.send('chat', { a, ...d }), split = matchMedia('(min-width: 820px)');
  let me = '', list = [], open = '', sel = '', info = false, ask = '', fresh = true, popT = 0, lastBeep = 0, lastFrom = '', live = '', marks = '';      // open: '' | 'full' | 'mini' · sel: gewählter Chat · lastFrom: letzter Direktchat, auf den man im Match antworten kann
  const threads = new Map(), drafts = new Map(), acked = new Map(), held = new Set(); let wait = [];      // wait: eigene Nachrichten ohne Bestätigung { chat, x, c, at, bad }

  const entry = id => list.find(e => e.chat === id), pal = id => app.pals.friend(id), blank = id => { const p = id.slice(2); return { chat: id, k: 'd', on: 1, un: 0, got: 0, n: 0, t: 0, last: null, who: pal(p) || app.pals.anyone(p) || { id: p, name: 'Spieler', rk: -1 } }; };
  const now = () => entry(sel) || (sel.startsWith('d:') ? blank(sel) : null), kind = k => list.filter(e => e.k === k && e.on).sort((a, b) => b.t - a.t)[0];
  /** Womit man im Match schreibt: private Lobby, sonst Gruppe, sonst Antwort auf die letzte Direktnachricht */
  const channel = () => (app.lobby() && kind('l')) || kind('g') || entry(lastFrom);
  const total = () => list.reduce((n, e) => n + e.un, 0), seen = id => open && sel === id && !document.hidden && !info;

  // ---------- Zeichnen ----------
  function draw() {
    const e = now(), full = open === 'full', x = { me, sel, pals: app.pals.data }; box.classList.toggle('on', !!open); box.classList.toggle('slim', open === 'mini'); box.classList.toggle('room', !!e); document.body.classList.toggle('chatting', full); badges(); if (!open) return;
    if (full) { const l = $('#chatList > div'), top = l.scrollTop; put('#chatList > div', net.online || list.length ? listView(list, x) : '<p class="quietline mid">Der Chat erscheint, sobald der Server erreichbar ist.</p>'); l.scrollTop = top; }
    $('#chatRoom').classList.toggle('empty', !e); if (!e) return;
    const t = threads.get(sel), p = e.k === 'd' ? pal(e.who.id) : null, why = e.k === 'd' ? (p ? '' : t?.why || (app.pals.data ? 'Schreiben könnt ihr euch nur als Freunde' : '')) : e.on ? '' : e.k === 'g' ? 'Du bist nicht mehr in dieser Gruppe' : 'Diese Lobby ist vorbei';
    put('#chatHead', open === 'mini' ? miniView(e, me) : headView(e, { me, pal: p, inv: app.pals.inv(), info })); $('#chatInfo').classList.toggle('on', full && info); if (full && info) put('#chatInfo', infoView(e, { me, pals: app.pals.data, ask }));
    const low = log.scrollHeight - log.scrollTop - log.clientHeight < 60, had = log.dataset.of === sel, first = !had || (!log.dataset.ready && !!t), h = logView(t, wait.filter(w => w.chat === sel), { me, k: e.k, got: e.got, why, online: net.online, look: id => (e.k === 'd' ? p || e.who : e.m.find(q => q.id === id)) || app.pals.anyone(id) || { id, rk: -1 } });
    if (put('#chatLog', h)) { if (low || first) log.scrollTop = log.scrollHeight; $('#chatDown').classList.toggle('on', !low && !first); } log.dataset.of = sel; log.dataset.ready = t ? 1 : '';
    $('#chatForm').classList.toggle('shut', !!why); $('#chatWhy').textContent = why; text.placeholder = open === 'mini' ? 'Nachricht' : e.k === 'd' ? `Nachricht an ${e.who.name}` : e.k === 'g' ? 'Nachricht an die Gruppe' : 'Nachricht an die Lobby'; left();
  }
  /** Zahlen an allen Knöpfen, die zum Chat führen */
  function badges() {
    const n = total(), c = channel(), l = kind('l'), set = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; }; for (const id of ['#chatNav em', '#palChat em', '#pauseChat em']) set(id, n ? (n > 99 ? '99+' : String(n)) : ''); set('#lobbyChat em', l?.un ? String(l.un) : ''); set('#chatTap em', c?.un ? String(c.un) : '');
    const k = list.map(e => e.un && e.chat + e.un).join(); if (k !== marks) { marks = k; app.pals.redraw(); }      // Zahlen in Freundesliste und Gruppe
    $('#resChat').style.display = list.some(e => e.on && e.k !== 'd') ? '' : 'none'; $('#chatTap').classList.toggle('on', app.screen() === 'game' && app.online() && !!c && !open); $('#pauseChat').style.display = app.online() ? '' : 'none';
  }
  /** Eingabefeld wächst mit dem Text; Restzeichen erscheinen erst, wenn es knapp wird. */
  function left() { const low = log.scrollHeight - log.scrollTop - log.clientHeight < 60, n = MAX_TEXT - [...text.value].length, e = $('#chatLeft'); e.textContent = n < 60 ? n : ''; e.classList.toggle('bad', n < 0); $('#chatSend').disabled = n < 0 || !text.value.trim(); text.style.height = 'auto'; text.style.height = Math.min(open === 'mini' ? 44 : 112, text.scrollHeight + 2) + 'px'; if (low) log.scrollTop = log.scrollHeight; }
  const redraw = () => { live = ''; draw(); };

  // ---------- Öffnen und schließen ----------
  function pick(id) {
    if (sel && text.value.trim()) drafts.set(sel, text.value); else drafts.delete(sel); if (sel !== id) { info = false; ask = ''; } sel = id; text.value = drafts.get(id) || ''; if (!id) return; const e = entry(id), t = threads.get(id); if (t) t.mark = e?.read ?? t.mark; else load(id); mark();
  }
  function load(id, before) { send('open', { chat: id, ...(before ? { before } : {}) }); }
  function show(id = sel) { hush(); open = 'full'; pick(id); draw(); fit(); if (sel && !app.phone) text.focus(); }
  function mini() { const c = channel(); if (!c) return; hush(); app.still(); open = 'mini'; pick(c.chat); draw(); fit(); log.scrollTop = log.scrollHeight; if (!app.phone) text.focus(); }
  function shut() { if (!open) return; if (sel) { if (text.value.trim()) drafts.set(sel, text.value); else drafts.delete(sel); } open = ''; info = false; ask = ''; text.blur(); $('#chatEmoji').classList.remove('on'); draw(); }
  /** Bis hierher gelesen beziehungsweise empfangen melden */
  function mark() { for (const e of list) { if (seen(e.chat) && threads.has(e.chat)) { if (e.un) { send('at', { chat: e.chat, read: e.n }); acked.set(e.chat, e.n); e.un = 0; e.read = e.n; } } else if (e.un && (acked.get(e.chat) || 0) < e.n) { send('at', { chat: e.chat, got: e.n }); acked.set(e.chat, e.n); } } }

  // ---------- Senden ----------
  const nonce = () => { const a = crypto.getRandomValues(new Uint8Array(12)); return [...a].map(v => (v % 36).toString(36)).join(''); };
  const push = w => { w.at = performance.now(); send('say', { chat: w.chat, x: w.x, c: w.c }); };
  function say1(raw) { const x = cleanText(raw); if (!x || !sel) return false; const w = { chat: sel, x, c: nonce(), bad: '' }; wait.push(w); push(w); log.scrollTop = log.scrollHeight; draw(); log.scrollTop = log.scrollHeight; return true; }
  function submit() { if ($('#chatForm').classList.contains('shut')) return; if (!text.value.trim()) { if (open === 'mini') shut(); return; } if (!say1(text.value)) return left(); text.value = ''; drafts.delete(sel); $('#chatEmoji').classList.remove('on'); left(); if (open === 'mini') shut(); }
  function add(id, m) { const t = threads.get(id); if (!t || t.l.some(q => q.n === m.n)) return; t.l.push(m); if (t.l.length > 1 && t.l.at(-2).n > m.n) t.l.sort((a, b) => a.n - b.n); }

  // ---------- Hinweise ----------
  function hush() { clearTimeout(popT); $('#chatPop').classList.remove('on'); }
  function pop(d) {
    const e = entry(d.chat), p = (e?.k === 'd' ? e.who : e?.m?.find(q => q.id === d.m.f)) || app.pals.anyone(d.m.f) || { id: d.m.f, name: d.name, rk: -1 }, b = $('#chatPop'), t = performance.now(); put('#chatPop', popView(d, p)); b.dataset.a = d.k === 'd' ? `talk:${d.m.f}` : `chat:${d.chat}`; b.classList.toggle('slim', app.screen() === 'game'); b.classList.add('on'); clearTimeout(popT); popT = setTimeout(() => b.classList.remove('on'), app.screen() === 'game' ? 4500 : 6000);
    if (t - lastBeep > 1500) { lastBeep = t; app.sound.msg(); } if (document.hidden) document.title = 'Neue Nachricht';
  }

  const on = {
    chats(d) {
      const old = me; if (old && old !== d.me) { threads.clear(); drafts.clear(); acked.clear(); wait = []; sel = ''; } me = d.me; list = d.list; if (sel && !sel.startsWith('d:') && !entry(sel)) sel = '';
      if (fresh) { fresh = false; acked.clear(); for (const id of [...threads.keys()]) if (id !== sel) threads.delete(id); if (sel) load(sel); for (const w of wait) if (!w.bad) push(w); }      // nach einem Abbruch: Verlauf neu holen, Unbestätigtes noch einmal schicken (dieselbe Kennung, also nie doppelt)
      for (const [id, t] of threads) { const e = entry(id); if (!e && id !== sel) threads.delete(id); else if (e && t.l.length && !t.l.some(m => m.n === e.n) && e.n) load(id); else if (!e && t.l.length) load(id); } if (open === 'mini' && !now()) shut(); mark(); redraw();
    },
    msg(d) {
      const own = d.m.f === me, e = entry(d.chat), t = threads.get(d.chat); if (own) wait = wait.filter(w => w.c !== d.m.c); add(d.chat, d.m); if (t) t.names[d.m.f] = d.name; if (e && d.m.n > e.n) Object.assign(e, { n: d.m.n, t: d.m.t, last: { ...d.m, x: d.m.x.slice(0, 90), name: d.name }, un: own ? e.un : e.un + 1 }); if (d.k === 'd' && !own) lastFrom = d.chat;
      const vis = seen(d.chat); if (t && !vis && e && e.un === 1) t.mark = d.m.n - 1; else if (t && vis) t.mark = d.m.n; mark(); if (!own && !vis) pop(d); redraw();
    },
    sent(d) { const w = wait.find(q => q.c === d.c); wait = wait.filter(q => q.c !== d.c); if (!w) return; const m = { n: d.n, t: d.t, f: me, x: w.x, c: d.c }, e = entry(d.chat); add(d.chat, m); if (e && d.n > e.n) Object.assign(e, { n: d.n, t: d.t, last: { ...m, x: m.x.slice(0, 90) } }); redraw(); },
    chatno(d) { const w = d.c && wait.find(q => q.c === d.c); if (w) { if (d.again) return; w.bad = d.t; if (open !== 'full') say(d.t); } else { if (d.chat === sel && !entry(sel)) sel = ''; if (open) say(d.t); } redraw(); },
    thread(d) {
      const t = threads.get(d.chat); if (d.before && t) { const h = log.scrollHeight, y = log.scrollTop, k = new Set(t.l.map(m => m.n)); t.l = [...d.l.filter(m => !k.has(m.n)), ...t.l]; t.more = d.more; Object.assign(t.names, d.names); t.busy = 0; redraw(); if (d.chat === sel) log.scrollTop = y + log.scrollHeight - h; return; }
      threads.set(d.chat, { l: d.l, more: d.more, why: d.why, names: d.names, mark: t?.mark ?? entry(d.chat)?.read ?? d.read }); mark(); redraw();
    },
    chatat(d) { const e = entry(d.chat); if (!e) return; if (d.got) e.got = Math.max(e.got, d.got); if (d.read) { e.read = Math.max(e.read, d.read); if (e.read >= e.n) e.un = 0; } redraw(); },
  };
  const act = {
    chat: v => { const e = v === 'now' ? channel() : v === 'g' || v === 'l' ? kind(v) : entry(v); if (!e && v) return show(''); show(e ? e.chat : app.screen() === 'lobby' && kind('l') ? kind('l').chat : split.matches ? sel : ''); }, talk: id => show('d:' + id), chatList: () => { pick(''); draw(); }, chatShut: shut, chatPlay: mini,
    chatInfo: () => { info = !info; ask = ''; draw(); mark(); }, chatAsk: id => { ask = id; draw(); }, chatReport: id => { show('d:' + id); info = true; ask = id; draw(); text.blur(); }, chatWhy: i => { send('report', { id: ask, why: +i, chat: sel }); info = false; ask = ''; draw(); },
    chatBlock: id => app.sure(`[id="chatBlock-${id}"]`, () => { app.pals.block(id); info = false; if (sel === 'd:' + id) pick(''); draw(); }, 'Wirklich?'), chatCut: () => app.sure('#chatCutBtn', () => { send('cut', { chat: sel }); threads.delete(sel); info = false; const id = sel; pick(''); if (entry(id)?.on && !id.startsWith('d:')) pick(id); draw(); }, 'Wirklich leeren?'),
    chatMore: () => { const t = threads.get(sel); if (t?.more && !t.busy && t.l.length) { t.busy = 1; load(sel, t.l[0].n); } }, chatDown: () => { log.scrollTop = log.scrollHeight; $('#chatDown').classList.remove('on'); }, chatSend: submit,
    chatAgain: c => { const w = wait.find(q => q.c === c); if (w) { w.bad = ''; push(w); draw(); } }, chatDrop: c => { wait = wait.filter(q => q.c !== c); draw(); }, chatQuick: i => { say1(QUICK[+i]); if (open === 'mini') shut(); },
    chatEmojis: () => { put('#chatEmoji', emojiView()); $('#chatEmoji').classList.toggle('on'); }, chatEmoji: e => { const a = text.selectionStart ?? text.value.length, b = text.selectionEnd ?? a; text.value = text.value.slice(0, a) + e + text.value.slice(b); text.focus(); text.setSelectionRange(a + e.length, a + e.length); left(); },
  };

  // ---------- Bildschirmtastatur ----------
  /** Das Fenster füllt immer genau den sichtbaren Teil des Bildschirms. Klappt die Tastatur auf, wird er kleiner, und die Eingabe bleibt direkt darüber. */
  const view = globalThis.visualViewport; function fit() { if (!open || !app.phone) return; const h = view?.height ?? innerHeight, y = view?.offsetTop ?? 0, low = log.scrollHeight - log.scrollTop - log.clientHeight < 60; box.style.setProperty('--vh', h + 'px'); box.style.setProperty('--vt', y + 'px'); box.classList.toggle('keys', document.activeElement === text && h < Math.max(innerHeight, screen.height * (innerWidth > innerHeight === screen.width > screen.height ? 1 : 0)) * 0.78); if (low) log.scrollTop = log.scrollHeight; }
  view?.addEventListener('resize', fit); view?.addEventListener('scroll', fit); addEventListener('resize', () => { if (open) { fit(); draw(); } }); text.addEventListener('focus', () => setTimeout(fit, 60)); text.addEventListener('blur', () => { setTimeout(fit, 60); if (app.phone) scrollTo(0, 0); });

  text.addEventListener('input', left); text.addEventListener('keyup', e => held.delete(e.code));
  text.addEventListener('keydown', e => {
    if (e.repeat && !held.has(e.code)) return e.preventDefault(); held.add(e.code);      // Lauftaste beim Öffnen noch gedrückt: schreibt nicht „wwww“
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if ($('#chatEmoji').classList.contains('on')) $('#chatEmoji').classList.remove('on'); else shut(); } else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!e.repeat) submit(); }
  });
  addEventListener('keydown', e => { if (e.key !== 'Enter' || e.repeat || open || app.screen() !== 'game' || !app.online() || app.paused() || app.taken('Enter') || /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.tagName)) return; if (channel()) { e.preventDefault(); mini(); } });
  for (const id of ['#chatSend', '#chatEmoji', '#chatEmojis']) $(id).addEventListener('mousedown', e => e.preventDefault());      // Eingabe behält den Fokus, sonst klappt am Handy bei jeder Nachricht die Tastatur zu
  log.addEventListener('scroll', () => { if (log.scrollHeight - log.scrollTop - log.clientHeight < 60) $('#chatDown').classList.remove('on'); if (log.scrollTop < 30 && log.scrollHeight > log.clientHeight + 60) act.chatMore(); }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { mark(); redraw(); } }); split.addEventListener('change', () => { if (open) { mark(); draw(); } }); $('#chatQuick').innerHTML = quickView();
  return {
    on, act, redraw, hello() { fresh = true; send('hello'); }, get open() { return open; }, unread: id => entry('d:' + id)?.un || 0, count: k => kind(k)?.un || 0, has: k => !!kind(k), get can() { return !!channel() && !app.taken('Enter'); },      // can: Enter öffnet im Match die Chatzeile
   
    /** Seitenwechsel: Im Match bleibt nichts Großes offen, nach dem Match keine schmale Zeile. */
    moved() { hush(); if (open === 'mini' ? app.screen() !== 'game' : open && (app.screen() === 'versus' || (app.screen() === 'game' && !app.paused()))) shut(); else badges(); },
    /** Mehrmals in der Sekunde: ausbleibende Bestätigungen noch einmal anfordern */
    tick(t) { for (const w of wait) if (!w.bad && net.online && t - w.at > 6000) push(w); const k = `${app.screen()}${app.online()}${channel()?.chat}`; if (k !== live) { live = k; badges(); } },
    back() { if (!open) return false; if (open === 'full' && info) { info = false; ask = ''; draw(); return true; } if (open === 'full' && sel && !split.matches) { act.chatList(); return true; } shut(); return true; },
  };
}
