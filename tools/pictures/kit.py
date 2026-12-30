"""Building blocks for the game's pictures: shapes, materials, the camera and the light. Metres, z up, nose to +x."""
import math
import random
from contextlib import contextmanager

import bpy
from mathutils import Matrix, Vector

TILT = math.radians(45)  # how far the camera looks down; the map in src/theatre/tilt.ts uses the same angle
stack = [Matrix()]
mats = {}


@contextmanager
def at(x=0, y=0, z=0, yaw=0, pitch=0, roll=0, s=1):
    """Everything inside is moved, turned (degrees) and scaled together."""
    r = math.radians
    m = (
        Matrix.Translation((x, y, z))
        @ Matrix.Rotation(r(yaw), 4, 'Z')
        @ Matrix.Rotation(r(-pitch), 4, 'Y')
        @ Matrix.Rotation(r(roll), 4, 'X')
        @ Matrix.Scale(s, 4)
    )
    stack.append(stack[-1] @ m)
    yield
    stack.pop()


def rgb(hexa):
    h = hexa.lstrip('#')
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return (*[v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c], 1)


def mat(color, rough=0.6, metal=0.0, second=None, third=None, size=1.0, glow=0.0, dirt=0.35, windows=None):
    """A paint: one colour, or patches of up to three; darker in the corners. `windows` are lit in the night picture."""
    key = (color, rough, metal, second, third, size, glow, dirt, windows)
    if key in mats:
        return mats[key]
    m = bpy.data.materials.new(str(len(mats)))
    m.use_nodes = True
    n, link = m.node_tree.nodes, m.node_tree.links.new
    p = next(x for x in n if x.type == 'BSDF_PRINCIPLED')
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    coord = n.new('ShaderNodeTexCoord')
    out = None
    if second:
        noise = n.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = size
        noise.inputs['Detail'].default_value = 1.5
        link(coord.outputs['Object'], noise.inputs['Vector'])
        ramp = n.new('ShaderNodeValToRGB')
        ramp.color_ramp.interpolation = 'CONSTANT'
        e = ramp.color_ramp.elements
        e[0].color = rgb(color)
        e[1].position, e[1].color = 0.52, rgb(second)
        if third:
            x = e.new(0.6)
            x.color = rgb(third)
        link(noise.outputs[0], ramp.inputs[0])
        out = ramp.outputs[0]
    if windows:
        brick = n.new('ShaderNodeTexBrick')
        brick.offset = 0
        for k, v in {'Scale': 1, 'Mortar Size': 0.32, 'Brick Width': 1.5, 'Row Height': 1.7, 'Mortar Smooth': 0}.items():
            brick.inputs[k].default_value = v
        brick.inputs['Color1'].default_value = rgb(windows)
        brick.inputs['Color2'].default_value = rgb('#22303c')
        brick.inputs['Mortar'].default_value = rgb(color)
        # walls run along x or along y: the sum of both walks round the house, z climbs it
        split, add, join = n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeMath'), n.new('ShaderNodeCombineXYZ')
        link(coord.outputs['Object'], split.inputs[0])
        link(split.outputs[0], add.inputs[0])
        link(split.outputs[1], add.inputs[1])
        link(add.outputs[0], join.inputs[0])
        link(split.outputs[2], join.inputs[1])
        link(join.outputs[0], brick.inputs['Vector'])
        geo, up, big = n.new('ShaderNodeNewGeometry'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeMath')
        link(geo.outputs['Normal'], up.inputs[0])
        link(up.outputs[2], big.inputs[0])
        big.operation, big.inputs[1].default_value = 'GREATER_THAN', 0.5
        mix = n.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        link(big.outputs[0], mix.inputs[0])
        link(brick.outputs[0], mix.inputs[6])
        mix.inputs[7].default_value = rgb(color)
        out = mix.outputs[2]
        # the panes glow in the night pass only; the driver is the scene's own number
        lit, dark, both = n.new('ShaderNodeMath'), n.new('ShaderNodeMath'), n.new('ShaderNodeMath')
        lit.operation, lit.inputs[0].default_value = 'SUBTRACT', 1
        link(brick.outputs[1], lit.inputs[1])
        dark.operation, dark.inputs[0].default_value = 'SUBTRACT', 1
        link(big.outputs[0], dark.inputs[1])
        both.operation = 'MULTIPLY'
        link(lit.outputs[0], both.inputs[0])
        link(dark.outputs[0], both.inputs[1])
        some = n.new('ShaderNodeTexWhiteNoise')
        snap = n.new('ShaderNodeVectorMath')
        snap.operation = 'SNAP'
        snap.inputs[1].default_value = (1.5, 1.7, 1)
        link(join.outputs[0], snap.inputs[0])
        link(snap.outputs[0], some.inputs[0])
        on = n.new('ShaderNodeMath')
        on.operation, on.inputs[1].default_value = 'GREATER_THAN', 0.35
        link(some.outputs[0], on.inputs[0])
        few = n.new('ShaderNodeMath')
        few.operation = 'MULTIPLY'
        link(both.outputs[0], few.inputs[0])
        link(on.outputs[0], few.inputs[1])
        power = n.new('ShaderNodeMath')
        power.operation, power.name = 'MULTIPLY', 'night'
        power.inputs[1].default_value = 0
        link(few.outputs[0], power.inputs[0])
        p.inputs['Emission Color'].default_value = rgb('#ffc873')
        link(power.outputs[0], p.inputs['Emission Strength'])
    if dirt:
        ao = n.new('ShaderNodeAmbientOcclusion')
        ao.inputs['Distance'].default_value = 1.2
        ao.samples = 6
        shade = n.new('ShaderNodeMix')
        shade.data_type, shade.blend_type = 'RGBA', 'MULTIPLY'
        shade.inputs[0].default_value = dirt * 2
        shade.clamp_factor = True
        if out:
            link(out, shade.inputs[6])
        else:
            shade.inputs[6].default_value = rgb(color)
        link(ao.outputs[0], shade.inputs[7])
        out = shade.outputs[2]
    if out:
        link(out, p.inputs['Base Color'])
    else:
        p.inputs['Base Color'].default_value = rgb(color)
    if glow:
        p.inputs['Emission Color'].default_value = rgb(color)
        p.inputs['Emission Strength'].default_value = glow
    mats[key] = m
    return m


def put(verts, faces, m, local=None, bevel=0.0, smooth=False):
    me = bpy.data.meshes.new('m')
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    me.materials.append(m)
    o = bpy.data.objects.new('o', me)
    bpy.context.collection.objects.link(o)
    o.matrix_world = stack[-1] @ (local or Matrix())
    if smooth:
        me.shade_smooth()
    if bevel:
        b = o.modifiers.new('b', 'BEVEL')
        b.width, b.segments, b.limit_method = bevel, 2, 'ANGLE'
        me.shade_smooth()
        o.modifiers.new('n', 'WEIGHTED_NORMAL')
    return o


def move(p, rot=(0, 0, 0)):
    r = [math.radians(a) for a in rot]
    return (
        Matrix.Translation(p)
        @ Matrix.Rotation(r[2], 4, 'Z')
        @ Matrix.Rotation(r[1], 4, 'Y')
        @ Matrix.Rotation(r[0], 4, 'X')
    )


def box(m, sx, sy, sz, x=0, y=0, z=0, rot=(0, 0, 0), bevel=0.05, top=1.0):
    """z is the middle; `top` narrows the upper side."""
    a, b, c = sx / 2, sy / 2, sz / 2
    v = [(-a, -b, -c), (a, -b, -c), (a, b, -c), (-a, b, -c)]
    v += [(x_ * top, y_ * top, c) for x_, y_, _ in v]
    f = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return put(v, f, m, move((x, y, z), rot), min(bevel, a * 0.6, b * 0.6, c * 0.6))


def ring(r, z, n, squash=1.0):
    return [(r * math.cos(2 * math.pi * i / n), r * squash * math.sin(2 * math.pi * i / n), z) for i in range(n)]


def turned(m, profile, x=0, y=0, z=0, rot=(0, 0, 0), n=20, smooth=True):
    """A lathe: profile is a list of (radius, height)."""
    v, f = [], []
    for r, h in profile:
        v += ring(max(r, 0.001), h, n)
    for k in range(len(profile) - 1):
        for i in range(n):
            j = (i + 1) % n
            f.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
    f.append(tuple(reversed(range(n))))
    f.append(tuple(range((len(profile) - 1) * n, len(profile) * n)))
    o = put(v, f, m, move((x, y, z), rot))
    if smooth:
        o.data.shade_smooth()
        o.data.set_sharp_from_angle(angle=math.radians(38))
    return o


def cyl(m, r, h, x=0, y=0, z=0, rot=(0, 0, 0), r2=None, n=20):
    """z is the middle."""
    return turned(m, [(r, -h / 2), (r if r2 is None else r2, h / 2)], x, y, z, rot, n)


def bar(m, a, b, r, n=10):
    a, b = Vector(a), Vector(b)
    d = b - a
    q = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    o = turned(m, [(r, 0), (r, d.length)], n=n)
    o.matrix_world = stack[-1] @ Matrix.Translation(a) @ q
    return o


def dome(m, r, x=0, y=0, z=0, tall=1.0, n=24, bulb=0.0):
    p = []
    for i in range(9):
        a = math.pi / 2 * i / 8
        p.append((r * math.cos(a) * (1 + bulb * math.sin(2 * a)), r * tall * math.sin(a)))
    return turned(m, p, x, y, z, n=n)


def loft(m, secs, n=20):
    """A body along x: sections of (x, half width, half height, middle z, power)."""
    v, f = [], []
    for s in secs:
        x, w, h = s[:3]
        z, p = (s[3] if len(s) > 3 else 0), (s[4] if len(s) > 4 else 2)
        for i in range(n):
            a = 2 * math.pi * i / n
            c, si = math.cos(a), math.sin(a)
            v.append((x, w * math.copysign(abs(c) ** (2 / p), c), z + h * math.copysign(abs(si) ** (2 / p), si)))
    for k in range(len(secs) - 1):
        for i in range(n):
            j = (i + 1) % n
            f.append((k * n + i, (k + 1) * n + i, (k + 1) * n + j, k * n + j))
    f += [tuple(range(n)), tuple(reversed(range((len(secs) - 1) * n, len(secs) * n)))]
    if secs[0][0] < secs[-1][0]:
        f = [tuple(reversed(q)) for q in f]
    o = put(v, f, m)
    o.data.shade_smooth()
    o.data.set_sharp_from_angle(angle=math.radians(40))
    return o


def plate(m, pts, thick, x=0, y=0, z=0, rot=(0, 0, 0), bevel=0.02):
    """A flat piece with this outline (x, y), such as a wing."""
    area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1]))
    if area < 0:
        pts = list(reversed(pts))
    n = len(pts)
    v = [(a, b, -thick / 2) for a, b in pts] + [(a, b, thick / 2) for a, b in pts]
    f = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    f += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return put(v, f, m, move((x, y, z), rot), min(bevel, thick * 0.4))


def both(m, pts, thick, z=0, rise=0):
    """A pair of wings: the outline of the left one, mirrored for the right one."""
    plate(m, pts, thick, z=z, rot=(rise, 0, 0))
    plate(m, [(a, -b) for a, b in pts], thick, z=z, rot=(-rise, 0, 0))


def blob(m, r, x, y, z, sq=0.8, rng=random, rough=0.18):
    """A lump: tree tops, bushes, rocks."""
    n, k, v, f = 9, 6, [], []
    for i in range(k + 1):
        a = math.pi * i / k
        for j in range(n):
            b = 2 * math.pi * j / n
            d = r * (1 + rng.uniform(-rough, rough))
            v.append((d * math.sin(a) * math.cos(b), d * math.sin(a) * math.sin(b), -d * sq * math.cos(a)))
    for i in range(k):
        for j in range(n):
            f.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
    return put(v, f, m, move((x, y, z)), smooth=True)


def pad(color, second, r, squash=1.0, soft=0.28, size=0.5):
    """Bare ground under an asset, fading out at its edge so that it sits in any landscape."""
    key = ('pad', color, second, r, soft)
    if key not in mats:
        m = bpy.data.materials.new('pad')
        m.use_nodes = True
        n, link = m.node_tree.nodes, m.node_tree.links.new
        p = next(x for x in n if x.type == 'BSDF_PRINCIPLED')
        p.inputs['Roughness'].default_value = 0.95
        c, noise, ramp = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeTexNoise'), n.new('ShaderNodeValToRGB')
        noise.inputs['Scale'].default_value, noise.inputs['Detail'].default_value = size, 6
        link(c.outputs['Object'], noise.inputs['Vector'])
        ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.35, rgb(color)
        ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.68, rgb(second)
        link(noise.outputs[0], ramp.inputs[0])
        link(ramp.outputs[0], p.inputs['Base Color'])
        length, wob, add, fade = (
            n.new('ShaderNodeVectorMath'),
            n.new('ShaderNodeTexNoise'),
            n.new('ShaderNodeMath'),
            n.new('ShaderNodeMapRange'),
        )
        length.operation = 'LENGTH'
        link(c.outputs['Object'], length.inputs[0])
        wob.inputs['Scale'].default_value = 2.6 / r
        wob.inputs['Detail'].default_value = 5
        link(c.outputs['Object'], wob.inputs['Vector'])
        add.operation = 'MULTIPLY_ADD'
        add.inputs[1].default_value = r * 0.55
        link(wob.outputs[0], add.inputs[0])
        link(length.outputs[1], add.inputs[2])
        fade.inputs[1].default_value, fade.inputs[2].default_value = r * (1.24 - soft), r * 1.24
        fade.inputs[3].default_value, fade.inputs[4].default_value = 1, 0
        link(add.outputs[0], fade.inputs[0])
        link(fade.outputs[0], p.inputs['Alpha'])
        mats[key] = m
    o = put(ring(r * 1.3, 0, 48), [tuple(range(48))], mats[key], move((0, 0, 0.03)))
    o.matrix_world = o.matrix_world @ Matrix.Scale(squash, 4, (0, 1, 0))
    return o


# ---------- scene ----------
def setup(samples=96):
    s = bpy.context.scene
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    s.render.engine = 'CYCLES'
    p = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA', 'HIP', 'METAL'):
        try:
            p.compute_device_type = kind
            p.get_devices()
        except TypeError:
            continue
        if any(d.type == kind for d in p.devices):
            for d in p.devices:
                d.use = d.type == kind
            s.cycles.device = 'GPU'
            break
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 4
    s.render.film_transparent = True
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    s.render.use_persistent_data = True
    s.view_settings.view_transform = 'Standard'
    s.view_settings.look = 'None'
    s.view_settings.exposure = 0.1
    w = s.world or bpy.data.worlds.new('w')
    s.world = w
    w.use_nodes = True
    bg = next(x for x in w.node_tree.nodes if x.type == 'BACKGROUND')
    bg.inputs[0].default_value = (0.62, 0.76, 1, 1)
    bg.inputs[1].default_value = 0.75


def clear():
    for o in list(bpy.data.objects):
        d = o.data
        bpy.data.objects.remove(o)
        if d and not d.users:
            {'MESH': bpy.data.meshes, 'LIGHT': bpy.data.lights, 'CAMERA': bpy.data.cameras}[
                'MESH' if isinstance(d, bpy.types.Mesh) else 'CAMERA' if isinstance(d, bpy.types.Camera) else 'LIGHT'
            ].remove(d)


def stage(span, mid, ground=True, side=0.0):
    """Camera and light: `span` metres across the picture, looking at a point `mid` metres above the ground; `side`
    moves the asset to the left by this share of the picture, to leave room for its shadow."""
    s = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    bpy.context.collection.objects.link(cam)
    cam.data.type, cam.data.ortho_scale = 'ORTHO', span
    cam.data.clip_end = 2000
    d = 500
    cam.location = (side * span, -d * math.cos(TILT), mid + d * math.sin(TILT))
    cam.rotation_euler = (math.pi / 2 - TILT, 0, 0)
    s.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    bpy.context.collection.objects.link(sun)
    sun.data.energy, sun.data.angle, sun.data.color = 4.2, math.radians(3), (1, 0.93, 0.8)
    # from the west and a little south, half way up: it lights the sides the camera sees
    sun.rotation_euler = (math.radians(16), math.radians(-38), 0)
    if ground:
        o = put(ring(span * 2, 0, 32), [tuple(range(32))], mat('#808080', dirt=0))
        o.is_shadow_catcher = True


def shoot(path, size, night=False):
    s = bpy.context.scene
    s.render.resolution_x = s.render.resolution_y = size
    s.render.resolution_percentage = 100
    s.render.filepath = path
    if night:
        bg = next(x for x in s.world.node_tree.nodes if x.type == 'BACKGROUND')
        was, bg.inputs[1].default_value = bg.inputs[1].default_value, 0
        for o in bpy.data.objects:
            if o.name.startswith('sun'):
                o.hide_render = True
            if o.is_shadow_catcher:
                o.hide_render = True
        for m in mats.values():
            if x := m.node_tree.nodes.get('night'):
                x.inputs[1].default_value = 3
    bpy.ops.render.render(write_still=True)
    if night:
        bg.inputs[1].default_value = was
        for m in mats.values():
            if x := m.node_tree.nodes.get('night'):
                x.inputs[1].default_value = 0
