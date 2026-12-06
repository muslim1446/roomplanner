import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Download, LayoutGrid } from 'lucide-react';
import {
  APPROVED_ALTERNATE_BLUEPRINTS,
  BAD_SCIENCE_BLUEPRINTS,
  EvaluatedArrangement,
  MAIN_PAGE_RANK_1_METRICS,
} from '../utils/arrangementUniverse';
import type { ExperimentMetrics } from '../data/curatedLayouts';
import type { BeddingStyle } from '../types/roomConfig';
import { PhotorealisticCeilingCanvas } from './PhotorealisticCeilingCanvas';
import { CartesianCoordinateMap } from './CartesianCoordinateMap';
import { BeddingPatternBar } from './BeddingPatternBar';

type OptionTab = 'approved' | 'bad_science';

interface PossibilityUniverseTabProps {
  rank1Metrics?: ExperimentMetrics;
  approvedBlueprints?: EvaluatedArrangement[];
  badScienceBlueprints?: EvaluatedArrangement[];
  roomLabel?: string;
}

const BlueprintRealRenderCard: React.FC<{
  item: EvaluatedArrangement;
  beddingPattern: BeddingStyle;
  onChangeBeddingPattern: (pattern: BeddingStyle) => void;
  showFanOverlay: boolean;
  showClearances: boolean;
  showAirflow: boolean;
  showMoistureDaylight: boolean;
  unitMode: 'units' | 'cm';
}> = ({
  item,
  beddingPattern,
  onChangeBeddingPattern,
  showFanOverlay,
  showClearances,
  showAirflow,
  showMoistureDaylight,
  unitMode,
}) => {
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const m = item.metrics;
  const isApproved = item.group === 'approved';
  const tileCm = item.layout.room.tile_cm || 40;

  const downloadCeilingPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${item.group}-rank-${item.rank}-${beddingPattern}-image-1-ceiling.png`;
    a.click();
  };

  const downloadCartesianPng = () => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(svgEl);
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const outW = 1840;
      const outH = 2440;
      const offscreen = document.createElement('canvas');
      offscreen.width = outW;
      offscreen.height = outH;
      const ctx = offscreen.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, outW, outH);
        ctx.drawImage(img, 0, 0, outW, outH);
        const pngUrl = offscreen.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${item.group}-rank-${item.rank}-image-2-cartesian.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  return (
    <article
      data-testid={`blueprint-card-${item.id}`}
      className={`overflow-hidden rounded-xl border bg-white ${
        isApproved ? 'border-[#DFDFDF]' : 'border-red-200'
      }`}
    >
      <div
        className={`border-b px-5 py-5 sm:px-6 ${
          isApproved ? 'border-[#DFDFDF] bg-[#FAF7F0]' : 'border-red-200/80 bg-red-50/45'
        }`}
      >
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {isApproved ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[#0058A3]" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
              )}
              <h3 className="text-base font-bold tracking-[-0.015em] text-[#111111] sm:text-lg">
                {item.title}
              </h3>
              <span className="text-xs font-medium text-[#767676] tabular-nums">
                (0 Overlaps, Doors Clear)
              </span>
            </div>
            <p className="mt-1.5 max-w-4xl text-sm leading-relaxed text-[#484848]">
              {item.summary}
            </p>
          </div>

          <div className="shrink-0 rounded-xl border border-[#DFDFDF] bg-white px-4 py-2.5 text-left lg:text-right">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#767676]">
              Layout Score
            </div>
            <div
              className={`mt-0.5 text-xl font-bold tabular-nums ${
                m.scienceScore >= 90 ? 'text-[#0058A3]' : 'text-red-700'
              }`}
            >
              {m.scienceScore} / 100
            </div>
          </div>
        </div>

        {/* Hairline 6-Metric Bar */}
        <div className="mt-4 grid grid-cols-2 divide-y divide-[#DFDFDF] overflow-hidden rounded-xl border border-[#DFDFDF] bg-white sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-[#767676]">Window Clear / Light</div>
            <div
              className={`mt-0.5 text-xs font-bold tabular-nums ${
                m.windowUnobstructedPct >= 88 ? 'text-[#0058A3]' : 'text-red-700'
              }`}
            >
              {m.windowUnobstructedPct}%, {m.ubblLightPct}% light
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-[#767676]">Fan Speed / Cooling</div>
            <div
              className={`mt-0.5 text-xs font-bold tabular-nums ${
                m.fanAirspeedMs >= 1.0 ? 'text-[#111111]' : 'text-red-700'
              }`}
            >
              {m.fanAirspeedMs} m/s, -{m.effectiveCoolingC}°C
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-[#767676]">Book Storage Humidity</div>
            <div
              className={`mt-0.5 text-xs font-bold tabular-nums ${
                m.maxBookRhPct <= 65.0 ? 'text-[#0058A3]' : 'text-red-700'
              }`}
            >
              {m.maxBookRhPct}% RH {m.maxBookRhPct > 65 ? '(Mold Risk)' : '(Dry)'}
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-[#767676]">Bed Area Humidity</div>
            <div
              className={`mt-0.5 text-xs font-bold tabular-nums ${
                m.bedMoistureRhPct <= 73.5 ? 'text-[#111111]' : 'text-red-700'
              }`}
            >
              {m.bedMoistureRhPct}% RH
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-[#767676]">Desk Light / Cord</div>
            <div
              className={`mt-0.5 text-xs font-bold tabular-nums ${
                m.cableDistanceCm <= 85 &&
                m.deskIlluminanceLux >= 120 &&
                m.deskIlluminanceLux <= 2000
                  ? 'text-[#111111]'
                  : 'text-red-700'
              }`}
            >
              {m.deskIlluminanceLux.toLocaleString()} lx, {m.cableDistanceCm} cm
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-[#767676]">Bed Foot View</div>
            <div
              className={`mt-0.5 text-xs font-bold tabular-nums ${
                !m.feetFaceWardrobe ? 'text-[#0058A3]' : 'text-red-700'
              }`}
            >
              {m.feetFaceWardrobe ? 'Faces Wardrobe' : 'Open Floor'}
            </div>
          </div>
        </div>

        {item.violations.length > 0 && (
          <ul className="mt-3.5 space-y-1.5 text-xs text-red-950">
            {item.violations.map((v, i) => (
              <li key={i} className="leading-relaxed">
                <strong className="font-bold">
                  [{v.discipline}] {v.title}:
                </strong>{' '}
                {v.detail}
              </li>
            ))}
          </ul>
        )}
      </div>

      {selectedItemId &&
        (() => {
          const sel = item.layout.furniture.find((f) => f.id === selectedItemId);
          if (!sel) return null;
          return (
            <div className="mx-5 mt-5 flex flex-col justify-between gap-2 rounded-xl border border-[#0058A3]/30 bg-[#0058A3]/[0.05] px-4 py-3 sm:flex-row sm:items-center">
              <div>
                <div className="text-xs font-bold text-[#111111]">{sel.name}</div>
                <div className="mt-0.5 text-[11px] text-[#484848] tabular-nums">
                  {sel.corners
                    .map((c, idx) => `F${idx + 1}: (${c.x_u}, ${c.y_u}) [${c.x_cm}×${c.y_cm} cm]`)
                    .join(', ')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItemId(null)}
                className="self-start rounded-full border border-[#DFDFDF] bg-white px-3.5 py-1 text-xs font-semibold text-[#484848] hover:border-[#111111] sm:self-auto whitespace-nowrap shrink-0"
              >
                Clear
              </button>
            </div>
          );
        })()}

      <div className="grid grid-cols-1 gap-6 p-5 sm:p-6 lg:grid-cols-2">
        <div className="flex flex-col overflow-hidden rounded-xl border border-[#DFDFDF] bg-white">
          <div className="flex flex-col justify-between border-b border-[#DFDFDF] px-4 py-3.5 lg:min-h-[144px]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-[#111111]">
                  Image 1: Top-Down Ceiling View
                </h4>
                <p className="mt-0.5 text-xs text-[#767676]">
                  {isApproved ? `Good Layout #${item.rank}` : `Avoid Layout #${item.rank}`}, true-to-scale render
                </p>
              </div>
              <button
                type="button"
                onClick={downloadCeilingPng}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#DFDFDF] bg-[#FAF7F0] px-3.5 py-1.5 text-xs font-bold text-[#111111] transition-colors hover:border-[#111111] hover:bg-[#F0ECE1] whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Save Image 1
              </button>
            </div>
            <div className="mt-2.5 border-t border-[#DFDFDF] pt-2.5">
              <BeddingPatternBar
                value={beddingPattern}
                onChange={onChangeBeddingPattern}
                ariaLabel={`Bed comforter pattern for ${item.title}`}
                compact
              />
            </div>
          </div>
          <PhotorealisticCeilingCanvas
            layoutData={item.layout}
            overlaps={item.overlaps}
            onCanvasReady={(el) => {
              canvasRef.current = el;
            }}
            showFanOverlay={showFanOverlay}
            beddingStyleOverride={beddingPattern}
            compact
          />
        </div>

        <div className="flex flex-col overflow-hidden rounded-xl border border-[#DFDFDF] bg-white">
          <div className="flex flex-col justify-between border-b border-[#DFDFDF] px-4 py-3.5 lg:min-h-[144px]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-[#111111]">
                  Image 2: Scaled Tile Grid Map
                </h4>
                <p className="mt-0.5 text-xs text-[#767676]">
                  4-foot coordinates, click furniture to inspect corners
                </p>
              </div>
              <button
                type="button"
                onClick={downloadCartesianPng}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#DFDFDF] bg-[#FAF7F0] px-3.5 py-1.5 text-xs font-bold text-[#111111] transition-colors hover:border-[#111111] hover:bg-[#F0ECE1] whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Save Image 2
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-3 border-t border-[#DFDFDF] pt-2.5 text-[11px] font-medium text-[#484848]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] border border-[#1D4ED8] bg-[#1D4ED8]/15" aria-hidden="true" />
                Sleep
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] border border-[#B45309] bg-[#B45309]/15" aria-hidden="true" />
                Books
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] border border-[#475569] bg-[#475569]/15" aria-hidden="true" />
                Clothing
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] border border-[#0284C7] bg-[#0284C7]/15" aria-hidden="true" />
                Study &amp; Airflow
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] border border-[#6D28D9] bg-[#6D28D9]/15" aria-hidden="true" />
                Cabinet
              </span>
            </div>
          </div>
          <CartesianCoordinateMap
            svgRef={svgRef}
            layoutData={item.layout}
            overlaps={item.overlaps}
            selectedId={selectedItemId}
            onSelectItem={setSelectedItemId}
            showClearances={showClearances}
            showAirflow={showAirflow}
            showMoistureDaylight={showMoistureDaylight}
            unitMode={unitMode}
            compact
            legendStatusNote={`Scale: 1 unit = ${tileCm}x${tileCm} cm, Window Clear: ${m.windowUnobstructedPct}%, Max Book RH: ${m.maxBookRhPct}%, Cord: ${m.cableDistanceCm} cm`}
          />
        </div>
      </div>
    </article>
  );
};

export const PossibilityUniverseTab: React.FC<PossibilityUniverseTabProps> = ({
  rank1Metrics = MAIN_PAGE_RANK_1_METRICS,
  approvedBlueprints = APPROVED_ALTERNATE_BLUEPRINTS,
  badScienceBlueprints = BAD_SCIENCE_BLUEPRINTS,
  roomLabel = 'Active Project Layouts',
}) => {
  const [activeOption, setActiveOption] = useState<OptionTab>('approved');
  const [beddingPattern, setBeddingPattern] = useState<BeddingStyle>('minecraft');
  const [showFanOverlay, setShowFanOverlay] = useState<boolean>(true);
  const [showClearances, setShowClearances] = useState<boolean>(true);
  const [showAirflow, setShowAirflow] = useState<boolean>(true);
  const [showMoistureDaylight, setShowMoistureDaylight] = useState<boolean>(true);
  const [unitMode, setUnitMode] = useState<'units' | 'cm'>('units');

  const items = activeOption === 'approved' ? approvedBlueprints : badScienceBlueprints;

  return (
    <section
      aria-labelledby="possibilities-heading"
      className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-8"
    >
      <div className="mb-6 rounded-xl border border-[#DFDFDF] bg-white p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0058A3]">
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              Layout Comparison ({roomLabel})
            </p>
            <h2
              id="possibilities-heading"
              className="mt-1.5 text-2xl font-bold tracking-[-0.02em] text-[#111111]"
            >
              Top 5 Good Layouts and 5 Layouts to Avoid
            </h2>
            <p className="mt-2 max-w-4xl text-sm leading-relaxed text-[#484848]">
              Every layout here fits all furniture with zero overlaps and clear door swings, then
              checks window light, ceiling fan airflow, humidity around books (65% RH mold limit),
              desk brightness, and wall socket reach.
            </p>
          </div>

          <div className="shrink-0 rounded-xl border border-[#DFDFDF] bg-[#FAF7F0] px-4 py-3">
            <div className="text-xs font-bold text-[#111111]">Main Page Layout = Rank #1</div>
            <div className="mt-1 text-xs text-[#484848] tabular-nums">
              Score <strong className="text-[#0058A3]">{rank1Metrics.scienceScore}/100</strong>,{' '}
              {rank1Metrics.fanAirspeedMs} m/s (-{rank1Metrics.effectiveCoolingC}°C),{' '}
              {rank1Metrics.maxBookRhPct}% RH
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col justify-between gap-4 border-t border-[#DFDFDF] pt-4 lg:flex-row lg:items-center">
          <div
            role="tablist"
            aria-label="Layout comparison categories"
            className="inline-flex flex-wrap gap-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeOption === 'approved'}
              onClick={() => setActiveOption('approved')}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                activeOption === 'approved'
                  ? 'border-[#0058A3] bg-[#0058A3] text-white'
                  : 'border-[#DFDFDF] bg-white text-[#484848] hover:border-[#111111] hover:text-[#111111]'
              }`}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              5 Good Layouts (#2 to #5, #1 on Main Page)
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeOption === 'bad_science'}
              onClick={() => setActiveOption('bad_science')}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                activeOption === 'bad_science'
                  ? 'border-red-700 bg-red-700 text-white'
                  : 'border-red-200 bg-white text-red-700 hover:bg-red-50'
              }`}
            >
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              5 Layouts to Avoid
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-pressed={showFanOverlay}
              onClick={() => setShowFanOverlay((v) => !v)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                showFanOverlay
                  ? 'border-[#0058A3] bg-[#0058A3]/10 text-[#0058A3]'
                  : 'border-[#DFDFDF] bg-white text-[#484848]'
              }`}
            >
              Ceiling Fan
            </button>
            <button
              type="button"
              aria-pressed={showClearances}
              onClick={() => setShowClearances((v) => !v)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                showClearances
                  ? 'border-[#0058A3] bg-[#0058A3]/10 text-[#0058A3]'
                  : 'border-[#DFDFDF] bg-white text-[#484848]'
              }`}
            >
              Clearances
            </button>
            <button
              type="button"
              aria-pressed={showAirflow}
              onClick={() => setShowAirflow((v) => !v)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                showAirflow
                  ? 'border-[#0058A3] bg-[#0058A3]/10 text-[#0058A3]'
                  : 'border-[#DFDFDF] bg-white text-[#484848]'
              }`}
            >
              Airflow
            </button>
            <button
              type="button"
              aria-pressed={showMoistureDaylight}
              onClick={() => setShowMoistureDaylight((v) => !v)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                showMoistureDaylight
                  ? 'border-[#0058A3] bg-[#0058A3]/10 text-[#0058A3]'
                  : 'border-[#DFDFDF] bg-white text-[#484848]'
              }`}
            >
              Moisture &amp; Light
            </button>
            <button
              type="button"
              onClick={() => setUnitMode((u) => (u === 'units' ? 'cm' : 'units'))}
              className="rounded-full border border-[#DFDFDF] bg-white px-3 py-1.5 text-xs font-semibold text-[#484848] hover:border-[#111111] whitespace-nowrap shrink-0 tabular-nums"
            >
              Grid: {unitMode === 'units' ? 'Units' : 'cm'}
            </button>
          </div>
        </div>

        <div className="mt-4 border-t border-[#DFDFDF] pt-4">
          <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#767676]">
            Bed Comforter Pattern Across All Cards
          </div>
          <BeddingPatternBar
            value={beddingPattern}
            onChange={setBeddingPattern}
            ariaLabel="Bed comforter pattern for all layouts"
            compact
          />
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={activeOption}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="space-y-8"
        >
          {items.map((item) => (
            <BlueprintRealRenderCard
              key={item.id}
              item={item}
              beddingPattern={beddingPattern}
              onChangeBeddingPattern={setBeddingPattern}
              showFanOverlay={showFanOverlay}
              showClearances={showClearances}
              showAirflow={showAirflow}
              showMoistureDaylight={showMoistureDaylight}
              unitMode={unitMode}
            />
          ))}
        </motion.div>
      </AnimatePresence>
    </section>
  );
};
