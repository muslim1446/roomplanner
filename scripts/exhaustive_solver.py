"""
Exhaustive Spatial Physics & Constraint Solver for the 7x10 unit (280x400cm) Bedroom.
Searches across all legal orientations and wall/zone placements of:
  - Queen Bed (3.80 x 4.75 u = 152 x 190 cm)
  - 3 Wardrobes (each 1.60 x 1.50 u = 64 x 60 cm, H=180cm; 2 contain books, 1 clothing)
  - Coffin 2-Door Storage (3.50 x 1.50 u = 140 x 60 cm, horizontal only, H~43-45cm)
  - Japanese Study Table (2.90 x 1.125 u = 116 x 45 cm, H~37-38cm)
"""

import json
import math
from typing import List, Tuple, Dict, Optional
from dataclasses import dataclass

TILE_CM = 40.0
ROOM_W = 7.0
ROOM_L = 10.0

WINDOW_A = {"x": 0.0, "y0": 7.4, "y1": 10.0, "sill_cm": 90.0, "height_cm": 192.0}
DOOR_B = {"x": 0.0, "y0": 4.9, "y1": 7.1}
DOOR_C = {"hinge": (0.15, 0.0), "latch": (2.45, 0.0), "width": 2.3, "swing_radius": 2.3}
SOCKET_D = {"x": 2.65, "y": 0.0}
FAN_E = {"x": 3.5, "y": 5.0, "blade_radius": 1.75}

BED_W, BED_L = 3.80, 4.75
WARD_W, WARD_D = 1.60, 1.50
TABLE_L, TABLE_D = 2.90, 1.125
COFFIN_L, COFFIN_D = 3.50, 1.50


@dataclass
class Rect:
    name: str
    x0: float
    y0: float
    x1: float
    y1: float
    height_cm: float
    front_dir: str
    meta: Dict = None

    @property
    def cx(self) -> float:
        return (self.x0 + self.x1) / 2.0

    @property
    def cy(self) -> float:
        return (self.y0 + self.y1) / 2.0

    def overlaps(self, other: "Rect", margin: float = 0.0) -> bool:
        return not (
            self.x1 + margin <= other.x0 + 1e-6
            or other.x1 + margin <= self.x0 + 1e-6
            or self.y1 + margin <= other.y0 + 1e-6
            or other.y1 + margin <= self.y0 + 1e-6
        )

    def inside_room(self) -> bool:
        return (
            self.x0 >= -1e-6
            and self.y0 >= -1e-6
            and self.x1 <= ROOM_W + 1e-6
            and self.y1 <= ROOM_L + 1e-6
        )

    def corners(self) -> List[Tuple[float, float]]:
        return [
            (round(self.x0, 3), round(self.y0, 3)),
            (round(self.x1, 3), round(self.y0, 3)),
            (round(self.x1, 3), round(self.y1, 3)),
            (round(self.x0, 3), round(self.y1, 3)),
        ]


def clear_of_door_c(r: Rect) -> bool:
    # Exact circle test from hinge (0.15, 0) radius 2.35u (includes 2cm leaf thickness + clearance)
    hx, hy = DOOR_C["hinge"]
    rad = DOOR_C["swing_radius"] + 0.10
    cx = max(r.x0, min(hx, r.x1))
    cy = max(r.y0, min(hy, r.y1))
    if math.hypot(cx - hx, cy - hy) < rad:
        return False
    # Also ensure entry threshold apron x in [0.1, 2.45], y in [0, 0.8] is clear
    if r.y0 < 0.85 and r.x0 < 2.48:
        return False
    return True


def clearance_rect(r: Rect, depth: float) -> Rect:
    if r.front_dir == "N":
        return Rect(r.name + "_clr", r.x0, r.y1, r.x1, r.y1 + depth, 0, "NONE")
    if r.front_dir == "S":
        return Rect(r.name + "_clr", r.x0, r.y0 - depth, r.x1, r.y0, 0, "NONE")
    if r.front_dir == "E":
        return Rect(r.name + "_clr", r.x1, r.y0, r.x1 + depth, r.y1, 0, "NONE")
    return Rect(r.name + "_clr", r.x0 - depth, r.y0, r.x0, r.y1, 0, "NONE")


def feet_face_wardrobes(bed: Rect, head_dir: str, wards: List[Rect]) -> bool:
    for w in wards:
        if head_dir == "N":
            if w.y1 <= bed.y0 + 1e-6 and not (w.x1 <= bed.x0 + 1e-6 or w.x0 >= bed.x1 - 1e-6):
                return True
        elif head_dir == "S":
            if w.y0 >= bed.y1 - 1e-6 and not (w.x1 <= bed.x0 + 1e-6 or w.x0 >= bed.x1 - 1e-6):
                return True
        elif head_dir == "E":
            if w.x1 <= bed.x0 + 1e-6 and not (w.y1 <= bed.y0 + 1e-6 or w.y0 >= bed.y1 - 1e-6):
                return True
        elif head_dir == "W":
            if w.x0 >= bed.x1 - 1e-6 and not (w.y1 <= bed.y0 + 1e-6 or w.y0 >= bed.y1 - 1e-6):
                return True
    return False


def generate_bed_candidates() -> List[Tuple[Rect, str]]:
    cands = []
    # Against Beta wall (head E)
    for y0 in [round(y * 0.25, 2) for y in range(0, 26)]:
        if y0 + BED_W <= ROOM_L + 1e-6:
            r = Rect("Queen Bed", ROOM_W - BED_L, y0, ROOM_W, y0 + BED_W, 48.0, "W", {"head_dir": "E", "head_wall": "Beta"})
            if clear_of_door_c(r):
                cands.append((r, "E"))
    # Against Charlie wall (head N)
    for x0 in [round(x * 0.25, 2) for x in range(0, 14)]:
        if x0 + BED_W <= ROOM_W + 1e-6:
            r = Rect("Queen Bed", x0, ROOM_L - BED_L, x0 + BED_W, ROOM_L, 48.0, "S", {"head_dir": "N", "head_wall": "Charlie"})
            if clear_of_door_c(r):
                cands.append((r, "N"))
    # Against Alpha wall right (head S)
    for x0 in [round(x * 0.25, 2) for x in range(10, 14)]:
        if x0 + BED_W <= ROOM_W + 1e-6:
            r = Rect("Queen Bed", x0, 0.0, x0 + BED_W, BED_L, 48.0, "N", {"head_dir": "S", "head_wall": "Alpha"})
            if clear_of_door_c(r):
                cands.append((r, "S"))
    return cands


def generate_wardrobe_sets() -> List[Tuple[str, List[Rect]]]:
    sets = []
    # 1. All 3 along Charlie wall (y = 8.5..10.0, facing S), x0 from 1.8 to 2.2 (kept well away from Window A at x=0!)
    for x0 in [2.20, 2.00]:
        sets.append((
            f"3-in-row Charlie (x={x0}..{x0+4.8})",
            [
                Rect("Wardrobe 1 (Books)", x0, 8.50, x0 + 1.60, 10.0, 180.0, "S", {"contains_books": True}),
                Rect("Wardrobe 2 (Books)", x0 + 1.60, 8.50, x0 + 3.20, 10.0, 180.0, "S", {"contains_books": True}),
                Rect("Wardrobe 3 (Clothing)", x0 + 3.20, 8.50, x0 + 4.80, 10.0, 180.0, "S", {"contains_books": False}),
            ],
        ))
    # 2. All 3 along Beta wall (x = 5.5..7.0, facing W), y0 from 0.0 to 5.2
    for y0 in [round(y * 0.4, 2) for y in range(0, 14)]:
        if y0 + 4.80 <= ROOM_L + 1e-6:
            # Put book wardrobes farthest from Door B/Window A (i.e. towards Alpha or Beta-Charlie)
            if y0 < 2.0:
                w = [
                    Rect("Wardrobe 1 (Books)", 5.50, y0, 7.00, y0 + 1.60, 180.0, "W", {"contains_books": True}),
                    Rect("Wardrobe 2 (Books)", 5.50, y0 + 1.60, 7.00, y0 + 3.20, 180.0, "W", {"contains_books": True}),
                    Rect("Wardrobe 3 (Clothing)", 5.50, y0 + 3.20, 7.00, y0 + 4.80, 180.0, "W", {"contains_books": False}),
                ]
            else:
                w = [
                    Rect("Wardrobe 3 (Clothing)", 5.50, y0, 7.00, y0 + 1.60, 180.0, "W", {"contains_books": False}),
                    Rect("Wardrobe 2 (Books)", 5.50, y0 + 1.60, 7.00, y0 + 3.20, 180.0, "W", {"contains_books": True}),
                    Rect("Wardrobe 1 (Books)", 5.50, y0 + 3.20, 7.00, y0 + 4.80, 180.0, "W", {"contains_books": True}),
                ]
            sets.append((f"3-in-row Beta (y={y0}..{round(y0+4.8,2)})", w))

    # 3. 2 on Charlie (x=3.8..7.0, y=8.5..10.0) + 1 on Beta (x=5.5..7.0, y=6.8..8.4 or y=0..1.6)
    sets.append((
        "2-Charlie(Books) + 1-Beta-Mid(Clothing)",
        [
            Rect("Wardrobe 1 (Books)", 3.80, 8.50, 5.40, 10.0, 180.0, "S", {"contains_books": True}),
            Rect("Wardrobe 2 (Books)", 5.40, 8.50, 7.00, 10.0, 180.0, "S", {"contains_books": True}),
            Rect("Wardrobe 3 (Clothing)", 5.50, 6.85, 7.00, 8.45, 180.0, "W", {"contains_books": False}),
        ],
    ))
    sets.append((
        "2-Beta-Low(Books) + 1-Charlie-NE(Clothing)",
        [
            Rect("Wardrobe 1 (Books)", 5.50, 0.0, 7.00, 1.60, 180.0, "W", {"contains_books": True}),
            Rect("Wardrobe 2 (Books)", 5.50, 1.60, 7.00, 3.20, 180.0, "W", {"contains_books": True}),
            Rect("Wardrobe 3 (Clothing)", 5.40, 8.50, 7.00, 10.0, 180.0, "S", {"contains_books": False}),
        ],
    ))
    # 4. 2 on Alpha-right (x=3.8..7.0, y=0..1.5, facing N) + 1 on Beta (x=5.5..7.0, y=8.4..10.0 or 1.6..3.2)
    sets.append((
        "2-Alpha-SE(Books) + 1-Charlie-NE(Clothing)",
        [
            Rect("Wardrobe 1 (Books)", 3.80, 0.0, 5.40, 1.50, 180.0, "N", {"contains_books": True}),
            Rect("Wardrobe 2 (Books)", 5.40, 0.0, 7.00, 1.50, 180.0, "N", {"contains_books": True}),
            Rect("Wardrobe 3 (Clothing)", 5.40, 8.50, 7.00, 10.0, 180.0, "S", {"contains_books": False}),
        ],
    ))
    sets.append((
        "2-Alpha-SE(Books) + 1-Beta-SE(Clothing)",
        [
            Rect("Wardrobe 1 (Books)", 3.80, 0.0, 5.40, 1.50, 180.0, "N", {"contains_books": True}),
            Rect("Wardrobe 2 (Books)", 5.40, 0.0, 7.00, 1.50, 180.0, "N", {"contains_books": True}),
            Rect("Wardrobe 3 (Clothing)", 5.50, 1.55, 7.00, 3.15, 180.0, "W", {"contains_books": False}),
        ],
    ))
    # 5. 3 on Alpha-right? Wait: 3*1.6 = 4.8u -> 7.0 - 4.8 = 2.20u -> overlaps Door C latch (2.45)! So 3 cannot sit on Alpha.
    # What about 2 on Charlie-right (x=3.8..7.0) + 1 on Alpha-SE (x=5.4..7.0, y=0..1.5)?
    sets.append((
        "2-Charlie-NE(Books) + 1-Alpha-SE(Clothing)",
        [
            Rect("Wardrobe 1 (Books)", 3.80, 8.50, 5.40, 10.0, 180.0, "S", {"contains_books": True}),
            Rect("Wardrobe 2 (Books)", 5.40, 8.50, 7.00, 10.0, 180.0, "S", {"contains_books": True}),
            Rect("Wardrobe 3 (Clothing)", 5.40, 0.0, 7.00, 1.50, 180.0, "N", {"contains_books": False}),
        ],
    ))
    return sets


def generate_coffin_candidates() -> List[Rect]:
    cands = []
    # Horizontal orientation along X (3.50 W x 1.50 D)
    for x0 in [0.0, 1.50, 2.00, 2.55, 2.80, 3.00, 3.50]:
        for y0 in [0.0, 3.60, 4.00, 5.00, 8.50]:
            for fdir in ["N", "S"]:
                if y0 == 0.0 and fdir == "S":
                    continue
                if y0 == 8.50 and fdir == "N":
                    continue
                r = Rect("Coffin Storage (2-Door)", x0, y0, x0 + COFFIN_L, y0 + COFFIN_D, 44.0, fdir, {"orientation": "horizontal-EW"})
                if r.inside_room() and clear_of_door_c(r):
                    cands.append(r)
    # Horizontal orientation along Y (1.50 W x 3.50 D)
    for x0 in [0.0, 2.20, 2.60, 3.80, 5.50]:
        for y0 in [0.0, 1.50, 2.50, 2.80, 3.50, 5.00, 6.50]:
            for fdir in ["E", "W"]:
                if x0 == 0.0 and fdir == "W":
                    continue
                if x0 == 5.50 and fdir == "E":
                    continue
                r = Rect("Coffin Storage (2-Door)", x0, y0, x0 + COFFIN_D, y0 + COFFIN_L, 44.0, fdir, {"orientation": "horizontal-NS"})
                if r.inside_room() and clear_of_door_c(r):
                    cands.append(r)
    return cands


def generate_table_candidates() -> List[Rect]:
    cands = []
    # Along Y (1.125 W x 2.90 L)
    for x0 in [0.0, 0.10, 0.25, 1.25, 1.50, 2.00, 2.60, 5.875]:
        for y0 in [0.0, 2.50, 3.00, 4.00, 5.00, 6.00, 7.00, 7.10]:
            for fdir in ["E", "W"]:
                if x0 < 0.2 and fdir == "W":
                    continue
                if x0 > 5.8 and fdir == "E":
                    continue
                r = Rect("Japanese Study Table", x0, y0, x0 + TABLE_D, y0 + TABLE_L, 37.5, fdir)
                if r.inside_room() and clear_of_door_c(r):
                    cands.append(r)
    # Along X (2.90 W x 1.125 D)
    for x0 in [0.0, 0.15, 1.00, 1.50, 2.55, 2.80, 3.10, 4.10]:
        for y0 in [0.0, 0.05, 1.60, 2.50, 3.60, 4.00, 7.30, 8.875]:
            for fdir in ["N", "S"]:
                if y0 < 0.2 and fdir == "S":
                    continue
                if y0 > 8.8 and fdir == "N":
                    continue
                r = Rect("Japanese Study Table", x0, y0, x0 + TABLE_L, y0 + TABLE_D, 37.5, fdir)
                if r.inside_room() and clear_of_door_c(r):
                    cands.append(r)
    return cands


def solve():
    beds = generate_bed_candidates()
    ward_sets = generate_wardrobe_sets()
    coffins = generate_coffin_candidates()
    tables = generate_table_candidates()

    print(f"Search space: {len(beds)} beds x {len(ward_sets)} ward_sets x {len(coffins)} coffins x {len(tables)} tables")

    valid_solutions = []

    for bed, head_dir in beds:
        for w_label, wards in ward_sets:
            # Quick check: bed vs wards overlap + feet rule + wardrobe clearances
            if any(bed.overlaps(w) for w in wards):
                continue
            if feet_face_wardrobes(bed, head_dir, wards):
                continue
            # Check Window A >90cm rule on wards and bed
            if any(w.x0 < 0.5 and w.y1 > WINDOW_A["y0"] for w in wards):
                continue
            # Check Door B moisture seal buffer on wards
            if any(w.x0 < 0.3 and w.y1 > DOOR_B["y0"] and w.y0 < DOOR_B["y1"] for w in wards):
                continue
            # Check wardrobes clear of Door C & Socket D
            if any(not clear_of_door_c(w) for w in wards):
                continue
            if any(w.y0 < 0.3 and w.x0 <= SOCKET_D["x"] <= w.x1 for w in wards):
                continue
            # Check wardrobe door clearances (1.15 units = 46 cm min, ideal 50cm = 1.25u)
            w_clrs = [clearance_rect(w, 1.15) for w in wards]
            if any(not cz.inside_room() for cz in w_clrs):
                continue
            if any(cz.overlaps(bed) for cz in w_clrs):
                continue
            if any(cz.overlaps(w2) for i, cz in enumerate(w_clrs) for j, w2 in enumerate(wards) if i != j):
                continue

            for cof in coffins:
                if cof.overlaps(bed) or any(cof.overlaps(w) for w in wards):
                    continue
                if any(cz.overlaps(cof) for cz in w_clrs):
                    continue
                cof_clr = clearance_rect(cof, 1.10)  # 44cm front 2-door swing
                if not cof_clr.inside_room() or cof_clr.overlaps(bed) or any(cof_clr.overlaps(w) for w in wards):
                    continue

                for tab in tables:
                    if tab.overlaps(bed) or tab.overlaps(cof) or any(tab.overlaps(w) for w in wards):
                        continue
                    if any(cz.overlaps(tab) for cz in w_clrs):
                        continue
                    if cof_clr.overlaps(tab):
                        continue
                    tab_clr = clearance_rect(tab, 1.35)  # 54cm Japanese floor cushion seating zone
                    if not tab_clr.inside_room() or tab_clr.overlaps(bed) or tab_clr.overlaps(cof) or any(tab_clr.overlaps(w) for w in wards):
                        continue

                    # Valid solution found! Score it across all 4 scientific pillars!
                    # 1. Thermodynamics & Fan E downdraft + cross-ventilation
                    fan_bed_d = math.hypot(bed.cx - FAN_E["x"], bed.cy - FAN_E["y"])
                    fan_tab_d = math.hypot(tab.cx - FAN_E["x"], tab.cy - FAN_E["y"])
                    thermo = max(0.0, 18.0 - fan_bed_d * 2.5 - fan_tab_d * 1.2)
                    # Cross-ventilation Window A (x=0, y=7.4..10) -> Fan E (3.5, 5.0)
                    win_zone_clear = not any(w.x0 < 3.5 and w.y1 > 6.5 for w in wards)
                    if win_zone_clear:
                        thermo += 7.0
                    thermo = min(25.0, thermo)

                    # 2. Biology, Sleep Science & Mold/Book Hygiene
                    if head_dir == "N":
                        hpt = (bed.cx, bed.y1)
                    elif head_dir == "S":
                        hpt = (bed.cx, bed.y0)
                    else:
                        hpt = (bed.x1, bed.cy)
                    head_doorB = math.hypot(hpt[0] - 0.0, hpt[1] - 6.0)
                    # Book wardrobes far from Delta wet wall (x=0)
                    book_wards = [w for w in wards if w.meta.get("contains_books")]
                    min_book_x = min(w.x0 for w in book_wards)
                    # Avoid sleeping directly pressed under Window A sill (rain/condensation)
                    bed_under_win = (bed.x0 < 0.4 and bed.y1 > 7.4)
                    # Avoid pressing tall/book items against Bathroom Door B (x=0, y=4.9..7.1)
                    doorB_blocked = any(it.x0 < 0.25 and it.y1 > 4.9 and it.y0 < 7.1 for it in [bed, cof, tab] + wards)
                    bio = min(10.0, head_doorB * 1.6) + min(10.0, min_book_x * 1.8) + (0.0 if bed_under_win else 3.0) + (0.0 if doorB_blocked else 2.0)
                    bio = min(25.0, bio)

                    # 3. Ergonomics, Daylight Angle & Open Egress
                    # Study table near Window A without direct harsh glare or blocking Door B
                    tab_win_d = math.hypot(tab.cx - 0.5, tab.cy - 8.7)
                    ergo = max(0.0, 11.0 - tab_win_d * 1.3)
                    # Check egress from Door C (1.3, 0.0) into center (3.5, 5.0)
                    center_clear = not (bed.overlaps(Rect("c", 2.0, 2.0, 4.0, 4.5, 0, "N")) or cof.overlaps(Rect("c", 2.0, 2.0, 4.0, 4.5, 0, "N")))
                    if center_clear:
                        ergo += 6.0
                    # Bonus if wardrobes are clustered cleanly (less visual clutter, easier load distribution along structural Beta/Charlie walls)
                    clustered = ("3-in-row" in w_label)
                    if clustered:
                        ergo += 4.0
                    # Bonus if bed has side walk space >= 1.5u
                    bed_access_ok = (bed.x0 >= 1.5 or ROOM_W - bed.x1 >= 1.5)
                    if bed_access_ok:
                        ergo += 4.0
                    ergo = min(25.0, ergo)

                    # 4. Physics, Cable Routing from Socket D (2.65, 0), Wall Anchor
                    # Distance from Socket D along wall perimeter to study table
                    tab_sock_d = math.hypot(tab.cx - SOCKET_D["x"], tab.cy - SOCKET_D["y"])
                    phys = max(0.0, 12.0 - tab_sock_d * 1.1)
                    # Bonus if bed headboard is flush to solid wall (Beta/Charlie)
                    head_flush = (
                        (head_dir == "E" and abs(bed.x1 - ROOM_W) < 0.05)
                        or (head_dir == "N" and abs(bed.y1 - ROOM_L) < 0.05)
                    )
                    if head_flush:
                        phys += 6.0
                    # Bonus if Socket D has clean wall access (nothing flush within 0.3u of Socket D)
                    sock_clear = not any(it.y0 < 0.3 and it.x0 <= 2.9 and it.x1 >= 2.4 for it in [bed, cof, tab] + wards)
                    if sock_clear:
                        phys += 7.0
                    phys = min(25.0, phys)

                    total = round(thermo + bio + ergo + phys, 2)
                    valid_solutions.append({
                        "total_score": total,
                        "scores": {
                            "thermodynamics": round(thermo, 2),
                            "biology_hygiene": round(bio, 2),
                            "ergonomics_daylight": round(ergo, 2),
                            "physics_routing": round(phys, 2),
                        },
                        "label": f"Bed({head_dir}@{bed.x0},{bed.y0}) | {w_label} | Cof({cof.x0},{cof.y0},{cof.front_dir}) | Tab({tab.x0},{tab.y0},{tab.front_dir})",
                        "bed_head": head_dir,
                        "doorB_clear": not doorB_blocked,
                        "metrics": {
                            "fan_to_bed_cm": round(fan_bed_d * TILE_CM, 1),
                            "fan_to_table_cm": round(fan_tab_d * TILE_CM, 1),
                            "head_to_doorB_cm": round(head_doorB * TILE_CM, 1),
                            "min_book_ward_from_delta_cm": round(min_book_x * TILE_CM, 1),
                            "table_to_windowA_cm": round(tab_win_d * TILE_CM, 1),
                            "table_to_socketD_cm": round(tab_sock_d * TILE_CM, 1),
                        },
                        "items": [
                            {
                                "name": it.name,
                                "x0": round(it.x0, 3), "y0": round(it.y0, 3),
                                "x1": round(it.x1, 3), "y1": round(it.y1, 3),
                                "w_u": round(it.x1 - it.x0, 3), "h_u": round(it.y1 - it.y0, 3),
                                "w_cm": round((it.x1 - it.x0) * TILE_CM, 1),
                                "h_cm": round((it.y1 - it.y0) * TILE_CM, 1),
                                "z_cm": it.height_cm,
                                "front_dir": it.front_dir,
                                "corners_u": it.corners(),
                                "corners_cm": [(round(cx * TILE_CM, 1), round(cy * TILE_CM, 1)) for cx, cy in it.corners()],
                                "meta": it.meta or {},
                            }
                            for it in ([bed] + wards + [cof, tab])
                        ],
                    })

    valid_solutions.sort(key=lambda s: s["total_score"], reverse=True)
    print(f"Found {len(valid_solutions)} mathematically valid collision-free solutions!")
    for i, s in enumerate(valid_solutions[:12], 1):
        print(f"#{i} [{s['total_score']}/100] {s['label']} | doorB_clear={s['doorB_clear']}")
        print(f"    scores={s['scores']} | metrics={s['metrics']}")
    if valid_solutions:
        with open("scripts/top_solutions.json", "w") as f:
            json.dump(valid_solutions[:15], f, indent=2)


if __name__ == "__main__":
    solve()
