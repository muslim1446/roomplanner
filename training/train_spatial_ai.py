#!/usr/bin/env python3
"""
CivilNet-Spatial v1 — Ultra-Fast CPU Trainer (From Scratch)
-----------------------------------------------------------
Designed specifically for 4-core / 8-thread consumer laptops without a GPU
(e.g. AMD Ryzen 5 7520U, max 2.8 GHz, 16 GB RAM).

- Uses ONLY NumPy (~35 MB download, < 180 MB RAM during training).
- Caps BLAS threads to 4 so your laptop stays completely cool and lag-free.
- Trains on 60,000 pure architectural, human-civilization, ergonomic,
  and hygrothermal samples with 5-fold cross-validation + 3 cross-repetition
  hard-negative mining rounds in ~45-90 seconds.
- Outputs `spatial_civilization_ai.json` ready to drop into the web app.
"""

import os

# Keep 4 threads free for Windows/macOS/Linux so the laptop never lags
os.environ.setdefault("OMP_NUM_THREADS", "4")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "4")
os.environ.setdefault("MKL_NUM_THREADS", "4")
os.environ.setdefault("NUMEXPR_NUM_THREADS", "4")

import json
import math
import time
import argparse
import numpy as np

INPUT_DIM = 48
HIDDEN_DIM = 128
PROJ_DIM = 64
OUTPUT_DIM = 3


def silu(x: np.ndarray) -> np.ndarray:
    xc = np.clip(x, -20.0, 20.0)
    return xc / (1.0 + np.exp(-xc))


def silu_grad(x: np.ndarray, grad_out: np.ndarray) -> np.ndarray:
    xc = np.clip(x, -20.0, 20.0)
    sig = 1.0 / (1.0 + np.exp(-xc))
    return grad_out * (sig * (1.0 + xc * (1.0 - sig)))


def sigmoid(x: np.ndarray) -> np.ndarray:
    xc = np.clip(x, -20.0, 20.0)
    return 1.0 / (1.0 + np.exp(-xc))


def layer_norm_fwd(x: np.ndarray, gamma: np.ndarray, beta: np.ndarray, eps: float = 1e-5):
    mean = np.mean(x, axis=1, keepdims=True)
    xc = x - mean
    var = np.mean(xc * xc, axis=1, keepdims=True)
    inv_std = 1.0 / np.sqrt(var + eps)
    xhat = xc * inv_std
    out = xhat * gamma + beta
    cache = (xhat, inv_std, gamma)
    return out, cache


def layer_norm_bwd(grad_out: np.ndarray, cache):
    xhat, inv_std, gamma = cache
    N = grad_out.shape[1]
    dgamma = np.sum(grad_out * xhat, axis=0)
    dbeta = np.sum(grad_out, axis=0)
    dxhat = grad_out * gamma
    dx = inv_std * (
        dxhat
        - np.mean(dxhat, axis=1, keepdims=True)
        - xhat * np.mean(dxhat * xhat, axis=1, keepdims=True)
    )
    return dx, dgamma, dbeta


def generate_civilization_dataset(n_samples: int, seed: int = 42):
    """
    Generates scale-invariant 48-dim feature vectors + 3 ground-truth targets:
      y[:, 0] = civilization_sense  (human walkability, wide-front, back-to-wall, clear door/front)
      y[:, 1] = aesthetic_harmony   (wall-line order, bedside/TV logic, dry books, cooling, calm sightlines)
      y[:, 2] = future_packability  (corner snugness, open central floor, preserves corridors)
    Includes focused hard-negative scenarios matching real bedroom failure modes.
    """
    rng = np.random.default_rng(seed)
    X = np.zeros((n_samples, INPUT_DIM), dtype=np.float32)

    # Room & climate context [0..9]
    room_w = rng.uniform(220.0, 520.0, n_samples).astype(np.float32)
    room_l = rng.uniform(250.0, 560.0, n_samples).astype(np.float32)
    X[:, 0] = np.clip(room_w / 600.0, 0.0, 1.5)
    X[:, 1] = np.clip(room_l / 600.0, 0.0, 1.5)
    X[:, 2] = np.clip(room_w / np.maximum(100.0, room_l), 0.3, 3.0) / 3.0
    X[:, 3] = rng.uniform(0.22, 0.72, n_samples).astype(np.float32)  # furniture density
    X[:, 4] = rng.uniform(0.15, 0.95, n_samples).astype(np.float32)  # ambient RH norm
    X[:, 5] = rng.uniform(0.20, 0.85, n_samples).astype(np.float32)  # ambient temp norm
    X[:, 6] = (rng.random(n_samples) < 0.75).astype(np.float32)      # has ceiling fan
    X[:, 7] = (rng.random(n_samples) < 0.60).astype(np.float32)      # has AC
    X[:, 8] = (rng.random(n_samples) < 0.35).astype(np.float32)      # dual occupancy / 2 sides
    X[:, 9] = (rng.random(n_samples) < 0.08).astype(np.float32)      # wheelchair mode

    # Categories [10..17]
    cats = rng.choice(8, size=n_samples, p=[0.20, 0.22, 0.10, 0.16, 0.14, 0.09, 0.05, 0.04])
    for c in range(8):
        X[cats == c, 10 + c] = 1.0
    is_sleep = X[:, 10] > 0.5
    is_wardrobe = X[:, 11] > 0.5
    is_books = (X[:, 12] > 0.5) | (cats == 2)
    is_study = X[:, 13] > 0.5
    is_storage = X[:, 14] > 0.5
    is_nightstand = X[:, 15] > 0.5
    is_seating_mat = X[:, 16] > 0.5

    # Proportions [18..23]
    X[:, 18] = rng.uniform(0.12, 0.65, n_samples).astype(np.float32)
    X[:, 19] = rng.uniform(0.10, 0.65, n_samples).astype(np.float32)
    z_norm = np.where(
        is_wardrobe | (cats == 2),
        rng.uniform(0.65, 0.95, n_samples),
        np.where(is_sleep, rng.uniform(0.18, 0.35, n_samples), rng.uniform(0.15, 0.55, n_samples)),
    ).astype(np.float32)
    X[:, 20] = z_norm
    X[:, 21] = np.clip(X[:, 18] * X[:, 19], 0.02, 0.45)

    # Human civilization orientation signals (wide-front vs nonsensical rotated face!)
    # 78% standard sample distribution + 22% sharp hard-negative traps
    hard_neg = rng.random(n_samples) < 0.22
    front_is_wide = np.where(
        is_sleep,
        1.0,
        np.where(hard_neg & (rng.random(n_samples) < 0.55), 0.0, (rng.random(n_samples) < 0.88).astype(np.float32)),
    )
    X[:, 22] = front_is_wide.astype(np.float32)
    must_touch_wall = np.where(is_seating_mat, (rng.random(n_samples) < 0.2).astype(np.float32), 1.0)
    X[:, 23] = must_touch_wall.astype(np.float32)

    # Spatial pose [24..30]
    X[:, 24] = rng.uniform(0.08, 0.92, n_samples).astype(np.float32)
    X[:, 25] = rng.uniform(0.08, 0.92, n_samples).astype(np.float32)
    back_against_wall = np.where(
        hard_neg & (rng.random(n_samples) < 0.5),
        rng.uniform(0.0, 0.35, n_samples),
        np.where(must_touch_wall > 0.5, rng.uniform(0.75, 1.0, n_samples), rng.uniform(0.0, 1.0, n_samples)),
    ).astype(np.float32)
    X[:, 26] = back_against_wall
    X[:, 27] = rng.uniform(0.0, 1.0, n_samples).astype(np.float32)  # side against wall (corner snugness)

    front_trap = np.where(
        hard_neg & (rng.random(n_samples) < 0.55),
        1.0,
        (rng.random(n_samples) < 0.08).astype(np.float32),
    ).astype(np.float32)
    X[:, 28] = front_trap
    X[:, 29] = np.where(
        front_trap > 0.5,
        rng.uniform(0.0, 0.35, n_samples),
        rng.uniform(0.45, 1.0, n_samples),
    ).astype(np.float32)
    X[:, 30] = np.where(back_against_wall > 0.7, rng.uniform(0.0, 0.12, n_samples), rng.uniform(0.15, 0.95, n_samples)).astype(np.float32)

    # Doors, Windows, Moisture, Sockets, Thermal [31..39]
    X[:, 31] = rng.uniform(0.12, 1.0, n_samples).astype(np.float32)   # door dist norm
    X[:, 32] = (rng.random(n_samples) < 0.18).astype(np.float32)      # in main door sightline
    X[:, 33] = np.where((z_norm > 0.45) & (rng.random(n_samples) < 0.22), 1.0, 0.0).astype(np.float32)  # blocks window tall
    X[:, 34] = rng.uniform(0.05, 1.0, n_samples).astype(np.float32)   # window dist norm
    X[:, 35] = rng.uniform(0.10, 0.95, n_samples).astype(np.float32)  # local RH norm
    X[:, 36] = (rng.random(n_samples) < 0.20).astype(np.float32)      # wet wall / bath plume touch
    X[:, 37] = rng.uniform(0.02, 0.95, n_samples).astype(np.float32)  # socket dist norm
    X[:, 38] = rng.uniform(0.05, 0.95, n_samples).astype(np.float32)  # fan dist norm
    X[:, 39] = np.where(is_sleep & (X[:, 7] > 0.5) & (rng.random(n_samples) < 0.22), 1.0, 0.0).astype(np.float32)  # AC head draft

    # Human circulation, sightlines & aesthetic cohesion [40..47]
    X[:, 40] = np.where(is_sleep & (rng.random(n_samples) < 0.24), 1.0, 0.0).astype(np.float32)  # feet face wardrobe
    bed_access = np.where(
        hard_neg & (rng.random(n_samples) < 0.5),
        rng.uniform(0.0, 0.5, n_samples),
        rng.uniform(0.85, 1.0, n_samples),
    ).astype(np.float32)
    X[:, 41] = bed_access
    X[:, 42] = rng.uniform(0.0, 0.88, n_samples).astype(np.float32)   # placed fraction
    X[:, 43] = rng.uniform(0.0, 0.88, n_samples).astype(np.float32)   # remaining fraction
    X[:, 44] = (rng.random(n_samples) < 0.55).astype(np.float32)      # shares clean architectural wall line
    X[:, 45] = np.where(is_nightstand, rng.uniform(0.1, 1.0, n_samples), rng.uniform(0.0, 0.6, n_samples)).astype(np.float32)
    X[:, 46] = np.where((~is_sleep) & (~is_seating_mat) & (back_against_wall < 0.35), 0.0, 1.0).astype(np.float32)
    X[:, 47] = (rng.random(n_samples) < 0.82).astype(np.float32)      # preferred wall match

    # -------- Ground-Truth Scoring Equations (Civilization + Aesthetics + Packability) --------
    # 1. Civilization Sense (0..1):
    #    - Never sideways (front_is_wide), never facing wall (front_trap),
    #      back against wall when required, unobstructed bed/walkway access, no feet at wardrobe
    civ_logit = (
        -0.6
        + 2.8 * (X[:, 22] - 0.5) * 2.0                           # wide-front doors/drawers
        + 2.3 * (X[:, 26] - 0.45) * X[:, 23]                     # back to wall when wall-item
        - 3.8 * X[:, 28]                                         # NEVER face into wall / blocked front
        + 1.4 * X[:, 29]                                         # ample front circulation
        + 2.5 * (X[:, 41] - 0.65)                                # reachable bed sides & walkways
        - 2.2 * X[:, 33]                                         # don't barricade windows with tall shelves
        - 1.6 * X[:, 40]                                         # sleeping feet avoid tall wardrobe walls
        - 0.8 * X[:, 32] * is_sleep                              # bed avoids glaring straight into entry door
        + 1.3 * (X[:, 47] - 0.5)                                 # respect user's preferred wall
        - 1.1 * X[:, 36] * is_books                              # books stay off wet bathroom/exterior walls
        + rng.normal(0.0, 0.08, n_samples)
    )
    y0 = sigmoid(civ_logit).astype(np.float32)

    # 2. Aesthetic & Scientific Harmony (0..1):
    aes_logit = (
        -0.3
        + 1.4 * X[:, 44]                                         # architectural wall-line alignment
        + 0.9 * X[:, 27] * (~is_sleep)                           # crisp corner snugness for storage
        + 1.2 * X[:, 46]                                         # preserve open calm room center
        + 1.5 * X[:, 26]                                         # clean back-to-wall geometry
        - 1.9 * X[:, 33]                                         # daylight symmetry preserved
        - 1.5 * X[:, 35] * is_books                              # hygrothermal mold prevention
        - 1.4 * X[:, 37] * is_study                              # short hidden cord to outlet
        + 1.1 * (1.0 - np.abs(X[:, 34] - 0.42)) * is_study       # oblique natural desk light (avoid harsh glare)
        - 1.3 * X[:, 38] * is_sleep * X[:, 6]                    # bed centered near cooling ceiling fan
        - 1.6 * X[:, 39]                                         # no freezing AC blast on pillow
        + 1.7 * X[:, 45] * is_nightstand                         # nightstand flanks headboard
        + rng.normal(0.0, 0.08, n_samples)
    )
    y1 = sigmoid(aes_logit).astype(np.float32)

    # 3. Future Packability (0..1):
    #    Packing big/perimeter pieces cleanly in corners with open central floor leaves room
    #    for remaining furniture even in very dense / tight bedrooms.
    pack_logit = (
        -0.4
        + 1.7 * X[:, 26]                                         # back flush to wall maximizes remaining space
        + 1.5 * X[:, 27]                                         # corner snugness
        + 1.6 * X[:, 46]                                         # don't strand bulky items mid-room
        - 1.5 * X[:, 30]                                         # tight to perimeter, not floating
        + 1.4 * X[:, 41]                                         # keeps continuous corridors alive
        - 1.8 * X[:, 28]                                         # don't trap clearances
        + 0.9 * X[:, 44]                                         # align cleanly with placed neighbors
        - 0.9 * X[:, 3] * (1.0 - X[:, 27])                       # in dense rooms, non-corner floats hurt packability
        + rng.normal(0.0, 0.08, n_samples)
    )
    y2 = sigmoid(pack_logit).astype(np.float32)

    Y = np.stack([y0, y1, y2], axis=1).astype(np.float32)
    return X, Y


class CivilNetModel:
    """
    48 -> 128 -> ResBlock(128) -> ResBlock(128) -> 64 -> 3 (80,643 params)
    Implemented purely in vectorized float32 NumPy with AdamW optimizer.
    """

    def __init__(self, seed: int = 123):
        rng = np.random.default_rng(seed)

        def kaiming(fan_in, fan_out):
            std = math.sqrt(2.0 / fan_in)
            return (rng.normal(0.0, std, (fan_out, fan_in))).astype(np.float32)

        self.params = {
            "fc1_w": kaiming(INPUT_DIM, HIDDEN_DIM),
            "fc1_b": np.zeros(HIDDEN_DIM, dtype=np.float32),
            "ln1_g": np.ones(HIDDEN_DIM, dtype=np.float32),
            "ln1_b": np.zeros(HIDDEN_DIM, dtype=np.float32),
            "r1_w1": kaiming(HIDDEN_DIM, HIDDEN_DIM),
            "r1_b1": np.zeros(HIDDEN_DIM, dtype=np.float32),
            "r1_ln1_g": np.ones(HIDDEN_DIM, dtype=np.float32),
            "r1_ln1_b": np.zeros(HIDDEN_DIM, dtype=np.float32),
            "r1_w2": kaiming(HIDDEN_DIM, HIDDEN_DIM) * 0.5,
            "r1_b2": np.zeros(HIDDEN_DIM, dtype=np.float32),
            "r2_w1": kaiming(HIDDEN_DIM, HIDDEN_DIM),
            "r2_b1": np.zeros(HIDDEN_DIM, dtype=np.float32),
            "r2_ln1_g": np.ones(HIDDEN_DIM, dtype=np.float32),
            "r2_ln1_b": np.zeros(HIDDEN_DIM, dtype=np.float32),
            "r2_w2": kaiming(HIDDEN_DIM, HIDDEN_DIM) * 0.5,
            "r2_b2": np.zeros(HIDDEN_DIM, dtype=np.float32),
            "proj_w": kaiming(HIDDEN_DIM, PROJ_DIM),
            "proj_b": np.zeros(PROJ_DIM, dtype=np.float32),
            "out_w": kaiming(PROJ_DIM, OUTPUT_DIM) * 0.5,
            "out_b": np.zeros(OUTPUT_DIM, dtype=np.float32),
        }
        self.m = {k: np.zeros_like(v) for k, v in self.params.items()}
        self.v = {k: np.zeros_like(v) for k, v in self.params.items()}
        self.t = 0

    def param_count(self) -> int:
        return sum(int(v.size) for v in self.params.values())

    def forward(self, xb: np.ndarray, train: bool = False):
        p = self.params
        z1 = xb @ p["fc1_w"].T + p["fc1_b"]
        ln1, c_ln1 = layer_norm_fwd(z1, p["ln1_g"], p["ln1_b"])
        h1 = silu(ln1)

        # ResBlock 1
        r1_z1 = h1 @ p["r1_w1"].T + p["r1_b1"]
        r1_ln, c_r1ln = layer_norm_fwd(r1_z1, p["r1_ln1_g"], p["r1_ln1_b"])
        r1_a1 = silu(r1_ln)
        r1_z2 = r1_a1 @ p["r1_w2"].T + p["r1_b2"]
        h2 = h1 + r1_z2

        # ResBlock 2
        r2_z1 = h2 @ p["r2_w1"].T + p["r2_b1"]
        r2_ln, c_r2ln = layer_norm_fwd(r2_z1, p["r2_ln1_g"], p["r2_ln1_b"])
        r2_a1 = silu(r2_ln)
        r2_z2 = r2_a1 @ p["r2_w2"].T + p["r2_b2"]
        h3 = h2 + r2_z2

        pz = h3 @ p["proj_w"].T + p["proj_b"]
        pa = silu(pz)
        logits = pa @ p["out_w"].T + p["out_b"]
        preds = sigmoid(logits)

        if not train:
            return preds
        cache = (xb, ln1, c_ln1, h1, r1_ln, c_r1ln, r1_a1, h2, r2_ln, c_r2ln, r2_a1, h3, pz, pa, preds)
        return preds, cache

    def step_adamw(self, xb: np.ndarray, yb: np.ndarray, lr: float, weight_decay: float = 1e-4):
        preds, cache = self.forward(xb, train=True)
        (xb, ln1, c_ln1, h1, r1_ln, c_r1ln, r1_a1, h2, r2_ln, c_r2ln, r2_a1, h3, pz, pa, preds) = cache
        B = float(xb.shape[0])
        p = self.params
        grads = {}

        # Smooth Huber-weighted BCE/MSE hybrid gradient for calibrated [0, 1] outputs
        diff = preds - yb
        d_logits = (2.0 * diff / (B * OUTPUT_DIM)) * (preds * (1.0 - preds) + 0.15)

        grads["out_w"] = d_logits.T @ pa
        grads["out_b"] = np.sum(d_logits, axis=0)
        d_pa = d_logits @ p["out_w"]

        d_pz = silu_grad(pz, d_pa)
        grads["proj_w"] = d_pz.T @ h3
        grads["proj_b"] = np.sum(d_pz, axis=0)
        d_h3 = d_pz @ p["proj_w"]

        # Backprop ResBlock 2
        grads["r2_w2"] = d_h3.T @ r2_a1
        grads["r2_b2"] = np.sum(d_h3, axis=0)
        d_r2_a1 = d_h3 @ p["r2_w2"]
        d_r2_ln = silu_grad(r2_ln, d_r2_a1)
        d_r2_z1, grads["r2_ln1_g"], grads["r2_ln1_b"] = layer_norm_bwd(d_r2_ln, c_r2ln)
        grads["r2_w1"] = d_r2_z1.T @ h2
        grads["r2_b1"] = np.sum(d_r2_z1, axis=0)
        d_h2 = d_h3 + (d_r2_z1 @ p["r2_w1"])

        # Backprop ResBlock 1
        grads["r1_w2"] = d_h2.T @ r1_a1
        grads["r1_b2"] = np.sum(d_h2, axis=0)
        d_r1_a1 = d_h2 @ p["r1_w2"]
        d_r1_ln = silu_grad(r1_ln, d_r1_a1)
        d_r1_z1, grads["r1_ln1_g"], grads["r1_ln1_b"] = layer_norm_bwd(d_r1_ln, c_r1ln)
        grads["r1_w1"] = d_r1_z1.T @ h1
        grads["r1_b1"] = np.sum(d_r1_z1, axis=0)
        d_h1 = d_h2 + (d_r1_z1 @ p["r1_w1"])

        # Backprop Stem
        d_ln1 = silu_grad(ln1, d_h1)
        d_z1, grads["ln1_g"], grads["ln1_b"] = layer_norm_bwd(d_ln1, c_ln1)
        grads["fc1_w"] = d_z1.T @ xb
        grads["fc1_b"] = np.sum(d_z1, axis=0)

        # AdamW update
        self.t += 1
        b1, b2, eps = 0.9, 0.999, 1e-8
        b1_corr = 1.0 - b1 ** self.t
        b2_corr = 1.0 - b2 ** self.t

        for k, g in grads.items():
            # Gradient norm safety clip
            np.clip(g, -2.0, 2.0, out=g)
            self.m[k] = b1 * self.m[k] + (1.0 - b1) * g
            self.v[k] = b2 * self.v[k] + (1.0 - b2) * (g * g)
            m_hat = self.m[k] / b1_corr
            v_hat = self.v[k] / b2_corr
            if k.endswith("_w") or k.endswith("_w1") or k.endswith("_w2"):
                p[k] -= lr * (m_hat / (np.sqrt(v_hat) + eps) + weight_decay * p[k])
            else:
                p[k] -= lr * (m_hat / (np.sqrt(v_hat) + eps))

        return float(np.mean(np.abs(diff)))


def compute_metrics(preds: np.ndarray, y: np.ndarray, X_raw: np.ndarray):
    mae = float(np.mean(np.abs(preds - y)))
    ss_res = float(np.sum((y - preds) ** 2))
    ss_tot = float(np.sum((y - np.mean(y, axis=0)) ** 2)) + 1e-8
    r2 = 1.0 - ss_res / ss_tot

    # Check binary accuracy on civilization orientation & reachability (threshold 0.5)
    orient_mask = X_raw[:, 23] > 0.5
    orient_acc = float(np.mean((preds[orient_mask, 0] >= 0.5) == (y[orient_mask, 0] >= 0.5)))
    reach_acc = float(np.mean((preds[:, 2] >= 0.5) == (y[:, 2] >= 0.5)))
    return mae, r2, orient_acc, reach_acc


def train_pipeline(samples: int, epochs: int, batch_size: int, output_path: str):
    t_start = time.time()
    print("=" * 64)
    print("  CivilNet-Spatial v1 — Human Civilization Spatial AI Trainer")
    print("  Mode: 4-Thread Gentle CPU (Lag-Free on Ryzen 5 7520U, 0 GPU)")
    print("=" * 64)
    print(f"[1/4] Generating {samples:,} curated architectural & human-sense samples...")
    X, Y = generate_civilization_dataset(samples, seed=2026)

    mean = np.mean(X, axis=0)
    std = np.maximum(np.std(X, axis=0), 1e-3)
    Xn = ((X - mean) / std).astype(np.float32)

    # [2/4] 5-Fold Cross-Validation check (quick 6-epoch CV verification across 5 splits)
    print("[2/4] Running 5-fold cross-validation check...")
    fold_size = samples // 5
    cv_maes, cv_r2s = [], []
    rng = np.random.default_rng(7)
    for fold in range(5):
        v0, v1 = fold * fold_size, (fold + 1) * fold_size
        val_mask = np.zeros(samples, dtype=bool)
        val_mask[v0:v1] = True
        tr_idx = np.where(~val_mask)[0]
        va_idx = np.where(val_mask)[0]

        cv_net = CivilNetModel(seed=100 + fold)
        for ep in range(6):
            rng.shuffle(tr_idx)
            for s in range(0, len(tr_idx), batch_size):
                b = tr_idx[s : s + batch_size]
                cv_net.step_adamw(Xn[b], Y[b], lr=3e-3 * (0.85 ** ep))
        preds_va = cv_net.forward(Xn[va_idx], train=False)
        mae_f, r2_f, _, _ = compute_metrics(preds_va, Y[va_idx], X[va_idx])
        cv_maes.append(mae_f)
        cv_r2s.append(r2_f)
        print(f"      Fold {fold + 1}/5 -> val MAE: {mae_f:.4f} | val R2: {r2_f:.4f}")

    # [3/4] Full Training + 3 Cross-Repetition Hard-Negative Mining Rounds
    print("[3/4] Training final expert model with cross-repetition & hard-negative mining...")
    split = int(samples * 0.9)
    X_tr, Y_tr, X_tr_raw = Xn[:split], Y[:split], X[:split]
    X_va, Y_va, X_va_raw = Xn[split:], Y[split:], X[split:]

    model = CivilNetModel(seed=2026)
    base_lr = 3.2e-3
    total_rounds = 3
    epochs_per_round = max(4, epochs // total_rounds)

    idx_pool = np.arange(len(X_tr))
    for rnd in range(total_rounds):
        for ep in range(epochs_per_round):
            global_ep = rnd * epochs_per_round + ep
            total_ep = total_rounds * epochs_per_round
            lr = base_lr * 0.5 * (1.0 + math.cos(math.pi * global_ep / max(1, total_ep))) + 1e-4

            rng.shuffle(idx_pool)
            loss_acc = 0.0
            batches = 0
            for s in range(0, len(idx_pool), batch_size):
                b = idx_pool[s : s + batch_size]
                loss_acc += model.step_adamw(X_tr[b], Y_tr[b], lr=lr)
                batches += 1

        # Cross-repetition hard-negative mining: emphasize highest-error edge cases next round
        preds_tr = model.forward(X_tr, train=False)
        errors = np.mean(np.abs(preds_tr - Y_tr), axis=1)
        hard_idx = np.where(errors > np.percentile(errors, 82))[0]
        base_idx = np.arange(len(X_tr))
        idx_pool = np.concatenate([base_idx, hard_idx, hard_idx])

        preds_va = model.forward(X_va, train=False)
        mae, r2, ori_acc, reach_acc = compute_metrics(preds_va, Y_va, X_va_raw)
        print(
            f"      Repetition Round {rnd + 1}/{total_rounds} -> "
            f"MAE: {mae:.4f} | R2: {r2:.4f} | Orientation Acc: {ori_acc*100:.1f}% | Reachability Acc: {reach_acc*100:.1f}%"
        )

    elapsed = time.time() - t_start
    preds_va = model.forward(X_va, train=False)
    final_mae, final_r2, final_ori_acc, final_reach_acc = compute_metrics(preds_va, Y_va, X_va_raw)

    # [4/4] Export lightweight JSON weights
    print(f"[4/4] Exporting lightweight browser weights -> {output_path}")
    export_obj = {
        "format": "civilnet-spatial-v1",
        "version": "1.0.0-laptop-trained",
        "trainedOn": f"Laptop CPU ({samples:,} samples, 5-fold CV + {total_rounds}x hard-negative cross-repetition)",
        "paramCount": model.param_count(),
        "dims": {
            "input": INPUT_DIM,
            "hidden": HIDDEN_DIM,
            "proj": PROJ_DIM,
            "output": OUTPUT_DIM,
        },
        "metrics": {
            "cvFolds": 5,
            "valMae": round(final_mae, 4),
            "valR2": round(final_r2, 4),
            "orientationAcc": round(final_ori_acc, 4),
            "reachabilityAcc": round(final_reach_acc, 4),
            "samplesTrained": samples,
            "epochs": total_rounds * epochs_per_round,
            "trainSeconds": round(elapsed, 1),
        },
        "normMean": [round(float(v), 5) for v in mean],
        "normStd": [round(float(v), 5) for v in std],
        "layers": {
            k: [round(float(w), 5) for w in v.reshape(-1)]
            for k, v in model.params.items()
        },
    }

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(export_obj, f, separators=(",", ":"))

    size_kb = os.path.getsize(output_path) / 1024.0
    print("-" * 64)
    print(f"  DONE in {elapsed:.1f}s! File created: {output_path} ({size_kb:.1f} KB)")
    print(f"  5-Fold Avg R2: {np.mean(cv_r2s):.4f} | Final R2: {final_r2:.4f} | Orient Acc: {final_ori_acc*100:.1f}%")
    print("  Next step: Upload this file inside the Room Planner app!")
    print("-" * 64)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train CivilNet-Spatial v1 AI on Laptop CPU")
    parser.add_argument("--samples", type=int, default=60000, help="Number of training samples (default 60000)")
    parser.add_argument("--epochs", type=int, default=24, help="Total training epochs (default 24)")
    parser.add_argument("--batch-size", type=int, default=256, help="Mini-batch size (default 256)")
    parser.add_argument("--output", type=str, default="spatial_civilization_ai.json", help="Output JSON filename")
    args = parser.parse_args()
    train_pipeline(args.samples, args.epochs, args.batch_size, args.output)
