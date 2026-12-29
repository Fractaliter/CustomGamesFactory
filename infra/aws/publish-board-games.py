"""Puts board games of the client on the shelf "Mapy graczy", as games of the admin. Safe to re-run: a changed game becomes its
next version, and one without changes stays.

  python infra/aws/publish-board-games.py <client repository> <folder with brzegi.png and poker.png>          only builds and checks
  python infra/aws/publish-board-games.py <client repository> <folder with brzegi.png and poker.png> --write

--out <empty folder> keeps the packs, to try them in the client with -pack-board. The sources are in the client, in Assets/StreamingAssets/Boards. The admin sees the games in the Studio and may take them off
the shelf there. Players of the shelf get them only in Polish: a pack of a player has no translation.
"""
import importlib.util
import json
import subprocess
import sys
import tempfile
import time
from pathlib import Path

spec = importlib.util.spec_from_file_location("maps", Path(__file__).parent / "publish-official-maps.py")
maps = importlib.util.module_from_spec(spec)
spec.loader.exec_module(maps)
from validate_pack import canonical_manifest
UPLOADS = f"customgamesfactory-uploads-{maps.ACCOUNT}"
POOL = "eu-central-1_NorRzV51K"
# The client knows the number of poker too: ClientRelease.NotInStores.
GAMES = {"brzegi": "m-my8qaokg-3eb72a9a", "poker": "m-my8qapc8-0326c7b8"}
KEEP = ("name", "note", "about", "how", "minPlayers", "maxPlayers", "pieces", "engine", "pace", "looks", "signs")


def read(*args):
    result = subprocess.run(["aws", *args, "--region", maps.REGION, "--output", "json"], capture_output=True)
    if result.returncode:
        raise SystemExit(result.stderr.decode("utf-8", "replace"))
    # On Windows the tool answers in the code page of the system.
    try:
        return json.loads(result.stdout.decode("utf-8") or "{}")
    except UnicodeDecodeError:
        return json.loads(result.stdout.decode("mbcs"))


def item(pk, sk):
    return read("dynamodb", "get-item", "--table-name", maps.TABLE, "--key", json.dumps({"pk": {"S": pk}, "sk": {"S": sk}})).get("Item")


def value(data):
    if isinstance(data, bool):
        return {"BOOL": data}
    if isinstance(data, (int, float)):
        return {"N": str(data)}
    if isinstance(data, str):
        return {"S": data}
    if isinstance(data, list):
        return {"L": [value(one) for one in data]}
    return {"M": {key: value(one) for key, one in data.items()}}


def build(folder, client, pictures, game, author):
    source = client / "Assets/StreamingAssets/Boards" / game
    info = json.loads((source / "board.json").read_text(encoding="utf-8"))
    info = {key: info[key] for key in KEEP if key in info}
    folder.mkdir()
    (folder / "board.json").write_text(json.dumps(info, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    (folder / "script.luau").write_bytes((source / "script.luau").read_bytes().replace(b"\r\n", b"\n"))
    (folder / "preview.png").write_bytes((pictures / (game + ".png")).read_bytes())
    manifest = {"schema": 3, "id": GAMES[game], "displayName": info["name"], "author": author, "view": "board", "license": "community", "kind": "board",
                "engine": info["engine"], "minPlayers": info["minPlayers"], "players": info["maxPlayers"], "preview": "preview.png", "pictures": []}
    path = folder / "manifest.json"
    others = [(one.name, one.read_bytes()) for one in folder.iterdir()]
    manifest["hash"] = maps.digest([("manifest.json", canonical_manifest(manifest)), *others])
    manifest["bytes"] = 0
    # The size of the pack counts the digits of the size itself.
    for _ in range(4):
        path.write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8", newline="\n")
        manifest["bytes"] = sum(one.stat().st_size for one in folder.iterdir())
    try:
        maps.validate_folder(folder, check_hash=True)
    except maps.PackError as error:
        maps.fail(f"{game}: " + "; ".join(error.errors))
    return info, manifest


def publish(folder, info, manifest, sub):
    """The same records as publishMap in apps/api/my-maps.js writes."""
    number, now = manifest["id"], int(time.time() * 1000)
    draft, state = item("USER#" + sub, "MYMAP#" + number), item("USER#" + sub, "MYPUB#" + number)
    if state and state.get("live", {}).get("M", {}).get("hash", {}).get("S") == manifest["hash"]:
        return print(info["name"], "without changes")
    version = int(draft["version"]["N"]) + 1 if draft else 1
    created = int(draft["createdAt"]["N"]) if draft else now
    kept = f"s3://{UPLOADS}/drafts/{sub}/{number}/versions/{version}/"
    maps.aws("s3", "cp", str(folder), kept, "--recursive", "--only-show-errors")
    maps.upload({"hash": manifest["hash"], "folder": folder})
    maps.wait_public({"hash": manifest["hash"]})
    base = {"id": number, "name": info["name"][:40], "how": info["how"], "version": version, "usd": 0, "seconds": 0, "createdAt": created}
    records = [
        {**base, "pk": "USER#" + sub, "sk": "MYMAP#" + number, "description": info["about"], "kind": "board", "difficulty": "medium", "model": "", "status": "ready",
         "howVersion": version, "updatedAt": now, "saved": False, "attempt": 0, "attempts": 0, "entries": 0},
        {"pk": "USER#" + sub, "sk": "MYPUB#" + number, "test": {"version": version, "hash": manifest["hash"], "played": True}, "live": {"version": version, "hash": manifest["hash"], "at": now}},
        {**base, "createdAt": now, "pk": "MAP#" + number, "sk": "META", "ownerSub": sub, "author": manifest["author"], "official": False, "listed": True, "view": "board", "kind": "board",
         "game": "board", "players": manifest["players"], "minPlayers": manifest["minPlayers"], "hash": manifest["hash"], "bytes": manifest["bytes"], "howHash": manifest["hash"],
         "previewUrl": f"{maps.PACKS_URL}/{manifest['hash']}/preview.png", "fileName": "manifest.json", "gsi1pk": "PLAYERMAPS", "gsi1sk": str(now).zfill(16) + "#" + number},
    ]
    for record in records:
        with tempfile.TemporaryDirectory() as work:
            path = Path(work) / "item.json"
            path.write_text(json.dumps({key: value(one) for key, one in record.items()}), encoding="utf-8")
            maps.aws("dynamodb", "put-item", "--table-name", maps.TABLE, "--item", "file://" + path.as_posix())
    print(info["name"], "version", version, "is on the shelf")


def main():
    client, pictures = Path(sys.argv[1]), Path(sys.argv[2])
    admins = read("cognito-idp", "list-users-in-group", "--user-pool-id", POOL, "--group-name", "admin")["Users"]
    if len(admins) != 1:
        maps.fail(f"{len(admins)} admins, and the games need one author")
    sub = next(one["Value"] for one in admins[0]["Attributes"] if one["Name"] == "sub")
    author = item("USER#" + sub, "META")["nickname"]["S"]
    keep = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else None
    with tempfile.TemporaryDirectory() as work:
        for game in GAMES:
            folder = Path(keep or work) / game
            info, manifest = build(folder, client, pictures, game, author)
            print(info["name"], manifest["bytes"], "B", manifest["hash"])
            if "--write" in sys.argv:
                publish(folder, info, manifest, sub)


main()
