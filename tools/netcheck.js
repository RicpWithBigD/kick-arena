// Misst den Online-Modus über künstlich schlechte Leitungen: node tools/netcheck.js [Sekunden]
// Echter Server und echte Spiel-Logik des Browsers, dazwischen eine Leitung mit Verzögerung, Schwankung und Aussetzern.
// Paketverlust zeigt sich bei WebSockets als Stillstand mit anschließendem Schwall, genau das wird nachgestellt.
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.js';
import { Game } from '../client/game.js';
import { emptyInput } from '../shared/player.js';
import { createMatch, stepMatch, setInput, queueInput } from '../shared/match.js';
import { TICK, wrap, createRng } from '../shared/core.js';

const wait = ms => new Promise(r => setTimeout(r, ms));

/** Leitung mit { rtt, jitter, loss }. Angaben in ms bzw. Anteil. */
export async function badLine(port, line) {
  const socks = new Set(), rng = createRng(7), state = { ...line, dead: false };
  const pipe = (a, b) => {
    let free = 0; const queue = []; let timer = null;
    const flush = () => { timer = null; const now = performance.now(); while (queue.length && queue[0][0] <= now) { const d = queue.shift()[1]; if (!state.dead && !b.destroyed) b.write(d); } if (queue.length) timer = setTimeout(flush, Math.max(1, queue[0][0] - performance.now())); };
    a.on('data', d => { const stall = rng() < state.loss ? 200 + state.rtt : 0; free = Math.max(free, performance.now() + state.rtt / 2 + rng() * state.jitter + stall); queue.push([free, d]); timer ??= setTimeout(flush, Math.max(1, free - performance.now())); });
    a.on('error', () => {}); a.on('close', () => { if (!state.dead) b.destroy(); socks.delete(a); });
  };
  const server = net.createServer({ noDelay: true }, c => { const s = net.connect({ port, host: '127.0.0.1', noDelay: true }); socks.add(c); socks.add(s); pipe(c, s); pipe(s, c); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { port: server.address().port, state, close() { for (const s of socks) s.destroy(); server.close(); } };
}

export async function measure(line, seconds = 15) {
  const app = createApp({ countdownMs: 50 }); await new Promise(r => app.http.listen(0, '127.0.0.1', r));
  const link = await badLine(app.http.address().port, line), games = [];
  const join = i => new Promise(ok => {
    const ws = new WebSocket('ws://127.0.0.1:' + link.port), c = { goals: 0 }, send = (k, d) => { if (ws.readyState === 1) ws.send(JSON.stringify({ k, d })); };
    ws.on('open', () => send('hello', {})); ws.on('error', () => {});
    ws.on('message', d => { const m = JSON.parse(d); if (m.k === 'hi') send('seek', { mode: '1', name: 'P' + i }); else if (m.k === 'seek') { if (m.d.st === 'found' && !m.d.me) send('accept', { id: m.d.id, yes: 1 }); } else if (m.k === 'start') { c.game = new Game({ roster: m.d.roster, me: m.d.me, mode: 'match', solo: false, send }); ok(c); } else if (m.k === 'st') c.game?.receive(m.d, m.me); });
    c.ws = ws; games.push(c);
  });
  await Promise.all([join(0), join(1)]);
  const match = [...app.rooms.rooms.values()][0].match, out = { frames: 0, frozen: 0, jumps: 0, worst: 0, queue: [], goals: 0, seen: 0 };
  while (match.ph !== 'play') await wait(10);
  let last = performance.now(), phase = match.ph; const t0 = last, prev = new Map();
  while (performance.now() - t0 < seconds * 1000) {
    await wait(8); const now = performance.now(), dt = (now - last) / 1000; last = now;
    if (match.ph === 'goal' && phase !== 'goal') out.goals += 2; phase = match.ph;
    for (const [i, c] of games.entries()) {
      const step = Math.floor((now - t0) / 550) + i * 3, a = step * 2.4, input = { ...emptyInput(), x: Math.sin(a), z: Math.cos(a), s: step % 3 ? 1 : 0 };
      const v = c.game.update(dt, () => input); if (!v) continue;
      for (const e of c.game.events) if (e[0] === 'goal') out.seen++;
      if (v.ph !== 'play' || match.ph !== 'play') { prev.delete(c); continue; }
      const me = v.p[c.game.me], old = prev.get(c), t = c.game.time ?? performance.now() / 1000 + c.game.clock - 0.1; prev.set(c, { x: me.x, z: me.z });
      out.frames++; if (t - c.game.buf[c.game.buf.length - 1].ts > 0.12) out.frozen++;
      if (old) { const jump = Math.hypot(me.x - old.x, me.z - old.z) - 11 * dt; if (jump > 0.12) out.jumps++; out.worst = Math.max(out.worst, jump); }
      out.queue.push(match.p[c.game.me].queue.length);
    }
  }
  for (const c of games) c.ws.terminate(); link.close(); await app.close();
  const q = out.queue.sort((a, b) => a - b);
  return { eingefroren: +(out.frozen / out.frames * 100).toFixed(1), ruckler: out.jumps, sprungMax: +Math.max(0, out.worst).toFixed(2), wartezeitMs: Math.round(q.reduce((s, v) => s + v, 0) / q.length * TICK * 1000), tore: `${out.seen}/${out.goals}` };
}

/** Grätsche gegen einen dribbelnden Gegner. delay: wie alt das Bild ist, das der Verteidiger sieht. */
export function tackleRate(delay, comp = true, n = 200) {
  let won = 0, foul = 0, tried = 0;
  for (let s = 0; s < n; s++) {
    const m = createMatch({ roster: [{ team: 0, name: 'V' }, { team: 1, name: 'S' }], seed: s + 1 }), r = createRng(s + 99); while (m.ph !== 'play') stepMatch(m);
    const [d, a] = m.p, side = r() < 0.5 ? -1 : 1, slope = (r() - 0.5) * 0.9; Object.assign(a, { x: 8, z: -side * 5, ry: side > 0 ? 0 : Math.PI }); Object.assign(d, { x: 3 + r() * 2, z: -side + (r() - 0.5) * 2 }); Object.assign(m.b, { x: a.x, z: a.z + side * 0.7, vx: 0, vz: 0 });
    const seen = []; let t = 0, n1 = 0, hit = '';
    for (let k = 0; k < 150 && !hit && m.ph === 'play'; k++) {
      seen.push({ x: m.b.x, z: m.b.z, vx: m.b.vx, vz: m.b.vz, time: m.time }); const v = seen[Math.max(0, seen.length - 1 - Math.round(delay / TICK))];
      setInput(m, 1, { x: slope - 0.35, z: side, s: 1 });
      const dx = v.x + v.vx * 0.12 - d.x, dz = v.z + v.vz * 0.12 - d.z, dist = Math.hypot(dx, dz) || 1; if (!t && dist < 2.1 && Math.abs(wrap(Math.atan2(dx, dz) - d.ry)) < 0.35) t = 1;
      queueInput(m, 0, [{ n: ++n1, x: dx / dist, z: dz / dist, s: 1, t, vt: comp ? v.time : 0 }]); stepMatch(m);
      for (const e of m.events.splice(0)) if (e[0] === 'foul') hit = 'foul'; else if (e[0] === 'tackle' && e[1] === 0 && !hit) hit = 'won';
      if (m.ph === 'foul') hit = 'foul';
    }
    if (t) tried++; if (hit === 'won') won++; if (hit === 'foul') foul++;
  }
  return { ballgewinn: Math.round(won / tried * 100), foul: Math.round(foul / tried * 100), versuche: tried };      // nur echte Grätschen zählen, nicht das Anlaufen
}

export const LINES = { 'gut (30 ms)': { rtt: 30, jitter: 8, loss: 0 }, 'WLAN (80 ms, 1 %)': { rtt: 80, jitter: 30, loss: 0.01 }, 'Mobilfunk (140 ms, 3 %)': { rtt: 140, jitter: 60, loss: 0.03 }, 'sehr schlecht (240 ms, 6 %)': { rtt: 240, jitter: 100, loss: 0.06 } };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const seconds = +process.argv[2] || 20, names = Object.keys(LINES), res = await Promise.all(names.map(n => measure(LINES[n], seconds)));
  console.table(Object.fromEntries(names.map((n, i) => [n, res[i]])));
  console.table(Object.fromEntries([0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3].map(d => { const o = tackleRate(d, false), w = tackleRate(d, true); return [`Bildalter ${d * 1000} ms`, { 'ohne Ausgleich %': o.ballgewinn, 'Fouls ohne %': o.foul, 'mit Ausgleich %': w.ballgewinn, 'Fouls mit %': w.foul }]; })));
  process.exit(0);
}
