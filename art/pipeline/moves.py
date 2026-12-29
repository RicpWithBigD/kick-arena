"""Alle Bewegungen von Kick Arena. Teils aus Bewegungsaufnahmen (CMU), teils aus gesetzten Schlüsselposen.

Neue Bewegung: Eintrag in library() ergänzen, dann art/build.ps1 aufrufen. Name = Name im Spiel (client/moves.js).
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import human as H, motion as M
from motion import Clip, FPS, pose, keys, capture, sample, mirror, rx, ry, rz, mix, mat
from human import BI, BONES, step

LEGS = [BI[b + s] for s in 'LR' for b in ('legU', 'legL', 'foot', 'toe')]


def amplify(c, k, bones):
    """Ausschlag um die mittlere Haltung vergrößern."""
    q = M.quat(c.L[:, bones]); m = H.unit(q.mean(0)); a = M.mat(m); d = M.T_(a) @ M.mat(q); v = M.quat(d); v = np.where(v[..., 3:] < 0, -v, v); ang = 2 * np.arccos(np.clip(v[..., 3], -1, 1)); ax = H.unit(v[..., :3]); h = ang * k / 2; c.L[:, bones] = a @ M.mat(np.concatenate([ax * np.sin(h)[..., None], np.cos(h)[..., None]], -1)); return c


def lean(rig, c, spine=0., hips=0., neck=0.):
    """Oberkörper neigen, der Blick bleibt vorn."""
    for b, a in (('hips', hips), ('spine', spine / 2), ('chest', spine / 2), ('neck', neck / 2), ('head', neck / 2)): c.L[:, BI[b]] = c.L[:, BI[b]] @ rx(a)
    return c


def natural(rig, c):
    """Tempo, bei dem der Fuß von sich aus am wenigsten rutscht."""
    best = (9, 1)
    for v in np.arange(.2, 11, .1):
        c.speed = v; s = M.slip(rig, c)[0]
        D, P = rig.world(c.L, c.root); f = rig.feet(D, P, 'L'); j = np.argmin(f[:, :, 1], 1); k = f[:, :, 1].min(1) < f[:, :, 1].min() + .03; g = (np.roll(f, -1, 0) - f)[np.arange(len(c)), j, 2] * len(c) / c.dur; best = min(best, (abs(np.median(g[k & np.roll(k, -1)]) + v), v))
    return best[1]


def shot(rig, name, a, b, contact, scale=1.):
    """Schuss aus der Aufnahme: Bilder a..b, Ballkontakt bei contact, Blick in Schussrichtung, ohne Fortbewegung."""
    c = capture(rig, name, a, b); i = contact - a; f = c.L[i, 0] @ np.array([0, 0, 1.]); D, P = rig.world(c.L, c.root); v = P[i + 1, BI['footR']] - P[i - 1, BI['footR']]; M.yaw(c, -np.arctan2(v[0], v[2]) * .8 - np.arctan2(f[0], f[2]) * .2); t = np.arange(len(c)); D, P = rig.world(c.L, c.root); s = rig.feet(D, P, 'L')[:, 1]; hold = 1 / (1 + np.exp(-(8 - np.abs(t - i - 3)))); drift = np.stack([np.polyval(np.polyfit(t, c.root[:, k], 2), t) for k in (0, 1, 2)], 1); c.root[:, [0, 2]] -= drift[:, [0, 2]]
    D, P = rig.world(c.L, c.root); g = np.minimum(*[rig.feet(D, P, S)[:, :, 1].min(1) for S in 'LR']); c.root[:, 1] -= np.convolve(np.pad(g, 2, 'edge'), np.ones(5) / 5, 'valid'); q = c.L[:, 0] @ np.array([0, 0, 1.]); yw = np.unwrap(np.arctan2(q[:, 0], q[:, 2])); ex = np.clip(yw - yw[i], -9, 9) * step(t, i + 3, len(c) - 3) * .85; c.L[:, 0] = ry(-ex) @ c.L[:, 0]; c.dur = (len(c) - 1) / FPS; c.contact = i / FPS; c.loop = 0; return c


def looped(c, blend):
    """Aufnahme ohne Takt (Stehen) zur Schleife machen: Ende in den Anfang überblenden."""
    n = len(c) - blend; w = np.clip((np.arange(n) - (n - blend)) / blend, 0, 1); w = w * w * (3 - 2 * w); L, r = c.L[blend:].copy(), c.root[blend:].copy(); k = np.arange(n - blend, n); L[k] = mix(L[k], c.L[k - (n - blend)], w[k]); r[k] = r[k] * (1 - w[k])[:, None] + c.root[k - (n - blend)] * w[k][:, None]; o = Clip(L, r); o.dur = n / FPS; o.loop = 1; return o


def calm(c, sway=.30, harm=5, blend=50):
    """Ruhiges Stehen aus einer Aufnahme: Haltung der ruhigsten Stelle, Gewichtsverlagerung gedämpft und ohne schnelle Anteile, dazu Atmung."""
    c = looped(c, blend); n = len(c); q = M.quat(c.L); m = q[:60].mean(0, keepdims=True); m /= np.linalg.norm(m, axis=-1, keepdims=True); L = M.lowpass(mix(np.repeat(mat(m), n, 0), c.L, np.full(n, sway)), harm)
    r = c.root[:60].mean(0) + (M.lowpass_v(c.root, harm) - c.root.mean(0)) * sway; a = 2 * np.pi * np.arange(n) / n * 2; b = np.sin(a) + .22 * np.sin(2 * a + .6)                            # zwei Atemzüge je Schleife
    for bone, x in (('spine', -.006), ('chest', -.020), ('neck', .016), ('head', .008)): L[:, BI[bone]] = L[:, BI[bone]] @ rx(x * b)
    for S, k in (('L', 1), ('R', -1)): L[:, BI['clav' + S]] = L[:, BI['clav' + S]] @ rz(k * .022 * b); L[:, BI['armU' + S]] = L[:, BI['armU' + S]] @ rz(-k * .014 * b); L[:, BI['armL' + S]] = L[:, BI['armL' + S]] @ rx(-.02 * np.sin(a - .8))
    return Clip(L, r, dur=n / FPS, loop=1)


def shuffle(rig, v=2.0, T=.36, low=-.13, name=''):
    """Seitschritt nach links in tiefer Haltung, Füße kreuzen nie."""
    n = 16; t = np.arange(n) / n; s2 = np.sin(4 * np.pi * t); V = np.array([pose(rig, py=low, hx=.12, sx=.22, nx=-.2, aLx=-.45, aRx=-.45, aLz=.42, aRz=-.42, eL=-1.05, eR=-1.05, px=.02 * np.sin(2 * np.pi * k), sz=.03 * np.sin(2 * np.pi * k), lUx=-.4, rUx=-.4, lLx=.8, rLx=.8, lF=-.4, rF=-.4) for k in t]); c = M.build(rig, V); c.dur = T; c.loop = 1; c.speed = 0; c.root[:, 1] += .012 * s2; duty = .56; tr = v * T * duty
    for S, off, x0 in (('L', 0., .25), ('R', .5, -.25)):
        u = (t + off) % 1; st = u < duty; e = (u - duty) / (1 - duty); e_ = e * e * (3 - 2 * e); x = np.where(st, x0 + tr * (.5 - u / duty), x0 + tr * (-.5 + e_)); y = np.where(st, 0, .055 * np.sin(np.pi * np.clip(e, 0, 1))); J = rig.J[BI['foot' + S]]; tg = np.stack([x, J[1] + y, np.full(n, J[2] + .01)], 1); yw = ry(np.full(n, .22 if S == 'L' else -.22)); D, P = rig.world(c.L, c.root); rig.reach(c, S, tg, foot=yw, toe=np.broadcast_to(np.eye(3), (n, 3, 3)), D=D, P=P)
    c.side = v; return c


def library(rig, log=print):
    K, p = {}, lambda **k: pose(rig, **k)
    # ---- Fortbewegung (Aufnahmen) ----
    for n, src in (('walk', '07_01'), ('jog', '35_17'), ('run', '16_45')): c = M.cycle(rig, capture(rig, src)); K[n] = M.plant(rig, c)
    s = M.cycle(rig, capture(rig, '16_45')); amplify(s, 1.22, LEGS); amplify(s, 1.32, [BI[b + x] for x in 'LR' for b in ('armU', 'armL', 'clav')]); amplify(s, 1.3, [BI[b] for b in ('hips', 'spine', 'chest')]); lean(rig, s, spine=.13, hips=.05, neck=-.15); s.dur = .47; s.speed = natural(rig, s); log('Sprint natürlich bei %.1f m/s' % s.speed); K['sprint'] = M.plant(rig, s, thresh=.045)
    b = K['walk'].copy(); amplify(b, .50, LEGS); amplify(b, .6, [BI[q + x] for x in 'LR' for q in ('armU', 'armL')]); b.dur = 1.2; b.speed = b.speed * .5 * 1.1 / 1.2; K['stroll'] = M.plant(rig, b)
    b = K['walk'].copy(); b.L, b.root = b.L[::-1].copy(), b.root[::-1].copy() * [1, 1, 1]; lean(rig, b, spine=.12, neck=-.1); b.speed = -b.speed; K['back'] = M.plant(rig, b)
    b = K['jog'].copy(); b.L, b.root = b.L[::-1].copy(), b.root[::-1].copy(); lean(rig, b, spine=.03, hips=.04, neck=-.05); b.speed = -b.speed; K['backrun'] = M.plant(rig, b)
    K['sideL'] = shuffle(rig); K['sideR'] = mirror(K['sideL']); K['sideR'].side = -K['sideL'].side
    c = calm(capture(rig, '77_02')); c.root[:, [0, 2]] -= c.root[:, [0, 2]].mean(0); f = (c.L[:, 0] @ np.array([0, 0, 1.])).mean(0); M.yaw(c, -np.arctan2(f[0], f[2])); D, P = rig.world(c.L, c.root)
    for S in 'LR': a = P[:, BI['foot' + S]]; tg = np.tile(a.mean(0), (len(c), 1)); tg[:, 1] = rig.J[BI['foot' + S]][1]; yw = np.arctan2(*(D[:, BI['foot' + S]] @ np.array([0, 0, 1.])).mean(0)[[0, 2]]); yw = np.clip(yw, -.21, .21); c.root[:, 1] = c.root[:, 1] if S == 'R' else c.root[:, 1] - (c.root[:, 1].max() - rig.hip + .015); D, P = rig.world(c.L, c.root); rig.reach(c, S, tg, foot=ry(np.full(len(c), yw)), toe=np.broadcast_to(np.eye(3), (len(c), 3, 3)), D=D, P=P)
    K['idle'] = c
    def arms(c, sides, **k):                                 # ruhiges Stehen, aber mit gesetzten Armen (Menü)
        a = M.build(rig, p(**k)[None]); o = c.copy()
        for S in sides:
            for b in ('armU', 'armL', 'hand', 'fing'): o.L[:, BI[b + S]] = a.L[0, BI[b + S]]
        return o
    K['carry'] = arms(c, 'L', **M.grab(rig, 'L', [.375, .905, .085], aLx=.30, aLy=.1, aLz=.50, eL=-.95, wL=0., fL=.35)); K['akimbo'] = arms(c, 'LR', **M.grab(rig, 'R', [-.175, 1.035, .055], **M.grab(rig, 'L', [.175, 1.035, .055], aLx=.45, aLy=-.4, aLz=.85, eL=-1.75, aRx=.45, aRy=.4, aRz=-.85, eR=-1.75, fL=.7, fR=.7)))
    b_ = dict(hx=-.20, sx=.30, nx=-.05, py=-.16, lUx=-.62, lLx=.52, lF=-.02, lUz=.12, rUx=-.42, rLx=1.22, rF=-.35, rUz=-.16, rUy=-.25, sy=.12, aLx=.10, aLz=.72, eL=-.85, aRx=-.55, aRz=-.62, eR=-.95); K['brake'] = keys(rig, .2, (0, p(**b_)), (.2, p(**b_)))
    r0 = dict(py=-.06, hx=.10, sx=.20, nx=-.12, lUx=-.40, rUx=-.34, lLx=.62, rLx=.58, lF=-.32, rF=-.34, lUz=.16, rUz=-.16, lUy=.15, rUy=-.15, aLx=-.32, aRx=-.36, aLz=.34, aRz=-.34, eL=-1.0, eR=-1.05); K['ready'] = keys(rig, 1.1, (0, p(**r0)), (.28, p(**{**r0, 'lUx': -.50, 'rUx': -.44, 'lLx': .80, 'rLx': .76, 'lF': -.40, 'rF': -.42, 'px': .03, 'aLx': -.38, 'eL': -1.12})), (.55, p(**{**r0, 'px': 0.})), (.83, p(**{**r0, 'lUx': -.50, 'rUx': -.44, 'lLx': .80, 'rLx': .76, 'lF': -.40, 'rF': -.42, 'px': -.03, 'aRx': -.42, 'eR': -1.16})), loop=True)
    # ---- Ball ----
    K['shoot'] = shot(rig, '11_01', 97, 117, 101); K['pass'] = shot(rig, '10_05', 71, 90, 74); c = capture(rig, '11_01', 91, 95); w = shot(rig, '11_01', 91, 104, 101); i = 4; K['wind'] = Clip(np.repeat(w.L[i:i + 1], 7, 0), np.repeat(w.root[i:i + 1], 7, 0), dur=.2, loop=0)
    st = dict(lUx=-.22, lLx=.42, lF=-.2, sx=.18, aLz=.62, aRz=-.55, eL=-.7, eR=-.75, hx=.04); K['touch'] = keys(rig, .42, (0, p(**st, rUx=-.15, rLx=.4)), (.10, p(**st, rUx=-.62, rLx=.62, rUy=-.95, rUz=-.10, rF=-.28, sy=.12, aLx=-.2)), (.20, p(**st, rUx=-.30, rLx=.62, rUy=-.85, rUz=-.10, rF=-.22, sy=-.05, aLx=.1)), (.42, p(**st, rUx=-.10, rLx=.30, rF=-.18)))
    c13 = capture(rig, '13_39'); top = int(np.argmax(c13.root[:, 1])); c = capture(rig, '13_39', top - 5, top + 16); f = (c.L[:, 0] @ np.array([0, 0, 1.])).mean(0); M.yaw(c, -np.arctan2(f[0], f[2])); c.root[:, [0, 2]] -= c.root[:, [0, 2]].mean(0); D, P = rig.world(c.L, c.root); lo = np.minimum(*[rig.feet(D, P, S)[:, :, 1].min(1) for S in 'LR']); air = np.maximum(lo, 0); c.root[:, 1] -= lo - air * .52; t = np.arange(len(c)); nod = -.35 * step(t, 5, 1) + .55 * step(t, 4, 7) * step(t, 13, 8); c.L[:, BI['chest']] = c.L[:, BI['chest']] @ rx(nod * .6); c.L[:, BI['neck']] = c.L[:, BI['neck']] @ rx(nod * .5); c.dur = (len(c) - 1) / FPS; c.contact = 5 / FPS; c.loop = 0; K['header'] = c
    K['trick'] = keys(rig, .44, (0, p(lUx=-.3, lLx=.5, lF=-.2, rUx=-.35, rLx=.6, sx=.2, aLz=.5, aRz=-.5, eL=-.8, eR=-.8)), (.10, p(lUx=-.35, lLx=.62, lF=-.27, rUx=-.95, rLx=.75, rUz=.30, rF=.1, hy=.25, sx=.22, sy=.15, sz=-.12, aLz=.95, aRz=-.6, eL=-.6, eR=-.9, px=.03)), (.22, p(lUx=-.45, lLx=.80, lF=-.35, rUx=-.80, rLx=.50, rUz=-.55, rUy=-.3, hy=-.25, sx=.25, sy=-.2, sz=.14, aLz=.6, aRz=-1.0, eL=-.9, eR=-.6, px=-.05)), (.33, p(lUx=-.05, lLx=.65, lF=.2, rUx=-.50, rLx=.70, rUz=-.35, rF=-.2, sx=.25, aLz=.5, aRz=-.7, eL=-1.0, eR=-.9, px=-.04)), (.44, p(lUx=-.55, lLx=.75, rUx=-.1, rLx=.35, rF=-.15, sx=.2, aLz=.4, aRz=-.4, eL=-1.1, eR=-1.1)))
    # ---- Zweikampf ----
    sl = dict(hx=-1.02, sx=.50, sy=.28, nx=.35, rUx=-.62, rLx=.10, rF=.30, lUx=-.66, lUy=1.35, lUz=.30, lLx=1.95, lF=.5, aLx=1.05, aLz=.75, eL=-.25, wL=-.7, aRx=-.55, aRz=-1.15, eR=-.45)
    K['tackle'] = keys(rig, .95, (0, p(lUx=-.6, lLx=1.0, rUx=-.7, rLx=.35, sx=-.05, hx=-.2, py=-.12, aLz=.5, aRz=-.7, eL=-.8, eR=-.8)), (.10, p(**{**sl, 'py': -.62, 'hx': -.82})), (.20, p(**{**sl, 'py': -.785})), (.42, p(**{**sl, 'py': -.785, 'rUx': -.50, 'rLx': .22, 'sx': .58, 'aRz': -.95})), (.60, p(hx=-.45, sx=.75, nx=-.2, py=-.66, lUx=-1.2, lUy=.7, lLx=2.35, lUz=.35, rUx=-1.25, rLx=1.45, rF=-.1, aLx=.55, aLz=.5, eL=-.15, wL=-.9, aRx=-.7, aRz=-.5, eR=-.6)), (.95, p(hx=.1, sx=.45, nx=-.25, py=-.18, lUx=-1.0, lLx=1.35, lF=-.35, rUx=-.15, rLx=.75, rF=.2, aLx=-.2, aRx=-.4, aLz=.4, aRz=-.4, eL=-.9, eR=-.9)), ground=-.15)
    K['fall'] = keys(rig, 1.15, (0, p(hx=.25, sx=.35, lUx=-.5, lLx=.8, rUx=.3, rLx=.6, aLx=-.6, aRx=-.7, aLz=.5, aRz=-.5, eL=-.5, eR=-.5, py=-.08)), (.14, p(hx=.75, sx=.35, nx=-.4, lUx=-.55, lLx=1.35, rUx=.12, rLx=.75, aLx=-1.7, aRx=-1.8, aLz=.45, aRz=-.45, eL=-.5, eR=-.45, wL=-.5, wR=-.5, py=-.38)), (.30, p(hx=1.36, sx=.02, nx=-.55, lUx=-.25, lLx=.55, lUz=.2, rUx=.02, rLx=.25, lF=.8, rF=.9, aLx=-1.95, aRx=-2.1, aLz=.75, aRz=-.7, eL=-1.25, eR=-1.15, wL=-.4, wR=-.4, py=-.80)), (.52, p(hx=1.42, hz=.05, sx=-.05, nx=-.35, lUx=-.12, lLx=.35, lUz=.25, rUx=.02, rLx=.18, lF=.9, rF=1.0, aLx=-2.0, aRx=-2.2, aLz=.8, aRz=-.7, eL=-1.35, eR=-1.2, wL=-.3, wR=-.3, py=-.825)), (.80, p(hx=1.05, sx=.10, nx=-.45, lUx=-1.75, lLx=2.0, rUx=-.75, rLx=1.75, lF=.2, rF=.7, aLx=-1.35, aRx=-1.4, aLz=.3, aRz=-.3, eL=-.25, eR=-.2, wL=-1.0, wR=-1.0, py=-.53)), (1.15, p(hx=.25, sx=.55, nx=-.4, lUx=-1.15, lLx=1.25, lF=-.35, rUx=.05, rLx=.75, rF=.2, aLx=-.5, aRx=-.5, eL=-.7, eR=-.7, py=-.2)), ground=-.25)
    # ---- Jubel und Enttäuschung ----
    c = capture(rig, '13_39', top - 13, top + 11); f = (c.L[:, 0] @ np.array([0, 0, 1.])).mean(0); M.yaw(c, -np.arctan2(f[0], f[2])); c.root[:, [0, 2]] -= c.root[:, [0, 2]].mean(0); D, P = rig.world(c.L, c.root); lo = np.minimum(*[rig.feet(D, P, S)[:, :, 1].min(1) for S in 'LR']); c.root[:, 1] -= lo - np.maximum(lo, 0) * .72; n = len(c); u = np.arange(n); up = step(u, 5, 12) * step(u, n - 1, n - 7); arms = M.build(rig, np.array([p(aLx=-.4 - 2.45 * k, aRx=-.5 - 2.5 * k, aLz=.35, aRz=-.3, eL=-1.5 + 1.15 * k, eR=-1.6 + 1.35 * k, fL=1.2, fR=1.2) for k in up]))
    for b in [BI[q + x] for x in 'LR' for q in ('clav', 'armU', 'armL', 'hand', 'fing')]: c.L[:, b] = arms.L[:, b]
    w = 5; k = np.arange(w) / w; c.L[-w:] = mix(c.L[-w:], np.repeat(c.L[:1], w, 0), k); c.root[-w:] = c.root[-w:] * (1 - k)[:, None] + c.root[0] * k[:, None]; c.dur = n / FPS; c.loop = 1; K['cheer0'] = c
    a = dict(sx=.14, nx=-.15, aLx=-.12, aRx=-.12, eL=-.12, eR=-.12, fL=.05, fR=.05); run = [(-.95, 1.25, -.1), (-.45, .55, -.2), (-.10, .45, 0), (.05, 1.0, .3)]; K['cheer1'] = keys(rig, .92, *[(i * .23, p(**a, aLz=1.52 + .16 * np.sin(i * 1.57), aRz=-1.52 + .16 * np.sin(i * 1.57), sz=.14 * np.sin(i * 1.57), hz=-.06 * np.sin(i * 1.57), lUx=run[i][0], lLx=run[i][1], lF=run[i][2], rUx=run[(i + 2) % 4][0], rLx=run[(i + 2) % 4][1], rF=run[(i + 2) % 4][2])) for i in range(4)], loop=True)
    a = dict(lUx=-.42, lLx=.62, lF=-.24, lUz=.12, rUx=.12, rLx=.42, rF=.05, rUz=-.12, aLx=-.35, aLz=.45, eL=-1.55, fL=1.3, fR=1.3, nx=-.1); K['cheer2'] = keys(rig, 1.0, (0, p(**a, sx=.02, sy=.25, aRx=-1.55, aRz=-.55, eR=-2.05, py=0.)), (.16, p(**a, sx=-.04, sy=.38, aRx=-1.95, aRz=-.50, eR=-2.15)), (.34, p(**{**a, 'lUx': -.62, 'lLx': .95, 'lF': -.37, 'rUx': -.02, 'rLx': .75}, sx=.26, sy=-.18, aRx=-.62, aRz=-.32, eR=-1.5)), (.55, p(**{**a, 'lUx': -.55, 'lLx': .85, 'lF': -.34}, sx=.20, sy=-.10, aRx=-.75, aRz=-.34, eR=-1.65)), (.80, p(**a, sx=.06, sy=.18, aRx=-1.35, aRz=-.5, eR=-1.95)), loop=True)
    a = dict(lUx=-.10, lLx=.18, lF=-.06, lUz=.16, rUx=-.06, rLx=.14, rF=-.06, rUz=-.16, fL=.05, fR=.05); K['cheer3'] = keys(rig, 1.6, (0, p(**a, sx=-.16, nx=-.30, aLx=-1.10, aRx=-1.10, aLz=1.15, aRz=-1.15, eL=-.45, eR=-.45, wL=.3, wR=.3)), (.40, p(**a, sx=-.22, nx=-.38, aLx=-2.35, aRx=-2.35, aLz=.70, aRz=-.70, eL=-.22, eR=-.22)), (.80, p(**a, sx=-.18, nx=-.34, aLx=-2.65, aRx=-2.65, aLz=.62, aRz=-.62, eL=-.12, eR=-.12, sy=.10)), (1.20, p(**a, sx=-.20, nx=-.36, aLx=-2.30, aRx=-2.30, aLz=.75, aRz=-.75, eL=-.25, eR=-.25, sy=-.10)), loop=True)
    a = dict(lUx=-.08, lLx=.14, lF=-.06, rUx=.02, rLx=.10, rF=-.12, lUz=.12, rUz=-.12, aLx=.28, aRx=.28, aLz=.62, aRz=-.62, aLy=-.9, aRy=.9, eL=-1.62, eR=-1.62, wL=-.3, wR=-.3); K['sad'] = keys(rig, 3.2, (0, p(**a, sx=.22, nx=.42)), (1.1, p(**a, sx=.27, nx=.50, ny=.12)), (2.2, p(**a, sx=.23, nx=.40, ny=-.16)), loop=True)
    K['wall'] = keys(rig, 2., (0, p(sx=.06, aLx=-.40, aRx=-.40, aLz=-.30, aRz=.30, eL=-.62, eR=-.62, lUz=.03, rUz=-.03, lUx=-.06, rUx=-.06, lLx=.12, rLx=.12, lF=-.06, rF=-.06)), (1., p(sx=.08, aLx=-.40, aRx=-.40, aLz=-.30, aRz=.30, eL=-.64, eR=-.64, lUz=.03, rUz=-.03, lUx=-.06, rUx=-.06, lLx=.12, rLx=.12, lF=-.06, rF=-.06)), loop=True)
    # ---- Inszenierung: Torjubel, Umarmung, Enttäuschung, Reaktionen ----
    head = lambda y=1.70, z=.03, **k: M.grab(rig, 'R', [-.085, y, z], **M.grab(rig, 'L', [.085, y, z], **{**dict(aLx=-2.5, aLy=.25, aLz=.75, eL=-2.1, aRx=-2.5, aRy=-.25, aRz=-.75, eR=-2.1, fL=.35, fR=.35), **k}))
    st = dict(lUx=-.10, lLx=.20, lF=-.10, lUz=.11, rUx=-.05, rLx=.16, rF=-.10, rUz=-.11)
    K['ohno'] = keys(rig, 2.6, (0, p(**head(sx=-.05, nx=-.10, **st))), (.7, p(**head(sx=-.12, nx=-.22, **st))), (1.5, p(**head(sx=.20, nx=.10, sy=.10, **st))), (2.1, p(**head(sx=.24, nx=.14, sy=-.06, **st))), loop=True)
    sq = dict(hx=.42, sx=.55, py=-.47, lUx=-2.05, rUx=-1.98, lUz=.24, rUz=-.24, lUy=.2, rUy=-.2, lLx=2.18, rLx=2.12, lF=-.52, rF=-.52, aLx=-1.30, aRx=-1.34, aLy=-.35, aRy=.35, aLz=.12, aRz=-.12, eL=-1.95, eR=-1.98, fL=.5, fR=.5)
    K['squat'] = keys(rig, 3.0, (0, p(**{**sq, 'nx': .42})), (1.0, p(**{**sq, 'nx': .52, 'sx': .60})), (2.0, p(**{**sq, 'nx': .36, 'ny': .12})), loop=True)
    gl = dict(aLx=.05, aRx=.08, aLz=.16, aRz=-.16, eL=-.22, eR=-.25); K['gloom'] = keys(rig, 2.4, (0, p(**gl, sx=.20, nx=.46)), (.8, p(**gl, sx=.23, nx=.52, ny=.10)), (1.6, p(**gl, sx=.20, nx=.44, ny=-.10)), loop=True)
    K['finger'] = keys(rig, .7, *[(i * .175, p(sx=.05, sy=.10 * np.sin(i * 1.571), nx=-.18, aRx=-.95 + .08 * np.sin(i * 1.571), aRz=-2.35, eR=-.18, fR=.95, aLx=-.35 + .55 * np.sin(i * 1.571), aLz=.30, eL=-1.45, fL=1.1)) for i in range(4)], loop=True)
    kn = dict(lUx=-.18, rUx=-.10, lLx=1.93, rLx=1.86, lUz=.20, rUz=-.20, lF=.85, rF=.85)
    K['slide'] = keys(rig, 3.4, (0, p(hx=-.18, sx=.10, py=-.16, lUx=-.62, lLx=1.10, lF=-.2, rUx=-.25, rLx=1.00, rF=.2, aLx=-.6, aRx=-.6, aLz=.7, aRz=-.7, eL=-.9, eR=-.9, fL=1.2, fR=1.2)),
        (.17, p(**kn, hx=-.20, sx=.02, nx=-.1, py=-.47, aLx=-.55, aRx=-.55, aLz=1.05, aRz=-1.05, eL=-.7, eR=-.7, fL=1.2, fR=1.2)), (.50, p(**kn, hx=-.40, sx=-.16, nx=-.12, py=-.50, aLx=-.42, aRx=-.42, aLz=1.45, aRz=-1.45, eL=-.18, eR=-.18, fL=.1, fR=.1)),
        (1.15, p(**kn, hx=-.36, sx=-.18, nx=-.20, py=-.49, aLx=-.55, aRx=-.55, aLz=1.62, aRz=-1.62, eL=-.15, eR=-.15, fL=.1, fR=.1)), (1.55, p(**kn, hx=-.12, sx=.12, nx=-.12, py=-.46, aLx=-.30, aRx=-.30, aLz=.55, aRz=-.55, eL=-1.75, eR=-1.75, fL=1.4, fR=1.4)),
        (1.85, p(**kn, hx=-.22, sx=-.12, nx=-.30, py=-.47, aLx=.05, aRx=.05, aLz=.62, aRz=-.62, eL=-1.35, eR=-1.35, fL=1.4, fR=1.4)), (2.6, p(**kn, hx=-.20, sx=-.14, nx=-.34, py=-.47, aLx=-.02, aRx=-.02, aLz=.66, aRz=-.66, eL=-1.45, eR=-1.45, fL=1.4, fR=1.4)), (3.4, p(**kn, hx=-.22, sx=-.10, nx=-.28, py=-.47, aLx=.03, aRx=.03, aLz=.62, aRz=-.62, eL=-1.38, eR=-1.38, fL=1.4, fR=1.4)), ground=-.12)
    arm = lambda dy=0., **k: M.grab(rig, 'R', [-.035, 1.40 + dy, .55], **M.grab(rig, 'L', [.075, 1.13 + dy, .52], **{**dict(aLx=-1.0, aLy=-.55, aLz=.30, eL=-.95, aRx=-1.35, aRy=.55, aRz=-.20, eR=-.75, fL=.2, fR=.2, sx=.13, nx=.06, ny=.30, lUz=.10, rUz=-.10), **k}))
    lo = dict(lUx=-.30, lLx=.48, lF=-.24, rUx=-.18, rLx=.42, rF=-.28); up = dict(lUx=-.12, lLx=.16, lF=-.08, rUx=.02, rLx=.12, rF=-.12)
    K['hug'] = keys(rig, 1.3, (0, p(**arm(-.04, **lo))), (.30, p(**arm(.03, sz=.05, **up))), (.65, p(**arm(-.04, **lo))), (.95, p(**arm(.03, sz=-.05, **up))), loop=True)
    pr = dict(aLy=.75, aRy=-.75, fL=0., fR=0., cL=.20, cR=.20, **st); K['protest'] = keys(rig, 1.7, (0, p(**{**pr, 'cL': 0., 'cR': 0.}, aLx=-.2, aRx=-.2, aLz=.3, aRz=-.3, eL=-.5, eR=-.5)), (.28, p(**pr, sx=.10, nx=-.08, aLx=-.50, aRx=-.50, aLz=.62, aRz=-.62, eL=-1.02, eR=-1.02)), (.62, p(**pr, sx=.12, nx=-.05, ny=.24, aLx=-.42, aRx=-.42, aLz=.70, aRz=-.70, eL=-.92, eR=-.92)), (1.0, p(**pr, sx=.10, nx=-.05, ny=-.24, aLx=-.54, aRx=-.54, aLz=.62, aRz=-.62, eL=-1.08, eR=-1.08)), (1.7, p(**pr, sx=.08, nx=.05, aLx=-.40, aRx=-.40, aLz=.55, aRz=-.55, eL=-.85, eR=-.85)))
    cp = lambda w: p(**M.grab(rig, 'R', [-w, 1.33, .34], **M.grab(rig, 'L', [w, 1.33, .34], aLx=-.7, aLy=-.4, aLz=.35, eL=-1.35, aRx=-.7, aRy=.4, aRz=-.35, eR=-1.35, fL=0., fR=0., sx=.06, **st))); K['clap'] = keys(rig, .47, (0, cp(.03)), (.23, cp(.15)), loop=True)
    ro = dict(lUz=.30, rUz=-.30, lUy=.2, rUy=-.2, fL=1.45, fR=1.45); K['roar'] = keys(rig, 1.5, (0, p(**ro, py=-.12, hx=.10, sx=.32, nx=-.05, lUx=-.62, rUx=-.62, lLx=1.0, rLx=1.0, lF=-.45, rF=-.45, aLx=-.75, aRx=-.75, aLz=.35, aRz=-.35, eL=-1.95, eR=-1.95)), (.28, p(**ro, py=-.05, hx=-.05, sx=-.16, nx=-.34, lUx=-.30, rUx=-.30, lLx=.52, rLx=.52, lF=-.20, rF=-.20, aLx=.12, aRx=.12, aLz=.66, aRz=-.66, eL=-1.35, eR=-1.35)), (.95, p(**ro, py=-.05, hx=-.05, sx=-.19, nx=-.38, sy=.05, lUx=-.32, rUx=-.32, lLx=.55, rLx=.55, lF=-.20, rF=-.20, aLx=.06, aRx=.06, aLz=.70, aRz=-.70, eL=-1.45, eR=-1.45)), loop=True)
    # ---- Jubel aus den Saisons (Reihenfolge und Namen: CHEERS in shared/roster.js) ----
    sa = lambda y, z, **k: p(**{**st, **M.grab(rig, 'R', [-.105, y, z], aRx=-1.2, aRy=-.5, aRz=-1.25, eR=-2.2, fR=.05), 'aLx': .04, 'aLz': .13, 'eL': -.12, 'fL': .5, **k}); down = p(**{**st, 'aLx': .04, 'aLz': .13, 'eL': -.12, 'aRx': .04, 'aRz': -.13, 'eR': -.14, 'fL': .5, 'fR': .5, 'sx': -.04})
    K['salute'] = keys(rig, 2.4, (0, down), (.32, sa(1.735, .085, sx=-.09, nx=-.06)), (.95, sa(1.745, .09, sx=-.11, nx=-.10)), (1.60, sa(1.735, .085, sx=-.09, nx=-.06)), (1.78, sa(1.62, .36, sx=.02, nx=.04)), (1.98, down), loop=True)
    bow = lambda x, y, z, **k: p(**{**dict(lUx=-.42, lLx=.50, lF=-.10, lUz=.20, rUx=.10, rLx=.42, rF=-.10, rUz=-.26, py=-.05, fL=1.3), **M.grab(rig, 'R', [x, y, z], aRx=-1.2, aRy=.3, aRz=-1.0, eR=-1.9, fR=1.2), 'aLx': -.55, 'aLz': 1.72, 'eL': -.04, **k})
    K['archer'] = keys(rig, 2.2, (0, bow(.20, 1.46, .34, sy=.25, sz=-.08, ny=.70, nx=-.10)), (.70, bow(-.16, 1.52, .20, sy=-.05, sz=-.14, sx=-.06, ny=.85, nx=-.16)), (1.10, bow(-.17, 1.52, .19, sy=-.07, sz=-.15, sx=-.07, ny=.85, nx=-.18)), (1.22, bow(-.36, 1.60, .02, sy=-.22, sz=-.10, sx=-.12, ny=.85, nx=-.20, fR=.1)), (1.65, bow(-.30, 1.55, .08, sy=-.15, sz=-.08, sx=-.06, ny=.80, nx=-.20, fR=.2)), loop=True)
    fx = lambda y, w, **k: p(**{**st, 'lUz': .22, 'rUz': -.22, **M.grab(rig, 'R', [-w, y, .06], **M.grab(rig, 'L', [w, y, .06], aLx=-.3, aLy=-1.2, aLz=1.35, eL=-2.0, fL=1.45, aRx=-.3, aRy=1.2, aRz=-1.35, eR=-2.0, fR=1.45)), **k})
    K['flex'] = keys(rig, 1.9, (0, fx(1.62, .46, sx=.04, nx=-.05)), (.30, fx(1.70, .36, sx=-.10, nx=-.16)), (.75, fx(1.71, .355, sx=-.12, nx=-.14, ny=.45)), (.95, fx(1.63, .45, sx=.02, nx=-.05, ny=.10)), (1.25, fx(1.70, .36, sx=-.10, nx=-.16, ny=-.10)), (1.65, fx(1.71, .355, sx=-.12, nx=-.14, ny=-.45)), loop=True)
    dc = lambda d, arm, **k: p(hz=.17 * d, sz=-.24 * d, hy=.22 * d, sy=-.30 * d, sx=.08, nx=-.08, px=.055 * d, lUx=-.26 - .16 * d, lLx=.52 + .30 * d, lF=-.26, rUx=-.26 + .16 * d, rLx=.52 - .30 * d, rF=-.26, lUz=.20, rUz=-.20, aLx=-1.05 - arm * d, aRx=-1.05 + arm * d, aLz=.42, aRz=-.42, eL=-1.35, eR=-1.35, fL=1.2, fR=1.2, **k)
    K['dance'] = keys(rig, 1.12, (0, dc(1, .30)), (.14, dc(.35, .1, py=-.05)), (.28, dc(-1, .30)), (.42, dc(-.35, .1, py=-.05)), (.56, dc(1, -.75)), (.70, dc(.35, -.2, py=-.05)), (.84, dc(-1, -.75)), (.98, dc(-.35, -.2, py=-.05)), loop=True)
    gd = lambda b, **k: p(**{**dict(hx=.74, sx=-.10, nx=-.62, lUx=-.86, lLx=.24, lF=-.12, lUz=.03, rUx=.36, rLx=.22, rF=.75, rUz=-.08, aLx=-.10, aRx=-.10, aLz=1.50, aRz=-1.50, eL=-.06, eR=-.06, fL=.05, fR=.05), 'sz': .16 * b, 'sy': .10 * b, **k})
    K['glide'] = keys(rig, 2.0, (0, gd(0)), (.5, gd(1, py=-.01)), (1.0, gd(0)), (1.5, gd(-1, py=-.01)), loop=True)
    hr = lambda y, z, **k: p(**{**st, **M.grab(rig, 'R', [-.055, y, z], **M.grab(rig, 'L', [.055, y, z], aLx=-1.0, aLy=-.5, aLz=.75, eL=-1.7, fL=.75, aRx=-1.0, aRy=.5, aRz=-.75, eR=-1.7, fR=.75)), 'cL': .35, 'cR': .35, **k})
    K['heart'] = keys(rig, 2.0, (0, hr(1.36, .20, sx=.05, nx=.10)), (.45, hr(1.45, .32, sx=-.02, nx=-.05)), (1.0, hr(1.39, .23, sx=.03, nx=.04)), (1.45, hr(1.46, .33, sx=-.03, nx=-.06)), loop=True)
    # ---- Jubel aus dem Shop ----
    lauf = M.grab(rig, 'L', [.180, 1.04, .05], **M.grab(rig, 'R', [-.120, 1.675, .030], aRx=-1.2, aRy=-.5, aRz=-1.35, eR=-2.3, fR=.10, aLx=.45, aLy=-.4, aLz=.85, eL=-1.75, fL=.7)); er = lambda out=0., **k: p(**{**st, 'lUz': .16, 'rUz': -.16, **lauf, 'aRz': lauf['aRz'] - out, **k})
    K['ear'] = keys(rig, 2.6, (0, er(.10, sx=.02, nx=-.04)), (.45, er(sz=-.14, sy=.20, sx=.10, ny=.40, px=-.03)), (1.10, er(sz=-.17, sy=.24, sx=.12, nx=.02, ny=.50, px=-.035)), (1.50, er(.10, sx=.02, nx=-.05)), (1.90, er(sz=-.10, sy=-.22, sx=.08, ny=-.30, px=-.02)), (2.30, er(sz=-.12, sy=-.24, sx=.09, ny=-.34, px=-.02)), loop=True)
    rb = lambda l, r, **k: p(**{**dict(lUx=-.10, rUx=-.10, lLx=.20, rLx=.20, lF=-.10, rF=-.10, lUz=.14, rUz=-.14, fL=.05, fR=.05, aLx=l[0], aLy=l[1], aLz=l[2], eL=l[3], aRx=r[0], aRy=-r[1], aRz=-r[2], eR=r[3]), **k}); U, Q, W_ = (-1.57, 0., 1.50, -1.57), (1.45, 0., 1.45, -1.50), (0., 0., .16, -1.57)      # Unterarm hoch, hängend, nach vorn
    ks = [(0., rb(U, Q, sy=.22, ny=-.35)), (.40, rb(Q, U, sy=-.22, ny=.35)), (.80, rb(W_, Q, sy=0., sz=.14, ny=.55, px=.03)), (1.20, rb(W_, W_, sx=.24, nx=.05)), (1.60, rb(U, U, sy=.20, nx=-.10, py=-.05, lUx=-.28, rUx=-.28, lLx=.52, rLx=.52, lF=-.24, rF=-.24)), (2.00, rb(Q, W_, sy=-.20, sz=-.14, ny=-.55, px=-.03))]
    K['robot'] = keys(rig, 2.4, *[(t_ + d, v) for t_, v in ks for d in (0., .24)], loop=True)      # jede Haltung steht kurz, dann ein Ruck zur nächsten
    ke = lambda **k: p(**{**dict(py=-.42, hx=-.02, lUx=-1.52, lLx=1.56, lF=-.06, lUz=.13, rUx=.10, rLx=1.50, rF=.85, rUz=-.10), **k})
    K['kneel'] = keys(rig, 3.0, (0, ke(sx=.36, nx=.34, **M.grab(rig, 'R', [-.03, 1.36, .20], aRx=-.5, aRy=.6, aRz=-.3, eR=-2.0, fR=1.4), aLx=-.62, aLz=.22, eL=-.70, fL=.6)), (.70, ke(sx=.40, nx=.40, **M.grab(rig, 'R', [-.03, 1.36, .20], aRx=-.5, aRy=.6, aRz=-.3, eR=-2.0, fR=1.4), aLx=-.62, aLz=.22, eL=-.72, fL=.6)), (1.20, ke(sx=-.10, nx=-.40, aLx=-2.45, aRx=-2.45, aLz=.42, aRz=-.42, eL=-.20, eR=-.20, fL=1.2, fR=1.2)), (2.10, ke(sx=-.14, nx=-.46, aLx=-2.60, aRx=-2.60, aLz=.50, aRz=-.50, eL=-.10, eR=-.10, fL=1.2, fR=1.2)), (2.55, ke(sx=.12, nx=0., aLx=-1.2, aRx=-1.3, aLz=.35, aRz=-.35, eL=-1.2, eR=-1.5, fL=1.0, fR=1.4)), loop=True)
    gt = lambda d, n_=0., **k: p(**{**dict(lUx=-.52, lLx=.60, lF=-.08, lUz=.26, rUx=.06, rLx=.52, rF=-.20, rUz=-.24, py=-.06, sx=-.12, sy=.18, sz=.10, nx=.12), **M.grab(rig, 'R', [-.035 - .03 * d, 1.09 - .075 * d, .235], **M.grab(rig, 'L', [.44 + n_, 1.30 + n_ * .4, .27], aLx=-.75, aLy=-.3, aLz=.75, eL=-1.35, fL=.85, aRx=-.25, aRy=.6, aRz=-.35, eR=-1.45, fR=.9)), **k})
    K['guitar'] = keys(rig, 1.44, (0, gt(-1, nx=-.10)), (.18, gt(1, nx=.34)), (.36, gt(-1, -.05, nx=-.05)), (.54, gt(1, -.05, nx=.34)), (.72, gt(-1, -.12, nx=-.14, sx=-.18)), (.90, gt(1, -.12, nx=.30, sx=-.16)), (1.08, gt(-1, .02, nx=-.08)), (1.26, gt(1, .02, nx=.34)), loop=True)
    # ---- Schiedsrichter: nur der Oberkörper wird benutzt ----
    q0 = dict(aLz=.16, eL=-.25); one = lambda n, *k, d=1.2, loop=False: K.__setitem__(n, keys(rig, d, *[(t_, p(**q0, **v)) for t_, v in k], loop=loop))
    one('card', (0, dict(aRx=-.6, aRz=-.1, eR=-1.6)), (.28, dict(aRx=-3.02, aRz=-.10, eR=-.12, sx=-.05, fR=.9)), (1.2, dict(aRx=-3.0, aRz=-.08, eR=-.06, sx=-.04, fR=.9))); wh = M.grab(rig, 'R', [-.03, 1.635, .15], aRx=-.75, aRy=.6, aRz=-.25, eR=-2.1, fR=1.0); one('whistle', (0, {**wh, 'eR': -1.6}), (.15, {**wh, 'sx': -.03}), (1.2, wh)); one('warn', (0, dict(aRx=-1.55, eR=-.55, sx=.1, fR=1.1)), (.2, dict(aRx=-1.25, eR=-.75, sx=.12, fR=1.1)), (.4, dict(aRx=-1.55, eR=-.55, sx=.1, fR=1.1)), (.6, dict(aRx=-1.25, eR=-.75, sx=.12, fR=1.1)), d=.8, loop=True); one('point', (0, dict(aRx=-.8, aRz=-.2, eR=-.8)), (.22, dict(aRx=-1.62, aRz=-.16, eR=-.04, sy=.15, fR=.2)), (1.2, dict(aRx=-1.58, aRz=-.16, eR=-.04, sy=.13, fR=.2))); pk = M.grab(rig, 'R', [.05, 1.34, .19], aRx=-.35, aRy=.7, aRz=-.2, eR=-1.8, nx=.32, fR=.6); one('pocket', (0, {**pk, 'eR': -1.3, 'nx': .1}), (.25, pk), (1.2, pk))
    # ---- Torwart ----
    g = dict(hx=.18, sx=.32, nx=-.32, lUx=-.62, rUx=-.62, lUz=.26, rUz=-.26, lUy=.25, rUy=-.25, lLx=.98, rLx=.98, lF=-.42, rF=-.42, aLx=-.62, aRx=-.62, aLz=.52, aRz=-.52, eL=-.98, eR=-.98, wL=.2, wR=.2, fL=-.05, fR=-.05); g2 = {**g, 'lUx': -.72, 'rUx': -.72, 'lLx': 1.16, 'rLx': 1.16, 'lF': -.50, 'rF': -.50, 'aLx': -.55, 'aRx': -.55}; K['kready'] = keys(rig, .9, (0, p(**g)), (.22, p(**{**g2, 'px': .02})), (.45, p(**g)), (.67, p(**{**g2, 'px': -.02})), loop=True); K['kstepL'] = shuffle(rig, 2.2, .34, -.16); K['kstepR'] = mirror(K['kstepL']); K['kstepR'].side = -2.2
    fly = dict(hz=-1.40, sx=-.05, sz=-.22, aLx=-2.95, aRx=-2.75, aLz=.10, aRz=-.10, eL=-.08, eR=-.18, fL=-.15, fR=-.15, nx=-.1)
    K['kdiveL'] = keys(rig, .75, (0, p(**{**g, 'hz': -.30, 'lUx': -.8, 'lLx': 1.3, 'rUx': -.25, 'rLx': .4, 'aLx': -1.3, 'aRx': -1.2, 'eL': -.7, 'eR': -.7, 'py': -.2})), (.13, p(**{**fly, 'hz': -.95, 'aLx': -2.3, 'aRx': -2.1, 'eL': -.35, 'eR': -.4}, lUx=-.65, lLx=1.1, rUx=.05, rLx=.12, rF=.5, py=-.40)), (.30, p(**fly, lUx=-.75, lLx=1.25, lF=.4, rUx=.10, rLx=.20, rF=.6, py=-.55)), (.75, p(**{**fly, 'hz': -1.46, 'eL': -.2, 'eR': -.35}, lUx=-.55, lLx=1.0, lF=.4, rUx=0., rLx=.35, rF=.6, py=-.60)), ground=False)
    dn = dict(hz=-1.48, sx=.25, aLx=-2.05, aRx=-1.75, eL=-.75, eR=-1.1, aLz=.1, aRz=0., lUx=-.75, lLx=1.25, rUx=-.45, rLx=1.0, lF=.3, rF=.3, nx=.1); K['kdownL'] = keys(rig, .5, (0, p(**{**dn, 'sx': .05, 'aLx': -2.5, 'aRx': -2.3, 'eL': -.35, 'eR': -.6}, py=-.76)), (.25, p(**dn, py=-.80)), (.5, p(**dn, py=-.80)), ground=False)
    K['kupL'] = keys(rig, .42, (0, p(**dn, py=-.80)), (.18, p(hz=-.75, hx=.5, sx=.4, nx=-.4, lUx=-1.55, lLx=2.2, rUx=-1.25, rLx=1.75, lF=-.2, rF=-.3, aLx=-1.1, aLz=.6, eL=-.3, aRx=-.9, aRz=-.3, eR=-.7, py=-.52)), (.42, p(**{**g2, 'hx': .35, 'sx': .4, 'lUx': -.95, 'rUx': -.95, 'lLx': 1.45, 'rLx': 1.45}, py=-.2)), ground=-.22)
    for n in ('kdive', 'kdown', 'kup'): K[n + 'R'] = mirror(K[n + 'L'])
    K['kjump'] = keys(rig, .7, (0, p(**{**g2, 'aLx': -1.4, 'aRx': -1.4, 'eL': -.7, 'eR': -.7}, py=-.15)), (.14, p(sx=-.12, nx=-.3, aLx=-2.98, aRx=-2.98, aLz=.12, aRz=-.12, eL=-.10, eR=-.10, fL=-.1, fR=-.1, lUx=-.55, lLx=1.05, rUx=.05, rLx=.25, lF=.5, rF=.6, py=.05)), (.42, p(sx=-.10, nx=-.3, aLx=-2.95, aRx=-2.95, aLz=.12, aRz=-.12, eL=-.12, eR=-.12, fL=-.1, fR=-.1, lUx=-.42, lLx=.85, rUx=.02, rLx=.35, lF=.4, rF=.5, py=.05)), (.70, p(**{**g, 'aLx': -1.8, 'aRx': -1.8, 'eL': -.6, 'eR': -.6}, py=-.1)), ground=False)
    hold = lambda y, **k: M.grab(rig, 'R', [-.105, y, .36], **M.grab(rig, 'L', [.105, y, .36], aLx=-.4, aLy=-.2, aLz=.1, eL=-1.2, aRx=-.4, aRy=.2, aRz=-.1, eR=-1.2, fL=.5, fR=.5, lUx=-.15, lLx=.28, lF=-.13, rUx=-.05, rLx=.22, rF=-.17, lUz=.1, rUz=-.1, **k)); K['khold'] = keys(rig, 1.6, (0, p(**hold(1.12, sx=.16, nx=.05))), (.8, p(**hold(1.13, sx=.12))), loop=True); return K


def slim(path):
    """Unveränderliche Kanäle (Skalierung, Lage aller Knochen außer der Hüfte) aus der GLB entfernen: ein Drittel der Größe."""
    import json, struct
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); data = b[28 + n:]; hip = [i for i, x in enumerate(j['nodes']) if x.get('name') == 'hips'][0]; use = {}; acc = lambda i: use.setdefault(i, len(use))
    for a in j['animations']:
        a['channels'] = [c for c in a['channels'] if c['target']['path'] == 'rotation' or (c['target']['path'] == 'translation' and c['target']['node'] == hip)]; sm = []
        for c in a['channels']: s = dict(a['samplers'][c['sampler']]); s['input'], s['output'] = acc(s['input']), acc(s['output']); c['sampler'] = len(sm); sm.append(s)
        a['samplers'] = sm
    for s in j.get('skins', []):
        if 'inverseBindMatrices' in s: s['inverseBindMatrices'] = acc(s['inverseBindMatrices'])
    A, V, out, full = [], [], b'', 0
    for i in use:
        a = dict(j['accessors'][i]); v = dict(j['bufferViews'][a['bufferView']]); a['bufferView'] = len(V); x = v.get('extensions', {}).get('EXT_meshopt_compression'); src = x or v; raw = data[src.get('byteOffset', 0):src.get('byteOffset', 0) + src['byteLength']]
        if x: x = dict(x, byteOffset=len(out)); v = dict(v, byteOffset=full, extensions={'EXT_meshopt_compression': x}); full += (v['byteLength'] + 3) // 4 * 4
        else: v = dict(v, byteOffset=len(out))
        out += raw + b'\0' * (-len(raw) % 4); A.append(a); V.append(v)
    j['accessors'], j['bufferViews'] = A, V; j['buffers'][0]['byteLength'] = len(out)
    if len(j['buffers']) > 1: j['buffers'][1]['byteLength'] = full
    t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4); open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(t) + len(out)) + struct.pack('<I4s', len(t), b'JSON') + t + struct.pack('<I4s', len(out), b'BIN\0') + out)


if __name__ == '__main__':
    import json
    import bpy, bl, rig as R, players
    from bpy_extras import anim_utils
    OUT = os.path.normpath(os.path.join(H.ROOT, '..', 'client', 'assets')); bl.reset(); B = H.Body(players.BODY); rg = M.Rig(B); K = library(rg); ar = R.armature(B); C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0.]]); info = {}; ar.animation_data_create()
    for b in ar.pose.bones: b.rotation_mode = 'QUATERNION'
    Rb = [np.array(ar.data.bones[b].matrix_local.to_3x3()) for b in BONES]
    for n, c in K.items():
        d_ = max(1, round(c.dur * FPS)) / FPS; c.speed *= c.dur / d_; c.side = getattr(c, 'side', 0) * c.dur / d_; c.dur = d_; L, r, loop = c.L, c.root, getattr(c, 'loop', 0)      # ganze Bilder, sonst fehlt der Schleife das Ende
        if loop: L, r = np.concatenate([L, L[:1]]), np.concatenate([r, r[:1]])
        a = bpy.data.actions.new(n); slot = a.slots.new('OBJECT', ar.name); bag = anim_utils.action_ensure_channelbag_for_slot(a, slot); t = np.linspace(0, c.dur * FPS, len(r))
        def curve(path, i, v, grp): f = bag.fcurves.new(path, index=i, group_name=grp); f.keyframe_points.add(len(v)); f.keyframe_points.foreach_set('co', np.stack([t, v], 1).astype('f4').ravel()); f.keyframe_points.foreach_set('interpolation', np.full(len(v), 1, 'i4')); f.update()
        for i, b in enumerate(BONES):
            q = M.quat(Rb[i].T @ (C.T @ L[:, i] @ C) @ Rb[i])
            for k, j in enumerate((3, 0, 1, 2)): curve(f'pose.bones["{b}"].rotation_quaternion', k, q[:, j], b)
        loc = (r - rg.J[0]) @ C @ Rb[0]
        for k in range(3): curve('pose.bones["hips"].location', k, loc[:, k], 'hips')
        tr = ar.animation_data.nla_tracks.new(); tr.name = n; s = tr.strips.new(n, 0, a); s.action_slot = slot; s.name = n; info[n] = {k: round(float(getattr(c, k)), 4) for k in ('dur', 'speed', 'side', 'contact', 'loop') if getattr(c, k, 0)}
    f = os.path.join(OUT, 'moves.glb'); bl.precise(place=18); bpy.ops.export_scene.gltf(filepath=f, export_format='GLB', export_yup=True, export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_frame_step=1, export_optimize_animation_size=True, export_optimize_animation_keep_anim_armature=True, export_meshopt_compression_enable=True, export_skins=True, export_anim_slide_to_zero=True); slim(f); json.dump(info, open(os.path.join(OUT, 'moves.json'), 'w'), separators=(',', ':')); os.makedirs(os.path.join(H.ROOT, 'build'), exist_ok=True); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(H.ROOT, 'build', 'moves.blend'), compress=True); print('[fertig]', len(K), 'Bewegungen', os.path.getsize(f) // 1024, 'KB')
