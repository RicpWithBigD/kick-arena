"""Ausrüstung aus dem Shop: Sportbrille, Schutzmaske, Schlauchschal, Kniebandagen, Armling, zwei Schuhmodelle, drei Frisuren.

Aufruf über art/build.ps1 gear, braucht das Ergebnis von build_player.py. Ergebnis: client/assets/gear.glb, gear.json, gear_m, gear_n (Bilder der Schuhe), scalp2 (.webp)
Alles hängt am selben Skelett wie die Spieler. Brille und Maske werden für jedes Gesicht eigens angepasst, Bandagen und Armling für jeden Körperbau: gespeichert ist jeweils nur die Verschiebung der Punkte.
Zusatz '-- schnell' überspringt Schuhe und Frisuren (zum Ausprobieren der übrigen Teile, ohne zu exportieren).
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
import human as H, bl, kit, boots, head, hair, paint as P, players, rig
from human import step, unit, BI
from mesh import M, join, near, lighter, occlusion, adder, export, webp, tri, logger, OUT
from mathutils.bvhtree import BVHTree
from PIL import Image

log = logger('log_gear.txt'); B = H.Body(players.BODY); J = B.J; BT = tri(H.QUADS); core = np.load(os.path.join(H.ROOT, 'build', 'core.npz'))
ONES = lambda n, b: np.eye(len(H.BONES))[np.full(n, BI[b])]; FLAT = lambda t: np.zeros((len(t), 3, 2)); DEG = np.pi / 180
# Kennzahl je Punkt, der Shader (gearShader in client/figure.js) macht daraus Stoff und Farbe
SHELL, SHELL2, CLOTH, CLOTH2, WEAVE = 0, 1, 2, 3, 4
def piece(p, t, zone, w=None, n=None): m = M(p, t, FLAT(t), ONES(len(p), 'head') if w is None else w, n); m.zone = np.broadcast_to(zone, len(p)).astype(float); return m
def merge(l): m = join(l); m.zone = np.concatenate([x.zone for x in l]); return m
def lod(m, keys, count):
    """Weniger Dreiecke; die Formen und Kennzahlen wandern mit."""
    if len(m.t) <= count: return m, keys
    q = lighter(m, count); i, b = near(m.p, m.t, q.p); at = lambda a: (a[m.t[i]] * b[..., None]).sum(1); r = q.p - at(m.p); q.zone = at(m.zone[:, None])[:, 0]; return q, {k: at(p) + r for k, p in keys.items()}

# ---------- Gesichter vermessen ----------
verts = [head.morph(B, c['shape']) for c in players.FACES]; NAMES = [c['name'] for c in players.FACES]
class Face:
    """Abstand der Oberfläche von einer senkrechten Achse im Kopf. a: Winkel (0 = vorn), v: Höhe über dem Auge."""
    def __init__(s, v):
        p, t, _u, _w, _l = head.mesh(B, v); k = p[t][:, :, 1].min(1) > J['neck'][1] - .02; s.tr = BVHTree.FromPolygons(p.tolist(), t[k].tolist()); e = head.marks(v)['eye']; s.ey, s.ex = e[1], e[0]; s.c = np.array([0, e[2] - .085]); s.eye = np.arctan2(e[0], .085)
    def r(s, a, v):
        a, v = np.broadcast_arrays(np.asarray(a, float), np.asarray(v, float)); out = np.zeros(a.size)
        for i, (x, y) in enumerate(zip(a.ravel(), v.ravel())): d = np.array([np.sin(x), 0, np.cos(x)]); h, *_ = s.tr.ray_cast((d * .4 + [0, s.ey + y, s.c[1]]).tolist(), (-d).tolist()); out[i] = .4 - np.linalg.norm(np.array(h) - d * .4 - [0, s.ey + y, s.c[1]]) * 1 if h is not None else np.nan
        k = np.isnan(out); out[k] = np.interp(np.nonzero(k)[0], np.nonzero(~k)[0], out[~k]) if k.any() else out[k]; return out.reshape(a.shape)
    def at(s, a, v, r): return np.stack(np.broadcast_arrays(np.sin(a) * r, s.ey + v, s.c[1] + np.cos(a) * r), -1)
F = [Face(v) for v in verts]; log('Gesichter vermessen')
def blur(x, s, axis=0, wrap=False):
    n = int(s * 3) + 1; g = np.exp(-(np.arange(-n, n + 1) / s) ** 2 / 2); g /= g.sum(); x = np.moveaxis(x, axis, 0); q = np.concatenate([x[-n:], x, x[:n]]) if wrap else np.concatenate([np.repeat(x[:1], n, 0), x, np.repeat(x[-1:], n, 0)]); return np.moveaxis(sum(q[i:i + len(x)] * w for i, w in enumerate(g)), 0, axis)
def widest(x, n, axis=0, wrap=False): x = np.moveaxis(x, axis, 0); i = np.arange(len(x)); return np.moveaxis(np.max([x[(i + k) % len(x) if wrap else np.clip(i + k, 0, len(x) - 1)] for k in range(-n, n + 1)], 0), 0, axis)
def above(low, smooth, rounds=4):
    """Glatte Fläche, die nirgends unter low liegt."""
    x = smooth(low)
    for _ in range(rounds): x = x + smooth(np.maximum(low - x, 0) * 1.6)
    return x + np.maximum(low - x, 0)

def sweep(path, nor, prof, closed=False):
    """Querschnitt prof (quer, nach außen) entlang eines Wegs. nor: Richtung nach außen."""
    tan = unit(np.roll(path, -1, 0) - np.roll(path, 1, 0)) if closed else unit(np.gradient(path, axis=0)); nor = unit(nor - tan * (nor * tan).sum(1, keepdims=True)); sd = np.cross(tan, nor); prof = np.asarray(prof, float); prof = np.broadcast_to(prof, (len(path), *prof.shape[-2:])); m = prof.shape[1]; n = len(path)
    p = (path[:, None] + sd[:, None] * prof[..., :1] + nor[:, None] * prof[..., 1:]).reshape(-1, 3); q = [(i * m + j, i * m + (j + 1) % m, (i + 1) % n * m + (j + 1) % m, (i + 1) % n * m + j) for i in range(n if closed else n - 1) for j in range(m)]; t = np.array([x for a, b, c, d in q for x in ((a, b, c), (a, c, d))])
    if not closed: t = np.concatenate([t, [[0, j + 1, j] for j in range(1, m - 1)], [[(n - 1) * m, (n - 1) * m + j, (n - 1) * m + j + 1] for j in range(1, m - 1)]])
    nn = H.normals(p, t); c = np.repeat(path, m, 0); return (p, t) if ((p - c) * nn).sum() > 0 else (p, t[:, ::-1])
RING = lambda w, h, m=8, e=.7: np.stack([np.sign(np.cos(x)) * np.abs(np.cos(x)) ** e * w for x in [np.arange(m) / m * 2 * np.pi + np.pi / m]] + [np.sign(np.sin(x)) * np.abs(np.sin(x)) ** e * h for x in [np.arange(m) / m * 2 * np.pi + np.pi / m]], 1)
def strap(f, a0, v0, n=44):
    """Halteband: steigt über die Ohren und läuft um den Hinterkopf."""
    a = np.linspace(a0, 360 * DEG - a0, n); d = np.minimum(a, 2 * np.pi - a) / DEG; v = np.interp(d, [a0 / DEG, 86, 100, 130, 180], [v0, .031, .034, .032, .024]); v = blur(v, 1.2); r = f.r(a, v); r = above(r + np.interp(d, [a0 / DEG, 84, 110, 180], [.0035, .0045, .0080, .0085]), lambda x: blur(x, 1.6)); path = f.at(a, v, r); nor = np.stack([np.sin(a), 0 * a, np.cos(a)], 1); return sweep(path, nor, [(-.0085, -.0008), (.0085, -.0008), (.0080, .0010), (-.0080, .0010)])

# ---------- Sportbrille: zwei große Gläser, Steg, Bügel, Band ----------
A = np.linspace(-95, 95, 191) * DEG
def goggles(f):
    k = f.eye / F[0].eye; r = np.stack([f.r(A, v) for v in np.linspace(-.019, .019, 9)], 1); mid = np.stack([f.r(A, v) for v in (.002, .006, .010, .014)], 1); d = np.abs(A) / DEG; low = np.where(d < 9, mid.max(1), r.max(1)) + np.interp(d, [0, 9, 14, 40, 62, 95], [.0050, .0060, .0085, .0085, .0050, .0045]); C = above(low, lambda x: blur(x, 7)); wrap = lambda a, v: np.interp(a, A, C) + .10 * v; S = lambda a, v: f.at(a, v, wrap(a, v)); out, glass = [], []
    for s in (1, -1):
        x = np.arange(40) / 40 * 2 * np.pi; c, q = np.cos(x), np.sin(x); e = 2 / 2.7; u = np.sign(c) * np.abs(c) ** e; w = np.sign(q) * np.abs(q) ** e; ac = (22.6 + 17.4 * u) * k * DEG; vc = .0005 + .0178 * w * (1 + .10 * u) + .0026 * u - .0030 * np.clip(-u, 0, 1) * np.clip(-w, 0, 1) * -1; a = ac * s; path = S(a, vc); nor = np.stack([np.sin(a), 0 * a, np.cos(a)], 1); g = sweep(path, nor, RING(.0021, .0030), True); out.append(piece(*g, SHELL))
        rows = [S(s * (22.6 * k * DEG + (ac - 22.6 * k * DEG) * h), .0010 + (vc - .0010) * h) + nor * .0006 for h in (.999, .7, .4)] + [S(np.array([s * 22.6 * k * DEG]), np.array([.0010])) + [[0, 0, .0006]]]; p = np.concatenate(rows); t = [z for i in range(2) for j in range(40) for z in ((i * 40 + j, i * 40 + (j + 1) % 40, (i + 1) * 40 + (j + 1) % 40), (i * 40 + j, (i + 1) * 40 + (j + 1) % 40, (i + 1) * 40 + j))] + [(80 + j, 80 + (j + 1) % 40, 120) for j in range(40)]; t = np.array(t); t = t if (H.normals(p, t)[:, 2]).sum() > 0 else t[:, ::-1]; glass.append(piece(p, t, SHELL))
        b = np.linspace(39.6 * k, 84, 12) * DEG; vb = np.interp(b / DEG, [39.6 * k, 52, 84], [.0050, .0085, .0300]); vb = blur(vb, 1.1); rb = above(f.r(b, vb) + .0042, lambda x: blur(x, 1.5)); rb = rb + (wrap(b, vb) - rb) * step(b / DEG, 58, 41); g = sweep(f.at(b * s, vb, rb), np.stack([np.sin(b * s), 0 * b, np.cos(b * s)], 1), np.stack([RING(h, .0017, 6) for h in np.interp(np.arange(12), [0, 3, 11], [.0072, .0052, .0085])])); m = piece(*g, SHELL); m.zone = np.where(np.repeat(np.arange(12), 6) > 7, SHELL2, SHELL).astype(float); out.append(m)
    b = np.linspace(-6.4, 6.4, 9) * k * DEG; vb = .0085 + .0030 * np.cos(b / b[-1] * np.pi / 2); g = sweep(f.at(b, vb, wrap(b, vb)), np.stack([np.sin(b), 0 * b, np.cos(b)], 1), RING(.0026, .0026, 6)); out.append(piece(*g, SHELL2)); out.append(piece(*strap(f, 81 * DEG, .0290), CLOTH)); return merge(out), merge(glass)

# ---------- Schutzmaske: folgt dem Gesicht mit 3 mm Abstand, Öffnungen für die Augen ----------
GA, GV = np.linspace(-78, 78, 157) * DEG, np.linspace(-.052, .046, 50)
def field_mask():
    a, v = np.meshgrid(GA, GV, indexing='ij'); d = np.abs(a) / DEG; x = np.linspace(0, 80, 161); soft_ = lambda p, q: np.interp(d, x, blur(np.interp(x, p, q), 5)); top = soft_([0, 12, 28, 48, 62, 74, 80], [.0300, .0330, .0345, .0290, .0190, .0140, .0140]); bot = soft_([0, 7, 12, 22, 38, 52, 64, 74, 80], [-.0230, -.0240, -.0285, -.0420, -.0430, -.0320, -.0130, -.0030, -.0030]); m = .0017
    hole = lambda c, h: (((np.abs(d - c) / h[0]) ** 2.5 + (np.abs(v - .0005 - .0002 * (d - c)) / h[1]) ** 2.5) ** (1 / 2.5) - 1) * h[1]; return np.maximum.reduce([v - top, bot - v, (d - 74) * m, -hole(20.6, (14.5, .0150))])
def mask(f):
    k = f.eye / F[0].eye; a, v = np.meshgrid(GA, GV, indexing='ij'); r = f.r(a * (1 + (k - 1) * step(np.abs(a) / DEG, 60, 30)), v); sm = lambda x: blur(blur(x, 4.5), 2.6, 1); return above(widest(widest(r, 1), 1, 1) + .0032, sm), a * (1 + (k - 1) * step(np.abs(a) / DEG, 60, 30)), v
def shells():
    n, m = len(GA), len(GV); ix = np.arange(n * m).reshape(n, m); q = np.stack([ix[:-1, :-1], ix[1:, :-1], ix[1:, 1:], ix[:-1, 1:]], -1).reshape(-1, 4); t = tri(q); P_ = []
    for f in F: r, a, v = mask(f); P_.append(f.at(a, v, r).reshape(-1, 3))
    a, v = np.meshgrid(GA, GV, indexing='ij'); t, at = H.cut(t, field_mask().ravel(), [*P_, np.stack([a, v], -1).reshape(-1, 2)], drop=True); t, at = H.compact(t, at); *P_, U = at; t = t if (H.normals(P_[0], t)[:, 2]).sum() > 0 else t[:, ::-1]; ring = H.border(t); out = []
    for f, p in zip(F, P_):
        nn = H.normals(p, t); idx, inv = np.unique(ring, return_inverse=True); inv = inv.reshape(ring.shape); o = p[idx]; i = o - nn[idx] * .0030; b = np.concatenate([o + nn[idx] * .0002, i]); k = len(idx); e = np.concatenate([[(x, y, y + k), (x, y + k, x + k)] for x, y in inv]); mid = p[t].mean(1); fn = np.cross(b[e[:, 1]] - b[e[:, 0]], b[e[:, 2]] - b[e[:, 0]])
        out.append((p, t, b, e, U, nn, idx))
    p, t, b, e, U, nn, idx = out[0]; fn = np.cross(b[e[:, 1]] - b[e[:, 0]], b[e[:, 2]] - b[e[:, 0]]); own = {tuple(sorted(x)): i for i, tr in enumerate(t.tolist()) for x in ((tr[0], tr[1]), (tr[1], tr[2]), (tr[2], tr[0]))}; inn = np.array([p[t[own[tuple(sorted(x))]]].mean(0) for x in ring.tolist()]); away = np.repeat(p[ring].mean(1) - inn, 2, 0); flip = (fn * away).sum(1) < 0; e = np.where(flip[:, None], e[:, ::-1], e); res = []
    for f, (p, _t, b, _e, U, nn, idx) in zip(F, out): res.append(merge([piece(p, t, WEAVE, n=nn), piece(b, e, SHELL2), piece(*strap(f, 71 * DEG, .0060), CLOTH)]))
    return res

# ---------- Schlauchschal ----------
def snood(n=72, R=18):
    f = F[0]; body = np.concatenate([B.v, core['jp']]); t = np.concatenate([BT, core['jt'] + len(B.v)]); k = (np.abs(body[t][:, :, 0]).max(1) < .19) & (body[t][:, :, 1].min(1) > 1.36); tr = BVHTree.FromPolygons(body.tolist(), t[k].tolist()); a = np.arange(n) / n * 2 * np.pi; fr = (1 + np.cos(a)) / 2; up = f.ey - .092 - .046 * fr ** 1.4; dn = f.ey - .176 - .040 * fr; ax = np.array([0, 0, J['neck'][2] + .006]); rows = []
    for j in range(R + 1):
        u = j / R; y = dn + (up - dn) * u; r = np.zeros(n)
        for i in range(n): d = np.array([np.sin(a[i]), 0, np.cos(a[i])]); o = ax + [0, y[i], 0]; h, *_ = tr.ray_cast((o + d * .118).tolist(), (-d).tolist()); r[i] = np.linalg.norm((np.array(h) - o)[[0, 2]]) if h is not None else .07
        rows.append(r)
    r = np.array(rows); r = np.minimum(r, np.median(r, 0) * 1.35 + .010); r = above(widest(r, 2, 1, True) + .0050, lambda x: blur(blur(x, 3, 1, True), 1.4)); u = np.linspace(0, 1, R + 1)[:, None]; r = r + .0085 * np.sin(np.pi * u) ** .7; y = dn + (up - dn) * u; an = np.broadcast_to(a, r.shape); wave = lambda p, q, s: P.noise(np.cos(an) * p + 20 + s, np.sin(an) * p + y * q + 20); r = r + (.0060 * (wave(1.6, 34, 3) - .5) + .0036 * np.sin(y * 330 + 5 * wave(1.2, 9, 8) + 2 * np.sin(an * 2))) * np.sin(np.pi * u) ** .5
    lip = [(r[0] - .0045, y[0] + .004), *[(q, h) for q, h in zip(r, y)], (r[-1] - .0030, y[-1] + .0016), (r[-1] - .0065, y[-1] - .0010), (r[-1] - .0085, y[-1] - .0110)]; p = np.array([np.stack([np.sin(a) * q, h, ax[2] + np.cos(a) * q], 1) for q, h in lip]); m = len(p); t = np.array([x for i in range(m - 1) for j in range(n) for x in ((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n), (i * n + j, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))]); p = p.reshape(-1, 3); g = np.repeat(np.clip((np.arange(m) - 1) / R, 0, 1), n)
    w = ONES(len(p), 'neck') * (.35 + .55 * step(g, .1, .7))[:, None]; w += ONES(len(p), 'head') * (.22 * step(g, .55, 1))[:, None]; w[:, BI['chest']] += 1 - w.sum(1); nn = H.normals(p, t); t = t if (nn * (p - ax * [0, 0, 1] - p * [0, 1, 0])).sum() > 0 else t[:, ::-1]; z = np.where(np.abs(g - .93) < .045, CLOTH2, CLOTH); return piece(p, t, z, w / w.sum(1, keepdims=True))

# ---------- Kniebandage und Armling: aus der Haut geschnitten ----------
arm, ta, te, tl, tc, col = B.field(B.v, H.WEI); fq = lambda k: k[H.QUADS].mean(1); left = fq(B.v[:, 0]) > 0
def skin(k, lo, off, zone, sub=2, soft_=2):
    q, (p, w) = H.compact(H.QUADS[k], [B.v, H.WEI])
    for _ in range(sub): q, (p, w) = H.subdivide(q, p, w); p = H.smooth(p, q, 1); w = H.smooth(w, q, 1)
    p = H.smooth(p, q, soft_); t = tri(q); F_ = np.stack(B.field(p, w), 1); n = H.normals(p, t); p = p + n * off(F_, p, n)[:, None]; t, (p, w, F_, n) = H.cut(t, lo(F_), [p, w, F_, n], drop=True); t, (p, w, F_, n) = H.compact(t, [p, w, F_, n]); return piece(p, t, zone(F_, p, n), w)
kn = J['legLL']; pad = lambda p, n: np.hypot((p[:, 0] - kn[0]) / .036, (p[:, 1] - kn[1] + .004) / .050) + 3 * step(p[:, 2] - kn[2], .015, -.015); two = lambda x: CLOTH + np.clip(.5 + x, 0, 1)      # x > 0: Zweitfarbe; stetig, damit die Grenze auch im leichten Netz glatt bleibt
knee = skin(left & (fq(arm) < .3) & (fq(tl) > .60) & (fq(tc) < .24), lambda f: np.maximum(.735 - f[:, 3], f[:, 4] - .150), lambda f, p, n: .0040 + .0030 * step(pad(p, n), 1.0, .80) + .0010 * step(np.abs(f[:, 3] - .755), .018, .012), lambda f, p, n: two(np.maximum((.97 - pad(p, n)) * 1.2, (.011 - np.abs(f[:, 3] - .755)) * 25)))
sleeve = skin(left & (fq(arm) > .5) & (fq(ta) > .45) & (fq(te) < 1.1), lambda f: np.where(f[:, 1] < .9, .60 - f[:, 1], np.maximum(f[:, 2] - .955, -9)), lambda f, p, n: .0042 + .0006 * step(f[:, 2], .90, .93), lambda f, p, n: two((f[:, 2] - .895) * 14))
def shift(shape):
    C = H.Body(shape); d = C.v - B.v - H.WEI @ np.array([C.J[b] - J[b] for b in H.BONES]); x, y, z = B.v.T; keep = step(y, .12, .24) * (1 - step(te, .82, 1.0) * (arm > .5)) * (1 - step(y, 1.43, 1.53) * step(np.abs(x), .17, .11)); return H.smooth(d * keep[:, None], H.QUADS, 5)      # wie in build_player.py
SHIFT = {n: shift(s) for n, s in players.BUILDS[1:]}
def builds(m): i, b = near(B.v, BT, m.p); return {n: m.p + H.smooth((d[BT[i]] * b[..., None]).sum(1), m.t, 3) for n, d in SHIFT.items()}

gog = [goggles(f) for f in F]; log('Brille', len(gog[0][0].t), len(gog[0][1].t)); mk = shells(); log('Maske', len(mk[0].t)); sc = snood(); log('Schal', len(sc.t), 'Knie', len(knee.t), 'Armling', len(sleeve.t))
faces = lambda l: {n: m.p for n, m in list(zip(NAMES, l))[1:]}; items = {'brille': (gog[0][0], faces([g[0] for g in gog]), (2600, 700)), 'glas': (gog[0][1], faces([g[1] for g in gog]), (400, 160)), 'maske': (mk[0], faces(mk), (3000, 800)), 'schal': (sc, {}, (2600, 700)), 'knie': (knee, builds(knee), (1500, 400)), 'armling': (sleeve, builds(sleeve), (2200, 500))}
hp, ht, *_ = head.mesh(B, verts[0]); around = {'kopf': piece(hp, ht, 0), 'rumpf': piece(B.v - H.normals(B.v, BT) * .004, BT[(B.v[BT][:, :, 1].max(1) < J['neck'][1] - .03)], 0), 'trikot': piece(core['jp'], core['jt'], 0)}
for n in ('brille', 'maske', 'schal', 'knie', 'armling'): occlusion({n: items[n][0], **around}, skip=tuple(around), dist=.12); items[n][0].ao = np.maximum(items[n][0].ao, .35)
log('Verschattung')

# ---------- Schuhe mit eigenem Bild ----------
QUICK = 'schnell' in sys.argv; meta = {'boots': list(boots.EXTRA), 'styles': list(hair.EXTRA)}; first = len(boots.MODELS); SHOES = [f'boot{first + i}' for i in range(len(boots.EXTRA))]; SIZE = 1024; styles = []
if not QUICK:
    q = kit.build(B, log, only=('sock',))['sock']; sk = M(q.p, q.t, FLAT(q.t), q.w); gap = boots.surface(sk.p, sk.t)
    def sock(x): s = x.shape[:-1]; d, n = gap(x); i, b = near(sk.p, sk.t, x.reshape(-1, 3)); return d, n, (sk.w[sk.t[i]] * b[..., None]).sum(1).reshape(*s, -1)
    shoes = {n: boots.build(B, log, model=m, sock=sock) for n, m in zip(SHOES, boots.EXTRA.values())}; hi = {n: M(b['p'], b['t'], b['uv'].copy(), b['w'], b['n']) for n, b in shoes.items()}; isl = [(n, i, shoes[n]['lab'] == i) for n in SHOES for i in np.unique(shoes[n]['lab'])]; A_, placed = bl.pack([hi[n].uv[s] for n, i, s in isl]); meta['atlas'] = round(A_, 4); log('Bild %.2f m breit' % A_)
    for (n, i, s), r in zip(isl, placed):
        m = hi[n]; pos = np.stack([r[..., 0], 1 - r[..., 1]], -1); a, b = m.uv[s][0, 0].copy(), pos[0, 0].copy()
        for l in shoes[n]['lods']: k = l['lab'] == i; l.setdefault('at', np.zeros_like(l['uv']))[k] = (l['uv'][k] - a) * [1 / A_, -1 / A_] + b
        m.uv[s] = pos
    for n in SHOES: st = {n: hi[n], 'sock': sk, 'andere': hi[n].mirror()}; occlusion(st, skip=('sock', 'andere')); hi[n].ao = np.where(hi[n].p[:, 1] > .045, np.maximum(hi[n].ao, .62), hi[n].ao)
    LO = {n: [M(l['p'], l['t'], l['at'], l['w'], l['n']) for l in shoes[n]['lods']] for n in SHOES}; low, big = join([LO[n][0] for n in SHOES]), join([hi[n] for n in SHOES]); tl_, bl_ = P.raster(low.uv, (SIZE, SIZE)); th, bh = P.raster(big.uv, (SIZE, SIZE)); ok = (tl_ >= 0) & (th >= 0); N = P.tangent(unit(P.at(low.n, tl_, bl_, low.t)), low.p[low.t], low.uv, tl_, bl_, unit(P.at(big.n, th, bh, big.t))); N[~ok] = [0, 0, 1]; ao = .22 + .78 * P.at(big.ao, th, bh, big.t); G, L = np.zeros((SIZE, SIZE)), np.zeros((SIZE, SIZE)); o = 0
    for n in SHOES: b = shoes[n]; k = (th >= o) & (th < o + len(b['t'])); lc = P.at(b['loc'], np.where(k, th - o, 0), bh, b['t']); pt = np.where(k, b['lab'][np.clip(th - o, 0, len(b['lab']) - 1)], 0); ac, li = boots.paint(lc, b['Z'], pt, b['model']); G += k * ac; L += k * li; o += len(b['t'])
    webp('gear_m', P.spread(np.stack([np.clip(ao, 0, 1), np.clip(G, 0, 1), np.clip(L, 0, 1)], -1), th >= 0, 8), 86); webp('gear_n', P.spread(N, ok, 8) * .5 + .5, 88); log('Schuhbilder')

    # ---------- Frisuren ----------
    sheet = np.zeros((256, 1024, 3)); ey = head.marks(B.v)['eye'][1]
    for i, (n, st) in enumerate(hair.EXTRA.items()):
        sheet[:, i * 256:i * 256 + 256] = np.stack([(s := head.scalp(B, st)), np.maximum(s, head.scalp(B, st, shaved=True)), s], -1); g = hair.groom(B, n, log)      # Grün minus Rot = einrasiertes Muster
        def mk_(q):
            m = M(q[0], q[1], q[2], ONES(len(q[0]), 'head'), *q[3:])
            if st.get('hang'): k = .75 * step(m.p[:, 1], ey - .045, ey - .150)[:, None]; m.w = m.w * (1 - k) + ONES(len(m.p), 'neck') * k
            return m
        if g is None: styles.append(None); continue
        cap = lambda qs, c: [lighter(mk_(q), c) if a == 0 else mk_(q) for a, q in enumerate(qs)]; styles.append([join(cap(g[0], 1500)), join(cap(g[1], 700)), lighter(join([mk_(q) for q in g[2]]), 460)]); log(n, [len(x.t) for x in styles[-1]])
    Image.fromarray((sheet * 255 + .5).astype('u1')).save(os.path.join(OUT, 'scalp2.webp'), quality=92, method=6)

# ---------- Export ----------
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.scene.render.fps = 30; ar = rig.armature(B); add, meta['tris'] = adder(ar)
for n, (m, keys, counts) in items.items():
    for k, c in enumerate(counts):
        q, ks = lod(m, keys, c); q.loose = 1 - q.zone / 8
        if n == 'knie': a, b = q, q.mirror(); q2 = join([a, b]); ks = {x: np.concatenate([p, p * [-1, 1, 1]]) for x, p in ks.items()}; q = q2
        add(f'{n}_{k}', q, 'Kit', None, ks or None)
if not QUICK:
    for n in SHOES:
        for k in range(2): lv = shoes[n]['lods'][k]; m = LO[n][k]; add(f'{n}_{k}', join([m, m.mirror()]), 'Kit', [lv['reg'], lv['reg']])
    for i, s in enumerate(styles):
        if s: [add(f'hair{len(hair.STYLES) + i}_{k}', s[k], 'Hair') for k in range(3)]
    export('gear', meta)
else: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(H.ROOT, 'build', 'gear.blend'))
log('fertig', os.path.getsize(os.path.join(OUT, 'gear.glb')) // 1024 if not QUICK else '-', 'KB', meta['tris'])
