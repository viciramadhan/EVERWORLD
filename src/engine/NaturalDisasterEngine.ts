import {
  ActiveDisaster,
  AnimalLifecycleStage,
  DISASTER_DISPLAY,
  DisasterRiskSummary,
  DisasterType,
  EcosystemCell,
  HumanImpactState,
  HumanLifecycleStage,
  PlantEntity,
  PlantLifecycleStage,
} from '../model/lifeModels';
import { Building, NpcEntity, Season, WeatherType } from '../model/worldModels';
import { WildlifeEntity } from '../model/blueprintModels';
import { clamp, clamp01 } from './EcosystemEngine';
import { SeededRandom } from './prng';

export const NaturalDisasterEngine = {
  computeDisasterRisks(params: {
    cells: EcosystemCell[];
    humanImpact: HumanImpactState;
    season: Season;
    weather: WeatherType;
    rainfallMmPerDay: number;
    temperatureC: number;
    windStrength: number;
  }): DisasterRiskSummary {
    const {
      cells,
      humanImpact,
      weather,
      rainfallMmPerDay,
      temperatureC,
      windStrength,
    } = params;

    const count = Math.max(1, cells.length);
    const avgMoisture = cells.reduce((s, c) => s + c.soilMoisture, 0) / count;
    const avgErosion = cells.reduce((s, c) => s + c.erosionRisk, 0) / count;
    const avgCanopy = cells.reduce((s, c) => s + c.treeCanopy, 0) / count;
    const avgRoot = cells.reduce((s, c) => s + c.rootStability, 0) / count;
    const avgFuel = cells.reduce((s, c) => s + c.fuelLoad, 0) / count;
    const maxSlope = cells.reduce((m, c) => Math.max(m, c.slope), 0);

    const rainFactor = clamp01(rainfallMmPerDay / 30);
    const deforestationFactor = clamp01(humanImpact.cumulativeDeforestation * 0.65 + (1 - avgCanopy) * 0.35);

    // Flood risk: heavy rainfall + saturation + deforestation/low root stability + sediment runoff
    const floodRisk = clamp01(
      rainFactor * 0.45 +
        avgMoisture * 0.2 +
        deforestationFactor * 0.2 +
        humanImpact.sedimentRunoff * 0.15
    );

    // Landslide risk: steep slope + rainfall + soil moisture + low root stability/high erosion
    const landslideRisk = clamp01(
      maxSlope * 0.32 +
        rainFactor * 0.28 +
        avgErosion * 0.25 +
        (1 - avgRoot) * 0.15
    );

    // Drought risk: heat + dryness + lack of rain
    const heatFactor = clamp01((temperatureC - 22) / 14);
    const droughtRisk = clamp01(heatFactor * 0.45 + (1 - avgMoisture) * 0.4 + (1 - rainFactor) * 0.15);

    // Wildfire risk: fuel load + heat + dry soil
    const wildfireRisk = clamp01(avgFuel * 0.4 + heatFactor * 0.3 + (1 - avgMoisture) * 0.3);

    // Storm risk: weather severity & wind
    const stormRisk = clamp01(
      (weather === WeatherType.BADAI_PETIR ? 0.72 : weather === WeatherType.HUJAN ? 0.25 : 0.05) *
        (0.6 + windStrength * 0.4)
    );

    return {
      [DisasterType.FLOOD]: floodRisk,
      [DisasterType.LANDSLIDE]: landslideRisk,
      [DisasterType.DROUGHT]: droughtRisk,
      [DisasterType.WILDFIRE]: wildfireRisk,
      [DisasterType.SEVERE_STORM]: stormRisk,
    };
  },

  stepDisasters(params: {
    activeDisasters: ActiveDisaster[];
    cells: EcosystemCell[];
    buildings: Building[];
    plants: PlantEntity[];
    wildlife: WildlifeEntity[];
    npcs: NpcEntity[];
    humanImpact: HumanImpactState;
    season: Season;
    weather: WeatherType;
    rainfallMmPerDay: number;
    temperatureC: number;
    windStrength: number;
    deltaDays: number;
    rng: SeededRandom;
  }): {
    activeDisasters: ActiveDisaster[];
    disasterRisks: DisasterRiskSummary;
    cells: EcosystemCell[];
    buildings: Building[];
    plants: PlantEntity[];
    wildlife: WildlifeEntity[];
    npcs: NpcEntity[];
    disastersTriggered: number;
    animalDeaths: number;
    events: string[];
    chronicleEvents: Array<{ title: string; detail: string }>;
  } {
    const {
      activeDisasters,
      cells,
      buildings,
      plants,
      wildlife,
      npcs,
      humanImpact,
      season,
      weather,
      rainfallMmPerDay,
      temperatureC,
      windStrength,
      deltaDays,
      rng,
    } = params;

    const disasterRisks = this.computeDisasterRisks({
      cells,
      humanImpact,
      season,
      weather,
      rainfallMmPerDay,
      temperatureC,
      windStrength,
    });

    if (deltaDays <= 0) {
      return {
        activeDisasters,
        disasterRisks,
        cells,
        buildings,
        plants,
        wildlife,
        npcs,
        disastersTriggered: 0,
        animalDeaths: 0,
        events: [],
        chronicleEvents: [],
      };
    }

    let nextDisasters = [...activeDisasters];
    let nextCells = [...cells];
    let nextBuildings = [...buildings];
    let nextPlants = [...plants];
    let nextWildlife = [...wildlife];
    let nextNpcs = [...npcs];
    const events: string[] = [];
    const chronicleEvents: Array<{ title: string; detail: string }> = [];
    let disastersTriggered = 0;
    let animalDeaths = 0;

    // 1. Trigger new disasters probabilistically when risk is elevated (max 2 concurrent)
    if (nextDisasters.length < 2) {
      const candidates: Array<{ type: DisasterType; risk: number; threshold: number }> = [
        { type: DisasterType.FLOOD, risk: disasterRisks.FLOOD, threshold: 0.62 },
        { type: DisasterType.LANDSLIDE, risk: disasterRisks.LANDSLIDE, threshold: 0.65 },
        { type: DisasterType.DROUGHT, risk: disasterRisks.DROUGHT, threshold: 0.68 },
        { type: DisasterType.WILDFIRE, risk: disasterRisks.WILDFIRE, threshold: 0.72 },
        { type: DisasterType.SEVERE_STORM, risk: disasterRisks.SEVERE_STORM, threshold: 0.66 },
      ];

      for (const c of candidates) {
        if (nextDisasters.some((d) => d.type === c.type)) continue;
        if (c.risk >= c.threshold) {
          const triggerProb = (c.risk - c.threshold + 0.1) * 0.45 * deltaDays;
          if (rng.nextFloat() < triggerProb) {
            // Pick highest-risk cell as epicenter
            let targetCell = nextCells[0];
            let bestScore = -1;
            for (const cell of nextCells) {
              const score =
                c.type === DisasterType.FLOOD
                  ? cell.waterProximity * 0.6 + cell.erosionRisk * 0.4
                  : c.type === DisasterType.LANDSLIDE
                    ? cell.slope * 0.6 + cell.erosionRisk * 0.4
                    : c.type === DisasterType.WILDFIRE
                      ? cell.fuelLoad
                      : 1 - cell.soilMoisture;
              if (score > bestScore) {
                bestScore = score;
                targetCell = cell;
              }
            }

            const severity = clamp(c.risk, 0.35, 0.95);
            const disaster: ActiveDisaster = {
              id: `dis_${c.type.toLowerCase()}_${Math.round(severity * 100)}_${100 + rng.nextInt(900)}`,
              type: c.type,
              severity,
              centerX: targetCell?.centerX ?? 0,
              centerZ: targetCell?.centerZ ?? 0,
              radius: c.type === DisasterType.DROUGHT || c.type === DisasterType.SEVERE_STORM ? 70 : 34,
              remainingDays: c.type === DisasterType.DROUGHT ? 4.5 : 1.8,
              affectedCellKeys: targetCell ? [targetCell.key] : [],
              damageReport: `${DISASTER_DISPLAY[c.type]} melanda kawasan (${Math.round(targetCell?.centerX ?? 0)}, ${Math.round(targetCell?.centerZ ?? 0)}).`,
            };
            nextDisasters.push(disaster);
            disastersTriggered++;
            events.push(disaster.damageReport);
            chronicleEvents.push({
              title: `Bencana: ${DISASTER_DISPLAY[c.type]}`,
              detail: disaster.damageReport,
            });
            break;
          }
        }
      }
    }

    // 2. Apply ongoing disaster impacts and decay timers
    const ongoing: ActiveDisaster[] = [];
    for (const d of nextDisasters) {
      const stepFraction = Math.min(1, deltaDays);
      const sev = d.severity;

      // Damage structures in radius
      if (
        d.type === DisasterType.FLOOD ||
        d.type === DisasterType.LANDSLIDE ||
        d.type === DisasterType.SEVERE_STORM ||
        d.type === DisasterType.WILDFIRE
      ) {
        nextBuildings = nextBuildings.map((b) => {
          const dist = Math.hypot(b.x - d.centerX, b.z - d.centerZ);
          if (dist > d.radius) return b;
          const damage = (6 + sev * 12) * stepFraction;
          const nextCond = clamp(b.condition - damage, 12, 100);
          return {
            ...b,
            condition: nextCond,
            needsRepair: nextCond < 65 ? true : b.needsRepair,
          };
        });
      }

      // Impact plants & soil inside radius
      nextCells = nextCells.map((cell) => {
        const dist = Math.hypot(cell.centerX - d.centerX, cell.centerZ - d.centerZ);
        if (dist > d.radius + 16) return cell;
        if (d.type === DisasterType.FLOOD) {
          return {
            ...cell,
            soilMoisture: clamp01(cell.soilMoisture + 0.25 * stepFraction),
            erosionRisk: clamp01(cell.erosionRisk + 0.14 * sev * stepFraction),
            waterQuality: clamp01(cell.waterQuality - 0.12 * sev * stepFraction),
          };
        }
        if (d.type === DisasterType.LANDSLIDE) {
          return {
            ...cell,
            soilFertility: clamp01(cell.soilFertility - 0.15 * sev * stepFraction),
            vegetationDensity: clamp01(cell.vegetationDensity - 0.18 * sev * stepFraction),
            erosionRisk: clamp01(cell.erosionRisk + 0.2 * sev * stepFraction),
          };
        }
        if (d.type === DisasterType.DROUGHT) {
          return {
            ...cell,
            soilMoisture: clamp01(cell.soilMoisture - 0.22 * sev * stepFraction),
            waterAvailability: clamp01(cell.waterAvailability - 0.18 * sev * stepFraction),
          };
        }
        if (d.type === DisasterType.WILDFIRE) {
          return {
            ...cell,
            treeCanopy: clamp01(cell.treeCanopy - 0.22 * sev * stepFraction),
            vegetationDensity: clamp01(cell.vegetationDensity - 0.25 * sev * stepFraction),
            fuelLoad: clamp01(cell.fuelLoad - 0.35 * stepFraction),
            organicMatter: clamp(cell.organicMatter + 8 * stepFraction, 0, 100),
          };
        }
        return cell;
      });

      if (d.type === DisasterType.WILDFIRE || d.type === DisasterType.LANDSLIDE) {
        nextPlants = nextPlants.map((pl) => {
          if (
            pl.stage === PlantLifecycleStage.DEAD ||
            pl.stage === PlantLifecycleStage.DECOMPOSING
          ) {
            return pl;
          }
          if (Math.hypot(pl.x - d.centerX, pl.z - d.centerZ) > d.radius) return pl;
          const hp = clamp(pl.health - 28 * sev * stepFraction, 0, 100);
          return {
            ...pl,
            health: hp,
            stage: hp <= 0 ? PlantLifecycleStage.DEAD : pl.stage,
            fruitYield: hp <= 0 ? 0 : pl.fruitYield,
            pollinationLevel: hp <= 0 ? 0 : pl.pollinationLevel,
          };
        });
      }

      // Mild health impact to exposed outdoor wildlife/NPCs
      if (d.type === DisasterType.WILDFIRE || d.type === DisasterType.FLOOD || d.type === DisasterType.LANDSLIDE) {
        nextWildlife = nextWildlife.map((w) => {
          if (
            w.health <= 0 ||
            w.lifecycleStage === AnimalLifecycleStage.DEAD ||
            w.lifecycleStage === AnimalLifecycleStage.DECOMPOSING ||
            Math.hypot(w.x - d.centerX, w.z - d.centerZ) > d.radius
          ) {
            return w;
          }
          const nextHp = Math.max(0, w.health - 10 * sev * stepFraction);
          if (nextHp <= 0) {
            animalDeaths++;
            return {
              ...w,
              health: 0,
              lifecycleStage: AnimalLifecycleStage.DEAD,
              behaviorState: 'REST',
              animState: 'DEATH',
              deadDays: 0,
              isPregnant: false,
              gestationDaysRemaining: 0,
              causeOfDeath: DISASTER_DISPLAY[d.type],
            };
          }
          return {
            ...w,
            health: nextHp,
          };
        });
        nextNpcs = nextNpcs.map((n) => {
          if (
            (n.health ?? 100) <= 0 ||
            n.detailedLifeStage === HumanLifecycleStage.DECEASED ||
            Math.hypot(n.x - d.centerX, n.z - d.centerZ) > d.radius
          ) {
            return n;
          }
          const dmg = 6 * sev * stepFraction;
          const nextHp = Math.max(0, (n.health ?? 100) - dmg);
          if (nextHp <= 0) {
            return {
              ...n,
              health: 0,
              detailedLifeStage: HumanLifecycleStage.DECEASED,
              isPregnant: false,
              pregnancyDaysRemaining: 0,
              causeOfDeath: DISASTER_DISPLAY[d.type],
            };
          }
          return {
            ...n,
            health: nextHp,
          };
        });
      }

      const rem = d.remainingDays - deltaDays;
      if (rem > 0) {
        ongoing.push({ ...d, remainingDays: rem });
      } else {
        events.push(`${DISASTER_DISPLAY[d.type]} mereda; ekosistem dan warga mulai memulihkan diri.`);
      }
    }

    return {
      activeDisasters: ongoing,
      disasterRisks,
      cells: nextCells,
      buildings: nextBuildings,
      plants: nextPlants,
      wildlife: nextWildlife,
      npcs: nextNpcs,
      disastersTriggered,
      animalDeaths,
      events,
      chronicleEvents,
    };
  },
};
