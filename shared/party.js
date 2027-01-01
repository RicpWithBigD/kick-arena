// Auftritte nach Toren und beim Abpfiff: Wer läuft wohin, wer jubelt, wer ist enttäuscht?
// Rechnet der Server wie jede andere Bewegung, deshalb sehen alle dasselbe. Gespielt wird in dieser Zeit nicht,
// und der Anstoß stellt danach alle neu auf: Auf das Spiel selbst hat nichts davon Einfluss.
import { L, W, ACT, GK, BR, clamp, wrap } from './core.js';
import { stepPlayer, emptyInput } from './player.js';

/** Besondere Tore, Reihenfolge ist Teil des Netzwerkformats (vierter Wert im Ereignis „goal“, dazu 10 × Entfernung in m). */
export const GOALS = ['', 'Golden Goal', 'Freistoß', 'Elfmeter', 'Kopfball', 'Fernschuss', 'Hammer', 'Innenpfosten', 'Kurz vor Schluss'];
export const LONG = 9.8, SHORT = 7.2;                         // Dauer der Torszene in s: Jedes Tor wird wiederholt, besondere aus zwei Blickwinkeln

/** Was war an diesem Tor besonders? 0 = nichts, dann ist die Wiederholung kürzer. */
export function rate(m, by, team) {
  const s = m.shot, fresh = s && s.by === by && m.time - s.t < 3.5, lead = Math.abs(m.sc[0] - m.sc[1]);
  if (m.ot) return 1;
  if (fresh && s.set) return s.set === 2 ? 3 : 2;
  if (fresh && s.head) return 4;
  if (fresh && s.d > 16) return 5;
  if (fresh && s.v > 27) return 6;
  if (m.wood !== undefined && m.time - m.wood < 1.2) return 7;
  return m.tl < 30 && lead < 2 ? 8 : 0;
}

/** Wer feiert? Der Schütze, bei einem Eigentor der nächste Gegenspieler. */
function pickHero(m, team, by) {
  if (m.p[by]?.team === team && !m.p[by].off) return by;
  let best = -1, d = 1e9; m.p.forEach((p, j) => { const e = Math.hypot(p.x - m.b.x, p.z - m.b.z); if (p.team === team && !p.off && e < d) { d = e; best = j; } }); return best;
}

/** Torjubel. go: Bewegung beim Laufen, pace: Tempo (0 bis 1), run: Dauer des Laufs in s, end: Auftritt im Stehen, mates: was die Mitspieler dazu machen, wave: läuft Schlangenlinien.
 *  Reihenfolge egal, der Server lost aus und nimmt jeden einmal, bevor sich einer wiederholt. */
export const JOYS = {
  chill: { go: 0, pace: 0.24, run: 0.9, end: ACT.CHILL, mates: ACT.CLAP },                        // bleibt ganz gelassen: Staub von der Schulter, Schulterzucken
  meme: { go: ACT.LASSO, pace: 1, run: 2, end: ACT.DRUM, mates: ACT.CHEER, wave: 1 },             // Schlangenlinien mit Lassoarm, dann Trommelwirbel und Explosion
  tanz: { go: ACT.JOY_POINT, pace: 0.75, run: 0.95, end: ACT.GROOVE, mates: ACT.GROOVE },         // Seitschritte, Twist, Arme im Wechsel, der Mitspieler tanzt mit
  klassik: { go: ACT.JOY_ARMS, pace: 1, run: 1.5, end: ACT.LEAP, mates: ACT.CHEER },              // Lauf mit ausgebreiteten Armen, Sprung mit Faust, Brust klopfen
  rutsch: { go: ACT.JOY_POINT, pace: 1, run: 1.35, slide: 1, mates: ACT.CHEER },
  team: { go: ACT.JOY_ARMS, pace: 1, run: 1.5, end: ACT.CHEER, hug: 1 },
};
/** Nächster Jubel: gemischter Stapel, beim Nachlegen nie derselbe zweimal hintereinander. */
function draw(m) {
  if (!m.joys?.length) { const l = Object.keys(JOYS); for (let i = l.length - 1; i > 0; i--) { const k = Math.floor(m.rng() * (i + 1)); [l[i], l[k]] = [l[k], l[i]]; } if (l[l.length - 1] === m.joy) l.unshift(l.pop()); m.joys = l; }
  return m.joy = m.joys.pop();
}

/** show: Der Schütze hat einen eigenen Jubel gewählt. Dann läuft er kurz, bleibt stehen und zeigt ihn, statt zu rutschen oder umarmt zu werden. */
export function startParty(m, team, by) {
  const dir = team ? -1 : 1, hero = pickHero(m, team, by), h = m.p[hero];
  // Zum Jubeln geht es Richtung Eckfahne auf der eigenen Seite. Wer dort schon steht, läuft an der Seitenlinie zurück.
  let x = dir * (L - 9), z = (h && h.z < 0 ? -1 : 1) * (W - 6.5); if (h && Math.hypot(h.x - x, h.z - z) < 7) x -= dir * 14;
  const show = h?.show ? 1 : 0, mate = m.p.some((p, j) => j !== hero && p.team === team && !p.off), name = show ? '' : draw(m), joy = JOYS[name] || { go: ACT.JOY_POINT, pace: 1, run: 1.5, end: ACT.CHEER, mates: ACT.CHEER };
  m.party = { team, hero, t: 0, name, joy, x, z, run: joy.hug && mate ? 0.95 : joy.run };      // zu zweit bleibt Zeit für die Umarmung
  m.p.forEach(p => { p.act = p.team === team ? ACT.CHEER : ACT.SAD; p.actT = 99; p.has = 0; });
  m.g.forEach(g => { g.hold = 0; const air = g.act === GK.DIVE || g.act === GK.DOWN; g.act = g.t === team ? GK.CELEBRATE : air ? GK.DOWN : GK.SAD; g.tm = 9; });
}

const turn = (p, x, z, dt) => { p.ry = wrap(p.ry + wrap(Math.atan2(x - p.x, z - p.z) - p.ry) * Math.min(1, dt * 9)); };
/** Mit der normalen Laufbewegung steuern. Ausdauer erholt sich wie im Stand. */
function run(p, x, z, k, dt, sprint = 0) {
  const st = clamp(p.st + dt / 7, 0, 1), dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1;
  stepPlayer(p, { ...emptyInput(), x: dx / d * k, z: dz / d * k, s: sprint }, dt); p.st = st; p.act = 0;
}
function stand(p, dt) { stepPlayer(p, emptyInput(), dt, true); }

export function stepParty(m, dt) {
  const s = m.party, h = m.p[s.hero]; s.t += dt;
  m.p.forEach((p, j) => {
    if (p.off) return; const n = m.p.slice(0, j).filter(q => q.team === p.team).length;
    if (p.team !== s.team) {                                  // Verlierer: erst stehen und hadern, dann mit hängendem Kopf zurück
      const x = (p.team ? 1 : -1) * (n ? 13 : 8), z = n ? -5 : 5; if (s.t < 2.7 + n * 0.5 || Math.hypot(p.x - x, p.z - z) < 1) { stand(p, dt); p.act = ACT.SAD; } else { run(p, x, z, 0.27, dt); p.act = ACT.GLOOM; }
      return;
    }
    if (j === s.hero) return leader(p, s, dt);
    // Mitspieler: hinlaufen und umarmen. Beim Knierutscher bleibt er daneben stehen und jubelt.
    const dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz) || 1, gap = s.joy.hug ? HUG : 1.7;
    if (d > gap + 0.25) { run(p, h.x - dx / d * gap, h.z - dz / d * gap, 1, dt, d > 3 ? 1 : 0); p.act = d > 3 ? ACT.JOY_ARMS : 0; return; }
    stand(p, dt); if (!s.hug) turn(p, h.x, h.z, dt); if (fast(p)) { p.act = 0; return; } if (!s.joy.hug || !s.stop) { p.act = !s.stop && s.joy.mates === ACT.GROOVE ? ACT.CLAP : s.joy.mates || ACT.CHEER; return; }
    const [ux, uz] = s.hug ??= [dx / d, dz / d], k = Math.min(1, dt * 7);      // Richtung einmal festlegen, leicht versetzt: Köpfe liegen nebeneinander
    p.x += (h.x - ux * HUG + uz * SIDE - p.x) * k; p.z += (h.z - uz * HUG - ux * SIDE - p.z) * k; p.vx = p.vz = 0; turn(p, p.x + ux, p.z + uz, dt); turn(h, h.x - ux, h.z - uz, dt); p.act = h.act = ACT.HUG;
  });
  m.g.forEach(g => {
    g.y = Math.max(0, g.y - 3 * dt); if (g.t === s.team) return;
    if (g.act === GK.DOWN && s.t > 1.7) { g.act = GK.GETUP; g.tm = 0.34; } else if (g.act === GK.GETUP && (g.tm -= dt) <= 0) g.act = GK.SAD;
  });
}

const HUG = 0.4, SIDE = 0.17, fast = p => Math.hypot(p.vx, p.vz) > 0.9;      // fast: läuft noch aus, erst danach beginnt der Auftritt im Stehen
function leader(p, s, dt) {
  if (s.slide) {                                              // auf den Knien ausrutschen: gleichmäßig langsamer werden
    const v = Math.hypot(p.vx, p.vz), n = Math.max(0, v - 6.2 * dt), k = v ? n / v : 0; p.vx *= k; p.vz *= k; p.x = clamp(p.x + p.vx * dt, -L + 0.8, L - 0.8); p.z = clamp(p.z + p.vz * dt, -W + 0.8, W - 0.8); p.st = clamp(p.st + dt / 7, 0, 1); p.act = ACT.SLIDE; return;
  }
  const d = Math.hypot(s.x - p.x, s.z - p.z), J = s.joy, free = p.stun <= 0 && p.tk <= 0 && p.trk <= 0;
  if (!s.stop && s.t < s.run && d > 1.2) {
    const w = J.wave ? Math.sin(s.t * 5.2) * 0.75 : 0, dx = (s.x - p.x) / d, dz = (s.z - p.z) / d;      // Schlangenlinie quer zur Laufrichtung
    run(p, p.x + dx - dz * w, p.z + dz + dx * w, J.pace, dt, J.slide); p.act = s.t < 0.18 || !free ? 0 : J.go; return;
  }
  if (!s.stop) { s.stop = 1; if (J.slide && Math.hypot(p.vx, p.vz) > 5) { s.slide = 1; p.act = ACT.SLIDE; return; } }
  stand(p, dt); if (p.act !== ACT.HUG) p.act = fast(p) || !free ? 0 : J.end || ACT.CHEER;
}

/** Abpfiff: Sieger jubeln, Verlierer sind enttäuscht. Danach steht die Simulation, die Bewegungen laufen im Browser weiter. */
export function finale(m) {
  const win = m.sc[0] > m.sc[1] ? 0 : 1, d = m.duel; m.b.own = -1;
  if (d) m.p.forEach(p => { const w = p.team === win; Object.assign(p, { off: 0, x: L - (w ? 6 : 9), z: w ? 0.8 : -2.4, ry: w ? 0.5 : -0.4, stun: 0 }); });
  if (d) { m.g[1].off = 1; Object.assign(m.b, { x: L - 8, y: BR, z: 4, vx: 0, vy: 0, vz: 0 }); }
  m.p.forEach(p => { p.vx = p.vz = 0; if (!p.off) { p.act = p.team === win ? ACT.CHEER : ACT.SAD; p.actT = 99; } });
  m.g.forEach(g => { g.hold = 0; g.y = 0; g.act = g.t === win ? GK.CELEBRATE : GK.SAD; });
}
