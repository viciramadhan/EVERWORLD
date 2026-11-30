import {
  ChronicleCategory,
  ChronicleEntry,
  CivilizationTier,
  GameFlowStage,
  GraphicsQualityPreset,
  HERO_PROFESSION_META,
  HeroBackground,
  HeroProfile,
  MAGIC_INTENSITY_META,
  MagicIntensity,
  VillagePolicy,
  WORLD_EVOLUTION_ERA_META,
  WorldConfig,
  WorldType,
  createDefaultHeroProfile,
  createDefaultWorldConfig,
} from '../model/blueprintModels';
import {
  Building,
  BuildingType,
  EverworldUiState,
  LifeStage,
  NpcAccessory,
  NpcEntity,
  NpcLodTier,
  OCCUPATION_INFO,
  Occupation,
  Personality,
  PlayerAnimState,
  PlayerState,
  Quest,
  ResourceItem,
  ResourceNode,
  ResourceNodeType,
  RESOURCE_NODE_META,
  RoadSegment,
  Season,
  SettlementRegion,
  WeatherType,
  createDefaultEconomy,
} from '../model/worldModels';
import { BurialAndLegacyEngine } from './BurialAndLegacyEngine';
import { EcologyEngine } from './ecologyEngine';
import { initializeHumanDefaults } from './HumanLifeEngine';
import { LifeSimulationKernel } from './LifeSimulationKernel';
import { LivingMythosOrchestrator } from './livingMythosOrchestrator';
import { NpcLifeSimulator } from './npcLifeSimulator';
import { SeededRandom, hashString } from './prng';
import { TechAndPoliticsEngine } from './techAndPoliticsEngine';
import { TerrainEngine } from './terrainEngine';

function createRegions(config: WorldConfig): SettlementRegion[] {
  const base: SettlementRegion[] = [
    { id: 'reg_everdale', name: 'Desa Everdale', centerX: 18, centerZ: 0, specialty: 'Pertanian & Pertukangan', prosperity: 46 },
    { id: 'reg_oakhaven', name: 'Pelabuhan Oakhaven', centerX: -44, centerZ: 16, specialty: 'Perkayuan & Perikanan Sungai', prosperity: 42 },
    { id: 'reg_ironcrest', name: 'Pos Tambang Ironcrest', centerX: 58, centerZ: -14, specialty: 'Bijih Besi & Pandai Besi', prosperity: 44 },
  ];
  if (
    config.worldType === WorldType.FANTASY ||
    config.worldType === WorldType.HYBRID ||
    config.civilizationTier === CivilizationTier.ANCIENT_REALMS
  ) {
    base.push({
      id: 'reg_aetherion',
      name: 'Benteng Aetherion',
      centerX: -2,
      centerZ: -48,
      specialty: 'Riset Kristal & Menara Aether',
      prosperity: 48,
    });
  }
  return base;
}

function createInitialBuildings(config: WorldConfig): Building[] {
  const bld = (
    id: string,
    type: BuildingType,
    name: string,
    x: number,
    z: number,
    regionId = 'reg_everdale',
    needsRepair = false,
    furniture: string[] = []
  ): Building => ({
    id,
    type,
    name,
    x,
    z,
    y: TerrainEngine.getHeight(x, z),
    regionId,
    rotationDeg: 0,
    condition: needsRepair ? 52 : 100,
    needsRepair,
    isRepaired: false,
    level: 1,
    ownerNpcIds: [],
    isPlayerBuilt: false,
    builtByArchitect: false,
    hasInterior: true,
    furniture,
  });

  const list: Building[] = [
    bld('bld_well', BuildingType.WELL, 'Sumur Tengah Everdale', 18, 0, 'reg_everdale', false, ['Ember Kayu', 'Katrol Batu']),
    bld('bld_house_1', BuildingType.STARTER_HOUSE, 'Rumah Warga #1 (Keluarga Ardi)', 12, -6, 'reg_everdale', true, ['Tempat Tidur', 'Perapian']),
    bld('bld_house_2', BuildingType.STARTER_HOUSE, 'Rumah Warga #2 (Keluarga Sari)', 24, -6, 'reg_everdale', false, ['Tempat Tidur', 'Meja Makan']),
    bld('bld_house_3', BuildingType.STARTER_HOUSE, 'Rumah Warga #3 (Wisma Pengrajin)', 25, 6, 'reg_everdale', false, ['Tempat Tidur', 'Rak Kayu']),
    bld('bld_farm_1', BuildingType.FARM, 'Ladang Gandum Barat', 11, 7, 'reg_everdale', false, ['Gudang Alat Tani']),
    bld('bld_market_1', BuildingType.MARKET, 'Pasar Everdale', 18, -10, 'reg_everdale', false, ['Kios Pangan', 'Kios Material']),
    bld('bld_quarry_1', BuildingType.QUARRY, 'Tambang Batu Timur', 34, -3, 'reg_everdale', false, ['Katrol Tambang', 'Kereta Batu']),

    bld('bld_oak_dock', BuildingType.DOCK, 'Dermaga Sungai Oakhaven', -34, 14, 'reg_oakhaven', false, ['Perahu Kayu', 'Peti Ikan']),
    bld('bld_oak_house', BuildingType.STARTER_HOUSE, 'Rumah Sungai Oakhaven', -44, 16, 'reg_oakhaven', false, ['Tempat Tidur', 'Jaring Ikan']),
    bld('bld_oak_shed', BuildingType.STORAGE_SHED, 'Gudang Kayu Oakhaven', -48, 22, 'reg_oakhaven', false, ['Tumpukan Papan']),

    bld('bld_iron_forge', BuildingType.FORGE, 'Pande Besi Ironcrest', 58, -14, 'reg_ironcrest', false, ['Tungku Besi', 'Paron Baja']),
    bld('bld_iron_house', BuildingType.STARTER_HOUSE, 'Barak Penambang Ironcrest', 54, -21, 'reg_ironcrest', false, ['Tempat Tidur', 'Lentera Tambang']),
  ];

  if (config.civilizationTier === CivilizationTier.ANCIENT_REALMS) {
    list.push(
      bld('bld_ancient_guard', BuildingType.GUARDHOUSE, 'Benteng Penjaga Everdale', 28, -13, 'reg_everdale', false, [
        'Menara Batu',
        'Rak Perisai',
      ])
    );
  }

  if (
    config.worldType === WorldType.FANTASY ||
    config.worldType === WorldType.HYBRID ||
    config.civilizationTier === CivilizationTier.ANCIENT_REALMS
  ) {
    list.push(
      bld('bld_aether_spire', BuildingType.AETHER_SPIRE, 'Menara Kristal Aetherion', -2, -48, 'reg_aetherion', false, [
        'Inti Kristal',
        'Meja Astronomi',
      ])
    );
  }
  return list;
}

function createInitialRoads(buildings: Building[], config: WorldConfig): RoadSegment[] {
  const well = buildings.find((b) => b.id === 'bld_well')!;
  const roads: RoadSegment[] = buildings
    .filter((b) => b.regionId === 'reg_everdale' && b.id !== 'bld_well')
    .map((b, idx) => ({
      id: `road_init_${idx}`,
      x1: well.x,
      z1: well.z,
      x2: b.x,
      z2: b.z,
      width: 1.7,
      isBridge: false,
    }));

  roads.push({ id: 'road_spawn_bridge', x1: -10, z1: 0, x2: well.x, z2: well.z, width: 2.1, isBridge: false });
  roads.push({ id: 'road_west_bridge', x1: -28, z1: 0, x2: -10, z2: 0, width: 2.6, isBridge: true });
  roads.push({ id: 'road_to_oakhaven', x1: -28, z1: 0, x2: -44, z2: 16, width: 1.9, isBridge: false });
  roads.push({ id: 'road_to_ironcrest', x1: 34, z1: -3, x2: 58, z2: -14, width: 1.9, isBridge: false });

  if (
    config.worldType === WorldType.FANTASY ||
    config.worldType === WorldType.HYBRID ||
    config.civilizationTier === CivilizationTier.ANCIENT_REALMS
  ) {
    roads.push({ id: 'road_to_aetherion', x1: well.x, z1: well.z, x2: -2, z2: -48, width: 1.9, isBridge: false });
  }
  return roads;
}

interface CitizenSeed {
  id: string;
  name: string;
  age: number;
  gender: string;
  stage: LifeStage;
  personality: Personality;
  occ: Occupation;
  homeId: string;
  hhId: string;
  regionId?: string;
  isCaravan?: boolean;
  partnerId?: string | null;
  parents?: string[];
  children?: string[];
  skin: number;
  hair: number;
}

function createInitialCitizens(buildings: Building[], config: WorldConfig): NpcEntity[] {
  const allSeeds: CitizenSeed[] = [
    { id: 'npc_01', name: 'Ardi', age: 34, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.RAJIN, occ: Occupation.FARMER, homeId: 'bld_house_1', hhId: 'hh_ardi', partnerId: 'npc_02', children: ['npc_09'], skin: 0xd9a679, hair: 0x2b2118 },
    { id: 'npc_02', name: 'Maya', age: 31, gender: 'Perempuan', stage: LifeStage.ADULT, personality: Personality.RAMAH, occ: Occupation.MERCHANT, homeId: 'bld_house_1', hhId: 'hh_ardi', partnerId: 'npc_01', children: ['npc_09'], skin: 0xe6ba95, hair: 0x3e2723 },
    { id: 'npc_03', name: 'Budi', age: 39, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BERANI, occ: Occupation.WOODCUTTER, homeId: 'bld_house_2', hhId: 'hh_sari', partnerId: 'npc_04', children: ['npc_10'], skin: 0xc68b59, hair: 0x1f1a17 },
    { id: 'npc_04', name: 'Sari', age: 36, gender: 'Perempuan', stage: LifeStage.ADULT, personality: Personality.BIJAKSANA, occ: Occupation.FARMER, homeId: 'bld_house_2', hhId: 'hh_sari', partnerId: 'npc_03', children: ['npc_10'], skin: 0xe8be9e, hair: 0x4a2e20 },
    { id: 'npc_05', name: 'Tono', age: 29, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.RAJIN, occ: Occupation.MINER, homeId: 'bld_house_3', hhId: 'hh_pengrajin', skin: 0xd29b6e, hair: 0x1e1e1e },
    { id: 'npc_06', name: 'Rina', age: 26, gender: 'Perempuan', stage: LifeStage.ADULT, personality: Personality.KREATIF, occ: Occupation.BLACKSMITH, homeId: 'bld_house_3', hhId: 'hh_pengrajin', skin: 0xf0c9a6, hair: 0x5d3a1a },
    { id: 'npc_07', name: 'Jaka', age: 42, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BERANI, occ: Occupation.GUARD, homeId: 'bld_house_2', hhId: 'hh_sari', skin: 0xc58a5e, hair: 0x2f2f2f },
    { id: 'npc_08', name: 'Lestari', age: 63, gender: 'Perempuan', stage: LifeStage.ELDER, personality: Personality.BIJAKSANA, occ: Occupation.MERCHANT, homeId: 'bld_house_1', hhId: 'hh_ardi', isCaravan: true, skin: 0xddb088, hair: 0xc7c7c7 },
    { id: 'npc_09', name: 'Dito', age: 13, gender: 'Laki-laki', stage: LifeStage.STUDENT, personality: Personality.KREATIF, occ: Occupation.STUDENT, homeId: 'bld_house_1', hhId: 'hh_ardi', parents: ['npc_01', 'npc_02'], skin: 0xe0b18a, hair: 0x2e2219 },
    { id: 'npc_10', name: 'Putri', age: 11, gender: 'Perempuan', stage: LifeStage.STUDENT, personality: Personality.RAMAH, occ: Occupation.STUDENT, homeId: 'bld_house_2', hhId: 'hh_sari', parents: ['npc_03', 'npc_04'], skin: 0xe7bd99, hair: 0x3a251b },

    { id: 'npc_11', name: 'Hendra', age: 37, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.RAJIN, occ: Occupation.WOODCUTTER, homeId: 'bld_oak_house', hhId: 'hh_oakhaven', regionId: 'reg_oakhaven', skin: 0xc99062, hair: 0x251a14 },
    { id: 'npc_12', name: 'Dewi', age: 33, gender: 'Perempuan', stage: LifeStage.ADULT, personality: Personality.RAMAH, occ: Occupation.MERCHANT, homeId: 'bld_oak_house', hhId: 'hh_oakhaven', regionId: 'reg_oakhaven', isCaravan: true, skin: 0xeac29d, hair: 0x3e261c },
    { id: 'npc_13', name: 'Bagus', age: 28, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BERANI, occ: Occupation.GUARD, homeId: 'bld_oak_house', hhId: 'hh_oakhaven', regionId: 'reg_oakhaven', skin: 0xd69f72, hair: 0x1f1f1f },

    { id: 'npc_14', name: 'Guntur', age: 41, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BERANI, occ: Occupation.BLACKSMITH, homeId: 'bld_iron_house', hhId: 'hh_ironcrest', regionId: 'reg_ironcrest', skin: 0xc48655, hair: 0x2a2522 },
    { id: 'npc_15', name: 'Sinta', age: 30, gender: 'Perempuan', stage: LifeStage.ADULT, personality: Personality.RAJIN, occ: Occupation.MINER, homeId: 'bld_iron_house', hhId: 'hh_ironcrest', regionId: 'reg_ironcrest', skin: 0xe2b58c, hair: 0x4b3022 },
    { id: 'npc_16', name: 'Wawan', age: 35, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BIJAKSANA, occ: Occupation.MINER, homeId: 'bld_iron_house', hhId: 'hh_ironcrest', regionId: 'reg_ironcrest', skin: 0xd1996a, hair: 0x221c18 },
  ];

  const seeds =
    config.civilizationTier === CivilizationTier.FRONTIER_VILLAGE
      ? allSeeds.slice(0, 10)
      : allSeeds;

  return seeds.map((s, idx) => {
    const home = buildings.find((b) => b.id === s.homeId);
    const [startX, startZ] = home
      ? TerrainEngine.getBuildingExteriorSpot(home, ((idx % 3) - 1) * 1.1, 1.05)
      : [
          TerrainEngine.VILLAGE_CENTER_X + ((idx % 3) - 1) * 1.4,
          TerrainEngine.VILLAGE_CENTER_Z + 2.4,
        ];
    const occInfo = OCCUPATION_INFO[s.occ];
    const baseApp = {
      skinColorHex: s.skin,
      hairColorHex: s.hair,
      outfitPrimaryHex: occInfo.primaryColorHex,
      outfitAccentHex: occInfo.accentColorHex,
      accessory: NpcAccessory.NONE,
    };

    return {
      id: s.id,
      name: s.name,
      ageYears: s.age,
      genderPresentation: s.gender,
      lifeStage: s.stage,
      personality: s.personality,
      occupation: s.occ,
      previousOccupation: s.occ,
      energy: 86 - (idx % 3) * 6,
      hunger: 82 - (idx % 4) * 5,
      social: 75,
      happiness: 84,
      coins: 25 + idx * 4,
      skillLevel: s.stage === LifeStage.ADULT ? 2 : 1,
      householdId: s.hhId,
      homeBuildingId: s.homeId,
      homeRegionId: s.regionId ?? 'reg_everdale',
      isCaravan: Boolean(s.isCaravan),
      caravanRouteIndex: 0,
      partnerId: s.partnerId ?? null,
      parentIds: s.parents ?? [],
      childrenIds: s.children ?? [],
      relationships: {},
      x: startX,
      z: startZ,
      y: TerrainEngine.getHeight(startX, startZ),
      facingDeg: 0,
      targetX: startX,
      targetZ: startZ,
      waypoints: [],
      lodTier: NpcLodTier.FULL,
      currentAction: s.isCaravan ? 'Menyiapkan Karavan Dagang' : 'Memulai Aktivitas Pagi',
      workSpotX: startX,
      workSpotZ: startZ,
      appearance: NpcLifeSimulator.appearanceForOccupation(baseApp, s.occ, s.stage),
      memoryLog: [`Tinggal di ${home?.name ?? 'Desa Everdale'} sebagai ${occInfo.displayName}.`],
    };
  });
}

function createWorldResources(
  buildings: Building[],
  roads: RoadSegment[],
  config: WorldConfig
): ResourceNode[] {
  const rng = new SeededRandom(47201);
  const nodes: ResourceNode[] = [];

  const tryPlace = (
    type: ResourceNodeType,
    x: number,
    z: number,
    idx: number,
    scale = 1
  ): boolean => {
    const h = TerrainEngine.getHeight(x, z);
    if (h < TerrainEngine.WATER_LEVEL + 0.45) return false;
    if (Math.hypot(x - TerrainEngine.VILLAGE_CENTER_X, z - TerrainEngine.VILLAGE_CENTER_Z) < 16) return false;
    if (Math.hypot(x + 44, z - 16) < 11) return false;
    if (Math.hypot(x - 58, z + 14) < 11) return false;
    if (Math.hypot(x + 2, z + 48) < 10) return false;
    if (Math.hypot(x, z) < 5.5) return false;
    if (TerrainEngine.isOnRoad(x, z, roads, 1.35)) return false;
    if (buildings.some((b) => Math.hypot(x - b.x, z - b.z) < 5.5)) return false;
    nodes.push({
      id: `res_${type.toLowerCase()}_${idx}`,
      type,
      x,
      z,
      y: h,
      remaining: RESOURCE_NODE_META[type].maxAmount,
      respawnTimer: 0,
      scale,
    });
    return true;
  };

  let placedTrees = 0;
  let attempts = 0;
  while (placedTrees < 150 && attempts < 1400) {
    attempts++;
    const x = rng.nextFloat() * 170 - 75;
    const z = rng.nextFloat() * 170 - 85;
    if (tryPlace(ResourceNodeType.TREE, x, z, placedTrees, 0.85 + rng.nextFloat() * 0.45)) {
      placedTrees++;
    }
  }

  let placedShrubs = 0;
  attempts = 0;
  while (placedShrubs < 230 && attempts < 1600) {
    attempts++;
    const x = rng.nextFloat() * 165 - 72;
    const z = rng.nextFloat() * 165 - 82;
    const type = placedShrubs % 5 === 0 ? ResourceNodeType.HERB_PATCH : ResourceNodeType.SHRUB;
    if (tryPlace(type, x, z, placedShrubs, 0.8 + rng.nextFloat() * 0.4)) {
      placedShrubs++;
    }
  }

  let placedRocks = 0;
  attempts = 0;
  while (placedRocks < 145 && attempts < 1400) {
    attempts++;
    const x = placedRocks < 45 ? 26 + rng.nextFloat() * 58 : rng.nextFloat() * 165 - 70;
    const z = rng.nextFloat() * 155 - 78;
    const type =
      placedRocks < 4
        ? ResourceNodeType.CAVE_ENTRANCE
        : placedRocks % 4 === 0
          ? ResourceNodeType.ORE_VEIN
          : ResourceNodeType.STONE_ROCK;
    if (tryPlace(type, x, z, placedRocks, 0.9 + rng.nextFloat() * 0.5)) {
      placedRocks++;
    }
  }

  if (config.worldType !== WorldType.REALISTIC && config.magicRule !== MagicIntensity.LOW) {
    const manaTarget = Math.max(8, Math.floor(18 * MAGIC_INTENSITY_META[config.magicRule].multiplier));
    let placedMana = 0;
    attempts = 0;
    while (placedMana < manaTarget && attempts < 500) {
      attempts++;
      const x = rng.nextFloat() * 150 - 65;
      const z = rng.nextFloat() * 150 - 75;
      if (tryPlace(ResourceNodeType.MANA_SHARD, x, z, placedMana, 0.9 + rng.nextFloat() * 0.4)) {
        placedMana++;
      }
    }
  }

  const guaranteed: ResourceNode[] = [
    { id: 'res_near_tree_1', type: ResourceNodeType.TREE, x: -4.5, z: -5.0, y: TerrainEngine.getHeight(-4.5, -5.0), remaining: 4, respawnTimer: 0, scale: 1.1 },
    { id: 'res_near_tree_2', type: ResourceNodeType.TREE, x: 5.5, z: -7.5, y: TerrainEngine.getHeight(5.5, -7.5), remaining: 4, respawnTimer: 0, scale: 1.0 },
    { id: 'res_near_rock_1', type: ResourceNodeType.STONE_ROCK, x: 6.0, z: 5.2, y: TerrainEngine.getHeight(6.0, 5.2), remaining: 4, respawnTimer: 0, scale: 1.05 },
    { id: 'res_near_berry_1', type: ResourceNodeType.SHRUB, x: -3.5, z: 4.5, y: TerrainEngine.getHeight(-3.5, 4.5), remaining: 3, respawnTimer: 0, scale: 1.0 },
    { id: 'res_east_cave', type: ResourceNodeType.CAVE_ENTRANCE, x: 44, z: 6, y: TerrainEngine.getHeight(44, 6), remaining: 6, respawnTimer: 0, scale: 1.35 },
    { id: 'res_ironcrest_cave', type: ResourceNodeType.CAVE_ENTRANCE, x: 68, z: -10, y: TerrainEngine.getHeight(68, -10), remaining: 6, respawnTimer: 0, scale: 1.4 },
  ];

  if (config.worldType !== WorldType.REALISTIC) {
    guaranteed.push({
      id: 'res_near_mana_1',
      type: ResourceNodeType.MANA_SHARD,
      x: 7.5,
      z: -14.5,
      y: TerrainEngine.getHeight(7.5, -14.5),
      remaining: 3,
      respawnTimer: 0,
      scale: 1.15,
    });
  }

  return [...guaranteed, ...nodes];
}

function createInitialQuests(): Quest[] {
  return [
    {
      id: 'q_visit_everdale',
      title: 'Kunjungi Desa Everdale',
      description: 'Jelajahi ke timur menuju Sumur Tengah Desa Everdale.',
      targetCount: 1,
      currentCount: 0,
      rewardCoins: 25,
      rewardXp: 30,
      isCompleted: false,
    },
    {
      id: 'q_visit_oakhaven',
      title: 'Seberangi Jembatan ke Oakhaven',
      description: 'Lewati jembatan sungai barat menuju Pelabuhan Oakhaven (-44, 16).',
      targetCount: 1,
      currentCount: 0,
      rewardCoins: 45,
      rewardXp: 55,
      isCompleted: false,
    },
    {
      id: 'q_visit_ironcrest',
      title: 'Ekspedisi Tambang Ironcrest',
      description: 'Jelajahi pegunungan timur menuju Pos Tambang Ironcrest (58, -14).',
      targetCount: 1,
      currentCount: 0,
      rewardCoins: 55,
      rewardXp: 65,
      isCompleted: false,
    },
    {
      id: 'q_gather_resources',
      title: 'Kumpulkan Sumber Daya Alam',
      description: 'Tebang pohon, petik buah, atau tambang batu sebanyak 5 kali.',
      targetCount: 5,
      currentCount: 0,
      rewardCoins: 40,
      rewardXp: 45,
      isCompleted: false,
    },
    {
      id: 'q_craft_item',
      title: 'Rakit Peralatan atau Papan',
      description: 'Gunakan menu Rakit untuk membuat papan, roti, atau perkakas.',
      targetCount: 1,
      currentCount: 0,
      rewardCoins: 30,
      rewardXp: 35,
      isCompleted: false,
    },
    {
      id: 'q_trade_market',
      title: 'Niaga di Pasar Everdale',
      description: 'Jual atau beli barang di Pasar Everdale bersama pedagang desa.',
      targetCount: 1,
      currentCount: 0,
      rewardCoins: 35,
      rewardXp: 40,
      isCompleted: false,
    },
    {
      id: 'q_build_structure',
      title: 'Dirikan Bangunan Pertamamu',
      description: 'Masuk ke mode Bangun dan tempatkan Api Unggun, Pondok, atau Gudang.',
      targetCount: 1,
      currentCount: 0,
      rewardCoins: 60,
      rewardXp: 70,
      isCompleted: false,
    },
  ];
}

export const WorldSimulationFactory = {
  createNewWorld(
    worldConfig: WorldConfig = createDefaultWorldConfig(),
    heroProfile: HeroProfile = createDefaultHeroProfile()
  ): EverworldUiState {
    TerrainEngine.configure(worldConfig);

    const regions = createRegions(worldConfig);
    const buildings = BurialAndLegacyEngine.ensureCemeteryBuilding(createInitialBuildings(worldConfig));
    const roads = createInitialRoads(buildings, worldConfig);
    const initialTime = { minuteOfDay: 480, day: 1, year: 1, season: Season.SEMI };
    const npcs = createInitialCitizens(buildings, worldConfig).map((npc) =>
      initializeHumanDefaults(npc, buildings, initialTime)
    );
    const nodes = createWorldResources(buildings, roads, worldConfig);
    const wildlife = EcologyEngine.spawnInitialWildlife(worldConfig, buildings);
    const lifeSim = LifeSimulationKernel.createInitialLifeSimState({
      config: worldConfig,
      time: initialTime,
      buildings,
      resourceNodes: nodes,
      weather: WeatherType.CERAH,
      windStrength: 0.25,
    });

    const [spawnX, spawnZ]: [number, number] =
      heroProfile.originRegionId === 'reg_oakhaven'
        ? [-40, 17]
        : heroProfile.originRegionId === 'reg_ironcrest'
          ? [52, -13]
          : heroProfile.originRegionId === 'reg_aetherion'
            ? [-2, -41]
            : [0, 0];
    const spawnH = TerrainEngine.getSurfaceHeight(spawnX, spawnZ, roads);

    const profMeta = HERO_PROFESSION_META[heroProfile.profession];
    const starterInv: Partial<Record<ResourceItem, number>> = {
      [ResourceItem.WOOD]: 6,
      [ResourceItem.STONE]: 4,
      [ResourceItem.BREAD]: 2,
      [profMeta.starterTool]: 1,
    };

    let startCoins = 65;
    let startXp = 0;
    let maxStamina = 100;
    if (heroProfile.background === HeroBackground.WANDERER) {
      maxStamina = 125;
    } else if (heroProfile.background === HeroBackground.ARTISAN) {
      starterInv[ResourceItem.WOOD] = (starterInv[ResourceItem.WOOD] ?? 0) + 6;
      starterInv[ResourceItem.STONE] = (starterInv[ResourceItem.STONE] ?? 0) + 4;
      startXp = 25;
    } else if (heroProfile.background === HeroBackground.MERCHANT_HEIR) {
      startCoins += 85;
    } else if (heroProfile.background === HeroBackground.ARCANE_SCHOLAR) {
      starterInv[ResourceItem.MANA_CRYSTAL] = 3;
      starterInv[ResourceItem.MANA_ELIXIR] = 1;
    }

    const player: PlayerState = {
      x: spawnX,
      z: spawnZ,
      y: spawnH,
      vy: 0,
      facingAngle: 0,
      isGrounded: true,
      isSwimming: false,
      isRunning: false,
      isCrouching: false,
      jumpBufferTimer: 0,
      coyoteTimer: 0,
      gatherAnimTimer: 0,
      fallTime: 0,
      landingTimer: 0,
      health: 100,
      maxHealth: 100,
      hunger: 88,
      stamina: maxStamina,
      maxStamina,
      mana: 100,
      maxMana: 100,
      coins: startCoins,
      xp: startXp,
      level: 1 + Math.floor(startXp / 100),
      equippedTool: profMeta.starterTool,
      animState: PlayerAnimState.IDLE,
      profile: heroProfile,
      inventory: starterInv,
    };

    const tierDelta =
      worldConfig.civilizationTier === CivilizationTier.FRONTIER_VILLAGE
        ? -6
        : worldConfig.civilizationTier === CivilizationTier.ANCIENT_REALMS
          ? 8
          : 0;
    const treasuryBonus =
      worldConfig.civilizationTier === CivilizationTier.FRONTIER_VILLAGE
        ? -40
        : worldConfig.civilizationTier === CivilizationTier.ANCIENT_REALMS
          ? 90
          : 0;

    const initEra = TechAndPoliticsEngine.computeEvolutionEra(buildings, npcs.length, 44, 1, 0);

    const chronicle: ChronicleEntry[] = [
      {
        id: 'chr_init_1',
        year: 1,
        day: 1,
        category: ChronicleCategory.FOUNDATION,
        title: `Fajar ${worldConfig.worldName}`,
        detail: `${heroProfile.name} (${profMeta.displayName}) memulai perjalanan di era ${WORLD_EVOLUTION_ERA_META[initEra].title}.`,
      },
      {
        id: 'chr_init_2',
        year: 1,
        day: 1,
        category: ChronicleCategory.ECONOMY,
        title: 'Jaringan Permukiman Terhubung',
        detail:
          'Desa Everdale, Pelabuhan Oakhaven, dan Pos Ironcrest mulai bertukar sumber daya lewat jembatan barat.',
      },
      {
        id: 'chr_init_3',
        year: 1,
        day: 1,
        category: ChronicleCategory.ECOLOGY,
        title: 'Ekosistem Lembah Hidup',
        detail: `${wildlife.length} satwa liar & ${nodes.length} titik sumber daya tersebar di seluruh benua.`,
      },
    ];

    const baseEcon = createDefaultEconomy();

    return {
      isLoaded: true,
      flowStage: GameFlowStage.TITLE_MENU,
      showTitleGate: true,
      hasExistingSave: false,
      offlineSummary: null,
      worldConfig,
      time: initialTime,
      weather: WeatherType.CERAH,
      windStrength: 0.25,
      player,
      regions,
      npcs,
      wildlife,
      buildings,
      roads,
      resourceNodes: nodes,
      lifeSim,
      livingMythos: LivingMythosOrchestrator.createInitialState({
        time: initialTime,
        regions,
        buildings,
        npcs,
        cells: lifeSim.cells,
        seed: hashString(worldConfig.worldName) + 2026,
      }),
      economy: {
        ...baseEcon,
        foodSupply: Math.max(18, 36 + tierDelta),
        woodSupply: Math.max(10, 18 + tierDelta),
        stoneSupply: Math.max(8, 14 + Math.floor(tierDelta / 2)),
        oreSupply: worldConfig.civilizationTier === CivilizationTier.ANCIENT_REALMS ? 9 : 5,
        treasury: Math.max(50, 130 + treasuryBonus),
        prosperity: worldConfig.civilizationTier === CivilizationTier.ANCIENT_REALMS ? 52 : 44,
        employmentRate: 100,
      },
      society: {
        activePolicy: VillagePolicy.BALANCED_CHARTER,
        taxRatePct: 8,
        regionalHarmony: 82,
        councilLeaderName: 'Tetua Lestari',
      },
      unlockedTechIds: [],
      evolutionEra: initEra,
      chronicle,
      architect: {
        statusLabel: `Mengamati ${worldConfig.worldName} • Siap Evaluasi`,
        decisionCycle: 0,
        evaluationTimer: 18,
        repairedStarterHouse: false,
        activeProject: null,
        eventLog: [
          'Desa Everdale dibangun di (18.0, 0.66, 0.0) beserta Pelabuhan Oakhaven & Pos Ironcrest.',
          'Rumah Warga #1 terdeteksi butuh perbaikan struktur.',
          'AI World Architect siap menjalankan siklus utilitas lokal.',
        ],
      },
      quests: createInitialQuests(),
      performance: {
        fps: 60,
        activeChunks: 9,
        visibleBuildings: buildings.length,
        fullAiNpcs: npcs.length,
        backgroundAiNpcs: 0,
      },
      audioMuted: false,
      isPaused: false,
      graphicsQuality: GraphicsQualityPreset.HIGH,
      cameraSensitivity: 1.0,
      discoveredRegionIds: [heroProfile.originRegionId],
      discoveredWildlifeKinds: [],
      activeInteriorBuildingId: null,
      activeSheet: 'NONE' as EverworldUiState['activeSheet'],
      selectedTarget: null,
      placementType: null,
      placementRotationDeg: 0,
      mapWaypoint: null,
      showMinimap: true,
      statusToast: null,
      activeChunkLabel: 'Chunk (0, 0) • Lembah Everdale',
      lightningFlashAlpha: 0,
      lastSavedTimestamp: 0,
    };
  },
};
