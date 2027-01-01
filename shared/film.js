// Torszenen: Das Match merkt sich laufend die letzten Sekunden und hebt sie bei einem Tor auf (im Freistoß-Duell auch bei einer Parade).
// Aufgezeichnet wird dort, wo gerechnet wird: online allein auf dem Server. Deshalb sehen alle dieselbe Szene, und der Browser kann nichts daran ändern.
// Gespeichert sind Zustände (Orte, Blickrichtung, Aktionen) in gleichen Abständen, kein Video und keine zweite Berechnung.
import { ACT } from './core.js';

export const HZ = 30;                                         // Bilder je Sekunde, so viele bekommt auch jeder Mitspieler im Spiel
const EVERY = 2, KEEP = 6.5 * HZ, LEAD = 2.8, LEAST = 3.4, AFTER = 1.45, MOST = 14;      // LEAD: so lange vor dem Schuss beginnt die Szene · AFTER: so viel Jubel gehört dazu · MOST: Szenen je Match
/** Geräusche und Ereignisse, die der Abspieler braucht. Reihenfolge ist Teil des Formats, nur hinten erweitern. */
export const CUES = ['shot', 'pass', 'save', 'catch', 'post', 'block', 'bounce', 'board', 'tackle', 'trap', 'goal', 'trick'];

/** roll: letzte Bilder · cues: Ereignisse dazu · shot: letzter Schuss · wait: Szene, der noch der Jubel fehlt · done: fertige Szenen, clip.n = laufende Nummer */
export const createFilm = () => ({ n: 0, k: 0, t: 0, roll: [], cues: [], shot: null, wait: null, done: [], count: 0 });

const cm = v => Math.round(v * 100);
/** Ein Bild als ganze Zahlen: Ball, Spieler, Torwarte, Schiedsrichter. Wer hier etwas ändert, ändert auch open(). */
const PER = 7, PERG = 7;
function shoot(m) {
  const f = [cm(m.b.x), cm(m.b.y), cm(m.b.z)];
  for (const p of m.p) f.push(cm(p.x), cm(p.z), cm(p.ry), p.act, p.off, p.trk > 0 ? p.ts : p.foot, p.taps % 1000);
  for (const g of m.g) f.push(cm(g.x), cm(g.y), cm(g.z), g.act, cm(g.dz), g.off, cm(g.py));
  f.push(cm(m.rf.x), cm(m.rf.z), cm(m.rf.ry), m.rf.act, m.b.own); return f;
}
/** Steht plötzlich etwas woanders (Anstoß, Freistoß), beginnt die Aufnahme neu: Eine Szene zeigt nie einen Sprung. */
const jumped = (a, b, n) => { for (let i = 0, k = 0; i <= n; i++, k = 3 + (i - 1) * PER) { const z = i ? k + 1 : 2; if (Math.hypot(a[k] - b[k], a[z] - b[z]) > (i ? 90 : 220)) return true; } return false; };

const rolling = m => m.ph === 'play' || m.ph === 'goal' || m.ph === 'fk' || (m.ph === 'duel' && m.duel.st !== 'prep');
/** Einmal je Rechenschritt. */
export function film(m) {
  const f = m.film, w = f.wait; if (w && (m.time >= w.at + w.after || !rolling(m))) seal(m);
  if (!rolling(m)) { if (f.roll.length) { f.roll = []; f.cues = []; } return; } if (f.k++ % EVERY) return;
  const a = shoot(m), last = f.roll[f.roll.length - 1]; if (last && jumped(last, a, m.p.length)) { f.roll = []; f.cues = []; } f.roll.push(a); f.t = m.time;
  if (f.roll.length > KEEP + 60) { f.roll.splice(0, 60); const from = f.t - f.roll.length / HZ; f.cues = f.cues.filter(c => c[0] >= from); }
}

/** Ereignisse mitschreiben. Nur ein Tor, das das Match selbst gewertet hat, erzeugt eine Szene. */
export function scene(m, type, who, a, b, c) {
  const f = m.film, k = CUES.indexOf(type); if (k >= 0 && !(k === 6 && a < 7)) { f.cues.push([m.time, k, who]); if (f.cues.length > 300) f.cues.splice(0, 100); } if (type === 'shot') f.shot = { t: m.time, by: who, x: m.b.x, z: m.b.z };
  const parry = m.duel && type === 'miss' && m.log.parry && m.time - m.log.parry.t < 4 ? m.log.parry : null; if (type !== 'goal' && !parry) return;
  if (f.wait) seal(m); f.wait = { n: f.count++, k: parry ? 'save' : 'goal', by: who, as: c ?? -1, own: type === 'goal' && !m.duel ? a : 0, kind: type === 'goal' ? (b || 0) % 10 : 0, t: m.gl, sc: [...m.sc], sec: m.duel ? m.duel.turn : Math.round(m.full - m.tl), at: parry ? parry.t : m.time, after: parry ? AFTER - 0.4 : AFTER, shot: f.shot };
  if (parry) { const team = m.p[who]?.team ? 1 : 0; f.wait.t = 1 - team; f.wait.gk = parry.k; }
}

/** Zahlenreihe kurz schreiben: erster Wert, dann Unterschiede; z12 heißt zwölfmal keine Änderung. */
function squeeze(l) { const o = [l[0]]; let z = 0; const flush = () => { if (z) o.push(z > 1 ? 'z' + z : 0); z = 0; }; for (let i = 1; i < l.length; i++) { const d = l[i] - l[i - 1]; if (d) { flush(); o.push(d); } else z++; } flush(); return o.join(' '); }
function spread(s) { const o = []; let v = 0; for (const q of String(s).split(' ')) if (q[0] === 'z') for (let n = Math.min(400, +q.slice(1) || 0); n > 0; n--) o.push(v); else { v += +q || 0; o.push(v); } return o; }
const TURN = 628;
function seal(m) {
  const f = m.film, w = f.wait; f.wait = null; const end = f.t, near = w.shot && w.at - w.shot.t < 3.5 && w.shot.t <= w.at ? w.shot : null, from = Math.min(near ? near.t - LEAD : 1e9, w.at - LEAST), n = Math.min(f.roll.length, Math.floor((end - from) * HZ) + 1), l = f.roll.slice(-n); if (l.length < HZ) return;
  const t0 = end - (l.length - 1) / HZ, ms = t => Math.round((t - t0) * 1000), cols = l[0].map((_, k) => { const c = l.map(a => a[k]), ang = k >= 3 && ((k - 3) % PER === 2 && k < 3 + m.p.length * PER); if (ang || k === 3 + m.p.length * PER + 2 * PERG + 2) for (let i = 1; i < c.length; i++) { while (c[i] - c[i - 1] > TURN / 2) c[i] -= TURN; while (c[i - 1] - c[i] > TURN / 2) c[i] += TURN; } return squeeze(c); });
  f.done.push({ v: 1, n: w.n, k: w.k, by: w.by, as: w.as, own: w.own, kind: w.kind, t: w.t, sc: w.sc, sec: w.sec, at: ms(w.at), ...(w.gk >= 0 ? { gk: w.gk } : {}), ...(near && near.t >= t0 ? { shot: [ms(near.t), cm(near.x), cm(near.z), near.by] } : {}), ...(m.duel ? { wall: m.duel.wall } : {}), np: m.p.length, len: l.length, cues: f.cues.filter(c => c[0] >= t0 - 0.01 && c[0] <= end).map(c => [Math.max(0, ms(c[0])), c[1], c[2]]), f: cols });
  while (f.done.length > MOST) { const k = f.done.findIndex(c => !c.kind && !c.own); f.done.splice(k < 0 ? 0 : k, 1); }      // zu viele Tore: zuerst gehen ältere ohne Besonderheit
}

/** Fertige Szene wieder in Bilder verwandeln, wie sie die Anzeige kennt (Aufbau wie Game.view in client/game.js). null, wenn die Daten nicht stimmen. */
export function open(c, mode = '') {
  if (!c || c.v !== 1 || !Array.isArray(c.f) || !(c.len >= 2 && c.len <= 400) || !(c.np >= 2 && c.np <= 4)) return null; const col = c.f.map(spread); if (col.length !== 3 + c.np * PER + 2 * PERG + 5 || col.some(l => l.length !== c.len)) return null;
  const at = (k, i) => col[k][i] / 100, speed = (k, i) => { const a = Math.max(0, i - 1), b = Math.min(c.len - 1, i + 1); return (at(k, b) - at(k, a)) * HZ / (b - a); }, G = 3 + c.np * PER, R = G + 2 * PERG, goal = c.k === 'goal';
  const frames = Array.from({ length: c.len }, (_, i) => {
    const t = i / HZ, duel = c.wall ? { st: t * 1000 < (c.shot?.[0] ?? 0) ? 'aim' : 'flight', sh: c.by, w: c.wall, bx: (c.shot?.[1] ?? 0) / 100, bz: (c.shot?.[2] ?? 0) / 100 } : undefined;
    return { ph: duel ? 'duel' : goal && t * 1000 >= c.at ? 'goal' : 'play', fc: 0, s: { ow: col[R + 4][i], sc: c.sc, he: -1, fw: -1 }, b: { x: at(0, i), y: at(1, i), z: at(2, i), vx: speed(0, i), vy: speed(1, i), vz: speed(2, i) },
      p: Array.from({ length: c.np }, (_, j) => { const k = 3 + j * PER; return { x: at(k, i), z: at(k + 1, i), ry: at(k + 2, i), vx: speed(k, i), vz: speed(k + 1, i), act: col[k + 3][i], off: col[k + 4][i], yc: 0, rc: 0, st: 1, sd: col[k + 5][i], taps: col[k + 6][i] }; }),
      g: [0, 1].map(j => { const k = G + j * PERG; return { x: at(k, i), y: at(k + 1, i), z: at(k + 2, i), act: col[k + 3][i], dz: at(k + 4, i), off: col[k + 5][i], py: at(k + 6, i) }; }),
      r: { x: at(R, i), z: at(R + 1, i), ry: at(R + 2, i), vx: speed(R, i), vz: speed(R + 1, i), act: col[R + 3][i] === ACT.REF_CARD ? 0 : col[R + 3][i] }, ...(mode === 'street' ? { street: 1 } : {}), ...(duel ? { duel, set: duel } : {}) };
  });
  const shot = c.shot ? { t: c.shot[0] / 1000, x: c.shot[1] / 100, z: c.shot[2] / 100, by: c.shot[3] } : null, end = (c.len - 1) / HZ, b = frames[Math.min(c.len - 1, Math.round(c.at / 1000 * HZ))].b;
  return { ...c, f: undefined, frames, end, at: c.at / 1000, shot, side: b.x < 0 ? -1 : 1, gz: b.z < 0 ? -1 : 1, cues: (c.cues || []).map(q => ({ t: q[0] / 1000, type: CUES[q[1]], who: q[2] })) };
}
