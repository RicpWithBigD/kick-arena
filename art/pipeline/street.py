"""Straßenplatz: Mauer mit Zaun, kleine Tore, Häuserzeilen und alles, was herumsteht.

Aufruf über art/build.ps1 street. Ergebnis: client/assets/street.glb. Spielachsen wie in stadium.py (x lang, z breit, y oben, Meter).
Maße kommen aus shared/street.js, damit Bande und Tore mit der Ballphysik übereinstimmen. Farben setzt client/street.js nach dem Materialnamen.
Netze: platz_* steht fest, nah_* ist der Zaun vor der Seitenkamera, tor_* und die Gegenstände stehen im Ursprung.
"""
import os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
import human as H, bl
from stadium import Model, build, OUT, PI, log

_src = open(os.path.join(H.ROOT, '..', 'shared', 'street.js'), encoding='utf8').read(); num = lambda n: float(re.search(r'\b' + n + r': ([\d.]+)', _src).group(1))
L, W, GW, GH, GD = [num(n) for n in ('L', 'W', 'GW', 'GH', 'GD')]
R = np.random.default_rng(12); V = lambda *a: np.array(a, float)
WALL, TOP = 1.0, 3.4


def fence(m, a, b, low=WALL, wall=True):
    """Mauer mit Doppelstabzaun von a nach b (x, z)."""
    a, b = V(a[0], 0, a[1]), V(b[0], 0, b[1]); d = b - a; ln = np.linalg.norm(d); u = d / ln; ang = np.arctan2(-u[2], u[0]); mid = (a + b) / 2
    if wall:
        m.box('mauer', mid + [0, low / 2 - .03, 0], (ln, low - .06, .22), ang); m.box('krone', mid + [0, low - .02, 0], (ln, .08, .30), ang)
        k = max(1, int(round(ln / 3.2)))
        for i in range(k + 1): m.box('pfeiler', a + d * i / k + [0, (low + .10) / 2, 0], (.34, low + .10, .34), ang)
    n = max(1, int(round(ln / 2.6)))
    for i in range(n + 1): p = a + d * i / n; m.beam('zaun', p + [0, low, 0], p + [0, TOP, 0], .06)
    for y in np.arange(low + .12, TOP + .01, .32): m.beam('zaun', a + [0, y, 0], b + [0, y, 0], .018)
    c = int(round(ln / .22))
    for i in range(1, c): p = a + d * i / c; m.beam('zaun', p + [0, low, 0], p + [0, TOP, 0], .012)
    m.beam('zaun', a + [0, TOP, 0], b + [0, TOP, 0], .07)


def goal():
    """Kleines Tor am Ursprung, offen nach -x. Netz hängt client/stadium.js ein."""
    m = Model(); r = .05
    m.tube('rahmen', [(0, 0, -GW), (0, GH, -GW)], r, 12); m.tube('rahmen', [(0, 0, GW), (0, GH, GW)], r, 12); m.tube('rahmen', [(0, GH, -GW - r), (0, GH, GW + r)], r, 12)
    for z in (-GW, GW): m.tube('stange', [(0, .03, z), (GD, .03, z)], .03, 8); m.tube('stange', [(0, GH, z), (GD, GH, z)], .025, 8); m.tube('stange', [(GD, 0, z), (GD, GH, z)], .03, 8)
    m.tube('stange', [(GD, GH, -GW), (GD, GH, GW)], .025, 8); m.tube('stange', [(GD, .03, -GW), (GD, .03, GW)], .03, 8)
    return m


def window(m, c, n, u, w, h, shut, light):
    """Fenster an der Wand: c Mitte, n nach außen, u entlang der Wand."""
    y = V(0, 1, 0); ang = np.arctan2(-u[2], u[0]); box = lambda mat, p, s: m.box(mat, p, s, ang, skip='h')
    box('rahmen', c + n * .02, (w + .16, h + .16, .10)); box('licht' if light else 'fenster', c + n * .06, (w, h, .05)); box('rahmen', c + n * .10, (.05, h, .04)); box('rahmen', c + n * .10 + y * h * .18, (w, .05, .04)); box('sims', c + n * .12 - y * (h / 2 + .10), (w + .34, .08, .26))
    if shut:
        for s in (-1, 1):
            q = c + n * .06 + u * s * (w * .75 + .10); box('laden', q, (w * .5, h + .06, .06))
            for k in range(int(h / .28)): box('laden', q + n * .035 + y * (-h / 2 + .14 + k * .28), (w * .40, .13, .03))


def house(m, a, u, n, w, h, dep, k):
    """Haus mit Front bei a (linke untere Ecke), u entlang der Straße, n zur Straße."""
    y = V(0, 1, 0); ang = np.arctan2(-u[2], u[0]); fas = f'fassade{k % 6}'; mid = a + u * w / 2; box = lambda mat, p, s: m.box(mat, p, s, ang, skip='h')
    box(fas, mid - n * dep / 2 + y * h / 2, (w, h, dep)); box('sockel', mid + n * .03 + y * .35, (w, .7, .10)); box('sims', mid + n * .10 + y * (h - .12), (w + .10, .24, .34)); box('sims', mid + n * .05 + y * 3.35, (w, .14, .18))
    for s in (0, 1): box('sims', a + u * (.14 if not s else w - .14) + n * .04 + y * h / 2, (.28, h, .12))
    if k % 3 == 1:                                                                     # Satteldach zur Straße
        r0 = [a + y * h + n * .45 - u * .15, a + y * h + n * .45 + u * (w + .15), a + y * (h + 1.9) - n * dep / 2 + u * (w + .15), a + y * (h + 1.9) - n * dep / 2 - u * .15]; m.quad('ziegel', r0, None, y + n)
        for j in range(int(w / .34)): p = a + u * (j * .34 + .1) + y * (h + .04) + n * .43; m.beam('ziegel', p, p + y * 1.88 - n * (dep / 2 + .42), .09)
    else:
        box('putz', mid - n * dep / 2 + y * (h + .28), (w, .56, dep)); box('sims', mid + n * .02 + y * (h + .58), (w + .1, .08, .42)); q = mid - n * (1.6 + R.random() * 1.5) + u * (R.random() - .5) * w * .5
        if k % 2: m.lathe('tank', q + y * h, [(0, 1.0), (.8, 1.0), (.86, 2.3), (.3, 2.55), (0, 2.55)], 16); box('stahl', q + y * (h + .5), (1.3, 1.0, 1.3))
        else: box('ziegelwand', q + y * (h + .7), (.8, 1.9, .8)); box('sims', q + y * (h + 1.68), (.96, .1, .96)); m.beam('stahl', q + u * 1.1 + y * h, q + u * 1.1 + y * (h + 3.0), .05); [m.beam('stahl', q + u * (1.1 - .5) + y * (h + 2.2 + e * .3), q + u * (1.1 + .5) + y * (h + 2.2 + e * .3), .025) for e in range(3)]
    cols = max(2, int(w // 2.5)); step = w / cols; floors = int((h - 3.4) // 2.7) + 0
    for f in range(floors):
        yy = 3.4 + 1.45 + f * 2.7; bal = R.integers(0, cols) if f < floors else -1
        for c in range(cols):
            p = a + u * step * (c + .5) + y * yy; light = R.random() < .13
            if c == bal and R.random() < .72:                                          # Balkon mit Tür, Blumen und Wäsche
                box('rahmen', p - y * .25 + n * .02, (1.25, 2.1, .1)); box('licht' if light else 'fenster', p - y * .25 + n * .06, (1.05, 1.95, .05)); box('rahmen', p - y * .25 + n * .1, (.06, 1.95, .04)); box('sims', p - y * 1.38 + n * .62, (2.1, .14, 1.25))
                for x in np.linspace(-1, 1, 13): m.beam('gelaender', p + u * x - y * 1.3 + n * 1.2, p + u * x - y * .42 + n * 1.2, .022)
                for s in (-1, 1): m.beam('gelaender', p + u * s - y * .42 + n * .1, p + u * s - y * .42 + n * 1.2, .035); [m.beam('gelaender', p + u * s - y * 1.3 + n * d, p + u * s - y * .42 + n * d, .022) for d in (.3, .6, .9)]
                m.beam('gelaender', p - u - y * .42 + n * 1.2, p + u - y * .42 + n * 1.2, .045)
                if R.random() < .6:
                    for s in np.linspace(-.7, .7, 3): box('kasten', p + u * s - y * .62 + n * 1.32, (.55, .2, .2)); [m.lathe('gruen', p + u * (s + e) - y * .5 + n * 1.33, [(0, -.1), (.13, -.02), (.12, .10), (0, .17)], 6) for e in (-.17, 0, .17)]
            else:
                window(m, p, n, u, .95 + .15 * (k % 2), 1.4, k % 2 == 0 or R.random() < .3, light)
                if R.random() < .16: box('geraet', p - y * 1.18 + n * .28, (.8, .5, .42)); m.lathe('stahl', p - y * 1.18 + n * .49, [(.0, -.01), (.0, .01)], 8)
    door = int(R.integers(0, cols))
    for c in range(cols):                                                              # Erdgeschoss: Tür, Laden mit Markise oder Rolltor
        p = a + u * step * (c + .5); t = R.random()
        if c == door: box('rahmen', p + y * 1.2 + n * .03, (1.3, 2.4, .12)); box(f'tuer{k % 2}', p + y * 1.15 + n * .08, (1.08, 2.25, .06)); [box('rahmen', p + y * (.65 + e * .95) + n * .12 + u * s * .25, (.38, .7, .03)) for e in (0, 1) for s in (-1, 1)]; box('sockel', p + y * .08 + n * .35, (1.6, .16, .7))
        elif t < .45:
            box('rahmen', p + y * 1.45 + n * .03, (step * .82, 2.3, .12)); box('licht', p + y * 1.6 + n * .08, (step * .76, 1.85, .05)); [box('rahmen', p + y * 1.6 + n * .11 + u * s, (.06, 1.9, .04)) for s in (-.4, .4)]; b = step * .92; e = 7
            for i in range(e):                                                         # gestreifte Markise
                x0, x1 = -b / 2 + b * i / e, -b / 2 + b * (i + 1) / e; mat = f'markise{k % 2}' if i % 2 else 'weiss'; m.quad(mat, [p + u * x0 + y * 2.95 + n * .1, p + u * x1 + y * 2.95 + n * .1, p + u * x1 + y * 2.45 + n * 1.25, p + u * x0 + y * 2.45 + n * 1.25], None, y + n); m.quad(mat, [p + u * x0 + y * 2.45 + n * 1.25, p + u * x1 + y * 2.45 + n * 1.25, p + u * x1 + y * 2.22 + n * 1.27, p + u * x0 + y * 2.22 + n * 1.27], None, n)
        elif t < .75: box('stahl', p + y * 1.3 + n * .03, (step * .78, 2.5, .08)); [box('rollo', p + y * (.16 + e * .19) + n * .08, (step * .72, .15, .05)) for e in range(13)]; box('sims', p + y * 2.62 + n * .16, (step * .8, .26, .3))
        else: window(m, p + y * 1.75, n, u, 1.1, 1.3, True, False)


def row(m, a, u, n, length, seed, lo=6.4, hi=12.2):
    x, k = 0., seed
    while x < length - 3: w = min(length - x, 6.2 + R.random() * 3.6); house(m, a + u * x + n * (R.random() - .5) * .5, u, n, w, lo + R.random() * (hi - lo), 7., k); x += w; k += 1


def site():
    m = Model()
    fence(m, (-L, -W - .11), (L, -W - .11))
    for s in (-1, 1):
        X = s * (L + .11)
        for z in (-1, 1): fence(m, (X, z * (GW + .1)), (X, z * (W + .11)))
        fence(m, (X, -GW - .1), (X, GW + .1), GH + .12, False); m.beam('zaun', (X, GH + .12, -GW - .1), (X, GH + .12, GW + .1), .06)
    ex, ez = L + 9.5, W + 6.8                                                          # Häuser: hinten eine Zeile, an beiden Enden, vorn weiter weg hinter der Seitenkamera
    row(m, V(-ex - 6, 0, -ez), V(1, 0, 0), V(0, 0, 1), 2 * ex + 12, 0); row(m, V(-ex, 0, ez + 13), V(0, 0, -1), V(1, 0, 0), 2 * ez + 13, 5, 7, 12); row(m, V(ex, 0, -ez), V(0, 0, 1), V(-1, 0, 0), 2 * ez + 13, 9, 7, 12); row(m, V(ex + 6, 0, ez + 13), V(-1, 0, 0), V(0, 0, -1), 2 * ex + 12, 14)
    for z in (-ez + 2.2,): m.box('bordstein', (0, .06, z), (2 * ex, .12, .22))
    for x in (-ex + 2.2, ex - 2.2): m.box('bordstein', (x, .06, 6), (.22, .12, 2 * ez + 9))
    for (x0, z0, y0), (x1, z1, y1) in (((-ex, -9, 7.2), (ex, -4, 7.6)), ((-14, -ez, 6.6), (-ex, 9, 7.)), ((13, -ez, 7.), (ex, 10, 7.4))):          # Leitungen quer über den Platz
        for o in (0, .28): m.tube('kabel', [V(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - (1.3 + o) * 4 * t * (1 - t) + o, z0 + (z1 - z0) * t) for t in np.linspace(0, 1, 17)], .018, 5, False)
    return m


def near():
    m = Model(); fence(m, (-L, W + .11), (L, W + .11)); return m


def lamp():
    m = Model(); m.lathe('stahl', (0, 0, 0), [(.17, 0), (.17, .35), (.08, .5), (.055, 5.2)], 12); m.tube('stahl', [(0, 5.1, 0), (0, 5.5, .25), (0, 5.62, .8), (0, 5.55, 1.2)], .04, 8); m.lathe('stahl', (0, 5.32, 1.25), [(.30, 0), (.24, .14), (.06, .24), (0, .24)], 14); m.lathe('lampe', (0, 5.24, 1.25), [(0, 0), (.16, .02), (.2, .09)], 12); return m


def barrier():
    m = Model(); m.lathe('orange', (0, 0, 0), [(.0, 0), (.36, 0), (.36, .12), (.27, .16), (.27, .36)], 18); m.lathe('weiss', (0, 0, 0), [(.27, .36), (.24, .58)], 18); m.lathe('orange', (0, 0, 0), [(.24, .58), (.22, .8)], 18); m.lathe('weiss', (0, 0, 0), [(.22, .8), (.20, .98)], 18); m.lathe('orange', (0, 0, 0), [(.20, .98), (.17, 1.1), (0, 1.1)], 18); return m


def crate():
    m = Model()
    for x in (-.3, .3):
        for z in (-.22, .22): m.box('holz', (x, .2, z), (.05, .4, .05))
    for y in (.06, .2, .34):
        for z in (-.25, .25): m.box('holz', (0, y, z), (.68, .11, .02))
        for x in (-.33, .33): m.box('holz', (x, y, 0), (.02, .11, .5))
    m.box('holz', (0, .03, 0), (.66, .02, .48)); return m


def bench():
    m = Model()
    for x in (-.85, .85): m.box('pfeiler', (x, .2, 0), (.14, .4, .44))
    for z in (-.16, 0, .16): m.box('holz', (0, .43, z), (2.2, .05, .13))
    for y in (.68, .86): m.box('holz', (0, y, -.27), (2.2, .13, .04))
    for x in (-.85, .85): m.beam('stahl', (x, .38, -.22), (x, .95, -.30), .05)
    return m


def bag():
    m = Model(); m.lathe('sack', (0, 0, 0), [(0, 0), (.26, .02), (.36, .2), (.33, .42), (.16, .62), (.05, .68), (.10, .78), (0, .76)], 12); return m


def bin_():
    m = Model(); m.box('tonne', (0, .55, 0), (.58, .92, .62)); m.box('tonne', (0, 1.04, .02), (.64, .07, .72)); m.beam('stahl', (-.24, .98, -.37), (.24, .98, -.37), .035)
    for x in (-.24, .24): m.lathe('sack', (x, .0, -.24), [(0, 0), (.1, 0), (.1, .2), (0, .2)], 10)
    return m


def plant():
    m = Model(); m.lathe('kasten', (0, 0, 0), [(.0, 0), (.24, 0), (.32, .5), (.28, .5), (.27, .44), (0, .44)], 14); r = np.random.default_rng(4)
    for i in range(16):                                                                # Palme: gebogene Wedel aus je vier Flächen
        a = i * 2.4; up = .5 + r.random() * .8; d = V(np.cos(a), 0, np.sin(a)); q = V(-np.sin(a), 0, np.cos(a)); P = [V(0, .45, 0) + d * t * 1.05 + V(0, up * (t * 1.9 - t * t * 1.3), 0) for t in np.linspace(0, 1, 5)]; w = [.03, .11, .13, .08, .01]
        for j in range(4): m.quad('gruen', [P[j] - q * w[j], P[j] + q * w[j], P[j + 1] + q * w[j + 1], P[j + 1] - q * w[j + 1]], None, V(0, 1, 0)); m.quad('gruen', [P[j] - q * w[j], P[j] + q * w[j], P[j + 1] + q * w[j + 1], P[j + 1] - q * w[j + 1]], None, V(0, -1, 0))
    return m


if __name__ == '__main__':
    bl.reset(); bl.gpu(48); allo = []
    for n, f, dist, sm in (('platz', site, 2.5, ('kabel', 'tank')), ('nah', near, 1.5, ()), ('tor', goal, .5, ('rahmen', 'stange')), ('laterne', lamp, .8, ('stahl', 'lampe')), ('poller', barrier, .8, ('orange', 'weiss')), ('kiste', crate, .5, ()), ('bank', bench, .7, ()), ('sack', bag, .6, ('sack',)), ('tonne', bin_, .7, ()), ('palme', plant, .7, ('kasten',))):
        m = f(); allo += build(n, m, True, dist, sm); log(n, sum(2 * len(v) for v in m.f.values()), 'Dreiecke')
    for o in allo: o.hide_set(False); o.hide_render = False
    f = os.path.join(OUT, 'street.glb'); bpy.ops.export_scene.gltf(filepath=f, export_format='GLB', export_yup=True, export_animations=False, export_materials='PLACEHOLDER', export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_meshopt_compression_enable=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(H.ROOT, 'build', 'street.blend'), compress=True); log('fertig', os.path.getsize(f) // 1024, 'kB')
