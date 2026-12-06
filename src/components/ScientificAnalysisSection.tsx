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
    thermodynamicsParagraph1:
      'Ceiling Fan E (3.5, 5.0) blows downward across the center of the mattress. Placing the Queen bed at x = 2.25 to 7.00, y = 2.95 to 6.75 keeps the sleeping area 45.4 cm from the fan center for steady nighttime cooling.',
    thermodynamicsParagraph2:
      'Window A (104 × 192 cm, 1.997 m²) meets Malaysian By-Law 42(1) room area rules (11.2 m² vs 11.0 m² minimum) and By-Law 39(1) daylight (17.83% vs 10%) and airflow (8.91% vs 5%). Keeping all 180 cm wardrobes on the right Beta wall leaves the window side open so fresh air moves freely.',
    biologyParagraph1:
      'In humid Malaysian weather (80% to 90% outdoor humidity), books grow mold if stored where humidity stays above 65%. Putting the two book wardrobes in the driest far-right corner (Beta / Charlie, x = 5.50 to 7.00) keeps books 220 cm away from Bathroom Door B moisture and Window A rain splash.',
    biologyParagraph2:
      'The headboard sits against the right Beta wall so gentle morning light from Window A reaches the bed without direct afternoon glare or trapped heat. Keeping open floor space around the pillow lets stale air clear out overnight.',
    ergonomicsParagraph1:
      'Entrance Door C (92 cm wide, swings inward left from hinge 0.15, 0) opens into a clear 2.45 × 2.45 tile entry zone that connects straight to a 90 cm (2.25 tile) walkway along the left wall. Standing at the foot of the bed looks out into open room space rather than a tall wardrobe wall.',
    ergonomicsParagraph2:
      'Heavy book wardrobes rest along the solid Beta wall edge. The low Coffin cabinet (44 cm tall, 140 × 60 cm) tucks under Window A (90 cm sill) along the Charlie wall with a 12 cm back gap and 70 cm front space so both doors open cleanly. The Japanese study table sits 4 cm right of Socket D with 65 to 125 cm sitting space and zero loose floor cords.',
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
