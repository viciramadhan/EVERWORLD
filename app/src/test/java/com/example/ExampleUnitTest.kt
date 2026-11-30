package com.example

import com.example.everworld.engine.AiWorldArchitectEngine
import com.example.everworld.engine.EcologyEngine
import com.example.everworld.engine.EconomyEngine
import com.example.everworld.engine.NavigationEngine
import com.example.everworld.engine.NpcLifeSimulator
import com.example.everworld.engine.ObjectRepairEngine
import com.example.everworld.engine.TechAndPoliticsEngine
import com.example.everworld.engine.TerrainEngine
import com.example.everworld.engine.WorldSimulationFactory
import com.example.everworld.model.Building
import com.example.everworld.model.BuildingType
import com.example.everworld.model.CivilizationTier
import com.example.everworld.model.GameTechTree
import com.example.everworld.model.GraphicsQualityPreset
import com.example.everworld.model.HeroAttireStyle
import com.example.everworld.model.HeroBackground
import com.example.everworld.model.HeroBodyBuild
import com.example.everworld.model.HeroFacePreset
import com.example.everworld.model.HeroHairStyle
import com.example.everworld.model.HeroProfession
import com.example.everworld.model.HeroProfile
import com.example.everworld.model.MagicIntensity
import com.example.everworld.model.NpcLodTier
import com.example.everworld.model.Occupation
import com.example.everworld.model.ResourceItem
import com.example.everworld.model.ResourceNodeType
import com.example.everworld.model.VillagePolicy
import com.example.everworld.model.WeatherType
import com.example.everworld.model.WildlifeEntity
import com.example.everworld.model.WildlifeKind
import com.example.everworld.model.WorldConfig
import com.example.everworld.model.WorldEvolutionEra
import com.example.everworld.model.WorldType
import kotlin.math.abs
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

class ExampleUnitTest {

    @Test
    fun terrainWaterLevelAndEverdalePlateauAreCalibrated() {
        assertEquals(-2.25f, TerrainEngine.WATER_LEVEL, 0.001f)
        val everdaleH = TerrainEngine.getHeight(18f, 0f)
        assertEquals(0.66f, everdaleH, 0.05f)
        assertFalse(TerrainEngine.isWater(18f, 0f))
        assertTrue(TerrainEngine.isWater(-20f, 0f))
    }

    @Test
    fun surfaceHeightOnBridgeRemainsWalkableAboveWaterLevel() {
        val world = WorldSimulationFactory.createNewWorld()
        val bridge = world.roads.firstOrNull { it.isBridge }
        assertNotNull(bridge)
        val midX = (bridge!!.x1 + bridge.x2) * 0.5f
        val midZ = (bridge.z1 + bridge.z2) * 0.5f
        assertTrue(TerrainEngine.isWater(midX, midZ))
        val surfaceY = TerrainEngine.getSurfaceHeight(midX, midZ, world.roads)
        assertTrue(surfaceY > TerrainEngine.WATER_LEVEL + 0.5f)
    }

    @Test
    fun aiWorldArchitectRepairsStarterHouseAndBuildsWorkshopWithCrew() {
        val world = WorldSimulationFactory.createNewWorld()
        val house1Before = world.buildings.first { it.id == "bld_house_1" }
        assertTrue(house1Before.needsRepair)

        // Step 1: Repair Starter House #1 (spends 3 wood + 1 stone)
        val step1 = AiWorldArchitectEngine.step(
            architect = world.architect,
            buildings = world.buildings,
            roads = world.roads,
            npcs = world.npcs,
            resourceNodes = world.resourceNodes,
            economy = world.economy,
            dtSeconds = 1f,
            forceEvaluate = true
        )
        val house1After = step1.buildings.first { it.id == "bld_house_1" }
        assertFalse(house1After.needsRepair)
        assertTrue(house1After.isRepaired)
        assertEquals(world.economy.woodSupply - 3, step1.economy.woodSupply)
        assertEquals(world.economy.stoneSupply - 1, step1.economy.stoneSupply)

        // Step 2: Plan & start Workshop construction (8 wood + 6 stone, recruits 2 builders)
        val step2 = AiWorldArchitectEngine.step(
            architect = step1.architect,
            buildings = step1.buildings,
            roads = step1.roads,
            npcs = step1.npcs,
            resourceNodes = world.resourceNodes,
            economy = step1.economy,
            dtSeconds = 1f,
            forceEvaluate = true
        )
        val proj = step2.architect.activeProject
        assertNotNull(proj)
        assertEquals(BuildingType.WORKSHOP, proj!!.buildingType)
        assertEquals(2, proj.assignedWorkerIds.size)
        assertEquals(2, step2.npcs.count { it.occupation == Occupation.BUILDER })

        // Step 3: Advance project until Workshop completes and verify workers restored
        var cur = step2
        var guard = 0
        while (cur.architect.activeProject != null && guard < 20) {
            guard++
            cur = AiWorldArchitectEngine.step(
                architect = cur.architect,
                buildings = cur.buildings,
                roads = cur.roads,
                npcs = cur.npcs,
                resourceNodes = world.resourceNodes,
                economy = cur.economy,
                dtSeconds = 1.5f
            )
        }
        assertTrue(cur.buildings.any { it.type == BuildingType.WORKSHOP })
        assertTrue(cur.npcs.none { it.occupation == Occupation.BUILDER })
    }

    @Test
    fun npcsShelterDuringThunderstorm() {
        val world = WorldSimulationFactory.createNewWorld()
        val stormTick = NpcLifeSimulator.stepNpcs(
            npcs = world.npcs,
            buildings = world.buildings,
            roads = world.roads,
            regions = world.regions,
            economy = world.economy,
            time = world.time.copy(minuteOfDay = 600f),
            weather = WeatherType.BADAI_PETIR,
            activeProject = null,
            dtSeconds = 1f,
            gameMinutesElapsed = 10f,
            dayRolledOver = false,
            rng = Random(42)
        )
        assertTrue(stormTick.npcs.any { it.currentAction.contains("Berteduh") })
    }

    @Test
    fun worldFactoryInitializesThreeRegionsSixteenCitizensAndLodTiers() {
        val world = WorldSimulationFactory.createNewWorld()
        assertEquals(3, world.regions.size)
        assertEquals(16, world.npcs.size)
        assertEquals(2, world.npcs.count { it.isCaravan })
        assertEquals(7, world.quests.size)
        assertTrue("reg_everdale" in world.discoveredRegionIds)

        val stepped = NpcLifeSimulator.stepNpcs(
            npcs = world.npcs,
            buildings = world.buildings,
            roads = world.roads,
            regions = world.regions,
            economy = world.economy,
            time = world.time,
            weather = WeatherType.CERAH,
            activeProject = null,
            playerX = 18f,
            playerZ = 0f,
            dtSeconds = 0.5f,
            gameMinutesElapsed = 1f,
            dayRolledOver = false,
            rng = Random(7)
        )
        assertTrue(stepped.npcs.any { it.lodTier == NpcLodTier.FULL })
        assertTrue(stepped.npcs.any { it.lodTier == NpcLodTier.BACKGROUND })
    }

    @Test
    fun civilizationTiersDifferentiateFrontierAndAncientRealms() {
        val frontier = WorldSimulationFactory.createNewWorld(
            WorldConfig(civilizationTier = CivilizationTier.FRONTIER_VILLAGE)
        )
        val ancient = WorldSimulationFactory.createNewWorld(
            WorldConfig(civilizationTier = CivilizationTier.ANCIENT_REALMS)
        )
        assertTrue(ancient.economy.treasury > frontier.economy.treasury)
        assertTrue(ancient.buildings.size > frontier.buildings.size)
        assertTrue(ancient.npcs.size > frontier.npcs.size)
        assertTrue(ancient.buildings.any { it.type == BuildingType.GUARDHOUSE })
    }

    @Test
    fun navigationEngineFindsBridgePathAcrossRiverAndAvoidsObstacles() {
        val world = WorldSimulationFactory.createNewWorld()
        val path = NavigationEngine.findPath(
            startX = -32f,
            startZ = 4f,
            goalX = 18f,
            goalZ = 0f,
            buildings = world.buildings,
            roads = world.roads
        )
        assertTrue(path.size >= 2)
        assertEquals(18f, path.last().first, 0.01f)
        assertEquals(0f, path.last().second, 0.01f)
    }

    @Test
    fun objectRepairEngineAppliesWeatherWearWithWatchPatrolReductionAndCompletesRepair() {
        val world = WorldSimulationFactory.createNewWorld()
        val house2 = world.buildings.first { it.id == "bld_house_2" }
        val wornNormal = ObjectRepairEngine.applyWeatherWear(
            buildings = listOf(house2),
            weather = WeatherType.BADAI_PETIR,
            gameMinutesElapsed = 1200f,
            policy = VillagePolicy.BALANCED_CHARTER
        ).first()
        val wornPatrol = ObjectRepairEngine.applyWeatherWear(
            buildings = listOf(house2),
            weather = WeatherType.BADAI_PETIR,
            gameMinutesElapsed = 1200f,
            policy = VillagePolicy.WATCH_PATROL
        ).first()

        assertTrue(wornNormal.condition < 65f)
        assertTrue(wornNormal.needsRepair)
        assertTrue(wornPatrol.condition > wornNormal.condition)

        val repaired = ObjectRepairEngine.validateAndCompleteRepair(wornNormal)
        assertEquals(100f, repaired.condition, 0.01f)
        assertFalse(repaired.needsRepair)
        assertTrue(repaired.isRepaired)
    }

    @Test
    fun economyEngineUpdatesDynamicMarketPricesAndCaravanProfit() {
        val world = WorldSimulationFactory.createNewWorld()
        val scarceEcon = world.economy.copy(foodSupply = 8, oreSupply = 2)
        val (updatedEcon, updatedRegions) = EconomyEngine.updateSettlementEconomy(
            economy = scarceEcon,
            npcs = world.npcs,
            buildings = world.buildings,
            regions = world.regions
        )
        assertEquals(6, updatedEcon.marketPrices[ResourceItem.WHEAT])
        assertEquals(15, updatedEcon.marketPrices[ResourceItem.ORE])
        assertTrue(updatedEcon.employmentRate > 0)
        assertEquals(3, updatedRegions.size)

        val afterCaravan = EconomyEngine.processCaravanTrade(
            economy = updatedEcon,
            caravanName = "Dewi",
            regionName = "Pos Tambang Ironcrest"
        )
        assertEquals(updatedEcon.treasury + 14, afterCaravan.treasury)
        assertEquals(updatedEcon.oreSupply + 2, afterCaravan.oreSupply)
        assertTrue(afterCaravan.tradeHistory.last().contains("Dewi"))
    }

    @Test
    fun worldConfigAndHeroProfileApplyFantasyRegionAndStarterPerks() {
        val fantasyConfig = WorldConfig(
            worldName = "Aethervale",
            worldType = WorldType.FANTASY,
            magicRule = MagicIntensity.HIGH
        )
        val scholarHero = HeroProfile(
            name = "Lyra",
            background = HeroBackground.ARCANE_SCHOLAR,
            profession = HeroProfession.MAGE_ALCHEMIST,
            facePreset = HeroFacePreset.MYSTIC,
            hairStyle = HeroHairStyle.LONG_FLOW,
            bodyBuild = HeroBodyBuild.SLIM,
            attireStyle = HeroAttireStyle.ARCANE_ROBE
        )
        val world = WorldSimulationFactory.createNewWorld(fantasyConfig, scholarHero)

        assertTrue(world.regions.any { it.id == "reg_aetherion" })
        assertTrue(world.buildings.any { it.type == BuildingType.AETHER_SPIRE })
        assertTrue(world.resourceNodes.any { it.type == ResourceNodeType.MANA_SHARD })
        assertTrue(world.wildlife.any { it.kind == WildlifeKind.SPIRIT_WISP })
        assertEquals(ResourceItem.IRON_TOOLS, world.player.equippedTool)
        assertTrue((world.player.inventory[ResourceItem.MANA_CRYSTAL] ?: 0) >= 3)
        assertTrue((world.player.inventory[ResourceItem.MANA_ELIXIR] ?: 0) >= 1)
        assertEquals(HeroAttireStyle.ARCANE_ROBE, world.player.profile.attireStyle)
        assertTrue(GraphicsQualityPreset.ULTRA.terrainRadius > GraphicsQualityPreset.MOBILE.terrainRadius)
    }

    @Test
    fun techAndPoliticsEngineUnlocksTechAppliesArcanePatronageDiscountAndComputesEras() {
        val base = WorldSimulationFactory.createNewWorld()
        val richState = base.copy(
            player = base.player.copy(
                coins = 200,
                inventory = base.player.inventory + mapOf(
                    ResourceItem.ORE to 10,
                    ResourceItem.MANA_CRYSTAL to 5
                )
            )
        )
        val patronState = TechAndPoliticsEngine.enactPolicy(richState, VillagePolicy.ARCANE_PATRONAGE)
        assertEquals(VillagePolicy.ARCANE_PATRONAGE, patronState.society.activePolicy)

        val irrigationTech = GameTechTree.all.first { it.id == "tech_irrigation" }
        val expectedDiscountedCost = (irrigationTech.coinCost * 0.85f).toInt().coerceAtLeast(1)
        val afterTech = TechAndPoliticsEngine.researchTechnology(patronState, irrigationTech)
        assertTrue("tech_irrigation" in afterTech.unlockedTechIds)
        assertEquals(200 - expectedDiscountedCost, afterTech.player.coins)

        val afterPolicy = TechAndPoliticsEngine.enactPolicy(afterTech, VillagePolicy.TAX_RELIEF)
        assertEquals(VillagePolicy.TAX_RELIEF, afterPolicy.society.activePolicy)
        assertEquals(3, afterPolicy.society.taxRatePct)

        assertEquals(
            WorldEvolutionEra.SMALL_VILLAGE,
            TechAndPoliticsEngine.computeEvolutionEra(base.buildings, 16, 40, year = 1, unlockedTechCount = 0)
        )
        assertEquals(
            WorldEvolutionEra.GROWING_TOWN,
            TechAndPoliticsEngine.computeEvolutionEra(base.buildings, 17, 52, year = 10, unlockedTechCount = 2)
        )
        assertEquals(
            WorldEvolutionEra.THRIVING_CITY,
            TechAndPoliticsEngine.computeEvolutionEra(
                List(18) { base.buildings.first() },
                population = 21,
                prosperity = 75,
                year = 50,
                unlockedTechCount = 5
            )
        )
    }

    @Test
    fun ecologyEngineStepsWildlifeWithinBounds() {
        val world = WorldSimulationFactory.createNewWorld()
        val stepped = EcologyEngine.stepWildlife(
            wildlife = world.wildlife,
            buildings = world.buildings,
            playerX = 18f,
            playerZ = 0f,
            playerSprinting = true,
            weather = WeatherType.CERAH,
            dtSeconds = 1.0f,
            rng = Random(99)
        )
        assertEquals(world.wildlife.size, stepped.size)
        assertTrue(stepped.all { it.x in -80f..80f && it.z in -80f..80f })
    }

    @Test
    fun wandererBackgroundPreserves125MaxStamina() {
        val wandererWorld = WorldSimulationFactory.createNewWorld(
            heroProfile = HeroProfile(name = "Kael", background = HeroBackground.WANDERER)
        )
        assertEquals(125f, wandererWorld.player.maxStamina, 0.01f)
        assertEquals(125f, wandererWorld.player.stamina, 0.01f)
    }

    @Test
    fun terrainRotatedBuildingObbDetectsRotatedFootprintAccurately() {
        val house = Building(
            id = "test_rot",
            type = BuildingType.FARM, // width 6.4, depth 5.4
            name = "Ladang Putar",
            x = 18f,
            z = 0f,
            y = 0.66f,
            rotationDeg = 90f
        )
        // Rotated 90 deg: X half-extent becomes depth/2 = 2.7, Z half-extent becomes width/2 = 3.2
        assertFalse(TerrainEngine.isPointInsideBuilding(18f + 3.0f, 0f, house))
        assertTrue(TerrainEngine.isPointInsideBuilding(18f, 3.0f, house))
    }

    @Test
    fun navigationEngineConnectsOakhavenToIroncrestAcrossBridge() {
        val world = WorldSimulationFactory.createNewWorld()
        val path = NavigationEngine.findPath(
            startX = -44f,
            startZ = 16f,
            goalX = 58f,
            goalZ = -14f,
            buildings = world.buildings,
            roads = world.roads
        )
        assertTrue(path.size >= 3)
        assertEquals(58f, path.last().first, 0.01f)
        assertEquals(-14f, path.last().second, 0.01f)
    }

    @Test
    fun ecologyEngineStealthCrouchPreventsDeerFleeingAtFourMeters() {
        val deer = WildlifeEntity(
            id = "deer_test",
            kind = WildlifeKind.DEER,
            x = 4f,
            z = 0f,
            y = TerrainEngine.getHeight(4f, 0f),
            targetX = 12f,
            targetZ = 0f
        )
        val crouched = EcologyEngine.stepWildlife(
            wildlife = listOf(deer),
            buildings = emptyList(),
            playerX = 0f,
            playerZ = 0f,
            playerSprinting = false,
            playerCrouching = true,
            weather = WeatherType.CERAH,
            dtSeconds = 0.5f,
            rng = Random(123)
        ).first()
        val sprinting = EcologyEngine.stepWildlife(
            wildlife = listOf(deer),
            buildings = emptyList(),
            playerX = 0f,
            playerZ = 0f,
            playerSprinting = true,
            playerCrouching = false,
            weather = WeatherType.CERAH,
            dtSeconds = 0.5f,
            rng = Random(123)
        ).first()
        assertEquals(12f, crouched.targetX, 0.01f)
        assertTrue(sprinting.targetX > 16f)
    }

    @Test
    fun aiWorldArchitectPlansInnAndAetherSpireWhenUnlocked() {
        val base = WorldSimulationFactory.createNewWorld()
        val repairedHouse1 = ObjectRepairEngine.validateAndCompleteRepair(base.buildings.first { it.id == "bld_house_1" })
        val seededBuildings = base.buildings.map { if (it.id == "bld_house_1") repairedHouse1 else it } + listOf(
            Building("b_ws", BuildingType.WORKSHOP, "Bengkel Kerja Lv.2", 10f, 10f, 0.66f, level = 2),
            Building("b_lt", BuildingType.LANTERN_POST, "Lentera", 15f, 8f, 0.66f),
            Building("b_gr", BuildingType.GRANARY, "Lumbung", 25f, 8f, 0.66f),
            Building("b_gh", BuildingType.GUARDHOUSE, "Pos Penjaga", 26f, -8f, 0.66f)
        )
        val richEconomy = base.economy.copy(woodSupply = 60, stoneSupply = 60, prosperity = 70)

        val innStep = AiWorldArchitectEngine.step(
            architect = base.architect,
            buildings = seededBuildings,
            roads = base.roads,
            npcs = base.npcs,
            resourceNodes = base.resourceNodes,
            economy = richEconomy,
            dtSeconds = 1f,
            forceEvaluate = true
        )
        assertEquals(BuildingType.INN, innStep.architect.activeProject?.buildingType)

        val withInn = seededBuildings + Building("b_inn", BuildingType.INN, "Penginapan", 10f, -10f, 0.66f)
        val spireStep = AiWorldArchitectEngine.step(
            architect = base.architect,
            buildings = withInn,
            roads = base.roads,
            npcs = base.npcs,
            resourceNodes = base.resourceNodes,
            economy = richEconomy,
            dtSeconds = 1f,
            forceEvaluate = true,
            unlockedTechIds = setOf("tech_aether_spire")
        )
        assertEquals(BuildingType.AETHER_SPIRE, spireStep.architect.activeProject?.buildingType)
    }

    @Test
    fun npcLifeSimulatorUpdatesFacingDegAndRoutesBackgroundCaravanViaBridge() {
        val world = WorldSimulationFactory.createNewWorld()
        val westCaravan = world.npcs.first { it.isCaravan }.copy(
            x = -34f,
            z = 14f,
            caravanRouteIndex = 0, // Next stop: Everdale market around (18, -10)
            facingDeg = 0f
        )
        val res = NpcLifeSimulator.stepNpcs(
            npcs = listOf(westCaravan),
            buildings = world.buildings,
            roads = world.roads,
            regions = world.regions,
            economy = world.economy,
            time = world.time.copy(minuteOfDay = 600f),
            weather = WeatherType.CERAH,
            activeProject = null,
            playerX = 75f, // Force BACKGROUND LOD tier (>54m away)
            playerZ = 75f,
            dtSeconds = 1.0f,
            gameMinutesElapsed = 2f,
            dayRolledOver = false,
            rng = Random(5)
        )
        val updatedCaravan = res.npcs.first()
        assertEquals(NpcLodTier.BACKGROUND, updatedCaravan.lodTier)
        assertTrue(abs(updatedCaravan.facingDeg) > 1f)
        // Must steer toward west bridge z≈0 instead of straight diagonal to market z=-10
        assertTrue(updatedCaravan.z < 14f)
        assertTrue(updatedCaravan.x > -34f)
    }
}

