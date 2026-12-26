// Alle Geräusche werden beim Laden berechnet (bake), es sind keine Sounddateien und keine Lizenzen nötig.
// Weg des Tons: Geräusch → Effekte/Publikum → Gesamtlautstärke → Begrenzer. Ein Teil geht zusätzlich durch den Stadionhall.
import { phone } from './touch.js';

// Handys geben mit 48 kHz aus: gleiche Rate, damit nichts umgerechnet werden muss. AIR: Anteil des Atemrauschens in den Publikumsreaktionen.
const RATE = phone ? 48000 : 44100, AIR = phone ? 0.15 : 1, buf = {}, vol = { all: 0.7, fx: 1, crowd: 0.8 }, ear = { x: 0, z: 0, rx: 0, rz: 1 };
let ctx = null, bus = null, loops = {}, hall = null, baking = null, broken = 0, silent = null, meter = null, venue = { crowd: 1, wet: 0.3, rain: 0 }, chantAt = 0, joyAt = 0;
const rnd = (a = 1, b = 0) => b + Math.random() * (a - b), pick = l => l[Math.floor(Math.random() * l.length)];

// ---------- Berechnung der Geräusche ----------
const offline = (len, draw) => { const o = new OfflineAudioContext(2, Math.ceil(len * RATE), RATE); draw(o); return o.startRendering(); };
function noise(o, len) { const b = o.createBuffer(1, Math.ceil(len * o.sampleRate), o.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
const chain = (...n) => { for (let i = 1; i < n.length; i++) n[i - 1].connect(n[i]); return n[n.length - 1]; };
const filt = (o, type, f, q = 0.7) => { const n = o.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
const gain = (o, v = 0) => { const g = o.createGain(); g.gain.value = v; return g; };
const pan = (o, v) => { const p = o.createStereoPanner(); p.pan.value = v; return p; };
/** Hüllkurve aus [Zeit, Wert]-Paaren */
const shape = (g, t, pts) => { g.gain.setValueAtTime(pts[0][1], t + pts[0][0]); for (const [a, v] of pts.slice(1)) g.gain.linearRampToValueAtTime(v, t + a); };
function burst(o, to, t, len, type, f, q, v, attack = 0.001) { const s = o.createBufferSource(), g = gain(o); s.buffer = noise(o, len + 0.02); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + attack); g.gain.exponentialRampToValueAtTime(v * 0.001, t + len); chain(s, filt(o, type, f, q), g, to); s.start(t); }
function thud(o, to, t, f0, f1, len, v) { const s = o.createOscillator(), g = gain(o); s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(f1, t + len * 0.55); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.002); g.gain.exponentialRampToValueAtTime(v * 0.001, t + len); chain(s, g, to); s.start(t); s.stop(t + len); }

const VOWEL = { a: [[730, 5, 1], [1150, 7, 0.6], [2500, 9, 0.22]], o: [[480, 5, 1], [860, 7, 0.45], [2450, 9, 0.1]], u: [[330, 5, 1], [720, 7, 0.28], [2300, 9, 0.05]], e: [[520, 5, 1], [1750, 8, 0.42], [2500, 9, 0.2]] };
/** Stimmengruppe: n Einzelstimmen mit eigener Tonhöhe, Unruhe und Hüllkurve durch die Resonanzen eines Vokals. */
function voices(o, to, { n, vowel, len, env, glide = () => 1, spread = 0.9, breath = 0.25, level = 1 }) {
  for (let k = 0; k < 6; k++) {
    const mix = gain(o, 1), out = pan(o, rnd(spread, -spread)), size = rnd(1.16, 0.93); out.connect(to);
    for (const [f, q, v] of VOWEL[vowel]) chain(mix, filt(o, 'bandpass', f * size, q), gain(o, v * level * 3 / Math.sqrt(n)), out);
    for (let i = k; i < n; i += 6) {
      const s = o.createOscillator(), g = gain(o), high = Math.random() < 0.25, f = high ? rnd(330, 210) : rnd(210, 105); s.type = 'sawtooth';
      for (let t = 0; t < len; t += 0.09) s.frequency[t ? 'linearRampToValueAtTime' : 'setValueAtTime'](f * glide(t / len) * rnd(1.035, 0.965), t);
      env(g, i); chain(s, g, mix); s.start(0); s.stop(len);
    }
    const s = o.createBufferSource(), g = gain(o); s.buffer = noise(o, len); env(g, k); chain(s, g, gain(o, breath * AIR * Math.sqrt(n)), mix); s.start(0);
  }
}
/** Publikum fürs Handy: einzelne Menschen, die Silben rufen und Pausen machen, statt vieler Dauerstimmen. Kleine Lautsprecher lassen den Bass weg;
 *  von einem gleichmäßigen Stimmenteppich bleibt dort nur Rauschen übrig. Stimmhöhe ohne Zittern, kein Atemrauschen, nahe und ferne Rufer.
 *  syl: Silbendauer, rest: Pause, run: Silben am Stück (je [von, bis]) */
function people(o, to, { n, len, syl, rest, run, pitch = 1, bright = 3000 }) {
  const far = filt(o, 'lowpass', bright, 0.5), wave = gain(o, 0.8); chain(far, wave, to);
  for (let t = 1; t < len; t += rnd(3.2, 1.4)) wave.gain.setTargetAtTime(rnd(1.15, 0.5), t, 0.5);      // gemeinsames An- und Abschwellen
  for (let i = 0; i < n; i++) {
    const s = o.createOscillator(), g = gain(o), out = pan(o, rnd(0.9, -0.9)), near = 0.22 + 0.78 * Math.random() ** 3, size = rnd(1.14, 0.94), base = (Math.random() < 0.3 ? rnd(300, 210) : rnd(190, 115)) * pitch;
    const form = VOWEL.a.map(([f, q]) => { const b = filt(o, 'bandpass', f * size, q), v = gain(o); chain(s, b, v, g); return [b, v]; }); s.type = 'sawtooth'; chain(g, out, far);
    for (let t = rnd(rest[1]); t < len;) {
      const count = Math.round(rnd(run[1], run[0])), mood = rnd(1, 0.45) * near, top = rnd(1.22, 1.04);
      for (let k = 0; k < count && t < len; k++) {
        const d = rnd(syl[1], syl[0]), f = base * top * (1 - 0.2 * k / count), up = Math.min(0.09, d * 0.3), vowel = VOWEL[pick(['a', 'a', 'o', 'e'])];
        form.forEach(([b, v], j) => { b.frequency.setTargetAtTime(vowel[j][0] * size, t, 0.025); v.gain.setTargetAtTime(vowel[j][2], t, 0.025); });
        s.frequency.setTargetAtTime(f * rnd(1.12, 1.02), t, 0.05); s.frequency.setTargetAtTime(f * 0.94, t + d * 0.45, d * 0.35);
        g.gain.setTargetAtTime(mood * rnd(1, 0.6), t, up / 3); g.gain.setTargetAtTime(mood * 0.05, t + d * 0.62, d * 0.1); t += d;
      }
      g.gain.setTargetAtTime(0, t, 0.05); t += rnd(rest[1], rest[0]);
    }
    s.start(0);
  }
}
const clapInto = (o, to, t, v) => burst(o, to, t, rnd(0.05, 0.025), 'bandpass', rnd(1900, 850), rnd(2.2, 1.1), v, 0.0008);
/** Nahtlose Schleife: Das Ende wird in den Anfang übergeblendet. */
export function loopable(b, fade) {
  const n = b.length - Math.floor(fade * RATE), f = b.length - n, out = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: RATE });
  for (let c = 0; c < 2; c++) { const s = b.getChannelData(c), d = out.getChannelData(c); d.set(s.subarray(0, n)); for (let i = 0; i < f; i++) { const x = i / f * Math.PI / 2; d[i] = s[i] * Math.sin(x) + s[n + i] * Math.cos(x); } }
  return out;
}
/** Bringt jedes Geräusch auf eine feste Spitze, damit die Mischung planbar bleibt. */
function level(b, peak) { let m = 0; for (let c = 0; c < b.numberOfChannels; c++) for (const v of b.getChannelData(c)) m = Math.max(m, Math.abs(v)); const k = m ? peak / m : 0; for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= k; } return b; }

/** Dauerschleifen nach Durchschnittslautstärke statt nach Spitze: Lebendiges Gemurmel hat höhere Spitzen und wäre sonst zu leise. */
function loudness(b, rms) { let s = 0, m = 0; for (let c = 0; c < 2; c++) for (const v of b.getChannelData(c)) { s += v * v; m = Math.max(m, Math.abs(v)); } return level(b, Math.min(1.2, m * rms / Math.sqrt(s / b.length / 2 || 1))); }

/** Rechnet die Geräusche aus. Scheitert eines, wird es einmal wiederholt und sonst übersprungen, der Rest bleibt hörbar.
 *  Auf dem Handy laufen höchstens zwei gleichzeitig, damit das Spiel dabei nicht ruckelt. */
async function jobs(list) {
  const queue = [...list], work = async () => {
    for (let job; (job = queue.shift());) {
      try { await job(); } catch { await new Promise(r => setTimeout(r, 300)); try { await job(); } catch (e) { broken++; console.error('Klang', e); } }
      if (ctx) wire();
    }
  };
  await Promise.all(Array.from({ length: phone ? 2 : list.length }, work));
}
export function bake() {
  return baking ??= (async () => {
    const one = async (name, peak, len, draw, n = 1) => { const l = []; for (let i = 0; i < n; i++) l.push(level(await offline(len, o => draw(o, o.destination, i)), peak)); buf[name] = l; };
    // Ball und Körper: tiefer Schlag plus kurzes Lederklatschen, je drei Varianten gegen Eintönigkeit
    await jobs([
      () => one('kick', 0.9, 0.3, (o, d) => { thud(o, d, 0, rnd(190, 165), 48, 0.2, 1); burst(o, d, 0, 0.028, 'bandpass', rnd(2300, 1700), 0.9, 1.1); burst(o, d, 0.002, 0.07, 'lowpass', 750, 0.7, 0.9); }, 3),
      () => one('pass', 0.6, 0.2, (o, d) => { thud(o, d, 0, rnd(215, 185), 70, 0.12, 0.9); burst(o, d, 0, 0.02, 'bandpass', rnd(1900, 1400), 0.9, 0.7); }, 3),
      () => one('touch', 0.3, 0.12, (o, d) => { thud(o, d, 0, rnd(190, 160), 90, 0.07, 0.6); burst(o, d, 0, 0.016, 'bandpass', 1300, 0.8, 0.4); }, 3),
      () => one('bounce', 0.55, 0.22, (o, d) => { thud(o, d, 0, rnd(150, 130), 58, 0.15, 0.9); burst(o, d, 0, 0.05, 'lowpass', 900, 0.7, 0.5); }, 3),
      () => one('board', 0.8, 0.5, (o, d) => { thud(o, d, 0, 120, 52, 0.26, 1); burst(o, d, 0, 0.16, 'bandpass', rnd(460, 360), 1.6, 1.5); for (const f of [212, 337, 518]) thud(o, d, 0.004, f, f * 0.98, 0.3, 0.16); }, 2),
      () => one('post', 0.8, 1.6, (o, d) => { for (const [f, l, v] of [[612, 1.4, 0.5], [1021, 1.1, 0.42], [1684, 0.8, 0.3], [2473, 0.5, 0.2], [3390, 0.3, 0.12]]) { thud(o, d, 0, f, f * 0.999, l, v); thud(o, d, 0, f * 1.004, f * 1.003, l * 0.8, v * 0.6); } burst(o, d, 0, 0.03, 'highpass', 1800, 0.7, 0.8); thud(o, d, 0, 160, 60, 0.12, 0.7); }),
      () => one('glove', 0.75, 0.25, (o, d) => { burst(o, d, 0, 0.05, 'bandpass', rnd(1050, 850), 0.8, 1.4); thud(o, d, 0, 150, 62, 0.13, 0.8); burst(o, d, 0.03, 0.1, 'bandpass', 2400, 0.7, 0.2); }, 2),
      () => one('slide', 0.7, 0.6, (o, d) => { burst(o, d, 0, 0.42, 'bandpass', 900, 0.6, 0.7, 0.05); burst(o, d, 0.01, 0.3, 'highpass', 3200, 0.7, 0.22, 0.04); thud(o, d, 0.05, 130, 50, 0.16, 1); burst(o, d, 0.05, 0.03, 'bandpass', 1500, 0.8, 0.8); }, 2),
      () => one('swish', 0.35, 0.25, (o, d) => { for (const t of [0, 0.08]) burst(o, d, t, 0.09, 'bandpass', 3000, 0.7, 0.6, 0.02); }, 2),
      () => one('net', 0.5, 0.9, (o, d) => { burst(o, d, 0, 0.5, 'bandpass', 2600, 0.5, 0.7, 0.02); for (let i = 0; i < 26; i++) burst(o, d, rnd(0.45), 0.02, 'bandpass', rnd(5200, 2200), 2, rnd(0.4)); thud(o, d, 0.02, 110, 55, 0.15, 0.4); }),
      () => one('whistle', 0.5, 1.1, (o, d) => {                      // Trillerpfeife: drei Töne, die Kugel unterbricht den Luftstrom etwa 40-mal pro Sekunde
        const g = gain(o), t = gain(o, 0.62), l = o.createOscillator(), lg = gain(o, 0.38); l.frequency.setValueAtTime(30, 0); l.frequency.linearRampToValueAtTime(43, 0.12); chain(l, lg, t.gain); l.start();
        for (const [f, v] of [[2790, 0.5], [2965, 0.45], [5710, 0.07]]) { const s = o.createOscillator(), dg = gain(o, 26); s.frequency.setValueAtTime(f * 0.93, 0); s.frequency.exponentialRampToValueAtTime(f, 0.035); chain(l, dg, s.frequency); chain(s, gain(o, v), t); s.start(); }
        const s = o.createBufferSource(); s.buffer = noise(o, 1.1); chain(s, filt(o, 'bandpass', 3000, 2.5), gain(o, 0.35), t); s.start(); shape(g, 0, [[0, 0], [0.018, 1], [0.9, 0.92], [1.05, 0]]); chain(t, g, d);
      }),
    ]);
    // Publikum
    const swell = (a, hold, end) => g => { const d = rnd(0.28); shape(g, 0, [[0, 0], [d, 0], [d + a * rnd(1.4, 0.7), rnd(1, 0.5)], [hold * rnd(1.1, 0.8), rnd(0.9, 0.4)], [end * rnd(1, 0.86), 0]]); };
    await jobs([
      () => one('roar', 0.95, 5.6, (o, d) => { voices(o, d, { n: 54, vowel: 'a', len: 5.6, env: swell(0.28, 2.3, 5.5), glide: x => 1.12 + Math.sin(Math.min(1, x * 5) * 1.57) * 0.42 - x * 0.3, breath: 0.5 }); voices(o, d, { n: 24, vowel: 'e', len: 5.6, env: swell(0.4, 1.8, 5), glide: x => 1.5 - x * 0.4, level: 0.5 }); for (let i = 0; i < 260; i++) clapInto(o, d, rnd(5.2, 0.9), rnd(0.16, 0.04)); }),
      () => one('ooh', 0.7, 2.4, (o, d) => voices(o, d, { n: 42, vowel: 'u', len: 2.4, env: swell(0.14, 0.8, 2.3), glide: x => 1.42 - x * 0.62, breath: 0.35 })),
      () => one('groan', 0.6, 2.6, (o, d) => voices(o, d, { n: 36, vowel: 'o', len: 2.6, env: swell(0.25, 0.9, 2.5), glide: x => 1.05 - x * 0.35, breath: 0.4 })),
      () => one('boo', 0.6, 3, (o, d) => { voices(o, d, { n: 36, vowel: 'u', len: 3, env: swell(0.35, 1.6, 2.9), glide: x => 0.98 - x * 0.12, breath: 0.2 }); for (let i = 0; i < 5; i++) { const s = o.createOscillator(), g = gain(o), t = rnd(1.4, 0.2), f = rnd(2300, 1700); s.frequency.setValueAtTime(f, t); s.frequency.linearRampToValueAtTime(f * 1.25, t + 0.2); s.frequency.linearRampToValueAtTime(f * 0.8, t + 0.7); shape(g, t, [[0, 0], [0.08, 0.018], [0.5, 0.014], [0.75, 0]]); chain(s, g, pan(o, rnd(0.9, -0.9)), d); s.start(t); s.stop(t + 0.8); } }),
      () => one('applause', 0.6, 3.4, (o, d) => { for (let i = 0; i < 30; i++) { const p = pan(o, rnd(0.9, -0.9)), f = rnd(0.27, 0.17), v = rnd(0.5, 0.15); p.connect(d); const end = rnd(3.2, 1.6); for (let t = rnd(0.35); t < end; t += f * rnd(1.08, 0.92)) clapInto(o, p, t, v * Math.min(1, (end - t) * 1.5)); } }),
      () => one('chant', 0.6, 8.2, (o, d, k) => {                    // Klatschrhythmen mit Trommel und Zuruf
        const beat = [0.46, 0.42][k], hits = [[0, 1, 2, 2.5, 3, 4, 4.5, 5, 5.5, 6, 7], [0, 0.5, 1, 2, 2.5, 3, 4, 4.5, 5, 5.5, 6]][k], shout = [[6, 7], [6]][k];
        for (let r = 0; r < 2; r++) { const at = r * 8.5 * beat; for (const h of hits) { for (let i = 0; i < 16; i++) clapInto(o, d, Math.max(0, at + h * beat + 0.04 + rnd(0.035, -0.035)), rnd(0.4, 0.12)); thud(o, d, at + h * beat + 0.04, 105, 58, 0.22, 0.75); } }
        const calls = [0, 1].flatMap(r => shout.map(h => (r * 8.5 + h) * beat));
        voices(o, d, { n: 30, vowel: 'e', len: 8.2, level: 1.4, breath: 0.15, glide: () => 1.25, env: g => { g.gain.setValueAtTime(0, 0); for (const c of calls) { const t = c + rnd(0.07, 0.01); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(rnd(1, 0.5), t + 0.05); g.gain.linearRampToValueAtTime(0, t + 0.3); } } });
      }, 2),
      () => phone ? offline(21, o => people(o, o.destination, { n: 22, len: 21, syl: [0.13, 0.3], rest: [0.5, 2.6], run: [3, 8] })).then(b => { buf.murmur = [loudness(loopable(b, 1.5), 0.1)]; }) :
        offline(11, o => { const low = filt(o, 'lowpass', 1500, 0.5); low.connect(o.destination); const talk = g => { g.gain.setValueAtTime(rnd(0.4), 0); for (let t = rnd(0.3); t < 11; t += rnd(0.34, 0.12)) g.gain.linearRampToValueAtTime(Math.random() < 0.3 ? 0.02 : rnd(1, 0.15), t); }; for (const vowel of ['a', 'o', 'e']) voices(o, low, { n: 18, vowel, len: 11, env: talk, breath: 0.5 }); }).then(b => { buf.murmur = [level(loopable(b, 1.5), 0.6)]; }),
      () => phone ? offline(14.5, o => people(o, o.destination, { n: 20, len: 14.5, syl: [0.45, 1.3], rest: [0.35, 1.5], run: [1, 3], pitch: 1.3, bright: 3600 })).then(b => { buf.cheer = [loudness(loopable(b, 1.2), 0.125)]; }) :
        offline(7.5, o => voices(o, o.destination, { n: 48, vowel: 'a', len: 7.5, env: g => { g.gain.setValueAtTime(rnd(0.8, 0.3), 0); for (let t = rnd(0.5); t < 7.5; t += rnd(0.9, 0.35)) g.gain.linearRampToValueAtTime(rnd(1, 0.3), t); }, glide: () => 1.22, breath: 0.6 })).then(b => { buf.cheer = [level(loopable(b, 1.2), 0.6)]; }),
      () => offline(6, o => { const s = o.createBufferSource(); s.buffer = noise(o, 6); chain(s, filt(o, 'highpass', 900, 0.4), filt(o, 'lowpass', phone ? 2600 : 6500, 0.4), gain(o, phone ? 0.16 : 0.4), o.destination); s.start(); for (let i = 0; i < 420; i++) { const p = pan(o, rnd(0.95, -0.95)); p.connect(o.destination); burst(o, p, rnd(5.9), 0.012, 'bandpass', rnd(5200, 1600), 3, rnd(0.9, 0.2)); } }).then(b => { buf.rain = [level(loopable(b, 0.8), 0.5)]; }),
      () => offline(2.2, o => { for (const p of [-1, 1]) { const q = pan(o, p); q.connect(o.destination); const s = o.createBufferSource(), g = gain(o), l = filt(o, 'lowpass', 5200); s.buffer = noise(o, 2.2); g.gain.setValueAtTime(0, 0); g.gain.setValueAtTime(0.5, 0.03); g.gain.exponentialRampToValueAtTime(0.0008, 2.1); l.frequency.setValueAtTime(5200, 0); l.frequency.exponentialRampToValueAtTime(700, 1.6); chain(s, l, g, q); s.start(); for (const t of [0.085, 0.14, 0.21, 0.29]) burst(o, q, t + rnd(0.02), 0.03, 'lowpass', 2600, 0.7, 1.4 - t * 3); } }).then(b => { buf.hall = [b]; }),
    ]);
  })();
}

// ---------- Wiedergabe ----------
/** iPhone: Der Stummschalter an der Seite schaltet sonst jeden Web-Klang ab. Neuere Geräte lassen sich darum bitten, ältere brauchen ein stummes Audio-Element. */
function speaker() {
  if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch { /* egal */ } return; }
  if (!/iP(hone|ad|od)/.test(navigator.userAgent) && !(/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return;
  if (!silent) {
    const n = 4000, d = new DataView(new ArrayBuffer(44 + n)), s = (p, x) => [...x].forEach((c, i) => d.setUint8(p + i, c.charCodeAt(0)));
    s(0, 'RIFF'); d.setUint32(4, 36 + n, true); s(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); s(36, 'data'); d.setUint32(40, n, true); for (let i = 0; i < n; i++) d.setUint8(44 + i, 128);
    silent = new Audio(URL.createObjectURL(new Blob([d.buffer], { type: 'audio/wav' }))); silent.loop = true; silent.setAttribute('playsinline', '');
  }
  if (silent.paused) silent.play().catch(() => {});
}
/** Bei jeder Berührung, jedem Klick und Tastendruck aufrufen: Browser erlauben Ton erst danach und unterbrechen ihn z. B. bei Anrufen wieder. */
export function unlock() {
  if (ctx?.state === 'running' && !silent?.paused) return;
  try {
    if (phone) speaker();
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: RATE, latencyHint: phone ? 'balanced' : 'interactive' });      // Handy: etwas größerer Puffer gegen Knistern; der Hall braucht dieselbe Abtastrate wie die berechneten Geräusche
      const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = 0.002; lim.release.value = 0.18;
      bus = { all: gain(ctx, vol.all), fx: gain(ctx, vol.fx), crowd: gain(ctx, vol.crowd), bed: phone ? gain(ctx, vol.crowd) : null, ui: gain(ctx, 1), wet: gain(ctx, venue.wet), rain: gain(ctx, 0) };
      if (phone) bus.bed.connect(bus.all); else bus.bed = bus.crowd;      // bed: Dauerschleifen. Am Handy ohne Stadionhall, er würde sonst ununterbrochen rechnen (siebenfache Last) und den Ton aussetzen lassen
      for (const k of ['fx', 'crowd', 'ui', 'rain']) bus[k].connect(bus.all);
      if (phone) { const low = filt(ctx, 'lowshelf', 170); low.gain.value = -7; chain(bus.all, low, gain(ctx, 2.1), lim); } else bus.all.connect(lim);      // kleine Lautsprecher: weniger Bass, den sie nicht können, dafür lauter
      meter = ctx.createAnalyser(); meter.fftSize = 2048; chain(lim, ctx.destination); lim.connect(meter);
      const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, RATE); chain(s, ctx.destination); s.start();      // ältere iPhones geben den Ton erst nach einem Startsignal frei
      wire(); bake();
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch (e) { console.error('Klang', e); ctx?.close().catch(() => {}); ctx = null; loops = {}; hall = null; }
}
function wire() {
  if (!hall && buf.hall) { hall = ctx.createConvolver(); hall.buffer = buf.hall[0]; chain(bus.fx, bus.wet, hall, bus.all); chain(bus.crowd, gain(ctx, 0.12), hall); }
  const loop = (name, to) => { const s = ctx.createBufferSource(), g = gain(ctx); s.buffer = buf[name][0]; s.loop = true; chain(s, g, to); s.start(0, rnd(s.buffer.duration)); return g; };
  for (const [name, to] of [['murmur', bus.bed], ['cheer', bus.bed], ['rain', bus.rain]]) if (buf[name] && !loops[name]) loops[name] = loop(name, to);
}
/** Handy: Ton ruht, solange das Spiel im Hintergrund ist. */
export function background(hidden) { if (!ctx) return; if (hidden) { ctx.suspend().catch(() => {}); silent?.pause(); } else { ctx.resume().catch(() => {}); if (silent) speaker(); } }
/** Spielt eine Probe und misst, ob am Ausgang wirklich ein Signal ankommt. */
export async function testSound() {
  unlock(); for (let i = 0; i < 30 && (ctx?.state !== 'running' || !buf.whistle); i++) await new Promise(r => setTimeout(r, 100));
  if (!ctx) return 'Dieser Browser kann keinen Ton erzeugen.';
  if (ctx.state !== 'running') return 'Der Browser hat den Ton noch nicht freigegeben. Bitte noch einmal tippen.';
  if (!vol.all) return 'Die Lautstärke im Spiel steht auf null.';
  play('whistle', 0.6, { end: 0.5, rate: 1, to: 'ui' }); play('kick', 1.1, { at: 0.7, to: 'ui' }); blip(880, 0.2, 0.3, 1); let top = 0; const d = new Float32Array(meter.fftSize);
  for (let i = 0; i < 24; i++) { await new Promise(r => setTimeout(r, 50)); meter.getFloatTimeDomainData(d); for (const v of d) top = Math.max(top, Math.abs(v)); }
  if (top < 0.02) return 'Es kommt kein Signal an. Bitte die Seite neu laden.';
  return 'Das Spiel gibt Ton aus. Hörst du nichts: Medienlautstärke hochdrehen, Stummschalter und Bluetooth prüfen.' + (broken ? ` (${broken} Klänge fehlen)` : '');
}
/** Lautstärken: all = gesamt, fx = Spielgeräusche, crowd = Publikum (0 bis 1) */
export function setVolume(v) { Object.assign(vol, v); if (bus) for (const k of ['all', 'fx', 'crowd']) for (const g of new Set(k === 'crowd' ? [bus.crowd, bus.bed] : [bus[k]])) g.gain.setTargetAtTime(vol[k], ctx.currentTime, 0.05); }
/** Stadion: crowd = Größe des Publikums, wet = Hallanteil, rain = Regen */
export function setVenue(v) { venue = { ...venue, ...v }; if (bus) { bus.wet.gain.setTargetAtTime(venue.wet, ctx.currentTime, 0.2); } }
/** Standort und Blickrichtung der Kamera für Richtung und Entfernung */
export function listen(x, z, dx, dz) { const l = Math.hypot(dx, dz) || 1; ear.x = x; ear.z = z; ear.rx = -dz / l; ear.rz = dx / l; }

/** Pro Bild: Stimmung 0 bis 1. near: Ball in Tornähe, live: Match läuft, on: im Spiel statt im Menü */
export function crowd(mood, on, near = 0, live = false) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime, heat = Math.max(mood, 0.1 + near * 0.24) * venue.crowd, set = (g, v, s) => { if (!g || Math.abs(v - (g.want ?? -1)) < 0.004 && (v || !g.want)) return; g.want = v; g.gain.setTargetAtTime(v, t, s); };      // nur echte Änderungen, nicht 60-mal pro Sekunde
  set(loops.murmur, on ? (0.3 + heat * 0.35) * venue.crowd : 0.07, 0.4); set(loops.cheer, on ? Math.max(0, heat - 0.14) * 0.85 : 0, heat > 0.5 ? 0.18 : 0.6); set(loops.rain, (on ? 0.32 : 0.12) * venue.rain, 0.5);
  if (!on || !live || mood > 0.3) { chantAt = Math.max(chantAt, t + 5); return; }
  if (t > chantAt) { chantAt = t + rnd(34, 17); play('chant', 0.42 * venue.crowd, { to: 'crowd', rate: rnd(1.04, 0.97) }); }
}
function play(name, v = 1, { to = 'fx', at = 0, p = null, rate = 0, end = 0 } = {}) {
  if (!ctx || !buf[name] || ctx.state !== 'running') return;
  const s = ctx.createBufferSource(), g = gain(ctx, v), t = ctx.currentTime + at; s.buffer = pick(buf[name]); s.playbackRate.value = rate || rnd(1.05, 0.95);
  if (p) { const dx = p.x - ear.x, dz = p.z - ear.z, d = Math.hypot(dx, dz) || 1; g.gain.value = v / (0.75 + d / 26); chain(s, g, pan(ctx, 0.75 * (dx * ear.rx + dz * ear.rz) / d), bus[to]); } else chain(s, g, bus[to]);
  if (end) { g.gain.setValueAtTime(g.gain.value, t + end - 0.05); g.gain.linearRampToValueAtTime(0, t + end); }
  s.start(t); if (end) s.stop(t + end + 0.02);
}
function blip(f, len, v, at = 0) { if (!ctx) return; const t = ctx.currentTime + at, s = ctx.createOscillator(), g = gain(ctx); s.type = 'triangle'; s.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0005, t + len); chain(s, g, bus.ui); s.start(t); s.stop(t + len); }
/** Publikumsreaktion, höchstens alle 0,7 s dieselbe Art von Aufschrei */
function react(name, v, at = 0.12) { if (!ctx || ctx.currentTime < joyAt) return; joyAt = ctx.currentTime + 0.7; play(name, v * venue.crowd, { to: 'crowd', at, rate: rnd(1.03, 0.97) }); }
const pipe = (at, len) => play('whistle', 0.5, { at, end: len, rate: 1 });

/** Alle Klänge: (a = Zusatzwert des Ereignisses, p = Ort { x, z }) */
export const sound = {
  click: () => { blip(880, 0.05, 0.12); blip(1320, 0.04, 0.05, 0.012); }, count: () => { blip(587, 0.22, 0.2); blip(1174, 0.16, 0.06); },
  shot: (a, p) => play('kick', 1.15, { p }), pass: (a, p) => play('pass', 1, { p }), touch: (a, p) => play('touch', 0.8, { p }),
  bounce: (a, p) => play('bounce', Math.min(1, 0.18 + a * 0.06), { p }), board: (a, p) => play('board', Math.min(1.1, 0.2 + a * 0.05), { p }),
  post: (a, p) => { play('post', 1.1, { p, rate: rnd(1.02, 0.98) }); react('ooh', 0.95); }, tackle: (a, p) => play('slide', 1, { p }), block: (a, p) => { play('glove', 0.8, { p, rate: 0.85 }); },
  save: (a, p) => { play('glove', 1.1, { p }); react('ooh', 0.8); play('applause', 0.4 * venue.crowd, { to: 'crowd', at: 0.8 }); }, catch: (a, p) => { play('glove', 0.9, { p, rate: 0.9 }); play('applause', 0.22 * venue.crowd, { to: 'crowd', at: 0.4 }); },
  trick: (a, p) => play('swish', 1, { p }), whistle: () => pipe(0, 0.5), foul: () => { pipe(0, 0.38); react('boo', 0.6, 0.35); }, end: () => { pipe(0, 0.3); pipe(0.45, 0.3); pipe(0.9, 1.05); play('applause', 0.7 * venue.crowd, { to: 'crowd', at: 1.2 }); },
  card: () => react('boo', 0.7), miss: () => react('groan', 0.9),
  /** cheer: 1 = eigenes Tor, 0 = Gegentor (die Gästefans sind leiser) */
  goal: (cheer = 1, p) => { play('net', 1, { p }); joyAt = 0; if (cheer) { react('roar', 1.1, 0.06); play('applause', 0.6 * venue.crowd, { to: 'crowd', at: 2.4 }); } else { react('groan', 0.8, 0.1); play('roar', 0.5 * venue.crowd, { to: 'crowd', at: 0.15, rate: 0.98 }); } },
};
export const debugAudio = () => ({ buf, ctx, bus, loops, venue, meter, broken, silent });
