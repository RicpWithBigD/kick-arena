"""Gemeinsames Skelett aller Spieler."""
import bpy
import numpy as np
import human as H


def armature(B, name='Spieler'):
    J = B.J; a = bpy.data.armatures.new(name); o = bpy.data.objects.new(name, a); bpy.context.collection.objects.link(o); bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); b_ = lambda p: (p[0], -p[2], p[1]); up = np.array([0, .1, 0])
    tail = {'hips': J['hips'] + up, 'spine': J['spine'] + up, 'chest': J['chest'] + up * 2, 'neck': J['neck'] + up * .8, 'head': J['head'] + up * 1.6}
    for s in 'LR': tail.update({'clav' + s: J['armU' + s], 'armU' + s: J['armL' + s], 'armL' + s: J['hand' + s], 'hand' + s: J['fing' + s], 'fing' + s: J['fing' + s] + (J['fing' + s] - J['hand' + s]) * .8, 'legU' + s: J['legL' + s], 'legL' + s: J['foot' + s], 'foot' + s: J['toe' + s], 'toe' + s: J['toe' + s] + np.array([0, 0, .07])})
    for n in H.BONES:
        e = a.edit_bones.new(n); e.head = b_(J[n]); e.tail = b_(tail[n]); e.use_connect = False
        if H.PARENT[n]: e.parent = a.edit_bones[H.PARENT[n]]
    bpy.ops.object.mode_set(mode='OBJECT'); return o


def rest(o):
    """Ruhedrehung jedes Knochens in Spielachsen (Spalten = Knochenachsen)."""
    C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0.]]); return {b.name: C @ np.array(b.matrix_local.to_3x3()) for b in o.data.bones}
