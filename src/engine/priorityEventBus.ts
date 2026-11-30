import {
  BusEvent,
  EventBusState,
  EventPriority,
  WriterDomain,
} from '../model/livingMythosModels';
import { hashString } from './prng';

export const MAX_EVENT_SUB_PASSES = 3;
export const DEFAULT_MAX_EVENTS_PER_TICK = 96;
export const PROCESSED_UUID_HISTORY_LIMIT = 4096;

const PRIORITY_RANK: Record<EventPriority, number> = {
  P0_CRITICAL: 0,
  P1_WORLD_CHANGE: 1,
  P2_SOCIAL: 2,
  P3_AMBIENT: 3,
};

export function createInitialEventBusState(): EventBusState {
  return {
    deferredQueue: [],
    processedEventUUIDs: [],
    peakDeferredQueueSize: 0,
    lastTickEventsProcessed: 0,
    lastTickSubPasses: 0,
    overflowTicks: 0,
    deferredRecoveryTicks: 0,
  };
}

export function createDeterministicEventUUID(params: {
  originTick: number;
  type: string;
  targetDomain: WriterDomain;
  salt: string;
}): string {
  const raw = `${params.originTick}:${params.type}:${params.targetDomain}:${params.salt}`;
  const h1 = hashString(raw).toString(16).padStart(8, '0');
  const h2 = hashString(`ew2:${raw}`).toString(16).padStart(8, '0');
  return `evt_${params.originTick}_${h1}${h2}`;
}

export interface EventDispatchOutcome {
  busState: EventBusState;
  executedEvents: BusEvent[];
  skippedDuplicateCount: number;
  deferredEventsCount: number;
  subPassesUsed: number;
}

export type EventHandler = (event: BusEvent, pass: number) => BusEvent[] | void;

function compareEvents(a: BusEvent, b: BusEvent): number {
  const priDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  if (priDiff !== 0) return priDiff;
  if (a.originTick !== b.originTick) return a.originTick - b.originTick;
  return a.eventUUID.localeCompare(b.eventUUID);
}

export const PriorityEventBus = {
  enqueueDeferred(busState: EventBusState, events: BusEvent[]): EventBusState {
    if (events.length === 0) return busState;
    const processedSet = new Set(busState.processedEventUUIDs);
    const existingDeferredIds = new Set(busState.deferredQueue.map((e) => e.eventUUID));
    const additions: BusEvent[] = [];

    for (const evt of events) {
      if (processedSet.has(evt.eventUUID) || existingDeferredIds.has(evt.eventUUID)) continue;
      existingDeferredIds.add(evt.eventUUID);
      additions.push(evt);
    }
    const nextQueue = [...busState.deferredQueue, ...additions].sort(compareEvents);
    return {
      ...busState,
      deferredQueue: nextQueue,
      peakDeferredQueueSize: Math.max(busState.peakDeferredQueueSize, nextQueue.length),
    };
  },

  /**
   * Executes one tick of event bus processing:
   * - Drains DeferredEventQueue FIRST at Pass 0
   * - Processes sorted events by Priority P0 -> P3
   * - Enforces max 3 sub-passes per tick; overflow / >3-pass events go into DeferredEventQueue
   * - Deduplicates every EventUUID strictly against ProcessedEventUUIDs
   */
  processTick(params: {
    busState: EventBusState;
    incomingEvents: BusEvent[];
    handler: EventHandler;
    maxEventsPerTick?: number;
  }): EventDispatchOutcome {
    const {
      busState,
      incomingEvents,
      handler,
      maxEventsPerTick = DEFAULT_MAX_EVENTS_PER_TICK,
    } = params;

    const processedSet = new Set(busState.processedEventUUIDs);
    const nextProcessedRing = [...busState.processedEventUUIDs];
    const executedEvents: BusEvent[] = [];
    let skippedDuplicateCount = 0;

    // Pass 0 starts with DeferredEventQueue FIRST, then sorted incoming events
    const deferredPending = busState.deferredQueue.slice().sort(compareEvents);
    const freshPending = incomingEvents.slice().sort(compareEvents);
    let currentPassQueue: BusEvent[] = [...deferredPending, ...freshPending];
    const nextDeferredQueue: BusEvent[] = [];

    let subPassesUsed = 0;
    let remainingBudget = Math.max(1, maxEventsPerTick);
    let hadOverflow = false;

    for (let pass = 1; pass <= MAX_EVENT_SUB_PASSES; pass++) {
      if (currentPassQueue.length === 0) break;
      subPassesUsed = pass;

      // Keep deterministic priority order inside each pass
      if (pass > 1) {
        currentPassQueue.sort(compareEvents);
      }

      const spawnedForNextPass: BusEvent[] = [];

      for (let i = 0; i < currentPassQueue.length; i++) {
        const evt = currentPassQueue[i];
        if (processedSet.has(evt.eventUUID)) {
          skippedDuplicateCount += 1;
          continue;
        }

        if (remainingBudget <= 0) {
          hadOverflow = true;
          nextDeferredQueue.push(...currentPassQueue.slice(i));
          break;
        }

        processedSet.add(evt.eventUUID);
        nextProcessedRing.push(evt.eventUUID);
        remainingBudget -= 1;

        const executedEvt: BusEvent = { ...evt, subPass: pass };
        executedEvents.push(executedEvt);

        const followUps = handler(executedEvt, pass);
        if (Array.isArray(followUps) && followUps.length > 0) {
          for (const child of followUps) {
            if (!processedSet.has(child.eventUUID)) {
              spawnedForNextPass.push({
                ...child,
                causationId: child.causationId ?? evt.eventUUID,
                subPass: pass + 1,
              });
            } else {
              skippedDuplicateCount += 1;
            }
          }
        }
      }

      if (pass === MAX_EVENT_SUB_PASSES && spawnedForNextPass.length > 0) {
        hadOverflow = true;
        nextDeferredQueue.push(...spawnedForNextPass);
        break;
      }

      currentPassQueue = spawnedForNextPass;
    }

    // Deduplicate & sort deferred queue cleanly
    const seenDeferred = new Set<string>();
    const dedupedDeferred: BusEvent[] = [];
    for (const evt of nextDeferredQueue) {
      if (processedSet.has(evt.eventUUID) || seenDeferred.has(evt.eventUUID)) continue;
      seenDeferred.add(evt.eventUUID);
      dedupedDeferred.push(evt);
    }
    dedupedDeferred.sort(compareEvents);

    const boundedProcessed =
      nextProcessedRing.length > PROCESSED_UUID_HISTORY_LIMIT
        ? nextProcessedRing.slice(nextProcessedRing.length - PROCESSED_UUID_HISTORY_LIMIT)
        : nextProcessedRing;

    const peakDeferredQueueSize = Math.max(
      busState.peakDeferredQueueSize,
      dedupedDeferred.length
    );

    return {
      busState: {
        deferredQueue: dedupedDeferred,
        processedEventUUIDs: boundedProcessed,
        peakDeferredQueueSize,
        lastTickEventsProcessed: executedEvents.length,
        lastTickSubPasses: subPassesUsed,
        overflowTicks: busState.overflowTicks + (hadOverflow ? 1 : 0),
        deferredRecoveryTicks:
          busState.deferredRecoveryTicks +
          (busState.deferredQueue.length > 0 && dedupedDeferred.length === 0 ? 1 : 0),
      },
      executedEvents,
      skippedDuplicateCount,
      deferredEventsCount: dedupedDeferred.length,
      subPassesUsed,
    };
  },
};
