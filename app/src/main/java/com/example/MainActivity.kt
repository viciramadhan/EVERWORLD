package com.example

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.example.everworld.model.GameFlowStage
import com.example.everworld.model.WorldSelection
import com.example.everworld.model.WorldSheet
import com.example.everworld.ui.components.BottomTouchControlsAndDock
import com.example.everworld.ui.components.TopHudOverlay
import com.example.everworld.ui.screens.CharacterCreationScreen
import com.example.everworld.ui.screens.TitleMenuOverlay
import com.example.everworld.ui.screens.WorldCreationScreen
import com.example.everworld.ui.sheets.ActiveSheetHost
import com.example.everworld.ui.sheets.BuildingInteriorOverlay
import com.example.everworld.ui.sheets.OfflineCatchupDialog
import com.example.everworld.ui.sheets.PauseMenuOverlay
import com.example.everworld.ui.world.World3DViewport
import com.example.everworld.viewmodel.EverworldViewModel
import com.example.ui.theme.EverworldTheme
import kotlin.math.cos
import kotlin.math.sin

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            EverworldTheme {
                EverworldApp()
            }
        }
    }
}

@Composable
fun EverworldApp(viewModel: EverworldViewModel = viewModel()) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val focusRequester = remember { FocusRequester() }
    var pressedKeys by remember { mutableStateOf(setOf<Key>()) }
    var cameraYawRad by remember { mutableFloatStateOf(1.15f) }
    var cameraResetTrigger by remember { mutableIntStateOf(0) }
    var lastJoyX by remember { mutableFloatStateOf(0f) }
    var lastJoyY by remember { mutableFloatStateOf(0f) }

    LaunchedEffect(state.flowStage) {
        if (state.flowStage == GameFlowStage.IN_GAME) {
            runCatching { focusRequester.requestFocus() }
        }
    }

    fun applyCameraRelativeMove(jx: Float, jy: Float, yaw: Float) {
        lastJoyX = jx
        lastJoyY = jy
        val worldDirX = (-jy) * sin(yaw) + jx * (-cos(yaw))
        val worldDirZ = (-jy) * cos(yaw) + jx * sin(yaw)
        viewModel.setMoveInput(worldDirX, worldDirZ)
    }

    fun syncKeyboardMovement(keys: Set<Key>) {
        var dx = 0f
        var dy = 0f
        if (Key.A in keys || Key.DirectionLeft in keys) dx -= 1f
        if (Key.D in keys || Key.DirectionRight in keys) dx += 1f
        if (Key.W in keys || Key.DirectionUp in keys) dy -= 1f
        if (Key.S in keys || Key.DirectionDown in keys) dy += 1f
        applyCameraRelativeMove(dx, dy, cameraYawRad)
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .focusRequester(focusRequester)
            .focusable()
            .onPreviewKeyEvent { event ->
                when (event.type) {
                    KeyEventType.KeyDown -> {
                        if (event.key == Key.Escape && state.flowStage == GameFlowStage.IN_GAME) {
                            when {
                                state.isPaused -> viewModel.togglePauseMenu(false)
                                state.activeInteriorBuildingId != null -> viewModel.exitBuildingInterior()
                                state.activeSheet != WorldSheet.NONE -> viewModel.closeSheet()
                                state.placementType != null -> viewModel.cancelPlacementMode()
                                else -> viewModel.togglePauseMenu(true)
                            }
                            true
                        } else if (event.key == Key.Spacebar) {
                            viewModel.triggerJump()
                            true
                        } else if (event.key == Key.E) {
                            viewModel.performContextInteract()
                            true
                        } else if (event.key == Key.C) {
                            viewModel.toggleCrouch()
                            true
                        } else if (event.key == Key.R) {
                            cameraYawRad = 1.15f
                            cameraResetTrigger++
                            true
                        } else if (event.key == Key.ShiftLeft || event.key == Key.ShiftRight) {
                            viewModel.toggleSprint()
                            true
                        } else if (event.key in setOf(
                                Key.W, Key.A, Key.S, Key.D,
                                Key.DirectionUp, Key.DirectionDown, Key.DirectionLeft, Key.DirectionRight
                            )
                        ) {
                            pressedKeys = pressedKeys + event.key
                            syncKeyboardMovement(pressedKeys)
                            true
                        } else false
                    }
                    KeyEventType.KeyUp -> {
                        if (event.key in pressedKeys) {
                            pressedKeys = pressedKeys - event.key
                            syncKeyboardMovement(pressedKeys)
                            true
                        } else false
                    }
                    else -> false
                }
            }
    ) {
        World3DViewport(
            state = state,
            cameraYawRad = cameraYawRad,
            cameraResetTrigger = cameraResetTrigger,
            onCameraOrbit = { dYaw, _, _ ->
                val nextYaw = cameraYawRad + dYaw
                cameraYawRad = nextYaw
                if (lastJoyX != 0f || lastJoyY != 0f) {
                    applyCameraRelativeMove(lastJoyX, lastJoyY, nextYaw)
                }
            },
            onSelectTarget = { viewModel.selectWorldTarget(it) },
            onTelemetry = { fps, visBld -> viewModel.updateRenderTelemetry(fps, visBld) },
            modifier = Modifier.fillMaxSize()
        )

        when (state.flowStage) {
            GameFlowStage.TITLE_MENU -> {
                TitleMenuOverlay(
                    state = state,
                    onNewWorldSetup = { viewModel.goToWorldCreation() },
                    onContinue = { viewModel.continueSavedWorld() },
                    onQuickStart = { viewModel.startNewWorld() },
                    onToggleAudio = { viewModel.toggleAudioMute() },
                    onSetSimSpeed = { viewModel.setSimulationSpeed(it) },
                    onSelectQuality = { viewModel.setGraphicsQuality(it) },
                    onSetCameraSensitivity = { viewModel.setCameraSensitivity(it) }
                )
            }

            GameFlowStage.WORLD_CREATION -> {
                WorldCreationScreen(
                    config = state.worldConfig,
                    onUpdateConfig = { viewModel.updateWorldConfig(it) },
                    onBack = { viewModel.returnToTitleMenu() },
                    onNextCharacter = { viewModel.goToCharacterCreation() }
                )
            }

            GameFlowStage.CHARACTER_CREATION -> {
                CharacterCreationScreen(
                    profile = state.player.profile,
                    worldConfig = state.worldConfig,
                    onUpdateProfile = { viewModel.updateHeroProfile(it) },
                    onBack = { viewModel.goToWorldCreation() },
                    onEnterWorld = { viewModel.launchConfiguredWorld() }
                )
            }

            GameFlowStage.IN_GAME -> {
                BackHandler(enabled = state.placementType != null) {
                    viewModel.cancelPlacementMode()
                }
                BackHandler(
                    enabled = state.activeSheet == WorldSheet.NONE &&
                        state.activeInteriorBuildingId == null &&
                        !state.isPaused &&
                        state.placementType == null &&
                        state.offlineSummary == null
                ) {
                    viewModel.togglePauseMenu(true)
                }

                TopHudOverlay(
                    state = state,
                    cameraYawRad = cameraYawRad,
                    onOpenArchitect = { viewModel.openSheet(WorldSheet.VILLAGE_ARCHITECT) },
                    onOpenQuests = { viewModel.openSheet(WorldSheet.QUESTS) },
                    onOpenPause = { viewModel.togglePauseMenu(true) },
                    onCycleSimSpeed = {
                        val next = when (state.worldConfig.simulationSpeed.toInt()) {
                            1 -> 2f
                            2 -> 3f
                            else -> 1f
                        }
                        viewModel.setSimulationSpeed(next)
                    },
                    onToggleMinimap = { viewModel.toggleMinimap() },
                    onToggleAudio = { viewModel.toggleAudioMute() },
                    onResetCamera = {
                        cameraYawRad = 1.15f
                        cameraResetTrigger++
                    },
                    modifier = Modifier.align(Alignment.TopCenter)
                )

                BottomTouchControlsAndDock(
                    state = state,
                    onMoveInput = { x, y -> applyCameraRelativeMove(x, y, cameraYawRad) },
                    onJump = { viewModel.triggerJump() },
                    onToggleSprint = { viewModel.toggleSprint() },
                    onToggleCrouch = { viewModel.toggleCrouch() },
                    onInteract = { viewModel.performContextInteract() },
                    onOpenSheet = { viewModel.openSheet(it) },
                    onRotatePlacement = { viewModel.rotatePlacement() },
                    onConfirmPlacement = { viewModel.confirmPlaceBuilding() },
                    onCancelPlacement = { viewModel.cancelPlacementMode() },
                    modifier = Modifier.align(Alignment.BottomCenter)
                )

                ActiveSheetHost(
                    state = state,
                    onClose = { viewModel.closeSheet() },
                    onConsumeItem = { viewModel.consumeItem(it) },
                    onEquipTool = { viewModel.equipTool(it) },
                    onCraft = { viewModel.craftItem(it) },
                    onEnterPlacement = { viewModel.enterPlacementMode(it) },
                    onBuyMarket = { viewModel.buyFromMarket(it) },
                    onSellMarket = { viewModel.sellToMarket(it) },
                    onDonateVillage = { viewModel.donateResourcesToVillage() },
                    onForceArchitect = { viewModel.forceArchitectEvaluation() },
                    onSaveGame = { viewModel.manualSaveGame() },
                    onResetWorld = { viewModel.resetAndCreateNewWorld() },
                    onRepairBuilding = { viewModel.repairBuildingByPlayer(it) },
                    onRemovePlayerBuilding = { viewModel.removePlayerBuilding(it) },
                    onSelectNpc = { npcId -> viewModel.selectWorldTarget(WorldSelection.SelectedNpc(npcId)) },
                    onTalkToNpc = { npcId -> viewModel.talkToNpc(npcId) },
                    onGatherNode = { nodeId -> viewModel.gatherSelectedNode(nodeId) },
                    onResearchTech = { viewModel.researchTechnology(it) },
                    onEnactPolicy = { viewModel.enactPolicy(it) },
                    onSetWaypoint = { x, z -> viewModel.setMapWaypoint(x, z) },
                    onClearWaypoint = { viewModel.clearMapWaypoint() },
                    onSimulateTimeSkip = { hours -> viewModel.simulateTimeSkip(hours) },
                    onEnterInterior = { buildingId -> viewModel.enterBuildingInterior(buildingId) },
                    onReturnToTitle = { viewModel.returnToTitleMenu() }
                )

                BuildingInteriorOverlay(
                    state = state,
                    onExitInterior = { viewModel.exitBuildingInterior() },
                    onRestAtBuilding = { buildingId -> viewModel.restAtBuilding(buildingId) },
                    onOpenSheet = { sheet -> viewModel.openSheet(sheet) }
                )

                PauseMenuOverlay(
                    state = state,
                    onResume = { viewModel.togglePauseMenu(false) },
                    onSaveGame = { viewModel.manualSaveGame() },
                    onSelectQuality = { viewModel.setGraphicsQuality(it) },
                    onSetSimSpeed = { viewModel.setSimulationSpeed(it) },
                    onSetCameraSensitivity = { viewModel.setCameraSensitivity(it) },
                    onToggleAudio = { viewModel.toggleAudioMute() },
                    onReturnToTitle = { viewModel.returnToTitleMenu() }
                )

                state.offlineSummary?.let { summary ->
                    OfflineCatchupDialog(
                        summary = summary,
                        onDismiss = { viewModel.dismissOfflineSummary() }
                    )
                }
            }
        }
    }
}

