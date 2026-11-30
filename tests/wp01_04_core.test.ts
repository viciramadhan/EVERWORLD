import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CentralWorldState,
  SingleWriterViolationError,
  computeCanonicalWorldHash,
} from '../src/engine/centralWorldState';
import {
  ASTRAL_DRIFT_DELTAS,
  K_PROD_RESONANCE,
  UTILITY_ROLE_WEIGHTS,
  applyAstralDriftDelta,
  canPurifyInNeutralZone,
  canUseConsciousTransfer,
  computeDominanceIndex,
  computeFactionResonanceDelta,
  computeMemoryScore,
  computeRitualProgress,
  computeSimultaneousResonanceStep,
  computeTaraHpFromRitual,
  computeUtilityScore,
  decayMemoryLog,
  evaluateEndingPriority,
  evaluateRegionControl,
  getAstralRiskTier,
  reconcileNetPopulation,
  selectTopMemories,
  selectUtilityActionWithHysteresis,
} from '../src/engine/livingMythosMath';
import {
  MasterWorldClock,
  TICKS_100_EW_DAYS,
  createInitialMasterClockState,
} from '../src/engine/masterWorldClock';
import {
  PriorityEventBus,
  createDeterministicEventUUID,
  createInitialEventBusState,
} from '../src/engine/priorityEventBus';
import { WorldSimulationFactory } from '../src/engine/worldSimulationFactory';
import {
  BusEvent,
  CompanionMemoryEntry,
  RegionMythosState,
} from '../src/model/livingMythosModels';

function makeRegionStub(
  id: string,
  res: { GODS: number; UNDERWORLD: number; CELESTIAL: number },
  overrides: Partial<RegionMythosState> = {}
): RegionMythosState {
  const di = computeDominanceIndex(res);
  return {
    regionId: id,
    name: id,
    centerX: 0,
    centerZ: 0,
    radius: 40,
    resonance: res,
    dominanceIndex: di,
    sovereignFaction: null,
    biomePhase: 'NATURAL',
    greyBlightLevel: 0,
    isGreyBlight: false,
    altarIntegrity: 100,
    tradeBlockade: false,
    decayBase: 2.0,
    prayerActivity: 75,
    shrinePresence: 80,
    ecologySynergy: 65,
    ecologyHealth: 70,
    securityScore: 70,
    phase2ProgressDays: 0,
    recoveryDaysRemaining: 0,
    settlementTier: 'DESA_AGRARIS',
    macroPopulation: {
      npcCount: 24,
      herbivoreCount: 40,
      predatorCount: 6,
      livestockCount: 15,
      carryCapacity: 120,
      foodReserve: 80,
      diseasePrevalence: 0,
      starvationPressure: 0,
    },
    lodMode: 'ACTIVE',
    activeEntityIds: [],
    macroEntityStubs: [],
    ...overrides,
  };
}

test('WP-01 Resonance curve matches QA Addendum v1.2.2a benchmark (k_prod=0.11)', () => {
  assert.equal(K_PROD_RESONANCE, 0.11);
  const step1 = computeFactionResonanceDelta({
    oldResonance: 30,
    prayer: 75,
    shrine: 80,
    ecology: 65,
    decayBase: 2.0,
  });
  assert.ok(Math.abs(step1.weightedInput - 74.75) < 1e-6);
  assert.ok(Math.abs(step1.delta - 3.75575) < 1e-5);
  assert.ok(Math.abs(step1.newResonance - 33.75575) < 1e-5);

  let r = 30;
  let dayCrossed50 = -1;
  let dayCrossed65 = -1;
  for (let day = 1; day <= 25; day++) {
    r = computeFactionResonanceDelta({
      oldResonance: r,
      prayer: 75,
      shrine: 80,
      ecology: 65,
      decayBase: 2.0,
    }).newResonance;
    if (dayCrossed50 < 0 && r >= 50) dayCrossed50 = day;
    if (dayCrossed65 < 0 && r >= 65) dayCrossed65 = day;
  }
  assert.ok(dayCrossed50 >= 6 && dayCrossed50 <= 8, `Expected day 6-8 for R>=50, got ${dayCrossed50}`);
  assert.ok(dayCrossed65 >= 15 && dayCrossed65 <= 18, `Expected day 15-18 for R>=65, got ${dayCrossed65}`);
});

test('WP-01 Simultaneous faction update & Dominance Index + Grey Blight suppression', () => {
  const old = { GODS: 48, UNDERWORLD: 34, CELESTIAL: 20 };
  const inputs = {
    GODS: { prayer: 80, shrine: 75, ecology: 70 },
    UNDERWORLD: { prayer: 30, shrine: 25, ecology: 40 },
    CELESTIAL: { prayer: 20, shrine: 20, ecology: 50 },
  };
  const next = computeSimultaneousResonanceStep({ oldResonance: old, inputs, decayBase: 2.0 });
  const control = evaluateRegionControl(next, false);
  assert.equal(control.sovereignFaction, 'GODS');
  assert.ok(control.dominanceIndex.GODS >= 15);

  const blightedControl = evaluateRegionControl(next, true);
  assert.equal(blightedControl.sovereignFaction, null);
  assert.equal(blightedControl.isContested, false);

  const atrophyControl = evaluateRegionControl({ GODS: 55, UNDERWORLD: 8.5, CELESTIAL: 12 }, false);
  assert.deepEqual(atrophyControl.atrophyFactions, ['UNDERWORLD']);
});

test('WP-01 AstralDrift tiers, transfer lock, purification cooldown & Ritual Tara exact math', () => {
  assert.equal(getAstralRiskTier(39), 'STABLE');
  assert.equal(getAstralRiskTier(40), 'BLEED');
  assert.equal(getAstralRiskTier(79), 'BLEED');
  assert.equal(getAstralRiskTier(80), 'CRITICAL');
  assert.equal(getAstralRiskTier(100), 'STRANDED');

  assert.equal(canUseConsciousTransfer(79), true);
  assert.equal(canUseConsciousTransfer(80), false);
  assert.equal(applyAstralDriftDelta(95, ASTRAL_DRIFT_DELTAS.FORCED_TRANSFER), 100);
  assert.equal(applyAstralDriftDelta(2, ASTRAL_DRIFT_DELTAS.EARTH_NATURAL_SLEEP), 0);

  assert.equal(canPurifyInNeutralZone(10, -999), true);
  assert.equal(canPurifyInNeutralZone(11, 10), false);
  assert.equal(canPurifyInNeutralZone(13, 10), true);

  assert.equal(computeRitualProgress(0), 0);
  assert.equal(computeRitualProgress(30), 50);
  assert.equal(computeRitualProgress(60), 100);
  assert.equal(computeTaraHpFromRitual(0), 100);
  assert.equal(computeTaraHpFromRitual(30), 64);
  assert.equal(computeTaraHpFromRitual(60), 28);
});

test('WP-01 UtilityScore hysteresis (<0.05) and hard interrupt (NeedUrgency >= 0.85)', () => {
  const weights = UTILITY_ROLE_WEIGHTS.FARMER_GATHERER;
  const s = computeUtilityScore(
    { needUrgency: 0.4, economicGain: 0.8, socialNorm: 0.5, riskFactor: 0.2 },
    weights
  );
  // (0.5*0.4 + 0.3*0.8 + 0.2*0.5) * 0.8 = (0.20 + 0.24 + 0.10) * 0.8 = 0.432
  assert.ok(Math.abs(s - 0.432) < 1e-6);

  const keptByHysteresis = selectUtilityActionWithHysteresis({
    weights,
    currentActionId: 'FARM',
    criticalNeedUrgency: 0.4,
    candidates: [
      { id: 'FARM', needUrgency: 0.4, economicGain: 0.7, socialNorm: 0.5, riskFactor: 0.1 },
      { id: 'TRADE', needUrgency: 0.4, economicGain: 0.75, socialNorm: 0.55, riskFactor: 0.1 },
    ],
  });
  assert.equal(keptByHysteresis.chosenId, 'FARM');
  assert.equal(keptByHysteresis.hysteresisHeld, true);

  const interrupted = selectUtilityActionWithHysteresis({
    weights,
    currentActionId: 'FARM',
    criticalNeedUrgency: 0.9,
    candidates: [
      { id: 'FARM', needUrgency: 0.1, economicGain: 1.0, socialNorm: 1.0, riskFactor: 0.0 },
      { id: 'EAT', needUrgency: 0.9, economicGain: 0.0, socialNorm: 0.1, riskFactor: 0.0, isSurvivalAction: true },
    ],
  });
  assert.equal(interrupted.chosenId, 'EAT');
  assert.equal(interrupted.hardInterrupted, true);
});

test('WP-01 MemoryLog scoring, top-5 selection & asymmetric daily decay', () => {
  const entries: CompanionMemoryEntry[] = [
    { id: 'm1', text: 'Routine trade', emotionalWeight: 2.0, significance: 0.4, tags: ['trade'], createdDay: 1 },
    { id: 'm2', text: 'Saved village', emotionalWeight: 9.0, significance: 0.9, tags: ['rescue', 'village'], createdDay: 2 },
    { id: 'm3', text: 'Blight trauma', emotionalWeight: -8.5, significance: 1.0, tags: ['blight'], createdDay: 3 },
  ];
  assert.ok(Math.abs(computeMemoryScore(entries[1], ['rescue']) - 8.1) < 1e-6);
  const top = selectTopMemories(entries, ['blight'], 2);
  assert.equal(top[0].id, 'm3');

  const decayed = decayMemoryLog(entries, 1);
  const d1 = decayed.find((e) => e.id === 'm1')!;
  const d2 = decayed.find((e) => e.id === 'm2')!;
  assert.ok(Math.abs(d1.emotionalWeight - 1.85) < 1e-4); // 0.15 decay
  assert.ok(Math.abs(d2.emotionalWeight - 8.97) < 1e-4); // 0.03 decay for |W| >= 8.0
});

test('WP-01 Ending Priority Tie-Breaker strictly follows Priority 1 -> 4 & Net Population formula', () => {
  const regions = [
    makeRegionStub('r1', { GODS: 70, UNDERWORLD: 30, CELESTIAL: 20 }, { settlementTier: 'KOTA_BENTENG' }),
    makeRegionStub('r2', { GODS: 68, UNDERWORLD: 25, CELESTIAL: 25 }, { settlementTier: 'KOTA_BENTENG' }),
    makeRegionStub('r3', { GODS: 65, UNDERWORLD: 25, CELESTIAL: 20 }, { settlementTier: 'DESA_AGRARIS' }),
    makeRegionStub('r4', { GODS: 45, UNDERWORLD: 40, CELESTIAL: 30 }, { settlementTier: 'KOTA_BENTENG' }),
    makeRegionStub('r5', { GODS: 42, UNDERWORLD: 40, CELESTIAL: 30 }, { settlementTier: 'KOTA_BENTENG' }),
  ];

  // Priority 1 beats Priority 4
  const p1 = evaluateEndingPriority({
    ritualProgress: 100,
    ritualCancelledByTrust: false,
    taraHp: 28,
    taraTrust: 80,
    avgEcology: 70,
    playerChoice: 'ASCENSION',
    altarIntegrity: 100,
    freeCityCount: 3,
    regions,
    playerFactionRep: { GODS: 90, UNDERWORLD: 10, CELESTIAL: 10 },
  });
  assert.equal(p1.ending, 'COLLAPSED_VEIL');

  // Priority 2 Eternal Warden
  const p2 = evaluateEndingPriority({
    ritualProgress: 80,
    ritualCancelledByTrust: true,
    taraHp: 50,
    taraTrust: 70,
    avgEcology: 40,
    playerChoice: 'JANGKAR_PENYEIMBANG',
    altarIntegrity: 80,
    freeCityCount: 0,
    regions,
    playerFactionRep: { GODS: 80, UNDERWORLD: 10, CELESTIAL: 10 },
  });
  assert.equal(p2.ending, 'ETERNAL_WARDEN');

  // Priority 3 Sovereign Mortals
  const p3 = evaluateEndingPriority({
    ritualProgress: 40,
    ritualCancelledByTrust: true,
    taraHp: 75,
    taraTrust: 65,
    avgEcology: 60,
    playerChoice: 'HANCURKAN_ALTAR',
    altarIntegrity: 0,
    freeCityCount: 2,
    regions,
    playerFactionRep: { GODS: 85, UNDERWORLD: 10, CELESTIAL: 10 },
  });
  assert.equal(p3.ending, 'SOVEREIGN_MORTALS');

  // Priority 4 Mythic Ascension (3/5 regions = 60% with R>=50 & DI>=30)
  const p4 = evaluateEndingPriority({
    ritualProgress: 40,
    ritualCancelledByTrust: true,
    taraHp: 75,
    taraTrust: 65,
    avgEcology: 60,
    playerChoice: 'ASCENSION',
    altarIntegrity: 100,
    freeCityCount: 0,
    regions,
    playerFactionRep: { GODS: 80, UNDERWORLD: 10, CELESTIAL: 10 },
  });
  assert.equal(p4.ending, 'MYTHIC_ASCENSION');
  assert.equal(p4.winningFaction, 'GODS');

  // Net population reconciliation
  const pop = reconcileNetPopulation({
    initialPop: 100,
    births: 12,
    immigration: 4,
    deathsOldAge: 3,
    deathsStarvation: 2,
    deathsPredation: 4,
    deathsDisease: 1,
    deathsDisaster: 0,
    huntedByNpc: 1,
    huntedByPlayer: 2,
    emigration: 3,
  });
  assert.equal(pop, 100 + 16 - 16);
});

test('WP-02 MasterWorldClock enforces 1:1:3 scaling, 960,000 ticks = 100 days & zero-backlog Tactical Freeze', () => {
  let clock = createInitialMasterClockState(0);
  // 20 fixed ticks = 1 real second = 60 Earth seconds (1 Earth min) = 180 EW seconds (3 EW min)
  const res1s = MasterWorldClock.stepFixedTicks(clock, 20);
  assert.equal(res1s.clock.earthSimulationSeconds, 60);
  assert.equal(res1s.clock.everworldSimulationSeconds, 180);

  // 960,000 ticks = 100 EW days
  assert.equal(TICKS_100_EW_DAYS, 960_000);
  const res100d = MasterWorldClock.stepFixedTicks(clock, TICKS_100_EW_DAYS);
  assert.equal(res100d.clock.everworldSimulationSeconds, 100 * 86400);
  assert.equal(res100d.dailyMacroTicks, 100);
  assert.equal(res100d.hourlyMacroTicks, 2400);

  // Emergency Wake-Up -> SLOWDOWN (0.05x) -> FROZEN (0.0x stops clock) -> NONE (1.0x without jump)
  clock = MasterWorldClock.triggerEmergencyWakeUp(res1s.clock);
  assert.equal(clock.freezePhase, 'SLOWDOWN');
  assert.equal(clock.timeScale, 0.05);
  assert.equal(clock.astralDrift, 12 + 15);

  clock = MasterWorldClock.advanceRealTimeFreeze(clock, 0.6);
  assert.equal(clock.freezePhase, 'FROZEN');
  assert.equal(clock.timeScale, 0.0);
  const frozenStep = MasterWorldClock.stepFixedTicks(clock, 200);
  assert.equal(frozenStep.fixedTicksExecuted, 0);
  assert.equal(frozenStep.everworldDeltaSec, 0);

  clock = MasterWorldClock.advanceRealTimeFreeze(clock, 15.0);
  assert.equal(clock.freezePhase, 'NONE');
  assert.equal(clock.timeScale, 1.0);
  const resumedStep = MasterWorldClock.stepFixedTicks(clock, 20);
  assert.equal(resumedStep.everworldDeltaSec, 180); // Zero jump!
});

test('WP-03 CentralWorldState enforces Single Writer Principle & zero-drift canonical hash', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const h1 = computeCanonicalWorldHash(world);
  const uiDirty = { ...world, statusToast: 'Halo!', lastSavedTimestamp: 99999999 };
  assert.equal(computeCanonicalWorldHash(uiDirty), h1);

  const allowed = CentralWorldState.commitDomainPatch(world, 'NARRATIVE_DIRECTOR', {
    chronicle: world.chronicle,
  });
  assert.ok(allowed);

  assert.throws(
    () => {
      CentralWorldState.commitDomainPatch(world, 'NARRATIVE_DIRECTOR', {
        economy: world.economy,
      });
    },
    (err) => err instanceof SingleWriterViolationError
  );
});

test('WP-04 PriorityEventBus executes P0->P3 order, defers >3 sub-passes cleanly, and deduplicates EventUUIDs', () => {
  let bus = createInitialEventBusState();
  const order: string[] = [];

  const eLow: BusEvent = {
    eventUUID: createDeterministicEventUUID({ originTick: 1, type: 'AMBIENT', targetDomain: 'REGION_MANAGER', salt: '1' }),
    originTick: 1,
    causationId: null,
    priority: 'P3_AMBIENT',
    type: 'AMBIENT',
    targetDomain: 'REGION_MANAGER',
    payload: {},
    subPass: 0,
  };
  const eCrit: BusEvent = {
    eventUUID: createDeterministicEventUUID({ originTick: 1, type: 'WAKEUP', targetDomain: 'SIMULATION_CORE', salt: '1' }),
    originTick: 1,
    causationId: null,
    priority: 'P0_CRITICAL',
    type: 'WAKEUP',
    targetDomain: 'SIMULATION_CORE',
    payload: {},
    subPass: 0,
  };

  // Emit duplicate eCrit plus deep 4-hop cascade
  const res1 = PriorityEventBus.processTick({
    busState: bus,
    incomingEvents: [eLow, eCrit, eCrit],
    handler: (evt, pass) => {
      order.push(`${pass}:${evt.type}`);
      if (evt.type === 'WAKEUP' || evt.type === 'HOP1' || evt.type === 'HOP2') {
        const nextType = evt.type === 'WAKEUP' ? 'HOP1' : evt.type === 'HOP1' ? 'HOP2' : 'HOP3';
        return [
          {
            eventUUID: createDeterministicEventUUID({ originTick: 1, type: nextType, targetDomain: 'NARRATIVE_DIRECTOR', salt: 'chain' }),
            originTick: 1,
            causationId: evt.eventUUID,
            priority: 'P1_WORLD_CHANGE',
            type: nextType,
            targetDomain: 'NARRATIVE_DIRECTOR',
            payload: {},
            subPass: pass + 1,
          },
        ];
      }
      return [];
    },
  });

  // Pass 1 runs P0 WAKEUP before P3 AMBIENT; duplicate eCrit skipped!
  assert.equal(res1.skippedDuplicateCount, 1);
  assert.equal(res1.subPassesUsed, 3);
  assert.deepEqual(order.slice(0, 4), ['1:WAKEUP', '1:AMBIENT', '2:HOP1', '3:HOP2']);
  // HOP3 spawned during pass 3 exceeds max sub-passes -> deferred to next tick!
  assert.equal(res1.deferredEventsCount, 1);
  assert.equal(res1.busState.deferredQueue[0].type, 'HOP3');

  // Tick 2 drains HOP3 FIRST in Pass 1 before any fresh P0 event
  const tick2Order: string[] = [];
  const res2 = PriorityEventBus.processTick({
    busState: res1.busState,
    incomingEvents: [
      {
        eventUUID: createDeterministicEventUUID({ originTick: 2, type: 'FRESH', targetDomain: 'SIMULATION_CORE', salt: '2' }),
        originTick: 2,
        causationId: null,
        priority: 'P1_WORLD_CHANGE',
        type: 'FRESH',
        targetDomain: 'SIMULATION_CORE',
        payload: {},
        subPass: 0,
      },
    ],
    handler: (evt) => {
      tick2Order.push(evt.type);
    },
  });
  assert.equal(tick2Order[0], 'HOP3');
  assert.equal(res2.deferredEventsCount, 0);
  assert.equal(res2.busState.deferredRecoveryTicks, 1);
});
