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

function r3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function requiredBedSides(config: CustomRoomProjectConfig): number {
  return config.standards.occupantCount >= 2 || config.standards.requireDualBedSideAccess ? 2 : 1;
}

function bedSideClearanceCm(config: CustomRoomProjectConfig): number {
  return Math.max(45, Math.min(60, config.standards.corridorMin_cm || 50));
}

function touchesWallSide(
  rect: FurnitureSpec,
  wall: 'top' | 'bottom' | 'left' | 'right',
  W_u: number,
  L_u: number
): boolean {
  if (wall === 'bottom') return rect.y0_u <= 0.05;
  if (wall === 'top') return rect.y1_u >= L_u - 0.05;
  if (wall === 'left') return rect.x0_u <= 0.05;
  return rect.x1_u >= W_u - 0.05;
}

function respectsPreferredWall(
  spec: FurnitureSpec,
  req: FurnitureRequestItem,
  W_u: number,
  L_u: number
): boolean {
  if (!req.preferredWall) return true;
  if (!touchesWallSide(spec, req.preferredWall, W_u, L_u)) return false;
  if (req.category !== 'sleep') return true;
  // For a bed, the preferred wall is the headboard wall, so the feet must
  // point away from it. This prevents a bed "touching" the chosen wall with
  // its foot end and calling the preference satisfied.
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
  } else {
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
    if (p.category !== 'sleep') {
      const pClr = getClearanceBox(p, tileCm);
      if (rectsOverlap(cand, pClr)) return false;
    }
  }

  return true;
}

function generateCandidateSlotsForItem(
  req: FurnitureRequestItem,
  config: CustomRoomProjectConfig,
  windows: UniversalWallWindow[],
  doors: UniversalWallDoor[],
  sockets: UniversalWallSocket[],
  fans: { x_u: number; y_u: number }[],
  pillars: { x0_u: number; y0_u: number; x1_u: number; y1_u: number }[],
  gridStepU: number
): FurnitureSpec[] {
  const { width_cm, length_cm, tile_cm } = config.room;
  const W_u = r3(width_cm / tile_cm);
  const L_u = r3(length_cm / tile_cm);

  const wNorm = r3(req.width_cm / tile_cm);
  const hNorm = r3(req.length_cm / tile_cm);

  // Orientation permutations:
  // If req is Bed/Wardrobe/Desk, natural widths vs rotated lengths
  interface OrientChoice {
    w: number;
    h: number;
    frontDirs: ('N' | 'S' | 'E' | 'W')[];
  }
  const orientChoices: OrientChoice[] = [];

  if (req.category === 'sleep') {
    // When horizontal (length along X): w=hNorm (length), h=wNorm (width), head East (front W) or West (front E)
    if (req.orientationLock !== 'vertical_only') {
      orientChoices.push({ w: hNorm, h: wNorm, frontDirs: ['W', 'E'] });
    }
    if (req.orientationLock !== 'horizontal_only') {
      orientChoices.push({ w: wNorm, h: hNorm, frontDirs: ['S', 'N'] });
    }
  } else {
    if (req.orientationLock !== 'vertical_only') {
      orientChoices.push({ w: wNorm, h: hNorm, frontDirs: ['S', 'N'] });
    }
    if (req.orientationLock !== 'horizontal_only') {
      orientChoices.push({ w: hNorm, h: wNorm, frontDirs: ['W', 'E'] });
    }
  }

  const xAnchorsBase = new Set<number>([0, 0.25, 0.3, 0.5, W_u]);
  const yAnchorsBase = new Set<number>([0, 0.25, 0.3, 0.5, L_u]);

  for (const d of doors) {
    if (d.wall === 'bottom' || d.wall === 'top') {
      xAnchorsBase.add(r3(d.x0_u));
      xAnchorsBase.add(r3(d.x1_u));
      xAnchorsBase.add(r3(d.x1_u + 0.1));
    } else {
      yAnchorsBase.add(r3(d.y0_u));
      yAnchorsBase.add(r3(d.y1_u));
      yAnchorsBase.add(r3(d.y1_u + 0.1));
    }
  }
  for (const w of windows) {
    if (w.wall === 'bottom' || w.wall === 'top') {
      xAnchorsBase.add(r3(w.x0_u));
      xAnchorsBase.add(r3(w.x1_u));
    } else {
      yAnchorsBase.add(r3(w.y0_u));
      yAnchorsBase.add(r3(w.y1_u));
    }
  }
  for (const s of sockets) {
    if (s.wall === 'bottom' || s.wall === 'top') {
      xAnchorsBase.add(r3(s.x_u + 0.1));
      xAnchorsBase.add(r3(s.x_u));
    } else {
      yAnchorsBase.add(r3(s.y_u + 0.1));
      yAnchorsBase.add(r3(s.y_u));
    }
  }

  for (let gx = 0; gx <= W_u + 1e-4; gx += gridStepU) {
    xAnchorsBase.add(r3(gx));
  }
  for (let gy = 0; gy <= L_u + 1e-4; gy += gridStepU) {
    yAnchorsBase.add(r3(gy));
  }

  const seen = new Set<string>();
  const candidates: FurnitureSpec[] = [];

  for (const ori of orientChoices) {
    const xs = new Set<number>();
    const ys = new Set<number>();
    for (const ax of xAnchorsBase) {
      if (ax + ori.w <= W_u + 1e-4) xs.add(r3(Math.max(0, ax)));
      if (ax - ori.w >= -1e-4) xs.add(r3(Math.max(0, ax - ori.w)));
    }
    for (const ay of yAnchorsBase) {
      if (ay + ori.h <= L_u + 1e-4) ys.add(r3(Math.max(0, ay)));
      if (ay - ori.h >= -1e-4) ys.add(r3(Math.max(0, ay - ori.h)));
    }
    // Fan center alignments
    for (const f of fans) {
      const fx = r3(f.x_u - ori.w / 2);
      const fy = r3(f.y_u - ori.h / 2);
      if (fx >= 0 && fx + ori.w <= W_u + 1e-4) xs.add(fx);
      if (fy >= 0 && fy + ori.h <= L_u + 1e-4) ys.add(fy);
    }

    for (const x0 of xs) {
      for (const y0 of ys) {
        for (const frontDir of ori.frontDirs) {
          // Prune clearly wall-hugged fronts that face INTO a wall (zero clearance)
          if (req.category !== 'sleep') {
            if (frontDir === 'W' && x0 < req.clearance_cm / tile_cm - 1e-4) continue;
            if (frontDir === 'E' && x0 + ori.w + req.clearance_cm / tile_cm > W_u + 1e-4) continue;
            if (frontDir === 'S' && y0 < req.clearance_cm / tile_cm - 1e-4) continue;
            if (frontDir === 'N' && y0 + ori.h + req.clearance_cm / tile_cm > L_u + 1e-4) continue;
          } else {
            // Bed headboard prefers touching a wall if mustTouchWall
            if (req.mustTouchWall) {
              const touchesWall =
                (frontDir === 'W' && Math.abs(x0 + ori.w - W_u) < 0.05) ||
                (frontDir === 'E' && x0 < 0.05) ||
                (frontDir === 'S' && Math.abs(y0 + ori.h - L_u) < 0.05) ||
                (frontDir === 'N' && y0 < 0.05);
              if (!touchesWall) continue;
            }
          }

          // For non-sleep wall items that mustTouchWall, enforce perimeter or corner snap
          if (req.category !== 'sleep' && req.mustTouchWall) {
            const onWall =
              x0 < 0.35 ||
              y0 < 0.35 ||
              x0 + ori.w > W_u - 0.35 ||
              y0 + ori.h > L_u - 0.35;
            if (!onWall) continue;
          }

          const spec = makeFurnitureSpecFromRequest(req, x0, y0, ori.w, ori.h, frontDir, tile_cm);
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
              bedSideClearanceCm(config)
            )
          ) {
            continue;
          }

          const key = `${spec.x0_u.toFixed(2)}_${spec.y0_u.toFixed(2)}_${spec.w_u.toFixed(2)}_${spec.front_dir}`;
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

function scorePartialPlacement(
  cand: FurnitureSpec,
  placed: FurnitureSpec[],
  config: CustomRoomProjectConfig,
  windows: UniversalWallWindow[],
  doors: UniversalWallDoor[],
  sockets: UniversalWallSocket[],
  fans: { x_cm: number; y_cm: number; blade_diameter_cm: number }[],
  profile: ScoreProfile
): number {
  const { width_cm, length_cm, tile_cm } = config.room;
  const cxCm = ((cand.x0_u + cand.x1_u) / 2) * tile_cm;
  const cyCm = ((cand.y0_u + cand.y1_u) / 2) * tile_cm;
  const localRh = evaluateLocalRh(cxCm, cyCm, config, doors, windows);

  let s = 0;

  // Wall alignment tidiness bonus (prevents random floating pieces in mid-room unless prayer mat / bed under fan)
  const touchesAnyWall =
    cand.x0_u < 0.05 ||
    cand.y0_u < 0.05 ||
    Math.abs(cand.x1_u * tile_cm - width_cm) < 2 ||
    Math.abs(cand.y1_u * tile_cm - length_cm) < 2;
  if (touchesAnyWall && cand.category !== 'prayer_mat') s += 10;

  // Window blocking check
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
    // Also discourage low items from hogging window wall in sabotage_window
    if (cand.z_cm <= 80 && blocksWindow) s -= 180;
  } else {
    if (blocksWindow) s -= 150;
  }

  // Book / hygroscopic paper humidity scoring
  const isBooks = cand.moistureSensitivity === 'paper_books' || cand.category === 'wardrobe_books' || cand.category === 'bookshelf';
  if (isBooks) {
    if (profile === 'sabotage_mold') {
      s += (localRh - 50) * 6.5; // strongly pull books toward highest humidity!
    } else {
      if (localRh > config.standards.paperMoldMaxRh_pct) s -= (localRh - config.standards.paperMoldMaxRh_pct) * 12 + 80;
      else s += (70 - localRh) * 2.2;
    }
  }

  // Bed physics scoring
  if (cand.category === 'sleep') {
    if (profile === 'sabotage_bed_damp_feet') {
      s += (localRh - 55) * 4.5;
    } else {
      if (localRh > 72) s -= (localRh - 72) * 8 + 40;
      else s += (75 - localRh) * 1.4;
    }

    if (fans.length > 0) {
      const fanDist = Math.min(...fans.map((f) => Math.hypot(cxCm - f.x_cm, cyCm - f.y_cm)));
      if (profile === 'sabotage_thermal') {
        s += fanDist * 0.65; // push bed into stagnant corner far off fan
      } else {
        s -= fanDist * 0.45; // pull bed under ceiling fan cone
      }
    }

    // Check dual-side access if 2 occupants requested
    if (config.standards.requireDualBedSideAccess) {
      const sideGap =
        cand.front_dir === 'W' || cand.front_dir === 'E'
          ? Math.min(cand.y0_u * tile_cm, length_cm - cand.y1_u * tile_cm)
          : Math.min(cand.x0_u * tile_cm, width_cm - cand.x1_u * tile_cm);
      if (sideGap >= 45) s += 25;
      else s -= 20;
    }

    if (profile === 'sabotage_bed_damp_feet') {
      if (isWallFootBlockedByWardrobe(cand, placed)) s += 90;
    } else if (config.standards.avoidFeetFacingWardrobe) {
      if (isWallFootBlockedByWardrobe(cand, placed)) s -= 90;
    }
  } else {
    // Tall wardrobes placed opposite bed feet check
    const bed = placed.find((p) => p.category === 'sleep');
    if (bed && (cand.category.includes('wardrobe') || cand.category === 'bookshelf' || cand.z_cm >= 140)) {
      const blocked = isWallFootBlockedByWardrobe(bed, [...placed, cand]);
      if (profile === 'sabotage_bed_damp_feet') {
        if (blocked) s += 110;
      } else if (config.standards.avoidFeetFacingWardrobe && blocked) {
        s -= 110;
      }
    }

    if (bed) {
      const zones = getBedSideAccessZones(
        bed,
        bedSideClearanceCm(config),
        tile_cm
      );
      if (zones.some(({ rect }) => rectsOverlap(cand, rect))) {
        s -= 70;
      }
    }
  }

  // Powered study desk cord distance + glare
  if (cand.needsPower || cand.category === 'study') {
    if (sockets.length > 0) {
      const sockDist = Math.min(
        ...sockets.map((sk) => {
          const dx = Math.max(cand.x0_u * tile_cm, Math.min(sk.x_u * tile_cm, cand.x1_u * tile_cm)) - sk.x_u * tile_cm;
          const dy = Math.max(cand.y0_u * tile_cm, Math.min(sk.y_u * tile_cm, cand.y1_u * tile_cm)) - sk.y_u * tile_cm;
          return Math.hypot(dx, dy);
        })
      );
      if (profile === 'sabotage_glare_cord') {
        s += sockDist * 0.7; // push desk far from socket!
      } else {
        s -= sockDist * 0.55;
        if (sockDist <= 30) s += 25;
      }
    }

    if (windows.length > 0 && cand.category === 'study') {
      const winDist = Math.min(
        ...windows.map((w) => {
          const wx = ((w.x0_u + w.x1_u) / 2) * tile_cm;
          const wy = ((w.y0_u + w.y1_u) / 2) * tile_cm;
          return Math.hypot(cxCm - wx, cyCm - wy);
        })
      );
      if (profile === 'sabotage_glare_cord') {
        if (winDist < 95) s += 85; // force severe direct glare
      } else {
        if (winDist < 65) s -= 45; // avoid direct window glare
        else if (winDist <= 280) s += 18; // pleasant oblique daylight
      }
    }
  }

  // Low cabinet under window sill bonus
  if (cand.z_cm <= 85 && windows.length > 0) {
    const nearLowWin = windows.some((w) => {
      if (cand.z_cm >= w.sill_cm - 5) return false;
      const wx = ((w.x0_u + w.x1_u) / 2) * tile_cm;
      const wy = ((w.y0_u + w.y1_u) / 2) * tile_cm;
      return Math.hypot(cxCm - wx, cyCm - wy) < 120;
    });
    if (nearLowWin && profile !== 'sabotage_window') s += 28;
  }

  // Nightstand adjacency bonus next to bed headboard
  if (cand.category === 'nightstand') {
    const bed = placed.find((p) => p.category === 'sleep');
    if (bed) {
      const bCx = ((bed.x0_u + bed.x1_u) / 2) * tile_cm;
      const bCy = ((bed.y0_u + bed.y1_u) / 2) * tile_cm;
      const distBed = Math.hypot(cxCm - bCx, cyCm - bCy);
      s += Math.max(0, 60 - distBed * 0.3);
    }
  }

  return s;
}

function runBeamSearch(
  config: CustomRoomProjectConfig,
  profile: ScoreProfile,
  seedBias = 0,
  beamWidth = 36
): FurnitureSpec[][] {
  const { width_cm, length_cm, tile_cm } = config.room;
  const W_u = r3(width_cm / tile_cm);
  const L_u = r3(length_cm / tile_cm);
  const { windows, doors, sockets, fans, pillars } = convertConfigToUniversalFeatures(config);

  if (config.furniture.length === 0) return [[]];

  // Prioritize placing profile-critical pieces first so sabotage profiles aren't preempted by low beds
  const orderedReqs = [...config.furniture].sort((a, b) => {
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
      } else {
        if (f.category === 'sleep') return 1000;
        if (f.moistureSensitivity === 'paper_books') return 800;
        if (f.needsPower) return 600;
      }
      return f.width_cm * f.length_cm * 0.01;
    };
    return prio(b) - prio(a);
  });

  // Adaptive grid step so search stays sub-200ms even for huge rooms or many items
  const stepU = config.furniture.length > 8 ? 1.0 : 0.5;
  const candMap = new Map<string, FurnitureSpec[]>();
  for (const req of orderedReqs) {
    let slots = generateCandidateSlotsForItem(req, config, windows, doors, sockets, fans, pillars, stepU);
    // Fallback finer grid if zero slots found on wall-only constraints
    if (slots.length === 0) {
      const relaxed = { ...req, mustTouchWall: false, preferredWall: undefined };
      slots = generateCandidateSlotsForItem(relaxed, config, windows, doors, sockets, fans, pillars, 0.25);
    }
    // Pre-sort slots by heuristic score (+ small deterministic diversity perturbation for #2-#5)
    slots.sort((a, b) => {
      const sa =
        scorePartialPlacement(a, [], config, windows, doors, sockets, fans, profile) +
        (seedBias > 0 ? Math.sin((a.x0_u * 3.1 + a.y0_u * 5.7 + seedBias) * 2.1) * 18 : 0);
      const sb =
        scorePartialPlacement(b, [], config, windows, doors, sockets, fans, profile) +
        (seedBias > 0 ? Math.sin((b.x0_u * 3.1 + b.y0_u * 5.7 + seedBias) * 2.1) * 18 : 0);
      return sb - sa;
    });
    candMap.set(req.id, slots.slice(0, 75));
  }

  interface BeamNode {
    placed: FurnitureSpec[];
    score: number;
  }

  let beam: BeamNode[] = [{ placed: [], score: 0 }];

  for (const req of orderedReqs) {
    const cands = candMap.get(req.id) ?? [];
    const nextBeam: BeamNode[] = [];

    for (const node of beam) {
      let expanded = 0;
      for (const cand of cands) {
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
            bedSideClearanceCm(config)
          )
        ) {
          continue;
        }
        const delta =
          scorePartialPlacement(cand, node.placed, config, windows, doors, sockets, fans, profile) +
          (seedBias > 0 ? Math.cos((cand.x0_u + cand.y0_u + seedBias) * 1.9) * 14 : 0);
        nextBeam.push({
          placed: [...node.placed, cand],
          score: node.score + delta,
        });
        expanded++;
        if (expanded >= 12) break;
      }
    }

    if (nextBeam.length === 0) {
      // Rescue pass with relaxed wall preference if beam died due to tight packing
      for (const node of beam) {
        const relaxedReq = { ...req, mustTouchWall: false, preferredWall: undefined, clearance_cm: Math.max(30, req.clearance_cm - 15) };
        const rescueSlots = generateCandidateSlotsForItem(
          relaxedReq,
          config,
          windows,
          doors,
          sockets,
          fans,
          pillars,
          0.25
        );
        for (const cand of rescueSlots) {
          if (
            isPlacementRigidValid(
              cand,
              node.placed,
              W_u,
              L_u,
              tile_cm,
              doors,
              pillars,
              requiredBedSides(config),
              bedSideClearanceCm(config)
            )
          ) {
            nextBeam.push({ placed: [...node.placed, cand], score: node.score - 25 });
            if (nextBeam.length >= 16) break;
          }
        }
        if (nextBeam.length >= 16) break;
      }
    }

    if (nextBeam.length === 0) return [];

    nextBeam.sort((a, b) => b.score - a.score);
    beam = nextBeam.slice(0, beamWidth);
  }

  return beam.map((n) => n.placed);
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
  if (!audit.canSolve) {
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

  // 3. Multi-Start Beam Search for Top 5 Approved Blueprints (#1..#5)
  const rawApprovedPool: { placement: FurnitureSpec[]; evalResult: ReturnType<typeof evaluateUniversalLayout> }[] = [];
  for (let bias = 0; bias <= 5; bias++) {
    const sols = runBeamSearch(config, 'optimal', bias, 28);
    for (const pl of sols.slice(0, 8)) {
      const res = evaluateUniversalLayout(config, pl, 1, 'approved', 'Candidate', '');
      const hasPhysicalFault = res.evaluated.violations.some(
        (v) => v.discipline === 'Physical Geometry'
      );
      if (
        res.evaluated.overlaps.length === 0 &&
        !hasPhysicalFault &&
        res.evaluated.layout.engineering_metrics.door_c_left_swing_clear
      ) {
        rawApprovedPool.push({ placement: pl, evalResult: res });
      }
    }
  }

  rawApprovedPool.sort((a, b) => b.evalResult.evaluated.metrics.scienceScore - a.evalResult.evaluated.metrics.scienceScore);

  const selectedApproved: typeof rawApprovedPool = [];
  for (const item of rawApprovedPool) {
    if (selectedApproved.length === 0 || isDistinctLayout(item.placement, selectedApproved.map((s) => s.placement), 0.5)) {
      selectedApproved.push(item);
      if (selectedApproved.length >= 5) break;
    }
  }
  // If room is small and yielded <5 wide-distinct variants, relax distinctness threshold to 0.2u
  if (selectedApproved.length < 5) {
    for (const item of rawApprovedPool) {
      if (selectedApproved.length >= 5) break;
      if (isDistinctLayout(item.placement, selectedApproved.map((s) => s.placement), 0.15)) {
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
        'All candidate furniture pieces fit individually, but together with door swing arcs and front clearances they cannot fit inside the floor shell without colliding. Try removing 1 item or reducing clearances.',
    };
  }

  const best = selectedApproved[0];
  const rank1Final = evaluateUniversalLayout(
    config,
    best.placement,
    1,
    'approved',
    'Rank #1: Best Overall Layout (Main Page)',
    `Best layout (${best.evalResult.evaluated.metrics.scienceScore}/100): zero overlaps, doors open cleanly, strong airflow, dry book protection, and short cord reach.`
  );

  const approvedAlternates: EvaluatedArrangement[] = selectedApproved.slice(1, 5).map((entry, idx) => {
    const rankNum = idx + 2;
    const ev = evaluateUniversalLayout(
      config,
      entry.placement,
      rankNum,
      'approved',
      `Good Layout #${rankNum}: Valid Alternative`,
      `Valid layout #${rankNum} (0 overlaps, doors clear, ${entry.evalResult.evaluated.metrics.scienceScore}/100 score) with an alternate wall placement.`
    );
    return ev.evaluated;
  });

  // 4. Generate 5 Bad ("Never Do") Buildable Layouts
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

  const perProfileCandidates = badProfiles.map((bp, idx) => {
    const candidates = runBeamSearch(config, bp.profile, idx + 1, 24);
    const evaluated: { placement: FurnitureSpec[]; ev: ReturnType<typeof evaluateUniversalLayout> }[] = [];
    for (const pl of candidates.slice(0, 14)) {
      const ev = evaluateUniversalLayout(config, pl, idx + 1, 'bad_science', bp.title, bp.summary);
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
    // Prefer a candidate with genuine violations from this profile; fallback to global bad pool if hazard doesn't exist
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
      bp.summary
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
