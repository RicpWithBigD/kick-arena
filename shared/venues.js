// Stadien zur Auswahl. Nur Optik und Klang, das Spielfeld und die Physik sind überall gleich. Aussehen: client/venues.js
export const VENUES = ['Flutlicht-Arena', 'Abendrot', 'Stadtpark', 'Regennacht'];
/** -1 = Zufall */
export const cleanVenue = v => (Number.isInteger(v) && v >= 0 && v < VENUES.length ? v : -1);
export const pickVenue = (v, random = Math.random) => (cleanVenue(v) < 0 ? Math.floor(random() * VENUES.length) : v);
