import { BUILDING_CODES } from '../data/standardsDatabase';
import {
  CustomRoomProjectConfig,
  DoorSpecInput,
  FurnitureRequestItem,
  WallSide,
  WindowSpecInput,
} from '../types/roomConfig';
import {
  EvaluatedArrangement,
  ExperimentMetrics,
  LayoutViolation,
  OverlapPair,
} from './arrangementUniverse';
import {
  CornerCoord,
  FurnitureSpec,
  RoomSolutionData,
  UniversalAcUnit,
  UniversalCeilingFan,
  UniversalPillar,
  UniversalWallDoor,
  UniversalWallSocket,
  UniversalWallWindow,
  bedSideAccessStatus,
  getClearanceBox,
  measureFrontClearanceCm,
  rectDistanceCm,
  rectIntersectsDoorSweep,
  rectsOverlap,
  segmentIntersectsRect,
  widestClearRunCm,
} from './roomMath';
import { analyzeHumanWalkability } from './humanCirculation';

export interface FeasibilityIssue {
  severity: 'error' | 'warning' | 'info';
  title: string;
  detail: string;
  fixHint?: string;
}

export interface FeasibilityAudit {
  canSolve: boolean;
  issues: FeasibilityIssue[];
  roomAreaM2: number;
  totalFurnitureM2: number;
  footprintRatioPct: number;
  rawWindowLightingPct: number;
  rawWindowVentPct: number;
  codeComplianceOk: boolean;
}

export interface ScientificPillarNarrative {
  thermodynamicsParagraph1: string;
  thermodynamicsParagraph2: string;
  biologyParagraph1: string;
  biologyParagraph2: string;
  ergonomicsParagraph1: string;
  ergonomicsParagraph2: string;
  corridorWidthCm: number;
  moistureBufferCm: number;
  fanDistanceCm: number;
  cordDistanceCm: number;
  lightingPct: number;
}

function r3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Cheap, side-effect-free gate used by the solver and UI before any 2-D math. */
export function hasUsableRoomGeometry(config: CustomRoomProjectConfig): boolean {
  const { width_cm, length_cm, ceiling_cm, tile_cm } = config.room;
  return (
    Number.isFinite(width_cm) &&
    Number.isFinite(length_cm) &&
    Number.isFinite(ceiling_cm) &&
    Number.isFinite(tile_cm) &&
    width_cm > 0 &&
    length_cm > 0 &&
    ceiling_cm > 0 &&
    tile_cm > 0
  );
}

function getCodeStandard(config: CustomRoomProjectConfig) {
  return BUILDING_CODES[config.standards.codeStandard] ?? BUILDING_CODES.CUSTOM;
}

export function makeFourCorners(
  x0_u: number,
  y0_u: number,
  x1_u: number,
  y1_u: number,
  tileCm: number
): CornerCoord[] {
  const pts: [string, number, number][] = [
    ['Foot 1 (BL)', x0_u, y0_u],
    ['Foot 2 (BR)', x1_u, y0_u],
    ['Foot 3 (TR)', x1_u, y1_u],
    ['Foot 4 (TL)', x0_u, y1_u],
  ];
  return pts.map(([label, xu, yu]) => ({
    label,
    x_u: r3(xu),
    y_u: r3(yu),
    x_cm: r1(xu * tileCm),
    y_cm: r1(yu * tileCm),
  }));
}

export function makeFurnitureSpecFromRequest(
  req: FurnitureRequestItem,
  x0_u: number,
  y0_u: number,
  w_u: number,
  h_u: number,
  front_dir: 'N' | 'S' | 'E' | 'W',
  tileCm: number,
  zoneNote = ''
): FurnitureSpec {
  const x1_u = r3(x0_u + w_u);
  const y1_u = r3(y0_u + h_u);
  return {
    id: req.id,
    name: req.name,
    short_label: req.short_label,
    category: req.category,
    x0_u: r3(x0_u),
    y0_u: r3(y0_u),
    x1_u,
    y1_u,
    w_u: r3(w_u),
    h_u: r3(h_u),
    w_cm: r1(w_u * tileCm),
    h_cm: r1(h_u * tileCm),
    z_cm: req.height_cm,
    front_dir,
    clearance_cm: req.clearance_cm,
    corners: makeFourCorners(x0_u, y0_u, x1_u, y1_u, tileCm),
    notes: zoneNote ? `${zoneNote}, ${req.notes ?? ''}`.trim() : req.notes ?? req.name,
    beddingStyle: req.beddingStyle,
    needsPower: req.needsPower,
    moistureSensitivity: req.moistureSensitivity,
  };
}

export function mapWallFeatureToRoomCoords(
  wall: WallSide,
  offsetCm: number,
  widthCm: number,
  roomWidthCm: number,
  roomLengthCm: number,
  tileCm: number
): { x0_u: number; y0_u: number; x1_u: number; y1_u: number; x_u: number; y_u: number } {
  const offU = offsetCm / tileCm;
  const widU = widthCm / tileCm;
  const W_u = roomWidthCm / tileCm;
  const L_u = roomLengthCm / tileCm;

  if (wall === 'bottom') {
    return {
      x0_u: r3(offU),
      y0_u: 0,
      x1_u: r3(offU + widU),
      y1_u: 0,
      x_u: r3(offU + widU / 2),
      y_u: 0,
    };
  }
  if (wall === 'top') {
    return {
      x0_u: r3(offU),
      y0_u: r3(L_u),
      x1_u: r3(offU + widU),
      y1_u: r3(L_u),
      x_u: r3(offU + widU / 2),
      y_u: r3(L_u),
    };
  }
  if (wall === 'left') {
    return {
      x0_u: 0,
      y0_u: r3(offU),
      x1_u: 0,
      y1_u: r3(offU + widU),
      x_u: 0,
      y_u: r3(offU + widU / 2),
    };
  }
  return {
    x0_u: r3(W_u),
    y0_u: r3(offU),
    x1_u: r3(W_u),
    y1_u: r3(offU + widU),
    x_u: r3(W_u),
    y_u: r3(offU + widU / 2),
  };
}

export function computeDoorHingeAndLatch(
  door: DoorSpecInput,
  roomWidthCm: number,
  roomLengthCm: number,
  tileCm: number
): { hinge_u: [number, number]; latch_u: [number, number] } {
  const c = mapWallFeatureToRoomCoords(
    door.wall,
    door.offset_cm,
    door.width_cm,
    roomWidthCm,
    roomLengthCm,
    tileCm
  );
  if (door.wall === 'bottom' || door.wall === 'top') {
    const start: [number, number] = [c.x0_u, c.y0_u];
    const end: [number, number] = [c.x1_u, c.y1_u];
    return door.swing === 'inward_right' ? { hinge_u: end, latch_u: start } : { hinge_u: start, latch_u: end };
  }
  const start: [number, number] = [c.x0_u, c.y0_u];
  const end: [number, number] = [c.x1_u, c.y1_u];
  return door.swing === 'inward_right' ? { hinge_u: end, latch_u: start } : { hinge_u: start, latch_u: end };
}

function getOpenabilityFactor(w: WindowSpecInput): number {
  if (w.openability === 'casement_100') return 1.0;
  if (w.openability === 'sliding_50') return 0.5;
  if (w.openability === 'awning_40') return 0.4;
  return 0.0;
}

export function convertConfigToUniversalFeatures(config: CustomRoomProjectConfig): {
  windows: UniversalWallWindow[];
  doors: UniversalWallDoor[];
  sockets: UniversalWallSocket[];
  fans: UniversalCeilingFan[];
  acUnits: UniversalAcUnit[];
  pillars: UniversalPillar[];
} {
  const { width_cm, length_cm, tile_cm } = config.room;
  const empty = { windows: [], doors: [], sockets: [], fans: [], acUnits: [], pillars: [] };
  if (!hasUsableRoomGeometry(config)) return empty;

  const windows: UniversalWallWindow[] = config.windows.map((w) => {
    const coords = mapWallFeatureToRoomCoords(w.wall, w.offset_cm, w.width_cm, width_cm, length_cm, tile_cm);
    return {
      id: w.id,
      label: w.label,
      wall: w.wall,
      x0_u: coords.x0_u,
      y0_u: coords.y0_u,
      x1_u: coords.x1_u,
      y1_u: coords.y1_u,
      width_cm: w.width_cm,
      sill_cm: w.sill_cm,
      height_cm: w.height_cm,
      openable_factor: getOpenabilityFactor(w),
      compassFacing: w.compassFacing,
      hasRainExposure: w.hasRainExposure,
    };
  });

  const doors: UniversalWallDoor[] = config.doors.map((d) => {
    const coords = mapWallFeatureToRoomCoords(d.wall, d.offset_cm, d.width_cm, width_cm, length_cm, tile_cm);
    const { hinge_u, latch_u } = computeDoorHingeAndLatch(d, width_cm, length_cm, tile_cm);
    return {
      id: d.id,
      label: d.label,
      wall: d.wall,
      x0_u: coords.x0_u,
      y0_u: coords.y0_u,
      x1_u: coords.x1_u,
      y1_u: coords.y1_u,
      hinge_u,
      latch_u,
      width_u: r3(d.width_cm / tile_cm),
      width_cm: d.width_cm,
      height_cm: d.height_cm,
      swing: d.swing,
      role: d.role,
      emitsMoisture: d.emitsMoisture,
    };
  });

  const sockets: UniversalWallSocket[] = config.sockets.map((s) => {
    const coords = mapWallFeatureToRoomCoords(s.wall, s.offset_cm, 0, width_cm, length_cm, tile_cm);
    return {
      id: s.id,
      label: s.label,
      wall: s.wall,
      x_u: coords.x_u,
      y_u: coords.y_u,
      x_cm: r1(coords.x_u * tile_cm),
      y_cm: r1(coords.y_u * tile_cm),
    };
  });

  const fans: UniversalCeilingFan[] = config.fans.map((f) => ({
    id: f.id,
    label: f.label,
    x_u: r3(f.x_cm / tile_cm),
    y_u: r3(f.y_cm / tile_cm),
    x_cm: f.x_cm,
    y_cm: f.y_cm,
    blade_diameter_cm: f.blade_diameter_cm,
  }));

  const acUnits: UniversalAcUnit[] = config.acUnits.map((ac) => {
    const coords = mapWallFeatureToRoomCoords(ac.wall, ac.offset_cm, ac.width_cm, width_cm, length_cm, tile_cm);
    return {
      id: ac.id,
      label: ac.label,
      wall: ac.wall,
      x0_u: coords.x0_u,
      y0_u: coords.y0_u,
      x1_u: coords.x1_u,
      y1_u: coords.y1_u,
      throw_cm: ac.throw_cm,
    };
  });

  const pillars: UniversalPillar[] = config.pillars.map((p) => ({
    id: p.id,
    label: p.label,
    x0_u: r3(p.x_cm / tile_cm),
    y0_u: r3(p.y_cm / tile_cm),
    x1_u: r3((p.x_cm + p.width_cm) / tile_cm),
    y1_u: r3((p.y_cm + p.length_cm) / tile_cm),
  }));

  return { windows, doors, sockets, fans, acUnits, pillars };
}

/**
 * Deterministic Pre-Flight Engineering Feasibility Check.
 * Catches geometric, building code, and physical contradictions BEFORE solving.
 */
export function auditRoomFeasibility(config: CustomRoomProjectConfig): FeasibilityAudit {
  const issues: FeasibilityIssue[] = [];
  const { width_cm, length_cm, ceiling_cm, tile_cm } = config.room;
  const code = getCodeStandard(config);
  const roomAreaM2 = r2((width_cm * length_cm) / 10000);
  const totalFurnitureM2 = r2(
    config.furniture.reduce((sum, f) => sum + (f.width_cm * f.length_cm) / 10000, 0)
  );
  const footprintRatioPct = roomAreaM2 > 0 ? r1((totalFurnitureM2 / roomAreaM2) * 100) : 100;

  let canSolve = true;
  if (width_cm < 120 || length_cm < 120) {
    canSolve = false;
    issues.push({
      severity: 'error',
      title: 'Room Too Small for Bedroom Habitation',
      detail: `${width_cm} × ${length_cm} cm cannot physically contain adult circulation.`,
      fixHint: 'Check whether measurements were accidentally entered in meters or feet instead of cm.',
    });
  }

  if (!Number.isFinite(tile_cm) || tile_cm <= 0) {
    canSolve = false;
    issues.push({
      severity: 'error',
      title: 'Floor Module Missing',
      detail: 'The floor grid or module width must be greater than zero before geometry can be solved.',
      fixHint: 'Choose the floor finish and enter its tile, plank, mat, or planning-grid module.',
    });
  } else if (tile_cm < 10 || tile_cm > 150) {
    issues.push({
      severity: 'warning',
      title: 'Unusual Floor Module / Step Size',
      detail: `Grid step ${tile_cm} cm is outside the usual 10 to 150 cm planning range.`,
    });
  }

  let codeComplianceOk = true;
  if (roomAreaM2 < code.minHabitableArea_m2) {
    codeComplianceOk = false;
    issues.push({
      severity: 'warning',
      title: `Below ${code.name} Minimum Room Area`,
      detail: `Floor area is ${roomAreaM2} m² (code minimum for habitable bedroom under ${code.citation}: ${code.minHabitableArea_m2} m²).`,
    });
  }
  if (Math.min(width_cm, length_cm) < code.minWidth_cm) {
    codeComplianceOk = false;
    issues.push({
      severity: 'warning',
      title: `Below ${code.name} Minimum Wall Width`,
      detail: `Shortest wall is ${Math.min(width_cm, length_cm)} cm (< ${code.minWidth_cm} cm required).`,
    });
  }
  if (ceiling_cm < code.minCeiling_cm) {
    codeComplianceOk = false;
    issues.push({
      severity: 'warning',
      title: `Low Ceiling Clearance (${ceiling_cm} cm)`,
      detail: `${code.name} requires >= ${code.minCeiling_cm} cm ceiling height; ceiling fans require >= 210 to 230 cm blade height from floor.`,
    });
  }

  // Same-wall overlap check for doors and windows. Two openings may share the
  // same plan span only if they are vertically separated (for example a
  // transom window above a door), so the check compares both axes.
  const wallIntervals: Record<
    WallSide,
    { label: string; start: number; end: number; bottom: number; top: number; wallLen: number }[]
  > = {
    top: [],
    bottom: [],
    left: [],
    right: [],
  };

  for (const d of config.doors) {
    const wallLen = d.wall === 'top' || d.wall === 'bottom' ? width_cm : length_cm;
    if (d.width_cm <= 0 || d.height_cm <= 0) {
      canSolve = false;
      issues.push({
        severity: 'error',
        title: `Door "${d.label || d.id}" Is Incomplete`,
        detail: 'A door needs a real width and height before its swing can be protected.',
        fixHint: 'Enter the measured door leaf width and opening height.',
      });
    }
    if (d.offset_cm < 0 || d.offset_cm + d.width_cm > wallLen + 0.5) {
      canSolve = false;
      issues.push({
        severity: 'error',
        title: `Door "${d.label}" Exceeds ${d.wall} Wall`,
        detail: `Starts at ${d.offset_cm} cm + width ${d.width_cm} cm = ${d.offset_cm + d.width_cm} cm (> ${wallLen} cm wall).`,
        fixHint: 'Reduce door offset or width so it fits within the wall length.',
      });
    }
    wallIntervals[d.wall].push({
      label: d.label,
      start: d.offset_cm,
      end: d.offset_cm + d.width_cm,
      bottom: 0,
      top: d.height_cm,
      wallLen,
    });
  }

  for (const w of config.windows) {
    const wallLen = w.wall === 'top' || w.wall === 'bottom' ? width_cm : length_cm;
    if (w.width_cm <= 0 || w.height_cm <= 0) {
      canSolve = false;
      issues.push({
        severity: 'error',
        title: `Window "${w.label || w.id}" Is Incomplete`,
        detail: 'A window needs a real width and height for daylight and ventilation calculations.',
        fixHint: 'Enter the measured window width, height, and sill height.',
      });
    }
    if (w.offset_cm < 0 || w.offset_cm + w.width_cm > wallLen + 0.5) {
      canSolve = false;
      issues.push({
        severity: 'error',
        title: `Window "${w.label}" Exceeds ${w.wall} Wall`,
        detail: `Starts at ${w.offset_cm} cm + width ${w.width_cm} cm = ${w.offset_cm + w.width_cm} cm (> ${wallLen} cm wall).`,
        fixHint: 'Adjust window offset or width so it sits inside the wall span.',
      });
    }
    wallIntervals[w.wall].push({
      label: w.label,
      start: w.offset_cm,
      end: w.offset_cm + w.width_cm,
      bottom: w.sill_cm,
      top: w.sill_cm + w.height_cm,
      wallLen,
    });
  }

  (['top', 'bottom', 'left', 'right'] as WallSide[]).forEach((wall) => {
    const list = wallIntervals[wall].sort((a, b) => a.start - b.start);
    for (let i = 0; i < list.length - 1; i++) {
      const horizontalOverlap = list[i].end > list[i + 1].start + 0.5;
      const verticalOverlap = list[i].top > list[i + 1].bottom + 0.5 && list[i + 1].top > list[i].bottom + 0.5;
      if (horizontalOverlap && verticalOverlap) {
        canSolve = false;
        issues.push({
          severity: 'error',
          title: `Wall Feature Overlap on ${wall} Wall`,
          detail: `"${list[i].label}" (${list[i].start} to ${list[i].end} cm wide, ${list[i].bottom} to ${list[i].top} cm high) overlaps "${list[i + 1].label}" (${list[i + 1].start} to ${list[i + 1].end} cm wide, ${list[i + 1].bottom} to ${list[i + 1].top} cm high).`,
          fixHint:
            'Move one opening along the wall, or raise the window sill so the two openings no longer occupy the same wall area.',
        });
      }
    }
  });

  if (config.doors.length === 0) {
    issues.push({
      severity: 'warning',
      title: 'No Entrance Door Specified',
      detail: 'No door swing is reserved. Add the entrance door so furniture is not planned inside its opening path.',
    });
  }

  // Raw glazing ratios
  const totalWindowAreaM2 = config.windows.reduce((s, w) => s + (w.width_cm * w.height_cm) / 10000, 0);
  const totalOpenVentM2 = config.windows.reduce(
    (s, w) => s + ((w.width_cm * w.height_cm) / 10000) * getOpenabilityFactor(w),
    0
  );
  const rawWindowLightingPct = roomAreaM2 > 0 ? r2((totalWindowAreaM2 / roomAreaM2) * 100) : 0;
  const rawWindowVentPct = roomAreaM2 > 0 ? r2((totalOpenVentM2 / roomAreaM2) * 100) : 0;

  if (config.windows.length === 0) {
    codeComplianceOk = false;
    issues.push({
      severity: 'warning',
      title: 'Windowless Room Warning',
      detail: `No windows entered; fails ${code.name} natural lighting (>= ${code.minDaylightRatio_pct}%) and ventilation (>= ${code.minVentilationRatio_pct}%).`,
    });
  } else if (rawWindowLightingPct < code.minDaylightRatio_pct || rawWindowVentPct < code.minVentilationRatio_pct) {
    codeComplianceOk = false;
    issues.push({
      severity: 'warning',
      title: `Window Size Below ${code.name} Ratio`,
      detail: `Architectural glazing provides ${rawWindowLightingPct}% light (min ${code.minDaylightRatio_pct}%) and ${rawWindowVentPct}% ventilation (min ${code.minVentilationRatio_pct}%).`,
    });
  }

  // Furniture physical fit checks
  for (const item of config.furniture) {
    if (item.width_cm <= 0 || item.length_cm <= 0 || item.height_cm <= 0) {
      canSolve = false;
      issues.push({
        severity: 'error',
        title: `"${item.name || item.short_label || item.id}" Is Incomplete`,
        detail: 'Every furniture piece needs a positive width, depth, and height.',
        fixHint: 'Complete the three dimensions in the furniture editor.',
      });
      continue;
    }
    const fitsNormal = item.width_cm <= width_cm + 0.5 && item.length_cm <= length_cm + 0.5;
    const fitsRotated =
      item.orientationLock === 'any' &&
      item.length_cm <= width_cm + 0.5 &&
      item.width_cm <= length_cm + 0.5;
    if (!fitsNormal && !fitsRotated) {
      canSolve = false;
      issues.push({
        severity: 'error',
        title: `"${item.short_label}" Cannot Fit Inside Room`,
        detail: `${item.width_cm} × ${item.length_cm} cm exceeds room dimensions (${width_cm} × ${length_cm} cm) under orientation lock "${item.orientationLock}".`,
        fixHint: 'Reduce item length, unlock rotation, or widen the room.',
      });
    }
    if (item.height_cm > ceiling_cm - 5) {
      canSolve = false;
      issues.push({
        severity: 'error',
        title: `"${item.short_label}" Hits Ceiling`,
        detail: `Height ${item.height_cm} cm exceeds ${ceiling_cm} cm ceiling clearance.`,
      });
    }
  }

  if (footprintRatioPct > 76) {
    issues.push({
      severity: 'warning',
      title: `High Furniture Density (${footprintRatioPct}% Floor Coverage)`,
      detail: `Furniture footprint is ${totalFurnitureM2} m² inside ${roomAreaM2} m². Clearances and walkable paths may be extremely tight or infeasible.`,
      fixHint: 'Remove secondary items or choose a smaller bed size from the database.',
    });
  }

  const poweredItems = config.furniture.filter((f) => f.needsPower);
  if (poweredItems.length > 0 && config.sockets.length === 0) {
    issues.push({
      severity: 'warning',
      title: 'Powered Furniture Without Wall Socket',
      detail: `${poweredItems.map((i) => i.short_label).join(', ')} require electrical power, but 0 wall outlets were added.`,
      fixHint: 'Add at least 1 power socket on a wall so cable safety can be optimized.',
    });
  }

  return {
    canSolve,
    issues,
    roomAreaM2,
    totalFurnitureM2,
    footprintRatioPct,
    rawWindowLightingPct,
    rawWindowVentPct,
    codeComplianceOk,
  };
}

/**
 * Sampled window access model. Rays leave the real window span at several
 * inward angles and stop at the first tall furniture piece they hit. This is a
 * geometric obstruction measure, not a distance-to-center proxy.
 */
function computeWindowRayClearance(
  windows: UniversalWallWindow[],
  furniture: FurnitureSpec[],
  roomW_u: number,
  roomL_u: number,
  roomAreaM2: number,
  tileCm: number
): { windowUnobstructedPct: number; lightPct: number; ventPct: number } {
  if (windows.length === 0) {
    return { windowUnobstructedPct: 0, lightPct: 0, ventPct: 0 };
  }

  let weightedClear = 0;
  let totalArea = 0;
  let totalLightArea = 0;
  let totalVentArea = 0;
  const rayReach = Math.min(Math.max(roomW_u, roomL_u) * 0.85, Math.max(2.5, 145 / Math.max(10, tileCm)));
  const angleOffsets = [-1.05, -0.7, -0.35, 0, 0.35, 0.7, 1.05];
  const widthSamples = 19;

  for (const win of windows) {
    const areaM2 = (win.width_cm * win.height_cm) / 10000;
    const blockers = furniture.filter((f) => f.z_cm > win.sill_cm + 1e-6);
    const inwardX = win.wall === 'left' ? 1 : win.wall === 'right' ? -1 : 0;
    const inwardY = win.wall === 'bottom' ? 1 : win.wall === 'top' ? -1 : 0;
    let rays = 0;
    let clearHits = 0;

    for (let i = 0; i < widthSamples; i++) {
      const t = i / (widthSamples - 1);
      const sx = win.x0_u + (win.x1_u - win.x0_u) * t;
      const sy = win.y0_u + (win.y1_u - win.y0_u) * t;

      for (const angle of angleOffsets) {
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const dx = inwardX * cos - inwardY * sin;
        const dy = inwardY * cos + inwardX * sin;
        const ex = sx + dx * rayReach;
        const ey = sy + dy * rayReach;
        const blocked = blockers.some((item) => segmentIntersectsRect(sx, sy, ex, ey, item));
        rays += 1;
        if (!blocked) clearHits += 1;
      }
    }

    const ratio = rays > 0 ? clearHits / rays : 0;
    weightedClear += ratio * areaM2;
    totalArea += areaM2;
    totalLightArea += areaM2 * ratio;
    totalVentArea += areaM2 * win.openable_factor * ratio;
  }

  return {
    windowUnobstructedPct: totalArea > 0 ? r1((weightedClear / totalArea) * 100) : 100,
    lightPct: roomAreaM2 > 0 ? r2((totalLightArea / roomAreaM2) * 100) : 0,
    ventPct: roomAreaM2 > 0 ? r2((totalVentArea / roomAreaM2) * 100) : 0,
  };
}

/**
 * Local Hygrothermal Diffusion Model RH(x, y):
 * Combines ambient climate RH, bathroom door moisture plumes, wet exterior walls, and rain windows.
 */
export function evaluateLocalRh(
  px_cm: number,
  py_cm: number,
  config: CustomRoomProjectConfig,
  doors: UniversalWallDoor[],
  windows: UniversalWallWindow[]
): number {
  const { width_cm, length_cm, tile_cm } = config.room;
  const ambientRh = config.standards.ambientRh_pct;
  // Dry interior ventilated core sits proportional to ambient climate (20.5% below 82%+ tropical, scaled in temperate zones)
  const coreDrop = Math.min(20.5, ambientRh * 0.25);
  let baseRh = Math.max(35, Math.min(82, ambientRh - coreDrop));

  // Bathroom / ensuite door moisture plume
  for (const d of doors) {
    if (!d.emitsMoisture) continue;
    const dx = Math.max(d.x0_u * tile_cm, Math.min(px_cm, d.x1_u * tile_cm)) - px_cm;
    const dy = Math.max(d.y0_u * tile_cm, Math.min(py_cm, d.y1_u * tile_cm)) - py_cm;
    const dist = Math.hypot(dx, dy);
    baseRh += 24.5 * Math.exp(-dist / 105);
  }

  // Rain-exposed windows condensation boundary
  for (const w of windows) {
    if (!w.hasRainExposure) continue;
    const dx = Math.max(w.x0_u * tile_cm, Math.min(px_cm, w.x1_u * tile_cm)) - px_cm;
    const dy = Math.max(w.y0_u * tile_cm, Math.min(py_cm, w.y1_u * tile_cm)) - py_cm;
    const dist = Math.hypot(dx, dy);
    baseRh += 15.0 * Math.exp(-dist / 85);
  }

  // Exterior wet / uninsulated cold wall dampness & thermal bridge condensation decay
  const wetWallPenalty = ambientRh >= 65 ? 12.5 : 5.5;
  if (config.room.exteriorWetWalls.left) baseRh += wetWallPenalty * Math.exp(-px_cm / 58);
  if (config.room.exteriorWetWalls.right) baseRh += wetWallPenalty * Math.exp(-(width_cm - px_cm) / 58);
  if (config.room.exteriorWetWalls.bottom) baseRh += wetWallPenalty * Math.exp(-py_cm / 58);
  if (config.room.exteriorWetWalls.top) baseRh += wetWallPenalty * Math.exp(-(length_cm - py_cm) / 58);

  return r1(Math.max(32, Math.min(95, baseRh)));
}

export function isWallFootBlockedByWardrobe(
  bed: FurnitureSpec,
  furniture: FurnitureSpec[]
): boolean {
  const tallStorage = furniture.filter(
    (f) => f.id !== bed.id && (f.category.includes('wardrobe') || f.category === 'bookshelf' || f.z_cm >= 140)
  );
  for (const w of tallStorage) {
    if (bed.front_dir === 'W') {
      if (w.x1_u <= bed.x0_u + 0.05 && !(w.y1_u <= bed.y0_u + 0.05 || w.y0_u >= bed.y1_u - 0.05)) return true;
    } else if (bed.front_dir === 'E') {
      if (w.x0_u >= bed.x1_u - 0.05 && !(w.y1_u <= bed.y0_u + 0.05 || w.y0_u >= bed.y1_u - 0.05)) return true;
    } else if (bed.front_dir === 'S') {
      if (w.y1_u <= bed.y0_u + 0.05 && !(w.x1_u <= bed.x0_u + 0.05 || w.x0_u >= bed.x1_u - 0.05)) return true;
    } else if (bed.front_dir === 'N') {
      if (w.y0_u >= bed.y1_u - 0.05 && !(w.x1_u <= bed.x0_u + 0.05 || w.x0_u >= bed.x1_u - 0.05)) return true;
    }
  }
  return false;
}

export function evaluateUniversalLayout(
  config: CustomRoomProjectConfig,
  furniture: FurnitureSpec[],
  rank: number,
  group: 'approved' | 'bad_science',
  title: string,
  summary: string,
  evalOptions?: {
    minHumanWidthCm?: number;
    bedSideClearanceCm?: number;
    walkabilityStepCm?: number;
  }
): { evaluated: EvaluatedArrangement; narrative: ScientificPillarNarrative } {
  const { width_cm, length_cm, ceiling_cm, tile_cm, floorFinish, wallLabels } = config.room;
  const W_u = r3(width_cm / tile_cm);
  const L_u = r3(length_cm / tile_cm);
  const roomAreaM2 = r2((width_cm * length_cm) / 10000);
  const code = getCodeStandard(config);

  const { windows, doors, sockets, fans, acUnits, pillars } = convertConfigToUniversalFeatures(config);

  const violations: LayoutViolation[] = [];
  const overlaps: OverlapPair[] = [];

  // 1. Strict Rigid-Body Overlaps
  for (let i = 0; i < furniture.length; i++) {
    for (let j = i + 1; j < furniture.length; j++) {
      if (rectsOverlap(furniture[i], furniture[j])) {
        overlaps.push({
          aId: furniture[i].id,
          bId: furniture[j].id,
          x0_u: Math.max(furniture[i].x0_u, furniture[j].x0_u),
          y0_u: Math.max(furniture[i].y0_u, furniture[j].y0_u),
          x1_u: Math.min(furniture[i].x1_u, furniture[j].x1_u),
          y1_u: Math.min(furniture[i].y1_u, furniture[j].y1_u),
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

  // Room boundary & pillar checks
  for (const item of furniture) {
    if (
      item.x0_u < -1e-4 ||
      item.y0_u < -1e-4 ||
      item.x1_u > W_u + 1e-4 ||
      item.y1_u > L_u + 1e-4
    ) {
      violations.push({
        code: 'COLLISION',
        discipline: 'Physical Geometry',
        severity: 'critical',
        title: `${item.short_label} Outside Room Boundary`,
        detail: `Exceeds ${width_cm} × ${length_cm} cm floor enclosure.`,
        itemIds: [item.id],
      });
    }
    for (const pil of pillars) {
      if (rectsOverlap(item, pil)) {
        violations.push({
          code: 'COLLISION',
          discipline: 'Physical Geometry',
          severity: 'critical',
          title: `${item.short_label} Hits Column "${pil.label}"`,
          detail: 'Furniture intersects structural column obstacle.',
          itemIds: [item.id],
        });
      }
    }
  }

  // Door swing clearance checks (for ALL active swinging doors!)
  let allDoorsClear = true;
  for (const d of doors) {
    if (d.swing === 'inward_left' || d.swing === 'inward_right') {
      const blockers = furniture.filter((f) =>
        rectIntersectsDoorSweep(f, {
          wall: d.wall,
          hinge_u: d.hinge_u,
          latch_u: d.latch_u,
          width_u: d.width_u,
          swing: d.swing,
        })
      );
      if (blockers.length > 0) {
        allDoorsClear = false;
        violations.push({
          code: 'DOOR_C_BLOCKED',
          discipline: 'Physical Geometry',
          severity: 'critical',
          title: `Blocks ${d.label} Swing Quadrant`,
          detail: `${d.width_cm} cm ${d.swing.replace('_', ' ')} door leaf sweeps into ${blockers
            .map((b) => b.short_label)
            .join(', ')}.`,
          itemIds: blockers.map((b) => b.id),
        });
      }
    } else if (d.swing === 'sliding' && d.role !== 'bathroom_ensuite') {
      const entryPad =
        d.wall === 'bottom'
          ? { x0_u: d.x0_u, y0_u: 0, x1_u: d.x1_u, y1_u: 1.5 }
          : d.wall === 'top'
            ? { x0_u: d.x0_u, y0_u: L_u - 1.5, x1_u: d.x1_u, y1_u: L_u }
            : d.wall === 'left'
              ? { x0_u: 0, y0_u: d.y0_u, x1_u: 1.5, y1_u: d.y1_u }
              : { x0_u: W_u - 1.5, y0_u: d.y0_u, x1_u: W_u, y1_u: d.y1_u };
      const blockers = furniture.filter((f) => rectsOverlap(f, entryPad));
      if (blockers.length > 0) {
        allDoorsClear = false;
        violations.push({
          code: 'DOOR_C_BLOCKED',
          discipline: 'Physical Geometry',
          severity: 'critical',
          title: `Blocks ${d.label} Entry Path`,
          detail: `Entry threshold obstructed by ${blockers.map((b) => b.short_label).join(', ')}.`,
          itemIds: blockers.map((b) => b.id),
        });
      }
    }
  }

  // Clearance boxes
  for (const item of furniture) {
    if (item.category === 'sleep') continue;
    const clr = getClearanceBox(item, tile_cm);
    const outOfRoom =
      clr.x0_u < -1e-4 || clr.y0_u < -1e-4 || clr.x1_u > W_u + 1e-4 || clr.y1_u > L_u + 1e-4;
    const hitItem = furniture.some((o) => o.id !== item.id && rectsOverlap(clr, o));
    if (outOfRoom || hitItem) {
      violations.push({
        code: 'CLEARANCE_BLOCKED',
        discipline: 'Physical Geometry',
        severity: 'critical',
        title: `Obstructed Front Clearance (${item.short_label})`,
        detail: `Required ${item.clearance_cm} cm front swing or seating access intersects wall or furniture.`,
        itemIds: [item.id],
      });
    }
  }

  // 1b. Continuous Human Civilization Walkability & Reachability BFS from Entrance Door
  const walkability = analyzeHumanWalkability(furniture, config, doors, pillars, {
    minHumanWidthCm: evalOptions?.minHumanWidthCm,
    bedSideClearanceCm: evalOptions?.bedSideClearanceCm,
    stepCm: evalOptions?.walkabilityStepCm,
  });
  if (!walkability.doorsConnected) {
    allDoorsClear = false;
    violations.push({
      code: 'DOOR_C_BLOCKED',
      discipline: 'Physical Geometry',
      severity: 'critical',
      title: 'Doorway Path Cut Off From Room',
      detail: `A person entering through the main door cannot walk to ${walkability.unreachableDoorIds.length} active door(s) without climbing over furniture.`,
      itemIds: furniture.map((f) => f.id),
    });
  }
  const unreachableNonBed = walkability.unreachableItemIds.filter((id) => {
    const it = furniture.find((f) => f.id === id);
    return it && it.category !== 'sleep';
  });
  if (unreachableNonBed.length > 0) {
    const names = unreachableNonBed
      .map((id) => furniture.find((f) => f.id === id)?.short_label ?? id)
      .join(', ');
    violations.push({
      code: 'CLEARANCE_BLOCKED',
      discipline: 'Physical Geometry',
      severity: 'critical',
      title: 'Unreachable Furniture (Walking Path Blocked)',
      detail: `No continuous human walking path from the entrance door reaches ${names}.`,
      itemIds: unreachableNonBed,
    });
  }

  // 2. Fluid Dynamics & Building Code Daylighting/Ventilation
  const { windowUnobstructedPct, lightPct, ventPct } = computeWindowRayClearance(
    windows,
    furniture,
    W_u,
    L_u,
    roomAreaM2,
    tile_cm
  );
  if (windows.length > 0 && (lightPct < code.minDaylightRatio_pct || windowUnobstructedPct < 88)) {
    const winBlockers = furniture
      .filter((f) =>
        windows.some(
          (w) =>
            f.z_cm > w.sill_cm &&
            Math.hypot(
              ((f.x0_u + f.x1_u) / 2 - (w.x0_u + w.x1_u) / 2) * tile_cm,
              ((f.y0_u + f.y1_u) / 2 - (w.y0_u + w.y1_u) / 2) * tile_cm
            ) < 130
        )
      )
      .map((f) => f.id);
    violations.push({
      code: 'WINDOW_A_BLOCKED',
      discipline: 'Fluid Dynamics',
      severity: lightPct < code.minDaylightRatio_pct ? 'critical' : 'warning',
      title: `Window Light/Airflow Blocked (${windowUnobstructedPct}% Clear, ${lightPct}% Light)`,
      detail: `Tall items block window rays below ${code.name} target (${code.minDaylightRatio_pct}% light, ${code.minVentilationRatio_pct}% vent).`,
      itemIds: winBlockers.length > 0 ? winBlockers : [furniture[0]?.id ?? 'room'],
    });
  }

  // 3. Microbiology & Hygrothermal Mold (ASHRAE 160 paper limit)
  const bookItems = furniture.filter(
    (f) => f.moistureSensitivity === 'paper_books' || f.category === 'wardrobe_books' || f.category === 'bookshelf'
  );
  let maxBookRhPct = 50.0;
  let worstBookIds: string[] = [];
  let minBookMoistureDistCm = 240;

  if (bookItems.length > 0) {
    maxBookRhPct = 0;
    for (const b of bookItems) {
      // Sample closest corner/edge to moisture sources
      const pts = [
        [b.x0_u * tile_cm, b.y0_u * tile_cm],
        [b.x1_u * tile_cm, b.y0_u * tile_cm],
        [b.x1_u * tile_cm, b.y1_u * tile_cm],
        [b.x0_u * tile_cm, b.y1_u * tile_cm],
        [((b.x0_u + b.x1_u) / 2) * tile_cm, ((b.y0_u + b.y1_u) / 2) * tile_cm],
      ];
      const itemRh = Math.max(...pts.map(([px, py]) => evaluateLocalRh(px, py, config, doors, windows)));
      if (itemRh > maxBookRhPct) maxBookRhPct = itemRh;
      if (itemRh > config.standards.paperMoldMaxRh_pct) {
        worstBookIds.push(b.id);
      }
      for (const d of doors.filter((dr) => dr.emitsMoisture)) {
        const dx = Math.max(b.x0_u * tile_cm, Math.min(((d.x0_u + d.x1_u) / 2) * tile_cm, b.x1_u * tile_cm)) - ((d.x0_u + d.x1_u) / 2) * tile_cm;
        const dy = Math.max(b.y0_u * tile_cm, Math.min(((d.y0_u + d.y1_u) / 2) * tile_cm, b.y1_u * tile_cm)) - ((d.y0_u + d.y1_u) / 2) * tile_cm;
        minBookMoistureDistCm = Math.min(minBookMoistureDistCm, r1(Math.hypot(dx, dy)));
      }
    }
    if (worstBookIds.length > 0) {
      violations.push({
        code: 'BOOK_MOLD_RISK',
        discipline: 'Microbiology & Humidity',
        severity: 'critical',
        title: `Book Mold Risk (${maxBookRhPct}% RH vs ${config.standards.paperMoldMaxRh_pct}% Limit)`,
        detail: `Humidity around paper books reaches ${maxBookRhPct}% RH, above the dry storage safety limit.`,
        itemIds: worstBookIds,
      });
    }
  }

  // 4. Bed Sleep Microclimate & Ergonomic Sightlines
  const bed = furniture.find((f) => f.category === 'sleep') ?? furniture[0];
  let bedMoistureRhPct = 58.0;
  let fanDistanceCm = 0;
  let fanAirspeedMs = 2.0;
  let effectiveCoolingC = 3.2;
  let feetFaceWardrobe = false;

  if (bed) {
    // A bed must be enterable in real life. A single sleeper needs one clear
    // long side; two sleepers (or an explicit dual-access request) need both.
    const requiredBedSides =
      config.standards.occupantCount >= 2 || config.standards.requireDualBedSideAccess ? 2 : 1;
    const sideClearanceCm =
      evalOptions?.bedSideClearanceCm ??
      Math.max(45, Math.min(60, config.standards.corridorMin_cm || 50));
    const access = bedSideAccessStatus(bed, furniture, W_u, L_u, sideClearanceCm, tile_cm);
    const clearSides = access.sides.filter((s) => s.clear).length;
    const reachableBedSides = walkability.reachableBedSides;
    if (clearSides < requiredBedSides || reachableBedSides < requiredBedSides) {
      const trappedOnly = clearSides >= requiredBedSides && reachableBedSides < requiredBedSides;
      violations.push({
        code: 'BED_SIDE_ACCESS_BLOCKED',
        discipline: 'Physical Geometry',
        severity: 'critical',
        title: trappedOnly
          ? `Bed Side Trapped From Doorway (${reachableBedSides}/${requiredBedSides} reachable)`
          : `Bed Side Access Blocked (${clearSides}/${requiredBedSides} clear)`,
        detail: trappedOnly
          ? `Local space exists beside the mattress, but furniture blocks the human walking path from the entrance door (${reachableBedSides}/${requiredBedSides} reachable).`
          : `A sleeper needs ${sideClearanceCm} cm beside the mattress. ${access.sides
              .map((s) => `${s.side === 'minus' ? 'first' : 'second'} long side: ${s.reason}`)
              .join('; ')}.`,
        itemIds: [bed.id],
      });
    }

    const bedCxCm = ((bed.x0_u + bed.x1_u) / 2) * tile_cm;
    const bedCyCm = ((bed.y0_u + bed.y1_u) / 2) * tile_cm;
    bedMoistureRhPct = evaluateLocalRh(bedCxCm, bedCyCm, config, doors, windows);

    const sleeperLimit = Math.max(70, config.standards.ambientRh_pct - 6);
    if (bedMoistureRhPct > sleeperLimit) {
      violations.push({
        code: 'DAMP_BED_ZONE',
        discipline: 'Respiratory & Sleep Science',
        severity: 'critical',
        title: `Damp Sleeper Microclimate (${bedMoistureRhPct}% RH)`,
        detail: `Mattress zone lies inside high-humidity moisture boundary (${bedMoistureRhPct}% RH) near wet wall/bathroom door.`,
        itemIds: [bed.id],
      });
    }

    if (config.standards.avoidFeetFacingWardrobe && isWallFootBlockedByWardrobe(bed, furniture)) {
      feetFaceWardrobe = true;
      violations.push({
        code: 'FEET_FACE_WARDROBE',
        discipline: 'Respiratory & Sleep Science',
        severity: 'major',
        title: 'Sleeping Feet Point Directly Toward Tall Wardrobe/Shelf',
        detail: 'Footboard sightline intersects a tall wardrobe/bookcase wall.',
        itemIds: [bed.id],
      });
    }

    if (fans.length > 0) {
      let bestDist = Infinity;
      let bestDiam = 142;
      for (const f of fans) {
        const d = Math.hypot(bedCxCm - f.x_cm, bedCyCm - f.y_cm);
        if (d < bestDist) {
          bestDist = d;
          bestDiam = f.blade_diameter_cm;
        }
      }
      fanDistanceCm = r1(bestDist);
      const bladeR = bestDiam / 2;
      const radialNorm = fanDistanceCm / Math.max(40, bladeR);
      fanAirspeedMs = r2(Math.max(0.35, 2.55 * Math.exp(-0.28 * radialNorm * radialNorm)));
      effectiveCoolingC = r2(Math.min(4.2, fanAirspeedMs * 1.67));
      if (fanAirspeedMs < 1.0) {
        violations.push({
          code: 'POOR_FAN_AIRFLOW',
          discipline: 'Thermodynamics',
          severity: 'major',
          title: `Weak Fan Airflow (${fanAirspeedMs} m/s, ${fanDistanceCm} cm from Fan)`,
          detail: `Fan breeze drops to ${fanAirspeedMs} m/s (-${effectiveCoolingC}°C cooling) over the bed.`,
          itemIds: [bed.id],
        });
      }
    } else if (acUnits.length > 0 && config.standards.avoidAcDraftOnHead) {
      // Check if bed head receives direct AC cold blast (<150cm straight out)
      const headCx =
        bed.front_dir === 'W'
          ? bed.x1_u * tile_cm
          : bed.front_dir === 'E'
            ? bed.x0_u * tile_cm
            : bedCxCm;
      const headCy =
        bed.front_dir === 'S'
          ? bed.y1_u * tile_cm
          : bed.front_dir === 'N'
            ? bed.y0_u * tile_cm
            : bedCyCm;
      for (const ac of acUnits) {
        const acCx = ((ac.x0_u + ac.x1_u) / 2) * tile_cm;
        const acCy = ((ac.y0_u + ac.y1_u) / 2) * tile_cm;
        const distAc = Math.hypot(headCx - acCx, headCy - acCy);
        if (distAc < Math.min(180, ac.throw_cm * 0.65)) {
          violations.push({
            code: 'POOR_FAN_AIRFLOW',
            discipline: 'Thermodynamics',
            severity: 'warning',
            title: `Direct Split-AC Cold Draft on Pillow (${r1(distAc)} cm)`,
            detail: 'Bed headboard lies directly inside primary split-AC throw stream.',
            itemIds: [bed.id],
          });
        }
      }
    }
  }

  // 5. Desks / Powered Items: Socket Cable Run & Glare/Shadow Optics
  const poweredItems = furniture.filter((f) => f.needsPower || f.category === 'study');
  let maxCordCm = 0;
  let deskLux = 420;

  if (poweredItems.length > 0 && sockets.length === 0) {
    violations.push({
      code: 'CABLE_HAZARD',
      discipline: 'Electrical Safety',
      severity: 'critical',
      title: 'Powered Item Without a Wall Socket',
      detail: `${poweredItems.map((p) => p.short_label).join(', ')} need power, but the room has no outlet on record.`,
      itemIds: poweredItems.map((p) => p.id),
    });
  }

  for (const p of poweredItems) {
    if (sockets.length > 0) {
      let bestSockCm = Infinity;
      for (const s of sockets) {
        const sxCm = s.x_u * tile_cm;
        const syCm = s.y_u * tile_cm;
        const dx = Math.max(p.x0_u * tile_cm, Math.min(sxCm, p.x1_u * tile_cm)) - sxCm;
        const dy = Math.max(p.y0_u * tile_cm, Math.min(syCm, p.y1_u * tile_cm)) - syCm;
        bestSockCm = Math.min(bestSockCm, Math.hypot(dx, dy));
      }
      bestSockCm = r1(bestSockCm);
      maxCordCm = Math.max(maxCordCm, bestSockCm);
      const limitCm = config.furniture.find((req) => req.id === p.id)?.maxCord_cm || 75;
      if (bestSockCm > limitCm) {
        violations.push({
          code: 'CABLE_HAZARD',
          discipline: 'Electrical Safety',
          severity: 'critical',
          title: `Cross-Room Power Cord Hazard (${bestSockCm} cm to Socket)`,
          detail: `${p.short_label} sits ${bestSockCm} cm from nearest outlet (safe direct-wall limit: ${limitCm} cm).`,
          itemIds: [p.id],
        });
      }
    }

    if (p.category === 'study' && windows.length > 0) {
      const pCx = ((p.x0_u + p.x1_u) / 2) * tile_cm;
      const pCy = ((p.y0_u + p.y1_u) / 2) * tile_cm;
      let lux = 90;
      for (const w of windows) {
        const wCx = ((w.x0_u + w.x1_u) / 2) * tile_cm;
        const wCy = ((w.y0_u + w.y1_u) / 2) * tile_cm;
        const distM = Math.max(0.35, Math.hypot(pCx - wCx, pCy - wCy) / 100);
        const shaded = furniture.some((t) => {
          if (t.id === p.id || t.z_cm <= 130) return false;
          const deskUx = (p.x0_u + p.x1_u) / 2;
          const deskUy = (p.y0_u + p.y1_u) / 2;
          return [0.15, 0.35, 0.5, 0.65, 0.85].some((f) => {
            const ux = w.x0_u + (w.x1_u - w.x0_u) * f;
            const uy = w.y0_u + (w.y1_u - w.y0_u) * f;
            return segmentIntersectsRect(ux, uy, deskUx, deskUy, t);
          });
        });
        const factor = shaded ? 0.14 : 1.0;
        lux += (config.standards.windowPeakLux * factor) / (1 + 2.6 * distM * distM);
      }
      deskLux = Math.round(lux);
      if (deskLux > 2000 || deskLux < 120) {
        violations.push({
          code: 'DESK_GLARE_OR_DARK',
          discipline: 'Optics & Daylighting',
          severity: 'major',
          title:
            deskLux > 2000
              ? `Severe Window Glare at ${p.short_label} (${deskLux.toLocaleString()} lux)`
              : `Shaded Work Surface Deficit (${deskLux} lux)`,
          detail:
            deskLux > 2000
              ? `Direct window glare (${deskLux.toLocaleString()} lux vs 300 to 500 lux reading range) causes harsh screen glare.`
              : `Tall storage blocks window light down to ${deskLux} lux (below 120 lux minimum).`,
          itemIds: [p.id],
        });
      }
    }
  }

  // Occupied / Open Floor
  const occupiedM2 = r2(
    furniture.reduce((sum, f) => sum + (f.w_cm * f.h_cm) / 10000, 0)
  );
  const openFloorM2 = r2(Math.max(0, roomAreaM2 - occupiedM2));
  const openFloorPct = roomAreaM2 > 0 ? r1((openFloorM2 / roomAreaM2) * 100) : 0;

  // Weighted composite Science Score (100 optimal, penalized cleanly by verified physics deficits)
  let score = 100;
  for (const v of violations) {
    if (v.discipline === 'Physical Geometry') score -= 45;
    else if (v.severity === 'critical') score -= 22;
    else if (v.severity === 'major') score -= 16;
    else score -= 9;
  }
  if (fans.length > 0 && fanAirspeedMs < 1.6 && !violations.some((v) => v.code === 'POOR_FAN_AIRFLOW')) {
    score -= Math.round((1.6 - fanAirspeedMs) * 8);
  }
  const scienceScore = Math.max(0, Math.min(100, Math.round(score)));

  const fanBaffled =
    fans.length > 0 &&
    bed !== undefined &&
    furniture.some(
      (t) =>
        t.id !== bed.id &&
        t.z_cm > 130 &&
        Math.hypot(
          ((t.x0_u + t.x1_u) / 2) * tile_cm - fans[0].x_cm,
          ((t.y0_u + t.y1_u) / 2) * tile_cm - fans[0].y_cm
        ) < 110
    );

  const lowStorage = furniture.find((f) => f.category === 'storage');
  const coffinRhPct = lowStorage
    ? evaluateLocalRh(
        ((lowStorage.x0_u + lowStorage.x1_u) / 2) * tile_cm,
        ((lowStorage.y0_u + lowStorage.y1_u) / 2) * tile_cm,
        config,
        doors,
        windows
      )
    : maxBookRhPct;

  // Honest measured ergonomics, replacing width-minus-mattress guesses.
  const widestPassageCm = widestClearRunCm(
    furniture,
    width_cm,
    length_cm,
    Math.max(2.5, tile_cm / 8)
  );
  const lowStorageFrontCm = lowStorage
    ? measureFrontClearanceCm(
        lowStorage,
        furniture.filter((f) => f.id !== lowStorage.id),
        W_u,
        L_u,
        tile_cm
      )
    : 0;
  const studyItem = furniture.find((f) => f.category === 'study');
  const wardrobeItems = furniture.filter(
    (f) => f.category.includes('wardrobe') || f.category === 'bookshelf'
  );
  const studyWardrobeAisleCm =
    studyItem && wardrobeItems.length > 0
      ? r1(
          Math.min(
            ...wardrobeItems.map((w) => rectDistanceCm(studyItem, w, tile_cm))
          )
        )
      : widestPassageCm;
  const fanToStudyCm =
    studyItem && fans.length > 0
      ? r1(
          Math.min(
            ...fans.map((fan) =>
              Math.hypot(
                ((studyItem.x0_u + studyItem.x1_u) / 2) * tile_cm - fan.x_cm,
                ((studyItem.y0_u + studyItem.y1_u) / 2) * tile_cm - fan.y_cm
              )
            )
          )
        )
      : 0;

  const metrics: ExperimentMetrics = {
    scienceScore,
    windowUnobstructedPct,
    ubblLightPct: lightPct,
    ubblVentPct: ventPct,
    fanDistanceCm,
    fanAirspeedMs,
    effectiveCoolingC,
    fanBaffled,
    maxBookRhPct: bookItems.length > 0 ? maxBookRhPct : bedMoistureRhPct,
    coffinRhPct,
    bedMoistureRhPct,
    deskIlluminanceLux: deskLux,
    cableDistanceCm: maxCordCm,
    feetFaceWardrobe,
    openFloorPct,
  };

  // Compatibility primary features for RoomSolutionData
  const w0 = windows[0];
  const bathDoor = doors.find((d) => d.emitsMoisture) ?? doors[1];
  const mainDoor = doors.find((d) => d.role === 'main_entrance') ?? doors[0];
  const s0 = sockets[0];
  const f0 = fans[0];

  const layout: RoomSolutionData = {
    room: {
      width_u: W_u,
      length_u: L_u,
      width_cm,
      length_cm,
      ceiling_cm,
      tile_cm,
      area_m2: roomAreaM2,
      occupied_m2: occupiedM2,
      open_floor_m2: openFloorM2,
      open_floor_pct: openFloorPct,
      origin_note: `(0, 0) at Bottom-Left corner, 1.00 unit = ${tile_cm} cm`,
      floor_finish: floorFinish,
      wall_labels: wallLabels,
    },
    fixed_features: {
      window_A: w0
        ? {
            id: 'A',
            label: w0.label,
            wall: w0.wall,
            x0_u: w0.x0_u,
            y0_u: w0.y0_u,
            x1_u: w0.x1_u,
            y1_u: w0.y1_u,
            width_u: r3(w0.width_cm / tile_cm),
            width_cm: w0.width_cm,
            sill_cm: w0.sill_cm,
            height_cm: w0.height_cm,
            area_m2: r2((w0.width_cm * w0.height_cm) / 10000),
          }
        : {
            id: 'A',
            label: 'No Window',
            wall: 'left',
            x0_u: 0,
            y0_u: 0,
            x1_u: 0,
            y1_u: 0,
            width_u: 0,
            width_cm: 0,
            sill_cm: 90,
            height_cm: 0,
            area_m2: 0,
          },
      door_B: bathDoor
        ? {
            id: 'B',
            label: bathDoor.label,
            wall: bathDoor.wall,
            x0_u: bathDoor.x0_u,
            y0_u: bathDoor.y0_u,
            x1_u: bathDoor.x1_u,
            y1_u: bathDoor.y1_u,
            width_u: bathDoor.width_u,
            width_cm: bathDoor.width_cm,
            height_cm: bathDoor.height_cm,
            status: bathDoor.swing === 'unused_closed' ? 'Closed / Moisture Wall' : 'Active Ensuite Door',
          }
        : {
            id: 'B',
            label: 'None',
            wall: 'left',
            x0_u: 0,
            y0_u: 0,
            x1_u: 0,
            y1_u: 0,
            width_u: 0,
            width_cm: 0,
            height_cm: 0,
            status: 'None',
          },
      door_C: mainDoor
        ? {
            id: 'C',
            label: mainDoor.label,
            wall: mainDoor.wall,
            hinge_u: mainDoor.hinge_u,
            latch_u: mainDoor.latch_u,
            width_u: mainDoor.width_u,
            width_cm: mainDoor.width_cm,
            height_cm: mainDoor.height_cm,
            swing: mainDoor.swing,
          }
        : {
            id: 'C',
            label: 'Entry Zone',
            wall: 'bottom',
            hinge_u: [0.15, 0],
            latch_u: [2.3, 0],
            width_u: 2.15,
            width_cm: 86,
            height_cm: 203,
            swing: 'sliding',
          },
      socket_D: s0
        ? {
            id: 'D',
            label: s0.label,
            wall: s0.wall,
            x_u: s0.x_u,
            y_u: s0.y_u,
            x_cm: s0.x_cm,
            y_cm: s0.y_cm,
          }
        : {
            id: 'D',
            label: 'No Outlet',
            wall: 'bottom',
            x_u: W_u * 0.5,
            y_u: 0,
            x_cm: width_cm * 0.5,
            y_cm: 0,
          },
      fan_E: f0
        ? {
            id: 'E',
            label: f0.label,
            x_u: f0.x_u,
            y_u: f0.y_u,
            x_cm: f0.x_cm,
            y_cm: f0.y_cm,
            blade_diameter_cm: f0.blade_diameter_cm,
          }
        : {
            id: 'E',
            label: 'No Fan',
            x_u: W_u * 0.5,
            y_u: L_u * 0.5,
            x_cm: width_cm * 0.5,
            y_cm: length_cm * 0.5,
            blade_diameter_cm: 0,
          },
      all_windows: windows,
      all_doors: doors,
      all_sockets: sockets,
      all_fans: fans,
      all_ac_units: acUnits,
      all_pillars: pillars,
    },
    furniture,
    engineering_metrics: {
      fan_to_bed_center_cm: fanDistanceCm,
      fan_to_study_table_cm: fanToStudyCm,
      delta_corridor_width_cm: widestPassageCm,
      coffin_front_clearance_cm: lowStorageFrontCm,
      study_to_wardrobe3_aisle_cm: studyWardrobeAisleCm,
      book_wardrobe_moisture_buffer_cm: minBookMoistureDistCm,
      socket_to_study_cable_cm: maxCordCm,
      ubbl_lighting_ratio_pct: lightPct,
      ubbl_ventilation_ratio_pct: ventPct,
      zero_overlaps: overlaps.length === 0,
      feet_avoid_wardrobes: !feetFaceWardrobe,
      door_c_left_swing_clear: allDoorsClear,
    },
  };

  const narrative: ScientificPillarNarrative = {
    corridorWidthCm: layout.engineering_metrics.delta_corridor_width_cm,
    moistureBufferCm: minBookMoistureDistCm,
    fanDistanceCm,
    cordDistanceCm: maxCordCm,
    lightingPct: lightPct,
    thermodynamicsParagraph1:
      fans.length > 0
        ? `Ceiling fan (${fans[0].x_cm}, ${fans[0].y_cm} cm, Ø${fans[0].blade_diameter_cm} cm) projects a downward convective cone across the mattress. Positioning the bed ${fanDistanceCm} cm off the fan axis yields ${fanAirspeedMs} m/s continuous airspeed (-${effectiveCoolingC}°C effective ASHRAE 55 cooling).`
        : `Airflow operates via natural window cross-draft and ${acUnits.length > 0 ? 'split AC thermal conditioning' : 'passive convection'} at ${config.standards.ambientTemp_c}°C ambient temperature.`,
    thermodynamicsParagraph2:
      windows.length > 0
        ? `${windows.length} window(s) yield ${lightPct}% daylight ratio and ${ventPct}% openable ventilation ratio across the ${roomAreaM2} m² floor (${code.name}: >= ${code.minDaylightRatio_pct}% light / ${code.minVentilationRatio_pct}% vent). Tall storage leaves ${windowUnobstructedPct}% of window rays unobstructed.`
        : `Room has no natural exterior windows; thermal comfort relies on mechanical ventilation and door airflow.`,
    biologyParagraph1:
      bookItems.length > 0
        ? `At ${config.standards.ambientRh_pct}% ambient humidity, ASHRAE 160 limits paper/books to <= ${config.standards.paperMoldMaxRh_pct}% RH. Isolating book storage ${minBookMoistureDistCm} cm from wet zones keeps peak local humidity at ${maxBookRhPct}% RH.`
        : `Climate model calibrated at ${config.standards.ambientRh_pct}% ambient relative humidity across ${floorFinish.replace('_', ' ')} flooring.`,
    biologyParagraph2:
      bed
        ? `Sleep zone maintains ${bedMoistureRhPct}% local RH with ${feetFaceWardrobe ? 'a tall wardrobe in the footboard sightline' : 'clear foot sightlines and breathing circulation'} around the ${bed.w_cm}×${bed.h_cm} cm mattress.`
        : `All floor zones remain clear of stagnant damp corners.`,
    ergonomicsParagraph1:
      mainDoor
        ? `${mainDoor.label} on the ${mainDoor.wall} wall (${mainDoor.width_cm} cm, ${mainDoor.swing.replace('_', ' ')}) swings freely with zero obstruction across ${openFloorPct}% open floor (${openFloorM2} m²).`
        : `Room interior maintains ${openFloorPct}% unobstructed walkable floor (${openFloorM2} m²).`,
    ergonomicsParagraph2:
      poweredItems.length > 0
        ? `Powered workstation sits ${maxCordCm} cm from the nearest wall socket (${sockets[0]?.label ?? 'wall outlet'}) with verified front clearance and ${deskLux.toLocaleString()} lux balanced task illuminance.`
        : `Every piece maintains its required front swing/drawer clearance inside the ${width_cm} × ${length_cm} cm shell.`,
  };

  return {
    evaluated: {
      id: `${group}-${rank}`,
      group,
      rank,
      title,
      summary,
      verdict: group === 'approved' ? 'APPROVED_ALTERNATE' : 'NEVER_EVER_DO',
      metrics,
      layout,
      violations,
      overlaps,
    },
    narrative,
  };
}
