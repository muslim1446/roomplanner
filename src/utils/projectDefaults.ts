import type {
  AccessibilityMode,
  BeddingStyle,
  BuildingCodeId,
  ClimatePresetId,
  CompassFacing,
  CustomRoomProjectConfig,
  DoorRoleType,
  DoorSwingType,
  FloorFinishType,
  FurnitureCategoryId,
  FurnitureRequestItem,
  MoistureSensitivity,
  OrientationLock,
  WallSide,
  WindowOpenability,
} from '../types/roomConfig';

const WALLS: WallSide[] = ['top', 'bottom', 'left', 'right'];
const BUILDING_CODES: BuildingCodeId[] = ['MY_UBBL', 'US_IRC', 'UK_BR', 'SG_BCA', 'JP_BSL', 'CUSTOM'];
const CLIMATES: ClimatePresetId[] = [
  'tropical_rainforest',
  'humid_subtropical',
  'temperate_balanced',
  'arid_dry',
  'cold_continental',
  'custom',
];
const FLOORS: FloorFinishType[] = [
  'unspecified',
  'porcelain_tile',
  'wood_plank',
  'tatami_mat',
  'polished_concrete',
];
const DOOR_SWINGS: DoorSwingType[] = [
  'inward_left',
  'inward_right',
  'outward',
  'sliding',
  'unused_closed',
];
const DOOR_ROLES: DoorRoleType[] = [
  'main_entrance',
  'bathroom_ensuite',
  'balcony_patio',
  'closet_alcove',
];
const WINDOW_OPENABILITY: WindowOpenability[] = ['casement_100', 'sliding_50', 'awning_40', 'fixed_0'];
const COMPASS: CompassFacing[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const MOISTURE: MoistureSensitivity[] = [
  'none',
  'paper_books',
  'textiles_clothes',
  'electronics',
  'sleeper_breathing',
];
const ORIENTATION: OrientationLock[] = ['any', 'horizontal_only', 'vertical_only'];
const CATEGORIES: FurnitureCategoryId[] = [
  'sleep',
  'wardrobe_books',
  'wardrobe_clothing',
  'study',
  'storage',
  'bookshelf',
  'nightstand',
  'dresser',
  'tv_console',
  'prayer_mat',
  'seating',
  'appliance',
  'custom',
];
const BEDDING: BeddingStyle[] = [
  'minecraft',
  'marvel',
  'soccer',
  'plain',
  'ikea_stripe',
  'ikea_check',
  'ikea_dots',
  'linen_minimal',
  'nordic_slate',
];
const ACCESSIBILITY: AccessibilityMode[] = ['standard', 'dyslexia_child', 'wheelchair_accessible'];

export const BLANK_ROOM_ID = 'user-room-draft';

export const FLOOR_FINISH_LABELS: Record<FloorFinishType, string> = {
  unspecified: 'Not chosen yet',
  porcelain_tile: 'Porcelain tile',
  wood_plank: 'Wood plank',
  tatami_mat: 'Tatami mat',
  polished_concrete: 'Polished concrete',
};

export function floorModuleLabel(floor: FloorFinishType): string {
  if (floor === 'wood_plank') return 'Plank width';
  if (floor === 'tatami_mat') return 'Mat module';
  if (floor === 'polished_concrete') return 'Planning-grid interval';
  if (floor === 'porcelain_tile') return 'Tile size';
  return 'Floor module';
}

export function floorGridLabel(floor: FloorFinishType): string {
  if (floor === 'wood_plank') return 'Plank spacing';
  if (floor === 'tatami_mat') return 'Mat grid';
  if (floor === 'polished_concrete') return 'Planning grid';
  if (floor === 'porcelain_tile') return 'Tile grid';
  return 'Floor grid';
}

export function createBlankRoomConfig(): CustomRoomProjectConfig {
  return {
    id: BLANK_ROOM_ID,
    templateName: '',
    isPreservedTemplate: false,
    room: {
      width_cm: 0,
      length_cm: 0,
      ceiling_cm: 0,
      floorFinish: 'unspecified',
      tile_cm: 0,
      wallLabels: {
        top: 'Top wall',
        bottom: 'Bottom wall',
        left: 'Left wall',
        right: 'Right wall',
      },
      exteriorWetWalls: {
        top: false,
        bottom: false,
        left: false,
        right: false,
      },
    },
    standards: {
      codeStandard: 'CUSTOM',
      climatePreset: 'custom',
      ambientTemp_c: 0,
      ambientRh_pct: 0,
      windowPeakLux: 0,
      paperMoldMaxRh_pct: 65,
      corridorMin_cm: 0,
      accessibilityMode: 'standard',
      occupantCount: 0,
      requireDualBedSideAccess: false,
      avoidFeetFacingWardrobe: true,
      avoidFeetFacingDoor: true,
      avoidAcDraftOnHead: true,
      preserveQiblaPrayerZone: false,
    },
    doors: [],
    windows: [],
    sockets: [],
    fans: [],
    acUnits: [],
    pillars: [],
    furniture: [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asNumber(value: unknown, fallback = 0, min = -1e9, max = 1e9): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function asInt(value: unknown, fallback = 0, min = 0, max = 100): number {
  return Math.round(asNumber(value, fallback, min, max));
}

function asBool(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asEnum<T extends string>(value: unknown, options: T[], fallback: T): T {
  return typeof value === 'string' && (options as string[]).includes(value) ? (value as T) : fallback;
}

function asOptionalEnum<T extends string>(value: unknown, options: T[]): T | undefined {
  return typeof value === 'string' && (options as string[]).includes(value) ? (value as T) : undefined;
}

function cleanId(value: unknown, fallback: string): string {
  const text = asString(value).trim();
  return text.length > 0 ? text : fallback;
}

function uniqueId(base: string, used: Set<string>): string {
  const safe = base.replace(/\s+/g, '-');
  let id = safe;
  let n = 2;
  while (used.has(id)) {
    id = `${safe}-${n}`;
    n += 1;
  }
  used.add(id);
  return id;
}

function sanitizeDoor(value: unknown, index: number, used: Set<string>): CustomRoomProjectConfig['doors'][number] {
  const raw = isRecord(value) ? value : {};
  return {
    id: uniqueId(cleanId(raw.id, `door_${index + 1}`), used),
    label: asString(raw.label, `Door ${index + 1}`),
    wall: asEnum(raw.wall, WALLS, 'bottom'),
    offset_cm: asNumber(raw.offset_cm, 0, 0, 5000),
    width_cm: asNumber(raw.width_cm, 0, 0, 500),
    height_cm: asNumber(raw.height_cm, 0, 0, 400),
    swing: asEnum(raw.swing, DOOR_SWINGS, 'inward_left'),
    role: asEnum(raw.role, DOOR_ROLES, 'main_entrance'),
    emitsMoisture: asBool(raw.emitsMoisture, false),
  };
}

function sanitizeWindow(value: unknown, index: number, used: Set<string>): CustomRoomProjectConfig['windows'][number] {
  const raw = isRecord(value) ? value : {};
  return {
    id: uniqueId(cleanId(raw.id, `window_${index + 1}`), used),
    label: asString(raw.label, `Window ${index + 1}`),
    wall: asEnum(raw.wall, WALLS, 'top'),
    offset_cm: asNumber(raw.offset_cm, 0, 0, 5000),
    width_cm: asNumber(raw.width_cm, 0, 0, 1000),
    sill_cm: asNumber(raw.sill_cm, 0, 0, 400),
    sillKnown: asBool(raw.sillKnown, true),
    height_cm: asNumber(raw.height_cm, 0, 0, 400),
    openability: asEnum(raw.openability, WINDOW_OPENABILITY, 'casement_100'),
    compassFacing: asEnum(raw.compassFacing, COMPASS, 'N'),
    hasRainExposure: asBool(raw.hasRainExposure, false),
  };
}

function sanitizeSocket(value: unknown, index: number, used: Set<string>): CustomRoomProjectConfig['sockets'][number] {
  const raw = isRecord(value) ? value : {};
  return {
    id: uniqueId(cleanId(raw.id, `socket_${index + 1}`), used),
    label: asString(raw.label, `Socket ${index + 1}`),
    wall: asEnum(raw.wall, WALLS, 'bottom'),
    offset_cm: asNumber(raw.offset_cm, 0, 0, 5000),
    height_cm: asNumber(raw.height_cm, 0, 0, 400),
  };
}

function sanitizeFan(value: unknown, index: number, used: Set<string>): CustomRoomProjectConfig['fans'][number] {
  const raw = isRecord(value) ? value : {};
  return {
    id: uniqueId(cleanId(raw.id, `fan_${index + 1}`), used),
    label: asString(raw.label, `Fan ${index + 1}`),
    x_cm: asNumber(raw.x_cm, 0, 0, 5000),
    y_cm: asNumber(raw.y_cm, 0, 0, 5000),
    blade_diameter_cm: asNumber(raw.blade_diameter_cm, 0, 0, 500),
    mount_drop_cm: asNumber(raw.mount_drop_cm, 0, 0, 400),
  };
}

function sanitizeAc(value: unknown, index: number, used: Set<string>): CustomRoomProjectConfig['acUnits'][number] {
  const raw = isRecord(value) ? value : {};
  return {
    id: uniqueId(cleanId(raw.id, `ac_${index + 1}`), used),
    label: asString(raw.label, `Split AC ${index + 1}`),
    wall: asEnum(raw.wall, WALLS, 'top'),
    offset_cm: asNumber(raw.offset_cm, 0, 0, 5000),
    width_cm: asNumber(raw.width_cm, 0, 0, 500),
    throw_cm: asNumber(raw.throw_cm, 0, 0, 1500),
  };
}

function sanitizePillar(value: unknown, index: number, used: Set<string>): CustomRoomProjectConfig['pillars'][number] {
  const raw = isRecord(value) ? value : {};
  return {
    id: uniqueId(cleanId(raw.id, `pillar_${index + 1}`), used),
    label: asString(raw.label, `Column ${index + 1}`),
    x_cm: asNumber(raw.x_cm, 0, 0, 5000),
    y_cm: asNumber(raw.y_cm, 0, 0, 5000),
    width_cm: asNumber(raw.width_cm, 0, 0, 1000),
    length_cm: asNumber(raw.length_cm, 0, 0, 1000),
  };
}

function sanitizeFurniture(
  value: unknown,
  index: number,
  used: Set<string>
): FurnitureRequestItem {
  const raw = isRecord(value) ? value : {};
  const name = asString(raw.name, '').trim();
  const short = asString(raw.short_label, '').trim() || name || `Item ${index + 1}`;
  return {
    id: uniqueId(cleanId(raw.id, `furniture_${index + 1}`), used),
    name,
    short_label: short,
    category: asEnum(raw.category, CATEGORIES, 'custom'),
    width_cm: asNumber(raw.width_cm, 0, 0, 1500),
    length_cm: asNumber(raw.length_cm, 0, 0, 1500),
    height_cm: asNumber(raw.height_cm, 0, 0, 500),
    clearance_cm: asNumber(raw.clearance_cm, 0, 0, 600),
    clearanceKnown: asBool(raw.clearanceKnown, true),
    moistureSensitivity: asEnum(raw.moistureSensitivity, MOISTURE, 'none'),
    orientationLock: asEnum(raw.orientationLock, ORIENTATION, 'any'),
    needsPower: asBool(raw.needsPower, false),
    maxCord_cm: asNumber(raw.maxCord_cm, 0, 0, 3000),
    needsDaylight: asBool(raw.needsDaylight, false),
    avoidDirectGlare: asBool(raw.avoidDirectGlare, false),
    mustTouchWall: asBool(raw.mustTouchWall, false),
    preferredWall: asOptionalEnum(raw.preferredWall, WALLS),
    avoidWetWall: asBool(raw.avoidWetWall, false),
    fitUnderWindowSill: asBool(raw.fitUnderWindowSill, false),
    beddingStyle: asOptionalEnum(raw.beddingStyle, BEDDING),
    bedStandardKey: typeof raw.bedStandardKey === 'string' ? raw.bedStandardKey : undefined,
    notes: asString(raw.notes, ''),
  };
}

/**
 * Defensive storage boundary. Anything can be in localStorage after a schema
 * change, a manual edit, or a corrupt write; this function never throws and
 * always returns a complete, internally consistent project.
 */
export function sanitizeProjectConfig(value: unknown): CustomRoomProjectConfig {
  const blank = createBlankRoomConfig();
  if (!isRecord(value)) return blank;

  const roomRaw = isRecord(value.room) ? value.room : {};
  const wallLabelsRaw = isRecord(roomRaw.wallLabels) ? roomRaw.wallLabels : {};
  const wetRaw = isRecord(roomRaw.exteriorWetWalls) ? roomRaw.exteriorWetWalls : {};
  const standardsRaw = isRecord(value.standards) ? value.standards : {};

  const floorFinish = asEnum(roomRaw.floorFinish, FLOORS, 'unspecified');
  const usedDoorIds = new Set<string>();
  const usedWindowIds = new Set<string>();
  const usedSocketIds = new Set<string>();
  const usedFanIds = new Set<string>();
  const usedAcIds = new Set<string>();
  const usedPillarIds = new Set<string>();
  const usedFurnitureIds = new Set<string>();

  return {
    id: cleanId(value.id, blank.id),
    templateName: asString(value.templateName, '').trim(),
    isPreservedTemplate: asBool(value.isPreservedTemplate, false),
    room: {
      width_cm: asNumber(roomRaw.width_cm, 0, 0, 5000),
      length_cm: asNumber(roomRaw.length_cm, 0, 0, 5000),
      ceiling_cm: asNumber(roomRaw.ceiling_cm, 0, 0, 1000),
      floorFinish,
      tile_cm: asNumber(roomRaw.tile_cm, 0, 0, 500),
      wallLabels: {
        top: asString(wallLabelsRaw.top, blank.room.wallLabels.top),
        bottom: asString(wallLabelsRaw.bottom, blank.room.wallLabels.bottom),
        left: asString(wallLabelsRaw.left, blank.room.wallLabels.left),
        right: asString(wallLabelsRaw.right, blank.room.wallLabels.right),
      },
      exteriorWetWalls: {
        top: asBool(wetRaw.top, false),
        bottom: asBool(wetRaw.bottom, false),
        left: asBool(wetRaw.left, false),
        right: asBool(wetRaw.right, false),
      },
    },
    standards: {
      codeStandard: asEnum(standardsRaw.codeStandard, BUILDING_CODES, 'CUSTOM'),
      climatePreset: asEnum(standardsRaw.climatePreset, CLIMATES, 'custom'),
      ambientTemp_c: asNumber(standardsRaw.ambientTemp_c, 0, 0, 70),
      ambientRh_pct: asNumber(standardsRaw.ambientRh_pct, 0, 0, 100),
      windowPeakLux: asNumber(standardsRaw.windowPeakLux, 0, 0, 30000),
      paperMoldMaxRh_pct: asNumber(standardsRaw.paperMoldMaxRh_pct, 65, 30, 90),
      corridorMin_cm: asNumber(standardsRaw.corridorMin_cm, 0, 0, 250),
      accessibilityMode: asEnum(standardsRaw.accessibilityMode, ACCESSIBILITY, 'standard'),
      occupantCount: asInt(standardsRaw.occupantCount, 0, 0, 2) as 0 | 1 | 2,
      requireDualBedSideAccess: asBool(standardsRaw.requireDualBedSideAccess, false),
      avoidFeetFacingWardrobe: asBool(standardsRaw.avoidFeetFacingWardrobe, true),
      avoidFeetFacingDoor: asBool(standardsRaw.avoidFeetFacingDoor, true),
      avoidAcDraftOnHead: asBool(standardsRaw.avoidAcDraftOnHead, true),
      preserveQiblaPrayerZone: asBool(standardsRaw.preserveQiblaPrayerZone, false),
    },
    doors: Array.isArray(value.doors)
      ? value.doors.map((item, idx) => sanitizeDoor(item, idx, usedDoorIds))
      : [],
    windows: Array.isArray(value.windows)
      ? value.windows.map((item, idx) => sanitizeWindow(item, idx, usedWindowIds))
      : [],
    sockets: Array.isArray(value.sockets)
      ? value.sockets.map((item, idx) => sanitizeSocket(item, idx, usedSocketIds))
      : [],
    fans: Array.isArray(value.fans)
      ? value.fans.map((item, idx) => sanitizeFan(item, idx, usedFanIds))
      : [],
    acUnits: Array.isArray(value.acUnits)
      ? value.acUnits.map((item, idx) => sanitizeAc(item, idx, usedAcIds))
      : [],
    pillars: Array.isArray(value.pillars)
      ? value.pillars.map((item, idx) => sanitizePillar(item, idx, usedPillarIds))
      : [],
    furniture: Array.isArray(value.furniture)
      ? value.furniture.map((item, idx) => sanitizeFurniture(item, idx, usedFurnitureIds))
      : [],
  };
}

export interface RoomReadiness {
  ready: boolean;
  blockers: string[];
}

/** Human-readable blockers used by the guided form before it asks the solver to run. */
export function getRoomReadiness(config: CustomRoomProjectConfig): RoomReadiness {
  const blockers: string[] = [];
  const { width_cm, length_cm, ceiling_cm, tile_cm, floorFinish } = config.room;

  if (width_cm < 120) blockers.push('Add the room width (at least 120 cm).');
  if (length_cm < 120) blockers.push('Add the room length (at least 120 cm).');
  if (ceiling_cm < 200) blockers.push('Add the ceiling height (at least 200 cm).');
  if (floorFinish === 'unspecified') blockers.push('Choose the floor finish.');
  if (tile_cm <= 0) blockers.push(`Add the ${floorModuleLabel(floorFinish).toLowerCase()}.`);
  if (config.standards.occupantCount < 1) blockers.push('Tell us how many people sleep in the room.');
  if (config.standards.corridorMin_cm < 45) blockers.push('Choose the minimum clear walkway width.');
  if (config.standards.ambientRh_pct <= 0) blockers.push('Set the typical outdoor humidity (or choose a climate).');
  if (config.furniture.length === 0) blockers.push('Add at least one piece of furniture.');

  for (const item of config.furniture) {
    if (!item.name.trim()) blockers.push('Give every furniture piece a name.');
    if (item.width_cm <= 0 || item.length_cm <= 0 || item.height_cm <= 0) {
      blockers.push(`Complete width, depth, and height for ${item.name || item.short_label}.`);
    }
    if (item.clearance_cm < 0) blockers.push(`Front clearance cannot be negative for ${item.name}.`);
  }

  for (const door of config.doors) {
    if (door.width_cm <= 0 || door.height_cm <= 0) {
      blockers.push(`Complete width and height for ${door.label || 'the door'}.`);
    }
  }
  for (const win of config.windows) {
    if (win.width_cm <= 0 || win.height_cm <= 0) {
      blockers.push(`Complete width and height for ${win.label || 'the window'}.`);
    }
  }

  return { ready: blockers.length === 0, blockers: Array.from(new Set(blockers)) };
}
