import { EnvironmentPreset, WildlifeCategory, WildlifeKind } from '../model/blueprintModels';
import { TerrainBiome } from '../engine/terrainEngine';

export type NatureAssetId =
  | 'birch_trees'
  | 'trees'
  | 'maple_trees'
  | 'pine_trees'
  | 'palm_trees'
  | 'dead_trees_a'
  | 'dead_trees_b'
  | 'bushes'
  | 'flower_bushes'
  | 'flowers'
  | 'grass'
  | 'rocks'
  | 'undergrowth_patch'
  | 'fallen_log'
  | 'palm_sapling'
  | 'moss_draped_branch'
  | 'fern_cluster'
  | 'vine_curtain_ruin'
  | 'strangler_fig_on_ruin'
  | 'buttress_root_tree'
  | 'jungle_canopy_tree'
  | 'jungle_floor_tile';

export type NatureCategory = 'TREE' | 'BUSH' | 'FLOWER' | 'GRASS' | 'ROCK' | 'RUIN';

export type AnimalAnimState =
  | 'IDLE'
  | 'WALK'
  | 'RUN'
  | 'EAT'
  | 'REST'
  | 'ATTACK'
  | 'HIT'
  | 'DEATH'
  | 'FLEE';

export type AnimalBehaviorState =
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

export interface NatureAssetEntry {
  id: NatureAssetId;
  name: string;
  file: string;
  sourceFile: string;
  category: NatureCategory;
  variants: string[];
  biomes: TerrainBiome[];
  resourceRole: string | null;
  targetHeightMeters: number;
  scaleMode?: 'HEIGHT' | 'FOOTPRINT';
  targetFootprintMeters?: number;
  placementNotes: string;
}

export interface AnimalAssetEntry {
  id: string;
  kind: WildlifeKind;
  name: string;
  file: string;
  sourceFile: string;
  category: WildlifeCategory;
  jointCount: number;
  targetHeightMeters: number;
  habitatLabel: string;
  behaviorSummary: string;
  clipFamily: 'HERBIVORE' | 'CANINE';
  defaultClips: Record<AnimalAnimState, string[]>;
}

export type PropAssetId = 'axe_battle' | 'hammer_war' | 'training_mannequin';

export type PropCategory = 'WEAPON' | 'TRAINING_PROP';

export interface PropAssetEntry {
  id: PropAssetId;
  name: string;
  file: string;
  sourceFile: string;
  category: PropCategory;
  targetHeightMeters: number;
  clipCount: number;
  notes: string;
}

export const PROP_ASSET_CATALOG: PropAssetEntry[] = [
  {
    id: 'axe_battle',
    name: 'Kapak Tempur Besi',
    file: '/assets/models/weapon/axe_battle.glb',
    sourceFile: 'weapon/axe_battle.glb',
    category: 'WEAPON',
    targetHeightMeters: 0.96,
    clipCount: 0,
    notes: 'Digenggam Pahlawan/Penjaga/Penebang serta dipajang pada rak senjata benteng & pande besi.',
  },
  {
    id: 'hammer_war',
    name: 'Palu Perang & Tempa',
    file: '/assets/models/weapon/hammer_war.glb',
    sourceFile: 'weapon/hammer_war.glb',
    category: 'WEAPON',
    targetHeightMeters: 0.84,
    clipCount: 0,
    notes: 'Digenggam Pahlawan (Beliung/Tempa), Pande Besi, & Penambang serta dipajang di bengkel.',
  },
  {
    id: 'training_mannequin',
    name: 'Manekin Latihan Kayu (50 Animasi)',
    file: '/assets/models/desk/desk-break-50-animations.glb',
    sourceFile: 'desk/desk-break-50-animations.glb',
    category: 'TRAINING_PROP',
    targetHeightMeters: 1.72,
    clipCount: 50,
    notes: 'Boneka latihan berengsel kayu dengan 50 animasi gerak aktif di pos penjaga & pelataran permukiman.',
  },
];

export function getPropAssetEntry(id: PropAssetId): PropAssetEntry {
  return PROP_ASSET_CATALOG.find((p) => p.id === id) ?? PROP_ASSET_CATALOG[0];
}

export const NATURE_ASSET_CATALOG: NatureAssetEntry[] = [
  {
    id: 'birch_trees',
    name: 'Pohon Birch',
    file: '/assets/models/nature/birch_trees.glb',
    sourceFile: 'Birch Trees.glb',
    category: 'TREE',
    variants: ['BirchTree_1', 'BirchTree_2', 'BirchTree_3', 'BirchTree_4', 'BirchTree_5'],
    biomes: [TerrainBiome.FOREST, TerrainBiome.VALLEY],
    resourceRole: 'Kayu (Node Pohon)',
    targetHeightMeters: 5.8,
    placementNotes: 'Tumbuh di lereng subur dan tepi hutan lembah Everdale.',
  },
  {
    id: 'trees',
    name: 'Pohon Rimba Lembah',
    file: '/assets/models/nature/trees.glb',
    sourceFile: 'Trees.glb',
    category: 'TREE',
    variants: ['NormalTree_1', 'NormalTree_2', 'NormalTree_3', 'NormalTree_4', 'NormalTree_5'],
    biomes: [TerrainBiome.FOREST, TerrainBiome.VALLEY],
    resourceRole: 'Kayu (Node Pohon)',
    targetHeightMeters: 5.6,
    placementNotes: 'Pohon kanopi utama wilayah beriklim sedang dan desa.',
  },
  {
    id: 'maple_trees',
    name: 'Pohon Maple Musiman',
    file: '/assets/models/nature/maple_trees.glb',
    sourceFile: 'Maple Trees.glb',
    category: 'TREE',
    variants: ['MapleTree_1', 'MapleTree_2', 'MapleTree_3', 'MapleTree_4', 'MapleTree_5'],
    biomes: [TerrainBiome.FOREST, TerrainBiome.VALLEY],
    resourceRole: 'Kayu (Node Pohon)',
    targetHeightMeters: 5.9,
    placementNotes: 'Dedaunan hangat khas gugur di sepanjang jalur hutan barat.',
  },
  {
    id: 'pine_trees',
    name: 'Pohon Pinus Pegunungan',
    file: '/assets/models/nature/pine_trees.glb',
    sourceFile: 'Pine Trees.glb',
    category: 'TREE',
    variants: ['PineTree_1', 'PineTree_2', 'PineTree_3', 'PineTree_4', 'PineTree_5'],
    biomes: [TerrainBiome.HIGHLAND, TerrainBiome.MOUNTAIN, TerrainBiome.FOREST],
    resourceRole: 'Kayu (Node Pohon)',
    targetHeightMeters: 6.4,
    placementNotes: 'Dominan di dataran tinggi utara dan pegunungan timur Ironcrest.',
  },
  {
    id: 'palm_trees',
    name: 'Pohon Palem Pesisir',
    file: '/assets/models/nature/palm_trees.glb',
    sourceFile: 'Palm Trees.glb',
    category: 'TREE',
    variants: ['PalmTree_1', 'PalmTree_2', 'PalmTree_3', 'PalmTree_4', 'PalmTree_5'],
    biomes: [TerrainBiome.BEACH],
    resourceRole: 'Kayu (Node Pohon Pesisir)',
    targetHeightMeters: 5.5,
    placementNotes: 'Tumbuh mengikuti garis pasir sungai dan dermaga Oakhaven.',
  },
  {
    id: 'dead_trees_a',
    name: 'Pohon Kering Ranting',
    file: '/assets/models/nature/dead_trees_a.glb',
    sourceFile: 'Dead Trees.glb',
    category: 'TREE',
    variants: ['DeadTree_1', 'DeadTree_2', 'DeadTree_3', 'DeadTree_4', 'DeadTree_5'],
    biomes: [TerrainBiome.HIGHLAND, TerrainBiome.MOUNTAIN],
    resourceRole: 'Kayu Kering',
    targetHeightMeters: 4.9,
    placementNotes: 'Tersebar di dataran batu berangin dan sekitar gua tambang.',
  },
  {
    id: 'dead_trees_b',
    name: 'Pohon Kering Purba',
    file: '/assets/models/nature/dead_trees_b.glb',
    sourceFile: 'Dead Trees-F5I0Q7TwO5.glb',
    category: 'TREE',
    variants: ['DeadTree_6', 'DeadTree_7', 'DeadTree_8', 'DeadTree_9', 'DeadTree_10'],
    biomes: [TerrainBiome.MOUNTAIN, TerrainBiome.HIGHLAND],
    resourceRole: 'Kayu Kering',
    targetHeightMeters: 5.0,
    placementNotes: 'Penanda tebing mineral dan puncak berbatu tinggi.',
  },
  {
    id: 'bushes',
    name: 'Semak Belukar Liar',
    file: '/assets/models/nature/bushes.glb',
    sourceFile: 'Bushes.glb',
    category: 'BUSH',
    variants: ['Bush', 'Bush_Flowers', 'Plant_1'],
    biomes: [TerrainBiome.FOREST, TerrainBiome.VALLEY, TerrainBiome.BEACH, TerrainBiome.HIGHLAND],
    resourceRole: 'Buah Liar (Node Semak)',
    targetHeightMeters: 1.25,
    placementNotes: 'Sumber buah liar di pinggir jalan desa dan padang semak.',
  },
  {
    id: 'flower_bushes',
    name: 'Semak Berbunga Herbal',
    file: '/assets/models/nature/flower_bushes.glb',
    sourceFile: 'Flower Bushes.glb',
    category: 'BUSH',
    variants: ['Plant_Flowers', 'Plant_2', 'Petals_1'],
    biomes: [TerrainBiome.VALLEY, TerrainBiome.FOREST],
    resourceRole: 'Tanaman Obat (Node Herbal)',
    targetHeightMeters: 1.1,
    placementNotes: 'Tumbuh subur di padang rumput lembah dan dekat sumber air.',
  },
  {
    id: 'flowers',
    name: 'Bunga Padang Lembah',
    file: '/assets/models/nature/flowers.glb',
    sourceFile: 'Flowers.glb',
    category: 'FLOWER',
    variants: [
      'Flower_1_Clump',
      'Flower_2_Clump',
      'Flower_3_Clump',
      'Flower_4_Clump',
      'Flower_5_Clump',
      'Flower_1',
      'Flower_2',
    ],
    biomes: [TerrainBiome.VALLEY, TerrainBiome.FOREST],
    resourceRole: 'Tanaman Obat & Dekorasi Alami',
    targetHeightMeters: 0.65,
    placementNotes: 'Gugus bunga musiman di dataran terbuka dan padang rumput.',
  },
  {
    id: 'grass',
    name: 'Rumpun Rumput Alami',
    file: '/assets/models/nature/grass.glb',
    sourceFile: 'Grass.glb',
    category: 'GRASS',
    variants: ['Grass_Large_Extruded', 'Grass_Small'],
    biomes: [TerrainBiome.VALLEY, TerrainBiome.FOREST, TerrainBiome.BEACH, TerrainBiome.HIGHLAND],
    resourceRole: 'Penutup Tanah Instanced',
    targetHeightMeters: 0.62,
    placementNotes: 'Dirender dengan instancing di sekitar posisi pemain.',
  },
  {
    id: 'rocks',
    name: 'Batu & Bongkah Alam',
    file: '/assets/models/nature/rocks.glb',
    sourceFile: 'Rocks.glb',
    category: 'ROCK',
    variants: ['Rock_1', 'Rock_2', 'Rock_3', 'Rock_4', 'Rock_5'],
    biomes: [
      TerrainBiome.VALLEY,
      TerrainBiome.FOREST,
      TerrainBiome.BEACH,
      TerrainBiome.HIGHLAND,
      TerrainBiome.MOUNTAIN,
    ],
    resourceRole: 'Batu (Node Tambang Batu)',
    targetHeightMeters: 1.35,
    placementNotes: 'Mengikuti kontur tebing, pantai, dan pos tambang Ironcrest.',
  },
  {
    id: 'undergrowth_patch',
    name: 'Semak & Pakis Lantai Hutan',
    file: '/assets/everworld/environment/undergrowth_patch.glb',
    sourceFile: 'undergrowth_patch.glb',
    category: 'BUSH',
    variants: ['undergrowth-patch'],
    biomes: [TerrainBiome.FOREST, TerrainBiome.BEACH, TerrainBiome.VALLEY],
    resourceRole: 'Vegetasi Lantai Hutan Instanced',
    targetHeightMeters: 0.95,
    placementNotes: 'Moss, pakis, dan semak rendah untuk lantai hutan rimba dan area reruntuhan.',
  },
  {
    id: 'fallen_log',
    name: 'Batang Pohon Tumbang Berlumut',
    file: '/assets/everworld/environment/fallen_log.glb',
    sourceFile: 'fallen_log.glb',
    category: 'BUSH',
    variants: ['fallen-log'],
    biomes: [TerrainBiome.FOREST, TerrainBiome.HIGHLAND],
    resourceRole: 'Detail Lantai Hutan',
    targetHeightMeters: 1.05,
    scaleMode: 'FOOTPRINT',
    targetFootprintMeters: 4.8,
    placementNotes: 'Batang pohon tumbang berlumut dengan pakis di kedalaman hutan.',
  },
  {
    id: 'palm_sapling',
    name: 'Palem Muda Tropis',
    file: '/assets/everworld/environment/palm_sapling.glb',
    sourceFile: 'palm_sapling.glb',
    category: 'TREE',
    variants: ['palm-sapling'],
    biomes: [TerrainBiome.BEACH, TerrainBiome.FOREST],
    resourceRole: 'Kayu (Vegetasi Tropis)',
    targetHeightMeters: 2.8,
    placementNotes: 'Palem muda untuk variasi tepi sungai, pantai berpasir, dan hutan lembap.',
  },
  {
    id: 'moss_draped_branch',
    name: 'Cabang Tumbang Berlumut',
    file: '/assets/everworld/environment/moss_draped_branch.glb',
    sourceFile: 'moss_draped_branch.glb',
    category: 'BUSH',
    variants: ['moss-draped-branch'],
    biomes: [TerrainBiome.FOREST, TerrainBiome.HIGHLAND],
    resourceRole: 'Detail Permukaan Hutan',
    targetHeightMeters: 1.15,
    scaleMode: 'FOOTPRINT',
    targetFootprintMeters: 2.8,
    placementNotes: 'Cabang berlumut di permukaan tanah hutan dan sekitar reruntuhan.',
  },
  {
    id: 'fern_cluster',
    name: 'Kelompok Pakis Tropis',
    file: '/assets/everworld/environment/fern_cluster.glb',
    sourceFile: 'fern_cluster.glb',
    category: 'GRASS',
    variants: ['fern-cluster'],
    biomes: [TerrainBiome.FOREST, TerrainBiome.BEACH, TerrainBiome.VALLEY],
    resourceRole: 'Penutup Tanah Instanced',
    targetHeightMeters: 0.42,
    scaleMode: 'FOOTPRINT',
    targetFootprintMeters: 1.65,
    placementNotes: 'Kelompok pakis rendah yang mengisi lantai hutan tropis dan tepi sungai.',
  },
  {
    id: 'vine_curtain_ruin',
    name: 'Gerbang Reruntuhan Sulur',
    file: '/assets/everworld/environment/vine_curtain_ruin.glb',
    sourceFile: 'vine_curtain_ruin.glb',
    category: 'RUIN',
    variants: ['vine-curtain'],
    biomes: [TerrainBiome.FOREST, TerrainBiome.BEACH],
    resourceRole: 'Landmark Reruntuhan Kuno',
    targetHeightMeters: 3.6,
    placementNotes: 'Pintu reruntuhan batu kuno dengan tirai sulur tanaman di situs hutan dan air terjun.',
  },
  {
    id: 'strangler_fig_on_ruin',
    name: 'Pohon Ara Reruntuhan Kuno',
    file: '/assets/everworld/environment/strangler_fig_on_ruin.glb',
    sourceFile: 'strangler_fig_on_ruin.glb',
    category: 'RUIN',
    variants: ['strangler-fig-on-ruin'],
    biomes: [TerrainBiome.FOREST, TerrainBiome.VALLEY],
    resourceRole: 'Landmark Reruntuhan Kuno',
    targetHeightMeters: 8.4,
    placementNotes: 'Pohon ara raksasa yang memeluk reruntuhan batu suci sebagai landmark hutan.',
  },
  {
    id: 'buttress_root_tree',
    name: 'Pohon Akar Papan Tropis',
    file: '/assets/everworld/environment/buttress_root_tree.glb',
    sourceFile: 'buttress_root_tree.glb',
    category: 'TREE',
    variants: ['buttress-root-tree'],
    biomes: [TerrainBiome.FOREST, TerrainBiome.VALLEY],
    resourceRole: 'Kayu (Pohon Rimba Tropis)',
    targetHeightMeters: 8.6,
    placementNotes: 'Pohon hutan berakar papan lebar dan sulur di rimba selatan dan tepi sungai.',
  },
  {
    id: 'jungle_canopy_tree',
    name: 'Pohon Kanopi Rimba',
    file: '/assets/everworld/environment/jungle_canopy_tree.glb',
    sourceFile: 'jungle_canopy_tree.glb',
    category: 'TREE',
    variants: ['jungle-canopy-tree'],
    biomes: [TerrainBiome.FOREST],
    resourceRole: 'Kayu (Kanopi Tinggi)',
    targetHeightMeters: 11.2,
    placementNotes: 'Pohon kanopi tinggi untuk siluet cakrawala hutan rimba.',
  },
  {
    id: 'jungle_floor_tile',
    name: 'Ubin Batu Lantai Rimba',
    file: '/assets/everworld/environment/jungle_floor_tile.glb',
    sourceFile: 'jungle_floor_tile.glb',
    category: 'RUIN',
    variants: ['jungle-floor-tile'],
    biomes: [TerrainBiome.FOREST, TerrainBiome.BEACH],
    resourceRole: 'Modul Lantai Reruntuhan',
    targetHeightMeters: 0.31,
    scaleMode: 'FOOTPRINT',
    targetFootprintMeters: 3.1,
    placementNotes: 'Modul lantai batu 3 meter berlumut dengan akar untuk pelataran situs reruntuhan.',
  },
];

const HERBIVORE_CLIPS: Record<AnimalAnimState, string[]> = {
  IDLE: ['Idle', 'Idle_2', 'AnimalArmature|Idle'],
  WALK: ['Walk', 'AnimalArmature|Walk'],
  RUN: ['Gallop', 'AnimalArmature|Gallop'],
  EAT: ['Eating', 'Idle_Headlow', 'AnimalArmature|Eating'],
  REST: ['Idle_Headlow', 'Idle_2', 'Idle', 'AnimalArmature|Idle_Headlow'],
  ATTACK: ['Attack_Headbutt', 'Attack_Kick', 'AnimalArmature|Attack_Headbutt'],
  HIT: ['Idle_HitReact_Left', 'Idle_HitReact_Right', 'AnimalArmature|Idle_HitReact_Left'],
  DEATH: ['Death', 'AnimalArmature|Death'],
  FLEE: ['Gallop', 'Gallop_Jump', 'AnimalArmature|Gallop'],
};

const CANINE_CLIPS: Record<AnimalAnimState, string[]> = {
  IDLE: ['Idle', 'Idle_2', 'AnimalArmature|Idle'],
  WALK: ['Walk', 'AnimalArmature|Walk'],
  RUN: ['Gallop', 'AnimalArmature|Gallop'],
  EAT: ['Eating', 'Idle_2_HeadLow', 'AnimalArmature|Eating'],
  REST: ['Idle_2_HeadLow', 'Idle_2', 'Idle', 'AnimalArmature|Idle_2_HeadLow'],
  ATTACK: ['Attack', 'AnimalArmature|Attack'],
  HIT: ['Idle_HitReact_Left', 'Idle_HitReact_Right', 'AnimalArmature|Idle_HitReact_Left'],
  DEATH: ['Death', 'AnimalArmature|Death'],
  FLEE: ['Gallop', 'Gallop_Jump', 'AnimalArmature|Gallop'],
};

export const ANIMAL_ASSET_CATALOG: AnimalAssetEntry[] = [
  {
    id: 'alpaca',
    kind: WildlifeKind.ALPACA,
    name: 'Alpaca Dataran',
    file: '/assets/models/animals/alpaca.glb',
    sourceFile: 'Alpaca.glb',
    category: WildlifeCategory.DOMESTIC,
    jointCount: 46,
    targetHeightMeters: 1.45,
    habitatLabel: 'Padang Penggembalaan & Perbukitan',
    behaviorSummary: 'Merumput berkelompok, bersosialisasi dengan kawanan, dan beristirahat tenang.',
    clipFamily: 'HERBIVORE',
    defaultClips: HERBIVORE_CLIPS,
  },
  {
    id: 'bull',
    kind: WildlifeKind.BULL,
    name: 'Banteng Penjaga',
    file: '/assets/models/animals/bull.glb',
    sourceFile: 'Bull.glb',
    category: WildlifeCategory.DOMESTIC,
    jointCount: 42,
    targetHeightMeters: 1.65,
    habitatLabel: 'Padang Rumput Everdale',
    behaviorSummary: 'Merumput dan melindungi kawanan sapi secara defensif bila didekati terlalu agresif.',
    clipFamily: 'HERBIVORE',
    defaultClips: HERBIVORE_CLIPS,
  },
  {
    id: 'cow',
    kind: WildlifeKind.COW,
    name: 'Sapi Padang',
    file: '/assets/models/animals/cow.glb',
    sourceFile: 'Cow.glb',
    category: WildlifeCategory.DOMESTIC,
    jointCount: 42,
    targetHeightMeters: 1.5,
    habitatLabel: 'Ladang & Padang Desa Everdale',
    behaviorSummary: 'Berjalan santai di padang ternak, merumput, dan beristirahat saat malam.',
    clipFamily: 'HERBIVORE',
    defaultClips: HERBIVORE_CLIPS,
  },
  {
    id: 'donkey',
    kind: WildlifeKind.DONKEY,
    name: 'Keledai Niaga',
    file: '/assets/models/animals/donkey.glb',
    sourceFile: 'Donkey.glb',
    category: WildlifeCategory.DOMESTIC,
    jointCount: 50,
    targetHeightMeters: 1.35,
    habitatLabel: 'Jalur Desa & Dermaga Oakhaven',
    behaviorSummary: 'Menelusuri jalan antarpermukiman sebagai pengangkut beban dan merumput di tepi jalur.',
    clipFamily: 'HERBIVORE',
    defaultClips: HERBIVORE_CLIPS,
  },
  {
    id: 'horse',
    kind: WildlifeKind.HORSE,
    name: 'Kuda Jelajah',
    file: '/assets/models/animals/horse.glb',
    sourceFile: 'Horse.glb',
    category: WildlifeCategory.DOMESTIC,
    jointCount: 50,
    targetHeightMeters: 1.78,
    habitatLabel: 'Padang Lembah & Jalur Karavan',
    behaviorSummary: 'Berlari lincah melintasi padang rumput dan siap untuk sistem tunggangan.',
    clipFamily: 'HERBIVORE',
    defaultClips: HERBIVORE_CLIPS,
  },
  {
    id: 'white_horse',
    kind: WildlifeKind.WHITE_HORSE,
    name: 'Kuda Putih Bangsawan',
    file: '/assets/models/animals/white_horse.glb',
    sourceFile: 'White Horse.glb',
    category: WildlifeCategory.DOMESTIC,
    jointCount: 50,
    targetHeightMeters: 1.8,
    habitatLabel: 'Lembah Everdale & Gerbang Kota',
    behaviorSummary: 'Kuda tunggangan berkecepatan tinggi dengan stamina prima.',
    clipFamily: 'HERBIVORE',
    defaultClips: HERBIVORE_CLIPS,
  },
  {
    id: 'husky',
    kind: WildlifeKind.HUSKY,
    name: 'Anjing Husky',
    file: '/assets/models/animals/husky.glb',
    sourceFile: 'Husky.glb',
    category: WildlifeCategory.COMPANION,
    jointCount: 49,
    targetHeightMeters: 0.78,
    habitatLabel: 'Permukiman Desa & Sekitar Pahlawan',
    behaviorSummary: 'Pendamping setia yang dapat mengikuti Pahlawan, berjaga, dan bereaksi pada ancaman.',
    clipFamily: 'CANINE',
    defaultClips: CANINE_CLIPS,
  },
  {
    id: 'shiba_inu',
    kind: WildlifeKind.SHIBA_INU,
    name: 'Anjing Shiba Inu',
    file: '/assets/models/animals/shiba_inu.glb',
    sourceFile: 'Shiba Inu.glb',
    category: WildlifeCategory.COMPANION,
    jointCount: 46,
    targetHeightMeters: 0.64,
    habitatLabel: 'Permukiman Desa & Alun-Alun',
    behaviorSummary: 'Anjing pendamping lincah yang menemani Pahlawan dan beristirahat di dekat rumah.',
    clipFamily: 'CANINE',
    defaultClips: CANINE_CLIPS,
  },
  {
    id: 'deer',
    kind: WildlifeKind.DEER,
    name: 'Rusa Lembah',
    file: '/assets/models/animals/deer.glb',
    sourceFile: 'Deer.glb',
    category: WildlifeCategory.WILD,
    jointCount: 46,
    targetHeightMeters: 1.45,
    habitatLabel: 'Hutan Rimba & Lembah Terbuka',
    behaviorSummary: 'Mengembara bersama kawanan, merumput, dan melarikan diri cepat saat merasakan bahaya.',
    clipFamily: 'HERBIVORE',
    defaultClips: HERBIVORE_CLIPS,
  },
  {
    id: 'stag',
    kind: WildlifeKind.STAG,
    name: 'Rusa Agung',
    file: '/assets/models/animals/stag.glb',
    sourceFile: 'Stag.glb',
    category: WildlifeCategory.WILD,
    jointCount: 38,
    targetHeightMeters: 1.85,
    habitatLabel: 'Hutan Dalam & Perbukitan Tinggi',
    behaviorSummary: 'Pemimpin kawanan rusa yang gagah dan siap mempertahankan wilayahnya.',
    clipFamily: 'HERBIVORE',
    defaultClips: HERBIVORE_CLIPS,
  },
  {
    id: 'fox',
    kind: WildlifeKind.FOX,
    name: 'Rubah Hutan',
    file: '/assets/models/animals/fox.glb',
    sourceFile: 'Fox.glb',
    category: WildlifeCategory.WILD,
    jointCount: 51,
    targetHeightMeters: 0.62,
    habitatLabel: 'Tepi Hutan & Padang Semak',
    behaviorSummary: 'Mengendap di semak, mencari mangsa kecil, dan menghindar dari predator lebih besar.',
    clipFamily: 'CANINE',
    defaultClips: CANINE_CLIPS,
  },
  {
    id: 'wolf',
    kind: WildlifeKind.WOLF,
    name: 'Serigala Rimba',
    file: '/assets/models/animals/wolf.glb',
    sourceFile: 'Wolf.glb',
    category: WildlifeCategory.WILD,
    jointCount: 51,
    targetHeightMeters: 0.96,
    habitatLabel: 'Hutan Pinus & Pegunungan Timur',
    behaviorSummary: 'Berpatroli mencari mangsa, mengejar buruan, lalu mundur beristirahat saat lelah.',
    clipFamily: 'CANINE',
    defaultClips: CANINE_CLIPS,
  },
];

export function getAnimalAssetEntry(kind: WildlifeKind): AnimalAssetEntry | null {
  return ANIMAL_ASSET_CATALOG.find((a) => a.kind === kind) ?? null;
}

export function getNatureAssetEntry(id: NatureAssetId): NatureAssetEntry {
  return NATURE_ASSET_CATALOG.find((n) => n.id === id) ?? NATURE_ASSET_CATALOG[0];
}

export function selectTreeAssetForBiome(
  biome: TerrainBiome,
  seed: number,
  environmentPreset?: EnvironmentPreset
): {
  assetId: NatureAssetId;
  variantIndex: number;
} {
  const s = Math.abs(Math.trunc(seed));
  switch (biome) {
    case TerrainBiome.BEACH:
      if (s % 3 === 0) return { assetId: 'palm_sapling', variantIndex: 0 };
      return { assetId: 'palm_trees', variantIndex: s % 5 };
    case TerrainBiome.HIGHLAND:
      if (s % 5 === 0) return { assetId: 'dead_trees_a', variantIndex: s % 5 };
      if (s % 4 === 0) return { assetId: 'birch_trees', variantIndex: s % 5 };
      return { assetId: 'pine_trees', variantIndex: s % 5 };
    case TerrainBiome.MOUNTAIN:
      if (s % 3 === 0) return { assetId: 'dead_trees_b', variantIndex: s % 5 };
      if (s % 3 === 1) return { assetId: 'dead_trees_a', variantIndex: s % 5 };
      return { assetId: 'pine_trees', variantIndex: s % 5 };
    case TerrainBiome.FOREST: {
      if (environmentPreset === EnvironmentPreset.RIVER_ARCHIPELAGO) {
        const mod = s % 6;
        if (mod === 0) return { assetId: 'buttress_root_tree', variantIndex: 0 };
        if (mod === 1) return { assetId: 'jungle_canopy_tree', variantIndex: 0 };
        if (mod === 2) return { assetId: 'palm_sapling', variantIndex: 0 };
        if (mod === 3) return { assetId: 'trees', variantIndex: s % 5 };
        if (mod === 4) return { assetId: 'birch_trees', variantIndex: s % 5 };
        return { assetId: 'maple_trees', variantIndex: s % 5 };
      }
      const mod = s % 7;
      if (mod === 0) return { assetId: 'birch_trees', variantIndex: s % 5 };
      if (mod === 1) return { assetId: 'maple_trees', variantIndex: s % 5 };
      if (mod === 2) return { assetId: 'trees', variantIndex: s % 5 };
      if (mod === 3) return { assetId: 'pine_trees', variantIndex: s % 5 };
      if (mod === 4) return { assetId: 'buttress_root_tree', variantIndex: 0 };
      if (mod === 5) return { assetId: 'jungle_canopy_tree', variantIndex: 0 };
      return { assetId: 'trees', variantIndex: s % 5 };
    }
    default: {
      const mod = s % 3;
      if (mod === 0) return { assetId: 'trees', variantIndex: s % 5 };
      if (mod === 1) return { assetId: 'birch_trees', variantIndex: s % 5 };
      return { assetId: 'maple_trees', variantIndex: s % 5 };
    }
  }
}

export interface TropicalRuinLandmarkPlacement {
  id: string;
  assetId: NatureAssetId;
  x: number;
  z: number;
  yawRad: number;
  scale: number;
  yOffset: number;
  /** Solid pillar collision circles in local space (lx, lz, radius) before yaw/scale */
  colliders?: ReadonlyArray<{ lx: number; lz: number; radius: number }>;
}

/**
 * Curated Tropical Ruins hero landmark placements sited on verified flat forest/riverbank ground,
 * kept clear of starter village buildings, roads, and player spawn.
 */
export const TROPICAL_RUIN_LANDMARKS: ReadonlyArray<TropicalRuinLandmarkPlacement> = [
  // Southern Forest Sanctuary Grove (z ≈ 25..28, lush FOREST biome)
  {
    id: 'ruin_grove_strangler_fig',
    assetId: 'strangler_fig_on_ruin',
    x: 2.5,
    z: 26.5,
    yawRad: 0.45,
    scale: 1.0,
    yOffset: -0.06,
    colliders: [{ lx: 0, lz: 0, radius: 1.5 }],
  },
  {
    id: 'ruin_grove_vine_gate',
    assetId: 'vine_curtain_ruin',
    x: -2.2,
    z: 24.0,
    yawRad: 0.35,
    scale: 1.05,
    yOffset: -0.05,
    colliders: [
      { lx: -1.65, lz: 0, radius: 0.58 },
      { lx: 1.65, lz: 0, radius: 0.58 },
    ],
  },
  {
    id: 'ruin_grove_floor_1',
    assetId: 'jungle_floor_tile',
    x: -1.4,
    z: 24.8,
    yawRad: 0.35,
    scale: 1.0,
    yOffset: -0.04,
  },
  {
    id: 'ruin_grove_floor_2',
    assetId: 'jungle_floor_tile',
    x: 1.6,
    z: 24.4,
    yawRad: 1.9,
    scale: 0.96,
    yOffset: -0.04,
  },
  {
    id: 'ruin_grove_floor_3',
    assetId: 'jungle_floor_tile',
    x: -2.8,
    z: 26.9,
    yawRad: -0.45,
    scale: 0.95,
    yOffset: -0.05,
  },
  // Northern Stone Arch & Waterfall Overlook Ruins (near ARCH_X=-15, ARCH_Z=-33)
  {
    id: 'ruin_arch_vine_gate',
    assetId: 'vine_curtain_ruin',
    x: -10.8,
    z: -28.5,
    yawRad: -0.55,
    scale: 1.0,
    yOffset: -0.05,
    colliders: [
      { lx: -1.65, lz: 0, radius: 0.58 },
      { lx: 1.65, lz: 0, radius: 0.58 },
    ],
  },
  {
    id: 'ruin_arch_strangler_fig',
    assetId: 'strangler_fig_on_ruin',
    x: -6.0,
    z: -34.0,
    yawRad: -1.1,
    scale: 0.95,
    yOffset: -0.06,
    colliders: [{ lx: 0, lz: 0, radius: 1.45 }],
  },
  {
    id: 'ruin_arch_floor_1',
    assetId: 'jungle_floor_tile',
    x: -9.5,
    z: -30.5,
    yawRad: 0.72,
    scale: 1.0,
    yOffset: -0.04,
  },
];

export function isPointBlockedByTropicalRuin(px: number, pz: number, padding = 0): boolean {
  for (const ruin of TROPICAL_RUIN_LANDMARKS) {
    if (!ruin.colliders || ruin.colliders.length === 0) continue;
    // Quick outer reject before trigonometric projection
    if (Math.abs(px - ruin.x) > 5.5 || Math.abs(pz - ruin.z) > 5.5) continue;
    const c = Math.cos(ruin.yawRad);
    const s = Math.sin(ruin.yawRad);
    for (const col of ruin.colliders) {
      const wx = ruin.x + (col.lx * c + col.lz * s) * ruin.scale;
      const wz = ruin.z + (-col.lx * s + col.lz * c) * ruin.scale;
      if (Math.hypot(px - wx, pz - wz) < col.radius * ruin.scale + padding) {
        return true;
      }
    }
  }
  return false;
}

export function getEnvironmentPreviewSpec(preset: EnvironmentPreset): {
  natureIds: NatureAssetId[];
  animalKinds: WildlifeKind[];
  summary: string;
} {
  switch (preset) {
    case EnvironmentPreset.ALPINE_FRONTIER:
      return {
        natureIds: ['pine_trees', 'dead_trees_a', 'rocks', 'bushes'],
        animalKinds: [WildlifeKind.STAG, WildlifeKind.WOLF, WildlifeKind.ALPACA],
        summary: 'Hutan pinus tinggi, pohon kering, tebing batu Ironcrest, & kawanan rusa agung.',
      };
    case EnvironmentPreset.RIVER_ARCHIPELAGO:
      return {
        natureIds: ['palm_sapling', 'buttress_root_tree', 'fern_cluster', 'strangler_fig_on_ruin'],
        animalKinds: [WildlifeKind.DONKEY, WildlifeKind.HORSE, WildlifeKind.FOX],
        summary: 'Palem pesisir, akar papan rimba, pakis lantai hutan, & reruntuhan pohon ara tropis.',
      };
    case EnvironmentPreset.TEMPERATE_VALLEY:
    default:
      return {
        natureIds: ['birch_trees', 'maple_trees', 'flower_bushes', 'flowers'],
        animalKinds: [WildlifeKind.DEER, WildlifeKind.COW, WildlifeKind.SHIBA_INU],
        summary: 'Lembah birch & maple, semak bunga herbal, padang ternak, & satwa liar seimbang.',
      };
  }
}
