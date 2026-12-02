import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  ANIMAL_ASSET_CATALOG,
  CHARACTER_HAIR_CATALOG,
  CHARACTER_MODEL_CATALOG,
  NATURE_ASSET_CATALOG,
  PROP_ASSET_CATALOG,
  STRUCTURE_ASSET_CATALOG,
  TROPICAL_RUIN_LANDMARKS,
  VILLAGE_ENVIRONMENT_PROPS,
} from '../src/assets/assetManifests';
import { SaveRepository } from '../src/data/saveRepository';
import { EcologyEngine } from '../src/engine/ecologyEngine';
import { EconomyEngine } from '../src/engine/economyEngine';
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

test('glb_manifest.json and biome_manifest.json stay synced with all 96 registered GLB assets on disk', () => {
  const glbManifestPath = path.join(ROOT_DIR, 'public/assets/metadata/glb_manifest.json');
  const biomeManifestPath = path.join(ROOT_DIR, 'public/assets/metadata/biome_manifest.json');
  const glbManifest = JSON.parse(fs.readFileSync(glbManifestPath, 'utf8')) as {
    version: number;
    packA_nature: Array<{ id: string; file: string }>;
    packB_animals: Array<{ id: string; file: string }>;
    packC_tropical_ruins: Array<{ id: string; file: string }>;
    packD_props: Array<{ id: string; file: string }>;
    packE_structures: Array<{ id: string; file: string }>;
    packF_characters: Array<{ id: string; file: string }>;
  };
  const biomeManifest = JSON.parse(fs.readFileSync(biomeManifestPath, 'utf8')) as {
    version: number;
    biomes: Record<
      string,
      { trees?: string[]; groundCover?: string[]; wildlife?: string[]; landmarks?: string[] }
    >;
  };

  assert.ok(glbManifest.version >= 2);
  assert.equal(
    glbManifest.packA_nature.length + glbManifest.packC_tropical_ruins.length,
    NATURE_ASSET_CATALOG.length,
    'Nature + Tropical Ruins manifest count must match NATURE_ASSET_CATALOG (23)'
  );
  assert.equal(glbManifest.packB_animals.length, ANIMAL_ASSET_CATALOG.length);
  assert.equal(glbManifest.packD_props.length, PROP_ASSET_CATALOG.length);
  assert.equal(glbManifest.packE_structures.length, STRUCTURE_ASSET_CATALOG.length);
  assert.equal(
    glbManifest.packF_characters.length,
    CHARACTER_MODEL_CATALOG.length + CHARACTER_HAIR_CATALOG.length + 1
  );

  const allCatalog = [
    ...NATURE_ASSET_CATALOG,
    ...ANIMAL_ASSET_CATALOG,
    ...PROP_ASSET_CATALOG,
    ...STRUCTURE_ASSET_CATALOG,
  ];
  assert.equal(allCatalog.length, 96);

  for (const item of allCatalog) {
    const absPath = path.join(ROOT_DIR, 'public', item.file.replace(/^\//, ''));
    assert.ok(fs.existsSync(absPath), `Missing GLB asset on disk: ${item.id} (${absPath})`);
    const header = fs.readFileSync(absPath).subarray(0, 4).toString('ascii');
    assert.equal(header, 'glTF', `Invalid glTF magic header in ${item.id}`);
  }

  assert.ok(biomeManifest.version >= 3);
  for (const key of ['FOREST', 'HIGHLAND', 'MOUNTAIN', 'BEACH', 'VALLEY', 'TROPICAL_RUINS']) {
    assert.ok(biomeManifest.biomes[key], `Missing biome rule ${key} in biome_manifest.json`);
  }
  assert.ok(
    biomeManifest.biomes.FOREST.groundCover?.includes('wild_clover'),
    'FOREST biome should include wild_clover ground cover'
  );

  const report = glbAssetManager.getAssetIntegrationReport();
  assert.equal(report.totals.registered, 96);
  assert.equal(report.nature.registered, 23);
  assert.equal(report.animals.registered, 12);
  assert.equal(report.props.registered, 4);
  assert.equal(report.structures.registered, 57);
});

test('expanded world spans [-540, 540] with 15 dry, non-overlapping settlements and continuous outer biomes', () => {
  assert.equal(TerrainEngine.WORLD_MIN, -540);
  assert.equal(TerrainEngine.WORLD_MAX, 540);
  assert.equal(ECO_GRID_COLS, 12);
  assert.equal(ECO_GRID_ROWS, 12);
  assert.equal(ECO_WORLD_MIN, -540);

  const defaultWorld = WorldSimulationFactory.createNewWorld();
  assert.equal(defaultWorld.regions.length, 14);

  const world = WorldSimulationFactory.createNewWorld({
    ...createDefaultWorldConfig(),
    worldType: WorldType.FANTASY,
  });
  assert.equal(world.regions.length, 15);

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
    'reg_greenheart',
    'reg_silverpeak',
    'reg_solhaven',
    'reg_nordwatch',
    'reg_westport',
    'reg_dawnhaven',
    'reg_emberhold',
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

  // Outer & frontier biomes reflect distinct ecological identities
  assert.equal(TerrainEngine.getBiome(78, 72), TerrainBiome.VALLEY, 'Sunmeadow should be VALLEY');
  assert.equal(TerrainEngine.getBiome(-108, 102), TerrainBiome.BEACH, 'Coralbay coast should be BEACH');
  assert.equal(TerrainEngine.getBiome(-102, -88), TerrainBiome.FOREST, 'Veridia should be FOREST');
  assert.equal(TerrainEngine.getBiome(-178, 8), TerrainBiome.FOREST, 'Greenheart should be FOREST');
  assert.equal(TerrainEngine.getBiome(10, 174), TerrainBiome.VALLEY, 'Solhaven should be VALLEY');
  const frostBiome = TerrainEngine.getBiome(116, -92);
  assert.ok(
    frostBiome === TerrainBiome.MOUNTAIN || frostBiome === TerrainBiome.HIGHLAND,
    `Frostpeak should be MOUNTAIN or HIGHLAND, got ${frostBiome}`
  );
  const silverBiome = TerrainEngine.getBiome(176, -12);
  assert.ok(
    silverBiome === TerrainBiome.MOUNTAIN || silverBiome === TerrainBiome.HIGHLAND,
    `Silverpeak should be MOUNTAIN or HIGHLAND, got ${silverBiome}`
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

  // All 6 continental bridges exist (3 original + 3 frontier)
  const bridges = world.roads.filter((r) => r.isBridge);
  assert.ok(bridges.length >= 6, `Expected at least 6 continental bridges, got ${bridges.length}`);
});

test('living civilization populates all 11 settlements, routes regional workplaces & trade, and spans 12 wildlife species', () => {
  const world = WorldSimulationFactory.createNewWorld({
    ...createDefaultWorldConfig(),
    worldType: WorldType.FANTASY,
  });
  assert.ok(world.npcs.length >= 42, `Expected >= 42 citizens across 11 settlements, got ${world.npcs.length}`);

  for (const reg of world.regions) {
    const locals = world.npcs.filter((n) => n.homeRegionId === reg.id);
    assert.ok(locals.length >= 2, `Region ${reg.name} should have at least 2 residents`);
  }

  // Verify regional trade economy bonuses for all 3 new frontier regions
  const econGreen = EconomyEngine.processCaravanTrade(world.economy, 'Sekar', 'Hutan Purba Greenheart');
  assert.ok(econGreen.woodSupply >= world.economy.woodSupply + 5, 'Greenheart trade should supply timber');
  const econSilver = EconomyEngine.processCaravanTrade(world.economy, 'Danu', 'Dataran Tinggi Silverpeak');
  assert.ok(econSilver.oreSupply >= world.economy.oreSupply + 4, 'Silverpeak trade should supply ore');
  const econSol = EconomyEngine.processCaravanTrade(world.economy, 'Candra', 'Kota Dagang Solhaven');
  assert.ok(econSol.treasury >= world.economy.treasury + 22, 'Solhaven trade should boost treasury');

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

  // Wildlife covers all 12 rigged GLB species + Spirit Wisps across core, outer & frontier regions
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

  const frontierWildlife = world.wildlife.filter((w) => Math.hypot(w.x, w.z) > 135);
  assert.ok(
    frontierWildlife.length >= 16,
    `Expected >= 16 wildlife animals inhabiting frontier territories, got ${frontierWildlife.length}`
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

test('inter-settlement navigation connects all core, outer, and frontier settlements cleanly', () => {
  NavigationEngine.resetMetrics();
  const world = WorldSimulationFactory.createNewWorld();
  const routes: Array<[string, number, number, number, number]> = [
    ['Everdale -> Sunmeadow', 18, 0, 78, 72],
    ['Ironcrest -> Frostpeak', 58, -14, 116, -92],
    ['Oakhaven -> Coralbay', -44, 16, -95, 88],
    ['Oakhaven -> Veridia', -44, 16, -102, -88],
    ['Oakhaven -> Greenheart', -44, 16, -178, 8],
    ['Ironcrest -> Silverpeak', 58, -14, 176, -12],
    ['Silverpeak -> Frostpeak', 176, -12, 116, -92],
    ['Everdale -> Solhaven', 18, 0, 10, 174],
    ['Solhaven -> Sunmeadow', 10, 174, 78, 72],
    ['Solhaven -> Coralbay', 10, 174, -95, 88],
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

test('frontier landmarks, expansion GLB props, and chunked vegetation stream deterministically', () => {
  const landmarks = buildLandmarksGroup();
  assert.ok(landmarks.getObjectByName('waterfall_ribbon'), 'Core waterfall missing');
  assert.ok(landmarks.getObjectByName('veridia_waterfall_ribbon'), 'Veridia waterfall missing');
  assert.ok(landmarks.getObjectByName('frostpeak_beacon_flame'), 'Frostpeak beacon missing');
  assert.ok(landmarks.getObjectByName('coralbay_lighthouse_orb'), 'Coralbay lighthouse missing');
  assert.ok(landmarks.getObjectByName('greenheart_sanctuary_orb'), 'Greenheart sanctuary orb missing');
  assert.ok(landmarks.getObjectByName('silverpeak_beacon_flame'), 'Silverpeak beacon flame missing');
  assert.ok(landmarks.getObjectByName('solhaven_crossroads_arch'), 'Solhaven crossroads arch missing');

  const veridiaRuins = TROPICAL_RUIN_LANDMARKS.filter((r) => r.id.startsWith('ruin_veridia_'));
  assert.ok(veridiaRuins.length >= 4, 'Expected Veridia ancient temple ruins');
  const greenheartRuins = TROPICAL_RUIN_LANDMARKS.filter((r) => r.id.startsWith('ruin_greenheart_'));
  assert.ok(greenheartRuins.length >= 2, 'Expected Greenheart ancient forest ruins');

  // Verify every single expansion structure asset ID is actually placed in VILLAGE_ENVIRONMENT_PROPS
  const placedAssetIds = new Set(VILLAGE_ENVIRONMENT_PROPS.map((p) => p.assetId));
  for (const reqId of [
    'castle_keep',
    'castle_gate',
    'watch_tower',
    'windmill_tall',
    'shipping_port',
    'wooden_fortress',
    'wooden_monument',
    'town_hall',
    'village_market_plaza',
    'ancient_temple',
    'ancient_amphitheater',
    'ancient_fountain',
    'ruins_archway',
    'ruins_statue',
    'ancient_shrine',
    'crypt_sanctuary',
    'graveyard_altar',
    'gold_ore_vein',
  ] as const) {
    assert.ok(placedAssetIds.has(reqId), `Expansion structure ${reqId} must be placed in VILLAGE_ENVIRONMENT_PROPS`);
  }

  // Verify Greenheart chunk (-8, 0) produces deterministic ancient forest vegetation with clover/fern understory
  const world = WorldSimulationFactory.createNewWorld();
  const chunkA = generateChunkVegetationPlacements(
    -8,
    0,
    VEG_CHUNK_SIZE,
    64,
    world.roads,
    world.buildings,
    world.regions
  );
  const chunkB = generateChunkVegetationPlacements(
    -8,
    0,
    VEG_CHUNK_SIZE,
    64,
    world.roads,
    world.buildings,
    world.regions
  );
  assert.deepEqual(chunkA, chunkB);
  assert.ok(chunkA.length > 5, 'Expected lush vegetation in Greenheart ancient forest chunk');
  assert.ok(
    chunkA.some(
      (item) =>
        item.assetId === 'fern_cluster' ||
        item.assetId === 'wild_clover' ||
        item.assetId === 'undergrowth_patch'
    ),
    'Expected forest understory (fern, wild_clover, or undergrowth_patch) in Greenheart'
  );
});

test('non-destructive legacy -> v10 save migration merges frontier & mega expansion without losing player progress', () => {
  const fullWorld = WorldSimulationFactory.createNewWorld({
    ...createDefaultWorldConfig(),
    worldType: WorldType.FANTASY,
  });
  const frontierAndOuterIds = new Set([
    'reg_greenheart',
    'reg_silverpeak',
    'reg_solhaven',
    'reg_nordwatch',
    'reg_westport',
    'reg_dawnhaven',
    'reg_emberhold',
  ]);

  // Construct a legacy v8 save snapshot with only the 8 old regions, 64 eco cells, and custom player progress
  const legacySave = {
    ...fullWorld,
    regions: fullWorld.regions.filter((r) => !frontierAndOuterIds.has(r.id)),
    buildings: fullWorld.buildings.filter((b) => !frontierAndOuterIds.has(b.regionId)),
    roads: fullWorld.roads.filter(
      (r) =>
        !r.id.includes('greenheart') &&
        !r.id.includes('silverpeak') &&
        !r.id.includes('solhaven') &&
        !r.id.includes('nordwatch') &&
        !r.id.includes('westport') &&
        !r.id.includes('dawnhaven') &&
        !r.id.includes('emberhold')
    ),
    npcs: fullWorld.npcs.filter((n) => !frontierAndOuterIds.has(n.homeRegionId)),
    quests: fullWorld.quests.filter(
      (q) =>
        q.id !== 'q_visit_greenheart' &&
        q.id !== 'q_visit_silverpeak' &&
        q.id !== 'q_visit_solhaven' &&
        q.id !== 'q_visit_nordwatch' &&
        q.id !== 'q_visit_westport' &&
        q.id !== 'q_visit_dawnhaven' &&
        q.id !== 'q_visit_emberhold'
    ),
    lifeSim: fullWorld.lifeSim
      ? { ...fullWorld.lifeSim, cells: fullWorld.lifeSim.cells.slice(0, 64) }
      : undefined,
    player: {
      ...fullWorld.player,
      x: 24,
      z: -10,
      coins: 777,
      xp: 350,
    },
  };

  assert.equal(legacySave.regions.length, 8);
  assert.equal(legacySave.lifeSim?.cells.length, 64);

  const migrated = SaveRepository.migrateState(legacySave);
  assert.equal(migrated.regions.length, 15, 'Migration must append all 7 frontier & mega-expansion regions');
  assert.equal(migrated.player.coins, 777, 'Player coins must be preserved untouched');
  assert.equal(migrated.player.xp, 350, 'Player XP must be preserved untouched');
  assert.equal(migrated.player.x, 24, 'Player X position must be preserved');
  assert.equal(migrated.player.z, -10, 'Player Z position must be preserved');
  assert.ok(
    migrated.npcs.some((n) => n.homeRegionId === 'reg_greenheart'),
    'Migration must populate Greenheart NPCs'
  );
  assert.ok(
    migrated.npcs.some((n) => n.homeRegionId === 'reg_silverpeak'),
    'Migration must populate Silverpeak NPCs'
  );
  assert.ok(
    migrated.npcs.some((n) => n.homeRegionId === 'reg_solhaven'),
    'Migration must populate Solhaven NPCs'
  );
  assert.equal(
    migrated.lifeSim?.cells.length,
    ECO_GRID_COLS * ECO_GRID_ROWS,
    'Migration must expand eco grid from 64 to 144 cells'
  );
});
