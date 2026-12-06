import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROOM_SOLUTION,
  verifyLayoutIntegrity,
  rectsOverlap,
  minDistanceToPoint,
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
