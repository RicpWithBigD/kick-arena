// Regeln für Chattexte, gleich im Browser (Zähler, sofortiger Hinweis) und auf dem Server (maßgeblich).
import { HIDDEN, LONE } from './names.js';

export const MAX_TEXT = 300;
/** Gründe für eine Meldung. Nur hinten erweitern (gespeichert). Reihenfolge und Erklärungen im Fenster: REASONS (fair.js) */
export const WHYS = ['Beleidigung', 'Drohung', 'Spam oder Werbung', 'Belästigung', 'Anstößiger Name', 'Etwas anderes', 'Cheating', 'Matchmanipulation'];
/** Fertige Sätze für unterwegs im Match, wenn keine Zeit zum Tippen ist */
export const QUICK = ['Gut gemacht!', 'Pass!', 'Danke!', 'Sorry!', 'Noch ein Match?'];

/** Text säubern. Liefert '' für alles, was keine gültige Nachricht ist (leer, zu lang, kein Text).
 *  Zeilenumbrüche werden zu Leerzeichen; unsichtbare Zeichen und solche, die die Schreibrichtung umdrehen, fallen weg; übereinandergestapelte Akzente ebenso. HTML bleibt gewöhnlicher Text, den die Anzeige entschärft. */
export function cleanText(v) {
  if (typeof v !== 'string' || v.length > MAX_TEXT * 8) return '';
  const s = v.replace(LONE, '').normalize('NFC').replace(HIDDEN, '').replace(/(\p{Mn}{2})\p{Mn}+/gu, '$1').replace(/\s+/g, ' ').trim();
  return s && /[^\s\u200d\ufe0f\p{Mn}]/u.test(s) && [...s].length <= MAX_TEXT ? s : '';
}
