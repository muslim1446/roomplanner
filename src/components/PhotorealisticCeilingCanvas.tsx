import React, { useEffect, useRef } from 'react';
import {
  FurnitureSpec,
  ROOM_SOLUTION,
  RoomSolutionData,
  UniversalWallDoor,
  UniversalWallSocket,
  UniversalWallWindow,
} from '../utils/roomMath';
import type { OverlapPair } from '../utils/arrangementUniverse';
import type { BeddingStyle } from '../types/roomConfig';

interface PhotorealisticCeilingCanvasProps {
  onCanvasReady?: (canvas: HTMLCanvasElement | null) => void;
  showFanOverlay?: boolean;
  compact?: boolean;
  layoutData?: RoomSolutionData;
  overlaps?: OverlapPair[];
  beddingStyleOverride?: BeddingStyle;
}

const WALL_THICK = 56;

function mulberry32(seed: number) {
  let a = seed;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createWoodPattern(
  ctx: CanvasRenderingContext2D,
  baseRGB: [number, number, number],
  grainRGB: [number, number, number],
  horizontal: boolean,
  seed: number
): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = 96;
  tile.height = 96;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;

  tctx.fillStyle = `rgb(${baseRGB[0]}, ${baseRGB[1]}, ${baseRGB[2]})`;
  tctx.fillRect(0, 0, 96, 96);

  const rand = mulberry32(seed);
  for (let i = 0; i < 96; i += 3) {
    const alpha = 0.06 + rand() * 0.14;
    tctx.strokeStyle = `rgba(${grainRGB[0]}, ${grainRGB[1]}, ${grainRGB[2]}, ${alpha.toFixed(3)})`;
    tctx.lineWidth = 0.9 + rand() * 1.1;
    tctx.beginPath();
    if (horizontal) {
      tctx.moveTo(0, i);
      tctx.bezierCurveTo(32, i + (rand() - 0.5) * 4, 64, i + (rand() - 0.5) * 4, 96, i);
    } else {
      tctx.moveTo(i, 0);
      tctx.bezierCurveTo(i + (rand() - 0.5) * 4, 32, i + (rand() - 0.5) * 4, 64, i, 96);
    }
    tctx.stroke();
  }
  return ctx.createPattern(tile, 'repeat');
}

function drawWoodSurface(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  baseRGB: [number, number, number],
  grainRGB: [number, number, number],
  horizontal: boolean,
  seed: number
) {
  const pat = createWoodPattern(ctx, baseRGB, grainRGB, horizontal, seed);
  ctx.fillStyle = pat ?? `rgb(${baseRGB[0]}, ${baseRGB[1]}, ${baseRGB[2]})`;
  ctx.fillRect(x, y, w, h);

  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, 'rgba(255,250,240,0.09)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(18,10,4,0.14)');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
}

function createWafflePattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = 10;
  tile.height = 10;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  tctx.fillStyle = '#F3F0E9';
  tctx.fillRect(0, 0, 10, 10);
  tctx.fillStyle = 'rgba(168, 160, 148, 0.42)';
  tctx.fillRect(2, 2, 5, 5);
  tctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  tctx.fillRect(0, 0, 10, 1.8);
  tctx.fillRect(0, 0, 1.8, 10);
  return ctx.createPattern(tile, 'repeat');
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points = 5
) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawBedComforter(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  style: BeddingStyle = 'minecraft'
) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.clip();

  if (style === 'plain' || style === 'linen_minimal') {
    const lin = ctx.createLinearGradient(x, y, x + w, y + h);
    lin.addColorStop(0, '#E9E5DC');
    lin.addColorStop(1, '#D6D0C4');
    ctx.fillStyle = lin;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(120, 113, 108, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 12, y + 12, Math.max(8, w - 24), Math.max(8, h - 24));
  } else if (style === 'marvel') {
    // Bold Marvel hero comic panel blocking (deep crimson + midnight navy + shield emblem)
    ctx.fillStyle = '#991B1B';
    ctx.fillRect(x, y, w, h);

    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w * 0.62, y);
    ctx.lineTo(x + w * 0.34, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    ctx.fill();

    // Diagonal gold comic divider stripe
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.62, y);
    ctx.lineTo(x + w * 0.34, y + h);
    ctx.stroke();

    // Subtle halftone comic dots overlay
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    for (let dx = x + 12; dx < x + w; dx += 18) {
      for (let dy = y + 12; dy < y + h; dy += 18) {
        ctx.beginPath();
        ctx.arc(dx, dy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Concentric hero shield & 5-point star centered on the blanket
    const emX = x + w * 0.56;
    const emY = y + h * 0.5;
    const shieldR = Math.min(w, h) * 0.28;
    const rings: [number, string][] = [
      [shieldR, '#DC2626'],
      [shieldR * 0.77, '#F8FAFC'],
      [shieldR * 0.55, '#DC2626'],
      [shieldR * 0.34, '#1D4ED8'],
    ];
    for (const [rad, col] of rings) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(emX, emY, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#FFFFFF';
    drawStar(ctx, emX, emY, shieldR * 0.29, shieldR * 0.12);
    ctx.fill();
  } else if (style === 'soccer') {
    // Mowed grass pitch stripes + crisp white touchlines + ball emblem
    const stripeCount = 8;
    const stripeW = w / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#2F855A' : '#276749';
      ctx.fillRect(x + i * stripeW, y, stripeW + 0.8, h);
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = 2.5;
    const m = 14;
    ctx.strokeRect(x + m, y + m, Math.max(12, w - m * 2), Math.max(12, h - m * 2));

    // Halfway line & center pitch circle
    const midX = x + w * 0.54;
    const midY = y + h * 0.5;
    ctx.beginPath();
    ctx.moveTo(midX, y + m);
    ctx.lineTo(midX, y + h - m);
    ctx.stroke();

    const circR = Math.min(w, h) * 0.19;
    ctx.beginPath();
    ctx.arc(midX, midY, circR, 0, Math.PI * 2);
    ctx.stroke();

    // Penalty box at headboard/footboard edge
    const boxW = w * 0.17;
    const boxH = h * 0.44;
    ctx.strokeRect(x + w - m - boxW, y + (h - boxH) / 2, boxW, boxH);

    // Classic soccer ball badge inside center circle
    const ballR = Math.max(10, circR * 0.48);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(midX, midY, ballR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#0F172A';
    drawStar(ctx, midX, midY, ballR * 0.44, ballR * 0.36, 5);
    ctx.fill();
  } else if (style === 'ikea_stripe') {
    // Classic Scandinavian white + slate-indigo ticking stripe duvet
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(x, y, w, h);
    const stripePitch = 18;
    for (let sx = x; sx < x + w; sx += stripePitch) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(sx, y, 6, h);
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(sx + 8, y, 2, h);
    }
  } else if (style === 'ikea_check') {
    // Warm Scandinavian woven gingham check
    ctx.fillStyle = '#F3EFE6';
    ctx.fillRect(x, y, w, h);
    const cell = 24;
    ctx.fillStyle = 'rgba(51, 65, 85, 0.16)';
    for (let cx = x; cx < x + w; cx += cell * 2) {
      ctx.fillRect(cx, y, cell, h);
    }
    for (let cy = y; cy < y + h; cy += cell * 2) {
      ctx.fillRect(x, cy, w, cell);
    }
    ctx.fillStyle = 'rgba(30, 58, 138, 0.14)';
    for (let cx = x; cx < x + w; cx += cell * 2) {
      for (let cy = y; cy < y + h; cy += cell * 2) {
        ctx.fillRect(cx, cy, cell, cell);
      }
    }
  } else if (style === 'ikea_dots' || style === 'nordic_slate') {
    // Nordic mist-slate linen with crisp geometric polka dots
    const slate = ctx.createLinearGradient(x, y, x + w, y + h);
    slate.addColorStop(0, '#475569');
    slate.addColorStop(1, '#334155');
    ctx.fillStyle = slate;
    ctx.fillRect(x, y, w, h);
    const step = 22;
    ctx.fillStyle = 'rgba(248, 250, 252, 0.58)';
    for (let r = 0; r * step < h; r++) {
      const offset = r % 2 === 0 ? 10 : 21;
      for (let c = 0; c * step < w; c++) {
        ctx.beginPath();
        ctx.arc(x + offset + c * step, y + 11 + r * step, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    // Minecraft voxel quilt
    const palette = [
      '#4C7F32', '#5C963E', '#67A844', '#3E6B28',
      '#79553A', '#6A4931', '#8A6345', '#5A3D28',
      '#528A37', '#355D21', '#7A838A', '#697278',
    ];
    const cell = 24;
    const cols = Math.ceil(w / cell);
    const rows = Math.ceil(h / cell);
    const rand = mulberry32(4219);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const blockX = Math.floor(c / 3);
        const blockY = Math.floor(r / 3);
        const isCreeperZone = (blockX + blockY) % 3 === 0;
        const isDirtZone = (blockX * 2 + blockY) % 4 === 1;
        const color = isCreeperZone
          ? palette[Math.floor(rand() * 4)]
          : isDirtZone
            ? palette[4 + Math.floor(rand() * 4)]
            : palette[8 + Math.floor(rand() * 4)];
        ctx.fillStyle = color;
        ctx.fillRect(x + c * cell, y + r * cell, cell + 0.5, cell + 0.5);
      }
    }
    ctx.strokeStyle = 'rgba(18, 28, 16, 0.16)';
    ctx.lineWidth = 1;
    for (let gx = x + cell * 3; gx < x + w; gx += cell * 3) {
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + h);
      ctx.stroke();
    }
    for (let gy = y + cell * 3; gy < y + h; gy += cell * 3) {
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x + w, gy);
      ctx.stroke();
    }
  }

  for (let i = 0; i < 5; i++) {
    const fy = y + (i + 0.5) * (h / 5);
    const fold = ctx.createLinearGradient(x, fy - 16, x, fy + 16);
    fold.addColorStop(0, 'rgba(0,0,0,0)');
    fold.addColorStop(0.5, 'rgba(0,0,0,0.09)');
    fold.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fold;
    ctx.fillRect(x, fy - 16, w, 32);
  }

  ctx.restore();
}

function drawWaffleBlanket(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
) {
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetX = 4;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#F5F3EE';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.clip();
  const wafflePat = createWafflePattern(ctx);
  ctx.fillStyle = wafflePat ?? '#F4F1EA';
  ctx.fillRect(x, y, w, h);
  for (let i = 0; i < 4; i++) {
    const cx = x + (i + 0.45) * (w / 4);
    const crease = ctx.createLinearGradient(cx - 14, y, cx + 14, y);
    crease.addColorStop(0, 'rgba(0,0,0,0)');
    crease.addColorStop(0.45, 'rgba(100,94,85,0.14)');
    crease.addColorStop(0.55, 'rgba(255,255,255,0.16)');
    crease.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = crease;
    ctx.fillRect(cx - 14, y, 28, h);
  }
  const cuff = ctx.createLinearGradient(x + w - 16, y, x + w, y);
  cuff.addColorStop(0, 'rgba(140,132,120,0.24)');
  cuff.addColorStop(0.4, 'rgba(255,255,255,0.35)');
  cuff.addColorStop(1, 'rgba(110,104,95,0.22)');
  ctx.fillStyle = cuff;
  ctx.fillRect(x + w - 16, y, 16, h);
  ctx.restore();
}

export const PhotorealisticCeilingCanvas: React.FC<PhotorealisticCeilingCanvasProps> = ({
  onCanvasReady,
  showFanOverlay = true,
  compact = false,
  layoutData = ROOM_SOLUTION,
  overlaps = [],
  beddingStyleOverride,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const { room, fixed_features, furniture } = layoutData;
    const W_u = room.width_u || 7;
    const L_u = room.length_u || 10;
    const tileCm = room.tile_cm || 40;
    // Keep exact 150 px/tile for 7-unit rooms, scale smoothly for larger rooms
    const TILE_PX = Math.round(Math.max(68, Math.min(160, 1050 / Math.max(W_u, 1))));
    const ROOM_W_PX = Math.round(W_u * TILE_PX);
    const ROOM_L_PX = Math.round(L_u * TILE_PX);
    const CANVAS_W = ROOM_W_PX + WALL_THICK * 2;
    const CANVAS_H = ROOM_L_PX + WALL_THICK * 2;

    const toPxX = (x_u: number) => WALL_THICK + x_u * TILE_PX;
    const toPxY = (y_u: number) => WALL_THICK + (L_u - y_u) * TILE_PX;

    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    // 1. Exterior background slab
    ctx.fillStyle = '#1E242B';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // 2. Floor Finish Rendering
    const rx0 = toPxX(0);
    const ry0 = toPxY(L_u);
    const floorFinish = room.floor_finish ?? 'porcelain_tile';
    const rand = mulberry32(9901);

    if (floorFinish === 'wood_plank') {
      drawWoodSurface(ctx, rx0, ry0, ROOM_W_PX, ROOM_L_PX, [196, 158, 114], [148, 110, 72], true, 404);
      ctx.strokeStyle = 'rgba(92, 64, 38, 0.25)';
      ctx.lineWidth = 1.2;
      const plankH = Math.max(22, TILE_PX * 0.28);
      for (let py = ry0 + plankH; py < ry0 + ROOM_L_PX; py += plankH) {
        ctx.beginPath();
        ctx.moveTo(rx0, py);
        ctx.lineTo(rx0 + ROOM_W_PX, py);
        ctx.stroke();
      }
      // Faint architectural unit grid lines so tile alignment stays legible
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 0.8;
      for (let tx = 1; tx < W_u; tx++) {
        ctx.beginPath();
        ctx.moveTo(toPxX(tx), ry0);
        ctx.lineTo(toPxX(tx), ry0 + ROOM_L_PX);
        ctx.stroke();
      }
      for (let ty = 1; ty < L_u; ty++) {
        ctx.beginPath();
        ctx.moveTo(rx0, toPxY(ty));
        ctx.lineTo(rx0 + ROOM_W_PX, toPxY(ty));
        ctx.stroke();
      }
    } else if (floorFinish === 'tatami_mat') {
      ctx.fillStyle = '#C8C196';
      ctx.fillRect(rx0, ry0, ROOM_W_PX, ROOM_L_PX);
      const cols = Math.ceil(W_u);
      const rows = Math.ceil(L_u);
      for (let tx = 0; tx < cols; tx++) {
        for (let ty = 0; ty < rows; ty++) {
          const px = toPxX(tx);
          const py = toPxY(Math.min(L_u, ty + 1));
          const w = Math.min(1, W_u - tx) * TILE_PX;
          const h = Math.min(1, L_u - ty) * TILE_PX;
          ctx.fillStyle = (tx + ty) % 2 === 0 ? '#D4CE9E' : '#C9C292';
          ctx.fillRect(px + 2, py + 2, Math.max(0, w - 4), Math.max(0, h - 4));
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 2;
          ctx.strokeRect(px, py, w, h);
        }
      }
    } else if (floorFinish === 'polished_concrete') {
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(rx0, ry0, ROOM_W_PX, ROOM_L_PX);
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.22)';
      ctx.lineWidth = 1;
      for (let tx = 1; tx < W_u; tx++) {
        ctx.beginPath();
        ctx.moveTo(toPxX(tx), ry0);
        ctx.lineTo(toPxX(tx), ry0 + ROOM_L_PX);
        ctx.stroke();
      }
      for (let ty = 1; ty < L_u; ty++) {
        ctx.beginPath();
        ctx.moveTo(rx0, toPxY(ty));
        ctx.lineTo(rx0 + ROOM_W_PX, toPxY(ty));
        ctx.stroke();
      }
    } else {
      // Porcelain Ceramic Floor Tiles
      ctx.fillStyle = '#ACA59A';
      ctx.fillRect(rx0, ry0, ROOM_W_PX, ROOM_L_PX);
      const grout = 2.5;
      const cols = Math.ceil(W_u - 1e-6);
      const rows = Math.ceil(L_u - 1e-6);
      for (let tx = 0; tx < cols; tx++) {
        for (let ty = 0; ty < rows; ty++) {
          const tileW = Math.min(1, W_u - tx) * TILE_PX - grout;
          const tileH = Math.min(1, L_u - ty) * TILE_PX - grout;
          const px = toPxX(tx) + grout * 0.5;
          const py = toPxY(Math.min(L_u, ty + 1)) + grout * 0.5;
          if (tileW <= 0 || tileH <= 0) continue;

          const delta = Math.round((rand() - 0.5) * 6);
          ctx.fillStyle = `rgb(${232 + delta}, ${228 + delta}, ${220 + delta})`;
          ctx.fillRect(px, py, tileW, tileH);

          ctx.strokeStyle = `rgba(180, 173, 162, ${(0.08 + rand() * 0.08).toFixed(3)})`;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(px + 6, py + rand() * Math.max(4, tileH - 12) + 6);
          ctx.quadraticCurveTo(
            px + tileW * 0.5,
            py + rand() * tileH,
            px + Math.max(8, tileW - 6),
            py + rand() * Math.max(4, tileH - 12) + 6
          );
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255,255,255,0.45)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(px, py + tileH);
          ctx.lineTo(px, py);
          ctx.lineTo(px + tileW, py);
          ctx.stroke();
        }
      }
    }

    // Build normalized architectural arrays (compatible with both preserved JSON & universal config)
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

    // 3. Natural Window Daylight Shafts for ALL Windows
    for (const win of windows) {
      const wCx = toPxX((win.x0_u + win.x1_u) / 2);
      const wCy = toPxY((win.y0_u + win.y1_u) / 2);
      const sunGrad = ctx.createRadialGradient(
        wCx,
        wCy,
        30,
        rx0 + ROOM_W_PX * 0.5,
        ry0 + ROOM_L_PX * 0.5,
        Math.max(ROOM_W_PX, ROOM_L_PX) * 0.9
      );
      sunGrad.addColorStop(0, 'rgba(255, 252, 240, 0.30)');
      sunGrad.addColorStop(0.4, 'rgba(255, 250, 235, 0.12)');
      sunGrad.addColorStop(1, 'rgba(15, 23, 42, 0.06)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(rx0, ry0, ROOM_W_PX, ROOM_L_PX);

      const p0x = toPxX(win.x0_u);
      const p0y = toPxY(win.y0_u);
      const p1x = toPxX(win.x1_u);
      const p1y = toPxY(win.y1_u);
      const nx = win.wall === 'left' ? 1 : win.wall === 'right' ? -1 : 0;
      const ny = win.wall === 'bottom' ? -1 : win.wall === 'top' ? 1 : 0;
      const beamLen = TILE_PX * 3.8;
      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.lineTo(p0x + nx * beamLen + (ny !== 0 ? 40 : 0), p0y + ny * beamLen + (nx !== 0 ? 80 : 0));
      ctx.lineTo(p1x + nx * beamLen - (ny !== 0 ? 40 : 0), p1y + ny * beamLen + (nx !== 0 ? 120 : 0));
      ctx.lineTo(p1x, p1y);
      ctx.closePath();
      const bGrad = ctx.createLinearGradient(wCx, wCy, wCx + nx * beamLen, wCy + ny * beamLen);
      bGrad.addColorStop(0, 'rgba(255, 251, 230, 0.25)');
      bGrad.addColorStop(1, 'rgba(255, 251, 230, 0.0)');
      ctx.fillStyle = bGrad;
      ctx.fill();
    }

    // Wall baseboard AO
    const aoDepth = 20;
    const aoTop = ctx.createLinearGradient(0, ry0, 0, ry0 + aoDepth);
    aoTop.addColorStop(0, 'rgba(15,23,42,0.14)');
    aoTop.addColorStop(1, 'rgba(15,23,42,0)');
    ctx.fillStyle = aoTop;
    ctx.fillRect(rx0, ry0, ROOM_W_PX, aoDepth);
    const aoBot = ctx.createLinearGradient(0, ry0 + ROOM_L_PX, 0, ry0 + ROOM_L_PX - aoDepth);
    aoBot.addColorStop(0, 'rgba(15,23,42,0.14)');
    aoBot.addColorStop(1, 'rgba(15,23,42,0)');
    ctx.fillStyle = aoBot;
    ctx.fillRect(rx0, ry0 + ROOM_L_PX - aoDepth, ROOM_W_PX, aoDepth);

    // Structural Pillars
    for (const pil of pillars) {
      const px = toPxX(pil.x0_u);
      const py = toPxY(pil.y1_u);
      const pw = (pil.x1_u - pil.x0_u) * TILE_PX;
      const ph = (pil.y1_u - pil.y0_u) * TILE_PX;
      ctx.fillStyle = '#475569';
      ctx.fillRect(px, py, pw, ph);
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2;
      ctx.strokeRect(px, py, pw, ph);
    }

    // Helper: draw cabinet doors on front edge
    const drawCabinetDoors = (
      fx: number,
      fy: number,
      fw: number,
      fh: number,
      frontDir: FurnitureSpec['front_dir']
    ) => {
      if (frontDir === 'S') {
        ctx.fillStyle = 'rgba(20, 14, 10, 0.65)';
        ctx.fillRect(fx + 3, fy + fh - 6, fw - 6, 4);
        ctx.fillStyle = '#1E1510';
        ctx.fillRect(fx + fw / 2 - 1.5, fy + fh - 9, 3, 9);
        ctx.fillStyle = '#C7C1B5';
        ctx.fillRect(fx + fw / 2 - 16, fy + fh - 4, 10, 3);
        ctx.fillRect(fx + fw / 2 + 6, fy + fh - 4, 10, 3);
      } else if (frontDir === 'N') {
        ctx.fillStyle = 'rgba(20, 14, 10, 0.65)';
        ctx.fillRect(fx + 3, fy + 2, fw - 6, 4);
        ctx.fillStyle = '#1E1510';
        ctx.fillRect(fx + fw / 2 - 1.5, fy, 3, 9);
        ctx.fillStyle = '#C7C1B5';
        ctx.fillRect(fx + fw / 2 - 16, fy + 1, 10, 3);
        ctx.fillRect(fx + fw / 2 + 6, fy + 1, 10, 3);
      } else if (frontDir === 'E') {
        ctx.fillStyle = 'rgba(20, 14, 10, 0.65)';
        ctx.fillRect(fx + fw - 6, fy + 3, 4, fh - 6);
        ctx.fillStyle = '#1E1510';
        ctx.fillRect(fx + fw - 9, fy + fh / 2 - 1.5, 9, 3);
      } else {
        ctx.fillStyle = 'rgba(20, 14, 10, 0.65)';
        ctx.fillRect(fx + 2, fy + 3, 4, fh - 6);
        ctx.fillStyle = '#1E1510';
        ctx.fillRect(fx, fy + fh / 2 - 1.5, 9, 3);
      }
    };

    // 4. Render ALL Furniture Dynamically (Non-sleep before Sleep or grouped cleanly)
    const drawOrder = [...furniture].sort((a, b) => a.z_cm - b.z_cm);

    for (const item of drawOrder) {
      const fx = toPxX(item.x0_u);
      const fy = toPxY(item.y1_u);
      const fw = item.w_u * TILE_PX;
      const fh = item.h_u * TILE_PX;

      if (item.category === 'sleep') {
        // Dynamic Bed Renderer (works for ANY width x length bed & ANY orientation!)
        const isHoriz = item.front_dir === 'W' || item.front_dir === 'E';
        const canW = isHoriz ? fw : fh;
        const canH = isHoriz ? fh : fw;

        ctx.save();
        ctx.translate(fx + fw / 2, fy + fh / 2);
        if (item.front_dir === 'E') ctx.rotate(Math.PI);
        else if (item.front_dir === 'S') ctx.rotate(-Math.PI / 2);
        else if (item.front_dir === 'N') ctx.rotate(Math.PI / 2);

        const lx = -canW / 2;
        const ly = -canH / 2;

        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.36)';
        ctx.shadowBlur = 16;
        ctx.shadowOffsetX = 8;
        ctx.shadowOffsetY = 10;
        ctx.fillStyle = '#33241B';
        ctx.beginPath();
        ctx.roundRect(lx, ly, canW, canH, 6);
        ctx.fill();
        ctx.restore();

        drawWoodSurface(ctx, lx, ly, canW, canH, [72, 50, 38], [40, 26, 18], true, 512);
        const hbW = Math.min(26, canW * 0.08);
        drawWoodSurface(ctx, lx + canW - hbW, ly, hbW, canH, [56, 38, 28], [32, 20, 14], false, 513);

        const matX = lx + 10;
        const matY = ly + 10;
        const matW = Math.max(20, canW - hbW - 14);
        const matH = Math.max(20, canH - 20);
        ctx.fillStyle = '#F2EFE9';
        ctx.beginPath();
        ctx.roundRect(matX, matY, matW, matH, 8);
        ctx.fill();

        const comfW = matW * 0.8;
        drawBedComforter(
          ctx,
          matX - 2,
          matY - 2,
          comfW,
          matH + 4,
          beddingStyleOverride ?? item.beddingStyle ?? 'minecraft'
        );

        const waffW = matW * 0.44;
        drawWaffleBlanket(ctx, matX - 4, matY - 4, waffW, matH + 8);

        // 1 pillow for narrow beds (< 115 cm), 2 pillows for double/queen/king
        const pillowCount = Math.min(item.w_cm, item.h_cm) < 115 ? 1 : 2;
        const pilW = Math.round(matW * 0.21);
        const pilH = pillowCount === 1 ? Math.round(matH * 0.65) : Math.round(matH * 0.41);
        const pilX = matX + matW - pilW - 8;
        const pilYs =
          pillowCount === 1
            ? [matY + (matH - pilH) / 2]
            : [matY + 14, matY + matH - pilH - 14];

        for (const pyOff of pilYs) {
          ctx.save();
          ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
          ctx.shadowBlur = 9;
          ctx.shadowOffsetX = -3;
          ctx.shadowOffsetY = 3;
          ctx.fillStyle = '#F7F5F0';
          ctx.beginPath();
          ctx.roundRect(pilX, pyOff, pilW, pilH, 14);
          ctx.fill();
          ctx.restore();
          ctx.strokeStyle = 'rgba(150, 144, 134, 0.38)';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(pilX + 6, pyOff + 6, Math.max(4, pilW - 12), Math.max(4, pilH - 12));
        }

        ctx.restore();
      } else if (item.category === 'wardrobe_books' || item.category === 'wardrobe_clothing') {
        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.34)';
        ctx.shadowBlur = 16;
        ctx.shadowOffsetX = -10;
        ctx.shadowOffsetY = 10;
        ctx.fillStyle = '#E5E2DC';
        ctx.fillRect(fx, fy, fw, fh);
        ctx.restore();

        const wGrad = ctx.createLinearGradient(fx, fy, fx + fw, fy + fh);
        wGrad.addColorStop(0, '#EDEAE3');
        wGrad.addColorStop(0.5, '#E4E0D8');
        wGrad.addColorStop(1, '#D6D1C8');
        ctx.fillStyle = wGrad;
        ctx.fillRect(fx, fy, fw, fh);
        ctx.strokeStyle = '#B8B2A6';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(fx + 0.8, fy + 0.8, fw - 1.6, fh - 1.6);

        if (item.front_dir === 'W' || item.front_dir === 'E') {
          const edgeX = item.front_dir === 'W' ? fx : fx + fw - 6;
          ctx.fillStyle = '#9C968A';
          ctx.fillRect(edgeX, fy, 6, fh);
          ctx.fillStyle = '#57534E';
          ctx.fillRect(item.front_dir === 'W' ? fx : fx + fw - 9, fy + fh / 2 - 1, 9, 2);
          ctx.fillStyle = '#CBD5E1';
          ctx.fillRect(edgeX + 1.5, fy + fh / 2 - 14, 3, 9);
          ctx.fillRect(edgeX + 1.5, fy + fh / 2 + 5, 3, 9);
        } else {
          const edgeY = item.front_dir === 'N' ? fy : fy + fh - 6;
          ctx.fillStyle = '#9C968A';
          ctx.fillRect(fx, edgeY, fw, 6);
          ctx.fillStyle = '#57534E';
          ctx.fillRect(fx + fw / 2 - 1, item.front_dir === 'N' ? fy : fy + fh - 9, 2, 9);
          ctx.fillStyle = '#CBD5E1';
          ctx.fillRect(fx + fw / 2 - 14, edgeY + 1.5, 9, 3);
          ctx.fillRect(fx + fw / 2 + 5, edgeY + 1.5, 9, 3);
        }
      } else if (item.category === 'bookshelf') {
        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.30)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetX = -6;
        ctx.shadowOffsetY = 8;
        ctx.fillStyle = '#78563A';
        ctx.fillRect(fx, fy, fw, fh);
        ctx.restore();
        drawWoodSurface(ctx, fx, fy, fw, fh, [146, 104, 68], [96, 62, 36], fw > fh, 701);
        ctx.strokeStyle = '#5C3D24';
        ctx.lineWidth = 2;
        ctx.strokeRect(fx + 1, fy + 1, fw - 2, fh - 2);
        // Book spines rim
        const colors = ['#1E3A8A', '#2563EB', '#B45309', '#991B1B', '#334155'];
        const horizontalShelf = fw >= fh;
        const count = Math.max(4, Math.floor((horizontalShelf ? fw : fh) / 14));
        for (let b = 0; b < count; b++) {
          ctx.fillStyle = colors[b % colors.length];
          if (horizontalShelf) {
            ctx.fillRect(fx + 6 + b * ((fw - 12) / count), fy + 4, Math.max(4, (fw - 16) / count), fh - 8);
          } else {
            ctx.fillRect(fx + 4, fy + 6 + b * ((fh - 12) / count), fw - 8, Math.max(4, (fh - 16) / count));
          }
        }
      } else if (item.category === 'study') {
        // Seating cushion / office chair on front_dir
        let cushW = 0.62 * TILE_PX;
        let cushH = 1.0 * TILE_PX;
        let cushX = fx + fw + 10;
        let cushY = fy + (fh - cushH) / 2;
        if (item.front_dir === 'W') cushX = fx - cushW - 10;
        else if (item.front_dir === 'N' || item.front_dir === 'S') {
          cushW = 1.0 * TILE_PX;
          cushH = 0.62 * TILE_PX;
          cushX = fx + (fw - cushW) / 2;
          cushY = item.front_dir === 'N' ? fy - cushH - 10 : fy + fh + 10;
        }
        if (
          cushX >= rx0 &&
          cushY >= ry0 &&
          cushX + cushW <= rx0 + ROOM_W_PX &&
          cushY + cushH <= ry0 + ROOM_L_PX
        ) {
          ctx.save();
          ctx.shadowColor = 'rgba(15, 23, 42, 0.24)';
          ctx.shadowBlur = 10;
          ctx.shadowOffsetX = 4;
          ctx.shadowOffsetY = 5;
          ctx.fillStyle = item.z_cm > 55 ? '#475569' : '#C9BFA9';
          ctx.beginPath();
          ctx.roundRect(cushX, cushY, cushW, cushH, item.z_cm > 55 ? 20 : 12);
          ctx.fill();
          ctx.restore();
          ctx.strokeStyle = 'rgba(71,85,105,0.4)';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(cushX + 5, cushY + 5, cushW - 10, cushH - 10);
        }

        // Desk tabletop
        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.30)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetX = 7;
        ctx.shadowOffsetY = 9;
        ctx.fillStyle = '#9C7348';
        ctx.beginPath();
        ctx.roundRect(fx, fy, fw, fh, 6);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(fx, fy, fw, fh, 6);
        ctx.clip();
        drawWoodSurface(ctx, fx, fy, fw, fh, [190, 146, 96], [134, 92, 50], fw > fh, 307);
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,245,228,0.38)';
        ctx.lineWidth = 2;
        ctx.strokeRect(fx + 1, fy + 1, fw - 2, fh - 2);

        // Open A4 notebook centered on desk
        ctx.save();
        ctx.translate(fx + fw / 2, fy + fh / 2);
        if (fw > fh) ctx.rotate(Math.PI / 2 - 0.08);
        else ctx.rotate(-0.08);
        ctx.fillStyle = '#F7F5EE';
        ctx.fillRect(-26, -36, 52, 72);
        ctx.fillStyle = '#E5DFD2';
        ctx.fillRect(-1.5, -36, 3, 72);
        ctx.restore();

        // Nearest Socket cord routing
        if (sockets.length > 0) {
          let bestSock = sockets[0];
          let bestPxD = Infinity;
          for (const sk of sockets) {
            const spx = toPxX(sk.x_u);
            const spy = toPxY(sk.y_u);
            const d = Math.hypot(spx - (fx + fw / 2), spy - (fy + fh / 2));
            if (d < bestPxD) {
              bestPxD = d;
              bestSock = sk;
            }
          }
          const sockPxX = toPxX(bestSock.x_u);
          const sockPxY = toPxY(bestSock.y_u);
          const lampX = Math.max(fx + 22, Math.min(sockPxX, fx + fw - 22));
          const lampY = Math.max(fy + 22, Math.min(sockPxY, fy + fh - 22));
          const cordDistPx = Math.hypot(sockPxX - lampX, sockPxY - lampY);

          ctx.fillStyle = '#2B3037';
          ctx.beginPath();
          ctx.arc(lampX, lampY, 12, 0, Math.PI * 2);
          ctx.fill();

          ctx.save();
          ctx.strokeStyle = cordDistPx > TILE_PX * 1.6 ? '#EF4444' : '#F8FAFC';
          ctx.lineWidth = 3;
          if (cordDistPx > TILE_PX * 1.6) ctx.setLineDash([8, 6]);
          ctx.beginPath();
          ctx.moveTo(sockPxX, sockPxY);
          ctx.quadraticCurveTo(
            (sockPxX + lampX) / 2,
            (sockPxY + lampY) / 2,
            lampX,
            lampY
          );
          ctx.stroke();
          ctx.restore();
        }
      } else if (item.category === 'prayer_mat') {
        ctx.save();
        ctx.fillStyle = '#1E3A8A';
        ctx.beginPath();
        ctx.roundRect(fx, fy, fw, fh, 6);
        ctx.fill();
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 3;
        ctx.strokeRect(fx + 8, fy + 8, Math.max(4, fw - 16), Math.max(4, fh - 16));
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(fx + fw / 2, fy + fh * 0.28, Math.min(fw, fh) * 0.22, Math.PI, 0);
        ctx.stroke();
        ctx.restore();
      } else if (item.category === 'seating') {
        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.25)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetX = 6;
        ctx.shadowOffsetY = 8;
        ctx.fillStyle = '#64748B';
        ctx.beginPath();
        ctx.roundRect(fx, fy, fw, fh, 14);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#94A3B8';
        ctx.beginPath();
        ctx.roundRect(fx + 8, fy + 8, Math.max(8, fw - 16), Math.max(8, fh - 16), 8);
        ctx.fill();
      } else if (item.category === 'appliance') {
        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.25)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetX = 4;
        ctx.shadowOffsetY = 6;
        ctx.fillStyle = '#F1F5F9';
        ctx.beginPath();
        ctx.roundRect(fx, fy, fw, fh, 10);
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 2;
        ctx.strokeRect(fx + 1, fy + 1, fw - 2, fh - 2);
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.arc(fx + fw / 2, fy + fh / 2, Math.min(fw, fh) * 0.22, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Coffin storage, nightstand, dresser, tv_console, custom timber cabinetry
        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.30)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetX = 7;
        ctx.shadowOffsetY = 10;
        ctx.fillStyle = '#3B2B22';
        ctx.fillRect(fx, fy, fw, fh);
        ctx.restore();

        const isLightOak = item.category === 'nightstand' || item.category === 'dresser';
        drawWoodSurface(
          ctx,
          fx,
          fy,
          fw,
          fh,
          isLightOak ? [164, 122, 82] : [78, 56, 43],
          isLightOak ? [112, 80, 48] : [42, 28, 20],
          fw >= fh,
          108 + Math.round(fx)
        );
        ctx.strokeStyle = 'rgba(255,240,220,0.18)';
        ctx.lineWidth = 2;
        ctx.strokeRect(fx + 1, fy + 1, fw - 2, fh - 2);
        drawCabinetDoors(fx, fy, fw, fh, item.front_dir);

        if (item.category === 'tv_console') {
          ctx.fillStyle = '#0F172A';
          if (fw >= fh) ctx.fillRect(fx + fw * 0.14, fy + fh * 0.35, fw * 0.72, 10);
          else ctx.fillRect(fx + fw * 0.35, fy + fh * 0.14, 10, fh * 0.72);
        }
      }
    }

    // 5. Overlap Markers (if any)
    if (overlaps.length > 0) {
      ctx.save();
      for (const ov of overlaps) {
        const ox = toPxX(ov.x0_u);
        const oy = toPxY(ov.y1_u);
        const ow = (ov.x1_u - ov.x0_u) * TILE_PX;
        const oh = (ov.y1_u - ov.y0_u) * TILE_PX;
        ctx.fillStyle = 'rgba(220, 38, 38, 0.38)';
        ctx.fillRect(ox, oy, ow, oh);
        ctx.strokeStyle = '#DC2626';
        ctx.lineWidth = 4;
        ctx.strokeRect(ox + 2, oy + 2, Math.max(0, ow - 4), Math.max(0, oh - 4));
      }
      ctx.restore();
    }

    // 6. Architectural Walls
    ctx.fillStyle = '#EFECE6';
    ctx.fillRect(0, 0, CANVAS_W, WALL_THICK);
    ctx.fillRect(0, WALL_THICK + ROOM_L_PX, CANVAS_W, WALL_THICK);
    ctx.fillRect(0, 0, WALL_THICK, CANVAS_H);
    ctx.fillRect(WALL_THICK + ROOM_W_PX, 0, WALL_THICK, CANVAS_H);

    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(rx0, ry0, ROOM_W_PX, ROOM_L_PX);

    // 7. Render ALL Windows dynamically on ANY wall
    for (const win of windows) {
      const x0 = toPxX(win.x0_u);
      const y0 = toPxY(win.y0_u);
      const x1 = toPxX(win.x1_u);
      const y1 = toPxY(win.y1_u);
      if (win.wall === 'left') {
        const top = Math.min(y0, y1);
        const len = Math.abs(y1 - y0);
        ctx.fillStyle = '#BAE6FD';
        ctx.fillRect(WALL_THICK - 20, top, 20, len);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(WALL_THICK - 7, top, 8, len);
        ctx.fillStyle = '#334155';
        ctx.fillRect(WALL_THICK - 22, top, 22, 5);
        ctx.fillRect(WALL_THICK - 22, top + len - 5, 22, 5);
      } else if (win.wall === 'right') {
        const top = Math.min(y0, y1);
        const len = Math.abs(y1 - y0);
        ctx.fillStyle = '#BAE6FD';
        ctx.fillRect(WALL_THICK + ROOM_W_PX, top, 20, len);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(WALL_THICK + ROOM_W_PX - 1, top, 8, len);
        ctx.fillStyle = '#334155';
        ctx.fillRect(WALL_THICK + ROOM_W_PX, top, 22, 5);
        ctx.fillRect(WALL_THICK + ROOM_W_PX, top + len - 5, 22, 5);
      } else if (win.wall === 'top') {
        const left = Math.min(x0, x1);
        const len = Math.abs(x1 - x0);
        ctx.fillStyle = '#BAE6FD';
        ctx.fillRect(left, WALL_THICK - 20, len, 20);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(left, WALL_THICK - 7, len, 8);
        ctx.fillStyle = '#334155';
        ctx.fillRect(left, WALL_THICK - 22, 5, 22);
        ctx.fillRect(left + len - 5, WALL_THICK - 22, 5, 22);
      } else {
        const left = Math.min(x0, x1);
        const len = Math.abs(x1 - x0);
        ctx.fillStyle = '#BAE6FD';
        ctx.fillRect(left, WALL_THICK + ROOM_L_PX, len, 20);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(left, WALL_THICK + ROOM_L_PX - 1, len, 8);
        ctx.fillStyle = '#334155';
        ctx.fillRect(left, WALL_THICK + ROOM_L_PX, 5, 22);
        ctx.fillRect(left + len - 5, WALL_THICK + ROOM_L_PX, 5, 22);
      }
    }

    // 8. Render ALL Doors dynamically
    for (const d of doors) {
      const hx = toPxX(d.hinge_u[0]);
      const hy = toPxY(d.hinge_u[1]);
      const lx = toPxX(d.latch_u[0]);
      const ly = toPxY(d.latch_u[1]);
      const doorLen = Math.hypot(lx - hx, ly - hy);

      if (d.swing === 'unused_closed') {
        const left = Math.min(toPxX(d.x0_u), toPxX(d.x1_u));
        const top = Math.min(toPxY(d.y0_u), toPxY(d.y1_u));
        const w = Math.max(16, Math.abs(toPxX(d.x1_u) - toPxX(d.x0_u)));
        const h = Math.max(16, Math.abs(toPxY(d.y1_u) - toPxY(d.y0_u)));
        ctx.fillStyle = '#6B4F3B';
        if (d.wall === 'left') {
          ctx.fillRect(WALL_THICK - 20, top, 20, h);
          ctx.fillStyle = '#DDD6CC';
          ctx.fillRect(WALL_THICK - 13, top + 6, 12, h - 12);
        } else if (d.wall === 'right') {
          ctx.fillRect(WALL_THICK + ROOM_W_PX, top, 20, h);
          ctx.fillStyle = '#DDD6CC';
          ctx.fillRect(WALL_THICK + ROOM_W_PX + 1, top + 6, 12, h - 12);
        } else if (d.wall === 'top') {
          ctx.fillRect(left, WALL_THICK - 20, w, 20);
          ctx.fillStyle = '#DDD6CC';
          ctx.fillRect(left + 6, WALL_THICK - 13, w - 12, 12);
        } else {
          ctx.fillRect(left, WALL_THICK + ROOM_L_PX, w, 20);
          ctx.fillStyle = '#DDD6CC';
          ctx.fillRect(left + 6, WALL_THICK + ROOM_L_PX + 1, w - 12, 12);
        }
      } else {
        // Active open door with threshold & angled wood leaf
        const left = Math.min(hx, lx);
        const top = Math.min(hy, ly);
        ctx.fillStyle = '#D6D0C4';
        if (d.wall === 'bottom') ctx.fillRect(left, WALL_THICK + ROOM_L_PX, doorLen, WALL_THICK);
        else if (d.wall === 'top') ctx.fillRect(left, 0, doorLen, WALL_THICK);
        else if (d.wall === 'left') ctx.fillRect(0, top, WALL_THICK, doorLen);
        else ctx.fillRect(WALL_THICK + ROOM_W_PX, top, WALL_THICK, doorLen);

        if (d.swing === 'inward_left' || d.swing === 'inward_right') {
          const baseAngle = Math.atan2(ly - hy, lx - hx);
          const rotSign =
            (d.wall === 'bottom' && d.swing === 'inward_left') ||
            (d.wall === 'top' && d.swing === 'inward_left') ||
            (d.wall === 'left' && d.swing === 'inward_left') ||
            (d.wall === 'right' && d.swing === 'inward_left')
              ? -1
              : 1;
          ctx.save();
          ctx.translate(hx, hy);
          ctx.rotate(baseAngle + rotSign * Math.PI * 0.36);
          ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
          ctx.shadowBlur = 10;
          drawWoodSurface(ctx, 0, -5, doorLen, 10, [122, 84, 56], [82, 52, 32], true, 881);
          ctx.restore();
        } else if (d.swing === 'sliding') {
          ctx.fillStyle = '#78563A';
          if (d.wall === 'bottom' || d.wall === 'top') {
            ctx.fillRect(left, top - 4, doorLen * 0.55, 8);
          } else {
            ctx.fillRect(left - 4, top, 8, doorLen * 0.55);
          }
        }
      }
    }

    // 9. Render ALL Wall Sockets & Split AC Units
    for (const sk of sockets) {
      const sx = toPxX(sk.x_u);
      const sy = toPxY(sk.y_u);
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 1.3;
      if (sk.wall === 'bottom' || sk.wall === 'top') {
        ctx.fillRect(sx - 10, sy - 4, 20, 8);
        ctx.strokeRect(sx - 10, sy - 4, 20, 8);
      } else {
        ctx.fillRect(sx - 4, sy - 10, 8, 20);
        ctx.strokeRect(sx - 4, sy - 10, 8, 20);
      }
    }

    for (const ac of acUnits) {
      const x0 = toPxX(ac.x0_u);
      const y0 = toPxY(ac.y0_u);
      const x1 = toPxX(ac.x1_u);
      const y1 = toPxY(ac.y1_u);
      const w = Math.max(18, Math.abs(x1 - x0));
      const h = Math.max(18, Math.abs(y1 - y0));
      const left = Math.min(x0, x1);
      const top = Math.min(y0, y1);
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = '#0284C7';
      ctx.lineWidth = 2;
      if (ac.wall === 'top') {
        ctx.fillRect(left, ry0, w, 18);
        ctx.strokeRect(left, ry0, w, 18);
      } else if (ac.wall === 'bottom') {
        ctx.fillRect(left, ry0 + ROOM_L_PX - 18, w, 18);
        ctx.strokeRect(left, ry0 + ROOM_L_PX - 18, w, 18);
      } else if (ac.wall === 'left') {
        ctx.fillRect(rx0, top, 18, h);
        ctx.strokeRect(rx0, top, 18, h);
      } else {
        ctx.fillRect(rx0 + ROOM_W_PX - 18, top, 18, h);
        ctx.strokeRect(rx0 + ROOM_W_PX - 18, top, 18, h);
      }
    }

    // 10. Render ALL Ceiling Fans
    if (showFanOverlay) {
      for (const fan of fans) {
        const fanX = toPxX(fan.x_u);
        const fanY = toPxY(fan.y_u);
        const bladeR = (fan.blade_diameter_cm / 2 / tileCm) * TILE_PX;

        ctx.save();
        ctx.translate(fanX + 18, fanY + 20);
        ctx.rotate(0.45);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.09)';
        for (let b = 0; b < 4; b++) {
          ctx.save();
          ctx.rotate((b * Math.PI) / 2);
          ctx.beginPath();
          ctx.roundRect(12, -14, bladeR, 28, 10);
          ctx.fill();
          ctx.restore();
        }
        ctx.beginPath();
        ctx.arc(0, 0, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.translate(fanX, fanY);
        ctx.rotate(0.45);
        for (let b = 0; b < 4; b++) {
          ctx.save();
          ctx.rotate((b * Math.PI) / 2);
          ctx.fillStyle = '#94A3B8';
          ctx.fillRect(14, -4, 18, 8);
          const bGrad = ctx.createLinearGradient(28, -14, 28, 14);
          bGrad.addColorStop(0, '#F8FAFC');
          bGrad.addColorStop(0.5, '#E2E8F0');
          bGrad.addColorStop(1, '#CBD5E1');
          ctx.fillStyle = bGrad;
          ctx.beginPath();
          ctx.roundRect(28, -14, Math.max(20, bladeR - 28), 28, 8);
          ctx.fill();
          ctx.strokeStyle = 'rgba(100, 116, 139, 0.35)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.restore();
        }
        ctx.fillStyle = '#E2E8F0';
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 11. Cardinal Wall Labels
    const labels = room.wall_labels ?? {
      top: 'CHARLIE WALL',
      bottom: 'ALPHA WALL (ENTRANCE)',
      left: 'DELTA WALL',
      right: 'BETA WALL',
    };
    ctx.fillStyle = '#475569';
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${labels.top} (${room.width_cm} cm / ${W_u} u)`, CANVAS_W / 2, WALL_THICK / 2);
    ctx.fillText(
      `${labels.bottom} (${room.width_cm} cm / ${W_u} u)`,
      CANVAS_W / 2,
      CANVAS_H - WALL_THICK / 2
    );

    ctx.save();
    ctx.translate(WALL_THICK / 2, CANVAS_H / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(`${labels.left} (${room.length_cm} cm / ${L_u} u)`, 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(CANVAS_W - WALL_THICK / 2, CANVAS_H / 2);
    ctx.rotate(Math.PI / 2);
    ctx.fillText(`${labels.right} (${room.length_cm} cm / ${L_u} u)`, 0, 0);
    ctx.restore();

    onCanvasReady?.(canvas);
  }, [onCanvasReady, showFanOverlay, layoutData, overlaps, beddingStyleOverride]);

  return (
    <div className="relative flex w-full items-center justify-center bg-[#FAF7F0] p-4 sm:p-5">
      <canvas
        ref={canvasRef}
        data-testid="photorealistic-ceiling-canvas"
        aria-label={`Photorealistic 90-degree top-down ceiling view of the ${layoutData.room.width_cm} by ${layoutData.room.length_cm} cm bedroom`}
        className={`${
          compact ? 'max-h-[580px]' : 'max-h-[760px]'
        } w-auto max-w-full rounded border border-[#DFDFDF] shadow-xs`}
      />
    </div>
  );
};
