// Trikots: Auswahl, Ausweichfarben und Kontrastprüfung. Der Server legt die Trikots eines Matches fest, damit alle dasselbe sehen.
// Alle Entwürfe sind frei erfunden, keine Vereinsfarben-Kombinationen mit Wiedererkennungswert.
// pat: 0 feine Streifen, 1 einfarbig, 2 Ringel, 3 geteilt, 4 Schärpe, 5 breite Streifen, 6 Farbverlauf, 7 Kristallsplitter, 8 Zacken, 9 Waben, 10 Wellen, 11 Karo, 12 Schweif, 13 Pixel, 14 Brustring, 15 Nordlicht
const kit = (name, pat, jersey, second, trim, shorts, sock, boot, accent) => ({ name, pat, jersey, second, trim, shorts, sock, boot, accent });

/** Je Eintrag [Heim, Auswärts]. */
export const KITS = [
  [kit('Azur', 0, 0x1449c4, 0x0b2a78, 0xf4f6fa, 0xf0f2f6, 0x1449c4, 0xc8f02c, 0x14161c), kit('Azur', 4, 0xeef1f6, 0x1449c4, 0x12307e, 0x1449c4, 0xeef1f6, 0x14161c, 0xc8f02c)],
  [kit('Rubin', 0, 0xb81426, 0x6d0a16, 0xf6f0ea, 0x17161b, 0xb81426, 0xf2f3f5, 0xd8202f), kit('Rubin', 1, 0xf0ece6, 0xd9d2c8, 0xa01222, 0xb81426, 0xf0ece6, 0x17161b, 0xd8202f)],
  [kit('Koralle', 6, 0xf0603a, 0xc22a5a, 0xfff4ea, 0xfff4ea, 0xf0603a, 0x20222b, 0xff9a5c), kit('Koralle', 1, 0x1d2a4a, 0x141d36, 0xff8a63, 0x1d2a4a, 0xf0603a, 0xf2f3f5, 0xf0603a)],
  [kit('Violett', 3, 0x5b2bb8, 0x35157a, 0xf3eefc, 0x35157a, 0x5b2bb8, 0xf4d13a, 0x20103f), kit('Violett', 2, 0xf1ecfa, 0xd3c2f2, 0x4a2098, 0xf1ecfa, 0x5b2bb8, 0x20103f, 0xf4d13a)],
  [kit('Türkis', 2, 0x0fa3a8, 0x0a7f86, 0xf2fbfb, 0x0b3a44, 0x0fa3a8, 0xff7a3d, 0x0b3a44), kit('Türkis', 1, 0xf3e9cf, 0xe4d5ae, 0x0b5a62, 0x0b3a44, 0xf3e9cf, 0x0b3a44, 0x0fa3a8)],
  [kit('Nacht', 6, 0x14161f, 0x2b3350, 0xd8ae4a, 0x14161f, 0x14161f, 0xd8ae4a, 0x0c0d12), kit('Nacht', 4, 0xe2c376, 0x14161f, 0x14161f, 0x14161f, 0xe2c376, 0x14161f, 0xd8ae4a)],
  [kit('Frost', 6, 0xf4f7fb, 0x9cc4ea, 0x16325c, 0x16325c, 0xf1f5fa, 0x2f8fe0, 0x16325c), kit('Frost', 6, 0x16325c, 0x2c68a8, 0xe9f3fc, 0xf1f5fa, 0x16325c, 0xf1f5fa, 0x2f8fe0)],
  [kit('Beere', 4, 0x8c1550, 0xf2a7c3, 0xfdeaf2, 0x3d0a28, 0x8c1550, 0xf4f4f6, 0xf2a7c3), kit('Beere', 5, 0xf6b9cf, 0xf0a0bd, 0x5a0d36, 0x5a0d36, 0xf6b9cf, 0x3d0a28, 0x8c1550)],
  [kit('Splitter', 7, 0x14213f, 0x2f66e0, 0xf2f5fa, 0x14213f, 0xf2f5fa, 0x14213f, 0xc8ff3d), kit('Splitter', 7, 0xf2f5fa, 0x2f66e0, 0x14213f, 0xf2f5fa, 0x14213f, 0xc8ff3d, 0x14213f)],
  [kit('Flutlicht', 8, 0x0c1638, 0x3f6bff, 0xffe66b, 0x0c1638, 0x0c1638, 0xffe66b, 0x3f6bff), kit('Flutlicht', 8, 0xfff3a6, 0xffd21f, 0x141c40, 0xfff3a6, 0x141c40, 0x141c40, 0xffd21f)],
  [kit('Neonwabe', 9, 0x10131c, 0x3d6b12, 0xc8ff3d, 0x10131c, 0x10131c, 0xc8ff3d, 0x10131c), kit('Neonwabe', 9, 0xc9f55a, 0x9fd12a, 0x14200a, 0x14200a, 0xc9f55a, 0x10131c, 0xc8ff3d)],
  [kit('Mitternacht', 11, 0x3a1466, 0x240a44, 0xffd76a, 0x240a44, 0x3a1466, 0xffc93c, 0x240a44), kit('Mitternacht', 11, 0xf4eeff, 0xd9c8f7, 0x3a1466, 0x3a1466, 0xf4eeff, 0x3a1466, 0xffc93c)],
  [kit('Gewitter', 8, 0x434d5a, 0x262d38, 0xffa45c, 0x262d38, 0x434d5a, 0xff6a1f, 0x262d38), kit('Gewitter', 8, 0xff9d5c, 0xf0661a, 0x1c222b, 0x262d38, 0xff9d5c, 0x262d38, 0xff6a1f)],
  [kit('Brandung', 10, 0x0b6f8f, 0x0a4a66, 0xeafcff, 0xeafcff, 0x0b6f8f, 0xeafcff, 0x0b6f8f), kit('Brandung', 10, 0xeafcff, 0x9fdcea, 0x0a4a66, 0x0b6f8f, 0xeafcff, 0x0a4a66, 0xeafcff)],
  [kit('Lavastrom', 9, 0x2a0d10, 0xd8380f, 0xffc27a, 0x2a0d10, 0x2a0d10, 0xff4a12, 0x2a0d10), kit('Lavastrom', 10, 0xff6a3c, 0xc92c0c, 0xfff2e6, 0x2a0d10, 0xff6a3c, 0x2a0d10, 0xff4a12)],
  [kit('Komet', 12, 0x101a52, 0x36c5ff, 0xffffff, 0x101a52, 0x101a52, 0x36c5ff, 0xffffff), kit('Komet', 12, 0xf3f7fc, 0x36a8f0, 0x101a52, 0xf3f7fc, 0xf3f7fc, 0x101a52, 0x36c5ff)],
  [kit('Pixel', 13, 0xd92b7f, 0x5a1450, 0xfff0f8, 0x3a0f38, 0xd92b7f, 0xfff0f8, 0x5a1450), kit('Pixel', 13, 0x2a1238, 0xe0479a, 0xffd9ee, 0x2a1238, 0x2a1238, 0xd92b7f, 0xfff0f8)],
  [kit('Brustring', 14, 0x12603a, 0xf3efe2, 0xe8c65a, 0xf3efe2, 0x12603a, 0x17191f, 0xe8c65a), kit('Brustring', 14, 0xf3efe2, 0x12603a, 0x0d3f27, 0x12603a, 0xf3efe2, 0x17191f, 0xe8c65a)],
  [kit('Nordlicht', 15, 0x0a1430, 0x18c79a, 0xb68cff, 0x0a1430, 0x0a1430, 0x18c79a, 0x7a3df0), kit('Nordlicht', 15, 0xe9fbf5, 0x35cfa6, 0x5b2bb8, 0x0a1430, 0xe9fbf5, 0x5b2bb8, 0x35cfa6)],
  [kit('Obsidian', 7, 0x0f1015, 0x343a47, 0xe2b84a, 0x0f1015, 0x0f1015, 0xe2b84a, 0x0f1015), kit('Obsidian', 7, 0xeadfc4, 0xc9b27a, 0x1b1c22, 0x1b1c22, 0xeadfc4, 0x1b1c22, 0xe2b84a)],
];
/** So viele Entwürfe darf jeder tragen. Alle dahinter sind Belohnungen einer Saison (shared/season.js) und werden nie zufällig verteilt. */
export const OPEN = 9;

export const GOALIE = [
  { pat: 0, jersey: 0xe09a00, second: 0xb87400, trim: 0x1b1d24, shorts: 0x1b1d24, sock: 0xe09a00, boot: 0x1d1f26, accent: 0xf2a900, glove: 0xf0f1f4 },
  { pat: 0, jersey: 0x0f8f5a, second: 0x0a5c3b, trim: 0xf2f4f3, shorts: 0x0b2f22, sock: 0x0f8f5a, boot: 0xf0f0f0, accent: 0x12a86b, glove: 0xf0f1f4 },
  { pat: 0, jersey: 0x8d95a3, second: 0x5f6775, trim: 0x15171d, shorts: 0x23262e, sock: 0x8d95a3, boot: 0xf0f0f0, accent: 0xe04a2f, glove: 0x23262e },
  { pat: 0, jersey: 0xb7e02a, second: 0x86ad12, trim: 0x15171d, shorts: 0x1b2410, sock: 0xb7e02a, boot: 0x15171d, accent: 0xf0f0f0, glove: 0x15171d },
];
export const REFEREE = [
  { pat: 1, jersey: 0x17191f, second: 0x0d0e12, trim: 0xd9e23c, shorts: 0x131419, sock: 0x17191f, boot: 0x101013, accent: 0x30323a, plain: 1 },
  { pat: 1, jersey: 0xe6e04a, second: 0xbdb82e, trim: 0x17191f, shorts: 0x131419, sock: 0x17191f, boot: 0x101013, accent: 0x30323a, plain: 1 },
  { pat: 1, jersey: 0x39a9e8, second: 0x2380b8, trim: 0x17191f, shorts: 0x131419, sock: 0x17191f, boot: 0x101013, accent: 0x30323a, plain: 1 },
];

const rgb = h => [h >> 16 & 255, h >> 8 & 255, h & 255];
/** Farbabstand nach Wahrnehmung ("redmean"), 0 bis etwa 765. */
export function contrast(a, b) { const [r, g, l] = rgb(a), [s, h, m] = rgb(b), k = (r + s) / 2; return Math.sqrt((2 + k / 256) * (r - s) ** 2 + 4 * (g - h) ** 2 + (2 + (255 - k) / 256) * (l - m) ** 2); }
export const MIN_CONTRAST = 230;

/** Trikotnummer eines Entwurfs: Index * 2 + (1 = auswärts). */
export const getKit = n => KITS[n >> 1]?.[n & 1] ?? KITS[0][0];
export const cleanKit = v => (Number.isInteger(v) && v >= 0 && v < KITS.length ? v : 0);
export const cleanNumber = v => (Number.isInteger(v) && v >= 1 && v <= 99 ? v : 0);

/** Wunsch beider Teams → [Trikot Team 0, Trikot Team 1]. Ohne Wunsch (null) wird ein gut unterscheidbares gewählt. */
export function pickKits(a, b, random = Math.random) {
  const far = (x, y) => contrast(getKit(x).jersey, getKit(y).jersey);
  const rival = own => { const all = KITS.map((_, i) => i * 2).filter(i => i >> 1 < OPEN && i >> 1 !== own >> 1 && far(i, own) >= MIN_CONTRAST); return all[Math.floor(random() * all.length)]; };
  if (a === null && b === null) return [0, 2];
  if (a === null) return [rival(b * 2), b * 2];
  if (b === null) return [a * 2, rival(a * 2)];
  const [h, g] = [a * 2, b * 2], pairs = [[h, g], [h, g + 1], [h + 1, g], [h + 1, g + 1]];      // zu ähnlich: erst weicht Team 1 aus, dann Team 0
  return pairs.find(([x, y]) => far(x, y) >= MIN_CONTRAST) || pairs.reduce((x, y) => (far(...y) > far(...x) ? y : x));
}

/** Torwart- und Schiedsrichterkleidung, die sich von beiden Teams abhebt. */
export function pickOthers(k0, k1) {
  const teams = [getKit(k0).jersey, getKit(k1).jersey], score = (j, more = []) => Math.min(...[...teams, ...more].map(t => contrast(t, j)));
  const best = (list, more) => list.reduce((x, y) => (score(y.jersey, more) > score(x.jersey, more) ? y : x));
  const g0 = best(GOALIE, []), g1 = best(GOALIE.filter(g => g !== g0), [g0.jersey]);
  return { goalies: [g0, g1], referee: best(REFEREE, [g0.jersey, g1.jersey]) };
}
