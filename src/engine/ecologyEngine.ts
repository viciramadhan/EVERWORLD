import {
  MagicIntensity,
  WILDLIFE_KIND_META,
  WildlifeAnimState,
  WildlifeBehaviorState,
  WildlifeCategory,
  WildlifeEntity,
  WildlifeKind,
  WorldConfig,
  WorldType,
} from '../model/blueprintModels';
import { Building, WeatherType } from '../model/worldModels';
import { AnimalLifecycleStage, DiseaseStage } from '../model/lifeModels';
import { initializeAnimalDefaults } from './AnimalLifeEngine';
import { SeededRandom, hashString } from './prng';
import { TerrainBiome, TerrainEngine } from './terrainEngine';

interface SpeciesSpawnPlan {
  kind: WildlifeKind;
  count: number;
  anchorX: number;
  anchorZ: number;
  spreadRadius: number;
  herdId: string | null;
  ownerId?: string | null;
  preferredBiomes?: TerrainBiome[];
}

function createEntity(
  id: string,
  kind: WildlifeKind,
  x: number,
  z: number,
  rng: SeededRandom,
  herdId: string | null,
  ownerId: string | null = null
): WildlifeEntity {
  const meta = WILDLIFE_KIND_META[kind];
  const h = TerrainEngine.getHeight(x, z);
  const raw: WildlifeEntity = {
    id,
    kind,
    category: meta.category,
    x,
    z,
    y: h,
    targetX: x + (rng.nextFloat() - 0.5) * 10,
    targetZ: z + (rng.nextFloat() - 0.5) * 10,
    facingDeg: rng.nextFloat() * 360,
    health: meta.maxHealth,
    maxHealth: meta.maxHealth,
    stamina: 100,
    habitat: meta.habitat,
    herdId,
    ownerId,
    behaviorState: ownerId ? 'FOLLOW_OWNER' : meta.category === WildlifeCategory.DOMESTIC ? 'GRAZE' : 'WANDER',
    animState: 'IDLE',
    stateTimer: 1.5 + rng.nextFloat() * 4.0,
    ageDays: 30 + Math.floor(rng.nextFloat() * 240),
  };
  return initializeAnimalDefaults(raw, Number.parseInt(id.replace(/\D/g, ''), 10) || 1);
}

function findValidSpot(
  rng: SeededRandom,
  anchorX: number,
  anchorZ: number,
  spreadRadius: number,
  buildings: Building[],
  preferredBiomes?: TerrainBiome[]
): [number, number] | null {
  const minB = TerrainEngine.WORLD_MIN + 4;
  const maxB = TerrainEngine.WORLD_MAX - 4;
  for (let i = 0; i < 60; i++) {
    const ang = rng.nextFloat() * Math.PI * 2;
    const rad = Math.sqrt(rng.nextFloat()) * spreadRadius;
    const x = Math.max(minB, Math.min(maxB, anchorX + Math.cos(ang) * rad));
    const z = Math.max(minB, Math.min(maxB, anchorZ + Math.sin(ang) * rad));
    const h = TerrainEngine.getHeight(x, z);
    if (h < TerrainEngine.WATER_LEVEL + 0.45) continue;
    const nearbyBlds = TerrainEngine.queryNearbyBuildings(x, z, 12, buildings);
    if (nearbyBlds.some((b) => TerrainEngine.isPointInsideBuilding(x, z, b, 1.4))) continue;
    if (preferredBiomes && preferredBiomes.length > 0 && i < 40) {
      const b = TerrainEngine.getBiome(x, z);
      if (!preferredBiomes.includes(b)) continue;
    }
    return [x, z];
  }
  return null;
}

export const EcologyEngine = {
  spawnInitialWildlife(config: WorldConfig, buildings: Building[]): WildlifeEntity[] {
    const rng = new SeededRandom(hashString(config.worldName) + 9012);
    const list: WildlifeEntity[] = [];

    const plans: SpeciesSpawnPlan[] = [
      // Domestic pastures around Everdale & Oakhaven
      { kind: WildlifeKind.COW, count: 3, anchorX: 8, anchorZ: 15, spreadRadius: 12, herdId: 'herd_cattle_everdale' },
      { kind: WildlifeKind.BULL, count: 1, anchorX: 9, anchorZ: 16, spreadRadius: 8, herdId: 'herd_cattle_everdale' },
      { kind: WildlifeKind.ALPACA, count: 3, anchorX: 28, anchorZ: 14, spreadRadius: 14, herdId: 'herd_alpaca_east' },
      { kind: WildlifeKind.DONKEY, count: 2, anchorX: -18, anchorZ: 8, spreadRadius: 15, herdId: 'herd_caravan_west' },
      { kind: WildlifeKind.HORSE, count: 2, anchorX: 16, anchorZ: -20, spreadRadius: 16, herdId: 'herd_horses_north' },
      { kind: WildlifeKind.WHITE_HORSE, count: 1, anchorX: 14, anchorZ: -14, spreadRadius: 10, herdId: 'herd_horses_north' },

      // Sunmeadow southeastern ranching pastures
      { kind: WildlifeKind.COW, count: 3, anchorX: 96, anchorZ: 78, spreadRadius: 14, herdId: 'herd_cattle_sunmeadow', preferredBiomes: [TerrainBiome.VALLEY] },
      { kind: WildlifeKind.BULL, count: 1, anchorX: 98, anchorZ: 76, spreadRadius: 9, herdId: 'herd_cattle_sunmeadow', preferredBiomes: [TerrainBiome.VALLEY] },
      { kind: WildlifeKind.ALPACA, count: 3, anchorX: 66, anchorZ: 88, spreadRadius: 14, herdId: 'herd_alpaca_sunmeadow', preferredBiomes: [TerrainBiome.VALLEY, TerrainBiome.FOREST] },
      { kind: WildlifeKind.HORSE, count: 2, anchorX: 86, anchorZ: 54, spreadRadius: 16, herdId: 'herd_horses_sunmeadow', preferredBiomes: [TerrainBiome.VALLEY] },
      { kind: WildlifeKind.WHITE_HORSE, count: 1, anchorX: 88, anchorZ: 56, spreadRadius: 12, herdId: 'herd_horses_sunmeadow', preferredBiomes: [TerrainBiome.VALLEY] },

      // Coralbay coastal pack animals & town companions
      { kind: WildlifeKind.DONKEY, count: 2, anchorX: -82, anchorZ: 78, spreadRadius: 14, herdId: 'herd_donkey_coralbay', preferredBiomes: [TerrainBiome.BEACH, TerrainBiome.VALLEY] },
      { kind: WildlifeKind.SHIBA_INU, count: 1, anchorX: -94, anchorZ: 90, spreadRadius: 8, herdId: null, ownerId: null },
      { kind: WildlifeKind.HUSKY, count: 1, anchorX: 114, anchorZ: -88, spreadRadius: 8, herdId: null, ownerId: null },

      // Settlement Companions near spawn & Everdale well
      { kind: WildlifeKind.HUSKY, count: 1, anchorX: 4, anchorZ: 3, spreadRadius: 6, herdId: null, ownerId: 'hero' },
      { kind: WildlifeKind.SHIBA_INU, count: 2, anchorX: 19, anchorZ: 3, spreadRadius: 10, herdId: null, ownerId: null },

      // Outer-Continent Wildlife Herds (5x Mega World Expansion)
      { kind: WildlifeKind.STAG, count: 3, anchorX: -95, anchorZ: -330, spreadRadius: 34, herdId: 'herd_nordwatch_stag', preferredBiomes: [TerrainBiome.HIGHLAND, TerrainBiome.MOUNTAIN, TerrainBiome.FOREST] },
      { kind: WildlifeKind.WOLF, count: 2, anchorX: 120, anchorZ: -410, spreadRadius: 32, herdId: 'pack_nordwatch_wolf', preferredBiomes: [TerrainBiome.MOUNTAIN, TerrainBiome.HIGHLAND] },
      { kind: WildlifeKind.DEER, count: 4, anchorX: -275, anchorZ: -65, spreadRadius: 42, herdId: 'herd_west_forest_deer', preferredBiomes: [TerrainBiome.FOREST, TerrainBiome.VALLEY] },
      { kind: WildlifeKind.HORSE, count: 3, anchorX: -390, anchorZ: 105, spreadRadius: 32, herdId: 'herd_westport_horse', preferredBiomes: [TerrainBiome.VALLEY, TerrainBiome.BEACH] },
      { kind: WildlifeKind.COW, count: 4, anchorX: 315, anchorZ: 315, spreadRadius: 34, herdId: 'herd_dawnhaven_cattle', preferredBiomes: [TerrainBiome.VALLEY] },
      { kind: WildlifeKind.ALPACA, count: 3, anchorX: 425, anchorZ: 145, spreadRadius: 32, herdId: 'herd_dawnhaven_alpaca', preferredBiomes: [TerrainBiome.VALLEY, TerrainBiome.HIGHLAND] },
      { kind: WildlifeKind.FOX, count: 3, anchorX: 290, anchorZ: -290, spreadRadius: 38, herdId: 'herd_emberhold_fox', preferredBiomes: [TerrainBiome.HIGHLAND, TerrainBiome.FOREST] },

      // Wild Forest, Rainforest (Veridia) & Highland ecosystems
      {
        kind: WildlifeKind.DEER,
        count: 4,
        anchorX: -24,
        anchorZ: -26,
        spreadRadius: 24,
        herdId: 'herd_deer_forest',
        preferredBiomes: [TerrainBiome.FOREST, TerrainBiome.VALLEY],
      },
      {
        kind: WildlifeKind.DEER,
        count: 4,
        anchorX: -84,
        anchorZ: -64,
        spreadRadius: 26,
        herdId: 'herd_deer_veridia',
        preferredBiomes: [TerrainBiome.FOREST, TerrainBiome.VALLEY],
      },
      {
        kind: WildlifeKind.STAG,
        count: 2,
        anchorX: -26,
        anchorZ: -32,
        spreadRadius: 22,
        herdId: 'herd_deer_forest',
        preferredBiomes: [TerrainBiome.FOREST, TerrainBiome.HIGHLAND],
      },
      {
        kind: WildlifeKind.STAG,
        count: 2,
        anchorX: -112,
        anchorZ: -68,
        spreadRadius: 22,
        herdId: 'herd_deer_veridia',
        preferredBiomes: [TerrainBiome.FOREST, TerrainBiome.HIGHLAND],
      },
      {
        kind: WildlifeKind.FOX,
        count: 3,
        anchorX: -14,
        anchorZ: 24,
        spreadRadius: 28,
        herdId: null,
        preferredBiomes: [TerrainBiome.FOREST, TerrainBiome.VALLEY],
      },
      {
        kind: WildlifeKind.FOX,
        count: 2,
        anchorX: -72,
        anchorZ: 68,
        spreadRadius: 24,
        herdId: null,
        preferredBiomes: [TerrainBiome.FOREST, TerrainBiome.BEACH, TerrainBiome.VALLEY],
      },
      {
        kind: WildlifeKind.WOLF,
        count: 3,
        anchorX: 48,
        anchorZ: -34,
        spreadRadius: 26,
        herdId: 'pack_wolf_highland',
        preferredBiomes: [TerrainBiome.HIGHLAND, TerrainBiome.MOUNTAIN, TerrainBiome.FOREST],
      },
      {
        kind: WildlifeKind.WOLF,
        count: 3,
        anchorX: 102,
        anchorZ: -68,
        spreadRadius: 26,
        herdId: 'pack_wolf_frostpeak',
        preferredBiomes: [TerrainBiome.MOUNTAIN, TerrainBiome.HIGHLAND],
      },
      // Frontier Region 9: Hutan Purba Greenheart (-178, 8) deep woodland wildlife
      {
        kind: WildlifeKind.DEER,
        count: 4,
        anchorX: -188,
        anchorZ: -12,
        spreadRadius: 28,
        herdId: 'herd_deer_greenheart',
        preferredBiomes: [TerrainBiome.FOREST, TerrainBiome.VALLEY],
      },
      {
        kind: WildlifeKind.STAG,
        count: 2,
        anchorX: -196,
        anchorZ: 18,
        spreadRadius: 24,
        herdId: 'herd_deer_greenheart',
        preferredBiomes: [TerrainBiome.FOREST],
      },
      {
        kind: WildlifeKind.FOX,
        count: 3,
        anchorX: -162,
        anchorZ: 22,
        spreadRadius: 24,
        herdId: null,
        preferredBiomes: [TerrainBiome.FOREST, TerrainBiome.VALLEY],
      },
      // Frontier Region 10: Dataran Tinggi Silverpeak (176, -12) alpine predators & stags
      {
        kind: WildlifeKind.WOLF,
        count: 3,
        anchorX: 196,
        anchorZ: -28,
        spreadRadius: 24,
        herdId: 'pack_wolf_silverpeak',
        preferredBiomes: [TerrainBiome.MOUNTAIN, TerrainBiome.HIGHLAND],
      },
      {
        kind: WildlifeKind.STAG,
        count: 2,
        anchorX: 158,
        anchorZ: 14,
        spreadRadius: 22,
        herdId: 'herd_stag_silverpeak',
        preferredBiomes: [TerrainBiome.HIGHLAND, TerrainBiome.FOREST],
      },
      {
        kind: WildlifeKind.ALPACA,
        count: 3,
        anchorX: 162,
        anchorZ: -26,
        spreadRadius: 18,
        herdId: 'herd_alpaca_silverpeak',
        preferredBiomes: [TerrainBiome.HIGHLAND, TerrainBiome.MOUNTAIN],
      },
      // Frontier Region 11: Kota Dagang Solhaven (10, 174) trade horses, ranch herds & companions
      {
        kind: WildlifeKind.HORSE,
        count: 3,
        anchorX: 34,
        anchorZ: 170,
        spreadRadius: 18,
        herdId: 'herd_horses_solhaven',
        preferredBiomes: [TerrainBiome.VALLEY],
      },
      {
        kind: WildlifeKind.WHITE_HORSE,
        count: 1,
        anchorX: 32,
        anchorZ: 174,
        spreadRadius: 12,
        herdId: 'herd_horses_solhaven',
        preferredBiomes: [TerrainBiome.VALLEY],
      },
      {
        kind: WildlifeKind.COW,
        count: 3,
        anchorX: -14,
        anchorZ: 196,
        spreadRadius: 16,
        herdId: 'herd_cattle_solhaven',
        preferredBiomes: [TerrainBiome.VALLEY],
      },
      {
        kind: WildlifeKind.DONKEY,
        count: 2,
        anchorX: 20,
        anchorZ: 154,
        spreadRadius: 14,
        herdId: 'herd_caravan_solhaven',
        preferredBiomes: [TerrainBiome.VALLEY],
      },
      { kind: WildlifeKind.SHIBA_INU, count: 1, anchorX: 12, anchorZ: 178, spreadRadius: 8, herdId: null, ownerId: null },
    ];

    if (config.worldType !== WorldType.REALISTIC && config.magicRule !== MagicIntensity.LOW) {
      const wispCount = config.worldType === WorldType.FANTASY ? 4 : 2;
      plans.push(
        {
          kind: WildlifeKind.SPIRIT_WISP,
          count: wispCount,
          anchorX: 2,
          anchorZ: -34,
          spreadRadius: 26,
          herdId: null,
        },
        {
          kind: WildlifeKind.SPIRIT_WISP,
          count: 2,
          anchorX: -102,
          anchorZ: -78,
          spreadRadius: 22,
          herdId: null,
        },
        {
          kind: WildlifeKind.SPIRIT_WISP,
          count: 2,
          anchorX: -204,
          anchorZ: -24,
          spreadRadius: 18,
          herdId: null,
        }
      );
    }

    let idSeq = 1;
    for (const plan of plans) {
      for (let c = 0; c < plan.count; c++) {
        const spot = findValidSpot(
          rng,
          plan.anchorX,
          plan.anchorZ,
          plan.spreadRadius,
          buildings,
          plan.preferredBiomes
        );
        if (!spot) continue;
        list.push(
          createEntity(
            `wild_${plan.kind.toLowerCase()}_${idSeq++}`,
            plan.kind,
            spot[0],
            spot[1],
            rng,
            plan.herdId,
            plan.ownerId ?? null
          )
        );
      }
    }

    return list;
  },

  stepWildlife(
    wildlife: WildlifeEntity[],
    buildings: Building[],
    playerX: number,
    playerZ: number,
    playerSprinting: boolean,
    playerCrouching: boolean,
    weather: WeatherType,
    dtSeconds: number
  ): WildlifeEntity[] {
    const dt = Math.min(2.0, Math.max(0.05, dtSeconds));
    const speedScale = weather === WeatherType.BADAI_PETIR ? 0.65 : 1.0;
    const alertDist = playerCrouching ? 2.6 : playerSprinting ? 10.5 : 6.0;

    // Pre-index wolves and herd centers cleanly without heavy allocation
    const wolves = wildlife.filter(
      (a) =>
        a.kind === WildlifeKind.WOLF &&
        a.health > 0 &&
        a.lifecycleStage !== AnimalLifecycleStage.DEAD &&
        a.lifecycleStage !== AnimalLifecycleStage.DECOMPOSING
    );
    const prey = wildlife.filter(
      (a) =>
        (a.kind === WildlifeKind.DEER || a.kind === WildlifeKind.FOX) &&
        a.health > 0 &&
        a.lifecycleStage !== AnimalLifecycleStage.DEAD &&
        a.lifecycleStage !== AnimalLifecycleStage.DECOMPOSING
    );

    // O(N) spatial hash grid for natural herd separation (no overlapping animals)
    const WILD_CELL = 4.0;
    const wildGrid = new Map<number, WildlifeEntity[]>();
    const wCellKey = (cx: number, cz: number): number => (cx + 256) * 1024 + (cz + 256);
    for (let i = 0; i < wildlife.length; i++) {
      const a = wildlife[i];
      if (
        a.health <= 0 ||
        a.lifecycleStage === AnimalLifecycleStage.DEAD ||
        a.lifecycleStage === AnimalLifecycleStage.DECOMPOSING
      ) {
        continue;
      }
      const key = wCellKey(Math.floor(a.x / WILD_CELL), Math.floor(a.z / WILD_CELL));
      let bucket = wildGrid.get(key);
      if (!bucket) {
        bucket = [];
        wildGrid.set(key, bucket);
      }
      bucket.push(a);
    }

    return wildlife.map((w, idx) => {
      if (
        w.health <= 0 ||
        w.lifecycleStage === AnimalLifecycleStage.DEAD ||
        w.lifecycleStage === AnimalLifecycleStage.DECOMPOSING
      ) {
        return {
          ...w,
          behaviorState: 'REST',
          animState: 'DEATH',
          targetX: w.x,
          targetZ: w.z,
        };
      }

      const wRng = new SeededRandom(
        hashString(w.id) ^
          (Math.round(w.x * 13) * 31 + Math.round(w.z * 17) * 53 + Math.round(w.stateTimer * 100) + idx)
      );
      const distToPlayer = Math.hypot(w.x - playerX, w.z - playerZ);

      // 3-Tier Distance LOD:
      // 1. Far (> 64m): minimal statistical drift
      if (distToPlayer > 64) {
        if (wRng.nextFloat() < 0.04) {
          const ang = wRng.nextFloat() * Math.PI * 2;
          const lim = TerrainEngine.WORLD_HALF_EXTENT - 4;
          const nx = Math.max(-lim, Math.min(lim, w.x + Math.cos(ang) * 1.6));
          const nz = Math.max(-lim, Math.min(lim, w.z + Math.sin(ang) * 1.6));
          const nh = TerrainEngine.getHeight(nx, nz);
          if (nh > TerrainEngine.WATER_LEVEL + 0.35) {
            return {
              ...w,
              x: nx,
              z: nz,
              y: nh,
              behaviorState: 'WANDER',
              animState: 'WALK',
            };
          }
        }
        return w;
      }

      const meta = WILDLIFE_KIND_META[w.kind];
      let nextState: WildlifeBehaviorState = w.behaviorState;
      let nextTimer = Math.max(0, w.stateTimer - dt);
      let nextStamina = Math.min(100, w.stamina + 4.5 * dt);
      let tx = w.targetX;
      let tz = w.targetZ;
      let speedMult =
        speedScale * (w.diseaseState?.stage === DiseaseStage.INFECTED ? 0.58 : 1.0);
      let nextAnim: WildlifeAnimState = w.animState;

      // Companion follow/patrol logic (Husky & Shiba Inu)
      if (w.category === WildlifeCategory.COMPANION) {
        const nearestWolf = wolves.find((wolf) => Math.hypot(wolf.x - w.x, wolf.z - w.z) < 12);
        if (nearestWolf) {
          nextState = 'DEFEND';
          tx = nearestWolf.x;
          tz = nearestWolf.z;
          speedMult = 1.25;
          nextAnim = Math.hypot(tx - w.x, tz - w.z) < 2.4 ? 'ATTACK' : 'RUN';
        } else if (w.ownerId === 'hero') {
          if (distToPlayer > 14) {
            nextState = 'FOLLOW_OWNER';
            tx = playerX + (Math.cos(w.facingDeg) * 2.2);
            tz = playerZ + (Math.sin(w.facingDeg) * 2.2);
            speedMult = 1.45;
            nextAnim = 'RUN';
          } else if (distToPlayer > 4.2) {
            nextState = 'FOLLOW_OWNER';
            tx = playerX - 1.8;
            tz = playerZ + 1.8;
            speedMult = 1.05;
            nextAnim = 'WALK';
          } else {
            nextState = nextTimer <= 0 ? 'IDLE' : w.behaviorState === 'REST' ? 'REST' : 'IDLE';
            if (nextTimer <= 0) nextTimer = 2.5 + wRng.nextFloat() * 3.0;
            tx = w.x;
            tz = w.z;
            nextAnim = nextState === 'REST' ? 'REST' : 'IDLE';
          }
        } else {
          // Village patrol / rest
          if (nextTimer <= 0) {
            nextTimer = 3.0 + wRng.nextFloat() * 5.0;
            const roll = wRng.nextFloat();
            if (roll < 0.35) {
              nextState = 'IDLE';
              tx = w.x;
              tz = w.z;
            } else if (roll < 0.55) {
              nextState = 'REST';
              tx = w.x;
              tz = w.z;
            } else {
              nextState = 'WANDER';
              const ang = wRng.nextFloat() * Math.PI * 2;
              const lim = TerrainEngine.WORLD_HALF_EXTENT - 6;
              tx = Math.max(-lim, Math.min(lim, w.x + Math.cos(ang) * 9));
              tz = Math.max(-lim, Math.min(lim, w.z + Math.sin(ang) * 9));
            }
          }
        }
      } else if (w.kind === WildlifeKind.WOLF) {
        // Wolf predator AI: chase -> rest/retreat -> patrol hunt
        const targetPrey = prey.find((p) => Math.hypot(p.x - w.x, p.z - w.z) < 16);
        if (w.stamina < 22) {
          nextState = 'RETREAT';
          nextAnim = 'REST';
          nextTimer = 4.0;
          tx = w.x;
          tz = w.z;
        } else if (targetPrey && distToPlayer < 45) {
          const pd = Math.hypot(targetPrey.x - w.x, targetPrey.z - w.z);
          nextState = 'CHASE';
          tx = targetPrey.x;
          tz = targetPrey.z;
          speedMult = 1.45;
          nextStamina = Math.max(0, w.stamina - 9 * dt);
          nextAnim = pd < 2.2 ? 'ATTACK' : 'RUN';
        } else if (distToPlayer < 6.5 && !playerCrouching) {
          // Alert stance if player stands right beside wolf
          nextState = 'DEFEND';
          tx = w.x;
          tz = w.z;
          nextAnim = 'IDLE';
        } else {
          if (nextTimer <= 0 || Math.hypot(tx - w.x, tz - w.z) < 1.2) {
            nextTimer = 3.5 + wRng.nextFloat() * 4.5;
            nextState = wRng.nextFloat() < 0.3 ? 'REST' : 'HUNT';
            if (nextState === 'HUNT') {
              const ang = wRng.nextFloat() * Math.PI * 2;
              const lim = TerrainEngine.WORLD_HALF_EXTENT - 5;
              tx = Math.max(-lim, Math.min(lim, w.x + Math.cos(ang) * 16));
              tz = Math.max(-lim, Math.min(lim, w.z + Math.sin(ang) * 16));
            } else {
              tx = w.x;
              tz = w.z;
            }
          }
        }
      } else if (w.kind === WildlifeKind.BULL || w.kind === WildlifeKind.STAG) {
        // Territorial defender: stands ground or defends when player sprints super close
        const closeWolf = wolves.find((wolf) => Math.hypot(wolf.x - w.x, wolf.z - w.z) < 11);
        if (closeWolf) {
          nextState = 'DEFEND';
          tx = closeWolf.x;
          tz = closeWolf.z;
          speedMult = 1.25;
          nextAnim = Math.hypot(tx - w.x, tz - w.z) < 2.4 ? 'ATTACK' : 'RUN';
        } else if (distToPlayer < 4.5 && playerSprinting) {
          nextState = 'DEFEND';
          tx = playerX;
          tz = playerZ;
          speedMult = 0.7;
          nextAnim = distToPlayer < 2.4 ? 'ATTACK' : 'WALK';
        } else if (nextTimer <= 0 || Math.hypot(tx - w.x, tz - w.z) < 1.0) {
          nextTimer = 3.0 + wRng.nextFloat() * 5.0;
          const roll = wRng.nextFloat();
          nextState = roll < 0.45 ? 'GRAZE' : roll < 0.75 ? 'WANDER' : 'IDLE';
          if (nextState === 'WANDER') {
            const ang = wRng.nextFloat() * Math.PI * 2;
            const lim = TerrainEngine.WORLD_HALF_EXTENT - 5;
            tx = Math.max(-lim, Math.min(lim, w.x + Math.cos(ang) * 10));
            tz = Math.max(-lim, Math.min(lim, w.z + Math.sin(ang) * 10));
          } else {
            tx = w.x;
            tz = w.z;
          }
        }
      } else if (w.kind === WildlifeKind.SPIRIT_WISP) {
        if (Math.hypot(tx - w.x, tz - w.z) < 1.2 || nextTimer <= 0) {
          nextTimer = 3.0 + wRng.nextFloat() * 4.0;
          const ang = wRng.nextFloat() * Math.PI * 2;
          const lim = TerrainEngine.WORLD_HALF_EXTENT - 5;
          tx = Math.max(-lim, Math.min(lim, w.x + Math.cos(ang) * 10));
          tz = Math.max(-lim, Math.min(lim, w.z + Math.sin(ang) * 10));
        }
        nextState = 'WANDER';
        nextAnim = 'WALK';
      } else {
        // Herbivores & Foxes: flee predators / sprinting hero, otherwise graze, wander, rest
        const closeWolf = wolves.find((wolf) => Math.hypot(wolf.x - w.x, wolf.z - w.z) < 12);
        const scaredByHero =
          w.category === WildlifeCategory.WILD &&
          distToPlayer < alertDist;

        if (closeWolf || scaredByHero) {
          const threatX = closeWolf ? closeWolf.x : playerX;
          const threatZ = closeWolf ? closeWolf.z : playerZ;
          const awayAng = Math.atan2(w.z - threatZ, w.x - threatX);
          const fleeLim = TerrainEngine.WORLD_HALF_EXTENT - 4;
          tx = Math.max(-fleeLim, Math.min(fleeLim, w.x + Math.cos(awayAng) * 16));
          tz = Math.max(-fleeLim, Math.min(fleeLim, w.z + Math.sin(awayAng) * 16));
          speedMult = 1.65;
          nextState = 'FLEE';
          nextAnim = 'FLEE';
          nextTimer = 2.0;
          nextStamina = Math.max(0, w.stamina - 8 * dt);
        } else if (nextTimer <= 0 || (nextState === 'WANDER' && Math.hypot(tx - w.x, tz - w.z) < 1.1)) {
          nextTimer = 3.0 + wRng.nextFloat() * 5.5;
          const roll = wRng.nextFloat();
          if (roll < 0.36) {
            nextState = 'GRAZE';
            tx = w.x;
            tz = w.z;
          } else if (roll < 0.56) {
            nextState = 'REST';
            tx = w.x;
            tz = w.z;
          } else if (roll < 0.7) {
            nextState = 'IDLE';
            tx = w.x;
            tz = w.z;
          } else {
            nextState = 'WANDER';
            const ang = wRng.nextFloat() * Math.PI * 2;
            const radius =
              w.kind === WildlifeKind.HORSE || w.kind === WildlifeKind.WHITE_HORSE
                ? 14 + wRng.nextFloat() * 14
                : 6 + wRng.nextFloat() * 11;
            const wanderLim = TerrainEngine.WORLD_HALF_EXTENT - 5;
            const candX = Math.max(-wanderLim, Math.min(wanderLim, w.x + Math.cos(ang) * radius));
            const candZ = Math.max(-wanderLim, Math.min(wanderLim, w.z + Math.sin(ang) * radius));
            if (TerrainEngine.getHeight(candX, candZ) > TerrainEngine.WATER_LEVEL + 0.35) {
              tx = candX;
              tz = candZ;
            }
          }
        }
      }

      // Compute step motion
      const dx = tx - w.x;
      const dz = tz - w.z;
      const d = Math.hypot(dx, dz);

      if (
        d < 0.35 ||
        nextState === 'GRAZE' ||
        nextState === 'REST' ||
        nextState === 'IDLE' ||
        nextState === 'RETREAT'
      ) {
        const idleAnim: WildlifeAnimState =
          nextState === 'GRAZE'
            ? 'EAT'
            : nextState === 'REST' || nextState === 'RETREAT'
              ? 'REST'
              : nextAnim === 'ATTACK'
                ? 'ATTACK'
                : 'IDLE';
        return {
          ...w,
          targetX: w.x,
          targetZ: w.z,
          behaviorState: nextState,
          animState: idleAnim,
          stateTimer: nextTimer,
          stamina: nextStamina,
        };
      }

      const isGallop =
        nextState === 'FLEE' ||
        nextState === 'CHASE' ||
        (w.kind === WildlifeKind.HORSE && d > 10) ||
        (w.kind === WildlifeKind.WHITE_HORSE && d > 10) ||
        nextAnim === 'RUN';

      if (isGallop && speedMult < 1.25) speedMult = 1.35;

      // Subtle pairwise separation from nearby animals via spatial grid so herds never stack
      let sepX = 0;
      let sepZ = 0;
      const wcx = Math.floor(w.x / WILD_CELL);
      const wcz = Math.floor(w.z / WILD_CELL);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const bucket = wildGrid.get(wCellKey(wcx + ox, wcz + oz));
          if (!bucket) continue;
          for (let k = 0; k < bucket.length; k++) {
            const other = bucket[k];
            if (other.id === w.id) continue;
            const rx = w.x - other.x;
            const rz = w.z - other.z;
            const distSq = rx * rx + rz * rz;
            if (distSq < 1.65 * 1.65) {
              const dist = Math.sqrt(distSq);
              if (dist < 0.02) {
                const tieAng = ((idx * 67) % 360) * (Math.PI / 180);
                sepX += Math.cos(tieAng) * 0.65;
                sepZ += Math.sin(tieAng) * 0.65;
              } else {
                const push = (1 - dist / 1.65) * 0.85;
                sepX += (rx / dist) * push;
                sepZ += (rz / dist) * push;
              }
            }
          }
        }
      }

      const step = Math.min(d, meta.speed * speedMult * dt);
      let steerDx = (dx / d) * step + sepX * Math.min(0.6, dt);
      let steerDz = (dz / d) * step + sepZ * Math.min(0.6, dt);
      const steerMag = Math.hypot(steerDx, steerDz);
      if (steerMag > step * 1.15 && steerMag > 0.001) {
        steerDx = (steerDx / steerMag) * step * 1.15;
        steerDz = (steerDz / steerMag) * step * 1.15;
      }

      const lim = TerrainEngine.WORLD_HALF_EXTENT - 4;
      const isClear = (px: number, pz: number): { ok: boolean; h: number } => {
        const h = TerrainEngine.getHeight(px, pz);
        const nearbyBlds = TerrainEngine.queryNearbyBuildings(px, pz, 12, buildings);
        const ok =
          h >= TerrainEngine.WATER_LEVEL + 0.15 &&
          !nearbyBlds.some((b) => TerrainEngine.isPointInsideBuilding(px, pz, b, 0.5));
        return { ok, h };
      };

      let nx = Math.max(-lim, Math.min(lim, w.x + steerDx));
      let nz = Math.max(-lim, Math.min(lim, w.z + steerDz));
      let check = isClear(nx, nz);

      if (!check.ok) {
        // Smooth tangent detour (+60 deg then -60 deg) before giving up & idling
        const baseAng = Math.atan2(steerDz, steerDx);
        const altAngles = [baseAng + 1.05, baseAng - 1.05];
        for (const altAng of altAngles) {
          const ax = Math.max(-lim, Math.min(lim, w.x + Math.cos(altAng) * step));
          const az = Math.max(-lim, Math.min(lim, w.z + Math.sin(altAng) * step));
          const altCheck = isClear(ax, az);
          if (altCheck.ok) {
            nx = ax;
            nz = az;
            check = altCheck;
            break;
          }
        }
      }

      if (!check.ok) {
        return {
          ...w,
          targetX: w.x,
          targetZ: w.z,
          behaviorState: 'IDLE',
          animState: 'IDLE',
          stateTimer: 1.5,
          stamina: nextStamina,
        };
      }

      const moveDx = nx - w.x;
      const moveDz = nz - w.z;
      const facing =
        Math.hypot(moveDx, moveDz) > 0.01
          ? (Math.atan2(moveDx, moveDz) * 180) / Math.PI
          : w.facingDeg;
      const moveAnim: WildlifeAnimState =
        nextState === 'FLEE'
          ? 'FLEE'
          : nextAnim === 'ATTACK'
            ? 'ATTACK'
            : isGallop
              ? 'RUN'
              : 'WALK';

      return {
        ...w,
        x: nx,
        z: nz,
        y: check.h,
        targetX: tx,
        targetZ: tz,
        facingDeg: facing,
        behaviorState: nextState,
        animState: moveAnim,
        stateTimer: nextTimer,
        stamina: nextStamina,
      };
    });
  },
};
