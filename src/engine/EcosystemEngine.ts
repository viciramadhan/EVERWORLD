import {
  ECO_CELL_SIZE,
  ECO_GRID_COLS,
  ECO_GRID_ROWS,
  ECO_WORLD_MIN,
  EcosystemCell,
  GrassPatchStats,
  PlantEntity,
  PlantLifecycleStage,
} from '../model/lifeModels';
import { Building, Season, WeatherType } from '../model/worldModels';
import { WildlifeEntity } from '../model/blueprintModels';
import { TerrainBiome, TerrainEngine } from './terrainEngine';

export function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

export function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export const EcosystemEngine = {
  getCellCoords(x: number, z: number): [number, number] {
    const gx = Math.max(0, Math.min(ECO_GRID_COLS - 1, Math.floor((x - ECO_WORLD_MIN) / ECO_CELL_SIZE)));
    const gz = Math.max(0, Math.min(ECO_GRID_ROWS - 1, Math.floor((z - ECO_WORLD_MIN) / ECO_CELL_SIZE)));
    return [gx, gz];
  },

  getCellKey(x: number, z: number): string {
    const [gx, gz] = this.getCellCoords(x, z);
    return `cell_${gx}_${gz}`;
  },

  getCellByPoint(cells: EcosystemCell[], x: number, z: number): EcosystemCell | undefined {
    const key = this.getCellKey(x, z);
    return cells.find((c) => c.key === key) ?? cells[0];
  },

  computeClimate(season: Season, weather: WeatherType): { temperatureC: number; rainfallMmPerDay: number; sunlight: number } {
    let baseTemp = 21;
    let baseRain = 3.5;
    let baseSun = 0.85;

    switch (season) {
      case Season.SEMI:
        baseTemp = 21;
        baseRain = 5.0;
        baseSun = 0.85;
        break;
      case Season.PANAS:
        baseTemp = 30;
        baseRain = 1.6;
        baseSun = 1.0;
        break;
      case Season.GUGUR:
        baseTemp = 17;
        baseRain = 4.2;
        baseSun = 0.72;
        break;
      case Season.DINGIN:
        baseTemp = 6;
        baseRain = 3.0;
        baseSun = 0.55;
        break;
    }

    if (weather === WeatherType.HUJAN) {
      baseTemp -= 2.5;
      baseRain += 14.0;
      baseSun *= 0.55;
    } else if (weather === WeatherType.BADAI_PETIR) {
      baseTemp -= 4.0;
      baseRain += 28.0;
      baseSun *= 0.35;
    } else if (weather === WeatherType.KABUT) {
      baseTemp -= 1.5;
      baseRain += 1.0;
      baseSun *= 0.65;
    } else {
      baseRain *= 0.25;
    }

    return {
      temperatureC: baseTemp,
      rainfallMmPerDay: Math.max(0, baseRain),
      sunlight: clamp01(baseSun),
    };
  },

  createInitialCells(buildings: Building[]): EcosystemCell[] {
    const cells: EcosystemCell[] = [];
    for (let gz = 0; gz < ECO_GRID_ROWS; gz++) {
      for (let gx = 0; gx < ECO_GRID_COLS; gx++) {
        const centerX = ECO_WORLD_MIN + (gx + 0.5) * ECO_CELL_SIZE;
        const centerZ = ECO_WORLD_MIN + (gz + 0.5) * ECO_CELL_SIZE;
        const elevation = TerrainEngine.getHeight(centerX, centerZ);
        const slope = TerrainEngine.getSlope(centerX, centerZ);
        const biome = TerrainEngine.getBiome(centerX, centerZ);

        // Estimate river/lake/cove/creek proximity across the full expanded world
        const riverCenterX = -20 + Math.sin(centerZ * 0.055) * 6.5;
        const riverDist = Math.abs(centerX - riverCenterX);
        const lakeDist = Math.hypot(centerX - 10, centerZ - 44);
        let minWaterDist = Math.min(riverDist, lakeDist);
        if (elevation <= TerrainEngine.WATER_LEVEL + 0.15) {
          minWaterDist = 0;
        } else {
          // Probe 8 directions at 12m and 24m radii to detect coastal coves & outer creeks
          for (let r = 12; r <= 24; r += 12) {
            for (let k = 0; k < 8; k++) {
              const ang = (k * Math.PI) / 4;
              const px = centerX + Math.cos(ang) * r;
              const pz = centerZ + Math.sin(ang) * r;
              if (TerrainEngine.getHeight(px, pz) <= TerrainEngine.WATER_LEVEL + 0.1) {
                minWaterDist = Math.min(minWaterDist, r);
              }
            }
          }
        }
        const waterProximity = clamp01(1 - minWaterDist / 36);

        const nearbyBuildings = buildings.filter(
          (b) => Math.hypot(b.x - centerX, b.z - centerZ) <= ECO_CELL_SIZE * 0.75
        ).length;

        const baselineCanopy =
          biome === TerrainBiome.FOREST
            ? 0.78
            : biome === TerrainBiome.HIGHLAND
              ? 0.48
              : biome === TerrainBiome.VALLEY
                ? 0.38
                : biome === TerrainBiome.BEACH
                  ? 0.18
                  : biome === TerrainBiome.MOUNTAIN
                    ? 0.14
                    : 0.05;

        const initialFertility =
          biome === TerrainBiome.VALLEY
            ? 0.82
            : biome === TerrainBiome.FOREST
              ? 0.78
              : biome === TerrainBiome.BEACH
                ? 0.42
                : biome === TerrainBiome.HIGHLAND
                  ? 0.54
                  : biome === TerrainBiome.MOUNTAIN
                    ? 0.28
                    : 0.5;

        const initialMoisture = clamp01(
          0.32 +
            waterProximity * 0.48 +
            (biome === TerrainBiome.FOREST ? 0.12 : 0) -
            (biome === TerrainBiome.MOUNTAIN ? 0.14 : 0)
        );

        const vegDensity = clamp01(baselineCanopy * 0.7 + (biome === TerrainBiome.VALLEY ? 0.35 : 0.15));
        const rootStability = clamp01(baselineCanopy * 0.65 + vegDensity * 0.35);
        const erosionRisk = clamp01(slope * 0.65 + (1 - rootStability) * 0.35);
        const humanDisturbance = clamp01(nearbyBuildings * 0.12);

        cells.push({
          key: `cell_${gx}_${gz}`,
          gx,
          gz,
          centerX,
          centerZ,
          biome,
          elevation,
          slope,
          waterProximity,
          vegetationDensity: vegDensity,
          treeCanopy: baselineCanopy,
          baselineCanopy,
          soilFertility: initialFertility,
          soilMoisture: initialMoisture,
          erosionRisk,
          waterAvailability: clamp01(0.35 + waterProximity * 0.65),
          waterQuality: clamp01(0.95 - humanDisturbance * 0.15),
          biodiversityIndex: clamp01(0.55 + baselineCanopy * 0.28 + waterProximity * 0.15 - humanDisturbance * 0.2),
          organicMatter: biome === TerrainBiome.FOREST ? 55 : biome === TerrainBiome.VALLEY ? 42 : 24,
          temperatureC: 21 - Math.max(0, elevation) * 0.6,
          sunlightFactor: clamp01(0.95 - baselineCanopy * 0.25),
          humanDisturbance,
          pollutionLevel: clamp01(nearbyBuildings * 0.04),
          carryingCapacity: Math.max(
            4,
            Math.round(8 + vegDensity * 14 + waterProximity * 6 - nearbyBuildings * 1.1)
          ),
          fuelLoad: clamp01(baselineCanopy * 0.55 + vegDensity * 0.25),
          rootStability,
          localExtinctionSpecies: [],
        });
      }
    }
    return cells;
  },

  stepEcosystem(params: {
    cells: EcosystemCell[];
    plants: PlantEntity[];
    grassPatches: GrassPatchStats[];
    wildlife: WildlifeEntity[];
    buildings: Building[];
    season: Season;
    weather: WeatherType;
    deltaDays: number;
    hasIrrigationTech: boolean;
  }): { cells: EcosystemCell[]; biodiversityScore: number; recentEvents: string[] } {
    const {
      cells,
      plants,
      grassPatches,
      wildlife,
      buildings,
      season,
      weather,
      deltaDays,
      hasIrrigationTech,
    } = params;

    const climate = this.computeClimate(season, weather);
    const events: string[] = [];

    // Group plants, grass, wildlife, buildings by cellKey for O(N) spatial pass
    const plantsByCell = new Map<string, PlantEntity[]>();
    for (const pl of plants) {
      const arr = plantsByCell.get(pl.cellKey);
      if (arr) arr.push(pl);
      else plantsByCell.set(pl.cellKey, [pl]);
    }

    const grassByCell = new Map<string, GrassPatchStats>();
    for (const gp of grassPatches) {
      grassByCell.set(gp.cellKey, gp);
    }

    const animalsByCell = new Map<string, WildlifeEntity[]>();
    for (const w of wildlife) {
      if (w.health <= 0 || w.lifecycleStage === 'DEAD' || w.lifecycleStage === 'DECOMPOSING') continue;
      const key = this.getCellKey(w.x, w.z);
      const arr = animalsByCell.get(key);
      if (arr) arr.push(w);
      else animalsByCell.set(key, [w]);
    }

    const bldCountByCell = new Map<string, number>();
    for (const b of buildings) {
      const key = this.getCellKey(b.x, b.z);
      bldCountByCell.set(key, (bldCountByCell.get(key) ?? 0) + 1);
    }

    let bioSum = 0;

    const nextCells = cells.map((cell) => {
      const cellPlants = plantsByCell.get(cell.key) ?? [];
      const livePlants = cellPlants.filter(
        (p) =>
          p.stage !== PlantLifecycleStage.DEAD &&
          p.stage !== PlantLifecycleStage.DECOMPOSING
      );
      const liveTrees = livePlants.filter((p) => p.speciesId.startsWith('TREE_'));
      const gp = grassByCell.get(cell.key);
      const cellAnimals = animalsByCell.get(cell.key) ?? [];
      const bldCount = bldCountByCell.get(cell.key) ?? 0;

      // Canopy & vegetation density reflect live plants + grass patches
      const targetCanopy =
        cellPlants.length > 0
          ? clamp01(
              liveTrees.reduce(
                (acc, t) => acc + (0.04 + t.maturityProgress * 0.14) * (t.health / 100),
                0
              )
            )
          : cell.treeCanopy;

      const treeCanopy = clamp01(cell.treeCanopy + (targetCanopy - cell.treeCanopy) * Math.min(1, deltaDays * 0.45));
      const grassCov = gp ? gp.coverage : 0.45;
      const shrubContrib = clamp01(
        livePlants.filter((p) => !p.speciesId.startsWith('TREE_')).length * 0.04
      );
      const vegetationDensity = clamp01(treeCanopy * 0.48 + grassCov * 0.36 + shrubContrib * 0.16);

      // Soil moisture balance: rainfall + water proximity + canopy shade - evaporation/drainage
      const rainInfiltration =
        (climate.rainfallMmPerDay / 32) * (0.45 + treeCanopy * 0.4 + vegetationDensity * 0.2);
      const evapRate =
        Math.max(0.02, (climate.temperatureC / 38) * 0.14 * (1.15 - treeCanopy * 0.45));
      const irrigationBonus = hasIrrigationTech && cell.humanDisturbance > 0.05 ? 0.05 : 0;
      const soilMoisture = clamp01(
        cell.soilMoisture + (rainInfiltration + irrigationBonus - evapRate + cell.waterProximity * 0.06) * deltaDays
      );

      // Soil fertility: nutrient uptake vs natural mineralization & organic matter decay
      const mineralReturn = clamp01(cell.organicMatter / 100) * 0.035;
      const uptake = vegetationDensity * 0.014;
      const erosionFertilityLoss = cell.erosionRisk * 0.015;
      const soilFertility = clamp01(
        cell.soilFertility + (mineralReturn - uptake - erosionFertilityLoss) * deltaDays
      );

      // Root stability & erosion risk
      const rootStability = clamp01(treeCanopy * 0.55 + grassCov * 0.35 + shrubContrib * 0.1);
      const rainErosionFactor = climate.rainfallMmPerDay > 12 ? (climate.rainfallMmPerDay - 10) / 25 : 0;
      const rawErosion =
        cell.slope * 0.42 +
        (1 - rootStability) * 0.45 +
        rainErosionFactor * (1 - rootStability) * 0.45 +
        cell.humanDisturbance * 0.18;
      const erosionRisk = clamp01(cell.erosionRisk + (clamp01(rawErosion) - cell.erosionRisk) * Math.min(1, deltaDays * 0.5));

      // Water availability & quality
      const waterAvailability = clamp01(
        cell.waterProximity * 0.58 + soilMoisture * 0.32 + rainInfiltration * 0.15
      );
      const naturalFiltration = vegetationDensity * 0.035;
      const sedimentPollution = erosionRisk * rainErosionFactor * 0.08 + cell.pollutionLevel * 0.04;
      const waterQuality = clamp01(
        cell.waterQuality + (naturalFiltration - sedimentPollution) * deltaDays
      );

      // Natural pollution & disturbance slow recovery when left alone
      const targetDisturbance = clamp01(bldCount * 0.11);
      const humanDisturbance = clamp01(
        cell.humanDisturbance + (targetDisturbance - cell.humanDisturbance) * Math.min(1, deltaDays * 0.08)
      );
      const pollutionLevel = clamp01(
        cell.pollutionLevel + (bldCount * 0.005 - vegetationDensity * 0.025) * deltaDays
      );

      // Biodiversity reflects multi-species presence, vegetation cover, clean water, low disturbance
      const uniqueAnimalKinds = new Set(cellAnimals.map((a) => a.kind)).size;
      const uniquePlantSpecies = new Set(livePlants.map((p) => p.speciesId)).size;
      const speciesDiversity = clamp01((uniqueAnimalKinds + uniquePlantSpecies) / 8);
      const biodiversityIndex = clamp01(
        vegetationDensity * 0.35 +
          waterQuality * 0.2 +
          speciesDiversity * 0.3 +
          (1 - humanDisturbance) * 0.15
      );

      // Carrying capacity responds dynamically to food, water, habitat quality
      const carryingCapacity = Math.max(
        2,
        Math.round(
          (4 + vegetationDensity * 14 + waterAvailability * 6) *
            (1 - humanDisturbance * 0.35) *
            (0.6 + soilFertility * 0.4)
        )
      );

      // Wildfire fuel load increases when dry vegetation & dead matter accumulate
      const dryness = clamp01(1 - soilMoisture);
      const fuelLoad = clamp01(
        vegetationDensity * 0.45 + (cell.organicMatter / 100) * 0.3 + dryness * 0.35
      );

      const cellTemp = climate.temperatureC - Math.max(0, cell.elevation) * 0.55 - treeCanopy * 2.4;
      const sunlightFactor = clamp01(climate.sunlight * (1 - treeCanopy * 0.32));

      // Detect local recovery or degradation transitions
      const extinct = [...cell.localExtinctionSpecies];
      if (vegetationDensity < 0.08 && cell.vegetationDensity >= 0.08) {
        events.push(`Degradasi vegetasi parah terdeteksi di sektor (${cell.gx}, ${cell.gz}).`);
      } else if (vegetationDensity > 0.35 && cell.vegetationDensity <= 0.18) {
        events.push(`Suksesi alami memulihkan tutupan hijau di sektor (${cell.gx}, ${cell.gz}).`);
      }

      bioSum += biodiversityIndex;

      return {
        ...cell,
        vegetationDensity,
        treeCanopy,
        soilFertility,
        soilMoisture,
        erosionRisk,
        waterAvailability,
        waterQuality,
        biodiversityIndex,
        humanDisturbance,
        pollutionLevel,
        carryingCapacity,
        fuelLoad,
        rootStability,
        temperatureC: cellTemp,
        sunlightFactor,
        localExtinctionSpecies: extinct,
      };
    });

    const biodiversityScore = nextCells.length > 0 ? Math.round((bioSum / nextCells.length) * 100) : 50;
    return {
      cells: nextCells,
      biodiversityScore,
      recentEvents: events,
    };
  },
};
