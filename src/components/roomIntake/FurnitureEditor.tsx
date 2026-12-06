import React from 'react';
import { Trash2 } from 'lucide-react';
import type {
  CustomRoomProjectConfig,
  FurnitureRequestItem,
  OrientationLock,
  WallSide,
} from '../../types/roomConfig';
import { BeddingPatternBar } from '../BeddingPatternBar';
import {
  CATEGORY_OPTIONS,
  Field,
  MOISTURE_OPTIONS,
  SmartMeasureInput,
  Toggle,
  WALL_ORDER,
  wallName,
} from './guideUi';

const selectClass =
  'w-full rounded-lg border border-[#DFDFDF] bg-white px-3 py-2.5 text-sm font-medium text-[#111111] outline-none focus:border-[#0058A3] focus:ring-2 focus:ring-[#0058A3]/20';

interface FurnitureEditorProps {
  item: FurnitureRequestItem;
  index: number;
  tileCm: number;
  config: CustomRoomProjectConfig;
  onChange: (patch: Partial<FurnitureRequestItem>) => void;
  onRemove: () => void;
}

export const FurnitureEditor: React.FC<FurnitureEditorProps> = ({
  item,
  index,
  tileCm,
  config,
  onChange,
  onRemove,
}) => {
  const isBed = item.category === 'sleep';

  return (
    <div className="space-y-5">
      <section>
        <div className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-[#0058A3]">
          Identity
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Name" htmlFor={`f-name-${item.id}`} required>
            <input
              id={`f-name-${item.id}`}
              type="text"
              value={item.name}
              onChange={(e) => onChange({ name: e.target.value })}
              placeholder={isBed ? 'e.g. Queen bed' : 'e.g. Study desk'}
              className={selectClass}
            />
          </Field>
          <Field
            label="Short label on plans"
            htmlFor={`f-short-${item.id}`}
            help="Optional. Keep it short so plan labels stay readable."
          >
            <input
              id={`f-short-${item.id}`}
              type="text"
              value={item.short_label}
              onChange={(e) => onChange({ short_label: e.target.value })}
              placeholder="e.g. Desk"
              className={selectClass}
            />
          </Field>
          {!isBed && (
            <Field label="Category" htmlFor={`f-cat-${item.id}`}>
              <select
                id={`f-cat-${item.id}`}
                value={item.category}
                onChange={(e) =>
                  onChange({ category: e.target.value as FurnitureRequestItem['category'] })
                }
                className={selectClass}
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
      </section>

      <section className="border-t border-[#EFEFEF] pt-5">
        <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[#0058A3]">
          Footprint
        </div>
        <p className="mb-2.5 text-xs leading-relaxed text-[#767676]">
          Width runs across the front. Depth is front-to-back. Height is floor to the highest point.
          Front clearance is the usable space a person needs in front of the piece.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SmartMeasureInput
            id={`f-w-${item.id}`}
            label="Width"
            valueCm={item.width_cm}
            tileCm={tileCm}
            minCm={1}
            maxCm={1000}
            onChangeCm={(cm) => onChange({ width_cm: cm })}
            required
          />
          <SmartMeasureInput
            id={`f-d-${item.id}`}
            label="Depth / length"
            valueCm={item.length_cm}
            tileCm={tileCm}
            minCm={1}
            maxCm={1000}
            onChangeCm={(cm) => onChange({ length_cm: cm })}
            required
          />
          <SmartMeasureInput
            id={`f-h-${item.id}`}
            label="Height"
            valueCm={item.height_cm}
            tileCm={tileCm}
            minCm={1}
            maxCm={500}
            onChangeCm={(cm) => onChange({ height_cm: cm })}
            required
          />
          <SmartMeasureInput
            id={`f-c-${item.id}`}
            label="Front clearance"
            valueCm={item.clearance_cm}
            zeroIsSet={item.clearanceKnown !== false}
            tileCm={tileCm}
            minCm={0}
            maxCm={600}
            onChangeCm={(cm) => onChange({ clearance_cm: cm, clearanceKnown: true })}
            help="Enter 0 only if the front truly needs no access."
          />
        </div>
      </section>

      <section className="border-t border-[#EFEFEF] pt-5">
        <div className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-[#0058A3]">
          Placement
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field
            label="Preferred wall"
            htmlFor={`f-wall-${item.id}`}
            help="Optional. The solver falls back to another wall if this one is impossible."
          >
            <select
              id={`f-wall-${item.id}`}
              value={item.preferredWall ?? ''}
              onChange={(e) =>
                onChange({
                  preferredWall: e.target.value ? (e.target.value as WallSide) : undefined,
                })
              }
              className={selectClass}
            >
              <option value="">No wall preference</option>
              {WALL_ORDER.map((side) => (
                <option key={side} value={side}>
                  {wallName(config, side)}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Rotation"
            htmlFor={`f-rot-${item.id}`}
            help="Use this when the piece physically cannot be turned."
          >
            <select
              id={`f-rot-${item.id}`}
              value={item.orientationLock}
              onChange={(e) => onChange({ orientationLock: e.target.value as OrientationLock })}
              className={selectClass}
            >
              <option value="any">Let the solver rotate it</option>
              <option value="horizontal_only">Keep width along top / bottom walls</option>
              <option value="vertical_only">Keep width along left / right walls</option>
            </select>
          </Field>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Toggle
            checked={item.mustTouchWall}
            onChange={(checked) => onChange({ mustTouchWall: checked })}
            label="Must sit against a wall"
            description="Best for wardrobes, headboards, and tall storage that cannot float."
          />
          <Toggle
            checked={item.fitUnderWindowSill}
            onChange={(checked) => onChange({ fitUnderWindowSill: checked })}
            label="May fit under a window"
            description="We check the sill height before letting a low piece block daylight."
          />
        </div>
      </section>

      <section className="border-t border-[#EFEFEF] pt-5">
        <div className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-[#0058A3]">
          Moisture &amp; daylight
        </div>
        <Field
          label="Moisture sensitivity"
          htmlFor={`f-moist-${item.id}`}
          help="This changes how far the piece is kept from wet walls, bathroom doors, and humid corners."
        >
          <select
            id={`f-moist-${item.id}`}
            value={item.moistureSensitivity}
            onChange={(e) =>
              onChange({
                moistureSensitivity: e.target.value as FurnitureRequestItem['moistureSensitivity'],
              })
            }
            className={selectClass}
          >
            {MOISTURE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </Field>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <Toggle
            checked={item.avoidWetWall}
            onChange={(checked) => onChange({ avoidWetWall: checked })}
            label="Keep away from wet walls"
            description="Useful for books, clothes, and electronics."
          />
          <Toggle
            checked={item.needsDaylight}
            onChange={(checked) => onChange({ needsDaylight: checked })}
            label="Prefers daylight"
            description="The scorer will favour a brighter position."
          />
          <Toggle
            checked={item.avoidDirectGlare}
            onChange={(checked) => onChange({ avoidDirectGlare: checked })}
            label="Avoid direct glare"
            description="Important for screens, reading, and sleep."
          />
        </div>
      </section>

      <section className="border-t border-[#EFEFEF] pt-5">
        <div className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-[#0058A3]">
          Power
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Toggle
            checked={item.needsPower}
            onChange={(checked) =>
              onChange({
                needsPower: checked,
                maxCord_cm: checked ? item.maxCord_cm : 0,
              })
            }
            label="Needs a wall socket"
            description="Lamps, desks, chargers, purifiers, and appliances."
          />
          {item.needsPower && (
            <SmartMeasureInput
              id={`f-cord-${item.id}`}
              label="Maximum cord reach"
              valueCm={item.maxCord_cm}
              tileCm={tileCm}
              minCm={0}
              maxCm={3000}
              onChangeCm={(cm) => onChange({ maxCord_cm: cm })}
              help="Measure the real cord from the plug to the piece."
            />
          )}
        </div>
      </section>

      {isBed && (
        <section className="border-t border-[#EFEFEF] pt-5">
          <div className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-[#0058A3]">
            Bedding style
          </div>
          <BeddingPatternBar
            value={item.beddingStyle ?? 'plain'}
            onChange={(style) => onChange({ beddingStyle: style })}
            compact
          />
        </section>
      )}

      <section className="border-t border-[#EFEFEF] pt-5">
        <Field label="Notes" htmlFor={`f-notes-${item.id}`} help="Anything the solver should know about this piece.">
          <textarea
            id={`f-notes-${item.id}`}
            value={item.notes ?? ''}
            onChange={(e) => onChange({ notes: e.target.value })}
            rows={2}
            placeholder="Optional notes, e.g. inherited piece, fragile top, fixed drawer side..."
            className="w-full rounded-lg border border-[#DFDFDF] bg-white px-3 py-2.5 text-sm text-[#111111] outline-none focus:border-[#0058A3] focus:ring-2 focus:ring-[#0058A3]/20"
          />
        </Field>
      </section>

      <div className="flex items-center justify-between border-t border-[#EFEFEF] pt-4">
        <span className="text-[11px] font-semibold text-[#767676] tabular-nums">
          Item {index + 1}
        </span>
        <button
          type="button"
          onClick={onRemove}
          className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 transition-colors hover:border-red-400"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          Remove this piece
        </button>
      </div>
    </div>
  );
};
