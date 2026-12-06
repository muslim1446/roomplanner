import React from 'react';
import { Check, Users } from 'lucide-react';
import {
  BUILDING_CODES,
  CLIMATE_PRESETS,
} from '../../data/standardsDatabase';
import type {
  AccessibilityMode,
  BuildingCodeId,
  ClimatePresetId,
  FloorFinishType,
  WallSide,
} from '../../types/roomConfig';
import { floorModuleLabel } from '../../utils/projectDefaults';
import type { StepProps } from './guideTypes';
import {
  FLOOR_CHOICES,
  Field,
  NumericInput,
  SectionHeading,
  SmartMeasureInput,
  Toggle,
  WALL_ORDER,
  floorModuleHelp,
  floorUnitName,
  round1,
  wallName,
} from './guideUi';

function moduleSuggestions(floor: FloorFinishType): { label: string; cm: number }[] {
  if (floor === 'porcelain_tile') {
    return [
      { label: '30 × 30 cm', cm: 30 },
      { label: '40 × 40 cm', cm: 40 },
      { label: '45 × 45 cm', cm: 45 },
      { label: '60 × 60 cm', cm: 60 },
    ];
  }
  if (floor === 'wood_plank') {
    return [
      { label: '9 cm plank', cm: 9 },
      { label: '12 cm plank', cm: 12 },
      { label: '15 cm plank', cm: 15 },
      { label: '20 cm plank', cm: 20 },
    ];
  }
  if (floor === 'tatami_mat') {
    return [
      { label: '85 cm mat', cm: 85 },
      { label: '90 cm mat', cm: 90 },
      { label: '95 cm mat', cm: 95 },
    ];
  }
  return [
    { label: '40 cm grid', cm: 40 },
    { label: '50 cm grid', cm: 50 },
    { label: '60 cm grid', cm: 60 },
    { label: '100 cm grid', cm: 100 },
  ];
}

export const FloorStep: React.FC<StepProps> = ({ draft, tileCm, update, notify }) => {
  const floor = draft.room.floorFinish;

  const selectFloor = (finish: Exclude<FloorFinishType, 'unspecified'>) => {
    if (finish === floor) return;
    const nextModule = finish === 'polished_concrete' ? 50 : 0;
    update((prev) => ({
      ...prev,
      room: {
        ...prev.room,
        floorFinish: finish,
        tile_cm: nextModule,
      },
    }));
    notify(
      finish === 'polished_concrete'
        ? 'Concrete selected. We prepared a neutral 50 cm planning grid and will not ask for tile size.'
        : `${FLOOR_CHOICES.find((f) => f.id === finish)?.label ?? 'Floor'} selected. The next question now asks for ${floorModuleLabel(
            finish
          ).toLowerCase()}, not a generic tile size.`
    );
  };

  const customModule =
    floor === 'polished_concrete'
      ? 50
      : floor === 'wood_plank'
        ? 15
        : floor === 'tatami_mat'
          ? 90
          : 40;

  return (
    <div className="space-y-7">
      <section>
        <SectionHeading
          step="1"
          title="Choose the real floor finish"
          help="The floor module becomes the planning grid. We ask only for the measurement that actually belongs to your choice."
        />
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {FLOOR_CHOICES.map((choice) => {
            const active = floor === choice.id;
            return (
              <button
                key={choice.id}
                type="button"
                aria-pressed={active}
                onClick={() => selectFloor(choice.id)}
                className={`group flex items-start gap-3 rounded-xl border p-4 text-left transition-all ${
                  active
                    ? 'border-[#0058A3] bg-[#F0F6FC] ring-1 ring-[#0058A3]'
                    : 'border-[#DFDFDF] bg-white hover:border-[#0058A3]'
                }`}
              >
                <span
                  className="mt-0.5 h-12 w-12 shrink-0 rounded-lg border border-black/10 shadow-inner"
                  style={choice.swatch}
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-bold text-[#111111]">
                    {choice.label}
                    {active && <Check className="h-4 w-4 text-[#0058A3]" aria-hidden="true" />}
                  </span>
                  <span className="mt-0.5 block text-[11px] font-semibold uppercase tracking-wider text-[#0058A3]">
                    {choice.tagline}
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-[#767676]">
                    {choice.detail}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {floor === 'unspecified' ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950">
          <strong>No floor has been chosen yet.</strong> We deliberately do not default to a 40 cm
          tile or any other invented module. Pick the finish above and the next measurement will
          adapt to it.
        </div>
      ) : (
        <section className="rounded-xl border border-[#DFDFDF] bg-[#FAF7F0] p-4 sm:p-5">
          <SectionHeading
            step="2"
            title={
              floor === 'polished_concrete'
                ? 'Set the neutral planning-grid interval'
                : `Measure the ${floorModuleLabel(floor).toLowerCase()}`
            }
            help={floorModuleHelp(floor)}
          />
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_220px]">
            <SmartMeasureInput
              id="floor-module"
              label={
                floor === 'porcelain_tile'
                  ? 'One tile edge'
                  : floor === 'wood_plank'
                    ? 'Plank width'
                    : floor === 'tatami_mat'
                      ? 'Mat module width'
                      : 'Planning-grid interval'
              }
              valueCm={tileCm}
              tileCm={tileCm}
              minCm={5}
              maxCm={250}
              onChangeCm={(cm) =>
                update((prev) => ({ ...prev, room: { ...prev.room, tile_cm: cm } }))
              }
              suggestions={moduleSuggestions(floor)}
              placeholder="Enter the measured module"
              help={
                floor === 'polished_concrete'
                  ? '50 cm is a neutral starting interval. Change it to any round planning step you prefer.'
                  : 'This is a real measured size, not a standard we picked for you.'
              }
              required
            />
            <div className="rounded-lg border border-[#DFDFDF] bg-white p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#767676]">
                Current planning module
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-[#111111]">
                {tileCm > 0 ? `${round1(tileCm)} cm` : '—'}
              </div>
              <p className="mt-1 text-[11px] leading-snug text-[#767676]">
                {tileCm > 0
                  ? `Furniture positions are checked on a ${round1(tileCm)} cm ${floor === 'wood_plank' ? 'plank' : floor === 'tatami_mat' ? 'mat' : 'grid'} step.`
                  : 'Enter a module above so the solver has a real grid.'}
              </p>
              {floor === 'polished_concrete' && (
                <button
                  type="button"
                  onClick={() =>
                    update((prev) => ({ ...prev, room: { ...prev.room, tile_cm: 50 } }))
                  }
                  className="mt-2 text-[11px] font-bold text-[#0058A3] hover:underline"
                >
                  Use neutral 50 cm again
                </button>
              )}
            </div>
          </div>
          {floor !== 'polished_concrete' && (
            <p className="mt-3 text-[11px] leading-relaxed text-[#767676]">
              Custom size not listed? Type any value such as{' '}
              <span className="font-semibold tabular-nums">{customModule} cm</span>. You can also
              enter metres or inches.
            </p>
          )}
        </section>
      )}
    </div>
  );
};

export const RoomStep: React.FC<StepProps> = ({ draft, tileCm, audit, update }) => {
  const area =
    draft.room.width_cm > 0 && draft.room.length_cm > 0
      ? round1((draft.room.width_cm * draft.room.length_cm) / 10000)
      : 0;
  const gridUnit = floorUnitName(draft.room.floorFinish);

  return (
    <div className="space-y-7">
      <section>
        <SectionHeading
          step="1"
          title="Clear internal room measurements"
          help="Measure wall to wall, not including skirting boards or built-in cupboards. You can type centimetres, metres, millimetres, feet and inches, or your floor module widths."
        />
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <SmartMeasureInput
            id="room-width"
            label="Width, left to right"
            valueCm={draft.room.width_cm}
            tileCm={tileCm}
            minCm={1}
            maxCm={3000}
            gridUnitName={gridUnit}
            onChangeCm={(cm) =>
              update((prev) => ({ ...prev, room: { ...prev.room, width_cm: cm } }))
            }
            required
          />
          <SmartMeasureInput
            id="room-length"
            label="Length, front to back"
            valueCm={draft.room.length_cm}
            tileCm={tileCm}
            minCm={1}
            maxCm={3000}
            gridUnitName={gridUnit}
            onChangeCm={(cm) =>
              update((prev) => ({ ...prev, room: { ...prev.room, length_cm: cm } }))
            }
            required
          />
          <SmartMeasureInput
            id="room-ceiling"
            label="Ceiling height"
            valueCm={draft.room.ceiling_cm}
            tileCm={tileCm}
            minCm={1}
            maxCm={800}
            onChangeCm={(cm) =>
              update((prev) => ({ ...prev, room: { ...prev.room, ceiling_cm: cm } }))
            }
            required
          />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#767676]">
              Floor area
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-[#111111]">
              {area > 0 ? `${area} m²` : '—'}
            </div>
          </div>
          <div className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#767676]">
              Planning grid
            </div>
            <div className="mt-1 text-sm font-bold tabular-nums text-[#111111]">
              {draft.room.width_cm > 0 && tileCm > 0
                ? `${round1(draft.room.width_cm / tileCm)} × ${round1(
                    draft.room.length_cm / tileCm
                  )} ${gridUnit}`
                : '—'}
            </div>
          </div>
          <div className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#767676]">
              Pre-check
            </div>
            <div className="mt-1 text-sm font-bold text-[#111111]">
              {audit.canSolve ? 'Measurements look usable' : 'Needs attention'}
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-[#EFEFEF] pt-6">
        <SectionHeading
          step="2"
          title="Name the walls and mark wet walls"
          help="Labels appear on the plan and in the assembly guide. A wet wall is an outside rain wall or a wall shared with a bathroom or wet room."
        />
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {WALL_ORDER.map((side) => (
            <div key={side} className="rounded-xl border border-[#DFDFDF] bg-white p-3.5">
              <Field
                label={`${wallName(draft, side)} label`}
                htmlFor={`wall-label-${side}`}
                help="Use a name you will recognise on the plan: window wall, bed wall, entrance wall..."
              >
                <input
                  id={`wall-label-${side}`}
                  type="text"
                  value={draft.room.wallLabels[side]}
                  onChange={(e) =>
                    update((prev) => ({
                      ...prev,
                      room: {
                        ...prev.room,
                        wallLabels: { ...prev.room.wallLabels, [side]: e.target.value },
                      },
                    }))
                  }
                  placeholder={WALL_ORDER.includes(side) ? 'e.g. Window wall' : ''}
                  className="w-full rounded-lg border border-[#DFDFDF] bg-white px-3 py-2.5 text-sm font-medium text-[#111111] outline-none focus:border-[#0058A3] focus:ring-2 focus:ring-[#0058A3]/20"
                />
              </Field>
              <label className="mt-2.5 flex cursor-pointer items-start gap-2 text-xs text-[#484848]">
                <input
                  type="checkbox"
                  checked={draft.room.exteriorWetWalls[side]}
                  onChange={(e) =>
                    update((prev) => ({
                      ...prev,
                      room: {
                        ...prev.room,
                        exteriorWetWalls: {
                          ...prev.room.exteriorWetWalls,
                          [side]: e.target.checked,
                        },
                      },
                    }))
                  }
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#0058A3]"
                />
                <span>
                  <span className="font-semibold text-[#111111]">Wet / rain-exposed wall</span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-[#767676]">
                    Keeps mould-sensitive pieces out of the dampest zone.
                  </span>
                </span>
              </label>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-[#767676]">
          Offset convention: top and bottom wall positions start from the left corner. Left and right
          wall positions start from the bottom corner. The live preview uses the same convention.
        </p>
      </section>
    </div>
  );
};

export const ClimateStep: React.FC<StepProps> = ({ draft, audit, update, notify }) => {
  const standards = draft.standards;

  const applyCode = (codeId: BuildingCodeId) => {
    const code = BUILDING_CODES[codeId];
    update((prev) => ({
      ...prev,
      standards: {
        ...prev.standards,
        codeStandard: codeId,
        corridorMin_cm:
          prev.standards.corridorMin_cm > 0
            ? Math.max(prev.standards.corridorMin_cm, code.minCorridor_cm)
            : code.minCorridor_cm,
      },
    }));
    notify(`${code.name} selected. Minimum walkway guidance starts at ${code.minCorridor_cm} cm.`);
  };

  const applyClimate = (presetId: ClimatePresetId) => {
    const preset = CLIMATE_PRESETS[presetId];
    update((prev) => ({
      ...prev,
      standards: {
        ...prev.standards,
        climatePreset: presetId,
        ...(presetId === 'custom'
          ? {}
          : {
              ambientTemp_c: preset.ambientTemp_c,
              ambientRh_pct: preset.ambientRh_pct,
              windowPeakLux: preset.windowPeakLux,
              paperMoldMaxRh_pct: preset.paperMoldMaxRh_pct,
            }),
      },
    }));
    notify(
      presetId === 'custom'
        ? 'Custom climate selected. Enter the real temperature, humidity, and daylight values below.'
        : `${preset.name} loaded. You can still override every value.`
    );
  };

  const applyAccessibility = (mode: AccessibilityMode) => {
    const nextCorridor =
      mode === 'wheelchair_accessible'
        ? Math.max(95, standards.corridorMin_cm)
        : standards.corridorMin_cm;
    update((prev) => ({
      ...prev,
      standards: {
        ...prev.standards,
        accessibilityMode: mode,
        corridorMin_cm: nextCorridor,
      },
    }));
  };

  return (
    <div className="space-y-7">
      <section>
        <SectionHeading
          step="1"
          title="Building standard and local climate"
          help="Pick the code you want the plan checked against, then the climate that matches the room. Every number remains editable."
        />
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Building standard" htmlFor="building-code">
            <select
              id="building-code"
              value={standards.codeStandard}
              onChange={(e) => applyCode(e.target.value as BuildingCodeId)}
              className="w-full rounded-lg border border-[#DFDFDF] bg-white px-3 py-2.5 text-sm font-medium text-[#111111] outline-none focus:border-[#0058A3] focus:ring-2 focus:ring-[#0058A3]/20"
            >
              {Object.values(BUILDING_CODES).map((code) => (
                <option key={code.id} value={code.id}>
                  {code.name} ({code.citation})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Climate preset" htmlFor="climate-preset">
            <select
              id="climate-preset"
              value={standards.climatePreset}
              onChange={(e) => applyClimate(e.target.value as ClimatePresetId)}
              className="w-full rounded-lg border border-[#DFDFDF] bg-white px-3 py-2.5 text-sm font-medium text-[#111111] outline-none focus:border-[#0058A3] focus:ring-2 focus:ring-[#0058A3]/20"
            >
              {Object.values(CLIMATE_PRESETS).map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <p className="mt-2 rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] px-3 py-2 text-[11px] leading-relaxed text-[#484848]">
          {CLIMATE_PRESETS[standards.climatePreset]?.note ??
            'Enter your own measured climate values below.'}
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <NumericInput
            id="ambient-temp"
            label="Typical temperature"
            value={standards.ambientTemp_c}
            onChange={(value) =>
              update((prev) => ({
                ...prev,
                standards: { ...prev.standards, climatePreset: 'custom', ambientTemp_c: value },
              }))
            }
            min={0}
            max={60}
            suffix="°C"
          />
          <NumericInput
            id="ambient-rh"
            label="Typical outdoor humidity"
            value={standards.ambientRh_pct}
            onChange={(value) =>
              update((prev) => ({
                ...prev,
                standards: { ...prev.standards, climatePreset: 'custom', ambientRh_pct: value },
              }))
            }
            min={0}
            max={100}
            suffix="% RH"
          />
          <NumericInput
            id="peak-lux"
            label="Window peak daylight"
            value={standards.windowPeakLux}
            onChange={(value) =>
              update((prev) => ({
                ...prev,
                standards: { ...prev.standards, climatePreset: 'custom', windowPeakLux: value },
              }))
            }
            min={0}
            max={30000}
            suffix="lux"
          />
          <NumericInput
            id="mold-rh"
            label="Mould-safe paper limit"
            value={standards.paperMoldMaxRh_pct}
            onChange={(value) =>
              update((prev) => ({
                ...prev,
                standards: { ...prev.standards, paperMoldMaxRh_pct: value },
              }))
            }
            min={30}
            max={90}
            suffix="% RH"
          />
        </div>
      </section>

      <section className="border-t border-[#EFEFEF] pt-6">
        <SectionHeading
          step="2"
          title="Who sleeps here?"
          help="A single sleeper needs at least one clear long side of the bed. Two sleepers need access on both sides, and we enforce that before approving a layout."
        />
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[1, 2].map((count) => {
            const active = standards.occupantCount === count;
            return (
              <button
                key={count}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  update((prev) => ({
                    ...prev,
                    standards: {
                      ...prev.standards,
                      occupantCount: count as 1 | 2,
                      requireDualBedSideAccess: count === 2,
                    },
                  }));
                  notify(
                    count === 2
                      ? 'Two sleepers selected. The solver will require clear access on both long sides of every bed.'
                      : 'One sleeper selected. The solver will require at least one clear long side of the bed.'
                  );
                }}
                className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-all ${
                  active
                    ? 'border-[#0058A3] bg-[#F0F6FC] ring-1 ring-[#0058A3]'
                    : 'border-[#DFDFDF] bg-white hover:border-[#0058A3]'
                }`}
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FAF7F0] text-[#0058A3]">
                  <Users className="h-5 w-5" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-sm font-bold text-[#111111]">
                    {count === 1 ? 'One person' : 'Two people'}
                  </span>
                  <span className="mt-0.5 block text-[11px] text-[#767676]">
                    {count === 1
                      ? 'One long side of the bed must stay walkable.'
                      : 'Both long sides of the bed must stay walkable.'}
                  </span>
                </span>
                {active && <Check className="ml-auto h-4 w-4 text-[#0058A3]" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </section>

      <section className="border-t border-[#EFEFEF] pt-6">
        <SectionHeading
          step="3"
          title="Walkway and accessibility"
          help="This is the narrowest path you want to keep clear between furniture. It affects bed access, desk use, and wardrobe doors."
        />
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <SmartMeasureInput
            id="corridor-min"
            label="Minimum clear walkway"
            valueCm={standards.corridorMin_cm}
            tileCm={1}
            minCm={0}
            maxCm={250}
            onChangeCm={(cm) =>
              update((prev) => ({
                ...prev,
                standards: { ...prev.standards, corridorMin_cm: cm },
              }))
            }
            suggestions={[
              { label: '45 cm', cm: 45 },
              { label: '60 cm', cm: 60 },
              { label: '75 cm', cm: 75 },
              { label: '90 cm', cm: 90 },
              { label: '120 cm', cm: 120 },
            ]}
            help="Enter 0 only if you truly have no walkway requirement."
            required
          />
          <Field label="Accessibility mode" htmlFor="access-mode">
            <select
              id="access-mode"
              value={standards.accessibilityMode}
              onChange={(e) => applyAccessibility(e.target.value as AccessibilityMode)}
              className="w-full rounded-lg border border-[#DFDFDF] bg-white px-3 py-2.5 text-sm font-medium text-[#111111] outline-none focus:border-[#0058A3] focus:ring-2 focus:ring-[#0058A3]/20"
            >
              <option value="standard">Standard adult ergonomics</option>
              <option value="dyslexia_child">Dyslexia-friendly, larger guide steps</option>
              <option value="wheelchair_accessible">Wheelchair access, at least 95 cm paths</option>
            </select>
          </Field>
        </div>
      </section>

      <section className="border-t border-[#EFEFEF] pt-6">
        <SectionHeading
          step="4"
          title="Bed and room preferences"
          help="Turn off anything you do not care about. These are preferences, not hidden assumptions."
        />
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Toggle
            checked={standards.avoidFeetFacingWardrobe}
            onChange={(checked) =>
              update((prev) => ({
                ...prev,
                standards: { ...prev.standards, avoidFeetFacingWardrobe: checked },
              }))
            }
            label="Avoid bed feet facing a wardrobe"
            description="Keeps the foot of the bed from pointing into tall storage."
          />
          <Toggle
            checked={standards.avoidFeetFacingDoor}
            onChange={(checked) =>
              update((prev) => ({
                ...prev,
                standards: { ...prev.standards, avoidFeetFacingDoor: checked },
              }))
            }
            label="Avoid bed feet facing the door"
            description="A calmer sightline from the entrance."
          />
          <Toggle
            checked={standards.requireDualBedSideAccess}
            onChange={(checked) =>
              update((prev) => ({
                ...prev,
                standards: { ...prev.standards, requireDualBedSideAccess: checked },
              }))
            }
            label="Require access on both bed sides"
            description="Automatically on for two sleepers, but you can also request it for one."
          />
          <Toggle
            checked={standards.avoidAcDraftOnHead}
            onChange={(checked) =>
              update((prev) => ({
                ...prev,
                standards: { ...prev.standards, avoidAcDraftOnHead: checked },
              }))
            }
            label="Avoid direct AC draft on the pillow"
            description="Penalises an air-conditioner jet aimed at the head of the bed."
          />
          <Toggle
            checked={standards.preserveQiblaPrayerZone}
            onChange={(checked) =>
              update((prev) => ({
                ...prev,
                standards: { ...prev.standards, preserveQiblaPrayerZone: checked },
              }))
            }
            label="Keep a clear prayer-space zone"
            description="Only enable this if a prayer mat will be used in the room."
          />
        </div>
      </section>

      {!audit.canSolve && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950">
          Some statistics are still blank. That is expected at this stage: the review step lists every
          missing answer in plain language.
        </div>
      )}
    </div>
  );
};
