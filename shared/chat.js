// Regeln für Chattexte, gleich im Browser (Zähler, sofortiger Hinweis) und auf dem Server (maßgeblich).

export const MAX_TEXT = 300;
/** Gründe für eine Meldung. Nur hinten erweitern (gespeichert). */
export const WHYS = ['Beleidigung', 'Drohung', 'Spam oder Werbung', 'Belästigung', 'Anstößiger Name', 'Etwas anderes'];
/** Fertige Sätze für unterwegs im Match, wenn keine Zeit zum Tippen ist */
export const QUICK = ['Gut gemacht!', 'Pass!', 'Danke!', 'Sorry!', 'Noch ein Match?'];

/** Text säubern. Liefert '' für alles, was keine gültige Nachricht ist (leer, zu lang, kein Text).
 *  Zeilenumbrüche werden zu Leerzeichen; unsichtbare Zeichen und solche, die die Schreibrichtung umdrehen, fallen weg; übereinandergestapelte Akzente ebenso. HTML bleibt gewöhnlicher Text, den die Anzeige entschärft. */
export function cleanText(v) {
  if (typeof v !== 'string' || v.length > MAX_TEXT * 8) return '';
  const s = v.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').normalize('NFC').replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u206f\u3164\ufeff\uffa0\ufff9-\uffff]/g, '').replace(/(\p{Mn}{2})\p{Mn}+/gu, '$1').replace(/\s+/g, ' ').trim();
  return s && /[^\s\u200d\ufe0f\p{Mn}]/u.test(s) && [...s].length <= MAX_TEXT ? s : '';
}
