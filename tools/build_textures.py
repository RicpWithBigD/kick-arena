"""Berechnet Rasen- und Balltexturen. Alles entsteht aus Formeln, es werden keine fremden Bilder verwendet.

Aufruf:  python tools/build_textures.py      (benötigt numpy und Pillow; zum Spielen nicht nötig)
Ergebnis: client/assets/grass_c.webp, grass_n.webp, ball_c.webp, ball_n.webp
Normalen: Rot/Grün = Neigung, Blau = Höhe (Rasen) bzw. dritte Achse (Ball)
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'client', 'assets')
save = lambda a, n, q: Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)).save(os.path.join(OUT, n), quality=q, method=6)


def grass(size=1024, over=2, blades=52000):
    """Einzelne Halme, von unten nach oben übereinander gezeichnet. Kachelt nahtlos, eine Kachel = 2 m."""
    r = np.random.default_rng(7); S = size * over
    col = Image.new('RGB', (S, S), (17, 26, 9)); hgt = Image.new('L', (S, S), 0); dc, dh = ImageDraw.Draw(col), ImageDraw.Draw(hgt)
    for i in range(blades):
        k = i / blades; x, y = r.random(2) * S; a = r.random() * 6.283; bend = r.normal(0, 0.55)
        ln = (0.022 + r.random() * 0.03) / 2 * S; w = (0.0032 + r.random() * 0.0022) / 2 * S
        pts = [(x, y)]; ang = a
        for _ in range(4): pts.append((pts[-1][0] + np.cos(ang) * ln / 4, pts[-1][1] + np.sin(ang) * ln / 4)); ang += bend / 4
        dry = r.random(); base = np.array([58, 96, 30]) if dry > 0.07 else np.array([120, 112, 58])
        base = base * (0.62 + 0.5 * k) * (0.86 + r.random() * 0.28) + np.array([r.normal(0, 7), r.normal(0, 5), 0])
        lo, hi = min(p[0] for p in pts) - w, max(p[0] for p in pts) + w; lo2, hi2 = min(p[1] for p in pts) - w, max(p[1] for p in pts) + w
        shifts = [(ox, oy) for ox in (-S, 0, S) for oy in (-S, 0, S) if hi + ox > 0 and lo + ox < S and hi2 + oy > 0 and lo2 + oy < S]
        for s in range(4):
            (x0, y0), (x1, y1) = pts[s], pts[s + 1]; d = np.hypot(x1 - x0, y1 - y0) or 1; nx, ny = -(y1 - y0) / d, (x1 - x0) / d
            w0, w1 = w * (1 - s * 0.22) / 2, w * (1 - (s + 1) * 0.22) / 2; t = (s + 0.5) / 4; lit = 0.55 + 0.65 * t
            for ox, oy in shifts:
                q = lambda f0, f1: [(x0 + nx * w0 * f0 + ox, y0 + ny * w0 * f0 + oy), (x1 + nx * w1 * f0 + ox, y1 + ny * w1 * f0 + oy), (x1 + nx * w1 * f1 + ox, y1 + ny * w1 * f1 + oy), (x0 + nx * w0 * f1 + ox, y0 + ny * w0 * f1 + oy)]
                h = 40 + 150 * k + 60 * t
                dc.polygon(q(-1, 1), fill=tuple(int(c) for c in np.clip(base * lit, 0, 255))); dc.polygon(q(0.1, 1), fill=tuple(int(c) for c in np.clip(base * lit * 1.16, 0, 255)))      # Mittelrippe: eine Hälfte heller
                dh.polygon(q(-1, 1), fill=int(h * 0.86)); dh.polygon(q(-0.4, 0.4), fill=int(min(255, h)))
    c = np.asarray(col.resize((size, size), Image.LANCZOS), float) / 255; h = np.asarray(hgt.resize((size, size), Image.LANCZOS), float) / 255
    tile = np.tile(h, (3, 3)); blur = np.asarray(Image.fromarray((tile * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(7)), float)[size:2 * size, size:2 * size] / 255
    c *= np.clip(0.80 + (h - blur) * 1.1, 0.42, 1.25)[..., None]      # zwischen den Halmen ist es dunkler
    c /= c.mean((0, 1)); g = c.mean(2, keepdims=True); c = (g + (c - g) * 0.45) * 0.42                                                            # gleiche mittlere Helligkeit: Grundfarbe bestimmt das Stadion
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 1.6; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 1.6; n = np.sqrt(dx * dx + dy * dy + 1)
    save(c, 'grass_c.webp', 50); save(np.dstack([0.5 - dx / n / 2, 0.5 + dy / n / 2, h]), 'grass_n.webp', 45)


def ball(w=2048):
    """Echter Fußball aus 12 Fünfecken und 20 Sechsecken, geprägt und mit Nähten, eigenes Muster."""
    hh = w // 2; f = (1 + 5 ** 0.5) / 2; unit = lambda a: a / np.linalg.norm(a, axis=-1, keepdims=True)
    P = unit(np.array([v for a in (-1, 1) for b in (-f, f) for v in ([0, a, b], [a, b, 0], [b, 0, a])], float))
    G = P @ P.T; near = [(i, j, k) for i in range(12) for j in range(i) for k in range(j) if min(G[i, j], G[i, k], G[j, k]) > 0.4]
    H = unit(np.array([P[i] + P[j] + P[k] for i, j, k in near])); assert len(H) == 20
    y, x = np.mgrid[0:hh, 0:w]; th = (y + 0.5) / hh * np.pi; ph = (x + 0.5) / w * 2 * np.pi
    V = np.stack([-np.cos(ph) * np.sin(th), np.cos(th), np.sin(ph) * np.sin(th)], -1)
    z = H[0]; u = unit(np.cross(z, [0.3, 1, 0.1])); V = V @ np.array([u, z, np.cross(u, z)])      # Pole liegen in Sechseckmitten, dort fällt die Verzerrung nicht auf
    dp, dh = V @ P.T, V @ H.T; all_ = np.concatenate([dp / 2.3274, dh / 2.2673], -1); top = np.sort(all_, -1); gap = (top[..., -1] - top[..., -2]) * 2.3; pent = all_.argmax(-1) < 12
    sm = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1)); e = 0.0035
    line = lambda c, r: sm(c - r - e, c - r, gap) * (1 - sm(c + r, c + r + e, gap))
    navy, lime, white = np.array([0.045, 0.065, 0.15]), np.array([0.66, 0.93, 0.13]), np.array([0.93, 0.935, 0.95])
    col = np.broadcast_to(white, V.shape).copy(); mix = lambda c, m: col * (1 - m[..., None]) + np.array(c) * m[..., None]
    own = dp.max(-1); wing = (~pent) * sm(0.846, 0.849, own)                                  # dunkle Flügel wachsen aus den Fünfecken in die Sechsecke
    col = mix([0.70, 0.75, 0.85], (~pent) * line(0.048, 0.0035)); col = mix(navy, wing * line(0.024, 0.0085)); col = mix(navy, pent * sm(0.004, 0.0075, gap)); col = mix(lime, pent * line(0.036, 0.0045))
    seam = 1 - sm(0.0, 0.0075, gap); col = mix([0.30, 0.32, 0.37], seam * 0.75)
    r = np.random.default_rng(3); q = V * 105; g = np.cos(q[..., 0]) * np.cos(q[..., 1]) * np.cos(q[..., 2])      # feine Noppen
    height = sm(0.0, 0.021, gap) * 1.0 + g * 0.035
    k = 0.011 * w / 2048 * 512; st = np.maximum(np.sin(th), 0.03)
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / st * k / 5.63 * 0.62; dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * k / 5.63 * 0.62; dy[[0, -1]] = 0; n = np.sqrt(dx * dx + dy * dy + 1)
    nor = np.dstack([0.5 - dx / n / 2, 0.5 + dy / n / 2, 0.5 + 0.5 / n])
    sh = lambda a: np.asarray(Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)).resize((1024, 512), Image.LANCZOS), float) / 255
    save(sh(col), 'ball_c.webp', 86); save(sh(nor), 'ball_n.webp', 86)


if __name__ == '__main__':
    ball(); grass()
    for n in ('grass_c', 'grass_n', 'ball_c', 'ball_n'): print(n, os.path.getsize(os.path.join(OUT, n + '.webp')) // 1024, 'kB')
