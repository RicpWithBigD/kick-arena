// Saison als HTML: Pass mit Belohnungen, Aufgaben, vergangene Saisons. Was man besitzt, zeigt das Inventar (wares.js). Reine Funktionen ohne Browser (test/menu.test.js).
// Alle Werte kommen vom Server. t ist immer die Uhr des Servers, nie die des Geräts.
import { avatar, emblem, shirt } from './crests.js';
import { icon, badge } from './icons.js';
import { crest, esc, portrait } from './views.js';
import { rankByCode, titleName } from '../shared/progress.js';
import { KITS } from '../shared/kits.js';
import { BONUS, EPOCH, LENGTH, STEPS, STEP_XP, WEEKS, calendar, itemName, keyOf, passOf, seasonName, stepOf, tasksOf, waiting } from '../shared/season.js';
import { BADGE, HAIR, LIMB, PART } from '../shared/roster.js';

export const KIND = { kit: 'Trikot', boots: 'Schuhe', hair: 'Frisur', tint: 'Haarfarbe', gear: 'Zubehör', face: 'Gesicht', neck: 'Hals', limb: 'Arme und Beine', cheer: 'Torjubel', ava: 'Profilbild', frame: 'Rahmen', emblem: 'Emblem', title: 'Titel' };
export const WEAR = { kit: 'Anziehen', boots: 'Anziehen', hair: 'Tragen', tint: 'Tragen', gear: 'Anlegen', face: 'Anlegen', neck: 'Anlegen', limb: 'Anlegen', cheer: 'Auswählen', ava: 'Benutzen', frame: 'Benutzen', emblem: 'Tragen', title: 'Tragen' };
const num = n => String(n | 0).replace(/\B(?=(\d{3})+$)/g, '.'), many = (n, one, more) => `${n} ${n === 1 ? one : more}`, bar = v => `<i class="gauge"><u style="width:${Math.round(Math.min(1, Math.max(0, v)) * 100)}%"></u></i>`, date = t => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', timeZone: 'UTC' });
export const nameOf = it => (it[0] === 'title' ? titleName(it[1]) : itemName(it));
/** Restzeit in Worten: grob, solange viel Zeit ist, zum Schluss genauer */
export function left(ms, dat = '') { const m = Math.max(0, Math.ceil(ms / 60000)), h = Math.floor(m / 60), d = Math.floor(h / 24); return d > 1 ? many(d, 'Tag', 'Tage' + dat) : h > 0 ? `${d ? `1 Tag ${h - 24} Std.` : `${h} Std. ${m % 60} min`}` : `${m} min`; }
/** Aussehen, das diese Belohnung zeigt: das eigene, nur mit dem neuen Teil */
export const wearing = (look, [kind, i]) => (PART[kind] ? look.map((v, k) => (k === PART[kind] ? i : kind === 'tint' && k === PART.hair && v === BALD ? 0 : v)) : look);
const BALD = HAIR.indexOf('Glatze'), SHOT = { boots: 'feet', gear: 'body', cheer: 'cheer', hair: 'head', tint: 'head' };
/** Bild einer Belohnung. Figuren zeichnet das Spiel selbst nach (faces() in main.js). */
export function picture(it, look) {
  const [kind, i] = it; if (kind === 'kit') return shirt(KITS[i][0]); if (kind === 'ava') return `<span class="hex">${avatar(i)}</span>`; if (kind === 'frame') return portrait({ look: wearing(look, it) }); if (kind === 'emblem') return emblem(i);
  if (kind === 'title') return `<span class="plate">${esc(nameOf(it))}</span>`; return `<img alt="" data-kind="${SHOT[kind]}" data-look="${esc(wearing(look, it).join('.'))}">`;
}
const ZONE = { knie: 'knee', armling: 'arm', glove: 'hand' };
/** Bild eines Teils an der eigenen Figur, auch von Trikots, Brillen und Bandagen (faces() in main.js) */
export function pic(it, look) {
  const [kind, i] = it, img = (shot, l, kit = '') => `<img alt="" data-kind="${shot}"${kit === '' ? '' : ` data-kit="${kit}"`} data-look="${esc(l.join('.'))}">`;
  if (kind === 'kit') return img('shirt', look, i * 2); if (!i || !['face', 'neck', 'limb', 'hair'].includes(kind)) return picture(it, look); const l = wearing(look, it);
  return img(kind === 'limb' ? ZONE[LIMB[i][1].part] : kind === 'hair' && i >= HAIR.indexOf('Blitzrasur') ? 'side' : 'head', l);
}
/** Wird es gerade getragen? own: { look, kit, title } */
export const worn = ([kind, i], own) => (kind === 'kit' ? own.kit === i : kind === 'title' ? own.title === i : own.look[PART[kind]] === i);

// ---------- Kopf ----------
export function headView(p, t) {
  const c = calendar(t), s = p.s, lv = stepOf(s.xp), full = lv >= STEPS, at = s.xp - lv * STEP_XP, week = Math.min(WEEKS, Math.floor((t - c.from) / 6048e5) + 1);
  return `<div class="slv"><b>${lv}</b><small>von ${STEPS}</small></div><div class="sbar"><p><b>${full ? 'Saisonpass komplett' : `Stufe ${lv + 1}`}</b><span>${full ? `${num(s.xp)} XP gesammelt` : `${num(at)} / ${num(STEP_XP)} XP`}</span></p>${bar(full ? 1 : at / STEP_XP)}<p class="sdates"><span>${date(c.from)} bis ${date(c.to - 1)}</span><span>Woche ${week} von ${WEEKS}</span></p></div>`;
}
export const headLine = t => { const c = calendar(t); return `Saison ${c.n}: ${seasonName(c.n)}`; };
export const restLine = t => `Noch ${left(calendar(t).to - t)}`;
/** Zeile unter „Saison“ im Hauptmenü */
export function navLine(p, t) { if (!p) return 'Belohnungen und Aufgaben'; const n = waiting(p.s), lv = stepOf(p.s.xp); return n ? `${many(n, 'Belohnung wartet', 'Belohnungen warten')}` : lv >= STEPS ? 'Saisonpass komplett' : `Stufe ${lv} von ${STEPS} · noch ${left(calendar(t).to - t)}`; }

// ---------- Saisonpass ----------
const state = (s, i) => (s.got.includes(i) ? 'got' : i <= stepOf(s.xp) ? 'open' : 'shut');
export function trackView(p, look, sel) {
  const s = p.s, lv = stepOf(s.xp); return passOf(s.n).map((it, k) => { const i = k + 1, st = state(s, i), part = i <= lv ? 1 : i === lv + 1 ? (s.xp - lv * STEP_XP) / STEP_XP : 0; return `<button class="step ${st} k-${it[0]}${i === sel ? ' sel' : ''}${i === STEPS ? ' last' : ''}" data-a="passStep:${i}" aria-pressed="${i === sel}" aria-label="Stufe ${i}: ${esc(KIND[it[0]])} ${esc(nameOf(it))}, ${{ got: 'abgeholt', open: 'bereit zum Abholen', shut: 'noch gesperrt' }[st]}"><span class="no">${bar(part)}<b>${i}</b></span><span class="pc">${picture(it, look)}<i class="mk">${st === 'open' ? 'Abholen' : icon(st === 'got' ? 'check' : 'lock')}</i></span><b>${esc(nameOf(it))}</b><small>${KIND[it[0]]}</small></button>`; }).join('');
}
/** Einzelheiten zur gewählten Belohnung. own: was gerade getragen wird */
export function stepView(p, sel, own) {
  const it = passOf(p.s.n)[sel - 1], [kind] = it, st = state(p.s, sel), have = !!p.own[keyOf(it)], flat = ['ava', 'frame', 'emblem', 'title'].includes(kind), need = sel * STEP_XP - p.s.xp;
  return `${flat ? `<div class="bigpic k-${kind}">${picture(it, own.look)}</div>` : ''}<small>Stufe ${sel} · ${KIND[kind]}</small><h2>${esc(nameOf(it))}</h2>${st === 'open' ? `<button class="primary" data-a="passTake:${sel}">Abholen</button>` : have ? wearBtn(it, own) : `<p class="lockline">${icon('lock')}Noch ${num(need)} XP</p>`}${have && st !== 'got' ? '<p class="hint">Schon in deiner Sammlung</p>' : ''}`;
}
export const wearBtn = (it, own) => (worn(it, own) ? `<p class="on">${icon('check')}Wird getragen</p>` : `<button data-a="passWear:${it.join('.')}">${WEAR[it[0]]}</button>`);

// ---------- Aufgaben ----------
const task = (o, q) => { const done = o.done.includes(q.id), n = done ? q.need : Math.min(q.need, o.c[q.key] || 0); return `<li class="${done ? 'done' : ''}"><i>${icon(done ? 'check' : 'aim')}</i><div><b>${q.text}</b>${bar(n / q.need)}</div><em>${n}/${q.need}</em><strong>+${q.xp} XP</strong></li>`; };
function group(title, kind, o, k, rest) {
  const l = tasksOf(kind, k), n = l.filter(q => o.done.includes(q.id)).length, b = BONUS[kind]; return `<section class="tasks t-${kind}"><header><h2>${title}</h2><span>${rest}</span></header><ul>${l.map(q => task(o, q)).join('')}</ul>${b ? `<p class="bonus${o.done.includes('*') ? ' done' : ''}">${o.done.includes('*') ? `<span>${icon('check')}Alle geschafft, +${b} XP Bonus erhalten</span>` : `Alle ${l.length} geschafft: +${b} XP Bonus`}<b>${n}/${l.length}</b></p>` : `<p class="bonus">Geschafft<b>${n}/${l.length}</b></p>`}</section>`;
}
export function tasksView(p, t) {
  const c = calendar(t), s = p.s; return group('Heute', 'd', s.d, c.day, `Neu in ${left(c.dayTo - t, 'n')}`) + group('Diese Woche', 'w', s.w, c.week, `Neu in ${left(c.weekTo - t, 'n')}`) + group('Ganze Saison', 's', s, c.n, `Noch ${left(c.to - t)}`)
    + '<p class="hint trules">Gezählt werden beendete Online-Matches, sobald der Server das Ergebnis gebucht hat. Gegen denselben Gegner zählen drei Matches am Tag. Matches mit Bots als Gegner zählen nur für die Tagesaufgaben. Übungsspiele zählen nicht.</p>';
}

// ---------- Archiv ----------
/** d: Archiv vom Server oder null, solange es unterwegs ist */
export function pastView(p, d) {
  const own = p.past.map(q => `<li${p.own[`emblem:${BADGE + q.n}`] ? '' : ' class="dim"'}><span>${emblem(BADGE + q.n)}</span><b>Saison ${q.n}: ${seasonName(q.n)}</b><small>Stufe ${stepOf(q.xp)} von ${STEPS} · ${num(q.xp)} XP${q.done ? ` · ${many(q.done, 'Saisonaufgabe', 'Saisonaufgaben')}` : ''}</small></li>`).join(''), mine = `<h2>Deine Saisons</h2>${own ? `<ul class="pasts">${own}</ul>` : '<p class="empty">Wenn eine Saison endet, steht hier, wie weit du gekommen bist. Stufe, Rang und Statistik bleiben dabei immer erhalten.</p>'}`;
  if (!d) return mine; if (!d.n) return mine; const row = (r, i, v) => `<li class="${r.me ? 'me' : ''}"><i>${i + 1}</i>${portrait(r)}<b>${esc(r.name)}${crest(r)}</b><em>${v}</em></li>`, top = (h, l, f) => (l?.length ? `<section><h3>${h}</h3><ol>${l.map((r, i) => row(r, i, f(r))).join('')}</ol></section>` : ''), pick = d.list.length > 1 ? `<div class="seg">${d.list.slice(0, 8).map(n => `<button data-a="passPast:${n}" class="${n === d.n ? 'on' : ''}">Saison ${n}</button>`).join('')}</div>` : '';
  const pts = r => `${num(r.v)}${badge(r.w)}<span>${rankByCode(r.w | 0).name}</span>`; return `${mine}<h2>Die Besten aus Saison ${d.n}: ${esc(d.name)}</h2>${pick}<p class="hint">${date(d.from)} bis ${date(d.to - 1)} · ${many(d.players, 'Spieler', 'Spieler')}</p><div class="tops">${top('Saisonpass', d.top.xp, r => `${num(r.v)} XP`)}${top('1 gegen 1', d.top['1'], pts)}${top('2 gegen 2', d.top['2'], pts)}</div>`;
}

// ---------- Freischalten ----------
/** Enthüllung nach dem Abholen. l: Belohnungen */
export const unlockView = (l, own) => `<div class="rays" aria-hidden="true"></div><h1 id="unlockTitle">${l.length > 1 ? `${l.length} Belohnungen` : 'Freigeschaltet'}</h1><ul class="${l.length > 1 ? 'more' : 'one'}">${l.map((it, i) => `<li class="k-${it[0]}" style="--i:${i}"><span class="pc">${pic(it, own.look)}</span><b>${esc(nameOf(it))}</b><small>${KIND[it[0]]}</small></li>`).join('')}</ul><div class="row">${l.length === 1 ? `<button data-a="passWear:${l[0].join('.')}" class="primary">${WEAR[l[0][0]]}</button>` : ''}<button data-a="passShut"${l.length > 1 ? ' class="primary"' : ''}>Weiter</button></div>`;
/** Abschnitt nach dem Match. s: { n, xp, done, step } aus der Buchung */
export function gainPart(s, t = 0) {
  if (!s) return ''; if (s.why === 'late') return ''; const l = s.done.map(([kind, id, xp]) => { const q = tasksOf(kind, kind === 's' ? s.n : kind === 'd' ? calendar(t).day : calendar(t).week).find(e => e.id === id); return `<li>${icon('check')}<span>${q ? q.text : kind === 'd' ? 'Alle Tagesaufgaben' : 'Alle Wochenaufgaben'}</span><em>+${xp} XP</em></li>`; }).join(''), up = s.step[1] - s.step[0];
  return `<section class="gseason"><b>Saison ${s.n} <em>+${num(s.xp)} XP</em></b>${l ? `<ul>${l}</ul>` : ''}${up > 0 ? `<button data-a="go:season" class="primary">Stufe ${s.step[1]}: ${up > 1 ? `${up} Belohnungen` : 'Belohnung'} abholen</button>` : ''}${s.why === 'often' ? '<small>Heute schon dreimal gegen diesen Gegner gespielt, deshalb zählt das Match nicht für Aufgaben.</small>' : ''}</section>`;
}
export const SPAN = [EPOCH, LENGTH];
