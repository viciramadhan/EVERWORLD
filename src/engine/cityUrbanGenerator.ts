import {
  TROPICAL_RUIN_LANDMARKS,
  VILLAGE_ENVIRONMENT_PROPS,
} from '../assets/assetManifests';
import {
  BUILDING_TYPE_META,
  Building,
  BuildingType,
  RoadSegment,
  SettlementRegion,
  getBuildingDepth,
  getBuildingWidth,
  isRealPhysicalBuilding,
} from '../model/worldModels';
import { TerrainEngine } from './terrainEngine';

export const MIN_REAL_BUILDINGS_PER_REGION = 100;
export const TARGET_REAL_BUILDINGS_PER_REGION = 104;

export type UrbanRegionFlavor =
  | 'CAPITAL'
  | 'PORT'
  | 'MINING'
  | 'ARCANE'
  | 'FARM'
  | 'FOREST'
  | 'ALPINE'
  | 'TRADE';

export interface RegionUrbanPlan {
  regionId: string;
  shortName: string;
  anchorX: number;
  anchorZ: number;
  maxRadius: number;
  flavor: UrbanRegionFlavor;
}

/**
 * Planned urban district anchors for all 15 regions across the 5x expanded continent.
 * Compact inner regions expand into their sculpted adjacent urban terraces so core starter
 * landmarks, rivers, and props stay 100% preserved while every city hosts 100+ real buildings.
 */
export const REGION_URBAN_PLANS: Record<string, RegionUrbanPlan> = {
  reg_everdale: {
    regionId: 'reg_everdale',
    shortName: 'Everdale',
    anchorX: 22,
    anchorZ: 82,
    maxRadius: 72,
    flavor: 'CAPITAL',
  },
  reg_oakhaven: {
    regionId: 'reg_oakhaven',
    shortName: 'Oakhaven',
    anchorX: -88,
    anchorZ: 16,
    maxRadius: 70,
    flavor: 'PORT',
  },
  reg_ironcrest: {
    regionId: 'reg_ironcrest',
    shortName: 'Ironcrest',
    anchorX: 112,
    anchorZ: -14,
    maxRadius: 70,
    flavor: 'MINING',
  },
  reg_aetherion: {
    regionId: 'reg_aetherion',
    shortName: 'Aetherion',
    anchorX: 0,
    anchorZ: -112,
    maxRadius: 74,
    flavor: 'ARCANE',
  },
  reg_sunmeadow: {
    regionId: 'reg_sunmeadow',
    shortName: 'Sunmeadow',
    anchorX: 98,
    anchorZ: 96,
    maxRadius: 74,
    flavor: 'FARM',
  },
  reg_coralbay: {
    regionId: 'reg_coralbay',
    shortName: 'Coralbay',
    anchorX: -96,
    anchorZ: 94,
    maxRadius: 74,
    flavor: 'PORT',
  },
  reg_veridia: {
    regionId: 'reg_veridia',
    shortName: 'Veridia',
    anchorX: -110,
    anchorZ: -96,
    maxRadius: 74,
    flavor: 'FOREST',
  },
  reg_frostpeak: {
    regionId: 'reg_frostpeak',
    shortName: 'Frostpeak',
    anchorX: 122,
    anchorZ: -98,
    maxRadius: 74,
    flavor: 'ALPINE',
  },
  reg_greenheart: {
    regionId: 'reg_greenheart',
    shortName: 'Greenheart',
    anchorX: -190,
    anchorZ: 10,
    maxRadius: 78,
    flavor: 'FOREST',
  },
  reg_silverpeak: {
    regionId: 'reg_silverpeak',
    shortName: 'Silverpeak',
    anchorX: 184,
    anchorZ: -12,
    maxRadius: 78,
    flavor: 'MINING',
  },
  reg_solhaven: {
    regionId: 'reg_solhaven',
    shortName: 'Solhaven',
    anchorX: 12,
    anchorZ: 186,
    maxRadius: 80,
    flavor: 'TRADE',
  },
  // 4 New Outer-Continent Metropolises (5x World Expansion)
  reg_nordwatch: {
    regionId: 'reg_nordwatch',
    shortName: 'Nordwatch',
    anchorX: TerrainEngine.NORDWATCH_CITADEL_X,
    anchorZ: TerrainEngine.NORDWATCH_CITADEL_Z,
    maxRadius: 86,
    flavor: 'ALPINE',
  },
  reg_westport: {
    regionId: 'reg_westport',
    shortName: 'Westport',
    anchorX: TerrainEngine.WESTPORT_HARBOR_X,
    anchorZ: TerrainEngine.WESTPORT_HARBOR_Z,
    maxRadius: 86,
    flavor: 'PORT',
  },
  reg_dawnhaven: {
    regionId: 'reg_dawnhaven',
    shortName: 'Dawnhaven',
    anchorX: TerrainEngine.DAWNHAVEN_PLAZA_X,
    anchorZ: TerrainEngine.DAWNHAVEN_PLAZA_Z,
    maxRadius: 88,
    flavor: 'FARM',
  },
  reg_emberhold: {
    regionId: 'reg_emberhold',
    shortName: 'Emberhold',
    anchorX: TerrainEngine.EMBERHOLD_FORGE_X,
    anchorZ: TerrainEngine.EMBERHOLD_FORGE_Z,
    maxRadius: 86,
    flavor: 'MINING',
  },
};

function getPlanForRegion(region: SettlementRegion): RegionUrbanPlan {
  const known = REGION_URBAN_PLANS[region.id];
  if (known) return known;
  return {
    regionId: region.id,
    shortName: region.name.split(' ').slice(-1)[0] || region.name,
    anchorX: region.centerX,
    anchorZ: region.centerZ,
    maxRadius: 82,
    flavor: 'TRADE',
  };
}

/**
 * Guaranteed core civic & functional urban buildings placed first near every city plaza
 * so every region possesses genuine government, education, worship, commercial, dining,
 * industrial, and community institutions.
 */
const MANDATORY_CIVIC_ORDER: BuildingType[] = [
  BuildingType.TOWN_HALL,
  BuildingType.TEMPLE,
  BuildingType.SCHOOL,
  BuildingType.CIVIC_HALL,
  BuildingType.MARKET,
  BuildingType.TAVERN,
  BuildingType.INN,
  BuildingType.BAKERY,
  BuildingType.CLINIC,
  BuildingType.GUARDHOUSE,
  BuildingType.SHOP,
  BuildingType.SHOP,
  BuildingType.WAREHOUSE,
  BuildingType.MILL,
  BuildingType.WORKSHOP,
  BuildingType.FORGE,
  BuildingType.GRANARY,
  BuildingType.STORAGE_SHED,
  BuildingType.TOWNHOUSE,
  BuildingType.STARTER_HOUSE,
];

const DISTRICT_TITLES: Record<BuildingType, string[]> = {
  [BuildingType.TOWN_HALL]: ['Balai Kota', 'Kantor Pemerintahan', 'Gedung Dewan'],
  [BuildingType.TEMPLE]: ['Kuil Kedamaian', 'Rumah Ibadah Agung', 'Sanctuary'],
  [BuildingType.SCHOOL]: ['Akademi Kota', 'Sekolah Rakyat', 'Balai Pendidikan'],
  [BuildingType.CIVIC_HALL]: ['Gedung Komunitas', 'Perpustakaan Umum', 'Balai Serbaguna'],
  [BuildingType.SHOP]: ['Toko Kelontong', 'Butik Tekstil', 'Toko Perkakas', 'Galeri Kerajinan', 'Toko Rempah'],
  [BuildingType.BAKERY]: ['Toko Roti Hangat', 'Kedai Kue & Gandum', 'Oven Artisan'],
  [BuildingType.TAVERN]: ['Restoran & Kedai', 'Rumah Makan', 'Kedai Hangat'],
  [BuildingType.INN]: ['Penginapan Utama', 'Wisma Pengelana', 'Hotel Kota'],
  [BuildingType.MARKET]: ['Pasar Rakyat', 'Balai Niaga', 'Pasar Pagi'],
  [BuildingType.CLINIC]: ['Klinik Kesehatan', 'Apotek Herbal'],
  [BuildingType.GUARDHOUSE]: ['Pos Keamanan', 'Menara Jaga Kota'],
  [BuildingType.WAREHOUSE]: ['Gudang Logistik', 'Depot Dagang', 'Gudang Industri'],
  [BuildingType.MILL]: ['Pabrik Penggilingan', 'Bengkel Mesin & Kayu', 'Kilang Kota'],
  [BuildingType.WORKSHOP]: ['Bengkel Pengrajin', 'Studio Tukang'],
  [BuildingType.FORGE]: ['Pande Besi', 'Bengkel Logam'],
  [BuildingType.GRANARY]: ['Lumbung Pangan', 'Silo Gandum'],
  [BuildingType.STORAGE_SHED]: ['Gudang Peralatan', 'Gudang Material'],
  [BuildingType.FARM]: ['Kebun Kota', 'Ladang Pinggiran'],
  [BuildingType.QUARRY]: ['Pos Batu & Mineral', 'Tambang Pinggiran'],
  [BuildingType.TOWNHOUSE]: ['Rumah Kota', 'Hunian Warga', 'Kediaman Keluarga', 'Rumah Bertingkat'],
  [BuildingType.STARTER_HOUSE]: ['Rumah Penduduk', 'Rumah Taman', 'Pondok Keluarga'],
  [BuildingType.PLAYER_CABIN]: ['Pondok Singgah', 'Wisma Kecil'],
  [BuildingType.DOCK]: ['Dermaga Kota'],
  [BuildingType.AETHER_SPIRE]: ['Menara Aether'],
  [BuildingType.CEMETERY]: ['Taman Makam'],
  [BuildingType.WELL]: ['Sumur Kota'],
  [BuildingType.LANTERN_POST]: ['Lentera Jalan'],
  [BuildingType.CAMPFIRE]: ['Perapian'],
};

function isDryRoadSegment(x1: number, z1: number, x2: number, z2: number): boolean {
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = x1 + (x2 - x1) * t;
    const z = z1 + (z2 - z1) * t;
    if (TerrainEngine.getHeight(x, z) < TerrainEngine.WATER_LEVEL + 0.22) {
      return false;
    }
  }
  return true;
}

/**
 * Generates structured urban avenues, cross-streets, and plaza connectors for a region.
 */
export function generateRegionUrbanStreets(
  region: SettlementRegion,
  existingRoads: RoadSegment[]
): RoadSegment[] {
  const plan = getPlanForRegion(region);
  const existingIds = new Set(existingRoads.map((r) => r.id));
  const out: RoadSegment[] = [];

  const addRoad = (
    suffix: string,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    width: number,
    allowBridge = false
  ): void => {
    const id = `urban_rd_${region.id}_${suffix}`;
    if (existingIds.has(id)) return;
    const dry = isDryRoadSegment(x1, z1, x2, z2);
    if (!dry && !allowBridge) return;
    existingIds.add(id);
    out.push({
      id,
      x1,
      z1,
      x2,
      z2,
      width,
      isBridge: !dry && allowBridge,
    });
  };

  const ax = plan.anchorX;
  const az = plan.anchorZ;
  const span = Math.min(44, Math.floor(plan.maxRadius * 0.56));

  // Main East-West Boulevard (textured cobblestone + sidewalks)
  addRoad('blvd_ew_w', ax - span, az, ax, az, 3.4);
  addRoad('blvd_ew_e', ax, az, ax + span, az, 3.4);
  // Main North-South Avenue
  addRoad('ave_ns_n', ax, az - span, ax, az, 3.2);
  addRoad('ave_ns_s', ax, az, ax, az + span, 3.2);

  // Secondary parallel city streets (creates genuine urban blocks & intersections)
  const crossOffset = 22;
  const crossSpan = Math.min(36, span - 4);
  addRoad('st_north', ax - crossSpan, az - crossOffset, ax + crossSpan, az - crossOffset, 2.2);
  addRoad('st_south', ax - crossSpan, az + crossOffset, ax + crossSpan, az + crossOffset, 2.2);
  addRoad('st_west', ax - crossOffset, az - crossSpan, ax - crossOffset, az + crossSpan, 2.2);
  addRoad('st_east', ax + crossOffset, az - crossSpan, ax + crossOffset, az + crossSpan, 2.2);

  // Connect historical settlement center to its urban district plaza if offset
  const linkDist = Math.hypot(region.centerX - ax, region.centerZ - az);
  if (linkDist > 12) {
    const midX = (region.centerX + ax) * 0.5;
    const midZ = (region.centerZ + az) * 0.5;
    addRoad('link_1', region.centerX, region.centerZ, midX, midZ, 2.6, true);
    addRoad('link_2', midX, midZ, ax, az, 2.6, true);
  }

  return out;
}

function pickBuildingTypeForLot(
  relX: number,
  relZ: number,
  lotIdx: number,
  flavor: UrbanRegionFlavor,
  mandatoryQueue: BuildingType[]
): BuildingType {
  if (mandatoryQueue.length > 0) {
    return mandatoryQueue.shift()!;
  }

  const dist = Math.hypot(relX, relZ);

  // Inner civic & commercial ring around the central avenue intersection
  if (dist < 26) {
    const corePool: BuildingType[] = [
      BuildingType.SHOP,
      BuildingType.TOWNHOUSE,
      BuildingType.TAVERN,
      BuildingType.BAKERY,
      BuildingType.CIVIC_HALL,
      BuildingType.SHOP,
      BuildingType.INN,
      BuildingType.MARKET,
      BuildingType.SCHOOL,
      BuildingType.TEMPLE,
    ];
    return corePool[lotIdx % corePool.length];
  }

  // Industrial & artisan district in the East-Southeast quadrant
  if (relX > 12 && relZ < -8) {
    const indPool: BuildingType[] =
      flavor === 'MINING'
        ? [
            BuildingType.FORGE,
            BuildingType.WAREHOUSE,
            BuildingType.MILL,
            BuildingType.WORKSHOP,
            BuildingType.QUARRY,
            BuildingType.STORAGE_SHED,
            BuildingType.TOWNHOUSE,
          ]
        : flavor === 'FARM'
          ? [
              BuildingType.GRANARY,
              BuildingType.MILL,
              BuildingType.FARM,
              BuildingType.WAREHOUSE,
              BuildingType.WORKSHOP,
              BuildingType.STORAGE_SHED,
              BuildingType.STARTER_HOUSE,
            ]
          : [
              BuildingType.WAREHOUSE,
              BuildingType.MILL,
              BuildingType.WORKSHOP,
              BuildingType.STORAGE_SHED,
              BuildingType.GRANARY,
              BuildingType.FORGE,
              BuildingType.TOWNHOUSE,
            ];
    return indPool[lotIdx % indPool.length];
  }

  // Mid-city mixed commercial & townhouse avenues
  if (dist < 44) {
    const midPool: BuildingType[] = [
      BuildingType.TOWNHOUSE,
      BuildingType.SHOP,
      BuildingType.TOWNHOUSE,
      BuildingType.BAKERY,
      BuildingType.STARTER_HOUSE,
      BuildingType.TAVERN,
      BuildingType.TOWNHOUSE,
      BuildingType.SHOP,
      BuildingType.CIVIC_HALL,
      BuildingType.WAREHOUSE,
      BuildingType.CLINIC,
      BuildingType.SCHOOL,
    ];
    return midPool[lotIdx % midPool.length];
  }

  // Outer residential neighborhoods with neighborhood shops, temples, and parks
  const outerPool: BuildingType[] = [
    BuildingType.TOWNHOUSE,
    BuildingType.STARTER_HOUSE,
    BuildingType.TOWNHOUSE,
    BuildingType.PLAYER_CABIN,
    BuildingType.STARTER_HOUSE,
    BuildingType.SHOP,
    BuildingType.TOWNHOUSE,
    BuildingType.BAKERY,
    BuildingType.STARTER_HOUSE,
    BuildingType.TAVERN,
    BuildingType.TEMPLE,
    BuildingType.GUARDHOUSE,
    BuildingType.WAREHOUSE,
    BuildingType.MILL,
  ];
  return outerPool[lotIdx % outerPool.length];
}

function isLotValid(
  x: number,
  z: number,
  type: BuildingType,
  rotationDeg: number,
  allBuildings: Building[],
  roads: RoadSegment[],
  otherRegions: SettlementRegion[],
  strictTerrain = true
): boolean {
  const meta = BUILDING_TYPE_META[type];
  const rotated = Math.abs(rotationDeg % 180) === 90;
  const width = rotated ? meta.depth : meta.width;
  const depth = rotated ? meta.width : meta.depth;
  const halfW = width * 0.5;
  const halfD = depth * 0.5;
  const maxHalf = Math.max(halfW, halfD);

  // Stay safely inside expanded 5x world boundary
  const bound = TerrainEngine.WORLD_MAX - 14;
  if (Math.abs(x) + halfW > bound || Math.abs(z) + halfD > bound) {
    return false;
  }

  // Keep player spawn (0, 0) completely open
  if (Math.hypot(x, z) < 10.5) return false;

  // Avoid encroaching right on top of another region's center plaza
  for (let i = 0; i < otherRegions.length; i++) {
    const other = otherRegions[i];
    if (Math.hypot(x - other.centerX, z - other.centerZ) < 18) {
      return false;
    }
  }

  // Terrain dry-ground & slope validation (strictly above WATER_LEVEL + 0.42 across footprint)
  const samplePts: Array<[number, number]> = [
    [x, z],
    [x - halfW, z - halfD],
    [x + halfW, z - halfD],
    [x - halfW, z + halfD],
    [x + halfW, z + halfD],
  ];
  let minH = Number.MAX_VALUE;
  let maxH = -Number.MAX_VALUE;
  const maxSlope = strictTerrain ? 0.62 : 0.85;
  const maxDelta = strictTerrain ? 2.2 : 3.1;
  for (let i = 0; i < samplePts.length; i++) {
    const [px, pz] = samplePts[i];
    const h = TerrainEngine.getHeight(px, pz);
    if (h < TerrainEngine.WATER_LEVEL + 0.42) return false;
    if (TerrainEngine.getSlope(px, pz) > maxSlope) return false;
    if (h < minH) minH = h;
    if (h > maxH) maxH = h;
  }
  if (maxH - minH > maxDelta) return false;

  // Keep streets, boulevards, and bridges completely unobstructed
  if (TerrainEngine.isOnRoad(x, z, roads, maxHalf + 0.35)) {
    return false;
  }

  // O(1) spatial query: strictly zero footprint overlap with any existing building (+0.9m alley clearance)
  const nearby = TerrainEngine.queryNearbyBuildings(x, z, maxHalf + 10, allBuildings);
  for (let i = 0; i < nearby.length; i++) {
    const b = nearby[i];
    const bw = getBuildingWidth(b);
    const bd = getBuildingDepth(b);
    const minSepX = (width + bw) * 0.5 + 0.9;
    const minSepZ = (depth + bd) * 0.5 + 0.9;
    if (Math.abs(x - b.x) < minSepX && Math.abs(z - b.z) < minSepZ) {
      return false;
    }
  }

  // Avoid Everdale / starter village handcrafted props & tropical ruins
  if (Math.abs(x) < 160 && Math.abs(z) < 160) {
    for (let i = 0; i < VILLAGE_ENVIRONMENT_PROPS.length; i++) {
      const prop = VILLAGE_ENVIRONMENT_PROPS[i];
      if (Math.abs(x - prop.x) < halfW + 1.8 && Math.abs(z - prop.z) < halfD + 1.8) {
        return false;
      }
    }
    for (let i = 0; i < TROPICAL_RUIN_LANDMARKS.length; i++) {
      const ruin = TROPICAL_RUIN_LANDMARKS[i];
      if (Math.hypot(x - ruin.x, z - ruin.z) < maxHalf + 4.5) {
        return false;
      }
    }
  }

  return true;
}

function chooseFacingRotation(relX: number, relZ: number): number {
  // Orient building facades realistically toward the nearest main boulevard or cross-street
  const distToEW = Math.min(Math.abs(relZ), Math.abs(relZ - 22), Math.abs(relZ + 22));
  const distToNS = Math.min(Math.abs(relX), Math.abs(relX - 22), Math.abs(relX + 22));
  if (distToEW <= distToNS) {
    const nearestStreetZ =
      Math.abs(relZ) <= Math.abs(relZ - 22) && Math.abs(relZ) <= Math.abs(relZ + 22)
        ? 0
        : relZ > 0
          ? 22
          : -22;
    return relZ > nearestStreetZ ? 180 : 0;
  }
  const nearestStreetX =
    Math.abs(relX) <= Math.abs(relX - 22) && Math.abs(relX) <= Math.abs(relX + 22)
      ? 0
      : relX > 0
        ? 22
        : -22;
  return relX > nearestStreetX ? 270 : 90;
}

/**
 * Expands a single region with a realistic, street-aligned urban city grid until it reaches
 * `targetCount` (>= 100) genuine physical non-prop buildings. Mutates `allBuildings` by pushing
 * newly created buildings and returns the newly added slice.
 */
export function expandRegionToUrbanStandard(
  region: SettlementRegion,
  allRegions: SettlementRegion[],
  allBuildings: Building[],
  roads: RoadSegment[],
  targetCount = TARGET_REAL_BUILDINGS_PER_REGION
): Building[] {
  const existingInRegion = allBuildings.filter(
    (b) => b.regionId === region.id && isRealPhysicalBuilding(b.type)
  );
  if (existingInRegion.length >= targetCount) return [];

  const plan = getPlanForRegion(region);
  const otherRegions = allRegions.filter((r) => r.id !== region.id);
  const existingTypes = new Set(existingInRegion.map((b) => b.type));
  const existingIds = new Set(allBuildings.map((b) => b.id));

  // Build mandatory queue omitting types already present only for unique singletons
  const mandatoryQueue: BuildingType[] = MANDATORY_CIVIC_ORDER.filter(
    (t) =>
      !existingTypes.has(t) ||
      t === BuildingType.SHOP ||
      t === BuildingType.TOWNHOUSE ||
      t === BuildingType.TAVERN
  );

  const added: Building[] = [];
  let currentRealCount = existingInRegion.length;
  let seq = 1;

  const tryPlace = (
    x: number,
    z: number,
    relX: number,
    relZ: number,
    strictTerrain: boolean,
    fallbackType?: BuildingType
  ): boolean => {
    const rot = chooseFacingRotation(relX, relZ);
    const chosenType =
      fallbackType ??
      pickBuildingTypeForLot(relX, relZ, seq - 1, plan.flavor, mandatoryQueue);

    if (!isLotValid(x, z, chosenType, rot, allBuildings, roads, otherRegions, strictTerrain)) {
      // If a large civic building didn't fit this tight corner, push it back to the front of mandatoryQueue
      if (!fallbackType && MANDATORY_CIVIC_ORDER.includes(chosenType) && !existingTypes.has(chosenType)) {
        mandatoryQueue.unshift(chosenType);
      }
      return false;
    }

    let id = `bld_city_${region.id}_${seq}`;
    while (existingIds.has(id)) {
      seq++;
      id = `bld_city_${region.id}_${seq}`;
    }
    existingIds.add(id);

    const titles = DISTRICT_TITLES[chosenType] ?? [BUILDING_TYPE_META[chosenType].displayName];
    const title = titles[(seq - 1) % titles.length];

    const building: Building = {
      id,
      type: chosenType,
      name: `${title} ${plan.shortName} #${seq}`,
      x: Math.round(x * 10) / 10,
      z: Math.round(z * 10) / 10,
      y: TerrainEngine.getHeight(x, z),
      regionId: region.id,
      rotationDeg: rot,
      condition: 100,
      needsRepair: false,
      isRepaired: false,
      level: chosenType === BuildingType.TOWN_HALL || chosenType === BuildingType.TEMPLE ? 2 : 1,
      ownerNpcIds: [],
      isPlayerBuilt: false,
      builtByArchitect: false,
      hasInterior: true,
      furniture: [],
    };

    allBuildings.push(building);
    added.push(building);
    existingTypes.add(chosenType);
    currentRealCount++;
    seq++;
    return true;
  };

  // Pass 1: Structured urban city blocks arranged radially outward from central civic plaza
  const candidateLots: Array<{ x: number; z: number; relX: number; relZ: number; dist: number }> = [];
  const stepX = 8.4;
  const stepZ = 8.0;
  const maxCols = Math.ceil(plan.maxRadius / stepX);
  const maxRows = Math.ceil(plan.maxRadius / stepZ);

  for (let gx = -maxCols; gx <= maxCols; gx++) {
    for (let gz = -maxRows; gz <= maxRows; gz++) {
      const relX = gx * stepX;
      const relZ = gz * stepZ;
      const dist = Math.hypot(relX, relZ);
      // Keep central civic plaza square (dist < 7.5) open for town fountain/gathering
      if (dist < 7.5 || dist > plan.maxRadius) continue;
      candidateLots.push({
        x: plan.anchorX + relX,
        z: plan.anchorZ + relZ,
        relX,
        relZ,
        dist,
      });
    }
  }

  // Sort inner-to-outer so Civic Center forms tightly around the central plaza, then Commercial, then Residential
  candidateLots.sort((a, b) => a.dist - b.dist || a.relZ - b.relZ || a.relX - b.relX);

  for (let i = 0; i < candidateLots.length && currentRealCount < targetCount; i++) {
    const lot = candidateLots[i];
    tryPlace(lot.x, lot.z, lot.relX, lot.relZ, true);
  }

  // Pass 2: Expanded suburban & terraced ring if local coastline/cliffs carved out Pass 1 lots
  if (currentRealCount < targetCount) {
    const extRadius = plan.maxRadius + 38;
    const extStep = 7.4;
    const extCols = Math.ceil(extRadius / extStep);
    const extLots: Array<{ x: number; z: number; relX: number; relZ: number; dist: number }> = [];
    for (let gx = -extCols; gx <= extCols; gx++) {
      for (let gz = -extCols; gz <= extCols; gz++) {
        const relX = gx * extStep + 3.7;
        const relZ = gz * extStep + 3.7;
        const dist = Math.hypot(relX, relZ);
        if (dist < 10 || dist > extRadius) continue;
        extLots.push({
          x: plan.anchorX + relX,
          z: plan.anchorZ + relZ,
          relX,
          relZ,
          dist,
        });
      }
    }
    extLots.sort((a, b) => a.dist - b.dist);
    for (let i = 0; i < extLots.length && currentRealCount < targetCount; i++) {
      const lot = extLots[i];
      // Use compact urban building types if queue is empty so every suburban niche fills cleanly
      const compactType =
        mandatoryQueue.length > 0
          ? undefined
          : i % 4 === 0
            ? BuildingType.SHOP
            : i % 5 === 0
              ? BuildingType.BAKERY
              : BuildingType.TOWNHOUSE;
      tryPlace(lot.x, lot.z, lot.relX, lot.relZ, false, compactType);
    }
  }

  return added;
}

/**
 * Expands every settlement region in the world so each has structured streets and >= 100 real physical buildings.
 */
export function expandAllRegionsToUrbanStandard(
  regions: SettlementRegion[],
  buildings: Building[],
  roads: RoadSegment[],
  targetCount = TARGET_REAL_BUILDINGS_PER_REGION
): { addedRoads: RoadSegment[]; addedBuildings: Building[] } {
  const addedRoads: RoadSegment[] = [];
  const addedBuildings: Building[] = [];

  for (const region of regions) {
    const cityRoads = generateRegionUrbanStreets(region, roads);
    for (const rd of cityRoads) {
      roads.push(rd);
      addedRoads.push(rd);
    }
  }

  for (const region of regions) {
    const cityBlds = expandRegionToUrbanStandard(
      region,
      regions,
      buildings,
      roads,
      targetCount
    );
    for (const b of cityBlds) {
      addedBuildings.push(b);
    }
  }

  return { addedRoads, addedBuildings };
}
