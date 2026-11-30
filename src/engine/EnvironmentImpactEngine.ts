import { EcosystemCell, HumanImpactState, PlantEntity, PlantLifecycleStage } from '../model/lifeModels';
import { Building, BuildingType, NpcEntity, Occupation, SettlementEconomy } from '../model/worldModels';
import { EcosystemEngine, clamp01 } from './EcosystemEngine';

export type HumanExploitationActivity =
  | 'LOGGING'
  | 'MINING'
  | 'HUNTING'
  | 'FARMING'
  | 'WASTE'
  | 'CONSTRUCTION';

export const EnvironmentImpactEngine = {
  createInitialImpact(): HumanImpactState {
    return {
      loggingEvents: 0,
      huntingEvents: 0,
      miningEvents: 0,
      overgrazingScore: 0.08,
      wasteLoad: 0.05,
      agriculturalIntensity: 0.14,
      habitatFragmentation: 0.12,
      waterContamination: 0.04,
      sedimentRunoff: 0.06,
      cumulativeDeforestation: 0.04,
    };
  },

  recordActivity(params: {
    impact: HumanImpactState;
    cells: EcosystemCell[];
    x: number;
    z: number;
    activity: HumanExploitationActivity;
    intensity?: number;
  }): { impact: HumanImpactState; cells: EcosystemCell[] } {
    const { impact, cells, x, z, activity, intensity = 1 } = params;
    const targetKey = EcosystemEngine.getCellKey(x, z);
    const nextImpact = { ...impact };

    const nextCells = cells.map((c) => {
      if (c.key !== targetKey) return c;
      switch (activity) {
        case 'LOGGING': {
          nextImpact.loggingEvents += intensity;
          nextImpact.cumulativeDeforestation = clamp01(nextImpact.cumulativeDeforestation + 0.03 * intensity);
          nextImpact.sedimentRunoff = clamp01(nextImpact.sedimentRunoff + 0.025 * intensity);
          const nextCanopy = clamp01(c.treeCanopy - 0.12 * intensity);
          const nextRoot = clamp01(c.rootStability - 0.1 * intensity);
          return {
            ...c,
            treeCanopy: nextCanopy,
            vegetationDensity: clamp01(c.vegetationDensity - 0.08 * intensity),
            rootStability: nextRoot,
            erosionRisk: clamp01(c.erosionRisk + 0.11 * intensity),
            humanDisturbance: clamp01(c.humanDisturbance + 0.08 * intensity),
            waterQuality: clamp01(c.waterQuality - 0.04 * intensity),
          };
        }
        case 'MINING': {
          nextImpact.miningEvents += intensity;
          nextImpact.waterContamination = clamp01(nextImpact.waterContamination + 0.03 * intensity);
          nextImpact.sedimentRunoff = clamp01(nextImpact.sedimentRunoff + 0.03 * intensity);
          return {
            ...c,
            soilFertility: clamp01(c.soilFertility - 0.06 * intensity),
            erosionRisk: clamp01(c.erosionRisk + 0.12 * intensity),
            pollutionLevel: clamp01(c.pollutionLevel + 0.08 * intensity),
            waterQuality: clamp01(c.waterQuality - 0.07 * intensity),
            humanDisturbance: clamp01(c.humanDisturbance + 0.09 * intensity),
          };
        }
        case 'HUNTING': {
          nextImpact.huntingEvents += intensity;
          return {
            ...c,
            biodiversityIndex: clamp01(c.biodiversityIndex - 0.05 * intensity),
            humanDisturbance: clamp01(c.humanDisturbance + 0.05 * intensity),
          };
        }
        case 'FARMING': {
          nextImpact.agriculturalIntensity = clamp01(nextImpact.agriculturalIntensity + 0.02 * intensity);
          return {
            ...c,
            soilFertility: clamp01(c.soilFertility - 0.03 * intensity),
            soilMoisture: clamp01(c.soilMoisture - 0.02 * intensity),
          };
        }
        case 'WASTE': {
          nextImpact.wasteLoad = clamp01(nextImpact.wasteLoad + 0.04 * intensity);
          nextImpact.waterContamination = clamp01(nextImpact.waterContamination + 0.04 * intensity);
          return {
            ...c,
            pollutionLevel: clamp01(c.pollutionLevel + 0.08 * intensity),
            waterQuality: clamp01(c.waterQuality - 0.09 * intensity),
          };
        }
        case 'CONSTRUCTION': {
          nextImpact.habitatFragmentation = clamp01(nextImpact.habitatFragmentation + 0.025 * intensity);
          return {
            ...c,
            humanDisturbance: clamp01(c.humanDisturbance + 0.08 * intensity),
            vegetationDensity: clamp01(c.vegetationDensity - 0.05 * intensity),
            erosionRisk: clamp01(c.erosionRisk + 0.04 * intensity),
          };
        }
      }
    });

    return { impact: nextImpact, cells: nextCells };
  },

  stepImpact(params: {
    impact: HumanImpactState;
    cells: EcosystemCell[];
    npcs: NpcEntity[];
    buildings: Building[];
    plants: PlantEntity[];
    economy: SettlementEconomy;
    deltaDays: number;
  }): {
    impact: HumanImpactState;
    cells: EcosystemCell[];
    economy: SettlementEconomy;
    events: string[];
  } {
    const { impact, cells, npcs, buildings, plants, economy, deltaDays } = params;
    const events: string[] = [];

    const woodcutters = npcs.filter((n) => n.occupation === Occupation.WOODCUTTER).length;
    const miners = npcs.filter((n) => n.occupation === Occupation.MINER).length;
    const farmers = npcs.filter((n) => n.occupation === Occupation.FARMER).length;
    const forges = buildings.filter((b) => b.type === BuildingType.FORGE || b.type === BuildingType.QUARRY).length;
    const farms = buildings.filter((b) => b.type === BuildingType.FARM).length;

    const liveTrees = plants.filter(
      (p) =>
        p.speciesId.startsWith('TREE_') &&
        p.stage !== PlantLifecycleStage.DEAD &&
        p.stage !== PlantLifecycleStage.DECOMPOSING
    ).length;
    const baselineTrees = Math.max(1, plants.filter((p) => p.speciesId.startsWith('TREE_')).length);
    const treeRatio = liveTrees / baselineTrees;

    // Gradual human pressure from ongoing settlement work
    const wasteDelta = (npcs.length * 0.002 + forges * 0.006 - 0.018) * deltaDays;
    const waterContamDelta = (impact.wasteLoad * 0.015 + miners * 0.004 - 0.015) * deltaDays;
    const sedimentDelta = (woodcutters * 0.003 + (1 - treeRatio) * 0.02 - 0.014) * deltaDays;
    const agriIntensity = clamp01(0.1 + farms * 0.08 + farmers * 0.03);
    const fragmentation = clamp01(buildings.length / 45);
    const deforestation = clamp01(1 - treeRatio);

    const nextImpact: HumanImpactState = {
      ...impact,
      wasteLoad: clamp01(impact.wasteLoad + wasteDelta),
      waterContamination: clamp01(impact.waterContamination + waterContamDelta),
      sedimentRunoff: clamp01(impact.sedimentRunoff + sedimentDelta),
      agriculturalIntensity: agriIntensity,
      habitatFragmentation: fragmentation,
      cumulativeDeforestation: deforestation,
      overgrazingScore: clamp01(impact.overgrazingScore - 0.005 * deltaDays),
    };

    // Propagate downstream river sedimentation & industrial runoff into nearby water cells
    const nextCells = cells.map((cell) => {
      if (cell.waterProximity > 0.35 && (nextImpact.sedimentRunoff > 0.3 || nextImpact.waterContamination > 0.25)) {
        const qualityPenalty = (nextImpact.sedimentRunoff * 0.04 + nextImpact.waterContamination * 0.05) * deltaDays;
        return {
          ...cell,
          waterQuality: clamp01(cell.waterQuality - qualityPenalty),
        };
      }
      return cell;
    });

    // Environmental degradation hurts crop/food yield & regional prosperity if unchecked
    let nextEconomy = economy;
    const avgQuality =
      nextCells.reduce((s, c) => s + c.waterQuality, 0) / Math.max(1, nextCells.length);
    if (avgQuality < 0.45 && deltaDays >= 0.25) {
      nextEconomy = {
        ...economy,
        prosperity: Math.max(10, Math.round(economy.prosperity - 1)),
      };
      events.push('Kualitas air sungai menurun akibat limpasan sedimen dan limbah.');
    }

    return {
      impact: nextImpact,
      cells: nextCells,
      economy: nextEconomy,
      events,
    };
  },
};
