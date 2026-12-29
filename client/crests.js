// Profilbilder, Embleme und Saisonabzeichen als Vektoren. Alles selbst gezeichnet. Reihenfolge wie AVATARS und EMBLEMS in shared/roster.js, Neues nur hinten.
// Rahmen sind reine Farbverläufe und stehen als .f1, .f2 … in client/season.css.
import { BADGE } from '../shared/roster.js';

const p = (fill, d, x = '') => `<path fill="${fill}" d="${d}" ${x}/>`, c = (fill, x, y, r, m = '') => `<circle fill="${fill}" cx="${x}" cy="${y}" r="${r}" ${m}/>`, bg = (a, b) => p(a, 'M0 0H100V100H0Z') + p(b, 'M0 100L100 38V100Z');
const both = s => s + `<g transform="matrix(-1 0 0 1 100 0)">${s}</g>`, BOLT = 'M57 6L24 56H46L38 94L76 40H53Z', PATCH = 'M0-19 18-6 11 16H-11L-18-6ZM0-50-15-46-13-36 0-29 13-36 15-46ZM47-16 38-2 28-6 24-20 33-30 41-29ZM29 41 17 35 15 23 26 14 39 20 40 30ZM-29 41-17 35-15 23-26 14-39 20-40 30ZM-47-16-38-2-28-6-24-20-33-30-41-29Z';
const PICS = [
  '',
  bg('#0f3fb8', '#1b66ff') + `<g transform="translate(50 50) scale(.66)">${c('#fff', 0, 0, 50)}${p('#0a1430', PATCH)}</g>`,      // Ball
  bg('#0a1a44', '#0d2358') + p('#23417f', 'M4 54Q50 22 96 54V70H4Z') + p('#6d92dc', 'M4 54Q50 22 96 54V59Q50 28 4 59Z') + p('#3f63ad', 'M10 62Q50 38 90 62V70H10Z') + p('#2f9a3f', 'M4 70H96L100 92H0Z') + p('#3db14e', 'M27 70H50V92H20ZM73 70H96L100 92H80Z') + p('none', 'M50 70V92M38 81A12 5 0 0062 81 12 5 0 0038 81', 'stroke="#fff" stroke-width="1.6"') + both(p('#c3d2f0', 'M13 56L15 24H18L20 54Z') + p('#fff6c2', 'M8 14H25V25H8Z')),      // Arena
  bg('#0b2a66', '#103a8c') + both(p('#c9531a', 'M50 40L20 10L16 50Z') + p('#3a1a14', 'M34 34L23 20L21 42Z') + p('#ff8a2b', 'M50 28L16 46L30 74L50 90Z') + p('#fff3e2', 'M50 62L16 47L30 74L50 90Z') + p('#fff', 'M27 48L43 53L38 60Z') + c('#16110f', 38, 55, 3.4)) + p('#1b1310', 'M43 80H57L50 90Z'),      // Fuchs
  bg('#13204f', '#1b2f74') + both(p('#5b4632', 'M50 30L18 12L20 66Q26 90 50 94Z') + p('#8a6b48', 'M50 36L24 24L25 60Q34 84 50 88Z') + c('#f7e7c4', 35, 48, 16) + c('#ffc62b', 35, 48, 11.5) + c('#14100c', 35.500, 48, 6.500) + c('#fff', 38, 45, 2) + p('#d9bd8d', 'M50 74L38 78L42 86L50 88Z')) + p('#ff9d2e', 'M43 56H57L50 71Z'),      // Eule
  bg('#07102b', '#0a1a44') + p('#ffe66b', 'M50 30L-6 104H106Z', 'opacity=".22"') + p('#ffe66b', 'M50 30L22 104H78Z', 'opacity=".30"') + p('#8fa6d6', 'M46 48H54L58 100H42Z') + p('#31477d', 'M22 14H78V50H22Z') + [30, 50, 70].map(x => [23, 41].map(y => c('#fff3a6', x, y, 7.500) + c('#fff', x, y, 4)).join('')).join(''),      // Flutlicht
  bg('#241052', '#3a1a80') + c('#fff', 18, 22, 1.800) + c('#fff', 82, 70, 1.800) + c('#fff', 26, 74, 1.400) + `<g transform="rotate(35 50 50)">${p('#ff5a1f', 'M39 72Q50 112 61 72Z')}${p('#ffd23e', 'M44 72Q50 96 56 72Z')}${p('#c8ff3d', 'M34 50L20 76L38 70ZM66 50L80 76L62 70Z')}${p('#f2f5fa', 'M50 4Q72 30 64 74H36Q28 30 50 4Z')}${p('#c3cfe6', 'M50 4Q72 30 64 74H50Z')}${c('#0f49d6', 50, 38, 9.500)}${c('#8fd0ff', 50, 38, 6)}</g>`,      // Rakete
  bg('#16233f', '#22365f') + both(p('#4d5a70', 'M50 36L24 6L14 52Z') + p('#222b3a', 'M36 32L25 18L21 40Z') + p('#8b99b0', 'M50 26L14 48L24 68L50 94Z') + p('#dfe7f2', 'M50 56L30 52L18 58L28 74L50 94Z') + p('#ffb020', 'M26 48L43 54L36 59Z') + c('#101620', 37.500, 54.500, 2.800)) + p('#141a24', 'M42 78H58L50 89Z'),      // Wolf
  bg('#0a4a66', '#0b6f8f') + p('#8fd6e6', 'M0 76Q12 68 25 76T50 76T75 76T100 76V100H0Z', 'opacity=".55"') + p('#5d7488', 'M4 62Q30 24 82 38L98 50Q82 74 34 72Q14 72 4 62Z') + p('#7d95aa', 'M36 34L56 6Q60 26 66 35Z') + p('#e9f2f7', 'M12 66Q46 70 92 55Q76 76 34 73Q18 72 12 66Z') + p('#fff', 'M58 63L62 70L66 62L70 68.500L74 60L78 66L82 57Z') + c('#0b131a', 76, 46, 3.600) + p('none', 'M52 46V58M46 47V59M40 48V60', 'stroke="#3c5062" stroke-width="2.400" stroke-linecap="round"') + p('#0b6f8f', 'M0 84Q12 77 25 84T50 84T75 84T100 84V100H0Z'),      // Hai
  bg('#2a0d10', '#4a1512') + c('#7d2a1c', 50, 22, 17) + c('#a33b22', 38, 15, 10) + c('#a33b22', 63, 14, 11) + p('#5a3530', 'M36 36H64L96 100H4Z') + p('#3f2320', 'M50 36H64L96 100H50Z') + p('#ff5a1f', 'M36 36H64L70 48L61 46L63 72L53 58L49 88L43 54L35 62L38 45L30 48Z') + p('#ffd23e', 'M42 36H58L60 43L52 42L50 62L46 42L40 43Z') + c('#ff8a2b', 30, 26, 2.600) + c('#ff8a2b', 72, 28, 2.200),      // Vulkan
  bg('#262d38', '#3a4452') + p('#ff6a1f', 'M2 78L36 42L48 66ZM6 40L38 30L34 50Z') + `<g transform="translate(58 46) scale(.62) rotate(14)">${c('#fff', 0, 0, 50)}${p('#1c222b', PATCH)}</g>` + p('#ffd23e', BOLT, 'transform="translate(26 40) scale(.6)" stroke="#262d38" stroke-width="5" stroke-linejoin="round"'),      // Blitzball
];
/** Profilbild. Ohne eigenes Bild (0) zeigt das Spiel das Gesicht des gewählten Spielers. */
export const avatar = i => (PICS[i] ? `<svg class="avt" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${PICS[i]}</svg>` : '');
export const AVATAR_COUNT = PICS.length;

const SHIELD = 'M50 4L90 16V50Q88 80 50 97Q12 80 10 50V16Z', IN = 'M50 12L82 22V50Q80 74 50 88Q20 74 18 50V22Z', shield = (rim, a, b, art) => p(rim, SHIELD) + p(a, IN) + p(b, 'M50 12L82 22V50Q80 74 50 88Z') + art;
const SIGNS = [
  '',
  shield('#ffe66b', '#0c1638', '#14235a', p('#c3d2f0', 'M46 50H54L57 80H43Z') + p('#ffe66b', 'M28 28H72V52H28Z') + [36, 50, 64].map(x => c('#fff', x, 40, 4.600)).join('')),      // Flutlichtmast
  shield('#ffc93c', '#3a1466', '#4d1f85', p('#ffd76a', 'M58 26A25 25 0 1060 74 20 20 0 1158 26Z') + p('#fff', 'M66 36L68.500 43L76 43.500L70 48L72 55L66 51L60 55L62 48L56 43.500L63.500 43Z')),      // Halbmond
  shield('#ff8a2b', '#262d38', '#384250', p('#ffd23e', BOLT, 'transform="translate(17 15) scale(.66)"')),      // Blitz
  shield('#8fe3f2', '#0a4a66', '#0b6f8f', p('#eafcff', 'M20 60Q30 28 56 30Q72 32 70 46Q62 38 54 44Q48 52 62 60Z') + p('#8fe3f2', 'M20 64H80Q74 72 66 76H34Q24 72 20 64Z')),      // Welle
];
const TONES = [['#ffd45e', '#0f49d6', '#1b66ff'], ['#ffb27a', '#5b2a18', '#8c3d1c'], ['#c8ff3d', '#17451f', '#23672d'], ['#d9c8f7', '#3a1466', '#5a2496']];
/** Emblem neben dem Namen. Ab BADGE: Abzeichen einer Saison mit ihrer Nummer. */
export function emblem(i) {
  if (i > BADGE) { const n = i - BADGE, [rim, a, b] = TONES[(n - 1) % TONES.length]; return `<svg class="emb" viewBox="0 0 100 100" role="img" aria-label="Saisonabzeichen ${n}">${p(rim, 'M50 2L61 14L77 8L80 25L96 31L89 47L98 62L83 70L80 87L63 84L50 97L37 84L20 87L17 70L2 62L11 47L4 31L20 25L23 8L39 14Z')}${c(a, 50, 49, 33)}${p(b, 'M50 16A33 33 0 0150 82Z')}<text x="50" y="66" text-anchor="middle" fill="#fff" font-family="'Barlow Condensed',sans-serif" font-weight="700" font-size="${n > 9 ? 42 : 50}">${n}</text></svg>`; }
  return SIGNS[i] ? `<svg class="emb" viewBox="0 0 100 100" aria-hidden="true">${SIGNS[i]}</svg>` : '';
}
export const EMBLEM_COUNT = SIGNS.length;

// ---------- Trikots ----------
const SHIRT = 'M30 8 40 14Q50 19 60 14L70 8 94 22 85 42 74 37V92H26V37L15 42 6 22Z', css = v => '#' + v.toString(16).padStart(6, '0'), rows = f => [0, 1, 2, 3, 4, 5].map(f).join('');
let shirtId = 0;
/** Trikot als kleines Bild. k: Eintrag aus KITS (shared/kits.js), Muster wie kitShader() in client/figure.js */
export function shirt(k) {
  const a = css(k.jersey), b = css(k.second), id = 's' + shirtId++, hex = (x, y) => `M${x} ${y - 9}l7.800 4.500v9l-7.800 4.500-7.800-4.500v-9z`;
  const art = [`<path d="M36 0V99M50 0V99M64 0V99" stroke="${b}" stroke-width="3" opacity=".5"/>`, '', `<path d="M0 30H99M0 52H99M0 74H99" stroke="${b}" stroke-width="11"/>`, `<path d="M50 0H99V99H50Z" fill="${b}"/>`, `<path d="M20 88 80 24" stroke="${b}" stroke-width="13"/>`, `<path d="M34 0V99M50 0V99M66 0V99M18 0V99M82 0V99" stroke="${b}" stroke-width="8"/>`, `<path d="M0 0H99V99H0Z" fill="url(#g${id})"/>`, `<path d="M22 84 34 50 40 62 32 96ZM66 92 78 52 82 66 74 98ZM30 40 44 20 40 38ZM60 34 72 14 70 36Z" fill="${b}"/><path d="M40 92 50 66 52 80 46 98ZM60 74 66 48 70 58Z" fill="${css(k.trim)}"/>`,
    `<path d="${rows(n => `M2 ${20 + n * 15}l12-9 12 9 12-9 12 9 12-9 12 9 12-9 12 9`)}" fill="none" stroke="${b}" stroke-width="7"/>`, `<path d="${rows(n => rows(q => (n < 5 ? hex(11 + q * 15.600 + (n % 2) * 7.800, 34 + n * 13.500) : '')))}" fill="none" stroke="${b}" stroke-width="2.400"/>`, `<path d="${rows(n => `M-4 ${28 + n * 14}q9-9 18 0t18 0 18 0 18 0 18 0 18 0`)}" fill="none" stroke="${b}" stroke-width="6.500"/>`, `<path d="${rows(n => rows(q => `M${2 + q * 24 + (n % 2) * 12} ${8 + n * 14}h12v14h-12z`))}" fill="${b}"/>`][k.pat];
  return `<svg class="shirt" viewBox="0 0 100 100" aria-hidden="true"><defs><clipPath id="${id}"><path d="${SHIRT}"/></clipPath><linearGradient id="g${id}" x2="0" y2="1"><stop offset=".2" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><g clip-path="url(#${id})"><path d="${SHIRT}" fill="${a}"/>${art}</g><path d="${SHIRT}" fill="none" stroke="${css(k.trim)}" stroke-width="3" stroke-linejoin="round"/></svg>`;
}
