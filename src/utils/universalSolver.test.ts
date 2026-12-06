import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLengthInput } from './unitParser';
import {
  BEDDING_PATTERN_OPTIONS,
  createPreservedMalaysiaTemplateConfig,
  createStarterTemplates,
  FURNITURE_CATALOG_PRESETS,
  UNIVERSAL_BED_DATABASE,
} from '../data/standardsDatabase';
import { auditRoomFeasibility } from './universalPhysics';
import { solveCustomRoomProject } from './universalSolver';
import { createBlankRoomConfig, floorModuleLabel, getRoomReadiness, sanitizeProjectConfig } from './projectDefaults';
import { ROOM_SOLUTION } from './roomMath';
import { APPROVED_ALTERNATE_BLUEPRINTS, BAD_SCIENCE_BLUEPRINTS } from './arrangementUniverse';
import { buildSnakeGuide } from './snakeGuide';

test('parseLengthInput accurately parses cm, m, mm, inches, compound ft+in, tiles, and rejects garbage', () => {
  assert.equal(parseLengthInput('280 cm', 'cm', 40).cm, 280);
  assert.equal(parseLengthInput('~2.8 m', 'cm', 40).cm, 280);
  assert.equal(parseLengthInput('2800mm', 'cm', 40).cm, 280);
  assert.equal(parseLengthInput('7 tiles', 'cm', 40).cm, 280);
  assert.equal(parseLengthInput('60 in', 'cm', 40).cm, 152.4);

  const ftIn = parseLengthInput('9\' 2"', 'cm', 40);
  assert.equal(ftIn.ok, true);
  assert.equal(ftIn.cm, 279.4);

  const ftIn2 = parseLengthInput('6 ft 3 in', 'cm', 40);
  assert.equal(ftIn2.ok, true);
  assert.equal(ftIn2.cm, 190.5);

  const unkRejected = parseLengthInput('unknown', 'cm', 40);
  assert.equal(unkRejected.ok, false);

  const unkStd = parseLengthInput('unknown', 'cm', 40, { allowUnknownStandard: 260 });
  assert.equal(unkStd.ok, true);
  assert.equal(unkStd.cm, 260);
  assert.equal(unkStd.usedFallback, true);

  assert.equal(parseLengthInput('-50 cm', 'cm', 40).ok, false);
  assert.equal(parseLengthInput('abc', 'cm', 40).ok, false);
});

test('blank room config is truly blank, and wood plank asks for plank width rather than tile size', () => {
  const blank = createBlankRoomConfig();

  assert.equal(blank.templateName, '');
  assert.equal(blank.room.width_cm, 0);
  assert.equal(blank.room.length_cm, 0);
  assert.equal(blank.room.ceiling_cm, 0);
  assert.equal(blank.room.floorFinish, 'unspecified');
  assert.equal(blank.room.tile_cm, 0);
  assert.equal(blank.standards.occupantCount, 0);
  assert.equal(blank.furniture.length, 0);
  assert.equal(blank.doors.length, 0);
  assert.equal(blank.windows.length, 0);

  const blankReadiness = getRoomReadiness(blank);
  assert.equal(blankReadiness.ready, false);
  assert.ok(blankReadiness.blockers.includes('Choose the floor finish.'));
  assert.ok(blankReadiness.blockers.includes('Tell us how many people sleep in the room.'));

  const wood = sanitizeProjectConfig({
    ...blank,
    room: { ...blank.room, floorFinish: 'wood_plank', tile_cm: 0 },
  });
  const woodReadiness = getRoomReadiness(wood);
  assert.ok(woodReadiness.blockers.includes('Add the plank width.'));
  assert.equal(
    woodReadiness.blockers.some((blocker) => /tile size/i.test(blocker)),
    false,
    'wood plank must never be described as a tile-size question'
  );
  assert.equal(floorModuleLabel('wood_plank'), 'Plank width');

  const measuredWood = sanitizeProjectConfig({
    ...wood,
    room: { ...wood.room, tile_cm: 15 },
  });
  assert.equal(measuredWood.room.floorFinish, 'wood_plank');
  assert.equal(measuredWood.room.tile_cm, 15);
});

test('Preserved 7x10 Malaysia template returns exact original Rank #1, Ranks #2-#5, and 5 Bad Science sets', () => {
  const preservedConfig = createPreservedMalaysiaTemplateConfig();
  const res = solveCustomRoomProject(preservedConfig);

  assert.equal(res.audit.canSolve, true);
  assert.ok(res.mainRank1, 'Preserved mainRank1 must exist');
  assert.equal(res.mainRank1.layout.room.width_cm, ROOM_SOLUTION.room.width_cm);
  assert.equal(res.mainRank1.layout.room.length_cm, ROOM_SOLUTION.room.length_cm);
  assert.equal(res.mainRank1.layout.furniture.length, ROOM_SOLUTION.furniture.length);
  assert.equal(res.approvedAlternates.length, APPROVED_ALTERNATE_BLUEPRINTS.length);
  assert.equal(res.badScienceSets.length, BAD_SCIENCE_BLUEPRINTS.length);
  assert.equal(res.mainRank1.evaluated.overlaps.length, 0);
});

test('US Master Suite and UK Compact Study templates solve into Rank #1 + 4 Approved (#2-#5) + 5 Bad Science with 0 collisions', () => {
  const starters = createStarterTemplates();
  assert.ok(starters.length >= 3);

  for (const tpl of starters.slice(1)) {
    const res = solveCustomRoomProject(tpl);
    assert.equal(res.audit.canSolve, true, `${tpl.templateName} failed pre-flight audit`);
    assert.ok(res.mainRank1, `${tpl.templateName} failed to generate Rank #1`);
    assert.equal(res.mainRank1.evaluated.overlaps.length, 0, `${tpl.templateName} Rank #1 has overlap`);
    assert.equal(res.approvedAlternates.length, 4, `${tpl.templateName} should have 4 approved alternates (#2-#5)`);
    assert.equal(res.badScienceSets.length, 5, `${tpl.templateName} should have 5 bad science sets`);

    for (const alt of res.approvedAlternates) {
      assert.equal(alt.overlaps.length, 0, `${tpl.templateName} alt ${alt.id} has overlaps`);
      assert.equal(alt.group, 'approved');
    }

    for (const bad of res.badScienceSets) {
      assert.equal(bad.overlaps.length, 0, `${tpl.templateName} bad science ${bad.id} must still be non-overlapping`);
      assert.equal(bad.group, 'bad_science');
      assert.ok(bad.violations.length >= 1, `${tpl.templateName} bad science ${bad.id} must have real scientific violation`);
    }

    // Verify dyslexia-friendly snake guide works dynamically on every solved room
    const snake = buildSnakeGuide(res.mainRank1.layout.furniture, res.mainRank1.layout.room);
    assert.equal(snake.length, res.mainRank1.layout.furniture.length);
    for (const item of snake) {
      assert.equal(item.feet.length, 4);
      for (const f of item.feet) {
        assert.equal(/\b(North|South|East|West|NE|NW|SE|SW)\b/i.test(f.snakeMove), false);
      }
    }
  }
});

test('Custom arbitrary room with 60 cm tiles, universal US Queen bed, Prayer Mat, and Dehumidifier solves cleanly', () => {
  const base = createPreservedMalaysiaTemplateConfig();
  const usQueen = UNIVERSAL_BED_DATABASE.find((b) => b.key === 'US_QUEEN')!;
  const prayerMat = FURNITURE_CATALOG_PRESETS.find((p) => p.presetKey === 'prayer_mat')!;
  const dehumidifier = FURNITURE_CATALOG_PRESETS.find((p) => p.presetKey === 'dehumidifier')!;

  const customConfig = {
    ...base,
    id: 'custom_test_60cm',
    templateName: 'Custom 60cm Tile Bedroom',
    isPreservedTemplate: false,
    room: {
      ...base.room,
      width_cm: 360,
      length_cm: 420,
      tile_cm: 60,
      floorFinish: 'wood_plank' as const,
    },
    furniture: [
      {
        ...base.furniture[0],
        width_cm: usQueen.width_cm,
        length_cm: usQueen.length_cm,
        height_cm: usQueen.defaultHeight_cm,
        bedStandardKey: usQueen.key,
      },
      base.furniture[1],
      base.furniture[3],
      {
        id: 'prayer_mat_1',
        name: prayerMat.label,
        short_label: prayerMat.short_label,
        category: prayerMat.category,
        width_cm: prayerMat.width_cm,
        length_cm: prayerMat.length_cm,
        height_cm: prayerMat.height_cm,
        clearance_cm: prayerMat.clearance_cm,
        moistureSensitivity: prayerMat.moistureSensitivity,
        orientationLock: prayerMat.orientationLock,
        needsPower: prayerMat.needsPower,
        maxCord_cm: prayerMat.maxCord_cm,
        needsDaylight: prayerMat.needsDaylight,
        avoidDirectGlare: prayerMat.avoidDirectGlare,
        mustTouchWall: prayerMat.mustTouchWall,
        avoidWetWall: prayerMat.avoidWetWall,
        fitUnderWindowSill: prayerMat.fitUnderWindowSill,
        notes: prayerMat.notes,
      },
      {
        id: 'dehumidifier_1',
        name: dehumidifier.label,
        short_label: dehumidifier.short_label,
        category: dehumidifier.category,
        width_cm: dehumidifier.width_cm,
        length_cm: dehumidifier.length_cm,
        height_cm: dehumidifier.height_cm,
        clearance_cm: dehumidifier.clearance_cm,
        moistureSensitivity: dehumidifier.moistureSensitivity,
        orientationLock: dehumidifier.orientationLock,
        needsPower: dehumidifier.needsPower,
        maxCord_cm: dehumidifier.maxCord_cm,
        needsDaylight: dehumidifier.needsDaylight,
        avoidDirectGlare: dehumidifier.avoidDirectGlare,
        mustTouchWall: dehumidifier.mustTouchWall,
        avoidWetWall: dehumidifier.avoidWetWall,
        fitUnderWindowSill: dehumidifier.fitUnderWindowSill,
        notes: dehumidifier.notes,
      },
    ],
  };

  const res = solveCustomRoomProject(customConfig);
  assert.ok(res.mainRank1, 'Custom 60cm room must solve Rank #1');
  assert.equal(res.mainRank1.layout.room.tile_cm, 60);
  assert.equal(res.mainRank1.layout.room.width_u, 6);
  assert.equal(res.mainRank1.layout.room.length_u, 7);
  assert.equal(res.mainRank1.layout.furniture.length, 5);
  assert.equal(res.mainRank1.evaluated.overlaps.length, 0);
  assert.equal(res.approvedAlternates.length, 4);
  assert.equal(res.badScienceSets.length, 5);
});

test('auditRoomFeasibility blocks physically impossible rooms before solver runs', () => {
  const cfg = createPreservedMalaysiaTemplateConfig();
  cfg.isPreservedTemplate = false;
  cfg.furniture[0].length_cm = 500; // longer than 400cm room!
  const audit = auditRoomFeasibility(cfg);
  assert.equal(audit.canSolve, false);
  assert.ok(audit.issues.some((i) => i.severity === 'error'));
});

test('BEDDING_PATTERN_OPTIONS exposes Minecraft, Marvel, Soccer, Plain, and IKEA patterns', () => {
  const keys = BEDDING_PATTERN_OPTIONS.map((o) => o.id);
  assert.ok(keys.includes('minecraft'));
  assert.ok(keys.includes('marvel'));
  assert.ok(keys.includes('soccer'));
  assert.ok(keys.includes('plain'));
  assert.ok(keys.includes('ikea_stripe'));
  assert.ok(keys.includes('ikea_check'));
  assert.ok(keys.includes('ikea_dots'));
});
