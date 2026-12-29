"""Frisuren aus einzelnen Strähnenkarten auf einer Haarkappe. Jede Frisur ist nur ein Eintrag in STYLES.

Gemeinsames Haarbild (gray, alpha): links vier Strähnenbündel, rechts oben dichtes Haar für die Kappe, darunter Locken, unten Wimpern.
"""
import numpy as np
from PIL import Image
import human as H, paint as P
from human import step, unit

CARD = [(i / 8 + .004, (i + 1) / 8 - .004, .004, .996) for i in range(4)]      # u links, rechts, v Wurzel, Spitze
CAP = (.508, .744, .008, .492); CAPC = (.756, .992, .008, .248); BRAID = (.756, .992, .260, .488); CURL = [(.504, .624, .504, .745), (.628, .748, .504, .745), (.752, .872, .504, .745), (.876, .996, .504, .745)]; LASH = (.504, .996, .755, .996)

# Reihenfolge = Nummer im Spiel (shared/roster.js), Neues hinten anhängen. Eine Frisur besteht aus Kappe (Volumen), Lagen von Strähnen und feinen Haaren am Ansatz.
# flow: Kämmrichtung (FLOW) · vol, sides: Dicke der Kappe oben und an den Seiten (m) · part: Lage des Scheitels
# top, side: Lage oben und an den Seiten: (Länge von, bis, Abstand von der Kappe am Ende, Breite der Karten) · quiff: zusätzlicher Stand über der Stirn · clump: wie stark Strähnen zusammenlaufen
# n: Karten je Lage (unten deckend, oben fein) · mid: nur ein Streifen dieser Breite trägt Deckhaar · curl: Locken statt Strähnen ('lock' Korkenzieher, 'kraus') · wave: Welle
# fade, from, to, dark: Kopfhaut: Rest an den Seiten, Höhe des Übergangs über dem Auge, Deckung · line: Haaransatz höher oder tiefer
STYLES = {
    'scheitel': dict(flow='part', part=.030, vol=.0085, sides=.0030, n=(300, 270), top=(.044, .066, .0080, .0170), side=(.015, .021, .0036, .0115), quiff=.013, clump=.62, fade=.8, **{'from': -.012}, to=.045, dark=.85),
    'locken': dict(flow='crown', vol=.0125, sides=.0045, n=(260, 330), top=(.024, .036, .0125, .0125), side=(.013, .018, .0050, .0100), curl='lock', clump=.2, dark=.85),
    'fransen': dict(flow='crown', vol=.0105, sides=.0045, n=(300, 280), top=(.044, .062, .0075, .0165), side=(.024, .032, .0045, .0135), clump=.70, fringe=1),
    'kurz': dict(flow='crown', vol=.0070, sides=.0024, n=(330, 330), top=(.017, .026, .0095, .0120), side=(.011, .015, .0032, .0100), quiff=.007, clump=.72, stand=.62, fade=.75, **{'from': -.012}, to=.045, dark=.88),
    'glatze': dict(bald=1, dark=.14),
    'rasur': dict(bald=1, dark=.92),
    'wellen': dict(flow='back', vol=.0130, sides=.0048, n=(300, 300), top=(.060, .088, .0110, .0180), side=(.026, .036, .0045, .0140), quiff=.016, clump=.66, wave=.50),
    'iro': dict(flow='hawk', vol=.0130, sides=.0006, n=(260, 300), top=(.028, .044, .0170, .0125), side=(.004, .006, .0010, .0080), clump=.70, stand=.85, mid=.036, fade=.35, to=.07, dark=.88),
    'hochfade': dict(flow='crown', vol=.0300, sides=.0010, n=(270, 330), top=(.014, .022, .0090, .0130), side=(.004, .006, .0010, .0090), curl='lock', clump=.1, high=1, fade=.22, **{'from': .012}, to=.066, dark=.92, line=-.007),
    'afro': dict(flow='crown', vol=.0460, sides=.0330, n=(300, 700), top=(.011, .018, .0090, .0135), side=(.011, .018, .0090, .0135), curl='kraus', clump=0, high=1, line=-.009, dark=.92),
    'dreads': dict(vol=.007, sides=.004, n=0, ropes=78, hang=1, dark=.9),
    'zoepfe': dict(vol=.0008, sides=.0006, n=0, rows=11, dark=.88, nocap=1),
    'dutt': dict(flow='knot', mess=.22, vol=.0055, sides=.0040, n=(300, 260), top=(.055, .080, .0030, .0160), side=(.050, .070, .0026, .0150), clump=.45, bun=1),
    'lang': dict(flow='back', vol=.0110, sides=.0070, n=(280, 300), top=(.19, .25, .0130, .0190), side=(.17, .22, .0100, .0180), clump=.60, long=1, wave=.32, hang=1),
    'undercut': dict(flow='part', part=.034, vol=.0150, sides=.0008, n=(300, 320), top=(.075, .100, .0090, .0170), side=(.004, .006, .0010, .0085), quiff=.012, clump=.66, wave=.18, fade=.40, **{'from': .004}, to=.064, dark=.90),
    'lockenmaehne': dict(flow='crown', vol=.0260, sides=.0200, n=(330, 520), top=(.055, .080, .0150, .0150), side=(.070, .105, .0130, .0150), curl='lock', clump=.15, line=-.003, dark=.88),
}
# Frisuren aus dem Shop: Nummern laufen weiter, gebaut von build_gear.py mit eigenem Kopfhautbild (dort sind die 16 Plätze voll) · bolt: einrasierte Blitze an den Seiten · nape: Haare im Nacken so lang (m)
EXTRA = {
    'blitzrasur': dict(bald=1, dark=.95, bolt=1),
    'vokuhila': dict(flow='crown', vol=.0090, sides=.0026, n=(330, 330), top=(.030, .042, .0095, .0135), side=(.012, .017, .0034, .0105), quiff=.008, clump=.70, stand=.35, fade=.70, **{'from': -.012}, to=.050, dark=.88, nape=(.105, .150), hang=1),
    'fadeknoten': dict(flow='knot', mess=.20, vol=.0070, sides=.0006, n=(300, 260), top=(.055, .080, .0034, .0160), side=(.004, .006, .0010, .0085), clump=.45, bun=1, fade=.34, **{'from': .006}, to=.058, dark=.92),
}
ALL = {**STYLES, **EXTRA}


def atlas(size=1024):
    """Haarbild: Rot = Helligkeit im Querschnitt der Strähne, Grün = Kennzahl der Strähne (jede bekommt im Spiel einen eigenen Ton), Blau = Tiefe im Bündel, Alpha = Deckung."""
    S = size * 2; im = np.zeros((S, S, 3)); al = np.zeros((S, S)); rng = np.random.default_rng(5)
    def strand(x, y, w, b, idn, depth, tip=1.):                         # Stützpunkte in Bildpunkten, Breite je Punkt, Helligkeit, Kennzahl, Tiefe
        ys = np.arange(int(np.ceil(y.min())), int(np.floor(y.max())) + 1)
        if not len(ys): return
        xs = np.interp(ys, y, x); ws = np.interp(ys, y, w)
        for k in range(-5, 6):
            c = np.round(xs).astype(int) + k; ok = (c >= 0) & (c < S); d = np.abs(c - xs); a = np.clip((ws - d) + .5, 0, 1) * ok; c = np.clip(c, 0, S - 1); o = a > .02; r, q = ys[o], c[o]; e = a[o][:, None]; sh = b * (1 - .45 * (d[o] / np.maximum(ws[o], .6)) ** 2); im[r, q] = im[r, q] * (1 - e) + np.stack([sh, np.full(len(r), idn), np.full(len(r), depth)], 1) * e; al[r, q] = np.maximum(al[r, q], a[o])
    #      Strähnen, Bündel, Breite, wie stark gebündelt, Längenstreuung, Rand
    kinds = ((190, 7, .96, .50, (.80, 1.0), .16), (150, 5, .94, .72, (.66, 1.0), .24), (74, 6, .92, .60, (.45, 1.0), .22), (165, 3, .90, .92, (.72, 1.0), .34))      # dichte Lage, lockiges Bündel, feine Einzelhaare, spitze Strähne
    for (u0, u1, v0, v1), (n, m, wide, tight, span, round_) in zip(CARD, kinds):
        cx, hw = (u0 + u1) / 2 * S, (u1 - u0) / 2 * S * .93 * wide; cl = np.linspace(-.78, .78, m) + rng.uniform(-.1, .1, m); reach = rng.uniform(.78, 1, m); bend = rng.uniform(-.10, .10, m)
        for i in range(n):                                              # hintere Haare zuerst: dunkler, breiter
            dep = i / n; o = rng.uniform(-1, 1); j = int(np.argmin(np.abs(cl - o) + rng.uniform(0, .25, m))); t = np.linspace(0, 1, 22); end = rng.uniform(*span) * (1 - round_ * abs(o)) * reach[j]; k = tight * t ** 1.25; x = o * (1 - k) + (cl[j] * (1 - .25 * t) + (o - cl[j]) * .10) * k + bend[j] * t ** 2 + .020 * np.sin(t * rng.uniform(3, 9) + rng.uniform(0, 6)) * t; strand(cx + np.clip(x, -1, 1) * hw, (v0 + (v1 - v0) * t * end) * S, (1.75 - 1.15 * t ** 2.2) * rng.uniform(.75, 1.25), rng.uniform(.50, 1) * (.55 + .45 * dep), rng.random(), dep)
    def field(tile, n, waves, base):                                    # dichtes Haar für die Kappe: Strähnen dicht an dicht, zu Bündeln gekämmt
        u0, u1, v0, v1 = tile; a, b, c, d = int(u0 * S), int(u1 * S), int(v0 * S), int(v1 * S); im[c:d, a:b] = (base, .5, 0); al[c:d, a:b] = 1; lane = rng.uniform(a, b, 26)
        for i in range(n):
            dep = i / n; x0, y0 = rng.uniform(a, b), rng.uniform(c - 240, d); l = rng.uniform(260, 620); t = np.linspace(0, 1, 10); g = lane[np.argmin(np.abs(lane - x0))]; x = x0 + (g - x0) * .45 * np.sin(np.pi * t) + 8 * waves * np.sin(y0 / 60 + t * 4 + g); x = np.clip(x, a + 3, b - 4); y = np.clip(y0 + l * t, c + 1, d - 2); y = np.maximum.accumulate(y + np.arange(10) * 1e-3); strand(x, y, np.sin(np.pi * np.clip(t, .06, .94)) * 1.9, rng.uniform(.45, 1) * (.5 + .5 * dep), rng.random(), dep)
    field(CAP, 2600, 1, .22)
    def coil(ox, oy, R, br, idn, dep, an, turns, box, w=1):               # gerollter Bogen
        t = np.linspace(0, turns, int(26 * turns / 3)); X = ox + np.cos(t + an) * R * (1 - t * .06); Y = oy + np.sin(t + an) * R * (1 - t * .06)
        for q in np.linspace(0, 1, max(2, int(R * 6.3 / len(t) / .8) + 1)): x = X[:-1] * (1 - q) + X[1:] * q; y = Y[:-1] * (1 - q) + Y[1:] * q; i, j = y.astype(int), x.astype(int); ok = (i > box[2]) & (i < box[3] - 2) & (j > box[0]) & (j < box[1] - 2); i, j = i[ok], j[ok]; v = br * (.72 + .28 * np.sin(t[:-1][ok] + an)); [(im.__setitem__((i + a, j + b), np.stack([v, np.full(len(v), idn), np.full(len(v), dep)], 1)), al.__setitem__((i + a, j + b), 1)) for a in range(w + 1) for b in range(w + 1)]
    u0, u1, v0, v1 = [int(k * S) for k in CAPC]; im[v0:v1, u0:u1] = (.16, .5, 0); al[v0:v1, u0:u1] = 1
    for i in range(3400): coil(rng.uniform(u0, u1), rng.uniform(v0, v1), rng.uniform(5, 13), rng.uniform(.4, 1) * (.45 + .55 * i / 3400), rng.random(), i / 3400, rng.uniform(0, 6.28), rng.uniform(3, 6.5), (u0, u1, v0, v1))
    for i, tile in enumerate(CURL):
        u0, u1, v0, v1 = [k * S for k in tile]; cx, cy, r, hh = (u0 + u1) / 2, (v0 + v1) / 2, (u1 - u0) / 2 * .94, (v1 - v0) / 2 * .96
        if i < 2:                                                       # Korkenzieher: Bündel, das sich um die eigene Achse dreht
            for k in range(3):
                off = (k - 1) * r * .50; ph = rng.uniform(0, 6.28); f = rng.uniform(17, 22); long_ = rng.uniform(.82, 1)
                for s in range(84): dep = s / 84; t = np.linspace(0, 1, 90) * long_ * rng.uniform(.86, 1); e = rng.uniform(-1, 1); w = np.sin(t * f + ph + e * .9); strand(cx + off * (1 - .3 * t) + r * (.34 - .10 * t) * w + e * r * .17, cy - hh + 2 * hh * t + np.arange(90) * 1e-3, 1.6 * (1 - .5 * t ** 3), rng.uniform(.5, 1) * (.5 + .5 * dep), rng.random(), dep)
        else:                                                           # krauses Haar: viele kleine Ringe, nach außen lockerer
            for s in range(1150): q = rng.uniform(0, 1) ** .62; an = rng.uniform(0, 6.28); dep = s / 1150; coil(cx + np.cos(an) * q * r * .86, cy + np.sin(an) * q * hh * .88, rng.uniform(5, 13) * (1.15 - .3 * q), rng.uniform(.45, 1) * (.5 + .5 * dep), rng.random(), dep, rng.uniform(0, 6.28), rng.uniform(3, 6), (u0, u1, v0, v1))
    u0, u1, v0, v1 = [k * S for k in BRAID]; im[int(v0):int(v1), int(u0):int(u1)] = (.10, .5, 0); al[int(v0):int(v1), int(u0):int(u1)] = 1; h2 = (v1 - v0) / 2      # Flechtmuster: zwei Glieder je Kachel, nahtlos in der Höhe
    for link in range(-1, 3):
        for sd in (0, 1):
            for s in range(96):
                e = s / 95; dep = np.sin(np.pi * e); t = np.linspace(0, 1, 16); y = v0 + (link + .5 * sd - .10 + .74 * e + .62 * t) * h2; x = u0 + (u1 - u0) * (.02 + .60 * t ** .8 + .03 * np.sin(np.pi * t)); x = x if sd == 0 else u0 + u1 - x; k = (y > v0 + 1) & (y < v1 - 2)
                if k.sum() > 1: strand(x[k], y[k], np.full(k.sum(), 2.6), (.25 + .75 * dep ** .8) * rng.uniform(.75, 1) * 1., rng.random(), dep)
    a2 = al.reshape(size, 2, size, 2).mean((1, 3)); im = (im * np.maximum(al, 1e-3)[..., None]).reshape(size, 2, size, 2, 3).mean((1, 3)); im = np.where(a2[..., None] > .01, im / np.maximum(a2, .01)[..., None], 0); al = a2; l = Image.open(H.src('eyelashes02.png')).convert('RGBA'); u0, u1, v0, v1 = [int(round(k * size)) for k in LASH]; l = np.asarray(l.resize((u1 - u0, v1 - v0), Image.LANCZOS), float)[..., 3] / 255; im[v0:v1, u0:u1] = (.10, .5, 0); al[v0:v1, u0:u1] = np.clip(l * 1.5, 0, 1)
    m = al > .02; im = np.clip(P.spread(im, m, 6), 0, 1); return np.concatenate([im, np.clip(al, 0, 1)[..., None]], -1)


def surface(B, v):
    """Geglättete Kopfoberfläche und Suche nach dem nächsten Punkt samt Normale."""
    from mathutils.bvhtree import BVHTree
    import head as Hd
    q, (sv,) = H.compact(H.QUADS[Hd.faces(B)], [v]); sv = H.smooth(sv, q, 3); q, (sv,) = H.subdivide(q, sv); sv = H.smooth(sv, q, 2); t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); n = H.normals(sv, t)
    # Glätten lässt den Schädel schrumpfen: wieder bis knapp über die echte Kopfhaut heben, sonst schaut am Wirbel Haut durch die Haare
    skin = H.QUADS[Hd.faces(B)]; hd = BVHTree.FromPolygons(v.tolist(), np.concatenate([skin[:, [0, 1, 2]], skin[:, [0, 2, 3]]]).tolist()); up = np.zeros(len(sv))
    for i in range(len(sv)):
        r = hd.ray_cast((sv[i] + n[i] * .008).tolist(), (-n[i]).tolist(), .016); up[i] = .008 - r[3] if r[0] is not None else 0
    up = np.maximum(up, 0); up = np.maximum(H.smooth(up, q, 4), up) ; up = H.smooth(up, q, 1); sv = sv + n * (up + .0004)[:, None]; n = H.normals(sv, t); tree = BVHTree.FromPolygons(sv.tolist(), t.tolist())
    def near(p): r = tree.find_nearest(p); i = r[2]; N = n[t[i]]; nb = unit(1 / (np.linalg.norm(sv[t[i]] - np.array(r[0]), axis=1) + 1e-4)); return np.array(r[0]), unit((N * nb[:, None]).sum(0))
    return q, sv, t, n, near


def tips(u, L, W):
    """Bildausschnitt für eine Strähne: Kurze Karten zeigen nur einen Teil des Haarbilds bis dorthin, wo es dünn wird. Ganz gestaucht würden aus feinen Haaren massive Klötzchen."""
    k = float(np.clip(L / W * .20, .40, 1)); end = .86 if u[0] < .1 else .74; end += (1 - end) * (k - .40) / .60; return u[0], u[1], u[2] + (u[3] - u[2]) * max(0, end - k), u[2] + (u[3] - u[2]) * end


def strip(cards, wide=1, every=1, bow=.55):
    """Karten als Netz: (Punkte, Dreiecke, uv je Ecke, Normalen, Verschattung, Deckung). bow: Die Ränder sind im Licht zur Seite geneigt, dadurch wirkt eine flache Karte wie ein runder Strang."""
    P_, T_, U_, N_, A_ = [], [], [], [], []; o = 0
    for pts, sd, nr, u, ao in cards:
        ids = sorted({*range(0, len(pts) - 1, every), len(pts) - 1}); pts, sd, nr, ao = pts[ids], sd[ids] * wide, nr[ids], ao[ids]; k = len(ids); vv = u[2] + (u[3] - u[2]) * np.linspace(0, 1, k); P_.append(np.stack([pts - sd, pts + sd], 1).reshape(-1, 3)); e = unit(sd) * bow; N_.append(np.stack([unit(nr - e), unit(nr + e)], 1).reshape(-1, 3)); A_.append(np.repeat(ao, 2)); uv = np.stack([np.stack([np.full(k, u[0]), vv], 1), np.stack([np.full(k, u[1]), vv], 1)], 1).reshape(-1, 2)
        for s in range(k - 1): a = 2 * s; tr = [[a, a + 1, a + 3], [a, a + 3, a + 2]]; T_ += [[x + o for x in y] for y in tr]; U_ += [uv[y] for y in tr]
        o += 2 * k
    return np.concatenate(P_), np.array(T_), np.array(U_), np.concatenate(N_), np.concatenate(A_), np.ones(o)


def ropes(paths, sides=5, every=1, tile=CAPC, turns=.35, rep=9.):
    """Zöpfe und Dreadlocks: Schläuche entlang von Wegen [(Punkte, Radien)]."""
    P_, T_, U_, N_, A_ = [], [], [], [], []; o = 0; fold = lambda x: np.abs((x % 2) - 1)
    for i, (pts, rad) in enumerate(paths):
        ids = sorted({*range(0, len(pts) - 1, every), len(pts) - 1}); pts, rad = pts[ids], rad[ids]; k = len(pts); tan = unit(np.gradient(pts, axis=0)); a = unit(np.cross(tan, np.array([.31, .17, .93]))); b = np.cross(tan, a); an = np.arange(sides) / sides * 2 * np.pi; ring = a[:, None] * np.cos(an)[None, :, None] + b[:, None] * np.sin(an)[None, :, None]
        P_.append((pts[:, None] + ring * rad[:, None, None]).reshape(-1, 3)); N_.append(ring.reshape(-1, 3)); l = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]); A_.append(np.repeat(np.linspace(.55, .95, k), sides))
        for s in range(k - 1):
            for j in range(sides):
                j2 = (j + 1) % sides; q = [(s, j, j), (s, j2, j + 1), (s + 1, j2, j + 1), (s + 1, j, j)]; g = [[tile[0] + (tile[1] - tile[0]) * fold(c / sides * turns * 2 + l[r] * 6 + i * .37), tile[2] + (tile[3] - tile[2]) * fold(l[r] * rep + i * .61)] for r, _, c in q]; ix = [o + r * sides + m for r, m, _ in q]
                T_ += [[ix[0], ix[1], ix[2]], [ix[0], ix[2], ix[3]]]; U_ += [[g[0], g[1], g[2]], [g[0], g[2], g[3]]]
        o += k * sides
    return np.concatenate(P_), np.array(T_), np.array(U_), np.concatenate(N_), np.concatenate(A_), np.ones(o)


def outward(g):
    """Dreiecke so drehen, dass ihre Vorderseite zur Normalen zeigt."""
    p, t, u, n, *r = g; f = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); k = (f * n[t].mean(1)).sum(1) < 0; t, u = t.copy(), u.copy(); t[k] = t[k][:, ::-1]; u[k] = u[k][:, ::-1]; return (p, t, u, n, *r)


def plaits(paths, sides=6, every=1, link=.0125):
    """Flechtzöpfe: Jeder Abschnitt zeigt genau eine Kachel mit zwei Gliedern, dadurch läuft das Muster ohne Bruch durch."""
    P_, T_, U_, N_, A_ = [], [], [], [], []; o = 0
    for pts, rad in paths:
        l = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]); k = max(2, int(round(l[-1] / (link * every))) + 1); at = np.linspace(0, l[-1], k); pts = np.stack([np.interp(at, l, pts[:, i]) for i in range(3)], 1); rad = np.interp(at, l, rad); tan = unit(np.gradient(pts, axis=0)); up = unit(pts - [0, pts[0][1] - .06, pts[len(pts) // 2][2]]); a = unit(np.cross(tan, up)); b = np.cross(a, tan); an = np.arange(sides + 1) / sides * 2 * np.pi - np.pi / 2; ring = a[:, None] * np.cos(an)[None, :, None] + b[:, None] * np.sin(an)[None, :, None]
        P_.append((pts[:, None] + ring * rad[:, None, None]).reshape(-1, 3)); N_.append(ring.reshape(-1, 3)); A_.append(np.repeat(np.full(k, .8), sides + 1) * np.tile(.55 + .45 * (np.sin(an) * .5 + .5), k)); u = BRAID[0] + (BRAID[1] - BRAID[0]) * (.5 - .5 * np.cos(an))
        for s in range(k - 1):
            for j in range(sides):
                c = [(s, j, 0), (s, j + 1, 0), (s + 1, j + 1, 1), (s + 1, j, 1)]; ix = [o + r * (sides + 1) + m for r, m, _ in c]; g = [[u[m], BRAID[2] + (BRAID[3] - BRAID[2]) * v] for _, m, v in c]; T_ += [[ix[0], ix[1], ix[2]], [ix[0], ix[2], ix[3]]]; U_ += [[g[0], g[1], g[2]], [g[0], g[2], g[3]]]
        o += k * (sides + 1)
    return outward((np.concatenate(P_), np.array(T_), np.array(U_), np.concatenate(N_), np.concatenate(A_), np.ones(o)))


def lashes(v):
    lp, lvt, lf = H.fit('eyelashes02', v); lt = np.array(H.fan([[c[0] for c in x] for x in lf])); lu = np.array(H.fan([[c[1] for c in x] for x in lf])); lvt = lvt * [1, -1] + [0, 1]; luv = np.stack([LASH[0] + lvt[:, 0] * (LASH[1] - LASH[0]), LASH[2] + lvt[:, 1] * (LASH[3] - LASH[2])], 1)[lu]; return lp, lt, luv, np.tile(unit(np.array([0, .3, 1.])), (len(lp), 1)), np.full(len(lp), .8), np.ones(len(lp))


def whiskers(B, v, length, n=1350, seed=7):
    """Vollbart aus kurzen Karten auf Kinn, Wangen und Oberlippe eines Gesichts."""
    import head as Hd
    rng = np.random.default_rng(seed); q, sv, t, nn, near = surface(B, v); M = Hd.marks(v); my = M['eye'][1] - .0655; m = Hd.beard(*sv.T, M); w = np.linalg.norm(np.cross(sv[t[:, 1]] - sv[t[:, 0]], sv[t[:, 2]] - sv[t[:, 0]]), axis=1) * step(m[t].mean(1), .45, .9); pick = rng.choice(len(t), n, p=w / w.sum()); r = rng.dirichlet([1, 1, 1], n); root = (sv[t[pick]] * r[..., None]).sum(1); cards = []
    for c, p in enumerate(root):
        p, N = near(p); chin = float(step(p[1], my - .008, my - .040) * step(abs(p[0]), .05, .02)); L = length * (.55 + .75 * chin) * rng.uniform(.8, 1.25); d = unit(np.array([p[0] * 5, -1.0, .15 + .35 * chin]) + rng.normal(size=3) * .16); d = d - N * (d @ N); d = unit(d + N * (.38 + .25 * chin)); T = np.linspace(0, 1, 3)[:, None]; pts = p + N * .0004 + d * L * T + np.array([0, -1, 0]) * .25 * L * T ** 2; tan = unit(np.gradient(pts, axis=0)); nr = np.tile(N, (3, 1)); sd = unit(np.cross(tan, nr)); cards.append((pts, sd * (.0031 * rng.uniform(.8, 1.3) * np.array([1, .9, .55]))[:, None], unit(nr + .3 * d), tips(CARD[(0, 1, 3)[c % 3]], L, .0062), np.linspace(.5, 1, 3)))
    return cards


def tangential(d, n): return unit(d - n * (d @ n))


def groom(B, name, log=print, seed=3):
    """Frisur auf dem gemeinsamen Schädeldach. Rückgabe je Detailstufe eine Liste von Netzen (Punkte, Dreiecke, uv je Ecke, Normalen, Verschattung, Deckung)."""
    import head as Hd
    st = ALL[name]; rng = np.random.default_rng(seed); v = B.v; q, sv, t, n, near = surface(B, v); M = Hd.marks(v); ey, ez = M['eye'][1], M['eye'][2]; cen = np.array([0, ey + .035, ez - .085]); down = np.array([0, -1., 0]); curl, kind = st.get('curl'), st.get('flow')
    if st.get('bald'): return None
    mask = lambda p: Hd.hairline(p[:, 0], p[:, 1], p[:, 2], M, st)
    def topness(p):                                                     # 1 = Deckhaar, 0 = kurze Seiten
        back = step(p[..., 2], ez - .10, ez - .16); k = step(p[..., 1], ey + .034 + .012 * back, ey + .074 + .012 * back)
        if 'mid' in st: k = np.maximum(k, step(p[..., 2], ez - .10, ez - .125) * step(p[..., 1], ey - .055, ey - .025)) * step(np.abs(p[..., 0]), st['mid'] * 1.25, st['mid'] * .8)      # läuft bis in den Nacken
        return k
    knot = None
    if st.get('bun'): a, b = near([0, ey + .078, ez - .20]); knot = a + b * .024
    whorl, _ = near([-.012, ey + .100, ez - .165])                      # Haarwirbel am Hinterkopf: von hier aus fällt kurzes Haar in alle Richtungen
    front = lambda p: float(step(p[2], ez - .085, ez - .015))
    def natural(p, nn): d = tangential(p - whorl, nn); lo = float(step(p[1], ey + .06, ey + .01)); return unit(d * (1 - .75 * lo) + tangential(np.array([0, -1., -.30]), nn) * 1.0 * lo)
    def flow(p, nn, seedling=0):
        """Kämmrichtung auf der Kopfhaut."""
        x, y, z = p; k = float(topness(p)); base = natural(p, nn)
        if kind == 'knot': return tangential(knot - p, nn)
        if kind == 'hawk': return unit(np.array([-x * 7, .10, .55 if z > ez - .15 else -.9]))
        if kind == 'back':
            f = front(p); d = np.array([x * 4 + st['wave'] * np.sin(z * 62 + y * 34 + x * 16), .10, -1.]); s = np.array([0, -.55, -.85]); return tangential(d * k + s * (1 - k), nn)
        if kind == 'part':
            s = -1. if x < st['part'] else 1.; f = front(p); d = np.array([-1., .12, -.35 - .30 * f]) if s < 0 else np.array([.55, -.8, -.30]); back = float(step(z, ez - .115, ez - .160)); d = d * (1 - back) + base * back; return tangential(d * k + base * (1 - k), nn)
        if st.get('fringe') and k > .3: return tangential(base + np.array([.25 * np.sin(z * 50), 0, .25]) * (z > ez - .13), nn)
        return base
    lump = lambda p: .86 + .28 * P.noise3(p, 38., 3) if st.get('high') else 1
    def vol(p):
        k = topness(p); e = mask(p); v0 = (st['vol'] * k + st.get('sides', .0022) * (1 - k)) * lump(p); f = step(p[:, 2], ez - .090, ez - .022)
        if 'part' in st: v0 = v0 * (.30 + .70 * step(np.abs(p[:, 0] - st['part']), .0005, .012))
        v0 = v0 + st.get('quiff', 0) * k * f * (1 if 'part' not in st else step(p[:, 0], st['part'] + .004, st['part'] - .022)); return v0 * step(e, .30, 1.) ** (.6 if st.get('high') else 1)
    # ---- Kappe: gibt Volumen und deckt die Kopfhaut ----
    m = mask(sv); keep = (m[q] > .3).all(1); cq = q[keep]; cq, (cp, cn, cm) = H.compact(cq, [sv, n, m]); h = vol(cp); h = H.smooth(h, cq, 5 if st.get('high') else 3); cp2 = cp + cn * (h * (.94 if st.get('high') else .70) + .0008)[:, None]      # die Strähnen liegen über der Kappe
    if st.get('high'): cp2 = H.smooth(cp2, cq, 2)
    e = np.sort(np.concatenate([cq[:, [i, (i + 1) % 4]] for i in range(4)]), 1); e, k = np.unique(e, axis=0, return_counts=True); rim = np.unique(e[k == 1]); cp2[rim] = cp[rim] + cn[rim] * .0006; h[rim] = 0      # der Rand liegt an der Haut an, sonst sieht man unter die Kappe
    if knot is not None: d = cp - knot; ax = unit(knot - near(knot)[0]); e1 = np.array([1., 0, 0]); e2 = unit(np.cross(ax, e1)); cu = np.arctan2(d @ e1, d @ e2) * 1.9; cvv = np.linalg.norm(d, axis=1) * 6      # Strähnen laufen im Kreis auf den Knoten zu
    elif kind in ('back', 'hawk'): cu = cp[:, 0] * 14; cvv = -cp[:, 2] * 7 + cp[:, 1] * 4
    else: d = cp - whorl; cu = np.arctan2(d[:, 0], d[:, 2] + .015) * 1.6 + .10 * P.noise3(cp, 30., 2); cvv = np.linalg.norm(d, axis=1) * 7.5 + .30 * P.noise3(cp, 26., 4)
    fold = lambda x: np.abs((x % 2) - 1); ct = np.concatenate([cq[:, [0, 1, 2]], cq[:, [0, 2, 3]]]); C = CAPC if curl or st.get('ropes') else CAP; cu = cu * 2; cuv = np.stack([C[0] + fold(cu * (2.2 if C is CAPC else 1)) * (C[1] - C[0]), C[2] + fold(cvv * (3.2 if C is CAPC else 1)) * (C[3] - C[2])], 1)[ct]; cao = .40 + .28 * step(h, 0, st['vol']) + (.12 if st.get('high') else 0); sn = H.normals(cp2, ct) if st.get('high') or st.get('quiff') else cn
    cap = (cp2, ct, cuv, unit(sn * .8 + unit(cp2 - cen) * .3), cao, (step(cm, .2, .3) if st.get('high') else step(cm, .3, .97)) * (step(h, .0025, .0075) if 'mid' in st else np.maximum(step(h, .0025, .0075), step(topness(cp), .12, .28)) if name == 'hochfade' else 1)); shell = (cp + cn * (h + .004)[:, None], *cap[1:]); full, mid, low = [], [], []
    if not st.get('nocap'): full.append(cap); mid.append(cap)
    low.append(shell)
    # ---- Strähnen ----
    if st['n']:
        area = np.linalg.norm(np.cross(sv[t[:, 1]] - sv[t[:, 0]], sv[t[:, 2]] - sv[t[:, 0]]), axis=1); mt, kt = m[t].mean(1), topness(sv)[t].mean(1); bare = 'mid' in st or name == 'hochfade'; dens = area * np.clip(mt - .35, 0, 1) * ((0 if bare else 1.05) + (kt ** 3 if bare else kt) * (1.0 if not st.get('high') or bare else .1))
        def roots(count, w, gap):
            pick = rng.choice(len(t), count * 5, p=w / w.sum()); r = rng.dirichlet([1, 1, 1], len(pick)); root = (sv[t[pick]] * r[..., None]).sum(1); out = []
            for x in root:                                              # gleichmäßig verteilen
                if len(out) >= count: break
                if not out or np.linalg.norm(np.array(out) - x, axis=1).min() > gap: out.append(x)
            return out
        def trace(p, layer):
            """Weg einer Strähne: folgt der Kopfform in Kämmrichtung und hebt sich dabei ab."""
            p, nn = near(p); k = float(topness(p)); mixv = lambda i: st['top'][i] * k + st['side'][i] * (1 - k); seg = 2 if curl == 'kraus' else 4 if curl else 10 if st.get('long') else 6; L = (mixv(0) + (mixv(1) - mixv(0)) * rng.random()) * rng.uniform(.92, 1.08); up = mixv(2) * (.45 if layer == 0 else rng.uniform(.75, 1.15)); W = mixv(3) * rng.uniform(.85, 1.15) * (1.15 if layer == 0 else .85); base0 = float(vol(p[None])[0]); start = (base0 + .0010) * (.62 if layer == 0 else .95); f = front(p) * k; up += st.get('quiff', 0) * f * .55; jitter = rng.normal(size=3) * (.13 if layer == 0 else .22) * st.get('mess', 1); stand = st.get('stand', 0) * k; tail = 'nape' in st and p[2] < ez - .118 and p[1] < ey + .052
            if tail: far = float(step(p[1], ey + .052, ey + .005)); L = L * (1 - far) + rng.uniform(*st['nape']) * (.55 + .45 * far) * far; seg, stand, W = 9, 0, W * 1.35      # hinten lang
            if p[1] < ey + .012 and p[2] > ez - .092: L, W = L * .62, W * .55      # Koteletten: kurz und fein
            pts, nrm = [], []
            if curl:                                                    # Locken wachsen aus der Kappe heraus und kippen in Kämmrichtung
                free = unit(rng.normal(size=3)) * (.95 if curl == 'kraus' else .55); d = unit(nn * (1.0 if curl == 'kraus' else .55 * k + .25) + tangential(flow(p, nn), nn) * (.15 if curl == 'kraus' else .75) + free); b0 = p + nn * base0 * (.92 if st.get('high') else .55); g = b0
                for s in range(seg + 1):
                    T = s / seg; g = b0 + d * L * T + down * .22 * L * T * T; a, b = near(g); e = (g - a) @ b; g = g + b * max(0, .0015 + base0 * .8 - e); pts.append(g); nrm.append(unit(nn + .35 * d))
                return np.array(pts), np.array(nrm), W, k
            cur, fall, prev = p.copy(), 0, None; end = rng.uniform(1.535, 1.565); ph = rng.uniform(0, 6.28)
            for s in range(seg + 1):
                T = s / seg
                if knot is not None and np.linalg.norm(cur - knot) < .026: pts.append(pts[-1] + unit(knot - pts[-1]) * .002 if pts else p); nrm.append(nn); continue
                if (st.get('long') and s and (cur[2] < ez - .150 or cur[1] < ey - .02)) or (tail and s and cur[1] < ey - .015): fall = 1
                if fall:                                                # hängt frei, bleibt aber außerhalb von Kopf und Hals
                    prev = unit(unit(prev) * .55 + down * .9 + np.array([.09 * np.sin(cur[1] * 70 + ph * .3), 0, .05 * np.sin(cur[1] * 55 + ph * .3)])); g = pts[-1] + prev * L / seg; g[1] = max(g[1], end - .002 * s); a, b = near(g); e = (g - a) @ b; g = g + b * max(0, .008 + base0 * (.6 + .5 * layer) - e); pts.append(g); nrm.append(unit(b + .2 * unit(g - cen))); cur = g; continue
                g, gn = near(cur); here = float(vol(g[None])[0]) if T else base0; rise = np.sin(min(1, T * 1.15) * np.pi / 2); hh = start * (1 - T) + (here + .0010) * T + up * rise * (1 if st.get('long') else 1 - .50 * max(0, T - .55) / .45 * (1 - stand)); hh = max(hh, .0004); d = unit(tangential(flow(g, gn), gn) + jitter - gn * (jitter @ gn)); lean = unit(d * (1 - stand * .72) + gn * stand); pts.append(g + gn * hh + gn * stand * L * T * .55); nrm.append(unit(gn + d * stand * .5)); prev = d; cur = g + d * (L / seg) * (1 - stand * .45)
            return np.array(pts), np.array(nrm), W, k
        layers = []
        for layer, count in enumerate(st['n']): layers.append([trace(p, layer) for p in roots(count, dens * (1 + .7 * (mt < .9) * (layer == 0) * (not bare)), .0050 if layer == 0 else .0042)])
        guides = layers[1][::5]; gr = np.array([g[0][0] for g in guides]); cards = []
        for layer, group in enumerate(layers):
            for c, (pts, nrm, W, k) in enumerate(group):
                seg = len(pts) - 1; T = np.linspace(0, 1, seg + 1)
                if st['clump'] and layer:                               # benachbarte Strähnen laufen zur Spitze hin zusammen
                    j = int(np.argmin(np.linalg.norm(gr - pts[0], axis=1))); g = guides[j][0]
                    if 1e-6 < np.linalg.norm(gr[j] - pts[0]) < .020 and len(g) == len(pts): pts = pts + (g - pts) * (st['clump'] * .62 * T ** 1.4)[:, None]
                tan = unit(np.gradient(pts, axis=0) + 1e-9); sd = unit(np.cross(tan, nrm)); taper = np.ones(seg + 1) if curl else np.interp(T, [0, .35, 1], [.80, 1, .70]); roll = rng.normal() * (.12 if layer == 0 else .24) + (rng.uniform(0, 3.1) if curl == 'kraus' else 0); nr = unit(np.cross(sd, tan)); sd = unit(sd * np.cos(roll) + nr * np.sin(roll))
                u = CURL[c % 2] if curl == 'lock' else CURL[2 + c % 2] if curl else CARD[0 if layer == 0 and c % 3 else 1 if layer == 0 else (3, 1, 2)[c % 3]]
                if not curl: u = tips(u, np.linalg.norm(np.diff(pts, axis=0), axis=1).sum(), W)
                if rng.random() < .5: u = (u[1], u[0], u[2], u[3])
                ao = (np.linspace(.42, .80, seg + 1) if layer == 0 else np.linspace(.50, 1, seg + 1) ** .8) * rng.uniform(.88, 1); cards.append((pts, sd * (W * taper / 2)[:, None], unit(nrm * .75 + unit(pts - cen) * .5), u, ao))
        # ---- feine Haare am Ansatz: die Frisur beginnt nicht mit einer Kante ----
        if not curl == 'kraus':
            w = area * ((mt > .25) & (mt < .92)) * (kt > .6 if bare else 1); hairs = []
            if w.sum() > 0:
                for c, p in enumerate(roots(190, w, .0026)):
                    p, nn = near(p); d = tangential(flow(p, nn) + rng.normal(size=3) * .22, nn); L = rng.uniform(.008, .015); T = np.linspace(0, 1, 3)[:, None]; pts = p + nn * (.0003 + .0040 * T * float(topness(p)) + .0012 * T) + d * L * T; tan = unit(np.gradient(pts, axis=0)); sd = unit(np.cross(tan, np.tile(nn, (3, 1)))); hairs.append((pts, sd * .0024 * np.array([1, .9, .6])[:, None], np.tile(unit(nn * .8 + unit(p - cen) * .4), (3, 1)), tips(CARD[2 + c % 2], L, .0048), np.linspace(.75, .95, 3)))
        else: hairs = []
        full.append(strip(cards + hairs)); mid.append(strip(cards[::3], 1.75, 3 if st.get('long') else 2)); log(name, len(cards), 'Karten,', len(hairs), 'am Ansatz')
        if st.get('long'): low.append(strip(cards[::7], 2.6, 3))
    if knot is not None:                                                # Haarknoten mit Band
        la, lo_ = np.meshgrid(np.linspace(-1.5, 1.5, 11), np.linspace(0, 2 * np.pi, 17), indexing='ij'); d = np.stack([np.cos(la) * np.cos(lo_), np.cos(la) * np.sin(lo_), -np.sin(la)], -1).reshape(-1, 3); rr = .030 * (1 + .10 * np.sin(d[:, 0] * 5 + d[:, 1] * 9 + 1) + .07 * np.sin(d[:, 2] * 13)); ax = unit(knot - near(knot)[0]); R = H.rot_between(np.array([0, 0, -1.]), ax); bp = knot + (d * rr[:, None] * [1, 1, .85]) @ R.T; tr, uv = [], []; f2 = lambda i, j: [CAP[0] + (CAP[1] - CAP[0]) * fold(i / 10 * 3 + j / 16 * .7), CAP[2] + (CAP[3] - CAP[2]) * fold(j / 16 * 2)]      # Strähnen wickeln sich um den Knoten
        for i in range(10):
            for j in range(16): a, b, c_, e = i * 17 + j, i * 17 + j + 1, (i + 1) * 17 + j + 1, (i + 1) * 17 + j; g = [f2(i, j), f2(i, j + 1), f2(i + 1, j + 1), f2(i + 1, j)]; tr += [[a, b, c_], [a, c_, e]]; uv += [[g[0], g[1], g[2]], [g[0], g[2], g[3]]]
        ball = outward((bp, np.array(tr), np.array(uv), unit(bp - knot), .55 + .4 * step(((bp - knot) @ ax), -.02, .02), np.ones(len(bp)))); full.append(ball); mid.append(ball); low.append(ball)
    paths = []
    if st.get('ropes'):                                                 # Dreadlocks: am Kopf entlang nach hinten und seitlich, dann frei
        w = np.linalg.norm(np.cross(sv[t[:, 1]] - sv[t[:, 0]], sv[t[:, 2]] - sv[t[:, 0]]), axis=1) * (m[t].mean(1) > .7); pick = rng.choice(len(t), 2500, p=w / w.sum()); root = sv[t[pick]].mean(1); taken = []
        for i in root:
            if len(taken) < st['ropes'] and all(np.linalg.norm(i - j) > .0155 for j in taken): taken.append(i)
        for c, p in enumerate(taken):
            r = rng.uniform(.0052, .0072); h0 = rng.uniform(.004, .013); cur, pts = p.copy(), [p.copy()]; end = rng.uniform(1.545, 1.60); d = np.array([0, 0, -1.]); ds = .0135
            for s in range(26):
                a, b = near(cur); front = float(step(p[2], ez - .075, ez - .03)); out = np.sign(p[0] or 1)
                if cur[1] > ey - .012 and cur[2] > ez - .165: f = np.array([out * (.30 + 2 * abs(p[0])), -.25, -1.]) * front + (1 - front) * np.array([(cur[0]) * 9, -.9, (cur[2] - cen[2]) * 7 - .5]); f = f - b * (f @ b); d = unit(d * .55 + unit(f) * .6)
                else: d = unit(d * .5 + down)
                cur = cur + d * ds; a, b = near(cur); e = (cur - a) @ b; cur = cur + b * max(0, r + h0 * min(1, s / 3) - e); pts.append(cur.copy())
                if cur[1] < end: break
            pts = np.array(pts); paths.append((pts, r * np.interp(np.linspace(0, 1, len(pts)), [0, .12, .9, 1], [.75, 1, .85, .35])))
        full.append(ropes(paths, 6, 2)); mid.append(ropes(paths, 3, 4)); low.append(ropes(paths[::2], 3, 7)); log(name, len(paths), 'Stränge')
    if st.get('rows'):                                                  # Zöpfe eng am Kopf, von der Stirn zum Nacken
        for i in range(-(st['rows'] // 2), st['rows'] // 2 + 1):
            x = .078 * np.sin(i / st['rows'] * np.pi); pts = []
            for an in np.linspace(.35, 3.75, 46):
                g = cen + np.array([0, np.sin(an), np.cos(an)]) * .10; g[0] = x
                for _ in range(4): a, b = near(g); g = a.copy(); g[0] = x
                if mask(a[None])[0] > .55: pts.append(a + b * .0024)
            if len(pts) < 8: continue
            d = unit(pts[-1] - pts[-2]); r = [.0066] * len(pts)
            for s in range(5 if abs(i) < 5 else 2): d = unit(d * .6 + down * .8 + np.array([0, 0, -.12])); pts.append(pts[-1] + d * .010); r.append(.0060 - .0006 * s)
            paths.append((np.array(pts), np.array(r) * np.interp(np.arange(len(r)), [0, 3], [.45, 1])))
        full.append(plaits(paths)); mid.append(plaits(paths, 4, 2)); low.append(ropes(paths[::2], 3, 12)); log(name, len(paths), 'Zöpfe')
    return [full, mid, low]
