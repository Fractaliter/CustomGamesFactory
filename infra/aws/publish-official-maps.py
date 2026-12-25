"""Validate, hash, and publish official strategy maps. Safe to re-run.

Schema 2 two-camps, tower-defense, rts, moba, and siege are sealed in the source tree and
stay unpublished until a later stage. Schema 1 packs remain readable and keep
the old hash file set.

  python infra/aws/publish-official-maps.py --only rts siege   new versions of these maps, and nothing else changes
"""
import json
import struct
import subprocess
import sys
import time
import urllib.request
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MAPS_DIR = ROOT / "packages" / "official-maps"
SCHEMA_DIR = ROOT / "packages" / "pack-schema"
sys.path.insert(0, str(SCHEMA_DIR))
from validate_pack import PackError, digest, hashed_files, validate_folder

ACCOUNT = "000475613569"
REGION = "eu-central-1"
BUCKET = f"customgamesfactory-packs-{ACCOUNT}"
PACKS_URL = "https://dcebka9tigz8y.cloudfront.net"
TABLE = "customgamesfactory-lobby"
MAX_BYTES = 32 * 1024 * 1024
COLORS = {
    "g": (62, 110, 52),
    "p": (138, 106, 58),
    "f": (28, 64, 32),
    "w": (36, 72, 120),
    "r": (96, 92, 84),
    "m": (196, 164, 48),
}
OFFICIAL = ("ash-valley", "two-camps", "tower-defense", "rts", "moba", "rts-2v2", "moba-2v2", "tower-defense-2v2", "two-camps-2v2", "siege")
INACTIVE = {"ash-valley"}
UNPUBLISHED = {"two-camps", "tower-defense", "rts", "moba", "rts-2v2", "moba-2v2", "tower-defense-2v2", "two-camps-2v2", "siege"}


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
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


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


def pack_files(folder, manifest):
    return hashed_files(folder, manifest)


def seal(map_id):
    folder = MAPS_DIR / map_id
    manifest = load_json(folder / "manifest.json")
    game_map = load_json(folder / "map.json")
    preview_path = folder / "preview.png"
    if not preview_path.is_file():
        preview_path.write_bytes(preview_png(game_map))
    try:
        validate_folder(folder, check_hash=False)
    except PackError as error:
        fail(f"{map_id}: " + "; ".join(error.errors))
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
    try:
        validate_folder(folder, check_hash=True)
    except PackError as error:
        fail(f"{map_id}: " + "; ".join(error.errors))
    return {
        "id": map_id,
        "name": manifest["displayName"],
        "view": manifest["view"],
        "kind": manifest["kind"],
        "mode": manifest.get("mode"),
        "schema": manifest.get("schema", 1),
        "players": manifest["players"],
        "hash": digest_hex,
        "bytes": total,
        "previewUrl": f"{PACKS_URL}/{digest_hex}/preview.png",
        "folder": folder,
        "unpublished": map_id in UNPUBLISHED or manifest.get("schema", 1) >= 2,
    }


def upload(pack):
    def send(path):
        key = pack["hash"] + "/" + path.relative_to(pack["folder"]).as_posix()
        content_type = {".png": "image/png", ".luau": "text/plain; charset=utf-8"}.get(path.suffix, "application/json")
        aws(
            "s3", "cp", str(path), f"s3://{BUCKET}/{key}",
            "--content-type", content_type,
            "--cache-control", "public, max-age=31536000, immutable",
        )
        return key

    # One file at a time took minutes. An error in any of them still stops the script.
    with ThreadPoolExecutor(max_workers=8) as pool:
        for key in pool.map(send, [path for path in sorted(pack["folder"].rglob("*")) if path.is_file()]):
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


def kept_instruction(map_id):
    """The instruction for players lives only in the record, so a new pack must not lose it. /admin shows when it is older than the pack."""
    key = json.dumps({"pk": {"S": "MAP#" + map_id}, "sk": {"S": "META"}})
    found = json.loads(aws("dynamodb", "get-item", "--table-name", TABLE, "--key", key, "--projection-expression", "how, howHash", "--output", "json").stdout or "{}")
    return found.get("Item", {})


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
        **kept_instruction(pack["id"]),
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


def check_existing(map_id):
    folder = MAPS_DIR / map_id
    manifest = load_json(folder / "manifest.json")
    unpublished = map_id in UNPUBLISHED or manifest.get("schema", 1) >= 2
    if unpublished:
        return seal(map_id)
    try:
        validate_folder(folder, check_hash=False)
    except PackError as error:
        fail(f"{map_id}: " + "; ".join(error.errors))
    digest_hex = digest(pack_files(folder, manifest))
    return {
        "id": map_id,
        "name": manifest["displayName"],
        "view": manifest["view"],
        "kind": manifest["kind"],
        "mode": manifest.get("mode"),
        "schema": manifest.get("schema", 1),
        "players": manifest["players"],
        "hash": digest_hex,
        "bytes": sum(path.stat().st_size for path in folder.rglob("*") if path.is_file()),
        "previewUrl": f"{PACKS_URL}/{digest_hex}/preview.png",
        "folder": folder,
        "unpublished": False,
        "storedHash": manifest.get("hash"),
    }


def main():
    if "--check" in sys.argv:
        packs = [check_existing(map_id) for map_id in OFFICIAL]
        for pack in packs:
            flag = " unpublished" if pack["unpublished"] else ""
            stored = pack.get("storedHash")
            if stored and stored != pack["hash"]:
                flag += " stored-hash-differs"
            print(pack["id"], pack["hash"], pack["bytes"], "schema", pack["schema"], flag)
        return
    if "--only" in sys.argv:
        wanted = sys.argv[sys.argv.index("--only") + 1:]
        if not wanted or any(map_id not in OFFICIAL or map_id in INACTIVE for map_id in wanted):
            fail("--only: podaj oficjalne mapy, na przykład rts siege")
        # Sealing again must give what is in the repository, or players would get something nobody reviewed.
        stored = {map_id: load_json(MAPS_DIR / map_id / "manifest.json")["hash"] for map_id in wanted}
        packs = [seal(map_id) for map_id in wanted]
        for pack in packs:
            if pack["hash"] != stored[pack["id"]]:
                fail(f"{pack['id']}: paczka zmieniła się po zapieczętowaniu, zapisz ją w repozytorium")
            upload(pack)
        for pack in packs:
            wait_public(pack)
        for pack in packs:
            record(pack)
        print("published", *wanted)
        return
    packs = [seal(map_id) for map_id in OFFICIAL]
    published = [pack for pack in packs if not pack["unpublished"]]
    skipped = [pack for pack in packs if pack["unpublished"]]
    for pack in skipped:
        print("skip unpublished", pack["id"], pack["hash"])
    for pack in published:
        upload(pack)
    for pack in published:
        wait_public(pack)
    for pack in published:
        record(pack)
    drop_other_maps()
    refresh_channel()
    print("official maps published")


if __name__ == "__main__":
    main()
