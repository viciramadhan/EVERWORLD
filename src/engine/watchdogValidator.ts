import { HumanLifecycleStage } from '../model/lifeModels';
import { EverworldUiState } from '../model/worldModels';
import { clamp, computeDominanceIndex } from './livingMythosMath';
import { TerrainEngine } from './terrainEngine';

export interface WatchdogCheckResult {
  state: EverworldUiState;
  anomaliesFixed: number;
  notes: string[];
}

/**
 * WP-11: Daily 00:00 EW WatchdogValidator.
 * Repairs NaN/negative/trapped state and enforces dead NPC & extinct species non-resurrection invariants.
 */
export const WatchdogValidator = {
  runDailyValidation(state: EverworldUiState): WatchdogCheckResult {
    let anomaliesFixed = 0;
    const notes: string[] = [];

    // 1. Collect all permanently dead NPC IDs from cemetery + LivingMythos dead registry
    const cemeteryDeadIds = (state.lifeSim?.cemetery.deceasedRecords ?? []).map((r) => r.id);
    const deadSet = new Set<string>([
      ...(state.livingMythos?.deadNpcRegistry ?? []),
      ...cemeteryDeadIds,
    ]);

    // 2. Purge any zombie NPCs and fix NaN / trapped coordinates on live NPCs
    const seenNpcIds = new Set<string>();
    const cleanNpcs = state.npcs
      .filter((npc) => {
        if (deadSet.has(npc.id)) {
          anomaliesFixed += 1;
          notes.push(`Purged zombie NPC ${npc.id}`);
          return false;
        }
        if ((npc.health ?? 100) <= 0 || npc.detailedLifeStage === HumanLifecycleStage.DECEASED) {
          deadSet.add(npc.id);
          return false;
        }
        if (seenNpcIds.has(npc.id)) {
          anomaliesFixed += 1;
          notes.push(`Removed duplicate NPC ID ${npc.id}`);
          return false;
        }
        seenNpcIds.add(npc.id);
        return true;
      })
      .map((npc) => {
        let nx = Number.isFinite(npc.x) ? npc.x : 18;
        let nz = Number.isFinite(npc.z) ? npc.z : 0;
        const nearbyBlds = TerrainEngine.queryNearbyBuildings(nx, nz, 12, state.buildings);
        const trapped = nearbyBlds.find((b) =>
          TerrainEngine.isPointInsideBuilding(nx, nz, b, 0.15)
        );
        if (trapped) {
          const [ex, ez] = TerrainEngine.getSafeBuildingApproachSpot(
            trapped,
            state.buildings,
            state.roads,
            0,
            1.1
          );
          nx = ex;
          nz = ez;
          anomaliesFixed += 1;
          notes.push(`Rescued NPC ${npc.id} trapped inside ${trapped.id}`);
        }
        const ny = TerrainEngine.getSurfaceHeight(nx, nz, state.roads);
        const energy = clamp(Number.isFinite(npc.energy) ? npc.energy : 80, 0, 100);
        const hunger = clamp(Number.isFinite(npc.hunger) ? npc.hunger : 80, 0, 100);
        const social = clamp(Number.isFinite(npc.social) ? npc.social : 75, 0, 100);
        if (nx !== npc.x || nz !== npc.z || energy !== npc.energy || hunger !== npc.hunger) {
          if (!trapped) anomaliesFixed += 1;
        }
        return {
          ...npc,
          x: nx,
          z: nz,
          y: Number.isFinite(ny) ? ny : npc.y,
          energy,
          hunger,
          social,
        };
      });

    // 3. Enforce unique wildlife IDs and scrub invalid/extinct specimens
    const seenWildIds = new Set<string>();
    const extinctByReg = state.livingMythos?.extinctSpeciesByRegion ?? {};
    const mythosRegions = state.livingMythos?.regions ?? [];

    const cleanWildlife = state.wildlife.filter((w) => {
      if (w.health <= 0 || !Number.isFinite(w.x) || !Number.isFinite(w.z)) {
        anomaliesFixed += 1;
        notes.push(`Cleaned invalid wildlife ${w.id}`);
        return false;
      }
      if (seenWildIds.has(w.id)) {
        anomaliesFixed += 1;
        notes.push(`Removed duplicate wildlife ${w.id}`);
        return false;
      }
      if (mythosRegions.length > 0) {
        let nearest = mythosRegions[0];
        let bestDist = Infinity;
        for (const r of mythosRegions) {
          const d = Math.hypot(w.x - r.centerX, w.z - r.centerZ);
          if (d < bestDist) {
            bestDist = d;
            nearest = r;
          }
        }
        const extinct = extinctByReg[nearest.regionId] ?? [];
        if (extinct.includes(w.kind)) {
          anomaliesFixed += 1;
          notes.push(`Blocked extinct species respawn ${w.kind} in ${nearest.regionId}`);
          return false;
        }
      }
      seenWildIds.add(w.id);
      return true;
    });

    // 4. Repair NaN/bounds on player & economy
    const cleanEconomy = {
      ...state.economy,
      foodSupply: Math.max(0, Number.isFinite(state.economy.foodSupply) ? state.economy.foodSupply : 0),
      woodSupply: Math.max(0, Number.isFinite(state.economy.woodSupply) ? state.economy.woodSupply : 0),
      stoneSupply: Math.max(0, Number.isFinite(state.economy.stoneSupply) ? state.economy.stoneSupply : 0),
      oreSupply: Math.max(0, Number.isFinite(state.economy.oreSupply) ? state.economy.oreSupply : 0),
      treasury: Math.max(0, Number.isFinite(state.economy.treasury) ? state.economy.treasury : 0),
    };

    const cleanMythos = state.livingMythos
      ? {
          ...state.livingMythos,
          deadNpcRegistry: Array.from(deadSet),
          regions: state.livingMythos.regions.map((reg) => {
            const res = {
              GODS: clamp(reg.resonance.GODS, 0, 100),
              UNDERWORLD: clamp(reg.resonance.UNDERWORLD, 0, 100),
              CELESTIAL: clamp(reg.resonance.CELESTIAL, 0, 100),
            };
            return {
              ...reg,
              resonance: res,
              dominanceIndex: computeDominanceIndex(res),
              macroEntityStubs: reg.macroEntityStubs.filter((s) => !deadSet.has(s.id)),
              macroPopulation: {
                ...reg.macroPopulation,
                npcCount: Math.max(0, reg.macroPopulation.npcCount),
                herbivoreCount: Math.max(0, reg.macroPopulation.herbivoreCount),
                predatorCount: Math.max(0, reg.macroPopulation.predatorCount),
                livestockCount: Math.max(0, reg.macroPopulation.livestockCount),
                foodReserve: Math.max(0, reg.macroPopulation.foodReserve),
              },
            };
          }),
          watchdogReport: {
            lastRunDay: state.time.day,
            anomaliesFixed,
            lastNotes: notes.slice(-8),
          },
        }
      : undefined;

    return {
      state: {
        ...state,
        npcs: cleanNpcs,
        wildlife: cleanWildlife,
        economy: cleanEconomy,
        livingMythos: cleanMythos,
      },
      anomaliesFixed,
      notes,
    };
  },
};
