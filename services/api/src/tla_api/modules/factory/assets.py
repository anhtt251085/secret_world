"""Small, dependency-free helpers for generated assets: GLB inspection and tiny test assets."""

from __future__ import annotations

import json
import struct
import zlib
from dataclasses import dataclass

GLB_MAGIC = b"glTF"


@dataclass(frozen=True)
class GlbStats:
    ok: bool
    reason: str = ""
    bytes: int = 0
    meshes: int = 0
    triangles: int = 0
    textures: int = 0
    vertex_colors: bool = False
    skins: int = 0
    animations: int = 0


def glb_stats(data: bytes) -> GlbStats:
    """Read the GLB JSON chunk only (no geometry decode): enough for the automatic quality gate."""
    if len(data) < 20 or data[:4] != GLB_MAGIC:
        return GlbStats(False, "not_glb", len(data))
    (length,) = struct.unpack_from("<I", data, 8)
    chunk_len, chunk_type = struct.unpack_from("<I4s", data, 12)
    if length != len(data) or chunk_type != b"JSON":
        return GlbStats(False, "corrupt_glb", len(data))
    try:
        g = json.loads(data[20 : 20 + chunk_len])
    except ValueError:
        return GlbStats(False, "corrupt_glb", len(data))
    tris = 0
    vcol = False
    for mesh in g.get("meshes", []):
        for prim in mesh.get("primitives", []):
            if prim.get("mode", 4) != 4:
                continue
            attrs = prim.get("attributes", {})
            vcol = vcol or "COLOR_0" in attrs
            ref = prim.get("indices", attrs.get("POSITION"))
            if ref is not None:
                tris += g["accessors"][ref]["count"] // 3
    meshes = len(g.get("meshes", []))
    return GlbStats(
        ok=meshes > 0,
        reason="" if meshes else "no_mesh",
        bytes=len(data),
        meshes=meshes,
        triangles=tris,
        textures=len(g.get("images", [])),
        vertex_colors=vcol,
        skins=len(g.get("skins", [])),
        animations=len(g.get("animations", [])),
    )


def tiny_png(rgb: tuple[int, int, int], size: int = 8) -> bytes:
    """A flat-colour PNG, for the fake generator and tests."""
    row = b"\x00" + bytes(rgb) * size
    raw = row * size

    def chunk(kind: bytes, body: bytes) -> bytes:
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")
    )


def tiny_glb(rgb: tuple[int, int, int]) -> bytes:
    """A vertex-coloured octahedron as a valid GLB (8 triangles), for the fake generator and tests."""
    pos = [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]
    pos = [(x * 0.3, y * 0.3 + 0.3, z * 0.3) for x, y, z in pos]
    idx = [0, 2, 4, 4, 2, 1, 1, 2, 5, 5, 2, 0, 4, 3, 0, 1, 3, 4, 5, 3, 1, 0, 3, 5]
    col = [tuple(c / 255 for c in rgb) + (1.0,)] * len(pos)
    pbin = b"".join(struct.pack("<3f", *p) for p in pos)
    cbin = b"".join(struct.pack("<4f", *c) for c in col)
    ibin = b"".join(struct.pack("<H", i) for i in idx)
    ibin += b"\x00" * (-len(ibin) % 4)
    blob = pbin + cbin + ibin
    gltf = {
        "asset": {"version": "2.0", "generator": "tla-fake"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "character"}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "COLOR_0": 1}, "indices": 2}]}],
        "buffers": [{"byteLength": len(blob)}],
        "bufferViews": [
            {"buffer": 0, "byteOffset": 0, "byteLength": len(pbin)},
            {"buffer": 0, "byteOffset": len(pbin), "byteLength": len(cbin)},
            {"buffer": 0, "byteOffset": len(pbin) + len(cbin), "byteLength": len(idx) * 2},
        ],
        "accessors": [
            {
                "bufferView": 0,
                "componentType": 5126,
                "count": len(pos),
                "type": "VEC3",
                "min": [-0.3, 0.0, -0.3],
                "max": [0.3, 0.6, 0.3],
            },
            {"bufferView": 1, "componentType": 5126, "count": len(col), "type": "VEC4"},
            {"bufferView": 2, "componentType": 5123, "count": len(idx), "type": "SCALAR"},
        ],
    }
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + len(blob)
    return (
        GLB_MAGIC
        + struct.pack("<II", 2, total)
        + struct.pack("<I4s", len(js), b"JSON")
        + js
        + struct.pack("<I4s", len(blob), b"BIN\x00")
        + blob
    )
