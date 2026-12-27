"""Zuschauer und Personal: zwölf Personen aus MakeHuman-Körpern, -Kleidung und -Frisuren (alles CC0), je drei Detailstufen.

Aufruf über art/build.ps1 crowd. Ergebnis: client/assets/crowd.glb (Netze mit Knochengewichten), crowd.json (Bewegungen, Gelenke),
crowd_c.webp (Farbe) und crowd_m.webp (Maske: Rot Oberteil, Grün Hose, Blau Haare, Rot+Grün Schal und Mütze). Eingefärbt wird im Spiel.
"""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
import human as H, bl, paint as P, players, rig, motion as M
from human import BI, BONES, step, unit
from motion import pose, keys, grab
from PIL import Image

T0 = time.time(); log = lambda *a: print('[%.1f]' % (time.time() - T0), *a, flush=True)
OUT = os.path.normpath(os.path.join(H.ROOT, '..', 'client', 'assets')); C = lambda n: '../crowd/' + n
CROP = (.6370, .1690, .9990, .8660); HIPY = .03

# ---------- Wer steht im Stadion ----------
_y = 'universal-male-young-averagemuscle-'; _f = {C('universal-female-young-averagemuscle-averageweight'): 1, C('female-young-averagemuscle-averageweight-idealproportions'): .4}
BODIES = {'m': {**players.BODY, 'universal-male-young-maxmuscle-averageweight': .2}, 'dick': {C('caucasian-male-old'): 1, C('universal-male-old-averagemuscle-maxweight'): .55}, 'breit': {'caucasian-male-young': 1, C(_y + 'maxweight'): .55}, 'afr': {'african-male-young': 1, _y + 'minweight': .2}, 'asi': {'asian-male-young': 1},
          'f': {C('caucasian-female-young'): 1, **_f}, 'fa': {C('african-female-young'): 1, **_f}, 'fs': {C('asian-female-young'): 1, **_f, C('universal-female-young-averagemuscle-minweight'): .3}}
SKINS = {'m1': 'middleage_lightskinned_male_diffuse.png', 'm2': 'middleage_darkskinned_male_diffuse.png', 'm3': 'young_lightskinned_male_diffuse2.png', 'm4': C('skin_m4.webp'), 'f1': C('skin_f1.webp'), 'f2': C('skin_f2.webp'), 'f3': C('skin_f3.webp')}
SUIT = {'hemd': 'male_casualsuit01', 'pulli': 'male_casualsuit02', 'streif': 'male_casualsuit03', 'shirt': 'male_casualsuit04', 'jacke': 'male_casualsuit05', 'top': 'female_casualsuit01', 'weste': 'male_casualsuit05', 'anzug': 'male_casualsuit02'}
PEOPLE = [dict(body='m', suit='jacke', hair='short04', shoes='shoes02', skin='m1'), dict(body='breit', suit='pulli', hat=1, scarf=1, shoes='shoes05', skin='m3'), dict(body='dick', suit='hemd', hair='short02', shoes='shoes04', skin='m4'), dict(body='afr', suit='shirt', hair='short02', shoes='shoes05', skin='m2', scarf=1),
          dict(body='asi', suit='streif', hair='short03', shoes='shoes04', skin='m3'), dict(body='dick', suit='jacke', hat=1, scarf=1, shoes='shoes04', skin='m4'),
          dict(body='f', suit='top', hair='ponytail01', shoes='shoes05', skin='f1'), dict(body='f', suit='jacke', hair='long01', scarf=1, shoes='shoes02', skin='f3'), dict(body='fs', suit='pulli', hair='bob01', shoes='shoes05', skin='f3'), dict(body='fa', suit='jacke', hair='afro01', shoes='shoes04', skin='f2'),
          dict(body='m', suit='weste', hat=2, shoes='shoes04', skin='m1', staff=1), dict(body='afr', suit='anzug', hair='short02', shoes='shoes05', skin='m2', staff=1)]
FEMALE = lambda b: b[0] == 'f'
LOD = [dict(head=170, hair=110, suit=300, shoes=48, hand=64, scarf=80), dict(head=56, hair=40, suit=120, shoes=16, hand=20, scarf=26)]; FAR = 84


# ---------- Bildatlas ----------
AW, AH = 1024, 1152; TILE = {}
for i, n in enumerate(SUIT): TILE[n] = (i % 3 * 288, i // 3 * 288, 288, 288)
for i, n in enumerate(SKINS): TILE[n] = ((872, 288 * i, 144, 280) if i < 3 else (144 * (i - 3), 868, 144, 280))
HAIRS = ['short02', 'short03', 'short04', 'bob01', 'long01', 'ponytail01', 'afro01']
for i, n in enumerate(HAIRS + ['wolle']): TILE[n] = (576 + i % 4 * 112, 868 + i // 4 * 112, 112, 112)
for i, n in enumerate(['shoes02', 'shoes04', 'shoes05']): TILE[n] = (576 + i * 96, 576, 96, 96)
for i, n in enumerate(SKINS): TILE['haut_' + n] = (576 + i * 40, 676, 40, 40)
TILE['schal'] = (576, 720, 256, 48)
CT, MT = np.zeros((AH, AW, 3)), np.zeros((AH, AW, 3))
def put(n, c, m=0.): x, y, w, h = TILE[n]; CT[y:y + h, x:x + w] = np.clip(c, 0, 1); MT[y:y + h, x:x + w] = m
def uv_in(n, uv, inset=1.5): x, y, w, h = TILE[n]; return (np.clip(uv, 0, 1) * [w - 2 * inset, h - 2 * inset] + [x + inset, y + inset]) / [AW, AH]
def load(n, size, box=None):
    im = Image.open(H.src(n)); im = im.convert('RGBA'); w, h = im.size
    if box: im = im.crop((int(box[0] * w), int(box[1] * h), int(box[2] * w), int(box[3] * h)))
    a = np.asarray(im.resize(size, Image.LANCZOS), float) / 255; return P.linear(a[..., :3]), a[..., 3]


class Net:
    """Netz mit Bildlage je Ecke (u rechts, v unten, im Atlas) und Knochengewichten."""
    def __init__(s, p, t, uv, w): s.p, s.t, s.uv, s.w = p, t, uv, w
def join(ms): o = np.cumsum([0] + [len(m.p) for m in ms]); return Net(np.concatenate([m.p for m in ms]), np.concatenate([m.t + k for m, k in zip(ms, o)]), np.concatenate([m.uv for m in ms]), np.concatenate([m.w for m in ms]))
def near(m, q):
    from mathutils.bvhtree import BVHTree
    r = [BVHTree_find(x) for BVHTree_find in [BVHTree.FromPolygons(m.p.tolist(), m.t.tolist()).find_nearest] for x in q.tolist()]; i = np.array([x[2] for x in r]); c = np.array([list(x[0]) for x in r]); a, b, e = [m.p[m.t[i, k]] for k in range(3)]; n = np.cross(b - a, e - a); A = np.maximum((n * n).sum(1), 1e-20); w1 = (np.cross(c - a, e - a) * n).sum(1) / A; w2 = (np.cross(b - a, c - a) * n).sum(1) / A; return i, np.clip(np.stack([1 - w1 - w2, w1, w2], 1), 0, 1)
def lighter(m, count):
    if len(m.t) <= count: return m
    o = bl.mesh('lod', m.p, m.t, m.uv * [1, -1] + [0, 1]); bl.only(o); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = count / len(m.t); d.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d'); p = bl.points(o); t, l = bl.tris(o); uv = bl.loops_uv(o)[l] * [1, -1] + [0, 1]; bl.drop(o); i, b = near(m, p); return Net(p, t, uv.astype(float), (m.w[m.t[i]] * b[..., None]).sum(1))


# ---------- Kleidung anziehen ----------
def fit(name, B):
    """Kleidung (mhclo) auf den geformten Körper legen. Rückgabe: Punkte, Bildpunkte, Flächen, Gewichte, verdeckte Körperpunkte."""
    rows, W, hide, scale, on = [], [], set(), np.ones(3), 0
    for line in open(H.src(name + '.mhclo'), encoding='utf8'):
        p = line.split()
        if not p or p[0][0] == '#': continue
        if p[0] in ('x_scale', 'y_scale', 'z_scale'): k = 'xyz'.index(p[0][0]); scale[k] = abs(B.raw[int(p[1])][k] - B.raw[int(p[2])][k]) / float(p[3]); continue
        if p[0] == 'verts': on = 1; continue
        if p[0] == 'delete_verts': on = 2; continue
        if on == 1:
            if p[0][0].isalpha(): continue
            f = [float(x) for x in p]
            if len(f) == 1: rows.append(B.raw[int(f[0])]); W.append(H.WEI[int(f[0])])
            else: i = [int(x) for x in f[:3]]; b = np.array(f[3:6]); rows.append(b @ B.raw[i] + np.array(f[6:9]) * scale); W.append(np.maximum(b, 0) @ H.WEI[i])
        elif on == 2:
            k = 0
            while k < len(p):
                a = int(p[k])
                if k + 2 < len(p) and p[k + 1] == '-': hide.update(range(a, int(p[k + 2]) + 1)); k += 3
                else: hide.add(a); k += 1
    _, vt, faces, _ = H.read_obj(H.src(name + '.obj')); w = np.array(W); w = w / np.maximum(w.sum(1, keepdims=True), 1e-9); return B.place(np.array(rows)), vt, faces, w, hide


def netof(p, vt, faces, w, tile):
    c = np.array(H.fan(faces)); uv = vt[c[..., 1]] * [1, -1] + [0, 1]; return Net(p, c[..., 0], uv_in(tile, uv - np.floor(uv.reshape(-1, 2).min(0) + 1e-6) if uv.min() < -.01 or uv.max() > 1.01 else uv), w)


def comps(t, n):
    """Zusammenhängende Teile (Hose, Hemd, Kragen ...)."""
    r = np.arange(n)
    while True:
        m = r[t].min(1); q = r.copy(); [np.minimum.at(q, t[:, k], m) for k in range(3)]; q = q[q]
        if (q == r).all(): return r[t[:, 0]]
        r = q


grey = lambda c: c @ np.array([.3, .55, .15])
def clothes(n, B):
    """Farbe und Maske eines Kleidungsstücks malen: Hose und Oberteil neutral grau, damit das Spiel sie einfärben kann."""
    p, vt, faces, w, _ = fit(C(SUIT[n]), B); net = netof(p, vt, faces, w, n); x, y, tw, th = TILE[n]; S = 288; tri, bar = P.raster((net.uv * [AW, AH] - [x, y]) / S, (S, S)); mk = tri >= 0; pos = P.at(net.p, tri, bar, net.t); X, Y, Z = np.moveaxis(pos, -1, 0)
    c, _ = load(C(SUIT[n]) + '.webp', (S, S)); g = grey(c); lab = comps(net.t, len(net.p)); hip = B.J['hips'][1]; low = np.zeros(len(net.t), bool)
    for i in np.unique(lab): k = lab == i; q = net.p[net.t[k]].reshape(-1, 3); low[k] = q[:, 1].mean() < hip + .02 and q[:, 1].max() < hip + .28
    leg = (low[np.maximum(tri, 0)] if n != 'hemd' else Y < hip + .02) & mk; top = ~leg & mk; L = np.ones((S, S))
    for r in (leg, top):
        if r.any(): L[r] = np.clip(g[r] / np.median(g[r]), .3, 1.9)
    trim = np.zeros((S, S), bool); hue = (c[..., 0] > c[..., 2] * 1.6) & top
    if n in ('pulli', 'shirt', 'top', 'anzug'): badge = (np.abs(X) < .15) & (Y > hip + .16) & (Z > 0); trim = hue & ~badge; L[top] = 1 + .25 * (P.noise(X * 9 + Z * 7, Y * 13)[top] - .5)      # Aufdruck der Vorlage entfernen, Falten andeuten
    if n == 'streif': L[top] = np.clip(1 + (L[top] - 1) * .8, .35, 1.8)
    m = np.zeros((S, S, 3)); m[top, 0] = 1; m[leg, 1] = 1
    if n in ('jacke', 'weste'):
        body = top & (np.abs(X) < 2); seam = np.abs((Y * 13.5) % 1 - .5) * 2; L[body] = (L * (.62 + .52 * step(seam, .02, .5)))[body]      # Steppjacke: waagerechte Kammern
        zip_ = top & (np.abs(X) < .012) & (Z > 0); L[zip_] = .35
    col = L[..., None] * np.array([1, 1, 1.]) * .5
    if n == 'weste':                                                                               # Warnweste mit Reflexstreifen
        for a in (hip + .10, hip + .24): b = top & (np.abs(Y - a) < .026) & (np.abs(X) < .3); col[b] = [.62, .66, .70]; m[b] = 0
        b = top & (np.abs(np.abs(X) - .11) < .024) & (Y > hip + .24) & (np.abs(X) < .2); col[b] = [.62, .66, .70]; m[b] = 0
    if n == 'anzug': col[leg] = .5; s = leg & (np.abs(np.abs(X) - np.interp(Y, [.1, 1.0], [.20, .185])) < .02) & (np.abs(Z) < .03); col[s] = .8; m[s] = 0
    col[trim] = .85 if n != 'anzug' else .8; m[trim] = 0; put(n, P.spread(col, mk, 14), P.spread(m, mk, 14))


def paint(B):
    for n, f in SKINS.items():
        c, _ = load(f, (144, 280), CROP if f.endswith('.png') else None); b = B[next(q['body'] for q in PEOPLE if q['skin'] == n)]; c = c * (1.05 if FEMALE(n) else 1)
        q = H.QUADS; quv = (np.array([[H.VT[k[1]] for k in f_] for f_ in H.BODY]) * [1, -1] + [0, 1] - [CROP[0], CROP[1]]) / [CROP[2] - CROP[0], CROP[3] - CROP[1]]
        for e in ('l-eye', 'r-eye'):                                                              # Augen aufmalen: eigene Augäpfel wären aus der Entfernung verschwendet
            at = b.v[H.JV[e]].mean(0); d = np.linalg.norm(b.v[q].mean(1) - at - [0, 0, .012], axis=1); d[(quv.mean(1) < 0).any(1) | (quv.mean(1) > 1).any(1)] = 9; k = np.argsort(d)[:14]; u = quv[k].reshape(-1, 2).mean(0) * [144, 280]; yy, xx = np.mgrid[:280, :144] + .5; wx, wy = 4.4, 2.3; r = np.hypot((xx - u[0]) / wx, (yy - u[1]) / wy)[..., None]; c = np.where(r < 1, [.42, .38, .36], c); r2 = np.hypot(xx - u[0], yy - u[1])[..., None]; c = np.where(r2 < 2.1, [.035, .022, .016], c); c = np.where((r > 1) & (r < 1.35), c * .5, c)
        Q = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); u = np.concatenate([quv[:, [0, 1, 2]], quv[:, [0, 2, 3]]]); ok = ((u > 0) & (u < 1)).all((1, 2)) & (b.v[Q].mean(1)[:, 1] > b.J['neck'][1]); tr, ba = P.raster(u[ok], (280, 144)); pos = P.at(b.v, tr, ba, Q[ok]); ey = b.v[H.JV['l-eye']].mean(0); X, Y, Z = np.abs(pos[..., 0]), pos[..., 1] - ey[1], pos[..., 2] - ey[2]
        s = np.maximum(step(Y + .30 * X, .046, .060) * step(Z, .06, .03), step(Z + .10 + .15 * np.maximum(Y, 0), .012, -.012) * step(Y, -.055, -.03)) * (tr >= 0); m = np.zeros((280, 144, 3)); m[..., 2] = s; c = c * (1 - s[..., None]) + .26 * s[..., None]                 # Kopfhaut in Haarfarbe
        put(n, c, m); tone = c[110:170, 30:100].reshape(-1, 3).mean(0); yy = np.linspace(1.05, .85, 40)[:, None, None]; put('haut_' + n, np.ones((40, 40, 3)) * tone * yy)
    for n in SUIT: clothes(n, B['f' if n == 'top' else 'm'])
    for n in HAIRS:
        c, a = load(C(n) + '.webp', (112, 112)); g = grey(c); mk = a > .35; L = np.clip(g / np.median(g[mk]), .25, 2.4); L = P.spread(L, mk, 30); put(n, np.repeat(L[..., None], 3, 2) * .5, [0, 0, 1])
    y, x = np.mgrid[:112, :112]; rib = .7 + .5 * (np.sin(x * 1.1) > 0) * 1.; put('wolle', np.repeat((rib * .5)[..., None], 3, 2), [1, 1, 0])
    y, x = np.mgrid[:48, :256]; s = np.where((x // 24) % 2, 1.0, .0)[..., None]; put('schal', s * .5 * (.85 + .3 * P.noise(x * .5, y * .5))[..., None] + (1 - s) * np.array([.72, .74, .76]), s * [1, 1, 0])
    for n in ('shoes02', 'shoes04', 'shoes05'): c, _ = load(C(n) + '.webp', (96, 96)); put(n, c)


# ---------- Personen zusammensetzen ----------
def scarf(B, dressed):
    J = B.J; c = J['neck'] + [0, .012, .012]; n, m = 12, 6; a = np.arange(n) / n * 2 * np.pi; b = np.arange(m) / m * 2 * np.pi; p, uv, t = [], [], []; ring = lambda i, j: (i % n) * m + j % m
    for i in range(n):
        o = np.array([np.sin(a[i]) * .083, -.02 * np.cos(a[i]), np.cos(a[i]) * .088]); out = unit(o * [1, 0, 1])
        for j in range(m): p.append(c + o + out * np.cos(b[j]) * .026 + np.array([0, 1, 0]) * np.sin(b[j]) * .040)
    for i in range(n):
        for j in range(m):
            q = [ring(i, j), ring(i + 1, j), ring(i + 1, j + 1), ring(i, j + 1)]; u = [[i / n, j / m], [(i + 1) / n, j / m], [(i + 1) / n, (j + 1) / m], [i / n, (j + 1) / m]]; t += [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]; uv += [[u[0], u[1], u[2]], [u[0], u[2], u[3]]]
    from mathutils.bvhtree import BVHTree
    tr = BVHTree.FromPolygons(dressed.p.tolist(), dressed.t.tolist())
    for s in (-1, 1):
        o = len(p); rows = 5
        for r in range(rows):
            y = J['neck'][1] - .02 - r * (.085 + .01 * s)
            for e in (-.034, .034): x = s * .052 + e; h = tr.ray_cast((x, y, .6), (0, 0, -1)); p.append(np.array([x, y, (h[0][2] if h[0] else .12) + .022]))
        for r in range(rows - 1):
            q = [o + 2 * r, o + 2 * r + 1, o + 2 * r + 3, o + 2 * r + 2]; q = q if True else q; u = [[r / 4, 0], [r / 4, 1], [(r + 1) / 4, 1], [(r + 1) / 4, 0]]; t += [[q[0], q[3], q[2]], [q[0], q[2], q[1]]]; uv += [[u[0], u[3], u[2]], [u[0], u[2], u[1]]]
    p, t = np.array(p), np.array(t); w = np.zeros((len(p), len(BONES))); k = step(p[:, 1], J['neck'][1] - .05, J['neck'][1] + .05); w[:, BI['neck']] = k * .6; w[:, BI['chest']] = 1 - k * .6; return Net(p, t, uv_in('schal', np.array(uv, float)), w)


def hat(B, kind):
    """Strickmütze (1) oder Schirmmütze (2) aus der Kopfhaut der Person."""
    v = B.v; n = H.normals(v, np.concatenate([H.QUADS[:, [0, 1, 2]], H.QUADS[:, [0, 2, 3]]])); eye = v[H.JV['l-eye']].mean(0); f = v[H.QUADS].mean(1); k = (f[:, 1] > eye[1] + .034 - .25 * (f[:, 2] - eye[2] + .02)) & (f[:, 1] > eye[1] - .03) & (np.abs(f[:, 0]) < .12); q = H.QUADS[k]; t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); t, (p, nn) = H.compact(t, [v, n]); top = p[:, 1].max(); p = p + nn * (.014 if kind == 1 else .010); p = H.smooth(p, t, 4)
    a = np.arctan2(p[:, 0], p[:, 2]) / np.pi * .5 + .5; uv = np.stack([a, np.clip((top - p[:, 1]) / .16, 0, 1)], 1)[t]; w = np.zeros((len(p), len(BONES))); w[:, BI['head']] = 1; net = Net(p, t, uv_in('wolle', uv), w); extra = []
    if kind == 1: g = H.normals; import math; o = np.array([0, top + .028, p[:, 2].mean()]); s = [(math.cos(i / 7 * 6.283) * math.sin(j / 5 * 3.1416), math.cos(j / 5 * 3.1416), math.sin(i / 7 * 6.283) * math.sin(j / 5 * 3.1416)) for j in range(6) for i in range(7)]; tt = [x for j in range(5) for i in range(7) for x in ([j * 7 + i, j * 7 + (i + 1) % 7, (j + 1) * 7 + i], [j * 7 + (i + 1) % 7, (j + 1) * 7 + (i + 1) % 7, (j + 1) * 7 + i])]; extra = [Net(o + np.array(s) * .034, np.array(tt), uv_in('wolle', np.full((len(tt), 3, 2), .5)), np.repeat(w[:1], 42, 0))]
    else:
        z0 = p[p[:, 2] > 0][:, 2].max() - .012; y0 = eye[1] + .040; r = [[x * .072, y0 - .012 * abs(x) ** 2 - .016 * (z > 0), z0 - .035 * abs(x) ** 2 + z * .075 * (1 - .35 * abs(x) ** 2)] for z in (0, 1) for x in (-1, -.5, 0, .5, 1)]; tt = [y for i in range(4) for y in ([i, i + 5, i + 6], [i, i + 6, i + 1], [i, i + 6, i + 5], [i, i + 1, i + 6])]; extra = [Net(np.array(r), np.array(tt), uv_in('wolle', np.full((len(tt), 3, 2), .5)), np.repeat(w[:1], 10, 0))]
    return join([net] + extra)


def person(q, B):
    b = B[q['body']]; hide, parts = set(), {}
    for part, src_, tile in (('suit', SUIT[q['suit']], q['suit']), ('shoes', q['shoes'], q['shoes']), ('hair', q.get('hair'), q.get('hair'))):
        if src_: p, vt, f, w, h = fit(C(src_), b); parts[part] = netof(p, vt, f, w, tile); hide |= h if part != 'hair' else set()
    if q.get('hat'): parts['hair'] = hat(b, q['hat'])
    hid = np.zeros(len(b.v), bool); hid[list(hide)] = True; keep = ~hid[H.QUADS].any(1); quv = np.array([[H.VT[k[1]] for k in f] for f in H.BODY]) * [1, -1] + [0, 1]; hu = (quv - [CROP[0], CROP[1]]) / [CROP[2] - CROP[0], CROP[3] - CROP[1]]; mid = hu.mean(1); face = ((mid > 0) & (mid < 1)).all(1) & (b.v[H.QUADS].mean(1)[:, 1] > b.J['neck'][1] - .06); foot = b.v[H.QUADS].mean(1)[:, 1] < b.J['legLL'][1]
    def body(k, uv): Q = H.QUADS[k]; t = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]]); u = np.concatenate([uv[k][:, [0, 1, 2]], uv[k][:, [0, 2, 3]]]); t, (p, w) = H.compact(t, [b.v, H.WEI]); return Net(p, t, u, w)
    patch = uv_in('haut_' + q['skin'], np.stack([np.full(quv.shape[:2], .5), np.full(quv.shape[:2], .4)], -1), 4); parts['head'] = body(keep & face, uv_in(q['skin'], hu)); parts['hand'] = body(keep & ~face & ~foot, patch)
    if q.get('scarf'): parts['scarf'] = scarf(b, parts['suit'])
    full = join(list(parts.values())); lods = [join([lighter(m, L[n]) for n, m in parts.items()]) for L in LOD]
    # Ferne Stufe: geschlossener Körper, auf Kleidungsdicke aufgeblasen, Farbe je Punkt
    t = np.concatenate([H.QUADS[:, [0, 1, 2]], H.QUADS[:, [0, 2, 3]]]); t, (p, w) = H.compact(t, [b.v, H.WEI]); n = H.normals(p, t); up = step(p[:, 1], b.J['neck'][1], b.J['neck'][1] + .1); hand = w[:, [BI[x + s] for x in ('hand', 'fing') for s in 'LR']].sum(1); p = p + n * (.024 * (1 - up) * (1 - hand) + .012 * up * (p[:, 2] < b.J['head'][2] + .03))[:, None]; far = lighter(Net(p, t, np.zeros((len(t), 3, 2)), w), FAR); i, bc = near(full, far.p); uv = (full.uv[i] * bc[..., None]).sum(1); far.c = P.sample(P.blur(CT, 2), uv[:, 0], uv[:, 1]); m = P.sample(P.blur(MT, 1), uv[:, 0], uv[:, 1]); sc = np.minimum(m[:, 0], m[:, 1]); cls = np.stack([1 - m.max(1), m[:, 0] - sc, m[:, 1] - sc, m[:, 2], sc], 1).argmax(1); far.k = cls
    return lods, far


# ---------- Haltungen ----------
def library(rg):
    p = lambda **k: pose(rg, **k); hip = rg.hip; K = {}; seat = dict(py=.565 - hip, hx=-.10, sx=.20, nx=.02, lUx=-1.48, rUx=-1.48, lLx=1.48, rLx=1.45, lUz=.13, rUz=-.13, lF=.0, rF=.0); g = lambda S, at, **k: grab(rg, S, np.array(at), **k); both = lambda l, r, **k: g('R', r, **g('L', l, **k))
    lap = both([.13, .72, .30], [-.13, .72, .30], **seat, aLx=-.4, aRx=-.4, eL=-.9, eR=-.9); K['sitz'] = keys(rg, 4.2, (0, p(**lap)), (1.1, p(**{**lap, 'ny': .35, 'sx': .24})), (2.2, p(**{**lap, 'sx': .16, 'nx': -.06})), (3.2, p(**{**lap, 'ny': -.4, 'sz': .04})), loop=True, ground=False)
    s2 = {**seat, 'hx': .10, 'sx': .55, 'nx': -.45}; el = both([.05, .78, .47], [-.05, .78, .47], **s2, aLx=-.7, aRx=-.7, eL=-1.2, eR=-1.2); K['vor'] = keys(rg, 5, (0, p(**el)), (1.6, p(**{**el, 'ny': .3, 'nx': -.5})), (3.2, p(**{**el, 'sx': .60, 'ny': -.25})), loop=True, ground=False)
    ph = both([.08, 1.02, .34], [-.03, 1.02, .34], **{**seat, 'nx': .45}, aLx=-.5, aRx=-.5, eL=-1.7, eR=-1.7); K['handy'] = keys(rg, 5, (0, p(**ph)), (2.0, p(**{**ph, 'nx': .38, 'sx': .24})), (3.6, p(**{**ph, 'nx': .1, 'ny': .5})), loop=True, ground=False)
    st = dict(lUz=.09, rUz=-.09, sx=.05, lUx=-.03, rUx=-.03, lLx=.06, rLx=.06, lF=-.03, rF=-.03)
    def clap(b, y, z): o = both([.13, y - .03, z], [-.13, y + .03, z], **b, aLx=-.9, aRx=-.9, eL=-1.4, eR=-1.4); c = both([.028, y, z + .02], [-.028, y + .01, z + .02], **b, aLx=-.9, aRx=-.9, eL=-1.4, eR=-1.4); return o, c
    o, c = clap(seat, 1.02, .38); K['sitzklatsch'] = keys(rg, .52, (0, p(**o)), (.26, p(**c)), loop=True, ground=False); o, c = clap(st, 1.42, .36); K['klatsch'] = keys(rg, .48, (0, p(**o)), (.24, p(**{**c, 'py': -.02})), loop=True)
    up = dict(aLx=-2.75, aRx=-2.7, aLz=.32, aRz=-.34, eL=-.25, eR=-.3, nx=-.2, sx=-.06, fL=.1, fR=.1, lUz=.1, rUz=-.1); K['jubel'] = keys(rg, .8, (0, p(**{**up, 'eL': -.7, 'eR': -.7, 'aLx': -2.5, 'aRx': -2.4, 'py': -.09, 'lUx': -.35, 'rUx': -.35, 'lLx': .65, 'rLx': .65, 'lF': -.3, 'rF': -.3})), (.27, p(**{**up, 'py': .05})), (.42, p(**{**up, 'py': .20, 'lUx': -.1, 'lLx': .3, 'rLx': .3})), (.60, p(**{**up, 'py': .04})), loop=True, ground=False)
    f = dict(st, aLx=-.3, aLz=.3, eL=-1.1, fL=1.3, fR=1.4, nx=-.1); K['faust'] = keys(rg, .9, (0, p(**f, aRx=-1.6, aRz=-.35, eR=-1.7, sy=.15)), (.3, p(**f, aRx=-2.75, aRz=-.3, eR=-.35, sy=-.1, py=.0)), (.55, p(**f, aRx=-2.5, aRz=-.3, eR=-.8)), loop=True)
    h = both([.36, 2.02, .08], [-.36, 2.02, .08], **st, aLx=-2.7, aRx=-2.7, aLz=.3, aRz=-.3, eL=-.4, eR=-.4); K['schal'] = keys(rg, 2.2, (0, p(**{**h, 'sz': .16, 'hz': .04})), (1.1, p(**{**h, 'sz': -.16, 'hz': -.04})), loop=True)
    a = dict(st, aLx=-.02, aRx=-.02, aLz=.12, aRz=-.12, eL=-.3, eR=-.3); K['steh'] = keys(rg, 5.5, (0, p(**{**a, 'px': .02, 'hz': .03, 'ny': .45})), (1.8, p(**{**a, 'px': .03, 'hz': .04, 'ny': -.1})), (3.6, p(**{**a, 'px': -.03, 'hz': -.04, 'ny': -.55})), loop=True)
    x = both([-.12, 1.27, .21], [.13, 1.20, .23], **{**st, 'sx': .02}, aLx=-.6, aRx=-.6, aLz=-.1, aRz=.1, eL=-1.8, eR=-1.8); K['arme'] = keys(rg, 6, (0, p(**{**x, 'ny': .3, 'hz': .03, 'px': .02})), (2.2, p(**{**x, 'ny': -.15})), (4, p(**{**x, 'ny': -.4, 'hz': -.03, 'px': -.02})), loop=True)
    kn = dict(py=.53 - hip, sx=.18, lUx=-1.50, lLx=1.52, lUz=.16, rUx=.02, rLx=1.72, rUz=-.14, rF=.6, tR=1.0, nx=.02); cam = both([.05, 1.02, .44], [-.09, 1.07, .27], **kn, aLx=-.9, aRx=-.7, eL=-1.3, eR=-1.8); K['foto'] = keys(rg, 3.5, (0, p(**{**cam, 'sy': .07})), (1.7, p(**{**cam, 'sy': -.07})), loop=True, ground=False)
    z = dict(st, aLx=-.2, aLz=.45, eL=-1.7, nx=-.05); K['trainer'] = keys(rg, 3.2, (0, p(**z, aRx=-.4, aRz=-.3, eR=-1.2, sy=.1)), (.6, p(**z, aRx=-1.55, aRz=-.35, eR=-.35, sy=-.12, ny=.1)), (1.2, p(**z, aRx=-1.35, aRz=-.75, eR=-.3, sy=-.2)), (2.0, p(**z, aRx=-1.6, aRz=-.2, eR=-.4, sy=.05)), loop=True)
    return K


FRAMES = dict(sitz=5, vor=4, handy=4, sitzklatsch=4, klatsch=4, jubel=6, faust=5, schal=6, steh=5, arme=4, foto=3, trainer=6)


def sheet(done, B, K, path):
    """Kontrollbild: alle Personen in verschiedenen Haltungen, dazu die Detailstufen."""
    bpy.ops.wm.read_factory_settings(use_empty=True); tint = {1: [(.75, .55, .05), (.05, .12, .55), (.6, .05, .05), (.75, .75, .72), (.8, .3, .03), (.03, .03, .04)], 2: [(.05, .08, .17), (.03, .03, .035), (.22, .17, .1)], 3: [(.05, .03, .02), (.25, .14, .05), (.02, .015, .012)], 4: [(.55, .9, .05), (.03, .1, .6)]}; im = {}
    names = list(K)
    for i, (lods, far) in enumerate(done):
        T = [None] + [tint[k][i % len(tint[k])] for k in (1, 2, 3, 4)]
        if PEOPLE[i].get('staff'): T[1] = (.75, .95, .02) if i == 10 else (.02, .06, .35); T[2] = (.02, .06, .35) if i == 11 else (.03, .03, .035)
        sc = np.minimum(MT[..., 0], MT[..., 1])[..., None]; full = CT * (1 - MT.max(-1, keepdims=True)) + 2 * CT * ((MT[..., :1] - sc) * T[1] + (MT[..., 1:2] - sc) * T[2] + MT[..., 2:] * T[3] + sc * T[4]); mat = bl.material(f'm{i}', image=bl.image(f'a{i}', P.srgb(np.clip(full, 0, 1))), rough=.9)
        for r in range(3):
            n = names[(i + r * 5) % len(names)] if r else ('steh' if i < 12 else 'sitz'); c = K[n]; b = B[PEOPLE[i]['body']]; rg = RIGS[PEOPLE[i]['body']]; f = (len(c) * (i % 3)) // 3; L, ro = c.L[f:f + 1], c.root[f:f + 1] * [1, rg.hip / REF.hip, 1]; D, W_ = rg.world(L, ro); m = lods[0] if r < 2 else lods[1]; q = np.einsum('nb,bij,nbj->ni', m.w, D[0], m.p[:, None] - rg.J[None]) + m.w @ W_[0]
            q = q @ M.ry(-.35 if r != 1 else .5).T + [(i - 5.5) * 1.02, 0, -r * 2.2]; q[:, 1] += r * 1.0; o = bl.mesh('p', q, m.t, m.uv * [1, -1] + [0, 1]); o.data.materials.append(mat)
    s = bl.studio({'crowd': ((0, 3.2, 13), (0, 1.75, -2), 38)}, os.path.dirname(path), size=(1800, 1000), samples=24, floor=False); os.replace(os.path.join(os.path.dirname(path), 'crowd.png'), path)


if __name__ == '__main__':
    B = {n: H.Body({**s}) for n, s in BODIES.items()}; RIGS = {n: M.Rig(b) for n, b in B.items()}; REF = RIGS['m']; log('Körper'); paint(B); log('Atlas')
    done = [person(q, B) for q in PEOPLE]; log('Personen', [[len(m.t) for m in l] + [len(f.t)] for l, f in done]); K = library(REF); log('Haltungen', {n: len(c) for n, c in K.items()})
    save = lambda n, a, q, s=1: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1')).resize((AW // s, AH // s), Image.LANCZOS).save(os.path.join(OUT, n + '.webp'), quality=q, method=6); save('crowd_c', P.srgb(CT), 84); save('crowd_m', MT, 86, 2)
    clips = []
    for n, c in K.items(): k = FRAMES[n]; f = (np.arange(k) * len(c) / k).astype(int); q = M.quat(c.L[f].reshape(-1, 3, 3)).reshape(k, len(BONES), 4); clips.append(dict(name=n, n=k, dur=c.dur, q=np.round(q, 3).ravel().tolist(), p=np.round(c.root[f] / [1, REF.hip, 1], 4).ravel().tolist()))
    info = dict(bones=BONES, parent=[BONES.index(H.PARENT[b]) if H.PARENT[b] else -1 for b in BONES], clips=clips, people=[dict(hip=round(RIGS[q['body']].hip, 4), female=int(FEMALE(q['body'])), staff=q.get('staff', 0), scarf=int(bool(q.get('scarf') or q.get('hat'))), J=np.round([B[q['body']].J[b] for b in BONES], 4).ravel().tolist()) for q in PEOPLE])
    json.dump(info, open(os.path.join(OUT, 'crowd.json'), 'w'), separators=(',', ':'))
    bpy.ops.wm.read_factory_settings(use_empty=True); mat = bl.material('Crowd')
    for i, (q, (lods, far)) in enumerate(zip(PEOPLE, done)):
        ar = rig.armature(B[q['body']], f'S{i}')
        for k, m in enumerate(lods + [far]):
            o = bl.mesh(f'p{i}_{k}', m.p, m.t, m.uv * [1, -1] + [0, 1]); o.data.materials.append(mat)
            if k == 2: a = o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([m.c, (m.k[:, None] + 0.) / 4], 1).astype('f4').ravel()); o.data.color_attributes.active_color = a
            w = m.w / np.maximum(m.w.sum(1, keepdims=True), 1e-9); j = np.argsort(-w, 1)[:, :4]; tw = np.take_along_axis(w, j, 1); tw = np.where(tw < .03, 0, tw); tw /= tw.sum(1, keepdims=True)
            for bi, bn in enumerate(BONES):
                g = o.vertex_groups.new(name=bn); r, c = np.nonzero((j == bi) & (tw > 0))
                for v, x in zip(r.tolist(), tw[r, c].tolist()): g.add([v], x, 'REPLACE')
            o.parent = ar; o.modifiers.new('Skelett', 'ARMATURE').object = ar
    f = os.path.join(OUT, 'crowd.glb'); bpy.ops.export_scene.gltf(filepath=f, export_format='GLB', export_yup=True, export_animations=False, export_materials='PLACEHOLDER', export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_skins=True, export_influence_nb=4, export_morph=False, export_meshopt_compression_enable=True)
    log('fertig', {n: os.path.getsize(os.path.join(OUT, n)) // 1024 for n in ('crowd.glb', 'crowd.json', 'crowd_c.webp', 'crowd_m.webp')}); 
    if 'bild' in sys.argv: sheet(done, B, K, os.path.join(H.ROOT, 'build', 'crowd_sheet.png')); log('Kontrollbild')
