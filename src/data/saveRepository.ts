import {
  ChronicleCategory,
  GraphicsQualityPreset,
  WILDLIFE_KIND_META,
} from '../model/blueprintModels';
import {
  Building,
  EverworldUiState,
  OfflineSimulationSummary,
  ResourceItem,
  ResourceNodeType,
  SEASON_DISPLAY,
  Season,
  WeatherType,
} from '../model/worldModels';
import { AiWorldArchitectEngine } from '../engine/aiWorldArchitectEngine';
import { LifeSimulationKernel, toTotalGameMinutes } from '../engine/LifeSimulationKernel';
import { LivingMythosOrchestrator } from '../engine/livingMythosOrchestrator';
import { ObjectRepairEngine } from '../engine/objectRepairEngine';
import { SeededRandom, hashString } from '../engine/prng';
import { TechAndPoliticsEngine } from '../engine/techAndPoliticsEngine';
import { TerrainEngine } from '../engine/terrainEngine';
import { computeCanonicalWorldHash } from '../engine/centralWorldState';

const WORLD_SAVE_KEY = 'everworld_world_save';
const WORLD_SAVE_BAK_KEY = 'everworld_world_save_bak';
const ROLLING_SNAPSHOT_KEYS = [
  'everworld_world_snap_0',
  'everworld_world_snap_1',
  'everworld_world_snap_2',
] as const;
const ROLLING_SNAPSHOT_META_KEY = 'everworld_world_snap_meta';
const ARCHITECT_LOG_KEY = 'everworld_world_architect';
const ARCHITECT_LOG_BAK_KEY = 'everworld_world_architect_bak';
const SCHEMA_VERSION = 8;

const MAX_OFFLINE_GAME_HOURS = 24;
const REAL_SECONDS_PER_OFFLINE_GAME_HOUR = 30;

export interface SaveEnvelope {
  schemaVersion: number;
  savedAtMs: number;
  checksum?: string;
  canonicalHash?: string;
  state: EverworldUiState;
}

export interface SaveWriteResult {
  ok: boolean;
  error?: string;
  savedAtMs?: number;
  canonicalHash?: string;
}

export type LoadWorldResult =
  | {
      ok: true;
      state: EverworldUiState;
      summary: OfflineSimulationSummary | null;
      recoveredFromBackup: boolean;
    }
  | {
      ok: false;
      reason: 'NOT_FOUND' | 'CORRUPT';
      message: string;
    };

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function computeEnvelopeChecksum(state: EverworldUiState, schemaVersion: number, savedAtMs: number): string {
  const canonicalHash = computeCanonicalWorldHash(state);
  return `${canonicalHash}_${hashString(`${schemaVersion}:${savedAtMs}:${canonicalHash}`).toString(16)}`;
}

function parseAndValidateSaveEnvelope(raw: string | null): SaveEnvelope | null {
  if (!raw || raw.trim().length === 0) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainRecord(parsed)) return null;
    const schemaVersion = parsed.schemaVersion;
    if (typeof schemaVersion !== 'number' || !Number.isFinite(schemaVersion) || schemaVersion < 1) {
      return null;
    }
    const state = parsed.state;
    if (!isPlainRecord(state)) return null;
    if (!isPlainRecord(state.player)) return null;
    if (
      typeof state.player.x !== 'number' ||
      !Number.isFinite(state.player.x) ||
      typeof state.player.z !== 'number' ||
      !Number.isFinite(state.player.z)
    ) {
      return null;
    }
    if (!isPlainRecord(state.time)) return null;
    if (
      typeof state.time.day !== 'number' ||
      !Number.isFinite(state.time.day) ||
      typeof state.time.year !== 'number' ||
      !Number.isFinite(state.time.year)
    ) {
      return null;
    }
    if (
      !Array.isArray(state.buildings) ||
      !Array.isArray(state.npcs) ||
      !Array.isArray(state.wildlife)
    ) {
      return null;
    }

    // Verify FNV-1a canonical hash integrity if present (v8+ saves)
    if (typeof parsed.canonicalHash === 'string' && parsed.canonicalHash.length > 0) {
      const actualHash = computeCanonicalWorldHash(state as unknown as EverworldUiState);
      if (actualHash !== parsed.canonicalHash) {
        return null;
      }
    }
    if (
      typeof parsed.checksum === 'string' &&
      parsed.checksum.length > 0 &&
      typeof parsed.savedAtMs === 'number'
    ) {
      const expectedChecksum = computeEnvelopeChecksum(
        state as unknown as EverworldUiState,
        schemaVersion,
        parsed.savedAtMs
      );
      if (expectedChecksum !== parsed.checksum) {
        return null;
      }
    }

    return parsed as unknown as SaveEnvelope;
  } catch {
    return null;
  }
}

function advanceTimeAndWeather(
  state: EverworldUiState,
  minutes: number
): [EverworldUiState['time'], WeatherType, number, boolean] {
  let m = state.time.minuteOfDay + minutes;
  let day = state.time.day;
  let year = state.time.year;
  let dayRolled = false;
  while (m >= 1440) {
    m -= 1440;
    day += 1;
    dayRolled = true;
    if (day > 120) {
      day = 1;
      year += 1;
    }
  }
  const seasonIdx = Math.floor((day - 1) / 30) % 4;
  const seasons = Object.values(Season);
  const season = seasons[seasonIdx];

  let weather = state.weather;
  if (dayRolled) {
    const weatherRng = new SeededRandom(
      (year * 1000 + day) * 97 + Math.floor(m) + (state.livingMythos?.prngState ?? 17)
    );
    if (weatherRng.nextFloat() < 0.35) {
      const weathers = Object.values(WeatherType);
      weather = weathers[weatherRng.nextInt(weathers.length)];
    }
  }
  const wind =
    weather === WeatherType.BADAI_PETIR
      ? 0.9
      : weather === WeatherType.HUJAN
        ? 0.55
        : 0.25;

  return [{ minuteOfDay: m, day, year, season }, weather, wind, dayRolled];
}

export const SaveRepository = {
  hasSavedWorld(): boolean {
    try {
      const primaryValid = parseAndValidateSaveEnvelope(localStorage.getItem(WORLD_SAVE_KEY));
      if (primaryValid) return true;
      const backupValid = parseAndValidateSaveEnvelope(localStorage.getItem(WORLD_SAVE_BAK_KEY));
      if (backupValid) return true;
      for (const snapKey of ROLLING_SNAPSHOT_KEYS) {
        if (parseAndValidateSaveEnvelope(localStorage.getItem(snapKey))) return true;
      }
      return false;
    } catch {
      return false;
    }
  },

  saveWorld(state: EverworldUiState): SaveWriteResult {
    let serialized: string;
    const now = Date.now();
    let canonicalHash = '';
    try {
      const snapshot: EverworldUiState = {
        ...state,
        lastSavedTimestamp: now,
        statusToast: null,
        selectedTarget: null,
        activeInteriorBuildingId: null,
      };
      canonicalHash = computeCanonicalWorldHash(snapshot);
      const checksum = computeEnvelopeChecksum(snapshot, SCHEMA_VERSION, now);
      const envelope: SaveEnvelope = {
        schemaVersion: SCHEMA_VERSION,
        savedAtMs: now,
        canonicalHash,
        checksum,
        state: snapshot,
      };
      serialized = JSON.stringify(envelope);
    } catch {
      return { ok: false, error: 'Gagal menyusun data dunia untuk disimpan.' };
    }

    try {
      const prev = localStorage.getItem(WORLD_SAVE_KEY);
      const prevBak = localStorage.getItem(WORLD_SAVE_BAK_KEY);
      if (parseAndValidateSaveEnvelope(prev)) {
        try {
          if (parseAndValidateSaveEnvelope(prevBak)) {
            const metaRaw = localStorage.getItem(ROLLING_SNAPSHOT_META_KEY);
            const prevSlot = metaRaw ? Number(JSON.parse(metaRaw)?.nextSlot ?? 0) : 0;
            const slot = ((Number.isFinite(prevSlot) ? prevSlot : 0) % 3 + 3) % 3;
            localStorage.setItem(ROLLING_SNAPSHOT_KEYS[slot], prevBak!);
            localStorage.setItem(
              ROLLING_SNAPSHOT_META_KEY,
              JSON.stringify({ nextSlot: (slot + 1) % 3, lastSavedMs: now })
            );
          }
          localStorage.setItem(WORLD_SAVE_BAK_KEY, prev!);
        } catch {
          // Do not abort primary save if backup/rolling write hits storage limit, and preserve existing backup if untouched
        }
      }
      localStorage.setItem(WORLD_SAVE_KEY, serialized);
    } catch {
      return {
        ok: false,
        error: 'Penyimpanan lokal penuh atau tidak tersedia; progres gagal disimpan.',
      };
    }

    try {
      const prevArch = localStorage.getItem(ARCHITECT_LOG_KEY);
      if (prevArch) {
        try {
          localStorage.setItem(ARCHITECT_LOG_BAK_KEY, prevArch);
        } catch {
          // Non-fatal backup write failure
        }
      }
      localStorage.setItem(ARCHITECT_LOG_KEY, JSON.stringify(state.architect));
    } catch {
      // Non-fatal architect log cache failure
    }

    return { ok: true, savedAtMs: now, canonicalHash };
  },

  loadWorldWithStatus(): LoadWorldResult {
    let primaryRaw: string | null = null;
    let backupRaw: string | null = null;
    const rollingRaws: Array<string | null> = [];
    try {
      primaryRaw = localStorage.getItem(WORLD_SAVE_KEY);
      backupRaw = localStorage.getItem(WORLD_SAVE_BAK_KEY);
      for (const snapKey of ROLLING_SNAPSHOT_KEYS) {
        rollingRaws.push(localStorage.getItem(snapKey));
      }
    } catch {
      return {
        ok: false,
        reason: 'CORRUPT',
        message: 'Penyimpanan lokal tidak dapat diakses.',
      };
    }

    const hasAnyData = Boolean(primaryRaw || backupRaw || rollingRaws.some(Boolean));
    if (!hasAnyData) {
      return {
        ok: false,
        reason: 'NOT_FOUND',
        message: 'Belum ada data simpanan dunia.',
      };
    }

    let parsed = parseAndValidateSaveEnvelope(primaryRaw);
    let recoveredFromBackup = false;
    if (!parsed) {
      parsed = parseAndValidateSaveEnvelope(backupRaw);
      if (parsed) {
        recoveredFromBackup = true;
      } else {
        // Try newest valid rolling snapshot by savedAtMs
        const validRolling = rollingRaws
          .map((raw) => parseAndValidateSaveEnvelope(raw))
          .filter((env): env is SaveEnvelope => env !== null)
          .sort((a, b) => b.savedAtMs - a.savedAtMs);
        if (validRolling.length > 0) {
          parsed = validRolling[0];
          recoveredFromBackup = true;
        }
      }
    }

    if (!parsed) {
      return {
        ok: false,
        reason: 'CORRUPT',
        message: 'Data simpanan utama dan cadangan rusak atau tidak valid.',
      };
    }

    try {
      const loaded = this.migrateState(parsed.state);
      TerrainEngine.configure(loaded.worldConfig);

      const elapsedMs = Math.max(0, Date.now() - (parsed.savedAtMs || loaded.lastSavedTimestamp));
      const elapsedSec = elapsedMs / 1000;
      const simulatedGameHours = Math.min(
        MAX_OFFLINE_GAME_HOURS,
        Math.floor(elapsedSec / REAL_SECONDS_PER_OFFLINE_GAME_HOUR)
      );

      if (simulatedGameHours >= 1) {
        const catchup = this.runBoundedOfflineCatchup(loaded, simulatedGameHours);
        return {
          ok: true,
          state: catchup.state,
          summary: catchup.summary,
          recoveredFromBackup,
        };
      }
      return {
        ok: true,
        state: {
          ...loaded,
          isLoaded: true,
          hasExistingSave: true,
        },
        summary: null,
        recoveredFromBackup,
      };
    } catch {
      return {
        ok: false,
        reason: 'CORRUPT',
        message: 'Gagal memigrasi data simpanan dunia.',
      };
    }
  },

  loadWorld(): {
    state: EverworldUiState;
    summary: OfflineSimulationSummary | null;
    recoveredFromBackup?: boolean;
  } | null {
    const res = this.loadWorldWithStatus();
    if (!res.ok) return null;
    return {
      state: res.state,
      summary: res.summary,
      recoveredFromBackup: res.recoveredFromBackup,
    };
  },

  migrateState(raw: EverworldUiState): EverworldUiState {
    const migratedWildlife = (raw.wildlife || []).map((w) => {
      const normalizedKind =
        String(w.kind) === 'BOAR' ? ('STAG' as typeof w.kind) : w.kind;
      const meta = WILDLIFE_KIND_META[normalizedKind] ?? WILDLIFE_KIND_META.DEER;
      return {
        ...w,
        kind: normalizedKind,
        category: w.category ?? meta.category,
        health: typeof w.health === 'number' ? w.health : meta.maxHealth,
        maxHealth: typeof w.maxHealth === 'number' ? w.maxHealth : meta.maxHealth,
        stamina: typeof w.stamina === 'number' ? w.stamina : 100,
        habitat: w.habitat ?? meta.habitat,
        herdId: w.herdId ?? null,
        ownerId: w.ownerId ?? null,
        behaviorState: w.behaviorState ?? 'WANDER',
        animState: w.animState ?? 'IDLE',
        stateTimer: typeof w.stateTimer === 'number' ? w.stateTimer : 2.0,
        ageDays: typeof w.ageDays === 'number' ? w.ageDays : 60,
      };
    });

    const buildings = raw.buildings || [];
    const roads = raw.roads || [];
    const rescuedNpcs = (raw.npcs || []).map((npc) => {
      const trapped = buildings.find((b) =>
        TerrainEngine.isPointInsideBuilding(npc.x, npc.z, b, 0.2)
      );
      if (!trapped) return npc;
      const [ex, ez] = TerrainEngine.getSafeBuildingApproachSpot(trapped, buildings, roads, 0, 1.1);
      return {
        ...npc,
        x: ex,
        z: ez,
        y: TerrainEngine.getSurfaceHeight(ex, ez, roads),
        waypoints: [],
      };
    });

    const baseMigrated: EverworldUiState = {
      ...raw,
      isLoaded: true,
      hasExistingSave: true,
      npcs: rescuedNpcs,
      graphicsQuality: raw.graphicsQuality || GraphicsQualityPreset.HIGH,
      cameraSensitivity: raw.cameraSensitivity || 1.0,
      unlockedTechIds: raw.unlockedTechIds || [],
      chronicle: raw.chronicle || [],
      discoveredRegionIds: raw.discoveredRegionIds || ['reg_everdale'],
      discoveredWildlifeKinds: raw.discoveredWildlifeKinds || [],
      wildlife: migratedWildlife,
      player: {
        ...raw.player,
        inventory: raw.player.inventory || { [ResourceItem.WOOD]: 6 },
      },
    };
    return LivingMythosOrchestrator.ensureLivingMythosState(
      LifeSimulationKernel.ensureLifeSimState(baseMigrated)
    );
  },

  runBoundedOfflineCatchup(
    state: EverworldUiState,
    gameHours: number
  ): { state: EverworldUiState; summary: OfflineSimulationSummary } {
    let cur = LifeSimulationKernel.ensureLifeSimState(state);
    const archEvents: string[] = [];

    const steps = Math.max(0, Math.min(24, Math.floor(gameHours)));
    if (steps <= 0) {
      const emptySummary: OfflineSimulationSummary = {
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
      };
      return {
        state: {
          ...cur,
          offlineSummary: null,
          isLoaded: true,
          hasExistingSave: true,
        },
        summary: emptySummary,
      };
    }

    let totalFoodProduced = 0;
    let totalWoodProduced = 0;
    let totalStoneProduced = 0;
    let totalBirths = 0;
    let totalDeaths = 0;
    let totalGraves = 0;
    let totalSeeds = 0;
    let totalDisasters = 0;

    for (let h = 0; h < steps; h++) {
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

      const [nextTime, nextWeather, nextWind, dayRolled] = advanceTimeAndWeather(cur, 60);
      if (dayRolled && nextTime.day % 30 === 1) {
        cur = {
          ...cur,
          chronicle: TechAndPoliticsEngine.appendChronicle(
            cur.chronicle,
            nextTime.year,
            nextTime.day,
            ChronicleCategory.ECOLOGY,
            `Pergantian Musim: ${SEASON_DISPLAY[nextTime.season]}`,
            `Lembah memasuki ${SEASON_DISPLAY[nextTime.season]} pada Tahun ${nextTime.year}.`
          ),
        };
      }

      const hourFoodProd = farmers * 2;
      const hourWoodProd = woodcutters * 1;
      const hourStoneProd = miners * 1;
      const hourTreasuryProd = merchants * 5;

      totalFoodProduced += hourFoodProd;
      totalWoodProduced += hourWoodProd;
      totalStoneProduced += hourStoneProd;

      const wornBuildings: Building[] = ObjectRepairEngine.applyWeatherWear(
        cur.buildings,
        nextWeather,
        35,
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
          foodSupply: cur.economy.foodSupply + hourFoodProd,
          woodSupply: cur.economy.woodSupply + hourWoodProd,
          stoneSupply: cur.economy.stoneSupply + hourStoneProd,
          treasury: cur.economy.treasury + hourTreasuryProd,
        },
        dtSeconds: 4.5,
        forceEvaluate: h % 2 === 0,
        unlockedTechIds: cur.unlockedTechIds,
        policy: cur.society.activePolicy,
      });

      if (archRes.notification) archEvents.push(archRes.notification);

      const preKernel: EverworldUiState = {
        ...cur,
        time: nextTime,
        weather: nextWeather,
        windStrength: nextWind,
        buildings: archRes.buildings,
        roads: archRes.roads,
        npcs: archRes.npcs,
        architect: archRes.architect,
        economy: archRes.economy,
      };

      // Advance biological & ecological simulation exactly to nextTime without double-counting
      const kernelRes = LifeSimulationKernel.step(preKernel, toTotalGameMinutes(nextTime), {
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
    }

    // Only replenish non-plant mineral/crystal nodes during offline catch-up; plants regenerate biologically
    const refreshedNodes = cur.resourceNodes.map((n) =>
      n.remaining <= 0 &&
      n.type !== ResourceNodeType.TREE &&
      n.type !== ResourceNodeType.SHRUB &&
      n.type !== ResourceNodeType.HERB_PATCH
        ? { ...n, remaining: 4, respawnTimer: 0 }
        : n
    );

    const nextEra = TechAndPoliticsEngine.computeEvolutionEra(
      cur.buildings,
      cur.npcs.length,
      cur.economy.prosperity,
      cur.time.year,
      cur.unlockedTechIds.length
    );

    const summary: OfflineSimulationSummary = {
      simulatedGameHours: steps,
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
      state: {
        ...cur,
        resourceNodes: refreshedNodes,
        evolutionEra: nextEra,
        offlineSummary: summary,
        isLoaded: true,
        hasExistingSave: true,
      },
      summary,
    };
  },

  clearSavedWorld(): void {
    try {
      localStorage.removeItem(WORLD_SAVE_KEY);
      localStorage.removeItem(WORLD_SAVE_BAK_KEY);
      localStorage.removeItem(ARCHITECT_LOG_KEY);
      localStorage.removeItem(ARCHITECT_LOG_BAK_KEY);
      for (const snapKey of ROLLING_SNAPSHOT_KEYS) {
        localStorage.removeItem(snapKey);
      }
      localStorage.removeItem(ROLLING_SNAPSHOT_META_KEY);
    } catch {
      // Ignore
    }
  },
};
