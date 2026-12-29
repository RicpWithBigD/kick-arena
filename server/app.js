// HTTP + WebSocket + Server-Takt.
import http from 'node:http';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { serve } from './static.js';
import { Rooms } from './rooms.js';
import { Profiles } from './profiles.js';

const MAX_CLIENTS = 1500, RATE = 120, BURST = 900;           // Nachrichten pro Sekunde; der Vorrat erlaubt den Schwall nach einem Aussetzer
const TALK = 15, HOARD = 60, KNOCKS = 10;                      // alles außer Eingaben im Match: 15 je Sekunde, 60 auf einmal; mehr wird verworfen · KNOCKS: neue Verbindungen je Minute und Anschluss, als Vielfaches der erlaubten gleichzeitigen
const STUCK = 1 << 20;                                       // hat jemand so viel nicht abgeholt, wird die Leitung getrennt, sonst füllt sie den Arbeitsspeicher
const TRAFFIC = [[6e5, 600e6], [864e5, 5e9]], SMALL = 8000;    // Dateien je Anschluss: 600 MB in zehn Minuten, 5 GB am Tag (ein erster Besuch lädt 10 MB); jede Anfrage zählt mindestens SMALL. Schützt das Guthaben beim Anbieter
const BACKLOG = 12 * 1024;                                   // so viel darf in der Leitung stecken, bevor Spielstände ausfallen

/** Adresse des Spielers. Hinter dem Verteiler eines Anbieters steht sie nur in dessen Kopfzeilen; fehlt sie dort, gibt es keine Begrenzung statt einer falschen. */
const address = (req, proxy) => (proxy ? req.headers['x-real-ip'] || req.headers['cf-connecting-ip'] || req.headers['fly-client-ip'] || '' : req.socket.remoteAddress || '');
/** Internetanschluss für den Schutz vor Punkteschieberei: gleiche öffentliche Adresse, bei IPv6 dasselbe Netz. Nur im Arbeitsspeicher, wird nie gespeichert oder gesendet. Heimnetz und eigener Rechner sind nicht unterscheidbar und zählen als unbekannt. */
export function network(ip) {
  const v4 = /(\d+)\.(\d+)\.\d+\.\d+$/.exec(ip); if (v4) { const [a, b] = [+v4[1], +v4[2]]; return a === 10 || a === 127 || a === 0 || (a === 192 && b === 168) || (a === 172 && b > 15 && b < 32) || (a === 169 && b === 254) ? '' : v4[0]; }
  if (!ip.includes(':') || /^(::1?$|f[cde])/i.test(ip)) return ''; const [l, r] = ip.toLowerCase().split('%')[0].split('::'), a = l ? l.split(':') : [], b = r ? r.split(':') : [];
  return (r === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b]).slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':');
}
/** Fremde Webseiten dürfen den Server nicht mitbenutzen. Programme ohne Origin (Tests) sind erlaubt. */
function sameSite(req, extra) {
  const o = req.headers.origin; if (!o || extra.includes(o)) return true;
  try { const h = new URL(o).host; return h === req.headers.host || h === req.headers['x-forwarded-host']; } catch { return false; }
}

export function createApp(options = {}) {
  const { maxPerIp = 1000, origins = [], proxy = false, build = 'lokal', helloMs = 20000, beatMs = 5000, hoard = HOARD, dataDir = null, keepData = false } = options, perIp = new Map(), knocks = new Map(), used = new Map();
  /** Zählt je Anschluss. Bei IPv6 gehört jemandem ein ganzes Netz, einzelne Adressen zu zählen wäre wirkungslos. */
  const source = req => { const ip = address(req, proxy); return network(ip) || ip; };
  const knock = ip => { const now = Date.now(), k = knocks.get(ip); if (!k || now - k.t > 60000) { if (knocks.size > 20000) knocks.clear(); knocks.set(ip, { t: now, n: 1 }); return true; } return ++k.n <= maxPerIp * KNOCKS; };
  /** Verbrauch eines Anschlusses. bytes = 0: nur fragen, ob noch etwas frei ist. */
  const traffic = (ip, bytes, now = Date.now()) => {
    if (!ip) return true; let u = used.get(ip); if (!u) { if (used.size > 20000) used.clear(); used.set(ip, u = TRAFFIC.map(() => ({ t: now, n: 0 }))); }
    return u.map((w, i) => { if (now - w.t > TRAFFIC[i][0]) Object.assign(w, { t: now, n: 0 }); w.n += bytes; return w.n < (options.traffic ?? 1) * TRAFFIC[i][1]; }).every(Boolean);
  };
  /** Fehler durch unsinnige Nachrichten: höchstens 20 Einträge je Minute, sonst verdrängt ein Angreifer die wichtigen Zeilen im Protokoll. */
  const slips = { t: 0, n: 0 }, slip = (k, e) => { const now = Date.now(); if (now - slips.t > 60000) { if (slips.n > 20) rooms.log(`Fehler bei Nachrichten: ${slips.n - 20} weitere nicht einzeln notiert`); Object.assign(slips, { t: now, n: 0 }); } if (++slips.n <= 20) rooms.log('Fehler bei Nachricht', k, e); };
  const profiles = new Profiles({ dir: dataDir, keep: keepData, clock: options.clock, log: options.log }), rooms = new Rooms({ ...options, cups: { dir: dataDir && path.join(dataDir, '.turniere'), ...options.cups }, social: { dir: dataDir && path.join(dataDir, '.freunde'), ...options.social }, chat: { dir: dataDir && path.join(dataDir, '.chat'), ...options.chat }, guard: { dir: dataDir && path.join(dataDir, '.schutz'), ...options.guard }, season: { dir: dataDir && path.join(dataDir, '.saison'), ...options.season }, profiles }), born = performance.now(); profiles.open(); rooms.cups.open(); rooms.social.open(); rooms.chat.open(); rooms.guard.open(); rooms.seasons.open();
  const server = http.createServer((req, res) => {
    if (req.url === '/health?json') {                         // Auslastung für Lasttest und Betrieb, ohne persönliche Daten
      const c = process.cpuUsage(); res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ build, up: (performance.now() - born) / 1000, cpu: (c.user + c.system) / 1e6, mb: Math.round(process.memoryUsage().rss / 1048576), players: wss.clients.size, rooms: rooms.rooms.size, matches: rooms.active, last: +rooms.load.toFixed(2), ...(profiles.free === null ? {} : { platzMB: Math.round(profiles.free / 1048576) }), suche: rooms.queue.report(), turniere: rooms.cups.report(), freunde: rooms.social.report(), chat: rooms.chat.stats(), schutz: rooms.guard.stats(), saison: rooms.seasons.report() })); return;
    }
    if (proxy && req.headers['x-forwarded-proto'] === 'https') res.setHeader('Strict-Transport-Security', 'max-age=31536000');      // ab dem ersten Besuch nur noch verschlüsselt
    const ip = source(req); if (req.url !== '/health' && !traffic(ip, SMALL)) { res.writeHead(429, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '600' }).end('Zu viele Downloads von diesem Anschluss. Bitte in einigen Minuten erneut versuchen.'); return; }
    serve(req, res, n => traffic(ip, n));
  });
  server.headersTimeout = 15000; server.requestTimeout = 30000; server.timeout = 60000;      // Leitung, auf der eine Minute nichts geht (gilt nicht für WebSockets)
  const wss = new WebSocketServer({ server, maxPayload: 16 * 1024, verifyClient: ({ req }, ok) => {
    if (!sameSite(req, origins)) return ok(false, 403, 'Fremde Herkunft');
    const ip = source(req); if (ip && ((perIp.get(ip) || 0) >= maxPerIp || !knock(ip))) return ok(false, 429, 'Zu viele Verbindungen');
    ok(true);
  } });

  wss.on('error', e => rooms.log('WebSocket-Fehler', e.message));
  wss.on('connection', (ws, req) => {
    const ip = source(req); perIp.set(ip, (perIp.get(ip) || 0) + 1);
    ws.on('close', () => { const n = perIp.get(ip) - 1; if (n > 0) perIp.set(ip, n); else perIp.delete(ip); });
    if (wss.clients.size > MAX_CLIENTS) { ws.close(1013, 'Server voll'); return; }
    let member = null, left = BURST, since = Date.now(), talk = hoard, lost = 0;
    ws.alive = true; const silent = setTimeout(() => { if (!member) ws.close(1008, 'Keine Anmeldung'); }, helloMs); silent.unref(); ws.on('close', () => clearTimeout(silent));
    const send = (k, d) => { if (ws.readyState !== 1) return; if (ws.bufferedAmount > STUCK) return ws.terminate(); ws.send(JSON.stringify({ k, d })); };
    // Spielstände sind ersetzbar: bei verstopfter Leitung überspringen statt Verzögerung aufzubauen.
    send.raw = (text, force) => { if (ws.readyState !== 1 || (!force && ws.bufferedAmount > BACKLOG)) return false; ws.send(text); return true; };
    send.close = (code, reason) => { ws.close(code, reason); setTimeout(() => ws.terminate(), 1000).unref(); };
    ws.on('pong', () => { ws.alive = true; const ms = performance.now() - ws.asked; if (member && ws.asked) member.ms = member.ms ? Math.round(member.ms * 0.6 + ms * 0.4) : Math.round(ms); });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => { if (member && member.send === send) rooms.detach(member); });
    ws.on('message', (data, binary) => {
      const now = Date.now();
      left = Math.min(BURST, left + (now - since) / 1000 * RATE); talk = Math.min(hoard, talk + (now - since) / 1000 * TALK); since = now;
      if (binary || --left < 0) { ws.close(1008, 'Zu viele Nachrichten'); return; }
      let msg;
      try { msg = JSON.parse(data.toString()); } catch { return; }
      if (!msg || typeof msg.k !== 'string') return;
      if (msg.k !== 'in' && msg.k !== 'ping' && --talk < 0) { talk = 0; if (++lost === 100 && member) rooms.guard.note(member.pid, 'flood'); return; }      // so schnell klickt niemand: Eine Flut darf weder Mitspieler noch Festplatte treffen
      try {
        if (msg.k === 'hello') { if (!member) { ws.known = ws.alive = true; member = rooms.attach(send, msg.d?.token, msg.d?.key, network(address(req, proxy))); ws.asked = performance.now(); ws.ping(); } } else if (member?.send === send) rooms.handle(member, msg.k, msg.d);
      } catch (e) { slip(msg.k.slice(0, 12), e); }
    });
  });

  let last = performance.now();
  const loop = setInterval(() => { const now = performance.now(), dt = (now - last) / 1000; last = now; rooms.tick(dt); rooms.load += (Math.min(1, (performance.now() - now) / 1000 / Math.max(dt, 0.001)) - rooms.load) * Math.min(1, dt / 4); }, 6);      // load: Anteil der Zeit, den die Matches brauchen, über etwa vier Sekunden gemittelt
  const beat = setInterval(() => { for (const ws of wss.clients) { if (!ws.known) continue; if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.asked = performance.now(); ws.ping(); } }, beatMs);      // vor der Anmeldung gilt nur helloMs: Beim ersten Laden ist ein Browser bis zu 6 s beschäftigt und antwortet nicht

  /** Vor einem Neustart: keine neuen Matches mehr, laufende dürfen höchstens ms lang zu Ende gespielt werden. */
  const drain = async ms => {
    rooms.closing = true; for (const end = Date.now() + ms; rooms.active && Date.now() < end;) await new Promise(r => setTimeout(r, 250));
    for (const ws of wss.clients) if (ws.readyState === 1) ws.close(1012, 'Neustart');
    await new Promise(r => setTimeout(r, 200));
  };

  return { http: server, rooms, profiles, wss, drain, close: async () => {
    clearInterval(loop); clearInterval(beat); await rooms.shop.flush(); await rooms.cups.flush(); await profiles.flush(); await rooms.cups.flush(); await rooms.social.flush(); await rooms.chat.flush(); await rooms.guard.flush(); await rooms.seasons.flush();
    await new Promise(done => { for (const ws of wss.clients) ws.terminate(); wss.close(() => { server.closeAllConnections(); server.close(() => done()); }); });
  } };
}
