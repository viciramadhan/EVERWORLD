package com.example.everworld.engine

import com.example.everworld.model.ArchitectState
import com.example.everworld.model.Building
import com.example.everworld.model.BuildingType
import com.example.everworld.model.ChronicleCategory
import com.example.everworld.model.ChronicleEntry
import com.example.everworld.model.CivilizationTier
import com.example.everworld.model.EverworldUiState
import com.example.everworld.model.GameFlowStage
import com.example.everworld.model.HeroBackground
import com.example.everworld.model.HeroProfile
import com.example.everworld.model.LifeStage
import com.example.everworld.model.MagicIntensity
import com.example.everworld.model.NpcAccessory
import com.example.everworld.model.NpcAppearance
import com.example.everworld.model.NpcEntity
import com.example.everworld.model.Occupation
import com.example.everworld.model.Personality
import com.example.everworld.model.PlayerState
import com.example.everworld.model.Quest
import com.example.everworld.model.ResourceItem
import com.example.everworld.model.ResourceNode
import com.example.everworld.model.ResourceNodeType
import com.example.everworld.model.RoadSegment
import com.example.everworld.model.SettlementEconomy
import com.example.everworld.model.SettlementRegion
import com.example.everworld.model.SocietyState
import com.example.everworld.model.WeatherType
import com.example.everworld.model.WorldConfig
import com.example.everworld.model.WorldEvolutionEra
import com.example.everworld.model.WorldTimeState
import com.example.everworld.model.WorldType
import kotlin.math.hypot
import kotlin.random.Random

object WorldSimulationFactory {

    fun createNewWorld(
        worldConfig: WorldConfig = WorldConfig(),
        heroProfile: HeroProfile = HeroProfile()
    ): EverworldUiState {
        TerrainEngine.configure(worldConfig)

        val regions = createRegions(worldConfig)
        val buildings = createInitialBuildings(worldConfig)
        val roads = createInitialRoads(buildings, worldConfig)
        val npcs = createInitialCitizens(buildings, worldConfig)
        val nodes = createWorldResources(buildings, worldConfig)
        val wildlife = EcologyEngine.spawnInitialWildlife(worldConfig, buildings)

        val (spawnX, spawnZ) = when (heroProfile.originRegionId) {
            "reg_oakhaven" -> -40f to 17f
            "reg_ironcrest" -> 52f to -13f
            "reg_aetherion" -> -2f to -41f
            else -> 0f to 0f
        }
        val spawnH = TerrainEngine.getSurfaceHeight(spawnX, spawnZ, roads)

        val starterInv = mutableMapOf(
            ResourceItem.WOOD to 6,
            ResourceItem.STONE to 4,
            ResourceItem.BREAD to 2,
            heroProfile.profession.starterTool to 1
        )
        var startCoins = 65
        var startXp = 0
        var maxStamina = 100f
        when (heroProfile.background) {
            HeroBackground.WANDERER -> maxStamina = 125f
            HeroBackground.ARTISAN -> {
                starterInv[ResourceItem.WOOD] = (starterInv[ResourceItem.WOOD] ?: 0) + 6
                starterInv[ResourceItem.STONE] = (starterInv[ResourceItem.STONE] ?: 0) + 4
                startXp = 25
            }
            HeroBackground.MERCHANT_HEIR -> startCoins += 85
            HeroBackground.ARCANE_SCHOLAR -> {
                starterInv[ResourceItem.MANA_CRYSTAL] = 3
                starterInv[ResourceItem.MANA_ELIXIR] = 1
            }
        }

        val player = PlayerState(
            x = spawnX,
            z = spawnZ,
            y = spawnH,
            stamina = maxStamina,
            maxStamina = maxStamina,
            coins = startCoins,
            xp = startXp,
            equippedTool = heroProfile.profession.starterTool,
            profile = heroProfile,
            inventory = starterInv,
            isGrounded = true
        )

        val tierDelta = when (worldConfig.civilizationTier) {
            CivilizationTier.FRONTIER_VILLAGE -> -6
            CivilizationTier.GROWING_SETTLEMENTS -> 0
            CivilizationTier.ANCIENT_REALMS -> 8
        }
        val treasuryBonus = when (worldConfig.civilizationTier) {
            CivilizationTier.FRONTIER_VILLAGE -> -40
            CivilizationTier.GROWING_SETTLEMENTS -> 0
            CivilizationTier.ANCIENT_REALMS -> 90
        }
        val initEra = TechAndPoliticsEngine.computeEvolutionEra(buildings, npcs.size, 44, 1, 0)

        val chronicle = listOf(
            ChronicleEntry(
                id = "chr_init_1",
                year = 1,
                day = 1,
                category = ChronicleCategory.FOUNDATION,
                title = "Fajar ${worldConfig.worldName}",
                detail = "${heroProfile.name} (${heroProfile.profession.displayName}) memulai perjalanan di era ${initEra.title}."
            ),
            ChronicleEntry(
                id = "chr_init_2",
                year = 1,
                day = 1,
                category = ChronicleCategory.ECONOMY,
                title = "Jaringan Permukiman Terhubung",
                detail = "Desa Everdale, Pelabuhan Oakhaven, dan Pos Ironcrest mulai bertukar sumber daya lewat jembatan barat."
            ),
            ChronicleEntry(
                id = "chr_init_3",
                year = 1,
                day = 1,
                category = ChronicleCategory.ECOLOGY,
                title = "Ekosistem Lembah Hidup",
                detail = "${wildlife.size} satwa liar & ${nodes.size} titik sumber daya tersebar di seluruh benua."
            )
        )

        return EverworldUiState(
            isLoaded = true,
            flowStage = GameFlowStage.TITLE_MENU,
            showTitleGate = true,
            hasExistingSave = false,
            worldConfig = worldConfig,
            time = WorldTimeState(minuteOfDay = 480f, day = 1, year = 1),
            weather = WeatherType.CERAH,
            windStrength = 0.25f,
            player = player,
            regions = regions,
            npcs = npcs,
            wildlife = wildlife,
            buildings = buildings,
            roads = roads,
            resourceNodes = nodes,
            economy = SettlementEconomy(
                foodSupply = (36 + tierDelta).coerceAtLeast(18),
                woodSupply = (18 + tierDelta).coerceAtLeast(10),
                stoneSupply = (14 + tierDelta / 2).coerceAtLeast(8),
                oreSupply = if (worldConfig.civilizationTier == CivilizationTier.ANCIENT_REALMS) 9 else 5,
                treasury = (130 + treasuryBonus).coerceAtLeast(50),
                prosperity = if (worldConfig.civilizationTier == CivilizationTier.ANCIENT_REALMS) 52 else 44,
                employmentRate = 100
            ),
            society = SocietyState(),
            discoveredRegionIds = setOf(heroProfile.originRegionId),
            evolutionEra = initEra,
            chronicle = chronicle,
            architect = ArchitectState(
                statusLabel = "Mengamati ${worldConfig.worldName} • Siap Evaluasi",
                eventLog = listOf(
                    "Desa Everdale dibangun di (18.0, 0.66, 0.0) beserta Pelabuhan Oakhaven & Pos Ironcrest.",
                    "Rumah Warga #1 terdeteksi butuh perbaikan struktur.",
                    "AI World Architect siap menjalankan siklus utilitas lokal."
                )
            ),
            quests = createInitialQuests()
        )
    }

    private fun createRegions(config: WorldConfig): List<SettlementRegion> {
        val base = mutableListOf(
            SettlementRegion("reg_everdale", "Desa Everdale", 18f, 0f, "Pertanian & Pertukangan", 46),
            SettlementRegion("reg_oakhaven", "Pelabuhan Oakhaven", -44f, 16f, "Perkayuan & Perikanan Sungai", 42),
            SettlementRegion("reg_ironcrest", "Pos Tambang Ironcrest", 58f, -14f, "Bijih Besi & Pandai Besi", 44)
        )
        if (config.worldType == WorldType.FANTASY || config.worldType == WorldType.HYBRID || config.civilizationTier == CivilizationTier.ANCIENT_REALMS) {
            base.add(SettlementRegion("reg_aetherion", "Benteng Aetherion", -2f, -48f, "Riset Kristal & Menara Aether", 48))
        }
        return base
    }

    private fun createInitialBuildings(config: WorldConfig): List<Building> {
        fun bld(
            id: String,
            type: BuildingType,
            name: String,
            x: Float,
            z: Float,
            regionId: String = "reg_everdale",
            needsRepair: Boolean = false,
            furniture: List<String> = emptyList()
        ) = Building(
            id = id,
            type = type,
            name = name,
            x = x,
            z = z,
            y = TerrainEngine.getHeight(x, z),
            regionId = regionId,
            needsRepair = needsRepair,
            condition = if (needsRepair) 52f else 100f,
            furniture = furniture
        )

        val list = mutableListOf(
            // Desa Everdale (Central)
            bld("bld_well", BuildingType.WELL, "Sumur Tengah Everdale", 18f, 0f, furniture = listOf("Ember Kayu", "Katrol Batu")),
            bld("bld_house_1", BuildingType.STARTER_HOUSE, "Rumah Warga #1 (Keluarga Ardi)", 12f, -6f, needsRepair = true, furniture = listOf("Tempat Tidur", "Perapian")),
            bld("bld_house_2", BuildingType.STARTER_HOUSE, "Rumah Warga #2 (Keluarga Sari)", 24f, -6f, furniture = listOf("Tempat Tidur", "Meja Makan")),
            bld("bld_house_3", BuildingType.STARTER_HOUSE, "Rumah Warga #3 (Wisma Pengrajin)", 25f, 6f, furniture = listOf("Tempat Tidur", "Rak Kayu")),
            bld("bld_farm_1", BuildingType.FARM, "Ladang Gandum Barat", 11f, 7f, furniture = listOf("Gudang Alat Tani")),
            bld("bld_market_1", BuildingType.MARKET, "Pasar Everdale", 18f, -10f, furniture = listOf("Kios Pangan", "Kios Material")),
            bld("bld_quarry_1", BuildingType.QUARRY, "Tambang Batu Timur", 34f, -3f, furniture = listOf("Katrol Tambang", "Kereta Batu")),

            // Pelabuhan Oakhaven (West River Settlement)
            bld("bld_oak_dock", BuildingType.DOCK, "Dermaga Sungai Oakhaven", -34f, 14f, regionId = "reg_oakhaven", furniture = listOf("Perahu Kayu", "Peti Ikan")),
            bld("bld_oak_house", BuildingType.STARTER_HOUSE, "Rumah Sungai Oakhaven", -44f, 16f, regionId = "reg_oakhaven", furniture = listOf("Tempat Tidur", "Jaring Ikan")),
            bld("bld_oak_shed", BuildingType.STORAGE_SHED, "Gudang Kayu Oakhaven", -48f, 22f, regionId = "reg_oakhaven", furniture = listOf("Tumpukan Papan")),

            // Pos Tambang Ironcrest (East Mountain Outpost)
            bld("bld_iron_forge", BuildingType.FORGE, "Pande Besi Ironcrest", 58f, -14f, regionId = "reg_ironcrest", furniture = listOf("Tungku Besi", "Paron Baja")),
            bld("bld_iron_house", BuildingType.STARTER_HOUSE, "Barak Penambang Ironcrest", 54f, -21f, regionId = "reg_ironcrest", furniture = listOf("Tempat Tidur", "Lentera Tambang"))
        )

        if (config.civilizationTier == CivilizationTier.ANCIENT_REALMS) {
            list.add(
                bld(
                    "bld_ancient_guard",
                    BuildingType.GUARDHOUSE,
                    "Benteng Penjaga Everdale",
                    28f,
                    -13f,
                    regionId = "reg_everdale",
                    furniture = listOf("Menara Batu", "Rak Perisai")
                )
            )
        }

        if (config.worldType == WorldType.FANTASY || config.worldType == WorldType.HYBRID || config.civilizationTier == CivilizationTier.ANCIENT_REALMS) {
            list.add(
                bld(
                    "bld_aether_spire",
                    BuildingType.AETHER_SPIRE,
                    "Menara Kristal Aetherion",
                    -2f,
                    -48f,
                    regionId = "reg_aetherion",
                    furniture = listOf("Inti Kristal", "Meja Astronomi")
                )
            )
        }
        return list
    }

    private fun createInitialRoads(buildings: List<Building>, config: WorldConfig): List<RoadSegment> {
        val well = buildings.first { it.id == "bld_well" }
        val roads = buildings.filter { it.regionId == "reg_everdale" && it.id != "bld_well" }.mapIndexed { idx, b ->
            RoadSegment(
                id = "road_init_$idx",
                x1 = well.x,
                z1 = well.z,
                x2 = b.x,
                z2 = b.z,
                width = 1.7f
            )
        }.toMutableList()

        // Main road from Hero Spawn (0,0) across river bridge to Everdale center
        roads.add(RoadSegment("road_spawn_bridge", -10f, 0f, well.x, well.z, width = 2.1f, isBridge = false))
        // River crossing bridge on west river (-28..-10)
        roads.add(RoadSegment("road_west_bridge", -28f, 0f, -10f, 0f, width = 2.6f, isBridge = true))
        // Interregional road to Oakhaven
        roads.add(RoadSegment("road_to_oakhaven", -28f, 0f, -44f, 16f, width = 1.9f, isBridge = false))
        // Interregional road from Quarry to Ironcrest Outpost
        roads.add(RoadSegment("road_to_ironcrest", 34f, -3f, 58f, -14f, width = 1.9f, isBridge = false))

        if (config.worldType == WorldType.FANTASY || config.worldType == WorldType.HYBRID || config.civilizationTier == CivilizationTier.ANCIENT_REALMS) {
            roads.add(RoadSegment("road_to_aetherion", well.x, well.z, -2f, -48f, width = 1.9f, isBridge = false))
        }
        return roads
    }

    private fun createInitialCitizens(buildings: List<Building>, config: WorldConfig): List<NpcEntity> {
        data class Seed(
            val id: String,
            val name: String,
            val age: Int,
            val gender: String,
            val stage: LifeStage,
            val personality: Personality,
            val occ: Occupation,
            val homeId: String,
            val hhId: String,
            val regionId: String = "reg_everdale",
            val isCaravan: Boolean = false,
            val partnerId: String? = null,
            val parents: List<String> = emptyList(),
            val children: List<String> = emptyList(),
            val skin: Long,
            val hair: Long
        )

        val allSeeds = listOf(
            // 10 Everdale core citizens
            Seed("npc_01", "Ardi", 34, "Laki-laki", LifeStage.ADULT, Personality.RAJIN, Occupation.FARMER, "bld_house_1", "hh_ardi", partnerId = "npc_02", children = listOf("npc_09"), skin = 0xFFD9A679, hair = 0xFF2B2118),
            Seed("npc_02", "Maya", 31, "Perempuan", LifeStage.ADULT, Personality.RAMAH, Occupation.MERCHANT, "bld_house_1", "hh_ardi", partnerId = "npc_01", children = listOf("npc_09"), skin = 0xFFE6BA95, hair = 0xFF3E2723),
            Seed("npc_03", "Budi", 39, "Laki-laki", LifeStage.ADULT, Personality.BERANI, Occupation.WOODCUTTER, "bld_house_2", "hh_sari", partnerId = "npc_04", children = listOf("npc_10"), skin = 0xFFC68B59, hair = 0xFF1F1A17),
            Seed("npc_04", "Sari", 36, "Perempuan", LifeStage.ADULT, Personality.BIJAKSANA, Occupation.FARMER, "bld_house_2", "hh_sari", partnerId = "npc_03", children = listOf("npc_10"), skin = 0xFFE8BE9E, hair = 0xFF4A2E20),
            Seed("npc_05", "Tono", 29, "Laki-laki", LifeStage.ADULT, Personality.RAJIN, Occupation.MINER, "bld_house_3", "hh_pengrajin", skin = 0xFFD29B6E, hair = 0xFF1E1E1E),
            Seed("npc_06", "Rina", 26, "Perempuan", LifeStage.ADULT, Personality.KREATIF, Occupation.BLACKSMITH, "bld_house_3", "hh_pengrajin", skin = 0xFFF0C9A6, hair = 0xFF5D3A1A),
            Seed("npc_07", "Jaka", 42, "Laki-laki", LifeStage.ADULT, Personality.BERANI, Occupation.GUARD, "bld_house_2", "hh_sari", skin = 0xFFC58A5E, hair = 0xFF2F2F2F),
            Seed("npc_08", "Lestari", 63, "Perempuan", LifeStage.ELDER, Personality.BIJAKSANA, Occupation.MERCHANT, "bld_house_1", "hh_ardi", isCaravan = true, skin = 0xFFDDB088, hair = 0xFFC7C7C7),
            Seed("npc_09", "Dito", 13, "Laki-laki", LifeStage.STUDENT, Personality.KREATIF, Occupation.STUDENT, "bld_house_1", "hh_ardi", parents = listOf("npc_01", "npc_02"), skin = 0xFFE0B18A, hair = 0xFF2E2219),
            Seed("npc_10", "Putri", 11, "Perempuan", LifeStage.STUDENT, Personality.RAMAH, Occupation.STUDENT, "bld_house_2", "hh_sari", parents = listOf("npc_03", "npc_04"), skin = 0xFFE7BD99, hair = 0xFF3A251B),

            // 3 Pelabuhan Oakhaven citizens
            Seed("npc_11", "Hendra", 37, "Laki-laki", LifeStage.ADULT, Personality.RAJIN, Occupation.WOODCUTTER, "bld_oak_house", "hh_oakhaven", regionId = "reg_oakhaven", skin = 0xFFC99062, hair = 0xFF251A14),
            Seed("npc_12", "Dewi", 33, "Perempuan", LifeStage.ADULT, Personality.RAMAH, Occupation.MERCHANT, "bld_oak_house", "hh_oakhaven", regionId = "reg_oakhaven", isCaravan = true, skin = 0xFFEAC29D, hair = 0xFF3E261C),
            Seed("npc_13", "Bagus", 28, "Laki-laki", LifeStage.ADULT, Personality.BERANI, Occupation.GUARD, "bld_oak_house", "hh_oakhaven", regionId = "reg_oakhaven", skin = 0xFFD69F72, hair = 0xFF1F1F1F),

            // 3 Pos Tambang Ironcrest citizens
            Seed("npc_14", "Guntur", 41, "Laki-laki", LifeStage.ADULT, Personality.BERANI, Occupation.BLACKSMITH, "bld_iron_house", "hh_ironcrest", regionId = "reg_ironcrest", skin = 0xFFC48655, hair = 0xFF2A2522),
            Seed("npc_15", "Sinta", 30, "Perempuan", LifeStage.ADULT, Personality.RAJIN, Occupation.MINER, "bld_iron_house", "hh_ironcrest", regionId = "reg_ironcrest", skin = 0xFFE2B58C, hair = 0xFF4B3022),
            Seed("npc_16", "Wawan", 35, "Laki-laki", LifeStage.ADULT, Personality.BIJAKSANA, Occupation.MINER, "bld_iron_house", "hh_ironcrest", regionId = "reg_ironcrest", skin = 0xFFD1996A, hair = 0xFF221C18)
        )
        val seeds = if (config.civilizationTier == CivilizationTier.FRONTIER_VILLAGE) allSeeds.take(10) else allSeeds

        return seeds.mapIndexed { idx, s ->
            val home = buildings.firstOrNull { it.id == s.homeId }
            val startX = (home?.x ?: TerrainEngine.VILLAGE_CENTER_X) + (idx % 3 - 1) * 1.4f
            val startZ = (home?.z ?: TerrainEngine.VILLAGE_CENTER_Z) + 2.2f
            val baseApp = NpcAppearance(
                skinColorHex = s.skin,
                hairColorHex = s.hair,
                outfitPrimaryHex = s.occ.primaryColorHex,
                outfitAccentHex = s.occ.accentColorHex,
                accessory = NpcAccessory.NONE
            )
            NpcEntity(
                id = s.id,
                name = s.name,
                ageYears = s.age,
                genderPresentation = s.gender,
                lifeStage = s.stage,
                personality = s.personality,
                occupation = s.occ,
                previousOccupation = s.occ,
                energy = 86f - (idx % 3) * 6f,
                hunger = 82f - (idx % 4) * 5f,
                social = 75f,
                happiness = 84f,
                coins = 25 + idx * 4,
                skillLevel = if (s.stage == LifeStage.ADULT) 2 else 1,
                householdId = s.hhId,
                homeBuildingId = s.homeId,
                homeRegionId = s.regionId,
                isCaravan = s.isCaravan,
                partnerId = s.partnerId,
                parentIds = s.parents,
                childrenIds = s.children,
                x = startX,
                z = startZ,
                y = TerrainEngine.getHeight(startX, startZ),
                targetX = startX,
                targetZ = startZ,
                currentAction = if (s.isCaravan) "Menyiapkan Karavan Dagang" else "Memulai Aktivitas Pagi",
                workSpotX = startX,
                workSpotZ = startZ,
                appearance = NpcLifeSimulator.appearanceForOccupation(baseApp, s.occ, s.stage),
                memoryLog = listOf("Tinggal di ${home?.name ?: "Desa Everdale"} sebagai ${s.occ.displayName}.")
            )
        }
    }

    private fun createWorldResources(buildings: List<Building>, config: WorldConfig): List<ResourceNode> {
        val rng = Random(47201)
        val nodes = mutableListOf<ResourceNode>()

        fun tryPlace(type: ResourceNodeType, x: Float, z: Float, idx: Int, scale: Float = 1f): Boolean {
            val h = TerrainEngine.getHeight(x, z)
            if (h < TerrainEngine.WATER_LEVEL + 0.45f) return false
            if (hypot(x - TerrainEngine.VILLAGE_CENTER_X, z - TerrainEngine.VILLAGE_CENTER_Z) < 16f) return false
            if (hypot(x - (-44f), z - 16f) < 11f) return false
            if (hypot(x - 58f, z - (-14f)) < 11f) return false
            if (hypot(x - (-2f), z - (-48f)) < 10f) return false
            if (hypot(x, z) < 5.5f) return false
            if (buildings.any { hypot(x - it.x, z - it.z) < 5.5f }) return false
            nodes.add(
                ResourceNode(
                    id = "res_${type.name.lowercase()}_$idx",
                    type = type,
                    x = x,
                    z = z,
                    y = h,
                    remaining = type.maxAmount,
                    scale = scale
                )
            )
            return true
        }

        var placedTrees = 0
        var attempts = 0
        while (placedTrees < 150 && attempts < 1400) {
            attempts++
            val x = rng.nextFloat() * 170f - 75f
            val z = rng.nextFloat() * 170f - 85f
            if (tryPlace(ResourceNodeType.TREE, x, z, placedTrees, 0.85f + rng.nextFloat() * 0.45f)) {
                placedTrees++
            }
        }

        var placedShrubs = 0
        attempts = 0
        while (placedShrubs < 230 && attempts < 1600) {
            attempts++
            val x = rng.nextFloat() * 165f - 72f
            val z = rng.nextFloat() * 165f - 82f
            val type = if (placedShrubs % 5 == 0) ResourceNodeType.HERB_PATCH else ResourceNodeType.SHRUB
            if (tryPlace(type, x, z, placedShrubs, 0.8f + rng.nextFloat() * 0.4f)) {
                placedShrubs++
            }
        }

        var placedRocks = 0
        attempts = 0
        while (placedRocks < 145 && attempts < 1400) {
            attempts++
            val x = if (placedRocks < 45) 26f + rng.nextFloat() * 58f else rng.nextFloat() * 165f - 70f
            val z = rng.nextFloat() * 155f - 78f
            val type = when {
                placedRocks < 4 -> ResourceNodeType.CAVE_ENTRANCE
                placedRocks % 4 == 0 -> ResourceNodeType.ORE_VEIN
                else -> ResourceNodeType.STONE_ROCK
            }
            if (tryPlace(type, x, z, placedRocks, 0.9f + rng.nextFloat() * 0.5f)) {
                placedRocks++
            }
        }

        if (config.worldType != WorldType.REALISTIC && config.magicRule != MagicIntensity.LOW) {
            val manaTarget = (18 * config.magicRule.multiplier).toInt().coerceAtLeast(8)
            var placedMana = 0
            attempts = 0
            while (placedMana < manaTarget && attempts < 500) {
                attempts++
                val x = rng.nextFloat() * 150f - 65f
                val z = rng.nextFloat() * 150f - 75f
                if (tryPlace(ResourceNodeType.MANA_SHARD, x, z, placedMana, 0.9f + rng.nextFloat() * 0.4f)) {
                    placedMana++
                }
            }
        }

        val guaranteed = mutableListOf(
            ResourceNode("res_near_tree_1", ResourceNodeType.TREE, -4.5f, -5.0f, TerrainEngine.getHeight(-4.5f, -5.0f), 4, scale = 1.1f),
            ResourceNode("res_near_tree_2", ResourceNodeType.TREE, 5.5f, -7.5f, TerrainEngine.getHeight(5.5f, -7.5f), 4, scale = 1.0f),
            ResourceNode("res_near_rock_1", ResourceNodeType.STONE_ROCK, 6.0f, 5.2f, TerrainEngine.getHeight(6.0f, 5.2f), 4, scale = 1.05f),
            ResourceNode("res_near_berry_1", ResourceNodeType.SHRUB, -3.5f, 4.5f, TerrainEngine.getHeight(-3.5f, 4.5f), 3, scale = 1.0f),
            ResourceNode("res_east_cave", ResourceNodeType.CAVE_ENTRANCE, 44f, 6f, TerrainEngine.getHeight(44f, 6f), 6, scale = 1.35f),
            ResourceNode("res_ironcrest_cave", ResourceNodeType.CAVE_ENTRANCE, 68f, -10f, TerrainEngine.getHeight(68f, -10f), 6, scale = 1.4f)
        )
        if (config.worldType != WorldType.REALISTIC) {
            guaranteed.add(
                ResourceNode("res_near_mana_1", ResourceNodeType.MANA_SHARD, 7.5f, -14.5f, TerrainEngine.getHeight(7.5f, -14.5f), 3, scale = 1.15f)
            )
        }

        return guaranteed + nodes
    }

    private fun createInitialQuests(): List<Quest> = listOf(
        Quest(
            id = "q_visit_everdale",
            title = "Kunjungi Desa Everdale",
            description = "Jelajahi ke timur menuju Sumur Tengah Desa Everdale.",
            targetCount = 1,
            currentCount = 0,
            rewardCoins = 25,
            rewardXp = 30
        ),
        Quest(
            id = "q_visit_oakhaven",
            title = "Seberangi Jembatan ke Oakhaven",
            description = "Lewati jembatan sungai barat menuju Pelabuhan Oakhaven (-44, 16).",
            targetCount = 1,
            currentCount = 0,
            rewardCoins = 45,
            rewardXp = 55
        ),
        Quest(
            id = "q_visit_ironcrest",
            title = "Ekspedisi Tambang Ironcrest",
            description = "Jelajahi pegunungan timur menuju Pos Tambang Ironcrest (58, -14).",
            targetCount = 1,
            currentCount = 0,
            rewardCoins = 55,
            rewardXp = 65
        ),
        Quest(
            id = "q_gather_resources",
            title = "Kumpulkan Sumber Daya Alam",
            description = "Tebang pohon, petik buah, atau tambang batu sebanyak 5 kali.",
            targetCount = 5,
            currentCount = 0,
            rewardCoins = 40,
            rewardXp = 45
        ),
        Quest(
            id = "q_craft_item",
            title = "Rakit Peralatan atau Papan",
            description = "Gunakan menu Rakit untuk membuat papan, roti, atau perkakas.",
            targetCount = 1,
            currentCount = 0,
            rewardCoins = 30,
            rewardXp = 35
        ),
        Quest(
            id = "q_trade_market",
            title = "Niaga di Pasar Everdale",
            description = "Jual atau beli barang di Pasar Everdale bersama pedagang desa.",
            targetCount = 1,
            currentCount = 0,
            rewardCoins = 35,
            rewardXp = 40
        ),
        Quest(
            id = "q_build_structure",
            title = "Dirikan Bangunan Pertamamu",
            description = "Masuk ke mode Bangun dan tempatkan Api Unggun, Pondok, atau Gudang.",
            targetCount = 1,
            currentCount = 0,
            rewardCoins = 60,
            rewardXp = 70
        )
    )
}
