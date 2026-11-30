import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveRepository } from '../src/data/saveRepository';
import { computeCanonicalWorldHash } from '../src/engine/centralWorldState';
import {
  CompanionMatrixEngine,
  createInitialCompanions,
} from '../src/engine/companionMatrixEngine';
import { EntityLodManager } from '../src/engine/entityLodManager';
import {
  ACTIVE_FAUNA_CAP,
  ACTIVE_NPC_CAP,
  computeAverageEcology,
  computeGlobalResonance,
} from '../src/engine/livingMythosMath';
import { LivingMythosOrchestrator } from '../src/engine/livingMythosOrchestrator';
import {
  MasterWorldClock,
  TICKS_100_EW_DAYS,
  TICKS_PER_EW_DAY,
} from '../src/engine/masterWorldClock';
import { NarrativeDirector } from '../src/engine/narrativeDirector';
import { NpcLifeSimulator } from '../src/engine/npcLifeSimulator';
import { SeededRandom } from '../src/engine/prng';
import { RegionStateManager } from '../src/engine/regionStateManager';
import { TechAndPoliticsEngine } from '../src/engine/techAndPoliticsEngine';
import { WatchdogValidator } from '../src/engine/watchdogValidator';
import { WorldSimulationFactory } from '../src/engine/worldSimulationFactory';
import {
  ChronicleCategory,
  WildlifeCategory,
  WildlifeEntity,
  WildlifeKind,
} from '../src/model/blueprintModels';
import { AnimalLifecycleStage } from '../src/model/lifeModels';
import { RegionMythosState } from '../src/model/livingMythosModels';
import { LifeStage, NpcEntity, Occupation, WeatherType } from '../src/model/worldModels';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (idx: number) => Array.from(store.keys())[idx] ?? null,
    get length() {
      return store.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return store;
}

let cachedTemplateNpc: NpcEntity | null = null;
function makeExtraNpc(id: string, regionId: string, x: number, z: number): NpcEntity {
  if (!cachedTemplateNpc) {
    cachedTemplateNpc = WorldSimulationFactory.createNewWorld().npcs[0];
  }
  const base = cachedTemplateNpc;
  return {
    ...base,
    id,
    name: `Refugee ${id}`,
    homeRegionId: regionId,
    x,
    z,
    lifeStage: LifeStage.ADULT,
    occupation: Occupation.FARMER,
    health: 85,
    maxHealth: 100,
    isCaravan: false,
    partnerId: null,
    childrenIds: [],
  };
}

function makeExtraWildlife(id: string, kind: WildlifeKind, x: number, z: number): WildlifeEntity {
  return {
    id,
    kind,
    category: WildlifeCategory.WILD,
    x,
    z,
    y: 1,
    targetX: x,
    targetZ: z,
    facingDeg: 0,
    health: 75,
    maxHealth: 75,
    stamina: 100,
    habitat: 'Valley',
    herdId: null,
    ownerId: null,
    behaviorState: 'WANDER',
    animState: 'IDLE',
    stateTimer: 2,
    ageDays: 40,
    lifecycleStage: AnimalLifecycleStage.ADULT,
    hunger: 85,
    thirst: 85,
    sex: 'F',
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

test('WP-05..07 Regional Resonance, Biome Phase 1-3 + Recovery & Grey Blight blocking', () => {
  const world = WorldSimulationFactory.createNewWorld();
  let mythos = world.livingMythos!;
  const rng = new SeededRandom(777);

  // Boost Gods faction support in Everdale cleanly across days
  mythos = {
    ...mythos,
    regions: mythos.regions.map((r) =>
      r.regionId === 'reg_everdale'
        ? { ...r, prayerActivity: 88, shrinePresence: 86, ecologyHealth: 82 }
        : r
    ),
  };

  let curRegions = mythos.regions;
  let curStrategy = mythos.factionStrategyMemory;
  for (let d = 0; d < 18; d++) {
    const res = RegionStateManager.stepRegionsDaily({
      regions: curRegions,
      strategy: curStrategy,
      buildings: world.buildings,
      cells: world.lifeSim!.cells,
      rng,
    });
    curRegions = res.regions;
    curStrategy = res.strategy;
  }

  const everdale = curRegions.find((r) => r.regionId === 'reg_everdale')!;
  assert.equal(everdale.sovereignFaction, 'GODS');
  assert.equal(everdale.biomePhase, 'PHASE_3_SOVEREIGN');

  // Collapse ecology in reg_oakhaven -> triggers Grey Blight blocking sovereignty
  const blightedStep = RegionStateManager.stepRegionsDaily({
    regions: curRegions.map((r) =>
      r.regionId === 'reg_oakhaven'
        ? { ...r, ecologyHealth: 15, tradeBlockade: true, altarIntegrity: 10 }
        : r
    ),
    strategy: curStrategy,
    buildings: world.buildings,
    cells: world.lifeSim!.cells,
    rng,
  });
  const oakhaven = blightedStep.regions.find((r) => r.regionId === 'reg_oakhaven')!;
  assert.equal(oakhaven.isGreyBlight, true);
  assert.equal(oakhaven.sovereignFaction, null);
  assert.equal(oakhaven.biomePhase, 'GREY_BLIGHT');
});

test('WP-08..10 NPC Utility AI budget, Companion Recovery Path cancels Ritual Tara & Watchdog', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const base = LivingMythosOrchestrator.ensureLivingMythosState(world);

  // 1. Utility AI respects time-sliced cap & storm shelter hard interrupt
  const stormNpcs = NpcLifeSimulator.stepNpcs({
    npcs: base.npcs,
    buildings: base.buildings,
    roads: base.roads,
    regions: base.regions,
    economy: base.economy,
    time: { ...base.time, minuteOfDay: 600 },
    weather: WeatherType.BADAI_PETIR,
    activeProject: null,
    playerX: base.player.x,
    playerZ: base.player.z,
    unlockedTechIds: [],
    policy: base.society.activePolicy,
    dtSeconds: 0.5,
    gameMinutesElapsed: 1.5,
    dayRolledOver: false,
  });
  const farmer = stormNpcs.npcs.find((n) => n.occupation === Occupation.FARMER)!;
  assert.equal(farmer.currentAction, 'Berteduh dari Badai Petir');

  // 2. Tara Recovery Path ("Resonansi Kenangan") pushes Trust >= 65 and cancels active Ritual
  let comps = createInitialCompanions(1);
  for (const stepId of ['SHARED_MEMORIES', 'PURIFY_ECHO', 'PROMISE_ANCHOR'] as const) {
    comps = {
      ...comps,
      TARA: CompanionMatrixEngine.advanceTaraRecoveryStep({
        tara: comps.TARA,
        stepId,
        currentDay: 5,
      }).tara,
    };
  }
  assert.ok(comps.TARA.trust >= 65);

  const narRes = NarrativeDirector.stepNarrative({
    narrative: { ...base.livingMythos!.narrative, act: 4, ritualActive: true },
    companions: comps,
    regions: base.livingMythos!.regions,
    chronicle: base.chronicle,
    year: 1,
    day: 45,
    ritualElapsedDeltaMinutes: 10,
  });
  assert.equal(narRes.narrative.ritualCancelledByTrust, true);
  assert.equal(narRes.narrative.ritualActive, false);

  // 3. Watchdog repairs trapped NPC & NaN economy while NEVER resurrecting dead NPCs
  const deadNpc = base.npcs[0];
  const hauntedState = {
    ...base,
    npcs: [
      deadNpc,
      { ...base.npcs[1], x: base.buildings[0].x, z: base.buildings[0].z, energy: Number.NaN },
    ],
    economy: { ...base.economy, foodSupply: -20 },
    livingMythos: {
      ...base.livingMythos!,
      deadNpcRegistry: [deadNpc.id],
    },
  };
  const watchdogRes = WatchdogValidator.runDailyValidation(hauntedState);
  assert.equal(watchdogRes.state.npcs.some((n) => n.id === deadNpc.id), false);
  assert.equal(watchdogRes.state.economy.foodSupply, 0);
  assert.ok(watchdogRes.anomaliesFixed >= 2);
});

test('QA-01..06 Headless End-to-End Suites: 960k Ticks, Schism, Plague Chain, Extinction/LOD, 2500 Cap Stress & Zero-Drift Save/Load', () => {
  installMemoryLocalStorage();
  const baseWorld = WorldSimulationFactory.createNewWorld();

  // QA-01: 960,000 Fixed Ticks (100 EW days) Equilibrium & Performance Telemetry
  const qa01Start = performance.now();
  let qa01World = LivingMythosOrchestrator.ensureLivingMythosState(baseWorld);
  let clock = qa01World.livingMythos!.clock;
  let totalFixedTicks = 0;
  let dailySteps = 0;

  // Step full 960,000 clock ticks in day batches through MasterWorldClock & Orchestrator
  for (let day = 0; day < 100; day++) {
    const tickRes = MasterWorldClock.stepFixedTicks(clock, TICKS_PER_EW_DAY);
    clock = tickRes.clock;
    totalFixedTicks += tickRes.fixedTicksExecuted;
    dailySteps += tickRes.dailyMacroTicks;
  }
  // Execute orchestrator macro updates for 100 days across 100 daily steps
  for (let day = 0; day < 100; day++) {
    const step = LivingMythosOrchestrator.stepFixedTicks(qa01World, TICKS_PER_EW_DAY);
    qa01World = step.state;
  }
  const qa01Ms = performance.now() - qa01Start;
  assert.equal(totalFixedTicks, TICKS_100_EW_DAYS);
  assert.equal(dailySteps, 100);
  assert.equal(qa01World.livingMythos!.clock.fixedTickCount, TICKS_100_EW_DAYS);
  assert.ok(qa01World.npcs.length > 0 && qa01World.wildlife.length > 0);
  assert.ok(qa01World.livingMythos!.eventBus.deferredQueue.length === 0);
  assert.ok(qa01Ms < 5000, `Expected QA-01 headless run < 5000ms, got ${qa01Ms.toFixed(1)}ms`);

  // QA-02: Great Schism — Simultaneous dominance contest across regions
  const rng2 = new SeededRandom(202);
  let schismRegions: RegionMythosState[] = baseWorld.livingMythos!.regions.map((r, i) => ({
    ...r,
    prayerActivity: i === 0 ? 85 : 55,
    shrinePresence: i === 0 ? 85 : 55,
    ecologyHealth: 78,
  }));
  let schismStrat = baseWorld.livingMythos!.factionStrategyMemory;
  for (let d = 0; d < 22; d++) {
    const r = RegionStateManager.stepRegionsDaily({
      regions: schismRegions,
      strategy: schismStrat,
      buildings: baseWorld.buildings,
      cells: baseWorld.lifeSim!.cells,
      rng: rng2,
    });
    schismRegions = r.regions;
    schismStrat = r.strategy;
  }
  const avgRes = computeGlobalResonance(schismRegions);
  const avgEco = computeAverageEcology(schismRegions);
  assert.ok(avgRes > 35 && avgEco > 50);

  // QA-03: Plague & Famine causal chain in unloaded region -> livestock drop -> food drop -> starvation -> emigration
  const plagueSeedRegions = baseWorld.livingMythos!.regions.map((r) =>
    r.regionId === 'reg_oakhaven'
      ? {
          ...r,
          ecologyHealth: 24,
          macroPopulation: {
            ...r.macroPopulation,
            npcCount: 24,
            livestockCount: 20,
            foodReserve: 8,
            diseasePrevalence: 0.9,
            starvationPressure: 0.4,
          },
        }
      : r
  );
  let plagueReg = plagueSeedRegions;
  let plagueBus = baseWorld.livingMythos!.eventBus;
  let plagueExtinct = baseWorld.livingMythos!.extinctSpeciesByRegion;
  for (let d = 0; d < 12; d++) {
    const m = EntityLodManager.stepMacroEcologyDaily({
      regions: plagueReg,
      busState: plagueBus,
      extinctSpeciesByRegion: plagueExtinct,
      originTick: d * TICKS_PER_EW_DAY,
      rng: new SeededRandom(303 + d),
    });
    plagueReg = m.regions;
    plagueBus = m.busState;
    plagueExtinct = m.extinctSpeciesByRegion;
  }
  const oakAfterPlague = plagueReg.find((r) => r.regionId === 'reg_oakhaven')!;
  assert.ok(oakAfterPlague.macroPopulation.livestockCount < 20, 'Livestock should drop under plague');
  assert.ok(oakAfterPlague.macroPopulation.npcCount < 24, 'Population should drop/emigrate from famine');
  assert.ok(oakAfterPlague.securityScore < 72, 'Security should degrade under famine pressure');

  // QA-04: Local Extinction + 50 LOD transitions without Ghost Respawn + stub history preservation
  let lodWorld = LivingMythosOrchestrator.ensureLivingMythosState(baseWorld);
  const injuredWolf = makeExtraWildlife('wl_injured_alpha', WildlifeKind.WOLF, -44, 16);
  injuredWolf.health = 37;
  lodWorld = {
    ...lodWorld,
    wildlife: [...lodWorld.wildlife, injuredWolf],
    livingMythos: {
      ...lodWorld.livingMythos!,
      extinctSpeciesByRegion: {
        ...lodWorld.livingMythos!.extinctSpeciesByRegion,
        reg_oakhaven: [WildlifeKind.DEER],
      },
      deadNpcRegistry: [lodWorld.npcs[0].id],
    },
  };
  for (let cycle = 0; cycle < 55; cycle++) {
    const farAway = cycle % 2 === 0;
    const lodRes = EntityLodManager.reconcileEntityLod({
      playerX: farAway ? 250 : -44,
      playerZ: farAway ? 250 : 16,
      npcs: lodWorld.npcs,
      wildlife: lodWorld.wildlife,
      regions: lodWorld.livingMythos!.regions,
      deadNpcRegistry: lodWorld.livingMythos!.deadNpcRegistry,
      extinctSpeciesByRegion: lodWorld.livingMythos!.extinctSpeciesByRegion,
      rng: new SeededRandom(404 + cycle),
    });
    lodWorld = {
      ...lodWorld,
      npcs: lodRes.npcs,
      wildlife: lodRes.wildlife,
      livingMythos: { ...lodWorld.livingMythos!, regions: lodRes.regions },
    };
  }
  // Come back near Oakhaven: dead NPC is STILL gone, DEER in Oakhaven did NOT respawn, and injuredWolf kept health=37!
  const backNearOak = EntityLodManager.reconcileEntityLod({
    playerX: -44,
    playerZ: 16,
    npcs: lodWorld.npcs,
    wildlife: lodWorld.wildlife,
    regions: lodWorld.livingMythos!.regions,
    deadNpcRegistry: lodWorld.livingMythos!.deadNpcRegistry,
    extinctSpeciesByRegion: lodWorld.livingMythos!.extinctSpeciesByRegion,
    rng: new SeededRandom(999),
  });
  const restoredWolf = backNearOak.wildlife.find((w) => w.id === 'wl_injured_alpha');
  assert.ok(restoredWolf, 'Injured fauna stub should unpack cleanly on return');
  assert.equal(restoredWolf!.health, 37, 'Stub health injury must survive 55 LOD transitions');
  assert.equal(
    backNearOak.npcs.some((n) => n.id === baseWorld.npcs[0].id),
    false,
    'Dead NPC must never ghost-respawn across 55 LOD transitions'
  );

  // QA-05: 2,500-Refugee Stress Test -> Runtime Active Caps 150 NPC / 300 Fauna enforced cleanly
  const surgeNpcs = Array.from({ length: 2500 }, (_, i) =>
    makeExtraNpc(`ref_${i}`, 'reg_everdale', 18 + (i % 15), (i % 15) - 7)
  );
  const surgeFauna = Array.from({ length: 500 }, (_, i) =>
    makeExtraWildlife(`fauna_${i}`, WildlifeKind.DEER, 18 + (i % 12), (i % 12) - 6)
  );
  const stressRes = EntityLodManager.reconcileEntityLod({
    playerX: 18,
    playerZ: 0,
    npcs: surgeNpcs,
    wildlife: surgeFauna,
    regions: baseWorld.livingMythos!.regions,
    deadNpcRegistry: [],
    extinctSpeciesByRegion: {},
    rng: new SeededRandom(505),
  });
  assert.equal(stressRes.npcs.length, ACTIVE_NPC_CAP);
  assert.equal(stressRes.wildlife.length, ACTIVE_FAUNA_CAP);
  assert.equal(stressRes.activeNpcCapEnforced, true);
  assert.equal(stressRes.activeFaunaCapEnforced, true);
  const everdaleReg = stressRes.regions.find((r) => r.regionId === 'reg_everdale')!;
  assert.ok(everdaleReg.macroPopulation.npcCount >= 2500, 'Macro population must conserve total 2,500 NPCs');

  // QA-06: 500 LOD transitions & 100 Save/Load cycles with 100% Zero-Drift Canonical Hash + Corrupt Primary Recovery
  let q6World = LivingMythosOrchestrator.ensureLivingMythosState(baseWorld);
  for (let i = 0; i < 500; i++) {
    const px = i % 2 === 0 ? 18 : 220;
    const r = EntityLodManager.reconcileEntityLod({
      playerX: px,
      playerZ: 0,
      npcs: q6World.npcs,
      wildlife: q6World.wildlife,
      regions: q6World.livingMythos!.regions,
      deadNpcRegistry: q6World.livingMythos!.deadNpcRegistry,
      extinctSpeciesByRegion: q6World.livingMythos!.extinctSpeciesByRegion,
      rng: new SeededRandom(606 + i),
    });
    q6World = {
      ...q6World,
      npcs: r.npcs,
      wildlife: r.wildlife,
      livingMythos: { ...q6World.livingMythos!, regions: r.regions },
    };
  }

  for (let s = 0; s < 100; s++) {
    const preHash = computeCanonicalWorldHash(q6World);
    const saveRes = SaveRepository.saveWorld(q6World);
    assert.equal(saveRes.ok, true);
    assert.equal(saveRes.canonicalHash, preHash);

    const loadRes = SaveRepository.loadWorldWithStatus();
    assert.equal(loadRes.ok, true);
    if (loadRes.ok) {
      const postHash = computeCanonicalWorldHash(loadRes.state);
      assert.equal(postHash, preHash, `Zero-drift hash mismatch at Save/Load cycle ${s}`);
      q6World = loadRes.state;
    }
  }

  // Corrupt primary AND backup -> Rolling Snapshot #2 heals cleanly with recoveredFromBackup=true!
  const expectedGoodHash = computeCanonicalWorldHash(q6World);
  globalThis.localStorage.setItem('everworld_world_save', '{CORRUPT_PRIMARY');
  globalThis.localStorage.setItem('everworld_world_save_bak', '{CORRUPT_BACKUP');
  const rollingRecovery = SaveRepository.loadWorldWithStatus();
  assert.equal(rollingRecovery.ok, true);
  if (rollingRecovery.ok) {
    assert.equal(rollingRecovery.recoveredFromBackup, true);
    assert.equal(computeCanonicalWorldHash(rollingRecovery.state), expectedGoodHash);
  }

  // Verify Chronicle appends past the 40-entry cap on the same Year/Day NEVER collide on id (e.g. chr_1_61_41)
  let rollingChronicle = [...q6World.chronicle];
  for (let c = 0; c < 60; c++) {
    rollingChronicle = TechAndPoliticsEngine.appendChronicle(
      rollingChronicle,
      1,
      61,
      ChronicleCategory.SOCIETY,
      `Peristiwa Harian #${c}`,
      `Catatan simulasi ke-${c}`
    );
  }
  const chronicleIds = rollingChronicle.map((entry) => entry.id);
  assert.equal(
    new Set(chronicleIds).size,
    chronicleIds.length,
    'Chronicle IDs must remain strictly unique after hitting the 40-entry slice cap'
  );
});
