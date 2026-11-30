import { WildlifeEntity, WildlifeKind } from '../model/blueprintModels';
import {
  AnimalLifecycleStage,
  EcosystemCell,
  MicroOrganismPopulations,
  PlantEntity,
  PlantLifecycleStage,
} from '../model/lifeModels';
import { clamp, clamp01 } from './EcosystemEngine';

export interface FoodWebLink {
  source: string;
  consumer: string;
  efficiency: number; // energy transfer ratio 0..1
  role: 'POLLINATION' | 'GRAZING' | 'PREDATION' | 'SCAVENGING' | 'DECOMPOSITION';
}

export const FOOD_WEB_GRAPH: FoodWebLink[] = [
  { source: 'HERB_FLOWER', consumer: 'POLLINATORS', efficiency: 0.7, role: 'POLLINATION' },
  { source: 'BUSH_BERRY', consumer: 'POLLINATORS', efficiency: 0.65, role: 'POLLINATION' },
  { source: 'GRASS_PATCH', consumer: 'INSECTS', efficiency: 0.45, role: 'GRAZING' },
  { source: 'GRASS_PATCH', consumer: 'DEER', efficiency: 0.4, role: 'GRAZING' },
  { source: 'GRASS_PATCH', consumer: 'COW', efficiency: 0.42, role: 'GRAZING' },
  { source: 'INSECTS', consumer: 'FROGS', efficiency: 0.35, role: 'PREDATION' },
  { source: 'FROGS', consumer: 'SNAKES', efficiency: 0.3, role: 'PREDATION' },
  { source: 'SNAKES', consumer: 'RAPTORS', efficiency: 0.25, role: 'PREDATION' },
  { source: 'INSECTS', consumer: 'FOX', efficiency: 0.28, role: 'PREDATION' },
  { source: 'DEER', consumer: 'WOLF', efficiency: 0.32, role: 'PREDATION' },
  { source: 'FOX', consumer: 'WOLF', efficiency: 0.24, role: 'PREDATION' },
  { source: 'DEAD_BIOMASS', consumer: 'DECOMPOSERS', efficiency: 0.8, role: 'DECOMPOSITION' },
];

export const FoodWebEngine = {
  createInitialMicroPopulations(): MicroOrganismPopulations {
    return {
      insects: 2400,
      pollinators: 850,
      frogs: 220,
      snakes: 78,
      raptors: 26,
      decomposers: 1600,
    };
  },

  stepFoodWeb(params: {
    microPopulations: MicroOrganismPopulations;
    cells: EcosystemCell[];
    plants: PlantEntity[];
    wildlife: WildlifeEntity[];
    deltaDays: number;
  }): {
    microPopulations: MicroOrganismPopulations;
    cells: EcosystemCell[];
    foodWebHealth: number;
  } {
    const { microPopulations, cells, plants, wildlife, deltaDays } = params;
    const dt = Math.min(2.0, Math.max(0.0001, deltaDays));

    const avgVeg =
      cells.reduce((s, c) => s + c.vegetationDensity, 0) / Math.max(1, cells.length);
    const avgWaterQuality =
      cells.reduce((s, c) => s + c.waterQuality, 0) / Math.max(1, cells.length);
    const avgWaterAvail =
      cells.reduce((s, c) => s + c.waterAvailability, 0) / Math.max(1, cells.length);
    const totalOrganic = cells.reduce((s, c) => s + c.organicMatter, 0);

    const floweringPlants = plants.filter(
      (p) =>
        p.stage === PlantLifecycleStage.FLOWERING ||
        p.stage === PlantLifecycleStage.MATURE ||
        p.stage === PlantLifecycleStage.FRUITING
    ).length;

    const liveFoxes = wildlife.filter(
      (w) =>
        w.kind === WildlifeKind.FOX &&
        w.health > 0 &&
        w.lifecycleStage !== AnimalLifecycleStage.DEAD &&
        w.lifecycleStage !== AnimalLifecycleStage.DECOMPOSING
    ).length;

    // 1. Insects (base micro-consumers dependent on vegetation & low pollution)
    const insectCap = Math.max(200, Math.round(900 + avgVeg * 3200));
    const insectGrowth = microPopulations.insects * 0.28 * (1 - microPopulations.insects / insectCap);
    const frogPredation = microPopulations.frogs * 0.9;
    const foxInsectPredation = liveFoxes * 8;
    const nextInsects = clamp(
      microPopulations.insects + (insectGrowth - frogPredation - foxInsectPredation) * dt,
      60,
      5000
    );

    // 2. Pollinators (bees/butterflies driven by flowering plants & clean habitat)
    const pollinatorCap = Math.max(80, Math.round(250 + floweringPlants * 10 + avgVeg * 700));
    const polGrowth =
      microPopulations.pollinators * 0.22 * (1 - microPopulations.pollinators / pollinatorCap);
    const nextPollinators = clamp(microPopulations.pollinators + polGrowth * dt, 30, 2000);

    // 3. Frogs (insectivores, sensitive to water availability & water quality)
    const frogCap = Math.max(20, Math.round((nextInsects / 10) * avgWaterQuality * (0.4 + avgWaterAvail * 0.6)));
    const frogGrowth =
      microPopulations.frogs * 0.16 * (1 - microPopulations.frogs / Math.max(20, frogCap));
    const snakePredation = microPopulations.snakes * 0.32;
    const nextFrogs = clamp(microPopulations.frogs + (frogGrowth - snakePredation) * dt, 10, 600);

    // 4. Snakes (depend on frogs + insects)
    const snakeCap = Math.max(8, Math.round(nextFrogs * 0.4 + 12));
    const snakeGrowth =
      microPopulations.snakes * 0.12 * (1 - microPopulations.snakes / Math.max(8, snakeCap));
    const raptorPredation = microPopulations.raptors * 0.18;
    const nextSnakes = clamp(microPopulations.snakes + (snakeGrowth - raptorPredation) * dt, 4, 180);

    // 5. Raptors (apex aerial predators: snakes + small mammals)
    const raptorCap = Math.max(4, Math.round(nextSnakes * 0.35 + 8));
    const raptorGrowth =
      microPopulations.raptors * 0.08 * (1 - microPopulations.raptors / Math.max(4, raptorCap));
    const nextRaptors = clamp(microPopulations.raptors + raptorGrowth * dt, 2, 60);

    // 6. Decomposers (fungi, worms, bacteria) process dead organic matter -> soil fertility
    const avgOrganic = totalOrganic / Math.max(1, cells.length);
    const decompCap = Math.max(300, Math.round(600 + avgOrganic * 35));
    const decompGrowth =
      microPopulations.decomposers * 0.3 * (1 - microPopulations.decomposers / decompCap);
    const nextDecomposers = clamp(microPopulations.decomposers + decompGrowth * dt, 120, 4000);

    // Nutrient cycling: decomposers convert organicMatter into soilFertility inside each cell
    const decompEfficiency = clamp(nextDecomposers / 1400, 0.35, 1.8);
    const nextCells = cells.map((cell) => {
      if (cell.organicMatter <= 1) return cell;
      const mineralized = Math.min(cell.organicMatter, cell.organicMatter * 0.08 * decompEfficiency * dt);
      const fertilityGain = (mineralized / 100) * 0.32;
      return {
        ...cell,
        organicMatter: clamp(cell.organicMatter - mineralized, 0, 100),
        soilFertility: clamp01(cell.soilFertility + fertilityGain),
      };
    });

    // Overall food web balance health (0..100)
    const herbivoreCount = wildlife.filter(
      (w) =>
        w.health > 0 &&
        w.lifecycleStage !== AnimalLifecycleStage.DEAD &&
        w.lifecycleStage !== AnimalLifecycleStage.DECOMPOSING &&
        (w.kind === WildlifeKind.DEER ||
          w.kind === WildlifeKind.STAG ||
          w.kind === WildlifeKind.COW ||
          w.kind === WildlifeKind.ALPACA)
    ).length;
    const predatorCount = wildlife.filter(
      (w) =>
        w.health > 0 &&
        w.lifecycleStage !== AnimalLifecycleStage.DEAD &&
        w.lifecycleStage !== AnimalLifecycleStage.DECOMPOSING &&
        (w.kind === WildlifeKind.WOLF || w.kind === WildlifeKind.FOX)
    ).length;

    const trophicPresence =
      (avgVeg > 0.15 ? 20 : 5) +
      (nextPollinators > 100 ? 15 : 5) +
      (nextFrogs > 25 && nextSnakes > 8 && nextRaptors > 3 ? 25 : 10) +
      (herbivoreCount > 0 ? 20 : 5) +
      (predatorCount > 0 ? 10 : 3) +
      (nextDecomposers > 200 ? 10 : 3);

    const foodWebHealth = Math.round(clamp(trophicPresence * (0.7 + avgWaterQuality * 0.3), 0, 100));

    return {
      microPopulations: {
        insects: Math.round(nextInsects),
        pollinators: Math.round(nextPollinators),
        frogs: Math.round(nextFrogs),
        snakes: Math.round(nextSnakes),
        raptors: Math.round(nextRaptors),
        decomposers: Math.round(nextDecomposers),
      },
      cells: nextCells,
      foodWebHealth,
    };
  },
};
