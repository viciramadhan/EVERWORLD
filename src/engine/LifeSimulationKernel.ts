import { ChronicleCategory, WildlifeEntity, WorldConfig } from '../model/blueprintModels';
import {
  LifeSimulationState,
  YEAR_DAYS,
} from '../model/lifeModels';
import {
  Building,
  EverworldUiState,
  ResourceNode,
  Season,
  WeatherType,
  WorldTimeState,
} from '../model/worldModels';
import { AnimalLifeEngine, initializeAnimalDefaults } from './AnimalLifeEngine';
import { BurialAndLegacyEngine } from './BurialAndLegacyEngine';
import { DiseaseEngine } from './DiseaseEngine';
import { EcosystemEngine, clamp } from './EcosystemEngine';
import { EnvironmentImpactEngine } from './EnvironmentImpactEngine';
import { FoodWebEngine } from './FoodWebEngine';
import { HumanLifeEngine, initializeHumanDefaults } from './HumanLifeEngine';
import { NaturalDisasterEngine } from './NaturalDisasterEngine';
import { PlantLifeEngine } from './PlantLifeEngine';
import { SeededRandom, hashString } from './prng';
import { TechAndPoliticsEngine } from './techAndPoliticsEngine';

export const FIXED_STEP_MINUTES = 15;

export function toTotalGameMinutes(time: WorldTimeState): number {
  return ((time.year - 1) * YEAR_DAYS + (time.day - 1)) * 1440 + time.minuteOfDay;
}

export function worldTimeFromTotalMinutes(totalMinutes: number): WorldTimeState {
  const clamped = Math.max(0, totalMinutes);
  const totalDays = Math.floor(clamped / 1440);
  const minuteOfDay = clamped - totalDays * 1440;
  const year = Math.floor(totalDays / YEAR_DAYS) + 1;
  const day = (totalDays % YEAR_DAYS) + 1;
  const seasonIdx = Math.floor((day - 1) / 30) % 4;
  const seasons = Object.values(Season);
  return {
    minuteOfDay,
    day,
    year,
    season: seasons[seasonIdx],
  };
}

export interface LifeKernelStepResult {
  state: EverworldUiState;
  ticksProcessed: number;
  births: number;
  deaths: number;
  gravesAdded: number;
  plantSeedsSprouted: number;
  cropYieldProduced?: number;
  disastersOccurred: number;
  notifications: string[];
}

export const LifeSimulationKernel = {
  createInitialLifeSimState(params: {
    config: WorldConfig;
    time: WorldTimeState;
    buildings: Building[];
    resourceNodes: ResourceNode[];
    weather?: WeatherType;
    windStrength?: number;
  }): LifeSimulationState {
    const {
      config,
      time,
      buildings,
      resourceNodes,
      weather = WeatherType.CERAH,
      windStrength = 0.25,
    } = params;

    const simSeed = (hashString(config.worldName) + 2026) >>> 0;
    const rng = new SeededRandom(simSeed);
    const cells = EcosystemEngine.createInitialCells(buildings);
    const { plants, grassPatches } = PlantLifeEngine.createInitialPlants(resourceNodes, buildings, rng);
    const microPopulations = FoodWebEngine.createInitialMicroPopulations();
    const cemetery = BurialAndLegacyEngine.createInitialCemeteryState(buildings);
    const humanImpact = EnvironmentImpactEngine.createInitialImpact();
    const climate = EcosystemEngine.computeClimate(time.season, weather);
    const disasterRisks = NaturalDisasterEngine.computeDisasterRisks({
      cells,
      humanImpact,
      season: time.season,
      weather,
      rainfallMmPerDay: climate.rainfallMmPerDay,
      temperatureC: climate.temperatureC,
      windStrength,
    });
    const avgBio =
      cells.length > 0
        ? Math.round((cells.reduce((s, c) => s + c.biodiversityIndex, 0) / cells.length) * 100)
        : 65;

    return {
      lastSimulatedGameMinutes: toTotalGameMinutes(time),
      simSeed,
      tickCount: 0,
      cells,
      plants,
      grassPatches,
      microPopulations,
      cemetery,
      humanImpact,
      activeDisasters: [],
      disasterRisks,
      climateTemperatureC: climate.temperatureC,
      rainfallMmPerDay: climate.rainfallMmPerDay,
      foodWebHealth: 86,
      biodiversityScore: avgBio,
      totalBirths: 0,
      totalDeaths: 0,
      totalAnimalBirths: 0,
      totalAnimalDeaths: 0,
      recentEcoEvents: [
        'Kernel simulasi kehidupan otonom aktif dengan siklus tumbuhan, satwa, warga, dan nutrisi tanah.',
      ],
    };
  },

  ensureLifeSimState(state: EverworldUiState): EverworldUiState {
    const buildingsWithCemetery = BurialAndLegacyEngine.ensureCemeteryBuilding(state.buildings);
    const normalizedNpcs = state.npcs.map((n) =>
      initializeHumanDefaults(n, buildingsWithCemetery, state.time)
    );
    const normalizedWildlife: WildlifeEntity[] = state.wildlife.map((w, i) =>
      initializeAnimalDefaults(w, i)
    );

    if (!state.lifeSim || !Array.isArray(state.lifeSim.cells) || state.lifeSim.cells.length === 0) {
      const lifeSim = this.createInitialLifeSimState({
        config: state.worldConfig,
        time: state.time,
        buildings: buildingsWithCemetery,
        resourceNodes: state.resourceNodes,
        weather: state.weather,
        windStrength: state.windStrength,
      });
      return {
        ...state,
        buildings: buildingsWithCemetery,
        npcs: normalizedNpcs,
        wildlife: normalizedWildlife,
        lifeSim,
      };
    }

    const cemetery = state.lifeSim.cemetery ?? BurialAndLegacyEngine.createInitialCemeteryState(buildingsWithCemetery);
    const microPopulations =
      state.lifeSim.microPopulations ?? FoodWebEngine.createInitialMicroPopulations();
    const humanImpact = state.lifeSim.humanImpact ?? EnvironmentImpactEngine.createInitialImpact();

    if (
      buildingsWithCemetery === state.buildings &&
      state.lifeSim.cemetery &&
      state.lifeSim.microPopulations &&
      state.lifeSim.humanImpact
    ) {
      return state;
    }

    return {
      ...state,
      buildings: buildingsWithCemetery,
      npcs: normalizedNpcs,
      wildlife: normalizedWildlife,
      lifeSim: {
        ...state.lifeSim,
        cemetery,
        microPopulations,
        humanImpact,
      },
    };
  },

  step(
    rawState: EverworldUiState,
    targetTotalGameMinutes?: number,
    options?: { fixedStepMinutes?: number; forceFlush?: boolean }
  ): LifeKernelStepResult {
    const base = this.ensureLifeSimState(rawState);
    let lifeSim = base.lifeSim!;
    const fixedStep = Math.max(1, options?.fixedStepMinutes ?? FIXED_STEP_MINUTES);
    const targetMinutes = targetTotalGameMinutes ?? toTotalGameMinutes(base.time);

    if (targetMinutes <= lifeSim.lastSimulatedGameMinutes) {
      return {
        state: base,
        ticksProcessed: 0,
        births: 0,
        deaths: 0,
        gravesAdded: 0,
        plantSeedsSprouted: 0,
        cropYieldProduced: 0,
        disastersOccurred: 0,
        notifications: [],
      };
    }

    let curBuildings = base.buildings;
    let curNpcs = base.npcs;
    let curWildlife = base.wildlife;
    let curNodes = base.resourceNodes;
    let curEconomy = base.economy;
    let curChronicle = base.chronicle;

    let ticksProcessed = 0;
    let totalBirthsStep = 0;
    let totalDeathsStep = 0;
    let totalGravesStep = 0;
    let totalSeedsStep = 0;
    let totalCropYieldStep = 0;
    let totalDisastersStep = 0;
    const notifications: string[] = [];

    const hasIrrigation = base.unlockedTechIds.includes('tech_irrigation');

    while (
      targetMinutes - lifeSim.lastSimulatedGameMinutes >= fixedStep ||
      (options?.forceFlush && targetMinutes - lifeSim.lastSimulatedGameMinutes > 1e-6)
    ) {
      const remaining = targetMinutes - lifeSim.lastSimulatedGameMinutes;
      const stepMinutes = remaining >= fixedStep ? fixedStep : remaining;
      const deltaDays = stepMinutes / 1440;
      const nextSimClockMinutes = lifeSim.lastSimulatedGameMinutes + stepMinutes;
      const stepTime = worldTimeFromTotalMinutes(nextSimClockMinutes);
      const tickSeed = (lifeSim.simSeed + Math.imul(lifeSim.tickCount + 1, 7919)) >>> 0;
      const rng = new SeededRandom(tickSeed);

      const climate = EcosystemEngine.computeClimate(stepTime.season, base.weather);

      // 1. Human Exploitation Impact
      const impactRes = EnvironmentImpactEngine.stepImpact({
        impact: lifeSim.humanImpact,
        cells: lifeSim.cells,
        npcs: curNpcs,
        buildings: curBuildings,
        plants: lifeSim.plants,
        economy: curEconomy,
        deltaDays,
      });
      let cells = impactRes.cells;
      const humanImpact = impactRes.impact;
      curEconomy = impactRes.economy;

      // 2. Spatial Ecosystem Cell Physics (canopy, moisture, soil fertility, erosion, carrying capacity)
      const ecoRes = EcosystemEngine.stepEcosystem({
        cells,
        plants: lifeSim.plants,
        grassPatches: lifeSim.grassPatches,
        wildlife: curWildlife,
        buildings: curBuildings,
        season: stepTime.season,
        weather: base.weather,
        deltaDays,
        hasIrrigationTech: hasIrrigation,
      });
      cells = ecoRes.cells;

      // 3. Trophic Food Web & Decomposer Nutrient Cycling
      const foodWebRes = FoodWebEngine.stepFoodWeb({
        microPopulations: lifeSim.microPopulations,
        cells,
        plants: lifeSim.plants,
        wildlife: curWildlife,
        deltaDays,
      });
      cells = foodWebRes.cells;
      const microPopulations = foodWebRes.microPopulations;

      // 4. Plant Lifecycle (11 stages, pollination, crops, germination, decomposition)
      const plantRes = PlantLifeEngine.stepPlants({
        plants: lifeSim.plants,
        grassPatches: lifeSim.grassPatches,
        cells,
        resourceNodes: curNodes,
        season: stepTime.season,
        pollinatorCount: microPopulations.pollinators,
        deltaDays,
        rng,
      });
      cells = plantRes.cells;
      let plants = plantRes.plants;
      let grassPatches = plantRes.grassPatches;
      curNodes = plantRes.resourceNodes;
      totalSeedsStep += plantRes.seedsSprouted;
      totalCropYieldStep += plantRes.cropYieldProduced;
      if (plantRes.cropYieldProduced > 0) {
        curEconomy = {
          ...curEconomy,
          foodSupply: curEconomy.foodSupply + plantRes.cropYieldProduced,
        };
      }

      // 5. Animal Lifecycle (9 stages, hunger/thirst, predation, reproduction, migration, decomposition)
      const animalRes = AnimalLifeEngine.stepAnimals({
        wildlife: curWildlife,
        cells,
        plants,
        grassPatches,
        season: stepTime.season,
        insectCount: microPopulations.insects,
        deltaDays,
        rng,
      });
      curWildlife = animalRes.wildlife;
      cells = animalRes.cells;
      plants = animalRes.plants;
      grassPatches = animalRes.grassPatches;

      // 6. Disease & Epidemiology (Humans, Wildlife, Plants)
      const diseaseRes = DiseaseEngine.stepDiseases({
        npcs: curNpcs,
        wildlife: curWildlife,
        plants,
        cells,
        buildings: curBuildings,
        season: stepTime.season,
        weather: base.weather,
        foodSupply: curEconomy.foodSupply,
        deltaDays,
        rng,
      });
      curNpcs = diseaseRes.npcs;
      curWildlife = diseaseRes.wildlife;
      plants = diseaseRes.plants;

      // 7. Continuous Natural Disasters
      const disasterRes = NaturalDisasterEngine.stepDisasters({
        activeDisasters: lifeSim.activeDisasters,
        cells,
        buildings: curBuildings,
        plants,
        wildlife: curWildlife,
        npcs: curNpcs,
        humanImpact,
        season: stepTime.season,
        weather: base.weather,
        rainfallMmPerDay: climate.rainfallMmPerDay,
        temperatureC: climate.temperatureC,
        windStrength: base.windStrength,
        deltaDays,
        rng,
      });
      cells = disasterRes.cells;
      curBuildings = disasterRes.buildings;
      plants = disasterRes.plants;
      curWildlife = disasterRes.wildlife;
      curNpcs = disasterRes.npcs;
      totalDisastersStep += disasterRes.disastersTriggered;
      for (const ce of disasterRes.chronicleEvents) {
        curChronicle = TechAndPoliticsEngine.appendChronicle(
          curChronicle,
          stepTime.year,
          stepTime.day,
          ChronicleCategory.DISASTER,
          ce.title,
          ce.detail
        );
        notifications.push(ce.detail);
      }

      // 8. Human Lifecycle, Aging, Reproduction, Death & Cemetery Burial
      const waterQualityAvg =
        cells.length > 0
          ? cells.reduce((s, c) => s + c.waterQuality, 0) / cells.length
          : 0.85;
      const humanRes = HumanLifeEngine.stepHumans({
        npcs: curNpcs,
        buildings: curBuildings,
        cemetery: lifeSim.cemetery,
        time: stepTime,
        foodSupply: curEconomy.foodSupply,
        waterQualityAvg,
        deltaDays,
        rng,
      });
      curNpcs = humanRes.npcs;
      const cemetery = humanRes.cemetery;
      curEconomy = {
        ...curEconomy,
        foodSupply: humanRes.foodSupply,
      };
      totalBirthsStep += humanRes.births;
      totalDeathsStep += humanRes.deaths;
      totalGravesStep += humanRes.gravesAdded;
      for (const ce of humanRes.chronicleEvents) {
        curChronicle = TechAndPoliticsEngine.appendChronicle(
          curChronicle,
          stepTime.year,
          stepTime.day,
          ce.category === 'ECOLOGY' ? ChronicleCategory.ECOLOGY : ChronicleCategory.SOCIETY,
          ce.title,
          ce.detail
        );
        notifications.push(ce.detail);
      }

      const tickEvents = [
        ...impactRes.events,
        ...ecoRes.recentEvents,
        ...plantRes.events,
        ...animalRes.events,
        ...diseaseRes.events,
        ...disasterRes.events,
        ...humanRes.events,
      ];
      if (tickEvents.length > 0 && notifications.length < 6) {
        notifications.push(tickEvents[tickEvents.length - 1]);
      }

      const combinedEvents =
        tickEvents.length > 0
          ? [...lifeSim.recentEcoEvents, ...tickEvents].slice(-16)
          : lifeSim.recentEcoEvents;

      lifeSim = {
        ...lifeSim,
        lastSimulatedGameMinutes: nextSimClockMinutes,
        tickCount: lifeSim.tickCount + 1,
        cells,
        plants,
        grassPatches,
        microPopulations,
        cemetery,
        humanImpact,
        activeDisasters: disasterRes.activeDisasters,
        disasterRisks: disasterRes.disasterRisks,
        climateTemperatureC: climate.temperatureC,
        rainfallMmPerDay: climate.rainfallMmPerDay,
        foodWebHealth: clamp(foodWebRes.foodWebHealth, 0, 100),
        biodiversityScore: clamp(ecoRes.biodiversityScore, 0, 100),
        totalBirths: lifeSim.totalBirths + humanRes.births,
        totalDeaths: lifeSim.totalDeaths + humanRes.deaths,
        totalAnimalBirths: lifeSim.totalAnimalBirths + animalRes.births,
        totalAnimalDeaths:
          lifeSim.totalAnimalDeaths +
          animalRes.deaths +
          diseaseRes.animalDeaths +
          disasterRes.animalDeaths,
        recentEcoEvents: combinedEvents,
      };
      ticksProcessed++;
    }

    return {
      state: {
        ...base,
        buildings: curBuildings,
        npcs: curNpcs,
        wildlife: curWildlife,
        resourceNodes: curNodes,
        economy: curEconomy,
        chronicle: curChronicle,
        lifeSim,
      },
      ticksProcessed,
      births: totalBirthsStep,
      deaths: totalDeathsStep,
      gravesAdded: totalGravesStep,
      plantSeedsSprouted: totalSeedsStep,
      cropYieldProduced: totalCropYieldStep,
      disastersOccurred: totalDisastersStep,
      notifications,
    };
  },

  stepByDays(
    state: EverworldUiState,
    days: number,
    fixedStepMinutes = 360
  ): LifeKernelStepResult {
    const base = this.ensureLifeSimState(state);
    const currentTotal = toTotalGameMinutes(base.time);
    const targetTotal = currentTotal + Math.max(0, days) * 1440;
    const nextTime = worldTimeFromTotalMinutes(targetTotal);
    const res = this.step({ ...base, time: nextTime }, targetTotal, {
      fixedStepMinutes,
      forceFlush: true,
    });
    return {
      ...res,
      state: {
        ...res.state,
        time: nextTime,
      },
    };
  },
};
