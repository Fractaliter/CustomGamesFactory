#!/usr/bin/env python3
"""Build browser GLBs for the /resources shelf from a HeavenFall checkout."""

from __future__ import annotations

import json
import os
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "apps" / "web" / "models"
DEFAULT_HF = Path("/agent/repos/Heavenfall")


def heavenfall_root() -> Path:
    raw = os.environ.get("HEAVENFALL_ROOT", str(DEFAULT_HF))
    path = Path(raw)
    if not path.is_dir():
        raise SystemExit(f"HeavenFall checkout missing: {path}")
    return path


def read_glb(path: Path) -> tuple[dict, bytes]:
    data = path.read_bytes()
    if data[:4] != b"glTF":
        raise SystemExit(f"{path} is not a GLB")
    offset = 12
    gltf = None
    blob = b""
    while offset + 8 <= len(data):
        chunk_len, chunk_type = struct.unpack_from("<I4s", data, offset)
        offset += 8
        chunk = data[offset : offset + chunk_len]
        offset += chunk_len
        if chunk_type == b"JSON":
            gltf = json.loads(chunk.decode("utf-8"))
        elif chunk_type == b"BIN\x00":
            blob = chunk
    if gltf is None:
        raise SystemExit(f"{path} has no JSON chunk")
    return gltf, blob


def pad4(data: bytes, fill: bytes) -> bytes:
    pad = (4 - (len(data) % 4)) % 4
    return data + fill * pad


def write_glb(path: Path, gltf: dict, blob: bytes) -> None:
    json_bytes = pad4(json.dumps(gltf, separators=(",", ":")).encode("utf-8"), b" ")
    bin_bytes = pad4(blob, b"\x00")
    total = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("wb") as handle:
        handle.write(struct.pack("<4sII", b"glTF", 2, total))
        handle.write(struct.pack("<I4s", len(json_bytes), b"JSON"))
        handle.write(json_bytes)
        handle.write(struct.pack("<I4s", len(bin_bytes), b"BIN\x00"))
        handle.write(bin_bytes)


def accessor_type(gltf: dict, index: int) -> str:
    meshes = gltf.get("meshes") or []
    for mesh in meshes:
        for prim in mesh.get("primitives") or []:
            attrs = prim.get("attributes") or {}
            if attrs.get("POSITION") == index:
                return "VEC3"
            if attrs.get("NORMAL") == index:
                return "VEC3"
            if attrs.get("TEXCOORD_0") == index:
                return "VEC2"
            if prim.get("indices") == index:
                return "SCALAR"
    acc = (gltf.get("accessors") or [])[index]
    if acc.get("componentType") in (5123, 5125):
        return "SCALAR"
    return "VEC3"


def fill_position_bounds(gltf: dict, blob: bytes, acc: dict) -> None:
    if acc.get("type") != "VEC3" or acc.get("min") is not None:
        return
    view = (gltf.get("bufferViews") or [])[acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    count = acc["count"]
    mins = [float("inf")] * 3
    maxs = [float("-inf")] * 3
    for i in range(count):
        xyz = struct.unpack_from("<fff", blob, start + i * 12)
        for axis in range(3):
            mins[axis] = min(mins[axis], xyz[axis])
            maxs[axis] = max(maxs[axis], xyz[axis])
    acc["min"] = mins
    acc["max"] = maxs


def ensure_material(gltf: dict, blob: bytes) -> None:
    if not gltf.get("buffers"):
        gltf["buffers"] = [{"byteLength": len(blob)}]
    if gltf.get("scenes") is None:
        gltf["scenes"] = [{"nodes": [0]}]
        gltf["scene"] = 0
    if not gltf.get("nodes"):
        gltf["nodes"] = [{"mesh": 0}]
    for view in gltf.get("bufferViews") or []:
        view.setdefault("buffer", 0)
    for index, acc in enumerate(gltf.get("accessors") or []):
        if not acc.get("type"):
            acc["type"] = accessor_type(gltf, index)
        fill_position_bounds(gltf, blob, acc)
    images = gltf.get("images") or []
    if images and not gltf.get("textures"):
        gltf["textures"] = [{"source": 0}]
    if images and not gltf.get("materials"):
        gltf["materials"] = [
            {
                "name": "FactoryAlbedo",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 0},
                    "metallicFactor": 0,
                    "roughnessFactor": 0.85,
                },
            }
        ]
    meshes = gltf.get("meshes") or []
    if gltf.get("materials"):
        for mesh in meshes:
            for prim in mesh.get("primitives") or []:
                prim.setdefault("material", 0)
                prim.setdefault("mode", 4)


def copy_ready_glb(src: Path, dest: Path) -> None:
    gltf, blob = read_glb(src)
    ensure_material(gltf, blob)
    write_glb(dest, gltf, blob)


def blender_fbx_to_glb(fbx: Path, albedo: Path, dest: Path) -> None:
    script = r"""
import bpy
import sys
from pathlib import Path

fbx, albedo, dest = sys.argv[sys.argv.index("--") + 1 :]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=fbx, automatic_bone_orientation=True)
image = bpy.data.images.load(albedo)
mat = bpy.data.materials.new("FactoryAlbedo")
mat.use_nodes = True
nodes = mat.node_tree.nodes
links = mat.node_tree.links
nodes.clear()
output = nodes.new("ShaderNodeOutputMaterial")
bsdf = nodes.new("ShaderNodeBsdfPrincipled")
tex = nodes.new("ShaderNodeTexImage")
tex.image = image
links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])
for obj in bpy.context.scene.objects:
    if obj.type != "MESH":
        continue
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)
    obj.data.materials[0] = mat
bpy.ops.export_scene.gltf(
    filepath=dest,
    export_format="GLB",
    export_animations=False,
)
"""
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", suffix=".py", delete=False) as handle:
        handle.write(script)
        script_path = handle.name
    try:
        subprocess.run(
            [
                "blender",
                "--background",
                "--python",
                script_path,
                "--",
                str(fbx),
                str(albedo),
                str(dest),
            ],
            check=True,
        )
    finally:
        os.unlink(script_path)
    if not dest.is_file() or dest.stat().st_size < 20:
        raise SystemExit(f"Blender did not write {dest}")


def main() -> None:
    hf = heavenfall_root()
    OUT.mkdir(parents=True, exist_ok=True)
    copy_ready_glb(hf / "Assets/Resources/Summons/Bonebeast.glb.bytes", OUT / "bonebeast.glb")
    copy_ready_glb(hf / "Assets/Resources/Characters/Noctis.glb.bytes", OUT / "noctis.glb")
    copy_ready_glb(hf / "Assets/Resources/Boss/Cyclops.glb.bytes", OUT / "cyclops.glb")
    blender_fbx_to_glb(
        hf / "Assets/Art/Models/Characters/Aurelion/Aurelion_Animated.fbx",
        hf / "Assets/Art/Models/Characters/Aurelion/Textures/Aurelion_BaseColor.jpg",
        OUT / "aurelion.glb",
    )
    blender_fbx_to_glb(
        hf / "Assets/Art/Models/Characters/Seraphine/Seraphine_Animated.fbx",
        hf / "Assets/Art/Models/Characters/Seraphine/Textures/Seraphine_BaseColor.jpg",
        OUT / "seraphine.glb",
    )
    aurelion = (OUT / "aurelion.glb").read_bytes()
    seraphine = (OUT / "seraphine.glb").read_bytes()
    if aurelion == seraphine:
        raise SystemExit("Seraphine GLB matches Aurelion; refusing to publish the fallback copy")
    pixform = (hf / "Assets/Resources/Characters/Seraphine.glb.bytes").read_bytes()
    if seraphine == pixform:
        raise SystemExit("Seraphine GLB is the Aurelion fallback copy")
    for path in sorted(OUT.glob("*.glb")):
        print(f"{path.name}\t{path.stat().st_size}")


if __name__ == "__main__":
    main()
