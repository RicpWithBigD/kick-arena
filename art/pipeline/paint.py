"""Texturen rechnen: Netze in Bildkoordinaten zeichnen, Haut, Augen und Oberflächen malen. Reines numpy.

Bildkoordinaten: u nach rechts, v nach unten, beide 0..1 (wie später im glTF).
"""
import numpy as np
from human import step, unit


def raster(uv, size):
    """uv (Dreiecke, 3, 2) -> Dreiecksnummer (-1 = leer) und Gewichte je Bildpunkt."""
    h, w = size; tri = np.full((h, w), -1, int); bar = np.zeros((h, w, 3)); P = uv * [w, h] - .5; e = 1e-4
    for i, (a, b, c) in enumerate(P):
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int); x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1; x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, w), min(y1, h); d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if x1 <= x0 or y1 <= y0 or abs(d) < 1e-12: continue
        X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); v = ((X - a[0]) * (c[1] - a[1]) - (Y - a[1]) * (c[0] - a[0])) / d; g = ((b[0] - a[0]) * (Y - a[1]) - (b[1] - a[1]) * (X - a[0])) / d; u = 1 - v - g; m = (u >= -e) & (v >= -e) & (g >= -e)
        if m.any(): s = (slice(y0, y1), slice(x0, x1)); tri[s][m] = i; bar[s][m] = np.stack([u, v, g], -1)[m]
    return tri, bar


def spread(img, mask, n=12):
    """Ränder nach außen ziehen, damit beim Verkleinern nichts Fremdes hineinblutet."""
    img = img.copy(); mask = mask.copy()
    for _ in range(n):
        s = np.zeros_like(img); c = np.zeros(mask.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            r = np.roll(mask, (dy, dx), (0, 1)); s += np.roll(img, (dy, dx), (0, 1)) * (r[..., None] if img.ndim == 3 else r); c += r
        new = ~mask & (c > 0); img[new] = s[new] / (c[new][:, None] if img.ndim == 3 else c[new]); mask |= new
    fill = img[mask].mean(0) if mask.any() else 0; img[~mask] = fill; return img


def at(attr, tri, bar, idx=None):
    """Punktwerte ins Bild bringen. attr je Punkt (mit idx = Dreiecke) oder je Ecke (Dreiecke, 3, ...)."""
    c = attr[idx] if idx is not None else attr; t = np.maximum(tri, 0); b = bar.reshape(*bar.shape, *[1] * (c.ndim - 2)); return (c[t] * b).sum(2)


def sample(img, u, v):
    """Bilinear lesen, v nach unten."""
    h, w = img.shape[:2]; x = np.clip(u * w - .5, 0, w - 1.001); y = np.clip(v * h - .5, 0, h - 1.001); i, j = x.astype(int), y.astype(int); f, g = (x - i)[..., None], (y - j)[..., None]; im = img if img.ndim == 3 else img[..., None]
    r = (im[j, i] * (1 - f) + im[j, i + 1] * f) * (1 - g) + (im[j + 1, i] * (1 - f) + im[j + 1, i + 1] * f) * g; return r if img.ndim == 3 else r[..., 0]


def hsh(i, j, s=0): a = np.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return a - np.floor(a)


def noise(x, y, s=0):
    i, j = np.floor(x), np.floor(y); f, g = x - i, y - j; f, g = f * f * (3 - 2 * f), g * g * (3 - 2 * g); return (hsh(i, j, s) * (1 - f) + hsh(i + 1, j, s) * f) * (1 - g) + (hsh(i, j + 1, s) * (1 - f) + hsh(i + 1, j + 1, s) * f) * g


def fbm(x, y, n=4, s=0): return sum(noise(x * 2 ** k, y * 2 ** k, s + k) / 2 ** k for k in range(n)) / sum(1 / 2 ** k for k in range(n))


def noise3(p, f, s=0):
    """Rauschen im Raum, damit an Texturnähten nichts springt."""
    x, y, z = np.moveaxis(p * f, -1, 0); i, j, k = np.floor(x), np.floor(y), np.floor(z); a, b, c = [(lambda t: t * t * (3 - 2 * t))(q) for q in (x - i, y - j, z - k)]; h = lambda di, dj, dk: hsh(i + di + (k + dk) * 57.3, j + dj + (k + dk) * 113.9, s)
    lay = lambda dk: (h(0, 0, dk) * (1 - a) + h(1, 0, dk) * a) * (1 - b) + (h(0, 1, dk) * (1 - a) + h(1, 1, dk) * a) * b; return lay(0) * (1 - c) + lay(1) * c


def blur(a, r):
    """Weicher Kasten, dreimal: nahezu Gauß. Ränder werden gespiegelt."""
    for _ in range(3):
        for ax in (0, 1):
            p = np.pad(a, [(r, r) if k == ax else (0, 0) for k in range(a.ndim)], 'reflect'); c = np.cumsum(p, ax); c = np.concatenate([np.zeros_like(np.take(c, [0], ax)), c], ax); n = a.shape[ax]; a = (np.take(c, np.arange(n) + 2 * r + 1, ax) - np.take(c, np.arange(n), ax)) / (2 * r + 1)
    return a


def tangent(low_n, P, uv, tri, bar, hi_n):
    """Feine Normale im Tangentenraum des groben Netzes. P, uv je Ecke; dieselbe Rechnung wie in three.js (Ableitung nach u, v; v nach oben)."""
    e1, e2 = P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]; a, b = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]; a, b = a * [1, -1], b * [1, -1]; d = a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]; d = np.where(np.abs(d) < 1e-14, 1e-14, d)[:, None]
    T = (e1 * b[:, [1]] - e2 * a[:, [1]]) / d; Bt = (e2 * a[:, [0]] - e1 * b[:, [0]]) / d; t = np.maximum(tri, 0); N = unit(low_n); T, Bt = T[t], Bt[t]; T = unit(T - N * (T * N).sum(-1, keepdims=True)); Bt = unit(Bt - N * (Bt * N).sum(-1, keepdims=True))
    n = np.stack([(hi_n * T).sum(-1), (hi_n * Bt).sum(-1), np.maximum((hi_n * N).sum(-1), .15)], -1); return unit(n)


def bump(height, n, scale):
    """Höhe (Meter je Bildpunktbreite = scale) auf eine Tangentennormale addieren."""
    gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * scale); gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * scale); return unit(np.stack([n[..., 0] - gx, n[..., 1] + gy, n[..., 2]], -1))


def eye(size, iris=((.30, .17, .08), (.50, .33, .16)), seed=1):
    """Auge von vorn: Lederhaut, Iris mit Fasern, dunkler Rand, Pupille."""
    y, x = (np.mgrid[:size, :size] + .5) / size * 2 - 1; r = np.hypot(x, y); a = np.arctan2(y, x); vein = fbm(x * 9 + 5, y * 9 + 3, 4, seed); c = np.array([.83, .79, .76]) * (1 - .12 * r[..., None]); c = c * (1 - np.array([.0, .16, .17]) * (step(r, .55, 1.0) * (.55 + .8 * step(vein, .5, .7)))[..., None])
    R = .47; q = r / R; fib = noise(a * 14 + 40, q * 3, seed) * .6 + noise(a * 34 + 90, q * 5, seed + 1) * .4; k = np.clip(fib * .9 + .25 - .55 * step(q, .45, 1.0) + .35 * step(np.abs(q - .52), .16, 0), 0, 1)[..., None]; col = np.array(iris[0]) * (1 - k) + np.array(iris[1]) * k; col = col * (1 - .75 * step(q, .82, 1.0))[..., None]
    col = col * (1 - .35 * step(-y, .0, .35))[..., None]; m = step(q, 1.04, .97)[..., None]; c = c * (1 - m) + col * m; p = step(q, .40, .35)[..., None]; c = c * (1 - p) + .008 * p; lid = step(-y, .22, .8)[..., None]; return np.clip(c * (1 - .5 * lid), 0, 1)


srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)
linear = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
