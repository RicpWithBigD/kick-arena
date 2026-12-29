// Lasttest: node tools/loadtest.js [Matches] [Sekunden] [Adresse]
// Ohne Adresse startet ein eigener Serverprozess. Halb 1 gegen 1, halb 2 gegen 2, alle Spieler senden 60 Eingaben pro Sekunde.
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';

const matches = +process.argv[2] || 4, seconds = +process.argv[3] || 20, target = process.argv[4];
const wait = ms => new Promise(r => setTimeout(r, ms));
let nr = 0, url = target?.replace(/^http/, 'ws').replace(/\/$/, ''), child = null;
if (!url) {
  const port = 8100 + process.pid % 800; url = 'ws://127.0.0.1:' + port;
  child = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: port, HOST: '127.0.0.1', MAX_PER_IP: '1000', TRUST_PROXY: '1' }, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(url.replace('ws', 'http') + '/health')).ok) break; } catch { /* startet noch */ } await wait(100); }
}

process.on('exit', () => child?.kill());
const players = [];
async function player(join) {
  const p = { n: 0, st: 0, bytes: 0, gaps: [], rtt: [], last: 0, code: '' }, ws = p.ws = new WebSocket(url, { headers: { 'x-real-ip': `7.7.${++nr >> 8}.${nr & 255}` } }), send = p.send = (k, d) => ws.readyState === 1 && ws.send(JSON.stringify({ k, d }));
  ws.on('open', () => send('hello', {})); ws.on('error', e => { p.error = e.message; }); ws.on('close', c => { p.closed = c; });
  ws.on('message', d => {
    p.bytes += d.length; const m = JSON.parse(d);
    if (m.k === 'hi') { p.hi = 1; send('join', join); } else if (m.k === 'lobby') p.lobby = m.d; else if (m.k === 'start') p.start = m.d; else if (m.k === 'pong') p.rtt.push(performance.now() - m.d.t);
    else if (m.k === 'st') { const now = performance.now(); if (p.last) p.gaps.push(now - p.last); p.last = now; p.st++; }
  });
  players.push(p); for (let i = 0; i < 500 && !p.lobby && !p.closed; i++) await wait(20);
  if (!p.lobby) throw new Error('Beitritt gescheitert: ' + (p.error || p.closed)); return p;
}
for (let i = 0; i < matches; i++) {
  const mode = i % 2 ? '2' : '1', host = await player({ kind: 'create', mode, name: 'Last' + i }), team = [host];
  for (let j = 1; j < (mode === '2' ? 4 : 2); j++) team.push(await player({ kind: 'code', code: host.lobby.code, name: 'Last' + i + j }));
  for (const p of team) p.send('set', { ready: 1 }); for (let k = 0; k < 250 && !host.lobby.ok; k++) await wait(20); host.send('start');
}
await wait(500);
const feed = setInterval(() => { for (const p of players) p.send('in', { list: [0, 1].map(() => ({ n: ++p.n, x: Math.sin(p.n / 40), z: Math.cos(p.n / 55), s: 1, sh: Math.floor(p.n / 90), pw: 0.6, t: Math.floor(p.n / 200) })) }); }, 1000 / 30);
const beat = setInterval(() => { for (const p of players) p.send('ping', { t: performance.now() }); }, 1000);
const cpu = async () => { try { const m = await (await fetch(url.replace(/^ws/, 'http') + '/health?json')).json(); return m; } catch { return {}; } };
await wait(3000); for (const p of players) { p.gaps.length = 0; p.st = 0; p.bytes = 0; } const a = await cpu(); await wait(seconds * 1000); const b = await cpu(); clearInterval(feed); clearInterval(beat);
const gaps = players.flatMap(p => p.gaps).sort((x, y) => x - y), rtt = players.flatMap(p => p.rtt).sort((x, y) => x - y), q = (l, f) => l.length ? +l[Math.floor((l.length - 1) * f)].toFixed(1) : null;
console.log(JSON.stringify({ matches, spieler: players.length, gestartet: players.filter(p => p.start).length, getrennt: players.filter(p => p.closed).length, spielstaendeProSekunde: +(players.reduce((s, p) => s + p.st, 0) / players.length / seconds).toFixed(1),
  abstandMs: { mitte: q(gaps, 0.5), p99: q(gaps, 0.99), max: q(gaps, 1) }, pingMs: { mitte: q(rtt, 0.5), p99: q(rtt, 0.99) }, kbProSekundeUndSpieler: +(players.reduce((s, p) => s + p.bytes, 0) / players.length / seconds / 1024).toFixed(1),
  serverCpuProzent: b.cpu !== undefined ? +((b.cpu - a.cpu) / (b.up - a.up) * 100).toFixed(1) : null, serverMB: b.mb ?? null }, null, 1));
for (const p of players) p.ws.terminate(); child?.kill(); process.exit(0);
