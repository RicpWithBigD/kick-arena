// Aussehen und Klang der Stadien, Reihenfolge wie in shared/venues.js. Farben in sky und pitch sind lineare RGB-Werte.
export const LOOKS = [
  { // Flutlicht-Arena: geschlossenes Dach, klare Nacht
    stands: { rows: 12, roof: 1, wall: 5.5, seats: [0x122a5c, 0x4f1420], concrete: 0x1f2430, density: 1 }, flood: 1,
    sky: { low: [0.007, 0.011, 0.03], top: [0.002, 0.004, 0.012], glow: [0.018, 0.012, 0.022], stars: 1, cloud: 0, cloudCol: [0, 0, 0], sunCol: [0, 0, 0] },
    pitch: { tint: [1, 1, 1], out: [0.035, 0.05, 0.085], rough: 0.93, glow: [0.18, 0.34, 0.75] }, fog: [0x0a1020, 75, 190], exposure: 1.04, env: 0.62,
    key: [0xfff4e4, 3.0, [-26, 38, 25]], fill: [0xdfe9ff, 1.9, 1.15, 0.95], hemi: [0xb4c6ee, 0x24361c, 0.18], sound: { crowd: 1, wet: 0.3, rain: 0 },
  },
  { // Abendrot: offenes Rund vor der Stadt, tiefe Sonne, lange Schatten
    stands: { rows: 9, roof: 0, wall: 2.2, seats: [0xb6562a, 0x6d2f4a], concrete: 0x4a3f45, density: 0.95 }, flood: 1, city: 1,
    sky: { low: [0.95, 0.36, 0.14], top: [0.05, 0.075, 0.24], glow: [0.32, 0.12, 0.02], stars: 0.25, cloud: 0.75, cloudCol: [0.72, 0.25, 0.2], sunCol: [1, 0.5, 0.18] },
    pitch: { tint: [0.86, 1.08, 1.1], out: [0.06, 0.05, 0.055], rough: 0.93 }, fog: [0xc0664a, 80, 330], exposure: 1.08, env: 0.8,
    key: [0xffc496, 3.4, [-46, 23, -20]], fill: [0xc4ccff, 0.55, 0.7, 0.3], hemi: [0xc9b2d6, 0x5a4a38, 1.15], sound: { crowd: 0.85, wet: 0.18, rain: 0 },
  },
  { // Stadtpark: kleiner Platz am Tag, flache Bänke, Bäume
    stands: { rows: 4, roof: 0, wall: 0, seats: [0x8a5a34, 0x8a5a34], concrete: 0x8d8f8c, density: 0.62 }, flood: 0, trees: 1,
    sky: { low: [0.55, 0.72, 0.88], top: [0.09, 0.25, 0.62], glow: [0.1, 0.1, 0.08], stars: 0, cloud: 1, cloudCol: [0.95, 0.96, 1], sunCol: [1, 0.9, 0.7] },
    pitch: { tint: [1.2, 1.16, 1.0], out: [0.075, 0.135, 0.035], rough: 0.95 }, fog: [0xb4cde2, 70, 230], exposure: 0.86, env: 0.75,
    key: [0xfff0d2, 4.2, [-22, 40, 24]], fill: [0xcfe0ff, 0.3, 0.25, 0.2], hemi: [0xbcd9ff, 0x55703a, 1.15], sound: { crowd: 0.45, wet: 0.05, rain: 0 },
  },
  { // Regennacht: überdachte Ränge, nasser Rasen
    stands: { rows: 12, roof: 1, wall: 5.5, seats: [0x1f4a45, 0x39424e], concrete: 0x20262b, density: 0.86 }, flood: 1, rain: 1,
    sky: { low: [0.03, 0.036, 0.05], top: [0.008, 0.01, 0.016], glow: [0.03, 0.028, 0.03], stars: 0, cloud: 0.8, cloudCol: [0.045, 0.05, 0.065], sunCol: [0, 0, 0] },
    pitch: { tint: [0.74, 0.84, 0.84], out: [0.022, 0.03, 0.042], rough: 0.55, glow: [0.2, 0.4, 0.8] }, fog: [0x111824, 42, 150], exposure: 1.08, env: 1,
    key: [0xe4edff, 2.2, [-26, 38, 25]], fill: [0xd7e4ff, 1.5, 1.0, 0.9], hemi: [0x9db0d0, 0x1f2c26, 0.5], sound: { crowd: 0.9, wet: 0.34, rain: 1 },
  },
];
