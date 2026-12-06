import {
  ROOM_SOLUTION,
  RoomSolutionData,
  FurnitureSpec,
  CornerCoord,
  rectsOverlap,
  getClearanceBox,
  rectIntersectsDoorSweep,
} from './roomMath';
import {
  APPROVED_ALTERNATES,
  BAD_SCIENCE_SETS,
  MAIN_PAGE_RANK_1_METRICS,
  CuratedExperimentRecord,
  ExperimentMetrics,
  RawSlotTuple,
} from '../data/curatedLayouts';

export type FacingDir = 'N' | 'S' | 'E' | 'W';

export type ViolationCode =
  | 'COLLISION'
  | 'DOOR_C_BLOCKED'
  | 'CLEARANCE_BLOCKED'
  | 'BED_SIDE_ACCESS_BLOCKED'
  | 'WINDOW_A_BLOCKED'
  | 'BOOK_MOLD_RISK'
  | 'DAMP_BED_ZONE'
  | 'FEET_FACE_WARDROBE'
  | 'POOR_FAN_AIRFLOW'
  | 'CABLE_HAZARD'
  | 'DESK_GLARE_OR_DARK';

export interface LayoutViolation {
  code: ViolationCode;
  discipline:
    | 'Fluid Dynamics'
    | 'Microbiology & Humidity'
    | 'Respiratory & Sleep Science'
    | 'Thermodynamics'
    | 'Electrical Safety'
    | 'Optics & Daylighting'
    | 'Physical Geometry';
  severity: 'critical' | 'major' | 'warning';
  title: string;
  detail: string;
  itemIds: string[];
}

export interface OverlapPair {
  aId: string;
  bId: string;
  x0_u: number;
  y0_u: number;
  x1_u: number;
  y1_u: number;
}

export interface EvaluatedArrangement {
  id: string;
  group: 'approved' | 'bad_science';
  rank: number;
  title: string;
  summary: string;
  verdict: 'APPROVED_ALTERNATE' | 'NEVER_EVER_DO';
  metrics: ExperimentMetrics;
  layout: RoomSolutionData;
  violations: LayoutViolation[];
  overlaps: OverlapPair[];
}

export { MAIN_PAGE_RANK_1_METRICS };
export type { ExperimentMetrics };

interface PieceOrientationDef {
  id: string;
  name: string;
  short_label: string;
  category: string;
  z_cm: number;
  clearance_cm: number;
  notes: string;
}

export const FURNITURE_DEFINITIONS: PieceOrientationDef[] = [
  {
    id: 'queen_bed',
    name: 'Queen Bed (Malaysian Standard 152×190 cm)',
    short_label: 'Queen Bed',
    category: 'sleep',
    z_cm: 48,
    clearance_cm: 90,
    notes: 'Malaysian Queen mattress 152×190 cm, Minecraft duvet + white waffle blanket.',
  },
  {
    id: 'wardrobe_1',
    name: 'Wardrobe 1: Books (180 cm Tall)',
    short_label: 'W1 (Books)',
    category: 'wardrobe_books',
    z_cm: 180,
    clearance_cm: 64,
    notes: 'Paper books inside; store away from moisture (>65% RH mold risk).',
  },
  {
    id: 'wardrobe_2',
    name: 'Wardrobe 2: Books (180 cm Tall)',
    short_label: 'W2 (Books)',
    category: 'wardrobe_books',
    z_cm: 180,
    clearance_cm: 64,
    notes: 'Second book wardrobe; needs a dry corner away from Bathroom Door B and Window A.',
  },
  {
    id: 'wardrobe_3',
    name: 'Wardrobe 3: Clothing (180 cm Tall)',
    short_label: 'W3 (Clothing)',
    category: 'wardrobe_clothing',
    z_cm: 180,
    clearance_cm: 64,
    notes: 'Clothing wardrobe; requires 64 cm front door swing space.',
  },
  {
    id: 'study_table',
    name: 'Japanese Wooden Study Table (Low Floor Desk)',
    short_label: 'Study Table',
    category: 'study',
    z_cm: 37.5,
    clearance_cm: 60,
    notes: 'Corrected 116×45 cm Japanese floor desk, requires Socket D cord access & seating clear.',
  },
  {
    id: 'coffin_storage',
    name: 'Coffin Front-Faced 2-Door Storage Cabinet',
    short_label: 'Coffin Storage',
    category: 'storage',
    z_cm: 44,
    clearance_cm: 70,
    notes: 'Strictly horizontal orientation (140×60 cm); 44 cm height clears Window A sill.',
  },
];

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function makeCorners(x0_u: number, y0_u: number, x1_u: number, y1_u: number): CornerCoord[] {
  const pts: [string, number, number][] = [
    ['Foot 1 (BL)', x0_u, y0_u],
    ['Foot 2 (BR)', x1_u, y0_u],
    ['Foot 3 (TR)', x1_u, y1_u],
    ['Foot 4 (TL)', x0_u, y1_u],
  ];
  return pts.map(([label, xu, yu]) => ({
    label,
    x_u: round3(xu),
    y_u: round3(yu),
    x_cm: Math.round(xu * 40 * 10) / 10,
    y_cm: Math.round(yu * 40 * 10) / 10,
  }));
}

export function buildFurnitureSpec(
  def: PieceOrientationDef,
  slot: RawSlotTuple
): FurnitureSpec {
  const [x0_u, y0_u, w_u, h_u, front_dir, zoneNote] = slot;
  const x1_u = round3(x0_u + w_u);
  const y1_u = round3(y0_u + h_u);
  return {
    id: def.id,
    name: def.name,
    short_label: def.short_label,
    category: def.category,
    x0_u: round3(x0_u),
    y0_u: round3(y0_u),
    x1_u,
    y1_u,
    w_u: round3(w_u),
    h_u: round3(h_u),
    w_cm: Math.round(w_u * 40 * 10) / 10,
    h_cm: Math.round(h_u * 40 * 10) / 10,
    z_cm: def.z_cm,
    front_dir,
    clearance_cm: def.clearance_cm,
    corners: makeCorners(x0_u, y0_u, x1_u, y1_u),
    notes: `${zoneNote}, ${def.notes}`,
  };
}

const PIECE_LABELS: Record<string, string> = {
  queen_bed: 'Queen Bed',
  wardrobe_1: 'Wardrobe 1 (Books)',
  wardrobe_2: 'Wardrobe 2 (Books)',
  wardrobe_3: 'Wardrobe 3 (Clothing)',
  study_table: 'Study Table',
  coffin_storage: 'Coffin Storage',
};

function formatPieceIds(ids: string[]): string {
  return ids.map((id) => PIECE_LABELS[id] ?? id.replace(/_/g, ' ')).join(', ');
}

export function evaluateCuratedExperiment(record: CuratedExperimentRecord): EvaluatedArrangement {
  const { fixed_features, room } = ROOM_SOLUTION;
  const furniture: FurnitureSpec[] = [
    buildFurnitureSpec(FURNITURE_DEFINITIONS[0], record.slots.bed),
    buildFurnitureSpec(FURNITURE_DEFINITIONS[1], record.slots.w1),
    buildFurnitureSpec(FURNITURE_DEFINITIONS[2], record.slots.w2),
    buildFurnitureSpec(FURNITURE_DEFINITIONS[3], record.slots.w3),
    buildFurnitureSpec(FURNITURE_DEFINITIONS[4], record.slots.table),
    buildFurnitureSpec(FURNITURE_DEFINITIONS[5], record.slots.coffin),
  ];

  const violations: LayoutViolation[] = [];
  const overlaps: OverlapPair[] = [];

  // Strict rigid-body geometry verification (must pass with 0 physical faults for every set)
  for (let i = 0; i < furniture.length; i++) {
    for (let j = i + 1; j < furniture.length; j++) {
      const a = furniture[i];
      const b = furniture[j];
      if (rectsOverlap(a, b)) {
        overlaps.push({
          aId: a.id,
          bId: b.id,
          x0_u: Math.max(a.x0_u, b.x0_u),
          y0_u: Math.max(a.y0_u, b.y0_u),
          x1_u: Math.min(a.x1_u, b.x1_u),
          y1_u: Math.min(a.y1_u, b.y1_u),
        });
      }
    }
  }
  if (overlaps.length > 0) {
    violations.push({
      code: 'COLLISION',
      discipline: 'Physical Geometry',
      severity: 'critical',
      title: `${overlaps.length} Physical Furniture Collision`,
      detail: overlaps.map((o) => `${o.aId} intersects ${o.bId}`).join('; '),
      itemIds: Array.from(new Set(overlaps.flatMap((o) => [o.aId, o.bId]))),
    });
  }

  const doorSweep = {
    wall: fixed_features.door_C.wall,
    hinge_u: fixed_features.door_C.hinge_u,
    latch_u: fixed_features.door_C.latch_u,
    width_u: fixed_features.door_C.width_u,
    swing: fixed_features.door_C.swing,
  };
  const doorBlockers = furniture
    .filter((f) => rectIntersectsDoorSweep(f, doorSweep))
    .map((f) => f.id);
  if (doorBlockers.length > 0) {
    violations.push({
      code: 'DOOR_C_BLOCKED',
      discipline: 'Physical Geometry',
      severity: 'critical',
      title: 'Blocks Entrance Door C Swing',
      detail: `The real quarter-circle Door C swing (${fixed_features.door_C.width_cm} cm leaf) crashes into ${formatPieceIds(doorBlockers)}.`,
      itemIds: doorBlockers,
    });
  }

  for (const item of furniture) {
    if (item.id === 'queen_bed') continue;
    const clr = getClearanceBox(item, room.tile_cm);
    const outOfRoom =
      clr.x0_u < -1e-6 ||
      clr.y0_u < -1e-6 ||
      clr.x1_u > room.width_u + 1e-6 ||
      clr.y1_u > room.length_u + 1e-6;
    const hitItem = furniture.some((o) => o.id !== item.id && rectsOverlap(clr, o));
    if (outOfRoom || hitItem) {
      violations.push({
        code: 'CLEARANCE_BLOCKED',
        discipline: 'Physical Geometry',
        severity: 'critical',
        title: `Obstructed Front Clearance (${PIECE_LABELS[item.id] ?? item.id})`,
        detail: 'Required swing or floor seating box intersects wall or furniture.',
        itemIds: [item.id],
      });
    }
  }

  const m = record.metrics;

  // 1. Fluid Dynamics & UBBL 39(1) Code
  if (m.ubblLightPct < 10.0 || m.windowUnobstructedPct < 90.0) {
    const winBlockers = furniture
      .filter((f) => f.z_cm > fixed_features.window_A.sill_cm && f.x0_u < 2.2 && f.y1_u > 7.2)
      .map((f) => f.id);
    violations.push({
      code: 'WINDOW_A_BLOCKED',
      discipline: 'Fluid Dynamics',
      severity: m.ubblLightPct < 10.0 ? 'critical' : 'warning',
      title: `Window A Obstructed (${m.windowUnobstructedPct}% Clear, ${m.ubblLightPct}% Daylight)`,
      detail:
        m.ubblLightPct < 10.0
          ? `Below By-Law 39(1) >=10% natural daylighting (${m.ubblLightPct}% light, ${m.ubblVentPct}% vent).`
          : `Reduces Window A openness to ${m.windowUnobstructedPct}%.`,
      itemIds: winBlockers.length > 0 ? winBlockers : ['wardrobe_1'],
    });
  }

  // 2. Book Mold (>65% RH)
  if (m.maxBookRhPct > 65.0) {
    const moldBooks = furniture
      .filter((f) => f.category === 'wardrobe_books' && f.x0_u < 2.0)
      .map((f) => f.id);
    violations.push({
      code: 'BOOK_MOLD_RISK',
      discipline: 'Microbiology & Humidity',
      severity: 'critical',
      title: `Book Mold Risk (${m.maxBookRhPct}% RH > 65% Limit)`,
      detail: `Humidity reaches ${m.maxBookRhPct}% RH inside ${formatPieceIds(moldBooks.length ? moldBooks : ['wardrobe_1'])}, risking paper mold.`,
      itemIds: moldBooks.length ? moldBooks : ['wardrobe_1'],
    });
  }

  // 3. Damp Bed Corridor
  if (m.bedMoistureRhPct > 73.5) {
    violations.push({
      code: 'DAMP_BED_ZONE',
      discipline: 'Respiratory & Sleep Science',
      severity: 'critical',
      title: `Damp Bed Area (${m.bedMoistureRhPct}% RH)`,
      detail: `Bed sits inside the damp Delta wall zone (${m.bedMoistureRhPct}% RH) beside closed Bathroom Door B.`,
      itemIds: ['queen_bed'],
    });
  }

  // 4. Bed-Foot Sightline
  if (m.feetFaceWardrobe) {
    violations.push({
      code: 'FEET_FACE_WARDROBE',
      discipline: 'Respiratory & Sleep Science',
      severity: 'major',
      title: 'Sleeping Feet Point Directly Toward 180 cm Wardrobe',
      detail: 'Footboard line of sight hits a tall wardrobe wall.',
      itemIds: ['queen_bed'],
    });
  }

  // 5. Fan E Airflow
  if (m.fanAirspeedMs < 1.0) {
    violations.push({
      code: 'POOR_FAN_AIRFLOW',
      discipline: 'Thermodynamics',
      severity: 'major',
      title: `Weak Fan Airflow (${m.fanAirspeedMs} m/s, ${m.fanDistanceCm} cm from Fan E)`,
      detail: `Airflow drops to ${m.fanAirspeedMs} m/s (-${m.effectiveCoolingC} °C cooling vs -3.80 °C near center).`,
      itemIds: ['queen_bed'],
    });
  }

  // 6. Electrical Cord Safety
  if (m.cableDistanceCm > 60.0) {
    violations.push({
      code: 'CABLE_HAZARD',
      discipline: 'Electrical Safety',
      severity: 'critical',
      title: `Long Floor Power Cord (${m.cableDistanceCm} cm to Socket D)`,
      detail: `Study desk sits ${m.cableDistanceCm} cm from sole Socket D (2.65, 0), forcing a loose cord across the floor.`,
      itemIds: ['study_table'],
    });
  }

  // 7. Optics & Daylighting
  if (m.deskIlluminanceLux > 2000 || m.deskIlluminanceLux < 120) {
    violations.push({
      code: 'DESK_GLARE_OR_DARK',
      discipline: 'Optics & Daylighting',
      severity: 'major',
      title:
        m.deskIlluminanceLux > 2000
          ? `Severe Window Glare at Desk (${m.deskIlluminanceLux.toLocaleString()} lux)`
          : `Shaded Study Desk (${m.deskIlluminanceLux} lux)`,
      detail:
        m.deskIlluminanceLux > 2000
          ? `Direct window glare (${m.deskIlluminanceLux.toLocaleString()} lux vs 300 to 500 lux reading range) causes harsh screen glare.`
          : `Tall wardrobes block Window A light, dropping the study desk to ${m.deskIlluminanceLux} lux.`,
      itemIds: ['study_table'],
    });
  }

  const layout: RoomSolutionData = {
    ...ROOM_SOLUTION,
    room: {
      ...ROOM_SOLUTION.room,
      open_floor_pct: m.openFloorPct,
    },
    furniture,
    engineering_metrics: {
      ...ROOM_SOLUTION.engineering_metrics,
      fan_to_bed_center_cm: m.fanDistanceCm,
      socket_to_study_cable_cm: m.cableDistanceCm,
      ubbl_lighting_ratio_pct: m.ubblLightPct,
      ubbl_ventilation_ratio_pct: m.ubblVentPct,
      zero_overlaps: overlaps.length === 0,
      feet_avoid_wardrobes: !m.feetFaceWardrobe,
      door_c_left_swing_clear: doorBlockers.length === 0,
    },
  };

  return {
    id: `${record.group}-${record.rank}`,
    group: record.group,
    rank: record.rank,
    title: record.title,
    summary: record.summary,
    verdict: record.group === 'approved' ? 'APPROVED_ALTERNATE' : 'NEVER_EVER_DO',
    metrics: m,
    layout,
    violations,
    overlaps,
  };
}

export const APPROVED_ALTERNATE_BLUEPRINTS: EvaluatedArrangement[] = APPROVED_ALTERNATES.map(
  evaluateCuratedExperiment
);

export const BAD_SCIENCE_BLUEPRINTS: EvaluatedArrangement[] = BAD_SCIENCE_SETS.map(
  evaluateCuratedExperiment
);
