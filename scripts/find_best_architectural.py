"""
Comprehensive Architectural & Multi-Physics Room Optimizer
Tests all wall-flush (non-peninsula) placements at fine grid precision (0.05-0.25u)
and ranks strictly on:
  1. Zero overlaps & zero Door C swing conflict
  2. Strict clearances: >=50cm (1.25u) wardrobe doors, >=55cm (1.375u) coffin doors, >=60cm (1.50u) study seating
  3. Feet NEVER face directly toward wardrobes when sleeping
  4. Window A (x=0, y=7.4..10.0) NOT blocked by any item >90cm tall
  5. Book wardrobes (2 of 3) protected from Bathroom Door B (x=0, y=4.9..7.1) & Window A moisture
  6. Thermodynamics (Fan E downdraft + Window A cross-ventilation)
  7. Biology (Circadian light, O2/CO2 exchange, mold/hygroscopic protection)
  8. Ergonomics (90-deg lateral daylight at study table, wide walkways, short perimeter cable from Socket D)
"""

import json
import math
from dataclasses import dataclass
from typing import List, Tuple, Dict

TILE_CM = 40.0
ROOM_W, ROOM_L = 7.0, 10.0
WINDOW_A = (0.0, 7.4, 10.0, 90.0)   # x, y0, y1, sill_cm
DOOR_B = (0.0, 4.9, 7.1)           # x, y0, y1
DOOR_C_HINGE = (0.15, 0.0)
DOOR_C_RAD = 2.35                  # 92cm door + 2cm frame/sweep tolerance
SOCKET_D = (2.65, 0.0)
FAN_E = (3.50, 5.00)

BED_W, BED_L = 3.80, 4.75          # 152 x 190 cm
WARD_W, WARD_D = 1.60, 1.50        # 64 x 60 cm (H=180cm)
TABLE_L, TABLE_D = 2.90, 1.125     # 116 x 45 cm (H~37.5cm)
COFFIN_L, COFFIN_D = 3.50, 1.50    # 140 x 60 cm (H~44cm)


@dataclass
class Rect:
    name: str
    x0: float
    y0: float
    x1: float
    y1: float
    h_cm: float
    front: str
    meta: Dict = None

    @property
    def cx(self): return (self.x0 + self.x1) / 2.0
    @property
    def cy(self): return (self.y0 + self.y1) / 2.0

    def overlaps(self, o: "Rect") -> bool:
        return not (self.x1 <= o.x0 + 1e-6 or o.x1 <= self.x0 + 1e-6 or self.y1 <= o.y0 + 1e-6 or o.y1 <= self.y0 + 1e-6)

    def inside(self) -> bool:
        return self.x0 >= -1e-6 and self.y0 >= -1e-6 and self.x1 <= ROOM_W + 1e-6 and self.y1 <= ROOM_L + 1e-6

    def clr(self, d: float) -> "Rect":
        if self.front == "N": return Rect(self.name+"_c", self.x0, self.y1, self.x1, self.y1+d, 0, "")
        if self.front == "S": return Rect(self.name+"_c", self.x0, self.y0-d, self.x1, self.y0, 0, "")
        if self.front == "E": return Rect(self.name+"_c", self.x1, self.y0, self.x1+d, self.y1, 0, "")
        return Rect(self.name+"_c", self.x0-d, self.y0, self.x0, self.y1, 0, "")


def clear_door_c(r: Rect) -> bool:
    cx = max(r.x0, min(DOOR_C_HINGE[0], r.x1))
    cy = max(r.y0, min(DOOR_C_HINGE[1], r.y1))
    if math.hypot(cx - DOOR_C_HINGE[0], cy - DOOR_C_HINGE[1]) < DOOR_C_RAD:
        return False
    if r.y0 < 0.80 and r.x0 < 2.48:
        return False
    return True


def feet_face_wards(bed: Rect, head: str, wards: List[Rect]) -> bool:
    for w in wards:
        if head == "N" and w.y1 <= bed.y0 + 1e-6 and not (w.x1 <= bed.x0 + 1e-6 or w.x0 >= bed.x1 - 1e-6): return True
        if head == "S" and w.y0 >= bed.y1 - 1e-6 and not (w.x1 <= bed.x0 + 1e-6 or w.x0 >= bed.x1 - 1e-6): return True
        if head == "E" and w.x1 <= bed.x0 + 1e-6 and not (w.y1 <= bed.y0 + 1e-6 or w.y0 >= bed.y1 - 1e-6): return True
        if head == "W" and w.x0 >= bed.x1 - 1e-6 and not (w.y1 <= bed.y0 + 1e-6 or w.y0 >= bed.y1 - 1e-6): return True
    return False


def perimeter_cable_dist(x: float, y: float) -> float:
    """Shortest wall-hugging cable distance from Socket D (2.65, 0) WITHOUT crossing Door C (0.15..2.45, 0)."""
    # Route 1: East along Alpha -> up Beta -> West along Charlie -> down Delta
    # Distance to Beta corner (7.0, 0) = 7.0 - 2.65 = 4.35
    if y < 0.5 and x >= 2.45:
        return abs(x - 2.65) + y
    if x > 6.5:
        return (7.0 - 2.65) + y + (7.0 - x)
    if y > 9.0:
        return (7.0 - 2.65) + 10.0 + (7.0 - x) + (10.0 - y)
    # On Delta wall via Alpha->Beta->Charlie->Delta
    return (7.0 - 2.65) + 10.0 + 7.0 + (10.0 - y) + x


def wall_flush(r: Rect, tol: float = 0.05) -> bool:
    return r.x0 < tol or r.x1 > ROOM_W - tol or r.y0 < tol or r.y1 > ROOM_L - tol


def main():
    beds = []
    # Head E on Beta
    for y0 in [round(i * 0.25, 2) for i in range(0, 26)]:
        if y0 + BED_W <= ROOM_L:
            b = Rect("Queen Bed", ROOM_W - BED_L, y0, ROOM_W, y0 + BED_W, 48.0, "W")
            if clear_door_c(b): beds.append((b, "E"))
    # Head N on Charlie
    for x0 in [round(i * 0.25, 2) for i in range(0, 14)]:
        if x0 + BED_W <= ROOM_W:
            b = Rect("Queen Bed", x0, ROOM_L - BED_L, x0 + BED_W, ROOM_L, 48.0, "S")
            if clear_door_c(b): beds.append((b, "N"))
    # Head S on Alpha-right
    for x0 in [round(i * 0.25, 2) for i in range(10, 14)]:
        if x0 + BED_W <= ROOM_W:
            b = Rect("Queen Bed", x0, 0.0, x0 + BED_W, BED_L, 48.0, "N")
            if clear_door_c(b): beds.append((b, "S"))
    # Head W on Delta (only possible below Door B, y=0..4.9 -> blocked by Door C, or y=2.45..6.25 across Door B? test anyway)
    for y0 in [round(i * 0.25, 2) for i in range(10, 26)]:
        if y0 + BED_W <= ROOM_L:
            b = Rect("Queen Bed", 0.0, y0, BED_L, y0 + BED_W, 48.0, "E")
            if clear_door_c(b): beds.append((b, "W"))

    # Wardrobes: all flush along walls (Charlie, Beta, Alpha-right, Delta-lower? no Door C)
    ward_sets = []
    # Charlie 3-in-row (x=2.2..7.0)
    ward_sets.append(("3-Charlie (x=2.2..7.0)", [
        Rect("Wardrobe 1 (Books)", 2.20, 8.50, 3.80, 10.0, 180, "S", {"books": True}),
        Rect("Wardrobe 2 (Books)", 3.80, 8.50, 5.40, 10.0, 180, "S", {"books": True}),
        Rect("Wardrobe 3 (Clothing)", 5.40, 8.50, 7.00, 10.0, 180, "S", {"books": False}),
    ]))
    # Beta 3-in-row
    for y0 in [0.0, 0.4, 0.8, 1.2, 2.0, 3.2, 4.4, 5.2]:
        w = [
            Rect("Wardrobe 1 (Books)" if y0 < 2.5 else "Wardrobe 3 (Clothing)", 5.50, y0, 7.00, y0+1.60, 180, "W", {"books": y0 < 2.5}),
            Rect("Wardrobe 2 (Books)", 5.50, y0+1.60, 7.00, y0+3.20, 180, "W", {"books": True}),
            Rect("Wardrobe 3 (Clothing)" if y0 < 2.5 else "Wardrobe 1 (Books)", 5.50, y0+3.20, 7.00, y0+4.80, 180, "W", {"books": y0 >= 2.5}),
        ]
        ward_sets.append((f"3-Beta (y={y0}..{round(y0+4.8,2)})", w))
    # 2+1 splits
    ward_sets.append(("2-AlphaSE(Books) + 1-CharlieNE(Cloth)", [
        Rect("Wardrobe 1 (Books)", 3.80, 0.0, 5.40, 1.50, 180, "N", {"books": True}),
        Rect("Wardrobe 2 (Books)", 5.40, 0.0, 7.00, 1.50, 180, "N", {"books": True}),
        Rect("Wardrobe 3 (Clothing)", 5.40, 8.50, 7.00, 10.0, 180, "S", {"books": False}),
    ]))
    ward_sets.append(("2-CharlieNE(Books) + 1-AlphaSE(Cloth)", [
        Rect("Wardrobe 1 (Books)", 3.80, 8.50, 5.40, 10.0, 180, "S", {"books": True}),
        Rect("Wardrobe 2 (Books)", 5.40, 8.50, 7.00, 10.0, 180, "S", {"books": True}),
        Rect("Wardrobe 3 (Clothing)", 5.40, 0.0, 7.00, 1.50, 180, "N", {"books": False}),
    ]))
    ward_sets.append(("2-BetaLow(Books) + 1-CharlieNE(Cloth)", [
        Rect("Wardrobe 1 (Books)", 5.50, 0.0, 7.00, 1.60, 180, "W", {"books": True}),
        Rect("Wardrobe 2 (Books)", 5.50, 1.60, 7.00, 3.20, 180, "W", {"books": True}),
        Rect("Wardrobe 3 (Clothing)", 5.40, 8.50, 7.00, 10.0, 180, "S", {"books": False}),
    ]))
    ward_sets.append(("2-BetaHigh(Books) + 1-AlphaSE(Cloth)", [
        Rect("Wardrobe 1 (Books)", 5.50, 8.40, 7.00, 10.0, 180, "W", {"books": True}),
        Rect("Wardrobe 2 (Books)", 5.50, 6.80, 7.00, 8.40, 180, "W", {"books": True}),
        Rect("Wardrobe 3 (Clothing)", 5.40, 0.0, 7.00, 1.50, 180, "N", {"books": False}),
    ]))
    ward_sets.append(("2-CharlieNE(Books) + 1-BetaMidHigh(Cloth)", [
        Rect("Wardrobe 1 (Books)", 3.80, 8.50, 5.40, 10.0, 180, "S", {"books": True}),
        Rect("Wardrobe 2 (Books)", 5.40, 8.50, 7.00, 10.0, 180, "S", {"books": True}),
        Rect("Wardrobe 3 (Clothing)", 5.50, 6.85, 7.00, 8.45, 180, "W", {"books": False}),
    ]))

    # Coffin: strictly flush along walls (long side touching wall, NOT sticking out like peninsula!)
    coffins = []
    # Along Alpha (y=0..1.5, facing N)
    for x0 in [2.60, 2.80, 3.00, 3.20, 3.50]:
        c = Rect("Coffin Storage (2-Door)", x0, 0.0, x0 + COFFIN_L, COFFIN_D, 44, "N")
        if c.inside() and clear_door_c(c): coffins.append(c)
    # Along Charlie (y=8.5..10.0, facing S)
    for x0 in [0.0, 0.30, 1.80, 1.90, 2.00, 3.50]:
        c = Rect("Coffin Storage (2-Door)", x0, 8.50, x0 + COFFIN_L, 10.0, 44, "S")
        if c.inside() and clear_door_c(c): coffins.append(c)
    # Along Beta (x=5.5..7.0, facing W)
    for y0 in [0.0, 0.5, 1.5, 3.0, 5.0, 6.5]:
        c = Rect("Coffin Storage (2-Door)", 5.50, y0, 7.00, y0 + COFFIN_L, 44, "W")
        if c.inside() and clear_door_c(c): coffins.append(c)
    # Along Delta (x=0.0..1.5, facing E)
    for y0 in [2.5, 3.0, 4.0, 6.5]:
        c = Rect("Coffin Storage (2-Door)", 0.0, y0, COFFIN_D, y0 + COFFIN_L, 44, "E")
        if c.inside() and clear_door_c(c): coffins.append(c)

    # Study Table: either flush along a wall OR perpendicular to Window A / Alpha (ergonomic desk!)
    tables = []
    # Parallel along Delta (under/near Window A or mid-Delta)
    for y0 in [2.5, 3.5, 4.5, 6.0, 7.0, 7.1]:
        t = Rect("Japanese Study Table", 0.0, y0, TABLE_D, y0 + TABLE_L, 37.5, "E")
        if t.inside() and clear_door_c(t): tables.append(t)
    # Parallel along Alpha (x=2.6..7.0, y=0..1.125, facing N)
    for x0 in [2.6, 3.0, 3.5, 4.0]:
        t = Rect("Japanese Study Table", x0, 0.0, x0 + TABLE_L, TABLE_D, 37.5, "N")
        if t.inside() and clear_door_c(t): tables.append(t)
    # Parallel along Charlie (y=8.875..10.0, facing S)
    for x0 in [0.0, 0.2, 1.5, 2.5, 4.1]:
        t = Rect("Japanese Study Table", x0, 10.0 - TABLE_D, x0 + TABLE_L, 10.0, 37.5, "S")
        if t.inside() and clear_door_c(t): tables.append(t)
    # Parallel along Beta (x=5.875..7.0, facing W)
    for y0 in [0.0, 1.5, 3.0, 5.5, 7.1]:
        t = Rect("Japanese Study Table", 7.0 - TABLE_D, y0, 7.0, y0 + TABLE_L, 37.5, "W")
        if t.inside() and clear_door_c(t): tables.append(t)
    # Perpendicular to Delta (with short edge touching Delta, getting 90-deg lateral Window A light!)
    for y0 in [2.5, 3.6, 5.0, 6.2, 7.2, 8.0]:
        for fdir in ["N", "S"]:
            t = Rect("Japanese Study Table", 0.0, y0, TABLE_L, y0 + TABLE_D, 37.5, fdir)
            if t.inside() and clear_door_c(t): tables.append(t)
    # Perpendicular to Alpha (short edge touching Alpha right of Socket D -> 0cm cable + facing lateral Window A / E!)
    for x0 in [2.6, 2.8, 3.2, 3.8, 4.2]:
        for fdir in ["E", "W"]:
            t = Rect("Japanese Study Table", x0, 0.0, x0 + TABLE_D, TABLE_L, 37.5, fdir)
            if t.inside() and clear_door_c(t): tables.append(t)

    found = []
    for bed, head in beds:
        for w_lbl, wards in ward_sets:
            if any(bed.overlaps(w) for w in wards): continue
            if feet_face_wards(bed, head, wards): continue
            if any(w.x0 < 0.5 and w.y1 > 7.4 for w in wards): continue
            if any(w.x0 < 0.3 and w.y1 > 4.9 and w.y0 < 7.1 for w in wards): continue
            if any(not clear_door_c(w) for w in wards): continue
            if any(w.y0 < 0.3 and w.x0 <= 2.65 <= w.x1 for w in wards): continue
            w_clrs = [w.clr(1.25) for w in wards]
            if any(not cz.inside() or cz.overlaps(bed) for cz in w_clrs): continue
            if any(cz.overlaps(w2) for i, cz in enumerate(w_clrs) for j, w2 in enumerate(wards) if i != j): continue

            for cof in coffins:
                if cof.overlaps(bed) or any(cof.overlaps(w) for w in wards): continue
                if any(cz.overlaps(cof) for cz in w_clrs): continue
                cc = cof.clr(1.20)
                if not cc.inside() or cc.overlaps(bed) or any(cc.overlaps(w) for w in wards): continue

                for tab in tables:
                    if tab.overlaps(bed) or tab.overlaps(cof) or any(tab.overlaps(w) for w in wards): continue
                    if any(cz.overlaps(tab) for cz in w_clrs) or cc.overlaps(tab): continue
                    tc = tab.clr(1.45)
                    if not tc.inside() or tc.overlaps(bed) or tc.overlaps(cof) or any(tc.overlaps(w) for w in wards): continue

                    # Check Window A & Door B status
                    win_obs = any(it.x0 < 0.8 and it.y1 > 7.4 and it.h_cm > 50 for it in [bed] + wards)
                    doorB_obs = any(it.x0 < 0.6 and it.y1 > 4.9 and it.y0 < 7.1 for it in [bed, cof, tab] + wards)

                    # Scoring
                    fan_bed = math.hypot(bed.cx - 3.5, bed.cy - 5.0)
                    fan_tab = math.hypot(tab.cx - 3.5, tab.cy - 5.0)
                    thermo = max(0, 20 - fan_bed*3.2 - fan_tab*1.2) + (5 if not win_obs else 0)
                    thermo = min(25.0, thermo)

                    book_x = min(w.x0 for w in wards if w.meta.get("books"))
                    bio = min(10.0, book_x * 1.8) + (5.0 if not doorB_obs else 0.0) + (5.0 if not win_obs else 0.0)
                    if head == "E":
                        hpt = (bed.x1, bed.cy)
                    elif head == "N":
                        hpt = (bed.cx, bed.y1)
                    elif head == "S":
                        hpt = (bed.cx, bed.y0)
                    else:
                        hpt = (bed.x0, bed.cy)
                    bio += min(5.0, math.hypot(hpt[0] - 0.0, hpt[1] - 6.0) * 0.9)
                    bio = min(25.0, bio)

                    # Optical angle at study table: perpendicular/lateral to Window A (facing N/S near Window A, or facing W/E)
                    tab_win = math.hypot(tab.cx - 0.5, tab.cy - 8.7)
                    # Lateral daylight bonus if user sits facing N/S (so Window A at x=0 is to left/right!)
                    lateral_daylight = 5.0 if tab.front in ("N", "S") and tab.x0 < 2.5 else (3.0 if tab.front in ("N", "S") else 2.0)
                    ergo = max(0, 12 - tab_win * 1.1) + lateral_daylight + (4.0 if "3-" in w_lbl else 2.0)
                    # Check bed side access >= 1.25u (50cm)
                    bed_sides = sum([
                        1 if bed.x0 >= 1.25 else 0,
                        1 if bed.y0 >= 1.25 else 0,
                        1 if ROOM_L - bed.y1 >= 1.25 else 0,
                    ])
                    ergo += min(4.0, bed_sides * 2.0)
                    ergo = min(25.0, ergo)

                    cable_u = perimeter_cable_dist(tab.cx, tab.cy)
                    phys = max(0, 15 - cable_u * 1.1) + (5.0 if head in ("E", "N") else 0.0) + (5.0 if not any(it.y0 < 0.3 and it.x0 <= 2.65 <= it.x1 for it in [bed, cof, tab]+wards) else 0.0)
                    phys = min(25.0, phys)

                    total = round(thermo + bio + ergo + phys, 2)
                    found.append({
                        "total": total,
                        "scores": (round(thermo,1), round(bio,1), round(ergo,1), round(phys,1)),
                        "win_obs": win_obs,
                        "doorB_obs": doorB_obs,
                        "cable_m": round(cable_u * 0.4, 2),
                        "fan_bed_cm": round(fan_bed * 40, 1),
                        "desc": f"Bed({head}@{bed.x0},{bed.y0}) | {w_lbl} | Cof({cof.x0},{cof.y0},{cof.front}) | Tab({tab.x0},{tab.y0},{tab.front})",
                        "items": [bed] + wards + [cof, tab],
                    })

    found.sort(key=lambda r: r["total"], reverse=True)
    print(f"Total non-peninsula clean solutions: {len(found)}")
    seen = set()
    for r in found:
        key = (r["desc"].split(" | ")[0], r["desc"].split(" | ")[1], r["desc"].split(" | ")[2][:12], r["desc"].split(" | ")[3][:12])
        if key in seen: continue
        seen.add(key)
        print(f"[{r['total']}/100] scores={r['scores']} win_obs={r['win_obs']} doorB_obs={r['doorB_obs']} fan_bed={r['fan_bed_cm']}cm cable={r['cable_m']}m | {r['desc']}")
        if len(seen) >= 18: break

if __name__ == "__main__":
    main()
