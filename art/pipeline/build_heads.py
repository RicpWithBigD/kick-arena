"""Gesichter, Frisuren und Stirnband: Bausteine, die sich im Spiel frei kombinieren lassen.

Aufruf über art/build.ps1 heads, braucht das Ergebnis von build_player.py. Ergebnis: client/assets/heads.glb, heads.json, face*_c, head_n, scalp, hair (.webp)
Alle Gesichter teilen sich Netz, Abwicklung und Gewichte; gespeichert ist je Gesicht nur die Verschiebung der Punkte.
Zusatz '-- kurz' überspringt die Gesichtsbilder (zum Ausprobieren von Frisuren).
"""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
import human as H, bl, head, hair, paint as P, players, rig
from human import step, unit, BI
from mesh import M, join, near, lighter, occlusion, export, OUT, webp, tri, logger
from PIL import Image

log = logger('log_heads.txt'); QUICK = 'kurz' in sys.argv; B = H.Body(players.BODY); J = B.J; ONES = lambda n, b: np.eye(len(H.BONES))[np.full(n, BI[b])]
core = np.load(os.path.join(H.ROOT, 'build', 'core.npz')); LOD = ((7000, 400), (2300, 160), (620, 60)); log('Körper')

# ---------- Gesichter ----------
verts = [head.morph(B, c['shape']) for c in players.FACES]; nets = [head.mesh(B, v) for v in verts]; p0, t, uv, w, lab = nets[0]; meta = {'faces': [], 'styles': list(hair.STYLES)}
hd = M(p0, t, uv, w); hide = H.compact(tri(H.QUADS)[np.tile(B.v[H.QUADS].mean(1)[:, 1] < J['neck'][1] - .03, 2)], [core['body']]); occlusion(dict(kopf=hd, trikot=M(core['jp'], core['jt'], np.zeros((len(core['jt']), 3, 2)), np.zeros((len(core['jp']), 1))), rumpf=M(hide[1][0], hide[0], np.zeros((len(hide[0]), 3, 2)), np.zeros((len(hide[1][0]), 1)))), skip=('trikot', 'rumpf'), dist=.16); log('Verschattung')
eye = np.zeros(len(p0), bool); eye[t[lab == 1]] = True; hd.ao = np.where(eye, .75 * hd.ao ** .5 + .1, hd.ao); hd.loose = eye * 1.
def part(k): f, (ids,) = H.compact(t[lab == k], [np.arange(len(p0))]); return M(p0[ids], f, uv[lab == k], w[ids], None, hd.ao[ids], hd.loose[ids]), ids
parts = [part(0), part(1)]; heads = []
for l in LOD:
    keys = [[] for _ in nets]; out = []
    for (m, ids), n in zip(parts, l):
        q = lighter(m, n); i, b = near(m.p, m.t, q.p); at = lambda p: (p[ids][m.t[i]] * b[..., None]).sum(1); r = q.p - at(p0); out.append(q)
        for k, net in zip(keys, nets): k.append(at(net[0]) + r)
    heads.append((join(out), {c['name']: np.concatenate(k) for c, k in list(zip(players.FACES, keys))[1:]}))
log('Gesichter', [len(h[0].t) for h in heads])
trims = []
for i, (c, v) in enumerate(zip(players.FACES, verts)):
    im, inf = head.texture(B, v, c) if not QUICK else (None, None)
    if im is not None:
        webp(f'face{i}_c', im, 84); neck = inf['mask'] & (inf['pos'][..., 1] < J['neck'][1] + .02) & (inf['beard'] < .02); tone = P.linear(im[neck]).mean(0); face = inf['mask'] & (inf['beard'] < .1); meta['faces'].append({'name': c['name'], 'tone': [round(float(x), 4) for x in tone], 'hair': c['hair']})
        if i == 0: HN = P.bump(inf['pore'] * .00085, np.tile([0, 0, 1.], (1024, 1024, 1)), .00022); e = int(1024 * head.EYE) + 2; HN[:e, :e] = [0, 0, 1]; webp('head_n', HN * .5 + .5, 80)
    mk = lambda g: M(g[0], g[1], g[2], ONES(len(g[0]), 'head'), *g[3:]); full = [mk(hair.lashes(v))]; lite = []
    if c.get('full'): cards = hair.whiskers(B, v, c['full']); full.append(mk(hair.strip(cards))); lite = [mk(hair.strip(cards[::4], 2.1, 3))]
    trims.append([join(full)] + ([join(lite)] if lite else [])); log(c['name'], [len(x.t) for x in trims[-1]])
if QUICK: meta['faces'] = json.load(open(os.path.join(OUT, 'heads.json')))['faces']

# ---------- Frisuren ----------
atl = hair.atlas(1024); Image.fromarray((atl * 255).astype('u1')).resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, 'hair.webp'), quality=86, method=6)
sheet = np.zeros((1024, 1024)); ey = head.marks(B.v)['eye'][1]; styles = []
for i, (n, st) in enumerate(hair.STYLES.items()):
    y, x = i // 4 * 256, i % 4 * 256; sheet[y:y + 256, x:x + 256] = head.scalp(B, st); g = hair.groom(B, n, log)
    def mk(q):
        m = M(q[0], q[1], q[2], ONES(len(q[0]), 'head'), *q[3:])
        if st.get('hang'): k = .75 * step(m.p[:, 1], ey - .045, ey - .150)[:, None]; m.w = m.w * (1 - k) + ONES(len(m.p), 'neck') * k      # hängendes Haar bleibt am Hals, wenn der Kopf sich dreht
        return m
    if g is None: styles.append(None); continue
    first = lambda qs, c: [lighter(mk(q), c) if a == 0 and not st.get('nocap') else mk(q) for a, q in enumerate(qs)]; styles.append([join(first(g[0], 1500)), join(first(g[1], 700)), lighter(join([mk(q) for q in g[2]]), 460 if st.get('hang') or st.get('bun') else 320)]); log(n, [len(x.t) for x in styles[-1]])
Image.fromarray((sheet * 255 + .5).astype('u1')).save(os.path.join(OUT, 'scalp.webp'), quality=82, method=6)

# ---------- Stirnband: Ring um den Kopf, liegt auf dem Haaransatz ----------
q, sv, st_, sn, close = hair.surface(B, B.v); ez = head.marks(B.v)['eye'][2]; c = np.array([0, ey + .062, ez - .09]); flat = json.load(open(os.path.join(OUT, 'players.json'))); pf = flat['panels']['front']; spot = np.array([pf[4], pf[5]]) / flat['atlas']      # uv zeigt auf glatten Stoff im Kleidungsbild
def band(n, rows):
    pts = []
    for k in range(rows):
        for a in np.arange(n) / n * 2 * np.pi:
            d = np.array([np.sin(a), 0, np.cos(a)]); y = c[1] - .012 * (1 - np.cos(a)) + (k / (rows - 1) - .5) * .021; o = c + d * .115; o[1] = y; g, b = close(o)
            for _ in range(5): o = g + d * .004; o[1] = y; g, b = close(o)
            r = np.linalg.norm((g - c)[[0, 2]]) + (.0125 if np.cos(a) < .62 else .0045 + .008 * step(.62 + 1e-9, .62, .95) * 0) + .0015 * np.sin(k / (rows - 1) * np.pi); pts.append([d[0] * r, y, c[2] + d[2] * r])
    pts = np.array(pts); rad = np.linalg.norm(pts[:, [0, 2]] - c[[0, 2]], axis=1).reshape(rows, n)
    for _ in range(3): rad = (np.roll(rad, 1, 1) + 2 * rad + np.roll(rad, -1, 1)) / 4
    an = np.tile(np.arange(n) / n * 2 * np.pi, rows); pts = np.stack([np.sin(an) * rad.ravel(), pts[:, 1], c[2] + np.cos(an) * rad.ravel()], 1); f = np.array([[a, b, c_] for k in range(rows - 1) for j in range(n) for a, b, c_ in ((k * n + j, k * n + (j + 1) % n, (k + 1) * n + (j + 1) % n), (k * n + j, (k + 1) * n + (j + 1) % n, (k + 1) * n + j))]); return M(pts, f, np.tile(spot, (len(f), 3, 1)), ONES(len(pts), 'head'))
bands = [band(48, 5), band(20, 3)]

# ---------- Export ----------
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.scene.render.fps = 30; ar = rig.armature(B); from mesh import adder; add, meta['tris'] = adder(ar)
for k in range(3):
    add(f'head_{k}', heads[k][0], 'Head', keys=heads[k][1])
    for i, s in enumerate(styles):
        if s: add(f'hair{i}_{k}', s[k], 'Hair')
    if k < 2: add(f'band_{k}', bands[k], 'Kit', [np.full(len(bands[k].t), 7)])
for i, x in enumerate(trims):
    for k, m in enumerate(x): add(f'trim{i}_{k}', m, 'Hair')
export('heads', meta); log('fertig', os.path.getsize(os.path.join(OUT, 'heads.glb')) // 1024, 'KB', meta['tris'])
