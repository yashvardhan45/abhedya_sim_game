"""Packs the frames of render.py: cuts away the empty rim, lays the frames of one picture side by side and saves
WebP. Writes src/theatre/pics/list.json: how large a frame is, how many there are, where the asset touches the ground
in it (ax, ay) and how many metres a pixel shows. Needs Pillow."""
import glob
import json
import math
import os
import sys

from PIL import Image, ImageChops

SRC = sys.argv[1]
DST = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/theatre/pics'))
os.makedirs(DST, exist_ok=True)
C = math.cos(math.radians(45))
jobs = json.load(open(os.path.join(SRC, 'jobs.json')))
out = {}


def soft(im, rim=10):
    """A shadow that leaves the picture fades out instead of ending in a line."""
    w, h = im.size
    m = Image.new('L', (w, h), 255)
    px = m.load()
    for i in range(rim):
        v = round(255 * i / rim)
        for y in range(h):
            px[i, y] = min(px[i, y], v)
            px[w - 1 - i, y] = min(px[w - 1 - i, y], v)
        for x in range(w):
            px[x, h - 1 - i] = min(px[x, h - 1 - i], v)
    r, g, b, a = im.split()
    return Image.merge('RGBA', (r, g, b, ImageChops.multiply(a, m)))


def lamp(im):
    """The night picture holds light only: how bright it is becomes how solid it is."""
    r, g, b, _ = im.split()
    v = ImageChops.lighter(ImageChops.lighter(r, g), b)
    full = Image.new('L', im.size, 255)
    return Image.merge('RGBA', (full, v.point(lambda x: 205), v.point(lambda x: 130), v))


def load(name):
    j = jobs[name]
    fs = sorted(glob.glob(os.path.join(SRC, glob.escape(name) + '.[0-9][0-9].png')))
    ims = [Image.open(f).convert('RGBA') for f in fs]
    if j['ground']:
        ims = [soft(im) for im in ims]
    if j['night']:
        ims.append(lamp(Image.open(os.path.join(SRC, name + '.lit.png')).convert('RGBA')))
    boxes = [im.split()[3].point(lambda a: 255 if a > 6 else 0).getbbox() for im in ims]
    boxes = [b for b in boxes if b]
    x0, y0 = min(b[0] for b in boxes), min(b[1] for b in boxes)
    x1, y1 = max(b[2] for b in boxes), max(b[3] for b in boxes)
    size, per = j['size'], j['span'] / j['size']
    return [im.crop((x0, y0, x1, y1)) for im in ims], dict(
        w=x1 - x0,
        h=y1 - y0,
        n=len(ims),
        ax=round(size / 2 - j['side'] * size - x0, 1),
        ay=round(size / 2 + j['mid'] * C / per - y0, 1),
        m=round(per, 4),
    )


def save(im, name, quality=82):
    im.save(os.path.join(DST, name + '.webp'), 'WEBP', quality=quality, method=6)


# only some of them, when they are named: pack.py <frames> <name>...
ONLY = sys.argv[2:]
if ONLY:
    out = json.load(open(os.path.join(DST, 'list.json')))
else:
    for f in glob.glob(os.path.join(DST, '*.webp')):
        os.remove(f)
props = [n for n in jobs if n.startswith('prop-')]
for name in jobs:
    if name in props or (ONLY and name not in ONLY):
        continue
    ims, info = load(name)
    # wide strips are more than some phones can hold: rows of four
    cols = min(4, len(ims))
    rows = math.ceil(len(ims) / cols)
    sheet = Image.new('RGBA', (cols * info['w'], rows * info['h']))
    for i, im in enumerate(ims):
        sheet.paste(im, (i % cols * info['w'], i // cols * info['h']))
    save(sheet, name)
    out[name] = info
# what grows between the cities is one sheet
all_ = [(n, *load(n)) for n in props]
w, h = max(i['w'] for _, _, i in all_), max(i['h'] for _, _, i in all_)
sheet = Image.new('RGBA', (w * len(all_), h))
for k, (n, ims, i) in enumerate(all_):
    sheet.paste(ims[0], (k * w, 0))
    out[n] = {**i, 'x': k * w}
save(sheet, 'props')
json.dump(out, open(os.path.join(DST, 'list.json'), 'w', newline='\n'), indent=1)
total = sum(os.path.getsize(f) for f in glob.glob(os.path.join(DST, '*.webp')))
print(len(out), 'pictures', round(total / 1024), 'kB')
