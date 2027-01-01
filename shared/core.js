// Gemeinsame Konstanten und Rechenhilfen für Server, Browser und Tests.
// Koordinaten: x = Längsrichtung (Tore bei ±L), z = Breite, y = Höhe. Einheit: Meter / Sekunden.
export let L = 30, W = 18;            // halbe Spielfeldlänge / -breite
export let GW = 3.6, GH = 2.4;      // halbe Torbreite / Torhöhe
export let GD = 2.2;                  // Tortiefe
/** Maße des Platzes, auf dem gerade gerechnet wird. Straßenfußball stellt sie für die Dauer eines Rechenschritts um (onField in street.js), der Browser für ein ganzes Match. */
export const FULL = { L, W, GW, GH, GD };
let field = FULL;
export function useField(f = FULL) { const old = field; field = f; ({ L, W, GW, GH, GD } = f); return old; }
export const BR = 0.24;               // Ballradius (leicht vergrößert, damit gut sichtbar)
export const POST = 0.1;              // Pfostenradius
export const TICK = 1 / 60;
export const GRAVITY = 12;           // etwas mehr als in echt (9,81): hält den Ball auf dem kleinen Platz im Spiel

export const clamp = (v, a, b) => Math.min(b, Math.max(a, +v || 0));
export const wrap = a => ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
export const lerp = (a, b, t) => a + (b - a) * t;

/** Reproduzierbarer Zufall: gleicher Startwert ergibt das gleiche Match (wichtig für Tests). */
export function createRng(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return next;
}

/** Angriffsrichtung. Im Freistoß-Duell schießen beide auf dasselbe Tor. */
export const attackDir = (m, p) => m.duel ? 1 : p.team ? -1 : 1;

/** 1, wenn kein Gegner von `team` näher als r an der Strecke a→b steht. */
export function laneClear(players, a, b, team, r) {
  const vx = b.x - a.x, vz = b.z - a.z, len = vx * vx + vz * vz || 1;
  return !players.some(o => {
    if (o.team === team || o.off) return false;
    const t = clamp(((o.x - a.x) * vx + (o.z - a.z) * vz) / len, 0, 1);
    return Math.hypot(a.x + vx * t - o.x, a.z + vz * t - o.z) < r;
  });
}

/** Aktionen, die der Client als Animation darstellt. */
export const ACT = { NONE: 0, SHOOT: 3, PASS: 4, TACKLE: 5, CHEER: 6, FALL: 7, TRICK: 8, HEADER: 9, SAD: 15,
  JOY_ARMS: 16, JOY_POINT: 17, SLIDE: 18, HUG: 19, GLOOM: 20, STEPOVER: 21, FLICK: 22, CHILL: 23, LASSO: 24, DRUM: 25, GROOVE: 26, LEAP: 27, CLAP: 28, CHEST: 29, THIGH: 30, FEINT: 31, INOUT: 32, DRAG: 33, CHIP: 34,
  REF_CARD: 10, REF_WHISTLE: 11, REF_WARN: 12, REF_POINT: 13, REF_POCKET: 14 };
export const GK = { IDLE: 0, STEP: 1, DIVE: 2, JUMP: 3, HOLD: 4, DOWN: 5, CELEBRATE: 6, GETUP: 7, SAD: 8, CLUTCH: 9, BLOCK: 10 };      // CLUTCH: liegt mit dem Ball im Arm, BLOCK: wehrt im Stehen ab
