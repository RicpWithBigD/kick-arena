// Aussehen und Klang der Stadien, Reihenfolge wie in shared/venues.js. Farben in sky und pitch sind lineare RGB-Werte.
export const LOOKS = [
  { // Flutlicht-Arena: geschlossenes Dach, klare Nacht
    stands: { kind: 'arena', seats: [0x1c4bb0, 0x1c4bb0], concrete: 0x7c8492, wall: 0x27344f, density: 1 }, flood: 1, beam: 0.06,
    sky: { low: [0.006, 0.014, 0.045], top: [0.0015, 0.005, 0.020], glow: [0.010, 0.014, 0.034], stars: 1, cloud: 0, cloudCol: [0, 0, 0], sunCol: [0, 0, 0] },
    pitch: { tint: [1, 1, 1], out: [0.20, 0.215, 0.235], apron: [0.012, 0.105, 0.42], rough: 0.93, glow: [0.18, 0.34, 0.75] }, fog: [0x0a1430, 75, 200], exposure: 1.04, env: 0.62,
    key: [0xfff4e4, 3.0, [-26, 38, 25]], fill: [0xdfe9ff, 1.9, 1.15, 0.95], hemi: [0xb4c6ee, 0x24361c, 0.18], sound: { crowd: 1, wet: 0.3, rain: 0 },
  },
  { // Abendrot: offenes Rund vor der Stadt, tiefe Sonne, lange Schatten
    stands: { kind: 'offen', seats: [0xb6562a, 0xb6562a], concrete: 0x9a8f8c, wall: 0x5a4a52, density: 0.97 }, flood: 1, beam: 0.03, city: 1,
    sky: { low: [0.95, 0.36, 0.14], top: [0.05, 0.075, 0.24], glow: [0.32, 0.12, 0.02], stars: 0.25, cloud: 0.75, cloudCol: [0.72, 0.25, 0.2], sunCol: [1, 0.5, 0.18] },
    pitch: { tint: [0.86, 1.08, 1.1], out: [0.21, 0.19, 0.18], apron: [0.36, 0.07, 0.035], rough: 0.93 }, fog: [0xc0664a, 80, 330], exposure: 1.08, env: 0.8,
    key: [0xffc496, 3.4, [-46, 23, -20]], fill: [0xc4ccff, 0.55, 0.7, 0.3], hemi: [0xc9b2d6, 0x5a4a38, 1.15], sound: { crowd: 0.85, wet: 0.18, rain: 0 },
  },
  { // Stadtpark: kleiner Platz am Tag, flache Bänke, Bäume
    stands: { kind: 'park', seats: [0x8a5a34, 0x8a5a34], concrete: 0x9b9d98, wall: 0x3c5a3e, density: 0.72 }, flood: 0, trees: 1,
    sky: { low: [0.55, 0.72, 0.88], top: [0.09, 0.25, 0.62], glow: [0.1, 0.1, 0.08], stars: 0, cloud: 1, cloudCol: [0.95, 0.96, 1], sunCol: [1, 0.9, 0.7] },
    pitch: { tint: [1.2, 1.16, 1.0], out: [0.30, 0.27, 0.20], apron: [0.36, 0.085, 0.045], rough: 0.95 }, fog: [0xb4cde2, 70, 230], exposure: 0.86, env: 0.75,
    key: [0xfff0d2, 4.2, [-22, 40, 24]], fill: [0xcfe0ff, 0.3, 0.25, 0.2], hemi: [0xbcd9ff, 0x55703a, 1.15], sound: { crowd: 0.45, wet: 0.05, rain: 0 },
  },
  { // Regennacht: überdachte Ränge, nasser Rasen
    stands: { kind: 'arena', seats: [0x2a6b63, 0x2a6b63], concrete: 0x6d7680, wall: 0x25323a, density: 0.93 }, flood: 1, beam: 0.10, rain: 1,
    sky: { low: [0.03, 0.036, 0.05], top: [0.008, 0.01, 0.016], glow: [0.03, 0.028, 0.03], stars: 0, cloud: 0.8, cloudCol: [0.045, 0.05, 0.065], sunCol: [0, 0, 0] },
    pitch: { tint: [0.74, 0.84, 0.84], out: [0.10, 0.115, 0.13], apron: [0.010, 0.08, 0.27], rough: 0.55, glow: [0.2, 0.4, 0.8] }, fog: [0x111824, 42, 150], exposure: 1.08, env: 0.78,
    key: [0xe4edff, 2.2, [-26, 38, 25]], fill: [0xd7e4ff, 1.5, 1.0, 0.9], hemi: [0x9db0d0, 0x1f2c26, 0.5], sound: { crowd: 0.9, wet: 0.34, rain: 1 },
  },
];

/** Trainingsgelände (client/practice.js): früher Morgen, tiefe warme Sonne, leer und ruhig. Gehört nicht zu den Stadien und steht nicht zur Auswahl. */
export const PRACTICE = {
  ground: 1, flood: 0, trees: 1, top: 8,
  sky: { low: [0.98, 0.70, 0.42], top: [0.10, 0.24, 0.55], glow: [0.24, 0.13, 0.05], stars: 0, cloud: 0.8, cloudCol: [1, 0.82, 0.7], sunCol: [1, 0.72, 0.4] },
  pitch: { tint: [1.12, 1.14, 0.98], out: [0.25, 0.235, 0.20], apron: [0.05, 0.13, 0.075], rough: 0.94 }, fog: [0xe2c3a2, 60, 240], exposure: 0.92, env: 0.8,
  key: [0xffdcae, 4.1, [-30, 27, 26]], fill: [0xcfdcff, 0.4, 0.4, 0.25], hemi: [0xcfdcff, 0x5c6a3c, 1.1], sound: { crowd: 0, wet: 0.04, rain: 0 },
};

/** Straßenplatz (client/street.js): später Nachmittag zwischen Häusern. Gehört nur zum Straßenkick und steht nicht zur Auswahl. */
export const STREETS = {
  street: 1, flood: 0, top: 10,
  sky: { low: [0.62, 0.72, 0.82], top: [0.06, 0.24, 0.66], glow: [0.18, 0.12, 0.06], stars: 0, cloud: 0.7, cloudCol: [1, 0.93, 0.85], sunCol: [1, 0.82, 0.5] },
  pitch: { tint: [1, 1, 1], out: [0.25, 0.23, 0.2], apron: [0.2, 0.1, 0.05], rough: 0.95 }, fog: [0xd9c6ae, 60, 240], exposure: 0.92, env: 0.75,
  key: [0xffe3b8, 4.2, [-26, 38, 22]], fill: [0xcfdfff, 0.4, 0.35, 0.25], hemi: [0xc9ddff, 0x8a6a4a, 1.05], sound: { crowd: 0.28, wet: 0.08, rain: 0 },
};
