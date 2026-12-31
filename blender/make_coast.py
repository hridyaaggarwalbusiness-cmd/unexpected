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
# Body coordinates are in metres. The longitudinal profiles are also the
# source for wheel centres, lamp locations and collision envelopes in JS.
specs = {
    # half length, half track envelope, height, axle station, tyre radius
    "sedan": (2.32, 0.96, 1.46, 1.43, 0.346),
    "hatch": (1.99, 0.91, 1.49, 1.26, 0.33),
    "suv": (2.45, 1, 1.79, 1.48, 0.381),
    "van": (2.56, 1.04, 2.46, 1.57, 0.397),
    "truck": (2.48, 1.19, 3.13, 1.53, 0.47),
    "bus": (4.6, 1.18, 3.21, 2.92, 0.46),
    "sport": (2.32, 0.96, 1.31, 1.43, 0.346),
    "police": (2.41, 0.99, 1.48, 1.47, 0.36),
    "interceptor": (2.42, 0.99, 1.36, 1.51, 0.35),
    "patrolSUV": (2.48, 1, 1.79, 1.49, 0.39),
}


def smooth_finish(name):
    finish(name)
    mesh = bpy.data.objects[name].data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=0.00001)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.normal_update()
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = e.calc_face_angle(2) < 0.63
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    # Preserve crease boundaries while weighting the large body panels.
    ob = bpy.data.objects[name]
    modifier = ob.modifiers.new("Panel normals", "WEIGHTED_NORMAL")
    modifier.keep_sharp = True
    modifier.mode = "FACE_AREA_WITH_ANGLE"
    modifier.weight = 30
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def profile(stations, tint):
    # Open curved sheets, from driver side to passenger side.
    for a, b in zip(stations, stations[1:]):
        for j in range(1, len(a)):
            face([a[j - 1], a[j], b[j], b[j - 1]], tint)


def vehicle(name, spec):
    l, w, h, ax, r = spec
    patrol = name in ("police", "patrolSUV", "interceptor")
    van = name in ("truck", "bus", "van")
    wagon = van or name in ("hatch", "suv", "patrolSUV")
    paint = "121b28" if patrol else "ffffff"
    belt = 1.24 if van else 1.01 if h > 1.6 else 0.925
    rear = -l + 0.27 if wagon else -1.85
    base = l - 0.13 if van else 1.34
    if name=="van":
        base -= .44
    top = base - (0.54 if name=="van" else 0.32 if van else 1.04)
    aft = rear + (0.33 if van else 0.56 if wagon else 1.12)
    # A short sleeper on a ladder frame leaves the kingpin exposed.
    if name == "truck":
        rear, aft = -0.12, 0.08
    lip = 0.946 if van else 0.9
    roof = 0.898 if van else 0.703

    def ring(y):
        end = (abs(y) / l) ** 6
        arch = r + 0.063
        d = abs(abs(y) - ax)
        low = 0.19 + 0.08 * end if d >= arch else r + math.sqrt(arch**2 - d**2)
        shoulder = belt - 0.13 * end - 0.038 * y / l
        width = w * (1 - 0.075 * end + 0.012 * math.exp(-d * d * 5))
        pts = [
            (0.65, 0.245),
            (0.835, low),
            (0.972, low),
            (1, low + 0.18 * (shoulder - low)),
            (1.003, low + 0.64 * (shoulder - low)),
            (0.989, shoulder - 0.056),
            (0.953, shoulder - 0.01),
            (0.84, shoulder + 0.012),
            (0.71, shoulder + 0.021),
            (0.53, shoulder + 0.014),
        ]
        # Sweep the corners back into the front and rear fascias.
        return [
            (sign * x * width, y - 0.16 * (y / l) ** 7 * x**6, z)
            for sign in [-1, 1]
            for x, z in (pts if sign < 0 else reversed(pts))
        ]

    stations = set([-l, l, -l + 0.07, l - 0.07] + [l * i / 12 for i in range(-11, 12)])
    for sign in [-1, 1]:
        for i in range(17):
            stations.add(sign * ax + (r + 0.063) * cos(i * pi / 16))
        for j in [-1, 1]:
            stations.add(sign * ax + j * (r + 0.069))
    rows = [ring(y) for y in sorted(stations)]
    loft(rows, paint)

    def pane(y, z, scale):
        return [
            (x * w * scale, y + (0.093 if y > 0 else -0.082) * (1 - x * x), z + 0.051 * (1 - x * x))
            for x in [-1, -0.94, -0.7, -0.34, 0, 0.34, 0.7, 0.94, 1]
        ]

    def edge(y, bottom):
        return pane(y, belt - 0.042 if bottom else h - 0.048, lip if bottom else roof)

    # Crown the roof between the two headers with a quadratic bow.
    profile(
        [
            pane(aft + (top - aft) * t, h - 0.048 + 0.235 * t * (1 - t), roof + 0.135 * t * (1 - t))
            for t in [i / 10 for i in range(11)]
        ],
        paint,
    )
    for sign in [-1, 1]:
        for yy, yy2 in [(rear, aft), (base, top)]:
            rod(
                (sign * w * lip, yy, belt - 0.034),
                (sign * w * roof, yy2, h - 0.045),
                0.054 if yy == base else 0.09,
                paint,
                9,
            )
        rod((sign * w * roof, top, h - 0.045), (sign * w * roof, aft, h - 0.045), 0.046, paint, 8)
        if patrol:
            block(sign * w, 0, 0.611, 0.023, 1.94, 0.487, white, 0.025)
    if name == "truck":
        block(0, -0.14, 1.94, 2.24, 0.14, 2.08, paint, 0.066)
    # Upper and lower rear valances and a rolled lip over the lamps.
    for sign in [-1, 1]:
        profile(
            [
                [
                    (u * w, sign * (l - 0.13 * u**6 + offset), z)
                    for u in [-0.93, -0.87, -0.69, -0.45, 0, 0.45, 0.69, 0.87, 0.93]
                ]
                for z, offset in [(0.29, 0.025), (0.36, 0.065), (0.49, 0.06), (0.56, 0.03)]
            ],
            paint,
        )

    if wagon and name != "truck":
        profile(
            [
                [
                    (
                        x * w * (0.93 - 0.055 * k),
                        -l + 0.26 * k + 0.12 * x**4,
                        belt - 0.161 + 0.14 * k + 0.019 * (1 - x * x),
                    )
                    for x in [-1, -0.96, -0.8, -0.5, 0, 0.5, 0.8, 0.96, 1]
                ]
                for k in [0, 0.31, 0.82, 1]
            ],
            paint,
        )
    if van:
        # Window band, roof fairing and inset panels on the cargo and transit bodies.
        if name == "van":
            rows = []
            for y in (-2.36,-2.32,-2.14,-1.82,-1.24,-.6,0,.57,1.05):
                row=[]
                for k in (-1,1):
                    section=[(.83,1.12),(.934,1.175),(.966,1.27),(.96,1.53),(.942,2.07),(.919,2.29),(.897,2.37),(.815,2.402)]
                    for u,z in (section if k<0 else reversed(section)):
                        row.append((k*w*u,y+.12*u**6*min(1,abs(y/2.36)**8),z))
                rows.append(row)
            loft(rows,paint)
        if name == "truck":
            block(0, 0.921, h + 0.055, 2.11, 2.15, 0.324, paint, 0.156)
        if name == "bus":
            block(0, 0, h + 0.101, 1.64, 4.75, 0.263, paint, 0.11)
        block(0, base - 0.044, belt - 0.082, w * 1.79, 0.41, 0.259, paint, 0.117)
    if patrol:
        for k in [-1,1]:
            block(k*.511,0,h+.038,.098,.205,.136,black,.034)
    if name in ("sport", "interceptor"):
        for k in (-1, 1):
            # Raised rear haunches and side intake surround.
            profile([[(k*w*u, y, belt + z * sin(pi*t)) for u,z in
                      [(0.98,-0.065),(0.89,0.05),(0.75,0.071),(0.63,0.022)]]
                     for t in [i/10 for i in range(11)] for y in [-2.08+1.29*t]], paint)
            block(k*0.69, -1.97, 0.989, 0.062, 0.19, 0.195, paint, 0.03)
        block(0,-1.97,1.084,1.68,0.22,0.047,paint,0.09)
    smooth_finish(name)
    for a, b in [(rear, aft), (base, top)]:
        if a == rear and name in ("truck", "van"):
            continue
        profile(
            [
                edge(a, True),
                pane(
                    0.54 * a + 0.46 * b,
                    0.54 * (belt - 0.042) + 0.46 * (h - 0.048),
                    0.54 * lip + 0.46 * roof + 0.02,
                ),
                edge(b, False),
            ],
            "93b0c5",
        )
    for sign in [-1, 1]:
        for a, b in [(rear, aft), (base, top)]:
            if name == "van" and a == rear:
                continue
            split = 1.055 if name == "van" else (top + aft) / 2
            face(
                [
                    (sign * w * lip, a, belt - 0.042),
                    (sign * w * roof, b, h - 0.048),
                    (sign * w * roof, split, h - 0.048),
                    (sign * w * lip, split, belt - 0.042),
                ],
                "698698",
            )
    smooth_finish(name + "Glass")

    if van:
        for sign in [-1, 1]:
            block(sign * (w * 0.956), 0, belt + 0.025, 0.034, 2 * l - 0.41, 0.11, black, 0.017)
            block(sign * w, 0.05, 0.93, 0.038, 2 * l - 0.6, 0.129, "1e6477", 0.017)
            if name == "van":
                for j in range(3):
                    block(sign * 0.999, -2.06 + j * 1.01, 1.78, 0.014, 0.019, 0.89, "42474d")
                for z in (1.38,2.23):
                    rod((sign*.984,-2.22,z),(sign*.984,.87,z),.021,"8c969e")
                block(sign*1.01,.47,1.43,.039,.27,.071,black,.018)
                for j in range(3):
                    block(sign*.984,-1.74+j*.19,2.09,.032,.072,.113,"38515d",.014)
            if name == "truck":
                for j in range(3):
                    rod(
                        (sign * 0.84, -1.74 + j * 0.14, 1), (sign * 0.84, -1.74 + j * 0.14, 1.5), 0.054, black
                    )
                block(sign * 0.89, 0.31, 2.06, 0.2, 0.21, 1.66, white, 0.08)
            if name == "bus":
                block(sign * (w * 0.94), 0, 2.99, 0.08, 2 * l - 0.85, 0.29, white, 0.032)
        if name == "truck":
            block(0, -1.28, 1.13, 1.98, 2.31, 0.21, black, 0.092)
            rod((0, -1.4, 1.24), (0, -1.4, 1.32), 0.59, "444c54", 12)
        block(0, l + 0.023, 0.881, 1.67, 0.084, 0.37, black, 0.026)
        for z in [0.74, 0.831, 0.92, 1.01]:
            block(0, l + 0.073, z, 1.64, 0.019, 0.023, silver)
    # All-metal details that survive middle distance.
    for sign in [-1, 1]:
        for j in range(1, 8 if name == "bus" else 2):
            y = rear + (base - rear) * j / (8 if name == "bus" else 2)
            rod((sign * w * lip, y, belt - 0.04), (sign * w * roof, y, h - 0.046), 0.06, black, 6)
        rod((sign * w * lip, rear, belt - 0.014), (sign * w * lip, base, belt - 0.014), 0.017, silver, 6)
        block(sign * w * 0.644, -l, 0.688, 0.54, 0.057, 0.164, "831620", 0.03)
        block(sign * w * 0.656, l, 0.65, 0.52, 0.07, 0.162, "202938", 0.028)
        block(sign * w * 0.67, l + 0.038, 0.697, 0.43, 0.015, 0.024, "fffae2")
        block(sign * w * 0.676, l, 0.397, 0.365, 0.067, 0.124, black, 0.028)
        block(sign * w * 0.962, 0, 0.205, 0.063, 2 * ax - 2 * r - 0.16, 0.09, black, 0.022)
        if patrol:
            block(sign * 0.41, l + 0.115, 0.554, 0.072, 0.19, 0.64, black, 0.035)
            rod((sign * 0.68, -1.88, 1.02), (sign * 0.67, -2.03, 1.74), 0.012, black)
            for z in [0.393, 0.812]:
                block(sign * 1.008, 0, z, 0.013, 1.92, 0.033, "cfac59")
    block(0, -l, 0.62, 0.54, 0.065, 0.16, "dfe4db")
    block(0, -l - 0.015, 0.786, 1.62, 0.039, 0.021, silver)
    for sign in [-1, 1]:
        block(sign * 0.758, -l, 0.543, 0.18, 0.067, 0.03, "941426")
        block(sign * 0.736, -l - 0.038, 0.732, 0.26, 0.017, 0.019, "ffcb93")
        for j in range(4):
            block(sign * (0.52 + 0.075 * j), l + 0.046, 0.394, 0.03, 0.041, 0.094, "3b424a")
    block(0, l, 0.551, 0.877, 0.084, 0.399, black, 0.04)
    if patrol:
        block(0, 0, h + 0.096, 1.46, 0.321, 0.095, black, 0.077)
        for z in [0.36, 0.64]:
            rod((-0.63, l + 0.206, z), (0.63, l + 0.206, z), 0.042, black, 8)
    finish(name + "Trim")
    # Interior, wheel wells, belt line, door shut lines and suspension.
    block(0, base - 0.29, belt + 0.022, 1.54, 0.51, 0.113, black, 0.046)
    block(0, (aft + top) / 2, belt - 0.026, 1.73, top - aft + 0.61, 0.072, black, 0.03)
    for z in [0.406, 0.47, 0.534, 0.598, 0.662]:
        block(0, l + 0.053, z, 0.81, 0.021, 0.014, silver)
    for y in [-ax, ax]:
        rod((-0.85, y, 0.32), (0.85, y, 0.32), 0.068, "36393c")
        block(0, y, 0.259, 0.49, 0.37, 0.195, "535657", 0.052)
    block(0, 0, 0.19, w * 1.37, ax * 1.56, 0.12, "252832", 0.08)
    # Differential, ribbed transaxle cover, crossmembers and exhaust routing.
    rod((0, -ax, 0.115), (0, ax, 0.115), 0.06, "666868", 10)
    block(0, ax - 0.28, 0.123, 0.73, 0.64, 0.153, "51575a", 0.066)
    for j in range(9):
        block(0, ax - 0.55 + 0.067 * j, 0.044, 0.61, 0.031, 0.032, "899096", 0.011)
    for y in [-ax + 0.24, -0.71, 0.46, ax - 0.86]:
        block(0, y, 0.118, 1.41, 0.063, 0.061, "41494e")
    for sign in [-1, 1]:
        rod((sign * 0.31, ax, 0.112), (sign * 0.31, -ax, 0.099), 0.033, "99928b", 8)
        block(sign * 0.31, -0.53, 0.091, 0.147, 0.415, 0.085, "85776c", 0.04)
        for end in [-1, 1]:
            rod((sign * 0.353, ax * end * 0.67, 0.11), (sign * 0.768, ax * end, 0.24), 0.05, "50525a")
            rod((sign * 0.22, ax * end, 0.18), (sign * 0.768, ax * end, 0.19), 0.054, "65676b")
        for y in [top - 0.31, aft + 0.29]:
            block(sign * 0.407, y, belt + 0.073, 0.52, 0.172, 0.427, "31353a", 0.08)
            block(sign * 0.407, y, belt + 0.306, 0.296, 0.17, 0.164, black, 0.076)
        for y in [-0.85, 0.115]:
            block(sign * (w + 0.017), y, belt - 0.165, 0.187, 0.042, 0.028, silver, 0.016)
        for y in [-0.985, -0.196, 0.968]:
            rod(
                (sign * w * 1.006, y, 0.33 if abs(y) < 0.3 else 0.664),
                (sign * w * 1.006, y, belt - 0.071),
                0.009,
                black,
                5,
            )
        for yy in [-ax, ax]:
            last = None
            for i in range(16):
                t = pi * i / 15
                p = (sign * w * 0.997, yy + (r + 0.057) * cos(t), r + (r + 0.057) * sin(t))
                if last:
                    rod(last, p, 0.017, black, 5)
                last = p
        rod((sign * 0.481, -l - 0.063, 0.283), (sign * 0.481, ax, 0.217), 0.045, silver, 8)
        rod((sign * 0.481, -l - 0.034, 0.286), (sign * 0.481, -l - 0.078, 0.286), 0.038, black, 8)
        block(sign * 0.481, -1.16, 0.201, 0.28, 0.64, 0.16, "717376", 0.078)
        rod((sign * 0.47, l + 0.039, 0.61), (sign * 0.82, l + 0.039, 0.61), 0.032, "e6edf0", 8)
    # Nested LED lenses, side repeaters, mesh vents, fascia slats.
    for k in (-1, 1):
        for j in range(5):
            x = k*w*(0.493+0.075*j)
            block(x,l+0.041,0.638,0.051,0.016,0.043,"c5dde6",0.007)
            block(x,-l-0.035,0.687,0.053,0.016,0.036,"ff3727",0.007)
        block(k*w*1.002,0.778,belt-0.108,0.017,0.125,0.025,"ffe3a1")
        if name in ("interceptor","sport"):
            for j in range(4):
                block(k*w*1.008,-0.842+j*0.062,0.519,0.014,0.035,0.224,black)
        # Raised stitching along the squab and a door card.
        block(k*0.73,0,belt+0.008,0.096,1.17,0.114,"43372d",0.04)
        if van:
            for j in range(5):
                block(k*0.52, l+0.081, 0.74+j*0.068,0.49,0.016,0.009,"6a7981")
            if name=="bus":
                for j in range(7):
                    block(k*0.65,-3.49+j*0.904,1.544,0.58,0.195,0.69,"30465c",0.08)
            if name=="truck":
                for j in range(3):
                    block(k*1.065,0.69,0.42+j*0.19,0.23,0.67,0.055,silver,0.06)
    # Steering rim tilted toward the driver.
    cy = base - 0.515
    for j in range(16):
        def rim(i):
            a = i*pi/8
            return (-0.407+0.173*cos(a),cy+0.052*sin(a),belt+0.121+0.158*sin(a))
        rod(rim(j),rim(j+1),0.016,black)
        if j%6==0:
            rod((-0.407,cy,belt+0.121),rim(j),0.021,silver)
    finish(name + "Detail")
    for sign in [-1, 1]:
        block(sign * 1.077 * w, base - 0.315, belt + 0.091, 0.239, 0.159, 0.111, paint, 0.072)
        rod((sign * 0.868 * w, base - 0.3, belt), (sign * 1.052 * w, base - 0.31, belt + 0.091), 0.031, black)
        block(sign * 1.09 * w, base - 0.396, belt + 0.091, 0.182, 0.012, 0.074, silver)
    finish(name + "Mirrors")
    for sign in [-1, 1]:
        block(0, sign * (l-.065), 0.314, w * 1.89, 0.261, 0.156, paint, 0.126)
        block(0, sign * (l-.047), 0.233, w * 1.86, 0.231, 0.039, black, 0.101)
    finish(name + "Bumpers")
    if not van:
        # Cubic Hermite station data: waist rise, taper and crown loss.
        # Apply the same deformation field to every panel and lamp housing.
        knots = [
            (-1, -0.098, 0.145, 0.11),
            (-0.94, -0.019, 0.066, 0.09),
            (-0.82, 0.046, 0.018, 0.065),
            (-0.65, 0.065, 0, 0.035),
            (-0.47, 0.044, 0, 0.024),
            (-0.3, 0.021, 0, 0.008),
            (-0.12, 0.002, 0, 0),
            (0, 0, 0, 0),
            (0.18, -0.018, 0, 0.012),
            (0.36, -0.035, 0, 0.056),
            (0.55, -0.044, 0, 0.083),
            (0.68, -0.047, 0, 0.11),
            (0.8, -0.073, 0.008, 0.12),
            (0.92, -0.128, 0.048, 0.14),
            (0.975, -0.198, 0.103, 0.16),
            (1, -0.239, 0.161, 0.18),
        ]

        def field(t):
            i = next(j for j in range(1, len(knots)) if knots[j][0] >= t)
            a, b, c, d = knots[max(0, i - 2)], knots[i - 1], knots[i], knots[min(i + 1, len(knots) - 1)]
            u = (t - b[0]) / (c[0] - b[0])
            return [
                b[k]
                + 0.5
                * u
                * (
                    c[k]
                    - a[k]
                    + u * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + u * (3 * (b[k] - c[k]) + d[k] - a[k]))
                )
                for k in (1, 2, 3)
            ]

        for suffix in ["", "Glass", "Trim", "Detail", "Mirrors", "Bumpers"]:
            mesh = bpy.data.objects[name + suffix].data
            for vertex in mesh.vertices:
                x, y, z = vertex.co
                t = max(-1, min(1, y / l))
                rise, taper, drop = field(t)
                upper = max(0, min(1, (z - belt + 0.04) / (h - belt)))
                weight = max(0, min(1, (z - 0.36) / 0.54))
                fender = math.exp(-(((abs(y) - ax) / 0.42) ** 2))
                arch = math.exp(-(((abs(y) - ax) / 0.48) ** 4)) * min(1, abs(x / w) ** 4)
                crease = 0.047 * fender * math.exp(-(((abs(x / w) - 0.785) / 0.16) ** 2))
                dz = -0.116 * upper * min(1, (abs(y + 0.22) / 1.7) ** 2) + (
                    rise * (1 - upper) + crease * (1 - upper) - drop * upper
                ) * weight * (1 - 0.84 * arch)
                vertex.co = (
                    x * (1 - taper * 0.68 - 0.046 * upper**2),
                    y - 0.09 * t**7 * (x / w) ** 4,
                    z + dz,
                )
            mesh.update()
    else:
        # Compound rollover at the headers, wraparound screen, tumblehome.
        for suffix in ["", "Glass", "Trim", "Detail", "Mirrors", "Bumpers"]:
            mesh = bpy.data.objects[name + suffix].data
            for vertex in mesh.vertices:
                x,y,z = vertex.co
                t = max(-1, min(1, y/l))
                u = max(0, min(1, (z-belt+0.23)/(h-belt+0.23)))
                vertex.co = (x*(1-0.046*u*u-0.044*t**8),
                             y-0.123*t**7*(x/w)**4-0.17*u*u*max(0,t),
                             z-0.127*u*(x/w)**4-0.09*u*t**6)
            mesh.update()
    # Distant silhouette with tyres baked into the same draw.
    shell(
        [(-l, 0.24, 0.72, 0.92 * w), (-ax, 0.19, belt, w), (ax, 0.19, belt, w), (l, 0.26, 0.69, 0.92 * w)],
        paint,
    )
    shell(
        [
            (rear, belt - 0.08, belt, 0.9 * w),
            (aft, belt - 0.11, h, roof * w),
            (top, belt - 0.11, h, roof * w),
            (base, belt - 0.06, belt, 0.91 * w),
        ],
        glass,
    )
    block(0, (aft+top)/2, h, w*roof*2, top-aft+0.14, 0.067, paint,0.066)
    for k in [-1,1]:
        block(k*w*0.63, -l, 0.63, 0.42,0.062,0.124,"af3033")
        block(k*w*0.63, l, 0.62, 0.42,0.062,0.115,white)
        rod((k*w*0.9,base,belt),(k*roof*w,top,h),0.051,paint)
        rod((k*w*0.9,rear,belt),(k*roof*w,aft,h),0.077,paint)
    for y in [-ax, ax]:
        rod((-w, y, r), (w, y, r), r, black, 8)
    finish(name + "Far")


for name, spec in specs.items():
    vehicle(name, spec)
rod((-0.119, 0, 0), (0.119, 0, 0), 0.35, "151617", 32)
smooth_finish("rubber")
for side in [-1, 1]:
    rod((0, 0, 0), (side * 0.125, 0, 0), 0.252, "33363a", 28)
    rod((0, 0, 0), (side * 0.128, 0, 0), 0.189, "3e464a", 26)
    for i in range(28):
        a = i * pi / 14
        b = a + pi / 14
        rod(
            (side * 0.132, 0.243 * cos(a), 0.243 * sin(a)),
            (side * 0.132, 0.243 * cos(b), 0.243 * sin(b)),
            0.009,
            "a4aaad",
            4,
        )
    for i in range(10):
        a = i * pi * 0.2 + (-0.095 if i % 2 else 0.095)
        rod(
            (side * 0.137, 0.044 * cos(a), 0.044 * sin(a)),
            (side * 0.137, 0.242 * cos(a + 0.18), 0.242 * sin(a + 0.18)),
            0.016,
            "80898e",
            5,
        )
    rod((0, 0, 0), (side * 0.147, 0, 0), 0.062, "373c41", 12)
    for j in range(5):
        a = j * 2 * pi / 5
        rod(
            (side * 0.146, 0.041 * cos(a), 0.041 * sin(a)),
            (side * 0.153, 0.041 * cos(a), 0.041 * sin(a)),
            0.009,
            silver,
            5,
        )
finish("alloy")
rod((-0.122, 0, 0), (0.122, 0, 0), 0.35, black, 12)
for side in [-1, 1]:
    rod((0, 0, 0), (side * 0.126, 0, 0), 0.22, "63686e", 10)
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
    for i in range(6):
        block(sign * 0.646, -1.27 + i * 0.19, 2.68, 0.05, 0.068, 0.324, black)
    rod((sign * 0.37, -1.2, 2.57), (sign * 0.37, -2.54, 2.56), 0.2, "464b4a", 12)
    rod((sign * 0.4, 2.05, 0.91), (sign * 0.4, 3.19, 0.932), 0.018, black)
    rod((sign * 0.21, 1.85, 0.86), (sign * 0.21, 1.85, 0.43), 0.085, black)
rod((0, 1.75, 0.48), (0, 2.14, 0.48), 0.267, navy, 16)
rod((0, 2.14, 0.48), (0, 2.16, 0.48), 0.195, silver, 16)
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
