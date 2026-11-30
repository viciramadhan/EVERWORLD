import { ChronicleCategory } from '../model/blueprintModels';
import { EcosystemCell } from '../model/lifeModels';
import { DualWorldLocation, LivingMythosState } from '../model/livingMythosModels';
import {
  Building,
  EverworldUiState,
  NpcEntity,
  OfflineSimulationSummary,
  ResourceNodeType,
  SEASON_DISPLAY,
  SettlementRegion,
  WeatherType,
  WorldTimeState,
} from '../model/worldModels';
import { AiWorldArchitectEngine } from './aiWorldArchitectEngine';
import { CentralWorldState } from './centralWorldState';
import {
  CompanionMatrixEngine,
  createInitialCompanions,
  createInitialPlayerSkills,
} from './companionMatrixEngine';
import { EntityLodManager } from './entityLodManager';
import {
  LifeSimulationKernel,
  toTotalGameMinutes,
  worldTimeFromTotalMinutes,
} from './LifeSimulationKernel';
import {
  InvalidWorldClockError,
  MasterWorldClock,
  TICKS_PER_EW_HOUR,
  assertValidClockState,
  createInitialMasterClockState,
  ewMinutesToFixedTicks,
} from './masterWorldClock';
import {
  NarrativeDirector,
  createInitialNarrativeState,
} from './narrativeDirector';
import { NpcLifeSimulator } from './npcLifeSimulator';
import { ObjectRepairEngine } from './objectRepairEngine';
import {
  PriorityEventBus,
  createDeterministicEventUUID,
  createInitialEventBusState,
} from './priorityEventBus';
import { SeededRandom, hashString } from './prng';
import { RegionStateManager } from './regionStateManager';
import { TechAndPoliticsEngine } from './techAndPoliticsEngine';
import { WatchdogValidator } from './watchdogValidator';

export interface OrchestratorStepResult {
  state: EverworldUiState;
  fixedTicksExecuted: number;
  dailyMacroTicks: number;
  watchdogTriggered: boolean;
  notifications: string[];
}

export interface AdvanceWorldTimeOptions {
  /** Desired Everworld hours to advance (e.g. 6 for rest, 12/24 for skip). */
  gameHours?: number;
  /** Alternatively specify exact fixed 20Hz ticks (e.g. 20 ticks = 3 EW min). */
  fixedTicks?: number;
  /** Optional upper bound on simulated hours (e.g. 24h for offline catch-up). */
  maxHours?: number;
  /** Optional explicit max tick cap for bounded batch processing (returns truncatedTicks). */
  maxTicksPerRun?: number;
  /** If true, steps even when pause menu UI is open or for explicit skip/rest/offline catchup actions. */
  bypassPause?: boolean;
  /** If true, ignores Tactical Freeze (e.g. Earth natural sleep wakes & progresses synced time). */
  ignoreFreeze?: boolean;
  /** Optional dual-world location update applied alongside time progression. */
  locationOverride?: Exclude<DualWorldLocation, 'STRANDED'>;
  /** Optional AstralDrift delta applied alongside time progression. */
  driftDelta?: number;
  /** Refresh depleted non-plant mineral/crystal nodes after multi-hour progression. */
  replenishMinerals?: boolean;
}

export interface AdvanceWorldTimeResult {
  state: EverworldUiState;
  fixedTicksExecuted: number;
  requestedHours: number;
  simulatedHours: number;
  truncatedHours: number;
  truncatedTicks: number;
  dailyMacroTicks: number;
  summary: OfflineSimulationSummary;
  notifications: string[];
}

const MAX_SAFE_TIME_SKIP_HOURS = 720; // Safety bound (6 EW years) to guard against accidental runaway loops

function assertValidWorldTime(time: WorldTimeState): void {
  if (
    !time ||
    typeof time.year !== 'number' ||
    !Number.isFinite(time.year) ||
    time.year < 1 ||
    typeof time.day !== 'number' ||
    !Number.isFinite(time.day) ||
    time.day < 1 ||
    typeof time.minuteOfDay !== 'number' ||
    !Number.isFinite(time.minuteOfDay) ||
    time.minuteOfDay < 0
  ) {
    throw new InvalidWorldClockError(
      `Invalid WorldTimeState: year=${time?.year}, day=${time?.day}, minuteOfDay=${time?.minuteOfDay}.`
    );
  }
}

export const LivingMythosOrchestrator = {
  createInitialState(params: {
    time: WorldTimeState;
    regions: SettlementRegion[];
    buildings: Building[];
    npcs: NpcEntity[];
    cells: EcosystemCell[];
    seed?: number;
  }): LivingMythosState {
    const { time, regions, buildings, npcs, cells, seed = 2026 } = params;
    assertValidWorldTime(time);
    const totalEwMinutes = toTotalGameMinutes(time);
    return {
      clock: createInitialMasterClockState(totalEwMinutes),
      regions: RegionStateManager.createInitialMythosRegions({
        settlementRegions: regions,
        buildings,
        npcs,
        cells,
      }),
      factionStrategyMemory: RegionStateManager.createInitialFactionStrategy(),
      companions: createInitialCompanions(time.day),
      protagonistHarmonicIndex: 62,
      playerSkills: createInitialPlayerSkills(),
      narrative: createInitialNarrativeState(),
      eventBus: createInitialEventBusState(),
      deadNpcRegistry: [],
      extinctSpeciesByRegion: {},
      watchdogReport: {
        lastRunDay: time.day,
        anomaliesFixed: 0,
        lastNotes: [],
      },
      prngState: (seed >>> 0) || 202601,
    };
  },

  ensureLivingMythosState(state: EverworldUiState): EverworldUiState {
    if (state.livingMythos) {
      assertValidClockState(state.livingMythos.clock);
      const authoritativeTime = MasterWorldClock.getEverworldTimeState(state.livingMythos.clock);
      const clockMatches =
        state.time.year === authoritativeTime.year &&
        state.time.day === authoritativeTime.day &&
        Math.abs(state.time.minuteOfDay - authoritativeTime.minuteOfDay) < 1e-6 &&
        state.time.season === authoritativeTime.season;
      return clockMatches ? state : { ...state, time: authoritativeTime };
    }
    assertValidWorldTime(state.time);
    const cells = state.lifeSim?.cells ?? [];
    const livingMythos = this.createInitialState({
      time: state.time,
      regions: state.regions,
      buildings: state.buildings,
      npcs: state.npcs,
      cells,
      seed: hashString(state.worldConfig.worldName) + 2026,
    });
    const deadIds = (state.lifeSim?.cemetery.deceasedRecords ?? []).map((r) => r.id);
    const authoritativeTime = MasterWorldClock.getEverworldTimeState(livingMythos.clock);
    return {
      ...state,
      time: authoritativeTime,
      livingMythos: {
        ...livingMythos,
        deadNpcRegistry: deadIds,
      },
    };
  },

  /**
   * Executes N fixed simulation ticks (20 Hz) through MasterWorldClock & Single-Writer domains.
   * Respects Pause and Tactical Freeze (0.0x freeze stops clock, AI, weather & bus cleanly with 0 jump).
   */
  stepFixedTicks(
    rawState: EverworldUiState,
    tickCount = 1,
    options?: { ignoreFreezeAndPause?: boolean }
  ): OrchestratorStepResult {
    let cur = this.ensureLivingMythosState(rawState);
    let mythos = cur.livingMythos!;
    const notifications: string[] = [];

    const clockRes = MasterWorldClock.stepFixedTicks(
      options?.ignoreFreezeAndPause
        ? mythos.clock
        : { ...mythos.clock, isPaused: cur.isPaused || mythos.clock.isPaused },
      tickCount,
      { ignoreFreezeAndPause: options?.ignoreFreezeAndPause }
    );

    if (clockRes.fixedTicksExecuted === 0) {
      return {
        state: cur,
        fixedTicksExecuted: 0,
        dailyMacroTicks: 0,
        watchdogTriggered: false,
        notifications,
      };
    }

    const rng = new SeededRandom(
      (mythos.prngState + Math.imul(clockRes.clock.fixedTickCount, 48271)) >>> 0
    );

    // Sync dead NPCs recorded by HumanLifeEngine / cemetery
    const cemeteryDead = (cur.lifeSim?.cemetery.deceasedRecords ?? []).map((r) => r.id);
    const deadSet = new Set<string>([...mythos.deadNpcRegistry, ...cemeteryDead]);
    for (const n of cur.npcs) {
      if ((n.health ?? 100) <= 0 || n.detailedLifeStage === 'DECEASED') {
        deadSet.add(n.id);
      }
    }

    // Reconcile 2-Tier LOD (<=150m Active vs >150m Macro) & entity caps (150 NPC / 300 Fauna)
    const lodRes = EntityLodManager.reconcileEntityLod({
      playerX: cur.player.x,
      playerZ: cur.player.z,
      npcs: cur.npcs,
      wildlife: cur.wildlife,
      regions: mythos.regions,
      deadNpcRegistry: Array.from(deadSet),
      extinctSpeciesByRegion: mythos.extinctSpeciesByRegion,
      rng,
    });

    cur = CentralWorldState.commitDomainPatch(cur, 'ENTITY_MANAGER', {
      npcs: lodRes.npcs,
      wildlife: lodRes.wildlife,
      livingMythos: {
        ...mythos,
        clock: clockRes.clock,
        regions: lodRes.regions,
        deadNpcRegistry: Array.from(deadSet),
      },
    });
    mythos = cur.livingMythos!;

    // Process daily macro cycles cleanly if days rolled over
    const daysToProcess = Math.max(0, clockRes.dailyMacroTicks);
    const curTime = clockRes.worldTime;

    for (let d = 0; d < daysToProcess; d++) {
      const regRes = RegionStateManager.stepRegionsDaily({
        regions: mythos.regions,
        strategy: mythos.factionStrategyMemory,
        buildings: cur.buildings,
        cells: cur.lifeSim?.cells ?? [],
        rng,
      });
      notifications.push(...regRes.events);

      const macroEco = EntityLodManager.stepMacroEcologyDaily({
        regions: regRes.regions,
        busState: mythos.eventBus,
        extinctSpeciesByRegion: mythos.extinctSpeciesByRegion,
        originTick: clockRes.clock.fixedTickCount,
        rng,
      });

      const compRes = CompanionMatrixEngine.stepCompanionsDaily({
        companions: mythos.companions,
        regions: macroEco.regions,
        daysElapsed: 1,
      });
      if (compRes.taraRelocatedTo) {
        notifications.push(`Tara dipindahkan secara dinamis menuju ${compRes.taraRelocatedTo}.`);
      }

      const nextMythosForRegion: LivingMythosState = {
        ...mythos,
        regions: macroEco.regions,
        factionStrategyMemory: regRes.strategy,
        eventBus: macroEco.busState,
        extinctSpeciesByRegion: macroEco.extinctSpeciesByRegion,
        companions: compRes.companions,
        narrative: compRes.taraRelocatedTo
          ? {
              ...mythos.narrative,
              taraLocationRegionId: compRes.taraRelocatedTo,
              taraRelocationsCount: mythos.narrative.taraRelocationsCount + 1,
            }
          : mythos.narrative,
      };

      cur = CentralWorldState.commitDomainPatch(cur, 'REGION_MANAGER', {
        livingMythos: nextMythosForRegion,
      });
      mythos = cur.livingMythos!;
    }

    // Step NarrativeDirector (5-Act triggers, Ritual Tara exact minute progression, Endings & Legacy Shift)
    const narRes = NarrativeDirector.stepNarrative({
      narrative: mythos.narrative,
      companions: mythos.companions,
      regions: mythos.regions,
      chronicle: cur.chronicle,
      year: curTime.year,
      day: curTime.day,
      ritualElapsedDeltaMinutes: clockRes.everworldDeltaMinutes,
    });
    notifications.push(...narRes.emittedBeatTitles);

    // Emit heartbeat or act beat on EventBus cleanly
    const heartbeatEvents =
      narRes.emittedBeatTitles.length > 0
        ? [
            {
              eventUUID: createDeterministicEventUUID({
                originTick: clockRes.clock.fixedTickCount,
                type: 'NARRATIVE_BEAT',
                targetDomain: 'NARRATIVE_DIRECTOR',
                salt: narRes.emittedBeatTitles.join('|'),
              }),
              originTick: clockRes.clock.fixedTickCount,
              causationId: null,
              priority: 'P1_WORLD_CHANGE' as const,
              type: 'NARRATIVE_BEAT',
              targetDomain: 'NARRATIVE_DIRECTOR' as const,
              payload: { titles: narRes.emittedBeatTitles },
              subPass: 0,
            },
          ]
        : [];
    const busRes = PriorityEventBus.processTick({
      busState: mythos.eventBus,
      incomingEvents: heartbeatEvents,
      handler: () => [],
    });

    const nextPrng = Math.floor(rng.nextFloat() * 2147483647) || 1;
    cur = CentralWorldState.commitDomainPatch(cur, 'NARRATIVE_DIRECTOR', {
      chronicle: narRes.chronicle,
      livingMythos: {
        ...mythos,
        narrative: narRes.narrative,
        companions: narRes.companions,
        eventBus: busRes.busState,
        prngState: nextPrng,
      },
    });

    // Update authoritative world time derived strictly from MasterWorldClock
    cur = CentralWorldState.commitDomainPatch(cur, 'SIMULATION_CORE', {
      time: curTime,
    });

    // Run 00:00 EW WatchdogValidator on day boundary
    if (clockRes.watchdogTriggered) {
      const watch = WatchdogValidator.runDailyValidation(cur);
      cur = watch.state;
      if (watch.anomaliesFixed > 0) {
        notifications.push(`Watchdog Harian memperbaiki ${watch.anomaliesFixed} anomali simulasi.`);
      }
    }

    return {
      state: cur,
      fixedTicksExecuted: clockRes.fixedTicksExecuted,
      dailyMacroTicks: clockRes.dailyMacroTicks,
      watchdogTriggered: clockRes.watchdogTriggered,
      notifications: notifications.slice(-4),
    };
  },

  /**
   * SINGLE AUTHORITATIVE TIME ADVANCEMENT API (WP-02 / WP-03)
   *
   * Used by Offline Catch-up, Rest at Building, Time Skip, and Earth Natural Sleep.
   * Guarantees MasterWorldClock is the sole time authority, advancing clock, weather,
   * NPCs, Architect/Repair, LifeSimulationKernel (wildlife/plants/ecology/humans),
   * and Living Mythos daily systems in bounded lockstep without double counting or rollback.
   */
  advanceWorldTime(
    rawState: EverworldUiState,
    options: AdvanceWorldTimeOptions
  ): AdvanceWorldTimeResult {
    const baseWithMythos = this.ensureLivingMythosState(rawState);
    let cur = LifeSimulationKernel.ensureLifeSimState(baseWithMythos);

    const requestedHours =
      options.gameHours !== undefined
        ? options.gameHours
        : options.fixedTicks !== undefined
          ? (options.fixedTicks * 9) / 3600
          : 0;

    if (typeof requestedHours !== 'number' || !Number.isFinite(requestedHours) || requestedHours < 0) {
      throw new InvalidWorldClockError(
        `advanceWorldTime received invalid duration: gameHours=${String(options.gameHours)}, fixedTicks=${String(options.fixedTicks)}.`
      );
    }

    if (options.fixedTicks !== undefined) {
      if (
        typeof options.fixedTicks !== 'number' ||
        !Number.isFinite(options.fixedTicks) ||
        options.fixedTicks < 0
      ) {
        throw new InvalidWorldClockError(
          `advanceWorldTime received invalid fixedTicks (${String(options.fixedTicks)}).`
        );
      }
    }

    // Apply requested dual-world location or AstralDrift updates cleanly via MasterWorldClock
    if (options.locationOverride || options.driftDelta !== undefined) {
      let updatedClock = cur.livingMythos!.clock;
      if (options.driftDelta !== undefined) {
        updatedClock = MasterWorldClock.applyAstralDrift(updatedClock, options.driftDelta);
      }
      if (options.locationOverride) {
        updatedClock = {
          ...updatedClock,
          activeLocation:
            updatedClock.astralRiskTier === 'STRANDED' ? 'STRANDED' : options.locationOverride,
        };
      }
      cur = CentralWorldState.commitDomainPatch(cur, 'SIMULATION_CORE', {
        livingMythos: {
          ...cur.livingMythos!,
          clock: updatedClock,
        },
      });
    }

    const freezeBlocked =
      !options.ignoreFreeze && cur.livingMythos!.clock.freezePhase === 'FROZEN';
    const pauseBlocked = !options.bypassPause && (cur.isPaused || cur.livingMythos!.clock.isPaused);

    const rawTotalTicks =
      options.fixedTicks !== undefined
        ? Math.floor(options.fixedTicks)
        : Math.round(requestedHours * TICKS_PER_EW_HOUR);

    const maxAllowedHours = Math.min(
      MAX_SAFE_TIME_SKIP_HOURS,
      options.maxHours ?? MAX_SAFE_TIME_SKIP_HOURS
    );
    const maxTicksByHours = Math.round(maxAllowedHours * TICKS_PER_EW_HOUR);
    const maxTicksCap =
      options.maxTicksPerRun !== undefined
        ? Math.min(maxTicksByHours, Math.max(0, Math.floor(options.maxTicksPerRun)))
        : maxTicksByHours;

    const totalTicksToRun = freezeBlocked || pauseBlocked ? 0 : Math.min(rawTotalTicks, maxTicksCap);
    const truncatedTicks = Math.max(0, rawTotalTicks - totalTicksToRun);
    const simulatedHoursExact = (totalTicksToRun * 9) / 3600;
    const simulatedHours = Math.floor(simulatedHoursExact);
    const truncatedHours = Math.max(0, requestedHours - simulatedHoursExact);

    if (totalTicksToRun <= 0) {
      return {
        state: cur,
        fixedTicksExecuted: 0,
        requestedHours,
        simulatedHours: 0,
        truncatedHours,
        truncatedTicks,
        dailyMacroTicks: 0,
        summary: {
          simulatedGameHours: 0,
          foodProduced: 0,
          woodProduced: 0,
          stoneProduced: 0,
          architectEvents: [],
          births: 0,
          deaths: 0,
          gravesAdded: 0,
          plantSeedsSprouted: 0,
          disastersOccurred: 0,
        },
        notifications: [],
      };
    }

    const startClockSec = cur.livingMythos!.clock.everworldSimulationSeconds;

    let remainingTicks = totalTicksToRun;
    let executedTicksTotal = 0;
    let dailyMacroTotal = 0;

    let totalFoodProduced = 0;
    let totalWoodProduced = 0;
    let totalStoneProduced = 0;
    let totalBirths = 0;
    let totalDeaths = 0;
    let totalGraves = 0;
    let totalSeeds = 0;
    let totalDisasters = 0;
    const archEvents: string[] = [];
    const notifications: string[] = [];

    let batchIndex = 0;
    try {
      while (remainingTicks > 0) {
        const chunkTicks = Math.min(TICKS_PER_EW_HOUR, remainingTicks);
        remainingTicks -= chunkTicks;
        const prevTime = MasterWorldClock.getEverworldTimeState(cur.livingMythos!.clock);

        // 1. Advance Authoritative MasterWorldClock & LivingMythos daily systems FIRST
        const orchestratorRes = this.stepFixedTicks(cur, chunkTicks, {
          ignoreFreezeAndPause: options.ignoreFreeze !== false || options.bypassPause === true,
        });
        cur = orchestratorRes.state;
        executedTicksTotal += orchestratorRes.fixedTicksExecuted;
        dailyMacroTotal += orchestratorRes.dailyMacroTicks;
        notifications.push(...orchestratorRes.notifications);

        const nextTime = MasterWorldClock.getEverworldTimeState(cur.livingMythos!.clock);
        const elapsedMinutes = Math.max(
          0,
          toTotalGameMinutes(nextTime) - toTotalGameMinutes(prevTime)
        );
        const dayRolled =
          nextTime.day !== prevTime.day || nextTime.year !== prevTime.year;
        const hourScale = chunkTicks / TICKS_PER_EW_HOUR;

        // 2. Weather & Season progression deterministic from MasterWorldClock + prngState
        let nextWeather = cur.weather;
        let nextWind = cur.windStrength;
        if (dayRolled) {
          if (nextTime.day % 30 === 1) {
            cur = CentralWorldState.commitDomainPatch(cur, 'NARRATIVE_DIRECTOR', {
              chronicle: TechAndPoliticsEngine.appendChronicle(
                cur.chronicle,
                nextTime.year,
                nextTime.day,
                ChronicleCategory.ECOLOGY,
                `Pergantian Musim: ${SEASON_DISPLAY[nextTime.season]}`,
                `Lembah memasuki ${SEASON_DISPLAY[nextTime.season]} pada Tahun ${nextTime.year}.`
              ),
            });
          }
          const weatherRng = new SeededRandom(
            (nextTime.year * 1000 + nextTime.day) * 97 +
              Math.floor(nextTime.minuteOfDay) +
              (cur.livingMythos?.prngState ?? 17)
          );
          if (weatherRng.nextFloat() < 0.35) {
            const weathers = Object.values(WeatherType);
            nextWeather = weathers[weatherRng.nextInt(weathers.length)];
          }
          nextWind =
            nextWeather === WeatherType.BADAI_PETIR
              ? 0.9
              : nextWeather === WeatherType.HUJAN
                ? 0.55
                : 0.25;
        }

        // 3. Live NPC production, Architect & Weather Wear scaled proportionally to chunkTicks
        const liveNpcs = cur.npcs.filter(
          (n) => (n.health ?? 100) > 0 && n.detailedLifeStage !== 'DECEASED'
        );
        const farmers =
          liveNpcs.length > 0
            ? Math.max(1, liveNpcs.filter((n) => n.occupation === 'FARMER').length)
            : 0;
        const woodcutters =
          liveNpcs.length > 0
            ? Math.max(1, liveNpcs.filter((n) => n.occupation === 'WOODCUTTER').length)
            : 0;
        const miners =
          liveNpcs.length > 0
            ? Math.max(1, liveNpcs.filter((n) => n.occupation === 'MINER').length)
            : 0;
        const merchants = liveNpcs.filter((n) => n.occupation === 'MERCHANT').length;

        const batchFoodProd = Math.round(farmers * 2 * hourScale);
        const batchWoodProd = Math.round(woodcutters * 1 * hourScale);
        const batchStoneProd = Math.round(miners * 1 * hourScale);
        const batchTreasuryProd = Math.round(merchants * 5 * hourScale);

        totalFoodProduced += batchFoodProd;
        totalWoodProduced += batchWoodProd;
        totalStoneProduced += batchStoneProd;

        const wornBuildings = ObjectRepairEngine.applyWeatherWear(
          cur.buildings,
          nextWeather,
          35 * hourScale,
          cur.unlockedTechIds,
          cur.society.activePolicy
        );

        const archRes = AiWorldArchitectEngine.step({
          architect: cur.architect,
          buildings: wornBuildings,
          roads: cur.roads,
          npcs: cur.npcs,
          resourceNodes: cur.resourceNodes,
          economy: {
            ...cur.economy,
            foodSupply: cur.economy.foodSupply + batchFoodProd,
            woodSupply: cur.economy.woodSupply + batchWoodProd,
            stoneSupply: cur.economy.stoneSupply + batchStoneProd,
            treasury: cur.economy.treasury + batchTreasuryProd,
          },
          dtSeconds: 4.5 * hourScale,
          forceEvaluate: batchIndex % 2 === 0,
          unlockedTechIds: cur.unlockedTechIds,
          policy: cur.society.activePolicy,
        });
        if (archRes.notification) archEvents.push(archRes.notification);

        // 4. Advance NPC Utility schedules & needs proportionally for the elapsed EW minutes
        const npcStep = NpcLifeSimulator.stepNpcs({
          npcs: archRes.npcs,
          buildings: archRes.buildings,
          roads: archRes.roads,
          regions: cur.regions,
          economy: archRes.economy,
          time: nextTime,
          weather: nextWeather,
          activeProject: archRes.architect.activeProject,
          playerX: cur.player.x,
          playerZ: cur.player.z,
          unlockedTechIds: cur.unlockedTechIds,
          policy: cur.society.activePolicy,
          dtSeconds: Math.min(2.5, Math.max(0.25, hourScale * 2.0)),
          gameMinutesElapsed: Math.max(1, elapsedMinutes),
          dayRolledOver: dayRolled,
          skipDemographics: true,
        });

        let preKernel = CentralWorldState.commitDomainPatch(cur, 'SIMULATION_CORE', {
          time: nextTime,
          weather: nextWeather,
          windStrength: nextWind,
          buildings: archRes.buildings,
          roads: archRes.roads,
          architect: archRes.architect,
        });
        preKernel = CentralWorldState.commitDomainPatch(preKernel, 'UTILITY_AI', {
          npcs: npcStep.npcs,
          regions: npcStep.regions,
          economy: npcStep.economy,
        });

        // 5. Advance biological & ecological simulation to EXACT MasterWorldClock total minutes
        const targetClockMinutes = cur.livingMythos!.clock.everworldSimulationSeconds / 60;
        const kernelRes = LifeSimulationKernel.step(preKernel, targetClockMinutes, {
          fixedStepMinutes: 60,
          forceFlush: true,
        });
        cur = kernelRes.state;
        totalFoodProduced += kernelRes.cropYieldProduced ?? 0;
        totalBirths += kernelRes.births;
        totalDeaths += kernelRes.deaths;
        totalGraves += kernelRes.gravesAdded;
        totalSeeds += kernelRes.plantSeedsSprouted;
        totalDisasters += kernelRes.disastersOccurred;

        batchIndex += 1;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new InvalidWorldClockError(
        `Time advancement aborted at batch ${batchIndex} (executedTicks=${executedTicksTotal}): ${msg}`
      );
    }

    // Strict post-condition: authoritative MasterWorldClock must never move backward
    if (cur.livingMythos!.clock.everworldSimulationSeconds < startClockSec) {
      throw new InvalidWorldClockError(
        `Clock moved backward during advanceWorldTime (${startClockSec} -> ${cur.livingMythos!.clock.everworldSimulationSeconds}).`
      );
    }

    let nextNodes = cur.resourceNodes;
    if (options.replenishMinerals) {
      nextNodes = cur.resourceNodes.map((n) =>
        n.remaining <= 0 &&
        n.type !== ResourceNodeType.TREE &&
        n.type !== ResourceNodeType.SHRUB &&
        n.type !== ResourceNodeType.HERB_PATCH
          ? { ...n, remaining: 4, respawnTimer: 0 }
          : n
      );
    }

    const nextEra = TechAndPoliticsEngine.computeEvolutionEra(
      cur.buildings,
      cur.npcs.length,
      cur.economy.prosperity,
      cur.time.year,
      cur.unlockedTechIds.length
    );

    const authoritativeTime = MasterWorldClock.getEverworldTimeState(cur.livingMythos!.clock);
    cur = CentralWorldState.commitDomainPatch(cur, 'SIMULATION_CORE', {
      time: authoritativeTime,
      resourceNodes: nextNodes,
      evolutionEra: nextEra,
    });

    const summary: OfflineSimulationSummary = {
      simulatedGameHours: simulatedHours,
      foodProduced: totalFoodProduced,
      woodProduced: totalWoodProduced,
      stoneProduced: totalStoneProduced,
      architectEvents: archEvents.slice(-5),
      births: totalBirths,
      deaths: totalDeaths,
      gravesAdded: totalGraves,
      plantSeedsSprouted: totalSeeds,
      disastersOccurred: totalDisasters,
    };

    return {
      state: cur,
      fixedTicksExecuted: executedTicksTotal,
      requestedHours,
      simulatedHours,
      truncatedHours,
      truncatedTicks,
      dailyMacroTicks: dailyMacroTotal,
      summary,
      notifications: notifications.slice(-6),
    };
  },
};

export { worldTimeFromTotalMinutes, ewMinutesToFixedTicks };
