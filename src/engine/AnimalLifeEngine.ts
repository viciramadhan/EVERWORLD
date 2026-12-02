import {
  WILDLIFE_KIND_META,
  WildlifeEntity,
  WildlifeKind,
} from '../model/blueprintModels';
import {
  AnimalLifecycleStage,
  AnimalSpeciesParams,
  DiseaseStage,
  EcosystemCell,
  FoodPreference,
  GrassPatchStats,
  PlantEntity,
  PlantLifecycleStage,
} from '../model/lifeModels';
import { Season } from '../model/worldModels';
import { EcosystemEngine, clamp, clamp01 } from './EcosystemEngine';
import { SeededRandom } from './prng';
import { TerrainBiome, TerrainEngine } from './terrainEngine';

export const ANIMAL_SPECIES_CATALOG: Record<WildlifeKind, AnimalSpeciesParams> = {
  [WildlifeKind.ALPACA]: {
    kind: WildlifeKind.ALPACA,
    biologicalLifespanDays: 220,
    sexualMaturityDays: 28,
    seniorAgeDays: 165,
    reproductionSeasons: [Season.SEMI, Season.PANAS],
    gestationDays: 4,
    litterMin: 1,
    litterMax: 1,
    birthIntervalDays: 18,
    hungerDrainPerDay: 22,
    waterDrainPerDay: 24,
    foodPreference: FoodPreference.HERBIVORE,
    preferredBiomes: [TerrainBiome.HIGHLAND, TerrainBiome.VALLEY],
    territoryRadius: 20,
    diseaseSusceptibility: 0.35,
    predators: [WildlifeKind.WOLF],
    preyKinds: [],
    naturalMortalityPerDay: 0.002,
    biomassKg: 65,
    carryingCapacityPerKm2: 12,
  },
  [WildlifeKind.BULL]: {
    kind: WildlifeKind.BULL,
    biologicalLifespanDays: 260,
    sexualMaturityDays: 32,
    seniorAgeDays: 195,
    reproductionSeasons: [Season.SEMI, Season.PANAS],
    gestationDays: 5,
    litterMin: 1,
    litterMax: 1,
    birthIntervalDays: 20,
    hungerDrainPerDay: 26,
    waterDrainPerDay: 28,
    foodPreference: FoodPreference.HERBIVORE,
    preferredBiomes: [TerrainBiome.VALLEY],
    territoryRadius: 18,
    diseaseSusceptibility: 0.3,
    predators: [],
    preyKinds: [],
    naturalMortalityPerDay: 0.002,
    biomassKg: 420,
    carryingCapacityPerKm2: 6,
  },
  [WildlifeKind.COW]: {
    kind: WildlifeKind.COW,
    biologicalLifespanDays: 250,
    sexualMaturityDays: 30,
    seniorAgeDays: 190,
    reproductionSeasons: [Season.SEMI, Season.PANAS, Season.GUGUR],
    gestationDays: 5,
    litterMin: 1,
    litterMax: 1,
    birthIntervalDays: 22,
    hungerDrainPerDay: 24,
    waterDrainPerDay: 28,
    foodPreference: FoodPreference.HERBIVORE,
    preferredBiomes: [TerrainBiome.VALLEY],
    territoryRadius: 18,
    diseaseSusceptibility: 0.38,
    predators: [WildlifeKind.WOLF],
    preyKinds: [],
    naturalMortalityPerDay: 0.002,
    biomassKg: 350,
    carryingCapacityPerKm2: 10,
  },
  [WildlifeKind.DONKEY]: {
    kind: WildlifeKind.DONKEY,
    biologicalLifespanDays: 280,
    sexualMaturityDays: 34,
    seniorAgeDays: 210,
    reproductionSeasons: [Season.SEMI, Season.PANAS],
    gestationDays: 5,
    litterMin: 1,
    litterMax: 1,
    birthIntervalDays: 24,
    hungerDrainPerDay: 20,
    waterDrainPerDay: 22,
    foodPreference: FoodPreference.HERBIVORE,
    preferredBiomes: [TerrainBiome.VALLEY, TerrainBiome.BEACH],
    territoryRadius: 24,
    diseaseSusceptibility: 0.25,
    predators: [WildlifeKind.WOLF],
    preyKinds: [],
    naturalMortalityPerDay: 0.0018,
    biomassKg: 180,
    carryingCapacityPerKm2: 8,
  },
  [WildlifeKind.HORSE]: {
    kind: WildlifeKind.HORSE,
    biologicalLifespanDays: 300,
    sexualMaturityDays: 36,
    seniorAgeDays: 225,
    reproductionSeasons: [Season.SEMI, Season.PANAS],
    gestationDays: 5,
    litterMin: 1,
    litterMax: 1,
    birthIntervalDays: 26,
    hungerDrainPerDay: 25,
    waterDrainPerDay: 26,
    foodPreference: FoodPreference.HERBIVORE,
    preferredBiomes: [TerrainBiome.VALLEY, TerrainBiome.HIGHLAND],
    territoryRadius: 34,
    diseaseSusceptibility: 0.28,
    predators: [WildlifeKind.WOLF],
    preyKinds: [],
    naturalMortalityPerDay: 0.0018,
    biomassKg: 380,
    carryingCapacityPerKm2: 8,
  },
  [WildlifeKind.WHITE_HORSE]: {
    kind: WildlifeKind.WHITE_HORSE,
    biologicalLifespanDays: 320,
    sexualMaturityDays: 36,
    seniorAgeDays: 240,
    reproductionSeasons: [Season.SEMI],
    gestationDays: 5,
    litterMin: 1,
    litterMax: 1,
    birthIntervalDays: 28,
    hungerDrainPerDay: 24,
    waterDrainPerDay: 26,
    foodPreference: FoodPreference.HERBIVORE,
    preferredBiomes: [TerrainBiome.VALLEY],
    territoryRadius: 34,
    diseaseSusceptibility: 0.26,
    predators: [WildlifeKind.WOLF],
    preyKinds: [],
    naturalMortalityPerDay: 0.0016,
    biomassKg: 390,
    carryingCapacityPerKm2: 4,
  },
  [WildlifeKind.HUSKY]: {
    kind: WildlifeKind.HUSKY,
    biologicalLifespanDays: 190,
    sexualMaturityDays: 24,
    seniorAgeDays: 145,
    reproductionSeasons: [Season.SEMI, Season.DINGIN],
    gestationDays: 3,
    litterMin: 1,
    litterMax: 2,
    birthIntervalDays: 20,
    hungerDrainPerDay: 22,
    waterDrainPerDay: 24,
    foodPreference: FoodPreference.OMNIVORE,
    preferredBiomes: [TerrainBiome.VALLEY, TerrainBiome.HIGHLAND],
    territoryRadius: 22,
    diseaseSusceptibility: 0.32,
    predators: [],
    preyKinds: [],
    naturalMortalityPerDay: 0.002,
    biomassKg: 28,
    carryingCapacityPerKm2: 6,
  },
  [WildlifeKind.SHIBA_INU]: {
    kind: WildlifeKind.SHIBA_INU,
    biologicalLifespanDays: 195,
    sexualMaturityDays: 22,
    seniorAgeDays: 150,
    reproductionSeasons: [Season.SEMI, Season.GUGUR],
    gestationDays: 3,
    litterMin: 1,
    litterMax: 2,
    birthIntervalDays: 20,
    hungerDrainPerDay: 18,
    waterDrainPerDay: 20,
    foodPreference: FoodPreference.OMNIVORE,
    preferredBiomes: [TerrainBiome.VALLEY],
    territoryRadius: 18,
    diseaseSusceptibility: 0.3,
    predators: [],
    preyKinds: [],
    naturalMortalityPerDay: 0.002,
    biomassKg: 14,
    carryingCapacityPerKm2: 6,
  },
  [WildlifeKind.DEER]: {
    kind: WildlifeKind.DEER,
    biologicalLifespanDays: 180,
    sexualMaturityDays: 22,
    seniorAgeDays: 135,
    reproductionSeasons: [Season.SEMI, Season.PANAS],
    gestationDays: 3,
    litterMin: 1,
    litterMax: 2,
    birthIntervalDays: 14,
    hungerDrainPerDay: 24,
    waterDrainPerDay: 25,
    foodPreference: FoodPreference.HERBIVORE,
    preferredBiomes: [TerrainBiome.FOREST, TerrainBiome.VALLEY],
    territoryRadius: 28,
    diseaseSusceptibility: 0.4,
    predators: [WildlifeKind.WOLF],
    preyKinds: [],
    naturalMortalityPerDay: 0.003,
    biomassKg: 70,
    carryingCapacityPerKm2: 14,
  },
  [WildlifeKind.STAG]: {
    kind: WildlifeKind.STAG,
    biologicalLifespanDays: 210,
    sexualMaturityDays: 26,
    seniorAgeDays: 160,
    reproductionSeasons: [Season.SEMI, Season.GUGUR],
    gestationDays: 4,
    litterMin: 1,
    litterMax: 1,
    birthIntervalDays: 18,
    hungerDrainPerDay: 26,
    waterDrainPerDay: 26,
    foodPreference: FoodPreference.HERBIVORE,
    preferredBiomes: [TerrainBiome.FOREST, TerrainBiome.HIGHLAND],
    territoryRadius: 30,
    diseaseSusceptibility: 0.35,
    predators: [WildlifeKind.WOLF],
    preyKinds: [],
    naturalMortalityPerDay: 0.0025,
    biomassKg: 140,
    carryingCapacityPerKm2: 8,
  },
  [WildlifeKind.FOX]: {
    kind: WildlifeKind.FOX,
    biologicalLifespanDays: 140,
    sexualMaturityDays: 18,
    seniorAgeDays: 105,
    reproductionSeasons: [Season.SEMI, Season.PANAS],
    gestationDays: 2.5,
    litterMin: 1,
    litterMax: 2,
    birthIntervalDays: 14,
    hungerDrainPerDay: 26,
    waterDrainPerDay: 24,
    foodPreference: FoodPreference.OMNIVORE,
    preferredBiomes: [TerrainBiome.FOREST, TerrainBiome.VALLEY],
    territoryRadius: 28,
    diseaseSusceptibility: 0.45,
    predators: [WildlifeKind.WOLF],
    preyKinds: [],
    naturalMortalityPerDay: 0.004,
    biomassKg: 9,
    carryingCapacityPerKm2: 10,
  },
  [WildlifeKind.WOLF]: {
    kind: WildlifeKind.WOLF,
    biologicalLifespanDays: 195,
    sexualMaturityDays: 28,
    seniorAgeDays: 145,
    reproductionSeasons: [Season.SEMI, Season.DINGIN],
    gestationDays: 4,
    litterMin: 1,
    litterMax: 2,
    birthIntervalDays: 20,
    hungerDrainPerDay: 30,
    waterDrainPerDay: 24,
    foodPreference: FoodPreference.CARNIVORE,
    preferredBiomes: [TerrainBiome.HIGHLAND, TerrainBiome.FOREST, TerrainBiome.MOUNTAIN],
    territoryRadius: 42,
    diseaseSusceptibility: 0.35,
    predators: [],
    preyKinds: [WildlifeKind.DEER, WildlifeKind.FOX, WildlifeKind.COW, WildlifeKind.ALPACA],
    naturalMortalityPerDay: 0.003,
    biomassKg: 48,
    carryingCapacityPerKm2: 7,
  },
  [WildlifeKind.BOAR]: {
    kind: WildlifeKind.BOAR,
    biologicalLifespanDays: 170,
    sexualMaturityDays: 24,
    seniorAgeDays: 130,
    reproductionSeasons: [Season.SEMI, Season.GUGUR],
    gestationDays: 3,
    litterMin: 1,
    litterMax: 2,
    birthIntervalDays: 16,
    hungerDrainPerDay: 25,
    waterDrainPerDay: 24,
    foodPreference: FoodPreference.OMNIVORE,
    preferredBiomes: [TerrainBiome.FOREST, TerrainBiome.HIGHLAND],
    territoryRadius: 24,
    diseaseSusceptibility: 0.35,
    predators: [WildlifeKind.WOLF],
    preyKinds: [],
    naturalMortalityPerDay: 0.003,
    biomassKg: 85,
    carryingCapacityPerKm2: 8,
  },
  [WildlifeKind.SPIRIT_WISP]: {
    kind: WildlifeKind.SPIRIT_WISP,
    biologicalLifespanDays: 9999,
    sexualMaturityDays: 9999,
    seniorAgeDays: 9999,
    reproductionSeasons: [],
    gestationDays: 999,
    litterMin: 0,
    litterMax: 0,
    birthIntervalDays: 999,
    hungerDrainPerDay: 0,
    waterDrainPerDay: 0,
    foodPreference: FoodPreference.ARCANE,
    preferredBiomes: [TerrainBiome.FOREST, TerrainBiome.HIGHLAND],
    territoryRadius: 26,
    diseaseSusceptibility: 0,
    predators: [],
    preyKinds: [],
    naturalMortalityPerDay: 0,
    biomassKg: 1,
    carryingCapacityPerKm2: 6,
  },
};

export function stageForAnimalAge(kind: WildlifeKind, ageDays: number, health: number): AnimalLifecycleStage {
  if (health <= 0) return AnimalLifecycleStage.DEAD;
  const spec = ANIMAL_SPECIES_CATALOG[kind];
  if (kind === WildlifeKind.SPIRIT_WISP) return AnimalLifecycleStage.ADULT;
  if (ageDays < 2) return AnimalLifecycleStage.BORN;
  if (ageDays < spec.sexualMaturityDays * 0.25) return AnimalLifecycleStage.INFANT;
  if (ageDays < spec.sexualMaturityDays * 0.6) return AnimalLifecycleStage.JUVENILE;
  if (ageDays < spec.sexualMaturityDays) return AnimalLifecycleStage.ADOLESCENT;
  if (ageDays < spec.seniorAgeDays) return AnimalLifecycleStage.ADULT;
  if (ageDays < spec.biologicalLifespanDays * 0.88) return AnimalLifecycleStage.SENIOR;
  return AnimalLifecycleStage.AGING;
}

export function initializeAnimalDefaults(w: WildlifeEntity, index: number): WildlifeEntity {
  const ageDays = w.ageDays ?? 45;
  const stage =
    w.health <= 0
      ? w.lifecycleStage === AnimalLifecycleStage.DECOMPOSING
        ? AnimalLifecycleStage.DECOMPOSING
        : AnimalLifecycleStage.DEAD
      : w.lifecycleStage ?? stageForAnimalAge(w.kind, ageDays, w.health);
  return {
    ...w,
    lifecycleStage: stage,
    hunger: w.hunger ?? 82,
    thirst: w.thirst ?? 84,
    sex: w.sex ?? (index % 2 === 0 ? 'F' : 'M'),
    isPregnant: w.isPregnant ?? false,
    gestationDaysRemaining: w.gestationDaysRemaining ?? 0,
    reproductionCooldownDays: w.reproductionCooldownDays ?? 4,
    deadDays: w.deadDays ?? 0,
    territoryX: w.territoryX ?? w.x,
    territoryZ: w.territoryZ ?? w.z,
    parentId: w.parentId ?? null,
    diseaseState: w.diseaseState ?? null,
    causeOfDeath: w.causeOfDeath ?? null,
  };
}

export const AnimalLifeEngine = {
  stepAnimals(params: {
    wildlife: WildlifeEntity[];
    cells: EcosystemCell[];
    plants: PlantEntity[];
    grassPatches: GrassPatchStats[];
    season: Season;
    insectCount: number;
    deltaDays: number;
    rng: SeededRandom;
  }): {
    wildlife: WildlifeEntity[];
    cells: EcosystemCell[];
    plants: PlantEntity[];
    grassPatches: GrassPatchStats[];
    births: number;
    deaths: number;
    events: string[];
  } {
    const {
      wildlife,
      cells,
      plants,
      grassPatches,
      season,
      insectCount,
      deltaDays,
      rng,
    } = params;

    if (deltaDays <= 0) {
      return {
        wildlife,
        cells,
        plants,
        grassPatches,
        births: 0,
        deaths: 0,
        events: [],
      };
    }

    const cellMap = new Map<string, EcosystemCell>();
    for (const c of cells) cellMap.set(c.key, c);

    const grassMap = new Map<string, GrassPatchStats>();
    for (const g of grassPatches) grassMap.set(g.cellKey, { ...g });

    // Deduplicate input wildlife by id while preserving order
    const dedupedWildlife: WildlifeEntity[] = [];
    const seenInputIds = new Set<string>();
    for (const w of wildlife) {
      if (seenInputIds.has(w.id)) continue;
      seenInputIds.add(w.id);
      dedupedWildlife.push(w);
    }

    const plantDamage = new Map<string, number>();
    const cellOrganicGain = new Map<string, number>();
    const killedPreyReasons = new Map<string, string>();
    const naturalDeadIds = new Set<string>();
    const newOffspring: WildlifeEntity[] = [];
    const events: string[] = [];
    let births = 0;
    let deaths = 0;

    // Count total active species & live prey pool
    const liveAnimals = dedupedWildlife.filter(
      (w) =>
        w.health > 0 &&
        w.lifecycleStage !== AnimalLifecycleStage.DEAD &&
        w.lifecycleStage !== AnimalLifecycleStage.DECOMPOSING
    );

    const surviving: WildlifeEntity[] = [];

    for (let i = 0; i < dedupedWildlife.length; i++) {
      const base = initializeAnimalDefaults(dedupedWildlife[i], i);
      const spec = ANIMAL_SPECIES_CATALOG[base.kind];
      const cellKey = EcosystemEngine.getCellKey(base.x, base.z);
      const cell = cellMap.get(cellKey);

      // Already-killed in this tick by an earlier predator -> convert cleanly to DEAD carcass (counted once post-loop)
      if (killedPreyReasons.has(base.id)) {
        surviving.push({
          ...base,
          health: 0,
          lifecycleStage: AnimalLifecycleStage.DEAD,
          behaviorState: 'REST',
          animState: 'DEATH',
          deadDays: 0,
          isPregnant: false,
          gestationDaysRemaining: 0,
          causeOfDeath: killedPreyReasons.get(base.id)!,
        });
        continue;
      }

      // Dead / Decomposing from prior tick -> advance decomposition and return organic matter
      if (
        base.health <= 0 ||
        base.lifecycleStage === AnimalLifecycleStage.DEAD ||
        base.lifecycleStage === AnimalLifecycleStage.DECOMPOSING
      ) {
        const nextDeadDays = (base.deadDays ?? 0) + deltaDays;
        const nutrientDeposit = Math.min(25, (spec.biomassKg * 0.14) * Math.min(1, deltaDays));
        cellOrganicGain.set(cellKey, (cellOrganicGain.get(cellKey) ?? 0) + nutrientDeposit);

        if (nextDeadDays < 2.2) {
          surviving.push({
            ...base,
            health: 0,
            lifecycleStage:
              nextDeadDays >= 0.5
                ? AnimalLifecycleStage.DECOMPOSING
                : AnimalLifecycleStage.DEAD,
            behaviorState: 'REST',
            animState: 'DEATH',
            deadDays: nextDeadDays,
            isPregnant: false,
            gestationDaysRemaining: 0,
          });
        }
        continue;
      }

      if (base.kind === WildlifeKind.SPIRIT_WISP) {
        surviving.push({
          ...base,
          ageDays: base.ageDays + deltaDays,
          lifecycleStage: AnimalLifecycleStage.ADULT,
        });
        continue;
      }

      const nextAge = base.ageDays + deltaDays;
      let nextHunger = clamp((base.hunger ?? 80) - spec.hungerDrainPerDay * deltaDays, 0, 100);
      let nextThirst = clamp((base.thirst ?? 80) - spec.waterDrainPerDay * deltaDays, 0, 100);
      let nextHealth = base.health;
      let causeOfDeath: string | null = base.causeOfDeath ?? null;

      // Water intake from cell water availability
      const waterAvail = cell?.waterAvailability ?? 0.65;
      const waterQuality = cell?.waterQuality ?? 0.85;
      if (nextThirst < 78 && waterAvail > 0.2) {
        const drinkAmt = waterAvail * 45 * deltaDays;
        nextThirst = clamp(nextThirst + drinkAmt, 0, 100);
        if (waterQuality < 0.4) {
          nextHealth -= (0.4 - waterQuality) * 18 * deltaDays;
        }
      }

      // Food intake by trophic preference
      if (nextHunger < 82) {
        if (spec.foodPreference === FoodPreference.HERBIVORE) {
          const gp = grassMap.get(cellKey);
          const localPlants = plants.filter(
            (p) =>
              p.cellKey === cellKey &&
              !p.speciesId.startsWith('TREE_') &&
              p.stage !== PlantLifecycleStage.DEAD &&
              p.stage !== PlantLifecycleStage.DECOMPOSING &&
              p.biomass > 2
          );
          const availableForage = (gp ? gp.coverage * 100 : 25) + localPlants.length * 14;
          if (availableForage > 12) {
            const gain = Math.min(55 * deltaDays, availableForage * 0.65);
            nextHunger = clamp(nextHunger + gain, 0, 100);
            if (gp) {
              gp.grazingPressure = clamp01(gp.grazingPressure + 0.12 * deltaDays);
            }
            if (localPlants.length > 0) {
              const targetPl = localPlants[i % localPlants.length];
              plantDamage.set(targetPl.id, (plantDamage.get(targetPl.id) ?? 0) + 8 * deltaDays);
            }
          }
        } else if (spec.foodPreference === FoodPreference.OMNIVORE) {
          const insectFood = insectCount > 80 ? 28 * deltaDays : 6 * deltaDays;
          const localPlants = plants.filter(
            (p) =>
              p.cellKey === cellKey &&
              p.fruitYield > 0 &&
              p.stage !== PlantLifecycleStage.DEAD
          );
          const berryFood = localPlants.length > 0 ? 35 * deltaDays : 0;
          const gp = grassMap.get(cellKey);
          const grassForage = gp && gp.coverage > 0.2 ? 18 * deltaDays : 0;
          nextHunger = clamp(nextHunger + insectFood + berryFood + grassForage, 0, 100);
        } else if (spec.foodPreference === FoodPreference.CARNIVORE) {
          // Wolves hunt live prey within range when hungry
          if (nextHunger < 68) {
            const preyTarget = liveAnimals.find(
              (p) =>
                p.id !== base.id &&
                !killedPreyReasons.has(p.id) &&
                !naturalDeadIds.has(p.id) &&
                spec.preyKinds.includes(p.kind) &&
                Math.hypot(p.x - base.x, p.z - base.z) <= 44
            );
            if (preyTarget) {
              const huntSuccess =
                (base.diseaseState?.stage === DiseaseStage.INFECTED ? 0.3 : 0.72) *
                Math.min(1, deltaDays * 1.4);
              if (rng.nextFloat() < huntSuccess) {
                const predatorName = WILDLIFE_KIND_META[base.kind].displayName;
                killedPreyReasons.set(preyTarget.id, `Dimangsa ${predatorName}`);
                nextHunger = clamp(nextHunger + 68, 0, 100);
                events.push(
                  `${predatorName} memangsa ${WILDLIFE_KIND_META[preyTarget.kind].displayName}.`
                );
              }
            }
          }
        }
      }

      // Health impacts from starvation, dehydration, and old age
      if (nextHunger <= 5) {
        nextHealth -= 28 * deltaDays;
        if (nextHealth <= 0) causeOfDeath = 'Kelaparan';
      } else if (nextThirst <= 5) {
        nextHealth -= 34 * deltaDays;
        if (nextHealth <= 0) causeOfDeath = 'Dehidrasi';
      } else if (
        nextHunger > 45 &&
        nextThirst > 45 &&
        (!base.diseaseState || base.diseaseState.stage === DiseaseStage.IMMUNE)
      ) {
        nextHealth = clamp(nextHealth + 6 * deltaDays, 0, base.maxHealth);
      }

      // Natural age mortality
      if (nextHealth > 0 && nextAge >= spec.biologicalLifespanDays) {
        nextHealth = 0;
        causeOfDeath = 'Usia Lanjut';
      } else if (
        nextHealth > 0 &&
        nextAge >= spec.seniorAgeDays &&
        rng.nextFloat() < spec.naturalMortalityPerDay * 8 * deltaDays
      ) {
        nextHealth = 0;
        causeOfDeath = 'Usia Lanjut';
      }

      if (nextHealth <= 0) {
        naturalDeadIds.add(base.id);
        deaths++;
        surviving.push({
          ...base,
          ageDays: nextAge,
          hunger: nextHunger,
          thirst: nextThirst,
          health: 0,
          lifecycleStage: AnimalLifecycleStage.DEAD,
          behaviorState: 'REST',
          animState: 'DEATH',
          deadDays: 0,
          isPregnant: false,
          gestationDaysRemaining: 0,
          causeOfDeath: causeOfDeath ?? 'Kematian Alami',
        });
        continue;
      }

      // Reproduction under carrying capacity & adequate food/water
      let isPregnant = base.isPregnant ?? false;
      let gestationRemaining = base.gestationDaysRemaining ?? 0;
      let cooldown = Math.max(0, (base.reproductionCooldownDays ?? 0) - deltaDays);

      const sameSpeciesCount =
        liveAnimals.filter((w) => w.kind === base.kind).length + newOffspring.filter((w) => w.kind === base.kind).length;
      const cellAnimalCount = liveAnimals.filter(
        (w) => EcosystemEngine.getCellKey(w.x, w.z) === cellKey
      ).length;
      const cellCap = cell?.carryingCapacity ?? 12;
      const speciesCap = Math.max(4, spec.carryingCapacityPerKm2);
      const underCap = sameSpeciesCount < speciesCap && cellAnimalCount < cellCap && liveAnimals.length + newOffspring.length < 140;

      if (isPregnant) {
        gestationRemaining -= deltaDays;
        if (gestationRemaining <= 0) {
          isPregnant = false;
          gestationRemaining = 0;
          cooldown = spec.birthIntervalDays;
          if (underCap && nextHunger > 35 && nextThirst > 35) {
            const count =
              spec.litterMin >= spec.litterMax
                ? spec.litterMin
                : spec.litterMin + rng.nextInt(spec.litterMax - spec.litterMin + 1);
            const worldMin = TerrainEngine.WORLD_MIN + 6;
            const worldMax = TerrainEngine.WORLD_MAX - 6;
            for (let k = 0; k < count; k++) {
              const ox = clamp(base.x + (rng.nextFloat() - 0.5) * 3.5, worldMin, worldMax);
              const oz = clamp(base.z + (rng.nextFloat() - 0.5) * 3.5, worldMin, worldMax);
              const oh = TerrainEngine.getHeight(ox, oz);
              if (oh < TerrainEngine.WATER_LEVEL + 0.35) continue;
              const childId = `wild_${base.kind.toLowerCase()}_gen_${Math.round(nextAge * 10)}_${births}_${100 + rng.nextInt(900)}`;
              newOffspring.push({
                id: childId,
                kind: base.kind,
                category: base.category,
                x: ox,
                z: oz,
                y: oh,
                targetX: ox,
                targetZ: oz,
                facingDeg: rng.nextFloat() * 360,
                health: Math.round(base.maxHealth * 0.65),
                maxHealth: base.maxHealth,
                stamina: 100,
                habitat: base.habitat,
                herdId: base.herdId,
                ownerId: base.ownerId === 'hero' ? null : base.ownerId,
                behaviorState: 'IDLE',
                animState: 'IDLE',
                stateTimer: 2,
                ageDays: 0.2,
                lifecycleStage: AnimalLifecycleStage.BORN,
                hunger: 85,
                thirst: 85,
                sex: rng.nextFloat() < 0.5 ? 'F' : 'M',
                isPregnant: false,
                gestationDaysRemaining: 0,
                reproductionCooldownDays: spec.sexualMaturityDays,
                deadDays: 0,
                territoryX: base.territoryX ?? base.x,
                territoryZ: base.territoryZ ?? base.z,
                parentId: base.id,
                diseaseState: null,
                causeOfDeath: null,
              });
              births++;
            }
          }
        }
      } else if (
        base.sex === 'F' &&
        nextAge >= spec.sexualMaturityDays &&
        nextAge < spec.seniorAgeDays &&
        cooldown <= 0 &&
        spec.reproductionSeasons.includes(season) &&
        underCap &&
        nextHunger >= 55 &&
        nextThirst >= 55 &&
        (!base.diseaseState || base.diseaseState.stage === DiseaseStage.IMMUNE)
      ) {
        const hasMate = liveAnimals.some(
          (m) =>
            m.id !== base.id &&
            !killedPreyReasons.has(m.id) &&
            !naturalDeadIds.has(m.id) &&
            m.kind === base.kind &&
            (m.sex ?? 'M') === 'M' &&
            m.ageDays >= spec.sexualMaturityDays &&
            Math.hypot(m.x - base.x, m.z - base.z) <= 32
        );
        if (hasMate && rng.nextFloat() < 0.45 * deltaDays) {
          isPregnant = true;
          gestationRemaining = spec.gestationDays;
        }
      }

      // Statistical territory migration if local cell food, water, or carrying capacity is critically depleted
      let nextX = base.x;
      let nextZ = base.z;
      let nextY = base.y;
      if (
        (nextHunger < 35 || nextThirst < 38 || cellAnimalCount > cellCap) &&
        rng.nextFloat() < 0.35 * deltaDays
      ) {
        const worldMin = TerrainEngine.WORLD_MIN + 6;
        const worldMax = TerrainEngine.WORLD_MAX - 6;
        let bestX = base.x;
        let bestZ = base.z;
        let bestH = base.y;
        let found = false;
        const attempts = nextThirst < 38 ? 4 : 1;
        let bestElevation = Infinity;
        for (let a = 0; a < attempts; a++) {
          const ang = rng.nextFloat() * Math.PI * 2;
          const candX = clamp(base.x + Math.cos(ang) * 14, worldMin, worldMax);
          const candZ = clamp(base.z + Math.sin(ang) * 14, worldMin, worldMax);
          const candH = TerrainEngine.getHeight(candX, candZ);
          if (candH > TerrainEngine.WATER_LEVEL + 0.4) {
            if (!found || (nextThirst < 38 && candH < bestElevation)) {
              bestX = candX;
              bestZ = candZ;
              bestH = candH;
              bestElevation = candH;
              found = true;
            }
          }
        }
        if (found) {
          nextX = bestX;
          nextZ = bestZ;
          nextY = bestH;
        }
      }

      surviving.push({
        ...base,
        x: nextX,
        z: nextZ,
        y: nextY,
        ageDays: nextAge,
        lifecycleStage: stageForAnimalAge(base.kind, nextAge, nextHealth),
        hunger: nextHunger,
        thirst: nextThirst,
        health: nextHealth,
        isPregnant,
        gestationDaysRemaining: gestationRemaining,
        reproductionCooldownDays: cooldown,
      });
    }

    // Post-loop predation reconciliation: ensure prey killed after their own turn in `surviving`
    // are converted to DEAD carcasses, never double-counted, and cannot leave same-tick offspring.
    const reconciledSurviving: WildlifeEntity[] = [];
    const seenOutputIds = new Set<string>();
    let reconciledPredationDeaths = 0;

    for (const entry of surviving) {
      if (seenOutputIds.has(entry.id)) continue;
      seenOutputIds.add(entry.id);

      const predationReason = killedPreyReasons.get(entry.id);
      if (predationReason && !naturalDeadIds.has(entry.id)) {
        reconciledPredationDeaths++;
        reconciledSurviving.push({
          ...entry,
          health: 0,
          lifecycleStage: AnimalLifecycleStage.DEAD,
          behaviorState: 'REST',
          animState: 'DEATH',
          deadDays: 0,
          isPregnant: false,
          gestationDaysRemaining: 0,
          causeOfDeath: predationReason,
        });
      } else {
        reconciledSurviving.push(entry);
      }
    }

    deaths += reconciledPredationDeaths;

    const validOffspring: WildlifeEntity[] = [];
    for (const child of newOffspring) {
      if (
        child.parentId &&
        (killedPreyReasons.has(child.parentId) || naturalDeadIds.has(child.parentId))
      ) {
        continue;
      }
      let finalId = child.id;
      let suffix = 1;
      while (seenOutputIds.has(finalId)) {
        finalId = `${child.id}_${suffix++}`;
      }
      seenOutputIds.add(finalId);
      validOffspring.push(finalId === child.id ? child : { ...child, id: finalId });
    }
    births = validOffspring.length;

    const nextPlants = plants.map((pl) => {
      const dmg = plantDamage.get(pl.id);
      if (!dmg) return pl;
      return {
        ...pl,
        herbivoreDamage: clamp(pl.herbivoreDamage + dmg, 0, 100),
      };
    });

    const nextCells = cells.map((c) => {
      const org = cellOrganicGain.get(c.key);
      if (!org) return c;
      return {
        ...c,
        organicMatter: clamp(c.organicMatter + org, 0, 100),
      };
    });

    if (births > 0) {
      events.push(`${births} anak satwa baru lahir di ekosistem lembah.`);
    }

    return {
      wildlife: [...reconciledSurviving, ...validOffspring],
      cells: nextCells,
      plants: nextPlants,
      grassPatches: Array.from(grassMap.values()),
      births,
      deaths,
      events,
    };
  },
};
