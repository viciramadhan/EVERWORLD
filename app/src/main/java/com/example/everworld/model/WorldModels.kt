package com.example.everworld.model

import androidx.compose.runtime.Immutable

enum class Season(val displayName: String) {
    SEMI("Musim Semi"),
    PANAS("Musim Panas"),
    GUGUR("Musim Gugur"),
    DINGIN("Musim Dingin")
}

enum class WeatherType(
    val displayName: String,
    val cropGrowthMultiplier: Float,
    val npcOutdoorPenalty: Float
) {
    CERAH("Cerah", 1.15f, 0f),
    KABUT("Kabut Pagi", 0.95f, 0.1f),
    HUJAN("Hujan", 1.30f, 0.45f),
    BADAI_PETIR("Badai Petir", 0.85f, 0.85f)
}

enum class ItemCategory(val displayName: String) {
    MATERIAL("Material"),
    CONSUMABLE("Konsumsi"),
    TOOL("Perkakas"),
    ARCANE("Aether")
}

enum class ItemRarity(val label: String, val colorHex: Long) {
    COMMON("Umum", 0xFFB0B8C1),
    UNCOMMON("Pilihan", 0xFF56C27D),
    RARE("Langka", 0xFF4FA8E8),
    ARCANE("Aether", 0xFFD9AD5B)
}

enum class ResourceItem(
    val displayName: String,
    val basePrice: Int,
    val category: ItemCategory = ItemCategory.MATERIAL,
    val rarity: ItemRarity = ItemRarity.COMMON,
    val description: String = "",
    val isEdible: Boolean = false,
    val hungerRestore: Float = 0f,
    val healRestore: Float = 0f,
    val manaRestore: Float = 0f
) {
    WOOD("Kayu", 4, ItemCategory.MATERIAL, ItemRarity.COMMON, "Balok kayu hutan untuk konstruksi dan bahan bakar."),
    PLANK("Papan Olahan", 9, ItemCategory.MATERIAL, ItemRarity.UNCOMMON, "Kayu gergajian rapi untuk bangunan dan perkakas."),
    STONE("Batu", 5, ItemCategory.MATERIAL, ItemRarity.COMMON, "Batu gunung padat untuk pondasi dan dinding."),
    ORE("Bijih Besi", 11, ItemCategory.MATERIAL, ItemRarity.UNCOMMON, "Mineral logam mentah dari tambang timur."),
    INGOT("Batang Besi", 22, ItemCategory.MATERIAL, ItemRarity.RARE, "Baja tempaan tungku pandai besi."),
    WHEAT("Gandum", 3, ItemCategory.MATERIAL, ItemRarity.COMMON, "Hasil panen ladang Everdale siap digiling."),
    BERRIES("Buah Liar", 4, ItemCategory.CONSUMABLE, ItemRarity.COMMON, "Buah segar pemulih rasa lapar ringan.", isEdible = true, hungerRestore = 18f, healRestore = 5f),
    BREAD("Roti Segar", 10, ItemCategory.CONSUMABLE, ItemRarity.UNCOMMON, "Roti panggang hangat yang mengenyangkan.", isEdible = true, hungerRestore = 42f, healRestore = 14f),
    HERB("Tanaman Obat", 8, ItemCategory.CONSUMABLE, ItemRarity.UNCOMMON, "Daun herbal penyembuh luka perjalanan.", isEdible = true, hungerRestore = 6f, healRestore = 28f),
    MANA_CRYSTAL("Kristal Aether", 16, ItemCategory.ARCANE, ItemRarity.RARE, "Pecahan kristal bercahaya penyimpan energi aether."),
    MANA_ELIXIR("Ramuan Mana", 24, ItemCategory.ARCANE, ItemRarity.ARCANE, "Eliksir alkimia pemulih HP dan mana seketika.", isEdible = true, hungerRestore = 8f, healRestore = 32f, manaRestore = 55f),
    WOOD_AXE("Kapak Kayu", 18, ItemCategory.TOOL, ItemRarity.COMMON, "Mempercepat penebangan pohon di sekitar lembah."),
    STONE_PICK("Beliung Batu", 24, ItemCategory.TOOL, ItemRarity.UNCOMMON, "Efektif menambang batu alam dan urat bijih."),
    IRON_TOOLS("Perkakas Besi", 45, ItemCategory.TOOL, ItemRarity.RARE, "Perkakas tempaan ahli untuk seluruh pekerjaan.")
}

enum class Occupation(val displayName: String, val primaryColorHex: Long, val accentColorHex: Long) {
    FARMER("Petani", 0xFF5D8A42, 0xFFE3B954),
    WOODCUTTER("Penebang Kayu", 0xFF8C5332, 0xFFD98448),
    MINER("Penambang", 0xFF4F5D6B, 0xFFF2C94C),
    MERCHANT("Pedagang", 0xFF7B3E7A, 0xFFE6B655),
    BUILDER("Pembangun", 0xFFB86A2E, 0xFFF2C14E),
    BLACKSMITH("Pandai Besi", 0xFF3E3A40, 0xFFE86A33),
    GUARD("Penjaga", 0xFF2B4C7E, 0xFFC5D0DE),
    STUDENT("Pelajar", 0xFF3F7D7B, 0xFF8CD3CB),
    UNEMPLOYED("Warga Bebas", 0xFF6B705C, 0xFFB7B7A4)
}

enum class LifeStage(val displayName: String) {
    CHILD("Anak-anak"),
    STUDENT("Remaja/Pelajar"),
    ADULT("Dewasa"),
    ELDER("Lansia")
}

enum class NpcAccessory {
    NONE,
    STRAW_HAT,
    WORK_HAT,
    MINER_LAMP_HELMET,
    MERCHANT_SASH,
    BUILDER_HARD_HAT,
    STUDENT_SATCHEL,
    GUARD_CREST
}

enum class NpcLodTier {
    FULL,
    BACKGROUND
}

enum class Personality(val displayName: String) {
    RAJIN("Rajin"),
    RAMAH("Ramah"),
    BERANI("Berani"),
    BIJAKSANA("Bijaksana"),
    KREATIF("Kreatif")
}

enum class BuildingType(
    val displayName: String,
    val width: Float,
    val depth: Float,
    val woodCost: Int,
    val stoneCost: Int,
    val housingCapacity: Int = 0
) {
    STARTER_HOUSE("Rumah Warga", 5.2f, 4.6f, 8, 4, housingCapacity = 4),
    FARM("Ladang Gandum", 6.4f, 5.4f, 4, 1),
    MARKET("Pasar Everdale", 6.8f, 5.4f, 10, 6),
    QUARRY("Tambang Batu", 6.2f, 5.6f, 6, 4),
    WELL("Sumur Desa", 2.4f, 2.4f, 2, 5),
    WORKSHOP("Bengkel Kerja", 6.2f, 5.0f, 8, 6),
    LANTERN_POST("Lentera Jalan", 1.2f, 1.2f, 2, 1),
    GRANARY("Lumbung Pangan", 4.8f, 4.8f, 10, 4),
    GUARDHOUSE("Pos Penjaga", 5.8f, 5.8f, 14, 14),
    INN("Penginapan", 6.6f, 5.6f, 14, 10, housingCapacity = 4),
    PLAYER_CABIN("Pondok Pemain", 4.6f, 4.2f, 6, 3, housingCapacity = 2),
    CAMPFIRE("Api Unggun", 1.8f, 1.8f, 3, 2),
    STORAGE_SHED("Gudang Kayu", 4.0f, 3.6f, 5, 2),
    DOCK("Dermaga Sungai", 6.0f, 4.2f, 10, 3),
    FORGE("Pande Besi", 5.8f, 5.2f, 7, 10),
    AETHER_SPIRE("Menara Kristal", 5.4f, 5.4f, 12, 16, housingCapacity = 4)
}

enum class ConstructionStage(val displayName: String, val minProgress: Float) {
    FOUNDATION("Fondasi Batu", 0f),
    FRAMING("Rangka Kayu", 0.25f),
    ROOFING("Pemasangan Atap", 0.60f),
    FINISHING("Finishing & Validasi", 0.85f)
}

enum class ResourceNodeType(val displayName: String, val yieldItem: ResourceItem, val maxAmount: Int) {
    TREE("Pohon Hutan", ResourceItem.WOOD, 4),
    SHRUB("Semak Buah", ResourceItem.BERRIES, 3),
    STONE_ROCK("Batu Alam", ResourceItem.STONE, 4),
    ORE_VEIN("Urat Bijih", ResourceItem.ORE, 3),
    HERB_PATCH("Rumpun Herbal", ResourceItem.HERB, 2),
    CAVE_ENTRANCE("Gua Mineral", ResourceItem.ORE, 6),
    MANA_SHARD("Kristal Aether", ResourceItem.MANA_CRYSTAL, 3)
}

enum class PlayerAnimState {
    IDLE, WALK, RUN, CROUCH, JUMP, FALL, LAND, SWIM, GATHER
}

enum class WorldSheet {
    NONE,
    INVENTORY,
    CRAFTING,
    BUILD_MODE,
    MARKET,
    VILLAGE_ARCHITECT,
    WORLD_MAP,
    TECH_MAGIC,
    SOCIETY_POLITICS,
    QUESTS,
    ENTITY_INSPECTOR
}

@Immutable
data class SettlementRegion(
    val id: String,
    val name: String,
    val centerX: Float,
    val centerZ: Float,
    val specialty: String,
    val prosperity: Int
)

@Immutable
data class PerformanceMetrics(
    val fps: Int = 60,
    val activeChunks: Int = 9,
    val visibleBuildings: Int = 0,
    val fullAiNpcs: Int = 0,
    val backgroundAiNpcs: Int = 0
)

@Immutable
data class WorldTimeState(
    val minuteOfDay: Float = 480f,
    val day: Int = 1,
    val year: Int = 1,
    val season: Season = Season.SEMI
) {
    val hour: Int get() = ((minuteOfDay / 60f).toInt()).coerceIn(0, 23)
    val minute: Int get() = (minuteOfDay % 60f).toInt().coerceIn(0, 59)

    val formattedClock: String
        get() = "%02d:%02d".format(hour, minute)

    val daylightFactor: Float
        get() {
            val h = minuteOfDay / 60f
            return when {
                h < 5f -> 0.14f
                h < 7.5f -> 0.14f + ((h - 5f) / 2.5f) * 0.86f
                h < 17f -> 1.0f
                h < 20f -> 1.0f - ((h - 17f) / 3.0f) * 0.86f
                else -> 0.14f
            }
        }

    val isNight: Boolean get() = hour < 6 || hour >= 19
}

@Immutable
data class PlayerState(
    val x: Float = 0f,
    val z: Float = 0f,
    val y: Float = 2f,
    val vy: Float = 0f,
    val facingAngle: Float = 0f,
    val isGrounded: Boolean = true,
    val isSwimming: Boolean = false,
    val isRunning: Boolean = false,
    val isCrouching: Boolean = false,
    val jumpBufferTimer: Float = 0f,
    val coyoteTimer: Float = 0f,
    val gatherAnimTimer: Float = 0f,
    val fallTime: Float = 0f,
    val landingTimer: Float = 0f,
    val health: Float = 100f,
    val maxHealth: Float = 100f,
    val hunger: Float = 88f,
    val stamina: Float = 100f,
    val maxStamina: Float = 100f,
    val mana: Float = 100f,
    val maxMana: Float = 100f,
    val coins: Int = 65,
    val xp: Int = 0,
    val level: Int = 1,
    val equippedTool: ResourceItem? = ResourceItem.WOOD_AXE,
    val animState: PlayerAnimState = PlayerAnimState.IDLE,
    val profile: HeroProfile = HeroProfile(),
    val inventory: Map<ResourceItem, Int> = mapOf(
        ResourceItem.WOOD to 6,
        ResourceItem.STONE to 4,
        ResourceItem.BREAD to 2,
        ResourceItem.WOOD_AXE to 1
    )
)

@Immutable
data class NpcAppearance(
    val skinColorHex: Long,
    val hairColorHex: Long,
    val outfitPrimaryHex: Long,
    val outfitAccentHex: Long,
    val accessory: NpcAccessory
)

@Immutable
data class NpcEntity(
    val id: String,
    val name: String,
    val ageYears: Int,
    val genderPresentation: String,
    val lifeStage: LifeStage,
    val personality: Personality,
    val occupation: Occupation,
    val previousOccupation: Occupation,
    val energy: Float,
    val hunger: Float,
    val social: Float,
    val happiness: Float,
    val coins: Int,
    val skillLevel: Int,
    val householdId: String,
    val homeBuildingId: String,
    val homeRegionId: String = "reg_everdale",
    val isCaravan: Boolean = false,
    val caravanRouteIndex: Int = 0,
    val partnerId: String? = null,
    val parentIds: List<String> = emptyList(),
    val childrenIds: List<String> = emptyList(),
    val relationships: Map<String, Int> = emptyMap(),
    val x: Float,
    val z: Float,
    val y: Float,
    val facingDeg: Float = 0f,
    val targetX: Float,
    val targetZ: Float,
    val waypoints: List<Pair<Float, Float>> = emptyList(),
    val lodTier: NpcLodTier = NpcLodTier.FULL,
    val currentAction: String,
    val workSpotX: Float,
    val workSpotZ: Float,
    val appearance: NpcAppearance,
    val memoryLog: List<String> = emptyList()
)

@Immutable
data class Building(
    val id: String,
    val type: BuildingType,
    val name: String,
    val x: Float,
    val z: Float,
    val y: Float,
    val regionId: String = "reg_everdale",
    val rotationDeg: Float = 0f,
    val condition: Float = 100f,
    val needsRepair: Boolean = false,
    val isRepaired: Boolean = false,
    val level: Int = 1,
    val ownerNpcIds: List<String> = emptyList(),
    val isPlayerBuilt: Boolean = false,
    val builtByArchitect: Boolean = false,
    val hasInterior: Boolean = true,
    val furniture: List<String> = emptyList()
) {
    val width: Float get() = if (rotationDeg % 180f == 90f) type.depth else type.width
    val depth: Float get() = if (rotationDeg % 180f == 90f) type.width else type.depth
}

@Immutable
data class ConstructionProject(
    val id: String,
    val buildingType: BuildingType,
    val targetName: String,
    val x: Float,
    val z: Float,
    val y: Float,
    val progress: Float,
    val stage: ConstructionStage,
    val assignedWorkerIds: List<String>,
    val woodCost: Int,
    val stoneCost: Int,
    val isUpgrade: Boolean = false,
    val targetBuildingId: String? = null
)

@Immutable
data class SettlementEconomy(
    val foodSupply: Int = 36,
    val woodSupply: Int = 18,
    val stoneSupply: Int = 14,
    val oreSupply: Int = 5,
    val treasury: Int = 130,
    val prosperity: Int = 44,
    val employmentRate: Int = 90,
    val marketPrices: Map<ResourceItem, Int> = ResourceItem.entries.associateWith { it.basePrice },
    val tradeHistory: List<String> = emptyList()
)

@Immutable
data class ArchitectState(
    val statusLabel: String = "Mengamati Desa Everdale",
    val decisionCycle: Int = 0,
    val evaluationTimer: Float = 2f,
    val repairedStarterHouse: Boolean = false,
    val activeProject: ConstructionProject? = null,
    val eventLog: List<String> = listOf(
        "AI World Architect aktif (utilitas deterministik lokal + konstruksi tervalidasi)."
    )
)

@Immutable
data class ResourceNode(
    val id: String,
    val type: ResourceNodeType,
    val x: Float,
    val z: Float,
    val y: Float,
    val remaining: Int,
    val respawnTimer: Float = 0f,
    val scale: Float = 1f
)

@Immutable
data class RoadSegment(
    val id: String,
    val x1: Float,
    val z1: Float,
    val x2: Float,
    val z2: Float,
    val width: Float = 1.8f,
    val isBridge: Boolean = false
)

@Immutable
data class CraftingRecipe(
    val id: String,
    val output: ResourceItem,
    val outputAmount: Int,
    val ingredients: Map<ResourceItem, Int>,
    val description: String
)

@Immutable
data class Quest(
    val id: String,
    val title: String,
    val description: String,
    val targetCount: Int,
    val currentCount: Int,
    val rewardCoins: Int,
    val rewardXp: Int,
    val isCompleted: Boolean = false
) {
    val progressRatio: Float
        get() = (currentCount.toFloat() / targetCount.coerceAtLeast(1)).coerceIn(0f, 1f)
}

sealed interface WorldSelection {
    data class SelectedNpc(val npcId: String) : WorldSelection
    data class SelectedBuilding(val buildingId: String) : WorldSelection
    data class SelectedNode(val nodeId: String) : WorldSelection
}

@Immutable
data class OfflineSimulationSummary(
    val simulatedGameHours: Int,
    val foodProduced: Int,
    val woodProduced: Int,
    val stoneProduced: Int,
    val architectEvents: List<String>
)

@Immutable
data class EverworldUiState(
    val isLoaded: Boolean = false,
    val flowStage: GameFlowStage = GameFlowStage.TITLE_MENU,
    val showTitleGate: Boolean = true,
    val hasExistingSave: Boolean = false,
    val offlineSummary: OfflineSimulationSummary? = null,
    val worldConfig: WorldConfig = WorldConfig(),
    val time: WorldTimeState = WorldTimeState(),
    val weather: WeatherType = WeatherType.CERAH,
    val windStrength: Float = 0.25f,
    val player: PlayerState = PlayerState(),
    val regions: List<SettlementRegion> = emptyList(),
    val npcs: List<NpcEntity> = emptyList(),
    val wildlife: List<WildlifeEntity> = emptyList(),
    val buildings: List<Building> = emptyList(),
    val roads: List<RoadSegment> = emptyList(),
    val resourceNodes: List<ResourceNode> = emptyList(),
    val economy: SettlementEconomy = SettlementEconomy(),
    val society: SocietyState = SocietyState(),
    val unlockedTechIds: Set<String> = emptySet(),
    val evolutionEra: WorldEvolutionEra = WorldEvolutionEra.SMALL_VILLAGE,
    val chronicle: List<ChronicleEntry> = emptyList(),
    val architect: ArchitectState = ArchitectState(),
    val quests: List<Quest> = emptyList(),
    val performance: PerformanceMetrics = PerformanceMetrics(),
    val audioMuted: Boolean = false,
    val isPaused: Boolean = false,
    val graphicsQuality: GraphicsQualityPreset = GraphicsQualityPreset.HIGH,
    val cameraSensitivity: Float = 1.0f,
    val discoveredRegionIds: Set<String> = setOf("reg_everdale"),
    val activeInteriorBuildingId: String? = null,
    val activeSheet: WorldSheet = WorldSheet.NONE,
    val selectedTarget: WorldSelection? = null,
    val placementType: BuildingType? = null,
    val placementRotationDeg: Float = 0f,
    val mapWaypoint: Pair<Float, Float>? = null,
    val showMinimap: Boolean = true,
    val statusToast: String? = null,
    val activeChunkLabel: String = "Chunk (0, 0) • Lembah Everdale",
    val lightningFlashAlpha: Float = 0f,
    val lastSavedTimestamp: Long = 0L
) {
    val housingCapacity: Int get() = buildings.sumOf { it.type.housingCapacity + (it.level - 1) * 2 }
    val adultCount: Int get() = npcs.count { it.lifeStage == LifeStage.ADULT }
    val activeInteractionHint: String?
        get() {
            val nearbyNpc = npcs.minByOrNull { (it.x - player.x) * (it.x - player.x) + (it.z - player.z) * (it.z - player.z) }
            val nearbyNode = resourceNodes.filter { it.remaining > 0 }
                .minByOrNull { (it.x - player.x) * (it.x - player.x) + (it.z - player.z) * (it.z - player.z) }
            val nearbyBld = buildings.minByOrNull { (it.x - player.x) * (it.x - player.x) + (it.z - player.z) * (it.z - player.z) }

            val npcDist = nearbyNpc?.let { kotlin.math.hypot(it.x - player.x, it.z - player.z) } ?: 999f
            val nodeDist = nearbyNode?.let { kotlin.math.hypot(it.x - player.x, it.z - player.z) } ?: 999f
            val bldDist = nearbyBld?.let { kotlin.math.hypot(it.x - player.x, it.z - player.z) } ?: 999f

            return when {
                nodeDist <= 4.2f && nodeDist <= npcDist -> "Kumpulkan ${nearbyNode!!.type.displayName}"
                npcDist <= 4.0f -> "Bicara dengan ${nearbyNpc!!.name}"
                bldDist <= 5.2f && nearbyBld!!.needsRepair -> "Perbaiki ${nearbyBld.name}"
                bldDist <= 5.2f && nearbyBld!!.type == BuildingType.MARKET -> "Buka ${nearbyBld.name}"
                bldDist <= 5.2f -> "Periksa ${nearbyBld!!.name}"
                else -> null
            }
        }
}

object GameRecipes {
    val all: List<CraftingRecipe> = listOf(
        CraftingRecipe(
            id = "craft_plank",
            output = ResourceItem.PLANK,
            outputAmount = 2,
            ingredients = mapOf(ResourceItem.WOOD to 1),
            description = "Mengolah kayu gelondong menjadi papan bangunan."
        ),
        CraftingRecipe(
            id = "craft_bread",
            output = ResourceItem.BREAD,
            outputAmount = 2,
            ingredients = mapOf(ResourceItem.WHEAT to 3),
            description = "Memanggang gandum segar (+42 lapar, +14 HP)."
        ),
        CraftingRecipe(
            id = "craft_wood_axe",
            output = ResourceItem.WOOD_AXE,
            outputAmount = 1,
            ingredients = mapOf(ResourceItem.WOOD to 3, ResourceItem.STONE to 1),
            description = "Mempercepat penebangan kayu di hutan."
        ),
        CraftingRecipe(
            id = "craft_stone_pick",
            output = ResourceItem.STONE_PICK,
            outputAmount = 1,
            ingredients = mapOf(ResourceItem.WOOD to 2, ResourceItem.STONE to 3),
            description = "Untuk menambang batu dan urat bijih lebih cepat."
        ),
        CraftingRecipe(
            id = "craft_ingot",
            output = ResourceItem.INGOT,
            outputAmount = 1,
            ingredients = mapOf(ResourceItem.ORE to 2, ResourceItem.WOOD to 1),
            description = "Melebur bijih besi menjadi batang besi."
        ),
        CraftingRecipe(
            id = "craft_iron_tools",
            output = ResourceItem.IRON_TOOLS,
            outputAmount = 1,
            ingredients = mapOf(ResourceItem.INGOT to 2, ResourceItem.PLANK to 2),
            description = "Perkakas besi berkualitas tinggi untuk semua pekerjaan."
        ),
        CraftingRecipe(
            id = "craft_mana_elixir",
            output = ResourceItem.MANA_ELIXIR,
            outputAmount = 1,
            ingredients = mapOf(ResourceItem.HERB to 1, ResourceItem.MANA_CRYSTAL to 1),
            description = "Menyuling herbal & kristal aether (+55 Mana, +32 HP)."
        )
    )
}
