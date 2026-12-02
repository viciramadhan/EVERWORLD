import { WildlifeCategory, WildlifeEntity, WildlifeKind } from '../model/blueprintModels';
import { AnimalLifecycleStage, HumanLifecycleStage } from '../model/lifeModels';
import {
  BusEvent,
  EventBusState,
  MacroEntityStub,
  RegionMythosState,
} from '../model/livingMythosModels';
import {
  LifeStage,
  NpcAccessory,
  NpcEntity,
  NpcLodTier,
  Occupation,
  Personality,
} from '../model/worldModels';
import {
  ACTIVE_FAUNA_CAP,
  ACTIVE_NPC_CAP,
  LOD_ACTIVE_RADIUS_METERS,
  clamp,
  reconcileNetPopulation,
} from './livingMythosMath';
import { PriorityEventBus, createDeterministicEventUUID } from './priorityEventBus';
import { SeededRandom } from './prng';
import { TerrainBiome, TerrainEngine } from './terrainEngine';

export interface LodSyncResult {
  npcs: NpcEntity[];
  wildlife: WildlifeEntity[];
  regions: RegionMythosState[];
  offloadedNpcsCount: number;
  unpackedNpcsCount: number;
  offloadedFaunaCount: number;
  unpackedFaunaCount: number;
  activeNpcCapEnforced: boolean;
  activeFaunaCapEnforced: boolean;
}

export interface MacroEcologyStepResult {
  regions: RegionMythosState[];
  busState: EventBusState;
  extinctSpeciesByRegion: Record<string, string[]>;
  emittedEvents: BusEvent[];
  totalLivestockDelta: number;
  totalPredatorDelta: number;
  totalHerbivoreDelta: number;
}

function isHerbivoreKind(kind: WildlifeKind): boolean {
  return (
    kind === WildlifeKind.DEER ||
    kind === WildlifeKind.STAG ||
    kind === WildlifeKind.COW ||
    kind === WildlifeKind.ALPACA ||
    kind === WildlifeKind.BULL ||
    kind === WildlifeKind.DONKEY ||
    kind === WildlifeKind.HORSE ||
    kind === WildlifeKind.WHITE_HORSE
  );
}

function isLivestockKind(kind: WildlifeKind): boolean {
  return (
    kind === WildlifeKind.COW ||
    kind === WildlifeKind.ALPACA ||
    kind === WildlifeKind.BULL ||
    kind === WildlifeKind.DONKEY
  );
}

function isPredatorKind(kind: WildlifeKind): boolean {
  return kind === WildlifeKind.WOLF || kind === WildlifeKind.FOX;
}

function findRegionIdForPoint(
  x: number,
  z: number,
  regions: readonly RegionMythosState[]
): string {
  if (regions.length === 0) return 'reg_everdale';
  let best = regions[0];
  let bestDist = Infinity;
  for (const r of regions) {
    const d = Math.hypot(x - r.centerX, z - r.centerZ);
    if (d < bestDist) {
      bestDist = d;
      best = r;
    }
  }
  return best.regionId;
}

export type SimulationDistanceTier = 'ACTIVE' | 'NEAR' | 'MACRO' | 'DORMANT';

export function classifySimulationTier(distanceMeters: number): SimulationDistanceTier {
  if (distanceMeters <= 75) return 'ACTIVE';
  if (distanceMeters <= 150) return 'NEAR';
  if (distanceMeters <= 240) return 'MACRO';
  return 'DORMANT';
}

function npcToStub(npc: NpcEntity, regionId: string): MacroEntityStub {
  const hp = npc.health ?? 100;
  const maxHp = npc.maxHealth ?? 100;
  return {
    id: npc.id,
    kind: 'NPC',
    subtype: npc.occupation,
    name: npc.name,
    health: hp,
    maxHealth: maxHp,
    ageDays: npc.biologicalAgeDays ?? npc.ageYears * 12,
    occupation: npc.occupation,
    injured: hp < maxHp * 0.99,
    mutated: false,
    regionId: npc.homeRegionId || regionId,
    lastKnownX: npc.x,
    lastKnownZ: npc.z,
    homeBuildingId: npc.homeBuildingId,
    householdId: npc.householdId,
    familyId: npc.familyId,
    partnerId: npc.partnerId,
    parentIds: [...npc.parentIds],
    childrenIds: [...npc.childrenIds],
    relationships: { ...npc.relationships },
    coins: npc.coins,
    skillLevel: npc.skillLevel,
    personality: npc.personality,
    genderPresentation: npc.genderPresentation,
    isCaravan: npc.isCaravan,
    caravanRouteIndex: npc.caravanRouteIndex,
    workSpotX: npc.workSpotX,
    workSpotZ: npc.workSpotZ,
    memoryLog: npc.memoryLog.slice(-10),
    ...(npc.structuredMemories ? { structuredMemories: npc.structuredMemories.map((m) => ({ ...m })) } : {}),
    ...(npc.playerLedger ? { playerLedger: { ...npc.playerLedger } } : {}),
    ...(npc.inventory ? { inventory: { ...npc.inventory } } : {}),
    ...(npc.emotion !== undefined ? { emotion: npc.emotion } : {}),
    ...(npc.emotionIntensity !== undefined ? { emotionIntensity: npc.emotionIntensity } : {}),
    ...(npc.chatHistory ? { chatHistory: npc.chatHistory.slice(-10).map((c) => ({ ...c })) } : {}),
    skinColorHex: npc.appearance.skinColorHex,
    hairColorHex: npc.appearance.hairColorHex,
    outfitPrimaryHex: npc.appearance.outfitPrimaryHex,
    outfitAccentHex: npc.appearance.outfitAccentHex,
  };
}

function wildlifeToStub(w: WildlifeEntity, regionId: string): MacroEntityStub {
  return {
    id: w.id,
    kind: 'FAUNA',
    subtype: w.kind,
    health: w.health,
    maxHealth: w.maxHealth,
    ageDays: w.ageDays,
    injured: w.health < w.maxHealth * 0.99,
    mutated: w.kind === WildlifeKind.SPIRIT_WISP,
    regionId,
    lastKnownX: w.x,
    lastKnownZ: w.z,
    habitat: w.habitat,
    herdId: w.herdId,
    sex: w.sex,
    ownerId: w.ownerId,
  };
}

function stubToNpc(stub: MacroEntityStub, region: RegionMythosState, rng: SeededRandom): NpcEntity {
  const x = Number.isFinite(stub.lastKnownX) ? stub.lastKnownX : region.centerX + (rng.nextFloat() - 0.5) * 14;
  const z = Number.isFinite(stub.lastKnownZ) ? stub.lastKnownZ : region.centerZ + (rng.nextFloat() - 0.5) * 14;
  const y = TerrainEngine.getHeight(x, z);
  const ageYears = Math.max(1, Math.floor(stub.ageDays / 12));
  const occ = (stub.occupation as Occupation) || Occupation.FARMER;
  const personality = (
    Object.values(Personality).includes(stub.personality as Personality)
      ? stub.personality
      : Personality.RAJIN
  ) as Personality;
  return {
    id: stub.id,
    name: stub.name ?? `Warga ${stub.id.slice(-4)}`,
    ageYears,
    genderPresentation: stub.genderPresentation ?? 'Warga',
    lifeStage: ageYears >= 60 ? LifeStage.ELDER : ageYears >= 16 ? LifeStage.ADULT : LifeStage.STUDENT,
    personality,
    occupation: occ,
    previousOccupation: occ,
    energy: 80,
    hunger: 80,
    social: 75,
    happiness: 75,
    coins: stub.coins ?? 20,
    skillLevel: stub.skillLevel ?? 1,
    householdId: stub.householdId ?? `hh_${region.regionId}`,
    homeBuildingId: stub.homeBuildingId ?? 'bld_house_1',
    homeRegionId: stub.regionId || region.regionId,
    isCaravan: Boolean(stub.isCaravan),
    caravanRouteIndex: stub.caravanRouteIndex ?? 0,
    partnerId: stub.partnerId ?? null,
    parentIds: stub.parentIds ? [...stub.parentIds] : [],
    childrenIds: stub.childrenIds ? [...stub.childrenIds] : [],
    relationships: stub.relationships ? { ...stub.relationships } : {},
    x,
    z,
    y,
    facingDeg: 0,
    targetX: x,
    targetZ: z,
    waypoints: [],
    lodTier: NpcLodTier.BACKGROUND,
    currentAction: 'Beraktivitas di Wilayah',
    workSpotX: stub.workSpotX ?? region.centerX,
    workSpotZ: stub.workSpotZ ?? region.centerZ,
    appearance: {
      skinColorHex: stub.skinColorHex ?? 0xd9a679,
      hairColorHex: stub.hairColorHex ?? 0x2b2118,
      outfitPrimaryHex: stub.outfitPrimaryHex ?? 0x6b7f5a,
      outfitAccentHex: stub.outfitAccentHex ?? 0xd9ad5b,
      accessory: NpcAccessory.NONE,
    },
    memoryLog: stub.memoryLog ? [...stub.memoryLog] : [],
    ...(stub.structuredMemories ? { structuredMemories: stub.structuredMemories.map((m) => ({ ...m })) } : {}),
    ...(stub.playerLedger ? { playerLedger: { ...stub.playerLedger } } : {}),
    ...(stub.inventory ? { inventory: { ...stub.inventory } } : {}),
    ...(stub.emotion !== undefined ? { emotion: stub.emotion } : {}),
    ...(stub.emotionIntensity !== undefined ? { emotionIntensity: stub.emotionIntensity } : {}),
    ...(stub.chatHistory ? { chatHistory: stub.chatHistory.map((c) => ({ ...c })) } : {}),
    familyId: stub.familyId,
    biologicalAgeDays: stub.ageDays,
    detailedLifeStage:
      ageYears >= 60 ? HumanLifecycleStage.ELDERLY : HumanLifecycleStage.ADULT,
    health: stub.health,
    maxHealth: stub.maxHealth,
  };
}

function stubToWildlife(
  stub: MacroEntityStub,
  region: RegionMythosState,
  rng: SeededRandom
): WildlifeEntity {
  const x = Number.isFinite(stub.lastKnownX) ? stub.lastKnownX : region.centerX + (rng.nextFloat() - 0.5) * 18;
  const z = Number.isFinite(stub.lastKnownZ) ? stub.lastKnownZ : region.centerZ + (rng.nextFloat() - 0.5) * 18;
  const y = TerrainEngine.getHeight(x, z);
  const kind = (Object.values(WildlifeKind).includes(stub.subtype as WildlifeKind)
    ? stub.subtype
    : WildlifeKind.DEER) as WildlifeKind;
  const habitat = (
    Object.values(TerrainBiome).includes(stub.habitat as TerrainBiome)
      ? stub.habitat
      : TerrainEngine.getBiome(x, z)
  ) as TerrainBiome;
  return {
    id: stub.id,
    kind,
    category: isLivestockKind(kind) ? WildlifeCategory.DOMESTIC : WildlifeCategory.WILD,
    x,
    z,
    y,
    targetX: x,
    targetZ: z,
    facingDeg: 0,
    health: stub.health,
    maxHealth: stub.maxHealth,
    stamina: 100,
    habitat,
    herdId: stub.herdId ?? null,
    ownerId: stub.ownerId ?? null,
    behaviorState: 'WANDER',
    animState: 'IDLE',
    stateTimer: 2,
    ageDays: stub.ageDays,
    lifecycleStage: AnimalLifecycleStage.ADULT,
    hunger: 80,
    thirst: 80,
    sex: stub.sex ?? 'F',
    isPregnant: false,
    gestationDaysRemaining: 0,
    reproductionCooldownDays: 0,
    deadDays: 0,
    territoryX: x,
    territoryZ: z,
    parentId: null,
    diseaseState: null,
    causeOfDeath: null,
  };
}

export const EntityLodManager = {
  /**
   * Synchronizes Active Individual LOD (<= 150m) vs Macro Aggregate LOD (> 150m),
   * enforces 150 NPC / 300 Fauna runtime caps, preserves injured/mutated stub history,
   * and NEVER revives dead NPCs or locally extinct species.
   */
  reconcileEntityLod(params: {
    playerX: number;
    playerZ: number;
    npcs: NpcEntity[];
    wildlife: WildlifeEntity[];
    regions: RegionMythosState[];
    deadNpcRegistry: readonly string[];
    extinctSpeciesByRegion: Readonly<Record<string, string[]>>;
    rng: SeededRandom;
  }): LodSyncResult {
    const {
      playerX,
      playerZ,
      npcs,
      wildlife,
      regions,
      deadNpcRegistry,
      extinctSpeciesByRegion,
      rng,
    } = params;

    const deadSet = new Set(deadNpcRegistry);
    const regionMap = new Map<string, RegionMythosState>();
    const stubNpcByRegion = new Map<string, MacroEntityStub[]>();
    const stubFaunaByRegion = new Map<string, MacroEntityStub[]>();

    for (const r of regions) {
      const dist = Math.hypot(r.centerX - playerX, r.centerZ - playerZ);
      const lodMode: 'ACTIVE' | 'MACRO' = dist <= LOD_ACTIVE_RADIUS_METERS ? 'ACTIVE' : 'MACRO';
      regionMap.set(r.regionId, { ...r, lodMode });
      stubNpcByRegion.set(
        r.regionId,
        r.macroEntityStubs.filter((s) => s.kind === 'NPC' && !deadSet.has(s.id))
      );
      const extinctSet = new Set(extinctSpeciesByRegion[r.regionId] ?? []);
      stubFaunaByRegion.set(
        r.regionId,
        r.macroEntityStubs.filter(
          (s) => s.kind === 'FAUNA' && !extinctSet.has(s.subtype) && s.health > 0
        )
      );
    }

    // 1. Filter out any ghost dead NPCs & locally extinct wildlife first
    const keptNpcs: NpcEntity[] = [];
    const seenNpcIds = new Set<string>();
    let offloadedNpcsCount = 0;

    for (const npc of npcs) {
      if (
        deadSet.has(npc.id) ||
        (npc.health ?? 100) <= 0 ||
        npc.detailedLifeStage === HumanLifecycleStage.DECEASED
      ) {
        continue;
      }
      if (seenNpcIds.has(npc.id)) continue;
      seenNpcIds.add(npc.id);

      const dist = Math.hypot(npc.x - playerX, npc.z - playerZ);
      const regId = npc.homeRegionId || findRegionIdForPoint(npc.x, npc.z, regions);
      const regMode = regionMap.get(regId)?.lodMode ?? (dist <= LOD_ACTIVE_RADIUS_METERS ? 'ACTIVE' : 'MACRO');

      if (dist <= LOD_ACTIVE_RADIUS_METERS || regMode === 'ACTIVE') {
        keptNpcs.push({
          ...npc,
          lodTier: dist <= 54 ? NpcLodTier.FULL : NpcLodTier.BACKGROUND,
        });
      } else {
        const list = stubNpcByRegion.get(regId) ?? [];
        if (!list.some((s) => s.id === npc.id)) {
          list.push(npcToStub(npc, regId));
        }
        stubNpcByRegion.set(regId, list);
        offloadedNpcsCount += 1;
      }
    }

    // Sort active NPCs by distance to player and cap cleanly at ACTIVE_NPC_CAP (150)
    let activeNpcCapEnforced = false;
    keptNpcs.sort(
      (a, b) => Math.hypot(a.x - playerX, a.z - playerZ) - Math.hypot(b.x - playerX, b.z - playerZ)
    );
    if (keptNpcs.length > ACTIVE_NPC_CAP) {
      activeNpcCapEnforced = true;
      const overflow = keptNpcs.splice(ACTIVE_NPC_CAP);
      for (const npc of overflow) {
        const regId = npc.homeRegionId || findRegionIdForPoint(npc.x, npc.z, regions);
        const list = stubNpcByRegion.get(regId) ?? [];
        if (!list.some((s) => s.id === npc.id)) {
          list.push(npcToStub(npc, regId));
        }
        stubNpcByRegion.set(regId, list);
        offloadedNpcsCount += 1;
      }
    }

    // Unpack stored NPC stubs for ACTIVE regions up to remaining ACTIVE_NPC_CAP
    const keptNpcIds = new Set(keptNpcs.map((n) => n.id));
    let unpackedNpcsCount = 0;
    for (const r of regions) {
      const rm = regionMap.get(r.regionId)!;
      if (rm.lodMode !== 'ACTIVE') continue;
      const stubs = stubNpcByRegion.get(r.regionId) ?? [];
      const remainingStubs: MacroEntityStub[] = [];
      for (const stub of stubs) {
        if (deadSet.has(stub.id) || keptNpcIds.has(stub.id)) continue;
        if (keptNpcs.length < ACTIVE_NPC_CAP) {
          keptNpcIds.add(stub.id);
          keptNpcs.push(stubToNpc(stub, rm, rng));
          unpackedNpcsCount += 1;
        } else {
          activeNpcCapEnforced = true;
          remainingStubs.push(stub);
        }
      }
      stubNpcByRegion.set(r.regionId, remainingStubs);
    }

    // 2. Wildlife / Fauna Active vs Macro LOD (cap 300)
    const keptWildlife: WildlifeEntity[] = [];
    const seenWildlifeIds = new Set<string>();
    let offloadedFaunaCount = 0;

    for (const w of wildlife) {
      if (w.health <= 0 || w.lifecycleStage === AnimalLifecycleStage.DEAD) continue;
      if (seenWildlifeIds.has(w.id)) continue;
      seenWildlifeIds.add(w.id);

      const regId = findRegionIdForPoint(w.x, w.z, regions);
      const extinctSet = new Set(extinctSpeciesByRegion[regId] ?? []);
      if (extinctSet.has(w.kind)) continue;

      const dist = Math.hypot(w.x - playerX, w.z - playerZ);
      const regMode = regionMap.get(regId)?.lodMode ?? (dist <= LOD_ACTIVE_RADIUS_METERS ? 'ACTIVE' : 'MACRO');

      if (dist <= LOD_ACTIVE_RADIUS_METERS || regMode === 'ACTIVE') {
        keptWildlife.push(w);
      } else {
        const list = stubFaunaByRegion.get(regId) ?? [];
        if (!list.some((s) => s.id === w.id)) {
          list.push(wildlifeToStub(w, regId));
        }
        stubFaunaByRegion.set(regId, list);
        offloadedFaunaCount += 1;
      }
    }

    let activeFaunaCapEnforced = false;
    keptWildlife.sort(
      (a, b) => Math.hypot(a.x - playerX, a.z - playerZ) - Math.hypot(b.x - playerX, b.z - playerZ)
    );
    if (keptWildlife.length > ACTIVE_FAUNA_CAP) {
      activeFaunaCapEnforced = true;
      const overflow = keptWildlife.splice(ACTIVE_FAUNA_CAP);
      for (const w of overflow) {
        const regId = findRegionIdForPoint(w.x, w.z, regions);
        const list = stubFaunaByRegion.get(regId) ?? [];
        if (!list.some((s) => s.id === w.id)) {
          list.push(wildlifeToStub(w, regId));
        }
        stubFaunaByRegion.set(regId, list);
        offloadedFaunaCount += 1;
      }
    }

    const keptWildlifeIds = new Set(keptWildlife.map((w) => w.id));
    let unpackedFaunaCount = 0;
    for (const r of regions) {
      const rm = regionMap.get(r.regionId)!;
      if (rm.lodMode !== 'ACTIVE') continue;
      const extinctSet = new Set(extinctSpeciesByRegion[r.regionId] ?? []);
      const stubs = stubFaunaByRegion.get(r.regionId) ?? [];
      const remainingStubs: MacroEntityStub[] = [];
      for (const stub of stubs) {
        if (extinctSet.has(stub.subtype) || keptWildlifeIds.has(stub.id)) continue;
        if (keptWildlife.length < ACTIVE_FAUNA_CAP) {
          keptWildlifeIds.add(stub.id);
          keptWildlife.push(stubToWildlife(stub, rm, rng));
          unpackedFaunaCount += 1;
        } else {
          activeFaunaCapEnforced = true;
          remainingStubs.push(stub);
        }
      }
      stubFaunaByRegion.set(r.regionId, remainingStubs);
    }

    // Recompute active entity IDs and update macroEntityStubs cleanly per region
    const nextRegions = regions.map((r) => {
      const rm = regionMap.get(r.regionId)!;
      const npcStubs = stubNpcByRegion.get(r.regionId) ?? [];
      const faunaStubs = stubFaunaByRegion.get(r.regionId) ?? [];
      const activeIds: string[] = [];
      let activeNpcInRegion = 0;
      let activeHerbInRegion = 0;
      let activePredInRegion = 0;
      let activeLivestockInRegion = 0;

      for (const n of keptNpcs) {
        if ((n.homeRegionId || findRegionIdForPoint(n.x, n.z, regions)) === r.regionId) {
          activeIds.push(n.id);
          activeNpcInRegion += 1;
        }
      }
      for (const w of keptWildlife) {
        if (findRegionIdForPoint(w.x, w.z, regions) === r.regionId) {
          activeIds.push(w.id);
          if (isLivestockKind(w.kind)) activeLivestockInRegion += 1;
          if (isPredatorKind(w.kind)) activePredInRegion += 1;
          else if (isHerbivoreKind(w.kind)) activeHerbInRegion += 1;
        }
      }

      const stubHerb = faunaStubs.filter((s) => isHerbivoreKind(s.subtype as WildlifeKind) && !isLivestockKind(s.subtype as WildlifeKind)).length;
      const stubPred = faunaStubs.filter((s) => isPredatorKind(s.subtype as WildlifeKind)).length;
      const stubLive = faunaStubs.filter((s) => isLivestockKind(s.subtype as WildlifeKind)).length;

      return {
        ...rm,
        activeEntityIds: activeIds,
        macroEntityStubs: [...npcStubs, ...faunaStubs],
        macroPopulation: {
          ...rm.macroPopulation,
          npcCount: Math.max(rm.macroPopulation.npcCount, activeNpcInRegion + npcStubs.length),
          herbivoreCount: Math.max(0, activeHerbInRegion + stubHerb),
          predatorCount: Math.max(0, activePredInRegion + stubPred),
          livestockCount: Math.max(0, activeLivestockInRegion + stubLive),
        },
      };
    });

    return {
      npcs: keptNpcs,
      wildlife: keptWildlife,
      regions: nextRegions,
      offloadedNpcsCount,
      unpackedNpcsCount,
      offloadedFaunaCount,
      unpackedFaunaCount,
      activeNpcCapEnforced,
      activeFaunaCapEnforced,
    };
  },

  /**
   * WP-07: Advances Macro Aggregate Lotka-Volterra & livestock disease/famine/migration cascade,
   * strictly enforcing Net Population Reconciliation with unique EventUUIDs.
   */
  stepMacroEcologyDaily(params: {
    regions: RegionMythosState[];
    busState: EventBusState;
    extinctSpeciesByRegion: Record<string, string[]>;
    originTick: number;
    playerHuntedByRegion?: Record<string, number>;
    rng: SeededRandom;
  }): MacroEcologyStepResult {
    const {
      regions,
      busState,
      originTick,
      playerHuntedByRegion = {},
      rng,
    } = params;
    const extinctByReg: Record<string, string[]> = { ...params.extinctSpeciesByRegion };
    const emittedEvents: BusEvent[] = [];
    let totalLivestockDelta = 0;
    let totalPredatorDelta = 0;
    let totalHerbivoreDelta = 0;

    const nextRegions = regions.map((reg) => {
      const pop = reg.macroPopulation;
      const extinctSet = new Set(extinctByReg[reg.regionId] ?? []);
      const ecoFactor = clamp(reg.ecologyHealth / 100, 0.05, 1.0);
      const blightPenalty = reg.isGreyBlight ? 0.55 : 0;

      // 1. Livestock & Disease cascade (QA-03 chain: disease -> livestock drop -> food drop -> starvation -> migration)
      const plagueSeverity = clamp(pop.diseasePrevalence, 0, 1);
      const livestockBirths =
        plagueSeverity < 0.2 && pop.livestockCount >= 2 ? Math.floor(pop.livestockCount * 0.08) : 0;
      const livestockDiseaseDeaths = Math.min(
        pop.livestockCount,
        Math.round(pop.livestockCount * plagueSeverity * 0.35)
      );
      const livestockStarvation =
        ecoFactor < 0.25 ? Math.min(pop.livestockCount - livestockDiseaseDeaths, 1) : 0;

      const nextLivestock = reconcileNetPopulation({
        initialPop: pop.livestockCount,
        births: livestockBirths,
        immigration: 0,
        deathsOldAge: 0,
        deathsStarvation: livestockStarvation,
        deathsPredation: 0,
        deathsDisease: livestockDiseaseDeaths,
        deathsDisaster: reg.isGreyBlight ? Math.min(1, pop.livestockCount) : 0,
        huntedByNpc: 0,
        huntedByPlayer: 0,
        emigration: 0,
      });
      totalLivestockDelta += nextLivestock - pop.livestockCount;

      // 2. Herbivore Lotka-Volterra reconciled net delta (respecting local extinction guard!)
      let nextHerbivore = pop.herbivoreCount;
      if (!extinctSet.has('DEER')) {
        const herbBirths =
          pop.herbivoreCount >= 2 && ecoFactor > 0.35
            ? Math.max(0, Math.round(pop.herbivoreCount * 0.12 * ecoFactor * (1 - pop.herbivoreCount / Math.max(10, pop.carryCapacity))))
            : 0;
        const herbPredation = Math.min(
          pop.herbivoreCount,
          Math.round(pop.predatorCount * (pop.herbivoreCount > 0 ? 0.32 : 0))
        );
        const herbDisease = Math.round(pop.herbivoreCount * plagueSeverity * 0.12);
        const herbHuntedPlayer = Math.max(0, playerHuntedByRegion[reg.regionId] ?? 0);
        const herbStarvation =
          ecoFactor < 0.3 ? Math.round(pop.herbivoreCount * (0.2 + blightPenalty)) : 0;

        nextHerbivore = reconcileNetPopulation({
          initialPop: pop.herbivoreCount,
          births: herbBirths,
          immigration: 0,
          deathsOldAge: rng.nextFloat() < 0.15 && pop.herbivoreCount > 2 ? 1 : 0,
          deathsStarvation: herbStarvation,
          deathsPredation: herbPredation,
          deathsDisease: herbDisease,
          deathsDisaster: 0,
          huntedByNpc: pop.starvationPressure > 0.5 && pop.herbivoreCount > 1 ? 1 : 0,
          huntedByPlayer: herbHuntedPlayer,
          emigration: 0,
        });

        if (pop.herbivoreCount > 0 && nextHerbivore === 0) {
          extinctSet.add('DEER');
          extinctByReg[reg.regionId] = Array.from(extinctSet);
          emittedEvents.push({
            eventUUID: createDeterministicEventUUID({
              originTick,
              type: 'LOCAL_EXTINCTION',
              targetDomain: 'ENTITY_MANAGER',
              salt: `${reg.regionId}:DEER`,
            }),
            originTick,
            causationId: null,
            priority: 'P1_WORLD_CHANGE',
            type: 'LOCAL_EXTINCTION',
            targetDomain: 'ENTITY_MANAGER',
            payload: { regionId: reg.regionId, species: 'DEER' },
            subPass: 0,
          });
        }
      } else {
        nextHerbivore = 0;
      }
      totalHerbivoreDelta += nextHerbivore - pop.herbivoreCount;

      // 3. Predator population responds to prey availability (starves/emigrates when prey absent)
      const totalPrey = nextHerbivore + Math.floor(nextLivestock * 0.4);
      const predBirths =
        pop.predatorCount >= 2 && totalPrey >= pop.predatorCount * 4 ? 1 : 0;
      const predStarve =
        totalPrey < pop.predatorCount * 2 && pop.predatorCount > 0
          ? Math.max(1, Math.ceil(pop.predatorCount * 0.25))
          : 0;
      const nextPredator = reconcileNetPopulation({
        initialPop: pop.predatorCount,
        births: predBirths,
        immigration: 0,
        deathsOldAge: 0,
        deathsStarvation: predStarve,
        deathsPredation: 0,
        deathsDisease: Math.round(pop.predatorCount * plagueSeverity * 0.08),
        deathsDisaster: 0,
        huntedByNpc: 0,
        huntedByPlayer: 0,
        emigration: totalPrey === 0 && pop.predatorCount > 0 ? 1 : 0,
      });
      totalPredatorDelta += nextPredator - pop.predatorCount;

      // 4. Food reserve & Starvation -> NPC Emigration causal chain (QA-03)
      const foodProd = Math.round(nextLivestock * 1.4 + ecoFactor * 14);
      const foodConsumed = Math.round(pop.npcCount * 0.9);
      const nextFoodReserve = Math.max(0, pop.foodReserve + foodProd - foodConsumed);
      const starvationPressure =
        nextFoodReserve <= 5
          ? clamp(pop.starvationPressure + 0.25, 0, 1)
          : clamp(pop.starvationPressure - 0.15, 0, 1);

      const npcEmigration =
        starvationPressure >= 0.7 && pop.npcCount > 3 ? Math.max(1, Math.floor(pop.npcCount * 0.1)) : 0;
      const npcDiseaseDeaths =
        plagueSeverity >= 0.5 && starvationPressure >= 0.4 && pop.npcCount > 2 ? 1 : 0;
      const nextNpcCount = reconcileNetPopulation({
        initialPop: pop.npcCount,
        births: starvationPressure < 0.2 && nextFoodReserve > 25 && pop.npcCount > 4 ? 1 : 0,
        immigration: 0,
        deathsOldAge: 0,
        deathsStarvation: starvationPressure >= 0.85 && pop.npcCount > 1 ? 1 : 0,
        deathsPredation: 0,
        deathsDisease: npcDiseaseDeaths,
        deathsDisaster: 0,
        huntedByNpc: 0,
        huntedByPlayer: 0,
        emigration: npcEmigration,
      });

      const securityScore = clamp(
        reg.securityScore - (starvationPressure > 0.6 ? 6 : 0) + (starvationPressure < 0.2 ? 2 : 0),
        10,
        100
      );

      if (nextNpcCount !== pop.npcCount || nextHerbivore !== pop.herbivoreCount || nextLivestock !== pop.livestockCount) {
        emittedEvents.push({
          eventUUID: createDeterministicEventUUID({
            originTick,
            type: 'POPULATION_DELTA',
            targetDomain: 'ENTITY_MANAGER',
            salt: `${reg.regionId}:${nextNpcCount}:${nextHerbivore}:${nextLivestock}`,
          }),
          originTick,
          causationId: null,
          priority: 'P2_SOCIAL',
          type: 'POPULATION_DELTA',
          targetDomain: 'ENTITY_MANAGER',
          payload: {
            regionId: reg.regionId,
            npcDelta: nextNpcCount - pop.npcCount,
            herbivoreDelta: nextHerbivore - pop.herbivoreCount,
            livestockDelta: nextLivestock - pop.livestockCount,
            predatorDelta: nextPredator - pop.predatorCount,
          },
          subPass: 0,
        });
      }

      // Disease cools down gradually as population density drops or recovery holds
      const nextDiseasePrevalence = clamp(
        plagueSeverity * (reg.isGreyBlight ? 0.96 : 0.88),
        0,
        1
      );

      // Trim macro stubs cleanly if macro disease/emigration reduced population below stub count
      let nextStubs = reg.macroEntityStubs;
      const faunaStubs = nextStubs.filter((s) => s.kind === 'FAUNA');
      if (faunaStubs.length > nextHerbivore + nextPredator + nextLivestock) {
        let removeCount = faunaStubs.length - (nextHerbivore + nextPredator + nextLivestock);
        nextStubs = nextStubs.filter((s) => {
          if (s.kind === 'FAUNA' && removeCount > 0) {
            removeCount -= 1;
            return false;
          }
          return true;
        });
      }

      return {
        ...reg,
        securityScore,
        macroEntityStubs: nextStubs,
        macroPopulation: {
          ...pop,
          npcCount: nextNpcCount,
          herbivoreCount: nextHerbivore,
          predatorCount: nextPredator,
          livestockCount: nextLivestock,
          foodReserve: nextFoodReserve,
          diseasePrevalence: nextDiseasePrevalence,
          starvationPressure,
        },
      };
    });

    const busOutcome = PriorityEventBus.processTick({
      busState,
      incomingEvents: emittedEvents,
      handler: () => [],
    });

    return {
      regions: nextRegions,
      busState: busOutcome.busState,
      extinctSpeciesByRegion: extinctByReg,
      emittedEvents: busOutcome.executedEvents,
      totalLivestockDelta,
      totalPredatorDelta,
      totalHerbivoreDelta,
    };
  },
};
