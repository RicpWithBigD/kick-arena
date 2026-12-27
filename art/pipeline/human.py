"""Grundkörper: MakeHuman-Daten (CC0) lesen, formen, Gelenke und Gewichte bestimmen.

Reine Rechnung mit numpy, ohne Blender. Achsen wie im Spiel: x links, y oben, z nach vorn, Meter.
"""
import json, os, sys
import numpy as np

try:                                                              # Pillow liegt neben Blender (art/setup.ps1), nicht in dessen Programmordner
    import bpy; sys.path.append(os.path.normpath(os.path.join(os.path.dirname(bpy.app.binary_path), '..', 'python-zusatz')))
except ImportError: pass

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
SRC = os.path.join(ROOT, 'source', 'human')
HEIGHT = 1.83
SIDE = ['clav', 'armU', 'armL', 'hand', 'fing', 'legU', 'legL', 'foot', 'toe']
BONES = ['hips', 'spine', 'chest', 'neck', 'head'] + [b + s for s in 'LR' for b in SIDE]
PARENT = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck'}
for _s in 'LR':
    PARENT.update({'clav' + _s: 'chest', 'armU' + _s: 'clav' + _s, 'armL' + _s: 'armU' + _s, 'hand' + _s: 'armL' + _s, 'fing' + _s: 'hand' + _s,
                   'legU' + _s: 'hips', 'legL' + _s: 'legU' + _s, 'foot' + _s: 'legL' + _s, 'toe' + _s: 'foot' + _s})
BI = {b: i for i, b in enumerate(BONES)}
src = lambda n: os.path.join(SRC, n)
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
step = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


# ---------- Dateien ----------
def read_obj(path):
    v, vt, faces, groups, g = [], [], [], {}, ''
    for line in open(path, encoding='utf8'):
        p = line.split()
        if not p: continue
        if p[0] == 'v': v.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': vt.append([float(x) for x in p[1:3]])
        elif p[0] == 'g': g = p[1]
        elif p[0] == 'f':
            faces.append([(int(a.split('/')[0]) - 1, int(a.split('/')[1]) - 1 if '/' in a and a.split('/')[1] else 0) for a in p[1:]]); groups.setdefault(g, []).append(len(faces) - 1)
    return np.array(v), np.array(vt), faces, groups


def target(v, name, w):
    for line in open(src(name + '.target'), encoding='utf8'):
        if line[0] == '#' or not line.strip(): continue
        i, x, y, z = line.split(); v[int(i)] += w * np.array([float(x), float(y), float(z)])


def fit(name, base):
    """Augen, Brauen und Wimpern an den geformten Kopf anpassen (mhclo-Format)."""
    rows, scale, on = [], np.ones(3), False
    for line in open(src(name + '.mhclo'), encoding='utf8'):
        p = line.split()
        if not p or p[0][0] == '#':
            if on and rows and not p: on = False
            continue
        if p[0] in ('x_scale', 'y_scale', 'z_scale'):
            k = 'xyz'.index(p[0][0]); scale[k] = abs(base[int(p[1])][k] - base[int(p[2])][k]) / float(p[3])
        elif p[0] == 'verts': on = True
        elif on:
            try: f = [float(x) for x in p]
            except ValueError:
                if rows: on = False
                continue
            rows.append(base[int(f[0])] if len(f) == 1 else sum(base[int(f[i])] * f[3 + i] for i in range(3)) + np.array(f[6:9]) * scale)
    _, vt, faces, _ = read_obj(src(name + '.obj'))
    return np.array(rows), vt, faces


# ---------- Netze ----------
def fan(faces): return [(q[0], q[i], q[i + 1]) for q in faces for i in range(1, len(q) - 1)]


def normals(p, t):
    n = np.zeros_like(p); f = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    for k in range(3): np.add.at(n, t[:, k], f)
    return unit(n)


def edges_of(t):
    m = t.shape[1]; e = np.concatenate([t[:, [i, (i + 1) % m]] for i in range(m)]); return np.unique(np.sort(e, 1), axis=0)


def smooth(p, t, n, amount=0.5, keep=None):
    e = edges_of(t); e = np.concatenate([e, e[:, ::-1]]); cnt = np.bincount(e[:, 0], minlength=len(p)).reshape(-1, *[1] * (p.ndim - 1))
    for _ in range(n):
        s = np.zeros_like(p); np.add.at(s, e[:, 0], p[e[:, 1]]); q = np.where(cnt > 0, p + amount * (s / np.maximum(cnt, 1) - p), p); p = q if keep is None else np.where(keep.reshape(cnt.shape), p, q)
    return p


def subdivide(quads, *attrs):
    """Jedes Viereck in vier teilen, Eigenschaften werden gemittelt."""
    n = len(attrs[0]); m = len(quads); e = np.sort(np.stack([quads, np.roll(quads, -1, 1)], -1), -1).reshape(-1, 2); u, inv = np.unique(e, axis=0, return_inverse=True); inv = inv.reshape(m, 4) + n; c = np.arange(m) + n + len(u)
    new = np.concatenate([np.stack([quads[:, i], inv[:, i], c, inv[:, i - 1]], 1) for i in range(4)])
    return new, [np.concatenate([a, a[u].mean(1), a[quads].mean(1)]) for a in attrs]


def cut(tri, f, attrs, drop=False, labels=None):
    """Schneidet Dreiecke sauber an f = 0. drop: nur f < 0 behalten."""
    done, extra, out, lab = {}, [[] for _ in attrs], [], []; n = len(attrs[0]); f = np.where(np.abs(f) < 1e-7, -1e-7, f)
    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in done:
            t = f[k[0]] / (f[k[0]] - f[k[1]])
            for x, o in zip(attrs, extra): o.append(x[k[0]] * (1 - t) + x[k[1]] * t)
            done[k] = n + len(extra[0]) - 1
        return done[k]
    neg = f[tri] < 0; c = neg.sum(1)
    for i, t in enumerate(tri):
        l = labels[i] if labels is not None else 0
        if c[i] in (0, 3):
            if c[i] == 3 or not drop: out.append(tuple(t)); lab.append(l)
            continue
        k = int(np.argmax(neg[i])) if c[i] == 1 else int(np.argmin(neg[i])); a, b, d = t[k], t[(k + 1) % 3], t[(k + 2) % 3]; e, g = mid(a, b), mid(a, d)
        one, two = [(a, e, g)], [(e, b, d), (e, d, g)]
        for s, tr in ((c[i] == 1, one), (c[i] == 2, two)):
            if s or not drop: out += tr; lab += [l] * len(tr)
    r = np.array(out), [np.concatenate([a, np.array(o)]) if o else a for a, o in zip(attrs, extra)]
    return r + (np.array(lab),) if labels is not None else r


def compact(tri, attrs):
    used, inv = np.unique(tri, return_inverse=True); return inv.reshape(tri.shape), [a[used] for a in attrs]


def border(tri):
    """Offene Kanten eines Netzes."""
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]); u, c = np.unique(np.sort(e, 1), axis=0, return_counts=True); return u[c == 1]


# ---------- Drehungen ----------
def rot_between(a, b):
    a, b = unit(a), unit(b); v = np.cross(a, b); c = a @ b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)


def axis_rot(p, origin, axis, ang):
    d = p - origin; c, s = np.cos(ang), np.sin(ang); return origin + d * c + np.cross(axis, d) * s + axis * (d @ axis)[:, None] * (1 - c)


# ---------- Körper ----------
def bone_of(n):
    s = n[-1] if n[-2:] in ('.L', '.R') else ''
    if n.startswith(('root', 'pelvis', 'spine05')): return [('hips', 1)]
    if n.startswith(('spine04', 'spine03')): return [('spine', 1)]
    if n.startswith('shoulder01'): return [('clav' + s, .6), ('armU' + s, .4)]
    if n.startswith('clavicle'): return [('clav' + s, .55), ('chest', .45)]
    if n.startswith(('spine02', 'spine01', 'breast')): return [('chest', 1)]
    if n.startswith('neck'): return [('neck', 1)]
    if n.startswith('upperarm'): return [('armU' + s, 1)]
    if n.startswith('lowerarm'): return [('armL' + s, 1)]
    if n.startswith(('wrist', 'metacarpal', 'finger1')): return [('hand' + s, 1)]
    if n.startswith('finger'): return [('fing' + s, 1)]
    if n.startswith('upperleg'): return [('legU' + s, 1)]
    if n.startswith('lowerleg'): return [('legL' + s, 1)]
    if n.startswith('foot'): return [('foot' + s, 1)]
    if n.startswith('toe'): return [('toe' + s, 1)]
    return [('head', 1)]


BASE, VT, FACES, GROUPS = read_obj(src('base.obj'))
RAW_W = json.load(open(src('default_weights.mhw'), encoding='utf8'))['weights']
WEI = np.zeros((len(BASE), len(BONES)))
for _b, _rows in RAW_W.items():
    for _i, _w in _rows:
        for _n, _k in bone_of(_b): WEI[int(_i), BI[_n]] += _w * _k
WEI /= np.maximum(WEI.sum(1, keepdims=True), 1e-9)
BODY = [FACES[f] for f in GROUPS['body']]
QUADS = np.array([[c[0] for c in q] for q in BODY])
USED = np.unique(QUADS)
JV = {k[6:]: sorted({c[0] for f in fs for c in FACES[f]}) for k, fs in GROUPS.items() if k.startswith('joint-')}
JOINT = {'hips': ['pelvis'], 'spine': ['spine-3'], 'chest': ['spine-2'], 'neck': ['neck'], 'head': ['head']}
for _s, _S in (('l', 'L'), ('r', 'R')):
    JOINT.update({'clav' + _S: [_s + '-clavicle'], 'armU' + _S: [_s + '-shoulder'], 'armL' + _S: [_s + '-elbow'], 'hand' + _S: [_s + '-hand'], 'fing' + _S: [f'{_s}-finger-{i}-1' for i in (2, 3, 4, 5)],
                  'legU' + _S: [_s + '-upper-leg'], 'legL' + _S: [_s + '-knee'], 'foot' + _S: [_s + '-ankle'], 'toe' + _S: [_s + '-toe-1-1', _s + '-toe-3-1']})


class Body:
    """Geformter Körper in Ruhehaltung (A-Haltung), Füße auf y = 0."""

    def __init__(self, shape, fingers=.85, lift=.0135):
        v = BASE.copy()
        for t, w in shape.items():
            for n in ([t] if t[:2] != '*-' else ['l-' + t[2:], 'r-' + t[2:]]): target(v, n, w)
        self.raw = v = self._hands(v, fingers)
        lo, hi = v[USED, 1].min(), v[USED, 1].max(); self.k = HEIGHT / (hi - lo); self.lo = lo
        z = np.mean([v[JV[n]].mean(0) for n in JOINT['hips']], 0)[2]; self.o = np.array([0, lo - lift / self.k, z])      # der Körper steht um die Sohlenhöhe über dem Rasen
        self.v = self.place(v); self.J = {b: np.mean([self.v[JV[n]].mean(0) for n in JOINT[b]], 0) for b in BONES}
        for b in ('hips', 'spine', 'chest', 'neck', 'head'): self.J[b][0] = 0

    def place(self, p): return (p - self.o) * self.k

    def _hands(self, v, amount):
        """Die Vorlage spreizt die Finger. Locker heißt: zusammengeführt, leicht gerollt, außen stärker als innen."""
        at = lambda n: v[JV[n]].mean(0)
        self.grip = {}                                                       # Achse, um die sich die Hand schließt
        for s, S in (('l', 'L'), ('r', 'R')):
            out = unit(at(f'{s}-finger-3-1') - at(f'{s}-hand')); ac = unit(at(f'{s}-finger-2-1') - at(f'{s}-finger-5-1')); ac = unit(ac - out * (ac @ out)); palm = unit(np.cross(ac, out)); palm = palm if palm @ (at(f'{s}-finger-3-4') - at(f'{s}-finger-3-1')) > 0 else -palm; self.grip[S] = ac * (1 if np.cross(ac, out) @ palm > 0 else -1)
            for fi in range(1, 6):
                def part(k):
                    m = np.zeros(len(v))
                    for q in range(k, 4):
                        for i, w in RAW_W.get(f'finger{fi}-{q}.{S}', []): m[int(i)] += w
                    for q in range(k + 1, 5): m[JV[f'{s}-finger-{fi}-{q}']] = 1
                    return np.clip(m, 0, 1)[:, None]
                d = unit(at(f'{s}-finger-{fi}-2') - at(f'{s}-finger-{fi}-1'))
                if fi > 1:
                    side = d @ ac; want = {2: .05, 3: .01, 4: -.03, 5: -.08}[fi]; m = part(1); ax = palm; sg = 1 if np.cross(ax, d) @ ac > 0 else -1; v = v * (1 - m) + axis_rot(v, at(f'{s}-finger-{fi}-1'), ax, sg * (want - side) * amount) * m
                    for k, a in ((1, .30 + .05 * fi), (2, .42 + .06 * fi), (3, .26)):
                        ax = ac * (1 if np.cross(ac, out) @ palm > 0 else -1); m = part(k); v = v * (1 - m) + axis_rot(v, at(f'{s}-finger-{fi}-{k}'), ax, a * amount) * m
                else:
                    for k, a, b in ((1, .30, .22), (2, .14, .1), (3, .25, 0)):
                        m = part(k); d = unit(at(f'{s}-finger-1-4') - at(f'{s}-finger-1-{k}')); tgt = unit(d + out * a + palm * b); v = v * (1 - m) + ((v - at(f'{s}-finger-1-{k}')) @ rot_between(d, unit(d * (1 - amount) + tgt * amount)).T + at(f'{s}-finger-1-{k}')) * m
        return v

    def frames(self):
        """Drehung jedes Gliedes gegenüber 'hängt gerade nach unten' (nur Arme und Beine)."""
        J, D = self.J, np.array([0, -1., 0]); Q = {b: np.eye(3) for b in BONES}
        for S in 'LR':
            Q['armU' + S] = rot_between(D, J['armL' + S] - J['armU' + S]); Q['armL' + S] = Q['hand' + S] = rot_between(D, J['hand' + S] - J['armL' + S]); Q['fing' + S] = Q['hand' + S]
            Q['legU' + S] = rot_between(D, J['legL' + S] - J['legU' + S]); Q['legL' + S] = rot_between(D, J['foot' + S] - J['legL' + S])
        return Q

    def field(self, p, w):
        """Lage am Körper: Anteil Arm, Strecke entlang Oberarm / Unterarm / Oberschenkel / Unterschenkel, Abstand zur Kragenebene."""
        J = self.J; S = np.where(p[:, 0] > 0, 0, 1); arm = w[:, [BI[b + s] for b in ('armU', 'armL', 'hand', 'fing') for s in 'LR']].sum(1); ta, te = np.zeros(len(p)), np.zeros(len(p))
        for i, s in enumerate('LR'):
            for o, x, y in ((ta, 'armU', 'armL'), (te, 'armL', 'hand')): a, b = J[x + s], J[y + s]; d = b - a; m = S == i; o[m] = (p[m] - a) @ d / (d @ d)
        h, k, a = J['legUL'][1], J['legLL'][1], J['footL'][1]; n = unit(np.array([0, .84, .54]))
        return arm, ta, te, (h - p[:, 1]) / (h - k), (k - p[:, 1]) / (k - a), (p - (J['neck'] + np.array([0, -.002, .046]))) @ n
