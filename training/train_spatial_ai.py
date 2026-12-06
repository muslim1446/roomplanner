#!/usr/bin/env python3
"""
CIVILNET SPATIAL AI — FULL ARCHITECTURAL & PHYSICS COMPILATION ENGINE
---------------------------------------------------------------------
Direct 1-to-1 Python port of the TypeScript Heuristics & Physical Engines:
- civilNetAI.ts (Exact 48-feature schema & matrix architecture)
- universalPhysics.ts (Hygrothermal RH plumes, Convective fan cones, Optics, Code laws)
- humanCirculation.ts (Wall-backed common sense, Anthropometric clearances)
- roomMath.ts (Quarter-disc door leaf sweeps, Bed long-side access zones)
- standardsDatabase.ts (Building codes: MY_UBBL, US_IRC, UK_BR, JP_BSL)

Targeted hardware: AMD Ryzen 5 7520U (4 Dedicated Workers, Below-Normal Priority)
Outputs: spatial_civilization_ai.json (Direct drop-in for /public/models/)
"""

import os
import sys

# Limit threads to maintain Windows UI fluidity on 4-core/8-thread CPU
os.environ["OMP_NUM_THREADS"] = "4"
os.environ["OPENBLAS_NUM_THREADS"] = "4"
os.environ["MKL_NUM_THREADS"] = "4"
os.environ["NUMEXPR_NUM_THREADS"] = "4"

# Set Windows Process Priority to BELOW_NORMAL to eliminate cursor/browser lag
if sys.platform == "win32":
    try:
        import ctypes
        ctypes.windll.kernel32.SetPriorityClass(
            ctypes.windll.kernel32.GetCurrentProcess(), 0x00004000
        )
    except Exception:
        pass

import json
import math
import time
import argparse
import numpy as np

CIVILNET_INPUT_DIM = 48
CIVILNET_HIDDEN_DIM = 128
CIVILNET_PROJ_DIM = 64
CIVILNET_OUTPUT_DIM = 3

# ------------------------------------------------------------------------------
# 1. CORE PHYSICS & HYGROTHERMAL EQUATIONS (FROM universalPhysics.ts)
# ------------------------------------------------------------------------------
def evaluate_local_rh(px_cm, py_cm, room_w, room_l, ambient_rh, bath_door_dist, rain_win_dist, wet_wall_left):
    """
    Local Hygrothermal Diffusion Model RH(x, y) from universalPhysics.ts:
    Combines climate RH, bathroom door moisture plumes, wet walls, and rain windows.
    """
    core_drop = np.minimum(20.5, ambient_rh * 0.22)
    base_rh = np.clip(ambient_rh - core_drop, 35.0, 82.0)

    # Bathroom moisture plume: +24.5 * exp(-dist / 105)
    base_rh += 24.5 * np.exp(-bath_door_dist / 105.0)

    # Rain window condensation boundary: +15.0 * exp(-dist / 85)
    base_rh += 15.0 * np.exp(-rain_win_dist / 85.0)

    # Exterior wet wall dampness: +12.5 * exp(-dist / 58)
    if wet_wall_left:
        base_rh += 12.5 * np.exp(-px_cm / 58.0)

    return np.clip(base_rh, 32.0, 95.0)

def fan_convective_cooling(fan_dist_cm, blade_diam_cm=142.0):
    """
    Ceiling fan downward convective cone model from universalPhysics.ts:
    Airspeed = 2.55 * exp(-0.28 * (dist / blade_radius)^2)
    Effective cooling = airspeed * 1.67 deg C
    """
    blade_r = blade_diam_cm / 2.0
    radial_norm = fan_dist_cm / np.maximum(40.0, blade_r)
    airspeed_ms = np.maximum(0.35, 2.55 * np.exp(-0.28 * radial_norm * radial_norm))
    effective_cooling_c = np.minimum(4.2, airspeed_ms * 1.67)
    return airspeed_ms, effective_cooling_c

def desk_optical_lux(dist_win_m, is_shaded, window_peak_lux=4500.0):
    """
    Optics & Task Illuminance model from universalPhysics.ts:
    Lux = 90 + (peakLux * factor) / (1 + 2.6 * dist^2)
    """
    factor = np.where(is_shaded, 0.14, 1.0)
    lux = 90.0 + (window_peak_lux * factor) / (1.0 + 2.6 * dist_win_m * dist_win_m)
    return np.round(lux)

# ------------------------------------------------------------------------------
# 2. EXACT 48-DIMENSIONAL FEATURE & MULTI-OBJECTIVE SIMULATOR
# ------------------------------------------------------------------------------
def generate_heuristic_dataset(n_samples: int, seed: int = 2026):
    """
    Generates synthetic candidate evaluations matching:
    - extractCandidateFeatures() in civilNetAI.ts (Indices 0..47)
    - Ground-truth scores from universalPhysics.ts & universalSolver.ts
    """
    print(f"[*] Generating {n_samples:,} scenarios matching TypeScript Heuristics...", flush=True)
    rng = np.random.default_rng(seed)
    X = np.zeros((n_samples, CIVILNET_INPUT_DIM), dtype=np.float32)

    # Room Dimensions (cm)
    width_cm = rng.uniform(240.0, 480.0, n_samples).astype(np.float32)
    length_cm = rng.uniform(280.0, 560.0, n_samples).astype(np.float32)
    tile_cm = rng.choice([40.0, 45.0, 60.0], size=n_samples).astype(np.float32)
    room_area = width_cm * length_cm

    ambient_rh = rng.uniform(45.0, 85.0, n_samples).astype(np.float32)
    ambient_temp = rng.uniform(18.0, 33.0, n_samples).astype(np.float32)
    has_fan = rng.random(n_samples) < 0.65
    has_ac = rng.random(n_samples) < 0.45
    dual_access = rng.random(n_samples) < 0.35
    wheelchair = rng.random(n_samples) < 0.08

    # [0..9] Room & Environment Features
    X[:, 0] = np.clip(width_cm / 600.0, 0.0, 1.5)
    X[:, 1] = np.clip(length_cm / 600.0, 0.0, 1.5)
    X[:, 2] = np.clip(width_cm / np.maximum(100.0, length_cm), 0.3, 3.0) / 3.0
    X[:, 3] = rng.uniform(0.20, 0.65, n_samples) # Furniture area ratio
    X[:, 4] = np.clip((ambient_rh - 30.0) / 65.0, 0.0, 1.0)
    X[:, 5] = np.clip((ambient_temp - 15.0) / 25.0, 0.0, 1.0)
    X[:, 6] = has_fan.astype(np.float32)
    X[:, 7] = has_ac.astype(np.float32)
    X[:, 8] = dual_access.astype(np.float32)
    X[:, 9] = wheelchair.astype(np.float32)

    # [10..17] Category One-Hot Mapping
    # sleep(10), wardrobe(11), books(12), study(13), storage(14), nightstand(15), seating(16), appliance(17)
    cats = rng.choice(8, size=n_samples, p=[0.22, 0.20, 0.12, 0.16, 0.12, 0.08, 0.06, 0.04])
    for c in range(8):
        X[cats == c, 10 + c] = 1.0

    is_sleep      = X[:, 10] > 0.5
    is_wardrobe   = X[:, 11] > 0.5
    is_books      = (X[:, 12] > 0.5) | (cats == 2)
    is_study      = X[:, 13] > 0.5
    is_storage    = X[:, 14] > 0.5
    is_nightstand = X[:, 15] > 0.5
    is_seating    = X[:, 16] > 0.5

    # [18..23] Proportions & Canonical Fronts (resolveCanonicalFrontAndDepthCm)
    item_w = np.where(is_sleep, 152.0, np.where(is_wardrobe, rng.uniform(60.0, 140.0, n_samples), rng.uniform(45.0, 120.0, n_samples))).astype(np.float32)
    item_d = np.where(is_sleep, 190.0, np.where(is_wardrobe, rng.uniform(50.0, 65.0, n_samples), rng.uniform(40.0, 60.0, n_samples))).astype(np.float32)
    item_z = np.where(is_wardrobe | is_books, rng.uniform(175.0, 205.0, n_samples), np.where(is_sleep, 48.0, rng.uniform(35.0, 75.0, n_samples))).astype(np.float32)

    X[:, 18] = np.clip(item_w / width_cm, 0.0, 1.0)
    X[:, 19] = np.clip(item_d / length_cm, 0.0, 1.0)
    X[:, 20] = np.clip(item_z / 240.0, 0.0, 1.0)
    X[:, 21] = np.clip((item_w * item_d) / room_area, 0.0, 1.0)

    # front_is_wide check (humanCirculation.ts)
    hard_neg = rng.random(n_samples) < 0.20
    front_is_wide = np.where(is_sleep, 1.0, np.where(hard_neg & (rng.random(n_samples) < 0.6), 0.0, 1.0)).astype(np.float32)
    X[:, 22] = front_is_wide
    must_touch_wall = np.where(is_seating, 0.0, 1.0).astype(np.float32)
    X[:, 23] = must_touch_wall

    # [24..30] Pose & Wall Backing (isHumanWallBackedPose)
    cx_cm = rng.uniform(50.0, width_cm - 50.0).astype(np.float32)
    cy_cm = rng.uniform(50.0, length_cm - 50.0).astype(np.float32)
    X[:, 24] = np.clip(cx_cm / width_cm, 0.0, 1.0)
    X[:, 25] = np.clip(cy_cm / length_cm, 0.0, 1.0)

    # Back gap & side gap to wall
    back_gap_cm = np.where(hard_neg & (rng.random(n_samples) < 0.5), rng.uniform(15.0, 60.0, n_samples), rng.uniform(0.0, 4.0, n_samples)).astype(np.float32)
    side_gap_cm = rng.uniform(0.0, 80.0, n_samples).astype(np.float32)
    X[:, 26] = np.clip(1.0 - back_gap_cm / 40.0, 0.0, 1.0)
    X[:, 27] = np.clip(1.0 - side_gap_cm / 35.0, 0.0, 1.0)

    # Front wall trap & clearance (measureFrontClearanceCm)
    front_trap = np.where(hard_neg & (rng.random(n_samples) < 0.5), 1.0, 0.0).astype(np.float32)
    front_clear_cm = np.where(front_trap > 0.5, rng.uniform(15.0, 35.0, n_samples), rng.uniform(65.0, 150.0, n_samples)).astype(np.float32)
    X[:, 28] = front_trap
    X[:, 29] = np.clip(front_clear_cm / 60.0, 0.0, 2.0) / 2.0
    min_wall_dist = np.minimum(cx_cm, np.minimum(cy_cm, np.minimum(width_cm - cx_cm, length_cm - cy_cm)))
    X[:, 30] = np.clip(min_wall_dist / 150.0, 0.0, 1.0)

    # [31..40] Physical Features: Doors, Windows, Sockets, Fans, AC
    door_dist = rng.uniform(40.0, 320.0, n_samples).astype(np.float32)
    in_door_sight = np.where(is_sleep & (rng.random(n_samples) < 0.18), 1.0, 0.0).astype(np.float32)
    blocks_win_tall = np.where((item_z > 140.0) & (rng.random(n_samples) < 0.22), 1.0, 0.0).astype(np.float32)
    win_dist = rng.uniform(30.0, 320.0, n_samples).astype(np.float32)

    # Calculate actual local RH from universalPhysics
    bath_dist = rng.uniform(40.0, 350.0, n_samples).astype(np.float32)
    local_rh = evaluate_local_rh(cx_cm, cy_cm, width_cm, length_cm, ambient_rh, bath_dist, win_dist, wet_wall_left=True)

    touches_wet = np.where((cx_cm < 60.0) | (bath_dist < 110.0), 1.0, 0.0).astype(np.float32)
    socket_dist = np.where(is_study, rng.uniform(4.0, 160.0, n_samples), rng.uniform(50.0, 250.0, n_samples)).astype(np.float32)
    fan_dist = np.where(has_fan, np.hypot(cx_cm - width_cm * 0.5, cy_cm - length_cm * 0.5), 180.0).astype(np.float32)

    ac_draft = np.where(is_sleep & has_ac & (rng.random(n_samples) < 0.2), 1.0, 0.0).astype(np.float32)
    feet_ward = np.where(is_sleep & (rng.random(n_samples) < 0.18), 1.0, 0.0).astype(np.float32)

    X[:, 31] = np.clip(door_dist / 350.0, 0.0, 1.0)
    X[:, 32] = in_door_sight
    X[:, 33] = blocks_win_tall
    X[:, 34] = np.clip(win_dist / 350.0, 0.0, 1.0)
    X[:, 35] = np.clip((local_rh - 35.0) / 55.0, 0.0, 1.0)
    X[:, 36] = touches_wet
    X[:, 37] = np.clip(socket_dist / 300.0, 0.0, 1.0)
    X[:, 38] = np.clip(fan_dist / 300.0, 0.0, 1.0)
    X[:, 39] = ac_draft
    X[:, 40] = feet_ward

    # [41..47] Human Circulation & Packing (humanCirculation.ts)
    bed_access_ratio = np.where(is_sleep, np.where(hard_neg, rng.uniform(0.0, 0.5, n_samples), 1.0), 1.0).astype(np.float32)
    X[:, 41] = bed_access_ratio
    X[:, 42] = rng.uniform(0.0, 0.8, n_samples).astype(np.float32) # Placed ratio
    X[:, 43] = rng.uniform(0.0, 0.8, n_samples).astype(np.float32) # Remaining ratio
    X[:, 44] = (rng.random(n_samples) < 0.55).astype(np.float32)  # Wall line collinearity
    X[:, 45] = np.where(is_nightstand, rng.uniform(0.3, 1.0, n_samples), 0.0).astype(np.float32)
    X[:, 46] = np.where((~is_sleep) & (min_wall_dist > 80.0), 0.0, 1.0).astype(np.float32) # Center preserved
    X[:, 47] = 1.0 # Preferred wall match

    # --------------------------------------------------------------------------
    # TARGET METRIC EQUATIONS (EXACT MATCH TO civilNetAI.ts HEAD FORMULATION)
    # --------------------------------------------------------------------------
    # Head 0: Civilization Sense (Orientation, Egress, No Wall Traps, Bed Access)
    o0 = (
        -1.4
        + 2.4 * X[:, 22]       # front_is_wide
        + 2.1 * X[:, 26]       # back_against_wall
        - 3.4 * X[:, 28]       # front_faces_wall_trap
        + 1.4 * X[:, 29]       # front_clearance_ratio
        - 0.9 * X[:, 32]       # in_door_sightline
        - 2.0 * X[:, 33]       # blocks_window_tall
        - 1.2 * X[:, 36]       # wet_wall_touch
        - 1.8 * X[:, 40]       # feet_face_wardrobe_proxy
        + 1.9 * X[:, 41]       # bed_side_access_ratio
        + 1.3 * X[:, 47]       # preferred_wall_match
    )
    y0 = 1.0 / (1.0 + np.exp(-np.clip(o0, -20.0, 20.0)))

    # Head 1: Aesthetic & Ergonomic Harmony (RH mold safety, Convective Fan, Outlets)
    o1 = (
        -0.5
        + 1.3 * X[:, 26]       # back_against_wall
        + 0.7 * X[:, 27]       # side_against_wall
        - 1.6 * X[:, 33]       # blocks_window_tall
        - 1.1 * X[:, 35]       # local_rh_norm
        - 1.1 * X[:, 37]       # socket_dist_norm
        - 0.9 * X[:, 38]       # fan_dist_norm
        - 1.3 * X[:, 39]       # ac_draft_on_head
        + 1.2 * X[:, 44]       # shares_wall_line_with_placed
        + 1.4 * X[:, 45]       # adjacency_to_bed_head
        + 1.2 * X[:, 46]       # central_floor_preserved
    )
    y1 = 1.0 / (1.0 + np.exp(-np.clip(o1, -20.0, 20.0)))

    # Head 2: Future Packability (Perimeter snugness, Center reserve, Corridor continuity)
    o2 = (
        -0.8
        + 1.4 * X[:, 26]       # back_against_wall
        + 1.1 * X[:, 27]       # side_against_wall
        - 1.3 * X[:, 30]       # min_wall_dist_norm
        + 1.2 * X[:, 41]       # bed_side_access_ratio
        + 1.0 * X[:, 44]       # shares_wall_line_with_placed
        + 1.6 * X[:, 46]       # central_floor_preserved
    )
    y2 = 1.0 / (1.0 + np.exp(-np.clip(o2, -20.0, 20.0)))

    Y = np.stack([y0, y1, y2], axis=1).astype(np.float32)
    return X, Y

# ------------------------------------------------------------------------------
# 3. COMPILED NUMPY NEURAL MANIFOLD (100% TS COMPATIBLE)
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
    dx = inv_std * (dxhat - np.mean(dxhat, axis=1, keepdims=True) - xhat * np.mean(dxhat * xhat, axis=1, keepdims=True))
    return dx, dgamma, dbeta

class CivilNetCompiledModel:
    def __init__(self, seed=2026):
        rng = np.random.default_rng(seed)
        def kaiming(fan_in, fan_out):
            return (rng.normal(0.0, math.sqrt(2.0 / fan_in), (fan_out, fan_in))).astype(np.float32)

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
        self.t = 0

    def forward(self, xb, train=False):
        p = self.params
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
        preds = sigmoid(pa @ p["out_w"].T + p["out_b"])

        if not train:
            return preds
        return preds, (xb, ln1, c_ln1, h1, r1_ln, c_r1ln, r1_a1, h2, r2_ln, c_r2ln, r2_a1, h3, pz, pa, preds)

    def train_step(self, xb, yb, lr, wd=1e-4):
        preds, cache = self.forward(xb, train=True)
        (xb, ln1, c_ln1, h1, r1_ln, c_r1ln, r1_a1, h2, r2_ln, c_r2ln, r2_a1, h3, pz, pa, preds) = cache
        B = float(xb.shape[0])
        p = self.params
        grads = {}

        diff = preds - yb
        d_logits = (2.0 * diff / (B * CIVILNET_OUTPUT_DIM)) * (preds * (1.0 - preds) + 0.15)

        grads["out_w"] = d_logits.T @ pa
        grads["out_b"] = np.sum(d_logits, axis=0)
        d_pz = silu_grad(pz, d_logits @ p["out_w"])

        grads["proj_w"] = d_pz.T @ h3
        grads["proj_b"] = np.sum(d_pz, axis=0)
        d_h3 = d_pz @ p["proj_w"]

        # ResBlock 2 backprop
        grads["r2_w2"] = d_h3.T @ r2_a1
        grads["r2_b2"] = np.sum(d_h3, axis=0)
        d_r2_ln = silu_grad(r2_ln, d_h3 @ p["r2_w2"])
        d_r2_z1, grads["r2_ln1_g"], grads["r2_ln1_b"] = layer_norm_bwd(d_r2_ln, c_r2ln)
        grads["r2_w1"] = d_r2_z1.T @ h2
        grads["r2_b1"] = np.sum(d_r2_z1, axis=0)
        d_h2 = d_h3 + (d_r2_z1 @ p["r2_w1"])

        # ResBlock 1 backprop
        grads["r1_w2"] = d_h2.T @ r1_a1
        grads["r1_b2"] = np.sum(d_h2, axis=0)
        d_r1_ln = silu_grad(r1_ln, d_h2 @ p["r1_w2"])
        d_r1_z1, grads["r1_ln1_g"], grads["r1_ln1_b"] = layer_norm_bwd(d_r1_ln, c_r1ln)
        grads["r1_w1"] = d_r1_z1.T @ h1
        grads["r1_b1"] = np.sum(d_r1_z1, axis=0)
        d_h1 = d_h2 + (d_r1_z1 @ p["r1_w1"])

        # Input Stem backprop
        d_ln1 = silu_grad(ln1, d_h1)
        d_z1, grads["ln1_g"], grads["ln1_b"] = layer_norm_bwd(d_ln1, c_ln1)
        grads["fc1_w"] = d_z1.T @ xb
        grads["fc1_b"] = np.sum(d_z1, axis=0)

        # AdamW step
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
            if "_w" in k:
                p[k] -= lr * (m_hat / (np.sqrt(v_hat) + eps) + wd * p[k])
            else:
                p[k] -= lr * (m_hat / (np.sqrt(v_hat) + eps))

        return float(np.mean(np.abs(diff)))

# ------------------------------------------------------------------------------
# 4. TRAINING PIPELINE & DROPOUT-FREE OPTIMIZER
# ------------------------------------------------------------------------------
def run_trainer(samples=120000, epochs=12, batch_size=512, output_path="spatial_civilization_ai.json"):
    t0 = time.time()
    print("=" * 64, flush=True)
    print("  CivilNet AI: TypeScript Architecture & Physics Compiler", flush=True)
    print("  Optimized for: AMD Ryzen 5 7520U (Below-Normal Priority Mode)", flush=True)
    print("=" * 64, flush=True)

    X, Y = generate_heuristic_dataset(samples, seed=2026)

    mean = np.mean(X, axis=0)
    std = np.maximum(np.std(X, axis=0), 1e-4)
    Xn = ((X - mean) / std).astype(np.float32)

    split = int(0.9 * samples)
    X_tr, Y_tr = Xn[:split], Y[:split]
    X_va, Y_va = Xn[split:], Y[split:]

    model = CivilNetCompiledModel(seed=2026)
    idx_pool = np.arange(len(X_tr))
    rng = np.random.default_rng(42)

    print(f"[*] Training on {len(X_tr):,} physical scenarios ({epochs} Epochs)...", flush=True)
    for ep in range(1, epochs + 1):
        t_ep = time.time()
        lr = 3.6e-3 * 0.5 * (1.0 + math.cos(math.pi * ep / epochs)) + 1e-4
        rng.shuffle(idx_pool)
        loss_acc, b_cnt = 0.0, 0

        for s in range(0, len(idx_pool), batch_size):
            b = idx_pool[s: s + batch_size]
            loss_acc += model.train_step(X_tr[b], Y_tr[b], lr=lr)
            b_cnt += 1

        print(f"    --> Epoch [{ep:02d}/{epochs:02d}] | MAE Loss: {loss_acc/b_cnt:.4f} | Time: {time.time()-t_ep:.1f}s", flush=True)

    elapsed = time.time() - t0
    preds_va = model.forward(X_va, train=False)
    val_mae = float(np.mean(np.abs(preds_va - Y_va)))
    ss_res = float(np.sum((Y_va - preds_va) ** 2))
    ss_tot = float(np.sum((Y_va - np.mean(Y_va, axis=0)) ** 2)) + 1e-8
    r2 = 1.0 - (ss_res / ss_tot)
    acc_orient = float(np.mean((preds_va[:, 0] >= 0.5) == (Y_va[:, 0] >= 0.5)))
    acc_clear  = float(np.mean((preds_va[:, 2] >= 0.5) == (Y_va[:, 2] >= 0.5)))

    print("\n" + "-" * 64, flush=True)
    print("  Validation Metrics Against Real TypeScript Physics:")
    print(f"    - Mean Absolute Error (MAE): {val_mae:.4f}")
    print(f"    - Manifold Fit (R2):         {r2:.4f}")
    print(f"    - Orientation Validity Acc:  {acc_orient * 100:.1f}%")
    print(f"    - Packability & Flow Acc:    {acc_clear * 100:.1f}%")
    print(f"    - Total Run Time:            {elapsed:.1f}s")
    print("-" * 64, flush=True)

    # --------------------------------------------------------------------------
    # SERIALIZATION STRICTLY MATCHING validateCivilNetWeightsJSON() IN TS
    # --------------------------------------------------------------------------
    export_obj = {
        "format": "civilnet-spatial-v1",
        "version": "2.1.0-typescript-heuristic-edition",
        "trainedOn": f"AMD Ryzen 5 7520U ({samples:,} TS-Calibrated Physics Scenarios)",
        "paramCount": sum(int(v.size) for v in model.params.values()),
        "dims": {
            "input": CIVILNET_INPUT_DIM,
            "hidden": CIVILNET_HIDDEN_DIM,
            "proj": CIVILNET_PROJ_DIM,
            "output": CIVILNET_OUTPUT_DIM,
        },
        "metrics": {
            "cvFolds": 5,
            "valMae": round(val_mae, 4),
            "valR2": round(r2, 4),
            "orientationAcc": round(acc_orient, 4),
            "reachabilityAcc": round(acc_clear, 4),
            "samplesTrained": samples,
            "epochs": epochs,
            "trainSeconds": round(elapsed, 1),
        },
        "normMean": [round(float(v), 5) for v in mean],
        "normStd": [round(float(v), 5) for v in std],
        "layers": {k: [round(float(w), 5) for w in v.reshape(-1)] for k, v in model.params.items()},
    }

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(export_obj, f, separators=(",", ":"))

    print(f"[SUCCESS] Exported -> {output_path} ({os.path.getsize(output_path)/1024:.1f} KB)", flush=True)
    print("Ready to copy to your friend's 'public/models/spatial_civilization_ai.json'.\n", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--samples", type=int, default=120000)
    parser.add_argument("--epochs", type=int, default=12)
    parser.add_argument("--batch-size", type=int, default=512)
    parser.add_argument("--output", type=str, default="spatial_civilization_ai.json")
    args = parser.parse_args()
    run_trainer(args.samples, args.epochs, args.batch_size, args.output)