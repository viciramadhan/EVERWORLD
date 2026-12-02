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
  | 'jungle_floor_tile'
  | 'wild_clover';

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

export type PropAssetId = 'axe_battle' | 'hammer_war' | 'training_mannequin' | 'war_lance';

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
  {
    id: 'war_lance',
    name: 'Tombak Ksatria Perbatasan',
    file: '/assets/models/expansion/war_lance.glb',
    sourceFile: 'expansion/war_lance.glb',
    category: 'WEAPON',
    targetHeightMeters: 1.95,
    clipCount: 0,
    notes: 'Tombak panjang penjaga benteng Silverpeak & gerbang kota dagang Solhaven.',
  },
];

export function getPropAssetEntry(id: PropAssetId): PropAssetEntry {
  return PROP_ASSET_CATALOG.find((p) => p.id === id) ?? PROP_ASSET_CATALOG[0];
}

export type StructureAssetId =
  | 'house_a'
  | 'house_b'
  | 'house_c'
  | 'inn'
  | 'barracks'
  | 'blacksmith'
  | 'sawmill'
  | 'stable'
  | 'mill'
  | 'bell_tower'
  | 'well'
  | 'bonfire'
  | 'gazebo'
  | 'market_stand_a'
  | 'market_stand_b'
  | 'cart'
  | 'hay'
  | 'barrel'
  | 'crate'
  | 'cauldron'
  | 'bench'
  | 'fence'
  | 'crops_wheat_a'
  | 'crops_wheat_b'
  | 'crop_pumpkin'
  | 'canoe'
  | 'canoe_paddle'
  | 'cliff_cave_stone'
  | 'log_stack'
  | 'stump_round'
  | 'tent_open'
  | 'statue_obelisk'
  | 'statue_column_damaged'
  | 'lily_large'
  | 'sign'
  | 'bridge_wood'
  | 'ore_vein'
  | 'mine_entrance'
  | 'mana_crystal'
  | 'castle_keep'
  | 'castle_gate'
  | 'watch_tower'
  | 'windmill_tall'
  | 'shipping_port'
  | 'wooden_fortress'
  | 'wooden_monument'
  | 'town_hall'
  | 'village_market_plaza'
  | 'ancient_temple'
  | 'ancient_amphitheater'
  | 'ancient_fountain'
  | 'ruins_archway'
  | 'ruins_statue'
  | 'ancient_shrine'
  | 'crypt_sanctuary'
  | 'graveyard_altar'
  | 'gold_ore_vein';

export type StructureCategory = 'BUILDING' | 'FARM' | 'PROP' | 'LANDMARK' | 'WATERFRONT';

export interface StructureAssetEntry {
  id: StructureAssetId;
  name: string;
  file: string;
  sourceFile: string;
  category: StructureCategory;
  defaultScaleMode: 'HEIGHT' | 'FOOTPRINT';
  targetMeters: number;
  notes: string;
}

export const STRUCTURE_ASSET_CATALOG: StructureAssetEntry[] = [
  {
    id: 'house_a',
    name: 'Rumah Kayu Abad Pertengahan A',
    file: '/assets/models/village/house_a.glb',
    sourceFile: 'village/house_a.glb',
    category: 'BUILDING',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 5.4,
    notes: 'Rumah warga & pondok pahlawan bergaya half-timber medieval.',
  },
  {
    id: 'house_b',
    name: 'Rumah Kayu Abad Pertengahan B',
    file: '/assets/models/village/house_b.glb',
    sourceFile: 'village/house_b.glb',
    category: 'BUILDING',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 5.4,
    notes: 'Variasi rumah warga Everdale dengan atap bertingkat.',
  },
  {
    id: 'house_c',
    name: 'Rumah Batu & Kayu C',
    file: '/assets/models/village/house_c.glb',
    sourceFile: 'village/house_c.glb',
    category: 'BUILDING',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 5.4,
    notes: 'Variasi rumah warga dan klinik herbal desa.',
  },
  {
    id: 'inn',
    name: 'Penginapan & Kedai Desa',
    file: '/assets/models/village/inn.glb',
    sourceFile: 'village/inn.glb',
    category: 'BUILDING',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 7.4,
    notes: 'Bangunan penginapan utama warga & pengelana.',
  },
  {
    id: 'barracks',
    name: 'Barak & Pos Penjaga',
    file: '/assets/models/village/barracks.glb',
    sourceFile: 'village/barracks.glb',
    category: 'BUILDING',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 6.2,
    notes: 'Pos pertahanan desa Everdale dengan rak senjata.',
  },
  {
    id: 'blacksmith',
    name: 'Pande Besi & Tungku Tempa',
    file: '/assets/models/village/blacksmith.glb',
    sourceFile: 'village/blacksmith.glb',
    category: 'BUILDING',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 6.2,
    notes: 'Bengkel tempa baja lengkap dengan cerobong asap & tungku.',
  },
  {
    id: 'sawmill',
    name: 'Bengkel Gergaji & Kerajinan',
    file: '/assets/models/village/sawmill.glb',
    sourceFile: 'village/sawmill.glb',
    category: 'BUILDING',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 5.8,
    notes: 'Workshop pengrajin kayu & pengolahan balok.',
  },
  {
    id: 'stable',
    name: 'Kandang & Gudang Desa',
    file: '/assets/models/village/stable.glb',
    sourceFile: 'village/stable.glb',
    category: 'BUILDING',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 5.2,
    notes: 'Gudang logistik kayu & perbekalan permukiman.',
  },
  {
    id: 'mill',
    name: 'Kincir Angin & Lumbung',
    file: '/assets/models/village/mill.glb',
    sourceFile: 'village/mill.glb',
    category: 'BUILDING',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 5.2,
    notes: 'Lumbung gandum dengan bilah kincir angin berputar dinamis.',
  },
  {
    id: 'bell_tower',
    name: 'Menara Lonceng & Puncak Aether',
    file: '/assets/models/village/bell_tower.glb',
    sourceFile: 'village/bell_tower.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'HEIGHT',
    targetMeters: 8.6,
    notes: 'Menara tinggi sebagai dasar Menara Kristal Aetherion.',
  },
  {
    id: 'well',
    name: 'Sumur Batu Desa',
    file: '/assets/models/village/well.glb',
    sourceFile: 'village/well.glb',
    category: 'BUILDING',
    defaultScaleMode: 'HEIGHT',
    targetMeters: 3.1,
    notes: 'Sumur air tengah alun-alun Everdale.',
  },
  {
    id: 'bonfire',
    name: 'Api Unggun Perkemahan',
    file: '/assets/models/village/bonfire.glb',
    sourceFile: 'village/bonfire.glb',
    category: 'PROP',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 1.9,
    notes: 'Struktur kayu & batu api unggun desa.',
  },
  {
    id: 'gazebo',
    name: 'Pendopo Gazebo Desa',
    file: '/assets/models/village/gazebo.glb',
    sourceFile: 'village/gazebo.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 4.2,
    notes: 'Paviliun istirahat & pusat pertemuan di taman desa.',
  },
  {
    id: 'market_stand_a',
    name: 'Kios Pasar Kain A',
    file: '/assets/models/village/market_stand_a.glb',
    sourceFile: 'village/market_stand_a.glb',
    category: 'BUILDING',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 3.3,
    notes: 'Kios niaga pangan & rempah Pasar Everdale.',
  },
  {
    id: 'market_stand_b',
    name: 'Kios Pasar Kain B',
    file: '/assets/models/village/market_stand_b.glb',
    sourceFile: 'village/market_stand_b.glb',
    category: 'BUILDING',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 3.3,
    notes: 'Kios niaga tekstil & peralatan Pasar Everdale.',
  },
  {
    id: 'cart',
    name: 'Gerobak Kayu Niaga',
    file: '/assets/models/village/cart.glb',
    sourceFile: 'village/cart.glb',
    category: 'PROP',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 2.35,
    notes: 'Gerobak angkut hasil panen, tambang, dan dagangan pasar.',
  },
  {
    id: 'hay',
    name: 'Tumpukan Jerami Ladang',
    file: '/assets/models/village/hay.glb',
    sourceFile: 'village/hay.glb',
    category: 'FARM',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 1.45,
    notes: 'Jerami kering di sekitar ladang, lumbung, dan kandang.',
  },
  {
    id: 'barrel',
    name: 'Tong Kayu Desa',
    file: '/assets/models/village/barrel.glb',
    sourceFile: 'village/barrel.glb',
    category: 'PROP',
    defaultScaleMode: 'HEIGHT',
    targetMeters: 0.92,
    notes: 'Tong penyimpanan di pasar, dermaga, penginapan, & bengkel.',
  },
  {
    id: 'crate',
    name: 'Peti Kayu Logistik',
    file: '/assets/models/village/crate.glb',
    sourceFile: 'village/crate.glb',
    category: 'PROP',
    defaultScaleMode: 'HEIGHT',
    targetMeters: 0.86,
    notes: 'Peti barang di dermaga, gudang, dan kios pasar.',
  },
  {
    id: 'cauldron',
    name: 'Kuali Ramuan Herbal',
    file: '/assets/models/village/cauldron.glb',
    sourceFile: 'village/cauldron.glb',
    category: 'PROP',
    defaultScaleMode: 'HEIGHT',
    targetMeters: 0.95,
    notes: 'Kuali besi peracik ramuan di Klinik Herbal.',
  },
  {
    id: 'bench',
    name: 'Bangku Kayu Alun-Alun',
    file: '/assets/models/village/bench.glb',
    sourceFile: 'village/bench.glb',
    category: 'PROP',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 1.85,
    notes: 'Bangku duduk warga di tepi alun-alun & penginapan.',
  },
  {
    id: 'fence',
    name: 'Pagar Kayu Perdesaan',
    file: '/assets/models/village/fence.glb',
    sourceFile: 'village/fence.glb',
    category: 'PROP',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 2.4,
    notes: 'Pagar pembatas ladang gandum & halaman pemakaman.',
  },
  {
    id: 'crops_wheat_a',
    name: 'Tanaman Gandum Muda',
    file: '/assets/models/envkit/crops_wheat_a.glb',
    sourceFile: 'envkit/crops_wheat_a.glb',
    category: 'FARM',
    defaultScaleMode: 'HEIGHT',
    targetMeters: 0.72,
    notes: 'Barisan gandum tahap tumbuh di ladang Everdale.',
  },
  {
    id: 'crops_wheat_b',
    name: 'Tanaman Gandum Matang',
    file: '/assets/models/envkit/crops_wheat_b.glb',
    sourceFile: 'envkit/crops_wheat_b.glb',
    category: 'FARM',
    defaultScaleMode: 'HEIGHT',
    targetMeters: 0.95,
    notes: 'Barisan gandum emas siap panen di ladang Everdale.',
  },
  {
    id: 'crop_pumpkin',
    name: 'Kebun Labu Desa',
    file: '/assets/models/envkit/crop_pumpkin.glb',
    sourceFile: 'envkit/crop_pumpkin.glb',
    category: 'FARM',
    defaultScaleMode: 'HEIGHT',
    targetMeters: 0.62,
    notes: 'Labu segar pada petak tepi ladang pertanian.',
  },
  {
    id: 'canoe',
    name: 'Perahu Kano Kayu',
    file: '/assets/models/envkit/canoe.glb',
    sourceFile: 'envkit/canoe.glb',
    category: 'WATERFRONT',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 3.1,
    notes: 'Perahu tambat terapung di Dermaga Oakhaven.',
  },
  {
    id: 'canoe_paddle',
    name: 'Dayung Kayu Sungai',
    file: '/assets/models/envkit/canoe_paddle.glb',
    sourceFile: 'envkit/canoe_paddle.glb',
    category: 'WATERFRONT',
    defaultScaleMode: 'HEIGHT',
    targetMeters: 1.55,
    notes: 'Dayung kayu bersandar di dermaga nelayan.',
  },
  {
    id: 'cliff_cave_stone',
    name: 'Gerbang Gua Tebing Batu',
    file: '/assets/models/envkit/cliff_cave_stone.glb',
    sourceFile: 'envkit/cliff_cave_stone.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 5.2,
    notes: 'Mulut gua tambang alami di tebing pegunungan Ironcrest.',
  },
  {
    id: 'log_stack',
    name: 'Tumpukan Balok Kayu',
    file: '/assets/models/envkit/log_stack.glb',
    sourceFile: 'envkit/log_stack.glb',
    category: 'PROP',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 2.1,
    notes: 'Tumpukan kayu gelondongan di bengkel, pondok, & tepi hutan.',
  },
  {
    id: 'stump_round',
    name: 'Tunggul Pohon Hutan',
    file: '/assets/models/envkit/stump_round.glb',
    sourceFile: 'envkit/stump_round.glb',
    category: 'PROP',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 1.15,
    notes: 'Tunggul tebangan di bengkel gergaji & pinggir rimba.',
  },
  {
    id: 'tent_open',
    name: 'Tenda Kemah Penambang',
    file: '/assets/models/envkit/tent_open.glb',
    sourceFile: 'envkit/tent_open.glb',
    category: 'BUILDING',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 3.4,
    notes: 'Tenda kerja pos tambang batu & ekspedisi.',
  },
  {
    id: 'statue_obelisk',
    name: 'Obelisk Batu Monumen',
    file: '/assets/models/envkit/statue_obelisk.glb',
    sourceFile: 'envkit/statue_obelisk.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'HEIGHT',
    targetMeters: 3.1,
    notes: 'Monumen batu pemakaman & penanda jalur kuno Aetherion.',
  },
  {
    id: 'statue_column_damaged',
    name: 'Pilar Batu Reruntuhan',
    file: '/assets/models/envkit/statue_column_damaged.glb',
    sourceFile: 'envkit/statue_column_damaged.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'HEIGHT',
    targetMeters: 2.5,
    notes: 'Pilar batu kuno pengapit gerbang pemakaman & jalur kuno.',
  },
  {
    id: 'lily_large',
    name: 'Teratai Sungai Lebar',
    file: '/assets/models/envkit/lily_large.glb',
    sourceFile: 'envkit/lily_large.glb',
    category: 'WATERFRONT',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 1.35,
    notes: 'Daun teratai terapung di tepi sungai Everdale & danau selatan.',
  },
  {
    id: 'sign',
    name: 'Papan Penunjuk Jalan Kayu',
    file: '/assets/models/envkit/sign.glb',
    sourceFile: 'envkit/sign.glb',
    category: 'PROP',
    defaultScaleMode: 'HEIGHT',
    targetMeters: 1.75,
    notes: 'Penunjuk arah persimpangan desa Everdale & Oakhaven.',
  },
  {
    id: 'bridge_wood',
    name: 'Jembatan Papan Kayu Sungai',
    file: '/assets/models/envkit/bridge_wood.glb',
    sourceFile: 'envkit/bridge_wood.glb',
    category: 'WATERFRONT',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 4.8,
    notes: 'Dermaga lintasan kayu alami di tepi perairan Oakhaven.',
  },
  {
    id: 'ore_vein',
    name: 'Bongkah Bijih Besi & Mineral',
    file: '/assets/models/envkit/ore_vein.glb',
    sourceFile: 'envkit/ore_vein.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 1.95,
    notes: 'Deposit batu mineral & bijih besi 3D asli di pegunungan Ironcrest.',
  },
  {
    id: 'mine_entrance',
    name: 'Mulut Gua Tambang Ironcrest',
    file: '/assets/models/envkit/mine_entrance.glb',
    sourceFile: 'envkit/mine_entrance.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 4.8,
    notes: 'Gerbang tambang kayu & batu alami di lereng pegunungan.',
  },
  {
    id: 'mana_crystal',
    name: 'Kristal Mana & Batu Aether',
    file: '/assets/models/envkit/mana_crystal.glb',
    sourceFile: 'envkit/mana_crystal.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'HEIGHT',
    targetMeters: 2.1,
    notes: 'Bongkah batu kristal sihir Aetherion untuk sumber Mana.',
  },
  {
    id: 'castle_keep',
    name: 'Kastil Benteng Silverpeak',
    file: '/assets/models/expansion/castle_keep.glb',
    sourceFile: 'expansion/castle_keep.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 10.5,
    notes: 'Kastil batu pertahanan pegunungan di Dataran Tinggi Silverpeak.',
  },
  {
    id: 'castle_gate',
    name: 'Gerbang Benteng Batu',
    file: '/assets/models/expansion/castle_gate.glb',
    sourceFile: 'expansion/castle_gate.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 7.2,
    notes: 'Gerbang kota & benteng pengawas jalur karavan Silverpeak dan Solhaven.',
  },
  {
    id: 'watch_tower',
    name: 'Menara Pengawas Perbatasan',
    file: '/assets/models/expansion/watch_tower.glb',
    sourceFile: 'expansion/watch_tower.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'HEIGHT',
    targetMeters: 8.4,
    notes: 'Menara pandang pengawas pegunungan Frostpeak & Silverpeak.',
  },
  {
    id: 'windmill_tall',
    name: 'Kincir Angin Lembah Agung',
    file: '/assets/models/expansion/windmill_tall.glb',
    sourceFile: 'expansion/windmill_tall.glb',
    category: 'BUILDING',
    defaultScaleMode: 'HEIGHT',
    targetMeters: 8.8,
    notes: 'Kincir penggilingan gandum utama di lembah pertanian Sunmeadow.',
  },
  {
    id: 'shipping_port',
    name: 'Pelabuhan Niaga Pesisir',
    file: '/assets/models/expansion/shipping_port.glb',
    sourceFile: 'expansion/shipping_port.glb',
    category: 'WATERFRONT',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 7.4,
    notes: 'Dermaga kayu niaga besar di pesisir teluk Coralbay.',
  },
  {
    id: 'wooden_fortress',
    name: 'Benteng Kayu Rimba',
    file: '/assets/models/expansion/wooden_fortress.glb',
    sourceFile: 'expansion/wooden_fortress.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 8.6,
    notes: 'Pos pertahanan kayu berlapis di Hutan Purba Greenheart.',
  },
  {
    id: 'wooden_monument',
    name: 'Monumen Kayu Leluhur',
    file: '/assets/models/expansion/wooden_monument.glb',
    sourceFile: 'expansion/wooden_monument.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'HEIGHT',
    targetMeters: 6.2,
    notes: 'Monumen suci penjaga rimba di jantung Hutan Purba Greenheart.',
  },
  {
    id: 'town_hall',
    name: 'Balai Kota Solhaven',
    file: '/assets/models/expansion/town_hall.glb',
    sourceFile: 'expansion/town_hall.glb',
    category: 'BUILDING',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 8.4,
    notes: 'Balai pertemuan dewan dagang di Kota Persimpangan Solhaven.',
  },
  {
    id: 'village_market_plaza',
    name: 'Bazar Agung Persimpangan',
    file: '/assets/models/expansion/village_market_plaza.glb',
    sourceFile: 'expansion/village_market_plaza.glb',
    category: 'BUILDING',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 7.6,
    notes: 'Pusat bazar karavan antar-wilayah di Kota Dagang Solhaven.',
  },
  {
    id: 'ancient_temple',
    name: 'Kuil Kuno Aetherion',
    file: '/assets/models/expansion/ancient_temple.glb',
    sourceFile: 'expansion/ancient_temple.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 7.2,
    notes: 'Kuil batu tua peninggalan cendekiawan Aetherion di dataran tinggi utara.',
  },
  {
    id: 'ancient_amphitheater',
    name: 'Amfiteater Reruntuhan Selatan',
    file: '/assets/models/expansion/ancient_amphitheater.glb',
    sourceFile: 'expansion/ancient_amphitheater.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 10.2,
    notes: 'Situs amfiteater batu kuno tersembunyi di lembah selatan Solhaven.',
  },
  {
    id: 'ancient_fountain',
    name: 'Air Mancur Batu Alun-Alun',
    file: '/assets/models/expansion/ancient_fountain.glb',
    sourceFile: 'expansion/ancient_fountain.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 4.6,
    notes: 'Air mancur batu berukir di pusat alun-alun Kota Dagang Solhaven.',
  },
  {
    id: 'ruins_archway',
    name: 'Gerbang Reruntuhan Rimba',
    file: '/assets/models/expansion/ruins_archway.glb',
    sourceFile: 'expansion/ruins_archway.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 6.4,
    notes: 'Gapura batu kuno tertutup lumut di Suaka Hutan Greenheart.',
  },
  {
    id: 'ruins_statue',
    name: 'Patung Penjaga Kuno',
    file: '/assets/models/expansion/ruins_statue.glb',
    sourceFile: 'expansion/ruins_statue.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'HEIGHT',
    targetMeters: 3.8,
    notes: 'Patung pahlawan zaman kuno di tepi amfiteater selatan.',
  },
  {
    id: 'ancient_shrine',
    name: 'Kuil Suci Veridia',
    file: '/assets/models/expansion/ancient_shrine.glb',
    sourceFile: 'expansion/ancient_shrine.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 5.4,
    notes: 'Kuil pemujaan alam tua di kedalaman Rimba Veridia.',
  },
  {
    id: 'crypt_sanctuary',
    name: 'Makam Kuno Pegunungan',
    file: '/assets/models/expansion/crypt_sanctuary.glb',
    sourceFile: 'expansion/crypt_sanctuary.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 5.8,
    notes: 'Ruang batu kuno peninggalan penambang pertama di lereng Silverpeak.',
  },
  {
    id: 'graveyard_altar',
    name: 'Altar Kayu Rimba Purba',
    file: '/assets/models/expansion/graveyard_altar.glb',
    sourceFile: 'expansion/graveyard_altar.glb',
    category: 'PROP',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 2.3,
    notes: 'Altar persembahan rimba di suaka barat Greenheart.',
  },
  {
    id: 'gold_ore_vein',
    name: 'Urat Bijih Emas Pegunungan',
    file: '/assets/models/expansion/gold_ore_vein.glb',
    sourceFile: 'expansion/gold_ore_vein.glb',
    category: 'LANDMARK',
    defaultScaleMode: 'FOOTPRINT',
    targetMeters: 2.2,
    notes: 'Deposit batu emas berkilau di lereng tambang Dataran Tinggi Silverpeak.',
  },
];

export function getStructureAssetEntry(id: StructureAssetId): StructureAssetEntry {
  return STRUCTURE_ASSET_CATALOG.find((s) => s.id === id) ?? STRUCTURE_ASSET_CATALOG[0];
}

export interface VillageEnvironmentPropPlacement {
  id: string;
  assetId: StructureAssetId;
  x: number;
  z: number;
  yawRad: number;
  targetMeters: number;
  scaleMode?: 'HEIGHT' | 'FOOTPRINT';
  yOffset?: number;
  onWater?: boolean;
  bobPhase?: number;
}

/**
 * Curated environmental storytelling props using the medieval village & nature kit GLBs.
 * Positioned off roads, bridges, and building footprints for an inviting, lived-in valley.
 */
export const VILLAGE_ENVIRONMENT_PROPS: ReadonlyArray<VillageEnvironmentPropPlacement> = [
  // Everdale western entrance crossroads signpost & welcome cart
  { id: 'env_sign_west_entry', assetId: 'sign', x: 5.5, z: -2.8, yawRad: 0.45, targetMeters: 1.85, scaleMode: 'HEIGHT' },
  { id: 'env_cart_farm_edge', assetId: 'cart', x: 5.4, z: 5.2, yawRad: 0.65, targetMeters: 2.4, scaleMode: 'FOOTPRINT' },
  { id: 'env_hay_farm_edge', assetId: 'hay', x: 15.8, z: 6.4, yawRad: 0.3, targetMeters: 1.5, scaleMode: 'FOOTPRINT' },

  // Everdale central square seating, pavilion & village atmosphere
  { id: 'env_bench_plaza_sw', assetId: 'bench', x: 14.8, z: 2.8, yawRad: 2.4, targetMeters: 1.85, scaleMode: 'FOOTPRINT' },
  { id: 'env_bench_plaza_ne', assetId: 'bench', x: 21.5, z: -2.6, yawRad: -0.75, targetMeters: 1.85, scaleMode: 'FOOTPRINT' },
  { id: 'env_gazebo_green', assetId: 'gazebo', x: 18.2, z: 11.4, yawRad: 0.25, targetMeters: 4.1, scaleMode: 'FOOTPRINT' },
  { id: 'env_barrel_square', assetId: 'barrel', x: 20.5, z: 2.1, yawRad: 0.4, targetMeters: 0.92, scaleMode: 'HEIGHT' },
  { id: 'env_crate_square', assetId: 'crate', x: 21.1, z: 2.5, yawRad: -0.25, targetMeters: 0.85, scaleMode: 'HEIGHT' },

  // Woodcutter camp & forest margin props east of Everdale
  { id: 'env_logs_east_margin', assetId: 'log_stack', x: 29.8, z: 9.2, yawRad: 0.85, targetMeters: 2.2, scaleMode: 'FOOTPRINT' },
  { id: 'env_stump_east_margin', assetId: 'stump_round', x: 31.6, z: 7.4, yawRad: 1.2, targetMeters: 1.15, scaleMode: 'FOOTPRINT' },
  { id: 'env_logs_south_grove', assetId: 'log_stack', x: -3.6, z: 11.8, yawRad: -0.5, targetMeters: 2.1, scaleMode: 'FOOTPRINT' },
  { id: 'env_stump_south_grove', assetId: 'stump_round', x: -5.2, z: 10.6, yawRad: 0.3, targetMeters: 1.1, scaleMode: 'FOOTPRINT' },

  // Northern Aetherion trailhead ancient stone markers
  { id: 'env_obelisk_north_trail', assetId: 'statue_obelisk', x: 6.2, z: -21.5, yawRad: 0.25, targetMeters: 3.2, scaleMode: 'HEIGHT' },
  { id: 'env_column_north_trail', assetId: 'statue_column_damaged', x: 10.4, z: -23.2, yawRad: -0.65, targetMeters: 2.4, scaleMode: 'HEIGHT' },

  // Oakhaven waterfront signpost, wooden jetty walkway & fishing shore accents
  { id: 'env_sign_oakhaven', assetId: 'sign', x: -31.8, z: 4.8, yawRad: -0.65, targetMeters: 1.8, scaleMode: 'HEIGHT' },
  { id: 'env_bridge_oakhaven_jetty', assetId: 'bridge_wood', x: -29.8, z: 12.2, yawRad: 1.15, targetMeters: 4.2, scaleMode: 'FOOTPRINT', yOffset: 0.12 },

  // Floating river & southern lake water lilies
  { id: 'env_lily_river_1', assetId: 'lily_large', x: -17.5, z: 7.5, yawRad: 0.4, targetMeters: 1.5, scaleMode: 'FOOTPRINT', onWater: true, bobPhase: 0.0 },
  { id: 'env_lily_river_2', assetId: 'lily_large', x: -16.1, z: 9.2, yawRad: 1.9, targetMeters: 1.25, scaleMode: 'FOOTPRINT', onWater: true, bobPhase: 1.4 },
  { id: 'env_lily_river_3', assetId: 'lily_large', x: -22.8, z: -9.5, yawRad: 2.7, targetMeters: 1.45, scaleMode: 'FOOTPRINT', onWater: true, bobPhase: 2.8 },
  { id: 'env_lily_river_4', assetId: 'lily_large', x: -24.4, z: -12.4, yawRad: 0.9, targetMeters: 1.2, scaleMode: 'FOOTPRINT', onWater: true, bobPhase: 4.1 },
  { id: 'env_lily_lake_1', assetId: 'lily_large', x: 8.2, z: 41.5, yawRad: 0.6, targetMeters: 1.65, scaleMode: 'FOOTPRINT', onWater: true, bobPhase: 0.8 },
  { id: 'env_lily_lake_2', assetId: 'lily_large', x: 11.4, z: 43.2, yawRad: 2.2, targetMeters: 1.4, scaleMode: 'FOOTPRINT', onWater: true, bobPhase: 2.3 },

  // Ironcrest mining outpost environmental props
  { id: 'env_sign_ironcrest', assetId: 'sign', x: 46.5, z: -16.5, yawRad: 0.55, targetMeters: 1.8, scaleMode: 'HEIGHT' },
  { id: 'env_cart_ironcrest', assetId: 'cart', x: 54.0, z: -12.5, yawRad: -0.4, targetMeters: 2.25, scaleMode: 'FOOTPRINT' },
  { id: 'env_logs_ironcrest', assetId: 'log_stack', x: 61.8, z: -16.8, yawRad: 0.6, targetMeters: 2.0, scaleMode: 'FOOTPRINT' },

  // Aetherion highland ancient monoliths & scholars' plaza
  { id: 'env_obelisk_aether_w', assetId: 'statue_obelisk', x: -7.5, z: -52.5, yawRad: 0.35, targetMeters: 3.4, scaleMode: 'HEIGHT' },
  { id: 'env_obelisk_aether_e', assetId: 'statue_obelisk', x: 3.5, z: -52.5, yawRad: -0.35, targetMeters: 3.4, scaleMode: 'HEIGHT' },
  { id: 'env_bench_aether', assetId: 'bench', x: 2.8, z: -47.2, yawRad: 1.5, targetMeters: 1.85, scaleMode: 'FOOTPRINT' },

  // Sunmeadow farming village & pastoral square
  { id: 'env_sign_sunmeadow', assetId: 'sign', x: 65.5, z: 66.2, yawRad: 0.5, targetMeters: 1.85, scaleMode: 'HEIGHT' },
  { id: 'env_gazebo_sunmeadow', assetId: 'gazebo', x: 78.2, z: 77.6, yawRad: 0.15, targetMeters: 4.0, scaleMode: 'FOOTPRINT' },
  { id: 'env_cart_sunmeadow', assetId: 'cart', x: 74.5, z: 68.5, yawRad: -0.7, targetMeters: 2.35, scaleMode: 'FOOTPRINT' },
  { id: 'env_hay_sunmeadow_1', assetId: 'hay', x: 81.8, z: 75.2, yawRad: 0.4, targetMeters: 1.55, scaleMode: 'FOOTPRINT' },
  { id: 'env_hay_sunmeadow_2', assetId: 'hay', x: 73.2, z: 76.2, yawRad: 1.3, targetMeters: 1.45, scaleMode: 'FOOTPRINT' },
  { id: 'env_bench_sunmeadow', assetId: 'bench', x: 75.0, z: 72.4, yawRad: 2.1, targetMeters: 1.85, scaleMode: 'FOOTPRINT' },

  // Coralbay coastal harbor props & cove water lilies
  { id: 'env_sign_coralbay', assetId: 'sign', x: -86.5, z: 76.5, yawRad: -0.65, targetMeters: 1.85, scaleMode: 'HEIGHT' },
  { id: 'env_bench_coralbay', assetId: 'bench', x: -92.2, z: 88.4, yawRad: 0.85, targetMeters: 1.85, scaleMode: 'FOOTPRINT' },
  { id: 'env_barrel_coralbay', assetId: 'barrel', x: -99.8, z: 91.5, yawRad: 0.3, targetMeters: 0.92, scaleMode: 'HEIGHT' },
  { id: 'env_crate_coralbay', assetId: 'crate', x: -100.6, z: 92.1, yawRad: -0.25, targetMeters: 0.86, scaleMode: 'HEIGHT' },
  { id: 'env_logs_coralbay', assetId: 'log_stack', x: -92.4, z: 79.4, yawRad: 0.4, targetMeters: 2.0, scaleMode: 'FOOTPRINT' },
  { id: 'env_lily_coral_1', assetId: 'lily_large', x: -115.5, z: 105.2, yawRad: 0.9, targetMeters: 1.5, scaleMode: 'FOOTPRINT', onWater: true, bobPhase: 0.6 },
  { id: 'env_lily_coral_2', assetId: 'lily_large', x: -118.2, z: 108.5, yawRad: 2.1, targetMeters: 1.35, scaleMode: 'FOOTPRINT', onWater: true, bobPhase: 2.4 },

  // Veridia rainforest expedition markers & ancient columns
  { id: 'env_obelisk_veridia', assetId: 'statue_obelisk', x: -98.5, z: -82.0, yawRad: 0.5, targetMeters: 3.3, scaleMode: 'HEIGHT' },
  { id: 'env_column_veridia', assetId: 'statue_column_damaged', x: -102.8, z: -83.2, yawRad: -0.45, targetMeters: 2.5, scaleMode: 'HEIGHT' },
  { id: 'env_crate_veridia', assetId: 'crate', x: -104.2, z: -89.6, yawRad: 0.4, targetMeters: 0.86, scaleMode: 'HEIGHT' },
  { id: 'env_barrel_veridia', assetId: 'barrel', x: -104.8, z: -88.8, yawRad: 0.1, targetMeters: 0.9, scaleMode: 'HEIGHT' },

  // Frostpeak mountain watchpost logistics & frontier watchtower
  { id: 'env_sign_frostpeak', assetId: 'sign', x: 106.2, z: -82.5, yawRad: -0.5, targetMeters: 1.8, scaleMode: 'HEIGHT' },
  { id: 'env_cart_frostpeak', assetId: 'cart', x: 112.2, z: -93.8, yawRad: 0.45, targetMeters: 2.25, scaleMode: 'FOOTPRINT' },
  { id: 'env_logs_frostpeak', assetId: 'log_stack', x: 120.2, z: -92.4, yawRad: 0.8, targetMeters: 2.0, scaleMode: 'FOOTPRINT' },
  { id: 'env_bench_frostpeak', assetId: 'bench', x: 118.5, z: -89.6, yawRad: 2.3, targetMeters: 1.8, scaleMode: 'FOOTPRINT' },
  { id: 'env_watchtower_frostpeak', assetId: 'watch_tower', x: 127.5, z: -83.5, yawRad: -0.6, targetMeters: 8.2, scaleMode: 'HEIGHT' },

  // Regional expansion hero landmarks enriching existing outer regions
  { id: 'env_windmill_sunmeadow', assetId: 'windmill_tall', x: 91.5, z: 62.5, yawRad: 0.4, targetMeters: 8.6, scaleMode: 'HEIGHT' },
  { id: 'env_port_coralbay', assetId: 'shipping_port', x: -112.0, z: 95.5, yawRad: 0.72, targetMeters: 7.4, scaleMode: 'FOOTPRINT' },
  { id: 'env_temple_aetherion', assetId: 'ancient_temple', x: -14.5, z: -55.0, yawRad: 0.35, targetMeters: 7.0, scaleMode: 'FOOTPRINT' },
  { id: 'env_shrine_veridia', assetId: 'ancient_shrine', x: -108.5, z: -77.5, yawRad: -0.4, targetMeters: 5.4, scaleMode: 'FOOTPRINT' },

  // Frontier Region 9: Hutan Purba Greenheart (-178, 8) & Ancient Sanctuary (-206, -26)
  { id: 'env_sign_greenheart', assetId: 'sign', x: -151.0, z: 10.5, yawRad: -0.35, targetMeters: 1.85, scaleMode: 'HEIGHT' },
  { id: 'env_fortress_greenheart', assetId: 'wooden_fortress', x: -164.5, z: -7.5, yawRad: 0.25, targetMeters: 8.6, scaleMode: 'FOOTPRINT' },
  { id: 'env_monument_greenheart', assetId: 'wooden_monument', x: -184.0, z: 4.0, yawRad: 0.15, targetMeters: 6.2, scaleMode: 'HEIGHT' },
  { id: 'env_logs_greenheart', assetId: 'log_stack', x: -172.0, z: 14.5, yawRad: 0.7, targetMeters: 2.2, scaleMode: 'FOOTPRINT' },
  { id: 'env_stump_greenheart', assetId: 'stump_round', x: -170.2, z: 16.0, yawRad: 1.1, targetMeters: 1.15, scaleMode: 'FOOTPRINT' },
  { id: 'env_cart_greenheart', assetId: 'cart', x: -180.5, z: 15.2, yawRad: -0.5, targetMeters: 2.35, scaleMode: 'FOOTPRINT' },
  { id: 'env_bench_greenheart', assetId: 'bench', x: -181.2, z: 6.8, yawRad: 1.8, targetMeters: 1.85, scaleMode: 'FOOTPRINT' },
  { id: 'env_ruins_arch_greenheart', assetId: 'ruins_archway', x: -206.0, z: -26.0, yawRad: 0.55, targetMeters: 6.4, scaleMode: 'FOOTPRINT' },
  { id: 'env_altar_greenheart', assetId: 'graveyard_altar', x: -202.5, z: -22.5, yawRad: -0.45, targetMeters: 2.3, scaleMode: 'FOOTPRINT' },

  // Frontier Region 10: Dataran Tinggi Silverpeak (176, -12) & Gold Mines
  { id: 'env_sign_silverpeak', assetId: 'sign', x: 151.5, z: -14.2, yawRad: 0.4, targetMeters: 1.85, scaleMode: 'HEIGHT' },
  { id: 'env_gate_silverpeak', assetId: 'castle_gate', x: 158.0, z: -12.0, yawRad: 1.57, targetMeters: 7.2, scaleMode: 'FOOTPRINT' },
  { id: 'env_keep_silverpeak', assetId: 'castle_keep', x: 186.5, z: -16.5, yawRad: -0.25, targetMeters: 10.4, scaleMode: 'FOOTPRINT' },
  { id: 'env_watchtower_silverpeak', assetId: 'watch_tower', x: 170.0, z: -27.5, yawRad: 0.5, targetMeters: 8.4, scaleMode: 'HEIGHT' },
  { id: 'env_crypt_silverpeak', assetId: 'crypt_sanctuary', x: 201.5, z: 4.5, yawRad: -0.85, targetMeters: 5.8, scaleMode: 'FOOTPRINT' },
  { id: 'env_gold_vein_silver_1', assetId: 'gold_ore_vein', x: 192.0, z: -4.0, yawRad: 0.3, targetMeters: 2.25, scaleMode: 'FOOTPRINT' },
  { id: 'env_gold_vein_silver_2', assetId: 'gold_ore_vein', x: 196.5, z: -24.5, yawRad: 1.4, targetMeters: 2.4, scaleMode: 'FOOTPRINT' },
  { id: 'env_gold_vein_silver_3', assetId: 'gold_ore_vein', x: 165.5, z: 3.5, yawRad: -0.8, targetMeters: 2.1, scaleMode: 'FOOTPRINT' },
  { id: 'env_mine_silverpeak', assetId: 'mine_entrance', x: 195.0, z: -10.0, yawRad: -1.35, targetMeters: 4.9, scaleMode: 'FOOTPRINT' },
  { id: 'env_cart_silverpeak', assetId: 'cart', x: 174.5, z: -6.5, yawRad: 0.65, targetMeters: 2.3, scaleMode: 'FOOTPRINT' },

  // Frontier Region 11: Kota Dagang Solhaven (10, 174) & Southern Ancient Amphitheater (52, 202)
  { id: 'env_sign_solhaven', assetId: 'sign', x: 13.5, z: 147.0, yawRad: 0.25, targetMeters: 1.85, scaleMode: 'HEIGHT' },
  { id: 'env_gate_solhaven', assetId: 'castle_gate', x: 10.0, z: 152.5, yawRad: 0.0, targetMeters: 7.4, scaleMode: 'FOOTPRINT' },
  { id: 'env_townhall_solhaven', assetId: 'town_hall', x: -3.5, z: 163.5, yawRad: 0.35, targetMeters: 8.2, scaleMode: 'FOOTPRINT' },
  { id: 'env_bazaar_solhaven', assetId: 'village_market_plaza', x: 24.5, z: 177.5, yawRad: -0.45, targetMeters: 7.6, scaleMode: 'FOOTPRINT' },
  { id: 'env_fountain_solhaven', assetId: 'ancient_fountain', x: 10.0, z: 174.0, yawRad: 0.0, targetMeters: 4.6, scaleMode: 'FOOTPRINT' },
  { id: 'env_bench_solhaven_w', assetId: 'bench', x: 5.8, z: 173.8, yawRad: 1.55, targetMeters: 1.85, scaleMode: 'FOOTPRINT' },
  { id: 'env_bench_solhaven_e', assetId: 'bench', x: 14.2, z: 173.8, yawRad: -1.55, targetMeters: 1.85, scaleMode: 'FOOTPRINT' },
  { id: 'env_cart_solhaven', assetId: 'cart', x: 14.5, z: 164.0, yawRad: 0.8, targetMeters: 2.35, scaleMode: 'FOOTPRINT' },
  { id: 'env_barrel_solhaven', assetId: 'barrel', x: 18.2, z: 178.4, yawRad: 0.2, targetMeters: 0.92, scaleMode: 'HEIGHT' },
  { id: 'env_crate_solhaven', assetId: 'crate', x: 19.1, z: 178.9, yawRad: -0.35, targetMeters: 0.86, scaleMode: 'HEIGHT' },
  { id: 'env_amphitheater_solhaven', assetId: 'ancient_amphitheater', x: 52.0, z: 202.0, yawRad: -0.6, targetMeters: 10.2, scaleMode: 'FOOTPRINT' },
  { id: 'env_statue_solhaven', assetId: 'ruins_statue', x: 44.5, z: 196.5, yawRad: 0.65, targetMeters: 3.8, scaleMode: 'HEIGHT' },
];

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
  {
    id: 'wild_clover',
    name: 'Hamparan Semanggi Rimba',
    file: '/assets/models/expansion/wild_clover.glb',
    sourceFile: 'expansion/wild_clover.glb',
    category: 'GRASS',
    variants: ['Clover_1'],
    biomes: [TerrainBiome.FOREST, TerrainBiome.VALLEY],
    resourceRole: 'Penutup Tanah Instanced',
    targetHeightMeters: 0.36,
    scaleMode: 'FOOTPRINT',
    targetFootprintMeters: 1.25,
    placementNotes: 'Hamparan semanggi hijau subur di Hutan Purba Greenheart & lembah Solhaven.',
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
  // Veridia Ancient Rainforest Temple Courtyard (northwestern rimba around -102, -88)
  {
    id: 'ruin_veridia_vine_gate',
    assetId: 'vine_curtain_ruin',
    x: -85.0,
    z: -80.5,
    yawRad: 0.48,
    scale: 1.15,
    yOffset: -0.05,
    colliders: [
      { lx: -1.65, lz: 0, radius: 0.58 },
      { lx: 1.65, lz: 0, radius: 0.58 },
    ],
  },
  {
    id: 'ruin_veridia_strangler_fig',
    assetId: 'strangler_fig_on_ruin',
    x: -112.5,
    z: -74.5,
    yawRad: -0.75,
    scale: 1.1,
    yOffset: -0.06,
    colliders: [{ lx: 0, lz: 0, radius: 1.5 }],
  },
  {
    id: 'ruin_veridia_floor_1',
    assetId: 'jungle_floor_tile',
    x: -85.8,
    z: -81.4,
    yawRad: 0.48,
    scale: 1.05,
    yOffset: -0.04,
  },
  {
    id: 'ruin_veridia_floor_2',
    assetId: 'jungle_floor_tile',
    x: -102.0,
    z: -88.0,
    yawRad: 0.2,
    scale: 1.15,
    yOffset: -0.04,
  },
  // Greenheart Ancient Forest Sanctuary (-206, -26)
  {
    id: 'ruin_greenheart_strangler_fig',
    assetId: 'strangler_fig_on_ruin',
    x: -209.5,
    z: -21.0,
    yawRad: 0.85,
    scale: 1.05,
    yOffset: -0.06,
    colliders: [{ lx: 0, lz: 0, radius: 1.45 }],
  },
  {
    id: 'ruin_greenheart_floor_1',
    assetId: 'jungle_floor_tile',
    x: -205.0,
    z: -24.8,
    yawRad: 0.55,
    scale: 1.05,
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

// ============================================================================
// PACK F: RIGGED 3D HUMAN CHARACTER MODELS, MODULAR HAIR & 24-CLIP LIBRARY
// ============================================================================

export type CharacterModelAssetId =
  | 'human_male_peasant'
  | 'human_female_peasant'
  | 'human_male_ranger'
  | 'human_female_ranger';

export type CharacterHairAssetId =
  | 'hair_parted'
  | 'hair_buzzed'
  | 'hair_long'
  | 'hair_buns'
  | 'hair_beard';

export type CharacterTextureVariationId =
  | 'peasant_alt'
  | 'ranger_alt'
  | 'skin_male_light'
  | 'skin_female_light';

export type CharacterAnimState =
  | 'IDLE'
  | 'IDLE_GUARD'
  | 'IDLE_TORCH'
  | 'IDLE_LANTERN'
  | 'TALK'
  | 'WALK'
  | 'WALK_CARRY'
  | 'JOG'
  | 'RUN'
  | 'JUMP'
  | 'FALL'
  | 'LAND'
  | 'CROUCH_IDLE'
  | 'CROUCH_WALK'
  | 'GATHER'
  | 'PICKUP'
  | 'WORK_KNEEL'
  | 'CHOP'
  | 'FARM_HARVEST'
  | 'FARM_WATER'
  | 'ATTACK'
  | 'SIT'
  | 'DANCE'
  | 'CONSUME';

export interface CharacterModelAssetEntry {
  id: CharacterModelAssetId;
  name: string;
  file: string;
  gender: 'MALE' | 'FEMALE';
  archetype: 'PEASANT' | 'RANGER';
  jointCount: number;
  targetHeightMeters: number;
  pauldronMeshName?: string;
  hoodMeshName?: string;
  beltMeshNames?: string[];
  bracerMeshName?: string;
}

export interface CharacterHairAssetEntry {
  id: CharacterHairAssetId;
  name: string;
  file: string;
  attachBone: 'Head';
  isFacialHair?: boolean;
}

export const CHARACTER_MODEL_CATALOG: CharacterModelAssetEntry[] = [
  {
    id: 'human_male_peasant',
    name: 'Manusia Pria — Rakyat & Pekerja',
    file: '/assets/models/characters/human_male_peasant.glb',
    gender: 'MALE',
    archetype: 'PEASANT',
    jointCount: 65,
    targetHeightMeters: 1.82,
  },
  {
    id: 'human_female_peasant',
    name: 'Manusia Wanita — Rakyat & Pekerja',
    file: '/assets/models/characters/human_female_peasant.glb',
    gender: 'FEMALE',
    archetype: 'PEASANT',
    jointCount: 65,
    targetHeightMeters: 1.75,
  },
  {
    id: 'human_male_ranger',
    name: 'Manusia Pria — Zirah Ringan & Pengelana',
    file: '/assets/models/characters/human_male_ranger.glb',
    gender: 'MALE',
    archetype: 'RANGER',
    jointCount: 65,
    targetHeightMeters: 1.84,
    pauldronMeshName: 'Male_Ranger_Acc_Pauldron',
    hoodMeshName: 'Male_Ranger_Head_Hood',
    beltMeshNames: ['Male_Ranger_Body_Belt_1', 'Male_Ranger_Body_Belt_2'],
    bracerMeshName: 'Male_Ranger_Arms_Bracer',
  },
  {
    id: 'human_female_ranger',
    name: 'Manusia Wanita — Zirah Ringan & Pengelana',
    file: '/assets/models/characters/human_female_ranger.glb',
    gender: 'FEMALE',
    archetype: 'RANGER',
    jointCount: 65,
    targetHeightMeters: 1.77,
    pauldronMeshName: 'Female_Ranger_Acc_Pauldrons',
    hoodMeshName: 'Female_Ranger_Head_Hood',
    beltMeshNames: ['Female_Ranger_Body_Belt_1', 'Female_Ranger_Body_Belt_2'],
    bracerMeshName: 'Female_Ranger_Arms_Bracer',
  },
];

export const CHARACTER_HAIR_CATALOG: CharacterHairAssetEntry[] = [
  { id: 'hair_parted', name: 'Rambut Belah Rapi', file: '/assets/models/characters/hair_parted.glb', attachBone: 'Head' },
  { id: 'hair_buzzed', name: 'Rambut Cepak Pekerja', file: '/assets/models/characters/hair_buzzed.glb', attachBone: 'Head' },
  { id: 'hair_long', name: 'Rambut Panjang Terurai', file: '/assets/models/characters/hair_long.glb', attachBone: 'Head' },
  { id: 'hair_buns', name: 'Rambut Sanggul Kepang', file: '/assets/models/characters/hair_buns.glb', attachBone: 'Head' },
  { id: 'hair_beard', name: 'Jenggot & Kumis', file: '/assets/models/characters/hair_beard.glb', attachBone: 'Head', isFacialHair: true },
];

export const CHARACTER_ANIMATION_LIBRARY = {
  id: 'human_animations' as const,
  file: '/assets/models/characters/human_animations.glb',
  jointCount: 65,
  clips: [
    'Idle_Loop',
    'Idle_Talking_Loop',
    'Idle_Torch_Loop',
    'Idle_FoldArms_Loop',
    'Idle_Lantern_Loop',
    'Walk_Loop',
    'Walk_Carry_Loop',
    'Jog_Fwd_Loop',
    'Sprint_Loop',
    'Jump_Start',
    'Jump_Loop',
    'Jump_Land',
    'Crouch_Idle_Loop',
    'Crouch_Fwd_Loop',
    'Interact',
    'PickUp_Table',
    'Fixing_Kneeling',
    'TreeChopping_Loop',
    'Farm_Harvest',
    'Farm_Watering',
    'Sword_Attack',
    'Sitting_Idle_Loop',
    'Dance_Loop',
    'Consume',
  ] as const,
};

export const CHARACTER_TEXTURE_VARIATIONS: Record<CharacterTextureVariationId, string> = {
  peasant_alt: '/assets/models/characters/textures/peasant_alt.jpg',
  ranger_alt: '/assets/models/characters/textures/ranger_alt.jpg',
  skin_male_light: '/assets/models/characters/textures/skin_male_light.jpg',
  skin_female_light: '/assets/models/characters/textures/skin_female_light.jpg',
};

export const CHARACTER_ANIMATION_STATE_CLIPS: Record<CharacterAnimState, readonly string[]> = {
  IDLE: ['Idle_Loop'],
  IDLE_GUARD: ['Idle_FoldArms_Loop', 'Idle_Loop'],
  IDLE_TORCH: ['Idle_Torch_Loop', 'Idle_Lantern_Loop', 'Idle_Loop'],
  IDLE_LANTERN: ['Idle_Lantern_Loop', 'Idle_Loop'],
  TALK: ['Idle_Talking_Loop', 'Idle_Loop'],
  WALK: ['Walk_Loop'],
  WALK_CARRY: ['Walk_Carry_Loop', 'Walk_Loop'],
  JOG: ['Jog_Fwd_Loop', 'Walk_Loop'],
  RUN: ['Sprint_Loop', 'Jog_Fwd_Loop'],
  JUMP: ['Jump_Start', 'Jump_Loop'],
  FALL: ['Jump_Loop'],
  LAND: ['Jump_Land', 'Idle_Loop'],
  CROUCH_IDLE: ['Crouch_Idle_Loop', 'Idle_Loop'],
  CROUCH_WALK: ['Crouch_Fwd_Loop', 'Walk_Loop'],
  GATHER: ['Interact', 'PickUp_Table'],
  PICKUP: ['PickUp_Table', 'Interact'],
  WORK_KNEEL: ['Fixing_Kneeling', 'Interact'],
  CHOP: ['TreeChopping_Loop', 'Sword_Attack'],
  FARM_HARVEST: ['Farm_Harvest', 'Interact'],
  FARM_WATER: ['Farm_Watering', 'Interact'],
  ATTACK: ['Sword_Attack', 'TreeChopping_Loop'],
  SIT: ['Sitting_Idle_Loop', 'Idle_Loop'],
  DANCE: ['Dance_Loop', 'Idle_Loop'],
  CONSUME: ['Consume', 'Idle_Loop'],
};

export function getCharacterModelEntry(id: CharacterModelAssetId): CharacterModelAssetEntry {
  return CHARACTER_MODEL_CATALOG.find((c) => c.id === id) ?? CHARACTER_MODEL_CATALOG[0];
}

export function getCharacterHairEntry(id: CharacterHairAssetId): CharacterHairAssetEntry {
  return CHARACTER_HAIR_CATALOG.find((h) => h.id === id) ?? CHARACTER_HAIR_CATALOG[0];
}

