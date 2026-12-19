"""Validate, hash, and publish the two official strategy maps. Safe to re-run."""
import hashlib
import json
import struct
import subprocess
import sys
import time
import urllib.request
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MAPS_DIR = ROOT / "packages" / "official-maps"
CATALOG = json.loads((ROOT / "packages" / "pack-schema" / "catalog.json").read_text(encoding="utf-8"))
ACCOUNT = "000475613569"
REGION = "eu-central-1"
BUCKET = f"customgamesfactory-packs-{ACCOUNT}"
PACKS_URL = "https://dcebka9tigz8y.cloudfront.net"
TABLE = "customgamesfactory-lobby"
MAX_BYTES = 32 * 1024 * 1024
MAX_TRIS = 20000
UNIT_IDS = {item["id"] for item in CATALOG["units"]}
VERBS = ["select", "move", "attack", "hold", "gather", "train"]
TILES = set("gfpwrm")
WALK = set("gp")
COLORS = {
    "g": (62, 110, 52),
    "p": (138, 106, 58),
    "f": (28, 64, 32),
    "w": (36, 72, 120),
    "r": (96, 92, 84),
    "m": (196, 164, 48),
}
OFFICIAL = ("ash-valley", "two-camps")
INACTIVE = {"ash-valley"}


def aws(*args, check=True):
    result = subprocess.run(["aws", *args, "--region", REGION], capture_output=True, text=True)
    if check and result.returncode != 0:
        sys.stderr.write(result.stderr)
        raise SystemExit(result.returncode)
    return result


def fail(message):
    raise SystemExit(message)


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def png_bytes(width, height, rows):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = b"".join(b"\x00" + row for row in rows)
    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def preview_png(game_map):
    scale = 8
    width = game_map["width"] * scale
    height = game_map["height"] * scale
    starts = {(item["x"], item["y"]): item["team"] for item in game_map["starts"]}
    rows = []
    for y in range(game_map["height"]):
        line = game_map["tiles"][y]
        for _ in range(scale):
            row = bytearray()
            for x, tile in enumerate(line):
                color = COLORS[tile]
                if (x, y) in starts:
                    color = (180, 48, 48) if starts[(x, y)] == 1 else (48, 84, 180)
                row.extend(bytes(color) * scale)
            rows.append(bytes(row))
    return png_bytes(width, height, rows)


def canonical_manifest(manifest):
    data = {key: manifest[key] for key in manifest if key not in ("hash", "bytes")}
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode("utf-8")


def digest(files):
    hasher = hashlib.sha256()
    for path, data in sorted(files, key=lambda item: item[0]):
        hasher.update(path.encode("utf-8"))
        hasher.update(b"\0")
        hasher.update(struct.pack(">Q", len(data)))
        hasher.update(data)
    return hasher.hexdigest()


def cell(game_map, x, y):
    if x < 0 or y < 0 or x >= game_map["width"] or y >= game_map["height"]:
        fail(f"komórka poza mapą: {x},{y}")
    return game_map["tiles"][y][x]


def validate(map_id, folder, manifest, game_map, logic):
    if manifest.get("id") != map_id:
        fail(f"{map_id}: id manifestu się nie zgadza")
    if manifest.get("view") != "isometric" or manifest.get("kind") != "strategy":
        fail(f"{map_id}: oficjalna mapa musi być isometric strategy")
    if manifest.get("preview") != "preview.png":
        fail(f"{map_id}: brak preview.png w manifeście")
    if manifest.get("license") != "official":
        fail(f"{map_id}: licencja musi być official")
    if game_map.get("width") != len(game_map["tiles"][0]) or game_map.get("height") != len(game_map["tiles"]):
        fail(f"{map_id}: wymiary terenu się nie zgadzają")
    for row in game_map["tiles"]:
        if len(row) != game_map["width"] or any(tile not in TILES for tile in row):
            fail(f"{map_id}: zły wiersz terenu")
    starts = game_map["starts"]
    if len(starts) != manifest["players"] or len(starts) < 2:
        fail(f"{map_id}: liczba startów musi równać się liczbie graczy")
    seen = set()
    for start in starts:
        if cell(game_map, start["x"], start["y"]) not in WALK:
            fail(f"{map_id}: start {start['id']} nie stoi na przejściu")
        key = (start["x"], start["y"])
        if key in seen:
            fail(f"{map_id}: dwa starty na jednej komórce")
        seen.add(key)
    halls = {item.get("start") for item in game_map["placements"] if item["unit"] == "town-hall"}
    if halls != {item["id"] for item in starts}:
        fail(f"{map_id}: każdy start musi mieć ratusz")
    mine_cells = {(item["x"], item["y"]) for item in game_map["mines"]}
    for mine in game_map["mines"]:
        if cell(game_map, mine["x"], mine["y"]) != "m":
            fail(f"{map_id}: kopalnia nie stoi na znaku m")
    for place in game_map["placements"]:
        if place["unit"] not in UNIT_IDS:
            fail(f"{map_id}: nieznana jednostka {place['unit']}")
        tile = cell(game_map, place["x"], place["y"])
        if place["unit"] == "gold-mine":
            if (place["x"], place["y"]) not in mine_cells:
                fail(f"{map_id}: jednostka kopalni nie pokrywa się z kopalnią")
        elif tile not in WALK:
            fail(f"{map_id}: {place['unit']} nie stoi na przejściu")
    if logic.get("verbs") != VERBS or logic.get("win") != "eliminate-starts":
        fail(f"{map_id}: logika musi być zamkniętym zbiorem strategii")
    if any(unit not in UNIT_IDS for unit in logic.get("units", [])):
        fail(f"{map_id}: logika wskazuje jednostkę spoza katalogu")
    models = manifest.get("models") or []
    for model in models:
        if model["tris"] > MAX_TRIS:
            fail(f"{map_id}: model ponad 20000 tris")
        if not (folder / model["path"]).is_file():
            fail(f"{map_id}: brak pliku {model['path']}")
    extra = [path.name for path in folder.iterdir() if path.name not in ("manifest.json", "map.json", "logic.json", "preview.png", "models")]
    if extra:
        fail(f"{map_id}: niedozwolone pliki {extra}")


def pack_files(folder, manifest):
    files = [("manifest.json", canonical_manifest(manifest))]
    for name in ("map.json", "logic.json", "preview.png"):
        files.append((name, (folder / name).read_bytes()))
    models = folder / "models"
    if models.is_dir():
        for path in sorted(models.glob("*.glb")):
            files.append(("models/" + path.name, path.read_bytes()))
    return files


def seal(map_id):
    folder = MAPS_DIR / map_id
    manifest = load_json(folder / "manifest.json")
    game_map = load_json(folder / "map.json")
    logic = load_json(folder / "logic.json")
    (folder / "preview.png").write_bytes(preview_png(game_map))
    validate(map_id, folder, manifest, game_map, logic)
    manifest.pop("hash", None)
    manifest.pop("bytes", None)
    digest_hex = digest(pack_files(folder, manifest))
    manifest["hash"] = digest_hex
    manifest["bytes"] = 0
    for _ in range(4):
        write_json(folder / "manifest.json", manifest)
        total = sum(path.stat().st_size for path in folder.rglob("*") if path.is_file())
        if total == manifest["bytes"]:
            break
        manifest["bytes"] = total
    write_json(folder / "manifest.json", manifest)
    total = sum(path.stat().st_size for path in folder.rglob("*") if path.is_file())
    if total != manifest["bytes"]:
        fail(f"{map_id}: nie da się ustalić rozmiaru paczki")
    if total > MAX_BYTES:
        fail(f"{map_id}: paczka ma {total} B, limit to 32 MB")
    if digest(pack_files(folder, manifest)) != digest_hex:
        fail(f"{map_id}: hash nie przechodzi ponownego sprawdzenia")
    return {
        "id": map_id,
        "name": manifest["displayName"],
        "view": manifest["view"],
        "kind": manifest["kind"],
        "players": manifest["players"],
        "hash": digest_hex,
        "bytes": total,
        "previewUrl": f"{PACKS_URL}/{digest_hex}/preview.png",
        "folder": folder,
    }


def upload(pack):
    for path in sorted(pack["folder"].rglob("*")):
        if not path.is_file():
            continue
        key = pack["hash"] + "/" + path.relative_to(pack["folder"]).as_posix()
        content_type = "image/png" if path.suffix == ".png" else "application/json"
        aws(
            "s3", "cp", str(path), f"s3://{BUCKET}/{key}",
            "--content-type", content_type,
            "--cache-control", "public, max-age=31536000, immutable",
        )
        print("uploaded", key)


def wait_public(pack):
    url = f"{PACKS_URL}/{pack['hash']}/manifest.json"
    for attempt in range(12):
        try:
            with urllib.request.urlopen(url, timeout=20) as response:
                body = json.loads(response.read().decode("utf-8"))
            if body.get("hash") == pack["hash"]:
                preview = f"{PACKS_URL}/{pack['hash']}/preview.png"
                with urllib.request.urlopen(preview, timeout=20) as response:
                    if response.status == 200 and response.read(8).startswith(b"\x89PNG"):
                        print("public", url)
                        return
        except Exception as error:
            print("wait", attempt, error)
        time.sleep(5)
    fail("paczka nie jest jeszcze na CloudFront: " + url)


def record(pack):
    item = {
        "pk": {"S": "MAP#" + pack["id"]},
        "sk": {"S": "META"},
        "gsi1pk": {"S": "MAPS"},
        "gsi1sk": {"S": pack["name"].lower() + "#" + pack["id"]},
        "id": {"S": pack["id"]},
        "name": {"S": pack["name"]},
        "official": {"BOOL": True},
        "listed": {"BOOL": pack["id"] not in INACTIVE},
        "view": {"S": pack["view"]},
        "kind": {"S": pack["kind"]},
        "players": {"N": str(pack["players"])},
        "hash": {"S": pack["hash"]},
        "bytes": {"N": str(pack["bytes"])},
        "previewUrl": {"S": pack["previewUrl"]},
        "fileName": {"S": "manifest.json"},
        "createdAt": {"N": str(int(time.time() * 1000))},
    }
    path = Path(__file__).resolve().parent / ".tmp-map-item.json"
    path.write_text(json.dumps(item, ensure_ascii=True), encoding="utf-8")
    aws("dynamodb", "put-item", "--table-name", TABLE, "--item", "file://" + str(path))
    path.unlink(missing_ok=True)
    print("recorded", pack["id"], pack["hash"])


def drop_other_maps():
    result = aws(
        "dynamodb", "query",
        "--table-name", TABLE,
        "--index-name", "gsi1",
        "--key-condition-expression", "gsi1pk = :pk",
        "--expression-attribute-values", json.dumps({":pk": {"S": "MAPS"}}),
        "--output", "json",
    )
    for item in json.loads(result.stdout).get("Items", []):
        map_id = item["id"]["S"]
        if map_id in OFFICIAL:
            continue
        aws(
            "dynamodb", "delete-item",
            "--table-name", TABLE,
            "--key", json.dumps({"pk": {"S": "MAP#" + map_id}, "sk": {"S": "META"}}),
        )
        print("removed", map_id)


def refresh_channel():
    path = Path(__file__).resolve().parent / ".tmp-channel.json"
    path.write_text(json.dumps({
        "pk": {"S": "CHANNEL"},
        "sk": {"S": "META"},
        "chat": {"L": [{"M": {
            "from": {"S": "Kanał"},
            "text": {"S": "Custom Games. Wybierz oficjalną mapę i załóż grę."},
        }}]},
    }, ensure_ascii=True), encoding="utf-8")
    aws("dynamodb", "put-item", "--table-name", TABLE, "--item", "file://" + str(path))
    path.unlink(missing_ok=True)


def main():
    packs = [seal(map_id) for map_id in OFFICIAL]
    if "--check" in sys.argv:
        for pack in packs:
            print(pack["id"], pack["hash"], pack["bytes"])
        return
    for pack in packs:
        upload(pack)
    for pack in packs:
        wait_public(pack)
    for pack in packs:
        record(pack)
    drop_other_maps()
    refresh_channel()
    print("official maps published")


if __name__ == "__main__":
    main()
