import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveRepository } from '../src/data/saveRepository';
import { AnimalLifeEngine } from '../src/engine/AnimalLifeEngine';
import { DiseaseEngine, createDiseaseInstance } from '../src/engine/DiseaseEngine';
import { EcosystemEngine } from '../src/engine/EcosystemEngine';
import { FoodWebEngine } from '../src/engine/FoodWebEngine';
import { HumanLifeEngine } from '../src/engine/HumanLifeEngine';
import { LifeSimulationKernel, toTotalGameMinutes } from '../src/engine/LifeSimulationKernel';
import { NaturalDisasterEngine } from '../src/engine/NaturalDisasterEngine';
import { PlantLifeEngine } from '../src/engine/PlantLifeEngine';
import { SeededRandom } from '../src/engine/prng';
import { TerrainBiome, TerrainEngine } from '../src/engine/terrainEngine';
import { WorldSimulationFactory } from '../src/engine/worldSimulationFactory';
import {
  BIO_PLANT_CHUNK_SIZE,
  computePlantVisualSpec,
  shouldRenderBioPlantInChunk,
} from '../src/gl/world3DRenderer';
import {
  WILDLIFE_KIND_META,
  WildlifeEntity,
  WildlifeKind,
} from '../src/model/blueprintModels';
import {
  AnimalLifecycleStage,
  DisasterType,
  DiseaseId,
  DiseaseStage,
  HumanLifecycleStage,
  PlantEntity,
  PlantLifecycleStage,
  PlantSpeciesId,
  TransmissionMethod,
} from '../src/model/lifeModels';
import { LifeStage, Season, WeatherType } from '../src/model/worldModels';

function installMemoryLocalStorage(options?: { failOnKeyPrefix?: string }) {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (options?.failOnKeyPrefix && key.startsWith(options.failOnKeyPrefix)) {
        throw new Error('QuotaExceededError: Storage quota reached');
      }
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (idx: number) => Array.from(store.keys())[idx] ?? null,
    get length() {
      return store.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return store;
}

function makeAnimal(
  id: string,
  kind: WildlifeKind,
  x: number,
  z: number,
  overrides: Partial<WildlifeEntity> = {}
): WildlifeEntity {
  const y = TerrainEngine.getHeight(x, z);
  return {
    id,
    kind,
    category: WILDLIFE_KIND_META[kind].category,
    x,
    z,
    y,
    targetX: x,
    targetZ: z,
    facingDeg: 0,
    health: 100,
    maxHealth: 100,
    stamina: 100,
    habitat: TerrainBiome.VALLEY,
    herdId: null,
    ownerId: null,
    behaviorState: 'WANDER',
    animState: 'IDLE',
    stateTimer: 2,
    ageDays: 50,
    lifecycleStage: AnimalLifecycleStage.ADULT,
    hunger: 80,
    thirst: 80,
    sex: 'F',
    isPregnant: false,
    gestationDaysRemaining: 0,
    reproductionCooldownDays: 0,
    deadDays: 0,
    territoryX: x,
    territoryZ: z,
    parentId: null,
    diseaseState: null,
    causeOfDeath: null,
    ...overrides,
  };
}

function makePlant(
  id: string,
  speciesId: PlantSpeciesId,
  x: number,
  z: number,
  overrides: Partial<PlantEntity> = {}
): PlantEntity {
  return {
    id,
    speciesId,
    x,
    z,
    cellKey: EcosystemEngine.getCellKey(x, z),
    stage: PlantLifecycleStage.MATURE,
    ageDays: 25,
    maturityProgress: 1,
    health: 95,
    hydration: 0.75,
    nutrients: 0.75,
    pollinationLevel: 0.5,
    fruitYield: 2,
    seedBank: 1,
    biomass: 30,
    herbivoreDamage: 0,
    decomposedProgress: 0,
    diseaseState: null,
    linkedNodeId: null,
    scale: 1,
    generation: 1,
    ...overrides,
  };
}

// ============================================================================
// PRIORITY 1: ANIMAL LIFECYCLE & PREDATION RECONCILIATION
// ============================================================================

test('P1. Predation reconciles [deer, wolf] and [wolf, deer] orders cleanly without duplicate IDs or same-tick offspring', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const baseCells = world.lifeSim!.cells.map((c) => ({
    ...c,
    soilMoisture: 0.7,
    waterAvailability: 0.8,
  }));

  for (const order of ['DEER_FIRST', 'WOLF_FIRST'] as const) {
    // Pregnant deer due to give birth this tick + hungry wolf nearby
    const deer = makeAnimal('prey_deer_1', WildlifeKind.DEER, 12, 6, {
      sex: 'F',
      isPregnant: true,
      gestationDaysRemaining: 0.1,
      hunger: 80,
      thirst: 85,
    });
    const wolf = makeAnimal('pred_wolf_1', WildlifeKind.WOLF, 14, 7, {
      sex: 'M',
      hunger: 35,
      thirst: 85,
    });

    const inputWildlife = order === 'DEER_FIRST' ? [deer, wolf] : [wolf, deer];

    const res = AnimalLifeEngine.stepAnimals({
      wildlife: inputWildlife,
      cells: baseCells,
      plants: world.lifeSim!.plants,
      grassPatches: world.lifeSim!.grassPatches,
      season: Season.SEMI,
      insectCount: 2400,
      deltaDays: 1.0,
      rng: new SeededRandom(1),
    });

    const ids = res.wildlife.map((w) => w.id);
    assert.equal(new Set(ids).size, ids.length, `${order}: duplicate animal IDs found`);

    const outDeer = res.wildlife.find((w) => w.id === 'prey_deer_1');
    assert.ok(outDeer, `${order}: killed deer should transition to DEAD carcass`);
    assert.equal(outDeer.health, 0, `${order}: killed deer must have 0 health`);
    assert.equal(outDeer.lifecycleStage, AnimalLifecycleStage.DEAD, `${order}: must be DEAD`);
    assert.equal(outDeer.isPregnant, false, `${order}: dead deer cannot remain pregnant`);
    assert.ok(
      outDeer.causeOfDeath && outDeer.causeOfDeath.includes('Dimangsa'),
      `${order}: expected predator causeOfDeath, got ${outDeer.causeOfDeath}`
    );
    assert.equal(res.deaths, 1, `${order}: death count must be exactly 1`);
    assert.equal(res.births, 0, `${order}: killed prey must not produce same-tick offspring`);

    // FoodWeb count must ignore DEAD carcasses (lowering foodWebHealth compared to live herbivore),
    // and next step must advance DEAD -> DECOMPOSING & deposit organic matter
    const webDead = FoodWebEngine.stepFoodWeb({
      microPopulations: FoodWebEngine.createInitialMicroPopulations(),
      plants: world.lifeSim!.plants,
      wildlife: res.wildlife,
      cells: res.cells,
      deltaDays: 0.5,
    });
    const webLive = FoodWebEngine.stepFoodWeb({
      microPopulations: FoodWebEngine.createInitialMicroPopulations(),
      plants: world.lifeSim!.plants,
      wildlife: [
        makeAnimal('live_deer_ref', WildlifeKind.DEER, 12, 6),
        makeAnimal('live_wolf_ref', WildlifeKind.WOLF, 14, 7),
      ],
      cells: res.cells,
      deltaDays: 0.5,
    });
    assert.ok(
      webDead.foodWebHealth < webLive.foodWebHealth,
      `${order}: FoodWeb must not count dead deer as live herbivore`
    );

    const step2 = AnimalLifeEngine.stepAnimals({
      wildlife: res.wildlife,
      cells: res.cells,
      plants: res.plants,
      grassPatches: res.grassPatches,
      season: Season.SEMI,
      insectCount: webDead.microPopulations.insects,
      deltaDays: 0.6,
      rng: new SeededRandom(8),
    });
    const decomposingDeer = step2.wildlife.find((w) => w.id === 'prey_deer_1');
    assert.ok(decomposingDeer);
    assert.equal(decomposingDeer.lifecycleStage, AnimalLifecycleStage.DECOMPOSING);
    assert.equal(step2.deaths, 0, 'dead carcass must not be counted as a second death');

    const deerCell = EcosystemEngine.getCellKey(12, 6);
    const prevOrg = res.cells.find((c) => c.key === deerCell)!.organicMatter;
    const nextOrg = step2.cells.find((c) => c.key === deerCell)!.organicMatter;
    assert.ok(nextOrg > prevOrg, 'decomposing carcass should return organicMatter to soil cell');
  }
});

test('P1b. Deduplicates duplicate wildlife IDs cleanly on stepAnimals input', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const a1 = makeAnimal('dup_fox', WildlifeKind.FOX, 10, 10);
  const a2 = makeAnimal('dup_fox', WildlifeKind.FOX, 12, 10);
  const res = AnimalLifeEngine.stepAnimals({
    wildlife: [a1, a2],
    cells: world.lifeSim!.cells,
    plants: world.lifeSim!.plants,
    grassPatches: world.lifeSim!.grassPatches,
    season: Season.SEMI,
    insectCount: 2400,
    deltaDays: 0.25,
    rng: new SeededRandom(55),
  });
  const matching = res.wildlife.filter((w) => w.id === 'dup_fox');
  assert.equal(matching.length, 1);
});

// ============================================================================
// PRIORITY 2: OFFLINE ECONOMY SIMULATION
// ============================================================================

test('P2. Offline catch-up applies incremental hourly deltas and preserves architect/crop changes without cumulative overwrite', () => {
  const base = WorldSimulationFactory.createNewWorld();
  const startWood = base.economy.woodSupply;
  const startStone = base.economy.stoneSupply;
  const startTreasury = base.economy.treasury;

  // Give high materials + depleted building condition so AI Architect actively spends wood/stone during catch-up
  const architectBusyWorld = {
    ...base,
    economy: {
      ...base.economy,
      woodSupply: startWood + 80,
      stoneSupply: startStone + 80,
      treasury: startTreasury + 120,
    },
    buildings: base.buildings.map((b, idx) =>
      idx === 0 ? { ...b, condition: 35, needsRepair: true, isRepaired: false } : b
    ),
  };

  const hours = 6;
  const catchup = SaveRepository.runBoundedOfflineCatchup(architectBusyWorld, hours);

  assert.equal(catchup.summary.simulatedGameHours, hours);
  assert.ok(catchup.summary.woodProduced >= hours);
  assert.ok(catchup.summary.stoneProduced >= hours);
  assert.ok(catchup.summary.foodProduced >= hours * 2);

  // Under the old bug (`startWood + totalWoodProduced`), any architect/repair deduction in earlier hours was overwritten!
  const expectedWithoutDeduction = startWood + 80 + catchup.summary.woodProduced;
  assert.ok(
    catchup.state.economy.woodSupply < expectedWithoutDeduction,
    `expected woodSupply (${catchup.state.economy.woodSupply}) to preserve repair/architect deduction below ${expectedWithoutDeduction}`
  );

  // With 0 live NPCs, worker wood/stone production must be 0 rather than applying baseline 1/hr
  const emptySettlement = {
    ...base,
    npcs: [],
  };
  const emptyCatchup = SaveRepository.runBoundedOfflineCatchup(emptySettlement, 2);
  assert.equal(emptyCatchup.summary.woodProduced, 0);
  assert.equal(emptyCatchup.summary.stoneProduced, 0);
  assert.ok(emptyCatchup.state.economy.woodSupply <= startWood);
  assert.ok(emptyCatchup.state.economy.stoneSupply <= startStone);
});

// ============================================================================
// PRIORITY 3: PLANT LIFECYCLE VISUAL INTEGRATION
// ============================================================================

test('P3. Biological plant visuals cover all 11 stages with world-locked chunks, dead differentiation, and linked node dedup', () => {
  const x = 31.5;
  const z = -17.25;

  // All 11 stages render distinctly for unlinked plants until DECOMPOSING reaches completion (>= 0.55)
  const stages = [
    PlantLifecycleStage.SEED,
    PlantLifecycleStage.GERMINATING,
    PlantLifecycleStage.SEEDLING,
    PlantLifecycleStage.YOUNG,
    PlantLifecycleStage.MATURE,
    PlantLifecycleStage.FLOWERING,
    PlantLifecycleStage.FRUITING,
    PlantLifecycleStage.AGING,
    PlantLifecycleStage.WILTING,
    PlantLifecycleStage.DEAD,
    PlantLifecycleStage.DECOMPOSING,
  ];

  const specs = stages.map((stage) => {
    const pl = makePlant(`pl_${stage}`, PlantSpeciesId.CROP_WHEAT, x, z, {
      stage,
      health: stage === PlantLifecycleStage.DEAD || stage === PlantLifecycleStage.DECOMPOSING ? 0 : 90,
      decomposedProgress: stage === PlantLifecycleStage.DECOMPOSING ? 0.2 : 0,
    });
    return computePlantVisualSpec(pl, 5.0)!;
  });

  for (let i = 0; i < specs.length; i++) {
    assert.ok(specs[i], `expected visual spec for ${stages[i]}`);
    assert.equal(specs[i].x, x);
    assert.equal(specs[i].z, z);
  }

  const matureSpec = specs[stages.indexOf(PlantLifecycleStage.MATURE)];
  const floweringSpec = specs[stages.indexOf(PlantLifecycleStage.FLOWERING)];
  const fruitingSpec = specs[stages.indexOf(PlantLifecycleStage.FRUITING)];
  const wiltingSpec = specs[stages.indexOf(PlantLifecycleStage.WILTING)];
  const deadSpec = specs[stages.indexOf(PlantLifecycleStage.DEAD)];
  const decompSpec = specs[stages.indexOf(PlantLifecycleStage.DECOMPOSING)];

  assert.notEqual(floweringSpec.accentColorHex, null, 'FLOWERING must render flower accent');
  assert.notEqual(fruitingSpec.accentColorHex, null, 'FRUITING must render fruit/grain accent');
  assert.ok(wiltingSpec.scaleY < matureSpec.scaleY, 'WILTING must droop shorter than MATURE');
  assert.notEqual(wiltingSpec.primaryColorHex, matureSpec.primaryColorHex);
  assert.equal(deadSpec.isDeadOrDecomposing, true);
  assert.equal(deadSpec.form, 'DEAD_WOOD');
  assert.notEqual(deadSpec.primaryColorHex, matureSpec.primaryColorHex, 'DEAD must never look healthy green');
  assert.equal(decompSpec.form, 'HUMUS');
  assert.ok(decompSpec.opacity < 1);

  // Completed decomposition returns null and disappears
  const finishedDecomp = makePlant('pl_done', PlantSpeciesId.TREE_OAK, x, z, {
    stage: PlantLifecycleStage.DECOMPOSING,
    health: 0,
    decomposedProgress: 0.6,
  });
  assert.equal(computePlantVisualSpec(finishedDecomp, 5.0), null);
  assert.equal(shouldRenderBioPlantInChunk(finishedDecomp), false);

  // Linked resource nodes never duplicate when ResourceNode has remaining > 0,
  // yet render biological SEED/GERMINATING/DEAD/DECOMPOSING states when node.remaining <= 0
  const linkedLive = makePlant('pl_tree_1', PlantSpeciesId.TREE_OAK, x, z, {
    linkedNodeId: 'node_tree_1',
    stage: PlantLifecycleStage.MATURE,
  });
  assert.equal(shouldRenderBioPlantInChunk(linkedLive, 4), false);

  const linkedHarvested = makePlant('pl_tree_2', PlantSpeciesId.TREE_OAK, x, z, {
    linkedNodeId: 'node_tree_2',
    stage: PlantLifecycleStage.MATURE,
  });
  assert.equal(shouldRenderBioPlantInChunk(linkedHarvested, 0), false);

  const linkedDead = makePlant('pl_tree_dead', PlantSpeciesId.TREE_OAK, x, z, {
    linkedNodeId: 'node_tree_dead',
    stage: PlantLifecycleStage.DEAD,
    health: 0,
  });
  assert.equal(shouldRenderBioPlantInChunk(linkedDead, 0), true);

  // Chunk coordinates remain purely world-locked
  assert.equal(Math.floor(x / BIO_PLANT_CHUNK_SIZE), 1);
  assert.equal(Math.floor(z / BIO_PLANT_CHUNK_SIZE), -1);
});

// ============================================================================
// PRIORITY 4: SAVE & LOAD RELIABILITY
// ============================================================================

test('P4. Save/Load falls back from corrupt primary save to backup, reports corrupt/quota errors without clobbering backup', () => {
  const store = installMemoryLocalStorage();
  const world = WorldSimulationFactory.createNewWorld();
  const tagged = {
    ...world,
    worldConfig: { ...world.worldConfig, worldName: 'Backup Safe Valley' },
  };

  const firstSave = SaveRepository.saveWorld(tagged);
  assert.equal(firstSave.ok, true);
  assert.equal(SaveRepository.hasSavedWorld(), true);

  // Save a second time so backup holds a valid envelope
  const secondSave = SaveRepository.saveWorld(tagged);
  assert.equal(secondSave.ok, true);
  const validBackup = store.get('everworld_world_save_bak');
  assert.ok(validBackup, 'backup save must exist after second save');

  // Corrupt primary save JSON
  store.set('everworld_world_save', '{corrupt-json');
  assert.equal(SaveRepository.hasSavedWorld(), true, 'backup remains valid when primary is corrupt');

  const recovered = SaveRepository.loadWorldWithStatus();
  assert.equal(recovered.ok, true);
  if (recovered.ok) {
    assert.equal(recovered.recoveredFromBackup, true);
    assert.equal(recovered.state.worldConfig.worldName, 'Backup Safe Valley');
  }

  // Corrupt BOTH primary and backup -> explicit CORRUPT error
  store.set('everworld_world_save_bak', '{"schemaVersion": 7, "state": null}');
  assert.equal(SaveRepository.hasSavedWorld(), false);
  const failedLoad = SaveRepository.loadWorldWithStatus();
  assert.equal(failedLoad.ok, false);
  if (!failedLoad.ok) {
    assert.equal(failedLoad.reason, 'CORRUPT');
  }

  // Simulate QuotaExceededError on primary save write -> must return ok: false & preserve valid backup
  const quotaStore = installMemoryLocalStorage({ failOnKeyPrefix: 'everworld_world_save' });
  quotaStore.set('everworld_world_save_bak', validBackup!);
  const quotaSave = SaveRepository.saveWorld(tagged);
  assert.equal(quotaSave.ok, false);
  assert.ok(quotaSave.error && quotaSave.error.length > 0);
  assert.equal(quotaStore.get('everworld_world_save_bak'), validBackup, 'valid backup must remain intact');
});

// ============================================================================
// PRIORITY 5: SIMULATION & ENGINE CONSISTENCY
// ============================================================================

test('P5. Dead NPCs from disasters/diseases are never healed back to life, animal deaths count in kernel, dead plants yield 0, and same-clock steps do not double-age', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const victim = {
    ...world.npcs[0],
    id: 'npc_victim',
    health: 5,
    maxHealth: 100,
    detailedLifeStage: HumanLifecycleStage.YOUNG_ADULT,
  };

  // 1. Disaster lethal hit -> HumanLifeEngine must NOT heal victim back above 0
  const disasterRes = NaturalDisasterEngine.stepDisasters({
    activeDisasters: [
      {
        id: 'dis_test',
        type: DisasterType.WILDFIRE,
        centerX: victim.x,
        centerZ: victim.z,
        radius: 30,
        severity: 1.0,
        remainingDays: 2,
        affectedCellKeys: [],
        damageReport: 'Wildfire test',
      },
    ],
    cells: world.lifeSim!.cells,
    buildings: world.buildings,
    plants: [makePlant('pl_burn', PlantSpeciesId.BUSH_BERRY, victim.x, victim.z)],
    wildlife: [makeAnimal('wl_burn', WildlifeKind.DEER, victim.x, victim.z, { health: 4 })],
    npcs: [victim],
    humanImpact: world.lifeSim!.humanImpact,
    season: Season.PANAS,
    weather: WeatherType.CERAH,
    rainfallMmPerDay: 0,
    temperatureC: 38,
    windStrength: 0.9,
    deltaDays: 1.0,
    rng: new SeededRandom(99),
  });

  const burnedNpc = disasterRes.npcs.find((n) => n.id === 'npc_victim')!;
  assert.equal(burnedNpc.health, 0);
  assert.equal(burnedNpc.detailedLifeStage, HumanLifecycleStage.DECEASED);
  assert.ok(disasterRes.animalDeaths >= 1, 'disaster animal death must be reported');

  const humanStep = HumanLifeEngine.stepHumans({
    npcs: disasterRes.npcs,
    buildings: world.buildings,
    cemetery: world.lifeSim!.cemetery,
    time: world.time,
    foodSupply: 500,
    waterQualityAvg: 0.9,
    deltaDays: 0.5,
    rng: new SeededRandom(12),
  });

  assert.equal(humanStep.deaths, 1, 'deceased NPC must record burial/death once');
  const buriedVictim = humanStep.npcs.find((n) => n.id === 'npc_victim');
  assert.equal(buriedVictim, undefined, 'deceased NPC should be archived cleanly after burial');

  // 2. Lethal disease sets animal DEAD immediately & reports animalDeaths
  const sickDeer = makeAnimal('wl_sick', WildlifeKind.DEER, 10, 10, {
    health: 3,
    diseaseState: createDiseaseInstance(
      DiseaseId.HERD_ANTHRAX,
      TransmissionMethod.ENVIRONMENTAL,
      DiseaseStage.INFECTED
    ),
  });
  const diseaseRes = DiseaseEngine.stepDiseases({
    npcs: [],
    wildlife: [sickDeer],
    plants: [],
    cells: world.lifeSim!.cells,
    buildings: world.buildings,
    season: Season.PANAS,
    weather: WeatherType.CERAH,
    foodSupply: 100,
    deltaDays: 1.0,
    rng: new SeededRandom(5),
  });
  assert.equal(diseaseRes.animalDeaths, 1);
  assert.equal(diseaseRes.wildlife[0].health, 0);
  assert.equal(diseaseRes.wildlife[0].lifecycleStage, AnimalLifecycleStage.DEAD);

  // 3. Dead plants stay health=0, fruitYield=0, pollinationLevel=0
  const deadPlant = makePlant('pl_dead_crop', PlantSpeciesId.CROP_WHEAT, 8, 8, {
    stage: PlantLifecycleStage.DEAD,
    health: 0,
    fruitYield: 4,
    pollinationLevel: 0.9,
  });
  const plantStep = PlantLifeEngine.stepPlants({
    plants: [deadPlant],
    grassPatches: world.lifeSim!.grassPatches,
    cells: world.lifeSim!.cells,
    resourceNodes: world.resourceNodes,
    season: Season.SEMI,
    pollinatorCount: 800,
    deltaDays: 0.5,
    rng: new SeededRandom(14),
  });
  const afterDead = plantStep.plants.find((p) => p.id === 'pl_dead_crop')!;
  assert.equal(afterDead.health, 0);
  assert.equal(afterDead.fruitYield, 0);
  assert.equal(afterDead.pollinationLevel, 0);

  // 4. Same-clock step produces 0 ticks (prevents pause or duplicate-step aging)
  const sameClock = LifeSimulationKernel.step(world, toTotalGameMinutes(world.time));
  assert.equal(sameClock.ticksProcessed, 0);
  assert.equal(sameClock.state.lifeSim!.tickCount, world.lifeSim!.tickCount);

  // 5. Kernel aggregates disease/disaster animal deaths into totalAnimalDeaths
  const sickWorld = {
    ...world,
    wildlife: [sickDeer],
    npcs: world.npcs.slice(0, 2).map((n) => ({
      ...n,
      lifeStage: LifeStage.ADULT,
    })),
  };
  const nextMinutes = toTotalGameMinutes(sickWorld.time) + 720;
  const kernelAfter = LifeSimulationKernel.step(sickWorld, nextMinutes, {
    fixedStepMinutes: 720,
    forceFlush: true,
  });
  assert.ok(kernelAfter.state.lifeSim!.totalAnimalDeaths >= 1);
});
