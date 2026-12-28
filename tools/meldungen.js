// Meldungen über Spieler lesen, ohne etwas zu ändern. Geht auch neben dem laufenden Server. Entscheiden kann man nur auf der Moderationsseite (/moderation).
//   node tools/meldungen.js data          die neuesten 20
//   node tools/meldungen.js data 100      die neuesten 100
import { existsSync } from 'node:fs';
import path from 'node:path';
import { Cases } from '../server/cases.js';
import { Profiles } from '../server/profiles.js';
import { WHYS } from '../shared/chat.js';

const [, , dir, n] = process.argv, store = dir && path.join(dir, '.schutz'), STATE = ['offen', 'Maßnahme getroffen', 'unbegründet', 'missbräuchlich'];
if (!dir || !existsSync(store)) { console.log('Hier liegen keine Meldungen. Aufruf: node tools/meldungen.js <Datenordner> [Anzahl]'); process.exit(1); }
const m = new Cases({ dir: store, log: console.error }), names = new Profiles({ dir }), when = t => new Date(t).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }); await m.load(true);
const all = [...m.reports.values()].sort((a, b) => a.t - b.t), l = all.slice(-(+n || 20)).reverse(), clean = s => String(s).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');      // Steuerzeichen könnten die Ausgabe im Terminal verändern
console.log(`${all.length} Meldungen gespeichert${l.length < all.length ? `, hier die neuesten ${l.length}` : ''}`);
for (const r of l) { console.log(`\n${when(r.t)} · ${WHYS[r.why]} · gemeldet: ${clean(r.name)} (${names.tag(r.who)}) · von ${r.by ? names.tag(r.by) : 'gelöschtem Profil'} · ${STATE[r.st | 0]}`); if (r.x) console.log(`   „${clean(r.x)}“`); for (const [t, f, x] of r.log || []) console.log(`   ${when(t)}  ${f === r.who ? clean(r.name) : names.tag(f)}: ${clean(x)}`); if (!r.log?.length) console.log('   ohne gemeinsamen Verlauf'); }
