// Misst den Klang im Browser. Aufruf in der Konsole von http://localhost:8080/?debug (Quelltext einfügen), dann `await audiocheck(KA.debugAudio())`.
// kurt: 3 = Rauschen, darüber = einzelne hörbare Stimmen. "speaker" ahmt einen Handy-Lautsprecher nach: unter 500 Hz und über 9 kHz kommt kaum noch etwas an.
globalThis.audiocheck = (() => {
  const N = 4096, db = x => +(10 * Math.log10(x + 1e-14)).toFixed(1), win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  function power(d, at) {                                    // Leistungsspektrum eines Ausschnitts (FFT)
    const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0, j = 0; i < N; i++) { re[j] = d[at + i] * win[i]; let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; }
    for (let s = 2; s <= N; s <<= 1) for (let k = 0; k < s / 2; k++) { const a = -2 * Math.PI * k / s, c = Math.cos(a), q = Math.sin(a); for (let i = k; i < N; i += s) { const o = i + s / 2, x = re[o] * c - im[o] * q, y = re[o] * q + im[o] * c; re[o] = re[i] - x; im[o] = im[i] - y; re[i] += x; im[i] += y; } }
    return Float64Array.from({ length: N / 2 }, (_, i) => re[i] ** 2 + im[i] ** 2);
  }
  async function speaker(b, on = true) {
    const o = new OfflineAudioContext(1, b.length, b.sampleRate), s = o.createBufferSource(); s.buffer = b; let n = s;
    if (on) for (const [t, f] of [['highpass', 500], ['highpass', 500], ['lowpass', 9000]]) { const q = o.createBiquadFilter(); q.type = t; q.frequency.value = f; n.connect(q); n = q; } n.connect(o.destination); s.start(); return o.startRendering();
  }
  /** Kennwerte eines Klangs. flat: 1 = reines Rauschen, 0 = Töne. pulse: Lautstärkeschwankung im Silbentempo in dB, bei Rauschen nahe 0. */
  async function rate(b, on = true) {
    const d = (await speaker(b, on)).getChannelData(0), sr = b.sampleRate, sum = new Float64Array(N / 2); let flat = 0, c = 0;
    const band = (p, a, z) => { let s = 0; for (let i = Math.ceil(a * N / sr); i < z * N / sr; i++) s += p[i]; return s; };
    for (let at = sr * 0.1 | 0; at + N < d.length; at += N) { const p = power(d, at); let g = 0, m = 0, k = 0; for (let i = Math.ceil(500 * N / sr); i < 4000 * N / sr; i++) { g += Math.log(p[i] + 1e-14); m += p[i]; k++; } flat += Math.exp(g / k) / (m / k + 1e-14); c++; p.forEach((x, i) => { sum[i] += x; }); }
    const all = band(sum, 20, sr / 2), step = sr * 0.05 | 0, env = []; for (let i = 0; i + step < d.length; i += step) { let s = 0; for (let j = 0; j < step; j++) s += d[i + j] ** 2; env.push(db(s / step)); }
    const me = env.reduce((a, x) => a + x, 0) / env.length; let peak = 0, sq = 0, q4 = 0, clip = 0, jump = 0; for (let i = 0; i < d.length; i++) { const x = Math.abs(d[i]); peak = Math.max(peak, x); sq += x * x; q4 += x ** 4; if (x >= 0.999) clip++; if (i) jump = Math.max(jump, Math.abs(d[i] - d[i - 1])); }
    return { rms: db(sq / d.length), kurt: +(q4 / d.length / (sq / d.length) ** 2).toFixed(2), peak: +peak.toFixed(3), clip, flat: +(flat / c).toFixed(3), pulse: +Math.sqrt(env.reduce((a, x) => a + (x - me) ** 2, 0) / env.length).toFixed(2), jump: +jump.toFixed(3), u500: db(band(sum, 20, 500) / all), m1500: db(band(sum, 500, 1500) / all), m4k: db(band(sum, 1500, 4000) / all), o4k: db(band(sum, 4000, sr / 2) / all) };
  }
  /** Übergang der Schleife: größter Sprung und Pegel rund um die Naht im Vergleich zum Rest. */
  function seam(b) {
    const d = b.getChannelData(0), n = d.length, w = b.sampleRate * 0.1 | 0, rms = f => { let s = 0; for (let i = 0; i < w; i++) s += f(i) ** 2; return db(s / w); }; let mean = 0, max = 0; for (let i = 1; i < n; i++) { const x = Math.abs(d[i] - d[i - 1]); mean += x / n; max = Math.max(max, x); }
    return { sprung: +Math.abs(d[0] - d[n - 1]).toFixed(4), mittel: +mean.toFixed(4), groesster: +max.toFixed(4), vorher: rms(i => d[n - w + i]), nachher: rms(i => d[i]), sekunden: +b.duration.toFixed(2) };
  }
  return Object.assign(async a => { const out = { rate: a.ctx?.sampleRate }; for (const k of ['murmur', 'cheer', 'roar', 'chant', 'applause', 'ooh', 'groan', 'boo', 'rain']) if (a.buf[k]) out[k] = { pc: await rate(a.buf[k][0], false), handy: await rate(a.buf[k][0]) }; for (const k of ['murmur', 'cheer', 'rain']) out[k].naht = seam(a.buf[k][0]); return out; }, { rate, seam, power, db });
})();
