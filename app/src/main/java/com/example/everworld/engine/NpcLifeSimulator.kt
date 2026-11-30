package com.example.everworld.engine

import com.example.everworld.model.Building
import com.example.everworld.model.BuildingType
import com.example.everworld.model.ConstructionProject
import com.example.everworld.model.LifeStage
import com.example.everworld.model.NpcAccessory
import com.example.everworld.model.NpcAppearance
import com.example.everworld.model.NpcEntity
import com.example.everworld.model.NpcLodTier
import com.example.everworld.model.Occupation
import com.example.everworld.model.Personality
import com.example.everworld.model.RoadSegment
import com.example.everworld.model.SettlementEconomy
import com.example.everworld.model.SettlementRegion
import com.example.everworld.model.VillagePolicy
import com.example.everworld.model.WeatherType
import com.example.everworld.model.WorldTimeState
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin
import kotlin.random.Random

data class NpcTickResult(
    val npcs: List<NpcEntity>,
    val economy: SettlementEconomy,
    val regions: List<SettlementRegion>,
    val events: List<String>
)

object NpcLifeSimulator {

    fun appearanceForOccupation(
        base: NpcAppearance,
        occupation: Occupation,
        lifeStage: LifeStage
    ): NpcAppearance {
        val effectiveRole = if (lifeStage == LifeStage.CHILD || lifeStage == LifeStage.STUDENT) {
            Occupation.STUDENT
        } else {
            occupation
        }
        val accessory = when (effectiveRole) {
            Occupation.FARMER -> NpcAccessory.STRAW_HAT
            Occupation.WOODCUTTER -> NpcAccessory.WORK_HAT
            Occupation.MINER -> NpcAccessory.MINER_LAMP_HELMET
            Occupation.MERCHANT -> NpcAccessory.MERCHANT_SASH
            Occupation.BUILDER -> NpcAccessory.BUILDER_HARD_HAT
            Occupation.STUDENT -> NpcAccessory.STUDENT_SATCHEL
            Occupation.GUARD -> NpcAccessory.GUARD_CREST
            Occupation.BLACKSMITH -> NpcAccessory.WORK_HAT
            Occupation.UNEMPLOYED -> NpcAccessory.NONE
        }
        return base.copy(
            outfitPrimaryHex = effectiveRole.primaryColorHex,
            outfitAccentHex = effectiveRole.accentColorHex,
            accessory = accessory
        )
    }

    fun stepNpcs(
        npcs: List<NpcEntity>,
        buildings: List<Building>,
        roads: List<RoadSegment> = emptyList(),
        regions: List<SettlementRegion> = emptyList(),
        economy: SettlementEconomy,
        time: WorldTimeState,
        weather: WeatherType,
        activeProject: ConstructionProject?,
        playerX: Float = TerrainEngine.VILLAGE_CENTER_X,
        playerZ: Float = TerrainEngine.VILLAGE_CENTER_Z,
        unlockedTechIds: Set<String> = emptySet(),
        policy: VillagePolicy = VillagePolicy.BALANCED_CHARTER,
        dtSeconds: Float,
        gameMinutesElapsed: Float,
        dayRolledOver: Boolean,
        rng: Random
    ): NpcTickResult {
        var curEconomy = economy
        var food = economy.foodSupply
        var wood = economy.woodSupply
        var stone = economy.stoneSupply
        var ore = economy.oreSupply
        var treasury = economy.treasury
        val events = mutableListOf<String>()

        val farm = buildings.firstOrNull { it.type == BuildingType.FARM }
        val market = buildings.firstOrNull { it.type == BuildingType.MARKET }
        val quarry = buildings.firstOrNull { it.type == BuildingType.QUARRY }
        val workshop = buildings.firstOrNull { it.type == BuildingType.WORKSHOP }
        val well = buildings.firstOrNull { it.type == BuildingType.WELL }
        val guardhouse = buildings.firstOrNull { it.type == BuildingType.GUARDHOUSE }
        val dock = buildings.firstOrNull { it.type == BuildingType.DOCK }
        val forge = buildings.firstOrNull { it.type == BuildingType.FORGE }

        val caravanStops = listOf(
            (market?.x ?: 18f) to (market?.z ?: -10f),
            (dock?.x ?: -34f) to (dock?.z ?: 14f),
            (forge?.x ?: 58f) to (forge?.z ?: -14f)
        )

        val updated = npcs.mapIndexed { idx, npc ->
            var cur = npc

            // Distance-based simulation LOD
            val distToPlayer = hypot(cur.x - playerX, cur.z - playerZ)
            val lodTier = if (distToPlayer <= 54f) NpcLodTier.FULL else NpcLodTier.BACKGROUND

            // 1. Aging & life stage progression
            if (dayRolledOver && time.day % 12 == 0) {
                val newAge = cur.ageYears + 1
                val newStage = when {
                    newAge < 8 -> LifeStage.CHILD
                    newAge < 16 -> LifeStage.STUDENT
                    newAge < 60 -> LifeStage.ADULT
                    else -> LifeStage.ELDER
                }
                if (newStage != cur.lifeStage) {
                    val newOcc = when {
                        newStage == LifeStage.STUDENT -> Occupation.STUDENT
                        newStage == LifeStage.ADULT && cur.occupation == Occupation.STUDENT ->
                            listOf(Occupation.FARMER, Occupation.WOODCUTTER, Occupation.MINER, Occupation.MERCHANT).random(rng)
                        newStage == LifeStage.ELDER -> Occupation.UNEMPLOYED
                        else -> cur.occupation
                    }
                    cur = cur.copy(
                        ageYears = newAge,
                        lifeStage = newStage,
                        occupation = newOcc,
                        appearance = appearanceForOccupation(cur.appearance, newOcc, newStage),
                        memoryLog = (cur.memoryLog + "Memasuki fase ${newStage.displayName} pada usia $newAge th.").takeLast(8)
                    )
                    events += "${cur.name} tumbuh menjadi ${newStage.displayName} (${newOcc.displayName})."
                } else {
                    cur = cur.copy(ageYears = newAge)
                }
            }

            // 2. Needs decay
            val newEnergy = (cur.energy - gameMinutesElapsed * 0.045f).coerceIn(0f, 100f)
            var newHunger = (cur.hunger - gameMinutesElapsed * 0.055f).coerceIn(0f, 100f)
            var newSocial = (cur.social - gameMinutesElapsed * 0.03f).coerceIn(0f, 100f)
            var coins = cur.coins

            if (newHunger < 35f && food > 0) {
                food -= 1
                newHunger = (newHunger + 48f).coerceAtMost(100f)
            }

            // 3. Decide destination & action
            val home = buildings.firstOrNull { it.id == cur.homeBuildingId } ?: buildings.firstOrNull {
                it.type == BuildingType.STARTER_HOUSE || it.type == BuildingType.PLAYER_CABIN
            }
            val isStormShelter = weather == WeatherType.BADAI_PETIR && cur.occupation != Occupation.GUARD && !cur.isCaravan
            val isSleepTime = (time.hour >= 22 || time.hour < 6 || newEnergy < 18f) && !cur.isCaravan
            val assignedAsBuilder = activeProject?.assignedWorkerIds?.contains(cur.id) == true
            var caravanIdx = cur.caravanRouteIndex

            val (destX, destZ, actionText) = when {
                isSleepTime && home != null -> {
                    Triple(home.x, home.z + 1.4f, if (time.hour >= 22 || time.hour < 6) "Beristirahat di Rumah" else "Tidur Memulihkan Energi")
                }
                isStormShelter && home != null -> {
                    Triple(home.x, home.z + 1.2f, "Berteduh dari Badai Petir")
                }
                assignedAsBuilder -> {
                    val proj = activeProject!!
                    val slotOffset = if (proj.assignedWorkerIds.indexOf(cur.id) == 0) -2.0f else 2.0f
                    Triple(proj.x + slotOffset, proj.z + 1.8f, "Membangun ${proj.targetName}")
                }
                cur.isCaravan -> {
                    val stop = caravanStops[caravanIdx % caravanStops.size]
                    val stopName = when (caravanIdx % caravanStops.size) {
                        0 -> "Pasar Everdale"
                        1 -> "Pelabuhan Oakhaven"
                        else -> "Pos Tambang Ironcrest"
                    }
                    Triple(stop.first, stop.second, "Karavan Dagang ke $stopName")
                }
                time.hour in 17..20 || newSocial < 32f -> {
                    val regionCenter = regions.firstOrNull { it.id == cur.homeRegionId }
                    val hxBase = regionCenter?.centerX ?: well?.x ?: TerrainEngine.VILLAGE_CENTER_X
                    val hzBase = regionCenter?.centerZ ?: well?.z ?: TerrainEngine.VILLAGE_CENTER_Z
                    val angle = idx * 0.9f + time.minuteOfDay * 0.01f
                    Triple(hxBase + cos(angle) * 2.6f, hzBase + sin(angle) * 2.6f, "Bersosialisasi dengan Warga")
                }
                else -> {
                    when (cur.homeRegionId) {
                        "reg_oakhaven" -> when (cur.occupation) {
                            Occupation.WOODCUTTER -> Triple(-47f, 22f, "Menebang Kayu Oakhaven")
                            Occupation.GUARD -> Triple(-35f, 14f, "Menjaga Dermaga Oakhaven")
                            else -> Triple(dock?.x ?: -34f, dock?.z ?: 14f, "Mengelola Dermaga Sungai")
                        }
                        "reg_ironcrest" -> when (cur.occupation) {
                            Occupation.BLACKSMITH -> Triple(forge?.x ?: 58f, forge?.z ?: -14f, "Menempa Baja Ironcrest")
                            else -> Triple(64f, -12f, "Menambang Bijih Besi")
                        }
                        else -> when (cur.occupation) {
                            Occupation.FARMER -> Triple(farm?.x ?: 11f, farm?.z ?: 7f, "Mengelola Ladang Gandum")
                            Occupation.WOODCUTTER -> Triple(3f, -15f, "Menebang Kayu Hutan")
                            Occupation.MINER -> Triple(quarry?.x ?: 34f, quarry?.z ?: -3f, "Menambang Batu & Bijih")
                            Occupation.MERCHANT -> Triple(market?.x ?: 18f, market?.z ?: -10f, "Berdagang di Pasar Everdale")
                            Occupation.BLACKSMITH -> Triple(workshop?.x ?: market?.x ?: 18f, workshop?.z ?: 3f, "Menempa Perkakas")
                            Occupation.GUARD -> {
                                val patrolAngle = (time.minuteOfDay * 0.025f) + idx
                                val gx = (guardhouse?.x ?: TerrainEngine.VILLAGE_CENTER_X) + cos(patrolAngle) * 11f
                                val gz = (guardhouse?.z ?: TerrainEngine.VILLAGE_CENTER_Z) + sin(patrolAngle) * 11f
                                Triple(gx, gz, "Berpatroli Menjaga Desa")
                            }
                            Occupation.STUDENT -> Triple(well?.x ?: 18f, (well?.z ?: 0f) + 2f, "Belajar & Membantu Warga")
                            Occupation.BUILDER -> Triple(market?.x ?: 18f, market?.z ?: 0f, "Memeriksa Infrastruktur")
                            Occupation.UNEMPLOYED -> Triple(well?.x ?: 18f, well?.z ?: 0f, "Berjalan-jalan Santai")
                        }
                    }
                }
            }

            // 4. Grid A* pathfinding + obstacle steering + smooth facingDeg
            val distToDest = hypot(destX - cur.x, destZ - cur.z)
            var nextX = cur.x
            var nextZ = cur.z
            var waypoints = cur.waypoints
            var nextFacingDeg = cur.facingDeg

            if (distToDest > 0.9f) {
                val speed = if (cur.isCaravan) 3.1f else if (isStormShelter) 3.4f else 2.3f
                if (lodTier == NpcLodTier.FULL) {
                    val needReplan = waypoints.isEmpty() || hypot(waypoints.last().first - destX, waypoints.last().second - destZ) > 3.5f
                    if (needReplan) {
                        waypoints = NavigationEngine.findPath(cur.x, cur.z, destX, destZ, buildings, roads)
                    }
                    val wp = waypoints.firstOrNull() ?: (destX to destZ)
                    val dx = wp.first - cur.x
                    val dz = wp.second - cur.z
                    val wpDist = hypot(dx, dz)
                    if (wpDist < 1.1f && waypoints.isNotEmpty()) {
                        waypoints = waypoints.drop(1)
                    } else if (wpDist > 0.05f) {
                        val step = (speed * dtSeconds).coerceAtMost(wpDist)
                        nextX += (dx / wpDist) * step
                        nextZ += (dz / wpDist) * step
                        val desiredDeg = Math.toDegrees(kotlin.math.atan2(dx.toDouble(), dz.toDouble())).toFloat()
                        nextFacingDeg = lerpAngleDeg(cur.facingDeg, desiredDeg, 0.35f)
                    }
                } else {
                    // Lightweight background simulation step, routing across bridge if crossing river (x ≈ -20)
                    val bridge = roads.firstOrNull { it.isBridge }
                    val bridgeMidX = bridge?.let { (it.x1 + it.x2) * 0.5f } ?: -19f
                    val bridgeMidZ = bridge?.let { (it.z1 + it.z2) * 0.5f } ?: 0f
                    val crossesRiver = (cur.x < -21f && destX > -12f) || (cur.x > -12f && destX < -21f)
                    val (stepTargetX, stepTargetZ) = if (crossesRiver && hypot(cur.x - bridgeMidX, cur.z - bridgeMidZ) > 3.5f) {
                        bridgeMidX to bridgeMidZ
                    } else {
                        destX to destZ
                    }
                    val stepDx = stepTargetX - cur.x
                    val stepDz = stepTargetZ - cur.z
                    val stepDist = hypot(stepDx, stepDz)
                    if (stepDist > 0.05f) {
                        val step = (speed * dtSeconds).coerceAtMost(stepDist)
                        nextX += (stepDx / stepDist) * step
                        nextZ += (stepDz / stepDist) * step
                        val desiredDeg = Math.toDegrees(kotlin.math.atan2(stepDx.toDouble(), stepDz.toDouble())).toFloat()
                        nextFacingDeg = lerpAngleDeg(cur.facingDeg, desiredDeg, 0.35f)
                    }
                }
            } else {
                waypoints = emptyList()
                if (assignedAsBuilder && activeProject != null) {
                    val bDx = activeProject.x - cur.x
                    val bDz = activeProject.z - cur.z
                    if (hypot(bDx, bDz) > 0.2f) {
                        nextFacingDeg = Math.toDegrees(kotlin.math.atan2(bDx.toDouble(), bDz.toDouble())).toFloat()
                    }
                }
                if (cur.isCaravan) {
                    val arrivedRegion = when (caravanIdx % caravanStops.size) {
                        0 -> "Desa Everdale"
                        1 -> "Pelabuhan Oakhaven"
                        else -> "Pos Tambang Ironcrest"
                    }
                    curEconomy = EconomyEngine.processCaravanTrade(curEconomy, cur.name, arrivedRegion)
                    food = curEconomy.foodSupply
                    wood = curEconomy.woodSupply
                    ore = curEconomy.oreSupply
                    treasury = curEconomy.treasury
                    caravanIdx = (caravanIdx + 1) % caravanStops.size
                } else if (isSleepTime) {
                    cur = cur.copy(energy = (newEnergy + gameMinutesElapsed * 0.28f).coerceAtMost(100f))
                } else if (actionText.startsWith("Bersosialisasi")) {
                    newSocial = (newSocial + gameMinutesElapsed * 0.25f).coerceAtMost(100f)
                }
            }

            // 5. Work output & skill progression ticks (boosted by unlocked Tech & Village Policies)
            var nextSkill = cur.skillLevel
            var nextMemory = cur.memoryLog
            if (distToDest < 3.0f && !isSleepTime && !isStormShelter && !cur.isCaravan) {
                val workFactor = (gameMinutesElapsed / 45f) * (1f + cur.skillLevel * 0.1f)
                val weatherCropMult = if (cur.occupation == Occupation.FARMER) weather.cropGrowthMultiplier else 1f
                val farmTechBonus = if ("tech_irrigation" in unlockedTechIds) 1 else 0
                val policyFoodBonus = if (policy == VillagePolicy.FOOD_SUBSIDY) 1 else 0
                val steelTechBonus = if ("tech_steel_forging" in unlockedTechIds) 1 else 0
                if (rng.nextFloat() < workFactor * weatherCropMult * 0.35f) {
                    when (cur.occupation) {
                        Occupation.FARMER -> { food += 2 + farmTechBonus + policyFoodBonus; coins += 3 }
                        Occupation.WOODCUTTER -> { wood += 1 + steelTechBonus; coins += 3 }
                        Occupation.MINER -> {
                            stone += 1 + steelTechBonus
                            if (rng.nextFloat() < 0.38f + steelTechBonus * 0.2f) ore += 1
                            coins += 4
                        }
                        Occupation.MERCHANT -> { treasury += 5; coins += 5 }
                        Occupation.BLACKSMITH -> {
                            if (ore > 0) {
                                ore -= 1
                                treasury += 9 + steelTechBonus * 4
                                coins += 6
                            }
                        }
                        else -> Unit
                    }
                    if (nextSkill < 5 && cur.occupation != Occupation.UNEMPLOYED && rng.nextFloat() < 0.08f) {
                        nextSkill += 1
                        nextMemory = (nextMemory + "Keahlian ${cur.occupation.displayName} meningkat ke Lv.$nextSkill.").takeLast(8)
                    }
                }
            }

            val updatedEnergy = if (isSleepTime && distToDest < 2.2f) {
                (newEnergy + gameMinutesElapsed * 0.32f).coerceAtMost(100f)
            } else newEnergy
            val policyHappyBonus = if (policy == VillagePolicy.TAX_RELIEF) 10f else 0f
            val happiness = (((updatedEnergy + newHunger + newSocial) / 3f) + policyHappyBonus).coerceIn(10f, 100f)

            cur.copy(
                x = nextX,
                z = nextZ,
                y = TerrainEngine.getSurfaceHeight(nextX, nextZ, roads),
                facingDeg = nextFacingDeg,
                targetX = destX,
                targetZ = destZ,
                waypoints = waypoints,
                lodTier = lodTier,
                caravanRouteIndex = caravanIdx,
                energy = updatedEnergy,
                hunger = newHunger,
                social = newSocial,
                happiness = happiness,
                coins = coins,
                skillLevel = nextSkill,
                memoryLog = nextMemory,
                currentAction = actionText
            )
        }.toMutableList()

        // 5b. Peer relationship growth among nearby socializing citizens
        if (time.hour in 17..20) {
            for (i in updated.indices) {
                val a = updated[i]
                if (!a.currentAction.startsWith("Bersosialisasi")) continue
                val peer = updated.firstOrNull { b ->
                    b.id != a.id && hypot(b.x - a.x, b.z - a.z) < 5.5f
                } ?: continue
                if (rng.nextFloat() < 0.18f) {
                    val rels = a.relationships.toMutableMap()
                    rels[peer.id] = ((rels[peer.id] ?: 15) + 2).coerceAtMost(100)
                    updated[i] = a.copy(relationships = rels)
                }
            }
        }

        // 6. Autonomous marriage & birth
        if (dayRolledOver) {
            val housingCap = buildings.sumOf { it.type.housingCapacity + (it.level - 1) * 2 }
            val singleAdults = updated.filter { it.lifeStage == LifeStage.ADULT && it.partnerId == null && !it.isCaravan }
            if (singleAdults.size >= 2 && rng.nextFloat() < 0.25f) {
                val a = singleAdults[0]
                val b = singleAdults[1]
                val idxA = updated.indexOfFirst { it.id == a.id }
                val idxB = updated.indexOfFirst { it.id == b.id }
                if (idxA >= 0 && idxB >= 0) {
                    updated[idxA] = updated[idxA].copy(
                        partnerId = b.id,
                        memoryLog = (updated[idxA].memoryLog + "Menikah dengan ${b.name} pada Hari ${time.day}.").takeLast(8)
                    )
                    updated[idxB] = updated[idxB].copy(
                        partnerId = a.id,
                        householdId = a.householdId,
                        homeBuildingId = a.homeBuildingId,
                        memoryLog = (updated[idxB].memoryLog + "Menikah dengan ${a.name} pada Hari ${time.day}.").takeLast(8)
                    )
                    events += "${a.name} dan ${b.name} menikah dan membentuk keluarga bersama!"
                }
            }

            val marriedAdult = updated.firstOrNull {
                it.lifeStage == LifeStage.ADULT && it.partnerId != null && it.childrenIds.size < 2
            }
            if (marriedAdult != null && updated.size < housingCap && food >= 22 && rng.nextFloat() < 0.20f) {
                val childId = "npc_gen_${time.year}_${time.day}_${updated.size + 1}"
                val childNames = listOf("Nadia", "Kiran", "Raka", "Tania", "Damar", "Lira", "Bima")
                val childName = childNames[updated.size % childNames.size]
                val home = buildings.firstOrNull { it.id == marriedAdult.homeBuildingId }
                val cx = home?.x ?: TerrainEngine.VILLAGE_CENTER_X
                val cz = (home?.z ?: TerrainEngine.VILLAGE_CENTER_Z) + 1.5f
                val child = NpcEntity(
                    id = childId,
                    name = childName,
                    ageYears = 1,
                    genderPresentation = if (updated.size % 2 == 0) "Perempuan" else "Laki-laki",
                    lifeStage = LifeStage.CHILD,
                    personality = Personality.entries[rng.nextInt(Personality.entries.size)],
                    occupation = Occupation.STUDENT,
                    previousOccupation = Occupation.STUDENT,
                    energy = 95f,
                    hunger = 90f,
                    social = 90f,
                    happiness = 95f,
                    coins = 0,
                    skillLevel = 1,
                    householdId = marriedAdult.householdId,
                    homeBuildingId = marriedAdult.homeBuildingId,
                    homeRegionId = marriedAdult.homeRegionId,
                    parentIds = listOfNotNull(marriedAdult.id, marriedAdult.partnerId),
                    x = cx,
                    z = cz,
                    y = TerrainEngine.getHeight(cx, cz),
                    targetX = cx,
                    targetZ = cz,
                    currentAction = "Bermain di Sekitar Rumah",
                    workSpotX = cx,
                    workSpotZ = cz,
                    appearance = appearanceForOccupation(
                        NpcAppearance(
                            skinColorHex = marriedAdult.appearance.skinColorHex,
                            hairColorHex = marriedAdult.appearance.hairColorHex,
                            outfitPrimaryHex = Occupation.STUDENT.primaryColorHex,
                            outfitAccentHex = Occupation.STUDENT.accentColorHex,
                            accessory = NpcAccessory.STUDENT_SATCHEL
                        ),
                        Occupation.STUDENT,
                        LifeStage.CHILD
                    ),
                    memoryLog = listOf("Lahir di Desa Everdale pada Tahun ${time.year}, Hari ${time.day}.")
                )
                val p1Idx = updated.indexOfFirst { it.id == marriedAdult.id }
                if (p1Idx >= 0) updated[p1Idx] = updated[p1Idx].copy(childrenIds = updated[p1Idx].childrenIds + childId)
                val p2Idx = updated.indexOfFirst { it.id == marriedAdult.partnerId }
                if (p2Idx >= 0) updated[p2Idx] = updated[p2Idx].copy(childrenIds = updated[p2Idx].childrenIds + childId)
                updated.add(child)
                food -= 4
                events += "Kelahiran baru di Everdale: $childName lahir dalam keluarga ${marriedAdult.name}!"
            }
        }

        val syncedEcon = curEconomy.copy(
            foodSupply = food.coerceAtLeast(0),
            woodSupply = wood.coerceAtLeast(0),
            stoneSupply = stone.coerceAtLeast(0),
            oreSupply = ore.coerceAtLeast(0),
            treasury = treasury
        )
        val (finalEconomy, finalRegions) = EconomyEngine.updateSettlementEconomy(syncedEcon, updated, buildings, regions)

        return NpcTickResult(
            npcs = updated,
            economy = finalEconomy,
            regions = finalRegions,
            events = events
        )
    }

    private fun lerpAngleDeg(fromDeg: Float, toDeg: Float, factor: Float): Float {
        var diff = ((toDeg - fromDeg + 540f) % 360f) - 180f
        if (diff < -180f) diff += 360f
        return fromDeg + diff * factor.coerceIn(0f, 1f)
    }
}
