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
import { expandAllRegionsToUrbanStandard } from './cityUrbanGenerator';
import { createRegionalMarketBaseline } from './economyEngine';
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
    { id: 'reg_everdale', name: 'Desa Everdale', centerX: 18, centerZ: 0, specialty: 'Pertanian, Pasar & Pertukangan', prosperity: 52 },
    { id: 'reg_oakhaven', name: 'Pelabuhan Oakhaven', centerX: -44, centerZ: 16, specialty: 'Perkayuan & Perikanan Sungai', prosperity: 46 },
    { id: 'reg_ironcrest', name: 'Pos Tambang Ironcrest', centerX: 58, centerZ: -14, specialty: 'Bijih Besi & Pandai Besi', prosperity: 48 },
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
      prosperity: 50,
    });
  }
  base.push(
    {
      id: 'reg_sunmeadow',
      name: 'Desa Tani Sunmeadow',
      centerX: 78,
      centerZ: 72,
      specialty: 'Lumbung Pangan & Peternakan Lembah',
      prosperity: 50,
    },
    {
      id: 'reg_coralbay',
      name: 'Teluk Nelayan Coralbay',
      centerX: -95,
      centerZ: 88,
      specialty: 'Pelabuhan Pesisir & Perdagangan Teluk',
      prosperity: 48,
    },
    {
      id: 'reg_veridia',
      name: 'Ekspedisi Rimba Veridia',
      centerX: -102,
      centerZ: -88,
      specialty: 'Reruntuhan Kuno & Herbal Rimba',
      prosperity: 44,
    },
    {
      id: 'reg_frostpeak',
      name: 'Benteng Puncak Frostpeak',
      centerX: 116,
      centerZ: -92,
      specialty: 'Pos Pengawas Gunung & Tambang Dalam',
      prosperity: 46,
    },
    {
      id: 'reg_greenheart',
      name: 'Hutan Purba Greenheart',
      centerX: -178,
      centerZ: 8,
      specialty: 'Perkayuan Purba, Herbal & Perburuan Rimba',
      prosperity: 48,
    },
    {
      id: 'reg_silverpeak',
      name: 'Dataran Tinggi Silverpeak',
      centerX: 176,
      centerZ: -12,
      specialty: 'Tambang Emas, Benteng & Tempa Pegunungan',
      prosperity: 50,
    },
    {
      id: 'reg_solhaven',
      name: 'Kota Dagang Solhaven',
      centerX: 10,
      centerZ: 174,
      specialty: 'Pusat Niaga Persimpangan & Karavan Benua',
      prosperity: 54,
    },
    {
      id: 'reg_nordwatch',
      name: 'Kota Benteng Nordwatch',
      centerX: TerrainEngine.NORDWATCH_CITADEL_X,
      centerZ: TerrainEngine.NORDWATCH_CITADEL_Z,
      specialty: 'Benteng Pegunungan Utara, Akademi & Perdagangan Salju',
      prosperity: 56,
    },
    {
      id: 'reg_westport',
      name: 'Kota Pelabuhan Westport',
      centerX: TerrainEngine.WESTPORT_HARBOR_X,
      centerZ: TerrainEngine.WESTPORT_HARBOR_Z,
      specialty: 'Pelabuhan Samudra Barat, Galangan Kapal & Pasar Rempah',
      prosperity: 58,
    },
    {
      id: 'reg_dawnhaven',
      name: 'Kota Lembah Dawnhaven',
      centerX: TerrainEngine.DAWNHAVEN_PLAZA_X,
      centerZ: TerrainEngine.DAWNHAVEN_PLAZA_Z,
      specialty: 'Lumbung Raya Benua, Industri Pangan & Pasar Timur',
      prosperity: 57,
    },
    {
      id: 'reg_emberhold',
      name: 'Kota Tambang Emberhold',
      centerX: TerrainEngine.EMBERHOLD_FORGE_X,
      centerZ: TerrainEngine.EMBERHOLD_FORGE_Z,
      specialty: 'Pusat Industri Baja, Tambang Dalam & Pabrik Logam',
      prosperity: 55,
    }
  );
  return base.map((reg) => ({
    ...reg,
    market: createRegionalMarketBaseline(reg),
  }));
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
    // === 1. DESA EVERDALE (Central Valley Capital & Trade Hub) ===
    bld('bld_well', BuildingType.WELL, 'Sumur Tengah Everdale', 18, 0, 'reg_everdale', false, ['Ember Kayu', 'Katrol Batu']),
    bld('bld_house_1', BuildingType.STARTER_HOUSE, 'Rumah Warga #1 (Keluarga Ardi)', 12, -6, 'reg_everdale', true, ['Tempat Tidur', 'Perapian']),
    bld('bld_house_2', BuildingType.STARTER_HOUSE, 'Rumah Warga #2 (Keluarga Sari)', 24, -6, 'reg_everdale', false, ['Tempat Tidur', 'Meja Makan']),
    bld('bld_house_3', BuildingType.STARTER_HOUSE, 'Rumah Warga #3 (Wisma Pengrajin)', 25, 6, 'reg_everdale', false, ['Tempat Tidur', 'Rak Kayu']),
    bld('bld_farm_1', BuildingType.FARM, 'Ladang Gandum Barat', 11, 7, 'reg_everdale', false, ['Gudang Alat Tani']),
    bld('bld_market_1', BuildingType.MARKET, 'Pasar Everdale', 18, -10, 'reg_everdale', false, ['Kios Pangan', 'Kios Material']),
    bld('bld_quarry_1', BuildingType.QUARRY, 'Tambang Batu Timur', 34, -3, 'reg_everdale', false, ['Katrol Tambang', 'Kereta Batu']),
    bld('bld_ever_inn', BuildingType.INN, 'Penginapan Lembah Everdale', 10, -15, 'reg_everdale', false, ['Meja Jamuan', 'Perapian Hangat', 'Kamar Pengelana']),
    bld('bld_ever_workshop', BuildingType.WORKSHOP, 'Bengkel Pertukangan Everdale', 18, 18, 'reg_everdale', false, ['Meja Pertukangan', 'Rak Perkakas']),
    bld('bld_ever_granary', BuildingType.GRANARY, 'Lumbung Kincir Everdale', 3, 13, 'reg_everdale', false, ['Silo Gandum', 'Timbangan Hasil Bumi']),
    bld('bld_ever_clinic', BuildingType.CLINIC, 'Balai Pengobatan Herbal Everdale', 3, -11, 'reg_everdale', false, ['Meja Apotek Herbal', 'Ranjang Perawatan']),
    bld('bld_ever_lantern_1', BuildingType.LANTERN_POST, 'Lentera Alun-Alun Barat', 15, -3, 'reg_everdale', false, ['Lentera Minyak']),
    bld('bld_ever_lantern_2', BuildingType.LANTERN_POST, 'Lentera Alun-Alun Timur', 22, 0.5, 'reg_everdale', false, ['Lentera Minyak']),

    // === 2. PELABUHAN OAKHAVEN (Western River Port & Timber Settlement) ===
    bld('bld_oak_dock', BuildingType.DOCK, 'Dermaga Sungai Oakhaven', -34, 14, 'reg_oakhaven', false, ['Perahu Kayu', 'Peti Ikan']),
    bld('bld_oak_house', BuildingType.STARTER_HOUSE, 'Rumah Sungai Oakhaven', -44, 16, 'reg_oakhaven', false, ['Tempat Tidur', 'Jaring Ikan']),
    bld('bld_oak_shed', BuildingType.STORAGE_SHED, 'Gudang Kayu Oakhaven', -48, 22, 'reg_oakhaven', false, ['Tumpukan Papan']),
    bld('bld_oak_market', BuildingType.MARKET, 'Pasar Ikan & Kayu Oakhaven', -41, 7, 'reg_oakhaven', false, ['Kios Ikan Segar', 'Papan Dagang']),
    bld('bld_oak_workshop', BuildingType.WORKSHOP, 'Penggergajian Kayu Oakhaven', -53, 12, 'reg_oakhaven', false, ['Gergaji Balok', 'Rak Kayu']),
    bld('bld_oak_house_2', BuildingType.STARTER_HOUSE, 'Rumah Nelayan Oakhaven', -51, 3, 'reg_oakhaven', false, ['Tempat Tidur', 'Dayung Sungai']),
    bld('bld_oak_guard', BuildingType.GUARDHOUSE, 'Pos Jaga Dermaga Oakhaven', -37, 23, 'reg_oakhaven', false, ['Menara Pengawas', 'Lentera Sungai']),
    bld('bld_oak_lantern', BuildingType.LANTERN_POST, 'Lentera Dermaga Oakhaven', -39, 13, 'reg_oakhaven', false, ['Lentera Minyak']),

    // === 3. POS TAMBANG IRONCREST (Eastern Mountain Mining & Forge Outpost) ===
    bld('bld_iron_forge', BuildingType.FORGE, 'Pande Besi Ironcrest', 58, -14, 'reg_ironcrest', false, ['Tungku Besi', 'Paron Baja']),
    bld('bld_iron_house', BuildingType.STARTER_HOUSE, 'Barak Penambang Ironcrest', 54, -21, 'reg_ironcrest', false, ['Tempat Tidur', 'Lentera Tambang']),
    bld('bld_iron_shed', BuildingType.STORAGE_SHED, 'Gudang Bijih Ironcrest', 65, -21, 'reg_ironcrest', false, ['Peti Bijih Besi', 'Rak Logistik']),
    bld('bld_iron_quarry', BuildingType.QUARRY, 'Tambang Terbuka Ironcrest', 49, -10, 'reg_ironcrest', false, ['Katrol Tambang', 'Beliung Baja']),
    bld('bld_iron_guard', BuildingType.GUARDHOUSE, 'Pos Pengawal Ironcrest', 59, -4, 'reg_ironcrest', false, ['Menara Batu', 'Rak Senjata']),
    bld('bld_iron_house_2', BuildingType.STARTER_HOUSE, 'Wisma Pandai Besi Ironcrest', 48, -27, 'reg_ironcrest', false, ['Tempat Tidur', 'Perapian Batu']),
    bld('bld_iron_lantern', BuildingType.LANTERN_POST, 'Lentera Tambang Ironcrest', 56, -18, 'reg_ironcrest', false, ['Lentera Tambang']),

    // === 5. DESA TANI SUNMEADOW (Southeastern Agricultural & Ranching Valley) ===
    bld('bld_sun_well', BuildingType.WELL, 'Sumur Alun-Alun Sunmeadow', 78, 72, 'reg_sunmeadow', false, ['Ember Kayu', 'Katrol Air']),
    bld('bld_sun_granary', BuildingType.GRANARY, 'Kincir Lumbung Raya Sunmeadow', 69, 68, 'reg_sunmeadow', false, ['Silo Gandum', 'Karung Tepung']),
    bld('bld_sun_farm_1', BuildingType.FARM, 'Ladang Emas Sunmeadow Timur', 87, 77, 'reg_sunmeadow', false, ['Gubuk Panen']),
    bld('bld_sun_farm_2', BuildingType.FARM, 'Ladang Gandum Sunmeadow Selatan', 74, 86, 'reg_sunmeadow', false, ['Peralatan Bajak']),
    bld('bld_sun_market', BuildingType.MARKET, 'Pasar Panen Sunmeadow', 85, 65, 'reg_sunmeadow', false, ['Kios Gandum', 'Kios Ternak']),
    bld('bld_sun_house_1', BuildingType.STARTER_HOUSE, 'Rumah Petani Utama Sunmeadow', 68, 76, 'reg_sunmeadow', false, ['Tempat Tidur', 'Meja Makan']),
    bld('bld_sun_house_2', BuildingType.STARTER_HOUSE, 'Rumah Peternak Lembah', 93, 69, 'reg_sunmeadow', false, ['Tempat Tidur', 'Lentera Kandang']),
    bld('bld_sun_shed', BuildingType.STORAGE_SHED, 'Gudang Hasil Bumi Sunmeadow', 77, 62, 'reg_sunmeadow', false, ['Peti Panen', 'Jerami']),
    bld('bld_sun_guard', BuildingType.GUARDHOUSE, 'Pos Jaga Lembah Sunmeadow', 64, 61, 'reg_sunmeadow', false, ['Menara Pengawas', 'Rak Tombak']),
    bld('bld_sun_lantern', BuildingType.LANTERN_POST, 'Lentera Alun-Alun Sunmeadow', 79, 68, 'reg_sunmeadow', false, ['Lentera Minyak']),

    // === 6. TELUK NELAYAN CORALBAY (Southwestern Coastal Harbor & Spice Port) ===
    bld('bld_coral_well', BuildingType.WELL, 'Sumur Pesisir Coralbay', -95, 88, 'reg_coralbay', false, ['Ember Kayu']),
    bld('bld_coral_dock', BuildingType.DOCK, 'Dermaga Teluk Coralbay', -105, 97, 'reg_coralbay', false, ['Perahu Pesisir', 'Jaring Ikan']),
    bld('bld_coral_market', BuildingType.MARKET, 'Pasar Rempah Coralbay', -91, 94, 'reg_coralbay', false, ['Kios Rempah', 'Kios Hasil Laut']),
    bld('bld_coral_inn', BuildingType.INN, 'Penginapan Angin Laut', -87, 83, 'reg_coralbay', false, ['Meja Jamuan', 'Kamar Pelaut']),
    bld('bld_coral_workshop', BuildingType.WORKSHOP, 'Galangan Perahu Coralbay', -98, 79, 'reg_coralbay', false, ['Meja Perahu', 'Kayu Pesisir']),
    bld('bld_coral_house_1', BuildingType.STARTER_HOUSE, 'Rumah Nelayan Teluk', -102, 85, 'reg_coralbay', false, ['Tempat Tidur', 'Jaring']),
    bld('bld_coral_house_2', BuildingType.STARTER_HOUSE, 'Pondok Pedagang Pesisir', -84, 93, 'reg_coralbay', false, ['Tempat Tidur', 'Peti Rempah']),
    bld('bld_coral_shed', BuildingType.STORAGE_SHED, 'Gudang Pelabuhan Coralbay', -97, 96, 'reg_coralbay', false, ['Tong Garam', 'Peti Niaga']),
    bld('bld_coral_guard', BuildingType.GUARDHOUSE, 'Pos Mercusuar Coralbay', -110, 90, 'reg_coralbay', false, ['Menara Teluk', 'Lentera Pantai']),
    bld('bld_coral_lantern', BuildingType.LANTERN_POST, 'Lentera Teluk Coralbay', -95, 92, 'reg_coralbay', false, ['Lentera Pantai']),

    // === 7. EKSPEDISI RIMBA VERIDIA (Northwestern Rainforest & Ancient Ruins Outpost) ===
    bld('bld_veridia_fire', BuildingType.CAMPFIRE, 'Api Unggun Ekspedisi Veridia', -102, -88, 'reg_veridia', false, ['Kayu Bakar Rimba']),
    bld('bld_veridia_clinic', BuildingType.CLINIC, 'Pos Herbal & Peneliti Veridia', -94, -84, 'reg_veridia', false, ['Meja Botani', 'Kuali Ramuan']),
    bld('bld_veridia_shed', BuildingType.STORAGE_SHED, 'Gudang Artefak Rimba', -107, -81, 'reg_veridia', false, ['Peti Artefak', 'Catatan Ekspedisi']),
    bld('bld_veridia_house', BuildingType.STARTER_HOUSE, 'Pondokan Penjelajah Veridia', -97, -96, 'reg_veridia', false, ['Tempat Tidur', 'Peta Reruntuhan']),
    bld('bld_veridia_guard', BuildingType.GUARDHOUSE, 'Pos Penjaga Rimba Veridia', -89, -92, 'reg_veridia', false, ['Menara Pengintai', 'Rak Senjata']),
    bld('bld_veridia_lantern', BuildingType.LANTERN_POST, 'Lentera Perkemahan Veridia', -99, -86, 'reg_veridia', false, ['Lentera Rimba']),

    // === 8. BENTENG PUNCAK FROSTPEAK (Northeastern Alpine Watchpost & Deep Mine) ===
    bld('bld_frost_fire', BuildingType.CAMPFIRE, 'Api Unggun Pengawal Frostpeak', 116, -92, 'reg_frostpeak', false, ['Tungku Hangat']),
    bld('bld_frost_guard', BuildingType.GUARDHOUSE, 'Benteng Pengawas Frostpeak', 116, -83, 'reg_frostpeak', false, ['Menara Puncak', 'Rak Perisai']),
    bld('bld_frost_forge', BuildingType.FORGE, 'Tungku Baja Puncak Frostpeak', 107, -90, 'reg_frostpeak', false, ['Tungku Baja', 'Paron Gunung']),
    bld('bld_frost_quarry', BuildingType.QUARRY, 'Tambang Mineral Frostpeak', 125, -90, 'reg_frostpeak', false, ['Katrol Batu', 'Kereta Mineral']),
    bld('bld_frost_house', BuildingType.STARTER_HOUSE, 'Barak Pengawal Frostpeak', 111, -100, 'reg_frostpeak', false, ['Tempat Tidur', 'Perapian']),
    bld('bld_frost_shed', BuildingType.STORAGE_SHED, 'Gudang Logistik Frostpeak', 122, -99, 'reg_frostpeak', false, ['Peti Perbekalan', 'Kayu Bakar']),
    bld('bld_frost_lantern', BuildingType.LANTERN_POST, 'Lentera Puncak Frostpeak', 116, -88, 'reg_frostpeak', false, ['Lentera Suar']),

    // === 9. HUTAN PURBA GREENHEART (Western Deep Forest Timber & Herbal Settlement) ===
    bld('bld_green_fire', BuildingType.CAMPFIRE, 'Api Unggun Perkemahan Greenheart', -178, 8, 'reg_greenheart', false, ['Kayu Rimba Purba']),
    bld('bld_green_workshop', BuildingType.WORKSHOP, 'Bengkel Kayu Purba Greenheart', -169, 6, 'reg_greenheart', false, ['Gergaji Rimba', 'Meja Ukir']),
    bld('bld_green_house_1', BuildingType.STARTER_HOUSE, 'Pondok Penebang Greenheart', -188, 14, 'reg_greenheart', false, ['Tempat Tidur', 'Rak Busur']),
    bld('bld_green_house_2', BuildingType.STARTER_HOUSE, 'Wisma Rimba Greenheart', -176, 20, 'reg_greenheart', false, ['Tempat Tidur', 'Tungku Kayu']),
    bld('bld_green_shed', BuildingType.STORAGE_SHED, 'Gudang Kayu & Kulit Greenheart', -165, 18, 'reg_greenheart', false, ['Tumpukan Balok', 'Peti Damar']),
    bld('bld_green_clinic', BuildingType.CLINIC, 'Balai Herbal Rimba Greenheart', -190, -5, 'reg_greenheart', false, ['Kuali Herbal', 'Rak Daun Obat']),
    bld('bld_green_guard', BuildingType.GUARDHOUSE, 'Pos Pengintai Gerbang Greenheart', -158, 9, 'reg_greenheart', false, ['Menara Kayu', 'Rak Tombak']),
    bld('bld_green_lantern', BuildingType.LANTERN_POST, 'Lentera Hutan Greenheart', -175, 12, 'reg_greenheart', false, ['Lentera Rimba']),

    // === 10. DATARAN TINGGI SILVERPEAK (Eastern Alpine Fortress & Gold Mining Town) ===
    bld('bld_silver_fire', BuildingType.CAMPFIRE, 'Api Unggun Alun-Alun Silverpeak', 176, -12, 'reg_silverpeak', false, ['Tungku Batu']),
    bld('bld_silver_forge', BuildingType.FORGE, 'Pande Emas & Baja Silverpeak', 166, -18, 'reg_silverpeak', false, ['Tungku Pelebur', 'Paron Perak']),
    bld('bld_silver_quarry', BuildingType.QUARRY, 'Tambang Urat Emas Silverpeak', 186, -2, 'reg_silverpeak', false, ['Katrol Emas', 'Gerobak Bijih']),
    bld('bld_silver_guard', BuildingType.GUARDHOUSE, 'Barak Ksatria Silverpeak', 164, -4, 'reg_silverpeak', false, ['Menara Benteng', 'Rak Tombak']),
    bld('bld_silver_house_1', BuildingType.STARTER_HOUSE, 'Rumah Pandai Besi Silverpeak', 174, -24, 'reg_silverpeak', false, ['Tempat Tidur', 'Perapian Batu']),
    bld('bld_silver_house_2', BuildingType.STARTER_HOUSE, 'Wisma Penambang Silverpeak', 184, -26, 'reg_silverpeak', false, ['Tempat Tidur', 'Lentera Tambang']),
    bld('bld_silver_shed', BuildingType.STORAGE_SHED, 'Gudang Logam Mulia Silverpeak', 175, -1, 'reg_silverpeak', false, ['Peti Emas', 'Batangan Besi']),
    bld('bld_silver_lantern', BuildingType.LANTERN_POST, 'Lentera Benteng Silverpeak', 172, -10, 'reg_silverpeak', false, ['Lentera Suar']),

    // === 11. KOTA DAGANG SOLHAVEN (Southern Crossroads Trading Hub) ===
    bld('bld_sol_well', BuildingType.WELL, 'Sumur Selatan Solhaven', 10, 182, 'reg_solhaven', false, ['Ember Kayu', 'Katrol Batu']),
    bld('bld_sol_market', BuildingType.MARKET, 'Pasar Agung Solhaven', 18, 169, 'reg_solhaven', false, ['Kios Rempah', 'Kios Karavan']),
    bld('bld_sol_inn', BuildingType.INN, 'Penginapan Bintang Selatan', -3, 176, 'reg_solhaven', false, ['Meja Jamuan', 'Kamar Karavan']),
    bld('bld_sol_granary', BuildingType.GRANARY, 'Lumbung Persimpangan Solhaven', 24, 160, 'reg_solhaven', false, ['Silo Gandum', 'Karung Pangan']),
    bld('bld_sol_workshop', BuildingType.WORKSHOP, 'Bengkel Kereta Karavan Solhaven', 0, 190, 'reg_solhaven', false, ['Roda Gerobak', 'Meja Kayu']),
    bld('bld_sol_house_1', BuildingType.STARTER_HOUSE, 'Rumah Saudagar Solhaven Timur', 22, 188, 'reg_solhaven', false, ['Tempat Tidur', 'Meja Niaga']),
    bld('bld_sol_house_2', BuildingType.STARTER_HOUSE, 'Rumah Perajin Solhaven Barat', -14, 179, 'reg_solhaven', false, ['Tempat Tidur', 'Rak Kain']),
    bld('bld_sol_house_3', BuildingType.STARTER_HOUSE, 'Rumah Petani Solhaven Selatan', 11, 195, 'reg_solhaven', false, ['Tempat Tidur', 'Meja Makan']),
    bld('bld_sol_guard', BuildingType.GUARDHOUSE, 'Pos Gerbang Utara Solhaven', 2, 157, 'reg_solhaven', false, ['Menara Gerbang', 'Rak Tombak']),
    bld('bld_sol_shed', BuildingType.STORAGE_SHED, 'Gudang Karavan Solhaven', -12, 191, 'reg_solhaven', false, ['Peti Niaga', 'Tong Minyak']),
    bld('bld_sol_lantern_1', BuildingType.LANTERN_POST, 'Lentera Gerbang Solhaven', 6, 169, 'reg_solhaven', false, ['Lentera Minyak']),
    bld('bld_sol_lantern_2', BuildingType.LANTERN_POST, 'Lentera Alun-Alun Solhaven', 15, 180, 'reg_solhaven', false, ['Lentera Minyak']),

    // === 12. KOTA BENTENG NORDWATCH (Northern Alpine Citadel Metropolis) ===
    bld('bld_nord_hall', BuildingType.TOWN_HALL, 'Balai Agung Nordwatch', -10, -370, 'reg_nordwatch', false, ['Meja Dewan Utara', 'Peta Pegunungan']),
    bld('bld_nord_temple', BuildingType.TEMPLE, 'Kuil Cahaya Utara Nordwatch', 10, -370, 'reg_nordwatch', false, ['Altar Batu', 'Lentera Abadi']),
    bld('bld_nord_school', BuildingType.SCHOOL, 'Akademi Tinggi Nordwatch', -10, -350, 'reg_nordwatch', false, ['Rak Pustaka', 'Meja Belajar']),
    bld('bld_nord_house_1', BuildingType.TOWNHOUSE, 'Kediaman Panglima Nordwatch', 10, -350, 'reg_nordwatch', false, ['Tempat Tidur', 'Perapian']),
    bld('bld_nord_market', BuildingType.MARKET, 'Pasar Salju Nordwatch', -18, -368, 'reg_nordwatch', false, ['Kios Mantel', 'Kios Logam']),

    // === 13. KOTA PELABUHAN WESTPORT (Far-Western Coastal Metropolis) ===
    bld('bld_west_hall', BuildingType.TOWN_HALL, 'Balai Pelabuhan Westport', -375, 185, 'reg_westport', false, ['Meja Syahbandar', 'Peta Laut']),
    bld('bld_west_market', BuildingType.MARKET, 'Pasar Samudra Westport', -355, 185, 'reg_westport', false, ['Kios Rempah', 'Kios Hasil Laut']),
    bld('bld_west_inn', BuildingType.INN, 'Penginapan Mercusuar Westport', -375, 205, 'reg_westport', false, ['Meja Jamuan', 'Kamar Pelaut']),
    bld('bld_west_house_1', BuildingType.TOWNHOUSE, 'Rumah Saudagar Westport', -355, 205, 'reg_westport', false, ['Tempat Tidur', 'Peti Niaga']),
    bld('bld_west_warehouse', BuildingType.WAREHOUSE, 'Gudang Ekspor Westport', -385, 205, 'reg_westport', false, ['Peti Rempah', 'Tong Garam']),

    // === 14. KOTA LEMBAH DAWNHAVEN (Far-Southeastern Heartland Metropolis) ===
    bld('bld_dawn_hall', BuildingType.TOWN_HALL, 'Balai Lembah Dawnhaven', 345, 210, 'reg_dawnhaven', false, ['Meja Dewan', 'Peta Panen']),
    bld('bld_dawn_market', BuildingType.MARKET, 'Pasar Raya Dawnhaven', 365, 210, 'reg_dawnhaven', false, ['Kios Pangan', 'Kios Tekstil']),
    bld('bld_dawn_mill', BuildingType.MILL, 'Pabrik Tepung Agung Dawnhaven', 345, 230, 'reg_dawnhaven', false, ['Batu Giling', 'Karung Gandum']),
    bld('bld_dawn_house_1', BuildingType.TOWNHOUSE, 'Rumah Juragan Dawnhaven', 365, 230, 'reg_dawnhaven', false, ['Tempat Tidur', 'Meja Makan']),
    bld('bld_dawn_school', BuildingType.SCHOOL, 'Sekolah Agraria Dawnhaven', 375, 210, 'reg_dawnhaven', false, ['Papan Tulis', 'Rak Buku']),

    // === 15. KOTA TAMBANG EMBERHOLD (Far-Northeastern Industrial Highland Metropolis) ===
    bld('bld_ember_hall', BuildingType.TOWN_HALL, 'Balai Industri Emberhold', 360, -260, 'reg_emberhold', false, ['Meja Insinyur', 'Peta Tambang']),
    bld('bld_ember_forge', BuildingType.FORGE, 'Tungku Agung Emberhold', 380, -260, 'reg_emberhold', false, ['Tungku Baja', 'Paron Besar']),
    bld('bld_ember_mill', BuildingType.MILL, 'Pabrik Peleburan Emberhold', 360, -240, 'reg_emberhold', false, ['Mesin Tempa', 'Batangan Besi']),
    bld('bld_ember_house_1', BuildingType.TOWNHOUSE, 'Wisma Insinyur Emberhold', 380, -240, 'reg_emberhold', false, ['Tempat Tidur', 'Meja Kerja']),
    bld('bld_ember_warehouse', BuildingType.WAREHOUSE, 'Gudang Baja Emberhold', 390, -240, 'reg_emberhold', false, ['Peti Logam', 'Kereta Tambang']),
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
      // === 4. BENTENG AETHERION (Northern Highland Crystal Citadel) ===
      bld('bld_aether_spire', BuildingType.AETHER_SPIRE, 'Menara Kristal Aetherion', -2, -48, 'reg_aetherion', false, [
        'Inti Kristal',
        'Meja Astronomi',
      ]),
      bld('bld_aether_clinic', BuildingType.CLINIC, 'Balai Penyembuh Aether', 7, -46, 'reg_aetherion', false, [
        'Apotek Aether',
        'Ranjang Perawatan',
      ]),
      bld('bld_aether_house', BuildingType.STARTER_HOUSE, 'Wisma Cendekiawan Aetherion', -11, -46, 'reg_aetherion', false, [
        'Pustaka Rune',
        'Tempat Tidur',
      ]),
      bld('bld_aether_guard', BuildingType.GUARDHOUSE, 'Menara Pengawal Aetherion', -2, -38, 'reg_aetherion', false, [
        'Menara Pengawas',
        'Lentera Kristal',
      ]),
      bld('bld_aether_lantern', BuildingType.LANTERN_POST, 'Lentera Kristal Aetherion', 2, -43, 'reg_aetherion', false, [
        'Lentera Kristal',
      ]),
      bld('bld_veridia_spire', BuildingType.AETHER_SPIRE, 'Menara Kuno Rimba Veridia', -106, -96, 'reg_veridia', false, [
        'Prasasti Rimba',
        'Kristal Kuno',
      ])
    );
  }
  return list;
}

function createInitialRoads(buildings: Building[], config: WorldConfig): RoadSegment[] {
  const well = buildings.find((b) => b.id === 'bld_well')!;
  const roads: RoadSegment[] = buildings
    .filter((b) => b.regionId === 'reg_everdale' && b.id !== 'bld_well' && b.type !== BuildingType.LANTERN_POST)
    .map((b, idx) => ({
      id: `road_init_${idx}`,
      x1: well.x,
      z1: well.z,
      x2: b.x,
      z2: b.z,
      width: 1.7,
      isBridge: false,
    }));

  // Core continental trunk roads & main western river bridge
  roads.push({ id: 'road_spawn_bridge', x1: -10, z1: 0, x2: well.x, z2: well.z, width: 2.1, isBridge: false });
  roads.push({ id: 'road_west_bridge', x1: -28, z1: 0, x2: -10, z2: 0, width: 2.6, isBridge: true });
  roads.push({ id: 'road_to_oakhaven', x1: -28, z1: 0, x2: -44, z2: 16, width: 1.9, isBridge: false });
  roads.push({ id: 'road_to_ironcrest', x1: 34, z1: -3, x2: 58, z2: -14, width: 1.9, isBridge: false });

  // Oakhaven local port lanes
  roads.push({ id: 'road_oak_dock_lane', x1: -44, z1: 16, x2: -34, z2: 14, width: 1.6, isBridge: false });
  roads.push({ id: 'road_oak_market_lane', x1: -44, z1: 16, x2: -41, z2: 7, width: 1.6, isBridge: false });

  // Ironcrest local mining lanes
  roads.push({ id: 'road_iron_quarry_lane', x1: 58, z1: -14, x2: 49, z2: -10, width: 1.6, isBridge: false });
  roads.push({ id: 'road_iron_barrack_lane', x1: 58, z1: -14, x2: 54, z2: -21, width: 1.6, isBridge: false });

  // Everdale -> Sunmeadow Southeastern Valley Highway + Eastern Creek Bridge
  roads.push({ id: 'road_south_valley_1', x1: 18, z1: 18, x2: 33, z2: 38, width: 1.9, isBridge: false });
  roads.push({ id: 'road_south_valley_2', x1: 33, z1: 38, x2: 43, z2: 58, width: 1.9, isBridge: false });
  roads.push({ id: 'road_east_creek_bridge', x1: 43, z1: 58, x2: 58, z2: 62, width: 2.5, isBridge: true });
  roads.push({ id: 'road_to_sunmeadow', x1: 58, z1: 62, x2: 78, z2: 72, width: 1.9, isBridge: false });
  roads.push({ id: 'road_sunmeadow_market', x1: 78, z1: 72, x2: 85, z2: 65, width: 1.6, isBridge: false });
  roads.push({ id: 'road_sunmeadow_granary', x1: 78, z1: 72, x2: 69, z2: 68, width: 1.6, isBridge: false });
  roads.push({ id: 'road_sunmeadow_farm', x1: 78, z1: 72, x2: 87, z2: 77, width: 1.5, isBridge: false });

  // Oakhaven -> Coralbay Southwestern Coastal Trade Road
  roads.push({ id: 'road_coral_highway_1', x1: -44, z1: 16, x2: -64, z2: 52, width: 1.9, isBridge: false });
  roads.push({ id: 'road_coral_highway_2', x1: -64, z1: 52, x2: -95, z2: 88, width: 1.9, isBridge: false });
  roads.push({ id: 'road_coral_dock_lane', x1: -95, z1: 88, x2: -105, z2: 97, width: 1.6, isBridge: false });
  roads.push({ id: 'road_coral_inn_lane', x1: -95, z1: 88, x2: -87, z2: 83, width: 1.5, isBridge: false });

  // Northern River Bridge & Oakhaven/Aetherion -> Veridia Rainforest Trail
  roads.push({ id: 'road_oakhaven_north_1', x1: -44, z1: 16, x2: -42, z2: -24, width: 1.8, isBridge: false });
  roads.push({ id: 'road_oakhaven_north_2', x1: -42, z1: -24, x2: -32, z2: -60, width: 1.8, isBridge: false });
  roads.push({ id: 'road_north_river_bridge', x1: -32, z1: -60, x2: -10, z2: -60, width: 2.5, isBridge: true });
  roads.push({ id: 'road_to_veridia_1', x1: -32, z1: -60, x2: -68, z2: -74, width: 1.8, isBridge: false });
  roads.push({ id: 'road_to_veridia_2', x1: -68, z1: -74, x2: -102, z2: -88, width: 1.8, isBridge: false });
  roads.push({ id: 'road_veridia_clinic_lane', x1: -102, z1: -88, x2: -94, z2: -84, width: 1.5, isBridge: false });

  // Ironcrest -> Frostpeak Northeastern Alpine Pass Road
  roads.push({ id: 'road_frostpeak_pass_1', x1: 58, z1: -14, x2: 86, z2: -54, width: 1.9, isBridge: false });
  roads.push({ id: 'road_frostpeak_pass_2', x1: 86, z1: -54, x2: 116, z2: -92, width: 1.9, isBridge: false });
  roads.push({ id: 'road_frost_guard_lane', x1: 116, z1: -92, x2: 116, z2: -83, width: 1.6, isBridge: false });
  roads.push({ id: 'road_frost_forge_lane', x1: 116, z1: -92, x2: 107, z2: -90, width: 1.5, isBridge: false });

  // Oakhaven -> Greenheart Western Deep Forest Highway + Woodland Creek Bridge
  roads.push({ id: 'road_to_greenheart_1', x1: -44, z1: 16, x2: -84, z2: 14, width: 1.9, isBridge: false });
  roads.push({ id: 'road_to_greenheart_2', x1: -84, z1: 14, x2: -124, z2: 12, width: 1.9, isBridge: false });
  roads.push({ id: 'road_greenheart_bridge', x1: -124, z1: 12, x2: -146, z2: 12, width: 2.6, isBridge: true });
  roads.push({ id: 'road_to_greenheart_3', x1: -146, z1: 12, x2: -178, z2: 8, width: 1.9, isBridge: false });
  roads.push({ id: 'road_green_workshop_lane', x1: -178, z1: 8, x2: -169, z2: 6, width: 1.5, isBridge: false });
  roads.push({ id: 'road_green_house_lane', x1: -178, z1: 8, x2: -188, z2: 14, width: 1.5, isBridge: false });

  // Ironcrest -> Silverpeak Eastern Highland Highway + Silverpeak <-> Frostpeak Ridge Pass
  roads.push({ id: 'road_to_silverpeak_1', x1: 58, z1: -14, x2: 102, z2: -14, width: 1.9, isBridge: false });
  roads.push({ id: 'road_to_silverpeak_2', x1: 102, z1: -14, x2: 142, z2: -12, width: 1.9, isBridge: false });
  roads.push({ id: 'road_to_silverpeak_3', x1: 142, z1: -12, x2: 176, z2: -12, width: 1.9, isBridge: false });
  roads.push({ id: 'road_silver_frost_1', x1: 176, z1: -12, x2: 150, z2: -52, width: 1.85, isBridge: false });
  roads.push({ id: 'road_silver_frost_2', x1: 150, z1: -52, x2: 116, z2: -92, width: 1.85, isBridge: false });
  roads.push({ id: 'road_silver_forge_lane', x1: 176, z1: -12, x2: 166, z2: -18, width: 1.6, isBridge: false });
  roads.push({ id: 'road_silver_quarry_lane', x1: 176, z1: -12, x2: 186, z2: -2, width: 1.6, isBridge: false });

  // Everdale -> Solhaven Southern Trade Highway + Solhaven <-> Sunmeadow & Coralbay Bridges
  roads.push({ id: 'road_to_solhaven_1', x1: 18, z1: 18, x2: 28, z2: 52, width: 2.0, isBridge: false });
  roads.push({ id: 'road_to_solhaven_2', x1: 28, z1: 52, x2: 22, z2: 98, width: 2.0, isBridge: false });
  roads.push({ id: 'road_to_solhaven_3', x1: 22, z1: 98, x2: 14, z2: 140, width: 2.0, isBridge: false });
  roads.push({ id: 'road_to_solhaven_4', x1: 14, z1: 140, x2: 10, z2: 174, width: 2.0, isBridge: false });
  roads.push({ id: 'road_solhaven_east_1', x1: 10, z1: 174, x2: 38, z2: 130, width: 1.9, isBridge: false });
  roads.push({ id: 'road_solhaven_east_bridge', x1: 38, z1: 130, x2: 62, z2: 130, width: 2.5, isBridge: true });
  roads.push({ id: 'road_solhaven_east_2', x1: 62, z1: 130, x2: 78, z2: 72, width: 1.9, isBridge: false });
  roads.push({ id: 'road_solhaven_west_1', x1: 10, z1: 174, x2: -2, z2: 146, width: 1.9, isBridge: false });
  roads.push({ id: 'road_solhaven_west_bridge', x1: -2, z1: 146, x2: -30, z2: 146, width: 2.6, isBridge: true });
  roads.push({ id: 'road_solhaven_west_2', x1: -30, z1: 146, x2: -64, z2: 120, width: 1.9, isBridge: false });
  roads.push({ id: 'road_solhaven_west_3', x1: -64, z1: 120, x2: -95, z2: 88, width: 1.9, isBridge: false });
  roads.push({ id: 'road_sol_market_lane', x1: 10, z1: 174, x2: 18, z2: 169, width: 1.6, isBridge: false });
  roads.push({ id: 'road_sol_inn_lane', x1: 10, z1: 174, x2: -3, z2: 176, width: 1.6, isBridge: false });
  roads.push({ id: 'road_sol_well_lane', x1: 10, z1: 174, x2: 10, z2: 182, width: 1.6, isBridge: false });

  if (
    config.worldType === WorldType.FANTASY ||
    config.worldType === WorldType.HYBRID ||
    config.civilizationTier === CivilizationTier.ANCIENT_REALMS
  ) {
    roads.push({ id: 'road_to_aetherion', x1: well.x, z1: well.z, x2: -2, z2: -48, width: 1.9, isBridge: false });
    roads.push({ id: 'road_aetherion_bridge_link', x1: -2, z1: -48, x2: -10, z2: -60, width: 1.8, isBridge: false });
  }

  // === CONTINENTAL TRUNK HIGHWAYS & GRAND BRIDGES (5x Mega World Expansion) ===
  // 1. Northern Grand Highway: Central North -> Kota Benteng Nordwatch (0, -360)
  roads.push({ id: 'road_mega_north_1', x1: -10, z1: -60, x2: 0, z2: -112, width: 2.6, isBridge: false });
  roads.push({ id: 'road_mega_north_2', x1: 0, z1: -112, x2: 0, z2: -220, width: 2.6, isBridge: false });
  roads.push({ id: 'road_mega_north_3', x1: 0, z1: -220, x2: 0, z2: -316, width: 2.8, isBridge: false });
  // Veridia -> Nordwatch & Frostpeak -> Nordwatch scenic highland corridors
  roads.push({ id: 'road_mega_veridia_nord_1', x1: -102, z1: -88, x2: -75, z2: -230, width: 2.2, isBridge: false });
  roads.push({ id: 'road_mega_veridia_nord_2', x1: -75, z1: -230, x2: -42, z2: -360, width: 2.2, isBridge: false });
  roads.push({ id: 'road_mega_frost_nord_1', x1: 116, z1: -92, x2: 96, z2: -235, width: 2.2, isBridge: false });
  roads.push({ id: 'road_mega_frost_nord_2', x1: 96, z1: -235, x2: 44, z2: -360, width: 2.2, isBridge: false });

  // 2. Western Coastal Highway: Greenheart & Coralbay -> Kota Pelabuhan Westport (-365, 195)
  roads.push({ id: 'road_mega_west_1', x1: -178, z1: 8, x2: -245, z2: 86, width: 2.6, isBridge: false });
  roads.push({ id: 'road_mega_west_2', x1: -245, z1: 86, x2: -322, z2: 195, width: 2.6, isBridge: false });
  roads.push({ id: 'road_mega_coral_west_1', x1: -95, z1: 88, x2: -215, z2: 158, width: 2.4, isBridge: false });
  roads.push({ id: 'road_mega_coral_west_2', x1: -215, z1: 158, x2: -322, z2: 195, width: 2.4, isBridge: false });

  // 3. Great Southeastern Highway & Dawnhaven River Grand Bridge -> Kota Lembah Dawnhaven (355, 220)
  roads.push({ id: 'road_mega_dawn_1', x1: 78, z1: 72, x2: 152, z2: 150, width: 2.6, isBridge: false });
  roads.push({ id: 'road_mega_dawn_2', x1: 152, z1: 150, x2: 214, z2: 215, width: 2.6, isBridge: false });
  roads.push({ id: 'road_mega_dawn_bridge', x1: 214, z1: 215, x2: 266, z2: 215, width: 3.2, isBridge: true });
  roads.push({ id: 'road_mega_dawn_3', x1: 266, z1: 215, x2: 312, z2: 220, width: 2.8, isBridge: false });
  roads.push({ id: 'road_mega_sol_dawn_1', x1: 10, z1: 174, x2: 122, z2: 205, width: 2.4, isBridge: false });
  roads.push({ id: 'road_mega_sol_dawn_2', x1: 122, z1: 205, x2: 214, z2: 215, width: 2.4, isBridge: false });

  // 4. Northeastern Iron Gorge Highway: Silverpeak & Frostpeak -> Kota Tambang Emberhold (370, -250)
  roads.push({ id: 'road_mega_ember_1', x1: 176, z1: -12, x2: 265, z2: -125, width: 2.6, isBridge: false });
  roads.push({ id: 'road_mega_ember_2', x1: 265, z1: -125, x2: 330, z2: -250, width: 2.6, isBridge: false });
  roads.push({ id: 'road_mega_frost_ember_1', x1: 116, z1: -92, x2: 245, z2: -180, width: 2.4, isBridge: false });
  roads.push({ id: 'road_mega_frost_ember_2', x1: 245, z1: -180, x2: 330, z2: -250, width: 2.4, isBridge: false });

  // 5. Outer Continental Ring Trade Corridors (Emberhold <-> Dawnhaven & Emberhold <-> Nordwatch)
  roads.push({ id: 'road_mega_east_ring_1', x1: 370, z1: -206, x2: 365, z2: -20, width: 2.4, isBridge: false });
  roads.push({ id: 'road_mega_east_ring_2', x1: 365, z1: -20, x2: 355, z2: 176, width: 2.4, isBridge: false });
  roads.push({ id: 'road_mega_north_ring_1', x1: 44, z1: -360, x2: 215, z2: -320, width: 2.2, isBridge: false });
  roads.push({ id: 'road_mega_north_ring_2', x1: 215, z1: -320, x2: 330, z2: -250, width: 2.2, isBridge: false });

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
    { id: 'npc_16', name: 'Wawan', age: 35, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BIJAKSANA, occ: Occupation.MINER, homeId: 'bld_iron_house_2', hhId: 'hh_ironcrest', regionId: 'reg_ironcrest', skin: 0xd1996a, hair: 0x221c18 },
    { id: 'npc_17', name: 'Raka', age: 33, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BERANI, occ: Occupation.GUARD, homeId: 'bld_iron_house_2', hhId: 'hh_ironcrest', regionId: 'reg_ironcrest', skin: 0xc98f61, hair: 0x1b1a18 },

    // Benteng Aetherion scholars & protectors
    { id: 'npc_18', name: 'Nadia', age: 32, gender: 'Perempuan', stage: LifeStage.ADULT, personality: Personality.BIJAKSANA, occ: Occupation.STUDENT, homeId: 'bld_aether_house', hhId: 'hh_aetherion', regionId: 'reg_aetherion', skin: 0xe9c2a2, hair: 0x2e2138 },
    { id: 'npc_19', name: 'Darma', age: 38, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BERANI, occ: Occupation.GUARD, homeId: 'bld_aether_house', hhId: 'hh_aetherion', regionId: 'reg_aetherion', skin: 0xd0986b, hair: 0x252429 },

    // Desa Tani Sunmeadow farmers, ranchers & trade caravan
    { id: 'npc_20', name: 'Bambang', age: 40, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.RAJIN, occ: Occupation.FARMER, homeId: 'bld_sun_house_1', hhId: 'hh_sunmeadow_1', regionId: 'reg_sunmeadow', partnerId: 'npc_21', skin: 0xcf9465, hair: 0x261d16 },
    { id: 'npc_21', name: 'Ratna', age: 35, gender: 'Perempuan', stage: LifeStage.ADULT, personality: Personality.RAMAH, occ: Occupation.MERCHANT, homeId: 'bld_sun_house_1', hhId: 'hh_sunmeadow_1', regionId: 'reg_sunmeadow', partnerId: 'npc_20', isCaravan: true, skin: 0xe6bb94, hair: 0x422a1d },
    { id: 'npc_22', name: 'Yusuf', age: 29, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.RAJIN, occ: Occupation.FARMER, homeId: 'bld_sun_house_2', hhId: 'hh_sunmeadow_2', regionId: 'reg_sunmeadow', skin: 0xd59d70, hair: 0x1f1a15 },
    { id: 'npc_23', name: 'Teguh', age: 36, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BERANI, occ: Occupation.GUARD, homeId: 'bld_sun_house_2', hhId: 'hh_sunmeadow_2', regionId: 'reg_sunmeadow', skin: 0xc48759, hair: 0x22201d },

    // Teluk Nelayan Coralbay coastal traders, shipwrights & guards
    { id: 'npc_24', name: 'Bayu', age: 34, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.KREATIF, occ: Occupation.WOODCUTTER, homeId: 'bld_coral_house_1', hhId: 'hh_coralbay_1', regionId: 'reg_coralbay', skin: 0xc88d5e, hair: 0x1c1816 },
    { id: 'npc_25', name: 'Kirana', age: 28, gender: 'Perempuan', stage: LifeStage.ADULT, personality: Personality.RAMAH, occ: Occupation.MERCHANT, homeId: 'bld_coral_house_2', hhId: 'hh_coralbay_2', regionId: 'reg_coralbay', isCaravan: true, skin: 0xe8be98, hair: 0x3b2419 },
    { id: 'npc_26', name: 'Galih', age: 31, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BERANI, occ: Occupation.GUARD, homeId: 'bld_coral_house_1', hhId: 'hh_coralbay_1', regionId: 'reg_coralbay', skin: 0xd19a6e, hair: 0x241e19 },

    // Ekspedisi Rimba Veridia scouts & herbalists
    { id: 'npc_27', name: 'Citra', age: 27, gender: 'Perempuan', stage: LifeStage.ADULT, personality: Personality.BIJAKSANA, occ: Occupation.MERCHANT, homeId: 'bld_veridia_house', hhId: 'hh_veridia', regionId: 'reg_veridia', skin: 0xe3b68d, hair: 0x342117 },
    { id: 'npc_28', name: 'Agung', age: 35, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BERANI, occ: Occupation.GUARD, homeId: 'bld_veridia_house', hhId: 'hh_veridia', regionId: 'reg_veridia', skin: 0xc68b5d, hair: 0x1e1a16 },

    // Benteng Puncak Frostpeak alpine smiths, miners & watchers
    { id: 'npc_29', name: 'Bima', age: 39, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BERANI, occ: Occupation.BLACKSMITH, homeId: 'bld_frost_house', hhId: 'hh_frostpeak', regionId: 'reg_frostpeak', skin: 0xd29c71, hair: 0x292524 },
    { id: 'npc_30', name: 'Laras', age: 30, gender: 'Perempuan', stage: LifeStage.ADULT, personality: Personality.RAJIN, occ: Occupation.MINER, homeId: 'bld_frost_house', hhId: 'hh_frostpeak', regionId: 'reg_frostpeak', skin: 0xe6bc96, hair: 0x3d2a1f },
    { id: 'npc_31', name: 'Surya', age: 42, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BERANI, occ: Occupation.GUARD, homeId: 'bld_frost_house', hhId: 'hh_frostpeak', regionId: 'reg_frostpeak', skin: 0xc5895b, hair: 0x2b2928 },

    // Hutan Purba Greenheart timberwrights, herbal caravans & forest rangers
    { id: 'npc_32', name: 'Rimba', age: 36, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.RAJIN, occ: Occupation.WOODCUTTER, homeId: 'bld_green_house_1', hhId: 'hh_greenheart_1', regionId: 'reg_greenheart', skin: 0xc88d5c, hair: 0x221b15 },
    { id: 'npc_33', name: 'Sekar', age: 31, gender: 'Perempuan', stage: LifeStage.ADULT, personality: Personality.BIJAKSANA, occ: Occupation.MERCHANT, homeId: 'bld_green_house_2', hhId: 'hh_greenheart_2', regionId: 'reg_greenheart', isCaravan: true, skin: 0xe5b991, hair: 0x3c261b },
    { id: 'npc_34', name: 'Wira', age: 34, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BERANI, occ: Occupation.GUARD, homeId: 'bld_green_house_1', hhId: 'hh_greenheart_1', regionId: 'reg_greenheart', skin: 0xd09668, hair: 0x1d1a17 },

    // Dataran Tinggi Silverpeak goldsmiths, miners, guards & mountain caravans
    { id: 'npc_35', name: 'Pramono', age: 44, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.KREATIF, occ: Occupation.BLACKSMITH, homeId: 'bld_silver_house_1', hhId: 'hh_silverpeak_1', regionId: 'reg_silverpeak', skin: 0xc98d5f, hair: 0x35312f },
    { id: 'npc_36', name: 'Ningsih', age: 29, gender: 'Perempuan', stage: LifeStage.ADULT, personality: Personality.RAJIN, occ: Occupation.MINER, homeId: 'bld_silver_house_2', hhId: 'hh_silverpeak_2', regionId: 'reg_silverpeak', skin: 0xe7bd97, hair: 0x2e211b },
    { id: 'npc_37', name: 'Gagah', age: 38, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BERANI, occ: Occupation.GUARD, homeId: 'bld_silver_house_1', hhId: 'hh_silverpeak_1', regionId: 'reg_silverpeak', skin: 0xc48556, hair: 0x1f1d1b },
    { id: 'npc_38', name: 'Danu', age: 33, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.RAMAH, occ: Occupation.MERCHANT, homeId: 'bld_silver_house_2', hhId: 'hh_silverpeak_2', regionId: 'reg_silverpeak', isCaravan: true, skin: 0xd59f74, hair: 0x2a2018 },

    // Kota Dagang Solhaven crossroads merchants, farmers, wainwrights & gatekeepers
    { id: 'npc_39', name: 'Candra', age: 37, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.RAMAH, occ: Occupation.MERCHANT, homeId: 'bld_sol_house_1', hhId: 'hh_solhaven_1', regionId: 'reg_solhaven', isCaravan: true, skin: 0xd8a378, hair: 0x2b2019 },
    { id: 'npc_40', name: 'Tania', age: 30, gender: 'Perempuan', stage: LifeStage.ADULT, personality: Personality.RAJIN, occ: Occupation.FARMER, homeId: 'bld_sol_house_3', hhId: 'hh_solhaven_3', regionId: 'reg_solhaven', skin: 0xeac19b, hair: 0x452c1e },
    { id: 'npc_41', name: 'Fajar', age: 35, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.KREATIF, occ: Occupation.BUILDER, homeId: 'bld_sol_house_2', hhId: 'hh_solhaven_2', regionId: 'reg_solhaven', skin: 0xcf9568, hair: 0x201b17 },
    { id: 'npc_42', name: 'Seno', age: 40, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BERANI, occ: Occupation.GUARD, homeId: 'bld_sol_house_2', hhId: 'hh_solhaven_2', regionId: 'reg_solhaven', skin: 0xc4885a, hair: 0x262422 },

    // Kota Benteng Nordwatch citadel leaders, scholars & northern caravans
    { id: 'npc_43', name: 'Rendra', age: 43, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BERANI, occ: Occupation.GUARD, homeId: 'bld_nord_house_1', hhId: 'hh_nordwatch_1', regionId: 'reg_nordwatch', skin: 0xd9a882, hair: 0x2d2a29 },
    { id: 'npc_44', name: 'Alya', age: 29, gender: 'Perempuan', stage: LifeStage.ADULT, personality: Personality.BIJAKSANA, occ: Occupation.STUDENT, homeId: 'bld_nord_house_1', hhId: 'hh_nordwatch_1', regionId: 'reg_nordwatch', skin: 0xecc4a4, hair: 0x3a2822 },
    { id: 'npc_45', name: 'Hafiz', age: 36, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.RAMAH, occ: Occupation.MERCHANT, homeId: 'bld_nord_house_1', hhId: 'hh_nordwatch_1', regionId: 'reg_nordwatch', isCaravan: true, skin: 0xd49d72, hair: 0x221b18 },

    // Kota Pelabuhan Westport merchants, shipwrights & harbor watch
    { id: 'npc_46', name: 'Naila', age: 32, gender: 'Perempuan', stage: LifeStage.ADULT, personality: Personality.RAMAH, occ: Occupation.MERCHANT, homeId: 'bld_west_house_1', hhId: 'hh_westport_1', regionId: 'reg_westport', isCaravan: true, skin: 0xe7bd96, hair: 0x3b2318 },
    { id: 'npc_47', name: 'Arman', age: 38, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.KREATIF, occ: Occupation.BUILDER, homeId: 'bld_west_house_1', hhId: 'hh_westport_1', regionId: 'reg_westport', skin: 0xc98d5f, hair: 0x1e1a16 },
    { id: 'npc_48', name: 'Kurnia', age: 34, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BERANI, occ: Occupation.GUARD, homeId: 'bld_west_house_1', hhId: 'hh_westport_1', regionId: 'reg_westport', skin: 0xd0966a, hair: 0x24211f },

    // Kota Lembah Dawnhaven agricultural masters, millers & grain caravans
    { id: 'npc_49', name: 'Surya Putra', age: 41, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.RAJIN, occ: Occupation.FARMER, homeId: 'bld_dawn_house_1', hhId: 'hh_dawnhaven_1', regionId: 'reg_dawnhaven', skin: 0xd29a6d, hair: 0x261d15 },
    { id: 'npc_50', name: 'Melati', age: 33, gender: 'Perempuan', stage: LifeStage.ADULT, personality: Personality.RAMAH, occ: Occupation.MERCHANT, homeId: 'bld_dawn_house_1', hhId: 'hh_dawnhaven_1', regionId: 'reg_dawnhaven', isCaravan: true, skin: 0xe9c09b, hair: 0x432a1d },
    { id: 'npc_51', name: 'Dimas', age: 27, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.KREATIF, occ: Occupation.BUILDER, homeId: 'bld_dawn_house_1', hhId: 'hh_dawnhaven_1', regionId: 'reg_dawnhaven', skin: 0xd59f74, hair: 0x211b17 },

    // Kota Tambang Emberhold master smiths, miners & steel caravans
    { id: 'npc_52', name: 'Baskara', age: 45, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BERANI, occ: Occupation.BLACKSMITH, homeId: 'bld_ember_house_1', hhId: 'hh_emberhold_1', regionId: 'reg_emberhold', skin: 0xc48658, hair: 0x2f2b29 },
    { id: 'npc_53', name: 'Intan', age: 31, gender: 'Perempuan', stage: LifeStage.ADULT, personality: Personality.RAJIN, occ: Occupation.MINER, homeId: 'bld_ember_house_1', hhId: 'hh_emberhold_1', regionId: 'reg_emberhold', skin: 0xe3b68e, hair: 0x39251b },
    { id: 'npc_54', name: 'Bagas', age: 35, gender: 'Laki-laki', stage: LifeStage.ADULT, personality: Personality.BIJAKSANA, occ: Occupation.MERCHANT, homeId: 'bld_ember_house_1', hhId: 'hh_emberhold_1', regionId: 'reg_emberhold', isCaravan: true, skin: 0xd09568, hair: 0x241e19 },
  ];

  const availableBuildings = new Set(buildings.map((b) => b.id));
  const eligible = allSeeds.filter((s) => availableBuildings.has(s.homeId));
  const seeds =
    config.civilizationTier === CivilizationTier.FRONTIER_VILLAGE
      ? eligible.slice(0, 10)
      : eligible;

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
      birthCooldownDays: 6,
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
    if (Math.hypot(x + 44, z - 16) < 12) return false;
    if (Math.hypot(x - 58, z + 14) < 12) return false;
    if (Math.hypot(x + 2, z + 48) < 11) return false;
    if (Math.hypot(x - 78, z - 72) < 16) return false;
    if (Math.hypot(x + 95, z - 88) < 15) return false;
    if (Math.hypot(x + 102, z + 88) < 14) return false;
    if (Math.hypot(x - 116, z + 92) < 15) return false;
    if (Math.hypot(x + 178, z - 8) < 16) return false;
    if (Math.hypot(x - 176, z + 12) < 16) return false;
    if (Math.hypot(x - 10, z - 174) < 18) return false;
    if (Math.hypot(x - TerrainEngine.NORDWATCH_CITADEL_X, z - TerrainEngine.NORDWATCH_CITADEL_Z) < 28) return false;
    if (Math.hypot(x - TerrainEngine.WESTPORT_HARBOR_X, z - TerrainEngine.WESTPORT_HARBOR_Z) < 28) return false;
    if (Math.hypot(x - TerrainEngine.DAWNHAVEN_PLAZA_X, z - TerrainEngine.DAWNHAVEN_PLAZA_Z) < 28) return false;
    if (Math.hypot(x - TerrainEngine.EMBERHOLD_FORGE_X, z - TerrainEngine.EMBERHOLD_FORGE_Z) < 28) return false;
    if (Math.hypot(x, z) < 5.5) return false;
    if (TerrainEngine.isOnRoad(x, z, roads, 1.45)) return false;
    const nearbyBlds = TerrainEngine.queryNearbyBuildings(x, z, 8, buildings);
    if (nearbyBlds.some((b) => Math.hypot(x - b.x, z - b.z) < 5.8)) return false;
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
  while (placedTrees < 520 && attempts < 4800) {
    attempts++;
    const x = rng.nextFloat() * 1020 - 510;
    const z = rng.nextFloat() * 1020 - 510;
    if (tryPlace(ResourceNodeType.TREE, x, z, placedTrees, 0.85 + rng.nextFloat() * 0.48)) {
      placedTrees++;
    }
  }

  let placedShrubs = 0;
  attempts = 0;
  while (placedShrubs < 520 && attempts < 4200) {
    attempts++;
    const x = rng.nextFloat() * 1010 - 505;
    const z = rng.nextFloat() * 1010 - 505;
    const type = placedShrubs % 5 === 0 ? ResourceNodeType.HERB_PATCH : ResourceNodeType.SHRUB;
    if (tryPlace(type, x, z, placedShrubs, 0.8 + rng.nextFloat() * 0.4)) {
      placedShrubs++;
    }
  }

  let placedRocks = 0;
  attempts = 0;
  while (placedRocks < 380 && attempts < 3600) {
    attempts++;
    const x =
      placedRocks < 110
        ? 30 + rng.nextFloat() * 440
        : rng.nextFloat() * 1010 - 505;
    const z =
      placedRocks < 110
        ? -420 + rng.nextFloat() * 420
        : rng.nextFloat() * 1010 - 505;
    const type =
      placedRocks < 10
        ? ResourceNodeType.CAVE_ENTRANCE
        : placedRocks % 4 === 0
          ? ResourceNodeType.ORE_VEIN
          : ResourceNodeType.STONE_ROCK;
    if (tryPlace(type, x, z, placedRocks, 0.9 + rng.nextFloat() * 0.5)) {
      placedRocks++;
    }
  }

  if (config.worldType !== WorldType.REALISTIC && config.magicRule !== MagicIntensity.LOW) {
    const manaTarget = Math.max(20, Math.floor(42 * MAGIC_INTENSITY_META[config.magicRule].multiplier));
    let placedMana = 0;
    attempts = 0;
    while (placedMana < manaTarget && attempts < 1200) {
      attempts++;
      const x = rng.nextFloat() * 980 - 490;
      const z = rng.nextFloat() * 980 - 490;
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
    { id: 'res_frostpeak_cave', type: ResourceNodeType.CAVE_ENTRANCE, x: 132, z: -84, y: TerrainEngine.getHeight(132, -84), remaining: 6, respawnTimer: 0, scale: 1.4 },
    { id: 'res_frostpeak_ore_1', type: ResourceNodeType.ORE_VEIN, x: 129, z: -96, y: TerrainEngine.getHeight(129, -96), remaining: 5, respawnTimer: 0, scale: 1.25 },
    { id: 'res_silverpeak_cave', type: ResourceNodeType.CAVE_ENTRANCE, x: 198, z: -12, y: TerrainEngine.getHeight(198, -12), remaining: 7, respawnTimer: 0, scale: 1.45 },
    { id: 'res_silverpeak_ore_1', type: ResourceNodeType.ORE_VEIN, x: 192, z: -6, y: TerrainEngine.getHeight(192, -6), remaining: 6, respawnTimer: 0, scale: 1.3 },
    { id: 'res_silverpeak_ore_2', type: ResourceNodeType.ORE_VEIN, x: 196, z: -22, y: TerrainEngine.getHeight(196, -22), remaining: 6, respawnTimer: 0, scale: 1.3 },
    { id: 'res_greenheart_herb_1', type: ResourceNodeType.HERB_PATCH, x: -194, z: -10, y: TerrainEngine.getHeight(-194, -10), remaining: 5, respawnTimer: 0, scale: 1.2 },
    { id: 'res_greenheart_tree_1', type: ResourceNodeType.TREE, x: -196, z: 4, y: TerrainEngine.getHeight(-196, 4), remaining: 5, respawnTimer: 0, scale: 1.25 },
    { id: 'res_emberhold_cave', type: ResourceNodeType.CAVE_ENTRANCE, x: 432, z: -292, y: TerrainEngine.getHeight(432, -292), remaining: 8, respawnTimer: 0, scale: 1.5 },
    { id: 'res_nordwatch_ore', type: ResourceNodeType.ORE_VEIN, x: 65, z: -418, y: TerrainEngine.getHeight(65, -418), remaining: 6, respawnTimer: 0, scale: 1.35 },
    { id: 'res_westport_tree', type: ResourceNodeType.TREE, x: -310, z: 265, y: TerrainEngine.getHeight(-310, 265), remaining: 5, respawnTimer: 0, scale: 1.25 },
    { id: 'res_dawnhaven_herb', type: ResourceNodeType.HERB_PATCH, x: 295, z: 285, y: TerrainEngine.getHeight(295, 285), remaining: 5, respawnTimer: 0, scale: 1.2 },
  ];

  if (config.worldType !== WorldType.REALISTIC) {
    guaranteed.push(
      {
        id: 'res_near_mana_1',
        type: ResourceNodeType.MANA_SHARD,
        x: 7.5,
        z: -14.5,
        y: TerrainEngine.getHeight(7.5, -14.5),
        remaining: 3,
        respawnTimer: 0,
        scale: 1.15,
      },
      {
        id: 'res_veridia_mana_1',
        type: ResourceNodeType.MANA_SHARD,
        x: -112,
        z: -86,
        y: TerrainEngine.getHeight(-112, -86),
        remaining: 4,
        respawnTimer: 0,
        scale: 1.25,
      },
      {
        id: 'res_greenheart_mana_1',
        type: ResourceNodeType.MANA_SHARD,
        x: -202,
        z: -24,
        y: TerrainEngine.getHeight(-202, -24),
        remaining: 5,
        respawnTimer: 0,
        scale: 1.25,
      },
      {
        id: 'res_solhaven_mana_1',
        type: ResourceNodeType.MANA_SHARD,
        x: 56,
        z: 196,
        y: TerrainEngine.getHeight(56, 196),
        remaining: 5,
        respawnTimer: 0,
        scale: 1.25,
      }
    );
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
    {
      id: 'q_visit_greenheart',
      title: 'Jelajahi Hutan Purba Greenheart',
      description: 'Seberangi jembatan barat Oakhaven menuju Hutan Purba Greenheart (-178, 8).',
      targetCount: 1,
      currentCount: 0,
      rewardCoins: 85,
      rewardXp: 95,
      isCompleted: false,
    },
    {
      id: 'q_visit_silverpeak',
      title: 'Ekspedisi Kastil & Tambang Silverpeak',
      description: 'Daki jalan timur dari Ironcrest menuju Dataran Tinggi Silverpeak (176, -12).',
      targetCount: 1,
      currentCount: 0,
      rewardCoins: 110,
      rewardXp: 120,
      isCompleted: false,
    },
    {
      id: 'q_visit_solhaven',
      title: 'Kunjungi Kota Dagang Solhaven',
      description: 'Susuri jalur niaga selatan menuju persimpangan Kota Dagang Solhaven (10, 174).',
      targetCount: 1,
      currentCount: 0,
      rewardCoins: 95,
      rewardXp: 110,
      isCompleted: false,
    },
    {
      id: 'q_visit_nordwatch',
      title: 'Ekspedisi Kota Benteng Nordwatch',
      description: 'Tempuh jalur raya utara menuju Kota Benteng Nordwatch (0, -360).',
      targetCount: 1,
      currentCount: 0,
      rewardCoins: 140,
      rewardXp: 160,
      isCompleted: false,
    },
    {
      id: 'q_visit_westport',
      title: 'Pelayaran ke Kota Pelabuhan Westport',
      description: 'Jelajahi pesisir barat menuju Kota Pelabuhan Westport (-365, 195).',
      targetCount: 1,
      currentCount: 0,
      rewardCoins: 145,
      rewardXp: 165,
      isCompleted: false,
    },
    {
      id: 'q_visit_dawnhaven',
      title: 'Seberangi Jembatan Raya Dawnhaven',
      description: 'Lintasi jembatan sungai tenggara menuju Kota Lembah Dawnhaven (355, 220).',
      targetCount: 1,
      currentCount: 0,
      rewardCoins: 145,
      rewardXp: 165,
      isCompleted: false,
    },
    {
      id: 'q_visit_emberhold',
      title: 'Kunjungi Kota Industri Emberhold',
      description: 'Susuri ngarai timur laut menuju Kota Tambang Emberhold (370, -250).',
      targetCount: 1,
      currentCount: 0,
      rewardCoins: 150,
      rewardXp: 175,
      isCompleted: false,
    },
  ];
}

export const WorldSimulationFactory = {
  createExpansionBaseline(
    worldConfig: WorldConfig,
    time = { minuteOfDay: 480, day: 1, year: 1, season: Season.SEMI }
  ): {
    regions: SettlementRegion[];
    buildings: Building[];
    roads: RoadSegment[];
    npcs: NpcEntity[];
    quests: Quest[];
  } {
    TerrainEngine.configure(worldConfig);
    const regions = createRegions(worldConfig);
    const buildings = BurialAndLegacyEngine.ensureCemeteryBuilding(createInitialBuildings(worldConfig));
    const roads = createInitialRoads(buildings, worldConfig);
    expandAllRegionsToUrbanStandard(regions, buildings, roads);
    const npcs = createInitialCitizens(buildings, worldConfig).map((npc) =>
      initializeHumanDefaults(npc, buildings, time)
    );
    const quests = createInitialQuests();
    return { regions, buildings, roads, npcs, quests };
  },

  createNewWorld(
    worldConfig: WorldConfig = createDefaultWorldConfig(),
    heroProfile: HeroProfile = createDefaultHeroProfile()
  ): EverworldUiState {
    TerrainEngine.configure(worldConfig);

    const regions = createRegions(worldConfig);
    const buildings = BurialAndLegacyEngine.ensureCemeteryBuilding(createInitialBuildings(worldConfig));
    const roads = createInitialRoads(buildings, worldConfig);
    expandAllRegionsToUrbanStandard(regions, buildings, roads);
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
            : heroProfile.originRegionId === 'reg_greenheart'
              ? [-174, 10]
              : heroProfile.originRegionId === 'reg_silverpeak'
                ? [172, -10]
                : heroProfile.originRegionId === 'reg_solhaven'
                  ? [10, 168]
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
