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

  if (roadSplineCache.size > 2048) {
    roadSplineCache.clear();
  }
  roadSplineCache.set(key, samples);
  return samples;
}

const SPATIAL_CELL_SIZE = 32;

interface BuildingSpatialIndex {
  count: number;
  firstRef: Building | undefined;
  lastRef: Building | undefined;
  cells: Map<number, Building[]>;
}

interface RoadSpatialIndex {
  count: number;
  firstRef: RoadSegment | undefined;
  lastRef: RoadSegment | undefined;
  cells: Map<number, RoadSegment[]>;
  bridges: RoadSegment[];
}

const buildingSpatialCache = new WeakMap<Building[], BuildingSpatialIndex>();
const roadSpatialCache = new WeakMap<RoadSegment[], RoadSpatialIndex>();

function spatialCellKey(cx: number, cz: number): number {
  return (cx + 1024) * 2048 + (cz + 1024);
}

function insertBuildingIntoCells(b: Building, cells: Map<number, Building[]>): void {
  const halfW = getBuildingWidth(b) * 0.5 + 1.0;
  const halfD = getBuildingDepth(b) * 0.5 + 1.0;
  const minCx = Math.floor((b.x - halfW) / SPATIAL_CELL_SIZE);
  const maxCx = Math.floor((b.x + halfW) / SPATIAL_CELL_SIZE);
  const minCz = Math.floor((b.z - halfD) / SPATIAL_CELL_SIZE);
  const maxCz = Math.floor((b.z + halfD) / SPATIAL_CELL_SIZE);
  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cz = minCz; cz <= maxCz; cz++) {
      const k = spatialCellKey(cx, cz);
      let bucket = cells.get(k);
      if (!bucket) {
        bucket = [];
        cells.set(k, bucket);
      }
      bucket.push(b);
    }
  }
}

function getBuildingSpatialIndex(buildings: Building[]): BuildingSpatialIndex {
  const len = buildings.length;
  const firstRef = buildings[0];
  const lastRef = len > 0 ? buildings[len - 1] : undefined;
  const existing = buildingSpatialCache.get(buildings);
  if (existing) {
    if (existing.count === len && existing.firstRef === firstRef && existing.lastRef === lastRef) {
      return existing;
    }
    // Fast O(1) incremental append path (crucial during procedural city generation)
    if (len > existing.count && existing.firstRef === firstRef) {
      for (let i = existing.count; i < len; i++) {
        insertBuildingIntoCells(buildings[i], existing.cells);
      }
      existing.count = len;
      existing.lastRef = lastRef;
      return existing;
    }
  }
  const cells = new Map<number, Building[]>();
  for (let i = 0; i < len; i++) {
    insertBuildingIntoCells(buildings[i], cells);
  }
  const fresh: BuildingSpatialIndex = { count: len, firstRef, lastRef, cells };
  buildingSpatialCache.set(buildings, fresh);
  return fresh;
}

function insertRoadIntoCells(r: RoadSegment, cells: Map<number, RoadSegment[]>, bridges: RoadSegment[]): void {
  if (r.isBridge) bridges.push(r);
  const pad = r.width + 6;
  const minCx = Math.floor((Math.min(r.x1, r.x2) - pad) / SPATIAL_CELL_SIZE);
  const maxCx = Math.floor((Math.max(r.x1, r.x2) + pad) / SPATIAL_CELL_SIZE);
  const minCz = Math.floor((Math.min(r.z1, r.z2) - pad) / SPATIAL_CELL_SIZE);
  const maxCz = Math.floor((Math.max(r.z1, r.z2) + pad) / SPATIAL_CELL_SIZE);
  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cz = minCz; cz <= maxCz; cz++) {
      const k = spatialCellKey(cx, cz);
      let bucket = cells.get(k);
      if (!bucket) {
        bucket = [];
        cells.set(k, bucket);
      }
      bucket.push(r);
    }
  }
}

function getRoadSpatialIndex(roads: RoadSegment[]): RoadSpatialIndex {
  const len = roads.length;
  const firstRef = roads[0];
  const lastRef = len > 0 ? roads[len - 1] : undefined;
  const existing = roadSpatialCache.get(roads);
  if (existing) {
    if (existing.count === len && existing.firstRef === firstRef && existing.lastRef === lastRef) {
      return existing;
    }
    if (len > existing.count && existing.firstRef === firstRef) {
      for (let i = existing.count; i < len; i++) {
        insertRoadIntoCells(roads[i], existing.cells, existing.bridges);
      }
      existing.count = len;
      existing.lastRef = lastRef;
      return existing;
    }
  }
  const cells = new Map<number, RoadSegment[]>();
  const bridges: RoadSegment[] = [];
  for (let i = 0; i < len; i++) {
    insertRoadIntoCells(roads[i], cells, bridges);
  }
  const fresh: RoadSpatialIndex = { count: len, firstRef, lastRef, cells, bridges };
  roadSpatialCache.set(roads, fresh);
  return fresh;
}

export const TerrainEngine = {
  CHUNK_SIZE: 128,
  WORLD_MIN: -540,
  WORLD_MAX: 540,
  WORLD_HALF_EXTENT: 540,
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
  NORDWATCH_CITADEL_X: 0,
  NORDWATCH_CITADEL_Z: -360,
  WESTPORT_HARBOR_X: -365,
  WESTPORT_HARBOR_Z: 195,
  DAWNHAVEN_PLAZA_X: 355,
  DAWNHAVEN_PLAZA_Z: 220,
  EMBERHOLD_FORGE_X: 370,
  EMBERHOLD_FORGE_Z: -250,
  activePreset: EnvironmentPreset.TEMPERATE_VALLEY as EnvironmentPreset,

  configure(config: WorldConfig): void {
    this.activePreset = config.environmentPreset;
  },

  getChunkCoords(x: number, z: number): [number, number] {
    return [Math.floor(x / this.CHUNK_SIZE), Math.floor(z / this.CHUNK_SIZE)];
  },

  queryNearbyBuildings(x: number, z: number, radius: number, buildings: Building[]): Building[] {
    if (buildings.length === 0) return [];
    const idx = getBuildingSpatialIndex(buildings);
    const minCx = Math.floor((x - radius) / SPATIAL_CELL_SIZE);
    const maxCx = Math.floor((x + radius) / SPATIAL_CELL_SIZE);
    const minCz = Math.floor((z - radius) / SPATIAL_CELL_SIZE);
    const maxCz = Math.floor((z + radius) / SPATIAL_CELL_SIZE);

    if (minCx === maxCx && minCz === maxCz) {
      return idx.cells.get(spatialCellKey(minCx, minCz)) ?? [];
    }

    const result: Building[] = [];
    const seen = new Set<string>();
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = idx.cells.get(spatialCellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const b = bucket[i];
          if (!seen.has(b.id)) {
            seen.add(b.id);
            result.push(b);
          }
        }
      }
    }
    return result;
  },

  queryNearbyRoads(x: number, z: number, radius: number, roads: RoadSegment[]): RoadSegment[] {
    if (roads.length === 0) return [];
    const idx = getRoadSpatialIndex(roads);
    const minCx = Math.floor((x - radius) / SPATIAL_CELL_SIZE);
    const maxCx = Math.floor((x + radius) / SPATIAL_CELL_SIZE);
    const minCz = Math.floor((z - radius) / SPATIAL_CELL_SIZE);
    const maxCz = Math.floor((z + radius) / SPATIAL_CELL_SIZE);

    if (minCx === maxCx && minCz === maxCz) {
      return idx.cells.get(spatialCellKey(minCx, minCz)) ?? [];
    }

    const result: RoadSegment[] = [];
    const seen = new Set<string>();
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = idx.cells.get(spatialCellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const r = bucket[i];
          if (!seen.has(r.id)) {
            seen.add(r.id);
            result.push(r);
          }
        }
      }
    }
    return result;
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

    // Main central river fades gently beyond |z| > 220 so far outer regions have their own waterways
    const mainRiverFade =
      Math.abs(z) <= 210 ? 1 : Math.max(0, 1 - (Math.abs(z) - 210) / 55);
    const riverCenterX = -20 + Math.sin(z * 0.055) * 6.5;
    const riverDist = Math.abs(x - riverCenterX);
    const riverCarve = Math.exp(-(riverDist * riverDist) / riverSpread) * 4.6 * mainRiverFade;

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

      // Smooth macro relief across the 5x expanded continent (gentle rolling valleys outside inner ring)
      if (distToSpawn > 220) {
        const farT = Math.max(0, Math.min(1, (distToSpawn - 220) / 45));
        const farBlend = farT * farT * (3 - 2 * farT);
        // Relax harsh global eastRise / northCliff in the far outer ring so diverse valleys/lakes/coasts emerge
        const calmMacro =
          2.2 +
          Math.sin(x * 0.011 + 0.4) * Math.cos(z * 0.012 - 0.3) * 3.4 +
          Math.sin((x - z) * 0.008) * 2.1 +
          detail * 0.75;
        h = h * (1 - farBlend * 0.72) + calmMacro * (farBlend * 0.72);
      }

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
      if (distSunmeadow < 66) {
        const b = Math.max(0, Math.min(1, 1 - distSunmeadow / 66));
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
      if (distCoralTown < 62) {
        const b = Math.max(0, Math.min(1, 1 - distCoralTown / 62));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        // Preserve cove water around (-120, 110) while terracing the inland city expansion
        const coveMask = distCoralCove < 32 ? Math.max(0, (distCoralCove - 22) / 10) : 1;
        h = h * (1 - sb * coveMask) + (this.WATER_LEVEL + 2.35) * (sb * coveMask);
      }

      // 3. Northwestern deep jungle plateau & ancient ruins sanctuary (Veridia at -102, -88)
      const distVeridia = Math.hypot(x + 102, z + 88);
      if (distVeridia < 68) {
        const b = Math.max(0, Math.min(1, 1 - distVeridia / 68));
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
      if (distFrostPass < 28) {
        const b = Math.max(0, Math.min(1, 1 - distFrostPass / 28));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 3.9 * sb;
      }
      const distFrostpeak = Math.hypot(x - 116, z + 92);
      if (distFrostpeak < 68) {
        const b = Math.max(0, Math.min(1, 1 - distFrostpeak / 68));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 5.2 * sb;
      }
      // Dramatic snow-capped outer ridge northeast of Frostpeak
      const distAlpineRidge = Math.hypot(x - 182, z + 178);
      if (distAlpineRidge < 46) {
        const b = Math.max(0, Math.min(1, 1 - distAlpineRidge / 46));
        h += b * b * (3 - 2 * b) * 10.4 * mountainAmp * outerBlend;
      }

      // 4b. Dedicated outer urban expansion terraces for the 4 core cities (strictly outside r > 62)
      // Everdale Grand South-East Terrace (around 22, 82)
      const distEverdaleSouth = Math.hypot(x - 22, z - 82);
      if (distEverdaleSouth < 42) {
        const b = Math.max(0, Math.min(1, 1 - distEverdaleSouth / 42));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 0.95 * sb;
      }
      // Oakhaven West Urban Terrace (around -86, 16)
      const distOakhavenWest = Math.hypot(x + 86, z - 16);
      if (distOakhavenWest < 48) {
        const b = Math.max(0, Math.min(1, 1 - distOakhavenWest / 48));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 1.05 * sb;
      }
      // Ironcrest East Urban Terrace (around 108, -14)
      const distIroncrestEast = Math.hypot(x - 108, z + 14);
      if (distIroncrestEast < 48) {
        const b = Math.max(0, Math.min(1, 1 - distIroncrestEast / 48));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 2.85 * sb;
      }
      // Aetherion North Sanctuary Terrace (around 0, -108)
      const distAetherionNorth = Math.hypot(x - 0, z + 108);
      if (distAetherionNorth < 54) {
        const b = Math.max(0, Math.min(1, 1 - distAetherionNorth / 54));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 3.2 * sb;
      }

      // 5. Frontier Expansion Regions
      // 5a. Greenheart Western Woodland Creek (x ≈ -135, z ∈ [-44..62]) & Ancient Forest Plateau (-178, 8)
      if (z > -44 && z < 62 && x > -154 && x < -116) {
        const ghCreekX = -135 + Math.sin(z * 0.052) * 3.8;
        const ghCreekDist = Math.abs(x - ghCreekX);
        const ghFade =
          Math.max(0, Math.min(1, (z + 44) / 12)) * Math.max(0, Math.min(1, (62 - z) / 12));
        h -= Math.exp(-(ghCreekDist * ghCreekDist) / 24) * 4.4 * ghFade * outerBlend;
      }
      const distGreenheart = Math.hypot(x + 178, z - 8);
      if (distGreenheart < 74) {
        const b = Math.max(0, Math.min(1, 1 - distGreenheart / 74));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 1.45 * sb;
      }
      const distGreenheartSanctuary = Math.hypot(x + 206, z + 26);
      if (distGreenheartSanctuary < 24) {
        const b = Math.max(0, Math.min(1, 1 - distGreenheartSanctuary / 24));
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
      if (distSilverpeak < 76) {
        const b = Math.max(0, Math.min(1, 1 - distSilverpeak / 76));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 4.55 * sb;
      }
      const distSilverAlpineCrest = Math.hypot(x - 265, z + 42);
      if (distSilverAlpineCrest < 46) {
        const b = Math.max(0, Math.min(1, 1 - distSilverAlpineCrest / 46));
        h += b * b * (3 - 2 * b) * 9.8 * mountainAmp * outerBlend;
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
      if (distSolhaven < 76) {
        const b = Math.max(0, Math.min(1, 1 - distSolhaven / 76));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 1.05 * sb;
      }
      const distSolhavenRuins = Math.hypot(x - 52, z - 202);
      if (distSolhavenRuins < 24) {
        const b = Math.max(0, Math.min(1, 1 - distSolhavenRuins / 24));
        const sb = b * b * (3 - 2 * b) * outerBlend;
        h = h * (1 - sb) + 1.85 * sb;
      }

      // 6. MEGA CONTINENT EXPANSION (5x World Area — Outer Realms beyond r > 220)
      if (distToSpawn > 205) {
        const megaT = Math.max(0, Math.min(1, (distToSpawn - 205) / 35));
        const megaBlend = megaT * megaT * (3 - 2 * megaT);

        // 6a. Northern Mirror Lake (-145, -365) & Crownwall Alpine Range
        const distMirrorLake = Math.hypot(x + 145, z + 365);
        if (distMirrorLake < 52) {
          const b = Math.max(0, Math.min(1, 1 - distMirrorLake / 52));
          const sb = b * b * (3 - 2 * b) * megaBlend;
          h = h * (1 - sb) + (this.WATER_LEVEL - 1.6) * sb;
        }
        const distCrownPeakW = Math.hypot(x + 210, z + 465);
        if (distCrownPeakW < 78) {
          const b = Math.max(0, Math.min(1, 1 - distCrownPeakW / 78));
          h += b * b * (3 - 2 * b) * 14.5 * mountainAmp * megaBlend;
        }
        const distCrownPeakE = Math.hypot(x - 175, z + 460);
        if (distCrownPeakE < 82) {
          const b = Math.max(0, Math.min(1, 1 - distCrownPeakE / 82));
          h += b * b * (3 - 2 * b) * 15.2 * mountainAmp * megaBlend;
        }

        // 6b. Western Emerald Lake (-325, -145) & Western Emerald Harbor Bay (-480, 295)
        const distEmeraldLake = Math.hypot(x + 325, z + 145);
        if (distEmeraldLake < 58) {
          const b = Math.max(0, Math.min(1, 1 - distEmeraldLake / 58));
          const sb = b * b * (3 - 2 * b) * megaBlend;
          h = h * (1 - sb) + (this.WATER_LEVEL - 1.7) * sb;
        }
        const distWestBay = Math.hypot(x + 485, z - 295);
        if (distWestBay < 84) {
          const b = Math.max(0, Math.min(1, 1 - distWestBay / 84));
          const sb = b * b * (3 - 2 * b) * megaBlend;
          h = h * (1 - sb) + (this.WATER_LEVEL - 2.1) * sb;
        }

        // 6c. Great Dawnhaven River (x ≈ 238 + sin(z*0.025)*14, z ∈ [85..430])
        if (z > 85 && z < 430 && x > 195 && x < 285) {
          const dawnRiverX = 238 + Math.sin(z * 0.024) * 12;
          const dawnDist = Math.abs(x - dawnRiverX);
          const dawnFade =
            Math.max(0, Math.min(1, (z - 85) / 22)) * Math.max(0, Math.min(1, (430 - z) / 28));
          h -= Math.exp(-(dawnDist * dawnDist) / 58) * 5.2 * dawnFade * megaBlend;
        }
        // Southern Sun Lagoon (x = 200, z = 445)
        const distSouthLagoon = Math.hypot(x - 200, z - 445);
        if (distSouthLagoon < 68) {
          const b = Math.max(0, Math.min(1, 1 - distSouthLagoon / 68));
          const sb = b * b * (3 - 2 * b) * megaBlend;
          h = h * (1 - sb) + (this.WATER_LEVEL - 1.8) * sb;
        }

        // 6d. Iron Gorge Massif (475, -365) & Far-West Whispering Ridge (-455, -340)
        const distIronMassif = Math.hypot(x - 475, z + 365);
        if (distIronMassif < 80) {
          const b = Math.max(0, Math.min(1, 1 - distIronMassif / 80));
          h += b * b * (3 - 2 * b) * 14.0 * mountainAmp * megaBlend;
        }
        const distWestRidge = Math.hypot(x + 455, z + 340);
        if (distWestRidge < 84) {
          const b = Math.max(0, Math.min(1, 1 - distWestRidge / 84));
          h += b * b * (3 - 2 * b) * 12.2 * mountainAmp * megaBlend;
        }

        // 6e. 4 New Outer Metropolis Urban Basins (flat, spacious, dry, scenic)
        // Kota Benteng Nordwatch (0, -360)
        const distNordwatch = Math.hypot(x - this.NORDWATCH_CITADEL_X, z - this.NORDWATCH_CITADEL_Z);
        if (distNordwatch < 92) {
          const b = Math.max(0, Math.min(1, 1 - distNordwatch / 92));
          const sb = b * b * (3 - 2 * b) * megaBlend;
          h = h * (1 - sb) + 4.75 * sb;
        }

        // Kota Pelabuhan Westport (-365, 195)
        const distWestport = Math.hypot(x - this.WESTPORT_HARBOR_X, z - this.WESTPORT_HARBOR_Z);
        if (distWestport < 94) {
          const b = Math.max(0, Math.min(1, 1 - distWestport / 94));
          const sb = b * b * (3 - 2 * b) * megaBlend;
          h = h * (1 - sb) + 1.15 * sb;
        }

        // Kota Lembah Dawnhaven (355, 220)
        const distDawnhaven = Math.hypot(x - this.DAWNHAVEN_PLAZA_X, z - this.DAWNHAVEN_PLAZA_Z);
        if (distDawnhaven < 96) {
          const b = Math.max(0, Math.min(1, 1 - distDawnhaven / 96));
          const sb = b * b * (3 - 2 * b) * megaBlend;
          h = h * (1 - sb) + 1.35 * sb;
        }

        // Kota Tambang Emberhold (370, -250)
        const distEmberhold = Math.hypot(x - this.EMBERHOLD_FORGE_X, z - this.EMBERHOLD_FORGE_Z);
        if (distEmberhold < 92) {
          const b = Math.max(0, Math.min(1, 1 - distEmberhold / 92));
          const sb = b * b * (3 - 2 * b) * megaBlend;
          h = h * (1 - sb) + 3.85 * sb;
        }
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

    const nearby = this.queryNearbyRoads(x, z, 10, roads);
    if (nearby.length === 0) return rawH;

    let totalWeight = 0;
    let targetWeightedH = 0;

    for (let i = 0; i < nearby.length; i++) {
      const rd = nearby[i];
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
    if (roads.length === 0) return terrainH;
    const bridges = getRoadSpatialIndex(roads).bridges;
    for (let i = 0; i < bridges.length; i++) {
      const rd = bridges[i];
      const d = this.distToSegment(x, z, rd.x1, rd.z1, rd.x2, rd.z2);
      if (d <= rd.width * 0.65) {
        return Math.max(terrainH, this.getBridgeDeckHeight(x, z, rd) + 0.14);
      }
    }
    return terrainH;
  },

  getRoadProximity(x: number, z: number, roads: RoadSegment[]): number {
    if (roads.length === 0) return Number.MAX_VALUE;
    const nearby = this.queryNearbyRoads(x, z, 18, roads);
    let best = Number.MAX_VALUE;
    for (let i = 0; i < nearby.length; i++) {
      const rd = nearby[i];
      if (rd.isBridge) continue;
      const info = this.getClosestRoadPoint(x, z, rd);
      const norm = info.dist / Math.max(1, rd.width);
      if (norm < best) best = norm;
    }
    return best;
  },

  isOnRoad(x: number, z: number, roads: RoadSegment[], extraMarginMeters = 0.65): boolean {
    if (roads.length === 0) return false;
    const nearby = this.queryNearbyRoads(x, z, Math.max(10, extraMarginMeters + 6), roads);
    for (let i = 0; i < nearby.length; i++) {
      const rd = nearby[i];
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
    if (Math.hypot(x - this.WESTPORT_HARBOR_X, z - this.WESTPORT_HARBOR_Z) < 76 && h < this.WATER_LEVEL + 3.8) {
      return TerrainBiome.BEACH;
    }
    if (Math.hypot(x - this.NORDWATCH_CITADEL_X, z - this.NORDWATCH_CITADEL_Z) < 88) {
      return h > 4.2 ? TerrainBiome.MOUNTAIN : TerrainBiome.HIGHLAND;
    }
    if (Math.hypot(x - this.EMBERHOLD_FORGE_X, z - this.EMBERHOLD_FORGE_Z) < 88) {
      return h > 4.6 ? TerrainBiome.MOUNTAIN : TerrainBiome.HIGHLAND;
    }
    if (Math.hypot(x - this.DAWNHAVEN_PLAZA_X, z - this.DAWNHAVEN_PLAZA_Z) < 92 && h < 3.6) {
      return TerrainBiome.VALLEY;
    }
    if (h > 4.4) return TerrainBiome.MOUNTAIN;
    if (Math.hypot(x + 102, z + 88) < 58 && h < 4.2) {
      return TerrainBiome.FOREST;
    }
    if (Math.hypot(x + 178, z - 8) < 68 && h < 4.4) {
      return TerrainBiome.FOREST;
    }
    if (Math.hypot(x - 78, z - 72) < 52 && h < 3.4) {
      return TerrainBiome.VALLEY;
    }
    if (Math.hypot(x - 10, z - 174) < 64 && h < 3.4) {
      return TerrainBiome.VALLEY;
    }
    if (Math.hypot(x - 176, z + 12) < 62 && h >= 2.1) {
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
    if (roads.length === 0) return false;
    const bridges = getRoadSpatialIndex(roads).bridges;
    for (let i = 0; i < bridges.length; i++) {
      const r = bridges[i];
      if (this.distToSegment(x, z, r.x1, r.z1, r.x2, r.z2) < r.width * 0.9) {
        return true;
      }
    }
    return false;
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

    const nearbyBuildings = this.queryNearbyBuildings(
      x,
      z,
      Math.max(width, depth) + 12,
      existingBuildings
    );
    for (let i = 0; i < nearbyBuildings.length; i++) {
      const b = nearbyBuildings[i];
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
      const onBridge = this.isOnBridge(wx, wz, roads);
      if (!onBridge && this.getHeight(wx, wz) < this.WATER_LEVEL + 0.15) continue;
      const nearby = this.queryNearbyBuildings(wx, wz, 12, buildings);
      if (nearby.some((other) => this.isPointInsideBuilding(wx, wz, other, 0.35))) continue;
      return [wx, wz];
    }

    return this.getBuildingExteriorSpot(building, lateralOffset, extraOutward);
  },
};
