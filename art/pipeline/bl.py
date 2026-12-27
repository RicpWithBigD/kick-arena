"""Blender-Helfer: Netze anlegen, abwickeln, simulieren, backen, rendern. Spielachsen (y oben) werden hier umgerechnet."""
import hashlib, os
import bpy
import numpy as np

to_b = lambda p: np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)
to_g = lambda p: np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1)


CACHE = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'build', 'cache'))


def precise(rotation=16, place=16, time=20, normal=10):
    """Genauigkeit beim glTF-Export festlegen. Voreingestellt rundet Blender mit Meshopt Drehungen auf 8 Bit und Lagen auf 12 Bit:
    Bewegungen zittern dann um Zentimeter, Schuhe und Gesichter bekommen Stufen von einem Millimeter."""
    from io_scene_gltf2.io.exp import meshopt as m
    if not hasattr(m, 'plain'): m.plain = m.MeshoptEncoder.encode_attribute
    assert m.QUAT_FILTER_BITS and m.EXP_FILTER_BITS                      # fehlen die Werte in einer neuen Blender-Fassung, muss diese Stelle angepasst werden
    def encode(name, data, stride, settings): m.QUAT_FILTER_BITS = rotation; m.EXP_FILTER_BITS = time if name == 'TIME' else normal if 'NORMAL' in str(name) else place; return m.plain(name, data, stride, settings)
    m.MeshoptEncoder.encode_attribute = staticmethod(encode)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.fps = 30; return s


def mesh(name, p, tri, uv=None, uv2=None, flat=False, check=True):
    """uv, uv2: je Ecke (len(tri), 3, 2)."""
    m = bpy.data.meshes.new(name); m.vertices.add(len(p)); m.vertices.foreach_set('co', to_b(p).astype('f4').ravel()); k = tri.shape[1]
    m.loops.add(tri.size); m.loops.foreach_set('vertex_index', tri.astype('i4').ravel()); m.polygons.add(len(tri)); m.polygons.foreach_set('loop_start', np.arange(0, tri.size, k, dtype='i4')); m.update(calc_edges=True)
    if check: m.validate(clean_customdata=False)
    for n, u in (('UVMap', uv), ('Extra', uv2)):
        if u is not None: m.uv_layers.new(name=n).data.foreach_set('uv', u.astype('f4').ravel())
    if not flat: m.polygons.foreach_set('use_smooth', np.ones(len(tri), bool))
    o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o); return o


def points(o, evaluated=False):
    m = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh() if evaluated else o.data
    a = np.empty(len(m.vertices) * 3, 'f4'); m.vertices.foreach_get('co', a); return to_g(a.reshape(-1, 3).astype(float))


def tris(o):
    m = o.data; m.calc_loop_triangles(); t = np.empty(len(m.loop_triangles) * 3, 'i4'); m.loop_triangles.foreach_get('vertices', t); l = np.empty_like(t); m.loop_triangles.foreach_get('loops', l); return t.reshape(-1, 3), l.reshape(-1, 3)


def loops_uv(o, name='UVMap'):
    d = o.data.uv_layers[name].data; a = np.empty(len(d) * 2, 'f4'); d.foreach_get('uv', a); return a.reshape(-1, 2)


def only(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o


def drop(o):
    m = o.data; bpy.data.objects.remove(o, do_unlink=True)
    if m.users == 0: bpy.data.meshes.remove(m)


def unwrap(p, tri, seams, method='CONFORMAL'):
    """Legt ein Netz flach. seams: Kanten (n, 2) als Schnittlinien. Ergebnis je Ecke (len(tri), 3, 2), noch ohne Maßstab."""
    o = mesh('unwrap', p, tri, check=False); m = o.data; want = {tuple(x) for x in np.sort(seams, 1).tolist()}
    for e in m.edges: e.use_seam = tuple(sorted(e.vertices)) in want
    m.uv_layers.new(name='UVMap'); only(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.unwrap(method=method, margin=0, correct_aspect=False); bpy.ops.object.mode_set(mode='OBJECT')
    uv = loops_uv(o).reshape(-1, 3, 2).astype(float); drop(o); return uv


def pack(islands, margin=.006):
    """Schnittteile platzsparend und ohne Drehung in ein Quadrat legen. islands: Liste (n, 3, 2) in Metern. Ergebnis: Kantenlänge in Metern und Lage 0..1 je Teil."""
    C = .008; P_, T_, N_ = [], [], []; o = 0                             # grobe Kästchen statt der feinen Netze: gleicher Umriss, viel schneller
    for k, i in enumerate(islands):
        lo = i.reshape(-1, 2).min(0); q = np.concatenate([i.reshape(-1, 2), i.mean(1), (i + np.roll(i, 1, 1)).reshape(-1, 2) / 2]) - lo; c = np.unique(np.floor(q / C).astype(int), axis=0); v = np.concatenate([c + d for d in ((0, 0), (1, 0), (1, 1), (0, 1))]); u, inv = np.unique(v, axis=0, return_inverse=True)
        P_.append((u * C + [k * 1.5, 0]) * .1); T_.append(inv.reshape(4, -1).T + o); N_.append(len(c)); o += len(u)
    p = np.concatenate(P_); t = np.concatenate(T_); uv = p[t]; ob = mesh('pack', np.concatenate([p, np.zeros((len(p), 1))], 1), t, uv, check=False); only(ob); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=False, scale=True, margin_method='FRACTION', margin=margin, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT'); r = loops_uv(ob).reshape(-1, 4, 2).astype(float); drop(ob)
    k = np.linalg.norm(r[:, 2] - r[:, 0], axis=1).sum() / np.linalg.norm(uv[:, 2] - uv[:, 0], axis=1).sum() * .1; out = []
    for i, a, n in zip(islands, np.cumsum([0] + N_), N_): lo = i.reshape(-1, 2).min(0); m = T_[len(out)][0, 0]; first = (p[m] * 10 - [len(out) * 1.5, 0]); out.append((i - lo - first) * k + r[a, 0])
    return 1 / k, out


def cloth(p, tri, body, body_tri, pin, frames=45, shrink=0.0, stiff=8.0, bend=0.4, mass=0.25, gap=0.004, quality=8, press=0.0, selfc=False):
    """Stoff fällt über den Körper. pin: Haltekraft je Punkt 0..1. Gleiche Eingaben werden nur einmal gerechnet."""
    h = hashlib.sha1(repr((frames, shrink, stiff, bend, mass, gap, quality, press, selfc)).encode())
    for a in (p, tri, body, pin): h.update(np.round(a, 5).tobytes())
    f = os.path.join(CACHE, h.hexdigest()[:16] + '.npy'); os.makedirs(CACHE, exist_ok=True)
    if os.path.exists(f): return np.load(f)
    s = bpy.context.scene; b = mesh('collider', body, body_tri); only(b); bpy.ops.object.modifier_add(type='COLLISION'); b.collision.thickness_outer = gap; b.collision.cloth_friction = 6; b.collision.damping = .6
    o = mesh('cloth', p, tri); g = o.vertex_groups.new(name='pin')
    for i in np.nonzero(pin > .001)[0]: g.add([int(i)], float(pin[i]), 'REPLACE')
    only(o); bpy.ops.object.modifier_add(type='CLOTH'); md = o.modifiers[-1]; c = md.settings; c.quality = quality; c.mass = mass; c.air_damping = 2
    c.tension_stiffness = c.compression_stiffness = stiff; c.shear_stiffness = stiff * .5; c.bending_stiffness = bend; c.tension_damping = c.compression_damping = 5; c.shear_damping = 3; c.bending_damping = .5
    c.vertex_group_mass = 'pin'; c.pin_stiffness = 1; c.shrink_min = shrink
    if press: c.use_pressure = True; c.uniform_pressure_force = press
    md.collision_settings.distance_min = gap; md.collision_settings.collision_quality = 3; md.collision_settings.use_self_collision = selfc; md.collision_settings.self_distance_min = .003
    md.point_cache.frame_start = 1; md.point_cache.frame_end = frames; s.frame_start = 1; s.frame_end = frames
    for i in range(1, frames + 1): s.frame_set(i)
    q = points(o, True); drop(o); drop(b); s.frame_set(1); np.save(f, q); return q


# ---------- Material, Backen, Rendern ----------
def gpu(samples=32):
    import addon_utils
    addon_utils.enable('cycles'); c = bpy.context.preferences.addons['cycles'].preferences; c.compute_device_type = 'OPTIX'; c.refresh_devices()
    for d in c.devices: d.use = d.type == 'OPTIX'
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'GPU'; s.cycles.samples = samples; s.cycles.use_denoising = True; return s


def material(name, color=(.8, .8, .8), rough=.6, image=None, normal=None, alpha=None, nscale=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = next(x for x in n if x.type == 'BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value = rough
    b.inputs['Base Color'].default_value = (*color, 1)
    if image: t = n.new('ShaderNodeTexImage'); t.image = image; l.new(t.outputs['Color'], b.inputs['Base Color']); (l.new(t.outputs['Alpha'], b.inputs['Alpha']) if alpha else None)
    if normal: t = n.new('ShaderNodeTexImage'); t.image = normal; normal.colorspace_settings.name = 'Non-Color'; k = n.new('ShaderNodeNormalMap'); k.inputs['Strength'].default_value = nscale; l.new(t.outputs['Color'], k.inputs['Color']); l.new(k.outputs['Normal'], b.inputs['Normal'])
    return m


def image(name, a, data=False):
    """numpy (h, w, 3|4) 0..1, erste Zeile oben."""
    from PIL import Image
    os.makedirs(CACHE, exist_ok=True); f = os.path.join(CACHE, f'bild_{name}_{os.getpid()}_{len(bpy.data.images)}.png'); Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1')).save(f); im = bpy.data.images.load(f); im.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; im.pack(); os.remove(f); return im


def studio(views, folder, size=(620, 1000), samples=40, floor=True):
    """views: Name -> (Kamera, Ziel, Brennweite) in Spielachsen."""
    s = gpu(samples); s.render.resolution_x, s.render.resolution_y = size; s.view_settings.view_transform = 'AgX'; w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.32, .42, .6, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .55
    for at, e, sz in (((3, 4, 3.5), 260, 1.6), ((-3.5, 3, 2.5), 90, 2.5), ((-1.5, 3.5, -3.5), 240, 1.5)):
        L = bpy.data.lights.new('l', 'AREA'); L.energy = e; L.size = sz; o = bpy.data.objects.new('l', L); s.collection.objects.link(o); aim(o, at, (0, 1.1, 0))
    if floor:
        f = mesh('boden', np.array([[-6, 0, -6], [-6, 0, 6], [6, 0, 6], [6, 0, -6.]]), np.array([[0, 1, 2, 3]])); f.data.materials.append(material('boden', (.09, .16, .3), .35))
    cam = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', cam); s.collection.objects.link(o); s.camera = o; os.makedirs(folder, exist_ok=True)
    for n, (at, to, lens) in views.items():
        cam.lens = lens; aim(o, at, to); s.render.filepath = os.path.join(folder, n + '.png'); bpy.ops.render.render(write_still=True)


def aim(o, at, to):
    from mathutils import Vector
    a, t = [Vector((p[0], -p[2], p[1])) for p in (at, to)]; o.location = a; o.rotation_euler = (t - a).to_track_quat('-Z', 'Y').to_euler()


def sheet(folder, names, out, height=900):
    """Einzelbilder nebeneinander; braucht kein zusätzliches Paket."""
    ims = []
    for n in names:
        im = bpy.data.images.load(os.path.join(folder, n + '.png')); w, h = im.size; a = np.empty(w * h * 4, 'f4'); im.pixels.foreach_get(a); ims.append(a.reshape(h, w, 4))
    a = np.concatenate(ims, 1); o = bpy.data.images.new('sheet', a.shape[1], a.shape[0]); o.pixels.foreach_set(a.ravel()); o.filepath_raw = out; o.file_format = 'JPEG'; o.save()
