"""Bewegungen rechnen: Aufnahmen einlesen und übertragen, Schleifen bilden, Füße aufsetzen, Posen setzen. Reines numpy.

Ein Clip besteht aus L (Bilder, Knochen, 3, 3): Drehung jedes Knochens gegenüber seinem Vorgänger, gemessen ab der
Ruhehaltung in Spielachsen, und root (Bilder, 3): Lage der Hüfte. Alle Clips laufen auf der Stelle; vorwärts bewegt
sich die Figur nur durch die Spielphysik. speed nennt das Tempo, bei dem der Standfuß genau stehen bleibt.
"""
import os
import numpy as np
import human as H
from human import BI, BONES, unit

FPS = 30
PI = [BONES.index(H.PARENT[b]) if H.PARENT[b] else -1 for b in BONES]
MOCAP = os.path.join(H.ROOT, 'source', 'mocap')
MAP = {'hips': 'Hips', 'spine': 'Spine', 'chest': 'Spine1', 'neck': 'Neck1', 'head': 'Head'}
for _s, _S in (('Left', 'L'), ('Right', 'R')): MAP.update({'clav' + _S: _s + 'Shoulder', 'armU' + _S: _s + 'Arm', 'armL' + _S: _s + 'ForeArm', 'hand' + _S: _s + 'Hand', 'legU' + _S: _s + 'UpLeg', 'legL' + _S: _s + 'Leg', 'foot' + _S: _s + 'Foot', 'toe' + _S: _s + 'ToeBase'})
NEXT = {'armU': 'ForeArm', 'armL': 'Hand', 'hand': 'HandIndex1', 'legU': 'Leg', 'legL': 'Foot', 'clav': 'Arm'}


# ---------- Drehungen ----------
def rx(a): a = np.asarray(a, float); c, s, o, i = np.cos(a), np.sin(a), a * 0, a * 0 + 1; return np.stack([i, o, o, o, c, -s, o, s, c], -1).reshape(*a.shape, 3, 3)
def ry(a): a = np.asarray(a, float); c, s, o, i = np.cos(a), np.sin(a), a * 0, a * 0 + 1; return np.stack([c, o, s, o, i, o, -s, o, c], -1).reshape(*a.shape, 3, 3)
def rz(a): a = np.asarray(a, float); c, s, o, i = np.cos(a), np.sin(a), a * 0, a * 0 + 1; return np.stack([c, -s, o, s, c, o, o, o, i], -1).reshape(*a.shape, 3, 3)
T_ = lambda m: np.swapaxes(m, -1, -2)


def quat(m):
    """Drehmatrizen -> Quaternionen (x, y, z, w), ohne Vorzeichensprünge entlang der ersten Achse."""
    m = np.asarray(m); K = np.empty((*m.shape[:-2], 4, 4)); t = m[..., 0, 0] + m[..., 1, 1] + m[..., 2, 2]; K[..., 0, 0] = 2 * m[..., 0, 0] - t; K[..., 1, 1] = 2 * m[..., 1, 1] - t; K[..., 2, 2] = 2 * m[..., 2, 2] - t; K[..., 3, 3] = t
    for i, j, v in ((0, 1, m[..., 1, 0] + m[..., 0, 1]), (0, 2, m[..., 2, 0] + m[..., 0, 2]), (1, 2, m[..., 2, 1] + m[..., 1, 2]), (0, 3, m[..., 2, 1] - m[..., 1, 2]), (1, 3, m[..., 0, 2] - m[..., 2, 0]), (2, 3, m[..., 1, 0] - m[..., 0, 1])): K[..., i, j] = K[..., j, i] = v
    w, v = np.linalg.eigh(K); q = v[..., -1]
    if q.ndim > 1:
        for i in range(1, len(q)): q[i] = np.where((q[i] * q[i - 1]).sum(-1, keepdims=True) < 0, -q[i], q[i])
    return q


def mat(q):
    q = unit(q); x, y, z, w = np.moveaxis(q, -1, 0); return np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1).reshape(*q.shape[:-1], 3, 3)


def mix(a, b, k):
    """Zwischen Drehungen überblenden (k darf von Bild zu Bild wechseln)."""
    p, q = quat(a), quat(b); q = np.where((p * q).sum(-1, keepdims=True) < 0, -q, q); k = np.asarray(k, float); k = k.reshape(*k.shape, *[1] * (p.ndim - k.ndim)); return mat(p * (1 - k) + q * k)


class Clip:
    def __init__(s, L, root, speed=0., **k): s.L, s.root, s.speed = L, root, speed; s.__dict__.update(k)
    def __len__(s): return len(s.root)
    def copy(s): c = Clip(s.L.copy(), s.root.copy()); c.__dict__.update({k: v for k, v in s.__dict__.items() if k not in ('L', 'root')}); return c


class Rig:
    """Vorwärts- und Rückwärtsrechnung auf dem Skelett des Spielers."""

    def __init__(s, B):
        s.J = np.array([B.J[b] for b in BONES]); s.O = np.array([s.J[i] - (s.J[p] if p >= 0 else 0) for i, p in enumerate(PI)]); s.Q = B.frames(); s.thigh = np.linalg.norm(B.J['legLL'] - B.J['legUL']); s.shin = np.linalg.norm(B.J['footL'] - B.J['legLL']); s.hip = B.J['hips'][1]; s.grip = B.grip
        s.sole = {S: np.array([[B.J['foot' + S][0], .0, -.045], [B.J['toe' + S][0], .0, B.J['toe' + S][2]], [B.J['toe' + S][0], .012, B.J['toe' + S][2] + .058]]) for S in 'LR'}       # Ferse, Ballen, Spitze

    def fist(s, S, a):
        """Finger um den Winkel a schließen (Drehung in Ruheachsen)."""
        a = np.atleast_1d(np.asarray(a, float)); x, y, z = s.grip[S]; K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]); return np.eye(3) + np.sin(a)[:, None, None] * K + (1 - np.cos(a))[:, None, None] * (K @ K)

    def world(s, L, root):
        n = len(root); D = np.empty((n, len(BONES), 3, 3)); P = np.empty((n, len(BONES), 3))
        for i, p in enumerate(PI):
            if p < 0: D[:, i] = L[:, i]; P[:, i] = root
            else: D[:, i] = D[:, p] @ L[:, i]; P[:, i] = P[:, p] + (D[:, p] @ s.O[i])
        return D, P

    def local(s, D): return np.stack([D[:, i] if p < 0 else T_(D[:, p]) @ D[:, i] for i, p in enumerate(PI)], 1)

    def feet(s, D, P, S):
        f, t = BI['foot' + S], BI['toe' + S]; a = [P[:, f] + D[:, f] @ (s.sole[S][k] - s.J[f]) for k in (0, 1)]; a.append(P[:, t] + D[:, t] @ (s.sole[S][2] - s.J[t])); return np.stack(a, 1)       # (Bilder, 3 Punkte, 3)

    def contact(s, f, v, dt, thresh):
        """Bodenkontakt: Fuß tief und bewegt sich etwa so schnell nach hinten wie der Rasen. Nur der längste Abschnitt zählt."""
        low = f[:, :, 1].min(1); j = np.argmin(f[:, :, 1], 1); g = (np.roll(f, -1, 0) - np.roll(f, 1, 0)) / (2 * dt); g = g[np.arange(len(f)), j]; k = (low < low.min() + thresh) & (np.linalg.norm((g + v)[:, [0, 2]], axis=1) < .55 * np.linalg.norm(v) + .1); n = len(k)
        if k.all() or not k.any(): return k
        st = [i for i in range(n) if k[i] and not k[i - 1]]; run = [next(m for m in range(1, n + 1) if not k[(i + m) % n]) for i in st]; a = int(np.argmax(run)); r = np.zeros(n, bool); r[(st[a] + np.arange(run[a])) % n] = True; return r

    def reach(s, c, S, target, foot=None, toe=None, D=None, P=None):
        """Bein so beugen, dass der Knöchel target trifft. Die Fußdrehung (Welt) bleibt oder wird gesetzt."""
        D, P = s.world(c.L, c.root) if D is None else (D, P); u, l, f, t = [BI[b + S] for b in ('legU', 'legL', 'foot', 'toe')]; h = P[:, u]; Fw = D[:, f] if foot is None else foot; Tw = T_(D[:, f]) @ D[:, t] if toe is None else toe; d = target - h; L = np.linalg.norm(d, axis=1); mx = (s.thigh + s.shin) * .9985; L = np.clip(L, .2, mx); d = unit(d)
        pole = P[:, l] - (P[:, u] + P[:, f]) / 2; fw = D[:, BI['hips']] @ np.array([0, 0, 1.]); pole = unit(pole) * np.clip(np.linalg.norm(pole, axis=1) / .06, 0, 1)[:, None] + fw * .35; pole = unit(pole - d * (pole * d).sum(1, keepdims=True)); ca = (s.thigh ** 2 + L ** 2 - s.shin ** 2) / (2 * s.thigh * L); ca = np.clip(ca, -1, 1); knee = h + (d * ca[:, None] + pole * np.sqrt(1 - ca ** 2)[:, None]) * s.thigh; ank = h + d * L[:, None]
        def turn(D0, rest, new):                                                                    # kürzeste zusätzliche Drehung, damit rest auf new zeigt
            a = unit((D0 @ rest)); b = unit(new); v = np.cross(a, b); c_ = (a * b).sum(1); K = np.zeros((len(v), 3, 3)); K[:, 0, 1], K[:, 0, 2], K[:, 1, 0], K[:, 1, 2], K[:, 2, 0], K[:, 2, 1] = -v[:, 2], v[:, 1], v[:, 2], -v[:, 0], -v[:, 1], v[:, 0]; return (np.eye(3) + K + K @ K / (1 + np.maximum(c_, -.99))[:, None, None]) @ D0
        Du = turn(D[:, u], s.O[l], knee - h); Dl = turn(D[:, l], s.O[f], ank - knee); pu = T_(D[:, PI[u]]); c.L[:, u] = pu @ Du; c.L[:, l] = T_(Du) @ Dl; c.L[:, f] = T_(Dl) @ Fw; c.L[:, t] = Tw; return c


# ---------- Aufnahmen ----------
def bvh(name):
    names, off, par, chan, stack = [], [], [], [], []; L = open(os.path.join(MOCAP, name + '.bvh')).read().split('\n'); i = 0
    while not L[i].startswith('MOTION'):
        p = L[i].split(); i += 1
        if not p: continue
        if p[0] in ('ROOT', 'JOINT', 'End'): names.append(p[1] if p[0] != 'End' else names[-1] + '_end'); par.append(stack[-1] if stack else -1); chan.append(0); off.append(None)
        elif p[0] == '{': stack.append(len(names) - 1)
        elif p[0] == '}': stack.pop()
        elif p[0] == 'OFFSET': off[-1] = [float(x) for x in p[1:]]
        elif p[0] == 'CHANNELS': chan[-1] = int(p[1])
    n = int(L[i + 1].split()[1]); M = np.array([[float(x) for x in l.split()] for l in L[i + 3:i + 3 + n]]); off = np.array(off) * .056444; R, P = np.empty((n, len(names), 3, 3)), np.empty((n, len(names), 3)); k = 0
    for j, (p, c) in enumerate(zip(par, chan)):
        if c == 6: pos = M[:, k:k + 3] * .056444; k += 3
        if c: a = np.radians(M[:, k:k + 3]); k += 3; r = rz(a[:, 0]) @ ry(a[:, 1]) @ rx(a[:, 2])
        else: r = np.broadcast_to(np.eye(3), (n, 3, 3))
        if p < 0: R[:, j] = r; P[:, j] = pos
        else: R[:, j] = R[:, p] @ r; P[:, j] = P[:, p] + R[:, p] @ off[j]
    return {n_: i_ for i_, n_ in enumerate(names)}, R, P


def capture(rig, name, a=0, b=None, step=4):
    """Aufnahme auf das eigene Skelett übertragen (120 -> 30 Bilder je Sekunde). Bild 0 der Datei ist die T-Haltung."""
    ix, R, P = bvh(name); n = len(R); sel = np.arange(1 + a * step, n if b is None else min(n, 1 + b * step), step); D = np.empty((len(sel), len(BONES), 3, 3))
    for bi, bn in enumerate(BONES):
        base, S = (bn[:-1], bn[-1]) if bn[-1] in 'LR' and bn != 'hips' else (bn, '')
        if base == 'fing': D[:, bi] = D[:, PI[bi]] @ rig.fist(S, .30); continue
        j = ix[MAP[bn]]; A = np.eye(3)
        if base in NEXT: q = ix[('Left' if S == 'L' else 'Right') + NEXT[base]]; ch = {'armU': 'armL', 'armL': 'hand', 'hand': 'fing', 'legU': 'legL', 'legL': 'foot', 'clav': 'armU'}[base] + S; A = H.rot_between(rig.O[BI[ch]], P[0, q] - P[0, j])
        if base == 'clav': A = np.eye(3)
        D[:, bi] = R[sel, j] @ R[0, j].T @ A
    leg = np.linalg.norm(P[0, ix['LeftLeg']] - P[0, ix['LeftUpLeg']]) + np.linalg.norm(P[0, ix['LeftFoot']] - P[0, ix['LeftLeg']]); k = (rig.thigh + rig.shin) / leg; hipc = (P[sel, ix['LeftUpLeg']] + P[sel, ix['RightUpLeg']]) / 2 * k; mid = (rig.J[BI['legUL']] + rig.J[BI['legUR']]) / 2 - rig.J[0]; root = hipc - D[:, 0] @ mid; return Clip(rig.local(D), root)


def yaw(c, a):
    r = ry(a); c.L[:, 0] = r @ c.L[:, 0]; c.root = c.root @ r.T; return c


def sample(c, t):
    """Clip an beliebigen Zeitpunkten (in Bildern) lesen."""
    t = np.clip(np.asarray(t, float), 0, len(c) - 1); i = np.minimum(t.astype(int), len(c) - 2) if len(c) > 1 else t.astype(int) * 0; f = t - i; j = np.minimum(i + 1, len(c) - 1); r = Clip(mix(c.L[i], c.L[j], f), c.root[i] * (1 - f)[:, None] + c.root[j] * f[:, None]); r.speed = c.speed; return r


def mirror(c):
    m = np.diag([-1., 1, 1]); o = [BI[b[:-1] + {'L': 'R', 'R': 'L'}[b[-1]]] if b[-1] in 'LR' and b != 'hips' else BI[b] for b in BONES]; r = c.copy(); r.L = m @ c.L[:, o] @ m; r.root = c.root * [-1, 1, 1]; return r


def lowpass(L, n):
    """Zyklische Bewegung auf die ersten n Schwingungen beschränken: entfernt Zittern und schließt die Schleife."""
    q = quat(L); f = np.fft.rfft(q, axis=0); f[n + 1:] = 0; return mat(np.fft.irfft(f, len(q), axis=0))


def lowpass_v(v, n): f = np.fft.rfft(v, axis=0); f[n + 1:] = 0; return np.fft.irfft(f, len(v), axis=0)


def cycle(rig, c, frames=32, harm=7, sym=True, log=None):
    """Einen Doppelschritt aus einer Gang- oder Laufaufnahme schneiden: beginnt mit dem Aufsetzen links, links und rechts gleich."""
    d = c.root[-1] - c.root[0]; yaw(c, -np.arctan2(d[0], d[2])); n = len(c); q = quat(c.L[:, [BI[b] for b in ('legUL', 'legLL', 'legUR', 'legLR', 'armUL', 'armUR')]]); best = None
    for T in range(14, min(48, n - 3)):
        for a in range(0, n - T, 1): e = (1 - np.abs((q[a] * q[a + T]).sum(-1))).sum() + (1 - np.abs((q[min(a + 2, n - T - 1)] * q[min(a + 2, n - T - 1) + T]).sum(-1))).sum(); best = min(best or (9, 0, 0), (e + T * 1e-4, a, T))
    _, a, T = best; g = sample(c, a + np.arange(frames * 2) / (frames * 2) * T); v = (c.root[a + T] - c.root[a]) / T * FPS; t = np.arange(frames * 2) / (frames * 2); g.root = g.root - g.root[0] * [1, 0, 1] - np.outer(t * T / FPS, v * [1, 0, 1]); w = np.clip((t - .75) / .25, 0, 1); w = w * w * (3 - 2 * w) * .5; pre = sample(c, a - (1 - t) * T); k = a - (1 - t) * T >= 0
    g.L = lowpass(np.where((k & (w > 0))[:, None, None, None], mix(g.L, pre.L, w), g.L), harm); D, P = rig.world(g.L, g.root); z = P[:, BI['footL'], 2] - g.root[:, 2]; h = P[:, BI['footL'], 1]; s = int(np.argmax(np.where(np.roll(z, -1) < z, z - (h - h.min()) * .8, -9))); g.L = np.roll(g.L, -s, 0); g.root = np.roll(g.root, -s, 0)
    if sym: m = mirror(g); g.L = mix(g.L, np.roll(m.L, len(g) // 2, 0), .5); g.root = (g.root + np.roll(m.root, len(g) // 2, 0)) / 2
    g.L = lowpass(g.L, harm); g.root = lowpass_v(g.root, harm); g = Clip(g.L[::2], g.root[::2], float(np.linalg.norm(v[[0, 2]])) * 1.0, dur=T / FPS, loop=1)
    if log: log('Zyklus', f'{T / FPS:.2f} s, {g.speed:.2f} m/s, Restfehler {_:.3f}')
    return g


def plant(rig, c, thresh=.03, rounds=3, side=0., lift=0.):
    """Füße aufsetzen: Während des Bodenkontakts läuft jeder Fuß exakt mit dem Tempo nach hinten, der tiefste Punkt liegt auf dem Rasen."""
    n = len(c); dt = c.dur / n; v = np.array([side, 0, c.speed]); sm = lambda a, k: (lambda A: A)(np.stack([np.roll(a, i, 0) for i in range(-k, k + 1)]).mean(0))
    for r in range(rounds):
        D, P = rig.world(c.L, c.root); F = {S: rig.feet(D, P, S) for S in 'LR'}; low = {S: F[S][:, :, 1].min(1) for S in 'LR'}; con = {S: rig.contact(F[S], v, dt, thresh) for S in 'LR'}
        any_ = con['L'] | con['R']; g = np.minimum(low['L'], low['R']); g = np.where(any_, g, np.nan); i = np.arange(3 * n); y = np.tile(g, 3); ok = ~np.isnan(y); g = np.interp(i, i[ok], y[ok])[n:2 * n]; c.root[:, 1] -= sm(g, 1) if r == 0 else g * .5; D, P = rig.world(c.L, c.root)
        for S in 'LR':
            f = rig.feet(D, P, S); k = con[S]; w = np.exp(-(f[:, :, 1] - f[:, :, 1].min(1, keepdims=True)) / .008); w /= w.sum(1, keepdims=True); vel = (np.roll(f, -1, 0) - f); err = (vel * (w + np.roll(w, -1, 0))[..., None] / 2).sum(1) + v * dt; err[:, 1] = 0
            if not k.any() or k.all(): continue
            st = int(np.argmax(k & ~np.roll(k, 1))); K = np.roll(k, -st); E = np.roll(err, -st, 0); m = int(np.argmin(K)) if not K.all() else n; cor = np.zeros((n, 3)); cor[1:m] = -np.cumsum(E[:m - 1], 0); cor[:m] -= cor[:m].mean(0); cor[:m, 1] = -np.roll(f[:, :, 1].min(1), -st)[:m] + lift; free = n - m; t = (np.arange(free) + 1) / (free + 1); e = t * t * (3 - 2 * t); cor[m:] = cor[m - 1] * (1 - e)[:, None] + cor[0] * e[:, None]; swing = np.roll(f[:, :, 1].min(1), -st)[m:]; cor[m:, 1] = np.maximum(cor[m:, 1], (.012 + .008 * abs(c.speed)) * np.sin(np.pi * t) ** .7 - swing)
            cor = np.roll(cor, st, 0); rig.reach(c, S, P[:, BI['foot' + S]] + cor, D=D, P=P)
    return c


def slip(rig, c, side=0.):
    """Rutschen des Standfußes in Metern je Schritt und tiefster Punkt unter dem Rasen."""
    D, P = rig.world(c.L, c.root); n = len(c); dt = c.dur / n; out = []
    for S in 'LR':
        f = rig.feet(D, P, S); k = rig.contact(f, np.array([side, 0, c.speed]), dt, .03); w = np.exp(-(f[:, :, 1] - f[:, :, 1].min(1, keepdims=True)) / .008); w /= w.sum(1, keepdims=True); e = ((np.roll(f, -1, 0) - f) * (w + np.roll(w, -1, 0))[..., None] / 2).sum(1) + np.array([side, 0, c.speed]) * dt; k = k & np.roll(k, -1); out.append(np.linalg.norm((e * k[:, None])[:, [0, 2]].sum(0)) if k.any() else 9)
    return max(out), min(rig.feet(D, P, S)[:, :, 1].min() for S in 'LR')


# ---------- Gesetzte Posen ----------
POSE = ('hx', 'hy', 'hz', 'sx', 'sy', 'sz', 'nx', 'ny', 'aLx', 'aLy', 'aLz', 'eL', 'wL', 'aRx', 'aRy', 'aRz', 'eR', 'wR', 'lUx', 'lUy', 'lUz', 'lLx', 'lF', 'rUx', 'rUy', 'rUz', 'rLx', 'rF', 'px', 'py', 'pz', 'cL', 'cR', 'fL', 'fR', 'tL', 'tR')


def pose(rig, **k):
    """Posensprache: Winkel in Rad. Arme und Beine hängen bei 0 gerade nach unten, minus x hebt nach vorn. py = Hüfthöhe (0 = aufrecht)."""
    v = {a: 0. for a in POSE}; v.update(aLz=.14, aRz=-.14, eL=-.25, eR=-.25, lUz=.05, rUz=-.05, fL=.15, fR=.15); v.update(k); return np.array([v[a] for a in POSE])


def grab(rig, S, target, **k):
    """Armwinkel suchen, bei denen die Knöchel der Hand (S = L/R) auf target liegen; k ist die übrige Pose und die Startwerte."""
    base = dict(k); N = [f'a{S}x', f'a{S}y', f'a{S}z', f'e{S}']; x0 = x = np.array([base.get(n, 0.) for n in N], float); at = lambda x: rig.world(*(lambda c: (c.L, c.root))(build(rig, pose(rig, **{**base, **dict(zip(N, x))})[None])))[1][0, BI['fing' + S]] - [0, 0, 0]
    for _ in range(60):
        r = np.concatenate([(at(x) - target) * 10, (x - x0) * .12]); Jc = np.stack([np.concatenate([(at(x + d) - at(x)) * 10 / 1e-4, d * .12 / 1e-4]) for d in np.eye(4) * 1e-4], 1); x = x - np.clip(np.linalg.solve(Jc.T @ Jc + np.eye(4) * .02, Jc.T @ r), -.2, .2); x[3] = np.clip(x[3], -2.45, -.02)
    return {**base, **dict(zip(N, x))}


def build(rig, V):
    """Posenwerte (Bilder, Werte) -> Clip."""
    v = {a: V[:, i] for i, a in enumerate(POSE)}; n = len(V); E = lambda x=0, y=0, z=0: rx(x + np.zeros(n)) @ ry(y + np.zeros(n)) @ rz(z + np.zeros(n)); M = {'hips': E(v['hx'], v['hy'], v['hz'])}; M['spine'] = M['hips'] @ E(v['sx'] * .5, v['sy'] * .5, v['sz'] * .5); M['chest'] = M['spine'] @ E(v['sx'] * .5, v['sy'] * .5, v['sz'] * .5); M['neck'] = M['chest'] @ E(v['nx'] * .45, v['ny'] * .45); M['head'] = M['neck'] @ E(v['nx'] * .55, v['ny'] * .55); D = {b: M[b] for b in M}
    for S, l, sg in (('L', 'l', 1), ('R', 'r', -1)):
        up = -v[f'a{S}x']; el = np.maximum(up, np.abs(v[f'a{S}z'])); lift = .32 * np.clip((el - .5) / 2, 0, 1) + v['c' + S]; D['clav' + S] = M['chest'] @ E(0, 0, sg * lift); A = M['chest'] @ E(v[f'a{S}x'], v[f'a{S}y'], v[f'a{S}z']); F = A @ E(v['e' + S]); W = F @ E(v['w' + S]);
        U = M['hips'] @ E(v[l + 'Ux'], v[l + 'Uy'], v[l + 'Uz']); K = U @ E(v[l + 'Lx']); Ft = K @ E(v[l + 'F']); To = Ft @ E(-v['t' + S])
        for b, m in (('armU', A), ('armL', F), ('hand', W), ('legU', U), ('legL', K), ('foot', Ft), ('toe', To)): D[b + S] = m @ rig.Q[b + S].T if b not in ('foot', 'toe') else m
        D['fing' + S] = D['hand' + S] @ rig.fist(S, v['f' + S] + .1)
    c = Clip(rig.local(np.stack([D[b] for b in BONES], 1)), np.stack([v['px'], rig.hip + v['py'], v['pz']], 1)); return c


def keys(rig, dur, *ks, loop=False, ground=True, stiff=1.):
    """ks: (Zeit, Pose). Weiche Kurven durch die Posen (wie Bezier-Schlüssel), Standfüße bleiben auf dem Rasen."""
    n = int(round(dur * FPS)) + (0 if loop else 1); t = np.arange(n) / FPS; T = np.array([k[0] for k in ks], float); V = np.array([k[1] for k in ks]); m = len(T)
    if loop: T3 = np.concatenate([T - dur, T, T + dur]); V3 = np.concatenate([V, V, V])
    else: T3, V3 = np.concatenate([[T[0] - 1], T, [T[-1] + 1]]), np.concatenate([V[:1], V, V[-1:]])
    d = np.zeros_like(V3); a = np.diff(V3, axis=0) / np.diff(T3)[:, None]; d[1:-1] = np.where(a[1:] * a[:-1] > 0, 2 * a[1:] * a[:-1] / np.where(np.abs(a[1:] + a[:-1]) < 1e-9, 1, a[1:] + a[:-1]), 0) * stiff; i = np.clip(np.searchsorted(T3, t, 'right') - 1, 0, len(T3) - 2); h = (T3[i + 1] - T3[i]); u = ((t - T3[i]) / h)[:, None]; h = h[:, None]; o = (2 * u ** 3 - 3 * u * u + 1) * V3[i] + (u ** 3 - 2 * u * u + u) * h * d[i] + (3 * u * u - 2 * u ** 3) * V3[i + 1] + (u ** 3 - u * u) * h * d[i + 1]
    c = build(rig, o); c.dur = dur; c.loop = int(loop)
    if ground: D, P = rig.world(c.L, c.root); g = np.minimum(*[rig.feet(D, P, S)[:, :, 1].min(1) for S in 'LR']); w = np.ones(n) if ground is True else H.step(o[:, POSE.index('py')], ground - .2, ground); c.root[:, 1] -= g * w + np.minimum(g, 0) * (1 - w)
    return c


def strip(rig, c, path, n=8, size=230, views=('s', 'v')):
    """Kontrollbild: Strichfigur über die Zeit."""
    from PIL import Image, ImageDraw
    D, P = rig.world(c.L, c.root); im = Image.new('RGB', (n * size, size * len(views)), (24, 30, 44)); d = ImageDraw.Draw(im); k = size / 2.35
    for r, vw in enumerate(views):
        for i in range(n):
            f = int(round(i * (len(c) - (0 if getattr(c, 'loop', 0) else 1)) / (n if getattr(c, 'loop', 0) else max(1, n - 1)))) % len(c); q = lambda p: ((i + .5) * size + (p[2] if vw == 's' else p[0]) * k, (r + .9) * size - p[1] * k); d.line([((i + .05) * size, (r + .9) * size), ((i + .95) * size, (r + .9) * size)], fill=(60, 90, 70))
            for j, p in enumerate(PI):
                if p >= 0: d.line([q(P[f, p]), q(P[f, j])], fill=(120, 200, 255) if BONES[j].endswith('L') else (255, 170, 90) if BONES[j].endswith('R') else (230, 230, 230), width=4)
            for S in 'LR': s = rig.feet(D, P, S)[f]; d.line([q(s[0]), q(s[1]), q(s[2])], fill=(200, 255, 61), width=3)
            h = P[f, BI['head']] + D[f, BI['head']] @ np.array([0, .10, .02]); x, y = q(h); d.ellipse([x - .1 * k, y - .12 * k, x + .1 * k, y + .12 * k], outline=(255, 255, 255), width=2)
    im.save(path)
