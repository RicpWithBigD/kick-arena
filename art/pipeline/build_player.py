"""Baut alle Spielermodelle in Blender und exportiert sie als GLB.

Aufruf über art/build.ps1. Ergebnis: client/assets/players.glb, players.json, Texturen *.webp und art/build/players.blend
"""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
import human as H, bl, kit, boots, head, hair, paint as P, players, rig
from human import step, unit, BI
from PIL import Image

T0 = time.time(); log = lambda *a: (print('[%.1f]' % (time.time() - T0), *a, flush=True), open(LOG, 'a', encoding='utf8').write('[%.1f] ' % (time.time() - T0) + ' '.join(map(str, a)) + '\n'))
LOG = os.path.join(H.ROOT, 'build', 'log.txt'); os.makedirs(os.path.dirname(LOG), exist_ok=True); open(LOG, 'w').close()
OUT = os.path.normpath(os.path.join(H.ROOT, '..', 'client', 'assets')); SIZE = 2048
LOD = {'jersey': (5200, 2000, 760), 'shorts': (2200, 850, 360), 'sock': (560, 220, 90), 'boot': (1700, 520, 170), 'long': (900, 360, 140), 'glove': (1700, 620, 200), 'arm': (2700, 900, 260), 'knee': (520, 200, 80), 'head': (7000, 2300, 620)}
save = lambda n, a, q=88: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1')).save(os.path.join(OUT, n + '.webp'), quality=q, method=6)
tri = lambda q: np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])


class M:
    """Netz mit Abwicklung je Ecke (u rechts, v unten) und Punktwerten."""
    def __init__(s, p, t, uv, w, n=None, ao=None, loose=None): s.p, s.t, s.uv, s.w = p, t, uv, w; s.n = H.normals(p, t) if n is None else n; s.ao = np.ones(len(p)) if ao is None else ao; s.loose = np.zeros(len(p)) if loose is None else loose
    def mirror(s):
        k = [H.BONES.index(b[:-1] + {'L': 'R', 'R': 'L'}[b[-1]] if b[-1] in 'LR' and b not in ('hips',) else b) for b in H.BONES]; return M(s.p * [-1, 1, 1], s.t[:, ::-1], s.uv[:, ::-1], s.w[:, k], s.n * [-1, 1, 1], s.ao, s.loose)


def join(ms):
    o = np.cumsum([0] + [len(m.p) for m in ms]); return M(np.concatenate([m.p for m in ms]), np.concatenate([m.t + k for m, k in zip(ms, o)]), np.concatenate([m.uv for m in ms]), *[np.concatenate([getattr(m, a) for m in ms]) for a in ('w', 'n', 'ao', 'loose')])


def near(p, t, q):
    """Nächster Punkt auf einem Netz: Dreieck und Gewichte."""
    from mathutils.bvhtree import BVHTree
    tr = BVHTree.FromPolygons(p.tolist(), t.tolist()); r = [tr.find_nearest(x) for x in q.tolist()]; i = np.array([x[2] for x in r]); c = np.array([list(x[0]) for x in r]); a, b, e = [p[t[i, k]] for k in range(3)]; n = np.cross(b - a, e - a); A = np.maximum((n * n).sum(1), 1e-20); w1 = (np.cross(c - a, e - a) * n).sum(1) / A; w2 = (np.cross(b - a, c - a) * n).sum(1) / A; return i, np.clip(np.stack([1 - w1 - w2, w1, w2], 1), 0, 1)


def lighter(m, count):
    """Weniger Dreiecke bei gleicher Form und Abwicklung; Punktwerte werden vom feinen Netz übernommen."""
    if len(m.t) <= count: return m
    o = bl.mesh('lod', m.p, m.t, m.uv * [1, -1] + [0, 1]); bl.only(o); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = count / len(m.t); d.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d'); p = bl.points(o); t, l = bl.tris(o); uv = bl.loops_uv(o)[l] * [1, -1] + [0, 1]; bl.drop(o)
    i, b = near(m.p, m.t, p); g = lambda a: (a[m.t[i]] * b.reshape(-1, 3, *[1] * (a.ndim - 1))).sum(1); return M(p, t, uv.astype(float), g(m.w), unit(g(m.n)), g(m.ao), g(m.loose))


def occlusion(meshes, skip=(), dist=.32):
    """Umgebungsverschattung je Punkt, mit allen Teilen zusammen gerechnet (Cycles, Grafikkarte)."""
    s = bl.gpu(96); s.world = bpy.data.worlds.new('w'); s.world.light_settings.distance = dist; obs = []
    for n, m in meshes.items(): o = bl.mesh('ao_' + n, m.p, m.t); o.data.materials.append(bl.material('m')); o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT'); obs.append(o)
    for o, (n, m) in zip(obs, meshes.items()):
        if n in skip: continue
        bl.only(o); s.render.bake.target = 'VERTEX_COLORS'; bpy.ops.object.bake(type='AO'); a = np.empty(len(m.p) * 4, 'f4'); o.data.color_attributes['ao'].data.foreach_get('color', a); m.ao = np.clip(a.reshape(-1, 4)[:, 0], 0, 1).astype(float)
    for o in obs: bl.drop(o)


# ---------- Körper, Kleidung, Schuhe ----------
B = H.Body(players.BODY); log('Körper'); parts = kit.build(B, log); J = B.J
for q in parts.values(): kit.flat(q)
bt = boots.build(B, log); extra = kit.keeper(B, log); fine, meta = {}, {'atlas': kit.ATLAS, 'panels': {}}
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
loc, lab = bt['loc'], bt['lab']; mid = bt['p'][bt['t']].mean(1); e = kit.seam_edges(bt['p'], bt['t'], lab, lambda m, a, b: (b < 2) & (m[:, 2] > J['footL'][2] + .0)); d_ = lambda q: q
uvb, islb = kit.flatten(bt['p'], bt['t'], e, lambda q: np.stack([-q[:, 0], q[:, 2]], 1)); k = lab == 2; uvb[k] = np.stack([-loc[bt['t'][k]][:, :, 0], loc[bt['t'][k]][:, :, 2]], -1); islb[k] = -5; hi['boot'] = M(bt['p'], bt['t'], uvb, bt['w']); hi['boot'].lab = islb; log('feine Netze', {n: len(m.t) for n, m in hi.items()})

# ---------- Schnittteile im Bild anordnen ----------
isl = []
for n, m in hi.items():
    for i in np.unique(m.lab):
        s = m.lab == i; u = m.uv[s].reshape(-1, 2); q = m.p[m.t[s]].reshape(-1, 3); isl.append([n, i, u.min(0), u.max(0), q.mean(0), s])
log('Teile', [(a[0], (a[3] - a[2]).round(2).tolist()) for a in isl]); A, placed = bl.pack([hi[a[0]].uv[a[5]] for a in isl]); meta['atlas'] = round(A, 4)
for (n, i, lo, hi_, c, s), r in zip(isl, placed):
    m = hi[n]; pos = np.stack([r[..., 0], 1 - r[..., 1]], -1); m.uv[s] = pos; side = ('L' if c[0] > .1 else 'R' if c[0] < -.1 else '') if n == 'jersey' else ''; key = {'jersey': 'sleeve' + side if side else ('front' if c[2] > 0 else 'back'), 'shorts': 'shorts' + ('F' if c[2] > .0 else 'B') + ('L' if c[0] > 0 else 'R')}.get(n, n + ('' if n != 'boot' or i != -5 else 'Sole'))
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
BIG = {**{n: hi[n] for n in ('jersey', 'shorts', 'sock', 'boot')}, 'sockR': hi['sock'].mirror(), 'bootR': hi['boot'].mirror(), 'body': M(B.v, tri(H.QUADS), np.zeros((len(H.QUADS) * 2, 3, 2)), H.WEI)}; inner = B.v.copy(); nb = H.normals(B.v, tri(H.QUADS)); under = (arm < .5) & (col < 0) | (arm >= .5) & (ta < .7); inner = np.where((under & (tc < .12) & (tl < .75) | (tc > .12) & (arm < .3))[:, None], B.v - nb * .014, B.v); BIG['body'].p = inner
occlusion(BIG, skip=('sockR', 'bootR')); log('Verschattung'); ab = BIG['body'].ao
for n in SK: i, b = near(BIG['body'].p, BIG['body'].t, SK[n].p); SK[n].ao = (ab[BIG['body'].t[i]] * b).sum(1)
for n in ('long', 'glove'): i, b = near(BIG['body'].p, BIG['body'].t, hi[n].p); hi[n].ao = np.maximum(.55, (ab[BIG['body'].t[i]] * b).sum(1))
hi['sock'].ao = np.maximum(hi['sock'].ao, .25); LO = {n: [lighter(m, c) for c in LOD[n]] for n, m in {**hi, **SK}.items()}; log('Detailstufen')
low = join([LO[n][0] for n in hi]); big = join([hi[n] for n in hi]); tl_, bl_ = P.raster(low.uv, (SIZE, SIZE)); th, bh = P.raster(big.uv, (SIZE, SIZE)); mask = (tl_ >= 0) & (th >= 0); hn = unit(P.at(big.n, th, bh, big.t)); ln = unit(P.at(low.n, tl_, bl_, low.t)); N = P.tangent(ln, low.p[low.t], low.uv, tl_, bl_, hn); N[~mask] = [0, 0, 1]
own = np.concatenate([np.full(len(hi[n].t), i) for i, n in enumerate(hi)])[np.maximum(th, 0)]; own[th < 0] = -1; ids = {n: i for i, n in enumerate(hi)}; ed = np.concatenate([parts[n].edge if n in parts else extra[n].edge if n in extra else np.ones(len(hi[n].p)) for n in hi]); edge = P.at(ed, th, bh, big.t); pos = P.at(big.p, th, bh, big.t); X, Y, Z = np.moveaxis(pos, -1, 0); aom = .22 + .78 * P.at(big.ao, th, bh, big.t)
G, Bl = np.zeros((SIZE, SIZE)), np.zeros((SIZE, SIZE)); line = lambda d, a, b, s=.0008: step(d, a - s, a + s) * step(d, b + s, b - s)
j = own == ids['jersey']; collar = (Y > 1.46) & (np.abs(X) < .13); G += j * np.where(collar, line(edge, -1, .0165), np.where(Y > 1.12, line(edge, -1, .015), 0)); s = own == ids['shorts']; G += s * line(edge, -1, .013); sw = np.abs(Z - .002) + 9 * (np.abs(X) < .12); Bl += s * step(sw, .030, .028)      # Seitenstreifen der Hose nimmt die Trikotfarbe an
sk = own == ids['sock']; G += sk * (line(edge, -1, .011) + line(edge, .026, .040)) * (Y > .3); b = own == ids['boot']; L4 = P.at(bt['loc'], np.where(b, th - (own_o := sum(len(hi[n].t) for n in list(hi)[:ids['boot']])), 0), bh, bt['t']); pt = np.where(b, bt['lab'][np.clip(th - own_o, 0, len(bt['lab']) - 1)], 0); ac, li = boots.paint(L4, bt['Z'], pt); G += b * ac; Bl += b * li
gl = own == ids['glove']; G += gl * kit.glove_paint(pos, B); lg = own == ids['long']; G += lg * line(edge, -1, .018); al = np.ones_like(G); img = np.stack([np.clip(aom, 0, 1), np.clip(G, 0, 1), np.clip(Bl, 0, 1)], -1); m8 = th >= 0; save('kit_m', P.spread(img, m8, 10), 86); save('kit_n', P.spread(N, mask, 10) * .5 + .5, 88); meta['regions'] = 'jersey sleeve shorts sock boot long glove'.split(); log('Kleidungsbilder')

# ---------- Köpfe und Haare ----------
atl = hair.atlas(1024); Image.fromarray((atl * 255).astype('u1')).resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, 'hair.webp'), quality=86, method=6); heads, hairs_, meta['chars'] = [], [], []
for i, c in enumerate(players.CHARS):
    v = head.morph(B, c['shape']); p, t, uv, w, lb = head.mesh(B, v); im, inf = head.texture(B, v, c); save(f'head{i}_c', im, 86); hd = M(p, t, uv, w); mk = lambda g: M(g[0], g[1], g[2], np.eye(len(H.BONES))[np.full(len(g[0]), BI['head'])], g[3], g[4], g[5]); gr = hair.groom(B, v, c, inf, log); cp = mk(gr['cap']); la = mk(gr['lash']); grooms = [join([lighter(cp, 1500), mk(gr['cards'][0]), la]), join([lighter(cp, 700), mk(gr['cards'][1])]), lighter(mk(gr['shell']), 320)]
    st = dict(kopf=hd, haar=grooms[2], trikot=hi['jersey'], rumpf=BIG['body']); keep = hd.ao; body_ = BIG['body'].p; hide = H.compact(tri(H.QUADS)[(B.v[H.QUADS].mean(1)[:, 1] < J['neck'][1] - .03).repeat(1).tolist() * 2], [body_]); st['rumpf'] = M(hide[1][0], hide[0], np.zeros((len(hide[0]), 3, 2)), np.zeros((len(hide[1][0]), 1))); occlusion(st, skip=('haar', 'trikot', 'rumpf'), dist=.16)
    eye = np.zeros(len(p), bool); eye[t[lb == 1]] = True; hd.ao = np.where(eye, .75 * hd.ao ** .5 + .1, hd.ao); hd.loose = eye * 1.; skinpart = M(*H.compact(t[lb == 0], [p])[::-1][0], H.compact(t[lb == 0], [p])[0], uv[lb == 0], H.compact(t[lb == 0], [w])[1][0]); skinpart.ao = H.compact(t[lb == 0], [hd.ao])[1][0]; et, (ep, ew, ea) = H.compact(t[lb == 1], [p, w, hd.ao]); ey = M(ep, et, uv[lb == 1], ew, None, ea, np.ones(len(ep)))
    heads.append([join([lighter(skinpart, LOD['head'][k]), lighter(ey, (400, 160, 60)[k])]) for k in range(3)]); hairs_.append(grooms)
    neck = inf['mask'] & (inf['pos'][..., 1] < J['neck'][1] + .02) & (inf['beard'] < .02); tone = P.linear(im[neck]).mean(0); meta['chars'].append({'name': c['name'], 'tone': [round(float(x), 4) for x in tone], 'hair': c['hair'], 'curl': int(c['style'] == 'locken')}); log(c['name'], [len(h.t) for h in heads[-1]], [len(h.t) for h in grooms])
    if i == 0: HN = P.bump(inf['pore'] * .00085, np.tile([0, 0, 1.], (1024, 1024, 1)), .00022); e = int(1024 * head.EYE) + 2; HN[:e, :e] = [0, 0, 1]
save('head_n', HN * .5 + .5, 80); save('body_n', NB[::2, ::2] * .5 + .5, 80)

# ---------- Skelett, Export ----------
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.scene.render.fps = 30; ar = rig.armature(B); tris_ = {}
mats = {n: bl.material(n, (.7, .7, .7)) for n in ('Skin', 'Kit', 'Head', 'Hair')}
REG = {'jersey': 0, 'sleeve': 1, 'shorts': 2, 'sock': 3, 'boot': 4, 'long': 5, 'glove': 6}
def region(n, m):
    """Kennzahl des Kleidungsstücks je Dreieck; der Shader färbt danach ein."""
    r = np.full(len(m.t), REG[n]); c = m.uv.mean(1) * A
    if n == 'jersey':
        for k in ('sleeveL', 'sleeveR'): x, y, w, h = meta['panels'][k][:4]; r[(c[:, 0] > x) & (c[:, 0] < x + w) & (c[:, 1] > y) & (c[:, 1] < y + h)] = REG['sleeve']
    return r
def add(name, m, mat, reg=None):
    ex = np.stack([m.ao, 1 - m.loose], 1)[m.t]; ex[..., 0] = ex[..., 0] if reg is None else np.concatenate(reg)[:, None] / 8; o = bl.mesh(name, m.p, m.t, m.uv * [1, -1] + [0, 1], ex); o.data.normals_split_custom_set_from_vertices(bl.to_b(m.n).tolist()); o.data.materials.append(mats[mat]); w = m.w / np.maximum(m.w.sum(1, keepdims=True), 1e-9); k = np.argsort(-w, 1)[:, :4]; tw = np.take_along_axis(w, k, 1); tw = np.where(tw < .01, 0, tw); tw /= tw.sum(1, keepdims=True)
    for bi, bn in enumerate(H.BONES):
        g = o.vertex_groups.new(name=bn); r, q = np.nonzero((k == bi) & (tw > 0))
        for v, x in zip(r.tolist(), tw[r, q].tolist()): g.add([v], x, 'REPLACE')
    o.parent = ar; o.modifiers.new('Skelett', 'ARMATURE').object = ar; tris_[name] = len(m.t)
for k in range(3):
    both = lambda n: [LO[n][k], LO[n][k].mirror()]; add(f'body_{k}', join(both('arm') + both('knee')), 'Skin'); K1 = ['jersey', 'shorts', 'sock', 'sock', 'boot', 'boot']; K2 = ['long', 'long', 'glove', 'glove']; rg = lambda ns: [region(n, LO[n][k]) for n in ns]; add(f'kit_{k}', join([LO['jersey'][k], LO['shorts'][k]] + both('sock') + both('boot')), 'Kit', rg(K1)); add(f'keeper_{k}', join(both('long') + both('glove')), 'Kit', rg(K2))
    for i in range(len(heads)): add(f'head{i}_{k}', heads[i][k], 'Head'); add(f'hair{i}_{k}', hairs_[i][k], 'Hair')
meta['bones'] = H.BONES; meta['joints'] = {b: np.round(J[b], 4).tolist() for b in H.BONES}; meta['tris'] = tris_
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'players.glb'), export_format='GLB', export_yup=True, export_animations=False, export_materials='PLACEHOLDER', export_texcoords=True, export_normals=True, export_tangents=False, export_vertex_color='NONE', export_skins=True, export_influence_nb=4, export_morph=False, export_def_bones=False, export_meshopt_compression_enable=True)
json.dump(meta, open(os.path.join(OUT, 'players.json'), 'w'), separators=(',', ':')); os.makedirs(os.path.join(H.ROOT, 'build'), exist_ok=True); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(H.ROOT, 'build', 'players.blend'), compress=True); log('fertig', os.path.getsize(os.path.join(OUT, 'players.glb')) // 1024, 'KB', tris_)
