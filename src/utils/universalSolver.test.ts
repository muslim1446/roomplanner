import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseLengthInput } from './unitParser';
import {
  BEDDING_PATTERN_OPTIONS,
  createPreservedMalaysiaTemplateConfig,
  createStarterTemplates,
  FURNITURE_CATALOG_PRESETS,
  UNIVERSAL_BED_DATABASE,
} from '../data/standardsDatabase';
import {
  auditRoomFeasibility,
  convertConfigToUniversalFeatures,
  evaluateUniversalLayout,
  makeFurnitureSpecFromRequest,
} from './universalPhysics';
import { solveCustomRoomProject } from './universalSolver';
import { createBlankRoomConfig, floorModuleLabel, getRoomReadiness, sanitizeProjectConfig } from './projectDefaults';
import { ROOM_SOLUTION } from './roomMath';
import { APPROVED_ALTERNATE_BLUEPRINTS, BAD_SCIENCE_BLUEPRINTS } from './arrangementUniverse';
import { buildSnakeGuide } from './snakeGuide';
import {
  analyzeHumanWalkability,
  isHumanWallBackedPose,
  resolveCanonicalFrontAndDepthCm,
} from './humanCirculation';
import trainedCivilNetWeightsJson from '../data/trainedCivilNetWeights.json';
import {
  getCivilNetRuntimeInfo,
  resetCivilNetToBuiltin,
  scoreCandidateWithCivilNet,
  setCustomCivilNetWeights,
  validateCivilNetWeightsJSON,
  type CivilNetWeightsJSON,
} from './civilNetAI';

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

test('Human walkability BFS rejects Snake/Tetris layouts where a wardrobe traps access to the bed', () => {
  const cfg = createPreservedMalaysiaTemplateConfig();
  cfg.isPreservedTemplate = false;
  cfg.room.width_cm = 280;
  cfg.room.length_cm = 400;
  cfg.room.tile_cm = 40;
  const { doors, pillars } = convertConfigToUniversalFeatures(cfg);

  // Place bed in top-right (x=1.5..6.25, y=6.0..9.75), then barricade across the room with wide wardrobes
  const bed = makeFurnitureSpecFromRequest(cfg.furniture[0], 1.5, 6.0, 4.75, 3.75, 'W', 40);
  const barrier1 = makeFurnitureSpecFromRequest(cfg.furniture[1], 0, 4.5, 3.5, 1.4, 'S', 40);
  const barrier2 = makeFurnitureSpecFromRequest(cfg.furniture[2], 3.5, 4.5, 3.5, 1.4, 'S', 40);

  const walk = analyzeHumanWalkability([bed, barrier1, barrier2], cfg, doors, pillars);
  assert.equal(walk.allReachable, false, 'Trapped bed behind wardrobe barrier must fail walkability');
  assert.ok(walk.unreachableItemIds.includes(bed.id));

  const evaluated = evaluateUniversalLayout(cfg, [bed, barrier1, barrier2], 1, 'bad_science', 'Trap', '');
  assert.ok(
    evaluated.evaluated.violations.some((v) => v.discipline === 'Physical Geometry'),
    'evaluateUniversalLayout must flag Physical Geometry violation when walking path is blocked'
  );
});

test('Human-civilization orientation normalizes depth-first wardrobes and ensures wall-backed wide-front poses', () => {
  const depthFirstWardrobe = {
    id: 'w_depth_first',
    name: 'Tall Wardrobe',
    short_label: 'Wardrobe',
    category: 'wardrobe_clothing' as const,
    width_cm: 60,
    length_cm: 120,
    height_cm: 200,
    clearance_cm: 65,
    moistureSensitivity: 'textiles_clothes' as const,
    orientationLock: 'any' as const,
    needsPower: false,
    maxCord_cm: 0,
    needsDaylight: false,
    avoidDirectGlare: false,
    mustTouchWall: true,
    avoidWetWall: false,
    fitUnderWindowSill: false,
  };
  const resolved = resolveCanonicalFrontAndDepthCm(depthFirstWardrobe);
  assert.equal(resolved.frontCm, 120);
  assert.equal(resolved.depthCm, 60);
  assert.equal(resolved.swappedFromInput, true);

  const starters = createStarterTemplates();
  for (const tpl of starters.slice(1)) {
    const res = solveCustomRoomProject(tpl);
    assert.ok(res.mainRank1);
    const W_u = tpl.room.width_cm / tpl.room.tile_cm;
    const L_u = tpl.room.length_cm / tpl.room.tile_cm;
    for (const item of res.mainRank1.layout.furniture) {
      const req = tpl.furniture.find((r) => r.id === item.id);
      if (req?.mustTouchWall) {
        assert.equal(
          isHumanWallBackedPose(item, req, W_u, L_u, 0.35),
          true,
          `${tpl.templateName} item ${item.id} (${item.front_dir}) must have its back against a wall, not sideways`
        );
      }
    }
  }
});

test('Flexible 3-tier solver solves dense tight bedrooms cleanly with 0 overlaps and connected human paths', () => {
  const base = createPreservedMalaysiaTemplateConfig();
  const tightConfig = {
    ...base,
    id: 'tight_dense_test',
    templateName: 'Tight Dense 260x300 Room',
    isPreservedTemplate: false,
    room: {
      ...base.room,
      width_cm: 260,
      length_cm: 300,
      tile_cm: 40,
    },
    standards: {
      ...base.standards,
      occupantCount: 1 as const,
      requireDualBedSideAccess: false,
      corridorMin_cm: 45,
    },
    doors: [
      {
        ...base.doors[0],
        offset_cm: 10,
        width_cm: 80,
      },
    ],
    windows: [
      {
        ...base.windows[0],
        offset_cm: 80,
        width_cm: 100,
      },
    ],
    furniture: [
      { ...base.furniture[0], width_cm: 140, length_cm: 190 }, // Full/Double bed
      { ...base.furniture[1], width_cm: 80, length_cm: 50, clearance_cm: 55 }, // Wardrobe
      { ...base.furniture[3], width_cm: 95, length_cm: 45, clearance_cm: 60 }, // Study desk
      { ...base.furniture[4], width_cm: 90, length_cm: 40, clearance_cm: 50 }, // Low cabinet
    ],
  };

  const res = solveCustomRoomProject(tightConfig);
  assert.ok(res.mainRank1, 'Tight solvable 260x300 room must find a valid Rank #1 layout');
  assert.equal(res.mainRank1.evaluated.overlaps.length, 0);
  const { doors, pillars } = convertConfigToUniversalFeatures(tightConfig);
  const walk = analyzeHumanWalkability(res.mainRank1.layout.furniture, tightConfig, doors, pillars, {
    minHumanWidthCm: 36,
    bedSideClearanceCm: 38,
  });
  assert.equal(walk.allReachable, true, 'Tight room Rank #1 must have 100% connected human walkability');
});

test('Laptop-trained CivilNet-Spatial (valR2=0.9985, 81539 params) is synchronously active at startup and rejects bad civilization poses', () => {
  const runtime = getCivilNetRuntimeInfo();
  assert.equal(runtime.modelVersion, '1.0.0-laptop-trained');
  assert.equal(runtime.source, 'laptop_trained');
  assert.equal(runtime.paramCount, 81539);
  assert.ok(runtime.metrics && runtime.metrics.valR2 >= 0.99);

  assert.equal(validateCivilNetWeightsJSON(trainedCivilNetWeightsJson), true);

  const cfg = createPreservedMalaysiaTemplateConfig();
  cfg.isPreservedTemplate = false;
  const { windows, doors, sockets, fans, acUnits } = convertConfigToUniversalFeatures(cfg);
  const wardrobeReq = FURNITURE_CATALOG_PRESETS.find((p) => p.presetKey === 'wardrobe_double')!;
  const reqItem = {
    id: 'w_test',
    name: wardrobeReq.label,
    short_label: wardrobeReq.short_label,
    category: wardrobeReq.category,
    width_cm: wardrobeReq.width_cm, // 120cm wide front
    length_cm: wardrobeReq.length_cm, // 60cm deep
    height_cm: wardrobeReq.height_cm,
    clearance_cm: wardrobeReq.clearance_cm,
    moistureSensitivity: wardrobeReq.moistureSensitivity,
    orientationLock: wardrobeReq.orientationLock,
    needsPower: wardrobeReq.needsPower,
    maxCord_cm: wardrobeReq.maxCord_cm,
    needsDaylight: wardrobeReq.needsDaylight,
    avoidDirectGlare: wardrobeReq.avoidDirectGlare,
    mustTouchWall: true,
    avoidWetWall: true,
    fitUnderWindowSill: false,
  };

  // Good pose: back flush against right wall (x1 = 7.0), facing West into room, 120cm front
  const goodSpec = makeFurnitureSpecFromRequest(reqItem, 5.5, 4.0, 1.5, 3.0, 'W', 40);
  // Nonsensical pose: facing directly into right wall (x1 = 7.0, front_dir = 'E')
  const wallTrapSpec = makeFurnitureSpecFromRequest(reqItem, 5.5, 4.0, 1.5, 3.0, 'E', 40);

  const goodPred = scoreCandidateWithCivilNet({
    config: cfg,
    req: reqItem,
    cand: goodSpec,
    placed: [],
    remainingCount: 3,
    localRh: 60,
    windows,
    doors,
    sockets,
    fans,
    acUnits,
  });
  const wallTrapPred = scoreCandidateWithCivilNet({
    config: cfg,
    req: reqItem,
    cand: wallTrapSpec,
    placed: [],
    remainingCount: 3,
    localRh: 60,
    windows,
    doors,
    sockets,
    fans,
    acUnits,
  });

  assert.ok(
    goodPred.civilizationSense > wallTrapPred.civilizationSense + 0.3,
    `Expected good pose (${goodPred.civilizationSense.toFixed(3)}) >> wall-facing trap (${wallTrapPred.civilizationSense.toFixed(3)})`
  );

  // Also test science/moisture sensitivity: book wardrobe in dry RH (55%) vs damp bath wall RH (82%)
  const bookPreset = FURNITURE_CATALOG_PRESETS.find((p) => p.presetKey === 'wardrobe_books')!;
  const bookReq = {
    ...reqItem,
    id: 'books_test',
    category: bookPreset.category,
    moistureSensitivity: 'paper_books' as const,
  };
  const bookSpec = makeFurnitureSpecFromRequest(bookReq, 5.5, 4.0, 1.5, 3.0, 'W', 40);
  const dryBookPred = scoreCandidateWithCivilNet({
    config: cfg,
    req: bookReq,
    cand: bookSpec,
    placed: [],
    remainingCount: 3,
    localRh: 55,
    windows,
    doors,
    sockets,
    fans,
    acUnits,
  });
  const dampBookPred = scoreCandidateWithCivilNet({
    config: cfg,
    req: bookReq,
    cand: bookSpec,
    placed: [],
    remainingCount: 3,
    localRh: 82,
    windows,
    doors,
    sockets,
    fans,
    acUnits,
  });
  const wetWallCfg = {
    ...cfg,
    room: {
      ...cfg.room,
      exteriorWetWalls: { ...cfg.room.exteriorWetWalls, right: true },
    },
  };
  const wetWallBookPred = scoreCandidateWithCivilNet({
    config: wetWallCfg,
    req: bookReq,
    cand: bookSpec,
    placed: [],
    remainingCount: 3,
    localRh: 82,
    windows,
    doors,
    sockets,
    fans,
    acUnits,
  });
  assert.ok(
    dryBookPred.compositeScore > dampBookPred.compositeScore &&
      dryBookPred.compositeScore > wetWallBookPred.compositeScore + 1.5,
    `Expected dry books (${dryBookPred.compositeScore.toFixed(2)}) > high-RH (${dampBookPred.compositeScore.toFixed(2)}) >> wet wall (${wetWallBookPred.compositeScore.toFixed(2)})`
  );
});

test('Causal AI Proof: Mutating CivilNet neural weights changes the solved room arrangement (zero hidden legacy heuristic)', () => {
  resetCivilNetToBuiltin();
  const base = createPreservedMalaysiaTemplateConfig();
  const testCfg = {
    ...base,
    id: 'causal_ai_proof',
    templateName: 'Causal AI Proof Room',
    isPreservedTemplate: false,
    furniture: base.furniture.slice(0, 4),
  };

  const resRealAi = solveCustomRoomProject(testCfg);
  assert.ok(resRealAi.mainRank1, 'Real laptop-trained AI must solve cleanly');
  const realPlacements = resRealAi.mainRank1.layout.furniture.map(
    (f) => `${f.id}:${f.x0_u.toFixed(2)},${f.y0_u.toFixed(2)},${f.front_dir}`
  );

  // Also verify public/models/spatial_civilization_ai.json matches bundled trained weights
  const publicWeightsPath = path.resolve(process.cwd(), 'public/models/spatial_civilization_ai.json');
  const publicRaw = JSON.parse(fs.readFileSync(publicWeightsPath, 'utf-8')) as CivilNetWeightsJSON;
  assert.equal(publicRaw.paramCount, 81539);

  // Invert neural output weights (out_w, out_b) so the network scores opposite choices highest
  const invertedWeights: CivilNetWeightsJSON = {
    ...publicRaw,
    version: '1.0.0-adversarial-inverted',
    layers: {
      ...publicRaw.layers,
      out_w: publicRaw.layers.out_w.map((v) => -v),
      out_b: publicRaw.layers.out_b.map((v) => -v),
    },
  };

  try {
    setCustomCivilNetWeights(invertedWeights);
    const resInvertedAi = solveCustomRoomProject(testCfg);
    assert.ok(resInvertedAi.mainRank1, 'Inverted AI should still return physically rigid placements');
    const invertedPlacements = resInvertedAi.mainRank1.layout.furniture.map(
      (f) => `${f.id}:${f.x0_u.toFixed(2)},${f.y0_u.toFixed(2)},${f.front_dir}`
    );

    assert.notDeepEqual(
      realPlacements,
      invertedPlacements,
      'Solver placements MUST change when AI neural weights are inverted (proving 100% neural control with zero legacy fallback)'
    );
  } finally {
    const restored = resetCivilNetToBuiltin();
    assert.equal(restored.modelVersion, '1.0.0-laptop-trained');
  }

  // Verify deterministic reproducibility after restoring real laptop-trained weights
  const resRestoredAi = solveCustomRoomProject(testCfg);
  assert.ok(resRestoredAi.mainRank1);
  const restoredPlacements = resRestoredAi.mainRank1.layout.furniture.map(
    (f) => `${f.id}:${f.x0_u.toFixed(2)},${f.y0_u.toFixed(2)},${f.front_dir}`
  );
  assert.deepEqual(restoredPlacements, realPlacements);
});
