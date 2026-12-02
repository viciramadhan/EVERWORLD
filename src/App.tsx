import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BottomTouchControlsAndDock, TopHudOverlay } from './components/hud/HudAndControls';
import {
  CharacterCreationScreen,
  TitleMenuOverlay,
  WorldCreationScreen,
} from './components/screens/TitleAndSetupScreens';
import { ActiveSheetHost } from './components/sheets/CoreAndGameSheets';
import {
  BuildingInteriorOverlay,
  OfflineCatchupDialog,
  PauseMenuOverlay,
} from './components/sheets/OverlaysAndInteriors';
import { World3DViewport } from './components/world/World3DViewport';
import { GameFlowStage } from './model/blueprintModels';
import { WorldSelection, WorldSheet } from './model/worldModels';
import { EverworldProvider, useEverworld } from './state/useEverworldStore';

function computeBearingDeg(yawRad: number): number {
  const rawDeg =
    ((Math.atan2(Math.sin(yawRad), -Math.cos(yawRad)) * 180) / Math.PI + 360) % 360;
  return Math.round(rawDeg) % 360;
}

const EverworldRootContent: React.FC = () => {
  const {
    state,
    stateRef,
    goToWorldCreation,
    updateWorldConfig,
    goToCharacterCreation,
    updateHeroProfile,
    returnToTitleMenu,
    launchConfiguredWorld,
    startNewWorld,
    continueSavedWorld,
    togglePauseMenu,
    setGraphicsQuality,
    setCameraSensitivity,
    enterBuildingInterior,
    exitBuildingInterior,
    restAtBuilding,
    setSimulationSpeed,
    researchTechnology,
    enactPolicy,
    setMapWaypoint,
    clearMapWaypoint,
    simulateTimeSkip,
    dismissOfflineSummary,
    setMoveInput,
    triggerJump,
    toggleSprint,
    toggleCrouch,
    toggleMinimap,
    toggleAudioMute,
    updateRenderTelemetry,
    openSheet,
    closeSheet,
    selectWorldTarget,
    enterPlacementMode,
    rotatePlacement,
    cancelPlacementMode,
    confirmPlaceBuilding,
    removePlayerBuilding,
    repairBuildingByPlayer,
    talkToNpc,
    chatWithNpc,
    giveItemToNpc,
    gatherSelectedNode,
    interactWithWildlife,
    performContextInteract,
    craftItem,
    consumeItem,
    equipTool,
    buyFromMarket,
    sellToMarket,
    donateResourcesToVillage,
    forceArchitectEvaluation,
    manualSaveGame,
    resetAndCreateNewWorld,
  } = useEverworld();

  const [compassYawDeg, setCompassYawDeg] = useState(() => computeBearingDeg(1.15));
  const [cameraResetTrigger, setCameraResetTrigger] = useState(0);
  const cameraYawRef = useRef(1.15);

  const handleCameraYawChange = useCallback((yawRad: number) => {
    cameraYawRef.current = yawRad;
    const deg = computeBearingDeg(yawRad);
    setCompassYawDeg((prev) => (prev === deg ? prev : deg));
  }, []);

  const handleResetCamera = useCallback(() => {
    cameraYawRef.current = 1.15;
    const deg = computeBearingDeg(1.15);
    setCompassYawDeg((prev) => (prev === deg ? prev : deg));
    setCameraResetTrigger((c) => c + 1);
  }, []);

  const keysHeldRef = useRef<Set<string>>(new Set());

  // Recompute camera-relative movement vector whenever joystick/WASD keys change
  const recomputeKeyboardVector = useCallback(() => {
    const keys = keysHeldRef.current;
    let jx = 0;
    let jy = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) jx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) jx += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) jy -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) jy += 1;

    if (jx === 0 && jy === 0) {
      setMoveInput(0, 0);
      return;
    }
    const len = Math.hypot(jx, jy);
    const nx = jx / len;
    const ny = jy / len;
    const yaw = cameraYawRef.current;
    const worldDirX = -ny * Math.sin(yaw) + nx * -Math.cos(yaw);
    const worldDirZ = -ny * Math.cos(yaw) + nx * Math.sin(yaw);
    setMoveInput(worldDirX, worldDirZ);
  }, [setMoveInput]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement &&
        ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)
      ) {
        return;
      }

      if (e.code === 'Escape') {
        if (state.activeInteriorBuildingId) {
          exitBuildingInterior();
        } else if (state.activeSheet !== WorldSheet.NONE) {
          closeSheet();
        } else if (state.flowStage === GameFlowStage.IN_GAME) {
          togglePauseMenu();
        }
        return;
      }

      if (state.flowStage !== GameFlowStage.IN_GAME || state.isPaused) return;

      if (
        ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(
          e.code
        )
      ) {
        keysHeldRef.current.add(e.code);
        recomputeKeyboardVector();
      } else if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        triggerJump();
      } else if (e.code === 'KeyE' && !e.repeat) {
        performContextInteract();
      } else if (e.code === 'KeyC' && !e.repeat) {
        toggleCrouch();
      } else if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) {
        toggleSprint();
      } else if (e.code === 'KeyR' && !e.repeat) {
        handleResetCamera();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (keysHeldRef.current.has(e.code)) {
        keysHeldRef.current.delete(e.code);
        recomputeKeyboardVector();
      }
    };

    const handleBlur = () => {
      keysHeldRef.current.clear();
      setMoveInput(0, 0);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [
    state.flowStage,
    state.isPaused,
    state.activeSheet,
    state.activeInteriorBuildingId,
    closeSheet,
    exitBuildingInterior,
    handleResetCamera,
    performContextInteract,
    recomputeKeyboardVector,
    setMoveInput,
    toggleCrouch,
    togglePauseMenu,
    toggleSprint,
    triggerJump,
  ]);

  const handleJoystickMove = useCallback(
    (jx: number, jy: number) => {
      if (jx === 0 && jy === 0) {
        setMoveInput(0, 0);
        return;
      }
      const yaw = cameraYawRef.current;
      const worldDirX = -jy * Math.sin(yaw) + jx * -Math.cos(yaw);
      const worldDirZ = -jy * Math.cos(yaw) + jx * Math.sin(yaw);
      setMoveInput(worldDirX, worldDirZ);
    },
    [setMoveInput]
  );

  const handleSelectTarget = useCallback(
    (sel: WorldSelection) => {
      const cur = stateRef.current;
      if (cur.flowStage === GameFlowStage.IN_GAME && !cur.isPaused) {
        selectWorldTarget(sel);
      }
    },
    [selectWorldTarget, stateRef]
  );

  const handleOpenArchitect = useCallback(
    () => openSheet(WorldSheet.VILLAGE_ARCHITECT),
    [openSheet]
  );
  const handleOpenQuests = useCallback(() => openSheet(WorldSheet.QUESTS), [openSheet]);
  const handleOpenPause = useCallback(() => togglePauseMenu(true), [togglePauseMenu]);
  const handleCycleSimSpeed = useCallback(() => {
    const cur = Math.round(stateRef.current.worldConfig.simulationSpeed);
    setSimulationSpeed(cur >= 3 ? 1 : cur + 1);
  }, [setSimulationSpeed, stateRef]);
  const handleToggleSheetDock = useCallback(
    (sheet: WorldSheet) => {
      openSheet(stateRef.current.activeSheet === sheet ? WorldSheet.NONE : sheet);
    },
    [openSheet, stateRef]
  );

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0D1318] select-none">
      {/* Persistent Living 3D World Viewport */}
      <World3DViewport
        state={state}
        cameraResetTrigger={cameraResetTrigger}
        onCameraYawChange={handleCameraYawChange}
        onSelectTarget={handleSelectTarget}
        onTelemetry={updateRenderTelemetry}
      />

      {state.flowStage === GameFlowStage.TITLE_MENU && (
        <TitleMenuOverlay
          state={state}
          onNewWorldSetup={goToWorldCreation}
          onContinue={continueSavedWorld}
          onQuickStart={startNewWorld}
          onToggleAudio={toggleAudioMute}
          onSetSimSpeed={setSimulationSpeed}
          onSelectQuality={setGraphicsQuality}
          onSetCameraSensitivity={setCameraSensitivity}
        />
      )}

      {state.flowStage === GameFlowStage.WORLD_CREATION && (
        <WorldCreationScreen
          config={state.worldConfig}
          onUpdateConfig={updateWorldConfig}
          onBack={returnToTitleMenu}
          onNextCharacter={goToCharacterCreation}
        />
      )}

      {state.flowStage === GameFlowStage.CHARACTER_CREATION && (
        <CharacterCreationScreen
          profile={state.player.profile}
          worldConfig={state.worldConfig}
          onUpdateProfile={updateHeroProfile}
          onBack={goToWorldCreation}
          onEnterWorld={launchConfiguredWorld}
        />
      )}

      {state.flowStage === GameFlowStage.IN_GAME && (
        <>
          <TopHudOverlay
            state={state}
            compassYawDeg={compassYawDeg}
            onOpenArchitect={handleOpenArchitect}
            onOpenQuests={handleOpenQuests}
            onOpenPause={handleOpenPause}
            onCycleSimSpeed={handleCycleSimSpeed}
            onToggleMinimap={toggleMinimap}
            onToggleAudio={toggleAudioMute}
            onResetCamera={handleResetCamera}
          />

          <BottomTouchControlsAndDock
            state={state}
            onMoveInput={handleJoystickMove}
            onJump={triggerJump}
            onToggleSprint={toggleSprint}
            onToggleCrouch={toggleCrouch}
            onInteract={performContextInteract}
            onOpenSheet={handleToggleSheetDock}
            onRotatePlacement={rotatePlacement}
            onConfirmPlacement={confirmPlaceBuilding}
            onCancelPlacement={cancelPlacementMode}
          />

          <ActiveSheetHost
            state={state}
            onClose={closeSheet}
            onConsumeItem={consumeItem}
            onEquipTool={equipTool}
            onCraft={craftItem}
            onEnterPlacement={enterPlacementMode}
            onBuyMarket={buyFromMarket}
            onSellMarket={sellToMarket}
            onDonateVillage={donateResourcesToVillage}
            onForceArchitect={forceArchitectEvaluation}
            onSaveGame={manualSaveGame}
            onResetWorld={resetAndCreateNewWorld}
            onRepairBuilding={repairBuildingByPlayer}
            onRemovePlayerBuilding={removePlayerBuilding}
            onSelectNpc={(id) => selectWorldTarget({ kind: 'npc', npcId: id })}
            onTalkToNpc={talkToNpc}
            onChatWithNpc={chatWithNpc}
            onGiveItemToNpc={giveItemToNpc}
            onGatherNode={gatherSelectedNode}
            onInteractWildlife={interactWithWildlife}
            onResearchTech={researchTechnology}
            onEnactPolicy={enactPolicy}
            onSetWaypoint={setMapWaypoint}
            onClearWaypoint={clearMapWaypoint}
            onSimulateTimeSkip={simulateTimeSkip}
            onEnterInterior={enterBuildingInterior}
            onReturnToTitle={returnToTitleMenu}
          />

          <BuildingInteriorOverlay
            state={state}
            onExitInterior={exitBuildingInterior}
            onRestAtBuilding={restAtBuilding}
            onOpenSheet={openSheet}
          />

          <PauseMenuOverlay
            state={state}
            onResume={() => togglePauseMenu(false)}
            onSaveGame={manualSaveGame}
            onSelectQuality={setGraphicsQuality}
            onSetSimSpeed={setSimulationSpeed}
            onSetCameraSensitivity={setCameraSensitivity}
            onToggleAudio={toggleAudioMute}
            onReturnToTitle={returnToTitleMenu}
          />

          <OfflineCatchupDialog summary={state.offlineSummary} onDismiss={dismissOfflineSummary} />
        </>
      )}
    </div>
  );
};

export const App: React.FC = () => (
  <EverworldProvider>
    <EverworldRootContent />
  </EverworldProvider>
);

export default App;
