"""Schema 2 pack contract tests."""
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCHEMA_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCHEMA_DIR))
sys.path.insert(0, str(ROOT / "infra" / "aws"))

from validate_pack import PackError, digest, hashed_files, validate_folder
import importlib.util

PUBLISH_PATH = ROOT / "infra" / "aws" / "publish-official-maps.py"
SPEC = importlib.util.spec_from_file_location("publish_official_maps", PUBLISH_PATH)
publish = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(publish)

TWO_CAMPS = ROOT / "packages" / "official-maps" / "two-camps"
TOWER_DEFENSE = ROOT / "packages" / "official-maps" / "tower-defense"
RTS = ROOT / "packages" / "official-maps" / "rts"
MOBA = ROOT / "packages" / "official-maps" / "moba"
ASH_VALLEY = ROOT / "packages" / "official-maps" / "ash-valley"


def old_pack(name):
    """The official maps have scripts. Older maps of players keep the rules that are built into the client."""
    folder = copy_pack(ROOT / "packages" / "official-maps" / name)
    (folder / "script.luau").unlink()
    shutil.copytree(ROOT / "packages" / "pack-schema" / "old-rules" / name, folder, dirs_exist_ok=True)
    # The first official MOBA brought its own ground. Now the client paints it, so the old map borrows the one of the siege.
    if name == "moba":
        for picture in (ROOT / "packages/official-maps/siege/textures").glob("ground*.png"):
            shutil.copy(picture, folder / "textures")
    # Heroes, monsters and items that came later.
    listed = (folder / "catalog.json").read_text(encoding="utf-8")
    for part in ("textures", "models"):
        for file in (folder / part).glob("*"):
            if f"{part}/{file.name}" not in listed:
                file.unlink()
    return folder


def copy_pack(source):
    folder = Path(tempfile.mkdtemp(prefix="cgf-pack-"))
    shutil.copytree(source, folder, dirs_exist_ok=True)
    return folder


def reseal(folder):
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    manifest.pop("hash", None)
    manifest.pop("bytes", None)
    digest_hex = digest(hashed_files(folder, manifest))
    manifest["hash"] = digest_hex
    manifest["bytes"] = 0
    for _ in range(4):
        (folder / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        total = sum(path.stat().st_size for path in folder.rglob("*") if path.is_file())
        if total == manifest["bytes"]:
            break
        manifest["bytes"] = total
    (folder / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return manifest["hash"]


# What has to be refused in a board game: a file, and how it is broken. The other validator has the same list.
def board_faults():
    def info(**changes):
        return lambda data: json.dumps({**json.loads(data), **changes}).encode("utf-8")
    look = {"id": "a", "shape": "disc"}
    own = {"pieces": "own", "signs": []}
    return [
        ("manifest.json", info(schema=2)), ("manifest.json", info(engine=99)), ("manifest.json", info(players=5)), ("manifest.json", info(minPlayers=5)), ("manifest.json", info(view="action3d")), ("manifest.json", info(extra=1)), ("manifest.json", info(pictures=["obraz-1"])),
        ("manifest.json", info(displayName="Inna")), ("board.json", info(name="X")), ("board.json", info(how="Krótko")), ("board.json", info(maxPlayers=3)), ("board.json", info(extra=1)), ("board.json", info(pace=10)),
        ("board.json", info(looks=[look])), ("board.json", info(pieces="own")), ("board.json", info(**own, looks=[look, look])), ("board.json", info(**own, looks=[{**look, "shape": "kula"}])),
        ("board.json", info(**own, looks=[{**look, "picture": "obraz-1"}])), ("board.json", info(**own, looks=[{**look, "color": "red"}])), ("board.json", info(signs=["s99"])), ("board.json", lambda data: b"{"),
        ("script.luau", lambda data: b""), ("script.luau", lambda data: b"\xff\xfe"), ("script.luau", lambda data: b"-" * (256 * 1024 + 1)), ("script.luau", lambda data: b"-- sk-aaaaaaaaaaaaaaaa"), ("script.luau", None),
        ("preview.png", lambda data: b"GIF"), ("preview.png", None), ("map.json", lambda data: b"{}"), ("pictures/obraz-1.gif", lambda data: b"GIF"), ("pictures/obraz-1.png", lambda data: b"GIF"), ("run.exe", lambda data: b"MZ"),
    ]


class PackContractTests(unittest.TestCase):
    def test_board_game(self):
        self.assertEqual(validate_folder(SCHEMA_DIR / "board-sample")["kind"], "board")
        for number, (name, change) in enumerate(board_faults()):
            folder = copy_pack(SCHEMA_DIR / "board-sample")
            try:
                path = folder / name
                path.parent.mkdir(exist_ok=True)
                old = path.read_bytes() if path.exists() else b""
                path.unlink(missing_ok=True)
                if change:
                    path.write_bytes(change(old))
                with self.assertRaises(PackError, msg=f"{number} {name}"):
                    validate_folder(folder, check_hash=False)
            finally:
                shutil.rmtree(folder)
        folder = copy_pack(SCHEMA_DIR / "board-sample")
        try:
            with (folder / "script.luau").open("ab") as script:
                script.write(b"\n")
            with self.assertRaisesRegex(PackError, "hash"):
                validate_folder(folder)
        finally:
            shutil.rmtree(folder)

    def test_schema1_ash_valley_still_validates(self):
        folder = copy_pack(ASH_VALLEY)
        try:
            reseal(folder)
            result = validate_folder(folder)
            self.assertEqual(result["schema"], 1)
            self.assertEqual(result["id"], "ash-valley")
            original = validate_folder(ASH_VALLEY, check_hash=False)
            self.assertEqual(original["schema"], 1)
        finally:
            shutil.rmtree(folder)

    def test_good_schema2_pack_validates(self):
        folder = copy_pack(TWO_CAMPS)
        try:
            reseal(folder)
            result = validate_folder(folder)
            self.assertEqual(result["schema"], 2)
            self.assertEqual(result["mode"], "two-camps")
            self.assertEqual(result["id"], "two-camps")
            logic = json.loads((folder / "logic.json").read_text(encoding="utf-8"))
            game_map = json.loads((folder / "map.json").read_text(encoding="utf-8"))
            paths = json.loads((folder / "paths.json").read_text(encoding="utf-8"))
            catalog = json.loads((folder / "catalog.json").read_text(encoding="utf-8"))
            self.assertEqual(game_map["width"], 64)
            self.assertEqual(game_map["height"], 35)
            self.assertEqual([lane["id"] for lane in game_map["lanes"]], ["north", "south"])
            self.assertEqual([path["id"] for path in paths["paths"]], ["north", "south"])
            self.assertEqual(logic["economy"]["baseIncome"], 7.5)
            self.assertEqual(logic["economy"]["incomeInterval"], 10)
            self.assertEqual(logic["economy"]["mineIncome"], 3.75)
            self.assertEqual(logic["economy"]["recruitCost"], 50)
            self.assertIn("recruit", logic["verbs"])
            self.assertIn("mine", logic["verbs"])
            self.assertEqual(logic["builder"]["move"], "own-half")
            self.assertEqual(logic["march"]["rule"], "lanes")
            self.assertTrue(logic["mines"]["ownHalf"])
            peasant = next(item for item in catalog["units"] if item["id"] == "peasant")
            self.assertEqual(peasant["model"], "models/aurelion.glb")
            self.assertEqual(peasant["model2"], "models/seraphine.glb")
            self.assertTrue((folder / "textures" / "builder-walk.png").is_file())
            self.assertTrue((folder / "textures" / "budowniczy.png").is_file())
            self.assertEqual(peasant.get("builderTexture"), "textures/budowniczy.png")
            self.assertEqual(peasant.get("attackType"), "Normalny")
            self.assertEqual(peasant.get("armorType"), "Nieopancerzony")
            self.assertTrue((folder / "models" / "aurelion.glb").is_file())
        finally:
            shutil.rmtree(folder)

    def test_tower_defense_pack_validates(self):
        folder = copy_pack(TOWER_DEFENSE)
        try:
            reseal(folder)
            result = validate_folder(folder)
            self.assertEqual(result["schema"], 2)
            self.assertEqual(result["mode"], "tower-defense")
            self.assertEqual(result["id"], "tower-defense")
            logic = json.loads((folder / "logic.json").read_text(encoding="utf-8"))
            game_map = json.loads((folder / "map.json").read_text(encoding="utf-8"))
            self.assertEqual(game_map["width"], 42)
            self.assertEqual(game_map["height"], 34)
            self.assertEqual(logic["win"], "survive-waves")
            self.assertEqual(logic["script"], "script.luau")
            self.assertEqual(logic["march"]["rule"], "maze")
            self.assertIn("place-tower", logic["verbs"])
        finally:
            shutil.rmtree(folder)

    def test_rts_pack_validates(self):
        folder = copy_pack(RTS)
        try:
            reseal(folder)
            result = validate_folder(folder)
            self.assertEqual(result["schema"], 2)
            self.assertEqual(result["mode"], "rts")
            self.assertEqual(result["id"], "rts")
            logic = json.loads((folder / "logic.json").read_text(encoding="utf-8"))
            game_map = json.loads((folder / "map.json").read_text(encoding="utf-8"))
            manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
            self.assertEqual(game_map["width"], 128)
            self.assertEqual(game_map["height"], 128)
            self.assertEqual(len(game_map["starts"]), 2)
            self.assertEqual(manifest["players"], 2)
            self.assertEqual([race["name"] for race in logic["races"]], ["Anioły", "Demony"])
        finally:
            shutil.rmtree(folder)

    def test_moba_pack_validates(self):
        folder = copy_pack(MOBA)
        try:
            reseal(folder)
            result = validate_folder(folder)
            self.assertEqual(result["mode"], "script")
            catalog = json.loads((folder / "catalog.json").read_text(encoding="utf-8"))
            heroes = [unit for unit in catalog["units"] if unit["role"] == "hero"]
            self.assertEqual([hero["id"] for hero in heroes], ["aurelion", "noctis", "seraphine", "ignar", "vesper"])
            self.assertTrue(all(len(hero["skills"]) == 4 for hero in heroes))
        finally:
            shutil.rmtree(folder)

    def test_broken_moba_pack_fails(self):
        def edit(name, change):
            folder = old_pack("moba")
            try:
                data = json.loads((folder / name).read_text(encoding="utf-8"))
                change(data)
                (folder / name).write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
                with self.assertRaises(PackError, msg=name) as caught:
                    validate_folder(folder, check_hash=False)
                return "; ".join(caught.exception.errors)
            finally:
                shutil.rmtree(folder)

        self.assertIn("czterech umiejętności", edit("catalog.json", lambda data: data["units"][0]["skills"].pop()))
        self.assertIn("decorations", edit("catalog.json", lambda data: data["decorations"].pop()))
        self.assertIn("nexusa", edit("map.json", lambda data: data["structures"].pop()))
        self.assertIn("logic.waveMs", edit("logic.json", lambda data: data.update(waveMs=0)))
        self.assertIn("nieznane pola", edit("logic.json", lambda data: data.update(script="x")))

    def test_scripts_of_the_official_packs(self):
        for name in ("siege", "moba", "rts", "tower-defense", "two-camps"):
            folder = copy_pack(ROOT / "packages" / "official-maps" / name)
            try:
                validate_folder(folder)
                script, logic = folder / "script.luau", folder / "logic.json"
                rules, text = logic.read_text(encoding="utf-8"), script.read_bytes()
                script.write_bytes(b"cgf.win(1)\n")
                with self.assertRaises(PackError, msg=name) as caught:
                    validate_folder(folder)
                self.assertIn("hash", "; ".join(caught.exception.errors))
                script.unlink()
                with self.assertRaises(PackError, msg=name) as caught:
                    validate_folder(folder, check_hash=False)
                self.assertIn("wymaga pliku", "; ".join(caught.exception.errors))
                script.write_bytes(text)
                logic.write_text(json.dumps({**json.loads(rules), "scriptApi": 99}), encoding="utf-8")
                with self.assertRaises(PackError, msg=name) as caught:
                    validate_folder(folder, check_hash=False)
                self.assertIn("scriptApi", "; ".join(caught.exception.errors))
            finally:
                shutil.rmtree(folder)

    def test_lanes_and_eight_players(self):
        """A tower names its road only with the rules of lanes and version 5 of the functions."""
        folder = copy_pack(MOBA)
        world, logic, manifest = (json.loads((folder / f"{name}.json").read_text(encoding="utf-8")) for name in ("map", "logic", "manifest"))

        def tried(road, players=2, **rules):
            ground = json.loads(json.dumps(world))
            next(place for place in ground["structures"] if "nexus" not in place["id"])["road"] = road
            ground["starts"] = [dict(ground["starts"][i % 2], id=f"start-{i + 1}", y=ground["starts"][i % 2]["y"] + i // 2) for i in range(players)]
            for name, page in (("map", ground), ("logic", {**logic, "scriptApi": 6, "laneRules": True, **rules}), ("manifest", {**manifest, "players": players})):
                (folder / f"{name}.json").write_text(json.dumps(page), encoding="utf-8")
            reseal(folder)
            validate_folder(folder)

        try:
            for players in (2, 4, 6, 8):
                tried(1, players)
            for told, road, players, rules in (("nieznaną drogę", 9, 2, {}), ("nieznaną drogę", "1", 2, {}), ("wersji 5", 1, 2, {"scriptApi": 4}), ("tylko z laneRules", 1, 2, {"laneRules": False}), ("2, 4, 6 albo 8", 1, 3, {})):
                with self.assertRaisesRegex(PackError, told):
                    tried(road, players, **rules)
        finally:
            shutil.rmtree(folder, ignore_errors=True)

    def test_items_made_of_parts(self):
        folder = copy_pack(MOBA)
        path = folder / "logic.json"
        logic = json.loads(path.read_text(encoding="utf-8"))

        def tried(api=6, cost=900, parts=(0, 1), **more):
            items = [dict(item, cost=price, parts=[]) for item, price in zip(logic["items"], (300, 400, cost))]
            items[2].update(parts=[items[i]["id"] for i in parts], **more)
            path.write_text(json.dumps({**logic, "scriptApi": api, "items": items}), encoding="utf-8")
            reseal(folder)
            validate_folder(folder)

        try:
            tried()
            tried(parts=(0, 0, 0), haste=20)
            for told, rules in (("wersji 6", {"api": 5}), ("części kosztują więcej", {"cost": 600}), ("wcześniejszych", {"parts": (2,)}), ("wcześniejszych", {"parts": (0,) * 5, "cost": 9000}), ("haste", {"haste": 80})):
                with self.assertRaisesRegex(PackError, told):
                    tried(**rules)
        finally:
            shutil.rmtree(folder, ignore_errors=True)

    def test_tower_upgrades(self):
        tree = {"straznica": ["lucznicza"], "lucznicza": ["magiczna", "lodowa"]}
        cases = [
            (tree, True, {}, ""),
            (tree, False, {}, "wymagają czasownika upgrade"),
            ({}, True, {}, "nieznany czasownik upgrade"),
            ({"straznica": ["nie-ma"]}, True, {}, "nieznane id nie-ma"),
            ({"straznica": ["portal"]}, True, {}, "tylko wieżę w wieżę"),
            ({"straznica": ["magiczna"], "lucznicza": ["magiczna"]}, True, {}, "więcej niż jeden budynek"),
            ({"straznica": ["lucznicza"], "lucznicza": ["straznica"]}, True, {}, "za dużo stopni"),
            (tree, True, {"size": 1}, "musi mieć ten sam rozmiar"),
            (tree, True, {"cost": 0}, "musi kosztować"),
            ({"straznica": ["lucznicza", "magiczna", "lodowa", "ogniowa"]}, True, {}, "złe upgrades"),
        ]
        for upgrades, verb, change, problem in cases:
            folder = old_pack("tower-defense")
            try:
                catalog = json.loads((folder / "catalog.json").read_text(encoding="utf-8"))
                for kind in catalog["buildings"]:
                    if kind["id"] in upgrades:
                        kind["upgrades"] = upgrades[kind["id"]]
                    if kind["id"] == "lodowa":
                        kind.update(change)
                (folder / "catalog.json").write_text(json.dumps(catalog), encoding="utf-8")
                if verb:
                    logic = json.loads((folder / "logic.json").read_text(encoding="utf-8"))
                    logic["verbs"].append("upgrade")
                    (folder / "logic.json").write_text(json.dumps(logic), encoding="utf-8")
                reseal(folder)
                if not problem:
                    validate_folder(folder)
                    continue
                with self.assertRaises(PackError) as caught:
                    validate_folder(folder)
                self.assertIn(problem, str(caught.exception))
            finally:
                shutil.rmtree(folder)

    def test_building_upgrades(self):
        """In Dwa obozy a building that sends soldiers becomes a better one, never a tower."""
        cases = [
            ({}, ["upgrade"], ""),
            ({}, [], "wymagają czasownika upgrade"),
            ({"barracks": ["baszta"]}, ["upgrade"], "budynek z żołnierzami w taki sam"),
            ({"gold-mine": ["barracks-2"]}, ["upgrade"], "budynek z żołnierzami w taki sam"),
        ]
        for upgrades, verb, problem in cases:
            folder = copy_pack(TWO_CAMPS)
            try:
                catalog = json.loads((folder / "catalog.json").read_text(encoding="utf-8"))
                for kind in catalog["buildings"]:
                    kind["upgrades"] = upgrades.get(kind["id"], kind.get("upgrades"))
                    if not kind["upgrades"]:
                        kind.pop("upgrades")
                (folder / "catalog.json").write_text(json.dumps(catalog), encoding="utf-8")
                logic = json.loads((folder / "logic.json").read_text(encoding="utf-8"))
                logic["verbs"] = [one for one in logic["verbs"] if one != "upgrade"] + verb
                (folder / "logic.json").write_text(json.dumps(logic), encoding="utf-8")
                reseal(folder)
                if not problem:
                    validate_folder(folder)
                    continue
                with self.assertRaisesRegex(PackError, problem):
                    validate_folder(folder)
            finally:
                shutil.rmtree(folder)

    def test_old_tower_defense_rules(self):
        folder = old_pack("tower-defense")
        try:
            validate_folder(folder, check_hash=False)
        finally:
            shutil.rmtree(folder)

    def test_siege_pack(self):
        folder = old_pack("siege")
        try:
            reseal(folder)
            self.assertEqual(validate_folder(folder)["mode"], "siege")
            for name, change, text in (
                ("map.json", lambda data: data["starts"][0].update(team=2), "jednej drużyny"),
                ("map.json", lambda data: data.update(roads=[]), "map.roads"),
                ("logic.json", lambda data: data["waves"][0]["groups"][0].update(id="aurelion"), "nieznany atakujący"),
                ("logic.json", lambda data: data["waves"][0]["groups"][0].update(road="zachod"), "nieznana droga"),
            ):
                before = (folder / name).read_text(encoding="utf-8")
                data = json.loads(before)
                change(data)
                (folder / name).write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
                with self.assertRaises(PackError, msg=text) as caught:
                    validate_folder(folder, check_hash=False)
                self.assertIn(text, "; ".join(caught.exception.errors))
                (folder / name).write_text(before, encoding="utf-8")
        finally:
            shutil.rmtree(folder)

    def test_missing_catalog_fails(self):
        folder = copy_pack(TWO_CAMPS)
        try:
            (folder / "catalog.json").unlink()
            reseal(folder)
            with self.assertRaises(PackError) as raised:
                validate_folder(folder)
            self.assertTrue(any("catalog" in item for item in raised.exception.errors))
        finally:
            shutil.rmtree(folder)

    def test_unknown_verb_fails(self):
        folder = copy_pack(TWO_CAMPS)
        try:
            logic = json.loads((folder / "logic.json").read_text(encoding="utf-8"))
            logic["verbs"] = list(logic["verbs"])
            logic["verbs"][0] = "teleport"
            (folder / "logic.json").write_text(json.dumps(logic, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            reseal(folder)
            with self.assertRaises(PackError) as raised:
                validate_folder(folder)
            self.assertTrue(any("czasownik" in item for item in raised.exception.errors))
        finally:
            shutil.rmtree(folder)

    def test_hash_changes_when_texture_or_cost_changes(self):
        folder = copy_pack(TWO_CAMPS)
        try:
            original = reseal(folder)
            texture = folder / "textures" / "builder.png"
            texture.write_bytes(texture.read_bytes() + b"\x00")
            after_texture = reseal(folder)
            self.assertNotEqual(original, after_texture)
            catalog = json.loads((folder / "catalog.json").read_text(encoding="utf-8"))
            for building in catalog["buildings"]:
                if building["id"] == "barracks":
                    building["cost"] = building["cost"] + 1
            (folder / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            after_cost = reseal(folder)
            self.assertNotEqual(after_texture, after_cost)
        finally:
            shutil.rmtree(folder)

    def test_publisher_hash_includes_catalog_paths_and_textures(self):
        folder = copy_pack(TWO_CAMPS)
        try:
            manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
            files = publish.pack_files(folder, manifest)
            names = [path for path, _ in files]
            self.assertIn("catalog.json", names)
            self.assertIn("paths.json", names)
            self.assertTrue(any(name.startswith("textures/") for name in names))
            schema1 = json.loads((ASH_VALLEY / "manifest.json").read_text(encoding="utf-8"))
            schema1_names = [path for path, _ in publish.pack_files(ASH_VALLEY, schema1)]
            self.assertNotIn("catalog.json", schema1_names)
            self.assertFalse(any(name.startswith("textures/") for name in schema1_names))
        finally:
            shutil.rmtree(folder)


if __name__ == "__main__":
    unittest.main()
