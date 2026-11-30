import {
  AnimalLifecycleStage,
  DiseaseDefinition,
  DiseaseId,
  DiseaseInstance,
  DiseaseStage,
  EcosystemCell,
  HostKingdom,
  HumanLifecycleStage,
  PlantEntity,
  PlantLifecycleStage,
  TransmissionMethod,
} from '../model/lifeModels';
import { Building, BuildingType, NpcEntity, Season, WeatherType } from '../model/worldModels';
import { WildlifeEntity, WildlifeKind } from '../model/blueprintModels';
import { EcosystemEngine, clamp } from './EcosystemEngine';
import { SeededRandom } from './prng';

export const DISEASE_CATALOG: Record<DiseaseId, DiseaseDefinition> = {
  [DiseaseId.RIVER_FEVER]: {
    id: DiseaseId.RIVER_FEVER,
    displayName: 'Demam Sungai',
    hostKingdoms: ['HUMAN'],
    transmissionMethods: [TransmissionMethod.VECTOR, TransmissionMethod.WATERBORNE],
    incubationDays: 1.5,
    infectiousDays: 4.0,
    recoveryDays: 2.5,
    immunityDays: 24,
    baseContagiousness: 0.16,
    severity: 12,
    mortalityRate: 0.14,
    workAbilityPenalty: 0.85,
    clinicTreatmentBoost: 2.2,
  },
  [DiseaseId.SEASONAL_FLU]: {
    id: DiseaseId.SEASONAL_FLU,
    displayName: 'Flu Musiman',
    hostKingdoms: ['HUMAN'],
    transmissionMethods: [TransmissionMethod.CONTACT],
    incubationDays: 1.0,
    infectiousDays: 3.0,
    recoveryDays: 2.0,
    immunityDays: 18,
    baseContagiousness: 0.25,
    severity: 7,
    mortalityRate: 0.05,
    workAbilityPenalty: 0.7,
    clinicTreatmentBoost: 2.0,
  },
  [DiseaseId.WATERBORNE_CHOLERA]: {
    id: DiseaseId.WATERBORNE_CHOLERA,
    displayName: 'Wabah Air Tercemar',
    hostKingdoms: ['HUMAN', 'ANIMAL'],
    transmissionMethods: [TransmissionMethod.WATERBORNE, TransmissionMethod.FOODBORNE],
    incubationDays: 1.2,
    infectiousDays: 3.5,
    recoveryDays: 2.5,
    immunityDays: 15,
    baseContagiousness: 0.22,
    severity: 16,
    mortalityRate: 0.22,
    workAbilityPenalty: 0.95,
    clinicTreatmentBoost: 2.4,
  },
  [DiseaseId.WILD_RABIES]: {
    id: DiseaseId.WILD_RABIES,
    displayName: 'Rabies Satwa',
    hostKingdoms: ['ANIMAL'],
    transmissionMethods: [TransmissionMethod.CONTACT],
    incubationDays: 2.0,
    infectiousDays: 4.0,
    recoveryDays: 3.0,
    immunityDays: 30,
    baseContagiousness: 0.28,
    severity: 15,
    mortalityRate: 0.35,
    workAbilityPenalty: 0.8,
    clinicTreatmentBoost: 1.5,
  },
  [DiseaseId.HERD_ANTHRAX]: {
    id: DiseaseId.HERD_ANTHRAX,
    displayName: 'Penyakit Kuku & Kawanan',
    hostKingdoms: ['ANIMAL'],
    transmissionMethods: [TransmissionMethod.ENVIRONMENTAL, TransmissionMethod.FOODBORNE],
    incubationDays: 1.5,
    infectiousDays: 4.5,
    recoveryDays: 3.0,
    immunityDays: 25,
    baseContagiousness: 0.2,
    severity: 13,
    mortalityRate: 0.2,
    workAbilityPenalty: 0.75,
    clinicTreatmentBoost: 1.6,
  },
  [DiseaseId.LEAF_BLIGHT]: {
    id: DiseaseId.LEAF_BLIGHT,
    displayName: 'Hawar Daun & Jamur',
    hostKingdoms: ['PLANT'],
    transmissionMethods: [TransmissionMethod.ENVIRONMENTAL, TransmissionMethod.VECTOR],
    incubationDays: 1.5,
    infectiousDays: 4.0,
    recoveryDays: 3.0,
    immunityDays: 20,
    baseContagiousness: 0.18,
    severity: 10,
    mortalityRate: 0.18,
    workAbilityPenalty: 0.5,
    clinicTreatmentBoost: 1.0,
  },
};

export function createDiseaseInstance(
  diseaseId: DiseaseId,
  method: TransmissionMethod,
  initialStage: DiseaseStage = DiseaseStage.EXPOSED
): DiseaseInstance {
  const def = DISEASE_CATALOG[diseaseId];
  return {
    diseaseId,
    stage: initialStage,
    transmissionMethod: method,
    stageProgressDays: 0,
    totalDays: 0,
    severity: clamp(def.severity / 20, 0.2, 1),
    treated: false,
    isolated: false,
  };
}

function advanceDiseaseInstance(params: {
  inst: DiseaseInstance;
  health: number;
  hostKingdom: HostKingdom;
  hasClinic: boolean;
  ageFactor: number;
  deltaDays: number;
  rng: SeededRandom;
}): {
  diseaseState: DiseaseInstance | null;
  healthDelta: number;
  diedFromDisease: boolean;
  recovered: boolean;
} {
  const { inst, health, hostKingdom, hasClinic, ageFactor, deltaDays, rng } = params;
  const def = DISEASE_CATALOG[inst.diseaseId];
  if (!def || !def.hostKingdoms.includes(hostKingdom)) {
    return { diseaseState: null, healthDelta: 0, diedFromDisease: false, recovered: false };
  }

  let next = {
    ...inst,
    stageProgressDays: inst.stageProgressDays + deltaDays,
    totalDays: inst.totalDays + deltaDays,
  };
  let healthDelta = 0;
  let diedFromDisease = false;
  let recovered = false;

  switch (next.stage) {
    case DiseaseStage.EXPOSED: {
      if (next.stageProgressDays >= 0.4) {
        next.stage = DiseaseStage.INCUBATING;
        next.stageProgressDays = 0;
      }
      break;
    }
    case DiseaseStage.INCUBATING: {
      if (next.stageProgressDays >= def.incubationDays) {
        next.stage = DiseaseStage.INFECTED;
        next.stageProgressDays = 0;
      }
      break;
    }
    case DiseaseStage.INFECTED: {
      if (hasClinic && hostKingdom === 'HUMAN') {
        next.treated = true;
        next.isolated = true;
      }
      const treatmentMult = next.treated ? def.clinicTreatmentBoost : 1.0;
      const dmg = def.severity * ageFactor * (next.treated ? 0.42 : 1.0) * deltaDays;
      healthDelta -= dmg;

      const effectiveInfectiousDays = def.infectiousDays / treatmentMult;
      if (health + healthDelta <= 0) {
        next.stage = DiseaseStage.DECEASED;
        diedFromDisease = true;
      } else if (next.stageProgressDays >= effectiveInfectiousDays) {
        const deathChance =
          def.mortalityRate *
          ageFactor *
          (next.treated ? 0.25 : 1.0) *
          (health < 35 ? 1.5 : 0.7);
        if (rng.nextFloat() < deathChance) {
          next.stage = DiseaseStage.DECEASED;
          healthDelta -= Math.max(10, health);
          diedFromDisease = true;
        } else {
          next.stage = DiseaseStage.RECOVERING;
          next.stageProgressDays = 0;
        }
      }
      break;
    }
    case DiseaseStage.RECOVERING: {
      const boost = next.treated ? 1.7 : 1.0;
      healthDelta += 11 * boost * deltaDays;
      if (next.stageProgressDays >= def.recoveryDays / boost) {
        next.stage = DiseaseStage.IMMUNE;
        next.stageProgressDays = 0;
        next.isolated = false;
        recovered = true;
      }
      break;
    }
    case DiseaseStage.IMMUNE: {
      if (next.stageProgressDays >= def.immunityDays) {
        return { diseaseState: null, healthDelta: 0, diedFromDisease: false, recovered: false };
      }
      break;
    }
    case DiseaseStage.DECEASED: {
      diedFromDisease = true;
      break;
    }
  }

  return {
    diseaseState: next,
    healthDelta,
    diedFromDisease,
    recovered,
  };
}

export const DiseaseEngine = {
  stepDiseases(params: {
    npcs: NpcEntity[];
    wildlife: WildlifeEntity[];
    plants: PlantEntity[];
    cells: EcosystemCell[];
    buildings: Building[];
    season: Season;
    weather: WeatherType;
    foodSupply: number;
    deltaDays: number;
    rng: SeededRandom;
  }): {
    npcs: NpcEntity[];
    wildlife: WildlifeEntity[];
    plants: PlantEntity[];
    animalDeaths: number;
    events: string[];
  } {
    const {
      npcs,
      wildlife,
      plants,
      cells,
      buildings,
      season,
      weather,
      foodSupply,
      deltaDays,
      rng,
    } = params;

    if (deltaDays <= 0) {
      return { npcs, wildlife, plants, animalDeaths: 0, events: [] };
    }

    const events: string[] = [];
    let animalDeaths = 0;
    const hasClinic = buildings.some((b) => b.type === BuildingType.CLINIC && b.condition > 30);
    const hasWell = buildings.some((b) => b.type === BuildingType.WELL && b.condition > 30);

    // 1. Progress existing infections & check new transmissions for Humans
    const contagiousHumans = npcs.filter(
      (n) =>
        n.diseaseState &&
        (n.diseaseState.stage === DiseaseStage.INFECTED ||
          n.diseaseState.stage === DiseaseStage.INCUBATING) &&
        !n.diseaseState.isolated
    );

    const nextNpcs = npcs.map((npc) => {
      if ((npc.health ?? 100) <= 0 || npc.detailedLifeStage === 'DECEASED') return npc;

      const curHealth = npc.health ?? 100;
      const cell = EcosystemEngine.getCellByPoint(cells, npc.x, npc.z);
      const waterQuality = cell?.waterQuality ?? 0.9;
      const ageFactor = npc.ageYears >= 60 ? 1.45 : npc.ageYears <= 5 ? 1.25 : 0.9;

      if (npc.diseaseState) {
        const res = advanceDiseaseInstance({
          inst: npc.diseaseState,
          health: curHealth,
          hostKingdom: 'HUMAN',
          hasClinic,
          ageFactor,
          deltaDays,
          rng,
        });
        const newHp = clamp(curHealth + res.healthDelta, 0, npc.maxHealth ?? 100);
        if (res.diedFromDisease) {
          const dName = DISEASE_CATALOG[npc.diseaseState.diseaseId].displayName;
          events.push(`${npc.name} meninggal dunia akibat ${dName}.`);
          return {
            ...npc,
            health: 0,
            detailedLifeStage: HumanLifecycleStage.DECEASED,
            isPregnant: false,
            pregnancyDaysRemaining: 0,
            diseaseState: res.diseaseState,
            causeOfDeath: dName,
          };
        }
        if (res.recovered) {
          const dName = DISEASE_CATALOG[npc.diseaseState.diseaseId].displayName;
          events.push(`${npc.name} berhasil pulih dan kebal dari ${dName}.`);
        }
        return {
          ...npc,
          health: newHp,
          diseaseState: res.diseaseState,
        };
      }

      // Check new human exposure (CONTACT, WATERBORNE, FOODBORNE, VECTOR)
      const sanitationMod = (hasClinic ? 0.55 : 1.0) * (hasWell ? 0.75 : 1.0);
      let newDisease: DiseaseInstance | null = null;

      // Contact transmission from nearby contagious citizen
      for (const carrier of contagiousHumans) {
        if (carrier.id === npc.id) continue;
        const dist = Math.hypot(carrier.x - npc.x, carrier.z - npc.z);
        if (dist <= 6.5 && carrier.diseaseState) {
          const def = DISEASE_CATALOG[carrier.diseaseState.diseaseId];
          if (def.hostKingdoms.includes('HUMAN')) {
            const prob = def.baseContagiousness * sanitationMod * deltaDays * 0.5;
            if (rng.nextFloat() < prob) {
              newDisease = createDiseaseInstance(def.id, TransmissionMethod.CONTACT);
              break;
            }
          }
        }
      }

      // Waterborne risk if drinking contaminated river/groundwater
      if (!newDisease && waterQuality < 0.55) {
        const prob = (0.55 - waterQuality) * 0.35 * sanitationMod * deltaDays;
        if (rng.nextFloat() < prob) {
          newDisease = createDiseaseInstance(
            DiseaseId.WATERBORNE_CHOLERA,
            TransmissionMethod.WATERBORNE
          );
        }
      }

      // Foodborne risk during severe food scarcity
      if (!newDisease && foodSupply < 6) {
        const prob = 0.08 * sanitationMod * deltaDays;
        if (rng.nextFloat() < prob) {
          newDisease = createDiseaseInstance(
            DiseaseId.WATERBORNE_CHOLERA,
            TransmissionMethod.FOODBORNE
          );
        }
      }

      // Vector / Seasonal flu risk
      if (!newDisease && (season === Season.DINGIN || weather === WeatherType.HUJAN)) {
        const prob = 0.015 * sanitationMod * deltaDays;
        if (rng.nextFloat() < prob) {
          newDisease = createDiseaseInstance(
            weather === WeatherType.HUJAN ? DiseaseId.RIVER_FEVER : DiseaseId.SEASONAL_FLU,
            weather === WeatherType.HUJAN ? TransmissionMethod.VECTOR : TransmissionMethod.CONTACT
          );
        }
      }

      if (newDisease) {
        return {
          ...npc,
          diseaseState: newDisease,
        };
      }
      return npc;
    });

    // 2. Animal diseases (Rabies, Anthrax, Waterborne)
    const contagiousAnimals = wildlife.filter(
      (w) =>
        w.health > 0 &&
        w.diseaseState &&
        (w.diseaseState.stage === DiseaseStage.INFECTED ||
          w.diseaseState.stage === DiseaseStage.INCUBATING)
    );

    const nextWildlife = wildlife.map((w) => {
      if (
        w.health <= 0 ||
        w.lifecycleStage === 'DEAD' ||
        w.lifecycleStage === 'DECOMPOSING' ||
        w.kind === WildlifeKind.SPIRIT_WISP
      ) {
        return w;
      }

      if (w.diseaseState) {
        const res = advanceDiseaseInstance({
          inst: w.diseaseState,
          health: w.health,
          hostKingdom: 'ANIMAL',
          hasClinic: false,
          ageFactor: 1.0,
          deltaDays,
          rng,
        });
        const newHp = clamp(w.health + res.healthDelta, 0, w.maxHealth);
        if (res.diedFromDisease) {
          animalDeaths++;
          return {
            ...w,
            health: 0,
            lifecycleStage: AnimalLifecycleStage.DEAD,
            behaviorState: 'REST' as const,
            animState: 'DEATH' as const,
            deadDays: 0,
            isPregnant: false,
            gestationDaysRemaining: 0,
            diseaseState: res.diseaseState,
            causeOfDeath: DISEASE_CATALOG[w.diseaseState.diseaseId].displayName,
          };
        }
        return {
          ...w,
          health: newHp,
          diseaseState: res.diseaseState,
        };
      }

      // Animal contact or environmental transmission
      let newDisease: DiseaseInstance | null = null;
      for (const carrier of contagiousAnimals) {
        if (carrier.id === w.id) continue;
        if (Math.hypot(carrier.x - w.x, carrier.z - w.z) <= 8.0 && carrier.diseaseState) {
          const def = DISEASE_CATALOG[carrier.diseaseState.diseaseId];
          if (def.hostKingdoms.includes('ANIMAL')) {
            if (rng.nextFloat() < def.baseContagiousness * deltaDays * 0.45) {
              newDisease = createDiseaseInstance(def.id, TransmissionMethod.CONTACT);
              break;
            }
          }
        }
      }

      if (!newDisease) {
        const cell = EcosystemEngine.getCellByPoint(cells, w.x, w.z);
        if (cell && cell.waterQuality < 0.45 && rng.nextFloat() < 0.04 * deltaDays) {
          newDisease = createDiseaseInstance(
            DiseaseId.WATERBORNE_CHOLERA,
            TransmissionMethod.WATERBORNE
          );
        } else if (cell && cell.pollutionLevel > 0.45 && rng.nextFloat() < 0.03 * deltaDays) {
          newDisease = createDiseaseInstance(
            DiseaseId.HERD_ANTHRAX,
            TransmissionMethod.ENVIRONMENTAL
          );
        }
      }

      return newDisease ? { ...w, diseaseState: newDisease } : w;
    });

    // 3. Plant blight
    const nextPlants = plants.map((pl) => {
      if (
        pl.stage === PlantLifecycleStage.DEAD ||
        pl.stage === PlantLifecycleStage.DECOMPOSING
      ) {
        return pl;
      }

      if (pl.diseaseState) {
        const res = advanceDiseaseInstance({
          inst: pl.diseaseState,
          health: pl.health,
          hostKingdom: 'PLANT',
          hasClinic: false,
          ageFactor: 1.0,
          deltaDays,
          rng,
        });
        const newHp = clamp(pl.health + res.healthDelta, 0, 100);
        return {
          ...pl,
          health: newHp,
          stage: newHp <= 0 ? PlantLifecycleStage.DEAD : pl.stage,
          fruitYield: newHp <= 0 ? 0 : pl.fruitYield,
          pollinationLevel: newHp <= 0 ? 0 : pl.pollinationLevel,
          diseaseState: res.diseaseState,
        };
      }

      // Damp weather + weak health increases leaf blight risk
      if (
        pl.health < 50 &&
        (weather === WeatherType.HUJAN || weather === WeatherType.KABUT) &&
        rng.nextFloat() < 0.015 * deltaDays
      ) {
        return {
          ...pl,
          diseaseState: createDiseaseInstance(
            DiseaseId.LEAF_BLIGHT,
            TransmissionMethod.ENVIRONMENTAL
          ),
        };
      }
      return pl;
    });

    return {
      npcs: nextNpcs,
      wildlife: nextWildlife,
      plants: nextPlants,
      animalDeaths,
      events,
    };
  },
};
