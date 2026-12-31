"""Build the instanced Port Azure kit. Blender X right, Y forward, Z up."""

import bpy, bmesh, math, random, os
from math import sin, cos, pi
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(41)
rand = random.random
verts, faces, tints = [], [], []


def face(points, color):
    i = len(verts)
    verts.extend(points)
    faces.append(tuple(range(i, i + len(points))))
    tints.append(tuple(int(color[j : j + 2], 16) / 255 for j in (0, 2, 4)) + (1,))


def loft(rows, c):
    for a, b in zip(rows, rows[1:]):
        for i in range(len(a)):
            face([a[i - 1], a[i], b[i], b[i - 1]], c)
    face(rows[0][::-1], c)
    face(rows[-1], c)


def block(x, y, z, w, d, h, c, bevel=0):
    w /= 2
    d /= 2
    b = min(w * 0.8, d * 0.8, bevel)
    corners = (
        [(-w, -d), (w, -d), (w, d), (-w, d)]
        if not b
        else [
            (-w + b, -d),
            (w - b, -d),
            (w, -d + b),
            (w, d - b),
            (w - b, d),
            (-w + b, d),
            (-w, d - b),
            (-w, -d + b),
        ]
    )
    loft([[(x + i, y + j, z + k * h / 2) for i, j in corners] for k in (-1, 1)], c)


def rod(a, b, r, c, n=6, r2=None):
    direction = (Vector(b) - Vector(a)).normalized()
    u = direction.orthogonal().normalized()
    v = direction.cross(u)
    loft(
        [
            [Vector(center) + size * (u * cos(i * 2 * pi / n) + v * sin(i * 2 * pi / n)) for i in range(n)]
            for center, size in [(a, r), (b, r2 or r)]
        ],
        c,
    )


def shell(rows, c):
    loft(
        [
            [
                (x * w, y, z + (top - z) * h)
                for x, h in [
                    (-0.84, 0),
                    (0.84, 0),
                    (1, 0.22),
                    (1, 0.77),
                    (0.87, 1),
                    (-0.87, 1),
                    (-1, 0.77),
                    (-1, 0.22),
                ]
            ]
            for y, z, top, w in rows
        ],
        c,
    )


def finish(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    col = mesh.color_attributes.new(name="Tint", type="BYTE_COLOR", domain="CORNER")
    for p, c in zip(mesh.polygons, tints):
        for i in p.loop_indices:
            col.data[i].color_srgb = c
    mesh.color_attributes.active_color = col
    mesh.color_attributes.render_color_index = 0
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(ob)
    verts.clear()
    faces.clear()
    tints.clear()


navy = "122039"
glass = "233948"
white = "eeeae0"
black = "11161c"
silver = "aab4b7"
for name in ["police", "sedan", "suv", "hatch", "van", "bus", "truck"]:
    patrol = name == "police"
    c = white if patrol else "ffffff"
    tall = name in ["bus", "van", "truck"]
    l = 4.6 if name == "bus" else 2.32 if name != "hatch" else 1.98
    high = 3.25 if name in ["bus", "truck"] else 2.48 if tall else 1.81 if name == "suv" else 1.46
    w = 1.16 if tall else 0.97
    shell(
        [
            (-l, 0.28, 0.84, w * 0.92),
            (-l + 0.25, 0.17, 0.98, w),
            (0.55 * l, 0.17, 0.94, w),
            (l - 0.18, 0.2, 0.81, w),
            (l, 0.29, 0.7, w * 0.94),
        ],
        c,
    )
    if tall:
        block(0, 0, (high + 0.84) / 2, w * 1.96, l * 1.94, high - 0.84, c, 0.18)
        block(0, l * 0.962, high * 0.72, w * 1.86, 0.15, high * 0.32, glass, 0.05)
        for sign in [-1, 1]:
            for j in range(7 if name == "bus" else 1):
                block(sign * w * 0.98, l - 1 - j * 1.13, high * 0.72, 0.05, 1.04, high * 0.32, glass)
            block(sign * w * 0.98, 0, 1.2, 0.06, l * 1.9, 0.19, "387285")
    else:
        back = -l + 0.18 if name in ["hatch", "suv"] else -1.66
        shell(
            [
                (back, 0.79, 0.98, 0.88),
                (back + 0.43, 0.85, high, 0.777),
                (0.56, 0.85, high, 0.766),
                (1.43, 0.81, 0.92, 0.88),
            ],
            glass,
        )
        block(
            0, (back + 0.99) / 2, high, 0.036 + 1.39, 0.63 - back - 0.44, 0.064, navy if patrol else c, 0.14
        )
        for sign in [-1, 1]:
            rod((sign * 0.855, 1.46, 0.86), (sign * 0.714, 0.55, high), 0.048, c)
            rod((sign * 0.868, back, 0.91), (sign * 0.71, back + 0.45, high), 0.084, c)
            rod((sign * 0.88, -0.24, 0.88), (sign * 0.77, -0.24, high), 0.054, black)
            block(sign * 0.986, 0.88, 1, 0.23, 0.21, 0.13, c, 0.046)
            for y in [-1.12, 0.04]:
                block(sign * 0.97, y, 0.8, 0.025, 0.23, 0.041, silver)
    for sign in [-1, 1]:
        block(sign * w * 0.669, -l, 0.68, 0.49, 0.067, 0.15, "c92518", 0.02)
        block(sign * w * 0.67, l, 0.62, 0.53, 0.062, 0.138, "fff1cd", 0.02)
        block(sign * w * 0.71, l, 0.47, 0.35, 0.049, 0.074, black)
        block(sign * w * 0.97, 0, 0.26, 0.08, l * 1.77, 0.14, black)
    block(0, l, 0.53, 0.79, 0.06, 0.33, black)
    for z in [0.44, 0.52, 0.6]:
        block(0, l + 0.036, z, 0.71, 0.016, 0.018, silver)
    block(0, -l, 0.54, 0.52, 0.056, 0.17, white)
    if patrol:
        for sign in [-1, 1]:
            block(sign * 0.963, 0, 0.62, 0.04, 4.1, 0.27, navy)
            block(sign * 0.963, 0, 0.39, 0.04, 4, 0.062, "c39b47")
            block(sign * 0.43, l + 0.11, 0.51, 0.075, 0.18, 0.72, black)
            rod((sign * 0.6, -1.7, 0.92), (sign * 0.6, -1.94, 1.79), 0.012, black)
        block(0, l + 0.194, 0.52, 1.47, 0.08, 0.091, black)
        block(0, 0, high + 0.09, 1.49, 0.32, 0.13, black, 0.07)
        block(0, -2.12, 0.976, 1.44, 0.31, 0.058, navy)
        block(0, 1.78, 0.913, 1.34, 0.56, 0.045, navy)
    finish(name)
rod((-0.145, 0, 0), (0.145, 0, 0), 0.344, black, 16)
for sign in [-1, 1]:
    rod((0, 0, 0), (sign * 0.16, 0, 0), 0.225, silver, 12)
    for i in range(6):
        a = i * pi / 3
        rod((sign * 0.165, 0, 0), (sign * 0.165, 0.195 * cos(a), 0.195 * sin(a)), 0.03, navy, 4)
finish("wheel")
shell(
    [
        (-3, 0.9, 1.65, 0.64),
        (-1.7, 0.43, 2.32, 1.04),
        (0.48, 0.38, 2.41, 1.17),
        (1.78, 0.55, 2.05, 1.08),
        (2.62, 0.84, 1.53, 0.58),
    ],
    white,
)
shell([(0.2, 1.09, 2.423, 1.13), (1.7, 1.12, 2.12, 1.13), (2.67, 1.16, 1.6, 0.61)], glass)
rod((0, -1.85, 1.3), (0, -8.9, 2.14), 0.62, navy, 10, 0.14)
rod((0, -8.45, 1.82), (0, -9.1, 3.7), 0.32, white, 5, 0.16)
block(0, -7.6, 2.26, 2.7, 0.4, 0.12, white, 0.12)
block(0, -0.89, 2.43, 1.29, 2.68, 0.59, navy, 0.35)
rod((0, 0, 2.47), (0, 0, 3.41), 0.103, silver)
for sign in [-1, 1]:
    block(sign * 1.045, -0.86, 1.72, 0.097, 1.39, 0.81, glass, 0.04)
    block(sign * 1.15, -0.38, 1, 0.07, 2.9, 0.25, navy)
    rod((sign * 1.07, -2.19, 0.1), (sign * 1.07, 2, 0.1), 0.08, black)
    for y in [-1.34, 1.27]:
        rod((sign * 1.07, y, 0.1), (sign * 0.71, y, 0.87), 0.064, silver)
    rod((sign * 0.58, 2.63, 1.16), (sign * 0.38, 1.21, 2.27), 0.058, silver)
finish("air")
for index in [0, 1, 2, 3]:
    variant = index % 2
    far = index >= 2
    height = 9 if not variant else 6
    bend = rand() * 0.83
    if far:
        rod((0, 0, 0), (bend, 0, height), 0.23, "79624a", 6, 0.12)
    for i in range(0 if far else 10):
        rod(
            (bend * (i / 10) ** 2, 0, i * height / 10),
            (bend * ((i + 1) / 10) ** 2, 0, (i + 1) * height / 10),
            0.24 - i * 0.008,
            "806548" if i % 2 else "72523b",
            7,
            0.203 - i * 0.008,
        )
    for j in range(20):
        angle = j * 2.4
        v = Vector((cos(angle), sin(angle), 0))
        u = Vector((-sin(angle), cos(angle), 0))
        length = 2.45 + rand() * 2
        origin = Vector((bend, 0, height))

        def leaf(t):
            return origin + length * t * v + Vector((0, 0, t * (5.6 - j * 0.22) - 3.37 * t * t))

        green = random.choice(["778332", "425726", "5b772d", "677a29", "3c5220", "788e46"])
        if far:
            for i in range(3):
                a = i / 3
                b = a + 1 / 3
                face([leaf(a) - u * 0.41, leaf(b) - u * 0.21, leaf(b) + u * 0.21, leaf(a) + u * 0.41], green)
            continue
        for i in range(6):
            a, b = i / 6, (i + 1) / 6
            face([leaf(a) - u * 0.08, leaf(b) - u * 0.07, leaf(b) + u * 0.07, leaf(a) + u * 0.08], green)
        for i in range(15):
            a = 0.06 + 0.06 * i
            for sign in [-1, 1]:
                w = 0.63 * sin(a * pi) ** 0.61 * (rand() * 0.28 + 0.85)
                tip = leaf(a + 0.087) + sign * u * w - Vector((0, 0, 0.23 + rand() * 0.19))
                face([leaf(a), leaf(a + 0.075), tip + 0.08 * v, tip - 0.05 * v], green)
    finish(("far" if far else "palm") + str(variant))
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2)
rock = bpy.context.object
rock.name = "stone"
for v in rock.data.vertices:
    v.co *= 0.8 + 0.4 * rand()
    v.co.z += v.co.y * 0.34
bpy.ops.export_scene.gltf(
    filepath=os.path.abspath("public/models/coast.glb"),
    export_format="GLB",
    export_vertex_color="ACTIVE",
    export_materials="NONE",
    export_yup=True,
)
