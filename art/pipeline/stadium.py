"""Stadion: drei Bauformen (Arena mit Dach, offene Schüssel, Parktribüne) und alle Gegenstände am Spielfeld.

Aufruf über art/build.ps1 stadium. Ergebnis: client/assets/stadium.glb und stadium.json (Sitzreihen, Strahler, Maße).
Spielachsen (x lang, z breit, y oben, Meter). Je Bauform und Material ein Netz; die Verschattung steckt in den Punktfarben.
Farben, Leuchten und Texturen setzt client/arena.js nach dem Materialnamen.
"""
import json, os, re, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
import human as H, bl
from human import unit

T0 = time.time(); log = lambda *a: print('[%.1f]' % (time.time() - T0), *a, flush=True)
OUT = os.path.normpath(os.path.join(H.ROOT, '..', 'client', 'assets')); PI = np.pi
_core = open(os.path.join(H.ROOT, '..', 'shared', 'core.js'), encoding='utf8').read(); num = lambda n: float(re.search(r'\b' + n + r' = ([\d.]+)', _core).group(1))
L, W, GW, GH, GD, POST = [num(n) for n in ('L', 'W', 'GW', 'GH', 'GD', 'POST')]          # Maße kommen aus der Spielphysik, damit Tore und Ballkontakt übereinstimmen
AX, AZ, R0 = L + 7.4, W + 5.8, 5.0                                                        # vordere Kante der Tribüne, Eckradius


class Model:
    """Sammelt Flächen je Material. Normalen zeigen in Richtung hint."""
    def __init__(s): s.f = {}
    def quad(s, mat, p, uv=None, hint=None):
        p = np.asarray(p, float); uv = np.asarray(uv if uv is not None else [[0, 0], [1, 0], [1, 1], [0, 1]], float); n = np.cross(p[1] - p[0], p[2] - p[0]) + np.cross(p[2] - p[0], p[3] - p[0])
        if hint is not None and n @ np.asarray(hint, float) < 0: p, uv = p[::-1], uv[::-1]
        s.f.setdefault(mat, []).append((p, uv))
    def box(s, mat, c, size, rot=0., uv=None, skip=''):
        """rot: Drehung um y. skip: weggelassene Seiten (u unten, o oben, ...)."""
        c, h = np.asarray(c, float), np.asarray(size, float) / 2; cs, sn = np.cos(rot), np.sin(rot); R = np.array([[cs, 0, sn], [0, 1, 0], [-sn, 0, cs]])
        for k, (n, a, b) in dict(o=((0, 1, 0), (1, 0, 0), (0, 0, 1)), u=((0, -1, 0), (1, 0, 0), (0, 0, 1)), v=((0, 0, 1), (1, 0, 0), (0, 1, 0)), h=((0, 0, -1), (1, 0, 0), (0, 1, 0)), r=((1, 0, 0), (0, 0, 1), (0, 1, 0)), l=((-1, 0, 0), (0, 0, 1), (0, 1, 0))).items():
            if k in skip: continue
            n, a, b = [np.array(q, float) for q in (n, a, b)]; q = [((n + a * i + b * j) * h) @ R.T + c for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; s.quad(mat, q, uv, n @ R.T)
    def beam(s, mat, a, b, w, h=None):
        """Vierkantstab von a nach b."""
        a, b = np.asarray(a, float), np.asarray(b, float); d = unit(b - a); u = unit(np.cross(d, [0, 1, 0] if abs(d[1]) < .95 else [1, 0, 0])); v = np.cross(u, d); h = h or w; k = [u * w / 2 * i + v * h / 2 * j for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for i in range(4): j = (i + 1) % 4; s.quad(mat, [a + k[i], b + k[i], b + k[j], a + k[j]], None, k[i] + k[j])
    def tube(s, mat, pts, r, n=8, cap=True):
        """Rohr durch mehrere Punkte. r: Zahl oder je Punkt."""
        P = np.asarray(pts, float); r = np.broadcast_to(r, len(P)); t = np.gradient(P, axis=0) if len(P) > 2 else np.repeat((P[1] - P[0])[None], 2, 0); t = unit(t); u = unit(np.cross(t[0], [0, 1, 0] if abs(t[0][1]) < .9 else [1, 0, 0])); rings = []
        for i in range(len(P)): u = unit(u - t[i] * (u @ t[i])); v = np.cross(t[i], u); a = np.arange(n) / n * 2 * PI; rings.append(P[i] + r[i] * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * v))
        for i in range(len(P) - 1):
            for j in range(n): k = (j + 1) % n; q = [rings[i][j], rings[i + 1][j], rings[i + 1][k], rings[i][k]]; s.quad(mat, q, [[j / n, i], [j / n, i + 1], [(j + 1) / n, i + 1], [(j + 1) / n, i]], np.mean(q, 0) - (P[i] + P[i + 1]) / 2)
        if cap:
            for i, sg in ((0, -1), (-1, 1)):
                for j in range(1, n - 1, 2): s.quad(mat, [rings[i][0], rings[i][j], rings[i][j + 1], rings[i][min(j + 2, n - 1)]], None, sg * t[i])
    def lathe(s, mat, c, prof, n=16):
        """prof: Liste (Radius, Höhe)."""
        c = np.asarray(c, float); a = np.arange(n + 1) / n * 2 * PI
        for (r0, y0), (r1, y1) in zip(prof[:-1], prof[1:]):
            for j in range(n): q = [c + [r * np.cos(a[k]), y, r * np.sin(a[k])] for r, y, k in ((r0, y0, j), (r1, y1, j), (r1, y1, j + 1), (r0, y0, j + 1))]; m = np.mean(q, 0) - c; s.quad(mat, q, None, [np.cos(a[j]) * (y1 - y0), r0 - r1, np.sin(a[j]) * (y1 - y0)] if y1 != y0 else [0, r0 - r1, 0])
    def smooth_from(s, *mats): s.round = set(mats); return s


# ---------- Bauform ----------
class Ring:
    """Abgerundetes Rechteck. Jeder Punkt: Abschnitt, Lage t 0..1, Abstand d nach außen."""
    def __init__(s):
        a, b = AX - R0, AZ - R0; s.seg = []
        for i in range(4):
            th = PI / 2 - i * PI / 2; n = np.array([np.cos(th), 0, np.sin(th)]).round(9); e = np.array([-np.cos(th + PI / 2), 0, -np.sin(th + PI / 2)]).round(9); half = a if i % 2 == 0 else b; far = AZ if i % 2 == 0 else AX; s.seg.append(dict(k='line', c=n * far, e=e, n=n, len=2 * half)); c = (n * far + e * half) - n * R0; s.seg.append(dict(k='arc', c=c, a0=th, len=R0 * PI / 2))
    def at(s, i, t, d, y=0.):
        g = s.seg[i]
        if g['k'] == 'line': n = g['n']; return g['c'] + g['e'] * (t - .5) * g['len'] + n * d + [0, y, 0], n
        th = g['a0'] - t * PI / 2; n = np.array([np.cos(th), 0, np.sin(th)]); return g['c'] + n * (R0 + d) + [0, y, 0], n
    def length(s, i, d): g = s.seg[i]; return g['len'] if g['k'] == 'line' else (R0 + d) * PI / 2


RG = Ring()
def cuts(i, step=2.6, extra=()): g = RG.seg[i]; n = 9 if g['k'] == 'arc' else max(1, int(round(g['len'] / step))); return np.unique(np.round(np.concatenate([np.linspace(0, 1, n + 1), list(extra)]), 6))
def strip(m, mat, a, b, hint, step=2.6, skip=None, extra=None, v=(0, 1), lift=None):
    """Umlaufendes Band zwischen Profilpunkt a und b, je (Abstand, Höhe). hint: (nach außen, nach oben). uv: Meter am Umfang, v."""
    u0 = 0.
    for i in range(8):
        T = cuts(i, step, extra[i] if extra else ()); ln = RG.length(i, a[0])
        for t0, t1 in zip(T[:-1], T[1:]):
            if skip and skip(i, (t0 + t1) / 2): continue
            (p0, n0), (p1, n1) = RG.at(i, t0, a[0], a[1]), RG.at(i, t1, a[0], a[1]); q1, q0 = RG.at(i, t1, b[0], b[1])[0], RG.at(i, t0, b[0], b[1])[0]; n = n0 + n1; m.quad(mat, [p0, p1, q1, q0], [[u0 + t0 * ln, v[0]], [u0 + t1 * ln, v[0]], [u0 + t1 * ln, v[1]], [u0 + t0 * ln, v[1]]], n * hint[0] / 2 + np.array([0, hint[1], 0]))
        u0 += ln
def rail(m, d, y, h=1.0, every=2.2, bars=(1., .55), r=.045, skip=None):
    for b in bars:
        for i in range(8):
            T = cuts(i, 5)
            for t0, t1 in zip(T[:-1], T[1:]):
                if not (skip and skip(i, (t0 + t1) / 2)): m.beam('stahl', RG.at(i, t0, d, y + h * b)[0], RG.at(i, t1, d, y + h * b)[0], r)
    for i in range(8):
        n = max(1, int(round(RG.length(i, d) / every)))
        for k in range(n): m.beam('stahl', RG.at(i, (k + .5) / n, d, y)[0], RG.at(i, (k + .5) / n, d, y + h)[0], r)
yaw = lambda n: float(np.arctan2(-n[0], -n[2]))


def tier(m, info, rows, d0, y0, rise, depth, holes=(), aisles=8.6, front=None, name=0):
    """Ein Rang: Stufen, Treppen mit Kantenstreifen, Mundlöcher. Trägt die Sitzläufe in info ein."""
    HR = range(3, 7) if holes else (); hw = 1.3; ex = [[.5 + (h + s * hw) / RG.seg[i]['len'] for k, h in holes if k == i for s in (-1, 1)] for i in range(8)]; inside = lambda i, t: any(k == i and abs((t - .5) * RG.seg[i]['len'] - h) < hw - .01 for k, h in holes)
    for r in range(rows):
        y, d = y0 + r * rise, d0 + r * depth; sk = inside if r in HR else None
        strip(m, 'beton', (d, y), (d + depth, y), (0, 1), skip=sk, extra=ex);
        if r: strip(m, 'beton', (d, y - rise), (d, y), (-1, 0), skip=inside if (r in HR and r != HR[0]) else None, extra=ex)
    for k, h in holes:                                                                     # Mundloch: Boden, Wände, dunkler Gang
        g = RG.seg[k]; at = lambda e, d, y: RG.at(k, .5 + (h + e) / g['len'], d, y)[0]; n = g['n']; e = g['e']; yf, da, db = y0 + 3 * rise, d0 + 3 * depth, d0 + 7 * depth; yt = y0 + 7 * rise
        m.quad('beton', [at(-hw, da, yf), at(hw, da, yf), at(hw, db, yf), at(-hw, db, yf)], None, (0, 1, 0)); m.quad('gang', [at(-hw, db, yf), at(hw, db, yf), at(hw, db, yt), at(-hw, db, yt)], None, -n); m.box('schild', at(0, db - .06, yt - .16), (.7, .22, .05), np.arctan2(n[0], n[2]))
        for s in (-1, 1):
            m.quad('wand', [at(s * hw, da, yf), at(s * hw, db, yf), at(s * hw, db, yt + .9), at(s * hw, da, yf + .95)], None, -s * e); m.quad('wand', [at(s * (hw + .14), da, yf), at(s * (hw + .14), db, yf), at(s * (hw + .14), db, yt + .9), at(s * (hw + .14), da, yf + .95)], None, s * e); m.quad('stahl', [at(s * hw, da, yf + .95), at(s * hw, db, yt + .9), at(s * (hw + .14), db, yt + .9), at(s * (hw + .14), da, yf + .95)], None, (0, 1, 0)); m.quad('wand', [at(s * hw, da, yf - .1), at(s * (hw + .14), da, yf - .1), at(s * (hw + .14), da, yf + .95), at(s * hw, da, yf + .95)], None, -n)
        m.quad('wand', [at(-hw, db, yt), at(hw, db, yt), at(hw, db, yt + .9), at(-hw, db, yt + .9)], None, -n); m.quad('stahl', [at(-hw, db, yt + .9), at(hw, db, yt + .9), at(hw, db + .12, yt + .9), at(-hw, db + .12, yt + .9)], None, (0, 1, 0))
    stairs = []
    for i in range(8):
        g = RG.seg[i]
        if g['k'] == 'arc': stairs.append((i, .5)); continue
        n = max(1, int(round(g['len'] / aisles))); own = [h for k, h in holes if k == i]
        for q in range(n + 1):
            x = -g['len'] / 2 + .7 + q * (g['len'] - 1.4) / n; near = [h for h in own if abs(h - x) < aisles * .55]; x = near[0] if near else x; stairs.append((i, .5 + x / g['len']))
    stairs = sorted(set((i, round(t, 5)) for i, t in stairs)); wide = .58
    for i, t in stairs:
        n = RG.at(i, t, 0)[1]; rot = np.arctan2(n[0], n[2]); hole = inside(i, t)
        for r in range(rows):
            if hole and 3 <= r < 7: continue
            y, d = y0 + r * rise, d0 + r * depth
            if r and not (hole and r == 3): p, _ = RG.at(i, t, d - depth * .21, y - rise * .75); m.box('beton', p, (wide * 2, rise * .5, depth * .42), rot, skip='uh'); p, _ = RG.at(i, t, d - depth * .40, y - rise * .5 + .006); m.quad('gelb', [p + np.array([np.cos(rot), 0, -np.sin(rot)]) * a * wide + n * b * .035 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], None, (0, 1, 0))
            p, _ = RG.at(i, t, d + .04, y + .006); m.quad('gelb', [p + np.array([np.cos(rot), 0, -np.sin(rot)]) * a * wide + n * b * .035 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], None, (0, 1, 0))
        for r in range(1, rows - 1, 3):                                                    # Handlauf in der Treppenmitte
            if hole and 1 <= r < 7: continue
            a, b = RG.at(i, t, d0 + r * depth + .1, y0 + r * rise)[0], RG.at(i, t, d0 + (r + 2) * depth - .1, y0 + (r + 1) * rise)[0]; up = np.array([0, .92, 0]); m.beam('stahl', a, a + up, .045); m.beam('stahl', b, b + up, .045); m.beam('stahl', a + up, b + up, .045)
    for r in range(rows):                                                                  # Sitzläufe zwischen den Treppen
        d = d0 + (r + .52) * depth; y = y0 + r * rise
        for i in range(8):
            ln = RG.length(i, d); st = sorted((t - .5) * ln for k, t in stairs if k == i); ho = [h for k, h in holes if k == i and 3 <= r < 7]; bars = [(x - wide - .02, x + wide + .02) for x in st] + [(h - hw - .2, h + hw + .2) for h in ho]; bars = sorted([(-9e9, -ln / 2)] + bars + [(ln / 2, 9e9)]); at = -ln / 2
            for a, b in bars:
                if a - at > .5: n = int((a - at) / .54); info['seats'].append([i, r + name * 100, round(d, 3), round(y, 3), round((at + (a - at - (n - 1) * .54) / 2) / ln + .5, 5), round(.54 / ln, 6), n])
                at = max(at, b)


def runs(info):
    """Sitzläufe in Orte umrechnen: [y, Reihe, Art, ...]. Gerade: x, z, dx, dz, Winkel, Anzahl. Bogen: Mitte x, z, Radius, Winkel, Schritt, Anzahl."""
    out = []
    for i, r, d, y, t, dt, n in info['seats']:
        g = RG.seg[i]
        if g['k'] == 'line': p, nn = RG.at(i, t, d); q = g['e'] * dt * g['len']; out.append([y, r, 0, *[round(float(x), 3) for x in (p[0], p[2], q[0], q[2], yaw(nn))], n])
        else: out.append([y, r, 1, *[round(float(x), 5) for x in (g['c'][0], g['c'][2], R0 + d, g['a0'] - t * PI / 2, -dt * PI / 2)], n])
    return out


def arena():
    """Zwei Ränge, Logen, umlaufendes Dach mit Strahlern an der Vorderkante."""
    m, I = Model(), dict(seats=[], lamps=[], top=0); y0, rise, dep, rows = 1.3, .50, .85, 10; holes = [(i, h) for i in (0, 4) for h in (-17, 0, 17)] + [(i, h) for i in (2, 6) for h in (-8.6, 8.6)]; holes = [q for q in holes if q != (4, 0)]
    strip(m, 'front', (0, .12), (0, 1.18), (-1, 0)); strip(m, 'wand', (0, 0), (0, .12), (-1, 0)); strip(m, 'wand', (0, 1.18), (0, y0), (-1, 0)); rail(m, .09, y0, .95); tier(m, I, rows, .0, y0, rise, dep, holes)
    d1, y1 = rows * dep, y0 + rows * rise; strip(m, 'beton', (d1, y1 - rise), (d1, y1), (-1, 0)); strip(m, 'beton', (d1, y1), (d1 + 1.7, y1), (0, 1)); strip(m, 'logen', (d1 + 1.7, y1 + .25), (d1 + 1.7, y1 + 2.15), (-1, 0)); strip(m, 'wand', (d1 + 1.7, y1), (d1 + 1.7, y1 + .25), (-1, 0)); strip(m, 'wand', (d1 + 1.7, y1 + 2.15), (d1 + 1.7, y1 + 2.5), (-1, 0))
    d2, y2 = d1 + .5, y1 + 2.7; strip(m, 'wand', (d2, y2 - .35), (d1 + 1.7, y2 - .35), (0, -1)); strip(m, 'wand', (d2 - .04, y2 - .35), (d2 - .04, y2 - .2), (-1, 0)); strip(m, 'ribbon', (d2 - .05, y2 - .2), (d2 - .05, y2 + .55), (-1, 0)); strip(m, 'wand', (d2 - .04, y2 + .55), (d2 - .04, y2 + .72), (-1, 0)); strip(m, 'stahl', (d2 - .05, y2 + .72), (d2 + .12, y2 + .72), (0, 1)); rail(m, d2 + .04, y2 + .72, .34, 2.4, (1.,)); tier(m, I, 7, d2, y2, .60, dep, name=1)
    for i in range(8):                                                                     # Stützen der Logenebene
        n = max(1, int(round(RG.length(i, d1) / 6.5)))
        for k in range(n): p, q = RG.at(i, (k + .5) / n, d1 + 1.2, y1 + 1.2); m.box('wand', p, (.34, 2.4, .34), np.arctan2(q[0], q[2]), skip='uo')
    d3, y3 = d2 + 7 * dep, y2 + 7 * .60; I['top'] = y3; strip(m, 'wand', (d3, y3 - .6), (d3, y3 + 1.6), (-1, 0)); strip(m, 'logen2', (d3, y3 + 1.6), (d3, y3 + 2.3), (-1, 0)); strip(m, 'wand', (d3, y3 + 2.3), (d3, y3 + 5.0), (-1, 0)); strip(m, 'aussen', (d3 + .4, 0), (d3 + .4, y3 + 4.6), (1, 0))
    fd, fy, bd, by = 1.6, y3 + 5.6, d3 + 1.4, y3 + 3.7                                     # Dach: vorn höher als hinten
    strip(m, 'dach', (fd, fy), (bd, by), (0, -1), v=(0, 1)); strip(m, 'dachoben', (fd, fy + .45), (bd, by + .45), (0, 1)); strip(m, 'blende', (fd, fy - .15), (fd, fy + .5), (-1, 0)); strip(m, 'kante', (fd - .015, fy - .17), (fd - .015, fy - .10), (-1, 0)); strip(m, 'aussen', (bd, by), (bd, by + .45), (1, 0))
    for i in range(8):
        n = max(2, int(round(RG.length(i, 8) / 5.2))); s = 0 if RG.seg[i]['k'] == 'line' else 1
        for k in range(s, n + 1 - s):
            t = k / n; q = lambda f, dy: RG.at(i, t, fd + .4 + f * (bd - fd - .8), fy + (by - fy) * f + dy)[0]; N = 7; m.beam('fach', q(0, -.75), q(1, -1.5), .13);
            for j in range(N + 1): m.beam('fach', q(j / N, -.02), q(j / N, -.75 - .75 * j / N), .07)
            for j in range(N): m.beam('fach', q(j / N, -.75 - .75 * j / N), q((j + 1) / N, -.02), .06)
    for f, dy in ((0, -.75), (.43, -1.07), (.86, -1.39)):
        for i in range(8):
            T = cuts(i, 5)
            for t0, t1 in zip(T[:-1], T[1:]): m.beam('fach', RG.at(i, t0, fd + .4 + f * (bd - fd - .8), fy + (by - fy) * f + dy)[0], RG.at(i, t1, fd + .4 + f * (bd - fd - .8), fy + (by - fy) * f + dy)[0], .09)
    for i in range(8):                                                                     # Strahlergruppen: zwei Reihen zu je vier
        ln = RG.length(i, fd); n = max(1, int(round(ln / 4.4)))
        for k in range(n):
            t = (k + .5) / n; p, nn = RG.at(i, t, fd + .1, fy - .72); e = np.array([nn[2], 0, -nn[0]]); m.beam('fach', p - e * 1.15 + [0, .22, 0], p + e * 1.15 + [0, .22, 0], .06); m.beam('fach', p - e * 1.15 - [0, .22, 0], p + e * 1.15 - [0, .22, 0], .06); m.beam('fach', p - [0, .45, 0], p + [0, .6, 0], .07)
            I['lamps'].append([round(float(x), 2) for x in (*p, *(-nn[[0, 2]]))])
    I['screen'] = [round(AX + fd + 2.1, 2), round(fy - 3.4, 2), 0]; I['out'] = round(bd, 2); I['roof'] = round(fy, 2); return m, I


def bowl():
    """Offene Schüssel: ein Rang mit Umgang, dahinter freier Himmel und vier Masten."""
    m, I = Model(), dict(seats=[], lamps=[], top=0); y0, rise, dep, rows = 1.3, .50, .85, 12; holes = [(i, h) for i in (0, 4) for h in (-17, 0, 17)] + [(i, h) for i in (2, 6) for h in (-8.6, 8.6)]; holes = [q for q in holes if q != (4, 0)]
    strip(m, 'front', (0, .12), (0, 1.18), (-1, 0)); strip(m, 'wand', (0, 0), (0, .12), (-1, 0)); strip(m, 'wand', (0, 1.18), (0, y0), (-1, 0)); rail(m, .09, y0, .95); tier(m, I, rows, .0, y0, rise, dep, holes)
    d1, y1 = rows * dep, y0 + rows * rise; strip(m, 'ribbon', (d1, y1 - rise + .05), (d1, y1 + .25), (-1, 0)); strip(m, 'stahl', (d1, y1 + .25), (d1 + .14, y1 + .25), (0, 1)); strip(m, 'beton', (d1 + .14, y1 + .1), (d1 + 2.4, y1 + .1), (0, 1)); strip(m, 'wand', (d1 + .14, y1 + .1), (d1 + .14, y1 + .25), (1, 0)); strip(m, 'aussen', (d1 + 2.4, 0), (d1 + 2.4, y1 + .1), (1, 0)); rail(m, d1 + 2.3, y1 + .1, 1.1, 2.4, (1., .66, .33))
    I['top'] = y1; I['screen'] = [round(AX + d1 + 1.6, 2), round(y1 + 3.4, 2), 1]; I['out'] = round(d1 + 2.4, 2); I['mast'] = [round(AX + d1 - 1.2, 2), round(AZ + d1 - 1.2, 2)]
    I['poles'] = [[round(float(x), 2) for x in RG.at(i, (k + .5) / n, d1 + 2.2, y1 + .1)[0]] for i in range(8) for n in [max(1, int(RG.length(i, d1) / 7.5))] for k in range(n)]; return m, I


def park():
    """Kleine Tribüne aus Stahl und Holz unter Bäumen."""
    m, I = Model(), dict(seats=[], lamps=[], top=0); y0, rise, dep, rows = .75, .42, .85, 4; strip(m, 'front', (0, .06), (0, y0 - .02), (-1, 0)); rail(m, .09, y0, .9); tier(m, I, rows, 0, y0, rise, dep, aisles=10.5)
    d1, y1 = rows * dep, y0 + rows * rise; strip(m, 'beton', (d1, y1 - rise), (d1 + .9, y1 - rise), (0, 1)); rail(m, d1 + .85, y1 - rise, 1.1, 2.2, (1., .66, .33)); strip(m, 'aussen', (d1 + .9, 0), (d1 + .9, y1 - rise), (1, 0)); I['top'] = y1; I['out'] = round(d1 + .9, 2); I['mast'] = [round(AX + 6.6, 2), round(AZ + 6.2, 2)]; return m, I


# ---------- Gegenstände ----------
arc = lambda c, r, a0, a1, n: [np.array([0, c[0] + r * np.sin(a), c[1] + r * np.cos(a)]) for a in np.linspace(a0, a1, n)]
def dugout():
    """Trainerbank, Blick nach +z, 6,4 m breit."""
    m = Model(); w = 3.2; prof = [np.array([0, .12, -.62]), np.array([0, 1.15, -.66])] + arc((1.15, .10), .76, PI, PI / 2 - .55, 11)[1:]
    m.box('wand', (0, .06, .05), (2 * w + .2, .12, 1.7)); m.quad('teppich', [(-w, .123, -.75), (w, .123, -.75), (w, .123, .88), (-w, .123, .88)], None, (0, 1, 0))
    for a, b in zip(prof[:-1], prof[1:]): n = np.cross(b - a, [1, 0, 0]); m.quad('acryl', [a - [w, 0, 0], a + [w, 0, 0], b + [w, 0, 0], b - [w, 0, 0]], None, n)
    for x in (-w, -w / 3, w / 3, w): m.tube('alu', [p + [x, 0, 0] for p in prof], .032, 7)
    for s in (-1, 1):                                                                      # Seitenscheiben
        for a, b in zip(prof[:-1], prof[1:]): q = [a, b, np.array([0, b[1], max(b[2], .1 - (b[1] < 1.2) * .1)]), np.array([0, a[1], max(a[2], .0)])]; m.quad('acryl', [p + [s * w, 0, 0] for p in q], None, (s, 0, 0))
        m.beam('alu', (s * w, .12, .05), (s * w, 1.9, .05), .04)
    m.beam('alu', prof[-1] - [w, 0, 0], prof[-1] + [w, 0, 0], .05); m.beam('kante', prof[-1] - [w, -.05, 0], prof[-1] + [w, .05, 0], .035)
    m.box('blau', (0, .46, -.70), (2 * w, .62, .05))
    for i in range(8): seat(m, (-w + .42 + i * (2 * w - .84) / 7, .12, -.18), 'leder', .92)
    return m
def seat(m, c, mat, k=1.):
    """Schalensitz mit Wangen, Blick nach +z."""
    c = np.array(c, float); P = np.array([[.46, .24], [.43, .10], [.42, -.10], [.46, -.19], [.62, -.235], [.86, -.27], [1.02, -.275], [1.10, -.25]]) * k; hw = np.array([.22, .235, .235, .23, .225, .22, .17, .12]) * k; b = np.array([.02, .05, .07, .08, .08, .06, .04, .01]) * k
    for i in range(len(P) - 1):
        t = unit(P[i + 1] - P[i]); n = np.array([0, -t[1], t[0]]); n = n if n[1] + n[2] > 0 else -n
        for s in (-1, 1):
            q = lambda j, e: c + [s * e * hw[j], P[j][0], P[j][1]] + (n * b[j] if e > .9 else 0); m.quad(mat, [q(i, 0), q(i + 1, 0), q(i + 1, .72), q(i, .72)], None, n); m.quad(mat, [q(i, .72), q(i + 1, .72), q(i + 1, 1), q(i, 1)], None, n - [s * .5, 0, 0]); m.quad(mat, [q(i, 0) - n * .03, q(i + 1, 0) - n * .03, q(i + 1, 1) - n * .03, q(i, 1) - n * .03], None, -n)
    m.box('stahl', c + [0, .2 * k, .02], (.08, .42 * k, .10), skip='uo')
def stool():
    """Schalensitz der Tribüne: wenige Flächen, da mehrere Tausend davon stehen."""
    m = Model(); q = lambda x, y, z: (x, y, z); w = .225
    for s, n in ((0, 1), (-.03, -1)): m.quad('sitz', [q(-w, .43 + s, .20), q(w, .43 + s, .20), q(w, .41 + s, -.17), q(-w, .41 + s, -.17)], None, (0, n, 0)); m.quad('sitz', [q(-w, .41, -.17 + s), q(w, .41, -.17 + s), q(w * .9, .80, -.25 + s), q(-w * .9, .80, -.25 + s)], None, (0, 0, n))
    m.quad('sitz', [q(-w, .43, .20), q(w, .43, .20), q(w, .34, .19), q(-w, .34, .19)], None, (0, 0, 1)); return m
def goal():
    """Tor für die rechte Seite (x = +L), Ursprung auf der Torlinie. Pfosten genau so dick wie in der Ballphysik."""
    m = Model(); bow = [np.array([0, 0, -GW])] + [np.array([0, y, -GW]) for y in np.linspace(.4, GH, 5)]; r = POST
    for s in (-1, 1):
        m.tube('tor', [(0, 0, s * GW), (0, GH, s * GW)], r, 28, cap=False); m.lathe('tor', (0, GH, s * GW), [(r * np.cos(a), r * np.sin(a)) for a in np.linspace(0, PI / 2, 7)], 28); m.lathe('huelse', (0, 0, s * GW), [(r + .035, 0), (r + .035, .02), (r + .012, .035), (r, .035)], 28); m.lathe('tornaht', (0, GH - r - .012, s * GW), [(r + .0025, 0), (r + .0025, .008)], 28)
        z = s * (GW + .02); m.tube('alu', [(.03, GH - .02, z), (GD * .55, GH - .02, z), (GD - .10, GH - .03, z), (GD - .03, GH - .10, z), (GD, GH - .24, z), (GD, .05, z)], .030, 10); m.tube('alu', [(.08, .035, z), (GD, .035, z)], .036, 10); m.box('gewicht', (GD + .02, .11, s * (GW - .55)), (.22, .2, .8)); m.tube('alu', [(GD, 1.25, z), (GD * .42, .04, z)], .018, 6)
        for x in (.35, .95, 1.55): m.tube('huelse', [(x, GH - .045, z), (x, GH - .075, z)], .02, 6)
    m.tube('tor', [(0, GH, -GW), (0, GH, GW)], r, 28, cap=False); m.tube('alu', [(GD, .035, -GW - .02), (GD, .035, GW + .02)], .036, 10); m.tube('alu', [(GD - .03, GH - .06, -GW), (GD - .03, GH - .06, GW)], .024, 8)
    for z in np.linspace(-GW + .45, GW - .45, 9): m.tube('huelse', [(.02, GH - r - .004, z), (.06, GH - r - .03, z)], .012, 5)
    return m
def corner():
    m = Model(); m.lathe('gummi', (0, 0, 0), [(.095, 0), (.09, .025), (.045, .05), (.024, .11), (.022, .16)], 14); m.tube('stange', [(0, .1, 0), (0, 1.5, 0)], [.018, .013], 10); m.lathe('gelbgruen', (0, 1.5, 0), [(.02, 0), (.024, .02), (.015, .04), (0, .045)], 10)
    for y in (.45, .75, 1.05): m.tube('gelbgruen', [(0, y, 0), (0, y + .10, 0)], .0185, 10, cap=False)
    return m
def tvcam():
    """Fernsehkamera auf Stativ, Blick nach +z, mit Podest."""
    m = Model(); m.box('blau', (0, .16, -.25), (1.7, .32, 1.7)); m.box('stahl', (0, .33, -.25), (1.74, .02, 1.74))
    for a in (PI / 2, PI * 7 / 6, PI * 11 / 6): m.tube('schwarz', [(0, 1.42, 0), (np.cos(a) * .48, .34, np.sin(a) * .48)], .026, 6)
    m.lathe('schwarz', (0, 1.36, 0), [(.05, 0), (.10, .06), (.10, .12), (.05, .16)], 12); m.box('schwarz', (0, 1.72, -.10), (.24, .30, .62)); m.box('schwarz', (0, 1.74, .42), (.26, .27, .46)); m.lathe_z('glas', (0, 1.74, .655), .11); m.box('schwarz', (-.22, 1.86, -.16), (.18, .14, .10)); m.tube('schwarz', [(.12, 1.66, -.35), (.20, 1.50, -.78)], .016, 6); m.tube('schwarz', [(-.12, 1.66, -.35), (-.20, 1.50, -.78)], .016, 6); m.box('rot', (0, 1.89, -.02), (.06, .03, .06)); return m
def _lz(s, mat, c, r, n=16): a = np.arange(n) / n * 2 * PI; c = np.array(c); p = [c + [np.cos(t) * r, np.sin(t) * r, 0] for t in a]; [s.quad(mat, [p[0], p[j], p[j + 1], p[min(j + 2, n - 1)]], None, (0, 0, 1)) for j in range(1, n - 1, 2)]
Model.lathe_z = _lz
def photo():
    """Kamera mit langem Objektiv vor dem Auge des knienden Fotografen (Haltung 'foto')."""
    m = Model(); c = np.array([-.03, 1.07, .30]); m.box('schwarz', c, (.15, .12, .08)); m.box('schwarz', c + [0, .075, 0], (.07, .05, .07)); m.tube('schwarz', [c + [0, 0, .04], c + [0, 0, .14]], [.045, .05], 12); m.tube('weiss', [c + [0, 0, .14], c + [0, -.005, .36], c + [0, -.01, .44]], [.052, .062, .078], 12); m.tube('schwarz', [c + [0, -.01, .44], c + [0, -.012, .53]], [.084, .088], 12, cap=False); m.lathe_z('glas', c + [0, -.011, .50], .08, 12); m.tube('schwarz', [c + [0, -.06, .26], (c[0] + .01, .02, c[2] + .30)], .014, 6); return m
def lamp():
    """LED-Strahler, leuchtet nach +z."""
    m = Model(); m.box('strahler', (0, 0, -.07), (.50, .36, .12)); m.box('strahler', (0, 0, -.15), (.40, .28, .06)); m.quad('licht', [(-.225, -.155, .0), (.225, -.155, .0), (.225, .155, .0), (-.225, .155, .0)], None, (0, 0, 1))
    for s in (-1, 1): m.box('strahler', (s * .265, .02, -.09), (.02, .30, .05)); m.box('strahler', (0, s * .185, .01), (.50, .012, .10))
    return m
def mast():
    """Gittermast mit Strahlerkopf, Kopf zeigt nach +z. 27 m hoch."""
    m = Model(); H_ = 24.; w = lambda y: .95 - .55 * y / H_; q = lambda y, a, b: np.array([a * w(y), y, b * w(y)]); N = 11
    for a in (-1, 1):
        for b in (-1, 1): m.beam('stahl', q(0, a, b), q(H_, a, b), .16); m.box('beton', q(0, a, b) + [0, .2, 0], (.6, .4, .6))
    for i in range(N):
        y0, y1 = i * H_ / N, (i + 1) * H_ / N
        for a, b, c, d in ((-1, -1, 1, -1), (1, -1, 1, 1), (1, 1, -1, 1), (-1, 1, -1, -1)): m.beam('stahl', q(y0, a, b), q(y1, c, d) if i % 2 else q(y1, c, d), .07); m.beam('stahl', q(y1, a, b), q(y1, c, d), .07)
    m.box('stahl', (0, H_ + .05, .1), (3.2, .1, 1.5)); lean = lambda x, y: np.array([x, H_ + .6 + y * np.cos(.42), .55 + y * -np.sin(.42) * -1])
    for y in np.linspace(0, 4.4, 5): m.beam('stahl', lean(-3.1, y), lean(3.1, y), .11)
    for x in (-3, -1.5, 0, 1.5, 3): m.beam('stahl', lean(x, -.2), lean(x, 4.6), .10)
    for s in (-1, 1): m.beam('stahl', (s * .9, H_, -.4), lean(s * 1.5, 3.4), .12)
    return m
def tunnel():
    """Spielertunnel am Rand, Öffnung nach +z."""
    m = Model(); n = 15; a = np.linspace(0, PI, n); prof = np.array([[-1.65, 0], [-1.65, 1.5]] + [[-1.65 * np.cos(t), 1.5 + .95 * np.sin(t)] for t in a[1:-1]] + [[1.65, 1.5], [1.65, 0]])
    for z0, z1 in [(-1.8 + i * .6, -1.2 + i * .6) for i in range(5)]:
        for p, q in zip(prof[:-1], prof[1:]): o = np.array([p[0] + q[0], p[1] + q[1] - 2.2, 0]); m.quad('plane', [(p[0], p[1], z0), (q[0], q[1], z0), (q[0], q[1], z1), (p[0], p[1], z1)], None, o); m.quad('planeinnen', [(p[0] * .985, p[1] * .985, z0), (q[0] * .985, q[1] * .985, z0), (q[0] * .985, q[1] * .985, z1), (p[0] * .985, p[1] * .985, z1)], None, -o)
    for z in np.linspace(-1.8, 1.2, 6): m.tube('alu', [(p[0] * 1.01, p[1] * 1.01, z) for p in prof], .03, 6)
    m.quad('teppich', [(-1.6, .02, -1.8), (1.6, .02, -1.8), (1.6, .02, 2.0), (-1.6, .02, 2.0)], None, (0, 1, 0)); m.quad('gang', [(-1.6, 0, -1.79), (1.6, 0, -1.79), (1.6, 2.4, -1.79), (-1.6, 2.4, -1.79)], None, (0, 0, 1)); return m
def crate():
    """Betreuerkram neben der Bank: Kühlbox, Tasche, Flaschen, Bälle."""
    m = Model(); m.box('blau', (0, .2, 0), (.62, .36, .38)); m.box('weiss', (0, .40, 0), (.64, .05, .40)); m.box('schwarz', (.85, .16, .05), (.62, .3, .3)); m.tube('schwarz', [(.62, .3, .05), (.72, .44, .05), (.98, .44, .05), (1.08, .3, .05)], .014, 5)
    for i in range(5): m.tube('gelbgruen' if i % 2 else 'weiss', [(-.62 - .09 * (i % 3), 0, -.1 + .12 * (i // 3)), (-.62 - .09 * (i % 3), .2, -.1 + .12 * (i // 3))], .035, 8)
    for x, z in ((1.45, 0), (1.72, .1), (1.56, .27)): m.lathe('weiss', (x, .12, z), [(.12 * np.sin(t), -.12 * np.cos(t)) for t in np.linspace(0.01, PI - .01, 8)], 12)
    return m


# ---------- Verschattung und Ausgabe ----------
UVS = ('front', 'logen', 'logen2', 'ribbon', 'dach')                                     # nur diese bekommen im Spiel ein Bild
def build(name, m, ao, dist=4., smooth=()):
    """Alle Flächen eines Modells als ein Objekt je Material, mit gemeinsamer Verschattung in den Punktfarben."""
    s = bpy.context.scene; objs = []
    for mat, fs in m.f.items():
        p = np.concatenate([f[0] for f in fs]); uv = np.stack([f[1] for f in fs]); q = np.arange(len(p)).reshape(-1, 4)
        if mat in smooth: u, inv = np.unique(np.round(p, 5), axis=0, return_inverse=True); p, q = u, inv.reshape(-1, 4)
        o = bl.mesh(f'{name}_{mat}', p, q, uv, flat=mat not in smooth, check=False); o.data.materials.append(bpy.data.materials.get(mat) or bl.material(mat)); a = o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); a.data.foreach_set('color', np.ones(len(a.data) * 4, 'f4')); o.data.color_attributes.active_color = a; objs.append(o)
    if ao:
        g = bl.mesh('boden', np.array([[-80, 0, -80], [-80, 0, 80], [80, 0, 80], [80, 0, -80.]]), np.array([[0, 1, 2, 3]])); hidden = [o for o in objs if o.name.endswith(('acryl', 'licht'))]
        for o in hidden: o.hide_render = True
        s.world = s.world or bpy.data.worlds.new('w'); s.world.light_settings.distance = dist; s.render.bake.target = 'VERTEX_COLORS'
        for o in objs:
            if o not in hidden: bl.only(o); bpy.ops.object.bake(type='AO')
        bl.drop(g)
        for o in hidden: o.hide_render = False
    for o in objs:                                                                         # gerundete Werte packen sich viel kleiner
        o.hide_set(True); o.hide_render = True; me = o.data; a = me.color_attributes['Col']; c = np.empty(len(a.data) * 4, 'f4'); a.data.foreach_get('color', c); a.data.foreach_set('color', np.round(np.clip(c, 0, 1) * 31) / 31); v = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', v); me.vertices.foreach_set('co', np.round(v, 3))
        if o.name.rsplit('_', 1)[-1] not in UVS: me.uv_layers.remove(me.uv_layers['UVMap'])
    return objs


if __name__ == '__main__':
    bl.reset(); bl.gpu(48); info = dict(ax=AX, az=AZ, r=R0, kinds={}); allo = []
    for n, f in (('arena', arena), ('offen', bowl), ('park', park)):
        m, I = f(); I['runs'] = runs(I); cnt = sum(r[-1] for r in I['runs']); del I['seats']; info['kinds'][n] = I; allo += build(n, m, True); log(n, cnt, 'Plätze', {k: 2 * len(v) for k, v in m.f.items()})
    for n, f, sm in (('bank', dugout, ('leder', 'alu', 'acryl')), ('sitzplatz', stool, ()), ('tor', goal, ('tor', 'alu', 'huelse')), ('fahne', corner, ('gummi', 'stange', 'gelbgruen')), ('kamera', tvcam, ()), ('foto', photo, ()), ('strahler', lamp, ()), ('mast', mast, ()), ('tunnel', tunnel, ('plane', 'planeinnen', 'alu')), ('kiste', crate, ())): m = f(); allo += build(n, m, n not in ('strahler', 'sitzplatz', 'foto'), .8 if n != 'mast' else 2, sm); log(n, {k: 2 * len(v) for k, v in m.f.items()})
    for o in allo: o.hide_set(False); o.hide_render = False
    f = os.path.join(OUT, 'stadium.glb'); bpy.ops.export_scene.gltf(filepath=f, export_format='GLB', export_yup=True, export_animations=False, export_materials='PLACEHOLDER', export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_meshopt_compression_enable=True)
    json.dump(info, open(os.path.join(OUT, 'stadium.json'), 'w'), separators=(',', ':')); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(H.ROOT, 'build', 'stadium.blend'), compress=True); log('fertig', {n: os.path.getsize(os.path.join(OUT, n)) // 1024 for n in ('stadium.glb', 'stadium.json')})
