"""Renders the pictures of the game: every battery, aircraft, raider and city, seen from the map's own angle.

  blender --background --factory-startup --python tools/pictures/render.py -- <folder for the frames> [names...]
  python tools/pictures/pack.py <the same folder>

The second step packs the frames into src/theatre/pics/ as WebP and writes the list the game reads.
"""
import json
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets as A  # noqa: E402
import cities as C  # noqa: E402
from kit import at, clear, setup, shoot, stage  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1 :]
OUT, only = args[0], args[1:]
os.makedirs(OUT, exist_ok=True)
FACE = 208  # batteries stand at an angle, nose to the lower left


def battery(make, **kw):
    A.ground()
    with at(yaw=FACE):
        make(**kw)


def aboard(make):
    with at(yaw=200):
        with at(s=0.74):
            A.hull()
        with at(3.0, 0, 2.3, s=0.98):
            make(sea=True)


def flying(make, i, n, z=0):
    with at(0, 0, z, yaw=360 * i / n):
        make()


# name: how to build it, frames, metres across, middle height, pixels, on the ground?, has lights at night?
jobs = {}


def job(name, build, frames=1, span=20.0, mid=3.0, size=256, ground=True, night=False):
    side = 0.05 if ground and not name.startswith('city') else 0.0
    jobs[name] = dict(build=build, frames=frames, span=span, mid=mid, size=size, ground=ground, night=night, side=side)


job('radar', lambda i: battery(A.rohini, turn=30 * i), 12, 21.5, 4.2, 224)
job('short', lambda i: battery(A.zu23), 1, 18.5, 1.6)
job('medium', lambda i: battery(A.akash), 1, 18.5, 2.6)
job('long', lambda i: battery(A.s400), 1, 22, 4.6)
job('bmd', lambda i: battery(A.aad), 1, 23, 5.6)
for n, make in dict(radar=A.rohini, short=A.zu23, medium=A.akash, long=A.s400, bmd=A.aad).items():
    job(f'{n}-sea', lambda i, make=make: aboard(make), 1, 36, 4.6, 320)
job('aew', lambda i: flying(A.netra, i, 16), 16, 33, 0.8, 160, False)
job('fighter', lambda i: flying(A.sukhoi, i, 16), 16, 24.5, 0.3, 128, False)
job('jet', lambda i: flying(A.foe_jet, i, 16), 16, 21.5, 0.3, 128, False)
job('drone', lambda i: flying(A.foe_drone, i, 16), 16, 9.2, 0, 96, False)
job('decoy', lambda i: flying(A.foe_decoy, i, 16), 16, 7.6, 0, 96, False)
job('cruise', lambda i: flying(A.foe_cruise, i, 16), 16, 9.2, 0, 96, False)
job('hunter', lambda i: flying(A.foe_hunter, i, 16), 16, 9.6, 0, 96, False)
job('ballistic', lambda i: flying(A.foe_ballistic, 0, 1), 1, 12, 0, 128, False)
job('missile', lambda i: flying(A.our_missile, 0, 1), 1, 8, 0, 96, False)
job('site', lambda i: A.launch_site(), 1, 23, 3.0)
job('site-sea', lambda i: at_ship(), 1, 36, 4.0)
# the pictures on the cards of the raiders and of the fighters: large, and from their best side
for n, make, span in (
    ('aew', A.netra, 34), ('fighter', A.sukhoi, 25), ('jet', A.foe_jet, 20.5), ('drone', A.foe_drone, 10.4), ('decoy', A.foe_decoy, 7.4),
    ('cruise', A.foe_cruise, 8.2), ('hunter', A.foe_hunter, 9), ('ballistic', A.foe_ballistic, 11),
):
    job(f'card-{n}', lambda i, make=make: flying(make, 212, 360), 1, span, 0, 224, False)


def at_ship():
    with at(yaw=200, s=0.74):
        A.launch_ship()


for n, make in C.CITIES.items():
    job(f'city-{n}', lambda i, make=make, n=n: make(random.Random(n)), 1, 62, 6.5, 384, True, True)
for n, make in C.PROPS.items():
    for k in range(2):
        job(f'prop-{n}-{k}', lambda i, make=make, n=n, k=k: make(random.Random(f'{n}{k}')), 1, 14, 1.8, 96)

draft = os.environ.get('DRAFT')
setup(24 if draft else 96)
for name, j in jobs.items():
    if only and not any(name == o or (o.endswith('*') and name.startswith(o[:-1])) for o in only):
        continue
    for i in range(1 if draft else j['frames']):
        clear()
        C.wet.clear()
        random.seed(name)
        j['build'](i)
        stage(j['span'], j['mid'], j['ground'], j['side'])
        shoot(os.path.join(OUT, f'{name}.{i:02d}.png'), j['size'])
        if j['night']:
            shoot(os.path.join(OUT, f'{name}.lit.png'), j['size'], night=True)
    print('PICTURE', name, flush=True)
with open(os.path.join(OUT, 'jobs.json'), 'w') as f:
    json.dump({n: {k: v for k, v in j.items() if k != 'build'} for n, j in jobs.items()}, f)
