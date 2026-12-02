import { EnvironmentPreset, WorldConfig } from '../model/blueprintModels';
import {
  BUILDING_TYPE_META,
  Building,
  ResourceNode,
  RoadSegment,
  getBuildingDepth,
  getBuildingWidth,
} from '../model/worldModels';

export enum TerrainBiome {
  WATER = 'WATER',
  BEACH = 'BEACH',
  VALLEY = 'VALLEY',
  FOREST = 'FOREST',
  HIGHLAND = 'HIGHLAND',
  MOUNTAIN = 'MOUNTAIN',
}

export const TERRAIN_BIOME_DISPLAY: Record<TerrainBiome, string> = {
  [TerrainBiome.WATER]: 'Sungai & Danau',
  [TerrainBiome.BEACH]: 'Pantai Pasir',
  [TerrainBiome.VALLEY]: 'Lembah Everdale',
  [TerrainBiome.FOREST]: 'Hutan Rimba',
  [TerrainBiome.HIGHLAND]: 'Perbukitan',
  [TerrainBiome.MOUNTAIN]: 'Pegunungan Batu',
};

export interface RoadSplineSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
  t: number;
}

const roadSplineCache = new Map<string, RoadSplineSample[]>();

function catmullRomScalar(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function buildRoadSplineSamples(road: RoadSegment, stepMeters = 0.65): RoadSplineSample[] {
  const key = `${road.x1.toFixed(2)},${road.z1.toFixed(2)},${road.x2.toFixed(2)},${road.z2.toFixed(2)},${road.isBridge ? 1 : 0},${stepMeters.toFixed(2)}`;
  const cached = roadSplineCache.get(key);
  if (cached) return cached;

  const dx = road.x2 - road.x1;
  const dz = road.z2 - road.z1;
  const len = Math.hypot(dx, dz);
  if (len <= 0.1) {
    const trivial = [{ x: road.x1, z: road.z1, tx: 0, tz: 1, t: 0 }];
    roadSplineCache.set(key, trivial);
    return trivial;
  }

  const fx = dx / len;
  const fz = dz / len;
  // Perpendicular normal
  const nx = -fz;
  const nz = fx;

  let ctrl: Array<[number, number]>;
  if (road.isBridge || len < 4.5) {
    ctrl = [
      [road.x1, road.z1],
      [road.x1 + dx * 0.33, road.z1 + dz * 0.33],
      [road.x1 + dx * 0.67, road.z1 + dz * 0.67],
      [road.x2, road.z2],
    ];
  } else {
    const hash = Math.sin(
      road.x1 * 12.9898 + road.z1 * 78.233 + road.x2 * 37.719 + road.z2 * 19.131
    );
    const sign = hash >= 0 ? 1 : -1;
    const amp = len > 14 ? Math.min(2.6, len * 0.075) : Math.min(0.65, len * 0.045);
    const wave = 0.55 + Math.abs(hash) * 0.45;
    ctrl = [
      [road.x1, road.z1],
      [
        road.x1 + dx * 0.33 + nx * amp * wave * sign,
        road.z1 + dz * 0.33 + nz * amp * wave * sign,
      ],
      [
        road.x1 + dx * 0.67 - nx * amp * wave * 0.65 * sign,
        road.z1 + dz * 0.67 - nz * amp * wave * 0.65 * sign,
      ],
      [road.x2, road.z2],
    ];
  }

  // Ghost endpoints preserve exact C1 start/end anchors
  const pPre: [number, number] = [2 * ctrl[0][0] - ctrl[1][0], 2 * ctrl[0][1] - ctrl[1][1]];
  const pPost: [number, number] = [2 * ctrl[3][0] - ctrl[2][0], 2 * ctrl[3][1] - ctrl[2][1]];
  const ext = [pPre, ctrl[0], ctrl[1], ctrl[2], ctrl[3], pPost];

  const count = Math.max(8, Math.ceil(len / stepMeters));
  const rawPts: Array<{ x: number; z: number; t: number }> = [];

  for (let i = 0; i <= count; i++) {
    const globalT = i / count;
    const scaled = globalT * 3;
    const span = Math.min(2, Math.floor(scaled));
    const localT = scaled - span;
    const a = ext[span];
    const b = ext[span + 1];
    const c = ext[span + 2];
    const d = ext[span + 3];
    rawPts.push({
      x: catmullRomScalar(a[0], b[0], c[0], d[0], localT),
      z: catmullRomScalar(a[1], b[1], c[1], d[1], localT),
      t: globalT,
    });
  }

  const samples: RoadSplineSample[] = rawPts.map((pt, idx) => {
    const prev = rawPts[Math.max(0, idx - 1)];
    const next = rawPts[Math.min(rawPts.length - 1, idx + 1)];
    const txRaw = next.x - prev.x;
    const tzRaw = next.z - prev.z;
    const tLen = Math.max(0.0001, Math.hypot(txRaw, tzRaw));
    return {
      x: pt.x,
      z: pt.z,
      tx: txRaw / tLen,
      tz: tzRaw / tLen,
      t: pt.t,
    };
  });

  if (roadSplineCache.size > 256) {
    roadSplineCache.clear();
  }
  roadSplineCache.set(key, samples);
  return samples;
}

export const TerrainEngine = {
  CHUNK_SIZE: 128,
  WORLD_MIN: -240,
  WORLD_MAX: 240,
  WORLD_HALF_EXTENT: 240,
  WATER_LEVEL: -2.25,
  VILLAGE_CENTER_X: 18,
  VILLAGE_CENTER_Z: 0,
  WATERFALL_X: -26,
  WATERFALL_Z: -34,
  ARCH_X: -15,
  ARCH_Z: -33,
  VERIDIA_WATERFALL_X: -115,
  VERIDIA_WATERFALL_Z: -95,
  FROSTPEAK_ARCH_X: 102,
  FROSTPEAK_ARCH_Z: -76,
  CORALBAY_LIGHTHOUSE_X: -114,
  CORALBAY_LIGHTHOUSE_Z: 104,
  GREENHEART_MONUMENT_X: -184,
  GREENHEART_MONUMENT_Z: 4,
  SILVERPEAK_KEEP_X: 186,
  SILVERPEAK_KEEP_Z: -16,
  SOLHAVEN_FOUNTAIN_X: 10,
  SOLHAVEN_FOUNTAIN_Z: 174,
  activePreset: EnvironmentPreset.TEMPERATE_VALLEY as EnvironmentPreset,

  configure(config: WorldConfig): void {
    this.activePreset = config.environmentPreset;
  },

  getChunkCoords(x: number, z: number): [number, number] {
    return [Math.floor(x / this.CHUNK_SIZE), Math.floor(z / this.CHUNK_SIZE)];
  },

  getRoadSplineSamples(road: RoadSegment, stepMeters = 0.65): RoadSplineSample[] {
    return buildRoadSplineSamples(road, stepMeters);
  },

  getHeight(x: number, z: number): number {
    const mountainAmp = this.activePreset === EnvironmentPreset.ALPINE_FRONTIER ? 1.38 : 1.0;
    const riverSpread = this.activePreset === EnvironmentPreset.RIVER_ARCHIPELAGO ? 64 : 48;

    const broad =
      Math.sin(x * 0.032) * Math.cos(z * 0.028) * 3.1 + Math.sin((x + z) * 0.017) * 2.2;
    const ridge = (1 - Math.abs(Math.sin(x * 0.041 - z * 0.034))) * 1.15;
    const detail =
      Math.sin(x * 0.11 + 0.7) * Math.cos(z * 0.09 - 0.4) * 0.55 +
      Math.cos(x * 0.23 - z * 0.19) * 0.18;

    const eastRise = x > 34 ? Math.min(9.5, (x - 34) * 0.14 * mountainAmp) : 0;
    const northCliff = z < -36 ? Math.min(12.5, (-36 - z) * 0.28 * mountainAmp) : 0;

    const riverCenterX = -20 + Math.sin(z * 0.055) * 6.5;
    const riverDist = Math.abs(x - riverCenterX);
    const riverCarve = Math.exp(-(riverDist * riverDist) / riverSpread) * 4.6;

    const lakeDist = Math.hypot(x - 10, z - 44);
    const lakeCarve = Math.exp(-(lakeDist * lakeDist) / 140) * 4.4;

    let h = broad + ridge * 0.45 + detail + eastRise + northCliff - riverCarve - lakeCarve;

    const distToVillage = Math.hypot(x - this.VILLAGE_CENTER_X, z - this.VILLAGE_CENTER_Z);
    if (distToVillage < 28) {
      const blend = Math.max(0, Math.min(1, 1 - distToVillage / 28));
      const smoothBlend = blend * blend * (3 - 2 * blend);
      h = h * (1 - smoothBlend) + 0.66 * smoothBlend;
    }

    const distToOakhaven = Math.hypot(x + 41, z - 11);
    if (distToOakhaven < 22.5) {
      const rawBlend = Math.max(0, Math.min(1, (22.5 - distToOakhaven) / 11.5));
      const smoothBlend = rawBlend * rawBlend * (3 - 2 * rawBlend);
      h = h * (1 - smoothBlend) + 0.55 * smoothBlend;
    }

    const distToSpawn = Math.hypot(x, z);
    if (distToSpawn < 8) {
      const blend = Math.max(0, Math.min(1, 1 - distToSpawn / 8));
      h = h * (1 - blend * 0.7) + 0.85 * (blend * 0.7);
    }

    // Outer continent sculpting strictly outside r > 62 so core starter regions remain 100% invariant
    if (distToSpawn > 62) {
      const outerT = Math.max(0, Math.min(1, (distToSpawn - 62) / 18));
      const outerBlend = outerT * outerT * (3 - 2 * outerT);

      // 1. Southeastern fertile valley basin (Sunmeadow around 78, 72) + eastern creek (x ≈ 46..54, z ∈ [52..118])
      if (z > 48 && z < 126 && x > 32 && x < 72) {
        const creekCenterX = 50 + Math.sin(z * 0.065) * 4.5;
        const creekDist = Math.abs(x - creekCenterX);
        const creekEndFade =
          Math.max(0, Math.min(1, (z - 48) / 10)) * Math.max(0, Math.min(1, (126 - z) / 12));
        const creekCarve = Math.exp(-(creekDist * creekDist) / 22) * 3.9 * creekEndFade * outerBlend;
        h -= creekCarve;
      }

      const distSunmeadow = Math.hypot(x - 78, z - 72);
      if (distSunmeadow < 32) {
        const b = Math.max(0, Math.min(1, 1 - distSunmeadow / 32));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 1.15 * sb;
      }

      // 2. Southwestern coastal cove & sandy bay (Coralbay town at -96, 89; sheltered cove water at -120, 110)
      const distCoralCove = Math.hypot(x + 120, z - 110);
      if (distCoralCove < 30) {
        const b = Math.max(0, Math.min(1, 1 - distCoralCove / 30));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + (this.WATER_LEVEL - 1.4) * sb;
      }

      const distCoralTown = Math.hypot(x + 95, z - 88);
      if (distCoralTown < 26) {
        const b = Math.max(0, Math.min(1, 1 - distCoralTown / 26));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + (this.WATER_LEVEL + 2.35) * sb;
      }

      // 3. Northwestern deep jungle plateau & ancient ruins sanctuary (Veridia at -102, -88)
      const distVeridia = Math.hypot(x + 102, z + 88);
      if (distVeridia < 30) {
        const b = Math.max(0, Math.min(1, 1 - distVeridia / 30));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 1.65 * sb;
      }
      // Veridia waterfall plunge pool at (-115, -95) & cliff bluff behind (-124, -104)
      const distVeridiaPool = Math.hypot(x + 115, z + 95);
      if (distVeridiaPool < 11) {
        const b = Math.max(0, Math.min(1, 1 - distVeridiaPool / 11));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + (this.WATER_LEVEL - 0.75) * sb;
      }
      const distVeridiaCliff = Math.hypot(x + 125, z + 105);
      if (distVeridiaCliff < 18) {
        const b = Math.max(0, Math.min(1, 1 - distVeridiaCliff / 18));
        h += b * b * (3 - 2 * b) * 6.8 * outerBlend;
      }

      // 4. Northeastern alpine massif & watchpost terrace (Frostpeak at 116, -92)
      const distFrostPass = Math.hypot(x - 86, z + 54);
      if (distFrostPass < 24) {
        const b = Math.max(0, Math.min(1, 1 - distFrostPass / 24));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 3.9 * sb;
      }
      const distFrostpeak = Math.hypot(x - 116, z + 92);
      if (distFrostpeak < 26) {
        const b = Math.max(0, Math.min(1, 1 - distFrostpeak / 26));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 5.6 * sb;
      }
      // Dramatic snow-capped outer ridge northeast of Frostpeak
      const distAlpineRidge = Math.hypot(x - 140, z + 126);
      if (distAlpineRidge < 34) {
        const b = Math.max(0, Math.min(1, 1 - distAlpineRidge / 34));
        h += b * b * (3 - 2 * b) * 9.2 * mountainAmp * outerBlend;
      }

      // 5. Frontier Expansion Regions (sculpted strictly in isolated outer corridors so all 8 core/outer regions stay invariant)
      // 5a. Greenheart Western Woodland Creek (x ≈ -135, z ∈ [-44..62]) & Ancient Forest Plateau (-178, 8)
      if (z > -44 && z < 62 && x > -154 && x < -116) {
        const ghCreekX = -135 + Math.sin(z * 0.052) * 3.8;
        const ghCreekDist = Math.abs(x - ghCreekX);
        const ghFade =
          Math.max(0, Math.min(1, (z + 44) / 12)) * Math.max(0, Math.min(1, (62 - z) / 12));
        h -= Math.exp(-(ghCreekDist * ghCreekDist) / 24) * 4.4 * ghFade * outerBlend;
      }
      const distGreenheart = Math.hypot(x + 178, z - 8);
      if (distGreenheart < 38) {
        const b = Math.max(0, Math.min(1, 1 - distGreenheart / 38));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 1.45 * sb;
      }
      const distGreenheartSanctuary = Math.hypot(x + 206, z + 26);
      if (distGreenheartSanctuary < 22) {
        const b = Math.max(0, Math.min(1, 1 - distGreenheartSanctuary / 22));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 2.35 * sb;
      }

      // 5b. Silverpeak Eastern Highlands (176, -12), smooth mountain passes & eastern snow massif
      const distSilverPass = Math.hypot(x - 122, z + 13);
      if (distSilverPass < 30) {
        const b = Math.max(0, Math.min(1, 1 - distSilverPass / 30));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 3.65 * sb;
      }
      const distSilverFrostPass = Math.hypot(x - 148, z + 52);
      if (distSilverFrostPass < 26) {
        const b = Math.max(0, Math.min(1, 1 - distSilverFrostPass / 26));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 4.85 * sb;
      }
      const distSilverpeak = Math.hypot(x - 176, z + 12);
      if (distSilverpeak < 36) {
        const b = Math.max(0, Math.min(1, 1 - distSilverpeak / 36));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 4.55 * sb;
      }
      const distSilverAlpineCrest = Math.hypot(x - 220, z + 34);
      if (distSilverAlpineCrest < 36) {
        const b = Math.max(0, Math.min(1, 1 - distSilverAlpineCrest / 36));
        h += b * b * (3 - 2 * b) * 8.4 * mountainAmp * outerBlend;
      }

      // 5c. Solhaven Southern Crossroads Valley (10, 174) & Southeastern Creek extension (z ∈ [116..158])
      if (z > 116 && z < 158 && x > 32 && x < 70) {
        const southCreekX = 50 + Math.sin(z * 0.065) * 4.5;
        const southCreekDist = Math.abs(x - southCreekX);
        const southFade =
          Math.max(0, Math.min(1, (z - 116) / 10)) * Math.max(0, Math.min(1, (158 - z) / 12));
        h -= Math.exp(-(southCreekDist * southCreekDist) / 22) * 3.8 * southFade * outerBlend;
      }
      const distSolhaven = Math.hypot(x - 10, z - 174);
      if (distSolhaven < 38) {
        const b = Math.max(0, Math.min(1, 1 - distSolhaven / 38));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 1.05 * sb;
      }
      const distSolhavenRuins = Math.hypot(x - 52, z - 202);
      if (distSolhavenRuins < 24) {
        const b = Math.max(0, Math.min(1, 1 - distSolhavenRuins / 24));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 1.85 * sb;
      }
    }

    return h;
  },

  distToSegment(px: number, pz: number, x1: number, z1: number, x2: number, z2: number): number {
    const vx = x2 - x1;
    const vz = z2 - z1;
    const lenSq = vx * vx + vz * vz;
    if (lenSq < 0.001) return Math.hypot(px - x1, pz - z1);
    const t = Math.max(0, Math.min(1, ((px - x1) * vx + (pz - z1) * vz) / lenSq));
    return Math.hypot(px - (x1 + t * vx), pz - (z1 + t * vz));
  },

  getClosestRoadPoint(
    px: number,
    pz: number,
    road: RoadSegment
  ): { dist: number; cx: number; cz: number; tx: number; tz: number; t: number } {
    // Quick bounding-box reject before scanning spline samples
    const pad = road.width + 6;
    const minX = Math.min(road.x1, road.x2) - pad;
    const maxX = Math.max(road.x1, road.x2) + pad;
    const minZ = Math.min(road.z1, road.z2) - pad;
    const maxZ = Math.max(road.z1, road.z2) + pad;
    if (px < minX || px > maxX || pz < minZ || pz > maxZ) {
      return { dist: Number.MAX_VALUE, cx: road.x1, cz: road.z1, tx: 0, tz: 1, t: 0 };
    }

    const samples = buildRoadSplineSamples(road, 0.85);
    let bestDistSq = Number.MAX_VALUE;
    let bestCx = samples[0].x;
    let bestCz = samples[0].z;
    let bestTx = samples[0].tx;
    let bestTz = samples[0].tz;
    let bestT = 0;

    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const vx = b.x - a.x;
      const vz = b.z - a.z;
      const lenSq = vx * vx + vz * vz;
      const segT =
        lenSq > 0.0001
          ? Math.max(0, Math.min(1, ((px - a.x) * vx + (pz - a.z) * vz) / lenSq))
          : 0;
      const qx = a.x + vx * segT;
      const qz = a.z + vz * segT;
      const dSq = (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestCx = qx;
        bestCz = qz;
        bestTx = a.tx;
        bestTz = a.tz;
        bestT = a.t + (b.t - a.t) * segT;
      }
    }

    return {
      dist: Math.sqrt(bestDistSq),
      cx: bestCx,
      cz: bestCz,
      tx: bestTx,
      tz: bestTz,
      t: bestT,
    };
  },

  getRoadConformedHeight(x: number, z: number, roads: RoadSegment[]): number {
    const rawH = this.getHeight(x, z);
    if (roads.length === 0 || rawH < this.WATER_LEVEL + 0.05) return rawH;

    let totalWeight = 0;
    let targetWeightedH = 0;

    for (const rd of roads) {
      if (rd.isBridge) continue;
      const info = this.getClosestRoadPoint(x, z, rd);
      const innerHalf = rd.width * 0.5;
      const outerShoulder = innerHalf + 1.4;
      if (info.dist >= outerShoulder) continue;

      // Level lateral cross-slope smoothly to centerline height along road tangent
      const centerH =
        (this.getHeight(info.cx, info.cz) * 2 +
          this.getHeight(info.cx + info.tx * 0.65, info.cz + info.tz * 0.65) +
          this.getHeight(info.cx - info.tx * 0.65, info.cz - info.tz * 0.65)) *
        0.25;

      let blend: number;
      if (info.dist <= innerHalf) {
        blend = 0.85;
      } else {
        const u = 1 - (info.dist - innerHalf) / (outerShoulder - innerHalf);
        blend = u * u * (3 - 2 * u) * 0.85;
      }
      targetWeightedH += centerH * blend;
      totalWeight += blend;
    }

    if (totalWeight <= 0.0001) return rawH;
    const clampedW = Math.min(0.92, totalWeight);
    const roadAvgH = targetWeightedH / totalWeight;
    return rawH * (1 - clampedW) + roadAvgH * clampedW;
  },

  getBridgeDeckHeight(x: number, z: number, road: RoadSegment, t?: number): number {
    const baseTerrain = this.getHeight(x, z);
    const waterDeck = this.WATER_LEVEL + 0.86;
    const u = t !== undefined ? t : this.getClosestRoadPoint(x, z, road).t;
    const archLift = Math.sin(u * Math.PI) * 0.34;
    const startH = this.getHeight(road.x1, road.z1);
    const endH = this.getHeight(road.x2, road.z2);
    if (u < 0.14) {
      const s = u / 0.14;
      const sm = s * s * (3 - 2 * s);
      const target = Math.max(baseTerrain, waterDeck + archLift);
      return startH * (1 - sm) + target * sm;
    }
    if (u > 0.86) {
      const s = (1 - u) / 0.14;
      const sm = s * s * (3 - 2 * s);
      const target = Math.max(baseTerrain, waterDeck + archLift);
      return endH * (1 - sm) + target * sm;
    }
    return Math.max(baseTerrain, waterDeck + archLift);
  },

  getSurfaceHeight(x: number, z: number, roads: RoadSegment[]): number {
    const terrainH = this.getRoadConformedHeight(x, z, roads);
    for (const rd of roads) {
      if (!rd.isBridge) continue;
      const d = this.distToSegment(x, z, rd.x1, rd.z1, rd.x2, rd.z2);
      if (d <= rd.width * 0.65) {
        return Math.max(terrainH, this.getBridgeDeckHeight(x, z, rd) + 0.14);
      }
    }
    return terrainH;
  },

  getRoadProximity(x: number, z: number, roads: RoadSegment[]): number {
    let best = Number.MAX_VALUE;
    for (const rd of roads) {
      if (rd.isBridge) continue;
      const info = this.getClosestRoadPoint(x, z, rd);
      const norm = info.dist / Math.max(1, rd.width);
      if (norm < best) best = norm;
    }
    return best;
  },

  isOnRoad(x: number, z: number, roads: RoadSegment[], extraMarginMeters = 0.65): boolean {
    for (const rd of roads) {
      const info = this.getClosestRoadPoint(x, z, rd);
      if (info.dist <= rd.width * 0.62 + extraMarginMeters) {
        return true;
      }
    }
    return false;
  },

  getBiome(x: number, z: number): TerrainBiome {
    const h = this.getHeight(x, z);
    if (h < this.WATER_LEVEL) return TerrainBiome.WATER;
    if (h < this.WATER_LEVEL + 0.85) return TerrainBiome.BEACH;
    if (Math.hypot(x + 102, z - 94) < 34 && h < this.WATER_LEVEL + 3.2) {
      return TerrainBiome.BEACH;
    }
    if (h > 4.4) return TerrainBiome.MOUNTAIN;
    if (Math.hypot(x + 102, z + 88) < 42 && h < 4.2) {
      return TerrainBiome.FOREST;
    }
    if (Math.hypot(x + 178, z - 8) < 52 && h < 4.4) {
      return TerrainBiome.FOREST;
    }
    if (Math.hypot(x - 78, z - 72) < 34 && h < 3.4) {
      return TerrainBiome.VALLEY;
    }
    if (Math.hypot(x - 10, z - 174) < 42 && h < 3.4) {
      return TerrainBiome.VALLEY;
    }
    if (Math.hypot(x - 176, z + 12) < 40 && h >= 2.1) {
      return h > 4.2 ? TerrainBiome.MOUNTAIN : TerrainBiome.HIGHLAND;
    }
    if (h > 2.3) return TerrainBiome.HIGHLAND;
    if (Math.hypot(x - this.VILLAGE_CENTER_X, z - this.VILLAGE_CENTER_Z) < 25) return TerrainBiome.VALLEY;
    if (Math.sin(x * 0.08 + z * 0.06) > 0.1) return TerrainBiome.FOREST;
    return TerrainBiome.VALLEY;
  },

  getSlope(x: number, z: number): number {
    const step = 1.5;
    const hL = this.getHeight(x - step, z);
    const hR = this.getHeight(x + step, z);
    const hD = this.getHeight(x, z - step);
    const hU = this.getHeight(x, z + step);
    const dx = (hR - hL) / (2 * step);
    const dz = (hU - hD) / (2 * step);
    return Math.hypot(dx, dz);
  },

  isWater(x: number, z: number): boolean {
    return this.getHeight(x, z) < this.WATER_LEVEL;
  },

  isOnBridge(x: number, z: number, roads: RoadSegment[]): boolean {
    return roads.some(
      (r) => r.isBridge && this.distToSegment(x, z, r.x1, r.z1, r.x2, r.z2) < r.width * 0.9
    );
  },

  isValidBuildSite(
    x: number,
    z: number,
    width: number,
    depth: number,
    existingBuildings: Building[],
    resourceNodes: ResourceNode[],
    ignoreBuildingId: string | null = null
  ): boolean {
    const halfW = width * 0.5 + 1.2;
    const halfD = depth * 0.5 + 1.2;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(z) ||
      Math.abs(x) + halfW > this.WORLD_MAX - 2 ||
      Math.abs(z) + halfD > this.WORLD_MAX - 2
    ) {
      return false;
    }
    const samplePoints: Array<[number, number]> = [
      [x, z],
      [x - halfW, z - halfD],
      [x + halfW, z - halfD],
      [x - halfW, z + halfD],
      [x + halfW, z + halfD],
    ];

    let minH = Number.MAX_VALUE;
    let maxH = -Number.MAX_VALUE;
    for (const [px, pz] of samplePoints) {
      const h = this.getHeight(px, pz);
      if (h < this.WATER_LEVEL + 0.55) return false;
      if (this.getSlope(px, pz) > 0.52) return false;
      if (h < minH) minH = h;
      if (h > maxH) maxH = h;
    }
    if (maxH - minH > 1.7) return false;

    for (const b of existingBuildings) {
      if (b.id === ignoreBuildingId) continue;
      const minSepX = (width + getBuildingWidth(b)) * 0.5 + 2.2;
      const minSepZ = (depth + getBuildingDepth(b)) * 0.5 + 2.2;
      if (Math.abs(x - b.x) < minSepX && Math.abs(z - b.z) < minSepZ) {
        return false;
      }
    }

    for (const node of resourceNodes) {
      if (node.remaining <= 0) continue;
      const radius = Math.max(width, depth) * 0.5 + 1.4;
      if (Math.hypot(x - node.x, z - node.z) < radius) {
        return false;
      }
    }

    return true;
  },

  isPointInsideBuilding(px: number, pz: number, building: Building, padding = 0): boolean {
    const dx = px - building.x;
    const dz = pz - building.z;
    const rotDeg = building.rotationDeg;
    const w = getBuildingWidth(building);
    const d = getBuildingDepth(building);
    let lx = dx;
    let lz = dz;
    if (Math.abs(rotDeg % 360) >= 0.01) {
      const rad = (-rotDeg * Math.PI) / 180;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      lx = dx * c - dz * s;
      lz = dx * s + dz * c;
    }
    // Note: in Kotlin `isPointInsideBuilding` checked against `building.type.width` with rotation applied to (dx, dz).
    // Let's preserve exact footprint orientation!
    if (Math.abs(rotDeg % 360) >= 0.01) {
      const origW = Math.abs(building.rotationDeg % 180) === 90 ? d : w;
      const origD = Math.abs(building.rotationDeg % 180) === 90 ? w : d;
      return Math.abs(lx) < origW * 0.5 + padding && Math.abs(lz) < origD * 0.5 + padding;
    }
    return Math.abs(lx) < w * 0.5 + padding && Math.abs(lz) < d * 0.5 + padding;
  },

  getBuildingExteriorSpot(
    building: Building,
    lateralOffset = 0,
    extraOutward = 1.05
  ): [number, number] {
    const meta = BUILDING_TYPE_META[building.type];
    const localZ = meta.depth * 0.5 + extraOutward;
    const rad = (building.rotationDeg * Math.PI) / 180;
    if (Math.abs(building.rotationDeg % 360) < 0.01) {
      return [building.x + lateralOffset, building.z + localZ];
    }
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    return [
      building.x + lateralOffset * c + localZ * s,
      building.z - lateralOffset * s + localZ * c,
    ];
  },

  getSafeBuildingApproachSpot(
    building: Building,
    buildings: Building[],
    roads: RoadSegment[],
    lateralOffset = 0,
    extraOutward = 1.05
  ): [number, number] {
    const meta = BUILDING_TYPE_META[building.type];
    const rad = (building.rotationDeg * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const candidates: Array<[number, number]> = [
      [lateralOffset, meta.depth * 0.5 + extraOutward],
      [0, meta.depth * 0.5 + extraOutward],
      [meta.width * 0.5 + extraOutward, 0],
      [-(meta.width * 0.5 + extraOutward), 0],
      [0, -(meta.depth * 0.5 + extraOutward)],
    ];

    for (const [lx, lz] of candidates) {
      const wx = building.x + lx * c + lz * s;
      const wz = building.z - lx * s + lz * c;
      const onBridge = roads.some(
        (r) => r.isBridge && this.distToSegment(wx, wz, r.x1, r.z1, r.x2, r.z2) < r.width * 0.9
      );
      if (!onBridge && this.getHeight(wx, wz) < this.WATER_LEVEL + 0.15) continue;
      if (buildings.some((other) => this.isPointInsideBuilding(wx, wz, other, 0.35))) continue;
      return [wx, wz];
    }

    return this.getBuildingExteriorSpot(building, lateralOffset, extraOutward);
  },
};
