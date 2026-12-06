#!/usr/bin/env python3
"""
CIVILNET SPATIAL AI — APEX ARCHITECTURAL, HYGROTHERMAL & LOOKAHEAD COMPILER
---------------------------------------------------------------------------
Maximum-Capacity Training Engine exporting exact TypeScript runtime artifact:
  spatial_civilization_ai.json  (format: civilnet-spatial-v1, 48->128->Res1->Res2->64->3)

Integrated Knowledge & Data Engines:
1. Online Concurrent Harvester (ThreadPool):
   - Open-Meteo Multi-Year Hourly Climate Telemetry across 28 Global Cities
     (temp, relative humidity, dew-point, precipitation, solar radiation, wind)
   - HuggingFace Metaverse-AI-Lab/M3DLayout (3D-FRONT / Matterport3D / Infinigen JSONs)
   - HuggingFace OldDelorean/FloorplanQA-Layouts (Bedrooms, Living, HSSD-200 JSONs)
   - HuggingFace Nithins03/us-architectural-floorplan-sft (US-IRC JSONs)
   - HuggingFace yfan1997/room-layout-planning-curated-v1
   - HuggingFace OldDelorean/AntPlan (Professional 2D Architectural Annotations)
   - GitHub Open Floorplan & Furniture Dimensional Repositories
2. High-Resolution 2D Physics & Circulation Simulator (Multiprocess):
   - 10 cm Grid Clearance-Aware Human Corridor BFS + 140 cm Integral-Image ADA Turning Check
   - Exact Quarter-Disc Door Leaf Sweeps & Sliding Threshold Zones (roomMath.ts)
   - Exact Directional Raycasts & Liang-Barsky Shadow/Sightline Ray-Box Intersections
   - Magnus-Tetens Dew-Point Condensation, Fungal Mold Plumes & Convective Cooling Cones
   - Optical Task Lux & Window-Glare Modeling + Acoustic/Privacy & Seismic Anchoring
   - Multi-Code Standards (MY_UBBL, US_IRC, UK_BR, JP_BSL, EU_EN)
   - True 2D Lookahead Perimeter Bin-Packer across Remaining Room Checklist
3. Maximum Neural Distillation & Optimization Pipeline:
   - Stage 1: 3-Model Ultra-Wide Deep Teacher Super-Ensemble
              (384x4, 320x5, 448x3 ResNets) with Warmup Cosine + Hybrid Ranked Loss
   - Stage 2A: Multi-Cycle Cosine Restarts + Active Two-Phase Hard-Example Mining
               + Soft Teacher Logit/Prob Distillation into Exact Student Architecture
   - Stage 2B: High-Precision Low-LR Pairwise Ranking & Calibration Polish + EMA Checkpoint
"""

import os
import sys

if "--low-priority" in sys.argv:
    os.environ["OMP_NUM_THREADS"] = "4"
    os.environ["OPENBLAS_NUM_THREADS"] = "4"
    os.environ["MKL_NUM_THREADS"] = "4"
    os.environ["NUMEXPR_NUM_THREADS"] = "4"
    if sys.platform == "win32":
        try:
            import ctypes
            ctypes.windll.kernel32.SetPriorityClass(
                ctypes.windll.kernel32.GetCurrentProcess(), 0x00004000
            )
        except Exception:
            pass
else:
    _max_t = str(max(4, os.cpu_count() or 8))
    os.environ["OMP_NUM_THREADS"] = _max_t
    os.environ["OPENBLAS_NUM_THREADS"] = _max_t
    os.environ["MKL_NUM_THREADS"] = _max_t
    os.environ["NUMEXPR_NUM_THREADS"] = _max_t

import re
import json
import math
import time
import argparse
import urllib.request
import urllib.parse
import urllib.error
from pathlib import Path
from collections import deque
from concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor, as_completed
import numpy as np

CIVILNET_INPUT_DIM = 48
CIVILNET_HIDDEN_DIM = 128
CIVILNET_PROJ_DIM = 64
CIVILNET_OUTPUT_DIM = 3
K_CANDIDATES = 8  # 8 contrasting candidate poses per simulated room

CAT_SLEEP = 0
CAT_WARDROBE = 1
CAT_BOOKS = 2
CAT_STUDY = 3
CAT_STORAGE = 4
CAT_NIGHTSTAND = 5
CAT_SEATING = 6
CAT_APPLIANCE = 7

# Full anthropometric furniture catalog: (name, cat, w_cm, d_cm, z_cm, must_wall, weight)
FURNITURE_CATALOG = [
    ("single_bed",       CAT_SLEEP,      92.0,  190.0, 46.0,  True,  0.20),
    ("super_single",     CAT_SLEEP,      107.0, 192.0, 48.0,  True,  0.18),
    ("double_bed",       CAT_SLEEP,      137.0, 192.0, 49.0,  True,  0.14),
    ("queen_bed",        CAT_SLEEP,      152.0, 195.0, 50.0,  True,  0.30),
    ("king_bed",         CAT_SLEEP,      183.0, 202.0, 52.0,  True,  0.12),
    ("bunk_bed",         CAT_SLEEP,      98.0,  198.0, 165.0, True,  0.06),
    ("wardrobe_slim",    CAT_WARDROBE,   62.0,  55.0,  192.0, True,  0.12),
    ("wardrobe_2d",      CAT_WARDROBE,   84.0,  58.0,  200.0, True,  0.30),
    ("wardrobe_3d",      CAT_WARDROBE,   122.0, 60.0,  206.0, True,  0.34),
    ("wardrobe_slide",   CAT_WARDROBE,   154.0, 62.0,  212.0, True,  0.16),
    ("wardrobe_xl",      CAT_WARDROBE,   180.0, 64.0,  215.0, True,  0.08),
    ("bookcase_narrow",  CAT_BOOKS,      60.0,  32.0,  185.0, True,  0.34),
    ("bookcase_wide",    CAT_BOOKS,      90.0,  34.0,  196.0, True,  0.40),
    ("bookcase_low",     CAT_BOOKS,      115.0, 36.0,  110.0, True,  0.18),
    ("bookcase_tall_xl", CAT_BOOKS,      120.0, 35.0,  210.0, True,  0.08),
    ("desk_compact",     CAT_STUDY,      95.0,  52.0,  75.0,  True,  0.26),
    ("desk_standard",    CAT_STUDY,      120.0, 60.0,  75.0,  True,  0.42),
    ("desk_exec",        CAT_STUDY,      150.0, 70.0,  75.0,  True,  0.14),
    ("desk_l_wing",      CAT_STUDY,      140.0, 75.0,  75.0,  True,  0.08),
    ("vanity_table",     CAT_STUDY,      86.0,  44.0,  76.0,  True,  0.10),
    ("dresser_tall",     CAT_STORAGE,    80.0,  48.0,  104.0, True,  0.32),
    ("dresser_wide",     CAT_STORAGE,    122.0, 50.0,  82.0,  True,  0.34),
    ("credenza",         CAT_STORAGE,    138.0, 44.0,  74.0,  True,  0.16),
    ("cabinet_tall",     CAT_STORAGE,    72.0,  45.0,  160.0, True,  0.18),
    ("nightstand_sm",    CAT_NIGHTSTAND, 40.0,  36.0,  50.0,  True,  0.35),
    ("nightstand_std",   CAT_NIGHTSTAND, 50.0,  42.0,  55.0,  True,  0.48),
    ("nightstand_lg",    CAT_NIGHTSTAND, 60.0,  45.0,  58.0,  True,  0.17),
    ("lounge_chair",     CAT_SEATING,    74.0,  76.0,  84.0,  False, 0.34),
    ("reading_sofa",     CAT_SEATING,    142.0, 82.0,  82.0,  False, 0.24),
    ("bench_ottoman",    CAT_SEATING,    98.0,  42.0,  44.0,  False, 0.22),
    ("task_chair",       CAT_SEATING,    60.0,  60.0,  92.0,  False, 0.20),
    ("mini_fridge",      CAT_APPLIANCE,  52.0,  56.0,  86.0,  True,  0.26),
    ("air_purifier",     CAT_APPLIANCE,  38.0,  38.0,  62.0,  False, 0.28),
    ("tv_console",       CAT_APPLIANCE,  132.0, 42.0,  50.0,  True,  0.30),
    ("standing_mirror",  CAT_APPLIANCE,  46.0,  40.0,  168.0, True,  0.16),
]

CAT_ITEMS = {c: [it for it in FURNITURE_CATALOG if it[1] == c] for c in range(8)}
CAT_WEIGHTS = {c: np.array([it[6] for it in CAT_ITEMS[c]], dtype=np.float64) for c in range(8)}
for _c in range(8):
    CAT_WEIGHTS[_c] /= CAT_WEIGHTS[_c].sum()

BUILDING_CODES = {
    "MY_UBBL": {
        "min_corridor_cm": 72.0,
        "wheelchair_corridor_cm": 90.0,
        "bed_side_cm": 55.0,
        "mold_rh_warn": 70.0,
        "fan_priority": 1.45,
        "seismic_anchor_strict": 0.40,
        "min_room_w": 240.0,
        "daylight_lux_min": 300.0,
    },
    "US_IRC": {
        "min_corridor_cm": 91.4,
        "wheelchair_corridor_cm": 91.4,
        "bed_side_cm": 60.0,
        "mold_rh_warn": 65.0,
        "fan_priority": 0.85,
        "seismic_anchor_strict": 0.60,
        "min_room_w": 215.0,
        "daylight_lux_min": 280.0,
    },
    "UK_BR": {
        "min_corridor_cm": 75.0,
        "wheelchair_corridor_cm": 90.0,
        "bed_side_cm": 55.0,
        "mold_rh_warn": 68.0,
        "fan_priority": 0.55,
        "seismic_anchor_strict": 0.40,
        "min_room_w": 215.0,
        "daylight_lux_min": 300.0,
    },
    "JP_BSL": {
        "min_corridor_cm": 60.0,
        "wheelchair_corridor_cm": 85.0,
        "bed_side_cm": 48.0,
        "mold_rh_warn": 70.0,
        "fan_priority": 0.90,
        "seismic_anchor_strict": 1.15,
        "min_room_w": 240.0,
        "daylight_lux_min": 300.0,
    },
    "EU_EN": {
        "min_corridor_cm": 80.0,
        "wheelchair_corridor_cm": 95.0,
        "bed_side_cm": 60.0,
        "mold_rh_warn": 65.0,
        "fan_priority": 0.65,
        "seismic_anchor_strict": 0.50,
        "min_room_w": 230.0,
        "daylight_lux_min": 320.0,
    },
}
CODE_NAMES = ["MY_UBBL", "US_IRC", "UK_BR", "JP_BSL", "EU_EN"]

BUILTIN_REAL_BLUEPRINTS = [
    {"w": 280.0, "l": 310.0, "code": "MY_UBBL", "items": [(CAT_SLEEP, 107, 192, 48, 0, 0, 0), (CAT_WARDROBE, 84, 58, 200, 196, 0, 0), (CAT_STUDY, 105, 55, 75, 175, 255, 2)]},
    {"w": 305.0, "l": 335.0, "code": "MY_UBBL", "items": [(CAT_SLEEP, 152, 195, 50, 76, 0, 0), (CAT_WARDROBE, 122, 60, 206, 0, 130, 3), (CAT_STUDY, 110, 58, 75, 195, 275, 2)]},
    {"w": 365.0, "l": 425.0, "code": "MY_UBBL", "items": [(CAT_SLEEP, 183, 202, 52, 91, 0, 0), (CAT_NIGHTSTAND, 50, 42, 55, 34, 0, 0), (CAT_NIGHTSTAND, 50, 42, 55, 281, 0, 0), (CAT_WARDROBE, 154, 62, 212, 0, 230, 3), (CAT_STUDY, 120, 60, 75, 245, 362, 2)]},
    {"w": 260.0, "l": 260.0, "code": "JP_BSL",  "items": [(CAT_SLEEP, 97, 195, 45, 0, 0, 0), (CAT_STUDY, 100, 54, 74, 158, 0, 0), (CAT_BOOKS, 60, 32, 185, 228, 150, 1)]},
    {"w": 265.0, "l": 355.0, "code": "JP_BSL",  "items": [(CAT_SLEEP, 105, 195, 46, 0, 0, 3), (CAT_WARDROBE, 84, 58, 198, 181, 0, 0), (CAT_STUDY, 110, 55, 74, 155, 298, 2)]},
    {"w": 355.0, "l": 355.0, "code": "JP_BSL",  "items": [(CAT_SLEEP, 140, 195, 48, 108, 0, 0), (CAT_NIGHTSTAND, 45, 40, 52, 55, 0, 0), (CAT_BOOKS, 90, 34, 194, 0, 180, 3), (CAT_STUDY, 120, 60, 75, 235, 290, 2)]},
    {"w": 245.0, "l": 325.0, "code": "UK_BR",   "items": [(CAT_SLEEP, 92, 190, 46, 0, 0, 0), (CAT_WARDROBE, 84, 58, 200, 161, 0, 0), (CAT_STORAGE, 80, 48, 92, 0, 275, 2)]},
    {"w": 315.0, "l": 385.0, "code": "UK_BR",   "items": [(CAT_SLEEP, 137, 192, 49, 89, 0, 0), (CAT_WARDROBE, 122, 60, 206, 0, 220, 3), (CAT_STUDY, 108, 56, 75, 205, 325, 2)]},
    {"w": 345.0, "l": 395.0, "code": "US_IRC",  "items": [(CAT_SLEEP, 152, 198, 52, 96, 0, 0), (CAT_NIGHTSTAND, 52, 42, 56, 36, 0, 0), (CAT_NIGHTSTAND, 52, 42, 56, 257, 0, 0), (CAT_STORAGE, 122, 50, 82, 112, 343, 2)]},
    {"w": 430.0, "l": 470.0, "code": "US_IRC",  "items": [(CAT_SLEEP, 183, 202, 54, 123, 0, 0), (CAT_NIGHTSTAND, 58, 45, 58, 56, 0, 0), (CAT_NIGHTSTAND, 58, 45, 58, 315, 0, 0), (CAT_STUDY, 145, 68, 75, 0, 285, 3), (CAT_SEATING, 140, 82, 82, 265, 330, 2)]},
    {"w": 490.0, "l": 530.0, "code": "EU_EN",   "items": [(CAT_SLEEP, 183, 202, 54, 153, 0, 0), (CAT_WARDROBE, 154, 62, 212, 0, 205, 3), (CAT_STUDY, 150, 70, 75, 340, 0, 0), (CAT_SEATING, 142, 82, 82, 315, 400, 2)]},
    {"w": 330.0, "l": 440.0, "code": "EU_EN",   "items": [(CAT_SLEEP, 152, 195, 50, 89, 0, 0), (CAT_BOOKS, 90, 34, 195, 240, 140, 1), (CAT_STUDY, 120, 60, 75, 0, 378, 2), (CAT_APPLIANCE, 130, 42, 50, 100, 396, 2)]},
]


# ------------------------------------------------------------------------------
# 1. CONCURRENT MULTI-SOURCE ONLINE KNOWLEDGE HARVESTER
# ------------------------------------------------------------------------------
def _http_get_text(url: str, timeout: float = 10.0):
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "CivilNetSpatialCompiler/4.0 (+https://open-meteo.com)",
            "Accept": "application/json, text/plain, */*",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def _http_get_json(url: str, timeout: float = 10.0):
    return json.loads(_http_get_text(url, timeout=timeout))


def _map_label_to_cat(label: str):
    s = str(label or "").lower()
    if any(k in s for k in ("bed", "bunk", "mattress", "futon", "cot", "sleep")):
        if "nightstand" not in s and "bedside" not in s:
            return CAT_SLEEP
    if any(k in s for k in ("wardrobe", "closet", "armoire", "cupboard")):
        return CAT_WARDROBE
    if any(k in s for k in ("book", "shelf", "shelving", "rack")):
        return CAT_BOOKS
    if any(k in s for k in ("desk", "study", "workstation", "vanity", "writing_table", "office_table")):
        return CAT_STUDY
    if any(k in s for k in ("nightstand", "bedside", "side_table", "end_table")):
        return CAT_NIGHTSTAND
    if any(k in s for k in ("dresser", "chest", "drawer", "cabinet", "credenza", "storage", "sideboard", "commode")):
        return CAT_STORAGE
    if any(k in s for k in ("chair", "sofa", "couch", "ottoman", "bench", "armchair", "recliner", "stool", "loveseat")):
        return CAT_SEATING
    if any(k in s for k in ("fridge", "tv", "television", "console", "media", "purifier", "humid", "mirror", "appliance", "monitor")):
        return CAT_APPLIANCE
    return None


def _parse_layout_payload(obj, source_code="US_IRC"):
    """
    Universal parser handling FloorplanQA, M3DLayout (3D-FRONT/Matterport/Infinigen),
    Nithins03/us-architectural-floorplan-sft, house-control, and RoomLayoutCurated schemas.
    """
    extracted = []

    def try_extract_m3d_objects(objs_list, hint_w=None, hint_l=None):
        raw = []
        xs, ys = [], []
        for o in objs_list:
            if not isinstance(o, dict):
                continue
            lbl = o.get("category") or o.get("class") or o.get("label") or o.get("name") or o.get("type") or ""
            cat = _map_label_to_cat(lbl)
            loc = o.get("location") or o.get("position") or o.get("pos") or o.get("center")
            sz = o.get("bbox") or o.get("size") or o.get("dimensions") or o.get("scale")
            if isinstance(loc, dict):
                loc = [loc.get("x", 0), loc.get("y", 0), loc.get("z", 0)]
            if isinstance(sz, dict):
                sz = [sz.get("w", sz.get("x", 0)), sz.get("d", sz.get("l", sz.get("y", 0))), sz.get("h", sz.get("z", 1))]
            if not isinstance(loc, (list, tuple)) or len(loc) < 2:
                continue
            if not isinstance(sz, (list, tuple)) or len(sz) < 2:
                continue
            # M3DLayout uses [x, y, z] in meters where either (x, y) or (x, z) is floor plane
            lx = float(loc[0])
            ly = float(loc[1]) if len(loc) == 2 else float(loc[2] if abs(float(loc[1])) < 1.8 and len(loc) >= 3 else loc[1])
            sx = abs(float(sz[0]))
            sy = abs(float(sz[1])) if len(sz) == 2 else abs(float(sz[2] if abs(float(sz[1])) < 2.6 and len(sz) >= 3 else sz[1]))
            sz_h = abs(float(sz[1])) if len(sz) >= 3 and sy != abs(float(sz[1])) else (abs(float(sz[2])) if len(sz) >= 3 else 0.8)
            if sx <= 0.05 or sy <= 0.05 or sx > 6.0 or sy > 6.0:
                continue
            xs.extend([lx - sx * 0.5, lx + sx * 0.5])
            ys.extend([ly - sy * 0.5, ly + sy * 0.5])
            if cat is not None:
                rot_v = o.get("rotation", o.get("rot", o.get("angle", 0)))
                if isinstance(rot_v, (list, tuple)):
                    rot_v = float(rot_v[-1]) if rot_v else 0.0
                rot_deg = float(rot_v or 0.0)
                if abs(rot_deg) <= 6.3 and rot_deg != 0.0:
                    rot_deg = math.degrees(rot_deg)
                rot_idx = int(round((rot_deg % 360.0) / 90.0)) % 4
                raw.append((cat, lx, ly, sx, sy, sz_h, rot_idx))
        if not xs or not raw:
            return None
        min_x, max_x = min(xs), max(xs)
        min_y, max_y = min(ys), max(ys)
        w_m = max(hint_w or 0.0, (max_x - min_x) + 0.55)
        l_m = max(hint_l or 0.0, (max_y - min_y) + 0.55)
        scale = 100.0 if max(w_m, l_m) <= 10.0 else (30.48 if max(w_m, l_m) <= 32.0 else 1.0)
        w_cm = float(np.clip(w_m * scale, 220.0, 580.0))
        l_cm = float(np.clip(l_m * scale, 230.0, 590.0))
        items = []
        for cat, lx, ly, sx, sy, sz_h, r_i in raw:
            iw = float(np.clip(sx * scale, 32.0, 220.0))
            id_ = float(np.clip(sy * scale, 30.0, 220.0))
            iz = float(np.clip(sz_h * scale, 35.0, 220.0))
            px = float(np.clip((lx - min_x + 0.25) * scale - iw * 0.5, 0.0, max(0.0, w_cm - iw)))
            py = float(np.clip((ly - min_y + 0.25) * scale - id_ * 0.5, 0.0, max(0.0, l_cm - id_)))
            items.append((cat, iw, id_, iz, px, py, r_i))
        if items:
            return {"w": w_cm, "l": l_cm, "code": source_code, "items": items}
        return None

    def try_extract_room_dict(d):
        if not isinstance(d, dict):
            return
        rooms = d.get("rooms")
        if isinstance(rooms, list) and rooms:
            for r in rooms:
                try_extract_room_dict(r)
            return

        # Check M3DLayout style object list directly
        for key in ("objects", "object_list", "instances", "layout", "scene_objects"):
            if isinstance(d.get(key), list) and d[key] and isinstance(d[key][0], dict):
                if any(k in d[key][0] for k in ("location", "bbox", "dimensions")):
                    res = try_extract_m3d_objects(d[key])
                    if res is not None:
                        extracted.append(res)
                        return

        r_name = str(d.get("name", d.get("type", d.get("room_type", "")))).lower()
        objs = d.get("furniture") or d.get("objects") or d.get("items") or d.get("elements")

        rw, rl = None, None
        rect = d.get("rect") or d.get("bounds") or d.get("bbox")
        if isinstance(rect, (list, tuple)) and len(rect) >= 4:
            v0, v1, v2, v3 = [float(x) for x in rect[:4]]
            if d.get("rect") is not None:
                rw, rl = abs(v2), abs(v3)
            else:
                rw = abs(v2 - v0) if abs(v2) > abs(v0) else abs(v2)
                rl = abs(v3 - v1) if abs(v3) > abs(v1) else abs(v3)
        elif "width" in d and ("length" in d or "depth" in d or "height" in d):
            rw = float(d["width"])
            rl = float(d.get("length", d.get("depth", d.get("height", 0))))
        elif isinstance(d.get("size"), (list, tuple)) and len(d["size"]) >= 2:
            rw, rl = float(d["size"][0]), float(d["size"][1])
        elif isinstance(d.get("dimensions"), dict):
            dim = d["dimensions"]
            rw = float(dim.get("width", dim.get("w", 0)))
            rl = float(dim.get("length", dim.get("depth", dim.get("l", 0))))

        if rw is None or rl is None or rw <= 0 or rl <= 0:
            return
        if r_name and not any(k in r_name for k in ("bed", "master", "study", "studio", "guest", "sleep", "room", "living")):
            return

        scale = None
        mmax = max(rw, rl)
        if mmax <= 9.5:
            scale = 100.0
        elif mmax <= 36.0:
            scale = 30.48 if source_code == "US_IRC" else 100.0
            if isinstance(objs, list):
                for o in objs:
                    if isinstance(o, dict) and _map_label_to_cat(o.get("type", o.get("name", o.get("category", "")))) == CAT_SLEEP:
                        osz = o.get("size") or [o.get("width", 0), o.get("depth", o.get("length", 0))]
                        if isinstance(osz, (list, tuple)) and len(osz) >= 2:
                            bmax = max(float(osz[0] or 0), float(osz[1] or 0))
                            if 1.6 <= bmax <= 2.45:
                                scale = 100.0
                            elif 5.2 <= bmax <= 8.4:
                                scale = 30.48
                            break
        else:
            scale = 1.0

        w_cm = float(np.clip(rw * scale, 215.0, 580.0))
        l_cm = float(np.clip(rl * scale, 225.0, 590.0))

        parsed_items = []
        if isinstance(objs, list):
            for o in objs:
                if not isinstance(o, dict):
                    continue
                cat = _map_label_to_cat(o.get("type", o.get("name", o.get("category", o.get("label", "")))))
                if cat is None:
                    continue
                iw, id_ = None, None
                if isinstance(o.get("size"), (list, tuple)) and len(o["size"]) >= 2:
                    iw, id_ = float(o["size"][0]), float(o["size"][1])
                elif "width" in o and ("depth" in o or "length" in o or "height" in o):
                    iw = float(o["width"])
                    id_ = float(o.get("depth", o.get("length", o.get("height", 0.5))))
                if not iw or not id_ or iw <= 0 or id_ <= 0:
                    continue

                iscale = scale
                if max(iw, id_) > 40.0 and scale > 10.0:
                    iscale = 1.0
                elif max(iw, id_) <= 2.6 and scale < 50.0:
                    iscale = 100.0

                iw_cm = float(np.clip(iw * iscale, 32.0, 220.0))
                id_cm = float(np.clip(id_ * iscale, 30.0, 220.0))
                iz_cm = 200.0 if cat in (CAT_WARDROBE, CAT_BOOKS) else (75.0 if cat == CAT_STUDY else 50.0)

                px, py = 0.0, 0.0
                pos = o.get("pos") or o.get("position") or o.get("center")
                if isinstance(pos, (list, tuple)) and len(pos) >= 2:
                    px = float(pos[0]) * iscale - iw_cm * 0.5
                    py = float(pos[1]) * iscale - id_cm * 0.5
                elif "x" in o and "y" in o:
                    px = float(o["x"]) * iscale
                    py = float(o["y"]) * iscale
                px = float(np.clip(px, 0.0, max(0.0, w_cm - iw_cm)))
                py = float(np.clip(py, 0.0, max(0.0, l_cm - id_cm)))
                rot_raw = float(o.get("rot", o.get("rotation", o.get("angle", 0))) or 0)
                rot_idx = int(round((rot_raw % 360.0) / 90.0)) % 4
                parsed_items.append((cat, iw_cm, id_cm, iz_cm, px, py, rot_idx))

        if parsed_items or (220.0 <= w_cm <= 560.0 and 220.0 <= l_cm <= 580.0):
            extracted.append({"w": w_cm, "l": l_cm, "code": source_code, "items": parsed_items})

    if isinstance(obj, dict):
        try_extract_room_dict(obj)
    elif isinstance(obj, list):
        for el in obj[:4000]:
            if isinstance(el, dict):
                try_extract_room_dict(el)
    return extracted


def _fetch_open_meteo_city(args):
    cname, lat, lon, code_id = args
    pts = []
    # Multi-year archive across diverse global architectural seasons (2023-2025)
    url = (
        f"https://archive-api.open-meteo.com/v1/archive"
        f"?latitude={lat}&longitude={lon}"
        f"&start_date=2023-01-01&end_date=2025-12-31"
        f"&hourly=temperature_2m,relative_humidity_2m,dew_point_2m,rain,shortwave_radiation,wind_speed_10m"
        f"&timezone=auto"
    )
    data = None
    try:
        data = _http_get_json(url, timeout=12.0)
    except Exception:
        try:
            furl = (
                f"https://api.open-meteo.com/v1/forecast"
                f"?latitude={lat}&longitude={lon}"
                f"&hourly=temperature_2m,relative_humidity_2m,dew_point_2m,rain,shortwave_radiation,wind_speed_10m"
                f"&past_days=30&forecast_days=5&timezone=auto"
            )
            data = _http_get_json(furl, timeout=10.0)
        except Exception:
            data = None

    if isinstance(data, dict) and "hourly" in data:
        h = data["hourly"]
        temps = h.get("temperature_2m", [])
        rhs = h.get("relative_humidity_2m", [])
        dews = h.get("dew_point_2m", [])
        rains = h.get("rain", [])
        rads = h.get("shortwave_radiation", [])
        winds = h.get("wind_speed_10m", [])
        n_h = min(len(temps), len(rhs))
        step = max(1, n_h // 1100)
        for idx in range(0, n_h, step):
            t = temps[idx]
            rh = rhs[idx]
            if t is None or rh is None:
                continue
            dp = float(dews[idx]) if (idx < len(dews) and dews[idx] is not None) else (float(t) - (100.0 - float(rh)) / 5.0)
            rn = float(rains[idx] or 0.0) if idx < len(rains) else 0.0
            sw = float(rads[idx] or 0.0) if idx < len(rads) else 350.0
            wd = float(winds[idx] or 2.0) if idx < len(winds) else 2.0
            pts.append([float(t), float(rh), dp, 1.0 if rn > 0.2 else 0.0, sw, wd, float(code_id)])
    return pts


def _fetch_hf_rows_batch(args):
    dataset_slug, split, offset, length, code = args
    out = []
    try:
        q_ds = urllib.parse.quote(dataset_slug, safe="")
        url = (
            f"https://datasets-server.huggingface.co/rows"
            f"?dataset={q_ds}&config=default&split={split}&offset={offset}&length={length}"
        )
        res = _http_get_json(url, timeout=11.0)
        for row_wrap in res.get("rows", []):
            row = row_wrap.get("row", {})
            if isinstance(row, dict):
                # Direct row struct (e.g. M3DLayout or RoomLayoutCurated)
                out.extend(_parse_layout_payload(row, source_code=code))
                # ChatML JSON embedded inside messages (us-architectural-floorplan-sft)
                msgs = row.get("messages", [])
                if isinstance(msgs, list):
                    for m in msgs:
                        content = str(m.get("content", ""))
                        if "{" in content:
                            for match in re.findall(r"```json\s*(\{.*?\})\s*```", content, flags=re.S):
                                try:
                                    out.extend(_parse_layout_payload(json.loads(match), source_code=code))
                                except Exception:
                                    pass
                # Stringified JSON fields
                for fk in ("layout", "json", "scene", "plan", "output", "response"):
                    val = row.get(fk)
                    if isinstance(val, str) and "{" in val:
                        try:
                            out.extend(_parse_layout_payload(json.loads(val), source_code=code))
                        except Exception:
                            pass
    except Exception:
        pass
    return out


def _fetch_hf_json_file(args):
    url, code = args
    try:
        doc = _http_get_json(url, timeout=10.0)
        return _parse_layout_payload(doc, source_code=code)
    except Exception:
        return []


def fetch_online_spatial_and_climate_data(cache_path: Path, offline: bool = False, refresh: bool = False):
    if cache_path.exists() and not refresh:
        try:
            with open(cache_path, "r", encoding="utf-8") as f:
                cached = json.load(f)
            if isinstance(cached, dict) and len(cached.get("climates", [])) >= 1000:
                print(
                    f"[+] Loaded cached global telemetry ({len(cached['climates']):,} climate hrs, "
                    f"{len(cached.get('layouts', [])):,} architectural layouts).",
                    flush=True,
                )
                return cached["climates"], cached.get("layouts", [])
        except Exception:
            pass

    climates = []
    layouts = []

    if not offline:
        print("[*] Launching concurrent online knowledge & telemetry harvesters...", flush=True)
        code_to_id = {name: i for i, name in enumerate(CODE_NAMES)}

        # 1. 28 Global Architectural Climate Cities (Open-Meteo Multi-Year Archive)
        cities = [
            ("KualaLumpur_MY",  3.1390,  101.6869, "MY_UBBL"),
            ("Penang_MY",       5.4141,  100.3288, "MY_UBBL"),
            ("Kuching_MY",      1.5533,  110.3592, "MY_UBBL"),
            ("JohorBahru_MY",   1.4927,  103.7414, "MY_UBBL"),
            ("KotaKinabalu_MY", 5.9804,  116.0735, "MY_UBBL"),
            ("Singapore_SG",    1.3521,  103.8198, "MY_UBBL"),
            ("Bangkok_TH",     13.7563,  100.5018, "MY_UBBL"),
            ("Jakarta_ID",     -6.2088,  106.8456, "MY_UBBL"),
            ("Tokyo_JP",       35.6762,  139.6503, "JP_BSL"),
            ("Osaka_JP",       34.6937,  135.5023, "JP_BSL"),
            ("Sapporo_JP",     43.0618,  141.3545, "JP_BSL"),
            ("Fukuoka_JP",     33.5902,  130.4017, "JP_BSL"),
            ("London_UK",      51.5072,   -0.1276, "UK_BR"),
            ("Manchester_UK",  53.4808,   -2.2426, "UK_BR"),
            ("Edinburgh_UK",   55.9533,   -3.1883, "UK_BR"),
            ("Austin_US",      30.2672,  -97.7431, "US_IRC"),
            ("Seattle_US",     47.6062, -122.3321, "US_IRC"),
            ("Phoenix_US",     33.4484, -112.0740, "US_IRC"),
            ("Miami_US",       25.7617,  -80.1918, "US_IRC"),
            ("NewYork_US",     40.7128,  -74.0060, "US_IRC"),
            ("Chicago_US",     41.8781,  -87.6298, "US_IRC"),
            ("Denver_US",      39.7392, -104.9903, "US_IRC"),
            ("LosAngeles_US",  34.0522, -118.2437, "US_IRC"),
            ("Berlin_EU",      52.5200,   13.4050, "EU_EN"),
            ("Paris_EU",       48.8566,    2.3522, "EU_EN"),
            ("Oslo_EU",        59.9139,   10.7522, "EU_EN"),
            ("Madrid_EU",      40.4168,   -3.7038, "EU_EN"),
            ("Sydney_AU",     -33.8688,  151.2093, "UK_BR"),
        ]
        city_tasks = [(cn, la, lo, code_to_id[cd]) for cn, la, lo, cd in cities]

        # 2. HuggingFace Datasets-Server Pagination Tasks
        hf_row_tasks = []
        for off in range(0, 6000, 100):
            if off % 300 == 0:
                hf_row_tasks.append(("Nithins03/us-architectural-floorplan-sft", "train", off, 100, "US_IRC"))
        for off in (0, 100, 200, 300):
            hf_row_tasks.append(("Nithins03/us-architectural-floorplan-sft", "test", off, 100, "US_IRC"))
        for off in range(0, 2400, 100):
            if off % 200 == 0:
                hf_row_tasks.append(("Metaverse-AI-Lab/M3DLayout", "train", off, 100, "US_IRC"))
        for sp in ("train", "val_seen", "val_unseen"):
            for off in (0, 100, 200):
                hf_row_tasks.append(("yfan1997/room-layout-planning-curated-v1", sp, off, 100, "US_IRC"))

        # 3. Discover JSON Files via HuggingFace Tree APIs
        json_file_tasks = [
            ("https://raw.githubusercontent.com/0xProbabillity/house-control/main/web/public/plans/home.json", "UK_BR"),
            ("https://raw.githubusercontent.com/0xProbabillity/house-control/main/web/public/plans/studio.json", "UK_BR"),
            ("https://raw.githubusercontent.com/0xProbabillity/house-control/main/web/public/plans/house.json", "UK_BR"),
        ]
        for sub in ("layouts/bedroom", "layouts/living_room", "layouts/hssd"):
            try:
                tree = _http_get_json(f"https://huggingface.co/api/datasets/OldDelorean/FloorplanQA-Layouts/tree/main/{sub}", timeout=8.0)
                if isinstance(tree, list):
                    for fnode in tree[:90]:
                        p = fnode.get("path", "") if isinstance(fnode, dict) else ""
                        if p.endswith(".json"):
                            json_file_tasks.append((
                                f"https://huggingface.co/datasets/OldDelorean/FloorplanQA-Layouts/resolve/main/{urllib.parse.quote(p)}",
                                "US_IRC",
                            ))
            except Exception:
                pass

        try:
            m3d_tree = _http_get_json("https://huggingface.co/api/datasets/Metaverse-AI-Lab/M3DLayout/tree/main/layout_dataset", timeout=8.0)
            if isinstance(m3d_tree, list):
                for fnode in m3d_tree:
                    p = fnode.get("path", "") if isinstance(fnode, dict) else ""
                    sz = int(fnode.get("size", 0) or 0) if isinstance(fnode, dict) else 0
                    if p.endswith(".json") and 0 < sz <= 12_000_000:
                        json_file_tasks.append((
                            f"https://huggingface.co/datasets/Metaverse-AI-Lab/M3DLayout/resolve/main/{urllib.parse.quote(p)}",
                            "US_IRC",
                        ))
        except Exception:
            pass

        with ThreadPoolExecutor(max_workers=12) as tex:
            f_clim = [tex.submit(_fetch_open_meteo_city, ct) for ct in city_tasks]
            f_rows = [tex.submit(_fetch_hf_rows_batch, rt) for rt in hf_row_tasks]
            f_json = [tex.submit(_fetch_hf_json_file, jt) for jt in json_file_tasks]

            for fut in as_completed(f_clim):
                try:
                    climates.extend(fut.result())
                except Exception:
                    pass
            for fut in as_completed(f_rows):
                try:
                    layouts.extend(fut.result())
                except Exception:
                    pass
            for fut in as_completed(f_json):
                try:
                    layouts.extend(fut.result())
                except Exception:
                    pass

        if len(climates) >= 200 or len(layouts) >= 10:
            try:
                with open(cache_path, "w", encoding="utf-8") as f:
                    json.dump({"climates": climates, "layouts": layouts}, f)
            except Exception:
                pass

        print(
            f"[+] Online harvest complete: {len(climates):,} real hourly climate points, "
            f"{len(layouts):,} parsed online room layouts.",
            flush=True,
        )

    if len(climates) < 500:
        rng = np.random.default_rng(1337)
        code_profiles = [
            (29.8, 3.0, 79.0, 9.5, 0.36, 0),
            (21.5, 9.0, 56.0, 15.0, 0.22, 1),
            (13.2, 6.2, 75.0, 11.5, 0.34, 2),
            (18.5, 8.5, 67.0, 13.5, 0.24, 3),
            (15.5, 7.8, 68.0, 13.0, 0.26, 4),
        ]
        for t_mu, t_sd, rh_mu, rh_sd, rp, cid in code_profiles:
            for _ in range(1000):
                t = float(np.clip(rng.normal(t_mu, t_sd), 4.0, 40.0))
                rh = float(np.clip(rng.normal(rh_mu, rh_sd), 24.0, 95.0))
                dp = t - (100.0 - rh) / 5.0
                rain = 1.0 if rng.random() < rp else 0.0
                rad = float(np.clip(rng.uniform(100.0, 900.0) * (0.35 if rain > 0.5 else 1.0), 30.0, 980.0))
                wd = float(rng.uniform(0.5, 8.0))
                climates.append([t, rh, dp, rain, rad, wd, float(cid)])

    layouts = list(layouts) + list(BUILTIN_REAL_BLUEPRINTS)
    return climates, layouts


# ------------------------------------------------------------------------------
# 2. MULTI-PHYSICS HYGROTHERMAL, DEW-POINT, CONVECTIVE & OPTICAL EQUATIONS
# ------------------------------------------------------------------------------
def evaluate_local_rh_scalar(px, py, room_w, room_l, ambient_rh, ambient_temp, dew_point, bath_door_dist, rain_win_dist, wet_masks):
    core_drop = min(20.5, ambient_rh * 0.22)
    base_rh = max(35.0, min(82.0, ambient_rh - core_drop))
    base_rh += 24.5 * math.exp(-bath_door_dist / 105.0)
    base_rh += 15.0 * math.exp(-rain_win_dist / 85.0)

    wet_l, wet_r, wet_t, wet_b = wet_masks
    min_wet = 9999.0
    if wet_l:
        min_wet = min(min_wet, px)
    if wet_r:
        min_wet = min(min_wet, room_w - px)
    if wet_t:
        min_wet = min(min_wet, py)
    if wet_b:
        min_wet = min(min_wet, room_l - py)

    if min_wet < 500.0:
        # Thermal-bridge dew-point condensation amplification on cold or monsoon exterior walls
        dew_margin = max(0.0, ambient_temp - dew_point)
        bridge_boost = 4.5 * math.exp(-dew_margin / 4.0)
        base_rh += (12.5 + bridge_boost) * math.exp(-max(0.0, min_wet) / 58.0)

    return max(32.0, min(95.0, base_rh)), min_wet


def fan_convective_cooling_scalar(fan_dist_cm, blade_diam_cm=142.0):
    blade_r = blade_diam_cm * 0.5
    radial_norm = fan_dist_cm / max(40.0, blade_r)
    airspeed_ms = max(0.35, 2.55 * math.exp(-0.28 * radial_norm * radial_norm))
    effective_cooling_c = min(4.2, airspeed_ms * 1.67)
    return airspeed_ms, effective_cooling_c


def desk_optical_lux_scalar(dist_win_m, is_shaded, window_peak_lux=4500.0):
    factor = 0.14 if is_shaded else 1.0
    return round(90.0 + (window_peak_lux * factor) / (1.0 + 2.6 * dist_win_m * dist_win_m))


# ------------------------------------------------------------------------------
# 3. 10 CM RESOLUTION GEOMETRY, CLEARANCE-AWARE BFS & LOOKAHEAD PACKER
# ------------------------------------------------------------------------------
ROT_FACE_VEC = ((0, 1), (-1, 0), (0, -1), (1, 0))


def _boxes_overlap(a, b, pad=0.0):
    return (a[0] < b[2] - pad) and (a[2] > b[0] + pad) and (a[1] < b[3] - pad) and (a[3] > b[1] + pad)


def _segment_hits_box(p0, p1, bx):
    x0, y0, x1, y1 = bx
    dx = p1[0] - p0[0]
    dy = p1[1] - p0[1]
    tmin, tmax = 0.0, 1.0
    for d, p, bmin, bmax in ((dx, p0[0], x0, x1), (dy, p0[1], y0, y1)):
        if abs(d) < 1e-8:
            if p < bmin or p > bmax:
                return False
        else:
            inv_d = 1.0 / d
            t1 = (bmin - p) * inv_d
            t2 = (bmax - p) * inv_d
            if t1 > t2:
                t1, t2 = t2, t1
            tmin = max(tmin, t1)
            tmax = min(tmax, t2)
            if tmin > tmax:
                return False
    return True


def _rect_door_sweep_hit(box, door):
    _, hx, hy, radius, sx, sy, is_sliding = door[:7]
    if is_sliding:
        return _boxes_overlap(box, (door[7], door[8], door[9], door[10]), pad=1.0)

    qx0 = hx if sx > 0 else hx - radius
    qx1 = hx + radius if sx > 0 else hx
    qy0 = hy if sy > 0 else hy - radius
    qy1 = hy + radius if sy > 0 else hy

    cx0 = max(box[0], qx0)
    cx1 = min(box[2], qx1)
    cy0 = max(box[1], qy0)
    cy1 = min(box[3], qy1)
    if cx0 >= cx1 or cy0 >= cy1:
        return False

    near_x = hx if cx0 <= hx <= cx1 else (cx0 if abs(cx0 - hx) < abs(cx1 - hx) else cx1)
    near_y = hy if cy0 <= hy <= cy1 else (cy0 if abs(cy0 - hy) < abs(cy1 - hy) else cy1)
    dx = near_x - hx
    dy = near_y - hy
    return (dx * dx + dy * dy) < (radius + 3.0) ** 2


def _measure_directional_clearances(box, rot, placed_boxes, W, L):
    x0, y0, x1, y1 = box
    fx, fy = ROT_FACE_VEC[rot]
    trim = 4.0

    if fy == 1:
        front_clear = L - y1
        back_gap = y0
        for pb in placed_boxes:
            if pb[2] > x0 + trim and pb[0] < x1 - trim:
                if pb[1] >= y1 - 2.0:
                    front_clear = min(front_clear, pb[1] - y1)
                if pb[3] <= y0 + 2.0:
                    back_gap = min(back_gap, y0 - pb[3])
    elif fy == -1:
        front_clear = y0
        back_gap = L - y1
        for pb in placed_boxes:
            if pb[2] > x0 + trim and pb[0] < x1 - trim:
                if pb[3] <= y0 + 2.0:
                    front_clear = min(front_clear, y0 - pb[3])
                if pb[1] >= y1 - 2.0:
                    back_gap = min(back_gap, pb[1] - y1)
    elif fx == 1:
        front_clear = W - x1
        back_gap = x0
        for pb in placed_boxes:
            if pb[3] > y0 + trim and pb[1] < y1 - trim:
                if pb[0] >= x1 - 2.0:
                    front_clear = min(front_clear, pb[0] - x1)
                if pb[2] <= x0 + 2.0:
                    back_gap = min(back_gap, x0 - pb[2])
    else:
        front_clear = x0
        back_gap = W - x1
        for pb in placed_boxes:
            if pb[3] > y0 + trim and pb[1] < y1 - trim:
                if pb[2] <= x0 + 2.0:
                    front_clear = min(front_clear, x0 - pb[2])
                if pb[0] >= x1 - 2.0:
                    back_gap = min(back_gap, pb[0] - x1)

    if fy != 0:
        left_clear = x0
        right_clear = W - x1
        for pb in placed_boxes:
            if pb[3] > y0 + trim and pb[1] < y1 - trim:
                if pb[2] <= x0 + 2.0:
                    left_clear = min(left_clear, x0 - pb[2])
                if pb[0] >= x1 - 2.0:
                    right_clear = min(right_clear, pb[0] - x1)
    else:
        left_clear = y0
        right_clear = L - y1
        for pb in placed_boxes:
            if pb[2] > x0 + trim and pb[0] < x1 - trim:
                if pb[3] <= y0 + 2.0:
                    left_clear = min(left_clear, y0 - pb[3])
                if pb[1] >= y1 - 2.0:
                    right_clear = min(right_clear, pb[1] - y1)

    return max(0.0, front_clear), max(0.0, back_gap), max(0.0, left_clear), max(0.0, right_clear)


def _run_human_corridor_bfs(W, L, all_boxes, door_entry_xy, front_targets, check_wheelchair):
    """
    10 cm Grid Clearance-Aware Human Circulation BFS + Integral-Image ADA Turning Check.
    Computes directional clear passage widths (clear_h, clear_v) so narrow 20-35cm cracks
    between furniture/walls are correctly rejected as impassable bottlenecks.
    """
    step = 10.0
    gw = max(8, int(math.ceil(W / step)))
    gl = max(8, int(math.ceil(L / step)))
    n_cells = gw * gl
    grid = bytearray(n_cells)

    for bx in all_boxes:
        ix0 = max(0, int(bx[0] / step))
        ix1 = min(gw - 1, int(max(0.0, bx[2] - 0.1) / step))
        iy0 = max(0, int(bx[1] / step))
        iy1 = min(gl - 1, int(max(0.0, bx[3] - 0.1) / step))
        for iy in range(iy0, iy1 + 1):
            ro = iy * gw
            for ix in range(ix0, ix1 + 1):
                grid[ro + ix] = 1

    clear_h = [0] * n_cells
    clear_v = [0] * n_cells
    for iy in range(gl):
        ro = iy * gw
        ix = 0
        while ix < gw:
            if grid[ro + ix]:
                ix += 1
                continue
            start = ix
            while ix < gw and not grid[ro + ix]:
                ix += 1
            span = ix - start
            for k in range(start, ix):
                clear_h[ro + k] = span

    for ix in range(gw):
        iy = 0
        while iy < gl:
            if grid[iy * gw + ix]:
                iy += 1
                continue
            start = iy
            while iy < gl and not grid[iy * gw + ix]:
                iy += 1
            span = iy - start
            for k in range(start, iy):
                clear_v[k * gw + ix] = span

    req_cells = 9 if check_wheelchair else 5  # 90 cm wheelchair vs 50 cm standard shoulder pass
    sx = max(0, min(gw - 1, int(door_entry_xy[0] / step)))
    sy = max(0, min(gl - 1, int(door_entry_xy[1] / step)))
    start_idx = sy * gw + sx

    visited = bytearray(n_cells)
    reach_count = 0
    if not grid[start_idx] and max(clear_h[start_idx], clear_v[start_idx]) >= req_cells:
        visited[start_idx] = 1
        q = deque([start_idx])
        while q:
            idx = q.popleft()
            reach_count += 1
            x = idx % gw
            y = idx // gw
            if x > 0:
                ni = idx - 1
                if not visited[ni] and not grid[ni] and clear_v[ni] >= req_cells:
                    visited[ni] = 1
                    q.append(ni)
            if x + 1 < gw:
                ni = idx + 1
                if not visited[ni] and not grid[ni] and clear_v[ni] >= req_cells:
                    visited[ni] = 1
                    q.append(ni)
            if y > 0:
                ni = idx - gw
                if not visited[ni] and not grid[ni] and clear_h[ni] >= req_cells:
                    visited[ni] = 1
                    q.append(ni)
            if y + 1 < gl:
                ni = idx + gw
                if not visited[ni] and not grid[ni] and clear_h[ni] >= req_cells:
                    visited[ni] = 1
                    q.append(ni)

    hits = 0
    for tx, ty in front_targets:
        gx = max(0, min(gw - 1, int(tx / step)))
        gy = max(0, min(gl - 1, int(ty / step)))
        ok = False
        for dy in (-1, 0, 1):
            ny = gy + dy
            if 0 <= ny < gl:
                ro = ny * gw
                for dx in (-1, 0, 1):
                    nx = gx + dx
                    if 0 <= nx < gw and visited[ro + nx]:
                        ok = True
                        break
                if ok:
                    break
        if ok:
            hits += 1
    reach_ratio = hits / max(1, len(front_targets))

    # Inner 45% central floor zone preservation
    cx0, cx1 = int(gw * 0.25), max(int(gw * 0.25) + 1, int(gw * 0.75))
    cy0, cy1 = int(gl * 0.25), max(int(gl * 0.25) + 1, int(gl * 0.75))
    core_free, core_tot = 0, 0
    for iy in range(cy0, cy1):
        ro = iy * gw
        for ix in range(cx0, cx1):
            core_tot += 1
            if visited[ro + ix]:
                core_free += 1
    core_ratio = core_free / max(1, core_tot)

    # Exact O(gw*gl) 140x140 cm wheelchair turning circle integral-image check
    wheelchair_ok = True
    if check_wheelchair:
        wheelchair_ok = False
        need = 14
        if gw >= need and gl >= need:
            stride = gw + 1
            ps = [0] * ((gl + 1) * stride)
            for iy in range(gl):
                row_acc = 0
                r_vis = iy * gw
                r_ps = (iy + 1) * stride
                r_prev = iy * stride
                for ix in range(gw):
                    row_acc += visited[r_vis + ix]
                    ps[r_ps + ix + 1] = ps[r_prev + ix + 1] + row_acc
            need_sq = need * need
            for iy in range(gl - need + 1):
                r0 = iy * stride
                r1 = (iy + need) * stride
                for ix in range(gw - need + 1):
                    if (ps[r1 + ix + need] - ps[r0 + ix + need] - ps[r1 + ix] + ps[r0 + ix]) == need_sq:
                        wheelchair_ok = True
                        break
                if wheelchair_ok:
                    break

    total_free = sum(1 for c in grid if c == 0)
    reachable_free_ratio = reach_count / max(1, total_free)
    return reach_ratio, core_ratio, reachable_free_ratio, wheelchair_ok


def _lookahead_packability(W, L, current_boxes, doors, remaining_specs, req_clear):
    if not remaining_specs:
        return 1.0
    boxes = list(current_boxes)
    placed_cnt = 0
    step = 28.0
    for r_w, r_d in remaining_specs:
        found = False
        if not found and W >= r_w and L >= r_d + req_clear:
            x = 0.0
            while x <= W - r_w + 1.0:
                bx = (min(x, W - r_w), 0.0, min(x, W - r_w) + r_w, r_d)
                if not any(_boxes_overlap(bx, pb, 1.0) for pb in boxes) and not any(_rect_door_sweep_hit(bx, dr) for dr in doors):
                    fc, _, _, _ = _measure_directional_clearances(bx, 0, boxes, W, L)
                    if fc >= req_clear:
                        boxes.append(bx)
                        found = True
                        break
                x += step
        if not found and W >= r_w and L >= r_d + req_clear:
            x = 0.0
            while x <= W - r_w + 1.0:
                bx = (min(x, W - r_w), L - r_d, min(x, W - r_w) + r_w, L)
                if not any(_boxes_overlap(bx, pb, 1.0) for pb in boxes) and not any(_rect_door_sweep_hit(bx, dr) for dr in doors):
                    fc, _, _, _ = _measure_directional_clearances(bx, 2, boxes, W, L)
                    if fc >= req_clear:
                        boxes.append(bx)
                        found = True
                        break
                x += step
        if not found and L >= r_w and W >= r_d + req_clear:
            y = 0.0
            while y <= L - r_w + 1.0:
                bx = (0.0, min(y, L - r_w), r_d, min(y, L - r_w) + r_w)
                if not any(_boxes_overlap(bx, pb, 1.0) for pb in boxes) and not any(_rect_door_sweep_hit(bx, dr) for dr in doors):
                    fc, _, _, _ = _measure_directional_clearances(bx, 3, boxes, W, L)
                    if fc >= req_clear:
                        boxes.append(bx)
                        found = True
                        break
                y += step
        if not found and L >= r_w and W >= r_d + req_clear:
            y = 0.0
            while y <= L - r_w + 1.0:
                bx = (W - r_d, min(y, L - r_w), W, min(y, L - r_w) + r_w)
                if not any(_boxes_overlap(bx, pb, 1.0) for pb in boxes) and not any(_rect_door_sweep_hit(bx, dr) for dr in doors):
                    fc, _, _, _ = _measure_directional_clearances(bx, 1, boxes, W, L)
                    if fc >= req_clear:
                        boxes.append(bx)
                        found = True
                        break
                y += step
        if found:
            placed_cnt += 1
    return placed_cnt / float(len(remaining_specs))


def _sample_item(cat, rng):
    items = CAT_ITEMS[cat]
    idx = int(rng.choice(len(items), p=CAT_WEIGHTS[cat]))
    _, _, w, d, z, must_wall, _ = items[idx]
    w = round(w * float(rng.uniform(0.94, 1.06)), 1)
    d = round(d * float(rng.uniform(0.94, 1.06)), 1)
    return w, d, z, must_wall


def _simulate_room_group_worker(args):
    worker_seed, n_rooms_chunk, climates_arr, layouts_list = args
    rng = np.random.default_rng(worker_seed)
    n_clim = len(climates_arr)
    n_lay = len(layouts_list)

    X_out = np.zeros((n_rooms_chunk * K_CANDIDATES, CIVILNET_INPUT_DIM), dtype=np.float32)
    Y_out = np.zeros((n_rooms_chunk * K_CANDIDATES, CIVILNET_OUTPUT_DIM), dtype=np.float32)

    cat_probs = np.array([0.22, 0.20, 0.11, 0.16, 0.12, 0.09, 0.06, 0.04], dtype=np.float64)
    row_ptr = 0

    for _ in range(n_rooms_chunk):
        c_row = climates_arr[int(rng.integers(0, n_clim))]
        ambient_temp = float(np.clip(c_row[0] + rng.normal(0.0, 1.2), 10.0, 39.0))
        ambient_rh = float(np.clip(c_row[1] + rng.normal(0.0, 2.5), 28.0, 94.0))
        dew_point = float(c_row[2])
        is_raining = (c_row[3] > 0.5) or (rng.random() < 0.22)
        solar_rad = float(c_row[4])
        wind_spd = float(c_row[5])
        code_idx = int(c_row[6]) % len(CODE_NAMES)
        code_name = CODE_NAMES[code_idx]
        code_cfg = BUILDING_CODES[code_name]

        use_real_layout = (n_lay > 0) and (rng.random() < 0.42)
        pre_items = []
        if use_real_layout:
            bp = layouts_list[int(rng.integers(0, n_lay))]
            W = float(np.clip(bp["w"] * rng.uniform(0.92, 1.08), code_cfg["min_room_w"], 570.0))
            L = float(np.clip(bp["l"] * rng.uniform(0.92, 1.08), 240.0, 585.0))
            raw_items = bp.get("items", [])
            if len(raw_items) >= 2:
                k_take = int(rng.integers(0, min(len(raw_items), 5)))
                chosen_order = rng.permutation(len(raw_items))
                for idx_i in chosen_order[:k_take]:
                    ci, iw, id_, iz, px, py, r_i = raw_items[int(idx_i)]
                    sx = iw if r_i in (0, 2) else id_
                    sy = id_ if r_i in (0, 2) else iw
                    px = float(np.clip(px, 0.0, max(0.0, W - sx)))
                    py = float(np.clip(py, 0.0, max(0.0, L - sy)))
                    pre_items.append((ci, (px, py, px + sx, py + sy), r_i, iz))
        else:
            if code_name == "JP_BSL":
                W, L = [(260.0, 260.0), (260.0, 355.0), (355.0, 355.0), (285.0, 365.0), (355.0, 440.0)][int(rng.integers(0, 5))]
                W += float(rng.uniform(-10.0, 25.0))
                L += float(rng.uniform(-10.0, 30.0))
            elif code_name == "MY_UBBL":
                W = float(rng.uniform(250.0, 440.0))
                L = float(rng.uniform(275.0, 490.0))
            else:
                W = float(rng.uniform(code_cfg["min_room_w"], 540.0))
                L = float(rng.uniform(255.0, 565.0))

        room_area = W * L
        has_fan = rng.random() < (0.86 if code_name == "MY_UBBL" else 0.55)
        has_ac = rng.random() < (0.68 if ambient_temp > 25.0 else 0.36)
        dual_access = rng.random() < (0.48 if W >= 310.0 else 0.18)
        wheelchair = rng.random() < 0.14

        doors = []
        entry_wall = int(rng.integers(0, 4))
        d_rad = float(rng.uniform(80.0, 92.0))
        is_sliding_door = code_name == "JP_BSL" and rng.random() < 0.45

        def make_door(wall_id, offset_frac):
            if wall_id == 0:
                dx = float(np.clip(offset_frac * (W - d_rad - 20.0) + 10.0, 10.0, max(12.0, W - d_rad - 10.0)))
                sx = 1 if rng.random() < 0.5 else -1
                hx = dx if sx > 0 else dx + d_rad
                return (0, hx, 0.0, d_rad, sx, 1, is_sliding_door, dx, 0.0, dx + d_rad, 45.0), (dx + d_rad * 0.5, 22.0), (dx + d_rad * 0.5, 0.0)
            elif wall_id == 2:
                dx = float(np.clip(offset_frac * (W - d_rad - 20.0) + 10.0, 10.0, max(12.0, W - d_rad - 10.0)))
                sx = 1 if rng.random() < 0.5 else -1
                hx = dx if sx > 0 else dx + d_rad
                return (2, hx, L, d_rad, sx, -1, is_sliding_door, dx, L - 45.0, dx + d_rad, L), (dx + d_rad * 0.5, L - 22.0), (dx + d_rad * 0.5, L)
            elif wall_id == 3:
                dy = float(np.clip(offset_frac * (L - d_rad - 20.0) + 10.0, 10.0, max(12.0, L - d_rad - 10.0)))
                sy = 1 if rng.random() < 0.5 else -1
                hy = dy if sy > 0 else dy + d_rad
                return (3, 0.0, hy, d_rad, 1, sy, is_sliding_door, 0.0, dy, 45.0, dy + d_rad), (22.0, dy + d_rad * 0.5), (0.0, dy + d_rad * 0.5)
            else:
                dy = float(np.clip(offset_frac * (L - d_rad - 20.0) + 10.0, 10.0, max(12.0, L - d_rad - 10.0)))
                sy = 1 if rng.random() < 0.5 else -1
                hy = dy if sy > 0 else dy + d_rad
                return (1, W, hy, d_rad, -1, sy, is_sliding_door, W - 45.0, dy, W, dy + d_rad), (W - 22.0, dy + d_rad * 0.5), (W, dy + d_rad * 0.5)

        entry_door, door_entry_xy, door_center_xy = make_door(entry_wall, rng.uniform(0.05, 0.90))
        doors.append(entry_door)

        has_bath = rng.random() < 0.40
        bath_door_xy = (9999.0, 9999.0)
        if has_bath:
            b_wall = (entry_wall + int(rng.choice([1, 2, 3]))) % 4
            b_door, _, bath_door_xy = make_door(b_wall, rng.uniform(0.1, 0.85))
            doors.append(b_door)

        win_wall = (entry_wall + int(rng.choice([1, 2, 3]))) % 4
        win_span = float(rng.uniform(110.0, min(210.0, (W if win_wall in (0, 2) else L) * 0.68)))
        if win_wall in (0, 2):
            wx0 = float(rng.uniform(22.0, max(23.0, W - win_span - 22.0)))
            wx1 = wx0 + win_span
            wy = 0.0 if win_wall == 0 else L
            win_box = (wx0, wy - 4.0, wx1, wy + 4.0)
            win_center = ((wx0 + wx1) * 0.5, wy)
        else:
            wy0 = float(rng.uniform(22.0, max(23.0, L - win_span - 22.0)))
            wy1 = wy0 + win_span
            wx = 0.0 if win_wall == 3 else W
            win_box = (wx - 4.0, wy0, wx + 4.0, wy1)
            win_center = (wx, (wy0 + wy1) * 0.5)
        win_peak_lux = float(np.clip(solar_rad * 5.8 + 1150.0, 1400.0, 6400.0))

        wet_l = (win_wall == 3) or (rng.random() < 0.25)
        wet_r = (win_wall == 1) or (rng.random() < 0.20)
        wet_t = (win_wall == 0) or (rng.random() < 0.20)
        wet_b = (win_wall == 2) or (rng.random() < 0.20)
        wet_masks = (wet_l, wet_r, wet_t, wet_b)

        fan_xy = (W * float(rng.uniform(0.45, 0.55)), L * float(rng.uniform(0.45, 0.55)))
        ac_wall = int(rng.integers(0, 4))
        ac_pos = (W * 0.5, 0.0) if ac_wall == 0 else ((W, L * 0.5) if ac_wall == 1 else ((W * 0.5, L) if ac_wall == 2 else (0.0, L * 0.5)))
        ac_dir = ROT_FACE_VEC[ac_wall]
        sockets = [
            (W * float(rng.uniform(0.18, 0.82)), 0.0),
            (W * float(rng.uniform(0.18, 0.82)), L),
            (0.0, L * float(rng.uniform(0.18, 0.82))),
            (W, L * float(rng.uniform(0.18, 0.82))),
        ]

        cand_cat = int(rng.choice(8, p=cat_probs))
        cand_w, cand_d, cand_z, cand_must_wall = _sample_item(cand_cat, rng)

        placed = []
        if pre_items:
            for ci, bx, r_i, iz in pre_items:
                if ci != cand_cat or len(placed) == 0:
                    if not any(_boxes_overlap(bx, pb[1], 4.0) for pb in placed) and not any(_rect_door_sweep_hit(bx, dr) for dr in doors):
                        placed.append((ci, bx, r_i, iz))

        if not placed and rng.random() < 0.76:
            n_pre = int(rng.integers(1, 5))
            pre_cats = [CAT_SLEEP] if cand_cat != CAT_SLEEP else []
            while len(pre_cats) < n_pre:
                pc = int(rng.choice([CAT_SLEEP, CAT_WARDROBE, CAT_STUDY, CAT_STORAGE, CAT_BOOKS]))
                if pc != cand_cat:
                    pre_cats.append(pc)
            for pc in pre_cats:
                pw, pd, pz, _ = _sample_item(pc, rng)
                for _try in range(12):
                    pr = int(rng.integers(0, 4))
                    sx = pw if pr in (0, 2) else pd
                    sy = pd if pr in (0, 2) else pw
                    if sx > W - 20.0 or sy > L - 20.0:
                        continue
                    if pr == 0:
                        px, py = float(rng.uniform(0.0, W - sx)), 0.0
                    elif pr == 2:
                        px, py = float(rng.uniform(0.0, W - sx)), L - sy
                    elif pr == 3:
                        px, py = 0.0, float(rng.uniform(0.0, L - sy))
                    else:
                        px, py = W - sx, float(rng.uniform(0.0, L - sy))
                    bx = (px, py, px + sx, py + sy)
                    if not any(_boxes_overlap(bx, pb[1], 4.0) for pb in placed) and not any(_rect_door_sweep_hit(bx, dr) for dr in doors):
                        fc, _, _, _ = _measure_directional_clearances(bx, pr, [pb[1] for pb in placed], W, L)
                        if fc >= 55.0:
                            placed.append((pc, bx, pr, pz))
                            break

        placed_boxes = [pb[1] for pb in placed]
        placed_area = sum((b[2] - b[0]) * (b[3] - b[1]) for b in placed_boxes)

        rem_cats = [c for c in (CAT_SLEEP, CAT_WARDROBE, CAT_STUDY, CAT_STORAGE) if c != cand_cat and all(p[0] != c for p in placed)]
        rng.shuffle(rem_cats)
        rem_cats = rem_cats[:int(rng.integers(1, max(2, min(4, len(rem_cats) + 1))))]
        remaining_specs = []
        for rc in rem_cats:
            rw, rd, _, _ = _sample_item(rc, rng)
            remaining_specs.append((rw, rd))
        rem_area = sum(rw * rd for rw, rd in remaining_specs)

        placed_bed_box = None
        placed_bed_rot = 0
        for p_cat, p_bx, p_rot, _ in placed:
            if p_cat == CAT_SLEEP:
                placed_bed_box = p_bx
                placed_bed_rot = p_rot
                break

        # 8 Contrasting Poses per room
        for mode in range(K_CANDIDATES):
            rot = int(rng.integers(0, 4))
            front_is_wide = 1.0
            sx = cand_w if rot in (0, 2) else cand_d
            sy = cand_d if rot in (0, 2) else cand_w
            fit_w = max(0.0, W - sx)
            fit_l = max(0.0, L - sy)

            if mode == 0:
                # Optimal wall-backed ergonomic placement (or flanking bed if nightstand)
                if cand_cat == CAT_NIGHTSTAND and placed_bed_box is not None:
                    rot = placed_bed_rot
                    sx = cand_w if rot in (0, 2) else cand_d
                    sy = cand_d if rot in (0, 2) else cand_w
                    fit_w, fit_l = max(0.0, W - sx), max(0.0, L - sy)
                    side_sign = 1 if rng.random() < 0.5 else -1
                    if rot in (0, 2):
                        px = placed_bed_box[2] + 2.0 if side_sign > 0 else placed_bed_box[0] - sx - 2.0
                        py = placed_bed_box[1] if rot == 0 else placed_bed_box[3] - sy
                    else:
                        py = placed_bed_box[3] + 2.0 if side_sign > 0 else placed_bed_box[1] - sy - 2.0
                        px = placed_bed_box[0] if rot == 3 else placed_bed_box[2] - sx
                    px, py = float(np.clip(px, 0.0, fit_w)), float(np.clip(py, 0.0, fit_l))
                elif cand_cat == CAT_STUDY:
                    # Prefer perpendicular near window
                    rot = (win_wall + int(rng.choice([1, 3]))) % 4
                    sx = cand_w if rot in (0, 2) else cand_d
                    sy = cand_d if rot in (0, 2) else cand_w
                    fit_w, fit_l = max(0.0, W - sx), max(0.0, L - sy)
                    if rot == 0:
                        px, py = float(np.clip(win_center[0] - sx * 0.5, 0.0, fit_w)), 0.0
                    elif rot == 2:
                        px, py = float(np.clip(win_center[0] - sx * 0.5, 0.0, fit_w)), fit_l
                    elif rot == 3:
                        px, py = 0.0, float(np.clip(win_center[1] - sy * 0.5, 0.0, fit_l))
                    else:
                        px, py = fit_w, float(np.clip(win_center[1] - sy * 0.5, 0.0, fit_l))
                else:
                    # Prefer solid non-window wall
                    good_walls = [w for w in range(4) if w != win_wall]
                    rot = int(rng.choice(good_walls))
                    sx = cand_w if rot in (0, 2) else cand_d
                    sy = cand_d if rot in (0, 2) else cand_w
                    fit_w, fit_l = max(0.0, W - sx), max(0.0, L - sy)
                    if rot == 0:
                        px, py = float(rng.uniform(0.0, fit_w)), 0.0
                    elif rot == 2:
                        px, py = float(rng.uniform(0.0, fit_w)), fit_l
                    elif rot == 3:
                        px, py = 0.0, float(rng.uniform(0.0, fit_l))
                    else:
                        px, py = fit_w, float(rng.uniform(0.0, fit_l))

            elif mode == 1:
                # Alternate valid wall-flush spot
                if rot == 0:
                    px, py = float(rng.uniform(0.0, fit_w)), float(rng.uniform(0.0, 2.0))
                elif rot == 2:
                    px, py = float(rng.uniform(0.0, fit_w)), max(0.0, fit_l - float(rng.uniform(0.0, 2.0)))
                elif rot == 3:
                    px, py = float(rng.uniform(0.0, 2.0)), float(rng.uniform(0.0, fit_l))
                else:
                    px, py = max(0.0, fit_w - float(rng.uniform(0.0, 2.0))), float(rng.uniform(0.0, fit_l))

            elif mode == 2:
                # Near-miss off-wall gap (6..28 cm) or suboptimal freestanding seating
                gap = float(rng.uniform(6.0, 28.0))
                if cand_cat == CAT_SEATING and rng.random() < 0.6:
                    px = float(rng.uniform(min(50.0, fit_w * 0.25), max(50.0, fit_w * 0.75)))
                    py = float(rng.uniform(min(50.0, fit_l * 0.25), max(50.0, fit_l * 0.75)))
                elif rot == 0:
                    px, py = float(rng.uniform(0.0, fit_w)), min(fit_l, gap)
                elif rot == 2:
                    px, py = float(rng.uniform(0.0, fit_w)), max(0.0, fit_l - gap)
                elif rot == 3:
                    px, py = min(fit_w, gap), float(rng.uniform(0.0, fit_l))
                else:
                    px, py = max(0.0, fit_w - gap), float(rng.uniform(0.0, fit_l))

            elif mode == 3:
                # Suboptimal wet-wall / AC draft / uncollinear placement
                rot = win_wall
                sx = cand_w if rot in (0, 2) else cand_d
                sy = cand_d if rot in (0, 2) else cand_w
                fit_w, fit_l = max(0.0, W - sx), max(0.0, L - sy)
                if rot == 0:
                    px, py = float(np.clip(win_center[0] - sx * 0.5, 0.0, fit_w)), 0.0
                elif rot == 2:
                    px, py = float(np.clip(win_center[0] - sx * 0.5, 0.0, fit_w)), fit_l
                elif rot == 3:
                    px, py = 0.0, float(np.clip(win_center[1] - sy * 0.5, 0.0, fit_l))
                else:
                    px, py = fit_w, float(np.clip(win_center[1] - sy * 0.5, 0.0, fit_l))

            elif mode == 4:
                # Front-faces-wall trap (< 26 cm clearance) or narrow-edge misorientation
                trap_gap = float(rng.uniform(1.0, 26.0))
                if rot == 0:
                    px, py = float(rng.uniform(0.0, fit_w)), max(0.0, fit_l - trap_gap)
                elif rot == 2:
                    px, py = float(rng.uniform(0.0, fit_w)), min(fit_l, trap_gap)
                elif rot == 3:
                    px, py = max(0.0, fit_w - trap_gap), float(rng.uniform(0.0, fit_l))
                else:
                    px, py = min(fit_w, trap_gap), float(rng.uniform(0.0, fit_l))
                if rng.random() < 0.45 and cand_cat in (CAT_WARDROBE, CAT_STUDY, CAT_STORAGE, CAT_BOOKS):
                    front_is_wide = 0.0

            elif mode == 5:
                # Door sweep collision or narrow-corridor choke near door
                px = float(np.clip(door_entry_xy[0] - sx * 0.5 + rng.uniform(-25.0, 25.0), 0.0, fit_w))
                py = float(np.clip(door_entry_xy[1] - sy * 0.5 + rng.uniform(-25.0, 25.0), 0.0, fit_l))

            elif mode == 6:
                # Center-floor floating obstacle or bed-side choke
                if placed_bed_box is not None and rng.random() < 0.5:
                    # Choke right next to placed bed long side
                    px = float(np.clip(placed_bed_box[2] + rng.uniform(5.0, 22.0), 0.0, fit_w))
                    py = float(np.clip(placed_bed_box[1] + 20.0, 0.0, fit_l))
                else:
                    px = float(np.clip(W * 0.5 - sx * 0.5 + rng.uniform(-35.0, 35.0), 0.0, fit_w))
                    py = float(np.clip(L * 0.5 - sy * 0.5 + rng.uniform(-35.0, 35.0), 0.0, fit_l))

            else:
                # General random pose anywhere in room
                px = float(rng.uniform(0.0, fit_w))
                py = float(rng.uniform(0.0, fit_l))
                if rng.random() < 0.22 and cand_cat in (CAT_WARDROBE, CAT_STUDY, CAT_STORAGE):
                    front_is_wide = 0.0

            box = (px, py, px + sx, py + sy)
            cx_cm = (box[0] + box[2]) * 0.5
            cy_cm = (box[1] + box[3]) * 0.5

            overlap_hit = any(_boxes_overlap(box, pb, pad=0.5) for pb in placed_boxes)
            door_sweep_hit = any(_rect_door_sweep_hit(box, dr) for dr in doors)
            out_of_bounds = (sx > W + 0.5) or (sy > L + 0.5)

            front_clear_cm, back_gap_cm, left_clear_cm, right_clear_cm = _measure_directional_clearances(
                box, rot, placed_boxes, W, L
            )
            side_gap_cm = min(left_clear_cm, right_clear_cm)
            min_wall_dist = min(box[0], box[1], max(0.0, W - box[2]), max(0.0, L - box[3]))
            front_faces_wall_trap = 1.0 if front_clear_cm < 40.0 else 0.0
            must_touch_wall = 1.0 if cand_must_wall else 0.0

            door_dist = math.hypot(cx_cm - door_center_xy[0], cy_cm - door_center_xy[1])
            bath_dist = math.hypot(cx_cm - bath_door_xy[0], cy_cm - bath_door_xy[1]) if has_bath else 400.0
            win_dist = math.hypot(cx_cm - win_center[0], cy_cm - win_center[1])
            socket_dist = min(math.hypot(cx_cm - sxp, cy_cm - syp) for sxp, syp in sockets)
            fan_dist = math.hypot(cx_cm - fan_xy[0], cy_cm - fan_xy[1]) if has_fan else 220.0

            fx, fy = ROT_FACE_VEC[rot]
            back_x = cx_cm - fx * (sx * 0.45)
            back_y = cy_cm - fy * (sy * 0.45)
            rain_win_d = win_dist if is_raining else 400.0
            local_rh, min_wet_dist = evaluate_local_rh_scalar(
                back_x, back_y, W, L, ambient_rh, ambient_temp, dew_point, bath_dist, rain_win_d, wet_masks
            )
            touches_wet = 1.0 if (min_wet_dist < 18.0 or bath_dist < 105.0) else 0.0

            win_overlap = _boxes_overlap(
                box,
                (win_box[0] - 8.0, win_box[1] - 42.0, win_box[2] + 8.0, win_box[3] + 42.0),
            )
            blocks_win_tall = 1.0 if (cand_z > 135.0 and win_overlap) else 0.0

            # True line-of-sight door sightline test (shielded by tall wardrobes/shelves!)
            in_door_sight = 0.0
            if cand_cat == CAT_SLEEP and door_dist < 280.0:
                head_pt = (cx_cm - fx * (sx * 0.35), cy_cm - fy * (sy * 0.35))
                if abs(head_pt[0] - door_center_xy[0]) < 90.0 or abs(head_pt[1] - door_center_xy[1]) < 90.0:
                    shielded = any(
                        p_z > 130.0 and _segment_hits_box(door_center_xy, head_pt, p_bx)
                        for _, p_bx, _, p_z in placed
                    )
                    if not shielded:
                        in_door_sight = 1.0

            ac_draft = 0.0
            if has_ac and cand_cat == CAT_SLEEP:
                head_x = cx_cm - fx * (sx * 0.35)
                head_y = cy_cm - fy * (sy * 0.35)
                proj = (head_x - ac_pos[0]) * ac_dir[0] + (head_y - ac_pos[1]) * ac_dir[1]
                lat = abs((head_x - ac_pos[0]) * (-ac_dir[1]) + (head_y - ac_pos[1]) * ac_dir[0])
                if 20.0 <= proj <= 260.0 and lat <= 95.0:
                    ac_draft = 1.0

            feet_ward = 0.0
            if cand_cat == CAT_SLEEP:
                for p_cat, p_bx, _, p_z in placed:
                    if p_cat in (CAT_WARDROBE, CAT_APPLIANCE, CAT_STORAGE) and p_z > 130.0:
                        if fy != 0 and p_bx[2] > box[0] + 5 and p_bx[0] < box[2] - 5:
                            dist_f = (p_bx[1] - box[3]) if fy == 1 else (box[1] - p_bx[3])
                            if 0.0 <= dist_f <= 195.0:
                                feet_ward = 1.0
                                break
                        if fx != 0 and p_bx[3] > box[1] + 5 and p_bx[1] < box[3] - 5:
                            dist_f = (p_bx[0] - box[2]) if fx == 1 else (box[0] - p_bx[2])
                            if 0.0 <= dist_f <= 195.0:
                                feet_ward = 1.0
                                break
            elif cand_cat in (CAT_WARDROBE, CAT_APPLIANCE) and placed_bed_box is not None:
                bfx, bfy = ROT_FACE_VEC[placed_bed_rot]
                if bfy != 0 and box[2] > placed_bed_box[0] + 5 and box[0] < placed_bed_box[2] - 5:
                    dist_f = (box[1] - placed_bed_box[3]) if bfy == 1 else (placed_bed_box[1] - box[3])
                    if 0.0 <= dist_f <= 195.0:
                        feet_ward = 1.0
                elif bfx != 0 and box[3] > placed_bed_box[1] + 5 and box[1] < placed_bed_box[3] - 5:
                    dist_f = (box[0] - placed_bed_box[2]) if bfx == 1 else (placed_bed_box[0] - box[2])
                    if 0.0 <= dist_f <= 195.0:
                        feet_ward = 1.0

            req_bed_side = code_cfg["wheelchair_corridor_cm"] if wheelchair else code_cfg["bed_side_cm"]
            if cand_cat == CAT_SLEEP:
                if dual_access or cand_w >= 145.0:
                    bed_access_ratio = 0.5 * min(1.0, left_clear_cm / req_bed_side) + 0.5 * min(1.0, right_clear_cm / req_bed_side)
                else:
                    bed_access_ratio = min(1.0, max(left_clear_cm, right_clear_cm) / req_bed_side)
            elif placed_bed_box is not None:
                _, _, blc, brc = _measure_directional_clearances(
                    placed_bed_box, placed_bed_rot, placed_boxes + [box], W, L
                )
                bed_w_est = (placed_bed_box[2] - placed_bed_box[0]) if placed_bed_rot in (0, 2) else (placed_bed_box[3] - placed_bed_box[1])
                if dual_access or bed_w_est >= 145.0:
                    bed_access_ratio = 0.5 * min(1.0, blc / req_bed_side) + 0.5 * min(1.0, brc / req_bed_side)
                else:
                    bed_access_ratio = min(1.0, max(blc, brc) / req_bed_side)
            else:
                bed_access_ratio = 1.0

            shares_wall_line = 0.0
            adj_bed_head = 0.0
            for p_cat, p_bx, p_rot, _ in placed:
                if min(abs(box[0] - p_bx[0]), abs(box[1] - p_bx[1]), abs(box[2] - p_bx[2]), abs(box[3] - p_bx[3])) < 8.0:
                    shares_wall_line = 1.0
                if cand_cat == CAT_NIGHTSTAND and p_cat == CAT_SLEEP:
                    bfx, bfy = ROT_FACE_VEC[p_rot]
                    head_cy = p_bx[1] + 25.0 if bfy == 1 else (p_bx[3] - 25.0 if bfy == -1 else (p_bx[1] + p_bx[3]) * 0.5)
                    head_cx = p_bx[0] + 25.0 if bfx == 1 else (p_bx[2] - 25.0 if bfx == -1 else (p_bx[0] + p_bx[2]) * 0.5)
                    d_left = math.hypot(cx_cm - p_bx[0], cy_cm - head_cy) if bfy != 0 else math.hypot(cx_cm - head_cx, cy_cm - p_bx[1])
                    d_right = math.hypot(cx_cm - p_bx[2], cy_cm - head_cy) if bfy != 0 else math.hypot(cx_cm - head_cx, cy_cm - p_bx[3])
                    d_head = min(d_left, d_right)
                    adj_bed_head = max(adj_bed_head, float(np.clip(1.0 - max(0.0, d_head - 35.0) / 140.0, 0.0, 1.0)))

            cand_front_pt = (
                float(np.clip(cx_cm + fx * (sx * 0.5 + 25.0), 5.0, W - 5.0)),
                float(np.clip(cy_cm + fy * (sy * 0.5 + 25.0), 5.0, L - 5.0)),
            )
            front_targets = [cand_front_pt]
            for _, p_bx, p_rot, _ in placed:
                pfx, pfy = ROT_FACE_VEC[p_rot]
                pcx = (p_bx[0] + p_bx[2]) * 0.5
                pcy = (p_bx[1] + p_bx[3]) * 0.5
                front_targets.append((
                    float(np.clip(pcx + pfx * ((p_bx[2] - p_bx[0]) * 0.5 + 22.0), 5.0, W - 5.0)),
                    float(np.clip(pcy + pfy * ((p_bx[3] - p_bx[1]) * 0.5 + 22.0), 5.0, L - 5.0)),
                ))

            all_boxes = placed_boxes + [box]
            reach_ratio, core_ratio, reach_free_ratio, wheelchair_ok = _run_human_corridor_bfs(
                W, L, all_boxes, door_entry_xy, front_targets, wheelchair
            )
            central_floor_ok = 1.0 if (core_ratio >= 0.56 and (cand_cat == CAT_SEATING or min_wall_dist <= 38.0)) else 0.0

            on_wall = back_gap_cm <= 8.0
            near_win = win_dist <= 165.0
            if cand_cat == CAT_SLEEP:
                pref_wall = (1.0 if on_wall else 0.12) * (0.30 if win_overlap else 1.0) * (0.42 if touches_wet > 0.5 else 1.0)
            elif cand_cat in (CAT_WARDROBE, CAT_BOOKS, CAT_STORAGE):
                pref_wall = (1.0 if on_wall else 0.10) * (0.18 if blocks_win_tall > 0.5 else 1.0) * (0.32 if touches_wet > 0.5 else 1.0)
            elif cand_cat == CAT_STUDY:
                # Perpendicular to window gives ideal natural side illumination without screen glare
                win_vec_x = ROT_FACE_VEC[win_wall][0]
                win_vec_y = ROT_FACE_VEC[win_wall][1]
                is_perp_win = (fx * win_vec_x + fy * win_vec_y) == 0
                pref_wall = (0.55 if on_wall else 0.20) + (0.20 if near_win and not blocks_win_tall else 0.0) + (0.15 if is_perp_win else 0.0) + (0.10 if socket_dist < 120.0 else 0.0)
                if front_faces_wall_trap > 0.5:
                    pref_wall *= 0.2
            elif cand_cat == CAT_NIGHTSTAND:
                pref_wall = (0.52 if on_wall else 0.15) + 0.48 * adj_bed_head
            elif cand_cat == CAT_SEATING:
                pref_wall = 0.85 if front_clear_cm >= 60.0 else 0.15
            else:
                pref_wall = (0.65 if (on_wall or cand_z < 80.0) else 0.25) + (0.35 if socket_dist < 125.0 else 0.0)
            pref_wall = float(np.clip(pref_wall, 0.0, 1.0))

            # Optical raycast shading + screen glare check
            is_shaded = (cand_cat == CAT_STUDY and win_dist > 235.0) or any(
                p_z > 130.0 and _segment_hits_box((cx_cm, cy_cm), win_center, p_bx)
                for _, p_bx, _, p_z in placed
            )
            study_lux = desk_optical_lux_scalar(win_dist / 100.0, is_shaded, win_peak_lux)
            _, fan_cool_c = fan_convective_cooling_scalar(fan_dist)

            req_pack_clear = code_cfg["wheelchair_corridor_cm"] if wheelchair else 55.0
            if overlap_hit or door_sweep_hit or out_of_bounds:
                lookahead_fit = 0.0
            else:
                lookahead_fit = _lookahead_packability(W, L, all_boxes, doors, remaining_specs, req_pack_clear)

            # Write 48-dim feature vector
            feat = X_out[row_ptr]
            feat[0] = min(1.5, max(0.0, W / 600.0))
            feat[1] = min(1.5, max(0.0, L / 600.0))
            feat[2] = min(3.0, max(0.3, W / max(100.0, L))) / 3.0
            feat[3] = min(1.0, max(0.0, (placed_area + sx * sy) / room_area))
            feat[4] = min(1.0, max(0.0, (ambient_rh - 30.0) / 65.0))
            feat[5] = min(1.0, max(0.0, (ambient_temp - 15.0) / 25.0))
            feat[6] = 1.0 if has_fan else 0.0
            feat[7] = 1.0 if has_ac else 0.0
            feat[8] = 1.0 if dual_access else 0.0
            feat[9] = 1.0 if wheelchair else 0.0
            feat[10 + cand_cat] = 1.0
            feat[18] = min(1.0, max(0.0, sx / W))
            feat[19] = min(1.0, max(0.0, sy / L))
            feat[20] = min(1.0, max(0.0, cand_z / 240.0))
            feat[21] = min(1.0, max(0.0, (sx * sy) / room_area))
            feat[22] = front_is_wide
            feat[23] = must_touch_wall
            feat[24] = min(1.0, max(0.0, cx_cm / W))
            feat[25] = min(1.0, max(0.0, cy_cm / L))
            feat[26] = min(1.0, max(0.0, 1.0 - back_gap_cm / 40.0))
            feat[27] = min(1.0, max(0.0, 1.0 - side_gap_cm / 35.0))
            feat[28] = front_faces_wall_trap
            feat[29] = min(2.0, max(0.0, front_clear_cm / 60.0)) / 2.0
            feat[30] = min(1.0, max(0.0, min_wall_dist / 150.0))
            feat[31] = min(1.0, max(0.0, door_dist / 350.0))
            feat[32] = in_door_sight
            feat[33] = blocks_win_tall
            feat[34] = min(1.0, max(0.0, win_dist / 350.0))
            feat[35] = min(1.0, max(0.0, (local_rh - 35.0) / 55.0))
            feat[36] = touches_wet
            feat[37] = min(1.0, max(0.0, socket_dist / 300.0))
            feat[38] = min(1.0, max(0.0, fan_dist / 300.0))
            feat[39] = ac_draft
            feat[40] = feet_ward
            feat[41] = bed_access_ratio
            feat[42] = min(1.0, max(0.0, placed_area / room_area))
            feat[43] = min(1.0, max(0.0, rem_area / room_area))
            feat[44] = shares_wall_line
            feat[45] = adj_bed_head
            feat[46] = central_floor_ok
            feat[47] = pref_wall

            req_front = code_cfg["wheelchair_corridor_cm"] if wheelchair else (72.0 if cand_cat in (CAT_WARDROBE, CAT_STUDY, CAT_STORAGE) else 56.0)
            front_clear_score = min(1.0, front_clear_cm / req_front)

            seismic_pen = 0.0
            if cand_z > 140.0 and back_gap_cm > 10.0:
                seismic_pen = 1.25 * code_cfg["seismic_anchor_strict"] * min(1.0, (back_gap_cm - 10.0) / 30.0)

            # Tall item looming directly beside/over bed head seismic hazard
            if cand_z > 140.0 and placed_bed_box is not None:
                d_bed = math.hypot(cx_cm - (placed_bed_box[0] + placed_bed_box[2]) * 0.5, cy_cm - (placed_bed_box[1] + placed_bed_box[3]) * 0.5)
                if d_bed < 120.0:
                    seismic_pen += 0.45 * code_cfg["seismic_anchor_strict"]

            # Head 0: Architectural Common Sense, Code Egress & Reachability
            if overlap_hit or door_sweep_hit or out_of_bounds:
                logit0 = -4.5 - (1.0 if overlap_hit else 0.0) - (1.0 if door_sweep_hit else 0.0)
            else:
                wall_anchor_term = (1.95 * feat[26] - 0.65 * (1.0 - feat[26])) if must_touch_wall > 0.5 else (0.4 * feat[26])
                logit0 = (
                    -1.85
                    + 2.20 * front_is_wide
                    + wall_anchor_term
                    - 3.40 * front_faces_wall_trap
                    + 1.70 * front_clear_score
                    + 1.45 * reach_ratio
                    + (0.45 if wheelchair_ok else -1.95)
                    - 1.10 * in_door_sight
                    - 2.20 * blocks_win_tall
                    - 1.05 * touches_wet
                    - 1.65 * feet_ward
                    + 1.80 * bed_access_ratio
                    + 1.50 * pref_wall
                    - seismic_pen
                )
            y0 = 1.0 / (1.0 + math.exp(-max(-18.0, min(18.0, logit0))))

            # Head 1: Hygrothermal Mold Safety, Dew-Point, Fan Cone, Lux & Ergonomics
            rh_excess = max(0.0, local_rh - code_cfg["mold_rh_warn"]) / 25.0
            mold_vuln = 1.55 if cand_cat in (CAT_WARDROBE, CAT_BOOKS, CAT_SLEEP) else 0.85
            mold_pen = mold_vuln * (rh_excess ** 1.35) * 2.25

            fan_bonus = 0.0
            if has_fan and cand_cat in (CAT_SLEEP, CAT_STUDY) and ambient_temp >= 25.0:
                fan_bonus = 0.45 * code_cfg["fan_priority"] * (fan_cool_c / 4.2)
            elif has_fan and ambient_temp >= 29.0 and fan_dist > 235.0:
                fan_bonus = -0.38

            # Cross-ventilation bonus near window in mild climates
            if wind_spd >= 3.5 and win_dist < 140.0 and cand_cat in (CAT_SLEEP, CAT_SEATING):
                fan_bonus += 0.15

            lux_score = 0.0
            if cand_cat == CAT_STUDY:
                if code_cfg["daylight_lux_min"] <= study_lux <= 1200.0:
                    lux_score = 0.90
                elif study_lux < 180.0:
                    lux_score = -0.80
                else:
                    lux_score = 0.35 if study_lux <= 2200.0 else -0.25

            socket_need = 1.40 if cand_cat in (CAT_STUDY, CAT_APPLIANCE, CAT_NIGHTSTAND) else 0.35
            socket_pen = socket_need * feat[37]

            if overlap_hit or out_of_bounds:
                logit1 = -3.6
            else:
                logit1 = (
                    -0.45
                    + 1.15 * feat[26]
                    + 0.65 * feat[27]
                    - 1.55 * blocks_win_tall
                    - 0.72 * feat[35]
                    - mold_pen
                    - 0.88 * touches_wet
                    - socket_pen
                    + fan_bonus
                    + lux_score
                    - 1.50 * ac_draft
                    + 1.05 * shares_wall_line
                    + 1.60 * adj_bed_head
                    + 0.95 * core_ratio
                    - (1.25 if door_sweep_hit else 0.0)
                )
            y1 = 1.0 / (1.0 + math.exp(-max(-18.0, min(18.0, logit1))))

            # Head 2: True Lookahead Packability, Flow Continuity & Core Preservation
            if overlap_hit or door_sweep_hit or out_of_bounds:
                logit2 = -4.1
            else:
                logit2 = (
                    -2.15
                    + 2.55 * lookahead_fit
                    + 1.20 * reach_free_ratio
                    + 1.25 * core_ratio
                    + 1.05 * central_floor_ok
                    + 1.00 * feat[26]
                    + 0.85 * feat[27]
                    - 0.92 * feat[30]
                    + 1.00 * bed_access_ratio
                    + 0.82 * shares_wall_line
                    + (0.35 if wheelchair_ok else -1.55)
                )
            y2 = 1.0 / (1.0 + math.exp(-max(-18.0, min(18.0, logit2))))

            Y_out[row_ptr, 0] = y0
            Y_out[row_ptr, 1] = y1
            Y_out[row_ptr, 2] = y2
            row_ptr += 1

    return X_out, Y_out


def generate_parallel_dataset(n_samples: int, climates, layouts, seed: int = 2026):
    n_rooms = max(160, n_samples // K_CANDIDATES)
    actual_samples = n_rooms * K_CANDIDATES
    climates_arr = np.asarray(climates, dtype=np.float32)

    n_workers = max(1, min(os.cpu_count() or 4, 16))
    print(
        f"[*] Simulating {actual_samples:,} scenarios ({n_rooms:,} rooms x {K_CANDIDATES} poses) "
        f"across {n_workers} parallel 10cm-grid physics workers...",
        flush=True,
    )
    t0 = time.time()

    chunks = []
    base = n_rooms // n_workers
    rem = n_rooms % n_workers
    for w_i in range(n_workers):
        cnt = base + (1 if w_i < rem else 0)
        if cnt > 0:
            chunks.append((seed + w_i * 10007, cnt, climates_arr, layouts))

    X_parts, Y_parts = [], []
    if n_workers == 1 or n_rooms < 2000:
        for ch in chunks:
            xp, yp = _simulate_room_group_worker(ch)
            X_parts.append(xp)
            Y_parts.append(yp)
    else:
        with ProcessPoolExecutor(max_workers=n_workers) as ex:
            futs = [ex.submit(_simulate_room_group_worker, ch) for ch in chunks]
            for fut in as_completed(futs):
                xp, yp = fut.result()
                X_parts.append(xp)
                Y_parts.append(yp)

    X = np.concatenate(X_parts, axis=0)
    Y = np.concatenate(Y_parts, axis=0)
    print(f"[+] High-resolution physics dataset compiled in {time.time() - t0:.1f}s -> {X.shape}", flush=True)
    return X, Y, n_rooms


# ------------------------------------------------------------------------------
# 4. NEURAL PRIMITIVES, DEEP TEACHER ENSEMBLE & RANKED LOGIT DISTILLATION
# ------------------------------------------------------------------------------
def silu(x):
    xc = np.clip(x, -20.0, 20.0)
    return xc / (1.0 + np.exp(-xc))


def silu_grad(x, g):
    xc = np.clip(x, -20.0, 20.0)
    sig = 1.0 / (1.0 + np.exp(-xc))
    return g * (sig * (1.0 + xc * (1.0 - sig)))


def sigmoid(x):
    return 1.0 / (1.0 + np.exp(-np.clip(x, -20.0, 20.0)))


def layer_norm_fwd(x, g, b, eps=1e-5):
    mean = np.mean(x, axis=1, keepdims=True)
    xc = x - mean
    inv_std = 1.0 / np.sqrt(np.mean(xc * xc, axis=1, keepdims=True) + eps)
    xhat = xc * inv_std
    return xhat * g + b, (xhat, inv_std, g)


def layer_norm_bwd(dout, cache):
    xhat, inv_std, g = cache
    dgamma = np.sum(dout * xhat, axis=0)
    dbeta = np.sum(dout, axis=0)
    dxhat = dout * g
    dx = inv_std * (
        dxhat
        - np.mean(dxhat, axis=1, keepdims=True)
        - xhat * np.mean(dxhat * xhat, axis=1, keepdims=True)
    )
    return dx, dgamma, dbeta


def _compute_hybrid_ranked_logit_grad(
    preds, logits, yb, n_rooms_batch, teacher_logits=None,
    bce_w=0.45, huber_w=0.30, rank_w=0.25, kd_logit_w=0.0
):
    """
    Combines BCE + SmoothL1/Huber + All-Pair Intra-Room Ranking Margin Loss
    + Optional Logit-Space Knowledge Distillation matching teacher pre-sigmoid logits!
    """
    B = float(preds.shape[0])
    diff = preds - yb
    mae = float(np.mean(np.abs(diff)))

    d_bce = bce_w * diff / (B * CIVILNET_OUTPUT_DIM)

    delta = 0.06
    abs_e = np.abs(diff)
    d_hub_p = huber_w * np.where(abs_e < delta, diff / delta, np.sign(diff)) / (B * CIVILNET_OUTPUT_DIM)

    d_rank_p = np.zeros_like(preds)
    if rank_w > 0.0 and n_rooms_batch * K_CANDIDATES == preds.shape[0]:
        pg = preds.reshape(n_rooms_batch, K_CANDIDATES, CIVILNET_OUTPUT_DIM)
        yg = yb.reshape(n_rooms_batch, K_CANDIDATES, CIVILNET_OUTPUT_DIM)
        acc_p = np.zeros_like(pg)
        for shift in (1, 2, 3, 4):
            pb = np.roll(pg, shift, axis=1)
            yb_s = np.roll(yg, shift, axis=1)
            dy = yg - yb_s
            abs_dy = np.abs(dy)
            mask = abs_dy > 0.045
            sgn = np.sign(dy)
            req_margin = 0.60 * abs_dy
            viol = np.maximum(0.0, req_margin - sgn * (pg - pb)) * mask
            d_pa = -viol * sgn
            d_pb = viol * sgn
            acc_p += d_pa + np.roll(d_pb, -shift, axis=1)
        d_rank_p = (rank_w * acc_p.reshape(-1, CIVILNET_OUTPUT_DIM)) / (B * CIVILNET_OUTPUT_DIM)

    d_kd_z = 0.0
    if kd_logit_w > 0.0 and teacher_logits is not None:
        # Smooth L1 in logit space prevents sigmoid saturation blindness near 0/1
        z_diff = logits - teacher_logits
        d_kd_z = kd_logit_w * np.clip(z_diff, -2.5, 2.5) / (B * CIVILNET_OUTPUT_DIM)

    sig_deriv = preds * (1.0 - preds) + 1e-4
    d_logits = d_bce + d_kd_z + (d_hub_p + d_rank_p) * sig_deriv
    return d_logits, mae


class TeacherResNetMLP:
    """Ultra-deep configurable ResNet MLP for Stage-1 Teacher Super-Ensemble."""

    def __init__(self, hidden_dim=384, num_blocks=4, proj_dim=192, seed=101):
        self.hidden_dim = hidden_dim
        self.num_blocks = num_blocks
        self.proj_dim = proj_dim
        rng = np.random.default_rng(seed)

        def kaiming(fan_in, fan_out):
            return rng.normal(0.0, math.sqrt(2.0 / fan_in), (fan_out, fan_in)).astype(np.float32)

        self.params = {
            "fc1_w": kaiming(CIVILNET_INPUT_DIM, hidden_dim),
            "fc1_b": np.zeros(hidden_dim, dtype=np.float32),
            "ln1_g": np.ones(hidden_dim, dtype=np.float32),
            "ln1_b": np.zeros(hidden_dim, dtype=np.float32),
            "proj_w": kaiming(hidden_dim, proj_dim),
            "proj_b": np.zeros(proj_dim, dtype=np.float32),
            "out_w": kaiming(proj_dim, CIVILNET_OUTPUT_DIM) * 0.5,
            "out_b": np.zeros(CIVILNET_OUTPUT_DIM, dtype=np.float32),
        }
        for b in range(num_blocks):
            self.params[f"b{b}_w1"] = kaiming(hidden_dim, hidden_dim)
            self.params[f"b{b}_b1"] = np.zeros(hidden_dim, dtype=np.float32)
            self.params[f"b{b}_ln_g"] = np.ones(hidden_dim, dtype=np.float32)
            self.params[f"b{b}_ln_b"] = np.zeros(hidden_dim, dtype=np.float32)
            self.params[f"b{b}_w2"] = kaiming(hidden_dim, hidden_dim) * 0.40
            self.params[f"b{b}_b2"] = np.zeros(hidden_dim, dtype=np.float32)

        self.m = {k: np.zeros_like(v) for k, v in self.params.items()}
        self.v = {k: np.zeros_like(v) for k, v in self.params.items()}
        self.ema = {k: v.copy() for k, v in self.params.items()}
        self.t = 0

    def param_count(self):
        return sum(int(v.size) for v in self.params.values())

    def forward(self, xb, train=False, use_ema=False, return_logits=False):
        p = self.ema if (use_ema and not train) else self.params
        z1 = xb @ p["fc1_w"].T + p["fc1_b"]
        ln1, c_ln1 = layer_norm_fwd(z1, p["ln1_g"], p["ln1_b"])
        h = silu(ln1)
        block_caches = []
        for b in range(self.num_blocks):
            h_in = h
            rz1 = h_in @ p[f"b{b}_w1"].T + p[f"b{b}_b1"]
            rln, crln = layer_norm_fwd(rz1, p[f"b{b}_ln_g"], p[f"b{b}_ln_b"])
            ra1 = silu(rln)
            h = h_in + (ra1 @ p[f"b{b}_w2"].T + p[f"b{b}_b2"])
            if train:
                block_caches.append((h_in, rln, crln, ra1))
        pz = h @ p["proj_w"].T + p["proj_b"]
        pa = silu(pz)
        logits = pa @ p["out_w"].T + p["out_b"]
        preds = sigmoid(logits)
        if not train:
            return (preds, logits) if return_logits else preds
        return preds, logits, (xb, ln1, c_ln1, block_caches, h, pz, pa, preds)

    def train_step(self, xb, yb, n_rooms_batch, lr, wd=1.5e-4, ema_decay=0.9985):
        preds, logits, cache = self.forward(xb, train=True)
        xb, ln1, c_ln1, block_caches, h_last, pz, pa, preds = cache
        p = self.params
        grads = {}

        d_logits, mae = _compute_hybrid_ranked_logit_grad(
            preds, logits, yb, n_rooms_batch, bce_w=0.48, huber_w=0.32, rank_w=0.20
        )

        grads["out_w"] = d_logits.T @ pa
        grads["out_b"] = np.sum(d_logits, axis=0)
        d_pz = silu_grad(pz, d_logits @ p["out_w"])

        grads["proj_w"] = d_pz.T @ h_last
        grads["proj_b"] = np.sum(d_pz, axis=0)
        d_h = d_pz @ p["proj_w"]

        for b in range(self.num_blocks - 1, -1, -1):
            h_in, rln, crln, ra1 = block_caches[b]
            grads[f"b{b}_w2"] = d_h.T @ ra1
            grads[f"b{b}_b2"] = np.sum(d_h, axis=0)
            d_rln = silu_grad(rln, d_h @ p[f"b{b}_w2"])
            d_rz1, grads[f"b{b}_ln_g"], grads[f"b{b}_ln_b"] = layer_norm_bwd(d_rln, crln)
            grads[f"b{b}_w1"] = d_rz1.T @ h_in
            grads[f"b{b}_b1"] = np.sum(d_rz1, axis=0)
            d_h = d_h + (d_rz1 @ p[f"b{b}_w1"])

        d_ln1 = silu_grad(ln1, d_h)
        d_z1, grads["ln1_g"], grads["ln1_b"] = layer_norm_bwd(d_ln1, c_ln1)
        grads["fc1_w"] = d_z1.T @ xb
        grads["fc1_b"] = np.sum(d_z1, axis=0)

        self.t += 1
        b1, b2, eps = 0.9, 0.999, 1e-8
        b1_c = 1.0 - b1 ** self.t
        b2_c = 1.0 - b2 ** self.t
        for k, g in grads.items():
            np.clip(g, -2.0, 2.0, out=g)
            self.m[k] = b1 * self.m[k] + (1.0 - b1) * g
            self.v[k] = b2 * self.v[k] + (1.0 - b2) * (g * g)
            m_hat = self.m[k] / b1_c
            v_hat = self.v[k] / b2_c
            step = m_hat / (np.sqrt(v_hat) + eps)
            if "_w" in k:
                p[k] -= lr * (step + wd * p[k])
            else:
                p[k] -= lr * step
            self.ema[k] = ema_decay * self.ema[k] + (1.0 - ema_decay) * p[k]
        return mae


class CivilNetCompiledModel:
    """Exact TypeScript-compatible Student Model (`civilnet-spatial-v1`, 81,539 params)."""

    def __init__(self, seed=2026):
        rng = np.random.default_rng(seed)

        def kaiming(fan_in, fan_out):
            return rng.normal(0.0, math.sqrt(2.0 / fan_in), (fan_out, fan_in)).astype(np.float32)

        self.params = {
            "fc1_w": kaiming(CIVILNET_INPUT_DIM, CIVILNET_HIDDEN_DIM),
            "fc1_b": np.zeros(CIVILNET_HIDDEN_DIM, dtype=np.float32),
            "ln1_g": np.ones(CIVILNET_HIDDEN_DIM, dtype=np.float32),
            "ln1_b": np.zeros(CIVILNET_HIDDEN_DIM, dtype=np.float32),
            "r1_w1": kaiming(CIVILNET_HIDDEN_DIM, CIVILNET_HIDDEN_DIM),
            "r1_b1": np.zeros(CIVILNET_HIDDEN_DIM, dtype=np.float32),
            "r1_ln1_g": np.ones(CIVILNET_HIDDEN_DIM, dtype=np.float32),
            "r1_ln1_b": np.zeros(CIVILNET_HIDDEN_DIM, dtype=np.float32),
            "r1_w2": kaiming(CIVILNET_HIDDEN_DIM, CIVILNET_HIDDEN_DIM) * 0.5,
            "r1_b2": np.zeros(CIVILNET_HIDDEN_DIM, dtype=np.float32),
            "r2_w1": kaiming(CIVILNET_HIDDEN_DIM, CIVILNET_HIDDEN_DIM),
            "r2_b1": np.zeros(CIVILNET_HIDDEN_DIM, dtype=np.float32),
            "r2_ln1_g": np.ones(CIVILNET_HIDDEN_DIM, dtype=np.float32),
            "r2_ln1_b": np.zeros(CIVILNET_HIDDEN_DIM, dtype=np.float32),
            "r2_w2": kaiming(CIVILNET_HIDDEN_DIM, CIVILNET_HIDDEN_DIM) * 0.5,
            "r2_b2": np.zeros(CIVILNET_HIDDEN_DIM, dtype=np.float32),
            "proj_w": kaiming(CIVILNET_HIDDEN_DIM, CIVILNET_PROJ_DIM),
            "proj_b": np.zeros(CIVILNET_PROJ_DIM, dtype=np.float32),
            "out_w": kaiming(CIVILNET_PROJ_DIM, CIVILNET_OUTPUT_DIM) * 0.5,
            "out_b": np.zeros(CIVILNET_OUTPUT_DIM, dtype=np.float32),
        }
        self.m = {k: np.zeros_like(v) for k, v in self.params.items()}
        self.v = {k: np.zeros_like(v) for k, v in self.params.items()}
        self.ema = {k: v.copy() for k, v in self.params.items()}
        self.t = 0

    def forward(self, xb, train=False, use_ema=False, return_logits=False):
        p = self.ema if (use_ema and not train) else self.params
        z1 = xb @ p["fc1_w"].T + p["fc1_b"]
        ln1, c_ln1 = layer_norm_fwd(z1, p["ln1_g"], p["ln1_b"])
        h1 = silu(ln1)

        r1_z1 = h1 @ p["r1_w1"].T + p["r1_b1"]
        r1_ln, c_r1ln = layer_norm_fwd(r1_z1, p["r1_ln1_g"], p["r1_ln1_b"])
        r1_a1 = silu(r1_ln)
        h2 = h1 + (r1_a1 @ p["r1_w2"].T + p["r1_b2"])

        r2_z1 = h2 @ p["r2_w1"].T + p["r2_b1"]
        r2_ln, c_r2ln = layer_norm_fwd(r2_z1, p["r2_ln1_g"], p["r2_ln1_b"])
        r2_a1 = silu(r2_ln)
        h3 = h2 + (r2_a1 @ p["r2_w2"].T + p["r2_b2"])

        pz = h3 @ p["proj_w"].T + p["proj_b"]
        pa = silu(pz)
        logits = pa @ p["out_w"].T + p["out_b"]
        preds = sigmoid(logits)

        if not train:
            return (preds, logits) if return_logits else preds
        return preds, logits, (xb, ln1, c_ln1, h1, r1_ln, c_r1ln, r1_a1, h2, r2_ln, c_r2ln, r2_a1, h3, pz, pa, preds)

    def train_step(
        self, xb, yb, n_rooms_batch, lr, teacher_logits=None,
        bce_w=0.45, huber_w=0.30, rank_w=0.25, kd_logit_w=0.14, wd=1e-4, ema_decay=0.9985
    ):
        preds, logits, cache = self.forward(xb, train=True)
        (xb, ln1, c_ln1, h1, r1_ln, c_r1ln, r1_a1, h2, r2_ln, c_r2ln, r2_a1, h3, pz, pa, preds) = cache
        p = self.params
        grads = {}

        d_logits, mae = _compute_hybrid_ranked_logit_grad(
            preds, logits, yb, n_rooms_batch,
            teacher_logits=teacher_logits,
            bce_w=bce_w, huber_w=huber_w, rank_w=rank_w, kd_logit_w=kd_logit_w,
        )

        grads["out_w"] = d_logits.T @ pa
        grads["out_b"] = np.sum(d_logits, axis=0)
        d_pz = silu_grad(pz, d_logits @ p["out_w"])

        grads["proj_w"] = d_pz.T @ h3
        grads["proj_b"] = np.sum(d_pz, axis=0)
        d_h3 = d_pz @ p["proj_w"]

        grads["r2_w2"] = d_h3.T @ r2_a1
        grads["r2_b2"] = np.sum(d_h3, axis=0)
        d_r2_ln = silu_grad(r2_ln, d_h3 @ p["r2_w2"])
        d_r2_z1, grads["r2_ln1_g"], grads["r2_ln1_b"] = layer_norm_bwd(d_r2_ln, c_r2ln)
        grads["r2_w1"] = d_r2_z1.T @ h2
        grads["r2_b1"] = np.sum(d_r2_z1, axis=0)
        d_h2 = d_h3 + (d_r2_z1 @ p["r2_w1"])

        grads["r1_w2"] = d_h2.T @ r1_a1
        grads["r1_b2"] = np.sum(d_h2, axis=0)
        d_r1_ln = silu_grad(r1_ln, d_h2 @ p["r1_w2"])
        d_r1_z1, grads["r1_ln1_g"], grads["r1_ln1_b"] = layer_norm_bwd(d_r1_ln, c_r1ln)
        grads["r1_w1"] = d_r1_z1.T @ h1
        grads["r1_b1"] = np.sum(d_r1_z1, axis=0)
        d_h1 = d_h2 + (d_r1_z1 @ p["r1_w1"])

        d_ln1 = silu_grad(ln1, d_h1)
        d_z1, grads["ln1_g"], grads["ln1_b"] = layer_norm_bwd(d_ln1, c_ln1)
        grads["fc1_w"] = d_z1.T @ xb
        grads["fc1_b"] = np.sum(d_z1, axis=0)

        self.t += 1
        b1, b2, eps = 0.9, 0.999, 1e-8
        b1_c = 1.0 - b1 ** self.t
        b2_c = 1.0 - b2 ** self.t
        for k, g in grads.items():
            np.clip(g, -2.0, 2.0, out=g)
            self.m[k] = b1 * self.m[k] + (1.0 - b1) * g
            self.v[k] = b2 * self.v[k] + (1.0 - b2) * (g * g)
            m_hat = self.m[k] / b1_c
            v_hat = self.v[k] / b2_c
            step = m_hat / (np.sqrt(v_hat) + eps)
            if "_w" in k:
                p[k] -= lr * (step + wd * p[k])
            else:
                p[k] -= lr * step
            self.ema[k] = ema_decay * self.ema[k] + (1.0 - ema_decay) * p[k]
        return mae


# ------------------------------------------------------------------------------
# 5. SCHEDULERS, EVALUATION & MULTI-STAGE COMPILATION LOOP
# ------------------------------------------------------------------------------
def _cosine_warmup_lr(epoch, total_epochs, max_lr=4.5e-3, min_lr=2.5e-5, warmup_epochs=3):
    if epoch <= warmup_epochs:
        return min_lr + (max_lr - min_lr) * (epoch / float(max(1, warmup_epochs)))
    prog = (epoch - warmup_epochs) / float(max(1, total_epochs - warmup_epochs))
    return min_lr + 0.5 * (max_lr - min_lr) * (1.0 + math.cos(math.pi * prog))


def _cosine_restart_lr(epoch, cycle_len=22, max_lr=4.8e-3, min_lr=3e-5, warmup=3):
    e_in = ((epoch - 1) % cycle_len) + 1
    cycle_idx = (epoch - 1) // cycle_len
    peak = max_lr * (0.65 ** cycle_idx)
    if e_in <= warmup:
        return min_lr + (peak - min_lr) * (e_in / float(max(1, warmup)))
    prog = (e_in - warmup) / float(max(1, cycle_len - warmup))
    return min_lr + 0.5 * (peak - min_lr) * (1.0 + math.cos(math.pi * prog))


def _predict_batched(model, X_data, batch_size=8192, use_ema=True, return_logits=False):
    preds = np.empty((len(X_data), CIVILNET_OUTPUT_DIM), dtype=np.float32)
    logits = np.empty((len(X_data), CIVILNET_OUTPUT_DIM), dtype=np.float32) if return_logits else None
    for s in range(0, len(X_data), batch_size):
        e = min(len(X_data), s + batch_size)
        out = model.forward(X_data[s:e], train=False, use_ema=use_ema, return_logits=return_logits)
        if return_logits:
            preds[s:e], logits[s:e] = out
        else:
            preds[s:e] = out
    return (preds, logits) if return_logits else preds


def _evaluate_metrics(preds, Y_true):
    val_mae = float(np.mean(np.abs(preds - Y_true)))
    ss_res = float(np.sum((Y_true - preds) ** 2))
    ss_tot = float(np.sum((Y_true - np.mean(Y_true, axis=0)) ** 2)) + 1e-8
    r2 = 1.0 - (ss_res / ss_tot)
    acc_orient = float(np.mean((preds[:, 0] >= 0.5) == (Y_true[:, 0] >= 0.5)))
    acc_clear = float(np.mean((preds[:, 2] >= 0.5) == (Y_true[:, 2] >= 0.5)))

    n_rooms = len(preds) // K_CANDIDATES
    pg = preds[: n_rooms * K_CANDIDATES].reshape(n_rooms, K_CANDIDATES, CIVILNET_OUTPUT_DIM)
    yg = Y_true[: n_rooms * K_CANDIDATES].reshape(n_rooms, K_CANDIDATES, CIVILNET_OUTPUT_DIM)

    pair_correct = 0
    pair_total = 0
    for shift in (1, 2, 3, 4):
        dy = yg - np.roll(yg, shift, axis=1)
        dp = pg - np.roll(pg, shift, axis=1)
        mask = np.abs(dy) > 0.06
        pair_total += int(np.sum(mask))
        pair_correct += int(np.sum((np.sign(dp) == np.sign(dy)) & mask))
    rank_acc = pair_correct / max(1, pair_total)

    # Top-1 room solver selection accuracy (sum of 3 heads, within 0.04 of true optimal pose)
    p_sum = pg.mean(axis=2)
    y_sum = yg.mean(axis=2)
    chosen_idx = np.argmax(p_sum, axis=1)
    chosen_true_score = y_sum[np.arange(n_rooms), chosen_idx]
    best_true_score = np.max(y_sum, axis=1)
    top1_near_opt = float(np.mean((best_true_score - chosen_true_score) <= 0.04))

    return val_mae, r2, acc_orient, acc_clear, rank_acc, top1_near_opt


def _iter_room_grouped_batches(X_rooms, Y_rooms, room_indices, rooms_per_batch, rng, L_teacher_rooms=None):
    order = room_indices.copy()
    rng.shuffle(order)
    perm_k = rng.permutation(K_CANDIDATES)
    for s in range(0, len(order), rooms_per_batch):
        r_sel = order[s : s + rooms_per_batch]
        xb = X_rooms[r_sel][:, perm_k, :].reshape(-1, CIVILNET_INPUT_DIM)
        yb = Y_rooms[r_sel][:, perm_k, :].reshape(-1, CIVILNET_OUTPUT_DIM)
        lb = L_teacher_rooms[r_sel][:, perm_k, :].reshape(-1, CIVILNET_OUTPUT_DIM) if L_teacher_rooms is not None else None
        yield xb, yb, lb, len(r_sel)


def run_trainer(
    samples=1200000,
    epochs=44,
    polish_epochs=12,
    teacher_epochs=24,
    batch_size=2048,
    cv_folds=5,
    output_path="spatial_civilization_ai.json",
    offline=False,
    refresh_online=False,
    seed=2026,
):
    t0 = time.time()
    print("=" * 78, flush=True)
    print("  CivilNet AI v4.0 APEX: Global Multi-Dataset & Deep Distillation Compiler", flush=True)
    print("  Stage 1: 3-Teacher Super-Ensemble (384x4, 320x5, 448x3 ResNets)", flush=True)
    print("  Stage 2: Multi-Cycle Cosine + Two-Round Hard Mining + Ranked Polish", flush=True)
    print("=" * 78, flush=True)

    cache_path = Path(__file__).resolve().parent / ".civilnet_online_cache_v4.json"
    climates, layouts = fetch_online_spatial_and_climate_data(
        cache_path=cache_path, offline=offline, refresh=refresh_online
    )

    X, Y, total_rooms = generate_parallel_dataset(samples, climates, layouts, seed=seed)
    actual_samples = len(X)

    rng = np.random.default_rng(seed)
    room_perm = rng.permutation(total_rooms)
    n_train_rooms = int(0.90 * total_rooms)
    tr_rooms_raw = room_perm[:n_train_rooms]
    va_rooms_raw = room_perm[n_train_rooms:]

    X_r = X.reshape(total_rooms, K_CANDIDATES, CIVILNET_INPUT_DIM)
    Y_r = Y.reshape(total_rooms, K_CANDIDATES, CIVILNET_OUTPUT_DIM)

    X_tr_flat = X_r[tr_rooms_raw].reshape(-1, CIVILNET_INPUT_DIM)
    mean = np.mean(X_tr_flat, axis=0)
    std = np.maximum(np.std(X_tr_flat, axis=0), 1e-3)
    print(f"[+] Feature spread verified: min(std)={float(np.min(std)):.4f}, max(std)={float(np.max(std)):.4f}", flush=True)

    Xn_r = ((X_r - mean) / std).astype(np.float32)
    X_tr_r, Y_tr_r = Xn_r[tr_rooms_raw], Y_r[tr_rooms_raw]
    X_va_r, Y_va_r = Xn_r[va_rooms_raw], Y_r[va_rooms_raw]

    X_tr_flat = X_tr_r.reshape(-1, CIVILNET_INPUT_DIM)
    Y_tr_flat = Y_tr_r.reshape(-1, CIVILNET_OUTPUT_DIM)
    X_va_flat = X_va_r.reshape(-1, CIVILNET_INPUT_DIM)
    Y_va_flat = Y_va_r.reshape(-1, CIVILNET_OUTPUT_DIM)

    rooms_per_batch = max(16, batch_size // K_CANDIDATES)
    tr_room_idx = np.arange(len(X_tr_r))

    # --------------------------------------------------------------------------
    # STAGE 1: 3-MODEL ULTRA-WIDE DEEP TEACHER SUPER-ENSEMBLE
    # --------------------------------------------------------------------------
    teacher_specs = [
        (384, 4, 192, seed + 17),
        (320, 5, 160, seed + 43),
        (448, 3, 224, seed + 79),
    ]
    print(f"\n[*] Stage 1: Training 3-Model Deep Teacher Super-Ensemble ({teacher_epochs} epochs each)...", flush=True)
    teacher_probs_tr = np.zeros_like(Y_tr_flat)
    teacher_logits_tr = np.zeros_like(Y_tr_flat)
    teacher_probs_va = np.zeros_like(Y_va_flat)
    teacher_tr_list = []

    for t_i, (h_dim, n_blk, p_dim, t_seed) in enumerate(teacher_specs, start=1):
        teacher = TeacherResNetMLP(hidden_dim=h_dim, num_blocks=n_blk, proj_dim=p_dim, seed=t_seed)
        print(f"    --> Teacher {t_i}: {h_dim}w x {n_blk} ResBlocks ({teacher.param_count():,} params)", flush=True)
        for ep in range(1, teacher_epochs + 1):
            t_ep = time.time()
            lr = _cosine_warmup_lr(ep, teacher_epochs, max_lr=3.4e-3, min_lr=2.5e-5, warmup_epochs=3)
            loss_acc, b_cnt = 0.0, 0
            for xb, yb, _, r_cnt in _iter_room_grouped_batches(X_tr_r, Y_tr_r, tr_room_idx, rooms_per_batch, rng):
                loss_acc += teacher.train_step(xb, yb, r_cnt, lr=lr)
                b_cnt += 1
            if ep in (1, teacher_epochs // 3, (2 * teacher_epochs) // 3, teacher_epochs):
                p_va = _predict_batched(teacher, X_va_flat, use_ema=True)
                v_mae, v_r2, _, _, v_rk, v_top1 = _evaluate_metrics(p_va, Y_va_flat)
                print(
                    f"        [T{t_i}] Ep [{ep:02d}/{teacher_epochs:02d}] | Train MAE: {loss_acc/b_cnt:.4f} "
                    f"| Val MAE: {v_mae:.4f} | R2: {v_r2:.4f} | RankAcc: {v_rk*100:.2f}% "
                    f"| Top1Opt: {v_top1*100:.1f}% | {time.time()-t_ep:.1f}s",
                    flush=True,
                )

        p_tr_t, l_tr_t = _predict_batched(teacher, X_tr_flat, use_ema=True, return_logits=True)
        p_va_t = _predict_batched(teacher, X_va_flat, use_ema=True)
        teacher_probs_tr += p_tr_t / float(len(teacher_specs))
        teacher_logits_tr += l_tr_t / float(len(teacher_specs))
        teacher_probs_va += p_va_t / float(len(teacher_specs))
        teacher_tr_list.append(p_tr_t)

    e_mae, e_r2, _, _, e_rk, e_top1 = _evaluate_metrics(teacher_probs_va, Y_va_flat)
    print(
        f"[+] Teacher Super-Ensemble Val: MAE={e_mae:.4f} | R2={e_r2:.4f} "
        f"| RankAcc={e_rk*100:.2f}% | Top1Opt={e_top1*100:.2f}%",
        flush=True,
    )

    # Distilled targets + Teacher uncertainty + Logit tensor
    Y_distill_flat = (0.65 * Y_tr_flat + 0.35 * teacher_probs_tr).astype(np.float32)
    Y_distill_r = Y_distill_flat.reshape(len(X_tr_r), K_CANDIDATES, CIVILNET_OUTPUT_DIM)
    L_teacher_r = np.clip(teacher_logits_tr, -12.0, 12.0).reshape(len(X_tr_r), K_CANDIDATES, CIVILNET_OUTPUT_DIM).astype(np.float32)

    t_stack = np.stack(teacher_tr_list, axis=0)
    t_dis = np.mean(np.std(t_stack, axis=0), axis=1)
    t_err = np.mean(np.abs(teacher_probs_tr - Y_tr_flat), axis=1)
    teacher_hardness = (t_err + 0.85 * t_dis).reshape(len(X_tr_r), K_CANDIDATES).mean(axis=1)
    hard_t_idx = np.where(teacher_hardness >= np.percentile(teacher_hardness, 72.0))[0]

    # --------------------------------------------------------------------------
    # STAGE 2A: MULTI-CYCLE DISTILLATION & ACTIVE TWO-PHASE HARD-EXAMPLE MINING
    # --------------------------------------------------------------------------
    print(f"\n[*] Stage 2A: Compiling Student CivilNet ({epochs} epochs, 2 Cosine Cycles + Active Hard Mining)...", flush=True)
    student = CivilNetCompiledModel(seed=seed)
    best_ema = {k: v.copy() for k, v in student.ema.items()}
    best_score = -1e9
    cycle_len = max(12, epochs // 2)
    active_pool = tr_room_idx

    for ep in range(1, epochs + 1):
        t_ep = time.time()
        lr = _cosine_restart_lr(ep, cycle_len=cycle_len, max_lr=4.8e-3, min_lr=3e-5, warmup=3)

        # Active student self-mining at cycle midpoint & cycle restart
        if ep in (max(8, epochs // 3), cycle_len + 1, max(cycle_len + 8, (3 * epochs) // 4)):
            p_tr_cur = _predict_batched(student, X_tr_flat, use_ema=True)
            s_err = np.mean(np.abs(p_tr_cur - Y_tr_flat), axis=1).reshape(len(X_tr_r), K_CANDIDATES).mean(axis=1)
            hard_s_idx = np.where(s_err >= np.percentile(s_err, 75.0))[0]
            active_pool = np.concatenate([tr_room_idx, hard_t_idx, hard_s_idx])

        loss_acc, b_cnt = 0.0, 0
        for xb, yb, lb, r_cnt in _iter_room_grouped_batches(
            X_tr_r, Y_distill_r, active_pool, rooms_per_batch, rng, L_teacher_rooms=L_teacher_r
        ):
            loss_acc += student.train_step(
                xb, yb, r_cnt, lr=lr, teacher_logits=lb,
                bce_w=0.45, huber_w=0.30, rank_w=0.25, kd_logit_w=0.14
            )
            b_cnt += 1

        p_va = _predict_batched(student, X_va_flat, use_ema=True)
        v_mae, v_r2, v_ori, v_clr, v_rk, v_top1 = _evaluate_metrics(p_va, Y_va_flat)
        composite = v_r2 + 0.65 * v_rk + 0.35 * v_top1 - v_mae
        if composite > best_score:
            best_score = composite
            best_ema = {k: v.copy() for k, v in student.ema.items()}

        if ep in (1, 4, 8, 12, cycle_len, cycle_len + 4, epochs - 4, epochs) or ep % 6 == 0:
            tag = " [ACTIVE-MINE]" if len(active_pool) > len(tr_room_idx) else ""
            print(
                f"    --> Ep [{ep:02d}/{epochs:02d}]{tag} | LossMAE: {loss_acc/b_cnt:.4f} "
                f"| ValMAE: {v_mae:.4f} | R2: {v_r2:.4f} | RankAcc: {v_rk*100:.2f}% "
                f"| Top1Opt: {v_top1*100:.2f}% | {time.time()-t_ep:.1f}s",
                flush=True,
            )

    student.params = {k: v.copy() for k, v in best_ema.items()}
    student.ema = {k: v.copy() for k, v in best_ema.items()}

    # --------------------------------------------------------------------------
    # STAGE 2B: HIGH-PRECISION RANKING & CALIBRATION POLISH
    # --------------------------------------------------------------------------
    print(f"\n[*] Stage 2B: High-Precision Ranking & Calibration Polish ({polish_epochs} epochs)...", flush=True)
    polish_pool = np.concatenate([tr_room_idx, hard_t_idx])
    for ep in range(1, polish_epochs + 1):
        t_ep = time.time()
        lr = _cosine_warmup_lr(ep, polish_epochs, max_lr=4.0e-4, min_lr=4.0e-6, warmup_epochs=1)
        loss_acc, b_cnt = 0.0, 0
        for xb, yb, lb, r_cnt in _iter_room_grouped_batches(
            X_tr_r, Y_distill_r, polish_pool, rooms_per_batch, rng, L_teacher_rooms=L_teacher_r
        ):
            loss_acc += student.train_step(
                xb, yb, r_cnt, lr=lr, teacher_logits=lb,
                bce_w=0.40, huber_w=0.28, rank_w=0.32, kd_logit_w=0.10, wd=5e-5, ema_decay=0.999
            )
            b_cnt += 1

        p_va = _predict_batched(student, X_va_flat, use_ema=True)
        v_mae, v_r2, v_ori, v_clr, v_rk, v_top1 = _evaluate_metrics(p_va, Y_va_flat)
        composite = v_r2 + 0.65 * v_rk + 0.35 * v_top1 - v_mae
        if composite > best_score:
            best_score = composite
            best_ema = {k: v.copy() for k, v in student.ema.items()}

        print(
            f"    [Polish {ep:02d}/{polish_epochs:02d}] | ValMAE: {v_mae:.4f} | R2: {v_r2:.4f} "
            f"| RankAcc: {v_rk*100:.2f}% | Top1Opt: {v_top1*100:.2f}% | {time.time()-t_ep:.1f}s",
            flush=True,
        )

    student.params = best_ema
    student.ema = {k: v.copy() for k, v in best_ema.items()}

    # 5-Fold Out-of-Fold Diagnostic Check
    if cv_folds > 1 and total_rooms >= 500:
        cv_subset_rooms = min(total_rooms, 30000)
        fold_size = cv_subset_rooms // cv_folds
        cv_r2s = []
        cv_ep = 10
        for fk in range(cv_folds):
            vs, ve = fk * fold_size, (fk + 1) * fold_size
            va_f = room_perm[vs:ve]
            tr_f = np.concatenate([room_perm[:vs], room_perm[ve:cv_subset_rooms]])
            m_f = CivilNetCompiledModel(seed=seed + 200 + fk)
            f_idx = np.arange(len(tr_f))
            for e_f in range(1, cv_ep + 1):
                lr_f = _cosine_warmup_lr(e_f, cv_ep, max_lr=4.5e-3, min_lr=4e-5, warmup_epochs=2)
                for xb, yb, _, rc in _iter_room_grouped_batches(Xn_r[tr_f], Y_r[tr_f], f_idx, rooms_per_batch, rng):
                    m_f.train_step(xb, yb, rc, lr=lr_f, kd_logit_w=0.0)
            pf = _predict_batched(m_f, Xn_r[va_f].reshape(-1, CIVILNET_INPUT_DIM), use_ema=True)
            _, r2_f, _, _, _, _ = _evaluate_metrics(pf, Y_r[va_f].reshape(-1, CIVILNET_OUTPUT_DIM))
            cv_r2s.append(r2_f)
        print(f"[+] {cv_folds}-Fold OOF Generalization Mean R2: {float(np.mean(cv_r2s)):.4f}", flush=True)

    elapsed = time.time() - t0
    preds_va = _predict_batched(student, X_va_flat, use_ema=True)
    val_mae, r2, acc_orient, acc_clear, acc_rank, acc_top1 = _evaluate_metrics(preds_va, Y_va_flat)

    head_r2s = []
    for h in range(CIVILNET_OUTPUT_DIM):
        ss_r = float(np.sum((Y_va_flat[:, h] - preds_va[:, h]) ** 2))
        ss_t = float(np.sum((Y_va_flat[:, h] - np.mean(Y_va_flat[:, h])) ** 2)) + 1e-8
        head_r2s.append(1.0 - ss_r / ss_t)

    print("\n" + "-" * 78, flush=True)
    print("  Final APEX Distilled CivilNet Validation Metrics (Held-Out Rooms):")
    print(f"    - Mean Absolute Error (MAE):    {val_mae:.4f}")
    print(f"    - Overall Manifold Fit (R2):    {r2:.4f}  (H0={head_r2s[0]:.4f}, H1={head_r2s[1]:.4f}, H2={head_r2s[2]:.4f})")
    print(f"    - Orientation Validity Acc:     {acc_orient * 100:.2f}%")
    print(f"    - Packability & Flow Acc:       {acc_clear * 100:.2f}%")
    print(f"    - Intra-Room Pairwise Rank Acc: {acc_rank * 100:.2f}%")
    print(f"    - Top-1 Near-Optimal Pose Acc:  {acc_top1 * 100:.2f}%")
    print(f"    - Total Run Time:               {elapsed:.1f}s")
    print("-" * 78, flush=True)

    export_obj = {
        "format": "civilnet-spatial-v1",
        "version": "4.0.0-apex-super-distilled",
        "trainedOn": f"APEX Global Online+10cm-BFS+Lookahead ({actual_samples:,} Scenarios, {len(climates):,} Climate Hrs, {len(layouts):,} Layouts)",
        "paramCount": sum(int(v.size) for v in student.params.values()),
        "dims": {
            "input": CIVILNET_INPUT_DIM,
            "hidden": CIVILNET_HIDDEN_DIM,
            "proj": CIVILNET_PROJ_DIM,
            "output": CIVILNET_OUTPUT_DIM,
        },
        "metrics": {
            "cvFolds": int(cv_folds),
            "valMae": round(val_mae, 4),
            "valR2": round(r2, 4),
            "orientationAcc": round(acc_orient, 4),
            "reachabilityAcc": round(acc_clear, 4),
            "rankingAcc": round(acc_rank, 4),
            "top1NearOptAcc": round(acc_top1, 4),
            "samplesTrained": int(actual_samples),
            "epochs": int(epochs + polish_epochs),
            "trainSeconds": round(elapsed, 1),
        },
        "normMean": [round(float(v), 5) for v in mean],
        "normStd": [round(float(v), 5) for v in std],
        "layers": {k: [round(float(w), 5) for w in v.reshape(-1)] for k, v in student.params.items()},
    }

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(export_obj, f, separators=(",", ":"))

    print(f"[SUCCESS] Exported -> {output_path} ({os.path.getsize(output_path)/1024:.1f} KB)", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="CivilNet Spatial AI v4.0 APEX Compiler")
    parser.add_argument("--samples", type=int, default=1200000)
    parser.add_argument("--epochs", type=int, default=44)
    parser.add_argument("--polish-epochs", type=int, default=12)
    parser.add_argument("--teacher-epochs", type=int, default=24)
    parser.add_argument("--batch-size", type=int, default=2048)
    parser.add_argument("--cv-folds", type=int, default=5)
    parser.add_argument("--output", type=str, default="spatial_civilization_ai.json")
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--refresh-online", action="store_true")
    parser.add_argument("--low-priority", action="store_true")
    parser.add_argument("--seed", type=int, default=2026)
    args = parser.parse_args()
    run_trainer(
        samples=args.samples,
        epochs=args.epochs,
        polish_epochs=args.polish_epochs,
        teacher_epochs=args.teacher_epochs,
        batch_size=args.batch_size,
        cv_folds=args.cv_folds,
        output_path=args.output,
        offline=args.offline,
        refresh_online=args.refresh_online,
        seed=args.seed,
    )
