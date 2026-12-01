import type { ResourceItem } from './worldModels';
import type { AnimalLifecycleStage, DiseaseInstance } from './lifeModels';

export enum GameFlowStage {
  TITLE_MENU = 'TITLE_MENU',
  WORLD_CREATION = 'WORLD_CREATION',
  CHARACTER_CREATION = 'CHARACTER_CREATION',
  IN_GAME = 'IN_GAME',
}

export enum WorldType {
  BALANCED = 'BALANCED',
  REALISTIC = 'REALISTIC',
  FANTASY = 'FANTASY',
  HYBRID = 'HYBRID',
}

export const WORLD_TYPE_META: Record<WorldType, { displayName: string; subtitle: string }> = {
  [WorldType.BALANCED]: {
    displayName: 'Seimbang (Rekomendasi)',
    subtitle: 'Realisme hidup berpadu sihir & kristal aether secara alami.',
  },
  [WorldType.REALISTIC]: {
    displayName: 'Realistis Murni',
    subtitle: 'Fokus pada iklim, ekonomi perdagangan, metalurgi, dan survival.',
  },
  [WorldType.FANTASY]: {
    displayName: 'Fantasi Tinggi',
    subtitle: 'Kelimpahan kristal mana, menara aether, dan roh hutan.',
  },
  [WorldType.HYBRID]: {
    displayName: 'Hibrida Arkan-Industri',
    subtitle: 'Peradaban bengkel baja dan energi kristal berpadu cepat.',
  },
};

export enum CivilizationTier {
  FRONTIER_VILLAGE = 'FRONTIER_VILLAGE',
  GROWING_SETTLEMENTS = 'GROWING_SETTLEMENTS',
  ANCIENT_REALMS = 'ANCIENT_REALMS',
}

export const CIVILIZATION_TIER_META: Record<CivilizationTier, { displayName: string; subtitle: string }> = {
  [CivilizationTier.FRONTIER_VILLAGE]: {
    displayName: 'Perintis Awal',
    subtitle: 'Permukiman kecil baru berdiri dengan stok terbatas.',
  },
  [CivilizationTier.GROWING_SETTLEMENTS]: {
    displayName: 'Permukiman Berkembang',
    subtitle: '3 wilayah aktif terhubung jembatan & karavan dagang.',
  },
  [CivilizationTier.ANCIENT_REALMS]: {
    displayName: 'Kerajaan Kuno',
    subtitle: 'Populasi lebih besar, kas makmur, & benteng penjaga awal.',
  },
};

export enum EnvironmentPreset {
  TEMPERATE_VALLEY = 'TEMPERATE_VALLEY',
  RIVER_ARCHIPELAGO = 'RIVER_ARCHIPELAGO',
  ALPINE_FRONTIER = 'ALPINE_FRONTIER',
}

export const ENVIRONMENT_PRESET_META: Record<EnvironmentPreset, { displayName: string; subtitle: string }> = {
  [EnvironmentPreset.TEMPERATE_VALLEY]: {
    displayName: 'Lembah Subur Everdale',
    subtitle: 'Sungai jernih, padang gandum, dan lereng mineral seimbang.',
  },
  [EnvironmentPreset.RIVER_ARCHIPELAGO]: {
    displayName: 'Lembah & Sungai Luas',
    subtitle: 'Alur sungai lebih lebar dengan bonus kayu & hasil dermaga.',
  },
  [EnvironmentPreset.ALPINE_FRONTIER]: {
    displayName: 'Pegunungan Mineral',
    subtitle: 'Puncak tinggi di timur dengan cadangan batu dan bijih melimpah.',
  },
};

export enum MagicIntensity {
  LOW = 'LOW',
  BALANCED = 'BALANCED',
  HIGH = 'HIGH',
}

export const MAGIC_INTENSITY_META: Record<MagicIntensity, { displayName: string; multiplier: number }> = {
  [MagicIntensity.LOW]: { displayName: 'Rendah', multiplier: 0.3 },
  [MagicIntensity.BALANCED]: { displayName: 'Seimbang', multiplier: 1.0 },
  [MagicIntensity.HIGH]: { displayName: 'Tinggi', multiplier: 1.8 },
};

export enum WeatherIntensity {
  CALM = 'CALM',
  DYNAMIC = 'DYNAMIC',
  HARSH = 'HARSH',
}

export const WEATHER_INTENSITY_DISPLAY: Record<WeatherIntensity, string> = {
  [WeatherIntensity.CALM]: 'Tenang',
  [WeatherIntensity.DYNAMIC]: 'Dinamis',
  [WeatherIntensity.HARSH]: 'Ekstrem',
};

export interface WorldConfig {
  worldName: string;
  worldType: WorldType;
  civilizationTier: CivilizationTier;
  environmentPreset: EnvironmentPreset;
  magicRule: MagicIntensity;
  simulationSpeed: number;
  weatherIntensity: WeatherIntensity;
}

export function createDefaultWorldConfig(): WorldConfig {
  return {
    worldName: 'My Everworld',
    worldType: WorldType.BALANCED,
    civilizationTier: CivilizationTier.GROWING_SETTLEMENTS,
    environmentPreset: EnvironmentPreset.TEMPERATE_VALLEY,
    magicRule: MagicIntensity.BALANCED,
    simulationSpeed: 1.0,
    weatherIntensity: WeatherIntensity.DYNAMIC,
  };
}

export enum GraphicsQualityPreset {
  ULTRA = 'ULTRA',
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
  MOBILE = 'MOBILE',
}

export interface GraphicsQualityMeta {
  displayName: string;
  terrainRadius: number;
  terrainStep: number;
  buildingRange: number;
  npcRange: number;
  grassClusters: number;
  cloudCount: number;
  rainDrops: number;
  enableDynamicLights: boolean;
  enableShadowDisks: boolean;
  pixelRatioCap: number;
  enableRealShadows: boolean;
  shadowMapSize: number;
  shadowRange: number;
}

export const GRAPHICS_QUALITY_META: Record<GraphicsQualityPreset, GraphicsQualityMeta> = {
  [GraphicsQualityPreset.ULTRA]: {
    displayName: 'Ultra AAA',
    terrainRadius: 72,
    terrainStep: 1.4,
    buildingRange: 78,
    npcRange: 64,
    grassClusters: 72,
    cloudCount: 10,
    rainDrops: 80,
    enableDynamicLights: true,
    enableShadowDisks: true,
    pixelRatioCap: 2.0,
    enableRealShadows: true,
    shadowMapSize: 2048,
    shadowRange: 42,
  },
  [GraphicsQualityPreset.HIGH]: {
    displayName: 'Tinggi',
    terrainRadius: 60,
    terrainStep: 1.7,
    buildingRange: 68,
    npcRange: 56,
    grassClusters: 52,
    cloudCount: 8,
    rainDrops: 56,
    enableDynamicLights: true,
    enableShadowDisks: true,
    pixelRatioCap: 1.5,
    enableRealShadows: true,
    shadowMapSize: 1024,
    shadowRange: 34,
  },
  [GraphicsQualityPreset.MEDIUM]: {
    displayName: 'Sedang',
    terrainRadius: 50,
    terrainStep: 2.1,
    buildingRange: 56,
    npcRange: 48,
    grassClusters: 32,
    cloudCount: 6,
    rainDrops: 36,
    enableDynamicLights: true,
    enableShadowDisks: true,
    pixelRatioCap: 1.25,
    enableRealShadows: true,
    shadowMapSize: 1024,
    shadowRange: 26,
  },
  [GraphicsQualityPreset.LOW]: {
    displayName: 'Rendah',
    terrainRadius: 42,
    terrainStep: 2.6,
    buildingRange: 46,
    npcRange: 38,
    grassClusters: 18,
    cloudCount: 4,
    rainDrops: 20,
    enableDynamicLights: false,
    enableShadowDisks: true,
    pixelRatioCap: 1.0,
    enableRealShadows: false,
    shadowMapSize: 0,
    shadowRange: 0,
  },
  [GraphicsQualityPreset.MOBILE]: {
    displayName: 'Hemat Baterai',
    terrainRadius: 36,
    terrainStep: 3.0,
    buildingRange: 40,
    npcRange: 32,
    grassClusters: 12,
    cloudCount: 3,
    rainDrops: 14,
    enableDynamicLights: false,
    enableShadowDisks: false,
    pixelRatioCap: 1.0,
    enableRealShadows: false,
    shadowMapSize: 0,
    shadowRange: 0,
  },
};

export enum HeroGender {
  MALE = 'MALE',
  FEMALE = 'FEMALE',
  NEUTRAL = 'NEUTRAL',
}

export const HERO_GENDER_DISPLAY: Record<HeroGender, string> = {
  [HeroGender.MALE]: 'Pria',
  [HeroGender.FEMALE]: 'Wanita',
  [HeroGender.NEUTRAL]: 'Netral',
};

export enum HeroFacePreset {
  RESOLUTE = 'RESOLUTE',
  NOBLE = 'NOBLE',
  RUGGED = 'RUGGED',
  MYSTIC = 'MYSTIC',
}

export const HERO_FACE_DISPLAY: Record<HeroFacePreset, string> = {
  [HeroFacePreset.RESOLUTE]: 'Tegas',
  [HeroFacePreset.NOBLE]: 'Bangsawan',
  [HeroFacePreset.RUGGED]: 'Petualang',
  [HeroFacePreset.MYSTIC]: 'Mistik',
};

export enum HeroHairStyle {
  SHORT_CROP = 'SHORT_CROP',
  SWEEPING = 'SWEEPING',
  LONG_FLOW = 'LONG_FLOW',
  BRAIDED = 'BRAIDED',
  HOODED = 'HOODED',
}

export const HERO_HAIR_DISPLAY: Record<HeroHairStyle, string> = {
  [HeroHairStyle.SHORT_CROP]: 'Pendek Rapi',
  [HeroHairStyle.SWEEPING]: 'Sedang Berombak',
  [HeroHairStyle.LONG_FLOW]: 'Panjang Terurai',
  [HeroHairStyle.BRAIDED]: 'Kepang Tempur',
  [HeroHairStyle.HOODED]: 'Berkerudung',
};

export enum HeroBodyBuild {
  SLIM = 'SLIM',
  BALANCED = 'BALANCED',
  BROAD = 'BROAD',
}

export const HERO_BODY_META: Record<HeroBodyBuild, { displayName: string; widthScale: number; heightScale: number }> = {
  [HeroBodyBuild.SLIM]: { displayName: 'Ramping', widthScale: 0.9, heightScale: 0.98 },
  [HeroBodyBuild.BALANCED]: { displayName: 'Seimbang', widthScale: 1.0, heightScale: 1.0 },
  [HeroBodyBuild.BROAD]: { displayName: 'Kekar', widthScale: 1.12, heightScale: 1.03 },
};

export enum HeroAttireStyle {
  TRAVELER = 'TRAVELER',
  RANGER_LEATHER = 'RANGER_LEATHER',
  MILITIA_CHAIN = 'MILITIA_CHAIN',
  ARCANE_ROBE = 'ARCANE_ROBE',
}

export const HERO_ATTIRE_META: Record<HeroAttireStyle, { displayName: string; subtitle: string; accentMetal: boolean }> = {
  [HeroAttireStyle.TRAVELER]: {
    displayName: 'Tunik Pengembara',
    subtitle: 'Kain linen berlapis & sabuk kulit ringan.',
    accentMetal: false,
  },
  [HeroAttireStyle.RANGER_LEATHER]: {
    displayName: 'Kulit Penjaga',
    subtitle: 'Rompi kulit berjahit, pelindung bahu, & selempang.',
    accentMetal: true,
  },
  [HeroAttireStyle.MILITIA_CHAIN]: {
    displayName: 'Baja & Zirah Rantai',
    subtitle: 'Pelat bahu baja & pelindung dada tempaan.',
    accentMetal: true,
  },
  [HeroAttireStyle.ARCANE_ROBE]: {
    displayName: 'Jubah Aether',
    subtitle: 'Mantel panjang berornamen emas & kristal mana.',
    accentMetal: true,
  },
};

export enum HeroBackground {
  WANDERER = 'WANDERER',
  ARTISAN = 'ARTISAN',
  MERCHANT_HEIR = 'MERCHANT_HEIR',
  ARCANE_SCHOLAR = 'ARCANE_SCHOLAR',
}

export const HERO_BACKGROUND_META: Record<HeroBackground, { displayName: string; bonusLabel: string }> = {
  [HeroBackground.WANDERER]: { displayName: 'Pengembara', bonusLabel: '+25 Stamina Maks & Kecepatan Gerak' },
  [HeroBackground.ARTISAN]: { displayName: 'Pengrajin Desa', bonusLabel: '+6 Kayu, +4 Batu & +25 XP Awal' },
  [HeroBackground.MERCHANT_HEIR]: { displayName: 'Pewaris Niaga', bonusLabel: '+85 Koin Awal & Diskon Pasar' },
  [HeroBackground.ARCANE_SCHOLAR]: { displayName: 'Cendekia Aether', bonusLabel: '+3 Kristal Aether & Ramuan Mana' },
};

export enum HeroProfession {
  EXPLORER = 'EXPLORER',
  FARMER = 'FARMER',
  WOODCUTTER = 'WOODCUTTER',
  MINER = 'MINER',
  BLACKSMITH = 'BLACKSMITH',
  MERCHANT = 'MERCHANT',
  MAGE_ALCHEMIST = 'MAGE_ALCHEMIST',
}

export const HERO_PROFESSION_META: Record<
  HeroProfession,
  { displayName: string; starterTool: ResourceItem; cloakHex: number }
> = {
  [HeroProfession.EXPLORER]: { displayName: 'Penjelajah', starterTool: 'WOOD_AXE' as ResourceItem, cloakHex: 0x286b72 },
  [HeroProfession.FARMER]: { displayName: 'Petani', starterTool: 'WOOD_AXE' as ResourceItem, cloakHex: 0x4f7942 },
  [HeroProfession.WOODCUTTER]: { displayName: 'Penebang', starterTool: 'WOOD_AXE' as ResourceItem, cloakHex: 0x7d4e2d },
  [HeroProfession.MINER]: { displayName: 'Penambang', starterTool: 'STONE_PICK' as ResourceItem, cloakHex: 0x475569 },
  [HeroProfession.BLACKSMITH]: { displayName: 'Pandai Besi', starterTool: 'STONE_PICK' as ResourceItem, cloakHex: 0x6b3a2e },
  [HeroProfession.MERCHANT]: { displayName: 'Pedagang', starterTool: 'WOOD_AXE' as ResourceItem, cloakHex: 0x6d3b78 },
  [HeroProfession.MAGE_ALCHEMIST]: { displayName: 'Alkemis Aether', starterTool: 'IRON_TOOLS' as ResourceItem, cloakHex: 0x335c81 },
};

export enum HeroTrait {
  RAJIN = 'RAJIN',
  CEPAT = 'CEPAT',
  HEMAT_ENERGI = 'HEMAT_ENERGI',
  PEKA_MANA = 'PEKA_MANA',
  KARISMATIK = 'KARISMATIK',
}

export const HERO_TRAIT_META: Record<HeroTrait, { displayName: string; effectSummary: string }> = {
  [HeroTrait.RAJIN]: { displayName: 'Pekerja Keras', effectSummary: '+1 hasil panen & tambang sesekali' },
  [HeroTrait.CEPAT]: { displayName: 'Langkah Ringan', effectSummary: '+12% kecepatan berjalan & lari' },
  [HeroTrait.HEMAT_ENERGI]: { displayName: 'Tahan Banting', effectSummary: 'Lapar & stamina berkurang 25% lebih lambat' },
  [HeroTrait.PEKA_MANA]: { displayName: 'Peka Aether', effectSummary: 'Bonus regenerasi mana & hasil kristal' },
  [HeroTrait.KARISMATIK]: { displayName: 'Karismatik', effectSummary: '+15% harga jual di Pasar' },
};

export interface HeroProfile {
  name: string;
  gender: HeroGender;
  skinToneHex: number;
  hairColorHex: number;
  cloakColorHex: number;
  eyeColorHex: number;
  facePreset: HeroFacePreset;
  hairStyle: HeroHairStyle;
  bodyBuild: HeroBodyBuild;
  attireStyle: HeroAttireStyle;
  background: HeroBackground;
  profession: HeroProfession;
  traits: HeroTrait[];
  originRegionId: string;
}

export function createDefaultHeroProfile(): HeroProfile {
  return {
    name: 'Arden',
    gender: HeroGender.MALE,
    skinToneHex: 0xe6ba95,
    hairColorHex: 0x2b2118,
    cloakColorHex: 0x286b72,
    eyeColorHex: 0x3e6e8c,
    facePreset: HeroFacePreset.RESOLUTE,
    hairStyle: HeroHairStyle.SWEEPING,
    bodyBuild: HeroBodyBuild.BALANCED,
    attireStyle: HeroAttireStyle.RANGER_LEATHER,
    background: HeroBackground.WANDERER,
    profession: HeroProfession.EXPLORER,
    traits: [HeroTrait.RAJIN, HeroTrait.CEPAT],
    originRegionId: 'reg_everdale',
  };
}

export enum WorldEvolutionEra {
  SMALL_VILLAGE = 'SMALL_VILLAGE',
  GROWING_TOWN = 'GROWING_TOWN',
  THRIVING_CITY = 'THRIVING_CITY',
}

export const WORLD_EVOLUTION_ERA_META: Record<
  WorldEvolutionEra,
  { title: string; subtitle: string; minBuildings: number; minPopulation: number; minProsperity: number }
> = {
  [WorldEvolutionEra.SMALL_VILLAGE]: {
    title: 'Tahun 1 • Desa Kecil',
    subtitle: 'Permukiman perintis yang baru bertumbuh.',
    minBuildings: 0,
    minPopulation: 0,
    minProsperity: 0,
  },
  [WorldEvolutionEra.GROWING_TOWN]: {
    title: 'Tahun 10 • Kota Berkembang',
    subtitle: 'Pasar ramai, bengkel aktif, dan rute karavan antarwilayah.',
    minBuildings: 14,
    minPopulation: 17,
    minProsperity: 52,
  },
  [WorldEvolutionEra.THRIVING_CITY]: {
    title: 'Tahun 50 • Kota Jaya',
    subtitle: 'Peradaban maju dengan menara aether, teknologi tinggi, & kemakmuran puncak.',
    minBuildings: 18,
    minPopulation: 20,
    minProsperity: 72,
  },
};

export enum VillagePolicy {
  BALANCED_CHARTER = 'BALANCED_CHARTER',
  TAX_RELIEF = 'TAX_RELIEF',
  BUILDER_DECREE = 'BUILDER_DECREE',
  FOOD_SUBSIDY = 'FOOD_SUBSIDY',
  WATCH_PATROL = 'WATCH_PATROL',
  ARCANE_PATRONAGE = 'ARCANE_PATRONAGE',
}

export const VILLAGE_POLICY_META: Record<VillagePolicy, { displayName: string; effectDesc: string }> = {
  [VillagePolicy.BALANCED_CHARTER]: {
    displayName: 'Piagam Seimbang',
    effectDesc: 'Pajak standar & pertumbuhan stabil di semua sektor.',
  },
  [VillagePolicy.TAX_RELIEF]: {
    displayName: 'Keringanan Pajak',
    effectDesc: '+12 Bahagia warga & pertumbuhan keluarga lebih cepat.',
  },
  [VillagePolicy.BUILDER_DECREE]: {
    displayName: 'Dekrit Konstruksi',
    effectDesc: '+35% kecepatan proyek AI World Architect.',
  },
  [VillagePolicy.FOOD_SUBSIDY]: {
    displayName: 'Subsidi Pangan',
    effectDesc: '+25% efisiensi panen ladang & pemulihan lapar warga.',
  },
  [VillagePolicy.WATCH_PATROL]: {
    displayName: 'Patroli Keamanan',
    effectDesc: 'Melindungi bangunan dari keausan & menaikkan harmoni.',
  },
  [VillagePolicy.ARCANE_PATRONAGE]: {
    displayName: 'Patronase Aether',
    effectDesc: 'Meningkatkan regenerasi mana & hasil penelitian teknologi.',
  },
};

export interface SocietyState {
  activePolicy: VillagePolicy;
  taxRatePct: number;
  regionalHarmony: number;
  councilLeaderName: string;
}

export interface TechNode {
  id: string;
  name: string;
  branch: string;
  description: string;
  coinCost: number;
  oreCost: number;
  crystalCost: number;
  bonusText: string;
}

export const GAME_TECH_TREE: TechNode[] = [
  {
    id: 'tech_irrigation',
    name: 'Irigasi Sungai Maju',
    branch: 'Teknologi Sipil',
    description: 'Kanal air dari sungai ke ladang Everdale untuk panen berlipat.',
    coinCost: 45,
    oreCost: 2,
    crystalCost: 0,
    bonusText: '+45% produksi gandum & pangan desa',
  },
  {
    id: 'tech_steel_forging',
    name: 'Metalurgi Baja',
    branch: 'Teknologi Industri',
    description: 'Teknik tungku suhu tinggi untuk perkakas & tambang Ironcrest.',
    coinCost: 60,
    oreCost: 4,
    crystalCost: 0,
    bonusText: '+40% hasil tambang batu/bijih & kas pandai besi',
  },
  {
    id: 'tech_masonry_guild',
    name: 'Serikat Arsitektur',
    branch: 'Teknologi Sipil',
    description: 'Standar pondasi batu diperkuat untuk seluruh permukiman.',
    coinCost: 70,
    oreCost: 3,
    crystalCost: 0,
    bonusText: '+35% kecepatan bangun AI Architect & -30% kerusakan cuaca',
  },
  {
    id: 'tech_crystal_lanterns',
    name: 'Lentera Kristal Aether',
    branch: 'Teknologi & Magis',
    description: 'Memadukan lentera desa dengan pendar kristal aether abadi.',
    coinCost: 55,
    oreCost: 2,
    crystalCost: 2,
    bonusText: '+15% kemakmuran & regenerasi mana di dekat desa',
  },
  {
    id: 'tech_arcane_alchemy',
    name: 'Alkimia & Ramuan Mana',
    branch: 'Ilmu Aether',
    description: 'Menyuling tanaman herbal dan kristal menjadi energi pemulihan.',
    coinCost: 65,
    oreCost: 1,
    crystalCost: 3,
    bonusText: '+2 bonus panen herbal/kristal & efisiensi ramuan',
  },
  {
    id: 'tech_aether_spire',
    name: 'Menara Kristal Aetherion',
    branch: 'Keajaiban Peradaban',
    description: 'Membuka konstruksi Menara Kristal megah sebagai mercusuar Kota Jaya.',
    coinCost: 110,
    oreCost: 5,
    crystalCost: 4,
    bonusText: 'Membuka bangunan Menara Kristal & +20 Harmoni Wilayah',
  },
];

export enum WildlifeCategory {
  DOMESTIC = 'DOMESTIC',
  COMPANION = 'COMPANION',
  WILD = 'WILD',
  ARCANE = 'ARCANE',
}

export const WILDLIFE_CATEGORY_DISPLAY: Record<WildlifeCategory, string> = {
  [WildlifeCategory.DOMESTIC]: 'Ternak & Tunggangan',
  [WildlifeCategory.COMPANION]: 'Hewan Pendamping',
  [WildlifeCategory.WILD]: 'Satwa Liar',
  [WildlifeCategory.ARCANE]: 'Entitas Aether',
};

export enum WildlifeKind {
  ALPACA = 'ALPACA',
  BULL = 'BULL',
  COW = 'COW',
  DONKEY = 'DONKEY',
  HORSE = 'HORSE',
  WHITE_HORSE = 'WHITE_HORSE',
  HUSKY = 'HUSKY',
  SHIBA_INU = 'SHIBA_INU',
  DEER = 'DEER',
  STAG = 'STAG',
  FOX = 'FOX',
  WOLF = 'WOLF',
  BOAR = 'BOAR',
  SPIRIT_WISP = 'SPIRIT_WISP',
}

export const ANIMATED_GLB_WILDLIFE_KINDS: WildlifeKind[] = [
  WildlifeKind.ALPACA,
  WildlifeKind.BULL,
  WildlifeKind.COW,
  WildlifeKind.DONKEY,
  WildlifeKind.HORSE,
  WildlifeKind.WHITE_HORSE,
  WildlifeKind.HUSKY,
  WildlifeKind.SHIBA_INU,
  WildlifeKind.DEER,
  WildlifeKind.STAG,
  WildlifeKind.FOX,
  WildlifeKind.WOLF,
];

export interface WildlifeKindMeta {
  displayName: string;
  speed: number;
  category: WildlifeCategory;
  habitat: string;
  behaviorDesc: string;
  maxHealth: number;
}

export const WILDLIFE_KIND_META: Record<WildlifeKind, WildlifeKindMeta> = {
  [WildlifeKind.ALPACA]: {
    displayName: 'Alpaca Dataran',
    speed: 2.1,
    category: WildlifeCategory.DOMESTIC,
    habitat: 'Padang Penggembalaan & Perbukitan',
    behaviorDesc: 'Merumput berkelompok, bersosialisasi dengan kawanan, dan beristirahat.',
    maxHealth: 85,
  },
  [WildlifeKind.BULL]: {
    displayName: 'Banteng Penjaga',
    speed: 2.3,
    category: WildlifeCategory.DOMESTIC,
    habitat: 'Padang Ternak Everdale',
    behaviorDesc: 'Merumput tenang namun bersikap defensif melindungi kawanan jika didekati.',
    maxHealth: 130,
  },
  [WildlifeKind.COW]: {
    displayName: 'Sapi Padang',
    speed: 1.8,
    category: WildlifeCategory.DOMESTIC,
    habitat: 'Padang Rumput Desa Everdale',
    behaviorDesc: 'Merumput perlahan di sekitar ladang dan beristirahat bersama kawanan.',
    maxHealth: 100,
  },
  [WildlifeKind.DONKEY]: {
    displayName: 'Keledai Niaga',
    speed: 2.2,
    category: WildlifeCategory.DOMESTIC,
    habitat: 'Jalur Desa & Dermaga Oakhaven',
    behaviorDesc: 'Berjalan di sepanjang rute desa dan siap mengangkut beban karavan.',
    maxHealth: 95,
  },
  [WildlifeKind.HORSE]: {
    displayName: 'Kuda Jelajah',
    speed: 3.4,
    category: WildlifeCategory.DOMESTIC,
    habitat: 'Lembah Terbuka & Jalur Niaga',
    behaviorDesc: 'Berlari cepat di padang rumput, beristirahat, dan siap untuk tunggangan.',
    maxHealth: 115,
  },
  [WildlifeKind.WHITE_HORSE]: {
    displayName: 'Kuda Putih Bangsawan',
    speed: 3.7,
    category: WildlifeCategory.DOMESTIC,
    habitat: 'Sekitar Gerbang Everdale',
    behaviorDesc: 'Kuda tunggangan lincah berstamina tinggi di jalur utama lembah.',
    maxHealth: 120,
  },
  [WildlifeKind.HUSKY]: {
    displayName: 'Anjing Husky',
    speed: 3.0,
    category: WildlifeCategory.COMPANION,
    habitat: 'Permukiman Desa & Sekitar Pahlawan',
    behaviorDesc: 'Mengikuti pemilik, berpatroli di desa, dan waspada terhadap serigala.',
    maxHealth: 90,
  },
  [WildlifeKind.SHIBA_INU]: {
    displayName: 'Anjing Shiba Inu',
    speed: 2.8,
    category: WildlifeCategory.COMPANION,
    habitat: 'Alun-Alun Desa & Sekitar Pahlawan',
    behaviorDesc: 'Pendamping setia yang berjalan santai, beristirahat, dan bereaksi pada ancaman.',
    maxHealth: 80,
  },
  [WildlifeKind.DEER]: {
    displayName: 'Rusa Lembah',
    speed: 2.7,
    category: WildlifeCategory.WILD,
    habitat: 'Hutan Rimba & Lembah',
    behaviorDesc: 'Merumput, berjalan dalam kawanan, dan melarikan diri cepat dari ancaman.',
    maxHealth: 75,
  },
  [WildlifeKind.STAG]: {
    displayName: 'Rusa Agung',
    speed: 2.8,
    category: WildlifeCategory.WILD,
    habitat: 'Hutan Dalam & Perbukitan Tinggi',
    behaviorDesc: 'Rusa bertanduk besar yang menjaga teritori hutan dan kawanan rusa.',
    maxHealth: 115,
  },
  [WildlifeKind.FOX]: {
    displayName: 'Rubah Hutan',
    speed: 3.1,
    category: WildlifeCategory.WILD,
    habitat: 'Tepi Hutan & Padang Semak',
    behaviorDesc: 'Berkeliaran lincah mencari mangsa kecil sambil menghindari predator.',
    maxHealth: 65,
  },
  [WildlifeKind.WOLF]: {
    displayName: 'Serigala Rimba',
    speed: 3.3,
    category: WildlifeCategory.WILD,
    habitat: 'Hutan Pinus & Pegunungan Timur',
    behaviorDesc: 'Berpatroli berburu mangsa liar, mengejar buruan, lalu mundur beristirahat.',
    maxHealth: 110,
  },
  [WildlifeKind.BOAR]: {
    displayName: 'Rusa Agung',
    speed: 2.4,
    category: WildlifeCategory.WILD,
    habitat: 'Perbukitan',
    behaviorDesc: 'Satwa dataran tinggi.',
    maxHealth: 100,
  },
  [WildlifeKind.SPIRIT_WISP]: {
    displayName: 'Kunang Aether',
    speed: 2.2,
    category: WildlifeCategory.ARCANE,
    habitat: 'Area Kristal Mana',
    behaviorDesc: 'Roh cahaya lembut di dekat deposit kristal aether.',
    maxHealth: 50,
  },
};

export type WildlifeBehaviorState =
  | 'IDLE'
  | 'WANDER'
  | 'GRAZE'
  | 'REST'
  | 'FLEE'
  | 'HUNT'
  | 'CHASE'
  | 'DEFEND'
  | 'FOLLOW_OWNER'
  | 'RETREAT'
  | 'SOCIALIZE';

export type WildlifeAnimState =
  | 'IDLE'
  | 'WALK'
  | 'RUN'
  | 'EAT'
  | 'REST'
  | 'ATTACK'
  | 'HIT'
  | 'DEATH'
  | 'FLEE';

export interface WildlifeEntity {
  id: string;
  kind: WildlifeKind;
  category: WildlifeCategory;
  x: number;
  z: number;
  y: number;
  targetX: number;
  targetZ: number;
  facingDeg: number;
  health: number;
  maxHealth: number;
  stamina: number;
  habitat: string;
  herdId: string | null;
  ownerId: string | null;
  behaviorState: WildlifeBehaviorState;
  animState: WildlifeAnimState;
  stateTimer: number;
  ageDays: number;
  lifecycleStage?: AnimalLifecycleStage;
  hunger?: number;
  thirst?: number;
  sex?: 'M' | 'F';
  isPregnant?: boolean;
  gestationDaysRemaining?: number;
  reproductionCooldownDays?: number;
  deadDays?: number;
  territoryX?: number;
  territoryZ?: number;
  parentId?: string | null;
  diseaseState?: DiseaseInstance | null;
  causeOfDeath?: string | null;
}

export enum ChronicleCategory {
  FOUNDATION = 'FOUNDATION',
  ARCHITECT = 'ARCHITECT',
  SOCIETY = 'SOCIETY',
  ECONOMY = 'ECONOMY',
  TECH_MAGIC = 'TECH_MAGIC',
  ECOLOGY = 'ECOLOGY',
  DISASTER = 'DISASTER',
  HERO = 'HERO',
}

export const CHRONICLE_CATEGORY_DISPLAY: Record<ChronicleCategory, string> = {
  [ChronicleCategory.FOUNDATION]: 'Fondasi',
  [ChronicleCategory.ARCHITECT]: 'Arsitektur',
  [ChronicleCategory.SOCIETY]: 'Masyarakat',
  [ChronicleCategory.ECONOMY]: 'Ekonomi',
  [ChronicleCategory.TECH_MAGIC]: 'Teknologi',
  [ChronicleCategory.ECOLOGY]: 'Ekologi',
  [ChronicleCategory.DISASTER]: 'Bencana Alam',
  [ChronicleCategory.HERO]: 'Pahlawan',
};

export interface ChronicleEntry {
  id: string;
  year: number;
  day: number;
  category: ChronicleCategory;
  title: string;
  detail: string;
}
