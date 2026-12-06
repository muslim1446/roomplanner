export type WallSide = 'bottom' | 'top' | 'left' | 'right';

export type BuildingCodeId =
  | 'MY_UBBL'
  | 'US_IRC'
  | 'UK_BR'
  | 'SG_BCA'
  | 'JP_BSL'
  | 'CUSTOM';

export type ClimatePresetId =
  | 'tropical_rainforest'
  | 'humid_subtropical'
  | 'temperate_balanced'
  | 'arid_dry'
  | 'cold_continental'
  | 'custom';

export type FloorFinishType =
  | 'unspecified'
  | 'porcelain_tile'
  | 'wood_plank'
  | 'tatami_mat'
  | 'polished_concrete';

export type DoorSwingType =
  | 'inward_left'
  | 'inward_right'
  | 'outward'
  | 'sliding'
  | 'unused_closed';

export type DoorRoleType =
  | 'main_entrance'
  | 'bathroom_ensuite'
  | 'balcony_patio'
  | 'closet_alcove';

export type WindowOpenability = 'casement_100' | 'sliding_50' | 'awning_40' | 'fixed_0';

export type CompassFacing = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export type MoistureSensitivity =
  | 'none'
  | 'paper_books'
  | 'textiles_clothes'
  | 'electronics'
  | 'sleeper_breathing';

export type OrientationLock = 'any' | 'horizontal_only' | 'vertical_only';

export type FurnitureCategoryId =
  | 'sleep'
  | 'wardrobe_books'
  | 'wardrobe_clothing'
  | 'study'
  | 'storage'
  | 'bookshelf'
  | 'nightstand'
  | 'dresser'
  | 'tv_console'
  | 'prayer_mat'
  | 'seating'
  | 'appliance'
  | 'custom';

export type BeddingStyle =
  | 'minecraft'
  | 'marvel'
  | 'soccer'
  | 'plain'
  | 'ikea_stripe'
  | 'ikea_check'
  | 'ikea_dots'
  | 'linen_minimal'
  | 'nordic_slate';

export type AccessibilityMode = 'standard' | 'dyslexia_child' | 'wheelchair_accessible';

export interface DoorSpecInput {
  id: string;
  label: string;
  wall: WallSide;
  /** Offset in cm measured from the wall's origin corner (x=0 for top/bottom, y=0 for left/right) */
  offset_cm: number;
  width_cm: number;
  height_cm: number;
  swing: DoorSwingType;
  role: DoorRoleType;
  emitsMoisture: boolean;
}

export interface WindowSpecInput {
  id: string;
  label: string;
  wall: WallSide;
  offset_cm: number;
  width_cm: number;
  sill_cm: number;
  /** False only while a newly added window's sill has never been answered. 0 is a real sill. */
  sillKnown?: boolean;
  height_cm: number;
  openability: WindowOpenability;
  compassFacing: CompassFacing;
  hasRainExposure: boolean;
}

export interface SocketSpecInput {
  id: string;
  label: string;
  wall: WallSide;
  offset_cm: number;
  height_cm: number;
}

export interface CeilingFanSpecInput {
  id: string;
  label: string;
  x_cm: number;
  y_cm: number;
  blade_diameter_cm: number;
  mount_drop_cm: number;
}

export interface SplitAcSpecInput {
  id: string;
  label: string;
  wall: WallSide;
  offset_cm: number;
  width_cm: number;
  /** Maximum cold jet throw distance in cm */
  throw_cm: number;
}

export interface PillarObstacleInput {
  id: string;
  label: string;
  x_cm: number;
  y_cm: number;
  width_cm: number;
  length_cm: number;
}

export interface FurnitureRequestItem {
  id: string;
  name: string;
  short_label: string;
  category: FurnitureCategoryId;
  /** Canonical width along local X axis when front faces South/North, or short side */
  width_cm: number;
  /** Canonical length along local Y axis */
  length_cm: number;
  height_cm: number;
  clearance_cm: number;
  /** False only while a newly added piece's front clearance has never been answered. 0 is real. */
  clearanceKnown?: boolean;
  moistureSensitivity: MoistureSensitivity;
  orientationLock: OrientationLock;
  needsPower: boolean;
  maxCord_cm: number;
  needsDaylight: boolean;
  avoidDirectGlare: boolean;
  mustTouchWall: boolean;
  /** Optional wall the piece should sit against. The solver falls back if impossible. */
  preferredWall?: WallSide;
  avoidWetWall: boolean;
  fitUnderWindowSill: boolean;
  /** Optional bedding pattern if category === 'sleep' */
  beddingStyle?: BeddingStyle;
  /** Optional standard bed size code if selected from Universal Bed Database */
  bedStandardKey?: string;
  /** Optional seating label note */
  notes?: string;
}

export interface CustomRoomProjectConfig {
  id: string;
  templateName: string;
  isPreservedTemplate: boolean;
  room: {
    width_cm: number;
    length_cm: number;
    ceiling_cm: number;
    floorFinish: FloorFinishType;
    tile_cm: number;
    wallLabels: {
      top: string;
      bottom: string;
      left: string;
      right: string;
    };
    exteriorWetWalls: Record<WallSide, boolean>;
  };
  standards: {
    codeStandard: BuildingCodeId;
    climatePreset: ClimatePresetId;
    ambientTemp_c: number;
    ambientRh_pct: number;
    windowPeakLux: number;
    paperMoldMaxRh_pct: number;
    corridorMin_cm: number;
    accessibilityMode: AccessibilityMode;
    occupantCount: 0 | 1 | 2;
    requireDualBedSideAccess: boolean;
    avoidFeetFacingWardrobe: boolean;
    avoidFeetFacingDoor: boolean;
    avoidAcDraftOnHead: boolean;
    preserveQiblaPrayerZone: boolean;
  };
  doors: DoorSpecInput[];
  windows: WindowSpecInput[];
  sockets: SocketSpecInput[];
  fans: CeilingFanSpecInput[];
  acUnits: SplitAcSpecInput[];
  pillars: PillarObstacleInput[];
  furniture: FurnitureRequestItem[];
}
