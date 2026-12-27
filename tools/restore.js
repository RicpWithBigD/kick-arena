// Spielerprofile aus einer Tagessicherung zurückholen. Der Server muss dabei aus sein.
//   node tools/restore.js data                       zeigt die vorhandenen Sicherungen
//   node tools/restore.js data 2026-12-27            holt nur fehlende Profile zurück
//   node tools/restore.js data 2026-12-27 --alle     setzt alle Profile auf den Stand der Sicherung
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';

const [, , dir, day, all] = process.argv, store = dir && path.join(dir, '.sicherung');
if (!dir || !existsSync(store)) { console.log('Kein Ordner mit Sicherungen gefunden. Aufruf: node tools/restore.js <Datenordner> [Tag] [--alle]'); process.exit(1); }
if (!day) { for (const f of readdirSync(store).filter(f => f.endsWith('.json.gz')).sort()) console.log(f.slice(0, 10), Object.keys(JSON.parse(gunzipSync(readFileSync(path.join(store, f)))).profiles).length, 'Profile'); process.exit(0); }
const { profiles } = JSON.parse(gunzipSync(readFileSync(path.join(store, day + '.json.gz')))); let n = 0;
for (const [id, p] of Object.entries(profiles)) { if (!/^[0-9a-f]{32}$/.test(id)) continue; const f = path.join(dir, id.slice(0, 2), id + '.json'); if (existsSync(f) && all !== '--alle') continue; mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(p)); n++; }
console.log(`${n} von ${Object.keys(profiles).length} Profilen zurückgeholt`);
