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
    floor_finish?: 'porcelain_tile' | 'wood_plank' | 'tatami_mat' | 'polished_concrete';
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

export function getClearanceBox(item: FurnitureSpec): {
  x0_u: number;
  y0_u: number;
  x1_u: number;
  y1_u: number;
} {
  const d = item.clearance_cm / 40.0;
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

export function verifyLayoutIntegrity(data: RoomSolutionData): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  const { room, furniture, fixed_features } = data;

  for (const item of furniture) {
    if (
      item.x0_u < -1e-6 ||
      item.y0_u < -1e-6 ||
      item.x1_u > room.width_u + 1e-6 ||
      item.y1_u > room.length_u + 1e-6
    ) {
      errors.push(`${item.id} exceeds room boundary`);
    }
    const [hx, hy] = fixed_features.door_C.hinge_u;
    const dist = minDistanceToPoint(item, hx, hy);
    if (dist < fixed_features.door_C.width_u) {
      errors.push(`${item.id} encroaches left-swinging Door C arc`);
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
    const clr = getClearanceBox(item);
    for (const other of furniture) {
      if (other.id === item.id) continue;
      if (rectsOverlap(clr, other)) {
        errors.push(`${item.id} door/seating clearance blocked by ${other.id}`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
