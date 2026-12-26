// Misst Ballphysik, Torquoten und Spielverlauf: node tools/physics.js [Matches je Modus]
import { createMatch, stepMatch } from '../shared/match.js';
import { L, GW, TICK, BR } from '../shared/core.js';
import { createBall, flyBall, ballSpeed, solveShot } from '../shared/ball.js';
import { strike } from '../shared/kick.js';

const f = (v, n = 2) => v.toFixed(n);
/** Ball bis zum Stillstand oder tMax rechnen. */
export function roll(start, tMax = 20, dt = TICK) { const b = Object.assign(createBall(), start); let t = 0, top = b.y; while (t < tMax && (ballSpeed(b) > 0.01 || b.y > BR + 0.01)) { flyBall(b, dt); top = Math.max(top, b.y); t += dt; } return { ...b, t, top }; }

/** Szenen aus echten Bot-Matches: Schüsse, ihre Entfernung und ihr Ausgang. */
export function shots(size, count, level = 1, seed = 5000) {
  const list = [], m0 = { ms: 0, n: 0, goals: 0, pass: 0, passOk: 0, block: 0, tacklePos: 0, dist: [] };
  for (let k = 0; k < count; k++) {
    const m = createMatch({ roster: [...Array(size * 2)].map((_, i) => ({ peer: 'b' + i, name: 'B', team: i < size ? 0 : 1, bot: 1 })), seed: seed + k, level }); let open = null, sent = null, n = 0; const t0 = performance.now();
    while (m.ph !== 'end' && n++ < 60 * 1200) {
      stepMatch(m);
      for (const [e, who] of m.events) {
        if (e === 'shot') { if (open) list.push(open); const p = m.p[who]; open = { d: Math.hypot((p.team ? -L : L) - p.x, p.z), out: 'miss', team: p.team }; }
        else if (open && ['goal', 'save', 'catch', 'block', 'post'].includes(e)) { if (open.out === 'miss' || e === 'goal') open.out = e; if (e === 'goal') { list.push(open); open = null; } }
        if (e === 'pass' && who >= 0) { m0.pass++; sent = { team: m.p[who].team, who, t: m.time }; }
        if (e === 'goal') m0.goals++;
      }
      m.events.length = 0;
      if (sent && m.b.own >= 0 && m.b.own !== sent.who) { if (m.p[m.b.own].team === sent.team) m0.passOk++; sent = null; } else if (sent && m.time - sent.t > 4) sent = null;
    }
    if (open) list.push(open); m0.ms += performance.now() - t0; m0.n += n;
  }
  return { list, ...m0 };
}

if (process.argv[1]?.endsWith('physics.js')) {
  const N = +process.argv[2] || 12;
  for (const v of [8, 15, 22]) { const r = roll({ vx: v, wz: -v / 0.11 }); console.log(`Rollen ${v} m/s: ${f(r.x, 1)} m in ${f(r.t, 1)} s`); }
  { const r = roll({ vx: 15 }, 0.5); console.log(`Rutschen → Rollen: nach 0,5 s ${f(r.vx, 1)} m/s, Rollen erreicht: ${Math.abs(r.vx + r.wz * 0.11) < 0.3}`); }
  { const b = Object.assign(createBall(), { y: 2 + BR }); let up = false, h = 0; for (let k = 0; k < 200; k++) { const v = flyBall(b, TICK); if (v) { if (up) break; up = true; } else if (up) h = Math.max(h, b.y - BR); } console.log(`Fall aus 2 m: springt ${f(h)} m hoch`); }
  for (const side of [0, 50, 76]) { const b = Object.assign(createBall(), { x: 0 }), hit = strike(side, 0), aim = solveShot({ ...b }, 24, 1.2, 0, 25, hit), s = Math.sin(aim.yaw), c = Math.cos(aim.yaw); Object.assign(b, { vx: 25 * s, vy: aim.vy, vz: 25 * c }, hit(s, c)); let far = 0; while (b.x < 24) { flyBall(b, TICK / 3); far = Math.max(far, Math.abs(b.z)); } console.log(`Effet ${side} rad/s auf 24 m: größter Bogen ${f(far)} m, Ankunft z ${f(b.z)} y ${f(b.y)}, Tempo ${f(ballSpeed(b), 1)}`); }
  for (const size of [1, 2]) {
    const r = shots(size, N), c = k => r.list.filter(s => s.out === k).length, band = (a, b) => { const l = r.list.filter(s => s.d >= a && s.d < b); return `${a}-${b} m ${l.length ? Math.round(l.filter(s => s.out === 'goal').length / l.length * 100) : 0} % von ${l.length}`; };
    console.log(`${size}v${size}: Tore ${f(r.goals / N, 1)} Schüsse ${f(r.list.length / N, 1)} Quote ${Math.round(c('goal') / r.list.length * 100)} % | gehalten ${c('save')}+${c('catch')} geblockt ${c('block')} Pfosten ${c('post')} vorbei ${c('miss')} | ${band(0, 8)} · ${band(8, 14)} · ${band(14, 40)} | Pässe ${f(r.pass / N, 1)} angekommen ${Math.round(r.passOk / Math.max(1, r.pass) * 100)} % | ${f(r.ms / r.n * 1000, 0)} µs je Schritt`);
  }
}
