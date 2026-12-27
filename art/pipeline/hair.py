"""Frisuren aus einzelnen Strähnenkarten auf einer Haarkappe. Jede Frisur ist nur ein Eintrag in STYLES.

Gemeinsames Haarbild (gray, alpha): links vier Strähnenbündel, rechts oben dichtes Haar für die Kappe, darunter Locken, unten Wimpern.
"""
import numpy as np
from PIL import Image
import human as H, paint as P
from human import step, unit

CARD = [(i / 8 + .004, (i + 1) / 8 - .004, .004, .996) for i in range(4)]      # u links, rechts, v Wurzel, Spitze
CAP = (.508, .744, .008, .492); CAPC = (.756, .992, .008, .492); CURL = [(.504, .624, .504, .745), (.628, .748, .504, .745), (.752, .872, .504, .745), (.876, .996, .504, .745)]; LASH = (.504, .996, .755, .996)

# Reihenfolge = Nummer im Spiel (shared/roster.js), Neues hinten anhängen. vol, sides: Dicke der Kappe oben und an den Seiten (m) · n: Karten
# len, wide, lift: Länge, Breite, Abstand am Ende · side: Länge und Abstand an den Seiten · mid: nur ein Streifen dieser Breite trägt Deckhaar
# fade, from, to, dark: Kopfhaut: Rest an den Seiten, Höhe des Übergangs über dem Auge, Deckung
STYLES = {
    'scheitel': dict(vol=.011, n=520, len=(.046, .068), wide=.015, lift=.0095, side=(.013, .0035), part=.034),
    'locken': dict(vol=.012, n=520, len=(.016, .026), wide=.017, lift=.016, side=(.010, .006), curl=1),
    'fransen': dict(vol=.013, n=520, len=(.046, .070), wide=.016, lift=.009, side=(.034, .008), fringe=1),
    'kurz': dict(vol=.007, n=520, len=(.016, .025), wide=.013, lift=.016, side=(.010, .004), spike=1),
    'glatze': dict(bald=1, dark=.14),
    'rasur': dict(bald=1, dark=.92),
    'wellen': dict(vol=.016, n=560, len=(.060, .092), wide=.019, lift=.024, side=(.026, .007), back=1, wave=.55),
    'iro': dict(vol=.016, sides=.0006, n=520, len=(.034, .052), wide=.015, lift=.02, side=(.004, .001), spike=1, mid=.034, fade=.35, to=.07, dark=.85),
    'hochfade': dict(vol=.034, sides=.0010, n=520, len=(.014, .024), wide=.017, lift=.012, side=(.004, .001), curl=1, fade=.22, **{'from': .012}, to=.066, dark=.9, high=1, line=-.007),
    'afro': dict(vol=.050, sides=.036, n=620, len=(.018, .030), wide=.022, lift=.012, side=(.020, .012), curl=1, high=1, line=-.009),
    'dreads': dict(vol=.007, sides=.004, n=0, ropes=74, hang=1),
    'zoepfe': dict(vol=.0008, sides=.0006, n=0, rows=11, dark=.85, nocap=1),
    'dutt': dict(vol=.0060, sides=.0042, n=460, len=(.055, .080), wide=.015, lift=.0045, side=(.050, .004), bun=1),
    'lang': dict(vol=.012, sides=.007, n=500, len=(.19, .25), wide=.019, lift=.016, side=(.17, .012), back=1, long=1, wave=.35, hang=1),
}


def atlas(size=1024):
    S = size * 2; im = np.zeros((S, S)); al = np.zeros((S, S)); rng = np.random.default_rng(5)
    def strand(x, y, w, b):                                            # Stützpunkte in Bildpunkten, Breite je Punkt, Helligkeit
        ys = np.arange(int(np.ceil(y.min())), int(np.floor(y.max())) + 1); xs = np.interp(ys, y, x); ws = np.interp(ys, y, w); bs = b * (.82 + .3 * np.interp(ys, y, np.linspace(0, 1, len(y))))
        for k in range(-4, 5):
            c = np.round(xs).astype(int) + k; ok = (c >= 0) & (c < S); d = np.abs(c - xs); a = np.clip((ws - d) + .5, 0, 1) * ok; c = np.clip(c, 0, S - 1); o = a > al[ys, c] * .4; r, q = ys[o], c[o]; sh = bs[o] * (1 - .35 * (d[o] / np.maximum(ws[o], .5)) ** 2); im[r, q] = im[r, q] * (1 - a[o]) + sh * a[o]; al[r, q] = np.maximum(al[r, q], a[o])
    for i, (u0, u1, v0, v1) in enumerate(CARD):
        cx, hw = (u0 + u1) / 2 * S, (u1 - u0) / 2 * S * .93; clump = rng.uniform(-.7, .7, 4 + i % 2)
        for _ in range(105):
            o = rng.uniform(-1, 1); c = clump[np.argmin(np.abs(clump - o))]; t = np.linspace(0, 1, 14); end = rng.uniform(.62, 1) * (1 - .22 * abs(o)); x = o * (1 - .55 * t ** 1.6) + c * .55 * t ** 1.6 + .05 * np.sin(t * rng.uniform(2, 6) + rng.uniform(0, 6)) * t; strand(cx + x * hw, (v0 + (v1 - v0) * t * end) * S, (2.3 - 1.7 * t ** 2) * rng.uniform(.8, 1.35), rng.uniform(.42, 1))
    u0, u1, v0, v1 = CAP; a, b, c, d = int(u0 * S), int(u1 * S), int(v0 * S), int(v1 * S); im[c:d, a:b] = .33; al[c:d, a:b] = 1
    for _ in range(1500):
        x0, y0 = rng.uniform(a, b), rng.uniform(c - 200, d); l = rng.uniform(220, 560); t = np.linspace(0, 1, 8); x = np.clip(x0 + 9 * np.sin(t * 4 + x0) + rng.uniform(-16, 16) * t, a + 3, b - 4); y = np.clip(y0 + l * t, c + 1, d - 2); y = np.maximum.accumulate(y + np.arange(8) * 1e-3); strand(x, y, np.sin(np.pi * np.clip(t, .05, .95)) * 2.4, rng.uniform(.30, 1) * (1 if rng.random() > .25 else .55))
    u0, u1, v0, v1 = CAPC; im[int(v0 * S):int(v1 * S), int(u0 * S):int(u1 * S)] = .22; al[int(v0 * S):int(v1 * S), int(u0 * S):int(u1 * S)] = 1
    for (u0, u1, v0, v1) in CURL + [CAPC]:                             # kleine Locken: gerollte Bögen
        cx, cy, r = (u0 + u1) / 2 * S, (v0 + v1) / 2 * S, (u1 - u0) / 2 * S * .95; hh = (v1 - v0) / 2 * S * .95
        cap = u0 == CAPC[0]
        for _ in range(1500 if cap else 170):
            q = rng.uniform(0, 1) ** .5; an = rng.uniform(0, 6.28); ox, oy = (rng.uniform(u0 + .012, u1 - .012) * S, rng.uniform(v0 + .012, v1 - .012) * S) if cap else (cx + np.cos(an) * q * r * .74, cy + np.sin(an) * q * hh * .76); R = rng.uniform(.10, .24) * r * (.32 if cap else 1); t = np.linspace(0, rng.uniform(4, 7.5), 60); X = ox + np.cos(t + an) * R * (1 - t * .07); Y = oy + np.sin(t + an) * R * (1 - t * .07) * 1.1; br = rng.uniform(.4, 1)
            for k in range(59):
                for s in np.linspace(0, 1, 6):
                    x, y = X[k] * (1 - s) + X[k + 1] * s, Y[k] * (1 - s) + Y[k + 1] * s; i, j = int(y), int(x)
                    if 2 < i < S - 3 and 2 < j < S - 3: im[i - 1:i + 2, j - 1:j + 2] = br * (.75 + .25 * np.sin(t[k])); al[i - 1:i + 2, j - 1:j + 2] = 1
    im, al = [x.reshape(size, 2, size, 2).mean((1, 3)) for x in (im * np.maximum(al, 1e-3), al)]; im = np.where(al > .01, im / np.maximum(al, .01), 0); l = Image.open(H.src('eyelashes02.png')).convert('RGBA'); u0, u1, v0, v1 = [int(round(k * size)) for k in LASH]; l = np.asarray(l.resize((u1 - u0, v1 - v0), Image.LANCZOS), float)[..., 3] / 255; im[v0:v1, u0:u1] = .10; al[v0:v1, u0:u1] = np.clip(l * 1.5, 0, 1)
    m = al > .02; im = np.clip(P.spread(im, m, 6), 0, 1); return np.stack([im, im, im, np.clip(al, 0, 1)], -1)


def surface(B, v):
    """Geglättete Kopfoberfläche und Suche nach dem nächsten Punkt samt Normale."""
    from mathutils.bvhtree import BVHTree
    import head as Hd
    q, (sv,) = H.compact(H.QUADS[Hd.faces(B)], [v]); sv = H.smooth(sv, q, 3); q, (sv,) = H.subdivide(q, sv); sv = H.smooth(sv, q, 2); t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); n = H.normals(sv, t); tree = BVHTree.FromPolygons(sv.tolist(), t.tolist())
    def near(p): r = tree.find_nearest(p); i = r[2]; N = n[t[i]]; nb = unit(1 / (np.linalg.norm(sv[t[i]] - np.array(r[0]), axis=1) + 1e-4)); return np.array(r[0]), unit((N * nb[:, None]).sum(0))
    return q, sv, t, n, near


def strip(cards, wide=1, every=1):
    """Karten als Netz: (Punkte, Dreiecke, uv je Ecke, Normalen, Verschattung, Deckung)."""
    P_, T_, U_, N_, A_ = [], [], [], [], []; o = 0
    for pts, sd, nr, u, ao in cards:
        ids = sorted({*range(0, len(pts) - 1, every), len(pts) - 1}); pts, sd, nr, ao = pts[ids], sd[ids] * wide, nr[ids], ao[ids]; k = len(ids); vv = u[2] + (u[3] - u[2]) * np.linspace(0, 1, k); P_.append(np.stack([pts - sd, pts + sd], 1).reshape(-1, 3)); N_.append(np.repeat(nr, 2, 0)); A_.append(np.repeat(ao, 2)); uv = np.stack([np.stack([np.full(k, u[0]), vv], 1), np.stack([np.full(k, u[1]), vv], 1)], 1).reshape(-1, 2)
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


def lashes(v):
    lp, lvt, lf = H.fit('eyelashes02', v); lt = np.array(H.fan([[c[0] for c in x] for x in lf])); lu = np.array(H.fan([[c[1] for c in x] for x in lf])); lvt = lvt * [1, -1] + [0, 1]; luv = np.stack([LASH[0] + lvt[:, 0] * (LASH[1] - LASH[0]), LASH[2] + lvt[:, 1] * (LASH[3] - LASH[2])], 1)[lu]; return lp, lt, luv, np.tile(unit(np.array([0, .3, 1.])), (len(lp), 1)), np.full(len(lp), .8), np.ones(len(lp))


def whiskers(B, v, length, n=900, seed=7):
    """Vollbart aus kurzen Karten auf Kinn, Wangen und Oberlippe eines Gesichts."""
    import head as Hd
    rng = np.random.default_rng(seed); q, sv, t, nn, near = surface(B, v); M = Hd.marks(v); my = M['eye'][1] - .0655; m = Hd.beard(*sv.T, M); w = np.linalg.norm(np.cross(sv[t[:, 1]] - sv[t[:, 0]], sv[t[:, 2]] - sv[t[:, 0]]), axis=1) * step(m[t].mean(1), .45, .9); pick = rng.choice(len(t), n, p=w / w.sum()); r = rng.dirichlet([1, 1, 1], n); root = (sv[t[pick]] * r[..., None]).sum(1); cards = []
    for c, p in enumerate(root):
        p, N = near(p); chin = float(step(p[1], my - .008, my - .040) * step(abs(p[0]), .05, .02)); L = length * (.55 + .75 * chin) * rng.uniform(.8, 1.25); d = unit(np.array([p[0] * 5, -1.0, .15 + .35 * chin]) + rng.normal(size=3) * .16); d = d - N * (d @ N); d = unit(d + N * (.38 + .25 * chin)); T = np.linspace(0, 1, 4)[:, None]; pts = p + N * .0004 + d * L * T + np.array([0, -1, 0]) * .25 * L * T ** 2; tan = unit(np.gradient(pts, axis=0)); nr = np.tile(N, (4, 1)); sd = unit(np.cross(tan, nr)); cards.append((pts, sd * (.0050 * rng.uniform(.8, 1.3) * np.linspace(1, .7, 4))[:, None], unit(nr + .3 * d), CARD[c % 4], np.linspace(.5, 1, 4)))
    return cards


def groom(B, name, log=print, seed=3):
    """Frisur auf dem gemeinsamen Schädeldach. Rückgabe je Detailstufe eine Liste von Netzen (Punkte, Dreiecke, uv je Ecke, Normalen, Verschattung, Deckung)."""
    import head as Hd
    st = STYLES[name]; rng = np.random.default_rng(seed); v = B.v; q, sv, t, n, near = surface(B, v); M = Hd.marks(v); ey, ez = M['eye'][1], M['eye'][2]; cen = np.array([0, ey + .035, ez - .085]); down = np.array([0, -1., 0])
    if st.get('bald'): return None
    mask = lambda p: Hd.hairline(p[:, 0], p[:, 1], p[:, 2], M, st)
    def topness(p):                                                     # 1 = Deckhaar, 0 = kurze Seiten
        k = step(p[..., 1], ey + .030, ey + .068)
        if 'mid' in st: k = np.maximum(k, step(p[..., 2], ez - .10, ez - .125) * step(p[..., 1], ey - .055, ey - .025)) * step(np.abs(p[..., 0]), st['mid'] * 1.35, st['mid'] * .8)      # läuft bis in den Nacken
        return k
    knot = None
    if st.get('bun'): a, b = near([0, ey + .078, ez - .20]); knot = a + b * .024
    def flow(p, nn):
        """Kämmrichtung auf der Kopfhaut."""
        x, y, z = p; k = topness(p); side = np.array([0, -1., -.25]); fw = (z - (ez - .09)) / .09; j = rng.normal(size=3)
        if st.get('curl'): return unit(j) * .9 + nn * (1.6 if st.get('high') else 1)
        if 'mid' in st: return np.array([-x * 6, .55, .30 + .35 * fw]) + nn * .8 + j * .16
        if st.get('spike'): return np.array([x * 2, .35, .15 + .3 * fw]) + nn * 1.4 + j * .18
        if knot is not None: return unit(knot - p) + j * .035
        if st.get('back'): return np.array([x * 5 + st['wave'] * np.sin(z * 75 + y * 40), .25 * max(fw, 0), -1.]) * k + (1 - k) * np.array([0, -.62, -.85]) + j * .10
        if st.get('fringe'): return np.array([x * 5 + .28 * np.sin(y * 60 + 1), -.25, 1.0 if z > ez - .11 else -1.0]) * k + (1 - k) * np.array([0, -1, -.15]) + j * .10
        s = -1 if x < st.get('part', 0) else 1; return (np.array([s * 1.0, .1 + .25 * max(fw, 0), -.55 - .35 * max(fw, 0)]) if s < 0 else np.array([.4, -.9, -.45])) * k + (1 - k) * side + j * .07
    lump = lambda p: .82 + .36 * P.noise3(p, 42., 3) if st.get('high') else 1
    def vol(p):
        k = topness(p); e = mask(p); v0 = (st['vol'] * k + st.get('sides', .0022) * (1 - k)) * lump(p)
        if 'part' in st: v0 = v0 * (.35 + .65 * step(np.abs(p[:, 0] - st['part']), .001, .014)) * (1 + .55 * k * step(p[:, 2], ez - .075, ez - .025) * step(p[:, 0], .05, -.0))
        return v0 * step(e, .3, .95)
    # Kappe
    m = mask(sv); keep = (m[q] > .3).all(1); cq = q[keep]; cq, (cp, cn, cm) = H.compact(cq, [sv, n, m]); h = vol(cp); h = H.smooth(h, cq, 5 if st.get('high') else 2); cp2 = cp + cn * (h + .0012)[:, None]
    if st.get('high'): cp2 = H.smooth(cp2, cq, 2)
    if st.get('part'): cu = cp[:, 2] * 5.2; cvv = -np.where(cp[:, 0] < st['part'], cp[:, 0], cp[:, 1] - ey) * 4.0                              # Strähnen laufen quer vom Scheitel weg
    elif knot is not None: d = cp - knot; cu = np.arctan2(d[:, 0], d[:, 1] + .02) * .5; cvv = np.linalg.norm(d, axis=1) * 4
    elif st.get('fringe') or st.get('back') or 'mid' in st: cu = cp[:, 0] * 5.2; cvv = -cp[:, 2] * 4
    else: cu = np.arctan2(cp[:, 0], cp[:, 2] - cen[2]) * .5; cvv = -cp[:, 1] * 5
    fold = lambda x: np.abs((x % 2) - 1); ct = np.concatenate([cq[:, [0, 1, 2]], cq[:, [0, 2, 3]]]); C = CAPC if st.get('curl') or st.get('ropes') or name == 'rasur' else CAP; cu = cu * 2; cuv = np.stack([C[0] + fold(cu) * (C[1] - C[0]), CAP[2] + fold(cvv) * (CAP[3] - CAP[2])], 1)[ct]; cao = .42 + .3 * step(h, 0, st['vol']) + (.12 if st.get('high') else 0); sn = H.normals(cp2, ct) if st.get('high') else cn
    cap = (cp2, ct, cuv, unit(sn * .8 + unit(cp2 - cen) * .3), cao, step(cm, .3, .97) * (step(h, .0004, .0016) if 'mid' in st or name == 'hochfade' else 1)); shell = (cp + cn * (h + .004)[:, None], *cap[1:]); full, mid, low = [], [], []
    if not st.get('nocap'): full.append(cap); mid.append(cap)
    low.append(shell)
    # Karten
    if st['n']:
        w = np.linalg.norm(np.cross(sv[t[:, 1]] - sv[t[:, 0]], sv[t[:, 2]] - sv[t[:, 0]]), axis=1) * np.clip(m[t].mean(1) - .3, 0, 1) * ((0 if 'mid' in st or name == 'hochfade' else .4) + topness(sv)[t].mean(1) + 1.6 * (m[t].mean(1) < .93) * ('mid' not in st and name != 'hochfade')); w = w / w.sum(); pick = rng.choice(len(t), st['n'] * 3, p=w); r = rng.dirichlet([1, 1, 1], len(pick)); root = (sv[t[pick]] * r[..., None]).sum(1); taken = []; gap = .0034 if 'mid' in st or name == 'hochfade' else .0046
        for i in range(len(root)):                                      # gleichmäßig verteilen
            if len(taken) >= st['n']: break
            if all(np.linalg.norm(root[i] - root[j]) > gap for j in taken): taken.append(i)
        cards = []
        for c, i in enumerate(taken):
            p, nn = near(root[i]); k = float(topness(p)); free = st.get('spike') or st.get('curl'); seg = 2 if st.get('curl') else 9 if st.get('long') else 5; L = rng.uniform(*st['len']) * k + st['side'][0] * (1 - k) * rng.uniform(.8, 1.2); lift0 = float(vol(p[None])[0]) * rng.uniform(.55, 1.05); up = st['lift'] * k + st['side'][1] * (1 - k); W = st['wide'] * rng.uniform(.8, 1.25) * (.7 + .3 * k)
            if st.get('part') and k > .5: up *= .55 + 1.0 * float(step(p[2], ez - .085, ez - .02)); L *= .8 + .35 * float(step(p[2], ez - .10, ez - .02))
            if name == 'wellen': up *= .45 + .9 * float(step(p[2], ez - .11, ez - .02))
            if 'mid' in st: L *= .75 + .45 * float(step(p[2], ez - .10, ez - .02))
            pts, nrm, cur = [], [], p.copy(); d0 = flow(p, nn); base = p + nn * lift0 * (.92 if st.get('high') else .5); fall, prev = 0, None; end = rng.uniform(1.535, 1.565)
            for s in range(seg + 1):
                T = s / seg
                if free: d = unit(d0); pts.append(base + d * L * T + down * .10 * L * T * T); nrm.append(unit(nn + .4 * d)); continue
                if knot is not None and np.linalg.norm(cur - knot) < .026: pts.append(pts[-1] + unit(knot - pts[-1]) * .002 if pts else p); nrm.append(nn); continue
                if st.get('long') and s and (cur[2] < ez - .150 or cur[1] < ey - .02): fall = 1
                if fall:                                                # hängt frei, bleibt aber außerhalb von Kopf und Hals
                    prev = unit(unit(prev) * .55 + down * .9 + np.array([.10 * np.sin(cur[1] * 90 + c), 0, 0])); g = pts[-1] + prev * L / seg; g[1] = max(g[1], end - .002 * s); a, b = near(g); e = (g - a) @ b; g = g + b * max(0, .010 + lift0 - e); pts.append(g); nrm.append(unit(b + .2 * unit(g - cen))); cur = g; continue
                g, gn = near(cur); hh = lift0 * .5 + (lift0 * .5 + up * rng.uniform(.55, 1)) * np.sin(min(1, T * 1.25) * np.pi / 2) * (1 if st.get('long') else 1 - .55 * max(0, T - .6) / .4); pts.append(g + gn * hh); nrm.append(gn); d = flow(g, gn); d = unit(d - gn * (d @ gn)); prev = d; cur = g + d * L / seg
            pts, nrm = np.array(pts), np.array(nrm); tan = unit(np.gradient(pts, axis=0) + 1e-9); sd = unit(np.cross(tan, nrm)); taper = np.linspace(1, .72, seg + 1) if not st.get('curl') else np.ones(seg + 1); roll = rng.normal() * .22; nr = unit(np.cross(sd, tan)); sd = unit(sd * np.cos(roll) + nr * np.sin(roll)); u = (CURL if st.get('curl') else CARD)[c % 4]; ao = np.linspace(.48, 1, seg + 1) ** .8 * rng.uniform(.82, 1); cards.append((pts, sd * (W * taper / 2)[:, None], unit(nrm * .75 + unit(pts - cen) * .5), u, ao))
        full.append(strip(cards)); mid.append(strip(cards[::3], 1.75, 3 if st.get('long') else 2)); log(name, len(cards), 'Karten')
        if st.get('long'): low.append(strip(cards[::7], 2.6, 3))
    if knot is not None:                                                # Haarknoten mit Band
        la, lo_ = np.meshgrid(np.linspace(-1.5, 1.5, 11), np.linspace(0, 2 * np.pi, 17), indexing='ij'); d = np.stack([np.cos(la) * np.cos(lo_), np.cos(la) * np.sin(lo_), -np.sin(la)], -1).reshape(-1, 3); rr = .030 * (1 + .10 * np.sin(d[:, 0] * 5 + d[:, 1] * 9 + 1) + .07 * np.sin(d[:, 2] * 13)); ax = unit(knot - near(knot)[0]); R = H.rot_between(np.array([0, 0, -1.]), ax); bp = knot + (d * rr[:, None] * [1, 1, .85]) @ R.T; tr, uv = [], []; f2 = lambda i, j: [CAP[0] + (CAP[1] - CAP[0]) * fold(j / 16 * 4 + i * .22), CAP[2] + (CAP[3] - CAP[2]) * fold(i / 10 * .7 + j * .05)]
        for i in range(10):
            for j in range(16): a, b, c_, e = i * 17 + j, i * 17 + j + 1, (i + 1) * 17 + j + 1, (i + 1) * 17 + j; g = [f2(i, j), f2(i, j + 1), f2(i + 1, j + 1), f2(i + 1, j)]; tr += [[a, b, c_], [a, c_, e]]; uv += [[g[0], g[1], g[2]], [g[0], g[2], g[3]]]
        ball = (bp, np.array(tr), np.array(uv), unit(bp - knot), .55 + .4 * step(((bp - knot) @ ax), -.02, .02), np.ones(len(bp))); full.append(ball); mid.append(ball); low.append(ball)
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
        full.append(ropes(paths, 5, 2)); mid.append(ropes(paths, 3, 4)); low.append(ropes(paths[::2], 3, 7)); log(name, len(paths), 'Stränge')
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
        full.append(ropes(paths, 5, 2, CAP, .5, 26.)); mid.append(ropes(paths, 3, 5, CAP, .5, 26.)); low.append(ropes(paths[::2], 3, 12)); log(name, len(paths), 'Zöpfe')
    return [full, mid, low]
