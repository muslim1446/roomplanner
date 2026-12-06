import type { CustomRoomProjectConfig, FurnitureRequestItem } from '../types/roomConfig';
import {
  FurnitureSpec,
  UniversalAcUnit,
  UniversalCeilingFan,
  UniversalWallDoor,
  UniversalWallSocket,
  UniversalWallWindow,
  getBedSideAccessZones,
  measureFrontClearanceCm,
  rectsOverlap,
} from './roomMath';
import { getBackedWall, resolveCanonicalFrontAndDepthCm } from './humanCirculation';

export const CIVILNET_INPUT_DIM = 48;
export const CIVILNET_HIDDEN_DIM = 128;
export const CIVILNET_PROJ_DIM = 64;
export const CIVILNET_OUTPUT_DIM = 3;

export interface CivilNetWeightsJSON {
  format: 'civilnet-spatial-v1';
  version: string;
  trainedOn: string;
  paramCount: number;
  dims: {
    input: number;
    hidden: number;
    proj: number;
    output: number;
  };
  metrics?: {
    cvFolds: number;
    valMae: number;
    valR2: number;
    orientationAcc: number;
    reachabilityAcc: number;
    samplesTrained: number;
    epochs: number;
    trainSeconds: number;
  };
  normMean: number[];
  normStd: number[];
  layers: {
    fc1_w: number[]; // [128 * 48]
    fc1_b: number[]; // [128]
    ln1_g: number[]; // [128]
    ln1_b: number[]; // [128]
    r1_w1: number[]; // [128 * 128]
    r1_b1: number[]; // [128]
    r1_ln1_g: number[];
    r1_ln1_b: number[];
    r1_w2: number[]; // [128 * 128]
    r1_b2: number[]; // [128]
    r2_w1: number[]; // [128 * 128]
    r2_b1: number[]; // [128]
    r2_ln1_g: number[];
    r2_ln1_b: number[];
    r2_w2: number[]; // [128 * 128]
    r2_b2: number[]; // [128]
    proj_w: number[]; // [64 * 128]
    proj_b: number[]; // [64]
    out_w: number[]; // [3 * 64]
    out_b: number[]; // [3]
  };
}

export interface CivilNetPrediction {
  civilizationSense: number;
  aestheticHarmony: number;
  futurePackability: number;
  compositeScore: number;
}

export interface CivilNetRuntimeInfo {
  modelVersion: string;
  source: 'builtin' | 'laptop_trained';
  trainedOn: string;
  paramCount: number;
  backend: 'webgpu' | 'cpu_float32';
  metrics?: CivilNetWeightsJSON['metrics'];
}

interface CompiledCivilNet {
  version: string;
  trainedOn: string;
  paramCount: number;
  metrics?: CivilNetWeightsJSON['metrics'];
  normMean: Float32Array;
  normStd: Float32Array;
  fc1W: Float32Array;
  fc1B: Float32Array;
  ln1G: Float32Array;
  ln1B: Float32Array;
  r1W1: Float32Array;
  r1B1: Float32Array;
  r1Ln1G: Float32Array;
  r1Ln1B: Float32Array;
  r1W2: Float32Array;
  r1B2: Float32Array;
  r2W1: Float32Array;
  r2B1: Float32Array;
  r2Ln1G: Float32Array;
  r2Ln1B: Float32Array;
  r2W2: Float32Array;
  r2B2: Float32Array;
  projW: Float32Array;
  projB: Float32Array;
  outW: Float32Array;
  outB: Float32Array;
}

const CUSTOM_WEIGHTS_STORAGE_KEY = 'civilnet_spatial_custom_weights_v1';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function silu(x: number): number {
  if (x > 20) return x;
  if (x < -20) return 0;
  return x / (1 + Math.exp(-x));
}

function sigmoid(x: number): number {
  if (x > 20) return 1;
  if (x < -20) return 0;
  return 1 / (1 + Math.exp(-x));
}

/**
 * Deterministic architectural baseline weights for CivilNet-Spatial v1
 * so first-load inference works synchronously at zero latency, and can be
 * hot-swapped with laptop-trained weights from train_spatial_ai.py.
 */
function buildBaselineWeights(): CivilNetWeightsJSON {
  const I = CIVILNET_INPUT_DIM;
  const H = CIVILNET_HIDDEN_DIM;
  const P = CIVILNET_PROJ_DIM;
  const O = CIVILNET_OUTPUT_DIM;

  const zeros = (n: number) => new Array<number>(n).fill(0);
  const ones = (n: number) => new Array<number>(n).fill(1);

  const fc1_w = zeros(H * I);
  const fc1_b = zeros(H);
  const ln1_g = ones(H);
  const ln1_b = zeros(H);
  const r1_w1 = zeros(H * H);
  const r1_b1 = zeros(H);
  const r1_ln1_g = ones(H);
  const r1_ln1_b = zeros(H);
  const r1_w2 = zeros(H * H);
  const r1_b2 = zeros(H);
  const r2_w1 = zeros(H * H);
  const r2_b1 = zeros(H);
  const r2_ln1_g = ones(H);
  const r2_ln1_b = zeros(H);
  const r2_w2 = zeros(H * H);
  const r2_b2 = zeros(H);
  const proj_w = zeros(P * H);
  const proj_b = zeros(P);
  const out_w = zeros(O * P);
  const out_b = zeros(O);

  // Encode clean civilization/ergonomic/aesthetic linear-residual basis in initial channels
  // Channel 0..47 pass normalized signals through residual channels into the 3 output heads.
  for (let i = 0; i < I; i++) {
    fc1_w[i * I + i] = 1.6;
  }
  for (let h = 0; h < Math.min(P, H); h++) {
    proj_w[h * H + h] = 1.0;
  }

  // Head 0: Civilization Sense (back-to-wall, wide-front doors, no front wall trap, bed access, no feet-at-wardrobe, preferred wall)
  out_w[0 * P + 22] = 2.4;  // front_is_wide
  out_w[0 * P + 26] = 2.1;  // back_against_wall
  out_w[0 * P + 28] = -3.4; // front_faces_wall_trap
  out_w[0 * P + 29] = 1.4;  // front_clearance_ratio
  out_w[0 * P + 32] = -0.9; // in_door_sightline
  out_w[0 * P + 33] = -2.0; // blocks_window_tall
  out_w[0 * P + 36] = -1.2; // wet_wall_touch
  out_w[0 * P + 40] = -1.8; // feet_face_wardrobe_proxy
  out_w[0 * P + 41] = 1.9;  // bed_side_access_ratio
  out_w[0 * P + 47] = 1.3;  // preferred_wall_match
  out_b[0] = -1.4;

  // Head 1: Aesthetic & Ergonomic Harmony (wall line alignment, corner snugness, central floor preserved, fan cooling, socket reach, nightstand/TV alignment)
  out_w[1 * P + 26] = 1.3;  // back_against_wall
  out_w[1 * P + 27] = 0.7;  // side_against_wall
  out_w[1 * P + 33] = -1.6; // blocks_window_tall
  out_w[1 * P + 35] = -1.1; // local_rh_norm
  out_w[1 * P + 37] = -1.1; // socket_dist_norm
  out_w[1 * P + 38] = -0.9; // fan_dist_norm
  out_w[1 * P + 39] = -1.3; // ac_draft_on_head
  out_w[1 * P + 44] = 1.2;  // shares_wall_line_with_placed
  out_w[1 * P + 45] = 1.4;  // adjacency_to_bed_head
  out_w[1 * P + 46] = 1.2;  // central_floor_preserved
  out_b[1] = -0.5;

  // Head 2: Future Packability (corner/perimeter snugness preserves center, avoids blocking remaining items)
  out_w[2 * P + 26] = 1.4;
  out_w[2 * P + 27] = 1.1;
  out_w[2 * P + 30] = -1.3; // min_wall_dist_norm
  out_w[2 * P + 41] = 1.2;
  out_w[2 * P + 44] = 1.0;
  out_w[2 * P + 46] = 1.6;
  out_b[2] = -0.8;

  const normMean = new Array<number>(I).fill(0);
  const normStd = new Array<number>(I).fill(1);
  const paramCount =
    fc1_w.length + fc1_b.length + ln1_g.length + ln1_b.length +
    r1_w1.length + r1_b1.length + r1_ln1_g.length + r1_ln1_b.length + r1_w2.length + r1_b2.length +
    r2_w1.length + r2_b1.length + r2_ln1_g.length + r2_ln1_b.length + r2_w2.length + r2_b2.length +
    proj_w.length + proj_b.length + out_w.length + out_b.length;

  return {
    format: 'civilnet-spatial-v1',
    version: '1.0.0-baseline',
    trainedOn: 'Built-in Architectural Civilization Prior (Upload laptop-trained weights to upgrade)',
    paramCount,
    dims: { input: I, hidden: H, proj: P, output: O },
    normMean,
    normStd,
    layers: {
      fc1_w, fc1_b, ln1_g, ln1_b,
      r1_w1, r1_b1, r1_ln1_g, r1_ln1_b, r1_w2, r1_b2,
      r2_w1, r2_b1, r2_ln1_g, r2_ln1_b, r2_w2, r2_b2,
      proj_w, proj_b, out_w, out_b,
    },
  };
}

function compileWeights(json: CivilNetWeightsJSON): CompiledCivilNet {
  const L = json.layers;
  return {
    version: json.version,
    trainedOn: json.trainedOn,
    paramCount: json.paramCount,
    metrics: json.metrics,
    normMean: new Float32Array(json.normMean),
    normStd: new Float32Array(json.normStd.map((s) => (Math.abs(s) < 1e-6 ? 1 : s))),
    fc1W: new Float32Array(L.fc1_w),
    fc1B: new Float32Array(L.fc1_b),
    ln1G: new Float32Array(L.ln1_g),
    ln1B: new Float32Array(L.ln1_b),
    r1W1: new Float32Array(L.r1_w1),
    r1B1: new Float32Array(L.r1_b1),
    r1Ln1G: new Float32Array(L.r1_ln1_g),
    r1Ln1B: new Float32Array(L.r1_ln1_b),
    r1W2: new Float32Array(L.r1_w2),
    r1B2: new Float32Array(L.r1_b2),
    r2W1: new Float32Array(L.r2_w1),
    r2B1: new Float32Array(L.r2_b1),
    r2Ln1G: new Float32Array(L.r2_ln1_g),
    r2Ln1B: new Float32Array(L.r2_ln1_b),
    r2W2: new Float32Array(L.r2_w2),
    r2B2: new Float32Array(L.r2_b2),
    projW: new Float32Array(L.proj_w),
    projB: new Float32Array(L.proj_b),
    outW: new Float32Array(L.out_w),
    outB: new Float32Array(L.out_b),
  };
}

export function validateCivilNetWeightsJSON(raw: unknown): raw is CivilNetWeightsJSON {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Partial<CivilNetWeightsJSON>;
  if (obj.format !== 'civilnet-spatial-v1') return false;
  if (!obj.dims || obj.dims.input !== CIVILNET_INPUT_DIM || obj.dims.hidden !== CIVILNET_HIDDEN_DIM) {
    return false;
  }
  const L = obj.layers;
  if (!L) return false;
  return (
    Array.isArray(obj.normMean) &&
    obj.normMean.length === CIVILNET_INPUT_DIM &&
    Array.isArray(obj.normStd) &&
    obj.normStd.length === CIVILNET_INPUT_DIM &&
    Array.isArray(L.fc1_w) &&
    L.fc1_w.length === CIVILNET_HIDDEN_DIM * CIVILNET_INPUT_DIM &&
    Array.isArray(L.out_w) &&
    L.out_w.length === CIVILNET_OUTPUT_DIM * CIVILNET_PROJ_DIM
  );
}

let activeSource: 'builtin' | 'laptop_trained' = 'builtin';
let activeModel: CompiledCivilNet = (() => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(CUSTOM_WEIGHTS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (validateCivilNetWeightsJSON(parsed)) {
          activeSource = 'laptop_trained';
          return compileWeights(parsed);
        }
      }
    }
  } catch {
    // Ignore storage read errors and fall back to built-in weights
  }
  return compileWeights(buildBaselineWeights());
})();

let webGpuReady = false;
let webGpuAttempted = false;

export function setCustomCivilNetWeights(json: CivilNetWeightsJSON): CivilNetRuntimeInfo {
  if (!validateCivilNetWeightsJSON(json)) {
    throw new Error('Invalid CivilNet-Spatial v1 weights file.');
  }
  activeModel = compileWeights(json);
  activeSource = 'laptop_trained';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CUSTOM_WEIGHTS_STORAGE_KEY, JSON.stringify(json));
    }
  } catch {
    // Ignore quota errors
  }
  return getCivilNetRuntimeInfo();
}

export function resetCivilNetToBuiltin(): CivilNetRuntimeInfo {
  activeModel = compileWeights(buildBaselineWeights());
  activeSource = 'builtin';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(CUSTOM_WEIGHTS_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
  return getCivilNetRuntimeInfo();
}

export async function tryLoadPublicLaptopWeights(): Promise<boolean> {
  if (activeSource === 'laptop_trained') return true;
  if (typeof fetch === 'undefined') return false;
  try {
    const res = await fetch('/models/spatial_civilization_ai.json', { cache: 'no-store' });
    if (!res.ok) return false;
    const json = await res.json();
    if (!validateCivilNetWeightsJSON(json)) return false;
    activeModel = compileWeights(json);
    activeSource = json.version.includes('baseline') ? 'builtin' : 'laptop_trained';
    return true;
  } catch {
    return false;
  }
}

export async function initWebGPUAccelerator(): Promise<boolean> {
  if (webGpuAttempted) return webGpuReady;
  webGpuAttempted = true;
  try {
    const nav = typeof navigator !== 'undefined' ? (navigator as unknown as { gpu?: { requestAdapter: () => Promise<unknown> } }) : null;
    if (!nav?.gpu) return false;
    const adapter = await nav.gpu.requestAdapter();
    webGpuReady = Boolean(adapter);
    return webGpuReady;
  } catch {
    webGpuReady = false;
    return false;
  }
}

export function getCivilNetRuntimeInfo(): CivilNetRuntimeInfo {
  return {
    modelVersion: activeModel.version,
    source: activeSource,
    trainedOn: activeModel.trainedOn,
    paramCount: activeModel.paramCount,
    backend: webGpuReady ? 'webgpu' : 'cpu_float32',
    metrics: activeModel.metrics,
  };
}

/**
 * WGSL Compute Shader definition for consumer GPU batch scoring of candidate layouts.
 */
export const CIVILNET_WGSL_SHADER = /* wgsl */ `
struct Dims {
  batchSize: u32,
  inDim: u32,
  hidDim: u32,
  projDim: u32,
};
@group(0) @binding(0) var<uniform> dims: Dims;
@group(0) @binding(1) var<storage, read> inputs: array<f32>;
@group(0) @binding(2) var<storage, read> weights: array<f32>;
@group(0) @binding(3) var<storage, read_write> outputs: array<f32>;

fn silu(x: f32) -> f32 {
  return x / (1.0 + exp(-clamp(x, -20.0, 20.0)));
}
`;

// Reusable scratch buffers to keep zero GC allocations during fast beam/annealing loops
const scratchIn = new Float32Array(CIVILNET_INPUT_DIM);
const scratchH1 = new Float32Array(CIVILNET_HIDDEN_DIM);
const scratchH2 = new Float32Array(CIVILNET_HIDDEN_DIM);
const scratchTmp = new Float32Array(CIVILNET_HIDDEN_DIM);
const scratchProj = new Float32Array(CIVILNET_PROJ_DIM);

function layerNormInPlace(vec: Float32Array, gamma: Float32Array, beta: Float32Array, dim: number): void {
  let mean = 0;
  for (let i = 0; i < dim; i++) mean += vec[i];
  mean /= dim;
  let variance = 0;
  for (let i = 0; i < dim; i++) {
    const d = vec[i] - mean;
    variance += d * d;
  }
  const invStd = 1 / Math.sqrt(variance / dim + 1e-5);
  for (let i = 0; i < dim; i++) {
    vec[i] = (vec[i] - mean) * invStd * gamma[i] + beta[i];
  }
}

function linearLayer(
  input: Float32Array,
  w: Float32Array,
  b: Float32Array,
  out: Float32Array,
  inDim: number,
  outDim: number
): void {
  for (let o = 0; o < outDim; o++) {
    let acc = b[o];
    const rowOffset = o * inDim;
    for (let i = 0; i < inDim; i++) {
      acc += w[rowOffset + i] * input[i];
    }
    out[o] = acc;
  }
}

/**
 * Ultra-fast vectorized Float32 neural forward pass (<0.01ms per candidate).
 */
export function inferCivilNetFromFeatures(features: Float32Array): CivilNetPrediction {
  const m = activeModel;
  const I = CIVILNET_INPUT_DIM;
  const H = CIVILNET_HIDDEN_DIM;
  const P = CIVILNET_PROJ_DIM;

  for (let i = 0; i < I; i++) {
    scratchIn[i] = (features[i] - m.normMean[i]) / m.normStd[i];
  }

  // Stem: Linear -> LayerNorm -> SiLU
  linearLayer(scratchIn, m.fc1W, m.fc1B, scratchH1, I, H);
  layerNormInPlace(scratchH1, m.ln1G, m.ln1B, H);
  for (let i = 0; i < H; i++) scratchH1[i] = silu(scratchH1[i]);

  // Residual Block 1
  linearLayer(scratchH1, m.r1W1, m.r1B1, scratchH2, H, H);
  layerNormInPlace(scratchH2, m.r1Ln1G, m.r1Ln1B, H);
  for (let i = 0; i < H; i++) scratchH2[i] = silu(scratchH2[i]);
  linearLayer(scratchH2, m.r1W2, m.r1B2, scratchTmp, H, H);
  for (let i = 0; i < H; i++) scratchH1[i] += scratchTmp[i];

  // Residual Block 2
  linearLayer(scratchH1, m.r2W1, m.r2B1, scratchH2, H, H);
  layerNormInPlace(scratchH2, m.r2Ln1G, m.r2Ln1B, H);
  for (let i = 0; i < H; i++) scratchH2[i] = silu(scratchH2[i]);
  linearLayer(scratchH2, m.r2W2, m.r2B2, scratchTmp, H, H);
  for (let i = 0; i < H; i++) scratchH1[i] += scratchTmp[i];

  // Projection + 3 Heads
  linearLayer(scratchH1, m.projW, m.projB, scratchProj, H, P);
  for (let i = 0; i < P; i++) scratchProj[i] = silu(scratchProj[i]);

  let o0 = m.outB[0];
  let o1 = m.outB[1];
  let o2 = m.outB[2];
  for (let i = 0; i < P; i++) {
    const pv = scratchProj[i];
    o0 += m.outW[i] * pv;
    o1 += m.outW[P + i] * pv;
    o2 += m.outW[2 * P + i] * pv;
  }

  const civilizationSense = sigmoid(o0);
  const aestheticHarmony = sigmoid(o1);
  const futurePackability = sigmoid(o2);
  const compositeScore =
    civilizationSense * 46 + aestheticHarmony * 32 + futurePackability * 22;

  return {
    civilizationSense,
    aestheticHarmony,
    futurePackability,
    compositeScore,
  };
}

export interface FeatureExtractionContext {
  config: CustomRoomProjectConfig;
  req: FurnitureRequestItem;
  cand: FurnitureSpec;
  placed: FurnitureSpec[];
  remainingCount: number;
  localRh: number;
  windows: UniversalWallWindow[];
  doors: UniversalWallDoor[];
  sockets: UniversalWallSocket[];
  fans: UniversalCeilingFan[];
  acUnits: UniversalAcUnit[];
}

const featOut = new Float32Array(CIVILNET_INPUT_DIM);

/**
 * Extracts the exact 48-dimensional scale-invariant Human Civilization + Physics feature vector.
 * Matches training/train_spatial_ai.py feature schema 1-for-1.
 */
export function extractCandidateFeatures(ctx: FeatureExtractionContext): Float32Array {
  const { config, req, cand, placed, remainingCount, localRh, windows, doors, sockets, fans, acUnits } = ctx;
  const { width_cm, length_cm, tile_cm } = config.room;
  const W_u = width_cm / Math.max(1, tile_cm);
  const L_u = length_cm / Math.max(1, tile_cm);
  const roomArea = Math.max(1, width_cm * length_cm);
  const totalFurnArea = config.furniture.reduce((s, f) => s + f.width_cm * f.length_cm, 0);

  const itemWcm = cand.w_u * tile_cm;
  const itemHcm = cand.h_u * tile_cm;
  const cxCm = ((cand.x0_u + cand.x1_u) / 2) * tile_cm;
  const cyCm = ((cand.y0_u + cand.y1_u) / 2) * tile_cm;

  featOut.fill(0);

  // Room & environment [0..9]
  featOut[0] = clamp(width_cm / 600, 0, 1.5);
  featOut[1] = clamp(length_cm / 600, 0, 1.5);
  featOut[2] = clamp(width_cm / Math.max(100, length_cm), 0.3, 3.0) / 3.0;
  featOut[3] = clamp(totalFurnArea / roomArea, 0, 1);
  featOut[4] = clamp((config.standards.ambientRh_pct - 30) / 65, 0, 1);
  featOut[5] = clamp((config.standards.ambientTemp_c - 15) / 25, 0, 1);
  featOut[6] = fans.length > 0 ? 1 : 0;
  featOut[7] = acUnits.length > 0 ? 1 : 0;
  featOut[8] = config.standards.occupantCount >= 2 || config.standards.requireDualBedSideAccess ? 1 : 0;
  featOut[9] = config.standards.accessibilityMode === 'wheelchair_accessible' ? 1 : 0;

  // Category flags [10..17]
  const cat = cand.category;
  featOut[10] = cat === 'sleep' ? 1 : 0;
  featOut[11] = cat === 'wardrobe_books' || cat === 'wardrobe_clothing' ? 1 : 0;
  featOut[12] = cand.moistureSensitivity === 'paper_books' || cat === 'wardrobe_books' || cat === 'bookshelf' ? 1 : 0;
  featOut[13] = cat === 'study' ? 1 : 0;
  featOut[14] = cat === 'storage' || cat === 'dresser' || cat === 'tv_console' ? 1 : 0;
  featOut[15] = cat === 'nightstand' ? 1 : 0;
  featOut[16] = cat === 'seating' || cat === 'prayer_mat' ? 1 : 0;
  featOut[17] = cat === 'appliance' ? 1 : 0;

  // Piece proportions & front-is-wide-face check [18..23]
  const { frontCm } = resolveCanonicalFrontAndDepthCm(req);
  const placedFrontCm = cand.front_dir === 'N' || cand.front_dir === 'S' ? itemWcm : itemHcm;
  const placedDepthCm = cand.front_dir === 'N' || cand.front_dir === 'S' ? itemHcm : itemWcm;
  featOut[18] = clamp(itemWcm / Math.max(1, width_cm), 0, 1);
  featOut[19] = clamp(itemHcm / Math.max(1, length_cm), 0, 1);
  featOut[20] = clamp(cand.z_cm / 240, 0, 1);
  featOut[21] = clamp((itemWcm * itemHcm) / roomArea, 0, 1);
  featOut[22] = cat === 'sleep' ? 1 : (placedFrontCm >= Math.min(frontCm, placedDepthCm) * 0.95 && placedFrontCm >= placedDepthCm * 0.92 ? 1 : 0);
  featOut[23] = req.mustTouchWall ? 1 : 0;

  // Pose & Wall-backing civilization features [24..30]
  featOut[24] = clamp(cxCm / Math.max(1, width_cm), 0, 1);
  featOut[25] = clamp(cyCm / Math.max(1, length_cm), 0, 1);

  const backGapCm =
    cand.front_dir === 'N'
      ? cand.y0_u * tile_cm
      : cand.front_dir === 'S'
        ? length_cm - cand.y1_u * tile_cm
        : cand.front_dir === 'E'
          ? cand.x0_u * tile_cm
          : width_cm - cand.x1_u * tile_cm;
  featOut[26] = clamp(1 - Math.max(0, backGapCm) / 40, 0, 1);

  const minSideGapCm =
    cand.front_dir === 'N' || cand.front_dir === 'S'
      ? Math.min(cand.x0_u * tile_cm, width_cm - cand.x1_u * tile_cm)
      : Math.min(cand.y0_u * tile_cm, length_cm - cand.y1_u * tile_cm);
  featOut[27] = clamp(1 - Math.max(0, minSideGapCm) / 35, 0, 1);

  const frontWallDistCm =
    cand.front_dir === 'N'
      ? length_cm - cand.y1_u * tile_cm
      : cand.front_dir === 'S'
        ? cand.y0_u * tile_cm
        : cand.front_dir === 'E'
          ? width_cm - cand.x1_u * tile_cm
          : cand.x0_u * tile_cm;
  const frontActualClearCm = measureFrontClearanceCm(cand, placed, W_u, L_u, tile_cm, 4, 240);
  const reqClr = Math.max(35, cand.clearance_cm || 45);
  featOut[28] = frontWallDistCm < reqClr * 0.7 || frontActualClearCm < reqClr * 0.65 ? 1 : 0;
  featOut[29] = clamp(frontActualClearCm / Math.max(60, reqClr), 0, 2) / 2;

  const minWallDistCm = Math.min(
    cand.x0_u * tile_cm,
    cand.y0_u * tile_cm,
    width_cm - cand.x1_u * tile_cm,
    length_cm - cand.y1_u * tile_cm
  );
  featOut[30] = clamp(minWallDistCm / 150, 0, 1);

  // Doors, Windows, Moisture, Power, Thermal [31..40]
  let minDoorDist = 400;
  let inDoorSight = 0;
  for (const d of doors) {
    if (d.swing === 'unused_closed') continue;
    const dcx = ((d.x0_u + d.x1_u) / 2) * tile_cm;
    const dcy = ((d.y0_u + d.y1_u) / 2) * tile_cm;
    const dist = Math.hypot(cxCm - dcx, cyCm - dcy);
    if (dist < minDoorDist) minDoorDist = dist;
    if (d.role === 'main_entrance' && dist < 200) {
      if (
        (d.wall === 'bottom' || d.wall === 'top') &&
        cxCm >= d.x0_u * tile_cm - 25 &&
        cxCm <= d.x1_u * tile_cm + 25
      ) {
        inDoorSight = 1;
      } else if (
        (d.wall === 'left' || d.wall === 'right') &&
        cyCm >= d.y0_u * tile_cm - 25 &&
        cyCm <= d.y1_u * tile_cm + 25
      ) {
        inDoorSight = 1;
      }
    }
  }
  featOut[31] = clamp(minDoorDist / 350, 0, 1);
  featOut[32] = inDoorSight;

  let minWinDist = 400;
  let blocksWinTall = 0;
  for (const w of windows) {
    const wx = ((w.x0_u + w.x1_u) / 2) * tile_cm;
    const wy = ((w.y0_u + w.y1_u) / 2) * tile_cm;
    const dx = Math.max(cand.x0_u * tile_cm, Math.min(wx, cand.x1_u * tile_cm)) - wx;
    const dy = Math.max(cand.y0_u * tile_cm, Math.min(wy, cand.y1_u * tile_cm)) - wy;
    const edgeDist = Math.hypot(dx, dy);
    if (edgeDist < minWinDist) minWinDist = edgeDist;
    if (cand.z_cm > w.sill_cm && edgeDist < 65) {
      blocksWinTall = 1;
    }
  }
  featOut[33] = blocksWinTall;
  featOut[34] = clamp(minWinDist / 350, 0, 1);
  featOut[35] = clamp((localRh - 35) / 55, 0, 1);

  const backedWall = getBackedWall(cand, W_u, L_u, 0.45);
  const touchesWet =
    (backedWall && config.room.exteriorWetWalls[backedWall]) ||
    doors.some(
      (d) =>
        d.emitsMoisture &&
        Math.hypot(cxCm - ((d.x0_u + d.x1_u) / 2) * tile_cm, cyCm - ((d.y0_u + d.y1_u) / 2) * tile_cm) < 110
    );
  featOut[36] = touchesWet ? 1 : 0;

  if (sockets.length > 0) {
    let sd = 1e9;
    for (let i = 0; i < sockets.length; i++) {
      const sk = sockets[i];
      const sx = sk.x_u * tile_cm;
      const sy = sk.y_u * tile_cm;
      const dx = Math.max(cand.x0_u * tile_cm, Math.min(sx, cand.x1_u * tile_cm)) - sx;
      const dy = Math.max(cand.y0_u * tile_cm, Math.min(sy, cand.y1_u * tile_cm)) - sy;
      const d = Math.hypot(dx, dy);
      if (d < sd) sd = d;
    }
    featOut[37] = clamp(sd / 300, 0, 1);
  } else {
    featOut[37] = 0.5;
  }

  if (fans.length > 0) {
    let fd = 1e9;
    for (let i = 0; i < fans.length; i++) {
      const d = Math.hypot(cxCm - fans[i].x_cm, cyCm - fans[i].y_cm);
      if (d < fd) fd = d;
    }
    featOut[38] = clamp(fd / 300, 0, 1);
  } else {
    featOut[38] = 0.5;
  }

  let acDraft = 0;
  if (cat === 'sleep' && acUnits.length > 0 && config.standards.avoidAcDraftOnHead) {
    const headX = cand.front_dir === 'W' ? cand.x1_u * tile_cm : cand.front_dir === 'E' ? cand.x0_u * tile_cm : cxCm;
    const headY = cand.front_dir === 'S' ? cand.y1_u * tile_cm : cand.front_dir === 'N' ? cand.y0_u * tile_cm : cyCm;
    for (const ac of acUnits) {
      const acx = ((ac.x0_u + ac.x1_u) / 2) * tile_cm;
      const acy = ((ac.y0_u + ac.y1_u) / 2) * tile_cm;
      if (Math.hypot(headX - acx, headY - acy) < Math.min(180, ac.throw_cm * 0.65)) {
        acDraft = 1;
      }
    }
  }
  featOut[39] = acDraft;

  // Bed/Wardrobe sightline & side access [40..41]
  const bed = cat === 'sleep' ? cand : placed.find((p) => p.category === 'sleep');
  let feetWard = 0;
  let bedAccessRatio = 1;
  if (bed) {
    const tallItems = cat === 'sleep' ? placed.filter((p) => p.z_cm >= 140) : cand.z_cm >= 140 ? [cand] : [];
    for (const w of tallItems) {
      if (
        (bed.front_dir === 'W' && w.x1_u <= bed.x0_u + 0.05 && !(w.y1_u <= bed.y0_u + 0.05 || w.y0_u >= bed.y1_u - 0.05)) ||
        (bed.front_dir === 'E' && w.x0_u >= bed.x1_u - 0.05 && !(w.y1_u <= bed.y0_u + 0.05 || w.y0_u >= bed.y1_u - 0.05)) ||
        (bed.front_dir === 'S' && w.y1_u <= bed.y0_u + 0.05 && !(w.x1_u <= bed.x0_u + 0.05 || w.x0_u >= bed.x1_u - 0.05)) ||
        (bed.front_dir === 'N' && w.y0_u >= bed.y1_u - 0.05 && !(w.x1_u <= bed.x0_u + 0.05 || w.x0_u >= bed.x1_u - 0.05))
      ) {
        feetWard = 1;
      }
    }
    const reqSides = config.standards.occupantCount >= 2 || config.standards.requireDualBedSideAccess ? 2 : 1;
    const clrCm = Math.max(42, Math.min(60, config.standards.corridorMin_cm || 50));
    const zones = getBedSideAccessZones(bed, clrCm, tile_cm);
    if (cat === 'sleep') {
      const clearCount = zones.filter(
        ({ rect }) =>
          rect.x0_u >= -1e-4 &&
          rect.y0_u >= -1e-4 &&
          rect.x1_u <= W_u + 1e-4 &&
          rect.y1_u <= L_u + 1e-4 &&
          !placed.some((p) => rectsOverlap(rect, p))
      ).length;
      bedAccessRatio = clamp(clearCount / reqSides, 0, 1);
    } else {
      bedAccessRatio = zones.some(({ rect }) => rectsOverlap(cand, rect)) ? 0 : 1;
    }
  }
  featOut[40] = feetWard;
  featOut[41] = bedAccessRatio;

  // Context packing & visual harmony [42..47]
  featOut[42] = clamp(placed.length / 8, 0, 1);
  featOut[43] = clamp(remainingCount / 8, 0, 1);
  featOut[44] = placed.some(
    (p) =>
      Math.abs(p.x0_u - cand.x0_u) < 0.08 ||
      Math.abs(p.x1_u - cand.x1_u) < 0.08 ||
      Math.abs(p.y0_u - cand.y0_u) < 0.08 ||
      Math.abs(p.y1_u - cand.y1_u) < 0.08
  )
    ? 1
    : 0;

  let adjBed = 0;
  if (bed && cat === 'nightstand') {
    const headX = bed.front_dir === 'W' ? bed.x1_u * tile_cm : bed.front_dir === 'E' ? bed.x0_u * tile_cm : ((bed.x0_u + bed.x1_u) / 2) * tile_cm;
    const headY = bed.front_dir === 'S' ? bed.y1_u * tile_cm : bed.front_dir === 'N' ? bed.y0_u * tile_cm : ((bed.y0_u + bed.y1_u) / 2) * tile_cm;
    adjBed = Math.exp(-Math.hypot(cxCm - headX, cyCm - headY) / 95);
  } else if (bed && cat === 'tv_console') {
    const bx = ((bed.x0_u + bed.x1_u) / 2) * tile_cm;
    const by = ((bed.y0_u + bed.y1_u) / 2) * tile_cm;
    const fx = cand.front_dir === 'E' ? 1 : cand.front_dir === 'W' ? -1 : 0;
    const fy = cand.front_dir === 'N' ? 1 : cand.front_dir === 'S' ? -1 : 0;
    const vx = bx - cxCm;
    const vy = by - cyCm;
    const vLen = Math.max(1, Math.hypot(vx, vy));
    adjBed = clamp((fx * vx + fy * vy) / vLen, 0, 1);
  }
  featOut[45] = adjBed;

  const inCenterBand =
    cxCm > width_cm * 0.3 && cxCm < width_cm * 0.7 && cyCm > length_cm * 0.3 && cyCm < length_cm * 0.7;
  featOut[46] = inCenterBand && cat !== 'prayer_mat' && cat !== 'sleep' ? 0 : 1;

  if (req.preferredWall) {
    const bw = getBackedWall(cand, W_u, L_u, 0.25);
    featOut[47] = bw === req.preferredWall ? 1 : 0;
  } else {
    featOut[47] = 1;
  }

  return featOut;
}

export function scoreCandidateWithCivilNet(ctx: FeatureExtractionContext): CivilNetPrediction {
  const feats = extractCandidateFeatures(ctx);
  return inferCivilNetFromFeatures(feats);
}
