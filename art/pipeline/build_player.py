"""Körper, Kleidung und Schuhe aller Spieler. Köpfe und Frisuren baut build_heads.py.

Aufruf über art/build.ps1. Ergebnis: client/assets/players.glb, players.json, Texturen *.webp, art/build/players.blend und core.npz (für build_heads.py)
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
import human as H, bl, kit, boots, head, paint as P, players, rig
from human import step, unit, BI
from mesh import M, join, near, lighter, occlusion, adder, export, webp as save, tri, logger, OUT
from PIL import Image

log = logger('log_players.txt'); SIZE = 2048; SHOES = ['boot%d' % i for i in range(len(boots.MODELS))]
LOD = {'jersey': (5200, 2000, 760), 'shorts': (2200, 850, 360), 'sock': (680, 260, 100), 'long': (900, 360, 140), 'glove': (1700, 620, 200), 'tape': (200, 90, 40), 'arm': (2700, 900, 260), 'knee': (520, 200, 80)}


# ---------- Körper, Kleidung, Schuhe ----------
B = H.Body(players.BODY); log('Körper'); parts = kit.build(B, log); J = B.J
for q in parts.values(): kit.flat(q)
extra = kit.keeper(B, log); meta = {'atlas': kit.ATLAS, 'panels': {}, 'boots': list(boots.MODELS), 'builds': [n for n, _ in players.BUILDS]}
seg = lambda a, b: np.linalg.norm(J[a] - J[b])


def folds(q, n, name):
    """Kleine Falten, die für die Stoffrechnung zu fein sind, dazu Säume, Nähte und Kragenband."""
    p = q.p; ring = q.ring[(np.abs(p[q.ring][:, 0] - p[q.ring][:, 1])).sum(1) > 0]; e = p[np.unique(ring)]; from mathutils.kdtree import KDTree
    def dist(pts):
        k = KDTree(len(pts)); [k.insert(x, i) for i, x in enumerate(pts.tolist())]; k.balance(); return np.array([k.find(x)[2] for x in p.tolist()])
    d = dist(e); s = dist(p[np.unique(q.seams)]) if len(q.seams) else np.ones(len(p)); x, y, z = p.T; h = np.zeros(len(p)); ridge = lambda v: 1 - np.sqrt((v * 2 - 1) ** 2 + .015)
    if name == 'jersey':
        a = np.arctan2(z, np.abs(x)); arm = np.stack([np.abs(x) - .165, y - 1.33, z], 1); r = np.linalg.norm(arm, axis=1); h += ridge(P.noise(x * 11 + y * 8 + 7, y * 4.5 - x * 3 + z * 6)) * .0024 * step(y, 1.44, 1.2); h += ridge(P.noise(x * 7 + z * 7, y * 24 + x * 7 + z * 5 + 3)) * .0034 * step(y, 1.22, 1.06) * step(y, .86, .93); h += (P.noise(np.arctan2(arm[:, 1], np.abs(arm[:, 0]) + 1e-3) * 5 + 9 * (z > 0), r * 9 + 2) - .5) * .0085 * np.exp(-r * 9) * step(r, .015, .06)
    if name in ('shorts',): h += ridge(P.noise(x * 13 + z * 9, y * 5 + 4)) * .0032 + ridge(P.noise(x * 6 - y * 8, y * 13 + z * 7)) * .0022
    if name == 'long': h += ridge(P.noise(x * 30 + z * 12, y * 30 - x * 12)) * .003
    hem = .015 if name != 'sock' else .0; h += .0011 * step(d, hem + .0012, hem - .0012) * (hem > 0); h -= .0012 * step(np.abs(d - hem), .0022, .0004) * (hem > 0); h -= .0011 * step(s, .0030, .0004) * (name != 'sock')
    if name == 'jersey': c = step(y, 1.47, 1.49) * step(np.abs(x), .13, .115); h += .0016 * c * step(d, .0185, .0165)
    return h, d, s


hi = {}
for n, q in {**parts, **{k: v for k, v in extra.items()}}.items():
    nn = H.normals(q.p, q.t); h, d, s = folds(q, nn, n); q.edge, q.seam_d = d, s; hi[n] = M(q.p + nn * h[:, None], q.t, q.uv.copy(), q.w); hi[n].loose = np.exp(-d * 9.0) if n in ('jersey', 'shorts') else np.zeros(len(q.p)); hi[n].lab = q.isl
def follow(p, m):
    """Nächster Punkt auf Netz m: Abstand mit Vorzeichen (außen positiv), Normale, Gewichte, Entfernung."""
    i, b = near(m.p, m.t, p); at = lambda a: (a[m.t[i]] * b[..., None]).sum(1); n = unit(at(m.n)); d = p - at(m.p); return (d * n).sum(1), n, at(m.w), np.linalg.norm(d, axis=1)
q = hi['long']; e, n_, _, far = follow(q.p, hi['jersey']); k = step(far, .030, .012); q.p = q.p + n_ * ((np.minimum(e, -.0055) - e) * k)[:, None]; q.n = H.normals(q.p, q.t)      # Unterhemd bleibt unter dem kurzen Ärmel
gap = boots.surface(hi['sock'].p, hi['sock'].t)                              # Schuhe entstehen um Fuß und Stutzen herum
def sock(q): s = q.shape[:-1]; d, n = gap(q); i, b = near(hi['sock'].p, hi['sock'].t, q.reshape(-1, 3)); return d, n, (hi['sock'].w[hi['sock'].t[i]] * b[..., None]).sum(1).reshape(*s, -1)
DENSE = 1.3; shoes = {n: boots.build(B, log, model=m, sock=sock) for n, m in zip(SHOES, boots.MODELS.values())}      # Schuhe bekommen etwas mehr Bildpunkte als der Stoff
for sn, bt in shoes.items(): hi[sn] = M(bt['p'], bt['t'], bt['uv'] * DENSE, bt['w'], bt['n']); hi[sn].lab = -1 - bt['lab']
log('feine Netze', {n: len(m.t) for n, m in hi.items()})

# ---------- Schnittteile im Bild anordnen ----------
isl = []
for n, m in hi.items():
    for i in np.unique(m.lab):
        s = m.lab == i; u = m.uv[s].reshape(-1, 2); q = m.p[m.t[s]].reshape(-1, 3); isl.append([n, i, u.min(0), u.max(0), q.mean(0), s])
log('Teile', [(a[0], (a[3] - a[2]).round(2).tolist()) for a in isl]); A, placed = bl.pack([hi[a[0]].uv[a[5]] for a in isl]); meta['atlas'] = round(A, 4)
for (n, i, lo, hi_, c, s), r in zip(isl, placed):
    m = hi[n]; pos = np.stack([r[..., 0], 1 - r[..., 1]], -1)
    if n in SHOES:                                                          # gleiche Lage im Bild für alle Detailstufen
        a = m.uv[s][0, 0].copy(); b = pos[0, 0].copy()
        for l in shoes[n]['lods']: k = l['lab'] == -1 - i; l.setdefault('at', np.zeros_like(l['uv']))[k] = (l['uv'][k] * DENSE - a) * [1 / A, -1 / A] + b
    m.uv[s] = pos; side = ('L' if c[0] > .1 else 'R' if c[0] < -.1 else '') if n == 'jersey' else ''; key = {'jersey': 'sleeve' + side if side else ('front' if c[2] > 0 else 'back'), 'shorts': 'shorts' + ('F' if c[2] > .0 else 'B') + ('L' if c[0] > 0 else 'R')}.get(n, n + ('' if n not in SHOES else {-1: '', -3: 'Sole', -4: 'Stud'}.get(int(i), 'Lace')))
    q = m.p[m.t[s]].reshape(-1, 3).mean(0); u = pos.reshape(-1, 2) * A; meta['panels'][key] = [round(float(v), 4) for v in (*u.min(0), *np.ptp(u, 0), *u.mean(0), *q)]      # Rechteck, Mitte im Bild, Mitte am Körper (Meter)
log('Bild %.2f m breit' % A)

# ---------- Haut ----------
sm = B.v.copy(); arm, ta, te, tl, tc, col = B.field(B.v, H.WEI); f = lambda k: k[H.QUADS].mean(1); left = f(B.v[:, 0]) > 0; ka = left & (f(arm) > .5) & (f(ta) > .56); kl = left & (f(arm) < .3) & (f(tl) > .62) & (f(tc) < .19); src_uv = head.QUV
def skin(k):
    q = H.QUADS[k]; u = src_uv[k]; t, (p, w) = H.compact(tri(q), [B.v, H.WEI]); w = H.smooth(w, t, 1); return p, t, np.concatenate([u[:, [0, 1, 2]], u[:, [0, 2, 3]]]), w
flat = {}
for n, k in (('arm', ka), ('knee', kl)):
    p, t, su, w = skin(k); key = {}                                                              # Nähte der Vorlage übernehmen
    for tr, uu in zip(t.tolist(), np.round(su, 5).tolist()):
        for a in range(3): b = (a + 1) % 3; e = (min(tr[a], tr[b]), max(tr[a], tr[b])); v = tuple(uu[a] + uu[b]) if tr[a] < tr[b] else tuple(uu[b] + uu[a]); key.setdefault(e, set()).add(v)
    seams = np.array([e for e, v in key.items() if len(v) > 1]).reshape(-1, 2); uv, il = kit.flatten(p, t, seams, lambda q: np.stack([q[:, 2], q[:, 1]], 1)); flat[n] = [p, t, su, w, uv, il]
rects = [(n, flat[n][5] == i) for n in flat for i in np.unique(flat[n][5])]; W, pl = bl.pack([flat[n][4][k] for n, k in rects])
for (n, k), r in zip(rects, pl): flat[n][4][k] = np.stack([r[..., 0], 1 - r[..., 1]], -1)
SK = {n: M(f_[0], f_[1], f_[4], f_[3]) for n, f_ in flat.items()}; m = SK['knee']; tc_ = B.field(m.p, m.w)[4]; m.p = m.p - m.n * (.010 * step(tc_, .104, .124))[:, None]; m.n = H.normals(m.p, m.t); log('Haut', len(rects), 'Inseln, %.2f m' % W)
full = join([SK['arm'], SK['knee']]); su = np.concatenate([flat['arm'][2], flat['knee'][2]]); S = 1024; tr, br = P.raster(full.uv, (S, S)); src = P.linear(np.asarray(Image.open(H.src('middleage_lightskinned_male_diffuse.png')).convert('RGB'), float) / 255); uv_ = P.at(su, tr, br); c = P.sample(src, uv_[..., 0], uv_[..., 1]); mk = tr >= 0; pos = P.at(full.p, tr, br, full.t)
nail = 1; mean = c[mk].mean(0); c = c / mean; g_ = c.mean(-1, keepdims=True); c = np.clip(1 + (g_ - 1) * 1.05 + (c - g_) * .7, .62, 1.3); c = c * (.95 + .1 * P.noise3(pos, 40., 2))[..., None]; hairs = step(P.noise3(pos * [1, .35, 1], 700., 4), .62, .8) * step(pos[..., 1], .75, .5) * .10; c = c * (1 - hairs[..., None]); save('body_c', P.srgb(np.clip(P.spread(c, mk) * .5, 0, 1)), 84)
g = c.mean(-1); h = (g - P.blur(g, 4)) * .0042 + (P.noise3(pos, 900.) - .5) * .00022; NB = P.bump(h * mk, np.tile([0, 0, 1.], (S, S, 1)), W / S)

# ---------- Verschattung, Kleidungsbilder ----------
BIG = {**{n: hi[n] for n in ('jersey', 'shorts', 'sock', 'boot0')}, 'sockR': hi['sock'].mirror(), 'bootR': hi['boot0'].mirror(), 'body': M(B.v, tri(H.QUADS), np.zeros((len(H.QUADS) * 2, 3, 2)), H.WEI)}; inner = B.v.copy(); nb = H.normals(B.v, tri(H.QUADS)); under = (arm < .5) & (col < 0) | (arm >= .5) & (ta < .7); inner = np.where((under & (tc < .12) & (tl < .75) | (tc > .12) & (arm < .3))[:, None], B.v - nb * .014, B.v); BIG['body'].p = inner
occlusion(BIG, skip=('sockR', 'bootR')); log('Verschattung'); ab = BIG['body'].ao
for n in SHOES[1:]: st = {n: hi[n], 'sock': BIG['sock'], 'andere': hi[n].mirror()}; occlusion(st, skip=('sock', 'andere')); hi[n].ao = np.where(hi[n].p[:, 1] > .045, np.maximum(hi[n].ao, .62), hi[n].ao)      # Kragenfalte: volle Verschattung ergäbe dort eine flimmernde Strichlinie
for n in SK: i, b = near(BIG['body'].p, BIG['body'].t, SK[n].p); SK[n].ao = (ab[BIG['body'].t[i]] * b).sum(1)
for n in ('long', 'glove', 'tape'): i, b = near(BIG['body'].p, BIG['body'].t, hi[n].p); hi[n].ao = np.maximum(.55, (ab[BIG['body'].t[i]] * b).sum(1))
hi['sock'].ao = np.maximum(hi['sock'].ao, np.where(hi['sock'].p[:, 1] < .20, .62, .25)); LO = {n: [lighter(m, c) for c in LOD[n]] for n, m in {**hi, **SK}.items() if n not in SHOES}; LO.update({n: [M(l['p'], l['t'], l['at'], l['w'], l['n']) for l in bt['lods']] for n, bt in shoes.items()}); LO = {n: LO[n] for n in [*hi, *SK]}; log('Detailstufen')
low = join([LO[n][0] for n in hi]); big = join([hi[n] for n in hi]); tl_, bl_ = P.raster(low.uv, (SIZE, SIZE)); th, bh = P.raster(big.uv, (SIZE, SIZE)); mask = (tl_ >= 0) & (th >= 0); hn = unit(P.at(big.n, th, bh, big.t)); ln = unit(P.at(low.n, tl_, bl_, low.t)); N = P.tangent(ln, low.p[low.t], low.uv, tl_, bl_, hn); N[~mask] = [0, 0, 1]
own = np.concatenate([np.full(len(hi[n].t), i) for i, n in enumerate(hi)])[np.maximum(th, 0)]; own[th < 0] = -1; ids = {n: i for i, n in enumerate(hi)}; ed = np.concatenate([parts[n].edge if n in parts else extra[n].edge if n in extra else np.ones(len(hi[n].p)) for n in hi]); edge = P.at(ed, th, bh, big.t); pos = P.at(big.p, th, bh, big.t); X, Y, Z = np.moveaxis(pos, -1, 0); aom = .22 + .78 * P.at(big.ao, th, bh, big.t)
G, Bl = np.zeros((SIZE, SIZE)), np.zeros((SIZE, SIZE)); line = lambda d, a, b, s=.0008: step(d, a - s, a + s) * step(d, b + s, b - s)
j = own == ids['jersey']; collar = (Y > 1.46) & (np.abs(X) < .13); G += j * np.where(collar, line(edge, -1, .0165), np.where(Y > 1.12, line(edge, -1, .015), 0)); s = own == ids['shorts']; G += s * line(edge, -1, .013); sw = np.abs(Z - .002) + 9 * (np.abs(X) < .12); Bl += s * step(sw, .030, .028)      # Seitenstreifen der Hose nimmt die Trikotfarbe an
sk = own == ids['sock']; G += sk * (line(edge, -1, .011) + line(edge, .026, .040)) * (Y > .3); 
for sn, bt in shoes.items(): b = own == ids[sn]; first = sum(len(hi[n].t) for n in list(hi)[:ids[sn]]); L4 = P.at(bt['loc'], np.where(b, th - first, 0), bh, bt['t']); pt = np.where(b, bt['lab'][np.clip(th - first, 0, len(bt['lab']) - 1)], 0); ac, li = boots.paint(L4, bt['Z'], pt, bt['model']); G += b * ac; Bl += b * li
gl = own == ids['glove']; G += gl * kit.glove_paint(pos, B); lg = own == ids['long']; G += lg * line(edge, -1, .018); al = np.ones_like(G); img = np.stack([np.clip(aom, 0, 1), np.clip(G, 0, 1), np.clip(Bl, 0, 1)], -1); m8 = th >= 0; save('kit_m', P.spread(img, m8, 10), 86); save('kit_n', P.spread(N, mask, 10) * .5 + .5, 88); meta['regions'] = 'jersey sleeve shorts sock boot long glove band'.split(); log('Kleidungsbilder')

save('body_n', NB[::2, ::2] * .5 + .5, 80); np.savez_compressed(os.path.join(H.ROOT, 'build', 'core.npz'), jp=hi['jersey'].p, jt=hi['jersey'].t, body=BIG['body'].p)

# ---------- Körperbauten: Verschiebung des Grundkörpers, übertragen auf Haut und Kleidung ----------
def shift(shape):
    """Wie weit jeder Punkt des Körpers bei einem anderen Bau versetzt ist. Gelenke, Hals, Hände und Füße bleiben, damit Skelett, Kopf und Schuhe passen."""
    C = H.Body(shape); d = C.v - B.v - H.WEI @ np.array([C.J[b] - J[b] for b in H.BONES]); x, y, z = B.v.T; keep = step(y, .12, .24) * (1 - step(te, .82, 1.0) * (arm > .5)) * (1 - step(y, 1.43, 1.53) * step(np.abs(x), .17, .11)); return H.smooth(d * keep[:, None], H.QUADS, 5)
SHIFT = {n: shift(s) for n, s in players.BUILDS[1:]}; BT = tri(H.QUADS); log('Körperbauten', {n: '%.1f cm' % (np.linalg.norm(d, axis=1).max() * 100) for n, d in SHIFT.items()})
def builds(m, even=0): i, b = near(B.v, BT, m.p); return {n: m.p + (H.smooth((d[BT[i]] * b[..., None]).sum(1), m.t, even) if even else (d[BT[i]] * b[..., None]).sum(1)) for n, d in SHIFT.items()}

# ---------- Skelett, Export ----------
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.scene.render.fps = 30; ar = rig.armature(B); add, meta['tris'] = adder(ar)
REG = {'jersey': 0, 'sleeve': 1, 'shorts': 2, 'sock': 3, 'long': 5, 'glove': 6, 'tape': 7, }
def region(n, m):
    """Kennzahl des Kleidungsstücks je Dreieck; der Shader färbt danach ein."""
    if n in SHOES: return next(l['reg'] for l, x in zip(shoes[n]['lods'], LO[n]) if x is m)      # 4 Schaft, 3,75 Strick und Schnur, 4,25 Sohle und Stollen
    r = np.full(len(m.t), REG[n]); c = m.uv.mean(1) * A
    if n == 'jersey':
        for k in ('sleeveL', 'sleeveR'): x, y, w, h = meta['panels'][k][:4]; r[(c[:, 0] > x) & (c[:, 0] < x + w) & (c[:, 1] > y) & (c[:, 1] < y + h)] = REG['sleeve']
    return r
for k in range(3):
    both = lambda n: [LO[n][k], LO[n][k].mirror()]; rg = lambda ns: [region(n, LO[n][k]) for n in ns]; skin_ = join(both('arm') + both('knee')); add(f'body_{k}', skin_, 'Skin', keys=builds(skin_)); shoe = k == 2      # die gröbste Stufe wirft nur Schatten und trägt deshalb gleich Schuhe
    cloth = join([LO['jersey'][k], LO['shorts'][k]] + both('sock') + (both('boot0') if shoe else [])); add(f'kit_{k}', cloth, 'Kit', rg(['jersey', 'shorts', 'sock', 'sock'] + (['boot0'] * 2 if shoe else [])), builds(cloth, 4)); g = join(both('glove')); add(f'glove_{k}', g, 'Kit', rg(['glove'] * 2)); g = join(both('long')); add(f'long_{k}', g, 'Kit', rg(['long'] * 2), builds(g))
    if not shoe:
        for n in SHOES: add(f'{n}_{k}', join(both(n)), 'Kit', rg([n] * 2))
        add(f'tape_{k}', join(both('tape')), 'Kit', rg(['tape'] * 2))
meta['bones'] = H.BONES; meta['joints'] = {b: np.round(J[b], 4).tolist() for b in H.BONES}
export('players', meta); log('fertig', os.path.getsize(os.path.join(OUT, 'players.glb')) // 1024, 'KB', meta['tris'])
