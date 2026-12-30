"""The places being defended, each with a landmark it is known for (no place of worship), and what grows between them."""
import math
import random

from kit import at, bar, blob, box, cyl, dome, mat, pad, plate, put, turned

STONE = lambda: mat('#d8b98a', 0.85)
PINK = lambda: mat('#c98a6a', 0.85)
WHITE = lambda: mat('#ece8de', 0.75)
ROOF = lambda: mat('#b4553a', 0.85)
SLATE = lambda: mat('#5a6a72', 0.7)
SHADE = lambda: mat('#2c2723', 0.95)
WOOD = lambda: mat('#6d5138', 0.9)
WATER = lambda: mat('#2f6f86', 0.12, 0.1, dirt=0)


def tree(x, y, r=1.6, rng=random, kind='leaf'):
    if kind == 'palm':
        h = rng.uniform(4.2, 6.2)
        lean = rng.uniform(-0.9, 0.9)
        bar(mat('#8a6d4b', 0.9), (x, y, 0), (x + lean, y, h), 0.2, 7)
        leaf = mat('#5b8a35', 0.7)
        for i in range(9):
            with at(x + lean, y, h, yaw=40 * i + rng.uniform(-9, 9), pitch=-24):
                plate(leaf, [(0, -0.12), (1.2, -0.42), (2.9, 0), (1.2, 0.42), (0, 0.12)], 0.05)
        return
    if kind == 'pine':
        h = r * 3.2
        cyl(WOOD(), 0.2, 1, x, y, 0.5, n=7)
        g = mat('#2f5a36', 0.9)
        for i in range(3):
            k = 1 - i * 0.27
            turned(g, [(r * k, 0), (0.05, h * 0.5)], x, y, 0.7 + h * 0.24 * i, n=9, smooth=False)
        return
    cyl(WOOD(), 0.22, r, x, y, r / 2, n=7)
    g = mat(rng.choice(('#4d7a30', '#5d8a36', '#3f6b2c')), 0.95)
    blob(g, r, x, y, r * 1.5, 0.85, rng)
    blob(g, r * 0.7, x + r * 0.7, y - r * 0.3, r * 1.2, 0.85, rng)


def house(x, y, w, d, h, wall, roof=None, yaw=0):
    """With a roof colour it gets a pitched roof, otherwise a flat one with a tank on it."""
    with at(x, y, yaw=yaw):
        box(wall, w, d, h, z=h / 2, bevel=0.06)
        if roof:
            a, b, t = w / 2 + 0.25, d / 2 + 0.25, h + d * 0.34
            put([(-a, -b, h), (a, -b, h), (a, b, h), (-a, b, h), (-a, 0, t), (a, 0, t)],
                [(0, 1, 5, 4), (2, 3, 4, 5), (1, 2, 5), (3, 0, 4), (3, 2, 1, 0)], roof)
        else:
            box(wall, w * 0.94, d * 0.94, 0.3, z=h + 0.12, bevel=0.03)
            if w > 2.2:
                cyl(mat('#22262a'), 0.42, 0.8, w * 0.2, d * 0.15, h + 0.65, n=12)


def block(x, y, w, d, h, col, lit='#6f93a8', yaw=0):
    """A tall building with rows of windows."""
    m = mat(col, 0.55, windows=lit)
    with at(x, y, yaw=yaw):
        box(m, w, d, h, z=h / 2, bevel=0.04)
        box(mat('#8d9296'), w * 0.5, d * 0.5, 1.0, z=h + 0.5)


WALLS = ('#d9c7a5', '#c9b08a', '#e2d8c4', '#bfa58c', '#cfd2cc', '#d3a88a')


def town(rng, inner, outer, n, tall=0.25, high=14, walls=WALLS, roof=None, squash=1.0, low=(2.2, 4.2), size=(2.4, 4.4)):
    """Fills a ring round the landmark with houses, on a loose grid so that streets stay open."""
    placed = []
    step = 5.2
    cells = [(i, j) for i in range(-6, 7) for j in range(-6, 7)]
    rng.shuffle(cells)
    for i, j in cells:
        x, y = i * step + rng.uniform(-0.5, 0.5), j * step * 0.98 + rng.uniform(-0.5, 0.5)
        r = math.hypot(x, y / squash)
        if not inner < r < outer or len(placed) >= n or not dry(x, y) or (y < 0 and abs(x) < 4.4 and r < outer * 0.72):
            continue
        # nothing tall in front of the landmark
        front = y < 0 and abs(x) < inner * 1.1
        w, d = rng.uniform(*size), rng.uniform(*size)
        if rng.random() < tall and not front and r < outer * 0.86:
            block(x, y, w, d, rng.uniform(high * 0.5, high), rng.choice(('#c7ccd0', '#b9c4cc', '#d6cfc2', '#a9b7c2')))
        else:
            house(x, y, w, d, rng.uniform(*low) * (0.8 if front else 1), mat(rng.choice(walls), 0.85, windows='#5e6f78'),
                  mat(rng.choice(roof), 0.85) if roof else None, rng.choice((0, 0, 90)) + rng.uniform(-4, 4))
        placed.append((x, y))
    return placed


def grove(rng, inner, outer, n, kind='leaf', r=(1.1, 1.9)):
    for _ in range(n):
        a, d = rng.uniform(0, 2 * math.pi), rng.uniform(inner, outer)
        if dry(d * math.cos(a), d * math.sin(a)):
            tree(d * math.cos(a), d * math.sin(a), rng.uniform(*r), rng, kind)


def archway(m, w, d, h, gap, rise, z=0):
    """A wall with an arched opening through it, seen from the front (-y)."""
    side = (w - gap) / 2
    for s in (-1, 1):
        box(m, side, d, h, x=s * (gap + side) / 2, z=z + h / 2, bevel=0.05)
    # the arch: a half ring that fills the space above the opening
    n, v, f = 12, [], []
    for y in (-d / 2, d / 2):
        for i in range(n + 1):
            a = math.pi * i / n
            v += [(gap / 2 * math.cos(a), y, z + rise + gap / 2 * math.sin(a)), (gap / 2 * math.cos(a), y, z + h)]
    k = 2 * (n + 1)
    for i in range(n):
        a, b = 2 * i, 2 * i + 2
        f += [(a, a + 1, b + 1, b), (k + a, k + b, k + b + 1, k + a + 1), (a, b, k + b, k + a)]
    put(v, f, m)
    box(m, gap + 0.4, d, 0.1, z=z + h - 0.05, bevel=0)


def chhatri(m, x, y, z, r=0.8, roof=None):
    """A small domed pavilion."""
    for a in range(6):
        t = math.pi / 3 * a
        bar(m, (x + r * 0.8 * math.cos(t), y + r * 0.8 * math.sin(t), z), (x + r * 0.8 * math.cos(t), y + r * 0.8 * math.sin(t), z + r * 1.3), 0.1, 6)
    cyl(m, r * 1.15, 0.14, x, y, z + r * 1.35, n=16)
    dome(roof or m, r * 0.9, x, y, z + r * 1.4, 0.95, 16, 0.12)
    bar(m, (x, y, z + r * 2.2), (x, y, z + r * 2.7), 0.05, 6)


def bastion(m, x, y, r, h, z=0):
    turned(m, [(r * 1.12, 0), (r, h), (r * 1.1, h), (r * 1.1, h + 0.7), (r * 0.9, h + 0.7), (r * 0.9, h + 0.2)], x, y, z, n=20)


def fort(m, r, h, z=0, n=9, squash=0.8):
    pts = [(r * math.cos(2 * math.pi * i / n + 0.3), r * squash * math.sin(2 * math.pi * i / n + 0.3)) for i in range(n)]
    for i, (x, y) in enumerate(pts):
        bastion(m, x, y, r * 0.16, h, z)
        x2, y2 = pts[(i + 1) % n]
        w = math.hypot(x2 - x, y2 - y)
        a = math.degrees(math.atan2(y2 - y, x2 - x))
        box(m, w, 0.9, h * 0.92, (x + x2) / 2, (y + y2) / 2, z + h * 0.46, (0, 0, a), bevel=0.04)


def hill(color, second, r, h, squash=0.8, rng=random):
    n, k, v, f = 28, 6, [], []
    for i in range(k + 1):
        t = i / k
        for j in range(n):
            a = 2 * math.pi * j / n
            d = r * (1 - 0.42 * t ** 0.8) * (1 + rng.uniform(-0.05, 0.05))
            v.append((d * math.cos(a), d * squash * math.sin(a), h * t + (rng.uniform(-0.3, 0.3) if 0 < i < k else 0)))
    for i in range(k):
        for j in range(n):
            f.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
    f.append(tuple(range(k * n, (k + 1) * n)))
    put(v, f, mat(color, 0.95, 0, second, size=0.25), smooth=False)


wet = []  # the lakes of the city being built: no house or tree stands in one


def dry(x, y):
    return all(((x - a) / (r + 2.2)) ** 2 + ((y - b) / (r * q + 2.6)) ** 2 > 1 for a, b, r, q in wet)


def lake(x, y, r, squash=0.55):
    wet.append((x, y, r, squash))
    o = pad('#2f6f86', '#3b8296', r, squash, 0.12)
    o.location.x += x
    o.location.y += y
    o.location.z += 0.05
    o.active_material.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.15


CITY = ('#8f866f', '#77705d')


# ---------- the cities ----------
def delhi(rng):
    pad(*CITY, 29)
    lawn = mat('#6b8f3c', 0.95)
    box(lawn, 26, 7, 0.12, y=-7, z=0.08, bevel=0)
    box(mat('#b9ae96', 0.95), 26, 2.2, 0.16, y=-7, z=0.09, bevel=0)
    m = STONE()
    with at(0, 0.5):
        box(m, 9, 5, 0.6, z=0.3)
        archway(m, 7.4, 3.6, 9.4, 3.3, 4.6, 0.6)
        box(m, 8.2, 4.3, 0.7, z=10.2)
        box(m, 6.4, 3.4, 1.0, z=11.0, top=0.9)
        box(m, 4.2, 2.6, 0.8, z=11.9, top=0.85)
        dome(m, 1.1, z=12.2, tall=0.4)
    town(rng, 10.5, 27, 46, 0.3, 15)
    grove(rng, 8, 27, 22)


def mumbai(rng):
    pad(*CITY, 28)
    lake(4, -20, 13, 0.55)
    m = mat('#d0a56e', 0.85)
    with at(0, -5):
        box(mat('#b9ae96', 0.9), 17, 8, 0.7, z=0.35)
        archway(m, 11, 4.4, 7.4, 3.0, 3.4, 0.7)
        box(m, 11.6, 5, 0.5, z=8.3)
        box(m, 5.4, 4.2, 1.6, z=9.2)
        dome(m, 1.7, z=9.9, tall=0.8)
        for x in (-2.3, 2.3):
            for y in (-1.7, 1.7):
                cyl(m, 0.42, 10.8, x, y, 5.6, n=10)
                chhatri(m, x, y, 10.4, 0.55)
        for x in (-4.0, 4.0):
            box(SHADE(), 1.4, 0.1, 2.8, x=x, y=-2.25, z=2.3, bevel=0)
    for x, y, h, w in ((-9, 8, 24, 4.4), (-3, 12, 30, 4.2), (4, 9, 21, 4.6), (10, 11, 27, 4), (15, 4, 17, 4.2), (-15, 4, 16, 4.4), (0, 18, 22, 4.4)):
        block(x, y, w, w * 0.9, h, rng.choice(('#c7ccd0', '#b7c6d0', '#d9d2c4')), yaw=rng.uniform(-6, 6))
    town(rng, 13, 26, 26, 0.2, 13)
    grove(rng, 12, 26, 14, 'palm')


def ahmedabad(rng):
    pad(*CITY, 25)
    m = PINK()
    with at(0, -1):
        for x in (-4.6, 0, 4.6):
            with at(x):
                archway(m, 4.6, 3.6, 7.6 if x else 8.4, 2.7, 3.4)
        for x in (-2.3, 2.3, -7, 7):
            box(m, 1.1, 4.4, 8.6, x=x, z=4.3)
            chhatri(m, x, 0, 8.6, 0.7)
        box(m, 14.6, 4.0, 0.5, z=8.0)
    lake(0, -19, 11, 0.32)
    town(rng, 9.5, 24, 40, 0.2, 12, ('#d9b48a', '#c99a72', '#e2cfae', '#d0b08c'))
    grove(rng, 9, 24, 12)


def kolkata(rng):
    pad(*CITY, 27)
    w = WHITE()
    box(mat('#6b8f3c', 0.95), 24, 9, 0.12, y=-8.5, z=0.08, bevel=0)
    lake(-6, -10, 4.4, 0.5)
    with at(0, 1.5):
        box(w, 19, 9, 0.7, z=0.35)
        box(w, 17, 7, 3.6, z=2.5)
        box(w, 7.4, 8.6, 5.0, z=3.2)
        for i in range(9):
            if abs(i - 4) > 1:
                box(SHADE(), 0.9, 0.1, 2.0, x=-7.4 + 1.85 * i, y=-3.52, z=2.4, bevel=0)
        with at(0, -4.35):
            box(SHADE(), 2.2, 0.1, 3.2, z=2.6, bevel=0)
        cyl(w, 2.9, 2.2, z=6.7, n=24)
        for i in range(12):
            a = math.pi * i / 6
            cyl(w, 0.2, 2.2, 3.1 * math.cos(a), 3.1 * math.sin(a), 6.7, n=8)
        dome(w, 2.9, z=7.8, tall=1.05)
        bar(mat('#4b4a3f'), (0, 0, 10.6), (0, 0, 12.8), 0.16)
        for x in (-7.4, 7.4):
            for y in (-2.6, 2.6):
                chhatri(w, x, y, 4.3, 1.0)
    # the great cantilever bridge behind
    s = mat('#8a979e', 0.5, 0.4)
    with at(0, 16.5):
        lake(0, 0, 13, 0.3)
        box(s, 34, 2.6, 0.5, z=2.8)
        for x in (-8, 8):
            for y in (-1.3, 1.3):
                bar(s, (x, y, 0), (x, y, 11), 0.34)
                bar(s, (x, y, 11), (x * 2.05, y, 3), 0.26)
                bar(s, (x, y, 11), (0, y, 6.4), 0.26)
                for t in (0.25, 0.5, 0.75):
                    bar(s, (x * (1 - t), y, 11 - 4.6 * t), (x * (1 - t), y, 3), 0.12)
                    bar(s, (x * (1 + 1.05 * t), y, 11 - 8 * t), (x * (1 + 1.05 * t), y, 3), 0.12)
            bar(s, (x, -1.3, 11), (x, 1.3, 11), 0.26)
    town(rng, 12.5, 26, 24, 0.25, 13, ('#d5a07a', '#c98f73', '#e0d3b8', '#cf6f55'))
    grove(rng, 11, 26, 16)


def hyderabad(rng):
    pad(*CITY, 26)
    m = mat('#e2cfa2', 0.8)
    with at(0, -0.5):
        for yaw in (0, 90):
            with at(yaw=yaw):
                for y in (-3.4, 3.4):
                    with at(0, y):
                        archway(m, 7.4, 0.9, 6.8, 3.6, 3.4)
        box(m, 8, 8, 0.6, z=6.9)
        box(m, 6.6, 6.6, 2.0, z=8.1)
        for i in range(5):
            for y in (-3.33, 3.33):
                box(SHADE(), 0.7, 0.08, 1.2, x=-2.4 + 1.2 * i, y=y, z=8.0, bevel=0)
        box(m, 7.6, 7.6, 0.4, z=9.3)
        for x in (-3.8, 3.8):
            for y in (-3.8, 3.8):
                cyl(m, 0.95, 14.6, x, y, 7.3, r2=0.72, n=16)
                for z in (6.8, 9.4, 12.2, 14.6):
                    cyl(m, 1.25, 0.35, x, y, z, n=16)
                chhatri(m, x, y, 14.8, 0.85)
    town(rng, 9.5, 25, 40, 0.22, 16)
    for x, y, h in ((-14, 11, 22), (13, 13, 25), (6, 17, 19)):
        block(x, y, 4.4, 4, h, '#a9c0cf', '#5d8aa5')
    grove(rng, 9, 25, 14)


def bengaluru(rng):
    pad(*CITY, 27)
    m = mat('#d6d0c2', 0.7)
    box(mat('#6b8f3c', 0.95), 22, 6, 0.12, y=-9, z=0.08, bevel=0)
    with at(0, -0.5):
        box(m, 21, 7, 5.6, z=2.8)
        box(m, 22, 8, 0.4, z=5.8)
        for i in range(14):
            box(SHADE(), 0.8, 0.08, 1.2, x=-9.7 + 1.5 * i, y=-3.54, z=4.4, bevel=0)
            box(SHADE(), 0.8, 0.08, 1.4, x=-9.7 + 1.5 * i, y=-3.54, z=1.8, bevel=0)
        box(m, 7.4, 2.4, 6.6, y=-3.6, z=3.3)
        for i in range(6):
            cyl(m, 0.3, 5.4, -3.2 + 1.28 * i, -5.0, 3.2, n=12)
        box(m, 8, 3.8, 0.6, y=-4.0, z=6.2)
        for i in range(5):
            box(m, 9 - i, 0.7, 0.36, y=-5.6 - 0.6 * i, z=1.1 - 0.24 * i, bevel=0.02)
        cyl(m, 2.2, 1.8, z=6.9, n=20)
        dome(m, 2.3, z=7.7, tall=0.95)
        chhatri(m, 0, 0, 9.7, 0.6)
        for x in (-9.2, 9.2):
            chhatri(m, x, 0, 6.0, 1.3)
    for x, y, h, w in ((-13, 10, 20, 4.4), (-6, 13, 27, 4.8), (1, 11, 18, 4.6), (8, 14, 24, 4.4), (15, 9, 17, 4.6), (3, 19, 22, 4.4)):
        block(x, y, w, w, h, rng.choice(('#8fb0c4', '#a4bfcf', '#c3cdd3')), '#4f86a8', rng.uniform(-8, 8))
    town(rng, 14, 26, 18, 0.1, 11)
    grove(rng, 12, 26, 30)


def chennai(rng):
    pad(*CITY, 26)
    lake(17, -15, 11, 0.5)
    m, w = mat('#b5422f', 0.8), WHITE()
    with at(-1, 0):
        # the red central station with its clock tower
        box(m, 20, 6, 4.6, z=2.3)
        box(w, 20.4, 6.4, 0.35, z=4.7)
        box(w, 20.2, 6.2, 0.25, z=2.4)
        for i in range(11):
            if abs(i - 5) > 1:
                box(SHADE(), 1.0, 0.08, 1.4, x=-9 + 1.8 * i, y=-3.04, z=1.4, bevel=0)
                box(SHADE(), 0.8, 0.08, 1.2, x=-9 + 1.8 * i, y=-3.04, z=3.6, bevel=0)
        with at(0, -1.2):
            box(m, 4.2, 4.6, 12.6, z=6.3)
            for z in (5.2, 8.4, 11.2):
                box(w, 4.5, 4.9, 0.3, z=z)
            cyl(w, 1.05, 0.12, 0, -2.36, 9.8, (90, 0, 0), n=24)
            box(mat('#20262b'), 0.1, 0.1, 0.8, y=-2.46, z=10.1, bevel=0)
            box(mat('#20262b'), 0.6, 0.1, 0.1, x=0.25, y=-2.46, z=9.8, bevel=0)
            for x in (-1.7, 1.7):
                for y in (-1.9, 1.9):
                    turned(w, [(0.45, 0), (0.45, 1.0), (0.05, 2.2)], x, y, 12.6, n=12)
            turned(m, [(1.9, 0), (0.1, 3.8)], z=12.6, n=8, smooth=False)
        for x in (-9.2, 9.2):
            box(m, 2.6, 4.4, 6.6, x=x, z=3.3)
            turned(w, [(1.5, 0), (0.1, 2.4)], x, 0, 6.6, n=8, smooth=False)
    # the lighthouse at the beach
    with at(13.5, -8.5):
        turned(mat('#cf3a2e', 0.7), [(1.25, 0), (0.95, 9.5)], n=3, smooth=False)
        cyl(w, 1.1, 1.3, z=10.2, n=12)
        dome(mat('#cf3a2e', 0.7), 1.0, z=10.9, tall=0.7)
    town(rng, 12, 25, 32, 0.25, 15)
    grove(rng, 11, 25, 16, 'palm')


def jaisalmer(rng):
    pad('#c49a5e', '#b0874e', 24)
    m = mat('#d9a95c', 0.9)
    hill('#c8975a', '#b98648', 13, 5, 0.78, rng)
    with at(0, 0, 4.6):
        fort(m, 9, 4.4, n=11, squash=0.76)
        for x, y, h in ((-3, 1, 6), (1.4, 2.4, 7.4), (3.8, -0.4, 5.6), (-0.6, -2, 5), (-5, -1, 4.6)):
            box(m, 3, 2.7, h, x, y, h / 2)
            box(m, 3.3, 3, 0.3, x, y, h * 0.72)
            chhatri(m, x, y, h, 0.8)
    town(rng, 14.5, 23, 26, 0, walls=('#d9b06c', '#cfa05a', '#e2bf80'), low=(2, 3.4))
    grove(rng, 16, 23, 5, r=(0.8, 1.1))


def bikaner(rng):
    pad('#c08a5e', '#a9774e', 24)
    m = mat('#b5553d', 0.88)
    fort(m, 11, 5, n=10, squash=0.72)
    cream = mat('#e0c08c', 0.8)
    for x, y, h, w in ((-4.5, 1, 7.5, 4), (0.5, 2.5, 10, 4.6), (5, 0.4, 8, 4), (0, -2.8, 6, 4.6)):
        box(m, w, 3.6, h, x, y, h / 2)
        box(cream, w + 0.4, 4, 0.35, x, y, h * 0.66)
        box(cream, w + 0.4, 4, 0.35, x, y, h)
        for i in range(3):
            box(SHADE(), 0.5, 0.08, 0.9, x + (i - 1) * 1.1, y - 1.84, h * 0.83, bevel=0)
        chhatri(cream, x - w / 3, y, h + 0.1, 0.8)
        chhatri(cream, x + w / 3, y, h + 0.1, 0.8)
    town(rng, 14, 23, 28, 0, walls=('#d08d66', '#c47a56', '#dcae84'), low=(2, 3.6))
    grove(rng, 14, 23, 7, r=(0.8, 1.2))


def jodhpur(rng):
    pad('#b08a62', '#9a7650', 27)
    hill('#8f6a4e', '#7a5a42', 13, 8.5, 0.72, rng)
    m = mat('#b9764f', 0.88)
    with at(0, 0.6, 8.2):
        fort(m, 7.6, 5.4, n=8, squash=0.66)
        for x, y, h in ((-3, 0.6, 8.4), (0.6, 1.6, 10), (3.8, 0, 8)):
            box(m, 3.4, 3.2, h, x, y, h / 2)
            box(mat('#d9a27a', 0.8), 3.7, 3.5, 0.3, x, y, h * 0.76)
            for i in range(3):
                box(SHADE(), 0.5, 0.08, 0.9, x - 1 + i, y - 1.64, h * 0.88, bevel=0)
            chhatri(mat('#d9a27a', 0.8), x, y, h, 0.95)
    # the blue town at its foot
    town(rng, 13.5, 27, 56, 0, walls=('#5b87c7', '#6f9ad6', '#8bb0e0', '#4b75b5', '#c9d8ea'), low=(2, 4), size=(2.4, 3.8))
    grove(rng, 15, 26, 6, r=(0.8, 1.2))


def srinagar(rng):
    pad('#7d8a5a', '#6a784c', 25)
    lake(0, -8, 17, 0.52)
    # houseboats on the lake
    for x, y in ((-9, -9), (-1.5, -11.5), (6, -9), (11.5, -5.5)):
        with at(x, y, 0.3, yaw=rng.uniform(-8, 8)):
            box(mat('#7a4d2d', 0.8), 6.4, 2.2, 0.8, z=0.3)
            box(mat('#a56f42', 0.8), 5, 1.9, 1.5, z=1.4)
            box(mat('#6d4226', 0.8), 5.6, 2.3, 0.25, z=2.3)
            for i in range(4):
                box(SHADE(), 0.6, 0.06, 0.7, x=-1.8 + 1.2 * i, y=-0.97, z=1.5, bevel=0)
    with at(-7, 12):
        hill('#7d7a5a', '#6a6a4c', 7.5, 5, 0.8, rng)
        with at(0, 0, 4.8):
            fort(STONE(), 4, 2.4, n=7)
    for _ in range(26):
        x, y = rng.uniform(-19, 20), rng.uniform(1.5, 14)
        if (x + 7) ** 2 + (y - 12) ** 2 < 75:
            continue
        house(x, y, rng.uniform(2.6, 3.8), rng.uniform(2.4, 3.2), rng.uniform(2.6, 4.4), mat(rng.choice(('#a5673f', '#c08a5e', '#d8c7a4')), 0.85, windows='#4f5f66'),
              mat(rng.choice(('#7d8f94', '#5f7a86', '#8a4a36')), 0.6), rng.choice((0, 90)))
    for _ in range(12):
        x, y = rng.uniform(-22, 22), rng.uniform(0, 15)
        blob(mat(rng.choice(('#c96b2a', '#d98a34', '#5d8a36')), 0.95), rng.uniform(1.2, 1.9), x, y, 2.4, 0.9, rng)
    grove(rng, 19, 24, 9, 'pine', (1.1, 1.5))


def leh(rng):
    pad('#9c8a72', '#86755f', 24)
    hill('#8d7a63', '#7a6955', 13.5, 8, 0.75, rng)
    w = mat('#d8cbb2', 0.9)
    with at(0, 0.5, 7.6):
        # the old palace: nine storeys, stepped, with wooden balconies
        for i, (sx, sy, h) in enumerate(((13, 6, 3.4), (11, 5.4, 3.0), (8.6, 4.8, 2.8), (6, 4, 2.4))):
            z = sum((3.4, 3.0, 2.8, 2.4)[:i])
            box(w, sx, sy, h, z=z + h / 2, top=0.97)
            box(mat('#7a3b2a', 0.85), sx * 0.98, sy * 0.98, 0.35, z=z + h)
            for k in range(int(sx / 1.6)):
                box(SHADE(), 0.6, 0.1, 0.9, x=-sx / 2 + 1.2 + 1.6 * k, y=-sy / 2 - 0.02, z=z + h * 0.55, bevel=0)
    town(rng, 14, 23, 28, 0, walls=('#e0d6c0', '#cfc0a4', '#d8cdb8'), low=(2, 3.4))
    for i in range(10):
        a = math.pi * (1.05 + 0.9 * i / 9)
        cyl(mat('#7f9a45', 0.95), 0.5, 4.4, 17.5 * math.cos(a), 14 * math.sin(a), 2.4, r2=0.15, n=8)


def shimla(rng):
    pad('#6a7d48', '#5a6c3e', 25)
    hill('#5f7a40', '#527038', 19, 9, 0.72, rng)
    with at(0, 1, 8.8):
        m = mat('#a9a294', 0.85, windows='#4c5a62')
        box(m, 11, 5, 5, z=2.5)
        for x in (-5, 0.5, 5.4):
            box(m, 3, 5.6, 6.6, x=x, z=3.3)
            turned(SLATE(), [(2.3, 0), (0.1, 2.8)], x, 0, 6.6, n=4, smooth=False, rot=(0, 0, 45))
        box(m, 2.6, 2.6, 11, x=-2.4, z=5.5)
        turned(SLATE(), [(2.0, 0), (0.1, 3.0)], -2.4, 0, 11, n=4, smooth=False, rot=(0, 0, 45))
    walls, roofs = ('#e8dcc0', '#c9d8dc', '#e6c9a0', '#d8e0cc'), ('#b83a2c', '#3f7a4a', '#c4622f', '#4b6f94')
    for i in range(38):
        a = rng.uniform(math.pi * 0.98, math.pi * 2.02)
        t = rng.uniform(0.05, 0.86)
        r = 19 * (1 - 0.42 * t ** 0.8)
        with at(r * math.cos(a), r * 0.72 * math.sin(a), 9 * t - 0.6):
            house(0, 0, 3, 2.6, rng.uniform(2.6, 3.8), mat(rng.choice(walls), 0.85, windows='#4f5f66'), mat(rng.choice(roofs), 0.7), rng.uniform(-14, 14))
    for _ in range(26):
        a, t = rng.uniform(0, 2 * math.pi), rng.uniform(0, 0.8)
        r = 19.5 * (1 - 0.42 * t ** 0.8)
        with at(0, 0, 9 * t - 0.3):
            tree(r * math.cos(a), r * 0.72 * math.sin(a), rng.uniform(1.0, 1.5), rng, 'pine')
    grove(rng, 21, 25, 10, 'pine', (1.1, 1.6))


def goa(rng):
    pad('#cdb783', '#b9a56f', 24)
    lake(-8, -16, 16, 0.42)
    m = mat('#a8573f', 0.9)
    with at(-1, 1):
        fort(m, 8.5, 3.4, n=7, squash=0.8)
        # the old lighthouse inside the fort
        w = WHITE()
        turned(w, [(2.4, 0), (2.4, 2.2), (1.9, 2.4), (1.7, 9), (2.2, 9.2), (2.2, 9.8)], n=22)
        cyl(mat('#20303a', 0.2, 0.2), 1.1, 1.6, z=10.6, n=16)
        dome(mat('#c23b2c', 0.6), 1.35, z=11.4, tall=0.7)
        for z in (3.8, 6.4):
            cyl(mat('#c23b2c', 0.6), 1.98 - z * 0.03, 0.7, z=z, n=22)
    town(rng, 11, 23, 26, 0, walls=('#e8d06a', '#e6e0d0', '#8fb8d0', '#dca27a', '#cf6a4c'), roof=('#b4553a', '#a34a32'), low=(2.2, 3.4))
    grove(rng, 10, 23, 30, 'palm')


def kochi(rng):
    pad('#8f9a62', '#7a8652', 25)
    lake(0, -12, 18, 0.5)
    wood, net = mat('#7a5c3e', 0.9), mat('#8fa08c', 0.9, dirt=0)
    # the cantilevered fishing nets
    for x in (-11, -1.5, 8.5):
        with at(x, -5.5, yaw=rng.uniform(-10, 10)):
            box(wood, 4.4, 4, 0.3, z=1.0)
            for sx in (-1.6, 1.6):
                for sy in (-1.6, 1.6):
                    bar(wood, (sx, sy, 0), (sx, sy, 1), 0.12, 6)
            top = (0, -5.6, 7.6)
            bar(wood, (-1.4, 0, 1), top, 0.17, 7)
            bar(wood, (1.4, 0, 1), top, 0.17, 7)
            corner = [(-4.2, -9.6, 3.2), (4.2, -9.6, 3.2), (4.2, -2.4, 3.2), (-4.2, -2.4, 3.2)]
            for c in corner:
                bar(wood, top, c, 0.1, 6)
            low = (0, -6, 1.2)
            put([*corner, low], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], net)
            for c in corner:
                bar(net, c, low, 0.05, 5)
    # port cranes
    c = mat('#d8772a', 0.55)
    for x in (12, 18):
        with at(x, 5):
            for sx in (-1.3, 1.3):
                for sy in (-1.6, 1.6):
                    bar(c, (sx, sy, 0), (sx, sy, 7.6), 0.22, 7)
            box(c, 3.2, 3.8, 0.6, z=7.6)
            box(c, 0.8, 15, 0.7, y=-2.6, z=8.6)
            bar(c, (0, 0.8, 8), (0, 0.8, 12.4), 0.22, 7)
            bar(c, (0, 0.8, 12.4), (0, -9.4, 9), 0.09, 6)
    for x, y in ((9.5, 9.5), (14, 10), (18, 10.5)):
        for i in range(3):
            box(mat(rng.choice(('#b83a2c', '#2f6f9a', '#d8a22f', '#3f7a4a')), 0.6), 3.4, 1.3, 1.3, x, y - 1.4 * (i % 2), 0.65 + 1.3 * (i // 2))
    for _ in range(26):
        x, y = rng.uniform(-20, 7), rng.uniform(1, 15)
        house(x, y, rng.uniform(2.8, 4.2), rng.uniform(2.6, 3.4), rng.uniform(2.2, 3.6), mat(rng.choice(('#efe6d0', '#e6d2a4', '#d8e0cc')), 0.85, windows='#4f5f66'), mat('#b4553a', 0.85), rng.choice((0, 90)))
    for _ in range(30):
        tree(rng.uniform(-23, 23), rng.uniform(1, 18), 1, rng, 'palm')


def lakshadweep(rng):
    # a coral island in its lagoon
    o = pad('#3fb0b0', '#5cc4bc', 24, 0.85, 0.35)
    o.active_material.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.2
    pad('#ead9a8', '#dcc88f', 15, 0.6, 0.12).location.z += 0.06
    pad('#7f9a4c', '#6b8840', 11, 0.55, 0.12).location.z += 0.1
    with at(4.5, 1.5):
        w, r = WHITE(), mat('#c23b2c', 0.6)
        turned(w, [(1.7, 0), (1.15, 11.5)], n=22)
        for z in (2.6, 5.6, 8.6):
            cyl(r, 1.62 - z * 0.045, 1.3, z=z, n=22)
        cyl(w, 1.6, 0.35, z=11.6, n=22)
        cyl(mat('#20303a', 0.2, 0.2), 0.95, 1.4, z=12.4, n=16)
        dome(r, 1.15, z=13.1, tall=0.8)
    for x, y in ((-5, 1), (-1, 3), (-8, -1), (-2, -2.4), (1.4, -1.4), (9, -0.6)):
        house(x, y, 3.2, 2.6, 2.2, mat(rng.choice(('#e8e0c8', '#a8d0cc', '#e8c8a0')), 0.85, windows='#4f5f66'), mat('#b4553a', 0.85), rng.uniform(-20, 20))
    for _ in range(40):
        a, d = rng.uniform(0, 2 * math.pi), rng.uniform(2, 13.5)
        tree(d * math.cos(a), d * 0.56 * math.sin(a), 1, rng, 'palm')
    for x, y in ((-13, -11), (11, -13)):
        with at(x, y, 0.2, yaw=rng.uniform(-30, 30)):
            plate(mat('#c9803a', 0.7), [(-2, -0.5), (1.4, -0.5), (2.4, 0), (1.4, 0.5), (-2, 0.5)], 0.5)
            bar(WOOD(), (0, 0, 0), (0, 0, 3.4), 0.07, 6)
            plate(WHITE(), [(0.1, 0), (2.0, 0), (0.1, 3)], 0.05, z=0.4, rot=(90, 0, 0))


def bhopal(rng):
    pad(*CITY, 25)
    lake(0, -9.5, 16, 0.52)
    m, g = mat('#e0cda6', 0.8), mat('#c9b48a', 0.8)
    with at(0, 1.6):
        # a lakeside palace
        box(g, 21, 6, 1.0, z=0.5)
        box(m, 19, 5, 5, z=3.4)
        box(m, 7, 6, 8, z=4.8)
        for i in range(10):
            if abs(i - 4.5) > 1.6:
                for z in (2.4, 4.6):
                    box(SHADE(), 0.9, 0.08, 1.3, x=-8.3 + 1.85 * i, y=-2.54, z=z, bevel=0)
        with at(0, -3.05):
            box(SHADE(), 2.2, 0.1, 3.4, z=2.8, bevel=0)
            for x in (-2.4, 0, 2.4):
                box(SHADE(), 0.9, 0.1, 1.4, x=x, z=6.6, bevel=0)
        for x in (-9.2, 9.2):
            cyl(m, 1.5, 7.4, x, -1.2, 3.8, n=18)
            chhatri(m, x, -1.2, 7.5, 1.2)
        for x in (-2.8, 2.8):
            chhatri(m, x, 0, 8.8, 0.9)
        chhatri(m, 0, 0, 8.8, 1.3)
    for x, y in ((-7, -11), (5, -13)):
        with at(x, y, 0.2, yaw=rng.uniform(-30, 30)):
            plate(WHITE(), [(-1.8, -0.5), (1.2, -0.5), (2.2, 0), (1.2, 0.5), (-1.8, 0.5)], 0.5)
    for _ in range(34):
        x, y = rng.uniform(-21, 21), rng.uniform(7, 17)
        if rng.random() < 0.2:
            block(x, y, 3.6, 3.4, rng.uniform(8, 14), '#c7ccd0')
        else:
            house(x, y, rng.uniform(2.6, 4), rng.uniform(2.6, 4), rng.uniform(2.4, 4.4), mat(rng.choice(WALLS), 0.85, windows='#5e6f78'))
    grove(rng, 17, 24, 22)


def nagpur(rng):
    pad(*CITY, 25)
    s, w = mat('#cfa877', 0.85), WHITE()
    # the pillar that marks the middle of the country, with its four horses
    box(mat('#6b8f3c', 0.95), 14, 11, 0.12, z=0.08, bevel=0)
    with at(0, -0.6):
        box(s, 7, 7, 0.7, z=0.35)
        box(s, 5, 5, 0.7, z=1.0)
        box(s, 2.5, 2.5, 2.0, z=2.3)
        box(s, 1.9, 1.9, 10.6, z=8.6, top=0.62)
        turned(s, [(0.86, 0), (0.02, 1.5)], z=13.9, n=4, smooth=False, rot=(0, 0, 45))
        for a in (45, 135, 225, 315):
            with at(yaw=a):
                with at(4.2, 0, 1.2):
                    h = mat('#8a6a48', 0.8)
                    box(h, 1.7, 0.6, 0.75, z=0.75, bevel=0.2)
                    for x in (-0.6, 0.6):
                        for y in (-0.2, 0.2):
                            cyl(h, 0.09, 0.8, x, y, 0.2, n=6)
                    box(h, 0.36, 0.36, 1.1, x=0.95, z=1.35, rot=(0, 28, 0), bevel=0.12)
                    box(h, 0.75, 0.3, 0.34, x=1.35, z=1.8, rot=(0, 24, 0), bevel=0.1)
    town(rng, 9.5, 24, 42, 0.3, 14)
    # orange groves
    for i in range(18):
        x, y = -17 + (i % 6) * 2.3, -15.5 - (i // 6) * 2.0
        blob(mat('#4d7a30', 0.95), 0.95, x, y, 0.95, 0.9, rng)
        for _ in range(5):
            a = rng.uniform(0, 6.3)
            dome(mat('#f08a1c', 0.6, dirt=0), 0.2, x + 0.8 * math.cos(a), y - abs(0.6 * math.sin(a)) - 0.2, 1.0 + rng.uniform(-0.2, 0.5), n=8)
    grove(rng, 9, 24, 18)


CITIES = dict(
    delhi=delhi, mumbai=mumbai, ahmedabad=ahmedabad, kolkata=kolkata, hyderabad=hyderabad, bengaluru=bengaluru,
    chennai=chennai, jaisalmer=jaisalmer, bikaner=bikaner, jodhpur=jodhpur, srinagar=srinagar, leh=leh, shimla=shimla,
    goa=goa, kochi=kochi, lakshadweep=lakshadweep, bhopal=bhopal, nagpur=nagpur,
)


# ---------- what grows and stands between them ----------
def wood(rng):
    for _ in range(9):
        a, d = rng.uniform(0, 6.3), rng.uniform(0, 4.4)
        tree(d * math.cos(a), d * math.sin(a), rng.uniform(1.4, 2.2), rng)


def pines(rng):
    for _ in range(9):
        a, d = rng.uniform(0, 6.3), rng.uniform(0, 4.4)
        tree(d * math.cos(a), d * math.sin(a), rng.uniform(1.2, 1.9), rng, 'pine')


def palms(rng):
    for _ in range(6):
        a, d = rng.uniform(0, 6.3), rng.uniform(0, 3.8)
        tree(d * math.cos(a), d * math.sin(a), 1, rng, 'palm')


def lone(rng):
    for _ in range(2):
        tree(rng.uniform(-2, 2), rng.uniform(-2, 2), rng.uniform(1.6, 2.2), rng)


def rocks(rng):
    for _ in range(5):
        a, d = rng.uniform(0, 6.3), rng.uniform(0, 3.4)
        blob(mat(rng.choice(('#a08a6c', '#8d7a60')), 0.95), rng.uniform(0.7, 1.7), d * math.cos(a), d * math.sin(a), 0.4, 0.7, rng, 0.3)


def dunes(rng):
    for _ in range(3):
        x, y = rng.uniform(-3, 3), rng.uniform(-3, 3)
        g = mat('#8a9a4c', 0.95)
        for _ in range(6):
            a = rng.uniform(0, 6.3)
            bar(g, (x, y, 0), (x + 0.7 * math.cos(a), y + 0.7 * math.sin(a), rng.uniform(0.8, 1.5)), 0.08, 5)
    blob(mat('#a08a5c', 0.95), 0.9, 1.5, -1, 0.3, 0.6, rng, 0.3)


def village(rng):
    pad('#a48c62', '#8f7a54', 5.6)
    for x, y in ((-2.6, 0.8), (1.2, 2.4), (2.8, -1.2), (-0.8, -2.2)):
        house(x, y, 2.6, 2.0, 1.7, mat(rng.choice(('#d8c49a', '#cbb084', '#e2d6b8')), 0.9, windows='#3a3f40'), mat(rng.choice(('#a35a3a', '#9a8248')), 0.95), rng.uniform(-25, 25))
    tree(-4.2, -1.4, 1.5, rng)
    tree(4.4, 1.6, 1.3, rng)


PROPS = dict(wood=wood, pines=pines, palms=palms, lone=lone, rocks=rocks, dunes=dunes, village=village)
