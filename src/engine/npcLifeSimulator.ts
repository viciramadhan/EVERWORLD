import { VillagePolicy } from '../model/blueprintModels';
import {
  Building,
  BuildingType,
  CaravanCargo,
  ConstructionProject,
  LIFE_STAGE_DISPLAY,
  LifeStage,
  NpcAccessory,
  NpcAppearance,
  NpcEntity,
  NpcLodTier,
  NpcMovementState,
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
import {
  ExteriorActivitySlot,
  ExteriorSlotRole,
  getBuildingDoorWorldSpot,
  getBuildingExteriorSlots,
  getGuardPatrolWaypoints,
  getPlazaSocialSlots,
  isEnterableBuilding,
} from './buildingInteriorSystem';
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
import {
  decayNpcEmotionState,
  executeNpcSocialExchange,
} from './npcIntelligenceEngine';
import { SeededRandom, hashString } from './prng';
import { TerrainEngine } from './terrainEngine';

export interface NpcMovementDiagnostics {
  stuckRecoveries: number;
  crowdAvoidanceAdjustments: number;
  indoorEntries: number;
  indoorExits: number;
  repathsTriggered: number;
  slotReservations: number;
}

export interface NpcTickResult {
  npcs: NpcEntity[];
  economy: SettlementEconomy;
  regions: SettlementRegion[];
  events: string[];
  diagnostics?: NpcMovementDiagnostics;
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
  if (
    actionText.includes('Beristirahat di Rumah') ||
    actionText.includes('Tidur') ||
    actionText.includes('Sarapan')
  ) {
    return 'REST';
  }
  if (actionText.includes('Bersosialisasi') || actionText.includes('Berkumpul di')) {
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
  return ((fromDeg + diff * Math.max(0, Math.min(1, factor))) % 360 + 360) % 360;
}

function getIndividualScheduleOffsetHours(npcId: string): number {
  const h = Math.abs(hashString(npcId));
  // Deterministic -0.55h to +0.55h (-33 to +33 min) individual daily rhythm variation
  return ((h % 67) - 33) / 60;
}

function normalizeAdjustedHour(rawMinuteOfDay: number, offsetHours: number): number {
  const h = (rawMinuteOfDay / 60 + offsetHours) % 24;
  return h < 0 ? h + 24 : h;
}

interface PlannedNpcIntent {
  cur: NpcEntity;
  lodTier: NpcLodTier;
  destX: number;
  destZ: number;
  desiredFacingDeg: number | null;
  assignedSlotId: string | null;
  actionText: string;
  wantsIndoorsBuildingId: string | null;
  exitingFromBuildingId: string | null;
  isSleepOrRest: boolean;
  isHomeBound: boolean;
  needsRestEnergy: boolean;
  newEnergy: number;
  newHunger: number;
  newSocial: number;
  coins: number;
  nextSkill: number;
  nextMemory: string[];
  caravanIdx: number;
  caravanCargo: CaravanCargo | null;
  lastCaravanSettledKey: string | null;
  patrolIndex: number;
  patrolWaitTimer: number;
  activityDwellTimer: number;
  baseMaxSpeed: number;
  nextAiAction: NpcEntity['aiAction'];
  nextAiActionTimer: number | undefined;
  nextLastDialogue: NpcEntity['lastDialogue'];
  nextLastDialogueTimer: number | undefined;
  nextEmotionState: { emotion: NonNullable<NpcEntity['emotion']>; emotionIntensity: number } | null;
  nextSocialChatCooldown: number | undefined;
}

// Persistent layout-keyed navigation slot caches (invalidated automatically when buildings or roads change)
let cachedLayoutSignature = '';
let persistentBuildingSlotsCache = new Map<string, ExteriorActivitySlot[]>();
let persistentPlazaSlotsCache = new Map<string, ExteriorActivitySlot[]>();
let persistentGuardPatrolCache = new Map<string, Array<[number, number]>>();
let persistentWoodcutterSpotCache = new Map<string, [number, number]>();
let persistentCaravanStopsCache: Array<{ regionId: string; name: string; pos: [number, number] }> | null = null;

function computeLayoutSignature(buildings: Building[], roads: RoadSegment[]): string {
  let hash = buildings.length * 131 + roads.length * 17;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    hash = ((hash * 31) ^ (Math.round(b.x * 4) + Math.round(b.z * 7) + b.rotationDeg)) | 0;
  }
  return `${buildings.length}:${roads.length}:${hash}`;
}

function ensureLayoutCaches(buildings: Building[], roads: RoadSegment[]): void {
  const sig = computeLayoutSignature(buildings, roads);
  if (sig !== cachedLayoutSignature) {
    cachedLayoutSignature = sig;
    persistentBuildingSlotsCache = new Map();
    persistentPlazaSlotsCache = new Map();
    persistentGuardPatrolCache = new Map();
    persistentWoodcutterSpotCache = new Map();
    persistentCaravanStopsCache = null;
  }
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

    const safeDt = Math.max(0.016, Math.min(1.5, dtSeconds));
    const stepSeed =
      Math.floor((time.year * 120 + time.day) * 1440 + time.minuteOfDay) + npcs.length * 31;
    const rng = params.rng ?? new SeededRandom(stepSeed || 1337);

    const diagnostics: NpcMovementDiagnostics = {
      stuckRecoveries: 0,
      crowdAvoidanceAdjustments: 0,
      indoorEntries: 0,
      indoorExits: 0,
      repathsTriggered: 0,
      slotReservations: 0,
    };

    let curEconomy = economy;
    let curRegions = regions;
    let food = economy.foodSupply;
    let wood = economy.woodSupply;
    let stone = economy.stoneSupply;
    let ore = economy.oreSupply;
    let treasury = economy.treasury;
    const events: string[] = [];

    const buildingById = new Map<string, Building>();
    for (const b of buildings) {
      buildingById.set(b.id, b);
    }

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
    const everdaleInn = findBuilding(BuildingType.INN, 'reg_everdale');

    const spotOf = (bld: Building, lateral = 0, extra = 1.1): [number, number] =>
      TerrainEngine.getSafeBuildingApproachSpot(bld, buildings, roads, lateral, extra);

    // Reuse persistent layout-keyed caches across ticks (eliminates redundant per-tick walkability scans)
    ensureLayoutCaches(buildings, roads);
    const getSlotsForBuilding = (bld: Building): ExteriorActivitySlot[] => {
      let slots = persistentBuildingSlotsCache.get(bld.id);
      if (!slots) {
        slots = getBuildingExteriorSlots(bld, buildings, roads);
        persistentBuildingSlotsCache.set(bld.id, slots);
      }
      return slots;
    };

    const getSlotsForPlaza = (regionKey: string, cx: number, cz: number): ExteriorActivitySlot[] => {
      let slots = persistentPlazaSlotsCache.get(regionKey);
      if (!slots) {
        slots = getPlazaSocialSlots(cx, cz, buildings, roads, regionKey);
        persistentPlazaSlotsCache.set(regionKey, slots);
      }
      return slots;
    };

    const getPatrolForRegion = (regionId: string, cx: number, cz: number): Array<[number, number]> => {
      let pts = persistentGuardPatrolCache.get(regionId);
      if (!pts) {
        pts = getGuardPatrolWaypoints(regionId, cx, cz, buildings, roads);
        persistentGuardPatrolCache.set(regionId, pts);
      }
      return pts;
    };

    // Unique slot reservation registry for this tick (no two NPCs share one slot!)
    const reservedSlots = new Set<string>();
    const reserveSlotFromPool = (
      pool: ExteriorActivitySlot[],
      preferredRoles: ExteriorSlotRole[],
      previousSlotId: string | null | undefined,
      npcHash: number
    ): ExteriorActivitySlot | null => {
      if (pool.length === 0) return null;

      // Keep current slot if still matches one of the preferred roles and isn't taken
      if (previousSlotId) {
        const existing = pool.find(
          (s) => s.slotId === previousSlotId && preferredRoles.includes(s.role)
        );
        if (existing && !reservedSlots.has(existing.slotId)) {
          reservedSlots.add(existing.slotId);
          diagnostics.slotReservations++;
          return existing;
        }
      }

      // Search preferred roles in priority order with deterministic start offset
      for (const role of preferredRoles) {
        const matching = pool.filter((s) => s.role === role);
        for (let i = 0; i < matching.length; i++) {
          const candidate = matching[(npcHash + i) % matching.length];
          if (!reservedSlots.has(candidate.slotId)) {
            reservedSlots.add(candidate.slotId);
            diagnostics.slotReservations++;
            return candidate;
          }
        }
      }

      // Fallback to any free slot in pool
      for (let i = 0; i < pool.length; i++) {
        const candidate = pool[(npcHash + i) % pool.length];
        if (!reservedSlots.has(candidate.slotId)) {
          reservedSlots.add(candidate.slotId);
          diagnostics.slotReservations++;
          return candidate;
        }
      }

      // Overflow ring around first slot so even 30 NPCs at 1 building never share identical (x, z)
      const anchor = pool[0];
      const overflowIdx = reservedSlots.size + (npcHash % 7);
      const angle = overflowIdx * 1.15;
      const radius = 1.65 + (overflowIdx % 4) * 0.65;
      const ox = anchor.x + Math.cos(angle) * radius;
      const oz = anchor.z + Math.sin(angle) * radius;
      const [sx, sz] = NavigationEngine.isWalkablePoint(ox, oz, buildings, roads, 0.4)
        ? [ox, oz]
        : NavigationEngine.findNearestWalkablePoint(ox, oz, buildings, roads, 8);
      const overflowId = `${anchor.buildingId}:overflow_${overflowIdx}`;
      reservedSlots.add(overflowId);
      diagnostics.slotReservations++;
      return {
        slotId: overflowId,
        buildingId: anchor.buildingId,
        role: preferredRoles[0] ?? 'QUEUE',
        x: sx,
        z: sz,
        facingDeg: anchor.facingDeg,
      };
    };

    if (!persistentCaravanStopsCache) {
      const sunMarket = findBuilding(BuildingType.MARKET, 'reg_sunmeadow');
      const coralMarket = findBuilding(BuildingType.MARKET, 'reg_coralbay');
      const frostForge = findBuilding(BuildingType.FORGE, 'reg_frostpeak');
      const greenWorkshop = findBuilding(BuildingType.WORKSHOP, 'reg_greenheart');
      const silverForge = findBuilding(BuildingType.FORGE, 'reg_silverpeak');
      const solMarket = findBuilding(BuildingType.MARKET, 'reg_solhaven');
      const nordMarket = findBuilding(BuildingType.MARKET, 'reg_nordwatch');
      const westMarket = findBuilding(BuildingType.MARKET, 'reg_westport');
      const dawnMarket = findBuilding(BuildingType.MARKET, 'reg_dawnhaven');
      const emberForge = findBuilding(BuildingType.FORGE, 'reg_emberhold');

      const builtStops: Array<{ regionId: string; name: string; pos: [number, number] }> = [
        { regionId: 'reg_everdale', name: 'Pasar Everdale', pos: market ? spotOf(market, 0, 1.3) : [18, -10] },
        { regionId: 'reg_oakhaven', name: 'Pelabuhan Oakhaven', pos: dock ? spotOf(dock, 0, 1.3) : [-34, 14] },
        { regionId: 'reg_ironcrest', name: 'Pos Tambang Ironcrest', pos: forge ? spotOf(forge, 0, 1.3) : [58, -14] },
      ];
      if (sunMarket) {
        builtStops.push({ regionId: 'reg_sunmeadow', name: 'Pasar Sunmeadow', pos: spotOf(sunMarket, 0, 1.3) });
      }
      if (coralMarket) {
        builtStops.push({ regionId: 'reg_coralbay', name: 'Teluk Coralbay', pos: spotOf(coralMarket, 0, 1.3) });
      }
      if (frostForge) {
        builtStops.push({ regionId: 'reg_frostpeak', name: 'Benteng Frostpeak', pos: spotOf(frostForge, 0, 1.3) });
      }
      if (greenWorkshop) {
        builtStops.push({ regionId: 'reg_greenheart', name: 'Hutan Purba Greenheart', pos: spotOf(greenWorkshop, 0, 1.3) });
      }
      if (silverForge) {
        builtStops.push({ regionId: 'reg_silverpeak', name: 'Dataran Tinggi Silverpeak', pos: spotOf(silverForge, 0, 1.3) });
      }
      if (solMarket) {
        builtStops.push({ regionId: 'reg_solhaven', name: 'Kota Dagang Solhaven', pos: spotOf(solMarket, 0, 1.3) });
      }
      if (nordMarket) {
        builtStops.push({ regionId: 'reg_nordwatch', name: 'Kota Benteng Nordwatch', pos: spotOf(nordMarket, 0, 1.3) });
      }
      if (westMarket) {
        builtStops.push({ regionId: 'reg_westport', name: 'Kota Pelabuhan Westport', pos: spotOf(westMarket, 0, 1.3) });
      }
      if (dawnMarket) {
        builtStops.push({ regionId: 'reg_dawnhaven', name: 'Kota Lembah Dawnhaven', pos: spotOf(dawnMarket, 0, 1.3) });
      }
      if (emberForge) {
        builtStops.push({ regionId: 'reg_emberhold', name: 'Kota Tambang Emberhold', pos: spotOf(emberForge, 0, 1.3) });
      }
      persistentCaravanStopsCache = builtStops;
    }
    const caravanStopSpecs = persistentCaravanStopsCache;
    const caravanStops = caravanStopSpecs.map((s) => s.pos);

    const hour = getTimeHour(time);
    let backgroundEvaluationsUsed = 0;

    // PASS 1: Schedule, Utility Decision, Unique Slot Reservation, and Indoor Intent Planning
    const intents: PlannedNpcIntent[] = npcs.map((npc, idx) => {
      let cur = npc;
      const npcHash = Math.abs(hashString(cur.id)) + idx;
      const distToPlayer = Math.hypot(cur.x - playerX, cur.z - playerZ);
      const lodTier = distToPlayer <= 54 ? NpcLodTier.FULL : NpcLodTier.BACKGROUND;

      // 1. Aging & life stage progression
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

      // 3. Individualized daily schedule clock (staggered +/- 33 min per villager)
      const offsetHours = getIndividualScheduleOffsetHours(cur.id);
      const personalHour = normalizeAdjustedHour(time.minuteOfDay, offsetHours);

      const home =
        buildingById.get(cur.homeBuildingId) ??
        buildings.find(
          (b) => b.type === BuildingType.STARTER_HOUSE || b.type === BuildingType.PLAYER_CABIN
        );
      const isStormShelter =
        weather === WeatherType.BADAI_PETIR &&
        cur.occupation !== Occupation.GUARD &&
        !cur.isCaravan;
      const wasSleeping =
        cur.currentAction.includes('Beristirahat di Rumah') ||
        cur.currentAction.includes('Tidur') ||
        cur.currentAction.includes('Sarapan');
      const needsRestEnergy = newEnergy < 18 || (wasSleeping && newEnergy < 55);
      const isNightSleepWindow =
        (personalHour >= 21.6 || personalHour < 5.75 || needsRestEnergy) && !cur.isCaravan;
      const isMorningPrepWindow =
        personalHour >= 5.75 && personalHour < 6.85 && !cur.isCaravan && cur.occupation !== Occupation.GUARD;
      const isEveningSocialWindow =
        personalHour >= 17.0 && personalHour < 21.1 && !cur.isCaravan;
      const isMiddayBreakWindow =
        personalHour >= 12.15 &&
        personalHour < 13.05 &&
        !cur.isCaravan &&
        cur.occupation !== Occupation.GUARD;

      const assignedAsBuilder = activeProject?.assignedWorkerIds.includes(cur.id) === true;
      let caravanIdx = cur.caravanRouteIndex;
      let patrolIndex = cur.patrolIndex ?? (npcHash % 5);
      let patrolWaitTimer = Math.max(0, (cur.patrolWaitTimer ?? 0) - safeDt);
      let activityDwellTimer = Math.max(0, (cur.activityDwellTimer ?? 0) - safeDt);

      const isInfected = cur.diseaseState?.stage === DiseaseStage.INFECTED;
      const isIsolated = Boolean(cur.diseaseState?.isolated);
      const isRetired =
        (cur.detailedLifeStage === HumanLifecycleStage.ELDERLY ||
          cur.occupation === Occupation.UNEMPLOYED) &&
        !cur.isCaravan;

      const regionRisk = clamp(regionDangerByRegionId[cur.homeRegionId] ?? 0.06, 0, 0.85);
      const outdoorRisk = clamp((isStormShelter ? 0.68 : 0.05) + regionRisk, 0, 0.9);
      const criticalNeedUrgency = Math.max(
        isIsolated || isInfected || isStormShelter ? 0.96 : 0,
        isNightSleepWindow ? 0.91 : 0,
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
            needUrgency: isNightSleepWindow
              ? 0.91
              : isMorningPrepWindow
                ? 0.72
                : clamp((100 - newEnergy) / 100, 0, 1),
            economicGain: 0,
            socialNorm: isNightSleepWindow || isMorningPrepWindow ? 0.9 : 0.18,
            riskFactor: 0.02,
            isSurvivalAction: isNightSleepWindow || newEnergy < 25,
          },
          {
            id: 'EAT_OR_SOCIAL',
            needUrgency: isMiddayBreakWindow
              ? 0.62
              : clamp(((100 - newSocial) * 0.65 + (100 - newHunger) * 0.35) / 100, 0, 1),
            economicGain: 0.15,
            socialNorm: isEveningSocialWindow ? 0.88 : isMiddayBreakWindow ? 0.7 : 0.22,
            riskFactor: outdoorRisk * 0.7,
          },
          {
            id: 'RETIRE_LEISURE',
            needUrgency: isRetired ? 0.52 : 0.02,
            economicGain: 0.05,
            socialNorm: isRetired ? 0.88 : 0.05,
            riskFactor: outdoorRisk * 0.5,
          },
          {
            id: 'WORK',
            needUrgency: clamp(newEnergy / 100, 0.2, 0.85),
            economicGain: isRetired ? 0.05 : assignedAsBuilder ? 0.96 : 0.86,
            socialNorm:
              isNightSleepWindow || isMorningPrepWindow
                ? 0.12
                : isEveningSocialWindow
                  ? 0.25
                  : 0.9,
            riskFactor: cur.occupation === Occupation.GUARD ? outdoorRisk * 0.25 : outdoorRisk,
          },
        ];

        const utilitySelection = selectUtilityActionWithHysteresis({
          candidates,
          weights: getUtilityWeightsForOccupation(cur.occupation),
          currentActionId: previousActionId,
          criticalNeedUrgency: Math.max((100 - newEnergy) / 100, (100 - newHunger) / 100),
        });
        chosenActionId = utilitySelection.chosenId;
      }

      let destX = cur.workSpotX;
      let destZ = cur.workSpotZ;
      let desiredFacingDeg: number | null = null;
      let assignedSlotId: string | null = null;
      let actionText = cur.currentAction;
      let wantsIndoorsBuildingId: string | null = null;
      let isSleepOrRest = false;
      let isHomeBound = false;

      const assignBuildingSlot = (
        bld: Building | undefined,
        roles: ExteriorSlotRole[],
        fallbackX: number,
        fallbackZ: number
      ): void => {
        if (!bld) {
          destX = fallbackX;
          destZ = fallbackZ;
          return;
        }
        const slot = reserveSlotFromPool(getSlotsForBuilding(bld), roles, cur.assignedSlotId, npcHash);
        if (slot) {
          destX = slot.x;
          destZ = slot.z;
          desiredFacingDeg = slot.facingDeg;
          assignedSlotId = slot.slotId;
        } else {
          const [sx, sz] = spotOf(bld, 0, 1.2);
          destX = sx;
          destZ = sz;
        }
      };

      const targetDoorForIndoorEntry = (bld: Building): void => {
        const door = getBuildingDoorWorldSpot(bld);
        destX = door.approachX;
        destZ = door.approachZ;
        desiredFacingDeg = door.facingDeg;
        assignedSlotId = `${bld.id}:door_entry`;
        wantsIndoorsBuildingId = bld.id;
      };

      const homeReg = regions.find((r) => r.id === cur.homeRegionId);
      const regCenterX = homeReg?.centerX ?? TerrainEngine.VILLAGE_CENTER_X;
      const regCenterZ = homeReg?.centerZ ?? TerrainEngine.VILLAGE_CENTER_Z;
      const localInn = findBuilding(BuildingType.INN, cur.homeRegionId) ?? everdaleInn;
      const localMarket = findBuilding(BuildingType.MARKET, cur.homeRegionId) ?? market;
      const localFarm = findBuilding(BuildingType.FARM, cur.homeRegionId) ?? farm;
      const localWorkshop = findBuilding(BuildingType.WORKSHOP, cur.homeRegionId) ?? workshop;
      const localForge = findBuilding(BuildingType.FORGE, cur.homeRegionId) ?? forge ?? localWorkshop;
      const localGuardhouse = findBuilding(BuildingType.GUARDHOUSE, cur.homeRegionId) ?? guardhouse;
      const localClinic = findBuilding(BuildingType.CLINIC, cur.homeRegionId) ?? clinic;

      let caravanCargo: CaravanCargo | null = cur.caravanCargo ?? null;
      let lastCaravanSettledKey: string | null = cur.lastCaravanSettledKey ?? null;

      // Resolve concrete target destination & indoor/outdoor intent
      if (isIsolated || (isInfected && localClinic) || chosenActionId === 'SHELTER_OR_CLINIC') {
        const shelter = isIsolated || isInfected ? (localClinic ?? home) : home;
        if (shelter && isEnterableBuilding(shelter)) {
          targetDoorForIndoorEntry(shelter);
        } else {
          assignBuildingSlot(shelter, ['REST', 'DOOR_ENTRY'], cur.workSpotX, cur.workSpotZ);
        }
        isHomeBound = true;
        isSleepOrRest = true;
        actionText = isIsolated
          ? 'Karantina Pemulihan di Klinik'
          : isInfected
            ? 'Sakit — Berobat di Klinik'
            : 'Berteduh dari Badai Petir';
        newEnergy = Math.min(100, newEnergy + gameMinutesElapsed * 0.22);
      } else if (cur.isCaravan) {
        const stopIdx = caravanIdx % caravanStops.length;
        const stop = caravanStops[stopIdx];
        const stopSpec = caravanStopSpecs[stopIdx];
        const stopName = stopSpec?.name ?? 'Pos Niaga';
        const stopRegionId = stopSpec?.regionId ?? 'reg_everdale';

        if (!caravanCargo) {
          const originReg = curRegions.find((r) => r.id === cur.homeRegionId);
          const initKey = `${cur.id}_y${time.year}_d${time.day}_init${stopIdx}`;
          caravanCargo = EconomyEngine.buildCaravanCargo(originReg, stopRegionId, initKey);
        }

        if (Math.hypot(cur.x - stop[0], cur.z - stop[1]) < 3.4) {
          if (activityDwellTimer <= 0) {
            const settlementKey = `${cur.id}_y${time.year}_d${time.day}_leg${stopIdx}_m${Math.floor(time.minuteOfDay / 10)}`;
            if (lastCaravanSettledKey !== settlementKey) {
              const destRegion = curRegions.find((r) => r.id === stopRegionId);
              const priceMult = destRegion?.market?.priceIndex ?? 1.0;
              const cargoToDeliver: CaravanCargo = {
                ...caravanCargo,
                destinationRegionId: stopRegionId,
                settlementKey,
              };
              const beforeTreasury = curEconomy.treasury;
              const tradedEcon = EconomyEngine.processCaravanTrade(
                {
                  ...curEconomy,
                  foodSupply: food,
                  woodSupply: wood,
                  stoneSupply: stone,
                  oreSupply: ore,
                  treasury,
                },
                cur.name,
                stopName,
                {
                  settlementKey,
                  cargo: cargoToDeliver,
                  priceMultiplier: priceMult,
                }
              );
              if (tradedEcon.treasury !== beforeTreasury) {
                curEconomy = tradedEcon;
                food = tradedEcon.foodSupply;
                wood = tradedEcon.woodSupply;
                stone = tradedEcon.stoneSupply;
                ore = tradedEcon.oreSupply;
                treasury = tradedEcon.treasury;
                curRegions = EconomyEngine.applyCaravanRegionalDelivery(
                  curRegions,
                  cargoToDeliver,
                  time.day
                );
                coins += Math.max(4, Math.round((tradedEcon.treasury - beforeTreasury) * 0.35));
                lastCaravanSettledKey = settlementKey;
              }
            }

            caravanIdx = (caravanIdx + 1) % caravanStops.length;
            const nextSpec = caravanStopSpecs[caravanIdx % caravanStopSpecs.length];
            const originReg = curRegions.find((r) => r.id === stopRegionId);
            const nextKey = `${cur.id}_y${time.year}_d${time.day}_to${caravanIdx}`;
            caravanCargo = EconomyEngine.buildCaravanCargo(
              originReg,
              nextSpec?.regionId ?? 'reg_everdale',
              nextKey
            );
            activityDwellTimer = 6.0;
          }
        }
        const nextStop = caravanStops[caravanIdx % caravanStops.length];
        const nextStopName = caravanStopSpecs[caravanIdx % caravanStopSpecs.length]?.name ?? stopName;
        destX = nextStop[0];
        destZ = nextStop[1];
        actionText =
          weather === WeatherType.BADAI_PETIR
            ? `Karavan Niaga (Tertahan Badai) menuju ${nextStopName}`
            : `Karavan Niaga menuju ${nextStopName}`;
      } else if (isNightSleepWindow || isMorningPrepWindow || chosenActionId === 'REST') {
        isHomeBound = true;
        isSleepOrRest = true;
        if (home && isEnterableBuilding(home)) {
          targetDoorForIndoorEntry(home);
        } else {
          assignBuildingSlot(home, ['REST', 'DOOR_ENTRY'], cur.workSpotX, cur.workSpotZ);
        }
        if (isMorningPrepWindow && !needsRestEnergy) {
          actionText = 'Sarapan & Bersiap di Rumah';
        } else if (cur.insideBuildingId === home?.id) {
          actionText = needsRestEnergy ? 'Tidur Memulihkan Energi' : 'Beristirahat di Rumah';
        } else {
          actionText = 'Berjalan Pulang ke Rumah';
        }
      } else if (assignedAsBuilder && activeProject) {
        const buildAngle = (npcHash % 6) * (Math.PI / 3);
        destX = activeProject.x + Math.cos(buildAngle) * 2.55;
        destZ = activeProject.z + Math.sin(buildAngle) * 2.55;
        actionText = `Membangun ${activeProject.targetName}`;
      } else if (
        cur.lifeStage === LifeStage.CHILD ||
        cur.lifeStage === LifeStage.STUDENT ||
        cur.occupation === Occupation.STUDENT
      ) {
        if (personalHour >= 7.4 && personalHour <= 13.5) {
          const localWell = findBuilding(BuildingType.WELL, cur.homeRegionId);
          const studyBld = localWell ?? localGuardhouse ?? well ?? home;
          assignBuildingSlot(studyBld, ['SOCIAL', 'QUEUE', 'WORK'], regCenterX + 2.5, regCenterZ + 2.5);
          actionText = 'Belajar & Mengamati Desa';
        } else if (isEveningSocialWindow && home && isEnterableBuilding(home) && personalHour >= 19.2) {
          isHomeBound = true;
          targetDoorForIndoorEntry(home);
          actionText = 'Pulang Belajar di Rumah';
        } else {
          assignBuildingSlot(home, ['SOCIAL', 'REST', 'DOOR_ENTRY'], cur.workSpotX, cur.workSpotZ);
          actionText = 'Bermain di Halaman Rumah';
        }
      } else if (chosenActionId === 'RETIRE_LEISURE' || isRetired) {
        if (personalHour >= 17.5 && localInn && isEnterableBuilding(localInn) && npcHash % 2 === 0) {
          targetDoorForIndoorEntry(localInn);
          actionText = `Berkumpul di ${localInn.name}`;
        } else if (personalHour >= 9.0 && personalHour <= 16.5) {
          const plazaSlots = getSlotsForPlaza(cur.homeRegionId, regCenterX, regCenterZ);
          const slot = reserveSlotFromPool(plazaSlots, ['SOCIAL'], cur.assignedSlotId, npcHash);
          if (slot) {
            destX = slot.x;
            destZ = slot.z;
            desiredFacingDeg = slot.facingDeg;
            assignedSlotId = slot.slotId;
          } else {
            destX = regCenterX + 3.2;
            destZ = regCenterZ + 2.5;
          }
          actionText = 'Menikmati Masa Pensiun';
        } else if (home && isEnterableBuilding(home)) {
          isHomeBound = true;
          targetDoorForIndoorEntry(home);
          actionText = 'Beristirahat di Rumah';
        } else {
          assignBuildingSlot(home, ['REST', 'SOCIAL'], cur.workSpotX, cur.workSpotZ);
          actionText = 'Menikmati Masa Pensiun';
        }
      } else if (
        chosenActionId === 'EAT_OR_SOCIAL' ||
        isEveningSocialWindow ||
        isMiddayBreakWindow
      ) {
        // Staggered evening social split: some enter Inn/Tavern, some gather in static plaza clusters, some visit Market
        const socialChoice = npcHash % 5;
        if (localInn && isEnterableBuilding(localInn) && (socialChoice === 0 || socialChoice === 1)) {
          targetDoorForIndoorEntry(localInn);
          actionText = `Berkumpul di ${localInn.name}`;
        } else if (localMarket && socialChoice === 2 && personalHour < 19.5) {
          assignBuildingSlot(localMarket, ['QUEUE', 'SOCIAL'], regCenterX + 3.0, regCenterZ - 2.0);
          actionText = 'Berbelanja & Bersosialisasi di Pasar';
        } else {
          const plazaSlots = getSlotsForPlaza(cur.homeRegionId, regCenterX, regCenterZ);
          const slot = reserveSlotFromPool(plazaSlots, ['SOCIAL'], cur.assignedSlotId, npcHash);
          if (slot) {
            destX = slot.x;
            destZ = slot.z;
            desiredFacingDeg = slot.facingDeg;
            assignedSlotId = slot.slotId;
          } else {
            destX = regCenterX + 3.5;
            destZ = regCenterZ + 2.5;
          }
          actionText = isMiddayBreakWindow
            ? 'Istirahat Siang & Makan Bersama'
            : 'Bersosialisasi di Alun-Alun';
        }
        newSocial = Math.min(100, newSocial + gameMinutesElapsed * 0.25);
      } else {
        // Active Profession Workday Routines (06:50 - 17:00)
        switch (cur.occupation) {
          case Occupation.FARMER: {
            if (localFarm) {
              assignBuildingSlot(localFarm, ['WORK', 'QUEUE'], cur.workSpotX, cur.workSpotZ);
            } else {
              destX = cur.workSpotX;
              destZ = cur.workSpotZ;
            }
            actionText =
              personalHour < 11.5 ? 'Menggarap Ladang Pagi' : 'Merawat & Memanen Ladang';
            break;
          }
          case Occupation.BLACKSMITH: {
            const smithBld = localForge ?? localWorkshop;
            // Blacksmith spends core forging hours inside the Forge/Workshop, stepping outside occasionally
            const forgeIndoors =
              smithBld &&
              isEnterableBuilding(smithBld) &&
              ((personalHour >= 8.0 && personalHour < 12.0) ||
                (personalHour >= 13.5 && personalHour < 16.5));
            if (forgeIndoors && smithBld) {
              targetDoorForIndoorEntry(smithBld);
              actionText = 'Menempa Baja di Dalam Bengkel';
            } else {
              assignBuildingSlot(smithBld, ['WORK', 'DOOR_ENTRY'], cur.workSpotX, cur.workSpotZ);
              actionText = 'Menempa Perkakas & Merapikan Bijih';
            }
            break;
          }
          case Occupation.MERCHANT: {
            const shopBld = localMarket;
            // Merchants alternate tending indoor shop counter & outdoor market stalls
            const tendIndoors =
              shopBld &&
              isEnterableBuilding(shopBld) &&
              ((npcHash % 2 === 0 && personalHour >= 10.5 && personalHour < 15.0) ||
                weather === WeatherType.HUJAN);
            if (tendIndoors && shopBld) {
              targetDoorForIndoorEntry(shopBld);
              actionText = 'Melayani Pelanggan di Dalam Toko';
            } else {
              assignBuildingSlot(shopBld, ['WORK', 'QUEUE', 'DOOR_ENTRY'], cur.workSpotX, cur.workSpotZ);
              actionText = 'Berdagang di Pasar Desa';
            }
            break;
          }
          case Occupation.GUARD: {
            const patrolPts = getPatrolForRegion(cur.homeRegionId, regCenterX, regCenterZ);
            const currentPost = patrolPts[patrolIndex % patrolPts.length];
            const distToPost = Math.hypot(cur.x - currentPost[0], cur.z - currentPost[1]);
            if (distToPost < 1.35) {
              if (patrolWaitTimer <= 0) {
                patrolIndex = (patrolIndex + 1) % patrolPts.length;
                patrolWaitTimer = 5.5 + (npcHash % 4) * 0.8;
              }
            }
            const activePost = patrolPts[patrolIndex % patrolPts.length];
            // Offset slightly by guard hash if multiple guards patrol the same post
            const guardOff = ((npcHash % 3) - 1) * 1.25;
            destX = activePost[0] + guardOff;
            destZ = activePost[1];
            assignedSlotId = `patrol_${cur.homeRegionId}_${patrolIndex}`;
            actionText =
              distToPost < 1.5 && patrolWaitTimer > 0.5
                ? 'Berjaga & Mengamati Jalur Desa'
                : 'Berpatroli Menjaga Desa';
            break;
          }
          case Occupation.WOODCUTTER: {
            if (localWorkshop && personalHour >= 14.5) {
              assignBuildingSlot(localWorkshop, ['WORK', 'QUEUE'], cur.workSpotX, cur.workSpotZ);
              actionText = 'Mengantar Kayu ke Bengkel';
            } else {
              // Walk to a genuine woodland clearing at the settlement edge (cached per NPC + layout)
              const wcCacheKey = `${cur.id}:${cur.homeRegionId}`;
              let cachedSpot = persistentWoodcutterSpotCache.get(wcCacheKey);
              if (!cachedSpot) {
                const baseAngle = ((npcHash % 12) / 12) * Math.PI * 2 + 0.45;
                let logX = regCenterX + Math.cos(baseAngle) * 12.5;
                let logZ = regCenterZ + Math.sin(baseAngle) * 12.5;
                if (home && Math.hypot(logX - home.x, logZ - home.z) < 6.5) {
                  logX = regCenterX - Math.cos(baseAngle) * 13.0;
                  logZ = regCenterZ - Math.sin(baseAngle) * 13.0;
                }
                const clampedLogX = clamp(logX, TerrainEngine.WORLD_MIN + 8, TerrainEngine.WORLD_MAX - 8);
                const clampedLogZ = clamp(logZ, TerrainEngine.WORLD_MIN + 8, TerrainEngine.WORLD_MAX - 8);
                cachedSpot = NavigationEngine.isWalkablePoint(clampedLogX, clampedLogZ, buildings, roads, 0.45)
                  ? [clampedLogX, clampedLogZ]
                  : NavigationEngine.findNearestWalkablePoint(clampedLogX, clampedLogZ, buildings, roads, 10);
                persistentWoodcutterSpotCache.set(wcCacheKey, cachedSpot);
              }
              destX = cachedSpot[0];
              destZ = cachedSpot[1];
              assignedSlotId = `timber_${cur.homeRegionId}_${npcHash % 8}`;
              actionText = 'Menebang Kayu di Hutan';
            }
            break;
          }
          case Occupation.MINER: {
            const mineTarget = quarry ?? forge;
            if (mineTarget) {
              assignBuildingSlot(mineTarget, ['WORK', 'QUEUE'], cur.workSpotX, cur.workSpotZ);
            } else {
              destX = cur.workSpotX;
              destZ = cur.workSpotZ;
            }
            actionText = 'Menambang Batu & Bijih';
            break;
          }
          case Occupation.BUILDER: {
            if (localWorkshop) {
              assignBuildingSlot(localWorkshop, ['WORK', 'QUEUE'], cur.workSpotX, cur.workSpotZ);
            } else {
              destX = cur.workSpotX;
              destZ = cur.workSpotZ;
            }
            actionText = 'Merawat Infrastruktur & Bengkel';
            break;
          }
          default: {
            assignBuildingSlot(localGuardhouse ?? well ?? home, ['SOCIAL', 'REST'], cur.workSpotX, cur.workSpotZ);
            actionText = 'Berjalan-jalan di Desa';
            break;
          }
        }
      }

      // Autonomous Gemini AI reaction override (engine-validated actions, NavigationEngine-safe)
      const hadAiAction = cur.aiAction !== undefined || cur.aiActionTimer !== undefined;
      const hadDialogue = cur.lastDialogue !== undefined || cur.lastDialogueTimer !== undefined;
      const hadSocialCooldown = cur.socialChatCooldown !== undefined;
      const rawNextAiTimer = hadAiAction ? Math.max(0, (cur.aiActionTimer ?? 0) - safeDt) : undefined;
      const nextAiAction =
        hadAiAction && rawNextAiTimer !== undefined && rawNextAiTimer > 0
          ? cur.aiAction ?? null
          : hadAiAction
            ? null
            : undefined;
      const nextAiActionTimer = hadAiAction ? rawNextAiTimer : undefined;

      const rawNextDialogueTimer = hadDialogue
        ? Math.max(0, (cur.lastDialogueTimer ?? 0) - safeDt)
        : undefined;
      const nextLastDialogue =
        hadDialogue && rawNextDialogueTimer !== undefined && rawNextDialogueTimer > 0
          ? cur.lastDialogue ?? null
          : hadDialogue
            ? null
            : undefined;
      const nextLastDialogueTimer = hadDialogue ? rawNextDialogueTimer : undefined;
      const nextSocialChatCooldown = hadSocialCooldown
        ? Math.max(0, (cur.socialChatCooldown ?? 0) - safeDt)
        : undefined;
      const nextEmotionState = decayNpcEmotionState(cur, safeDt, weather);

      // Base movement speed by role & urgency (caravans slow down during severe thunderstorms)
      const caravanStormFactor = weather === WeatherType.BADAI_PETIR ? 0.65 : 1.0;
      let baseMaxSpeed = cur.isCaravan
        ? 2.85 * caravanStormFactor
        : cur.occupation === Occupation.GUARD
          ? 2.25
          : isStormShelter
            ? 2.65
            : isRetired
              ? 1.55
              : 2.05;

      if (
        nextAiAction &&
        nextAiActionTimer !== undefined &&
        nextAiActionTimer > 0 &&
        !isIsolated &&
        !isStormShelter &&
        !cur.insideBuildingId
      ) {
        const toPlayerX = playerX - cur.x;
        const toPlayerZ = playerZ - cur.z;
        const distPlayer = Math.hypot(toPlayerX, toPlayerZ);
        const facePlayerDeg =
          distPlayer > 0.01
            ? ((Math.atan2(toPlayerX, toPlayerZ) * 180) / Math.PI + 360) % 360
            : cur.facingDeg;

        wantsIndoorsBuildingId = null;
        isSleepOrRest = false;
        isHomeBound = false;

        if (nextAiAction === 'mendekati_pemain') {
          const dirX = distPlayer > 0.01 ? toPlayerX / distPlayer : 0;
          const dirZ = distPlayer > 0.01 ? toPlayerZ / distPlayer : 1;
          const desiredX = clamp(
            playerX - dirX * 2.1,
            TerrainEngine.WORLD_MIN + 3,
            TerrainEngine.WORLD_MAX - 3
          );
          const desiredZ = clamp(
            playerZ - dirZ * 2.1,
            TerrainEngine.WORLD_MIN + 3,
            TerrainEngine.WORLD_MAX - 3
          );
          const [wx, wz] = NavigationEngine.isWalkablePoint(desiredX, desiredZ, buildings, roads, 0.35)
            ? [desiredX, desiredZ]
            : NavigationEngine.findNearestWalkablePoint(desiredX, desiredZ, buildings, roads, 8);
          destX = distPlayer <= 2.3 ? cur.x : wx;
          destZ = distPlayer <= 2.3 ? cur.z : wz;
          desiredFacingDeg = facePlayerDeg;
          assignedSlotId = `ai_approach_${cur.id}`;
          actionText = 'Mendekati Pemain';
          baseMaxSpeed = 2.35;
        } else if (nextAiAction === 'mengikuti_pemain') {
          if (distPlayer > 3.2) {
            const dirX = toPlayerX / distPlayer;
            const dirZ = toPlayerZ / distPlayer;
            const followX = clamp(
              playerX - dirX * 2.6,
              TerrainEngine.WORLD_MIN + 3,
              TerrainEngine.WORLD_MAX - 3
            );
            const followZ = clamp(
              playerZ - dirZ * 2.6,
              TerrainEngine.WORLD_MIN + 3,
              TerrainEngine.WORLD_MAX - 3
            );
            const [fx, fz] = NavigationEngine.isWalkablePoint(followX, followZ, buildings, roads, 0.35)
              ? [followX, followZ]
              : NavigationEngine.findNearestWalkablePoint(followX, followZ, buildings, roads, 8);
            destX = fx;
            destZ = fz;
          } else {
            destX = cur.x;
            destZ = cur.z;
          }
          desiredFacingDeg = facePlayerDeg;
          assignedSlotId = `ai_follow_${cur.id}`;
          actionText = 'Mengikuti Pemain';
          baseMaxSpeed = 2.45;
        } else if (nextAiAction === 'menjauh') {
          const awayDirX = distPlayer > 0.01 ? -toPlayerX / distPlayer : Math.cos(npcHash);
          const awayDirZ = distPlayer > 0.01 ? -toPlayerZ / distPlayer : Math.sin(npcHash);
          const fleeX = clamp(
            playerX + awayDirX * 12.5,
            TerrainEngine.WORLD_MIN + 4,
            TerrainEngine.WORLD_MAX - 4
          );
          const fleeZ = clamp(
            playerZ + awayDirZ * 12.5,
            TerrainEngine.WORLD_MIN + 4,
            TerrainEngine.WORLD_MAX - 4
          );
          const [fx, fz] = NavigationEngine.isWalkablePoint(fleeX, fleeZ, buildings, roads, 0.35)
            ? [fleeX, fleeZ]
            : NavigationEngine.findNearestWalkablePoint(fleeX, fleeZ, buildings, roads, 10);
          destX = fx;
          destZ = fz;
          desiredFacingDeg = null;
          assignedSlotId = `ai_flee_${cur.id}`;
          actionText = 'Menjauh dari Pemain';
          baseMaxSpeed = 2.85;
        } else if (nextAiAction === 'mengarahkan_lokasi') {
          const targetBld = cur.aiActionTargetBuildingId
            ? buildingById.get(cur.aiActionTargetBuildingId)
            : undefined;
          if (targetBld) {
            const toBldX = targetBld.x - cur.x;
            const toBldZ = targetBld.z - cur.z;
            const bldDist = Math.hypot(toBldX, toBldZ);
            const stepLen = Math.min(4.5, Math.max(0, bldDist - 3.0));
            const guideX = clamp(
              cur.x + (bldDist > 0.01 ? (toBldX / bldDist) * stepLen : 0),
              TerrainEngine.WORLD_MIN + 3,
              TerrainEngine.WORLD_MAX - 3
            );
            const guideZ = clamp(
              cur.z + (bldDist > 0.01 ? (toBldZ / bldDist) * stepLen : 0),
              TerrainEngine.WORLD_MIN + 3,
              TerrainEngine.WORLD_MAX - 3
            );
            const [gx, gz] = NavigationEngine.isWalkablePoint(guideX, guideZ, buildings, roads, 0.35)
              ? [guideX, guideZ]
              : NavigationEngine.findNearestWalkablePoint(guideX, guideZ, buildings, roads, 8);
            destX = gx;
            destZ = gz;
            desiredFacingDeg =
              bldDist > 0.01
                ? ((Math.atan2(toBldX, toBldZ) * 180) / Math.PI + 360) % 360
                : facePlayerDeg;
            actionText = `Mengarahkan ke ${targetBld.name}`;
          } else {
            destX = cur.x;
            destZ = cur.z;
            desiredFacingDeg = facePlayerDeg;
            actionText = 'Menunjukkan Arah Desa';
          }
          assignedSlotId = `ai_guide_${cur.id}`;
          baseMaxSpeed = 2.1;
        } else if (nextAiAction === 'mengajak_npc_lain') {
          const peerTarget = cur.aiActionTargetNpcId
            ? npcs.find((n) => n.id === cur.aiActionTargetNpcId && !n.insideBuildingId)
            : undefined;
          if (peerTarget) {
            const toPeerX = peerTarget.x - cur.x;
            const toPeerZ = peerTarget.z - cur.z;
            const peerDist = Math.hypot(toPeerX, toPeerZ);
            const targetSpotX =
              peerDist > 2.2
                ? clamp(
                    peerTarget.x - (toPeerX / peerDist) * 1.8,
                    TerrainEngine.WORLD_MIN + 3,
                    TerrainEngine.WORLD_MAX - 3
                  )
                : cur.x;
            const targetSpotZ =
              peerDist > 2.2
                ? clamp(
                    peerTarget.z - (toPeerZ / peerDist) * 1.8,
                    TerrainEngine.WORLD_MIN + 3,
                    TerrainEngine.WORLD_MAX - 3
                  )
                : cur.z;
            const [px, pz] = NavigationEngine.isWalkablePoint(targetSpotX, targetSpotZ, buildings, roads, 0.35)
              ? [targetSpotX, targetSpotZ]
              : NavigationEngine.findNearestWalkablePoint(targetSpotX, targetSpotZ, buildings, roads, 8);
            destX = px;
            destZ = pz;
            desiredFacingDeg =
              peerDist > 0.01
                ? ((Math.atan2(toPeerX, toPeerZ) * 180) / Math.PI + 360) % 360
                : cur.facingDeg;
            actionText = `Menghampiri ${peerTarget.name}`;
          } else {
            destX = cur.x;
            destZ = cur.z;
            desiredFacingDeg = facePlayerDeg;
            actionText = 'Mencari Warga Lain';
          }
          assignedSlotId = `ai_peer_${cur.id}`;
          baseMaxSpeed = 2.2;
        } else if (nextAiAction === 'memberi_item') {
          if (distPlayer > 2.6) {
            const dirX = toPlayerX / distPlayer;
            const dirZ = toPlayerZ / distPlayer;
            const giveX = clamp(
              playerX - dirX * 2.1,
              TerrainEngine.WORLD_MIN + 3,
              TerrainEngine.WORLD_MAX - 3
            );
            const giveZ = clamp(
              playerZ - dirZ * 2.1,
              TerrainEngine.WORLD_MIN + 3,
              TerrainEngine.WORLD_MAX - 3
            );
            const [gx, gz] = NavigationEngine.isWalkablePoint(giveX, giveZ, buildings, roads, 0.35)
              ? [giveX, giveZ]
              : NavigationEngine.findNearestWalkablePoint(giveX, giveZ, buildings, roads, 8);
            destX = gx;
            destZ = gz;
          } else {
            destX = cur.x;
            destZ = cur.z;
          }
          desiredFacingDeg = facePlayerDeg;
          assignedSlotId = `ai_gift_${cur.id}`;
          actionText = 'Memberikan Hadiah kepada Pemain';
          baseMaxSpeed = 2.15;
        } else if (nextAiAction === 'menyapa') {
          destX = cur.x;
          destZ = cur.z;
          desiredFacingDeg = facePlayerDeg;
          assignedSlotId = `ai_greet_${cur.id}`;
          actionText = 'Menyapa Pemain';
        } else {
          // 'diam' — pause politely and listen to player
          destX = cur.x;
          destZ = cur.z;
          desiredFacingDeg = facePlayerDeg;
          assignedSlotId = `ai_listen_${cur.id}`;
          actionText = 'Berbincang dengan Pemain';
        }
      }

      // Guard against leaving a building when target changed
      const currentInsideId = cur.insideBuildingId ?? null;
      let exitingFromBuildingId: string | null = null;
      if (currentInsideId && wantsIndoorsBuildingId !== currentInsideId) {
        exitingFromBuildingId = currentInsideId;
      }

      // 5. Economic work production
      const distToDestGuess = Math.hypot(destX - cur.x, destZ - cur.z);
      const isWorkingAtTarget =
        !isNightSleepWindow &&
        !isMorningPrepWindow &&
        !isStormShelter &&
        !isIsolated &&
        (cur.insideBuildingId !== null || distToDestGuess < 3.6);
      let nextSkill = cur.skillLevel;
      let nextMemory = cur.memoryLog;

      if (isWorkingAtTarget) {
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

      return {
        cur,
        lodTier,
        destX,
        destZ,
        desiredFacingDeg,
        assignedSlotId,
        actionText,
        wantsIndoorsBuildingId,
        exitingFromBuildingId,
        isSleepOrRest,
        isHomeBound,
        needsRestEnergy,
        newEnergy,
        newHunger,
        newSocial,
        coins,
        nextSkill,
        nextMemory,
        caravanIdx,
        caravanCargo,
        lastCaravanSettledKey,
        patrolIndex,
        patrolWaitTimer,
        activityDwellTimer,
        baseMaxSpeed,
        nextAiAction,
        nextAiActionTimer,
        nextLastDialogue,
        nextLastDialogueTimer,
        nextEmotionState,
        nextSocialChatCooldown,
      };
    });

    // PASS 2: Waypoint Navigation, Acceleration/Deceleration, Indoor Transitions & Velocity Computation
    interface KinematicStep {
      intent: PlannedNpcIntent;
      x: number;
      z: number;
      vx: number;
      vz: number;
      speed: number;
      facingDeg: number;
      waypoints: Array<[number, number]>;
      insideBuildingId: string | null;
      movementState: NpcMovementState;
      repathCooldown: number;
      stuckTimer: number;
      lastProgressX: number;
      lastProgressZ: number;
    }

    const steps: KinematicStep[] = intents.map((intent) => {
      const { cur } = intent;
      let curX = cur.x;
      let curZ = cur.z;
      let insideBuildingId = cur.insideBuildingId ?? null;
      let waypoints = cur.waypoints;
      let repathCooldown = Math.max(0, (cur.repathCooldown ?? 0) - safeDt);
      let stuckTimer = cur.stuckTimer ?? 0;
      let lastProgressX = cur.lastProgressX ?? cur.x;
      let lastProgressZ = cur.lastProgressZ ?? cur.z;
      let currentSpeed = cur.currentSpeed ?? 0;
      let facingDeg = cur.facingDeg;
      let movementState: NpcMovementState = cur.movementState ?? 'IDLE';

      // Case A: NPC is currently indoors
      if (insideBuildingId) {
        const insideBld = buildingById.get(insideBuildingId);
        if (!insideBld || intent.exitingFromBuildingId === insideBuildingId) {
          // Exit building cleanly at its front door threshold
          if (insideBld) {
            const door = getBuildingDoorWorldSpot(insideBld);
            curX = door.approachX;
            curZ = door.approachZ;
            facingDeg = ((Math.atan2(door.outwardX, door.outwardZ) * 180) / Math.PI + 360) % 360;
          }
          insideBuildingId = null;
          waypoints = [];
          repathCooldown = 0;
          stuckTimer = 0;
          lastProgressX = curX;
          lastProgressZ = curZ;
          currentSpeed = 0.2;
          movementState = 'WALKING';
          diagnostics.indoorExits++;
        } else {
          // Remain peacefully inside building (lightweight indoor simulation)
          const door = getBuildingDoorWorldSpot(insideBld);
          return {
            intent,
            x: door.approachX,
            z: door.approachZ,
            vx: 0,
            vz: 0,
            speed: 0,
            facingDeg: door.facingDeg,
            waypoints: [],
            insideBuildingId,
            movementState: 'INDOORS',
            repathCooldown: 0,
            stuckTimer: 0,
            lastProgressX: door.approachX,
            lastProgressZ: door.approachZ,
          };
        }
      }

      // Rescue if an outdoor NPC somehow spawned inside a solid building footprint
      const nearbyBlds = TerrainEngine.queryNearbyBuildings(curX, curZ, 12, buildings);
      const trappedInside = nearbyBlds.find((b) =>
        TerrainEngine.isPointInsideBuilding(curX, curZ, b, 0.2)
      );
      if (trappedInside) {
        const door = getBuildingDoorWorldSpot(trappedInside);
        curX = door.approachX;
        curZ = door.approachZ;
        waypoints = [];
        repathCooldown = 0;
        stuckTimer = 0;
        diagnostics.stuckRecoveries++;
      }

      const distToDest = Math.hypot(intent.destX - curX, intent.destZ - curZ);

      // Check indoor building entry upon arriving at door threshold
      if (intent.wantsIndoorsBuildingId && distToDest <= 1.55) {
        const enterBld = buildingById.get(intent.wantsIndoorsBuildingId);
        if (enterBld && isEnterableBuilding(enterBld)) {
          diagnostics.indoorEntries++;
          return {
            intent,
            x: intent.destX,
            z: intent.destZ,
            vx: 0,
            vz: 0,
            speed: 0,
            facingDeg: intent.desiredFacingDeg ?? facingDeg,
            waypoints: [],
            insideBuildingId: enterBld.id,
            movementState: 'INDOORS',
            repathCooldown: 0,
            stuckTimer: 0,
            lastProgressX: intent.destX,
            lastProgressZ: intent.destZ,
          };
        }
      }

      // Already arrived at outdoor slot
      const arrivalStopDist = 0.65;
      if (distToDest <= arrivalStopDist) {
        currentSpeed = Math.max(0, currentSpeed - 4.5 * safeDt);
        const targetFace = intent.desiredFacingDeg ?? facingDeg;
        facingDeg = lerpAngleDeg(facingDeg, targetFace, Math.min(1, safeDt * 5.0));
        movementState = intent.isSleepOrRest ? 'RESTING' : 'WORKING';
        return {
          intent,
          x: curX,
          z: curZ,
          vx: 0,
          vz: 0,
          speed: currentSpeed,
          facingDeg,
          waypoints: [],
          insideBuildingId: null,
          movementState,
          repathCooldown,
          stuckTimer: 0,
          lastProgressX: curX,
          lastProgressZ: curZ,
        };
      }

      // Goal changed significantly or path empty -> repath with cooldown discipline
      const goalMoved = Math.hypot(intent.destX - cur.targetX, intent.destZ - cur.targetZ) > 2.2;
      if (goalMoved || (waypoints.length === 0 && repathCooldown <= 0)) {
        if (intent.lodTier === NpcLodTier.FULL || distToDest < 44) {
          waypoints = NavigationEngine.findPath(
            curX,
            curZ,
            intent.destX,
            intent.destZ,
            buildings,
            roads
          );
          diagnostics.repathsTriggered++;
        } else {
          waypoints = [[intent.destX, intent.destZ]];
        }
        repathCooldown = 1.85;
      }

      // Look-ahead waypoint progression (advance cleanly without hard stopping at corners)
      while (waypoints.length > 1) {
        const [wx, wz] = waypoints[0];
        if (Math.hypot(wx - curX, wz - curZ) < 1.15) {
          waypoints = waypoints.slice(1);
        } else {
          break;
        }
      }

      const [wpX, wpZ] = waypoints[0] ?? [intent.destX, intent.destZ];
      const dx = wpX - curX;
      const dz = wpZ - curZ;
      const wpDist = Math.hypot(dx, dz);

      if (wpDist < 0.15) {
        waypoints = waypoints.slice(1);
      }

      // Smooth acceleration & arrival deceleration
      const slowRadius = 2.3;
      const desiredSpeed =
        distToDest < slowRadius
          ? intent.baseMaxSpeed * Math.max(0.32, distToDest / slowRadius)
          : intent.baseMaxSpeed;
      const accelRate = desiredSpeed > currentSpeed ? 2.9 : 4.2;
      const maxDeltaV = accelRate * safeDt;
      if (Math.abs(desiredSpeed - currentSpeed) <= maxDeltaV) {
        currentSpeed = desiredSpeed;
      } else {
        currentSpeed += Math.sign(desiredSpeed - currentSpeed) * maxDeltaV;
      }

      const dirX = wpDist > 0.001 ? dx / wpDist : 0;
      const dirZ = wpDist > 0.001 ? dz / wpDist : 0;
      const vx = dirX * currentSpeed;
      const vz = dirZ * currentSpeed;

      movementState =
        distToDest < slowRadius
          ? 'ARRIVING'
          : intent.isHomeBound
            ? 'WALKING_HOME'
            : 'WALKING';

      return {
        intent,
        x: curX,
        z: curZ,
        vx,
        vz,
        speed: currentSpeed,
        facingDeg,
        waypoints,
        insideBuildingId: null,
        movementState,
        repathCooldown,
        stuckTimer,
        lastProgressX,
        lastProgressZ,
      };
    });

    // PASS 3: Spatial-Partitioned Crowd Avoidance (O(N)) & Anti-Oscillation Right-Hand Passing
    const MIN_SEPARATION = 1.18;
    const AVOIDANCE_RADIUS = 2.05;
    const AVOID_CELL_SIZE = 4.0;
    const avoidGrid = new Map<number, number[]>();
    const cellKey = (cx: number, cz: number): number => (cx + 256) * 1024 + (cz + 256);

    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      if (s.insideBuildingId !== null) continue;
      const cx = Math.floor(s.x / AVOID_CELL_SIZE);
      const cz = Math.floor(s.z / AVOID_CELL_SIZE);
      const key = cellKey(cx, cz);
      let bucket = avoidGrid.get(key);
      if (!bucket) {
        bucket = [];
        avoidGrid.set(key, bucket);
      }
      bucket.push(i);
    }

    for (let i = 0; i < steps.length; i++) {
      const a = steps[i];
      if (a.insideBuildingId !== null) continue;

      let sepX = 0;
      let sepZ = 0;
      let avoidCount = 0;
      const acx = Math.floor(a.x / AVOID_CELL_SIZE);
      const acz = Math.floor(a.z / AVOID_CELL_SIZE);

      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const bucket = avoidGrid.get(cellKey(acx + ox, acz + oz));
          if (!bucket) continue;
          for (let k = 0; k < bucket.length; k++) {
            const j = bucket[k];
            if (i === j) continue;
            const b = steps[j];

            const rx = a.x - b.x;
            const rz = a.z - b.z;
            const distSq = rx * rx + rz * rz;
            if (distSq >= AVOIDANCE_RADIUS * AVOIDANCE_RADIUS) continue;

            const dist = Math.sqrt(distSq);
            let nx: number;
            let nz: number;
            if (dist < 0.01) {
              // Deterministic tie-breaker if two NPCs start on exact same spot
              const tieAngle = (hashString(a.intent.cur.id) % 360) * (Math.PI / 180);
              nx = Math.cos(tieAngle);
              nz = Math.sin(tieAngle);
            } else {
              nx = rx / dist;
              nz = rz / dist;
            }

            // Smooth radial repulsion strongest below MIN_SEPARATION
            const strength =
              dist < MIN_SEPARATION
                ? 1.55 * (1 - dist / MIN_SEPARATION) + 0.35
                : 0.35 * (1 - (dist - MIN_SEPARATION) / (AVOIDANCE_RADIUS - MIN_SEPARATION));
            sepX += nx * strength;
            sepZ += nz * strength;
            avoidCount++;

            // Anti-oscillation deterministic right-hand passing when two walking NPCs approach head-on
            if (a.speed > 0.25 && b.speed > 0.25) {
              const vDot = a.vx * b.vx + a.vz * b.vz;
              if (vDot < -0.15) {
                const aLen = Math.hypot(a.vx, a.vz) || 1;
                const rightX = -a.vz / aLen;
                const rightZ = a.vx / aLen;
                const passStrength = 0.85 * (1 - dist / AVOIDANCE_RADIUS);
                sepX += rightX * passStrength;
                sepZ += rightZ * passStrength;
              }
            }
          }
        }
      }

      if (avoidCount > 0) {
        diagnostics.crowdAvoidanceAdjustments++;
        // Clamp steering impulse so movement remains natural and never teleports
        const sepMag = Math.hypot(sepX, sepZ);
        const maxSep = a.speed > 0.2 ? 1.45 : 0.75;
        if (sepMag > maxSep) {
          sepX = (sepX / sepMag) * maxSep;
          sepZ = (sepZ / sepMag) * maxSep;
        }
        a.vx += sepX;
        a.vz += sepZ;

        // Re-cap combined speed to avoid unnatural bursts
        const combinedMag = Math.hypot(a.vx, a.vz);
        const speedCap = Math.max(0.85, a.intent.baseMaxSpeed * 1.12);
        if (combinedMag > speedCap) {
          a.vx = (a.vx / combinedMag) * speedCap;
          a.vz = (a.vz / combinedMag) * speedCap;
        }
      }
    }

    // PASS 4: Integrate Positions, Validate Walkability, Stuck Detection/Recovery & Assemble Final NPCs
    const updated: NpcEntity[] = steps.map((s) => {
      const { intent } = s;
      const { cur } = intent;

      let nextX = s.x;
      let nextZ = s.z;
      let nextFacingDeg = s.facingDeg;
      let waypoints = s.waypoints;
      let movementState = s.movementState;
      let currentSpeed = s.speed;
      let repathCooldown = s.repathCooldown;
      let stuckTimer = s.stuckTimer;
      let lastProgressX = s.lastProgressX;
      let lastProgressZ = s.lastProgressZ;

      if (s.insideBuildingId === null) {
        const moveMag = Math.hypot(s.vx, s.vz);
        if (moveMag > 0.04) {
          const stepX = s.vx * safeDt;
          const stepZ = s.vz * safeDt;
          const candX = clamp(s.x + stepX, TerrainEngine.WORLD_MIN + 2, TerrainEngine.WORLD_MAX - 2);
          const candZ = clamp(s.z + stepZ, TerrainEngine.WORLD_MIN + 2, TerrainEngine.WORLD_MAX - 2);

          if (NavigationEngine.isWalkablePoint(candX, candZ, buildings, roads, 0.3)) {
            nextX = candX;
            nextZ = candZ;
          } else if (NavigationEngine.isWalkablePoint(candX, s.z, buildings, roads, 0.3)) {
            nextX = candX;
          } else if (NavigationEngine.isWalkablePoint(s.x, candZ, buildings, roads, 0.3)) {
            nextZ = candZ;
          } else {
            // Try gentle tangent slide along obstacle edge before declaring stuck
            const slideX = clamp(
              s.x - stepZ * 0.75,
              TerrainEngine.WORLD_MIN + 2,
              TerrainEngine.WORLD_MAX - 2
            );
            const slideZ = clamp(
              s.z + stepX * 0.75,
              TerrainEngine.WORLD_MIN + 2,
              TerrainEngine.WORLD_MAX - 2
            );
            if (NavigationEngine.isWalkablePoint(slideX, slideZ, buildings, roads, 0.3)) {
              nextX = slideX;
              nextZ = slideZ;
            }
          }

          const actualDx = nextX - s.x;
          const actualDz = nextZ - s.z;
          if (Math.hypot(actualDx, actualDz) > 0.02) {
            const targetDeg = ((Math.atan2(actualDx, actualDz) * 180) / Math.PI + 360) % 360;
            nextFacingDeg = lerpAngleDeg(nextFacingDeg, targetDeg, Math.min(1, safeDt * 6.5));
          }
        }

        // Stuck detection & clean recovery for actively walking NPCs
        const isTryingToWalk =
          movementState === 'WALKING' ||
          movementState === 'WALKING_HOME' ||
          movementState === 'ARRIVING';
        if (isTryingToWalk) {
          const progressDist = Math.hypot(nextX - lastProgressX, nextZ - lastProgressZ);
          if (progressDist >= 0.45) {
            stuckTimer = 0;
            lastProgressX = nextX;
            lastProgressZ = nextZ;
          } else {
            stuckTimer += safeDt;
            if (stuckTimer >= 2.4) {
              diagnostics.stuckRecoveries++;
              // Recover cleanly: nudge to nearest walkable clear cell & force fresh A* path
              const [rx, rz] = NavigationEngine.findNearestWalkablePoint(
                nextX,
                nextZ,
                buildings,
                roads,
                8
              );
              const safeDest = NavigationEngine.isWalkablePoint(
                intent.destX,
                intent.destZ,
                buildings,
                roads,
                0.35
              )
                ? ([intent.destX, intent.destZ] as [number, number])
                : NavigationEngine.findNearestWalkablePoint(
                    intent.destX,
                    intent.destZ,
                    buildings,
                    roads,
                    10
                  );
              nextX = rx;
              nextZ = rz;
              waypoints = NavigationEngine.findPath(
                nextX,
                nextZ,
                safeDest[0],
                safeDest[1],
                buildings,
                roads
              );
              repathCooldown = 2.2;
              stuckTimer = 0;
              lastProgressX = nextX;
              lastProgressZ = nextZ;
              currentSpeed = 0.5;
            }
          }
        } else {
          stuckTimer = 0;
          lastProgressX = nextX;
          lastProgressZ = nextZ;
        }
      }

      const distAfter = Math.hypot(intent.destX - nextX, intent.destZ - nextZ);
      const restingAtHome =
        intent.isSleepOrRest && (s.insideBuildingId !== null || distAfter < 2.2);
      const updatedEnergy = restingAtHome
        ? Math.min(100, intent.newEnergy + gameMinutesElapsed * 0.34)
        : intent.newEnergy;
      const finalActionText =
        restingAtHome && intent.actionText === 'Berjalan Pulang ke Rumah'
          ? intent.needsRestEnergy
            ? 'Tidur Memulihkan Energi'
            : 'Beristirahat di Rumah'
          : intent.actionText;
      const policyHappyBonus = policy === VillagePolicy.TAX_RELIEF ? 10 : 0;
      const happiness = Math.max(
        10,
        Math.min(100, (updatedEnergy + intent.newHunger + intent.newSocial) / 3 + policyHappyBonus)
      );

      return {
        ...cur,
        x: nextX,
        z: nextZ,
        y: TerrainEngine.getSurfaceHeight(nextX, nextZ, roads),
        facingDeg: nextFacingDeg,
        targetX: intent.destX,
        targetZ: intent.destZ,
        waypoints,
        lodTier: intent.lodTier,
        caravanRouteIndex: intent.caravanIdx,
        caravanCargo: intent.caravanCargo,
        lastCaravanSettledKey: intent.lastCaravanSettledKey,
        energy: updatedEnergy,
        hunger: intent.newHunger,
        social: intent.newSocial,
        happiness,
        coins: intent.coins,
        skillLevel: intent.nextSkill,
        memoryLog: intent.nextMemory,
        currentAction: finalActionText,
        movementState,
        currentSpeed,
        insideBuildingId: s.insideBuildingId,
        assignedSlotId: intent.assignedSlotId,
        repathCooldown,
        stuckTimer,
        lastProgressX,
        lastProgressZ,
        patrolIndex: intent.patrolIndex,
        patrolWaitTimer: intent.patrolWaitTimer,
        activityDwellTimer: intent.activityDwellTimer,
        ...(intent.nextAiActionTimer !== undefined
          ? {
              aiAction: intent.nextAiAction ?? null,
              aiActionTimer: intent.nextAiActionTimer,
              ...(intent.nextAiAction === null
                ? { aiActionTargetBuildingId: null, aiActionTargetNpcId: null }
                : {}),
            }
          : {}),
        ...(intent.nextLastDialogueTimer !== undefined
          ? {
              lastDialogue: intent.nextLastDialogue ?? null,
              lastDialogueTimer: intent.nextLastDialogueTimer,
            }
          : {}),
        ...(intent.nextEmotionState
          ? {
              emotion: intent.nextEmotionState.emotion,
              emotionIntensity: intent.nextEmotionState.emotionIntensity,
            }
          : {}),
        ...(intent.nextSocialChatCooldown !== undefined
          ? { socialChatCooldown: intent.nextSocialChatCooldown }
          : {}),
      };
    });

    // 5b. Spatial-Indexed Social Intelligence (plaza/Inn socializing, market chats, & family greetings)
    const SOCIAL_CELL = 6.0;
    const socialGrid = new Map<number, number[]>();
    const indoorBuckets = new Map<string, number[]>();
    for (let i = 0; i < updated.length; i++) {
      const u = updated[i];
      if (u.insideBuildingId) {
        let ib = indoorBuckets.get(u.insideBuildingId);
        if (!ib) {
          ib = [];
          indoorBuckets.set(u.insideBuildingId, ib);
        }
        ib.push(i);
      } else {
        const key = cellKey(Math.floor(u.x / SOCIAL_CELL), Math.floor(u.z / SOCIAL_CELL));
        let sb = socialGrid.get(key);
        if (!sb) {
          sb = [];
          socialGrid.set(key, sb);
        }
        sb.push(i);
      }
    }

    const isSocialEvening = hour >= 17 && hour <= 21;
    for (let i = 0; i < updated.length; i++) {
      const a = updated[i];
      const wantsSocialChat =
        (isSocialEvening &&
          (a.currentAction.includes('Bersosialisasi') || a.currentAction.includes('Berkumpul di'))) ||
        a.currentAction.includes('Pasar') ||
        a.currentAction.includes('Istirahat Siang');
      const wantsTargetedChat =
        a.aiAction === 'mengajak_npc_lain' && Boolean(a.aiActionTargetNpcId);

      let peer: NpcEntity | null = null;
      let peerIdx = -1;
      if (a.insideBuildingId) {
        const ib = indoorBuckets.get(a.insideBuildingId);
        if (ib && ib.length > 1) {
          for (let k = 0; k < ib.length; k++) {
            const idxCand = ib[k];
            if (idxCand === i) continue;
            const cand = updated[idxCand];
            if (cand.householdId === a.householdId || wantsSocialChat) {
              peer = cand;
              peerIdx = idxCand;
              break;
            }
          }
        }
      } else {
        const scx = Math.floor(a.x / SOCIAL_CELL);
        const scz = Math.floor(a.z / SOCIAL_CELL);
        outerSocial: for (let ox = -1; ox <= 1; ox++) {
          for (let oz = -1; oz <= 1; oz++) {
            const sb = socialGrid.get(cellKey(scx + ox, scz + oz));
            if (!sb) continue;
            for (let k = 0; k < sb.length; k++) {
              const idxCand = sb[k];
              if (idxCand === i) continue;
              const cand = updated[idxCand];
              const dx = cand.x - a.x;
              const dz = cand.z - a.z;
              const distSq = dx * dx + dz * dz;
              if (distSq > 30.25) continue; // > 5.5m
              if (wantsTargetedChat && cand.id === a.aiActionTargetNpcId && distSq <= 17.64) {
                peer = cand;
                peerIdx = idxCand;
                break outerSocial;
              }
              const isKin =
                cand.id === a.partnerId ||
                cand.householdId === a.householdId ||
                a.parentIds.includes(cand.id) ||
                a.childrenIds.includes(cand.id);
              if ((isKin && distSq < 20.25) || (wantsSocialChat && distSq < 30.25)) {
                peer = cand;
                peerIdx = idxCand;
                break outerSocial;
              }
            }
          }
        }
      }

      if (!peer || peerIdx < 0) continue;
      const isKin =
        peer.id === a.partnerId ||
        peer.householdId === a.householdId ||
        a.parentIds.includes(peer.id) ||
        a.childrenIds.includes(peer.id);
      const initiatedSocialAction =
        wantsTargetedChat &&
        a.aiActionTargetNpcId === peer.id &&
        Math.hypot(peer.x - a.x, peer.z - a.z) <= 4.2;
      const socialChance = initiatedSocialAction ? 1.0 : isKin ? 0.24 : 0.18;
      if (rng.nextFloat() < socialChance) {
        const rels = { ...a.relationships };
        const baseRel = isKin ? 55 : 15;
        rels[peer.id] = Math.min(100, (rels[peer.id] ?? baseRel) + 2);

        const canHoldAmbientChat =
          (a.socialChatCooldown ?? 0) <= 0 &&
          (initiatedSocialAction || (rng.nextFloat() < 0.14 && !a.insideBuildingId));

        if (canHoldAmbientChat) {
          const exchange = executeNpcSocialExchange({
            speaker: a,
            listener: updated[peerIdx],
            weather,
            economy: curEconomy,
            time,
            playerName: 'Pengembara',
          });
          rels[peer.id] = Math.min(100, (rels[peer.id] ?? baseRel) + exchange.mutualRelBoost);
          const nearPlayer = Math.hypot(a.x - playerX, a.z - playerZ) <= 18;
          updated[i] = {
            ...a,
            social: Math.min(100, a.social + (isKin ? 3.5 : 2.5)),
            relationships: rels,
            structuredMemories: exchange.speakerMemoryUpdate.structuredMemories,
            memoryLog: exchange.speakerMemoryUpdate.memoryLog,
            emotion: exchange.speakerEmotion,
            emotionIntensity: Math.max(a.emotionIntensity ?? 25, 38),
            socialChatCooldown: 28,
            ...(nearPlayer && !(a.lastDialogueTimer && a.lastDialogueTimer > 1)
              ? { lastDialogue: exchange.speakerLine, lastDialogueTimer: 5.5 }
              : {}),
            ...(initiatedSocialAction ? { aiAction: null, aiActionTimer: 0, aiActionTargetNpcId: null } : {}),
          };

          const targetPeer = updated[peerIdx];
          const peerRels = { ...targetPeer.relationships };
          peerRels[a.id] = Math.min(100, (peerRels[a.id] ?? baseRel) + exchange.mutualRelBoost);
          if (exchange.listenerPlayerRelDelta !== 0) {
            const curPeerPlayerRel = peerRels['player'] ?? 15;
            peerRels['player'] = Math.max(
              0,
              Math.min(100, curPeerPlayerRel + exchange.listenerPlayerRelDelta)
            );
          }
          updated[peerIdx] = {
            ...targetPeer,
            social: Math.min(100, targetPeer.social + 2.5),
            relationships: peerRels,
            structuredMemories: exchange.listenerMemoryUpdate.structuredMemories,
            memoryLog: exchange.listenerMemoryUpdate.memoryLog,
            emotion: exchange.listenerEmotion,
            emotionIntensity: Math.max(targetPeer.emotionIntensity ?? 25, 36),
            socialChatCooldown: 24,
          };
        } else {
          updated[i] = {
            ...a,
            social: Math.min(100, a.social + (isKin ? 1.5 : 1.0)),
            relationships: rels,
          };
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
        const home = buildingById.get(marriedAdult.homeBuildingId);
        const [cx, cz] = home
          ? TerrainEngine.getBuildingExteriorSpot(home, 0, 1.25)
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
          currentAction: 'Bermain di Halaman Rumah',
          workSpotX: cx,
          workSpotZ: cz,
          movementState: 'IDLE',
          currentSpeed: 0,
          insideBuildingId: null,
          assignedSlotId: null,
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
      curRegions
    );

    return {
      npcs: updated,
      economy: finalEconomy,
      regions: finalRegions,
      events,
      diagnostics,
    };
  },
};
