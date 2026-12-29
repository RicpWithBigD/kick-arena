// Spielerkader: wer wie aussieht. Alles hier ist nur Aussehen und verändert nie das Spiel.
// Zahlen verweisen auf die Bausteine aus Blender: Gesicht FACES (art/pipeline/players.py), Frisur STYLES (hair.py), Schuhmodell MODELS (boots.py). Neues immer hinten anhängen (Netzwerkformat).

export const HAIR = ['Seitenscheitel', 'Kurze Locken', 'Fransen', 'Kurz & stachelig', 'Glatze', 'Raspelkurz', 'Wellen', 'Iro', 'Hoch mit Fade', 'Afro', 'Dreadlocks', 'Flechtzöpfe', 'Dutt', 'Lang', 'Undercut', 'Lockenmähne', 'Blitzrasur', 'Vokuhila', 'Knoten mit Fade'];
/** Haarfarben (linear). null = natürliche Farbe des Gesichts. */
export const TINT = [['Natur', null], ['Schwarz', [0.010, 0.008, 0.007]], ['Braun', [0.060, 0.030, 0.015]], ['Blond', [0.300, 0.170, 0.065]], ['Platin', [0.620, 0.520, 0.380]], ['Rot', [0.230, 0.055, 0.014]], ['Grau', [0.170, 0.165, 0.160]], ['Blau', [0.015, 0.085, 0.420]], ['Pink', [0.560, 0.040, 0.200]],
  ['Türkis', [0.010, 0.300, 0.300]], ['Kupfer', [0.330, 0.105, 0.030]], ['Violett', [0.130, 0.030, 0.420]], ['Eisweiß', [0.700, 0.760, 0.820]], ['Neongrün', [0.250, 0.620, 0.030]], ['Rosé', [0.720, 0.270, 0.300]]];
/** Schuhe: Modell, Farbe, Akzent, nötige Stufe. Ohne Farbe gilt die des Trikots. Was es in der Saison zu holen gibt, steht in PASS (shared/season.js), was es zu kaufen gibt, in SHOP (shared/shop.js). */
export const BOOTS = [['Wie Trikot', 0], ['Neon', 1, 0xc8ff3d, 0x14161c], ['Glut', 0, 0xff5a1f, 0xffd23e], ['Leder', 2, 0x15161a, 0xf2f3f5], ['Eis', 1, 0x3fc6ff, 0xf6fbff], ['Magenta', 0, 0xf0287a, 0x1a1030], ['Weiß', 2, 0xf4f5f7, 0x1f58d8], ['Gold', 1, 0xd8a93a, 0x15120c],
  ['Nachtflug', 1, 0x2b2f96, 0x8fd0ff, 3], ['Rubin', 0, 0xb80f2e, 0xf6f0ea, 6], ['Smaragd', 2, 0x0c8a50, 0xe8d27a, 10], ['Chrom', 1, 0xc6d0de, 0x1f6bff, 15], ['Polarlicht', 0, 0x14bfa8, 0x8a3df0, 20], ['Meister', 2, 0x0b0c10, 0xe2b84a, 30],
  ['Blitzlicht', 1, 0xf6f9ff, 0xffe100], ['Neonnacht', 0, 0x101a3c, 0xc8ff3d], ['Goldregen', 2, 0x3a1466, 0xffc93c], ['Sturmgrau', 1, 0x59636f, 0xff6a1f], ['Brandung', 0, 0x0b6f8f, 0xe8fbff], ['Lava', 2, 0x24090a, 0xff4a12],
  ['Riegel Nacht', 3, 0x181b24, 0xeef2f8], ['Riegel Koralle', 3, 0xff5a45, 0x2a0d1c], ['Käfig Azur', 4, 0x1560f5, 0xc8ff3d], ['Käfig Obsidian', 4, 0x0e1017, 0xa35bff], ['Pokalgold', 3, 0xe0ac36, 0xfdf6e3], ['Minze', 2, 0x9ce6cc, 0x123c33]];
/** Zubehör. sleeve: langes Unterhemd in Trikotfarbe, band: Stirnband, tape: Handgelenkband, col: eigene Farbe der Bänder */
export const GEAR = [['Ohne', {}], ['Lange Ärmel', { sleeve: 1 }], ['Stirnband', { band: 1 }], ['Handgelenkband', { tape: 1 }], ['Ärmel & Stirnband', { sleeve: 1, band: 1 }],
  ['Stirnband & Handgelenkband', { band: 1, tape: 1 }], ['Neon-Set', { band: 1, tape: 1, col: 0xc8ff3d }], ['Ärmel & Glutband', { sleeve: 1, band: 1, col: 0xff5a1f }], ['Gold-Set', { band: 1, tape: 1, col: 0xe2b84a }]];
/** Ausrüstung aus dem Shop, drei eigene Plätze, frei mit dem Zubehör kombinierbar. part: Netz aus assets/gear.glb (art/pipeline/build_gear.py) oder 'glove' (Handschuhe) · a, b: Farben, ohne a gilt das Trikot · lens: Glas (Farbe, Deckung) · metal: glänzt */
export const FACE = [['Ohne', {}], ['Sportbrille', { part: 'brille', a: 0x14171f, b: 0x2f7bff, lens: [0xbfd6ee, 0.2] }], ['Flutlichtbrille', { part: 'brille', a: 0xf2f5fa, b: 0xff8a1f, lens: [0xff9a1e, 0.62] }], ['Karbonmaske', { part: 'maske', a: 0x15171c, b: 0x3a404c }], ['Goldmaske', { part: 'maske', a: 0xe0a92e, b: 0x7a4c0c, metal: 1 }]];
export const NECK = [['Ohne', {}], ['Schlauchschal Nacht', { part: 'schal', a: 0x16203f, b: 0x2f4fa8 }], ['Schlauchschal im Trikot', { part: 'schal' }]];
export const LIMB = [['Ohne', {}], ['Feldhandschuhe', { part: 'glove', a: 0x15171d, b: 0x9aa6ba }], ['Kniebandagen', { part: 'knie', a: 0x17191f, b: 0x3f73ff }], ['Armling', { part: 'armling', a: 0xf1f4f8, b: 0x1b66ff }]];
/** Torjubel: Name und Bewegung (client/moves.js). Ohne Bewegung entscheidet das Spiel. */
export const CHEERS = [['Nach Gefühl', ''], ['Luftsprung', 'cheer0'], ['Siegerfaust', 'cheer2'], ['Urschrei', 'roar'], ['Arme hoch', 'cheer3'], ['Salut', 'salute'], ['Bogenschuss', 'archer'], ['Muskelspiel', 'flex'], ['Hüftschwung', 'dance'], ['Flieger', 'glide'], ['Herz', 'heart'], ['Lauscher', 'ear'], ['Roboter', 'robot'], ['Kniefall', 'kneel'], ['Luftgitarre', 'guitar']];
/** Profilbilder, Rahmen und Embleme sind Zeichnungen in client/crests.js, gleiche Reihenfolge. */
export const AVATARS = ['Mein Spieler', 'Ball', 'Arena', 'Fuchs', 'Eule', 'Flutlicht', 'Rakete', 'Wolf', 'Hai', 'Vulkan', 'Blitzball', 'Löwe', 'Bär', 'Komet', 'Drache'], FRAMES = ['Ohne', 'Lichtkranz', 'Goldrand', 'Sturmring', 'Glutrand', 'Eisring', 'Neonring', 'Meisterkranz'], EMBLEMS = ['Ohne', 'Flutlichtmast', 'Halbmond', 'Blitz', 'Welle', 'Krone', 'Stern', 'Torjäger'];
/** Embleme ab hier sind Saisonabzeichen: BADGE + Nummer der Saison. */
export const BADGE = 100;
export const BUILD = ['Normal', 'Schlank', 'Kräftig'];

/** Name, Gesicht, Körperbau, Größe in Metern, Frisur, Haarfarbe, Schuhe, Zubehör, Lieblingsnummer. Gesicht = Platz in der Liste. */
const player = (name, build, tall, hair, tint, boots, gear, nr) => ({ name, build, tall, hair, tint, boots, gear, nr });
export const PLAYERS = [
  player('Mika', 0, 1.83, 0, 0, 1, 0, 10),
  player('Kofi', 0, 1.80, 8, 0, 2, 1, 7),
  player('Ren', 1, 1.75, 2, 0, 5, 0, 8),
  player('Leon', 2, 1.82, 3, 0, 3, 3, 9),
  player('Idris', 1, 1.91, 10, 0, 4, 0, 11),
  player('Finn', 1, 1.79, 6, 0, 6, 1, 17),
  player('Tariq', 2, 1.84, 7, 0, 7, 0, 4),
  player('Nilo', 0, 1.78, 13, 0, 5, 2, 21),
  player('Samu', 2, 1.88, 5, 4, 2, 0, 5),
  player('Jaro', 2, 1.91, 12, 0, 3, 1, 6),
  player('Davi', 1, 1.74, 9, 0, 1, 3, 20),
  player('Omar', 2, 1.86, 4, 0, 6, 0, 3),
];
/** Größe der Modelle aus Blender in Metern. */
export const TALL = 1.83;

const pick = (v, n, or) => (Number.isInteger(v) && v >= 0 && v < n ? v : or);
/** Stellen im Aussehen. Ab „cheer“ gehört es zum Menschen und nicht zur Figur: Ein anderer Spieler ändert daran nichts. */
export const PART = { who: 0, hair: 1, tint: 2, boots: 3, gear: 4, cheer: 5, ava: 6, frame: 7, emblem: 8, face: 9, neck: 10, limb: 11 };
/** Aussehen aus fremder Hand prüfen, Reihenfolge wie in PART, Neues nur hinten. Fehlt etwas, gilt das des Spielers; ohne gültigen Spieler null. Ob jemand etwas schon tragen darf, prüft fitLook() (shared/season.js). */
export function cleanLook(v) {
  if (!Array.isArray(v)) return null; const who = pick(v[0], PLAYERS.length, -1); if (who < 0) return null; const p = PLAYERS[who];
  return [who, pick(v[1], HAIR.length, p.hair), pick(v[2], TINT.length, p.tint), pick(v[3], BOOTS.length, p.boots), pick(v[4], GEAR.length, p.gear),
    pick(v[5], CHEERS.length, 0), pick(v[6], AVATARS.length, 0), pick(v[7], FRAMES.length, 0), v[8] > BADGE ? pick(v[8], BADGE + 1000, 0) : pick(v[8], EMBLEMS.length, 0),
    pick(v[9], FACE.length, 0), pick(v[10], NECK.length, 0), pick(v[11], LIMB.length, 0)];
}
export const defaultLook = who => cleanLook([who]);
/** Freie Spieler für alle ohne eigene Wahl, für Torwarte und Schiedsrichter: kein Gesicht doppelt, solange es geht. Rechnet nur mit der Liste, deshalb auf Server und in jedem Browser gleich. */
export function castRoster(looks, extra = 0, seed = 0) {
  const used = new Set(looks.filter(Boolean).map(l => l[0])); let n = looks.reduce((s, l) => s + (l ? l[0] * 5 + l[1] : 3), seed);
  const next = () => { for (let i = 0; i < PLAYERS.length; i++) { const k = (n + i) % PLAYERS.length; if (!used.has(k)) { used.add(k); n = k + 5; return defaultLook(k); } } n += 5; return defaultLook(n % PLAYERS.length); };
  return [...looks.map(l => l || next()), ...Array.from({ length: extra }, next)];
}
/** Jeder Eintrag der Aufstellung bekommt ein Aussehen; Bots heißen wie ihr Spieler und tragen dessen Nummer. seed: wechselnde Mitspieler von Match zu Match. */
export function dressRoster(roster, seed = 0) {
  const looks = castRoster(roster.map(r => cleanLook(r.look)), 0, seed); roster.forEach((r, j) => { r.look = looks[j]; if (r.bot) { r.name = PLAYERS[r.look[0]].name; r.nr = PLAYERS[r.look[0]].nr; } }); return roster;
}
