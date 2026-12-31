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
    "sedan":(2.32,.96,1.46,1.43,.346),
    "hatch":(1.99,.91,1.49,1.26,.33),
    "suv":(2.45,1,1.79,1.48,.381),
    "van":(2.56,1.04,2.46,1.57,.397),
    "truck":(2.48,1.19,3.13,1.53,.47),
    "bus":(4.6,1.18,3.21,2.92,.46),
    "police":(2.41,.99,1.48,1.47,.36),
    "interceptor":(2.42,.99,1.36,1.51,.35),
    "patrolSUV":(2.48,1,1.79,1.49,.39)
}

def smooth_finish(name):
    finish(name)
    mesh=bpy.data.objects[name].data
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00001)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.normal_update()
    for f in bm.faces:
        f.smooth=True
    for e in bm.edges:
        e.smooth=e.calc_face_angle(2)<.63
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()

def profile(stations, tint):
    # Open curved sheets, from driver side to passenger side.
    for a,b in zip(stations,stations[1:]):
        for j in range(1,len(a)):
            face([a[j-1],a[j],b[j],b[j-1]],tint)

def vehicle(name,spec):
    l,w,h,ax,r=spec
    patrol=name in ("police","patrolSUV","interceptor")
    van=name in ("truck","bus","van")
    wagon=van or name in ("hatch","suv","patrolSUV")
    paint="121b28" if patrol else "ffffff"
    belt=1.24 if van else 1.01 if h>1.6 else .925
    rear=-l+.12 if wagon else -1.85
    base=l-.13 if van else 1.34
    top=base-(.32 if van else .94)
    aft=rear+(.21 if wagon else .96)
    # A short sleeper on a ladder frame leaves the kingpin exposed.
    if name=="truck": rear,aft=-.12,.08
    lip=.946 if van else .9
    roof=.898 if van else .749
    def ring(y):
        end=(abs(y)/l)**6
        arch=r+.063
        d=abs(abs(y)-ax)
        low=.19+.08*end if d>=arch else r+math.sqrt(arch**2-d**2)
        shoulder=belt-.13*end-.038*y/l
        width=w*(1-.075*end+.012*math.exp(-d*d*5))
        pts=[(.65,.245),(.835,low),(.972,low),(1,low+.18*(shoulder-low)),
             (1.003,low+.64*(shoulder-low)),(.989,shoulder-.056),(.953,shoulder-.01),
             (.84,shoulder+.012),(.71,shoulder+.021),(.53,shoulder+.014)]
        return [(sign*x*width,y,z) for sign in [-1,1] for x,z in (pts if sign<0 else reversed(pts))]
    stations=set([-l,l,-l+.07,l-.07]+[l*i/12 for i in range(-11,12)])
    for sign in [-1,1]:
        for i in range(17): stations.add(sign*ax+(r+.063)*cos(i*pi/16))
        for j in [-1,1]: stations.add(sign*ax+j*(r+.069))
    rows=[ring(y) for y in sorted(stations)]
    loft(rows,paint)
    def pane(y,z,scale):
        return [(x*w*scale,y,z+.045*(1-x*x)) for x in [-1,-.94,-.7,-.34,0,.34,.7,.94,1]]
    def edge(y,bottom):
        return pane(y,belt-.042 if bottom else h-.048,lip if bottom else roof)
    profile([edge(aft,False),pane(aft+.14,h-.018,roof+.024),
             pane((aft+top)/2,h,roof+.033),pane(top-.12,h-.02,roof+.022),edge(top,False)],paint)
    for sign in [-1,1]:
        for yy,yy2 in [(rear,aft),(base,top)]:
            rod((sign*w*lip,yy,belt-.034),(sign*w*roof,yy2,h-.045),.054 if yy==base else .09,paint,9)
        rod((sign*w*roof,top,h-.045),(sign*w*roof,aft,h-.045),.046,paint,8)
        if patrol:
            block(sign*w,0,.611,.023,1.94,.487,white,.025)
    if name=="truck":block(0,-.14,1.94,2.24,.14,2.08,paint,.066)
    smooth_finish(name)
    for a,b in [(rear,aft),(base,top)]:
        profile([edge(a,True),pane(.54*a+.46*b,.54*(belt-.042)+.46*(h-.048),.54*lip+.46*roof+.02),edge(b,False)],"93b0c5")
    for sign in [-1,1]:
        for a,b in [(rear,aft),(base,top)]:
            face([(sign*w*lip,a,belt-.042),(sign*w*roof,b,h-.048),(sign*w*roof,(top+aft)/2,h-.048),
                  (sign*w*lip,(top+aft)/2,belt-.042)],"698698")
    smooth_finish(name+"Glass")
    # All-metal details that survive middle distance.
    for sign in [-1,1]:
        for j in range(1,8 if name=="bus" else 2):
            y=rear+(base-rear)*j/(8 if name=="bus" else 2)
            rod((sign*w*lip,y,belt-.04),(sign*w*roof,y,h-.046),.06,black,6)
        rod((sign*w*lip,rear,belt-.014),(sign*w*lip,base,belt-.014),.017,silver,6)
        block(sign*w*.644,-l,.688,.54,.057,.164,"831620",.03)
        block(sign*w*.656,l,.65,.52,.07,.162,"202938",.028)
        block(sign*w*.67,l+.038,.697,.43,.015,.024,"fffae2")
        block(sign*w*.676,l,.397,.365,.067,.124,black,.028)
        block(sign*w*.962,0,.205,.063,2*ax-2*r-.16,.09,black,.022)
        if patrol:
            block(sign*.41,l+.115,.554,.072,.19,.64,black,.035)
            rod((sign*.68,-1.88,1.02),(sign*.67,-2.03,1.74),.012,black)
            for z in [.393,.812]: block(sign*1.008,0,z,.013,1.92,.033,"cfac59")
    block(0,-l,.62,.54,.065,.16,"dfe4db")
    block(0,l,.551,.877,.084,.399,black,.04)
    if patrol:
        block(0,h*.0,h+.096,1.46,.321,.095,black,.077)
        for z in [.36,.64]:rod((-.63,l+.206,z),(.63,l+.206,z),.042,black,8)
    finish(name+"Trim")
    # Interior, wheel wells, belt line, door shut lines and suspension.
    block(0,base-.29,belt+.022,1.54,.51,.113,black,.046)
    block(0,(aft+top)/2,belt-.026,1.73,top-aft+.61,.072,black,.03)
    for z in [.406,.47,.534,.598,.662]:block(0,l+.053,z,.81,.021,.014,silver)
    for y in [-ax,ax]:
        rod((-.85,y,.32),(.85,y,.32),.068,"36393c")
        block(0,y,.259,.49,.37,.195,"535657",.052)
    block(0,0,.19,w*1.37,ax*1.56,.12,"252832",.08)
    for sign in [-1,1]:
        for y in [top-.31,aft+.29]:
            block(sign*.407,y,belt+.073,.52,.172,.427,"31353a",.08)
            block(sign*.407,y,belt+.306,.296,.17,.164,black,.076)
        for y in [-.85,.115]:
            block(sign*(w+.017),y,belt-.165,.187,.042,.028,silver,.016)
        for y in [-.985,-.196,.968]:
            rod((sign*w*1.006,y,.33 if abs(y)<.3 else .664),(sign*w*1.006,y,belt-.071),.009,black,5)
        for yy in [-ax,ax]:
            last=None
            for i in range(16):
                t=pi*i/15
                p=(sign*w*.997,yy+(r+.057)*cos(t),r+(r+.057)*sin(t))
                if last:rod(last,p,.017,black,5)
                last=p
        rod((sign*.481,-l-.063,.283),(sign*.481,ax,.217),.045,silver,8)
        rod((sign*.481,-l-.034,.286),(sign*.481,-l-.078,.286),.038,black,8)
        block(sign*.481,-1.16,.201,.28,.64,.16,"717376",.078)
        rod((sign*.47,l+.039,.61),(sign*.82,l+.039,.61),.032,"e6edf0",8)
    finish(name+"Detail")
    for sign in [-1,1]:
        block(sign*1.077*w,base-.315,belt+.091,.239,.159,.111,paint,.072)
        rod((sign*.868*w,base-.3,belt),(sign*1.052*w,base-.31,belt+.091),.031,black)
        block(sign*1.09*w,base-.396,belt+.091,.182,.012,.074,silver)
    finish(name+"Mirrors")
    for sign in [-1,1]:
        block(0,sign*l,.291,w*1.83,.173,.112,paint,.069)
        block(0,sign*l,.234,w*1.85,.141,.035,black,.054)
    finish(name+"Bumpers")
    # Distant silhouette with tyres baked into the same draw.
    shell([(-l,.24,.72,.92*w),(-ax,.19,belt,w),(ax,.19,belt,w),(l,.26,.69,.92*w)],paint)
    shell([(rear,belt-.08,belt,.9*w),(aft,belt-.11,h,roof*w),(top,belt-.11,h,roof*w),(base,belt-.06,belt,.91*w)],glass)
    for y in [-ax,ax]:rod((-w,y,r),(w,y,r),r,black,8)
    finish(name+"Far")

for name,spec in specs.items(): vehicle(name,spec)
rod((-.119,0,0),(.119,0,0),.35,"151617",32)
smooth_finish("rubber")
for side in [-1,1]:
    rod((0,0,0),(side*.125,0,0),.252,"33363a",28)
    rod((0,0,0),(side*.128,0,0),.205,"72797d",26)
    for i in range(10):
        a=i*pi*.2
        rod((side*.137,.044*cos(a),.044*sin(a)),(side*.137,.242*cos(a+.18),.242*sin(a+.18)),.021,silver,5)
    rod((0,0,0),(side*.147,0,0),.062,"bbc1c7",12)
finish("alloy")
rod((-.122,0,0),(.122,0,0),.35,black,12)
for side in [-1,1]:rod((0,0,0),(side*.126,0,0),.22,"63686e",10)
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
        block(sign*.646,-1.27+i*.19,2.68,.05,.068,.324,black)
    rod((sign*.37,-1.2,2.57),(sign*.37,-2.54,2.56),.2,"464b4a",12)
    rod((sign*.4,2.05,.91),(sign*.4,3.19,.932),.018,black)
    rod((sign*.21,1.85,.86),(sign*.21,1.85,.43),.085,black)
rod((0,1.75,.48),(0,2.14,.48),.267,navy,16)
rod((0,2.14,.48),(0,2.16,.48),.195,silver,16)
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
