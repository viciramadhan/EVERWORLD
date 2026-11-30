package com.example.everworld.data

import android.content.Context
import com.example.everworld.engine.AiWorldArchitectEngine
import com.example.everworld.engine.EcologyEngine
import com.example.everworld.engine.NpcLifeSimulator
import com.example.everworld.engine.ObjectRepairEngine
import com.example.everworld.engine.TechAndPoliticsEngine
import com.example.everworld.engine.TerrainEngine
import com.example.everworld.engine.WorldSimulationFactory
import com.example.everworld.model.ArchitectState
import com.example.everworld.model.Building
import com.example.everworld.model.BuildingType
import com.example.everworld.model.ChronicleCategory
import com.example.everworld.model.ChronicleEntry
import com.example.everworld.model.CivilizationTier
import com.example.everworld.model.ConstructionProject
import com.example.everworld.model.ConstructionStage
import com.example.everworld.model.EnvironmentPreset
import com.example.everworld.model.EverworldUiState
import com.example.everworld.model.GraphicsQualityPreset
import com.example.everworld.model.HeroAttireStyle
import com.example.everworld.model.HeroBackground
import com.example.everworld.model.HeroBodyBuild
import com.example.everworld.model.HeroFacePreset
import com.example.everworld.model.HeroGender
import com.example.everworld.model.HeroHairStyle
import com.example.everworld.model.HeroProfession
import com.example.everworld.model.HeroProfile
import com.example.everworld.model.HeroTrait
import com.example.everworld.model.LifeStage
import com.example.everworld.model.MagicIntensity
import com.example.everworld.model.NpcAccessory
import com.example.everworld.model.NpcAppearance
import com.example.everworld.model.NpcEntity
import com.example.everworld.model.Occupation
import com.example.everworld.model.OfflineSimulationSummary
import com.example.everworld.model.Personality
import com.example.everworld.model.PlayerState
import com.example.everworld.model.ResourceItem
import com.example.everworld.model.RoadSegment
import com.example.everworld.model.Season
import com.example.everworld.model.SettlementEconomy
import com.example.everworld.model.SettlementRegion
import com.example.everworld.model.SocietyState
import com.example.everworld.model.VillagePolicy
import com.example.everworld.model.WeatherIntensity
import com.example.everworld.model.WeatherType
import com.example.everworld.model.WildlifeEntity
import com.example.everworld.model.WildlifeKind
import com.example.everworld.model.WorldConfig
import com.example.everworld.model.WorldTimeState
import com.example.everworld.model.WorldType
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.random.Random

/**
 * Versioned atomic save/load repository with backup recovery (.bak) and
 * bounded offline simulation catch-up (max 24 game hours).
 */
class SaveRepository(private val filesDir: File) {

    constructor(context: Context) : this(context.filesDir)

    companion object {
        const val SCHEMA_VERSION = 5
        private const val WORLD_SAVE_NAME = "everworld_world_save.json"
        private const val ARCHITECT_SAVE_NAME = "everworld_world_architect.json"
        private const val MAX_OFFLINE_GAME_HOURS = 24
    }

    private val ioLock = Any()

    private val worldFile: File get() = File(filesDir, WORLD_SAVE_NAME)
    private val worldBackupFile: File get() = File(filesDir, "$WORLD_SAVE_NAME.bak")
    private val architectFile: File get() = File(filesDir, ARCHITECT_SAVE_NAME)
    private val architectBackupFile: File get() = File(filesDir, "$ARCHITECT_SAVE_NAME.bak")

    fun hasSavedWorld(): Boolean = synchronized(ioLock) { worldFile.exists() || worldBackupFile.exists() }

    fun saveWorld(state: EverworldUiState, nowMillis: Long = System.currentTimeMillis()): Boolean = synchronized(ioLock) {
        return@synchronized try {
            if (!filesDir.exists()) filesDir.mkdirs()

            val worldJson = serializeWorld(state, nowMillis)
            val architectJson = serializeArchitect(state.architect)

            writeAtomicallyWithBackup(worldFile, worldBackupFile, worldJson.toString(2))
            writeAtomicallyWithBackup(architectFile, architectBackupFile, architectJson.toString(2))
            true
        } catch (_: Exception) {
            false
        }
    }

    fun loadWorldWithOfflineCatchup(nowMillis: Long = System.currentTimeMillis()): EverworldUiState? = synchronized(ioLock) {
        val loaded = readWithFallback(worldFile, worldBackupFile) ?: return@synchronized null
        val loadedArch = readWithFallback(architectFile, architectBackupFile)

        var state = deserializeWorld(loaded, loadedArch)
        val savedAt = loaded.optLong("savedAtMillis", nowMillis)
        val elapsedMillis = (nowMillis - savedAt).coerceAtLeast(0L)

        val rawGameHours = ((elapsedMillis / 30_000L).toInt()).coerceIn(0, MAX_OFFLINE_GAME_HOURS)
        if (rawGameHours > 0) {
            state = runBoundedOfflineCatchup(state, rawGameHours)
        }
        return@synchronized state.copy(isLoaded = true, hasExistingSave = true)
    }

    fun deleteSaves() = synchronized(ioLock) {
        listOf(worldFile, worldBackupFile, architectFile, architectBackupFile).forEach {
            if (it.exists()) it.delete()
        }
    }

    fun runBoundedOfflineCatchup(initial: EverworldUiState, gameHours: Int): EverworldUiState {
        val boundedHours = gameHours.coerceIn(1, MAX_OFFLINE_GAME_HOURS)
        var state = initial
        val startFood = state.economy.foodSupply
        val startWood = state.economy.woodSupply
        val startStone = state.economy.stoneSupply
        val archEvents = mutableListOf<String>()
        val rng = Random(state.time.day * 997 + boundedHours)

        val steps = boundedHours * 2
        repeat(steps) {
            val nextMinute = state.time.minuteOfDay + 30f
            val dayRoll = nextMinute >= 1440f
            val newDay = if (dayRoll) state.time.day + 1 else state.time.day
            val newYear = if (newDay > 120) state.time.year + 1 else state.time.year
            val normalizedDay = if (newDay > 120) 1 else newDay
            val newSeason = Season.entries[((normalizedDay - 1) / 30) % Season.entries.size]

            val newTime = state.time.copy(
                minuteOfDay = nextMinute % 1440f,
                day = normalizedDay,
                year = newYear,
                season = newSeason
            )

            val wornBuildings = ObjectRepairEngine.applyWeatherWear(
                buildings = state.buildings,
                weather = state.weather,
                gameMinutesElapsed = 30f,
                policy = state.society.activePolicy
            )

            val npcResult = NpcLifeSimulator.stepNpcs(
                npcs = state.npcs,
                buildings = wornBuildings,
                roads = state.roads,
                regions = state.regions,
                economy = state.economy,
                time = newTime,
                weather = state.weather,
                activeProject = state.architect.activeProject,
                playerX = state.player.x,
                playerZ = state.player.z,
                unlockedTechIds = state.unlockedTechIds,
                policy = state.society.activePolicy,
                dtSeconds = 2.0f,
                gameMinutesElapsed = 30f,
                dayRolledOver = dayRoll,
                rng = rng
            )

            val nextWildlife = EcologyEngine.stepWildlife(
                wildlife = state.wildlife,
                buildings = wornBuildings,
                playerX = state.player.x,
                playerZ = state.player.z,
                playerSprinting = false,
                weather = state.weather,
                dtSeconds = 1.5f,
                rng = rng
            )

            val archResult = AiWorldArchitectEngine.step(
                architect = state.architect,
                buildings = wornBuildings,
                roads = state.roads,
                npcs = npcResult.npcs,
                resourceNodes = state.resourceNodes,
                economy = npcResult.economy,
                dtSeconds = 3.5f,
                forceEvaluate = (it % 3 == 0),
                unlockedTechIds = state.unlockedTechIds,
                policy = state.society.activePolicy
            )
            var nextChronicle = state.chronicle
            if (archResult.notification != null) {
                archEvents += archResult.notification
                nextChronicle = TechAndPoliticsEngine.appendChronicle(
                    nextChronicle, newTime.year, newTime.day,
                    ChronicleCategory.ARCHITECT, "Karya AI World Architect", archResult.notification
                )
            }
            val nextEra = TechAndPoliticsEngine.computeEvolutionEra(
                buildings = archResult.buildings,
                population = archResult.npcs.size,
                prosperity = archResult.economy.prosperity,
                year = newTime.year,
                unlockedTechCount = state.unlockedTechIds.size
            )
            if (nextEra != state.evolutionEra) {
                nextChronicle = TechAndPoliticsEngine.appendChronicle(
                    nextChronicle, newTime.year, newTime.day,
                    ChronicleCategory.SOCIETY, "Evolusi: ${nextEra.title}",
                    "Peradaban berevolusi ke ${nextEra.title}."
                )
            }

            state = state.copy(
                time = newTime,
                npcs = archResult.npcs,
                wildlife = nextWildlife,
                buildings = archResult.buildings,
                roads = archResult.roads,
                regions = npcResult.regions,
                economy = archResult.economy,
                evolutionEra = nextEra,
                chronicle = nextChronicle,
                architect = archResult.architect
            )
        }

        val summary = OfflineSimulationSummary(
            simulatedGameHours = boundedHours,
            foodProduced = (state.economy.foodSupply - startFood).coerceAtLeast(0),
            woodProduced = (state.economy.woodSupply - startWood).coerceAtLeast(0),
            stoneProduced = (state.economy.stoneSupply - startStone).coerceAtLeast(0),
            architectEvents = archEvents.distinct().takeLast(4)
        )
        return state.copy(offlineSummary = summary)
    }

    private fun writeAtomicallyWithBackup(target: File, backup: File, content: String) {
        val temp = File(filesDir, "${target.name}.tmp")
        temp.writeText(content)
        if (target.exists()) {
            target.copyTo(backup, overwrite = true)
        }
        if (!temp.renameTo(target)) {
            target.writeText(content)
            temp.delete()
        }
    }

    private fun readWithFallback(primary: File, backup: File): JSONObject? {
        for (candidate in listOf(primary, backup)) {
            if (!candidate.exists()) continue
            try {
                return JSONObject(candidate.readText())
            } catch (_: Exception) {
            }
        }
        return null
    }

    private fun serializeWorld(state: EverworldUiState, savedAtMillis: Long): JSONObject {
        return JSONObject().apply {
            put("schemaVersion", SCHEMA_VERSION)
            put("savedAtMillis", savedAtMillis)
            put("weather", state.weather.name)
            put("windStrength", state.windStrength.toDouble())
            put("graphicsQuality", state.graphicsQuality.name)
            put("cameraSensitivity", state.cameraSensitivity.toDouble())
            put("discoveredRegionIds", JSONArray(state.discoveredRegionIds.toList()))
            state.mapWaypoint?.let { (wx, wz) ->
                put("mapWaypoint", JSONObject().apply {
                    put("x", wx.toDouble())
                    put("z", wz.toDouble())
                })
            }

            put("worldConfig", JSONObject().apply {
                put("worldName", state.worldConfig.worldName)
                put("worldType", state.worldConfig.worldType.name)
                put("civilizationTier", state.worldConfig.civilizationTier.name)
                put("environmentPreset", state.worldConfig.environmentPreset.name)
                put("magicRule", state.worldConfig.magicRule.name)
                put("simulationSpeed", state.worldConfig.simulationSpeed.toDouble())
                put("weatherIntensity", state.worldConfig.weatherIntensity.name)
            })

            put("society", JSONObject().apply {
                put("activePolicy", state.society.activePolicy.name)
                put("taxRatePct", state.society.taxRatePct)
                put("regionalHarmony", state.society.regionalHarmony)
                put("councilLeaderName", state.society.councilLeaderName)
            })

            put("unlockedTechIds", JSONArray(state.unlockedTechIds.toList()))

            put("chronicle", JSONArray().apply {
                state.chronicle.takeLast(40).forEach { c ->
                    put(JSONObject().apply {
                        put("id", c.id)
                        put("year", c.year)
                        put("day", c.day)
                        put("category", c.category.name)
                        put("title", c.title)
                        put("detail", c.detail)
                    })
                }
            })

            put("time", JSONObject().apply {
                put("minuteOfDay", state.time.minuteOfDay.toDouble())
                put("day", state.time.day)
                put("year", state.time.year)
                put("season", state.time.season.name)
            })

            put("player", JSONObject().apply {
                put("x", state.player.x.toDouble())
                put("z", state.player.z.toDouble())
                put("y", state.player.y.toDouble())
                put("facingAngle", state.player.facingAngle.toDouble())
                put("isRunning", state.player.isRunning)
                put("isCrouching", state.player.isCrouching)
                put("health", state.player.health.toDouble())
                put("hunger", state.player.hunger.toDouble())
                put("stamina", state.player.stamina.toDouble())
                put("maxStamina", state.player.maxStamina.toDouble())
                put("mana", state.player.mana.toDouble())
                put("coins", state.player.coins)
                put("xp", state.player.xp)
                put("level", state.player.level)
                put("equippedTool", state.player.equippedTool?.name ?: "")
                put("profile", JSONObject().apply {
                    val pr = state.player.profile
                    put("name", pr.name)
                    put("gender", pr.gender.name)
                    put("skinToneHex", pr.skinToneHex)
                    put("hairColorHex", pr.hairColorHex)
                    put("cloakColorHex", pr.cloakColorHex)
                    put("eyeColorHex", pr.eyeColorHex)
                    put("facePreset", pr.facePreset.name)
                    put("hairStyle", pr.hairStyle.name)
                    put("bodyBuild", pr.bodyBuild.name)
                    put("attireStyle", pr.attireStyle.name)
                    put("background", pr.background.name)
                    put("profession", pr.profession.name)
                    put("traits", JSONArray(pr.traits.map { it.name }))
                    put("originRegionId", pr.originRegionId)
                })
                val invObj = JSONObject()
                state.player.inventory.forEach { (item, qty) ->
                    if (qty > 0) invObj.put(item.name, qty)
                }
                put("inventory", invObj)
            })

            put("economy", JSONObject().apply {
                put("foodSupply", state.economy.foodSupply)
                put("woodSupply", state.economy.woodSupply)
                put("stoneSupply", state.economy.stoneSupply)
                put("oreSupply", state.economy.oreSupply)
                put("treasury", state.economy.treasury)
                put("prosperity", state.economy.prosperity)
                val pricesObj = JSONObject()
                state.economy.marketPrices.forEach { (item, price) ->
                    pricesObj.put(item.name, price)
                }
                put("marketPrices", pricesObj)
                val historyArr = JSONArray()
                state.economy.tradeHistory.takeLast(12).forEach { historyArr.put(it) }
                put("tradeHistory", historyArr)
            })

            put("regions", JSONArray().apply {
                state.regions.forEach { reg ->
                    put(JSONObject().apply {
                        put("id", reg.id)
                        put("name", reg.name)
                        put("centerX", reg.centerX.toDouble())
                        put("centerZ", reg.centerZ.toDouble())
                        put("specialty", reg.specialty)
                        put("prosperity", reg.prosperity)
                    })
                }
            })

            put("wildlife", JSONArray().apply {
                state.wildlife.forEach { w ->
                    put(JSONObject().apply {
                        put("id", w.id)
                        put("kind", w.kind.name)
                        put("x", w.x.toDouble())
                        put("z", w.z.toDouble())
                        put("y", w.y.toDouble())
                        put("targetX", w.targetX.toDouble())
                        put("targetZ", w.targetZ.toDouble())
                        put("facingDeg", w.facingDeg.toDouble())
                    })
                }
            })

            put("buildings", JSONArray().apply {
                state.buildings.forEach { b ->
                    put(JSONObject().apply {
                        put("id", b.id)
                        put("type", b.type.name)
                        put("name", b.name)
                        put("x", b.x.toDouble())
                        put("z", b.z.toDouble())
                        put("y", b.y.toDouble())
                        put("regionId", b.regionId)
                        put("rotationDeg", b.rotationDeg.toDouble())
                        put("condition", b.condition.toDouble())
                        put("needsRepair", b.needsRepair)
                        put("isRepaired", b.isRepaired)
                        put("level", b.level)
                        put("isPlayerBuilt", b.isPlayerBuilt)
                        put("builtByArchitect", b.builtByArchitect)
                        put("hasInterior", b.hasInterior)
                        put("ownerNpcIds", JSONArray(b.ownerNpcIds))
                        put("furniture", JSONArray(b.furniture))
                    })
                }
            })

            put("roads", JSONArray().apply {
                state.roads.forEach { r ->
                    put(JSONObject().apply {
                        put("id", r.id)
                        put("x1", r.x1.toDouble())
                        put("z1", r.z1.toDouble())
                        put("x2", r.x2.toDouble())
                        put("z2", r.z2.toDouble())
                        put("width", r.width.toDouble())
                        put("isBridge", r.isBridge)
                    })
                }
            })

            put("resourceNodes", JSONArray().apply {
                state.resourceNodes.forEach { node ->
                    if (node.remaining < node.type.maxAmount || node.respawnTimer > 0f) {
                        put(JSONObject().apply {
                            put("id", node.id)
                            put("remaining", node.remaining)
                            put("respawnTimer", node.respawnTimer.toDouble())
                        })
                    }
                }
            })

            put("npcs", JSONArray().apply {
                state.npcs.forEach { n ->
                    put(JSONObject().apply {
                        put("id", n.id)
                        put("name", n.name)
                        put("ageYears", n.ageYears)
                        put("genderPresentation", n.genderPresentation)
                        put("lifeStage", n.lifeStage.name)
                        put("personality", n.personality.name)
                        put("occupation", n.occupation.name)
                        put("previousOccupation", n.previousOccupation.name)
                        put("energy", n.energy.toDouble())
                        put("hunger", n.hunger.toDouble())
                        put("social", n.social.toDouble())
                        put("happiness", n.happiness.toDouble())
                        put("coins", n.coins)
                        put("skillLevel", n.skillLevel)
                        put("householdId", n.householdId)
                        put("homeBuildingId", n.homeBuildingId)
                        put("homeRegionId", n.homeRegionId)
                        put("isCaravan", n.isCaravan)
                        put("caravanRouteIndex", n.caravanRouteIndex)
                        put("partnerId", n.partnerId ?: "")
                        put("parentIds", JSONArray(n.parentIds))
                        put("childrenIds", JSONArray(n.childrenIds))
                        val relObj = JSONObject()
                        n.relationships.forEach { (k, v) -> relObj.put(k, v) }
                        put("relationships", relObj)
                        put("x", n.x.toDouble())
                        put("z", n.z.toDouble())
                        put("y", n.y.toDouble())
                        put("facingDeg", n.facingDeg.toDouble())
                        put("skinColorHex", n.appearance.skinColorHex)
                        put("hairColorHex", n.appearance.hairColorHex)
                        put("memoryLog", JSONArray(n.memoryLog))
                    })
                }
            })

            put("quests", JSONArray().apply {
                state.quests.forEach { q ->
                    put(JSONObject().apply {
                        put("id", q.id)
                        put("currentCount", q.currentCount)
                        put("isCompleted", q.isCompleted)
                    })
                }
            })
        }
    }

    private fun serializeArchitect(architect: ArchitectState): JSONObject {
        return JSONObject().apply {
            put("schemaVersion", SCHEMA_VERSION)
            put("statusLabel", architect.statusLabel)
            put("decisionCycle", architect.decisionCycle)
            put("repairedStarterHouse", architect.repairedStarterHouse)
            put("eventLog", JSONArray(architect.eventLog))
            val proj = architect.activeProject
            if (proj != null) {
                put("activeProject", JSONObject().apply {
                    put("id", proj.id)
                    put("buildingType", proj.buildingType.name)
                    put("targetName", proj.targetName)
                    put("x", proj.x.toDouble())
                    put("z", proj.z.toDouble())
                    put("y", proj.y.toDouble())
                    put("progress", proj.progress.toDouble())
                    put("stage", proj.stage.name)
                    put("assignedWorkerIds", JSONArray(proj.assignedWorkerIds))
                    put("woodCost", proj.woodCost)
                    put("stoneCost", proj.stoneCost)
                    put("isUpgrade", proj.isUpgrade)
                    put("targetBuildingId", proj.targetBuildingId ?: "")
                })
            }
        }
    }

    private fun deserializeWorld(root: JSONObject, archRoot: JSONObject?): EverworldUiState {
        val wcObj = root.optJSONObject("worldConfig")
        val worldConfig = if (wcObj != null) {
            WorldConfig(
                worldName = wcObj.optString("worldName", "My Everworld"),
                worldType = enumOrDefault(wcObj.optString("worldType"), WorldType.BALANCED),
                civilizationTier = enumOrDefault(wcObj.optString("civilizationTier"), CivilizationTier.GROWING_SETTLEMENTS),
                environmentPreset = enumOrDefault(wcObj.optString("environmentPreset"), EnvironmentPreset.TEMPERATE_VALLEY),
                magicRule = enumOrDefault(wcObj.optString("magicRule"), MagicIntensity.BALANCED),
                simulationSpeed = wcObj.optDouble("simulationSpeed", 1.0).toFloat(),
                weatherIntensity = enumOrDefault(wcObj.optString("weatherIntensity"), WeatherIntensity.DYNAMIC)
            )
        } else WorldConfig()

        val playerObj = root.optJSONObject("player")
        val prObj = playerObj?.optJSONObject("profile")
        val parsedProfile = if (prObj != null) {
            HeroProfile(
                name = prObj.optString("name", "Arden"),
                gender = enumOrDefault(prObj.optString("gender"), HeroGender.MALE),
                skinToneHex = prObj.optLong("skinToneHex", 0xFFE6BA95),
                hairColorHex = prObj.optLong("hairColorHex", 0xFF2B2118),
                cloakColorHex = prObj.optLong("cloakColorHex", 0xFF286B72),
                eyeColorHex = prObj.optLong("eyeColorHex", 0xFF3E6E8C),
                facePreset = enumOrDefault(prObj.optString("facePreset"), HeroFacePreset.RESOLUTE),
                hairStyle = enumOrDefault(prObj.optString("hairStyle"), HeroHairStyle.SWEEPING),
                bodyBuild = enumOrDefault(prObj.optString("bodyBuild"), HeroBodyBuild.BALANCED),
                attireStyle = enumOrDefault(prObj.optString("attireStyle"), HeroAttireStyle.RANGER_LEATHER),
                background = enumOrDefault(prObj.optString("background"), HeroBackground.WANDERER),
                profession = enumOrDefault(prObj.optString("profession"), HeroProfession.EXPLORER),
                traits = jsonArrayToList(prObj.optJSONArray("traits")).mapNotNull { runCatching { HeroTrait.valueOf(it) }.getOrNull() },
                originRegionId = prObj.optString("originRegionId", "reg_everdale")
            )
        } else HeroProfile()

        val base = WorldSimulationFactory.createNewWorld(worldConfig, parsedProfile)
        val version = root.optInt("schemaVersion", 1)
        val timeObj = root.optJSONObject("time")
        val time = if (timeObj != null) {
            WorldTimeState(
                minuteOfDay = timeObj.optDouble("minuteOfDay", 480.0).toFloat(),
                day = timeObj.optInt("day", 1),
                year = timeObj.optInt("year", 1),
                season = enumOrDefault(timeObj.optString("season"), Season.SEMI)
            )
        } else base.time

        val rArr = root.optJSONArray("roads")
        val roads = if (rArr != null && rArr.length() > 0) {
            (0 until rArr.length()).map { i ->
                val o = rArr.getJSONObject(i)
                RoadSegment(
                    id = o.optString("id", "road_$i"),
                    x1 = o.optDouble("x1").toFloat(),
                    z1 = o.optDouble("z1").toFloat(),
                    x2 = o.optDouble("x2").toFloat(),
                    z2 = o.optDouble("z2").toFloat(),
                    width = o.optDouble("width", 1.7).toFloat(),
                    isBridge = o.optBoolean("isBridge", false)
                )
            }
        } else base.roads

        val player = if (playerObj != null) {
            val invObj = playerObj.optJSONObject("inventory")
            val invMap = mutableMapOf<ResourceItem, Int>()
            if (invObj != null) {
                invObj.keys().forEach { key ->
                    val item = runCatching { ResourceItem.valueOf(key) }.getOrNull()
                    if (item != null) invMap[item] = invObj.optInt(key, 0)
                }
            }
            val eqStr = playerObj.optString("equippedTool", "")
            val eqTool = if (eqStr.isBlank()) null else runCatching { ResourceItem.valueOf(eqStr) }.getOrNull()
            val px = playerObj.optDouble("x", 0.0).toFloat()
            val pz = playerObj.optDouble("z", 0.0).toFloat()
            val surfaceY = TerrainEngine.getSurfaceHeight(px, pz, roads)
            val savedY = playerObj.optDouble("y", surfaceY.toDouble()).toFloat()
            val defaultMaxStam = if (parsedProfile.background == HeroBackground.WANDERER) 125f else 100f
            val savedLevel = playerObj.optInt("level", 1).coerceAtLeast(1)
            val bonusVitals = (savedLevel - 1) * 5f
            PlayerState(
                x = px,
                z = pz,
                y = maxOf(savedY, surfaceY),
                facingAngle = playerObj.optDouble("facingAngle", 0.0).toFloat(),
                isRunning = playerObj.optBoolean("isRunning", false),
                isCrouching = playerObj.optBoolean("isCrouching", false),
                health = playerObj.optDouble("health", 100.0).toFloat(),
                maxHealth = 100f + bonusVitals,
                hunger = playerObj.optDouble("hunger", 88.0).toFloat(),
                stamina = playerObj.optDouble("stamina", defaultMaxStam.toDouble()).toFloat(),
                maxStamina = playerObj.optDouble("maxStamina", defaultMaxStam.toDouble()).toFloat(),
                mana = playerObj.optDouble("mana", 100.0).toFloat(),
                maxMana = 100f + bonusVitals,
                coins = playerObj.optInt("coins", 65),
                xp = playerObj.optInt("xp", 0),
                level = savedLevel,
                equippedTool = eqTool,
                profile = parsedProfile,
                inventory = invMap
            )
        } else base.player

        val econObj = root.optJSONObject("economy")
        val economy = if (econObj != null) {
            val pricesObj = econObj.optJSONObject("marketPrices")
            val parsedPrices = ResourceItem.entries.associateWith { item ->
                pricesObj?.optInt(item.name, item.basePrice) ?: item.basePrice
            }
            SettlementEconomy(
                foodSupply = econObj.optInt("foodSupply", 36),
                woodSupply = econObj.optInt("woodSupply", 18),
                stoneSupply = econObj.optInt("stoneSupply", 14),
                oreSupply = econObj.optInt("oreSupply", 5),
                treasury = econObj.optInt("treasury", 130),
                prosperity = econObj.optInt("prosperity", 44),
                marketPrices = parsedPrices,
                tradeHistory = jsonArrayToList(econObj.optJSONArray("tradeHistory"))
            )
        } else base.economy

        val bArr = root.optJSONArray("buildings")
        val buildings = if (bArr != null && bArr.length() > 0) {
            (0 until bArr.length()).map { i ->
                val o = bArr.getJSONObject(i)
                val type = enumOrDefault(o.optString("type"), BuildingType.STARTER_HOUSE)
                Building(
                    id = o.optString("id", "bld_$i"),
                    type = type,
                    name = o.optString("name", type.displayName),
                    x = o.optDouble("x", 18.0).toFloat(),
                    z = o.optDouble("z", 0.0).toFloat(),
                    y = o.optDouble("y", 0.66).toFloat(),
                    regionId = o.optString("regionId", "reg_everdale"),
                    rotationDeg = o.optDouble("rotationDeg", 0.0).toFloat(),
                    condition = o.optDouble("condition", 100.0).toFloat(),
                    needsRepair = o.optBoolean("needsRepair", false),
                    isRepaired = o.optBoolean("isRepaired", false),
                    level = o.optInt("level", 1),
                    ownerNpcIds = jsonArrayToList(o.optJSONArray("ownerNpcIds")),
                    isPlayerBuilt = o.optBoolean("isPlayerBuilt", false),
                    builtByArchitect = o.optBoolean("builtByArchitect", false),
                    hasInterior = o.optBoolean("hasInterior", true),
                    furniture = jsonArrayToList(o.optJSONArray("furniture"))
                )
            }
        } else base.buildings

        val nodeArr = root.optJSONArray("resourceNodes")
        val nodeOverrides = mutableMapOf<String, Pair<Int, Float>>()
        if (nodeArr != null) {
            for (i in 0 until nodeArr.length()) {
                val o = nodeArr.getJSONObject(i)
                val nid = o.optString("id")
                if (nid.isNotBlank()) {
                    nodeOverrides[nid] = o.optInt("remaining", 0) to o.optDouble("respawnTimer", 0.0).toFloat()
                }
            }
        }
        val resourceNodes = base.resourceNodes.map { node ->
            val ov = nodeOverrides[node.id]
            if (ov != null) node.copy(remaining = ov.first, respawnTimer = ov.second) else node
        }

        val nArr = root.optJSONArray("npcs")
        val npcs = if (nArr != null && nArr.length() > 0) {
            (0 until nArr.length()).map { i ->
                val o = nArr.getJSONObject(i)
                val occ = enumOrDefault(o.optString("occupation"), Occupation.FARMER)
                val prevOcc = enumOrDefault(o.optString("previousOccupation"), occ)
                val stage = enumOrDefault(o.optString("lifeStage"), LifeStage.ADULT)
                val baseApp = NpcAppearance(
                    skinColorHex = o.optLong("skinColorHex", 0xFFD9A679),
                    hairColorHex = o.optLong("hairColorHex", 0xFF2B2118),
                    outfitPrimaryHex = occ.primaryColorHex,
                    outfitAccentHex = occ.accentColorHex,
                    accessory = NpcAccessory.NONE
                )
                val nx = o.optDouble("x", 18.0).toFloat()
                val nz = o.optDouble("z", 0.0).toFloat()
                val relObj = o.optJSONObject("relationships")
                val relationships = mutableMapOf<String, Int>()
                if (relObj != null) {
                    relObj.keys().forEach { key -> relationships[key] = relObj.optInt(key, 0) }
                }
                val surfaceY = TerrainEngine.getSurfaceHeight(nx, nz, roads)
                NpcEntity(
                    id = o.optString("id", "npc_$i"),
                    name = o.optString("name", "Warga $i"),
                    ageYears = o.optInt("ageYears", 25),
                    genderPresentation = o.optString("genderPresentation", "Laki-laki"),
                    lifeStage = stage,
                    personality = enumOrDefault(o.optString("personality"), Personality.RAJIN),
                    occupation = occ,
                    previousOccupation = prevOcc,
                    energy = o.optDouble("energy", 80.0).toFloat(),
                    hunger = o.optDouble("hunger", 80.0).toFloat(),
                    social = o.optDouble("social", 75.0).toFloat(),
                    happiness = o.optDouble("happiness", 80.0).toFloat(),
                    coins = o.optInt("coins", 25),
                    skillLevel = o.optInt("skillLevel", 1),
                    householdId = o.optString("householdId", "hh_1"),
                    homeBuildingId = o.optString("homeBuildingId", "bld_house_1"),
                    homeRegionId = o.optString("homeRegionId", "reg_everdale"),
                    isCaravan = o.optBoolean("isCaravan", false),
                    caravanRouteIndex = o.optInt("caravanRouteIndex", 0),
                    partnerId = o.optString("partnerId").ifBlank { null },
                    parentIds = jsonArrayToList(o.optJSONArray("parentIds")),
                    childrenIds = jsonArrayToList(o.optJSONArray("childrenIds")),
                    relationships = relationships,
                    x = nx,
                    z = nz,
                    y = maxOf(o.optDouble("y", surfaceY.toDouble()).toFloat(), surfaceY),
                    facingDeg = o.optDouble("facingDeg", 0.0).toFloat(),
                    targetX = nx,
                    targetZ = nz,
                    currentAction = "Melanjutkan Aktivitas",
                    workSpotX = nx,
                    workSpotZ = nz,
                    appearance = NpcLifeSimulator.appearanceForOccupation(baseApp, occ, stage),
                    memoryLog = jsonArrayToList(o.optJSONArray("memoryLog"))
                )
            }
        } else base.npcs

        val qArr = root.optJSONArray("quests")
        val questProgress = mutableMapOf<String, Pair<Int, Boolean>>()
        if (qArr != null) {
            for (i in 0 until qArr.length()) {
                val o = qArr.getJSONObject(i)
                questProgress[o.optString("id")] = o.optInt("currentCount", 0) to o.optBoolean("isCompleted", false)
            }
        }
        val quests = base.quests.map { q ->
            val saved = questProgress[q.id]
            if (saved != null) q.copy(currentCount = saved.first, isCompleted = saved.second) else q
        }

        val architect = if (archRoot != null) {
            val projObj = archRoot.optJSONObject("activeProject")
            val proj = if (projObj != null) {
                ConstructionProject(
                    id = projObj.optString("id"),
                    buildingType = enumOrDefault(projObj.optString("buildingType"), BuildingType.WORKSHOP),
                    targetName = projObj.optString("targetName", "Proyek Konstruksi"),
                    x = projObj.optDouble("x").toFloat(),
                    z = projObj.optDouble("z").toFloat(),
                    y = projObj.optDouble("y").toFloat(),
                    progress = projObj.optDouble("progress", 0.1).toFloat(),
                    stage = enumOrDefault(projObj.optString("stage"), ConstructionStage.FOUNDATION),
                    assignedWorkerIds = jsonArrayToList(projObj.optJSONArray("assignedWorkerIds")),
                    woodCost = projObj.optInt("woodCost", 8),
                    stoneCost = projObj.optInt("stoneCost", 6),
                    isUpgrade = projObj.optBoolean("isUpgrade", false),
                    targetBuildingId = projObj.optString("targetBuildingId").ifBlank { null }
                )
            } else null

            ArchitectState(
                statusLabel = archRoot.optString("statusLabel", "AI World Architect Siap"),
                decisionCycle = archRoot.optInt("decisionCycle", 0),
                repairedStarterHouse = archRoot.optBoolean("repairedStarterHouse", false),
                activeProject = proj,
                eventLog = jsonArrayToList(archRoot.optJSONArray("eventLog"))
            )
        } else base.architect

        val socObj = root.optJSONObject("society")
        val society = if (socObj != null) {
            SocietyState(
                activePolicy = enumOrDefault(socObj.optString("activePolicy"), VillagePolicy.BALANCED_CHARTER),
                taxRatePct = socObj.optInt("taxRatePct", 8),
                regionalHarmony = socObj.optInt("regionalHarmony", 82),
                councilLeaderName = socObj.optString("councilLeaderName", "Tetua Lestari")
            )
        } else base.society

        val unlockedTechIds = jsonArrayToList(root.optJSONArray("unlockedTechIds")).toSet()

        val chrArr = root.optJSONArray("chronicle")
        val chronicle = if (chrArr != null && chrArr.length() > 0) {
            (0 until chrArr.length()).map { i ->
                val o = chrArr.getJSONObject(i)
                ChronicleEntry(
                    id = o.optString("id", "chr_$i"),
                    year = o.optInt("year", 1),
                    day = o.optInt("day", 1),
                    category = enumOrDefault(o.optString("category"), ChronicleCategory.FOUNDATION),
                    title = o.optString("title", "Catatan Sejarah"),
                    detail = o.optString("detail", "")
                )
            }
        } else base.chronicle

        val regArr = root.optJSONArray("regions")
        val regions = if (regArr != null && regArr.length() > 0) {
            (0 until regArr.length()).map { i ->
                val o = regArr.getJSONObject(i)
                SettlementRegion(
                    id = o.optString("id", "reg_$i"),
                    name = o.optString("name", "Wilayah"),
                    centerX = o.optDouble("centerX").toFloat(),
                    centerZ = o.optDouble("centerZ").toFloat(),
                    specialty = o.optString("specialty", ""),
                    prosperity = o.optInt("prosperity", 45)
                )
            }
        } else base.regions

        val wildArr = root.optJSONArray("wildlife")
        val wildlife = if (wildArr != null && wildArr.length() > 0) {
            (0 until wildArr.length()).map { i ->
                val o = wildArr.getJSONObject(i)
                val wx = o.optDouble("x").toFloat()
                val wz = o.optDouble("z").toFloat()
                WildlifeEntity(
                    id = o.optString("id", "wild_$i"),
                    kind = enumOrDefault(o.optString("kind"), WildlifeKind.DEER),
                    x = wx,
                    z = wz,
                    y = o.optDouble("y", TerrainEngine.getHeight(wx, wz).toDouble()).toFloat(),
                    targetX = o.optDouble("targetX", wx.toDouble()).toFloat(),
                    targetZ = o.optDouble("targetZ", wz.toDouble()).toFloat(),
                    facingDeg = o.optDouble("facingDeg", 0.0).toFloat()
                )
            }
        } else base.wildlife

        val wpObj = root.optJSONObject("mapWaypoint")
        val waypoint = if (wpObj != null) {
            wpObj.optDouble("x").toFloat() to wpObj.optDouble("z").toFloat()
        } else null

        val discovered = jsonArrayToList(root.optJSONArray("discoveredRegionIds")).toSet()
            .ifEmpty { setOf(parsedProfile.originRegionId) }

        val era = TechAndPoliticsEngine.computeEvolutionEra(
            buildings = buildings,
            population = npcs.size,
            prosperity = economy.prosperity,
            year = time.year,
            unlockedTechCount = unlockedTechIds.size
        )

        return base.copy(
            worldConfig = worldConfig,
            time = time,
            weather = enumOrDefault(root.optString("weather"), WeatherType.CERAH),
            windStrength = root.optDouble("windStrength", 0.25).toFloat(),
            graphicsQuality = enumOrDefault(root.optString("graphicsQuality"), GraphicsQualityPreset.HIGH),
            cameraSensitivity = root.optDouble("cameraSensitivity", 1.0).toFloat().coerceIn(0.4f, 2.2f),
            discoveredRegionIds = discovered,
            mapWaypoint = waypoint,
            player = player,
            regions = regions,
            npcs = npcs,
            wildlife = wildlife,
            buildings = buildings,
            roads = roads,
            resourceNodes = resourceNodes,
            economy = economy,
            society = society,
            unlockedTechIds = unlockedTechIds,
            evolutionEra = era,
            chronicle = chronicle,
            architect = architect,
            quests = quests,
            lastSavedTimestamp = root.optLong("savedAtMillis", 0L),
            statusToast = if (version == SCHEMA_VERSION) null else "Save v$version dimigrasikan ke v$SCHEMA_VERSION"
        )
    }

    private fun jsonArrayToList(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        return (0 until arr.length()).mapNotNull { arr.optString(it).takeIf { s -> s.isNotBlank() } }
    }

    private inline fun <reified T : Enum<T>> enumOrDefault(raw: String?, default: T): T {
        if (raw.isNullOrBlank()) return default
        return runCatching { enumValueOf<T>(raw) }.getOrDefault(default)
    }
}
