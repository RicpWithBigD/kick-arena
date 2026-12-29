"""Trainingsgelände: Zaun, Vereinsheim, Unterstand und alle Geräte für die Übungen.

Aufruf über art/build.ps1 training. Ergebnis: client/assets/training.glb. Spielachsen wie in stadium.py (x lang, z breit, y oben, Meter).
Farben setzt client/practice.js nach dem Materialnamen. Netze heißen gegenstand_material, 'anlage' steht fest am Platz, alles andere im Ursprung.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
import human as H, bl
from stadium import Model, build, RG, L, W, AX, AZ, OUT, PI, log


def loft(m, mat, rings, n=14):
    """Körper aus Ellipsen: [(Höhe, halbe Breite x, halbe Tiefe z, Versatz z), ...]"""
    a = np.arange(n + 1) / n * 2 * PI; P = [np.stack([w * np.cos(a), np.full(n + 1, y), d * np.sin(a) + z], 1) for y, w, d, z in rings]
    for i in range(len(P) - 1):
        for j in range(n): q = [P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1]]; m.quad(mat, q, None, [np.cos(a[j] + PI / n), .001, np.sin(a[j] + PI / n)])


def cone():
    m = Model(); m.box('gummi', (0, .016, 0), (.34, .032, .34), skip='u'); m.lathe('signal', (0, 0, 0), [(.125, .03), (.092, .17)], 14); m.lathe('weiss', (0, 0, 0), [(.092, .17), (.066, .28)], 14); m.lathe('signal', (0, 0, 0), [(.066, .28), (.034, .43), (.0, .44)], 14); return m


def pole():
    m = Model(); m.lathe('gummi', (0, 0, 0), [(.19, .0), (.19, .03), (.12, .065), (.03, .085)], 16); m.tube('gelbgruen', [(0, .08, 0), (0, .62, 0)], .021, 8, False); m.tube('weiss', [(0, .62, 0), (0, 1.12, 0)], .021, 8, False); m.tube('gelbgruen', [(0, 1.12, 0), (0, 1.62, 0)], .021, 8); return m


def dummy():
    """Übungspuppe für die Mauer, 1,86 m: Körper aus Kunststoff auf einem Stahlfuß."""
    m = Model()
    for s in (-1, 1):
        m.tube('puppe', [(s * .10, .10, 0), (s * .105, .45, .015), (s * .10, .86, 0)], [.055, .072, .095], 10); m.tube('puppe', [(s * .235, 1.44, 0), (s * .285, 1.18, .02), (s * .24, .93, .06)], [.062, .05, .045], 8)
    loft(m, 'puppe', [(.80, .175, .10, 0), (.98, .170, .10, 0), (1.10, .175, .105, 0)]); loft(m, 'streifen', [(1.10, .176, .106, 0), (1.26, .205, .118, 0)]); loft(m, 'puppe', [(1.26, .205, .117, 0), (1.42, .225, .115, 0), (1.50, .19, .10, 0), (1.545, .075, .065, 0), (1.60, .058, .058, 0)])
    loft(m, 'puppe', [(1.58, .06, .065, .005), (1.64, .078, .092, .01), (1.73, .088, .104, .01), (1.81, .070, .085, .005), (1.855, .025, .03, 0), (1.86, .001, .001, 0)])
    m.box('stahl', (0, .045, 0), (.50, .05, .10)); m.box('stahl', (0, .045, 0), (.09, .05, .62))
    for z in (-.29, .29): m.lathe('gummi', (0, 0, z), [(.0, .0), (.05, .0), (.05, .03), (.0, .03)], 8)
    return m


def cart():
    """Ballwagen mit Bällen."""
    m = Model(); r = np.random.default_rng(3); X, Z = .62, .42
    for x in (-X, X):
        for z in (-Z, Z): m.beam('stahl', (x, .16, z), (x, .92, z), .035); m.lathe('gummi', (x, .0, z), [(.0, .0), (.07, .0), (.07, .09), (.0, .09)], 10)
    for y in (.18, .55, .92):
        for z in (-Z, Z): m.beam('stahl', (-X, y, z), (X, y, z), .03)
        for x in (-X, X): m.beam('stahl', (x, y, -Z), (x, y, Z), .03)
    m.box('stahl', (0, .18, 0), (2 * X, .02, 2 * Z))
    for y in (.30, .51, .72, .92):
        for ix in range(5):
            for iz in range(3): m.lathe('ball', (-.46 + ix * .23 + r.normal() * .01, y, -.25 + iz * .25 + r.normal() * .01), [(.0, -.11), (.078, -.078), (.11, 0), (.078, .078), (.0, .11)], 8)
    return m


def mini():
    """Kleines Übungstor, 1,8 m breit."""
    m = Model(); a, h, t = .9, 1.0, .7
    m.tube('weiss', [(-a, 0, 0), (-a, h, 0), (a, h, 0), (a, 0, 0)], .035, 8); m.tube('stahl', [(-a, .03, 0), (-a, .03, -t), (a, .03, -t), (a, .03, 0)], .025, 6)
    for s in (-1, 1): m.beam('stahl', (s * a, h, 0), (s * a, .03, -t), .03)
    for i in range(1, 12): x = -a + i * 2 * a / 12; m.beam('netz', (x, h, 0), (x, .03, -t), .008)
    for i in range(1, 8): k = i / 8; m.beam('netz', (-a, h * (1 - k), -t * k), (a, h * (1 - k), -t * k), .008)
    return m


def bench():
    m = Model()
    for x in (-.8, .8): m.box('stahl', (x, .21, 0), (.06, .42, .36))
    for z in (-.12, 0, .12): m.box('holz', (0, .44, z), (2.1, .035, .10))
    return m


def site():
    """Alles, was fest um den Platz steht: Zaun, Vereinsheim mit Terrasse, Geräteschuppen, Unterstand."""
    m = Model(); h = 2.0
    for i in range(8):                                                                     # Zaun aus Doppelstabmatten
        ln = RG.length(i, 0); n = max(2, int(round(ln / 2.5)))
        for k in range(n):
            p = RG.at(i, k / n, 0)[0]; q = RG.at(i, (k + 1) / n, 0)[0]; m.beam('zaun', p, p + [0, h + .06, 0], .07)
            for y in (.12, .75, 1.38, h): m.beam('zaun', p + [0, y, 0], q + [0, y, 0], .022, .03)
            c = max(2, int(round(np.linalg.norm(q - p) / .3)))
            for j in range(1, c): e = p + (q - p) * j / c; m.beam('zaun', e + [0, .08, 0], e + [0, h, 0], .012)
    # Vereinsheim hinter der Gegengeraden: Holz, Glasfront, weit überstehendes Dach
    z0 = -(AZ + 9.5); x0 = -3.; w, d, y = 24., 7., 3.6
    m.box('putz', (x0, y / 2, z0 - .2), (w, y, d - .4)); m.box('sockel', (x0, .2, z0), (w + .1, .4, d + .1))
    for k in range(30): x = x0 - w / 2 + .4 + k * (w - .8) / 29; m.box('holz', (x, y / 2 + .1, z0 + d / 2 - .17), (.55 if k % 2 else .62, y - .5, .07 if k % 2 else .10)) if not (6 <= k <= 21) else None
    for k in range(6): x = x0 - 5.6 + k * 2.24; m.box('rahmen', (x, 1.65, z0 + d / 2 - .16), (2.16, 2.7, .1)); m.box('fenster', (x, 1.65, z0 + d / 2 - .09), (1.98, 2.5, .04))
    m.box('dach', (x0, y + .16, z0 + .7), (w + 2.4, .32, d + 2.8)); m.box('blende', (x0, y + .16, z0 + d / 2 + 2.12), (w + 2.44, .36, .05)); m.box('blende', (x0, y + .78, z0 + d / 2 + 1.55), (8.4, 1.0, .12))
    for x in np.linspace(x0 - w / 2 - .7, x0 + w / 2 + .7, 7): m.beam('stahl', (x, 0, z0 + d / 2 + 1.8), (x, y, z0 + d / 2 + 1.8), .12)
    m.box('sockel', (x0, .06, z0 + d / 2 + 1.2), (w + 2, .12, 2.6))
    for x in np.linspace(x0 - 9.6, x0 + 9.6, 6): m.box('holz', (x, .58, z0 + d / 2 + 1.05), (1.7, .05, .42)); m.box('stahl', (x, .33, z0 + d / 2 + 1.05), (1.3, .44, .08))
    # Geräteschuppen
    sx, sz = 18.5, -(AZ + 6.2); m.box('holz', (sx, 1.35, sz), (6.2, 2.7, 3.6)); m.box('dach', (sx, 2.8, sz + .15), (6.8, .2, 4.3)); m.box('rahmen', (sx - .4, 1.1, sz + 1.82), (3.4, 2.1, .06)); m.box('tor2', (sx - .4, 1.08, sz + 1.86), (3.2, 2.0, .05))
    for k in range(9): m.box('rahmen', (sx - .4, .2 + k * .22, sz + 1.89), (3.2, .015, .02))
    return m


if __name__ == '__main__':
    bl.reset(); bl.gpu(48); allo = []
    for n, f, ao, sm in (('anlage', site, True, ()), ('huetchen', cone, True, ('signal', 'weiss')), ('stange', pole, True, ('gummi', 'weiss', 'gelbgruen')), ('puppe', dummy, True, ('puppe', 'streifen')), ('wagen', cart, True, ('ball',)), ('minitor', mini, False, ('weiss',)), ('holzbank', bench, True, ())):
        m = f(); allo += build(n, m, ao, 3. if n == 'anlage' else .6, sm); log(n, {k: 2 * len(v) for k, v in m.f.items()})
    for o in allo: o.hide_set(False); o.hide_render = False
    f = os.path.join(OUT, 'training.glb'); bpy.ops.export_scene.gltf(filepath=f, export_format='GLB', export_yup=True, export_animations=False, export_materials='PLACEHOLDER', export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_meshopt_compression_enable=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(H.ROOT, 'build', 'training.blend'), compress=True); log('fertig', os.path.getsize(f) // 1024, 'kB')
