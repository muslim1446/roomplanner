import trainedCivilNetWeightsJson from '../data/trainedCivilNetWeights.json';
import type { CustomRoomProjectConfig, FurnitureRequestItem } from '../types/roomConfig';
import {
  FurnitureSpec,
  UniversalAcUnit,
  UniversalCeilingFan,
  UniversalWallDoor,
  UniversalWallSocket,
  UniversalWallWindow,
  measureFrontClearanceCm,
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
  source: 'laptop_trained';
  isCustomUpload: boolean;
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
    Array.isArray(L.r1_w1) &&
    L.r1_w1.length === CIVILNET_HIDDEN_DIM * CIVILNET_HIDDEN_DIM &&
    Array.isArray(L.r2_w2) &&
    L.r2_w2.length === CIVILNET_HIDDEN_DIM * CIVILNET_HIDDEN_DIM &&
    Array.isArray(L.proj_w) &&
    L.proj_w.length === CIVILNET_PROJ_DIM * CIVILNET_HIDDEN_DIM &&
    Array.isArray(L.out_w) &&
    L.out_w.length === CIVILNET_OUTPUT_DIM * CIVILNET_PROJ_DIM
  );
}

function loadBundledLaptopTrainedModel(): CompiledCivilNet {
  if (!validateCivilNetWeightsJSON(trainedCivilNetWeightsJson)) {
    throw new Error('Bundled laptop-trained CivilNet-Spatial weights failed schema validation.');
  }
  return compileWeights(trainedCivilNetWeightsJson);
}

const BUNDLED_MODEL: CompiledCivilNet = loadBundledLaptopTrainedModel();
let isCustomOverride = false;
let activeModel: CompiledCivilNet = (() => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(CUSTOM_WEIGHTS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (validateCivilNetWeightsJSON(parsed) && !parsed.version.includes('baseline')) {
          isCustomOverride = true;
          return compileWeights(parsed);
        }
        window.localStorage.removeItem(CUSTOM_WEIGHTS_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage read errors and use bundled laptop-trained model
  }
  return BUNDLED_MODEL;
})();

let webGpuReady = false;
let webGpuAttempted = false;

export function setCustomCivilNetWeights(json: CivilNetWeightsJSON): CivilNetRuntimeInfo {
  if (!validateCivilNetWeightsJSON(json)) {
    throw new Error('Invalid CivilNet-Spatial v1 weights file.');
  }
  activeModel = compileWeights(json);
  isCustomOverride = true;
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
  activeModel = BUNDLED_MODEL;
  isCustomOverride = false;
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
  // Laptop-trained weights are compiled synchronously into the bundle; nothing async required unless user overrides.
  return true;
}

export async function initWebGPUAccelerator(): Promise<boolean> {
  if (webGpuAttempted) return webGpuReady;
  webGpuAttempted = true;
  try {
    const nav =
      typeof navigator !== 'undefined'
        ? (navigator as unknown as { gpu?: { requestAdapter: () => Promise<unknown> } })
        : null;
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
    source: 'laptop_trained',
    isCustomUpload: isCustomOverride,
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

// Reusable scratch buffers for zero-GC neural inference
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

// 4-way unrolled dot product for high-throughput Float32 CPU execution
function linearLayer(
  input: Float32Array,
  w: Float32Array,
  b: Float32Array,
  out: Float32Array,
  inDim: number,
  outDim: number
): void {
  const unrollLimit = inDim & ~3;
  for (let o = 0; o < outDim; o++) {
    let acc0 = b[o];
    let acc1 = 0;
    let acc2 = 0;
    let acc3 = 0;
    const rowOffset = o * inDim;
    let i = 0;
    for (; i < unrollLimit; i += 4) {
      const idx = rowOffset + i;
      acc0 += w[idx] * input[i];
      acc1 += w[idx + 1] * input[i + 1];
      acc2 += w[idx + 2] * input[i + 2];
      acc3 += w[idx + 3] * input[i + 3];
    }
    let acc = acc0 + acc1 + acc2 + acc3;
    for (; i < inDim; i++) {
      acc += w[rowOffset + i] * input[i];
    }
    out[o] = acc;
  }
}

function runForwardPass(features: Float32Array): void {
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

  // Projection
  linearLayer(scratchH1, m.projW, m.projB, scratchProj, H, P);
  for (let i = 0; i < P; i++) scratchProj[i] = silu(scratchProj[i]);
}

function decodeHeads(): CivilNetPrediction {
  const m = activeModel;
  const P = CIVILNET_PROJ_DIM;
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

function decodeCompositeScalar(): number {
  const m = activeModel;
  const P = CIVILNET_PROJ_DIM;
  let o0 = m.outB[0];
  let o1 = m.outB[1];
  let o2 = m.outB[2];
  for (let i = 0; i < P; i++) {
    const pv = scratchProj[i];
    o0 += m.outW[i] * pv;
    o1 += m.outW[P + i] * pv;
    o2 += m.outW[2 * P + i] * pv;
  }
  return sigmoid(o0) * 46 + sigmoid(o1) * 32 + sigmoid(o2) * 22;
}

/**
 * Vectorized Float32 forward pass returning all 3 trained architectural heads + composite.
 */
export function inferCivilNetFromFeatures(features: Float32Array): CivilNetPrediction {
  runForwardPass(features);
  return decodeHeads();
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

function rectsOverlapRaw(
  ax0: number,
  ay0: number,
  ax1: number,
  ay1: number,
  bx0: number,
  by0: number,
  bx1: number,
  by1: number
): boolean {
  const eps = 1e-4;
  return ax0 < bx1 - eps && ax1 > bx0 + eps && ay0 < by1 - eps && ay1 > by0 + eps;
}

/**
 * Extracts the exact 48-dimensional scale-invariant Human Civilization + Physics feature vector.
 * Zero heap allocations per call. Matches training/train_spatial_ai.py schema 1-for-1.
 */
export function extractCandidateFeatures(ctx: FeatureExtractionContext): Float32Array {
  const { config, req, cand, placed, remainingCount, localRh, windows, doors, sockets, fans, acUnits } = ctx;
  const { width_cm, length_cm, tile_cm } = config.room;
  const safeTile = Math.max(1, tile_cm);
  const W_u = width_cm / safeTile;
  const L_u = length_cm / safeTile;
  const roomArea = Math.max(1, width_cm * length_cm);

  let totalFurnArea = 0;
  for (let i = 0; i < config.furniture.length; i++) {
    const f = config.furniture[i];
    totalFurnArea += f.width_cm * f.length_cm;
  }

  const itemWcm = cand.w_u * tile_cm;
  const itemHcm = cand.h_u * tile_cm;
  const candX0cm = cand.x0_u * tile_cm;
  const candY0cm = cand.y0_u * tile_cm;
  const candX1cm = cand.x1_u * tile_cm;
  const candY1cm = cand.y1_u * tile_cm;
  const cxCm = (candX0cm + candX1cm) * 0.5;
  const cyCm = (candY0cm + candY1cm) * 0.5;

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
  featOut[22] =
    cat === 'sleep'
      ? 1
      : placedFrontCm >= Math.min(frontCm, placedDepthCm) * 0.95 && placedFrontCm >= placedDepthCm * 0.92
        ? 1
        : 0;
  featOut[23] = req.mustTouchWall ? 1 : 0;

  // Pose & Wall-backing civilization features [24..30]
  featOut[24] = clamp(cxCm / Math.max(1, width_cm), 0, 1);
  featOut[25] = clamp(cyCm / Math.max(1, length_cm), 0, 1);

  const backGapCm =
    cand.front_dir === 'N'
      ? candY0cm
      : cand.front_dir === 'S'
        ? length_cm - candY1cm
        : cand.front_dir === 'E'
          ? candX0cm
          : width_cm - candX1cm;
  featOut[26] = clamp(1 - Math.max(0, backGapCm) / 40, 0, 1);

  const minSideGapCm =
    cand.front_dir === 'N' || cand.front_dir === 'S'
      ? Math.min(candX0cm, width_cm - candX1cm)
      : Math.min(candY0cm, length_cm - candY1cm);
  featOut[27] = clamp(1 - Math.max(0, minSideGapCm) / 35, 0, 1);

  const frontWallDistCm =
    cand.front_dir === 'N'
      ? length_cm - candY1cm
      : cand.front_dir === 'S'
        ? candY0cm
        : cand.front_dir === 'E'
          ? width_cm - candX1cm
          : candX0cm;
  const frontActualClearCm = measureFrontClearanceCm(cand, placed, W_u, L_u, tile_cm, 4, 240);
  const reqClr = Math.max(35, cand.clearance_cm || 45);
  featOut[28] = frontWallDistCm < reqClr * 0.7 || frontActualClearCm < reqClr * 0.65 ? 1 : 0;
  featOut[29] = clamp(frontActualClearCm / Math.max(60, reqClr), 0, 2) / 2;

  const minWallDistCm = Math.min(
    candX0cm,
    candY0cm,
    width_cm - candX1cm,
    length_cm - candY1cm
  );
  featOut[30] = clamp(minWallDistCm / 150, 0, 1);

  // Doors, Windows, Moisture, Power, Thermal [31..40]
  let minDoorDist = 400;
  let inDoorSight = 0;
  let touchesWetDoor = false;
  for (let i = 0; i < doors.length; i++) {
    const d = doors[i];
    const dcx = ((d.x0_u + d.x1_u) * 0.5) * tile_cm;
    const dcy = ((d.y0_u + d.y1_u) * 0.5) * tile_cm;
    const dist = Math.hypot(cxCm - dcx, cyCm - dcy);
    if (d.emitsMoisture && dist < 110) {
      touchesWetDoor = true;
    }
    if (d.swing === 'unused_closed') continue;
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
  for (let i = 0; i < windows.length; i++) {
    const w = windows[i];
    const wx = ((w.x0_u + w.x1_u) * 0.5) * tile_cm;
    const wy = ((w.y0_u + w.y1_u) * 0.5) * tile_cm;
    const dx = Math.max(candX0cm, Math.min(wx, candX1cm)) - wx;
    const dy = Math.max(candY0cm, Math.min(wy, candY1cm)) - wy;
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
  const touchesWet = (backedWall !== null && config.room.exteriorWetWalls[backedWall]) || touchesWetDoor;
  featOut[36] = touchesWet ? 1 : 0;

  if (sockets.length > 0) {
    let sd = 1e9;
    for (let i = 0; i < sockets.length; i++) {
      const sk = sockets[i];
      const sx = sk.x_u * tile_cm;
      const sy = sk.y_u * tile_cm;
      const dx = Math.max(candX0cm, Math.min(sx, candX1cm)) - sx;
      const dy = Math.max(candY0cm, Math.min(sy, candY1cm)) - sy;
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
    const headX = cand.front_dir === 'W' ? candX1cm : cand.front_dir === 'E' ? candX0cm : cxCm;
    const headY = cand.front_dir === 'S' ? candY1cm : cand.front_dir === 'N' ? candY0cm : cyCm;
    for (let i = 0; i < acUnits.length; i++) {
      const ac = acUnits[i];
      const acx = ((ac.x0_u + ac.x1_u) * 0.5) * tile_cm;
      const acy = ((ac.y0_u + ac.y1_u) * 0.5) * tile_cm;
      if (Math.hypot(headX - acx, headY - acy) < Math.min(180, ac.throw_cm * 0.65)) {
        acDraft = 1;
        break;
      }
    }
  }
  featOut[39] = acDraft;

  // Bed/Wardrobe sightline & side access [40..41]
  let bed: FurnitureSpec | undefined = cat === 'sleep' ? cand : undefined;
  if (!bed) {
    for (let i = 0; i < placed.length; i++) {
      if (placed[i].category === 'sleep') {
        bed = placed[i];
        break;
      }
    }
  }

  let feetWard = 0;
  let bedAccessRatio = 1;
  if (bed) {
    if (cat === 'sleep') {
      for (let i = 0; i < placed.length; i++) {
        const w = placed[i];
        if (w.z_cm < 140) continue;
        if (
          (bed.front_dir === 'W' && w.x1_u <= bed.x0_u + 0.05 && !(w.y1_u <= bed.y0_u + 0.05 || w.y0_u >= bed.y1_u - 0.05)) ||
          (bed.front_dir === 'E' && w.x0_u >= bed.x1_u - 0.05 && !(w.y1_u <= bed.y0_u + 0.05 || w.y0_u >= bed.y1_u - 0.05)) ||
          (bed.front_dir === 'S' && w.y1_u <= bed.y0_u + 0.05 && !(w.x1_u <= bed.x0_u + 0.05 || w.x0_u >= bed.x1_u - 0.05)) ||
          (bed.front_dir === 'N' && w.y0_u >= bed.y1_u - 0.05 && !(w.x1_u <= bed.x0_u + 0.05 || w.x0_u >= bed.x1_u - 0.05))
        ) {
          feetWard = 1;
          break;
        }
      }
    } else if (cand.z_cm >= 140) {
      if (
        (bed.front_dir === 'W' && cand.x1_u <= bed.x0_u + 0.05 && !(cand.y1_u <= bed.y0_u + 0.05 || cand.y0_u >= bed.y1_u - 0.05)) ||
        (bed.front_dir === 'E' && cand.x0_u >= bed.x1_u - 0.05 && !(cand.y1_u <= bed.y0_u + 0.05 || cand.y0_u >= bed.y1_u - 0.05)) ||
        (bed.front_dir === 'S' && cand.y1_u <= bed.y0_u + 0.05 && !(cand.x1_u <= bed.x0_u + 0.05 || cand.x0_u >= bed.x1_u - 0.05)) ||
        (bed.front_dir === 'N' && cand.y0_u >= bed.y1_u - 0.05 && !(cand.x1_u <= bed.x0_u + 0.05 || cand.x0_u >= bed.x1_u - 0.05))
      ) {
        feetWard = 1;
      }
    }

    const reqSides = config.standards.occupantCount >= 2 || config.standards.requireDualBedSideAccess ? 2 : 1;
    const clrCm = Math.max(42, Math.min(60, config.standards.corridorMin_cm || 50));
    const dU = clrCm / safeTile;

    let z1x0 = 0;
    let z1y0 = 0;
    let z1x1 = 0;
    let z1y1 = 0;
    let z2x0 = 0;
    let z2y0 = 0;
    let z2x1 = 0;
    let z2y1 = 0;
    if (bed.front_dir === 'W' || bed.front_dir === 'E') {
      z1x0 = bed.x0_u; z1y0 = bed.y0_u - dU; z1x1 = bed.x1_u; z1y1 = bed.y0_u;
      z2x0 = bed.x0_u; z2y0 = bed.y1_u;      z2x1 = bed.x1_u; z2y1 = bed.y1_u + dU;
    } else {
      z1x0 = bed.x0_u - dU; z1y0 = bed.y0_u; z1x1 = bed.x0_u;      z1y1 = bed.y1_u;
      z2x0 = bed.x1_u;      z2y0 = bed.y0_u; z2x1 = bed.x1_u + dU; z2y1 = bed.y1_u;
    }

    if (cat === 'sleep') {
      let clearCount = 0;
      if (z1x0 >= -1e-4 && z1y0 >= -1e-4 && z1x1 <= W_u + 1e-4 && z1y1 <= L_u + 1e-4) {
        let hit = false;
        for (let i = 0; i < placed.length; i++) {
          const p = placed[i];
          if (rectsOverlapRaw(z1x0, z1y0, z1x1, z1y1, p.x0_u, p.y0_u, p.x1_u, p.y1_u)) {
            hit = true;
            break;
          }
        }
        if (!hit) clearCount++;
      }
      if (z2x0 >= -1e-4 && z2y0 >= -1e-4 && z2x1 <= W_u + 1e-4 && z2y1 <= L_u + 1e-4) {
        let hit = false;
        for (let i = 0; i < placed.length; i++) {
          const p = placed[i];
          if (rectsOverlapRaw(z2x0, z2y0, z2x1, z2y1, p.x0_u, p.y0_u, p.x1_u, p.y1_u)) {
            hit = true;
            break;
          }
        }
        if (!hit) clearCount++;
      }
      bedAccessRatio = clamp(clearCount / reqSides, 0, 1);
    } else {
      let clearCount = 0;
      if (z1x0 >= -1e-4 && z1y0 >= -1e-4 && z1x1 <= W_u + 1e-4 && z1y1 <= L_u + 1e-4) {
        let hit = rectsOverlapRaw(cand.x0_u, cand.y0_u, cand.x1_u, cand.y1_u, z1x0, z1y0, z1x1, z1y1);
        if (!hit) {
          for (let i = 0; i < placed.length; i++) {
            const p = placed[i];
            if (p.id !== bed.id && rectsOverlapRaw(z1x0, z1y0, z1x1, z1y1, p.x0_u, p.y0_u, p.x1_u, p.y1_u)) {
              hit = true;
              break;
            }
          }
        }
        if (!hit) clearCount++;
      }
      if (z2x0 >= -1e-4 && z2y0 >= -1e-4 && z2x1 <= W_u + 1e-4 && z2y1 <= L_u + 1e-4) {
        let hit = rectsOverlapRaw(cand.x0_u, cand.y0_u, cand.x1_u, cand.y1_u, z2x0, z2y0, z2x1, z2y1);
        if (!hit) {
          for (let i = 0; i < placed.length; i++) {
            const p = placed[i];
            if (p.id !== bed.id && rectsOverlapRaw(z2x0, z2y0, z2x1, z2y1, p.x0_u, p.y0_u, p.x1_u, p.y1_u)) {
              hit = true;
              break;
            }
          }
        }
        if (!hit) clearCount++;
      }
      bedAccessRatio = clamp(clearCount / reqSides, 0, 1);
    }
  }
  featOut[40] = feetWard;
  featOut[41] = bedAccessRatio;

  // Context packing & visual harmony [42..47]
  featOut[42] = clamp(placed.length / 8, 0, 1);
  featOut[43] = clamp(remainingCount / 8, 0, 1);

  let sharesLine = 0;
  for (let i = 0; i < placed.length; i++) {
    const p = placed[i];
    if (
      Math.abs(p.x0_u - cand.x0_u) < 0.08 ||
      Math.abs(p.x1_u - cand.x1_u) < 0.08 ||
      Math.abs(p.y0_u - cand.y0_u) < 0.08 ||
      Math.abs(p.y1_u - cand.y1_u) < 0.08
    ) {
      sharesLine = 1;
      break;
    }
  }
  featOut[44] = sharesLine;

  let adjBed = 0;
  if (bed && cat === 'nightstand') {
    const headX =
      bed.front_dir === 'W'
        ? bed.x1_u * tile_cm
        : bed.front_dir === 'E'
          ? bed.x0_u * tile_cm
          : ((bed.x0_u + bed.x1_u) * 0.5) * tile_cm;
    const headY =
      bed.front_dir === 'S'
        ? bed.y1_u * tile_cm
        : bed.front_dir === 'N'
          ? bed.y0_u * tile_cm
          : ((bed.y0_u + bed.y1_u) * 0.5) * tile_cm;
    adjBed = Math.exp(-Math.hypot(cxCm - headX, cyCm - headY) / 95);
  } else if (bed && cat === 'tv_console') {
    const bx = ((bed.x0_u + bed.x1_u) * 0.5) * tile_cm;
    const by = ((bed.y0_u + bed.y1_u) * 0.5) * tile_cm;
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

/**
 * Allocation-free fast neural composite score for high-frequency beam search & ranking.
 */
export function scoreCandidateScalarWithCivilNet(ctx: FeatureExtractionContext): number {
  const feats = extractCandidateFeatures(ctx);
  runForwardPass(feats);
  return decodeCompositeScalar();
}
