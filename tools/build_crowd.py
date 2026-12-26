"""Schneidet die Publikumsklänge aus einer echten Stadionaufnahme: python tools/build_crowd.py <Originaldatei.ogg>
Quelle und Lizenz: client/assets/crowd/LIZENZEN.md. Benötigt numpy und ffmpeg; zum Spielen nicht nötig."""
import pathlib, subprocess, sys
import numpy as np

SR, PAD = 48000, 0.25          # PAD: Überhang an beiden Enden der Schleifen, siehe LOOPS in client/audio.js
OUT = pathlib.Path(__file__).resolve().parent.parent / 'client/assets/crowd'
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', sys.argv[1], '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], stdout=subprocess.PIPE, check=True).stdout
src = np.frombuffer(raw, '<f4').reshape(-1, 2).astype('f8')

def eq(x):
    """Trittschall und Wind unter 110 Hz weg, das Bandrauschen über 6 kHz sanft absenken. Stimmen bleiben unberührt."""
    f = np.fft.rfftfreq(len(x), 1 / SR); g = (f / 110) ** 3 / np.sqrt(1 + (f / 110) ** 6) * (0.4 + 0.6 / (1 + (f / 6500) ** 4))
    return np.fft.irfft(np.fft.rfft(x, axis=0) * g[:, None], len(x), axis=0)
def cut(a, b, fin=0.02, fout=0.02):
    x = src[int(a * SR):int(b * SR)].copy(); i, o = int(fin * SR), int(fout * SR)
    x[:i] *= np.sin(np.linspace(0, np.pi / 2, i))[:, None] ** 2; x[-o:] *= np.cos(np.linspace(0, np.pi / 2, o))[:, None] ** 2; return x
def even(x, amount=0.7, win=3.0):
    """Gleicht nur langsame Pegelunterschiede aus, die Bewegung im Publikum bleibt."""
    n = int(win * SR); e = np.pad((x ** 2).mean(1), (n // 2, n - n // 2 - 1), 'reflect'); c = np.cumsum(np.insert(e, 0, 0)); r = np.sqrt((c[n:] - c[:-n]) / n)[:len(x)]
    return x * ((np.exp(np.log(r).mean()) / r) ** amount)[:, None]
def loud(x, rms, top=0.89):
    """Auf Durchschnittslautstärke bringen; einzelne Spitzen werden weich begrenzt statt abgeschnitten."""
    x = x * 10 ** (rms / 20) / np.sqrt((x ** 2).mean()); k = 0.6; a = np.abs(x); return np.where(a > k, np.sign(x) * (k + (top - k) * np.tanh((a - k) / (top - k))), x)
def loop(x, fade):
    f = int(fade * SR); n = len(x) - f; t = np.linspace(0, np.pi / 2, f)[:, None]; y = x[:n].copy(); y[:f] = x[:f] * np.sin(t) + x[n:] * np.cos(t); return y
def mix(*parts):
    y = np.zeros((max(int(t * SR) + len(x) for t, x, _ in parts), 2))
    for t, x, g in parts: i = int(t * SR); y[i:i + len(x)] += x * g
    return y
def save(name, x, rate, pad=False):
    if pad: p = int(PAD * SR); x = np.concatenate([x[-p:], x, x[:p]])
    f = OUT / f'{name}.mp3'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', rate, str(f)], input=x.astype('<f4').tobytes(), check=True)
    print(f"{name:10} {len(x) / SR:6.3f} s  Spitze {np.abs(x).max():.2f}  {f.stat().st_size // 1024} KB")

OUT.mkdir(parents=True, exist_ok=True); src = eq(src)
# Dauerschleifen: ruhiges Stimmengewirr mit fernem Gesang, dazu die singende Kurve mit Trommeln
save('murmur', loud(loop(even(src[int(9.5 * SR):int(45 * SR)]), 2.5), -20), '112k', True)
save('song', loud(loop(even(src[int(187.5 * SR):int(210 * SR)], 0.8), 1.5), -19), '112k', True)
# Reaktionen
save('roar1', loud(mix((0, cut(58.45, 67.5, 0.06, 2.5), 1), (2.6, cut(149.8, 157, 1.5, 2), 0.5)), -16.5), '112k')
save('roar2', loud(mix((0, cut(130.1, 138.2, 0.03, 3), 1), (0.6, cut(58.9, 66, 1.2, 3), 0.6), (2.4, cut(214, 217.6, 0.8, 1.6), 0.6)), -16.5), '112k')
save('ooh', loud(cut(48.9, 53.4, 0.12, 1.4), -18), '96k')
save('groan', loud(cut(213.2, 217.6, 0.2, 1.6), -19), '96k')
save('boo', loud(mix((0, cut(61.8, 67.6, 0.4, 2), 0.7), (0.2, cut(213.6, 217.8, 0.4, 1.8), 1)), -20), '96k')
save('applause', loud(cut(148.4, 158, 0.4, 3), -22), '96k')
save('chant1', loud(cut(74.9, 88.2, 0.3, 1.8), -20), '96k')
save('chant2', loud(cut(141.8, 157.5, 0.3, 2.5), -21), '96k')
