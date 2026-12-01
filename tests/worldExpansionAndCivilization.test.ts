import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  ANIMAL_ASSET_CATALOG,
  NATURE_ASSET_CATALOG,
  PROP_ASSET_CATALOG,
  STRUCTURE_ASSET_CATALOG,
  TROPICAL_RUIN_LANDMARKS,
  VILLAGE_ENVIRONMENT_PROPS,
} from '../src/assets/assetManifests';
import { EcologyEngine } from '../src/engine/ecologyEngine';
import { NavigationEngine } from '../src/engine/navigationEngine';
import { NpcLifeSimulator } from '../src/engine/npcLifeSimulator';
import { TerrainBiome, TerrainEngine } from '../src/engine/terrainEngine';
import { WorldSimulationFactory } from '../src/engine/worldSimulationFactory';
import { glbAssetManager } from '../src/gl/glbAssetManager';
import {
  VEG_CHUNK_SIZE,
  generateChunkVegetationPlacements,
} from '../src/gl/world3DRenderer';
import { buildLandmarksGroup } from '../src/gl/worldBuilders';
import {
  WildlifeKind,
  WorldType,
  createDefaultWorldConfig,
} from '../src/model/blueprintModels';
import { ECO_GRID_COLS, ECO_GRID_ROWS, ECO_WORLD_MIN } from '../src/model/lifeModels';
import {
  BUILDING_TYPE_META,
  BuildingType,
  Occupation,
} from '../src/model/worldModels';

const ROOT_DIR = process.cwd();

test('glb_manifest.json and biome_manifest.json stay synced with all 76 registered GLB assets on disk', () => {
  const glbManifestPath = path.join(ROOT_DIR, 'public/assets/metadata/glb_manifest.json');
  const biomeManifestPath = path.join(ROOT_DIR, 'public/assets/metadata/biome_manifest.json');
  const glbManifest = JSON.parse(fs.readFileSync(glbManifestPath, 'utf8')) as {
    packA_nature: Array<{ id: string; file: string }>;
    packB_animals: Array<{ id: string; file: string }>;
    packC_tropical_ruins: Array<{ id: string; file: string }>;
    packD_props: Array<{ id: string; file: string }>;
    packE_structures: Array<{ id: string; file: string }>;
  };
  const biomeManifest = JSON.parse(fs.readFileSync(biomeManifestPath, 'utf8')) as {
    version: number;
    biomes: Record<string, { trees?: string[]; wildlife?: string[]; landmarks?: string[] }>;
  };

  assert.equal(
    glbManifest.packA_nature.length + glbManifest.packC_tropical_ruins.length,
    NATURE_ASSET_CATALOG.length,
    'Nature + Tropical Ruins manifest count must match NATURE_ASSET_CATALOG (22)'
  );
  assert.equal(glbManifest.packB_animals.length, ANIMAL_ASSET_CATALOG.length);
  assert.equal(glbManifest.packD_props.length, PROP_ASSET_CATALOG.length);
  assert.equal(glbManifest.packE_structures.length, STRUCTURE_ASSET_CATALOG.length);

  const allCatalog = [
    ...NATURE_ASSET_CATALOG,
    ...ANIMAL_ASSET_CATALOG,
    ...PROP_ASSET_CATALOG,
    ...STRUCTURE_ASSET_CATALOG,
  ];
  assert.equal(allCatalog.length, 76);

  for (const item of allCatalog) {
    const absPath = path.join(ROOT_DIR, 'public', item.file.replace(/^\//, ''));
    assert.ok(fs.existsSync(absPath), `Missing GLB asset on disk: ${item.id} (${absPath})`);
    const header = fs.readFileSync(absPath).subarray(0, 4).toString('ascii');
    assert.equal(header, 'glTF', `Invalid glTF magic header in ${item.id}`);
  }

  assert.ok(biomeManifest.version >= 2);
  for (const key of ['FOREST', 'HIGHLAND', 'MOUNTAIN', 'BEACH', 'VALLEY', 'TROPICAL_RUINS']) {
    assert.ok(biomeManifest.biomes[key], `Missing biome rule ${key} in biome_manifest.json`);
  }

  const report = glbAssetManager.getAssetIntegrationReport();
  assert.equal(report.totals.registered, 76);
  assert.equal(report.nature.registered, 22);
  assert.equal(report.animals.registered, 12);
  assert.equal(report.props.registered, 3);
  assert.equal(report.structures.registered, 39);
});

test('expanded world spans [-156, 156] with 8 dry, non-overlapping settlements and continuous outer biomes', () => {
  assert.equal(TerrainEngine.WORLD_MIN, -156);
  assert.equal(TerrainEngine.WORLD_MAX, 156);
  assert.equal(ECO_GRID_COLS, 8);
  assert.equal(ECO_GRID_ROWS, 8);
  assert.equal(ECO_WORLD_MIN, -160);

  const defaultWorld = WorldSimulationFactory.createNewWorld();
  assert.equal(defaultWorld.regions.length, 7);

  const world = WorldSimulationFactory.createNewWorld({
    ...createDefaultWorldConfig(),
    worldType: WorldType.FANTASY,
  });
  assert.equal(world.regions.length, 8);

  const regionIds = new Set(world.regions.map((r) => r.id));
  for (const expected of [
    'reg_everdale',
    'reg_oakhaven',
    'reg_ironcrest',
    'reg_aetherion',
    'reg_sunmeadow',
    'reg_coralbay',
    'reg_veridia',
    'reg_frostpeak',
  ]) {
    assert.ok(regionIds.has(expected), `Missing settlement region ${expected}`);
  }

  // Every settlement center is on dry ground inside expanded bounds
  for (const reg of world.regions) {
    assert.ok(reg.centerX > TerrainEngine.WORLD_MIN && reg.centerX < TerrainEngine.WORLD_MAX);
    assert.ok(reg.centerZ > TerrainEngine.WORLD_MIN && reg.centerZ < TerrainEngine.WORLD_MAX);
    const h = TerrainEngine.getHeight(reg.centerX, reg.centerZ);
    assert.ok(
      h > TerrainEngine.WATER_LEVEL + 0.35,
      `Region ${reg.name} center (${reg.centerX}, ${reg.centerZ}) is submerged (h=${h.toFixed(2)})`
    );
  }

  // Outer biomes reflect distinct ecological identities
  assert.equal(TerrainEngine.getBiome(78, 72), TerrainBiome.VALLEY, 'Sunmeadow should be VALLEY');
  assert.equal(TerrainEngine.getBiome(-108, 102), TerrainBiome.BEACH, 'Coralbay coast should be BEACH');
  assert.equal(TerrainEngine.getBiome(-102, -88), TerrainBiome.FOREST, 'Veridia should be FOREST');
  const frostBiome = TerrainEngine.getBiome(116, -92);
  assert.ok(
    frostBiome === TerrainBiome.MOUNTAIN || frostBiome === TerrainBiome.HIGHLAND,
    `Frostpeak should be MOUNTAIN or HIGHLAND, got ${frostBiome}`
  );

  // Every non-dock building stands on dry terrain and never overlaps another building
  const structural = world.buildings.filter((b) => b.type !== BuildingType.LANTERN_POST);
  for (const b of world.buildings) {
    if (b.type !== BuildingType.DOCK) {
      const h = TerrainEngine.getHeight(b.x, b.z);
      assert.ok(
        h > TerrainEngine.WATER_LEVEL + 0.25,
        `Building ${b.id} (${b.name}) at (${b.x}, ${b.z}) too close to water (h=${h.toFixed(2)})`
      );
    }
  }

  for (let i = 0; i < structural.length; i++) {
    const a = structural[i];
    const ma = BUILDING_TYPE_META[a.type];
    for (let j = i + 1; j < structural.length; j++) {
      const b = structural[j];
      const mb = BUILDING_TYPE_META[b.type];
      const dx = Math.abs(a.x - b.x);
      const dz = Math.abs(a.z - b.z);
      const minX = (ma.width + mb.width) * 0.5;
      const minZ = (ma.depth + mb.depth) * 0.5;
      assert.ok(
        dx >= minX || dz >= minZ,
        `Buildings ${a.id} (${a.x},${a.z}) and ${b.id} (${b.x},${b.z}) overlap!`
      );
    }
  }

  // All 3 regional bridges exist
  const bridges = world.roads.filter((r) => r.isBridge);
  assert.ok(bridges.length >= 3, `Expected at least 3 continental bridges, got ${bridges.length}`);
});

test('living civilization populates all 8 settlements, routes regional workplaces, and spans 12 wildlife species', () => {
  const world = WorldSimulationFactory.createNewWorld({
    ...createDefaultWorldConfig(),
    worldType: WorldType.FANTASY,
  });
  assert.ok(world.npcs.length >= 30, `Expected >= 30 citizens across 8 settlements, got ${world.npcs.length}`);

  for (const reg of world.regions) {
    const locals = world.npcs.filter((n) => n.homeRegionId === reg.id);
    assert.ok(locals.length >= 2, `Region ${reg.name} should have at least 2 residents`);
  }

  // Simulate one daytime work step and verify outer-region farmer heads to Sunmeadow farm, not Everdale
  const sunFarmer = world.npcs.find(
    (n) => n.homeRegionId === 'reg_sunmeadow' && n.occupation === Occupation.FARMER
  );
  assert.ok(sunFarmer, 'Expected a Sunmeadow farmer');
  const sunFarm = world.buildings.find(
    (b) => b.regionId === 'reg_sunmeadow' && b.type === BuildingType.FARM
  );
  assert.ok(sunFarm, 'Expected a Sunmeadow farm');

  const tickRes = NpcLifeSimulator.stepNpcs({
    npcs: [sunFarmer],
    buildings: world.buildings,
    roads: world.roads,
    regions: world.regions,
    economy: world.economy,
    time: { ...world.time, minuteOfDay: 10 * 60 },
    weather: world.weather,
    activeProject: null,
    playerX: sunFarm.x,
    playerZ: sunFarm.z,
    unlockedTechIds: world.unlockedTechIds,
    policy: world.society.activePolicy,
    dtSeconds: 0.5,
    gameMinutesElapsed: 2,
    dayRolledOver: false,
    skipDemographics: true,
  });
  const movedFarmer = tickRes.npcs[0];
  assert.ok(
    Math.hypot(movedFarmer.targetX - sunFarm.x, movedFarmer.targetZ - sunFarm.z) < 6,
    `Sunmeadow farmer should target Sunmeadow farm (${sunFarm.x},${sunFarm.z}), got (${movedFarmer.targetX},${movedFarmer.targetZ})`
  );

  // Wildlife covers all 12 rigged GLB species + Spirit Wisps across core and outer regions
  const speciesPresent = new Set(world.wildlife.map((w) => w.kind));
  const requiredSpecies: WildlifeKind[] = [
    WildlifeKind.ALPACA,
    WildlifeKind.BULL,
    WildlifeKind.COW,
    WildlifeKind.DEER,
    WildlifeKind.DONKEY,
    WildlifeKind.FOX,
    WildlifeKind.HORSE,
    WildlifeKind.HUSKY,
    WildlifeKind.SHIBA_INU,
    WildlifeKind.STAG,
    WildlifeKind.WHITE_HORSE,
    WildlifeKind.WOLF,
    WildlifeKind.SPIRIT_WISP,
  ];
  for (const kind of requiredSpecies) {
    assert.ok(speciesPresent.has(kind), `Expected wildlife species ${kind} in world ecosystem`);
  }

  const outerWildlife = world.wildlife.filter((w) => Math.hypot(w.x, w.z) > 72);
  assert.ok(
    outerWildlife.length >= 10,
    `Expected >= 10 wildlife animals inhabiting outer territories, got ${outerWildlife.length}`
  );

  // EcologyEngine keeps wildlife safely within expanded bounds during update
  const steppedWild = EcologyEngine.stepWildlife(
    world.wildlife,
    world.buildings,
    18,
    0,
    false,
    false,
    world.weather,
    0.5
  );
  for (const w of steppedWild) {
    assert.ok(
      Math.abs(w.x) <= TerrainEngine.WORLD_HALF_EXTENT &&
        Math.abs(w.z) <= TerrainEngine.WORLD_HALF_EXTENT,
      `Wildlife ${w.id} drifted out of world bounds: (${w.x}, ${w.z})`
    );
  }
});

test('inter-settlement navigation connects core settlements to outer territories cleanly', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const routes: Array<[string, number, number, number, number]> = [
    ['Everdale -> Sunmeadow', 18, 0, 78, 72],
    ['Ironcrest -> Frostpeak', 58, -14, 116, -92],
    ['Oakhaven -> Coralbay', -44, 16, -95, 88],
    ['Oakhaven -> Veridia', -44, 16, -102, -88],
  ];

  for (const [label, sx, sz, gx, gz] of routes) {
    const pathPts = NavigationEngine.findPath(sx, sz, gx, gz, world.buildings, world.roads);
    assert.ok(pathPts.length >= 2, `Expected valid navigation path for ${label}`);
    const last = pathPts[pathPts.length - 1];
    assert.ok(
      Math.hypot(last[0] - gx, last[1] - gz) < 12,
      `Navigation path for ${label} stopped far from goal (${last[0].toFixed(1)}, ${last[1].toFixed(1)})`
    );
  }
});

test('outer landmarks, Veridia ruins, and clustered outer vegetation work deterministically', () => {
  const landmarks = buildLandmarksGroup();
  assert.ok(landmarks.getObjectByName('waterfall_ribbon'), 'Core waterfall missing');
  assert.ok(landmarks.getObjectByName('veridia_waterfall_ribbon'), 'Veridia waterfall missing');
  assert.ok(landmarks.getObjectByName('frostpeak_beacon_flame'), 'Frostpeak beacon missing');
  assert.ok(landmarks.getObjectByName('coralbay_lighthouse_orb'), 'Coralbay lighthouse missing');

  const veridiaRuins = TROPICAL_RUIN_LANDMARKS.filter((r) => r.id.startsWith('ruin_veridia_'));
  assert.ok(veridiaRuins.length >= 4, 'Expected Veridia ancient temple ruins');

  const outerProps = VILLAGE_ENVIRONMENT_PROPS.filter((p) => Math.hypot(p.x, p.z) > 72);
  assert.ok(outerProps.length >= 12, 'Expected curated environment props across outer settlements');

  // Verify Veridia chunk (-5, -4) produces deterministic jungle flora
  const world = WorldSimulationFactory.createNewWorld();
  const chunkA = generateChunkVegetationPlacements(
    -5,
    -4,
    VEG_CHUNK_SIZE,
    64,
    world.roads,
    world.buildings,
    world.regions
  );
  const chunkB = generateChunkVegetationPlacements(
    -5,
    -4,
    VEG_CHUNK_SIZE,
    64,
    world.roads,
    world.buildings,
    world.regions
  );
  assert.deepEqual(chunkA, chunkB);
  assert.ok(chunkA.length > 5, 'Expected lush vegetation in Veridia rainforest chunk');
  assert.ok(
    chunkA.some((item) => item.assetId === 'fern_cluster' || item.assetId === 'undergrowth_patch'),
    'Expected tropical understory in Veridia rainforest'
  );
});
