import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  BEDDING_PATTERN_OPTIONS,
  BUILDING_CODES,
  CLIMATE_PRESETS,
  FURNITURE_CATALOG_PRESETS,
  UNIVERSAL_BED_DATABASE,
  createPreservedMalaysiaTemplateConfig,
  createStarterTemplates,
} from '../data/standardsDatabase';
import {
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
import { auditRoomFeasibility } from '../utils/universalPhysics';
import { formatCmWithTiles, parseLengthInput } from '../utils/unitParser';
import { BeddingPatternBar } from './BeddingPatternBar';

interface RoomIntakeConfiguratorProps {
  currentConfig: CustomRoomProjectConfig;
  onGenerateProject: (nextConfig: CustomRoomProjectConfig) => {
    ok: boolean;
    error?: string;
    elapsedMs?: number;
  };
  onRestorePreserved: () => void;
}

type GuideStep = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

const STEP_META: { id: Exclude<GuideStep, 0>; short: string; question: string; subtitle: string }[] = [
  {
    id: 1,
    short: 'Grid & Floor',
    question: 'First, what floor grid and building code fit your home?',
    subtitle: 'Pick your local standard, tile size, and floor surface.',
  },
  {
    id: 2,
    short: 'Room Size',
    question: 'How big is your room?',
    subtitle: 'Type in cm, meters, feet & inches (like 9\'2"), or floor tiles.',
  },
  {
    id: 3,
    short: 'Walls',
    question: 'Which walls face outside or damp rooms?',
    subtitle: 'This helps keep books, bedding, and wooden furniture dry.',
  },
  {
    id: 4,
    short: 'Doors',
    question: 'Where do doors open into your room?',
    subtitle: 'We protect every door swing path automatically. Need to add another door?',
  },
  {
    id: 5,
    short: 'Windows',
    question: 'Where does natural light and fresh air enter?',
    subtitle: 'Check window position and sill height so low cabinets fit neatly underneath.',
  },
  {
    id: 6,
    short: 'Power & Air',
    question: 'Where are your wall sockets, fans, or AC units?',
    subtitle: 'Keeps study desk cords tidy and places your bed under steady airflow.',
  },
  {
    id: 7,
    short: 'Climate',
    question: 'Who uses this room and what is the local weather like?',
    subtitle: 'Sets humidity safety limits, walkway widths, and sleep ergonomics.',
  },
  {
    id: 8,
    short: 'Your Bed',
    question: 'Let us pick your bed size and bedding style.',
    subtitle: 'Choose from international mattress sizes or add a second bed if needed.',
  },
  {
    id: 9,
    short: 'Furniture',
    question: 'What storage, desk, or extra pieces go in this room?',
    subtitle: 'Tap to add IKEA-style staples or custom pieces, then add more or continue.',
  },
  {
    id: 10,
    short: 'Confirm',
    question: 'Everything looks ready. Shall we build your room plans?',
    subtitle: 'Review your checklist below, then press Build My Room Plan.',
  },
];

const SmartMeasureInput: React.FC<{
  id: string;
  label: string;
  valueCm: number;
  tileCm: number;
  minCm?: number;
  maxCm?: number;
  standardCm?: number;
  standardLabel?: string;
  onChangeCm: (cm: number) => void;
}> = ({
  id,
  label,
  valueCm,
  tileCm,
  minCm = 1,
  maxCm = 2000,
  standardCm,
  standardLabel,
  onChangeCm,
}) => {
  const [draft, setDraft] = useState<string>(`${valueCm} cm`);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    setDraft(`${valueCm} cm`);
    setError(null);
  }, [valueCm]);

  const commitValue = (rawText: string) => {
    setDraft(rawText);
    const parsed = parseLengthInput(rawText, 'cm', tileCm, {
      minCm,
      maxCm,
      allowUnknownStandard: standardCm,
      standardNote: standardLabel,
    });
    if (parsed.ok && parsed.cm !== null) {
      setError(null);
      onChangeCm(parsed.cm);
    } else {
      setError(parsed.error ?? 'Invalid measurement');
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-semibold text-[#111111]">
          {label}
        </label>
        {standardCm !== undefined && (
          <button
            type="button"
            onClick={() => commitValue(`${standardCm} cm`)}
            className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-[#0058A3] hover:underline"
          >
            Std {standardCm}cm
          </button>
        )}
      </div>
      <input
        id={id}
        type="text"
        value={draft}
        onChange={(e) => commitValue(e.target.value)}
        placeholder="e.g. 280 cm, 2.8 m, 7 tiles"
        className={`mt-1.5 w-full rounded border bg-white px-3 py-2 text-sm text-[#111111] tabular-nums focus:outline-2 focus:outline-[#0058A3] ${
          error ? 'border-red-600 bg-red-50/40' : 'border-[#DFDFDF]'
        }`}
      />
      {error ? (
        <p className="mt-1 text-[11px] font-medium text-red-700">{error}</p>
      ) : (
        <p className="mt-1 text-[11px] text-[#767676] tabular-nums">
          {formatCmWithTiles(valueCm, tileCm)}
        </p>
      )}
    </div>
  );
};

const LiveShellPreviewSvg: React.FC<{ config: CustomRoomProjectConfig }> = ({ config }) => {
  const { width_cm, length_cm, exteriorWetWalls } = config.room;
  const maxDim = Math.max(width_cm, length_cm, 100);
  const scale = 230 / maxDim;
  const wPx = Math.max(60, width_cm * scale);
  const hPx = Math.max(60, length_cm * scale);
  const pad = 34;
  const vw = wPx + pad * 2;
  const vh = hPx + pad * 2;

  const mapX = (cm: number) => pad + cm * scale;
  const mapY = (cm: number) => pad + (length_cm - cm) * scale;

  return (
    <svg
      viewBox={`0 0 ${vw} ${vh}`}
      className="mx-auto max-h-[260px] w-full select-none rounded border border-[#DFDFDF] bg-[#FAF7F0]"
      role="img"
      aria-label="Live architectural shell preview of configured room walls, doors, windows, outlets, and fans"
    >
      <rect x={pad} y={pad} width={wPx} height={hPx} fill="#FFFFFF" stroke="#111111" strokeWidth={2} />

      {exteriorWetWalls.left && (
        <line x1={pad - 3} y1={pad} x2={pad - 3} y2={pad + hPx} stroke="#0058A3" strokeWidth={3} strokeDasharray="4 3" />
      )}
      {exteriorWetWalls.right && (
        <line x1={pad + wPx + 3} y1={pad} x2={pad + wPx + 3} y2={pad + hPx} stroke="#0058A3" strokeWidth={3} strokeDasharray="4 3" />
      )}
      {exteriorWetWalls.top && (
        <line x1={pad} y1={pad - 3} x2={pad + wPx} y2={pad - 3} stroke="#0058A3" strokeWidth={3} strokeDasharray="4 3" />
      )}
      {exteriorWetWalls.bottom && (
        <line x1={pad} y1={pad + hPx + 3} x2={pad + wPx} y2={pad + hPx + 3} stroke="#0058A3" strokeWidth={3} strokeDasharray="4 3" />
      )}

      {config.windows.map((w) => {
        const isV = w.wall === 'left' || w.wall === 'right';
        const x = isV ? (w.wall === 'left' ? pad - 5 : pad + wPx - 3) : mapX(w.offset_cm);
        const y = isV ? mapY(w.offset_cm + w.width_cm) : w.wall === 'top' ? pad - 5 : pad + hPx - 3;
        const rw = isV ? 8 : Math.max(8, w.width_cm * scale);
        const rh = isV ? Math.max(8, w.width_cm * scale) : 8;
        return <rect key={w.id} x={x} y={y} width={rw} height={rh} fill="#7DD3FC" stroke="#0058A3" strokeWidth={1.5} />;
      })}

      {config.doors.map((d) => {
        const isV = d.wall === 'left' || d.wall === 'right';
        const x = isV ? (d.wall === 'left' ? pad - 4 : pad + wPx - 3) : mapX(d.offset_cm);
        const y = isV ? mapY(d.offset_cm + d.width_cm) : d.wall === 'top' ? pad - 4 : pad + hPx - 3;
        const rw = isV ? 7 : Math.max(8, d.width_cm * scale);
        const rh = isV ? Math.max(8, d.width_cm * scale) : 7;
        return (
          <rect
            key={d.id}
            x={x}
            y={y}
            width={rw}
            height={rh}
            fill={d.emitsMoisture ? '#FCA5A5' : '#FFDB00'}
            stroke={d.emitsMoisture ? '#B91C1C' : '#92400E'}
            strokeWidth={1.5}
          />
        );
      })}

      {config.sockets.map((s) => {
        const cx = s.wall === 'left' ? pad : s.wall === 'right' ? pad + wPx : mapX(s.offset_cm);
        const cy = s.wall === 'bottom' ? pad + hPx : s.wall === 'top' ? pad : mapY(s.offset_cm);
        return <circle key={s.id} cx={cx} cy={cy} r={4} fill="#DC2626" stroke="#FFFFFF" strokeWidth={1} />;
      })}

      {config.fans.map((f) => (
        <g key={f.id}>
          <circle
            cx={mapX(f.x_cm)}
            cy={mapY(f.y_cm)}
            r={Math.max(8, (f.blade_diameter_cm / 2) * scale)}
            fill="rgba(0,88,163,0.08)"
            stroke="#0058A3"
            strokeDasharray="3 3"
            strokeWidth={1}
          />
          <circle cx={mapX(f.x_cm)} cy={mapY(f.y_cm)} r={3.5} fill="#0058A3" />
        </g>
      ))}

      {config.acUnits.map((ac) => {
        const isV = ac.wall === 'left' || ac.wall === 'right';
        const x = isV ? (ac.wall === 'left' ? pad : pad + wPx - 7) : mapX(ac.offset_cm);
        const y = isV ? mapY(ac.offset_cm + ac.width_cm) : ac.wall === 'top' ? pad : pad + hPx - 7;
        const rw = isV ? 7 : Math.max(10, ac.width_cm * scale);
        const rh = isV ? Math.max(10, ac.width_cm * scale) : 7;
        return <rect key={ac.id} x={x} y={y} width={rw} height={rh} fill="#E0F2FE" stroke="#0058A3" strokeWidth={1.5} />;
      })}

      {config.pillars.map((p) => (
        <rect
          key={p.id}
          x={mapX(p.x_cm)}
          y={mapY(p.y_cm + p.length_cm)}
          width={Math.max(6, p.width_cm * scale)}
          height={Math.max(6, p.length_cm * scale)}
          fill="#484848"
        />
      ))}

      <text x={vw / 2} y={pad - 12} textAnchor="middle" fontSize={9} fontWeight={700} fill="#111111">
        {config.room.wallLabels.top} ({width_cm} cm)
      </text>
      <text x={vw / 2} y={vh - 10} textAnchor="middle" fontSize={9} fontWeight={700} fill="#111111">
        {config.room.wallLabels.bottom} ({width_cm} cm)
      </text>
    </svg>
  );
};

// Animated Swedish flat-pack welcome illustration
const WelcomeIllustration: React.FC = () => (
  <svg
    viewBox="0 0 280 180"
    className="mx-auto w-full max-w-[260px]"
    role="img"
    aria-label="Animated room planning illustration"
  >
    <rect x="20" y="16" width="240" height="148" rx="8" fill="#FAF7F0" stroke="#DFDFDF" strokeWidth="1.5" />
    {/* Floor Grid */}
    {[68, 116, 164, 212].map((x) => (
      <line key={`vg-${x}`} x1={x} y1="16" x2={x} y2="164" stroke="#EBE5D8" strokeWidth="1" />
    ))}
    {[53, 90, 127].map((y) => (
      <line key={`hg-${y}`} x1="20" y1={y} x2="260" y2={y} stroke="#EBE5D8" strokeWidth="1" />
    ))}
    {/* Sliding flat-pack pieces */}
    <motion.rect
      initial={{ x: 160, opacity: 0 }}
      animate={{ x: 146, opacity: 1 }}
      transition={{ duration: 0.45, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
      y="40"
      width="98"
      height="74"
      rx="4"
      fill="#0058A3"
      fillOpacity="0.14"
      stroke="#0058A3"
      strokeWidth="2"
    />
    <motion.rect
      initial={{ y: 10, opacity: 0 }}
      animate={{ y: 26, opacity: 1 }}
      transition={{ duration: 0.4, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
      x="36"
      width="74"
      height="28"
      rx="3"
      fill="#FFDB00"
      fillOpacity="0.65"
      stroke="#B45309"
      strokeWidth="1.5"
    />
    <motion.rect
      initial={{ x: 20, opacity: 0 }}
      animate={{ x: 36, opacity: 1 }}
      transition={{ duration: 0.4, delay: 0.28, ease: [0.22, 1, 0.36, 1] }}
      y="108"
      width="56"
      height="38"
      rx="3"
      fill="#FFFFFF"
      stroke="#111111"
      strokeWidth="1.5"
    />
    <motion.circle
      initial={{ scale: 0.4, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: 0.35, delay: 0.36 }}
      cx="140"
      cy="90"
      r="16"
      fill="none"
      stroke="#0058A3"
      strokeDasharray="3 3"
      strokeWidth="1.5"
    />
    <circle cx="140" cy="90" r="4" fill="#0058A3" />
  </svg>
);

export const RoomIntakeConfigurator: React.FC<RoomIntakeConfiguratorProps> = ({
  currentConfig,
  onGenerateProject,
  onRestorePreserved,
}) => {
  const [draft, setDraft] = useState<CustomRoomProjectConfig>(() =>
    JSON.parse(JSON.stringify(currentConfig))
  );
  const [step, setStep] = useState<GuideStep>(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [confirmationNote, setConfirmationNote] = useState<string | null>(null);
  const [expandedFurnitureId, setExpandedFurnitureId] = useState<string | null>(null);

  const [selectedBedRegion, setSelectedBedRegion] = useState<string>('ALL');
  const [selectedBedKey, setSelectedBedKey] = useState<string>('US_QUEEN');
  const [selectedBedding, setSelectedBedding] = useState<BeddingStyle>('minecraft');
  const [selectedFurniturePreset, setSelectedFurniturePreset] = useState<string>('open_bookshelf');
  const [solveError, setSolveError] = useState<string | null>(null);

  const starterTemplates = useMemo(() => createStarterTemplates(), []);
  const audit = useMemo(() => auditRoomFeasibility(draft), [draft]);

  const goToStep = (next: GuideStep) => {
    setDirection(next >= step ? 1 : -1);
    setConfirmationNote(null);
    setStep(next);
  };

  const markModified = (updater: (prev: CustomRoomProjectConfig) => CustomRoomProjectConfig) => {
    setSolveError(null);
    setDraft((prev) => {
      const next = updater(prev);
      return { ...next, isPreservedTemplate: false, id: 'custom-user-room' };
    });
  };

  const loadTemplateAndStart = (tpl: CustomRoomProjectConfig, jumpStep: GuideStep = 1) => {
    setSolveError(null);
    setConfirmationNote(`Loaded ${tpl.templateName}. Ready to customize step by step.`);
    setDraft(JSON.parse(JSON.stringify(tpl)));
    if (tpl.isPreservedTemplate) {
      onRestorePreserved();
    }
    setDirection(1);
    setStep(jumpStep);
  };

  const applyClimatePreset = (presetId: ClimatePresetId) => {
    const p = CLIMATE_PRESETS[presetId];
    markModified((prev) => ({
      ...prev,
      standards: {
        ...prev.standards,
        climatePreset: presetId,
        ambientTemp_c: p.ambientTemp_c,
        ambientRh_pct: p.ambientRh_pct,
        windowPeakLux: p.windowPeakLux,
        paperMoldMaxRh_pct: p.paperMoldMaxRh_pct,
      },
    }));
    setConfirmationNote(`Climate set to ${p.name} (${p.ambientTemp_c}°C, ${p.ambientRh_pct}% RH).`);
  };

  const applyBuildingCode = (codeId: BuildingCodeId) => {
    const c = BUILDING_CODES[codeId];
    markModified((prev) => ({
      ...prev,
      standards: {
        ...prev.standards,
        codeStandard: codeId,
        corridorMin_cm: Math.max(prev.standards.corridorMin_cm, c.minCorridor_cm),
      },
    }));
    setConfirmationNote(`Standard updated to ${c.name}.`);
  };

  const applyAccessibility = (mode: AccessibilityMode) => {
    markModified((prev) => ({
      ...prev,
      standards: {
        ...prev.standards,
        accessibilityMode: mode,
        corridorMin_cm: mode === 'wheelchair_accessible' ? 95 : 75,
      },
    }));
  };

  const addBedFromDb = () => {
    const bedEntry = UNIVERSAL_BED_DATABASE.find((b) => b.key === selectedBedKey);
    if (!bedEntry) return;
    const count = draft.furniture.filter((f) => f.category === 'sleep').length + 1;
    const newBed: FurnitureRequestItem = {
      id: `bed_${Date.now()}_${count}`,
      name: `${bedEntry.label}${count > 1 ? ` #${count}` : ''}`,
      short_label: bedEntry.label.split(' (')[0],
      category: 'sleep',
      width_cm: bedEntry.width_cm,
      length_cm: bedEntry.length_cm,
      height_cm: bedEntry.defaultHeight_cm,
      clearance_cm: bedEntry.recommendedClearance_cm,
      moistureSensitivity: 'sleeper_breathing',
      orientationLock: 'any',
      needsPower: false,
      maxCord_cm: 0,
      needsDaylight: true,
      avoidDirectGlare: true,
      mustTouchWall: true,
      avoidWetWall: true,
      fitUnderWindowSill: true,
      beddingStyle: selectedBedding,
      bedStandardKey: bedEntry.key,
      notes: bedEntry.standardNote,
    };
    markModified((prev) => ({ ...prev, furniture: [...prev.furniture, newBed] }));
    setConfirmationNote(
      `Added ${newBed.short_label}! Want to add another bed, or press Continue to Furniture?`
    );
  };

  const addFurnitureFromPreset = (presetKeyOverride?: string) => {
    const key = presetKeyOverride ?? selectedFurniturePreset;
    const preset = FURNITURE_CATALOG_PRESETS.find((p) => p.presetKey === key);
    if (!preset) return;
    const idx = draft.furniture.length + 1;
    const newItem: FurnitureRequestItem = {
      id: `${preset.presetKey}_${Date.now()}_${idx}`,
      name: `${preset.short_label} #${idx}`,
      short_label: preset.short_label,
      category: preset.category,
      width_cm: preset.width_cm,
      length_cm: preset.length_cm,
      height_cm: preset.height_cm,
      clearance_cm: preset.clearance_cm,
      moistureSensitivity: preset.moistureSensitivity,
      orientationLock: preset.orientationLock,
      needsPower: preset.needsPower,
      maxCord_cm: preset.maxCord_cm,
      needsDaylight: preset.needsDaylight,
      avoidDirectGlare: preset.avoidDirectGlare,
      mustTouchWall: preset.mustTouchWall,
      avoidWetWall: preset.avoidWetWall,
      fitUnderWindowSill: preset.fitUnderWindowSill,
      notes: preset.notes,
    };
    markModified((prev) => ({ ...prev, furniture: [...prev.furniture, newItem] }));
    setExpandedFurnitureId(newItem.id);
    setConfirmationNote(`Added ${preset.short_label}! Add more items below, or continue when ready.`);
  };

  const addCustomBlankFurniture = () => {
    const idx = draft.furniture.length + 1;
    const item: FurnitureRequestItem = {
      id: `custom_${Date.now()}_${idx}`,
      name: `Custom Item #${idx}`,
      short_label: `Custom #${idx}`,
      category: 'custom',
      width_cm: 60,
      length_cm: 80,
      height_cm: 75,
      clearance_cm: 55,
      moistureSensitivity: 'none',
      orientationLock: 'any',
      needsPower: false,
      maxCord_cm: 0,
      needsDaylight: false,
      avoidDirectGlare: false,
      mustTouchWall: true,
      avoidWetWall: false,
      fitUnderWindowSill: true,
      notes: 'Custom dimension furniture piece',
    };
    markModified((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
    setExpandedFurnitureId(item.id);
    setConfirmationNote(`Added Custom Item #${idx}. Adjust its size below, or add more.`);
  };

  const filteredBeds =
    selectedBedRegion === 'ALL'
      ? UNIVERSAL_BED_DATABASE
      : UNIVERSAL_BED_DATABASE.filter((b) => b.region === selectedBedRegion);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const res = onGenerateProject(draft);
    if (!res.ok) {
      setSolveError(res.error ?? 'Could not find a collision-free layout.');
    } else {
      setSolveError(null);
    }
  };

  const tileCm = draft.room.tile_cm || 40;
  const activeStepInfo = STEP_META.find((s) => s.id === step);
  const progressPct = step === 0 ? 0 : Math.round((step / 10) * 100);

  // Quick curated IKEA-style staple catalog cards for Step 9
  const quickAddCatalog = [
    { key: 'ikea_pax_wardrobe', label: 'Clothing Wardrobe', size: '100 × 60 cm' },
    { key: 'open_bookshelf', label: 'Book Storage / Shelf', size: '80 × 35 cm' },
    { key: 'study_desk_120', label: 'Study / Work Desk', size: '120 × 60 cm' },
    { key: 'nightstand_45', label: 'Bedside Nightstand', size: '45 × 40 cm' },
    { key: 'low_dresser_140', label: 'Low Storage / Dresser', size: '140 × 50 cm' },
    { key: 'prayer_mat', label: 'Prayer / Floor Mat', size: '70 × 110 cm' },
  ];

  return (
    <section
      aria-labelledby="configurator-heading"
      className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10"
    >
      <AnimatePresence mode="wait">
        {step === 0 ? (
          <motion.div
            key="welcome-stage"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto max-w-4xl rounded-xl border border-[#DFDFDF] bg-white p-6 sm:p-10"
          >
            <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-12">
              <div className="md:col-span-7">
                <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0058A3]">
                  <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#FFDB00] ring-1 ring-[#0058A3]" />
                  <span>Hej! Room Planning Guide</span>
                </div>
                <h2
                  id="configurator-heading"
                  className="mt-2.5 text-3xl font-bold tracking-tight text-[#111111] sm:text-4xl [text-wrap:balance]"
                >
                  Design a calmer room, one simple step at a time.
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#484848] sm:text-base">
                  No confusing wall of boxes. We walk through your floor tiles, doors, windows,
                  sockets, climate, and furniture one question at a time, then build your top layout
                  plus 5 Good and 5 Avoid comparisons.
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => goToStep(1)}
                    className="inline-flex items-center gap-2 rounded-full bg-[#0058A3] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#004F93]"
                  >
                    <span>Start Step-by-Step Guide</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => goToStep(10)}
                    className="inline-flex items-center gap-2 rounded-full border border-[#DFDFDF] bg-[#FAF7F0] px-5 py-3 text-sm font-semibold text-[#111111] transition-colors hover:border-[#111111]"
                  >
                    <span>Review Current Room</span>
                  </button>
                </div>
              </div>

              <div className="md:col-span-5">
                <WelcomeIllustration />
              </div>
            </div>

            <div className="mt-8 border-t border-[#DFDFDF] pt-6">
              <div className="text-xs font-bold uppercase tracking-wider text-[#767676]">
                Or pick a pre-measured starter room to customize
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {starterTemplates.map((tpl) => {
                  const isCurrent = draft.id === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => loadTemplateAndStart(tpl, 1)}
                      className={`group flex flex-col justify-between rounded-lg border p-4 text-left transition-all ${
                        isCurrent
                          ? 'border-[#0058A3] bg-[#F0F6FC]'
                          : 'border-[#DFDFDF] bg-[#FAF7F0] hover:border-[#111111] hover:bg-white'
                      }`}
                    >
                      <div>
                        <div className="text-sm font-bold text-[#111111]">{tpl.templateName}</div>
                        <div className="mt-1 text-xs text-[#484848] tabular-nums">
                          {tpl.room.width_cm} × {tpl.room.length_cm} cm, {tpl.furniture.length} items
                        </div>
                      </div>
                      <div className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#0058A3]">
                        <span>Customize this room</span>
                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="guided-flow"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
          >
            {/* Minimal Progress Header */}
            <div className="mb-6 rounded-xl border border-[#DFDFDF] bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => goToStep(0)}
                    className="rounded-full border border-[#DFDFDF] bg-[#FAF7F0] px-3 py-1.5 text-xs font-semibold text-[#111111] hover:border-[#111111]"
                  >
                    Welcome
                  </button>
                  <span className="text-xs font-bold text-[#0058A3] tabular-nums">
                    Step {step} of 10
                  </span>
                  <span className="text-xs font-medium text-[#767676]">
                    {activeStepInfo?.short}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => loadTemplateAndStart(createPreservedMalaysiaTemplateConfig(), 1)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#DFDFDF] bg-white px-3 py-1.5 text-xs font-semibold text-[#484848] hover:border-[#111111] hover:text-[#111111]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset 7×10 Bedroom
                </button>
              </div>

              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#EFEFEF]">
                <motion.div
                  className="h-full rounded-full bg-[#0058A3]"
                  initial={false}
                  animate={{ width: `${progressPct}%` }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                />
              </div>

              {/* Compact Quick Jump Bar */}
              <div className="mt-3 flex flex-wrap gap-1.5">
                {STEP_META.map((m) => {
                  const active = step === m.id;
                  const visited = m.id < step;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => goToStep(m.id)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        active
                          ? 'bg-[#0058A3] text-white'
                          : visited
                          ? 'bg-[#FAF7F0] text-[#111111] hover:bg-[#EFECE4]'
                          : 'bg-[#F7F7F7] text-[#767676] hover:text-[#111111]'
                      }`}
                    >
                      {visited && <Check className="h-3 w-3 text-[#0058A3]" aria-hidden="true" />}
                      <span>
                        {m.id}. {m.short}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2-Column Split: Active Conversational Step Card + Live Room Shell Preview */}
            <form
              onSubmit={handleSubmit}
              className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
            >
              <div className="lg:col-span-8">
                <div className="overflow-hidden rounded-xl border border-[#DFDFDF] bg-white p-6 sm:p-8">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={step}
                      initial={{ opacity: 0, x: direction * 24 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: direction * -24 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <div className="border-b border-[#EFEFEF] pb-4">
                        <div className="text-xs font-bold uppercase tracking-wider text-[#0058A3]">
                          Question {step} of 10
                        </div>
                        <h3
                          id="configurator-heading"
                          className="mt-1 text-2xl font-bold tracking-tight text-[#111111]"
                        >
                          {activeStepInfo?.question}
                        </h3>
                        <p className="mt-1 text-sm text-[#484848]">{activeStepInfo?.subtitle}</p>
                      </div>

                      {confirmationNote && (
                        <motion.div
                          initial={{ opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="mt-4 flex items-center gap-2 rounded-lg border border-[#0058A3]/25 bg-[#F0F6FC] px-4 py-2.5 text-xs font-semibold text-[#004F93]"
                        >
                          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{confirmationNote}</span>
                        </motion.div>
                      )}

                      {/* STEP 1: GRID, FLOOR & CODE */}
                      {step === 1 && (
                        <div className="mt-6 space-y-6">
                          <div>
                            <label
                              htmlFor="building-code"
                              className="text-xs font-bold uppercase tracking-wider text-[#767676]"
                            >
                              1. Local Building Standard
                            </label>
                            <select
                              id="building-code"
                              value={draft.standards.codeStandard}
                              onChange={(e) => applyBuildingCode(e.target.value as BuildingCodeId)}
                              className="mt-2 w-full rounded border border-[#DFDFDF] bg-white px-3.5 py-2.5 text-sm font-medium text-[#111111] focus:outline-2 focus:outline-[#0058A3]"
                            >
                              {Object.values(BUILDING_CODES).map((bc) => (
                                <option key={bc.id} value={bc.id}>
                                  {bc.name} ({bc.citation})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <div className="text-xs font-bold uppercase tracking-wider text-[#767676]">
                              2. Floor Tile Grid Size
                            </div>
                            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                              {[30, 40, 45, 60].map((sz) => {
                                const active = draft.room.tile_cm === sz;
                                return (
                                  <button
                                    key={sz}
                                    type="button"
                                    onClick={() => {
                                      markModified((p) => ({
                                        ...p,
                                        room: { ...p.room, tile_cm: sz },
                                      }));
                                      setConfirmationNote(`Floor tile set to ${sz} × ${sz} cm.`);
                                    }}
                                    className={`rounded-lg border p-3 text-left transition-all ${
                                      active
                                        ? 'border-[#0058A3] bg-[#F0F6FC]'
                                        : 'border-[#DFDFDF] bg-[#FAF7F0] hover:border-[#111111]'
                                    }`}
                                  >
                                    <div className="text-sm font-bold text-[#111111] tabular-nums">
                                      {sz} × {sz} cm
                                    </div>
                                    <div className="mt-0.5 text-[11px] text-[#767676]">
                                      {sz === 40 ? 'Standard Tile' : sz === 60 ? 'Large Format' : 'Square Grid'}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                            <div className="mt-3 max-w-xs">
                              <SmartMeasureInput
                                id="room-tile"
                                label="Or type custom tile size"
                                valueCm={draft.room.tile_cm}
                                tileCm={draft.room.tile_cm}
                                minCm={15}
                                maxCm={120}
                                standardCm={40}
                                onChangeCm={(cm) =>
                                  markModified((p) => ({ ...p, room: { ...p.room, tile_cm: cm } }))
                                }
                              />
                            </div>
                          </div>

                          <div>
                            <div className="text-xs font-bold uppercase tracking-wider text-[#767676]">
                              3. Floor Surface Finish
                            </div>
                            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                              {(
                                [
                                  { id: 'porcelain_tile', label: 'Porcelain Tile' },
                                  { id: 'wood_plank', label: 'Wood Plank' },
                                  { id: 'tatami_mat', label: 'Tatami Mat' },
                                  { id: 'polished_concrete', label: 'Concrete' },
                                ] as { id: FloorFinishType; label: string }[]
                              ).map((fin) => {
                                const active = draft.room.floorFinish === fin.id;
                                return (
                                  <button
                                    key={fin.id}
                                    type="button"
                                    onClick={() => {
                                      markModified((p) => ({
                                        ...p,
                                        room: { ...p.room, floorFinish: fin.id },
                                      }));
                                      setConfirmationNote(`Floor finish set to ${fin.label}.`);
                                    }}
                                    className={`rounded-lg border px-3 py-2.5 text-xs font-semibold transition-all ${
                                      active
                                        ? 'border-[#0058A3] bg-[#0058A3] text-white'
                                        : 'border-[#DFDFDF] bg-white text-[#111111] hover:border-[#111111]'
                                    }`}
                                  >
                                    {fin.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* STEP 2: ROOM DIMENSIONS */}
                      {step === 2 && (
                        <div className="mt-6 space-y-6">
                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                            <SmartMeasureInput
                              id="room-width"
                              label="Room Width (Left to Right)"
                              valueCm={draft.room.width_cm}
                              tileCm={tileCm}
                              minCm={150}
                              maxCm={1200}
                              standardCm={280}
                              onChangeCm={(cm) =>
                                markModified((p) => ({ ...p, room: { ...p.room, width_cm: cm } }))
                              }
                            />
                            <SmartMeasureInput
                              id="room-length"
                              label="Room Length (Front to Back)"
                              valueCm={draft.room.length_cm}
                              tileCm={tileCm}
                              minCm={150}
                              maxCm={1200}
                              standardCm={400}
                              onChangeCm={(cm) =>
                                markModified((p) => ({ ...p, room: { ...p.room, length_cm: cm } }))
                              }
                            />
                            <SmartMeasureInput
                              id="room-ceiling"
                              label="Ceiling Height"
                              valueCm={draft.room.ceiling_cm}
                              tileCm={tileCm}
                              minCm={200}
                              maxCm={600}
                              standardCm={280}
                              onChangeCm={(cm) =>
                                markModified((p) => ({ ...p, room: { ...p.room, ceiling_cm: cm } }))
                              }
                            />
                          </div>

                          <div className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-4">
                            <div className="text-xs font-bold text-[#111111]">
                              Live Measurement Confirmation
                            </div>
                            <p className="mt-1 text-sm text-[#484848] tabular-nums">
                              Your room is{' '}
                              <strong className="text-[#111111]">
                                {draft.room.width_cm} × {draft.room.length_cm} cm
                              </strong>{' '}
                              ({audit.roomAreaM2} m²), which equals{' '}
                              <strong className="text-[#0058A3]">
                                {(draft.room.width_cm / tileCm).toFixed(1)} ×{' '}
                                {(draft.room.length_cm / tileCm).toFixed(1)} tiles
                              </strong>
                              .
                            </p>
                          </div>
                        </div>
                      )}

                      {/* STEP 3: WALL LABELS & WET EXTERIOR WALLS */}
                      {step === 3 && (
                        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                          {(['top', 'bottom', 'left', 'right'] as WallSide[]).map((side) => (
                            <div
                              key={side}
                              className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-4"
                            >
                              <label
                                htmlFor={`wall-label-${side}`}
                                className="block text-xs font-bold capitalize text-[#111111]"
                              >
                                {side} Wall Label
                              </label>
                              <input
                                id={`wall-label-${side}`}
                                type="text"
                                value={draft.room.wallLabels[side]}
                                onChange={(e) =>
                                  markModified((p) => ({
                                    ...p,
                                    room: {
                                      ...p.room,
                                      wallLabels: { ...p.room.wallLabels, [side]: e.target.value },
                                    },
                                  }))
                                }
                                className="mt-1.5 w-full rounded border border-[#DFDFDF] bg-white px-3 py-2 text-xs font-medium text-[#111111]"
                              />
                              <label className="mt-3 flex items-center gap-2 text-xs font-medium text-[#484848]">
                                <input
                                  type="checkbox"
                                  checked={draft.room.exteriorWetWalls[side]}
                                  onChange={(e) =>
                                    markModified((p) => ({
                                      ...p,
                                      room: {
                                        ...p.room,
                                        exteriorWetWalls: {
                                          ...p.room.exteriorWetWalls,
                                          [side]: e.target.checked,
                                        },
                                      },
                                    }))
                                  }
                                />
                                Outside rain wall or shared bathroom wall
                              </label>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* STEP 4: DOORS + ADD ANOTHER */}
                      {step === 4 && (
                        <div className="mt-6 space-y-4">
                          {draft.doors.map((d, idx) => (
                            <div
                              key={d.id}
                              className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-4"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <input
                                  type="text"
                                  aria-label={`Door ${idx + 1} label`}
                                  value={d.label}
                                  onChange={(e) =>
                                    markModified((p) => ({
                                      ...p,
                                      doors: p.doors.map((x) =>
                                        x.id === d.id ? { ...x, label: e.target.value } : x
                                      ),
                                    }))
                                  }
                                  className="rounded border border-[#DFDFDF] bg-white px-2.5 py-1.5 text-xs font-bold text-[#111111]"
                                />
                                <button
                                  type="button"
                                  aria-label={`Remove ${d.label}`}
                                  onClick={() => {
                                    markModified((p) => ({
                                      ...p,
                                      doors: p.doors.filter((x) => x.id !== d.id),
                                    }));
                                    setConfirmationNote(`Removed ${d.label}.`);
                                  }}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Remove
                                </button>
                              </div>
                              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                <div>
                                  <label className="text-[11px] font-semibold text-[#767676]">
                                    Wall
                                  </label>
                                  <select
                                    aria-label={`${d.label} wall`}
                                    value={d.wall}
                                    onChange={(e) =>
                                      markModified((p) => ({
                                        ...p,
                                        doors: p.doors.map((x) =>
                                          x.id === d.id
                                            ? { ...x, wall: e.target.value as WallSide }
                                            : x
                                        ),
                                      }))
                                    }
                                    className="mt-1.5 w-full rounded border border-[#DFDFDF] bg-white px-2.5 py-2 text-xs"
                                  >
                                    <option value="bottom">Bottom Wall</option>
                                    <option value="top">Top Wall</option>
                                    <option value="left">Left Wall</option>
                                    <option value="right">Right Wall</option>
                                  </select>
                                </div>
                                <SmartMeasureInput
                                  id={`door-off-${d.id}`}
                                  label="Offset"
                                  valueCm={d.offset_cm}
                                  tileCm={tileCm}
                                  minCm={0}
                                  maxCm={1000}
                                  onChangeCm={(cm) =>
                                    markModified((p) => ({
                                      ...p,
                                      doors: p.doors.map((x) =>
                                        x.id === d.id ? { ...x, offset_cm: cm } : x
                                      ),
                                    }))
                                  }
                                />
                                <SmartMeasureInput
                                  id={`door-wid-${d.id}`}
                                  label="Width"
                                  valueCm={d.width_cm}
                                  tileCm={tileCm}
                                  minCm={55}
                                  maxCm={240}
                                  standardCm={90}
                                  onChangeCm={(cm) =>
                                    markModified((p) => ({
                                      ...p,
                                      doors: p.doors.map((x) =>
                                        x.id === d.id ? { ...x, width_cm: cm } : x
                                      ),
                                    }))
                                  }
                                />
                                <div>
                                  <label className="text-[11px] font-semibold text-[#767676]">
                                    Swing
                                  </label>
                                  <select
                                    aria-label={`${d.label} swing`}
                                    value={d.swing}
                                    onChange={(e) =>
                                      markModified((p) => ({
                                        ...p,
                                        doors: p.doors.map((x) =>
                                          x.id === d.id
                                            ? { ...x, swing: e.target.value as DoorSwingType }
                                            : x
                                        ),
                                      }))
                                    }
                                    className="mt-1.5 w-full rounded border border-[#DFDFDF] bg-white px-2.5 py-2 text-xs"
                                  >
                                    <option value="inward_left">Inward-Left</option>
                                    <option value="inward_right">Inward-Right</option>
                                    <option value="outward">Outward</option>
                                    <option value="sliding">Sliding</option>
                                    <option value="unused_closed">Unused / Closed</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="text-[11px] font-semibold text-[#767676]">
                                    Type
                                  </label>
                                  <select
                                    aria-label={`${d.label} role`}
                                    value={d.role}
                                    onChange={(e) =>
                                      markModified((p) => ({
                                        ...p,
                                        doors: p.doors.map((x) =>
                                          x.id === d.id
                                            ? {
                                                ...x,
                                                role: e.target.value as DoorRoleType,
                                                emitsMoisture:
                                                  e.target.value === 'bathroom_ensuite',
                                              }
                                            : x
                                        ),
                                      }))
                                    }
                                    className="mt-1.5 w-full rounded border border-[#DFDFDF] bg-white px-2.5 py-2 text-xs"
                                  >
                                    <option value="main_entrance">Main Entrance</option>
                                    <option value="bathroom_ensuite">Bathroom (Wet)</option>
                                    <option value="balcony_patio">Balcony / Patio</option>
                                    <option value="closet_alcove">Built-in Closet</option>
                                  </select>
                                </div>
                              </div>
                            </div>
                          ))}

                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-[#0058A3]/40 bg-white p-4">
                            <span className="text-xs font-medium text-[#484848]">
                              Does this room have another door (ensuite, balcony, or second entry)?
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const num = draft.doors.length + 1;
                                const freeWall: WallSide =
                                  (['right', 'top', 'left', 'bottom'] as WallSide[]).find(
                                    (w) => !draft.doors.some((existing) => existing.wall === w)
                                  ) ?? 'right';
                                markModified((p) => ({
                                  ...p,
                                  doors: [
                                    ...p.doors,
                                    {
                                      id: `door_${Date.now()}`,
                                      label: `Door #${num}`,
                                      wall: freeWall,
                                      offset_cm: 20,
                                      width_cm: 88,
                                      height_cm: 205,
                                      swing: 'inward_left',
                                      role: 'balcony_patio',
                                      emitsMoisture: false,
                                    },
                                  ],
                                }));
                                setConfirmationNote(
                                  `Added Door #${num} on the ${freeWall} wall! Adjust it above or continue to Windows.`
                                );
                              }}
                              className="inline-flex items-center gap-1.5 rounded-full border border-[#0058A3] bg-white px-4 py-1.5 text-xs font-semibold text-[#0058A3] hover:bg-[#F0F6FC]"
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              Add Another Door
                            </button>
                          </div>
                        </div>
                      )}

                      {/* STEP 5: WINDOWS + ADD ANOTHER */}
                      {step === 5 && (
                        <div className="mt-6 space-y-4">
                          {draft.windows.map((w, idx) => (
                            <div
                              key={w.id}
                              className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-4"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <input
                                  type="text"
                                  aria-label={`Window ${idx + 1} label`}
                                  value={w.label}
                                  onChange={(e) =>
                                    markModified((p) => ({
                                      ...p,
                                      windows: p.windows.map((x) =>
                                        x.id === w.id ? { ...x, label: e.target.value } : x
                                      ),
                                    }))
                                  }
                                  className="rounded border border-[#DFDFDF] bg-white px-2.5 py-1.5 text-xs font-bold text-[#111111]"
                                />
                                <button
                                  type="button"
                                  aria-label={`Remove ${w.label}`}
                                  onClick={() => {
                                    markModified((p) => ({
                                      ...p,
                                      windows: p.windows.filter((x) => x.id !== w.id),
                                    }));
                                    setConfirmationNote(`Removed ${w.label}.`);
                                  }}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Remove
                                </button>
                              </div>
                              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                <div>
                                  <label className="text-[11px] font-semibold text-[#767676]">
                                    Wall
                                  </label>
                                  <select
                                    aria-label={`${w.label} wall`}
                                    value={w.wall}
                                    onChange={(e) =>
                                      markModified((p) => ({
                                        ...p,
                                        windows: p.windows.map((x) =>
                                          x.id === w.id
                                            ? { ...x, wall: e.target.value as WallSide }
                                            : x
                                        ),
                                      }))
                                    }
                                    className="mt-1.5 w-full rounded border border-[#DFDFDF] bg-white px-2.5 py-2 text-xs"
                                  >
                                    <option value="left">Left Wall</option>
                                    <option value="right">Right Wall</option>
                                    <option value="top">Top Wall</option>
                                    <option value="bottom">Bottom Wall</option>
                                  </select>
                                </div>
                                <SmartMeasureInput
                                  id={`win-off-${w.id}`}
                                  label="Offset From Start"
                                  valueCm={w.offset_cm}
                                  tileCm={tileCm}
                                  minCm={0}
                                  maxCm={1000}
                                  onChangeCm={(cm) =>
                                    markModified((p) => ({
                                      ...p,
                                      windows: p.windows.map((x) =>
                                        x.id === w.id ? { ...x, offset_cm: cm } : x
                                      ),
                                    }))
                                  }
                                />
                                <SmartMeasureInput
                                  id={`win-wid-${w.id}`}
                                  label="Width"
                                  valueCm={w.width_cm}
                                  tileCm={tileCm}
                                  minCm={30}
                                  maxCm={500}
                                  standardCm={104}
                                  onChangeCm={(cm) =>
                                    markModified((p) => ({
                                      ...p,
                                      windows: p.windows.map((x) =>
                                        x.id === w.id ? { ...x, width_cm: cm } : x
                                      ),
                                    }))
                                  }
                                />
                                <SmartMeasureInput
                                  id={`win-sill-${w.id}`}
                                  label="Sill Height"
                                  valueCm={w.sill_cm}
                                  tileCm={tileCm}
                                  minCm={0}
                                  maxCm={210}
                                  standardCm={90}
                                  onChangeCm={(cm) =>
                                    markModified((p) => ({
                                      ...p,
                                      windows: p.windows.map((x) =>
                                        x.id === w.id ? { ...x, sill_cm: cm } : x
                                      ),
                                    }))
                                  }
                                />
                                <SmartMeasureInput
                                  id={`win-h-${w.id}`}
                                  label="Opening Height"
                                  valueCm={w.height_cm}
                                  tileCm={tileCm}
                                  minCm={30}
                                  maxCm={260}
                                  standardCm={150}
                                  onChangeCm={(cm) =>
                                    markModified((p) => ({
                                      ...p,
                                      windows: p.windows.map((x) =>
                                        x.id === w.id ? { ...x, height_cm: cm } : x
                                      ),
                                    }))
                                  }
                                />
                                <div>
                                  <label className="text-[11px] font-semibold text-[#767676]">
                                    Openable Type
                                  </label>
                                  <select
                                    aria-label={`${w.label} openability`}
                                    value={w.openability}
                                    onChange={(e) =>
                                      markModified((p) => ({
                                        ...p,
                                        windows: p.windows.map((x) =>
                                          x.id === w.id
                                            ? {
                                                ...x,
                                                openability: e.target.value as WindowOpenability,
                                              }
                                            : x
                                        ),
                                      }))
                                    }
                                    className="mt-1.5 w-full rounded border border-[#DFDFDF] bg-white px-2.5 py-2 text-xs"
                                  >
                                    <option value="casement_100">Casement (100% Open)</option>
                                    <option value="sliding_50">Sliding (50% Open)</option>
                                    <option value="awning_40">Awning (40% Open)</option>
                                    <option value="fixed_0">Fixed Glass (0% Vent)</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="text-[11px] font-semibold text-[#767676]">
                                    Facing
                                  </label>
                                  <select
                                    aria-label={`${w.label} compass facing`}
                                    value={w.compassFacing}
                                    onChange={(e) =>
                                      markModified((p) => ({
                                        ...p,
                                        windows: p.windows.map((x) =>
                                          x.id === w.id
                                            ? {
                                                ...x,
                                                compassFacing: e.target.value as CompassFacing,
                                              }
                                            : x
                                        ),
                                      }))
                                    }
                                    className="mt-1.5 w-full rounded border border-[#DFDFDF] bg-white px-2.5 py-2 text-xs"
                                  >
                                    {(
                                      ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as CompassFacing[]
                                    ).map((cf) => (
                                      <option key={cf} value={cf}>
                                        {cf}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="flex items-end pb-2">
                                  <label className="flex items-center gap-1.5 text-xs text-[#484848]">
                                    <input
                                      type="checkbox"
                                      checked={w.hasRainExposure}
                                      onChange={(e) =>
                                        markModified((p) => ({
                                          ...p,
                                          windows: p.windows.map((x) =>
                                            x.id === w.id
                                              ? { ...x, hasRainExposure: e.target.checked }
                                              : x
                                          ),
                                        }))
                                      }
                                    />
                                    Rain / splash exposure
                                  </label>
                                </div>
                              </div>
                            </div>
                          ))}

                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-[#0058A3]/40 bg-white p-4">
                            <span className="text-xs font-medium text-[#484848]">
                              Daylight ratio right now:{' '}
                              <strong className="text-[#0058A3] tabular-nums">
                                {audit.rawWindowLightingPct}%
                              </strong>
                              . Want to add another window?
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const num = draft.windows.length + 1;
                                markModified((p) => ({
                                  ...p,
                                  windows: [
                                    ...p.windows,
                                    {
                                      id: `win_${Date.now()}`,
                                      label: `Window #${num}`,
                                      wall: 'top',
                                      offset_cm: 60,
                                      width_cm: 120,
                                      sill_cm: 90,
                                      height_cm: 150,
                                      openability: 'casement_100',
                                      compassFacing: 'E',
                                      hasRainExposure: true,
                                    },
                                  ],
                                }));
                                setConfirmationNote(`Added Window #${num}!`);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-full border border-[#0058A3] bg-white px-4 py-1.5 text-xs font-semibold text-[#0058A3] hover:bg-[#F0F6FC]"
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              Add Another Window
                            </button>
                          </div>
                        </div>
                      )}

                      {/* STEP 6: POWER SOCKETS, FANS & SPLIT AC */}
                      {step === 6 && (
                        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
                          <div className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-4">
                            <div className="flex items-center justify-between">
                              <h4 className="text-xs font-bold uppercase tracking-wider text-[#111111]">
                                Power Sockets ({draft.sockets.length})
                              </h4>
                              <button
                                type="button"
                                onClick={() => {
                                  const num = draft.sockets.length + 1;
                                  markModified((p) => ({
                                    ...p,
                                    sockets: [
                                      ...p.sockets,
                                      {
                                        id: `sock_${Date.now()}`,
                                        label: `Socket #${num}`,
                                        wall: 'right',
                                        offset_cm: 120,
                                        height_cm: 35,
                                      },
                                    ],
                                  }));
                                  setConfirmationNote(`Added Socket #${num}!`);
                                }}
                                className="inline-flex items-center gap-1 rounded-full border border-[#0058A3] bg-white px-3 py-1 text-[11px] font-semibold text-[#0058A3] hover:bg-[#F0F6FC]"
                              >
                                <Plus className="h-3 w-3" aria-hidden="true" /> Add Socket
                              </button>
                            </div>
                            <div className="mt-3 space-y-2">
                              {draft.sockets.map((sk) => (
                                <div
                                  key={sk.id}
                                  className="grid grid-cols-3 gap-2 rounded border border-[#DFDFDF] bg-white p-2"
                                >
                                  <select
                                    aria-label={`${sk.label} wall`}
                                    value={sk.wall}
                                    onChange={(e) =>
                                      markModified((p) => ({
                                        ...p,
                                        sockets: p.sockets.map((x) =>
                                          x.id === sk.id
                                            ? { ...x, wall: e.target.value as WallSide }
                                            : x
                                        ),
                                      }))
                                    }
                                    className="rounded border border-[#DFDFDF] px-1.5 py-1 text-xs"
                                  >
                                    <option value="bottom">Bottom</option>
                                    <option value="top">Top</option>
                                    <option value="left">Left</option>
                                    <option value="right">Right</option>
                                  </select>
                                  <input
                                    type="number"
                                    aria-label={`${sk.label} offset cm`}
                                    value={sk.offset_cm}
                                    min={0}
                                    max={1200}
                                    onChange={(e) =>
                                      markModified((p) => ({
                                        ...p,
                                        sockets: p.sockets.map((x) =>
                                          x.id === sk.id
                                            ? {
                                                ...x,
                                                offset_cm: Math.max(0, Number(e.target.value) || 0),
                                              }
                                            : x
                                        ),
                                      }))
                                    }
                                    className="rounded border border-[#DFDFDF] px-1.5 py-1 text-xs tabular-nums"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      markModified((p) => ({
                                        ...p,
                                        sockets: p.sockets.filter((x) => x.id !== sk.id),
                                      }))
                                    }
                                    className="text-xs font-semibold text-red-700 hover:underline"
                                  >
                                    Remove
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h4 className="text-xs font-bold uppercase tracking-wider text-[#111111]">
                                Fans ({draft.fans.length}) &amp; Split AC ({draft.acUnits.length})
                              </h4>
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    markModified((p) => ({
                                      ...p,
                                      fans: [
                                        ...p.fans,
                                        {
                                          id: `fan_${Date.now()}`,
                                          label: `Fan #${p.fans.length + 1}`,
                                          x_cm: Math.round(p.room.width_cm / 2),
                                          y_cm: Math.round(p.room.length_cm / 2),
                                          blade_diameter_cm: 142,
                                          mount_drop_cm: 35,
                                        },
                                      ],
                                    }));
                                    setConfirmationNote('Added centered ceiling fan!');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-full border border-[#0058A3] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0058A3] hover:bg-[#F0F6FC]"
                                >
                                  <Plus className="h-3 w-3" aria-hidden="true" /> Fan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    markModified((p) => ({
                                      ...p,
                                      acUnits: [
                                        ...p.acUnits,
                                        {
                                          id: `ac_${Date.now()}`,
                                          label: `Split AC #${p.acUnits.length + 1}`,
                                          wall: 'top',
                                          offset_cm: 80,
                                          width_cm: 85,
                                          throw_cm: 260,
                                        },
                                      ],
                                    }));
                                    setConfirmationNote('Added Split AC unit!');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-full border border-[#0058A3] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0058A3] hover:bg-[#F0F6FC]"
                                >
                                  <Plus className="h-3 w-3" aria-hidden="true" /> Split AC
                                </button>
                              </div>
                            </div>

                            <div className="mt-3 space-y-2">
                              {draft.fans.map((f) => (
                                <div
                                  key={f.id}
                                  className="grid grid-cols-4 gap-1.5 rounded border border-[#DFDFDF] bg-white p-2 text-xs"
                                >
                                  <input
                                    type="number"
                                    aria-label={`${f.label} X cm`}
                                    value={f.x_cm}
                                    onChange={(e) =>
                                      markModified((p) => ({
                                        ...p,
                                        fans: p.fans.map((x) =>
                                          x.id === f.id
                                            ? { ...x, x_cm: Number(e.target.value) || 0 }
                                            : x
                                        ),
                                      }))
                                    }
                                    className="rounded border border-[#DFDFDF] px-1.5 py-1 tabular-nums"
                                    title="X cm"
                                  />
                                  <input
                                    type="number"
                                    aria-label={`${f.label} Y cm`}
                                    value={f.y_cm}
                                    onChange={(e) =>
                                      markModified((p) => ({
                                        ...p,
                                        fans: p.fans.map((x) =>
                                          x.id === f.id
                                            ? { ...x, y_cm: Number(e.target.value) || 0 }
                                            : x
                                        ),
                                      }))
                                    }
                                    className="rounded border border-[#DFDFDF] px-1.5 py-1 tabular-nums"
                                    title="Y cm"
                                  />
                                  <input
                                    type="number"
                                    aria-label={`${f.label} diameter cm`}
                                    value={f.blade_diameter_cm}
                                    onChange={(e) =>
                                      markModified((p) => ({
                                        ...p,
                                        fans: p.fans.map((x) =>
                                          x.id === f.id
                                            ? {
                                                ...x,
                                                blade_diameter_cm: Number(e.target.value) || 120,
                                              }
                                            : x
                                        ),
                                      }))
                                    }
                                    className="rounded border border-[#DFDFDF] px-1.5 py-1 tabular-nums"
                                    title="Diameter cm"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      markModified((p) => ({
                                        ...p,
                                        fans: p.fans.filter((x) => x.id !== f.id),
                                      }))
                                    }
                                    className="font-semibold text-red-700 hover:underline"
                                  >
                                    Remove
                                  </button>
                                </div>
                              ))}
                              {draft.acUnits.map((ac) => (
                                <div
                                  key={ac.id}
                                  className="grid grid-cols-3 gap-1.5 rounded border border-[#0058A3]/25 bg-[#F0F6FC] p-2 text-xs"
                                >
                                  <select
                                    aria-label={`${ac.label} wall`}
                                    value={ac.wall}
                                    onChange={(e) =>
                                      markModified((p) => ({
                                        ...p,
                                        acUnits: p.acUnits.map((x) =>
                                          x.id === ac.id
                                            ? { ...x, wall: e.target.value as WallSide }
                                            : x
                                        ),
                                      }))
                                    }
                                    className="rounded border border-[#DFDFDF] bg-white px-1.5 py-1"
                                  >
                                    <option value="top">Top Wall</option>
                                    <option value="bottom">Bottom Wall</option>
                                    <option value="left">Left Wall</option>
                                    <option value="right">Right Wall</option>
                                  </select>
                                  <input
                                    type="number"
                                    aria-label={`${ac.label} offset cm`}
                                    value={ac.offset_cm}
                                    onChange={(e) =>
                                      markModified((p) => ({
                                        ...p,
                                        acUnits: p.acUnits.map((x) =>
                                          x.id === ac.id
                                            ? { ...x, offset_cm: Number(e.target.value) || 0 }
                                            : x
                                        ),
                                      }))
                                    }
                                    className="rounded border border-[#DFDFDF] bg-white px-1.5 py-1 tabular-nums"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      markModified((p) => ({
                                        ...p,
                                        acUnits: p.acUnits.filter((x) => x.id !== ac.id),
                                      }))
                                    }
                                    className="font-semibold text-red-700 hover:underline"
                                  >
                                    Remove AC
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* STEP 7: CLIMATE & ACCESSIBILITY */}
                      {step === 7 && (
                        <div className="mt-6 space-y-6">
                          <div>
                            <label
                              htmlFor="climate-preset"
                              className="text-xs font-bold uppercase tracking-wider text-[#767676]"
                            >
                              Climate Region
                            </label>
                            <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <select
                                id="climate-preset"
                                value={draft.standards.climatePreset}
                                onChange={(e) =>
                                  applyClimatePreset(e.target.value as ClimatePresetId)
                                }
                                className="rounded border border-[#DFDFDF] bg-white px-3 py-2.5 text-sm font-medium text-[#111111]"
                              >
                                {Object.values(CLIMATE_PRESETS).map((cp) => (
                                  <option key={cp.id} value={cp.id}>
                                    {cp.name}
                                  </option>
                                ))}
                              </select>
                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <label
                                    htmlFor="ambient-temp"
                                    className="text-[11px] font-semibold text-[#767676]"
                                  >
                                    Temp (°C)
                                  </label>
                                  <input
                                    id="ambient-temp"
                                    type="number"
                                    value={draft.standards.ambientTemp_c}
                                    onChange={(e) =>
                                      markModified((p) => ({
                                        ...p,
                                        standards: {
                                          ...p.standards,
                                          climatePreset: 'custom',
                                          ambientTemp_c: Number(e.target.value) || 26,
                                        },
                                      }))
                                    }
                                    className="mt-1 w-full rounded border border-[#DFDFDF] px-2.5 py-2 text-xs tabular-nums"
                                  />
                                </div>
                                <div>
                                  <label
                                    htmlFor="ambient-rh"
                                    className="text-[11px] font-semibold text-[#767676]"
                                  >
                                    Humidity (% RH)
                                  </label>
                                  <input
                                    id="ambient-rh"
                                    type="number"
                                    min={15}
                                    max={99}
                                    value={draft.standards.ambientRh_pct}
                                    onChange={(e) =>
                                      markModified((p) => ({
                                        ...p,
                                        standards: {
                                          ...p.standards,
                                          climatePreset: 'custom',
                                          ambientRh_pct: Math.min(
                                            99,
                                            Math.max(15, Number(e.target.value) || 70)
                                          ),
                                        },
                                      }))
                                    }
                                    className="mt-1 w-full rounded border border-[#DFDFDF] px-2.5 py-2 text-xs tabular-nums"
                                  />
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-4 border-t border-[#EFEFEF] pt-5 sm:grid-cols-3">
                            <div>
                              <label
                                htmlFor="access-mode"
                                className="text-xs font-semibold text-[#111111]"
                              >
                                Guidance Mode
                              </label>
                              <select
                                id="access-mode"
                                value={draft.standards.accessibilityMode}
                                onChange={(e) =>
                                  applyAccessibility(e.target.value as AccessibilityMode)
                                }
                                className="mt-1.5 w-full rounded border border-[#DFDFDF] bg-white px-2.5 py-2 text-xs"
                              >
                                <option value="dyslexia_child">
                                  Dyslexia-Friendly (Full Snake Guide)
                                </option>
                                <option value="standard">Standard Adult Ergonomics</option>
                                <option value="wheelchair_accessible">
                                  Wheelchair Accessible (&ge;95 cm paths)
                                </option>
                              </select>
                            </div>
                            <div>
                              <label
                                htmlFor="occupant-count"
                                className="text-xs font-semibold text-[#111111]"
                              >
                                People Sleeping Here
                              </label>
                              <select
                                id="occupant-count"
                                value={draft.standards.occupantCount}
                                onChange={(e) => {
                                  const cnt = Number(e.target.value) === 2 ? 2 : 1;
                                  markModified((p) => ({
                                    ...p,
                                    standards: {
                                      ...p.standards,
                                      occupantCount: cnt,
                                      requireDualBedSideAccess: cnt === 2,
                                    },
                                  }));
                                }}
                                className="mt-1.5 w-full rounded border border-[#DFDFDF] bg-white px-2.5 py-2 text-xs"
                              >
                                <option value={1}>1 Person</option>
                                <option value={2}>2 People (Both Bed Sides Open)</option>
                              </select>
                            </div>
                            <div>
                              <label
                                htmlFor="corridor-min"
                                className="text-xs font-semibold text-[#111111]"
                              >
                                Min Walkway (cm)
                              </label>
                              <input
                                id="corridor-min"
                                type="number"
                                min={50}
                                max={150}
                                value={draft.standards.corridorMin_cm}
                                onChange={(e) =>
                                  markModified((p) => ({
                                    ...p,
                                    standards: {
                                      ...p.standards,
                                      corridorMin_cm: Math.max(50, Number(e.target.value) || 75),
                                    },
                                  }))
                                }
                                className="mt-1.5 w-full rounded border border-[#DFDFDF] px-2.5 py-2 text-xs tabular-nums"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-5 border-t border-[#EFEFEF] pt-4 text-xs text-[#484848]">
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={draft.standards.avoidFeetFacingWardrobe}
                                onChange={(e) =>
                                  markModified((p) => ({
                                    ...p,
                                    standards: {
                                      ...p.standards,
                                      avoidFeetFacingWardrobe: e.target.checked,
                                    },
                                  }))
                                }
                              />
                              Avoid bed feet facing wardrobes
                            </label>
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={draft.standards.requireDualBedSideAccess}
                                onChange={(e) =>
                                  markModified((p) => ({
                                    ...p,
                                    standards: {
                                      ...p.standards,
                                      requireDualBedSideAccess: e.target.checked,
                                    },
                                  }))
                                }
                              />
                              Access on both sides of bed
                            </label>
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={draft.standards.avoidAcDraftOnHead}
                                onChange={(e) =>
                                  markModified((p) => ({
                                    ...p,
                                    standards: {
                                      ...p.standards,
                                      avoidAcDraftOnHead: e.target.checked,
                                    },
                                  }))
                                }
                              />
                              Avoid direct AC draft on head
                            </label>
                          </div>
                        </div>
                      )}

                      {/* STEP 8: PICK YOUR BED & ADD ANOTHER */}
                      {step === 8 && (
                        <div className="mt-6 space-y-5">
                          <div className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-4">
                            <div className="text-xs font-bold uppercase tracking-wider text-[#111111]">
                              Add From International Bed Database
                            </div>
                            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-12">
                              <select
                                aria-label="Bed region standard"
                                value={selectedBedRegion}
                                onChange={(e) => {
                                  const reg = e.target.value;
                                  setSelectedBedRegion(reg);
                                  const first = UNIVERSAL_BED_DATABASE.find(
                                    (b) => reg === 'ALL' || b.region === reg
                                  );
                                  if (first) setSelectedBedKey(first.key);
                                }}
                                className="rounded border border-[#DFDFDF] bg-white px-2.5 py-2 text-xs sm:col-span-4"
                              >
                                <option value="ALL">All Regions</option>
                                <option value="MY/SG">MY / SG</option>
                                <option value="US">US / North America</option>
                                <option value="UK">UK (British)</option>
                                <option value="EU">EU / ISO</option>
                                <option value="JP">Japan (JIS)</option>
                                <option value="AU">Australia</option>
                                <option value="Specialty">Bunk / Crib</option>
                              </select>
                              <select
                                aria-label="Standard bed size"
                                value={selectedBedKey}
                                onChange={(e) => setSelectedBedKey(e.target.value)}
                                className="rounded border border-[#DFDFDF] bg-white px-2.5 py-2 text-xs sm:col-span-5"
                              >
                                {filteredBeds.map((b) => (
                                  <option key={b.key} value={b.key}>
                                    {b.label}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={addBedFromDb}
                                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#0058A3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#004F93] sm:col-span-3"
                              >
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                Add Bed
                              </button>
                            </div>

                            <div className="mt-4 border-t border-[#E5DEC9] pt-3">
                              <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#767676]">
                                Bedding Pattern For New Beds
                              </div>
                              <BeddingPatternBar
                                value={selectedBedding}
                                onChange={setSelectedBedding}
                                compact
                              />
                            </div>
                          </div>

                          <div className="space-y-2.5">
                            <div className="text-xs font-bold uppercase tracking-wider text-[#767676]">
                              Beds In Your Room ({draft.furniture.filter((f) => f.category === 'sleep').length})
                            </div>
                            {draft.furniture
                              .filter((f) => f.category === 'sleep')
                              .map((bed) => (
                                <div
                                  key={bed.id}
                                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#DFDFDF] bg-white p-3.5"
                                >
                                  <div>
                                    <div className="text-sm font-bold text-[#111111]">
                                      {bed.name}
                                    </div>
                                    <div className="text-xs text-[#767676] tabular-nums">
                                      {bed.width_cm} × {bed.length_cm} × {bed.height_cm} cm
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <select
                                      aria-label={`${bed.name} bedding pattern`}
                                      value={bed.beddingStyle ?? 'minecraft'}
                                      onChange={(e) =>
                                        markModified((p) => ({
                                          ...p,
                                          furniture: p.furniture.map((f) =>
                                            f.id === bed.id
                                              ? {
                                                  ...f,
                                                  beddingStyle: e.target.value as BeddingStyle,
                                                }
                                              : f
                                          ),
                                        }))
                                      }
                                      className="rounded border border-[#DFDFDF] bg-white px-2.5 py-1.5 text-xs"
                                    >
                                      {BEDDING_PATTERN_OPTIONS.map((opt) => (
                                        <option key={opt.id} value={opt.id}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        markModified((p) => ({
                                          ...p,
                                          furniture: p.furniture.filter((f) => f.id !== bed.id),
                                        }))
                                      }
                                      className="text-xs font-semibold text-red-700 hover:underline"
                                    >
                                      Remove
                                    </button>
                                  </div>
                                </div>
                              ))}
                          </div>
                        </div>
                      )}

                      {/* STEP 9: FURNITURE & "ADD MORE?" */}
                      {step === 9 && (
                        <div className="mt-6 space-y-5">
                          <div>
                            <div className="text-xs font-bold uppercase tracking-wider text-[#767676]">
                              Tap To Add Room Essentials
                            </div>
                            <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                              {quickAddCatalog.map((item) => (
                                <button
                                  key={item.key}
                                  type="button"
                                  onClick={() => addFurnitureFromPreset(item.key)}
                                  className="flex flex-col items-start rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-3 text-left transition-all hover:border-[#0058A3] hover:bg-[#F0F6FC]"
                                >
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#111111]">
                                    <Plus className="h-3.5 w-3.5 text-[#0058A3]" />
                                    {item.label}
                                  </span>
                                  <span className="mt-0.5 text-[11px] text-[#767676] tabular-nums">
                                    {item.size}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="flex flex-col gap-2 rounded-lg border border-[#DFDFDF] bg-white p-3.5 sm:flex-row sm:items-center">
                            <select
                              aria-label="Furniture catalog preset"
                              value={selectedFurniturePreset}
                              onChange={(e) => setSelectedFurniturePreset(e.target.value)}
                              className="flex-1 rounded border border-[#DFDFDF] bg-white px-3 py-2 text-xs"
                            >
                              {FURNITURE_CATALOG_PRESETS.map((fp) => (
                                <option key={fp.presetKey} value={fp.presetKey}>
                                  {fp.label}
                                </option>
                              ))}
                            </select>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => addFurnitureFromPreset()}
                                className="inline-flex items-center gap-1 rounded-full bg-[#0058A3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#004F93] whitespace-nowrap shrink-0"
                              >
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                Add Selected
                              </button>
                              <button
                                type="button"
                                onClick={addCustomBlankFurniture}
                                className="inline-flex items-center gap-1 rounded-full border border-[#DFDFDF] bg-[#FAF7F0] px-3.5 py-2 text-xs font-semibold text-[#111111] hover:border-[#111111] whitespace-nowrap shrink-0"
                              >
                                + Custom Size
                              </button>
                            </div>
                          </div>

                          {/* Tidy Expandable Inventory List */}
                          <div className="space-y-2.5">
                            <div className="text-xs font-bold uppercase tracking-wider text-[#767676]">
                              Your Room List ({draft.furniture.length} items)
                            </div>
                            {draft.furniture.map((item, idx) => {
                              const isExpanded = expandedFurnitureId === item.id;
                              return (
                                <div
                                  key={item.id}
                                  data-testid={`furniture-editor-${idx}`}
                                  className="rounded-lg border border-[#DFDFDF] bg-white"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                                    <div className="flex items-center gap-2.5">
                                      <span className="text-xs font-bold text-[#0058A3] tabular-nums">
                                        0{idx + 1}
                                      </span>
                                      <div>
                                        <div className="text-xs font-bold text-[#111111]">
                                          {item.name}
                                        </div>
                                        <div className="text-[11px] text-[#767676] tabular-nums">
                                          {item.width_cm} × {item.length_cm} × {item.height_cm} cm,{' '}
                                          {item.clearance_cm} cm front space
                                        </div>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedFurnitureId(isExpanded ? null : item.id)
                                        }
                                        className="inline-flex items-center gap-1 rounded-full border border-[#DFDFDF] bg-[#FAF7F0] px-3 py-1 text-[11px] font-semibold text-[#111111] hover:border-[#111111]"
                                      >
                                        <span>{isExpanded ? 'Done' : 'Edit'}</span>
                                        {isExpanded ? (
                                          <ChevronUp className="h-3 w-3" />
                                        ) : (
                                          <ChevronDown className="h-3 w-3" />
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        aria-label={`Delete ${item.short_label}`}
                                        onClick={() =>
                                          markModified((p) => ({
                                            ...p,
                                            furniture: p.furniture.filter((f) => f.id !== item.id),
                                          }))
                                        }
                                        className="text-xs font-semibold text-red-700 hover:underline"
                                      >
                                        Remove
                                      </button>
                                    </div>
                                  </div>

                                  {isExpanded && (
                                    <div className="border-t border-[#EFEFEF] bg-[#FAF7F0]/60 p-4">
                                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <input
                                          type="text"
                                          aria-label={`Item ${idx + 1} name`}
                                          value={item.name}
                                          onChange={(e) =>
                                            markModified((p) => ({
                                              ...p,
                                              furniture: p.furniture.map((f) =>
                                                f.id === item.id
                                                  ? { ...f, name: e.target.value }
                                                  : f
                                              ),
                                            }))
                                          }
                                          className="rounded border border-[#DFDFDF] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#111111]"
                                        />
                                        <select
                                          aria-label={`Item ${idx + 1} category`}
                                          value={item.category}
                                          onChange={(e) =>
                                            markModified((p) => ({
                                              ...p,
                                              furniture: p.furniture.map((f) =>
                                                f.id === item.id
                                                  ? {
                                                      ...f,
                                                      category: e.target
                                                        .value as FurnitureCategoryId,
                                                    }
                                                  : f
                                              ),
                                            }))
                                          }
                                          className="rounded border border-[#DFDFDF] bg-white px-2.5 py-1.5 text-xs"
                                        >
                                          <option value="sleep">Bed / Sleep</option>
                                          <option value="wardrobe_books">Wardrobe (Books)</option>
                                          <option value="wardrobe_clothing">
                                            Wardrobe (Clothing)
                                          </option>
                                          <option value="bookshelf">Open Bookshelf</option>
                                          <option value="study">Study / Work Desk</option>
                                          <option value="storage">Low Cabinet / Coffin</option>
                                          <option value="nightstand">Nightstand</option>
                                          <option value="dresser">Dresser / Drawers</option>
                                          <option value="tv_console">TV Console</option>
                                          <option value="prayer_mat">Prayer / Floor Mat</option>
                                          <option value="seating">Armchair / Chair</option>
                                          <option value="appliance">Appliance / Purifier</option>
                                          <option value="custom">Custom Furniture</option>
                                        </select>
                                      </div>

                                      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                                        <SmartMeasureInput
                                          id={`f-w-${item.id}`}
                                          label="Width"
                                          valueCm={item.width_cm}
                                          tileCm={tileCm}
                                          minCm={15}
                                          maxCm={500}
                                          onChangeCm={(cm) =>
                                            markModified((p) => ({
                                              ...p,
                                              furniture: p.furniture.map((f) =>
                                                f.id === item.id ? { ...f, width_cm: cm } : f
                                              ),
                                            }))
                                          }
                                        />
                                        <SmartMeasureInput
                                          id={`f-l-${item.id}`}
                                          label="Length / Depth"
                                          valueCm={item.length_cm}
                                          tileCm={tileCm}
                                          minCm={15}
                                          maxCm={500}
                                          onChangeCm={(cm) =>
                                            markModified((p) => ({
                                              ...p,
                                              furniture: p.furniture.map((f) =>
                                                f.id === item.id ? { ...f, length_cm: cm } : f
                                              ),
                                            }))
                                          }
                                        />
                                        <SmartMeasureInput
                                          id={`f-h-${item.id}`}
                                          label="Height"
                                          valueCm={item.height_cm}
                                          tileCm={tileCm}
                                          minCm={1}
                                          maxCm={300}
                                          onChangeCm={(cm) =>
                                            markModified((p) => ({
                                              ...p,
                                              furniture: p.furniture.map((f) =>
                                                f.id === item.id ? { ...f, height_cm: cm } : f
                                              ),
                                            }))
                                          }
                                        />
                                        <SmartMeasureInput
                                          id={`f-clr-${item.id}`}
                                          label="Front Clear"
                                          valueCm={item.clearance_cm}
                                          tileCm={tileCm}
                                          minCm={10}
                                          maxCm={150}
                                          onChangeCm={(cm) =>
                                            markModified((p) => ({
                                              ...p,
                                              furniture: p.furniture.map((f) =>
                                                f.id === item.id ? { ...f, clearance_cm: cm } : f
                                              ),
                                            }))
                                          }
                                        />
                                      </div>

                                      <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#E5DEC9] pt-3 sm:grid-cols-4">
                                        <div>
                                          <label className="text-[11px] font-semibold text-[#767676]">
                                            Moisture Rule
                                          </label>
                                          <select
                                            value={item.moistureSensitivity}
                                            onChange={(e) =>
                                              markModified((p) => ({
                                                ...p,
                                                furniture: p.furniture.map((f) =>
                                                  f.id === item.id
                                                    ? {
                                                        ...f,
                                                        moistureSensitivity: e.target
                                                          .value as MoistureSensitivity,
                                                      }
                                                    : f
                                                ),
                                              }))
                                            }
                                            className="mt-1 w-full rounded border border-[#DFDFDF] bg-white px-2 py-1 text-xs"
                                          >
                                            <option value="none">Moisture Safe</option>
                                            <option value="paper_books">Books (&le;65% RH)</option>
                                            <option value="textiles_clothes">Clothing</option>
                                            <option value="electronics">Electronics</option>
                                            <option value="sleeper_breathing">Sleeper</option>
                                          </select>
                                        </div>
                                        <div>
                                          <label className="text-[11px] font-semibold text-[#767676]">
                                            Rotation
                                          </label>
                                          <select
                                            value={item.orientationLock}
                                            onChange={(e) =>
                                              markModified((p) => ({
                                                ...p,
                                                furniture: p.furniture.map((f) =>
                                                  f.id === item.id
                                                    ? {
                                                        ...f,
                                                        orientationLock: e.target
                                                          .value as OrientationLock,
                                                      }
                                                    : f
                                                ),
                                              }))
                                            }
                                            className="mt-1 w-full rounded border border-[#DFDFDF] bg-white px-2 py-1 text-xs"
                                          >
                                            <option value="any">Auto-Rotate</option>
                                            <option value="horizontal_only">Horizontal Only</option>
                                            <option value="vertical_only">Vertical Only</option>
                                          </select>
                                        </div>
                                        <label className="flex items-end gap-1.5 pb-1 text-xs text-[#484848]">
                                          <input
                                            type="checkbox"
                                            checked={item.needsPower}
                                            onChange={(e) =>
                                              markModified((p) => ({
                                                ...p,
                                                furniture: p.furniture.map((f) =>
                                                  f.id === item.id
                                                    ? {
                                                        ...f,
                                                        needsPower: e.target.checked,
                                                        maxCord_cm: e.target.checked
                                                          ? Math.max(65, f.maxCord_cm)
                                                          : 0,
                                                      }
                                                    : f
                                                ),
                                              }))
                                            }
                                          />
                                          Needs socket
                                        </label>
                                        <label className="flex items-end gap-1.5 pb-1 text-xs text-[#484848]">
                                          <input
                                            type="checkbox"
                                            checked={item.mustTouchWall}
                                            onChange={(e) =>
                                              markModified((p) => ({
                                                ...p,
                                                furniture: p.furniture.map((f) =>
                                                  f.id === item.id
                                                    ? { ...f, mustTouchWall: e.target.checked }
                                                    : f
                                                ),
                                              }))
                                            }
                                          />
                                          Against wall
                                        </label>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* STEP 10: FINAL CONFIRMATION */}
                      {step === 10 && (
                        <div className="mt-6 space-y-5">
                          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                            <div className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-4">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-[#111111]">
                                  1. Room &amp; Grid
                                </span>
                                <button
                                  type="button"
                                  onClick={() => goToStep(2)}
                                  className="text-xs font-semibold text-[#0058A3] hover:underline"
                                >
                                  Change
                                </button>
                              </div>
                              <div className="mt-2 space-y-1 text-xs text-[#484848] tabular-nums">
                                <div>
                                  {draft.room.width_cm} × {draft.room.length_cm} cm ({audit.roomAreaM2} m²)
                                </div>
                                <div>
                                  {draft.room.tile_cm} × {draft.room.tile_cm} cm tiles,{' '}
                                  {BUILDING_CODES[draft.standards.codeStandard].name}
                                </div>
                              </div>
                            </div>

                            <div className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-4">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-[#111111]">
                                  2. Doors, Windows &amp; Power
                                </span>
                                <button
                                  type="button"
                                  onClick={() => goToStep(4)}
                                  className="text-xs font-semibold text-[#0058A3] hover:underline"
                                >
                                  Change
                                </button>
                              </div>
                              <div className="mt-2 space-y-1 text-xs text-[#484848] tabular-nums">
                                <div>
                                  {draft.doors.length} Door(s), {draft.windows.length} Window(s)
                                </div>
                                <div>
                                  {draft.sockets.length} Socket(s), {draft.fans.length} Fan(s),{' '}
                                  {draft.acUnits.length} AC(s)
                                </div>
                              </div>
                            </div>

                            <div className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-4">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-[#111111]">
                                  3. Climate &amp; Comfort
                                </span>
                                <button
                                  type="button"
                                  onClick={() => goToStep(7)}
                                  className="text-xs font-semibold text-[#0058A3] hover:underline"
                                >
                                  Change
                                </button>
                              </div>
                              <div className="mt-2 space-y-1 text-xs text-[#484848] tabular-nums">
                                <div>
                                  {draft.standards.ambientTemp_c}°C, {draft.standards.ambientRh_pct}% RH
                                </div>
                                <div>
                                  Min walkway {draft.standards.corridorMin_cm} cm,{' '}
                                  {draft.standards.occupantCount} sleeper(s)
                                </div>
                              </div>
                            </div>

                            <div className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-4">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-[#111111]">
                                  4. Furniture ({draft.furniture.length} items)
                                </span>
                                <button
                                  type="button"
                                  onClick={() => goToStep(9)}
                                  className="text-xs font-semibold text-[#0058A3] hover:underline"
                                >
                                  Add More?
                                </button>
                              </div>
                              <div className="mt-2 text-xs text-[#484848]">
                                {draft.furniture.map((f) => f.short_label).join(', ')}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 rounded-lg border border-[#0058A3]/25 bg-[#F0F6FC] p-4 text-xs text-[#004F93]">
                            <Sparkles className="h-5 w-5 shrink-0" aria-hidden="true" />
                            <span>
                              Press <strong>Build My Room Plan</strong> below to generate your
                              Main Layout (#1), Tile-by-Tile Snake Assembly Guide, Top 5 Good
                              Layouts, and 5 Layouts to Avoid.
                            </span>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  </AnimatePresence>

                  {/* Guided Arrow Footer */}
                  <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#EFEFEF] pt-5">
                    <button
                      type="button"
                      onClick={() => goToStep((step - 1) as GuideStep)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#DFDFDF] bg-white px-4 py-2.5 text-xs font-semibold text-[#111111] transition-colors hover:border-[#111111]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Back</span>
                    </button>

                    {step < 10 ? (
                      <button
                        key="btn-next-step"
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          goToStep((step + 1) as GuideStep);
                        }}
                        className="inline-flex items-center gap-2 rounded-full bg-[#0058A3] px-6 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#004F93]"
                      >
                        <span>
                          {step === 9 ? 'Review & Confirm' : 'Continue'}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ) : (
                      <button
                        key="btn-submit-plan"
                        type="submit"
                        disabled={!audit.canSolve || draft.furniture.length === 0}
                        className="inline-flex items-center gap-2 rounded-full bg-[#0058A3] px-6 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#004F93] disabled:cursor-not-allowed disabled:bg-zinc-400"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Build My Room Plan</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Sticky Live Room Preview & Check Rail */}
              <aside className="space-y-4 lg:sticky lg:top-20 lg:col-span-4">
                <div className="rounded-xl border border-[#DFDFDF] bg-white p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#111111]">
                      Your Room So Far
                    </span>
                    <span className="text-xs font-semibold text-[#767676] tabular-nums">
                      {draft.room.width_cm} × {draft.room.length_cm} cm
                    </span>
                  </div>

                  <LiveShellPreviewSvg config={draft} />

                  <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-3">
                      <div className="text-[11px] text-[#767676]">Floor Area</div>
                      <div className="mt-0.5 text-sm font-bold text-[#111111] tabular-nums">
                        {audit.roomAreaM2} m²
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-3">
                      <div className="text-[11px] text-[#767676]">Furniture</div>
                      <div
                        className={`mt-0.5 text-sm font-bold tabular-nums ${
                          audit.footprintRatioPct > 75 ? 'text-red-700' : 'text-[#111111]'
                        }`}
                      >
                        {audit.footprintRatioPct}%
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-3">
                      <div className="text-[11px] text-[#767676]">Daylight</div>
                      <div className="mt-0.5 text-sm font-bold text-[#111111] tabular-nums">
                        {audit.rawWindowLightingPct}%
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-3">
                      <div className="text-[11px] text-[#767676]">Airflow</div>
                      <div className="mt-0.5 text-sm font-bold text-[#111111] tabular-nums">
                        {audit.rawWindowVentPct}%
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#111111]">
                      <ShieldCheck className="h-4 w-4 text-[#0058A3]" aria-hidden="true" />
                      Live Pre-Check
                    </div>
                    {audit.issues.length === 0 ? (
                      <div className="rounded-lg border border-[#0058A3]/25 bg-[#F0F6FC] p-3 text-xs font-medium text-[#004F93]">
                        All room checks passed so far.
                      </div>
                    ) : (
                      <ul className="space-y-1.5">
                        {audit.issues.map((iss, i) => (
                          <li
                            key={i}
                            className={`rounded-lg border p-3 text-xs ${
                              iss.severity === 'error'
                                ? 'border-red-300 bg-red-50 text-red-900'
                                : 'border-amber-300 bg-amber-50 text-amber-950'
                            }`}
                          >
                            <div className="font-bold">
                              {iss.severity === 'error' ? 'Error: ' : 'Note: '}
                              {iss.title}
                            </div>
                            <div className="mt-0.5 leading-snug">{iss.detail}</div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {solveError && (
                    <div className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-xs font-medium text-red-900">
                      <AlertTriangle className="mr-1 inline h-4 w-4" aria-hidden="true" />
                      {solveError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={!audit.canSolve || draft.furniture.length === 0}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[#0058A3] px-4 py-3 text-xs font-semibold text-white transition-colors hover:bg-[#004F93] disabled:cursor-not-allowed disabled:bg-zinc-400"
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Generate Layouts Now
                  </button>
                </div>
              </aside>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
