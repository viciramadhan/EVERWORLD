package com.example.everworld.viewmodel

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.everworld.data.SaveRepository
import com.example.everworld.engine.AiWorldArchitectEngine
import com.example.everworld.engine.AudioAmbienceEngine
import com.example.everworld.engine.EcologyEngine
import com.example.everworld.engine.NpcLifeSimulator
import com.example.everworld.engine.ObjectRepairEngine
import com.example.everworld.engine.TechAndPoliticsEngine
import com.example.everworld.engine.TerrainEngine
import com.example.everworld.engine.WorldSimulationFactory
import com.example.everworld.model.Building
import com.example.everworld.model.BuildingType
import com.example.everworld.model.ChronicleCategory
import com.example.everworld.model.CraftingRecipe
import com.example.everworld.model.EverworldUiState
import com.example.everworld.model.GameFlowStage
import com.example.everworld.model.GraphicsQualityPreset
import com.example.everworld.model.HeroProfile
import com.example.everworld.model.HeroTrait
import com.example.everworld.model.NpcLodTier
import com.example.everworld.model.Occupation
import com.example.everworld.model.PlayerAnimState
import com.example.everworld.model.PlayerState
import com.example.everworld.model.Quest
import com.example.everworld.model.ResourceItem
import com.example.everworld.model.ResourceNode
import com.example.everworld.model.ResourceNodeType
import com.example.everworld.model.Season
import com.example.everworld.model.TechNode
import com.example.everworld.model.VillagePolicy
import com.example.everworld.model.WeatherIntensity
import com.example.everworld.model.WeatherType
import com.example.everworld.model.WorldConfig
import com.example.everworld.model.WorldSelection
import com.example.everworld.model.WorldSheet
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin
import kotlin.random.Random

class EverworldViewModel(application: Application) : AndroidViewModel(application) {

    private val saveRepository = SaveRepository(application.applicationContext)
    private val audioEngine = AudioAmbienceEngine()
    private val rng = Random(System.currentTimeMillis())

    private val _uiState = MutableStateFlow(
        WorldSimulationFactory.createNewWorld().copy(
            hasExistingSave = saveRepository.hasSavedWorld()
        )
    )
    val uiState: StateFlow<EverworldUiState> = _uiState.asStateFlow()

    @Volatile
    private var moveInputX: Float = 0f

    @Volatile
    private var moveInputZ: Float = 0f

    private var npcAccumulatorSec = 0f
    private var weatherTimerSec = 38f
    private var autosaveTimerSec = 25f
    private var toastTimerSec = 0f

    init {
        startSimulationLoop()
    }

    fun goToWorldCreation() {
        _uiState.update { it.copy(flowStage = GameFlowStage.WORLD_CREATION, showTitleGate = true) }
    }

    fun updateWorldConfig(config: WorldConfig) {
        TerrainEngine.configure(config)
        _uiState.update { it.copy(worldConfig = config) }
    }

    fun goToCharacterCreation() {
        _uiState.update { it.copy(flowStage = GameFlowStage.CHARACTER_CREATION, showTitleGate = true) }
    }

    fun updateHeroProfile(profile: HeroProfile) {
        _uiState.update { it.copy(player = it.player.copy(profile = profile)) }
    }

    fun returnToTitleMenu() {
        _uiState.update {
            it.copy(
                flowStage = GameFlowStage.TITLE_MENU,
                showTitleGate = true,
                isPaused = false,
                activeInteriorBuildingId = null,
                activeSheet = WorldSheet.NONE
            )
        }
    }

    fun launchConfiguredWorld() {
        val cur = _uiState.value
        val fresh = WorldSimulationFactory.createNewWorld(cur.worldConfig, cur.player.profile).copy(
            flowStage = GameFlowStage.IN_GAME,
            showTitleGate = false,
            isPaused = false,
            graphicsQuality = cur.graphicsQuality,
            cameraSensitivity = cur.cameraSensitivity,
            audioMuted = cur.audioMuted,
            hasExistingSave = saveRepository.hasSavedWorld()
        )
        _uiState.value = fresh
        saveAsync(fresh)
    }

    fun startNewWorld() {
        val cur = _uiState.value
        val fresh = WorldSimulationFactory.createNewWorld().copy(
            flowStage = GameFlowStage.IN_GAME,
            showTitleGate = false,
            isPaused = false,
            graphicsQuality = cur.graphicsQuality,
            cameraSensitivity = cur.cameraSensitivity,
            audioMuted = cur.audioMuted,
            hasExistingSave = saveRepository.hasSavedWorld()
        )
        _uiState.value = fresh
        saveAsync(fresh)
    }

    fun continueSavedWorld() {
        val loaded = saveRepository.loadWorldWithOfflineCatchup()
        if (loaded != null) {
            _uiState.value = loaded.copy(
                flowStage = GameFlowStage.IN_GAME,
                showTitleGate = false,
                isPaused = false,
                hasExistingSave = true
            )
        } else {
            startNewWorld()
        }
    }

    fun togglePauseMenu(paused: Boolean? = null) {
        audioEngine.playUiClick()
        _uiState.update { it.copy(isPaused = paused ?: !it.isPaused) }
    }

    fun setGraphicsQuality(preset: GraphicsQualityPreset) {
        audioEngine.playUiClick()
        toastTimerSec = 2.5f
        _uiState.update {
            it.copy(
                graphicsQuality = preset,
                statusToast = "Profil Grafis: ${preset.displayName}"
            )
        }
    }

    fun setCameraSensitivity(sensitivity: Float) {
        _uiState.update { it.copy(cameraSensitivity = sensitivity.coerceIn(0.4f, 2.2f)) }
    }

    fun enterBuildingInterior(buildingId: String) {
        audioEngine.playUiClick()
        _uiState.update {
            it.copy(
                activeInteriorBuildingId = buildingId,
                activeSheet = WorldSheet.NONE,
                selectedTarget = null
            )
        }
    }

    fun exitBuildingInterior() {
        audioEngine.playUiClick()
        _uiState.update { it.copy(activeInteriorBuildingId = null) }
    }

    fun restAtBuilding(buildingId: String) {
        val bld = _uiState.value.buildings.firstOrNull { it.id == buildingId } ?: return
        audioEngine.playSuccess()
        _uiState.update { state ->
            val stepped = saveRepository.runBoundedOfflineCatchup(state, 6)
            val (leveledPlayer, levelUpMsg) = applyPlayerXp(stepped.player, 12)
            val restedPlayer = leveledPlayer.copy(
                health = leveledPlayer.maxHealth,
                stamina = leveledPlayer.maxStamina,
                mana = leveledPlayer.maxMana,
                hunger = (leveledPlayer.hunger - 8f).coerceAtLeast(35f)
            )
            toastTimerSec = 3f
            stepped.copy(
                player = restedPlayer,
                activeInteriorBuildingId = null,
                statusToast = levelUpMsg ?: "Beristirahat nyenyak di ${bld.name} (HP & Stamina pulih penuh)."
            )
        }
    }

    fun setSimulationSpeed(speed: Float) {
        _uiState.update {
            it.copy(worldConfig = it.worldConfig.copy(simulationSpeed = speed.coerceIn(1f, 3f)))
        }
    }

    fun researchTechnology(tech: TechNode) {
        _uiState.update { state ->
            val next = TechAndPoliticsEngine.researchTechnology(state, tech)
            if (next.unlockedTechIds.size > state.unlockedTechIds.size) {
                audioEngine.playSuccess()
            }
            toastTimerSec = 3.5f
            next
        }
    }

    fun enactPolicy(policy: VillagePolicy) {
        _uiState.update { state ->
            audioEngine.playSuccess()
            toastTimerSec = 3f
            TechAndPoliticsEngine.enactPolicy(state, policy)
        }
    }

    fun setMapWaypoint(x: Float, z: Float) {
        _uiState.update {
            toastTimerSec = 2.5f
            it.copy(
                mapWaypoint = x to z,
                statusToast = "Penanda kompas dipasang di (${x.toInt()}, ${z.toInt()})."
            )
        }
    }

    fun clearMapWaypoint() {
        _uiState.update { it.copy(mapWaypoint = null) }
    }

    fun simulateTimeSkip(gameHours: Int) {
        _uiState.update { state ->
            val stepped = saveRepository.runBoundedOfflineCatchup(state, gameHours)
            val updatedEra = TechAndPoliticsEngine.computeEvolutionEra(
                buildings = stepped.buildings,
                population = stepped.npcs.size,
                prosperity = stepped.economy.prosperity,
                year = stepped.time.year,
                unlockedTechCount = stepped.unlockedTechIds.size
            )
            val nextChronicle = if (updatedEra != state.evolutionEra) {
                TechAndPoliticsEngine.appendChronicle(
                    stepped.chronicle,
                    stepped.time.year,
                    stepped.time.day,
                    ChronicleCategory.SOCIETY,
                    "Evolusi: ${updatedEra.title}",
                    "Peradaban ${stepped.worldConfig.worldName} berevolusi menjadi ${updatedEra.title}!"
                )
            } else stepped.chronicle
            toastTimerSec = 3.5f
            stepped.copy(
                evolutionEra = updatedEra,
                chronicle = nextChronicle,
                statusToast = "Simulasi cepat +$gameHours jam selesai."
            )
        }
    }

    fun dismissOfflineSummary() {
        _uiState.update { it.copy(offlineSummary = null) }
    }

    fun setMoveInput(x: Float, z: Float) {
        moveInputX = x.coerceIn(-1f, 1f)
        moveInputZ = z.coerceIn(-1f, 1f)
    }

    fun triggerJump() {
        audioEngine.playJump()
        _uiState.update { state ->
            state.copy(player = state.player.copy(jumpBufferTimer = 0.20f))
        }
    }

    fun toggleSprint() {
        _uiState.update { state ->
            val nextRun = !state.player.isRunning
            state.copy(
                player = state.player.copy(
                    isRunning = nextRun,
                    isCrouching = if (nextRun) false else state.player.isCrouching
                )
            )
        }
    }

    fun toggleCrouch() {
        audioEngine.playUiClick()
        _uiState.update { state ->
            val nextCrouch = !state.player.isCrouching
            state.copy(
                player = state.player.copy(
                    isCrouching = nextCrouch,
                    isRunning = if (nextCrouch) false else state.player.isRunning
                )
            )
        }
    }

    fun toggleMinimap() {
        _uiState.update { it.copy(showMinimap = !it.showMinimap) }
    }

    fun toggleAudioMute() {
        val nextMuted = !audioEngine.isMuted
        audioEngine.isMuted = nextMuted
        _uiState.update { it.copy(audioMuted = nextMuted) }
    }

    fun updateRenderTelemetry(fps: Int, visibleBuildings: Int) {
        _uiState.update { state ->
            val fullCount = state.npcs.count { it.lodTier == NpcLodTier.FULL }
            val bgCount = state.npcs.size - fullCount
            state.copy(
                performance = state.performance.copy(
                    fps = fps,
                    activeChunks = 9,
                    visibleBuildings = visibleBuildings,
                    fullAiNpcs = fullCount,
                    backgroundAiNpcs = bgCount
                )
            )
        }
    }

    fun openSheet(sheet: WorldSheet) {
        _uiState.update { it.copy(activeSheet = sheet, placementType = null) }
    }

    fun closeSheet() {
        _uiState.update { it.copy(activeSheet = WorldSheet.NONE, selectedTarget = null) }
    }

    fun selectWorldTarget(selection: WorldSelection) {
        _uiState.update {
            it.copy(selectedTarget = selection, activeSheet = WorldSheet.ENTITY_INSPECTOR)
        }
    }

    fun enterPlacementMode(type: BuildingType) {
        _uiState.update {
            it.copy(
                activeSheet = WorldSheet.NONE,
                placementType = type,
                placementRotationDeg = 0f,
                statusToast = "Mode Bangun: ${type.displayName}. Gerak untuk pilih posisi, lalu ketuk Pasang."
            )
        }
        toastTimerSec = 4f
    }

    fun rotatePlacement() {
        _uiState.update {
            it.copy(placementRotationDeg = (it.placementRotationDeg + 90f) % 360f)
        }
    }

    fun cancelPlacementMode() {
        _uiState.update { it.copy(placementType = null) }
    }

    fun confirmPlaceBuilding() {
        _uiState.update { state ->
            val type = state.placementType ?: return@update state
            val p = state.player
            val placeX = p.x + cos(p.facingAngle) * 4.0f
            val placeZ = p.z + sin(p.facingAngle) * 4.0f

            val invWood = p.inventory[ResourceItem.WOOD] ?: 0
            val invStone = p.inventory[ResourceItem.STONE] ?: 0
            if (invWood < type.woodCost || invStone < type.stoneCost) {
                toastTimerSec = 3f
                return@update state.copy(
                    statusToast = "Bahan kurang! Butuh ${type.woodCost} Kayu & ${type.stoneCost} Batu."
                )
            }

            if (!TerrainEngine.isValidBuildSite(
                    placeX,
                    placeZ,
                    type.width,
                    type.depth,
                    state.buildings,
                    state.resourceNodes
                )
            ) {
                toastTimerSec = 3f
                return@update state.copy(
                    statusToast = "Lokasi tidak valid (terlalu curam, dekat air, atau bertabrakan)."
                )
            }

            val newInv = p.inventory.toMutableMap().apply {
                this[ResourceItem.WOOD] = invWood - type.woodCost
                this[ResourceItem.STONE] = invStone - type.stoneCost
            }
            val count = state.buildings.count { it.type == type } + 1
            val inferredRegionId = when {
                placeX < -28f -> "reg_oakhaven"
                placeX > 46f -> "reg_ironcrest"
                else -> "reg_everdale"
            }
            val built = Building(
                id = "bld_player_${System.currentTimeMillis()}",
                type = type,
                name = "${type.displayName} #$count",
                x = placeX,
                z = placeZ,
                y = TerrainEngine.getHeight(placeX, placeZ),
                regionId = inferredRegionId,
                rotationDeg = state.placementRotationDeg,
                condition = 100f,
                isPlayerBuilt = true,
                furniture = if (type == BuildingType.PLAYER_CABIN) listOf("Tempat Tidur", "Peti Simpan") else listOf("Lentera")
            )

            audioEngine.playSuccess()
            val (updatedQuests, rewardCoins, rewardXp, completedTitle) = advanceQuestWithRewards(state.quests, "q_build_structure", 1)
            val (leveledPlayer, levelMsg) = applyPlayerXp(
                p.copy(inventory = newInv, coins = p.coins + rewardCoins),
                25 + rewardXp
            )
            toastTimerSec = 3.5f
            state.copy(
                player = leveledPlayer,
                buildings = state.buildings + built,
                placementType = null,
                quests = updatedQuests,
                statusToast = completedTitle?.let { "Misi selesai: $it (+$rewardCoins Koin, +$rewardXp XP)" }
                    ?: levelMsg
                    ?: "${built.name} berhasil dibangun & disimpan!"
            )
        }
    }

    fun removePlayerBuilding(buildingId: String) {
        _uiState.update { state ->
            val target = state.buildings.firstOrNull { it.id == buildingId && it.isPlayerBuilt } ?: return@update state
            val refundWood = target.type.woodCost / 2
            val refundStone = target.type.stoneCost / 2
            val inv = state.player.inventory.toMutableMap().apply {
                this[ResourceItem.WOOD] = (this[ResourceItem.WOOD] ?: 0) + refundWood
                this[ResourceItem.STONE] = (this[ResourceItem.STONE] ?: 0) + refundStone
            }
            toastTimerSec = 3f
            state.copy(
                buildings = state.buildings.filterNot { it.id == buildingId },
                player = state.player.copy(inventory = inv),
                activeSheet = WorldSheet.NONE,
                selectedTarget = null,
                statusToast = "${target.name} dibongkar (+$refundWood Kayu, +$refundStone Batu)."
            )
        }
    }

    fun repairBuildingByPlayer(buildingId: String) {
        _uiState.update { state ->
            val idx = state.buildings.indexOfFirst { it.id == buildingId }
            if (idx < 0) return@update state
            val b = state.buildings[idx]
            val inv = state.player.inventory.toMutableMap()
            val wood = inv[ResourceItem.WOOD] ?: 0
            val stone = inv[ResourceItem.STONE] ?: 0
            if (wood < 2 || stone < 1) {
                toastTimerSec = 3f
                return@update state.copy(statusToast = "Butuh 2 Kayu & 1 Batu untuk memperbaiki ${b.name}.")
            }
            inv[ResourceItem.WOOD] = wood - 2
            inv[ResourceItem.STONE] = stone - 1
            val nextBld = state.buildings.toMutableList()
            nextBld[idx] = ObjectRepairEngine.validateAndCompleteRepair(b)
            val (leveledPlayer, levelUpMsg) = applyPlayerXp(state.player, 20)
            audioEngine.playSuccess()
            toastTimerSec = 3f
            state.copy(
                buildings = nextBld,
                player = leveledPlayer.copy(inventory = inv),
                statusToast = levelUpMsg ?: "${b.name} telah diperbaiki olehmu!"
            )
        }
    }

    fun talkToNpc(npcId: String) {
        _uiState.update { state ->
            val idx = state.npcs.indexOfFirst { it.id == npcId }
            if (idx < 0) return@update state
            val npc = state.npcs[idx]
            val p = state.player
            val dist = hypot(npc.x - p.x, npc.z - p.z)
            if (dist > 8.5f) {
                toastTimerSec = 2.5f
                return@update state.copy(statusToast = "Dekati ${npc.name} (${dist.toInt()}m lagi) untuk berbincang.")
            }
            val charismaBonus = if (HeroTrait.KARISMATIK in p.profile.traits) 4 else 0
            val curRel = npc.relationships["player"] ?: 10
            val nextRel = (curRel + 8 + charismaBonus).coerceAtMost(100)
            val nextRels = npc.relationships.toMutableMap().apply { put("player", nextRel) }
            val greeting = when {
                npc.occupation == com.example.everworld.model.Occupation.MERCHANT ->
                    "Pasar Everdale selalu terbuka untuk dagangan bagus!"
                npc.occupation == com.example.everworld.model.Occupation.GUARD ->
                    "Situasi gerbang aman, pengembara."
                npc.occupation == com.example.everworld.model.Occupation.BUILDER ->
                    "Konstruksi desa terus berjalan sesuai rencana."
                npc.happiness >= 75f ->
                    "Hari yang cerah di ${state.worldConfig.worldName}! Senang bertemu denganmu, ${p.profile.name}."
                else ->
                    "Semoga perjalananmu lancar, ${p.profile.name}."
            }
            val updatedNpcs = state.npcs.toMutableList()
            updatedNpcs[idx] = npc.copy(
                relationships = nextRels,
                social = (npc.social + 15f).coerceAtMost(100f),
                memoryLog = (npc.memoryLog + "Berbincang hangat dengan ${p.profile.name}.").takeLast(8)
            )
            val (leveledPlayer, _) = applyPlayerXp(p, 5)
            audioEngine.playUiClick()
            toastTimerSec = 3.2f
            state.copy(
                npcs = updatedNpcs,
                player = leveledPlayer,
                statusToast = "${npc.name}: \"$greeting\" (Relasi $nextRel/100)"
            )
        }
    }

    fun gatherSelectedNode(nodeId: String) {
        _uiState.update { state ->
            val node = state.resourceNodes.firstOrNull { it.id == nodeId && it.remaining > 0 }
                ?: return@update state.copy(statusToast = "Sumber daya sudah habis atau sedang tumbuh kembali.")
            val dist = hypot(node.x - state.player.x, node.z - state.player.z)
            if (dist > 5.5f) {
                toastTimerSec = 2.5f
                return@update state.copy(statusToast = "Dekati ${node.type.displayName} (${dist.toInt()}m lagi) untuk mengumpulkan.")
            }
            gatherNodeState(state, node)
        }
    }

    fun performContextInteract() {
        _uiState.update { state ->
            val p = state.player
            val nearestNode = state.resourceNodes
                .filter { it.remaining > 0 }
                .minByOrNull { hypot(it.x - p.x, it.z - p.z) }
            val nodeDist = nearestNode?.let { hypot(it.x - p.x, it.z - p.z) } ?: 999f

            val nearestNpc = state.npcs.minByOrNull { hypot(it.x - p.x, it.z - p.z) }
            val npcDist = nearestNpc?.let { hypot(it.x - p.x, it.z - p.z) } ?: 999f

            val nearestBld = state.buildings.minByOrNull { hypot(it.x - p.x, it.z - p.z) }
            val bldDist = nearestBld?.let { hypot(it.x - p.x, it.z - p.z) } ?: 999f

            when {
                nodeDist <= 4.2f && nodeDist <= npcDist -> {
                    gatherNodeState(state, nearestNode!!)
                }

                npcDist <= 4.0f && nearestNpc != null -> {
                    audioEngine.playUiClick()
                    state.copy(
                        selectedTarget = WorldSelection.SelectedNpc(nearestNpc.id),
                        activeSheet = WorldSheet.ENTITY_INSPECTOR
                    )
                }

                bldDist <= 5.2f && nearestBld != null -> {
                    if (nearestBld.needsRepair) {
                        val inv = p.inventory.toMutableMap()
                        val wood = inv[ResourceItem.WOOD] ?: 0
                        val stone = inv[ResourceItem.STONE] ?: 0
                        if (wood >= 2 && stone >= 1) {
                            inv[ResourceItem.WOOD] = wood - 2
                            inv[ResourceItem.STONE] = stone - 1
                            val repaired = ObjectRepairEngine.validateAndCompleteRepair(nearestBld)
                            val updatedBlds = state.buildings.map { if (it.id == nearestBld.id) repaired else it }
                            val (leveledPlayer, levelMsg) = applyPlayerXp(p.copy(inventory = inv, gatherAnimTimer = 0.36f, animState = PlayerAnimState.GATHER), 20)
                            audioEngine.playSuccess()
                            toastTimerSec = 3f
                            state.copy(
                                buildings = updatedBlds,
                                player = leveledPlayer,
                                statusToast = levelMsg ?: "${nearestBld.name} diperbaiki (+20 XP)!"
                            )
                        } else {
                            audioEngine.playUiClick()
                            toastTimerSec = 3f
                            state.copy(
                                selectedTarget = WorldSelection.SelectedBuilding(nearestBld.id),
                                activeSheet = WorldSheet.ENTITY_INSPECTOR,
                                statusToast = "Butuh 2 Kayu & 1 Batu untuk memperbaiki ${nearestBld.name}."
                            )
                        }
                    } else if (nearestBld.type == BuildingType.MARKET) {
                        audioEngine.playUiClick()
                        state.copy(activeSheet = WorldSheet.MARKET)
                    } else {
                        audioEngine.playUiClick()
                        state.copy(
                            selectedTarget = WorldSelection.SelectedBuilding(nearestBld.id),
                            activeSheet = WorldSheet.ENTITY_INSPECTOR
                        )
                    }
                }

                else -> {
                    toastTimerSec = 2f
                    state.copy(statusToast = "Dekati pohon, batu, warga, atau bangunan untuk berinteraksi.")
                }
            }
        }
    }

    private fun gatherNodeState(state: EverworldUiState, node: ResourceNode): EverworldUiState {
        val p = state.player
        val baseToolBonus = when (p.equippedTool) {
            ResourceItem.IRON_TOOLS -> 2
            ResourceItem.WOOD_AXE -> if (node.type.yieldItem == ResourceItem.WOOD) 2 else 1
            ResourceItem.STONE_PICK -> if (node.type.yieldItem == ResourceItem.STONE || node.type.yieldItem == ResourceItem.ORE) 2 else 1
            else -> 1
        }
        val traitBonus = if (HeroTrait.RAJIN in p.profile.traits && rng.nextFloat() < 0.45f) 1 else 0
        val techBonus = when {
            node.type == ResourceNodeType.MANA_SHARD && ("tech_arcane_alchemy" in state.unlockedTechIds || HeroTrait.PEKA_MANA in p.profile.traits) -> 1
            (node.type == ResourceNodeType.ORE_VEIN || node.type == ResourceNodeType.STONE_ROCK) && "tech_steel_forging" in state.unlockedTechIds -> 1
            else -> 0
        }
        val gained = (baseToolBonus + traitBonus + techBonus).coerceAtMost(node.remaining)
        val updatedNodes = state.resourceNodes.map {
            if (it.id == node.id) {
                val left = (it.remaining - gained).coerceAtLeast(0)
                it.copy(remaining = left, respawnTimer = if (left == 0) 45f else it.respawnTimer)
            } else it
        }
        val inv = p.inventory.toMutableMap().apply {
            this[node.type.yieldItem] = (this[node.type.yieldItem] ?: 0) + gained
        }
        audioEngine.playGather()
        val (quests, rewardCoins, rewardXp, completedTitle) = advanceQuestWithRewards(state.quests, "q_gather_resources", 1)
        if (completedTitle != null) audioEngine.playSuccess()
        val (leveledPlayer, levelUpMsg) = applyPlayerXp(
            p.copy(
                inventory = inv,
                coins = p.coins + rewardCoins,
                stamina = (p.stamina - 6f).coerceAtLeast(0f),
                gatherAnimTimer = 0.42f,
                animState = PlayerAnimState.GATHER
            ),
            gained * 6 + rewardXp
        )
        toastTimerSec = 2.8f
        return state.copy(
            player = leveledPlayer,
            resourceNodes = updatedNodes,
            quests = quests,
            statusToast = completedTitle?.let { "+$gained ${node.type.yieldItem.displayName} • Misi $it (+$rewardCoins Koin)" }
                ?: levelUpMsg
                ?: "+$gained ${node.type.yieldItem.displayName}"
        )
    }

    fun craftItem(recipe: CraftingRecipe) {
        _uiState.update { state ->
            val inv = state.player.inventory.toMutableMap()
            val canCraft = recipe.ingredients.all { (item, req) -> (inv[item] ?: 0) >= req }
            if (!canCraft) {
                toastTimerSec = 2.5f
                return@update state.copy(statusToast = "Bahan belum cukup untuk ${recipe.output.displayName}.")
            }
            recipe.ingredients.forEach { (item, req) ->
                inv[item] = (inv[item] ?: 0) - req
            }
            inv[recipe.output] = (inv[recipe.output] ?: 0) + recipe.outputAmount
            val equipped = if (recipe.output in listOf(ResourceItem.WOOD_AXE, ResourceItem.STONE_PICK, ResourceItem.IRON_TOOLS)) {
                recipe.output
            } else state.player.equippedTool

            audioEngine.playSuccess()
            val (quests, rewardCoins, rewardXp, completedTitle) = advanceQuestWithRewards(state.quests, "q_craft_item", 1)
            val (leveledPlayer, levelMsg) = applyPlayerXp(
                state.player.copy(
                    inventory = inv,
                    equippedTool = equipped,
                    coins = state.player.coins + rewardCoins
                ),
                15 + rewardXp
            )
            toastTimerSec = 2.8f
            state.copy(
                player = leveledPlayer,
                quests = quests,
                statusToast = completedTitle?.let { "Merakit ${recipe.output.displayName} • Misi $it (+$rewardCoins Koin)" }
                    ?: levelMsg
                    ?: "Berhasil merakit ${recipe.outputAmount}x ${recipe.output.displayName}!"
            )
        }
    }

    fun consumeItem(item: ResourceItem) {
        if (!item.isEdible) return
        _uiState.update { state ->
            val inv = state.player.inventory.toMutableMap()
            val qty = inv[item] ?: 0
            if (qty <= 0) return@update state
            inv[item] = qty - 1
            audioEngine.playUiClick()
            toastTimerSec = 2f
            state.copy(
                player = state.player.copy(
                    inventory = inv,
                    hunger = (state.player.hunger + item.hungerRestore).coerceAtMost(100f),
                    health = (state.player.health + item.healRestore).coerceAtMost(state.player.maxHealth),
                    mana = (state.player.mana + item.manaRestore).coerceAtMost(state.player.maxMana)
                ),
                statusToast = "Memakai ${item.displayName} (+${item.hungerRestore.toInt()} Lapar, +${item.manaRestore.toInt()} Mana)"
            )
        }
    }

    fun equipTool(item: ResourceItem) {
        _uiState.update { state ->
            if ((state.player.inventory[item] ?: 0) <= 0) return@update state
            audioEngine.playUiClick()
            state.copy(
                player = state.player.copy(equippedTool = item),
                statusToast = "${item.displayName} digunakan."
            )
        }
        toastTimerSec = 2f
    }

    fun buyFromMarket(item: ResourceItem) {
        _uiState.update { state ->
            val rawPrice = state.economy.marketPrices[item] ?: item.basePrice
            val discount = if (HeroTrait.KARISMATIK in state.player.profile.traits) 0.88f else 1.0f
            val price = (rawPrice * discount).toInt().coerceAtLeast(1)
            if (state.player.coins < price) {
                toastTimerSec = 2.5f
                return@update state.copy(statusToast = "Koin tidak cukup (butuh $price Koin).")
            }
            val inv = state.player.inventory.toMutableMap().apply {
                this[item] = (this[item] ?: 0) + 1
            }
            val econ = state.economy.copy(
                treasury = state.economy.treasury + price,
                tradeHistory = (state.economy.tradeHistory + "Pemain membeli 1x ${item.displayName} ($price Koin)").takeLast(12)
            )
            audioEngine.playCoin()
            val (quests, rewardCoins, rewardXp, completedTitle) = advanceQuestWithRewards(state.quests, "q_trade_market", 1)
            val (leveledPlayer, _) = applyPlayerXp(
                state.player.copy(coins = state.player.coins - price + rewardCoins, inventory = inv),
                rewardXp
            )
            toastTimerSec = 2.8f
            state.copy(
                player = leveledPlayer,
                economy = econ,
                quests = quests,
                statusToast = completedTitle?.let { "Misi selesai: $it (+$rewardCoins Koin)" }
                    ?: "Membeli 1x ${item.displayName} (-$price Koin)"
            )
        }
    }

    fun sellToMarket(item: ResourceItem) {
        _uiState.update { state ->
            val qty = state.player.inventory[item] ?: 0
            if (qty <= 0) return@update state
            val charismaBonus = if (HeroTrait.KARISMATIK in state.player.profile.traits) 0.98f else 0.85f
            val sellPrice = ((state.economy.marketPrices[item] ?: item.basePrice) * charismaBonus).toInt().coerceAtLeast(1)
            val inv = state.player.inventory.toMutableMap().apply {
                this[item] = qty - 1
            }
            val econ = state.economy.copy(
                woodSupply = if (item == ResourceItem.WOOD) state.economy.woodSupply + 1 else state.economy.woodSupply,
                stoneSupply = if (item == ResourceItem.STONE) state.economy.stoneSupply + 1 else state.economy.stoneSupply,
                foodSupply = if (item == ResourceItem.WHEAT || item == ResourceItem.BREAD) state.economy.foodSupply + 1 else state.economy.foodSupply,
                oreSupply = if (item == ResourceItem.ORE) state.economy.oreSupply + 1 else state.economy.oreSupply,
                tradeHistory = (state.economy.tradeHistory + "Pemain menjual 1x ${item.displayName} (+$sellPrice Koin)").takeLast(12)
            )
            audioEngine.playCoin()
            val (quests, rewardCoins, rewardXp, completedTitle) = advanceQuestWithRewards(state.quests, "q_trade_market", 1)
            val (leveledPlayer, _) = applyPlayerXp(
                state.player.copy(coins = state.player.coins + sellPrice + rewardCoins, inventory = inv),
                rewardXp
            )
            toastTimerSec = 2.8f
            state.copy(
                player = leveledPlayer,
                economy = econ,
                quests = quests,
                statusToast = completedTitle?.let { "Menjual ${item.displayName} • Misi $it (+$rewardCoins Koin)" }
                    ?: "Menjual 1x ${item.displayName} (+$sellPrice Koin)"
            )
        }
    }

    fun donateResourcesToVillage() {
        _uiState.update { state ->
            val inv = state.player.inventory.toMutableMap()
            val woodGive = minOf(4, inv[ResourceItem.WOOD] ?: 0)
            val stoneGive = minOf(3, inv[ResourceItem.STONE] ?: 0)
            if (woodGive == 0 && stoneGive == 0) {
                toastTimerSec = 2.5f
                return@update state.copy(statusToast = "Bawa minimal Kayu atau Batu untuk disumbangkan ke Everdale.")
            }
            inv[ResourceItem.WOOD] = (inv[ResourceItem.WOOD] ?: 0) - woodGive
            inv[ResourceItem.STONE] = (inv[ResourceItem.STONE] ?: 0) - stoneGive
            val (leveledPlayer, levelMsg) = applyPlayerXp(state.player.copy(inventory = inv), 20)
            audioEngine.playSuccess()
            toastTimerSec = 3f
            state.copy(
                player = leveledPlayer,
                economy = state.economy.copy(
                    woodSupply = state.economy.woodSupply + woodGive,
                    stoneSupply = state.economy.stoneSupply + stoneGive,
                    prosperity = (state.economy.prosperity + 2).coerceAtMost(100)
                ),
                statusToast = levelMsg ?: "Menyumbangkan $woodGive Kayu & $stoneGive Batu ke kas Desa Everdale!"
            )
        }
    }

    fun forceArchitectEvaluation() {
        _uiState.update { state ->
            val result = AiWorldArchitectEngine.step(
                architect = state.architect,
                buildings = state.buildings,
                roads = state.roads,
                npcs = state.npcs,
                resourceNodes = state.resourceNodes,
                economy = state.economy,
                dtSeconds = 2f,
                forceEvaluate = true,
                unlockedTechIds = state.unlockedTechIds,
                policy = state.society.activePolicy
            )
            val nextChronicle = if (result.notification != null) {
                TechAndPoliticsEngine.appendChronicle(
                    state.chronicle, state.time.year, state.time.day,
                    ChronicleCategory.ARCHITECT, "Karya AI World Architect", result.notification
                )
            } else state.chronicle
            val nextEra = TechAndPoliticsEngine.computeEvolutionEra(
                buildings = result.buildings,
                population = result.npcs.size,
                prosperity = result.economy.prosperity,
                year = state.time.year,
                unlockedTechCount = state.unlockedTechIds.size
            )
            toastTimerSec = 3.5f
            state.copy(
                architect = result.architect,
                buildings = result.buildings,
                roads = result.roads,
                npcs = result.npcs,
                economy = result.economy,
                evolutionEra = nextEra,
                chronicle = nextChronicle,
                statusToast = result.notification ?: result.architect.statusLabel
            )
        }
    }

    fun manualSaveGame() {
        val snapshot = _uiState.value
        viewModelScope.launch(Dispatchers.IO) {
            val ok = saveRepository.saveWorld(snapshot)
            toastTimerSec = 3f
            _uiState.update {
                it.copy(
                    hasExistingSave = true,
                    lastSavedTimestamp = System.currentTimeMillis(),
                    statusToast = if (ok) "Dunia & AI Architect berhasil disimpan!" else "Gagal menyimpan dunia."
                )
            }
        }
    }

    private fun saveAsync(snapshot: EverworldUiState) {
        viewModelScope.launch(Dispatchers.IO) {
            saveRepository.saveWorld(snapshot)
        }
    }

    fun resetAndCreateNewWorld() {
        saveRepository.deleteSaves()
        startNewWorld()
    }

    private fun startSimulationLoop() {
        viewModelScope.launch {
            val dt = 1f / 30f
            while (isActive) {
                delay(33L)
                val current = _uiState.value
                if (!current.isLoaded || current.showTitleGate || current.isPaused) continue

                tickSimulation(dt)
            }
        }
    }

    private fun tickSimulation(dt: Float) {
        _uiState.update { state ->
            if (toastTimerSec > 0f) toastTimerSec -= dt
            val clearedToast = if (toastTimerSec <= 0f) null else state.statusToast

            val timeScale = state.worldConfig.simulationSpeed.coerceIn(1f, 3f)
            val gameMinElapsed = dt * 2.5f * timeScale
            val rawMin = state.time.minuteOfDay + gameMinElapsed
            val dayRoll = rawMin >= 1440f
            val nextDayRaw = if (dayRoll) state.time.day + 1 else state.time.day
            val nextYear = if (nextDayRaw > 120) state.time.year + 1 else state.time.year
            val normDay = if (nextDayRaw > 120) 1 else nextDayRaw
            val nextSeason = Season.entries[((normDay - 1) / 30) % Season.entries.size]
            val nextTime = state.time.copy(
                minuteOfDay = rawMin % 1440f,
                day = normDay,
                year = nextYear,
                season = nextSeason
            )

            weatherTimerSec -= dt
            var nextWeather = state.weather
            var nextWind = state.windStrength
            if (weatherTimerSec <= 0f) {
                weatherTimerSec = 32f + rng.nextFloat() * 35f
                val stormThreshold = when (state.worldConfig.weatherIntensity) {
                    WeatherIntensity.CALM -> 10
                    WeatherIntensity.DYNAMIC -> 9
                    WeatherIntensity.HARSH -> 7
                }
                val roll = rng.nextInt(10)
                nextWeather = when {
                    roll <= 4 -> WeatherType.CERAH
                    roll <= 6 -> WeatherType.KABUT
                    roll < stormThreshold -> WeatherType.HUJAN
                    else -> WeatherType.BADAI_PETIR
                }
                nextWind = when (nextWeather) {
                    WeatherType.BADAI_PETIR -> 0.85f
                    WeatherType.HUJAN -> 0.55f
                    WeatherType.KABUT -> 0.2f
                    WeatherType.CERAH -> 0.25f
                }
            }
            val flashAlpha = if (nextWeather == WeatherType.BADAI_PETIR && rng.nextFloat() < 0.008f) 0.45f
            else (state.lightningFlashAlpha - dt * 1.8f).coerceAtLeast(0f)

            var p = state.player
            val inputMag = hypot(moveInputX, moveInputZ)
            val isCrouching = p.isCrouching && !p.isSwimming && !p.isRunning
            val canSprint = p.isRunning && !isCrouching && p.stamina > 5f && !p.isSwimming && inputMag > 0.1f
            val traitSpeedMult = if (HeroTrait.CEPAT in p.profile.traits) 1.12f else 1.0f
            val baseSpeed = when {
                p.isSwimming -> 3.4f
                isCrouching -> 3.1f * traitSpeedMult
                canSprint -> 8.6f * traitSpeedMult
                else -> 5.2f * traitSpeedMult
            }

            val moveX = if (inputMag > 0.05f) (moveInputX / inputMag.coerceAtLeast(1f)) * baseSpeed * dt else 0f
            val moveZ = if (inputMag > 0.05f) (moveInputZ / inputMag.coerceAtLeast(1f)) * baseSpeed * dt else 0f

            var nextX = (p.x + moveX).coerceIn(-92f, 92f)
            var nextZ = (p.z + moveZ).coerceIn(-92f, 92f)

            fun collidesAt(cx: Float, cz: Float): Boolean {
                if (state.buildings.any { b -> TerrainEngine.isPointInsideBuilding(cx, cz, b, padding = 0.05f) }) {
                    return true
                }
                return state.resourceNodes.any { n ->
                    n.remaining > 0 && n.type in listOf(
                        ResourceNodeType.TREE,
                        ResourceNodeType.STONE_ROCK,
                        ResourceNodeType.ORE_VEIN,
                        ResourceNodeType.CAVE_ENTRANCE
                    ) && hypot(cx - n.x, cz - n.z) < (0.85f * n.scale)
                }
            }

            if (collidesAt(nextX, p.z)) nextX = p.x
            if (collidesAt(nextX, nextZ)) nextZ = p.z

            var surfaceY = TerrainEngine.getSurfaceHeight(nextX, nextZ, state.roads)
            var rawGroundY = TerrainEngine.getHeight(nextX, nextZ)
            var onBridge = surfaceY > rawGroundY + 0.12f

            // Block walking straight up sheer cliffs unless airborne/jumping
            if (!onBridge && p.isGrounded && (surfaceY - p.y) > 0.58f && p.jumpBufferTimer <= 0f) {
                nextX = p.x
                nextZ = p.z
                surfaceY = TerrainEngine.getSurfaceHeight(nextX, nextZ, state.roads)
                rawGroundY = TerrainEngine.getHeight(nextX, nextZ)
                onBridge = surfaceY > rawGroundY + 0.12f
            }

            val inWater = !onBridge && rawGroundY < TerrainEngine.WATER_LEVEL
            val floorY = if (inWater) TerrainEngine.WATER_LEVEL - 0.35f else surfaceY

            var nextY = p.y
            var nextVy = p.vy
            var grounded = p.isGrounded
            var coyote = if (grounded) 0.14f else (p.coyoteTimer - dt).coerceAtLeast(0f)
            var jumpBuffer = (p.jumpBufferTimer - dt).coerceAtLeast(0f)
            var nextFallTime = if (!grounded && nextVy < -0.5f) p.fallTime + dt else 0f
            var nextLandTimer = (p.landingTimer - dt).coerceAtLeast(0f)
            val nextGatherTimer = (p.gatherAnimTimer - dt).coerceAtLeast(0f)

            if (jumpBuffer > 0f && (coyote > 0f || inWater)) {
                nextVy = if (inWater) 4.6f else 6.4f
                grounded = false
                coyote = 0f
                jumpBuffer = 0f
            }

            nextVy -= 18.0f * dt
            nextY += nextVy * dt

            if (nextY <= floorY || (nextY - floorY < 0.06f && nextVy <= 0f)) {
                if (!grounded && nextFallTime > 0.28f) {
                    nextLandTimer = 0.22f
                }
                nextY = floorY
                nextVy = 0f
                grounded = true
                coyote = 0.14f
                nextFallTime = 0f
            } else {
                grounded = false
            }

            if (inputMag > 0.18f && (grounded || inWater)) {
                val surf = when {
                    inWater -> "water"
                    onBridge -> "wood"
                    TerrainEngine.getRoadProximity(nextX, nextZ, state.roads) < 1.15f -> "stone"
                    else -> "grass"
                }
                audioEngine.playFootstep(surf)
            }

            val facing = if (inputMag > 0.08f) atan2(moveInputZ, moveInputX) else p.facingAngle
            val energyDrainMult = if (HeroTrait.HEMAT_ENERGI in p.profile.traits) 0.75f else 1.0f
            val nextStamina = when {
                canSprint -> (p.stamina - 12f * energyDrainMult * dt).coerceAtLeast(0f)
                inWater && inputMag > 0.1f -> (p.stamina - 5.5f * energyDrainMult * dt).coerceAtLeast(0f)
                else -> (p.stamina + 9f * dt).coerceAtMost(p.maxStamina)
            }
            val nextHunger = (p.hunger - 0.14f * energyDrainMult * dt).coerceAtLeast(0f)
            val nearWarmth = state.buildings.any { b ->
                (b.type == BuildingType.CAMPFIRE || b.type == BuildingType.WELL) &&
                    hypot(b.x - nextX, b.z - nextZ) <= 5.5f
            }
            val nextHealth = when {
                inWater && nextStamina <= 0.5f -> (p.health - 1.6f * dt).coerceAtLeast(5f)
                nextHunger <= 0f -> (p.health - 0.6f * dt).coerceAtLeast(5f)
                !inWater && nextHunger >= 75f && !canSprint ->
                    (p.health + (if (nearWarmth) 1.2f else 0.35f) * dt).coerceAtMost(p.maxHealth)
                else -> p.health
            }
            val manaRegenRate = 1.2f +
                (if (HeroTrait.PEKA_MANA in p.profile.traits) 1.0f else 0f) +
                (if ("tech_crystal_lanterns" in state.unlockedTechIds) 1.1f else 0f) +
                (if (state.society.activePolicy == VillagePolicy.ARCANE_PATRONAGE) 0.9f else 0f)
            val nextMana = (p.mana + manaRegenRate * dt).coerceAtMost(p.maxMana)

            val anim = when {
                nextGatherTimer > 0f -> PlayerAnimState.GATHER
                inWater -> PlayerAnimState.SWIM
                !grounded && nextVy < -1.2f -> PlayerAnimState.FALL
                !grounded -> PlayerAnimState.JUMP
                nextLandTimer > 0f && inputMag < 0.1f -> PlayerAnimState.LAND
                isCrouching && grounded -> PlayerAnimState.CROUCH
                inputMag > 0.1f && canSprint -> PlayerAnimState.RUN
                inputMag > 0.1f -> PlayerAnimState.WALK
                else -> PlayerAnimState.IDLE
            }

            p = p.copy(
                x = nextX, z = nextZ, y = nextY, vy = nextVy, facingAngle = facing,
                isGrounded = grounded, isSwimming = inWater,
                isRunning = if (nextStamina <= 1f) false else p.isRunning,
                isCrouching = if (inWater) false else isCrouching,
                jumpBufferTimer = jumpBuffer, coyoteTimer = coyote,
                gatherAnimTimer = nextGatherTimer, fallTime = nextFallTime, landingTimer = nextLandTimer,
                stamina = nextStamina, hunger = nextHunger, health = nextHealth, mana = nextMana, animState = anim
            )

            // Clear waypoint automatically when player arrives nearby
            val nextWaypoint = state.mapWaypoint?.takeIf { (wx, wz) -> hypot(p.x - wx, p.z - wz) > 4.5f }

            val updatedNodes = state.resourceNodes.map { node ->
                if (node.remaining <= 0) {
                    val t = node.respawnTimer - dt
                    if (t <= 0f) node.copy(remaining = node.type.maxAmount, respawnTimer = 0f)
                    else node.copy(respawnTimer = t)
                } else node
            }

            npcAccumulatorSec += dt
            var nextNpcs = state.npcs
            var nextWildlife = state.wildlife
            var nextBuildings = state.buildings
            var nextRoads = state.roads
            var nextRegions = state.regions
            var nextEconomy = state.economy
            var nextArchitect = state.architect
            var nextChronicle = state.chronicle
            var nextToast = clearedToast

            if (npcAccumulatorSec >= 0.5f || dayRoll) {
                val simDt = npcAccumulatorSec.coerceAtLeast(0.5f)
                npcAccumulatorSec = 0f

                val wearScale = if ("tech_masonry_guild" in state.unlockedTechIds) 0.7f else 1.0f
                nextBuildings = ObjectRepairEngine.applyWeatherWear(
                    buildings = nextBuildings,
                    weather = nextWeather,
                    gameMinutesElapsed = simDt * 2.5f * wearScale,
                    policy = state.society.activePolicy
                )

                val npcStep = NpcLifeSimulator.stepNpcs(
                    npcs = nextNpcs,
                    buildings = nextBuildings,
                    roads = nextRoads,
                    regions = nextRegions,
                    economy = nextEconomy,
                    time = nextTime,
                    weather = nextWeather,
                    activeProject = nextArchitect.activeProject,
                    playerX = p.x,
                    playerZ = p.z,
                    unlockedTechIds = state.unlockedTechIds,
                    policy = state.society.activePolicy,
                    dtSeconds = simDt,
                    gameMinutesElapsed = simDt * 2.5f * timeScale,
                    dayRolledOver = dayRoll,
                    rng = rng
                )
                nextNpcs = npcStep.npcs
                nextEconomy = npcStep.economy
                nextRegions = npcStep.regions
                if (npcStep.events.isNotEmpty()) {
                    nextToast = npcStep.events.last()
                    toastTimerSec = 3.5f
                    nextChronicle = TechAndPoliticsEngine.appendChronicle(
                        nextChronicle, nextTime.year, nextTime.day,
                        ChronicleCategory.SOCIETY, "Kabar Warga", npcStep.events.last()
                    )
                }

                nextWildlife = EcologyEngine.stepWildlife(
                    wildlife = nextWildlife,
                    buildings = nextBuildings,
                    playerX = p.x,
                    playerZ = p.z,
                    playerSprinting = canSprint,
                    playerCrouching = isCrouching,
                    weather = nextWeather,
                    dtSeconds = simDt,
                    rng = rng
                )

                val archStep = AiWorldArchitectEngine.step(
                    architect = nextArchitect,
                    buildings = nextBuildings,
                    roads = nextRoads,
                    npcs = nextNpcs,
                    resourceNodes = updatedNodes,
                    economy = nextEconomy,
                    dtSeconds = simDt,
                    unlockedTechIds = state.unlockedTechIds,
                    policy = state.society.activePolicy
                )
                nextArchitect = archStep.architect
                nextBuildings = archStep.buildings
                nextRoads = archStep.roads
                nextNpcs = archStep.npcs
                nextEconomy = archStep.economy
                if (archStep.notification != null) {
                    nextToast = archStep.notification
                    toastTimerSec = 4f
                    nextChronicle = TechAndPoliticsEngine.appendChronicle(
                        nextChronicle, nextTime.year, nextTime.day,
                        ChronicleCategory.ARCHITECT, "Karya AI World Architect", archStep.notification
                    )
                }
            }

            val nextEra = TechAndPoliticsEngine.computeEvolutionEra(
                buildings = nextBuildings,
                population = nextNpcs.size,
                prosperity = nextEconomy.prosperity,
                year = nextTime.year,
                unlockedTechCount = state.unlockedTechIds.size
            )
            if (nextEra != state.evolutionEra) {
                nextChronicle = TechAndPoliticsEngine.appendChronicle(
                    nextChronicle, nextTime.year, nextTime.day,
                    ChronicleCategory.SOCIETY, "Evolusi: ${nextEra.title}",
                    "Peradaban ${state.worldConfig.worldName} berkembang ke era ${nextEra.title}!"
                )
                nextToast = "Selamat! Dunia berevolusi menjadi ${nextEra.title}!"
                toastTimerSec = 4f
            }

            // Regional discovery & exploration quests
            var nextDiscovered = state.discoveredRegionIds
            nextRegions.forEach { reg ->
                if (reg.id !in nextDiscovered && hypot(p.x - reg.centerX, p.z - reg.centerZ) < 16f) {
                    nextDiscovered = nextDiscovered + reg.id
                    p = applyPlayerXp(p, 35).first
                    nextChronicle = TechAndPoliticsEngine.appendChronicle(
                        nextChronicle, nextTime.year, nextTime.day,
                        ChronicleCategory.HERO, "Penemuan Wilayah: ${reg.name}",
                        "${p.profile.name} menjelajahi ${reg.name} (${reg.specialty})."
                    )
                    nextToast = "Wilayah Baru Ditemukan: ${reg.name} (+35 XP)"
                    toastTimerSec = 3.5f
                }
            }

            var nextQuests = state.quests
            val regionVisits = listOf(
                Triple("q_visit_everdale", 18f, 0f),
                Triple("q_visit_oakhaven", -44f, 16f),
                Triple("q_visit_ironcrest", 58f, -14f)
            )
            for ((qid, rx, rz) in regionVisits) {
                if (hypot(p.x - rx, p.z - rz) < 12f) {
                    val (updatedQ, rCoins, rXp, doneTitle) = advanceQuestWithRewards(nextQuests, qid, 1)
                    nextQuests = updatedQ
                    if (doneTitle != null) {
                        p = applyPlayerXp(p.copy(coins = p.coins + rCoins), rXp).first
                        audioEngine.playSuccess()
                        nextToast = "Misi selesai: $doneTitle (+$rCoins Koin, +$rXp XP)"
                        toastTimerSec = 3.5f
                    }
                }
            }

            val (cx, cz) = TerrainEngine.getChunkCoords(p.x, p.z)
            val biome = TerrainEngine.getBiome(p.x, p.z)
            val chunkLabel = "Chunk ($cx, $cz) • ${biome.displayName}"

            autosaveTimerSec -= dt
            var savedTs = state.lastSavedTimestamp
            val nextState = state.copy(
                time = nextTime,
                weather = nextWeather,
                windStrength = nextWind,
                player = p,
                regions = nextRegions,
                discoveredRegionIds = nextDiscovered,
                npcs = nextNpcs,
                wildlife = nextWildlife,
                buildings = nextBuildings,
                roads = nextRoads,
                resourceNodes = updatedNodes,
                economy = nextEconomy,
                evolutionEra = nextEra,
                chronicle = nextChronicle,
                architect = nextArchitect,
                quests = nextQuests,
                mapWaypoint = nextWaypoint,
                statusToast = nextToast,
                activeChunkLabel = chunkLabel,
                lightningFlashAlpha = flashAlpha
            )

            if (autosaveTimerSec <= 0f) {
                autosaveTimerSec = 25f
                saveAsync(nextState)
                savedTs = System.currentTimeMillis()
            }

            nextState.copy(lastSavedTimestamp = savedTs, hasExistingSave = savedTs > 0L || state.hasExistingSave)
        }
    }

    private data class QuestAdvanceResult(
        val quests: List<Quest>,
        val rewardCoins: Int,
        val rewardXp: Int,
        val completedTitle: String?
    )

    private fun applyPlayerXp(player: PlayerState, addedXp: Int): Pair<PlayerState, String?> {
        if (addedXp <= 0) return player to null
        val newXp = player.xp + addedXp
        val newLevel = 1 + newXp / 100
        if (newLevel <= player.level) {
            return player.copy(xp = newXp) to null
        }
        val levelsGained = newLevel - player.level
        val newMaxHp = player.maxHealth + levelsGained * 5f
        val newMaxMana = player.maxMana + levelsGained * 5f
        val healedHp = (player.health + 12f * levelsGained).coerceAtMost(newMaxHp)
        audioEngine.playSuccess()
        return player.copy(
            xp = newXp,
            level = newLevel,
            maxHealth = newMaxHp,
            maxMana = newMaxMana,
            health = healedHp
        ) to "Naik Level $newLevel! (+${levelsGained * 5} Max HP & Mana)"
    }

    private fun advanceQuestWithRewards(quests: List<Quest>, questId: String, delta: Int): QuestAdvanceResult {
        var rewardCoins = 0
        var rewardXp = 0
        var completedTitle: String? = null
        val updated = quests.map { q ->
            if (q.id == questId && !q.isCompleted) {
                val nextCount = (q.currentCount + delta).coerceAtMost(q.targetCount)
                val done = nextCount >= q.targetCount
                if (done) {
                    toastTimerSec = 3.5f
                    rewardCoins = q.rewardCoins
                    rewardXp = q.rewardXp
                    completedTitle = q.title
                }
                q.copy(currentCount = nextCount, isCompleted = done)
            } else q
        }
        return QuestAdvanceResult(updated, rewardCoins, rewardXp, completedTitle)
    }
}
