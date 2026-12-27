"""Kopf: eigene Gesichtsform je Spieler, gemeinsames Netz und gemeinsame Abwicklung, gemalte Haut mit Bart und Brauen."""
import numpy as np
from PIL import Image
import human as H, paint as P
from human import step, unit

# Ausschnitt des Kopfes in der Hautvorlage (u links, rechts, v oben, unten) und Platz des Auges im neuen Bild
CROP = (.6370, .9990, .1690, .8660)
EYE = .135
QUV = np.array([[H.VT[c[1]] for c in q] for q in H.BODY]) * [1, -1] + [0, 1]


def morph(B, shape):
    """Punkte des Grundkörpers mit eigenem Kopf. Unterhalb des Halses bleibt alles gleich, damit der Kragen passt."""
    if shape is None: return B.v.copy()
    C = H.Body(shape); d = B.J['neck'] - C.J['neck']; y = B.v[:, 1]; m = step(y, B.J['neck'][1] - .035, B.J['neck'][1] + .045)[:, None]; m = np.where((np.abs(B.v[:, [0]]) > .2), 0, m); return B.v * (1 - m) + (C.v + d) * m


def faces(B):
    c = B.v[H.QUADS].mean(1); u = QUV.mean(1); return np.nonzero((u[:, 0] > CROP[0]) & (u[:, 1] > CROP[2]) & (u[:, 1] < CROP[3]) & (c[:, 1] > B.J['neck'][1] - .07) & (np.abs(c[:, 0]) < .13))[0]


def throat(B):
    """Der Hals vorn gehört in der Vorlage zum Rumpf und bekommt einen eigenen Platz unten links."""
    c = B.v[H.QUADS].mean(1); u = QUV.mean(1); return np.nonzero((u[:, 0] < .6) & (u[:, 1] < .2) & (c[:, 1] > B.J['neck'][1] - .07) & (np.abs(c[:, 0]) < .13))[0]


def crop_uv(uv): return (uv - [CROP[0], CROP[2]]) / [CROP[1] - CROP[0], CROP[3] - CROP[2]]


def mesh(B, v):
    """Kopf mit Augen als ein Netz. Rückgabe: Punkte, Dreiecke, uv je Ecke, Gewichte, Kennung (0 Haut, 1 Auge)."""
    f, g = faces(B), throat(B); lo, hi = QUV[g].reshape(-1, 2).min(0), QUV[g].reshape(-1, 2).max(0); q = np.concatenate([H.QUADS[f], H.QUADS[g]]); uv = np.concatenate([crop_uv(QUV[f]), (QUV[g] - lo) / (hi - lo) * [.205, .135] + [.006, .858]]); src = np.concatenate([QUV[f], QUV[g]]); t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); uv = np.concatenate([uv[:, [0, 1, 2]], uv[:, [0, 2, 3]]]); t, (p, w) = H.compact(t, [v, H.WEI]); w = H.smooth(w, t, 2)
    lab = np.zeros(len(t), int); E, _, _ = H.fit('low-poly', v); parts = [(p, t, uv, w, lab)]
    for s in (1, -1):
        e = E[E[:, 0] * s > 0]; c = (e.max(0) + e.min(0)) / 2; r = (e[:, 0].max() - e[:, 0].min()) / 2; c[2] = e[:, 2].max() - r; n, m = 9, 18; pts, uu = [[0, 0, 1.]], [[0, 0]]
        for i in range(1, n + 1):
            a = i / n * 1.62
            for j in range(m): b = j / m * 2 * np.pi; pts.append([np.sin(a) * np.cos(b), np.sin(a) * np.sin(b), np.cos(a)]); k = min(1, np.sin(min(a, 1.57))); uu.append([k * np.cos(b), k * np.sin(b)])
        pts, uu = np.array(pts), np.array(uu); front = np.exp(-((np.hypot(uu[:, 0], uu[:, 1]) / .42) ** 4)) * (pts[:, 2] > 0); pts = pts * (1 + .035 * front[:, None]); tri = [[0, 1 + j, 1 + (j + 1) % m] for j in range(m)]
        for i in range(n - 1):
            for j in range(m): a, b = 1 + i * m + j, 1 + i * m + (j + 1) % m; tri += [[a, a + m, b + m], [a, b + m, b]]
        tri = np.array(tri); gaze = H.rot_between(np.array([0, 0, 1.]), unit(np.array([-.035 * s, -.02, 1]))); pw = np.zeros((len(pts), len(H.BONES))); pw[:, H.BI['head']] = 1; parts.append((c + pts @ gaze.T * r * 1.005, tri, (uu[tri] * [.47, -.47] + .5) * EYE, pw, np.ones(len(tri), int)))
    o, out = 0, [[], [], [], [], []]
    for (a, b, c, d, e) in parts:
        for l, x in zip(out, (a, b + o, c, d, e)): l.append(x)
        o += len(a)
    B.src_uv = np.concatenate([src[:, [0, 1, 2]], src[:, [0, 2, 3]]]); return [np.concatenate(x) for x in out]


def marks(v):
    """Messpunkte im Gesicht aus den Gelenkhilfen der Vorlage."""
    j = lambda n: v[H.JV[n]].mean(0); eye = (j('l-eye') + j('r-eye') * [-1, 1, 1]) / 2; return dict(eye=eye, mouth=j('mouth'), jaw=j('jaw'), top=j('head-2'))


def texture(B, v, look, size=1024, brow_png=None, log=print):
    """Malt die Kopfhaut. look: skin, tone, hair (Farbe), beard 0..1, brow, iris, fade."""
    p, t, uv, w, lab = mesh(B, v); sk = lab == 0; tri, bar = P.raster(uv[sk], (size, size)); mask = tri >= 0; pos = P.at(p, tri, bar, t[sk]); nor = P.at(H.normals(p, t[sk]), tri, bar, t[sk]); src = np.asarray(Image.open(H.src(look['skin'])).convert('RGB'), float) / 255
    su, sv = np.moveaxis(P.at(B.src_uv, tri, bar), -1, 0); col = P.sample(src, su, sv); lin = P.linear(col); M = marks(v); X, Y, Z = np.moveaxis(pos, -1, 0); ax = np.abs(X); ey, ez = M['eye'][1], M['eye'][2]
    tone = np.array(look.get('tone', (1, 1, 1))); lin = lin * tone; hair = np.array(look['hair'])
    fine = P.noise3(pos, 2100., 8); n1 = P.noise3(pos, 900.); n2 = P.noise3(pos, 420., 3); n3 = P.noise3(pos, 60., 5)
    # Durchblutung: Wangen, Nase, Ohren etwas röter, um die Augen kühler
    red = np.exp(-(((ax - .048) / .022) ** 2 + ((Y - (ey - .040)) / .022) ** 2)) * step(Z, ez - .04, ez) + .8 * np.exp(-((ax / .016) ** 2 + ((Y - (ey - .035)) / .014) ** 2)) * step(Z, ez, ez + .02) + .7 * step(ax, .070, .082) * step(np.abs(Y - ey + .01), .045, .03); lin = lin * (1 + red[..., None] * np.array([.10, -.07, -.06]) * look.get('blush', 1)); lin = lin * (.96 + .08 * n3[..., None])
    # Kopfhaut unter den Haaren
    s = hairline(X, Y, Z, M, look); lin = lin * (1 - .72 * s[..., None]) + (hair * .55 + lin * .12) * .72 * s[..., None] * (.75 + .5 * n1[..., None])
    # Bartschatten: einzelne Stoppeln plus dunklere Haut darunter
    b = beard(X, Y, Z, M) * look.get('beard', .5); dots = step(fine * .7 + n1 * .3, .46, .70) * (.7 + .5 * n2); lin = lin * (1 - b[..., None] * np.array([.40, .34, .28])) * (1 - (b * dots)[..., None] * .42) + hair * (b * dots)[..., None] * .10
    # Brauen aus der Vorlage aufprojizieren
    if look.get('brow'): a = np.clip(brows(pos, v, look['brow'], mask, M) * look.get('browa', 1.7), 0, .94); lin = lin * (1 - a[..., None]) + hair * np.array(look.get('browk', .55)) * (.7 + .6 * fine[..., None]) * a[..., None]
    out = P.srgb(np.clip(lin, 0, 1)); h = np.asarray(Image.open(H.src(look['skin'])).convert('L'), float) / 255; h = P.sample(h, su, sv); out = P.spread(out, mask, 16)
    e = P.eye(int(size * EYE), look.get('iris', ((.30, .17, .08), (.50, .33, .16)))); out[:len(e), :len(e)] = e
    pore = (h - P.blur(h, 5)) * .5 + (n1 - .5) * .035 + (n2 - .5) * .03; return out, dict(mask=mask, pos=pos, nor=nor, pore=pore * mask, beard=b, scalp=s, tri=tri, bar=bar, M=M)


def hairline(X, Y, Z, M, look):
    """Anteil Kopfhaar: Stirnansatz, Schläfen, um die Ohren, Nacken."""
    ey, ez = M['eye'][1], M['eye'][2]; ax = np.abs(X); front = ey + .064 + look.get('line', 0) - 1.6 * np.clip(ax - .045, 0, 1) * .9 + .012 * np.exp(-((ax - .042) / .014) ** 2)
    top = step(Y - front, -.004, .006); side = step(Z, ez - .044, ez - .052) * step(Y, ey - .028, ey - .015); ear = np.exp(-(((Z - (ez - .098)) / .024) ** 4 + ((Y - (ey - .012)) / .034) ** 4)); nape = step(Z, ez - .110, ez - .125) * step(Y, ey - .080, ey - .055)
    return np.clip(np.maximum(np.maximum(top * step(Z, -9, -8), side * step(Z, ez - .125, ez - .115) * 1.), nape) * (1 - ear) * step(ax, .092, .086), 0, 1)


def beard(X, Y, Z, M):
    ey, ez = M['eye'][1], M['eye'][2]; ax = np.abs(X); my = ey - .0655; cheek = np.interp(Z, [ez - .075, ez - .05, ez - .02, ez + .02], [ey - .012, ey - .030, ey - .052, ey - .060]); a = step(Y, cheek + .006, cheek - .008) * step(Z, ez - .098, ez - .080)
    stache = np.exp(-((ax / .030) ** 4)) * step(np.abs(Y - (my + .0135)), .0065, .004) * step(Z, ez, ez + .01); lips = np.exp(-(((ax) / .0275) ** 4 + ((Y - my) / .0085) ** 4)) * step(Z, ez - .01, ez + .005); nose = np.exp(-((ax / .030) ** 4 + ((Y - (ey - .036)) / .0165) ** 4)) * step(Z, ez - .005, ez + .01); neck = step(Y, ey - .150, ey - .115)
    return np.clip(np.maximum(a * (1 - nose), stache) * (1 - lips) * neck, 0, 1)


def brows(pos, v, name, mask, M):
    from mathutils.bvhtree import BVHTree
    pts, vt, fs = H.fit(name, v); t = np.array(H.fan([[c[0] for c in q] for q in fs])); u = np.array(H.fan([[c[1] for c in q] for q in fs])); tree = BVHTree.FromPolygons(pts.tolist(), t.tolist()); im = np.asarray(Image.open(H.src(name + '.png')).convert('RGBA'), float)[..., 3] / 255; lo, hi = pts.min(0) - .006, pts.max(0) + .006
    k = mask & (pos > lo).all(-1) & (pos < hi).all(-1); idx = np.argwhere(k); out = np.zeros(mask.shape); us, vs, ok = [], [], []
    for q in pos[k].tolist():
        c, n, i, d = tree.find_nearest(q)
        a, b, e = pts[t[i]]; c = np.array(c); n0 = np.cross(b - a, e - a); A = n0 @ n0; w1 = np.cross(c - a, e - a) @ n0 / A; w2 = np.cross(b - a, c - a) @ n0 / A; g = vt[u[i]]; r = g[0] * (1 - w1 - w2) + g[1] * w1 + g[2] * w2; us.append(r[0]); vs.append(1 - r[1]); ok.append(np.linalg.norm(c - q) < .0045)
    if len(idx): out[tuple(idx.T)] = P.sample(im, np.array(us), np.array(vs)) * np.array(ok)
    return out
