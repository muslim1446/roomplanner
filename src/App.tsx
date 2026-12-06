import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  CheckCircle2,
  Compass,
  Download,
  Grid2x2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { PhotorealisticCeilingCanvas } from './components/PhotorealisticCeilingCanvas';
import { CartesianCoordinateMap } from './components/CartesianCoordinateMap';
import { ScientificAnalysisSection } from './components/ScientificAnalysisSection';
import { PlacementLedger } from './components/PlacementLedger';
import { SnakeTileGuide } from './components/SnakeTileGuide';
import { PossibilityUniverseTab } from './components/PossibilityUniverseTab';
import { RoomIntakeConfigurator } from './components/RoomIntakeConfigurator';
import { BeddingPatternBar } from './components/BeddingPatternBar';
import {
  BUILDING_CODES,
} from './data/standardsDatabase';
import type { BeddingStyle, CustomRoomProjectConfig } from './types/roomConfig';
import { solveCustomRoomProject } from './utils/universalSolver';
import { FLOOR_FINISH_LABELS, createBlankRoomConfig } from './utils/projectDefaults';
import {
  loadLastScreen,
  loadProject,
  saveLastScreen,
  saveProject,
} from './utils/projectPersistence';
import {
  initWebGPUAccelerator,
  tryLoadPublicLaptopWeights,
} from './utils/civilNetAI';

type AppTab = 'optimal' | 'universe';
type ViewMode = 'split' | 'ceiling' | 'cartesian';
type UnitMode = 'units' | 'cm';

export default function App() {
  const [activeConfig, setActiveConfig] = useState<CustomRoomProjectConfig>(() => {
    return loadProject() ?? createBlankRoomConfig();
  });
  const [hasProject, setHasProject] = useState<boolean>(() => loadProject() !== null);
  const [screen, setScreen] = useState<'builder' | 'results'>(() => {
    const project = loadProject();
    return project && loadLastScreen() === 'results' ? 'results' : 'builder';
  });
  const [beddingPattern, setBeddingPattern] = useState<BeddingStyle>(
    () => activeConfig.furniture.find((f) => f.category === 'sleep')?.beddingStyle ?? 'plain'
  );
  const [activeAppTab, setActiveAppTab] = useState<AppTab>('optimal');
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showFanOverlay, setShowFanOverlay] = useState<boolean>(true);
  const [showClearances, setShowClearances] = useState<boolean>(true);
  const [showAirflow, setShowAirflow] = useState<boolean>(true);
  const [showMoistureDaylight, setShowMoistureDaylight] = useState<boolean>(false);
  const [unitMode, setUnitMode] = useState<UnitMode>('units');
  const [aiRevision, setAiRevision] = useState<number>(0);

  useEffect(() => {
    let active = true;
    void initWebGPUAccelerator();
    void tryLoadPublicLaptopWeights().then((loaded) => {
      if (loaded && active) {
        setAiRevision((r) => r + 1);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const solvedProject = useMemo(
    () => (hasProject ? solveCustomRoomProject(activeConfig) : null),
    [activeConfig, hasProject, aiRevision]
  );
  const mainRank1 = solvedProject?.mainRank1 ?? null;
  const activeLayout = mainRank1?.layout;
  const activeRoom = activeLayout?.room;
  const activeMetrics = mainRank1?.evaluated.metrics;
  const activeCode = BUILDING_CODES[activeConfig.standards.codeStandard] ?? BUILDING_CODES.CUSTOM;

  const ceilingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cartesianSvgRef = useRef<SVGSVGElement | null>(null);

  const handleCeilingCanvasReady = useCallback((canvas: HTMLCanvasElement | null) => {
    ceilingCanvasRef.current = canvas;
  }, []);

  const handleGenerateProject = useCallback((nextConfig: CustomRoomProjectConfig) => {
    const solved = solveCustomRoomProject(nextConfig);
    if (!solved.mainRank1) {
      return {
        ok: false,
        error:
          solved.failureReason ??
          'Unable to place all furniture without overlaps or blocked doors. Increase room dimensions or adjust item clearances.',
      };
    }
    const nextBedStyle = nextConfig.furniture.find((f) => f.category === 'sleep')?.beddingStyle;
    if (nextBedStyle) {
      setBeddingPattern(nextBedStyle);
    }
    setActiveConfig(nextConfig);
    setHasProject(true);
    saveProject(nextConfig);
    saveLastScreen('results');
    setScreen('results');
    setSelectedId(null);
    setActiveAppTab('optimal');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return { ok: true, elapsedMs: solved.solveElapsedMs };
  }, []);

  const handleOpenBuilder = useCallback(() => {
    saveLastScreen('builder');
    setScreen('builder');
    setSelectedId(null);
  }, []);

  const handleViewPlan = useCallback(() => {
    saveLastScreen('results');
    setScreen('results');
    setSelectedId(null);
  }, []);

  const downloadCeilingPng = useCallback(() => {
    const canvas = ceilingCanvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    const slug = (activeConfig.templateName || activeConfig.id || 'room-plan')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    a.download = `${slug || 'room-plan'}-image-1-${beddingPattern}-ceiling-view.png`;
    a.click();
  }, [activeConfig.id, activeConfig.templateName, beddingPattern]);

  const downloadCartesianPng = useCallback(() => {
    const svgEl = cartesianSvgRef.current;
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(svgEl);
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const vb = svgEl.viewBox?.baseVal;
      const vbW = vb && vb.width > 0 ? vb.width : 1150;
      const vbH = vb && vb.height > 0 ? vb.height : 1525;
      const outW = 2300;
      const outH = Math.round((vbH / vbW) * outW);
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
        const slug = (activeConfig.templateName || activeConfig.id || 'room-plan')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        a.download = `${slug || 'room-plan'}-image-2-cartesian-map.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }, [activeConfig.id, activeConfig.templateName]);

  const jumpToOptimalSection = useCallback((sectionId: string) => {
    setActiveAppTab('optimal');
    requestAnimationFrame(() => {
      const el = document.getElementById(sectionId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }, []);

  const selectedItem =
    selectedId && activeLayout
      ? activeLayout.furniture.find((f) => f.id === selectedId) ?? null
      : null;

  const tileCm = activeRoom?.tile_cm ?? activeConfig.room.tile_cm;
  const hasGrid = tileCm > 0 && activeConfig.room.width_cm > 0 && activeConfig.room.length_cm > 0;
  const gridLabel = hasGrid
    ? `${Number((activeConfig.room.width_cm / tileCm).toFixed(2))} × ${Number(
        (activeConfig.room.length_cm / tileCm).toFixed(2)
      )} ${FLOOR_FINISH_LABELS[activeConfig.room.floorFinish].toLowerCase()} grid (${tileCm} cm module)`
    : 'Room measurements not set yet';
  const areaM2 =
    activeRoom?.area_m2 ??
    Number(((activeConfig.room.width_cm * activeConfig.room.length_cm) / 10000).toFixed(2));

  const collisionCount = mainRank1?.evaluated.overlaps.length ?? 0;

  if (screen === 'builder') {
    return (
      <RoomIntakeConfigurator
        currentConfig={activeConfig}
        hasGeneratedPlan={hasProject}
        onGenerateProject={handleGenerateProject}
        onViewPlan={hasProject ? handleViewPlan : undefined}
        onAiWeightsChanged={() => setAiRevision((r) => r + 1)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F7F7] text-[#111111]">
      {/* Strict 3-Zone Solid Catalog Header */}
      <header className="sticky top-0 z-30 border-b border-[#DFDFDF] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          {/* Zone 1: Scandinavian Brand Wordmark */}
          <a
            href="#deliverables"
            onClick={(e) => {
              e.preventDefault();
              jumpToOptimalSection('deliverables');
            }}
            className="inline-flex items-center gap-2.5 text-sm font-bold tracking-[-0.02em] text-[#111111] sm:text-base whitespace-nowrap shrink-0"
          >
            <span
              aria-hidden="true"
              className="relative flex h-8 w-10 items-center justify-center rounded-md bg-[#0058A3] text-[#FFDB00]"
            >
              <span className="flex h-5 w-8 items-center justify-center rounded-full bg-[#FFDB00] text-[#0058A3]">
                <Compass className="h-3.5 w-3.5 stroke-[2.4]" />
              </span>
            </span>
            <span>Room Planner</span>
          </a>

          {/* Zone 2: Section Anchor Links */}
          <nav
            aria-label="Primary studio sections"
            className="hidden items-center gap-6 text-[13px] font-semibold text-[#484848] md:flex"
          >
            <a
              href="#deliverables"
              onClick={(e) => {
                e.preventDefault();
                jumpToOptimalSection('deliverables');
              }}
              className="transition-colors hover:text-[#0058A3] whitespace-nowrap shrink-0"
            >
              Floor Plan
            </a>
            <a
              href="#snake-guide"
              onClick={(e) => {
                e.preventDefault();
                jumpToOptimalSection('snake-guide');
              }}
              className="transition-colors hover:text-[#0058A3] whitespace-nowrap shrink-0"
            >
              Assembly Guide
            </a>
            <a
              href="#scientific-analysis"
              onClick={(e) => {
                e.preventDefault();
                jumpToOptimalSection('scientific-analysis');
              }}
              className="transition-colors hover:text-[#0058A3] whitespace-nowrap shrink-0"
            >
              Room Check
            </a>
            <a
              href="#placement-ledger"
              onClick={(e) => {
                e.preventDefault();
                jumpToOptimalSection('placement-ledger');
              }}
              className="transition-colors hover:text-[#0058A3] whitespace-nowrap shrink-0"
            >
              4-Foot Table
            </a>
          </nav>

          {/* Zone 3: Primary Action */}
          <button
            type="button"
            onClick={
              activeAppTab === 'optimal'
                ? downloadCartesianPng
                : () => jumpToOptimalSection('deliverables')
            }
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0058A3] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#004F93] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0058A3] sm:px-5 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              Export<span className="hidden sm:inline"> Floor Map</span>
            </span>
          </button>
        </div>
      </header>

      <main>
        {/* Catalog Room Title Band & Key Figures */}
        <section className="border-b border-[#DFDFDF] bg-white px-4 py-6 sm:px-6 sm:py-7">
          <div className="mx-auto max-w-7xl">
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
              <div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-[#767676]">
                  <span>{gridLabel}</span>
                  <span aria-hidden="true" className="text-[#DFDFDF]">
                    /
                  </span>
                  <span className="tabular-nums">
                    {activeConfig.room.width_cm} × {activeConfig.room.length_cm} cm ({areaM2} m²)
                  </span>
                  <span aria-hidden="true" className="text-[#DFDFDF]">
                    /
                  </span>
                  <span>
                    {activeCode.name} ({activeCode.citation})
                  </span>
                </div>
                <h1 className="mt-2 max-w-3xl text-2xl font-bold tracking-[-0.025em] text-[#111111] sm:text-[32px] sm:leading-tight [text-wrap:balance]">
                  Your Room Plan &amp; Scaled Assembly Guide
                </h1>
              </div>

              <div className="grid grid-cols-3 gap-6 border-t border-[#DFDFDF] pt-4 text-left lg:border-t-0 lg:pt-0 lg:gap-8">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767676]">
                    Open Floor
                  </div>
                  <div className="mt-1 text-xl font-bold tracking-tight text-[#111111] tabular-nums">
                    {activeRoom?.open_floor_pct ?? 0}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767676]">
                    Main Walkway
                  </div>
                  <div className="mt-1 text-xl font-bold tracking-tight text-[#111111] tabular-nums">
                    {activeLayout?.engineering_metrics.delta_corridor_width_cm ?? 0} cm
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767676]">
                    Overlaps
                  </div>
                  <div className="mt-1 text-xl font-bold tracking-tight text-[#0058A3] tabular-nums">
                    {collisionCount} Found
                  </div>
                </div>
              </div>
            </div>

            {/* Catalog Workspace Switcher */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#DFDFDF] pt-5">
              <div
                role="tablist"
                aria-label="Room planner sections"
                className="inline-flex flex-wrap items-center gap-2"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeAppTab === 'optimal'}
                  onClick={() => setActiveAppTab('optimal')}
                  className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                    activeAppTab === 'optimal'
                      ? 'border-[#0058A3] bg-[#0058A3] text-white'
                      : 'border-[#DFDFDF] bg-white text-[#484848] hover:border-[#111111] hover:text-[#111111]'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Main Layout (#1)</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={activeAppTab === 'universe'}
                  onClick={() => setActiveAppTab('universe')}
                  className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                    activeAppTab === 'universe'
                      ? 'border-[#0058A3] bg-[#0058A3] text-white'
                      : 'border-[#DFDFDF] bg-white text-[#484848] hover:border-[#111111] hover:text-[#111111]'
                  }`}
                >
                  <Grid2x2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Compare 5 Good &amp; 5 Avoid</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={false}
                  onClick={handleOpenBuilder}
                  className="inline-flex items-center gap-2 rounded-full border border-[#DFDFDF] bg-[#FAF7F0] px-4 py-2 text-xs font-bold text-[#111111] transition-colors whitespace-nowrap hover:border-[#0058A3]"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Edit Room</span>
                </button>
              </div>

            </div>
          </div>
        </section>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeAppTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            {activeAppTab === 'universe' ? (
              <PossibilityUniverseTab
                rank1Metrics={activeMetrics}
                approvedBlueprints={solvedProject?.approvedAlternates ?? []}
                badScienceBlueprints={solvedProject?.badScienceSets ?? []}
                roomLabel={`${activeConfig.room.width_cm} × ${activeConfig.room.length_cm} cm room`}
              />
            ) : activeLayout && mainRank1 ? (
              <>
                <section id="deliverables" className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-8">
                  {/* View & Overlay Toolbar */}
                  <div className="mb-4 flex flex-col justify-between gap-3 rounded-xl border border-[#DFDFDF] bg-white p-3 sm:flex-row sm:items-center">
                    <div
                      role="tablist"
                      aria-label="Render view mode"
                      className="inline-flex flex-wrap items-center gap-1 rounded-full bg-[#F7F7F7] p-1"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={viewMode === 'split'}
                        onClick={() => setViewMode('split')}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                          viewMode === 'split'
                            ? 'bg-[#111111] text-white'
                            : 'text-[#484848] hover:text-[#111111]'
                        }`}
                      >
                        Side by Side
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={viewMode === 'ceiling'}
                        onClick={() => setViewMode('ceiling')}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                          viewMode === 'ceiling'
                            ? 'bg-[#111111] text-white'
                            : 'text-[#484848] hover:text-[#111111]'
                        }`}
                      >
                        Image 1: Ceiling View
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={viewMode === 'cartesian'}
                        onClick={() => setViewMode('cartesian')}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                          viewMode === 'cartesian'
                            ? 'bg-[#111111] text-white'
                            : 'text-[#484848] hover:text-[#111111]'
                        }`}
                      >
                        Image 2: Tile Grid Map
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {viewMode !== 'ceiling' && (
                        <>
                          <button
                            type="button"
                            aria-pressed={showClearances}
                            onClick={() => setShowClearances((v) => !v)}
                            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                              showClearances
                                ? 'border-[#0058A3] bg-[#0058A3]/10 text-[#0058A3]'
                                : 'border-[#DFDFDF] bg-white text-[#484848] hover:border-[#111111] hover:text-[#111111]'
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
                                : 'border-[#DFDFDF] bg-white text-[#484848] hover:border-[#111111] hover:text-[#111111]'
                            }`}
                          >
                            Airflow &amp; Fan
                          </button>
                          <button
                            type="button"
                            aria-pressed={showMoistureDaylight}
                            onClick={() => setShowMoistureDaylight((v) => !v)}
                            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                              showMoistureDaylight
                                ? 'border-[#0058A3] bg-[#0058A3]/10 text-[#0058A3]'
                                : 'border-[#DFDFDF] bg-white text-[#484848] hover:border-[#111111] hover:text-[#111111]'
                            }`}
                          >
                            Moisture &amp; Light
                          </button>
                          <button
                            type="button"
                            onClick={() => setUnitMode((u) => (u === 'units' ? 'cm' : 'units'))}
                            className="rounded-full border border-[#DFDFDF] bg-white px-3 py-1.5 text-xs font-semibold text-[#484848] transition-colors hover:border-[#111111] hover:text-[#111111] whitespace-nowrap shrink-0 tabular-nums"
                          >
                            Grid: {unitMode === 'units' ? 'Units' : 'cm'}
                          </button>
                        </>
                      )}
                      {viewMode !== 'cartesian' && (
                        <button
                          type="button"
                          aria-pressed={showFanOverlay}
                          onClick={() => setShowFanOverlay((v) => !v)}
                          className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            showFanOverlay
                              ? 'border-[#0058A3] bg-[#0058A3]/10 text-[#0058A3]'
                              : 'border-[#DFDFDF] bg-white text-[#484848] hover:border-[#111111] hover:text-[#111111]'
                          }`}
                        >
                          Ceiling Fan
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Furniture Quick-Focus Selector & Docked Inspector */}
                  <div className="mb-5 rounded-xl border border-[#DFDFDF] bg-white p-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1.5 text-xs font-bold text-[#767676]">Inspect Item</span>
                      {activeLayout.furniture.map((item) => {
                        const active = selectedId === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setSelectedId(active ? null : item.id)}
                            className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                              active
                                ? 'border-[#0058A3] bg-[#0058A3] text-white'
                                : 'border-[#DFDFDF] bg-[#FAF7F0] text-[#484848] hover:border-[#111111] hover:text-[#111111]'
                            }`}
                          >
                            {item.short_label}
                          </button>
                        );
                      })}
                    </div>

                    {selectedItem && (
                      <div className="mt-3 flex flex-col justify-between gap-3 border-t border-[#DFDFDF] pt-3 sm:flex-row sm:items-center">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-[#111111]">
                              {selectedItem.name}
                            </span>
                            <span className="text-xs text-[#767676] tabular-nums">
                              {selectedItem.w_cm} × {selectedItem.h_cm} × {selectedItem.z_cm} cm,
                              Faces {selectedItem.front_dir}
                            </span>
                          </div>
                          <div className="mt-1 text-xs text-[#484848] tabular-nums">
                            {selectedItem.corners
                              .map(
                                (c, i) => `F${i + 1}: (${c.x_u}, ${c.y_u}) [${c.x_cm}×${c.y_cm} cm]`
                              )
                              .join(', ')}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => jumpToOptimalSection('snake-guide')}
                            className="inline-flex items-center gap-1 rounded-full bg-[#0058A3] px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#004F93] whitespace-nowrap shrink-0"
                          >
                            <span>Assembly Steps</span>
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedId(null)}
                            aria-label="Clear selected furniture"
                            className="inline-flex items-center gap-1 rounded-full border border-[#DFDFDF] bg-white px-3 py-1.5 text-xs font-semibold text-[#484848] hover:border-[#111111] hover:text-[#111111] whitespace-nowrap shrink-0"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Clear</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Dual Studio Canvases */}
                  <div
                    className={`grid gap-6 ${
                      viewMode === 'split' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    {viewMode !== 'cartesian' && (
                      <div className="flex flex-col overflow-hidden rounded-xl border border-[#DFDFDF] bg-white">
                        <div className="flex flex-col justify-between border-b border-[#DFDFDF] px-5 py-4 lg:min-h-[164px]">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <h2 className="text-sm font-bold text-[#111111]">
                                Image 1: Top-Down Ceiling View
                              </h2>
                              <p className="mt-0.5 text-xs text-[#767676]">
                                Overhead camera view on {tileCm} × {tileCm} cm{' '}
                                {activeConfig.room.floorFinish.replace('_', ' ')} floor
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

                          <div className="mt-3 border-t border-[#DFDFDF] pt-3">
                            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#767676]">
                              Bed Comforter Pattern (Applied to Image &amp; PNG Download)
                            </div>
                            <BeddingPatternBar
                              value={beddingPattern}
                              onChange={setBeddingPattern}
                              ariaLabel="Choose bed comforter pattern for Image 1"
                              compact
                            />
                          </div>
                        </div>
                        <div className="flex-1">
                          <PhotorealisticCeilingCanvas
                            onCanvasReady={handleCeilingCanvasReady}
                            showFanOverlay={showFanOverlay}
                            compact={viewMode === 'split'}
                            layoutData={activeLayout}
                            beddingStyleOverride={beddingPattern}
                          />
                        </div>
                      </div>
                    )}

                    {viewMode !== 'ceiling' && (
                      <div className="flex flex-col overflow-hidden rounded-xl border border-[#DFDFDF] bg-white">
                        <div className="flex flex-col justify-between border-b border-[#DFDFDF] px-5 py-4 lg:min-h-[164px]">
                          <div className="flex items-start justify-between gap-4">
                            <div>
                              <h2 className="text-sm font-bold text-[#111111]">
                                Image 2: Scaled Tile Grid Map
                              </h2>
                              <p className="mt-0.5 text-xs text-[#767676]">
                                {gridLabel}, click any item on map to inspect its 4 floor corners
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

                          <div className="mt-3 border-t border-[#DFDFDF] pt-3">
                            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#767676]">
                              Map Zone Key (F1 Bottom-Left to F4 Top-Left)
                            </div>
                            <div className="flex flex-wrap items-center gap-3 py-1 text-[11px] font-medium text-[#484848]">
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className="h-2.5 w-2.5 rounded-[3px] border border-[#1D4ED8] bg-[#1D4ED8]/15"
                                  aria-hidden="true"
                                />
                                Sleep Area
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className="h-2.5 w-2.5 rounded-[3px] border border-[#B45309] bg-[#B45309]/15"
                                  aria-hidden="true"
                                />
                                Book Storage
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className="h-2.5 w-2.5 rounded-[3px] border border-[#475569] bg-[#475569]/15"
                                  aria-hidden="true"
                                />
                                Clothing
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className="h-2.5 w-2.5 rounded-[3px] border border-[#0284C7] bg-[#0284C7]/15"
                                  aria-hidden="true"
                                />
                                Study &amp; Airflow
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className="h-2.5 w-2.5 rounded-[3px] border border-[#6D28D9] bg-[#6D28D9]/15"
                                  aria-hidden="true"
                                />
                                Low Cabinet
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="flex-1">
                          <CartesianCoordinateMap
                            svgRef={cartesianSvgRef}
                            selectedId={selectedId}
                            onSelectItem={setSelectedId}
                            showClearances={showClearances}
                            showAirflow={showAirflow}
                            showMoistureDaylight={showMoistureDaylight}
                            unitMode={unitMode}
                            compact={viewMode === 'split'}
                            layoutData={activeLayout}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </section>

                <SnakeTileGuide
                  selectedId={selectedId}
                  onSelectItem={setSelectedId}
                  layoutData={activeLayout}
                />

                <ScientificAnalysisSection
                  layoutData={activeLayout}
                  narrative={mainRank1.narrative}
                />

                <PlacementLedger
                  selectedId={selectedId}
                  onSelectItem={setSelectedId}
                  layoutData={activeLayout}
                />

                <section
                  id="specifications"
                  aria-labelledby="specs-heading"
                  className="mx-auto max-w-7xl px-4 pb-14 pt-4 sm:px-6"
                >
                  <div className="rounded-xl border border-[#DFDFDF] bg-white p-6 sm:p-8">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#767676]">
                      Room &amp; Furniture Specifications
                    </p>
                    <h2
                      id="specs-heading"
                      className="mt-1 text-xl font-bold tracking-[-0.02em] text-[#111111] sm:text-2xl"
                    >
                      Verified Room Measurements and Furniture List
                    </h2>
                    <div className="mt-6 grid grid-cols-1 gap-8 border-t border-[#DFDFDF] pt-6 text-sm text-[#484848] md:grid-cols-2">
                      <div>
                        <h3 className="text-sm font-bold text-[#111111]">
                          Room Walls &amp; Fixed Parts
                        </h3>
                        <ul className="mt-3 divide-y divide-[#DFDFDF] leading-relaxed">
                          <li className="py-2.5">
                            Tile Scale: 1 unit = {tileCm} × {tileCm} cm floor tile ({tileCm * tileCm}{' '}
                            cm²), Room = {activeConfig.room.width_cm} × {activeConfig.room.length_cm}{' '}
                            cm ({areaM2} m², ceiling {activeConfig.room.ceiling_cm} cm).
                          </li>
                          {activeConfig.windows.map((w) => (
                            <li key={w.id} className="py-2.5">
                              {w.label} ({w.wall} wall, facing {w.compassFacing}): {w.width_cm} cm
                              wide at {w.offset_cm} cm offset, {w.sill_cm} cm sill, {w.height_cm} cm
                              window height.
                            </li>
                          ))}
                          {activeConfig.doors.map((d) => (
                            <li key={d.id} className="py-2.5">
                              {d.label} ({d.wall} wall): {d.width_cm} cm wide at {d.offset_cm} cm
                              offset, swing {d.swing.replace('_', ' ')}.
                            </li>
                          ))}
                          {activeConfig.sockets.map((s) => (
                            <li key={s.id} className="py-2.5">
                              {s.label} ({s.wall} wall): offset {s.offset_cm} cm, height{' '}
                              {s.height_cm} cm.
                            </li>
                          ))}
                          {activeConfig.fans.map((f) => (
                            <li key={f.id} className="py-2.5">
                              {f.label}: ({f.x_cm}, {f.y_cm}) cm, {f.blade_diameter_cm} cm blade
                              span.
                            </li>
                          ))}
                          {activeConfig.acUnits.map((ac) => (
                            <li key={ac.id} className="py-2.5">
                              {ac.label} ({ac.wall} wall): {ac.width_cm} cm wide, cool air reach{' '}
                              {ac.throw_cm} cm.
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div>
                        <h3 className="text-sm font-bold text-[#111111]">
                          Furniture List ({activeConfig.furniture.length} Items)
                        </h3>
                        <ul className="mt-3 divide-y divide-[#DFDFDF] leading-relaxed">
                          {activeConfig.furniture.map((f) => (
                            <li key={f.id} className="py-2.5">
                              <span className="font-bold text-[#111111]">{f.name}:</span>{' '}
                              <span className="tabular-nums">
                                {f.width_cm} × {f.length_cm} × {f.height_cm} cm
                              </span>{' '}
                              (front space {f.clearance_cm} cm
                              {f.moistureSensitivity !== 'none'
                                ? `, moisture sensitivity: ${f.moistureSensitivity.replace('_', ' ')}`
                                : ''}
                              {f.needsPower ? `, max cord ${f.maxCord_cm} cm` : ''}).
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                </section>
              </>
            ) : (
              <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
                <div className="rounded-xl border border-[#DFDFDF] bg-white p-6 text-[#111111]">
                  <h2 className="text-lg font-bold text-[#111111]">
                    {hasProject ? 'Layout Geometry Needs Adjustment' : 'No room plan yet'}
                  </h2>
                  <p className="mt-2 text-sm text-[#484848]">
                    {hasProject
                      ? solvedProject?.failureReason ??
                        'No valid overlap-free layout exists for the current room and furniture sizes.'
                      : 'Open the guided builder to enter your room measurements, openings, power points, and furniture. Your progress is saved as you go.'}
                  </p>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={handleOpenBuilder}
                      className="rounded-full bg-[#0058A3] px-5 py-2 text-xs font-bold text-white hover:bg-[#004F93]"
                    >
                      {hasProject ? 'Edit Room Settings' : 'Start the Guided Builder'}
                    </button>
                  </div>
                </div>
              </section>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="border-t border-[#DFDFDF] bg-white px-4 py-6 text-xs text-[#767676] sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <span>
            Room Planner · {activeConfig.room.width_cm || '—'} × {activeConfig.room.length_cm || '—'} cm · {gridLabel}
          </span>
          <span className="tabular-nums">
            Floor module: {tileCm > 0 ? `${tileCm.toFixed(1)} cm` : 'not set'} · Origin (0, 0){' '}
            {activeConfig.room.wallLabels.bottom} / {activeConfig.room.wallLabels.left}
          </span>
        </div>
      </footer>
    </div>
  );
}
