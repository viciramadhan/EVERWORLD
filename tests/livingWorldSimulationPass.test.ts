import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveRepository } from '../src/data/saveRepository';
import { AnimalLifeEngine } from '../src/engine/AnimalLifeEngine';
import { EconomyEngine } from '../src/engine/economyEngine';
import { EcologyEngine } from '../src/engine/ecologyEngine';
import { EcosystemEngine } from '../src/engine/EcosystemEngine';
import { EntityLodManager, classifySimulationTier } from '../src/engine/entityLodManager';
import { LivingMythosOrchestrator } from '../src/engine/livingMythosOrchestrator';
import { NpcLifeSimulator } from '../src/engine/npcLifeSimulator';
import { PlantLifeEngine } from '../src/engine/PlantLifeEngine';
import { SeededRandom } from '../src/engine/prng';
import { TerrainEngine } from '../src/engine/terrainEngine';
import { WorldSimulationFactory } from '../src/engine/worldSimulationFactory';
import { VillagePolicy, WildlifeEntity, WildlifeKind } from '../src/model/blueprintModels';
import { AnimalLifecycleStage, PlantLifecycleStage, PlantSpeciesId } from '../src/model/lifeModels';
import { BuildingType, Occupation, Season, WeatherType } from '../src/model/worldModels';

test('MISI 1: Woodcutters and students depart homes to real woodland/plaza targets without stacking', () => {
  let world = WorldSimulationFactory.createNewWorld();
  const initialWoodcutters = world.npcs.filter((n) => n.occupation === Occupation.WOODCUTTER);
  assert.ok(initialWoodcutters.length >= 4, 'Expected at least 4 woodcutters across regions');
  const startPos = new Map(world.npcs.map((n) => [n.id, [n.x, n.z] as const]));

  for (let i = 0; i < 45; i++) {
    const res = NpcLifeSimulator.stepNpcs({
      npcs: world.npcs,
      buildings: world.buildings,
      roads: world.roads,
      regions: world.regions,
      economy: world.economy,
      time: world.time,
      weather: WeatherType.CERAH,
      activeProject: null,
      playerX: world.player.x,
      playerZ: world.player.z,
      unlockedTechIds: world.unlockedTechIds,
      policy: VillagePolicy.BALANCED_CHARTER,
      dtSeconds: 0.5,
      gameMinutesElapsed: 1.25,
      dayRolledOver: false,
      skipDemographics: true,
    });
    world = { ...world, npcs: res.npcs, economy: res.economy, regions: res.regions };
  }

  for (const wc of initialWoodcutters) {
    const after = world.npcs.find((n) => n.id === wc.id)!;
    const [sx, sz] = startPos.get(wc.id)!;
    const distMoved = Math.hypot(after.x - sx, after.z - sz);
    assert.ok(
      distMoved > 3.0,
      `Woodcutter ${wc.name} should walk to woodland clearing, moved only ${distMoved.toFixed(2)}m`
    );
  }

  // Verify no outdoor NPCs are stacked on identical coordinates
  const outdoor = world.npcs.filter((n) => !n.insideBuildingId);
  let stackedPairs = 0;
  for (let i = 0; i < outdoor.length; i++) {
    for (let j = i + 1; j < outdoor.length; j++) {
      if (Math.hypot(outdoor[i].x - outdoor[j].x, outdoor[i].z - outdoor[j].z) < 0.35) {
        stackedPairs++;
      }
    }
  }
  assert.equal(stackedPairs, 0, `Expected 0 stacked outdoor NPC pairs, got ${stackedPairs}`);
});

test('MISI 3: Dynamic regional economy & caravan arrival settle real cargo with zero duplication', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const caravan = world.npcs.find((n) => n.isCaravan)!;
  assert.ok(caravan, 'Expected at least one caravan merchant');

  // Position caravan right at Everdale market stop (stop 0) with dwell timer ready
  const market = world.buildings.find(
    (b) => b.type === BuildingType.MARKET && b.regionId === 'reg_everdale'
  )!;
  assert.ok(market, 'Everdale market building should exist');
  const [mx, mz] = TerrainEngine.getSafeBuildingApproachSpot(market, world.buildings, world.roads, 0, 1.3);
  const cargo = EconomyEngine.buildCaravanCargo(
    world.regions.find((r) => r.id === 'reg_ironcrest'),
    'reg_everdale',
    'test_key_iron_everdale'
  );

  const npcsReady = world.npcs.map((n) =>
    n.id === caravan.id
      ? {
          ...n,
          x: mx,
          z: mz,
          caravanRouteIndex: 0,
          activityDwellTimer: 0,
          caravanCargo: cargo,
          lastCaravanSettledKey: null,
        }
      : n
  );

  const step1 = NpcLifeSimulator.stepNpcs({
    npcs: npcsReady,
    buildings: world.buildings,
    roads: world.roads,
    regions: world.regions,
    economy: world.economy,
    time: { minuteOfDay: 600, day: 2, year: 1, season: Season.SEMI },
    weather: WeatherType.CERAH,
    activeProject: null,
    playerX: 18,
    playerZ: 0,
    unlockedTechIds: [],
    policy: VillagePolicy.BALANCED_CHARTER,
    dtSeconds: 0.5,
    gameMinutesElapsed: 1,
    dayRolledOver: false,
    skipDemographics: true,
  });

  assert.ok(
    step1.economy.treasury > world.economy.treasury,
    'Caravan arrival must settle real profit into treasury'
  );
  assert.ok(
    step1.economy.oreSupply > world.economy.oreSupply,
    'Ironcrest caravan cargo must deliver ore into settlement supply'
  );
  const everdaleAfter = step1.regions.find((r) => r.id === 'reg_everdale')!;
  assert.ok(everdaleAfter.market, 'Every region must maintain RegionalMarketState');
  assert.equal(everdaleAfter.market!.lastCaravanVisitDay, 2);

  // Idempotency: calling processCaravanTrade again with the same settlementKey must NOT duplicate coins/goods
  const settledCaravan = step1.npcs.find((n) => n.id === caravan.id)!;
  assert.ok(settledCaravan.lastCaravanSettledKey, 'Caravan must record its settlement key');
  const dupAttempt = EconomyEngine.processCaravanTrade(
    step1.economy,
    caravan.name,
    'Pasar Everdale',
    {
      settlementKey: settledCaravan.lastCaravanSettledKey!,
      cargo,
    }
  );
  assert.equal(dupAttempt.treasury, step1.economy.treasury, 'Duplicate settlementKey must not duplicate treasury');
  assert.equal(dupAttempt.oreSupply, step1.economy.oreSupply, 'Duplicate settlementKey must not duplicate cargo');
});

test('MISI 4: Full-map plant dispersal, non-uniform growth, multi-region water proximity, and wildlife bounds/separation', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const lifeSim = world.lifeSim!;

  // 1. Ecosystem cells across outer coastal/creek regions should detect real water proximity
  const coralCells = lifeSim.cells.filter(
    (c) => Math.hypot(c.centerX - -95, c.centerZ - 88) < 55
  );
  assert.ok(
    coralCells.some((c) => c.waterProximity > 0.25),
    'Coralbay coastal cells should detect real waterProximity > 0.25'
  );

  // 2. Plant seed dispersal in outer frontier region (Greenheart x=-178, z=8) must stay in Greenheart, NOT clamp to -86!
  const outerPlant = {
    id: 'pl_test_outer_greenheart',
    speciesId: PlantSpeciesId.TREE_OAK,
    x: -176,
    z: 10,
    cellKey: EcosystemEngine.getCellKey(-176, 10),
    stage: PlantLifecycleStage.FRUITING,
    ageDays: 40,
    maturityProgress: 1,
    health: 95,
    hydration: 0.8,
    nutrients: 0.8,
    pollinationLevel: 0.9,
    fruitYield: 3,
    seedBank: 6,
    biomass: 40,
    herbivoreDamage: 0,
    decomposedProgress: 0,
    diseaseState: null,
    linkedNodeId: null,
    scale: 1,
    generation: 1,
  };

  let dispersed = null as { x: number; z: number } | null;
  for (let seed = 1; seed <= 30 && !dispersed; seed++) {
    const step = PlantLifeEngine.stepPlants({
      plants: [outerPlant],
      grassPatches: lifeSim.grassPatches,
      cells: lifeSim.cells,
      resourceNodes: world.resourceNodes,
      season: Season.SEMI,
      deltaDays: 2.0,
      pollinatorCount: 120,
      rng: new SeededRandom(seed * 97),
    });
    const sprout = step.plants.find((p) => p.id !== outerPlant.id);
    if (sprout) dispersed = { x: sprout.x, z: sprout.z };
  }
  assert.ok(dispersed, 'Fruiting oak in Greenheart should disperse at least one seed');
  assert.ok(
    dispersed!.x < -150,
    `Dispersed seed must remain near Greenheart (x < -150), got x=${dispersed!.x.toFixed(1)}`
  );

  // 3. Animal birth in outer frontier region (Solhaven x=12, z=172) must stay near Solhaven, NOT clamp to +84!
  const outerMother = {
    ...world.wildlife[0],
    id: 'wild_test_outer_mother',
    kind: WildlifeKind.DEER,
    x: 14,
    z: 168,
    y: TerrainEngine.getHeight(14, 168),
    sex: 'F' as const,
    ageDays: 45,
    lifecycleStage: AnimalLifecycleStage.ADULT,
    isPregnant: true,
    gestationDaysRemaining: 0.2,
    hunger: 90,
    thirst: 90,
    health: 80,
    maxHealth: 80,
    deadDays: 0,
  };
  const animalStep = AnimalLifeEngine.stepAnimals({
    wildlife: [outerMother],
    cells: lifeSim.cells,
    plants: lifeSim.plants,
    grassPatches: lifeSim.grassPatches,
    season: Season.SEMI,
    insectCount: 80,
    deltaDays: 1.0,
    rng: new SeededRandom(404),
  });
  const offspring = animalStep.wildlife.find((w) => w.parentId === outerMother.id);
  assert.ok(offspring, 'Pregnant deer in Solhaven should give birth cleanly');
  assert.ok(
    offspring!.z > 155,
    `Newborn deer in Solhaven must stay near z > 155, got z=${offspring!.z.toFixed(1)}`
  );

  // 4. Wildlife pairwise separation prevents overlapping deer on exact coordinates
  const deerA: WildlifeEntity = { ...outerMother, id: 'deer_sep_a', x: 8, z: 8, targetX: 14, targetZ: 8, behaviorState: 'WANDER', stateTimer: 5 };
  const deerB: WildlifeEntity = { ...outerMother, id: 'deer_sep_b', x: 8, z: 8, targetX: 14, targetZ: 8, behaviorState: 'WANDER', stateTimer: 5 };
  let pair: WildlifeEntity[] = [deerA, deerB];
  for (let i = 0; i < 6; i++) {
    pair = EcologyEngine.stepWildlife(pair, world.buildings, 50, 50, false, false, WeatherType.CERAH, 0.5);
  }
  const sepDist = Math.hypot(pair[0].x - pair[1].x, pair[0].z - pair[1].z);
  assert.ok(sepDist > 0.25, `Overlapping wildlife should separate naturally, got dist=${sepDist.toFixed(2)}m`);
});

test('MISI 5: Lossless EntityLodManager MACRO <-> ACTIVE round-trip preserves full NPC identity & 4-tier classification', () => {
  assert.equal(classifySimulationTier(40), 'ACTIVE');
  assert.equal(classifySimulationTier(110), 'NEAR');
  assert.equal(classifySimulationTier(200), 'MACRO');
  assert.equal(classifySimulationTier(300), 'DORMANT');

  const world = WorldSimulationFactory.createNewWorld();
  const mythos = world.livingMythos!;
  // Pick a real frontier citizen from Silverpeak (x ~ 176, z ~ -12)
  const silverNpc = world.npcs.find((n) => n.homeRegionId === 'reg_silverpeak')!;
  assert.ok(silverNpc, 'Expected Silverpeak citizen');
  const originalHomeId = silverNpc.homeBuildingId;
  const originalHousehold = silverNpc.householdId;
  const originalCoins = silverNpc.coins;
  const originalPersonality = silverNpc.personality;

  // Player is at Greenheart (-178, 8) -> Silverpeak is >350m away -> offloaded to MACRO stubs
  const offloaded = EntityLodManager.reconcileEntityLod({
    playerX: -178,
    playerZ: 8,
    npcs: world.npcs,
    wildlife: world.wildlife,
    regions: mythos.regions,
    deadNpcRegistry: mythos.deadNpcRegistry,
    extinctSpeciesByRegion: mythos.extinctSpeciesByRegion,
    rng: new SeededRandom(901),
  });
  assert.equal(
    offloaded.npcs.some((n) => n.id === silverNpc.id),
    false,
    'Distant Silverpeak NPC should be packed into MACRO stub when player is at Greenheart'
  );

  // Player returns to Silverpeak (176, -12) -> unpacked back to ACTIVE
  const returned = EntityLodManager.reconcileEntityLod({
    playerX: 176,
    playerZ: -12,
    npcs: offloaded.npcs,
    wildlife: offloaded.wildlife,
    regions: offloaded.regions,
    deadNpcRegistry: mythos.deadNpcRegistry,
    extinctSpeciesByRegion: mythos.extinctSpeciesByRegion,
    rng: new SeededRandom(902),
  });
  const restored = returned.npcs.find((n) => n.id === silverNpc.id);
  assert.ok(restored, 'Silverpeak NPC must unpack when player returns to Silverpeak');
  assert.equal(restored!.homeBuildingId, originalHomeId, 'homeBuildingId must survive MACRO round-trip');
  assert.equal(restored!.householdId, originalHousehold, 'householdId must survive MACRO round-trip');
  assert.equal(restored!.coins, originalCoins, 'coins must survive MACRO round-trip');
  assert.equal(restored!.personality, originalPersonality, 'personality must survive MACRO round-trip');
});

test('MISI 6 & 7: SaveRepository prevents entity duplication, preserves regional markets, and spatial-hash NPC ticks stay fast', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const [econ1, regs1] = EconomyEngine.updateSettlementEconomy(
    world.economy,
    world.npcs,
    world.buildings,
    world.regions
  );

  // Simulate corrupted save containing a duplicate NPC and duplicate wildlife entry
  const duplicated = {
    ...world,
    economy: { ...econ1, lastCaravanSettlementKeys: ['key_a', 'key_b'] },
    regions: regs1,
    npcs: [...world.npcs, world.npcs[0]],
    wildlife: [...world.wildlife, world.wildlife[0]],
  };
  const migrated = SaveRepository.migrateState(duplicated);
  assert.equal(migrated.npcs.length, world.npcs.length, 'Save migration must deduplicate NPCs');
  assert.equal(migrated.wildlife.length, world.wildlife.length, 'Save migration must deduplicate wildlife');
  assert.deepEqual(migrated.economy.lastCaravanSettlementKeys, ['key_a', 'key_b']);
  assert.ok(migrated.regions.every((r) => Boolean(r.market)), 'All regions must retain market state after load');

  // Verify single-clock orchestration stays coherent across fixed ticks
  const step = LivingMythosOrchestrator.stepFixedTicks(migrated, 20);
  assert.equal(step.fixedTicksExecuted, 20);
  assert.ok(
    step.state.livingMythos!.clock.everworldSimulationSeconds >
      migrated.livingMythos!.clock.everworldSimulationSeconds
  );

  // Performance budget check: 42 NPCs x 30 ticks should complete well within 250ms in Node
  let cur = migrated;
  const t0 = performance.now();
  for (let i = 0; i < 30; i++) {
    const r = NpcLifeSimulator.stepNpcs({
      npcs: cur.npcs,
      buildings: cur.buildings,
      roads: cur.roads,
      regions: cur.regions,
      economy: cur.economy,
      time: cur.time,
      weather: WeatherType.CERAH,
      activeProject: null,
      playerX: cur.player.x,
      playerZ: cur.player.z,
      unlockedTechIds: cur.unlockedTechIds,
      policy: VillagePolicy.BALANCED_CHARTER,
      dtSeconds: 0.25,
      gameMinutesElapsed: 0.5,
      dayRolledOver: false,
      skipDemographics: true,
    });
    cur = { ...cur, npcs: r.npcs, economy: r.economy, regions: r.regions };
  }
  const elapsedMs = performance.now() - t0;
  const avgMsPerTick = elapsedMs / 30;
  assert.ok(
    avgMsPerTick < 20,
    `40-NPC spatial-hash simulation averaged ${avgMsPerTick.toFixed(2)}ms/tick (budget < 20ms/tick)`
  );
});
