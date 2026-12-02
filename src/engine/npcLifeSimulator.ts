import { VillagePolicy } from '../model/blueprintModels';
import {
  Building,
  BuildingType,
  ConstructionProject,
  LIFE_STAGE_DISPLAY,
  LifeStage,
  NpcAccessory,
  NpcAppearance,
  NpcEntity,
  NpcLodTier,
  OCCUPATION_INFO,
  Occupation,
  Personality,
  RoadSegment,
  SettlementEconomy,
  SettlementRegion,
  WEATHER_INFO,
  WeatherType,
  WorldTimeState,
  getHousingCapacity,
  getTimeHour,
} from '../model/worldModels';
import { DiseaseStage, HumanLifecycleStage } from '../model/lifeModels';
import { DISEASE_CATALOG } from './DiseaseEngine';
import { EconomyEngine } from './economyEngine';
import {
  BACKGROUND_AI_BUDGET_PER_TICK,
  UTILITY_ROLE_WEIGHTS,
  UtilityCandidate,
  UtilityRoleWeights,
  clamp,
  selectUtilityActionWithHysteresis,
} from './livingMythosMath';
import { NavigationEngine } from './navigationEngine';
import { SeededRandom } from './prng';
import { TerrainEngine } from './terrainEngine';

export interface NpcTickResult {
  npcs: NpcEntity[];
  economy: SettlementEconomy;
  regions: SettlementRegion[];
  events: string[];
}

function getUtilityWeightsForOccupation(occupation: Occupation): UtilityRoleWeights {
  switch (occupation) {
    case Occupation.MERCHANT:
    case Occupation.BLACKSMITH:
    case Occupation.BUILDER:
      return UTILITY_ROLE_WEIGHTS.MERCHANT_ARTISAN;
    case Occupation.GUARD:
      return UTILITY_ROLE_WEIGHTS.GUARD_SOLDIER;
    case Occupation.UNEMPLOYED:
    case Occupation.STUDENT:
      return UTILITY_ROLE_WEIGHTS.HEALER_ELDER;
    case Occupation.FARMER:
    case Occupation.WOODCUTTER:
    case Occupation.MINER:
    default:
      return UTILITY_ROLE_WEIGHTS.FARMER_GATHERER;
  }
}

function actionLabelToUtilityId(actionText: string): string {
  if (actionText.includes('Klinik') || actionText.includes('Sakit') || actionText.includes('Berteduh')) {
    return 'SHELTER_OR_CLINIC';
  }
  if (actionText.includes('Beristirahat di Rumah') || actionText.includes('Tidur Memulihkan Energi')) {
    return 'REST';
  }
  if (actionText.includes('Bersosialisasi')) {
    return 'EAT_OR_SOCIAL';
  }
  if (actionText.includes('Masa Pensiun') || actionText.includes('Berjalan-jalan')) {
    return 'RETIRE_LEISURE';
  }
  return 'WORK';
}

function lerpAngleDeg(fromDeg: number, toDeg: number, factor: number): number {
  let diff = ((toDeg - fromDeg + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return fromDeg + diff * Math.max(0, Math.min(1, factor));
}

export const NpcLifeSimulator = {
  appearanceForOccupation(
    base: NpcAppearance,
    occupation: Occupation,
    lifeStage: LifeStage
  ): NpcAppearance {
    const effectiveRole =
      lifeStage === LifeStage.CHILD || lifeStage === LifeStage.STUDENT
        ? Occupation.STUDENT
        : occupation;

    let accessory = NpcAccessory.NONE;
    switch (effectiveRole) {
      case Occupation.FARMER:
        accessory = NpcAccessory.STRAW_HAT;
        break;
      case Occupation.WOODCUTTER:
      case Occupation.BLACKSMITH:
        accessory = NpcAccessory.WORK_HAT;
        break;
      case Occupation.MINER:
        accessory = NpcAccessory.MINER_LAMP_HELMET;
        break;
      case Occupation.MERCHANT:
        accessory = NpcAccessory.MERCHANT_SASH;
        break;
      case Occupation.BUILDER:
        accessory = NpcAccessory.BUILDER_HARD_HAT;
        break;
      case Occupation.STUDENT:
        accessory = NpcAccessory.STUDENT_SATCHEL;
        break;
      case Occupation.GUARD:
        accessory = NpcAccessory.GUARD_CREST;
        break;
      case Occupation.UNEMPLOYED:
        accessory = NpcAccessory.NONE;
        break;
    }

    const occInfo = OCCUPATION_INFO[effectiveRole];
    return {
      ...base,
      outfitPrimaryHex: occInfo.primaryColorHex,
      outfitAccentHex: occInfo.accentColorHex,
      accessory,
    };
  },

  stepNpcs(params: {
    npcs: NpcEntity[];
    buildings: Building[];
    roads: RoadSegment[];
    regions: SettlementRegion[];
    economy: SettlementEconomy;
    time: WorldTimeState;
    weather: WeatherType;
    activeProject: ConstructionProject | null;
    playerX: number;
    playerZ: number;
    unlockedTechIds: string[];
    policy: VillagePolicy;
    dtSeconds: number;
    gameMinutesElapsed: number;
    dayRolledOver: boolean;
    skipDemographics?: boolean;
    rng?: SeededRandom;
    regionDangerByRegionId?: Readonly<Record<string, number>>;
  }): NpcTickResult {
    const {
      npcs,
      buildings,
      roads,
      regions,
      economy,
      time,
      weather,
      activeProject,
      playerX,
      playerZ,
      unlockedTechIds,
      policy,
      dtSeconds,
      gameMinutesElapsed,
      dayRolledOver,
      skipDemographics = false,
      regionDangerByRegionId = {},
    } = params;

    const stepSeed =
      Math.floor((time.year * 120 + time.day) * 1440 + time.minuteOfDay) + npcs.length * 31;
    const rng = params.rng ?? new SeededRandom(stepSeed || 1337);

    let curEconomy = economy;
    let food = economy.foodSupply;
    let wood = economy.woodSupply;
    let stone = economy.stoneSupply;
    let ore = economy.oreSupply;
    let treasury = economy.treasury;
    const events: string[] = [];

    const findBuilding = (type: BuildingType, regionId?: string): Building | undefined =>
      (regionId ? buildings.find((b) => b.type === type && b.regionId === regionId) : undefined) ??
      buildings.find((b) => b.type === type);

    const farm = findBuilding(BuildingType.FARM, 'reg_everdale');
    const market = findBuilding(BuildingType.MARKET, 'reg_everdale');
    const quarry = findBuilding(BuildingType.QUARRY, 'reg_everdale');
    const workshop = findBuilding(BuildingType.WORKSHOP, 'reg_everdale');
    const well = findBuilding(BuildingType.WELL, 'reg_everdale');
    const guardhouse = findBuilding(BuildingType.GUARDHOUSE, 'reg_everdale');
    const dock = findBuilding(BuildingType.DOCK, 'reg_oakhaven');
    const forge = findBuilding(BuildingType.FORGE, 'reg_ironcrest');
    const clinic = findBuilding(BuildingType.CLINIC, 'reg_everdale');

    const spotOf = (bld: Building, lateral = 0, extra = 1.0): [number, number] =>
      TerrainEngine.getSafeBuildingApproachSpot(bld, buildings, roads, lateral, extra);

    const sunMarket = findBuilding(BuildingType.MARKET, 'reg_sunmeadow');
    const coralMarket = findBuilding(BuildingType.MARKET, 'reg_coralbay');
    const frostForge = findBuilding(BuildingType.FORGE, 'reg_frostpeak');

    const caravanStopSpecs: Array<{ name: string; pos: [number, number] }> = [
      { name: 'Pasar Everdale', pos: market ? spotOf(market, 0, 1.1) : [18, -10] },
      { name: 'Pelabuhan Oakhaven', pos: dock ? spotOf(dock, 0, 1.1) : [-34, 14] },
      { name: 'Pos Tambang Ironcrest', pos: forge ? spotOf(forge, 0, 1.1) : [58, -14] },
    ];
    if (sunMarket) {
      caravanStopSpecs.push({ name: 'Pasar Sunmeadow', pos: spotOf(sunMarket, 0, 1.1) });
    }
    if (coralMarket) {
      caravanStopSpecs.push({ name: 'Teluk Coralbay', pos: spotOf(coralMarket, 0, 1.1) });
    }
    if (frostForge) {
      caravanStopSpecs.push({ name: 'Benteng Frostpeak', pos: spotOf(frostForge, 0, 1.1) });
    }
    const caravanStops = caravanStopSpecs.map((s) => s.pos);

    const hour = getTimeHour(time);
    let backgroundEvaluationsUsed = 0;

    const updated: NpcEntity[] = npcs.map((npc, idx) => {
      let cur = npc;
      const distToPlayer = Math.hypot(cur.x - playerX, cur.z - playerZ);
      const lodTier = distToPlayer <= 54 ? NpcLodTier.FULL : NpcLodTier.BACKGROUND;

      // 1. Aging & life stage progression (delegated to HumanLifeEngine when kernel is active)
      if (!skipDemographics && dayRolledOver && time.day % 12 === 0) {
        const newAge = cur.ageYears + 1;
        const newStage =
          newAge < 8
            ? LifeStage.CHILD
            : newAge < 16
              ? LifeStage.STUDENT
              : newAge < 60
                ? LifeStage.ADULT
                : LifeStage.ELDER;
        if (newStage !== cur.lifeStage) {
          let newOcc = cur.occupation;
          if (newStage === LifeStage.STUDENT) {
            newOcc = Occupation.STUDENT;
          } else if (newStage === LifeStage.ADULT && cur.occupation === Occupation.STUDENT) {
            const choices = [
              Occupation.FARMER,
              Occupation.WOODCUTTER,
              Occupation.MINER,
              Occupation.MERCHANT,
            ];
            newOcc = choices[rng.nextInt(choices.length)];
          } else if (newStage === LifeStage.ELDER) {
            newOcc = Occupation.UNEMPLOYED;
          }
          cur = {
            ...cur,
            ageYears: newAge,
            lifeStage: newStage,
            occupation: newOcc,
            appearance: this.appearanceForOccupation(cur.appearance, newOcc, newStage),
            memoryLog: [
              ...cur.memoryLog,
              `Memasuki fase ${LIFE_STAGE_DISPLAY[newStage]} pada usia ${newAge} th.`,
            ].slice(-8),
          };
          events.push(
            `${cur.name} tumbuh menjadi ${LIFE_STAGE_DISPLAY[newStage]} (${OCCUPATION_INFO[newOcc].displayName}).`
          );
        } else {
          cur = { ...cur, ageYears: newAge };
        }
      }

      // 2. Needs decay
      let newEnergy = Math.max(0, Math.min(100, cur.energy - gameMinutesElapsed * 0.045));
      let newHunger = Math.max(0, Math.min(100, cur.hunger - gameMinutesElapsed * 0.055));
      let newSocial = Math.max(0, Math.min(100, cur.social - gameMinutesElapsed * 0.03));
      let coins = cur.coins;

      if (newHunger < 35 && food > 0) {
        food -= 1;
        newHunger = Math.min(100, newHunger + 48);
      }

      // 3. Utility AI Decision Selection (normalized Need/Economy/Social * (1 - RiskFactor) + 0.05 Hysteresis + Hard Interrupt >= 0.85)
      const home =
        buildings.find((b) => b.id === cur.homeBuildingId) ??
        buildings.find(
          (b) => b.type === BuildingType.STARTER_HOUSE || b.type === BuildingType.PLAYER_CABIN
        );
      const isStormShelter =
        weather === WeatherType.BADAI_PETIR &&
        cur.occupation !== Occupation.GUARD &&
        !cur.isCaravan;
      const wasSleeping =
        cur.currentAction === 'Beristirahat di Rumah' ||
        cur.currentAction === 'Tidur Memulihkan Energi';
      const needsRestEnergy = newEnergy < 18 || (wasSleeping && newEnergy < 55);
      const isSleepTime = (hour >= 22 || hour < 6 || needsRestEnergy) && !cur.isCaravan;
      const assignedAsBuilder = activeProject?.assignedWorkerIds.includes(cur.id) === true;
      let caravanIdx = cur.caravanRouteIndex;

      let destX: number;
      let destZ: number;
      let actionText: string;

      const isInfected = cur.diseaseState?.stage === DiseaseStage.INFECTED;
      const isIsolated = Boolean(cur.diseaseState?.isolated);
      const isRetired =
        (cur.detailedLifeStage === HumanLifecycleStage.ELDERLY ||
          cur.occupation === Occupation.UNEMPLOYED) &&
        !cur.isCaravan;
      const lateralSlot = ((idx % 3) - 1) * 0.85;

      const regionRisk = clamp(regionDangerByRegionId[cur.homeRegionId] ?? 0.06, 0, 0.85);
      const outdoorRisk = clamp(
        (isStormShelter ? 0.68 : 0.05) + regionRisk,
        0,
        0.9
      );
      const criticalNeedUrgency = Math.max(
        isIsolated || isInfected || isStormShelter ? 0.96 : 0,
        isSleepTime ? 0.91 : 0,
        (100 - newEnergy) / 100
      );

      const previousActionId = actionLabelToUtilityId(cur.currentAction);
      const withinBgBudget =
        lodTier === NpcLodTier.FULL ||
        backgroundEvaluationsUsed < BACKGROUND_AI_BUDGET_PER_TICK ||
        criticalNeedUrgency >= 0.85 ||
        dayRolledOver;

      let chosenActionId = previousActionId;
      if (withinBgBudget) {
        if (lodTier === NpcLodTier.BACKGROUND && criticalNeedUrgency < 0.85) {
          backgroundEvaluationsUsed += 1;
        }
        const candidates: UtilityCandidate[] = [
          {
            id: 'SHELTER_OR_CLINIC',
            needUrgency: isIsolated || isInfected || isStormShelter ? 0.96 : 0.05,
            economicGain: 0,
            socialNorm: isStormShelter ? 0.85 : 0.15,
            riskFactor: 0.02,
            isSurvivalAction: true,
          },
          {
            id: 'REST',
            needUrgency: isSleepTime ? 0.91 : clamp((100 - newEnergy) / 100, 0, 1),
            economicGain: 0,
            socialNorm: hour >= 22 || hour < 6 ? 0.92 : 0.18,
            riskFactor: 0.02,
            isSurvivalAction: isSleepTime || newEnergy < 25,
          },
          {
            id: 'EAT_OR_SOCIAL',
            needUrgency: clamp((100 - newSocial) / 100, 0, 1) * (hour >= 17 && hour <= 20 ? 1.15 : 0.65),
            economicGain: 0.08,
            socialNorm: hour >= 17 && hour <= 20 ? 0.92 : newSocial < 32 ? 0.86 : 0.35,
            riskFactor: clamp(outdoorRisk * 0.6, 0, 0.75),
          },
          {
            id: 'RETIRE_LEISURE',
            needUrgency: isRetired ? 0.68 : 0.05,
            economicGain: 0.05,
            socialNorm: isRetired ? 0.86 : 0.12,
            riskFactor: 0.04,
          },
          {
            id: 'WORK',
            needUrgency: assignedAsBuilder || cur.isCaravan ? 0.35 : 0.15,
            economicGain: isRetired ? 0.02 : assignedAsBuilder || cur.isCaravan ? 0.95 : 0.88,
            socialNorm: isRetired ? 0.08 : 0.74,
            riskFactor: cur.occupation === Occupation.GUARD ? regionRisk * 0.25 : outdoorRisk,
          },
        ];

        const utilityOutcome = selectUtilityActionWithHysteresis({
          candidates,
          weights: getUtilityWeightsForOccupation(cur.occupation),
          currentActionId: previousActionId,
          criticalNeedUrgency,
        });
        chosenActionId = utilityOutcome.chosenId;
      }

      const regFarm = findBuilding(BuildingType.FARM, cur.homeRegionId) ?? farm;
      const regMarket = findBuilding(BuildingType.MARKET, cur.homeRegionId) ?? market;
      const regQuarry = findBuilding(BuildingType.QUARRY, cur.homeRegionId) ?? quarry;
      const regWorkshop = findBuilding(BuildingType.WORKSHOP, cur.homeRegionId) ?? workshop;
      const regWell = findBuilding(BuildingType.WELL, cur.homeRegionId) ?? well;
      const regGuardhouse = findBuilding(BuildingType.GUARDHOUSE, cur.homeRegionId) ?? guardhouse;
      const regDock = findBuilding(BuildingType.DOCK, cur.homeRegionId) ?? dock;
      const regForge = findBuilding(BuildingType.FORGE, cur.homeRegionId) ?? forge;
      const regClinic = findBuilding(BuildingType.CLINIC, cur.homeRegionId) ?? clinic;
      const regSpire = findBuilding(BuildingType.AETHER_SPIRE, cur.homeRegionId);
      const regInn = findBuilding(BuildingType.INN, cur.homeRegionId);
      const regCenter = regions.find((r) => r.id === cur.homeRegionId);

      if (chosenActionId === 'SHELTER_OR_CLINIC' && (isIsolated || isInfected)) {
        const shelter = regClinic ?? home;
        if (shelter) {
          [destX, destZ] = spotOf(shelter, lateralSlot, 1.0);
        } else {
          destX = cur.x;
          destZ = cur.z;
        }
        actionText = regClinic ? 'Dirawat & Isolasi di Klinik Herbal' : 'Beristirahat Sakit di Rumah';
      } else if (chosenActionId === 'REST' && home) {
        [destX, destZ] = spotOf(home, lateralSlot, 0.95);
        actionText =
          hour >= 22 || hour < 6 ? 'Beristirahat di Rumah' : 'Tidur Memulihkan Energi';
      } else if (chosenActionId === 'SHELTER_OR_CLINIC' && home) {
        [destX, destZ] = spotOf(home, lateralSlot, 0.95);
        actionText = 'Berteduh dari Badai Petir';
      } else if (assignedAsBuilder && activeProject) {
        const slotOffset = activeProject.assignedWorkerIds.indexOf(cur.id) === 0 ? -2.2 : 2.2;
        destX = activeProject.x + slotOffset;
        destZ = activeProject.z + 2.2;
        actionText = `Membangun ${activeProject.targetName}`;
      } else if (chosenActionId === 'RETIRE_LEISURE' || isRetired) {
        const porch = home ?? regWell;
        if (porch) {
          [destX, destZ] = spotOf(porch, lateralSlot, 1.25);
        } else {
          destX = regCenter?.centerX ?? 18;
          destZ = (regCenter?.centerZ ?? 0) + 3.0;
        }
        actionText = 'Menikmati Masa Pensiun';
      } else if (cur.isCaravan) {
        const stopSpec = caravanStopSpecs[caravanIdx % caravanStopSpecs.length];
        destX = stopSpec.pos[0];
        destZ = stopSpec.pos[1];
        actionText = `Karavan Dagang ke ${stopSpec.name}`;
      } else if (chosenActionId === 'EAT_OR_SOCIAL' || (hour >= 17 && hour <= 20) || newSocial < 32) {
        if (regInn && idx % 2 === 0) {
          [destX, destZ] = spotOf(regInn, lateralSlot, 1.15);
          actionText = `Berkumpul di ${regInn.name}`;
        } else {
          const hxBase = regCenter?.centerX ?? regWell?.x ?? TerrainEngine.VILLAGE_CENTER_X;
          const hzBase = regCenter?.centerZ ?? regWell?.z ?? TerrainEngine.VILLAGE_CENTER_Z;
          const angle = idx * 0.9 + time.minuteOfDay * 0.01;
          destX = hxBase + Math.cos(angle) * 3.6;
          destZ = hzBase + Math.sin(angle) * 3.6;
          actionText = 'Bersosialisasi dengan Warga';
        }
      } else if (cur.homeRegionId === 'reg_oakhaven') {
        if (cur.occupation === Occupation.WOODCUTTER) {
          if (regWorkshop) [destX, destZ] = spotOf(regWorkshop, lateralSlot, 1.0);
          else {
            destX = -47;
            destZ = 26;
          }
          actionText = 'Mengolah Kayu Oakhaven';
        } else if (cur.occupation === Occupation.GUARD) {
          if (regGuardhouse) [destX, destZ] = spotOf(regGuardhouse, lateralSlot, 1.1);
          else {
            destX = -35;
            destZ = 18;
          }
          actionText = 'Menjaga Dermaga Oakhaven';
        } else if (regDock) {
          [destX, destZ] = spotOf(regDock, lateralSlot, 1.0);
          actionText = 'Mengelola Dermaga Sungai';
        } else {
          destX = -34;
          destZ = 18;
          actionText = 'Mengelola Dermaga Sungai';
        }
      } else if (cur.homeRegionId === 'reg_ironcrest' || cur.homeRegionId === 'reg_frostpeak') {
        const regName = cur.homeRegionId === 'reg_frostpeak' ? 'Frostpeak' : 'Ironcrest';
        if (cur.occupation === Occupation.BLACKSMITH && regForge) {
          [destX, destZ] = spotOf(regForge, lateralSlot, 1.0);
          actionText = `Menempa Baja ${regName}`;
        } else if (cur.occupation === Occupation.GUARD && regGuardhouse) {
          const patrolAngle = time.minuteOfDay * 0.025 + idx;
          destX = regGuardhouse.x + Math.cos(patrolAngle) * 7.5;
          destZ = regGuardhouse.z + Math.sin(patrolAngle) * 7.5;
          actionText = `Berpatroli Menjaga ${regName}`;
        } else if (regQuarry) {
          [destX, destZ] = spotOf(regQuarry, lateralSlot, 1.0);
          actionText = `Menambang Bijih ${regName}`;
        } else {
          destX = (regCenter?.centerX ?? 58) + 6;
          destZ = (regCenter?.centerZ ?? -14) + 2;
          actionText = `Menambang Bijih ${regName}`;
        }
      } else {
        switch (cur.occupation) {
          case Occupation.FARMER:
            if (regFarm) [destX, destZ] = spotOf(regFarm, lateralSlot, 0.95);
            else {
              destX = (regCenter?.centerX ?? 18) - 6;
              destZ = (regCenter?.centerZ ?? 0) + 6;
            }
            actionText = `Mengelola Ladang ${regCenter?.name ?? 'Lembah'}`;
            break;
          case Occupation.WOODCUTTER:
            if (regWorkshop) [destX, destZ] = spotOf(regWorkshop, lateralSlot, 0.95);
            else {
              destX = (regCenter?.centerX ?? 18) - 12;
              destZ = (regCenter?.centerZ ?? 0) - 12;
            }
            actionText = `Mengolah Kayu ${regCenter?.name ?? 'Hutan'}`;
            break;
          case Occupation.MINER:
            if (regQuarry) [destX, destZ] = spotOf(regQuarry, lateralSlot, 0.95);
            else {
              destX = 34;
              destZ = 1;
            }
            actionText = 'Menambang Batu & Bijih';
            break;
          case Occupation.MERCHANT:
            if (regMarket) [destX, destZ] = spotOf(regMarket, lateralSlot, 0.95);
            else if (regClinic) [destX, destZ] = spotOf(regClinic, lateralSlot, 0.95);
            else {
              destX = regCenter?.centerX ?? 18;
              destZ = (regCenter?.centerZ ?? 0) - 5;
            }
            actionText = `Berdagang di ${regCenter?.name ?? 'Pasar'}`;
            break;
          case Occupation.BLACKSMITH:
            if (regForge ?? regWorkshop ?? regMarket) {
              [destX, destZ] = spotOf((regForge ?? regWorkshop ?? regMarket)!, lateralSlot, 0.95);
            } else {
              destX = 18;
              destZ = 3;
            }
            actionText = 'Menempa Perkakas';
            break;
          case Occupation.GUARD: {
            const patrolAngle = time.minuteOfDay * 0.025 + idx;
            const anchorX = regGuardhouse?.x ?? regCenter?.centerX ?? TerrainEngine.VILLAGE_CENTER_X;
            const anchorZ = regGuardhouse?.z ?? regCenter?.centerZ ?? TerrainEngine.VILLAGE_CENTER_Z;
            destX = anchorX + Math.cos(patrolAngle) * 10;
            destZ = anchorZ + Math.sin(patrolAngle) * 10;
            actionText = `Berpatroli Menjaga ${regCenter?.name ?? 'Desa'}`;
            break;
          }
          case Occupation.STUDENT:
            if (regSpire) {
              [destX, destZ] = spotOf(regSpire, lateralSlot, 1.2);
              actionText = 'Meneliti Kristal Aether';
            } else if (regWell) {
              [destX, destZ] = spotOf(regWell, lateralSlot, 1.2);
              actionText = 'Belajar & Membantu Warga';
            } else {
              destX = regCenter?.centerX ?? 18;
              destZ = (regCenter?.centerZ ?? 0) + 3;
              actionText = 'Belajar & Membantu Warga';
            }
            break;
          case Occupation.BUILDER:
            if (regMarket ?? regWorkshop) [destX, destZ] = spotOf((regMarket ?? regWorkshop)!, lateralSlot, 1.0);
            else {
              destX = regCenter?.centerX ?? 18;
              destZ = (regCenter?.centerZ ?? 0) + 3;
            }
            actionText = 'Memeriksa Infrastruktur';
            break;
          default:
            if (regWell) [destX, destZ] = spotOf(regWell, lateralSlot, 1.2);
            else {
              destX = regCenter?.centerX ?? 18;
              destZ = (regCenter?.centerZ ?? 0) + 3;
            }
            actionText = 'Berjalan-jalan Santai';
            break;
        }
      }

      const destBuilding = buildings.find((b) =>
        TerrainEngine.isPointInsideBuilding(destX, destZ, b, 0.3)
      );
      if (destBuilding) {
        [destX, destZ] = spotOf(destBuilding, lateralSlot, 1.0);
      }

      // 4. Grid A* pathfinding + LOD movement + building-interior rescue
      const trappedInside = buildings.find((b) =>
        TerrainEngine.isPointInsideBuilding(cur.x, cur.z, b, 0.12)
      );
      const distToDest = Math.hypot(destX - cur.x, destZ - cur.z);
      let nextX = cur.x;
      let nextZ = cur.z;
      let waypoints = cur.waypoints;
      let nextFacingDeg = cur.facingDeg;

      if (trappedInside && distToDest <= 0.9) {
        const [ex, ez] = spotOf(trappedInside, lateralSlot, 1.05);
        const edx = ex - cur.x;
        const edz = ez - cur.z;
        const eDist = Math.hypot(edx, edz);
        if (eDist > 0.05) {
          const step = Math.min(eDist, 3.0 * dtSeconds);
          nextX += (edx / eDist) * step;
          nextZ += (edz / eDist) * step;
          nextFacingDeg = lerpAngleDeg(cur.facingDeg, (Math.atan2(edx, edz) * 180) / Math.PI, 0.35);
        }
      } else if (distToDest > 0.9) {
        const speed = cur.isCaravan ? 3.1 : isStormShelter ? 3.4 : 2.3;
        if (lodTier === NpcLodTier.FULL) {
          const lastWp = waypoints[waypoints.length - 1];
          const wpBlocked = waypoints.some((w) =>
            buildings.some((b) => TerrainEngine.isPointInsideBuilding(w[0], w[1], b, 0.15))
          );
          const needReplan =
            waypoints.length === 0 ||
            wpBlocked ||
            Math.hypot(lastWp[0] - destX, lastWp[1] - destZ) > 3.5;
          if (needReplan) {
            waypoints = NavigationEngine.findPath(cur.x, cur.z, destX, destZ, buildings, roads);
          }
          while (
            waypoints.length > 0 &&
            Math.hypot(waypoints[0][0] - cur.x, waypoints[0][1] - cur.z) < 1.05
          ) {
            waypoints = waypoints.slice(1);
          }
          const wp = waypoints[0] ?? [destX, destZ];
          const dx = wp[0] - cur.x;
          const dz = wp[1] - cur.z;
          const wpDist = Math.hypot(dx, dz);
          if (wpDist > 0.05) {
            const step = Math.min(wpDist, speed * dtSeconds);
            nextX += (dx / wpDist) * step;
            nextZ += (dz / wpDist) * step;
            const desiredDeg = (Math.atan2(dx, dz) * 180) / Math.PI;
            nextFacingDeg = lerpAngleDeg(cur.facingDeg, desiredDeg, 0.35);
          }
        } else {
          const bridges = roads.filter((r) => r.isBridge);
          let bestBridge = bridges[0];
          let bestBridgeScore = Number.MAX_VALUE;
          for (const br of bridges) {
            const mx = (br.x1 + br.x2) * 0.5;
            const mz = (br.z1 + br.z2) * 0.5;
            const score = Math.hypot(cur.x - mx, cur.z - mz) + Math.hypot(destX - mx, destZ - mz);
            if (score < bestBridgeScore) {
              bestBridgeScore = score;
              bestBridge = br;
            }
          }
          const bridgeMidX = bestBridge ? (bestBridge.x1 + bestBridge.x2) * 0.5 : -19;
          const bridgeMidZ = bestBridge ? (bestBridge.z1 + bestBridge.z2) * 0.5 : 0;
          const crossesRiver =
            (cur.x < -21 && destX > -12) || (cur.x > -12 && destX < -21);
          const [stepTargetX, stepTargetZ] =
            crossesRiver && Math.hypot(cur.x - bridgeMidX, cur.z - bridgeMidZ) > 3.5
              ? [bridgeMidX, bridgeMidZ]
              : [destX, destZ];
          const stepDx = stepTargetX - cur.x;
          const stepDz = stepTargetZ - cur.z;
          const stepDist = Math.hypot(stepDx, stepDz);
          if (stepDist > 0.05) {
            const step = Math.min(stepDist, speed * dtSeconds);
            const ux = stepDx / stepDist;
            const uz = stepDz / stepDist;
            let candX = cur.x + ux * step;
            let candZ = cur.z + uz * step;
            const isBlockedByBld = (tx: number, tz: number) =>
              buildings.some((b) => TerrainEngine.isPointInsideBuilding(tx, tz, b, 0.2));
            const isBlockedByWater = (tx: number, tz: number) =>
              TerrainEngine.isWater(tx, tz) && !TerrainEngine.isOnBridge(tx, tz, roads);

            if (isBlockedByBld(candX, candZ)) {
              // Slide tangentially around building corners so distant villagers keep moving cleanly
              const leftX = cur.x - uz * step;
              const leftZ = cur.z + ux * step;
              const rightX = cur.x + uz * step;
              const rightZ = cur.z - ux * step;
              const diagLX = cur.x + (ux - uz) * 0.707 * step;
              const diagLZ = cur.z + (uz + ux) * 0.707 * step;
              const diagRX = cur.x + (ux + uz) * 0.707 * step;
              const diagRZ = cur.z + (uz - ux) * 0.707 * step;
              const candidates: Array<[number, number]> = [
                [diagLX, diagLZ],
                [diagRX, diagRZ],
                [leftX, leftZ],
                [rightX, rightZ],
              ];
              const clear = candidates.find(
                ([tx, tz]) => !isBlockedByBld(tx, tz) && !isBlockedByWater(tx, tz)
              );
              if (clear) {
                [candX, candZ] = clear;
              } else {
                const clearBldOnly = candidates.find(([tx, tz]) => !isBlockedByBld(tx, tz));
                if (clearBldOnly) {
                  [candX, candZ] = clearBldOnly;
                }
              }
            }
            if (isBlockedByWater(candX, candZ)) {
              const bdx = bridgeMidX - cur.x;
              const bdz = bridgeMidZ - cur.z;
              const bDist = Math.hypot(bdx, bdz);
              if (bDist > 0.1) {
                const bStep = Math.min(bDist, speed * dtSeconds);
                const altX = cur.x + (bdx / bDist) * bStep;
                const altZ = cur.z + (bdz / bDist) * bStep;
                if (!isBlockedByWater(altX, altZ) && !isBlockedByBld(altX, altZ)) {
                  candX = altX;
                  candZ = altZ;
                }
              }
            }
            nextX = candX;
            nextZ = candZ;
            const desiredDeg = (Math.atan2(nextX - cur.x, nextZ - cur.z) * 180) / Math.PI;
            nextFacingDeg = lerpAngleDeg(cur.facingDeg, desiredDeg, 0.35);
          }
        }
      } else {
        waypoints = [];
        if (assignedAsBuilder && activeProject) {
          const bDx = activeProject.x - cur.x;
          const bDz = activeProject.z - cur.z;
          if (Math.hypot(bDx, bDz) > 0.2) {
            nextFacingDeg = (Math.atan2(bDx, bDz) * 180) / Math.PI;
          }
        }
        if (cur.isCaravan) {
          const arrivedRegion = caravanStopSpecs[caravanIdx % caravanStopSpecs.length].name;
          curEconomy = EconomyEngine.processCaravanTrade(curEconomy, cur.name, arrivedRegion);
          food = curEconomy.foodSupply;
          wood = curEconomy.woodSupply;
          stone = curEconomy.stoneSupply;
          ore = curEconomy.oreSupply;
          treasury = curEconomy.treasury;
          caravanIdx = (caravanIdx + 1) % caravanStops.length;
        } else if (isSleepTime) {
          newEnergy = Math.min(100, newEnergy + gameMinutesElapsed * 0.28);
        } else if (
          actionText.startsWith('Bersosialisasi') ||
          actionText.startsWith('Berkumpul di')
        ) {
          newSocial = Math.min(100, newSocial + gameMinutesElapsed * 0.25);
        }
      }

      // 5. Work output & skill progression ticks (blocked when sick/isolated/retired)
      let nextSkill = cur.skillLevel;
      let nextMemory = cur.memoryLog;
      if (
        distToDest < 3.0 &&
        !isSleepTime &&
        !isStormShelter &&
        !cur.isCaravan &&
        !isIsolated &&
        !isRetired
      ) {
        const diseasePenalty =
          isInfected && cur.diseaseState
            ? 1 - (DISEASE_CATALOG[cur.diseaseState.diseaseId]?.workAbilityPenalty ?? 0.5)
            : 1;
        const workFactor =
          (gameMinutesElapsed / 45) * (1 + cur.skillLevel * 0.1) * Math.max(0.1, diseasePenalty);
        const weatherCropMult =
          cur.occupation === Occupation.FARMER ? WEATHER_INFO[weather].cropGrowthMultiplier : 1;
        const farmTechBonus = unlockedTechIds.includes('tech_irrigation') ? 1 : 0;
        const policyFoodBonus = policy === VillagePolicy.FOOD_SUBSIDY ? 1 : 0;
        const steelTechBonus = unlockedTechIds.includes('tech_steel_forging') ? 1 : 0;
        if (rng.nextFloat() < workFactor * weatherCropMult * 0.35) {
          switch (cur.occupation) {
            case Occupation.FARMER:
              food += 2 + farmTechBonus + policyFoodBonus;
              coins += 3;
              break;
            case Occupation.WOODCUTTER:
              wood += 1 + steelTechBonus;
              coins += 3;
              break;
            case Occupation.MINER:
              stone += 1 + steelTechBonus;
              if (rng.nextFloat() < 0.38 + steelTechBonus * 0.2) ore += 1;
              coins += 4;
              break;
            case Occupation.MERCHANT:
              treasury += 5;
              coins += 5;
              break;
            case Occupation.BLACKSMITH:
              if (ore > 0) {
                ore -= 1;
                treasury += 9 + steelTechBonus * 4;
                coins += 6;
              }
              break;
            default:
              break;
          }
          if (nextSkill < 5 && cur.occupation !== Occupation.UNEMPLOYED && rng.nextFloat() < 0.08) {
            nextSkill += 1;
            nextMemory = [
              ...nextMemory,
              `Keahlian ${OCCUPATION_INFO[cur.occupation].displayName} meningkat ke Lv.${nextSkill}.`,
            ].slice(-8);
          }
        }
      }

      const updatedEnergy =
        isSleepTime && distToDest < 2.2
          ? Math.min(100, newEnergy + gameMinutesElapsed * 0.32)
          : newEnergy;
      const policyHappyBonus = policy === VillagePolicy.TAX_RELIEF ? 10 : 0;
      const happiness = Math.max(
        10,
        Math.min(100, (updatedEnergy + newHunger + newSocial) / 3 + policyHappyBonus)
      );

      return {
        ...cur,
        x: nextX,
        z: nextZ,
        y: TerrainEngine.getSurfaceHeight(nextX, nextZ, roads),
        facingDeg: nextFacingDeg,
        targetX: destX,
        targetZ: destZ,
        waypoints,
        lodTier,
        caravanRouteIndex: caravanIdx,
        energy: updatedEnergy,
        hunger: newHunger,
        social: newSocial,
        happiness,
        coins,
        skillLevel: nextSkill,
        memoryLog: nextMemory,
        currentAction: actionText,
      };
    });

    // 5b. Peer relationship growth among nearby socializing citizens (both plaza & Inn)
    if (hour >= 17 && hour <= 20) {
      for (let i = 0; i < updated.length; i++) {
        const a = updated[i];
        if (
          !a.currentAction.startsWith('Bersosialisasi') &&
          !a.currentAction.startsWith('Berkumpul di')
        ) {
          continue;
        }
        const peer = updated.find(
          (b) => b.id !== a.id && Math.hypot(b.x - a.x, b.z - a.z) < 5.5
        );
        if (!peer) continue;
        if (rng.nextFloat() < 0.18) {
          const rels = { ...a.relationships };
          rels[peer.id] = Math.min(100, (rels[peer.id] ?? 15) + 2);
          updated[i] = { ...a, relationships: rels };
        }
      }
    }

    // 6. Autonomous marriage & birth (delegated to HumanLifeEngine when kernel is active)
    if (!skipDemographics && dayRolledOver) {
      const housingCap = getHousingCapacity(buildings);
      const singleAdults = updated.filter(
        (n) => n.lifeStage === LifeStage.ADULT && n.partnerId === null && !n.isCaravan
      );
      if (singleAdults.length >= 2 && rng.nextFloat() < 0.25) {
        const a = singleAdults[0];
        const b = singleAdults[1];
        const idxA = updated.findIndex((n) => n.id === a.id);
        const idxB = updated.findIndex((n) => n.id === b.id);
        if (idxA >= 0 && idxB >= 0) {
          updated[idxA] = {
            ...updated[idxA],
            partnerId: b.id,
            memoryLog: [
              ...updated[idxA].memoryLog,
              `Menikah dengan ${b.name} pada Hari ${time.day}.`,
            ].slice(-8),
          };
          updated[idxB] = {
            ...updated[idxB],
            partnerId: a.id,
            householdId: a.householdId,
            homeBuildingId: a.homeBuildingId,
            memoryLog: [
              ...updated[idxB].memoryLog,
              `Menikah dengan ${a.name} pada Hari ${time.day}.`,
            ].slice(-8),
          };
          events.push(`${a.name} dan ${b.name} menikah dan membentuk keluarga bersama!`);
        }
      }

      const marriedAdult = updated.find(
        (n) => n.lifeStage === LifeStage.ADULT && n.partnerId !== null && n.childrenIds.length < 2
      );
      if (marriedAdult && updated.length < housingCap && food >= 22 && rng.nextFloat() < 0.2) {
        const childId = `npc_gen_${time.year}_${time.day}_${updated.length + 1}`;
        const childNames = ['Nadia', 'Kiran', 'Raka', 'Tania', 'Damar', 'Lira', 'Bima'];
        const childName = childNames[updated.length % childNames.length];
        const home = buildings.find((b) => b.id === marriedAdult.homeBuildingId);
        const [cx, cz] = home
          ? TerrainEngine.getBuildingExteriorSpot(home, 0, 1.05)
          : [TerrainEngine.VILLAGE_CENTER_X, TerrainEngine.VILLAGE_CENTER_Z + 2.4];
        const personalities = Object.values(Personality);
        const child: NpcEntity = {
          id: childId,
          name: childName,
          ageYears: 1,
          genderPresentation: updated.length % 2 === 0 ? 'Perempuan' : 'Laki-laki',
          lifeStage: LifeStage.CHILD,
          personality: personalities[rng.nextInt(personalities.length)],
          occupation: Occupation.STUDENT,
          previousOccupation: Occupation.STUDENT,
          energy: 95,
          hunger: 90,
          social: 90,
          happiness: 95,
          coins: 0,
          skillLevel: 1,
          householdId: marriedAdult.householdId,
          homeBuildingId: marriedAdult.homeBuildingId,
          homeRegionId: marriedAdult.homeRegionId,
          isCaravan: false,
          caravanRouteIndex: 0,
          partnerId: null,
          parentIds: [marriedAdult.id, ...(marriedAdult.partnerId ? [marriedAdult.partnerId] : [])],
          childrenIds: [],
          relationships: {},
          x: cx,
          z: cz,
          y: TerrainEngine.getHeight(cx, cz),
          facingDeg: 0,
          targetX: cx,
          targetZ: cz,
          waypoints: [],
          lodTier: NpcLodTier.FULL,
          currentAction: 'Bermain di Sekitar Rumah',
          workSpotX: cx,
          workSpotZ: cz,
          appearance: this.appearanceForOccupation(
            {
              skinColorHex: marriedAdult.appearance.skinColorHex,
              hairColorHex: marriedAdult.appearance.hairColorHex,
              outfitPrimaryHex: OCCUPATION_INFO[Occupation.STUDENT].primaryColorHex,
              outfitAccentHex: OCCUPATION_INFO[Occupation.STUDENT].accentColorHex,
              accessory: NpcAccessory.STUDENT_SATCHEL,
            },
            Occupation.STUDENT,
            LifeStage.CHILD
          ),
          memoryLog: [`Lahir di Desa Everdale pada Tahun ${time.year}, Hari ${time.day}.`],
        };
        const p1Idx = updated.findIndex((n) => n.id === marriedAdult.id);
        if (p1Idx >= 0) {
          updated[p1Idx] = {
            ...updated[p1Idx],
            childrenIds: [...updated[p1Idx].childrenIds, childId],
          };
        }
        if (marriedAdult.partnerId) {
          const p2Idx = updated.findIndex((n) => n.id === marriedAdult.partnerId);
          if (p2Idx >= 0) {
            updated[p2Idx] = {
              ...updated[p2Idx],
              childrenIds: [...updated[p2Idx].childrenIds, childId],
            };
          }
        }
        updated.push(child);
        food -= 4;
        events.push(`Kelahiran baru di Everdale: ${childName} lahir dalam keluarga ${marriedAdult.name}!`);
      }
    }

    const syncedEcon: SettlementEconomy = {
      ...curEconomy,
      foodSupply: Math.max(0, food),
      woodSupply: Math.max(0, wood),
      stoneSupply: Math.max(0, stone),
      oreSupply: Math.max(0, ore),
      treasury,
    };
    const [finalEconomy, finalRegions] = EconomyEngine.updateSettlementEconomy(
      syncedEcon,
      updated,
      buildings,
      regions
    );

    return {
      npcs: updated,
      economy: finalEconomy,
      regions: finalRegions,
      events,
    };
  },
};
