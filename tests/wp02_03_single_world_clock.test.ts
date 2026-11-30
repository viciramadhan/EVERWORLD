import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveRepository } from '../src/data/saveRepository';
import { LifeSimulationKernel, toTotalGameMinutes } from '../src/engine/LifeSimulationKernel';
import { LivingMythosOrchestrator } from '../src/engine/livingMythosOrchestrator';
import { ASTRAL_DRIFT_DELTAS } from '../src/engine/livingMythosMath';
import {
  EARTH_SECONDS_PER_FIXED_TICK,
  EVERWORLD_SECONDS_PER_FIXED_TICK,
  InvalidWorldClockError,
  MasterWorldClock,
  TICKS_100_EW_DAYS,
  TICKS_PER_EW_DAY,
  TICKS_PER_EW_HOUR,
  createInitialMasterClockState,
} from '../src/engine/masterWorldClock';
import { WorldSimulationFactory } from '../src/engine/worldSimulationFactory';

function installMockLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return store;
}

test('TEST 1 — Clock Ratio: 20 ticks = +60s Earth / +180s EW & 960,000 ticks = 100 EW days', () => {
  const clock0 = createInitialMasterClockState(480);

  const step20 = MasterWorldClock.stepFixedTicks(clock0, 20);
  assert.equal(step20.fixedTicksExecuted, 20);
  assert.equal(step20.earthDeltaSec, 60);
  assert.equal(step20.everworldDeltaSec, 180);
  assert.equal(step20.everworldDeltaMinutes, 3);
  assert.equal(step20.clock.earthSimulationSeconds, 60);
  assert.equal(step20.clock.everworldSimulationSeconds, 480 * 60 + 180);

  // World starts at 480 min (08:00), after +3 EW min -> 483 min
  assert.equal(step20.worldTime.minuteOfDay, 483);

  // 1 EW hour = 400 ticks = 3600s EW = 1200s Earth
  const stepHour = MasterWorldClock.stepFixedTicks(clock0, TICKS_PER_EW_HOUR);
  assert.equal(stepHour.earthDeltaSec, 1200);
  assert.equal(stepHour.everworldDeltaSec, 3600);
  assert.equal(stepHour.hourlyMacroTicks, 1);

  // 100 EW days = 144,000 EW min = 48,000 Earth min = 960,000 fixed ticks
  const step100d = MasterWorldClock.stepFixedTicks(clock0, TICKS_100_EW_DAYS);
  assert.equal(step100d.clock.fixedTickCount, 960_000);
  assert.equal(step100d.clock.earthSimulationSeconds, 48_000 * 60);
  assert.equal(step100d.clock.everworldSimulationSeconds - clock0.everworldSimulationSeconds, 144_000 * 60);
  assert.equal(step100d.dailyMacroTicks, 100);
});

test('TEST 2 — No Double Advancement between scheduler fixed ticks, LifeSimulationKernel & offline catch-up', () => {
  let world = WorldSimulationFactory.createNewWorld();
  const initialTotalMin = toTotalGameMinutes(world.time);
  assert.equal(world.livingMythos!.clock.everworldSimulationSeconds, initialTotalMin * 60);

  // Step 400 fixed ticks via scheduler (1 EW hour)
  const step1 = LivingMythosOrchestrator.stepFixedTicks(world, TICKS_PER_EW_HOUR);
  world = step1.state;
  const authAfterStep1 = world.livingMythos!.clock.everworldSimulationSeconds / 60;
  world = LifeSimulationKernel.step(world, authAfterStep1).state;

  assert.equal(world.livingMythos!.clock.fixedTickCount, 400);
  assert.equal(toTotalGameMinutes(world.time), initialTotalMin + 60);
  assert.equal(world.lifeSim!.lastSimulatedGameMinutes, initialTotalMin + 60);

  // Run 2h offline catchup -> must reach exact +3h total (not double-counted)
  const catchup = SaveRepository.runBoundedOfflineCatchup(world, 2);
  world = catchup.state;

  assert.equal(world.livingMythos!.clock.fixedTickCount, 400 + 2 * TICKS_PER_EW_HOUR);
  assert.equal(world.livingMythos!.clock.earthSimulationSeconds, 3 * 1200);
  assert.equal(toTotalGameMinutes(world.time), initialTotalMin + 180);
  assert.equal(world.lifeSim!.lastSimulatedGameMinutes, initialTotalMin + 180);
});

test('TEST 3 — No Time Rollback after 6h Rest and return to normal scheduler', () => {
  let world = WorldSimulationFactory.createNewWorld();

  // Advance normal scheduler by 200 ticks (+30 EW min)
  const preRest = LivingMythosOrchestrator.stepFixedTicks(world, 200);
  world = preRest.state;
  const beforeRestSec = world.livingMythos!.clock.everworldSimulationSeconds;
  const beforeRestMin = toTotalGameMinutes(world.time);

  // Perform 6h Rest through single authoritative time advancement API
  const restRes = LivingMythosOrchestrator.advanceWorldTime(world, {
    gameHours: 6,
    bypassPause: true,
    ignoreFreeze: true,
    replenishMinerals: true,
  });
  world = restRes.state;

  const afterRestSec = world.livingMythos!.clock.everworldSimulationSeconds;
  const afterRestMin = toTotalGameMinutes(world.time);
  assert.equal(afterRestSec, beforeRestSec + 6 * 3600);
  assert.equal(afterRestMin, beforeRestMin + 360);
  assert.equal(world.lifeSim!.lastSimulatedGameMinutes, afterRestMin);

  // Return to normal scheduler (20 ticks = +3 EW min = +180 EW sec) -> ZERO rollback!
  const postRest = LivingMythosOrchestrator.stepFixedTicks(world, 20);
  world = postRest.state;
  assert.equal(world.livingMythos!.clock.everworldSimulationSeconds, afterRestSec + 180);
  assert.equal(toTotalGameMinutes(world.time), afterRestMin + 3);
  assert.ok(world.livingMythos!.clock.everworldSimulationSeconds > afterRestSec);
});

test('TEST 4 — Offline Catch-up Consistency between MasterWorldClock, state.time & LifeSimulationKernel', () => {
  const world0 = WorldSimulationFactory.createNewWorld();
  const baseMin = toTotalGameMinutes(world0.time);

  const catchupRes = SaveRepository.runBoundedOfflineCatchup(world0, 10);
  const afterCatchup = catchupRes.state;
  const clock = afterCatchup.livingMythos!.clock;
  const clockTime = MasterWorldClock.getEverworldTimeState(clock);

  assert.equal(catchupRes.summary.simulatedGameHours, 10);
  assert.equal(clock.fixedTickCount, 10 * TICKS_PER_EW_HOUR);
  assert.equal(clock.earthSimulationSeconds, 10 * 1200);
  assert.equal(clock.everworldSimulationSeconds, baseMin * 60 + 10 * 3600);
  assert.equal(afterCatchup.time.year, clockTime.year);
  assert.equal(afterCatchup.time.day, clockTime.day);
  assert.equal(afterCatchup.time.minuteOfDay, clockTime.minuteOfDay);
  assert.equal(afterCatchup.lifeSim!.lastSimulatedGameMinutes, baseMin + 600);

  // Subsequent fixed-tick scheduler continues seamlessly with zero double advancement
  const resumed = LivingMythosOrchestrator.stepFixedTicks(afterCatchup, 20);
  assert.equal(resumed.state.livingMythos!.clock.fixedTickCount, 10 * TICKS_PER_EW_HOUR + 20);
  assert.equal(toTotalGameMinutes(resumed.state.time), baseMin + 603);
});

test('TEST 5 — Save/Load Consistency preserves Earth & EW clocks and resumes without drift', () => {
  installMockLocalStorage();
  const world0 = WorldSimulationFactory.createNewWorld();

  // Advance by 123 fixed ticks via scheduler + 4h skip
  let cur = LivingMythosOrchestrator.stepFixedTicks(world0, 123).state;
  cur = LivingMythosOrchestrator.advanceWorldTime(cur, {
    gameHours: 4,
    bypassPause: true,
    ignoreFreeze: true,
  }).state;

  const expectedTicks = cur.livingMythos!.clock.fixedTickCount;
  const expectedEarthSec = cur.livingMythos!.clock.earthSimulationSeconds;
  const expectedEwSec = cur.livingMythos!.clock.everworldSimulationSeconds;
  const expectedTotalMin = toTotalGameMinutes(cur.time);

  // Mock Date.now so load occurs immediately (<30s real time -> 0 offline catchup hours)
  const originalNow = Date.now;
  let fakeNow = 1_770_000_000_000;
  Date.now = () => fakeNow;
  try {
    const writeRes = SaveRepository.saveWorld(cur);
    assert.equal(writeRes.ok, true);

    fakeNow += 5_000; // 5 seconds real time -> 0 offline game hours
    const loadRes = SaveRepository.loadWorldWithStatus();
    assert.equal(loadRes.ok, true);
    if (!loadRes.ok) return;

    assert.equal(loadRes.summary, null);
    assert.equal(loadRes.state.livingMythos!.clock.fixedTickCount, expectedTicks);
    assert.equal(loadRes.state.livingMythos!.clock.earthSimulationSeconds, expectedEarthSec);
    assert.equal(loadRes.state.livingMythos!.clock.everworldSimulationSeconds, expectedEwSec);
    assert.equal(toTotalGameMinutes(loadRes.state.time), expectedTotalMin);
    assert.equal(loadRes.state.lifeSim!.lastSimulatedGameMinutes, expectedTotalMin);

    // Extra ticks after load stay exact
    const afterLoadStep = LivingMythosOrchestrator.stepFixedTicks(loadRes.state, 20);
    assert.equal(afterLoadStep.state.livingMythos!.clock.fixedTickCount, expectedTicks + 20);
    assert.equal(afterLoadStep.state.livingMythos!.clock.earthSimulationSeconds, expectedEarthSec + 60);
    assert.equal(afterLoadStep.state.livingMythos!.clock.everworldSimulationSeconds, expectedEwSec + 180);
  } finally {
    Date.now = originalNow;
  }
});

test('TEST 6 — Time Skip (12h/24h & Earth Natural Sleep) advances clock & subsystems cleanly', () => {
  let world = WorldSimulationFactory.createNewWorld();
  const initialDay = world.time.day;
  const initialLifeTicks = world.lifeSim!.tickCount;
  const initialFood = world.economy.foodSupply;

  // 24h Time Skip (1 full EW day = 9,600 fixed ticks)
  const skip24 = LivingMythosOrchestrator.advanceWorldTime(world, {
    gameHours: 24,
    bypassPause: true,
    ignoreFreeze: true,
    replenishMinerals: true,
  });
  world = skip24.state;

  assert.equal(skip24.fixedTicksExecuted, TICKS_PER_EW_DAY);
  assert.equal(skip24.dailyMacroTicks, 1);
  assert.equal(world.time.day, initialDay + 1);
  assert.ok(world.lifeSim!.tickCount > initialLifeTicks);
  assert.ok(world.economy.foodSupply >= initialFood);

  // Earth Natural Sleep (8 Earth hours = 24 EW hours, -5 AstralDrift, location=EARTH)
  const driftBefore = world.livingMythos!.clock.astralDrift;
  const sleepRes = LivingMythosOrchestrator.advanceWorldTime(world, {
    gameHours: 24,
    locationOverride: 'EARTH',
    driftDelta: ASTRAL_DRIFT_DELTAS.EARTH_NATURAL_SLEEP,
    bypassPause: true,
    ignoreFreeze: true,
  });
  world = sleepRes.state;

  assert.equal(sleepRes.fixedTicksExecuted, TICKS_PER_EW_DAY);
  assert.equal(world.time.day, initialDay + 2);
  assert.equal(world.livingMythos!.clock.activeLocation, 'EARTH');
  assert.equal(world.livingMythos!.clock.astralDrift, Math.max(0, driftBefore - 5));
  assert.equal(
    toTotalGameMinutes(world.time),
    world.livingMythos!.clock.everworldSimulationSeconds / 60
  );

  // Returning to normal scheduler does not roll back
  const normalNext = LivingMythosOrchestrator.stepFixedTicks(world, 40);
  assert.equal(
    normalNext.state.livingMythos!.clock.everworldSimulationSeconds,
    world.livingMythos!.clock.everworldSimulationSeconds + 40 * EVERWORLD_SECONDS_PER_FIXED_TICK
  );
});

test('TEST 7 — Repeated Advancement & strict error checking (zero drift, zero NaN/negative masking)', () => {
  let world = WorldSimulationFactory.createNewWorld();
  const baseEwSec = world.livingMythos!.clock.everworldSimulationSeconds;

  const batchSizes = [1, 5, 20, 40, 100, 15, 7, 33, 400, 12];
  let expectedTotalTicks = 0;

  for (let round = 0; round < 5; round++) {
    for (const batch of batchSizes) {
      const prevSec = world.livingMythos!.clock.everworldSimulationSeconds;
      const stepRes = LivingMythosOrchestrator.stepFixedTicks(world, batch);
      world = stepRes.state;
      expectedTotalTicks += batch;

      const curClock = world.livingMythos!.clock;
      assert.ok(Number.isFinite(curClock.earthSimulationSeconds));
      assert.ok(Number.isFinite(curClock.everworldSimulationSeconds));
      assert.ok(curClock.everworldSimulationSeconds > prevSec);
      assert.equal(curClock.fixedTickCount, expectedTotalTicks);
      assert.equal(
        curClock.earthSimulationSeconds,
        expectedTotalTicks * EARTH_SECONDS_PER_FIXED_TICK
      );
      assert.equal(
        curClock.everworldSimulationSeconds,
        baseEwSec + expectedTotalTicks * EVERWORLD_SECONDS_PER_FIXED_TICK
      );
      const authTime = MasterWorldClock.getEverworldTimeState(curClock);
      assert.equal(toTotalGameMinutes(world.time), toTotalGameMinutes(authTime));
    }
  }

  // Must throw explicit InvalidWorldClockError instead of silently masking NaN or negative durations
  assert.throws(
    () => MasterWorldClock.stepFixedTicks(world.livingMythos!.clock, -10),
    (err) => err instanceof InvalidWorldClockError
  );
  assert.throws(
    () => MasterWorldClock.stepFixedTicks(world.livingMythos!.clock, Number.NaN),
    (err) => err instanceof InvalidWorldClockError
  );
  assert.throws(
    () => LivingMythosOrchestrator.advanceWorldTime(world, { gameHours: -2 }),
    (err) => err instanceof InvalidWorldClockError
  );
  assert.throws(
    () => SaveRepository.runBoundedOfflineCatchup(world, Number.POSITIVE_INFINITY),
    (err) => err instanceof InvalidWorldClockError
  );
});
