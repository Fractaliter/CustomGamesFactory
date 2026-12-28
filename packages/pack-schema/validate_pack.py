"""Shared pack validator for schema 1 melee packs, schema 2 mode packs, and schema 3 board games."""
from __future__ import annotations

import hashlib
import json
import re
import struct
from pathlib import Path

MAX_BYTES = 32 * 1024 * 1024
MAX_TRIS = 40000
MAX_SPRITE_SIDE = 1024
SCHEMA1_FILES = {"manifest.json", "map.json", "logic.json", "preview.png"}
SCHEMA2_FILES = SCHEMA1_FILES | {"catalog.json", "paths.json"}
# A board game made by the agent: rules in a script, pictures of the author, and no map.
BOARD_FILES = ("board.json", "manifest.json", "preview.png", "script.luau")
BOARD_ENGINE = 4
BOARD_BYTES = 8 * 1024 * 1024
BOARD_SCRIPT = 256 * 1024
BOARD_PICTURES = 100
BOARD_LOOKS = 200
BOARD_TEXTS = {"name": (2, 30), "note": (2, 40), "about": (10, 160), "how": (100, 1200)}
BOARD_SHAPES = {"disc", "pawn", "card", "tile", "hex", "house", "tower", "road"}
PICTURE_RE = re.compile(r"^pictures/[a-z][a-z0-9-]{0,24}\.png$")
LOOK_RE = re.compile(r"^[a-z0-9_ąćęłńóśźż-]{1,24}$")
CARD_RE = re.compile(r"^[cdhs]([2-9]|1[0-4])$")
COLOR_RE = re.compile(r"^[0-9a-f]{6}$")
SCHEMA1_UNITS = {"town-hall", "peasant", "footman", "archer", "farm", "barracks", "gold-mine"}
SCHEMA1_VERBS = ["select", "move", "attack", "hold", "gather", "train"]
TWO_CAMPS_VERBS = [
    "select-builder",
    "move-builder",
    "build",
    "stop-production",
    "sell",
    "income",
    "spawn",
    "march",
    "auto-fight",
    "bounty",
    "recruit",
    "mine",
]
TOWER_DEFENSE_VERBS = [
    "select-builder",
    "move-builder",
    "place-tower",
    "sell",
    "income",
    "wave",
    "march",
    "auto-fight",
    "bounty",
    "leak",
    "lives",
]
# Only for maps whose towers or production buildings have upgrades. Clients before 1.2.1 refuse it.
UPGRADE_VERB = "upgrade"
RTS_VERBS = ["select", "move", "attack", "gather", "train", "build"]
RTS_RACE_NAMES = {"Anioły", "Demony"}
CATALOG_SHEETS = (
    ("walkSheet", "walkFrames"),
    ("attackSheet", "attackFrames"),
    ("mineSheet", "mineFrames"),
    ("idleSheet", "idleFrames"),
    ("workSheet", "workFrames"),
    ("builderWalkSheet", "builderWalkFrames"),
    ("builderAttackSheet", "builderAttackFrames"),
)
ATTACK_TYPES = {"Normalny", "Przebijający", "Oblężniczy", "Magiczny", "Chaos", "Bohater"}
ARMOR_TYPES = {"Lekki", "Średni", "Ciężki", "Umocniony", "Bohater", "Nieopancerzony"}
KNOWN_MODES = {"two-camps", "tower-defense", "rts", "moba", "siege", "script"}
KNOWN_WINS = {"eliminate-starts", "destroy-life", "survive-waves", "destroy-nexus", "survive-siege", "script"}
MOBA_VERBS = ["select", "move", "attack"]
MOBA_ROLES = {"hero", "melee", "ranged", "summon", "tower", "nexus", "prop", "boss"}
MOBA_SKILLS = {"line", "shield", "blink", "zone", "cone", "dash", "summon", "heal"}
MOBA_PASSIVES = {"radiance", "lifesteal"}
MOBA_NUMBERS = (
    "startGold", "goldPerSecond", "heroKillGold", "towerGold", "maxLevel", "xpFirst", "xpStep", "xpRange",
    "firstWaveMs", "waveMs", "waveGapMs", "meleePerWave", "rangedPerWave", "growEveryWaves", "growPercent",
    "respawnMs", "respawnPerLevelMs", "recallMs", "fountainRange",
)
# A siege has a list of waves in place of the waves of a lane.
SIEGE_NUMBERS = tuple(field for field in MOBA_NUMBERS if field not in ("meleePerWave", "rangedPerWave", "growEveryWaves")) + ("breakMs", "shareGoldPercent")
# A script decides who comes and when, so there is nothing about waves.
SCRIPT_NUMBERS = tuple(field for field in SIEGE_NUMBERS if field not in ("firstWaveMs", "waveMs", "waveGapMs", "growPercent", "breakMs")) + ("scriptApi",)
SCRIPT_FILE = "script.luau"
# Modes seen from above keep their mode when a script brings the rules. Their table of functions has its own version.
MATCH_MODES = ("two-camps", "tower-defense", "rts")
MATCH_SCRIPT_API = 2
SCRIPT_BYTES = 256 * 1024
SCRIPT_API = 6
ITEM_NUMBERS = ("hp", "mana", "damage", "power", "armor", "speed", "lifesteal", "hpRegen", "manaRegen", "haste")
ITEM_LIMITS = {"lifesteal": 100, "haste": 40}
# The client paints the ground of these by itself, so such a map brings no pictures of it.
SCRIPT_THEMES = ("las", "popiol", "snieg", "pustynia")
SCRIPT_HEROES = ("aurelion", "noctis", "seraphine", "ignar")
# These official maps had only the first two heroes, and their old packs must stay valid.
TWO_HERO_MAPS = ("moba", "moba-2v2", "moba-4v4")
# What stands at the top of the screen: the wave and the nexus, or the score of two teams.
SCRIPT_PANELS = ("wave", "score")
MOBA_POSITIVE = {"maxLevel", "xpFirst", "waveMs", "waveGapMs", "growEveryWaves"}
TILES = set("gfpwrm")
WALK = set("gp")
ID_RE = re.compile(r"^[a-z][a-z0-9-]{0,24}$")
TEXTURE_RE = re.compile(r"^textures/[a-z0-9._-]+\.png$")
MODEL_RE = re.compile(r"^models/[a-z0-9._-]+\.glb$")
SECRET_RE = re.compile(
    r"(api[_-]?key|secret[_-]?key|authorization|bearer\s+[a-z0-9]|sk-[a-z0-9]{10,}|AKIA[0-9A-Z]{16}|BEGIN (RSA |OPENSSH )?PRIVATE KEY)",
    re.IGNORECASE,
)
FORBIDDEN_SUFFIXES = {
    ".exe", ".dll", ".so", ".dylib", ".js", ".mjs", ".cjs", ".lua", ".cs", ".py",
    ".sh", ".bat", ".cmd", ".msi", ".wasm", ".jar", ".com", ".scr",
}
CATALOG_ROLES = {
    "start", "worker", "melee", "ranged", "caster", "holy", "air", "siege",
    "supply", "production", "tower", "resource", "support", "artillery",
    "income", "legendary", "wave", "army", "producer",
}


class PackError(Exception):
    def __init__(self, errors):
        self.errors = list(errors)
        super().__init__("; ".join(self.errors))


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


def png_size(data):
    if len(data) < 24 or data[:8] != b"\x89PNG\r\n\x1a\n" or data[12:16] != b"IHDR":
        return None
    width, height = struct.unpack(">II", data[16:24])
    return width, height


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def collect_files(folder):
    folder = Path(folder)
    files = []
    errors = []
    if not folder.is_dir():
        return [], [f"brak katalogu paczki: {folder}"]
    for path in sorted(folder.rglob("*")):
        if path.is_dir():
            continue
        rel = path.relative_to(folder).as_posix()
        if ".." in Path(rel).parts or rel.startswith("/") or "\\" in rel:
            errors.append(f"niedozwolona ścieżka {rel}")
            continue
        files.append((rel, path.read_bytes()))
    return files, errors


def hashed_files(folder, manifest):
    folder = Path(folder)
    schema = manifest.get("schema", 1)
    files = [("manifest.json", canonical_manifest(manifest))]
    names = ["map.json", "logic.json", "preview.png"]
    if schema >= 2:
        names.extend(["catalog.json", "paths.json"])
    if manifest.get("mode") == "script" or manifest.get("mode") in MATCH_MODES:
        names.append(SCRIPT_FILE)
    for name in names:
        path = folder / name
        if path.is_file():
            files.append((name, path.read_bytes()))
    textures = folder / "textures"
    if schema >= 2 and textures.is_dir():
        for path in sorted(textures.glob("*.png")):
            files.append(("textures/" + path.name, path.read_bytes()))
    models = folder / "models"
    if models.is_dir():
        for path in sorted(models.glob("*.glb")):
            files.append(("models/" + path.name, path.read_bytes()))
    return files


def _scan_secrets(rel, data, errors):
    if rel.endswith(".json"):
        text = data.decode("utf-8", errors="replace")
        if SECRET_RE.search(text):
            errors.append(f"{rel}: wygląda na klucz API albo sekret")


def _check_allowed_files(schema, files, errors, mode=None):
    allowed_root = SCHEMA2_FILES if schema >= 2 else SCHEMA1_FILES
    for rel, data in files:
        suffix = Path(rel).suffix.lower()
        if suffix in FORBIDDEN_SUFFIXES:
            errors.append(f"plik wykonywalny albo skrypt: {rel}")
        _scan_secrets(rel, data, errors)
        if rel in allowed_root:
            continue
        if schema >= 2 and TEXTURE_RE.match(rel):
            continue
        if MODEL_RE.match(rel) or rel == SCRIPT_FILE and (mode == "script" or mode in MATCH_MODES):
            continue
        errors.append(f"niedozwolony plik {rel}")
        if schema >= 2 and rel.startswith("textures/") and not rel.endswith(".png"):
            errors.append(f"tekstura musi być PNG: {rel}")


def _require_keys(obj, keys, label, errors):
    if not isinstance(obj, dict):
        errors.append(f"{label} musi być obiektem")
        return False
    missing = [key for key in keys if key not in obj]
    if missing:
        errors.append(f"{label}: brak pól {missing}")
        return False
    return True


def _check_manifest(manifest, errors):
    if not _require_keys(
        manifest,
        ["schema", "id", "displayName", "author", "view", "license", "kind", "players", "preview", "hash", "bytes"],
        "manifest",
        errors,
    ):
        return 1
    extra = set(manifest) - {
        "schema", "id", "displayName", "author", "view", "license", "kind", "mode",
        "players", "preview", "hash", "bytes", "models",
    }
    if extra:
        errors.append(f"manifest: nieznane pola {sorted(extra)}")
    schema = manifest.get("schema")
    if schema not in (1, 2):
        errors.append("manifest.schema musi być 1 albo 2")
        schema = 1
    if not isinstance(manifest.get("id"), str) or not ID_RE.match(manifest.get("id", "")):
        errors.append("manifest.id jest niepoprawne")
    if manifest.get("view") not in ("action3d", "isometric"):
        errors.append("manifest.view musi być action3d albo isometric")
    if manifest.get("kind") != "strategy":
        errors.append("manifest.kind musi być strategy")
    if manifest.get("preview") != "preview.png":
        errors.append("manifest.preview musi być preview.png")
    if not _is_int(manifest.get("players")) or not 2 <= manifest["players"] <= 8:
        errors.append("manifest.players musi być od 2 do 8")
    if not isinstance(manifest.get("hash"), str) or not re.fullmatch(r"[a-f0-9]{64}", manifest.get("hash", "")):
        errors.append("manifest.hash musi być SHA-256")
    if not _is_int(manifest.get("bytes")) or not 1 <= manifest["bytes"] <= MAX_BYTES:
        errors.append("manifest.bytes poza limitem 32 MB")
    if schema >= 2:
        mode = manifest.get("mode")
        if not isinstance(mode, str) or not ID_RE.match(mode):
            errors.append("schema 2 wymaga pola mode")
        elif mode not in KNOWN_MODES:
            errors.append(f"nieznany mode {mode}")
        elif manifest.get("players") not in (2, 4, 6, 8):
            errors.append(f"mode {mode} wymaga 2, 4, 6 albo 8 graczy")
    models = manifest.get("models") or []
    if models and not isinstance(models, list):
        errors.append("manifest.models musi być listą")
        models = []
    for model in models:
        if not isinstance(model, dict) or not MODEL_RE.match(str(model.get("path", ""))):
            errors.append("manifest.models ma złą ścieżkę")
            continue
        if not _is_int(model.get("tris")) or not 1 <= model["tris"] <= MAX_TRIS:
            errors.append(f"{model.get('path')}: tris poza limitem")
    return schema


def _cell(game_map, x, y, errors, label):
    width = game_map.get("width")
    height = game_map.get("height")
    tiles = game_map.get("tiles") or []
    if not _is_int(x) or not _is_int(y) or x < 0 or y < 0 or x >= width or y >= height:
        errors.append(f"{label}: komórka poza mapą {x},{y}")
        return None
    try:
        return tiles[y][x]
    except Exception:
        errors.append(f"{label}: brak kafelka {x},{y}")
        return None


def _even_teams(starts):
    """One start for each team, or two in a 2v2 map."""
    teams = [start.get("team") if isinstance(start, dict) else None for start in starts]
    return teams.count(1) > 0 and teams.count(1) == teams.count(2) and len(teams) == 2 * teams.count(1)


def _check_map_common(game_map, manifest, errors):
    if not _require_keys(game_map, ["schema", "width", "height", "tiles", "starts", "placements"], "map", errors):
        return
    width = game_map.get("width")
    height = game_map.get("height")
    tiles = game_map.get("tiles")
    if not _is_int(width) or not _is_int(height) or not 8 <= width <= 128 or not 8 <= height <= 128:
        errors.append("map: zły rozmiar")
        return
    if not isinstance(tiles, list) or len(tiles) != height:
        errors.append("map: wysokość terenu się nie zgadza")
        return
    for row in tiles:
        if not isinstance(row, str) or len(row) != width or any(tile not in TILES for tile in row):
            errors.append("map: zły wiersz terenu")
            break
    starts = game_map.get("starts")
    if not isinstance(starts, list) or len(starts) != manifest.get("players") or len(starts) < 2:
        errors.append("map: liczba startów musi równać się liczbie graczy")
        starts = starts if isinstance(starts, list) else []
    seen = set()
    for start in starts:
        if not isinstance(start, dict):
            errors.append("map: zły start")
            continue
        tile = _cell(game_map, start.get("x"), start.get("y"), errors, f"start {start.get('id')}")
        if tile is not None and tile not in WALK:
            errors.append(f"start {start.get('id')} nie stoi na przejściu")
        key = (start.get("x"), start.get("y"))
        if key in seen:
            errors.append("dwa starty na jednej komórce")
        seen.add(key)


def _check_schema1(folder, manifest, game_map, logic, files, errors):
    extra_map = set(game_map) - {"schema", "width", "height", "tiles", "starts", "mines", "placements"}
    if extra_map:
        errors.append(f"map schema 1: nieznane pola {sorted(extra_map)}")
    if game_map.get("schema") != 1:
        errors.append("map.schema musi być 1 dla paczki schema 1")
    mines = game_map.get("mines")
    if not isinstance(mines, list) or not mines:
        errors.append("map schema 1 wymaga kopalń")
        mines = []
    mine_cells = {(item.get("x"), item.get("y")) for item in mines if isinstance(item, dict)}
    for mine in mines:
        tile = _cell(game_map, mine.get("x"), mine.get("y"), errors, "kopalnia")
        if tile is not None and tile != "m":
            errors.append("kopalnia nie stoi na znaku m")
    halls = {item.get("start") for item in game_map.get("placements", []) if isinstance(item, dict) and item.get("unit") == "town-hall"}
    starts = {item.get("id") for item in game_map.get("starts", []) if isinstance(item, dict)}
    if halls != starts:
        errors.append("każdy start musi mieć ratusz")
    for place in game_map.get("placements", []):
        if not isinstance(place, dict):
            errors.append("złe placement")
            continue
        unit = place.get("unit")
        if unit not in SCHEMA1_UNITS:
            errors.append(f"nieznana jednostka {unit}")
        tile = _cell(game_map, place.get("x"), place.get("y"), errors, str(unit))
        if unit == "gold-mine":
            if (place.get("x"), place.get("y")) not in mine_cells:
                errors.append("jednostka kopalni nie pokrywa się z kopalnią")
        elif tile is not None and tile not in WALK:
            errors.append(f"{unit} nie stoi na przejściu")
    if not _require_keys(logic, ["schema", "verbs", "units", "win"], "logic", errors):
        return
    extra_logic = set(logic) - {"schema", "verbs", "units", "win"}
    if extra_logic:
        errors.append(f"logic schema 1: nieznane pola {sorted(extra_logic)}")
    if logic.get("schema") != 1:
        errors.append("logic.schema musi być 1 dla paczki schema 1")
    if logic.get("verbs") != SCHEMA1_VERBS or logic.get("win") != "eliminate-starts":
        errors.append("logika schema 1 musi być zamkniętym zbiorem strategii")
    if any(unit not in SCHEMA1_UNITS for unit in logic.get("units", [])):
        errors.append("logika wskazuje jednostkę spoza katalogu")
    names = {rel for rel, _ in files}
    if "catalog.json" in names or "paths.json" in names or any(rel.startswith("textures/") for rel in names):
        errors.append("paczka schema 1 nie może nieść catalog, paths ani textures")


def _check_number(value, minimum, maximum, label, errors, integer=False):
    ok = _is_int(value) if integer else _is_number(value)
    if not ok or value < minimum or value > maximum:
        errors.append(f"{label} poza budżetem")
        return False
    return True


def _catalog_entries(catalog, errors):
    entries = []
    ids = set()
    for group in ("units", "buildings"):
        items = catalog.get(group)
        if not isinstance(items, list) or not items:
            errors.append(f"catalog.{group} musi być niepustą listą")
            continue
        # Ten towers with a tree of three upgrades each take 41 places.
        if len(items) > 48:
            errors.append(f"catalog.{group} przekracza limit typów")
        for item in items:
            if not isinstance(item, dict):
                errors.append(f"catalog.{group}: zły wpis")
                continue
            item_id = item.get("id")
            if not isinstance(item_id, str) or not ID_RE.match(item_id):
                errors.append(f"catalog.{group}: złe id")
                continue
            if item_id in ids:
                errors.append(f"powtórzone id katalogu {item_id}")
            ids.add(item_id)
            entries.append(item)
            required = [
                "id", "label", "role", "texture", "hp", "damage", "range", "attackPeriod",
                "mobile", "canAttack", "ranged", "size", "life", "cost", "spawn",
                "spawnPeriod", "buildTime", "projectileSpeed", "bounty",
            ]
            _require_keys(item, required, f"catalog {item_id}", errors)
            extra_item = set(item) - set(required) - {
                "lumber", "income", "air", "upgradeTo", "upgrades", "model", "model2",
                "walkSheet", "walkFrames", "attackSheet", "attackFrames",
                "mineSheet", "mineFrames", "idleSheet", "idleFrames", "workSheet", "workFrames",
                "race", "trains", "trainTime", "supply",
                "builderTexture", "builderWalkSheet", "builderWalkFrames",
                "builderAttackSheet", "builderAttackFrames",
                "attackType", "armorType",
            }
            if extra_item:
                errors.append(f"{item_id}: nieznane pola {sorted(extra_item)}")
            if item.get("role") not in CATALOG_ROLES:
                errors.append(f"{item_id}: nieznana rola")
            if not isinstance(item.get("texture"), str) or not TEXTURE_RE.match(item.get("texture", "")):
                errors.append(f"{item_id}: zła tekstura")
            _check_number(item.get("hp"), 0, 10000, f"{item_id}.hp", errors, integer=True)
            _check_number(item.get("cost"), 0, 10000, f"{item_id}.cost", errors, integer=True)
            if "lumber" in item:
                _check_number(item.get("lumber"), 0, 10000, f"{item_id}.lumber", errors, integer=True)
            _check_number(item.get("bounty"), 0, 1000, f"{item_id}.bounty", errors, integer=True)
            if "income" in item:
                _check_number(item.get("income"), 0, 1000, f"{item_id}.income", errors)
            _check_number(item.get("spawnPeriod"), 0, 600, f"{item_id}.spawnPeriod", errors)
            _check_number(item.get("damage"), 0, 1000, f"{item_id}.damage", errors)
            if item.get("spawn") not in ("", None) and (not isinstance(item.get("spawn"), str) or not ID_RE.match(item.get("spawn", ""))):
                errors.append(f"{item_id}: zły spawn")
            if "upgradeTo" in item and (not isinstance(item.get("upgradeTo"), str) or not ID_RE.match(item["upgradeTo"])):
                errors.append(f"{item_id}: zły upgradeTo")
            if "upgrades" in item:
                upgrades = item["upgrades"]
                if not isinstance(upgrades, list) or not 1 <= len(upgrades) <= 3 or any(not isinstance(one, str) or not ID_RE.match(one) for one in upgrades):
                    errors.append(f"{item_id}: złe upgrades")
            if "race" in item and item.get("race") not in ("", None) and (not isinstance(item.get("race"), str) or not ID_RE.match(item.get("race", ""))):
                errors.append(f"{item_id}: zła rasa")
            if "trains" in item:
                trains = item.get("trains")
                if not isinstance(trains, list) or any(not isinstance(unit, str) or not ID_RE.match(unit) for unit in trains):
                    errors.append(f"{item_id}: zły trains")
            if "trainTime" in item:
                _check_number(item.get("trainTime"), 0, 120, f"{item_id}.trainTime", errors)
            if "supply" in item:
                _check_number(item.get("supply"), 0, 100, f"{item_id}.supply", errors, integer=True)
            if "builderTexture" in item and (not isinstance(item.get("builderTexture"), str) or not TEXTURE_RE.match(item.get("builderTexture", ""))):
                errors.append(f"{item_id}: zły builderTexture")
            if "attackType" in item and item.get("attackType") not in ATTACK_TYPES:
                errors.append(f"{item_id}: nieznany typ ataku")
            if "armorType" in item and item.get("armorType") not in ARMOR_TYPES:
                errors.append(f"{item_id}: nieznany typ pancerza")
            for sheet_key, frames_key in CATALOG_SHEETS:
                if sheet_key in item and (not isinstance(item.get(sheet_key), str) or not TEXTURE_RE.match(item.get(sheet_key, ""))):
                    errors.append(f"{item_id}: zły {sheet_key}")
                if frames_key in item:
                    _check_number(item.get(frames_key), 1, 16, f"{item_id}.{frames_key}", errors, integer=True)
            for model_key in ("model", "model2"):
                if model_key in item and (not isinstance(item.get(model_key), str) or not MODEL_RE.match(item.get(model_key, ""))):
                    errors.append(f"{item_id}: zły {model_key}")
    return entries, ids


def _moba_list(value):
    """The objects of a list. A wrong shape gives an empty list, and the caller reports what is missing."""
    return [item for item in value if isinstance(item, dict)] if isinstance(value, list) else []


def _check_script_file(logic, file_map, api, errors):
    data = file_map.get(SCRIPT_FILE)
    if logic.get("script") != SCRIPT_FILE or data is None:
        errors.append(f"logic.script wymaga pliku {SCRIPT_FILE}")
    else:
        if not 1 <= len(data) <= SCRIPT_BYTES:
            errors.append(f"{SCRIPT_FILE} musi mieć od 1 bajta do 256 KB")
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            errors.append(f"{SCRIPT_FILE} musi być tekstem UTF-8")
        else:
            if any(letter < " " and letter not in "\n\t" for letter in text):
                errors.append(f"{SCRIPT_FILE} musi być zwykłym tekstem z końcami linii LF")
            if SECRET_RE.search(text):
                errors.append(f"{SCRIPT_FILE}: wygląda na klucz API albo sekret")
    if not _is_int(logic.get("scriptApi")) or not 1 <= logic["scriptApi"] <= api:
        errors.append("logic.scriptApi: nieznana wersja funkcji skryptu")


def _check_script(game_map, logic, by_id, spot, file_map, errors):
    """The script runs only in the closed engine of the client. Here it has to be plain text of a sensible size."""
    _check_roads(game_map, 0, spot, errors)
    points = _moba_list(game_map.get("points"))
    names = {str(point.get("id")) for point in points}
    if len(points) > 64 or len(names) != len(points) or any(not ID_RE.match(name) for name in names):
        errors.append("map.points: najwyżej 64 punkty, każdy z innym id")
    for point in points:
        spot(point, "map.points")
    _check_script_file(logic, file_map, SCRIPT_API, errors)
    fields = _moba_list(game_map.get("fields"))
    if "overseer" in logic and not isinstance(logic["overseer"], bool):
        errors.append("logic.overseer musi być true albo false")
    if "startWood" in logic:
        _check_number(logic["startWood"], 0, 1000000, "logic.startWood", errors, integer=True)
    if not 1 <= len(fields) <= 8 if logic.get("overseer") is True else fields:
        errors.append("map.fields: od 1 do 8 pól budowy, tylko w grze bez bohaterów")
    for field in fields:
        x, y, w, h, team, player = (field.get(key) for key in ("x", "y", "w", "h", "team", "player"))
        whole = all(_is_int(value) and value >= 0 for value in (x, y, w, h, team, player))
        if not whole or team not in (1, 2) or player > len(_moba_list(game_map.get("starts"))) or w < 1 or h < 1 or x + w > game_map.get("width", 0) or y + h > game_map.get("height", 0):
            errors.append("map.fields: złe pole budowy")
    # An older client does not know these and would show an empty map.
    if ("theme" in game_map or fields or "overseer" in logic or "startWood" in logic) and _is_int(logic.get("scriptApi")) and logic["scriptApi"] < 3:
        errors.append("logic.scriptApi: własny teren i gra bez bohaterów wymagają wersji 3")
    if "panel" in logic and logic["panel"] not in SCRIPT_PANELS:
        errors.append("logic.panel: nieznany panel")
    if "laneRules" in logic and not isinstance(logic["laneRules"], bool):
        errors.append("logic.laneRules musi być true albo false")
    # One lane goes from the base of one team to the base of the other.
    if logic.get("laneRules") is True and (logic.get("overseer") is True or not _moba_list(game_map.get("roads")) or all(start.get("team") != 2 for start in _moba_list(game_map.get("starts")))):
        errors.append("logic.laneRules: wymaga dwóch drużyn z bohaterami i drogi")
    if ("panel" in logic or "laneRules" in logic) and _is_int(logic.get("scriptApi")) and logic["scriptApi"] < 4:
        errors.append("logic.scriptApi: panel i laneRules wymagają wersji 4")
    # A tower of one of several lanes. An older client would put all towers in one row.
    lanes = [place["road"] for place in _moba_list(game_map.get("structures")) if "road" in place]
    if lanes:
        if any(not _is_int(road) or not 1 <= road <= len(_moba_list(game_map.get("roads"))) for road in lanes):
            errors.append("map.structures: road wskazuje nieznaną drogę")
        if logic.get("laneRules") is not True:
            errors.append("map.structures: road działa tylko z laneRules")
        if _is_int(logic.get("scriptApi")) and logic["scriptApi"] < 5:
            errors.append("logic.scriptApi: kilka ścieżek wymaga wersji 5")
    for uid in SCRIPT_HEROES[:2 if game_map.get("id") in TWO_HERO_MAPS else 4]:
        if by_id.get(uid, {}).get("role") != "hero":
            errors.append(f"mode script wymaga bohatera {uid}")


def _check_roads(game_map, least, spot, errors):
    roads = _moba_list(game_map.get("roads"))
    if not least <= len(roads) <= 8:
        errors.append(f"map.roads musi mieć od {least} do 8 dróg")
    for road in roads:
        points = _moba_list(road.get("points"))
        if not ID_RE.match(str(road.get("id"))) or len(points) < 2:
            errors.append("map.roads: droga wymaga id i co najmniej dwóch punktów")
        for point in points:
            spot(point, "map.roads")
    return roads


def _check_siege(game_map, logic, by_id, spot, errors):
    roads = _check_roads(game_map, 1, spot, errors)
    waves = _moba_list(logic.get("waves"))
    if not 1 <= len(waves) <= 60:
        errors.append("logic.waves musi mieć od 1 do 60 fal")
    for number, wave in enumerate(waves, 1):
        groups = _moba_list(wave.get("groups"))
        if not groups:
            errors.append(f"fala {number} jest pusta")
        for group in groups:
            if by_id.get(group.get("id"), {}).get("role") not in ("melee", "ranged", "boss"):
                errors.append(f"fala {number}: nieznany atakujący {group.get('id')}")
            if group.get("road") and all(road.get("id") != group.get("road") for road in roads):
                errors.append(f"fala {number}: nieznana droga {group.get('road')}")
            _check_number(group.get("count"), 1, 60, f"fala {number}.count", errors, integer=True)


def _check_moba(mode, game_map, logic, catalog, paths, file_map, errors):
    """A MOBA pack keeps heroes, skills, and items in its own fields, so it has its own checks.
    A siege is the same with one team, one nexus, and roads and waves in place of the lane."""
    script = mode == "script"
    # One team against what comes by the roads.
    siege = mode == "siege" or script
    numbers = SCRIPT_NUMBERS if script else SIEGE_NUMBERS if siege else MOBA_NUMBERS
    if game_map.get("schema") != 2 or logic.get("schema") != 2 or catalog.get("schema") != 2:
        errors.append(f"mode {mode} wymaga schema 2 w map, logic i catalog")
    if not isinstance(paths, dict) or not isinstance(paths.get("paths"), list):
        errors.append("paths.json musi mieć listę paths")
    for label, data, known in (
        ("map", game_map, {"schema", "id", "name", "width", "height", "tiles", "starts", "placements", "structures", "roads" if siege else "lane", *(("points", "fields", "theme") if script else ()), "props", "ground", "groundColumns", "groundParts"}),
        ("catalog", catalog, {"schema", "id", "displayName", "units", "buildings", "decorations"}),
        ("logic", logic, {"schema", "mode", "verbs", "win", "items", *(("script", "overseer", "startWood", "panel", "laneRules") if script else ("waves",) if siege else ()), *numbers}),
    ):
        extra = set(data) - known
        if extra:
            errors.append(f"{label} {mode}: nieznane pola {sorted(extra)}")

    listed = {item.get("texture") for item in _moba_list(catalog.get("decorations"))}
    for texture in sorted(str(item) for item in listed):
        data = file_map.get(texture)
        size = png_size(data) if data is not None else None
        if not TEXTURE_RE.match(texture) or size is None:
            errors.append(f"brak tekstury {texture} albo nie jest PNG")
        elif max(size) > MAX_SPRITE_SIDE:
            errors.append(f"{texture} przekracza {MAX_SPRITE_SIDE} px")

    def picture(value, label, own=False):
        # A client downloads only the textures that the catalog names, so a hidden one would be missing in a match.
        if value not in listed and not (own and isinstance(value, str) and png_size(file_map.get(value, b""))):
            errors.append(f"{label}: tekstury nie ma w catalog.decorations")

    by_id = {}
    for group in ("units", "buildings"):
        items = _moba_list(catalog.get(group))
        if not 1 <= len(items) <= 32:
            errors.append(f"catalog.{group} musi mieć od 1 do 32 typów")
        for item in items:
            item_id = str(item.get("id"))
            if not ID_RE.match(item_id) or item_id in by_id:
                errors.append(f"catalog.{group}: złe albo powtórzone id {item_id}")
            by_id[item_id] = item
            if item.get("role") not in MOBA_ROLES:
                errors.append(f"{item_id}: nieznana rola")
            model = str(item.get("model"))
            if not MODEL_RE.match(model) or file_map.get(model, b"")[:4] != b"glTF":
                errors.append(f"{item_id}: brak modelu GLB")
            for key, value in item.items():
                if _is_number(value) and (not _is_int(value) or not 0 <= value <= 1000000):
                    errors.append(f"{item_id}.{key} poza budżetem")
            _check_number(item.get("height"), 1, 20000, f"{item_id}.height", errors, integer=True)
            if group == "units":
                _check_number(item.get("hp"), 1, 100000, f"{item_id}.hp", errors, integer=True)
                _check_number(item.get("radius"), 1, 10000, f"{item_id}.radius", errors, integer=True)
                _check_number(item.get("attackMs"), 100, 60000, f"{item_id}.attackMs", errors, integer=True)
    heroes = [item for item in by_id.values() if item.get("role") == "hero"]
    minions = sum(item.get("role") in ("melee", "ranged") for item in by_id.values())
    if len(heroes) < 2 or (minions == 0 if siege else minions != 4):
        errors.append(f"mode {mode} wymaga dwóch bohaterów i atakujących" if siege else "mode moba wymaga dwóch bohaterów i czterech rodzajów stworów")
    for boss in (item for item in by_id.values() if item.get("role") == "boss"):
        for skill in _moba_list(boss.get("skills")):
            if skill.get("kind") not in MOBA_SKILLS:
                errors.append(f"{boss.get('id')}: {skill.get('name')}: nieznany rodzaj umiejętności")
            if skill.get("kind") == "summon" and skill.get("summon") not in by_id:
                errors.append(f"{boss.get('id')}: {skill.get('name')}: przyzwanie wskazuje nieznane id")
    for hero in heroes:
        hero_id = hero.get("id")
        picture(hero.get("texture"), str(hero_id), own=True)
        passive = hero.get("passive") if isinstance(hero.get("passive"), dict) else {}
        if passive.get("kind") not in MOBA_PASSIVES:
            errors.append(f"{hero_id}: nieznana umiejętność stała")
        picture(passive.get("texture"), f"{hero_id}.passive")
        skills = _moba_list(hero.get("skills"))
        if len(skills) != 4:
            errors.append(f"{hero_id}: bohater wymaga czterech umiejętności")
        for skill in skills:
            label = f"{hero_id}: {skill.get('name')}"
            if skill.get("kind") not in MOBA_SKILLS:
                errors.append(f"{label}: nieznany rodzaj umiejętności")
            if skill.get("kind") == "summon" and skill.get("summon") not in by_id:
                errors.append(f"{label}: przyzwanie wskazuje nieznane id")
            picture(skill.get("texture"), label)
            for field in ("mana", "cooldownMs"):
                values = skill.get(field)
                if not isinstance(values, list) or not values or any(not _is_int(value) or not 0 <= value <= 600000 for value in values):
                    errors.append(f"{label}: złe {field}")

    limit_x, limit_y = (game_map.get("width") or 0) * 1000, (game_map.get("height") or 0) * 1000

    def spot(point, label):
        x, y = point.get("px"), point.get("py")
        if not _is_int(x) or not _is_int(y) or not 0 <= x <= limit_x or not 0 <= y <= limit_y:
            errors.append(f"{label}: punkt poza mapą")

    if game_map.get("placements"):
        errors.append(f"mode {mode} używa structures zamiast placements")
    starts = _moba_list(game_map.get("starts"))
    # Only a script may put players against each other.
    versus = script and any(start.get("team") == 2 for start in starts)
    if versus:
        if not _even_teams(starts) or len(starts) > 8:
            errors.append("mode script z dwiema drużynami wymaga tylu samo startów dla obu, razem najwyżej 8")
    elif siege:
        if not 1 <= len(starts) <= 8 or any(start.get("team") != 1 for start in starts):
            errors.append(f"mode {mode} wymaga od 1 do 8 startów jednej drużyny")
    elif not _even_teams(starts):
        errors.append("mode moba wymaga tylu samo startów dla drużyny 1 i 2")
    structures = _moba_list(game_map.get("structures"))
    for place in structures:
        spot(place, str(place.get("id")))
        if by_id.get(place.get("id"), {}).get("role") not in ("tower", "nexus") or place.get("team") not in (1, 2):
            errors.append(f"map.structures: zły budynek {place.get('id')}")
    if siege and not versus and any(place.get("team") != 1 for place in structures):
        errors.append(f"map.structures: w {mode} wszystkie budynki są drużyny 1")
    nexuses = [place.get("team") for place in structures if by_id.get(place.get("id"), {}).get("role") == "nexus"]
    if versus:
        if sorted(str(team) for team in nexuses) not in ([], ["1", "2"]):
            errors.append("mode script z dwiema drużynami wymaga nexusa dla obu albo dla żadnej")
    elif script and len(nexuses) > 1:
        errors.append("mode script pozwala na jeden nexus")
    for team in () if script else (1,) if siege else (1, 2):
        roles = [by_id.get(place.get("id"), {}).get("role") for place in structures if place.get("team") == team]
        if roles.count("nexus") != 1 or roles[-1] != "nexus" or "tower" not in roles:
            errors.append(f"drużyna {team} wymaga wież i jednego nexusa na końcu listy")
    lane = _moba_list(game_map.get("lane"))
    if not siege and len(lane) < 2:
        errors.append("map.lane wymaga co najmniej dwóch punktów")
    for point in lane:
        spot(point, "map.lane")
    if script:
        _check_script(game_map, logic, by_id, spot, file_map, errors)
    elif siege:
        _check_siege(game_map, logic, by_id, spot, errors)
    props = _moba_list(game_map.get("props"))
    if len(props) > 400:
        errors.append("map.props przekracza 400 ozdób")
    for place in props:
        spot(place, str(place.get("id")))
        if by_id.get(place.get("id"), {}).get("role") != "prop":
            errors.append(f"map.props wskazuje nieznane id {place.get('id')}")
    parts = game_map.get("groundParts") if isinstance(game_map.get("groundParts"), list) else []
    columns = game_map.get("groundColumns")
    if script and "theme" in game_map and "ground" not in game_map and "groundParts" not in game_map:
        if game_map["theme"] not in SCRIPT_THEMES:
            errors.append("map.theme: nieznany wygląd terenu")
    else:
        if not parts or not _is_int(columns) or columns < 1 or len(parts) % columns:
            errors.append("map.groundParts musi wypełniać całe rzędy")
        for texture in [game_map.get("ground"), *parts]:
            picture(texture, "map.ground")

    if logic.get("mode") != mode or logic.get("win") != ("script" if script else "survive-siege" if siege else "destroy-nexus") or logic.get("verbs") != MOBA_VERBS:
        errors.append(f"logic {mode} musi mieć znany tryb, warunek wygranej i czasowniki")
    for field in numbers:
        _check_number(logic.get(field), 1 if field in MOBA_POSITIVE else 0, 1000000, f"logic.{field}", errors, integer=True)
    items = _moba_list(logic.get("items"))
    if not 1 <= len(items) <= 24:
        errors.append("logic.items musi mieć od 1 do 24 przedmiotów")
    for item in items:
        if not ID_RE.match(str(item.get("id"))):
            errors.append("logic.items: złe id")
        _check_number(item.get("cost"), 1, 100000, f"{item.get('id')}.cost", errors, integer=True)
        picture(item.get("texture"), str(item.get("id")))
    _check_recipes(items, logic, script, errors)
    preview = file_map.get("preview.png")
    if preview is None or png_size(preview) is None:
        errors.append("preview.png musi być PNG")


def _check_recipes(items, logic, script, errors):
    """What the items give, and the parts they are made of. A part stands earlier in the list, so there are no circles."""
    costs = {}
    newer = False
    for item in items:
        name = str(item.get("id"))
        for field in ITEM_NUMBERS:
            if field in item:
                _check_number(item[field], 0, ITEM_LIMITS.get(field, 100000), f"{name}.{field}", errors, integer=True)
        parts = item.get("parts", [])
        newer = newer or bool(parts) or bool(item.get("haste")) or bool(item.get("manaRegen"))
        if name in costs:
            errors.append(f"{name}: id przedmiotu się powtarza")
        if not isinstance(parts, list) or len(parts) > 4 or not all(isinstance(part, str) and part in costs for part in parts):
            errors.append(f"{name}.parts: najwyżej 4 id wcześniejszych przedmiotów")
        elif _is_int(item.get("cost")) and sum(costs[part] for part in parts) > item["cost"]:
            errors.append(f"{name}.cost: części kosztują więcej niż przedmiot")
        costs[name] = item["cost"] if _is_int(item.get("cost")) else 0
    if newer and not (script and _is_int(logic.get("scriptApi")) and logic["scriptApi"] >= 6):
        errors.append("logic.scriptApi: przedmioty z części wymagają wersji 6")


def _check_schema2(folder, manifest, game_map, logic, catalog, paths, files, errors):
    file_map = {rel: data for rel, data in files}
    if "catalog.json" not in file_map:
        errors.append("paczka schema 2 wymaga catalog.json")
    if "paths.json" not in file_map:
        errors.append("paczka schema 2 wymaga paths.json")
    if catalog is None:
        return
    if manifest.get("mode") in ("moba", "siege", "script"):
        _check_moba(manifest["mode"], game_map, logic, catalog, paths, file_map, errors)
        return
    if game_map.get("schema") != 2:
        errors.append("map.schema musi być 2 dla paczki schema 2")
    extra_map = set(game_map) - {"schema", "width", "height", "tiles", "starts", "mines", "placements", "buildZones", "lanes", "paths", "waveSpawns"}
    if extra_map:
        errors.append(f"map schema 2: nieznane pola {sorted(extra_map)}")
    for spawn in game_map.get("waveSpawns") or []:
        if not isinstance(spawn, dict):
            errors.append("map.waveSpawns: zły spawn")
            continue
        _cell(game_map, spawn.get("x"), spawn.get("y"), errors, "waveSpawn")
    for lane in game_map.get("paths") or []:
        if not isinstance(lane, dict):
            errors.append("map.paths: zła linia")
            continue
        points = lane.get("tiles") or lane.get("points") or []
        if not isinstance(points, list) or len(points) < 2:
            errors.append(f"map.paths {lane.get('id')}: za mało punktów")
            continue
        for point in points:
            if isinstance(point, dict):
                _cell(game_map, point.get("x"), point.get("y"), errors, f"map path {lane.get('id')}")
    zones = game_map.get("buildZones")
    if not isinstance(zones, list) or len(zones) < 2:
        errors.append("schema 2 wymaga stref budowy")
        zones = []
    teams = {start.get("team") for start in game_map.get("starts", []) if isinstance(start, dict)}
    zone_teams = set()
    walkable = False
    for zone in zones:
        if not isinstance(zone, dict):
            errors.append("zła strefa budowy")
            continue
        zone_teams.add(zone.get("team"))
        x, y = zone.get("x"), zone.get("y")
        width, height = zone.get("width"), zone.get("height")
        if not all(_is_int(value) for value in (x, y, width, height)):
            errors.append("strefa budowy ma złe wymiary")
            continue
        for yy in range(y, y + height):
            for xx in range(x, x + width):
                tile = _cell(game_map, xx, yy, errors, "strefa budowy")
                if tile in WALK:
                    walkable = True
    if teams - zone_teams:
        errors.append("każda drużyna musi mieć strefę budowy")
    if zones and not walkable:
        errors.append("strefy budowy nie mają pola na budynek")
    spawn_tiles = any(tile in WALK for row in game_map.get("tiles", []) if isinstance(row, str) for tile in row)
    if not spawn_tiles:
        errors.append("mapa nie ma pola na spawn")
    mines = game_map.get("mines") or []
    mine_cells = {(item.get("x"), item.get("y")) for item in mines if isinstance(item, dict)}
    for mine in mines:
        tile = _cell(game_map, mine.get("x"), mine.get("y"), errors, "kopalnia")
        if tile is not None and tile != "m":
            errors.append("kopalnia nie stoi na znaku m")

    if catalog.get("schema") != 2:
        errors.append("catalog.schema musi być 2")
    extra_catalog = set(catalog) - {"schema", "id", "displayName", "units", "buildings", "economy", "shop", "movement", "decorations", "races"}
    if extra_catalog:
        errors.append(f"catalog: nieznane pola {sorted(extra_catalog)}")
    entries, ids = _catalog_entries(catalog, errors)
    by_id = {item.get("id"): item for item in entries}
    decorations = catalog.get("decorations") or []
    if decorations and not isinstance(decorations, list):
        errors.append("catalog.decorations musi być listą")
        decorations = []
    for decor in decorations:
        if not isinstance(decor, dict) or not isinstance(decor.get("texture"), str) or not TEXTURE_RE.match(decor.get("texture", "")):
            errors.append("catalog.decorations ma złą teksturę")

    for place in game_map.get("placements", []):
        if not isinstance(place, dict):
            errors.append("złe placement")
            continue
        unit = place.get("unit")
        if unit not in ids:
            errors.append(f"mapa wskazuje nieznane id {unit}")
        tile = _cell(game_map, place.get("x"), place.get("y"), errors, str(unit))
        if unit == "gold-mine" or (unit in by_id and by_id[unit].get("role") == "resource"):
            if mine_cells and (place.get("x"), place.get("y")) not in mine_cells:
                errors.append("jednostka kopalni nie pokrywa się z kopalnią")
        elif tile is not None and tile not in WALK:
            errors.append(f"{unit} nie stoi na przejściu")

    if paths is None:
        errors.append("paczka schema 2 wymaga paths.json")
    else:
        if paths.get("schema") not in (1, 2) or not isinstance(paths.get("paths"), list):
            errors.append("paths.json musi mieć schema 1 albo 2 i listę paths")
        extra_paths = set(paths) - {"schema", "paths"}
        if extra_paths:
            errors.append(f"paths: nieznane pola {sorted(extra_paths)}")
        for path in paths.get("paths") or []:
            if not isinstance(path, dict):
                errors.append("paths: zła linia")
                continue
            points = path.get("points") or path.get("tiles") or []
            if not isinstance(points, list) or (points and len(points) < 2):
                errors.append(f"path {path.get('id')}: za mało punktów")
                continue
            for point in points:
                if isinstance(point, dict):
                    _cell(game_map, point.get("x"), point.get("y"), errors, f"path {path.get('id')}")

    if logic.get("schema") != 2:
        errors.append("logic.schema musi być 2 dla paczki schema 2")
    mode = manifest.get("mode")
    if logic.get("mode") != mode:
        errors.append("logic.mode musi zgadzać się z manifest.mode")
    # The script brings the waves, the lives, and the end. What the engine needs stays in logic.json as in a map without it.
    scripted = mode in MATCH_MODES and ("script" in logic or "scriptApi" in logic or SCRIPT_FILE in file_map)
    if scripted:
        _check_script_file(logic, file_map, MATCH_SCRIPT_API, errors)
        logic = {key: value for key, value in logic.items() if key not in ("script", "scriptApi")}
    if mode == "two-camps":
        _check_two_camps_logic(logic, game_map, ids, by_id, errors)
    elif mode == "tower-defense":
        _check_tower_defense_logic(logic, game_map, ids, by_id, errors, scripted)
    elif mode == "rts":
        _check_rts_logic(logic, game_map, ids, by_id, catalog, errors)

    textures_needed = []
    models_needed = []
    for item in entries:
        texture = item.get("texture")
        if isinstance(texture, str):
            textures_needed.append(texture)
        for sheet_key, _frames_key in CATALOG_SHEETS:
            sheet = item.get(sheet_key)
            if isinstance(sheet, str):
                textures_needed.append(sheet)
        builder_texture = item.get("builderTexture")
        if isinstance(builder_texture, str):
            textures_needed.append(builder_texture)
        for model_key in ("model", "model2"):
            model = item.get(model_key)
            if isinstance(model, str):
                models_needed.append(model)
    for decor in catalog.get("decorations") or []:
        if isinstance(decor, dict) and isinstance(decor.get("texture"), str):
            textures_needed.append(decor["texture"])
    shop = catalog.get("shop") if isinstance(catalog.get("shop"), dict) else {}
    if isinstance(shop.get("wandTexture"), str):
        textures_needed.append(shop["wandTexture"])
    for item in logic.get("shop") or []:
        if isinstance(item, dict) and isinstance(item.get("texture"), str):
            textures_needed.append(item["texture"])
            if item.get("id") and not ID_RE.match(str(item.get("id"))):
                errors.append("shop: złe id")
    for texture in textures_needed:
        data = file_map.get(texture)
        if data is None:
            errors.append(f"brak tekstury {texture}")
            continue
        size = png_size(data)
        if size is None:
            errors.append(f"{texture} nie jest PNG")
            continue
        if max(size) > MAX_SPRITE_SIDE:
            errors.append(f"{texture} przekracza {MAX_SPRITE_SIDE} px")
    for model in models_needed:
        if model not in file_map:
            errors.append(f"brak modelu {model}")
        elif file_map[model][:4] != b"glTF":
            errors.append(f"{model} nie jest GLB")
    preview = file_map.get("preview.png")
    if preview is None or png_size(preview) is None:
        errors.append("preview.png musi być PNG")

    for item in entries:
        spawn = item.get("spawn")
        if spawn and spawn not in ids:
            errors.append(f"{item.get('id')}: spawn wskazuje nieznane id {spawn}")
        upgrade = item.get("upgradeTo")
        if upgrade and upgrade not in ids:
            errors.append(f"{item.get('id')}: upgradeTo wskazuje nieznane id {upgrade}")
        for trained in item.get("trains") or []:
            if trained not in ids:
                errors.append(f"{item.get('id')}: trains wskazuje nieznane id {trained}")


def _check_two_camps_logic(logic, game_map, ids, by_id, errors):
    required = ["schema", "mode", "verbs", "win", "life", "builders", "producers", "economy", "sell", "bounty", "build", "shop", "builder", "march", "mines"]
    if not _require_keys(logic, required, "logic", errors):
        return
    extra = set(logic) - set(required) - {"modes"}
    if extra:
        errors.append(f"logic schema 2: nieznane pola {sorted(extra)}")
    verbs = logic.get("verbs")
    if not isinstance(verbs, list):
        errors.append("logic.verbs musi być listą")
        verbs = []
    verbs = _without_upgrades(verbs, by_id, errors)
    unknown = [verb for verb in verbs if verb not in TWO_CAMPS_VERBS]
    if unknown:
        errors.append(f"nieznany czasownik {unknown[0]}")
    if sorted(verbs) != sorted(TWO_CAMPS_VERBS) or len(verbs) != len(TWO_CAMPS_VERBS):
        errors.append("logic two-camps musi włączać znany zamknięty zbiór czasowników")
    if logic.get("win") not in KNOWN_WINS:
        errors.append("nieznana reguła wygranej")
    for field in ("life", "builders", "producers"):
        values = logic.get(field)
        if not isinstance(values, list) or not values:
            errors.append(f"logic.{field} musi być niepustą listą")
            continue
        for item_id in values:
            if item_id not in ids:
                errors.append(f"logic.{field} wskazuje nieznane id {item_id}")
    starts = game_map.get("starts") or []
    if not _even_teams(starts):
        errors.append("mode two-camps wymaga tylu samo startów dla drużyny 1 i 2")
    placements = [item for item in game_map.get("placements", []) if isinstance(item, dict)]
    life_ids = set(logic.get("life") or [])
    builder_ids = set(logic.get("builders") or [])
    producer_ids = set(logic.get("producers") or [])
    for start in starts:
        start_id = start.get("id")
        here = [item for item in placements if item.get("start") == start_id or (item.get("x") == start.get("x") and item.get("y") == start.get("y"))]
        units_here = {item.get("unit") for item in placements if item.get("start") == start_id}
        if not (units_here & life_ids):
            errors.append(f"{start_id}: brak budynku życia")
        if not (units_here & builder_ids):
            errors.append(f"{start_id}: brak budowniczego")
    if not any(item.get("id") in producer_ids or item.get("role") == "production" for item in by_id.values()):
        errors.append("mode two-camps wymaga co najmniej jednego producenta")
    if not producer_ids:
        errors.append("mode two-camps wymaga co najmniej jednego producenta")
    economy = logic.get("economy") or {}
    _check_number(economy.get("startingGold"), 0, 10000, "economy.startingGold", errors, integer=True)
    _check_number(economy.get("startingLumber"), 0, 10000, "economy.startingLumber", errors, integer=True)
    _check_number(economy.get("baseIncome"), 0, 1000, "economy.baseIncome", errors)
    _check_number(economy.get("baseLumber"), 0, 1000, "economy.baseLumber", errors, integer=True)
    _check_number(economy.get("incomeInterval"), 0.1, 120, "economy.incomeInterval", errors)
    _check_number(economy.get("mineIncome"), 0, 1000, "economy.mineIncome", errors)
    _check_number(economy.get("recruitCost"), 0, 10000, "economy.recruitCost", errors, integer=True)
    _check_number(economy.get("mineCapacity"), 1, 8, "economy.mineCapacity", errors, integer=True)
    if economy.get("incomeModel") not in ("flat", "buildings", "base-and-buildings"):
        errors.append("nieznany model dochodu")
    sell = logic.get("sell") or {}
    _check_number(sell.get("goldRefund"), 0, 1, "sell.goldRefund", errors)
    _check_number(sell.get("lockSeconds"), 0, 60, "sell.lockSeconds", errors)
    build = logic.get("build") or {}
    if build.get("rule") != "own-zone":
        errors.append("nieznana reguła budowy")
    bounty = logic.get("bounty") or {}
    if not isinstance(bounty.get("enabled"), bool) or not isinstance(bounty.get("buildings"), bool):
        errors.append("bounty wymaga flag enabled i buildings")
    if not isinstance(logic.get("shop"), list):
        errors.append("logic.shop musi być listą")
    builder = logic.get("builder") or {}
    if builder.get("move") != "own-half":
        errors.append("nieznany ruch budowniczego")
    march = logic.get("march") or {}
    if march.get("rule") != "lanes":
        errors.append("nieznana reguła marszu")
    if not isinstance(march.get("tile"), str) or len(march.get("tile", "")) != 1 or march.get("tile") not in TILES:
        errors.append("march.tile musi być jednym znakiem terenu")
    _check_number(march.get("leaveRadius"), 0, 8, "march.leaveRadius", errors, integer=True)
    mines = logic.get("mines") or {}
    if mines.get("ownHalf") is not True:
        errors.append("mines.ownHalf musi być true")


def _check_mode_lists(logic, ids, errors):
    for field in ("life", "builders"):
        values = logic.get(field)
        if not isinstance(values, list) or not values:
            errors.append(f"logic.{field} musi być niepustą listą")
            continue
        for item_id in values:
            if item_id not in ids:
                errors.append(f"logic.{field} wskazuje nieznane id {item_id}")
    producers = logic.get("producers")
    if producers is None:
        errors.append("logic.producers musi być listą")
        return
    if not isinstance(producers, list):
        errors.append("logic.producers musi być listą")
        return
    for item_id in producers:
        if item_id not in ids:
            errors.append(f"logic.producers wskazuje nieznane id {item_id}")


def _check_start_life_and_builders(logic, game_map, errors, require_builders=True, shared_life=False):
    # With shared_life one building for the whole team is enough: in Tower Defense two players guard one portal.
    starts = game_map.get("starts") or []
    placements = [item for item in game_map.get("placements", []) if isinstance(item, dict)]
    life_ids = set(logic.get("life") or [])
    builder_ids = set(logic.get("builders") or [])
    for start in starts:
        start_id = start.get("id")
        units_here = {item.get("unit") for item in placements if item.get("start") == start_id}
        team = {other.get("id") for other in starts if other.get("team") == start.get("team")} if shared_life else {start_id}
        if not any(item.get("start") in team and item.get("unit") in life_ids for item in placements):
            errors.append(f"{start_id}: brak budynku życia")
        if require_builders and not (units_here & builder_ids):
            errors.append(f"{start_id}: brak budowniczego")


def _check_upgrades(by_id, errors):
    """A tree of towers, or of buildings that send soldiers: every upgrade has one building before it, the same size and a price. True when there is any."""
    before = {}
    for item_id, item in by_id.items():
        upgrades = item.get("upgrades")
        for one in upgrades if isinstance(upgrades, list) else []:
            other = by_id.get(one) if isinstance(one, str) else None
            if other is None:
                errors.append(f"{item_id}: upgrades wskazuje nieznane id {one}")
                continue
            if item.get("role") not in ("tower", "production") or other.get("role") != item.get("role"):
                errors.append(f"{item_id}: ulepszać można tylko wieżę w wieżę albo budynek z żołnierzami w taki sam")
            if one in before:
                errors.append(f"{one}: ulepszenie ma więcej niż jeden budynek przed sobą")
            if other.get("size") != item.get("size"):
                errors.append(f"{one}: ulepszenie musi mieć ten sam rozmiar")
            if not other.get("cost"):
                errors.append(f"{one}: ulepszenie musi kosztować")
            before[one] = item_id
    for one in before:
        steps = 0
        at = one
        while at in before and steps <= 3:
            at = before[at]
            steps += 1
        if steps > 3:
            errors.append(f"{one}: za dużo stopni ulepszeń")
    return bool(before)


def _without_upgrades(verbs, by_id, errors):
    """The verbs without the one for upgrades, which a map must have exactly when something can be upgraded."""
    if not _check_upgrades(by_id, errors):
        return verbs
    if UPGRADE_VERB not in verbs:
        errors.append("ulepszenia budynków wymagają czasownika upgrade")
    return [verb for verb in verbs if verb != UPGRADE_VERB] + [UPGRADE_VERB] * (verbs.count(UPGRADE_VERB) - 1)


def _check_tower_defense_logic(logic, game_map, ids, by_id, errors, scripted):
    required = ["schema", "mode", "verbs", "win", "life", "builders", "producers", "economy", "sell", "bounty", "build", "shop", "builder", "march", *(() if scripted else ("lives", "waves"))]
    if not _require_keys(logic, required, "logic", errors):
        return
    extra = set(logic) - set(required)
    if extra:
        errors.append(f"logic schema 2: nieznane pola {sorted(extra)}")
    verbs = logic.get("verbs")
    if not isinstance(verbs, list):
        errors.append("logic.verbs musi być listą")
        verbs = []
    verbs = _without_upgrades(verbs, by_id, errors)
    unknown = [verb for verb in verbs if verb not in TOWER_DEFENSE_VERBS]
    if unknown:
        errors.append(f"nieznany czasownik {unknown[0]}")
    if sorted(verbs) != sorted(TOWER_DEFENSE_VERBS) or len(verbs) != len(TOWER_DEFENSE_VERBS):
        errors.append("logic tower-defense musi włączać znany zamknięty zbiór czasowników")
    if logic.get("win") != "survive-waves":
        errors.append("nieznana reguła wygranej")
    _check_mode_lists(logic, ids, errors)
    starts = game_map.get("starts") or []
    if not _even_teams(starts):
        errors.append("mode tower-defense wymaga tylu samo startów dla drużyny 1 i 2")
    _check_start_life_and_builders(logic, game_map, errors, shared_life=True)
    if not any(item.get("role") == "tower" for item in by_id.values()):
        errors.append("mode tower-defense wymaga wieży")
    economy = logic.get("economy") or {}
    _check_number(economy.get("startingGold"), 0, 10000, "economy.startingGold", errors, integer=True)
    _check_number(economy.get("startingLumber"), 0, 10000, "economy.startingLumber", errors, integer=True)
    _check_number(economy.get("baseIncome"), 0, 1000, "economy.baseIncome", errors)
    _check_number(economy.get("baseLumber"), 0, 1000, "economy.baseLumber", errors, integer=True)
    _check_number(economy.get("incomeInterval"), 0.1, 120, "economy.incomeInterval", errors)
    if economy.get("incomeModel") not in ("flat", "buildings", "base-and-buildings"):
        errors.append("nieznany model dochodu")
    sell = logic.get("sell") or {}
    _check_number(sell.get("goldRefund"), 0, 1, "sell.goldRefund", errors)
    _check_number(sell.get("lockSeconds"), 0, 60, "sell.lockSeconds", errors)
    build = logic.get("build") or {}
    if build.get("rule") != "own-zone":
        errors.append("nieznana reguła budowy")
    bounty = logic.get("bounty") or {}
    if not isinstance(bounty.get("enabled"), bool) or not isinstance(bounty.get("buildings"), bool):
        errors.append("bounty wymaga flag enabled i buildings")
    if not isinstance(logic.get("shop"), list):
        errors.append("logic.shop musi być listą")
    builder = logic.get("builder") or {}
    if builder.get("move") != "own-half":
        errors.append("nieznany ruch budowniczego")
    march = logic.get("march") or {}
    if march.get("rule") not in ("lanes", "maze"):
        errors.append("nieznana reguła marszu")
    if not isinstance(march.get("tile"), str) or len(march.get("tile", "")) != 1 or march.get("tile") not in TILES:
        errors.append("march.tile musi być jednym znakiem terenu")
    _check_number(march.get("leaveRadius"), 0, 8, "march.leaveRadius", errors, integer=True)
    spawns = game_map.get("waveSpawns")
    if not isinstance(spawns, list) or len(spawns) < 2:
        errors.append("mode tower-defense wymaga waveSpawns")
    if scripted:
        return
    lives = logic.get("lives") or {}
    _check_number(lives.get("start"), 1, 100, "lives.start", errors, integer=True)
    _check_number(lives.get("leak"), 1, 20, "lives.leak", errors, integer=True)
    waves = logic.get("waves") or {}
    _check_number(waves.get("count"), 1, 40, "waves.count", errors, integer=True)
    wave_list = waves.get("list")
    if not isinstance(wave_list, list) or not wave_list:
        errors.append("waves.list musi być niepustą listą")
        wave_list = []
    if _is_int(waves.get("count")) and len(wave_list) != waves.get("count"):
        errors.append("waves.count musi równać się długości waves.list")
    for wave in wave_list:
        if not isinstance(wave, dict):
            errors.append("zła fala")
            continue
        for unit in wave.get("units") or []:
            unit_id = unit.get("id") if isinstance(unit, dict) else None
            if unit_id not in ids:
                errors.append(f"fala wskazuje nieznane id {unit_id}")


def _check_rts_logic(logic, game_map, ids, by_id, catalog, errors):
    required = ["schema", "mode", "verbs", "win", "life", "builders", "producers", "races", "economy", "gather", "sell", "bounty", "build", "shop", "builder", "march"]
    if not _require_keys(logic, required, "logic", errors):
        return
    extra = set(logic) - set(required) - {"supply"}
    if extra:
        errors.append(f"logic schema 2: nieznane pola {sorted(extra)}")
    verbs = logic.get("verbs")
    if not isinstance(verbs, list):
        errors.append("logic.verbs musi być listą")
        verbs = []
    unknown = [verb for verb in verbs if verb not in RTS_VERBS]
    if unknown:
        errors.append(f"nieznany czasownik {unknown[0]}")
    if sorted(verbs) != sorted(RTS_VERBS) or len(verbs) != len(RTS_VERBS):
        errors.append("logic rts musi włączać znany zamknięty zbiór czasowników")
    if logic.get("win") != "eliminate-starts":
        errors.append("nieznana reguła wygranej")
    _check_mode_lists(logic, ids, errors)
    if not logic.get("producers"):
        errors.append("mode rts wymaga co najmniej jednego producenta")
    starts = game_map.get("starts") or []
    if not _even_teams(starts):
        errors.append("mode rts wymaga tylu samo startów dla drużyny 1 i 2")
    _check_start_life_and_builders(logic, game_map, errors)
    races = logic.get("races")
    if not isinstance(races, list) or len(races) < 2:
        errors.append("mode rts wymaga ras Anioły i Demony")
        races = []
    names = {race.get("name") for race in races if isinstance(race, dict)}
    if names != RTS_RACE_NAMES:
        errors.append("mode rts wymaga ras Anioły i Demony")
    for race in races:
        if not isinstance(race, dict):
            errors.append("zła rasa")
            continue
        for field in ("hall", "worker", "melee", "ranged", "barracks", "range"):
            if race.get(field) not in ids:
                errors.append(f"rasa {race.get('id')} wskazuje nieznane id {race.get(field)}")
    catalog_races = catalog.get("races") if isinstance(catalog, dict) else None
    if not isinstance(catalog_races, list) or {race.get("name") for race in catalog_races if isinstance(race, dict)} != RTS_RACE_NAMES:
        errors.append("catalog rts wymaga ras Anioły i Demony")
    supply = logic.get("supply")
    if supply is not None:
        if not isinstance(supply, dict):
            errors.append("logic.supply musi być obiektem")
        else:
            extra_supply = set(supply) - {"hall", "house", "farm"}
            if extra_supply:
                errors.append(f"logic.supply: nieznane pola {sorted(extra_supply)}")
            _check_number(supply.get("hall"), 0, 100, "supply.hall", errors, integer=True)
            _check_number(supply.get("house"), 0, 100, "supply.house", errors, integer=True)
            _check_number(supply.get("farm"), 0, 100, "supply.farm", errors, integer=True)
    economy = logic.get("economy") or {}
    _check_number(economy.get("startingGold"), 0, 10000, "economy.startingGold", errors, integer=True)
    _check_number(economy.get("startingLumber"), 0, 10000, "economy.startingLumber", errors, integer=True)
    _check_number(economy.get("baseIncome"), 0, 1000, "economy.baseIncome", errors)
    _check_number(economy.get("baseLumber"), 0, 1000, "economy.baseLumber", errors, integer=True)
    _check_number(economy.get("incomeInterval"), 0.1, 120, "economy.incomeInterval", errors)
    if economy.get("incomeModel") != "gather":
        errors.append("nieznany model dochodu")
    gather = logic.get("gather") or {}
    _check_number(gather.get("goldAmount"), 1, 100, "gather.goldAmount", errors, integer=True)
    _check_number(gather.get("lumberAmount"), 1, 100, "gather.lumberAmount", errors, integer=True)
    _check_number(gather.get("period"), 0.1, 10, "gather.period", errors)
    sell = logic.get("sell") or {}
    _check_number(sell.get("goldRefund"), 0, 1, "sell.goldRefund", errors)
    _check_number(sell.get("lockSeconds"), 0, 60, "sell.lockSeconds", errors)
    build = logic.get("build") or {}
    if build.get("rule") != "own-zone":
        errors.append("nieznana reguła budowy")
    bounty = logic.get("bounty") or {}
    if not isinstance(bounty.get("enabled"), bool) or not isinstance(bounty.get("buildings"), bool):
        errors.append("bounty wymaga flag enabled i buildings")
    if not isinstance(logic.get("shop"), list):
        errors.append("logic.shop musi być listą")
    builder = logic.get("builder") or {}
    if builder.get("move") != "free":
        errors.append("nieznany ruch budowniczego")
    march = logic.get("march") or {}
    if march.get("rule") != "tiles":
        errors.append("nieznana reguła marszu")
    if not isinstance(march.get("tile"), str) or len(march.get("tile", "")) != 1 or march.get("tile") not in TILES:
        errors.append("march.tile musi być jednym znakiem terenu")
    _check_number(march.get("leaveRadius"), 0, 8, "march.leaveRadius", errors, integer=True)


def _check_board_info(info, manifest, file_map, errors):
    keys = {"name", "note", "about", "how", "minPlayers", "maxPlayers", "pieces", "engine"}
    if not _require_keys(info, sorted(keys), "board.json", errors):
        return
    extra = set(info) - keys - {"pace", "looks", "signs"}
    if extra:
        errors.append(f"board.json: nieznane pola {sorted(extra)}")
    for key, (low, high) in BOARD_TEXTS.items():
        if not isinstance(info[key], str) or not low <= len(info[key]) <= high:
            errors.append(f"board.json {key}: od {low} do {high} znaków")
    if (info["name"], info["minPlayers"], info["maxPlayers"], info["engine"]) != tuple(manifest.get(key) for key in ("displayName", "minPlayers", "players", "engine")):
        errors.append("board.json i manifest.json mówią co innego")
    if "pace" in info and (not _is_int(info["pace"]) or info["pace"] != 0 and not 300 <= info["pace"] <= 5000):
        errors.append("board.json pace: od 300 do 5000")
    looks, signs = info.get("looks", []), info.get("signs", [])
    if not isinstance(looks, list) or not all(isinstance(look, dict) for look in looks) or not isinstance(signs, list):
        errors.append("board.json: looks i signs to listy")
        return
    if info["pieces"] not in ("own", "cards") or (info["pieces"] == "own") != bool(looks) or len(looks) > BOARD_LOOKS:
        errors.append(f"board.json: pieces own ma od 1 do {BOARD_LOOKS} looks, a cards nie ma żadnych")
    ids = [look.get("id") for look in looks]
    for look in looks:
        name, picture = look.get("id"), look.get("picture", "")
        fine = isinstance(name, str) and LOOK_RE.match(name) and ids.count(name) == 1
        fine = fine and not set(look) - {"id", "shape", "color", "ink", "sign", "text", "picture"} and all(isinstance(value, str) for value in look.values())
        fine = fine and look.get("shape", "") in BOARD_SHAPES | {""} and all(COLOR_RE.match(look[key]) for key in ("color", "ink") if look.get(key))
        fine = fine and re.match(r"^[a-z]{0,24}$", look.get("sign", "")) and len(look.get("text", "")) <= 14
        if not fine:
            errors.append(f"board.json: zły wygląd {name}")
        elif picture and f"pictures/{picture}.png" not in file_map:
            errors.append(f"board.json: brak obrazka {picture}")
    if len(signs) > 3 or not all(isinstance(sign, str) and (sign in ids if info["pieces"] == "own" else CARD_RE.match(sign)) for sign in signs):
        errors.append("board.json signs: do trzech elementów gry")


def _validate_board(manifest, files, file_map, total, errors, check_hash):
    keys = ("schema", "id", "displayName", "author", "view", "license", "kind", "engine", "minPlayers", "players", "preview", "pictures", "hash", "bytes")
    if _require_keys(manifest, keys, "manifest", errors):
        if set(manifest) != set(keys):
            errors.append(f"manifest: nieznane pola {sorted(set(manifest) - set(keys))}")
        if manifest["schema"] != 3 or manifest["view"] != "board" or manifest["preview"] != "preview.png":
            errors.append("manifest: planszówka ma schema 3, view board i preview.png")
        if not isinstance(manifest["id"], str) or not ID_RE.match(manifest["id"]):
            errors.append("manifest.id jest niepoprawne")
        if not all(isinstance(manifest[key], str) and 1 <= len(manifest[key]) <= 48 for key in ("author", "license")):
            errors.append("manifest: zły autor albo licencja")
        if not _is_int(manifest["engine"]) or not 1 <= manifest["engine"] <= BOARD_ENGINE:
            errors.append(f"manifest.engine od 1 do {BOARD_ENGINE}")
        if not _is_int(manifest["minPlayers"]) or not _is_int(manifest["players"]) or not 1 <= manifest["minPlayers"] <= manifest["players"] <= 4:
            errors.append("manifest: planszówka jest dla 1 do 4 graczy")
    if total > BOARD_BYTES:
        errors.append(f"planszówka ma {total} B, limit to 8 MB")
    for name in BOARD_FILES:
        if name not in file_map:
            errors.append(f"brak pliku {name}")
    pictures = [rel for rel in file_map if PICTURE_RE.match(rel)]
    for rel, data in files:
        _scan_secrets(rel, data, errors)
        if rel not in BOARD_FILES and rel not in pictures:
            errors.append(f"niedozwolony plik {rel}")
        if rel in pictures or rel == "preview.png":
            size = png_size(data)
            if size is None or not 1 <= min(size) <= max(size) <= MAX_SPRITE_SIDE:
                errors.append(f"{rel} musi być PNG do {MAX_SPRITE_SIDE} px")
    # The client downloads what the manifest lists.
    if manifest.get("pictures") != sorted(rel[len("pictures/"):-len(".png")] for rel in pictures):
        errors.append("manifest.pictures nie zgadza się z obrazkami")
    if len(pictures) > BOARD_PICTURES:
        errors.append(f"planszówka ma najwyżej {BOARD_PICTURES} obrazków")
    script = file_map.get("script.luau", b"")
    try:
        text = script.decode("utf-8")
        if not text.strip() or len(script) > BOARD_SCRIPT or "\0" in text:
            errors.append("script.luau musi być tekstem do 256 KB")
        if SECRET_RE.search(text):
            errors.append("script.luau: wygląda na klucz API albo sekret")
    except UnicodeDecodeError:
        errors.append("script.luau musi być tekstem UTF-8")
    try:
        if "board.json" in file_map:
            _check_board_info(json.loads(file_map["board.json"].decode("utf-8")), manifest, file_map, errors)
    except (UnicodeDecodeError, json.JSONDecodeError):
        errors.append("board.json jest nieczytelny")
    if check_hash:
        if digest([("manifest.json", canonical_manifest(manifest)), *(file for file in files if file[0] != "manifest.json")]) != manifest.get("hash"):
            errors.append("hash paczki się nie zgadza")
        if manifest.get("bytes") != total:
            errors.append("manifest.bytes nie zgadza się z rozmiarem paczki")
    if errors:
        raise PackError(errors)
    return {"schema": 3, "id": manifest["id"], "kind": "board", "mode": None, "hash": manifest["hash"], "bytes": total}


def validate_folder(folder, check_hash=True):
    folder = Path(folder)
    errors = []
    files, file_errors = collect_files(folder)
    errors.extend(file_errors)
    file_map = {rel: data for rel, data in files}
    total = sum(len(data) for _, data in files)
    if total > MAX_BYTES:
        errors.append(f"paczka ma {total} B, limit to 32 MB")
    try:
        first = json.loads(file_map["manifest.json"].decode("utf-8")) if "manifest.json" in file_map else None
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise PackError([f"nieczytelny JSON: {error}"]) from error
    if isinstance(first, dict) and first.get("kind") == "board":
        return _validate_board(first, files, file_map, total, errors, check_hash)
    for required in ("manifest.json", "map.json", "logic.json", "preview.png"):
        if required not in file_map:
            errors.append(f"brak pliku {required}")
    if errors and "manifest.json" not in file_map:
        raise PackError(errors)
    try:
        manifest = json.loads(file_map["manifest.json"].decode("utf-8"))
        game_map = json.loads(file_map["map.json"].decode("utf-8")) if "map.json" in file_map else {}
        logic = json.loads(file_map["logic.json"].decode("utf-8")) if "logic.json" in file_map else {}
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise PackError([f"nieczytelny JSON: {error}"]) from error
    schema = _check_manifest(manifest, errors)
    _check_allowed_files(schema, files, errors, manifest.get("mode"))
    _check_map_common(game_map, manifest, errors)
    catalog = None
    paths = None
    if schema >= 2:
        if "catalog.json" in file_map:
            try:
                catalog = json.loads(file_map["catalog.json"].decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                errors.append("catalog.json jest nieczytelny")
        if "paths.json" in file_map:
            try:
                paths = json.loads(file_map["paths.json"].decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                errors.append("paths.json jest nieczytelny")
        _check_schema2(folder, manifest, game_map, logic, catalog, paths, files, errors)
    else:
        _check_schema1(folder, manifest, game_map, logic, files, errors)
    models = manifest.get("models") or []
    for model in models if isinstance(models, list) else []:
        path = model.get("path") if isinstance(model, dict) else None
        if path and path not in file_map:
            errors.append(f"brak pliku {path}")
    if check_hash and "hash" in manifest:
        computed = digest(hashed_files(folder, manifest))
        if computed != manifest.get("hash"):
            errors.append("hash paczki się nie zgadza")
        if manifest.get("bytes") != total:
            errors.append("manifest.bytes nie zgadza się z rozmiarem paczki")
    if errors:
        raise PackError(errors)
    return {
        "schema": schema,
        "id": manifest.get("id"),
        "mode": manifest.get("mode"),
        "hash": manifest.get("hash"),
        "bytes": total,
    }


def main(argv=None):
    import sys
    args = list(sys.argv[1:] if argv is None else argv)
    if not args:
        raise SystemExit("użycie: validate_pack.py <katalog paczki>")
    try:
        result = validate_folder(args[0])
    except PackError as error:
        for item in error.errors:
            print(item)
        raise SystemExit(1)
    print(result["id"], result["schema"], result["hash"], result["bytes"])


if __name__ == "__main__":
    main()
