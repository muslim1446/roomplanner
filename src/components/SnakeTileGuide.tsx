import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Check, RotateCcw } from 'lucide-react';
import { buildSnakeGuide, FurnitureSnakeGuide, TileFootGuide } from '../utils/snakeGuide';
import { ROOM_SOLUTION, RoomSolutionData } from '../utils/roomMath';

interface SnakeTileGuideProps {
  selectedId: string | null;
  onSelectItem: (id: string | null) => void;
  layoutData?: RoomSolutionData;
}

const SingleTileSpotPreview: React.FC<{
  foot: TileFootGuide;
  tileCm: number;
  active: boolean;
}> = ({ foot, tileCm, active }) => {
  const size = 62;
  const pad = 8;
  const inner = size - pad * 2;
  const dotX = pad + (foot.localX_cm / tileCm) * inner;
  const dotY = pad + ((tileCm - foot.localY_cm) / tileCm) * inner;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x={pad}
        y={pad}
        width={inner}
        height={inner}
        rx={4}
        fill={active ? 'rgba(0, 88, 163, 0.08)' : '#FAF7F0'}
        stroke={active ? '#0058A3' : '#B8B8B8'}
        strokeWidth={1.6}
      />
      <line
        x1={pad + inner / 2}
        y1={pad}
        x2={pad + inner / 2}
        y2={pad + inner}
        stroke="#DFDFDF"
        strokeWidth={1}
        strokeDasharray="2 2"
      />
      <line
        x1={pad}
        y1={pad + inner / 2}
        x2={pad + inner}
        y2={pad + inner / 2}
        stroke="#DFDFDF"
        strokeWidth={1}
        strokeDasharray="2 2"
      />
      <circle
        cx={dotX}
        cy={dotY}
        r={5}
        fill={active ? '#0058A3' : '#004F93'}
        stroke="#FFFFFF"
        strokeWidth={1.5}
      />
    </svg>
  );
};

const SnakeRoomBoard: React.FC<{
  activeItem: FurnitureSnakeGuide;
  activeFootIndex: 1 | 2 | 3 | 4 | null;
  layoutData: RoomSolutionData;
}> = ({ activeItem, activeFootIndex, layoutData }) => {
  const uid = React.useId().replace(/:/g, '');
  const arrowId = `snake-arrow-${uid}`;
  const { room, furniture, fixed_features } = layoutData;
  const W_u = room.width_u;
  const L_u = room.length_u;
  const cols = Math.max(1, Math.ceil(W_u - 1e-6));
  const rows = Math.max(1, Math.ceil(L_u - 1e-6));
  const scale = Math.min(36, 250 / Math.max(W_u, 1));
  const padL = 36;
  const padR = 26;
  const padT = 34;
  const padB = 42;
  const w = padL + W_u * scale + padR;
  const h = padT + L_u * scale + padB;

  const gx = (x_u: number) => padL + x_u * scale;
  const gy = (y_u: number) => padT + (L_u - y_u) * scale;

  const f1 = activeItem.feet[0];
  const f2 = activeItem.feet[1];
  const f3 = activeItem.feet[2];
  const f4 = activeItem.feet[3];

  const snakePoints = [
    `${gx(0)},${gy(0)}`,
    `${gx(0)},${gy(f1.y_u)}`,
    `${gx(f1.x_u)},${gy(f1.y_u)}`,
    `${gx(f2.x_u)},${gy(f2.y_u)}`,
    `${gx(f3.x_u)},${gy(f3.y_u)}`,
    `${gx(f4.x_u)},${gy(f4.y_u)}`,
  ].join(' ');

  const doorC = fixed_features.door_C;

  return (
    <div className="rounded-xl border border-[#DFDFDF] bg-white p-5">
      <div className="mb-3">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[#0058A3]">
          Snake-Game Floor Board
        </div>
        <div className="mt-0.5 text-base font-bold tracking-[-0.015em] text-[#111111]">
          {activeItem.orderNumber}. {activeItem.title}
        </div>
        <p className="mt-1 text-xs leading-relaxed text-[#767676]">
          Follow the blue path from the Close-Left corner to Foot 1, 2, 3, and 4.
        </p>
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="mx-auto w-full max-w-[320px] select-none"
        role="img"
        aria-label={`Snake path floor-module map showing how to walk to the 4 feet of ${activeItem.title}`}
      >
        <defs>
          <marker
            id={arrowId}
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#0058A3" />
          </marker>
        </defs>

        <rect
          x={padL}
          y={padT}
          width={W_u * scale}
          height={L_u * scale}
          fill="#FAF7F0"
          stroke="#111111"
          strokeWidth={2}
        />

        {Array.from({ length: cols }).map((_, c) =>
          Array.from({ length: rows }).map((__, r) => {
            const col = c + 1;
            const row = r + 1;
            const hasFoot = activeItem.feet.some((f) => f.tileCol === col && f.tileRow === row);
            const tileW = Math.min(1, W_u - c) * scale;
            const tileH = Math.min(1, L_u - r) * scale;
            const topY = gy(Math.min(L_u, r + 1));
            return (
              <rect
                key={`t-${col}-${row}`}
                x={gx(c)}
                y={topY}
                width={tileW}
                height={tileH}
                fill={hasFoot ? 'rgba(0, 88, 163, 0.14)' : 'none'}
                stroke="#DFDFDF"
                strokeWidth={0.8}
              />
            );
          })
        )}

        {Array.from({ length: cols }).map((_, c) => (
          <text
            key={`col-${c + 1}`}
            x={gx(c + 0.5)}
            y={padT + L_u * scale + 15}
            textAnchor="middle"
            fontSize={9.5}
            fontWeight={600}
            fontFamily="Plus Jakarta Sans, sans-serif"
            fill="#767676"
          >
            C{c + 1}
          </text>
        ))}

        {Array.from({ length: rows }).map((_, r) => (
          <text
            key={`row-${r + 1}`}
            x={padL - 8}
            y={gy(r + 0.5) + 3.5}
            textAnchor="end"
            fontSize={9.5}
            fontWeight={600}
            fontFamily="Plus Jakarta Sans, sans-serif"
            fill="#767676"
          >
            R{r + 1}
          </text>
        ))}

        <text
          x={padL + (W_u * scale) / 2}
          y={padT - 12}
          textAnchor="middle"
          fontSize={10}
          fontWeight={700}
          fill="#111111"
        >
          BACK WALL (Far)
        </text>
        <text
          x={padL + (W_u * scale) / 2}
          y={h - 6}
          textAnchor="middle"
          fontSize={10}
          fontWeight={700}
          fill="#111111"
        >
          CLOSE WALL (Start)
        </text>
        <text
          x={11}
          y={padT + (L_u * scale) / 2}
          textAnchor="middle"
          fontSize={9.5}
          fontWeight={600}
          fill="#767676"
          transform={`rotate(-90, 11, ${padT + (L_u * scale) / 2})`}
        >
          LEFT WALL
        </text>
        <text
          x={w - 9}
          y={padT + (L_u * scale) / 2}
          textAnchor="middle"
          fontSize={9.5}
          fontWeight={600}
          fill="#767676"
          transform={`rotate(90, ${w - 9}, ${padT + (L_u * scale) / 2})`}
        >
          RIGHT WALL
        </text>

        {furniture.map((item) => {
          const isFocus = item.id === activeItem.id;
          return (
            <rect
              key={`mini-${item.id}`}
              x={gx(item.x0_u)}
              y={gy(item.y1_u)}
              width={item.w_u * scale}
              height={item.h_u * scale}
              fill={isFocus ? 'rgba(0, 88, 163, 0.14)' : 'rgba(161, 161, 170, 0.12)'}
              stroke={isFocus ? '#0058A3' : '#D4D4D8'}
              strokeWidth={isFocus ? 1.8 : 1}
            />
          );
        })}

        <line
          x1={gx(doorC.hinge_u[0])}
          y1={gy(doorC.hinge_u[1])}
          x2={gx(doorC.latch_u[0])}
          y2={gy(doorC.latch_u[1])}
          stroke="#D97706"
          strokeWidth={3.5}
        />

        <polyline
          points={snakePoints}
          fill="none"
          stroke="#0058A3"
          strokeWidth={2.4}
          strokeDasharray="5 3"
          markerEnd={`url(#${arrowId})`}
        />

        <circle cx={gx(0)} cy={gy(0)} r={5.5} fill="#D97706" stroke="#FFFFFF" strokeWidth={1.5} />
        <text x={gx(0.18)} y={gy(0.28)} fontSize={9.5} fontWeight={700} fill="#B45309">
          START (0,0)
        </text>

        {activeItem.feet.map((foot) => {
          const isFootFocus = activeFootIndex === foot.footIndex;
          return (
            <g key={`pin-${foot.footIndex}`}>
              <circle
                cx={gx(foot.x_u)}
                cy={gy(foot.y_u)}
                r={isFootFocus ? 9.5 : 8}
                fill={isFootFocus ? '#0058A3' : '#004F93'}
                stroke="#FFFFFF"
                strokeWidth={1.6}
              />
              <text
                x={gx(foot.x_u)}
                y={gy(foot.y_u) + 3.5}
                textAnchor="middle"
                fontSize={10}
                fontWeight={700}
                fill="#FFFFFF"
              >
                {foot.footIndex}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="mt-4 border-t border-[#DFDFDF] pt-3 text-xs leading-relaxed text-[#484848]">
        <span className="font-bold text-[#111111]">Placement Tip: </span>
        {activeItem.facingTip}
      </div>
    </div>
  );
};

export const SnakeTileGuide: React.FC<SnakeTileGuideProps> = ({
  selectedId,
  onSelectItem,
  layoutData = ROOM_SOLUTION,
}) => {
  const guideItems = useMemo(
    () => buildSnakeGuide(layoutData.furniture, layoutData.room),
    [layoutData.furniture, layoutData.room]
  );

  const [focusedItemId, setFocusedItemId] = useState<string>(guideItems[0]?.id ?? 'queen_bed');
  const [focusedFootIdx, setFocusedFootIdx] = useState<1 | 2 | 3 | 4 | null>(1);
  const [completedFeet, setCompletedFeet] = useState<Record<string, boolean>>({});

  const activeItem =
    guideItems.find((g) => g.id === (selectedId ?? focusedItemId)) ?? guideItems[0];

  if (!activeItem) return null;

  const toggleFootDone = (itemId: string, footIndex: number) => {
    const key = `${itemId}:${footIndex}`;
    setCompletedFeet((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const totalFeet = guideItems.length * 4;
  const completedCount = guideItems.reduce(
    (sum, g) =>
      sum + g.feet.filter((f) => Boolean(completedFeet[`${g.id}:${f.footIndex}`])).length,
    0
  );
  const progressPct = totalFeet > 0 ? Math.round((completedCount / totalFeet) * 100) : 0;
  const tileCm = layoutData.room.tile_cm || 40;
  const cols = Math.max(1, Math.ceil(layoutData.room.width_u - 1e-6));
  const rows = Math.max(1, Math.ceil(layoutData.room.length_u - 1e-6));

  return (
    <section
      id="snake-guide"
      aria-labelledby="snake-guide-heading"
      className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12"
    >
      {/* Header & Progress Bar */}
      <div className="mb-8 flex flex-col justify-between gap-5 md:flex-row md:items-end">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#0058A3]">
            Step-by-Step Assembly Manual
          </p>
          <h2
            id="snake-guide-heading"
            className="mt-1.5 text-2xl font-bold tracking-[-0.02em] text-[#111111] sm:text-3xl"
          >
            Furniture by Furniture, Foot by Foot on the Floor Modules
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#484848] sm:text-base">
            Every furniture piece has <strong className="font-bold text-[#111111]">4 feet</strong>.
            Follow the steps from the start corner, count in {tileCm} cm planning modules, and match
            the corresponding corner of the room grid. Your floor module may be a tile edge, a plank
            width, a mat module, or a neutral concrete planning step.
          </p>
        </div>

        <div className="min-w-[220px] shrink-0 rounded-xl border border-[#DFDFDF] bg-white p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[#767676]">Assembly Progress</span>
            {completedCount > 0 && (
              <button
                type="button"
                onClick={() => setCompletedFeet({})}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0058A3] hover:underline"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset
              </button>
            )}
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-lg font-bold text-[#111111] tabular-nums">
              {completedCount} / {totalFeet} feet
            </span>
            <span className="text-xs font-bold text-[#0058A3] tabular-nums">{progressPct}%</span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#F7F7F7]">
            <motion.div
              className="h-full rounded-full bg-[#0058A3]"
              initial={false}
              animate={{ width: `${progressPct}%` }}
              transition={{ duration: 0.3, ease: 'easeOut' }}
            />
          </div>
        </div>
      </div>

      {/* Scandinavian Birch Paper 3-Step Room Walking Manual */}
      <div className="mb-8 grid grid-cols-1 gap-6 rounded-xl border border-[#DFDFDF] bg-[#FAF7F0] p-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <h3 className="text-base font-bold tracking-[-0.015em] text-[#111111]">
            How to Walk the Room (Like a Snake Game)
          </h3>
          <ol className="space-y-3 text-sm leading-relaxed text-[#484848] sm:text-base">
            <li>
              <span className="font-bold text-[#111111]">1. Stand at the Start Corner:</span> Stand
              at the <strong className="font-bold text-[#B45309]">Close-Left Corner</strong> (Row
              1, Column 1) looking straight ahead toward the Back wall.
            </li>
            <li>
              <span className="font-bold text-[#111111]">
                2. Vertical = Straight Ahead (Forward):
              </span>{' '}
              Walking straight ahead goes up the rows from{' '}
              <strong className="font-bold text-[#111111]">Row 1</strong> (Close wall) to{' '}
              <strong className="font-bold text-[#111111]">Row {rows}</strong> (Back wall).
            </li>
            <li>
              <span className="font-bold text-[#111111]">
                3. Horizontal = Sideways (Right or Left):
              </span>{' '}
              Stepping sideways to your right moves across the columns from{' '}
              <strong className="font-bold text-[#111111]">Column 1</strong> (Left wall) to{' '}
              <strong className="font-bold text-[#111111]">Column {cols}</strong> (Right wall).
            </li>
          </ol>
        </div>

        <div className="flex flex-col items-center justify-center rounded-xl border border-[#DFDFDF] bg-white p-4 lg:col-span-4">
          <div className="mb-2 text-xs font-bold text-[#111111]">
            Inside Any One {tileCm} cm Planning Module
          </div>
          <svg
            viewBox="0 0 260 155"
            className="w-full max-w-[260px]"
            role="img"
            aria-label="Diagram of one planning module showing its four corners: Far-Left, Far-Right, Close-Left, and Close-Right"
          >
            <rect
              x={75}
              y={28}
              width={110}
              height={96}
              rx={4}
              fill="#FAF7F0"
              stroke="#111111"
              strokeWidth={1.8}
            />
            <circle cx={75} cy={28} r={5} fill="#0058A3" />
            <circle cx={185} cy={28} r={5} fill="#0058A3" />
            <circle cx={75} cy={124} r={5} fill="#004F93" />
            <circle cx={185} cy={124} r={5} fill="#004F93" />

            <text x={68} y={18} textAnchor="end" fontSize={10.5} fontWeight={700} fill="#0058A3">
              Far-Left
            </text>
            <text x={192} y={18} textAnchor="start" fontSize={10.5} fontWeight={700} fill="#0058A3">
              Far-Right
            </text>
            <text x={68} y={142} textAnchor="end" fontSize={10.5} fontWeight={700} fill="#004F93">
              Close-Left
            </text>
            <text x={192} y={142} textAnchor="start" fontSize={10.5} fontWeight={700} fill="#004F93">
              Close-Right
            </text>

            <text x={130} y={70} textAnchor="middle" fontSize={9.5} fontWeight={600} fill="#767676">
              Forward (Back Wall)
            </text>
            <text x={130} y={86} textAnchor="middle" fontSize={9.5} fontWeight={600} fill="#767676">
              Sideways (Right)
            </text>
          </svg>
        </div>
      </div>

      {/* Quick Piece Jump Strip */}
      <div className="mb-6 flex flex-wrap items-center gap-2">
        {guideItems.map((item) => {
          const isItemActive = activeItem.id === item.id;
          const doneForPiece = item.feet.filter((f) =>
            Boolean(completedFeet[`${item.id}:${f.footIndex}`])
          ).length;
          return (
            <button
              key={`jump-${item.id}`}
              type="button"
              onClick={() => {
                setFocusedItemId(item.id);
                setFocusedFootIdx(1);
                onSelectItem(item.id);
              }}
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                isItemActive
                  ? 'border-[#0058A3] bg-[#0058A3] text-white'
                  : 'border-[#DFDFDF] bg-white text-[#484848] hover:border-[#111111] hover:text-[#111111]'
              }`}
            >
              <span className="tabular-nums opacity-80">0{item.orderNumber}</span>
              <span>{item.title}</span>
              <span
                className={`text-[11px] tabular-nums ${
                  isItemActive ? 'text-white/85' : 'text-[#767676]'
                }`}
              >
                {doneForPiece}/4
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {guideItems.map((item) => {
            const isItemActive = activeItem.id === item.id;
            return (
              <article
                key={item.id}
                className={`overflow-hidden rounded-xl border bg-white transition-colors ${
                  isItemActive ? 'border-[#0058A3] ring-1 ring-[#0058A3]/20' : 'border-[#DFDFDF]'
                }`}
              >
                <div className="flex flex-col justify-between gap-3 border-b border-[#DFDFDF] bg-[#FAF7F0] px-5 py-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#0058A3] tabular-nums">
                        STEP 0{item.orderNumber}
                      </span>
                      <h3 className="text-lg font-bold tracking-[-0.015em] text-[#111111]">
                        {item.title}
                      </h3>
                    </div>
                    <p className="mt-0.5 text-sm leading-relaxed text-[#484848]">
                      {item.plainSummary} (
                      <span className="font-semibold text-[#111111]">{item.sizeText}</span>)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFocusedItemId(item.id);
                      setFocusedFootIdx(1);
                      onSelectItem(item.id);
                    }}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                      isItemActive
                        ? 'border-[#0058A3] bg-[#0058A3] text-white'
                        : 'border-[#DFDFDF] bg-white text-[#484848] hover:border-[#111111] hover:text-[#111111]'
                    }`}
                  >
                    {isItemActive ? 'Showing on Snake Map' : 'Show Snake Path'}
                  </button>
                </div>

                <div className="divide-y divide-[#DFDFDF]">
                  {item.feet.map((foot) => {
                    const doneKey = `${item.id}:${foot.footIndex}`;
                    const isDone = Boolean(completedFeet[doneKey]);
                    const isFootFocused = isItemActive && focusedFootIdx === foot.footIndex;

                    return (
                      <div
                        key={foot.footIndex}
                        className={`flex flex-col gap-4 p-5 transition-colors sm:flex-row sm:items-start ${
                          isDone
                            ? 'bg-[#0058A3]/[0.05]'
                            : isFootFocused
                            ? 'bg-[#FAF7F0]'
                            : 'bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-3 sm:flex-col sm:items-center sm:gap-1.5">
                          <SingleTileSpotPreview
                            foot={foot}
                            tileCm={tileCm}
                            active={isFootFocused || isDone}
                          />
                          <span className="text-xs font-bold text-[#767676] tabular-nums whitespace-nowrap">
                            C{foot.tileCol}, R{foot.tileRow}
                          </span>
                        </div>

                        <div className="flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setFocusedItemId(item.id);
                                setFocusedFootIdx(foot.footIndex);
                                onSelectItem(item.id);
                              }}
                              className="text-left text-base font-bold text-[#111111] hover:text-[#0058A3]"
                            >
                              {foot.footName}
                            </button>
                            <span className="text-xs font-bold text-[#0058A3] sm:text-sm">
                              {foot.tileLabel}, {foot.cornerBadge}
                            </span>
                          </div>

                          <p className="text-sm leading-relaxed text-[#111111] sm:text-base">
                            <span className="font-bold">Snake Step: </span>
                            {foot.snakeMove}
                          </p>

                          <p className="text-sm leading-relaxed text-[#767676]">
                            <span className="font-bold text-[#484848]">Exact Module Spot: </span>
                            {foot.cornerDetails}
                          </p>
                        </div>

                        <div className="flex items-center sm:pt-1">
                          <button
                            type="button"
                            aria-pressed={isDone}
                            aria-label={`Mark ${item.title} ${foot.footName} as placed`}
                            onClick={() => {
                              toggleFootDone(item.id, foot.footIndex);
                              setFocusedItemId(item.id);
                              setFocusedFootIdx(foot.footIndex);
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                              isDone
                                ? 'border-[#0058A3] bg-[#0058A3] text-white'
                                : 'border-[#DFDFDF] bg-white text-[#484848] hover:border-[#111111] hover:text-[#111111]'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            {isDone ? 'Placed' : 'Mark Placed'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>

        <div className="lg:sticky lg:top-20 lg:col-span-4">
          <SnakeRoomBoard
            activeItem={activeItem}
            activeFootIndex={focusedFootIdx}
            layoutData={layoutData}
          />
        </div>
      </div>
    </section>
  );
};
