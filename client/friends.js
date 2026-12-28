// Ablauf der sozialen Funktionen im Browser: Freundesseite, Spielerkarte, Gruppe, Einladungen und Auswahl. HTML: social.js, Regeln und Wahrheit: server/social.js.
// Hier wird nichts entschieden: Jeder Knopf schickt einen Wunsch, gezeigt wird nur, was der Server zurückmeldet.
import { asksView, cardView, foundView, inviteView, metView, navNote, palsView, partyView, pickView, stripView } from './social.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
/** app: Zugriff auf main.js { net, say, sure, put, sound, phone, who, name, kept(): Browser merkt sich den Schlüssel, look(), screen(), show, cast, lobby(), seek(), solo(): übt gerade, busy(): Online-Match, unread(id): ungelesene Direktnachrichten, unreadGroup(), enter(): Lobby gewünscht, group(): Gruppe geändert } */
export function createFriends(app) {
  const { net, say, put } = app, tall = matchMedia('(orientation: portrait)'), wide = matchMedia('(min-width: 1181px)'), send = (a, d) => net.send('social', { a, ...d });
  let data = null, group = null, inv = { in: [], out: [] }, found = null, card = null, sel = '', tab = 0, pick = '', fresh = false, told = '', at = '', seen = new Set();
  const x = () => ({ sel, group, un: app.unread, out: inv.out, door: app.lobby()?.host === net.id ? app.lobby().door : null, code: app.lobby()?.code, here: app.lobby()?.players.map(p => p.tag) });
  /** Hochkant am Handy ist die Gruppe eine eigene Ansicht (4), sonst steht sie immer daneben. */
  const split = () => !(app.phone && tall.matches), view = () => (tab === 4 && split() ? 0 : tab);

  function draw() {
    const n = view(), e = $('#friends'), off = !net.online; e.dataset.tab = n; $$('#palTabs button').forEach((b, i) => b.classList.toggle('on', i === n)); const c = data?.in.length || 0, dot = $('#palTabs em'); dot.textContent = c || ''; $('#palNote').textContent = off ? 'Keine Verbindung zum Server. Die Liste ist nicht aktuell.' : !app.name() ? 'Gib dir im Profil einen Namen. Danach bekommst du deine Spieler-ID, und Freunde finden dich auch, wenn du offline bist.' : data && !data.reg ? 'Deine Spieler-ID wird eingerichtet …' : !app.kept() ? 'Dieser Browser speichert nichts (privater Modus?). Deine Spieler-ID gilt nur, bis du die Seite schließt.' : ''; e.classList.toggle('stale', off);
    $('#palId b').textContent = data?.reg ? data.id : '–'; $('#palId').disabled = !data;      // eine ID erscheint erst, wenn der Server sie gespeichert hat
    $('#palFind').style.display = n === 2 ? '' : 'none';
    if (n < 4) { const l = $('#palBody'), top = l.dataset.n === String(n) ? l.scrollTop : 0; l.dataset.n = n; put('#palBody', [() => palsView(data, x()), () => asksView(data, x()), () => foundView(data, found, x()), () => metView(data, x())][n]()); l.scrollTop = top; }
    put('#partyBox', partyView(group, !!app.seek(), app.unreadGroup())); put('#palStrip', stripView(group)); drawCard();
  }
  function drawCard() { const c = card?.id === sel && sel ? cardView(card, data, x()) : ''; put('#palCard > div', c); $('#palCard').classList.toggle('on', !!c); }
  /** Hauptmenü: Zahl der Anfragen und die Gruppe */
  function drawNav() { const n = navNote(data, group), e = $('#palNav'); e.querySelector('small').textContent = n.text; e.querySelector('em').textContent = n.n || ''; e.classList.toggle('hot', group?.m.length > 1); const s = $('#groupChip'), h = stripView(group, 0); put('#groupChip', h); s.classList.toggle('on', !!h); }
  function drawPick() { const on = pick === 'group' || (pick === 'lobby' && app.screen() === 'lobby' && !!app.lobby()); if (!on) pick = ''; $('#palPick').classList.toggle('on', on); put('#palPick > div', on ? pickView(data, pick, x()) : ''); }
  function drawInv() {
    const v = inv.in.at(-1), e = $('#inv'), on = !!v && !app.busy(); document.body.classList.toggle('inviting', on); e.classList.toggle('on', on); e.classList.toggle('mini', app.screen() === 'game'); put('#inv', on ? inviteView(v, inv.in.length - 1) : ''); if (on) tick();
  }
  function tick(now = performance.now()) { const v = inv.in.at(-1), u = v && $('#inv u'); if (u) u.style.width = Math.max(0, Math.min(100, (v.until - now) / v.total * 100)) + '%'; }
  function redraw() { if (app.screen() === 'friends') draw(); drawNav(); drawPick(); drawInv(); app.group(); }
  /** Was der Server nicht selbst sehen kann: Übung gegen Bots oder Seite im Hintergrund */
  function tellAt() { const v = document.hidden ? 'back' : app.solo() ? 'solo' : 'menu'; if (v !== at) { at = v; send('at', { v }); } }
  function hello() { fresh = true; at = ''; send('hello', { ...app.look(), name: app.name() }); tellAt(); }
  function select(id) { sel = sel === id ? '' : id; if (sel && card?.id !== sel) card = null; if (sel) send('card', { id: sel }); draw(); if (wide.matches && !app.phone) app.cast(); }
  const named = () => { if (app.name()) return true; say('Gib dir zuerst einen Namen'); app.show('profile'); $('#name').focus(); return false; };

  const on = {
    social(d) {
      const had = group?.m.length > 1; if (fresh) { fresh = false; group = null; inv = { in: [], out: [] }; setTimeout(() => { if (had && !group) say('Deine Gruppe gibt es nicht mehr'); redraw(); }, 80); } data = d; if (sel && card?.id === sel) send('card', { id: sel }); redraw();
    },
    pals(l) { if (!data) return; for (const p of l) { const f = data.friends.find(q => q.id === p.id); if (f) { for (const k of ['mode', 'kind', 'open', 'n', 'size', 't']) delete f[k]; Object.assign(f, p); } } redraw(); },
    invites(d) { const now = performance.now(); inv = { ...d, in: d.in.map(v => ({ ...v, until: now + v.left })) }; const neu = d.in.some(v => !seen.has(v.inv)); seen = new Set(d.in.map(v => v.inv)); if (neu && !app.busy()) { app.sound.found(); if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(120); if (document.hidden) document.title = 'Einladung!'; } redraw(); },
    group(d) { group = d; redraw(); },
    found(d) { found = d; if (app.screen() === 'friends' && view() === 2) { $('#palBody').scrollTop = 0; draw(); } },
    card(d) { if (d.id !== sel) return; card = d; draw(); if (wide.matches && !app.phone) app.cast(); },
  };
  const act = {
    palTab: v => { tab = +v; sel = ''; pick = ''; drawPick(); if (app.screen() !== 'friends') app.show('friends'); else { draw(); app.cast(); } if (tab === 2 && !app.phone) $('#palQ').focus(); }, pal: select, palFind: () => { const q = $('#palQ').value.trim(); if (q.length < 2) return say('Mindestens zwei Zeichen eingeben'); if (!net.online) return say('Server nicht erreichbar'); send('find', { q }); },
    palAsk: id => named() && send('ask', { id }), palYes: id => send('yes', { id }), palNo: id => send('no', { id }), palDrop: id => send('drop', { id }), palFree: id => send('free', { id }), palEnd: id => app.sure('#palEndBtn', () => { send('end', { id }); select(id); }, 'Wirklich beenden?'), palBlock: id => app.sure('#palBlockBtn', () => { send('block', { id }); select(id); }, 'Wirklich blockieren?'),
    palInv: v => { const [kind, id] = v.split('.'); if (named()) send('inv', { kind, id }); }, palUndo: id => send('undo', { inv: id }), palJoin: id => { app.enter(); send('join', { id, ...app.who() }); }, palCopy: id => copy(id), palMine: () => named() && data?.reg && copy(data.id), palPick: v => { pick = v; drawPick(); }, door: v => net.send('set', { door: +v }),
    invYes: id => { app.enter(); send('take', { inv: id, ...app.who() }); }, invNo: id => { inv.in = inv.in.filter(v => v.inv !== id); send('pass', { inv: id }); drawInv(); },
    grp: v => { const [a, id] = v.split('.'); if (a === 'leave') return send('group', { do: 'leave' }); if (a === 'rank') return send('group', { do: 'go', what: 'rank', mode: '2', ...app.who() }); if (a === 'lobby') return send('group', { do: 'go', what: 'lobby', mode: '1', ...app.who() }); send('group', { do: a, id }); },
  };
  async function copy(id) { try { await navigator.clipboard.writeText(id); say(`Spieler-ID ${id} kopiert`); } catch { say(id); } }
  $('#palQ').onkeydown = e => { if (e.key === 'Enter') act.palFind(); }; $('#palPick').onclick = e => { if (e.target === e.currentTarget) act.palPick(''); }; for (const m of [tall, wide]) m.addEventListener('change', () => { if (app.screen() === 'friends') { draw(); app.cast(); } }); document.addEventListener('visibilitychange', tellAt);
  return {
    on, act, draw, drawNav, drawInv, drawPick, hello, tellAt, tick, redraw,
    get group() { return group; }, get size() { return group?.m.length || 0; }, get leads() { return !group || group.lead === group.me; },
    /** Wen die Freundesseite zeigt: den gewählten Freund, sonst niemanden (dann steht dort die eigene Figur) */
    get face() { return wide.matches && !app.phone && sel && card?.id === sel && !card.me ? card : null; },
    /** Für den Chat (chat.js) */
    get data() { return data; }, inv: x, friend: id => data?.friends.find(p => p.id === id), block: id => send('block', { id }), anyone: id => [...data?.friends || [], ...group?.m || [], ...data?.in || [], ...data?.out || [], ...data?.met || [], ...found?.list || [], ...(card ? [card] : [])].find(p => p.id === id),
    /** Offline-Hinweise beim Verbindungsverlust */
    lost() { inv = { in: [], out: [] }; redraw(); },
    back() { if (pick) { act.palPick(''); return true; } if (app.screen() === 'friends' && sel) { select(sel); return true; } if (app.screen() === 'friends' && view() === 4) { act.palTab(0); return true; } return false; },
  };
}
