"""Fußballschuh nach eigenem Entwurf: glatte Form aus Abstandsfunktionen, daraus ein feines Netz.

Eigene Formensprache von Kick Arena: ein gebrochener Kristall an der Außenseite. Keine Marken, keine fremden Zeichen.
Lokale Achsen: z von der Ferse (0) zur Spitze, y nach oben ab Sohlenunterkante, x nach außen (linker Fuß).
"""
import numpy as np
import human as H
from human import step

# Reihenfolge = Nummer im Spiel (shared/roster.js), Neues hinten anhängen.
MODELS = {
    'splitter': {},                                                    # flacher Schuh mit Schnürung und Kristall
    'strick': dict(collar=.036, nolace=1),                             # hoher Strickschaft ohne Schnürung
    'klassik': dict(tongue=1, quilt=1),                                # Lederschuh mit umgeschlagener Zunge und Steppnähten
}


def cone(p, a, b, ra, rb, s=(1, 1, 1)):
    s = np.array(s, float); p, a, b = p / s, np.array(a, float) / s, np.array(b, float) / s; d = b - a; t = np.clip((p - a) @ d / (d @ d), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * d, axis=-1) - (ra + (rb - ra) * t)


def shard(x, y, z, Z, model={}):
    """Abstand zum Zeichen auf der Seite: ein gebrochener Kristall aus zwei Keilen, kein Streifenmuster."""
    def wedge(pts):
        d = -np.ones(np.broadcast(y, z).shape)
        for i in range(len(pts)): (a, b), (c, e) = pts[i], pts[(i + 1) % len(pts)]; l = np.hypot(c - a, e - b); d = np.maximum(d, ((z - a) * (e - b) - (y - b) * (c - a)) / l)
        return d
    if model.get('collar'): return np.minimum(wedge([(Z * .16, .012), (Z * .52, .012), (Z * .30, .062)]), wedge([(Z * .44, .040), (Z * .55, .012), (Z * .74, .010)]))
    if model.get('tongue'): return wedge([(Z * .30, .014), (Z * .47, .014), (Z * .43, .044)])
    return np.minimum(wedge([(Z * .23, .020), (Z * .47, .013), (Z * .40, .036)]), wedge([(Z * .425, .035), (Z * .495, .012), (Z * .62, .010)]))


def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)


def shape(Z, model={}):
    """Abstandsfunktion und Flächenkennung für die Schuhlänge Z."""
    arch = lambda z: .0045 * np.exp(-((z - Z * .40) / (Z * .13)) ** 2) + .012 * np.clip((z - Z * .80) / (Z * .2), 0, 1) ** 2      # Sprengung: Gewölbe und Spitze heben sich ab
    LIFT = .0115                                                                                                             # Stollenhöhe

    def last(p):
        q = p.copy(); q[..., 1] = p[..., 1] - LIFT - arch(p[..., 2])
        d = cone(q, [0, .034, .036], [.002, .034, Z * .42], .0325, .0315, (1, 1.12, 1))                        # Ferse bis Mittelfuß
        d = smin(d, cone(q, [.001, .031, Z * .42], [.000, .026, Z * .70], .0325, .0400, (1, .92, 1)), .03)      # Ballen
        d = smin(d, cone(q, [-.001, .024, Z * .70], [-.007, .0195, Z - .030], .0385, .0255, (1, .74, 1)), .028)  # Zehen, zur Innenseite gebogen
        d = smin(d, cone(q, [-.001, .092, .058], [-.002, .040, Z * .58], .0290, .0255), .034)                    # Rist
        d = smin(d, cone(q, [0, .062, .037], [0, .112, .045], .0300, .0345), .022)                               # Fersenkappe und Schaft
        if model.get('collar'): d = smin(d, cone(q, [0, .100, .046], [0, .175, .050], .0335, .0365), .022)
        return np.maximum(d, .004 - q[..., 1]), q

    def plate(q):
        f = q.copy(); f[..., 1] = 0; o = cone(f, [0, 0, .034], [.001, 0, Z * .40], .0315, .0265); o = smin(o, cone(f, [.001, 0, Z * .40], [0, 0, Z * .70], .0265, .0405), .03); o = smin(o, cone(f, [0, 0, Z * .70], [-.007, 0, Z - .031], .0395, .0275), .02)
        wall = .0035 + .0045 * step(q[..., 2], .06, .02) + .003 * step(q[..., 2], Z * .84, Z * .97); a = np.abs(q[..., 1] - wall / 2) - wall / 2; return np.maximum(o, a) + .0008

    pairs = [(-.0195, .026, 0), (.0195, .026, 0), (-.0185, .062, 0), (.0185, .062, 0), (-.0265, Z * .57, .25), (.0275, Z * .56, -.25), (-.0285, Z * .70, .35), (.0290, Z * .69, -.35), (-.0225, Z * .83, .5), (.0125, Z * .84, -.5), (.001, Z * .63, 0)]
    laces = [(.0935 + i * .0112, .0170 - .0009 * i) for i in range(6)]; tops = {}

    def f(p, detail=True):
        body, q = last(p); z = p[..., 2]; x = p[..., 0]; y = q[..., 1]
        if detail:
            if model.get('nolace'): lace = 0
            else: lace = np.abs(x + .002) < .0135 + .02 * np.clip(.16 - z, 0, .1); body = body + .0011 * step(np.abs(np.abs(x + .002) - (.0148 + .02 * np.clip(.16 - z, 0, .1))), .0022, .0004) * step(z, .066, .076) * step(z, Z * .56, Z * .52) * step(y, .03, .04)      # Kante der Zunge
            rib = np.abs(((z + np.abs(x) * .55) * 95) % 1 - .5) * 2; body = body - .0007 * step(rib, .35, .75) * step(z, Z * .50, Z * .60) * step(z, Z * .95, Z * .86) * step(y, .012, .02)       # Rippen auf der Schussfläche
            if model.get('collar'): body = body - .0008 * step(np.abs((y * 150) % 1 - .5) * 2, .25, .75) * step(y, .062, .072)          # Strickrippen am Schaft
            if model.get('quilt'): body = body + .0011 * step(np.minimum(np.abs((z / .0125) % 1 - .5) * .0125, np.abs((x / .0135 + .5) % 1 - .5) * .0135), .0013, .0003) * step(z, Z * .60, Z * .64) * step(z, Z * .92, Z * .88) * step(y, .018, .026)
            if model.get('tongue'): body = np.minimum(body, cone(q, [-.002, .094, .078], [-.002, .0745, .112], .0195, .0175, (1, .42, 1)))      # umgeschlagene Zunge liegt über den obersten Schnürsenkeln
            body = body + .0008 * step(np.abs(shard(x, y, z, Z, model)), .0014, .0002) * (np.abs(x) > .012) * step(y, .010, .014)                     # Fuge um den Kristall
            body = body + .0009 * step(np.abs(y - (.043 + .25 * np.clip(.055 - z, 0, .05))), .0016, .0003) * step(z, .06, .045)                                                             # Rand der Fersenkappe
        if detail and tops:
            for (zc, r) in laces: h = tops[zc]; body = np.minimum(body, cone(p, [-.002 - r, h[0], zc - .002], [-.002, h[1], zc + .003], .0021, .0021)); body = np.minimum(body, cone(p, [-.002, h[1], zc + .003], [-.002 + r, h[2], zc - .002], .0021, .0021))
        d = smin(body, plate(q), .0015)
        for sx, sz, turn in pairs:
            c, s_ = np.cos(turn), np.sin(turn); a = (p[..., 0] - sx) * c - (z - sz) * s_; b = (p[..., 0] - sx) * s_ + (z - sz) * c; g = p[..., 1] - arch(np.array(sz)); taper = 1 + .45 * np.clip(g / LIFT, 0, 1.3); bl_ = np.sqrt(np.maximum((np.abs(a) / (.0036 * taper)) ** 2.6 + (np.abs(b) / (.0068 * taper)) ** 2.6, 1e-12)) ** (2 / 2.6); d = np.minimum(d, np.maximum((bl_ - 1) * .0035, np.abs(g - LIFT * .55) - LIFT * .55))
        return d

    for zc, r in [] if model.get('nolace') else laces:              # Höhe des Rists unter jedem Schnürsenkel
        hs = []
        for x0 in (-.002 - r, -.002, -.002 + r):
            ys = np.linspace(.135, .03, 220); v, _ = last(np.stack([np.full(220, x0), ys, np.full(220, zc)], 1)); hs.append(ys[np.argmax(v < 0)] + .0006)
        tops[zc] = hs
    return f, arch, LIFT


def nets(f, lo, hi, s):
    """Oberfläche aus einer Abstandsfunktion (Surface Nets), danach exakt auf die Fläche gezogen."""
    dim = np.ceil((hi - lo) / s).astype(int) + 1; g = lo + s * np.stack(np.meshgrid(*[np.arange(n) for n in dim], indexing='ij'), -1); val = np.concatenate([f(g[i:i + 1]) for i in range(dim[0])]); neg = val < 0
    acc = np.zeros((*(dim - 1), 3)); cnt = np.zeros(dim - 1)
    for ax in range(3):
        sl0 = [slice(None)] * 3; sl1 = [slice(None)] * 3; sl0[ax] = slice(0, -1); sl1[ax] = slice(1, None); a, b = val[tuple(sl0)], val[tuple(sl1)]; hit = (a < 0) != (b < 0); t = np.where(hit, a / np.where(a == b, 1, a - b), 0); o = [k for k in range(3) if k != ax]
        for i in (0, 1):
            for j in (0, 1):
                c = [slice(None)] * 3; c[o[0]] = slice(i, dim[o[0]] - 1 + i); c[o[1]] = slice(j, dim[o[1]] - 1 + j); h = hit[tuple(c)]; cnt += h; acc[..., ax] += np.where(h, t[tuple(c)], 0); acc[..., o[0]] += h * i; acc[..., o[1]] += h * j
    on = cnt > 0; idx = np.full(dim - 1, -1); idx[on] = np.arange(on.sum()); p = lo + s * (np.argwhere(on) + acc[on] / cnt[on][:, None]); q = []
    for ax in range(3):
        u, w = (ax + 1) % 3, (ax + 2) % 3; sl0 = [slice(None)] * 3; sl1 = [slice(None)] * 3; sl0[ax] = slice(0, -1); sl1[ax] = slice(1, None); c = np.argwhere(neg[tuple(sl0)] != neg[tuple(sl1)]); c = c[(c[:, u] > 0) & (c[:, w] > 0) & (c[:, u] < dim[u] - 1) & (c[:, w] < dim[w] - 1)]; k = []
        for du, dw in ((1, 1), (0, 1), (0, 0), (1, 0)): d = c.copy(); d[:, u] -= du; d[:, w] -= dw; k.append(idx[tuple(d.T)])
        k = np.stack(k, 1); flip = ~neg[tuple(c.T)]; k[flip] = k[flip][:, ::-1]; q.append(k)
    q = np.concatenate(q); grad = lambda p: H.unit(np.stack([f(p + e) - f(p - e) for e in np.eye(3) * 4e-4], -1))
    for _ in range(3): p = p - np.clip(f(p), -s, s)[:, None] * grad(p) * .8
    return p, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])


def build(B, log=print, s=.0021, model={}):
    """Linker Schuh am Fuß des Körpers. Liefert Punkte, Dreiecke, Gewichte, Schnittteile und lokale Lage."""
    J = B.J; m = np.zeros(len(B.v), bool); m[H.USED] = (H.WEI[H.USED][:, [H.BI['footL'], H.BI['toeL']]].sum(1) > .5); ft = B.v[m]; heel = ft[(ft[:, 2] < np.percentile(ft[:, 2], 22)) & (ft[:, 1] < .06)].mean(0); far = ft[ft[:, 2] > np.percentile(ft[:, 2], 72)].mean(0); a = heel; d = H.unit(np.array([far[0] - a[0], 0, far[2] - a[2]])); r = np.array([d[2], 0, -d[0]])
    along = (ft - a * [1, 0, 1]) @ d; z0 = along.min() - .006; Z = along.max() + .008 - z0; f, arch, LIFT = shape(Z, model); up_ = model.get('collar', 0); p, t = nets(f, np.array([-.060, -.006, -.012]), np.array([.060, .150 + up_, Z + .016]), s); log('Schuh', len(p), 'Punkte, Länge %.3f' % Z)
    y = p[:, 1] - LIFT - arch(p[:, 2]); edge = .0040 + .0045 * step(p[:, 2], .06, .02) + .003 * step(p[:, 2], Z * .84, Z * .97); rim = y - (.080 + .012 * step(p[:, 2], .055, .012) + .014 * step(p[:, 2], .070, .100) + up_); t, (p, y, edge) = H.cut(t, rim, [p, y, edge], drop=True); t, (p, y, sole) = H.cut(t, y - edge, [p, y, y - edge]); lab = np.where(sole[t].mean(1) < 0, 2, 0)
    t, (p, y), lab = H.cut(t, p[:, 0] + .0002, [p, y], labels=lab); lab = np.where(lab == 2, 2, (p[t][:, :, 0].mean(1) < 0).astype(int)); t, (p, y) = H.compact(t, [p, y])
    out = a * [1, 0, 1] - np.outer(p[:, 0], r) * -1 + p[:, [1]] * [0, 1., 0] + (p[:, [2]] + z0) * d; w = np.zeros((len(p), len(H.BONES))); up = step(p[:, 1], .085, .125 + up_ * .8) * (.95 if up_ else .65); ball = (J['toeL'] - a * [1, 0, 1]) @ d - z0; toe = step(p[:, 2], ball - .022, ball + .03) * (1 - up)
    w[:, H.BI['legLL']] = up; w[:, H.BI['toeL']] = toe; w[:, H.BI['footL']] = 1 - up - toe; return dict(p=out, t=t, w=w, lab=lab, loc=np.concatenate([p, y[:, None]], 1), Z=Z, model=model, ground=float(out[:, 1].min()))


def paint(loc, Z, part, model={}):
    """Farbanteile je Bildpunkt: (Akzent, hell). loc: lokale Lage (x, y, z, Höhe über Sohle)."""
    x, z, y = loc[..., 0], loc[..., 2], loc[..., 3]; ac = np.zeros(x.shape); li = np.zeros(x.shape); up = part != 2
    ac += (np.abs(x) > .012) * step(shard(x, y, z, Z, model), .0002, -.0005) * up
    ac += step(z, .034 + (y - .05) * .35, .0325 + (y - .05) * .35) * step(y, .083, .081) * up; ac += (np.abs(x + .002) < .0125) * (y > .03) * (z > .066) * (z < Z * .56) * up * .55                       # Fersenkappe, Zunge
    if model.get('collar'): ac = np.maximum(ac, up * step(y, .070 - .25 * np.clip(z - .06, 0, .1), .0715 - .25 * np.clip(z - .06, 0, .1)))
    if model.get('tongue'): ac = np.maximum(ac, up * (np.abs(x + .002) < .021) * step(y, .062, .064) * step(z, .066, .070)); ac = np.maximum(ac, up * step(z, Z * .925, Z * .932))
    lace = up & (not model.get('nolace')) & (np.abs(x + .002) < .02) & (z > .088) & (z < .154) & (np.abs(((z - .0935) / .0112 + .5) % 1 - .5) < .2); li += lace * 1.; ac *= 1 - lace; sole = ~up; ac += sole * (y > -.0005) * 1. + sole * (y <= -.0005) * .35; li += sole * (loc[..., 1] < .0045) * .8
    return np.clip(ac, 0, 1), np.clip(li, 0, 1)
