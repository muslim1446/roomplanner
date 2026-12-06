import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  Loader2,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { BUILDING_CODES, CLIMATE_PRESETS } from '../../data/standardsDatabase';
import type { CustomRoomProjectConfig } from '../../types/roomConfig';
import { FLOOR_FINISH_LABELS, getRoomReadiness } from '../../utils/projectDefaults';
import type { FeasibilityAudit, FeasibilityIssue } from '../../utils/universalPhysics';
import {
  getCivilNetRuntimeInfo,
  resetCivilNetToBuiltin,
  setCustomCivilNetWeights,
  validateCivilNetWeightsJSON,
} from '../../utils/civilNetAI';
import type { GuideStep } from './guideTypes';
import { STEP_META } from './guideTypes';
import { MetricCard, SectionHeading, floorModuleSummary, round1 } from './guideUi';

interface ReviewStepProps {
  draft: CustomRoomProjectConfig;
  tileCm: number;
  audit: FeasibilityAudit;
  building: boolean;
  buildError: string | null;
  hasGeneratedPlan: boolean;
  onBuild: () => void;
  onViewPlan?: () => void;
  onStartOver: () => void;
  goToStep: (step: GuideStep) => void;
  onAiWeightsChanged?: () => void;
  notify?: (message: string) => void;
}

function blockerStep(blocker: string): GuideStep {
  const text = blocker.toLowerCase();
  if (
    text.includes('floor') ||
    text.includes('plank') ||
    text.includes('tile') ||
    text.includes('mat module') ||
    text.includes('planning-grid')
  ) {
    return 0;
  }
  if (
    text.includes('room width') ||
    text.includes('room length') ||
    text.includes('ceiling height')
  ) {
    return 1;
  }
  if (text.includes('door')) return 2;
  if (text.includes('window')) return 3;
  if (
    text.includes('person') ||
    text.includes('walkway') ||
    text.includes('humidity')
  ) {
    return 5;
  }
  if (text.includes('bed')) return 6;
  return 7;
}

const severityStyles: Record<FeasibilityIssue['severity'], string> = {
  error: 'border-red-200 bg-red-50 text-red-950',
  warning: 'border-amber-200 bg-amber-50 text-amber-950',
  info: 'border-sky-200 bg-sky-50 text-sky-950',
};

const ReviewIssue: React.FC<{ issue: FeasibilityIssue }> = ({ issue }) => (
  <div className={`rounded-lg border p-3 text-xs leading-relaxed ${severityStyles[issue.severity]}`}>
    <div className="flex items-start gap-2">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <div>
        <div className="font-bold">{issue.title}</div>
        <p className="mt-0.5 opacity-90">{issue.detail}</p>
        {issue.fixHint && <p className="mt-1 font-semibold opacity-90">How to fix it: {issue.fixHint}</p>}
      </div>
    </div>
  </div>
);

export const ReviewStep: React.FC<ReviewStepProps> = ({
  draft,
  tileCm,
  audit,
  building,
  buildError,
  hasGeneratedPlan,
  onBuild,
  onViewPlan,
  onStartOver,
  goToStep,
  onAiWeightsChanged,
  notify,
}) => {
  const [confirmStartOver, setConfirmStartOver] = useState(false);
  const [hasCustomWeights, setHasCustomWeights] = useState<boolean>(
    () => getCivilNetRuntimeInfo().source === 'laptop_trained'
  );
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleUploadWeightsFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!validateCivilNetWeightsJSON(parsed)) {
        notify?.('That file does not match spatial_civilization_ai.json format.');
        return;
      }
      setCustomCivilNetWeights(parsed);
      setHasCustomWeights(true);
      onAiWeightsChanged?.();
      notify?.('Laptop-trained AI model loaded in your browser.');
    } catch {
      notify?.('Could not read that JSON file. Choose spatial_civilization_ai.json.');
    }
  };

  const handleResetWeights = () => {
    resetCivilNetToBuiltin();
    setHasCustomWeights(false);
    onAiWeightsChanged?.();
    notify?.('Switched back to built-in spatial model.');
  };

  const readiness = useMemo(() => getRoomReadiness(draft), [draft]);
  const buildReady = readiness.ready && audit.canSolve;
  const bedCount = draft.furniture.filter((item) => item.category === 'sleep').length;
  const poweredCount = draft.furniture.filter((item) => item.needsPower).length;
  const code = BUILDING_CODES[draft.standards.codeStandard] ?? BUILDING_CODES.CUSTOM;

  const extraWarnings = useMemo(() => {
    const warnings: FeasibilityIssue[] = [];
    if (bedCount === 0) {
      warnings.push({
        severity: 'warning',
        title: 'No Bed Recorded',
        detail:
          'This room can still be arranged, but a bedroom normally needs a bed. Add one in the Beds step if this room is for sleeping.',
      });
    }
    if (draft.furniture.length > 0 && draft.windows.length === 0 && draft.doors.length === 0) {
      warnings.push({
        severity: 'info',
        title: 'No Openings Recorded',
        detail:
          'The plan will show a closed shell. Add real doors and windows whenever you have their measurements.',
      });
    }
    return warnings;
  }, [bedCount, draft.doors.length, draft.furniture.length, draft.windows.length]);

  const technicalIssues = useMemo(
    () => [...audit.issues, ...extraWarnings],
    [audit.issues, extraWarnings]
  );

  return (
    <div className="space-y-7">
      <section className="rounded-2xl border border-[#0058A3]/25 bg-[#F0F6FC] p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0058A3] text-white">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-bold text-[#111111]">Final engineering check</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#484848]">
              Every answer is already saved on this device. Before building, we re-read the whole
              room: real door swings, bed access, walkway width, socket reach, window daylight, and
              furniture footprints. If a placement is impossible, we explain it instead of quietly
              inventing a number.
            </p>
          </div>
        </div>
      </section>

      <section>
        <SectionHeading
          step="1"
          title={buildReady ? 'Everything required is in place' : 'A few answers still need you'}
          help={
            buildReady
              ? 'Nothing is missing. The build step will test every furniture arrangement against the geometry you entered.'
              : 'These are not vague warnings. Each line names the exact measurement or choice the solver still needs.'
          }
        />
        {buildReady ? (
          <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs leading-relaxed text-emerald-950">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <div>
              <div className="font-bold">Ready to build</div>
              <p className="mt-0.5">
                All required measurements and choices are present. You can still go back and change
                anything; the saved draft updates automatically.
              </p>
            </div>
          </div>
        ) : (
          <ul className="mt-3 space-y-2">
            {readiness.blockers.map((blocker) => {
              const target = blockerStep(blocker);
              return (
                <li
                  key={blocker}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-950"
                >
                  <span className="flex min-w-0 items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{blocker}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => goToStep(target)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:border-amber-600"
                  >
                    Fix in {STEP_META[target].short}
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {readiness.ready && !audit.canSolve && (
          <div className="mt-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs leading-relaxed text-red-950">
            <div className="font-bold">The engineering audit still finds a physical contradiction</div>
            <p className="mt-0.5">
              The individual answers are filled in, but they cannot all be true together. Read the
              error notes below, then correct the room, opening, or furniture that is out of bounds.
            </p>
          </div>
        )}
      </section>

      <section>
        <SectionHeading
          step="2"
          title="What the solver will receive"
          help="A quick audit of the room as it stands. These numbers come from your answers, not from a preferred template."
        />
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <MetricCard
            label="Room"
            value={
              draft.room.width_cm > 0 && draft.room.length_cm > 0
                ? `${round1(draft.room.width_cm)} × ${round1(draft.room.length_cm)} cm`
                : 'Not set'
            }
          />
          <MetricCard
            label="Floor area"
            value={audit.roomAreaM2 > 0 ? `${audit.roomAreaM2} m²` : 'Not set'}
          />
          <MetricCard
            label="Ceiling"
            value={draft.room.ceiling_cm > 0 ? `${round1(draft.room.ceiling_cm)} cm` : 'Not set'}
          />
          <MetricCard label="Floor module" value={floorModuleSummary(draft.room.floorFinish, tileCm)} />
          <MetricCard
            label="Openings"
            value={`${draft.doors.length} doors · ${draft.windows.length} windows`}
          />
          <MetricCard
            label="Fixed services"
            value={`${draft.sockets.length} outlets · ${draft.fans.length} fans · ${draft.acUnits.length} AC`}
          />
          <MetricCard
            label="People"
            value={
              draft.standards.occupantCount > 0
                ? `${draft.standards.occupantCount} sleeper${
                    draft.standards.occupantCount === 2 ? 's' : ''
                  }`
                : 'Not set'
            }
          />
          <MetricCard
            label="Furniture"
            value={`${draft.furniture.length} pieces · ${bedCount} beds`}
          />
          <MetricCard
            label="Footprint"
            value={
              audit.roomAreaM2 > 0
                ? `${audit.footprintRatioPct}% of floor`
                : 'Not calculated'
            }
            tone={audit.footprintRatioPct > 76 ? 'warn' : 'default'}
          />
          <MetricCard
            label="Standard"
            value={draft.standards.codeStandard === 'CUSTOM' ? 'Custom limits' : code.name}
          />
          <MetricCard
            label="Climate"
            value={CLIMATE_PRESETS[draft.standards.climatePreset]?.name ?? 'Custom climate'}
          />
          <MetricCard
            label="Powered pieces"
            value={poweredCount > 0 ? `${poweredCount} need power` : 'None'}
            tone={poweredCount > 0 && draft.sockets.length === 0 ? 'warn' : 'default'}
          />
        </div>
      </section>

      {technicalIssues.length > 0 && (
        <section>
          <details open className="rounded-xl border border-[#DFDFDF] bg-white p-4">
            <summary className="cursor-pointer text-sm font-bold text-[#111111]">
              Engineering audit ({technicalIssues.length}{' '}
              {technicalIssues.length === 1 ? 'note' : 'notes'})
            </summary>
            <p className="mt-1.5 text-xs leading-relaxed text-[#767676]">
              Errors stop the build because the room cannot physically exist as entered. Warnings
              do not stop it, but they are real constraints; read them before you trust a layout.
            </p>
            <div className="mt-3 space-y-2">
              {technicalIssues.map((issue, index) => (
                <ReviewIssue key={`${issue.title}-${index}`} issue={issue} />
              ))}
            </div>
          </details>
        </section>
      )}

      <section className="rounded-2xl border border-[#DFDFDF] bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#111111]">Build the room plan</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#484848]">
              The solver will test real placements, not draw around assumptions. It checks door
              sweeps, bed-side access, front clearance, window daylight, socket reach, and structural
              obstacles. You will get a best layout, alternates, and rejected layouts with reasons.
            </p>
          </div>
          <Sparkles className="h-5 w-5 shrink-0 text-[#0058A3]" aria-hidden="true" />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onBuild}
            disabled={!buildReady || building}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0058A3] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#004F93] disabled:cursor-not-allowed disabled:bg-[#A9BED2]"
          >
            {building ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Testing every placement...
              </>
            ) : (
              <>
                <Play className="h-4 w-4" aria-hidden="true" />
                Build my room plan
              </>
            )}
          </button>
          {hasGeneratedPlan && onViewPlan && (
            <button
              type="button"
              onClick={onViewPlan}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-[#DFDFDF] bg-white px-5 py-3 text-sm font-bold text-[#111111] transition-colors hover:border-[#0058A3] hover:text-[#0058A3]"
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              View last built plan
            </button>
          )}
        </div>

        {!buildReady && (
          <p className="mt-3 text-xs font-semibold text-amber-800">
            The build button unlocks after every missing answer and audit error above is resolved.
            Your current draft is still saved.
          </p>
        )}
        {buildError && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs leading-relaxed text-red-950"
          >
            <div className="font-bold">We could not build a valid plan</div>
            <p className="mt-0.5">{buildError}</p>
            <p className="mt-1">
              Nothing was overwritten. Adjust the room or the furniture and try again; your answers
              remain saved on this device.
            </p>
          </div>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-[#767676]">
          Tip: if the first build feels tight, try a smaller bed, remove a secondary piece, or widen
          the walkway before changing structural measurements. The draft autosaves after every edit.
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFEFEF] pt-3">
          <div className="text-[11px] text-[#767676]">
            Optional: load <span className="font-semibold text-[#111111]">spatial_civilization_ai.json</span> trained on your laptop. Runs locally in this browser.
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleUploadWeightsFile}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DFDFDF] bg-[#FAF7F0] px-3.5 py-1.5 text-xs font-bold text-[#111111] transition-colors hover:border-[#0058A3] hover:text-[#0058A3]"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              {hasCustomWeights ? 'Replace AI file' : 'Load AI file (.json)'}
            </button>
            {hasCustomWeights && (
              <button
                type="button"
                onClick={handleResetWeights}
                className="rounded-full border border-[#DFDFDF] bg-white px-3 py-1.5 text-xs font-semibold text-[#484848] hover:border-[#111111] hover:text-[#111111]"
              >
                Use built-in
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="border-t border-[#EFEFEF] pt-5">
        {!confirmStartOver ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-[#111111]">Want a clean room?</div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#767676]">
                Start over clears the saved answers on this device. A previously generated plan stays
                viewable until you build a new one.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConfirmStartOver(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DFDFDF] bg-white px-4 py-2 text-xs font-bold text-[#484848] transition-colors hover:border-red-300 hover:text-red-700"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Start over
            </button>
          </div>
        ) : (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs leading-relaxed text-red-950">
            <div className="font-bold">Start over with a blank room?</div>
            <p className="mt-0.5">
              This clears the guided answers saved on this device. It does not delete a plan you
              already built.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmStartOver(false);
                  onStartOver();
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-red-700 px-4 py-2 text-xs font-bold text-white hover:bg-red-800"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Yes, start fresh
              </button>
              <button
                type="button"
                onClick={() => setConfirmStartOver(false)}
                className="rounded-full border border-red-200 bg-white px-4 py-2 text-xs font-bold text-red-900 hover:border-red-400"
              >
                Keep my answers
              </button>
            </div>
          </div>
        )}
      </section>

      <p className="text-center text-[11px] text-[#767676]">
        {FLOOR_FINISH_LABELS[draft.room.floorFinish]} ·{' '}
        {draft.room.floorFinish === 'unspecified'
          ? 'floor still to be chosen'
          : floorModuleSummary(draft.room.floorFinish, tileCm)}
      </p>
    </div>
  );
};
