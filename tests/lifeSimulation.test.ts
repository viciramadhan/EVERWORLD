import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveRepository } from '../src/data/saveRepository';
import { AnimalLifeEngine } from '../src/engine/AnimalLifeEngine';
import { BurialAndLegacyEngine } from '../src/engine/BurialAndLegacyEngine';
import { DiseaseEngine, createDiseaseInstance } from '../src/engine/DiseaseEngine';
import { EcosystemEngine } from '../src/engine/EcosystemEngine';
import { EnvironmentImpactEngine } from '../src/engine/EnvironmentImpactEngine';
import { FoodWebEngine } from '../src/engine/FoodWebEngine';
import { HumanLifeEngine } from '../src/engine/HumanLifeEngine';
import {
  LifeSimulationKernel,
  toTotalGameMinutes,
} from '../src/engine/LifeSimulationKernel';
import { NaturalDisasterEngine } from '../src/engine/NaturalDisasterEngine';
import { PlantLifeEngine } from '../src/engine/PlantLifeEngine';
import { SeededRandom } from '../src/engine/prng';
import { TerrainBiome, TerrainEngine } from '../src/engine/terrainEngine';
import { WorldSimulationFactory } from '../src/engine/worldSimulationFactory';
import { WildlifeCategory, WildlifeEntity, WildlifeKind } from '../src/model/blueprintModels';
import {
  AnimalLifecycleStage,
  DAYS_PER_HUMAN_YEAR,
  DisasterType,
  DiseaseId,
  DiseaseStage,
  GrassPatchStats,
  HumanLifecycleStage,
  PlantEntity,
  PlantLifecycleStage,
  PlantSpeciesId,
  TransmissionMethod,
} from '../src/model/lifeModels';
import {
  Building,
  BuildingType,
  EverworldUiState,
  LifeStage,
  NpcEntity,
  Occupation,
  Season,
  WeatherType,
} from '../src/model/worldModels';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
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

function makeTestAnimal(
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
    category: kind === WildlifeKind.WOLF ? WildlifeCategory.PREDATOR : WildlifeCategory.HERBIVORE,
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
    ageDays: 45,
    lifecycleStage: AnimalLifecycleStage.ADULT,
    hunger: 85,
    thirst: 85,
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

function makeTestPlant(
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
    stage: PlantLifecycleStage.SEED,
    ageDays: 0,
    maturityProgress: 0.02,
    health: 92,
    hydration: 0.72,
    nutrients: 0.72,
    pollinationLevel: 0,
    fruitYield: 0,
    seedBank: 1,
    biomass: 1,
    herbivoreDamage: 0,
    decomposedProgress: 0,
    diseaseState: null,
    linkedNodeId: null,
    scale: 1,
    generation: 1,
    ...overrides,
  };
}

test('1. Plant grows through full developmental stages under adequate moisture & fertility', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const cells = world.lifeSim!.cells.map((c) => ({
    ...c,
    soilMoisture: 0.78,
    soilFertility: 0.85,
    sunlightFactor: 0.9,
    temperatureC: 22,
  }));

  let plants: PlantEntity[] = [
    makeTestPlant('p_wheat_1', PlantSpeciesId.CROP_WHEAT, 16, 4, {
      stage: PlantLifecycleStage.SEED,
      ageDays: 0,
      maturityProgress: 0.02,
    }),
  ];
  let grassPatches = world.lifeSim!.grassPatches;
  let nodes = world.resourceNodes;
  const seenStages = new Set<PlantLifecycleStage>([plants[0].stage]);
  const rng = new SeededRandom(101);

  for (let i = 0; i < 60; i++) {
    const res = PlantLifeEngine.stepPlants({
      plants,
      grassPatches,
      cells,
      resourceNodes: nodes,
      season: Season.SEMI,
      pollinatorCount: 850,
      deltaDays: 0.5,
      rng,
    });
    plants = res.plants;
    grassPatches = res.grassPatches;
    nodes = res.resourceNodes;
    const tracked = plants.find((p) => p.id === 'p_wheat_1');
    if (tracked) seenStages.add(tracked.stage);
  }

  assert.ok(seenStages.has(PlantLifecycleStage.GERMINATING));
  assert.ok(seenStages.has(PlantLifecycleStage.SEEDLING));
  assert.ok(seenStages.has(PlantLifecycleStage.YOUNG));
  assert.ok(seenStages.has(PlantLifecycleStage.MATURE));
  assert.ok(seenStages.has(PlantLifecycleStage.FLOWERING));
  assert.ok(seenStages.has(PlantLifecycleStage.FRUITING));
});

test('2. Drought stress wilts plants when soil moisture collapses', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const dryCells = world.lifeSim!.cells.map((c) => ({
    ...c,
    soilMoisture: 0.05,
    temperatureC: 35,
  }));

  let plants: PlantEntity[] = [
    makeTestPlant('p_drought', PlantSpeciesId.CROP_WHEAT, 18, 2, {
      stage: PlantLifecycleStage.MATURE,
      ageDays: 20,
      maturityProgress: 1.0,
      hydration: 0.6,
      health: 90,
    }),
  ];
  const rng = new SeededRandom(202);

  for (let i = 0; i < 6; i++) {
    const res = PlantLifeEngine.stepPlants({
      plants,
      grassPatches: world.lifeSim!.grassPatches,
      cells: dryCells,
      resourceNodes: world.resourceNodes,
      season: Season.PANAS,
      pollinatorCount: 500,
      deltaDays: 0.5,
      rng,
    });
    plants = res.plants;
  }

  const target = plants.find((p) => p.id === 'p_drought')!;
  assert.equal(target.stage, PlantLifecycleStage.WILTING);
  assert.ok(target.health < 90);
});

test('3. Restoring soil moisture allows a wilted plant to recover rather than dying', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const wetCells = world.lifeSim!.cells.map((c) => ({
    ...c,
    soilMoisture: 0.85,
    soilFertility: 0.85,
    sunlightFactor: 0.9,
    temperatureC: 21,
  }));

  let plants: PlantEntity[] = [
    makeTestPlant('p_recover', PlantSpeciesId.BUSH_BERRY, 18, 2, {
      stage: PlantLifecycleStage.WILTING,
      ageDays: 24,
      maturityProgress: 0.85,
      hydration: 0.15,
      health: 34,
    }),
  ];
  const rng = new SeededRandom(303);

  for (let i = 0; i < 12; i++) {
    const res = PlantLifeEngine.stepPlants({
      plants,
      grassPatches: world.lifeSim!.grassPatches,
      cells: wetCells,
      resourceNodes: world.resourceNodes,
      season: Season.SEMI,
      pollinatorCount: 800,
      deltaDays: 0.5,
      rng,
    });
    plants = res.plants;
  }

  const recovered = plants.find((p) => p.id === 'p_recover')!;
  assert.notEqual(recovered.stage, PlantLifecycleStage.WILTING);
  assert.notEqual(recovered.stage, PlantLifecycleStage.DEAD);
  assert.ok(recovered.health > 50);
  assert.ok(recovered.hydration > 0.7);
});

test('4. Mature flowering plant pollinates, fruits, and disperses new seed sprouts', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const fertileCells = world.lifeSim!.cells.map((c) => ({
    ...c,
    soilMoisture: 0.75,
    soilFertility: 0.8,
    sunlightFactor: 0.9,
    temperatureC: 21,
  }));

  let plants: PlantEntity[] = [
    makeTestPlant('p_flower_parent', PlantSpeciesId.HERB_FLOWER, 14, 4, {
      stage: PlantLifecycleStage.FLOWERING,
      ageDays: 18,
      maturityProgress: 1.0,
      pollinationLevel: 0.3,
      seedBank: 4,
      health: 95,
    }),
  ];
  const rng = new SeededRandom(404);
  let totalSprouted = 0;
  let sawFruiting = false;

  for (let i = 0; i < 30; i++) {
    const res = PlantLifeEngine.stepPlants({
      plants,
      grassPatches: world.lifeSim!.grassPatches,
      cells: fertileCells,
      resourceNodes: world.resourceNodes,
      season: Season.SEMI,
      pollinatorCount: 950,
      deltaDays: 0.5,
      rng,
    });
    plants = res.plants;
    totalSprouted += res.seedsSprouted;
    const parent = plants.find((p) => p.id === 'p_flower_parent');
    if (parent && parent.stage === PlantLifecycleStage.FRUITING) {
      sawFruiting = true;
    }
  }

  assert.ok(sawFruiting, 'Plant should transition from FLOWERING to FRUITING');
  assert.ok(totalSprouted > 0, 'Fruiting plant should disperse sprouted seeds');
  assert.ok(plants.length > 1, 'New child plant entity should exist');
});

test('5. Herbivore population grows when ample forage, water, mates, and carrying capacity exist', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const lushCells = world.lifeSim!.cells.map((c) => ({
    ...c,
    waterAvailability: 0.9,
    waterQuality: 0.95,
    carryingCapacity: 24,
  }));
  const lushGrass: GrassPatchStats[] = world.lifeSim!.grassPatches.map((g) => ({
    ...g,
    coverage: 0.95,
    biomass: 95,
  }));

  let wildlife: WildlifeEntity[] = [
    makeTestAnimal('deer_f1', WildlifeKind.DEER, 16, 4, { sex: 'F', ageDays: 30, hunger: 90, thirst: 90 }),
    makeTestAnimal('deer_f2', WildlifeKind.DEER, 18, 4, { sex: 'F', ageDays: 32, hunger: 90, thirst: 90 }),
    makeTestAnimal('deer_m1', WildlifeKind.DEER, 17, 5, { sex: 'M', ageDays: 34, hunger: 90, thirst: 90 }),
  ];

  const rng = new SeededRandom(505);
  let totalBirths = 0;

  for (let i = 0; i < 32; i++) {
    const res = AnimalLifeEngine.stepAnimals({
      wildlife,
      cells: lushCells,
      plants: [],
      grassPatches: lushGrass,
      season: Season.SEMI,
      insectCount: 2000,
      deltaDays: 0.5,
      rng,
    });
    wildlife = res.wildlife;
    totalBirths += res.births;
  }

  assert.ok(totalBirths > 0, 'Herbivores should reproduce with ample forage & mates');
  assert.ok(wildlife.length > 3, 'Total herbivore population should grow');
});

test('6. Herbivore health and population decline under severe food scarcity', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const barrenCells = world.lifeSim!.cells.map((c) => ({
    ...c,
    waterAvailability: 0.8,
  }));
  const barrenGrass: GrassPatchStats[] = world.lifeSim!.grassPatches.map((g) => ({
    ...g,
    coverage: 0.02,
    biomass: 2,
  }));

  let wildlife: WildlifeEntity[] = [
    makeTestAnimal('deer_starve_1', WildlifeKind.DEER, 16, 4, { hunger: 12, health: 65 }),
    makeTestAnimal('deer_starve_2', WildlifeKind.DEER, 18, 4, { hunger: 10, health: 60 }),
  ];
  const rng = new SeededRandom(606);

  for (let i = 0; i < 14; i++) {
    const res = AnimalLifeEngine.stepAnimals({
      wildlife,
      cells: barrenCells,
      plants: [],
      grassPatches: barrenGrass,
      season: Season.PANAS,
      insectCount: 0,
      deltaDays: 0.5,
      rng,
    });
    wildlife = res.wildlife;
  }

  const liveCount = wildlife.filter(
    (w) =>
      w.health > 0 &&
      w.lifecycleStage !== AnimalLifecycleStage.DEAD &&
      w.lifecycleStage !== AnimalLifecycleStage.DECOMPOSING
  ).length;
  assert.equal(liveCount, 0, 'Starving herbivores without forage should die');
});

test('7. Predator starves and declines when prey species are absent', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const cells = world.lifeSim!.cells.map((c) => ({ ...c, waterAvailability: 0.85 }));

  let wildlife: WildlifeEntity[] = [
    makeTestAnimal('wolf_lone', WildlifeKind.WOLF, 16, 4, {
      sex: 'M',
      hunger: 20,
      health: 70,
    }),
  ];
  const rng = new SeededRandom(707);

  for (let i = 0; i < 14; i++) {
    const res = AnimalLifeEngine.stepAnimals({
      wildlife,
      cells,
      plants: [],
      grassPatches: world.lifeSim!.grassPatches,
      season: Season.SEMI,
      insectCount: 1000,
      deltaDays: 0.5,
      rng,
    });
    wildlife = res.wildlife;
  }

  const wolf = wildlife.find((w) => w.id === 'wolf_lone');
  assert.ok(!wolf || wolf.health <= 0 || wolf.lifecycleStage === AnimalLifecycleStage.DEAD);
});

test('8. Prey population rebounds in absence of predators under carrying capacity', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const cells = world.lifeSim!.cells.map((c) => ({
    ...c,
    waterAvailability: 0.9,
    carryingCapacity: 25,
  }));
  const lushGrass: GrassPatchStats[] = world.lifeSim!.grassPatches.map((g) => ({
    ...g,
    coverage: 0.9,
    biomass: 90,
  }));

  let wildlife: WildlifeEntity[] = [
    makeTestAnimal('deer_r1', WildlifeKind.DEER, 16, 4, { sex: 'F', ageDays: 35, hunger: 88 }),
    makeTestAnimal('deer_r2', WildlifeKind.DEER, 18, 4, { sex: 'M', ageDays: 38, hunger: 88 }),
  ];
  const rng = new SeededRandom(808);
  let births = 0;

  for (let i = 0; i < 36; i++) {
    const res = AnimalLifeEngine.stepAnimals({
      wildlife,
      cells,
      plants: [],
      grassPatches: lushGrass,
      season: Season.SEMI,
      insectCount: 1800,
      deltaDays: 0.5,
      rng,
    });
    wildlife = res.wildlife;
    births += res.births;
  }

  const liveDeer = wildlife.filter((w) => w.kind === WildlifeKind.DEER && w.health > 0);
  assert.ok(births >= 1);
  assert.ok(liveDeer.length > 2, 'Prey should rebound in absence of predators');
});

test('9. Disease transmits between nearby hosts by contact and environmental/waterborne routes', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const carriers: NpcEntity[] = [0, 1].map((idx) => ({
    ...world.npcs[idx],
    x: 18 + idx * 0.5,
    z: 0,
    diseaseState: createDiseaseInstance(
      DiseaseId.SEASONAL_FLU,
      TransmissionMethod.CONTACT,
      DiseaseStage.INFECTED
    ),
  }));
  const susceptibles: NpcEntity[] = [2, 3, 4, 5].map((idx) => ({
    ...world.npcs[idx],
    x: 18.5 + (idx - 2) * 0.4,
    z: 0.5,
    diseaseState: null,
  }));
  const pollutedCells = world.lifeSim!.cells.map((c) => ({
    ...c,
    waterQuality: 0.2,
  }));
  const rng = new SeededRandom(909);

  let currentNpcs = [...carriers, ...susceptibles];
  let newInfectionCount = 0;
  for (let i = 0; i < 30; i++) {
    const res = DiseaseEngine.stepDiseases({
      npcs: currentNpcs,
      wildlife: [],
      plants: [],
      cells: pollutedCells,
      buildings: [],
      season: Season.DINGIN,
      weather: WeatherType.HUJAN,
      foodSupply: 4,
      deltaDays: 0.5,
      rng,
    });
    currentNpcs = res.npcs;
    newInfectionCount = currentNpcs
      .slice(2)
      .filter((n) => n.diseaseState !== null).length;
    if (newInfectionCount > 0) break;
  }

  assert.ok(newInfectionCount > 0, 'Susceptible nearby hosts should contract disease');
});

test('10. Disease runs through lifecycle stages and Clinic accelerates treatment & isolation', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const clinic: Building = {
    id: 'bld_clinic_test',
    type: BuildingType.CLINIC,
    name: 'Klinik Herbal',
    x: 20,
    z: 2,
    y: TerrainEngine.getHeight(20, 2),
    regionId: 'reg_everdale',
    rotationDeg: 0,
    condition: 100,
    needsRepair: false,
    isRepaired: true,
    level: 1,
    ownerNpcIds: [],
    isPlayerBuilt: true,
    builtByArchitect: true,
    hasInterior: true,
    furniture: [],
  };
  const baseNpc: NpcEntity = {
    ...world.npcs[0],
    health: 95,
    diseaseState: createDiseaseInstance(
      DiseaseId.SEASONAL_FLU,
      TransmissionMethod.CONTACT,
      DiseaseStage.EXPOSED
    ),
  };

  let curNpcs = [baseNpc];
  const seenStages = new Set<DiseaseStage>([DiseaseStage.EXPOSED]);
  let sawTreated = false;
  let sawIsolated = false;
  const rng = new SeededRandom(1010);

  for (let i = 0; i < 30; i++) {
    const res = DiseaseEngine.stepDiseases({
      npcs: curNpcs,
      wildlife: [],
      plants: [],
      cells: world.lifeSim!.cells,
      buildings: [...world.buildings, clinic],
      season: Season.SEMI,
      weather: WeatherType.CERAH,
      foodSupply: 80,
      deltaDays: 0.5,
      rng,
    });
    curNpcs = res.npcs;
    const ds = curNpcs[0].diseaseState;
    if (ds) {
      seenStages.add(ds.stage);
      if (ds.treated) sawTreated = true;
      if (ds.isolated) sawIsolated = true;
    }
  }

  assert.ok(seenStages.has(DiseaseStage.INCUBATING));
  assert.ok(seenStages.has(DiseaseStage.INFECTED));
  assert.ok(seenStages.has(DiseaseStage.RECOVERING));
  assert.ok(seenStages.has(DiseaseStage.IMMUNE));
  assert.ok(sawTreated, 'Clinic should mark infected citizen as treated');
  assert.ok(sawIsolated, 'Clinic should isolate infected citizen');
});

test('11. Human child ages dynamically (12 days/year) across lifecycle stages & occupations', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const child: NpcEntity = {
    ...world.npcs[0],
    id: 'npc_child_test',
    name: 'Kiran Muda',
    ageYears: 11,
    biologicalAgeDays: 11 * DAYS_PER_HUMAN_YEAR,
    lifeStage: LifeStage.CHILD,
    detailedLifeStage: HumanLifecycleStage.CHILD,
    occupation: Occupation.STUDENT,
    educationLevel: 1,
  };

  let npcs = [child];
  let cemetery = world.lifeSim!.cemetery;
  const rng = new SeededRandom(1111);

  // Advance 8 human years = 96 game days (from 11 -> 19 years old: CHILD -> ADOLESCENT -> YOUNG_ADULT)
  for (let i = 0; i < 96; i++) {
    const res = HumanLifeEngine.stepHumans({
      npcs,
      buildings: world.buildings,
      cemetery,
      time: { ...world.time, day: 1 + (i % 120), year: 1 + Math.floor(i / 120) },
      foodSupply: 100,
      waterQualityAvg: 0.9,
      deltaDays: 1.0,
      rng,
    });
    npcs = res.npcs;
    cemetery = res.cemetery;
  }

  const grown = npcs.find((n) => n.id === 'npc_child_test')!;
  assert.ok(grown.ageYears >= 19);
  assert.equal(grown.detailedLifeStage, HumanLifecycleStage.YOUNG_ADULT);
  assert.notEqual(grown.occupation, Occupation.STUDENT);
  assert.ok((grown.occupationHistory?.length ?? 0) >= 2);
});

test('12. Human adults marry & reproduce with parent/child/partner links under food & housing bounds', () => {
  const world = WorldSimulationFactory.createNewWorld();
  // Ensure generous housing capacity
  const extraHouse: Building = {
    ...world.buildings[0],
    id: 'bld_test_house_extra',
    type: BuildingType.STARTER_HOUSE,
    isRepaired: true,
    level: 2,
  };
  const buildings = [...world.buildings, extraHouse];

  const male: NpcEntity = {
    ...world.npcs[0],
    id: 'npc_husband',
    name: 'Bima',
    genderPresentation: 'Laki-laki',
    ageYears: 24,
    biologicalAgeDays: 24 * DAYS_PER_HUMAN_YEAR,
    detailedLifeStage: HumanLifecycleStage.YOUNG_ADULT,
    partnerId: null,
    childrenIds: [],
    isPregnant: false,
    birthCooldownDays: 0,
  };
  const female: NpcEntity = {
    ...world.npcs[1],
    id: 'npc_wife',
    name: 'Sari',
    genderPresentation: 'Perempuan',
    ageYears: 23,
    biologicalAgeDays: 23 * DAYS_PER_HUMAN_YEAR,
    detailedLifeStage: HumanLifecycleStage.YOUNG_ADULT,
    partnerId: null,
    childrenIds: [],
    isPregnant: false,
    birthCooldownDays: 0,
  };

  let npcs = [male, female];
  let cemetery = world.lifeSim!.cemetery;
  let totalBirths = 0;
  const rng = new SeededRandom(1212);

  for (let i = 0; i < 60; i++) {
    const res = HumanLifeEngine.stepHumans({
      npcs,
      buildings,
      cemetery,
      time: { ...world.time, day: 1 + (i % 120) },
      foodSupply: 120,
      waterQualityAvg: 0.95,
      deltaDays: 0.5,
      rng,
    });
    npcs = res.npcs;
    cemetery = res.cemetery;
    totalBirths += res.births;
  }

  const h = npcs.find((n) => n.id === 'npc_husband')!;
  const w = npcs.find((n) => n.id === 'npc_wife')!;
  assert.equal(h.partnerId, w.id);
  assert.equal(w.partnerId, h.id);
  assert.ok(totalBirths >= 1, 'Married couple with housing & food should produce offspring');
  assert.ok(w.childrenIds.length >= 1);
  const child = npcs.find((n) => n.id === w.childrenIds[0])!;
  assert.ok(child.parentIds.includes(w.id));
  assert.ok(child.parentIds.includes(h.id));
});

test('13. Elderly and fatally ill humans die (DECEASED) via natural or disease mortality', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const elder: NpcEntity = {
    ...world.npcs[0],
    id: 'npc_elder_die',
    name: 'Tetua Soma',
    ageYears: 88,
    biologicalAgeDays: 88 * DAYS_PER_HUMAN_YEAR,
    detailedLifeStage: HumanLifecycleStage.ELDERLY,
    health: 60,
  };

  const res = HumanLifeEngine.stepHumans({
    npcs: [elder],
    buildings: world.buildings,
    cemetery: world.lifeSim!.cemetery,
    time: world.time,
    foodSupply: 50,
    waterQualityAvg: 0.9,
    deltaDays: 0.5,
    rng: new SeededRandom(1313),
  });

  assert.equal(res.deaths, 1);
  assert.equal(res.npcs.length, 0);
  assert.equal(res.cemetery.deceasedRecords[0].id, 'npc_elder_die');
  assert.equal(res.cemetery.deceasedRecords[0].causeOfDeath, 'Usia Lanjut');
});

test('14. Dead humans create permanent GraveRecord & DeceasedCitizenRecord with zero duplicates', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const deadCitizen: NpcEntity = {
    ...world.npcs[0],
    id: 'npc_burial_unique',
    name: 'Rendra Tua',
    ageYears: 82,
  };

  const first = BurialAndLegacyEngine.recordDeathAndBurial({
    cemetery: world.lifeSim!.cemetery,
    npc: deadCitizen,
    allNpcs: world.npcs,
    buildings: world.buildings,
    time: { minuteOfDay: 600, day: 15, year: 3, season: Season.SEMI },
    causeOfDeath: 'Usia Lanjut',
  });

  assert.equal(first.alreadyRecorded, false);
  assert.equal(first.cemetery.graves.length, 1);
  assert.equal(first.cemetery.deceasedRecords.length, 1);
  assert.equal(first.grave.npcId, 'npc_burial_unique');

  // Calling burial again for same npcId must NOT duplicate grave or record
  const second = BurialAndLegacyEngine.recordDeathAndBurial({
    cemetery: first.cemetery,
    npc: deadCitizen,
    allNpcs: world.npcs,
    buildings: world.buildings,
    time: { minuteOfDay: 600, day: 16, year: 3, season: Season.SEMI },
    causeOfDeath: 'Usia Lanjut',
  });

  assert.equal(second.alreadyRecorded, true);
  assert.equal(second.cemetery.graves.length, 1);
  assert.equal(second.cemetery.deceasedRecords.length, 1);
});

test('15. Dead organisms decompose and return organicMatter -> soilFertility via FoodWebEngine', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const lowCells = world.lifeSim!.cells.map((c) => ({
    ...c,
    organicMatter: 0,
    soilFertility: 0.25,
  }));

  const deadPlant = makeTestPlant('pl_dead_compost', PlantSpeciesId.TREE_OAK, 16, 4, {
    stage: PlantLifecycleStage.DECOMPOSING,
    biomass: 80,
    decomposedProgress: 0.1,
  });
  const deadDeer = makeTestAnimal('deer_dead_compost', WildlifeKind.DEER, 16, 4, {
    health: 0,
    lifecycleStage: AnimalLifecycleStage.DECOMPOSING,
    deadDays: 0.6,
  });

  const plantOut = PlantLifeEngine.stepPlants({
    plants: [deadPlant],
    grassPatches: world.lifeSim!.grassPatches,
    cells: lowCells,
    resourceNodes: world.resourceNodes,
    season: Season.SEMI,
    pollinatorCount: 600,
    deltaDays: 1.0,
    rng: new SeededRandom(1515),
  });
  const animalOut = AnimalLifeEngine.stepAnimals({
    wildlife: [deadDeer],
    cells: plantOut.cells,
    plants: plantOut.plants,
    grassPatches: plantOut.grassPatches,
    season: Season.SEMI,
    insectCount: 1500,
    deltaDays: 1.0,
    rng: new SeededRandom(1516),
  });

  const targetKey = EcosystemEngine.getCellKey(16, 4);
  const cellAfterDecomp = animalOut.cells.find((c) => c.key === targetKey)!;
  assert.ok(cellAfterDecomp.organicMatter > 5, 'Decomposing biomass must deposit organicMatter');

  const foodWebOut = FoodWebEngine.stepFoodWeb({
    microPopulations: world.lifeSim!.microPopulations,
    cells: animalOut.cells,
    plants: animalOut.plants,
    wildlife: animalOut.wildlife,
    deltaDays: 1.0,
  });
  const cellAfterNutrientCycle = foodWebOut.cells.find((c) => c.key === targetKey)!;
  assert.ok(
    cellAfterNutrientCycle.soilFertility > 0.25,
    'Decomposers must mineralize organicMatter into soilFertility'
  );
});

test('16. Deforestation degrades treeCanopy, rootStability, waterQuality, and raises erosionRisk', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const targetX = -44;
  const targetZ = 16;
  const cellKey = EcosystemEngine.getCellKey(targetX, targetZ);
  const beforeCell = world.lifeSim!.cells.find((c) => c.key === cellKey)!;
  const beforeImpact = world.lifeSim!.humanImpact;

  let curImpact = beforeImpact;
  let curCells = world.lifeSim!.cells;
  for (let i = 0; i < 4; i++) {
    const res = EnvironmentImpactEngine.recordActivity({
      impact: curImpact,
      cells: curCells,
      x: targetX,
      z: targetZ,
      activity: 'LOGGING',
      intensity: 1,
    });
    curImpact = res.impact;
    curCells = res.cells;
  }

  const afterCell = curCells.find((c) => c.key === cellKey)!;
  assert.ok(afterCell.treeCanopy < beforeCell.treeCanopy);
  assert.ok(afterCell.rootStability < beforeCell.rootStability);
  assert.ok(afterCell.waterQuality < beforeCell.waterQuality);
  assert.ok(afterCell.erosionRisk > beforeCell.erosionRisk);
  assert.ok(curImpact.cumulativeDeforestation > beforeImpact.cumulativeDeforestation);
});

test('17. Heavy rainfall yields strictly higher flood & landslide risk on deforested terrain', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const intactCells = world.lifeSim!.cells.map((c) => ({
    ...c,
    treeCanopy: 0.85,
    rootStability: 0.88,
    erosionRisk: 0.1,
    soilMoisture: 0.55,
    slope: 0.4,
  }));
  const intactImpact = {
    ...world.lifeSim!.humanImpact,
    cumulativeDeforestation: 0.05,
    sedimentRunoff: 0.05,
  };

  const deforestedCells = world.lifeSim!.cells.map((c) => ({
    ...c,
    treeCanopy: 0.08,
    rootStability: 0.15,
    erosionRisk: 0.82,
    soilMoisture: 0.88,
    slope: 0.4,
  }));
  const deforestedImpact = {
    ...world.lifeSim!.humanImpact,
    cumulativeDeforestation: 0.9,
    sedimentRunoff: 0.85,
  };

  const intactRisk = NaturalDisasterEngine.computeDisasterRisks({
    cells: intactCells,
    humanImpact: intactImpact,
    season: Season.GUGUR,
    weather: WeatherType.BADAI_PETIR,
    rainfallMmPerDay: 32,
    temperatureC: 16,
    windStrength: 0.9,
  });

  const deforestedRisk = NaturalDisasterEngine.computeDisasterRisks({
    cells: deforestedCells,
    humanImpact: deforestedImpact,
    season: Season.GUGUR,
    weather: WeatherType.BADAI_PETIR,
    rainfallMmPerDay: 32,
    temperatureC: 16,
    windStrength: 0.9,
  });

  assert.ok(deforestedRisk[DisasterType.FLOOD] > intactRisk[DisasterType.FLOOD]);
  assert.ok(deforestedRisk[DisasterType.LANDSLIDE] > intactRisk[DisasterType.LANDSLIDE]);
});

test('18. Ecosystem & life simulation advance autonomously even when player remains stationary', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const startPlayerX = world.player.x;
  const startPlayerZ = world.player.z;
  const startTick = world.lifeSim!.tickCount;
  const startMinutes = world.lifeSim!.lastSimulatedGameMinutes;
  const avgStartBioAge =
    world.npcs.reduce((s, n) => s + (n.biologicalAgeDays ?? 0), 0) / world.npcs.length;

  const stepped = LifeSimulationKernel.stepByDays(world, 6, 360);

  assert.equal(stepped.state.player.x, startPlayerX);
  assert.equal(stepped.state.player.z, startPlayerZ);
  assert.ok(stepped.ticksProcessed > 0);
  assert.ok(stepped.state.lifeSim!.tickCount > startTick);
  assert.ok(stepped.state.lifeSim!.lastSimulatedGameMinutes > startMinutes);
  const avgEndBioAge =
    stepped.state.npcs.reduce((s, n) => s + (n.biologicalAgeDays ?? 0), 0) /
    stepped.state.npcs.length;
  assert.ok(avgEndBioAge > avgStartBioAge, 'Citizens must age autonomously without player motion');
});

test('19. Bounded offline catch-up advances up to 24h without double-processing elapsed game time', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const startTotal = toTotalGameMinutes(world.time);

  // Request 48h -> must cap cleanly at 24h
  const catchup = SaveRepository.runBoundedOfflineCatchup(world, 48);
  assert.equal(catchup.summary.simulatedGameHours, 24);
  assert.equal(
    catchup.state.lifeSim!.lastSimulatedGameMinutes,
    startTotal + 24 * 60
  );
  assert.equal(toTotalGameMinutes(catchup.state.time), startTotal + 24 * 60);

  // Immediately stepping the kernel at the same world clock must process 0 ticks (no double-count)
  const repeat = LifeSimulationKernel.step(catchup.state);
  assert.equal(repeat.ticksProcessed, 0);
});

test('20. Save migration upgrades legacy v6 saves & preserves cemetery/lifecycle state across round-trip', () => {
  const store = installMemoryLocalStorage();
  const world = WorldSimulationFactory.createNewWorld();

  // Simulate a legacy v6 save without lifeSim & with legacy BOAR wildlife kind
  const legacyRaw = {
    ...world,
    lifeSim: undefined,
    wildlife: [
      {
        ...world.wildlife[0],
        kind: 'BOAR' as unknown as WildlifeKind,
      },
    ],
  } as unknown as EverworldUiState;

  const migrated = SaveRepository.migrateState(legacyRaw);
  assert.ok(migrated.lifeSim, 'Migrated save must initialize lifeSim');
  assert.equal(migrated.wildlife[0].kind, WildlifeKind.STAG);
  assert.ok(migrated.buildings.some((b) => b.type === BuildingType.CEMETERY));

  // Add a permanent grave record and save -> load round-trip
  const burial = BurialAndLegacyEngine.recordDeathAndBurial({
    cemetery: migrated.lifeSim!.cemetery,
    npc: migrated.npcs[0],
    allNpcs: migrated.npcs,
    buildings: migrated.buildings,
    time: migrated.time,
    causeOfDeath: 'Usia Lanjut',
  });
  const withGrave: EverworldUiState = {
    ...migrated,
    lifeSim: {
      ...migrated.lifeSim!,
      cemetery: burial.cemetery,
    },
  };

  SaveRepository.saveWorld(withGrave);
  assert.ok(store.has('everworld_world_save'));

  const loaded = SaveRepository.loadWorld();
  assert.ok(loaded !== null);
  assert.equal(loaded.state.lifeSim!.cemetery.graves.length, 1);
  assert.equal(
    loaded.state.lifeSim!.cemetery.graves[0].npcId,
    migrated.npcs[0].id
  );
  assert.equal(
    loaded.state.lifeSim!.lastSimulatedGameMinutes,
    withGrave.lifeSim!.lastSimulatedGameMinutes
  );
});
