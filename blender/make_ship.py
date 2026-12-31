"""Blender background generator for the freighter and broken pier.
Coordinates below are in game metres, X sternwards, Y up, Z starboard.
"""

import math
import os
import random
from collections import defaultdict
from math import cos, pi, sin

import bpy
from mathutils import Vector

random.seed(416)
bpy.ops.wm.read_factory_settings(use_empty=True)
parts = defaultdict(lambda: [[], [], []])
palette = dict(
    Hull=0x182A42,
    Deck=0x414C54,
    House=0xE2DDCC,
    Pipes=0xBCAE95,
    Glass=0x132A39,
    Rail=0xF6ECD0,
    Ochre=0xE29636,
    Black=0x161820,
    Funnel=0xA83420,
    Lamps=0xFFCF7B,
    Pier=0x928676,
    Rebar=0x594233,
)


def face(m, pts, uv=None):
    v, f, t = parts[m]
    f.append(list(range(len(v), len(v) + len(pts))))
    v.extend((x, -z, y) for x, y, z in pts)
    t.extend(uv or [(p[0] / 300, p[1] / 24) for p in pts])


def box(m, x, y, z, w, h, d):
    p = [
        (x + u * w * 0.5, y + v * h * 0.5, z + k * d * 0.5) for k in (-1, 1) for v in (-1, 1) for u in (-1, 1)
    ]
    for idx in [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]:
        face(m, [p[i] for i in idx])


def tube(m, a, b, r, n=6):
    a, b = Vector(a), Vector(b)
    axis = (a - b).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    pts = [r * (u * cos(i * 2 * pi / n) + v * sin(i * 2 * pi / n)) for i in range(n)]
    for i, q in enumerate(pts):
        p = pts[i - 1]
        face(m, [a + p, b + p, b + q, a + q])
    face(m, [a + p for p in pts])
    face(m, [b + p for p in reversed(pts)])


stations = [
    (0, 0),
    (2, 2.7),
    (5, 5.6),
    (10, 9.4),
    (17, 13.5),
    (27, 17.9),
    (38, 21.1),
    (52, 23.3),
    (68, 24),
    (239, 24),
    (265, 23.85),
    (280, 22.7),
    (291, 20.8),
    (298, 16.5),
    (300, 11),
]
rings = []
for x, r in stations:
    bow = max(0, 1 - x / 60) ** 2
    stern = max(0, (x - 260) / 40) ** 2
    rim = 18 + 4.1 * bow + 1.1 * stern
    section = [
        (0, -12, 0.0),
        (5, -9, 0.59),
        (3, -5, 0.81),
        (4, 0, 0.88),
        (4, 4, 0.93),
        (1, 12, 0.983),
        (0, rim - 1, 1),
        (0, rim, 1),
    ]
    side = [(x + off * bow - stern * max(0, 9 - y) * 0.3, y, r * width) for off, y, width in section]
    rings.append(side + [(a, b, -c) for a, b, c in reversed(side[1:])])
for i in range(1, len(rings)):
    a, b = rings[i - 1], rings[i]
    for j in range(len(a)):
        face("Deck" if j == 8 else "Hull", [a[j - 1], a[j], b[j], b[j - 1]])
    # Low raised steel rubbing strake follows the sheer.
    for side in (1, -1):
        p, q = a[7], b[7]
        tube("Black", (p[0], p[1] - 0.3, p[2] * side), (q[0], q[1] - 0.3, q[2] * side), 0.19)
        for h in (0.47, 1.08):
            tube("Rail", (p[0], p[1] + h, p[2] * side), (q[0], q[1] + h, q[2] * side), 0.065, 4)
        n = math.ceil((q[0] - p[0]) / 3.3)
        for k in range(n):
            u, y, z = Vector(p).lerp(Vector(q), k / n)
            tube("Rail", (u, y, z * side), (u, y + 1.1, z * side), 0.061, 4)
face("Hull", rings[-1])
# Foredeck, mooring bitts, hawseholes and fluked anchors.
box("House", 24, 20, 0, 8, 2.1, 14)
for side in (-1, 1):
    for x in [12, 17, 23, 28]:
        tube("Black", (x, 20, side * 6), (x, 22, side * 6), 0.48, 10)
    z = 10.45 * side
    tube("Black", (12, 15, z - 0.9), (12, 15, z + 0.9), 1.65, 12)
    tube("Pipes", (11, 12, 11 * side), (12, 15, 11.6 * side), 0.32)
    for u in [-1, 1]:
        tube("Black", (11, 12, 11 * side), (11 + 2 * u, 13, (11 + u) * side), 0.37)
        box("Black", 11 + 2 * u, 13.3, (11 + u) * side, 0.92, 1.1, 0.55)
    for x in range(44, 287, 13):
        box("Pipes", x, 19.5, side * 21.4, 0.27, 3.5, 0.26)
        box("Ochre", x, 21, side * 21, 1.2, 0.4, 1.25)
    for x in (17, 240, 275):
        tube("Rail", (x, 20, side * 4), (x, 23, side * 4), 0.14)
        box("Lamps", x, 23, side * 4, 0.45, 0.5, 0.4)
for x in range(42, 237, 13):
    box("Ochre", x, 18.25, 0, 12.5, 0.6, 42)
# Accommodation block, bridge wings, gallery rails, windows, radar.
box("House", 233, 30, 0, 15, 24, 27)
for i in range(7):
    y = 22.5 + i * 3.2
    box("Rail", 233, y - 1.22, 0, 17, 0.32, 30)
    for side in (-1, 1):
        for x in [227, 229, 231, 235.5, 237.5, 239.5]:
            box("Glass", x, y, side * 13.56, 1.23, 1.25, 0.27)
        for z in range(-12, 13, 3):
            box("Glass", 225.4, y, z, 0.22, 1.25, 1.55)
        for k in [0.05, 0.48]:
            box("Rail", 233, y - k, side * 14.9, 17, 0.082, 0.082)
        for k in range(7):
            box("Rail", 225 + k * 2.7, y - 0.62, side * 14.9, 0.07, 1.35, 0.07)
box("House", 231, 43.5, 0, 11, 3.9, 43)
box("Glass", 230.8, 44, 0, 11.72, 1.88, 43.38)
box("Rail", 231, 45.56, 0, 12.6, 0.55, 44.3)
for z in range(-21, 22, 2):
    box("House", 224.88, 44, z, 0.24, 2, 0.15)
for x in range(226, 237, 2):
    box("House", x, 44, 0, 0.2, 2, 43.6)
for x, y, z in [(228, 46, 0), (16, 21, 0), (234, 46, 9)]:
    tube("Rail", (x, y, z), (x, y + 10, z), 0.22)
    for i in (4, 7, 9):
        box("Rail", x, y + i, z, 0.45, 0.27, 13 - i)
        box("Lamps", x, y + i, z + (13 - i) * 0.5, 0.46, 0.49, 0.49)
    tube("Pipes", (x - 2, y, z), (x, y + 8, z), 0.13)
    box("Black", x, y + 10, z, 2, 0.26, 1.2)
for side in [-1, 1]:
    tube("Rail", (231, 45, side * 15), (231, 48, side * 15), 1.31, 12)
    box("Ochre", 235, 30, side * 16.3, 9, 2.4, 3.25)
    for x in (231, 239):
        tube("Rail", (x, 29, side * 15), (x, 34, side * 17), 0.23)
box("Funnel", 269, 33, 0, 10, 27, 11)
box("House", 269, 40, 0, 10.1, 2.2, 11.1)
box("Black", 269, 46.2, 0, 10.35, 3.6, 11.45)
for z in (-3, 0, 3):
    tube("Black", (269, 47, z), (269, 49.4, z), 1.29, 10)


# Fractured pier. Each cell shares perturbed corners with its neighbours.
def vertex(i, j, k):
    return (
        -8 + i * 3.2 + (random.uniform(-1, 1) if i % 5 else 0),
        -3 + j * 3.6 + (random.uniform(-1, 1) if j % 6 else 0),
        -11 + k * 3.67 + (random.uniform(-1, 1) if k % 6 else 0),
    )


grid = {(i, j, k): vertex(i, j, k) for i in range(6) for j in range(7) for k in range(7)}
for i in range(5):
    for j in range(6):
        for k in range(6):
            cell = [grid[i + a, j + b, k + c] for c in (0, 1) for b in (0, 1) for a in (0, 1)]
            for idx in [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]:
                # Pack cell tags and initial seam roughness as UVs.
                tag = (i * 36 + j * 6 + k + 0.5) / 180
                face("Pier", [cell[n] for n in idx], [(tag, random.random()) for n in idx])
for z in range(-9, 10, 2):
    tube("Rebar", (5, 0, z), (6.4, 20, z + 0.6), 0.13)
    for h in [7, 13, 16]:
        tube("Rebar", (5, h, z), (8.6, h + 1.3, z + 0.2), 0.12)
for name, (v, f, t) in parts.items():
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(v, [], f)
    mesh.update()
    uv = mesh.uv_layers.new()
    for i, coord in enumerate(t):
        uv.data[i].uv = coord
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mat = bpy.data.materials.new(name)
    rgb = palette[name]
    mat.diffuse_color = [(((rgb >> shift) & 255) / 255) ** 2.2 for shift in (16, 8, 0)] + [1]
    mat.roughness = 0.67
    mat.use_backface_culling = False
    obj.data.materials.append(mat)
out = os.path.abspath(os.path.join(os.path.dirname(__file__), "../public/models/meridian.glb"))
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_yup=True)
