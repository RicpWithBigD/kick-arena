// Ablauf des Trainings im Browser: Übung wählen, spielen, Ergebnis prüfen lassen. HTML: training.js, Regeln: shared/training.js, Wahrheit: server/training.js.
// Gespielt wird ohne Verzögerung auf dem Gerät. Der Server vergibt vorher eine Startnummer, spielt danach die Aufzeichnung nach und bucht erst dann.
import { cardsView, dotsView, endView, FREE_TAB, freeView, hitText, infoView, optsView, pace, reach, sumView, tabsView, taskLine, timeFor, WHY, medal } from './training.js';
import { esc } from './views.js';
import { loadPractice } from './practice.js';
import { CATS, CHUNK, DRILLS, MEDALS, OPEN, applyRun, cleanOpen, medalOf, cleanTraining, drillOf, drillRoster } from '../shared/training.js';
import { HIT } from '../shared/drill.js';

const $ = s => document.querySelector(s), LIFE = 2.5 * 36e5, WAIT = 12000, num = n => Math.round(n).toLocaleString('de-DE');
/** app: Zugriff auf main.js { net, say, put, sound, store, input, touch, show, screen(), game(), begin(o), profile(), me(): eigener Spieler, dress(list): Aussehen der Übungsleiter, stop(): Spiel beenden, confetti(farben), kits(), pause(on), cast() } */
export function createDrills(app) {
  const { net, say, put, store, sound, input, touch } = app; let cat = 0, sel = DRILLS[0].id, open = {}, run = null, res = null, busy = 0, old = {}, pop = 0, timer = 0, best = {}; const tickets = new Map();
  const read = (k, f) => { try { return f(JSON.parse(store.get(k, '{}'))); } catch { return f({}); } }; best = read('drills', cleanTraining); open = read('drillOpen', cleanOpen);
  /** Was gilt: das Profil vom Server, ohne Verbindung der Stand auf diesem Gerät */
  const tr = () => app.profile()?.tr || best, def = () => app.game()?.drill, keys = () => ({ shoot: input.label('shoot'), pass: input.label('pass'), ask: input.label('ask'), up: input.padType ? 'Stick vor' : input.keyName(input.binds.keys.up.find(Boolean)), down: input.padType ? 'Stick zurück' : input.keyName(input.binds.keys.down.find(Boolean)) });

  /** Bedienung in Worten, passend zu Finger, Controller oder Tastatur */
  function how(d) {
    const pad = input.padType, k = keys(), move = touch.active || pad ? 'Stick' : ['up', 'left', 'down', 'right'].map(a => input.keyName(input.binds.keys[a].find(Boolean))).join(''), aim = touch.active || pad ? 'Stick' : 'Maus', shoot = touch.active ? 'Schuss' : k.shoot, curve = touch.active ? 'Effet' : input.label('curve');
    if (d.kind === 'save') return [[move, 'im Tor bewegen'], [touch.active ? 'Hechten' : k.shoot, 'springen, Richtung halten'], [touch.active || pad ? 'Stick vor / zurück' : `${k.up} / ${k.down}`, 'hoch oder flach hechten']];
    if (d.kind === 'free' || d.kind === 'pen' || (d === OPEN && open.spot)) return [[aim, 'Ziel im Tor wählen'], [shoot, 'halten für Kraft, loslassen zum Schuss'], [curve, 'Schuss mit Effet']];
    if (d.kind === 'gate' || d.kind === 'mate') return [[aim, 'Richtung wählen'], [touch.active ? 'Pass' : k.pass, 'halten für die Passstärke'], [touch.active ? 'Hoch' : input.label('high'), 'hoher Pass']];
    const l = [[move, 'laufen'], ...(d.kind === 'run' ? [[touch.active ? 'Sprint' : input.label('sprint'), 'sprinten']] : [])]; if (d.kind !== 'run' || d.shoot) l.push([shoot, 'halten für Kraft, loslassen zum Schuss']); if (d.kind === 'open') l.push([touch.active ? 'Pass' : k.pass, 'halten für die Passstärke'], [touch.active ? 'Hoch' : input.label('high'), 'hoher Pass'], [`${touch.active ? 'Trick' : input.label('trick')} + ${touch.active || pad ? 'Stick' : 'Richtung'}`, 'Technik'], [touch.active || pad ? 'Stick sanft' : input.label('close'), 'eng führen'], [touch.active ? 'Neuer Ball' : k.ask, 'neuer Ball']); return l;
  }
  function draw() {
    if (app.screen() !== 'train') return; const t = tr(), free = cat === FREE_TAB; put('#trainSum', sumView(t)); put('#trainTabs', tabsView(t, cat)); $('#train').classList.toggle('free', free); const on = $('#trainTabs .on'), bar = $('#trainTabs'); if (on && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = on.offsetLeft - bar.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
    if (free) { put('#trainCards', ''); put('#trainInfo', freeView(open, how(OPEN))); return; } const l = DRILLS.filter(d => d.cat === CATS[cat][0]); if (!l.some(d => d.id === sel)) sel = l[0].id;
    put('#trainCards', cardsView(t, cat, sel)); put('#trainInfo', infoView(t, sel, how(drillOf(sel)), app.profile()?.tr ? '' : net.online ? '' : 'Ohne Verbindung zum Server werden Bestwerte nur auf diesem Gerät gespeichert.')); fetch_(sel);
  }
  function enter() { draw(); loadPractice().catch(() => {}); }
  /** Startnummer im Voraus holen, damit „Übung starten“ sofort losgeht. */
  function fetch_(id) { const t = tickets.get(id); if (!net.online || id === OPEN.id || (t && performance.now() - t.at < LIFE)) return; if (t?.ask && performance.now() - t.ask < 3000) return; tickets.set(id, { ask: performance.now(), at: -1e12 }); net.send('train', { a: 'new', id }); }
  const ready = id => { const t = tickets.get(id); return t?.t && performance.now() - t.at < LIFE ? t : null; };

  async function go(id) {
    const d = drillOf(id); if (!d || busy) return; busy = 1;
    try {
      app.pause(false); const me = app.me(); try { await loadPractice(); } catch { return say('Der Trainingsplatz konnte nicht geladen werden. Bitte prüfe die Verbindung.'); }
      if (d.medals && net.online && !ready(id)) { fetch_(id); for (let i = 0; i < 20 && !ready(id); i++) await new Promise(r => setTimeout(r, 60)); }
      const t = d.medals ? ready(id) : null; tickets.delete(id); clearTimeout(timer); res = null; old = {}; const seed = t ? t.seed : Math.floor(Math.random() * 2 ** 32), list = app.dress(drillRoster(d, me, open)), own = list[0].team, kits = app.kits();
      run = { id, t: t?.t || '', sent: 0 }; app.begin({ roster: list, me: 0, mode: 'train', solo: true, drill: d, open, seed, venue: 'training', kits: own ? [kits[1], kits[0]] : kits });
      $('#drill').classList.add('on'); $('#drill').classList.toggle('free', d === OPEN); put('#drill .top', `<b>${d.name}</b>`); put('#pauseSet', d === OPEN ? optsView(open) : ''); hint(d); if (d === OPEN && touch.active && !open.spot) say('„Neuer Ball“ legt dir jederzeit einen Ball hin.');
      if (d.medals) fetch_(id);      // schon die nächste Nummer für „Noch einmal“
    } finally { busy = 0; }
  }
  function hint(d = def()) { $('#keys').innerHTML = (touch.active ? '' : [...how(d), [input.padType ? 'Menü' : 'Esc', 'Pause']].map(([k, v]) => `<span><b>${esc(k)}</b>${v}</span>`).join('')); }

  /** Anzeige während der Übung, bei jedem Bild. Teure Teile nur, wenn sich etwas geändert hat. */
  function hud(v) {
    const d = v.drill, q = def(); if (!d || !q) return ''; const w = (id, x) => { if (old[id] !== x) { old[id] = x; $(id).textContent = x; } };
    if (q.medals) {
      const live = q.kind === 'run' ? (d.over ? d.pts : pace(q, d)) : d.pts, [k, part, to] = reach(q, live), key = [d.res.length, d.n, d.over, d.st === 'end'].join();
      w('#drillPts', q.kind === 'run' && !d.over ? (Math.floor((d.clock + d.pen) * 10) / 10).toFixed(1).replace('.', ',') : num(live)); w('#drillUnit', q.kind === 'run' && !d.over ? 'Sekunden' : 'Punkte');
      if (old.k !== k) { old.k = k; put('#drillMedal', medal(k)); } $('#drill .gauge u').style.width = `${Math.round(part * 100)}%`; w('#drillNext', !to ? 'Gold' : q.kind !== 'run' ? `${MEDALS[k + 1]} ab ${num(to)}` : `${k ? MEDALS[k] + ' bis ' + timeFor(q, k).toFixed(1).replace('.', ',') + ' s' : 'Weiter!'}`);
      w('#drillClock', q.time ? String(Math.ceil(d.left)) : q.kind === 'run' ? `Tor ${Math.min(d.gate + 1, d.gates.length)}/${d.gates.length}` : `${Math.min(d.n + 1, d.of)}/${d.of}`); $('#drillClock').classList.toggle('hot', !!q.time && d.left < 10); if (d.of && old.key !== key) { old.key = key; put('#drillDots', dotsView(d)); } else if (!d.of && old.key !== '-') { old.key = '-'; put('#drillDots', ''); }
    }
    if (pop && performance.now() > pop) { pop = 0; $('#drillPop').classList.remove('on'); }
    return taskLine(d, q, keys(), touch.active);
  }
  /** Ergebnis eines Versuchs: Ton, kurzer Text */
  function event([, , kind, pts], v) {
    const q = def(), t = hitText(v.drill, q); if ([HIT.GATE, HIT.PASS, HIT.ZONE].includes(kind)) sound.mark(1); else if (pts > 0 || kind === HIT.GOAL) sound.mark(1); else sound.mark(0); if (!t) return;
    const e = $('#drillPop'); put('#drillPop', `<b>${t[0]}</b><span>${t[1]}</span><small>${t[2]}</small>`); e.className = ''; void e.offsetWidth; e.className = (q.time || q.fast ? 'on side ' : 'on ') + (pts > 0 || (q.kind === 'open' && kind === HIT.GOAL) ? 'good' : kind === HIT.REDO ? '' : 'bad'); pop = performance.now() + (q.time || q.fast ? 750 : 1250);
  }
  /** Übung ist zu Ende: Ergebnis zeigen, Aufzeichnung abschicken */
  function finish(d) {
    const g = app.game(), was = (tr()[run.id] || [0])[0], text = g.tape.text(); applyRun(best, run.id, d.pts, Date.now()); store.set('drills', JSON.stringify(best)); $('#drill').classList.remove('on'); $('#drillPop').className = '';
    res = { id: run.id, t: run.t, pts: d.pts, d, was, state: 'local', note: WHY.off };
    if (run.t && net.online) { res.state = 'wait'; for (let i = 0, n = 0; i < text.length; i += CHUNK) net.send('train', { a: 'end', t: run.t, n: n++, d: text.slice(i, i + CHUNK), z: i + CHUNK >= text.length ? 1 : 0 }); timer = setTimeout(() => { if (res?.state === 'wait') { res.state = 'local'; res.note = WHY.old; drawEnd(); } }, WAIT); }
    app.stop(); app.show('drillEnd'); if (medalOf(drillOf(run.id), d.pts) > medalOf(drillOf(run.id), was)) { sound.found(); app.confetti(['#ffd94d', '#c8ff3d', '#1f6bff']); }
  }
  function drawEnd() { if (res && app.screen() === 'drillEnd') put('#drillEndBody', endView(res)); }
  function leave() { $('#drill').classList.remove('on'); $('#drillPop').className = ''; put('#pauseSet', ''); run = null; }
  const act = {
    trainTab: v => { cat = +v; draw(); app.cast(); }, trainPick: id => { sel = id; draw(); if (innerWidth < 900) $('#trainInfo').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, trainGo: go, trainNext: id => { const d = drillOf(id); cat = CATS.findIndex(c => c[0] === d.cat); sel = id; app.show('train'); },
    trainSet: v => { const [k, i] = v.split('.'); open = cleanOpen({ ...open, [k]: +i }); store.set('drillOpen', JSON.stringify(open)); if (app.screen() === 'game') { put('#pauseSet', optsView(open)); old.changed = 1; } else draw(); }, trainAgain: () => { if (run) go(run.id); }, trainQuit: () => { old.changed = 0; app.pause(false); leave(); app.stop(); app.show('train'); },
  };
  return {
    act, enter, draw, hint, drawEnd, hud, event, finish, leave, get medal() { return res ? medalOf(drillOf(res.id), res.pts) : 0; },
    /** Pause vorbei: Im freien Training gelten geänderte Einstellungen sofort. */
    resumed() { if (old.changed && run?.id === OPEN.id) { old.changed = 0; go(OPEN.id); } },
    lost() { tickets.clear(); if (run) run.t = ''; if (res?.state === 'wait') { res.state = 'local'; res.note = WHY.old; drawEnd(); } },
    on(d) {
      if (d.a === 'go') { tickets.set(d.id, { t: d.t, seed: d.seed, at: performance.now() }); return; }
      if (d.a === 'no' && !d.t) { for (const [k, t] of tickets) if (!t.t) tickets.delete(k); return; } if (!res || d.t !== res.t) return; clearTimeout(timer);
      if (d.a === 'no') { res.state = 'local'; res.note = WHY[d.why] || WHY.other; } else { if (Number.isFinite(d.pts)) res.pts = d.pts; if (d.no) { res.state = 'local'; res.note = WHY[d.no] || WHY.other; } else { res.state = 'done'; res.run = d.run; res.note = 'Geprüft und in deinem Profil gespeichert'; } } drawEnd();
    },
  };
}
