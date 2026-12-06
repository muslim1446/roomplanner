import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  Loader2,
  Play,
  Ruler,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import type { CustomRoomProjectConfig } from '../types/roomConfig';
import { auditRoomFeasibility } from '../utils/universalPhysics';
import {
  createBlankRoomConfig,
  floorGridLabel,
  floorModuleLabel,
  getRoomReadiness,
} from '../utils/projectDefaults';
import {
  clearFormSnapshot,
  loadFormSnapshot,
  saveFormSnapshot,
} from '../utils/projectPersistence';
import { FloorStep, RoomStep, ClimateStep } from './roomIntake/BasicsSteps';
import { DoorsStep, WindowsStep, PowerStep } from './roomIntake/OpeningSteps';
import { BedStep, FurnitureStep } from './roomIntake/SleepSteps';
import { ReviewStep } from './roomIntake/ReviewStep';
import {
  LAST_STEP,
  STEP_META,
  type GuideStep,
  type StepProps,
} from './roomIntake/guideTypes';
import {
  LiveShellPreviewSvg,
  MetricCard,
  cloneConfig,
  floorModuleSummary,
  round1,
  savedTimeLabel,
} from './roomIntake/guideUi';

interface RoomIntakeConfiguratorProps {
  currentConfig: CustomRoomProjectConfig;
  hasGeneratedPlan: boolean;
  onGenerateProject: (nextConfig: CustomRoomProjectConfig) => {
    ok: boolean;
    error?: string;
    elapsedMs?: number;
  };
  onViewPlan?: () => void;
  onAiWeightsChanged?: () => void;
}

type SaveStatus = 'idle' | 'saving' | 'saved' | 'unavailable';

interface BootState {
  draft: CustomRoomProjectConfig;
  step: GuideStep;
  savedAt: number | null;
  saveStatus: SaveStatus;
}

const STEP_ORDER: GuideStep[] = STEP_META.map((_, index) => index as GuideStep);

function wallLength(config: CustomRoomProjectConfig, wall: string): number {
  return wall === 'top' || wall === 'bottom' ? config.room.width_cm : config.room.length_cm;
}

/**
 * Openings may share a wall only when they are also separated vertically. A
 * door and a floor-level window in the same wall span are not a "warning";
 * they are a physically impossible wall.
 */
function getOpeningOverlapGaps(config: CustomRoomProjectConfig): string[] {
  const gaps: string[] = [];
  const walls = ['top', 'bottom', 'left', 'right'] as const;

  for (const wall of walls) {
    const intervals: {
      label: string;
      start: number;
      end: number;
      bottom: number;
      top: number;
    }[] = [];

    for (const door of config.doors) {
      if (door.wall !== wall || door.width_cm <= 0 || door.height_cm <= 0) continue;
      intervals.push({
        label: door.label || 'Door',
        start: door.offset_cm,
        end: door.offset_cm + door.width_cm,
        bottom: 0,
        top: door.height_cm,
      });
    }
    for (const window of config.windows) {
      if (window.wall !== wall || window.width_cm <= 0 || window.height_cm <= 0) continue;
      intervals.push({
        label: window.label || 'Window',
        start: window.offset_cm,
        end: window.offset_cm + window.width_cm,
        bottom: window.sill_cm,
        top: window.sill_cm + window.height_cm,
      });
    }

    intervals.sort((a, b) => a.start - b.start);
    for (let i = 0; i < intervals.length - 1; i++) {
      const a = intervals[i];
      const b = intervals[i + 1];
      const horizontalOverlap = a.end > b.start + 0.5;
      const verticalOverlap = a.top > b.bottom + 0.5 && b.top > a.bottom + 0.5;
      if (horizontalOverlap && verticalOverlap) {
        gaps.push(
          `${a.label} and ${b.label} overlap on the ${wall} wall. Move one opening along the wall or raise the window sill.`
        );
      }
    }
  }

  return gaps;
}

/**
 * A focused, human-readable gate for each step. The review screen uses the
 * broader readiness check; these gates only stop the user from walking past a
 * question that is still blank or physically impossible.
 */
function getStepGaps(config: CustomRoomProjectConfig, step: GuideStep): string[] {
  const gaps: string[] = [];
  const room = config.room;

  if (step === 0) {
    if (room.floorFinish === 'unspecified') {
      gaps.push('Choose the real floor finish before we ask for a module size.');
    } else if (room.tile_cm <= 0) {
      gaps.push(`Enter the ${floorModuleLabel(room.floorFinish).toLowerCase()} for the selected floor.`);
    }
  }

  if (step === 1) {
    if (room.width_cm < 120) gaps.push('Add the clear room width (at least 120 cm).');
    if (room.length_cm < 120) gaps.push('Add the clear room length (at least 120 cm).');
    if (room.ceiling_cm < 200) gaps.push('Add the ceiling height (at least 200 cm).');
  }

  if (step === 2) {
    for (const door of config.doors) {
      const wall = wallLength(config, door.wall);
      if (door.width_cm <= 0 || door.height_cm <= 0) {
        gaps.push(`Complete the width and height for ${door.label || 'the door'}.`);
      }
      if (door.offset_cm < 0 || door.offset_cm + door.width_cm > wall + 0.5) {
        gaps.push(`${door.label || 'The door'} does not fit inside its chosen wall.`);
      }
    }
    gaps.push(...getOpeningOverlapGaps(config));
  }

  if (step === 3) {
    for (const window of config.windows) {
      const wall = wallLength(config, window.wall);
      if (window.width_cm <= 0 || window.height_cm <= 0) {
        gaps.push(`Complete the width and height for ${window.label || 'the window'}.`);
      }
      if (window.offset_cm < 0 || window.offset_cm + window.width_cm > wall + 0.5) {
        gaps.push(`${window.label || 'The window'} does not fit inside its chosen wall.`);
      }
      if (window.sillKnown === false) {
        gaps.push(
          `Enter the sill height for ${window.label || 'the window'}. Type 0 for a floor-level sill.`
        );
      }
    }
    gaps.push(...getOpeningOverlapGaps(config));
  }

  if (step === 4) {
    for (const socket of config.sockets) {
      if (socket.offset_cm < 0 || socket.offset_cm > wallLength(config, socket.wall) + 0.5) {
        gaps.push(`${socket.label || 'A socket'} is outside its chosen wall.`);
      }
    }
    for (const fan of config.fans) {
      if (fan.blade_diameter_cm <= 0) {
        gaps.push(`Enter the blade diameter for ${fan.label || 'the fan'}.`);
      }
      if (room.width_cm > 0 && room.length_cm > 0) {
        if (fan.x_cm < 0 || fan.x_cm > room.width_cm || fan.y_cm < 0 || fan.y_cm > room.length_cm) {
          gaps.push(`${fan.label || 'The fan'} is outside the room outline.`);
        }
      }
    }
    for (const ac of config.acUnits) {
      if (ac.width_cm <= 0) {
        gaps.push(`Enter the indoor head width for ${ac.label || 'the AC'}.`);
      }
      if (ac.offset_cm < 0 || ac.offset_cm + ac.width_cm > wallLength(config, ac.wall) + 0.5) {
        gaps.push(`${ac.label || 'The AC'} does not fit inside its chosen wall.`);
      }
    }
    for (const pillar of config.pillars) {
      if (pillar.width_cm <= 0 || pillar.length_cm <= 0) {
        gaps.push(`Enter the measured footprint for ${pillar.label || 'the column'}.`);
      }
      if (
        room.width_cm > 0 &&
        room.length_cm > 0 &&
        (pillar.x_cm < 0 ||
          pillar.y_cm < 0 ||
          pillar.x_cm + pillar.width_cm > room.width_cm + 0.5 ||
          pillar.y_cm + pillar.length_cm > room.length_cm + 0.5)
      ) {
        gaps.push(`${pillar.label || 'The column'} is outside the room outline.`);
      }
    }
  }

  if (step === 5) {
    if (config.standards.occupantCount < 1) {
      gaps.push('Tell us how many people sleep in this room.');
    }
    if (config.standards.corridorMin_cm < 45) {
      gaps.push('Choose the minimum clear walkway width (at least 45 cm).');
    }
    if (config.standards.ambientRh_pct <= 0) {
      gaps.push('Set the typical outdoor humidity or choose a climate preset.');
    }
  }

  if (step === 6) {
    for (const bed of config.furniture.filter((item) => item.category === 'sleep')) {
      const label = bed.name.trim() || bed.short_label || 'The bed';
      if (!bed.name.trim()) gaps.push('Give the bed a name.');
      if (bed.width_cm <= 0 || bed.length_cm <= 0 || bed.height_cm <= 0) {
        gaps.push(`Complete width, depth, and height for ${label}.`);
        continue;
      }
      if (bed.clearanceKnown === false) {
        gaps.push(
          `Enter the front clearance for ${label}. Type 0 if the foot of the bed needs no access.`
        );
      }
    }
  }

  if (step === 7) {
    if (config.furniture.length === 0) {
      gaps.push('Add at least one piece of furniture, even if it is a blank custom piece.');
    }
    for (const item of config.furniture) {
      const label = item.name.trim() || item.short_label || 'A furniture piece';
      if (!item.name.trim()) gaps.push('Give every furniture piece a name.');
      if (item.width_cm <= 0 || item.length_cm <= 0 || item.height_cm <= 0) {
        gaps.push(`Complete width, depth, and height for ${label}.`);
        continue;
      }
      if (item.clearanceKnown === false) {
        gaps.push(
          `Enter the front clearance for ${label}. Type 0 if the front genuinely needs no access.`
        );
      }
      if (item.height_cm > room.ceiling_cm - 5 && room.ceiling_cm > 0) {
        gaps.push(`${label} is taller than the room can take with clearance.`);
      }
      const fitsNormal = item.width_cm <= room.width_cm + 0.5 && item.length_cm <= room.length_cm + 0.5;
      const fitsRotated =
        item.orientationLock === 'any' &&
        item.length_cm <= room.width_cm + 0.5 &&
        item.width_cm <= room.length_cm + 0.5;
      if (!fitsNormal && !fitsRotated && room.width_cm > 0 && room.length_cm > 0) {
        gaps.push(`${label} cannot fit inside the room in its allowed orientation.`);
      }
    }
  }

  return Array.from(new Set(gaps));
}

export const RoomIntakeConfigurator: React.FC<RoomIntakeConfiguratorProps> = ({
  currentConfig,
  hasGeneratedPlan,
  onGenerateProject,
  onViewPlan,
  onAiWeightsChanged,
}) => {
  const [boot] = useState<BootState>(() => {
    const snapshot = loadFormSnapshot();
    const canEditPrevious = hasGeneratedPlan && !currentConfig.isPreservedTemplate;
    const initialDraft = snapshot
      ? snapshot.draft
      : canEditPrevious
        ? cloneConfig(currentConfig)
        : createBlankRoomConfig();
    const initialStep = Math.min(
      LAST_STEP,
      Math.max(0, snapshot?.step ?? 0)
    ) as GuideStep;
    return {
      draft: initialDraft,
      step: initialStep,
      savedAt: snapshot?.savedAt || null,
      saveStatus: snapshot ? 'saved' : 'idle',
    };
  });

  const [draft, setDraft] = useState<CustomRoomProjectConfig>(boot.draft);
  const [step, setStep] = useState<GuideStep>(boot.step);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(boot.saveStatus);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(boot.savedAt);
  const [attemptedNext, setAttemptedNext] = useState(false);
  const [building, setBuilding] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const draftRef = useRef(draft);
  const stepRef = useRef(step);
  const noticeTimer = useRef<number | null>(null);
  const buildTimer = useRef<number | null>(null);

  useEffect(() => {
    draftRef.current = draft;
    stepRef.current = step;
  }, [draft, step]);

  const notify = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimer.current = null;
    }, 6500);
  }, []);

  useEffect(
    () => () => {
      if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
      if (buildTimer.current !== null) window.clearTimeout(buildTimer.current);
    },
    []
  );

  // The guided intake is immersive: the page itself never scrolls, only the
  // work area and the step rail do.
  useEffect(() => {
    const previousBody = document.body.style.overflow;
    const previousHtml = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousBody;
      document.documentElement.style.overflow = previousHtml;
    };
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [step]);

  useEffect(() => {
    setSaveStatus('saving');
    const timer = window.setTimeout(() => {
      const result = saveFormSnapshot(draft, step);
      if (result.ok) {
        setSaveStatus('saved');
        setLastSavedAt(result.savedAt);
      } else {
        setSaveStatus('unavailable');
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [draft, step]);

  // Flush the latest answers if the builder is closed by any route other than
  // the debounce, including opening the last built plan.
  useEffect(
    () => () => {
      saveFormSnapshot(draftRef.current, stepRef.current);
    },
    []
  );

  const update = useCallback(
    (updater: (prev: CustomRoomProjectConfig) => CustomRoomProjectConfig) => {
      setBuildError(null);
      setDraft((prev) => updater(prev));
    },
    []
  );

  const goToStep = useCallback(
    (next: GuideStep) => {
      setDirection(next >= step ? 1 : -1);
      setStep(next);
      setAttemptedNext(false);
    },
    [step]
  );

  const gapsByStep = useMemo(
    () => STEP_ORDER.map((orderStep) => getStepGaps(draft, orderStep)),
    [draft]
  );
  const firstIncomplete = gapsByStep.findIndex((gaps) => gaps.length > 0);
  const maxReachable: GuideStep =
    firstIncomplete === -1 ? LAST_STEP : (Math.min(firstIncomplete, LAST_STEP) as GuideStep);
  const currentGaps = gapsByStep[step] ?? [];
  const audit = useMemo(() => auditRoomFeasibility(draft), [draft]);
  const readiness = useMemo(() => getRoomReadiness(draft), [draft]);
  const buildReady = readiness.ready && audit.canSolve;

  const canVisit = useCallback(
    (target: GuideStep) => target <= Math.max(maxReachable, step),
    [maxReachable, step]
  );

  const handleRailClick = useCallback(
    (target: GuideStep) => {
      if (target === step) return;
      if (canVisit(target)) {
        goToStep(target);
        return;
      }
      notify(
        `Finish ${STEP_META[maxReachable].short} first. We keep the questions in order so every measurement stays real.`
      );
    },
    [canVisit, goToStep, maxReachable, notify, step]
  );

  const handleViewPlanClick = useCallback(() => {
    const saved = saveFormSnapshot(draft, step);
    if (saved.ok) {
      setSaveStatus('saved');
      setLastSavedAt(saved.savedAt);
    } else {
      setSaveStatus('unavailable');
    }
    onViewPlan?.();
  }, [draft, onViewPlan, step]);

  const handleStartOver = useCallback(() => {
    const blank = createBlankRoomConfig();
    setDraft(blank);
    setStep(0);
    setDirection(-1);
    setAttemptedNext(false);
    setBuildError(null);
    setBuilding(false);
    clearFormSnapshot();
    const saved = saveFormSnapshot(blank, 0);
    setSaveStatus(saved.ok ? 'saved' : 'unavailable');
    setLastSavedAt(saved.savedAt);
    notify(
      'Fresh blank room started. Nothing is prefilled: every measurement, wall, opening, and item will come from you.'
    );
  }, [notify]);

  const handleBuild = useCallback(() => {
    if (building) return;
    setAttemptedNext(true);
    const blockers = getRoomReadiness(draft).blockers;
    if (blockers.length > 0) {
      notify(blockers[0]);
      return;
    }
    if (!audit.canSolve) {
      const firstError = audit.issues.find((issue) => issue.severity === 'error');
      setBuildError(
        firstError
          ? `${firstError.title} — ${firstError.detail}`
          : 'The engineering audit still finds a physical contradiction.'
      );
      notify(
        firstError
          ? `${firstError.title}: ${firstError.detail}`
          : 'The engineering audit still finds a contradiction. Read the audit notes before building.'
      );
      return;
    }

    setBuilding(true);
    setBuildError(null);
    const snapshot = saveFormSnapshot(draft, LAST_STEP);
    if (snapshot.ok) {
      setSaveStatus('saved');
      setLastSavedAt(snapshot.savedAt);
    } else {
      setSaveStatus('unavailable');
    }

    if (buildTimer.current !== null) window.clearTimeout(buildTimer.current);
    buildTimer.current = window.setTimeout(() => {
      try {
        const result = onGenerateProject(draft);
        if (!result.ok) {
          setBuildError(
            result.error ??
              'No valid arrangement was found. Increase the room, reduce an item, or relax a clearance.'
          );
          setBuilding(false);
          notify('No valid layout was found. Nothing was overwritten; adjust the room and try again.');
          return;
        }
        setBuilding(false);
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'The solver stopped unexpectedly. Your answers are still saved.';
        setBuildError(message);
        setBuilding(false);
        notify('The solver stopped unexpectedly. Your saved answers are untouched.');
      }
    }, 80);
  }, [audit, building, draft, notify, onGenerateProject]);

  const handleContinue = useCallback(() => {
    if (step === LAST_STEP) {
      handleBuild();
      return;
    }
    if (currentGaps.length > 0) {
      setAttemptedNext(true);
      notify(currentGaps[0]);
      return;
    }
    goToStep((step + 1) as GuideStep);
  }, [currentGaps, goToStep, handleBuild, notify, step]);

  const stepMeta = STEP_META[step];
  const progressPct = ((step + 1) / STEP_META.length) * 100;

  const saveLabel =
    saveStatus === 'saving'
      ? 'Saving your answers...'
      : saveStatus === 'saved'
        ? 'All answers saved on this device'
        : saveStatus === 'unavailable'
          ? 'Local saving is unavailable'
          : 'Autosave is ready';
  const saveSubLabel =
    saveStatus === 'unavailable'
      ? 'Keep this tab open until you finish; this browser blocked local storage.'
      : saveStatus === 'saved'
        ? savedTimeLabel(lastSavedAt)
        : 'Every edit is kept after a short pause. You can close this tab and come back.';

  const sharedStepProps: StepProps = {
    draft,
    tileCm: draft.room.tile_cm,
    audit,
    update,
    notify,
    goToStep,
  };

  let stepBody: React.ReactNode;
  switch (step) {
    case 0:
      stepBody = <FloorStep {...sharedStepProps} />;
      break;
    case 1:
      stepBody = <RoomStep {...sharedStepProps} />;
      break;
    case 2:
      stepBody = <DoorsStep {...sharedStepProps} />;
      break;
    case 3:
      stepBody = <WindowsStep {...sharedStepProps} />;
      break;
    case 4:
      stepBody = <PowerStep {...sharedStepProps} />;
      break;
    case 5:
      stepBody = <ClimateStep {...sharedStepProps} />;
      break;
    case 6:
      stepBody = <BedStep {...sharedStepProps} />;
      break;
    case 7:
      stepBody = <FurnitureStep {...sharedStepProps} />;
      break;
    default:
      stepBody = (
        <ReviewStep
          draft={draft}
          tileCm={draft.room.tile_cm}
          audit={audit}
          building={building}
          buildError={buildError}
          hasGeneratedPlan={hasGeneratedPlan}
          onBuild={handleBuild}
          onViewPlan={onViewPlan ? handleViewPlanClick : undefined}
          onStartOver={handleStartOver}
          goToStep={goToStep}
          onAiWeightsChanged={onAiWeightsChanged}
          notify={notify}
        />
      );
  }

  const footerPrimaryLabel =
    step === LAST_STEP
      ? building
        ? 'Testing every placement...'
        : 'Build my plan'
      : 'Continue';
  const footerPrimaryDisabled =
    step === LAST_STEP ? !buildReady || building : false;

  return (
    <div className="fixed inset-0 z-50 flex h-dvh flex-col overflow-hidden bg-[#F7F7F7] text-[#111111]">
      <header className="shrink-0 border-b border-[#DFDFDF] bg-white">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0058A3] text-[#FFDB00]"
            >
              <Ruler className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold tracking-[-0.01em] sm:text-base">
                Room planner
              </div>
              <div className="hidden truncate text-[11px] text-[#767676] sm:block">
                Guided intake · real measurements, real geometry
              </div>
            </div>
          </div>

          <div
            className="hidden min-w-0 items-center gap-2 rounded-full bg-[#FAF7F0] px-3 py-1.5 text-[11px] md:flex"
            aria-live="polite"
          >
            {saveStatus === 'saving' ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#0058A3]" aria-hidden="true" />
            ) : saveStatus === 'unavailable' ? (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
            ) : saveStatus === 'saved' ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
            ) : (
              <Save className="h-3.5 w-3.5 shrink-0 text-[#0058A3]" aria-hidden="true" />
            )}
            <span className="min-w-0">
              <span className="block font-semibold text-[#111111]">{saveLabel}</span>
              <span className="block max-w-[26rem] truncate text-[10px] text-[#767676]">
                {saveSubLabel}
              </span>
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span
              className="inline-flex items-center gap-1 rounded-full bg-[#FAF7F0] px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#484848] md:hidden"
              title={saveLabel}
            >
              {saveStatus === 'saving' ? (
                <Loader2 className="h-3 w-3 animate-spin text-[#0058A3]" aria-hidden="true" />
              ) : saveStatus === 'unavailable' ? (
                <AlertTriangle className="h-3 w-3 text-amber-700" aria-hidden="true" />
              ) : (
                <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
              )}
              <span aria-live="polite">
                {saveStatus === 'saving' ? 'Saving' : saveStatus === 'unavailable' ? 'No save' : 'Saved'}
              </span>
            </span>
            {hasGeneratedPlan && onViewPlan && (
              <button
                type="button"
                onClick={handleViewPlanClick}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#DFDFDF] bg-white px-3 py-1.5 text-[11px] font-bold text-[#111111] transition-colors hover:border-[#0058A3] hover:text-[#0058A3]"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">View plan</span>
              </button>
            )}
          </div>
        </div>
        <div
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={STEP_META.length}
          aria-valuenow={step + 1}
          aria-label={`Guided intake step ${step + 1} of ${STEP_META.length}`}
          className="h-1 w-full bg-[#EFEFEF]"
        >
          <div
            className="h-full bg-[#0058A3] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      <nav
        aria-label="Guided intake steps"
        className="shrink-0 overflow-x-auto border-b border-[#DFDFDF] bg-white px-2 py-2 lg:hidden"
      >
        <div className="flex w-max items-center gap-1.5">
          {STEP_META.map((meta, index) => {
            const target = index as GuideStep;
            const active = target === step;
            const complete = index < maxReachable;
            return (
              <button
                key={meta.short}
                type="button"
                onClick={() => handleRailClick(target)}
                aria-current={active ? 'step' : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[10px] font-bold whitespace-nowrap transition-colors ${
                  active
                    ? 'border-[#0058A3] bg-[#0058A3] text-white'
                    : complete
                      ? 'border-[#0058A3]/30 bg-[#F0F6FC] text-[#0058A3]'
                      : 'border-[#DFDFDF] bg-white text-[#767676]'
                }`}
              >
                <span className="tabular-nums">
                  {complete && !active ? <Check className="h-3 w-3" aria-hidden="true" /> : index + 1}
                </span>
                {meta.short}
              </button>
            );
          })}
        </div>
      </nav>

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-64 shrink-0 flex-col border-r border-[#DFDFDF] bg-white lg:flex">
          <div className="border-b border-[#EFEFEF] px-5 py-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#767676]">
              Guided intake
            </div>
            <div className="mt-1 text-xs font-semibold text-[#111111]">
              Step {step + 1} of {STEP_META.length}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[#767676]">
              {step === LAST_STEP
                ? 'One last check, then the solver tests every placement.'
                : 'The next question adapts to the floor and answers you already gave.'}
            </p>
          </div>
          <nav aria-label="Step rail" className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
            <ol className="space-y-1">
              {STEP_META.map((meta, index) => {
                const target = index as GuideStep;
                const active = target === step;
                const complete = index < maxReachable;
                return (
                  <li key={meta.short}>
                    <button
                      type="button"
                      onClick={() => handleRailClick(target)}
                      aria-current={active ? 'step' : undefined}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'bg-[#F0F6FC]'
                          : complete
                            ? 'hover:bg-[#FAF7F0]'
                            : 'hover:bg-[#FAF7F0]'
                      }`}
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tabular-nums ${
                          active
                            ? 'bg-[#0058A3] text-white'
                            : complete
                              ? 'bg-[#F0F6FC] text-[#0058A3] ring-1 ring-[#0058A3]/30'
                              : 'bg-[#F7F7F7] text-[#767676] ring-1 ring-[#DFDFDF]'
                        }`}
                      >
                        {complete && !active ? <Check className="h-3 w-3" aria-hidden="true" /> : index + 1}
                      </span>
                      <span className="min-w-0">
                        <span
                          className={`block truncate text-xs font-bold ${
                            active ? 'text-[#0058A3]' : 'text-[#111111]'
                          }`}
                        >
                          {meta.short}
                        </span>
                        <span className="block truncate text-[10px] text-[#767676]">
                          {active ? 'You are here' : complete ? 'Complete' : 'Up next'}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
          <div className="border-t border-[#EFEFEF] p-3">
            <div className="rounded-xl border border-[#DFDFDF] bg-[#FAF7F0] p-3">
              <div className="flex items-start gap-2">
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0058A3]" aria-hidden="true" />
                <p className="text-[11px] leading-relaxed text-[#484848]">
                  Nothing is sent anywhere. Your draft is restored on this device, including the
                  step you were on.
                </p>
              </div>
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:py-7">
              <main className="min-w-0">
                <div className="mb-5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#0058A3]">
                    Step {step + 1} · {stepMeta.short}
                  </div>
                  <h1 className="mt-1 text-xl font-bold leading-tight tracking-[-0.01em] sm:text-2xl">
                    {stepMeta.question}
                  </h1>
                  <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-[#767676] sm:text-sm">
                    {stepMeta.subtitle}
                  </p>
                </div>

                <details className="mb-4 rounded-xl border border-[#DFDFDF] bg-white p-3 lg:hidden">
                  <summary className="cursor-pointer text-xs font-bold text-[#111111]">
                    Live room snapshot
                  </summary>
                  <div className="mt-2">
                    <LiveShellPreviewSvg config={draft} />
                  </div>
                </details>

                {/* The step body must swap immediately. An exit animation gate
                    here can leave the previous step on screen when a browser
                    throttles animation frames (for example an occluded tab). */}
                <motion.div
                  key={step}
                  initial={{ opacity: 0, x: direction * 18 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                >
                  {stepBody}
                </motion.div>
              </main>

              <aside className="hidden lg:block">
                <div className="sticky top-0 space-y-3">
                  <div className="rounded-xl border border-[#DFDFDF] bg-white p-3">
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#767676]">
                          Live shell
                        </div>
                        <div className="text-xs font-bold text-[#111111]">Your room so far</div>
                      </div>
                      <span className="rounded-full bg-[#F0F6FC] px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-[#0058A3]">
                        Editing
                      </span>
                    </div>
                    <LiveShellPreviewSvg config={draft} />
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <MetricCard
                        label="Floor area"
                        value={
                          draft.room.width_cm > 0 && draft.room.length_cm > 0
                            ? `${round1((draft.room.width_cm * draft.room.length_cm) / 10000)} m²`
                            : '—'
                        }
                      />
                      <MetricCard
                        label={floorGridLabel(draft.room.floorFinish)}
                        value={
                          draft.room.width_cm > 0 && draft.room.tile_cm > 0
                            ? `${round1(draft.room.width_cm / draft.room.tile_cm)} × ${round1(
                                draft.room.length_cm / draft.room.tile_cm
                              )}`
                            : '—'
                        }
                      />
                      <MetricCard label="Pieces" value={`${draft.furniture.length}`} />
                      <MetricCard
                        label="Openings"
                        value={`${draft.doors.length}D · ${draft.windows.length}W`}
                      />
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-[#767676]">
                      {floorModuleSummary(draft.room.floorFinish, draft.room.tile_cm)}
                    </p>
                  </div>

                  {currentGaps.length > 0 && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-950">
                      <div className="flex items-center gap-1.5 font-bold">
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        Still needed on this step
                      </div>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4">
                        {currentGaps.slice(0, 4).map((gap) => (
                          <li key={gap}>{gap}</li>
                        ))}
                      </ul>
                      {currentGaps.length > 4 && (
                        <p className="mt-1 font-semibold">+{currentGaps.length - 4} more below.</p>
                      )}
                    </div>
                  )}

                  <div className="rounded-xl border border-[#DFDFDF] bg-white p-3.5">
                    <div className="text-xs font-bold text-[#111111]">
                      The app is asking, not assuming
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#767676]">
                      Blank stays blank. We never insert a tile size, a bed, a wall label, or a
                      furniture item without your answer. If something is missing, the review names
                      it plainly.
                    </p>
                  </div>
                </div>
              </aside>
            </div>
          </div>

          <footer className="shrink-0 border-t border-[#DFDFDF] bg-white">
            <div className="mx-auto w-full max-w-6xl px-4 py-3 sm:px-6">
              {attemptedNext && currentGaps.length > 0 && (
                <div
                  role="alert"
                  className="mb-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-950"
                >
                  <span className="font-bold">Still needed: </span>
                  {currentGaps[0]}
                  {currentGaps.length > 1 && (
                    <span className="font-semibold"> (+{currentGaps.length - 1} more)</span>
                  )}
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => goToStep((Math.max(0, step - 1) as GuideStep))}
                  disabled={step === 0 || building}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#DFDFDF] bg-white px-4 py-2.5 text-xs font-bold text-[#111111] transition-colors hover:border-[#0058A3] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Back
                </button>

                <div className="hidden min-w-0 flex-1 px-4 text-center sm:block" aria-live="polite">
                  <div className="truncate text-[11px] font-semibold text-[#111111]">{saveLabel}</div>
                  <div className="truncate text-[10px] text-[#767676]">{saveSubLabel}</div>
                </div>

                <button
                  type="button"
                  onClick={handleContinue}
                  disabled={footerPrimaryDisabled}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#0058A3] px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#004F93] disabled:cursor-not-allowed disabled:bg-[#A9BED2]"
                >
                  {step === LAST_STEP && building ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : step === LAST_STEP ? (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : null}
                  {footerPrimaryLabel}
                  {step !== LAST_STEP && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
              </div>
            </div>
          </footer>
        </div>
      </div>

      <AnimatePresence>
        {notice && (
          <motion.div
            key="notice"
            role="status"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="fixed right-3 top-16 z-[60] flex max-w-sm items-start gap-2 rounded-xl border border-[#0058A3]/25 bg-white p-3 shadow-lg"
          >
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#0058A3]" aria-hidden="true" />
            <p className="text-xs leading-relaxed text-[#111111]">{notice}</p>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss message"
              className="ml-1 shrink-0 rounded-full p-0.5 text-[#767676] hover:bg-[#F7F7F7] hover:text-[#111111]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
