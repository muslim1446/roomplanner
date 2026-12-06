"""
Room Spatial Physics, Thermodynamics, Biology & Ergonomics Optimizer
Room: 7.0 units (280 cm) W x 10.0 units (400 cm) L
1 unit = 40 cm x 40 cm floor tile (1600 cm^2). Total = 11.2 m^2.
Coordinate System (Cartesian):
  Origin (0, 0) = Bottom-Left corner (Alpha-Delta intersection)
  X: 0 -> 7.0 units (0 -> 280 cm), Delta wall at x=0, Beta wall at x=7.0
  Y: 0 -> 10.0 units (0 -> 400 cm), Alpha wall at y=0, Charlie wall at y=10.0
"""

import json
import math
from dataclasses import dataclass, asdict
from typing import List, Tuple, Dict, Optional

TILE_CM = 40.0
ROOM_W = 7.0    # 280 cm
ROOM_L = 10.0   # 400 cm

# Fixed Architectural Features (in units)
# A: Window on Delta (x=0), flush to Charlie (y=10.0), width 2.6 units
WINDOW_A = {"x": 0.0, "y0": 7.4, "y1": 10.0, "sill_cm": 90.0, "height_cm": 192.0}
# B: Unused Bathroom Door on Delta (x=0), below Window A, width 2.2 units
DOOR_B = {"x": 0.0, "y0": 4.9, "y1": 7.1}
# C: Main Entrance Door on Alpha (y=0), left side, width 2.3 units, swings INWARD LEFT
DOOR_C = {"hinge": (0.15, 0.0), "latch": (2.45, 0.0), "width": 2.3, "swing_radius": 2.3}
# D: Single Power Socket on Alpha (y=0), immediately right of Door C
SOCKET_D = {"x": 2.65, "y": 0.0}
# E: Ceiling Fan at exact geometric center
FAN_E = {"x": 3.5, "y": 5.0, "blade_radius": 1.75}  # ~140cm diameter (55-56")

# Furniture Dimensions (width, depth) in units
BED_W, BED_L = 152.0 / TILE_CM, 190.0 / TILE_CM        # 3.80 x 4.75
WARD_W, WARD_D = 1.60, 60.0 / TILE_CM                   # 1.60 x 1.50 (64 x 60 cm)
TABLE_L, TABLE_D = 2.90, 45.0 / TILE_CM                 # 2.90 x 1.125 (116 x 45 cm)
COFFIN_L, COFFIN_D = 3.50, 60.0 / TILE_CM               # 3.50 x 1.50 (140 x 60 cm)


@dataclass
class Rect:
    name: str
    x0: float
    y0: float
    x1: float
    y1: float
    height_cm: float
    front_dir: str  # 'N' (+y), 'S' (-y), 'E' (+x), 'W' (-x), or 'ALL'/'FOOT_DIR'
    meta: Dict = None

    @property
    def cx(self) -> float:
        return (self.x0 + self.x1) / 2.0

    @property
    def cy(self) -> float:
        return (self.y0 + self.y1) / 2.0

    @property
    def area(self) -> float:
        return (self.x1 - self.x0) * (self.y1 - self.y0)

    def overlaps(self, other: "Rect", margin: float = 0.0) -> bool:
        return not (
            self.x1 + margin <= other.x0 + 1e-9
            or other.x1 + margin <= self.x0 + 1e-9
            or self.y1 + margin <= other.y0 + 1e-9
            or other.y1 + margin <= self.y0 + 1e-9
        )

    def inside_room(self) -> bool:
        return (
            self.x0 >= -1e-9
            and self.y0 >= -1e-9
            and self.x1 <= ROOM_W + 1e-9
            and self.y1 <= ROOM_L + 1e-9
        )

    def corners(self) -> List[Tuple[float, float]]:
        return [
            (round(self.x0, 4), round(self.y0, 4)),  # Foot 1: Bottom-Left
            (round(self.x1, 4), round(self.y0, 4)),  # Foot 2: Bottom-Right
            (round(self.x1, 4), round(self.y1, 4)),  # Foot 3: Top-Right
            (round(self.x0, 4), round(self.y1, 4)),  # Foot 4: Top-Left
        ]


def rect_clear_of_door_c(r: Rect) -> bool:
    """Ensure rectangle does not intersect the left-swinging Door C quarter-circle sweep."""
    hx, hy = DOOR_C["hinge"]
    rad = DOOR_C["swing_radius"] + 0.15  # 6cm safety threshold clearance
    # Closest point on rect to hinge
    cx = max(r.x0, min(hx, r.x1))
    cy = max(r.y0, min(hy, r.y1))
    # Also ensure entry apron x in [0, 2.55], y in [0, 2.45] is unobstructed
    dist = math.hypot(cx - hx, cy - hy)
    if dist < rad and r.x0 < hx + rad and r.y0 < hy + rad:
        # Check if strictly inside quarter circle x >= hx - 0.15, y >= 0
        if cx >= 0 and cy >= 0:
            return False
    return True


def clearance_zone(r: Rect, depth: float) -> Optional[Rect]:
    if r.front_dir == "N":
        return Rect(r.name + "_clr", r.x0, r.y1, r.x1, r.y1 + depth, 0, "NONE")
    if r.front_dir == "S":
        return Rect(r.name + "_clr", r.x0, r.y0 - depth, r.x1, r.y0, 0, "NONE")
    if r.front_dir == "E":
        return Rect(r.name + "_clr", r.x1, r.y0, r.x1 + depth, r.y1, 0, "NONE")
    if r.front_dir == "W":
        return Rect(r.name + "_clr", r.x0 - depth, r.y0, r.x0, r.y1, 0, "NONE")
    return None


def feet_face_wardrobes(bed: Rect, head_dir: str, wardrobes: List[Rect]) -> bool:
    """
    Constraint: 'Ensure the bed is oriented so that my feet do not face directly
    toward the wardrobes when sleeping.'
    If head is at N, feet point S (y < bed.y0, x overlaps [bed.x0, bed.x1]).
    If head is at S, feet point N (y > bed.y1, x overlaps [bed.x0, bed.x1]).
    If head is at E, feet point W (x < bed.x0, y overlaps [bed.y0, bed.y1]).
    If head is at W, feet point E (x > bed.x1, y overlaps [bed.y0, bed.y1]).
    """
    for w in wardrobes:
        if head_dir == "N":
            if w.y1 <= bed.y0 + 1e-6 and not (w.x1 <= bed.x0 or w.x0 >= bed.x1):
                return True
        elif head_dir == "S":
            if w.y0 >= bed.y1 - 1e-6 and not (w.x1 <= bed.x0 or w.x0 >= bed.x1):
                return True
        elif head_dir == "E":
            if w.x1 <= bed.x0 + 1e-6 and not (w.y1 <= bed.y0 or w.y0 >= bed.y1):
                return True
        elif head_dir == "W":
            if w.x0 >= bed.x1 - 1e-6 and not (w.y1 <= bed.y0 or w.y0 >= bed.y1):
                return True
    return False


def evaluate_candidate(
    bed: Rect,
    bed_head: str,
    wardrobes: List[Rect],
    table: Rect,
    coffin: Rect,
    label: str,
) -> Dict:
    items = [bed] + wardrobes + [table, coffin]

    # 1. Hard bounds & collision check
    for it in items:
        if not it.inside_room():
            return {"valid": False, "reason": f"{it.name} outside room", "label": label}
        if not rect_clear_of_door_c(it):
            return {"valid": False, "reason": f"{it.name} blocks Door C swing", "label": label}

    for i in range(len(items)):
        for j in range(i + 1, len(items)):
            if items[i].overlaps(items[j]):
                return {
                    "valid": False,
                    "reason": f"Collision: {items[i].name} vs {items[j].name}",
                    "label": label,
                }

    # 2. Check Window A obstruction by tall items (> 90 cm)
    for it in items:
        if it.height_cm > WINDOW_A["sill_cm"]:
            if it.x0 < 0.8 and it.y1 > WINDOW_A["y0"] and it.y0 < WINDOW_A["y1"]:
                return {
                    "valid": False,
                    "reason": f"{it.name} ({it.height_cm}cm) blocks Window A (>90cm sill)",
                    "label": label,
                }

    # 3. Check Unused Bathroom Door B moisture/seal buffer (>= 0.15u if tall book wardrobe)
    for it in wardrobes:
        if it.x0 < 0.2 and it.y1 > DOOR_B["y0"] and it.y0 < DOOR_B["y1"]:
            return {"valid": False, "reason": f"{it.name} pressed against wet Bathroom Door B", "label": label}

    # 4. Check Feet-do-not-face-wardrobes constraint
    if feet_face_wardrobes(bed, bed_head, wardrobes):
        return {"valid": False, "reason": "Bed feet face directly toward wardrobes", "label": label}

    # 5. Check operational clearances (wardrobe doors 1.25u=50cm, table seating 1.50u=60cm, coffin doors 1.15u=46cm)
    clr_zones = []
    for w in wardrobes:
        cz = clearance_zone(w, 1.25)
        if cz:
            if not cz.inside_room():
                return {"valid": False, "reason": f"{w.name} door swings out of room", "label": label}
            for other in items:
                if other is not w and cz.overlaps(other):
                    return {"valid": False, "reason": f"{w.name} door blocked by {other.name}", "label": label}
            clr_zones.append(cz)

    cz_tab = clearance_zone(table, 1.50)
    if cz_tab:
        if not cz_tab.inside_room():
            return {"valid": False, "reason": "Study table seating out of room", "label": label}
        for other in items:
            if other is not table and cz_tab.overlaps(other):
                return {"valid": False, "reason": f"Study table seating blocked by {other.name}", "label": label}
        clr_zones.append(cz_tab)

    cz_cof = clearance_zone(coffin, 1.15)
    if cz_cof:
        if not cz_cof.inside_room():
            return {"valid": False, "reason": "Coffin cabinet door out of room", "label": label}
        for other in items:
            if other is not coffin and cz_cof.overlaps(other):
                return {"valid": False, "reason": f"Coffin cabinet blocked by {other.name}", "label": label}
        clr_zones.append(cz_cof)

    # 6. Check Socket D access (must not be completely sealed behind 180cm wardrobe)
    for w in wardrobes:
        if w.y0 < 0.3 and w.x0 <= SOCKET_D["x"] <= w.x1:
            return {"valid": False, "reason": f"{w.name} blocks only power Socket D", "label": label}

    # --- SCIENTIFIC SCORING (0-100 across 4 physical disciplines) ---
    # A. Thermodynamics & Fluid Dynamics (Fan E downdraft & Window A cross-ventilation)
    # Bed torso center distance to Fan E (3.5, 5.0): ideal <= 2.2 units for full downdraft envelope
    fan_dist_bed = math.hypot(bed.cx - FAN_E["x"], bed.cy - FAN_E["y"])
    fan_dist_table = math.hypot(table.cx - FAN_E["x"], table.cy - FAN_E["y"])
    # Cross-ventilation corridor from Window A (x=0, y=8.7) toward Fan E & Door C:
    # Tall 180cm wardrobes placed against Beta wall or Charlie corner must not trap heat pocket around bed head
    thermo_score = max(0.0, 25.0 - fan_dist_bed * 3.2 - fan_dist_table * 1.4)
    # Bonus if window-to-fan path (x in [0, 3.5], y in [4.5, 10]) has zero tall obstacles (>90cm)
    win_path_clear = all(
        not (w.height_cm > 90 and w.x0 < 3.5 and w.y1 > 6.0)
        for w in wardrobes
    )
    if win_path_clear:
        thermo_score += 7.0
    thermo_score = min(25.0, thermo_score)

    # B. Biology, Circadian & Hygroscopic Mold Protection
    bio_score = 0.0
    # Head of bed distance from Bathroom Door B (x=0, y in [4.9, 7.1])
    if bed_head == "N":
        head_pt = (bed.cx, bed.y1)
    elif bed_head == "S":
        head_pt = (bed.cx, bed.y0)
    elif bed_head == "E":
        head_pt = (bed.x1, bed.cy)
    else:
        head_pt = (bed.x0, bed.cy)

    dist_head_door_b = math.hypot(head_pt[0] - 0.0, head_pt[1] - 6.0)
    bio_score += min(8.0, dist_head_door_b * 1.5)

    # Book wardrobes (2 of 3) distance from wet Delta wall (Window A rain + Bathroom B moisture)
    min_ward_delta = min(w.x0 for w in wardrobes)
    min_ward_win_dist = min(math.hypot(w.cx - 0.0, w.cy - 8.7) for w in wardrobes)
    bio_score += min(9.0, min_ward_delta * 1.5 + min_ward_win_dist * 0.6)

    # Circadian morning light on bed without direct Window A sill thermal/rain exposure
    # Best if bed is NOT jammed directly under Window A sill, yet gets oblique daylight
    under_window = bed.x0 < 0.5 and bed.y1 > 7.4
    bio_score += 2.0 if under_window else 8.0
    bio_score = min(25.0, bio_score)

    # C. Ergonomics, Egress & Daylight Optical Angle at Study Table
    ergo_score = 0.0
    # Study table daylight quality: close to Window A (y in [7.4, 10]) OR clean side-light, without back-glare
    dist_table_win = math.hypot(table.cx - 0.5, table.cy - 8.7)
    ergo_score += max(0.0, 10.0 - dist_table_win * 1.2)
    # Bonus if user sitting at table gets oblique side-lighting (perpendicular to window or facing Charlie/Delta corner)
    if table.front_dir in ("S", "N", "W", "E"):
        ergo_score += 4.0
    # Egress straight path from bed exit & study chair to Door C (1.3, 0.0)
    # Check clear walkable floor area (contiguous open central corridor)
    total_floor = ROOM_W * ROOM_L
    occ_area = sum(it.area for it in items)
    open_ratio = (total_floor - occ_area) / total_floor
    ergo_score += open_ratio * 11.0
    ergo_score = min(25.0, ergo_score)

    # D. Cable Routing (Socket D at (2.65, 0)), Structural Load & Bed Accessibility
    phys_score = 0.0
    # Distance from Socket D (2.65, 0) to study table (without crossing Door C arc)
    dist_table_socket = math.hypot(table.cx - SOCKET_D["x"], table.cy - SOCKET_D["y"])
    # Wall-hugging cable route feasibility (along Alpha -> Beta -> Charlie, or Alpha -> Delta above door?)
    phys_score += max(0.0, 10.0 - dist_table_socket * 0.9)
    # Bed access from both sides (or at least 1 full side >= 1.5u + foot clearance)
    bed_side_access = 0
    if bed.x0 >= 1.2:
        bed_side_access += 1
    if ROOM_W - bed.x1 >= 1.2:
        bed_side_access += 1
    if bed.y0 >= 1.2:
        bed_side_access += 1
    if ROOM_L - bed.y1 >= 1.2:
        bed_side_access += 1
    phys_score += min(10.0, bed_side_access * 4.0)
    # Bed headboard anchored to solid wall (Beta or Charlie or Alpha)
    if (
        (bed_head == "E" and abs(bed.x1 - ROOM_W) < 0.05)
        or (bed_head == "N" and abs(bed.y1 - ROOM_L) < 0.05)
        or (bed_head == "S" and abs(bed.y0 - 0.0) < 0.05)
    ):
        phys_score += 5.0
    phys_score = min(25.0, phys_score)

    total_score = round(thermo_score + bio_score + ergo_score + phys_score, 2)
    return {
        "valid": True,
        "label": label,
        "total_score": total_score,
        "scores": {
            "thermodynamics": round(thermo_score, 2),
            "biology_hygiene": round(bio_score, 2),
            "ergonomics_daylight": round(ergo_score, 2),
            "physics_routing": round(phys_score, 2),
        },
        "metrics": {
            "fan_to_bed_cm": round(fan_dist_bed * TILE_CM, 1),
            "fan_to_table_cm": round(fan_dist_table * TILE_CM, 1),
            "head_to_doorB_cm": round(dist_head_door_b * TILE_CM, 1),
            "wardrobe_min_delta_cm": round(min_ward_delta * TILE_CM, 1),
            "table_to_window_cm": round(dist_table_win * TILE_CM, 1),
            "table_to_socketD_cm": round(dist_table_socket * TILE_CM, 1),
            "open_floor_pct": round(open_ratio * 100, 1),
        },
        "furniture": [
            {
                "name": it.name,
                "x0": round(it.x0, 4),
                "y0": round(it.y0, 4),
                "x1": round(it.x1, 4),
                "y1": round(it.y1, 4),
                "width_u": round(it.x1 - it.x0, 4),
                "height_u": round(it.y1 - it.y0, 4),
                "width_cm": round((it.x1 - it.x0) * TILE_CM, 1),
                "height_cm": round((it.y1 - it.y0) * TILE_CM, 1),
                "z_height_cm": it.height_cm,
                "front_dir": it.front_dir,
                "corners_units": it.corners(),
                "corners_cm": [
                    (round(c[0] * TILE_CM, 1), round(c[1] * TILE_CM, 1))
                    for c in it.corners()
                ],
                "meta": it.meta or {},
            }
            for it in items
        ],
    }


def generate_and_evaluate() -> List[Dict]:
    results = []

    # Candidate Archetype 1:
    # - 3 Wardrobes lined flush along Beta wall (x = 5.5 -> 7.0), upper/mid-upper or mid-lower?
    #   Wait! Check Bed vs Wardrobes!
    #   If 3 wardrobes are on Beta wall (x = 5.5 -> 7.0, total y span = 3 * 1.6 = 4.8 units):
    #   Say Wardrobes occupy Beta wall at y = 5.2 -> 10.0 (or 5.0 -> 9.8, or 0.0 -> 4.8):
    #   Case 1A: Wardrobes on Beta upper (y = 5.2 -> 10.0, facing W).
    #     Bed cannot have feet facing E (Beta)!
    #     If Bed is at Beta lower (x = 2.25 -> 7.0, y = 0.0 -> 3.80, head E) -> feet face W (Delta)! NO wardrobes on W!
    #     Or Bed head at Alpha (x = 3.2 -> 7.0, y = 0.0 -> 4.75, head S) -> feet face N (toward Beta upper wardrobes?! WAIT: x in [3.2, 7.0] overlaps wardrobes at x in [5.5, 7.0]!).
    #     So head at S (Alpha) with wardrobes at Beta upper (x=5.5..7.0) WOULD have feet pointing toward wardrobe 1! That fails!
    #     Whereas Bed head at Beta (x = 2.25 -> 7.0, y = 0.2 -> 4.0, head E): feet point W (x < 2.25)! Totally clear of wardrobes!
    #   Wait: What about Wardrobes on Charlie wall (y = 8.5 -> 10.0, facing S)?
    #     Total width of 3 wardrobes = 4.80 units!
    #     Charlie wall is 7.0 units wide!
    #     Window A is on Delta wall (x=0, y=7.4..10.0).
    #     If 3 wardrobes sit along Charlie wall starting from Beta corner: x = 2.20 -> 7.00, y = 8.50 -> 10.00!
    #     Distance from Window A (x=0) to Wardrobe 1 left side (x=2.20) is 2.20 units = 88 cm!
    #     That leaves the ENTIRE Window A corner (x = 0 -> 2.20, y = 7.4 -> 10.0) open for daylight + cross-ventilation!
    #     AND check Bed orientation when wardrobes are on Charlie wall (y = 8.5 -> 10.0):
    #     If Bed has head on Beta wall (x = 2.25 -> 7.00, y = 3.20 -> 7.00 or y = 2.80 -> 6.60, head E):
    #       -> Feet point WEST (toward Delta wall)! NOT toward Charlie wall wardrobes!
    #     OR if Bed has head on Charlie? No, wardrobes are on Charlie.
    #     OR if Bed has head on Alpha? Feet point NORTH toward Charlie wardrobes -> FORBIDDEN!
    #     OR if Bed has head on Delta (below Door B, y = 2.5? No, Door C blocks y=0..2.3, Door B is 4.9..7.1!).

    # Let's systematically sweep ALL sensible engineering configurations!

    # ARCHETYPE A: 3 Wardrobes along Charlie Wall (y=8.5..10.0, x=2.2..7.0, facing S),
    #              Bed head on Beta Wall (x=2.25..7.0, head E)
    for bed_y0 in [0.15, 0.5, 1.5, 2.5, 3.0, 3.4]:
        bed = Rect("Queen Bed", ROOM_W - BED_L, bed_y0, ROOM_W, bed_y0 + BED_W, 48.0, "W", {"head_wall": "Beta (East)"})
        w1 = Rect("Wardrobe 1 (Books)", 7.0 - 3 * WARD_W, 10.0 - WARD_D, 7.0 - 2 * WARD_W, 10.0, 180.0, "S", {"contains_books": True})
        w2 = Rect("Wardrobe 2 (Books)", 7.0 - 2 * WARD_W, 10.0 - WARD_D, 7.0 - 1 * WARD_W, 10.0, 180.0, "S", {"contains_books": True})
        w3 = Rect("Wardrobe 3 (Clothing)", 7.0 - 1 * WARD_W, 10.0 - WARD_D, 7.0, 10.0, 180.0, "S", {"contains_books": False})
        wards = [w1, w2, w3]

        # Try Study Table near Window A (Delta wall x=0, y=7.4..10.0 or Charlie left corner)
        table_opts = [
            # Perpendicular to Window A along Charlie left? Window A is 7.4..10.0, table at x=0..2.9? Overlaps w1 at 2.2!
            # Facing Delta Window A at x=0.15..1.275, y=7.1..10.0? (2.9u long along Window A, facing W, sitting on E side!)
            ("Table along Window A (facing W)", Rect("Japanese Study Table", 0.05, 7.10, 0.05 + TABLE_D, 7.10 + TABLE_L, 37.5, "E")),
            # Table slightly inset from Window A, perpendicular at y=7.2..8.325 facing N (toward Charlie corner daylight)
            ("Table perpendicular to Window A (facing N)", Rect("Japanese Study Table", 0.05, 7.20, 0.05 + TABLE_L, 7.20 + TABLE_D, 37.5, "N")),
            # Table on Alpha right (near Socket D! x=3.2..6.1, y=0.05..1.175 facing N)
            ("Table on Alpha right near Socket D (facing N)", Rect("Japanese Study Table", 3.10, 0.05, 3.10 + TABLE_L, 0.05 + TABLE_D, 37.5, "N")),
            # Table on Delta lower (above Door C arc, y=2.45..4.85! Wait: 2.45 to 4.85 is 2.40u < 2.90u!)
            # Wait: 4.90 - 2.45 = 2.45u < 2.90u, so table cannot fit longitudinally between Door C and Door B!
            # What about perpendicular to Delta at y=3.6..4.725 facing S or N?
            ("Table perp on Delta mid-low (facing S)", Rect("Japanese Study Table", 0.05, 3.70, 0.05 + TABLE_D, 3.70 + TABLE_L, 37.5, "E")),
            # Table under Charlie left facing S (x=0.10..1.225, y=7.10..10.0 is facing E; what about x=0..2.15? too short for 2.90!)
            # Table facing Window A at x=0.90..2.025? Wait: let's test x=0.5..1.625, y=7.1..10.0? No, blocks walk.
        ]

        coffin_opts = [
            # Coffin along Alpha right (x=3.3..6.8, y=0.0..1.5, facing N)
            ("Coffin on Alpha right (facing N)", Rect("Coffin Storage (2-Door)", 3.30, 0.0, 3.30 + COFFIN_L, COFFIN_D, 44.0, "N")),
            # Coffin under Window A (x=0..1.5, y=6.5..10.0? Wait: Door B is at y=4.9..7.1, so y=7.1..10.0 is 2.9u < 3.5u!)
            # Coffin along Alpha mid-right (x=2.9..6.4, y=0.0..1.5, facing N)
            ("Coffin on Alpha mid-right (facing N)", Rect("Coffin Storage (2-Door)", 2.90, 0.0, 2.90 + COFFIN_L, COFFIN_D, 44.0, "N")),
            # Coffin at foot of bed? No, leaves narrow path.
            # Coffin on Beta below bed (x=3.5..7.0, y=0.0..1.5)
            ("Coffin on Beta-Alpha corner (facing N)", Rect("Coffin Storage (2-Door)", 3.50, 0.0, 7.00, COFFIN_D, 44.0, "N")),
            # Coffin along Delta below Window A? No, Door B is there.
            # Coffin parallel to bed on Alpha? Or perpendicular?
            ("Coffin in front of Wardrobes? No", Rect("Coffin Storage (2-Door)", 3.50, 6.95, 7.00, 6.95 + COFFIN_D, 44.0, "S")),
        ]

        for t_lbl, tab in table_opts:
            for c_lbl, cof in coffin_opts:
                results.append(evaluate_candidate(bed, "E", wards, tab, cof, f"ArchA(bed_y={bed_y0}) | {t_lbl} | {c_lbl}"))

    # ARCHETYPE B: 3 Wardrobes along Beta Wall UPPER (x=5.5..7.0, y=5.2..10.0, facing W)
    #              Bed head on Beta Wall LOWER (x=2.25..7.0, y=0.05..3.85, head E) -> feet face W!
    #              OR Bed head on Charlie Wall (y=5.25..10.0, x=1.5..5.3, head N) -> Wait: feet face S, NO wardrobes in S!
    w_beta_up = [
        Rect("Wardrobe 3 (Clothing)", 5.50, 5.20, 7.00, 6.80, 180.0, "W", {"contains_books": False}),
        Rect("Wardrobe 2 (Books)", 5.50, 6.80, 7.00, 8.40, 180.0, "W", {"contains_books": True}),
        Rect("Wardrobe 1 (Books)", 5.50, 8.40, 7.00, 10.00, 180.0, "W", {"contains_books": True}),
    ]
    # Note: Let's order wardrobes so Book wardrobes are furthest from Bathroom B & Window A (e.g. Beta-Charlie corner or Beta center, farthest from x=0)
    for bed_opt_lbl, bed, head_d in [
        ("Bed head Beta lower (y=0.05..3.85)", Rect("Queen Bed", ROOM_W - BED_L, 0.05, ROOM_W, 0.05 + BED_W, 48.0, "W", {"head_wall": "Beta (East)"}), "E"),
        ("Bed head Beta lower (y=0.40..4.20)", Rect("Queen Bed", ROOM_W - BED_L, 0.40, ROOM_W, 0.40 + BED_W, 48.0, "W", {"head_wall": "Beta (East)"}), "E"),
        ("Bed head Charlie mid (x=1.55..5.35, y=5.25..10.0)", Rect("Queen Bed", 1.55, 10.0 - BED_L, 1.55 + BED_W, 10.0, 48.0, "S", {"head_wall": "Charlie (North)"}), "N"),
        ("Bed head Charlie mid (x=1.40..5.20, y=5.25..10.0)", Rect("Queen Bed", 1.40, 10.0 - BED_L, 1.40 + BED_W, 10.0, 48.0, "S", {"head_wall": "Charlie (North)"}), "N"),
    ]:
        table_opts_b = [
            ("Table on Delta-WindowA (facing E, y=7.1..10.0)", Rect("Japanese Study Table", 0.05, 7.10, 0.05 + TABLE_D, 7.10 + TABLE_L, 37.5, "E")),
            ("Table on Alpha right (x=3.1..6.0, y=0.05..1.175, facing N)", Rect("Japanese Study Table", 3.10, 0.05, 3.10 + TABLE_L, 0.05 + TABLE_D, 37.5, "N")),
            ("Table on Alpha right (x=2.85..5.75, y=0.05..1.175, facing N)", Rect("Japanese Study Table", 2.85, 0.05, 2.85 + TABLE_L, 0.05 + TABLE_D, 37.5, "N")),
            ("Table facing Window A at x=0.35..1.475, y=7.1..10.0", Rect("Japanese Study Table", 0.35, 7.10, 0.35 + TABLE_D, 7.10 + TABLE_L, 37.5, "E")),
            ("Table at Charlie-Delta zone x=0.10..3.00, y=8.85..9.975 (facing S)", Rect("Japanese Study Table", 0.10, 10.0 - TABLE_D, 0.10 + TABLE_L, 10.0, 37.5, "S")),
            ("Table mid-left facing E (x=0.10..1.225, y=2.55..5.45)", Rect("Japanese Study Table", 0.10, 2.55, 0.10 + TABLE_D, 2.55 + TABLE_L, 37.5, "E")),
        ]
        coffin_opts_b = [
            ("Coffin on Alpha right (x=3.5..7.0, y=0..1.5, facing N)", Rect("Coffin Storage (2-Door)", 3.50, 0.0, 7.00, COFFIN_D, 44.0, "N")),
            ("Coffin on Alpha mid-right (x=2.95..6.45, y=0..1.5, facing N)", Rect("Coffin Storage (2-Door)", 2.95, 0.0, 2.95 + COFFIN_L, COFFIN_D, 44.0, "N")),
            ("Coffin on Delta-WindowA? No too long", Rect("Coffin Storage (2-Door)", 0.0, 7.10, COFFIN_D, 10.0, 44.0, "E")),  # invalid length 2.9 != 3.5
            ("Coffin on Delta below Door B (x=0..1.5, y=2.45..5.95)", Rect("Coffin Storage (2-Door)", 0.0, 2.45, COFFIN_D, 2.45 + COFFIN_L, 44.0, "E")),
            ("Coffin at foot of Charlie bed (x=1.55..5.05, y=3.65..5.15, facing S)", Rect("Coffin Storage (2-Door)", 1.55, 3.65, 1.55 + COFFIN_L, 3.65 + COFFIN_D, 44.0, "S")),
            ("Coffin on Charlie-Beta? No", Rect("Coffin Storage (2-Door)", 1.60, 0.0, 1.60 + COFFIN_L, COFFIN_D, 44.0, "N")),
            ("Coffin perpendicular near Beta (x=3.5..7.0, y=3.7..5.2, facing S)", Rect("Coffin Storage (2-Door)", 3.50, 3.70, 7.00, 3.70 + COFFIN_D, 44.0, "S")),
        ]
        for t_lbl, tab in table_opts_b:
            for c_lbl, cof in coffin_opts_b:
                results.append(evaluate_candidate(bed, head_d, w_beta_up, tab, cof, f"ArchB({bed_opt_lbl}) | {t_lbl} | {c_lbl}"))

    # ARCHETYPE C: 3 Wardrobes along Beta Wall LOWER/MID (x=5.5..7.0, y=0.0..4.8, facing W)
    #              Bed head on Charlie Wall (y=5.25..10.0, head N) OR Beta Upper (y=5.2..10.0, head E)
    w_beta_low = [
        Rect("Wardrobe 1 (Books)", 5.50, 0.00, 7.00, 1.60, 180.0, "W", {"contains_books": True}),
        Rect("Wardrobe 2 (Books)", 5.50, 1.60, 7.00, 3.20, 180.0, "W", {"contains_books": True}),
        Rect("Wardrobe 3 (Clothing)", 5.50, 3.20, 7.00, 4.80, 180.0, "W", {"contains_books": False}),
    ]
    for bed_opt_lbl, bed, head_d in [
        ("Bed head Beta upper (y=6.15..9.95)", Rect("Queen Bed", ROOM_W - BED_L, 6.15, ROOM_W, 6.15 + BED_W, 48.0, "W", {"head_wall": "Beta (East)"}), "E"),
        ("Bed head Beta upper (y=5.60..9.40)", Rect("Queen Bed", ROOM_W - BED_L, 5.60, ROOM_W, 5.60 + BED_W, 48.0, "W", {"head_wall": "Beta (East)"}), "E"),
        ("Bed head Charlie right (x=3.15..6.95, y=5.25..10.0)", Rect("Queen Bed", 3.15, 10.0 - BED_L, 3.15 + BED_W, 10.0, 48.0, "S", {"head_wall": "Charlie (North)"}), "N"),
        ("Bed head Charlie mid (x=1.80..5.60, y=5.25..10.0)", Rect("Queen Bed", 1.80, 10.0 - BED_L, 1.80 + BED_W, 10.0, 48.0, "S", {"head_wall": "Charlie (North)"}), "N"),
        ("Bed head Charlie mid-right (x=2.70..6.50, y=5.25..10.0)", Rect("Queen Bed", 2.70, 10.0 - BED_L, 2.70 + BED_W, 10.0, 48.0, "S", {"head_wall": "Charlie (North)"}), "N"),
    ]:
        table_opts_c = [
            ("Table under Window A (x=0.05..1.175, y=7.10..10.0, facing E)", Rect("Japanese Study Table", 0.05, 7.10, 0.05 + TABLE_D, 7.10 + TABLE_L, 37.5, "E")),
            ("Table perpendicular Window A (x=0.10..3.00, y=8.85..9.975, facing S)", Rect("Japanese Study Table", 0.10, 10.0 - TABLE_D, 0.10 + TABLE_L, 10.0, 37.5, "S")),
            ("Table near Window A facing N (x=0.10..3.00, y=7.25..8.375)", Rect("Japanese Study Table", 0.10, 7.25, 0.10 + TABLE_L, 7.25 + TABLE_D, 37.5, "N")),
            ("Table facing W at x=1.55..2.675, y=7.10..10.0", Rect("Japanese Study Table", 1.55, 7.10, 1.55 + TABLE_D, 7.10 + TABLE_L, 37.5, "W")),
            ("Table on Alpha mid (x=2.60..5.50, y=0.05..1.175, facing N)", Rect("Japanese Study Table", 2.60, 0.05, 2.60 + TABLE_L, 0.05 + TABLE_D, 37.5, "N")),
        ]
        coffin_opts_c = [
            ("Coffin on Alpha right? Blocked by wardrobes", Rect("Coffin Storage (2-Door)", 2.75, 0.0, 2.75 + COFFIN_L, COFFIN_D, 44.0, "N")),
            ("Coffin along Charlie left? No, Door B", Rect("Coffin Storage (2-Door)", 0.0, 3.0, COFFIN_D, 3.0 + COFFIN_L, 44.0, "E")),
            ("Coffin facing E along Delta mid-low (x=0..1.5, y=2.50..6.00)", Rect("Coffin Storage (2-Door)", 0.0, 2.50, COFFIN_D, 2.50 + COFFIN_L, 44.0, "E")),
            ("Coffin along Bed foot / mid-room (x=1.60..5.10, y=3.65..5.15, facing S)", Rect("Coffin Storage (2-Door)", 1.60, 3.65, 1.60 + COFFIN_L, 3.65 + COFFIN_D, 44.0, "S")),
            ("Coffin on Charlie-Beta gap (x=2.70..6.20, y=8.50..10.0, facing S)", Rect("Coffin Storage (2-Door)", 2.70, 8.50, 2.70 + COFFIN_L, 10.0, 44.0, "S")),
            ("Coffin parallel along x=2.65..4.15, y=0.0..3.50 (facing W)", Rect("Coffin Storage (2-Door)", 2.65, 0.0, 2.65 + COFFIN_D, COFFIN_L, 44.0, "W")),
            ("Coffin at Alpha mid-left facing N (x=2.75..4.25, y=0..3.5)", Rect("Coffin Storage (2-Door)", 2.75, 0.0, 2.75 + COFFIN_D, COFFIN_L, 44.0, "W")),
        ]
        for t_lbl, tab in table_opts_c:
            for c_lbl, cof in coffin_opts_c:
                results.append(evaluate_candidate(bed, head_d, w_beta_low, tab, cof, f"ArchC({bed_opt_lbl}) | {t_lbl} | {c_lbl}"))

    # ARCHETYPE D: 2 Wardrobes on Charlie + 1 Wardrobe on Beta? Or 3 Wardrobes on Alpha-Beta?
    # Wait: Alpha right is 7.0 - 2.7 = 4.30 units (< 4.80 units needed for 3 wardrobes!).
    # What about 2 Wardrobes on Charlie right (x=3.8..7.0, y=8.5..10.0) + 1 Wardrobe on Beta upper (x=5.5..7.0, y=6.9..8.5)?
    # Let's test L-shaped / Split-cluster wardrobes too!
    w_split_1 = [
        Rect("Wardrobe 1 (Books)", 3.80, 8.50, 5.40, 10.00, 180.0, "S", {"contains_books": True}),
        Rect("Wardrobe 2 (Books)", 5.40, 8.50, 7.00, 10.00, 180.0, "S", {"contains_books": True}),
        Rect("Wardrobe 3 (Clothing)", 5.50, 6.85, 7.00, 8.45, 180.0, "W", {"contains_books": False}),
    ]
    for bed_y0 in [0.15, 0.40, 1.50, 2.20]:
        bed = Rect("Queen Bed", ROOM_W - BED_L, bed_y0, ROOM_W, bed_y0 + BED_W, 48.0, "W", {"head_wall": "Beta (East)"})
        for t_lbl, tab in [
            ("Table along Window A (facing E)", Rect("Japanese Study Table", 0.05, 7.10, 0.05 + TABLE_D, 7.10 + TABLE_L, 37.5, "E")),
            ("Table perp near Window A (facing S)", Rect("Japanese Study Table", 0.15, 8.80, 0.15 + TABLE_L, 8.80 + TABLE_D, 37.5, "S")),
            ("Table on Alpha right (facing N)", Rect("Japanese Study Table", 3.00, 0.05, 3.00 + TABLE_L, 0.05 + TABLE_D, 37.5, "N")),
        ]:
            for c_lbl, cof in [
                ("Coffin on Alpha right (facing N)", Rect("Coffin Storage (2-Door)", 3.20, 0.0, 3.20 + COFFIN_L, COFFIN_D, 44.0, "N")),
                ("Coffin on Delta mid-low (facing E)", Rect("Coffin Storage (2-Door)", 0.0, 2.50, COFFIN_D, 2.50 + COFFIN_L, 44.0, "E")),
                ("Coffin in front of W1/W2? No", Rect("Coffin Storage (2-Door)", 3.40, 5.10, 6.90, 5.10 + COFFIN_D, 44.0, "S")),
            ]:
                results.append(evaluate_candidate(bed, "E", w_split_1, tab, cof, f"ArchD_Split(bed_y={bed_y0}) | {t_lbl} | {c_lbl}"))

    # ARCHETYPE E: Bed head on Beta MID (y=4.2..8.0 or y=3.6..7.4), Wardrobes on Alpha right (2) + Charlie right (1)?
    # Wait: Alpha right is 2.75..7.0 (4.25u -> fits 2 wardrobes = 3.20u! leaving 1.05u for socket D + table/etc).
    # Let's test 2 book wardrobes on Beta-Alpha or Beta-Charlie + 1 clothing wardrobe!
    w_split_2 = [
        Rect("Wardrobe 1 (Books)", 5.50, 0.00, 7.00, 1.60, 180.0, "W", {"contains_books": True}),
        Rect("Wardrobe 2 (Books)", 5.50, 1.60, 7.00, 3.20, 180.0, "W", {"contains_books": True}),
        Rect("Wardrobe 3 (Clothing)", 5.40, 8.50, 7.00, 10.00, 180.0, "S", {"contains_books": False}),
    ]
    for bed_y0 in [3.40, 3.80, 4.20]:
        bed = Rect("Queen Bed", ROOM_W - BED_L, bed_y0, ROOM_W, bed_y0 + BED_W, 48.0, "W", {"head_wall": "Beta (East)"})
        for t_lbl, tab in [
            ("Table along Window A (facing E)", Rect("Japanese Study Table", 0.05, 7.10, 0.05 + TABLE_D, 7.10 + TABLE_L, 37.5, "E")),
            ("Table on Alpha mid (facing N)", Rect("Japanese Study Table", 2.55, 0.05, 2.55 + TABLE_L, 0.05 + TABLE_D, 37.5, "N")),
            ("Table perp Charlie-Delta (facing S)", Rect("Japanese Study Table", 0.15, 8.85, 0.15 + TABLE_L, 8.85 + TABLE_D, 37.5, "S")),
        ]:
            for c_lbl, cof in [
                ("Coffin on Charlie-mid (x=1.8..5.3, y=8.5..10.0, facing S)", Rect("Coffin Storage (2-Door)", 1.80, 8.50, 1.80 + COFFIN_L, 10.0, 44.0, "S")),
                ("Coffin on Alpha-mid (x=2.7..4.2, y=0..3.5, facing W)", Rect("Coffin Storage (2-Door)", 2.75, 0.0, 2.75 + COFFIN_D, COFFIN_L, 44.0, "W")),
            ]:
                results.append(evaluate_candidate(bed, "E", w_split_2, tab, cof, f"ArchE_Split(bed_y={bed_y0}) | {t_lbl} | {c_lbl}"))

    # ARCHETYPE F: Check if Coffin can go at Alpha-Beta (x=3.5..7.0, y=0..1.5),
    # Bed on Beta-Mid (y=1.6..5.4 or y=1.8..5.6, head E),
    # Wardrobes along Charlie (x=2.2..7.0, y=8.5..10.0, facing S) -> let's refine continuous sweep of Arch A!
    for bed_y0 in [1.80, 2.00, 2.20, 2.50, 2.80, 3.10]:
        bed = Rect("Queen Bed", ROOM_W - BED_L, bed_y0, ROOM_W, bed_y0 + BED_W, 48.0, "W", {"head_wall": "Beta (East)"})
        wards = [
            Rect("Wardrobe 1 (Books)", 2.20, 8.50, 3.80, 10.00, 180.0, "S", {"contains_books": True}),
            Rect("Wardrobe 2 (Books)", 3.80, 8.50, 5.40, 10.00, 180.0, "S", {"contains_books": True}),
            Rect("Wardrobe 3 (Clothing)", 5.40, 8.50, 7.00, 10.00, 180.0, "S", {"contains_books": False}),
        ]
        #Wait: if Coffin is on Alpha right (x=3.5..7.0, y=0..1.5, facing N) and bed is at y0=2.8..6.6 -> gap between Coffin (y=1.5) and Bed (y=2.8) = 1.30u (52cm > 46cm coffin door swing!), AND gap between Bed (y=6.6) and Wardrobes (y=8.5) = 1.90u (76cm > 50cm wardrobe door swing!).
        # And Study table at Window A (x=0.1..1.225, y=7.1..10.0) OR Delta mid-low? Wait: check clearance between table (x=0.05..1.175, y=7.1..10.0) and Wardrobe 1 (x=2.20..3.80, y=8.5..10.0): gap = 2.20 - 1.175 = 1.025u (41cm) - wait! What if table is at y=7.1..10.0? Then sitting area on East of table is x=1.175..2.675, which overlaps Wardrobe 1 at x=2.2..3.8, y=8.5..10.0!
        # Unless table is rotated perpendicular: x=0.10..1.225? No, what if table is at x=0.05..2.95, y=7.25..8.375? Wait: y=7.25..8.375 is right in front of Window A, facing North (toward Window/Charlie corner) or South (sitting on N side y=8.375..9.875)! Let's test exact seating at x=0.05..2.15? No, table is 2.90u wide!
        # Wait: if table is at x=0.05..1.175, y=6.00..8.90? No, Door B is 4.9..7.1!
        # What if Wardrobes are at Beta UPPER (x=5.5..7.0, y=5.2..10.0) and Bed is at Charlie-Mid (x=1.6..5.4, y=5.25..10.0) or Beta-Lower? Let's see what passed in ArchA/B/C!
        pass

    valid = [r for r in results if r["valid"]]
    valid.sort(key=lambda r: r["total_score"], reverse=True)
    return valid, results


if __name__ == "__main__":
    valid, all_res = generate_and_evaluate()
    print(f"Total evaluated: {len(all_res)}, Valid collision-free & rule-compliant: {len(valid)}")
    for idx, r in enumerate(valid[:10], 1):
        print(f"\n#{idx} [{r['total_score']}/100] {r['label']}")
        print(f"   Scores: {r['scores']}")
        print(f"   Metrics: {r['metrics']}")
    if valid:
        with open("scripts/optimal_layout.json", "w") as f:
            json.dump(valid[0], f, indent=2)
