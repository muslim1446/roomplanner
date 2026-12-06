import React from 'react';
import {
  ROOM_SOLUTION,
  RoomSolutionData,
  FurnitureSpec,
  UniversalWallDoor,
  UniversalWallSocket,
  UniversalWallWindow,
  rectsOverlap,
  minDistanceToPoint,
} from '../utils/roomMath';
import type { OverlapPair } from '../utils/arrangementUniverse';

interface CartesianCoordinateMapProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  selectedId: string | null;
  onSelectItem: (id: string | null) => void;
  showClearances: boolean;
  showAirflow: boolean;
  showMoistureDaylight: boolean;
  unitMode: 'units' | 'cm' | 'both';
  compact?: boolean;
  layoutData?: RoomSolutionData;
  overlaps?: OverlapPair[];
  legendStatusNote?: string;
}

const PAD_LEFT = 120;
const PAD_RIGHT = 100;
const PAD_TOP = 100;
const PAD_BOTTOM = 120;

const CATEGORY_STYLES: Record<
  string,
  { fill: string; stroke: string; labelColor: string; cornerColor: string }
> = {
  sleep: {
    fill: 'rgba(29, 78, 216, 0.12)',
    stroke: '#1D4ED8',
    labelColor: '#1E40AF',
    cornerColor: '#1E3A8A',
  },
  wardrobe_books: {
    fill: 'rgba(180, 83, 9, 0.13)',
    stroke: '#B45309',
    labelColor: '#92400E',
    cornerColor: '#78350F',
  },
  bookshelf: {
    fill: 'rgba(180, 83, 9, 0.13)',
    stroke: '#B45309',
    labelColor: '#92400E',
    cornerColor: '#78350F',
  },
  wardrobe_clothing: {
    fill: 'rgba(71, 85, 105, 0.14)',
    stroke: '#475569',
    labelColor: '#334155',
    cornerColor: '#1E293B',
  },
  study: {
    fill: 'rgba(2, 132, 199, 0.14)',
    stroke: '#0284C7',
    labelColor: '#0369A1',
    cornerColor: '#075985',
  },
  storage: {
    fill: 'rgba(109, 40, 217, 0.11)',
    stroke: '#6D28D9',
    labelColor: '#5B21B6',
    cornerColor: '#4C1D95',
  },
  dresser: {
    fill: 'rgba(109, 40, 217, 0.11)',
    stroke: '#6D28D9',
    labelColor: '#5B21B6',
    cornerColor: '#4C1D95',
  },
  nightstand: {
    fill: 'rgba(30, 64, 175, 0.12)',
    stroke: '#1E40AF',
    labelColor: '#1E3A8A',
    cornerColor: '#172554',
  },
  prayer_mat: {
    fill: 'rgba(30, 58, 138, 0.12)',
    stroke: '#1E3A8A',
    labelColor: '#1E3A8A',
    cornerColor: '#172554',
  },
};

function fmtPt(x_u: number, y_u: number, mode: 'units' | 'cm' | 'both', tileCm: number): string {
  const xStr = Number.isInteger(x_u) ? `${x_u}` : x_u.toFixed(2).replace(/0$/, '');
  const yStr = Number.isInteger(y_u) ? `${y_u}` : y_u.toFixed(2).replace(/0$/, '');
  if (mode === 'cm') return `(${Math.round(x_u * tileCm)},${Math.round(y_u * tileCm)})`;
  if (mode === 'both') return `(${xStr},${yStr}) [${Math.round(x_u * tileCm)}×${Math.round(y_u * tileCm)}cm]`;
  return `(${xStr}, ${yStr})`;
}

export const CartesianCoordinateMap: React.FC<CartesianCoordinateMapProps> = ({
  svgRef,
  selectedId,
  onSelectItem,
  showClearances,
  showAirflow,
  showMoistureDaylight,
  unitMode,
  compact = false,
  layoutData = ROOM_SOLUTION,
  overlaps = [],
  legendStatusNote,
}) => {
  const uid = React.useId().replace(/:/g, '');
  const arrowBlueId = `arrow-blue-${uid}`;
  const arrowAmberId = `arrow-amber-${uid}`;
  const subgridId = `subgrid-${uid}`;

  const { fixed_features, furniture, room } = layoutData;
  const W_u = room.width_u || 7;
  const L_u = room.length_u || 10;
  const tileCm = room.tile_cm || 40;
  const SCALE = Math.round(700 / Math.max(W_u, 1));
  const ROOM_W_SVG = W_u * SCALE;
  const ROOM_L_SVG = L_u * SCALE;
  const VIEW_W = PAD_LEFT + ROOM_W_SVG + PAD_RIGHT;
  const VIEW_H = PAD_TOP + ROOM_L_SVG + PAD_BOTTOM;

  const sx = (x_u: number) => PAD_LEFT + x_u * SCALE;
  const sy = (y_u: number) => PAD_TOP + (L_u - y_u) * SCALE;

  const windows: UniversalWallWindow[] = fixed_features.all_windows ?? [
    {
      id: 'A',
      label: fixed_features.window_A.label,
      wall: 'left',
      x0_u: fixed_features.window_A.x0_u,
      y0_u: fixed_features.window_A.y0_u,
      x1_u: fixed_features.window_A.x1_u,
      y1_u: fixed_features.window_A.y1_u,
      width_cm: fixed_features.window_A.width_cm,
      sill_cm: fixed_features.window_A.sill_cm,
      height_cm: fixed_features.window_A.height_cm,
      openable_factor: 0.5,
      compassFacing: 'W',
      hasRainExposure: true,
    },
  ];

  const doors: UniversalWallDoor[] = fixed_features.all_doors ?? [
    {
      id: 'door_B',
      label: fixed_features.door_B.label,
      wall: 'left',
      x0_u: fixed_features.door_B.x0_u,
      y0_u: fixed_features.door_B.y0_u,
      x1_u: fixed_features.door_B.x1_u,
      y1_u: fixed_features.door_B.y1_u,
      hinge_u: [fixed_features.door_B.x0_u, fixed_features.door_B.y0_u],
      latch_u: [fixed_features.door_B.x1_u, fixed_features.door_B.y1_u],
      width_u: fixed_features.door_B.width_u,
      width_cm: fixed_features.door_B.width_cm,
      height_cm: fixed_features.door_B.height_cm,
      swing: 'unused_closed',
      role: 'bathroom_ensuite',
      emitsMoisture: true,
    },
    {
      id: 'door_C',
      label: fixed_features.door_C.label,
      wall: 'bottom',
      x0_u: fixed_features.door_C.hinge_u[0],
      y0_u: fixed_features.door_C.hinge_u[1],
      x1_u: fixed_features.door_C.latch_u[0],
      y1_u: fixed_features.door_C.latch_u[1],
      hinge_u: fixed_features.door_C.hinge_u,
      latch_u: fixed_features.door_C.latch_u,
      width_u: fixed_features.door_C.width_u,
      width_cm: fixed_features.door_C.width_cm,
      height_cm: fixed_features.door_C.height_cm,
      swing: 'inward_left',
      role: 'main_entrance',
      emitsMoisture: false,
    },
  ];

  const sockets: UniversalWallSocket[] = fixed_features.all_sockets ?? [
    {
      id: 'socket_D',
      label: fixed_features.socket_D.label,
      wall: 'bottom',
      x_u: fixed_features.socket_D.x_u,
      y_u: fixed_features.socket_D.y_u,
      x_cm: fixed_features.socket_D.x_cm,
      y_cm: fixed_features.socket_D.y_cm,
    },
  ];

  const fans =
    fixed_features.all_fans ??
    (fixed_features.fan_E.blade_diameter_cm > 0
      ? [
          {
            id: 'fan_E',
            label: fixed_features.fan_E.label,
            x_u: fixed_features.fan_E.x_u,
            y_u: fixed_features.fan_E.y_u,
            x_cm: fixed_features.fan_E.x_cm,
            y_cm: fixed_features.fan_E.y_cm,
            blade_diameter_cm: fixed_features.fan_E.blade_diameter_cm,
          },
        ]
      : []);

  const acUnits = fixed_features.all_ac_units ?? [];
  const pillars = fixed_features.all_pillars ?? [];

  const getDynamicClearanceBoxLocal = (item: FurnitureSpec) => {
    const d = item.clearance_cm / tileCm;
    if (item.front_dir === 'W') return { x0_u: item.x0_u - d, y0_u: item.y0_u, x1_u: item.x0_u, y1_u: item.y1_u };
    if (item.front_dir === 'E') return { x0_u: item.x1_u, y0_u: item.y0_u, x1_u: item.x1_u + d, y1_u: item.y1_u };
    if (item.front_dir === 'S') return { x0_u: item.x0_u, y0_u: item.y0_u - d, x1_u: item.x1_u, y1_u: item.y0_u };
    return { x0_u: item.x0_u, y0_u: item.y1_u, x1_u: item.x1_u, y1_u: item.y1_u + d };
  };

  const crossDraftObstructed =
    overlaps.length > 0 ||
    doors.some(
      (d) =>
        (d.swing === 'inward_left' || d.swing === 'inward_right') &&
        furniture.some((f) => minDistanceToPoint(f, d.hinge_u[0], d.hinge_u[1]) < d.width_u - 1e-4)
    ) ||
    windows.some((w) =>
      furniture.some(
        (f) =>
          f.z_cm > w.sill_cm &&
          Math.hypot(
            (f.x0_u + f.x1_u) / 2 - (w.x0_u + w.x1_u) / 2,
            (f.y0_u + f.y1_u) / 2 - (w.y0_u + w.y1_u) / 2
          ) < 1.6
      )
    );

  const renderCornerCallouts = (item: FurnitureSpec, color: string, isSelected: boolean) => {
    const isNarrow = item.w_u < 1.3;
    const isTall = item.z_cm >= 140;
    const fontSize = isTall || isNarrow ? (isSelected ? 9 : 8) : isSelected ? 10.5 : 9;

    return item.corners.map((c, idx) => {
      const cx = sx(c.x_u);
      const cy = sy(c.y_u);
      const isLeft = idx === 0 || idx === 3;
      const isBottom = idx === 0 || idx === 1;

      let dx = isLeft ? 5 : -5;
      let anchor: 'start' | 'end' = isLeft ? 'start' : 'end';
      if (isNarrow && !isLeft && item.x1_u < W_u - 0.6) {
        dx = 6;
        anchor = 'start';
      }
      const dy = isBottom ? -5 : 11;
      const tag = `F${idx + 1}${fmtPt(c.x_u, c.y_u, unitMode === 'both' ? 'units' : unitMode, tileCm)}`;
      return (
        <g key={`${item.id}-c${idx}`}>
          <circle
            cx={cx}
            cy={cy}
            r={isSelected ? 4.5 : 3.2}
            fill={color}
            stroke="#FFFFFF"
            strokeWidth={1.1}
          />
          <text
            x={cx + dx}
            y={cy + dy}
            textAnchor={anchor}
            fontSize={fontSize}
            fontFamily="Plus Jakarta Sans, sans-serif"
            fontWeight={isSelected ? 600 : 500}
            fill={color}
          >
            {tag}
          </text>
        </g>
      );
    });
  };

  const labels = room.wall_labels ?? {
    top: 'CHARLIE WALL',
    bottom: 'ALPHA WALL (ENTRANCE)',
    left: 'DELTA WALL',
    right: 'BETA WALL',
  };

  const colsCount = Math.floor(W_u + 1e-6);
  const rowsCount = Math.floor(L_u + 1e-6);

  return (
    <div className="flex w-full items-center justify-center bg-white p-3 sm:p-5">
      <svg
        ref={svgRef}
        data-testid="cartesian-coordinate-svg"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className={`${compact ? 'max-h-[580px]' : 'max-h-[760px]'} w-auto max-w-full select-none`}
        role="img"
        aria-label={`Scaled 2D Cartesian Coordinate Map of the ${room.width_cm} by ${room.length_cm} cm room`}
      >
        <defs>
          <marker
            id={arrowBlueId}
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#0284C7" />
          </marker>
          <marker
            id={arrowAmberId}
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#D97706" />
          </marker>
          <pattern id={subgridId} width={SCALE / 4} height={SCALE / 4} patternUnits="userSpaceOnUse">
            <path d={`M ${SCALE / 4} 0 L 0 0 0 ${SCALE / 4}`} fill="none" stroke="#F1F5F9" strokeWidth="0.8" />
          </pattern>
        </defs>

        <rect x={0} y={0} width={VIEW_W} height={VIEW_H} fill="#FFFFFF" />
        <rect x={PAD_LEFT} y={PAD_TOP} width={ROOM_W_SVG} height={ROOM_L_SVG} fill={`url(#${subgridId})`} />

        {/* Dynamic Moisture & Daylight Overlays */}
        {showMoistureDaylight && (
          <g pointerEvents="none">
            {windows.map((win) => {
              const cx = sx((win.x0_u + win.x1_u) / 2);
              const cy = sy((win.y0_u + win.y1_u) / 2);
              return (
                <circle
                  key={`day-${win.id}`}
                  cx={cx}
                  cy={cy}
                  r={2.8 * SCALE}
                  fill="rgba(250, 204, 21, 0.08)"
                  stroke="#CA8A04"
                  strokeDasharray="5 4"
                  strokeWidth={1}
                />
              );
            })}
            {doors
              .filter((d) => d.emitsMoisture)
              .map((d) => (
                <circle
                  key={`wet-${d.id}`}
                  cx={sx((d.x0_u + d.x1_u) / 2)}
                  cy={sy((d.y0_u + d.y1_u) / 2)}
                  r={2.2 * SCALE}
                  fill="rgba(239, 68, 68, 0.06)"
                  stroke="#DC2626"
                  strokeDasharray="4 4"
                  strokeWidth={1}
                />
              ))}
          </g>
        )}

        {/* Tile Grid Lines & Ticks */}
        {Array.from({ length: colsCount + 1 }).map((_, ix) => {
          const x = sx(ix);
          return (
            <g key={`gx-${ix}`}>
              <line
                x1={x}
                y1={PAD_TOP}
                x2={x}
                y2={PAD_TOP + ROOM_L_SVG}
                stroke={ix === 0 ? '#0F172A' : '#CBD5E1'}
                strokeWidth={ix === 0 ? 2.5 : 1}
              />
              <text
                x={x}
                y={PAD_TOP + ROOM_L_SVG + 24}
                textAnchor="middle"
                fontSize={12.5}
                fontWeight={600}
                fontFamily="Plus Jakarta Sans, sans-serif"
                fill="#0F172A"
              >
                {ix}
              </text>
              <text
                x={x}
                y={PAD_TOP + ROOM_L_SVG + 41}
                textAnchor="middle"
                fontSize={10}
                fontFamily="Plus Jakarta Sans, sans-serif"
                fill="#64748B"
              >
                {Math.round(ix * tileCm)}cm
              </text>
            </g>
          );
        })}

        {Array.from({ length: rowsCount + 1 }).map((_, iy) => {
          const y = sy(iy);
          return (
            <g key={`gy-${iy}`}>
              <line
                x1={PAD_LEFT}
                y1={y}
                x2={PAD_LEFT + ROOM_W_SVG}
                y2={y}
                stroke={iy === 0 ? '#0F172A' : '#CBD5E1'}
                strokeWidth={iy === 0 ? 2.5 : 1}
              />
              <text
                x={PAD_LEFT - 14}
                y={y + 4}
                textAnchor="end"
                fontSize={12.5}
                fontWeight={600}
                fontFamily="Plus Jakarta Sans, sans-serif"
                fill="#0F172A"
              >
                {iy}
              </text>
              <text
                x={PAD_LEFT - 42}
                y={y + 4}
                textAnchor="end"
                fontSize={10}
                fontFamily="Plus Jakarta Sans, sans-serif"
                fill="#64748B"
              >
                {Math.round(iy * tileCm)}cm
              </text>
            </g>
          );
        })}

        {/* Outer Room Shell Border */}
        <rect
          x={PAD_LEFT}
          y={PAD_TOP}
          width={ROOM_W_SVG}
          height={ROOM_L_SVG}
          fill="none"
          stroke="#0F172A"
          strokeWidth={2.5}
        />

        {/* Wall Titles */}
        <text
          x={PAD_LEFT + ROOM_W_SVG / 2}
          y={PAD_TOP - 46}
          textAnchor="middle"
          fontSize={14}
          fontWeight={700}
          fill="#0F172A"
        >
          {labels.top} ({W_u} u / {room.width_cm} cm)
        </text>
        <text
          x={PAD_LEFT + ROOM_W_SVG / 2}
          y={PAD_TOP + ROOM_L_SVG + 78}
          textAnchor="middle"
          fontSize={14}
          fontWeight={700}
          fill="#0F172A"
        >
          {labels.bottom} ({W_u} u / {room.width_cm} cm)
        </text>
        <text
          x={28}
          y={PAD_TOP + ROOM_L_SVG / 2}
          textAnchor="middle"
          fontSize={14}
          fontWeight={700}
          fill="#0F172A"
          transform={`rotate(-90, 28, ${PAD_TOP + ROOM_L_SVG / 2})`}
        >
          {labels.left} ({L_u} u / {room.length_cm} cm)
        </text>
        <text
          x={VIEW_W - 28}
          y={PAD_TOP + ROOM_L_SVG / 2}
          textAnchor="middle"
          fontSize={14}
          fontWeight={700}
          fill="#0F172A"
          transform={`rotate(90, ${VIEW_W - 28}, ${PAD_TOP + ROOM_L_SVG / 2})`}
        >
          {labels.right} ({L_u} u / {room.length_cm} cm)
        </text>

        <circle cx={sx(0)} cy={sy(0)} r={5} fill="#0F172A" />
        <text
          x={sx(0) + 8}
          y={sy(0) - 8}
          fontSize={10.5}
          fontWeight={600}
          fontFamily="Plus Jakarta Sans, sans-serif"
          fill="#0F172A"
        >
          Origin (0, 0)
        </text>

        {/* Pillars */}
        {pillars.map((pil) => (
          <g key={`pil-${pil.id}`}>
            <rect
              x={sx(pil.x0_u)}
              y={sy(pil.y1_u)}
              width={(pil.x1_u - pil.x0_u) * SCALE}
              height={(pil.y1_u - pil.y0_u) * SCALE}
              fill="#64748B"
              stroke="#0F172A"
              strokeWidth={2}
            />
            <text
              x={sx((pil.x0_u + pil.x1_u) / 2)}
              y={sy((pil.y0_u + pil.y1_u) / 2) + 4}
              textAnchor="middle"
              fontSize={9}
              fill="#FFFFFF"
              fontWeight={700}
            >
              {pil.label}
            </text>
          </g>
        ))}

        {/* Clearances */}
        {showClearances &&
          furniture.map((item) => {
            if (item.category === 'sleep') return null;
            const c = getDynamicClearanceBoxLocal(item);
            const outOfRoom =
              c.x0_u < -1e-4 || c.y0_u < -1e-4 || c.x1_u > W_u + 1e-4 || c.y1_u > L_u + 1e-4;
            const hitItem = furniture.some((o) => o.id !== item.id && rectsOverlap(c, o));
            const isBlocked = outOfRoom || hitItem;
            return (
              <g key={`clr-${item.id}`} pointerEvents="none">
                <rect
                  x={sx(c.x0_u)}
                  y={sy(c.y1_u)}
                  width={(c.x1_u - c.x0_u) * SCALE}
                  height={(c.y1_u - c.y0_u) * SCALE}
                  fill={isBlocked ? 'rgba(220, 38, 38, 0.09)' : 'rgba(14, 165, 233, 0.06)'}
                  stroke={isBlocked ? '#DC2626' : '#0EA5E9'}
                  strokeDasharray="6 4"
                  strokeWidth={1.2}
                />
                <text
                  x={sx((c.x0_u + c.x1_u) / 2)}
                  y={sy((c.y0_u + c.y1_u) / 2) + 4}
                  textAnchor="middle"
                  fontSize={9.5}
                  fontWeight={isBlocked ? 700 : 400}
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fill={isBlocked ? '#B91C1C' : '#0369A1'}
                >
                  {item.clearance_cm}cm {isBlocked ? 'BLOCKED' : 'clear'}
                </text>
              </g>
            );
          })}

        {/* ALL Windows */}
        {windows.map((win) => {
          const isVertical = win.wall === 'left' || win.wall === 'right';
          const rx = isVertical
            ? win.wall === 'left'
              ? sx(0) - 10
              : sx(W_u) - 6
            : Math.min(sx(win.x0_u), sx(win.x1_u));
          const ry = isVertical
            ? Math.min(sy(win.y0_u), sy(win.y1_u))
            : win.wall === 'top'
              ? sy(L_u) - 10
              : sy(0) - 6;
          const rw = isVertical ? 16 : Math.abs(sx(win.x1_u) - sx(win.x0_u));
          const rh = isVertical ? Math.abs(sy(win.y1_u) - sy(win.y0_u)) : 16;
          return (
            <g key={`win-${win.id}`}>
              <rect x={rx} y={ry} width={rw} height={rh} fill="#BAE6FD" stroke="#0284C7" strokeWidth={2} />
              <text
                x={win.wall === 'left' ? sx(0) + 12 : win.wall === 'right' ? sx(W_u) - 12 : sx((win.x0_u + win.x1_u) / 2)}
                y={win.wall === 'top' ? sy(L_u) + 16 : win.wall === 'bottom' ? sy(0) - 12 : sy((win.y0_u + win.y1_u) / 2)}
                textAnchor={win.wall === 'left' ? 'start' : win.wall === 'right' ? 'end' : 'middle'}
                fontSize={10}
                fontWeight={700}
                fontFamily="Plus Jakarta Sans, sans-serif"
                fill="#0369A1"
              >
                {win.label} (Sill {win.sill_cm}cm)
              </text>
            </g>
          );
        })}

        {/* ALL Doors */}
        {doors.map((d) => {
          if (d.swing === 'unused_closed') {
            const isV = d.wall === 'left' || d.wall === 'right';
            return (
              <g key={`door-${d.id}`}>
                <rect
                  x={isV ? (d.wall === 'left' ? sx(0) - 8 : sx(W_u) - 4) : Math.min(sx(d.x0_u), sx(d.x1_u))}
                  y={isV ? Math.min(sy(d.y0_u), sy(d.y1_u)) : (d.wall === 'top' ? sy(L_u) - 8 : sy(0) - 4)}
                  width={isV ? 12 : Math.abs(sx(d.x1_u) - sx(d.x0_u))}
                  height={isV ? Math.abs(sy(d.y1_u) - sy(d.y0_u)) : 12}
                  fill="#E2E8F0"
                  stroke="#475569"
                  strokeWidth={2}
                />
                <text
                  x={d.wall === 'left' ? sx(0) + 12 : d.wall === 'right' ? sx(W_u) - 12 : sx((d.x0_u + d.x1_u) / 2)}
                  y={sy((d.y0_u + d.y1_u) / 2)}
                  textAnchor={d.wall === 'left' ? 'start' : d.wall === 'right' ? 'end' : 'middle'}
                  fontSize={10}
                  fontWeight={600}
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fill="#475569"
                >
                  {d.label} (Closed)
                </text>
              </g>
            );
          }

          const hx = sx(d.hinge_u[0]);
          const hy = sy(d.hinge_u[1]);
          const lx = sx(d.latch_u[0]);
          const ly = sy(d.latch_u[1]);
          const r = d.width_u * SCALE;
          // Inward vector toward room center
          const openUx = d.wall === 'left' ? 1 : d.wall === 'right' ? -1 : 0;
          const openUy = d.wall === 'bottom' ? 1 : d.wall === 'top' ? -1 : 0;
          const openPxX = sx(d.hinge_u[0] + openUx * d.width_u);
          const openPxY = sy(d.hinge_u[1] + openUy * d.width_u);

          // Cross product to determine SVG arc sweep flag
          const v1x = lx - hx;
          const v1y = ly - hy;
          const v2x = openPxX - hx;
          const v2y = openPxY - hy;
          const sweep = v1x * v2y - v1y * v2x > 0 ? 1 : 0;

          return (
            <g key={`door-${d.id}`}>
              <line x1={hx} y1={hy} x2={lx} y2={ly} stroke="#FFFFFF" strokeWidth={5} />
              {(d.swing === 'inward_left' || d.swing === 'inward_right') && (
                <>
                  <path
                    d={`M ${lx} ${ly} A ${r} ${r} 0 0 ${sweep} ${openPxX} ${openPxY} L ${hx} ${hy} Z`}
                    fill="rgba(245, 158, 11, 0.09)"
                    stroke="#D97706"
                    strokeWidth={1.6}
                    strokeDasharray="6 4"
                  />
                  <line x1={hx} y1={hy} x2={openPxX} y2={openPxY} stroke="#B45309" strokeWidth={4} />
                </>
              )}
              <circle cx={hx} cy={hy} r={4.5} fill="#B45309" />
              <text
                x={(hx + openPxX + lx) / 3}
                y={(hy + openPxY + ly) / 3}
                textAnchor="middle"
                fontSize={10}
                fontWeight={700}
                fontFamily="Plus Jakarta Sans, sans-serif"
                fill="#B45309"
              >
                {d.label} ({d.width_cm}cm)
              </text>
            </g>
          );
        })}

        {/* ALL Power Sockets */}
        {sockets.map((sk) => (
          <g key={`sock-${sk.id}`} pointerEvents="none">
            <circle cx={sx(sk.x_u)} cy={sy(sk.y_u)} r={6.5} fill="#DC2626" stroke="#FFFFFF" strokeWidth={1.5} />
            <text
              x={sk.wall === 'right' ? sx(sk.x_u) - 10 : sk.wall === 'left' ? sx(sk.x_u) + 10 : sx(sk.x_u)}
              y={sk.wall === 'bottom' ? sy(0) - 11 : sk.wall === 'top' ? sy(L_u) + 16 : sy(sk.y_u) + 4}
              textAnchor={sk.wall === 'right' ? 'end' : sk.wall === 'left' ? 'start' : 'middle'}
              fontSize={9.5}
              fontWeight={700}
              fontFamily="Plus Jakarta Sans, sans-serif"
              fill="#DC2626"
            >
              {sk.label}
            </text>
          </g>
        ))}

        {/* ALL Split AC Units */}
        {acUnits.map((ac) => (
          <g key={`ac-${ac.id}`} pointerEvents="none">
            <rect
              x={Math.min(sx(ac.x0_u), sx(ac.x1_u)) - (ac.wall === 'left' || ac.wall === 'right' ? 6 : 0)}
              y={Math.min(sy(ac.y0_u), sy(ac.y1_u)) - (ac.wall === 'top' || ac.wall === 'bottom' ? 6 : 0)}
              width={ac.wall === 'left' || ac.wall === 'right' ? 12 : Math.abs(sx(ac.x1_u) - sx(ac.x0_u))}
              height={ac.wall === 'top' || ac.wall === 'bottom' ? 12 : Math.abs(sy(ac.y1_u) - sy(ac.y0_u))}
              fill="#E0F2FE"
              stroke="#0284C7"
              strokeWidth={2}
            />
            <text
              x={sx((ac.x0_u + ac.x1_u) / 2)}
              y={sy((ac.y0_u + ac.y1_u) / 2) + (ac.wall === 'top' ? 22 : -12)}
              textAnchor="middle"
              fontSize={9}
              fontWeight={700}
              fontFamily="Plus Jakarta Sans, sans-serif"
              fill="#0369A1"
            >
              {ac.label}
            </text>
          </g>
        ))}

        {/* ALL FURNITURE ITEMS */}
        {furniture.map((item) => {
          const st = CATEGORY_STYLES[item.category] ?? CATEGORY_STYLES.wardrobe_clothing;
          const isSelected = selectedId === item.id;
          const x = sx(item.x0_u);
          const y = sy(item.y1_u);
          const w = item.w_u * SCALE;
          const h = item.h_u * SCALE;
          const cx = x + w / 2;
          const cy = y + h / 2;

          return (
            <g
              key={item.id}
              onClick={() => onSelectItem(isSelected ? null : item.id)}
              className="cursor-pointer"
            >
              <rect
                x={x}
                y={y}
                width={w}
                height={h}
                fill={st.fill}
                stroke={st.stroke}
                strokeWidth={isSelected ? 3 : 2}
              />

              {item.category === 'sleep' && (() => {
                const fd = item.front_dir;
                const dirName = fd === 'W' ? 'West' : fd === 'E' ? 'East' : fd === 'S' ? 'South' : 'North';
                const hbX = fd === 'W' ? x + w - 12 : x;
                const hbY = fd === 'S' ? y : fd === 'N' ? y + h - 12 : y;
                const hbW = fd === 'W' || fd === 'E' ? 12 : w;
                const hbH = fd === 'S' || fd === 'N' ? 12 : h;
                const arrowPts =
                  fd === 'W'
                    ? { x1: cx + w * 0.14, y1: cy + h * 0.12, x2: cx - w * 0.24, y2: cy + h * 0.12 }
                    : fd === 'E'
                      ? { x1: cx - w * 0.14, y1: cy + h * 0.12, x2: cx + w * 0.24, y2: cy + h * 0.12 }
                      : fd === 'S'
                        ? { x1: cx, y1: cy - h * 0.1, x2: cx, y2: cy + h * 0.25 }
                        : { x1: cx, y1: cy + h * 0.1, x2: cx, y2: cy - h * 0.25 };

                return (
                  <g pointerEvents="none">
                    <rect x={hbX} y={hbY} width={hbW} height={hbH} fill="rgba(29, 78, 216, 0.20)" />
                    <line
                      x1={arrowPts.x1}
                      y1={arrowPts.y1}
                      x2={arrowPts.x2}
                      y2={arrowPts.y2}
                      stroke="#1D4ED8"
                      strokeWidth={1.5}
                      markerEnd={`url(#${arrowBlueId})`}
                    />
                    <text
                      x={cx}
                      y={fd === 'N' || fd === 'S' ? cy + h * 0.34 : cy + h * 0.22}
                      textAnchor="middle"
                      fontSize={9.5}
                      fontFamily="Plus Jakarta Sans, sans-serif"
                      fill="#1D4ED8"
                    >
                      Feet toward {dirName}
                    </text>
                  </g>
                );
              })()}

              <text
                x={cx}
                y={cy - 6}
                textAnchor="middle"
                fontSize={item.category === 'sleep' ? 13 : w < 80 ? 9 : 11}
                fontWeight={700}
                fontFamily="Plus Jakarta Sans, sans-serif"
                fill={st.labelColor}
              >
                {item.short_label}
              </text>
              <text
                x={cx}
                y={cy + 9}
                textAnchor="middle"
                fontSize={w < 85 ? 7.5 : 9}
                fontFamily="Plus Jakarta Sans, sans-serif"
                fill={st.labelColor}
              >
                {w < 85 ? `${item.w_cm}x${item.h_cm}cm` : `${item.w_cm}x${item.h_cm}cm (H ${item.z_cm}cm)`}
              </text>

              {renderCornerCallouts(item, st.cornerColor, isSelected)}
            </g>
          );
        })}

        {/* Airflow & Fan Overlays */}
        {showAirflow && (
          <g pointerEvents="none">
            {fans.map((fan) => (
              <g key={`fan-ring-${fan.id}`}>
                <circle
                  cx={sx(fan.x_u)}
                  cy={sy(fan.y_u)}
                  r={1.75 * SCALE}
                  fill="rgba(2, 132, 199, 0.04)"
                  stroke="#0284C7"
                  strokeDasharray="4 4"
                  strokeWidth={1.4}
                />
                <circle
                  cx={sx(fan.x_u)}
                  cy={sy(fan.y_u)}
                  r={2.5 * SCALE}
                  fill="none"
                  stroke="#0284C7"
                  strokeDasharray="2 5"
                  strokeWidth={1}
                />
              </g>
            ))}
            {windows.length > 0 && doors.length > 0 && (
              <path
                d={`M ${sx((windows[0].x0_u + windows[0].x1_u) / 2)} ${sy((windows[0].y0_u + windows[0].y1_u) / 2)} Q ${sx(W_u * 0.5)} ${sy(L_u * 0.5)} ${sx((doors[doors.length - 1].x0_u + doors[doors.length - 1].x1_u) / 2)} ${sy((doors[doors.length - 1].y0_u + doors[doors.length - 1].y1_u) / 2)}`}
                fill="none"
                stroke={crossDraftObstructed ? '#DC2626' : '#0284C7'}
                strokeWidth={2}
                strokeDasharray="6 4"
                markerEnd={`url(#${arrowBlueId})`}
              />
            )}
          </g>
        )}

        {/* Ceiling Fans */}
        {fans.map((fan) => (
          <g key={`fan-${fan.id}`} pointerEvents="none">
            <circle cx={sx(fan.x_u)} cy={sy(fan.y_u)} r={8} fill="#0284C7" stroke="#FFFFFF" strokeWidth={2} />
            {[45, 135, 225, 315].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              const r1 = 10;
              const r2 = (fan.blade_diameter_cm / 2 / tileCm) * SCALE;
              return (
                <line
                  key={deg}
                  x1={sx(fan.x_u) + Math.cos(rad) * r1}
                  y1={sy(fan.y_u) + Math.sin(rad) * r1}
                  x2={sx(fan.x_u) + Math.cos(rad) * r2}
                  y2={sy(fan.y_u) + Math.sin(rad) * r2}
                  stroke="rgba(2, 132, 199, 0.55)"
                  strokeWidth={3}
                  strokeLinecap="round"
                />
              );
            })}
            <rect
              x={sx(fan.x_u) - 68}
              y={sy(fan.y_u) - 29}
              width={136}
              height={18}
              rx={3}
              fill="rgba(255,255,255,0.9)"
              stroke="#0284C7"
              strokeWidth={1}
            />
            <text
              x={sx(fan.x_u)}
              y={sy(fan.y_u) - 16}
              textAnchor="middle"
              fontSize={10}
              fontWeight={700}
              fontFamily="Plus Jakarta Sans, sans-serif"
              fill="#0369A1"
            >
              {fan.label} ({fan.x_u.toFixed(1)}, {fan.y_u.toFixed(1)})
            </text>
          </g>
        ))}

        {/* Collisions */}
        {overlaps.length > 0 && (
          <g pointerEvents="none">
            {overlaps.map((ov, i) => {
              const ox = sx(ov.x0_u);
              const oy = sy(ov.y1_u);
              const ow = (ov.x1_u - ov.x0_u) * SCALE;
              const oh = (ov.y1_u - ov.y0_u) * SCALE;
              return (
                <rect
                  key={`ov-${i}`}
                  x={ox}
                  y={oy}
                  width={ow}
                  height={oh}
                  fill="rgba(220, 38, 38, 0.28)"
                  stroke="#DC2626"
                  strokeWidth={2.5}
                  strokeDasharray="6 3"
                />
              );
            })}
          </g>
        )}

        <text
          x={PAD_LEFT}
          y={VIEW_H - 14}
          fontSize={10.5}
          fontFamily="Plus Jakarta Sans, sans-serif"
          fill={overlaps.length > 0 ? '#B91C1C' : '#64748B'}
        >
          {legendStatusNote ??
            `Scale: 1 unit = ${tileCm}x${tileCm} cm, F1=BL, F2=BR, F3=TR, F4=TL, ${
              overlaps.length > 0 ? `${overlaps.length} Collision(s)` : 'Zero Collisions Verified'
            }`}
        </text>
      </svg>
    </div>
  );
};
