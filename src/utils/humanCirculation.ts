import type { CustomRoomProjectConfig, FurnitureRequestItem, WallSide } from '../types/roomConfig';
import {
  FurnitureSpec,
  RectLike,
  UniversalPillar,
  UniversalWallDoor,
  getBedSideAccessZones,
  getClearanceBox,
  rectsOverlap,
} from './roomMath';

export interface OrientationChoice {
  w_u: number;
  h_u: number;
  frontDirs: ('N' | 'S' | 'E' | 'W')[];
  frontIsWideFace: boolean;
}

export interface HumanWalkabilityReport {
  allReachable: boolean;
  doorsConnected: boolean;
  unreachableItemIds: string[];
  unreachableDoorIds: string[];
  reachableBedSides: number;
  requiredBedSides: number;
  reachableFloorPct: number;
  minCorridorWidthCm: number;
  walkableMaskWidth: number;
  walkableMaskHeight: number;
  stepCm: number;
}

const WIDE_FRONT_WALL_CATEGORIES = new Set([
  'wardrobe_books',
  'wardrobe_clothing',
  'bookshelf',
  'dresser',
  'tv_console',
  'study',
  'storage',
]);

/**
 * Returns canonical (frontWidthCm, depthCm) following human furniture common sense:
 * - For beds ('sleep'): width_cm is headboard span, length_cm is mattress length.
 * - For wardrobes, dressers, bookshelves, TV consoles, desks, low cabinets:
 *   if a user accidentally entered depth first (narrow <= 78 cm and length >= 1.28 * width),
 *   normalize so doors/drawers/desk seat always sit on the wider front face.
 */
export function resolveCanonicalFrontAndDepthCm(req: FurnitureRequestItem): {
  frontCm: number;
  depthCm: number;
  swappedFromInput: boolean;
} {
  const w = Math.max(1, req.width_cm);
  const d = Math.max(1, req.length_cm);
  if (req.category === 'sleep') {
    return { frontCm: w, depthCm: d, swappedFromInput: false };
  }
  if (WIDE_FRONT_WALL_CATEGORIES.has(req.category) && w <= 78 && d >= w * 1.28) {
    return { frontCm: d, depthCm: w, swappedFromInput: true };
  }
  return { frontCm: w, depthCm: d, swappedFromInput: false };
}

/**
 * Human-civilization orientation choices:
 * - Beds: headboard width along wall, length projecting inward; front_dir points from head to foot.
 * - Wide-front cabinets/desks/consoles: front_dir sits on the wide front face.
 * - Nearly-square items (e.g. 60x64 cm single wardrobe): either face is natural,
 *   but back-against-wall is strictly enforced when mustTouchWall is true.
 */
export function getHumanOrientationChoices(
  req: FurnitureRequestItem,
  tileCm: number
): OrientationChoice[] {
  const safeTile = Math.max(1, tileCm);
  const { frontCm, depthCm } = resolveCanonicalFrontAndDepthCm(req);
  const fU = Math.round((frontCm / safeTile) * 1000) / 1000;
  const dU = Math.round((depthCm / safeTile) * 1000) / 1000;
  const choices: OrientationChoice[] = [];

  if (req.category === 'sleep') {
    if (req.orientationLock !== 'vertical_only') {
      // Headboard on West/East wall, long sleep axis along X
      choices.push({ w_u: dU, h_u: fU, frontDirs: ['W', 'E'], frontIsWideFace: true });
    }
    if (req.orientationLock !== 'horizontal_only') {
      // Headboard on North/South wall, long sleep axis along Y
      choices.push({ w_u: fU, h_u: dU, frontDirs: ['S', 'N'], frontIsWideFace: true });
    }
    return choices;
  }

  // Non-sleep items: front face is fU!
  // When facing N or S, X span is front width (fU), Y span is depth (dU).
  if (req.orientationLock !== 'vertical_only') {
    choices.push({ w_u: fU, h_u: dU, frontDirs: ['N', 'S'], frontIsWideFace: true });
  }
  // When facing E or W, X span is depth (dU), Y span is front width (fU).
  if (req.orientationLock !== 'horizontal_only') {
    choices.push({ w_u: dU, h_u: fU, frontDirs: ['E', 'W'], frontIsWideFace: true });
  }

  return choices;
}

/**
 * Checks whether a candidate furniture orientation makes human sense against walls:
 * - For wall-hugging furniture (wardrobes, dressers, bookshelves, TV consoles, wall desks),
 *   its BACK (opposite front_dir) must sit near a wall (not sideways sticking perpendicular out!).
 * - For beds with mustTouchWall, the headboard (opposite front_dir) sits against a wall.
 */
export function isHumanWallBackedPose(
  spec: FurnitureSpec,
  req: FurnitureRequestItem,
  W_u: number,
  L_u: number,
  maxWallGapU = 0.35
): boolean {
  if (!req.mustTouchWall) return true;
  if (spec.front_dir === 'N') return spec.y0_u <= maxWallGapU;
  if (spec.front_dir === 'S') return spec.y1_u >= L_u - maxWallGapU;
  if (spec.front_dir === 'E') return spec.x0_u <= maxWallGapU;
  return spec.x1_u >= W_u - maxWallGapU;
}

/**
 * Returns which wall the BACK of the item is touching, if any.
 */
export function getBackedWall(
  spec: FurnitureSpec,
  W_u: number,
  L_u: number,
  tolU = 0.35
): WallSide | null {
  if (spec.front_dir === 'N' && spec.y0_u <= tolU) return 'bottom';
  if (spec.front_dir === 'S' && spec.y1_u >= L_u - tolU) return 'top';
  if (spec.front_dir === 'E' && spec.x0_u <= tolU) return 'left';
  if (spec.front_dir === 'W' && spec.x1_u >= W_u - tolU) return 'right';
  return null;
}

function pointToRectDistCm(px: number, py: number, rectCm: { x0: number; y0: number; x1: number; y1: number }): number {
  const dx = Math.max(rectCm.x0 - px, 0, px - rectCm.x1);
  const dy = Math.max(rectCm.y0 - py, 0, py - rectCm.y1);
  return Math.hypot(dx, dy);
}

/**
 * Exact 2D Human Walkability & Reachability Analyzer.
 * Simulates a real human body capsule walking continuously from active doorways
 * to every active door, bed side access zone, and every furniture front access zone.
 * Eliminates "snake-game" trapped pockets behind wardrobes or inaccessible bed sides.
 */
export function analyzeHumanWalkability(
  furniture: FurnitureSpec[],
  config: CustomRoomProjectConfig,
  doors: UniversalWallDoor[],
  pillars: UniversalPillar[],
  options?: {
    minHumanWidthCm?: number;
    requiredBedSides?: number;
    bedSideClearanceCm?: number;
    stepCm?: number;
  }
): HumanWalkabilityReport {
  const { width_cm, length_cm, tile_cm } = config.room;
  const W_u = width_cm / Math.max(1, tile_cm);
  const L_u = length_cm / Math.max(1, tile_cm);

  const isWheelchair = config.standards.accessibilityMode === 'wheelchair_accessible';
  const defaultMinHumanWidth = isWheelchair ? 72 : 40;
  const minHumanWidthCm = options?.minHumanWidthCm ?? defaultMinHumanWidth;
  const humanRadiusCm = minHumanWidthCm / 2;

  const requiredBedSides =
    options?.requiredBedSides ??
    (config.standards.occupantCount >= 2 || config.standards.requireDualBedSideAccess ? 2 : 1);
  const bedClrCm =
    options?.bedSideClearanceCm ?? Math.max(42, Math.min(60, config.standards.corridorMin_cm || 50));

  // Fine 5cm grid (or 6-8cm for huge rooms) so >=42cm corridors never quantize away
  const stepCm =
    options?.stepCm ?? Math.max(5, Math.min(10, Math.ceil(Math.max(width_cm, length_cm) / 85)));
  const nx = Math.max(1, Math.floor(width_cm / stepCm));
  const ny = Math.max(1, Math.floor(length_cm / stepCm));

  const obsCm = [
    ...furniture.map((f) => ({
      x0: f.x0_u * tile_cm,
      y0: f.y0_u * tile_cm,
      x1: f.x1_u * tile_cm,
      y1: f.y1_u * tile_cm,
    })),
    ...pillars.map((p) => ({
      x0: p.x0_u * tile_cm,
      y0: p.y0_u * tile_cm,
      x1: p.x1_u * tile_cm,
      y1: p.y1_u * tile_cm,
    })),
  ];

  // 1. Build walkable cell mask & clearance map
  const walkable = new Uint8Array(nx * ny);
  const clearanceMap = new Float32Array(nx * ny);
  // Wall margin: a person walking beside a flat wall can graze slightly closer to a flat wall
  // than between two bulky wardrobes, while still needing full minHumanWidthCm between wall & furniture.
  const wallRadiusCm = Math.max(16, humanRadiusCm - 2);
  let totalWalkableCells = 0;

  for (let iy = 0; iy < ny; iy++) {
    const py = (iy + 0.5) * stepCm;
    const dWallY = Math.min(py, length_cm - py);
    for (let ix = 0; ix < nx; ix++) {
      const px = (ix + 0.5) * stepCm;
      const dWall = Math.min(px, width_cm - px, dWallY);
      if (dWall < wallRadiusCm - 1e-3) {
        clearanceMap[iy * nx + ix] = dWall;
        continue;
      }
      let minDist = dWall * 2;
      let blocked = false;
      for (let k = 0; k < obsCm.length; k++) {
        const d = pointToRectDistCm(px, py, obsCm[k]);
        if (d < humanRadiusCm - 1e-3) {
          blocked = true;
          minDist = d;
          break;
        }
        // Width of corridor if obstacle is on one side and wall/other obstacle on opposite side
        minDist = Math.min(minDist, d + dWall, d * 2);
      }
      const idx = iy * nx + ix;
      clearanceMap[idx] = minDist;
      if (!blocked) {
        walkable[idx] = 1;
        totalWalkableCells++;
      }
    }
  }

  // 2. Find seed cells from active doors (or largest component if 0 doors)
  const visited = new Uint8Array(nx * ny);
  const queue = new Int32Array(nx * ny);
  let qHead = 0;
  let qTail = 0;

  const activeDoors = doors.filter((d) => d.swing !== 'unused_closed');
  const mainDoor =
    activeDoors.find((d) => d.role === 'main_entrance') ?? activeDoors[0] ?? null;

  const findDoorSeeds = (d: UniversalWallDoor): number[] => {
    const cxCm = ((d.x0_u + d.x1_u) / 2) * tile_cm;
    const cyCm = ((d.y0_u + d.y1_u) / 2) * tile_cm;
    const inX = d.wall === 'left' ? 1 : d.wall === 'right' ? -1 : 0;
    const inY = d.wall === 'bottom' ? 1 : d.wall === 'top' ? -1 : 0;
    const seeds: number[] = [];

    // Probe inward across the doorway width up to 110cm
    for (let dist = 25; dist <= 115; dist += 15) {
      for (const lat of [0, -18, 18, -32, 32]) {
        const sx = cxCm + inX * dist + (inY !== 0 ? lat : 0);
        const sy = cyCm + inY * dist + (inX !== 0 ? lat : 0);
        const ix = Math.floor(sx / stepCm);
        const iy = Math.floor(sy / stepCm);
        if (ix >= 0 && ix < nx && iy >= 0 && iy < ny) {
          const idx = iy * nx + ix;
          if (walkable[idx]) {
            seeds.push(idx);
          }
        }
      }
      if (seeds.length > 0) break;
    }
    return seeds;
  };

  if (mainDoor) {
    const seeds = findDoorSeeds(mainDoor);
    for (const idx of seeds) {
      if (!visited[idx]) {
        visited[idx] = 1;
        queue[qTail++] = idx;
      }
    }
  } else if (totalWalkableCells > 0) {
    // No active doors entered: seed from centermost walkable cell
    const midIx = Math.floor(nx / 2);
    const midIy = Math.floor(ny / 2);
    let bestIdx = -1;
    let bestD = Infinity;
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        const idx = iy * nx + ix;
        if (!walkable[idx]) continue;
        const d = Math.hypot(ix - midIx, iy - midIy);
        if (d < bestD) {
          bestD = d;
          bestIdx = idx;
        }
      }
    }
    if (bestIdx >= 0) {
      visited[bestIdx] = 1;
      queue[qTail++] = bestIdx;
    }
  }

  // 3. BFS flood-fill across 8-connected human-walkable floor
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  let reachableCells = 0;
  let minWalkableCorridorCm = Math.min(width_cm, length_cm);

  while (qHead < qTail) {
    const cur = queue[qHead++];
    reachableCells++;
    const cx = cur % nx;
    const cy = (cur - cx) / nx;
    minWalkableCorridorCm = Math.min(minWalkableCorridorCm, Math.max(minHumanWidthCm, clearanceMap[cur]));

    for (let d = 0; d < dirs.length; d++) {
      const nxIdx = cx + dirs[d][0];
      const nyIdx = cy + dirs[d][1];
      if (nxIdx < 0 || nxIdx >= nx || nyIdx < 0 || nyIdx >= ny) continue;
      // Prevent diagonal squeeze if both adjacent cardinal cells are blocked
      if (dirs[d][0] !== 0 && dirs[d][1] !== 0) {
        if (!walkable[cy * nx + nxIdx] && !walkable[nyIdx * nx + cx]) continue;
      }
      const next = nyIdx * nx + nxIdx;
      if (walkable[next] && !visited[next]) {
        visited[next] = 1;
        queue[qTail++] = next;
      }
    }
  }

  const hasReachableCellInRectCm = (rectCm: { x0: number; y0: number; x1: number; y1: number }, padCm = 6): boolean => {
    const i0 = Math.max(0, Math.floor((rectCm.x0 - padCm) / stepCm));
    const i1 = Math.min(nx - 1, Math.floor((rectCm.x1 + padCm) / stepCm));
    const j0 = Math.max(0, Math.floor((rectCm.y0 - padCm) / stepCm));
    const j1 = Math.min(ny - 1, Math.floor((rectCm.y1 + padCm) / stepCm));
    for (let j = j0; j <= j1; j++) {
      const row = j * nx;
      for (let i = i0; i <= i1; i++) {
        if (visited[row + i]) return true;
      }
    }
    return false;
  };

  // 4. Verify every active door is connected to the main door's walkable graph
  const unreachableDoorIds: string[] = [];
  for (const d of activeDoors) {
    const seeds = findDoorSeeds(d);
    if (seeds.length === 0 || !seeds.some((idx) => visited[idx])) {
      unreachableDoorIds.push(d.id);
    }
  }

  // 5. Verify bed side access & furniture front access in the reachable graph
  const unreachableItemIds: string[] = [];
  let maxBedClearSides = 0;
  let hasBed = false;

  for (const item of furniture) {
    if (item.category === 'sleep') {
      hasBed = true;
      const zones = getBedSideAccessZones(item, bedClrCm, tile_cm);
      let clearAndReachable = 0;
      for (const { rect } of zones) {
        const insideRoom =
          rect.x0_u >= -1e-4 &&
          rect.y0_u >= -1e-4 &&
          rect.x1_u <= W_u + 1e-4 &&
          rect.y1_u <= L_u + 1e-4;
        if (!insideRoom) continue;
        const hitsFurniture = furniture.some((o) => o.id !== item.id && rectsOverlap(rect, o));
        if (hitsFurniture) continue;
        const hitsPillar = pillars.some((p) => rectsOverlap(rect, p));
        if (hitsPillar) continue;

        const rectCm = {
          x0: rect.x0_u * tile_cm,
          y0: rect.y0_u * tile_cm,
          x1: rect.x1_u * tile_cm,
          y1: rect.y1_u * tile_cm,
        };
        if (hasReachableCellInRectCm(rectCm, 8)) {
          clearAndReachable++;
        }
      }
      maxBedClearSides = Math.max(maxBedClearSides, clearAndReachable);
      if (clearAndReachable < requiredBedSides) {
        unreachableItemIds.push(item.id);
      }
    } else {
      // Non-sleep piece: front clearance zone (or 42cm access band if clearance_cm == 0)
      const effectiveClrCm = item.clearance_cm > 0 ? item.clearance_cm : 42;
      const clrBox: RectLike = getClearanceBox({ ...item, clearance_cm: effectiveClrCm }, tile_cm);
      const rectCm = {
        x0: Math.max(0, clrBox.x0_u * tile_cm),
        y0: Math.max(0, clrBox.y0_u * tile_cm),
        x1: Math.min(width_cm, clrBox.x1_u * tile_cm),
        y1: Math.min(length_cm, clrBox.y1_u * tile_cm),
      };
      let reachable = hasReachableCellInRectCm(rectCm, 8);
      // Nightstands & prayer mats can also be approached from their exposed sides
      if (!reachable && (item.category === 'nightstand' || item.category === 'prayer_mat')) {
        const haloCm = {
          x0: Math.max(0, item.x0_u * tile_cm - 25),
          y0: Math.max(0, item.y0_u * tile_cm - 25),
          x1: Math.min(width_cm, item.x1_u * tile_cm + 25),
          y1: Math.min(length_cm, item.y1_u * tile_cm + 25),
        };
        reachable = hasReachableCellInRectCm(haloCm, 6);
      }
      if (!reachable) {
        unreachableItemIds.push(item.id);
      }
    }
  }

  const doorsConnected = unreachableDoorIds.length === 0;
  const allReachable = doorsConnected && unreachableItemIds.length === 0;
  const reachableFloorPct =
    nx * ny > 0 ? Math.round((reachableCells / (nx * ny)) * 1000) / 10 : 0;

  return {
    allReachable,
    doorsConnected,
    unreachableItemIds,
    unreachableDoorIds,
    reachableBedSides: hasBed ? maxBedClearSides : requiredBedSides,
    requiredBedSides: hasBed ? requiredBedSides : 0,
    reachableFloorPct,
    minCorridorWidthCm: Math.round(minWalkableCorridorCm * 10) / 10,
    walkableMaskWidth: nx,
    walkableMaskHeight: ny,
    stepCm,
  };
}
