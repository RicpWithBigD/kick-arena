// Regeln für Spielernamen, gleich im Browser und auf dem Server (maßgeblich). Zwei Namen sollen nie gleich aussehen, nur weil in einem unsichtbare Zeichen stecken.

/** Zeichen ohne Aussehen und solche, die die Schreibrichtung umdrehen */
export const HIDDEN = /[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u206f\u3164\ufeff\uffa0\ufff9-\uffff]/g;
export const LONE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
export const NAME = 12;

/** Name säubern: höchstens 12 Zeichen, '' wenn nichts Sichtbares übrig bleibt. */
export function cleanName(v) {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  const s = String(v).slice(0, 200).replace(LONE, '').normalize('NFC').replace(HIDDEN, '').replace(/[\u200d\ufe00-\ufe0f<>&"]/g, '').replace(/(\p{Mn})\p{Mn}+/gu, '$1').replace(/\s+/g, ' ').trim();
  let out = ''; for (const c of s) { if (out.length + c.length > NAME) break; out += c; } out = out.trim();
  return /[^\s\p{Mn}\p{Z}\p{C}]/u.test(out) ? out : '';
}

const ALIKE = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i', '|': 'i', а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', м: 'm', т: 't', к: 'k', н: 'h', в: 'b', ѕ: 's', ԁ: 'd', α: 'a', ο: 'o', ι: 'i', ε: 'e', κ: 'k', ρ: 'p', τ: 't' };
/** Grobe Gestalt eines Namens: Schreibweisen wie "Adm1n" oder "АDMIN" (kyrillisches A) fallen zusammen. */
export const shape = v => [...String(v ?? '').normalize('NFKD').toLowerCase()].map(c => ALIKE[c] ?? c).join('').replace(/[^a-z]/g, '');
/** Namen, die nach dem Betreiber klingen. Niemand soll sich als Moderation ausgeben können. */
export const reserved = v => /^(admin.*|.*moderator.*|moderation|mod|mods|system|server|support|staff|offiziell|official|.*kickarena.*)$/.test(shape(v));
