// Kick Arena starten:  node server.js   (Port über Umgebungsvariable PORT, Standard 8080)
import { createApp } from './server/app.js';

const port = Number(process.env.PORT) || 8080;
const app = createApp();
app.http.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} ist bereits belegt. Läuft Kick Arena schon?` : e);
  process.exit(1);
});
app.http.listen(port, () => console.log(`Kick Arena läuft: http://localhost:${port}`));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => app.close().then(() => process.exit(0)));
