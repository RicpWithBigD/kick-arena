// Künstliche Spieler für die Trainingsübungen: für Tests und zum Festlegen der Medaillen. Sie geben Eingaben wie ein Mensch, mit Reaktionszeit und Zielfehler.
import { L, clamp } from '../shared/core.js';
import { createMatch, setInput, stepMatch, snapshot } from '../shared/match.js';
import { powerFor } from '../shared/kick.js';
import { ZONES, drillOf, drillRoster, createTape } from '../shared/training.js';
import { createRng } from '../shared/core.js';

/** Können: Reaktion in Sekunden, Zielfehler in Metern am Tor, Lauftempo, Vorhersage als Torwart */
export const SKILLS = { schwach: { rt: 1, aim: 1.1, pace: 0.6, read: 0.5 }, mittel: { rt: 0.6, aim: 0.6, pace: 0.85, read: 0.32 }, stark: { rt: 0.35, aim: 0.3, pace: 1, read: 0.2 } };

export function playDrill(id, seed, skill, { ticks = 60 * 200, open } = {}) {
  const def = drillOf(id), m = createMatch({ roster: drillRoster(def, { name: 'Test' }, open), mode: 'train', drill: def, open, seed }), tape = createTape(), r = createRng(seed ^ 0x5bd1e995), s = { ...skill, r, i: { x: 0, z: 0, s: 0, sh: 0, p: 0, t: 0, k: 0, rq: 0 }, n: -1, wait: 0 };
  let n = 0; const ev = []; for (; n < ticks && m.ph !== 'end'; n++) { think(m, s, n); setInput(m, 0, tape.put({ ...s.i })); stepMatch(m); if (n % 30 === 0 || m.ph === 'end') ev.push(...snapshot(m).ev); }
  return { m, d: m.drill, pts: m.drill.pts, ticks: n, tape: tape.text(), ev };
}

function think(m, s, tick) {
  const d = m.drill, { def } = d, me = m.p[0], b = m.b, i = s.i, now = tick / 60, g = m.g[1], key = `${d.n}`; i.x = i.z = i.s = 0; i.m = 1;
  if (m.ph === 'cd') return; if (s.n !== key) { s.n = key; s.at = now; s.err = [s.r.gauss() * s.aim, s.r.gauss() * s.aim * 0.5]; s.side = s.r() < 0.5 ? -1 : 1; s.done = 0; s.dived = 0; }
  const go = (x, z, k = 1) => { const dx = x - me.x, dz = z - me.z, l = Math.hypot(dx, dz) || 1; i.x = dx / l * k; i.z = dz / l * k; }, since = now - s.at;
  if (def.kind === 'save') {
    const fly = b.vx > 5 && b.own < 0; if (!fly) { s.saw = 0; if (Math.abs(g.z) > 0.2) i.z = -Math.sign(g.z) * 0.7; return; }
    s.saw ||= now; if (now - s.saw < s.rt * 0.6) return; const t = (L - 0.6 - b.x) / b.vx, z = b.z + b.vz * t + s.err[0] * s.read, y = b.y + b.vy * t - 6 * t * t, need = z - g.z;
    if (Math.abs(need) < 0.3) return; if (Math.abs(need) / 4.6 < t) { i.z = Math.sign(need); return; }
    i.z = Math.sign(need); i.x = y > 1.1 ? -1 : y < 0.6 ? 1 : 0; if (!s.dived && t < 0.45) { s.dived = 1; i.sh++; } return;
  }
  if (def.kind === 'run') {
    const q = d.gates[d.gate]; if (!q) { if (m.shot && m.time - m.shot.t < 0.6) return; if (b.own === 0 || Math.hypot(b.x - me.x, b.z - me.z) < 1.3) { go(L, 0); if (Math.cos(me.ry - Math.PI / 2) > 0.6 && since > 0.1 && (!s.fired || now - s.fired > 1.2)) { s.fired = now; i.sh++; Object.assign(i, { tx: L, tz: s.err[0], ty: 0.8, pw: 0.55 }); } } else go(b.x, b.z); return; }
    const mx = (q[0] + q[2]) / 2, mz = (q[1] + q[3]) / 2, far = Math.hypot(b.x - me.x, b.z - me.z) > 1.1; if (far) return go(b.x, b.z, s.pace);
    const pq = d.gates[d.gate - 1], fx = pq ? (pq[0] + pq[2]) / 2 : def.from[0], fz = pq ? (pq[1] + pq[3]) / 2 : def.from[1] * d.flip, lx = mx - fx, lz = mz - fz, ll = Math.hypot(lx, lz) || 1;      // erst abdrehen, wenn der Ball durch das Tor ist
    const near = Math.hypot(mx - me.x, mz - me.z); if (Math.hypot(mx + lx / ll * 0.8 - me.x, mz + lz / ll * 0.8 - me.z) < 0.5) s.back = now + 1.5; const o = now < (s.back || 0) ? -1.6 : 0.8; go(mx + lx / ll * o, mz + lz / ll * o, s.pace * (near < 2 ? 0.85 : 1)); return;      // vorbei: noch einmal anlaufen
  }
  if (d.st !== 'go' || since < s.rt + 0.5) return;
  const near = Math.hypot(b.x - me.x, b.z - me.z);
  if (def.kind === 'gate' || def.kind === 'mate') {
    const q = def.kind === 'mate' ? m.p[d.q] : null, [a, c, e, f] = q ? [q.x, q.z, q.x, q.z] : d.gates[0]; let tx = (a + e) / 2, tz = (c + f) / 2; if (!s.done && b.own === 0) {
      if (def.runs) { const T = 1, zz = q.z + q.vz * T * 0.85, clear = def.wall.every(([wx, wz]) => { const k = (wx - b.x) / (q.x - b.x); return Math.abs(b.z + (zz - b.z) * k - wz) > 0.75; }); if (!clear && since < 6) return; }
      s.done = 1; i.p++; Object.assign(i, { tx, tz: tz + s.err[0] * 0.5, ty: 0, pw: 0, pp: clamp(powerFor(Math.hypot(tx - b.x, tz - b.z), false) + s.err[1] * 0.16, 0, 1) }); } return;
  }
  if (s.done) return; if (near > 1.4 && m.ph === 'play') return go(b.x, b.z); s.done = 1;
  if (!g.off && def.kind === 'shot') s.side = Math.sign((b.z + (g.z - b.z) * (L - b.x) / Math.max(1, g.x - b.x)) * -1) || s.side;      // Lücke neben dem Torwart
  const z = d.on >= 0 ? ZONES[d.on] : [s.side * (def.kind === 'pen' ? 2.7 : 2.95), def.kind === 'free' ? 1.7 : 0.8]; i.sh++; Object.assign(i, { tx: L, tz: z[0] + s.err[0] * (def.kind === 'pen' ? 0.6 : 1), ty: clamp(z[1] + s.err[1], 0.2, 2.6), pw: def.kind === 'free' ? 0.62 : 0.8, fs: def.kind === 'free' || (def.keeper && def.kind === 'shot') ? -s.side : 0 });
}

/** Übersicht: node tools/drillbots.js [Durchläufe] */
if (process.argv[1]?.endsWith('drillbots.js')) {
  const { DRILLS, medalOf, MEDALS } = await import('../shared/training.js'), N = +process.argv[2] || 20, only = process.argv[3];
  for (const d of DRILLS) { if (only && d.id !== only) continue; const out = []; let ms = 0, tk = 0, size = 0;
    for (const [name, s] of Object.entries(SKILLS)) { const l = [], med = [0, 0, 0, 0]; for (let k = 0; k < N; k++) { const t = performance.now(), r = playDrill(d.id, 1000 + k * 77, s); ms += performance.now() - t; tk += r.ticks; size = Math.max(size, r.tape.length); l.push(r.pts); med[medalOf(d, r.pts)]++; if (r.m.ph !== 'end') console.log('endet nicht', d.id, k); if (process.argv[4]) console.log(r.d.last, r.ev.filter(e => e[0] === 'drill').map(e => e[2] + ':' + e[3]).join(' ')); } l.sort((a, b) => a - b); out.push(`${name} ${l[0]}/${l[N >> 1]}/${l[N - 1]} [${med}]`); }
    console.log(d.id.padEnd(8), d.medals.join('/').padEnd(16), out.join('  '), `${(tk / N / 180).toFixed(0)} s, ${(ms / N / 3).toFixed(0)} ms, ${size} Zeichen`); }
}
