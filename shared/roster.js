// Spielerkader: wer wie aussieht. Alles hier ist nur Aussehen und verändert nie das Spiel.
// Zahlen verweisen auf die Bausteine aus Blender: Gesicht FACES (art/pipeline/players.py), Frisur STYLES (hair.py), Schuhmodell MODELS (boots.py). Neues immer hinten anhängen (Netzwerkformat).

export const HAIR = ['Seitenscheitel', 'Kurze Locken', 'Fransen', 'Kurz & stachelig', 'Glatze', 'Raspelkurz', 'Wellen', 'Iro', 'Hoch mit Fade', 'Afro', 'Dreadlocks', 'Flechtzöpfe', 'Dutt', 'Lang'];
/** Haarfarben (linear). null = natürliche Farbe des Gesichts. */
export const TINT = [['Natur', null], ['Schwarz', [0.010, 0.008, 0.007]], ['Braun', [0.060, 0.030, 0.015]], ['Blond', [0.300, 0.170, 0.065]], ['Platin', [0.620, 0.520, 0.380]], ['Rot', [0.230, 0.055, 0.014]], ['Grau', [0.170, 0.165, 0.160]], ['Blau', [0.015, 0.085, 0.420]], ['Pink', [0.560, 0.040, 0.200]]];
/** Schuhe: Modell, Farbe, Akzent, nötige Stufe. Ohne Farbe gilt die des Trikots, ohne Stufe hat sie jeder. */
export const BOOTS = [['Wie Trikot', 0], ['Neon', 1, 0xc8ff3d, 0x14161c], ['Glut', 0, 0xff5a1f, 0xffd23e], ['Leder', 2, 0x15161a, 0xf2f3f5], ['Eis', 1, 0x3fc6ff, 0xf6fbff], ['Magenta', 0, 0xf0287a, 0x1a1030], ['Weiß', 2, 0xf4f5f7, 0x1f58d8], ['Gold', 1, 0xd8a93a, 0x15120c],
  ['Nachtflug', 1, 0x2b2f96, 0x8fd0ff, 3], ['Rubin', 0, 0xb80f2e, 0xf6f0ea, 6], ['Smaragd', 2, 0x0c8a50, 0xe8d27a, 10], ['Chrom', 1, 0xc6d0de, 0x1f6bff, 15], ['Polarlicht', 0, 0x14bfa8, 0x8a3df0, 20], ['Meister', 2, 0x0b0c10, 0xe2b84a, 30]];
/** Zubehör. sleeve: langes Unterhemd in Trikotfarbe, band: Stirnband, tape: Handgelenkband */
export const GEAR = [['Ohne', {}], ['Lange Ärmel', { sleeve: 1 }], ['Stirnband', { band: 1 }], ['Handgelenkband', { tape: 1 }], ['Ärmel & Stirnband', { sleeve: 1, band: 1 }]];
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
/** Aussehen aus fremder Hand prüfen: [Spieler, Frisur, Haarfarbe, Schuhe, Zubehör]. Fehlt etwas, gilt das des Spielers; ohne gültigen Spieler null. */
export function cleanLook(v) {
  if (!Array.isArray(v)) return null; const who = pick(v[0], PLAYERS.length, -1); if (who < 0) return null; const p = PLAYERS[who];
  return [who, pick(v[1], HAIR.length, p.hair), pick(v[2], TINT.length, p.tint), pick(v[3], BOOTS.length, p.boots), pick(v[4], GEAR.length, p.gear)];
}
export const defaultLook = who => cleanLook([who]);
/** Schuhe, die noch nicht freigespielt sind, gegen die des Spielers tauschen. Online entscheidet das der Server. */
export const fitLook = (look, lv) => (look && (BOOTS[look[3]][4] || 0) > lv ? look.map((v, i) => (i === 3 ? PLAYERS[look[0]].boots : v)) : look);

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
