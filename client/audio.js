// Alle Geräusche werden berechnet, es sind keine Sounddateien nötig.
let ctx = null, master = null, bed = null, bed2 = null, volume = 0.7, noiseBuf = null;

export function unlock() {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); const comp = ctx.createDynamicsCompressor(); master.connect(comp).connect(ctx.destination); master.gain.value = volume;
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate); const d = noiseBuf.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * 0.96 + (Math.random() * 2 - 1) * 0.28; d[i] = b; }
      const layer = (f, q) => { const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf; s.loop = true; fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl).connect(g).connect(master); s.start(Math.random()); return g; };
      bed = layer(520, 0.5); bed2 = layer(1150, 0.8);
    }
    ctx.resume();
  } catch { ctx = null; }
}
export function setVolume(v) { volume = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05); }
export function crowd(mood, on) { if (!ctx) return; const t = ctx.currentTime; bed.gain.setTargetAtTime(on ? 0.16 + mood * 0.75 : 0.05, t, 0.35); bed2.gain.setTargetAtTime(on ? Math.max(0, mood - 0.12) * 0.7 : 0, t, 0.25); }

function tone(f, len, type, vol, to, at = 0) { if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(master); o.start(t); o.stop(t + len); }
function hiss(len, vol, f, attack = 0.004, at = 0) { if (!ctx) return; const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime + at; s.buffer = noiseBuf; fl.type = 'bandpass'; fl.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(fl).connect(g).connect(master); s.start(t, Math.random() * 3, len + 0.1); }
const whistle = (at, len) => { for (const f of [2350, 2480]) { if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain(), t = ctx.currentTime + at; o.frequency.value = f; l.frequency.value = 32; lg.gain.value = 60; l.connect(lg).connect(o.frequency); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09, t + 0.02); g.gain.setValueAtTime(0.09, t + len - 0.04); g.gain.linearRampToValueAtTime(0.0001, t + len); o.connect(g).connect(master); o.start(t); l.start(t); o.stop(t + len); l.stop(t + len); } };

export const sound = {
  click: () => tone(720, 0.05, 'triangle', 0.12), count: () => tone(520, 0.14, 'square', 0.07),
  shot: () => { tone(170, 0.13, 'sine', 0.85, 48); hiss(0.07, 1.4, 1400); }, pass: () => { tone(190, 0.09, 'sine', 0.45, 75); hiss(0.04, 0.6, 1100); },
  touch: () => tone(150, 0.05, 'sine', 0.12, 90), bounce: v => tone(125, 0.08, 'sine', Math.min(0.4, v * 0.04), 60), board: v => { hiss(0.12, Math.min(1.6, v * 0.09), 380); tone(95, 0.12, 'sine', 0.3, 55); },
  post: () => { for (const [f, l] of [[830, 0.7], [1370, 0.45], [2210, 0.25]]) tone(f, l, 'sine', 0.2); hiss(0.9, 1.6, 700, 0.12, 0.1); }, tackle: () => { hiss(0.22, 1.3, 420); tone(110, 0.1, 'sine', 0.4, 60); },
  block: () => { tone(120, 0.1, 'sine', 0.5, 55); hiss(0.05, 0.7, 600); }, save: () => { hiss(0.09, 1.4, 800); tone(140, 0.1, 'sine', 0.5, 70); hiss(1.2, 1.6, 800, 0.15, 0.06); }, catch: () => { hiss(0.1, 1.1, 500); hiss(0.9, 1, 650, 0.15, 0.08); },
  trick: () => hiss(0.12, 0.6, 1900), whistle: () => whistle(0, 0.45), foul: () => { whistle(0, 0.28); hiss(1.2, 1.5, 480, 0.2, 0.2); }, end: () => { whistle(0, 0.3); whistle(0.42, 0.3); whistle(0.84, 0.9); }, card: () => hiss(1.1, 1.6, 620, 0.2),
  miss: () => hiss(1.3, 1.5, 560, 0.2), goal: () => { hiss(4.5, 3, 850, 0.25); hiss(4, 2, 1700, 0.35); tone(233, 1.3, 'sawtooth', 0.11); tone(311, 1.3, 'sawtooth', 0.09); tone(466, 1.3, 'sawtooth', 0.05); },
};
