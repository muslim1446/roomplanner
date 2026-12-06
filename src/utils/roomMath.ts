import roomSolutionJson from '../data/roomSolution.json';
import type { BeddingStyle } from '../types/roomConfig';

export interface CornerCoord {
  label: string;
  x_u: number;
  y_u: number;
  x_cm: number;
  y_cm: number;
}

export interface FurnitureSpec {
  id: string;
  name: string;
  short_label: string;
  category: string;
  x0_u: number;
  y0_u: number;
  x1_u: number;
  y1_u: number;
  w_u: number;
  h_u: number;
  w_cm: number;
  h_cm: number;
  z_cm: number;
  front_dir: 'N' | 'S' | 'E' | 'W';
  clearance_cm: number;
  corners: CornerCoord[];
  notes: string;
  beddingStyle?: BeddingStyle;
  needsPower?: boolean;
  moistureSensitivity?: string;
}

export interface UniversalWallWindow {
  id: string;
  label: string;
  wall: 'top' | 'bottom' | 'left' | 'right';
  x0_u: number;
  y0_u: number;
  x1_u: number;
  y1_u: number;
  width_cm: number;
  sill_cm: number;
  height_cm: number;
  openable_factor: number;
  compassFacing: string;
  hasRainExposure: boolean;
}

export interface UniversalWallDoor {
  id: string;
  label: string;
  wall: 'top' | 'bottom' | 'left' | 'right';
  x0_u: number;
  y0_u: number;
  x1_u: number;
  y1_u: number;
  hinge_u: [number, number];
  latch_u: [number, number];
  width_u: number;
  width_cm: number;
  height_cm: number;
  swing: 'inward_left' | 'inward_right' | 'outward' | 'sliding' | 'unused_closed';
  role: string;
  emitsMoisture: boolean;
}

export interface UniversalWallSocket {
  id: string;
  label: string;
  wall: 'top' | 'bottom' | 'left' | 'right';
  x_u: number;
  y_u: number;
  x_cm: number;
  y_cm: number;
}

export interface UniversalCeilingFan {
  id: string;
  label: string;
  x_u: number;
  y_u: number;
  x_cm: number;
  y_cm: number;
  blade_diameter_cm: number;
}

export interface UniversalAcUnit {
  id: string;
  label: string;
  wall: 'top' | 'bottom' | 'left' | 'right';
  x0_u: number;
  y0_u: number;
  x1_u: number;
  y1_u: number;
  throw_cm: number;
}

export interface UniversalPillar {
  id: string;
  label: string;
  x0_u: number;
  y0_u: number;
  x1_u: number;
  y1_u: number;
}

export interface RoomSolutionData {
  room: {
    width_u: number;
    length_u: number;
    width_cm: number;
    length_cm: number;
    ceiling_cm?: number;
    tile_cm: number;
    area_m2: number;
    occupied_m2: number;
    open_floor_m2: number;
    open_floor_pct: number;
    origin_note: string;
    floor_finish?:
      | 'unspecified'
      | 'porcelain_tile'
      | 'wood_plank'
      | 'tatami_mat'
      | 'polished_concrete';
    wall_labels?: {
      top: string;
      bottom: string;
      left: string;
      right: string;
    };
  };
  fixed_features: {
    window_A: {
      id: string;
      label: string;
      wall: string;
      x0_u: number;
      y0_u: number;
      x1_u: number;
      y1_u: number;
      width_u: number;
      width_cm: number;
      sill_cm: number;
      height_cm: number;
      area_m2: number;
    };
    door_B: {
      id: string;
      label: string;
      wall: string;
      x0_u: number;
      y0_u: number;
      x1_u: number;
      y1_u: number;
      width_u: number;
      width_cm: number;
      height_cm: number;
      status: string;
    };
    door_C: {
      id: string;
      label: string;
      wall: string;
      hinge_u: [number, number];
      latch_u: [number, number];
      width_u: number;
      width_cm: number;
      height_cm: number;
      swing: string;
    };
    socket_D: {
      id: string;
      label: string;
      wall: string;
      x_u: number;
      y_u: number;
      x_cm: number;
      y_cm: number;
    };
    fan_E: {
      id: string;
      label: string;
      x_u: number;
      y_u: number;
      x_cm: number;
      y_cm: number;
      blade_diameter_cm: number;
    };
    all_windows?: UniversalWallWindow[];
    all_doors?: UniversalWallDoor[];
    all_sockets?: UniversalWallSocket[];
    all_fans?: UniversalCeilingFan[];
    all_ac_units?: UniversalAcUnit[];
    all_pillars?: UniversalPillar[];
  };
  furniture: FurnitureSpec[];
  engineering_metrics: {
    fan_to_bed_center_cm: number;
    fan_to_study_table_cm: number;
    delta_corridor_width_cm: number;
    coffin_front_clearance_cm: number;
    study_to_wardrobe3_aisle_cm: number;
    book_wardrobe_moisture_buffer_cm: number;
    socket_to_study_cable_cm: number;
    ubbl_lighting_ratio_pct: number;
    ubbl_ventilation_ratio_pct: number;
    zero_overlaps: boolean;
    feet_avoid_wardrobes: boolean;
    door_c_left_swing_clear: boolean;
  };
}

export const ROOM_SOLUTION = roomSolutionJson as RoomSolutionData;

export function rectsOverlap(
  a: { x0_u: number; y0_u: number; x1_u: number; y1_u: number },
  b: { x0_u: number; y0_u: number; x1_u: number; y1_u: number },
  eps = 1e-6
): boolean {
  return !(
    a.x1_u <= b.x0_u + eps ||
    b.x1_u <= a.x0_u + eps ||
    a.y1_u <= b.y0_u + eps ||
    b.y1_u <= a.y0_u + eps
  );
}

export function minDistanceToPoint(
  rect: { x0_u: number; y0_u: number; x1_u: number; y1_u: number },
  px: number,
  py: number
): number {
  const cx = Math.max(rect.x0_u, Math.min(px, rect.x1_u));
  const cy = Math.max(rect.y0_u, Math.min(py, rect.y1_u));
  return Math.hypot(cx - px, cy - py);
}

export interface RectLike {
  x0_u: number;
  y0_u: number;
  x1_u: number;
  y1_u: number;
}

export interface DoorSweepGeometry {
  wall: 'top' | 'bottom' | 'left' | 'right' | string;
  hinge_u: [number, number];
  latch_u: [number, number];
  width_u: number;
  swing: string;
}

const EPS = 1e-9;
const DEFAULT_TILE_CM = 40;

function validTileCm(tileCm: number | undefined): number {
  return Number.isFinite(tileCm) && (tileCm ?? 0) > 0 ? (tileCm as number) : DEFAULT_TILE_CM;
}

/**
 * Front-clearance box measured with the room's real floor module. The old
 * implementation silently assumed a 40 cm tile everywhere, which made custom
 * rooms report false clearances (or miss real ones).
 */
export function getClearanceBox(
  item: FurnitureSpec,
  tileCm = DEFAULT_TILE_CM
): RectLike {
  const d = item.clearance_cm / validTileCm(tileCm);
  if (item.front_dir === 'W') {
    return { x0_u: item.x0_u - d, y0_u: item.y0_u, x1_u: item.x0_u, y1_u: item.y1_u };
  }
  if (item.front_dir === 'E') {
    return { x0_u: item.x1_u, y0_u: item.y0_u, x1_u: item.x1_u + d, y1_u: item.y1_u };
  }
  if (item.front_dir === 'S') {
    return { x0_u: item.x0_u, y0_u: item.y0_u - d, x1_u: item.x1_u, y1_u: item.y0_u };
  }
  return { x0_u: item.x0_u, y0_u: item.y1_u, x1_u: item.x1_u, y1_u: item.y1_u + d };
}

/**
 * Exact quarter-disc test for an inward-swinging door.
 *
 * A door does not occupy a full circle around its hinge. It sweeps the quarter
 * disc bounded by the closed leaf (hinge to latch) and the 90-degree-open leaf
 * pointing into the room. Furniture behind the hinge, on the other side of the
 * wall, or outside that quadrant must not be flagged.
 */
export function rectIntersectsDoorSweep(rect: RectLike, door: DoorSweepGeometry): boolean {
  if (door.swing !== 'inward_left' && door.swing !== 'inward_right') return false;

  const inwardX = door.wall === 'left' ? 1 : door.wall === 'right' ? -1 : 0;
  const inwardY = door.wall === 'bottom' ? 1 : door.wall === 'top' ? -1 : 0;
  if (inwardX === 0 && inwardY === 0) return false;

  const vx = door.latch_u[0] - door.hinge_u[0];
  const vy = door.latch_u[1] - door.hinge_u[1];
  const leafLength = Math.hypot(vx, vy);
  if (leafLength <= EPS) return false;

  const ux = vx / leafLength;
  const uy = vy / leafLength;

  // Keep the inward axis exactly perpendicular to the closed leaf even if a
  // hand-edited/sanitized project contains a slightly skewed wall segment.
  const dot = inwardX * ux + inwardY * uy;
  let nx = inwardX - dot * ux;
  let ny = inwardY - dot * uy;
  const nLen = Math.hypot(nx, ny);
  if (nLen <= EPS) return false;
  nx /= nLen;
  ny /= nLen;

  const radius = Number.isFinite(door.width_u) && door.width_u > EPS ? door.width_u : leafLength;
  const corners: [number, number][] = [
    [rect.x0_u, rect.y0_u],
    [rect.x1_u, rect.y0_u],
    [rect.x1_u, rect.y1_u],
    [rect.x0_u, rect.y1_u],
  ];

  let aMin = Infinity;
  let aMax = -Infinity;
  let bMin = Infinity;
  let bMax = -Infinity;
  for (const [x, y] of corners) {
    const dx = x - door.hinge_u[0];
    const dy = y - door.hinge_u[1];
    const a = dx * ux + dy * uy;
    const b = dx * nx + dy * ny;
    aMin = Math.min(aMin, a);
    aMax = Math.max(aMax, a);
    bMin = Math.min(bMin, b);
    bMax = Math.max(bMax, b);
  }

  // Clip the rectangle to the quadrant a >= 0, b >= 0.
  const clipA0 = Math.max(0, aMin);
  const clipA1 = Math.min(radius, aMax);
  const clipB0 = Math.max(0, bMin);
  const clipB1 = Math.min(radius, bMax);
  if (clipA0 > clipA1 + EPS || clipB0 > clipB1 + EPS) return false;

  // The closest point of the clipped rectangle to the hinge decides whether
  // any part of it lies inside the quarter circle.
  const nearestA = Math.max(clipA0, Math.min(0, clipA1));
  const nearestB = Math.max(clipB0, Math.min(0, clipB1));
  return nearestA * nearestA + nearestB * nearestB <= radius * radius + 1e-7;
}

/** Liang-Barsky segment/rectangle intersection, used for window-ray testing. */
export function segmentIntersectsRect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  rect: RectLike,
  eps = 1e-9
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  let t0 = 0;
  let t1 = 1;

  const edges: [number, number][] = [
    [-dx, ax - rect.x0_u],
    [dx, rect.x1_u - ax],
    [-dy, ay - rect.y0_u],
    [dy, rect.y1_u - ay],
  ];

  for (const [p, q] of edges) {
    if (Math.abs(p) < eps) {
      if (q < -eps) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1 + eps) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0 - eps) return false;
      if (r < t1) t1 = r;
    }
  }
  return t0 <= t1 + eps;
}

export interface BedSideAccessZone {
  side: 'minus' | 'plus';
  rect: RectLike;
}

export interface BedSideAccessStatus {
  clear: boolean;
  sides: {
    side: 'minus' | 'plus';
    clear: boolean;
    reason: string;
    zone: RectLike;
  }[];
}

/**
 * The two long sides of a bed. If the bed's long axis is horizontal
 * (front_dir E/W), the sides are the north and south edges; otherwise they are
 * the east and west edges.
 */
export function getBedSideAccessZones(
  bed: FurnitureSpec,
  clearanceCm: number,
  tileCm = DEFAULT_TILE_CM
): BedSideAccessZone[] {
  const d = Math.max(0, clearanceCm) / validTileCm(tileCm);
  if (bed.front_dir === 'W' || bed.front_dir === 'E') {
    return [
      {
        side: 'minus',
        rect: { x0_u: bed.x0_u, y0_u: bed.y0_u - d, x1_u: bed.x1_u, y1_u: bed.y0_u },
      },
      {
        side: 'plus',
        rect: { x0_u: bed.x0_u, y0_u: bed.y1_u, x1_u: bed.x1_u, y1_u: bed.y1_u + d },
      },
    ];
  }
  return [
    {
      side: 'minus',
      rect: { x0_u: bed.x0_u - d, y0_u: bed.y0_u, x1_u: bed.x0_u, y1_u: bed.y1_u },
    },
    {
      side: 'plus',
      rect: { x0_u: bed.x1_u, y0_u: bed.y0_u, x1_u: bed.x1_u + d, y1_u: bed.y1_u },
    },
  ];
}

export function bedSideAccessStatus(
  bed: FurnitureSpec,
  allFurniture: FurnitureSpec[],
  roomWidth_u: number,
  roomLength_u: number,
  clearanceCm: number,
  tileCm = DEFAULT_TILE_CM
): BedSideAccessStatus {
  const sides = getBedSideAccessZones(bed, clearanceCm, tileCm).map(({ side, rect }) => {
    const outsideRoom =
      rect.x0_u < -1e-4 ||
      rect.y0_u < -1e-4 ||
      rect.x1_u > roomWidth_u + 1e-4 ||
      rect.y1_u > roomLength_u + 1e-4;
    if (outsideRoom) {
      return { side, clear: false, reason: 'the side is against a wall or outside the room', zone: rect };
    }
    const blocker = allFurniture.find((other) => other.id !== bed.id && rectsOverlap(rect, other));
    if (blocker) {
      return { side, clear: false, reason: `blocked by ${blocker.short_label || blocker.name}`, zone: rect };
    }
    return { side, clear: true, reason: 'clear', zone: rect };
  });

  return { clear: sides.every((s) => s.clear), sides };
}

export function rectDistanceCm(a: RectLike, b: RectLike, tileCm = DEFAULT_TILE_CM): number {
  const dx = Math.max(0, Math.max(a.x0_u, b.x0_u) - Math.min(a.x1_u, b.x1_u));
  const dy = Math.max(0, Math.max(a.y0_u, b.y0_u) - Math.min(a.y1_u, b.y1_u));
  return Math.hypot(dx, dy) * validTileCm(tileCm);
}

export function rectToWallDistanceCm(
  rect: RectLike,
  wall: 'top' | 'bottom' | 'left' | 'right',
  roomWidth_u: number,
  roomLength_u: number,
  tileCm = DEFAULT_TILE_CM
): number {
  const t = validTileCm(tileCm);
  if (wall === 'left') return Math.max(0, rect.x0_u) * t;
  if (wall === 'right') return Math.max(0, roomWidth_u - rect.x1_u) * t;
  if (wall === 'bottom') return Math.max(0, rect.y0_u) * t;
  return Math.max(0, roomLength_u - rect.y1_u) * t;
}

/**
 * Measured clear depth in front of a piece, in 2 cm steps, taking the minimum
 * across several probes along its front edge. Walls and other furniture stop
 * the probe. This replaces hardcoded "70 cm" style metrics.
 */
export function measureFrontClearanceCm(
  item: FurnitureSpec,
  obstacles: RectLike[],
  roomWidth_u: number,
  roomLength_u: number,
  tileCm = DEFAULT_TILE_CM,
  stepCm = 2,
  maxCm = 500
): number {
  const t = validTileCm(tileCm);
  const dirX = item.front_dir === 'W' ? -1 : item.front_dir === 'E' ? 1 : 0;
  const dirY = item.front_dir === 'S' ? -1 : item.front_dir === 'N' ? 1 : 0;
  if (dirX === 0 && dirY === 0) return 0;

  const isVerticalFront = dirX !== 0;
  const edgeLength = isVerticalFront ? item.y1_u - item.y0_u : item.x1_u - item.x0_u;
  if (edgeLength <= EPS) return 0;

  const samples = 5;
  let worst = maxCm;

  for (let i = 0; i < samples; i++) {
    const f = i / (samples - 1);
    const baseX = isVerticalFront
      ? dirX < 0
        ? item.x0_u
        : item.x1_u
      : item.x0_u + (item.x1_u - item.x0_u) * f;
    const baseY = isVerticalFront
      ? item.y0_u + (item.y1_u - item.y0_u) * f
      : dirY < 0
        ? item.y0_u
        : item.y1_u;

    let freeCm = maxCm;
    for (let d = stepCm; d <= maxCm; d += stepCm) {
      const px = baseX + (dirX * d) / t;
      const py = baseY + (dirY * d) / t;
      if (px < -1e-6 || py < -1e-6 || px > roomWidth_u + 1e-6 || py > roomLength_u + 1e-6) {
        freeCm = d - stepCm;
        break;
      }
      const hit = obstacles.some(
        (o) =>
          px >= o.x0_u - 1e-6 &&
          px <= o.x1_u + 1e-6 &&
          py >= o.y0_u - 1e-6 &&
          py <= o.y1_u + 1e-6
      );
      if (hit) {
        freeCm = d - stepCm;
        break;
      }
    }
    worst = Math.min(worst, freeCm);
  }

  return Math.max(0, Math.round(worst * 10) / 10);
}

/**
 * Widest straight clear run anywhere in the room, measured on a fine raster.
 * This is an honest geometric "main walkway / widest passage" number, unlike
 * the old width-minus-mattress approximation.
 */
export function widestClearRunCm(
  obstacles: RectLike[],
  roomWidth_cm: number,
  roomLength_cm: number,
  stepCm = 5
): number {
  if (roomWidth_cm <= 0 || roomLength_cm <= 0) return 0;
  const nx = Math.max(1, Math.ceil(roomWidth_cm / stepCm));
  const ny = Math.max(1, Math.ceil(roomLength_cm / stepCm));
  const cellW = roomWidth_cm / nx;
  const cellH = roomLength_cm / ny;
  const free = new Uint8Array(nx * ny);
  free.fill(1);

  for (const o of obstacles) {
    const x0 = Math.max(0, o.x0_u * cellW);
    const x1 = Math.min(roomWidth_cm, o.x1_u * cellW);
    const y0 = Math.max(0, o.y0_u * cellH);
    const y1 = Math.min(roomLength_cm, o.y1_u * cellH);
    if (x1 <= x0 || y1 <= y0) continue;
    const i0 = Math.max(0, Math.floor(x0 / cellW));
    const i1 = Math.min(nx - 1, Math.ceil(x1 / cellW) - 1);
    const j0 = Math.max(0, Math.floor(y0 / cellH));
    const j1 = Math.min(ny - 1, Math.ceil(y1 / cellH) - 1);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        free[j * nx + i] = 0;
      }
    }
  }

  let best = 0;
  let run = 0;
  for (let j = 0; j < ny; j++) {
    run = 0;
    for (let i = 0; i < nx; i++) {
      if (free[j * nx + i]) {
        run += 1;
        best = Math.max(best, run * cellW);
      } else {
        run = 0;
      }
    }
  }
  for (let i = 0; i < nx; i++) {
    run = 0;
    for (let j = 0; j < ny; j++) {
      if (free[j * nx + i]) {
        run += 1;
        best = Math.max(best, run * cellH);
      } else {
        run = 0;
      }
    }
  }

  return Math.round(best * 10) / 10;
}

export function verifyLayoutIntegrity(data: RoomSolutionData): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  const { room, furniture, fixed_features } = data;
  const tileCm = validTileCm(room.tile_cm);

  for (const item of furniture) {
    if (
      item.x0_u < -1e-6 ||
      item.y0_u < -1e-6 ||
      item.x1_u > room.width_u + 1e-6 ||
      item.y1_u > room.length_u + 1e-6
    ) {
      errors.push(`${item.id} exceeds room boundary`);
    }
    if (
      rectIntersectsDoorSweep(item, {
        wall: fixed_features.door_C.wall,
        hinge_u: fixed_features.door_C.hinge_u,
        latch_u: fixed_features.door_C.latch_u,
        width_u: fixed_features.door_C.width_u,
        swing: fixed_features.door_C.swing,
      })
    ) {
      errors.push(`${item.id} encroaches the real Door C swing quadrant`);
    }
    if (item.z_cm > fixed_features.window_A.sill_cm && item.x0_u < 0.5 && item.y1_u > fixed_features.window_A.y0_u) {
      errors.push(`${item.id} blocks Window A daylight/airflow`);
    }
  }

  for (let i = 0; i < furniture.length; i++) {
    for (let j = i + 1; j < furniture.length; j++) {
      if (rectsOverlap(furniture[i], furniture[j])) {
        errors.push(`Overlap between ${furniture[i].id} and ${furniture[j].id}`);
      }
    }
  }

  const bed = furniture.find((f) => f.id === 'queen_bed');
  const wardrobes = furniture.filter((f) => f.id.startsWith('wardrobe_'));
  if (bed) {
    for (const w of wardrobes) {
      // Bed head is East (Beta), feet face West (x < bed.x0_u)
      const inFootCorridor =
        w.x1_u <= bed.x0_u + 1e-6 &&
        !(w.y1_u <= bed.y0_u + 1e-6 || w.y0_u >= bed.y1_u - 1e-6);
      if (inFootCorridor) {
        errors.push(`Bed feet face directly toward ${w.id}`);
      }
    }
  }

  for (const item of furniture) {
    if (item.id === 'queen_bed') continue;
    const clr = getClearanceBox(item, tileCm);
    for (const other of furniture) {
      if (other.id === item.id) continue;
      if (rectsOverlap(clr, other)) {
        errors.push(`${item.id} door/seating clearance blocked by ${other.id}`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
