// Echter Serverprozess für test/integration.test.js. Über den Kanal zum Test kann dieser laufende Matches zu Ende gehen lassen und die Uhr vorstellen; alles andere läuft über echte Verbindungen.
import { createApp } from '../server/app.js';
let ahead = 0; const app = createApp({ countdownMs: 50, versusMs: 100, proxy: true, dataDir: process.env.DATA_DIR, keepData: true, clock: () => Date.now() + ahead, seekRules: { base: 400, later: 0 }, cups: { fullMs: 100 }, log: (...a) => { const t = a.map(x => x?.stack || String(x)).join(' '); if (a.some(x => x instanceof Error) || /Fehler|unlesbar|beschädigt/.test(t)) process.send({ bad: t }); } });
app.http.listen(0, '127.0.0.1', () => process.send({ port: app.http.address().port }));
process.on('message', m => {
  if (m.ahead) ahead += m.ahead * 1000;
  if (m.over) { for (const r of app.rooms.rooms.values()) if (r.match && r.match.ph !== 'end') { const w = r.log.find(e => e.name === m.over)?.team ?? 0; r.match.time = 200; r.match.sc = w ? [1, 3] : [3, 1]; r.match.ph = 'play'; r.match.tl = 0.01; } }
  if (m.live) process.send({ live: app.rooms.active });
});
