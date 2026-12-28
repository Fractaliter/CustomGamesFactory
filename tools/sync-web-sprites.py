"""Copy the art of the official packs to the site, so /resources shows what the game shows.

python tools/sync-web-sprites.py [--check]

Sheets of units have 8 directions in the packs; the site keeps the first row, the one facing the camera.
--check writes nothing and fails when a file on the site is out of date.
"""
import io
import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PACKS = ROOT / "packages" / "official-maps"
SITE = ROOT / "apps" / "web"
CHECK = "--check" in sys.argv
CLIPS = ("walk", "attack", "mine", "idle", "work")
# Small things on the grass, only for the game.
GROUND = ("ozdoba-", "plama-")
SHOWN = {
    "two-camps": lambda name: not name.startswith(GROUND),
    "tower-defense": lambda name: name not in ("tree", "builder") and not name.startswith(GROUND),
    # The human units and buildings of RTS are the same pictures as in Dwa obozy.
    "rts": lambda name: name.startswith(("aniol-", "demon-")) or name in ("dom", "gold-mine", "tree"),
}
MODELS = {
    "aurelion.glb": "aurelion.glb", "noctis.glb": "noctis.glb", "bonebeast.glb": "bonebeast.glb",
    **{"moba/%s.glb" % name: "%s.glb" % name for name in (
        "aniol-straznik", "aniol-lucznik", "aniol-wieza", "aniol-nexus",
        "demon-sluga", "demon-zaklinacz", "demon-wieza", "demon-nexus")},
}
stale = []


def put(path, data):
    if path.exists() and path.read_bytes() == data:
        return
    stale.append(str(path.relative_to(ROOT)))
    if not CHECK:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)


def first_row(path):
    sheet = Image.open(path)
    row = sheet.height // 8 if sheet.height > 96 else sheet.height
    if row == sheet.height:
        return path.read_bytes()
    out = io.BytesIO()
    sheet.crop((0, 0, sheet.width, row)).save(out, "PNG", optimize=True)
    return out.getvalue()


for pack, shown in SHOWN.items():
    source = PACKS / pack / "textures"
    for path in sorted(source.glob("*.png")):
        name, clip = path.stem, ""
        for end in CLIPS + ("death", "construct"):
            if name.endswith("-" + end):
                name, clip = name[:-len(end) - 1], end
        if name.startswith("terrain") or clip in ("death", "construct") or not shown(name):
            continue
        put(SITE / "sprites" / pack / path.name, first_row(path) if clip else path.read_bytes())
for target, name in MODELS.items():
    put(SITE / "models" / target, (PACKS / "moba" / "models" / name).read_bytes())
for name in ("seraphine", "ignar", "vesper", "pelzacz", "biegacz", "pancerny", "herszt"):
    put(SITE / "models" / "siege" / (name + ".glb"), (PACKS / "siege" / "models" / (name + ".glb")).read_bytes())

print(json.dumps({"changed": len(stale), "files": stale[:8]}))
if CHECK and stale:
    sys.exit("Run python tools/sync-web-sprites.py")
