// HTTP + WebSocket + Server-Takt.
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { serve } from './static.js';
import { Rooms } from './rooms.js';

const MAX_CLIENTS = 1500, MAX_RATE = 240;                    // Nachrichten pro Sekunde und Verbindung

export function createApp(options = {}) {
  const rooms = new Rooms(options), server = http.createServer(serve);
  const wss = new WebSocketServer({ server, maxPayload: 16 * 1024 });

  wss.on('connection', ws => {
    if (wss.clients.size > MAX_CLIENTS) { ws.close(1013, 'Server voll'); return; }
    let member = null, used = 0, since = Date.now();
    ws.alive = true;
    const send = (k, d) => { if (ws.readyState === 1) ws.send(JSON.stringify({ k, d })); };
    // Spielstände sind ersetzbar: bei verstopfter Leitung überspringen statt Verzögerung aufzubauen.
    send.raw = text => { if (ws.readyState === 1 && ws.bufferedAmount < 48 * 1024) ws.send(text); };
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => { if (member && member.send === send) rooms.detach(member); });
    ws.on('message', (data, binary) => {
      const now = Date.now();
      if (now - since > 1000) { since = now; used = 0; }
      if (binary || ++used > MAX_RATE) { ws.close(1008, 'Zu viele Nachrichten'); return; }
      let msg;
      try { msg = JSON.parse(data.toString()); } catch { return; }
      if (!msg || typeof msg.k !== 'string') return;
      try {
        if (msg.k === 'hello') { if (!member) member = rooms.attach(send, msg.d?.token); } else if (member) rooms.handle(member, msg.k, msg.d);
      } catch (e) { rooms.log('Fehler bei Nachricht', msg.k, e); }
    });
  });

  let last = performance.now();
  const loop = setInterval(() => { const now = performance.now(), dt = (now - last) / 1000; last = now; rooms.tick(dt); }, 6);
  const beat = setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 8000);

  return { http: server, rooms, wss, close: () => new Promise(done => {
    clearInterval(loop); clearInterval(beat);
    for (const ws of wss.clients) ws.terminate();
    wss.close(() => { server.closeAllConnections(); server.close(() => done()); });
  }) };
}
