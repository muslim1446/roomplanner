import {
  APPROVED_ALTERNATE_BLUEPRINTS,
  BAD_SCIENCE_BLUEPRINTS,
  EvaluatedArrangement,
  MAIN_PAGE_RANK_1_METRICS,
} from './arrangementUniverse';
import {
  CustomRoomProjectConfig,
  FurnitureRequestItem,
} from '../types/roomConfig';
import {
  FurnitureSpec,
  ROOM_SOLUTION,
  RoomSolutionData,
  UniversalWallDoor,
  UniversalWallSocket,
  UniversalWallWindow,
  getBedSideAccessZones,
  getClearanceBox,
  rectIntersectsDoorSweep,
  rectsOverlap,
} from './roomMath';
import {
  FeasibilityAudit,
  ScientificPillarNarrative,
  auditRoomFeasibility,
  convertConfigToUniversalFeatures,
  evaluateLocalRh,
  evaluateUniversalLayout,
  hasUsableRoomGeometry,
  isWallFootBlockedByWardrobe,
  makeFurnitureSpecFromRequest,
} from './universalPhysics';
import {
  analyzeHumanWalkability,
  getHumanOrientationChoices,
  isHumanWallBackedPose,
} from './humanCirculation';
import {
  scoreCandidateScalarWithCivilNet,
} from './civilNetAI';
import type { UniversalCeilingFan } from './roomMath';

export interface SolvedProjectResult {
  config: CustomRoomProjectConfig;
  audit: FeasibilityAudit;
  mainRank1: {
    layout: RoomSolutionData;
    evaluated: EvaluatedArrangement;
    narrative: ScientificPillarNarrative;
  } | null;
  approvedAlternates: EvaluatedArrangement[];
  badScienceSets: EvaluatedArrangement[];
  solveElapsedMs: number;
  failureReason?: string;
}

type ScoreProfile =
  | 'optimal'
  | 'sabotage_window'
  | 'sabotage_mold'
  | 'sabotage_bed_damp_feet'
  | 'sabotage_thermal'
  | 'sabotage_glare_cord';

type OrderingStrategy = 'sleep_first' | 'largest_first' | 'tall_storage_first' | 'window_power_first';

interface SolverConstraintProfile {
  relaxPreferredWall: boolean;
  relaxMustTouchWallNonTall: boolean;
  relaxMustTouchWallAll: boolean;
  clearanceScale: number;
  minClearanceCapCm: number;
  bedSideClearanceCm: number;
  minHumanWidthCm: number;
  gridStepU: number;
  label: string;
}

function r3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function requiredBedSides(config: CustomRoomProjectConfig): number {
  return config.standards.occupantCount >= 2 || config.standards.requireDualBedSideAccess ? 2 : 1;
}

function defaultBedSideClearanceCm(config: CustomRoomProjectConfig): number {
  return Math.max(45, Math.min(60, config.standards.corridorMin_cm || 50));
}

function touchesWallSide(
  rect: FurnitureSpec,
  wall: 'top' | 'bottom' | 'left' | 'right',
  W_u: number,
  L_u: number
): boolean {
  if (wall === 'bottom') return rect.y0_u <= 0.08;
  if (wall === 'top') return rect.y1_u >= L_u - 0.08;
  if (wall === 'left') return rect.x0_u <= 0.08;
  return rect.x1_u >= W_u - 0.08;
}

function respectsPreferredWall(
  spec: FurnitureSpec,
  req: FurnitureRequestItem,
  W_u: number,
  L_u: number
): boolean {
  if (!req.preferredWall) return true;
  if (!touchesWallSide(spec, req.preferredWall, W_u, L_u)) return false;
  if (req.preferredWall === 'bottom') return spec.front_dir === 'N';
  if (req.preferredWall === 'top') return spec.front_dir === 'S';
  if (req.preferredWall === 'left') return spec.front_dir === 'E';
  return spec.front_dir === 'W';
}

function bedZonesFit(
  bed: FurnitureSpec,
  placed: FurnitureSpec[],
  W_u: number,
  L_u: number,
  tileCm: number,
  requiredSides: number,
  clearanceCm: number
): boolean {
  const zones = getBedSideAccessZones(bed, clearanceCm, tileCm);
  const usable = zones.filter(({ rect }) => {
    const insideRoom =
      rect.x0_u >= -1e-4 &&
      rect.y0_u >= -1e-4 &&
      rect.x1_u <= W_u + 1e-4 &&
      rect.y1_u <= L_u + 1e-4;
    if (!insideRoom) return false;
    return !placed.some((p) => rectsOverlap(rect, p));
  });
  return usable.length >= requiredSides;
}

function isPlacementRigidValid(
  cand: FurnitureSpec,
  placed: FurnitureSpec[],
  W_u: number,
  L_u: number,
  tileCm: number,
  doors: UniversalWallDoor[],
  pillars: { x0_u: number; y0_u: number; x1_u: number; y1_u: number }[],
  requiredSides = 1,
  sideClearanceCm = 50
): boolean {
  if (cand.x0_u < -1e-4 || cand.y0_u < -1e-4 || cand.x1_u > W_u + 1e-4 || cand.y1_u > L_u + 1e-4) {
    return false;
  }
  for (const pil of pillars) {
    if (rectsOverlap(cand, pil)) return false;
  }
  for (const d of doors) {
    if (d.swing === 'inward_left' || d.swing === 'inward_right') {
      if (
        rectIntersectsDoorSweep(cand, {
          wall: d.wall,
          hinge_u: d.hinge_u,
          latch_u: d.latch_u,
          width_u: d.width_u,
          swing: d.swing,
        })
      ) {
        return false;
      }
    } else if (d.swing === 'sliding' && d.role !== 'bathroom_ensuite') {
      const pad =
        d.wall === 'bottom'
          ? { x0_u: d.x0_u, y0_u: 0, x1_u: d.x1_u, y1_u: 1.4 }
          : d.wall === 'top'
            ? { x0_u: d.x0_u, y0_u: L_u - 1.4, x1_u: d.x1_u, y1_u: L_u }
            : d.wall === 'left'
              ? { x0_u: 0, y0_u: d.y0_u, x1_u: 1.4, y1_u: d.y1_u }
              : { x0_u: W_u - 1.4, y0_u: d.y0_u, x1_u: W_u, y1_u: d.y1_u };
      if (rectsOverlap(cand, pad)) return false;
    }
  }

  if (cand.category === 'sleep') {
    if (!bedZonesFit(cand, placed, W_u, L_u, tileCm, requiredSides, sideClearanceCm)) {
      return false;
    }
  } else if (cand.clearance_cm > 0) {
    const clr = getClearanceBox(cand, tileCm);
    if (clr.x0_u < -1e-4 || clr.y0_u < -1e-4 || clr.x1_u > W_u + 1e-4 || clr.y1_u > L_u + 1e-4) {
      return false;
    }
    for (const p of placed) {
      if (rectsOverlap(clr, p)) return false;
    }
  }

  for (const p of placed) {
    if (rectsOverlap(cand, p)) return false;
    if (p.category !== 'sleep' && p.clearance_cm > 0) {
      const pClr = getClearanceBox(p, tileCm);
      if (rectsOverlap(cand, pClr)) return false;
    }
  }

  if (cand.category !== 'sleep') {
    const nextPlaced = [...placed, cand];
    for (const p of placed) {
      if (p.category === 'sleep') {
        if (!bedZonesFit(p, nextPlaced.filter((o) => o.id !== p.id), W_u, L_u, tileCm, requiredSides, sideClearanceCm)) {
          return false;
        }
      }
    }
  }

  return true;
}

function adaptRequestForTier(
  req: FurnitureRequestItem,
  tier: SolverConstraintProfile
): FurnitureRequestItem {
  const isTallOrBed =
    req.category === 'sleep' ||
    req.category === 'wardrobe_books' ||
    req.category === 'wardrobe_clothing' ||
    req.category === 'bookshelf' ||
    req.height_cm >= 140;

  let mustTouchWall = req.mustTouchWall;
  if (tier.relaxMustTouchWallAll) {
    mustTouchWall = false;
  } else if (tier.relaxMustTouchWallNonTall && !isTallOrBed) {
    mustTouchWall = false;
  }

  const scaledClearance =
    req.clearance_cm <= 0
      ? 0
      : Math.max(
          Math.min(req.clearance_cm, tier.minClearanceCapCm),
          Math.round(req.clearance_cm * tier.clearanceScale)
        );

  return {
    ...req,
    preferredWall: tier.relaxPreferredWall ? undefined : req.preferredWall,
    mustTouchWall,
    clearance_cm: scaledClearance,
  };
}

function generateCandidateSlotsForItem(
  rawReq: FurnitureRequestItem,
  config: CustomRoomProjectConfig,
  windows: UniversalWallWindow[],
  doors: UniversalWallDoor[],
  sockets: UniversalWallSocket[],
  fans: { x_u: number; y_u: number }[],
  pillars: { x0_u: number; y0_u: number; x1_u: number; y1_u: number }[],
  tier: SolverConstraintProfile,
  dynamicPlaced: FurnitureSpec[] = []
): FurnitureSpec[] {
  const req = adaptRequestForTier(rawReq, tier);
  const { width_cm, length_cm, tile_cm } = config.room;
  const W_u = r3(width_cm / tile_cm);
  const L_u = r3(length_cm / tile_cm);

  const orientChoices = getHumanOrientationChoices(req, tile_cm);

  const xAnchorsBase = new Set<number>([0, 0.25, 0.5, W_u]);
  const yAnchorsBase = new Set<number>([0, 0.25, 0.5, L_u]);

  // Add side-access clearance offsets so a bed can snap cleanly one walkway away from walls
  const bedSideU = r3(tier.bedSideClearanceCm / tile_cm);
  xAnchorsBase.add(bedSideU);
  if (W_u - bedSideU > 0) xAnchorsBase.add(r3(W_u - bedSideU));
  yAnchorsBase.add(bedSideU);
  if (L_u - bedSideU > 0) yAnchorsBase.add(r3(L_u - bedSideU));

  for (const d of doors) {
    const swingMarginU = d.swing === 'inward_left' || d.swing === 'inward_right' ? d.width_u + 0.05 : 0.1;
    if (d.wall === 'bottom' || d.wall === 'top') {
      xAnchorsBase.add(r3(d.x0_u));
      xAnchorsBase.add(r3(d.x1_u));
      xAnchorsBase.add(r3(d.x1_u + 0.1));
      if (d.wall === 'bottom') yAnchorsBase.add(r3(swingMarginU));
      if (d.wall === 'top') yAnchorsBase.add(r3(Math.max(0, L_u - swingMarginU)));
    } else {
      yAnchorsBase.add(r3(d.y0_u));
      yAnchorsBase.add(r3(d.y1_u));
      yAnchorsBase.add(r3(d.y1_u + 0.1));
      if (d.wall === 'left') xAnchorsBase.add(r3(swingMarginU));
      if (d.wall === 'right') xAnchorsBase.add(r3(Math.max(0, W_u - swingMarginU)));
    }
  }
  for (const w of windows) {
    if (w.wall === 'bottom' || w.wall === 'top') {
      xAnchorsBase.add(r3(w.x0_u));
      xAnchorsBase.add(r3(w.x1_u));
      xAnchorsBase.add(r3((w.x0_u + w.x1_u) / 2));
    } else {
      yAnchorsBase.add(r3(w.y0_u));
      yAnchorsBase.add(r3(w.y1_u));
      yAnchorsBase.add(r3((w.y0_u + w.y1_u) / 2));
    }
  }
  for (const s of sockets) {
    if (s.wall === 'bottom' || s.wall === 'top') {
      xAnchorsBase.add(r3(s.x_u + 0.1));
      xAnchorsBase.add(r3(s.x_u));
      xAnchorsBase.add(r3(Math.max(0, s.x_u - 0.1)));
    } else {
      yAnchorsBase.add(r3(s.y_u + 0.1));
      yAnchorsBase.add(r3(s.y_u));
      yAnchorsBase.add(r3(Math.max(0, s.y_u - 0.1)));
    }
  }
  for (const pil of pillars) {
    xAnchorsBase.add(r3(pil.x0_u));
    xAnchorsBase.add(r3(pil.x1_u));
    yAnchorsBase.add(r3(pil.y0_u));
    yAnchorsBase.add(r3(pil.y1_u));
  }
  // Dynamic neighbor-flush & walkway-offset snapping against already placed items
  for (const p of dynamicPlaced) {
    xAnchorsBase.add(r3(p.x0_u));
    xAnchorsBase.add(r3(p.x1_u));
    xAnchorsBase.add(r3(p.x1_u + bedSideU));
    xAnchorsBase.add(r3(Math.max(0, p.x0_u - bedSideU)));
    yAnchorsBase.add(r3(p.y0_u));
    yAnchorsBase.add(r3(p.y1_u));
    yAnchorsBase.add(r3(p.y1_u + bedSideU));
    yAnchorsBase.add(r3(Math.max(0, p.y0_u - bedSideU)));
  }

  for (let gx = 0; gx <= W_u + 1e-4; gx += tier.gridStepU) {
    xAnchorsBase.add(r3(gx));
  }
  for (let gy = 0; gy <= L_u + 1e-4; gy += tier.gridStepU) {
    yAnchorsBase.add(r3(gy));
  }

  const seen = new Set<string>();
  const candidates: FurnitureSpec[] = [];
  const wallGapTol = req.mustTouchWall ? 0.08 : 0.35;

  for (const ori of orientChoices) {
    const xs = new Set<number>();
    const ys = new Set<number>();
    for (const ax of xAnchorsBase) {
      if (ax >= -1e-4 && ax + ori.w_u <= W_u + 1e-4) xs.add(r3(Math.max(0, ax)));
      if (ax - ori.w_u >= -1e-4 && ax <= W_u + 1e-4) xs.add(r3(Math.max(0, ax - ori.w_u)));
    }
    for (const ay of yAnchorsBase) {
      if (ay >= -1e-4 && ay + ori.h_u <= L_u + 1e-4) ys.add(r3(Math.max(0, ay)));
      if (ay - ori.h_u >= -1e-4 && ay <= L_u + 1e-4) ys.add(r3(Math.max(0, ay - ori.h_u)));
    }
    for (const f of fans) {
      const fx = r3(f.x_u - ori.w_u / 2);
      const fy = r3(f.y_u - ori.h_u / 2);
      if (fx >= 0 && fx + ori.w_u <= W_u + 1e-4) xs.add(fx);
      if (fy >= 0 && fy + ori.h_u <= L_u + 1e-4) ys.add(fy);
    }

    for (const x0 of xs) {
      for (const y0 of ys) {
        for (const frontDir of ori.frontDirs) {
          // Prune items facing directly into a wall with insufficient front clearance
          if (req.category !== 'sleep' && req.clearance_cm > 0) {
            const clrU = req.clearance_cm / tile_cm;
            if (frontDir === 'W' && x0 < clrU - 1e-4) continue;
            if (frontDir === 'E' && x0 + ori.w_u + clrU > W_u + 1e-4) continue;
            if (frontDir === 'S' && y0 < clrU - 1e-4) continue;
            if (frontDir === 'N' && y0 + ori.h_u + clrU > L_u + 1e-4) continue;
          }

          const spec = makeFurnitureSpecFromRequest(req, x0, y0, ori.w_u, ori.h_u, frontDir, tile_cm);

          // Strict Human Civilization Check:
          // If piece touches or hugs a wall, its BACK (opposite front_dir) sits against the wall
          // (never sideways perpendicular or face-to-wall!).
          if (!isHumanWallBackedPose(spec, req, W_u, L_u, wallGapTol)) {
            continue;
          }

          // Even when relaxed (e.g., prayer mat or floating desk), avoid putting a wall-cabinet sideways flush against a wall
          if (
            !req.mustTouchWall &&
            (req.category === 'wardrobe_books' ||
              req.category === 'wardrobe_clothing' ||
              req.category === 'bookshelf' ||
              req.category === 'dresser' ||
              req.category === 'tv_console')
          ) {
            const touchesLeft = x0 <= 0.06;
            const touchesRight = x0 + ori.w_u >= W_u - 0.06;
            const touchesBottom = y0 <= 0.06;
            const touchesTop = y0 + ori.h_u >= L_u - 0.06;
            if ((touchesLeft || touchesRight || touchesBottom || touchesTop) && !isHumanWallBackedPose(spec, { ...req, mustTouchWall: true }, W_u, L_u, 0.08)) {
              continue;
            }
          }

          if (!respectsPreferredWall(spec, req, W_u, L_u)) continue;
          if (
            !isPlacementRigidValid(
              spec,
              [],
              W_u,
              L_u,
              tile_cm,
              doors,
              pillars,
              requiredBedSides(config),
              tier.bedSideClearanceCm
            )
          ) {
            continue;
          }

          const key = `${spec.x0_u.toFixed(3)}_${spec.y0_u.toFixed(3)}_${spec.w_u.toFixed(3)}_${spec.front_dir}`;
          if (!seen.has(key)) {
            seen.add(key);
            candidates.push(spec);
          }
        }
      }
    }
  }

  return candidates;
}

interface ScoredCand {
  cand: FurnitureSpec;
  score: number;
}

/**
 * 100% Neural Optimal Scoring via Laptop-Trained CivilNet-Spatial v1.
 * Zero legacy hand-coded placement rules or heuristic fallbacks.
 */
function scoreOptimalWithCivilNet(
  cand: FurnitureSpec,
  req: FurnitureRequestItem,
  placed: FurnitureSpec[],
  remainingCount: number,
  config: CustomRoomProjectConfig,
  windows: UniversalWallWindow[],
  doors: UniversalWallDoor[],
  sockets: UniversalWallSocket[],
  fans: UniversalCeilingFan[],
  acUnits: { id: string; label: string; wall: 'top' | 'bottom' | 'left' | 'right'; x0_u: number; y0_u: number; x1_u: number; y1_u: number; throw_cm: number }[]
): number {
  const tile_cm = config.room.tile_cm;
  const cxCm = ((cand.x0_u + cand.x1_u) * 0.5) * tile_cm;
  const cyCm = ((cand.y0_u + cand.y1_u) * 0.5) * tile_cm;
  let localRh = evaluateLocalRh(cxCm, cyCm, config, doors, windows);

  const moistureSensitive =
    req.moistureSensitivity === 'paper_books' ||
    req.category === 'wardrobe_books' ||
    req.category === 'bookshelf' ||
    req.avoidWetWall;
  if (moistureSensitive) {
    const x0Cm = cand.x0_u * tile_cm;
    const y0Cm = cand.y0_u * tile_cm;
    const x1Cm = cand.x1_u * tile_cm;
    const y1Cm = cand.y1_u * tile_cm;
    localRh = Math.max(
      localRh,
      evaluateLocalRh(x0Cm, y0Cm, config, doors, windows),
      evaluateLocalRh(x1Cm, y0Cm, config, doors, windows),
      evaluateLocalRh(x1Cm, y1Cm, config, doors, windows),
      evaluateLocalRh(x0Cm, y1Cm, config, doors, windows)
    );
  }

  return scoreCandidateScalarWithCivilNet({
    config,
    req,
    cand,
    placed,
    remainingCount,
    localRh,
    windows,
    doors,
    sockets,
    fans,
    acUnits,
  });
}

/**
 * Scores a completed or partial layout by averaging CivilNet-Spatial predictions across every piece
 * inside the current room peer context.
 */
function scoreCompletedLayoutWithCivilNet(
  placed: FurnitureSpec[],
  config: CustomRoomProjectConfig,
  windows: UniversalWallWindow[],
  doors: UniversalWallDoor[],
  sockets: UniversalWallSocket[],
  fans: UniversalCeilingFan[],
  acUnits: { id: string; label: string; wall: 'top' | 'bottom' | 'left' | 'right'; x0_u: number; y0_u: number; x1_u: number; y1_u: number; throw_cm: number }[],
  remainingCount = 0
): number {
  if (placed.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < placed.length; i++) {
    const item = placed[i];
    const req = config.furniture.find((f) => f.id === item.id);
    if (!req) continue;
    const peers = placed.filter((_, idx) => idx !== i);
    sum += scoreOptimalWithCivilNet(
      item,
      req,
      peers,
      remainingCount,
      config,
      windows,
      doors,
      sockets,
      fans,
      acUnits
    );
  }
  return sum / placed.length;
}

/**
 * Anti-pattern generator score ONLY for the 5 "Avoid" educational contrast layouts.
 * Never used for optimal placement or ranking.
 */
function scoreAntiPatternPlacement(
  cand: FurnitureSpec,
  placed: FurnitureSpec[],
  config: CustomRoomProjectConfig,
  windows: UniversalWallWindow[],
  doors: UniversalWallDoor[],
  sockets: UniversalWallSocket[],
  fans: UniversalCeilingFan[],
  profile: Exclude<ScoreProfile, 'optimal'>,
  bedClrCm: number
): number {
  const { width_cm, length_cm, tile_cm } = config.room;
  const cxCm = ((cand.x0_u + cand.x1_u) / 2) * tile_cm;
  const cyCm = ((cand.y0_u + cand.y1_u) / 2) * tile_cm;
  const localRh = evaluateLocalRh(cxCm, cyCm, config, doors, windows);

  let s = 0;

  const blocksWindow = windows.some((w) => {
    if (cand.z_cm <= w.sill_cm) return false;
    const wx = ((w.x0_u + w.x1_u) / 2) * tile_cm;
    const wy = ((w.y0_u + w.y1_u) / 2) * tile_cm;
    const dx = Math.max(cand.x0_u * tile_cm, Math.min(wx, cand.x1_u * tile_cm)) - wx;
    const dy = Math.max(cand.y0_u * tile_cm, Math.min(wy, cand.y1_u * tile_cm)) - wy;
    return Math.hypot(dx, dy) < 60;
  });

  if (profile === 'sabotage_window') {
    if (cand.z_cm > 95 && blocksWindow) s += 320;
    else if (blocksWindow) s += 60;
    if (cand.z_cm <= 80 && blocksWindow) s -= 180;
  } else if (blocksWindow) {
    s -= 120;
  }

  const isBooks = cand.moistureSensitivity === 'paper_books' || cand.category === 'wardrobe_books' || cand.category === 'bookshelf';
  if (isBooks && profile === 'sabotage_mold') {
    s += (localRh - 50) * 6.5;
  }

  if (cand.category === 'sleep') {
    if (profile === 'sabotage_bed_damp_feet') {
      s += (localRh - 55) * 4.5;
      if (isWallFootBlockedByWardrobe(cand, placed)) s += 90;
    } else if (profile === 'sabotage_thermal' && fans.length > 0) {
      const fanDist = Math.min(...fans.map((f) => Math.hypot(cxCm - f.x_cm, cyCm - f.y_cm)));
      s += fanDist * 0.65;
    }
    if (config.standards.requireDualBedSideAccess) {
      const sideGap =
        cand.front_dir === 'W' || cand.front_dir === 'E'
          ? Math.min(cand.y0_u * tile_cm, length_cm - cand.y1_u * tile_cm)
          : Math.min(cand.x0_u * tile_cm, width_cm - cand.x1_u * tile_cm);
      if (sideGap >= 45) s += 20;
    }
  } else {
    const bed = placed.find((p) => p.category === 'sleep');
    if (bed && (cand.category.includes('wardrobe') || cand.category === 'bookshelf' || cand.z_cm >= 140)) {
      if (profile === 'sabotage_bed_damp_feet' && isWallFootBlockedByWardrobe(bed, [...placed, cand])) {
        s += 110;
      }
    }
    if (bed) {
      const zones = getBedSideAccessZones(bed, bedClrCm, tile_cm);
      if (zones.some(({ rect }) => rectsOverlap(cand, rect))) {
        s -= 75;
      }
    }
  }

  if (profile === 'sabotage_glare_cord' && (cand.needsPower || cand.category === 'study')) {
    if (sockets.length > 0) {
      const sockDist = Math.min(
        ...sockets.map((sk) => {
          const dx = Math.max(cand.x0_u * tile_cm, Math.min(sk.x_u * tile_cm, cand.x1_u * tile_cm)) - sk.x_u * tile_cm;
          const dy = Math.max(cand.y0_u * tile_cm, Math.min(sk.y_u * tile_cm, cand.y1_u * tile_cm)) - sk.y_u * tile_cm;
          return Math.hypot(dx, dy);
        })
      );
      s += sockDist * 0.7;
    }
    if (windows.length > 0 && cand.category === 'study') {
      const winDist = Math.min(
        ...windows.map((w) => {
          const wx = ((w.x0_u + w.x1_u) / 2) * tile_cm;
          const wy = ((w.y0_u + w.y1_u) / 2) * tile_cm;
          return Math.hypot(cxCm - wx, cyCm - wy);
        })
      );
      if (winDist < 95) s += 85;
    }
  }

  return s;
}

/**
 * Diversified top-K pruning across (front_dir) groups so left/right/top/bottom walls
 * always keep candidates alive instead of letting one wall crowd out all other walls.
 */
function selectDiversifiedSlots(slots: FurnitureSpec[], totalCap: number): FurnitureSpec[] {
  if (slots.length <= totalCap) return slots;
  if (totalCap <= 0) return [];
  const byDir = new Map<string, FurnitureSpec[]>();
  for (const s of slots) {
    const list = byDir.get(s.front_dir) ?? [];
    list.push(s);
    byDir.set(s.front_dir, list);
  }
  const dirLists = Array.from(byDir.values());
  const minPerDir = Math.max(1, Math.floor(totalCap / Math.max(1, dirLists.length)));
  const picked: FurnitureSpec[] = [];
  const usedKeys = new Set<FurnitureSpec>();

  for (let round = 0; round < minPerDir && picked.length < totalCap; round++) {
    for (const list of dirLists) {
      if (picked.length >= totalCap) break;
      const item = list[round];
      if (item && !usedKeys.has(item)) {
        picked.push(item);
        usedKeys.add(item);
      }
    }
  }
  for (const item of slots) {
    if (picked.length >= totalCap) break;
    if (!usedKeys.has(item)) {
      picked.push(item);
      usedKeys.add(item);
    }
  }
  return picked;
}

function orderFurnitureRequests(
  items: FurnitureRequestItem[],
  profile: ScoreProfile,
  strategy: OrderingStrategy
): FurnitureRequestItem[] {
  return [...items].sort((a, b) => {
    const prio = (f: FurnitureRequestItem) => {
      if (profile === 'sabotage_window') {
        if (f.height_cm >= 100) return 1200;
        if (f.category === 'sleep') return 600;
      } else if (profile === 'sabotage_mold') {
        if (f.moistureSensitivity === 'paper_books') return 1200;
        if (f.category === 'sleep') return 800;
      } else if (profile === 'sabotage_glare_cord') {
        if (f.needsPower || f.category === 'study') return 1200;
        if (f.category === 'sleep') return 800;
      } else if (strategy === 'largest_first') {
        return f.width_cm * f.length_cm + (f.mustTouchWall ? 5000 : 0);
      } else if (strategy === 'tall_storage_first') {
        if (f.category.includes('wardrobe') || f.category === 'bookshelf') return 1200;
        if (f.category === 'sleep') return 950;
        if (f.needsPower) return 700;
      } else if (strategy === 'window_power_first') {
        if (f.needsPower || f.needsDaylight) return 1100;
        if (f.category === 'sleep') return 900;
        if (f.moistureSensitivity === 'paper_books') return 750;
      } else {
        if (f.category === 'sleep') return 1000;
        if (f.moistureSensitivity === 'paper_books') return 800;
        if (f.needsPower) return 600;
      }
      return f.width_cm * f.length_cm * 0.01;
    };
    return prio(b) - prio(a);
  });
}

function buildBaseCandidateMap(
  config: CustomRoomProjectConfig,
  orderedReqs: FurnitureRequestItem[],
  profile: ScoreProfile,
  tier: SolverConstraintProfile
): Map<string, ScoredCand[]> {
  const { windows, doors, sockets, fans, acUnits, pillars } = convertConfigToUniversalFeatures(config);
  const staticCandMap = new Map<string, ScoredCand[]>();

  for (let i = 0; i < orderedReqs.length; i++) {
    const req = orderedReqs[i];
    const remainingCount = orderedReqs.length - 1 - i;
    let rawSlots = generateCandidateSlotsForItem(req, config, windows, doors, sockets, fans, pillars, tier);

    // Uniformly cap overly dense giant-room slot grids prior to neural scoring while preserving wall diversity
    if (rawSlots.length > 140) {
      rawSlots = selectDiversifiedSlots(rawSlots, 140);
    }

    const scored: ScoredCand[] = rawSlots.map((cand) => ({
      cand,
      score:
        profile === 'optimal'
          ? scoreOptimalWithCivilNet(cand, req, [], remainingCount, config, windows, doors, sockets, fans, acUnits)
          : scoreAntiPatternPlacement(cand, [], config, windows, doors, sockets, fans, profile, tier.bedSideClearanceCm),
    }));

    scored.sort((a, b) => b.score - a.score);
    const chosenSlots = selectDiversifiedSlots(
      scored.map((s) => s.cand),
      44
    );
    const scoreLookup = new Map<FurnitureSpec, number>(scored.map((s) => [s.cand, s.score]));
    staticCandMap.set(
      req.id,
      chosenSlots.map((cand) => ({ cand, score: scoreLookup.get(cand) ?? 0 }))
    );
  }

  return staticCandMap;
}

function runBeamSearch(
  config: CustomRoomProjectConfig,
  profile: ScoreProfile,
  strategy: OrderingStrategy,
  tier: SolverConstraintProfile,
  seedBias = 0,
  beamWidth = 8,
  precomputedCandMap?: Map<string, ScoredCand[]>
): FurnitureSpec[][] {
  const { width_cm, length_cm, tile_cm } = config.room;
  const W_u = r3(width_cm / tile_cm);
  const L_u = r3(length_cm / tile_cm);
  const { windows, doors, sockets, fans, acUnits, pillars } = convertConfigToUniversalFeatures(config);

  if (config.furniture.length === 0) return [[]];

  const orderedReqs = orderFurnitureRequests(config.furniture, profile, strategy);
  const staticCandMap = precomputedCandMap ?? buildBaseCandidateMap(config, orderedReqs, profile, tier);

  interface BeamNode {
    placed: FurnitureSpec[];
    score: number;
  }

  let beam: BeamNode[] = [{ placed: [], score: 0 }];

  for (let idx = 0; idx < orderedReqs.length; idx++) {
    const req = orderedReqs[idx];
    const remainingCount = orderedReqs.length - 1 - idx;
    const baseSlots = staticCandMap.get(req.id) ?? [];
    const nextBeam: BeamNode[] = [];

    for (const node of beam) {
      const scoredCands: ScoredCand[] = [];

      if (node.placed.length === 0) {
        // First item already scored by AI/profile in baseSlots; apply seedBias jitter ONLY when exploring alternates (seedBias > 0)
        for (const entry of baseSlots) {
          const biasOffset =
            seedBias > 0 ? Math.sin((entry.cand.x0_u * 3.1 + entry.cand.y0_u * 5.7 + seedBias) * 2.1) * 14 : 0;
          scoredCands.push({ cand: entry.cand, score: entry.score + biasOffset });
        }
      } else {
        for (const entry of baseSlots) {
          const cand = entry.cand;
          if (
            !isPlacementRigidValid(
              cand,
              node.placed,
              W_u,
              L_u,
              tile_cm,
              doors,
              pillars,
              requiredBedSides(config),
              tier.bedSideClearanceCm
            )
          ) {
            continue;
          }
          const nextPlaced = [...node.placed, cand];
          const baseDelta =
            profile === 'optimal'
              ? scoreCompletedLayoutWithCivilNet(
                  nextPlaced,
                  config,
                  windows,
                  doors,
                  sockets,
                  fans,
                  acUnits,
                  remainingCount
                )
              : scoreAntiPatternPlacement(cand, node.placed, config, windows, doors, sockets, fans, profile, tier.bedSideClearanceCm);
          const biasOffset =
            seedBias > 0 ? Math.cos((cand.x0_u + cand.y0_u + seedBias) * 1.9) * (profile === 'optimal' ? 3.5 : 12) : 0;
          scoredCands.push({ cand, score: baseDelta + biasOffset });
        }

        // Dynamic neighbor-flush candidates when static slots yield < 6 rigid-valid options
        if (scoredCands.length < 6) {
          const dyn = generateCandidateSlotsForItem(
            req,
            config,
            windows,
            doors,
            sockets,
            fans,
            pillars,
            { ...tier, gridStepU: Math.min(tier.gridStepU, 0.25) },
            node.placed
          );
          const seenCand = new Set(
            scoredCands.map((s) => `${s.cand.x0_u.toFixed(3)}_${s.cand.y0_u.toFixed(3)}_${s.cand.w_u.toFixed(3)}_${s.cand.front_dir}`)
          );
          for (const cand of dyn) {
            const key = `${cand.x0_u.toFixed(3)}_${cand.y0_u.toFixed(3)}_${cand.w_u.toFixed(3)}_${cand.front_dir}`;
            if (seenCand.has(key)) continue;
            if (
              !isPlacementRigidValid(
                cand,
                node.placed,
                W_u,
                L_u,
                tile_cm,
                doors,
                pillars,
                requiredBedSides(config),
                tier.bedSideClearanceCm
              )
            ) {
              continue;
            }
            seenCand.add(key);
            const nextPlaced = [...node.placed, cand];
            const dynDelta =
              profile === 'optimal'
                ? scoreCompletedLayoutWithCivilNet(
                    nextPlaced,
                    config,
                    windows,
                    doors,
                    sockets,
                    fans,
                    acUnits,
                    remainingCount
                  )
                : scoreAntiPatternPlacement(cand, node.placed, config, windows, doors, sockets, fans, profile, tier.bedSideClearanceCm);
            scoredCands.push({ cand, score: dynDelta });
            if (scoredCands.length >= 24) break;
          }
        }
      }

      scoredCands.sort((a, b) => b.score - a.score);
      const shortlistCands = selectDiversifiedSlots(
        scoredCands.map((s) => s.cand),
        8
      );
      const scoreLookup = new Map<FurnitureSpec, number>(scoredCands.map((s) => [s.cand, s.score]));

      for (const cand of shortlistCands) {
        nextBeam.push({
          placed: [...node.placed, cand],
          score:
            profile === 'optimal'
              ? scoreLookup.get(cand) ?? 0
              : node.score + (scoreLookup.get(cand) ?? 0),
        });
      }
    }

    if (nextBeam.length === 0) return [];

    nextBeam.sort((a, b) => b.score - a.score);
    beam = nextBeam.slice(0, beamWidth);
  }

  // Filter final beam leaves for true human walkability (fast 10cm grid), keeping fallbacks if needed for slide rescue
  const walkable: FurnitureSpec[][] = [];
  for (let i = 0; i < beam.length; i++) {
    const walk = analyzeHumanWalkability(beam[i].placed, config, doors, pillars, {
      minHumanWidthCm: tier.minHumanWidthCm,
      bedSideClearanceCm: tier.bedSideClearanceCm,
      stepCm: 10,
    });
    if (walk.allReachable) {
      walkable.push(beam[i].placed);
    }
  }
  return walkable.length > 0 ? walkable : beam.slice(0, 4).map((n) => n.placed);
}

/**
 * Local Slide Rescue + Coordinate Nudger:
 * Shifts blocking items by 5..15cm steps when an otherwise good room arrangement
 * needs a tiny corridor adjustment to achieve 100% continuous human walkability.
 */
function trySlideRescueLayout(
  placed: FurnitureSpec[],
  config: CustomRoomProjectConfig,
  tier: SolverConstraintProfile
): FurnitureSpec[] | null {
  const { width_cm, length_cm, tile_cm } = config.room;
  const W_u = r3(width_cm / tile_cm);
  const L_u = r3(length_cm / tile_cm);
  const { doors, pillars } = convertConfigToUniversalFeatures(config);
  const stepU = r3(Math.max(0.1, 6 / tile_cm));
  const nudges = [-3 * stepU, -2 * stepU, -stepU, stepU, 2 * stepU, 3 * stepU];

  let current = [...placed];
  for (let pass = 0; pass < 2; pass++) {
    const walk = analyzeHumanWalkability(current, config, doors, pillars, {
      minHumanWidthCm: tier.minHumanWidthCm,
      bedSideClearanceCm: tier.bedSideClearanceCm,
    });
    if (walk.allReachable) return current;

    let improved = false;
    for (let i = 0; i < current.length; i++) {
      const orig = current[i];
      const others = current.filter((_, idx) => idx !== i);
      const req = config.furniture.find((f) => f.id === orig.id);
      if (!req) continue;

      for (const dx of [0, ...nudges]) {
        for (const dy of [0, ...nudges]) {
          if (dx === 0 && dy === 0) continue;
          const nx0 = r3(orig.x0_u + dx);
          const ny0 = r3(orig.y0_u + dy);
          const shifted = makeFurnitureSpecFromRequest(
            adaptRequestForTier(req, tier),
            nx0,
            ny0,
            orig.w_u,
            orig.h_u,
            orig.front_dir,
            tile_cm
          );
          if (
            !isPlacementRigidValid(
              shifted,
              others,
              W_u,
              L_u,
              tile_cm,
              doors,
              pillars,
              requiredBedSides(config),
              tier.bedSideClearanceCm
            )
          ) {
            continue;
          }
          const testSet = [...others.slice(0, i), shifted, ...others.slice(i)];
          const testWalk = analyzeHumanWalkability(testSet, config, doors, pillars, {
            minHumanWidthCm: tier.minHumanWidthCm,
            bedSideClearanceCm: tier.bedSideClearanceCm,
          });
          if (
            testWalk.allReachable ||
            (testWalk.doorsConnected &&
              testWalk.unreachableItemIds.length < walk.unreachableItemIds.length)
          ) {
            current = testSet;
            improved = true;
            break;
          }
        }
        if (improved) break;
      }
    }
    if (!improved) break;
  }

  const finalWalk = analyzeHumanWalkability(current, config, doors, pillars, {
    minHumanWidthCm: tier.minHumanWidthCm,
    bedSideClearanceCm: tier.bedSideClearanceCm,
  });
  return finalWalk.allReachable ? current : null;
}

/**
 * Tier 2/3 Backtracking DFS Rescue Solver:
 * Exhaustive time-bounded search with dynamic neighbor-snapping for dense/tight rooms
 * where single-pass greedy beam nodes hit dead ends.
 */
function runBacktrackingRescue(
  config: CustomRoomProjectConfig,
  tier: SolverConstraintProfile,
  timeBudgetMs = 260
): FurnitureSpec[][] {
  const start = performance.now();
  const { width_cm, length_cm, tile_cm } = config.room;
  const W_u = r3(width_cm / tile_cm);
  const L_u = r3(length_cm / tile_cm);
  const { windows, doors, sockets, fans, acUnits, pillars } = convertConfigToUniversalFeatures(config);
  const ordered = orderFurnitureRequests(config.furniture, 'optimal', 'largest_first');
  const results: FurnitureSpec[][] = [];
  let statesVisited = 0;

  const dfs = (depth: number, placed: FurnitureSpec[]) => {
    if (results.length >= 4) return;
    if (statesVisited > 1400 || performance.now() - start > timeBudgetMs) return;
    statesVisited++;

    if (depth === ordered.length) {
      const walk = analyzeHumanWalkability(placed, config, doors, pillars, {
        minHumanWidthCm: tier.minHumanWidthCm,
        bedSideClearanceCm: tier.bedSideClearanceCm,
      });
      if (walk.allReachable) {
        results.push(placed);
      } else {
        const nudged = trySlideRescueLayout(placed, config, tier);
        if (nudged) results.push(nudged);
      }
      return;
    }

    const req = ordered[depth];
    const slots = generateCandidateSlotsForItem(
      req,
      config,
      windows,
      doors,
      sockets,
      fans,
      pillars,
      tier,
      placed
    );

    const valid = slots.filter((cand) =>
      isPlacementRigidValid(
        cand,
        placed,
        W_u,
        L_u,
        tile_cm,
        doors,
        pillars,
        requiredBedSides(config),
        tier.bedSideClearanceCm
      )
    );

    const scoredValid = valid.map((cand) => ({
      cand,
      score: scoreOptimalWithCivilNet(
        cand,
        req,
        placed,
        ordered.length - 1 - depth,
        config,
        windows,
        doors,
        sockets,
        fans,
        acUnits
      ),
    }));
    scoredValid.sort((a, b) => b.score - a.score);

    const branchLimit = depth === 0 ? 14 : depth <= 2 ? 10 : 6;
    const pruned = selectDiversifiedSlots(
      scoredValid.map((s) => s.cand),
      branchLimit
    );
    for (const cand of pruned) {
      dfs(depth + 1, [...placed, cand]);
      if (results.length >= 4 || performance.now() - start > timeBudgetMs) break;
    }
  };

  dfs(0, []);
  return results;
}

function layoutCentroidSignature(items: FurnitureSpec[]): number[] {
  return [...items]
    .sort((a, b) => a.id.localeCompare(b.id))
    .flatMap((it) => [(it.x0_u + it.x1_u) / 2, (it.y0_u + it.y1_u) / 2]);
}

function isDistinctLayout(a: FurnitureSpec[], existing: FurnitureSpec[][], minDeltaU = 0.55): boolean {
  const sigA = layoutCentroidSignature(a);
  for (const ex of existing) {
    const sigB = layoutCentroidSignature(ex);
    if (sigA.length !== sigB.length) continue;
    let maxDist = 0;
    for (let i = 0; i < sigA.length; i += 2) {
      const d = Math.hypot(sigA[i] - sigB[i], sigA[i + 1] - sigB[i + 1]);
      if (d > maxDist) maxDist = d;
    }
    if (maxDist < minDeltaU) return false;
  }
  return true;
}

export function solveCustomRoomProject(config: CustomRoomProjectConfig): SolvedProjectResult {
  const t0 = performance.now();

  // 1. Preserve Original Verified 7x10 Template 100% intact!
  if (config.isPreservedTemplate) {
    const audit = auditRoomFeasibility(config);
    const evaluatedRank1: EvaluatedArrangement = {
      id: 'approved-1',
      group: 'approved',
      rank: 1,
      title: 'Rank #1: Main Bedroom Layout (Recommended)',
      summary:
        'Scores 100/100: Queen Bed under Ceiling Fan E (-3.80°C), Book Wardrobes in the driest right-side Beta corner (63.1% RH), and Japanese Study Table 4 cm from Socket D.',
      verdict: 'APPROVED_ALTERNATE',
      metrics: MAIN_PAGE_RANK_1_METRICS,
      layout: ROOM_SOLUTION,
      violations: [],
      overlaps: [],
    };
    const narrative: ScientificPillarNarrative = {
      corridorWidthCm: ROOM_SOLUTION.engineering_metrics.delta_corridor_width_cm,
      moistureBufferCm: ROOM_SOLUTION.engineering_metrics.book_wardrobe_moisture_buffer_cm,
      fanDistanceCm: ROOM_SOLUTION.engineering_metrics.fan_to_bed_center_cm,
      cordDistanceCm: ROOM_SOLUTION.engineering_metrics.socket_to_study_cable_cm,
      lightingPct: ROOM_SOLUTION.engineering_metrics.ubbl_lighting_ratio_pct,
      thermodynamicsParagraph1:
        'Ceiling Fan E (3.5, 5.0) blows downward across the center of the mattress. Placing the Queen bed at x = 2.25 to 7.00, y = 2.95 to 6.75 keeps the sleeping area 45.4 cm from the fan center for steady nighttime cooling.',
      thermodynamicsParagraph2:
        'Window A (104 × 192 cm, 1.997 m²) meets Malaysian By-Law 42(1) room area rules (11.2 m² vs 11.0 m² minimum) and By-Law 39(1) daylight (17.83% vs 10%) and airflow (8.91% vs 5%). Keeping all 180 cm wardrobes on the right Beta wall leaves the window side open so fresh air moves freely.',
      biologyParagraph1:
        'In humid Malaysian weather (80% to 90% outdoor humidity), books grow mold if stored where humidity stays above 65%. Putting the two book wardrobes in the driest far-right corner (Beta / Charlie, x = 5.50 to 7.00) keeps books 220 cm away from Bathroom Door B moisture and Window A rain splash.',
      biologyParagraph2:
        'The headboard sits against the right Beta wall so gentle morning light from Window A reaches the bed without direct afternoon glare or trapped heat. Keeping open floor space around the pillow lets stale air clear out overnight.',
      ergonomicsParagraph1:
        'Entrance Door C (92 cm wide, swings inward left from hinge 0.15, 0) opens into a clear 2.45 × 2.45 tile entry zone that connects straight to a 90 cm (2.25 tile) walkway along the left wall. Standing at the foot of the bed looks out into open room space rather than a tall wardrobe wall.',
      ergonomicsParagraph2:
        'Heavy book wardrobes rest along the solid Beta wall edge. The low Coffin cabinet (44 cm tall, 140 × 60 cm) tucks under Window A (90 cm sill) along the Charlie wall with a 12 cm back gap and 70 cm front space so both doors open cleanly. The Japanese study table sits 4 cm right of Socket D with 65 to 125 cm sitting space and zero loose floor cords.',
    };

    return {
      config,
      audit,
      mainRank1: {
        layout: ROOM_SOLUTION,
        evaluated: evaluatedRank1,
        narrative,
      },
      approvedAlternates: APPROVED_ALTERNATE_BLUEPRINTS,
      badScienceSets: BAD_SCIENCE_BLUEPRINTS,
      solveElapsedMs: Math.round(performance.now() - t0),
    };
  }

  // 2. Custom / User-Configured Room: Pre-Flight Audit
  const audit = auditRoomFeasibility(config);
  if (!hasUsableRoomGeometry(config) || !audit.canSolve) {
    return {
      config,
      audit,
      mainRank1: null,
      approvedAlternates: [],
      badScienceSets: [],
      solveElapsedMs: Math.round(performance.now() - t0),
      failureReason:
        audit.issues.find((i) => i.severity === 'error')?.detail ??
        'Room constraints prevent a valid physical placement.',
    };
  }

  const baseStepU = config.furniture.length > 7 ? 0.6 : 0.5;
  const baseBedClr = defaultBedSideClearanceCm(config);
  const baseHumanWidth = config.standards.accessibilityMode === 'wheelchair_accessible' ? 72 : 40;

  const tiers: SolverConstraintProfile[] = [
    {
      label: 'Strict architectural & human circulation',
      relaxPreferredWall: false,
      relaxMustTouchWallNonTall: false,
      relaxMustTouchWallAll: false,
      clearanceScale: 1.0,
      minClearanceCapCm: 999,
      bedSideClearanceCm: baseBedClr,
      minHumanWidthCm: baseHumanWidth,
      gridStepU: baseStepU,
    },
    {
      label: 'Fine-grid & multi-order spatial search',
      relaxPreferredWall: false,
      relaxMustTouchWallNonTall: true,
      relaxMustTouchWallAll: false,
      clearanceScale: 0.92,
      minClearanceCapCm: 50,
      bedSideClearanceCm: Math.max(42, baseBedClr - 3),
      minHumanWidthCm: Math.min(baseHumanWidth, 38),
      gridStepU: 0.35,
    },
    {
      label: 'Tight-room flexible clearance mode',
      relaxPreferredWall: true,
      relaxMustTouchWallNonTall: true,
      relaxMustTouchWallAll: true,
      clearanceScale: 0.75,
      minClearanceCapCm: 36,
      bedSideClearanceCm: 38,
      minHumanWidthCm: 36,
      gridStepU: 0.25,
    },
  ];

  const { windows: featWindows, doors: featDoors, sockets: featSockets, fans: featFans, acUnits: featAcUnits } =
    convertConfigToUniversalFeatures(config);

  const rawApprovedPool: {
    placement: FurnitureSpec[];
    evalResult: ReturnType<typeof evaluateUniversalLayout>;
    aiScore: number;
    tierIdx: number;
  }[] = [];

  const strategies: OrderingStrategy[] = [
    'sleep_first',
    'largest_first',
    'tall_storage_first',
    'window_power_first',
  ];

  let activeTier = tiers[0];

  const distinctPrimaryU = Math.min(0.45, Math.max(0.18, 18 / Math.max(10, config.room.tile_cm)));
  const countDistinctInPool = () => {
    const distinct: FurnitureSpec[][] = [];
    for (const item of rawApprovedPool) {
      if (distinct.length === 0 || isDistinctLayout(item.placement, distinct, distinctPrimaryU)) {
        distinct.push(item.placement);
        if (distinct.length >= 5) return 5;
      }
    }
    return distinct.length;
  };

  for (let tierIdx = 0; tierIdx < tiers.length; tierIdx++) {
    const tier = tiers[tierIdx];
    const screenOpts = {
      minHumanWidthCm: tier.minHumanWidthCm,
      bedSideClearanceCm: tier.bedSideClearanceCm,
      walkabilityStepCm: 10,
    };

    const tierCands: FurnitureSpec[][] = [];
    for (let sIdx = 0; sIdx < strategies.length; sIdx++) {
      if (tierIdx === 0 && sIdx >= 2 && countDistinctInPool() >= 5) break;
      const orderedReqs = orderFurnitureRequests(config.furniture, 'optimal', strategies[sIdx]);
      const baseMap = buildBaseCandidateMap(config, orderedReqs, 'optimal', tier);
      const biasEnd = tierIdx === 0 && sIdx === 0 ? 3 : 1;
      for (let bias = 0; bias <= biasEnd; bias++) {
        if (tierIdx === 0 && sIdx === 0 && bias >= 2 && countDistinctInPool() >= 5) break;
        const sols = runBeamSearch(config, 'optimal', strategies[sIdx], tier, bias, 8, baseMap);
        for (const sol of sols.slice(0, 6)) {
          if (isDistinctLayout(sol, tierCands, 0.08)) {
            tierCands.push(sol);
          }
        }
      }

      for (const pl of tierCands.splice(0, tierCands.length)) {
        const res = evaluateUniversalLayout(config, pl, 1, 'approved', 'Candidate', '', screenOpts);
        const hasPhysicalFault = res.evaluated.violations.some(
          (v) => v.discipline === 'Physical Geometry'
        );
        if (
          res.evaluated.overlaps.length === 0 &&
          !hasPhysicalFault &&
          res.evaluated.layout.engineering_metrics.door_c_left_swing_clear
        ) {
          const aiScore = scoreCompletedLayoutWithCivilNet(
            pl,
            config,
            featWindows,
            featDoors,
            featSockets,
            featFans,
            featAcUnits
          );
          rawApprovedPool.push({ placement: pl, evalResult: res, aiScore, tierIdx });
        } else if (res.evaluated.overlaps.length === 0 && rawApprovedPool.length === 0) {
          const nudged = trySlideRescueLayout(pl, config, tier);
          if (nudged) {
            const nRes = evaluateUniversalLayout(config, nudged, 1, 'approved', 'Candidate', '', screenOpts);
            const nFault = nRes.evaluated.violations.some((v) => v.discipline === 'Physical Geometry');
            if (nRes.evaluated.overlaps.length === 0 && !nFault) {
              const aiScore = scoreCompletedLayoutWithCivilNet(
                nudged,
                config,
                featWindows,
                featDoors,
                featSockets,
                featFans,
                featAcUnits
              );
              rawApprovedPool.push({ placement: nudged, evalResult: nRes, aiScore, tierIdx });
            }
          }
        }
      }
    }

    // If beam yields 0 valid walkable candidates in this tier, run backtracking DFS + slide rescue
    if (rawApprovedPool.length === 0) {
      const rescued = runBacktrackingRescue(config, tier, 240);
      for (const pl of rescued) {
        const res = evaluateUniversalLayout(config, pl, 1, 'approved', 'Candidate', '', screenOpts);
        const hasPhysicalFault = res.evaluated.violations.some(
          (v) => v.discipline === 'Physical Geometry'
        );
        if (
          res.evaluated.overlaps.length === 0 &&
          !hasPhysicalFault &&
          res.evaluated.layout.engineering_metrics.door_c_left_swing_clear
        ) {
          const aiScore = scoreCompletedLayoutWithCivilNet(
            pl,
            config,
            featWindows,
            featDoors,
            featSockets,
            featFans,
            featAcUnits
          );
          rawApprovedPool.push({ placement: pl, evalResult: res, aiScore, tierIdx });
        }
      }
    }

    if (rawApprovedPool.length > 0) {
      activeTier = tier;
      break;
    }
  }

  // Final Rank #1-#5 selection is 100% determined by CivilNet-Spatial neural composite score
  rawApprovedPool.sort((a, b) => {
    const diff = b.aiScore - a.aiScore;
    if (Math.abs(diff) > 1e-4) return diff;
    return b.evalResult.evaluated.metrics.scienceScore - a.evalResult.evaluated.metrics.scienceScore;
  });

  const selectedApproved: typeof rawApprovedPool = [];
  for (const item of rawApprovedPool) {
    if (
      selectedApproved.length === 0 ||
      isDistinctLayout(
        item.placement,
        selectedApproved.map((s) => s.placement),
        distinctPrimaryU
      )
    ) {
      selectedApproved.push(item);
      if (selectedApproved.length >= 5) break;
    }
  }
  if (selectedApproved.length < 5) {
    for (const item of rawApprovedPool) {
      if (selectedApproved.length >= 5) break;
      if (
        isDistinctLayout(
          item.placement,
          selectedApproved.map((s) => s.placement),
          0.08
        )
      ) {
        selectedApproved.push(item);
      }
    }
  }

  if (selectedApproved.length === 0) {
    return {
      config,
      audit,
      mainRank1: null,
      approvedAlternates: [],
      badScienceSets: [],
      solveElapsedMs: Math.round(performance.now() - t0),
      failureReason:
        'Even after flexible tight-space search, the combined furniture footprints, door swing arcs, and human walking paths exceed the available floor shell. Removing 1 secondary item or shrinking bed width will immediately unlock solutions.',
    };
  }

  const evalOpts = {
    minHumanWidthCm: activeTier.minHumanWidthCm,
    bedSideClearanceCm: activeTier.bedSideClearanceCm,
  };
  const best = selectedApproved[0];
  const relaxedNote =
    best.tierIdx > 0 ? ` (${activeTier.label.toLowerCase()} applied to fit tightly)` : '';
  const rank1Final = evaluateUniversalLayout(
    config,
    best.placement,
    1,
    'approved',
    'Rank #1: Best Overall Layout (Main Page)',
    `Best layout (${best.evalResult.evaluated.metrics.scienceScore}/100)${relaxedNote}: zero overlaps, doors open cleanly, full continuous human walkability from the entrance door, and sensible wall-aligned furniture orientation.`,
    evalOpts
  );

  const approvedAlternates: EvaluatedArrangement[] = selectedApproved.slice(1, 5).map((entry, idx) => {
    const rankNum = idx + 2;
    const ev = evaluateUniversalLayout(
      config,
      entry.placement,
      rankNum,
      'approved',
      `Good Layout #${rankNum}: Valid Alternative`,
      `Valid layout #${rankNum} (0 overlaps, doors clear, full walking path, ${entry.evalResult.evaluated.metrics.scienceScore}/100 score).`,
      evalOpts
    );
    return ev.evaluated;
  });

  // 4. Generate 5 Bad ("Never Do") Buildable Layouts (still human-walkable & non-overlapping!)
  const badProfiles: {
    profile: ScoreProfile;
    title: string;
    summary: string;
  }[] = [
    {
      profile: 'sabotage_window',
      title: 'Avoid #1: Blocked Window Light & Airflow',
      summary:
        'Fits with 0 overlaps and clear doors, yet places tall furniture right in front of the window, cutting natural light and fresh air.',
    },
    {
      profile: 'sabotage_mold',
      title: 'Avoid #2: Book Storage in Damp Zone',
      summary:
        'Fits without overlaps, yet puts paper books beside the damp bathroom door or rainy window wall (over 65% RH mold limit).',
    },
    {
      profile: 'sabotage_bed_damp_feet',
      title: 'Avoid #3: Damp Bed Zone & Feet Facing Wardrobe',
      summary:
        'Door opens freely, yet puts the bed in a damp corner with sleeping feet pointing straight at tall wardrobe doors.',
    },
    {
      profile: 'sabotage_thermal',
      title: 'Avoid #4: Weak Fan Cooling / Direct AC Draft',
      summary:
        'Zero overlaps, yet places the mattress outside the ceiling fan airflow or straight inside cold AC blast.',
    },
    {
      profile: 'sabotage_glare_cord',
      title: 'Avoid #5: Harsh Desk Glare & Long Power Cord',
      summary:
        'Walkways fit furniture cleanly, yet creates strong window glare on the desk or forces a tripping cord across the floor.',
    },
  ];

  const badScreenOpts = {
    ...evalOpts,
    walkabilityStepCm: 10,
  };

  const perProfileCandidates = badProfiles.map((bp, idx) => {
    const candidates = runBeamSearch(config, bp.profile, 'sleep_first', activeTier, idx + 1, 12);
    const evaluated: { placement: FurnitureSpec[]; ev: ReturnType<typeof evaluateUniversalLayout> }[] = [];
    for (const pl of candidates.slice(0, 5)) {
      const ev = evaluateUniversalLayout(config, pl, idx + 1, 'bad_science', bp.title, bp.summary, badScreenOpts);
      const hasPhysicalFault = ev.evaluated.violations.some(
        (v) => v.discipline === 'Physical Geometry'
      );
      if (
        ev.evaluated.overlaps.length === 0 &&
        !hasPhysicalFault &&
        ev.evaluated.layout.engineering_metrics.door_c_left_swing_clear
      ) {
        evaluated.push({ placement: pl, ev });
      }
    }
    evaluated.sort((a, b) => a.ev.evaluated.metrics.scienceScore - b.ev.evaluated.metrics.scienceScore);
    return { bp, idx, evaluated };
  });

  const allBadPool = perProfileCandidates
    .flatMap((p) => p.evaluated)
    .filter((entry) => entry.ev.evaluated.violations.length > 0)
    .sort((a, b) => a.ev.evaluated.metrics.scienceScore - b.ev.evaluated.metrics.scienceScore);

  const chosenBadPlacements: FurnitureSpec[][] = [];
  const badScienceSets: EvaluatedArrangement[] = perProfileCandidates.map(({ bp, idx, evaluated }) => {
    const profileWithViolation = evaluated.find((e) => e.ev.evaluated.violations.length > 0);
    let chosenPlacement: FurnitureSpec[] | null = profileWithViolation?.placement ?? null;

    if (!chosenPlacement && allBadPool.length > 0) {
      const distinctFallback = allBadPool.find((e) => isDistinctLayout(e.placement, chosenBadPlacements, 0.25));
      chosenPlacement = (distinctFallback ?? allBadPool[0]).placement;
    }

    if (!chosenPlacement) {
      chosenPlacement = evaluated[0]?.placement ?? best.placement;
    }

    chosenBadPlacements.push(chosenPlacement);
    return evaluateUniversalLayout(
      config,
      chosenPlacement,
      idx + 1,
      'bad_science',
      bp.title,
      bp.summary,
      evalOpts
    ).evaluated;
  });

  return {
    config,
    audit,
    mainRank1: {
      layout: rank1Final.evaluated.layout,
      evaluated: rank1Final.evaluated,
      narrative: rank1Final.narrative,
    },
    approvedAlternates,
    badScienceSets,
    solveElapsedMs: Math.round(performance.now() - t0),
  };
}
