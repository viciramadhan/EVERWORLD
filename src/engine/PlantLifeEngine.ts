import {
  DiseaseStage,
  ECO_CELL_SIZE,
  ECO_GRID_COLS,
  ECO_GRID_ROWS,
  ECO_WORLD_MIN,
  EcosystemCell,
  GrassPatchStats,
  PlantEntity,
  PlantLifecycleStage,
  PlantSpeciesId,
  PlantSpeciesParams,
} from '../model/lifeModels';
import {
  Building,
  BuildingType,
  RESOURCE_NODE_META,
  ResourceNode,
  ResourceNodeType,
  Season,
} from '../model/worldModels';
import { EcosystemEngine, clamp, clamp01 } from './EcosystemEngine';
import { SeededRandom, hashString } from './prng';
import { TerrainBiome, TerrainEngine } from './terrainEngine';

export const PLANT_SPECIES_CATALOG: Record<PlantSpeciesId, PlantSpeciesParams> = {
  [PlantSpeciesId.TREE_OAK]: {
    id: PlantSpeciesId.TREE_OAK,
    displayName: 'Pohon Ek Lembah',
    growthRate: 0.08,
    waterRequirement: 0.45,
    lightRequirement: 0.65,
    nutrientRequirement: 0.5,
    preferredTempC: 20,
    tempToleranceC: 15,
    preferredSeasons: [Season.SEMI, Season.PANAS],
    maxLifespanDays: 420,
    reproductionAgeDays: 48,
    seedProduction: 3,
    diseaseResistance: 0.78,
    droughtTolerance: 0.65,
    habitats: [TerrainBiome.VALLEY, TerrainBiome.FOREST],
    isCrop: false,
    isTree: true,
    requiresPollination: false,
    biomassMax: 100,
  },
  [PlantSpeciesId.TREE_PINE]: {
    id: PlantSpeciesId.TREE_PINE,
    displayName: 'Pinus Dataran Tinggi',
    growthRate: 0.07,
    waterRequirement: 0.35,
    lightRequirement: 0.6,
    nutrientRequirement: 0.38,
    preferredTempC: 14,
    tempToleranceC: 18,
    preferredSeasons: [Season.SEMI, Season.GUGUR, Season.DINGIN],
    maxLifespanDays: 480,
    reproductionAgeDays: 55,
    seedProduction: 3,
    diseaseResistance: 0.84,
    droughtTolerance: 0.78,
    habitats: [TerrainBiome.HIGHLAND, TerrainBiome.FOREST, TerrainBiome.MOUNTAIN],
    isCrop: false,
    isTree: true,
    requiresPollination: false,
    biomassMax: 95,
  },
  [PlantSpeciesId.TREE_BIRCH]: {
    id: PlantSpeciesId.TREE_BIRCH,
    displayName: 'Betula Tepi Sungai',
    growthRate: 0.1,
    waterRequirement: 0.55,
    lightRequirement: 0.7,
    nutrientRequirement: 0.52,
    preferredTempC: 19,
    tempToleranceC: 14,
    preferredSeasons: [Season.SEMI, Season.PANAS],
    maxLifespanDays: 360,
    reproductionAgeDays: 42,
    seedProduction: 3,
    diseaseResistance: 0.72,
    droughtTolerance: 0.5,
    habitats: [TerrainBiome.FOREST, TerrainBiome.VALLEY, TerrainBiome.BEACH],
    isCrop: false,
    isTree: true,
    requiresPollination: false,
    biomassMax: 85,
  },
  [PlantSpeciesId.TREE_PALM]: {
    id: PlantSpeciesId.TREE_PALM,
    displayName: 'Palem Pesisir',
    growthRate: 0.09,
    waterRequirement: 0.5,
    lightRequirement: 0.85,
    nutrientRequirement: 0.35,
    preferredTempC: 27,
    tempToleranceC: 12,
    preferredSeasons: [Season.PANAS, Season.SEMI],
    maxLifespanDays: 340,
    reproductionAgeDays: 45,
    seedProduction: 2,
    diseaseResistance: 0.75,
    droughtTolerance: 0.72,
    habitats: [TerrainBiome.BEACH, TerrainBiome.VALLEY],
    isCrop: false,
    isTree: true,
    requiresPollination: false,
    biomassMax: 80,
  },
  [PlantSpeciesId.CROP_WHEAT]: {
    id: PlantSpeciesId.CROP_WHEAT,
    displayName: 'Gandum Budidaya',
    growthRate: 0.32,
    waterRequirement: 0.55,
    lightRequirement: 0.78,
    nutrientRequirement: 0.65,
    preferredTempC: 22,
    tempToleranceC: 13,
    preferredSeasons: [Season.SEMI, Season.PANAS],
    maxLifespanDays: 65,
    reproductionAgeDays: 18,
    seedProduction: 4,
    diseaseResistance: 0.58,
    droughtTolerance: 0.38,
    habitats: [TerrainBiome.VALLEY],
    isCrop: true,
    isTree: false,
    requiresPollination: false,
    biomassMax: 30,
  },
  [PlantSpeciesId.BUSH_BERRY]: {
    id: PlantSpeciesId.BUSH_BERRY,
    displayName: 'Semak Buah Liar',
    growthRate: 0.22,
    waterRequirement: 0.48,
    lightRequirement: 0.65,
    nutrientRequirement: 0.45,
    preferredTempC: 20,
    tempToleranceC: 14,
    preferredSeasons: [Season.SEMI, Season.PANAS, Season.GUGUR],
    maxLifespanDays: 140,
    reproductionAgeDays: 22,
    seedProduction: 3,
    diseaseResistance: 0.7,
    droughtTolerance: 0.52,
    habitats: [TerrainBiome.VALLEY, TerrainBiome.FOREST, TerrainBiome.HIGHLAND],
    isCrop: false,
    isTree: false,
    requiresPollination: true,
    biomassMax: 35,
  },
  [PlantSpeciesId.HERB_FLOWER]: {
    id: PlantSpeciesId.HERB_FLOWER,
    displayName: 'Herbal & Bunga Liar',
    growthRate: 0.28,
    waterRequirement: 0.44,
    lightRequirement: 0.7,
    nutrientRequirement: 0.48,
    preferredTempC: 21,
    tempToleranceC: 13,
    preferredSeasons: [Season.SEMI, Season.PANAS],
    maxLifespanDays: 95,
    reproductionAgeDays: 16,
    seedProduction: 4,
    diseaseResistance: 0.66,
    droughtTolerance: 0.45,
    habitats: [TerrainBiome.VALLEY, TerrainBiome.FOREST, TerrainBiome.BEACH],
    isCrop: false,
    isTree: false,
    requiresPollination: true,
    biomassMax: 22,
  },
  [PlantSpeciesId.GRASS_PATCH]: {
    id: PlantSpeciesId.GRASS_PATCH,
    displayName: 'Padang Rumput',
    growthRate: 0.38,
    waterRequirement: 0.36,
    lightRequirement: 0.6,
    nutrientRequirement: 0.32,
    preferredTempC: 20,
    tempToleranceC: 18,
    preferredSeasons: [Season.SEMI, Season.PANAS, Season.GUGUR],
    maxLifespanDays: 120,
    reproductionAgeDays: 12,
    seedProduction: 5,
    diseaseResistance: 0.85,
    droughtTolerance: 0.68,
    habitats: [TerrainBiome.VALLEY, TerrainBiome.FOREST, TerrainBiome.HIGHLAND, TerrainBiome.BEACH],
    isCrop: false,
    isTree: false,
    requiresPollination: false,
    biomassMax: 100,
  },
};

function speciesForNode(node: ResourceNode): PlantSpeciesId | null {
  switch (node.type) {
    case ResourceNodeType.TREE: {
      const b = TerrainEngine.getBiome(node.x, node.z);
      if (b === TerrainBiome.HIGHLAND || b === TerrainBiome.MOUNTAIN) return PlantSpeciesId.TREE_PINE;
      if (b === TerrainBiome.BEACH) return PlantSpeciesId.TREE_PALM;
      if (Math.abs(Math.trunc(node.x + node.z)) % 3 === 0) return PlantSpeciesId.TREE_BIRCH;
      return PlantSpeciesId.TREE_OAK;
    }
    case ResourceNodeType.SHRUB:
      return PlantSpeciesId.BUSH_BERRY;
    case ResourceNodeType.HERB_PATCH:
      return PlantSpeciesId.HERB_FLOWER;
    default:
      return null;
  }
}

export const PlantLifeEngine = {
  createInitialPlants(
    nodes: ResourceNode[],
    buildings: Building[],
    rng: SeededRandom
  ): { plants: PlantEntity[]; grassPatches: GrassPatchStats[] } {
    const plants: PlantEntity[] = [];

    for (const node of nodes) {
      const speciesId = speciesForNode(node);
      if (!speciesId) continue;
      const spec = PLANT_SPECIES_CATALOG[speciesId];
      const cellKey = EcosystemEngine.getCellKey(node.x, node.z);
      const roll = rng.nextFloat();
      const stage =
        roll < 0.14
          ? PlantLifecycleStage.YOUNG
          : roll < 0.55
            ? PlantLifecycleStage.MATURE
            : roll < 0.8
              ? PlantLifecycleStage.FLOWERING
              : PlantLifecycleStage.FRUITING;
      const maturityProgress =
        stage === PlantLifecycleStage.YOUNG ? 0.55 + rng.nextFloat() * 0.25 : 1.0;

      plants.push({
        id: `pl_${node.id}`,
        speciesId,
        x: node.x,
        z: node.z,
        cellKey,
        stage,
        ageDays:
          stage === PlantLifecycleStage.YOUNG
            ? spec.reproductionAgeDays * 0.5
            : spec.reproductionAgeDays + rng.nextFloat() * 40,
        maturityProgress,
        health: 85 + rng.nextFloat() * 15,
        hydration: 0.72,
        nutrients: 0.72,
        pollinationLevel: stage === PlantLifecycleStage.FRUITING ? 0.85 : 0.4,
        fruitYield: stage === PlantLifecycleStage.FRUITING ? 2 : 0,
        seedBank: 1,
        biomass: spec.biomassMax * maturityProgress,
        herbivoreDamage: 0,
        decomposedProgress: 0,
        diseaseState: null,
        linkedNodeId: node.id,
        scale: node.scale,
        generation: 1,
      });
    }

    // Add managed Wheat crop plants around FARM buildings
    for (const farm of buildings) {
      if (farm.type !== BuildingType.FARM) continue;
      const cellKey = EcosystemEngine.getCellKey(farm.x, farm.z);
      for (let i = 0; i < 3; i++) {
        const ox = (i - 1) * 1.8;
        plants.push({
          id: `pl_crop_${farm.id}_${i}`,
          speciesId: PlantSpeciesId.CROP_WHEAT,
          x: farm.x + ox,
          z: farm.z,
          cellKey,
          stage: i === 2 ? PlantLifecycleStage.FRUITING : PlantLifecycleStage.MATURE,
          ageDays: 20 + i * 6,
          maturityProgress: 1.0,
          health: 92,
          hydration: 0.75,
          nutrients: 0.75,
          pollinationLevel: 0.7,
          fruitYield: i === 2 ? 3 : 1,
          seedBank: 2,
          biomass: PLANT_SPECIES_CATALOG[PlantSpeciesId.CROP_WHEAT].biomassMax,
          herbivoreDamage: 0,
          decomposedProgress: 0,
          diseaseState: null,
          linkedNodeId: null,
          scale: 1,
          generation: 1,
        });
      }
    }

    // Statistical grass patch state per ecosystem cell (never individual grass blade entities)
    const grassPatches: GrassPatchStats[] = [];
    for (let gz = 0; gz < ECO_GRID_ROWS; gz++) {
      for (let gx = 0; gx < ECO_GRID_COLS; gx++) {
        const cx = ECO_WORLD_MIN + (gx + 0.5) * ECO_CELL_SIZE;
        const cz = ECO_WORLD_MIN + (gz + 0.5) * ECO_CELL_SIZE;
        const biome = TerrainEngine.getBiome(cx, cz);
        const cov =
          biome === TerrainBiome.VALLEY
            ? 0.82
            : biome === TerrainBiome.FOREST
              ? 0.68
              : biome === TerrainBiome.HIGHLAND
                ? 0.56
                : biome === TerrainBiome.BEACH
                  ? 0.25
                  : biome === TerrainBiome.MOUNTAIN
                    ? 0.16
                    : 0.05;
        grassPatches.push({
          cellKey: `cell_${gx}_${gz}`,
          coverage: cov,
          biomass: cov * 100,
          seedBank: 6,
          moistureStress: 0,
          grazingPressure: 0.08,
        });
      }
    }

    return { plants, grassPatches };
  },

  /**
   * Advances individual plants + statistical grass patches + syncs resource nodes + returns decomposed organic matter
   */
  stepPlants(params: {
    plants: PlantEntity[];
    grassPatches: GrassPatchStats[];
    cells: EcosystemCell[];
    resourceNodes: ResourceNode[];
    season: Season;
    pollinatorCount: number;
    deltaDays: number;
    rng: SeededRandom;
  }): {
    plants: PlantEntity[];
    grassPatches: GrassPatchStats[];
    cells: EcosystemCell[];
    resourceNodes: ResourceNode[];
    seedsSprouted: number;
    cropYieldProduced: number;
    events: string[];
  } {
    const {
      plants,
      grassPatches,
      cells,
      resourceNodes,
      season,
      pollinatorCount,
      deltaDays,
      rng,
    } = params;

    if (deltaDays <= 0) {
      return {
        plants,
        grassPatches,
        cells,
        resourceNodes,
        seedsSprouted: 0,
        cropYieldProduced: 0,
        events: [],
      };
    }

    const cellMap = new Map<string, EcosystemCell>();
    for (const c of cells) cellMap.set(c.key, c);

    const pollinatorFactor = clamp(pollinatorCount / 650, 0.15, 1.35);
    const cellOrganicGain = new Map<string, number>();
    const cellNutrientDraw = new Map<string, number>();
    const newSprouts: PlantEntity[] = [];
    const events: string[] = [];
    let seedsSprouted = 0;
    let cropYieldProduced = 0;

    // 1. Step grass patches statistically
    const nextGrassPatches: GrassPatchStats[] = grassPatches.map((gp) => {
      const cell = cellMap.get(gp.cellKey);
      if (!cell || cell.biome === TerrainBiome.WATER) return gp;
      const spec = PLANT_SPECIES_CATALOG[PlantSpeciesId.GRASS_PATCH];

      const waterMatch = clamp01(cell.soilMoisture / spec.waterRequirement);
      const nutrientMatch = clamp01(cell.soilFertility / spec.nutrientRequirement);
      const seasonMult = spec.preferredSeasons.includes(season) ? 1.15 : 0.45;
      const stress = clamp01(1 - waterMatch);

      let nextCov = gp.coverage;
      if (stress > 0.65) {
        // Drought stress shrinks grass cover
        nextCov = clamp01(nextCov - 0.12 * stress * deltaDays);
      } else {
        const regrow =
          spec.growthRate *
          waterMatch *
          nutrientMatch *
          seasonMult *
          (1 - nextCov * 0.75) *
          deltaDays;
        nextCov = clamp01(nextCov + regrow - gp.grazingPressure * 0.08 * deltaDays);
      }

      // Grass returns slight organic matter on dieback
      if (stress > 0.65) {
        cellOrganicGain.set(gp.cellKey, (cellOrganicGain.get(gp.cellKey) ?? 0) + 1.2 * deltaDays);
      }

      return {
        ...gp,
        coverage: nextCov,
        biomass: nextCov * 100,
        moistureStress: stress,
        grazingPressure: clamp01(gp.grazingPressure * Math.max(0, 1 - deltaDays * 0.4)),
      };
    });

    // 2. Step each plant entity through the 11 lifecycle stages
    const survivingPlants: PlantEntity[] = [];

    for (const pl of plants) {
      const spec = PLANT_SPECIES_CATALOG[pl.speciesId];
      const cell = cellMap.get(pl.cellKey);
      const moisture = cell ? cell.soilMoisture : 0.55;
      const fertility = cell ? cell.soilFertility : 0.6;
      const tempC = cell ? cell.temperatureC : 20;
      const sunlight = cell ? cell.sunlightFactor : 0.8;

      // Decomposing stage returns nutrients/organic matter and removes finished dead plant
      if (pl.stage === PlantLifecycleStage.DECOMPOSING) {
        const nextDecomp = pl.decomposedProgress + 0.35 * deltaDays;
        const organicReturn = spec.biomassMax * 0.28 * Math.min(1, 0.35 * deltaDays);
        cellOrganicGain.set(pl.cellKey, (cellOrganicGain.get(pl.cellKey) ?? 0) + organicReturn);
        if (nextDecomp < 1.0) {
          survivingPlants.push({
            ...pl,
            health: 0,
            fruitYield: 0,
            pollinationLevel: 0,
            decomposedProgress: nextDecomp,
            biomass: Math.max(0, pl.biomass * (1 - 0.35 * deltaDays)),
          });
        } else if (spec.isCrop) {
          // Reseed crops automatically into SEED stage if soil is habitable
          survivingPlants.push({
            ...pl,
            stage: PlantLifecycleStage.SEED,
            ageDays: 0,
            maturityProgress: 0.02,
            health: 90,
            hydration: moisture,
            nutrients: fertility,
            pollinationLevel: 0,
            fruitYield: 0,
            biomass: 1,
            herbivoreDamage: 0,
            decomposedProgress: 0,
            diseaseState: null,
            generation: pl.generation + 1,
          });
        }
        continue;
      }

      // Dead stage transitions to decomposing after brief delay
      if (pl.stage === PlantLifecycleStage.DEAD) {
        const nextDecomp = pl.decomposedProgress + 0.5 * deltaDays;
        survivingPlants.push({
          ...pl,
          health: 0,
          fruitYield: 0,
          pollinationLevel: 0,
          stage:
            nextDecomp >= 0.4
              ? PlantLifecycleStage.DECOMPOSING
              : PlantLifecycleStage.DEAD,
          decomposedProgress: nextDecomp,
        });
        continue;
      }

      // Environmental fitness multipliers
      const waterRatio = clamp(moisture / Math.max(0.15, spec.waterRequirement), 0, 1.3);
      const nutrientRatio = clamp(fertility / Math.max(0.15, spec.nutrientRequirement), 0.15, 1.25);
      const lightRatio = clamp(sunlight / Math.max(0.2, spec.lightRequirement), 0.2, 1.2);
      const tempDiff = Math.abs(tempC - spec.preferredTempC);
      const tempRatio = clamp(1 - Math.max(0, tempDiff - 4) / spec.tempToleranceC, 0.1, 1.0);
      const seasonBoost = spec.preferredSeasons.includes(season) ? 1.15 : 0.6;

      const envSuitability = clamp(
        waterRatio * 0.4 + nutrientRatio * 0.25 + lightRatio * 0.18 + tempRatio * 0.17,
        0,
        1.2
      );

      // Update internal hydration & nutrient reserves
      const nextHydration = clamp01(pl.hydration + (moisture - pl.hydration) * Math.min(1, deltaDays * 1.4));
      const nextNutrients = clamp01(pl.nutrients + (fertility - pl.nutrients) * Math.min(1, deltaDays * 0.9));
      const droughtThreshold = 0.36 * (1 - spec.droughtTolerance * 0.55);
      const droughtStress = nextHydration < droughtThreshold ? (droughtThreshold - nextHydration) / Math.max(0.05, droughtThreshold) : 0;

      const diseasePenalty =
        pl.diseaseState && pl.diseaseState.stage === DiseaseStage.INFECTED ? 10 : 0;
      const herbivorePenalty = pl.herbivoreDamage * 0.15;

      let nextHealth = pl.health;
      if (droughtStress > 0.15) {
        nextHealth -= (8 + 26 * droughtStress) * deltaDays;
      } else if (envSuitability >= 0.55) {
        nextHealth += 7 * envSuitability * deltaDays;
      }
      nextHealth -= (diseasePenalty + herbivorePenalty) * deltaDays;
      nextHealth = clamp(nextHealth, 0, 100);

      const nextHerbDamage = Math.max(0, pl.herbivoreDamage - 4 * deltaDays);
      const nextAge = pl.ageDays + deltaDays;

      let nextStage: PlantLifecycleStage = pl.stage;
      let nextMaturity = pl.maturityProgress;
      let nextPollination = pl.pollinationLevel;
      let nextFruitYield = pl.fruitYield;
      let nextSeedBank = pl.seedBank;

      // Death check
      if (nextHealth <= 0 || nextAge >= spec.maxLifespanDays) {
        nextStage = PlantLifecycleStage.DEAD;
        nextHealth = 0;
        nextFruitYield = 0;
        nextPollination = 0;
      } else if (droughtStress > 0.32 || nextHealth < 38) {
        // Wilting when water-stressed or critically damaged (recoverable if water returns!)
        nextStage = PlantLifecycleStage.WILTING;
      } else {
        // Healthy or recovering progression with natural per-plant micro-variation (0.88..1.14)
        const plantTraitFactor = 0.88 + ((Math.abs(hashString(pl.id)) % 27) / 100);
        const effectiveGrowth =
          spec.growthRate *
          plantTraitFactor *
          envSuitability *
          seasonBoost *
          (nextHealth / 100) *
          deltaDays;

        // Nutrient consumption proportional to growth
        cellNutrientDraw.set(pl.cellKey, (cellNutrientDraw.get(pl.cellKey) ?? 0) + effectiveGrowth * 0.04);

        // If previously wilting and now watered/healthy -> recover to prior developmental stage!
        const currentStage =
          pl.stage === PlantLifecycleStage.WILTING
            ? nextMaturity < 0.25
              ? PlantLifecycleStage.SEEDLING
              : nextMaturity < 0.78
                ? PlantLifecycleStage.YOUNG
                : PlantLifecycleStage.MATURE
            : pl.stage;

        switch (currentStage) {
          case PlantLifecycleStage.SEED: {
            if (moisture >= spec.waterRequirement * 0.55 && tempRatio > 0.35) {
              nextStage = PlantLifecycleStage.GERMINATING;
              nextMaturity = Math.max(nextMaturity, 0.06);
            }
            break;
          }
          case PlantLifecycleStage.GERMINATING: {
            nextMaturity = clamp01(nextMaturity + effectiveGrowth * 0.65);
            if (nextMaturity >= 0.16) {
              nextStage = PlantLifecycleStage.SEEDLING;
            }
            break;
          }
          case PlantLifecycleStage.SEEDLING: {
            nextMaturity = clamp01(nextMaturity + effectiveGrowth * 0.55);
            if (nextMaturity >= 0.38) {
              nextStage = PlantLifecycleStage.YOUNG;
            }
            break;
          }
          case PlantLifecycleStage.YOUNG: {
            nextMaturity = clamp01(nextMaturity + effectiveGrowth * 0.45);
            if (nextMaturity >= 0.92 && nextAge >= spec.reproductionAgeDays * 0.65) {
              nextStage = PlantLifecycleStage.MATURE;
              nextMaturity = 1.0;
            }
            break;
          }
          case PlantLifecycleStage.MATURE: {
            nextMaturity = 1.0;
            if (
              nextAge >= spec.reproductionAgeDays &&
              spec.preferredSeasons.includes(season) &&
              nextHealth >= 60
            ) {
              nextStage = PlantLifecycleStage.FLOWERING;
            } else if (nextAge >= spec.maxLifespanDays * 0.78) {
              nextStage = PlantLifecycleStage.AGING;
            }
            break;
          }
          case PlantLifecycleStage.FLOWERING: {
            const pollGain =
              (spec.requiresPollination ? pollinatorFactor : 0.9) * 0.45 * deltaDays;
            nextPollination = clamp01(nextPollination + pollGain);
            if (nextPollination >= 0.65) {
              nextStage = PlantLifecycleStage.FRUITING;
              nextFruitYield = Math.max(1, Math.round(spec.seedProduction * nextPollination));
              nextSeedBank += spec.seedProduction;
              if (spec.isCrop) cropYieldProduced += nextFruitYield;
            } else if (!spec.preferredSeasons.includes(season)) {
              nextStage = PlantLifecycleStage.MATURE;
            }
            break;
          }
          case PlantLifecycleStage.FRUITING: {
            // Disperse seeds nearby if space exists and ecosystem isn't overcrowded
            if (nextSeedBank > 0 && plants.length + newSprouts.length < 480 && rng.nextFloat() < 0.25 * deltaDays) {
              nextSeedBank -= 1;
              const ang = rng.nextFloat() * Math.PI * 2;
              const dist = 3.5 + rng.nextFloat() * 7.5;
              const worldMin = TerrainEngine.WORLD_MIN + 6;
              const worldMax = TerrainEngine.WORLD_MAX - 6;
              const sx = clamp(pl.x + Math.cos(ang) * dist, worldMin, worldMax);
              const sz = clamp(pl.z + Math.sin(ang) * dist, worldMin, worldMax);
              const sh = TerrainEngine.getHeight(sx, sz);
              const sBiome = TerrainEngine.getBiome(sx, sz);
              if (sh > TerrainEngine.WATER_LEVEL + 0.5 && spec.habitats.includes(sBiome)) {
                const sCellKey = EcosystemEngine.getCellKey(sx, sz);
                newSprouts.push({
                  id: `pl_seed_${pl.speciesId.toLowerCase()}_${Math.round(nextAge * 100)}_${newSprouts.length}`,
                  speciesId: pl.speciesId,
                  x: sx,
                  z: sz,
                  cellKey: sCellKey,
                  stage: PlantLifecycleStage.SEED,
                  ageDays: 0,
                  maturityProgress: 0.02,
                  health: 92,
                  hydration: moisture,
                  nutrients: fertility,
                  pollinationLevel: 0,
                  fruitYield: 0,
                  seedBank: 0,
                  biomass: 1,
                  herbivoreDamage: 0,
                  decomposedProgress: 0,
                  diseaseState: null,
                  linkedNodeId: null,
                  scale: 0.75 + rng.nextFloat() * 0.35,
                  generation: pl.generation + 1,
                });
                seedsSprouted++;
              }
            }

            if (nextAge >= spec.maxLifespanDays * 0.8) {
              nextStage = PlantLifecycleStage.AGING;
            } else if (!spec.preferredSeasons.includes(season)) {
              nextStage = PlantLifecycleStage.MATURE;
              nextPollination = 0;
            }
            break;
          }
          case PlantLifecycleStage.AGING: {
            nextHealth = Math.max(0, nextHealth - 3.5 * deltaDays);
            if (nextAge >= spec.maxLifespanDays || nextHealth <= 0) {
              nextStage = PlantLifecycleStage.DEAD;
              nextHealth = 0;
              nextFruitYield = 0;
              nextPollination = 0;
            }
            break;
          }
          default:
            break;
        }
      }

      const nextBiomass = spec.biomassMax * clamp(nextMaturity * (nextHealth / 100), 0.02, 1);

      survivingPlants.push({
        ...pl,
        stage: nextStage,
        ageDays: nextAge,
        maturityProgress: nextMaturity,
        health: nextHealth,
        hydration: nextHydration,
        nutrients: nextNutrients,
        pollinationLevel: nextPollination,
        fruitYield: nextFruitYield,
        seedBank: nextSeedBank,
        biomass: nextBiomass,
        herbivoreDamage: nextHerbDamage,
      });
    }

    if (seedsSprouted > 0) {
      events.push(`${seedsSprouted} bibit tumbuhan baru berkecambah secara alami.`);
    }

    const allPlants = [...survivingPlants, ...newSprouts];

    // 3. Apply organic matter gain & nutrient draw to ecosystem cells
    const nextCells = cells.map((c) => {
      const orgGain = cellOrganicGain.get(c.key) ?? 0;
      const nutDraw = cellNutrientDraw.get(c.key) ?? 0;
      if (orgGain === 0 && nutDraw === 0) return c;
      return {
        ...c,
        organicMatter: clamp(c.organicMatter + orgGain, 0, 100),
        soilFertility: clamp01(c.soilFertility - nutDraw),
      };
    });

    // 4. Synchronize ResourceNodes with their linked PlantEntity (no flat 45s magic respawn for plants!)
    const plantByNodeId = new Map<string, PlantEntity>();
    for (const pl of allPlants) {
      if (pl.linkedNodeId) plantByNodeId.set(pl.linkedNodeId, pl);
    }

    const nextNodes = resourceNodes.map((node) => {
      const linked = plantByNodeId.get(node.id);
      if (!linked) {
        // Mineral/crystal nodes remain stable unless depleted
        return node;
      }
      if (
        linked.stage === PlantLifecycleStage.DEAD ||
        linked.stage === PlantLifecycleStage.DECOMPOSING
      ) {
        return { ...node, remaining: 0 };
      }
      if (
        linked.stage === PlantLifecycleStage.SEED ||
        linked.stage === PlantLifecycleStage.GERMINATING
      ) {
        return { ...node, remaining: 0, scale: 0.45 };
      }
      if (
        linked.stage === PlantLifecycleStage.SEEDLING ||
        linked.stage === PlantLifecycleStage.YOUNG
      ) {
        return {
          ...node,
          remaining: Math.max(1, Math.round(RESOURCE_NODE_META[node.type].maxAmount * 0.5)),
          scale: Math.max(0.55, linked.scale * (0.5 + linked.maturityProgress * 0.5)),
        };
      }
      // Mature/Flowering/Fruiting plants restore yield proportionally if healthy
      const maxAmt = RESOURCE_NODE_META[node.type].maxAmount;
      const targetAmt =
        linked.stage === PlantLifecycleStage.WILTING
          ? Math.min(node.remaining, 1)
          : Math.max(node.remaining, Math.round(maxAmt * (linked.health / 100)));
      return {
        ...node,
        remaining: Math.min(maxAmt, targetAmt),
        scale: linked.scale,
      };
    });

    return {
      plants: allPlants,
      grassPatches: nextGrassPatches,
      cells: nextCells,
      resourceNodes: nextNodes,
      seedsSprouted,
      cropYieldProduced,
      events,
    };
  },
};
