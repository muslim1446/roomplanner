import React from 'react';
import { ROOM_SOLUTION, RoomSolutionData } from '../utils/roomMath';
import type { ScientificPillarNarrative } from '../utils/universalPhysics';

interface ScientificAnalysisSectionProps {
  layoutData?: RoomSolutionData;
  narrative?: ScientificPillarNarrative;
}

export const ScientificAnalysisSection: React.FC<ScientificAnalysisSectionProps> = ({
  layoutData = ROOM_SOLUTION,
  narrative,
}) => {
  const m = layoutData.engineering_metrics;
  const { room } = layoutData;

  const text = narrative ?? {
    corridorWidthCm: m.delta_corridor_width_cm,
    moistureBufferCm: m.book_wardrobe_moisture_buffer_cm,
    fanDistanceCm: m.fan_to_bed_center_cm,
    cordDistanceCm: m.socket_to_study_cable_cm,
    lightingPct: m.ubbl_lighting_ratio_pct,
    thermodynamicsParagraph1: `The plan keeps ${m.delta_corridor_width_cm} cm of measured circulation between furniture, so the sleeping area is not isolated from the door or the window.`,
    thermodynamicsParagraph2: `The entered glazing provides ${m.ubbl_lighting_ratio_pct}% clear window area against the floor. Furniture is scored so tall storage does not wall off the daylight path.`,
    biologyParagraph1: `Moisture-sensitive storage is kept ${m.book_wardrobe_moisture_buffer_cm} cm from the nearest recorded damp door or wet wall. The target is to keep stored paper below the room's chosen mould threshold.`,
    biologyParagraph2:
      'The bed and storage are checked for breathing space around the pillow and for a usable path to the window, so air is not trapped behind tall furniture.',
    ergonomicsParagraph1: `Every door swing is treated as a real quarter-disc, not a gap. The plan keeps at least ${m.delta_corridor_width_cm} cm of clear walking width where the room allows it.`,
    ergonomicsParagraph2: `Powered items are scored against the nearest recorded socket; the widest measured cord run is ${m.socket_to_study_cable_cm} cm. Front clearance and wardrobe swing space are checked separately from the footprint itself.`,
  };

  return (
    <section
      id="scientific-analysis"
      aria-labelledby="analysis-heading"
      className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10"
    >
      <div className="rounded-xl border border-[#DFDFDF] bg-white p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-4 border-b border-[#DFDFDF] pb-6 md:flex-row md:items-end">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#0058A3]">
              Everyday Living Check
            </p>
            <h2
              id="analysis-heading"
              className="mt-1.5 text-2xl font-bold tracking-[-0.02em] text-[#111111] sm:text-3xl"
            >
              Why This Layout Works for Daily Life
            </h2>
          </div>
          <p className="max-w-xl text-sm leading-relaxed text-[#767676]">
            Checked for steady airflow, dry book storage, clear morning daylight, full door swings,
            and comfortable walking space on the {room.width_cm} × {room.length_cm} cm ({room.area_m2}{' '}
            m²) floor grid.
          </p>
        </div>

        {/* Hairline 4-Metric Spec Strip */}
        <div className="grid grid-cols-2 divide-y divide-[#DFDFDF] border-b border-[#DFDFDF] md:grid-cols-4 md:divide-x md:divide-y-0">
          <div className="py-5 pr-4 md:pr-6">
            <div className="text-xs font-semibold text-[#767676]">Distance to Fan Center</div>
            <div className="mt-1.5 flex items-baseline">
              <span className="text-2xl font-bold tracking-tight text-[#111111] tabular-nums">
                {text.fanDistanceCm}
              </span>
              <span className="ml-1.5 text-xs text-[#767676]">cm</span>
            </div>
            <div className="mt-1 text-xs text-[#767676]">Fan center to bed center</div>
          </div>

          <div className="py-5 pl-4 md:px-6">
            <div className="text-xs font-semibold text-[#767676]">Distance from Damp Door</div>
            <div className="mt-1.5 flex items-baseline">
              <span className="text-2xl font-bold tracking-tight text-[#111111] tabular-nums">
                {text.moistureBufferCm}
              </span>
              <span className="ml-1.5 text-xs text-[#767676]">cm</span>
            </div>
            <div className="mt-1 text-xs text-[#767676]">Book storage away from bathroom wall</div>
          </div>

          <div className="py-5 pr-4 md:px-6">
            <div className="text-xs font-semibold text-[#767676]">Natural Window Light</div>
            <div className="mt-1.5 flex items-baseline">
              <span className="text-2xl font-bold tracking-tight text-[#0058A3] tabular-nums">
                {text.lightingPct}%
              </span>
            </div>
            <div className="mt-1 text-xs text-[#767676]">Clear window area vs floor</div>
          </div>

          <div className="py-5 pl-4 md:pl-6">
            <div className="text-xs font-semibold text-[#767676]">Power Cord Distance</div>
            <div className="mt-1.5 flex items-baseline">
              <span className="text-2xl font-bold tracking-tight text-[#111111] tabular-nums">
                {text.cordDistanceCm}
              </span>
              <span className="ml-1.5 text-xs text-[#767676]">cm</span>
            </div>
            <div className="mt-1 text-xs text-[#767676]">Study desk to wall socket</div>
          </div>
        </div>

        {/* 3-Column Living Pillars */}
        <div className="mt-7 grid grid-cols-1 gap-8 lg:grid-cols-3">
          <article>
            <h3 className="text-base font-bold tracking-[-0.01em] text-[#111111]">
              Airflow &amp; Natural Light
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#484848]">
              {text.thermodynamicsParagraph1}
            </p>
            <p className="mt-2.5 text-sm leading-relaxed text-[#484848]">
              {text.thermodynamicsParagraph2}
            </p>
          </article>

          <article>
            <h3 className="text-base font-bold tracking-[-0.01em] text-[#111111]">
              Dry Storage &amp; Better Sleep
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#484848]">
              {text.biologyParagraph1}
            </p>
            <p className="mt-2.5 text-sm leading-relaxed text-[#484848]">
              {text.biologyParagraph2}
            </p>
          </article>

          <article>
            <h3 className="text-base font-bold tracking-[-0.01em] text-[#111111]">
              Open Paths, Doors &amp; Power Cord
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#484848]">
              {text.ergonomicsParagraph1}
            </p>
            <p className="mt-2.5 text-sm leading-relaxed text-[#484848]">
              {text.ergonomicsParagraph2}
            </p>
          </article>
        </div>
      </div>
    </section>
  );
};
