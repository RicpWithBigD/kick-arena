// Einstieg: verbindet Menüs, Eingabe, Netzwerk, Match und Grafik.
import { World, css } from './world.js';
import { VENUES, cleanVenue, pickVenue } from '../shared/venues.js';
import { LOOKS, PRACTICE, STREETS } from './venues.js';
import { loadStreet, streetReady } from './street.js';
import { STREET, TARGET, STREET_TIME, ROOM_MODES, sizeOf, kindOf } from '../shared/street.js';
import { KITS, OPEN, getKit, pickKits, cleanKit, cleanNumber } from '../shared/kits.js';
import { PLAYERS, HAIR, TINT, BOOTS, GEAR, FACE, NECK, LIMB, BUILD, cleanLook, defaultLook, CHEERS, AVATARS, FRAMES, EMBLEMS, BADGE, PART, dressRoster } from '../shared/roster.js';
import { WARE } from '../shared/shop.js';
import { PRIZE, allowed, fitKit, fitLook, passOf } from '../shared/season.js';
import { createPass } from './pass.js';
import { createShop } from './shop.js';
import { createDrills } from './drills.js';
import { named } from '../shared/career.js';
import { createLeague } from './league.js';
import { wearing } from './season.js';
import { avatar, emblem, shirt } from './crests.js';
import { loadFigures, loadRest } from './figure.js';
import { loadTextures } from './stadium.js';
import { Game } from './game.js';
import { Director, FINAL } from './director.js';
import { SET_RANGE } from './camera.js';
import { GOALS } from '../shared/party.js';
import { Net } from './net.js';
import { Input, defaultBinds } from './input.js';
import { Touch, phone, staged, targetFrom } from './touch.js';
import { shotSpread, findReceiver, powerFor, landing } from '../shared/kick.js';
import { REASONS, SECOND } from '../shared/referee.js';
import { sound, unlock, setVolume, crowd, bake, listen, setVenue, background, testSound, debugAudio, health } from './audio.js';
import { L, W, FULL, useField, clamp, wrap } from '../shared/core.js';
import { SHOTS, POSE } from './stage.js';
import { logo, icon, badge } from './icons.js';
import { crest, esc, howto, portrait, seats, slots, lobbyLine, levelBar, statsView, rivals, rematchLine } from './views.js';
import { dossier, tabsOf, tabBar, bodyView, formView } from './result.js';
import { createTheatre } from './theatre.js';
import { clock, seekTitle, seekLine, offText, foundLine, pips, versusTeam, stakeLine, rankedTag } from './search.js';
import { MODES, GROUPS, addResult, cleanStats, emptyStats, levelOf, readTally } from '../shared/stats.js';
import { cleanReport, makeReport, verdict } from '../shared/report.js';
import { RANKED, emptyProgress, placed, rankCode } from '../shared/progress.js';
import { cupsView, cupMeta, cupState, entrants, joinBar, treeView, honours, roundsView, roundTabs, roundNow, gamesView, matchView, callLine, cupStake, cupAfter, prizeView, inCup, myMatch } from './cup.js';
import { champion, roundName } from '../shared/cup.js';
import { createFriends } from './friends.js';
import { createChat } from './chat.js';
import { createFair } from './fair.js';
import { boardView, tiersView, rankCard, achieveView, overview, titleOptions, nextReward, gainView } from './ladder.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const store = { get(k, d) { try { return localStorage.getItem('ka_' + k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('ka_' + k, v); } catch { /* egal */ } } };
const opt = { volume: +store.get('volume', 0.7), fx: +store.get('fx', 1), crowd: +store.get('crowd', 0.8), quality: store.get(phone ? 'quality_m' : 'quality', phone ? 'auto' : 'high'), perf: phone && store.get('perf', '0') === '1', camera: store.get('camera', 'chase'), level: +store.get('level', 1), kit: cleanKit(+store.get('kit', 0)), nr: cleanNumber(+store.get('nr', 10)) || 10, eq: +store.get('eq', 0) || 0, tag: store.get('tag', ''), venue: cleanVenue(+store.get('venue', 0)), rival: +store.get('rival', -1), bots: +store.get('vs', 0) ? 1 : 0, lobbyMode: store.get('lobbyMode', '1') };
if (!(opt.rival < OPEN) || !KITS[opt.rival]) opt.rival = -1;
const any = n => Math.floor(Math.random() * n), saved = k => { try { return JSON.parse(store.get(k, 'null')); } catch { return null; } };
opt.look = cleanLook(saved('look')); if (!opt.look) { opt.look = defaultLook(any(PLAYERS.length)); store.set('look', JSON.stringify(opt.look)); }      // wer noch nichts gewählt hat, bekommt einen Spieler zugelost
let myLv = levelOf(+store.get('xp', 0)).lv, myOwn = saved('own') || {}; opt.look = fitLook(opt.look, myLv, myOwn); opt.kit = fitKit(opt.kit, myOwn);      // myOwn: Sammlung vom letzten Besuch, damit die Figur sofort richtig aussieht. Online zählt nur, was der Server weiß
if (!['low', 'mid', 'high', ...(phone ? ['auto'] : [])].includes(opt.quality)) opt.quality = phone ? 'auto' : 'high';
$$('.brand').forEach(e => { e.innerHTML = logo(); }); $$('[data-i]').forEach(e => { e.innerHTML = icon(e.dataset.i); });
document.body.classList.toggle('phone', phone); if (!phone) $('#quality option[value=auto]').remove();

let world, game = null, screen = 'main', lobby = null, res = null, profile = null, gained = null, soloStats = cleanStats(saved('solo'), cleanReport), lastSolo = null, paused = false, aim = null, resultAt = 0, hudOld = {}, playT = 0, seek = null, versusAt = 0, enterT = 0, soloAt = 0;      // seek: laufende Gegnersuche, versusAt: Anpfiff, enterT: bis dahin wird eine Lobby erwartet, soloAt: Beginn der Übung
const input = new Input($('#c'), saved('keys')), director = new Director((kind, j) => world.at(kind, j)), touch = input.touch = new Touch($('#touch'));

const say = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => e.classList.remove('on'), 3200); };
const text = (id, v, fx) => { if (hudOld[id] !== v) { if (fx && hudOld[id] !== undefined && v !== '') pop($(id), fx); hudOld[id] = v; $(id).textContent = v; } };
const calm = matchMedia('(prefers-reduced-motion: reduce)'), pop = (e, from) => { if (!calm.matches) e.animate([{ transform: `scale(${from})`, opacity: from > 1.5 ? 0 : 1 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,.9,.3,1)' }); };
const banner = (t, ms = 1500, small = '') => { const e = $('#banner'); e.textContent = t; if (small) { const s = document.createElement('small'); s.textContent = small; e.append(s); } e.classList.add('on'); clearTimeout(banner.t); banner.t = setTimeout(() => e.classList.remove('on'), ms); };
/** Bauchbinde wie im Fernsehen: Hauptzeile, Zusatz, Teamfarbe. */
const caption = (main, sub = '', color = '#c8ff3d', ms = 2600) => { const e = $('#caption'); e.children[0].textContent = main; e.children[1].textContent = sub; e.style.setProperty('--c', color); e.classList.add('on'); clearTimeout(caption.t); caption.t = setTimeout(() => e.classList.remove('on'), ms); };
const wipe = () => { if (calm.matches) return; const e = $('#wipe'); e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); };
/** Bildschirm wechseln. Alle Menüs außer der Umkleide zeigen einen Auftritt (stage.js) in der freien Fläche ".hole". */
const PLACE = { kit: 'kit', game: 'game', lobby: 'line', versus: 'versus', result: 'end', film: 'film', cup: 'cup', drillEnd: 'end' }, place = n => PLACE[n] || 'home';
function show(name) {
  const old = screen; if (old === 'kit' && name !== 'kit') world?.showcase(null); if (place(old) !== place(name)) veil(); screen = name; if (world?.venue === 'training' && !['train', 'drillEnd', 'game'].includes(name)) idle();      // der Trainingsplatz bleibt nur zwischen den Übungen stehen
  if (old === 'film' && name !== 'film') { theatre.free(); if (name !== 'game') idle(); }
  if (old === 'cup' && name !== 'cup') { cupSend('away'); pickCup(''); } for (const s of ['main', 'play', 'career', 'train', 'drillEnd', 'season', 'shop', 'friends', 'cups', 'cupnew', 'cup', 'lobby', 'versus', 'rank', 'profile', 'options', 'result', 'film', 'kit']) $('#' + s).classList.toggle('on', s === name); $('#hud').classList.toggle('on', name === 'game'); input.playing = name === 'game'; if (name !== 'game') pause(false); draw(name); drawSeek(); drawCall(); pals.tellAt(); pals.drawInv(); pals.drawPick(); chat.moved(); fair.moved(); cast();
}
let veilT = 0; const veil = () => { if (calm.matches) return; const e = $('#veil'); e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); clearTimeout(veilT); veilT = setTimeout(() => e.classList.remove('on'), 900); };
const draw = name => { ({ main: drawMain, season: pass.open, shop: shop.open, play: drawPlay, career: league.enter, train: drills.enter, drillEnd: drills.drawEnd, friends: drawFriends, cups: openCups, cupnew: drawCupNew, cup: drawCup, lobby: drawLobby, versus: drawVersus, rank: openRank, profile: drawProfile, result: drawResult })[name]?.(); };
/** Trikots in der Lobby. Hat ein Team noch keinen Menschen, steht seine Farbe erst beim Anpfiff fest (null). */
const lobbyKits = () => { const w = [0, 1].map(t => lobby.players.find(p => p.team === t)?.kit ?? null); return w.includes(null) ? w.map(k => (k === null ? null : k * 2)) : pickKits(...w); };
/** Wer im Menü zu sehen ist. */
function cast() {
  if (!world || !SHOTS[screen]) return; const own = { kit: opt.kit * 2, nr: opt.nr, name: $('#name').value.trim() || PLAYERS[opt.look[0]].name, look: opt.look };
  if (screen === 'lobby') {
    if (!lobby) return; const kits = lobbyKits();
    world.stage.show('lobby', seats(lobby).map(({ t, p, bot }, i) => (p ? { kit: kits[t], nr: p.nr || PLAYERS[p.look?.[0] ?? 0].nr, name: p.name, look: p.look || defaultLook(0), act: p.ready || p.id === lobby.host ? POSE.hands : 0, fade: !p.on } : { dummy: 1, look: defaultLook((i * 3 + 2) % PLAYERS.length), none: !bot })));
  } else if (screen === 'versus') { if (!lobby) return; const kits = lobbyKits(); world.stage.show('versus', seats(lobby).filter(s => s.p).map(({ t, p }) => ({ kit: kits[t], nr: p.nr || PLAYERS[p.look?.[0] ?? 0].nr, name: p.name, look: p.look || defaultLook(0), act: POSE.hands, turn: t ? -0.32 : 0.32 }))); }
  else if (screen === 'cup') { const c = cup?.st === 'end' && cupView() === 3 ? champion(cup.rounds) : -1; world.stage.show(c >= 0 ? 'cup' : 'trophy', c < 0 ? [] : cup.teams[c].m.map(p => { const look = cleanLook(p.look) || defaultLook(0); return { kit: cleanKit(cup.teams[c].m[0].kit) * 2, nr: p.nr || PLAYERS[look[0]].nr, name: p.name, look, act: POSE.win }; })); }
  else if (screen === 'result') { if (res) world.stage.show('result', lineup(res)); }
  else if (screen === 'drillEnd') world.stage.show('drillEnd', [{ ...own, act: drills.medal ? POSE.win : POSE.hands, turn: Math.PI - 0.25 }]);
  else if (screen === 'season') { const m = pass.model(); world.stage.show(m.shot, [{ ...own, kit: m.kit * 2, look: m.look, act: m.cheer ? POSE.win : POSE.hands, turn: Math.PI - 0.3 }]); }
  else if (screen === 'shop') { const m = shop.model(); world.stage.show(m.shot, [{ ...own, kit: m.kit * 2, look: m.look, act: m.cheer ? POSE.win : POSE.hands, turn: Math.PI - 0.3 }]); }
  else if (screen === 'friends' && pals.face) { const f = pals.face, look = cleanLook(f.look) || defaultLook(0); world.stage.show('friends', [{ kit: own.kit, nr: PLAYERS[look[0]].nr, name: f.name, look, act: POSE.hands, turn: Math.PI - 0.2 }]); }
  else world.stage.show(screen, [screen === 'profile' ? { ...own, act: POSE.hands, turn: Math.PI - 0.35 } : { ...own, ball: 1, band: 1 }]);
}
/** Kulisse der Menüs: gewähltes Stadion, Fans in den eigenen Farben, leerer Platz. */
function idle() { game = null; director.reset(null); world.stadium.board(null); ground(opt.venue < 0 ? home : opt.venue); world.colors(pickKits(opt.kit, opt.rival < 0 ? null : opt.rival)); }
function pause(on) { const was = paused, drill = !!game?.drill; $('#pause').classList.toggle('drill', drill); $('#pauseTitle').textContent = drill ? game.drill.name : 'Pause'; paused = on && screen === 'game'; $('#pause').classList.toggle('on', paused); $('#pauseText').textContent = game && !game.solo ? 'Online läuft das Match weiter.' + (lobby?.cup ? ' Verlassen bedeutet Aufgeben: Dein Gegner kommt weiter.' : '') : ''; if (paused) $('#pause .primary').focus(); else chat.moved(); if (was && !paused) input.was = { shoot: 1, pass: 1, high: 1, tackle: 1, trick: 1 };      // die Taste, die „Weiterspielen“ gewählt hat, löst nicht noch einen Pass aus
  if (was && !paused && drill) drills.resumed(); }
const teamName = t => (game.car ? (t ? league.foe(game.car) : league.own()) : 0) || getKit(game.kits[t]).name + (t && game.kits[0] >> 1 === game.kits[1] >> 1 ? ' 2' : '');
/** Teamfarbe für Flächen auf dunklem Grund: Sehr dunkle Trikots zeigen ihre Zweitfarbe. */
const tint = k => { const lum = c => ((c >> 16) * 0.3 + (c >> 8 & 255) * 0.59 + (c & 255) * 0.11), q = getKit(k); return css([q.jersey, q.second, q.trim, 0x8fb6ff].find(c => lum(c) > 48)); };
const me = () => game && game.me >= 0 ? game.roster[game.me] : null;

// ---------- Match ----------
let home = 0;      // zuletzt gezeigtes Stadion
function ground(i) {
  useField(i === 'street' ? STREET : FULL);      // Kamera, Zielhilfe und Vorausberechnung rechnen ab hier mit diesem Platz
  if (i === 'street') { world.setVenue(i); setVenue(STREETS.sound); if (!streetReady()) loadStreet().then(() => { if (game?.mode === 'street') world.setVenue(i, true); }).catch(() => say('Der Straßenplatz konnte nicht ganz geladen werden.')); return; }
  if (i === 'training') { world.setVenue(i); setVenue(PRACTICE.sound); return; } home = i = LOOKS[i] ? i : 0; world.setVenue(i); setVenue(LOOKS[i].sound);
}
function begin(o) {
  gained = null; res = null; touch.hide(false); if (!o.solo) endSeek();
  game = new Game({ ...o, send: (k, d) => net.send(k, d) }); director.reset(game); clearTimeout(tor.t); for (const e of ['#caption', '#wipe']) $(e).classList.remove('on'); game.kits = o.kits || [0, 2]; game.car = o.car || null; input.reset(); hudOld = {}; resultAt = 0; playT = 0;
  ground(o.mode === 'street' ? 'street' : o.venue); world.setup(o.roster, o.me, o.mode === 'duel', game.kits); show('game'); $('#duel').style.display = o.mode === 'duel' ? 'flex' : 'none'; $('#role').textContent = ''; $('#big').textContent = ''; $('#banner').classList.remove('on'); $('#cardBox').className = '';
  const duo = o.roster.length === 2 && !o.drill && !o.car; for (const t of [0, 1]) { const e = $('#n' + t), c = getKit(game.kits[t]).jersey; e.textContent = duo ? o.roster.find(r => r.team === t).name : teamName(t); e.style.setProperty('--c', css(c)); }
  $('#hud').classList.toggle('drills', !!o.drill); if (o.drill) { $('#keys').style.opacity = 1; return; } drills.leave();
  refreshKeys(); $('#keys').style.opacity = 1; const tips = +store.get('tips', 0); if (touch.active && o.mode !== 'duel' && tips < 4) { store.set('tips', tips + 1); say(['Zielen: „Schuss“ halten, in die gewünschte Richtung ziehen, loslassen.', 'Passen: kurz tippen für einen kurzen Pass, halten für einen festen.', '„Hoch“ hebt den Ball über den Gegner. Halten bestimmt die Weite.', 'Trick: Der Stick entscheidet, welcher. Sanft geführt bleibt der Ball eng am Fuß.'][tips]); } else if (touch.active && innerHeight > innerWidth) say('Quer gehalten siehst du mehr vom Platz.');
  if (o.mode === 'duel') $('#keys').textContent = ''; else caption(duo ? `${$('#n0').textContent} – ${$('#n1').textContent}` : `${teamName(0)} – ${teamName(1)}`, (o.mode === 'street' ? `Wer zuerst ${TARGET} Tore hat, gewinnt · Tore zählen ab der gegnerischen Hälfte` : VENUES[world.venue]) + (o.car ? ` · ${league.title(o.car)}` : o.rated ? ' · Ranglistenspiel' : !o.solo && lobby?.cup ? ` · ${roundName(lobby.cup.r, lobby.cup.of)}` : ''), css(getKit(game.kits[0]).jersey), 2300);
}
async function solo(mode) {
  if (kindOf(mode) === 'street' && !streetReady()) try { await loadStreet(); } catch { return say('Der Straßenplatz konnte nicht geladen werden. Bitte prüfe die Verbindung.'); }
  lastSolo = mode; soloAt = performance.now(); if (lobby) { net.send('leave'); lobby = null; }
  const n = sizeOf(mode) / 2, roster = [{ peer: 'me', name: playerName(), team: 0, nr: opt.nr, look: opt.look }];
  for (let i = 1; i < n * 2; i++) roster.push({ peer: 'b' + i, name: 'Bot ' + i, team: i < n ? 0 : 1, bot: 1 });
  begin({ roster: dressRoster(roster, any(PLAYERS.length)), me: 0, mode: mode === 'duel' || kindOf(mode) === 'street' ? kindOf(mode) : 'match', ...(kindOf(mode) === 'street' && { time: STREET_TIME }), solo: true, level: opt.level, venue: pickVenue(opt.venue), kits: pickKits(opt.kit, opt.rival < 0 ? null : opt.rival) });
}
function toMenu() { res = null; if (!seek || lobby) net.send('leave'); lobby = null; idle(); show('main'); }
const playerName = () => { if (!$('#name').value.trim()) setTimeout(() => pals.hello(), 400); const n = $('#name').value.trim().slice(0, 12) || 'Spieler' + Math.floor(Math.random() * 90 + 10); $('#name').value = n; store.set('name', n); return n; };

/** Abpfiff: Spielbericht aus dem Endstand bauen. Online steht er schon im Profil auf dem Server, Solo wird hier auf dem Gerät gezählt. */
function finish(s) {
  const { roster, kits, solo: alone, me: own, clips } = game, mode = game.mode === 'duel' || game.mode === 'street' ? game.mode : roster.length > 2 ? '2' : '1';
  const rep = makeReport({ id: alone ? 's' + Date.now().toString(36) : '', t: Date.now(), mode, kind: alone ? 'solo' : lobby?.ranked ? 'rank' : lobby?.cup ? 'cup' : game.car ? 'car' : 'quick', roster, kits, sc: s.sc, ot: s.ot, end: s.s, res: s.d?.res, me: own, club: game.car?.foe }), r = dossier(rep, { tint });
  const folk = alone ? [] : roster.flatMap((q, j) => (j === own || q.bot ? [] : [{ peer: q.peer, name: q.name, look: q.look, rk: q.rk ?? -1, same: q.team === roster[own]?.team ? 1 : 0 }]));      // wen man nach dem Match melden kann
  res = { ...r, at: performance.now(), tab: 'sum', pick: own, folk, solo: alone, mode, ranked: !alone && !!lobby?.ranked, cup: (!alone && lobby?.cup) || null, car: game.car || null, clips: [...clips], roster, kits, ground: game.mode === 'street' ? 'street' : world.venue };
  if (alone) { const team = roster[own].team, [rt, mvp] = verdict(rep, own); addResult(soloStats, { t: rep.t, mode, bots: 0, sc: [s.sc[team], s.sc[1 - team]], w: r.won ? 1 : 0, left: 0, st: readTally(s.s.pl[own]), vs: roster.filter(q => q.team !== team).map(q => q.name), rep, rt, mvp }); soloStats.hist[0].xp = 0; store.set('solo', JSON.stringify(soloStats)); }
  if (!alone) setTimeout(() => { if (screen === 'result') drawResult(); }, 8000);      // kommt keine Buchung (zum Beispiel nicht mitgespielt), soll die Seite nicht ewig warten
  if (!alone && gained) confirm(profile);      // meist war der Server schneller als die Schlussszene
  idle(); show('result'); if (res.rep.w >= 0) world.stage.confetti([res.teams[res.rep.w].color]);
}
/** Der Server hat gebucht. Gab der Gegner auf, ist es ein Sieg, egal wie es steht: Dann gilt sein Urteil, nicht der Spielstand. */
function confirm(d) {
  const h = d.last && d.hist?.[0]; if (!h?.id || !res || res.past || res.solo || res.rep.id || h.mode !== res.rep.mode) return; res.rep.id = h.id;
  if (res.mine && !!h.w !== !!res.won) Object.assign(res, dossier({ ...res.rep, w: h.w ? res.mine.team : 1 - res.mine.team, ff: 1 }, { names: res.teams.map(t => t.name), tint })); drawResult.key = '';
}
/** Gespeicherten Bericht aus dem Profil öffnen. */
function openReport(rep) { if (!rep) return say('Zu diesem Spiel gibt es keinen Bericht mehr.'); res = { ...dossier(rep, { tint }), tab: 'sum', pick: rep.me, past: 1, folk: [], clips: [] }; show('result'); }
/** Wer neben dem Bericht steht: die Sieger, beim MVP nur er, sonst der gewählte Spieler. */
function lineup(r) {
  const fig = (j, act) => { const p = r.rep.pl[j], look = cleanLook(p.l) || defaultLook(0); return { kit: r.rep.kits[p.t], nr: p.nr || PLAYERS[look[0]].nr, name: p.n, look, act }; }, all = r.rep.pl.map((_, j) => j);
  if (r.tab === 'mvp' && r.a.mvp) return [fig(r.a.mvp.j, POSE.win)]; if (r.tab === 'who') return [fig(Math.max(0, r.pick), POSE.hands)]; return all.filter(j => (r.rep.w < 0 ? j === Math.max(0, r.rep.me) : r.rep.pl[j].t === r.rep.w)).map(j => fig(j, r.rep.w < 0 ? POSE.hands : POSE.win));
}

const tor = (...a) => { tor.t = setTimeout(() => caption(...a), 700); };
function onEvent([type, who, a, b, c], v) {
  if (type === 'drill') { if (game && !paused) drills.event([type, who, a, b], v); return; } if (v.drill) { if (type === 'goal') { if (game) sound.goal(0, v.b); world.stadium.joy(0, 0); return; } } else director.event([type, who, a, b], v);
  const p = game?.roster[who], loud = game && !paused, spot = ['tackle', 'trick'].includes(type) && v.p[who] ? v.p[who] : v.b;
  if (type === 'goal') {
    const team = game?.mode === 'duel' ? p.team : v.s.gl; world.celebrate(team, v.b);
    if (loud) {
      sound.goal(!me() || me().team === team ? 1 : 0, v.b); banner('TOR!', game.mode === 'duel' ? 1500 : 900, game.mode === 'duel' ? p.name : '');
      if (game.mode !== 'duel') { const kind = GOALS[b % 10], far = Math.floor(b / 10), min = Math.floor(((game.car ? 180 : game.mode === 'street' ? STREET_TIME : 300) - v.s.tl) / 60) + 1; tor(a ? `Eigentor: ${p.name}` : p ? p.name : teamName(team), [v.s.ot ? 'Verlängerung' : `${min}. Minute`, kind, far > 8 && b % 10 !== 3 ? `${far} m` : '', game.roster[c] ? `Vorlage ${game.roster[c].name}` : ''].filter(Boolean).join(' · '), css(getKit(game.kits[team]).jersey)); }
    }
    return;
  }
  if (['shot', 'post', 'save'].includes(type)) world.stadium.joy(-1, { shot: 0.32, post: 0.65, save: 0.6 }[type]);
  if (!loud) return;
  if (type === 'miss') { sound.miss(); banner('KEIN TOR', 1700, p?.name || ''); } else if (type === 'golden') { sound.whistle(); banner('GOLDEN GOAL', 2200, 'Das nächste Tor entscheidet'); } else if (type === 'sudden') banner('SUDDEN DEATH', 2000);
  else if (type === 'far') { sound.miss(); banner.quiet = performance.now() + 1500; banner('ZÄHLT NICHT', 1500, 'Tore gelten erst ab der gegnerischen Hälfte'); }
  else if (type === 'foul') { sound.foul(); banner('FOUL', 1500, p?.name || ''); }
  else if (type === 'back') { if (v.s.ph !== 'end') banner(who === game.me ? 'DU BIST ZURÜCK' : 'WIEDER DABEI', 1700, who === game.me ? 'Platzverweis abgelaufen' : p?.name || ''); }
  else if (type === 'card' && p) {
    sound.card(); $('#banner').classList.remove('on'); $('#caption').classList.remove('on'); const e = $('#cardBox'), second = b >= SECOND, why = REASONS[b % SECOND] || '';
    e.className = ''; void e.offsetWidth; e.className = 'on ' + ['', 'yellow', second ? 'red second' : 'red', 'warn'][a]; e.querySelector('b').textContent = ['', 'Gelbe Karte', second ? 'Gelb-Rote Karte' : 'Rote Karte', 'Verwarnung'][a];
    const n = e.querySelector('span'); n.textContent = who === game.me ? `${p.name} (du)` : p.name; n.style.borderColor = css(getKit(game.kits[p.team]).jersey); e.querySelector('em').textContent = why + (a === 2 ? (why ? ' · ' : '') + 'gesperrt bis zum nächsten Tor' : '');
    clearTimeout(onEvent.t); onEvent.t = setTimeout(() => e.classList.remove('on'), a === 2 ? 3600 : 2800);
  } else if (type === 'trap') sound.touch(0, spot); else if (type === 'slip') { sound.touch(0, spot); if (who === game.me) banner('VERSTOLPERT', 700); } else sound[type]?.(a, spot);
}

function hud(v, dt) {
  const s = v.s, m = me(), sec = Math.max(0, Math.ceil(s.tl)), p = v.p[game.me]; playT += dt;
  text('#s0', s.sc[0], 1.5); text('#s1', s.sc[1], 1.5); $('#clock').classList.toggle('hot', !s.d && s.ph === 'play' && (s.ot || s.tl < 30)); text('#clock', s.d ? (s.ph === 'end' ? 'Endstand' : s.d.n < 10 ? (innerWidth < innerHeight ? '' : 'Runde ') + `${Math.floor(s.d.n / 2) + 1}/5` : 'Sudden Death') : s.ot ? 'Golden Goal' : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);
  if (v.drill) return drillHud(v, dt);
  world.stadium.board(s.ph === 'goal' && !s.d ? { n: teamName(s.gl), c: css(getKit(game.kits[s.gl]).jersey) } : null);
  const n = s.ph === 'cd' && s.ct <= 3 && !(performance.now() < banner.quiet) ? Math.ceil(s.ct) : 0; if (n && hudOld['#big'] !== String(n)) sound.count(); text('#big', n ? String(n) : '', 1.7);
  let role = ''; touch.hide(staged(v, game.me)); touch.show(s.d ? (s.d.sh === game.me ? 'shooter' : 'keeper') : game.roster.length > 2 ? 'duo' : 'solo');
  if (s.ph === 'fk') role = s.fk[0] === game.me ? (s.fk[1] ? 'Elfmeter: zielen und schießen' : 'Freistoß: zielen und schießen') : s.fk[1] ? 'Elfmeter' : 'Freistoß'; else if (p?.off) role = 'Platzverweis: Du bist nach dem nächsten Tor zurück'; else if (s.ph !== 'foul' && s.ph !== 'end' && !s.d) { const out = v.p.flatMap((q, j) => (q.off ? [game.roster[j].name] : [])); if (out.length) role = `${out.join(' und ')} ${out.length > 1 ? 'fehlen' : 'fehlt'} bis zum nächsten Tor`; }
  if (s.ph === 'goal' && !game.solo && director.scene?.skip) role = 'Weiter, sobald alle übersprungen haben';
  $('#role').classList.toggle('out', s.ph !== 'fk' && !s.d && !!role);
  if (s.d) {
    const mine = s.d.sh === game.me, t = Math.ceil(s.d.t); role = s.d.st === 'prep' ? (mine ? 'Du schießt' : 'Du bist Torwart') : s.d.st === 'aim' ? (mine ? `Schieß! ${t} s` : touch.active ? 'Stick bewegt, „Hechten“ springt (Stick hoch: hoch, runter: flach)' : `${input.keyName(input.binds.keys.left.find(Boolean))}/${input.keyName(input.binds.keys.right.find(Boolean))} bewegen, ${input.label('shoot')} hechtet (${input.keyName(input.binds.keys.up.find(Boolean))} hoch, ${input.keyName(input.binds.keys.down.find(Boolean))} flach)`) : '';
    const key = JSON.stringify(s.d.res) + s.d.sh + (s.ph === 'end'); if (hudOld.duel !== key) { hudOld.duel = key; $('#duel').innerHTML = [0, 1].map(t => { const j = game.roster.findIndex(r => (r.team ? 1 : 0) === t), res = s.d.res[j], from = Math.max(0, res.length - (res.length >= 5 ? 4 : 5)); return '<div>' + Array.from({ length: 5 }, (_, i) => { const r = res[from + i]; return `<i class="${r === 1 ? 'g' : r === 0 ? 'x' : i + from === res.length && s.d.sh === j && s.ph !== 'end' ? 'now' : ''}"></i>`; }).join('') + '</div>'; }).join(''); }
  }
  text('#role', role); charge(v, p); pointer(v);
  if (playT > 14) $('#keys').style.opacity = 0; const slow = game.silence > 0.7 && s.ph !== 'end';   // nach dem Abpfiff schickt der Server nichts mehr
  text('#ping', game.solo ? '' : slow ? 'Verbindung stockt …' : `${net.ping} ms`); $('#ping').classList.toggle('bad', slow || net.ping > 180);
  if (s.ph === 'end' && !resultAt) { const w = s.sc[0] > s.sc[1] ? 0 : 1, duo = game.roster.length === 2 && !game.car; resultAt = performance.now() + FINAL * 1000; world.celebrate(w, { x: 0, y: 0, z: 0 }); banner(m && m.team === w ? 'SIEG!' : 'ABPFIFF', 1300); tor(`${duo ? game.roster.find(r => r.team === w).name : teamName(w)} gewinnt`, s.ot ? 'Golden Goal' : 'Endstand', css(getKit(game.kits[w]).jersey), 3600); }
  if (resultAt && performance.now() > resultAt && screen === 'game') finish(s);
}

/** Anzeige im Training: Punkte und Hinweise kommen aus drills.js, Kraftbalken und Ballpfeil sind dieselben wie im Match. */
function drillHud(v) {
  if (v.ph === 'cd') world.snapCam = true;      // zu Beginn steht die Kamera sofort richtig
  const s = v.s, d = game.drill, set = v.set, n = s.ph === 'cd' && s.ct <= 3 && (d.time || d.kind === 'run') ? Math.ceil(s.ct) : 0; if (n && hudOld['#big'] !== String(n)) sound.count(); text('#big', n ? String(n) : '', 1.7);
  touch.hide(staged(v, game.me)); touch.show(set ? (set.sh === game.me ? 'shooter' : 'keeper') : d.kind === 'open' ? 'fresh' : 'solo'); $('#role').classList.remove('out'); text('#role', drills.hud(v)); charge(v, v.p[game.me]); if (!set) pointer(v); else $('#ballDir').classList.remove('on');
  if (playT > (d.kind === 'open' ? 14 : 9)) $('#keys').style.opacity = 0; text('#ping', ''); if (s.ph === 'end' && !resultAt) resultAt = performance.now() + 1300; if (resultAt && performance.now() > resultAt && screen === 'game') drills.finish(v.drill);
}

/** Schusskraft direkt unter der eigenen Figur, dort wo man ohnehin hinschaut. */
function charge(v, p) {
  const e = $('#power'), load = input.load, pw = load ? input.power : input.charge, on = !!load || input.charge > 0; if (touch.load !== (load ? load.k : '') || load) touch.loaded(load?.k, pw); e.classList.toggle('on', on); if (!on) { free = null; return; }
  const kind = load ? load.k : 'shoot'; if (e.dataset.k !== kind) e.dataset.k = kind; $('#power i').style.width = pw * 100 + '%'; aimMark(v, p, load); const q = p && p.off !== 2 && world.screen(p.x, 0, p.z), w = 60, x = q && q.z < 1 ? clamp(q.x, w + 12, innerWidth - w - (touch.active && innerWidth < innerHeight ? 110 : 12)) : innerWidth / 2, y = q && q.z < 1 ? clamp(q.y + 22, 80, innerHeight - 40) : innerHeight * 0.7;
  const [bx, by] = clearOf(x, y, w); e.style.transform = `translate(${(bx - w).toFixed(1)}px, ${by.toFixed(1)}px)`;
}
/** Strich im Balken: Diese Stärke passt zu dem Mitspieler, zu dem der Pass gerade ginge. */
function aimMark(v, p, load) {
  const s = $('#power').style; if (!load || !p) return s.setProperty('--mark', load ? '-9px' : '82%');
  const list = v.p.map((q, j) => ({ ...q, team: game.roster[j].team })), me = list[game.me], i = input.state, a = i.m ? Math.atan2(i.tx - p.x, i.tz - p.z) : Math.hypot(i.x, i.z) > 0.3 ? Math.atan2(i.x, i.z) : p.ry, q = findReceiver({ p: list }, me, a);
  s.setProperty('--mark', q ? `${(clamp(powerFor(Math.hypot(q.x - v.b.x, q.z - v.b.z), load.k === 'high') * 100, 2, 97)).toFixed(0)}%` : '-9px');
}
/** Der Balken weicht den Knöpfen am Handy aus: quer nach links, hochkant nach oben. */
let free = null;
/** Kommt ein hoher Ball im Feld herunter? Schüsse aufs Tor und flache Bälle zeigen keinen Ring. */
function high(b) { const l = landing({ ...b, wx: 0, wy: 0, wz: 0 }); return l && l.top > 1.3 && l.t > 0.12 && Math.abs(l.x) < L - 0.5 && Math.abs(l.z) < W - 0.3 && Math.hypot(b.vx, b.vz) < 19 ? l : null; }
function clearOf(x, y, w) {
  if (!touch.active) return [x, y]; free ||= touch.area(); const r = free; if (!r || x + w + 8 < r.left || y + 20 < r.top) return [x, y];
  return innerWidth > innerHeight && r.left - w - 8 > w ? [r.left - w - 8, y] : [x, r.top - 24];
}
/** Pfeil am Bildrand, solange der Ball nicht zu sehen ist. Weicht am Handy Stick und Knöpfen aus. */
function pointer(v) {
  const a = $('#hud').classList.contains('scene') ? null : world.lostBall(v), e = $('#ballDir'); e.classList.toggle('on', a !== null); if (a === null) return;
  const tall = innerHeight > innerWidth * 1.25, W1 = innerWidth, H1 = innerHeight, finger = touch.active, l = 40, r = W1 - 40, t = 104, b = tall && finger ? H1 * 0.62 : H1 - (finger ? 40 : 84), cx = (l + r) / 2, cy = (t + b) / 2, c = Math.cos(a), s = Math.sin(a), k = Math.min((r - cx) / Math.max(1e-3, Math.abs(c)), (b - cy) / Math.max(1e-3, Math.abs(s)));
  let x = cx + c * k, y = cy + s * k; if (finger && !tall && y > H1 * 0.42 && (x < 175 || x > W1 - 235)) y = H1 * 0.42;
  e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; e.firstElementChild.style.transform = `rotate(${a.toFixed(3)}rad)`;
}

/** Zielpunkt beim Ziehen vom Schussknopf. Ausgangspunkt ist der Ball, solange er in Reichweite liegt. */
function along(pull, pw) {
  const v = game?.cur, p = v?.p[game.me]; if (!p) return null;
  const near = Math.hypot(v.b.x - p.x, v.b.z - p.z) < 2.6, o = near ? v.b : p, t = targetFrom(o, ...world.ground(pull.x, pull.y), me().team ? -L : L, pw), run = Math.hypot(p.vx, p.vz);
  const press = v.p.some((q, j) => !q.off && game.roster[j].team !== me().team && Math.hypot(q.x - p.x, q.z - p.z) < 1.4) ? 1 : 0;
  return { ...t, from: { x: o.x, z: o.z }, pw, spread: shotSpread(pw, run, Math.abs(wrap(Math.atan2(t.dx, t.dz) - p.ry)), press, near && v.b.y > 1.35) };
}

function cameraFor(v) {
  const m = me(); if (SHOTS[screen]) return { mode: 'show', rect: $(`#${screen} .hole`).getBoundingClientRect(), mouse: phone ? null : input.mouse }; if (!game || !m) return { mode: screen === 'kit' ? 'kit' : 'menu', stage: screen === 'kit' && phone ? $('#stage').getBoundingClientRect() : null, focus, dir: 1, fwd: [1, 0] };
  if (v?.set) { const k = v.set.sh !== game.me; return { mode: k ? 'keeper' : 'shooter', dir: 1, fwd: k ? [-1, 0] : [1, 0] }; }
  const dir = m.team ? -1 : 1; if (v?.ph === 'fk' && v.s.fk[0] === game.me && Math.hypot(dir * L - v.b.x, v.b.z) < SET_RANGE) return { mode: 'kick', dir, fwd: [dir, 0] };
  return { mode: opt.camera, dir, fwd: opt.camera === 'tv' ? [0, -1] : [dir, 0] };
}

// ---------- Hauptschleife ----------
let last = performance.now(), failed = 0;
function frame(now) {
  requestAnimationFrame(frame); if (phone && now - last < 10) return;          // 120-Hz-Handys: gleichmäßige 60 Bilder statt schwankender 120, spart Wärme und Akku
  const t0 = performance.now(), dt = Math.min(0.1, Math.max(0.0005, (now - last) / 1000)); last = now;
  try {
    let tap = false; const held = !!seek && seek.st === 'found', run = screen === 'game' ? game : null, cam = cameraFor(game?.cur), stop = (paused || held) && game?.solo;
    if (game && screen === 'game' && !paused && !(held && game.solo)) {
      const ph = game.cur?.ph, r = input.read(dt, cam.fwd, ph === 'play' || ph === 'fk' || ph === 'duel', () => world.pick(input.mouse.x, input.mouse.y, game.cur?.set ? L : cam.dir * L), along); aim = r.target; tap = r.tap;
    } else input.menu($$(held ? '#found.on button' : fair.open ? '#fair.on button:not(:disabled)' : chat.open === 'full' ? '#chat.on button:not(:disabled)' : $('#cupPick').classList.contains('on') ? '#cupPick button' : $('#palPick').classList.contains('on') ? '#palPick button' : '#pause.on button, .screen.on button:not(:disabled), #inv.on button:not(:disabled), #seek.on button, #cupCall.on button').filter(b => b.offsetParent), back, side);
    const idle = { ...input.state, x: 0, z: 0, s: 0 }, v = stop ? game.cur : run?.update(dt, () => (screen === 'game' && !paused ? input.state : idle));
    if (seek) tickSeek(now); if (now > cupTick) { cupTick = now + 200; tickCup(now); pals.tick(now); chat.tick(now); } if (screen === 'versus') tickVersus(now);
    if (v && !stop) for (const e of run.events) onEvent(e, v);
    let shot = null; if (v?.ph === 'cd' && director.ph === 'goal') world.snapCam = true;      // Anstoß: Alle stehen neu, also Schnitt statt Kamerafahrt über den Platz
    if (game && v && !stop) {
      if (tap && !v.drill && (director.skippable || (v.ph === 'cd' && v.s.ct > 3))) { input.state.sk++; director.skip(); if (v.ph === 'end') resultAt = 1; }
      if (!v.drill) shot = director.update(v, dt, innerWidth / innerHeight); if (!shot) shot = { react: [] }; if (shot.wipe) wipe(); for (const r of shot.react) world.react(r.kind, r.j, r.clip, r.time); if (!shot.cam) shot = null;
    }
    $('#hud').classList.toggle('scene', !!shot); $('#replay').classList.toggle('on', !!shot?.slow); if (shot?.slow) { text('#replay small', touch.active ? 'Tippen: weiter' : `${input.label('shoot')}: weiter`); $('#caption').classList.remove('on'); }
    if (game && v && screen === 'game') { hud(v, dt); if (!game) shot = null; }      // beim Abpfiff wechselt hud() zum Ergebnis, dann gilt schon dessen Kamera
    const shooting = game && v && screen === 'game' && aim && (!v.set || (v.set.sh === game.me && (v.duel || v.ph === 'fk'))); world.showAim(shooting && !paused && !shot ? aim : null); world.showDrop(game && v && screen === 'game' && !v.set && v.ph === 'play' && !shot && v.s.ow < 0 && v.b.y > 0.5 ? high(v.b) : null);
    document.body.style.cursor = screen === 'game' && !paused && aim ? 'none' : '';
    const reel = screen === 'film' ? theatre.frame(dt, innerWidth / innerHeight) : null; if (reel) shot = { v: reel.v, dt: reel.dt, cam: reel.cam, slow: reel.cam.slow, net: reel.cam.net };
    world.render(shot?.dt ?? dt, shot?.v ?? v, shot ? { ...shot.cam, slow: shot.slow, net: shot.net } : { ...cameraFor(v), touch: touch.active, wind: input.charge, panX: input.pan.x, panY: input.pan.y }, dt); if (screen === 'lobby') { const w = Math.round(world.stage.px * lobbySize()) + 'px'; if ($('#slots').style.width !== w) $('#slots').style.width = w; } if (screen === 'main') text('#net', net.online ? (net.ping ? `Online · ${net.ping} ms` : 'Online') : 'Server nicht erreichbar, Solo geht immer'); const cp = world.camera.position; listen(cp.x, cp.z, world.look.x - cp.x, world.look.z - cp.z); crowd(world.stadium.mood, (!!game && !paused) || !!reel, v ? clamp((Math.abs(v.b.x) - 14) / 13, 0, 1) : 0, v?.ph === 'play');
    if (game && !game.solo && !net.online && !game.dead && !game.lostAt) { game.lostAt = now; say('Verbindung unterbrochen. Verbinde neu …'); }
    if (game?.lostAt && now - game.lostAt > 40000) { say('Verbindung verloren.'); toMenu(); }
  } catch (e) { console.error(e); if (failed++ < 2) say('Fehler: ' + e.message); }
  if (opt.perf) measure(now, performance.now() - t0);
}
/** Messwerte fürs Handy: trennt langsames Zeichnen (Bilder, Rechenzeit) von Netzproblemen (Ping, Puffer, Lücke). */
const tonText = () => { const h = health(); return `\nTon ${h.drops === null ? 'Aussetzer nicht messbar' : h.drops + ' Aussetzer'} · ${h.late} ms · Schleifen ${h.loops}`; };
const perf = { at: 0, n: 0, js: 0, worst: 0, gap: 0, prev: 0 };
function measure(now, js) {
  const p = perf; p.n++; p.js += js; p.worst = Math.max(p.worst, now - p.prev); p.prev = now; if (game && !game.solo) p.gap = Math.max(p.gap, game.silence * 1000);
  if (now - p.at < 1000) return;
  $('#perf').textContent = `${Math.round(p.n / (now - p.at) * 1000)} Bilder/s · längstes ${Math.round(p.worst)} ms\nRechnen ${(p.js / p.n).toFixed(1)} ms · Stufe ${world.auto ? world.tier : opt.quality}` + (game && !game.solo ? `\nNetz ${net.ping} ms · Puffer ${Math.round(game.delay * 1000)} ms · Lücke ${Math.round(p.gap)} ms` : '') + tonText();
  Object.assign(p, { at: now, n: 0, js: 0, worst: 0, gap: 0 });
}

// ---------- Netzwerk ----------
const net = new Net({
  state(on, resumed) {
    $('#net').classList.toggle('up', on); if (on) pals.redraw(); else { pals.lost(); drills.lost(); league.lost(); } chat.redraw(); if (!on) { if (screen === 'lobby') $('#lobbyInfo').textContent = 'Verbindung unterbrochen, verbinde neu …'; drawSeek(); return; }
    if (!resumed && seek) { endSeek(); say('Die Suche wurde beendet, weil die Verbindung weg war.'); }
    if (!resumed && lobby?.cup && (game || screen === 'versus' || screen === 'result')) { say('Der Server hat neu gestartet. Dein Turnier geht weiter.'); toCup(lobby.cup.code); return; }
    if (!on || resumed || !cup) { /* nichts zu tun */ } else if (screen === 'cup') cupSend('see', { code: cup.code });
    if (!resumed && game && !game.solo) { say('Das Match ist nicht mehr verfügbar.'); toMenu(); } else if (!resumed && lobby) { lobby = null; if (screen === 'lobby' || screen === 'versus') { say('Die Lobby gibt es nicht mehr.'); toMenu(); } else drawResult(); }
  },
  hi(d) { const have = store.get('key', ''); if (d.key && have !== d.key && /^[0-9a-f]{48}$/.test(have)) return void setTimeout(() => net.renew());      // zwei Tabs beim ersten Besuch: Der zuerst gespeicherte Schlüssel gilt, sonst hätte dieser Tab eine ID, die morgen niemand mehr hat.
    if (d.key) store.set('key', d.key); pals.hello(); chat.hello(); }, reported: d => fair.on.reported(d), care: d => fair.on.care(d), chats: d => chat.on.chats(d), msg: d => chat.on.msg(d), sent: d => chat.on.sent(d), chatno: d => chat.on.chatno(d), thread: d => chat.on.thread(d), chatat: d => chat.on.chatat(d), social: d => pals.on.social(d), pals: d => pals.on.pals(d), invites: d => pals.on.invites(d), group: d => pals.on.group(d), found: d => pals.on.found(d), card: d => pals.on.card(d),
  clip: d => { if (game && !game.solo) game.clip(d); else if (res && !res.past && !res.solo && !res.clips.some(c => c.n === d.n)) { res.clips.push(d); drawResult(); } }, report: d => { if (d.none) return say('Zu diesem Spiel gibt es keinen Bericht mehr.'); if (screen !== 'profile') return; const rep = cleanReport(d), club = profile?.hist?.find(h => h.id === rep?.id)?.club; openReport(rep && club >= 0 ? { ...rep, club } : rep); },
  train: d => drills.on(d), career: d => league.on(d), season: d => pass.on(d), shop: d => shop.on(d), gear(d) { if (d.at > opt.eq) { opt.eq = d.at; store.set('eq', d.at); } }, me(d) {
    pass.clock(d); profile = d; if (d.hist) d.hist = named(d.hist, d.car); adopt(d); confirm(d); if (d.last?.cup) { prize = d.last; if (screen === 'cup') drawCup(); } else if (d.last) gained = d.last; myLv = levelOf(d.xp).lv; store.set('xp', d.xp); myOwn = d.own || {}; store.set('own', JSON.stringify(myOwn)); const fit = fitLook(opt.look, myLv, myOwn), k = fitKit(opt.kit, myOwn); if (fit !== opt.look || k !== opt.kit) { opt.look = fit; opt.kit = k; store.set('look', JSON.stringify(fit)); store.set('kit', k); }
    if (!$('#name').value && d.name) { $('#name').value = d.name; store.set('name', d.name); pals.hello(); } if (screen === 'season') pass.draw(); else if (screen === 'train') drills.draw(); else if (screen === 'career') league.draw(); else if (screen === 'drillEnd') { /* Ergebnis bleibt stehen */ } else if (screen === 'shop') shop.draw(); else if (screen !== 'game') draw(screen); },
  top(d) { if (d.mode === ladder.mode) { ladder.data = d; if (screen === 'rank') drawRank(); } },
  link(d) { $('#linkOut').innerHTML = `<b>${esc(d.code)}</b> gilt 10 Minuten`; },
  key(d) { store.set('key', d.key); store.set('name', ''); $('#name').value = ''; lobby = null; net.renew(); say('Profil übernommen'); },
  lobby(d) {
    const first = !lobby, was = lobby?.ranked, called = lobby?.code !== d.code && !d.quick && !d.ranked && !d.cup && (pals.size > 1 || performance.now() < enterT); lobby = d;      // called: durch Gruppe oder Einladung hierher geholt
    if (d.cup) { drawCall(); if (d.soon && (!game || game.solo)) { if (game) idle(); endSeek(); versusAt = performance.now() + d.soon; if (screen === 'versus') { drawVersus(); cast(); } else { if (cupLeft !== d.code) sound.found(); cupLeft = d.code; show('versus'); } } else if (screen === 'versus') { versusAt = 0; drawVersus(); } else if (screen === 'result') drawResult(); return; } if (d.ranked && d.soon && (!game || game.solo)) { if (game) idle(); endSeek(); versusAt = performance.now() + d.soon; if (screen === 'versus') { drawVersus(); cast(); } else show('versus'); return; }
    if (screen === 'versus') { versusAt = 0; if (d.ranked) drawVersus(); else show('lobby'); return; } if (called && screen !== 'kit' && (!game || (game.solo && performance.now() > soloAt + 1500))) { enterT = 0; if (game) idle(); return show('lobby'); } if (game) return; if (screen === 'result' && was && !d.ranked) return show('lobby'); if (screen === 'result') { if (d.quick && !d.ranked && d.players.length < d.size && d.players.find(p => p.id === net.id)?.again) show('lobby'); else drawResult(); } else if (first && screen !== 'kit') show('lobby'); else if (screen === 'lobby') { drawLobby(); cast(); }
  },
  seek(d) {
    if (d.st === 'off') { const t = offText(d.why, d.left); endSeek(); if (t) say(t); if (screen === 'versus' && (!lobby || lobby.ranked)) { lobby = null; show('play'); } else if (screen !== 'game') draw(screen); return; }
    const fresh = !seek, found = d.st === 'found' && seek?.id !== d.id; seek = { ...seek, ...d, from: d.st === 'search' ? performance.now() - d.sec * 1000 : seek?.from ?? performance.now(), until: d.left === undefined ? 0 : performance.now() + d.left }; if (d.st === 'search') seek.id = 0;
    if (d.st === 'search' && lobby?.ranked) { lobby = null; if (screen === 'versus') show('play'); } if (d.note === 'again') say('Jemand hat nicht angenommen. Die Suche läuft weiter.');
    if (found) { sound.found(); if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.([140, 90, 140]); if (document.hidden) document.title = 'Match gefunden!'; } drawSeek(); if (fresh && screen === 'play') drawPlay();
  },
  cups(d) { cups = d; if (screen === 'cups') drawCups(); },
  cup: gotCup, cupback(d) { const mine = lobby?.cup?.code; lobby = null; versusAt = 0; if (d.text) say(d.text); if (game && !game.solo) idle(); if (d.text && mine) toCup(mine); else if (screen === 'versus') show('main'); },
  start(d) { begin({ roster: d.roster, kits: d.kits, venue: d.venue, me: d.me, mode: d.mode, solo: false, rated: d.rated, car: d.car }); if (d.car) { lobby = null; league.began(d.car); } },
  st(d, m) { if (game && !game.solo) game.receive(d, m); },
  err: say, note: say, abort(t) { say(t); if (game && !game.solo) { idle(); show(lobby ? 'lobby' : 'main'); } },
});
/** Aufruf über einen Einladungslink (?code=ABC234): direkt in die Lobby. */
async function invited() {
  const q = new URLSearchParams(location.search), c = (q.get('code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); if (c.length !== 6) return;
  q.delete('code'); history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '')); $('#code').value = c;      // beim Neuladen nicht noch einmal beitreten
  if (await net.ready() && !lobby && !game) { cupWant = c; cupGo = 1; join({ kind: 'code', code: c }); }
}
async function join(d) { if (!await net.ready()) { say('Server nicht erreichbar. Solo-Modus funktioniert trotzdem.'); return; } lobby = null; net.send('join', { ...d, name: playerName(), pad: input.pad() ? 1 : 0, kit: opt.kit, nr: opt.nr, look: opt.look, eq: opt.eq }); }

// ---------- Gegnersuche ----------
/** In die Warteschlange der Rangliste. duo: gemeinsam mit dem Mitspieler aus der Lobby */
async function search(mode, duo = 0) {
  if (seek && seek.mode === mode && !duo) return say('Die Suche läuft schon'); if (!await net.ready()) return say('Server nicht erreichbar. Solo-Modus funktioniert trotzdem.');
  if (!duo) lobby = null; net.send('seek', { mode, duo, name: playerName(), pad: input.pad() ? 1 : 0, kit: opt.kit, nr: opt.nr, look: opt.look, eq: opt.eq }); if (screen === 'result') show('play');
}
function endSeek() { if (!seek) return; seek = null; document.title = 'Kick Arena'; drawSeek(); if (screen === 'play') drawPlay(); }
function drawSeek() {
  const s = seek, on = !!s && screen !== 'versus', found = on && s.st === 'found', bar = $('#seek'); document.body.classList.toggle('seeking', on); bar.classList.toggle('on', on); bar.classList.toggle('mini', screen === 'game'); $('#found').classList.toggle('on', found); if (!on) return;
  bar.querySelector('b').textContent = seekTitle(s); $('#practiceBtn').style.display = s.duo || screen === 'game' || lobby ? 'none' : ''; tickSeek(performance.now());
  if (found) { $('#foundLine').textContent = foundLine(s); $('#pips').innerHTML = pips(s); $('#found .row').style.display = s.me ? 'none' : ''; }
}
function tickSeek(now) {
  const s = seek, sec = (now - s.from) / 1000; text('#seek strong', clock(sec)); text('#seek small', net.online ? (s.st === 'found' ? 'Match gefunden' : seekLine(s, sec)) : 'Verbindung unterbrochen, verbinde neu …');
  if (s.st === 'found') { const left = Math.max(0, s.until - now); text('#foundN', String(Math.ceil(left / 1000))); $('#found u').style.width = left / (s.total || 1) * 100 + '%'; }
}
function drawVersus() {
  const d = lobby; if (!d) return; const kits = lobbyKits(); $('#vsTitle').textContent = d.cup ? roundName(d.cup.r, d.cup.of) : 'Ranglistenspiel'; $('#vsMode').textContent = d.cup ? d.cup.name : d.mode === '2' ? '2 gegen 2' : '1 gegen 1'; for (const t of [0, 1]) { const e = $('#vs' + t); e.innerHTML = versusTeam(d, t, net.id); e.style.setProperty('--c', tint(kits[t] ?? 0)); }
  $('#vsKits').innerHTML = kits.map(k => shirt(getKit(k ?? 0))).join(''); $('#vsStake').innerHTML = d.cup ? cupStake(d.cup) : stakeLine(d, net.id); hudOld['#vsN'] = undefined; tickVersus(performance.now());
}
function tickVersus(now) { const n = versusAt ? Math.max(1, Math.ceil((versusAt - now) / 1000)) : 0, was = hudOld['#vsN']; text('#vsText', n ? 'Anpfiff in' : 'Warte auf Rückkehr'); text('#vsN', n ? String(n) : '…', 1.6); if (n && n <= 3 && was !== undefined && was !== String(n)) sound.count(); }

const lobbySize = () => { const one = innerHeight > innerWidth && phone && lobby?.size > 2; return one ? 2 : lobby?.size || 2; };
function drawLobby() {
  const d = lobby; if (!d) return; const mine = d.players.find(p => p.id === net.id), host = d.host === net.id, e = $('#lobby'); e.classList.toggle('four', d.size > 2); e.classList.toggle('guest', !host || !!d.quick); e.classList.toggle('soon', !!d.soon);
  $('#lobbyTitle').textContent = d.quick ? 'Gegner gesucht' : 'Lobby'; $('#lobbyCode').style.display = d.quick ? 'none' : ''; $('#lobbyCode b').textContent = d.code;
  const kits = lobbyKits(), l = $('#slots'); l.innerHTML = slots(d, net.id); l.querySelectorAll('.slot').forEach(s => { const k = kits[s.classList.contains('t1') ? 1 : 0]; if (k !== null) s.style.setProperty('--c', tint(k)); });
  $('#host').style.display = host && !d.quick ? '' : 'none'; $('#lobbyVenue').value = d.venue; $$('#lobbyMode button').forEach(b => { const m = b.dataset.a.slice(5); b.classList.toggle('on', m === d.mode); b.disabled = d.players.length > sizeOf(m); }); $('#lobbyVenue').parentElement.style.display = kindOf(d.mode) === 'street' ? 'none' : ''; if (kindOf(d.mode) === 'street') loadStreet().catch(() => {});
  $$('#lobbyLevel button').forEach((b, i) => b.classList.toggle('on', i === d.level)); $('#lobbyLevel').style.display = d.fill[0] + d.fill[1] ? '' : 'none';
  const r = $('#readyBtn'); r.style.display = host && !d.quick || d.quick && mine?.ready ? 'none' : ''; r.classList.toggle('on', !!mine?.ready); r.classList.toggle('primary', !mine?.ready); r.textContent = mine?.ready ? 'Bereit, doch nicht?' : 'Bereit';
  e.classList.toggle('locked', !!d.seek); const duo = $('#duoBtn'); duo.style.display = host && !d.quick && d.mode === '2' && d.players.length === 2 ? '' : 'none'; duo.disabled = !d.players.every(p => p.on && (p.ready || p.id === d.host));
  $('#startBtn').style.display = host && !d.quick ? '' : 'none'; $('#startBtn').disabled = !d.ok; $('#teamBtn').style.display = d.quick ? 'none' : ''; $('#lobbyInfo').textContent = lobbyLine(d, net.id); pals.drawPick();
}

// ---------- Turniere ----------
const saveNew = { mode: '1', size: 8, open: 0, how: 'los', solo: 0, ...saved('cupnew') }, wide = matchMedia('(min-width: 900px)');
let cup = null, cups = null, mycup = null, prize = null, cupWant = '', cupGo = 0, cupLeft = '', cupTab = 0, cupPick = '', cupTick = 0, cupHtml = {}, cupPage = -1, cupSeen = '';      // cup: angezeigtes Turnier, mycup: das eigene laufende, cupWant: Code, auf dessen Antwort gewartet wird
const cupSend = (a, d) => net.send('cup', { a, ...d }), who = () => ({ name: playerName(), pad: input.pad() ? 1 : 0, kit: opt.kit, nr: opt.nr, look: opt.look, eq: opt.eq });
const cupView = () => (cupTab < 0 ? (cup?.st === 'end' ? 3 : 0) : cupTab);      // -1: Der Stand entscheidet, am Ende kommt die Siegerehrung
/** Turnier öffnen, auch über den Code eines Teams */
async function toCup(code) { if (!await net.ready()) return say('Server nicht erreichbar'); if (game && !game.solo) idle(); lobby = null; cupWant = code; cupGo = 1; cupPage = -1; cupTab = -1; cupSend('see', { code }); }
function gotCup(d) {
  if (!d) { cupWant = ''; cupGo = 0; if (screen === 'cup') show('cups'); return; }
  const was = mycup; if (d.st === 'off') { if (mycup?.code === d.code) mycup = null; if (cup?.code === d.code) { cup = null; if (screen === 'cup') show('cups'); } drawCall(); if (screen === 'main') drawMain(); return; }
  d.at = performance.now(); if (inCup(d) || mycup?.code === d.code) mycup = inCup(d) ? d : null;
  if (cupWant === '*' ? d.me : cupWant && (d.code === cupWant || d.team === cupWant)) { cupWant = d.code; if (cup?.code !== d.code) { cupHtml = {}; prize = null; } cup = { ...d, team: d.team || (cup?.code === d.code && !d.me ? cup.team : '') }; if (cupGo) { cupGo = 0; if (screen !== 'game') show('cup'); } else if (screen === 'cup') { drawCup(); if (d.st === 'end') cast(); } }
  const m = myMatch(mycup), id = m && `${mycup.me.r}.${mycup.me.i}`, old = was?.code === mycup?.code ? myMatch(was) : null; if (m?.st === 'call' && !(old?.st === 'call' && id === `${was.me.r}.${was.me.i}`) && !mycup.me.ready) { sound.found(); if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.([140, 90, 140]); if (document.hidden) document.title = 'Dein Turniermatch ruft!'; if (was?.st === 'join') { say('Das Turnier beginnt!'); if (['main', 'cups'].includes(screen)) toCup(d.code); } }
  drawCall(); if (screen === 'main') drawMain();
}
function openCups() { net.ready().then(() => cupSend('list')); drawCups(); }
/** Nur neu zeichnen, was sich geändert hat: Sonst verschwinden Knöpfe unter dem Finger und die Liste springt. */
function put(id, h) { if (cupHtml[id] === h && $(id).innerHTML) return false; cupHtml[id] = h; $(id).innerHTML = h; faces(id); return true; }
function faces(id) { if (world) { world.modelKit = opt.kit * 2; for (const i of $$(id + ' img[data-look]')) { const l = cleanLook(i.dataset.look.split('.').map(Number)) || defaultLook(0), src = world.thumb(l, i.dataset.kind || 'head', u => { i.src = u; }, i, i.dataset.kit ? +i.dataset.kit : undefined); if (src) i.src = src; } } }
function drawCups() { put('#cupsBody', net.online || cups ? cupsView(cups) : '<p class="empty">Turniere erscheinen, sobald der Server erreichbar ist.</p>'); }
function drawCupNew() {
  const n = saveNew, two = n.mode === '2'; for (const k of ['Mode', 'Size', 'Open', 'How', 'Partner']) $$(`#cup${k} button`).forEach(b => { const [, key, v] = /:(\w+)\.(\w+)/.exec(b.dataset.a); b.classList.toggle('on', String(n[key]) === v); });
  $('#cupSizeH').textContent = two ? 'Teams' : 'Spieler'; $('#cupSolo').style.display = two ? '' : 'none'; $('#cupNote').textContent = `${n.open ? 'Das Turnier steht in der öffentlichen Liste.' : 'Nur wer deinen Code oder Link hat, kann mitspielen.'} ${two ? 'Teams bleiben bis zum Ende zusammen.' : ''} Ein Match dauert 5 Minuten, bei Gleichstand entscheidet das Golden Goal.`;
}
function drawCup() {
  const d = cup; if (!d) return; const ended = d.st === 'end' && cupSeen !== d.code; if (ended) { cupSeen = d.code; cupTab = -1; } const tab = cupView(), join = d.st === 'join', e = $('#cup'), big = !phone && wide.matches; e.dataset.st = d.st; e.dataset.tab = tab; e.classList.toggle('flat', !big); text('#cupName', d.name); text('#cupMeta', cupMeta(d)); $('#cupShare').style.display = join ? '' : 'none'; text('#cupShare b', d.code); text('#cupState', cupState(d)); $$('#cupTabs button').forEach(b => b.classList.toggle('on', b.dataset.a === 'cupTab:' + tab)); $('#cupHonour').style.display = d.st === 'end' ? '' : 'none'; $('#cupTabs').style.display = join ? 'none' : '';
  const at = cupPage < 0 ? roundNow(d) : cupPage, tree = !join && !tab; put('#cupRounds', tree && !big ? roundTabs(d, at) : ''); const top = $('#cupBody').scrollTop, pages = $('#cupBody .pages'), left = pages?.scrollLeft;
  const won = prize && !join && [0, 3].includes(tab) && d.me && prize.name === d.name ? prizeView(prize, profile) : ''; const fresh = put('#cupBody', tab === 3 ? honours(d, won) : (big || d.st === 'end' ? '' : won) + (join || tab === 2 ? entrants(d) : tab ? gamesView(d) : big ? treeView(d) : roundsView(d))); if (fresh) { $('#cupBody').scrollTop = top; const p = $('#cupBody .pages'); if (p) { if (left === undefined || cupPage < 0) p.scrollLeft = at * p.clientWidth; else p.scrollLeft = left; p.onscrollend = p.ontouchend = () => { cupPage = Math.round(p.scrollLeft / p.clientWidth); mark('cupRounds', cupPage); }; } }
  put('#cupActs', (big && d.st !== 'end' ? won : '') + (join ? joinBar(d) : d.me && d.st === 'play' && !d.me.gone && !d.me.out ? '<button data-a="cupQuit" id="cupQuitBtn" class="quiet">Aus dem Turnier aussteigen</button>' : d.st === 'end' ? '<button data-a="go:cupnew">Neues Turnier</button>' : '')); if (cupPick) pickCup(cupPick); tickCup(performance.now());
  if (ended) { const c = champion(d.rounds); if (c >= 0) { cast(); world?.stage.confetti([tint(cleanKit(d.teams[c].m[0].kit) * 2)]); sound.found(); } }
}
/** Match im Baum antippen: alle Einzelheiten */
function pickCup(v) { cupPick = v; const e = $('#cupPick'), h = v && cup?.rounds.length ? matchView(cup, ...v.split('.').map(Number)) : ''; e.classList.toggle('on', !!h); if (h) put('#cupPick > div', h); else { cupPick = ''; cupHtml['#cupPick > div'] = ''; $('#cupPick > div').innerHTML = ''; } }
/** Leiste für das eigene Match: auf jeder Seite zu sehen, auch beim Üben */
function drawCall() {
  const l = inCup(mycup) && !(lobby?.cup && (game || screen === 'versus')) && !(game && !game.solo) ? callLine(mycup) : null, e = $('#cupCall'); document.body.classList.toggle('calling', !!l); e.classList.toggle('on', !!l); e.classList.toggle('mini', screen === 'game'); if (!l) return;
  e.querySelector('b').textContent = l.b; e.querySelector('small').textContent = l.small; e.querySelector('.ctree').style.display = screen === 'cup' || screen === 'game' ? 'none' : ''; const b = $('#cupReadyBtn'); b.textContent = l.btn; b.classList.toggle('primary', !!l.go); e.classList.toggle('ready', !l.go); tickCup(performance.now());
}
function tickCup(now) {
  const rest = (d, m) => (m?.st === 'call' ? clock(Math.ceil(Math.max(0, m.left - (now - d.at)) / 1000)) : ''), set = (e, v) => { if (e.textContent !== v) e.textContent = v; };
  if ($('#cupCall').classList.contains('on')) set($('#cupCall strong'), rest(mycup, myMatch(mycup))); if (screen !== 'cup' || !cup) return;
  for (const e of $$('#cup [data-due], #cupPick [data-due]')) { const k = e.dataset.due; if (k === 'soon') set(e, clock(Math.ceil(Math.max(0, cup.soon - (now - cup.at)) / 1000))); else { const [r, i] = k.split('.'); set(e, rest(cup, cup.rounds[r]?.[i])); } }
}
async function cupShare(code, title) { const url = `${location.origin}/?code=${code}`; try { if (phone && navigator.share) await navigator.share({ title: 'Kick Arena', text: `${title} Code ${code}`, url }); else { await navigator.clipboard.writeText(url); say('Einladungslink kopiert'); } } catch (e) { if (e.name !== 'AbortError') say(url); } }
// Im Baum den Weg eines Teams hervorheben, sobald der Zeiger darauf steht
$('#cupBody').addEventListener('pointerover', e => { const t = e.target.closest('[data-t]')?.dataset.t; $$('#cupBody [data-t]').forEach(x => x.classList.toggle('path', t !== undefined && x.dataset.t === t)); }); wide.addEventListener('change', () => { if (screen === 'cup') drawCup(); });

// ---------- Startseite, Moduswahl, Profil, Ergebnis ----------
const mark = (id, i) => $$(`#${id} button`).forEach((b, k) => b.classList.toggle('on', k === i));
function drawMain() {
  const name = $('#name').value.trim() || 'Dein Profil'; pass.nav(); shop.nav(); $('#carNav small').textContent = league.nav();
  $('#chip').innerHTML = `<span class="ava">${portrait({ look: opt.look })}</span><b>${esc(name)}${crest({ look: opt.look })}</b>${levelBar(profile?.xp || 0)}${(c => (c < 0 ? '' : badge(c)))(Math.max(-1, ...RANKED.map(m => rankCode(profile?.r[m]))))}`; faces('#chip');
  { const e = $('#cupNav'), on = inCup(mycup); e.classList.toggle('hot', on); e.querySelector('small').textContent = !on ? 'K.-o.-Cups für Freunde und alle' : mycup.st === 'join' ? `Angemeldet: ${mycup.name}` : `${roundName(mycup.me.r, mycup.rounds.length)}: ${mycup.name}`; } pals.drawNav();
  const on = profile?.hist?.length, h = on ? profile.hist : soloStats.hist, l = h[0]; $('#form').innerHTML = !l ? '' : `<p>${on ? 'Letzte Online-Spiele' : 'Letzte Solo-Spiele'}</p><div class="run">${h.slice(0, 5).map(r => `<i class="${r.w ? 'w' : ''}">${r.w ? 'S' : 'N'}</i>`).join('')}</div><strong>${l.sc[0]} : ${l.sc[1]}</strong><p>${l.w ? 'Sieg' : 'Niederlage'}${rivals(l) ? ' gegen ' + rivals(l) : ''}</p>`;
}
function drawPlay() {
  loadStreet().catch(() => {}); $('#play').dataset.vs = opt.bots; mark('against', opt.bots); drawLevel(); $('#playHint span').textContent = pals.size > 2 ? 'Zu dritt oder viert spielt eure Gruppe in einer privaten Lobby. In der Rangliste spielt ihr zu zweit.' : pals.size > 1 ? (pals.leads ? 'Ihr seid zu zweit in der Gruppe: „2 gegen 2“ startet die Suche für euch beide.' : 'Du bist in einer Gruppe. Die Suche startet, wer sie leitet.') : 'Gegner mit ähnlich vielen Punkten werden automatisch gesucht. Je länger es dauert, desto größer darf der Unterschied sein.';
  for (const m of RANKED) { const b = $(`#play [data-a="pick:${m}"]`), e = profile?.r[m]; b.querySelectorAll('.tagline, .myrk').forEach(q => q.remove()); const on = !opt.bots && !!e; b.classList.toggle('ranked', on); b.classList.toggle('busy', on && seek?.mode === m); if (on) b.insertAdjacentHTML('beforeend', rankedTag(e, seek?.mode === m)); }
}
// ---------- Rangliste ----------
const ladder = { mode: '1', view: 0, data: null };
/** Seite anfordern. Ohne Angabe die mit dem eigenen Platz, für neue Spieler die Spitze. */
function ask(page = placed(profile?.r[ladder.mode]) ? 'me' : 0) { net.send('top', { mode: ladder.mode, page }); }
function openRank() { ask(ladder.data?.page && !ladder.data.rows.some(r => r.me) ? ladder.data.page : undefined); drawRank(); }
function drawRank() {
  mark('rankMode', RANKED.indexOf(ladder.mode)); mark('rankView', ladder.view); const e = profile?.r[ladder.mode], d = ladder.data; $('#rankMine').innerHTML = e ? rankCard(e, ladder.mode, d?.spot) : '';
  $('#rankBody').innerHTML = ladder.view ? tiersView(e || emptyProgress().r['1']) : !net.online && !d ? '<p class="empty">Die Rangliste erscheint, sobald der Server erreichbar ist.</p>' : boardView(d); if (!world) return; world.modelKit = opt.kit * 2;
  $$('#rankBody img[data-look]').forEach(i => { const l = cleanLook(i.dataset.look.split('.').map(Number)) || defaultLook(0), src = world.thumb(l, 'head', u => { i.src = u; }, i); if (src) i.src = src; });
}
function drawFriends() { mark('newMode', Math.max(0, ROOM_MODES.indexOf(opt.lobbyMode))); pals.draw(); }
let profTab = 0;
function drawProfile() {
  mark('profTab', profTab); const soloTab = profTab === 3, p = profile; $('#profXp').innerHTML = p ? `${levelBar(p.xp)}<small>${nextReward(p.xp)}</small>` : 'Online-Profil erscheint, sobald der Server erreichbar ist.'; $('#title').innerHTML = p ? titleOptions(p) : ''; $('#title').disabled = !p?.since;
  $('#profStats').innerHTML = !soloTab && p && profTab < 2 ? (profTab ? achieveView(p) : overview(p)) : soloTab ? statsView(soloStats, MODES, 'Noch kein Solo-Spiel beendet. Solo-Spiele zählen nur hier auf dem Gerät und bringen keine XP.', formView(soloStats.hist)) : profile ? statsView(profile, GROUPS, 'Noch kein Online-Spiel gewertet. Nach deinem ersten Match stehen hier Siege, Tore und Vorlagen.', formView(profile.hist)) : '';
  $('#keepHint').textContent = !soloTab && profile && !profile.keep ? 'Testbetrieb: Der Server hat noch keinen dauerhaften Speicher. Beim nächsten Update des Spiels beginnt die Online-Statistik neu.' : ''; for (const [id, on] of [['#wipeBtn', !soloTab], ['#wipeSoloBtn', soloTab]]) $(id).style.display = on ? '' : 'none';
}
function drawResult() {
  const r = res; if (!r) return; const got = !r.past && !r.solo ? gained : null, late = performance.now() > r.at + 7900, key = [r.tab, r.pick, r.clips.length, got ? 1 : 0, late].join(); $('#resTeam').textContent = `${r.note} · ${r.rep.sc.join(' : ')}`; $('#resTitle').textContent = r.title; $('#resTitle').classList.toggle('won', !!r.won);
  if (drawResult.of !== r || drawResult.key !== key) {
    const fresh = drawResult.of !== r || drawResult.tab !== r.tab, gain = r.solo ? '<p class="empty">Gezählt in deiner Solo-Statistik auf diesem Gerät. XP, Münzen und Rangpunkte gibt es nur online.</p>' : got ? gainView(got, profile) : late ? '<p class="empty">Für dieses Spiel hat der Server nichts gutgeschrieben.</p>' : '<p class="empty">Der Server verbucht das Spiel gerade …</p>'; Object.assign(drawResult, { of: r, key, tab: r.tab });
    $('#resTabs').innerHTML = tabBar(r); const e = $('#resBody'), at = e.scrollTop; e.innerHTML = bodyView(r, got, gain); faces('#resBody'); e.scrollTop = fresh ? 0 : at; e.classList.toggle('still', !fresh); const t = $('#resTabs .on'), bar = $('#resTabs'); if (t) bar.scrollTo({ left: t.offsetLeft - bar.offsetLeft - (bar.clientWidth - t.offsetWidth) / 2, behavior: fresh && !calm.matches ? 'smooth' : 'auto' });
    if (r.tab === 'gain' && fresh && !calm.matches) { e.querySelectorAll('.gains u').forEach(u => u.animate([{ width: 0 }, { width: u.style.width }], { duration: 900, easing: 'cubic-bezier(.2,.8,.2,1)' })); e.querySelectorAll('.badge, .lvup').forEach(b => b.animate([{ transform: 'scale(1.5)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, delay: 250, fill: 'backwards', easing: 'cubic-bezier(.2,.9,.3,1)' })); }
  }
  $('#resBack').style.display = r.past ? '' : 'none'; $('#resActs [data-a="menu"]').style.display = r.past ? 'none' : ''; if (r.past) { for (const id of ['#againBtn', '#toLobby', '#resChat']) $(id).style.display = 'none'; $('#resLive').textContent = ''; return; }
  if (r.car) { const a = $('#againBtn'), t = $('#toLobby'), end = league.over(); a.style.display = end ? 'none' : ''; a.disabled = false; a.textContent = 'Nächstes Ligaspiel'; t.style.display = ''; t.textContent = end ? 'Saisonabschluss' : 'Zur Karriere'; t.classList.toggle('primary', end); $('#resLive').textContent = ''; return; }
  if (r.cup) { $('#againBtn').style.display = 'none'; const t = $('#toLobby'); t.style.display = ''; t.textContent = 'Zum Turnier'; t.classList.add('primary'); $('#resLive').textContent = cupAfter(r.cup, r.won); return; } $('#toLobby').classList.remove('primary');
  const mine = lobby?.players.find(p => p.id === net.id), b = $('#againBtn'); b.textContent = r.solo ? 'Noch einmal' : 'Revanche'; b.style.display = r.solo || lobby ? '' : 'none'; b.disabled = !r.solo && (!!mine?.again || (r.ranked && lobby?.players.length < lobby?.size)); $('#toLobby').style.display = lobby || r.ranked ? '' : 'none'; $('#toLobby').textContent = r.ranked ? (mine?.duo ? 'Zum Team' : 'Neuer Gegner') : 'Zur Lobby'; $('#resLive').textContent = r.solo ? '' : lobby ? rematchLine(lobby, net.id) : 'Die Lobby ist geschlossen';
}
/** Zurück mit Esc, der Taste B am Controller oder dem Pfeil oben links. Lobby und Ergebnis verlässt man nur bewusst über die Knöpfe. */
function back() { if (seek?.st === 'found') return; if (theatre.back()) return; if (pass.back()) return; if (fair.back()) return; if (chat.back()) return; if (cupPick) return pickCup(''); if (pals.back()) return; if (['cup', 'cupnew'].includes(screen)) return show('cups'); if ($('#options').classList.contains('on')) closeOptions(); else if (screen === 'kit') act.kitDone(); else if (screen === 'shop') { const to = shop.home(); shop.leave(); if (to === 'kit') act.kits(); else show(to); } else if (screen === 'drillEnd') show('train'); else if (screen === 'result' && res?.past) { res = null; show('profile'); } else if (['play', 'career', 'train', 'season', 'friends', 'cups', 'rank', 'profile'].includes(screen)) show('main'); else if (screen === 'lobby' && lobby?.quick) toMenu(); }
/** Löschen erst beim zweiten Druck. */
function sure(id, f, ask = 'Wirklich löschen? Nicht umkehrbar') { const b = $(id); if (b.dataset.sure) { delete b.dataset.sure; b.innerHTML = b.dataset.was; f(); return; } b.dataset.was = b.innerHTML; b.dataset.sure = 1; b.textContent = ask; setTimeout(() => { if (b.dataset.sure) { delete b.dataset.sure; b.innerHTML = b.dataset.was; } }, 5000); }

// ---------- Umkleide: Spieler, Frisur, Ausrüstung, Trikot ----------
let away = 0, kitBefore = 'main', tab = 'who', focus = 0;      // focus: 0 ganze Figur, 1 Kopf, 2 Schuhe
const glow = c => '#' + c.map(v => Math.round(255 * Math.min(1, 1.055 * (v * 1.5) ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0')).join('');
/** Steht das zur Wahl? Was es nur in anderen Saisons gibt und man nicht hat, erscheint gar nicht erst. */
const offer = (kind, i) => { const k = `${kind}:${i}`; return WARE.has(k) ? !!myOwn[k] : !PRIZE.has(k) || !!myOwn[k] || (!!profile && passOf(profile.s.n).some(q => q[0] === kind && q[1] === i)); };
const lockOf = (kind, i) => (allowed(kind, i, myLv, myOwn) ? '' : PRIZE.has(`${kind}:${i}`) ? `Saison, Stufe ${PRIZE.get(`${kind}:${i}`)[1]}` : `Stufe ${BOOTS[i][4]}`), lockNote = t => `<small>${icon('lock')}${t}</small>`;
/** Profilbild, Rahmen und Emblem */
function faceCards() {
  const card = (part, i, pic, name) => { const kind = Object.keys(PART)[part], shut = lockOf(kind, i), on = opt.look[part] === i; return `<button data-a="look:${part}.${i}" class="${on ? 'on' : ''}${shut ? ' shut' : ''}" aria-pressed="${on}" ${shut ? 'disabled' : ''}>${pic}<span>${name}</span>${shut ? lockNote(shut) : ''}</button>`; }, own = (part, i) => opt.look.map((v, k) => (k === part ? i : v)), badges = Object.keys(myOwn).filter(k => k.startsWith('emblem:') && +k.slice(7) > BADGE).map(k => +k.slice(7)).sort((a, b) => b - a);
  return `<h2>Profilbild</h2>${AVATARS.map((n, i) => (offer('ava', i) ? card(PART.ava, i, i ? `<span class="hex">${avatar(i)}</span>` : portrait({ look: [...opt.look.slice(0, 5), 0, 0, 0, 0] }), n) : '')).join('')}<h2>Rahmen</h2>${FRAMES.map((n, i) => (offer('frame', i) ? card(PART.frame, i, portrait({ look: own(PART.frame, i) }), n) : '')).join('')}<h2>Emblem</h2>${EMBLEMS.map((n, i) => (offer('emblem', i) ? card(PART.emblem, i, emblem(i) || '<span class="noemb"></span>', n) : '')).join('')}${badges.map(i => card(PART.emblem, i, emblem(i), `Saison ${i - BADGE}`)).join('')}`;
}
/** Karten der Umkleide. part: Stelle im Aussehen (shared/roster.js), kind: Bildausschnitt. Die Vorschaubilder zeichnet das Spiel selbst. */
function cards(part, names, kind, notes) {
  const sort = Object.keys(PART)[part]; return names.map((n, i) => { if (part && !offer(sort, i)) return ''; const look = part ? opt.look.map((v, k) => (k === part ? i : v)) : defaultLook(i), on = opt.look[part] === i, id = `t${part}_${i}`, shut = part ? lockOf(sort, i) : '', put = u => { const e = document.getElementById(id); if (e) e.src = u; }, src = world.thumb(look, kind, put);
    return `<button data-a="look:${part}.${i}" class="${on ? 'on' : ''}${shut ? ' shut' : ''}" aria-pressed="${on}" ${shut ? 'disabled' : ''}><img id="${id}" alt="" ${src ? `src="${src}"` : ''}><span>${n}</span>${shut ? lockNote(shut) : notes ? `<small>${notes[i]}</small>` : ''}</button>`; }).join('');
}
function drawKits() {
  world.showcase(opt.kit * 2 + away, opt.nr, opt.look, $('#name').value.trim() || PLAYERS[opt.look[0]].name); world.jobs.length = 0; $('#kit').dataset.tab = tab; $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.a === 'tab:' + tab)); const l = $('#kits'), at = l.dataset.tab === tab ? l.scrollLeft : null; l.dataset.tab = tab;
  l.innerHTML = tab === 'who' ? cards(0, PLAYERS.map(p => p.name), 'head', PLAYERS.map(p => `${p.tall.toFixed(2).replace('.', ',')} m<br>${BUILD[p.build]}`))
    : tab === 'hair' ? cards(1, HAIR, 'head') : tab === 'gear' ? `<h2>Schuhe</h2>${cards(3, BOOTS.map(b => b[0]), 'feet')}<h2>Zubehör</h2>${cards(4, GEAR.map(g => g[0]), 'body')}${[['Gesicht', PART.face, FACE, 'head'], ['Hals', PART.neck, NECK, 'head'], ['Arme und Beine', PART.limb, LIMB, 'body']].map(([h, part, l, kind]) => (l.some((_, i) => myOwn[`${Object.keys(PART)[part]}:${i}`]) ? `<h2>${h}</h2>${cards(part, l.map(q => q[0]), kind)}` : '')).join('')}`
    : tab === 'cheer' ? cards(5, CHEERS.map(c => c[0]), 'cheer') : tab === 'face' ? faceCards()
    : KITS.map((k, i) => { if (!offer('kit', i)) return ''; const shut = lockOf('kit', i); return `<button data-a="kit:${i}" class="${i === opt.kit ? 'on' : ''}${shut ? ' shut' : ''}" aria-pressed="${i === opt.kit}" ${shut ? 'disabled' : ''}>${shirt(k[away])}<span>${k[0].name}</span>${shut ? lockNote(shut) : ''}</button>`; }).join(''); if (tab === 'face') faces('#kits');
  world.modelAct = tab === 'cheer' ? POSE.win : 0; $('#tints').innerHTML = TINT.map(([n, c], i) => (!offer('tint', i) || lockOf('tint', i) ? '' : `<button data-a="look:2.${i}" class="${i === opt.look[2] ? 'on' : ''}" aria-label="Haarfarbe ${n}" title="${n}" aria-pressed="${i === opt.look[2]}">${c ? `<i style="background:${glow(c)}"></i>` : n}</button>`)).join('');
  $$('#kitSide button').forEach((b, i) => b.classList.toggle('on', i === away));
  if (phone) { const b = l.querySelector('.on'); l.scrollTo({ left: at ?? (b ? b.offsetLeft - l.offsetLeft - (l.clientWidth - b.offsetWidth) / 2 : 0) }); }
}
let dressedAt = -1e4;      // eben selbst umgezogen: Eine Antwort des Servers, die noch unterwegs war, überschreibt das nicht
const saveKit = () => { dressedAt = performance.now(); store.set('kit', opt.kit); store.set('nr', opt.nr); store.set('rival', opt.rival); store.set('look', JSON.stringify(opt.look)); net.send('set', { kit: opt.kit, nr: opt.nr, look: opt.look }); };
/** Ausrüstung aus dem Profil übernehmen, wenn sie dort neuer ist als hier: Dann hat man sich auf einem anderen Gerät umgezogen. Bei einem anderen Profil gilt immer dessen Stand. */
function adopt(d) {
  if (d.tag && d.tag !== opt.tag) { if (opt.tag) opt.eq = 0; opt.tag = d.tag; store.set('tag', d.tag); } const g = d.gear, look = cleanLook(g?.look); if (!look || !(g.at > opt.eq) || performance.now() - dressedAt < 1500) return;
  opt.look = look; opt.kit = cleanKit(g.kit); opt.nr = cleanNumber(g.nr) || opt.nr; opt.eq = g.at; for (const k of ['kit', 'nr', 'eq']) store.set(k, opt[k]); store.set('look', JSON.stringify(look)); if (!game) world?.colors(pickKits(opt.kit, opt.rival < 0 ? null : opt.rival)); if (screen === 'kit') drawKits(); else cast();
}

// ---------- Menüs ----------
let before = 'main';
function drawBinds() {
  const c = input.capture, cell = (a, slot, name) => { const on = c && c.action === a && String(c.slot) === String(slot); return `<button data-a="bind:${a}.${slot}" class="${on ? 'on' : ''}" aria-label="${esc(input.rows().find(r => r[0] === a)[1])} ändern">${on ? 'Taste drücken' : esc(name || '–')}</button>`; };
  $('#howto').innerHTML = howto(touch.active ? 'touch' : input.padType ? 'pad' : 'keys', a => esc(input.label(a)));
  $('#binds').innerHTML = `<b></b><b>Taste</b><b>Zweittaste</b><b>Controller</b>` + input.rows().map(([a, name, k0, k1, pad]) => `<span>${name}</span>${cell(a, 0, k0)}${cell(a, 1, k1)}${pad === null ? '<i>Stick</i>' : cell(a, 'pad', pad)}`).join('');
}
function bind(v) {
  const [a, s] = v.split('.'); if (s === 'pad' && !input.pad()) return say('Kein Controller verbunden. Einmal eine Taste am Controller drücken.');
  input.listen(a, s === 'pad' ? s : +s, (ok, note) => { if (ok) { store.set('keys', JSON.stringify(input.binds)); refreshKeys(); } if (note) say(note); drawBinds(); }); drawBinds();
}
const refreshKeys = () => { if (game?.drill) drills.hint(); else if (game && game.mode !== 'duel') $('#keys').innerHTML = [...input.help(), ...(!game.solo && chat.can ? [['Enter', 'Chat']] : [])].map(([k, v]) => `<span><b>${esc(k)}</b>${v}</span>`).join(''); };
function openOptions() { before = paused ? 'pause' : screen; drawBinds(); if (before === 'pause') { $('#options').classList.add('on'); $('#pause').classList.remove('on'); } else show('options'); }
function closeOptions() { if (input.capture) input.finish(false); if (before === 'pause') { $('#options').classList.remove('on'); $('#pause').classList.add('on'); } else show(before); }
const drawLevel = () => $$('#level button').forEach(b => b.classList.toggle('on', +b.dataset.a.slice(6) === opt.level));
/** Freunde, Gruppe und Einladungen (friends.js) */
const pals = createFriends({ kept: () => !!store.get('key', ''),
  net, say, sure, put, sound, phone, who, show, cast, name: () => $('#name').value.trim(), look: () => ({ pad: input.pad() ? 1 : 0, kit: opt.kit, nr: opt.nr, look: opt.look, eq: opt.eq }), screen: () => screen, seek: () => seek, solo: () => !!game?.solo && screen === 'game',
  lobby: () => (lobby && !lobby.quick && !lobby.ranked && !lobby.cup ? lobby : null), busy: () => (!!game && !game.solo) || screen === 'versus' || seek?.st === 'found', enter: () => { enterT = performance.now() + 6000; }, group: () => { if (screen === 'play') drawPlay(); chat.redraw(); }, unread: id => chat.unread(id), unreadGroup: () => chat.count('g'),
});
/** Chat (chat.js) */
const chat = createChat({ net, say, sure, put, sound, phone, show, pals, screen: () => screen, online: () => !!game && screen === 'game' && net.online, paused: () => paused, lobby: () => (lobby && !lobby.quick && !lobby.ranked && !lobby.cup ? lobby : null), still: () => { input.keys = {}; input.hits = {}; input.charge = 0; }, taken: c => Object.values(input.binds.keys).some(l => l.includes(c)) });
/** Melden und Hinweise der Moderation (fair.js) */
const fair = createFair({ net, say, put, phone, sound, pals, chat, show, name: () => $('#name').value.trim(), screen: () => screen, res: () => res, busy: () => !!game || screen === 'versus' || seek?.st === 'found' });
/** Ein Teil an- oder ablegen: Trikot, Titel oder eine Stelle im Aussehen */
function wearItem([kind, i]) { if (kind === 'title') { net.send('title', { id: i }); if (profile) profile.title = i; return; } if (kind === 'kit') opt.kit = i; else opt.look = wearing(opt.look, [kind, i]); saveKit(); world.colors(pickKits(opt.kit, opt.rival < 0 ? null : opt.rival)); pals.hello(); }
/** Saison (pass.js) */
const pass = createPass({ net, say, put, sound, show, cast, calm: () => calm.matches, screen: () => screen, profile: () => profile, own: () => ({ look: opt.look, kit: opt.kit, title: profile?.title || '' }), confetti: () => { if (!calm.matches && SHOTS[world?.stage.name]) world.stage.confetti(['#1f6bff', '#c8ff3d']); },
  wear: wearItem, hoard: () => shop.enter(1, 'season'), redraw: () => { if (screen === 'shop') shop.draw(); },
});
/** Shop und Inventar (shop.js) */
const shop = createShop({ net, say, sure, put, sound, show, cast, screen: () => screen, profile: () => profile, level: () => myLv, now: () => pass.now(), own: () => ({ look: opt.look, kit: opt.kit, title: profile?.title || '' }), wear: wearItem, reveal: l => pass.reveal(l), spin: (v, more) => { if (world) world.stage.spin = more ? world.stage.spin + v : v; } });
/** Karriere (league.js) */
const league = createLeague({ net, say, put, store, screen: () => screen, profile: () => profile, me: () => ({ name: playerName(), kit: opt.kit }), who, leave: () => { if (lobby) { net.send('leave'); lobby = null; } } });
/** Training (drills.js) */
const drills = createDrills({ net, say, put, sound, store, input, touch, show, cast, pause, screen: () => screen, game: () => game, profile: () => profile, kits: () => pickKits(opt.kit, opt.rival < 0 ? null : opt.rival), me: () => ({ peer: 'me', name: playerName(), nr: opt.nr, look: opt.look }),
  dress: list => dressRoster(list, any(PLAYERS.length)), begin: o => { soloAt = performance.now(); if (lobby) { net.send('leave'); lobby = null; } begin(o); }, stop: () => { game = null; director.reset(null); }, confetti: c => { if (!calm.matches) world.stage.confetti(c); } });
/** Torszenen nach dem Spiel (theatre.js) */
const theatre = createTheatre({ $, say, sound, screen: () => screen, res: () => res, world: () => world, open: r => { ground(r.ground); world.setup(r.roster, -1, r.duel, r.kits); show('film'); }, close: () => { if (screen === 'film') show('result'); } });
/** Schultertasten am Controller: Reiter im Spielbericht, Kamera und Spulen im Abspieler. */
function side(d, far) { if (theatre.on) return theatre.side(d, far); if (screen !== 'result' || !res || far || pals.face) return; const l = tabsOf(res).map(t => t[0]); act.resTab(l[(l.indexOf(res.tab) + d + l.length) % l.length]); }
addEventListener('keydown', e => { if (screen === 'result' && res && /^Arrow(Left|Right)$/.test(e.key) && !fair.open && !chat.open && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); side(e.key === 'ArrowRight' ? 1 : -1); } });
const act = {
  goods: v => shop.enter(+v, screen), resTab: t => { if (!res || !tabsOf(res).some(([id]) => id === t)) return; res.tab = t; $('#resBody').scrollTop = 0; drawResult(); cast(); }, resWho: j => { res.pick = +j; drawResult(); cast(); if (input.padType) $(`#resBody [data-a="resWho:${+j}"]`)?.focus({ preventScroll: true }); }, report: id => { if (profTab === 3) openReport(soloStats.reps.find(r => r.id === id)); else if (net.online) net.send('report', { id }); else say('Server nicht erreichbar'); }, ...theatre.act, ...drills.act, ...league.act, ...shop.act, ...pass.act, ...pals.act, ...chat.act, ...fair.act, quick: m => (RANKED.includes(m) ? search(m) : join({ kind: 'quick', mode: m })), unseek: () => net.send('unseek'), accept: v => seek?.id && net.send('accept', { id: seek.id, yes: +v }), practice: () => seek && solo(seek.mode), seekDuo: () => search('2', 1), create: () => join({ kind: 'create', mode: opt.lobbyMode }), go: show, back, against: v => { opt.bots = +v; store.set('vs', v); if (screen === 'play') drawPlay(); else show('play'); }, pick: m => { if (opt.bots) return solo(m); if (m !== 's2') return act.quick(m); join({ kind: 'create', mode: m }); say('Zu viert läuft der Straßenkick in einer privaten Lobby: Freunde einladen oder Bots einsetzen.'); }, newMode: m => { opt.lobbyMode = m; store.set('lobbyMode', m); drawFriends(); },
  bot: v => net.send('set', { bot: v.split('.').map(Number) }), kick: id => net.send('kick', { id }), lobbyLevel: l => net.send('set', { level: +l }), board: m => { ladder.mode = m; ladder.data = null; ladder.view = 0; if (screen === 'rank') { ask(); drawRank(); } else show('rank'); }, ranks: v => { ladder.view = +v; $('#rankBody').scrollTop = 0; drawRank(); }, page: p => { ask(p === 'me' ? p : +p); $('#rankBody').scrollTop = 0; }, stats: v => { profTab = +v; $('#profBody').scrollTop = 0; drawProfile(); },
  link: () => (net.online ? net.send('link') : say('Server nicht erreichbar')), secret, claim: () => { const c = $('#claimCode').value.trim(), k = /^(?:KA-)?([0-9a-f]{48})$/i.exec(c)?.[1].toLowerCase(); if (c.length === 8 || k) { const go = () => net.send('claim', k ? { key: k } : { code: c }); if (profile?.xp) sure('#claimBtn', go, 'Ersetzt das Profil auf diesem Gerät. Weiter?'); else go(); } else say('Ein Code hat 8 Zeichen, ein Schlüssel beginnt mit KA-'); }, wipe: () => sure('#wipeBtn', () => { if (!net.online) return say('Server nicht erreichbar'); net.send('wipe'); $('#name').value = ''; store.set('name', ''); pals.hello(); }), wipeSolo: () => sure('#wipeSoloBtn', () => { soloStats = emptyStats(); store.set('solo', '{}'); drawProfile(); }),
  code: () => { const c = $('#code').value.trim().toUpperCase(); cupWant = c; cupGo = 1; if (c.length === 6) join({ kind: 'code', code: c }); else say('Der Code hat 6 Zeichen'); },
  kits: () => { kitBefore = screen; away = 0; tab = 'who'; focus = 0; $('#nr').value = opt.nr; $('#rival').value = opt.rival; world.turn = 0.35; show('kit'); drawKits(); }, kit: i => { opt.kit = cleanKit(+i); saveKit(); drawKits(); }, side: s => { away = +s; drawKits(); },
  tab: t => { tab = t; focus = { hair: 1, gear: 2, face: 1 }[t] ?? 0; if (t !== 'kit') world.turn = 0.35; $('#kits').scrollTop = 0; drawKits(); },
  look: v => { const [part, i] = v.split('.').map(Number); opt.look = part ? cleanLook(opt.look.map((o, k) => (k === part ? i : o))) : [...defaultLook(i).slice(0, PART.cheer), ...opt.look.slice(PART.cheer)]; if (part > 2) focus = part === 3 ? 2 : part > PART.cheer && part !== PART.limb ? 1 : 0; saveKit(); drawKits(); }, kitDone: () => { saveKit(); world.colors(pickKits(opt.kit, opt.rival < 0 ? null : opt.rival)); pals.hello(); show(lobby && !lobby.quick && !lobby.ranked && !lobby.cup && kitBefore !== 'result' ? 'lobby' : kitBefore); },
  nr: d => { opt.nr = (opt.nr - 1 + +d + 99) % 99 + 1; $('#nr').value = opt.nr; saveKit(); world.turn = Math.PI - 0.3; drawKits(); },      // Figur zeigt den Rücken mit der Nummer
  invite,
  cupOpen: toCup, cupMine: () => mycup && toCup(mycup.code), cupCode: () => { const c = $('#cupCode').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length === 6) toCup(c); else say('Der Code hat 6 Zeichen'); }, cupTab: v => { cupTab = +v; $('#cupBody').scrollTop = 0; drawCup(); cast(); }, cupRound: r => { cupPage = +r; const p = $('#cupBody .pages'); p?.scrollTo({ left: cupPage * p.clientWidth, behavior: calm.matches ? 'auto' : 'smooth' }); mark('cupRounds', cupPage); }, cupMatch: pickCup,
  cupSet: v => { const [k, x] = v.split('.'); saveNew[k] = k === 'mode' || k === 'how' ? x : +x; store.set('cupnew', JSON.stringify(saveNew)); drawCupNew(); }, cupMake: async () => { if (!await net.ready()) return say('Server nicht erreichbar'); cupWant = '*'; cupGo = 1; cupPage = -1; cupTab = -1; cupSend('new', { ...saveNew, title: $('#cupTitle').value, ...who() }); },
  cupJoin: v => { cupWant = cup.code; cupSend('join', { code: cup.code, ...(v === 'team' ? { team: cup.team } : { solo: v === 'solo' ? 1 : 0 }), ...who() }); }, cupInvite: () => cupShare(cup.code, `Spiel mit im Turnier „${cup.name}“!`), cupMate: () => cupShare(cup.me.code, `Sei mein Partner im Turnier „${cup.name}“!`), cupSolo: () => cupSend('solo', { code: cup.code }), cupStart: () => { const f = () => cupSend('start', { code: cup.code }); if (cup.teams.length < cup.size) sure('#cupStartBtn', f, 'Jetzt schon starten?'); else f(); },
  cupKick: i => { const t = cup.teams[i]; if (t) cupSend('kick', { code: cup.code, i: +i, n: t.m[0].name }); }, cupStop: () => sure('#cupStopBtn', () => cupSend('stop', { code: cup.code }), 'Wirklich absagen?'), cupQuit: () => sure('#cupQuitBtn', () => cupSend('quit', { code: cup.code }), cup.st === 'join' ? 'Wirklich abmelden?' : 'Wirklich aufgeben?'),
  cupReady: () => { if (!mycup) return; if (mycup.me.ready) return cupSend('ready', { code: mycup.code, no: 1 }); cupSend('ready', { code: mycup.code, ...who() }); if (screen === 'lobby' || screen === 'result') toCup(mycup.code); },
  tone: async () => { $('#toneText').textContent = 'Probe läuft …'; $('#toneText').textContent = await testSound(); },
  solo, level: l => { opt.level = +l; store.set('level', l); drawLevel(); }, options: openOptions, closeOptions, bind, bindReset: () => { input.binds = defaultBinds(); store.set('keys', JSON.stringify(input.binds)); refreshKeys(); drawBinds(); say('Standardbelegung wiederhergestellt'); }, menu: () => { if (paused && game?.car && game.cur?.ph !== 'end') sure('#quitBtn', () => { net.send('leave'); idle(); show('career'); }, 'Aufgeben? Zählt als Niederlage'); else if (paused && lobby?.cup && game && !game.solo && game.cur?.ph !== 'end') sure('#quitBtn', toMenu, 'Wirklich aufgeben?'); else toMenu(); }, resume: () => pause(false),
  mode: m => net.send('set', { mode: m, bots: lobby?.bots }), team: () => { const p = lobby?.players.find(q => q.id === net.id); if (p) net.send('set', { team: 1 - p.team }); }, ready: () => { const p = lobby?.players.find(q => q.id === net.id); if (p) net.send('set', { ready: p.ready ? 0 : 1 }); }, start: () => net.send('start'),
  again: () => { if (res.car) league.next(); else if (res.solo) solo(lastSolo); else net.send('back', { ready: 1 }); }, toLobby: () => { if (res?.car) { net.send('leave'); show('career'); } else if (res?.cup) { net.send('back', { ready: 0 }); toCup(res.cup.code); } else if (!res?.ranked) { net.send('back', { ready: 0 }); show('lobby'); } else if (lobby?.players.find(p => p.id === net.id)?.duo) net.send('back', { ready: 0 }); else search(res.mode); },
};
for (const t of ['pointerup', 'touchend', 'keydown']) document.addEventListener(t, unlock, { capture: true, passive: true });      // beim Spielen mit zwei Daumen entsteht kein Klick
if (phone) document.addEventListener('visibilitychange', () => background(document.hidden));
// Vergessene Tabs trennen sich nach zwei Minuten. Wer im Turnier steckt, bleibt verbunden, damit der Aufruf ankommt.
let nap = 0; document.addEventListener('visibilitychange', () => { clearTimeout(nap); if (!document.hidden) { if (world) net.wake(); } else { let n = 0; const doze = () => { if ((inCup(mycup) && mycup.st === 'play') || ((inCup(mycup) || pals.size > 1) && ++n < 8)) nap = setTimeout(doze, 120000); else if (!lobby && !seek && (!game || game.solo)) net.rest(); }; nap = setTimeout(doze, 120000); } if (!document.hidden) document.title = 'Kick Arena'; });
/** Einladung: Adresse mit Code, am Handy über das Teilen-Menü, sonst in die Zwischenablage. */
async function invite() {
  const url = `${location.origin}/?code=${lobby.code}`;
  try { if (phone && navigator.share) await navigator.share({ title: 'Kick Arena', text: `Spiel mit! Code ${lobby.code}`, url }); else { await navigator.clipboard.writeText(url); say('Einladungslink kopiert'); } } catch (e) { if (e.name !== 'AbortError') say(url); }
}
/** Schlüssel des Profils zum Aufbewahren. Er verlässt den Browser nur über die Zwischenablage. */
async function secret() { const k = store.get('key', ''); if (!k) return say('Noch kein Profil vorhanden'); try { await navigator.clipboard.writeText('KA-' + k); say('Schlüssel kopiert. Bewahre ihn an einem sicheren Ort auf.'); } catch { $('#linkOut').innerHTML = `<code>KA-${esc(k)}</code>`; } }
document.addEventListener('click', e => { unlock(); const b = e.target.closest('[data-a]'); if (!b) return; sound.click(); const [k, v] = b.dataset.a.split(':'); act[k]?.(v); b.blur(); });
$('#cupCode').onkeydown = e => { if (e.key === 'Enter') act.cupCode(); }; $('#cupPick').onclick = e => { if (e.target === e.currentTarget) pickCup(''); };
$('#code').onkeydown = e => { if (e.key === 'Enter') act.code(); };
$('#name').value = store.get('name', ''); $('#name').onchange = () => { const n = $('#name').value.trim().slice(0, 12); $('#name').value = n; store.set('name', n); if (n) net.send('set', { name: n }); pals.hello(); cast(); }; $('#title').onchange = e => { net.send('title', { id: e.target.value }); e.target.blur(); }; $('#claimCode').onkeydown = e => { if (e.key === 'Enter') act.claim(); }; $('#quality').value = opt.quality; $('#camera').value = opt.camera; drawLevel(); setVolume({ all: opt.volume, fx: opt.fx, crowd: opt.crowd });
for (const [id, k] of [['volume', 'all'], ['fx', 'fx'], ['crowd', 'crowd']]) { $('#' + id).value = opt[id]; $('#' + id).oninput = e => { opt[id] = +e.target.value; setVolume({ [k]: opt[id] }); store.set(id, opt[id]); }; }
$('#fx').onchange = () => sound.shot(); $('#crowd').onchange = () => sound.miss();
for (const id of ['#venue', '#lobbyVenue']) $(id).innerHTML = '<option value="-1">Zufall</option>' + VENUES.map((n, i) => `<option value="${i}">${n}</option>`).join('');
$('#venue').value = opt.venue; $('#venue').onchange = e => { opt.venue = cleanVenue(+e.target.value); store.set('venue', opt.venue); if (!game) idle(); e.target.blur(); };
$('#lobbyVenue').onchange = e => net.send('set', { venue: +e.target.value });
$('#rival').innerHTML = '<option value="-1">Zufall</option>' + KITS.slice(0, OPEN).map((k, i) => `<option value="${i}">${k[0].name}</option>`).join(''); $('#rival').onchange = e => { opt.rival = +e.target.value; saveKit(); };
$('#nr').onchange = e => { opt.nr = cleanNumber(Math.round(+e.target.value)) || opt.nr; e.target.value = opt.nr; saveKit(); drawKits(); };
$('#camera').onchange = e => { opt.camera = e.target.value; store.set('camera', opt.camera); };
$('#showPerf').checked = opt.perf; $('#showPerf').onchange = e => { opt.perf = e.target.checked; store.set('perf', opt.perf ? 1 : 0); $('#perf').textContent = ''; };
$('#quality').onchange = e => { store.set(phone ? 'quality_m' : 'quality', e.target.value); if (game) say('Grafik wird nach dem Match umgestellt'); else location.reload(); };
input.onMenu = () => { if (fair.back()) return; if (chat.back()) return; if (screen === 'game' && !$('#options').classList.contains('on')) pause(!paused); else back(); };
touch.onMenu = input.onMenu;
{ const s = $('#stage'); let x = null;                                    // Umkleide am Handy: Figur mit dem Finger drehen
  s.onpointerdown = e => { x = e.clientX; world.held = true; s.setPointerCapture(e.pointerId); }; s.onpointermove = e => { if (x === null) return; world.turn += (e.clientX - x) * 0.012; x = e.clientX; };
  s.onpointerup = s.onpointercancel = () => { x = null; world.held = false; }; }
addEventListener('gamepadconnected', () => { document.body.classList.add('pad'); say('Controller verbunden'); net.send('set', { pad: 1 }); }); addEventListener('gamepaddisconnected', () => { document.body.classList.remove('pad'); say('Controller getrennt'); });

setTimeout(async () => {
  try { await Promise.all([loadFigures(phone, [opt.look]), loadTextures(phone)]); world = new World($('#c'), opt.quality, +store.get('tier', 1)); world.onTier = i => store.set('tier', i); idle(); show('main'); net.connect(); await world.prepare().catch(e => { console.warn('Vorbereitung', e); world.cold = 0; world.reflect(); }); invited(); last = performance.now(); requestAnimationFrame(frame); $('#load').classList.add('off'); bake(); loadRest(); } catch (e) { console.error(e); $('#loadText').textContent = 'Die 3D-Grafik konnte nicht gestartet werden: ' + e.message; }
}, 30);
if (new URLSearchParams(location.search).has('debug')) window.KA = { get world() { return world; }, get game() { return game; }, director, net, input, solo, opt, sound, debugAudio };
