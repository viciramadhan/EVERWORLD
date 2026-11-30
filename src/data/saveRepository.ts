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
import { ObjectRepairEngine } from '../engine/objectRepairEngine';
import { TechAndPoliticsEngine } from '../engine/techAndPoliticsEngine';
import { TerrainEngine } from '../engine/terrainEngine';

const WORLD_SAVE_KEY = 'everworld_world_save';
const WORLD_SAVE_BAK_KEY = 'everworld_world_save_bak';
const ARCHITECT_LOG_KEY = 'everworld_world_architect';
const ARCHITECT_LOG_BAK_KEY = 'everworld_world_architect_bak';
const SCHEMA_VERSION = 7;

const MAX_OFFLINE_GAME_HOURS = 24;
const REAL_SECONDS_PER_OFFLINE_GAME_HOUR = 30;

interface SaveEnvelope {
  schemaVersion: number;
  savedAtMs: number;
  state: EverworldUiState;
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
  if (dayRolled && Math.random() < 0.35) {
    const weathers = Object.values(WeatherType);
    weather = weathers[Math.floor(Math.random() * weathers.length)];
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
      return (
        Boolean(localStorage.getItem(WORLD_SAVE_KEY)) ||
        Boolean(localStorage.getItem(WORLD_SAVE_BAK_KEY))
      );
    } catch {
      return false;
    }
  },

  saveWorld(state: EverworldUiState): void {
    try {
      const now = Date.now();
      const snapshot: EverworldUiState = {
        ...state,
        lastSavedTimestamp: now,
        statusToast: null,
        selectedTarget: null,
        activeInteriorBuildingId: null,
      };
      const envelope: SaveEnvelope = {
        schemaVersion: SCHEMA_VERSION,
        savedAtMs: now,
        state: snapshot,
      };
      const prev = localStorage.getItem(WORLD_SAVE_KEY);
      if (prev) localStorage.setItem(WORLD_SAVE_BAK_KEY, prev);
      localStorage.setItem(WORLD_SAVE_KEY, JSON.stringify(envelope));

      const prevArch = localStorage.getItem(ARCHITECT_LOG_KEY);
      if (prevArch) localStorage.setItem(ARCHITECT_LOG_BAK_KEY, prevArch);
      localStorage.setItem(ARCHITECT_LOG_KEY, JSON.stringify(state.architect));
    } catch {
      // Ignore storage quota issues
    }
  },

  loadWorld(): { state: EverworldUiState; summary: OfflineSimulationSummary | null } | null {
    try {
      const raw =
        localStorage.getItem(WORLD_SAVE_KEY) || localStorage.getItem(WORLD_SAVE_BAK_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SaveEnvelope;
      if (!parsed || !parsed.state || parsed.schemaVersion < 1) return null;

      const loaded = this.migrateState(parsed.state);
      TerrainEngine.configure(loaded.worldConfig);

      const elapsedMs = Math.max(0, Date.now() - (parsed.savedAtMs || loaded.lastSavedTimestamp));
      const elapsedSec = elapsedMs / 1000;
      const simulatedGameHours = Math.min(
        MAX_OFFLINE_GAME_HOURS,
        Math.floor(elapsedSec / REAL_SECONDS_PER_OFFLINE_GAME_HOUR)
      );

      if (simulatedGameHours >= 1) {
        return this.runBoundedOfflineCatchup(loaded, simulatedGameHours);
      }
      return {
        state: {
          ...loaded,
          isLoaded: true,
          hasExistingSave: true,
        },
        summary: null,
      };
    } catch {
      return null;
    }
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
    return LifeSimulationKernel.ensureLifeSimState(baseMigrated);
  },

  runBoundedOfflineCatchup(
    state: EverworldUiState,
    gameHours: number
  ): { state: EverworldUiState; summary: OfflineSimulationSummary } {
    let cur = LifeSimulationKernel.ensureLifeSimState(state);
    const startFood = cur.economy.foodSupply;
    const startWood = cur.economy.woodSupply;
    const startStone = cur.economy.stoneSupply;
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

    let foodGain = 0;
    let woodGain = 0;
    let stoneGain = 0;
    let treasuryGain = 0;
    let totalBirths = 0;
    let totalDeaths = 0;
    let totalGraves = 0;
    let totalSeeds = 0;
    let totalDisasters = 0;

    for (let h = 0; h < steps; h++) {
      const farmers = Math.max(1, cur.npcs.filter((n) => n.occupation === 'FARMER').length);
      const woodcutters = Math.max(1, cur.npcs.filter((n) => n.occupation === 'WOODCUTTER').length);
      const miners = Math.max(1, cur.npcs.filter((n) => n.occupation === 'MINER').length);
      const merchants = cur.npcs.filter((n) => n.occupation === 'MERCHANT').length;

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

      foodGain += farmers * 2;
      woodGain += woodcutters * 1;
      stoneGain += miners * 1;
      treasuryGain += merchants * 5;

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
          foodSupply: startFood + foodGain,
          woodSupply: startWood + woodGain,
          stoneSupply: startStone + stoneGain,
          treasury: cur.economy.treasury + treasuryGain,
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
      foodProduced: Math.max(0, cur.economy.foodSupply - startFood),
      woodProduced: Math.max(0, cur.economy.woodSupply - startWood),
      stoneProduced: Math.max(0, cur.economy.stoneSupply - startStone),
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
    } catch {
      // Ignore
    }
  },
};
