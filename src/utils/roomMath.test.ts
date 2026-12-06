import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROOM_SOLUTION,
  verifyLayoutIntegrity,
  rectsOverlap,
  minDistanceToPoint,
  rectIntersectsDoorSweep,
  bedSideAccessStatus,
  type FurnitureSpec,
} from './roomMath';

test('verified room solution has zero overlaps, full clearances, and valid bounds', () => {
  const check = verifyLayoutIntegrity(ROOM_SOLUTION);
  assert.equal(check.valid, true, `Integrity errors: ${check.errors.join(', ')}`);
  assert.equal(ROOM_SOLUTION.furniture.length, 6);
});

test('room dimensions strictly match 7 x 10 tiles at 40 cm per tile (11.2 m2)', () => {
  assert.equal(ROOM_SOLUTION.room.width_u, 7);
  assert.equal(ROOM_SOLUTION.room.length_u, 10);
  assert.equal(ROOM_SOLUTION.room.width_cm, 280);
  assert.equal(ROOM_SOLUTION.room.length_cm, 400);
  assert.equal(ROOM_SOLUTION.room.area_m2, 11.2);
});

test('furniture dimensions match exact corrected specifications', () => {
  const byId = Object.fromEntries(ROOM_SOLUTION.furniture.map((f) => [f.id, f]));
  assert.equal(byId.queen_bed.w_cm, 190);
  assert.equal(byId.queen_bed.h_cm, 152);

  for (const wid of ['wardrobe_1', 'wardrobe_2', 'wardrobe_3']) {
    assert.equal(byId[wid].w_u, 1.5);
    assert.equal(byId[wid].h_u, 1.6);
    assert.equal(byId[wid].z_cm, 180);
  }

  // Study table: 2.9 units (116cm) x 1.125 units (45cm), height ~78% of 48cm bed
  assert.equal(byId.study_table.h_u, 2.9);
  assert.equal(byId.study_table.w_u, 1.125);
  assert.ok(byId.study_table.z_cm / byId.queen_bed.z_cm >= 0.76);
  assert.ok(byId.study_table.z_cm / byId.queen_bed.z_cm <= 0.80);

  // Coffin cabinet: horizontal orientation strictly 3.5 units (140cm) x 1.5 units (60cm), height ~91.7% of bed
  assert.equal(byId.coffin_storage.w_u, 3.5);
  assert.equal(byId.coffin_storage.h_u, 1.5);
  assert.ok(byId.coffin_storage.z_cm / byId.queen_bed.z_cm >= 0.90);
  assert.ok(byId.coffin_storage.z_cm / byId.queen_bed.z_cm <= 0.93);
});

test('Door C inward-left swing arc is completely clear of all furniture', () => {
  const [hx, hy] = ROOM_SOLUTION.fixed_features.door_C.hinge_u;
  const rad = ROOM_SOLUTION.fixed_features.door_C.width_u;
  for (const item of ROOM_SOLUTION.furniture) {
    const d = minDistanceToPoint(item, hx, hy);
    assert.ok(d > rad, `${item.id} too close to Door C swing: ${d}`);
  }
});

test('door sweep is an exact quarter-disc, not a full circle around the hinge', () => {
  const bottomLeftHinged = {
    wall: 'bottom',
    hinge_u: [1, 0] as [number, number],
    latch_u: [2, 0] as [number, number],
    width_u: 1,
    swing: 'inward_left',
  };

  assert.equal(
    rectIntersectsDoorSweep({ x0_u: 1.2, y0_u: 0.1, x1_u: 1.8, y1_u: 0.4 }, bottomLeftHinged),
    true,
    'a rectangle inside the opening quadrant must be flagged'
  );
  assert.equal(
    rectIntersectsDoorSweep({ x0_u: 0.1, y0_u: 0.1, x1_u: 0.6, y1_u: 0.4 }, bottomLeftHinged),
    false,
    'furniture behind the hinge is outside the quarter-disc'
  );
  assert.equal(
    rectIntersectsDoorSweep({ x0_u: 1.1, y0_u: 1.05, x1_u: 1.5, y1_u: 1.2 }, bottomLeftHinged),
    false,
    'a rectangle beyond the leaf radius is outside the sweep'
  );
  assert.equal(
    rectIntersectsDoorSweep(
      { x0_u: 1.2, y0_u: 0.1, x1_u: 1.8, y1_u: 0.4 },
      { ...bottomLeftHinged, swing: 'outward' }
    ),
    false,
    'an outward door does not sweep the room interior'
  );

  const topRightHinged = {
    wall: 'top',
    hinge_u: [2, 10] as [number, number],
    latch_u: [1, 10] as [number, number],
    width_u: 1,
    swing: 'inward_right',
  };
  assert.equal(
    rectIntersectsDoorSweep({ x0_u: 1.4, y0_u: 9.5, x1_u: 1.8, y1_u: 9.8 }, topRightHinged),
    true,
    'mirrored hinge side must sweep the mirrored quadrant'
  );
});

test('bed side access uses the real long sides and reports each obstruction', () => {
  const bed = (overrides: Partial<FurnitureSpec> = {}): FurnitureSpec => ({
    id: 'test-bed',
    name: 'Test bed',
    short_label: 'Bed',
    category: 'sleep',
    x0_u: 1.2,
    y0_u: 1,
    x1_u: 2.4,
    y1_u: 3,
    w_u: 1.2,
    h_u: 2,
    w_cm: 48,
    h_cm: 80,
    z_cm: 45,
    front_dir: 'S',
    clearance_cm: 60,
    corners: [],
    notes: '',
    ...overrides,
  });

  const open = bedSideAccessStatus(bed(), [], 5, 4.5, 40, 40);
  assert.equal(open.clear, true, 'a bed with both long sides inside the room is clear');
  assert.equal(open.sides.length, 2);

  const blocker: FurnitureSpec = {
    ...bed(),
    id: 'nightstand',
    category: 'nightstand',
    x0_u: 2.5,
    y0_u: 1.5,
    x1_u: 3.1,
    y1_u: 2.5,
    w_u: 0.6,
    h_u: 1,
    w_cm: 24,
    h_cm: 40,
    front_dir: 'W',
  };
  const blocked = bedSideAccessStatus(bed(), [blocker], 5, 4.5, 40, 40);
  assert.equal(blocked.clear, false, 'a nightstand in one side zone must be reported');
  assert.equal(blocked.sides.filter((side) => side.clear).length, 1);
  assert.match(
    blocked.sides.find((side) => !side.clear)?.reason ?? '',
    /blocked by/i
  );

  const againstWall = bedSideAccessStatus(bed({ x0_u: 3.6, x1_u: 4.8 }), [], 5, 4.5, 40, 40);
  assert.equal(againstWall.clear, false);
  assert.match(
    againstWall.sides.find((side) => !side.clear)?.reason ?? '',
    /against a wall|outside the room/i
  );

  const horizontal = bedSideAccessStatus(
    bed({ front_dir: 'E', x0_u: 1, y0_u: 1.2, x1_u: 3, y1_u: 2.4 }),
    [],
    5,
    4.5,
    40,
    40
  );
  assert.equal(horizontal.clear, true, 'long-axis orientation must switch the zones to north/south');
});

test('rectsOverlap detects collision accurately', () => {
  assert.equal(
    rectsOverlap({ x0_u: 0, y0_u: 0, x1_u: 2, y1_u: 2 }, { x0_u: 2, y0_u: 0, x1_u: 4, y1_u: 2 }),
    false
  );
  assert.equal(
    rectsOverlap({ x0_u: 0, y0_u: 0, x1_u: 2.1, y1_u: 2 }, { x0_u: 2, y0_u: 0, x1_u: 4, y1_u: 2 }),
    true
  );
});
