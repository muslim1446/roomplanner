import React from 'react';
import { ROOM_SOLUTION, RoomSolutionData } from '../utils/roomMath';

interface PlacementLedgerProps {
  selectedId: string | null;
  onSelectItem: (id: string | null) => void;
  layoutData?: RoomSolutionData;
}

export const PlacementLedger: React.FC<PlacementLedgerProps> = ({
  selectedId,
  onSelectItem,
  layoutData = ROOM_SOLUTION,
}) => {
  const { furniture, fixed_features, room } = layoutData;
  const tileCm = room.tile_cm || 40;

  const allWindows = fixed_features.all_windows ?? [
    {
      id: 'A',
      label: fixed_features.window_A.label,
      wall: fixed_features.window_A.wall,
      x0_u: fixed_features.window_A.x0_u,
      y0_u: fixed_features.window_A.y0_u,
      x1_u: fixed_features.window_A.x1_u,
      y1_u: fixed_features.window_A.y1_u,
      width_cm: fixed_features.window_A.width_cm,
      sill_cm: fixed_features.window_A.sill_cm,
      height_cm: fixed_features.window_A.height_cm,
      openable_factor: 0.5,
      compassFacing: 'W',
      hasRainExposure: true,
    },
  ];

  const allDoors = fixed_features.all_doors ?? [
    {
      id: 'B',
      label: fixed_features.door_B.label,
      wall: fixed_features.door_B.wall,
      x0_u: fixed_features.door_B.x0_u,
      y0_u: fixed_features.door_B.y0_u,
      x1_u: fixed_features.door_B.x1_u,
      y1_u: fixed_features.door_B.y1_u,
      hinge_u: [fixed_features.door_B.x0_u, fixed_features.door_B.y0_u] as [number, number],
      latch_u: [fixed_features.door_B.x1_u, fixed_features.door_B.y1_u] as [number, number],
      width_u: fixed_features.door_B.width_u,
      width_cm: fixed_features.door_B.width_cm,
      height_cm: fixed_features.door_B.height_cm,
      swing: 'unused_closed' as const,
      role: 'bathroom_ensuite',
      emitsMoisture: true,
    },
    {
      id: 'C',
      label: fixed_features.door_C.label,
      wall: fixed_features.door_C.wall,
      x0_u: fixed_features.door_C.hinge_u[0],
      y0_u: fixed_features.door_C.hinge_u[1],
      x1_u: fixed_features.door_C.latch_u[0],
      y1_u: fixed_features.door_C.latch_u[1],
      hinge_u: fixed_features.door_C.hinge_u,
      latch_u: fixed_features.door_C.latch_u,
      width_u: fixed_features.door_C.width_u,
      width_cm: fixed_features.door_C.width_cm,
      height_cm: fixed_features.door_C.height_cm,
      swing: 'inward_left' as const,
      role: 'main_entrance',
      emitsMoisture: false,
    },
  ];

  const allSockets = fixed_features.all_sockets ?? [
    {
      id: 'D',
      label: fixed_features.socket_D.label,
      wall: fixed_features.socket_D.wall,
      x_u: fixed_features.socket_D.x_u,
      y_u: fixed_features.socket_D.y_u,
      x_cm: fixed_features.socket_D.x_cm,
      y_cm: fixed_features.socket_D.y_cm,
    },
  ];

  const allFans =
    fixed_features.all_fans ??
    (fixed_features.fan_E.blade_diameter_cm > 0
      ? [
          {
            id: 'E',
            label: fixed_features.fan_E.label,
            x_u: fixed_features.fan_E.x_u,
            y_u: fixed_features.fan_E.y_u,
            x_cm: fixed_features.fan_E.x_cm,
            y_cm: fixed_features.fan_E.y_cm,
            blade_diameter_cm: fixed_features.fan_E.blade_diameter_cm,
          },
        ]
      : []);

  return (
    <section
      id="placement-ledger"
      aria-labelledby="ledger-heading"
      className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10"
    >
      <div className="rounded-xl border border-[#DFDFDF] bg-white p-6 sm:p-8">
        <div className="mb-6 flex flex-col justify-between gap-3 md:flex-row md:items-end">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#0058A3]">
              Floor Tile Reference Table
            </p>
            <h2
              id="ledger-heading"
              className="mt-1.5 text-2xl font-bold tracking-[-0.02em] text-[#111111] sm:text-3xl"
            >
              4-Corner Coordinates for Floor Placement
            </h2>
          </div>
          <p className="text-xs font-medium text-[#767676] tabular-nums">
            Origin (0, 0) = Bottom-Left Corner, 1.00 unit = {tileCm} cm
          </p>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#DFDFDF]">
          <table className="w-full min-w-[820px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#DFDFDF] bg-[#FAF7F0] text-xs font-bold text-[#767676]">
                <th className="px-4 py-3">Furniture Piece</th>
                <th className="px-3 py-3">Dimensions (W × L × H)</th>
                <th className="px-3 py-3">Foot 1 (BL)</th>
                <th className="px-3 py-3">Foot 2 (BR)</th>
                <th className="px-3 py-3">Foot 3 (TR)</th>
                <th className="px-3 py-3">Foot 4 (TL)</th>
                <th className="px-4 py-3">Front / Clear</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFDFDF]">
              {furniture.map((item) => {
                const isSelected = selectedId === item.id;
                return (
                  <tr
                    key={item.id}
                    onClick={() => onSelectItem(isSelected ? null : item.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#0058A3]/[0.06]' : 'hover:bg-[#FAF7F0]/70'
                    }`}
                  >
                    <td className="px-4 py-3.5 align-top">
                      <div className="font-bold text-[#111111]">{item.name}</div>
                      <div className="mt-0.5 text-xs leading-relaxed text-[#767676]">
                        {item.notes}
                      </div>
                    </td>
                    <td className="px-3 py-3.5 align-top text-xs text-[#484848] tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-[#111111]">
                        {item.w_u} × {item.h_u} u
                      </div>
                      <div className="text-[#767676]">
                        {item.w_cm} × {item.h_cm} × {item.z_cm} cm
                      </div>
                    </td>
                    {item.corners.map((c, idx) => (
                      <td
                        key={idx}
                        className="px-3 py-3.5 align-top text-xs text-[#111111] tabular-nums whitespace-nowrap"
                      >
                        <div className="font-bold">
                          ({c.x_u}, {c.y_u})
                        </div>
                        <div className="text-[#767676]">
                          {c.x_cm}, {c.y_cm} cm
                        </div>
                      </td>
                    ))}
                    <td className="px-4 py-3.5 align-top text-xs text-[#484848] tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-[#111111]">Faces {item.front_dir}</div>
                      <div className="text-[#767676]">{item.clearance_cm} cm free</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {allWindows.map((w) => (
            <div
              key={`ref-w-${w.id}`}
              className="rounded-xl border border-[#DFDFDF] bg-[#FAF7F0] p-4"
            >
              <div className="text-xs font-semibold text-[#767676]">
                {w.label} ({w.wall} wall)
              </div>
              <div className="mt-1 text-sm font-bold text-[#111111] tabular-nums">
                ({w.x0_u}, {w.y0_u}) to ({w.x1_u}, {w.y1_u})
              </div>
              <div className="mt-1 text-xs text-[#484848]">
                {w.width_cm} cm wide, Sill {w.sill_cm} cm
              </div>
            </div>
          ))}

          {allDoors.map((d) => (
            <div
              key={`ref-d-${d.id}`}
              className="rounded-xl border border-[#DFDFDF] bg-[#FAF7F0] p-4"
            >
              <div className="text-xs font-semibold text-[#767676]">
                {d.label} ({d.wall} wall)
              </div>
              <div className="mt-1 text-sm font-bold text-[#111111] tabular-nums">
                ({d.hinge_u[0]}, {d.hinge_u[1]}) to ({d.latch_u[0]}, {d.latch_u[1]})
              </div>
              <div className="mt-1 text-xs text-[#484848]">
                {d.width_cm} cm, {d.swing.replace('_', ' ')}
              </div>
            </div>
          ))}

          {allSockets.map((s) => (
            <div
              key={`ref-s-${s.id}`}
              className="rounded-xl border border-[#DFDFDF] bg-[#FAF7F0] p-4"
            >
              <div className="text-xs font-semibold text-[#767676]">
                {s.label} ({s.wall} wall)
              </div>
              <div className="mt-1 text-sm font-bold text-[#111111] tabular-nums">
                ({s.x_u}, {s.y_u})
              </div>
              <div className="mt-1 text-xs text-[#484848]">
                {s.x_cm}, {s.y_cm} cm
              </div>
            </div>
          ))}

          {allFans.map((f) => (
            <div
              key={`ref-f-${f.id}`}
              className="rounded-xl border border-[#DFDFDF] bg-[#FAF7F0] p-4"
            >
              <div className="text-xs font-semibold text-[#767676]">{f.label}</div>
              <div className="mt-1 text-sm font-bold text-[#111111] tabular-nums">
                ({f.x_u}, {f.y_u})
              </div>
              <div className="mt-1 text-xs text-[#484848]">
                {f.x_cm}, {f.y_cm} cm, {f.blade_diameter_cm} cm span
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
