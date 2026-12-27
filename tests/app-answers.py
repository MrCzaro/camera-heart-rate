"""Saves what the CRVSE project's Python app answers to made-up signals. The tests hold this page's arithmetic to it.

    python tests/app-answers.py <folder of the CRVSE project> tests/app-answers.json

Run it with that project's own Python, and only when the app itself has changed.
"""
import base64
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, sys.argv[1])
import numpy as np
import torch
from app.live_vitals import config
from app.live_vitals.capture.motion import crop_shifts, motion_verdict
from app.live_vitals.capture.session import face_verdict, framing_verdict, rate_verdict
from app.live_vitals.capture.torso import (AGREE_BPM, INDICATIVE_SHARE, TorsoStream, breathing_reading, shift_rate,
                                           vertical_shift)
from app.live_vitals.estimators.base import aggregate_windows
from app.live_vitals.estimators.hr_physnet import HRPhysNetV3
from app.live_vitals.preprocess.face_box import square_padded_box
from app.live_vitals.preprocess.frames import crop_resize
from app.live_vitals.signal.hr import hr_from_bvp
from app.live_vitals.signal.respiration import torso_rate
from app.live_vitals.signal.spectral import bandpass, pos, rgb_trace

FRAMES = 160
rng = np.random.default_rng(3)


def pulse(rate, fps, echo=0.3, noise=0.0, drift=0.0, offset=0.0):
    """A pulse wave: a beat with its weaker echo, and if asked noise, a slow drift and an offset."""
    beat = 2 * np.pi * rate / 60 * np.arange(FRAMES) / fps
    wave = np.sin(beat) + echo * np.sin(2 * beat + 0.8) + noise * rng.normal(size=FRAMES)
    return wave + drift * np.linspace(0, 1, FRAMES) ** 2 + offset


# Each wave: its name, the frames a second, the values.
waves = [
    ("a clear pulse of 72", 30, pulse(72, 30)),
    ("a slow pulse of 48", 30, pulse(48, 30)),
    ("a fast pulse of 165", 30, pulse(165, 30)),
    ("a phone's 24.3 frames a second", 24.3, pulse(66, 24.3)),
    ("an echo stronger than the beat", 30, pulse(60, 30, echo=1.4)),
    ("a pulse in noise", 30, pulse(84, 30, noise=1.2)),
    ("a pulse in strong noise", 30, pulse(84, 30, noise=3.0)),
    ("noise alone", 30, pulse(0, 30, echo=0, noise=1.0)),
    ("a pulse high above zero, with a drift", 30, pulse(72, 30, drift=2.0, offset=500)),
    ("a drift alone", 30, pulse(0, 30, echo=0, drift=5.0)),
    ("a rhythm too slow for a heart", 30, pulse(33, 30, echo=0)),
    ("a rhythm too fast for a heart", 30, pulse(186, 30, echo=0)),
    ("a pulse close to the slowest", 30, pulse(43, 30, echo=0)),
    ("nothing at all", 30, np.zeros(FRAMES)),
]

# Each list: its name, the rates and how clear each was. A rate of None is a stretch without a readable rhythm.
lists = [
    ("ten that agree", [(72.1, .9), (71.8, .92), (72.4, .88), (72, .91), (71.9, .9), (72.2, .93), (72.3, .9), (71.7, .89), (72, .9), (72.5, .87)]),
    ("two far off among ten", [(72.1, .9), (144.2, .8), (72.4, .88), (72, .91), (36.5, .7), (72.2, .93), (72.3, .9), (71.7, .89), (72, .9), (72.5, .87)]),
    ("three, the fewest that count", [(64, .8), (65, .7), (66.5, .9)]),
    ("two", [(64, .8), (65, .9)]),
    ("three, one too unclear", [(64, .8), (65, .64), (66, .9)]),
    ("clear enough by a hair", [(64, .65), (65, .65), (66, .65)]),
    ("fewer than half usable", [(70, .9), (70.5, .8), (71, .85), (110, .3), (95, .4), (120, .2), (50, .5)]),
    ("half usable", [(70, .9), (70.5, .8), (71, .85)] + [(None, 0)] * 3),
    ("a quarter usable", [(70, .9), (70.5, .8), (71, .85)] + [(None, 0)] * 9),
    ("less than a quarter usable", [(70, .9), (70.5, .8), (71, .85)] + [(None, 0)] * 10),
    ("no rhythm anywhere", [(None, 0)] * 5),
    ("none tried", []),
    ("rates all over the place", [(50, .8), (62, .8), (75, .8), (90, .8), (104, .8), (118, .8)]),
    ("rates almost all over the place", [(50, .8), (60, .8), (68, .8), (78, .8), (86, .8), (96, .8)]),
    ("a steady climb", [(60, .8), (63, .8), (66, .8), (69, .8), (72, .8), (75, .8), (78, .8), (81, .8), (84, .8), (87, .8)]),
    ("two just near enough to the rest", [(70, .9), (70.2, .9), (70.4, .9), (70.6, .9), (73.4, .9), (73.4, .9)]),
    ("two just too far from the rest", [(70, .9), (70.2, .9), (70.4, .9), (70.6, .9), (73.6, .9), (73.6, .9)]),
    ("one far off among rates that vary", [(66, .9), (68, .9), (70, .9), (72, .9), (74, .9), (82, .9)]),
]

# Where the face was in twelve looks, as shares of the picture: left, top, right, bottom.
looks = [[round(float(v), 4) for v in (.39 + a, .28 + b, .58 + a + c, .62 + b)]
         for a, b, c in rng.normal(0, .004, (12, 3))]
looks[4] = [.05, .1, .2, .3]  # one look went wrong

# Pictures made by a rule that needs only whole numbers, so that JavaScript paints the same ones.
def picture(width, height, number=0):
    y, x, colour = np.mgrid[0:height, 0:width, 0:3]
    return ((x * 7 + y * 13 + colour * 31 + (x * y >> 3) + number * 29) & 255).astype(np.uint8)


pictures = [
    ("a face in the middle", 640, 480, [.25, .2, .75, .7]),
    ("a face at the edge", 640, 480, [-.1, .55, .3, 1.05]),
    ("a face far away", 640, 480, [.42, .4, .6, .58]),
    ("a wide picture", 1280, 720, [.3, .1, .72, .52]),
]

# The checks. First, whether the area around the face lies in the picture, and whether the picture is wide enough.
areas = [
    ("in the middle", 640, 480, [.2, .15, .8, .75]),
    ("just out at the top", 640, 480, [.2, -.011, .8, .589]),
    ("too far out at the top", 640, 480, [.2, -.013, .8, .587]),
    ("too far out at the bottom", 640, 480, [.2, .45, .8, 1.05]),
    ("just out at the left", 640, 480, [-.011, .2, .589, .8]),
    ("too far out at the left", 640, 480, [-.013, .2, .587, .8]),
    ("too far out at the right", 640, 480, [.413, .2, 1.013, .8]),
    ("a little out at the left and at the top", 640, 480, [-.009, -.009, .591, .591]),
    ("a little out on every side, too much together", 640, 480, [-.011, -.011, 1.011, 1.011]),
    ("a wide picture", 1280, 720, [.2, .15, .8, .75]),
    ("a very wide picture", 1720, 720, [.2, .15, .8, .75]),
    ("a picture as wide as high", 480, 480, [.2, .15, .8, .75]),
    ("a phone held upright", 480, 640, [.2, .15, .8, .75]),
]

# The faces in twelve looks during a reading, largest first. The area read is [.18, .18, .82, .82].
face, held = [.375, .3, .625, .7], [.18, .18, .82, .82]
aside = lambda far: [round(face[0] + far, 4), .3, round(face[2] + far, 4), .7]
looks_later = [
    ("always there", [[face]] * 12),
    ("missed once", [[face]] * 11 + [[]]),
    ("missed twice", [[]] + [[face]] * 10 + [[]]),
    ("missed three times", [[face]] * 4 + [[]] * 3 + [[face]] * 5),
    ("just inside", [[face]] * 11 + [[aside(.205)]]),
    ("a little out once", [[face]] * 11 + [[aside(.21)]]),
    ("almost half out once", [[face]] * 5 + [[aside(-.3175)]] + [[face]] * 6),
    ("more than half out once", [[face]] * 5 + [[aside(-.3225)]] + [[face]] * 6),
    ("a second face half as wide, once", [[face]] * 8 + [[face, [0, 0, .125, .2]]] + [[face]] * 3),
    ("a smaller face far behind", [[face, [0, 0, .12, .2]]] * 12),
]

# So many pictures a second.
paces = [14, 19.9, 20, 24.3, 26.9, 27, 30, 33, 33.1]

# How the head moves, in pixels of the small picture: its place, across and down, in each of 400 pictures.
time = np.arange(400) / 30
wander = sum(np.sin(2 * np.pi * hz * time + 5 * hz) for hz in (.71, .97, 1.31, 1.73, 2.11, 2.63))
ways = [
    ("at rest", .04 * wander, .03 * np.sin(2 * np.pi * 1.2 * time)),
    ("a small nod with every beat", 0 * time, 1.1 * np.sin(2 * np.pi * 1.5 * time)),
    ("a nod 90 times a minute", 0 * time, 1.6 * np.sin(2 * np.pi * 1.5 * time)),
    ("a sway to both sides", 2.8 * np.sin(2 * np.pi * .8 * time), .2 * wander),
    ("moving without a rhythm", .75 * wander, .5 * wander[::-1]),
    ("moving a lot without a rhythm", 1.3 * wander, .6 * wander[::-1]),
    ("leaning over slowly", 12 * time / time[-1], 5 * time / time[-1]),
    ("one jump aside and back", np.where((time > 4) & (time < 8), 7.0, 0), 0 * time),
]


def head(x, y):
    """A small picture of a head in front of a wall, by a rule that JavaScript can follow. Red, green and blue differ."""
    down, across, colour = np.mgrid[0:72, 0:72, 0:3]
    spot = lambda a, b, wide: np.exp(-((across - x - a) ** 2 + (down - y - b) ** 2) / (2 * wide ** 2))
    grey = 90 + .2 * across + 90 * spot(36, 34, 14) - 60 * spot(30, 30, 2.5) - 60 * spot(42, 30, 2.5) - 40 * spot(36, 44, 4)
    return np.rint(grey - 9 * colour).astype(np.uint8)


# The colour in the middle of a face, red, green and blue, in each of 320 pictures.
def skin(rate=0, light=1.0, noise=0.0):
    """Skin with a pulse: blood takes most of the green light. If asked, the light changes and the camera adds noise."""
    now = np.arange(320) / 30
    beat = np.sin(2 * np.pi * rate / 60 * now) + .3 * np.sin(4 * np.pi * rate / 60 * now + .8)
    seen = np.array([168, 118, 96]) * (1 + .004 * beat[:, None] * np.array([.33, .77, .53]))
    return seen * np.reshape(light, (-1, 1)) + noise * np.random.default_rng(5).normal(size=(320, 3))


swing = 1 + .06 * np.sin(2 * np.pi * 1.3 * np.arange(320) / 30)
split = np.round(3 * np.sin(2 * np.pi * np.arange(320) / 24), 2)
faces = [
    ("a pulse of 72", skin(72, noise=.02)),
    ("a pulse of 100 in a light that swings 78 times a minute", skin(100, light=swing, noise=.02)),
    ("a pulse in noise", skin(84, noise=.3)),
    ("a pulse in strong noise", skin(84, noise=1.5)),
    ("a light that swings, without a pulse", skin(light=swing, noise=.02)),
    ("green and blue change against each other, and red stays halfway", np.stack([0 * split + 100, 100 + split, 100 - split], 1)),
    ("a picture that never changes", np.full((320, 3), 100.0)),
    ("nothing but black", np.zeros((320, 3))),
]

# Whether a minute can be read for breathing: by the pictures a second, and by where the red frame around the face ends.
breath_paces = [14, 15, 15.9, 16, 20, 24.3, 30, 35, 60]
bottoms = [(640, 480, end) for end in (.6, .9, .91, .92, 1, 1.02)] + [(480, 640, .91), (480, 640, .92), (1280, 720, .91)]

# The strip below that frame, averaged over a tenth of a second: a picture's size, where the frame ends, the pictures a second.
strips = [(640, 480, .8, 30), (1280, 720, .88, 30), (480, 640, .9, 20)]

# Somebody in a patterned jumper: how many breaths a minute, how deep, and what else happens. chest() says what it means.
chests = [
    ("fifteen breaths a minute", dict(breaths=15, deep=.4, grain=1)),
    ("eight slow and shallow ones", dict(breaths=8, deep=.06, grain=2)),
    ("thirty-one", dict(breaths=31, deep=.3, grain=1)),
    ("fourteen, while the body sinks", dict(breaths=14, deep=.3, sink=2.5, grain=1)),
    ("fifteen, just even enough", dict(breaths=15, deep=.4, uneven=1.08, grain=1)),
    ("fifteen, just too uneven", dict(breaths=15, deep=.4, uneven=1.1, grain=1)),
    ("thirteen, and a slow sway almost as fast", dict(breaths=13, deep=.1, sway=14.9, aside=.4, grain=1)),
    ("thirteen, and a sway a little faster", dict(breaths=13, deep=.1, sway=15.1, aside=.4, grain=1)),
    ("a strong sway, and breaths that can be told from it", dict(breaths=13, deep=.3, sway=22, aside=.6, grain=1)),
    ("eight very shallow ones, while the body sinks", dict(breaths=8, deep=.02, sink=4.2, grain=1.3)),
    ("five a minute, too slow to be read", dict(breaths=5, deep=.4, grain=1)),
    ("a light that swings, and nobody breathes", dict(breaths=14, light=.005, grain=1)),
    ("only noise", dict(grain=2)),
    ("a picture that never changes", dict()),
]


def noise(count):
    """So many values from -1 to 1 in no order, by a rule that JavaScript can follow."""
    values, seed = [], 1
    for _ in range(count):
        seed = seed * 48271 % 2147483647
        values.append(2 * seed / 2147483647 - 1)
    return np.array(values)


grains = noise(600 * 11 * 41).reshape(600, 11, 41)


def chest(breaths=0, deep=0, uneven=0, sink=0, sway=0, aside=0, light=0, grain=0):
    """A minute of strips, ten a second, 41 pixels wide and 11 high. The jumper moves up and down by `deep` pixels, and if
    asked sinks, sways `aside` so many times a minute, gets lighter and darker with the breath, or has some grain."""
    now = np.arange(600)[:, None, None] / 10
    y, x = np.mgrid[0:11, 0:41]
    breath = np.sin(2 * np.pi * breaths / 60 * now + uneven * np.sin(2 * np.pi * now / 23))
    down, right = deep * breath + sink * now / 60, aside * np.sin(2 * np.pi * sway / 60 * now + 1)
    jumper = 120 + 45 * np.sin(.9 * (x - right) + .4) + 38 * np.sin(.8 * (y - down) + .25 * x)
    return np.rint((1 + light * breath) * jumper + grain * grains).astype(np.uint8)


# A clip for the network: a patterned square whose colours rise and fall with a beat of 25 frames.
beat = [int(v) for v in np.rint(3 * np.sin(2 * np.pi * np.arange(FRAMES) / 25) + 3)]
frame, y, x, colour = np.ogrid[0:FRAMES, 0:72, 0:72, 0:3]
clip = 60 + 40 * colour + (7 * x + 11 * y + 13 * colour) % 64 + np.array(beat)[frame] * np.array([1, 3, 2])[colour]


def answer_to_wave(name, fps, wave):
    wave = [round(float(v), 4) for v in wave]
    said = hr_from_bvp(wave, fps)
    return dict(name=name, fps=fps, wave=wave, clarity=said["confidence"],
                rate=said["hr_bpm"] if np.isfinite(said["hr_bpm"]) else None)


def answer_to_list(name, readings):
    readable = [r for r in readings if r[0] is not None]
    said = aggregate_windows("heart_rate", "bpm", [r[0] for r in readable], [r[1] for r in readable],
                             [np.zeros(1)] * len(readable), 30, max(len(readings), 1))
    return dict(name=name, readings=readings, status=said.status, rate=said.value if np.isfinite(said.value) else None)


def answer_to_picture(name, width, height, area):
    crop = crop_resize(picture(width, height), area)
    return dict(name=name, width=width, height=height, area=area, middle=rgb_trace(crop[None])[0].tolist(),
                crop=base64.b64encode(crop.tobytes()).decode())


def answer_to_clip():
    # The app averages the colours in 32 bits, which for this pattern is off by 0.4 of 255. In 64 bits it is exact.
    level = (clip - clip.mean((0, 1, 2))) / (clip.std((0, 1, 2)) + 1e-6)
    with torch.no_grad():
        wave = HRPhysNetV3()._load()(torch.from_numpy(level).permute(3, 0, 1, 2).float()[None])[0].numpy()
    return dict(beat=beat, wave=[round(float(v), 6) for v in wave])


VERDICTS = dict(ACCEPT="fine", WARN="rough", REJECT="refused")


def answer_to_way(name, x, y):
    places = np.round(np.stack([x, y], axis=1), 3)
    frames = np.stack([head(*place) for place in places])
    verdict, _, summary = motion_verdict(frames, 30)
    return dict(name=name, places=places.tolist(), end=np.sum(crop_shifts(frames), axis=0).tolist(),
                far=summary["amp_median"], regular=summary["clear_frac"], verdict=VERDICTS[verdict])


def answer_to_face(name, colours):
    colours = np.round(colours, 2)
    said = [hr_from_bvp(part, 30) for part in np.lib.stride_tricks.sliding_window_view(pos(colours, 30), FRAMES)[::80]]
    return dict(name=name, colours=colours.tolist(), clarity=[one["confidence"] for one in said],
                rates=[one["hr_bpm"] if np.isfinite(one["hr_bpm"]) else None for one in said])


def reads_breathing(pace=30, width=640, height=480, bottom=.7):
    """Whether the app would look for a breath in a minute of such pictures. There is none in them, and then it says so."""
    stream = TorsoStream()
    stream.begin([0, 0, 1, bottom], width, height, pace)
    stream.seen, stream.first_ms, stream.last_ms = round(60 * pace), 0, 60_000
    return breathing_reading(stream, None)["reasons"][0].startswith("no steady breathing rhythm")


def answer_to_strip(width, height, bottom, pace):
    stream = TorsoStream()
    stream.begin([0, 0, 1, bottom], width, height, pace)
    for number in range(stream.block):
        stream.add(picture(width, height, number)[..., ::-1], 1000 * number / pace)
    grey = stream.strip()[0].sum(axis=2).astype("<u2")  # red, green and blue together
    return dict(name=f"{width} by {height}", width=width, height=height, bottom=bottom, pace=pace, top=stream.top / stream.size[1],
                size=[stream.size[0], stream.rows], strip=base64.b64encode(grey.tobytes()).decode())


def answer_to_chest(name, how):
    seen = chest(**how)
    said = torso_rate(np.repeat(seen[..., None], 3, axis=3), 0.0, 10.0)
    second = shift_rate(vertical_shift(seen.astype(float)), 10.0)[0]
    known = lambda value: round(float(value), 6) if np.isfinite(value) else None
    return dict(name=name, how=how, rate=known(said.rate_bpm), clarity=known(said.share), second=known(second),
                clear=bool(said.share >= INDICATIVE_SHARE and abs(said.rate_bpm - second) <= AGREE_BPM))


# How far apart the app's page lets PhysNet and POS be before it warns.
page = (Path(sys.argv[1]) / "app/live_vitals/web/static/capture.js").read_text(encoding="utf-8")

answers = dict(
    waves=[answer_to_wave(*one) for one in waves],
    lists=[answer_to_list(*one) for one in lists],
    looks=looks,
    area=list(square_padded_box(looks)),
    pictures=[answer_to_picture(*one) for one in pictures],
    clip=answer_to_clip(),
    areas=[dict(name=name, shape=width / height, area=area, verdict=VERDICTS[framing_verdict(area, width, height)[0]])
           for name, width, height, area in areas],
    held=held,
    looks_later=[dict(name=name, looks=looks, verdict=VERDICTS[face_verdict(looks, held)[0]]) for name, looks in looks_later],
    paces=[dict(pace=pace, verdict=VERDICTS[rate_verdict(pace)[0]]) for pace in paces],
    filtered=[round(float(v), 9) for v in bandpass(np.arange(200) % 37 % 11, 30)],
    ways=[answer_to_way(*one) for one in ways],
    faces=[answer_to_face(*one) for one in faces],
    agree_within=float(re.search(r"AGREEMENT_BPM = ([\d.]+);", page)[1]),
    breath_paces=[dict(pace=pace, read=reads_breathing(pace)) for pace in breath_paces],
    bottoms=[dict(width=width, height=height, bottom=end, read=reads_breathing(30, width, height, end)) for width, height, end in bottoms],
    strips=[answer_to_strip(*one) for one in strips],
    chests=[answer_to_chest(*one) for one in chests],
    motion_limits=dict(far=config.MOTION_REJECT_PX, far_if_regular=config.MOTION_PERIODIC_PX, regular=config.MOTION_PERIODIC_SHARE),
)
text = json.dumps(answers).replace('{"name"', '\n{"name"').replace('], "', '],\n"')
Path(sys.argv[2]).write_text(text + "\n", encoding="utf-8", newline="\n")
