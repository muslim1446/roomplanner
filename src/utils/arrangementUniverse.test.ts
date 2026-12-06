import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APPROVED_ALTERNATE_BLUEPRINTS,
  BAD_SCIENCE_BLUEPRINTS,
  MAIN_PAGE_RANK_1_METRICS,
} from './arrangementUniverse';

test('Exactly 4 approved alternates (ranks #2–#5) and 5 bad-science sets are curated', () => {
  assert.equal(APPROVED_ALTERNATE_BLUEPRINTS.length, 4);
  assert.deepEqual(
    APPROVED_ALTERNATE_BLUEPRINTS.map((b) => b.rank),
    [2, 3, 4, 5]
  );
  assert.equal(BAD_SCIENCE_BLUEPRINTS.length, 5);
  assert.deepEqual(
    BAD_SCIENCE_BLUEPRINTS.map((b) => b.rank),
    [1, 2, 3, 4, 5]
  );
  assert.equal(MAIN_PAGE_RANK_1_METRICS.scienceScore, 100);
});

test('ALL 9 tab blueprints are 100% physically buildable (0 overlaps, Door C clear, clearances clear)', () => {
  const all = [...APPROVED_ALTERNATE_BLUEPRINTS, ...BAD_SCIENCE_BLUEPRINTS];
  for (const item of all) {
    assert.equal(item.overlaps.length, 0, `${item.title} has furniture overlap`);
    assert.equal(
      item.layout.engineering_metrics.zero_overlaps,
      true,
      `${item.title} failed zero_overlaps`
    );
    assert.equal(
      item.layout.engineering_metrics.door_c_left_swing_clear,
      true,
      `${item.title} blocks Door C`
    );
    assert.ok(
      !item.violations.some(
        (v) =>
          v.code === 'COLLISION' ||
          v.code === 'DOOR_C_BLOCKED' ||
          v.code === 'CLEARANCE_BLOCKED'
      ),
      `${item.title} failed physical geometry buildability`
    );
  }
});

test('Approved alternates #2–#5 pass UBBL daylight/ventilation, ASHRAE 160 RH <=65%, and sightlines', () => {
  for (const item of APPROVED_ALTERNATE_BLUEPRINTS) {
    assert.equal(item.verdict, 'APPROVED_ALTERNATE');
    assert.ok(item.metrics.scienceScore >= 95, `${item.title} scienceScore too low`);
    assert.equal(item.metrics.windowUnobstructedPct, 100.0);
    assert.ok(item.metrics.ubblLightPct >= 10.0);
    assert.ok(item.metrics.ubblVentPct >= 5.0);
    assert.ok(item.metrics.maxBookRhPct <= 65.0, `${item.title} book RH ${item.metrics.maxBookRhPct}% > 65%`);
    assert.equal(item.metrics.feetFaceWardrobe, false);
    assert.equal(item.violations.length, 0, `${item.title} had unexpected violations`);
  }
});

test('All 5 Bad Science sets exhibit real empirical experiment failures across distinct domains', () => {
  const allCodes = new Set<string>();
  for (const item of BAD_SCIENCE_BLUEPRINTS) {
    assert.equal(item.verdict, 'NEVER_EVER_DO');
    assert.ok(item.metrics.scienceScore < 60, `${item.title} score ${item.metrics.scienceScore} too high`);
    assert.ok(item.violations.length >= 2, `${item.title} should have real science violations`);
    for (const v of item.violations) {
      assert.notEqual(v.discipline, 'Physical Geometry');
      allCodes.add(v.code);
    }
  }

  assert.ok(allCodes.has('WINDOW_A_BLOCKED'), 'Missing Fluid Dynamics Window A failure');
  assert.ok(allCodes.has('BOOK_MOLD_RISK'), 'Missing Microbiology ASHRAE 160 >65% RH mold failure');
  assert.ok(allCodes.has('DAMP_BED_ZONE'), 'Missing Respiratory Damp Bed failure');
  assert.ok(allCodes.has('POOR_FAN_AIRFLOW'), 'Missing Thermodynamics Fan E airspeed failure');
  assert.ok(allCodes.has('CABLE_HAZARD'), 'Missing Electrical Socket D cord hazard');
  assert.ok(allCodes.has('DESK_GLARE_OR_DARK'), 'Missing Optics & Daylighting glare/shade failure');
});
