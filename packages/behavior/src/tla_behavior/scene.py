"""Room layout validation, grid A* and a deterministic layout solver (spec v0.4 §20.2 step 3, §20.3, gate A4).

Pure Python, no I/O. The room is centred at the origin on the X/Z floor plane. Furniture occupies an
axis-aligned box; a character is a disc of `agent_radius` that walks on a square grid of `grid` metres
(8-connected, no corner cutting). A layout is valid when:

- every item box lies inside the room and does not overlap another item or a fixed collider;
- the spawn point is walkable, and the door is reachable from it;
- every item with an affordance has at least one reachable approach cell next to it.

Everything is deterministic: same input, same result, so the server can be authoritative and tests can
replay. No AI output is trusted here: callers pass plain numbers, and the solver only ever proposes
positions on the grid.
"""

from __future__ import annotations

import heapq
import math
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field

EPS = 1e-9
SQRT2 = math.sqrt(2.0)


@dataclass(frozen=True, slots=True)
class Rect:
    """Axis-aligned box: centre (cx, cz), half extents (hx, hz)."""

    cx: float
    cz: float
    hx: float
    hz: float

    def overlaps(self, o: Rect) -> bool:
        # Touching edges are allowed; only a positive-area intersection counts.
        return abs(self.cx - o.cx) < self.hx + o.hx - EPS and abs(self.cz - o.cz) < self.hz + o.hz - EPS

    def distance_to(self, x: float, z: float) -> float:
        dx = max(abs(x - self.cx) - self.hx, 0.0)
        dz = max(abs(z - self.cz) - self.hz, 0.0)
        return math.hypot(dx, dz)


@dataclass(frozen=True, slots=True)
class RoomSpec:
    width: float
    depth: float
    grid: float = 0.25
    spawn: tuple[float, float] = (0.0, 0.0)
    door: tuple[float, float] | None = None
    agent_radius: float = 0.2
    reach: float = 0.6  # how close the character must stand to use an item
    colliders: tuple[Rect, ...] = ()


@dataclass(frozen=True, slots=True)
class Item:
    """A placed item. `size` is the footprint (w, d) before rotation; yaw rotates it by 90° steps."""

    id: str
    x: float
    z: float
    size: tuple[float, float]
    yaw_deg: float = 0.0
    interactive: bool = False

    def rect(self) -> Rect:
        w, d = self.size
        q = round(self.yaw_deg / 90.0) % 2
        if abs(self.yaw_deg / 90.0 - round(self.yaw_deg / 90.0)) > EPS:
            # Off-axis rotation: use the bounding box of the rotated footprint (conservative).
            a = math.radians(self.yaw_deg)
            c, s = abs(math.cos(a)), abs(math.sin(a))
            return Rect(self.x, self.z, (w * c + d * s) / 2, (w * s + d * c) / 2)
        if q == 1:
            w, d = d, w
        return Rect(self.x, self.z, w / 2, d / 2)


@dataclass(frozen=True, slots=True)
class Violation:
    # layout_out_of_bounds | layout_overlap | layout_blocks_spawn | layout_blocks_door | layout_unreachable
    code: str
    item_id: str | None = None
    other_id: str | None = None


Cell = tuple[int, int]


@dataclass
class Grid:
    room: RoomSpec
    blocked: set[Cell] = field(default_factory=set)
    nx: int = 0
    nz: int = 0

    @classmethod
    def build(cls, room: RoomSpec, rects: Iterable[Rect]) -> Grid:
        g = cls(room)
        g.nx = max(1, int(math.floor(room.width / room.grid + EPS)))
        g.nz = max(1, int(math.floor(room.depth / room.grid + EPS)))
        rects = [*room.colliders, *rects]
        hw, hd, r = room.width / 2, room.depth / 2, room.agent_radius
        for i in range(g.nx):
            for k in range(g.nz):
                x, z = g.center((i, k))
                near_wall = hw - abs(x) < r - EPS or hd - abs(z) < r - EPS
                if near_wall or any(rc.distance_to(x, z) < r - EPS for rc in rects):
                    g.blocked.add((i, k))
        return g

    def center(self, c: Cell) -> tuple[float, float]:
        g = self.room.grid
        return (-self.room.width / 2 + (c[0] + 0.5) * g, -self.room.depth / 2 + (c[1] + 0.5) * g)

    def cell(self, x: float, z: float) -> Cell:
        g = self.room.grid
        i = int(math.floor((x + self.room.width / 2) / g))
        k = int(math.floor((z + self.room.depth / 2) / g))
        return (min(max(i, 0), self.nx - 1), min(max(k, 0), self.nz - 1))

    def free(self, c: Cell) -> bool:
        return 0 <= c[0] < self.nx and 0 <= c[1] < self.nz and c not in self.blocked

    def neighbours(self, c: Cell) -> Iterable[tuple[Cell, float]]:
        i, k = c
        for di, dk in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = (i + di, k + dk)
            if self.free(n):
                yield n, 1.0
        for di, dk in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
            n = (i + di, k + dk)
            # No corner cutting: both orthogonal cells must be free too.
            if self.free(n) and self.free((i + di, k)) and self.free((i, k + dk)):
                yield n, SQRT2

    def reachable_from(self, start: Cell) -> set[Cell]:
        if not self.free(start):
            return set()
        seen, stack = {start}, [start]
        while stack:
            for n, _ in self.neighbours(stack.pop()):
                if n not in seen:
                    seen.add(n)
                    stack.append(n)
        return seen


def astar(grid: Grid, start: Cell, goal: Cell) -> list[Cell] | None:
    """Shortest 8-connected path (octile metric) or None. Ties break on cell order: deterministic."""
    if not grid.free(start) or not grid.free(goal):
        return None

    def h(c: Cell) -> float:
        dx, dz = abs(c[0] - goal[0]), abs(c[1] - goal[1])
        return (dx + dz) + (SQRT2 - 2) * min(dx, dz)

    best: dict[Cell, float] = {start: 0.0}
    came: dict[Cell, Cell] = {}
    heap: list[tuple[float, float, Cell]] = [(h(start), 0.0, start)]
    closed: set[Cell] = set()
    while heap:
        _, g, cur = heapq.heappop(heap)
        if cur in closed:
            continue
        if cur == goal:
            path = [cur]
            while cur in came:
                cur = came[cur]
                path.append(cur)
            return path[::-1]
        closed.add(cur)
        for n, cost in grid.neighbours(cur):
            ng = g + cost
            if ng < best.get(n, math.inf) - EPS:
                best[n] = ng
                came[n] = cur
                heapq.heappush(heap, (ng + h(n), ng, n))
    return None


def path_to_points(grid: Grid, path: Sequence[Cell]) -> list[tuple[float, float]]:
    return [grid.center(c) for c in path]


def approach_cells(grid: Grid, rect: Rect) -> list[Cell]:
    """Free cells from which the character can use an item (within `reach` of its box)."""
    reach = grid.room.reach + grid.room.agent_radius
    out = []
    for i in range(grid.nx):
        for k in range(grid.nz):
            c = (i, k)
            if grid.free(c) and rect.distance_to(*grid.center(c)) <= reach + EPS:
                out.append(c)
    return out


def validate(room: RoomSpec, items: Sequence[Item]) -> list[Violation]:
    """All rule violations of a layout, in a stable order. Empty list = valid."""
    out: list[Violation] = []
    hw, hd = room.width / 2, room.depth / 2
    rects = [(it, it.rect()) for it in items]
    for it, r in rects:
        bad = not all(math.isfinite(v) for v in (it.x, it.z, it.yaw_deg, *it.size))
        if bad or abs(r.cx) + r.hx > hw + EPS or abs(r.cz) + r.hz > hd + EPS:
            out.append(Violation("layout_out_of_bounds", it.id))
    for i, (a, ra) in enumerate(rects):
        for b, rb in rects[i + 1 :]:
            if ra.overlaps(rb):
                out.append(Violation("layout_overlap", a.id, b.id))
        for col in room.colliders:
            if ra.overlaps(col):
                out.append(Violation("layout_overlap", a.id, "shell"))
    if out:
        return out
    grid = Grid.build(room, (r for _, r in rects))
    spawn = grid.cell(*room.spawn)
    if not grid.free(spawn):
        return [Violation("layout_blocks_spawn")]
    region = grid.reachable_from(spawn)
    if room.door is not None and grid.cell(*room.door) not in region:
        out.append(Violation("layout_blocks_door"))
    for it, r in rects:
        if it.interactive and not any(c in region for c in approach_cells(grid, r)):
            out.append(Violation("layout_unreachable", it.id))
    return out


def snap(v: float, grid: float) -> float:
    return round(round(v / grid) * grid, 6)


def solve(
    room: RoomSpec,
    fixed: Sequence[Item],
    wanted: Sequence[Item],
    candidates: dict[str, Sequence[tuple[float, float, float]]] | None = None,
) -> tuple[list[Item], list[str]]:
    """Place `wanted` items around the `fixed` ones. Deterministic greedy search on the grid.

    Each wanted item tries its own (snapped) position first, then any `candidates[id]` (x, z, yaw) such
    as template anchors, then every grid position in rings out from the room centre, yaw 0 then 90.
    An item is kept at the first spot where the whole layout so far stays valid. Returns
    (placed items, ids that could not be placed). Larger items go first so small props fill gaps.
    """
    if validate(room, fixed):
        raise ValueError("fixed items are not a valid layout")
    placed = list(fixed)
    unplaced: list[str] = []
    order = sorted(wanted, key=lambda it: (-(it.size[0] * it.size[1]), it.id))
    g = room.grid
    nx, nz = int(room.width / g), int(room.depth / g)
    ring = sorted(
        (
            (snap(-room.width / 2 + i * g, g), snap(-room.depth / 2 + k * g, g))
            for i in range(1, nx)
            for k in range(1, nz)
        ),
        key=lambda p: (round(math.hypot(*p), 6), p[0], p[1]),
    )
    for it in order:
        tries: list[tuple[float, float, float]] = [(snap(it.x, g), snap(it.z, g), it.yaw_deg)]
        tries += list((candidates or {}).get(it.id, ()))
        tries += [(x, z, yaw) for yaw in (0.0, 90.0) for x, z in ring]
        for x, z, yaw in tries:
            cand = Item(it.id, x, z, it.size, yaw, it.interactive)
            if not validate(room, [*placed, cand]):
                placed.append(cand)
                break
        else:
            unplaced.append(it.id)
    return placed, unplaced
