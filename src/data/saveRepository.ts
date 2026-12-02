import {
  GraphicsQualityPreset,
  WILDLIFE_KIND_META,
} from '../model/blueprintModels';
import {
  EverworldUiState,
  OfflineSimulationSummary,
  ResourceItem,
  WorldSheet,
  isRealPhysicalBuilding,
} from '../model/worldModels';
import { ECO_GRID_COLS, ECO_GRID_ROWS } from '../model/lifeModels';
import { createRegionalMarketBaseline } from '../engine/economyEngine';
import { EcosystemEngine } from '../engine/EcosystemEngine';
import { LifeSimulationKernel } from '../engine/LifeSimulationKernel';
import { LivingMythosOrchestrator } from '../engine/livingMythosOrchestrator';
import { hashString } from '../engine/prng';
import { TerrainEngine } from '../engine/terrainEngine';
import { WorldSimulationFactory } from '../engine/worldSimulationFactory';
import { computeCanonicalWorldHash } from '../engine/centralWorldState';
import {
  getInteriorArchetype,
  getInteriorRoomSpec,
  getSafeBuildingExitSpot,
  isEnterableBuilding,
  resolveInteriorPlayerMovement,
} from '../engine/buildingInteriorSystem';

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
const SCHEMA_VERSION = 10;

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
        activeInteriorBuildingId: state.activeInteriorBuildingId ?? null,
        exteriorReturnPos: state.activeInteriorBuildingId ? (state.exteriorReturnPos ?? null) : null,
        activeSheet: WorldSheet.NONE,
        placementType: null,
        isPaused: false,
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
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        reason: 'CORRUPT',
        message: `Gagal memigrasi data simpanan dunia: ${detail}`,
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

    let regions = raw.regions || [];
    let buildings = raw.buildings || [];
    let roads = raw.roads || [];
    let rawNpcs = raw.npcs || [];
    let quests = raw.quests || [];

    // Non-destructive mega-world expansion merge for legacy saves (v1..v9 -> v10):
    // Appends missing frontier & outer-continent regions, 100+ urban buildings per region, roads, NPCs, and quests.
    const existingRegionIds = new Set(regions.map((r) => r.id));
    const expansionRegionIds = [
      'reg_greenheart',
      'reg_silverpeak',
      'reg_solhaven',
      'reg_nordwatch',
      'reg_westport',
      'reg_dawnhaven',
      'reg_emberhold',
    ];
    const missingExpansionIds = expansionRegionIds.filter((id) => !existingRegionIds.has(id));
    const hasUnderpopulatedRegion = regions.some((reg) => {
      let count = 0;
      for (let i = 0; i < buildings.length; i++) {
        if (buildings[i].regionId === reg.id && isRealPhysicalBuilding(buildings[i].type)) {
          count++;
        }
      }
      return count < 100;
    });

    if ((missingExpansionIds.length > 0 || hasUnderpopulatedRegion) && raw.worldConfig) {
      const baseline = WorldSimulationFactory.createExpansionBaseline(raw.worldConfig, raw.time);
      const missingSet = new Set(missingExpansionIds);

      if (missingExpansionIds.length > 0) {
        const newRegions = baseline.regions.filter((r) => missingSet.has(r.id));
        regions = [...regions, ...newRegions];
      }

      const existingRoadIds = new Set(roads.map((r) => r.id));
      const newRoads = baseline.roads.filter((r) => !existingRoadIds.has(r.id));
      if (newRoads.length > 0) {
        roads = [...roads, ...newRoads];
      }

      const existingBldIds = new Set(buildings.map((b) => b.id));
      const mergedBuildings = [...buildings];
      for (let i = 0; i < baseline.buildings.length; i++) {
        const b = baseline.buildings[i];
        if (existingBldIds.has(b.id)) continue;
        const nearby = TerrainEngine.queryNearbyBuildings(b.x, b.z, 12, mergedBuildings);
        if (nearby.some((ex) => Math.hypot(ex.x - b.x, ex.z - b.z) < 4.5)) continue;
        existingBldIds.add(b.id);
        mergedBuildings.push(b);
      }
      buildings = mergedBuildings;

      const mergedBldIds = new Set(buildings.map((b) => b.id));
      const existingNpcIds = new Set(rawNpcs.map((n) => n.id));
      const newNpcs = baseline.npcs.filter(
        (n) =>
          missingSet.has(n.homeRegionId) &&
          !existingNpcIds.has(n.id) &&
          mergedBldIds.has(n.homeBuildingId)
      );
      if (newNpcs.length > 0) {
        rawNpcs = [...rawNpcs, ...newNpcs];
      }

      const existingQuestIds = new Set(quests.map((q) => q.id));
      const expansionQuestIds = new Set([
        'q_visit_greenheart',
        'q_visit_silverpeak',
        'q_visit_solhaven',
        'q_visit_nordwatch',
        'q_visit_westport',
        'q_visit_dawnhaven',
        'q_visit_emberhold',
      ]);
      const newQuests = baseline.quests.filter(
        (q) => expansionQuestIds.has(q.id) && !existingQuestIds.has(q.id)
      );
      if (newQuests.length > 0) {
        quests = [...quests, ...newQuests];
      }
    }

    const validBuildingIds = new Set(buildings.map((b) => b.id));
    const rescuedNpcs = rawNpcs.map((npc) => {
      const validInsideId =
        npc.insideBuildingId && validBuildingIds.has(npc.insideBuildingId)
          ? npc.insideBuildingId
          : null;
      if (validInsideId) {
        return {
          ...npc,
          insideBuildingId: validInsideId,
          movementState: 'INDOORS' as const,
        };
      }
      const nearbyBlds = TerrainEngine.queryNearbyBuildings(npc.x, npc.z, 12, buildings);
      const trapped = nearbyBlds.find((b) =>
        TerrainEngine.isPointInsideBuilding(npc.x, npc.z, b, 0.2)
      );
      if (!trapped) {
        return npc.insideBuildingId ? { ...npc, insideBuildingId: null } : npc;
      }
      const [ex, ez] = TerrainEngine.getSafeBuildingApproachSpot(trapped, buildings, roads, 0, 1.1);
      return {
        ...npc,
        insideBuildingId: null,
        x: ex,
        z: ez,
        y: TerrainEngine.getSurfaceHeight(ex, ez, roads),
        waypoints: [],
      };
    });

    const seenChronicleIds = new Set<string>();
    const sanitizedChronicle = (raw.chronicle || []).map((entry, idx) => {
      let id = entry.id || `chr_${entry.year}_${entry.day}_${idx + 1}`;
      if (seenChronicleIds.has(id)) {
        let suffix = 2;
        while (seenChronicleIds.has(`${id}_${suffix}`)) suffix += 1;
        id = `${id}_${suffix}`;
      }
      seenChronicleIds.add(id);
      return id === entry.id ? entry : { ...entry, id };
    });

    const playerInv = raw.player.inventory || { [ResourceItem.WOOD]: 6 };
    const savedInteriorBld = raw.activeInteriorBuildingId
      ? buildings.find((b) => b.id === raw.activeInteriorBuildingId && isEnterableBuilding(b)) ?? null
      : null;

    let px = Number.isFinite(raw.player.x) ? raw.player.x : 0;
    let pz = Number.isFinite(raw.player.z) ? raw.player.z : 0;
    let py = typeof raw.player.y === 'number' && Number.isFinite(raw.player.y) ? raw.player.y : 0;
    let activeInteriorBuildingId: string | null = null;
    let exteriorReturnPos: EverworldUiState['exteriorReturnPos'] = null;

    if (savedInteriorBld) {
      const archetype = getInteriorArchetype(savedInteriorBld, rescuedNpcs);
      const spec = getInteriorRoomSpec(archetype);
      const halfW = spec.width * 0.5;
      const halfD = spec.depth * 0.5;
      // If saved coordinates are outside room bounds, reset gently to interior entry spawn
      if (Math.abs(px) > halfW || Math.abs(pz) > halfD) {
        px = spec.entrySpawn.x;
        pz = spec.entrySpawn.z;
      } else {
        const clamped = resolveInteriorPlayerMovement(px, pz, 0, 0, spec);
        px = clamped.x;
        pz = clamped.z;
      }
      py = 0;
      activeInteriorBuildingId = savedInteriorBld.id;

      const rawRet = raw.exteriorReturnPos;
      const maxCoord = TerrainEngine.WORLD_MAX - 1;
      if (
        rawRet &&
        Number.isFinite(rawRet.x) &&
        Number.isFinite(rawRet.z) &&
        Math.abs(rawRet.x) <= maxCoord &&
        Math.abs(rawRet.z) <= maxCoord
      ) {
        exteriorReturnPos = {
          x: rawRet.x,
          y: Number.isFinite(rawRet.y) ? rawRet.y : TerrainEngine.getSurfaceHeight(rawRet.x, rawRet.z, roads),
          z: rawRet.z,
          facingAngle: Number.isFinite(rawRet.facingAngle) ? rawRet.facingAngle : 0,
        };
      } else {
        const safeExit = getSafeBuildingExitSpot(savedInteriorBld, buildings, roads);
        exteriorReturnPos = {
          x: safeExit.x,
          y: TerrainEngine.getSurfaceHeight(safeExit.x, safeExit.z, roads),
          z: safeExit.z,
          facingAngle: safeExit.facingAngle,
        };
      }
    } else {
      const maxCoord = TerrainEngine.WORLD_MAX - 1;
      if (raw.exteriorReturnPos && Number.isFinite(raw.exteriorReturnPos.x) && Number.isFinite(raw.exteriorReturnPos.z)) {
        // Recovering from a deleted/missing interior building: restore outdoor return spot
        px = raw.exteriorReturnPos.x;
        pz = raw.exteriorReturnPos.z;
      }
      if (Math.abs(px) > maxCoord || Math.abs(pz) > maxCoord) {
        px = 0;
        pz = 0;
      }
      const nearbyPlayerBlds = TerrainEngine.queryNearbyBuildings(px, pz, 12, buildings);
      const trappedPlayerBld = nearbyPlayerBlds.find((b) =>
        TerrainEngine.isPointInsideBuilding(px, pz, b, 0.25)
      );
      if (trappedPlayerBld) {
        [px, pz] = TerrainEngine.getSafeBuildingApproachSpot(trappedPlayerBld, buildings, roads, 0, 1.35);
      }
      const safePy = TerrainEngine.getSurfaceHeight(px, pz, roads);
      py =
        typeof raw.player.y === 'number' && Number.isFinite(raw.player.y) && raw.player.y >= safePy - 0.5
          ? raw.player.y
          : safePy;
    }
    const validEquippedTool =
      raw.player.equippedTool && (playerInv[raw.player.equippedTool] ?? 0) > 0
        ? raw.player.equippedTool
        : null;

    // Expand ecosystem grid non-destructively when migrating legacy 8x8 saves to 12x12
    let migratedLifeSim = raw.lifeSim;
    const expectedEcoCells = ECO_GRID_COLS * ECO_GRID_ROWS;
    if (migratedLifeSim && Array.isArray(migratedLifeSim.cells) && migratedLifeSim.cells.length < expectedEcoCells) {
      const existingByCenter = new Map(
        migratedLifeSim.cells.map((c) => [`${Math.round(c.centerX)},${Math.round(c.centerZ)}`, c])
      );
      const freshCells = EcosystemEngine.createInitialCells(buildings);
      const mergedCells = freshCells.map((fresh) => {
        const prevCell = existingByCenter.get(`${Math.round(fresh.centerX)},${Math.round(fresh.centerZ)}`);
        return prevCell ? { ...fresh, ...prevCell, key: fresh.key, gx: fresh.gx, gz: fresh.gz } : fresh;
      });
      migratedLifeSim = {
        ...migratedLifeSim,
        cells: mergedCells,
      };
    }

    // Deduplicate NPCs and wildlife by ID on load so repeated saves/migrations never duplicate entities
    const seenNpcIds = new Set<string>();
    const dedupedNpcs = rescuedNpcs
      .filter((n) => {
        if (!n?.id || seenNpcIds.has(n.id)) return false;
        seenNpcIds.add(n.id);
        return true;
      })
      .map((n) => {
        const needsMemTrim =
          Array.isArray(n.structuredMemories) && n.structuredMemories.length > 24;
        const needsChatTrim = Array.isArray(n.chatHistory) && n.chatHistory.length > 10;
        if (!needsMemTrim && !needsChatTrim) return n;
        return {
          ...n,
          ...(needsMemTrim ? { structuredMemories: n.structuredMemories!.slice(0, 24) } : {}),
          ...(needsChatTrim ? { chatHistory: n.chatHistory!.slice(-10) } : {}),
        };
      });
    const seenWildIds = new Set<string>();
    const dedupedWildlife = migratedWildlife.filter((w) => {
      if (!w?.id || seenWildIds.has(w.id)) return false;
      seenWildIds.add(w.id);
      return true;
    });

    // Ensure every SettlementRegion has a preserved or initialized regional market baseline
    const regionsWithMarkets = regions.map((reg) => ({
      ...reg,
      market: reg.market ?? createRegionalMarketBaseline(reg),
    }));

    const economyWithLedger = {
      ...raw.economy,
      lastCaravanSettlementKeys: Array.isArray(raw.economy?.lastCaravanSettlementKeys)
        ? raw.economy.lastCaravanSettlementKeys.slice(-24)
        : [],
    };

    const baseMigrated: EverworldUiState = {
      ...raw,
      isLoaded: true,
      hasExistingSave: true,
      isPaused: false,
      placementType: null,
      activeSheet: WorldSheet.NONE,
      activeInteriorBuildingId,
      exteriorReturnPos,
      selectedTarget: null,
      regions: regionsWithMarkets,
      economy: economyWithLedger,
      buildings,
      roads,
      quests,
      npcs: dedupedNpcs,
      lifeSim: migratedLifeSim,
      graphicsQuality: raw.graphicsQuality || GraphicsQualityPreset.HIGH,
      cameraSensitivity: raw.cameraSensitivity || 1.0,
      unlockedTechIds: raw.unlockedTechIds || [],
      chronicle: sanitizedChronicle,
      discoveredRegionIds: raw.discoveredRegionIds || ['reg_everdale'],
      discoveredWildlifeKinds: raw.discoveredWildlifeKinds || [],
      wildlife: dedupedWildlife,
      player: {
        ...raw.player,
        x: px,
        z: pz,
        y: py,
        equippedTool: validEquippedTool,
        inventory: playerInv,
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
    const normalizedHours =
      typeof gameHours === 'number' && Number.isFinite(gameHours) && gameHours >= 0
        ? Math.floor(gameHours)
        : gameHours;
    const res = LivingMythosOrchestrator.advanceWorldTime(state, {
      gameHours: normalizedHours,
      maxHours: MAX_OFFLINE_GAME_HOURS,
      bypassPause: true,
      ignoreFreeze: true,
      replenishMinerals: true,
    });
    return {
      state: {
        ...res.state,
        offlineSummary: res.simulatedHours > 0 ? res.summary : null,
        isLoaded: true,
        hasExistingSave: true,
      },
      summary: res.summary,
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
