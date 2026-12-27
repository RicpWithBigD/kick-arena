"""Gemeinsames Werkzeug für Körper und Köpfe: Netze mit Abwicklung, Detailstufen, Verschattung, Export."""
import json, os, time
import bpy
import numpy as np
import human as H, bl
from human import unit
from PIL import Image

OUT = os.path.normpath(os.path.join(H.ROOT, '..', 'client', 'assets'))
webp = lambda n, a, q=88: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1')).save(os.path.join(OUT, n + '.webp'), quality=q, method=6)
tri = lambda q: np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])


def logger(name):
    T0 = time.time(); f = os.path.join(H.ROOT, 'build', name); os.makedirs(os.path.dirname(f), exist_ok=True); open(f, 'w').close()
    def log(*a):
        s = '[%.1f] ' % (time.time() - T0) + ' '.join(map(str, a)); print(s, flush=True); open(f, 'a', encoding='utf8').write(s + '\n')
    return log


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


def adder(ar):
    """Liefert add(Name, Netz, Material, Kennzahlen, Formen) für Netze am Skelett ar. keys: Name -> Punkte einer anderen Körper- oder Gesichtsform."""
    mats = {n: bl.material(n, (.7, .7, .7)) for n in ('Skin', 'Kit', 'Head', 'Hair')}; tris = {}
    def add(name, m, mat, reg=None, keys=None):
        ex = np.stack([m.ao, 1 - m.loose], 1)[m.t]; ex[..., 0] = ex[..., 0] if reg is None else np.concatenate(reg)[:, None] / 8; o = bl.mesh(name, m.p, m.t, m.uv * [1, -1] + [0, 1], ex); o.data.normals_split_custom_set_from_vertices(bl.to_b(m.n).tolist()); o.data.materials.append(mats[mat]); w = m.w / np.maximum(m.w.sum(1, keepdims=True), 1e-9); k = np.argsort(-w, 1)[:, :4]; tw = np.take_along_axis(w, k, 1); tw = np.where(tw < .01, 0, tw); tw /= tw.sum(1, keepdims=True)
        for bi, bn in enumerate(H.BONES):
            g = o.vertex_groups.new(name=bn); r, q = np.nonzero((k == bi) & (tw > 0))
            for v, x in zip(r.tolist(), tw[r, q].tolist()): g.add([v], x, 'REPLACE')
        if keys:
            o.shape_key_add(name='Basis', from_mix=False)
            for n, p in keys.items(): o.shape_key_add(name=n, from_mix=False).data.foreach_set('co', bl.to_b(p).astype('f4').ravel())
        o.parent = ar; o.modifiers.new('Skelett', 'ARMATURE').object = ar; tris[name] = len(m.t)
    return add, tris


def export(name, meta):
    bl.precise()
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + '.glb'), export_format='GLB', export_yup=True, export_animations=False, export_materials='PLACEHOLDER', export_texcoords=True, export_normals=True, export_tangents=False, export_vertex_color='NONE', export_skins=True, export_influence_nb=4, export_morph=True, export_morph_normal=False, export_morph_tangent=False, export_try_sparse_sk=False, export_def_bones=False, export_meshopt_compression_enable=True)
    json.dump(meta, open(os.path.join(OUT, name + '.json'), 'w'), separators=(',', ':')); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(H.ROOT, 'build', name + '.blend'), compress=True)
