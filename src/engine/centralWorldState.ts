import { WriterDomain } from '../model/livingMythosModels';
import { EverworldUiState } from '../model/worldModels';

export type WorldStateSliceKey =
  | 'time'
  | 'weather'
  | 'windStrength'
  | 'player'
  | 'regions'
  | 'npcs'
  | 'wildlife'
  | 'buildings'
  | 'roads'
  | 'resourceNodes'
  | 'economy'
  | 'society'
  | 'unlockedTechIds'
  | 'evolutionEra'
  | 'chronicle'
  | 'architect'
  | 'quests'
  | 'lifeSim'
  | 'livingMythos'
  | 'lastSavedTimestamp'
  | 'hasExistingSave';

const WRITER_PERMISSIONS: Record<WriterDomain, ReadonlySet<WorldStateSliceKey>> = {
  SIMULATION_CORE: new Set<WorldStateSliceKey>([
    'time',
    'weather',
    'windStrength',
    'player',
    'buildings',
    'roads',
    'resourceNodes',
    'economy',
    'society',
    'unlockedTechIds',
    'evolutionEra',
    'quests',
    'architect',
    'lifeSim',
    'livingMythos',
  ]),
  REGION_MANAGER: new Set<WorldStateSliceKey>(['regions', 'livingMythos']),
  ENTITY_MANAGER: new Set<WorldStateSliceKey>(['npcs', 'wildlife', 'livingMythos']),
  NARRATIVE_DIRECTOR: new Set<WorldStateSliceKey>(['chronicle', 'livingMythos']),
  COMPANION_AI: new Set<WorldStateSliceKey>(['livingMythos']),
  UTILITY_AI: new Set<WorldStateSliceKey>(['npcs', 'economy', 'regions', 'livingMythos']),
  SAVE_MANAGER: new Set<WorldStateSliceKey>(['lastSavedTimestamp', 'hasExistingSave', 'livingMythos']),
};

export class SingleWriterViolationError extends Error {
  readonly callerDomain: WriterDomain;
  readonly attemptedSlice: WorldStateSliceKey;

  constructor(callerDomain: WriterDomain, attemptedSlice: WorldStateSliceKey) {
    super(
      `Single-Writer violation: domain '${callerDomain}' is not permitted to mutate slice '${attemptedSlice}'.`
    );
    this.name = 'SingleWriterViolationError';
    this.callerDomain = callerDomain;
    this.attemptedSlice = attemptedSlice;
  }
}

export const CentralWorldState = {
  canWrite(domain: WriterDomain, slice: WorldStateSliceKey): boolean {
    return WRITER_PERMISSIONS[domain]?.has(slice) ?? false;
  },

  assertWritePermission(domain: WriterDomain, slice: WorldStateSliceKey): void {
    if (!this.canWrite(domain, slice)) {
      throw new SingleWriterViolationError(domain, slice);
    }
  },

  commitDomainPatch(
    state: EverworldUiState,
    callerDomain: WriterDomain,
    patch: Partial<Pick<EverworldUiState, WorldStateSliceKey>>
  ): EverworldUiState {
    const keys = Object.keys(patch) as WorldStateSliceKey[];
    for (const key of keys) {
      this.assertWritePermission(callerDomain, key);
    }
    return {
      ...state,
      ...patch,
    };
  },
};

function sortKeysCanonical(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) return 0;
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sortKeysCanonical(item));
  }
  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj).sort();
  const out: Record<string, unknown> = {};
  for (const key of sortedKeys) {
    const v = obj[key];
    if (v === undefined) continue;
    out[key] = sortKeysCanonical(v);
  }
  return out;
}

/**
 * Strips non-simulation transient UI fields and produces a canonical deterministic JSON string.
 */
export function serializeCanonicalWorldState(state: EverworldUiState): string {
  const {
    lastSavedTimestamp: _ts,
    statusToast: _toast,
    selectedTarget: _sel,
    activeInteriorBuildingId: _int,
    exteriorReturnPos: _extRet,
    hasExistingSave: _hasSave,
    offlineSummary: _offline,
    performance: _perf,
    lightningFlashAlpha: _flash,
    activeChunkLabel: _chunk,
    showMinimap: _minimap,
    isLoaded: _loaded,
    showTitleGate: _gate,
    ...simCore
  } = state;

  return JSON.stringify(sortKeysCanonical(simCore));
}

/**
 * Computes a deterministic 64-bit hex canonical hash across WorldState for zero-drift Save/Load verification (QA-06).
 */
export function computeCanonicalWorldHash(state: EverworldUiState): string {
  const canonical = serializeCanonicalWorldState(state);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < canonical.length; i++) {
    const c = canonical.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((i & 0xff) << 3);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}
