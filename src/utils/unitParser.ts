export type MeasurementUnit = 'cm' | 'm' | 'mm' | 'in' | 'ft' | 'tiles';

export interface ParsedMeasurement {
  ok: boolean;
  cm: number | null;
  normalizedLabel: string;
  usedFallback?: boolean;
  error?: string;
}

const FRACTION_MAP: Record<string, number> = {
  '1/2': 0.5,
  '1/4': 0.25,
  '3/4': 0.75,
  '1/8': 0.125,
  '3/8': 0.375,
  '5/8': 0.625,
  '7/8': 0.875,
};

function parseNumericToken(token: string): number {
  const cleaned = token.replace(/,/g, '').trim();
  if (FRACTION_MAP[cleaned] !== undefined) {
    return FRACTION_MAP[cleaned];
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : NaN;
}

/**
 * Parses messy real-world human length entries cleanly with zero guessing or hallucinations:
 * Supports: "280", "280 cm", "2.8m", "2800 mm", "9 ft 2 in", "9' 2\"", "110.2 in", "7 tiles", "7u", "~45cm"
 */
export function parseLengthInput(
  raw: string | number,
  defaultUnit: MeasurementUnit = 'cm',
  tileSizeCm = 40,
  options?: { minCm?: number; maxCm?: number; allowUnknownStandard?: number; standardNote?: string }
): ParsedMeasurement {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) {
      return {
        ok: false,
        cm: null,
        normalizedLabel: 'Invalid number',
        error: 'Length must be a positive number greater than 0.',
      };
    }
    const cm = convertToCm(raw, defaultUnit, tileSizeCm);
    return validateBounds(cm, options);
  }

  const trimmed = String(raw ?? '').trim().replace(/^~|^approx\.?\s*/i, '');
  if (!trimmed) {
    if (options?.allowUnknownStandard !== undefined) {
      return {
        ok: true,
        cm: options.allowUnknownStandard,
        normalizedLabel: `${options.allowUnknownStandard} cm (Standard)`,
        usedFallback: true,
      };
    }
    return {
      ok: false,
      cm: null,
      normalizedLabel: 'Missing',
      error: 'Measurement is empty. Enter a number or select "Use Standard".',
    };
  }

  // Explicit "unknown" / "not sure" / "?" handling
  if (/^(unknown|not\s*sure|unsure|n\/a|\?+|idk|std|standard|default)$/i.test(trimmed)) {
    if (options?.allowUnknownStandard !== undefined) {
      return {
        ok: true,
        cm: options.allowUnknownStandard,
        normalizedLabel: `${options.allowUnknownStandard} cm (${options.standardNote ?? 'Standard'})`,
        usedFallback: true,
      };
    }
    return {
      ok: false,
      cm: null,
      normalizedLabel: 'Unknown',
      error: 'Exact room/furniture measurement is required here so layouts cannot collide.',
    };
  }

  // Compound feet + inches: e.g. 9' 2", 9ft 2in, 9 ft 2.5 in, 5'10
  const feetInchMatch = trimmed.match(
    /^(-?\d+(?:\.\d+)?)\s*(?:'|ft|feet|foot)\s*(\d+(?:\.\d+)?(?:\s+\d+\/\d+)?)?\s*(?:"|in|inch|inches)?$/i
  );
  if (feetInchMatch) {
    const feet = Number(feetInchMatch[1]);
    let inches = 0;
    if (feetInchMatch[2]) {
      const parts = feetInchMatch[2].trim().split(/\s+/);
      inches = parts.reduce((acc, p) => acc + parseNumericToken(p), 0);
    }
    if (!Number.isFinite(feet) || !Number.isFinite(inches) || feet < 0 || inches < 0) {
      return {
        ok: false,
        cm: null,
        normalizedLabel: 'Invalid ft/in',
        error: 'Feet and inches cannot be negative.',
      };
    }
    const cm = Math.round((feet * 30.48 + inches * 2.54) * 10) / 10;
    return validateBounds(cm, options);
  }

  // Single number + optional unit suffix
  const unitMatch = trimmed.match(
    /^(-?\d+(?:[.,]\d+)?)\s*(cm|centimeters?|m|meters?|metres?|mm|millimeters?|in|inch|inches|"|ft|feet|foot|'|tiles?|u|units?)?$/i
  );
  if (!unitMatch) {
    return {
      ok: false,
      cm: null,
      normalizedLabel: 'Unrecognized format',
      error: `Could not parse "${trimmed}". Use e.g. "280 cm", "2.8 m", "9 ft 2 in", or "7 tiles".`,
    };
  }

  const val = Number(unitMatch[1].replace(',', '.'));
  if (!Number.isFinite(val) || val <= 0) {
    return {
      ok: false,
      cm: null,
      normalizedLabel: 'Must be > 0',
      error: `Value "${trimmed}" must be greater than zero.`,
    };
  }

  const rawUnit = (unitMatch[2] ?? defaultUnit).toLowerCase();
  let unit: MeasurementUnit = defaultUnit;
  if (rawUnit.startsWith('cm') || rawUnit.startsWith('cent')) unit = 'cm';
  else if (rawUnit === 'mm' || rawUnit.startsWith('milli')) unit = 'mm';
  else if (rawUnit === 'm' || rawUnit.startsWith('met')) unit = 'm';
  else if (rawUnit === 'in' || rawUnit.startsWith('inch') || rawUnit === '"') unit = 'in';
  else if (rawUnit === 'ft' || rawUnit.startsWith('f') || rawUnit === "'") unit = 'ft';
  else if (rawUnit.startsWith('tile') || rawUnit === 'u' || rawUnit.startsWith('unit')) unit = 'tiles';

  const cm = convertToCm(val, unit, tileSizeCm);
  return validateBounds(cm, options);
}

export function convertToCm(
  value: number,
  unit: MeasurementUnit,
  tileSizeCm = 40
): number {
  let raw = value;
  if (unit === 'm') raw = value * 100;
  else if (unit === 'mm') raw = value / 10;
  else if (unit === 'in') raw = value * 2.54;
  else if (unit === 'ft') raw = value * 30.48;
  else if (unit === 'tiles') raw = value * tileSizeCm;
  return Math.round(raw * 10) / 10;
}

export function formatCmWithTiles(cm: number, tileSizeCm = 40): string {
  const units = Math.round((cm / tileSizeCm) * 100) / 100;
  return `${Math.round(cm * 10) / 10} cm (${units} tiles)`;
}

function validateBounds(
  cm: number,
  options?: { minCm?: number; maxCm?: number }
): ParsedMeasurement {
  if (!Number.isFinite(cm) || cm <= 0) {
    return {
      ok: false,
      cm: null,
      normalizedLabel: 'Invalid',
      error: 'Dimension must be strictly positive (> 0 cm).',
    };
  }
  const minCm = options?.minCm ?? 1;
  const maxCm = options?.maxCm ?? 3000;
  if (cm < minCm) {
    return {
      ok: false,
      cm: null,
      normalizedLabel: `${cm} cm (Too small)`,
      error: `Measured ${cm} cm is below realistic minimum (${minCm} cm). Check units (cm vs m).`,
    };
  }
  if (cm > maxCm) {
    return {
      ok: false,
      cm: null,
      normalizedLabel: `${cm} cm (Too large)`,
      error: `Measured ${cm} cm exceeds bedroom scale limit (${maxCm} cm). Did you enter mm instead of cm?`,
    };
  }
  return {
    ok: true,
    cm,
    normalizedLabel: `${cm} cm`,
  };
}
