// Eigenes Logo und Symbole als Vektoren. Alles selbst gezeichnet, keine fremden Zeichen.

const poly = (dx, parts) => parts.map(p => 'M' + p.map(([x, y]) => `${Math.round((x + dx + (100 - y) * 0.2) * 10) / 10} ${y}`).join('L') + 'Z').join('');      // 0.2 = Neigung
const GLYPH = {
  K: [92, [[0, 0], [25, 0], [25, 40], [60, 0], [92, 0], [51, 47], [90, 100], [59, 100], [34, 64], [25, 74], [25, 100], [0, 100]]],
  I: [25, [[0, 0], [25, 0], [25, 100], [0, 100]]],
  C: [76, [[16, 0], [76, 0], [72, 24], [31, 24], [25, 31], [25, 69], [31, 76], [76, 76], [72, 100], [16, 100], [0, 84], [0, 16]]],
  A: [88, [[27, 0], [61, 0], [88, 100], [61, 100], [57, 82], [31, 82], [27, 100], [0, 100]], [[37, 60], [51, 60], [44, 29]]],
  R: [84, [[0, 0], [66, 0], [82, 16], [82, 46], [68, 60], [84, 100], [56, 100], [43, 64], [25, 64], [25, 100], [0, 100]], [[25, 22], [52, 22], [57, 27], [57, 38], [52, 43], [25, 43]]],
  E: [70, [[0, 0], [70, 0], [64, 23], [25, 23], [25, 38], [60, 38], [55, 60], [25, 60], [25, 77], [72, 77], [66, 100], [0, 100]]],
  N: [80, [[0, 0], [27, 0], [56, 53], [56, 0], [80, 0], [80, 100], [54, 100], [24, 45], [24, 100], [0, 100]]],
};
const word = (t, x = 0) => [t.split('').map(k => { const [w, ...p] = GLYPH[k], d = poly(x, p); x += w + 9; return d; }).join(''), x - 9];
const [KICK, w1] = word('KICK'), [ARENA, w2] = word('ARENA', w1 + 36);
/** Pfade für SVG und Leinwand (Banden, Videowand): KICK, ARENA, Höhe 100, Gesamtbreite. */
export const LOGO = { kick: KICK, arena: ARENA, w: w2 + 20 };

const ball = (x, y, r) => `<g transform="translate(${x} ${y}) scale(${r / 50})"><circle r="50" fill="#fff"/><path d="M0-19 18-6 11 16H-11L-18-6ZM0-50-15-46-13-36 0-29 13-36 15-46ZM47-16 38-2 28-6 24-20 33-30 41-29ZM29 41 17 35 15 23 26 14 39 20 40 30ZM-29 41-17 35-15 23-26 14-39 20-40 30ZM-47-16-38-2-28-6-24-20-33-30-41-29Z" fill="#0a1430"/></g>`;
let nr = 0;
/** Logo: Ein Schuss schneidet durch den Schriftzug und endet im Ball. */
export function logo() {
  const n = nr++, W = LOGO.w, path = `M-14 92C${W * 0.32} 118 ${W * 0.72} 78 ${W + 22} -20`;
  return `<svg class="logo" viewBox="-14 -46 ${W + 72} 158" role="img" aria-label="Kick Arena"><defs><linearGradient id="la${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc0ff"/><stop offset=".5" stop-color="#2f86ff"/><stop offset="1" stop-color="#0f55e8"/></linearGradient><linearGradient id="lk${n}" x1="0" y1="0" x2="0" y2="1"><stop offset=".35" stop-color="#fff"/><stop offset="1" stop-color="#c3d2f0"/></linearGradient><linearGradient id="ls${n}" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#c8ff3d" stop-opacity="0"/><stop offset=".55" stop-color="#c8ff3d"/><stop offset="1" stop-color="#e6ff9e"/></linearGradient>
    <mask id="lm${n}" maskUnits="userSpaceOnUse" x="-20" y="-60" width="${W + 90}" height="190"><path d="M-20-60H${W + 90}V130H-20Z" fill="#fff"/><path d="${path}" fill="none" stroke="#000" stroke-width="11"/></mask></defs>
    <g mask="url(#lm${n})" fill-rule="evenodd"><path d="${KICK}" fill="url(#lk${n})"/><path d="${ARENA}" fill="url(#la${n})"/></g><path d="${path}" fill="none" stroke="url(#ls${n})" stroke-width="3.6"/>${ball(W + 26, -18, 21)}</svg>`;
}

const S = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"', F = 'fill="currentColor"';
const ART = {
  coin: `<circle cx="12" cy="12" r="10.500" fill="#ffc93c"/><circle cx="12" cy="12" r="8" fill="#e09a12"/><path fill="#fff3c4" d="M9.200 7h2.400v3.900L14.800 7h3l-3.700 4.500L18 17h-3l-2.500-3.900-.9 1V17H9.200z" transform="translate(-1.600 0)"/>`,
  bag: `<path ${F} fill-rule="evenodd" d="M8 7V6a4 4 0 018 0v1h4l1 14H3L4 7zm2 0h4V6a2 2 0 00-4 0zM8 10v2.500h2V10zm6 0v2.500h2V10z"/>`,
  ball: `<g stroke-width="2" ${S}><circle cx="12" cy="12" r="9.2"/><path d="M12 7.6l4.1 3-1.6 4.8h-5l-1.6-4.8zM12 7.6V3M16.1 10.6l4.6-1.6M14.5 15.4l2.9 3.9M9.5 15.4l-2.9 3.9M7.9 10.6L3.3 9"/></g>`,
  friends: `<path ${F} d="M12 11.2a3.6 3.6 0 100-7.2 3.6 3.6 0 000 7.2zM5.2 11.6a2.6 2.6 0 100-5.2 2.6 2.6 0 000 5.2zM18.8 11.6a2.6 2.6 0 100-5.2 2.6 2.6 0 000 5.2zM12 12.8c-3.7 0-6 2-6 5V20h12v-2.200c0-3-2.300-5-6-5zM5 13c-2.700.1-4.500 1.700-4.500 4.100V19h4v-1.600c0-1.700.6-3.200 1.700-4.300zM19 13c2.700.1 4.500 1.700 4.500 4.100V19h-4v-1.600c0-1.700-.6-3.200-1.700-4.300z"/>`,
  shirt: `<path ${F} d="M8 3l2 1.300c1.200.8 2.800.8 4 0L16 3l6 3.400-2.200 5L17 10.300V21H7V10.300l-2.800 1.100-2.200-5z"/>`,
  stats: `<path ${F} d="M3 13h4.500v8H3zM9.750 8h4.500v13h-4.500zM16.500 3H21v18h-4.500z"/>`,
  gear: `<path ${F} fill-rule="evenodd" d="M10 2h4l.6 2.700 1.900.8 2.400-1.500 2.800 2.800-1.500 2.400.8 1.900 2.700.6v.6l-.0 3-2.700.6-.8 1.900 1.500 2.400-2.800 2.800-2.400-1.500-1.900.8L14 22h-4l-.6-2.700-1.900-.8-2.400 1.500-2.800-2.800 1.500-2.400-.8-1.900L.3 14v-4l2.700-.6.8-1.900-1.500-2.400 2.800-2.800 2.400 1.500 1.900-.8zM12 8.200a3.800 3.800 0 100 7.600 3.800 3.800 0 000-7.600z"/>`,
  next: `<path stroke-width="2.600" ${S} d="M9 4.500l7 7.500-7 7.500"/>`, back: `<path stroke-width="2.600" ${S} d="M15 4.500L8 12l7 7.500"/>`,
  aim: `<g stroke-width="2" ${S}><circle cx="12" cy="12" r="7.500"/><circle cx="12" cy="12" r="2.200"/><path d="M12 1.800v4.400M12 17.800v4.400M1.800 12h4.400M17.800 12h4.400"/></g>`,
  bot: `<path ${F} fill-rule="evenodd" d="M11 2h2v3h4.500A2.500 2.500 0 0120 7.500v9a2.500 2.500 0 01-2.500 2.500h-11A2.500 2.500 0 014 16.500v-9A2.500 2.500 0 016.500 5H11zM8.700 9.300a1.700 1.700 0 100 3.400 1.700 1.700 0 000-3.400zm6.600 0a1.700 1.700 0 100 3.400 1.700 1.700 0 000-3.400zM8.500 15v1.600h7V15zM1.500 10H3v5H1.500zM21 10h1.500v5H21z"/>`,
  globe: `<g stroke-width="2" ${S}><circle cx="12" cy="12" r="9.200"/><path d="M2.800 12h18.400M12 2.800c-6 5.500-6 12.900 0 18.400M12 2.800c6 5.500 6 12.900 0 18.400"/></g>`,
  crown: `<path ${F} d="M3 7l4.600 4L12 4l4.400 7L21 7l-1.600 11H4.600zM4.600 19.500h14.800V21H4.600z"/>`, check: `<path stroke-width="3" ${S} d="M4.500 12.500l5 5L19.500 7"/>`, plus: `<path stroke-width="3" ${S} d="M12 5v14M5 12h14"/>`, close: `<path stroke-width="2.800" ${S} d="M6 6l12 12M18 6L6 18"/>`,
  share: `<g stroke-width="2" ${S}><path d="M8.500 13.300l7 4M15.500 6.700l-7 4"/><circle cx="6" cy="12" r="2.700"/><circle cx="18" cy="5.300" r="2.700"/><circle cx="18" cy="18.700" r="2.700"/></g>`, swap: `<path stroke-width="2.400" ${S} d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>`,
  cup: `<path ${F} fill-rule="evenodd" d="M6.500 2.500h11V5H21v3.200c0 2.700-1.800 4.400-4.300 4.700-.8 1.600-2 2.700-3.500 3.100V19h3.300v2.500h-9V19h3.300v-3c-1.500-.4-2.700-1.500-3.500-3.100C4.800 12.600 3 10.900 3 8.200V5h3.500zM5 7v1.200c0 1.200.5 2 1.600 2.500-.1-.6-.1-1.200-.1-1.800V7zm14 0h-1.500v1.900c0 .6 0 1.200-.1 1.800 1.100-.5 1.600-1.300 1.600-2.500z"/>`,
  exit: `<path stroke-width="2.400" ${S} d="M10 4H5v16h5M14 8l5 4-5 4M9 12h10"/>`, star: `<path ${F} d="M12 2l2.900 6.300 6.900.8-5.100 4.700 1.400 6.800L12 17.200 5.900 20.600l1.400-6.800L2.200 9.100l6.900-.8z"/>`,
  flame: `<path ${F} fill-rule="evenodd" d="M13 1.500c.6 3.600 6.500 6 6.500 12.300A7.500 7.500 0 0112 21.500a7.500 7.500 0 01-7.500-7.700c0-3 1.700-5 3.200-6.400.2 1.700.9 2.600 1.700 3 .2-3.900 1.500-6.600 3.600-8.900zM12.300 12c-1.600 1.700-2.800 2.800-2.800 4.500a2.600 2.600 0 005.200 0c0-1.700-1.300-2.700-2.400-4.500z"/>`,
  glove: `<path ${F} d="M6 10V5.500a1.300 1.300 0 012.600 0V9h.6V3.700a1.300 1.300 0 012.600 0V9h.6V4.200a1.300 1.300 0 012.600 0V10h.6V6.700a1.200 1.200 0 012.400 0V14c0 1.500-.5 2.500-1.200 3.300H7.200C5 15.500 3.500 13.300 2.300 11.200c-.5-1 .9-1.900 1.800-1.100zM7.500 18.600h9.300v2.900H7.500z"/>`,
  cone: `<path ${F} d="M10.600 3h2.800l1.500 5H9.100zM8.500 10h7l1.300 4.300H7.200zM6.600 16.300h10.800l.6 2H21V21H3v-2.700h3z"/>`,
  medal: `<path ${F} fill-rule="evenodd" d="M5.500 1.500h4l2.500 5 2.500-5h4l-3.700 7.200a6.800 6.800 0 11-5.600 0zM12 10.700a4.200 4.200 0 100 8.400 4.200 4.200 0 000-8.400z"/>`,
  chat: `<path ${F} fill-rule="evenodd" d="M4.500 3h15A2.500 2.500 0 0122 5.500v9a2.500 2.500 0 01-2.500 2.500H11l-5.500 4.500V17h-1A2.500 2.500 0 012 14.500v-9A2.500 2.500 0 014.500 3zM6.500 7v2h11V7zm0 4v2h7.500v-2z"/>`, send: `<path ${F} d="M2.500 3.500L22 12 2.500 20.500 5 13.300 13.500 12 5 10.700z"/>`, more: `<g ${F}><circle cx="5" cy="12" r="2.200"/><circle cx="12" cy="12" r="2.200"/><circle cx="19" cy="12" r="2.200"/></g>`,
  smile: `<g stroke-width="2" ${S}><circle cx="12" cy="12" r="9.200"/><path d="M8 14.200c1.800 2.900 6.200 2.900 8 0M8.800 9.300v.6M15.200 9.300v.6"/></g>`, flag: `<path ${F} d="M5 2.500h2v1h12l-2.500 4.500L19 12.500H7v9H5z"/>`,
  league: `<path ${F} d="M2 20.500v-6h5.500v6zM9.200 20.500V9.500h5.600v11zM16.500 20.500v-15H22v15zM12 1.500l1.100 2.200 2.500.4-1.800 1.700.4 2.500-2.200-1.200-2.200 1.200.4-2.500-1.800-1.700 2.500-.4z"/>`,
  play: `<path ${F} d="M6 3.500l14.500 8.500L6 20.500z"/>`, pause: `<path ${F} d="M5.500 4h4.500v16H5.500zM14 4h4.500v16H14z"/>`, video: `<path ${F} d="M2 6h13.500v12H2zM17 10.500l5-3.500v10l-5-3.500z"/>`, slow: `<g stroke-width="2" ${S}><path d="M12 7v5l3.400 2M4.500 7.500A9 9 0 113 12"/><path d="M4 3v5h5"/></g>`,
  tree: `<path stroke-width="2.200" ${S} d="M3 4h5v6H3M3 14h5v6H3M8 7h5v10H8M13 12h8"/>`,
  lock: `<path ${F} fill-rule="evenodd" d="M7 10V7.500a5 5 0 0110 0V10h1.500v11h-13V10zm2.500 0h5V7.500a2.500 2.500 0 00-5 0zM12 13.500a1.600 1.600 0 00-.8 3V18.500h1.600v-2a1.600 1.600 0 00-.8-3z"/>`,
  copy: `<path stroke-width="2.200" ${S} d="M9 8h11v13H9zM15 8V3H4v13h5"/>`,
  pass: `<path ${F} fill-rule="evenodd" d="M2 5h20v4.500a2.500 2.500 0 000 5V19H2v-4.500a2.500 2.500 0 000-5zM12 7.500l-1.400 3-3.300.4 2.400 2.200-.6 3.200 2.900-1.600 2.900 1.600-.6-3.200 2.400-2.200-3.300-.4z"/>`,
  person: `<path ${F} d="M12 11.500a4.300 4.300 0 100-8.600 4.300 4.300 0 000 8.600zM12 13c-4.500 0-7.500 2.400-7.500 6v2h15v-2c0-3.600-3-6-7.500-6z"/>`,
};
export const icon = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ART[n]}</svg>`;
export const ICONS = Object.keys(ART);

// Rangabzeichen: geschliffenes Wappen mit dem Fünfeck eines Balls. Je höher der Rang, desto mehr Schwingen; die Balken darunter zeigen die Stufe im Rang, ohne Rang die Einstufungsspiele.
const METAL = [['#ffd0a8', '#c97a42', '#7a3f1b'], ['#ffffff', '#b4c2d6', '#5f6f8a'], ['#fff3b8', '#f0b92f', '#94630a'], ['#dcfff3', '#43cfa8', '#0e6e59'], ['#eaf6ff', '#6fbcff', '#2a56d4'], ['#ffd9e2', '#ff4672', '#8f1040'], ['#8492b2', '#4b5979', '#29334e']];
const star = (r, k = 0) => Array.from({ length: 5 }, (_, i) => { const a = (i * 72 - 90 + k) * Math.PI / 180; return `${(50 + Math.cos(a) * r).toFixed(1)} ${(47 + Math.sin(a) * r).toFixed(1)}`; });
const BALL5 = 'M' + star(12.5).join('L') + 'Z', SEAM = star(12.5).map((p, i) => `M${p}L${star(23)[i]}`).join('');
/** code: Rang aus rankOf(), -1 = noch ohne Rang · n: Einstufungsspiele bisher */
export function badge(code, n = 0) {
  const tier = code < 0 ? 6 : Math.floor(code / 3), [a, b, c] = METAL[tier], wings = [0, 0, 1, 2, 3, 3, 0][tier], lit = code < 0 ? n : tier > 4 ? 0 : code % 3 + 1;
  const wing = Array.from({ length: wings }, (_, i) => `<path d="M16 ${25 + i * 13}L${-11 + i * 7} ${13 + i * 15}L${-4 + i * 6} ${28 + i * 13}L16 ${37 + i * 12}Z" fill="${i % 2 ? c : b}"/><path d="M16 ${25 + i * 13}L${-11 + i * 7} ${13 + i * 15}L16 ${31 + i * 13}Z" fill="${a}" opacity=".75"/>`).join('');
  return `<svg class="badge" viewBox="-14 -12 128 128" aria-hidden="true">${wing}${wing ? `<g transform="translate(100 0) scale(-1 1)">${wing}</g>` : ''}${tier === 5 ? `<path d="M30 8L25-10l13 7L50-11l12 8 13-7-5 18L50 1z" fill="#ffd45e"/>` : ''}
    <path d="M50 3L88 17V58L50 99z" fill="${c}"/><path d="M50 3L12 17V58L50 99z" fill="${b}"/><path d="M50 3L88 17 80 23 50 12 20 23 12 17z" fill="${a}"/><path d="M50 12L80 23V55L50 88 20 55V23z" fill="#0a1636"/><path d="M50 12L80 23V55L50 88z" fill="#050c22"/><path d="M20 23l12-4.400L58 79l-8 9-30-33z" fill="${b}" opacity=".28"/><path d="${SEAM}" stroke="${b}" stroke-width="3.600" stroke-linecap="round" fill="none"/><path d="${BALL5}" fill="${code < 0 ? 'none' : a}" stroke="${b}" stroke-width="2.600" stroke-linejoin="round"/>
    ${tier === 5 ? '' : [0, 1, 2].map(i => `<path d="M${26 + i * 17} 103h13l-3 9h-13z" fill="${i < lit ? a : '#ffffff26'}"/>`).join('')}</svg>`;
}
