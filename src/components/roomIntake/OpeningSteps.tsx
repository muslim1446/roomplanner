import React from 'react';
import { DoorOpen, Plus, Trash2, Wind } from 'lucide-react';
import type {
  CompassFacing,
  DoorRoleType,
  DoorSwingType,
  WallSide,
  WindowOpenability,
} from '../../types/roomConfig';
import type { StepProps } from './guideTypes';
import {
  COMPASS_OPTIONS,
  DOOR_ROLE_OPTIONS,
  EmptyState,
  Field,
  InlineAddButton,
  LiveShellPreviewSvg,
  NumericInput,
  OPENABILITY_OPTIONS,
  SectionHeading,
  SmartMeasureInput,
  SWING_OPTIONS,
  Toggle,
  WALL_ORDER,
  WallSelect,
  makeId,
  round1,
  wallName,
} from './guideUi';

const selectClass =
  'w-full rounded-lg border border-[#DFDFDF] bg-white px-3 py-2.5 text-sm font-medium text-[#111111] outline-none focus:border-[#0058A3] focus:ring-2 focus:ring-[#0058A3]/20';
const inputClass =
  'w-full rounded-lg border border-[#DFDFDF] bg-white px-3 py-2.5 text-sm font-medium text-[#111111] outline-none focus:border-[#0058A3] focus:ring-2 focus:ring-[#0058A3]/20';

function firstFreeWall(used: WallSide[]): WallSide {
  return WALL_ORDER.find((wall) => !used.includes(wall)) ?? 'bottom';
}

export const DoorsStep: React.FC<StepProps> = ({ draft, tileCm, update, notify }) => {
  const addDoor = () => {
    const number = draft.doors.length + 1;
    const wall = firstFreeWall(draft.doors.map((d) => d.wall));
    const id = makeId('door');
    update((prev) => ({
      ...prev,
      doors: [
        ...prev.doors,
        {
          id,
          label: number === 1 ? 'Entrance door' : `Door ${number}`,
          wall,
          offset_cm: 0,
          width_cm: 0,
          height_cm: 0,
          swing: 'inward_left',
          role: 'main_entrance',
          emitsMoisture: false,
        },
      ],
    }));
    notify(
      `Door draft added on the ${wallName(draft, wall)} wall. Enter the measured leaf width and opening height so the swing can be protected.`
    );
  };

  return (
    <div className="space-y-5">
      <SectionHeading
        step="1"
        title="Door openings and swing paths"
        help="Add every door that opens into the room. A zero width or height is treated as incomplete, not guessed."
      />

      {draft.doors.length === 0 ? (
        <EmptyState
          icon={<DoorOpen className="h-5 w-5" aria-hidden="true" />}
          title="No doors recorded yet"
          description="Add the entrance door first. You can add an ensuite, balcony, or closet door afterwards."
          action={<InlineAddButton onClick={addDoor}>Add entrance door</InlineAddButton>}
        />
      ) : (
        <div className="space-y-4">
          {draft.doors.map((door, index) => (
            <div key={door.id} className="rounded-xl border border-[#DFDFDF] bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <Field label={`Door ${index + 1} name`} htmlFor={`door-label-${door.id}`}>
                    <input
                      id={`door-label-${door.id}`}
                      type="text"
                      value={door.label}
                      onChange={(e) =>
                        update((prev) => ({
                          ...prev,
                          doors: prev.doors.map((d) =>
                            d.id === door.id ? { ...d, label: e.target.value } : d
                          ),
                        }))
                      }
                      placeholder="e.g. Entrance door"
                      className={inputClass}
                    />
                  </Field>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    update((prev) => ({
                      ...prev,
                      doors: prev.doors.filter((d) => d.id !== door.id),
                    }))
                  }
                  className="mt-5 inline-flex items-center gap-1 text-xs font-bold text-red-700 hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove
                </button>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Wall" htmlFor={`door-wall-${door.id}`}>
                  <WallSelect
                    id={`door-wall-${door.id}`}
                    config={draft}
                    value={door.wall}
                    ariaLabel={`${door.label || 'Door'} wall`}
                    onChange={(wall) =>
                      update((prev) => ({
                        ...prev,
                        doors: prev.doors.map((d) => (d.id === door.id ? { ...d, wall } : d)),
                      }))
                    }
                  />
                </Field>
                <SmartMeasureInput
                  id={`door-offset-${door.id}`}
                  label="Offset from wall start"
                  valueCm={door.offset_cm}
                  tileCm={tileCm}
                  minCm={0}
                  maxCm={3000}
                  onChangeCm={(cm) =>
                    update((prev) => ({
                      ...prev,
                      doors: prev.doors.map((d) =>
                        d.id === door.id ? { ...d, offset_cm: cm } : d
                      ),
                    }))
                  }
                  help="Distance from the left corner on top/bottom walls, or the bottom corner on left/right walls."
                />
                <SmartMeasureInput
                  id={`door-width-${door.id}`}
                  label="Leaf width"
                  valueCm={door.width_cm}
                  tileCm={tileCm}
                  minCm={1}
                  maxCm={400}
                  onChangeCm={(cm) =>
                    update((prev) => ({
                      ...prev,
                      doors: prev.doors.map((d) =>
                        d.id === door.id ? { ...d, width_cm: cm } : d
                      ),
                    }))
                  }
                  suggestions={[
                    { label: '75 cm', cm: 75 },
                    { label: '80 cm', cm: 80 },
                    { label: '90 cm', cm: 90 },
                    { label: '100 cm', cm: 100 },
                  ]}
                  required
                />
                <SmartMeasureInput
                  id={`door-height-${door.id}`}
                  label="Opening height"
                  valueCm={door.height_cm}
                  tileCm={tileCm}
                  minCm={1}
                  maxCm={350}
                  onChangeCm={(cm) =>
                    update((prev) => ({
                      ...prev,
                      doors: prev.doors.map((d) =>
                        d.id === door.id ? { ...d, height_cm: cm } : d
                      ),
                    }))
                  }
                  suggestions={[
                    { label: '200 cm', cm: 200 },
                    { label: '205 cm', cm: 205 },
                    { label: '210 cm', cm: 210 },
                  ]}
                  required
                />
                <Field label="Swing direction" htmlFor={`door-swing-${door.id}`}>
                  <select
                    id={`door-swing-${door.id}`}
                    value={door.swing}
                    onChange={(e) =>
                      update((prev) => ({
                        ...prev,
                        doors: prev.doors.map((d) =>
                          d.id === door.id
                            ? { ...d, swing: e.target.value as DoorSwingType }
                            : d
                        ),
                      }))
                    }
                    className={selectClass}
                  >
                    {SWING_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Door type" htmlFor={`door-role-${door.id}`}>
                  <select
                    id={`door-role-${door.id}`}
                    value={door.role}
                    onChange={(e) => {
                      const role = e.target.value as DoorRoleType;
                      update((prev) => ({
                        ...prev,
                        doors: prev.doors.map((d) =>
                          d.id === door.id
                            ? {
                                ...d,
                                role,
                                emitsMoisture:
                                  role === 'bathroom_ensuite' ? true : d.emitsMoisture,
                              }
                            : d
                        ),
                      }));
                    }}
                    className={selectClass}
                  >
                    {DOOR_ROLE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <div className="mt-3">
                <Toggle
                  checked={door.emitsMoisture}
                  onChange={(checked) =>
                    update((prev) => ({
                      ...prev,
                      doors: prev.doors.map((d) =>
                        d.id === door.id ? { ...d, emitsMoisture: checked } : d
                      ),
                    }))
                  }
                  label="This door brings moisture into the room"
                  description="Enable for a bathroom or other wet room. The moisture model will treat this doorway as a vapour source."
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {draft.doors.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[#0058A3]/40 bg-[#FAF7F0] p-4">
          <span className="text-xs text-[#484848]">
            Add an ensuite, balcony, closet, or second entrance door.
          </span>
          <button
            type="button"
            onClick={addDoor}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#0058A3] bg-white px-4 py-1.5 text-xs font-bold text-[#0058A3] hover:bg-[#F0F6FC]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add another door
          </button>
        </div>
      )}
    </div>
  );
};

export const WindowsStep: React.FC<StepProps> = ({ draft, tileCm, audit, update, notify }) => {
  const addWindow = () => {
    const number = draft.windows.length + 1;
    const wall = firstFreeWall(draft.windows.map((w) => w.wall));
    update((prev) => ({
      ...prev,
      windows: [
        ...prev.windows,
        {
          id: makeId('window'),
          label: number === 1 ? 'Main window' : `Window ${number}`,
          wall,
          offset_cm: 0,
          width_cm: 0,
          sill_cm: 0,
          sillKnown: false,
          height_cm: 0,
          openability: 'casement_100',
          compassFacing: 'N',
          hasRainExposure: false,
        },
      ],
    }));
    notify(
      `Window draft added on the ${wallName(draft, wall)} wall. Enter the measured width, height, and sill height.`
    );
  };

  return (
    <div className="space-y-5">
      <SectionHeading
        step="1"
        title="Windows, daylight, and ventilation"
        help="Add every window or fixed glazed opening. A fixed pane is still recorded because it changes daylight even when it cannot ventilate."
      />

      {draft.windows.length === 0 ? (
        <EmptyState
          icon={<Wind className="h-5 w-5" aria-hidden="true" />}
          title="No windows recorded yet"
          description="Add the main window first. If the room genuinely has no window, you can leave this blank and the review will warn you."
          action={<InlineAddButton onClick={addWindow}>Add main window</InlineAddButton>}
        />
      ) : (
        <div className="space-y-4">
          {draft.windows.map((window, index) => (
            <div key={window.id} className="rounded-xl border border-[#DFDFDF] bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <Field label={`Window ${index + 1} name`} htmlFor={`win-label-${window.id}`}>
                    <input
                      id={`win-label-${window.id}`}
                      type="text"
                      value={window.label}
                      onChange={(e) =>
                        update((prev) => ({
                          ...prev,
                          windows: prev.windows.map((w) =>
                            w.id === window.id ? { ...w, label: e.target.value } : w
                          ),
                        }))
                      }
                      placeholder="e.g. Window wall"
                      className={inputClass}
                    />
                  </Field>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    update((prev) => ({
                      ...prev,
                      windows: prev.windows.filter((w) => w.id !== window.id),
                    }))
                  }
                  className="mt-5 inline-flex items-center gap-1 text-xs font-bold text-red-700 hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove
                </button>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Wall" htmlFor={`win-wall-${window.id}`}>
                  <WallSelect
                    id={`win-wall-${window.id}`}
                    config={draft}
                    value={window.wall}
                    ariaLabel={`${window.label || 'Window'} wall`}
                    onChange={(wall) =>
                      update((prev) => ({
                        ...prev,
                        windows: prev.windows.map((w) =>
                          w.id === window.id ? { ...w, wall } : w
                        ),
                      }))
                    }
                  />
                </Field>
                <SmartMeasureInput
                  id={`win-offset-${window.id}`}
                  label="Offset from wall start"
                  valueCm={window.offset_cm}
                  tileCm={tileCm}
                  minCm={0}
                  maxCm={3000}
                  onChangeCm={(cm) =>
                    update((prev) => ({
                      ...prev,
                      windows: prev.windows.map((w) =>
                        w.id === window.id ? { ...w, offset_cm: cm } : w
                      ),
                    }))
                  }
                />
                <SmartMeasureInput
                  id={`win-width-${window.id}`}
                  label="Window width"
                  valueCm={window.width_cm}
                  tileCm={tileCm}
                  minCm={1}
                  maxCm={1000}
                  onChangeCm={(cm) =>
                    update((prev) => ({
                      ...prev,
                      windows: prev.windows.map((w) =>
                        w.id === window.id ? { ...w, width_cm: cm } : w
                      ),
                    }))
                  }
                  required
                />
                <SmartMeasureInput
                  id={`win-height-${window.id}`}
                  label="Glass height"
                  valueCm={window.height_cm}
                  tileCm={tileCm}
                  minCm={1}
                  maxCm={500}
                  onChangeCm={(cm) =>
                    update((prev) => ({
                      ...prev,
                      windows: prev.windows.map((w) =>
                        w.id === window.id ? { ...w, height_cm: cm } : w
                      ),
                    }))
                  }
                  required
                />
                <SmartMeasureInput
                  id={`win-sill-${window.id}`}
                  label="Sill height from floor"
                  valueCm={window.sill_cm}
                  zeroIsSet={window.sillKnown !== false}
                  tileCm={tileCm}
                  minCm={0}
                  maxCm={400}
                  onChangeCm={(cm) =>
                    update((prev) => ({
                      ...prev,
                      windows: prev.windows.map((w) =>
                        w.id === window.id ? { ...w, sill_cm: cm, sillKnown: true } : w
                      ),
                    }))
                  }
                  suggestions={[
                    { label: '0 cm, floor-level sill', cm: 0 },
                    { label: '75 cm', cm: 75 },
                    { label: '90 cm', cm: 90 },
                    { label: '110 cm', cm: 110 },
                  ]}
                />
                <Field label="Opening type" htmlFor={`win-open-${window.id}`}>
                  <select
                    id={`win-open-${window.id}`}
                    value={window.openability}
                    onChange={(e) =>
                      update((prev) => ({
                        ...prev,
                        windows: prev.windows.map((w) =>
                          w.id === window.id
                            ? { ...w, openability: e.target.value as WindowOpenability }
                            : w
                        ),
                      }))
                    }
                    className={selectClass}
                  >
                    {OPENABILITY_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Compass facing" htmlFor={`win-compass-${window.id}`}>
                  <select
                    id={`win-compass-${window.id}`}
                    value={window.compassFacing}
                    onChange={(e) =>
                      update((prev) => ({
                        ...prev,
                        windows: prev.windows.map((w) =>
                          w.id === window.id
                            ? { ...w, compassFacing: e.target.value as CompassFacing }
                            : w
                        ),
                      }))
                    }
                    className={selectClass}
                  >
                    {COMPASS_OPTIONS.map((direction) => (
                      <option key={direction} value={direction}>
                        {direction}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="flex items-end">
                  <Toggle
                    checked={window.hasRainExposure}
                    onChange={(checked) =>
                      update((prev) => ({
                        ...prev,
                        windows: prev.windows.map((w) =>
                          w.id === window.id ? { ...w, hasRainExposure: checked } : w
                        ),
                      }))
                    }
                    label="Rain or splash exposure"
                    description="Driving rain can wet the sill and nearby furniture."
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-[#DFDFDF] bg-[#FAF7F0] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs leading-relaxed text-[#484848]">
            Current raw daylight area:{' '}
            <strong className="text-[#0058A3] tabular-nums">{audit.rawWindowLightingPct}%</strong>{' '}
            of floor area. Raw ventilation:{' '}
            <strong className="text-[#0058A3] tabular-nums">{audit.rawWindowVentPct}%</strong>.
          </div>
          <button
            type="button"
            onClick={addWindow}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#0058A3] bg-white px-4 py-1.5 text-xs font-bold text-[#0058A3] hover:bg-[#F0F6FC]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add another window
          </button>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-[#767676]">
          These are opening-area ratios before furniture obstruction. The final report uses sampled
          window rays and reports blocked daylight honestly.
        </p>
      </div>

      <div className="rounded-xl border border-[#DFDFDF] bg-white p-3">
        <LiveShellPreviewSvg config={draft} />
      </div>
    </div>
  );
};

const PowerGroup: React.FC<{
  title: string;
  count: number;
  help: string;
  addLabel: string;
  onAdd: () => void;
  empty: string;
  children: React.ReactNode;
}> = ({ title, count, help, addLabel, onAdd, empty, children }) => (
  <section className="rounded-xl border border-[#DFDFDF] bg-white p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-sm font-bold text-[#111111]">
          {title} <span className="tabular-nums text-[#767676]">({count})</span>
        </h3>
        <p className="mt-0.5 text-[11px] leading-relaxed text-[#767676]">{help}</p>
      </div>
      <button
        type="button"
        onClick={onAdd}
        className="inline-flex items-center gap-1 rounded-full border border-[#0058A3] bg-white px-3 py-1.5 text-[11px] font-bold text-[#0058A3] hover:bg-[#F0F6FC]"
      >
        <Plus className="h-3 w-3" aria-hidden="true" />
        {addLabel}
      </button>
    </div>
    <div className="mt-3 space-y-2.5">
      {count === 0 ? (
        <p className="rounded-lg border border-dashed border-[#DFDFDF] bg-[#FAF7F0] px-3 py-3 text-xs text-[#767676]">
          {empty}
        </p>
      ) : (
        children
      )}
    </div>
  </section>
);

export const PowerStep: React.FC<StepProps> = ({ draft, tileCm, update, notify }) => {
  return (
    <div className="space-y-4">
      <SectionHeading
        step="1"
        title="Fixed power, airflow, and structure"
        help="These are the objects the solver cannot move. Add what exists; leave a group empty if it genuinely does not exist."
      />

      <PowerGroup
        title="Wall sockets"
        count={draft.sockets.length}
        help="A socket is recorded by wall, offset from the wall start, and height above the floor."
        addLabel="Add socket"
        empty="No sockets recorded. Powered furniture will be flagged in the review."
        onAdd={() => {
          const number = draft.sockets.length + 1;
          const wall = firstFreeWall(draft.sockets.map((s) => s.wall));
          update((prev) => ({
            ...prev,
            sockets: [
              ...prev.sockets,
              {
                id: makeId('socket'),
                label: `Socket ${number}`,
                wall,
                offset_cm: 0,
                height_cm: 0,
              },
            ],
          }));
          notify(`Socket draft added on the ${wallName(draft, wall)} wall. Enter its position and height.`);
        }}
      >
        {draft.sockets.map((socket, index) => (
          <div key={socket.id} className="rounded-lg border border-[#EFEFEF] bg-[#FAF7F0] p-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              <Field label={`Socket ${index + 1} name`} htmlFor={`socket-label-${socket.id}`}>
                <input
                  id={`socket-label-${socket.id}`}
                  type="text"
                  value={socket.label}
                  onChange={(e) =>
                    update((prev) => ({
                      ...prev,
                      sockets: prev.sockets.map((s) =>
                        s.id === socket.id ? { ...s, label: e.target.value } : s
                      ),
                    }))
                  }
                  className={inputClass}
                />
              </Field>
              <Field label="Wall" htmlFor={`socket-wall-${socket.id}`}>
                <WallSelect
                  id={`socket-wall-${socket.id}`}
                  config={draft}
                  value={socket.wall}
                  ariaLabel={`${socket.label || 'Socket'} wall`}
                  onChange={(wall) =>
                    update((prev) => ({
                      ...prev,
                      sockets: prev.sockets.map((s) =>
                        s.id === socket.id ? { ...s, wall } : s
                      ),
                    }))
                  }
                />
              </Field>
              <SmartMeasureInput
                id={`socket-offset-${socket.id}`}
                label="Offset from start"
                valueCm={socket.offset_cm}
                tileCm={tileCm}
                minCm={0}
                maxCm={3000}
                onChangeCm={(cm) =>
                  update((prev) => ({
                    ...prev,
                    sockets: prev.sockets.map((s) =>
                      s.id === socket.id ? { ...s, offset_cm: cm } : s
                    ),
                  }))
                }
              />
              <SmartMeasureInput
                id={`socket-height-${socket.id}`}
                label="Height above floor"
                valueCm={socket.height_cm}
                tileCm={tileCm}
                minCm={0}
                maxCm={250}
                onChangeCm={(cm) =>
                  update((prev) => ({
                    ...prev,
                    sockets: prev.sockets.map((s) =>
                      s.id === socket.id ? { ...s, height_cm: cm } : s
                    ),
                  }))
                }
              />
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() =>
                    update((prev) => ({
                      ...prev,
                      sockets: prev.sockets.filter((s) => s.id !== socket.id),
                    }))
                  }
                  className="inline-flex items-center gap-1 pb-2.5 text-xs font-bold text-red-700 hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove
                </button>
              </div>
            </div>
          </div>
        ))}
      </PowerGroup>

      <PowerGroup
        title="Ceiling fans"
        count={draft.fans.length}
        help="Fan position is measured from the left wall (X) and bottom wall (Y). Blade diameter and mount drop affect real airflow."
        addLabel="Add fan"
        empty="No ceiling fan recorded. The airflow score will treat the room as fan-free."
        onAdd={() => {
          const x = draft.room.width_cm > 0 ? Math.round(draft.room.width_cm / 2) : 0;
          const y = draft.room.length_cm > 0 ? Math.round(draft.room.length_cm / 2) : 0;
          update((prev) => ({
            ...prev,
            fans: [
              ...prev.fans,
              {
                id: makeId('fan'),
                label: `Ceiling fan ${prev.fans.length + 1}`,
                x_cm: x,
                y_cm: y,
                blade_diameter_cm: 0,
                mount_drop_cm: 0,
              },
            ],
          }));
          notify(
            draft.room.width_cm > 0
              ? 'Fan draft started at room centre. Adjust X, Y, blade diameter, and mounting drop.'
              : 'Fan draft added. Enter its position once the room dimensions are known.'
          );
        }}
      >
        {draft.fans.map((fan, index) => (
          <div key={fan.id} className="rounded-lg border border-[#EFEFEF] bg-[#FAF7F0] p-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
              <Field label={`Fan ${index + 1} name`} htmlFor={`fan-label-${fan.id}`}>
                <input
                  id={`fan-label-${fan.id}`}
                  type="text"
                  value={fan.label}
                  onChange={(e) =>
                    update((prev) => ({
                      ...prev,
                      fans: prev.fans.map((f) =>
                        f.id === fan.id ? { ...f, label: e.target.value } : f
                      ),
                    }))
                  }
                  className={inputClass}
                />
              </Field>
              <SmartMeasureInput
                id={`fan-x-${fan.id}`}
                label="X from left wall"
                valueCm={fan.x_cm}
                tileCm={tileCm}
                minCm={0}
                maxCm={3000}
                onChangeCm={(cm) =>
                  update((prev) => ({
                    ...prev,
                    fans: prev.fans.map((f) =>
                      f.id === fan.id ? { ...f, x_cm: cm } : f
                    ),
                  }))
                }
              />
              <SmartMeasureInput
                id={`fan-y-${fan.id}`}
                label="Y from bottom wall"
                valueCm={fan.y_cm}
                tileCm={tileCm}
                minCm={0}
                maxCm={3000}
                onChangeCm={(cm) =>
                  update((prev) => ({
                    ...prev,
                    fans: prev.fans.map((f) =>
                      f.id === fan.id ? { ...f, y_cm: cm } : f
                    ),
                  }))
                }
              />
              <SmartMeasureInput
                id={`fan-diameter-${fan.id}`}
                label="Blade diameter"
                valueCm={fan.blade_diameter_cm}
                tileCm={tileCm}
                minCm={1}
                maxCm={400}
                onChangeCm={(cm) =>
                  update((prev) => ({
                    ...prev,
                    fans: prev.fans.map((f) =>
                      f.id === fan.id ? { ...f, blade_diameter_cm: cm } : f
                    ),
                  }))
                }
                suggestions={[
                  { label: '120 cm', cm: 120 },
                  { label: '140 cm', cm: 140 },
                  { label: '150 cm', cm: 150 },
                ]}
              />
              <SmartMeasureInput
                id={`fan-drop-${fan.id}`}
                label="Mount drop"
                valueCm={fan.mount_drop_cm}
                tileCm={tileCm}
                minCm={0}
                maxCm={400}
                onChangeCm={(cm) =>
                  update((prev) => ({
                    ...prev,
                    fans: prev.fans.map((f) =>
                      f.id === fan.id ? { ...f, mount_drop_cm: cm } : f
                    ),
                  }))
                }
              />
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() =>
                    update((prev) => ({
                      ...prev,
                      fans: prev.fans.filter((f) => f.id !== fan.id),
                    }))
                  }
                  className="inline-flex items-center gap-1 pb-2.5 text-xs font-bold text-red-700 hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove
                </button>
              </div>
            </div>
          </div>
        ))}
      </PowerGroup>

      <PowerGroup
        title="Split air-conditioners"
        count={draft.acUnits.length}
        help="Record the indoor head by wall, offset, width, and maximum throw. The solver checks whether the cold jet reaches the pillow."
        addLabel="Add AC"
        empty="No split AC recorded."
        onAdd={() => {
          const wall = firstFreeWall(draft.acUnits.map((a) => a.wall));
          update((prev) => ({
            ...prev,
            acUnits: [
              ...prev.acUnits,
              {
                id: makeId('ac'),
                label: `Split AC ${prev.acUnits.length + 1}`,
                wall,
                offset_cm: 0,
                width_cm: 0,
                throw_cm: 0,
              },
            ],
          }));
          notify(`AC draft added on the ${wallName(draft, wall)} wall. Enter head width and throw distance.`);
        }}
      >
        {draft.acUnits.map((ac, index) => (
          <div key={ac.id} className="rounded-lg border border-[#EFEFEF] bg-[#FAF7F0] p-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
              <Field label={`AC ${index + 1} name`} htmlFor={`ac-label-${ac.id}`}>
                <input
                  id={`ac-label-${ac.id}`}
                  type="text"
                  value={ac.label}
                  onChange={(e) =>
                    update((prev) => ({
                      ...prev,
                      acUnits: prev.acUnits.map((a) =>
                        a.id === ac.id ? { ...a, label: e.target.value } : a
                      ),
                    }))
                  }
                  className={inputClass}
                />
              </Field>
              <Field label="Wall" htmlFor={`ac-wall-${ac.id}`}>
                <WallSelect
                  id={`ac-wall-${ac.id}`}
                  config={draft}
                  value={ac.wall}
                  ariaLabel={`${ac.label || 'AC'} wall`}
                  onChange={(wall) =>
                    update((prev) => ({
                      ...prev,
                      acUnits: prev.acUnits.map((a) =>
                        a.id === ac.id ? { ...a, wall } : a
                      ),
                    }))
                  }
                />
              </Field>
              <SmartMeasureInput
                id={`ac-offset-${ac.id}`}
                label="Offset from start"
                valueCm={ac.offset_cm}
                tileCm={tileCm}
                minCm={0}
                maxCm={3000}
                onChangeCm={(cm) =>
                  update((prev) => ({
                    ...prev,
                    acUnits: prev.acUnits.map((a) =>
                      a.id === ac.id ? { ...a, offset_cm: cm } : a
                    ),
                  }))
                }
              />
              <SmartMeasureInput
                id={`ac-width-${ac.id}`}
                label="Indoor head width"
                valueCm={ac.width_cm}
                tileCm={tileCm}
                minCm={1}
                maxCm={300}
                onChangeCm={(cm) =>
                  update((prev) => ({
                    ...prev,
                    acUnits: prev.acUnits.map((a) =>
                      a.id === ac.id ? { ...a, width_cm: cm } : a
                    ),
                  }))
                }
              />
              <SmartMeasureInput
                id={`ac-throw-${ac.id}`}
                label="Maximum throw"
                valueCm={ac.throw_cm}
                tileCm={tileCm}
                minCm={0}
                maxCm={1500}
                onChangeCm={(cm) =>
                  update((prev) => ({
                    ...prev,
                    acUnits: prev.acUnits.map((a) =>
                      a.id === ac.id ? { ...a, throw_cm: cm } : a
                    ),
                  }))
                }
              />
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() =>
                    update((prev) => ({
                      ...prev,
                      acUnits: prev.acUnits.filter((a) => a.id !== ac.id),
                    }))
                  }
                  className="inline-flex items-center gap-1 pb-2.5 text-xs font-bold text-red-700 hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove
                </button>
              </div>
            </div>
          </div>
        ))}
      </PowerGroup>

      <PowerGroup
        title="Columns and fixed pillars"
        count={draft.pillars.length}
        help="Record a structural column by its bottom-left X/Y position and its width and depth. Furniture will be kept out of it."
        addLabel="Add column"
        empty="No columns recorded."
        onAdd={() => {
          update((prev) => ({
            ...prev,
            pillars: [
              ...prev.pillars,
              {
                id: makeId('pillar'),
                label: `Column ${prev.pillars.length + 1}`,
                x_cm: 0,
                y_cm: 0,
                width_cm: 0,
                length_cm: 0,
              },
            ],
          }));
          notify('Column draft added. Enter its position and measured footprint.');
        }}
      >
        {draft.pillars.map((pillar, index) => (
          <div key={pillar.id} className="rounded-lg border border-[#EFEFEF] bg-[#FAF7F0] p-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
              <Field label={`Column ${index + 1} name`} htmlFor={`pillar-label-${pillar.id}`}>
                <input
                  id={`pillar-label-${pillar.id}`}
                  type="text"
                  value={pillar.label}
                  onChange={(e) =>
                    update((prev) => ({
                      ...prev,
                      pillars: prev.pillars.map((p) =>
                        p.id === pillar.id ? { ...p, label: e.target.value } : p
                      ),
                    }))
                  }
                  className={inputClass}
                />
              </Field>
              <SmartMeasureInput
                id={`pillar-x-${pillar.id}`}
                label="X from left wall"
                valueCm={pillar.x_cm}
                tileCm={tileCm}
                minCm={0}
                maxCm={3000}
                onChangeCm={(cm) =>
                  update((prev) => ({
                    ...prev,
                    pillars: prev.pillars.map((p) =>
                      p.id === pillar.id ? { ...p, x_cm: cm } : p
                    ),
                  }))
                }
              />
              <SmartMeasureInput
                id={`pillar-y-${pillar.id}`}
                label="Y from bottom wall"
                valueCm={pillar.y_cm}
                tileCm={tileCm}
                minCm={0}
                maxCm={3000}
                onChangeCm={(cm) =>
                  update((prev) => ({
                    ...prev,
                    pillars: prev.pillars.map((p) =>
                      p.id === pillar.id ? { ...p, y_cm: cm } : p
                    ),
                  }))
                }
              />
              <SmartMeasureInput
                id={`pillar-width-${pillar.id}`}
                label="Column width"
                valueCm={pillar.width_cm}
                tileCm={tileCm}
                minCm={1}
                maxCm={500}
                onChangeCm={(cm) =>
                  update((prev) => ({
                    ...prev,
                    pillars: prev.pillars.map((p) =>
                      p.id === pillar.id ? { ...p, width_cm: cm } : p
                    ),
                  }))
                }
              />
              <SmartMeasureInput
                id={`pillar-depth-${pillar.id}`}
                label="Column depth"
                valueCm={pillar.length_cm}
                tileCm={tileCm}
                minCm={1}
                maxCm={500}
                onChangeCm={(cm) =>
                  update((prev) => ({
                    ...prev,
                    pillars: prev.pillars.map((p) =>
                      p.id === pillar.id ? { ...p, length_cm: cm } : p
                    ),
                  }))
                }
              />
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() =>
                    update((prev) => ({
                      ...prev,
                      pillars: prev.pillars.filter((p) => p.id !== pillar.id),
                    }))
                  }
                  className="inline-flex items-center gap-1 pb-2.5 text-xs font-bold text-red-700 hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove
                </button>
              </div>
            </div>
          </div>
        ))}
      </PowerGroup>

      <p className="text-[11px] leading-relaxed text-[#767676]">
        Sockets, fans, AC units, and columns are optional. They are never invented for you. Missing
        powered furniture or blocked airflow will be reported, not silently corrected.
      </p>
    </div>
  );
};
