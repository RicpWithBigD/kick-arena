// Kick Arena starten:  node server.js
// Umgebungsvariablen (alle freiwillig, Erklärung in docs/DEPLOYMENT.md): PORT, HOST, TRUST_PROXY, MAX_PER_IP, ALLOWED_ORIGINS, DRAIN_SECONDS, DATA_DIR, MODERATORS, MODERATOR_CODE
import { fileURLToPath } from 'node:url';
import { createApp } from './server/app.js';

const env = process.env, port = Number(env.PORT) || 8080, log = (...a) => console.log(new Date().toISOString(), ...a);
// Spielerprofile: eigener Ordner oder angehängter Speicher des Anbieters. Ohne beides verschwinden sie bei einem Anbieter mit dem nächsten Update.
const hosted = !!(env.RAILWAY_ENVIRONMENT_ID || env.RENDER || env.FLY_APP_NAME), own = env.DATA_DIR || env.RAILWAY_VOLUME_MOUNT_PATH;
const app = createApp({
  log, maxPerIp: Number(env.MAX_PER_IP) || 24, origins: (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean),
  proxy: env.TRUST_PROXY ? env.TRUST_PROXY === '1' : hosted, dataDir: own || fileURLToPath(new URL('./data', import.meta.url)), keepData: !!own || !hosted,
  guard: { mods: (env.MODERATORS || '').split(',').map(s => s.trim()).filter(Boolean), code: env.MODERATOR_CODE || '' },
  build: (env.RAILWAY_GIT_COMMIT_SHA || env.RENDER_GIT_COMMIT || '').slice(0, 7) || 'lokal',
});
app.http.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} ist bereits belegt. Läuft Kick Arena schon?` : e); process.exit(1); });
app.http.listen(port, env.HOST || undefined, () => log(`Kick Arena läuft auf Port ${port}`));

let ending = false;
async function stop(signal) {
  if (ending) return; ending = true; log(`${signal}: Server wird beendet`);
  await app.drain((Number(env.DRAIN_SECONDS) || 0) * 1000); await app.close(); log('Beendet'); process.exit(0);
}
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => stop(s));
process.on('unhandledRejection', e => log('Unbehandelter Fehler', e));
process.on('uncaughtException', e => { console.error('Schwerer Fehler, Neustart nötig', e); process.exit(1); });      // der Anbieter startet neu
