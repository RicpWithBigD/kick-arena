// Straßenfußball: kleiner Platz, kleine Tore ohne Torwart, Bande im Spiel, kein Schiedsrichter. Wer zuerst fünf Tore hat, gewinnt.
// Ball, Schuss, Pass, Bots und Jubel sind dieselben wie im normalen Match, hier stehen nur Platz und Regeln.
import { ACT, clamp, useField } from './core.js';
import { placeBall } from './ball.js';

/** Maße des Platzes, Bedeutung wie in core.js. Das Modell dazu baut art/pipeline/street.py aus denselben Zahlen. */
export const STREET = { L: 18, W: 11, GW: 1.15, GH: 1.35, GD: 1 };
export const ZONE = 8;                                       // Radius des farbigen Halbkreises vor jedem Tor: Von dort schießen die Bots
export const TARGET = 5, STREET_TIME = 240, SHARE = STREET_TIME / 300;      // SHARE: Anteil an der normalen Spielzeit
export const START = [[6, 3.4], [11, -3.4]];                      // Anstoß: Abstand zur Mitte und zur Seite, erster und zweiter Spieler

/** Arten von Lobbys. In Statistik und Match heißen beide Größen „street“. */
export const ROOM_MODES = ['1', '2', 'duel', 's1', 's2'];
export const sizeOf = mode => (mode === '2' || mode === 's2' ? 4 : 2), kindOf = mode => (mode === 's1' || mode === 's2' ? 'street' : mode);

export function startStreet(m) { m.street = { by: [[-1, -9, 0], [-1, -9, 0]] }; for (const g of m.g) g.off = 1; }

/** Liegt der Punkt im Halbkreis vor dem Tor, auf das dieses Team spielt? */
export const inZone = (team, x, z) => Math.hypot((team ? -1 : 1) * STREET.L - x, z) < ZONE;
/** Liegt der Punkt in der gegnerischen Hälfte dieses Teams? Nur von dort zählt ein Tor. */
export const inHalf = (team, x) => (team ? -x : x) > 0;
/** Wer war je Team zuletzt am Ball, wann, und lag der Ball in der gegnerischen Hälfte? Zählt bei jeder Ballführung und jedem Kontakt. */
export function trace(m, j) { const t = m.p[j].team; m.street.by[t] = [j, m.time, inHalf(t, m.b.x) ? 1 : 0]; }
/** Schütze eines Tors für team: Wer kurz vorher am Ball war, auch wenn ein Verteidiger ihn im Gedränge zuletzt berührt hat. Ohne Torwart wäre sonst jedes zweite Tor ein Eigentor. Kam der Schuss aus der eigenen Hälfte, bleibt es ein Eigentor des Verteidigers und zählt. */
export function scorer(m, team, by) { const [j, t, ok] = m.street.by[team]; return m.p[by]?.team !== team && j >= 0 && ok && m.time - t < 1.6 ? j : by; }

/** Tore zählen nur, wenn der Schütze in der gegnerischen Hälfte am Ball war, sonst wäre jeder Anstoß ein Schuss aufs leere Tor. Eigentore zählen immer. */
export const counts = (m, team, by) => m.p[by]?.team !== team || !!m.street.by[team][2];

/** Tor zählt nicht: Ball vor das getroffene Tor, die Angreifer rücken ab, nach kurzer Pause geht es weiter. */
export function goalKick(m, team, by) {
  const dir = team ? -1 : 1, x = dir * (STREET.L - 3.5); placeBall(m.b, x, 0); m.shot = null; m.touch = -1; m.street.by[team] = [-1, -9, 0];
  for (const p of m.p) {
    Object.assign(p, { vx: 0, vz: 0, stun: 0, tk: 0, trk: 0, act: 0, actT: 0, want: null, has: 0 }); if (p.team !== team) continue;
    const dx = p.x - x, dz = p.z, d = Math.hypot(dx, dz) || 1; if (d < 5) { p.x = clamp(x + dx / d * 5, -STREET.L + 1, STREET.L - 1); p.z = clamp(dz / d * 5, -STREET.W + 1, STREET.W - 1); if ((p.x - x) * dir > -3) p.x = x - dir * 5; }
  }
  m.ph = 'cd'; m.ct = 1.2; m.emit('far', by);
}

/** Ohne Schiedsrichter: Wer nur den Gegner trifft, liegt selbst länger am Boden als er. */
export function stumble(p) { p.tk = 0; p.stun = 1.25; p.act = ACT.FALL; p.actT = 1.25; p.kcd = 1; }

export const won = m => Math.max(...m.sc) >= TARGET;
/** Rechnung auf dem richtigen Platz ausführen und danach den vorherigen wieder einstellen, auch bei Fehlern. */
export function onField(m, f) { if (!m.field) return f(); const old = useField(m.field); try { return f(); } finally { useField(old); } }
