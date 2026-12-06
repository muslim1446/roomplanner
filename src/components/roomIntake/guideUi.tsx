import React, { useEffect, useRef, useState } from 'react';
import { Check, Plus, Ruler, ShieldCheck } from 'lucide-react';
import type {
  CustomRoomProjectConfig,
  FurnitureCategoryId,
  FloorFinishType,
  WallSide,
} from '../../types/roomConfig';
import { parseLengthInput } from '../../utils/unitParser';
import { FLOOR_FINISH_LABELS, floorModuleLabel } from '../../utils/projectDefaults';

export const WALL_ORDER: WallSide[] = ['top', 'right', 'bottom', 'left'];

export const WALL_FALLBACK: Record<WallSide, string> = {
  top: 'Top wall',
  right: 'Right wall',
  bottom: 'Bottom wall',
  left: 'Left wall',
};

export const FLOOR_CHOICES: {
  id: Exclude<FloorFinishType, 'unspecified'>;
  label: string;
  tagline: string;
  detail: string;
  swatch: React.CSSProperties;
}[] = [
  {
    id: 'porcelain_tile',
    label: 'Porcelain tile',
    tagline: 'Square tile joints',
    detail: 'We ask for one tile edge and use it as the planning grid.',
    swatch: {
      backgroundColor: '#EEF4F8',
      backgroundImage:
        'linear-gradient(90deg, rgba(0,88,163,0.18) 1px, transparent 1px), linear-gradient(0deg, rgba(0,88,163,0.18) 1px, transparent 1px)',
      backgroundSize: '18px 18px',
    },
  },
  {
    id: 'wood_plank',
    label: 'Wood plank',
    tagline: 'Linear boards',
    detail: 'We ask for plank width only. Plank length does not change furniture fit.',
    swatch: {
      backgroundColor: '#C89B6A',
      backgroundImage:
        'repeating-linear-gradient(90deg, rgba(92,58,30,0.35) 0px, rgba(92,58,30,0.35) 1px, transparent 1px, transparent 16px), linear-gradient(180deg, #D8AF80, #B98550)',
    },
  },
  {
    id: 'tatami_mat',
    label: 'Tatami mat',
    tagline: 'Woven mat modules',
    detail: 'We ask for the mat module width, not a ceramic tile size.',
    swatch: {
      backgroundColor: '#C9C07A',
      backgroundImage:
        'repeating-linear-gradient(90deg, rgba(92,84,30,0.25) 0px, rgba(92,84,30,0.25) 2px, transparent 2px, transparent 7px), repeating-linear-gradient(0deg, rgba(255,255,255,0.15) 0px, rgba(255,255,255,0.15) 1px, transparent 1px, transparent 8px)',
    },
  },
  {
    id: 'polished_concrete',
    label: 'Polished concrete',
    tagline: 'No tile joints',
    detail: 'We use a neutral planning grid so no imaginary tile size is forced on you.',
    swatch: {
      backgroundColor: '#D7D9DA',
      backgroundImage:
        'radial-gradient(circle at 30% 20%, rgba(255,255,255,0.8), transparent 45%), radial-gradient(circle at 70% 75%, rgba(90,96,102,0.16), transparent 40%)',
    },
  },
];

export const CATEGORY_OPTIONS: { value: FurnitureCategoryId; label: string }[] = [
  { value: 'sleep', label: 'Bed / sleep' },
  { value: 'wardrobe_books', label: 'Book wardrobe / enclosed bookcase' },
  { value: 'wardrobe_clothing', label: 'Clothing wardrobe' },
  { value: 'bookshelf', label: 'Open bookshelf' },
  { value: 'study', label: 'Study / work desk' },
  { value: 'storage', label: 'Low storage cabinet' },
  { value: 'nightstand', label: 'Bedside nightstand' },
  { value: 'dresser', label: 'Dresser / drawers' },
  { value: 'tv_console', label: 'TV console' },
  { value: 'prayer_mat', label: 'Prayer / floor mat' },
  { value: 'seating', label: 'Armchair / chair' },
  { value: 'appliance', label: 'Appliance / purifier' },
  { value: 'custom', label: 'Custom piece' },
];

export const MOISTURE_OPTIONS: { value: string; label: string }[] = [
  { value: 'none', label: 'No special moisture limit' },
  { value: 'paper_books', label: 'Paper / books (mould-sensitive)' },
  { value: 'textiles_clothes', label: 'Clothing / textiles' },
  { value: 'electronics', label: 'Electronics' },
  { value: 'sleeper_breathing', label: 'Sleeper breathing zone' },
];

export const SWING_OPTIONS = [
  { value: 'inward_left', label: 'Swing inward, hinged left' },
  { value: 'inward_right', label: 'Swing inward, hinged right' },
  { value: 'outward', label: 'Swing outward' },
  { value: 'sliding', label: 'Sliding / pocket door' },
  { value: 'unused_closed', label: 'Unused or permanently closed' },
] as const;

export const DOOR_ROLE_OPTIONS = [
  { value: 'main_entrance', label: 'Main entrance' },
  { value: 'bathroom_ensuite', label: 'Bathroom / wet room' },
  { value: 'balcony_patio', label: 'Balcony / patio' },
  { value: 'closet_alcove', label: 'Built-in closet' },
] as const;

export const OPENABILITY_OPTIONS = [
  { value: 'casement_100', label: 'Casement, fully open' },
  { value: 'sliding_50', label: 'Sliding, roughly half open' },
  { value: 'awning_40', label: 'Awning, roughly 40% open' },
  { value: 'fixed_0', label: 'Fixed glass, no ventilation' },
] as const;

export const COMPASS_OPTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

let idCounter = 0;

export function makeId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now()}_${idCounter}`;
}

export function cloneConfig(config: CustomRoomProjectConfig): CustomRoomProjectConfig {
  return JSON.parse(JSON.stringify(config)) as CustomRoomProjectConfig;
}

export function wallName(config: CustomRoomProjectConfig, side: WallSide): string {
  const label = config.room.wallLabels[side]?.trim();
  return label || WALL_FALLBACK[side];
}

export function floorUnitName(floor: FloorFinishType): string {
  if (floor === 'wood_plank') return 'plank widths';
  if (floor === 'tatami_mat') return 'mat modules';
  if (floor === 'porcelain_tile') return 'tiles';
  if (floor === 'polished_concrete') return 'planning steps';
  return 'grid steps';
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function savedTimeLabel(timestamp: number | null): string {
  if (!timestamp) return 'Saved automatically on this device';
  try {
    return `Saved at ${new Date(timestamp).toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    })}`;
  } catch {
    return 'Saved automatically on this device';
  }
}

export function floorModuleHelp(floor: FloorFinishType): string {
  if (floor === 'porcelain_tile') {
    return 'Measure one square tile edge. We use it as the planning grid for furniture positions and assembly steps.';
  }
  if (floor === 'wood_plank') {
    return 'Measure the visible face width of one plank. We never ask for plank length or pretend a wood floor is a square tile.';
  }
  if (floor === 'tatami_mat') {
    return 'Measure the shorter edge of one tatami module. The solver uses it as the room-planning step.';
  }
  if (floor === 'polished_concrete') {
    return 'Concrete has no tile joints. We plan on a neutral 50 cm interval unless you prefer another round number.';
  }
  return 'Choose a floor finish first so we can ask for the right measurement.';
}

interface FieldProps {
  label: string;
  htmlFor?: string;
  help?: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const Field: React.FC<FieldProps> = ({
  label,
  htmlFor,
  help,
  required,
  className = '',
  children,
}) => (
  <div className={className}>
    <label htmlFor={htmlFor} className="block text-[11px] font-bold uppercase tracking-wider text-[#5F5F5F]">
      {label}
      {required && <span className="ml-1 text-[#0058A3]">*</span>}
    </label>
    <div className="mt-1.5">{children}</div>
    {help && <p className="mt-1 text-[11px] leading-snug text-[#767676]">{help}</p>}
  </div>
);

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
}

export const Toggle: React.FC<ToggleProps> = ({ checked, onChange, label, description }) => (
  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#DFDFDF] bg-white p-3 transition-colors hover:border-[#B9B9B9]">
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="mt-0.5 h-4 w-4 shrink-0 accent-[#0058A3]"
    />
    <span>
      <span className="block text-xs font-bold text-[#111111]">{label}</span>
      {description && <span className="mt-0.5 block text-[11px] leading-snug text-[#767676]">{description}</span>}
    </span>
  </label>
);

export const SectionHeading: React.FC<{
  step?: string;
  title: string;
  help?: string;
}> = ({ step, title, help }) => (
  <div className="flex items-start gap-2.5">
    {step && (
      <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0058A3] text-[10px] font-bold text-white tabular-nums">
        {step}
      </span>
    )}
    <div>
      <h3 className="text-sm font-bold text-[#111111]">{title}</h3>
      {help && <p className="mt-0.5 text-xs leading-relaxed text-[#767676]">{help}</p>}
    </div>
  </div>
);

interface SmartMeasureProps {
  id: string;
  label: string;
  valueCm: number;
  tileCm: number;
  minCm?: number;
  maxCm?: number;
  onChangeCm: (cm: number) => void;
  /** Set when 0 is a knowingly answered value rather than an empty field. */
  zeroIsSet?: boolean;
  placeholder?: string;
  help?: string;
  gridUnitName?: string;
  suggestions?: { label: string; cm: number }[];
  required?: boolean;
  className?: string;
}

export const SmartMeasureInput: React.FC<SmartMeasureProps> = ({
  id,
  label,
  valueCm,
  tileCm,
  minCm = 1,
  maxCm = 3000,
  onChangeCm,
  zeroIsSet = false,
  placeholder = 'e.g. 280, 2.8 m, 9 ft 2 in',
  help,
  gridUnitName,
  suggestions,
  required,
  className,
}) => {
  const showsValue = (cm: number) => cm > 0 || (zeroIsSet && cm === 0);
  const [text, setText] = useState(() => (showsValue(valueCm) ? String(valueCm) : ''));
  const [error, setError] = useState<string | null>(null);
  const lastCommitted = useRef(valueCm);

  useEffect(() => {
    if (valueCm !== lastCommitted.current) {
      setText(showsValue(valueCm) ? String(valueCm) : '');
      lastCommitted.current = valueCm;
      setError(null);
    }
  }, [valueCm, zeroIsSet]);

  const commit = (raw: string) => {
    setText(raw);
    const trimmed = raw.trim();
    if (!trimmed) {
      setError(null);
      if (lastCommitted.current !== 0) {
        lastCommitted.current = 0;
        onChangeCm(0);
      }
      return;
    }
    // Zero is a real answer for a sill or front clearance. The shared parser
    // treats zero as "missing", so handle the explicit zero case here.
    if (minCm <= 0 && /^0(?:\.0+)?\s*(?:cm|centimetres?|centimeters?)?$/i.test(trimmed)) {
      setError(null);
      lastCommitted.current = 0;
      onChangeCm(0);
      return;
    }
    const parsed = parseLengthInput(trimmed, 'cm', Math.max(1, tileCm || 1), {
      minCm,
      maxCm,
    });
    if (parsed.ok && parsed.cm !== null) {
      setError(null);
      lastCommitted.current = parsed.cm;
      onChangeCm(parsed.cm);
    } else {
      setError(parsed.error ?? 'Enter a valid positive measurement.');
    }
  };

  // Zero is a real committed value for a sill or front clearance when the
  // caller marks it as answered. Without that marker a zero is still "unset".
  const hasValue = showsValue(valueCm) && !error;
  const helper = hasValue
    ? `${round1(valueCm)} cm${
        valueCm > 0 && gridUnitName && tileCm > 0
          ? ` = ${(valueCm / tileCm).toFixed(2)} ${gridUnitName}`
          : ''
      }`
    : help ?? 'Not entered yet.';

  return (
    <Field label={label} htmlFor={id} help={helper} required={required} className={className}>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={text}
        onChange={(e) => commit(e.target.value)}
        placeholder={placeholder}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-error`}
        className={`w-full rounded-lg border bg-white px-3 py-2.5 text-sm font-medium text-[#111111] tabular-nums outline-none transition-colors focus:border-[#0058A3] focus:ring-2 focus:ring-[#0058A3]/20 ${
          error ? 'border-red-500 bg-red-50/40' : 'border-[#DFDFDF]'
        }`}
      />
      {error && (
        <p id={`${id}-error`} className="mt-1 text-[11px] font-semibold text-red-700">
          {error}
        </p>
      )}
      {suggestions && suggestions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {suggestions.map((s) => (
            <button
              key={`${s.label}-${s.cm}`}
              type="button"
              onClick={() => commit(String(s.cm))}
              className="rounded-full border border-[#DFDFDF] bg-[#FAF7F0] px-2.5 py-1 text-[11px] font-semibold text-[#484848] transition-colors hover:border-[#0058A3] hover:text-[#0058A3]"
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
    </Field>
  );
};

interface NumericInputProps {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  help?: string;
  required?: boolean;
  className?: string;
}

export const NumericInput: React.FC<NumericInputProps> = ({
  id,
  label,
  value,
  onChange,
  min = 0,
  max = 100000,
  step = 1,
  suffix,
  help,
  required,
  className,
}) => (
  <Field label={label} htmlFor={id} help={help} required={required} className={className}>
    <div className="relative">
      <input
        id={id}
        type="number"
        value={Number.isFinite(value) && value !== 0 ? value : ''}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          if (e.target.value === '') {
            onChange(0);
            return;
          }
          const next = Number(e.target.value);
          if (!Number.isFinite(next)) {
            onChange(0);
            return;
          }
          onChange(Math.min(max, Math.max(min, next)));
        }}
        placeholder="Enter"
        className="w-full rounded-lg border border-[#DFDFDF] bg-white px-3 py-2.5 pr-14 text-sm font-medium text-[#111111] tabular-nums outline-none transition-colors focus:border-[#0058A3] focus:ring-2 focus:ring-[#0058A3]/20"
      />
      {suffix && (
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11px] font-semibold text-[#767676]">
          {suffix}
        </span>
      )}
    </div>
  </Field>
);

interface WallSelectProps {
  id: string;
  config: CustomRoomProjectConfig;
  value: WallSide;
  onChange: (side: WallSide) => void;
  ariaLabel: string;
}

export const WallSelect: React.FC<WallSelectProps> = ({ id, config, value, onChange, ariaLabel }) => (
  <select
    id={id}
    aria-label={ariaLabel}
    value={value}
    onChange={(e) => onChange(e.target.value as WallSide)}
    className="w-full rounded-lg border border-[#DFDFDF] bg-white px-3 py-2.5 text-sm font-medium text-[#111111] outline-none focus:border-[#0058A3] focus:ring-2 focus:ring-[#0058A3]/20"
  >
    {WALL_ORDER.map((side) => (
      <option key={side} value={side}>
        {wallName(config, side)}
      </option>
    ))}
  </select>
);

export const MetricCard: React.FC<{
  label: string;
  value: string;
  tone?: 'default' | 'good' | 'warn';
}> = ({ label, value, tone = 'default' }) => (
  <div className="rounded-lg border border-[#DFDFDF] bg-[#FAF7F0] p-3">
    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#767676]">{label}</div>
    <div
      className={`mt-1 text-sm font-bold tabular-nums ${
        tone === 'good' ? 'text-[#0058A3]' : tone === 'warn' ? 'text-amber-700' : 'text-[#111111]'
      }`}
    >
      {value}
    </div>
  </div>
);

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#CFCFCF] bg-[#FAF7F0] px-5 py-9 text-center">
    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#0058A3] ring-1 ring-[#DFDFDF]">
      {icon ?? <Ruler className="h-5 w-5" aria-hidden="true" />}
    </div>
    <div className="mt-3 text-sm font-bold text-[#111111]">{title}</div>
    <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#767676]">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const InlineAddButton: React.FC<{
  onClick: () => void;
  children: React.ReactNode;
}> = ({ onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    className="inline-flex items-center gap-1.5 rounded-full bg-[#0058A3] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#004F93]"
  >
    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
    {children}
  </button>
);

export const CompletionPill: React.FC<{ complete: boolean; label: string }> = ({
  complete,
  label,
}) => (
  <span
    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
      complete ? 'bg-[#F0F6FC] text-[#0058A3]' : 'bg-[#F7F7F7] text-[#767676]'
    }`}
  >
    {complete ? <Check className="h-3 w-3" aria-hidden="true" /> : <ShieldCheck className="h-3 w-3" aria-hidden="true" />}
    {label}
  </span>
);

export const LiveShellPreviewSvg: React.FC<{ config: CustomRoomProjectConfig }> = ({ config }) => {
  const { width_cm, length_cm, exteriorWetWalls } = config.room;

  if (width_cm <= 0 || length_cm <= 0) {
    return (
      <div className="flex min-h-[210px] items-center justify-center rounded-xl border border-dashed border-[#CFCFCF] bg-[#FAF7F0] p-5 text-center">
        <div>
          <Grid2x2Icon />
          <div className="mt-2 text-xs font-bold text-[#111111]">Your room outline will appear here</div>
          <p className="mt-1 text-[11px] leading-relaxed text-[#767676]">
            Enter the clear width and length in the room step. We do not draw a pretend room before
            you give us the measurements.
          </p>
        </div>
      </div>
    );
  }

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
      className="mx-auto max-h-[260px] w-full select-none rounded-xl border border-[#DFDFDF] bg-[#FAF7F0]"
      role="img"
      aria-label="Live plan preview of the configured room, walls, doors, windows, outlets, fans, AC units, and columns"
    >
      <rect x={pad} y={pad} width={wPx} height={hPx} fill="#FFFFFF" stroke="#111111" strokeWidth={2} />

      {exteriorWetWalls.left && (
        <line x1={pad - 4} y1={pad} x2={pad - 4} y2={pad + hPx} stroke="#0058A3" strokeWidth={3} strokeDasharray="4 3" />
      )}
      {exteriorWetWalls.right && (
        <line x1={pad + wPx + 4} y1={pad} x2={pad + wPx + 4} y2={pad + hPx} stroke="#0058A3" strokeWidth={3} strokeDasharray="4 3" />
      )}
      {exteriorWetWalls.top && (
        <line x1={pad} y1={pad - 4} x2={pad + wPx} y2={pad - 4} stroke="#0058A3" strokeWidth={3} strokeDasharray="4 3" />
      )}
      {exteriorWetWalls.bottom && (
        <line x1={pad} y1={pad + hPx + 4} x2={pad + wPx} y2={pad + hPx + 4} stroke="#0058A3" strokeWidth={3} strokeDasharray="4 3" />
      )}

      {config.windows
        .filter((w) => w.width_cm > 0)
        .map((w) => {
          const isV = w.wall === 'left' || w.wall === 'right';
          const x = isV ? (w.wall === 'left' ? pad - 5 : pad + wPx - 3) : mapX(w.offset_cm);
          const y = isV ? mapY(w.offset_cm + w.width_cm) : w.wall === 'top' ? pad - 5 : pad + hPx - 3;
          const rw = isV ? 8 : Math.max(8, w.width_cm * scale);
          const rh = isV ? Math.max(8, w.width_cm * scale) : 8;
          return <rect key={w.id} x={x} y={y} width={rw} height={rh} rx={1} fill="#7DD3FC" stroke="#0058A3" strokeWidth={1.5} />;
        })}

      {config.doors
        .filter((d) => d.width_cm > 0)
        .map((d) => {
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
            r={Math.max(4, (f.blade_diameter_cm / 2) * scale)}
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
        return <rect key={ac.id} x={x} y={y} width={rw} height={rh} rx={1} fill="#E0F2FE" stroke="#0058A3" strokeWidth={1.5} />;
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

      <text x={vw / 2} y={pad - 14} textAnchor="middle" fontSize={9} fontWeight={700} fill="#111111">
        {wallName(config, 'top')} · {round1(width_cm)} cm
      </text>
      <text x={vw / 2} y={vh - 10} textAnchor="middle" fontSize={9} fontWeight={700} fill="#111111">
        {wallName(config, 'bottom')} · {round1(width_cm)} cm
      </text>
      <text x={10} y={vh / 2} textAnchor="middle" fontSize={8} fontWeight={700} fill="#767676" transform={`rotate(-90 10 ${vh / 2})`}>
        {wallName(config, 'left')} · {round1(length_cm)} cm
      </text>
      <text x={vw - 8} y={vh / 2} textAnchor="middle" fontSize={8} fontWeight={700} fill="#767676" transform={`rotate(90 ${vw - 8} ${vh / 2})`}>
        {wallName(config, 'right')} · {round1(length_cm)} cm
      </text>
    </svg>
  );
};

const Grid2x2Icon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="mx-auto h-7 w-7 text-[#0058A3]" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="M12 3v18M3 12h18" />
  </svg>
);

export function floorModuleSummary(floor: FloorFinishType, tileCm: number): string {
  if (floor === 'unspecified') return 'Floor not chosen';
  if (tileCm <= 0) return `${FLOOR_FINISH_LABELS[floor]} · module not set`;
  if (floor === 'polished_concrete') return `Polished concrete · ${round1(tileCm)} cm planning grid`;
  return `${FLOOR_FINISH_LABELS[floor]} · ${round1(tileCm)} cm ${floorModuleLabel(floor).toLowerCase()}`;
}
