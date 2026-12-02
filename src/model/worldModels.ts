import {
  ChronicleEntry,
  GraphicsQualityPreset,
  HeroProfile,
  SocietyState,
  WILDLIFE_KIND_META,
  WildlifeEntity,
  WildlifeKind,
  WorldConfig,
  WorldEvolutionEra,
  GameFlowStage,
  createDefaultHeroProfile,
  createDefaultWorldConfig,
} from './blueprintModels';
import type {
  DiseaseInstance,
  HumanLifecycleStage,
  LifeSimulationState,
  OccupationHistoryEntry,
  ResidenceHistoryEntry,
} from './lifeModels';
import type { LivingMythosState } from './livingMythosModels';

export enum Season {
  SEMI = 'SEMI',
  PANAS = 'PANAS',
  GUGUR = 'GUGUR',
  DINGIN = 'DINGIN',
}

export const SEASON_DISPLAY: Record<Season, string> = {
  [Season.SEMI]: 'Musim Semi',
  [Season.PANAS]: 'Musim Panas',
  [Season.GUGUR]: 'Musim Gugur',
  [Season.DINGIN]: 'Musim Dingin',
};

export enum WeatherType {
  CERAH = 'CERAH',
  KABUT = 'KABUT',
  HUJAN = 'HUJAN',
  BADAI_PETIR = 'BADAI_PETIR',
}

export interface WeatherInfo {
  displayName: string;
  cropGrowthMultiplier: number;
  npcOutdoorPenalty: number;
}

export const WEATHER_INFO: Record<WeatherType, WeatherInfo> = {
  [WeatherType.CERAH]: { displayName: 'Cerah', cropGrowthMultiplier: 1.15, npcOutdoorPenalty: 0 },
  [WeatherType.KABUT]: { displayName: 'Kabut Pagi', cropGrowthMultiplier: 0.95, npcOutdoorPenalty: 0.1 },
  [WeatherType.HUJAN]: { displayName: 'Hujan', cropGrowthMultiplier: 1.3, npcOutdoorPenalty: 0.45 },
  [WeatherType.BADAI_PETIR]: { displayName: 'Badai Petir', cropGrowthMultiplier: 0.85, npcOutdoorPenalty: 0.85 },
};

export enum ItemCategory {
  MATERIAL = 'MATERIAL',
  CONSUMABLE = 'CONSUMABLE',
  TOOL = 'TOOL',
  ARCANE = 'ARCANE',
}

export const ITEM_CATEGORY_DISPLAY: Record<ItemCategory, string> = {
  [ItemCategory.MATERIAL]: 'Material',
  [ItemCategory.CONSUMABLE]: 'Konsumsi',
  [ItemCategory.TOOL]: 'Perkakas',
  [ItemCategory.ARCANE]: 'Aether',
};

export enum ItemRarity {
  COMMON = 'COMMON',
  UNCOMMON = 'UNCOMMON',
  RARE = 'RARE',
  ARCANE = 'ARCANE',
}

export const ITEM_RARITY_INFO: Record<ItemRarity, { label: string; colorHex: number }> = {
  [ItemRarity.COMMON]: { label: 'Umum', colorHex: 0xb0b8c1 },
  [ItemRarity.UNCOMMON]: { label: 'Pilihan', colorHex: 0x56c27d },
  [ItemRarity.RARE]: { label: 'Langka', colorHex: 0x4fa8e8 },
  [ItemRarity.ARCANE]: { label: 'Aether', colorHex: 0xd9ad5b },
};

export enum ResourceItem {
  WOOD = 'WOOD',
  PLANK = 'PLANK',
  STONE = 'STONE',
  ORE = 'ORE',
  INGOT = 'INGOT',
  WHEAT = 'WHEAT',
  BERRIES = 'BERRIES',
  BREAD = 'BREAD',
  HERB = 'HERB',
  MANA_CRYSTAL = 'MANA_CRYSTAL',
  MANA_ELIXIR = 'MANA_ELIXIR',
  WOOD_AXE = 'WOOD_AXE',
  STONE_PICK = 'STONE_PICK',
  IRON_TOOLS = 'IRON_TOOLS',
}

export interface ResourceItemMeta {
  id: ResourceItem;
  displayName: string;
  basePrice: number;
  category: ItemCategory;
  rarity: ItemRarity;
  description: string;
  isEdible: boolean;
  hungerRestore: number;
  healRestore: number;
  manaRestore: number;
}

export const RESOURCE_ITEM_META: Record<ResourceItem, ResourceItemMeta> = {
  [ResourceItem.WOOD]: {
    id: ResourceItem.WOOD,
    displayName: 'Kayu',
    basePrice: 4,
    category: ItemCategory.MATERIAL,
    rarity: ItemRarity.COMMON,
    description: 'Balok kayu hutan untuk konstruksi dan bahan bakar.',
    isEdible: false,
    hungerRestore: 0,
    healRestore: 0,
    manaRestore: 0,
  },
  [ResourceItem.PLANK]: {
    id: ResourceItem.PLANK,
    displayName: 'Papan Olahan',
    basePrice: 9,
    category: ItemCategory.MATERIAL,
    rarity: ItemRarity.UNCOMMON,
    description: 'Kayu gergajian rapi untuk bangunan dan perkakas.',
    isEdible: false,
    hungerRestore: 0,
    healRestore: 0,
    manaRestore: 0,
  },
  [ResourceItem.STONE]: {
    id: ResourceItem.STONE,
    displayName: 'Batu',
    basePrice: 5,
    category: ItemCategory.MATERIAL,
    rarity: ItemRarity.COMMON,
    description: 'Batu gunung padat untuk pondasi dan dinding.',
    isEdible: false,
    hungerRestore: 0,
    healRestore: 0,
    manaRestore: 0,
  },
  [ResourceItem.ORE]: {
    id: ResourceItem.ORE,
    displayName: 'Bijih Besi',
    basePrice: 11,
    category: ItemCategory.MATERIAL,
    rarity: ItemRarity.UNCOMMON,
    description: 'Mineral logam mentah dari tambang timur.',
    isEdible: false,
    hungerRestore: 0,
    healRestore: 0,
    manaRestore: 0,
  },
  [ResourceItem.INGOT]: {
    id: ResourceItem.INGOT,
    displayName: 'Batang Besi',
    basePrice: 22,
    category: ItemCategory.MATERIAL,
    rarity: ItemRarity.RARE,
    description: 'Baja tempaan tungku pandai besi.',
    isEdible: false,
    hungerRestore: 0,
    healRestore: 0,
    manaRestore: 0,
  },
  [ResourceItem.WHEAT]: {
    id: ResourceItem.WHEAT,
    displayName: 'Gandum',
    basePrice: 3,
    category: ItemCategory.MATERIAL,
    rarity: ItemRarity.COMMON,
    description: 'Hasil panen ladang Everdale siap digiling.',
    isEdible: false,
    hungerRestore: 0,
    healRestore: 0,
    manaRestore: 0,
  },
  [ResourceItem.BERRIES]: {
    id: ResourceItem.BERRIES,
    displayName: 'Buah Liar',
    basePrice: 4,
    category: ItemCategory.CONSUMABLE,
    rarity: ItemRarity.COMMON,
    description: 'Buah segar pemulih rasa lapar ringan.',
    isEdible: true,
    hungerRestore: 18,
    healRestore: 5,
    manaRestore: 0,
  },
  [ResourceItem.BREAD]: {
    id: ResourceItem.BREAD,
    displayName: 'Roti Segar',
    basePrice: 10,
    category: ItemCategory.CONSUMABLE,
    rarity: ItemRarity.UNCOMMON,
    description: 'Roti panggang hangat yang mengenyangkan.',
    isEdible: true,
    hungerRestore: 42,
    healRestore: 14,
    manaRestore: 0,
  },
  [ResourceItem.HERB]: {
    id: ResourceItem.HERB,
    displayName: 'Tanaman Obat',
    basePrice: 8,
    category: ItemCategory.CONSUMABLE,
    rarity: ItemRarity.UNCOMMON,
    description: 'Daun herbal penyembuh luka perjalanan.',
    isEdible: true,
    hungerRestore: 6,
    healRestore: 28,
    manaRestore: 0,
  },
  [ResourceItem.MANA_CRYSTAL]: {
    id: ResourceItem.MANA_CRYSTAL,
    displayName: 'Kristal Aether',
    basePrice: 16,
    category: ItemCategory.ARCANE,
    rarity: ItemRarity.RARE,
    description: 'Pecahan kristal bercahaya penyimpan energi aether.',
    isEdible: false,
    hungerRestore: 0,
    healRestore: 0,
    manaRestore: 0,
  },
  [ResourceItem.MANA_ELIXIR]: {
    id: ResourceItem.MANA_ELIXIR,
    displayName: 'Ramuan Mana',
    basePrice: 24,
    category: ItemCategory.ARCANE,
    rarity: ItemRarity.ARCANE,
    description: 'Eliksir alkimia pemulih HP dan mana seketika.',
    isEdible: true,
    hungerRestore: 8,
    healRestore: 32,
    manaRestore: 55,
  },
  [ResourceItem.WOOD_AXE]: {
    id: ResourceItem.WOOD_AXE,
    displayName: 'Kapak Kayu',
    basePrice: 18,
    category: ItemCategory.TOOL,
    rarity: ItemRarity.COMMON,
    description: 'Mempercepat penebangan pohon di sekitar lembah.',
    isEdible: false,
    hungerRestore: 0,
    healRestore: 0,
    manaRestore: 0,
  },
  [ResourceItem.STONE_PICK]: {
    id: ResourceItem.STONE_PICK,
    displayName: 'Beliung Batu',
    basePrice: 24,
    category: ItemCategory.TOOL,
    rarity: ItemRarity.UNCOMMON,
    description: 'Efektif menambang batu alam dan urat bijih.',
    isEdible: false,
    hungerRestore: 0,
    healRestore: 0,
    manaRestore: 0,
  },
  [ResourceItem.IRON_TOOLS]: {
    id: ResourceItem.IRON_TOOLS,
    displayName: 'Perkakas Besi',
    basePrice: 45,
    category: ItemCategory.TOOL,
    rarity: ItemRarity.RARE,
    description: 'Perkakas tempaan ahli untuk seluruh pekerjaan.',
    isEdible: false,
    hungerRestore: 0,
    healRestore: 0,
    manaRestore: 0,
  },
};

export const ALL_RESOURCE_ITEMS: ResourceItem[] = Object.values(ResourceItem);

export enum Occupation {
  FARMER = 'FARMER',
  WOODCUTTER = 'WOODCUTTER',
  MINER = 'MINER',
  MERCHANT = 'MERCHANT',
  BUILDER = 'BUILDER',
  BLACKSMITH = 'BLACKSMITH',
  GUARD = 'GUARD',
  STUDENT = 'STUDENT',
  UNEMPLOYED = 'UNEMPLOYED',
}

export const OCCUPATION_INFO: Record<Occupation, { displayName: string; primaryColorHex: number; accentColorHex: number }> = {
  [Occupation.FARMER]: { displayName: 'Petani', primaryColorHex: 0x5d8a42, accentColorHex: 0xe3b954 },
  [Occupation.WOODCUTTER]: { displayName: 'Penebang Kayu', primaryColorHex: 0x8c5332, accentColorHex: 0xd98448 },
  [Occupation.MINER]: { displayName: 'Penambang', primaryColorHex: 0x4f5d6b, accentColorHex: 0xf2c94c },
  [Occupation.MERCHANT]: { displayName: 'Pedagang', primaryColorHex: 0x7b3e7a, accentColorHex: 0xe6b655 },
  [Occupation.BUILDER]: { displayName: 'Pembangun', primaryColorHex: 0xb86a2e, accentColorHex: 0xf2c14e },
  [Occupation.BLACKSMITH]: { displayName: 'Pandai Besi', primaryColorHex: 0x3e3a40, accentColorHex: 0xe86a33 },
  [Occupation.GUARD]: { displayName: 'Penjaga', primaryColorHex: 0x2b4c7e, accentColorHex: 0xc5d0de },
  [Occupation.STUDENT]: { displayName: 'Pelajar', primaryColorHex: 0x3f7d7b, accentColorHex: 0x8cd3cb },
  [Occupation.UNEMPLOYED]: { displayName: 'Warga Bebas', primaryColorHex: 0x6b705c, accentColorHex: 0xb7b7a4 },
};

export enum LifeStage {
  CHILD = 'CHILD',
  STUDENT = 'STUDENT',
  ADULT = 'ADULT',
  ELDER = 'ELDER',
}

export const LIFE_STAGE_DISPLAY: Record<LifeStage, string> = {
  [LifeStage.CHILD]: 'Anak-anak',
  [LifeStage.STUDENT]: 'Remaja/Pelajar',
  [LifeStage.ADULT]: 'Dewasa',
  [LifeStage.ELDER]: 'Lansia',
};

export enum NpcAccessory {
  NONE = 'NONE',
  STRAW_HAT = 'STRAW_HAT',
  WORK_HAT = 'WORK_HAT',
  MINER_LAMP_HELMET = 'MINER_LAMP_HELMET',
  MERCHANT_SASH = 'MERCHANT_SASH',
  BUILDER_HARD_HAT = 'BUILDER_HARD_HAT',
  STUDENT_SATCHEL = 'STUDENT_SATCHEL',
  GUARD_CREST = 'GUARD_CREST',
}

export enum NpcLodTier {
  FULL = 'FULL',
  BACKGROUND = 'BACKGROUND',
}

export enum Personality {
  RAJIN = 'RAJIN',
  RAMAH = 'RAMAH',
  BERANI = 'BERANI',
  BIJAKSANA = 'BIJAKSANA',
  KREATIF = 'KREATIF',
}

export const PERSONALITY_DISPLAY: Record<Personality, string> = {
  [Personality.RAJIN]: 'Rajin',
  [Personality.RAMAH]: 'Ramah',
  [Personality.BERANI]: 'Berani',
  [Personality.BIJAKSANA]: 'Bijaksana',
  [Personality.KREATIF]: 'Kreatif',
};

export enum BuildingType {
  STARTER_HOUSE = 'STARTER_HOUSE',
  FARM = 'FARM',
  MARKET = 'MARKET',
  QUARRY = 'QUARRY',
  WELL = 'WELL',
  WORKSHOP = 'WORKSHOP',
  LANTERN_POST = 'LANTERN_POST',
  GRANARY = 'GRANARY',
  GUARDHOUSE = 'GUARDHOUSE',
  INN = 'INN',
  PLAYER_CABIN = 'PLAYER_CABIN',
  CAMPFIRE = 'CAMPFIRE',
  STORAGE_SHED = 'STORAGE_SHED',
  DOCK = 'DOCK',
  FORGE = 'FORGE',
  AETHER_SPIRE = 'AETHER_SPIRE',
  CLINIC = 'CLINIC',
  CEMETERY = 'CEMETERY',
  TOWNHOUSE = 'TOWNHOUSE',
  SHOP = 'SHOP',
  TAVERN = 'TAVERN',
  BAKERY = 'BAKERY',
  TOWN_HALL = 'TOWN_HALL',
  SCHOOL = 'SCHOOL',
  TEMPLE = 'TEMPLE',
  WAREHOUSE = 'WAREHOUSE',
  MILL = 'MILL',
  CIVIC_HALL = 'CIVIC_HALL',
}

export const DECORATIVE_OR_PROP_BUILDING_TYPES = new Set<BuildingType>([
  BuildingType.LANTERN_POST,
  BuildingType.CAMPFIRE,
  BuildingType.WELL,
]);

export function isRealPhysicalBuilding(type: BuildingType): boolean {
  return !DECORATIVE_OR_PROP_BUILDING_TYPES.has(type);
}

export interface BuildingTypeMeta {
  displayName: string;
  width: number;
  depth: number;
  woodCost: number;
  stoneCost: number;
  housingCapacity: number;
}

export const BUILDING_TYPE_META: Record<BuildingType, BuildingTypeMeta> = {
  [BuildingType.STARTER_HOUSE]: { displayName: 'Rumah Warga', width: 5.2, depth: 4.6, woodCost: 8, stoneCost: 4, housingCapacity: 4 },
  [BuildingType.FARM]: { displayName: 'Ladang Gandum', width: 6.4, depth: 5.4, woodCost: 4, stoneCost: 1, housingCapacity: 0 },
  [BuildingType.MARKET]: { displayName: 'Pasar Everdale', width: 6.8, depth: 5.4, woodCost: 10, stoneCost: 6, housingCapacity: 0 },
  [BuildingType.QUARRY]: { displayName: 'Tambang Batu', width: 6.2, depth: 5.6, woodCost: 6, stoneCost: 4, housingCapacity: 0 },
  [BuildingType.WELL]: { displayName: 'Sumur Desa', width: 2.4, depth: 2.4, woodCost: 2, stoneCost: 5, housingCapacity: 0 },
  [BuildingType.WORKSHOP]: { displayName: 'Bengkel Kerja', width: 6.2, depth: 5.0, woodCost: 8, stoneCost: 6, housingCapacity: 0 },
  [BuildingType.LANTERN_POST]: { displayName: 'Lentera Jalan', width: 1.2, depth: 1.2, woodCost: 2, stoneCost: 1, housingCapacity: 0 },
  [BuildingType.GRANARY]: { displayName: 'Lumbung Pangan', width: 4.8, depth: 4.8, woodCost: 10, stoneCost: 4, housingCapacity: 0 },
  [BuildingType.GUARDHOUSE]: { displayName: 'Pos Penjaga', width: 5.8, depth: 5.8, woodCost: 14, stoneCost: 14, housingCapacity: 0 },
  [BuildingType.INN]: { displayName: 'Penginapan', width: 6.6, depth: 5.6, woodCost: 14, stoneCost: 10, housingCapacity: 4 },
  [BuildingType.PLAYER_CABIN]: { displayName: 'Pondok Pemain', width: 4.6, depth: 4.2, woodCost: 6, stoneCost: 3, housingCapacity: 2 },
  [BuildingType.CAMPFIRE]: { displayName: 'Api Unggun', width: 1.8, depth: 1.8, woodCost: 3, stoneCost: 2, housingCapacity: 0 },
  [BuildingType.STORAGE_SHED]: { displayName: 'Gudang Kayu', width: 4.0, depth: 3.6, woodCost: 5, stoneCost: 2, housingCapacity: 0 },
  [BuildingType.DOCK]: { displayName: 'Dermaga Sungai', width: 6.0, depth: 4.2, woodCost: 10, stoneCost: 3, housingCapacity: 0 },
  [BuildingType.FORGE]: { displayName: 'Pande Besi', width: 5.8, depth: 5.2, woodCost: 7, stoneCost: 10, housingCapacity: 0 },
  [BuildingType.AETHER_SPIRE]: { displayName: 'Menara Kristal', width: 5.4, depth: 5.4, woodCost: 12, stoneCost: 16, housingCapacity: 4 },
  [BuildingType.CLINIC]: { displayName: 'Klinik Herbal', width: 5.6, depth: 4.8, woodCost: 9, stoneCost: 6, housingCapacity: 0 },
  [BuildingType.CEMETERY]: { displayName: 'Pemakaman Desa', width: 7.2, depth: 6.8, woodCost: 4, stoneCost: 8, housingCapacity: 0 },
  [BuildingType.TOWNHOUSE]: { displayName: 'Rumah Kota', width: 4.6, depth: 4.4, woodCost: 10, stoneCost: 6, housingCapacity: 5 },
  [BuildingType.SHOP]: { displayName: 'Toko Kota', width: 4.8, depth: 4.2, woodCost: 9, stoneCost: 5, housingCapacity: 0 },
  [BuildingType.TAVERN]: { displayName: 'Restoran & Kedai', width: 5.6, depth: 4.8, woodCost: 12, stoneCost: 8, housingCapacity: 2 },
  [BuildingType.BAKERY]: { displayName: 'Toko Roti', width: 4.6, depth: 4.2, woodCost: 8, stoneCost: 6, housingCapacity: 0 },
  [BuildingType.TOWN_HALL]: { displayName: 'Balai Kota', width: 7.2, depth: 6.2, woodCost: 18, stoneCost: 18, housingCapacity: 0 },
  [BuildingType.SCHOOL]: { displayName: 'Sekolah & Akademi', width: 6.6, depth: 5.2, woodCost: 14, stoneCost: 12, housingCapacity: 0 },
  [BuildingType.TEMPLE]: { displayName: 'Tempat Ibadah', width: 6.4, depth: 6.4, woodCost: 12, stoneCost: 18, housingCapacity: 0 },
  [BuildingType.WAREHOUSE]: { displayName: 'Gudang Industri', width: 6.2, depth: 5.2, woodCost: 12, stoneCost: 10, housingCapacity: 0 },
  [BuildingType.MILL]: { displayName: 'Bengkel & Pabrik', width: 5.8, depth: 5.2, woodCost: 11, stoneCost: 9, housingCapacity: 0 },
  [BuildingType.CIVIC_HALL]: { displayName: 'Gedung Komunitas', width: 6.2, depth: 5.2, woodCost: 13, stoneCost: 12, housingCapacity: 0 },
};

export enum ConstructionStage {
  FOUNDATION = 'FOUNDATION',
  FRAMING = 'FRAMING',
  ROOFING = 'ROOFING',
  FINISHING = 'FINISHING',
}

export const CONSTRUCTION_STAGE_INFO: Record<ConstructionStage, { displayName: string; minProgress: number }> = {
  [ConstructionStage.FOUNDATION]: { displayName: 'Fondasi Batu', minProgress: 0 },
  [ConstructionStage.FRAMING]: { displayName: 'Rangka Kayu', minProgress: 0.25 },
  [ConstructionStage.ROOFING]: { displayName: 'Pemasangan Atap', minProgress: 0.6 },
  [ConstructionStage.FINISHING]: { displayName: 'Finishing & Validasi', minProgress: 0.85 },
};

export enum ResourceNodeType {
  TREE = 'TREE',
  SHRUB = 'SHRUB',
  STONE_ROCK = 'STONE_ROCK',
  ORE_VEIN = 'ORE_VEIN',
  HERB_PATCH = 'HERB_PATCH',
  CAVE_ENTRANCE = 'CAVE_ENTRANCE',
  MANA_SHARD = 'MANA_SHARD',
}

export const RESOURCE_NODE_META: Record<ResourceNodeType, { displayName: string; yieldItem: ResourceItem; maxAmount: number }> = {
  [ResourceNodeType.TREE]: { displayName: 'Pohon Hutan', yieldItem: ResourceItem.WOOD, maxAmount: 4 },
  [ResourceNodeType.SHRUB]: { displayName: 'Semak Buah', yieldItem: ResourceItem.BERRIES, maxAmount: 3 },
  [ResourceNodeType.STONE_ROCK]: { displayName: 'Batu Alam', yieldItem: ResourceItem.STONE, maxAmount: 4 },
  [ResourceNodeType.ORE_VEIN]: { displayName: 'Urat Bijih', yieldItem: ResourceItem.ORE, maxAmount: 3 },
  [ResourceNodeType.HERB_PATCH]: { displayName: 'Rumpun Herbal', yieldItem: ResourceItem.HERB, maxAmount: 2 },
  [ResourceNodeType.CAVE_ENTRANCE]: { displayName: 'Gua Mineral', yieldItem: ResourceItem.ORE, maxAmount: 6 },
  [ResourceNodeType.MANA_SHARD]: { displayName: 'Kristal Aether', yieldItem: ResourceItem.MANA_CRYSTAL, maxAmount: 3 },
};

export enum PlayerAnimState {
  IDLE = 'IDLE',
  WALK = 'WALK',
  RUN = 'RUN',
  CROUCH = 'CROUCH',
  JUMP = 'JUMP',
  FALL = 'FALL',
  LAND = 'LAND',
  SWIM = 'SWIM',
  GATHER = 'GATHER',
}

export enum WorldSheet {
  NONE = 'NONE',
  INVENTORY = 'INVENTORY',
  CRAFTING = 'CRAFTING',
  BUILD_MODE = 'BUILD_MODE',
  MARKET = 'MARKET',
  VILLAGE_ARCHITECT = 'VILLAGE_ARCHITECT',
  WORLD_MAP = 'WORLD_MAP',
  TECH_MAGIC = 'TECH_MAGIC',
  SOCIETY_POLITICS = 'SOCIETY_POLITICS',
  QUESTS = 'QUESTS',
  WILDLIFE_ENCYCLOPEDIA = 'WILDLIFE_ENCYCLOPEDIA',
  NATURE_CATALOGUE = 'NATURE_CATALOGUE',
  ENTITY_INSPECTOR = 'ENTITY_INSPECTOR',
}

export interface RegionalMarketState {
  foodStock: number;
  woodStock: number;
  stoneStock: number;
  oreStock: number;
  /** Local market price multiplier relative to Everdale baseline (0.72 - 1.45). */
  priceIndex: number;
  /** 0..1 scarcity pressure driving caravan profit & trade routing. */
  demandPressure: number;
  lastCaravanVisitDay: number;
}

export interface SettlementRegion {
  id: string;
  name: string;
  centerX: number;
  centerZ: number;
  specialty: string;
  prosperity: number;
  market?: RegionalMarketState;
}

export interface PerformanceMetrics {
  fps: number;
  activeChunks: number;
  visibleBuildings: number;
  fullAiNpcs: number;
  backgroundAiNpcs: number;
  drawCalls?: number;
  triangles?: number;
  activeMixers?: number;
  activeWildlife?: number;
  frameTimeMs?: number;
}

export interface WorldTimeState {
  minuteOfDay: number;
  day: number;
  year: number;
  season: Season;
}

export function getTimeHour(t: WorldTimeState): number {
  return Math.max(0, Math.min(23, Math.floor(t.minuteOfDay / 60)));
}

export function getTimeMinute(t: WorldTimeState): number {
  return Math.max(0, Math.min(59, Math.floor(t.minuteOfDay % 60)));
}

export function formatWorldClock(t: WorldTimeState): string {
  const hh = String(getTimeHour(t)).padStart(2, '0');
  const mm = String(getTimeMinute(t)).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function computeDaylightFactor(t: WorldTimeState): number {
  const h = t.minuteOfDay / 60;
  if (h < 5) return 0.14;
  if (h < 7.5) return 0.14 + ((h - 5) / 2.5) * 0.86;
  if (h < 17) return 1.0;
  if (h < 20) return 1.0 - ((h - 17) / 3.0) * 0.86;
  return 0.14;
}

export function isWorldNight(t: WorldTimeState): boolean {
  const h = getTimeHour(t);
  return h < 6 || h >= 19;
}

export interface PlayerState {
  x: number;
  z: number;
  y: number;
  vy: number;
  facingAngle: number;
  isGrounded: boolean;
  isSwimming: boolean;
  isRunning: boolean;
  isCrouching: boolean;
  jumpBufferTimer: number;
  coyoteTimer: number;
  gatherAnimTimer: number;
  fallTime: number;
  landingTimer: number;
  health: number;
  maxHealth: number;
  hunger: number;
  stamina: number;
  maxStamina: number;
  mana: number;
  maxMana: number;
  coins: number;
  xp: number;
  level: number;
  equippedTool: ResourceItem | null;
  animState: PlayerAnimState;
  profile: HeroProfile;
  inventory: Partial<Record<ResourceItem, number>>;
}

export interface NpcAppearance {
  skinColorHex: number;
  hairColorHex: number;
  outfitPrimaryHex: number;
  outfitAccentHex: number;
  accessory: NpcAccessory;
}

export type NpcMovementState =
  | 'IDLE'
  | 'WALKING'
  | 'ARRIVING'
  | 'WORKING'
  | 'WALKING_HOME'
  | 'RESTING'
  | 'INDOORS';

export interface ExteriorReturnPosition {
  x: number;
  y: number;
  z: number;
  facingAngle: number;
}

export interface CaravanCargo {
  originRegionId: string;
  destinationRegionId: string;
  food: number;
  wood: number;
  stone: number;
  ore: number;
  settlementKey: string;
}

export type NpcEmotion = 'senang' | 'marah' | 'takut' | 'netral';

export type NpcAiAction =
  | 'diam'
  | 'menyapa'
  | 'mendekati_pemain'
  | 'menjauh'
  | 'memberi_item'
  | 'mengikuti_pemain'
  | 'mengarahkan_lokasi'
  | 'mengajak_npc_lain';

export type NpcGiftItem = 'NONE' | 'BREAD' | 'BERRIES' | 'HERB' | 'WOOD' | 'STONE' | 'WHEAT';

export type NpcMemoryTier = 'SHORT_TERM' | 'LONG_TERM';

export type NpcMemoryCategory =
  | 'CONVERSATION'
  | 'GIFT'
  | 'PROMISE'
  | 'CONFLICT'
  | 'HELP'
  | 'SOCIAL_RUMOR'
  | 'LIFE_EVENT'
  | 'WORLD_EVENT';

export interface NpcMemoryEntry {
  id: string;
  summary: string;
  tier: NpcMemoryTier;
  category: NpcMemoryCategory;
  importance: number; // 1..10
  emotionalImpact: number; // -10..10
  frequency: number;
  day: number;
  year: number;
  relatedEntityId?: string | null;
  pinned?: boolean;
}

export type NpcRelationshipTier =
  | 'HOSTILE'
  | 'STRANGER'
  | 'ACQUAINTANCE'
  | 'FRIEND'
  | 'CLOSE_FRIEND'
  | 'TRUSTED';

export interface NpcPlayerRelationshipLedger {
  interactionsCount: number;
  giftsGivenToPlayer: number;
  giftsReceivedFromPlayer: number;
  helpCount: number;
  conflictCount: number;
  promisesKept: number;
  promisesBroken: number;
  lastInteractionDay: number;
  lastInteractionYear: number;
}

export const NPC_RELATIONSHIP_TIER_META: Record<
  NpcRelationshipTier,
  { label: string; colorHex: string; bgHex: string; minScore: number }
> = {
  HOSTILE: { label: 'Bermusuhan', colorHex: '#EF6C6C', bgHex: '#2B1418', minScore: 0 },
  STRANGER: { label: 'Asing', colorHex: '#94A3B8', bgHex: '#18222B', minScore: 15 },
  ACQUAINTANCE: { label: 'Kenalan', colorHex: '#D9AD5B', bgHex: '#242016', minScore: 30 },
  FRIEND: { label: 'Teman', colorHex: '#56C27D', bgHex: '#13281E', minScore: 50 },
  CLOSE_FRIEND: { label: 'Sahabat', colorHex: '#38BDF8', bgHex: '#102431', minScore: 70 },
  TRUSTED: { label: 'Dipercaya', colorHex: '#F5D68A', bgHex: '#2B2312', minScore: 85 },
};

export interface NpcChatMessage {
  role: 'player' | 'npc';
  text: string;
  emotion?: NpcEmotion;
  action?: NpcAiAction;
  giftItem?: ResourceItem | null;
  ts: number;
}

export interface NpcAiResponse {
  dialog: string;
  emosi: NpcEmotion;
  aksi: NpcAiAction;
  item: NpcGiftItem;
  lokasi_tujuan?: string;
  kategori_memori?: NpcMemoryCategory;
  kepentingan_memori?: number;
  ringkasan_memori: string;
}

export const NPC_EMOTION_META: Record<
  NpcEmotion,
  { label: string; colorHex: string; borderHex: string; bgHex: string; badgeChar: string }
> = {
  senang: {
    label: 'Senang',
    colorHex: '#56C27D',
    borderHex: '#56C27D',
    bgHex: '#12291E',
    badgeChar: '☺',
  },
  marah: {
    label: 'Marah',
    colorHex: '#EF6C6C',
    borderHex: '#DF5959',
    bgHex: '#2B1418',
    badgeChar: '!',
  },
  takut: {
    label: 'Takut',
    colorHex: '#A78BFA',
    borderHex: '#8B5CF6',
    bgHex: '#1F1830',
    badgeChar: '?',
  },
  netral: {
    label: 'Netral',
    colorHex: '#D9AD5B',
    borderHex: '#4A5D6E',
    bgHex: '#152028',
    badgeChar: '•',
  },
};

export const NPC_AI_ACTION_META: Record<NpcAiAction, { label: string }> = {
  diam: { label: 'Mendengarkan' },
  menyapa: { label: 'Menyapa Hangat' },
  mendekati_pemain: { label: 'Mendekati Pemain' },
  menjauh: { label: 'Menjauh' },
  memberi_item: { label: 'Memberi Hadiah' },
  mengikuti_pemain: { label: 'Mengikuti Pemain' },
  mengarahkan_lokasi: { label: 'Mengarahkan Lokasi' },
  mengajak_npc_lain: { label: 'Mengajak Warga Lain' },
};

export interface NpcEntity {
  id: string;
  name: string;
  ageYears: number;
  genderPresentation: string;
  lifeStage: LifeStage;
  personality: Personality;
  occupation: Occupation;
  previousOccupation: Occupation;
  energy: number;
  hunger: number;
  social: number;
  happiness: number;
  coins: number;
  skillLevel: number;
  householdId: string;
  homeBuildingId: string;
  homeRegionId: string;
  isCaravan: boolean;
  caravanRouteIndex: number;
  caravanCargo?: CaravanCargo | null;
  lastCaravanSettledKey?: string | null;
  partnerId: string | null;
  parentIds: string[];
  childrenIds: string[];
  relationships: Record<string, number>;
  x: number;
  z: number;
  y: number;
  facingDeg: number;
  targetX: number;
  targetZ: number;
  waypoints: Array<[number, number]>;
  lodTier: NpcLodTier;
  currentAction: string;
  workSpotX: number;
  workSpotZ: number;
  appearance: NpcAppearance;
  memoryLog: string[];
  structuredMemories?: NpcMemoryEntry[];
  playerLedger?: NpcPlayerRelationshipLedger;
  inventory?: Partial<Record<ResourceItem, number>>;
  emotion?: NpcEmotion;
  emotionIntensity?: number;
  aiAction?: NpcAiAction | null;
  aiActionTimer?: number;
  aiActionTargetBuildingId?: string | null;
  aiActionTargetNpcId?: string | null;
  lastDialogue?: string | null;
  lastDialogueTimer?: number;
  socialChatCooldown?: number;
  chatHistory?: NpcChatMessage[];
  movementState?: NpcMovementState;
  currentSpeed?: number;
  insideBuildingId?: string | null;
  assignedSlotId?: string | null;
  repathCooldown?: number;
  stuckTimer?: number;
  lastProgressX?: number;
  lastProgressZ?: number;
  patrolIndex?: number;
  patrolWaitTimer?: number;
  activityDwellTimer?: number;
  biologicalAgeDays?: number;
  detailedLifeStage?: HumanLifecycleStage;
  health?: number;
  maxHealth?: number;
  birthYear?: number;
  birthDay?: number;
  familyId?: string;
  occupationHistory?: OccupationHistoryEntry[];
  residenceHistory?: ResidenceHistoryEntry[];
  educationLevel?: number;
  isPregnant?: boolean;
  pregnancyDaysRemaining?: number;
  birthCooldownDays?: number;
  diseaseState?: DiseaseInstance | null;
  causeOfDeath?: string | null;
  burialRecordId?: string | null;
}

export interface Building {
  id: string;
  type: BuildingType;
  name: string;
  x: number;
  z: number;
  y: number;
  regionId: string;
  rotationDeg: number;
  condition: number;
  needsRepair: boolean;
  isRepaired: boolean;
  level: number;
  ownerNpcIds: string[];
  isPlayerBuilt: boolean;
  builtByArchitect: boolean;
  hasInterior: boolean;
  furniture: string[];
}

export function getBuildingWidth(b: Building): number {
  const meta = BUILDING_TYPE_META[b.type];
  return Math.abs(b.rotationDeg % 180) === 90 ? meta.depth : meta.width;
}

export function getBuildingDepth(b: Building): number {
  const meta = BUILDING_TYPE_META[b.type];
  return Math.abs(b.rotationDeg % 180) === 90 ? meta.width : meta.depth;
}

export interface ConstructionProject {
  id: string;
  buildingType: BuildingType;
  targetName: string;
  x: number;
  z: number;
  y: number;
  progress: number;
  stage: ConstructionStage;
  assignedWorkerIds: string[];
  woodCost: number;
  stoneCost: number;
  isUpgrade: boolean;
  targetBuildingId: string | null;
}

export interface SettlementEconomy {
  foodSupply: number;
  woodSupply: number;
  stoneSupply: number;
  oreSupply: number;
  treasury: number;
  prosperity: number;
  employmentRate: number;
  marketPrices: Record<ResourceItem, number>;
  tradeHistory: string[];
  lastCaravanSettlementKeys?: string[];
}

export function createDefaultEconomy(): SettlementEconomy {
  const marketPrices = {} as Record<ResourceItem, number>;
  for (const item of ALL_RESOURCE_ITEMS) {
    marketPrices[item] = RESOURCE_ITEM_META[item].basePrice;
  }
  return {
    foodSupply: 36,
    woodSupply: 18,
    stoneSupply: 14,
    oreSupply: 5,
    treasury: 130,
    prosperity: 44,
    employmentRate: 90,
    marketPrices,
    tradeHistory: [],
    lastCaravanSettlementKeys: [],
  };
}

export interface ArchitectState {
  statusLabel: string;
  decisionCycle: number;
  evaluationTimer: number;
  repairedStarterHouse: boolean;
  activeProject: ConstructionProject | null;
  eventLog: string[];
}

export interface ResourceNode {
  id: string;
  type: ResourceNodeType;
  x: number;
  z: number;
  y: number;
  remaining: number;
  respawnTimer: number;
  scale: number;
}

export interface RoadSegment {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
  isBridge: boolean;
}

export interface CraftingRecipe {
  id: string;
  output: ResourceItem;
  outputAmount: number;
  ingredients: Partial<Record<ResourceItem, number>>;
  description: string;
}

export interface Quest {
  id: string;
  title: string;
  description: string;
  targetCount: number;
  currentCount: number;
  rewardCoins: number;
  rewardXp: number;
  isCompleted: boolean;
}

export function getQuestProgressRatio(q: Quest): number {
  return Math.max(0, Math.min(1, q.currentCount / Math.max(1, q.targetCount)));
}

export type WorldSelection =
  | { kind: 'npc'; npcId: string }
  | { kind: 'building'; buildingId: string }
  | { kind: 'node'; nodeId: string }
  | { kind: 'wildlife'; wildlifeId: string };

export interface OfflineSimulationSummary {
  simulatedGameHours: number;
  foodProduced: number;
  woodProduced: number;
  stoneProduced: number;
  architectEvents: string[];
  births?: number;
  deaths?: number;
  gravesAdded?: number;
  plantSeedsSprouted?: number;
  disastersOccurred?: number;
}

export interface EverworldUiState {
  isLoaded: boolean;
  flowStage: GameFlowStage;
  showTitleGate: boolean;
  hasExistingSave: boolean;
  offlineSummary: OfflineSimulationSummary | null;
  worldConfig: WorldConfig;
  time: WorldTimeState;
  weather: WeatherType;
  windStrength: number;
  player: PlayerState;
  regions: SettlementRegion[];
  npcs: NpcEntity[];
  wildlife: WildlifeEntity[];
  buildings: Building[];
  roads: RoadSegment[];
  resourceNodes: ResourceNode[];
  economy: SettlementEconomy;
  society: SocietyState;
  unlockedTechIds: string[];
  evolutionEra: WorldEvolutionEra;
  chronicle: ChronicleEntry[];
  architect: ArchitectState;
  quests: Quest[];
  performance: PerformanceMetrics;
  audioMuted: boolean;
  isPaused: boolean;
  graphicsQuality: GraphicsQualityPreset;
  cameraSensitivity: number;
  discoveredRegionIds: string[];
  discoveredWildlifeKinds: WildlifeKind[];
  activeInteriorBuildingId: string | null;
  exteriorReturnPos?: ExteriorReturnPosition | null;
  activeSheet: WorldSheet;
  selectedTarget: WorldSelection | null;
  placementType: BuildingType | null;
  placementRotationDeg: number;
  mapWaypoint: [number, number] | null;
  showMinimap: boolean;
  statusToast: string | null;
  activeChunkLabel: string;
  lightningFlashAlpha: number;
  lastSavedTimestamp: number;
  lifeSim?: LifeSimulationState;
  livingMythos?: LivingMythosState;
}

export function getHousingCapacity(buildings: Building[]): number {
  return buildings.reduce(
    (sum, b) => sum + BUILDING_TYPE_META[b.type].housingCapacity + (b.level - 1) * 2,
    0
  );
}

const ENTERABLE_TYPES_FOR_HINT = new Set<BuildingType>([
  BuildingType.STARTER_HOUSE,
  BuildingType.PLAYER_CABIN,
  BuildingType.WORKSHOP,
  BuildingType.FORGE,
  BuildingType.MARKET,
  BuildingType.INN,
  BuildingType.CLINIC,
  BuildingType.GUARDHOUSE,
  BuildingType.GRANARY,
  BuildingType.TOWNHOUSE,
  BuildingType.SHOP,
  BuildingType.TAVERN,
  BuildingType.BAKERY,
  BuildingType.TOWN_HALL,
  BuildingType.SCHOOL,
  BuildingType.TEMPLE,
  BuildingType.WAREHOUSE,
  BuildingType.MILL,
  BuildingType.CIVIC_HALL,
]);

export function getActiveInteractionHint(state: EverworldUiState): string | null {
  if (state.activeInteriorBuildingId) {
    const insideBld = state.buildings.find((b) => b.id === state.activeInteriorBuildingId);
    return insideBld ? `Keluar dari ${insideBld.name}` : 'Keluar Bangunan';
  }

  const px = state.player.x;
  const pz = state.player.z;

  let nearbyNpc: NpcEntity | null = null;
  let npcDist = 999;
  for (const n of state.npcs) {
    if (n.insideBuildingId) continue;
    const d = Math.hypot(n.x - px, n.z - pz);
    if (d < npcDist) {
      npcDist = d;
      nearbyNpc = n;
    }
  }

  let nearbyNode: ResourceNode | null = null;
  let nodeDist = 999;
  for (const node of state.resourceNodes) {
    if (node.remaining <= 0) continue;
    const d = Math.hypot(node.x - px, node.z - pz);
    if (d < nodeDist) {
      nodeDist = d;
      nearbyNode = node;
    }
  }

  let nearbyBld: Building | null = null;
  let bldDist = 999;
  for (const b of state.buildings) {
    const d = Math.hypot(b.x - px, b.z - pz);
    if (d < bldDist) {
      bldDist = d;
      nearbyBld = b;
    }
  }

  let nearbyWildlife: WildlifeEntity | null = null;
  let wildDist = 999;
  for (const w of state.wildlife) {
    const d = Math.hypot(w.x - px, w.z - pz);
    if (d < wildDist) {
      wildDist = d;
      nearbyWildlife = w;
    }
  }

  if (nearbyNode && nodeDist <= 4.2 && nodeDist <= npcDist) {
    return `Kumpulkan ${RESOURCE_NODE_META[nearbyNode.type].displayName}`;
  }
  if (nearbyNpc && npcDist <= 4.0) {
    return `Bicara dengan ${nearbyNpc.name}`;
  }
  if (nearbyWildlife && wildDist <= 4.6) {
    return `Amati ${WILDLIFE_KIND_META[nearbyWildlife.kind].displayName}`;
  }
  if (nearbyBld && bldDist <= 5.4) {
    if (nearbyBld.needsRepair) return `Perbaiki ${nearbyBld.name}`;
    if (nearbyBld.hasInterior !== false && ENTERABLE_TYPES_FOR_HINT.has(nearbyBld.type)) {
      return `Masuk ke ${nearbyBld.name}`;
    }
    if (nearbyBld.type === BuildingType.MARKET) return `Buka ${nearbyBld.name}`;
    return `Periksa ${nearbyBld.name}`;
  }
  return null;
}

export const GAME_RECIPES: CraftingRecipe[] = [
  {
    id: 'craft_plank',
    output: ResourceItem.PLANK,
    outputAmount: 2,
    ingredients: { [ResourceItem.WOOD]: 1 },
    description: 'Mengolah kayu gelondong menjadi papan bangunan.',
  },
  {
    id: 'craft_bread',
    output: ResourceItem.BREAD,
    outputAmount: 2,
    ingredients: { [ResourceItem.WHEAT]: 3 },
    description: 'Memanggang gandum segar (+42 lapar, +14 HP).',
  },
  {
    id: 'craft_wood_axe',
    output: ResourceItem.WOOD_AXE,
    outputAmount: 1,
    ingredients: { [ResourceItem.WOOD]: 3, [ResourceItem.STONE]: 1 },
    description: 'Mempercepat penebangan kayu di hutan.',
  },
  {
    id: 'craft_stone_pick',
    output: ResourceItem.STONE_PICK,
    outputAmount: 1,
    ingredients: { [ResourceItem.WOOD]: 2, [ResourceItem.STONE]: 3 },
    description: 'Untuk menambang batu dan urat bijih lebih cepat.',
  },
  {
    id: 'craft_ingot',
    output: ResourceItem.INGOT,
    outputAmount: 1,
    ingredients: { [ResourceItem.ORE]: 2, [ResourceItem.WOOD]: 1 },
    description: 'Melebur bijih besi menjadi batang besi.',
  },
  {
    id: 'craft_iron_tools',
    output: ResourceItem.IRON_TOOLS,
    outputAmount: 1,
    ingredients: { [ResourceItem.INGOT]: 2, [ResourceItem.PLANK]: 2 },
    description: 'Perkakas besi berkualitas tinggi untuk semua pekerjaan.',
  },
  {
    id: 'craft_mana_elixir',
    output: ResourceItem.MANA_ELIXIR,
    outputAmount: 1,
    ingredients: { [ResourceItem.HERB]: 1, [ResourceItem.MANA_CRYSTAL]: 1 },
    description: 'Menyuling herbal & kristal aether (+55 Mana, +32 HP).',
  },
];

export function createInitialEmptyUiState(): EverworldUiState {
  return {
    isLoaded: false,
    flowStage: GameFlowStage.TITLE_MENU,
    showTitleGate: true,
    hasExistingSave: false,
    offlineSummary: null,
    worldConfig: createDefaultWorldConfig(),
    time: { minuteOfDay: 480, day: 1, year: 1, season: Season.SEMI },
    weather: WeatherType.CERAH,
    windStrength: 0.25,
    player: {
      x: 0,
      z: 0,
      y: 2,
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
      stamina: 100,
      maxStamina: 100,
      mana: 100,
      maxMana: 100,
      coins: 65,
      xp: 0,
      level: 1,
      equippedTool: ResourceItem.WOOD_AXE,
      animState: PlayerAnimState.IDLE,
      profile: createDefaultHeroProfile(),
      inventory: {
        [ResourceItem.WOOD]: 6,
        [ResourceItem.STONE]: 4,
        [ResourceItem.BREAD]: 2,
        [ResourceItem.WOOD_AXE]: 1,
      },
    },
    regions: [],
    npcs: [],
    wildlife: [],
    buildings: [],
    roads: [],
    resourceNodes: [],
    economy: createDefaultEconomy(),
    society: {
      activePolicy: 'BALANCED_CHARTER' as SocietyState['activePolicy'],
      taxRatePct: 8,
      regionalHarmony: 82,
      councilLeaderName: 'Tetua Lestari',
    },
    unlockedTechIds: [],
    evolutionEra: WorldEvolutionEra.SMALL_VILLAGE,
    chronicle: [] as ChronicleEntry[],
    architect: {
      statusLabel: 'Mengamati Desa Everdale',
      decisionCycle: 0,
      evaluationTimer: 18,
      repairedStarterHouse: false,
      activeProject: null,
      eventLog: ['AI World Architect aktif (utilitas deterministik lokal + konstruksi tervalidasi).'],
    },
    quests: [],
    performance: {
      fps: 60,
      activeChunks: 9,
      visibleBuildings: 0,
      fullAiNpcs: 0,
      backgroundAiNpcs: 0,
    },
    audioMuted: false,
    isPaused: false,
    graphicsQuality: GraphicsQualityPreset.HIGH,
    cameraSensitivity: 1.0,
    discoveredRegionIds: ['reg_everdale'],
    discoveredWildlifeKinds: [],
    activeInteriorBuildingId: null,
    activeSheet: WorldSheet.NONE,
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
}

export function hexToCss(hex: number): string {
  return `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
}
