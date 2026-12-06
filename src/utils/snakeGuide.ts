import { ROOM_SOLUTION, FurnitureSpec, RoomSolutionData } from './roomMath';

export interface TileFootGuide {
  footIndex: 1 | 2 | 3 | 4;
  footName: string;
  x_u: number;
  y_u: number;
  x_cm: number;
  y_cm: number;
  tileCol: number; // 1..W from Left wall to Right wall
  tileRow: number; // 1..L from Entrance wall to Back wall
  localX_cm: number; // 0..tile_cm within the tile (Left -> Right)
  localY_cm: number; // 0..tile_cm within the tile (Close -> Far)
  tileLabel: string;
  cornerBadge: string;
  cornerDetails: string;
  snakeMove: string;
  snakeDirection: 'start-then-right' | 'right' | 'forward' | 'left';
}

export interface FurnitureSnakeGuide {
  id: string;
  orderNumber: number;
  title: string;
  plainSummary: string;
  sizeText: string;
  facingTip: string;
  feet: TileFootGuide[];
}

export function pointToTilePosition(
  x_u: number,
  y_u: number,
  room: RoomSolutionData['room'] = ROOM_SOLUTION.room
): {
  tileCol: number;
  tileRow: number;
  localX_cm: number;
  localY_cm: number;
} {
  const maxCol = Math.max(1, Math.ceil(room.width_u - 1e-6));
  const maxRow = Math.max(1, Math.ceil(room.length_u - 1e-6));
  const tileCm = room.tile_cm || 40;

  const tileCol =
    x_u >= maxCol - 1e-6 ? maxCol : Math.max(1, Math.floor(x_u + 1e-6) + 1);

  const tileRow =
    y_u >= maxRow - 1e-6 ? maxRow : Math.max(1, Math.floor(y_u + 1e-6) + 1);

  const localX_cm = Math.round((x_u - (tileCol - 1)) * tileCm * 10) / 10;
  const localY_cm = Math.round((y_u - (tileRow - 1)) * tileCm * 10) / 10;

  return { tileCol, tileRow, localX_cm, localY_cm };
}

function describeCornerBadge(
  tileCol: number,
  tileRow: number,
  localX_cm: number,
  localY_cm: number,
  room: RoomSolutionData['room']
): string {
  const tileCm = room.tile_cm || 40;
  const lowCut = tileCm * 0.35;
  const highCut = tileCm * 0.65;
  const maxCol = Math.ceil(room.width_u - 1e-6);
  const maxRow = Math.ceil(room.length_u - 1e-6);

  const horiz = localX_cm <= lowCut ? 'Left' : localX_cm >= highCut ? 'Right' : 'Middle';
  const vert = localY_cm <= lowCut ? 'Close' : localY_cm >= highCut ? 'Far' : 'Middle';

  const exactCorner =
    (localX_cm === 0 || Math.abs(localX_cm - tileCm) < 0.2) &&
    (localY_cm === 0 || Math.abs(localY_cm - tileCm) < 0.2);

  if (exactCorner) {
    if (tileCol === maxCol && tileRow === maxRow) return 'Exact Far-Right Corner (Room Corner)';
    if (tileCol === maxCol && tileRow === 1) return 'Exact Close-Right Corner (Room Corner)';
    return `Exact ${vert}-${horiz} Corner`;
  }

  if (horiz === 'Middle' && vert === 'Middle') {
    return 'Near Center of Module';
  }
  if (horiz === 'Middle') {
    return localY_cm === 0
      ? 'Halfway Along Close Edge'
      : Math.abs(localY_cm - tileCm) < 0.2
        ? 'Halfway Along Far Edge'
        : `Halfway Across, ${vert} Half`;
  }
  if (vert === 'Middle') {
    return Math.abs(localX_cm - tileCm) < 0.2
      ? 'Right Wall Edge, Halfway Up'
      : localX_cm === 0
        ? 'Left Wall Edge, Halfway Up'
        : `${horiz} Side, Halfway Up`;
  }

  return `Near ${vert}-${horiz} Corner`;
}

function describeTileSpot(
  tileCol: number,
  tileRow: number,
  localX_cm: number,
  localY_cm: number,
  tileCm: number
): string {
  const mid = tileCm / 2;
  let xPart: string;
  if (localX_cm === 0) {
    xPart = tileCol === 1 ? 'touching the Left wall' : 'right on the Left edge of this module';
  } else if (Math.abs(localX_cm - tileCm) < 0.2) {
    xPart = 'touching the Right wall';
  } else if (Math.abs(localX_cm - mid) < 0.2) {
    xPart = `dead center left-to-right (${mid} cm across)`;
  } else if (localX_cm < mid) {
    xPart = `${localX_cm} cm from the Left edge`;
  } else {
    xPart = `${Math.round((tileCm - localX_cm) * 10) / 10} cm shy of the Right edge`;
  }

  let yPart: string;
  if (localY_cm === 0) {
    yPart = tileRow === 1 ? 'touching the Close wall' : 'right on the Close edge of this module';
  } else if (Math.abs(localY_cm - tileCm) < 0.2) {
    yPart = 'touching the Back wall';
  } else if (Math.abs(localY_cm - mid) < 0.2) {
    yPart = `halfway up the module (${mid} cm from Close edge)`;
  } else if (localY_cm < mid) {
    yPart = `${localY_cm} cm up from the Close edge`;
  } else {
    yPart = `${Math.round((tileCm - localY_cm) * 10) / 10} cm shy of the Far edge`;
  }

  return `Inside Module (Column ${tileCol}, Row ${tileRow}): ${xPart}, and ${yPart}.`;
}

function formatModulesAndCm(units: number, tileCm = 40): string {
  const whole = Math.floor(units + 1e-6);
  const remCm = Math.round((units - whole) * tileCm);
  if (remCm === 0) {
    return `${whole} full ${whole === 1 ? 'module' : 'modules'}`;
  }
  if (whole === 0) {
    return `${remCm} cm`;
  }
  return `${whole} full ${whole === 1 ? 'module' : 'modules'} + ${remCm} cm`;
}

const PLAIN_TITLES: Record<
  string,
  { title: string; plainSummary: string; facingTip: string }
> = {
  queen_bed: {
    title: 'Queen Bed',
    plainSummary: 'Big bed on the right side of the room, under the ceiling fan.',
    facingTip: 'Headboard touches the Right wall. Your feet point Left into open floor, never toward any wardrobe.',
  },
  wardrobe_1: {
    title: 'Wardrobe 1 (Books)',
    plainSummary: 'Tall book wardrobe tucked into the dry Far-Right corner.',
    facingTip: 'Back touches the Right wall, side touches the Back wall. Doors open toward the Left.',
  },
  wardrobe_2: {
    title: 'Wardrobe 2 (Books)',
    plainSummary: 'Second tall book wardrobe right next to Wardrobe 1.',
    facingTip: 'Back touches the Right wall, right beside Wardrobe 1 with a tiny 2 cm gap above the bed.',
  },
  wardrobe_3: {
    title: 'Wardrobe 3 (Clothes)',
    plainSummary: 'Third tall wardrobe in the Front-Right corner by the doorway wall.',
    facingTip: 'Back touches the Right wall, side touches the Entrance wall. Doors open toward the Left.',
  },
  study_table: {
    title: 'Japanese Low Study Table',
    plainSummary: 'Low wooden floor desk touching the Entrance wall right beside the power plug.',
    facingTip: 'Short end touches the Entrance wall (4 cm right of the power plug). Sit on the cushion on its Right side.',
  },
  coffin_storage: {
    title: 'Coffin Storage Cabinet (2-Door)',
    plainSummary: 'Long low horizontal cabinet along the Back wall under the window height.',
    facingTip: 'Back touches the Back wall, 12 cm away from the Left wall. Front doors open toward the doorway.',
  },
};

function plainFacingPhrase(dir: 'N' | 'S' | 'E' | 'W'): string {
  if (dir === 'W') return 'Front opens toward the Left Wall.';
  if (dir === 'E') return 'Front opens toward the Right Wall.';
  if (dir === 'S') return 'Front opens toward the Close Wall.';
  return 'Front opens toward the Back Wall.';
}

const FOOT_LABELS: Record<1 | 2 | 3 | 4, string> = {
  1: 'Foot 1 (Close-Left Foot)',
  2: 'Foot 2 (Close-Right Foot)',
  3: 'Foot 3 (Far-Right Foot)',
  4: 'Foot 4 (Far-Left Foot)',
};

function buildFootSnakeMove(
  item: FurnitureSpec,
  footIdx: 1 | 2 | 3 | 4,
  room: RoomSolutionData['room']
): {
  snakeMove: string;
  snakeDirection: TileFootGuide['snakeDirection'];
} {
  const tileCm = room.tile_cm || 40;
  if (footIdx === 1) {
    const forwardStep =
      item.y0_u <= 1e-4
        ? 'Stay right at the Close wall (0 modules Forward)'
        : `Go Straight Ahead (vertical) ${formatModulesAndCm(item.y0_u, tileCm)}`;
    const rightStep =
      item.x0_u <= 1e-4
        ? 'Stay touching the Left wall'
        : `Turn Right (horizontal) and go ${formatModulesAndCm(item.x0_u, tileCm)}`;

    return {
      snakeDirection: 'start-then-right',
      snakeMove: `Start at the Close-Left room corner, ${forwardStep}, then ${rightStep}.`,
    };
  }

  if (footIdx === 2) {
    const rightDist = formatModulesAndCm(item.w_u, tileCm);
    const wallNote =
      item.x1_u >= room.width_u - 1e-4 ? ' until you touch the Right wall' : '';
    return {
      snakeDirection: 'right',
      snakeMove: `From Foot 1, slide straight Right (horizontal) ${rightDist} (${item.w_cm} cm)${wallNote}.`,
    };
  }

  if (footIdx === 3) {
    const fwdDist = formatModulesAndCm(item.h_u, tileCm);
    const wallNote =
      item.y1_u >= room.length_u - 1e-4 ? ' until you touch the Back wall' : '';
    return {
      snakeDirection: 'forward',
      snakeMove: `From Foot 2, walk straight Forward (vertical) ${fwdDist} (${item.h_cm} cm)${wallNote}.`,
    };
  }

  const leftDist = formatModulesAndCm(item.w_u, tileCm);
  return {
    snakeDirection: 'left',
    snakeMove: `From Foot 3, slide straight Left (horizontal) ${leftDist} (${item.w_cm} cm), lining up directly ahead of Foot 1.`,
  };
}

export function buildSnakeGuide(
  furniture: FurnitureSpec[] = ROOM_SOLUTION.furniture,
  room: RoomSolutionData['room'] = ROOM_SOLUTION.room
): FurnitureSnakeGuide[] {
  const priorityOrder = [
    'queen_bed',
    'wardrobe_1',
    'wardrobe_2',
    'wardrobe_3',
    'study_table',
    'coffin_storage',
  ];

  const sorted = [...furniture].sort((a, b) => {
    const ia = priorityOrder.indexOf(a.id);
    const ib = priorityOrder.indexOf(b.id);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    const scoreCat = (f: FurnitureSpec) =>
      f.category === 'sleep' ? 0 : f.z_cm >= 140 ? 1 : f.category === 'study' ? 2 : 3;
    return scoreCat(a) - scoreCat(b);
  });

  const tileCm = room.tile_cm || 40;

  return sorted.map((item, idx) => {
    const meta = PLAIN_TITLES[item.id] ?? {
      title: item.name,
      plainSummary: `${item.short_label} placed safely with ${item.clearance_cm} cm front space.`,
      facingTip: plainFacingPhrase(item.front_dir),
    };

    const feet: TileFootGuide[] = item.corners.map((corner, cIdx) => {
      const footIndex = (cIdx + 1) as 1 | 2 | 3 | 4;
      const pos = pointToTilePosition(corner.x_u, corner.y_u, room);
      const badge = describeCornerBadge(
        pos.tileCol,
        pos.tileRow,
        pos.localX_cm,
        pos.localY_cm,
        room
      );
      const details = describeTileSpot(
        pos.tileCol,
        pos.tileRow,
        pos.localX_cm,
        pos.localY_cm,
        tileCm
      );
      const { snakeMove, snakeDirection } = buildFootSnakeMove(item, footIndex, room);

      return {
        footIndex,
        footName: FOOT_LABELS[footIndex],
        x_u: corner.x_u,
        y_u: corner.y_u,
        x_cm: corner.x_cm,
        y_cm: corner.y_cm,
        tileCol: pos.tileCol,
        tileRow: pos.tileRow,
        localX_cm: pos.localX_cm,
        localY_cm: pos.localY_cm,
        tileLabel: `Column ${pos.tileCol}, Row ${pos.tileRow}`,
        cornerBadge: badge,
        cornerDetails: details,
        snakeMove,
        snakeDirection,
      };
    });

    return {
      id: item.id,
      orderNumber: idx + 1,
      title: meta.title,
      plainSummary: meta.plainSummary,
      sizeText: `${item.w_cm} × ${item.h_cm} cm (Height ${item.z_cm} cm)`,
      facingTip: meta.facingTip,
      feet,
    };
  });
}

export const SNAKE_GUIDE: FurnitureSnakeGuide[] = buildSnakeGuide();
