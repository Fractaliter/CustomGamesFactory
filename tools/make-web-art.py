"""Compose the mode cards and the page background from the art in the official packs.

python tools/make-web-art.py

Run it after the art of a pack changes. card-moba.jpg is a picture from the game and is not made here.
"""
import random
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
PACKS = ROOT / "packages" / "official-maps"
ART = ROOT / "apps" / "web" / "art"


def sprite(pack, name, frame=None):
    im = Image.open(PACKS / pack / "textures" / (name + ".png")).convert("RGBA")
    if frame:
        direction, index, width = frame
        im = im.crop((index * width, direction * 96, (index + 1) * width, (direction + 1) * 96))
    return im


def ground(pack, size, seed, dirt=0.0):
    """Grass with soft light and dark patches, and dirt where the noise is high."""
    grass = Image.open(PACKS / pack / "textures" / "terrain-grass.png").convert("RGB")
    earth = Image.open(PACKS / pack / "textures" / "terrain-dirt.png").convert("RGB")
    rng = random.Random(seed)
    w, h = size
    base, under = Image.new("RGB", size), Image.new("RGB", size)
    for x in range(0, w, 64):
        for y in range(0, h, 64):
            base.paste(grass, (x, y))
            under.paste(earth, (x, y))

    def noise(cell):
        small = Image.new("L", (w // cell + 3, h // (cell // 2) + 3))
        small.putdata([rng.randrange(256) for _ in range(small.width * small.height)])
        return small.resize((w + cell * 2, h + cell * 2), Image.BICUBIC).crop((cell, cell, w + cell, h + cell))

    if dirt:
        mask = noise(260).point(lambda v: 255 if v > 255 * (1 - dirt) else 0).filter(ImageFilter.GaussianBlur(3))
        base = Image.composite(under, base, mask)
    shade = noise(180).point(lambda v: 205 + v * 50 // 255)
    return ImageChops.multiply(base, Image.merge("RGB", (shade,) * 3))


def scene(pack, size, things, seed, dirt=0.0):
    """Things are (picture, x, y of the feet). The lower ones stand in front."""
    base = ground(pack, size, seed, dirt)
    dark = Image.new("L", size, 0)
    pen = ImageDraw.Draw(dark)
    for im, x, y in things:
        half = im.getbbox()[2] - im.getbbox()[0]
        pen.ellipse((x - half * 0.42, y - half * 0.20, x + half * 0.56, y + half * 0.22), fill=105)
    base = Image.composite(Image.new("RGB", size, (8, 14, 8)), base, dark.filter(ImageFilter.GaussianBlur(2)))
    for im, x, y in sorted(things, key=lambda thing: thing[2]):
        base.paste(im, (x - im.width // 2, y - im.height + 11), im)
    return base


def card(name, pack, things, seed, dirt=0.0):
    """Cards are 524x234: a scene of 262x117 pixels at double size."""
    small = scene(pack, (262, 117), things, seed, dirt)
    small.resize((524, 234), Image.NEAREST).save(ART / ("card-%s.jpg" % name), quality=90)


TD, RTS, CAMPS = "tower-defense", "rts", "two-camps"
card(TD, TD, [
    (sprite(TD, "lucznicza"), 34, 66), (sprite(TD, "lodowa"), 98, 60), (sprite(TD, "magiczna"), 164, 60), (sprite(TD, "ogniowa"), 228, 66),
    (sprite(TD, "gromowa"), 14, 122), (sprite(TD, "pelzacz-walk", (0, 2, 72)), 62, 108), (sprite(TD, "pancerny-walk", (0, 3, 96)), 104, 118),
    (sprite(TD, "herszt-walk", (0, 1, 96)), 160, 119), (sprite(TD, "biegacz-walk", (1, 4, 72)), 206, 110), (sprite(TD, "jadowa"), 252, 126),
], 3, 0.25)
card(RTS, RTS, [
    (sprite(RTS, "tree"), 10, 58), (sprite(RTS, "tree"), 50, 44), (sprite(RTS, "aniol-ratusz"), 128, 88), (sprite(RTS, "tree"), 196, 40),
    (sprite(RTS, "aniol-koszary"), 222, 82), (sprite(RTS, "aniol-straznik-walk", (0, 1, 72)), 62, 106),
    (sprite(RTS, "aniol-lucznik-walk", (0, 5, 72)), 92, 114), (sprite(RTS, "aniol-budowniczy-walk", (0, 3, 72)), 172, 112), (sprite(RTS, "tree"), 252, 126),
], 5)
card(CAMPS, CAMPS, [
    (sprite(CAMPS, "aniol-koszary"), 48, 76), (sprite(CAMPS, "aniol-ratusz"), 128, 84), (sprite(CAMPS, "dwor-krag"), 214, 78),
    (sprite(CAMPS, "warrior-walk", (0, 2, 72)), 92, 112), (sprite(CAMPS, "archer-walk", (0, 4, 72)), 150, 114), (sprite(CAMPS, "zaklinacz-walk", (0, 1, 72)), 190, 118),
], 7, 0.25)

# Background: an Angel base in a clearing, a Demon camp behind the trees.
rng = random.Random(21)
W, H = 1920, 1080
base = [
    ("gold-mine", None, 520, 420), ("aniol-ratusz", None, 760, 470), ("aniol-koszary", None, 960, 380), ("aniol-strzelnica", None, 1000, 560),
    ("aniol-budowniczy-walk", (0, 1, 72), 620, 470), ("aniol-budowniczy-walk", (2, 4, 72), 660, 520), ("aniol-budowniczy-mine", (4, 2, 72), 570, 455),
    ("aniol-straznik-walk", (0, 2, 72), 860, 590), ("aniol-straznik-walk", (0, 5, 72), 910, 620), ("aniol-lucznik-walk", (0, 3, 72), 830, 640), ("aniol-lucznik-walk", (0, 6, 72), 880, 670),
    ("demon-ratusz", None, 1500, 780), ("demon-koszary", None, 1660, 700), ("demon-strzelnica", None, 1640, 880),
    ("demon-wojownik-walk", (0, 2, 72), 1390, 790), ("demon-wojownik-walk", (0, 5, 72), 1350, 830), ("demon-lucznik-walk", (0, 3, 72), 1420, 860),
]
things = [(sprite(RTS, name, frame), x, y) for name, frame, x, y in base]
tree = sprite(RTS, "tree")


def free(x, y):
    camps = ((x - 780) / 420) ** 2 + ((y - 500) / 270) ** 2 < 1 or ((x - 1530) / 290) ** 2 + ((y - 800) / 200) ** 2 < 1
    road = abs(y - 640 - (x - 1150) * 0.32) < 75 and 900 < x < 1500
    return not camps and not road


for row in range(0, H + 100, 26):
    for column in range(-20, W + 40, 52):
        x, y = column + (row // 26 % 2) * 26 + rng.randint(-7, 7), row + rng.randint(-5, 5)
        wood = ((x - 960) / 900) ** 2 + ((y - 560) / 480) ** 2 > 0.62 or rng.random() < 0.18
        if free(x, y) and wood and rng.random() < 0.9:
            things.append((tree, x, y))
scene(RTS, (W, H), things, 9, 0.22).save(ART / "back-rts.jpg", quality=82, optimize=True)
