// Ablauf von Shop und Inventar im Browser: auswählen, anprobieren, kaufen, an- und ablegen. HTML: wares.js, Regeln: shared/shop.js, Wahrheit: server/shop.js und server/profiles.js.
import { CATS, bare, coins, filterView, infoView, hoard, itemOf, purseView, shelfView, shopLine, stockView } from './wares.js';
import { nameOf, wearing, worn } from './season.js';
import { PART } from '../shared/roster.js';
import { WARE } from '../shared/shop.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], FLAT = ['ava', 'frame', 'emblem', 'title'];
const VIEW = { boots: 'shopFeet', hair: 'shopHead', tint: 'shopHead', face: 'shopHead', neck: 'shopHead' };
/** app: Zugriff auf main.js { net, say, sure, put, sound, screen(), show, cast(), profile(), level(), own(), wear(item), reveal(items), now(), spin(v) } */
export function createShop(app) {
  const { net, say, put } = app, set = [{ cat: 0, sort: 'pick', hide: 0 }, { cat: 0, sort: 'new', from: 0, view: 0 }]; let tab = 0, sel = '', trial = {}, wait = 0, home = 'main';
  const p = () => app.profile(), extra = () => Object.entries(trial).filter(([kind, i]) => !worn([kind, i], app.own())).length;
  /** Was die Figur gerade zeigt: eigene Ausrüstung plus Anprobe */
  const dressed = () => { const own = app.own(); let look = own.look; for (const kind in trial) if (PART[kind]) look = wearing(look, [kind, trial[kind]]); return { look, kit: trial.kit ?? own.kit }; };
  function draw() {
    const q = p(), own = app.own(), e = $('#shop'); e.dataset.tab = tab; $('#shop h1').textContent = ['Shop', 'Inventar', 'Münzen'][tab]; $$('#shopTabs button').forEach((b, i) => b.classList.toggle('on', i === tab)); $('#purse').innerHTML = q ? coins(q.coins.b) : ''; if (tab === 2) { put('#shopBody', purseView(q, app.now())); return; }
    const s = set[tab]; put('#shopFilter', filterView(tab, s, q)); put('#shopBody', tab ? stockView(q, own, s, sel) : shelfView(q, own, s, sel, app.now())); info();
  }
  function info() { put('#shopInfo', infoView(p(), app.own(), sel, extra(), app.level())); }
  /** Auswahl nur umfärben: Neu gebaute Karten würden beim Blättern springen. */
  function mark() { $$('#shopBody .ware').forEach(b => { const on = b.dataset.a === 'shopPick:' + sel.replace(':', '.'); b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); }); info(); }
  function nav() { const q = p(), e = $('#shopNav'); e.querySelector('small').textContent = shopLine(q); e.querySelector('.count').innerHTML = q ? coins(q.coins.b) : ''; }
  const top = () => { $('#shopBody').scrollTop = 0; }, again = () => { draw(); app.cast(); };
  const act = {
    shopTab: v => { tab = +v; sel = ''; trial = {}; top(); again(); }, shopCat: v => { set[tab].cat = +v; top(); draw(); }, shopView: v => { set[1].view = +v; top(); draw(); },
    shopPick: v => { const k = v.replace('.', ':'), [kind, i] = itemOf(k); if (sel === k && trial[kind] !== undefined) { delete trial[kind]; sel = ''; } else { sel = k; if (!FLAT.includes(kind)) trial[kind] = i; } app.spin(kind === 'hair' && trial.hair === i ? 0.85 : 0); mark(); app.cast(); },      // Frisuren von schräg vorn: Seiten und Hinterkopf gehören dazu
    shopReset: () => { trial = {}; sel = ''; mark(); app.cast(); },
    shopFind: kind => { const cat = CATS.findIndex((c, i) => i && c[1].includes(kind)), mine = hoard(p(), { cat, sort: 'new', from: 0 }).some(e => e.it[0] === kind && !worn(e.it, app.own())); tab = mine ? 1 : 0; Object.assign(set[tab], { cat, ...(mine ? { view: 1, from: 0 } : { hide: 0 }) }); sel = ''; trial = {}; top(); again(); },      // erst was man schon hat, sonst in den Shop
    shopWear: v => { const it = itemOf(v); app.wear(it); delete trial[it[0]]; again(); say(`${nameOf(it)} angelegt`); },
    shopOff: kind => { const own = app.own(), was = [kind, kind === 'kit' ? own.kit : kind === 'title' ? own.title : own.look[PART[kind]]]; app.wear([kind, bare(kind, own.look)]); delete trial[kind]; if (tab && !set[1].view) sel = ''; again(); say(`${nameOf(was)} abgelegt`); },
    shopBuy: v => { const id = v.replace('.', ':'), w = WARE.get(id); if (!net.online) return say('Server nicht erreichbar'); app.sure('#shopBuy', () => { if (performance.now() < wait) return; wait = performance.now() + 4000; net.send('shop', { a: 'buy', id, cost: w.cost }); }, `Für ${w.cost} Münzen kaufen?`); },
  };
  document.addEventListener('change', e => { const k = e.target.dataset?.shop; if (!k) return; const s = set[tab]; s[k] = k === 'hide' ? +e.target.checked : k === 'from' ? +e.target.value : e.target.value; e.target.blur(); top(); draw(); });
  { const s = $('#shop .hole'); let x = null; s.onpointerdown = e => { x = e.clientX; s.setPointerCapture(e.pointerId); }; s.onpointermove = e => { if (x === null) return; app.spin((e.clientX - x) * 0.012, 1); x = e.clientX; }; s.onpointerup = s.onpointercancel = () => { x = null; }; }      // Figur mit Maus oder Finger drehen
  return {
    act, draw, nav, open() { app.spin(0); draw(); }, home: () => home,
    /** Von woanders hierher. t: 0 Shop, 1 Inventar · from: dorthin geht es zurück */
    enter(t, from = 'main') { tab = t; if (t) set[1].view = from === 'main' ? 0 : 1; sel = ''; trial = {}; home = from; app.show('shop'); }, leave() { trial = {}; sel = ''; home = 'main'; },
    model() { const d = dressed(), kind = sel.split(':')[0]; return { shot: VIEW[kind] || 'shop', ...d, cheer: kind === 'cheer' ? 1 : 0 }; },
    on(d) {
      wait = 0; if (d.a === 'no') { say(d.text); if (app.screen() === 'shop') draw(); return; } if (d.a !== 'got') return; const it = itemOf(d.id); if (app.screen() !== 'shop') return say(`${nameOf(it)} gekauft`); draw(); app.reveal([it]);
    },
  };
}
