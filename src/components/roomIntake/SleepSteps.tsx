import React, { useMemo, useState } from 'react';
import { BedDouble, ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import {
  BEDDING_PATTERN_OPTIONS,
  FURNITURE_CATALOG_PRESETS,
  UNIVERSAL_BED_DATABASE,
  type BedDatabaseEntry,
  type FurnitureCatalogPreset,
} from '../../data/standardsDatabase';
import type {
  BeddingStyle,
  CustomRoomProjectConfig,
  FurnitureRequestItem,
} from '../../types/roomConfig';
import { FurnitureEditor } from './FurnitureEditor';
import type { StepProps } from './guideTypes';
import {
  CATEGORY_OPTIONS,
  EmptyState,
  Field,
  InlineAddButton,
  LiveShellPreviewSvg,
  SectionHeading,
  makeId,
  round1,
} from './guideUi';

const selectClass =
  'w-full rounded-lg border border-[#DFDFDF] bg-white px-3 py-2.5 text-sm font-medium text-[#111111] outline-none focus:border-[#0058A3] focus:ring-2 focus:ring-[#0058A3]/20';

const BED_REGIONS = ['ALL', 'MY/SG', 'US', 'UK', 'EU', 'JP', 'AU', 'Specialty'] as const;

function patchFurnitureItem(
  prev: CustomRoomProjectConfig,
  id: string,
  patch: Partial<FurnitureRequestItem>
): CustomRoomProjectConfig {
  return {
    ...prev,
    furniture: prev.furniture.map((f) => {
      if (f.id !== id) return f;
      const next = { ...f, ...patch };
      if (patch.name !== undefined && (!f.short_label.trim() || f.short_label === f.name)) {
        next.short_label = patch.name;
      }
      return next;
    }),
  };
}

function furnitureDims(item: FurnitureRequestItem): string {
  if (item.width_cm <= 0 || item.length_cm <= 0 || item.height_cm <= 0) {
    return 'Dimensions incomplete';
  }
  return `${round1(item.width_cm)} × ${round1(item.length_cm)} × ${round1(item.height_cm)} cm`;
}

export const BedStep: React.FC<StepProps> = ({ draft, tileCm, update, notify }) => {
  const [region, setRegion] = useState<string>('ALL');
  const [selectedKey, setSelectedKey] = useState<string>(
    () => UNIVERSAL_BED_DATABASE[0]?.key ?? ''
  );
  const [selectedBedding, setSelectedBedding] = useState<BeddingStyle>('plain');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const beds = draft.furniture.filter((f) => f.category === 'sleep');
  const filteredBeds = useMemo(
    () =>
      region === 'ALL'
        ? UNIVERSAL_BED_DATABASE
        : UNIVERSAL_BED_DATABASE.filter((bed) => bed.region === region),
    [region]
  );

  const addBed = (entry: BedDatabaseEntry) => {
    const id = makeId('bed');
    const short = entry.label.split(' (')[0];
    const item: FurnitureRequestItem = {
      id,
      name: short,
      short_label: short,
      category: 'sleep',
      width_cm: entry.width_cm,
      length_cm: entry.length_cm,
      height_cm: entry.defaultHeight_cm,
      clearance_cm: entry.recommendedClearance_cm,
      clearanceKnown: true,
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
      bedStandardKey: entry.key,
      notes: entry.standardNote,
    };
    update((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
    setExpandedId(id);
    notify(`${short} added from the bed database. Every dimension, clearance rule, and bedding choice stays editable.`);
  };

  const addCustomBed = () => {
    const id = makeId('bed');
    const item: FurnitureRequestItem = {
      id,
      name: '',
      short_label: '',
      category: 'sleep',
      width_cm: 0,
      length_cm: 0,
      height_cm: 0,
      clearance_cm: 0,
      clearanceKnown: false,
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
      notes: '',
    };
    update((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
    setExpandedId(id);
    notify('Blank custom bed added. Give it a name and enter the measured mattress or frame dimensions.');
  };

  return (
    <div className="space-y-6">
      <section>
        <SectionHeading
          step="1"
          title="Start from a mattress standard or a blank bed"
          help="A standard is only a starting point. The solver uses the final width, depth, height, and clearance that you leave in the editor."
        />
        <div className="mt-3 rounded-xl border border-[#DFDFDF] bg-[#FAF7F0] p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <Field label="Region" htmlFor="bed-region" className="sm:col-span-4">
              <select
                id="bed-region"
                value={region}
                onChange={(e) => {
                  const nextRegion = e.target.value;
                  setRegion(nextRegion);
                  const first = UNIVERSAL_BED_DATABASE.find(
                    (bed) => nextRegion === 'ALL' || bed.region === nextRegion
                  );
                  if (first) setSelectedKey(first.key);
                }}
                className={selectClass}
              >
                {BED_REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r === 'ALL' ? 'All regions' : r}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Standard size" htmlFor="bed-standard" className="sm:col-span-5">
              <select
                id="bed-standard"
                value={selectedKey}
                onChange={(e) => setSelectedKey(e.target.value)}
                className={selectClass}
              >
                {filteredBeds.map((bed) => (
                  <option key={bed.key} value={bed.key}>
                    {bed.label}
                  </option>
                ))}
              </select>
            </Field>
            <div className="flex items-end sm:col-span-3">
              <button
                type="button"
                onClick={() => {
                  const entry = UNIVERSAL_BED_DATABASE.find((bed) => bed.key === selectedKey);
                  if (entry) addBed(entry);
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#0058A3] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#004F93]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add this bed
              </button>
            </div>
          </div>

          <div className="mt-4 border-t border-[#E5DEC9] pt-3">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#767676]">
              Bedding style for newly added beds
            </div>
            <div className="flex flex-wrap gap-1.5">
              {BEDDING_PATTERN_OPTIONS.map((option) => {
                const active = selectedBedding === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedBedding(option.id)}
                    className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-[#0058A3] bg-[#0058A3] text-white'
                        : 'border-[#DFDFDF] bg-white text-[#484848] hover:border-[#0058A3] hover:text-[#0058A3]'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={addCustomBed}
          className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[#DFDFDF] bg-white px-4 py-2 text-xs font-bold text-[#111111] transition-colors hover:border-[#0058A3]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add a blank custom bed
        </button>
      </section>

      <section className="border-t border-[#EFEFEF] pt-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#111111]">
            Beds in this room <span className="tabular-nums text-[#767676]">({beds.length})</span>
          </h3>
          <span className="text-[11px] text-[#767676]">
            Two sleepers require both long sides clear.
          </span>
        </div>

        {beds.length === 0 ? (
          <EmptyState
            icon={<BedDouble className="h-5 w-5" aria-hidden="true" />}
            title="No bed added yet"
            description="Choose a standard above or start with a blank bed. You can also add a bed later from the furniture step."
          />
        ) : (
          <div className="space-y-3">
            {beds.map((bed, index) => {
              const expanded = expandedId === bed.id;
              return (
                <div key={bed.id} className="rounded-xl border border-[#DFDFDF] bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#111111]">
                        <BedDouble className="h-4 w-4 shrink-0 text-[#0058A3]" aria-hidden="true" />
                        <span className="truncate">{bed.name || `Untitled bed ${index + 1}`}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#767676] tabular-nums">
                        {furnitureDims(bed)} · {bed.clearance_cm > 0 ? `${round1(bed.clearance_cm)} cm front space` : 'front space not set'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : bed.id)}
                        className="inline-flex items-center gap-1 rounded-full border border-[#DFDFDF] bg-[#FAF7F0] px-3 py-1.5 text-[11px] font-bold text-[#111111] hover:border-[#0058A3]"
                      >
                        {expanded ? 'Done' : 'Edit bed'}
                        {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${bed.name || 'bed'}`}
                        onClick={() =>
                          update((prev) => ({
                            ...prev,
                            furniture: prev.furniture.filter((f) => f.id !== bed.id),
                          }))
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700 hover:underline"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Remove
                      </button>
                    </div>
                  </div>
                  {expanded && (
                    <div className="border-t border-[#EFEFEF] bg-[#FCFBF8] p-4">
                      <FurnitureEditor
                        item={bed}
                        index={draft.furniture.findIndex((f) => f.id === bed.id)}
                        tileCm={tileCm}
                        config={draft}
                        onChange={(patch) =>
                          update((prev) => patchFurnitureItem(prev, bed.id, patch))
                        }
                        onRemove={() =>
                          update((prev) => ({
                            ...prev,
                            furniture: prev.furniture.filter((f) => f.id !== bed.id),
                          }))
                        }
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

const QUICK_KEYS = [
  'wardrobe_clothing',
  'open_bookshelf',
  'desk_office',
  'nightstand',
  'dresser',
  'prayer_mat',
];

function presetToItem(preset: FurnitureCatalogPreset): FurnitureRequestItem {
  return {
    id: makeId(preset.presetKey),
    name: preset.short_label,
    short_label: preset.short_label,
    category: preset.category,
    width_cm: preset.width_cm,
    length_cm: preset.length_cm,
    height_cm: preset.height_cm,
    clearance_cm: preset.clearance_cm,
    clearanceKnown: true,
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
}

export const FurnitureStep: React.FC<StepProps> = ({ draft, tileCm, update, notify }) => {
  const [selectedPresetKey, setSelectedPresetKey] = useState<string>(
    () => FURNITURE_CATALOG_PRESETS[0]?.presetKey ?? ''
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const quickPicks = useMemo(
    () =>
      QUICK_KEYS.map((key) => FURNITURE_CATALOG_PRESETS.find((preset) => preset.presetKey === key)).filter(
        (preset): preset is FurnitureCatalogPreset => Boolean(preset)
      ),
    []
  );

  const addPreset = (preset: FurnitureCatalogPreset) => {
    const item = presetToItem(preset);
    update((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
    setExpandedId(item.id);
    notify(`${preset.short_label} added as an editable starting point. Check its real dimensions and clearance before building.`);
  };

  const addCustom = () => {
    const id = makeId('custom');
    const item: FurnitureRequestItem = {
      id,
      name: '',
      short_label: '',
      category: 'custom',
      width_cm: 0,
      length_cm: 0,
      height_cm: 0,
      clearance_cm: 0,
      clearanceKnown: false,
      moistureSensitivity: 'none',
      orientationLock: 'any',
      needsPower: false,
      maxCord_cm: 0,
      needsDaylight: false,
      avoidDirectGlare: false,
      mustTouchWall: false,
      avoidWetWall: false,
      fitUnderWindowSill: false,
      notes: '',
    };
    update((prev) => ({ ...prev, furniture: [...prev.furniture, item] }));
    setExpandedId(id);
    notify('Blank custom piece added. Name it and enter its measured width, depth, height, clearance, and needs.');
  };

  const categoryLabel = (category: FurnitureRequestItem['category']) =>
    CATEGORY_OPTIONS.find((option) => option.value === category)?.label ?? category;

  return (
    <div className="space-y-6">
      <section>
        <SectionHeading
          step="1"
          title="Start from a common piece, or add something blank"
          help="Presets only seed editable fields. We never lock a catalog size in place or assume you own a particular item."
        />
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {quickPicks.map((preset) => (
            <button
              key={preset.presetKey}
              type="button"
              onClick={() => addPreset(preset)}
              className="flex flex-col items-start rounded-xl border border-[#DFDFDF] bg-[#FAF7F0] p-3 text-left transition-all hover:border-[#0058A3] hover:bg-[#F0F6FC]"
            >
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#111111]">
                <Plus className="h-3.5 w-3.5 text-[#0058A3]" aria-hidden="true" />
                {preset.short_label}
              </span>
              <span className="mt-0.5 text-[11px] text-[#767676] tabular-nums">
                {preset.width_cm} × {preset.length_cm} × {preset.height_cm} cm
              </span>
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-col gap-2 rounded-xl border border-[#DFDFDF] bg-white p-3.5 sm:flex-row sm:items-end">
          <Field label="Full catalog" htmlFor="furniture-preset" className="flex-1">
            <select
              id="furniture-preset"
              value={selectedPresetKey}
              onChange={(e) => setSelectedPresetKey(e.target.value)}
              className={selectClass}
            >
              {FURNITURE_CATALOG_PRESETS.map((preset) => (
                <option key={preset.presetKey} value={preset.presetKey}>
                  {preset.label}
                </option>
              ))}
            </select>
          </Field>
          <button
            type="button"
            onClick={() => {
              const preset = FURNITURE_CATALOG_PRESETS.find(
                (p) => p.presetKey === selectedPresetKey
              );
              if (preset) addPreset(preset);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#0058A3] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#004F93]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add selected
          </button>
          <button
            type="button"
            onClick={addCustom}
            className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#DFDFDF] bg-[#FAF7F0] px-4 py-2.5 text-xs font-bold text-[#111111] transition-colors hover:border-[#0058A3]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Blank custom piece
          </button>
        </div>
      </section>

      <section className="border-t border-[#EFEFEF] pt-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#111111]">
            Everything in the room{' '}
            <span className="tabular-nums text-[#767676]">({draft.furniture.length})</span>
          </h3>
          <span className="text-[11px] text-[#767676]">
            Beds can be edited here too, with the same full detail form.
          </span>
        </div>

        {draft.furniture.length === 0 ? (
          <EmptyState
            icon={<Plus className="h-5 w-5" aria-hidden="true" />}
            title="The room is empty"
            description="Add at least one piece above. A bedroom normally needs a bed, but this planner never inserts one for you without asking."
            action={<InlineAddButton onClick={addCustom}>Add a blank piece</InlineAddButton>}
          />
        ) : (
          <div className="space-y-3">
            {draft.furniture.map((item, index) => {
              const expanded = expandedId === item.id;
              return (
                <div
                  key={item.id}
                  data-testid={`furniture-editor-${index}`}
                  className="rounded-xl border border-[#DFDFDF] bg-white"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#111111]">
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#F0F6FC] text-[10px] font-bold text-[#0058A3] tabular-nums">
                          {index + 1}
                        </span>
                        <span className="truncate">{item.name || `Untitled piece ${index + 1}`}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#767676]">
                        <span className="tabular-nums">{furnitureDims(item)}</span> ·{' '}
                        {categoryLabel(item.category)}
                        {item.clearance_cm > 0
                          ? ` · ${round1(item.clearance_cm)} cm front space`
                          : ' · front space not set'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : item.id)}
                        className="inline-flex items-center gap-1 rounded-full border border-[#DFDFDF] bg-[#FAF7F0] px-3 py-1.5 text-[11px] font-bold text-[#111111] hover:border-[#0058A3]"
                      >
                        {expanded ? 'Done' : 'Edit'}
                        {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${item.name || 'piece'}`}
                        onClick={() =>
                          update((prev) => ({
                            ...prev,
                            furniture: prev.furniture.filter((f) => f.id !== item.id),
                          }))
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700 hover:underline"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Remove
                      </button>
                    </div>
                  </div>
                  {expanded && (
                    <div className="border-t border-[#EFEFEF] bg-[#FCFBF8] p-4">
                      <FurnitureEditor
                        item={item}
                        index={index}
                        tileCm={tileCm}
                        config={draft}
                        onChange={(patch) =>
                          update((prev) => patchFurnitureItem(prev, item.id, patch))
                        }
                        onRemove={() =>
                          update((prev) => ({
                            ...prev,
                            furniture: prev.furniture.filter((f) => f.id !== item.id),
                          }))
                        }
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="border-t border-[#EFEFEF] pt-5">
        <SectionHeading
          title="Live shell check"
          help="This preview shows fixed room features. Furniture positions are solved after you press Build."
        />
        <div className="mt-3 rounded-xl border border-[#DFDFDF] bg-white p-3">
          <LiveShellPreviewSvg config={draft} />
        </div>
      </section>
    </div>
  );
};
