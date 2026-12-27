"""Trikot, Hose, Stutzen und Torwartteile: Schnitt aus dem Körper ableiten, als Stoff fallen lassen, flach abwickeln."""
import numpy as np
import human as H
import bl
from human import BI, unit, step

# Lage der Schnittteile im gemeinsamen Bild (Meter, Ursprung oben links). ATLAS Meter Kantenlänge.
ATLAS = 1.60


class Part:
    """Ein Kleidungsstück als feines Netz: Punkte, Dreiecke, Gewichte, Schnittteil je Dreieck, Abwicklung je Ecke."""

    def __init__(self, name, p, t, w, lab, seams, **k):
        self.name, self.p, self.t, self.w, self.lab, self.seams = name, p, t, w, lab, seams; self.__dict__.update(k)


def seam_edges(p, t, lab, joined=lambda mid, a, b: np.zeros(len(mid), bool)):
    """Kanten zwischen verschiedenen Schnittteilen. joined: dort bleibt der Stoff in einem Stück."""
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); f = np.tile(np.arange(len(t)), 3); s = np.sort(e, 1); o = np.lexsort((s[:, 1], s[:, 0])); s, f = s[o], f[o]
    m = (s[1:] == s[:-1]).all(1); a, b, k = f[1:][m], f[:-1][m], s[1:][m]; d = lab[a] != lab[b]; k, a, b = k[d], lab[a][d], lab[b][d]; mid = p[k].mean(1); j = joined(mid, np.minimum(a, b), np.maximum(a, b)); return k[~j]


def islands(t, seams, n):
    """Zusammenhängende Flächen, getrennt durch die Nähte."""
    cut = {tuple(x) for x in np.sort(seams, 1).tolist()}; par = list(range(len(t)))
    def find(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    seen = {}
    for i, q in enumerate(t.tolist()):
        for k in range(3):
            e = (min(q[k], q[(k + 1) % 3]), max(q[k], q[(k + 1) % 3]))
            if e in cut: continue
            if e in seen: par[find(i)] = find(seen[e])
            else: seen[e] = i
    return np.array([find(i) for i in range(len(t))])


def flatten(p, t, seams, refs, method='CONFORMAL'):
    """Abwicklung in Metern. refs(Mitte aller Punkte der Insel) liefert die gewünschte Ausrichtung (u, v) je Punkt."""
    uv = bl.unwrap(p, t, seams, method); isl = islands(t, seams, len(p)); out = np.zeros_like(uv)
    for i in np.unique(isl):
        m = isl == i; q = uv[m].reshape(-1, 2); P = p[t[m]].reshape(-1, 3); a3 = np.linalg.norm(np.cross(p[t[m][:, 1]] - p[t[m][:, 0]], p[t[m][:, 2]] - p[t[m][:, 0]]), axis=1).sum()
        d1, d2 = uv[m][:, 1] - uv[m][:, 0], uv[m][:, 2] - uv[m][:, 0]; a2 = np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]).sum(); q = q * np.sqrt(a3 / max(a2, 1e-12))
        r = refs(P); x, y = q - q.mean(0), r - r.mean(0); M = x.T @ y; ang = np.arctan2(M[0, 1] - M[1, 0], M[0, 0] + M[1, 1]); R = np.array([[np.cos(ang), np.sin(ang)], [-np.sin(ang), np.cos(ang)]]); out[m] = (x @ R).reshape(-1, 3, 2)
    return out, isl


def refine(p, t, w, lab, seams, y, n=1, soft=2):
    """Feineres Netz nach der Simulation: Dreiecke vierteln und glätten, Säume bleiben liegen."""
    for _ in range(n):
        e = np.sort(np.stack([t, np.roll(t, -1, 1)], -1), -1).reshape(-1, 2); u, inv = np.unique(e, axis=0, return_inverse=True); m = inv.reshape(-1, 3) + len(p); a, b, c = t.T; k = dict(zip(map(tuple, u.tolist()), range(len(p), len(p) + len(u))))
        t = np.concatenate([np.stack(q, 1) for q in ((a, m[:, 0], m[:, 2]), (m[:, 0], b, m[:, 1]), (m[:, 2], m[:, 1], c), (m[:, 0], m[:, 1], m[:, 2]))]); lab = np.tile(lab, 4)
        s = [k[tuple(x)] for x in np.sort(seams, 1).tolist()]; seams = np.concatenate([np.stack([seams[:, 0], s], 1), np.stack([s, seams[:, 1]], 1)]) if len(seams) else seams
        p, w, y = [np.concatenate([x, x[u].mean(1)]) for x in (p, w, y)]
    ring = H.border(t); fix = np.zeros(len(p), bool); fix[ring.ravel()] = True; rim = H.smooth(p, ring, 3 * n); p = np.where(fix[:, None], rim, p); p = H.smooth(p, t, soft, .5, fix); return p, t, w, lab, seams, y, ring


def build(B, log=print, only=('jersey', 'shorts', 'sock')):
    """B: Körper. Liefert die Teile als feine Netze."""
    J, v = B.J, B.v; hipy = J['legUL'][1]; hem = hipy - .125; cutoff = hipy + .01
    base = H.smooth(v, H.QUADS, 4); q1, (p1, w1) = H.subdivide(H.QUADS, base, H.WEI); p1 = H.smooth(p1, q1, 2); w1 = H.smooth(w1, q1, 6); arm, ta, te, tl, tc, col = B.field(p1, w1)
    keep = (tc < 1.1) & (p1[:, 1] < 1.62) & ((te < .3) | (arm < .3)); q1 = q1[keep[q1].all(1)]; q1, (p1, w1) = H.compact(q1, [p1, w1]); q2, (p2, w2) = H.subdivide(q1, p1, w1); p2 = H.smooth(p2, q2, 2); w2 = H.smooth(w2, q2, 3)
    tri = lambda q: np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); bt = tri(H.QUADS); body = H.smooth(v, H.QUADS, 1); parts = {}

    # ---- Trikot: fällt von Brust und Rücken frei herab ----
    if 'jersey' in only:
        t1 = tri(q1); n1 = H.normals(p1, t1); arm, ta, te, tl, tc, col = B.field(p1, w1); x, y, z = p1.T
        tors = (arm < .3) & (y > hem - .05); ys = np.arange(1.56, hem - .06, -.01); prof = []; zc = -.004
        for h in ys:
            s = p1[tors & (np.abs(y - h) < .02)]; new = np.array([np.abs(s[:, 0]).max() + .014, s[:, 2].max() - zc + .014, zc - s[:, 2].min() + .014]) if len(s) else prof[-1]
            prof.append(new if not prof or h > 1.36 else np.maximum(new, prof[-1] - np.array([.0011, .0012, .0006])))
        prof = np.array(prof); prof[ys < 1.36] = np.stack([np.convolve(np.pad(prof[:, k], 6, 'edge'), np.ones(13) / 13, 'valid') for k in range(3)], 1)[ys < 1.36]
        def fall(x, y, z):
            a_, f_, b_ = [np.interp(-y, -ys, prof[:, k]) for k in range(3)]; an = np.arctan2(z - zc, x); dz = np.where(np.sin(an) > 0, f_, b_); r = (np.abs(np.cos(an) / a_) ** 2.4 + np.abs(np.sin(an) / dz) ** 2.4) ** (-1 / 2.4); return np.stack([np.cos(an) * r, y, zc + np.sin(an) * r], 1)
        is_arm = step(arm, .25, .6); off = .009 + is_arm * (.007 + .014 * np.clip(ta, 0, 1)); m = (step(1.42 - y, 0, .2) * (1 - step(arm, .1, .5)))[:, None]; s0 = H.smooth((p1 + n1 * off[:, None]) * (1 - m) + fall(x, y, z) * m, t1, 2); cuff = .74
        t, A = H.cut(t1, np.maximum.reduce([np.minimum(ta - cuff, arm - .3) * .3, cutoff - y, col + .004]), [s0, w1, p1, np.stack([arm, ta, col], 1)], drop=True); t, (p, w, q, F) = H.compact(t, A)
        # Schoß: unterhalb der Hüfte gibt es am Körper keine durchgehende Fläche mehr, dort wird der Stoff gerade verlängert
        ring = H.border(t); low = ring[np.abs(p[ring][:, :, 1] - cutoff).max(1) < .012]; e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); dirs = {tuple(k) for k in e.tolist()}; low = np.array([k if tuple(k) in dirs else k[::-1] for k in low.tolist()]); top = np.unique(low); rows = 12; prev = {i: i for i in top.tolist()}
        for r in range(1, rows + 1):
            yy = cutoff + (hem - cutoff) * r / rows; g = q[top].copy(); g[:, 1] = yy; n = len(p); c = fall(p[top][:, 0], np.full(len(top), yy), p[top][:, 2]); p = np.concatenate([p, c]); w = np.concatenate([w, w[top]]); q = np.concatenate([q, g]); F = np.concatenate([F, F[top]]); cur = {i: n + k for k, i in enumerate(top.tolist())}
            t = np.concatenate([t, np.array([f for a, b in low.tolist() for f in ((prev[b], prev[a], cur[a]), (prev[b], cur[a], cur[b]))])]); prev = cur
        side = q[:, 2] - (zc + .006 + .02 * step(q[:, 1], 1.36, 1.5)); hole = (np.abs(q[:, 0]) - (.168 - .035 * step(q[:, 1], 1.44, 1.55))); at = [p, w, q, F, side, hole]; lab = np.zeros(len(t), int)
        t, at, lab = H.cut(t, at[5], at, labels=lab); t, at, lab = H.cut(t, at[4], at, labels=lab); p, w, q, F, side, hole = at; sl = (hole[t].mean(1) > 0) & (F[t][:, :, 0].mean(1) > .02) & (q[t][:, :, 1].mean(1) > 1.2); lab = np.where(sl, np.where(q[t][:, :, 0].mean(1) > 0, 2, 4), 0) + (side[t].mean(1) < 0)
        seams = seam_edges(p, t, lab, lambda mid, a, b: (a // 2 == b // 2) & (a >= 2) & (mid[:, 1] > np.interp(np.abs(mid[:, 0]), [.15, .2, .37], [1.43, 1.455, 1.262])))
        d = np.abs(F[:, 2] + .004); pin = np.clip(1 - np.maximum(0, d - .015) / .03, 0, 1); pin = np.where(F[:, 1] * step(F[:, 0], .3, .6) > .3, 0, pin); log('Trikot', len(p), 'Punkte')
        s = bl.cloth(p, t, body, bt, pin, frames=42, shrink=-.03, stiff=12, bend=2.5, gap=.006, mass=.2, quality=7); s, t, w, lab, seams, y, ring = refine(s, t, w, lab, seams, q[:, 1], 1, 3); parts['jersey'] = Part('jersey', s, t, w, lab, seams, y=y, ring=ring)

    # ---- Hose ----
    t2 = tri(q2); n2 = H.normals(p2, t2); arm, ta, te, tl, tc, col = B.field(p2, w2); x, y, z = p2.T
    if 'shorts' in only:
        knee = .8; inner = np.clip(-n2[:, 0] * np.sign(x), 0, 1); leg = np.clip(tl, 0, 1); s0 = p2 + n2 * (.006 + step(leg, .02, .6) * (.040 - inner * .024))[:, None]; s0 = H.smooth(s0, t2, 6); f = np.maximum.reduce([tl - knee, y - (hipy + .075), arm - .3])
        t, at = H.cut(t2, f, [s0, w2, p2, z - .002], drop=True); t, at = H.compact(t, at); t, at, lab = H.cut(t, at[3], at, labels=np.zeros(len(t), int)); t, at, lab = H.cut(t, at[2][:, 0], at, labels=lab); p, w, q, side = at; lab = (side[t].mean(1) < 0).astype(int) + 2 * (q[t][:, :, 0].mean(1) < 0); seams = seam_edges(p, t, lab); pin = step(q[:, 1], hipy + .02, hipy + .05)
        log('Hose', len(p), 'Punkte'); s = bl.cloth(p, t, body, bt, pin, frames=42, shrink=-.03, stiff=12, bend=4, gap=.005, mass=.24, quality=7); s, t, w, lab, seams, y_, ring = refine(s, t, w, lab, seams, q[:, 1], 1, 3); parts['shorts'] = Part('shorts', s, t, w, lab, seams, y=y_, ring=ring)

    if 'jersey' in only and 'shorts' in only:                            # unter dem Trikot liegt die Hose innen, sonst stößt sie durch den Stoff
        from mathutils.bvhtree import BVHTree
        s, u = parts['shorts'], parts['jersey']; tr = BVHTree.FromPolygons(u.p.tolist(), u.t.tolist()); bot = u.p[u.ring.ravel()]; bot = bot[bot[:, 1] < 1.1]
        for _ in range(4):
            mv = np.zeros(len(s.p))
            for i in np.nonzero(s.p[:, 1] > hem - .06)[0]:
                a, nn, _k, d = tr.find_nearest(s.p[i].tolist()); mv[i] = max(0, (s.p[i] - np.array(a)) @ np.array(nn) + .007)
            sg = np.stack([s.p[:, 0], s.p[:, 1] * 0, s.p[:, 2]], 1); mv = np.minimum(mv, .05) * step(s.p[:, 1], hem - .055, hem - .005); mv = np.maximum(mv, H.smooth(mv[:, None], s.t, 6)[:, 0]); s.p = s.p - unit(sg) * mv[:, None]

        # gemeinsame Knochengewichte im Überlappungsbereich: Trikotschoß und Hose bewegen sich mit den Oberschenkeln gleich
        def take(a, b):
            q = BVHTree.FromPolygons(b.p.tolist(), b.t.tolist()); r = [q.find_nearest(x) for x in a.p.tolist()]; i = np.array([x[2] for x in r]); c = np.array([list(x[0]) for x in r]); d = 1 / (np.linalg.norm(b.p[b.t[i]] - c[:, None], axis=2) + 1e-4); d /= d.sum(1, keepdims=True); return (b.w[b.t[i]] * d[..., None]).sum(1)
        k = step(u.p[:, 1], hipy + .13, hipy - .03)[:, None] * (np.abs(u.p[:, :1]) < .3); w_ = u.w * (1 - k) + take(u, s) * k; u.w = u.w * (k == 0) + H.smooth(w_, u.t, 14) * (k > 0); k = step(s.p[:, 1], hem - .07, hem + .02)[:, None]; s.w = s.w * (1 - k) + take(s, u) * k

    # ---- Stutzen: anliegend, Schienbeinschoner zeichnet sich ab. Nur links, rechts ist gespiegelt ----
    if 'sock' in only:
        c = J['footL']; front = np.clip(n2[:, 2], 0, 1); band = np.exp(-((tc - .165) / .028) ** 2); guard = step(front, .25, .7) * step(tc, .25, .33) * (1 - step(tc, .72, .8)); off = .0065 + guard * .0075 + band * .003 + .0007 * np.sin(tc * 150) * step(tc, .86, .95) * step(tc, 1.02, .97); off = off + (.0022 - off) * step(tc, .955, 1.03)      # im Schuh liegt der Strumpf glatt am Fuß
        s0 = H.smooth(p2 + n2 * off[:, None], t2, 1); t, at = H.cut(t2, np.maximum.reduce([.115 - tc, tc - 1.11, arm - .3, -x]), [s0, w2, p2], drop=True); t, at = H.compact(t, at)      # reicht bis weit in den Schuh
        cx = lambda q: np.interp(-q[:, 1], [-J['legLL'][1], -c[1]], [J['legLL'][0], c[0]]); t, at, lab = H.cut(t, at[2][:, 0] - cx(at[2]), at, labels=np.zeros(len(t), int)); p, w, q = at; lab = ((q[:, 0] - cx(q))[t].mean(1) < 0).astype(int); seams = seam_edges(p, t, lab, lambda mid, a, b: mid[:, 2] > 0); p, t, w, lab, seams, y_, ring = refine(p, t, w, lab, seams, q[:, 1], 1, 2)
        import boots; bt3 = np.concatenate([H.QUADS[:, [0, 1, 2]], H.QUADS[:, [0, 2, 3]]]); skin = boots.surface(H.smooth(v, H.QUADS, 1), bt3[(v[bt3][:, :, 1].max(1) < .30) & (v[bt3][:, :, 0].min(1) > 0)])
        for _ in range(3): k = p[:, 1] < .22; e = np.zeros(len(p)); e[k] = np.nan_to_num(np.maximum(.0024 - skin(p[k])[0], 0)); p = p + H.normals(p, t) * H.smooth(e[:, None], t, 3)      # Ferse und Knöchel zeichnen sich ab, das Glätten hatte sie verkleinert
        parts['sock'] = Part('sock', p, t, w, lab, seams, y=y_, ring=ring); log('Stutzen', len(p), 'Punkte')
    return parts


def keeper(B, log=print):
    """Lange Ärmel und Handschuhe für den Torwart, links; rechts ist gespiegelt."""
    J, v = B.J, B.v; tri = lambda q: np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); arm, ta, te, tl, tc, col = B.field(v, H.WEI); f = lambda k: k[H.QUADS].mean(1); k = (f(v[:, 0]) > .15) & (f(arm) > .4) & (f(ta) > .3); q, (p, w) = H.compact(H.QUADS[k], [v, H.WEI]); out = {}
    ax = H.unit(J['handL'] - J['armLL']); ref = H.unit(np.cross(ax, np.array([0, 0, 1.]))); oth = np.cross(ref, ax)
    def tube(name, lo, hi, off, soft, sub):
        g, (a, b) = q, (p, w)
        a = H.smooth(a, g, soft)
        for _ in range(sub): g, (a, b) = H.subdivide(g, a, b); a = H.smooth(a, g, 1); b = H.smooth(b, g, 1)
        t = tri(g); n = H.normals(a, t); _, tu, tf, *_r = B.field(a, b); a = a + n * off(tu, tf)[:, None]; t, (a, b, tu, tf) = H.cut(t, np.maximum(lo(tu, tf), hi(tu, tf)), [a, b, tu, tf], drop=True); t, (a, b, tu, tf) = H.compact(t, [a, b, tu, tf]); return a, t, b
    a, t, b = tube('long', lambda tu, tf: (.60 - tu) * .3, lambda tu, tf: (tf - 1.02) * .3, lambda tu, tf: .0085 + .004 * step(tf, .5, .1) - .002 * step(tf, .8, 1), 4, 1); c = lambda q: J['armLL'] + ax * np.clip((q - J['armLL']) @ ax, -9, 9)[:, None]; side = (a - c(a)) @ oth
    t, (a, b, side), lab = H.cut(t, side, [a, b, side], labels=np.zeros(len(t), int)); lab = (side[t].mean(1) < 0).astype(int); seams = seam_edges(a, t, lab, lambda mid, x, y: ((mid - c(mid)) @ ref) > 0); out['long'] = Part('long', a, t, b, lab, seams, y=a[:, 1], ring=H.border(t))
    a, t, b = tube('glove', lambda tu, tf: (.84 - tf) * .3, lambda tu, tf: tu * 0 - 1, lambda tu, tf: .0045 + .0030 * step(tf, 1.0, .92), 1, 1); hj, fj = J['handL'], J['fingL']; d = H.unit(fj - hj); ac = H.unit(np.cross(d, np.array([0, 1., 0]))); n = H.normals(a, t); back = np.cross(d, ac); lab = ((n[t].mean(1) @ back) > 0).astype(int)
    for _ in range(12):                                                  # Handrücken und Handfläche: Grenze glätten
        s = np.zeros(len(a)); c_ = np.zeros(len(a)); np.add.at(s, t.ravel(), np.repeat(lab, 3)); np.add.at(c_, t.ravel(), 1); lab = ((s / c_)[t].mean(1) > .5).astype(int)
    out['glove'] = Part('glove', a, t, b, lab, seam_edges(a, t, lab), y=a[:, 1], ring=H.border(t)); a, t, b = tube('tape', lambda tu, tf: (.80 - tf) * .3, lambda tu, tf: (tf - .93) * .3, lambda tu, tf: .0034 + tu * 0, 2, 1); side = (a - c(a)) @ oth; t, (a, b, side), lab = H.cut(t, side, [a, b, side], labels=np.zeros(len(t), int)); lab = (side[t].mean(1) < 0).astype(int); out['tape'] = Part('tape', a, t, b, lab, seam_edges(a, t, lab, lambda mid, x, y: ((mid - c(mid)) @ ref) > 0), y=a[:, 1], ring=H.border(t)); log('Torwartteile', len(out['long'].t), len(out['glove'].t))
    for k_ in out.values(): flat(k_)
    big = [i for i in np.unique(out['glove'].isl) if (out['glove'].isl == i).sum() < 40]; g = out['glove']; keep = ~np.isin(g.isl, big); g.t, g.uv, g.isl, g.lab = g.t[keep], g.uv[keep], g.isl[keep], g.lab[keep]; return out


def glove_paint(pos, B):
    """Handschuh: Handgelenkband und Fingerrücken abgesetzt."""
    hj, fj = B.J['handL'], B.J['fingL']; d = H.unit(fj - hj); s = (pos - hj) @ d; return step(s, -.012, -.014) * step(s, -.05, -.048) + .9 * step(np.abs((s - .02) % .022 - .011), .003, .002) * step(s, .02, .021) * step(s, .085, .084)


def flat(part):
    """Abwicklung eines Kleidungsstücks, Blick von außen, oben ist oben."""
    def refs(P):
        c = P.mean(0)
        if part.name in ('long', 'glove', 'tape'): return np.stack([-P[:, 2], P[:, 1]], 1)
        if part.name == 'sock': return np.stack([-P[:, 0], P[:, 1]], 1) * [1e-3, 1]
        if part.name == 'jersey' and abs(c[0]) > .12: return np.stack([-np.sign(c[0]) * P[:, 2], P[:, 1]], 1)
        return np.stack([P[:, 0] * (1 if c[2] > 0 else -1), P[:, 1]], 1)
    part.uv, part.isl = flatten(part.p, part.t, part.seams, refs); return part
