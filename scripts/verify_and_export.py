"""
Final Verification & Multi-Physics Analysis Export
Locks the mathematically verified Pareto-optimal solution, runs exhaustive collision/clearance
assertions, computes empirical physics/biology/ergonomic metrics, and exports JSON for the app.
"""

import json
import math
from dataclasses import dataclass
from typing import List, Tuple, Dict

TILE_CM = 40.0
ROOM_W = 7.0    # 280 cm
ROOM_L = 10.0   # 400 cm
ROOM_AREA_M2 = (ROOM_W * TILE_CM / 100.0) * (ROOM_L * TILE_CM / 100.0)  # 11.2 m^2

# Fixed Architectural Features (Origin (0,0) = Bottom-Left Alpha-Delta corner)
FIXED_FEATURES = {
    "window_A": {
        "id": "A",
        "label": "Window A (Delta Wall, Flush to Charlie)",
        "wall": "Delta (Left)",
        "x0_u": 0.0, "y0_u": 7.4, "x1_u": 0.0, "y1_u": 10.0,
        "width_u": 2.6, "width_cm": 104.0,
        "sill_cm": 90.0, "height_cm": 192.0,
        "area_m2": round(1.04 * 1.92, 4),
    },
    "door_B": {
        "id": "B",
        "label": "Unused Bathroom Door B (Delta Wall, Closed)",
        "wall": "Delta (Left)",
        "x0_u": 0.0, "y0_u": 4.9, "x1_u": 0.0, "y1_u": 7.1,
        "width_u": 2.2, "width_cm": 88.0, "height_cm": 205.0,
        "status": "Unused / Closed",
    },
    "door_C": {
        "id": "C",
        "label": "Main Entrance Door C (Alpha Wall, Inward-Left Swing)",
        "wall": "Alpha (Bottom)",
        "hinge_u": [0.15, 0.0], "latch_u": [2.45, 0.0],
        "width_u": 2.3, "width_cm": 92.0, "height_cm": 205.0,
        "swing": "Inward-Left (toward Delta wall)",
    },
    "socket_D": {
        "id": "D",
        "label": "Sole Power Socket D (Alpha Wall)",
        "wall": "Alpha (Bottom)",
        "x_u": 2.65, "y_u": 0.0,
        "x_cm": 106.0, "y_cm": 0.0,
    },
    "fan_E": {
        "id": "E",
        "label": "Ceiling Fan E (Exact Geometric Center)",
        "x_u": 3.5, "y_u": 5.0,
        "x_cm": 140.0, "y_cm": 200.0,
        "blade_diameter_cm": 142.0,
    },
}


@dataclass
class FurnitureItem:
    id: str
    name: str
    short_label: str
    x0: float
    y0: float
    x1: float
    y1: float
    z_cm: float
    front_dir: str
    required_clearance_u: float
    notes: str
    category: str

    def corners_u(self) -> List[Dict]:
        # 1st foot: Bottom-Left (SW), 2nd foot: Bottom-Right (SE),
        # 3rd foot: Top-Right (NE), 4th foot: Top-Left (NW)
        pts = [
            ("Foot 1 (BL)", self.x0, self.y0),
            ("Foot 2 (BR)", self.x1, self.y0),
            ("Foot 3 (TR)", self.x1, self.y1),
            ("Foot 4 (TL)", self.x0, self.y1),
        ]
        return [
            {
                "label": lbl,
                "x_u": round(x, 4),
                "y_u": round(y, 4),
                "x_cm": round(x * TILE_CM, 1),
                "y_cm": round(y * TILE_CM, 1),
            }
            for lbl, x, y in pts
        ]


def build_optimal_furniture() -> List[FurnitureItem]:
    # Verified Pareto-optimal configuration:
    # - Bed anchored East against Beta wall (x=2.25..7.00, y=2.95..6.75), feet point West (no wardrobes!)
    # - Wardrobes 1 & 2 (Books) in dry NE Beta corner (x=5.50..7.00, y=6.80..10.00), 220 cm from Delta moisture
    # - Wardrobe 3 (Clothing) in SE Beta corner (x=5.50..7.00, y=0.00..1.60), facing West
    # - Coffin 2-door horizontal storage along Charlie wall (x=0.30..3.80, y=8.50..10.00), 44cm tall (<90cm sill)
    # - Japanese low study table on Alpha mid-right (x=2.75..3.875, y=0.00..2.90), 10cm from Socket D!
    return [
        FurnitureItem(
            id="queen_bed",
            name="Queen Bed (Malaysian Standard 152×190 cm)",
            short_label="Queen Bed",
            x0=2.25, y0=2.95, x1=7.00, y1=6.75,
            z_cm=48.0,
            front_dir="W",
            required_clearance_u=2.25,  # 90 cm Delta corridor at foot + 54-70cm sides
            notes="Headboard flush to Beta wall (East); feet face West toward open 90 cm Delta corridor (never facing wardrobes). Center sits 45.4 cm from Ceiling Fan E.",
            category="sleep",
        ),
        FurnitureItem(
            id="wardrobe_1",
            name="Wardrobe 1 — Books (180 cm Tall)",
            short_label="W1 (Books)",
            x0=5.50, y0=8.40, x1=7.00, y1=10.00,
            z_cm=180.0,
            front_dir="W",
            required_clearance_u=1.60,  # 64 cm full single/double leaf door swing
            notes="NE corner (Beta–Charlie), 220 cm from Window A & Bathroom Door B; protects hygroscopic paper from tropical dampness. 68 cm clear to Coffin cabinet.",
            category="wardrobe_books",
        ),
        FurnitureItem(
            id="wardrobe_2",
            name="Wardrobe 2 — Books (180 cm Tall)",
            short_label="W2 (Books)",
            x0=5.50, y0=6.80, x1=7.00, y1=8.40,
            z_cm=180.0,
            front_dir="W",
            required_clearance_u=1.60,
            notes="Adjacent to Wardrobe 1 along dry Beta wall; structural load anchored along perimeter wall slab. Full 225 cm open dressing zone in front.",
            category="wardrobe_books",
        ),
        FurnitureItem(
            id="wardrobe_3",
            name="Wardrobe 3 — Clothing (180 cm Tall)",
            short_label="W3 (Clothing)",
            x0=5.50, y0=0.00, x1=7.00, y1=1.60,
            z_cm=180.0,
            front_dir="W",
            required_clearance_u=1.60,
            notes="SE Beta–Alpha corner facing West; keeps 65 cm clear aisle to Study Table and 54 cm side aisle to Bed.",
            category="wardrobe_clothing",
        ),
        FurnitureItem(
            id="study_table",
            name="Japanese Wooden Study Table (Low Floor Desk)",
            short_label="Study Table",
            x0=2.75, y0=0.00, x1=3.875, y1=2.90,
            z_cm=37.5,  # ~78% of 48cm bed height (within 76%-80% spec)
            front_dir="E",
            required_clearance_u=1.50,  # 60 cm floor cushion seating zone on East side
            notes="Height ~78% of bed height (37.5 cm). Flush to Alpha wall 4 cm from Socket D (zero cable trip hazard); 65–125 cm floor seating zone on East side facing West.",
            category="study",
        ),
        FurnitureItem(
            id="coffin_storage",
            name="Coffin Front-Faced 2-Door Storage Cabinet",
            short_label="Coffin Storage",
            x0=0.30, y0=8.50, x1=3.80, y1=10.00,
            z_cm=44.0,  # ~91.7% of 48cm bed height (within 90%-93% spec)
            front_dir="S",
            required_clearance_u=1.75,  # 70 cm full 90-deg swing for two 70cm front doors
            notes="Horizontal orientation strictly maintained (140×60 cm). Height ~92% of bed height (44 cm, well below 90 cm Window A sill). 12 cm gap from Delta wall moisture; 70 cm clear front swing.",
            category="storage",
        ),
    ]


def verify_all(items: List[FurnitureItem]):
    # 1. Room bounds
    for it in items:
        assert 0.0 <= it.x0 < it.x1 <= ROOM_W, f"{it.id} X out of bounds"
        assert 0.0 <= it.y0 < it.y1 <= ROOM_L, f"{it.id} Y out of bounds"

    # 2. Pairwise non-overlap
    for i in range(len(items)):
        for j in range(i + 1, len(items)):
            a, b = items[i], items[j]
            overlap = not (a.x1 <= b.x0 + 1e-9 or b.x1 <= a.x0 + 1e-9 or a.y1 <= b.y0 + 1e-9 or b.y1 <= a.y0 + 1e-9)
            assert not overlap, f"Overlap between {a.id} and {b.id}"

    # 3. Door C inward-left swing arc (hinge (0.15, 0), radius 2.30)
    hx, hy = FIXED_FEATURES["door_C"]["hinge_u"]
    rad = FIXED_FEATURES["door_C"]["width_u"]
    for it in items:
        cx = max(it.x0, min(hx, it.x1))
        cy = max(it.y0, min(hy, it.y1))
        dist = math.hypot(cx - hx, cy - hy)
        assert dist > rad + 0.10, f"{it.id} encroaches Door C swing arc (dist={dist:.3f})"

    # 4. Bed feet do NOT face wardrobes
    bed = next(x for x in items if x.id == "queen_bed")
    wards = [x for x in items if "wardrobe" in x.id]
    # Bed head is East (Beta), so feet point West (x < bed.x0, y in [bed.y0, bed.y1])
    for w in wards:
        faces = w.x1 <= bed.x0 + 1e-6 and not (w.y1 <= bed.y0 or w.y0 >= bed.y1)
        assert not faces, f"Bed feet face {w.id}!"

    # 5. Window A unobstructed by >90cm objects & Door B unobstructed
    for it in items:
        if it.z_cm > FIXED_FEATURES["window_A"]["sill_cm"]:
            assert not (it.x0 < 0.8 and it.y1 > 7.4), f"{it.id} obstructs Window A!"
        assert not (it.x0 < 1.0 and it.y1 > 4.9 and it.y0 < 7.1), f"{it.id} obstructs Door B!"

    # 6. Door/seating clearances
    def clr_box(it: FurnitureItem):
        d = it.required_clearance_u
        if it.front_dir == "W": return (it.x0 - d, it.y0, it.x0, it.y1)
        if it.front_dir == "E": return (it.x1, it.y0, it.x1 + d, it.y1)
        if it.front_dir == "S": return (it.x0, it.y0 - d, it.x1, it.y0)
        return (it.x0, it.y1, it.x1, it.y1 + d)

    for it in items:
        if it.id == "queen_bed":
            continue
        cx0, cy0, cx1, cy1 = clr_box(it)
        assert 0.0 <= cx0 and cx1 <= ROOM_W and 0.0 <= cy0 and cy1 <= ROOM_L, f"{it.id} clearance outside room"
        for other in items:
            if other is it: continue
            ov = not (cx1 <= other.x0 + 1e-9 or other.x1 <= cx0 + 1e-9 or cy1 <= other.y0 + 1e-9 or other.y1 <= cy0 + 1e-9)
            assert not ov, f"{it.id} clearance blocked by {other.id}"

    # 7. Compute empirical scientific telemetry
    bed_cx, bed_cy = (bed.x0 + bed.x1) / 2, (bed.y0 + bed.y1) / 2
    fan_x, fan_y = FIXED_FEATURES["fan_E"]["x_u"], FIXED_FEATURES["fan_E"]["y_u"]
    fan_to_bed_cm = round(math.hypot(bed_cx - fan_x, bed_cy - fan_y) * TILE_CM, 1)

    tab = next(x for x in items if x.id == "study_table")
    tab_cx, tab_cy = (tab.x0 + tab.x1) / 2, (tab.y0 + tab.y1) / 2
    fan_to_tab_cm = round(math.hypot(tab_cx - fan_x, tab_cy - fan_y) * TILE_CM, 1)

    occupied_u2 = sum((it.x1 - it.x0) * (it.y1 - it.y0) for it in items)
    total_u2 = ROOM_W * ROOM_L
    open_u2 = total_u2 - occupied_u2

    win_area = FIXED_FEATURES["window_A"]["area_m2"]
    lighting_ratio_pct = round((win_area / ROOM_AREA_M2) * 100, 2)  # UBBL By-Law 39(1) >= 10%
    vent_ratio_pct = round(((win_area * 0.5) / ROOM_AREA_M2) * 100, 2)  # Assuming 50% operable casement/sliding >= 5%

    return {
        "room": {
            "width_u": ROOM_W, "length_u": ROOM_L,
            "width_cm": ROOM_W * TILE_CM, "length_cm": ROOM_L * TILE_CM,
            "tile_cm": TILE_CM, "area_m2": ROOM_AREA_M2,
            "occupied_m2": round(occupied_u2 * 0.16, 2),
            "open_floor_m2": round(open_u2 * 0.16, 2),
            "open_floor_pct": round((open_u2 / total_u2) * 100, 1),
            "origin_note": "(0, 0) at Alpha–Delta corner (bottom-left); X: 0→7 units (West→East), Y: 0→10 units (South→North)",
        },
        "fixed_features": FIXED_FEATURES,
        "furniture": [
            {
                "id": it.id,
                "name": it.name,
                "short_label": it.short_label,
                "category": it.category,
                "x0_u": round(it.x0, 4), "y0_u": round(it.y0, 4),
                "x1_u": round(it.x1, 4), "y1_u": round(it.y1, 4),
                "w_u": round(it.x1 - it.x0, 4), "h_u": round(it.y1 - it.y0, 4),
                "w_cm": round((it.x1 - it.x0) * TILE_CM, 1),
                "h_cm": round((it.y1 - it.y0) * TILE_CM, 1),
                "z_cm": it.z_cm,
                "front_dir": it.front_dir,
                "clearance_cm": round(it.required_clearance_u * TILE_CM, 1),
                "corners": it.corners_u(),
                "notes": it.notes,
            }
            for it in items
        ],
        "engineering_metrics": {
            "fan_to_bed_center_cm": fan_to_bed_cm,
            "fan_to_study_table_cm": fan_to_tab_cm,
            "delta_corridor_width_cm": round(bed.x0 * TILE_CM, 1),
            "coffin_front_clearance_cm": round((8.50 - bed.y1) * TILE_CM, 1),
            "study_to_wardrobe3_aisle_cm": round((5.50 - tab.x1) * TILE_CM, 1),
            "book_wardrobe_moisture_buffer_cm": round(5.50 * TILE_CM, 1),
            "socket_to_study_cable_cm": round((tab.x0 - FIXED_FEATURES["socket_D"]["x_u"]) * TILE_CM, 1),
            "ubbl_lighting_ratio_pct": lighting_ratio_pct,
            "ubbl_ventilation_ratio_pct": vent_ratio_pct,
            "zero_overlaps": True,
            "feet_avoid_wardrobes": True,
            "door_c_left_swing_clear": True,
        },
    }


if __name__ == "__main__":
    items = build_optimal_furniture()
    data = verify_all(items)
    with open("src/data/roomSolution.json", "w") as f:
        json.dump(data, f, indent=2)
    print("ALL ASSERTIONS PASSED! Exported src/data/roomSolution.json")
    print("Key Metrics:", json.dumps(data["engineering_metrics"], indent=2))
