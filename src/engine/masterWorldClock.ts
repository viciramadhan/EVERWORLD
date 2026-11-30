import {
  DualWorldLocation,
  MasterClockState,
} from '../model/livingMythosModels';
import {
  ASTRAL_DRIFT_DELTAS,
  applyAstralDriftDelta,
  canPurifyInNeutralZone,
  canUseConsciousTransfer,
  getAstralRiskTier,
} from './livingMythosMath';
import { worldTimeFromTotalMinutes } from './LifeSimulationKernel';
import { WorldTimeState } from '../model/worldModels';

export const FIXED_TICK_HZ = 20;
export const REAL_PHYSICS_DELTA_SEC = 0.05; // 1 / 20 Hz
export const EARTH_SECONDS_PER_FIXED_TICK = 3.0; // 1 real sec (20 ticks) = 60 Earth sec = 1 Earth min
export const EVERWORLD_SECONDS_PER_FIXED_TICK = 9.0; // 1 real sec (20 ticks) = 180 EW sec = 3 EW min
export const TICKS_PER_EW_HOUR = 400; // 400 * 9s = 3600s = 60 EW min
export const TICKS_PER_EW_DAY = 9600; // 9600 * 9s = 86400s = 1440 EW min = 1 EW day
export const TICKS_100_EW_DAYS = 960_000;
export const FREEZE_SLOWDOWN_END_SEC = 0.5;
export const FREEZE_TOTAL_REAL_SEC = 15.0;

export interface ClockAdvanceResult {
  clock: MasterClockState;
  fixedTicksExecuted: number;
  earthDeltaSec: number;
  everworldDeltaSec: number;
  everworldDeltaMinutes: number;
  hourlyMacroTicks: number;
  dailyMacroTicks: number;
  watchdogTriggered: boolean;
  worldTime: WorldTimeState;
}

export class InvalidWorldClockError extends Error {
  constructor(message: string) {
    super(`MasterWorldClock error: ${message}`);
    this.name = 'InvalidWorldClockError';
  }
}

export function assertValidClockState(clock: MasterClockState): void {
  const numericFields: Array<[keyof MasterClockState, number]> = [
    ['fixedTickCount', clock.fixedTickCount],
    ['earthSimulationSeconds', clock.earthSimulationSeconds],
    ['everworldSimulationSeconds', clock.everworldSimulationSeconds],
    ['realSecondsElapsed', clock.realSecondsElapsed],
    ['timeScale', clock.timeScale],
    ['freezeRealTimerSec', clock.freezeRealTimerSec],
    ['astralDrift', clock.astralDrift],
  ];
  for (const [field, val] of numericFields) {
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      throw new InvalidWorldClockError(`Field '${field}' is non-finite (${String(val)}).`);
    }
    if (val < 0) {
      throw new InvalidWorldClockError(`Field '${field}' must not be negative (${val}).`);
    }
  }
  if (!Number.isInteger(clock.fixedTickCount)) {
    throw new InvalidWorldClockError(
      `Field 'fixedTickCount' must be an integer (${clock.fixedTickCount}).`
    );
  }
}

export function ewMinutesToFixedTicks(ewMinutes: number): number {
  if (typeof ewMinutes !== 'number' || !Number.isFinite(ewMinutes) || ewMinutes < 0) {
    throw new InvalidWorldClockError(`Invalid Everworld minutes duration (${ewMinutes}).`);
  }
  return Math.round((ewMinutes * 60) / EVERWORLD_SECONDS_PER_FIXED_TICK);
}

export function createInitialMasterClockState(initialTotalEwMinutes = 480): MasterClockState {
  if (
    typeof initialTotalEwMinutes !== 'number' ||
    !Number.isFinite(initialTotalEwMinutes) ||
    initialTotalEwMinutes < 0
  ) {
    throw new InvalidWorldClockError(
      `Invalid initial Everworld minutes (${initialTotalEwMinutes}).`
    );
  }
  return {
    fixedTickCount: 0,
    earthSimulationSeconds: 0,
    everworldSimulationSeconds: initialTotalEwMinutes * 60,
    realSecondsElapsed: 0,
    timeScale: 1.0,
    freezePhase: 'NONE',
    freezeRealTimerSec: 0,
    isPaused: false,
    lastHourlyMacroTick: 0,
    lastDailyMacroTick: 0,
    lastWatchdogDay: 0,
    activeLocation: 'EVERWORLD',
    astralDrift: 12,
    astralRiskTier: getAstralRiskTier(12),
    lastPurificationDay: -999,
    forcedTransferDelayMinutes: 0,
    emergencyWakeUpCount: 0,
  };
}

export const MasterWorldClock = {
  assertValidClockState,

  getEverworldTimeState(clock: MasterClockState): WorldTimeState {
    assertValidClockState(clock);
    const totalMinutes = clock.everworldSimulationSeconds / 60;
    return worldTimeFromTotalMinutes(totalMinutes);
  },

  /**
   * Advances simulation by N fixed ticks (20 Hz).
   * Respects Pause and Tactical Freeze (TimeScale = 0.0 drops ticks cleanly with zero catch-up backlog).
   */
  stepFixedTicks(
    clock: MasterClockState,
    tickCount = 1,
    options?: { ignoreFreezeAndPause?: boolean }
  ): ClockAdvanceResult {
    assertValidClockState(clock);
    if (typeof tickCount !== 'number' || !Number.isFinite(tickCount) || tickCount < 0) {
      throw new InvalidWorldClockError(`Invalid tickCount (${String(tickCount)}).`);
    }
    const ticks = Math.floor(tickCount);
    if (!options?.ignoreFreezeAndPause && (clock.isPaused || clock.freezePhase === 'FROZEN')) {
      return {
        clock,
        fixedTicksExecuted: 0,
        earthDeltaSec: 0,
        everworldDeltaSec: 0,
        everworldDeltaMinutes: 0,
        hourlyMacroTicks: 0,
        dailyMacroTicks: 0,
        watchdogTriggered: false,
        worldTime: this.getEverworldTimeState(clock),
      };
    }
    if (ticks === 0) {
      return {
        clock,
        fixedTicksExecuted: 0,
        earthDeltaSec: 0,
        everworldDeltaSec: 0,
        everworldDeltaMinutes: 0,
        hourlyMacroTicks: 0,
        dailyMacroTicks: 0,
        watchdogTriggered: false,
        worldTime: this.getEverworldTimeState(clock),
      };
    }

    const scale = options?.ignoreFreezeAndPause
      ? 1.0
      : clock.freezePhase === 'SLOWDOWN'
        ? 0.05
        : Math.max(0, clock.timeScale);
    const prevTick = clock.fixedTickCount;
    const nextTick = prevTick + ticks;
    const earthDelta = ticks * EARTH_SECONDS_PER_FIXED_TICK * scale;
    const ewDelta = ticks * EVERWORLD_SECONDS_PER_FIXED_TICK * scale;

    if (!Number.isFinite(earthDelta) || !Number.isFinite(ewDelta) || !Number.isSafeInteger(nextTick)) {
      throw new InvalidWorldClockError(
        `Tick advancement overflow for tickCount=${ticks} at fixedTickCount=${prevTick}.`
      );
    }

    const nextEarthSec = clock.earthSimulationSeconds + earthDelta;
    const nextEwSec = clock.everworldSimulationSeconds + ewDelta;
    if (nextEwSec < clock.everworldSimulationSeconds || nextEarthSec < clock.earthSimulationSeconds) {
      throw new InvalidWorldClockError('Clock simulation seconds attempted to move backward.');
    }

    const prevHourBucket = Math.floor(clock.everworldSimulationSeconds / 3600);
    const nextHourBucket = Math.floor(nextEwSec / 3600);
    const hourlyMacroTicks = Math.max(0, nextHourBucket - prevHourBucket);

    const prevDayBucket = Math.floor(clock.everworldSimulationSeconds / 86400);
    const nextDayBucket = Math.floor(nextEwSec / 86400);
    const dailyMacroTicks = Math.max(0, nextDayBucket - prevDayBucket);

    const worldTime = worldTimeFromTotalMinutes(nextEwSec / 60);
    const totalEwDay = Math.floor(nextEwSec / 86400) + 1;
    const watchdogTriggered = dailyMacroTicks > 0 && totalEwDay > clock.lastWatchdogDay;

    const nextClock: MasterClockState = {
      ...clock,
      fixedTickCount: nextTick,
      earthSimulationSeconds: nextEarthSec,
      everworldSimulationSeconds: nextEwSec,
      realSecondsElapsed: clock.realSecondsElapsed + ticks * REAL_PHYSICS_DELTA_SEC,
      lastHourlyMacroTick: hourlyMacroTicks > 0 ? nextTick : clock.lastHourlyMacroTick,
      lastDailyMacroTick: dailyMacroTicks > 0 ? nextTick : clock.lastDailyMacroTick,
      lastWatchdogDay: watchdogTriggered ? totalEwDay : clock.lastWatchdogDay,
    };

    return {
      clock: nextClock,
      fixedTicksExecuted: ticks,
      earthDeltaSec: earthDelta,
      everworldDeltaSec: ewDelta,
      everworldDeltaMinutes: ewDelta / 60,
      hourlyMacroTicks,
      dailyMacroTicks,
      watchdogTriggered,
      worldTime,
    };
  },

  /**
   * Advances real-time Tactical Freeze countdown (0.0-0.5s: 0.05x -> 0.5-15.0s: 0.0x -> 15.0s+: 1.0x)
   * without generating simulation backlog jump on exit.
   */
  advanceRealTimeFreeze(clock: MasterClockState, realDtSec: number): MasterClockState {
    assertValidClockState(clock);
    if (typeof realDtSec !== 'number' || !Number.isFinite(realDtSec) || realDtSec < 0) {
      throw new InvalidWorldClockError(`Invalid realDtSec (${String(realDtSec)}).`);
    }
    if (clock.freezePhase === 'NONE') return clock;
    const nextTimer = clock.freezeRealTimerSec + realDtSec;
    if (nextTimer < FREEZE_SLOWDOWN_END_SEC) {
      return {
        ...clock,
        freezePhase: 'SLOWDOWN',
        timeScale: 0.05,
        freezeRealTimerSec: nextTimer,
      };
    }
    if (nextTimer < FREEZE_TOTAL_REAL_SEC) {
      return {
        ...clock,
        freezePhase: 'FROZEN',
        timeScale: 0.0,
        freezeRealTimerSec: nextTimer,
      };
    }
    return {
      ...clock,
      freezePhase: 'NONE',
      timeScale: 1.0,
      freezeRealTimerSec: 0,
    };
  },

  triggerEmergencyWakeUp(clock: MasterClockState): MasterClockState {
    const nextDrift = applyAstralDriftDelta(clock.astralDrift, ASTRAL_DRIFT_DELTAS.FORCED_TRANSFER);
    const riskTier = getAstralRiskTier(nextDrift);
    return {
      ...clock,
      activeLocation: riskTier === 'STRANDED' ? 'STRANDED' : 'EARTH',
      astralDrift: nextDrift,
      astralRiskTier: riskTier,
      freezePhase: 'SLOWDOWN',
      timeScale: 0.05,
      freezeRealTimerSec: 0,
      emergencyWakeUpCount: clock.emergencyWakeUpCount + 1,
    };
  },

  initiateConsciousnessTransfer(
    clock: MasterClockState,
    target: Exclude<DualWorldLocation, 'STRANDED'>
  ): { ok: boolean; clock: MasterClockState; reason?: string } {
    if (clock.freezePhase !== 'NONE') {
      return {
        ok: false,
        clock,
        reason: 'Tactical Freeze Bumi sedang aktif — selesaikan kendali tubuh Bumi dahulu.',
      };
    }
    if (clock.astralRiskTier === 'STRANDED' || clock.astralDrift >= 100) {
      return {
        ok: false,
        clock: { ...clock, activeLocation: 'STRANDED', astralRiskTier: 'STRANDED' },
        reason: 'Stranded Mode aktif (AstralDrift 100): hubungan kesadaran kritis.',
      };
    }
    if (!canUseConsciousTransfer(clock.astralDrift)) {
      return {
        ok: false,
        clock,
        reason: 'AstralDrift kritis (>= 80): transfer sadar terkunci hingga pemurnian/tidur di Bumi.',
      };
    }
    return {
      ok: true,
      clock: {
        ...clock,
        activeLocation: target,
      },
    };
  },

  performEarthNaturalSleep(clock: MasterClockState, hoursSlept = 8): MasterClockState {
    assertValidClockState(clock);
    if (typeof hoursSlept !== 'number' || !Number.isFinite(hoursSlept) || hoursSlept < 0) {
      throw new InvalidWorldClockError(`Invalid hoursSlept (${String(hoursSlept)}).`);
    }
    const nextDrift = applyAstralDriftDelta(
      clock.astralDrift,
      ASTRAL_DRIFT_DELTAS.EARTH_NATURAL_SLEEP
    );
    const tier = getAstralRiskTier(nextDrift);
    // Earth sleep advances Earth clock naturally while maintaining 1:3 sync in EW when non-frozen
    const earthSec = hoursSlept * 3600;
    const ewTicksEquivalent = Math.round(earthSec / EARTH_SECONDS_PER_FIXED_TICK);
    const stepped = this.stepFixedTicks(
      {
        ...clock,
        activeLocation: 'EARTH',
        astralDrift: nextDrift,
        astralRiskTier: tier,
      },
      ewTicksEquivalent,
      { ignoreFreezeAndPause: true }
    );
    return stepped.clock;
  },

  performNeutralZonePurification(
    clock: MasterClockState,
    currentEwDay: number
  ): { ok: boolean; clock: MasterClockState; reason?: string } {
    assertValidClockState(clock);
    if (!canPurifyInNeutralZone(currentEwDay, clock.lastPurificationDay)) {
      const remaining = 3 - (currentEwDay - clock.lastPurificationDay);
      return {
        ok: false,
        clock,
        reason: `Pemurnian Zona Netral sedang cooldown (${Math.max(1, remaining)} hari lagi).`,
      };
    }
    const nextDrift = applyAstralDriftDelta(
      clock.astralDrift,
      ASTRAL_DRIFT_DELTAS.NEUTRAL_ZONE_PURIFICATION
    );
    return {
      ok: true,
      clock: {
        ...clock,
        activeLocation: 'NEUTRAL_ZONE',
        astralDrift: nextDrift,
        astralRiskTier: getAstralRiskTier(nextDrift),
        lastPurificationDay: currentEwDay,
      },
    };
  },

  applyAstralDrift(clock: MasterClockState, delta: number): MasterClockState {
    assertValidClockState(clock);
    if (typeof delta !== 'number' || !Number.isFinite(delta)) {
      throw new InvalidWorldClockError(`Invalid astralDrift delta (${String(delta)}).`);
    }
    const nextDrift = applyAstralDriftDelta(clock.astralDrift, delta);
    const riskTier = getAstralRiskTier(nextDrift);
    return {
      ...clock,
      astralDrift: nextDrift,
      astralRiskTier: riskTier,
      activeLocation: riskTier === 'STRANDED' ? 'STRANDED' : clock.activeLocation,
    };
  },
};
