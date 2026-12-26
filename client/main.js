// Einstieg: verbindet Menüs, Eingabe, Netzwerk, Match und Grafik.
import { World, TEAM_NAME } from './world.js';
import { loadFigures } from './figure.js';
import { Game } from './game.js';
import { Replay } from './replay.js';
import { Net } from './net.js';
import { Input, defaultBinds } from './input.js';
import { sound, unlock, setVolume, crowd } from './audio.js';
import { L } from '../shared/core.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const store = { get(k, d) { try { return localStorage.getItem('ka_' + k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('ka_' + k, v); } catch { /* egal */ } } };
const opt = { volume: +store.get('volume', 0.7), quality: store.get('quality', 'high'), camera: store.get('camera', 'chase'), level: +store.get('level', 1) };
if (!['low', 'mid', 'high'].includes(opt.quality)) opt.quality = 'high';

let world, game = null, demo = null, screen = 'main', lobby = null, lastSolo = null, paused = false, aim = null, resultAt = 0, hudOld = {}, playT = 0;
const savedKeys = () => { try { return JSON.parse(store.get('keys', 'null')); } catch { return null; } };
const input = new Input($('#c'), savedKeys()), replay = new Replay();

const say = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => e.classList.remove('on'), 3200); };
const text = (id, v) => { if (hudOld[id] !== v) { hudOld[id] = v; $(id).textContent = v; } };
const banner = (t, ms = 1500, small = '') => { const e = $('#banner'); e.textContent = t; if (small) { const s = document.createElement('small'); s.textContent = small; e.append(s); } e.classList.add('on'); clearTimeout(banner.t); banner.t = setTimeout(() => e.classList.remove('on'), ms); };
function show(name) { screen = name; for (const s of ['main', 'lobby', 'options', 'result']) $('#' + s).classList.toggle('on', s === name); $('#hud').classList.toggle('on', name === 'game'); input.playing = name === 'game'; if (name !== 'game') pause(false); }
function pause(on) { paused = on && screen === 'game'; $('#pause').classList.toggle('on', paused); $('#pauseText').textContent = game && !game.solo ? 'Online läuft das Match weiter.' : ''; if (paused) $('#pause button').focus(); }
const me = () => game && game.me >= 0 ? game.roster[game.me] : null;

// ---------- Match ----------
function begin(o) {
  replay.stop(); demo = null; game = new Game({ ...o, send: (k, d) => net.send(k, d) }); input.reset(); hudOld = {}; resultAt = 0; playT = 0;
  world.setup(o.roster, o.me, o.mode === 'duel'); show('game'); $('#duel').style.display = o.mode === 'duel' ? 'flex' : 'none'; $('#role').textContent = ''; $('#big').textContent = ''; $('#banner').classList.remove('on');
  const duo = o.roster.length === 2; $('#n0').textContent = duo ? o.roster.find(r => !r.team).name : 'BLAU'; $('#n1').textContent = duo ? o.roster.find(r => r.team).name : 'ROT';
  refreshKeys(); $('#keys').style.opacity = 1;
  if (o.mode === 'duel') $('#keys').textContent = '';
}
function solo(mode) {
  lastSolo = mode; if (lobby) { net.send('leave'); lobby = null; }
  const n = mode === '2' ? 2 : 1, roster = [{ peer: 'me', name: playerName(), team: 0 }];
  for (let i = 1; i < n * 2; i++) roster.push({ peer: 'b' + i, name: 'Bot ' + i, team: i < n ? 0 : 1, bot: 1 });
  begin({ roster, me: 0, mode: mode === 'duel' ? 'duel' : 'match', solo: true, level: opt.level });
}
function startDemo() {
  replay.stop();
  game = null; const roster = [0, 1, 2, 3].map(i => ({ peer: 'd' + i, name: '', team: i < 2 ? 0 : 1, bot: 1 }));
  demo = new Game({ roster, me: -1, mode: 'match', solo: true, level: 2, time: 600 }); world.setup(roster, -1, false); world.players.forEach(f => { f.tag.scale.setScalar(0); });
}
function toMenu() { net.send('leave'); lobby = null; show('main'); startDemo(); }
const playerName = () => { const n = $('#name').value.trim().slice(0, 12) || 'Spieler' + Math.floor(Math.random() * 90 + 10); $('#name').value = n; store.set('name', n); return n; };

function finish(s) {
  const w = s.sc[0] > s.sc[1] ? 0 : 1, m = me(), won = m && m.team === w;
  $('#resTeam').textContent = game.mode === 'duel' ? 'Freistoß-Duell' : s.ot ? 'Entschieden durch Golden Goal' : 'Endstand';
  $('#resTitle').textContent = !m ? `Team ${TEAM_NAME[w]} gewinnt` : won ? 'Sieg!' : 'Niederlage'; $('#resTitle').style.color = won ? 'var(--go)' : ''; $('#resScore').textContent = `${s.sc[0]} : ${s.sc[1]}`;
  const st = s.s, sum = st ? st.poss[0] + st.poss[1] || 1 : 1, rows = !st || game.mode === 'duel' ? [] : [[Math.round(st.poss[0] / sum * 100) + ' %', 'Ballbesitz', 100 - Math.round(st.poss[0] / sum * 100) + ' %'], [st.shots[0], 'Schüsse', st.shots[1]], [st.saves[0], 'Paraden', st.saves[1]], [st.fouls[0], 'Fouls', st.fouls[1]]];
  $('#stats').innerHTML = rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('');
  $('#toLobby').style.display = game.solo ? 'none' : ''; show('result');
}

function onEvent([type, who, a, b], v) {
  const p = game?.roster[who], loud = game && !paused;
  if (type === 'goal') {
    const team = game?.mode === 'duel' ? p.team : v.s.gl; world.celebrate(team, v.b);
    if (game && game.mode !== 'duel') { const own = p && p.team === team ? who : v.p.findIndex((q, j) => game.roster[j].team === team && !q.off); if (own >= 0) replay.goal(own, v.b.x > 0 ? 1 : -1); }
    if (loud) { sound.goal(); banner('TOR!', 2600, game.mode === 'duel' ? p.name : a ? `Eigentor von ${p.name}` : p ? p.name : `Team ${TEAM_NAME[team]}`); }
    return;
  }
  if (['shot', 'post', 'save'].includes(type)) world.stadium.joy(-1, { shot: 0.32, post: 0.65, save: 0.6 }[type]);
  if (!loud) return;
  if (type === 'miss') { sound.miss(); banner('KEIN TOR', 1700, p?.name || ''); } else if (type === 'golden') { sound.whistle(); banner('GOLDEN GOAL', 2200, 'Das nächste Tor entscheidet'); } else if (type === 'sudden') banner('SUDDEN DEATH', 2000);
  else if (type === 'foul') { sound.foul(); banner('FOUL', 1500, p?.name || ''); }
  else if (type === 'card') {
    sound.card(); const e = $('#cardBox'), c = ['', '#ffd400', '#e11d2e', '#ff9f43'][a]; e.querySelector('i').style.background = c; e.querySelector('b').textContent = ['', 'Gelbe Karte', b ? 'Gelb-Rote Karte' : 'Rote Karte', 'Verwarnung'][a]; e.querySelector('span').textContent = p.name + (a === 2 ? ' fehlt bis zum nächsten Tor' : ''); e.classList.add('on'); setTimeout(() => e.classList.remove('on'), 2800);
    if (a < 3) world.setCard(who, c);
  } else sound[type]?.(a);
}

function hud(v, dt) {
  const s = v.s, m = me(), sec = Math.max(0, Math.ceil(s.tl)), p = v.p[game.me]; playT += dt;
  text('#s0', s.sc[0]); text('#s1', s.sc[1]); text('#clock', s.d ? (s.d.n < 10 ? `Runde ${Math.floor(s.d.n / 2) + 1}/5` : 'Sudden Death') : s.ot ? 'Golden Goal' : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);
  const n = s.ph === 'cd' ? Math.ceil(s.ct) : 0; if (n && hudOld['#big'] !== String(n)) sound.count(); text('#big', n ? String(n) : '');
  let role = '';
  if (s.ph === 'fk') role = s.fk[0] === game.me ? (s.fk[1] ? 'Elfmeter: zielen und schießen' : 'Freistoß: zielen und schießen') : s.fk[1] ? 'Elfmeter' : 'Freistoß'; else if (p?.off) role = 'Platzverweis: zurück nach dem nächsten Tor';
  if (s.d) {
    const mine = s.d.sh === game.me, t = Math.ceil(s.d.t); role = s.d.st === 'prep' ? (mine ? 'Du schießt' : 'Du bist Torwart') : s.d.st === 'aim' ? (mine ? `Schieß! ${t} s` : `${input.keyName(input.binds.keys.left.find(Boolean))}/${input.keyName(input.binds.keys.right.find(Boolean))} bewegen, ${input.label('shoot')} hechtet (${input.keyName(input.binds.keys.up.find(Boolean))} hoch, ${input.keyName(input.binds.keys.down.find(Boolean))} flach)`) : '';
    const key = JSON.stringify(s.d.res) + s.d.sh; if (hudOld.duel !== key) { hudOld.duel = key; $('#duel').innerHTML = [0, 1].map(t => { const j = game.roster.findIndex(r => (r.team ? 1 : 0) === t), res = s.d.res[j], from = Math.max(0, res.length - (res.length >= 5 ? 4 : 5)); return '<div>' + Array.from({ length: 5 }, (_, i) => { const r = res[from + i]; return `<i class="${r === 1 ? 'g' : r === 0 ? 'x' : i + from === res.length && s.d.sh === j ? 'now' : ''}"></i>`; }).join('') + '</div>'; }).join(''); }
  }
  text('#role', role); $('#power').classList.toggle('on', input.charge > 0); $('#power i').style.width = input.charge * 100 + '%'; $('#stamina').style.visibility = p && !s.d ? 'visible' : 'hidden'; if (p) { $('#stamina i').style.width = p.st * 100 + '%'; $('#stamina').classList.toggle('low', p.st < 0.25); }
  if (playT > 14) $('#keys').style.opacity = 0; const slow = game.silence > 0.7; text('#ping', game.solo ? '' : slow ? 'Verbindung stockt …' : `${net.ping} ms`); $('#ping').classList.toggle('bad', slow || net.ping > 180);
  if (s.ph === 'end' && !resultAt) { resultAt = performance.now() + 2200; if (m) banner(m.team === (s.sc[0] > s.sc[1] ? 0 : 1) ? 'SIEG!' : 'ABPFIFF', 2000); }
  if (resultAt && performance.now() > resultAt && screen === 'game') finish(s);
}

function cameraFor(v) {
  const m = me(); if (!game || !m) return { mode: 'menu', dir: 1, fwd: [1, 0] };
  if (v?.duel) { const k = v.duel.sh !== game.me; return { mode: k ? 'keeper' : 'shooter', dir: 1, fwd: k ? [-1, 0] : [1, 0] }; }
  const dir = m.team ? -1 : 1; return { mode: opt.camera, dir, fwd: opt.camera === 'tv' ? [0, -1] : [dir, 0] };
}

// ---------- Hauptschleife ----------
let last = performance.now(), failed = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0.0005, (now - last) / 1000)); last = now;
  try {
    let tap = false; const run = game || demo, cam = cameraFor(game?.cur), stop = paused && game?.solo;
    if (game && screen === 'game' && !paused) {
      const ph = game.cur?.ph, r = input.read(dt, cam.fwd, ph === 'play' || ph === 'fk' || ph === 'duel', () => world.pick(input.mouse.x, input.mouse.y, game.cur?.duel ? L : cam.dir * L)); aim = r.target; tap = r.tap;
    } else input.menu($$('#pause.on button, .screen.on button:not(:disabled)').filter(b => b.offsetParent), () => { if (screen === 'options') closeOptions(); });
    const idle = { ...input.state, x: 0, z: 0, s: 0 }, v = stop ? game.cur : run?.update(dt, () => (screen === 'game' && !paused ? input.state : idle));
    if (v && !stop) for (const e of run.events) onEvent(e, v);
    if (demo && demo.cur?.ph === 'end') startDemo();
    let shot = null;
    if (game && v && !stop) {
      replay.record(v, dt); if (replay.on && v.ph !== 'goal') replay.stop();
      if (replay.on?.t > 0.5 && tap) replay.skip();
      shot = replay.view(v, dt);
    }
    $('#hud').classList.toggle('scene', !!shot); $('#replay').classList.toggle('on', !!shot?.slow);
    if (game && v && screen === 'game') hud(v, dt);
    const shooting = game && v && screen === 'game' && aim && (!v.duel || v.duel.sh === game.me); world.showAim(shooting && !paused && !shot ? aim : null);
    document.body.style.cursor = screen === 'game' && !paused && aim ? 'none' : '';
    world.render(shot?.dt ?? dt, shot?.v ?? v, shot?.cam ?? { ...cam, panX: input.pan.x, panY: input.pan.y }, dt); crowd(world.stadium.mood, !!game);
    if (game && !game.solo && !net.online && !game.dead && !game.lostAt) { game.lostAt = now; say('Verbindung unterbrochen. Verbinde neu …'); }
    if (game?.lostAt && now - game.lostAt > 40000) { say('Verbindung verloren.'); toMenu(); }
  } catch (e) { console.error(e); if (failed++ < 2) say('Fehler: ' + e.message); }
}

// ---------- Netzwerk ----------
const net = new Net({
  state(on, resumed) { $('#net').textContent = on ? 'Online' : 'Server nicht erreichbar, Solo geht immer'; if (on && !resumed && game && !game.solo) { say('Das Match ist nicht mehr verfügbar.'); toMenu(); } if (!on && screen === 'lobby') { say('Verbindung getrennt'); lobby = null; show('main'); } },
  lobby(d) { const first = !lobby; lobby = d; if (first && screen === 'main') show('lobby'); drawLobby(); },
  start(d) { begin({ roster: d.roster, me: d.me, mode: d.mode, solo: false }); },
  st(d, m) { if (game && !game.solo) game.receive(d, m); },
  err: say, note: say, abort(t) { say(t); if (game && !game.solo) { startDemo(); show(lobby ? 'lobby' : 'main'); } },
});
async function join(d) { if (!await net.ready()) { say('Server nicht erreichbar. Solo-Modus funktioniert trotzdem.'); return; } lobby = null; net.send('join', { ...d, name: playerName(), pad: input.pad() ? 1 : 0 }); }

function drawLobby() {
  const d = lobby; if (!d) return;
  const mine = d.players.find(p => p.id === net.id), host = d.host === net.id;
  $('#lobbyTitle').textContent = d.quick ? 'Gegner werden gesucht' : 'Private Lobby'; $('#lobbyCode').innerHTML = d.quick ? '' : `Code für Freunde: <b>${esc(d.code)}</b>`;
  $('#teams').innerHTML = [0, 1].map(t => `<div class="team ${t ? 'r' : ''}"><h2>Team ${t ? 'Rot' : 'Blau'}</h2>` + Array.from({ length: d.size / 2 }, (_, i) => { const p = d.players.filter(q => q.team === t)[i]; return p ? `<div class="slot"><span>${esc(p.name)}${p.id === net.id ? ' (du)' : ''}${p.id === d.host ? ' ♛' : ''}</span><em>${p.ready ? 'bereit' : ''}</em></div>` : `<div class="slot free">${d.bots ? 'Bot' : 'frei'}</div>`; }).join('') + '</div>').join('');
  $('#host').style.display = host ? '' : 'none'; $('#bots').checked = !!d.bots; $$('#lobbyMode button').forEach(b => { const m = b.dataset.a.slice(5); b.classList.toggle('on', m === d.mode); b.disabled = d.players.length > (m === '2' ? 4 : 2); });
  $('#readyBtn').textContent = mine?.ready ? 'Doch nicht bereit' : 'Bereit'; $('#startBtn').style.display = host ? '' : 'none'; $('#startBtn').disabled = !d.ok;
  $('#lobbyInfo').textContent = d.soon ? 'Alle da. Es geht gleich los!' : d.players.length < d.size && !d.bots ? `Warte auf Spieler (${d.players.length}/${d.size})` : !d.players.every(p => p.ready) ? 'Warte, bis alle bereit sind' : host ? 'Alles bereit' : 'Der Host startet das Match';
}

// ---------- Menüs ----------
let before = 'main';
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
function drawBinds() {
  const c = input.capture, cell = (a, slot, name) => { const on = c && c.action === a && String(c.slot) === String(slot); return `<button data-a="bind:${a}.${slot}" class="${on ? 'on' : ''}" aria-label="${esc(input.rows().find(r => r[0] === a)[1])} ändern">${on ? 'Taste drücken' : esc(name || '–')}</button>`; };
  $('#binds').innerHTML = `<b></b><b>Taste</b><b>Zweittaste</b><b>Controller</b>` + input.rows().map(([a, name, k0, k1, pad]) => `<span>${name}</span>${cell(a, 0, k0)}${cell(a, 1, k1)}${pad === null ? '<i>Stick</i>' : cell(a, 'pad', pad)}`).join('');
}
function bind(v) {
  const [a, s] = v.split('.'); if (s === 'pad' && !input.pad()) return say('Kein Controller verbunden. Einmal eine Taste am Controller drücken.');
  input.listen(a, s === 'pad' ? s : +s, (ok, note) => { if (ok) { store.set('keys', JSON.stringify(input.binds)); refreshKeys(); } if (note) say(note); drawBinds(); }); drawBinds();
}
const refreshKeys = () => { if (game && game.mode !== 'duel') $('#keys').innerHTML = input.help().map(([k, v]) => `<b>${esc(k)}</b>${v}`).join(''); };
function openOptions() { before = paused ? 'pause' : screen; drawBinds(); if (before === 'pause') { $('#options').classList.add('on'); $('#pause').classList.remove('on'); } else show('options'); }
function closeOptions() { if (input.capture) input.finish(false); if (before === 'pause') { $('#options').classList.remove('on'); $('#pause').classList.add('on'); } else show(before); }
const drawLevel = () => $$('#level button').forEach(b => b.classList.toggle('on', +b.dataset.a.slice(6) === opt.level));
const act = {
  quick: m => join({ kind: 'quick', mode: m }), create: () => join({ kind: 'create', mode: '1' }), code: () => { const c = $('#code').value.trim().toUpperCase(); if (c.length === 6) join({ kind: 'code', code: c }); else say('Der Code hat 6 Zeichen'); },
  solo, level: l => { opt.level = +l; store.set('level', l); drawLevel(); }, options: openOptions, closeOptions, bind, bindReset: () => { input.binds = defaultBinds(); store.set('keys', JSON.stringify(input.binds)); refreshKeys(); drawBinds(); say('Standardbelegung wiederhergestellt'); }, menu: toMenu, resume: () => pause(false),
  mode: m => net.send('set', { mode: m, bots: lobby?.bots }), team: () => { const p = lobby?.players.find(q => q.id === net.id); if (p) net.send('set', { team: 1 - p.team }); }, ready: () => { const p = lobby?.players.find(q => q.id === net.id); if (p) net.send('set', { ready: p.ready ? 0 : 1 }); }, start: () => net.send('start'),
  again: () => { if (game.solo) solo(lastSolo); else { net.send('back', { ready: 1 }); startDemo(); show('lobby'); drawLobby(); } }, toLobby: () => { net.send('back', { ready: 0 }); startDemo(); show('lobby'); drawLobby(); },
};
document.addEventListener('click', e => { unlock(); const b = e.target.closest('[data-a]'); if (!b) return; sound.click(); const [k, v] = b.dataset.a.split(':'); act[k]?.(v); b.blur(); });
$('#bots').onchange = e => net.send('set', { bots: e.target.checked ? 1 : 0 });
$('#code').onkeydown = e => { if (e.key === 'Enter') act.code(); };
$('#name').value = store.get('name', ''); $('#volume').value = opt.volume; $('#quality').value = opt.quality; $('#camera').value = opt.camera; drawLevel(); setVolume(opt.volume);
$('#volume').oninput = e => { opt.volume = +e.target.value; setVolume(opt.volume); store.set('volume', opt.volume); };
$('#camera').onchange = e => { opt.camera = e.target.value; store.set('camera', opt.camera); };
$('#quality').onchange = e => { store.set('quality', e.target.value); if (game) say('Grafik wird nach dem Match umgestellt'); else location.reload(); };
input.onMenu = () => { if ($('#options').classList.contains('on')) closeOptions(); else if (screen === 'game') pause(!paused); };
addEventListener('gamepadconnected', () => { say('Controller verbunden'); net.send('set', { pad: 1 }); }); addEventListener('gamepaddisconnected', () => say('Controller getrennt'));

setTimeout(async () => {
  try { await loadFigures(); world = new World($('#c'), opt.quality); startDemo(); show('main'); net.connect(); requestAnimationFrame(frame); $('#load').classList.add('off'); } catch (e) { console.error(e); $('#loadText').textContent = 'Die 3D-Grafik konnte nicht gestartet werden: ' + e.message; }
}, 30);
if (new URLSearchParams(location.search).has('debug')) window.KA = { get world() { return world; }, get game() { return game || demo; }, net, input, solo, opt };
