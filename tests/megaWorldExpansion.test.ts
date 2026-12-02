import assert from 'node:assert/strict';
import test from 'node:test';
import { performance } from 'node:perf_hooks';
import { SaveRepository } from '../src/data/saveRepository';
import { isEnterableBuilding, getInteriorArchetype } from '../src/engine/buildingInteriorSystem';
import { MIN_REAL_BUILDINGS_PER_REGION } from '../src/engine/cityUrbanGenerator';
import { EcologyEngine } from '../src/engine/ecologyEngine';
import { EconomyEngine } from '../src/engine/economyEngine';
import { NavigationEngine } from '../src/engine/navigationEngine';
import { NpcLifeSimulator } from '../src/engine/npcLifeSimulator';
import { TerrainBiome, TerrainEngine } from '../src/engine/terrainEngine';
import { WorldSimulationFactory } from '../src/engine/worldSimulationFactory';
import { buildBuildingGroup, buildLandmarksGroup, buildRoadOrBridgeGroup } from '../src/gl/worldBuilders';
import {
  VillagePolicy,
  WorldType,
  createDefaultWorldConfig,
} from '../src/model/blueprintModels';
import {
  BUILDING_TYPE_META,
  BuildingType,
  DECORATIVE_OR_PROP_BUILDING_TYPES,
  Season,
  WeatherType,
  isRealPhysicalBuilding,
} from '../src/model/worldModels';

const PREVIOUS_WORLD_MIN = -240;
const PREVIOUS_WORLD_MAX = 240;

test('Mega Expansion 1 — World area is genuinely expanded >= 5x with distinct outer geography & biomes', () => {
  const oldSpan = PREVIOUS_WORLD_MAX - PREVIOUS_WORLD_MIN;
  const oldArea = oldSpan * oldSpan; // 230,400 m²
  const newSpan = TerrainEngine.WORLD_MAX - TerrainEngine.WORLD_MIN;
  const newArea = newSpan * newSpan; // 1,166,400 m²
  const ratio = newArea / oldArea;

  assert.equal(oldArea, 230400);
  assert.equal(newSpan, 1080);
  assert.equal(newArea, 1166400);
  assert.ok(ratio >= 5.0, `Expected >= 5.0x world area expansion, got ${ratio.toFixed(4)}x`);

  // Distinct outer-continent realms exist far beyond old [-240, 240] bounds
  const fantasyWorld = WorldSimulationFactory.createNewWorld({
    ...createDefaultWorldConfig(),
    worldType: WorldType.FANTASY,
  });
  const realisticWorld = WorldSimulationFactory.createNewWorld({
    ...createDefaultWorldConfig(),
    worldType: WorldType.REALISTIC,
  });
  assert.equal(fantasyWorld.regions.length, 15);
  assert.equal(realisticWorld.regions.length, 14);

  const outerRegions = fantasyWorld.regions.filter(
    (r) => Math.abs(r.centerX) > 250 || Math.abs(r.centerZ) > 250
  );
  assert.equal(outerRegions.length, 4, 'Expected 4 outer-continent cities beyond old [-240, 240] bounds');

  // Verify outer biomes & water bodies (Northern Mirror Lake, Western Emerald Lake, Dawnhaven River)
  const nordBiome = TerrainEngine.getBiome(0, -360);
  assert.ok(
    nordBiome === TerrainBiome.MOUNTAIN || nordBiome === TerrainBiome.HIGHLAND,
    `Nordwatch should be alpine MOUNTAIN/HIGHLAND, got ${nordBiome}`
  );
  assert.equal(
    TerrainEngine.getBiome(-365, 195),
    TerrainBiome.BEACH,
    'Westport coastal trade port should sit in BEACH biome'
  );
  assert.equal(
    TerrainEngine.getBiome(355, 220),
    TerrainBiome.VALLEY,
    'Dawnhaven should sit in fertile VALLEY biome'
  );
  const emberBiome = TerrainEngine.getBiome(370, -250);
  assert.ok(
    emberBiome === TerrainBiome.HIGHLAND || emberBiome === TerrainBiome.MOUNTAIN,
    `Emberhold should sit in HIGHLAND/MOUNTAIN biome, got ${emberBiome}`
  );

  // Verify new lakes & river actually carve water below WATER_LEVEL
  assert.ok(
    TerrainEngine.getHeight(-90, -310) < TerrainEngine.WATER_LEVEL,
    'Northern Mirror Lake must have genuine water below WATER_LEVEL'
  );
  assert.ok(
    TerrainEngine.getHeight(-345, -135) < TerrainEngine.WATER_LEVEL,
    'Western Emerald Lake must have genuine water below WATER_LEVEL'
  );
});

test('Mega Expansion 2 — EVERY single region has >= 100 real physical non-overlapping buildings with full urban diversity', () => {
  const t0 = performance.now();
  const world = WorldSimulationFactory.createNewWorld({
    ...createDefaultWorldConfig(),
    worldType: WorldType.FANTASY,
  });
  const createMs = performance.now() - t0;

  assert.equal(world.regions.length, 15);

  const requiredCategories: Array<{ label: string; types: BuildingType[] }> = [
    { label: 'Residential', types: [BuildingType.TOWNHOUSE, BuildingType.STARTER_HOUSE, BuildingType.PLAYER_CABIN] },
    { label: 'Shops & Markets', types: [BuildingType.SHOP, BuildingType.MARKET] },
    { label: 'Restaurants, Inns & Bakeries', types: [BuildingType.TAVERN, BuildingType.INN, BuildingType.BAKERY] },
    { label: 'Government Office', types: [BuildingType.TOWN_HALL] },
    { label: 'School / Public Facility', types: [BuildingType.SCHOOL, BuildingType.CLINIC, BuildingType.GUARDHOUSE] },
    { label: 'Place of Worship', types: [BuildingType.TEMPLE] },
    { label: 'Industrial / Warehouse / Mill / Forge', types: [BuildingType.WAREHOUSE, BuildingType.MILL, BuildingType.FORGE, BuildingType.WORKSHOP, BuildingType.GRANARY] },
    { label: 'Civic / Community Hall', types: [BuildingType.CIVIC_HALL] },
  ];

  let totalRealBuildings = 0;
  let totalDecorative = 0;
  const perRegionSummary: string[] = [];

  for (const reg of world.regions) {
    const regAll = world.buildings.filter((b) => b.regionId === reg.id);
    const regReal = regAll.filter((b) => isRealPhysicalBuilding(b.type));
    const regDeco = regAll.filter((b) => DECORATIVE_OR_PROP_BUILDING_TYPES.has(b.type));

    totalRealBuildings += regReal.length;
    totalDecorative += regDeco.length;

    perRegionSummary.push(
      `  - ${reg.name} (${reg.id}): ${regReal.length} real physical buildings (+${regDeco.length} utility props)`
    );

    assert.ok(
      regReal.length >= MIN_REAL_BUILDINGS_PER_REGION,
      `Region ${reg.name} (${reg.id}) has only ${regReal.length} real physical buildings (minimum required: ${MIN_REAL_BUILDINGS_PER_REGION})`
    );

    // Every mandatory urban functional category must exist inside every region
    const presentTypes = new Set(regReal.map((b) => b.type));
    for (const cat of requiredCategories) {
      assert.ok(
        cat.types.some((t) => presentTypes.has(t)),
        `Region ${reg.name} is missing mandatory category: ${cat.label}`
      );
    }
  }

  // Zero overlaps across ALL structural buildings in the entire 5x world (spatial hash accelerated)
  const structural = world.buildings.filter((b) => b.type !== BuildingType.LANTERN_POST);
  let overlapViolations = 0;
  for (const a of structural) {
    const ma = BUILDING_TYPE_META[a.type];
    const nearby = TerrainEngine.queryNearbyBuildings(a.x, a.z, 12, structural);
    for (const b of nearby) {
      if (b.id <= a.id) continue;
      const mb = BUILDING_TYPE_META[b.type];
      const dx = Math.abs(a.x - b.x);
      const dz = Math.abs(a.z - b.z);
      const minX = (ma.width + mb.width) * 0.5;
      const minZ = (ma.depth + mb.depth) * 0.5;
      if (dx < minX && dz < minZ) {
        overlapViolations++;
      }
    }
    if (a.type !== BuildingType.DOCK) {
      const h = TerrainEngine.getHeight(a.x, a.z);
      assert.ok(
        h > TerrainEngine.WATER_LEVEL + 0.25,
        `Building ${a.id} (${a.name}) stands on water/shore (h=${h.toFixed(2)})`
      );
    }
    assert.ok(
      a.x > TerrainEngine.WORLD_MIN + 2 &&
        a.x < TerrainEngine.WORLD_MAX - 2 &&
        a.z > TerrainEngine.WORLD_MIN + 2 &&
        a.z < TerrainEngine.WORLD_MAX - 2,
      `Building ${a.id} out of world bounds (${a.x}, ${a.z})`
    );
  }
  assert.equal(overlapViolations, 0, `Detected ${overlapViolations} overlapping building pairs`);

  console.log(`\n[MEGA WORLD AUDIT] World creation: ${createMs.toFixed(1)} ms | Total real buildings: ${totalRealBuildings} (+${totalDecorative} utility props) | Total roads: ${world.roads.length}`);
  console.log(perRegionSummary.join('\n'));
});

test('Mega Expansion 3 — All 28 BuildingTypes render valid 3D meshes, interiors, urban sidewalks & outer landmarks', () => {
  const allTypes = Object.values(BuildingType);
  assert.equal(allTypes.length, 28);

  const newUrbanTypes: BuildingType[] = [
    BuildingType.TOWNHOUSE,
    BuildingType.SHOP,
    BuildingType.TAVERN,
    BuildingType.BAKERY,
    BuildingType.TOWN_HALL,
    BuildingType.SCHOOL,
    BuildingType.TEMPLE,
    BuildingType.WAREHOUSE,
    BuildingType.MILL,
    BuildingType.CIVIC_HALL,
  ];

  for (const type of allTypes) {
    const mockBld = {
      id: `test_bld_${type}`,
      type,
      name: BUILDING_TYPE_META[type].displayName,
      x: 10,
      z: 10,
      y: TerrainEngine.getHeight(10, 10),
      regionId: 'reg_everdale',
      rotationDeg: 90,
      condition: 100,
      needsRepair: false,
      isRepaired: true,
      level: 1,
      ownerNpcIds: [],
      isPlayerBuilt: false,
      builtByArchitect: false,
      hasInterior: true,
      furniture: [],
    };
    const dayGroup = buildBuildingGroup(mockBld, false, false, true);
    const nightGroup = buildBuildingGroup(mockBld, true, true, true);
    assert.ok(dayGroup.children.length >= 2, `BuildingType ${type} day group should have multi-part geometry`);
    assert.ok(nightGroup.children.length >= 2, `BuildingType ${type} night group should have multi-part geometry`);
  }

  for (const type of newUrbanTypes) {
    const stub = {
      id: `int_${type}`,
      type,
      name: BUILDING_TYPE_META[type].displayName,
      x: 0,
      z: 0,
      y: 2,
      regionId: 'reg_everdale',
      rotationDeg: 0,
      condition: 100,
      needsRepair: false,
      isRepaired: true,
      level: 1,
      ownerNpcIds: [],
      isPlayerBuilt: false,
      builtByArchitect: false,
      hasInterior: true,
      furniture: [],
    };
    assert.equal(isEnterableBuilding(stub), true, `Urban building ${type} must be enterable`);
    assert.ok(getInteriorArchetype(stub).length > 0, `Urban building ${type} must map to an interior archetype`);
  }

  // Urban avenue with sidewalks builds cleanly
  const urbanRoad = {
    id: 'urban_rd_test_ave',
    x1: -20,
    z1: 0,
    x2: 20,
    z2: 0,
    width: 3.4,
    isBridge: false,
  };
  const roadGroup = buildRoadOrBridgeGroup(urbanRoad, false, false, [urbanRoad]);
  assert.ok(roadGroup.children.length >= 3, 'Urban avenue should render carriageway + raised sidewalks/curbs');

  // Outer continent landmarks exist in landmarksGroup
  const landmarks = buildLandmarksGroup();
  assert.ok(landmarks.getObjectByName('nordwatch_beacon_flame'), 'Nordwatch beacon missing');
  assert.ok(landmarks.getObjectByName('westport_lighthouse_orb'), 'Westport lighthouse orb missing');
  assert.ok(landmarks.getObjectByName('dawnhaven_sun_arch'), 'Dawnhaven sun arch missing');
  assert.ok(landmarks.getObjectByName('emberhold_forge_brazier'), 'Emberhold forge brazier missing');
});

test('Mega Expansion 4 — Continental navigation, outer economy, v10 save size & 200-tick CPU/RAM performance benchmark', () => {
  const world = WorldSimulationFactory.createNewWorld({
    ...createDefaultWorldConfig(),
    worldType: WorldType.FANTASY,
  });

  // 1. Inter-region continental navigation reaches all 4 new outer metropolises
  NavigationEngine.resetMetrics();
  const megaRoutes: Array<[string, number, number, number, number]> = [
    ['Aetherion -> Nordwatch', 2, -138, 0, -360],
    ['Greenheart -> Westport', -178, 8, -365, 195],
    ['Sunmeadow -> Dawnhaven', 78, 72, 355, 220],
    ['Silverpeak -> Emberhold', 176, -12, 370, -250],
  ];
  for (const [label, sx, sz, gx, gz] of megaRoutes) {
    const pathPts = NavigationEngine.findPath(sx, sz, gx, gz, world.buildings, world.roads);
    assert.ok(pathPts.length >= 2, `Expected valid continental path for ${label}`);
    const last = pathPts[pathPts.length - 1];
    assert.ok(
      Math.hypot(last[0] - gx, last[1] - gz) < 18,
      `Path ${label} stopped too far from goal (${last[0].toFixed(1)}, ${last[1].toFixed(1)})`
    );
  }

  // 2. EconomyEngine processes trade with all 4 outer metropolises
  let econ = world.economy;
  for (const stop of ['Benteng Nordwatch', 'Pelabuhan Westport', 'Kota Dawnhaven', 'Pabrik Emberhold']) {
    const prevTreasury = econ.treasury;
    econ = EconomyEngine.processCaravanTrade(econ, 'Karavan Mega', stop);
    assert.ok(econ.treasury > prevTreasury, `Trade with ${stop} must grow treasury`);
  }

  // 3. Save v10 payload size & round-trip integrity (preserving NPC memory & relationships)
  const sampleNpc = world.npcs[0];
  const worldWithMem = {
    ...world,
    npcs: world.npcs.map((n, idx) =>
      idx === 0
        ? {
            ...n,
            relationships: { ...n.relationships, player: 84 },
            memoryLog: [
              ...(n.memoryLog ?? []),
              'Pemain membantu membuka jalur dagang ke Westport.',
            ],
          }
        : n
    ),
  };
  const serialized = JSON.stringify(worldWithMem);
  const saveSizeKb = Buffer.byteLength(serialized, 'utf8') / 1024;
  assert.ok(saveSizeKb < 2048, `Save JSON size (${saveSizeKb.toFixed(1)} KB) must stay well under 2 MB for browser localStorage`);

  const roundTrip = SaveRepository.migrateState(JSON.parse(serialized));
  assert.equal(roundTrip.regions.length, 15);
  assert.equal(roundTrip.buildings.length, worldWithMem.buildings.length, 'Save round-trip must not duplicate buildings');
  const restoredNpc = roundTrip.npcs.find((n) => n.id === sampleNpc.id);
  assert.equal(restoredNpc?.relationships?.player, 84);
  assert.ok(
    restoredNpc?.memoryLog?.includes('Pemain membantu membuka jalur dagang ke Westport.'),
    'NPC persistent memory must survive v10 round-trip'
  );

  // 4. 200-tick Living World simulation benchmark across all 54 NPCs + 1,500+ buildings + wildlife
  let simNpcs = world.npcs;
  let simEcon = world.economy;
  let simRegions = world.regions;
  let simWildlife = world.wildlife;

  const tickTimesMs: number[] = [];
  for (let i = 0; i < 200; i++) {
    const tStart = performance.now();
    const npcStep = NpcLifeSimulator.stepNpcs({
      npcs: simNpcs,
      buildings: world.buildings,
      roads: world.roads,
      regions: simRegions,
      economy: simEcon,
      time: { minuteOfDay: (8 * 60 + i * 3) % 1440, day: 1 + Math.floor(i / 480), year: 1, season: Season.SEMI },
      weather: WeatherType.CERAH,
      activeProject: null,
      playerX: 18,
      playerZ: 0,
      unlockedTechIds: world.unlockedTechIds,
      policy: VillagePolicy.BALANCED_CHARTER,
      dtSeconds: 0.25,
      gameMinutesElapsed: 3,
      dayRolledOver: false,
      skipDemographics: true,
    });
    simNpcs = npcStep.npcs;
    simEcon = npcStep.economy;
    simRegions = npcStep.regions;
    simWildlife = EcologyEngine.stepWildlife(
      simWildlife,
      world.buildings,
      18,
      0,
      false,
      false,
      WeatherType.CERAH,
      0.25
    );
    tickTimesMs.push(performance.now() - tStart);
  }

  tickTimesMs.sort((a, b) => a - b);
  const avgTickMs = tickTimesMs.reduce((a, b) => a + b, 0) / tickTimesMs.length;
  const p95TickMs = tickTimesMs[Math.floor(tickTimesMs.length * 0.95)];
  const heapUsedMb = process.memoryUsage().heapUsed / (1024 * 1024);

  // Spatial query throughput check
  const spStart = performance.now();
  let spHits = 0;
  for (let i = 0; i < 1000; i++) {
    spHits += TerrainEngine.queryNearbyBuildings(
      ((i * 73) % 1000) - 500,
      ((i * 131) % 1000) - 500,
      40,
      world.buildings
    ).length;
  }
  const spatial1000Ms = performance.now() - spStart;

  console.log(
    `[MEGA WORLD PERF] 200 ticks (${simNpcs.length} NPCs, ${world.buildings.length} buildings, ${simWildlife.length} wildlife): avg=${avgTickMs.toFixed(2)} ms/tick, p95=${p95TickMs.toFixed(2)} ms/tick | 1000 spatial queries=${spatial1000Ms.toFixed(2)} ms (${spHits} hits) | Heap=${heapUsedMb.toFixed(1)} MB | Save JSON=${saveSizeKb.toFixed(1)} KB`
  );

  assert.ok(avgTickMs < 25, `Average simulation tick (${avgTickMs.toFixed(2)} ms) exceeded 25 ms budget`);
  assert.ok(heapUsedMb < 512, `Node heap usage (${heapUsedMb.toFixed(1)} MB) exceeded 512 MB safety ceiling`);

  // Verify zero NPCs ended up trapped inside buildings or out of bounds
  for (const npc of simNpcs) {
    assert.ok(Number.isFinite(npc.x) && Number.isFinite(npc.z));
    assert.ok(Math.abs(npc.x) <= TerrainEngine.WORLD_HALF_EXTENT);
    assert.ok(Math.abs(npc.z) <= TerrainEngine.WORLD_HALF_EXTENT);
    const nearby = TerrainEngine.queryNearbyBuildings(npc.x, npc.z, 10, world.buildings);
    const trapped = nearby.find((b) => TerrainEngine.isPointInsideBuilding(npc.x, npc.z, b, 0.05));
    assert.equal(trapped, undefined, `NPC ${npc.name} trapped inside ${trapped?.name} after 200 ticks`);
  }
});
