"""Pack a folder of OBJ+MTL pieces (e.g. Kenney's CC0 furniture kit) into one GLB.

Each piece becomes a top-level node named after its file, re-centred so that x/z are centred on
the origin and the lowest point sits at y = 0, and scaled to metres. Materials are shared across
the whole kit by name (wood, carpet, metal, …) so the client can recolour the kit by material
name. Only flat diffuse colours are read: the kit has no textures. Standard library only.
"""

from __future__ import annotations

import json
import struct
from pathlib import Path


def _parse_mtl(path: Path) -> dict[str, tuple[float, float, float]]:
    colors: dict[str, tuple[float, float, float]] = {}
    name = None
    if not path.exists():
        return colors
    for line in path.read_text(errors="replace").splitlines():
        parts = line.split()
        if not parts:
            continue
        if parts[0] == "newmtl":
            name = " ".join(parts[1:])
        elif parts[0] == "Kd" and name:
            r, g, b = (float(v) for v in parts[1:4])
            colors[name] = (r, g, b)
    return colors


def _parse_obj(path: Path) -> dict[str, list[tuple[tuple[float, ...], tuple[float, ...]]]]:
    """Material name -> list of triangle corners (position, normal)."""
    vs: list[tuple[float, ...]] = []
    vns: list[tuple[float, ...]] = []
    out: dict[str, list[tuple[tuple[float, ...], tuple[float, ...]]]] = {}
    mat = "_defaultMat"
    for line in path.read_text(errors="replace").splitlines():
        parts = line.split()
        if not parts:
            continue
        tag = parts[0]
        if tag == "v":
            vs.append(tuple(float(v) for v in parts[1:4]))
        elif tag == "vn":
            vns.append(tuple(float(v) for v in parts[1:4]))
        elif tag in ("usemtl", "usemap"):
            mat = " ".join(parts[1:]) or "_defaultMat"
        elif tag == "f":
            corners = []
            for c in parts[1:]:
                idx = c.split("/")
                vi = int(idx[0])
                ni = int(idx[2]) if len(idx) > 2 and idx[2] else 0
                p = vs[vi - 1 if vi > 0 else vi]
                n = vns[ni - 1 if ni > 0 else ni] if ni else (0.0, 1.0, 0.0)
                corners.append((p, n))
            for i in range(1, len(corners) - 1):  # fan-triangulate
                out.setdefault(mat, []).extend([corners[0], corners[i], corners[i + 1]])
    return out


def _srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def pack(obj_paths: list[Path], dest: Path, scale: float = 0.1) -> dict[str, list[float]]:
    """Write the GLB; returns each piece's size [x, y, z] in metres."""
    colors: dict[str, tuple[float, float, float]] = {}
    pieces: list[tuple[str, dict]] = []
    for p in obj_paths:
        colors.update({k: v for k, v in _parse_mtl(p.with_suffix(".mtl")).items() if k not in colors})
        pieces.append((p.stem, _parse_obj(p)))

    material_names = sorted({m for _, prims in pieces for m in prims})
    mat_index = {m: i for i, m in enumerate(material_names)}
    materials = [
        {
            "name": m,
            "pbrMetallicRoughness": {
                "baseColorFactor": [*(_srgb_to_linear(c) for c in colors.get(m, (0.8, 0.8, 0.8))), 1.0],
                "metallicFactor": 0.0,
                "roughnessFactor": 0.8,
            },
        }
        for m in material_names
    ]

    blob = bytearray()
    views: list[dict] = []
    accessors: list[dict] = []
    meshes: list[dict] = []
    nodes: list[dict] = []
    sizes: dict[str, list[float]] = {}

    def add_view(data: bytes, target: int) -> int:
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), "target": target})
        blob.extend(data)
        return len(views) - 1

    for name, prims in pieces:
        allp = [c[0] for tris in prims.values() for c in tris]
        if not allp:
            continue
        lo = [min(p[i] for p in allp) for i in range(3)]
        hi = [max(p[i] for p in allp) for i in range(3)]
        cx, cz = (lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2
        sizes[name] = [round((hi[i] - lo[i]) * scale, 4) for i in range(3)]
        gl_prims = []
        for mat, tris in prims.items():
            pos = [((p[0] - cx) * scale, (p[1] - lo[1]) * scale, (p[2] - cz) * scale) for p, _ in tris]
            nor = [n for _, n in tris]
            pmin = [min(v[i] for v in pos) for i in range(3)]
            pmax = [max(v[i] for v in pos) for i in range(3)]
            pv = add_view(b"".join(struct.pack("<3f", *v) for v in pos), 34962)
            nv = add_view(b"".join(struct.pack("<3f", *v) for v in nor), 34962)
            accessors.append(
                {
                    "bufferView": pv,
                    "componentType": 5126,
                    "count": len(pos),
                    "type": "VEC3",
                    "min": pmin,
                    "max": pmax,
                }
            )
            accessors.append({"bufferView": nv, "componentType": 5126, "count": len(nor), "type": "VEC3"})
            gl_prims.append(
                {
                    "attributes": {"POSITION": len(accessors) - 2, "NORMAL": len(accessors) - 1},
                    "material": mat_index[mat],
                }
            )
        meshes.append({"name": name, "primitives": gl_prims})
        nodes.append({"name": name, "mesh": len(meshes) - 1})

    gltf = {
        "asset": {"version": "2.0", "generator": "secret_world obj_kit.py"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": len(blob)}],
        "extras": {"sizes": sizes},
    }
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    blob += b"\0" * (-len(blob) % 4)
    total = 12 + 8 + len(js) + 8 + len(blob)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with dest.open("wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        f.write(struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))
    return sizes
