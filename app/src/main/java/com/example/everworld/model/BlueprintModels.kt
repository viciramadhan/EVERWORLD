package com.example.everworld.model

import androidx.compose.runtime.Immutable

enum class GameFlowStage {
    TITLE_MENU,
    WORLD_CREATION,
    CHARACTER_CREATION,
    IN_GAME
}

enum class WorldType(val displayName: String, val subtitle: String) {
    BALANCED("Seimbang (Rekomendasi)", "Realisme hidup berpadu sihir & kristal aether secara alami."),
    REALISTIC("Realistis Murni", "Fokus pada iklim, ekonomi perdagangan, metalurgi, dan survival."),
    FANTASY("Fantasi Tinggi", "Kelimpahan kristal mana, menara aether, dan roh hutan."),
    HYBRID("Hibrida Arkan-Industri", "Peradaban bengkel baja dan energi kristal berpadu cepat.")
}

enum class CivilizationTier(val displayName: String, val subtitle: String) {
    FRONTIER_VILLAGE("Perintis Awal", "Permukiman kecil baru berdiri dengan stok terbatas."),
    GROWING_SETTLEMENTS("Permukiman Berkembang", "3 wilayah aktif terhubung jembatan & karavan dagang."),
    ANCIENT_REALMS("Kerajaan Kuno", "Populasi lebih besar, kas makmur, & benteng penjaga awal.")
}

enum class EnvironmentPreset(val displayName: String, val subtitle: String) {
    TEMPERATE_VALLEY("Lembah Subur Everdale", "Sungai jernih, padang gandum, dan lereng mineral seimbang."),
    RIVER_ARCHIPELAGO("Lembah & Sungai Luas", "Alur sungai lebih lebar dengan bonus kayu & hasil dermaga."),
    ALPINE_FRONTIER("Pegunungan Mineral", "Puncak tinggi di timur dengan cadangan batu dan bijih melimpah.")
}

enum class MagicIntensity(val displayName: String, val multiplier: Float) {
    LOW("Rendah", 0.3f),
    BALANCED("Seimbang", 1.0f),
    HIGH("Tinggi", 1.8f)
}

enum class WeatherIntensity(val displayName: String) {
    CALM("Tenang"),
    DYNAMIC("Dinamis"),
    HARSH("Ekstrem")
}

@Immutable
data class WorldConfig(
    val worldName: String = "My Everworld",
    val worldType: WorldType = WorldType.BALANCED,
    val civilizationTier: CivilizationTier = CivilizationTier.GROWING_SETTLEMENTS,
    val environmentPreset: EnvironmentPreset = EnvironmentPreset.TEMPERATE_VALLEY,
    val magicRule: MagicIntensity = MagicIntensity.BALANCED,
    val simulationSpeed: Float = 1.0f,
    val weatherIntensity: WeatherIntensity = WeatherIntensity.DYNAMIC
)

enum class GraphicsQualityPreset(
    val displayName: String,
    val terrainRadius: Float,
    val terrainStep: Float,
    val buildingRange: Float,
    val npcRange: Float,
    val grassClusters: Int,
    val cloudCount: Int,
    val rainDrops: Int,
    val enableDynamicLights: Boolean,
    val enableShadowDisks: Boolean
) {
    ULTRA("Ultra AAA", 68f, 1.5f, 76f, 64f, 48, 9, 80, true, true),
    HIGH("Tinggi", 58f, 1.8f, 66f, 56f, 34, 7, 56, true, true),
    MEDIUM("Sedang", 50f, 2.2f, 56f, 48f, 20, 5, 36, true, true),
    LOW("Rendah", 42f, 2.6f, 46f, 38f, 10, 4, 20, false, true),
    MOBILE("Hemat Baterai", 36f, 3.0f, 40f, 32f, 6, 3, 14, false, false)
}

enum class HeroGender(val displayName: String) {
    MALE("Pria"),
    FEMALE("Wanita"),
    NEUTRAL("Netral")
}

enum class HeroFacePreset(val displayName: String) {
    RESOLUTE("Tegas"),
    NOBLE("Bangsawan"),
    RUGGED("Petualang"),
    MYSTIC("Mistik")
}

enum class HeroHairStyle(val displayName: String) {
    SHORT_CROP("Pendek Rapi"),
    SWEEPING("Sedang Berombak"),
    LONG_FLOW("Panjang Terurai"),
    BRAIDED("Kepang Tempur"),
    HOODED("Berkerudung")
}

enum class HeroBodyBuild(val displayName: String, val widthScale: Float, val heightScale: Float) {
    SLIM("Ramping", 0.90f, 0.98f),
    BALANCED("Seimbang", 1.0f, 1.0f),
    BROAD("Kekar", 1.12f, 1.03f)
}

enum class HeroAttireStyle(val displayName: String, val subtitle: String, val accentMetal: Boolean) {
    TRAVELER("Tunik Pengembara", "Kain linen berlapis & sabuk kulit ringan.", false),
    RANGER_LEATHER("Kulit Penjaga", "Rompi kulit berjahit, pelindung bahu, & selempang.", true),
    MILITIA_CHAIN("Baja & Zirah Rantai", "Pelat bahu baja & pelindung dada tempaan.", true),
    ARCANE_ROBE("Jubah Aether", "Mantel panjang berornamen emas & kristal mana.", true)
}

enum class HeroBackground(val displayName: String, val bonusLabel: String) {
    WANDERER("Pengembara", "+25 Stamina Maks & Kecepatan Gerak"),
    ARTISAN("Pengrajin Desa", "+6 Kayu, +4 Batu & +25 XP Awal"),
    MERCHANT_HEIR("Pewaris Niaga", "+85 Koin Awal & Diskon Pasar"),
    ARCANE_SCHOLAR("Cendekia Aether", "+3 Kristal Aether & Ramuan Mana")
}

enum class HeroProfession(val displayName: String, val starterTool: ResourceItem, val cloakHex: Long) {
    EXPLORER("Penjelajah", ResourceItem.WOOD_AXE, 0xFF286B72),
    FARMER("Petani", ResourceItem.WOOD_AXE, 0xFF4F7942),
    WOODCUTTER("Penebang", ResourceItem.WOOD_AXE, 0xFF7D4E2D),
    MINER("Penambang", ResourceItem.STONE_PICK, 0xFF475569),
    BLACKSMITH("Pandai Besi", ResourceItem.STONE_PICK, 0xFF6B3A2E),
    MERCHANT("Pedagang", ResourceItem.WOOD_AXE, 0xFF6D3B78),
    MAGE_ALCHEMIST("Alkemis Aether", ResourceItem.IRON_TOOLS, 0xFF335C81)
}

enum class HeroTrait(val displayName: String, val effectSummary: String) {
    RAJIN("Pekerja Keras", "+1 hasil panen & tambang sesekali"),
    CEPAT("Langkah Ringan", "+12% kecepatan berjalan & lari"),
    HEMAT_ENERGI("Tahan Banting", "Lapar & stamina berkurang 25% lebih lambat"),
    PEKA_MANA("Peka Aether", "Bonus regenerasi mana & hasil kristal"),
    KARISMATIK("Karismatik", "+15% harga jual di Pasar")
}

@Immutable
data class HeroProfile(
    val name: String = "Arden",
    val gender: HeroGender = HeroGender.MALE,
    val skinToneHex: Long = 0xFFE6BA95,
    val hairColorHex: Long = 0xFF2B2118,
    val cloakColorHex: Long = 0xFF286B72,
    val eyeColorHex: Long = 0xFF3E6E8C,
    val facePreset: HeroFacePreset = HeroFacePreset.RESOLUTE,
    val hairStyle: HeroHairStyle = HeroHairStyle.SWEEPING,
    val bodyBuild: HeroBodyBuild = HeroBodyBuild.BALANCED,
    val attireStyle: HeroAttireStyle = HeroAttireStyle.RANGER_LEATHER,
    val background: HeroBackground = HeroBackground.WANDERER,
    val profession: HeroProfession = HeroProfession.EXPLORER,
    val traits: List<HeroTrait> = listOf(HeroTrait.RAJIN, HeroTrait.CEPAT),
    val originRegionId: String = "reg_everdale"
)

enum class WorldEvolutionEra(
    val title: String,
    val subtitle: String,
    val minBuildings: Int,
    val minPopulation: Int,
    val minProsperity: Int
) {
    SMALL_VILLAGE("Tahun 1 • Desa Kecil", "Permukiman perintis yang baru bertumbuh.", 0, 0, 0),
    GROWING_TOWN("Tahun 10 • Kota Berkembang", "Pasar ramai, bengkel aktif, dan rute karavan antarwilayah.", 14, 17, 52),
    THRIVING_CITY("Tahun 50 • Kota Jaya", "Peradaban maju dengan menara aether, teknologi tinggi, & kemakmuran puncak.", 18, 20, 72)
}

enum class VillagePolicy(val displayName: String, val effectDesc: String) {
    BALANCED_CHARTER("Piagam Seimbang", "Pajak standar & pertumbuhan stabil di semua sektor."),
    TAX_RELIEF("Keringanan Pajak", "+12 Bahagia warga & pertumbuhan keluarga lebih cepat."),
    BUILDER_DECREE("Dekrit Konstruksi", "+35% kecepatan proyek AI World Architect."),
    FOOD_SUBSIDY("Subsidi Pangan", "+25% efisiensi panen ladang & pemulihan lapar warga."),
    WATCH_PATROL("Patroli Keamanan", "Melindungi bangunan dari keausan & menaikkan harmoni."),
    ARCANE_PATRONAGE("Patronase Aether", "Meningkatkan regenerasi mana & hasil penelitian teknologi.")
}

@Immutable
data class SocietyState(
    val activePolicy: VillagePolicy = VillagePolicy.BALANCED_CHARTER,
    val taxRatePct: Int = 8,
    val regionalHarmony: Int = 82,
    val councilLeaderName: String = "Tetua Lestari"
)

@Immutable
data class TechNode(
    val id: String,
    val name: String,
    val branch: String,
    val description: String,
    val coinCost: Int,
    val oreCost: Int,
    val crystalCost: Int,
    val bonusText: String
)

object GameTechTree {
    val all: List<TechNode> = listOf(
        TechNode(
            id = "tech_irrigation",
            name = "Irigasi Sungai Maju",
            branch = "Teknologi Sipil",
            description = "Kanal air dari sungai ke ladang Everdale untuk panen berlipat.",
            coinCost = 45,
            oreCost = 2,
            crystalCost = 0,
            bonusText = "+45% produksi gandum & pangan desa"
        ),
        TechNode(
            id = "tech_steel_forging",
            name = "Metalurgi Baja",
            branch = "Teknologi Industri",
            description = "Teknik tungku suhu tinggi untuk perkakas & tambang Ironcrest.",
            coinCost = 60,
            oreCost = 4,
            crystalCost = 0,
            bonusText = "+40% hasil tambang batu/bijih & kas pandai besi"
        ),
        TechNode(
            id = "tech_masonry_guild",
            name = "Serikat Arsitektur",
            branch = "Teknologi Sipil",
            description = "Standar pondasi batu diperkuat untuk seluruh permukiman.",
            coinCost = 70,
            oreCost = 3,
            crystalCost = 0,
            bonusText = "+35% kecepatan bangun AI Architect & -30% kerusakan cuaca"
        ),
        TechNode(
            id = "tech_crystal_lanterns",
            name = "Lentera Kristal Aether",
            branch = "Teknologi & Magis",
            description = "Memadukan lentera desa dengan pendar kristal aether abadi.",
            coinCost = 55,
            oreCost = 2,
            crystalCost = 2,
            bonusText = "+15% kemakmuran & regenerasi mana di dekat desa"
        ),
        TechNode(
            id = "tech_arcane_alchemy",
            name = "Alkimia & Ramuan Mana",
            branch = "Ilmu Aether",
            description = "Menyuling tanaman herbal dan kristal menjadi energi pemulihan.",
            coinCost = 65,
            oreCost = 1,
            crystalCost = 3,
            bonusText = "+2 bonus panen herbal/kristal & efisiensi ramuan"
        ),
        TechNode(
            id = "tech_aether_spire",
            name = "Menara Kristal Aetherion",
            branch = "Keajaiban Peradaban",
            description = "Membuka konstruksi Menara Kristal megah sebagai mercusuar Kota Jaya.",
            coinCost = 110,
            oreCost = 5,
            crystalCost = 4,
            bonusText = "Membuka bangunan Menara Kristal & +20 Harmoni Wilayah"
        )
    )
}

enum class WildlifeKind(val displayName: String, val speed: Float) {
    DEER("Rusa Lembah", 2.4f),
    FOX("Rubah Hutan", 2.9f),
    BOAR("Babi Rimba", 2.0f),
    SPIRIT_WISP("Kunang Aether", 2.2f)
}

@Immutable
data class WildlifeEntity(
    val id: String,
    val kind: WildlifeKind,
    val x: Float,
    val z: Float,
    val y: Float,
    val targetX: Float,
    val targetZ: Float,
    val facingDeg: Float = 0f
)

enum class ChronicleCategory(val displayName: String) {
    FOUNDATION("Fondasi"),
    ARCHITECT("Arsitektur"),
    SOCIETY("Masyarakat"),
    ECONOMY("Ekonomi"),
    TECH_MAGIC("Teknologi"),
    ECOLOGY("Ekologi"),
    HERO("Pahlawan")
}

@Immutable
data class ChronicleEntry(
    val id: String,
    val year: Int,
    val day: Int,
    val category: ChronicleCategory,
    val title: String,
    val detail: String
)
