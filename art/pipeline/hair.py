"""Frisuren aus einzelnen Strähnenkarten auf einer Haarkappe. Jede Frisur ist nur ein Eintrag in STYLES.

Gemeinsames Haarbild (gray, alpha): links vier Strähnenbündel, rechts oben dichtes Haar für die Kappe, darunter Locken, unten Wimpern.
"""
import numpy as np
from PIL import Image
import human as H, paint as P
from human import step, unit

CARD = [(i / 8 + .004, (i + 1) / 8 - .004, .004, .996) for i in range(4)]      # u links, rechts, v Wurzel, Spitze
CAP = (.508, .744, .008, .492); CAPC = (.756, .992, .008, .492); CURL = [(.504, .624, .504, .745), (.628, .748, .504, .745), (.752, .872, .504, .745), (.876, .996, .504, .745)]; LASH = (.504, .996, .755, .996)

# line: Ansatz höher/tiefer · vol: Dicke der Kappe (m) · n: Karten · len, wide, lift: Länge, Breite, Abstand am Ende
STYLES = {
    'scheitel': dict(vol=.011, n=520, len=(.046, .068), wide=.015, lift=.0095, side=(.013, .0035), part=.034),
    'locken': dict(vol=.012, n=520, len=(.016, .026), wide=.017, lift=.016, side=(.010, .006), curl=1),
    'fransen': dict(vol=.013, n=520, len=(.046, .070), wide=.016, lift=.009, side=(.034, .008), fringe=1),
    'kurz': dict(vol=.007, n=520, len=(.016, .025), wide=.013, lift=.016, side=(.010, .004), spike=1),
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


def groom(B, v, look, inf, log=print, seed=3):
    """Haare auf den Kopf setzen. Rückgabe je Teil: (Punkte, Dreiecke, uv je Ecke, Normalen, Verschattung, Deckung)."""
    from mathutils.bvhtree import BVHTree
    st = STYLES[look['style']]; rng = np.random.default_rng(seed); f = np.concatenate([__import__('head').faces(B)]); q = H.QUADS[f]; q, (sv,) = H.compact(q, [v]); sv = H.smooth(sv, q, 3); q, (sv,) = H.subdivide(q, sv); sv = H.smooth(sv, q, 2); t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); n = H.normals(sv, t); tree = BVHTree.FromPolygons(sv.tolist(), t.tolist()); M = inf['M']; ey, ez = M['eye'][1], M['eye'][2]; cen = np.array([0, ey + .035, ez - .085]); import head as Hd
    mask = lambda p: Hd.hairline(p[:, 0], p[:, 1], p[:, 2], M, look)
    def near(p): r = tree.find_nearest(p); i = r[2]; a, b, c = sv[t[i]]; N = n[t[i]]; nb = unit(1 / (np.linalg.norm(sv[t[i]] - np.array(r[0]), axis=1) + 1e-4)); return np.array(r[0]), unit((N * nb[:, None]).sum(0))
    topness = lambda p: step(p[..., 1], ey + .030, ey + .068)                                   # 1 = Deckhaar, 0 = kurze Seiten
    def flow(p, nn):
        """Kämmrichtung auf der Kopfhaut."""
        x, y, z = p; k = topness(p); down = np.array([0, -1., -.25]); fw = (z - (ez - .09)) / .09
        if st.get('curl'): d = unit(rng.normal(size=3)) * .9 + nn
        elif st.get('spike'): d = np.array([x * 2, .35, .15 + .3 * fw]) + nn * 1.4 + rng.normal(size=3) * .18
        elif st.get('fringe'): d = np.array([x * 5 + .28 * np.sin(y * 60 + 1), -.25, 1.0 if z > ez - .11 else -1.0]) * k + (1 - k) * np.array([0, -1, -.15]); d = d + rng.normal(size=3) * .10
        else: s = -1 if x < st['part'] else 1; d = (np.array([s * 1.0, .1 + .25 * max(fw, 0), -.55 - .35 * max(fw, 0)]) if s < 0 else np.array([.4, -.9, -.45])) * k + (1 - k) * down; d = d + rng.normal(size=3) * .07
        return d
    def vol(p):
        k = topness(p); e = mask(p); v0 = st['vol'] * k + .0022 * (1 - k)
        if 'part' in st: v0 = v0 * (.35 + .65 * step(np.abs(p[:, 0] - st['part']), .001, .014)) * (1 + .55 * k * step(p[:, 2], ez - .075, ez - .025) * step(p[:, 0], .05, -.0))
        return v0 * step(e, .3, .95)
    # Kappe
    m = mask(sv); keep = (m[q] > .3).all(1); cq = q[keep]; cq, (cp, cn, cm) = H.compact(cq, [sv, n, m]); h = vol(cp); h = H.smooth(h, cq, 2); cp2 = cp + cn * (h + .0012)[:, None]; a = np.arctan2(cp[:, 0] - st.get('part', 0), cp[:, 2] - cen[2]); fl = unit(np.array([flow(p, nn) for p, nn in zip(cp, cn)])) if not st.get('curl') else cn
    if st.get('part'): cu = cp[:, 2] * 5.2; cvv = -np.where(cp[:, 0] < st['part'], cp[:, 0], cp[:, 1] - ey) * 4.0                              # Strähnen laufen quer vom Scheitel weg
    elif st.get('fringe'): cu = cp[:, 0] * 5.2; cvv = -cp[:, 2] * 4
    else: cu = a * .5; cvv = -cp[:, 1] * 5
    tri2 = lambda q: np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    fold = lambda x: np.abs((x % 2) - 1); ct = tri2(cq); C = CAPC if st.get('curl') else CAP; cu = cu * 2; cuv = np.stack([C[0] + fold(cu) * (C[1] - C[0]), CAP[2] + fold(cvv) * (CAP[3] - CAP[2])], 1)[ct]; cao = .42 + .3 * step(h, 0, st['vol'])
    # Karten
    w = np.linalg.norm(np.cross(sv[t[:, 1]] - sv[t[:, 0]], sv[t[:, 2]] - sv[t[:, 0]]), axis=1) * np.clip(m[t].mean(1) - .3, 0, 1) * (.4 + topness(sv)[t].mean(1) + 1.6 * (m[t].mean(1) < .93)); w = w / w.sum(); pick = rng.choice(len(t), st['n'] * 3, p=w); r = rng.dirichlet([1, 1, 1], len(pick)); root = (sv[t[pick]] * r[..., None]).sum(1); taken = []
    for i in range(len(root)):                                          # gleichmäßig verteilen
        if len(taken) >= st['n']: break
        if all(np.linalg.norm(root[i] - root[j]) > .0046 for j in taken): taken.append(i)
    cards = []
    for c, i in enumerate(taken):
        p, nn = near(root[i]); k = float(topness(p)); seg = 5 if not st.get('curl') else 2; L = rng.uniform(*st['len']) * k + st['side'][0] * (1 - k) * rng.uniform(.8, 1.2); lift0 = float(vol(p[None])[0]) * rng.uniform(.55, 1.05); up = st['lift'] * k + st['side'][1] * (1 - k); W = st['wide'] * rng.uniform(.8, 1.25) * (.7 + .3 * k)
        if st.get('part') and k > .5: up *= .55 + 1.0 * float(step(p[2], ez - .085, ez - .02)); L *= .8 + .35 * float(step(p[2], ez - .10, ez - .02))
        pts, nrm, cur = [], [], p.copy(); free = st.get('spike') or st.get('curl'); d0 = flow(p, nn); base = p + nn * lift0 * .5
        for s in range(seg + 1):
            T = s / seg
            if free: d = unit(d0); q_ = base + d * L * T + np.array([0, -1, 0]) * .10 * L * T * T; N = unit(nn + .4 * d); pts.append(q_); nrm.append(N)
            else:
                g, gn = near(cur); hh = lift0 * .5 + (lift0 * .5 + up * rng.uniform(.55, 1)) * np.sin(min(1, T * 1.25) * np.pi / 2) * (1 - .55 * max(0, T - .6) / .4); pts.append(g + gn * hh); nrm.append(gn); d = flow(g, gn); d = d - gn * (d @ gn); cur = g + unit(d) * L / seg
        pts, nrm = np.array(pts), np.array(nrm); tan = unit(np.gradient(pts, axis=0)); sd = unit(np.cross(tan, nrm)); taper = np.linspace(1, .72, seg + 1) if not st.get('curl') else np.ones(seg + 1); roll = rng.normal() * .22; nr = unit(np.cross(sd, tan)); sd = unit(sd * np.cos(roll) + nr * np.sin(roll)); u = (CURL if st.get('curl') else CARD)[c % 4]; ao = np.linspace(.48, 1, seg + 1) ** .8 * rng.uniform(.82, 1); cards.append((pts, sd * (W * taper / 2)[:, None], unit(nrm * .75 + unit(pts - cen) * .5), u, ao))
    def strip(cards, wide=1, every=1):
        P_, T_, U_, N_, A_ = [], [], [], [], []; o = 0
        for pts, sd, nr, u, ao in cards:
            ids = list(range(0, len(pts) - 1, every)) + [len(pts) - 1]; pts, sd, nr, ao = pts[ids], sd[ids] * wide, nr[ids], ao[ids]; k = len(ids); vv = u[2] + (u[3] - u[2]) * np.linspace(0, 1, k); P_.append(np.stack([pts - sd, pts + sd], 1).reshape(-1, 3)); N_.append(np.repeat(nr, 2, 0)); A_.append(np.repeat(ao, 2)); uv = np.stack([np.stack([np.full(k, u[0]), vv], 1), np.stack([np.full(k, u[1]), vv], 1)], 1).reshape(-1, 2)
            for s in range(k - 1): a = 2 * s; tr = [[a, a + 1, a + 3], [a, a + 3, a + 2]]; T_ += [[x + o for x in y] for y in tr]; U_ += [uv[y] for y in tr]
            o += 2 * k
        return np.concatenate(P_), np.array(T_), np.array(U_), np.concatenate(N_), np.concatenate(A_), np.ones(o)
    # Wimpern
    lp, lvt, lf = H.fit('eyelashes02', v); lt = np.array(H.fan([[c[0] for c in x] for x in lf])); lu = np.array(H.fan([[c[1] for c in x] for x in lf])); lvt = lvt * [1, -1] + [0, 1]; luv = np.stack([LASH[0] + lvt[:, 0] * (LASH[1] - LASH[0]), LASH[2] + lvt[:, 1] * (LASH[3] - LASH[2])], 1)[lu]; lash = (lp, lt, luv, np.tile(unit(np.array([0, .3, 1.])), (len(lp), 1)), np.full(len(lp), .8), np.ones(len(lp)))
    cap = (cp2, ct, cuv, unit(cn * .8 + unit(cp2 - cen) * .3), cao, step(cm, .3, .97))      # letzter Wert: am Haaransatz läuft die Kappe aus
    log(look['style'], len(cards), 'Karten'); return dict(cap=cap, shell=(cp + cn * (h + .004)[:, None], *cap[1:]), cards=[strip(cards), strip(cards[::3], 1.75, 2)], lash=lash)
