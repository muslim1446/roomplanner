import test from 'node:test';
import assert from 'node:assert/strict';
import { ROOM_SOLUTION } from './roomMath';
import { buildSnakeGuide, pointToTilePosition } from './snakeGuide';

test('every single furniture piece has exactly 4 feet and exact tile reconstruction', () => {
  const guide = buildSnakeGuide(ROOM_SOLUTION.furniture);
  assert.equal(guide.length, 6);

  for (const item of guide) {
    assert.equal(item.feet.length, 4, `${item.title} must have 4 feet`);
    for (const foot of item.feet) {
      assert.ok(foot.tileCol >= 1 && foot.tileCol <= 7, `tileCol out of bounds: ${foot.tileCol}`);
      assert.ok(foot.tileRow >= 1 && foot.tileRow <= 10, `tileRow out of bounds: ${foot.tileRow}`);
      assert.ok(foot.localX_cm >= 0 && foot.localX_cm <= 40, `localX_cm out of bounds: ${foot.localX_cm}`);
      assert.ok(foot.localY_cm >= 0 && foot.localY_cm <= 40, `localY_cm out of bounds: ${foot.localY_cm}`);

      const reconstructedX_cm = (foot.tileCol - 1) * 40 + foot.localX_cm;
      const reconstructedY_cm = (foot.tileRow - 1) * 40 + foot.localY_cm;
      assert.ok(
        Math.abs(reconstructedX_cm - foot.x_cm) < 0.05,
        `${item.title} Foot ${foot.footIndex} X mismatch: ${reconstructedX_cm} vs ${foot.x_cm}`
      );
      assert.ok(
        Math.abs(reconstructedY_cm - foot.y_cm) < 0.05,
        `${item.title} Foot ${foot.footIndex} Y mismatch: ${reconstructedY_cm} vs ${foot.y_cm}`
      );
    }
  }
});

test('dyslexia-friendly snake guide contains zero compass directions', () => {
  const guide = buildSnakeGuide(ROOM_SOLUTION.furniture);
  const compassPattern = /\b(north|south|east|west|northeast|northwest|southeast|southwest|ne|nw|se|sw)\b/i;

  for (const item of guide) {
    const texts = [
      item.title,
      item.plainSummary,
      item.facingTip,
      ...item.feet.flatMap((f) => [
        f.footName,
        f.tileLabel,
        f.cornerBadge,
        f.cornerDetails,
        f.snakeMove,
      ]),
    ];
    for (const text of texts) {
      assert.equal(
        compassPattern.test(text),
        false,
        `Found compass jargon in "${text}"`
      );
    }
  }
});

test('pointToTilePosition maps room corners accurately', () => {
  assert.deepEqual(pointToTilePosition(0, 0), {
    tileCol: 1,
    tileRow: 1,
    localX_cm: 0,
    localY_cm: 0,
  });
  assert.deepEqual(pointToTilePosition(7, 10), {
    tileCol: 7,
    tileRow: 10,
    localX_cm: 40,
    localY_cm: 40,
  });
  assert.deepEqual(pointToTilePosition(2.25, 2.95), {
    tileCol: 3,
    tileRow: 3,
    localX_cm: 10,
    localY_cm: 38,
  });
});
