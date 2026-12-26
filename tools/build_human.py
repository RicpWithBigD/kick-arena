"""Baut die Spielermodelle aus den CC0-Daten des MakeHuman-Projekts.

Aufruf:  python tools/build_human.py <Ordner mit base.obj, *.target, *.mhclo ...>
Ergebnis: client/assets/players.bin, players.json und Texturen (*.webp)
Herkunft und Lizenz: client/assets/LIZENZEN.md
"""
import heapq, json, os, sys
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageFilter

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'client', 'assets')
HEIGHT = 1.83
BONES = ['hips', 'spine', 'chest', 'neck', 'head'] + [n + s for s in 'LR' for n in ('armU', 'armL', 'hand', 'legU', 'legL', 'foot')]
PARENT = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck'}
for s in 'LR':
    PARENT.update({'armU' + s: 'chest', 'armL' + s: 'armU' + s, 'hand' + s: 'armL' + s, 'legU' + s: 'hips', 'legL' + s: 'legU' + s, 'foot' + s: 'legL' + s})
BI = {b: i for i, b in enumerate(BONES)}
src = lambda n: os.path.join(SRC, n)
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
step = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def read_obj(path):
    v, vt, faces, groups, g = [], [], [], {}, ''
    for line in open(path, encoding='utf8'):
        p = line.split()
        if not p: continue
        if p[0] == 'v': v.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': vt.append([float(x) for x in p[1:3]])
        elif p[0] == 'g': g = p[1]
        elif p[0] == 'f':
            q = [(int(a.split('/')[0]) - 1, int(a.split('/')[1]) - 1 if '/' in a and a.split('/')[1] else 0) for a in p[1:]]
            faces.append(q); groups.setdefault(g, []).append(len(faces) - 1)
    return np.array(v), np.array(vt), faces, groups


def add_target(v, name, w):
    for line in open(src(name), encoding='utf8'):
        if line[0] == '#' or not line.strip(): continue
        i, x, y, z = line.split()
        v[int(i)] += w * np.array([float(x), float(y), float(z)])


def fit(name, base):
    """Haare, Augen, Brauen an den geformten Körper anpassen (mhclo-Format)."""
    rows, scale, on = [], np.ones(3), False
    obj = name + '.obj'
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
                if rows: on = False                      # nächster Abschnitt; davor darf noch 'material' stehen
                continue
            rows.append(base[int(f[0])] if len(f) == 1 else sum(base[int(f[i])] * f[3 + i] for i in range(3)) + np.array(f[6:9]) * scale)
    _, vt, faces, _ = read_obj(src(obj))
    return np.array(rows), vt, faces


def triangulate(faces):
    out = []
    for q in faces:
        for i in range(1, len(q) - 1): out.append((q[0], q[i], q[i + 1]))
    return out


def normals(p, t):
    n = np.zeros_like(p); f = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    for k in range(3): np.add.at(n, t[:, k], f)
    return unit(n)


def smooth(p, quads, n, amount=0.5):
    e = np.concatenate([quads[:, [i, (i + 1) % 4]] for i in range(4)]); e = np.concatenate([e, e[:, ::-1]])
    cnt = np.bincount(e[:, 0], minlength=len(p))[:, None]
    for _ in range(n):
        s = np.zeros_like(p); np.add.at(s, e[:, 0], p[e[:, 1]])
        p = np.where(cnt > 0, p + amount * (s / np.maximum(cnt, 1) - p), p)
    return p


def subdivide(quads, *attrs):
    """Jedes Viereck in vier teilen; Eigenschaften werden gemittelt."""
    edge, new = {}, []; n = len(attrs[0]); add = [[] for _ in attrs]
    def put(ids):
        for a, o in zip(attrs, add): o.append(a[list(ids)].mean(0))
        return n + len(add[0]) - 1
    for q in quads:
        u = list(q); c = put(u); m = []
        for i in range(4):
            k = tuple(sorted((u[i], u[(i + 1) % 4])))
            if k not in edge: edge[k] = put(k)
            m.append(edge[k])
        for i in range(4): new.append((u[i], m[i], c, m[i - 1]))
    return np.array(new), [np.concatenate([a, np.array(o)]) for a, o in zip(attrs, add)]


def clip(tri, f, attrs):
    """Behält f < 0 und schneidet Dreiecke sauber an der Grenze."""
    cut, extra, out = {}, [[] for _ in attrs], []; n = len(attrs[0])
    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in cut:
            t = f[k[0]] / (f[k[0]] - f[k[1]])
            for x, o in zip(attrs, extra): o.append(x[k[0]] * (1 - t) + x[k[1]] * t)
            cut[k] = n + len(extra[0]) - 1
        return cut[k]
    for t in tri:
        ins = [f[i] < 0 for i in t]; c = sum(ins)
        if c == 3: out.append(tuple(t))
        elif c == 1:
            i = ins.index(True); a, b, d = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; out.append((a, mid(a, b), mid(a, d)))
        elif c == 2:
            i = ins.index(False); a, b, d = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; e, g = mid(a, b), mid(a, d); out += [(e, b, d), (e, d, g)]
    return np.array(out), [np.concatenate([a, np.array(o)]) if o else a for a, o in zip(attrs, extra)]


def compact(tri, attrs):
    used, inv = np.unique(tri, return_inverse=True)
    return inv.reshape(tri.shape), [a[used] for a in attrs]


def rot_between(a, b):
    a, b = unit(a), unit(b); c = np.dot(a, b); v = np.cross(a, b)
    q = np.array([*v, 1 + c]); return q / np.linalg.norm(q)          # Quaternion x, y, z, w


def qrot(q, v):
    u = q[:3]; return v + 2 * np.cross(u, np.cross(u, v) + q[3] * v)


def axis_rot(p, origin, axis, ang):
    d = p - origin; c, s = np.cos(ang), np.sin(ang)
    return origin + d * c + np.cross(axis, d) * s + axis * (d @ axis)[:, None] * (1 - c)


# ---------- Schuhe: glatte Form aus Abstandsfunktionen ----------
def cone_sdf(p, a, b, ra, rb):
    a, b = np.array(a), np.array(b); d = b - a; t = np.clip((p - a) @ d / (d @ d), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * d, axis=-1) - (ra + (rb - ra) * t)

def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)

def boot_mesh(length):
    """Lokales System: Ferse z=0, Spitze z=length, Boden y=0."""
    s = 0.0088; lo = np.array([-0.07, -0.022, -0.03]); hi = np.array([0.07, 0.15, length + 0.03]); dim = np.ceil((hi - lo) / s).astype(int) + 1; Z = length
    def f(p):
        body = smin(cone_sdf(p, [0, .045, .04], [0, .037, Z * .62], .035, .038), cone_sdf(p, [-.004, .037, Z * .62], [-.007, .028, Z - .026], .039, .026), .03)
        body = smin(body, cone_sdf(p, [0, .105, .048], [0, .06, .085], .037, .036), .035)
        body = smin(body, cone_sdf(p, [0, .075, .032], [0, .125, .042], .034, .037), .03)
        q = p.copy(); q[..., 1] = 0
        sole2 = np.minimum(cone_sdf(q, [0, 0, .036], [0, 0, Z * .6], .035, .040), cone_sdf(q, [-.004, 0, Z * .62], [-.007, 0, Z - .03], .0425, .031))
        sole = np.maximum(sole2, np.abs(p[..., 1] - .008) - .009)
        d = smin(np.maximum(body, .006 - p[..., 1]), sole, .006)
        for x, z in [(-.022, .035), (.022, .035), (-.03, Z * .6), (.028, Z * .6), (-.024, Z * .8), (.016, Z * .8)]:
            d = np.minimum(d, cone_sdf(p, [x, .002, z], [x, -.011, z], .0085, .0055))
        return np.maximum(d, p[..., 1] - .128)
    g = lo + s * np.stack(np.meshgrid(*[np.arange(n) for n in dim], indexing='ij'), -1); val = f(g); neg = val < 0
    ids, pts, tris = {}, [], []; corners = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    cnt = sum(neg[i:dim[0] - 1 + i, j:dim[1] - 1 + j, k:dim[2] - 1 + k].astype(int) for i, j, k in corners)
    for c in np.argwhere((cnt > 0) & (cnt < 8)):
        acc = []
        for a in corners:
            for ax in range(3):
                if a[ax]: continue
                b = list(a); b[ax] = 1; va, vb = val[tuple(c + a)], val[tuple(c + b)]
                if (va < 0) != (vb < 0): t = va / (va - vb); acc.append(np.array(a) * (1 - t) + np.array(b) * t)
        ids[tuple(c)] = len(pts); pts.append(lo + s * (c + np.mean(acc, 0)))
    for ax in range(3):
        u, w = (ax + 1) % 3, (ax + 2) % 3; sl = [slice(None)] * 3; sh = [slice(None)] * 3; sl[ax] = slice(0, -1); sh[ax] = slice(1, None)
        for c in np.argwhere(neg[tuple(sl)] != neg[tuple(sh)]):
            q = []
            for du, dw in ((1, 1), (0, 1), (0, 0), (1, 0)): d = c.copy(); d[u] -= du; d[w] -= dw; q.append(ids.get(tuple(d), -1))
            if min(q) < 0: continue
            if not neg[tuple(c)]: q = q[::-1]
            tris += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
    p = np.array(pts); y, z = p[:, 1], p[:, 2]; part = np.zeros(len(p))
    part[(y < .0185)] = 1                                             # Sohle
    side = np.abs(p[:, 0]) > .022; wave = z - Z * .36 - (y - .02) * .9; part[side & (np.abs(wave) < .011) & (y < .075) & (y > .0185)] = 2
    part[y > .112] = 3; part[(np.abs(p[:, 0]) < .013) & (z > .09) & (z < Z * .68) & (y > .05) & (np.mod(z, .017) < .008)] = 4   # Bund, Schnürung
    return p, np.array(tris), part


BASE, VT, FACES, GROUPS = read_obj(src('base.obj'))
RAW_W = json.load(open(src('default_weights.mhw'), encoding='utf8'))['weights']

def bone_of(n):
    s = n[-1] if n[-2:] in ('.L', '.R') else ''
    if n.startswith(('root', 'pelvis', 'spine05')): return [('hips', 1)]
    if n.startswith(('spine04', 'spine03')): return [('spine', 1)]
    if n.startswith('shoulder01'): return [('chest', .55), ('armU' + s, .45)]
    if n.startswith(('spine02', 'spine01', 'breast', 'clavicle')): return [('chest', 1)]
    if n.startswith('neck'): return [('neck', 1)]
    if n.startswith('upperarm'): return [('armU' + s, 1)]
    if n.startswith('lowerarm'): return [('armL' + s, 1)]
    if n.startswith(('wrist', 'metacarpal', 'finger')): return [('hand' + s, 1)]
    if n.startswith('upperleg'): return [('legU' + s, 1)]
    if n.startswith('lowerleg'): return [('legL' + s, 1)]
    if n.startswith(('foot', 'toe')): return [('foot' + s, 1)]
    return [('head', 1)]

WEI = np.zeros((len(BASE), len(BONES)))
for bone, rows in RAW_W.items():
    for i, w in rows:
        for b, k in bone_of(bone): WEI[int(i), BI[b]] += w * k
WEI /= np.maximum(WEI.sum(1, keepdims=True), 1e-9)


def build(ch):
    v = BASE.copy()
    for t, w in ch['shape'].items(): add_target(v, t, w)
    joint = lambda n: v[sorted({c[0] for f in GROUPS['joint-' + n] for c in FACES[f]})].mean(0)
    # Finger leicht einrollen, damit die Hände natürlich wirken
    for s, S in (('l', 'L'), ('r', 'R')):
        out = unit(joint(f'{s}-finger-3-1') - joint(f'{s}-hand')); across = unit(joint(f'{s}-finger-2-1') - joint(f'{s}-finger-5-1')); axis = unit(across - out * (across @ out))
        if s == 'r': axis = -axis
        sign = 1 if np.cross(axis, out)[1] < 0 else -1
        for fi in range(2, 6):
            for k, a in ((1, .55), (2, .75), (3, .5)):
                m = np.zeros(len(v))
                for q in range(k, 4):
                    for i, w in RAW_W.get(f'finger{fi}-{q}.{S}', []): m[int(i)] += w
                for q in range(k + 1, 5):
                    if f'joint-{s}-finger-{fi}-{q}' in GROUPS: m[sorted({c[0] for f in GROUPS[f'joint-{s}-finger-{fi}-{q}'] for c in FACES[f]})] = 1
                m = np.clip(m, 0, 1)[:, None]; v = v * (1 - m) + axis_rot(v, joint(f'{s}-finger-{fi}-{k}'), axis, sign * a * ch.get('curl', 1)) * m
    body = sorted({c[0] for f in GROUPS['body'] for c in FACES[f]})
    lo, hi = v[body, 1].min(), v[body, 1].max(); k = HEIGHT * ch.get('size', 1) / (hi - lo)
    fits = {n: fit(n, v) for n in ('low-poly', ch['brow'], ch['hair'])}
    place = lambda p: (p - np.array([0, lo, 0])) * k
    J = {'hips': joint('pelvis'), 'spine': joint('spine-3'), 'chest': joint('spine-2'), 'neck': joint('neck'), 'head': joint('head')}
    for s, S in (('l', 'L'), ('r', 'R')):
        J.update({'armU' + S: joint(s + '-shoulder'), 'armL' + S: joint(s + '-elbow'), 'hand' + S: joint(s + '-hand'), 'legU' + S: joint(s + '-upper-leg'), 'legL' + S: joint(s + '-knee'), 'foot' + S: joint(s + '-ankle')})
    v = place(v); J = {b: place(p) for b, p in J.items()}; oz = J['hips'][2]; v[:, 2] -= oz
    for b in J: J[b][2] -= oz
    Q = {b: np.array([0, 0, 0, 1.]) for b in BONES}; down = np.array([0, -1., 0])
    for S in 'LR':
        Q['armU' + S] = rot_between(down, J['armL' + S] - J['armU' + S]); Q['armL' + S] = Q['hand' + S] = rot_between(down, J['hand' + S] - J['armL' + S])
        Q['legU' + S] = rot_between(down, J['legL' + S] - J['legU' + S]); Q['legL' + S] = rot_between(down, J['foot' + S] - J['legL' + S])

    bodyf = [FACES[f] for f in GROUPS['body']]; quads = np.array([[c[0] for c in q] for q in bodyf]); parts = []
    def field(p, w):
        """Lage am Körper: Anteil Arm, Strecke entlang Oberarm / Oberschenkel / Unterschenkel, Kragenebene."""
        S = np.where(p[:, 0] > 0, 0, 1); arm = w[:, [BI[b + s] for b in ('armU', 'armL', 'hand') for s in 'LR']].sum(1); ta = np.zeros(len(p))
        for i, s in enumerate('LR'):
            a, b = J['armU' + s], J['armL' + s]; d = b - a; m = S == i; ta[m] = (p[m] - a) @ d / (d @ d)
        hy, ky, ay = J['legUL'][1], J['legLL'][1], J['footL'][1]
        n = unit(np.array([0, .8, .6])); col = (p - (J['neck'] + np.array([0, -.012, .045]))) @ n
        return arm, ta, (hy - p[:, 1]) / (hy - ky), (ky - p[:, 1]) / (ky - ay), col

    # --- Haut: nur sichtbare Bereiche ---
    key, uvs, vid, tri = {}, [], [], []
    for a, b, c in triangulate(bodyf):
        t = []
        for q in (a, b, c):
            if q not in key: key[q] = len(vid); vid.append(q[0]); uvs.append(VT[q[1]])
            t.append(key[q])
        tri.append(t)
    vid = np.array(vid); tri = np.array(tri); nb = normals(v, np.array([[c[0] for c in t] for t in triangulate(bodyf)]))
    p, n, w, uv = v[vid], nb[vid], WEI[vid], np.array(uvs); arm, ta, tl, tc, col = field(p, w)
    # Unter dem Stoff liegt die Haut etwas tiefer, damit nichts durchstößt
    seg = lambda a, b: np.linalg.norm(J[a] - J[b])
    under = np.maximum.reduce([np.where(arm < .5, np.where(tl > -.1, -1, -col), (.66 - ta) * seg('armUL', 'armLL')), np.where((arm < .3) & (tl > -.1), np.maximum((.6 - tl) * seg('legUL', 'legLL'), (tc - .115) * seg('legLL', 'footL')), -1)])
    p = p - n * (step(under, .002, .022) * .011)[:, None]
    hide = np.maximum.reduce([np.minimum(col, .2) * -1 - .035, -np.ones(len(p))])           # unter dem Kragen
    arms = np.maximum(.5 - ta, .5 - arm); legs = np.maximum(.44 - tl, tc - .2)
    f = np.minimum(np.minimum(hide, arms * .3), np.maximum(legs, arm - .3) * .3)
    t, (p, n, w, uv) = clip(tri, f, [p, n, w, uv]); t, (p, n, w, uv) = compact(t, [p, n, w, uv]); parts.append(('skin', t, p, n, w, uv, np.zeros((len(p), 2))))

    # --- Kleidung ---
    base = smooth(v, quads, 5, .5); sub, (sp, sw) = subdivide(quads, base, WEI); sp = smooth(sp, sub, 3, .5); sw = smooth(sw, sub, 8, .5); st = np.concatenate([sub[:, [0, 1, 2]], sub[:, [0, 2, 3]]])
    sn = normals(sp, st); arm, ta, tl, tc, col = field(sp, sw); x, y, z = sp.T; hipy = J['legUL'][1]; hem = hipy - .075
    fold = lambda a, b, c: np.sin(a) * .5 + np.sin(b + 1.7 * np.sin(a * .5)) * .35 + np.sin(c) * .25
    ang = np.arctan2(z, x)
    def garment(name, region, off, f, edge, pos=None, nrm=None):
        # Zusatzdaten: Lage (x, y), Bereich + Blickrichtung der Fläche, Abstand zur Saumkante in Metern
        q = (sp if pos is None else pos) + (sn if nrm is None else nrm) * off[:, None]; m = normals(q, st)
        t, (q, m, w, r) = clip(st, f, [q, m, sw, np.stack([x, y, region + sn[:, 2] * .4, np.clip(edge, -.5, .5)], 1)]); t, (q, m, w, r) = compact(t, [q, m, w, r]); parts.append((name, t, q, unit(m), w, r[:, :2], r[:, 2:]))
    is_arm = step(arm, .25, .6); low = step(y, J['chest'][1] + .06, hem)
    # Das Trikot fällt von der Brust frei nach unten: Umriss je Höhe, der nach unten kaum enger wird
    tors = (arm < .35) & (y > hem - .06); ys = np.arange(1.52, hem - .05, -.01); prof = []
    for h in ys:
        s = sp[tors & (np.abs(y - h) < .012)]; zc = -.005
        new = np.array([np.abs(s[:, 0]).max() + .02, s[:, 2].max() - zc + .017, zc - s[:, 2].min() + .017]) if len(s) else prof[-1]
        prof.append(new if not prof or h > 1.36 else np.maximum(new, prof[-1] - np.array([.0014, .0016, .0012])))
    prof = np.array(prof); prof[ys < 1.36] = np.stack([np.convolve(np.pad(prof[:, k], 6, 'edge'), np.ones(13) / 13, 'valid') for k in range(3)], 1)[ys < 1.36]
    a_, f_, b_ = [np.interp(-y, -ys, prof[:, k]) for k in range(3)]; zc = -.005; an = np.arctan2(z - zc, x); dz = np.where(np.sin(an) > 0, f_, b_)
    rad = (np.abs(np.cos(an) / a_) ** 2.5 + np.abs(np.sin(an) / dz) ** 2.5) ** (-1 / 2.5); hang = step(1.34 - y, 0, .16)
    crease = np.sin(an * 7 + 2.2 * np.sin(y * 9)) * .55 + np.sin(an * 12 + 1.3 + 3 * np.sin(y * 7 + 1)) * .3 + np.sin(y * 42 + 3 * np.sin(an * 2)) * .25
    rad = rad + crease * hang * (.0025 + .0065 * step(1.2 - y, 0, .3)); fall = np.stack([np.cos(an) * rad, y, zc + np.sin(an) * rad], 1)
    wr = fold(y * 34 + ang * 2.5, ang * 5 + y * 22, y * 61 + x * 30)
    off = .014 + is_arm * (.009 + .017 * np.clip(ta, 0, 1)) + wr * (.0012 + is_arm * .003); m = (step(1.42 - y, 0, .2) * (1 - step(arm, .1, .5)))[:, None]
    shirt = (sp + sn * off[:, None]) * (1 - m) + fall * m; shirt = smooth(shirt, sub, 2, .5)
    garment('kit', 0, off * 0, np.maximum.reduce([np.minimum(ta - .66, arm - .3) * .3, hem - y, col]), np.minimum(-col, np.where(arm > .3, (.66 - ta) * seg('armUL', 'armLL'), y - hem + .1)), shirt)
    inner = np.clip(-sn[:, 0] * np.sign(x), 0, 1); leg = np.clip(tl, 0, 1); wr = fold(y * 30 + ang * 3, ang * 6 - y * 18, y * 55 - x * 40)
    off = .009 + step(leg, .02, .5) * (.036 - inner * .024) + wr * (.001 + leg * .006)
    garment('kit', 1, off, np.maximum.reduce([tl - .6, y - (hipy + .06), arm - .3]), (.6 - tl) * seg('legUL', 'legLL'))
    front = np.clip(sn[:, 2], 0, 1); band = np.exp(-((tc - .15) / .035) ** 2)
    garment('kit', 2, .0055 + front * step(tc, .22, .34) * (1 - step(tc, .74, .86)) * .0065 + band * .0035 + np.sin(tc * 190) * .0006 * step(tc, .84, .95), np.maximum.reduce([.115 - tc, tc - 1.08, arm - .3]), (tc - .115) * seg('legLL', 'footL'))
    # Torwart: lange Ärmel und Handschuhe
    te = np.zeros(len(sp))
    for i, s in enumerate('LR'):
        a, b = J['armL' + s], J['hand' + s]; d = b - a; m = (x > 0) == (i == 0); te[m] = (sp[m] - a) @ d / (d @ d)
    wr = fold(te * 9 + ang, te * 17, te * 31)
    garment('long', 0, .008 + wr * .0018, np.maximum.reduce([(.5 - ta) * .3, (te - .98) * .3, .5 - arm]), (.98 - te) * seg('armLL', 'handL') + .05)
    _, (gp,) = subdivide(quads, v); gn = normals(smooth(gp, sub, 2, .5), st)
    garment('glove', 3, .0055 + .004 * step(te, 1.0, .9), np.maximum((.86 - te) * .3, .5 - arm), (te - .86) * seg('armLL', 'handL'), gp, gn)

    # --- Schuhe ---
    for S in 'LR':
        m = WEI[:, BI['foot' + S]] > .5; m[len(BASE) - (len(BASE) - max(body) - 1):] = False; ft = v[m]; a = J['foot' + S]; far = ft[ft[:, 2] > np.percentile(ft[:, 2], 92)].mean(0)
        d = unit(np.array([far[0] - a[0], 0, far[2] - a[2]])); r = np.array([d[2], 0, -d[0]]); along = (ft - a) @ d; z0 = along.min() - .012; length = along.max() + .014 - z0
        bp, bt, part = boot_mesh(length); mir = -1 if S == 'R' else 1
        q = a * [1, 0, 1] + bp[:, [0]] * r * mir + bp[:, [1]] * [0, 1., 0] + (bp[:, [2]] + z0) * d + [0, .012, 0]
        if mir < 0: bt = bt[:, ::-1]
        w = np.zeros((len(q), len(BONES))); up = step(q[:, 1], a[1] + .01, a[1] + .06); w[:, BI['foot' + S]] = 1 - up * .7; w[:, BI['legL' + S]] = up * .7
        mask = np.stack([part == k for k in (1, 2, 3, 4)], 1).astype(float); parts.append(('boot', bt, q, normals(q, bt), w, mask[:, :2], mask[:, 2:]))

    # --- Augen, Brauen, Haare ---
    for name, group in (('low-poly', 'eye'), (ch['brow'], 'brow'), (ch['hair'], 'hair')):
        pts, vt, faces = fits[name]; pts = place(pts); pts[:, 2] -= oz; key, tri, pi, ti = {}, [], [], []
        for t in triangulate(faces):
            r = []
            for q in t:
                if q not in key: key[q] = len(pi); pi.append(q[0]); ti.append(q[1])
                r.append(key[q])
            tri.append(r)
        n = normals(pts, np.array([[c[0] for c in t] for t in triangulate(faces)])); w = np.zeros((len(pi), len(BONES))); w[:, BI['head']] = 1
        if group == 'hair': n = unit(n * .45 + unit(pts - (J['head'] + np.array([0, .09, 0]))) * .55)      # weichere Schattierung der Strähnen
        parts.append((group, np.array(tri), pts[pi], n[pi], w, vt[ti], np.zeros((len(pi), 2))))
    return J, Q, parts


CHARS = [
    {'shape': {'caucasian-male-young.target': 1, 'universal-male-young-maxmuscle-averageweight.target': .45, 'universal-male-young-averagemuscle-minweight.target': .3}, 'hair': 'short02', 'brow': 'eyebrow001', 'skin': 'young_lightskinned_male_diffuse.png', 'tint': [.55, .4, .28]},
    {'shape': {'african-male-young.target': 1, 'universal-male-young-maxmuscle-averageweight.target': .6, 'universal-male-young-averagemuscle-minweight.target': .3}, 'hair': 'short04', 'brow': 'eyebrow003', 'skin': 'young_darkskinned_male_diffuse.png', 'tint': [.12, .1, .1], 'size': 1.015},
    {'shape': {'asian-male-young.target': 1, 'universal-male-young-maxmuscle-averageweight.target': .35, 'universal-male-young-averagemuscle-minweight.target': .4}, 'hair': 'short03', 'brow': 'eyebrow001', 'skin': 'young_lightskinned_male_diffuse3.png', 'tint': [.16, .13, .12], 'size': .975},
    {'shape': {'caucasian-male-young.target': .6, 'african-male-young.target': .4, 'universal-male-young-maxmuscle-averageweight.target': .5, 'universal-male-young-averagemuscle-minweight.target': .15}, 'hair': 'short01', 'brow': 'eyebrow003', 'skin': 'young_lightskinned_male_diffuse2.png', 'tint': [.3, .2, .14], 'size': 1.02},
]


def simplify(pos, attr, tri, target):
    """Kanten zusammenziehen (Quadric Error Metrics). Punkte bleiben unverändert, nur die Dreiecksliste schrumpft: Beide Stufen teilen sich so den Speicher."""
    used, inv = np.unique(tri, return_inverse=True); p = pos[used]; at = attr[used]; tri = inv.reshape(tri.shape); n = len(p)
    key = {}; twin = np.zeros(n, bool)                       # Punkte an Texturnähten sind doppelt vorhanden und bleiben stehen
    for i, q in enumerate(map(tuple, np.round(p, 5))):
        if q in key: twin[i] = twin[key[q]] = True
        else: key[q] = i
    cr = np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]]); ar = np.linalg.norm(cr, axis=1); nn = cr / np.maximum(ar, 1e-12)[:, None]
    pl = np.concatenate([nn, -(nn * p[tri[:, 0]]).sum(1)[:, None]], 1); K = pl[:, :, None] * pl[:, None, :] * ar[:, None, None]; Q = np.zeros((n, 4, 4))
    for k in range(3): np.add.at(Q, tri[:, k], K)
    es = np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), 1); e, ei, c = np.unique(es, axis=0, return_index=True, return_counts=True)
    for (a, b), i, k in zip(e, ei, c):                       # offene Ränder (Säume) durch senkrechte Ebenen festhalten
        if k != 1: continue
        d = p[b] - p[a]; m = np.cross(d, nn[i % len(tri)]); l = np.linalg.norm(m)
        if l > 1e-12: m = m / l; q = np.append(m, -m @ p[a]); W = np.outer(q, q) * (d @ d) * 40; Q[a] += W; Q[b] += W
    edge = np.zeros(n, bool); edge[e[c == 1].ravel()] = True; border = {tuple(x) for x in e[c == 1].tolist()}
    T = [list(t) for t in tri.tolist()]; alive = [True] * len(T); of = [set() for _ in range(n)]
    for i, t in enumerate(T):
        for v in t: of[v].add(i)
    H = np.concatenate([p, np.ones((n, 1))], 1); ver = [0] * n; heap = []
    def cost(a, b):                                           # a verschwindet in b
        if twin[a] or (edge[a] and (min(a, b), max(a, b)) not in border): return None
        q = H[b]; d = at[a] - at[b]; l = p[a] - p[b]; return float(q @ (Q[a] + Q[b]) @ q + (d @ d) * 2e-6 + (l @ l) * 1e-8)
    def push(a, b):
        for s, t in ((a, b), (b, a)):
            c = cost(s, t)
            if c is not None: heapq.heappush(heap, (c, s, t, ver[s], ver[t]))
    for a, b in e.tolist(): push(a, b)
    left = len(T)
    while heap and left > target:
        _, a, b, va, vb = heapq.heappop(heap)
        if ver[a] != va or ver[b] != vb: continue
        both = of[a] & of[b]; na = {v for t in of[a] for v in T[t]} - {a, b}; nb = {v for t in of[b] for v in T[t]} - {a, b}
        if not both or len(na & nb) > len(both): continue
        ok = True
        for t in of[a] - both:                                # Dreiecke dürfen nicht umklappen
            o = [p[v] for v in T[t]]; w = [p[b] if v == a else p[v] for v in T[t]]; n0 = np.cross(o[1] - o[0], o[2] - o[0]); n1 = np.cross(w[1] - w[0], w[2] - w[0])
            if n0 @ n1 < .25 * np.linalg.norm(n0) * np.linalg.norm(n1) + 1e-16: ok = False; break
        if not ok: continue
        for t in both:
            alive[t] = False; left -= 1
            for v in T[t]: of[v].discard(t)
        for t in of[a]: T[t] = [b if v == a else v for v in T[t]]; of[b].add(t)
        if edge[a]:
            for v in na | nb:
                if (min(a, v), max(a, v)) in border: border.add((min(b, v), max(b, v)))
        of[a] = set(); ver[a] = -1; Q[b] += Q[a]; ver[b] += 1
        for v in {v for t in of[b] for v in T[t]} - {b}: push(v, b)
    return used[np.array([t for t, l in zip(T, alive) if l])]


LIGHT = {'skin': 4200, 'kit': 5200, 'boot': 1300, 'long': 1000, 'glove': 3000}      # Dreiecke je Bereich in der leichten Fassung


def make(ci):
    """Baut eine Figur samt Hauttextur und liefert ihre Datenfelder."""
    ch = CHARS[ci]; J, Q, parts = build(ch); idx, groups, off, cols = [], [], 0, [[] for _ in range(5)]
    for g in ['skin', 'kit', 'boot', 'eye', 'brow', 'hair', 'long', 'glove']:
        start = sum(len(i) for i in idx) * 3
        for name, t, p, n, w, uv, ex in parts:
            if name != g: continue
            idx.append(t + off); off += len(p); top = np.argsort(-w, 1)[:, :4]; tw = np.take_along_axis(w, top, 1); tw = tw / np.maximum(tw.sum(1, keepdims=True), 1e-9)
            for c, a in zip(cols, (p, n, np.concatenate([uv, ex], 1), top, tw)): c.append(a)
        groups.append([start, sum(len(i) for i in idx) * 3 - start])
    p, n, uv, top, tw = [np.concatenate(c) for c in cols]; idx = np.concatenate(idx); assert len(p) < 65536
    light, lg = [], []
    for name, (s, c) in zip(['skin', 'kit', 'boot', 'eye', 'brow', 'hair', 'long', 'glove'], groups):
        part = idx[s // 3:(s + c) // 3]; at = uv.copy(); at[:, :2] *= 0 if name != 'boot' else 1
        if name == 'kit': at[:, 3] = 0
        if name in LIGHT: part = simplify(p, at * (30 if name == 'boot' else 4), part, LIGHT[name])
        lg.append([sum(len(x) for x in light) * 3, len(part) * 3]); light.append(part)
    im = Image.open(src(ch['skin'])).convert('RGB').resize((1024, 1024), Image.LANCZOS)      # verdeckte Bereiche durch glatte Hautfarbe ersetzen
    mask = Image.new('L', im.size, 0); k = 1024 / 1932; tone = im.resize((1, 1), Image.BOX, box=(int(400 * k), int(600 * k), int(800 * k), int(800 * k)))
    for b in ((330, 0, 1170, 1090), (200, 860, 1290, 1090), (560, 1200, 860, 1620), (0, 690, 310, 890)): mask.paste(255, tuple(int(c * k) for c in b))
    Image.composite(tone.resize(im.size), im, mask.filter(ImageFilter.GaussianBlur(9))).save(os.path.join(OUT, f'skin{ci}.webp'), quality=88)
    qw = np.round(tw * 255).astype(int); qw[:, 0] += 255 - qw.sum(1)                  # Summe exakt 100 %, sonst zittern Punkte um Millimeter
    fields = {'pos': np.round(p * 8192).astype('<i2'), 'nor': np.concatenate([np.round(n * 127), np.zeros((len(n), 1))], 1).astype('i1'), 'uv': np.round(np.clip(uv, -3.9, 3.9) * 8192).astype('<i2'),
              'si': top.astype('u1'), 'sw': qw.astype('u1'), 'idx': idx.astype('<u2'), 'idxLow': np.concatenate(light).astype('<u2')}
    info = {'groups': groups, 'groupsLow': lg, 'joints': [np.round(J[b], 5).tolist() for b in BONES], 'quats': [np.round(Q[b], 6).tolist() for b in BONES], 'skin': f'skin{ci}.webp', 'hair': ch['hair'] + '.webp', 'brow': ch['brow'] + '.webp', 'tint': ch['tint']}
    return fields, info


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); blob, meta = bytearray(), {'bones': BONES, 'parent': [BONES.index(PARENT[b]) if PARENT[b] else -1 for b in BONES], 'chars': []}
    with Pool(len(CHARS)) as pool: results = pool.map(make, range(len(CHARS)))
    for ci, (fields, info) in enumerate(results):
        for name, a in fields.items():
            while len(blob) % 4: blob.append(0)
            info[name] = [len(blob), int(a.size)]; blob.extend(a.tobytes())
        meta['chars'].append(info); print(f'Figur {ci}: {len(fields["pos"])} Punkte, Dreiecke je Bereich', [g[1] // 3 for g in info['groups']], 'leicht', [g[1] // 3 for g in info['groupsLow']])
    with open(os.path.join(OUT, 'players.bin'), 'wb') as o: o.write(blob)
    with open(os.path.join(OUT, 'players.json'), 'w') as o: json.dump(meta, o, separators=(',', ':'))
    for n in {c['hair'] for c in CHARS}: Image.open(src(n + '_diffuse.png')).convert('RGBA').resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, n + '.webp'), quality=88)
    for n in {c['brow'] for c in CHARS}: Image.open(src(n + '.png')).convert('RGBA').resize((256, 256), Image.LANCZOS).save(os.path.join(OUT, n + '.webp'), quality=88)
    Image.open(src('brown_eye.png')).convert('RGB').resize((256, 256), Image.LANCZOS).save(os.path.join(OUT, 'eye.webp'), quality=90)
    print('Gesamt', len(blob) // 1024, 'KB')
