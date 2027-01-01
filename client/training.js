// Ansichten des Trainings: Menü, Übung im Einzelnen, Anzeige beim Üben, Ergebnis. Ablauf: drills.js, Regeln: shared/training.js.
import { CATS, DRILLS, KEEPERS, MEDALS, OPEN, RATINGS, REWARD, SPOTS, TASKS, drillOf, medalOf, overview } from '../shared/training.js';
import { HIT } from '../shared/drill.js';
import { ACHIEVEMENTS } from '../shared/progress.js';
import { esc } from './views.js';
import { icon } from './icons.js';

const num = n => Math.round(n).toLocaleString('de-DE'), secs = t => (Math.floor(t * 10) / 10).toFixed(1).replace('.', ','), FREE = CATS.length;
const HUES = [['#5d6f96', '#33415f', '#8ea0c6'], ['#f0a566', '#8d4a1c', '#ffd2a6'], ['#e3eaf4', '#77859d', '#ffffff'], ['#ffd94d', '#b57a00', '#fff3b0']];
let ids = 0;
/** Medaille als Bild. k: 0 offen, 1 Bronze, 2 Silber, 3 Gold */
export function medal(k, cls = '') {
  const [a, b, c] = HUES[k], id = 'md' + ++ids;
  return `<svg class="medal m${k} ${cls}" viewBox="0 0 48 60" role="img" aria-label="${k ? MEDALS[k] : 'Noch keine Medaille'}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c}"/><stop offset=".45" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>${k ? '<path d="M13 0h9l5 18-9 6zM35 0h-9l-5 18 9 6z" fill="#1f6bff"/><path d="M16 0h3l5 18-3 2zM32 0h-3l-5 18 3 2z" fill="#c8ff3d"/>' : ''}<circle cx="24" cy="38" r="20" fill="${k ? `url(#${id})` : 'none'}" stroke="${k ? b : a}" stroke-width="${k ? 1.5 : 2.5}" ${k ? '' : 'stroke-dasharray="6 5"'}/>${k ? `<circle cx="24" cy="38" r="15.5" fill="none" stroke="${b}" stroke-width="1.4" opacity=".75"/><path d="M24 27.5l3 6.5 7 .8-5.2 4.8 1.4 7-6.2-3.5-6.2 3.5 1.4-7-5.2-4.8 7-.8z" fill="${b}"/>` : ''}</svg>`;
}
const level = n => `<span class="lvl l${n}" aria-label="Schwierigkeit ${RATINGS[n]}">${[0, 1, 2].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}${RATINGS[n]}</span>`;
const pic = id => `<span class="tpic"><img src="/client/assets/menu/t-${id}.webp" alt="" loading="lazy" decoding="async"></span>`;

/** Kopfzeile: Gesamtfortschritt */
export function sumView(tr) { const o = overview(tr); return `<div class="tsum"><b>${o.percent} %</b><span>${[3, 2, 1].map(k => `${medal(k)}<i>${o.medals[k - 1]}</i>`).join('')}</span></div>`; }
export const tabsView = (tr, on) => [...CATS.map(([k, n], i) => { const l = DRILLS.filter(d => d.cat === k), sum = l.reduce((s, d) => s + (tr[d.id]?.[1] || 0), 0); return `<button data-a="trainTab:${i}" class="${i === on ? 'on' : ''}">${n}<small>${sum}/${l.length * 3}</small></button>`; }), `<button data-a="trainTab:${FREE}" class="${on === FREE ? 'on' : ''}">Freies Training</button>`].join('');
export const FREE_TAB = FREE;

export function cardsView(tr, cat, sel) {
  return DRILLS.filter(d => d.cat === CATS[cat][0]).map(d => { const e = tr[d.id], m = e?.[1] || 0; return `<button class="drill ${d.id === sel ? 'on' : ''}" data-a="trainPick:${d.id}" aria-pressed="${d.id === sel}">${pic(d.id)}${medal(m)}<b>${d.name}</b>${level(d.level)}<small>${e ? `Bestwert <em>${num(e[0])}</em>` : 'Noch nicht gespielt'}</small></button>`; }).join('');
}
/** how: Bedienung für das Gerät, das gerade benutzt wird: [[Taste, Bedeutung], ...] */
export function infoView(tr, id, how, note) {
  const d = drillOf(id), e = tr[id] || [0, 0, 0, 0], next = d.medals[e[1]];
  return `<h2>${d.name}</h2><p>${d.text}</p><p class="soft">${d.how}</p>
    <ol class="tmed">${[1, 2, 3].map(k => `<li class="${e[1] >= k ? 'got' : ''}">${medal(k)}<b>${num(d.medals[k - 1])}</b><small>${e[1] >= k ? 'geschafft' : `+${REWARD[k].xp} XP · ${REWARD[k].coins} Münzen`}</small></li>`).join('')}</ol>
    <p class="mine">${e[2] ? `Bestwert <b>${num(e[0])}</b> · ${e[2]}-mal gespielt, ${e[3]}-mal mit Medaille${next ? ` · noch ${num(next - e[0])} bis ${MEDALS[e[1] + 1]}` : ''}` : 'Dein erster Durchlauf steht noch aus.'}</p>
    ${howView(how)}${note ? `<p class="note">${esc(note)}</p>` : ''}<button class="primary go" data-a="trainGo:${id}">Übung starten</button>`;
}
const howView = how => `<ul class="how">${how.map(([k, t]) => `<li><kbd>${esc(k)}</kbd>${esc(t)}</li>`).join('')}</ul>`;
const pick = (name, list, on) => `<div class="seg">${list.map((t, i) => `<button data-a="trainSet:${name}.${i}" class="${i === on ? 'on' : ''}" aria-pressed="${i === on}">${t}</button>`).join('')}</div>`;
const themes = o => `<h3>Thema</h3>${pick('task', TASKS.map(t => t[0]), o.task || 0)}${o.task ? `<p class="soft">${TASKS[o.task][1]}.</p>` : ''}`;
export const optsView = o => o.task ? themes(o) + `<h3>Torwart</h3>${pick('keeper', KEEPERS, o.keeper)}` : `${themes(o)}<h3>Situation</h3>${pick('spot', SPOTS.map(s => s[0]), o.spot)}<h3>Torwart</h3>${pick('keeper', KEEPERS, o.keeper)}${o.spot === SPOTS.length - 1 ? '' : `<h3>Mauer</h3>${pick('men', ['Keine', '1', '2', '3', '4', '5'], o.men)}`}${o.spot ? '' : `<h3>Mitspieler</h3>${pick('mate', ['Allein', 'Mit Anspielpartner'], o.mate)}`}`;
export const freeView = (o, how) => `${pic(OPEN.id)}<div class="fopts">${optsView(o)}</div><div class="finfo"><h2>${OPEN.name}</h2><p>${OPEN.text}</p><p class="soft">${OPEN.how} Hier gibt es keine Punkte und keine Belohnung.</p>${howView(how)}<button class="primary go" data-a="trainGo:${OPEN.id}">Platz betreten</button></div>`;

// ---------- Beim Üben ----------
const HITS = { [HIT.MISS]: 'Daneben', [HIT.ZONE]: 'Zielfeld getroffen', [HIT.GOAL]: 'Tor', [HIT.HELD]: 'Gehalten', [HIT.POST]: 'Pfosten', [HIT.WALL]: 'In die Mauer', [HIT.PASS]: 'Pass kommt an', [HIT.LOST]: 'Pass verfehlt', [HIT.LET_IN]: 'Gegentor', [HIT.SAVE]: 'Parade', [HIT.STAND]: 'Sicher gestanden', [HIT.LATE]: 'Zeit abgelaufen', [HIT.GATE]: '', [HIT.CONE]: 'Berührt', [HIT.WRONG]: 'Falscher Mitspieler', [HIT.REDO]: 'Wiederholung', [HIT.FAR]: 'Zu weit gelaufen' };
/** Kurzer Text nach einem Versuch: [Punkte, Überschrift, Einzelheiten] */
export function hitText(d, def) {
  const [, kind, pts, a, b] = d.last || [], more = [];
  if (kind === HIT.CONE) return ['+1 s', 'Berührt', '']; if (kind === HIT.MISS && def.kind === 'run') return ['+2 s', 'Daneben', '']; if (kind === HIT.GATE) return null; if (kind === undefined) return null; if (def.kind === 'open') return ['', 'Tor!', ''];
  if ([HIT.ZONE, HIT.GOAL].includes(kind) && pts >= 100) more.push(`Genauigkeit ${a} %`); if ([HIT.ZONE, HIT.GOAL].includes(kind)) more.push(`Kraft ${b} %`); if (kind === HIT.GOAL && pts < 100) more.unshift('Zielfeld verfehlt'); if (kind === HIT.PASS) { if (def.kind === 'gate') more.push(`Genauigkeit ${a} %`); more.push(`Tempo ${b} %`); } if (kind === HIT.REDO) more.push('Schuss ging am Tor vorbei'); if (kind === HIT.FAR) more.push('Schieß aus dem Kreis');
  return [pts ? `+${pts}` : '', HITS[kind], more.join(' · ')];
}
export function dotsView(d) { return Array.from({ length: d.of }, (_, i) => `<i class="${d.res[i] === 1 ? 'g' : d.res[i] === 0 ? 'x' : d.res[i] === -1 ? 'r' : i === d.n && !d.over ? 'now' : ''}"></i>`).join(''); }
/** Fortschritt zur nächsten Medaille: [erreichte Medaille, Anteil bis zur nächsten, deren Punktzahl] */
export function reach(def, pts) { const k = medalOf(def, pts), from = k ? def.medals[k - 1] : 0, to = def.medals[k]; return [k, to ? (pts - from) / (to - from) : 1, to || 0]; }
/** Punkte beim Dribbling, wenn man jetzt durchs Ziel liefe: So sieht man, welche Medaille noch drin ist. */
export const pace = (def, d) => Math.min(2000, Math.round(1000 * def.par / Math.max(0.1, d.clock + d.pen)));
/** Zeit, in der eine Dribbelübung für eine Medaille geschafft sein muss */
export const timeFor = (def, k) => def.par * 1000 / def.medals[k - 1];
/** Was gerade zu tun ist. key: Beschriftungen der Tasten { shoot, pass, ask }, touch: Bedienung per Finger */
export function taskLine(d, def, key, touch) {
  if (d.st === 'result' || d.st === 'end') return ''; const t = d.aim ? ` · ${Math.ceil(d.aim)} s` : '';
  if (def.kind === 'open') return TASKS[d.open?.task || 0][1];
  if (def.kind === 'save') return d.st === 'prep' ? (touch ? 'Stick bewegt, „Hechten“ springt (hoch oder flach mit dem Stick)' : `Bewegen und mit ${key.shoot} hechten, ${key.up} hoch, ${key.down} flach`) : '';
  if (def.kind === 'run') return d.gate >= d.gates.length ? 'Jetzt ins Tor schießen!' : ''; if (d.st !== 'go') return '';
  if (def.kind === 'gate') return `Pass durch das leuchtende Tor, weiter weg heißt länger halten${t}`; if (def.kind === 'mate') return `Pass zum markierten Mitspieler${t}`;
  return (d.on >= 0 ? 'Triff das leuchtende Feld' : 'Schieß ins Tor') + t;
}

// ---------- Ergebnis ----------
const CLOSE = ['Noch keine Medaille', 'Bronze geholt', 'Silber geholt', 'Gold geholt'];
/** r: { id, pts, d: letzter Zustand, state: 'wait' | 'done' | 'local', note, run: Antwort des Servers, was: Bestwert vorher } */
export function endView(r) {
  const def = drillOf(r.id), k = medalOf(def, r.pts), [, , to] = reach(def, r.pts), top = def.medals[2] * 1.12, d = r.d, best = r.pts > r.was, i = DRILLS.indexOf(def), next = DRILLS[i + 1];
  const facts = def.kind === 'run' ? [[secs(d.clock) + ' s', 'Zeit'], [`+${d.pen} s`, 'Zuschlag'], [`${d.down.filter(Boolean).length}`, 'Berührte Stangen']] : [[`${d.good}${d.of ? '/' + (d.of - d.res.filter(q => q < 0).length) : ''}`, def.kind === 'save' ? 'Gehalten' : def.kind === 'gate' || def.kind === 'mate' ? 'Angekommen' : 'Getroffen'], [num(d.good ? r.pts / d.good : 0), 'Punkte je Treffer']];
  const run = r.run, gain = run && (run.xp || run.coins + run.up) ? `<p class="gain">${icon('coin')}<span>${[run.xp && `+${run.xp} XP`, run.coins + run.up && `+${run.coins + run.up} Münzen`].filter(Boolean).join(' · ')}</span></p>` : '', ach = run?.ach?.length ? `<p class="gain">${icon('medal')}<span>${run.ach.map(a => ACHIEVEMENTS.find(q => q.id === a)?.name).filter(Boolean).map(esc).join(', ')}</span></p>` : '';
  return `<header>${medal(k, 'big')}<div><small>${def.name}</small><h1>${CLOSE[k]}</h1><p class="pts"><b>${num(r.pts)}</b> Punkte${best && r.was ? `<em>Neuer Bestwert, vorher ${num(r.was)}</em>` : r.was ? `<em>Bestwert ${num(r.was)}</em>` : ''}</p></div></header>
    <div class="scale" style="--p:${Math.min(100, r.pts / top * 100).toFixed(1)}%"><u></u>${def.medals.map((v, n) => `<span style="left:${(v / top * 100).toFixed(1)}%" class="${r.pts >= v ? 'got' : ''}">${medal(n + 1)}<small>${num(v)}</small></span>`).join('')}</div>
    <p class="todo">${to ? `Noch ${num(to - r.pts)} Punkte bis ${MEDALS[k + 1]}` : 'Besser geht die Medaille nicht. Der Bestwert schon.'}</p>
    <ul class="facts">${facts.map(([a, b]) => `<li><b>${a}</b><small>${b}</small></li>`).join('')}</ul>${gain}${ach}
    <p class="saved ${r.state}" role="status">${r.state === 'wait' ? '<i class="spin"></i>Der Server prüft deinen Durchlauf …' : esc(r.note || '')}</p>
    <div class="acts"><button class="primary" data-a="trainGo:${r.id}">Noch einmal</button>${next ? `<button data-a="trainNext:${next.id}">Weiter: ${next.name}</button>` : ''}<button data-a="go:train">Übersicht</button></div>`;
}
export const WHY = { name: 'Gib dir im Profil einen Namen, dann werden Bestwerte dauerhaft gespeichert.', save: 'Der Server konnte das Ergebnis nicht speichern. Bitte versuche es noch einmal.', off: 'Ohne Verbindung zum Server zählt dieser Durchlauf nur auf diesem Gerät.', old: 'Die Verbindung war zwischendurch weg. Dieser Durchlauf zählt nur auf diesem Gerät.', busy: 'Der Server ist gerade ausgelastet. Dieser Durchlauf zählt nur auf diesem Gerät.', other: 'Der Server konnte diesen Durchlauf nicht bestätigen. Er zählt nur auf diesem Gerät.' };
