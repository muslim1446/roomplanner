import React from 'react';
import { BEDDING_PATTERN_OPTIONS } from '../data/standardsDatabase';
import type { BeddingStyle } from '../types/roomConfig';

interface BeddingPatternBarProps {
  value: BeddingStyle;
  onChange: (next: BeddingStyle) => void;
  ariaLabel?: string;
  compact?: boolean;
}

const SWATCH_STYLES: Record<BeddingStyle, React.CSSProperties> = {
  minecraft: {
    backgroundImage:
      'linear-gradient(90deg, rgba(16,185,129,0.85) 50%, rgba(5,150,105,0.95) 50%), linear-gradient(0deg, rgba(6,78,59,0.28) 50%, transparent 50%)',
    backgroundSize: '8px 8px',
    backgroundColor: '#10b981',
  },
  marvel: {
    background: 'linear-gradient(135deg, #B91C1C 0%, #B91C1C 45%, #1D4ED8 45%, #1D4ED8 100%)',
  },
  soccer: {
    backgroundImage:
      'repeating-linear-gradient(90deg, #15803D 0px, #15803D 6px, #16A34A 6px, #16A34A 12px)',
  },
  plain: {
    background: 'linear-gradient(180deg, #F3F4F6 0%, #E5E7EB 100%)',
  },
  ikea_stripe: {
    backgroundImage:
      'repeating-linear-gradient(90deg, #0058A3 0px, #0058A3 4px, #FFFFFF 4px, #FFFFFF 8px)',
  },
  ikea_check: {
    backgroundImage:
      'linear-gradient(90deg, rgba(0,88,163,0.45) 50%, transparent 50%), linear-gradient(0deg, rgba(0,88,163,0.45) 50%, transparent 50%)',
    backgroundSize: '8px 8px',
    backgroundColor: '#F8FAFC',
  },
  ikea_dots: {
    backgroundImage: 'radial-gradient(#0058A3 1.8px, transparent 1.8px)',
    backgroundSize: '7px 7px',
    backgroundColor: '#F8FAFC',
  },
  linen_minimal: {
    background: 'linear-gradient(180deg, #F5F2EB 0%, #EAE4D7 100%)',
  },
  nordic_slate: {
    background: 'linear-gradient(135deg, #475569 0%, #334155 100%)',
  },
};

export const BeddingPatternBar: React.FC<BeddingPatternBarProps> = ({
  value,
  onChange,
  ariaLabel = 'Choose bed comforter pattern',
  compact = false,
}) => {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="flex flex-wrap items-center gap-1.5"
    >
      {BEDDING_PATTERN_OPTIONS.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className={`inline-flex items-center gap-1.5 rounded-full border transition-all whitespace-nowrap shrink-0 ${
              compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
            } ${
              active
                ? 'border-[#0058A3] bg-[#0058A3] font-semibold text-white'
                : 'border-[#DFDFDF] bg-white font-medium text-[#484848] hover:border-[#111111] hover:text-[#111111]'
            }`}
          >
            <span
              aria-hidden="true"
              style={SWATCH_STYLES[opt.id]}
              className="h-3.5 w-3.5 rounded-[4px] border border-black/15 shrink-0"
            />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
};
