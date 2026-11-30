import { LivingMythosState } from '../model/livingMythosModels';
import { EcosystemCell } from '../model/lifeModels';
import { Building, EverworldUiState, NpcEntity, SettlementRegion, WorldTimeState } from '../model/worldModels';
import { CentralWorldState } from './centralWorldState';
import {
  CompanionMatrixEngine,
  createInitialCompanions,
  createInitialPlayerSkills,
} from './companionMatrixEngine';
import { EntityLodManager } from './entityLodManager';
import { toTotalGameMinutes } from './LifeSimulationKernel';
import {
  MasterWorldClock,
  createInitialMasterClockState,
} from './masterWorldClock';
import {
  NarrativeDirector,
  createInitialNarrativeState,
} from './narrativeDirector';
import {
  PriorityEventBus,
  createDeterministicEventUUID,
  createInitialEventBusState,
} from './priorityEventBus';
import { SeededRandom, hashString } from './prng';
import { RegionStateManager } from './regionStateManager';
import { WatchdogValidator } from './watchdogValidator';

export interface OrchestratorStepResult {
  state: EverworldUiState;
  fixedTicksExecuted: number;
  dailyMacroTicks: number;
  watchdogTriggered: boolean;
  notifications: string[];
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
    if (state.livingMythos) return state;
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
    return {
      ...state,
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
  stepFixedTicks(rawState: EverworldUiState, tickCount = 1): OrchestratorStepResult {
    let cur = this.ensureLivingMythosState(rawState);
    let mythos = cur.livingMythos!;
    const notifications: string[] = [];

    const clockRes = MasterWorldClock.stepFixedTicks(
      { ...mythos.clock, isPaused: cur.isPaused || mythos.clock.isPaused },
      tickCount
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
    let curTime = clockRes.worldTime;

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

    // Update simulation clock state cleanly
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
};
