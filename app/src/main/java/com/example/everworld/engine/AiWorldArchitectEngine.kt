package com.example.everworld.engine

import com.example.everworld.model.ArchitectState
import com.example.everworld.model.Building
import com.example.everworld.model.BuildingType
import com.example.everworld.model.ConstructionProject
import com.example.everworld.model.ConstructionStage
import com.example.everworld.model.LifeStage
import com.example.everworld.model.NpcEntity
import com.example.everworld.model.Occupation
import com.example.everworld.model.ResourceNode
import com.example.everworld.model.RoadSegment
import com.example.everworld.model.SettlementEconomy
import com.example.everworld.model.VillagePolicy
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

data class ArchitectStepResult(
    val architect: ArchitectState,
    val buildings: List<Building>,
    val roads: List<RoadSegment>,
    val npcs: List<NpcEntity>,
    val economy: SettlementEconomy,
    val notification: String? = null
)

/**
 * Deterministic utility-scoring AI World Architect.
 * Observes settlement needs, adapts character roles/outfits, repairs damaged structures,
 * recruits up to 2 adult workers as temporary Builders, validates terrain sites,
 * and constructs/upgrades persistent settlement buildings in visible stages.
 */
object AiWorldArchitectEngine {

    private val candidateOffsets = listOf(
        10f to 10f,
        27f to -8f,
        28f to 9f,
        8f to -11f,
        17f to 14f,
        29f to 1f,
        12f to -15f,
        24f to -15f,
        25f to 15f
    )

    fun step(
        architect: ArchitectState,
        buildings: List<Building>,
        roads: List<RoadSegment>,
        npcs: List<NpcEntity>,
        resourceNodes: List<ResourceNode>,
        economy: SettlementEconomy,
        dtSeconds: Float,
        forceEvaluate: Boolean = false,
        unlockedTechIds: Set<String> = emptySet(),
        policy: VillagePolicy = VillagePolicy.BALANCED_CHARTER
    ): ArchitectStepResult {
        var curArchitect = architect
        var curBuildings = buildings.toMutableList()
        var curRoads = roads.toMutableList()
        var curNpcs = npcs.toMutableList()
        var curEconomy = economy
        var notice: String? = null

        // 1. Advance active staged construction project if one exists
        val active = curArchitect.activeProject
        if (active != null) {
            val workersAtSite = active.assignedWorkerIds.count { wid ->
                val w = curNpcs.firstOrNull { it.id == wid } ?: return@count false
                hypot(w.x - active.x, w.z - active.z) < 4.5f
            }
            var techMult = if ("tech_masonry_guild" in unlockedTechIds) 1.35f else 1.0f
            if (policy == VillagePolicy.BUILDER_DECREE) techMult *= 1.35f
            val speed = (0.085f + workersAtSite * 0.065f) * techMult
            val nextProgress = (active.progress + speed * dtSeconds).coerceAtMost(1f)
            val nextStage = when {
                nextProgress >= 0.85f -> ConstructionStage.FINISHING
                nextProgress >= 0.55f -> ConstructionStage.ROOFING
                nextProgress >= 0.25f -> ConstructionStage.FRAMING
                else -> ConstructionStage.FOUNDATION
            }

            if (nextProgress >= 1f) {
                // Complete project & validate collision/building registration
                if (active.isUpgrade && active.targetBuildingId != null) {
                    val bIdx = curBuildings.indexOfFirst { it.id == active.targetBuildingId }
                    if (bIdx >= 0) {
                        val old = curBuildings[bIdx]
                        curBuildings[bIdx] = old.copy(
                            level = old.level + 1,
                            condition = 100f,
                            name = "${old.type.displayName} Lv.${old.level + 1}",
                            furniture = old.furniture + "Meja Kerja Lanjut"
                        )
                    }
                } else {
                    val inferredRegionId = when {
                        active.x < -28f -> "reg_oakhaven"
                        active.x > 46f -> "reg_ironcrest"
                        else -> "reg_everdale"
                    }
                    val newBld = Building(
                        id = "bld_ai_${active.id}",
                        type = active.buildingType,
                        name = active.targetName,
                        x = active.x,
                        z = active.z,
                        y = active.y,
                        regionId = inferredRegionId,
                        condition = 100f,
                        builtByArchitect = true,
                        hasInterior = active.buildingType !in listOf(
                            BuildingType.LANTERN_POST,
                            BuildingType.CAMPFIRE,
                            BuildingType.WELL,
                            BuildingType.FARM
                        ),
                        furniture = defaultFurnitureFor(active.buildingType)
                    )
                    curBuildings.add(newBld)

                    // Add circulation road connecting new structure to its regional hub
                    val (hubX, hubZ) = when (inferredRegionId) {
                        "reg_oakhaven" -> -34f to 14f
                        "reg_ironcrest" -> 58f to -14f
                        else -> TerrainEngine.VILLAGE_CENTER_X to TerrainEngine.VILLAGE_CENTER_Z
                    }
                    curRoads.add(
                        RoadSegment(
                            id = "road_ai_${active.id}",
                            x1 = active.x,
                            z1 = active.z,
                            x2 = hubX,
                            z2 = hubZ,
                            width = 1.5f
                        )
                    )

                    // If street lighting network, add 2 extra lantern posts along paths
                    if (active.buildingType == BuildingType.LANTERN_POST) {
                        val extraAngles = listOf(2.1f, 4.2f)
                        extraAngles.forEachIndexed { idx, ang ->
                            val lx = TerrainEngine.VILLAGE_CENTER_X + cos(ang) * 9.5f
                            val lz = TerrainEngine.VILLAGE_CENTER_Z + sin(ang) * 9.5f
                            if (TerrainEngine.isValidBuildSite(lx, lz, 1.2f, 1.2f, curBuildings, resourceNodes)) {
                                curBuildings.add(
                                    Building(
                                        id = "bld_ai_${active.id}_l$idx",
                                        type = BuildingType.LANTERN_POST,
                                        name = "Lentera Jalan #${idx + 2}",
                                        x = lx,
                                        z = lz,
                                        y = TerrainEngine.getHeight(lx, lz),
                                        builtByArchitect = true
                                    )
                                )
                            }
                        }
                    }
                }

                // Restore temporary Builders to original professions
                curNpcs = restoreWorkers(curNpcs, active.assignedWorkerIds).toMutableList()
                val logEntry = "Selesai membangun ${active.targetName} & mengembalikan kru pekerja."
                notice = "AI Architect: ${active.targetName} selesai dibangun!"
                curArchitect = curArchitect.copy(
                    statusLabel = "Konstruksi Selesai: ${active.targetName}",
                    activeProject = null,
                    eventLog = (curArchitect.eventLog + logEntry).takeLast(14)
                )
            } else {
                val pct = (nextProgress * 100).toInt()
                curArchitect = curArchitect.copy(
                    statusLabel = "Membangun ${active.targetName} ($pct% • ${nextStage.displayName})",
                    activeProject = active.copy(progress = nextProgress, stage = nextStage)
                )
            }

            return ArchitectStepResult(curArchitect, curBuildings, curRoads, curNpcs, curEconomy, notice)
        }

        // 2. Periodic deterministic decision evaluation
        val timer = curArchitect.evaluationTimer - dtSeconds
        if (!forceEvaluate && timer > 0f) {
            return ArchitectStepResult(
                curArchitect.copy(evaluationTimer = timer),
                curBuildings,
                curRoads,
                curNpcs,
                curEconomy
            )
        }

        val cycle = curArchitect.decisionCycle + 1

        // Ensure all NPC appearances match current occupation & life stage
        curNpcs = curNpcs.map { npc ->
            npc.copy(appearance = NpcLifeSimulator.appearanceForOccupation(npc.appearance, npc.occupation, npc.lifeStage))
        }.toMutableList()

        // Priority A: Repair damaged structure (e.g. Starter House #1)
        val damaged = curBuildings.firstOrNull { it.needsRepair || it.condition < 65f }
        if (damaged != null && curEconomy.woodSupply >= 3 && curEconomy.stoneSupply >= 1) {
            val idx = curBuildings.indexOfFirst { it.id == damaged.id }
            curBuildings[idx] = ObjectRepairEngine.validateAndCompleteRepair(damaged)
            curEconomy = curEconomy.copy(
                woodSupply = curEconomy.woodSupply - 3,
                stoneSupply = curEconomy.stoneSupply - 1
            )
            val msg = "Memperbaiki ${damaged.name} (3 Kayu, 1 Batu): atap diperbarui & tiang penyangga dipasang."
            notice = "AI Architect memperbaiki ${damaged.name}!"
            return ArchitectStepResult(
                curArchitect.copy(
                    decisionCycle = cycle,
                    evaluationTimer = 6f,
                    repairedStarterHouse = true,
                    statusLabel = "Perbaikan Selesai: ${damaged.name}",
                    eventLog = (curArchitect.eventLog + msg).takeLast(14)
                ),
                curBuildings,
                curRoads,
                curNpcs,
                curEconomy,
                notice
            )
        }

        // Priority B: Utility-driven building & regional expansion selection
        val hasWorkshop = curBuildings.any { it.type == BuildingType.WORKSHOP }
        val hasLanterns = curBuildings.any { it.type == BuildingType.LANTERN_POST }
        val hasGranary = curBuildings.any { it.type == BuildingType.GRANARY }
        val hasGuardhouse = curBuildings.any { it.type == BuildingType.GUARDHOUSE }
        val hasInn = curBuildings.any { it.type == BuildingType.INN }
        val hasAetherSpire = curBuildings.any { it.type == BuildingType.AETHER_SPIRE }
        val workshopLv1 = curBuildings.firstOrNull { it.type == BuildingType.WORKSHOP && it.level == 1 }
        val upgradableCivic = curBuildings.firstOrNull {
            it.type in listOf(BuildingType.GRANARY, BuildingType.GUARDHOUSE, BuildingType.FORGE) && it.level < 3
        }
        val oakhavenCount = curBuildings.count { it.regionId == "reg_oakhaven" }
        val ironcrestCount = curBuildings.count { it.regionId == "reg_ironcrest" }
        val housingCap = curBuildings.sumOf { it.type.housingCapacity + (it.level - 1) * 2 }

        val plan: PlanCandidate? = when {
            !hasWorkshop && curNpcs.size >= 8 && curEconomy.prosperity >= 42 &&
                curEconomy.woodSupply >= 8 && curEconomy.stoneSupply >= 6 ->
                PlanCandidate(BuildingType.WORKSHOP, "Bengkel Kerja Everdale", 8, 6)

            hasWorkshop && !hasLanterns && curEconomy.prosperity >= 40 &&
                curEconomy.woodSupply >= 6 && curEconomy.stoneSupply >= 3 ->
                PlanCandidate(BuildingType.LANTERN_POST, "Jaringan Lentera Desa", 6, 3)

            !hasGranary && curEconomy.woodSupply >= 10 && curEconomy.stoneSupply >= 4 ->
                PlanCandidate(BuildingType.GRANARY, "Lumbung Pangan Desa", 10, 4)

            !hasGuardhouse && curEconomy.woodSupply >= 14 && curEconomy.stoneSupply >= 14 ->
                PlanCandidate(BuildingType.GUARDHOUSE, "Pos Penjaga & Menara", 14, 14)

            workshopLv1 != null && curNpcs.size >= 10 && curEconomy.prosperity >= 55 &&
                curEconomy.woodSupply >= 12 && curEconomy.stoneSupply >= 8 ->
                PlanCandidate(
                    BuildingType.WORKSHOP,
                    "Upgrade Bengkel Kerja Lv.2",
                    12,
                    8,
                    isUpgrade = true,
                    targetBuilding = workshopLv1
                )

            !hasInn && curEconomy.prosperity >= 50 && curEconomy.woodSupply >= 14 && curEconomy.stoneSupply >= 10 ->
                PlanCandidate(BuildingType.INN, "Penginapan Everdale", 14, 10)

            "tech_aether_spire" in unlockedTechIds && !hasAetherSpire &&
                curEconomy.woodSupply >= 12 && curEconomy.stoneSupply >= 16 ->
                PlanCandidate(BuildingType.AETHER_SPIRE, "Menara Kristal Aetherion", 12, 16)

            oakhavenCount < 4 && curEconomy.woodSupply >= 5 && curEconomy.stoneSupply >= 2 ->
                PlanCandidate(
                    BuildingType.STORAGE_SHED,
                    "Gudang Pelabuhan Oakhaven",
                    5,
                    2,
                    anchorX = -40f,
                    anchorZ = 16f
                )

            ironcrestCount < 3 && curEconomy.woodSupply >= 7 && curEconomy.stoneSupply >= 10 ->
                PlanCandidate(
                    BuildingType.FORGE,
                    "Tungku Tambang Ironcrest",
                    7,
                    10,
                    anchorX = 56f,
                    anchorZ = -12f
                )

            upgradableCivic != null && curEconomy.prosperity >= 60 &&
                curEconomy.woodSupply >= 12 && curEconomy.stoneSupply >= 10 ->
                PlanCandidate(
                    upgradableCivic.type,
                    "Upgrade ${upgradableCivic.type.displayName} Lv.${upgradableCivic.level + 1}",
                    12,
                    10,
                    isUpgrade = true,
                    targetBuilding = upgradableCivic
                )

            curNpcs.size >= housingCap - 1 && curEconomy.woodSupply >= 8 && curEconomy.stoneSupply >= 4 ->
                PlanCandidate(
                    BuildingType.STARTER_HOUSE,
                    "Rumah Warga Baru #${curBuildings.count { it.type == BuildingType.STARTER_HOUSE } + 1}",
                    8,
                    4
                )

            else -> null
        }

        if (plan != null) {
            val site: Pair<Float, Float>? = if (plan.isUpgrade && plan.targetBuilding != null) {
                plan.targetBuilding.x to plan.targetBuilding.z
            } else {
                findValidatedSite(
                    width = plan.type.width,
                    depth = plan.type.depth,
                    buildings = curBuildings,
                    nodes = resourceNodes,
                    anchorX = plan.anchorX,
                    anchorZ = plan.anchorZ
                )
            }

            if (site != null) {
                // Recruit up to 2 nearest adults as temporary Builders
                val workers = curNpcs
                    .filter { it.lifeStage == LifeStage.ADULT }
                    .sortedBy { hypot(it.x - site.first, it.z - site.second) }
                    .take(2)
                val workerIds = workers.map { it.id }

                curNpcs = curNpcs.map { npc ->
                    if (npc.id in workerIds) {
                        npc.copy(
                            previousOccupation = npc.occupation,
                            occupation = Occupation.BUILDER,
                            appearance = NpcLifeSimulator.appearanceForOccupation(
                                npc.appearance,
                                Occupation.BUILDER,
                                npc.lifeStage
                            ),
                            memoryLog = (npc.memoryLog + "Ditugaskan membangun ${plan.title}.").takeLast(8)
                        )
                    } else npc
                }.toMutableList()

                curEconomy = curEconomy.copy(
                    woodSupply = curEconomy.woodSupply - plan.woodCost,
                    stoneSupply = curEconomy.stoneSupply - plan.stoneCost
                )

                val project = ConstructionProject(
                    id = "proj_${cycle}_${plan.type.name.lowercase()}",
                    buildingType = plan.type,
                    targetName = plan.title,
                    x = site.first,
                    z = site.second,
                    y = TerrainEngine.getHeight(site.first, site.second),
                    progress = 0.02f,
                    stage = ConstructionStage.FOUNDATION,
                    assignedWorkerIds = workerIds,
                    woodCost = plan.woodCost,
                    stoneCost = plan.stoneCost,
                    isUpgrade = plan.isUpgrade,
                    targetBuildingId = plan.targetBuilding?.id
                )

                val logMsg = "Memulai proyek ${plan.title} (${plan.woodCost} Kayu, ${plan.stoneCost} Batu) dengan ${workerIds.size} pekerja."
                notice = "AI Architect mulai membangun ${plan.title}!"
                return ArchitectStepResult(
                    curArchitect.copy(
                        decisionCycle = cycle,
                        evaluationTimer = 6f,
                        statusLabel = "Memulai: ${plan.title}",
                        activeProject = project,
                        eventLog = (curArchitect.eventLog + logMsg).takeLast(14)
                    ),
                    curBuildings,
                    curRoads,
                    curNpcs,
                    curEconomy,
                    notice
                )
            }
        }

        // Nothing needed or waiting on materials
        val statusMsg = when {
            !hasWorkshop -> "Menunggu sumber daya Bengkel (butuh 8 Kayu, 6 Batu)"
            !hasGranary -> "Desa stabil • Menunggu bahan Lumbung (10 Kayu, 4 Batu)"
            !hasGuardhouse -> "Desa makmur • Memantau kebutuhan Pos Penjaga"
            else -> "Desa Everdale Seimbang • Siklus Evaluasi #$cycle"
        }
        return ArchitectStepResult(
            curArchitect.copy(
                decisionCycle = cycle,
                evaluationTimer = 7f,
                statusLabel = statusMsg
            ),
            curBuildings,
            curRoads,
            curNpcs,
            curEconomy
        )
    }

    private fun restoreWorkers(npcs: List<NpcEntity>, workerIds: List<String>): List<NpcEntity> {
        return npcs.map { npc ->
            if (npc.id in workerIds) {
                val restored = if (npc.previousOccupation == Occupation.BUILDER) Occupation.FARMER else npc.previousOccupation
                npc.copy(
                    occupation = restored,
                    appearance = NpcLifeSimulator.appearanceForOccupation(npc.appearance, restored, npc.lifeStage),
                    memoryLog = (npc.memoryLog + "Kembali bekerja sebagai ${restored.displayName}.").takeLast(8)
                )
            } else npc
        }
    }

    private fun findValidatedSite(
        width: Float,
        depth: Float,
        buildings: List<Building>,
        nodes: List<ResourceNode>,
        anchorX: Float = TerrainEngine.VILLAGE_CENTER_X,
        anchorZ: Float = TerrainEngine.VILLAGE_CENTER_Z
    ): Pair<Float, Float>? {
        val isEverdale = hypot(anchorX - TerrainEngine.VILLAGE_CENTER_X, anchorZ - TerrainEngine.VILLAGE_CENTER_Z) < 5f
        if (isEverdale) {
            for ((dx, dz) in candidateOffsets) {
                val cx = TerrainEngine.VILLAGE_CENTER_X + (dx - 18f)
                val cz = TerrainEngine.VILLAGE_CENTER_Z + dz
                if (TerrainEngine.isValidBuildSite(cx, cz, width, depth, buildings, nodes)) {
                    return cx to cz
                }
            }
        }
        // Radial search around target region anchor
        for (radius in listOf(6f, 10f, 14f, 18f, 22f)) {
            for (step in 0 until 12) {
                val ang = step * (Math.PI.toFloat() * 2f / 12f)
                val cx = anchorX + cos(ang) * radius
                val cz = anchorZ + sin(ang) * radius
                if (TerrainEngine.isValidBuildSite(cx, cz, width, depth, buildings, nodes)) {
                    return cx to cz
                }
            }
        }
        return null
    }

    private fun defaultFurnitureFor(type: BuildingType): List<String> = when (type) {
        BuildingType.WORKSHOP -> listOf("Meja Pertukangan", "Tungku Tempa", "Rak Alat")
        BuildingType.GRANARY -> listOf("Silo Gandum", "Timbangan Hasil Bumi")
        BuildingType.GUARDHOUSE -> listOf("Menara Pengawas", "Rak Tombak", "Lentera Jaga")
        BuildingType.INN -> listOf("Meja Jamuan", "Tempat Tidur Tamu", "Perapian Hangat")
        BuildingType.AETHER_SPIRE -> listOf("Altar Kristal", "Astrolabe Aether", "Pustaka Rune")
        BuildingType.FORGE -> listOf("Tungku Baja", "Paron Tempa", "Rak Senjata")
        BuildingType.STORAGE_SHED -> listOf("Peti Kayu", "Rak Logistik")
        BuildingType.STARTER_HOUSE, BuildingType.PLAYER_CABIN -> listOf("Tempat Tidur", "Meja Kayu", "Perapian")
        else -> listOf("Lentera Minyak")
    }

    private data class PlanCandidate(
        val type: BuildingType,
        val title: String,
        val woodCost: Int,
        val stoneCost: Int,
        val isUpgrade: Boolean = false,
        val targetBuilding: Building? = null,
        val anchorX: Float = TerrainEngine.VILLAGE_CENTER_X,
        val anchorZ: Float = TerrainEngine.VILLAGE_CENTER_Z
    )
}
