import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { isPointBlockedByTropicalRuin } from '../assets/assetManifests';
import { SaveRepository } from '../data/saveRepository';
import { AiWorldArchitectEngine } from '../engine/aiWorldArchitectEngine';
import { audioEngine } from '../engine/audioEngine';
import { EcologyEngine } from '../engine/ecologyEngine';
import { EconomyEngine } from '../engine/economyEngine';
import { EnvironmentImpactEngine } from '../engine/EnvironmentImpactEngine';
import { LifeSimulationKernel } from '../engine/LifeSimulationKernel';
import { CompanionMatrixEngine } from '../engine/companionMatrixEngine';
import { ASTRAL_DRIFT_DELTAS } from '../engine/livingMythosMath';
import { LivingMythosOrchestrator } from '../engine/livingMythosOrchestrator';
import { MasterWorldClock, REAL_PHYSICS_DELTA_SEC } from '../engine/masterWorldClock';
import {
  GIFTABLE_RESOURCE_ITEMS,
  buildNpcWorldAwareness,
  evaluateEmotionTransition,
  evaluateRelationshipUpdate,
  getEffectiveNpcInventory,
  getRelationshipTier,
  recordNpcMemory,
  selectPromptMemories,
  validateAndApplyNpcProposal,
} from '../engine/npcIntelligenceEngine';
import { NpcLifeSimulator } from '../engine/npcLifeSimulator';
import { ObjectRepairEngine } from '../engine/objectRepairEngine';
import { SeededRandom } from '../engine/prng';
import { TechAndPoliticsEngine } from '../engine/techAndPoliticsEngine';
import {
  getIndoorNpcTransform,
  getInteriorArchetype,
  getInteriorNearbyInteractable,
  getInteriorRoomSpec,
  getSafeBuildingExitSpot,
  isEnterableBuilding,
  isPlayerNearBuildingDoor,
  resolveInteriorPlayerMovement,
} from '../engine/buildingInteriorSystem';
import { TerrainEngine, TERRAIN_BIOME_DISPLAY } from '../engine/terrainEngine';
import { WorldSimulationFactory } from '../engine/worldSimulationFactory';
import { PlantLifecycleStage } from '../model/lifeModels';
import {
  DualWorldLocation,
  PlayerEndgameChoice,
  PlayerSkillId,
} from '../model/livingMythosModels';
import {
  ChronicleCategory,
  GameFlowStage,
  GraphicsQualityPreset,
  GRAPHICS_QUALITY_META,
  HeroProfile,
  HeroTrait,
  TechNode,
  VillagePolicy,
  WeatherIntensity,
  WILDLIFE_KIND_META,
  WildlifeCategory,
  WildlifeKind,
  WorldConfig,
  WORLD_EVOLUTION_ERA_META,
} from '../model/blueprintModels';
import {
  BUILDING_TYPE_META,
  Building,
  BuildingType,
  CraftingRecipe,
  EverworldUiState,
  NPC_EMOTION_META,
  NPC_RELATIONSHIP_TIER_META,
  NpcAiResponse,
  NpcChatMessage,
  NpcLodTier,
  OCCUPATION_INFO,
  Occupation,
  PERSONALITY_DISPLAY,
  PlayerAnimState,
  PlayerState,
  Quest,
  RESOURCE_ITEM_META,
  RESOURCE_NODE_META,
  ResourceItem,
  ResourceNode,
  ResourceNodeType,
  SEASON_DISPLAY,
  WEATHER_INFO,
  WeatherType,
  WorldSelection,
  WorldSheet,
  formatWorldClock,
} from '../model/worldModels';

export interface NpcAiChatResult {
  ok: boolean;
  error?: string;
  response?: NpcAiResponse;
  giftedItemName?: string | null;
}

interface EverworldContextValue {
  state: EverworldUiState;
  stateRef: React.MutableRefObject<EverworldUiState>;
  goToWorldCreation: () => void;
  updateWorldConfig: (config: WorldConfig) => void;
  goToCharacterCreation: () => void;
  updateHeroProfile: (profile: HeroProfile) => void;
  returnToTitleMenu: () => void;
  launchConfiguredWorld: () => void;
  startNewWorld: () => void;
  continueSavedWorld: () => void;
  togglePauseMenu: (paused?: boolean) => void;
  setGraphicsQuality: (preset: GraphicsQualityPreset) => void;
  setCameraSensitivity: (sensitivity: number) => void;
  enterBuildingInterior: (buildingId: string) => void;
  exitBuildingInterior: () => void;
  restAtBuilding: (buildingId: string) => void;
  setSimulationSpeed: (speed: number) => void;
  researchTechnology: (tech: TechNode) => void;
  enactPolicy: (policy: VillagePolicy) => void;
  setMapWaypoint: (x: number, z: number) => void;
  clearMapWaypoint: () => void;
  simulateTimeSkip: (gameHours: number) => void;
  dismissOfflineSummary: () => void;
  setMoveInput: (x: number, z: number) => void;
  triggerJump: () => void;
  toggleSprint: () => void;
  toggleCrouch: () => void;
  toggleMinimap: () => void;
  toggleAudioMute: () => void;
  updateRenderTelemetry: (fps: number, visibleBuildings: number) => void;
  openSheet: (sheet: WorldSheet) => void;
  closeSheet: () => void;
  selectWorldTarget: (selection: WorldSelection) => void;
  enterPlacementMode: (type: BuildingType) => void;
  rotatePlacement: () => void;
  cancelPlacementMode: () => void;
  confirmPlaceBuilding: () => void;
  removePlayerBuilding: (buildingId: string) => void;
  repairBuildingByPlayer: (buildingId: string) => void;
  talkToNpc: (npcId: string) => void;
  chatWithNpc: (npcId: string, playerMessage: string) => Promise<NpcAiChatResult>;
  giveItemToNpc: (npcId: string, item: ResourceItem) => void;
  interactWithWildlife: (wildlifeId: string, action: 'PET_OR_FEED' | 'TOGGLE_FOLLOW') => void;
  gatherSelectedNode: (nodeId: string) => void;
  performContextInteract: () => void;
  craftItem: (recipe: CraftingRecipe) => void;
  consumeItem: (item: ResourceItem) => void;
  equipTool: (item: ResourceItem) => void;
  buyFromMarket: (item: ResourceItem) => void;
  sellToMarket: (item: ResourceItem) => void;
  donateResourcesToVillage: () => void;
  forceArchitectEvaluation: () => void;
  manualSaveGame: () => void;
  resetAndCreateNewWorld: () => void;
  triggerEmergencyWakeUp: () => void;
  initiateConsciousnessTransfer: (target: Exclude<DualWorldLocation, 'STRANDED'>) => void;
  performEarthNaturalSleep: () => void;
  performNeutralZonePurification: () => void;
  advanceTaraRecoveryStep: (stepId: 'SHARED_MEMORIES' | 'PURIFY_ECHO' | 'PROMISE_ANCHOR') => void;
  setPlayerEndgameChoice: (choice: PlayerEndgameChoice) => void;
  startRitualTara: () => void;
}

const EverworldContext = createContext<EverworldContextValue | null>(null);

function applyPlayerXp(player: PlayerState, addedXp: number): [PlayerState, string | null] {
  if (addedXp <= 0) return [player, null];
  const newXp = player.xp + addedXp;
  const newLevel = 1 + Math.floor(newXp / 100);
  if (newLevel <= player.level) {
    return [{ ...player, xp: newXp }, null];
  }
  const levelsGained = newLevel - player.level;
  const newMaxHp = player.maxHealth + levelsGained * 5;
  const newMaxMana = player.maxMana + levelsGained * 5;
  const healedHp = Math.min(newMaxHp, player.health + 12 * levelsGained);
  audioEngine.playSuccess();
  return [
    {
      ...player,
      xp: newXp,
      level: newLevel,
      maxHealth: newMaxHp,
      maxMana: newMaxMana,
      health: healedHp,
    },
    `Naik Level ${newLevel}! (+${levelsGained * 5} Max HP & Mana)`,
  ];
}

interface QuestAdvanceResult {
  quests: Quest[];
  rewardCoins: number;
  rewardXp: number;
  completedTitle: string | null;
}

function advanceQuestWithRewards(
  quests: Quest[],
  questId: string,
  delta: number,
  onToast: () => void
): QuestAdvanceResult {
  let rewardCoins = 0;
  let rewardXp = 0;
  let completedTitle: string | null = null;
  const updated = quests.map((q) => {
    if (q.id === questId && !q.isCompleted) {
      const nextCount = Math.min(q.targetCount, q.currentCount + delta);
      const done = nextCount >= q.targetCount;
      if (done) {
        onToast();
        rewardCoins = q.rewardCoins;
        rewardXp = q.rewardXp;
        completedTitle = q.title;
      }
      return { ...q, currentCount: nextCount, isCompleted: done };
    }
    return q;
  });
  return { quests: updated, rewardCoins, rewardXp, completedTitle };
}

export const EverworldProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<EverworldUiState>(() => {
    const initial = WorldSimulationFactory.createNewWorld();
    return {
      ...initial,
      hasExistingSave: SaveRepository.hasSavedWorld(),
    };
  });

  const stateRef = useRef<EverworldUiState>(state);
  stateRef.current = state;

  const moveInputRef = useRef<{ x: number; z: number }>({ x: 0, z: 0 });
  const npcAccumulatorRef = useRef(0);
  const fixedTickAccumRef = useRef(0);
  const pendingFixedTicksRef = useRef(0);
  const weatherTimerRef = useRef(38);
  const autosaveTimerRef = useRef(25);
  const toastTimerRef = useRef(0);
  const aiBusyRef = useRef(false);
  const aiPendingDayRollRef = useRef(false);
  const aiTaskTimeoutRef = useRef<number | null>(null);
  const worldMutationEpochRef = useRef(0);
  const chatInFlightNpcIdsRef = useRef<Set<string>>(new Set());

  const resetTimeAccumulators = useCallback(() => {
    fixedTickAccumRef.current = 0;
    pendingFixedTicksRef.current = 0;
    npcAccumulatorRef.current = 0;
    aiPendingDayRollRef.current = false;
  }, []);

  const setToastDuration = useCallback((sec: number) => {
    toastTimerRef.current = sec;
  }, []);

  const updateState = useCallback((updater: (prev: EverworldUiState) => EverworldUiState) => {
    setState((prev) => {
      const next = updater(prev);
      stateRef.current = next;
      return next;
    });
  }, []);

  const goToWorldCreation = useCallback(() => {
    updateState((it) => ({ ...it, flowStage: GameFlowStage.WORLD_CREATION, showTitleGate: true }));
  }, [updateState]);

  const updateWorldConfig = useCallback(
    (config: WorldConfig) => {
      TerrainEngine.configure(config);
      updateState((it) => ({ ...it, worldConfig: config }));
    },
    [updateState]
  );

  const goToCharacterCreation = useCallback(() => {
    updateState((it) => ({
      ...it,
      flowStage: GameFlowStage.CHARACTER_CREATION,
      showTitleGate: true,
    }));
  }, [updateState]);

  const updateHeroProfile = useCallback(
    (profile: HeroProfile) => {
      updateState((it) => ({ ...it, player: { ...it.player, profile } }));
    },
    [updateState]
  );

  const returnToTitleMenu = useCallback(() => {
    updateState((it) => ({
      ...it,
      flowStage: GameFlowStage.TITLE_MENU,
      showTitleGate: true,
      isPaused: false,
      activeInteriorBuildingId: null,
      activeSheet: WorldSheet.NONE,
    }));
  }, [updateState]);

  const launchConfiguredWorld = useCallback(() => {
    resetTimeAccumulators();
    worldMutationEpochRef.current += 1;
    updateState((cur) => {
      const fresh: EverworldUiState = {
        ...WorldSimulationFactory.createNewWorld(cur.worldConfig, cur.player.profile),
        flowStage: GameFlowStage.IN_GAME,
        showTitleGate: false,
        isPaused: false,
        graphicsQuality: cur.graphicsQuality,
        cameraSensitivity: cur.cameraSensitivity,
        audioMuted: cur.audioMuted,
        hasExistingSave: SaveRepository.hasSavedWorld(),
      };
      const saveRes = SaveRepository.saveWorld(fresh);
      if (!saveRes.ok && saveRes.error) {
        setToastDuration(4);
      }
      return {
        ...fresh,
        hasExistingSave: saveRes.ok || fresh.hasExistingSave,
        lastSavedTimestamp: saveRes.ok ? (saveRes.savedAtMs ?? Date.now()) : 0,
        statusToast: saveRes.ok ? null : (saveRes.error ?? null),
      };
    });
  }, [resetTimeAccumulators, setToastDuration, updateState]);

  const startNewWorld = useCallback(() => {
    resetTimeAccumulators();
    worldMutationEpochRef.current += 1;
    updateState((cur) => {
      const fresh: EverworldUiState = {
        ...WorldSimulationFactory.createNewWorld(),
        flowStage: GameFlowStage.IN_GAME,
        showTitleGate: false,
        isPaused: false,
        graphicsQuality: cur.graphicsQuality,
        cameraSensitivity: cur.cameraSensitivity,
        audioMuted: cur.audioMuted,
        hasExistingSave: SaveRepository.hasSavedWorld(),
      };
      const saveRes = SaveRepository.saveWorld(fresh);
      if (!saveRes.ok && saveRes.error) {
        setToastDuration(4);
      }
      return {
        ...fresh,
        hasExistingSave: saveRes.ok || fresh.hasExistingSave,
        lastSavedTimestamp: saveRes.ok ? (saveRes.savedAtMs ?? Date.now()) : 0,
        statusToast: saveRes.ok ? null : (saveRes.error ?? null),
      };
    });
  }, [resetTimeAccumulators, setToastDuration, updateState]);

  const continueSavedWorld = useCallback(() => {
    const res = SaveRepository.loadWorldWithStatus();
    if (res.ok) {
      resetTimeAccumulators();
      worldMutationEpochRef.current += 1;
      if (res.recoveredFromBackup) {
        setToastDuration(4.5);
      }
      updateState(() => ({
        ...res.state,
        flowStage: GameFlowStage.IN_GAME,
        showTitleGate: false,
        isPaused: false,
        hasExistingSave: true,
        statusToast: res.recoveredFromBackup
          ? 'Simpanan utama rusak; dunia dipulihkan dari cadangan otomatis.'
          : res.state.statusToast,
      }));
    } else if (res.reason === 'NOT_FOUND') {
      startNewWorld();
    } else {
      setToastDuration(5);
      updateState((it) => ({
        ...it,
        hasExistingSave: SaveRepository.hasSavedWorld(),
        statusToast: res.message,
      }));
    }
  }, [resetTimeAccumulators, setToastDuration, startNewWorld, updateState]);

  const togglePauseMenu = useCallback(
    (paused?: boolean) => {
      audioEngine.playClick();
      resetTimeAccumulators();
      updateState((it) => {
        const nextPaused = paused !== undefined ? paused : !it.isPaused;
        return {
          ...it,
          isPaused: nextPaused,
          livingMythos: it.livingMythos
            ? {
                ...it.livingMythos,
                clock: {
                  ...it.livingMythos.clock,
                  isPaused: nextPaused,
                },
              }
            : it.livingMythos,
        };
      });
    },
    [resetTimeAccumulators, updateState]
  );

  const setGraphicsQuality = useCallback(
    (preset: GraphicsQualityPreset) => {
      audioEngine.playClick();
      setToastDuration(2.5);
      updateState((it) => ({
        ...it,
        graphicsQuality: preset,
        statusToast: `Profil Grafis: ${GRAPHICS_QUALITY_META[preset].displayName}`,
      }));
    },
    [setToastDuration, updateState]
  );

  const setCameraSensitivity = useCallback(
    (sensitivity: number) => {
      updateState((it) => ({
        ...it,
        cameraSensitivity: Math.max(0.4, Math.min(2.2, sensitivity)),
      }));
    },
    [updateState]
  );

  const enterBuildingInterior = useCallback(
    (buildingId: string) => {
      audioEngine.playClick();
      updateState((it) => {
        const bld = it.buildings.find((b) => b.id === buildingId);
        if (!bld || !isEnterableBuilding(bld)) {
          setToastDuration(2.4);
          return {
            ...it,
            statusToast: bld ? `${bld.name} tidak memiliki ruang interior untuk dimasuki.` : it.statusToast,
          };
        }
        const archetype = getInteriorArchetype(bld, it.npcs);
        const spec = getInteriorRoomSpec(archetype);
        const savedExterior =
          it.activeInteriorBuildingId && it.exteriorReturnPos
            ? it.exteriorReturnPos
            : {
                x: it.player.x,
                y: it.player.y,
                z: it.player.z,
                facingAngle: it.player.facingAngle,
              };
        worldMutationEpochRef.current += 1;
        setToastDuration(2.6);
        return {
          ...it,
          activeInteriorBuildingId: bld.id,
          exteriorReturnPos: savedExterior,
          activeSheet: WorldSheet.NONE,
          selectedTarget: null,
          placementType: null,
          player: {
            ...it.player,
            x: spec.entrySpawn.x,
            y: 0,
            z: spec.entrySpawn.z,
            vy: 0,
            facingAngle: spec.entrySpawn.facingAngle,
            isGrounded: true,
            isSwimming: false,
            isRunning: false,
            animState: PlayerAnimState.IDLE,
          },
          statusToast: `Memasuki ${bld.name} (${spec.titleLabel}).`,
        };
      });
    },
    [setToastDuration, updateState]
  );

  const exitBuildingInterior = useCallback(() => {
    audioEngine.playClick();
    updateState((it) => {
      if (!it.activeInteriorBuildingId) return it;
      const bld = it.buildings.find((b) => b.id === it.activeInteriorBuildingId) ?? null;
      const safeExit = bld ? getSafeBuildingExitSpot(bld, it.buildings, it.roads) : null;
      const rx = safeExit?.x ?? it.exteriorReturnPos?.x ?? 0;
      const rz = safeExit?.z ?? it.exteriorReturnPos?.z ?? 0;
      const ry = TerrainEngine.getSurfaceHeight(rx, rz, it.roads);
      const rFacing = safeExit?.facingAngle ?? it.exteriorReturnPos?.facingAngle ?? 0;
      worldMutationEpochRef.current += 1;
      setToastDuration(2.2);
      return {
        ...it,
        activeInteriorBuildingId: null,
        exteriorReturnPos: null,
        activeSheet: WorldSheet.NONE,
        selectedTarget: null,
        player: {
          ...it.player,
          x: rx,
          y: ry,
          z: rz,
          vy: 0,
          facingAngle: rFacing,
          isGrounded: true,
          isSwimming: false,
          animState: PlayerAnimState.IDLE,
        },
        statusToast: bld ? `Keluar dari ${bld.name}.` : null,
      };
    });
  }, [setToastDuration, updateState]);

  const restAtBuilding = useCallback(
    (buildingId: string) => {
      const bld = stateRef.current.buildings.find((b) => b.id === buildingId);
      if (!bld) return;
      audioEngine.playSuccess();
      resetTimeAccumulators();
      worldMutationEpochRef.current += 1;
      updateState((prev) => {
        const { state: stepped } = LivingMythosOrchestrator.advanceWorldTime(prev, {
          gameHours: 6,
          bypassPause: true,
          ignoreFreeze: true,
          replenishMinerals: true,
        });
        const [leveledPlayer, levelUpMsg] = applyPlayerXp(stepped.player, 12);
        const restedPlayer: PlayerState = {
          ...leveledPlayer,
          health: leveledPlayer.maxHealth,
          stamina: leveledPlayer.maxStamina,
          mana: leveledPlayer.maxMana,
          hunger: Math.max(35, leveledPlayer.hunger - 8),
        };
        setToastDuration(3);
        return {
          ...stepped,
          offlineSummary: prev.offlineSummary,
          player: restedPlayer,
          activeInteriorBuildingId: prev.activeInteriorBuildingId,
          exteriorReturnPos: prev.exteriorReturnPos,
          statusToast:
            levelUpMsg ??
            `Beristirahat nyenyak di ${bld.name} (HP & Stamina pulih penuh).`,
        };
      });
    },
    [resetTimeAccumulators, setToastDuration, updateState]
  );

  const setSimulationSpeed = useCallback(
    (speed: number) => {
      updateState((it) => ({
        ...it,
        worldConfig: {
          ...it.worldConfig,
          simulationSpeed: Math.max(1, Math.min(3, speed)),
        },
      }));
    },
    [updateState]
  );

  const researchTechnology = useCallback(
    (tech: TechNode) => {
      updateState((prev) => {
        const next = TechAndPoliticsEngine.researchTechnology(prev, tech);
        if (next.unlockedTechIds.length > prev.unlockedTechIds.length) {
          worldMutationEpochRef.current += 1;
          audioEngine.playSuccess();
        }
        setToastDuration(3.5);
        return next;
      });
    },
    [setToastDuration, updateState]
  );

  const enactPolicy = useCallback(
    (policy: VillagePolicy) => {
      worldMutationEpochRef.current += 1;
      audioEngine.playSuccess();
      setToastDuration(3);
      updateState((prev) => TechAndPoliticsEngine.enactPolicy(prev, policy));
    },
    [setToastDuration, updateState]
  );

  const setMapWaypoint = useCallback(
    (x: number, z: number) => {
      setToastDuration(2.5);
      updateState((it) => ({
        ...it,
        mapWaypoint: [x, z],
        statusToast: `Penanda kompas dipasang di (${Math.trunc(x)}, ${Math.trunc(z)}).`,
      }));
    },
    [setToastDuration, updateState]
  );

  const clearMapWaypoint = useCallback(() => {
    updateState((it) => ({ ...it, mapWaypoint: null }));
  }, [updateState]);

  const simulateTimeSkip = useCallback(
    (gameHours: number) => {
      resetTimeAccumulators();
      worldMutationEpochRef.current += 1;
      updateState((prev) => {
        const res = LivingMythosOrchestrator.advanceWorldTime(prev, {
          gameHours,
          bypassPause: true,
          ignoreFreeze: true,
          replenishMinerals: true,
        });
        const stepped = res.state;
        const updatedEra = stepped.evolutionEra;
        const nextChronicle =
          updatedEra !== prev.evolutionEra
            ? TechAndPoliticsEngine.appendChronicle(
                stepped.chronicle,
                stepped.time.year,
                stepped.time.day,
                ChronicleCategory.SOCIETY,
                `Evolusi: ${WORLD_EVOLUTION_ERA_META[updatedEra].title}`,
                `Peradaban ${stepped.worldConfig.worldName} berevolusi menjadi ${WORLD_EVOLUTION_ERA_META[updatedEra].title}!`
              )
            : stepped.chronicle;
        setToastDuration(3.5);
        return {
          ...stepped,
          offlineSummary: prev.offlineSummary,
          chronicle: nextChronicle,
          statusToast:
            res.truncatedHours > 0
              ? `Simulasi cepat dibatasi hingga +${res.simulatedHours} jam demi stabilitas simulasi.`
              : `Simulasi cepat +${res.simulatedHours} jam selesai.`,
        };
      });
    },
    [resetTimeAccumulators, setToastDuration, updateState]
  );

  const dismissOfflineSummary = useCallback(() => {
    updateState((it) => ({ ...it, offlineSummary: null }));
  }, [updateState]);

  const setMoveInput = useCallback((x: number, z: number) => {
    moveInputRef.current.x = Math.max(-1, Math.min(1, x));
    moveInputRef.current.z = Math.max(-1, Math.min(1, z));
  }, []);

  const triggerJump = useCallback(() => {
    audioEngine.playJump();
    updateState((prev) => ({
      ...prev,
      player: { ...prev.player, jumpBufferTimer: 0.2 },
    }));
  }, [updateState]);

  const toggleSprint = useCallback(() => {
    updateState((prev) => {
      const nextRun = !prev.player.isRunning;
      return {
        ...prev,
        player: {
          ...prev.player,
          isRunning: nextRun,
          isCrouching: nextRun ? false : prev.player.isCrouching,
        },
      };
    });
  }, [updateState]);

  const toggleCrouch = useCallback(() => {
    audioEngine.playClick();
    updateState((prev) => {
      const nextCrouch = !prev.player.isCrouching;
      return {
        ...prev,
        player: {
          ...prev.player,
          isCrouching: nextCrouch,
          isRunning: nextCrouch ? false : prev.player.isRunning,
        },
      };
    });
  }, [updateState]);

  const toggleMinimap = useCallback(() => {
    updateState((it) => ({ ...it, showMinimap: !it.showMinimap }));
  }, [updateState]);

  const toggleAudioMute = useCallback(() => {
    updateState((it) => {
      const nextMuted = !it.audioMuted;
      audioEngine.setMuted(nextMuted);
      return { ...it, audioMuted: nextMuted };
    });
  }, [updateState]);

  const updateRenderTelemetry = useCallback(
    (fps: number, visibleBuildings: number) => {
      updateState((prev) => {
        const fullCount = prev.npcs.filter((n) => n.lodTier === NpcLodTier.FULL).length;
        const bgCount = prev.npcs.length - fullCount;
        if (
          prev.performance.fps === fps &&
          prev.performance.visibleBuildings === visibleBuildings &&
          prev.performance.fullAiNpcs === fullCount &&
          prev.performance.backgroundAiNpcs === bgCount
        ) {
          return prev;
        }
        return {
          ...prev,
          performance: {
            fps,
            activeChunks: 9,
            visibleBuildings,
            fullAiNpcs: fullCount,
            backgroundAiNpcs: bgCount,
          },
        };
      });
    },
    [updateState]
  );

  const openSheet = useCallback(
    (sheet: WorldSheet) => {
      audioEngine.playClick();
      updateState((it) => ({ ...it, activeSheet: sheet, placementType: null }));
    },
    [updateState]
  );

  const closeSheet = useCallback(() => {
    updateState((it) => ({ ...it, activeSheet: WorldSheet.NONE, selectedTarget: null }));
  }, [updateState]);

  const selectWorldTarget = useCallback(
    (selection: WorldSelection) => {
      audioEngine.playClick();
      updateState((it) => ({
        ...it,
        selectedTarget: selection,
        activeSheet: WorldSheet.ENTITY_INSPECTOR,
      }));
    },
    [updateState]
  );

  const enterPlacementMode = useCallback(
    (type: BuildingType) => {
      setToastDuration(4);
      updateState((it) => ({
        ...it,
        activeSheet: WorldSheet.NONE,
        placementType: type,
        placementRotationDeg: 0,
        statusToast: `Mode Bangun: ${BUILDING_TYPE_META[type].displayName}. Gerak untuk pilih posisi, lalu ketuk Pasang.`,
      }));
    },
    [setToastDuration, updateState]
  );

  const rotatePlacement = useCallback(() => {
    updateState((it) => ({
      ...it,
      placementRotationDeg: (it.placementRotationDeg + 90) % 360,
    }));
  }, [updateState]);

  const cancelPlacementMode = useCallback(() => {
    updateState((it) => ({ ...it, placementType: null }));
  }, [updateState]);

  const confirmPlaceBuilding = useCallback(() => {
    updateState((prev) => {
      const type = prev.placementType;
      if (!type) return prev;
      const meta = BUILDING_TYPE_META[type];
      const p = prev.player;
      const placeX = p.x + Math.cos(p.facingAngle) * 4.0;
      const placeZ = p.z + Math.sin(p.facingAngle) * 4.0;

      const invWood = p.inventory[ResourceItem.WOOD] ?? 0;
      const invStone = p.inventory[ResourceItem.STONE] ?? 0;
      if (invWood < meta.woodCost || invStone < meta.stoneCost) {
        setToastDuration(3);
        return {
          ...prev,
          statusToast: `Bahan kurang! Butuh ${meta.woodCost} Kayu & ${meta.stoneCost} Batu.`,
        };
      }

      const rotated = Math.abs(prev.placementRotationDeg % 180) === 90;
      const footW = rotated ? meta.depth : meta.width;
      const footD = rotated ? meta.width : meta.depth;

      if (
        !TerrainEngine.isValidBuildSite(
          placeX,
          placeZ,
          footW,
          footD,
          prev.buildings,
          prev.resourceNodes
        )
      ) {
        setToastDuration(3);
        return {
          ...prev,
          statusToast:
            'Lokasi tidak valid (terlalu curam, dekat air, atau bertabrakan).',
        };
      }

      const newInv = {
        ...p.inventory,
        [ResourceItem.WOOD]: invWood - meta.woodCost,
        [ResourceItem.STONE]: invStone - meta.stoneCost,
      };
      const count = prev.buildings.filter((b) => b.type === type).length + 1;
      let inferredRegionId = 'reg_everdale';
      let bestRegionDist = Number.MAX_VALUE;
      for (const reg of prev.regions) {
        const d = Math.hypot(placeX - reg.centerX, placeZ - reg.centerZ);
        if (d < bestRegionDist) {
          bestRegionDist = d;
          inferredRegionId = reg.id;
        }
      }

      const built: Building = {
        id: `bld_player_${Date.now()}`,
        type,
        name: `${meta.displayName} #${count}`,
        x: placeX,
        z: placeZ,
        y: TerrainEngine.getHeight(placeX, placeZ),
        regionId: inferredRegionId,
        rotationDeg: prev.placementRotationDeg,
        condition: 100,
        needsRepair: false,
        isRepaired: false,
        level: 1,
        ownerNpcIds: [],
        isPlayerBuilt: true,
        builtByArchitect: false,
        hasInterior: true,
        furniture:
          type === BuildingType.PLAYER_CABIN
            ? ['Tempat Tidur', 'Peti Simpan']
            : type === BuildingType.CLINIC
              ? ['Ranjang Rawat', 'Rak Ramuan Herbal']
              : type === BuildingType.FORGE
                ? ['Tungku Tempa', 'Paron Besi']
                : ['Lentera'],
      };

      const nextBuildings = [...prev.buildings, built];
      const [nextEcon, nextRegions] = EconomyEngine.updateSettlementEconomy(
        prev.economy,
        prev.npcs,
        nextBuildings,
        prev.regions
      );
      const nextEra = TechAndPoliticsEngine.computeEvolutionEra(
        nextBuildings,
        prev.npcs.length,
        nextEcon.prosperity,
        prev.time.year,
        prev.unlockedTechIds.length
      );
      const isMajorStructure = [
        BuildingType.PLAYER_CABIN,
        BuildingType.FARM,
        BuildingType.CLINIC,
        BuildingType.FORGE,
        BuildingType.AETHER_SPIRE,
        BuildingType.DOCK,
      ].includes(type);
      const nextChronicle = isMajorStructure
        ? TechAndPoliticsEngine.appendChronicle(
            prev.chronicle,
            prev.time.year,
            prev.time.day,
            ChronicleCategory.HERO,
            `Konstruksi Baru: ${built.name}`,
            `${p.profile.name} mendirikan ${built.name} untuk memperkuat permukiman.`
          )
        : prev.chronicle;

      audioEngine.playSuccess();
      const qRes = advanceQuestWithRewards(prev.quests, 'q_build_structure', 1, () =>
        setToastDuration(3.5)
      );
      const [leveledPlayer, levelMsg] = applyPlayerXp(
        { ...p, inventory: newInv, coins: p.coins + qRes.rewardCoins },
        25 + qRes.rewardXp
      );
      worldMutationEpochRef.current += 1;
      setToastDuration(3.5);
      let nextLifeSim = prev.lifeSim;
      if (nextLifeSim) {
        const impactRes = EnvironmentImpactEngine.recordActivity({
          impact: nextLifeSim.humanImpact,
          cells: nextLifeSim.cells,
          x: placeX,
          z: placeZ,
          activity: 'CONSTRUCTION',
          intensity: 1,
        });
        nextLifeSim = {
          ...nextLifeSim,
          humanImpact: impactRes.impact,
          cells: impactRes.cells,
        };
      }
      return {
        ...prev,
        player: leveledPlayer,
        buildings: nextBuildings,
        economy: nextEcon,
        regions: nextRegions,
        evolutionEra: nextEra,
        chronicle: nextChronicle,
        lifeSim: nextLifeSim,
        placementType: null,
        quests: qRes.quests,
        statusToast: qRes.completedTitle
          ? `Misi selesai: ${qRes.completedTitle} (+${qRes.rewardCoins} Koin, +${qRes.rewardXp} XP)`
          : levelMsg ?? `${built.name} berhasil dibangun & disimpan!`,
      };
    });
  }, [setToastDuration, updateState]);

  const removePlayerBuilding = useCallback(
    (buildingId: string) => {
      updateState((prev) => {
        const target = prev.buildings.find((b) => b.id === buildingId && b.isPlayerBuilt);
        if (!target) return prev;
        const meta = BUILDING_TYPE_META[target.type];
        const refundWood = Math.floor(meta.woodCost / 2);
        const refundStone = Math.floor(meta.stoneCost / 2);
        const inv = {
          ...prev.player.inventory,
          [ResourceItem.WOOD]: (prev.player.inventory[ResourceItem.WOOD] ?? 0) + refundWood,
          [ResourceItem.STONE]: (prev.player.inventory[ResourceItem.STONE] ?? 0) + refundStone,
        };
        const nextBuildings = prev.buildings.filter((b) => b.id !== buildingId);
        const [nextEcon, nextRegions] = EconomyEngine.updateSettlementEconomy(
          prev.economy,
          prev.npcs,
          nextBuildings,
          prev.regions
        );
        const nextEra = TechAndPoliticsEngine.computeEvolutionEra(
          nextBuildings,
          prev.npcs.length,
          nextEcon.prosperity,
          prev.time.year,
          prev.unlockedTechIds.length
        );
        worldMutationEpochRef.current += 1;
        setToastDuration(3);
        return {
          ...prev,
          buildings: nextBuildings,
          economy: nextEcon,
          regions: nextRegions,
          evolutionEra: nextEra,
          player: { ...prev.player, inventory: inv },
          activeSheet: WorldSheet.NONE,
          selectedTarget: null,
          statusToast: `${target.name} dibongkar (+${refundWood} Kayu, +${refundStone} Batu).`,
        };
      });
    },
    [setToastDuration, updateState]
  );

  const repairBuildingByPlayer = useCallback(
    (buildingId: string) => {
      updateState((prev) => {
        const idx = prev.buildings.findIndex((b) => b.id === buildingId);
        if (idx < 0) return prev;
        const b = prev.buildings[idx];
        const inv = { ...prev.player.inventory };
        const wood = inv[ResourceItem.WOOD] ?? 0;
        const stone = inv[ResourceItem.STONE] ?? 0;
        if (wood < 2 || stone < 1) {
          setToastDuration(3);
          return {
            ...prev,
            statusToast: `Butuh 2 Kayu & 1 Batu untuk memperbaiki ${b.name}.`,
          };
        }
        inv[ResourceItem.WOOD] = wood - 2;
        inv[ResourceItem.STONE] = stone - 1;
        const nextBld = [...prev.buildings];
        nextBld[idx] = ObjectRepairEngine.validateAndCompleteRepair(b);
        const [nextEcon, nextRegions] = EconomyEngine.updateSettlementEconomy(
          prev.economy,
          prev.npcs,
          nextBld,
          prev.regions
        );
        const nextEra = TechAndPoliticsEngine.computeEvolutionEra(
          nextBld,
          prev.npcs.length,
          nextEcon.prosperity,
          prev.time.year,
          prev.unlockedTechIds.length
        );
        const [leveledPlayer, levelUpMsg] = applyPlayerXp(prev.player, 20);
        worldMutationEpochRef.current += 1;
        audioEngine.playSuccess();
        setToastDuration(3);
        return {
          ...prev,
          buildings: nextBld,
          economy: nextEcon,
          regions: nextRegions,
          evolutionEra: nextEra,
          player: { ...leveledPlayer, inventory: inv },
          statusToast: levelUpMsg ?? `${b.name} telah diperbaiki olehmu!`,
        };
      });
    },
    [setToastDuration, updateState]
  );

  const talkToNpc = useCallback(
    (npcId: string) => {
      updateState((prev) => {
        const idx = prev.npcs.findIndex((n) => n.id === npcId);
        if (idx < 0) return prev;
        const npc = prev.npcs[idx];
        const p = prev.player;
        let dist = Math.hypot(npc.x - p.x, npc.z - p.z);
        if (prev.activeInteriorBuildingId) {
          if (npc.insideBuildingId !== prev.activeInteriorBuildingId) {
            setToastDuration(2.5);
            return {
              ...prev,
              statusToast: `${npc.name} berada di luar ruangan ini.`,
            };
          }
          const bld = prev.buildings.find((b) => b.id === prev.activeInteriorBuildingId);
          if (bld) {
            const spec = getInteriorRoomSpec(getInteriorArchetype(bld, prev.npcs));
            const indoorNpcs = prev.npcs.filter(
              (n) => n.insideBuildingId === prev.activeInteriorBuildingId
            );
            const indoorIdx = Math.max(
              0,
              indoorNpcs.findIndex((n) => n.id === npc.id)
            );
            const tf = getIndoorNpcTransform(npc, indoorIdx, spec);
            dist = Math.hypot(tf.x - p.x, tf.z - p.z);
          }
        } else if (npc.insideBuildingId) {
          const hostBld = prev.buildings.find((b) => b.id === npc.insideBuildingId);
          setToastDuration(2.8);
          return {
            ...prev,
            statusToast: `${npc.name} sedang berada di dalam ${hostBld?.name ?? 'bangunan'}. Masuklah melalui pintu untuk menyapa.`,
          };
        }
        if (dist > 8.5) {
          setToastDuration(2.5);
          return {
            ...prev,
            statusToast: `Dekati ${npc.name} (${Math.trunc(dist)}m lagi) untuk berbincang.`,
          };
        }
        const charismaBonus = p.profile.traits.includes(HeroTrait.KARISMATIK) ? 4 : 0;
        const relRes = evaluateRelationshipUpdate({
          npc,
          resolvedEmotion: npc.emotion === 'marah' ? 'netral' : 'senang',
          category: 'CONVERSATION',
          time: prev.time,
          charismaBonus,
        });
        const nextRel = relRes.nextScore;
        const nextRels = { ...npc.relationships, player: nextRel };
        let greeting = `Semoga perjalananmu lancar, ${p.profile.name}.`;
        if (npc.occupation === Occupation.MERCHANT) {
          greeting = 'Pasar Everdale selalu terbuka untuk dagangan bagus!';
        } else if (npc.occupation === Occupation.GUARD) {
          greeting = 'Situasi gerbang aman, pengembara.';
        } else if (npc.occupation === Occupation.BUILDER) {
          greeting = 'Konstruksi desa terus berjalan sesuai rencana.';
        } else if (npc.happiness >= 75) {
          greeting = `Hari yang cerah di ${prev.worldConfig.worldName}! Senang bertemu denganmu, ${p.profile.name}.`;
        }
        const memUpdate = recordNpcMemory(npc, {
          summary: `Berbincang hangat dengan ${p.profile.name}.`,
          category: 'CONVERSATION',
          importance: 3,
          emotionalImpact: 2,
          day: prev.time.day,
          year: prev.time.year,
          relatedEntityId: 'player',
        });
        const updatedNpcs = [...prev.npcs];
        updatedNpcs[idx] = {
          ...npc,
          relationships: nextRels,
          playerLedger: relRes.ledger,
          social: Math.min(100, npc.social + 15),
          structuredMemories: memUpdate.structuredMemories,
          memoryLog: memUpdate.memoryLog,
        };
        worldMutationEpochRef.current += 1;
        const [leveledPlayer] = applyPlayerXp(p, 5);
        audioEngine.playClick();
        setToastDuration(3.2);
        return {
          ...prev,
          npcs: updatedNpcs,
          player: leveledPlayer,
          statusToast: `${npc.name}: "${greeting}" (Relasi ${nextRel}/100)`,
        };
      });
    },
    [setToastDuration, updateState]
  );

  const chatWithNpc = useCallback(
    async (npcId: string, rawMessage: string): Promise<NpcAiChatResult> => {
      const playerMessage = rawMessage.trim();
      if (!playerMessage) {
        return { ok: false, error: 'Ketik pesan terlebih dahulu sebelum mengirim.' };
      }
      if (chatInFlightNpcIdsRef.current.has(npcId)) {
        return { ok: false, error: 'Menunggu tanggapan sebelumnya selesai...' };
      }

      const snap = stateRef.current;
      const npc = snap.npcs.find((n) => n.id === npcId);
      if (!npc) {
        return { ok: false, error: 'Warga tidak ditemukan.' };
      }

      const p = snap.player;
      let dist = Math.hypot(npc.x - p.x, npc.z - p.z);
      if (snap.activeInteriorBuildingId) {
        if (npc.insideBuildingId !== snap.activeInteriorBuildingId) {
          return { ok: false, error: `${npc.name} berada di luar ruangan ini.` };
        }
        const bld = snap.buildings.find((b) => b.id === snap.activeInteriorBuildingId);
        if (bld) {
          const spec = getInteriorRoomSpec(getInteriorArchetype(bld, snap.npcs));
          const indoorNpcs = snap.npcs.filter(
            (n) => n.insideBuildingId === snap.activeInteriorBuildingId
          );
          const indoorIdx = Math.max(
            0,
            indoorNpcs.findIndex((n) => n.id === npc.id)
          );
          const tf = getIndoorNpcTransform(npc, indoorIdx, spec);
          dist = Math.hypot(tf.x - p.x, tf.z - p.z);
        }
      } else if (npc.insideBuildingId) {
        const hostBld = snap.buildings.find((b) => b.id === npc.insideBuildingId);
        return {
          ok: false,
          error: `${npc.name} sedang berada di dalam ${hostBld?.name ?? 'bangunan'}. Masuklah melalui pintu untuk berbincang.`,
        };
      }

      if (dist > 8.5) {
        return {
          ok: false,
          error: `Dekati ${npc.name} (${Math.trunc(dist)}m lagi) untuk mengobrol langsung.`,
        };
      }

      const regionName =
        snap.regions.find((r) => r.id === npc.homeRegionId)?.name ?? 'Lembah Everdale';
      const recentEvents = [
        ...snap.chronicle.slice(-3).map((c) => `${c.title}: ${c.detail}`),
        ...snap.architect.eventLog.slice(-2),
      ].slice(-4);

      const promptMemories = selectPromptMemories(npc, snap.time);
      const awareness = buildNpcWorldAwareness({
        npc,
        allNpcs: snap.npcs,
        buildings: snap.buildings,
        economy: snap.economy,
        regions: snap.regions,
      });

      const requestBody = {
        playerMessage,
        npc: {
          id: npc.id,
          name: npc.name,
          ageYears: npc.ageYears,
          occupation: OCCUPATION_INFO[npc.occupation].displayName,
          personality: PERSONALITY_DISPLAY[npc.personality],
          currentAction: npc.currentAction,
          currentEmotion: npc.emotion ?? 'netral',
          emotionIntensity: npc.emotionIntensity ?? 35,
          relationshipWithPlayer: npc.relationships['player'] ?? 15,
          relationshipTier: awareness.relationshipTierLabel,
          energy: npc.energy,
          hunger: npc.hunger,
          happiness: npc.happiness,
          socialCircle: awareness.socialCircle,
          availableInventoryItems: awareness.availableInventoryItems,
          longTermMemories: promptMemories.longTerm,
          shortTermMemories: promptMemories.shortTerm,
          memoryLog: npc.memoryLog.slice(-6),
          chatHistory: (npc.chatHistory ?? []).slice(-6).map((m) => ({
            role: m.role,
            text: m.text,
          })),
        },
        worldContext: {
          worldName: snap.worldConfig.worldName,
          playerName: p.profile.name,
          regionName,
          timeFormatted: formatWorldClock(snap.time),
          season: SEASON_DISPLAY[snap.time.season],
          weather: WEATHER_INFO[snap.weather].displayName,
          day: snap.time.day,
          year: snap.time.year,
          economySummary: awareness.economySummary,
          nearbyLandmarks: awareness.nearbyLandmarks,
          nearbyNpcs: awareness.nearbyNpcs,
          recentEvents,
        },
      };

      let reply: NpcAiResponse;
      chatInFlightNpcIdsRef.current.add(npcId);
      const controller = new AbortController();
      const timeoutHandle = globalThis.setTimeout(() => controller.abort(), 16000);
      try {
        const res = await fetch('/api/npc/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
          signal: controller.signal,
        });
        const data = (await res.json().catch(() => ({}))) as Partial<NpcAiResponse> & {
          error?: string;
        };
        if (!res.ok) {
          return {
            ok: false,
            error: data.error || `Gagal menghubungi AI NPC (HTTP ${res.status}).`,
          };
        }
        if (typeof data.dialog !== 'string' || !data.emosi || !data.aksi) {
          return {
            ok: false,
            error: 'Respons AI NPC tidak lengkap.',
          };
        }
        reply = {
          dialog: data.dialog,
          emosi: data.emosi,
          aksi: data.aksi,
          item: data.item ?? 'NONE',
          lokasi_tujuan: data.lokasi_tujuan ?? '',
          kategori_memori: data.kategori_memori ?? 'CONVERSATION',
          kepentingan_memori:
            typeof data.kepentingan_memori === 'number' ? data.kepentingan_memori : 4,
          ringkasan_memori:
            data.ringkasan_memori ?? `Berbincang dengan ${p.profile.name} (${data.emosi}).`,
        };
      } catch (err) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        return {
          ok: false,
          error: isAbort
            ? 'Permintaan AI NPC melebihi batas waktu. Coba kirim ulang sebentar lagi.'
            : 'Koneksi ke server AI NPC terputus. Coba lagi beberapa saat.',
        };
      } finally {
        globalThis.clearTimeout(timeoutHandle);
        chatInFlightNpcIdsRef.current.delete(npcId);
      }

      const nowTs = Date.now();
      let finalResponse: NpcAiResponse = reply;
      let finalGiftedItemName: string | null = null;

      updateState((prev) => {
        const idx = prev.npcs.findIndex((n) => n.id === npcId);
        if (idx < 0) return prev;
        const targetNpc = prev.npcs[idx];
        const curPlayer = prev.player;

        const charismaBonus = curPlayer.profile.traits.includes(HeroTrait.KARISMATIK) ? 3 : 0;
        const validated = validateAndApplyNpcProposal({
          npc: targetNpc,
          proposal: reply,
          allNpcs: prev.npcs,
          buildings: prev.buildings,
          weather: prev.weather,
          time: prev.time,
          charismaBonus,
        });

        const giftResourceItem = validated.giftItem;
        const giftedItemName = giftResourceItem
          ? RESOURCE_ITEM_META[giftResourceItem].displayName
          : null;
        finalGiftedItemName = giftedItemName;
        finalResponse = {
          ...reply,
          emosi: validated.emotion,
          aksi: validated.action,
          item: giftResourceItem ? (giftResourceItem as NpcAiResponse['item']) : 'NONE',
          lokasi_tujuan: validated.targetBuildingName ?? reply.lokasi_tujuan ?? '',
        };

        const happyDelta =
          validated.emotion === 'senang'
            ? 6
            : validated.emotion === 'marah'
              ? -8
              : validated.emotion === 'takut'
                ? -6
                : 1;

        const nextChatHistory: NpcChatMessage[] = [
          ...(targetNpc.chatHistory ?? []),
          { role: 'player' as const, text: playerMessage, ts: nowTs },
          {
            role: 'npc' as const,
            text: reply.dialog,
            emotion: validated.emotion,
            action: validated.action,
            giftItem: giftResourceItem,
            ts: nowTs + 1,
          },
        ].slice(-10);

        const memoryNote = giftedItemName
          ? `${reply.ringkasan_memori} (Memberi ${giftedItemName})`
          : validated.targetBuildingName
            ? `${reply.ringkasan_memori} (Mengarahkan ke ${validated.targetBuildingName})`
            : reply.ringkasan_memori;

        const memCategory = giftResourceItem
          ? 'GIFT'
          : (reply.kategori_memori ?? 'CONVERSATION');
        const memImportance = giftResourceItem
          ? Math.max(7, reply.kepentingan_memori ?? 7)
          : (reply.kepentingan_memori ?? 4);
        const memEmotionalImpact =
          validated.emotion === 'senang'
            ? 5
            : validated.emotion === 'marah'
              ? -7
              : validated.emotion === 'takut'
                ? -6
                : 1;

        const memUpdate = recordNpcMemory(targetNpc, {
          summary: memoryNote,
          category: memCategory,
          importance: memImportance,
          emotionalImpact: memEmotionalImpact,
          day: prev.time.day,
          year: prev.time.year,
          relatedEntityId: 'player',
        });

        const updatedNpcs = [...prev.npcs];
        updatedNpcs[idx] = {
          ...targetNpc,
          emotion: validated.emotion,
          emotionIntensity: validated.emotionIntensity,
          aiAction: validated.action,
          aiActionTimer: validated.actionTimer,
          aiActionTargetBuildingId: validated.targetBuildingId,
          aiActionTargetNpcId: validated.targetNpcId,
          lastDialogue: reply.dialog,
          lastDialogueTimer: 12,
          relationships: { ...targetNpc.relationships, player: validated.relationshipScore },
          playerLedger: validated.ledger,
          inventory: validated.nextInventory,
          social: Math.min(100, targetNpc.social + 14),
          happiness: Math.max(10, Math.min(100, targetNpc.happiness + happyDelta)),
          structuredMemories: memUpdate.structuredMemories,
          memoryLog: memUpdate.memoryLog,
          chatHistory: nextChatHistory,
        };

        const nextInventory = giftResourceItem
          ? {
              ...curPlayer.inventory,
              [giftResourceItem]: (curPlayer.inventory[giftResourceItem] ?? 0) + 1,
            }
          : curPlayer.inventory;
        const [leveledPlayer] = applyPlayerXp({ ...curPlayer, inventory: nextInventory }, 6);

        let nextWaypoint = prev.mapWaypoint;
        if (validated.action === 'mengarahkan_lokasi' && validated.targetBuildingId) {
          const targetBld = prev.buildings.find((b) => b.id === validated.targetBuildingId);
          if (targetBld) {
            nextWaypoint = [targetBld.x, targetBld.z];
          }
        }

        worldMutationEpochRef.current += 1;
        if (giftResourceItem) {
          audioEngine.playSuccess();
        } else {
          audioEngine.playClick();
        }
        setToastDuration(4.2);

        const emotionLabel = NPC_EMOTION_META[validated.emotion].label;
        const tierLabel = NPC_RELATIONSHIP_TIER_META[validated.relationshipTier].label;
        const toastMsg = giftedItemName
          ? `${targetNpc.name} (${emotionLabel} • ${tierLabel}) memberimu 1x ${giftedItemName}!`
          : validated.targetBuildingName
            ? `${targetNpc.name} menandai arah menuju ${validated.targetBuildingName} di kompas.`
            : `${targetNpc.name} (${emotionLabel}): "${reply.dialog}"`;

        return {
          ...prev,
          npcs: updatedNpcs,
          player: leveledPlayer,
          mapWaypoint: nextWaypoint,
          statusToast: toastMsg,
        };
      });

      return { ok: true, response: finalResponse, giftedItemName: finalGiftedItemName };
    },
    [setToastDuration, updateState]
  );

  const giveItemToNpc = useCallback(
    (npcId: string, item: ResourceItem) => {
      updateState((prev) => {
        if (!GIFTABLE_RESOURCE_ITEMS.includes(item)) return prev;
        const idx = prev.npcs.findIndex((n) => n.id === npcId);
        if (idx < 0) return prev;
        const npc = prev.npcs[idx];
        const p = prev.player;

        const playerQty = p.inventory[item] ?? 0;
        if (playerQty < 1) {
          setToastDuration(2.5);
          return {
            ...prev,
            statusToast: `Kamu tidak memiliki ${RESOURCE_ITEM_META[item].displayName} di tas.`,
          };
        }

        let dist = Math.hypot(npc.x - p.x, npc.z - p.z);
        if (prev.activeInteriorBuildingId) {
          if (npc.insideBuildingId !== prev.activeInteriorBuildingId) {
            setToastDuration(2.5);
            return { ...prev, statusToast: `${npc.name} berada di luar ruangan ini.` };
          }
          const bld = prev.buildings.find((b) => b.id === prev.activeInteriorBuildingId);
          if (bld) {
            const spec = getInteriorRoomSpec(getInteriorArchetype(bld, prev.npcs));
            const indoorNpcs = prev.npcs.filter(
              (n) => n.insideBuildingId === prev.activeInteriorBuildingId
            );
            const indoorIdx = Math.max(
              0,
              indoorNpcs.findIndex((n) => n.id === npc.id)
            );
            const tf = getIndoorNpcTransform(npc, indoorIdx, spec);
            dist = Math.hypot(tf.x - p.x, tf.z - p.z);
          }
        } else if (npc.insideBuildingId) {
          setToastDuration(2.5);
          return {
            ...prev,
            statusToast: `Masuklah ke dalam bangunan untuk memberi hadiah kepada ${npc.name}.`,
          };
        }

        if (dist > 8.5) {
          setToastDuration(2.5);
          return {
            ...prev,
            statusToast: `Dekati ${npc.name} (${Math.trunc(dist)}m lagi) untuk memberi hadiah.`,
          };
        }

        const itemLabel = RESOURCE_ITEM_META[item].displayName;
        const charismaBonus = p.profile.traits.includes(HeroTrait.KARISMATIK) ? 3 : 0;

        const emotionRes = evaluateEmotionTransition({
          npc,
          proposedEmotion: 'senang',
          category: 'GIFT',
          time: prev.time,
          playerGiftedItem: true,
        });
        const relRes = evaluateRelationshipUpdate({
          npc,
          resolvedEmotion: emotionRes.emotion,
          category: 'GIFT',
          time: prev.time,
          charismaBonus,
          playerGiftedItem: true,
        });

        const nextNpcInv = getEffectiveNpcInventory(npc);
        nextNpcInv[item] = (nextNpcInv[item] ?? 0) + 1;

        const memUpdate = recordNpcMemory(npc, {
          summary: `Menerima hadiah ${itemLabel} dari ${p.profile.name}.`,
          category: 'GIFT',
          importance: 8,
          emotionalImpact: 7,
          day: prev.time.day,
          year: prev.time.year,
          relatedEntityId: 'player',
          pinned: true,
        });

        const thankLine = `Terima kasih banyak atas ${itemLabel} ini, ${p.profile.name}! Aku akan selalu mengingat kebaikanmu.`;
        const nowTs = Date.now();
        const nextChatHistory: NpcChatMessage[] = [
          ...(npc.chatHistory ?? []),
          { role: 'player' as const, text: `[Memberikan 1x ${itemLabel}]`, ts: nowTs },
          {
            role: 'npc' as const,
            text: thankLine,
            emotion: emotionRes.emotion,
            action: 'menyapa' as const,
            ts: nowTs + 1,
          },
        ].slice(-10);

        const updatedNpcs = [...prev.npcs];
        updatedNpcs[idx] = {
          ...npc,
          emotion: emotionRes.emotion,
          emotionIntensity: emotionRes.intensity,
          aiAction: 'menyapa',
          aiActionTimer: 8,
          lastDialogue: thankLine,
          lastDialogueTimer: 10,
          relationships: { ...npc.relationships, player: relRes.nextScore },
          playerLedger: relRes.ledger,
          inventory: nextNpcInv,
          happiness: Math.min(100, npc.happiness + 10),
          social: Math.min(100, npc.social + 12),
          structuredMemories: memUpdate.structuredMemories,
          memoryLog: memUpdate.memoryLog,
          chatHistory: nextChatHistory,
        };

        const nextPlayerInv = {
          ...p.inventory,
          [item]: Math.max(0, playerQty - 1),
        };
        const [leveledPlayer] = applyPlayerXp({ ...p, inventory: nextPlayerInv }, 10);

        worldMutationEpochRef.current += 1;
        audioEngine.playSuccess();
        setToastDuration(3.8);
        const tierLabel = NPC_RELATIONSHIP_TIER_META[getRelationshipTier(relRes.nextScore)].label;

        return {
          ...prev,
          npcs: updatedNpcs,
          player: leveledPlayer,
          statusToast: `Memberi 1x ${itemLabel} ke ${npc.name} • Relasi ${relRes.nextScore}/100 (${tierLabel})`,
        };
      });
    },
    [setToastDuration, updateState]
  );

  const interactWithWildlife = useCallback(
    (wildlifeId: string, action: 'PET_OR_FEED' | 'TOGGLE_FOLLOW') => {
      updateState((prev) => {
        const idx = prev.wildlife.findIndex((w) => w.id === wildlifeId);
        if (idx < 0) return prev;
        const w = prev.wildlife[idx];
        const meta = WILDLIFE_KIND_META[w.kind];
        const dist = Math.hypot(w.x - prev.player.x, w.z - prev.player.z);
        if (dist > 8.5) {
          setToastDuration(2.5);
          return {
            ...prev,
            statusToast: `Dekati ${meta.displayName} (${Math.trunc(dist)}m lagi) untuk berinteraksi.`,
          };
        }

        const nextDiscovered = prev.discoveredWildlifeKinds.includes(w.kind)
          ? prev.discoveredWildlifeKinds
          : [...prev.discoveredWildlifeKinds, w.kind];

        const nextWildlife = [...prev.wildlife];
        let toastMsg = '';
        let xpGain = 8;

        if (action === 'TOGGLE_FOLLOW') {
          if (w.category !== WildlifeCategory.COMPANION) {
            setToastDuration(2.5);
            return {
              ...prev,
              statusToast: `${meta.displayName} bukan hewan pendamping yang bisa diajak mengikut.`,
            };
          }
          const following = w.ownerId === 'hero';
          nextWildlife[idx] = {
            ...w,
            ownerId: following ? null : 'hero',
            behaviorState: following ? 'IDLE' : 'FOLLOW_OWNER',
            animState: following ? 'IDLE' : 'WALK',
          };
          toastMsg = following
            ? `${meta.displayName} sekarang berjaga santai di desa.`
            : `${meta.displayName} sekarang mengikuti langkahmu!`;
        } else {
          nextWildlife[idx] = {
            ...w,
            health: Math.min(w.maxHealth, w.health + 15),
            stamina: 100,
            behaviorState: w.category === WildlifeCategory.WILD ? 'IDLE' : 'SOCIALIZE',
            animState: 'EAT',
            stateTimer: 3.0,
          };
          toastMsg = `Memberi makan & menyapa ${meta.displayName} (+${xpGain} XP).`;
        }

        worldMutationEpochRef.current += 1;
        const [leveledPlayer] = applyPlayerXp(prev.player, xpGain);
        audioEngine.playSuccess();
        setToastDuration(3.0);
        return {
          ...prev,
          wildlife: nextWildlife,
          discoveredWildlifeKinds: nextDiscovered,
          player: leveledPlayer,
          statusToast: toastMsg,
        };
      });
    },
    [setToastDuration, updateState]
  );

  const gatherNodeState = useCallback(
    (prev: EverworldUiState, node: ResourceNode): EverworldUiState => {
      const p = prev.player;
      const meta = RESOURCE_NODE_META[node.type];
      let baseToolBonus = 1;
      if (p.equippedTool === ResourceItem.IRON_TOOLS) baseToolBonus = 2;
      else if (p.equippedTool === ResourceItem.WOOD_AXE && meta.yieldItem === ResourceItem.WOOD)
        baseToolBonus = 2;
      else if (
        p.equippedTool === ResourceItem.STONE_PICK &&
        (meta.yieldItem === ResourceItem.STONE || meta.yieldItem === ResourceItem.ORE)
      )
        baseToolBonus = 2;

      const gatherRng = new SeededRandom(
        Math.floor(prev.time.minuteOfDay * 10 + prev.time.day * 97 + p.xp * 7 + node.x * 13) || 101
      );
      const traitBonus = p.profile.traits.includes(HeroTrait.RAJIN) && gatherRng.nextFloat() < 0.45 ? 1 : 0;
      const techBonus =
        node.type === ResourceNodeType.MANA_SHARD &&
        (prev.unlockedTechIds.includes('tech_arcane_alchemy') ||
          p.profile.traits.includes(HeroTrait.PEKA_MANA))
          ? 1
          : (node.type === ResourceNodeType.ORE_VEIN || node.type === ResourceNodeType.STONE_ROCK) &&
              prev.unlockedTechIds.includes('tech_steel_forging')
            ? 1
            : 0;

      const isPlantNode =
        node.type === ResourceNodeType.TREE ||
        node.type === ResourceNodeType.SHRUB ||
        node.type === ResourceNodeType.HERB_PATCH;
      const gained = Math.min(node.remaining, baseToolBonus + traitBonus + techBonus);
      const updatedNodes = prev.resourceNodes.map((n) => {
        if (n.id === node.id) {
          const left = Math.max(0, n.remaining - gained);
          return {
            ...n,
            remaining: left,
            // Plant nodes regenerate via PlantLifeEngine biological growth/germination
            respawnTimer: !isPlantNode && left === 0 ? 45 : n.respawnTimer,
          };
        }
        return n;
      });
      let nextLifeSim = prev.lifeSim;
      if (nextLifeSim) {
        const leftAfter = Math.max(0, node.remaining - gained);
        const updatedPlants = isPlantNode
          ? nextLifeSim.plants.map((pl) => {
              if (pl.linkedNodeId !== node.id) return pl;
              if (leftAfter === 0) {
                return {
                  ...pl,
                  health: 0,
                  stage: PlantLifecycleStage.DEAD,
                  decomposedProgress: 0,
                };
              }
              return {
                ...pl,
                herbivoreDamage: Math.min(100, pl.herbivoreDamage + 20),
                health: Math.max(15, pl.health - 15),
              };
            })
          : nextLifeSim.plants;
        const activity =
          node.type === ResourceNodeType.TREE
            ? 'LOGGING'
            : node.type === ResourceNodeType.STONE_ROCK || node.type === ResourceNodeType.ORE_VEIN
              ? 'MINING'
              : null;
        if (activity) {
          const impRes = EnvironmentImpactEngine.recordActivity({
            impact: nextLifeSim.humanImpact,
            cells: nextLifeSim.cells,
            x: node.x,
            z: node.z,
            activity,
            intensity: 1,
          });
          nextLifeSim = {
            ...nextLifeSim,
            plants: updatedPlants,
            humanImpact: impRes.impact,
            cells: impRes.cells,
          };
        } else {
          nextLifeSim = {
            ...nextLifeSim,
            plants: updatedPlants,
          };
        }
      }
      const inv = {
        ...p.inventory,
        [meta.yieldItem]: (p.inventory[meta.yieldItem] ?? 0) + gained,
      };
      audioEngine.playGather();
      const qRes = advanceQuestWithRewards(prev.quests, 'q_gather_resources', 1, () =>
        setToastDuration(3.5)
      );
      if (qRes.completedTitle) audioEngine.playSuccess();
      const [leveledPlayer, levelUpMsg] = applyPlayerXp(
        {
          ...p,
          inventory: inv,
          coins: p.coins + qRes.rewardCoins,
          stamina: Math.max(0, p.stamina - 6),
          gatherAnimTimer: 0.42,
          animState: PlayerAnimState.GATHER,
        },
        gained * 6 + qRes.rewardXp
      );
      worldMutationEpochRef.current += 1;
      setToastDuration(2.8);
      const itemDisplay = RESOURCE_ITEM_META[meta.yieldItem].displayName;
      return {
        ...prev,
        player: leveledPlayer,
        resourceNodes: updatedNodes,
        lifeSim: nextLifeSim,
        quests: qRes.quests,
        statusToast: qRes.completedTitle
          ? `+${gained} ${itemDisplay} • Misi ${qRes.completedTitle} (+${qRes.rewardCoins} Koin)`
          : levelUpMsg ?? `+${gained} ${itemDisplay}`,
      };
    },
    [setToastDuration]
  );

  const gatherSelectedNode = useCallback(
    (nodeId: string) => {
      updateState((prev) => {
        const node = prev.resourceNodes.find((n) => n.id === nodeId && n.remaining > 0);
        if (!node) {
          return {
            ...prev,
            statusToast: 'Sumber daya sudah habis atau sedang tumbuh kembali.',
          };
        }
        const dist = Math.hypot(node.x - prev.player.x, node.z - prev.player.z);
        if (dist > 5.5) {
          setToastDuration(2.5);
          return {
            ...prev,
            statusToast: `Dekati ${RESOURCE_NODE_META[node.type].displayName} (${Math.trunc(dist)}m lagi) untuk mengumpulkan.`,
          };
        }
        return gatherNodeState(prev, node);
      });
    },
    [gatherNodeState, setToastDuration, updateState]
  );

  const performContextInteract = useCallback(() => {
    updateState((prev) => {
      const p = prev.player;

      // 1. Interior Interaction Mode
      if (prev.activeInteriorBuildingId) {
        const bld = prev.buildings.find((b) => b.id === prev.activeInteriorBuildingId);
        if (!bld) {
          return { ...prev, activeInteriorBuildingId: null, exteriorReturnPos: null };
        }
        const archetype = getInteriorArchetype(bld, prev.npcs);
        const spec = getInteriorRoomSpec(archetype);
        const indoorNpcs = prev.npcs.filter((n) => n.insideBuildingId === bld.id);
        const nearby = getInteriorNearbyInteractable(p.x, p.z, bld, spec, indoorNpcs);

        if (nearby) {
          if (nearby.kind === 'EXIT_DOOR') {
            audioEngine.playClick();
            const safeExit = getSafeBuildingExitSpot(bld, prev.buildings, prev.roads);
            const ry = TerrainEngine.getSurfaceHeight(safeExit.x, safeExit.z, prev.roads);
            worldMutationEpochRef.current += 1;
            setToastDuration(2.2);
            return {
              ...prev,
              activeInteriorBuildingId: null,
              exteriorReturnPos: null,
              activeSheet: WorldSheet.NONE,
              selectedTarget: null,
              player: {
                ...p,
                x: safeExit.x,
                y: ry,
                z: safeExit.z,
                vy: 0,
                facingAngle: safeExit.facingAngle,
                isGrounded: true,
                isSwimming: false,
                animState: PlayerAnimState.IDLE,
              },
              statusToast: `Keluar dari ${bld.name}.`,
            };
          }
          if (nearby.kind === 'NPC') {
            audioEngine.playClick();
            return {
              ...prev,
              selectedTarget: { kind: 'npc', npcId: nearby.npcId },
              activeSheet: WorldSheet.ENTITY_INSPECTOR,
            };
          }
          if (nearby.kind === 'STATION') {
            if (nearby.action === 'CRAFT') {
              audioEngine.playClick();
              return { ...prev, activeSheet: WorldSheet.CRAFTING };
            }
            if (nearby.action === 'MARKET') {
              audioEngine.playClick();
              return { ...prev, activeSheet: WorldSheet.MARKET };
            }
            if (nearby.action === 'REST') {
              audioEngine.playSuccess();
              resetTimeAccumulators();
              worldMutationEpochRef.current += 1;
              const { state: stepped } = LivingMythosOrchestrator.advanceWorldTime(prev, {
                gameHours: 6,
                bypassPause: true,
                ignoreFreeze: true,
                replenishMinerals: true,
              });
              const [leveledPlayer, levelUpMsg] = applyPlayerXp(stepped.player, 12);
              setToastDuration(3);
              return {
                ...stepped,
                offlineSummary: prev.offlineSummary,
                activeInteriorBuildingId: prev.activeInteriorBuildingId,
                exteriorReturnPos: prev.exteriorReturnPos,
                player: {
                  ...leveledPlayer,
                  health: leveledPlayer.maxHealth,
                  stamina: leveledPlayer.maxStamina,
                  mana: leveledPlayer.maxMana,
                  hunger: Math.max(35, leveledPlayer.hunger - 8),
                },
                statusToast:
                  levelUpMsg ??
                  `Beristirahat nyenyak di ${bld.name} (HP & Stamina pulih penuh).`,
              };
            }
            if (nearby.action === 'HEARTH') {
              audioEngine.playSuccess();
              setToastDuration(2.8);
              return {
                ...prev,
                player: {
                  ...p,
                  health: Math.min(p.maxHealth, p.health + 15),
                  stamina: Math.min(p.maxStamina, p.stamina + 35),
                },
                statusToast: `Menghangatkan diri di perapian ${bld.name} (+15 HP, +35 Stamina).`,
              };
            }
          }
        }

        setToastDuration(2.2);
        return {
          ...prev,
          statusToast: 'Dekati pintu keluar, perabot, atau warga di dalam ruangan.',
        };
      }

      // 2. Exterior Interaction Mode
      let nearestNode: ResourceNode | null = null;
      let nodeDist = 999;
      for (const n of prev.resourceNodes) {
        if (n.remaining <= 0) continue;
        const d = Math.hypot(n.x - p.x, n.z - p.z);
        if (d < nodeDist) {
          nodeDist = d;
          nearestNode = n;
        }
      }

      let nearestNpc: typeof prev.npcs[number] | null = null;
      let npcDist = 999;
      for (const n of prev.npcs) {
        if (n.insideBuildingId) continue;
        const d = Math.hypot(n.x - p.x, n.z - p.z);
        if (d < npcDist) {
          npcDist = d;
          nearestNpc = n;
        }
      }

      let nearestDoorBld: Building | null = null;
      let nearestBld: Building | null = null;
      let bldDist = 999;
      for (const b of prev.buildings) {
        const d = Math.hypot(b.x - p.x, b.z - p.z);
        if (d < bldDist) {
          bldDist = d;
          nearestBld = b;
        }
        if (isEnterableBuilding(b) && isPlayerNearBuildingDoor(p.x, p.z, b)) {
          if (!nearestDoorBld || d < Math.hypot(nearestDoorBld.x - p.x, nearestDoorBld.z - p.z)) {
            nearestDoorBld = b;
          }
        }
      }

      let nearestWildlife = prev.wildlife[0] ?? null;
      let wildDist = 999;
      for (const w of prev.wildlife) {
        const d = Math.hypot(w.x - p.x, w.z - p.z);
        if (d < wildDist) {
          wildDist = d;
          nearestWildlife = w;
        }
      }

      // Direct doorway entry takes priority when standing right at a building door
      if (nearestDoorBld && !nearestDoorBld.needsRepair && nodeDist > 2.2 && npcDist > 2.0) {
        const archetype = getInteriorArchetype(nearestDoorBld, prev.npcs);
        const spec = getInteriorRoomSpec(archetype);
        audioEngine.playClick();
        worldMutationEpochRef.current += 1;
        setToastDuration(2.6);
        return {
          ...prev,
          activeInteriorBuildingId: nearestDoorBld.id,
          exteriorReturnPos: {
            x: p.x,
            y: p.y,
            z: p.z,
            facingAngle: p.facingAngle,
          },
          activeSheet: WorldSheet.NONE,
          selectedTarget: null,
          placementType: null,
          player: {
            ...p,
            x: spec.entrySpawn.x,
            y: 0,
            z: spec.entrySpawn.z,
            vy: 0,
            facingAngle: spec.entrySpawn.facingAngle,
            isGrounded: true,
            isSwimming: false,
            isRunning: false,
            animState: PlayerAnimState.IDLE,
          },
          statusToast: `Memasuki ${nearestDoorBld.name} (${spec.titleLabel}).`,
        };
      }

      if (nearestNode && nodeDist <= 4.2 && nodeDist <= npcDist && nodeDist <= wildDist) {
        return gatherNodeState(prev, nearestNode);
      }

      if (nearestNpc && npcDist <= 4.0) {
        audioEngine.playClick();
        return {
          ...prev,
          selectedTarget: { kind: 'npc', npcId: nearestNpc.id },
          activeSheet: WorldSheet.ENTITY_INSPECTOR,
        };
      }

      if (nearestWildlife && wildDist <= 4.6) {
        audioEngine.playClick();
        const nextDisc = prev.discoveredWildlifeKinds.includes(nearestWildlife.kind)
          ? prev.discoveredWildlifeKinds
          : [...prev.discoveredWildlifeKinds, nearestWildlife.kind];
        return {
          ...prev,
          discoveredWildlifeKinds: nextDisc,
          selectedTarget: { kind: 'wildlife', wildlifeId: nearestWildlife.id },
          activeSheet: WorldSheet.ENTITY_INSPECTOR,
        };
      }

      if (nearestBld && bldDist <= 5.5) {
        if (nearestBld.needsRepair) {
          const inv = { ...p.inventory };
          const wood = inv[ResourceItem.WOOD] ?? 0;
          const stone = inv[ResourceItem.STONE] ?? 0;
          if (wood >= 2 && stone >= 1) {
            inv[ResourceItem.WOOD] = wood - 2;
            inv[ResourceItem.STONE] = stone - 1;
            const repaired = ObjectRepairEngine.validateAndCompleteRepair(nearestBld);
            const updatedBlds = prev.buildings.map((b) =>
              b.id === nearestBld!.id ? repaired : b
            );
            const [nextEcon, nextRegions] = EconomyEngine.updateSettlementEconomy(
              prev.economy,
              prev.npcs,
              updatedBlds,
              prev.regions
            );
            const nextEra = TechAndPoliticsEngine.computeEvolutionEra(
              updatedBlds,
              prev.npcs.length,
              nextEcon.prosperity,
              prev.time.year,
              prev.unlockedTechIds.length
            );
            const [leveledPlayer, levelMsg] = applyPlayerXp(
              {
                ...p,
                inventory: inv,
                gatherAnimTimer: 0.36,
                animState: PlayerAnimState.GATHER,
              },
              20
            );
            worldMutationEpochRef.current += 1;
            audioEngine.playSuccess();
            setToastDuration(3);
            return {
              ...prev,
              buildings: updatedBlds,
              economy: nextEcon,
              regions: nextRegions,
              evolutionEra: nextEra,
              player: leveledPlayer,
              statusToast: levelMsg ?? `${nearestBld.name} diperbaiki (+20 XP)!`,
            };
          } else {
            audioEngine.playClick();
            setToastDuration(3);
            return {
              ...prev,
              selectedTarget: { kind: 'building', buildingId: nearestBld.id },
              activeSheet: WorldSheet.ENTITY_INSPECTOR,
              statusToast: `Butuh 2 Kayu & 1 Batu untuk memperbaiki ${nearestBld.name}.`,
            };
          }
        } else if (isEnterableBuilding(nearestBld)) {
          const archetype = getInteriorArchetype(nearestBld, prev.npcs);
          const spec = getInteriorRoomSpec(archetype);
          audioEngine.playClick();
          worldMutationEpochRef.current += 1;
          setToastDuration(2.6);
          return {
            ...prev,
            activeInteriorBuildingId: nearestBld.id,
            exteriorReturnPos: {
              x: p.x,
              y: p.y,
              z: p.z,
              facingAngle: p.facingAngle,
            },
            activeSheet: WorldSheet.NONE,
            selectedTarget: null,
            placementType: null,
            player: {
              ...p,
              x: spec.entrySpawn.x,
              y: 0,
              z: spec.entrySpawn.z,
              vy: 0,
              facingAngle: spec.entrySpawn.facingAngle,
              isGrounded: true,
              isSwimming: false,
              isRunning: false,
              animState: PlayerAnimState.IDLE,
            },
            statusToast: `Memasuki ${nearestBld.name} (${spec.titleLabel}).`,
          };
        } else {
          audioEngine.playClick();
          return {
            ...prev,
            selectedTarget: { kind: 'building', buildingId: nearestBld.id },
            activeSheet: WorldSheet.ENTITY_INSPECTOR,
          };
        }
      }

      setToastDuration(2);
      return {
        ...prev,
        statusToast: 'Dekati pohon, batu, warga, atau bangunan untuk berinteraksi.',
      };
    });
  }, [gatherNodeState, resetTimeAccumulators, setToastDuration, updateState]);

  const craftItem = useCallback(
    (recipe: CraftingRecipe) => {
      updateState((prev) => {
        const inv = { ...prev.player.inventory };
        const canCraft = Object.entries(recipe.ingredients).every(
          ([item, req]) => (inv[item as ResourceItem] ?? 0) >= (req ?? 0)
        );
        if (!canCraft) {
          setToastDuration(2.5);
          return {
            ...prev,
            statusToast: `Bahan belum cukup untuk ${RESOURCE_ITEM_META[recipe.output].displayName}.`,
          };
        }
        for (const [item, req] of Object.entries(recipe.ingredients)) {
          const ri = item as ResourceItem;
          inv[ri] = (inv[ri] ?? 0) - (req ?? 0);
        }
        inv[recipe.output] = (inv[recipe.output] ?? 0) + recipe.outputAmount;
        const equipped =
          recipe.output === ResourceItem.WOOD_AXE ||
          recipe.output === ResourceItem.STONE_PICK ||
          recipe.output === ResourceItem.IRON_TOOLS
            ? recipe.output
            : prev.player.equippedTool;

        worldMutationEpochRef.current += 1;
        audioEngine.playSuccess();
        const qRes = advanceQuestWithRewards(prev.quests, 'q_craft_item', 1, () =>
          setToastDuration(3.5)
        );
        const [leveledPlayer, levelMsg] = applyPlayerXp(
          {
            ...prev.player,
            inventory: inv,
            equippedTool: equipped,
            coins: prev.player.coins + qRes.rewardCoins,
          },
          15 + qRes.rewardXp
        );
        setToastDuration(2.8);
        const outName = RESOURCE_ITEM_META[recipe.output].displayName;
        return {
          ...prev,
          player: leveledPlayer,
          quests: qRes.quests,
          statusToast: qRes.completedTitle
            ? `Merakit ${outName} • Misi ${qRes.completedTitle} (+${qRes.rewardCoins} Koin)`
            : levelMsg ?? `Berhasil merakit ${recipe.outputAmount}x ${outName}!`,
        };
      });
    },
    [setToastDuration, updateState]
  );

  const consumeItem = useCallback(
    (item: ResourceItem) => {
      const meta = RESOURCE_ITEM_META[item];
      if (!meta.isEdible) return;
      updateState((prev) => {
        const inv = { ...prev.player.inventory };
        const qty = inv[item] ?? 0;
        if (qty <= 0) return prev;
        inv[item] = qty - 1;
        worldMutationEpochRef.current += 1;
        audioEngine.playClick();
        setToastDuration(2);
        return {
          ...prev,
          player: {
            ...prev.player,
            inventory: inv,
            hunger: Math.min(100, prev.player.hunger + meta.hungerRestore),
            health: Math.min(prev.player.maxHealth, prev.player.health + meta.healRestore),
            mana: Math.min(prev.player.maxMana, prev.player.mana + meta.manaRestore),
          },
          statusToast: `Memakai ${meta.displayName} (+${Math.trunc(meta.hungerRestore)} Lapar, +${Math.trunc(meta.manaRestore)} Mana)`,
        };
      });
    },
    [setToastDuration, updateState]
  );

  const equipTool = useCallback(
    (item: ResourceItem) => {
      setToastDuration(2);
      updateState((prev) => {
        if ((prev.player.inventory[item] ?? 0) <= 0) return prev;
        worldMutationEpochRef.current += 1;
        audioEngine.playClick();
        return {
          ...prev,
          player: { ...prev.player, equippedTool: item },
          statusToast: `${RESOURCE_ITEM_META[item].displayName} digunakan.`,
        };
      });
    },
    [setToastDuration, updateState]
  );

  const buyFromMarket = useCallback(
    (item: ResourceItem) => {
      updateState((prev) => {
        const meta = RESOURCE_ITEM_META[item];
        const rawPrice = prev.economy.marketPrices[item] ?? meta.basePrice;
        const discount = prev.player.profile.traits.includes(HeroTrait.KARISMATIK) ? 0.88 : 1.0;
        const price = Math.max(1, Math.floor(rawPrice * discount));
        if (prev.player.coins < price) {
          setToastDuration(2.5);
          return { ...prev, statusToast: `Koin tidak cukup (butuh ${price} Koin).` };
        }
        const inv = {
          ...prev.player.inventory,
          [item]: (prev.player.inventory[item] ?? 0) + 1,
        };
        const [econ, nextRegions] = EconomyEngine.applyPlayerBuy(
          prev.economy,
          item,
          price,
          prev.npcs,
          prev.buildings,
          prev.regions
        );
        const nextEra = TechAndPoliticsEngine.computeEvolutionEra(
          prev.buildings,
          prev.npcs.length,
          econ.prosperity,
          prev.time.year,
          prev.unlockedTechIds.length
        );
        worldMutationEpochRef.current += 1;
        audioEngine.playCoin();
        const qRes = advanceQuestWithRewards(prev.quests, 'q_trade_market', 1, () =>
          setToastDuration(3.5)
        );
        const [leveledPlayer, levelMsg] = applyPlayerXp(
          { ...prev.player, coins: prev.player.coins - price + qRes.rewardCoins, inventory: inv },
          qRes.rewardXp
        );
        setToastDuration(2.8);
        return {
          ...prev,
          player: leveledPlayer,
          economy: econ,
          regions: nextRegions,
          evolutionEra: nextEra,
          quests: qRes.quests,
          statusToast: qRes.completedTitle
            ? `Misi selesai: ${qRes.completedTitle} (+${qRes.rewardCoins} Koin)`
            : levelMsg ?? `Membeli 1x ${meta.displayName} (-${price} Koin)`,
        };
      });
    },
    [setToastDuration, updateState]
  );

  const sellToMarket = useCallback(
    (item: ResourceItem) => {
      updateState((prev) => {
        const meta = RESOURCE_ITEM_META[item];
        const qty = prev.player.inventory[item] ?? 0;
        if (qty <= 0) return prev;
        const charismaBonus = prev.player.profile.traits.includes(HeroTrait.KARISMATIK)
          ? 0.98
          : 0.85;
        const sellPrice = Math.max(
          1,
          Math.floor((prev.economy.marketPrices[item] ?? meta.basePrice) * charismaBonus)
        );
        const inv = {
          ...prev.player.inventory,
          [item]: qty - 1,
        };
        const [econ, nextRegions] = EconomyEngine.applyPlayerSell(
          prev.economy,
          item,
          sellPrice,
          prev.npcs,
          prev.buildings,
          prev.regions
        );
        const nextEra = TechAndPoliticsEngine.computeEvolutionEra(
          prev.buildings,
          prev.npcs.length,
          econ.prosperity,
          prev.time.year,
          prev.unlockedTechIds.length
        );
        worldMutationEpochRef.current += 1;
        audioEngine.playCoin();
        const qRes = advanceQuestWithRewards(prev.quests, 'q_trade_market', 1, () =>
          setToastDuration(3.5)
        );
        const [leveledPlayer, levelMsg] = applyPlayerXp(
          {
            ...prev.player,
            coins: prev.player.coins + sellPrice + qRes.rewardCoins,
            inventory: inv,
          },
          qRes.rewardXp
        );
        setToastDuration(2.8);
        return {
          ...prev,
          player: leveledPlayer,
          economy: econ,
          regions: nextRegions,
          evolutionEra: nextEra,
          quests: qRes.quests,
          statusToast: qRes.completedTitle
            ? `Menjual ${meta.displayName} • Misi ${qRes.completedTitle} (+${qRes.rewardCoins} Koin)`
            : levelMsg ?? `Menjual 1x ${meta.displayName} (+${sellPrice} Koin)`,
        };
      });
    },
    [setToastDuration, updateState]
  );

  const donateResourcesToVillage = useCallback(() => {
    updateState((prev) => {
      const inv = { ...prev.player.inventory };
      const woodGive = Math.min(4, inv[ResourceItem.WOOD] ?? 0);
      const stoneGive = Math.min(3, inv[ResourceItem.STONE] ?? 0);
      if (woodGive === 0 && stoneGive === 0) {
        setToastDuration(2.5);
        return {
          ...prev,
          statusToast: 'Bawa minimal Kayu atau Batu untuk disumbangkan ke Everdale.',
        };
      }
      inv[ResourceItem.WOOD] = (inv[ResourceItem.WOOD] ?? 0) - woodGive;
      inv[ResourceItem.STONE] = (inv[ResourceItem.STONE] ?? 0) - stoneGive;
      const [nextEcon, nextRegions] = EconomyEngine.applyPlayerDonation(
        prev.economy,
        woodGive,
        stoneGive,
        prev.npcs,
        prev.buildings,
        prev.regions
      );
      const nextEra = TechAndPoliticsEngine.computeEvolutionEra(
        prev.buildings,
        prev.npcs.length,
        nextEcon.prosperity,
        prev.time.year,
        prev.unlockedTechIds.length
      );
      const [leveledPlayer, levelMsg] = applyPlayerXp(
        { ...prev.player, inventory: inv },
        20
      );
      worldMutationEpochRef.current += 1;
      audioEngine.playSuccess();
      setToastDuration(3);
      return {
        ...prev,
        player: leveledPlayer,
        economy: nextEcon,
        regions: nextRegions,
        evolutionEra: nextEra,
        statusToast:
          levelMsg ??
          `Menyumbangkan ${woodGive} Kayu & ${stoneGive} Batu ke kas Desa Everdale!`,
      };
    });
  }, [setToastDuration, updateState]);

  const forceArchitectEvaluation = useCallback(() => {
    updateState((prev) => {
      const result = AiWorldArchitectEngine.step({
        architect: prev.architect,
        buildings: prev.buildings,
        roads: prev.roads,
        npcs: prev.npcs,
        resourceNodes: prev.resourceNodes,
        economy: prev.economy,
        dtSeconds: 2,
        forceEvaluate: true,
        unlockedTechIds: prev.unlockedTechIds,
        policy: prev.society.activePolicy,
      });
      const nextChronicle = result.notification
        ? TechAndPoliticsEngine.appendChronicle(
            prev.chronicle,
            prev.time.year,
            prev.time.day,
            ChronicleCategory.ARCHITECT,
            'Karya AI World Architect',
            result.notification
          )
        : prev.chronicle;
      const nextEra = TechAndPoliticsEngine.computeEvolutionEra(
        result.buildings,
        result.npcs.length,
        result.economy.prosperity,
        prev.time.year,
        prev.unlockedTechIds.length
      );
      worldMutationEpochRef.current += 1;
      setToastDuration(3.5);
      return {
        ...prev,
        architect: result.architect,
        buildings: result.buildings,
        roads: result.roads,
        npcs: result.npcs,
        economy: result.economy,
        evolutionEra: nextEra,
        chronicle: nextChronicle,
        statusToast: result.notification ?? result.architect.statusLabel,
      };
    });
  }, [setToastDuration, updateState]);

  const manualSaveGame = useCallback(() => {
    const saveRes = SaveRepository.saveWorld(stateRef.current);
    setToastDuration(saveRes.ok ? 3 : 4.5);
    updateState((it) => ({
      ...it,
      hasExistingSave: saveRes.ok ? true : SaveRepository.hasSavedWorld(),
      lastSavedTimestamp: saveRes.ok ? (saveRes.savedAtMs ?? Date.now()) : it.lastSavedTimestamp,
      statusToast: saveRes.ok
        ? 'Dunia & AI Architect berhasil disimpan!'
        : (saveRes.error ?? 'Gagal menyimpan dunia ke penyimpanan lokal.'),
    }));
  }, [setToastDuration, updateState]);

  const resetAndCreateNewWorld = useCallback(() => {
    SaveRepository.clearSavedWorld();
    startNewWorld();
  }, [startNewWorld]);

  // 30 Hz fast deterministic player/world loop + non-blocking async AI simulation step
  useEffect(() => {
    const dt = 1 / 30;

    const scheduleBackgroundAiStep = (
      simDt: number,
      shouldAutosave: boolean,
      fixedTicksToProcess = 10
    ) => {
      if (aiBusyRef.current) return;
      aiBusyRef.current = true;
      aiTaskTimeoutRef.current = window.setTimeout(() => {
        try {
          const snapshot = stateRef.current;
          if (
            !snapshot.isLoaded ||
            snapshot.showTitleGate ||
            snapshot.isPaused ||
            snapshot.livingMythos?.clock.freezePhase === 'FROZEN'
          ) {
            return;
          }
          const epochAtStart = worldMutationEpochRef.current;
          const prevClockMinutes = snapshot.livingMythos
            ? snapshot.livingMythos.clock.everworldSimulationSeconds / 60
            : (snapshot.time.year - 1) * 120 * 1440 +
              (snapshot.time.day - 1) * 1440 +
              snapshot.time.minuteOfDay;

          // 1. Advance Authoritative MasterWorldClock & LivingMythos FIRST (Single Source of Time)
          const mythosStep = LivingMythosOrchestrator.stepFixedTicks(
            snapshot,
            fixedTicksToProcess
          );
          if (mythosStep.fixedTicksExecuted === 0) {
            return;
          }

          const authState = mythosStep.state;
          const authTime = authState.time;
          const authTotalMinutes = authState.livingMythos!.clock.everworldSimulationSeconds / 60;
          const elapsedEwMinutes = Math.max(0, authTotalMinutes - prevClockMinutes);
          const dayRolled =
            mythosStep.dailyMacroTicks > 0 ||
            authTime.day !== snapshot.time.day ||
            authTime.year !== snapshot.time.year;

          const wearScale = snapshot.unlockedTechIds.includes('tech_masonry_guild') ? 0.7 : 1.0;

          let nextBuildings = ObjectRepairEngine.applyWeatherWear(
            authState.buildings,
            authState.weather,
            Math.max(0.05, elapsedEwMinutes) * wearScale,
            authState.unlockedTechIds,
            authState.society.activePolicy
          );

          const outdoorPlayerX = authState.activeInteriorBuildingId
            ? (authState.exteriorReturnPos?.x ?? authState.player.x)
            : authState.player.x;
          const outdoorPlayerZ = authState.activeInteriorBuildingId
            ? (authState.exteriorReturnPos?.z ?? authState.player.z)
            : authState.player.z;

          const npcStep = NpcLifeSimulator.stepNpcs({
            npcs: authState.npcs,
            buildings: nextBuildings,
            roads: authState.roads,
            regions: authState.regions,
            economy: authState.economy,
            time: authTime,
            weather: authState.weather,
            activeProject: authState.architect.activeProject,
            playerX: outdoorPlayerX,
            playerZ: outdoorPlayerZ,
            unlockedTechIds: authState.unlockedTechIds,
            policy: authState.society.activePolicy,
            dtSeconds: simDt,
            gameMinutesElapsed: elapsedEwMinutes,
            dayRolledOver: dayRolled,
            skipDemographics: true,
          });
          let nextNpcs = npcStep.npcs;
          let nextEconomy = npcStep.economy;
          const nextRegions = npcStep.regions;
          let nextChronicle = authState.chronicle;
          let aiToast: string | null = null;
          let aiToastDur = 0;

          if (npcStep.events.length > 0) {
            const lastEv = npcStep.events[npcStep.events.length - 1];
            aiToast = lastEv;
            aiToastDur = 3.5;
            nextChronicle = TechAndPoliticsEngine.appendChronicle(
              nextChronicle,
              authTime.year,
              authTime.day,
              ChronicleCategory.SOCIETY,
              'Kabar Warga',
              lastEv
            );
          }

          const isCrouchingNow =
            snapshot.player.isCrouching && !snapshot.player.isSwimming && !snapshot.player.isRunning;
          const canSprintNow =
            snapshot.player.isRunning &&
            !isCrouchingNow &&
            snapshot.player.stamina > 5 &&
            !snapshot.player.isSwimming;

          let nextWildlife = EcologyEngine.stepWildlife(
            authState.wildlife,
            nextBuildings,
            outdoorPlayerX,
            outdoorPlayerZ,
            canSprintNow,
            isCrouchingNow,
            authState.weather,
            simDt
          );

          const archStep = AiWorldArchitectEngine.step({
            architect: authState.architect,
            buildings: nextBuildings,
            roads: authState.roads,
            npcs: nextNpcs,
            resourceNodes: authState.resourceNodes,
            economy: nextEconomy,
            dtSeconds: simDt,
            unlockedTechIds: authState.unlockedTechIds,
            policy: authState.society.activePolicy,
          });
          const nextArchitect = archStep.architect;
          nextBuildings = archStep.buildings;
          const nextRoads = archStep.roads;
          nextNpcs = archStep.npcs;
          nextEconomy = archStep.economy;
          if (archStep.notification) {
            aiToast = archStep.notification;
            aiToastDur = 4;
            nextChronicle = TechAndPoliticsEngine.appendChronicle(
              nextChronicle,
              authTime.year,
              authTime.day,
              ChronicleCategory.ARCHITECT,
              'Karya AI World Architect',
              archStep.notification
            );
          }

          // Autonomous Biological & Ecological Life Kernel synchronized directly to MasterWorldClock minutes
          const kernelStep = LifeSimulationKernel.step(
            {
              ...authState,
              time: authTime,
              buildings: nextBuildings,
              roads: nextRoads,
              npcs: nextNpcs,
              wildlife: nextWildlife,
              regions: nextRegions,
              economy: nextEconomy,
              architect: nextArchitect,
              chronicle: nextChronicle,
            },
            authTotalMinutes
          );
          nextBuildings = kernelStep.state.buildings;
          nextNpcs = kernelStep.state.npcs;
          nextWildlife = kernelStep.state.wildlife;
          const nextNodes = kernelStep.state.resourceNodes;
          nextEconomy = kernelStep.state.economy;
          nextChronicle = kernelStep.state.chronicle;
          const nextLifeSim = kernelStep.state.lifeSim;
          if (kernelStep.notifications.length > 0 && !aiToast) {
            aiToast = kernelStep.notifications[0];
            aiToastDur = 4;
          }

          const nextLivingMythos = authState.livingMythos;
          if (mythosStep.notifications.length > 0 && !aiToast) {
            aiToast = mythosStep.notifications[mythosStep.notifications.length - 1];
            aiToastDur = 4.5;
          }

          const nextEra = TechAndPoliticsEngine.computeEvolutionEra(
            nextBuildings,
            nextNpcs.length,
            nextEconomy.prosperity,
            authTime.year,
            snapshot.unlockedTechIds.length
          );
          if (nextEra !== snapshot.evolutionEra) {
            const eraTitle = WORLD_EVOLUTION_ERA_META[nextEra].title;
            nextChronicle = TechAndPoliticsEngine.appendChronicle(
              nextChronicle,
              authTime.year,
              authTime.day,
              ChronicleCategory.SOCIETY,
              `Evolusi: ${eraTitle}`,
              `Peradaban ${snapshot.worldConfig.worldName} berkembang ke era ${eraTitle}!`
            );
            aiToast = `Selamat! Dunia berevolusi menjadi ${eraTitle}!`;
            aiToastDur = 4;
          }

          let savedTs = snapshot.lastSavedTimestamp;
          if (shouldAutosave) {
            const saveRes = SaveRepository.saveWorld({
              ...snapshot,
              time: authTime,
              npcs: nextNpcs,
              wildlife: nextWildlife,
              buildings: nextBuildings,
              roads: nextRoads,
              resourceNodes: nextNodes,
              regions: nextRegions,
              economy: nextEconomy,
              architect: nextArchitect,
              evolutionEra: nextEra,
              chronicle: nextChronicle,
              lifeSim: nextLifeSim,
              livingMythos: nextLivingMythos,
            });
            if (saveRes.ok) {
              savedTs = saveRes.savedAtMs ?? Date.now();
            } else if (!aiToast && saveRes.error) {
              aiToast = saveRes.error;
              aiToastDur = 4;
            }
          }

          updateState((latest) => {
            if (!latest.isLoaded || latest.showTitleGate || latest.isPaused) return latest;
            if (worldMutationEpochRef.current !== epochAtStart) {
              return savedTs !== latest.lastSavedTimestamp
                ? {
                    ...latest,
                    lastSavedTimestamp: savedTs,
                    hasExistingSave: savedTs > 0 || latest.hasExistingSave,
                  }
                : latest;
            }
            if (aiToast) {
              toastTimerRef.current = aiToastDur;
            }
            return {
              ...latest,
              time: authTime,
              regions: nextRegions,
              npcs: nextNpcs,
              wildlife: nextWildlife,
              buildings: nextBuildings,
              roads: nextRoads,
              resourceNodes: nextNodes,
              economy: nextEconomy,
              evolutionEra: nextEra,
              chronicle: nextChronicle,
              architect: nextArchitect,
              lifeSim: nextLifeSim,
              livingMythos: nextLivingMythos,
              statusToast: aiToast ?? latest.statusToast,
              lastSavedTimestamp: savedTs,
              hasExistingSave: savedTs > 0 || latest.hasExistingSave,
            };
          });
        } finally {
          aiBusyRef.current = false;
        }
      }, 0);
    };

    const interval = window.setInterval(() => {
      const cur = stateRef.current;
      if (!cur.isLoaded || cur.showTitleGate || cur.isPaused) return;

      const freezePhase = cur.livingMythos?.clock.freezePhase ?? 'NONE';
      const isFrozen = freezePhase === 'FROZEN';
      const freezeMult = freezePhase === 'SLOWDOWN' ? 0.05 : isFrozen ? 0.0 : 1.0;

      if (isFrozen) {
        fixedTickAccumRef.current = 0;
        pendingFixedTicksRef.current = 0;
        npcAccumulatorRef.current = 0;
      } else {
        const simSpeed = Math.max(1, Math.min(3, cur.worldConfig.simulationSpeed));
        fixedTickAccumRef.current += dt * simSpeed;
        while (fixedTickAccumRef.current >= REAL_PHYSICS_DELTA_SEC) {
          fixedTickAccumRef.current -= REAL_PHYSICS_DELTA_SEC;
          pendingFixedTicksRef.current = Math.min(240, pendingFixedTicksRef.current + 1);
        }
        npcAccumulatorRef.current += dt * freezeMult;
        autosaveTimerRef.current -= dt;
      }

      let triggerAiStep = false;
      let simDtToRun = 0;
      let shouldAutosave = false;
      let fixedTicksForBatch = 0;
      if (
        !isFrozen &&
        pendingFixedTicksRef.current > 0 &&
        npcAccumulatorRef.current >= 0.5 &&
        !aiBusyRef.current
      ) {
        triggerAiStep = true;
        simDtToRun = Math.max(0.5, npcAccumulatorRef.current);
        fixedTicksForBatch = pendingFixedTicksRef.current;
        pendingFixedTicksRef.current = 0;
        npcAccumulatorRef.current = 0;
        if (autosaveTimerRef.current <= 0) {
          autosaveTimerRef.current = 25;
          shouldAutosave = true;
        }
      }

      updateState((prev) => {
        if (toastTimerRef.current > 0) toastTimerRef.current -= dt;
        const clearedToast = toastTimerRef.current <= 0 ? null : prev.statusToast;

        // Real-time Tactical Freeze progression (runs independently of EW Freeze!)
        let nextLivingMythos = prev.livingMythos;
        if (nextLivingMythos && nextLivingMythos.clock.freezePhase !== 'NONE') {
          nextLivingMythos = {
            ...nextLivingMythos,
            clock: MasterWorldClock.advanceRealTimeFreeze(nextLivingMythos.clock, dt),
          };
        }
        const activeFreezePhase = nextLivingMythos?.clock.freezePhase ?? 'NONE';
        const effectiveFrozen = activeFreezePhase === 'FROZEN';
        const authTime = prev.time;

        if (!effectiveFrozen) {
          weatherTimerRef.current -= dt;
        }
        let nextWeather = prev.weather;
        let nextWind = prev.windStrength;
        const weatherSeed =
          (nextLivingMythos?.prngState ?? 2026) +
          Math.floor(prev.time.minuteOfDay * 10) +
          prev.time.day * 313;
        const weatherRng = new SeededRandom(weatherSeed || 2026);
        if (!effectiveFrozen && weatherTimerRef.current <= 0) {
          weatherTimerRef.current = 32 + weatherRng.nextFloat() * 35;
          const stormThreshold =
            prev.worldConfig.weatherIntensity === WeatherIntensity.CALM
              ? 10
              : prev.worldConfig.weatherIntensity === WeatherIntensity.HARSH
                ? 7
                : 9;
          const roll = weatherRng.nextInt(10);
          nextWeather =
            roll <= 4
              ? WeatherType.CERAH
              : roll <= 6
                ? WeatherType.KABUT
                : roll < stormThreshold
                  ? WeatherType.HUJAN
                  : WeatherType.BADAI_PETIR;
          nextWind =
            nextWeather === WeatherType.BADAI_PETIR
              ? 0.85
              : nextWeather === WeatherType.HUJAN
                ? 0.55
                : nextWeather === WeatherType.KABUT
                  ? 0.2
                  : 0.25;
        }
        const flashAlpha =
          !effectiveFrozen && nextWeather === WeatherType.BADAI_PETIR && weatherRng.nextFloat() < 0.008
            ? 0.45
            : Math.max(0, prev.lightningFlashAlpha - dt * 1.8);

        let p = prev.player;
        const activeInteriorBld = prev.activeInteriorBuildingId
          ? prev.buildings.find((b) => b.id === prev.activeInteriorBuildingId) ?? null
          : null;
        const inX = moveInputRef.current.x;
        const inZ = moveInputRef.current.z;
        const inputMag = Math.hypot(inX, inZ);
        const isCrouching = p.isCrouching && !p.isSwimming && !p.isRunning;
        const canSprint =
          p.isRunning && !isCrouching && p.stamina > 5 && !p.isSwimming && inputMag > 0.1;
        const traitSpeedMult = p.profile.traits.includes(HeroTrait.CEPAT) ? 1.12 : 1.0;
        const baseSpeed = activeInteriorBld
          ? (isCrouching ? 2.4 : canSprint ? 5.1 : 3.6) * traitSpeedMult
          : p.isSwimming
            ? 3.4
            : isCrouching
              ? 3.1 * traitSpeedMult
              : canSprint
                ? 8.6 * traitSpeedMult
                : 5.2 * traitSpeedMult;

        const moveX = inputMag > 0.05 ? (inX / Math.max(1, inputMag)) * baseSpeed * dt : 0;
        const moveZ = inputMag > 0.05 ? (inZ / Math.max(1, inputMag)) * baseSpeed * dt : 0;

        let nextX = p.x;
        let nextZ = p.z;
        let nextY = p.y;
        let nextVy = p.vy;
        let grounded = p.isGrounded;
        let inWater = false;
        let coyote = grounded ? 0.14 : Math.max(0, p.coyoteTimer - dt);
        let jumpBuffer = Math.max(0, p.jumpBufferTimer - dt);
        let nextFallTime = !grounded && nextVy < -0.5 ? p.fallTime + dt : 0;
        let nextLandTimer = Math.max(0, p.landingTimer - dt);
        const nextGatherTimer = Math.max(0, p.gatherAnimTimer - dt);

        if (activeInteriorBld) {
          const archetype = getInteriorArchetype(activeInteriorBld, prev.npcs);
          const spec = getInteriorRoomSpec(archetype);
          const resolved = resolveInteriorPlayerMovement(p.x, p.z, moveX, moveZ, spec);
          nextX = resolved.x;
          nextZ = resolved.z;
          nextY = 0;
          nextVy = 0;
          grounded = true;
          inWater = false;
          coyote = 0.14;
          jumpBuffer = 0;
          nextFallTime = 0;
          if (inputMag > 0.18) {
            const surf =
              archetype === 'BLACKSMITH_FORGE' ||
              archetype === 'VILLAGE_HALL' ||
              archetype === 'GRANARY_BARN'
                ? 'stone'
                : 'wood';
            audioEngine.playFootstep(surf, canSprint);
          }
        } else {
          nextX = Math.max(TerrainEngine.WORLD_MIN, Math.min(TerrainEngine.WORLD_MAX, p.x + moveX));
          nextZ = Math.max(TerrainEngine.WORLD_MIN, Math.min(TerrainEngine.WORLD_MAX, p.z + moveZ));

          const collidesAt = (cx: number, cz: number): boolean => {
            const nearbyBlds = TerrainEngine.queryNearbyBuildings(cx, cz, 12, prev.buildings);
            if (nearbyBlds.some((b) => TerrainEngine.isPointInsideBuilding(cx, cz, b, 0.05))) {
              return true;
            }
            if (isPointBlockedByTropicalRuin(cx, cz, 0.22)) {
              return true;
            }
            return prev.resourceNodes.some(
              (n) =>
                n.remaining > 0 &&
                (n.type === ResourceNodeType.TREE ||
                  n.type === ResourceNodeType.STONE_ROCK ||
                  n.type === ResourceNodeType.ORE_VEIN ||
                  n.type === ResourceNodeType.CAVE_ENTRANCE) &&
                Math.hypot(cx - n.x, cz - n.z) < 0.85 * n.scale
            );
          };

          if (collidesAt(nextX, p.z)) nextX = p.x;
          if (collidesAt(nextX, nextZ)) nextZ = p.z;

          let surfaceY = TerrainEngine.getSurfaceHeight(nextX, nextZ, prev.roads);
          let rawGroundY = TerrainEngine.getHeight(nextX, nextZ);
          let onBridge = surfaceY > rawGroundY + 0.12;

          if (!onBridge && p.isGrounded && surfaceY - p.y > 0.58 && p.jumpBufferTimer <= 0) {
            nextX = p.x;
            nextZ = p.z;
            surfaceY = TerrainEngine.getSurfaceHeight(nextX, nextZ, prev.roads);
            rawGroundY = TerrainEngine.getHeight(nextX, nextZ);
            onBridge = surfaceY > rawGroundY + 0.12;
          }

          inWater = !onBridge && rawGroundY < TerrainEngine.WATER_LEVEL;
          const floorY = inWater ? TerrainEngine.WATER_LEVEL - 0.35 : surfaceY;

          if (jumpBuffer > 0 && (coyote > 0 || inWater)) {
            nextVy = inWater ? 4.6 : 6.4;
            grounded = false;
            coyote = 0;
            jumpBuffer = 0;
          }

          nextVy -= 18.0 * dt;
          nextY += nextVy * dt;

          if (nextY <= floorY || (nextY - floorY < 0.06 && nextVy <= 0)) {
            if (!grounded && nextFallTime > 0.28) {
              nextLandTimer = 0.22;
            }
            nextY = floorY;
            nextVy = 0;
            grounded = true;
            coyote = 0.14;
            nextFallTime = 0;
          } else {
            grounded = false;
          }

          if (inputMag > 0.18 && (grounded || inWater)) {
            const surf = inWater
              ? 'water'
              : onBridge
                ? 'wood'
                : TerrainEngine.getRoadProximity(nextX, nextZ, prev.roads) < 1.15
                  ? 'stone'
                  : 'grass';
            audioEngine.playFootstep(surf, canSprint);
          }
        }

        const facing = inputMag > 0.08 ? Math.atan2(inZ, inX) : p.facingAngle;
        const energyDrainMult = p.profile.traits.includes(HeroTrait.HEMAT_ENERGI) ? 0.75 : 1.0;
        const nextStamina = canSprint
          ? Math.max(0, p.stamina - 12 * energyDrainMult * dt)
          : inWater && inputMag > 0.1
            ? Math.max(0, p.stamina - 5.5 * energyDrainMult * dt)
            : Math.min(p.maxStamina, p.stamina + 9 * dt);

        const nextHunger = Math.max(0, p.hunger - 0.14 * energyDrainMult * dt);
        const nearWarmth =
          activeInteriorBld !== null ||
          prev.buildings.some(
            (b) =>
              (b.type === BuildingType.CAMPFIRE || b.type === BuildingType.WELL) &&
              Math.hypot(b.x - nextX, b.z - nextZ) <= 5.5
          );
        const nextHealth =
          inWater && nextStamina <= 0.5
            ? Math.max(5, p.health - 1.6 * dt)
            : nextHunger <= 0
              ? Math.max(5, p.health - 0.6 * dt)
              : !inWater && nextHunger >= 75 && !canSprint
                ? Math.min(p.maxHealth, p.health + (nearWarmth ? 1.2 : 0.35) * dt)
                : p.health;

        const manaRegenRate =
          1.2 +
          (p.profile.traits.includes(HeroTrait.PEKA_MANA) ? 1.0 : 0) +
          (prev.unlockedTechIds.includes('tech_crystal_lanterns') ? 1.1 : 0) +
          (prev.society.activePolicy === VillagePolicy.ARCANE_PATRONAGE ? 0.9 : 0);
        const nextMana = Math.min(p.maxMana, p.mana + manaRegenRate * dt);

        const anim =
          nextGatherTimer > 0
            ? PlayerAnimState.GATHER
            : inWater
              ? PlayerAnimState.SWIM
              : !grounded && nextVy < -1.2
                ? PlayerAnimState.FALL
                : !grounded
                  ? PlayerAnimState.JUMP
                  : nextLandTimer > 0 && inputMag < 0.1
                    ? PlayerAnimState.LAND
                    : isCrouching && grounded
                      ? PlayerAnimState.CROUCH
                      : inputMag > 0.1 && canSprint
                        ? PlayerAnimState.RUN
                        : inputMag > 0.1
                          ? PlayerAnimState.WALK
                          : PlayerAnimState.IDLE;

        p = {
          ...p,
          x: nextX,
          z: nextZ,
          y: nextY,
          vy: nextVy,
          facingAngle: facing,
          isGrounded: grounded,
          isSwimming: inWater,
          isRunning: nextStamina <= 1 ? false : p.isRunning,
          isCrouching: inWater ? false : isCrouching,
          jumpBufferTimer: jumpBuffer,
          coyoteTimer: coyote,
          gatherAnimTimer: nextGatherTimer,
          fallTime: nextFallTime,
          landingTimer: nextLandTimer,
          stamina: nextStamina,
          hunger: nextHunger,
          health: nextHealth,
          mana: nextMana,
          animState: anim,
        };

        const nextWaypoint =
          activeInteriorBld
            ? prev.mapWaypoint
            : prev.mapWaypoint &&
                Math.hypot(p.x - prev.mapWaypoint[0], p.z - prev.mapWaypoint[1]) > 4.5
              ? prev.mapWaypoint
              : null;

        let nodesChanged = false;
        const updatedNodes = prev.resourceNodes.map((node) => {
          const isMineralNode =
            node.type !== ResourceNodeType.TREE &&
            node.type !== ResourceNodeType.SHRUB &&
            node.type !== ResourceNodeType.HERB_PATCH;
          if (isMineralNode && node.remaining <= 0 && node.respawnTimer > 0) {
            nodesChanged = true;
            const t = node.respawnTimer - dt;
            if (t <= 0) {
              return {
                ...node,
                remaining: RESOURCE_NODE_META[node.type].maxAmount,
                respawnTimer: 0,
              };
            }
            return { ...node, respawnTimer: t };
          }
          return node;
        });

        let nextChronicle = prev.chronicle;
        let nextToast = clearedToast;

        let nextDiscovered = prev.discoveredRegionIds;
        let nextDiscoveredWildlife: WildlifeKind[] = prev.discoveredWildlifeKinds;
        let nextQuests = prev.quests;

        if (!activeInteriorBld) {
          for (const reg of prev.regions) {
            if (
              !nextDiscovered.includes(reg.id) &&
              Math.hypot(p.x - reg.centerX, p.z - reg.centerZ) < 16
            ) {
              nextDiscovered = [...nextDiscovered, reg.id];
              const [leveledRegPlayer, regLvlMsg] = applyPlayerXp(p, 35);
              p = leveledRegPlayer;
              nextChronicle = TechAndPoliticsEngine.appendChronicle(
                nextChronicle,
                authTime.year,
                authTime.day,
                ChronicleCategory.HERO,
                `Penemuan Wilayah: ${reg.name}`,
                `${p.profile.name} menjelajahi ${reg.name} (${reg.specialty}).`
              );
              nextToast = regLvlMsg ?? `Wilayah Baru Ditemukan: ${reg.name} (+35 XP)`;
              toastTimerRef.current = 3.5;
            }
          }

          for (const w of prev.wildlife) {
            if (
              !nextDiscoveredWildlife.includes(w.kind) &&
              Math.hypot(p.x - w.x, p.z - w.z) < 12.5
            ) {
              nextDiscoveredWildlife = [...nextDiscoveredWildlife, w.kind];
              const wMeta = WILDLIFE_KIND_META[w.kind];
              const [leveledWildPlayer, wildLvlMsg] = applyPlayerXp(p, 15);
              p = leveledWildPlayer;
              nextChronicle = TechAndPoliticsEngine.appendChronicle(
                nextChronicle,
                authTime.year,
                authTime.day,
                ChronicleCategory.ECOLOGY,
                `Penemuan Satwa: ${wMeta.displayName}`,
                `${p.profile.name} mendokumentasikan ${wMeta.displayName} di habitat ${wMeta.habitat}.`
              );
              nextToast = wildLvlMsg ?? `Spesies Baru Ditemukan: ${wMeta.displayName} (+15 XP)`;
              toastTimerRef.current = 3.2;
            }
          }

          const visitQuestMap: Record<string, string> = {
            reg_everdale: 'q_visit_everdale',
            reg_oakhaven: 'q_visit_oakhaven',
            reg_ironcrest: 'q_visit_ironcrest',
            reg_greenheart: 'q_visit_greenheart',
            reg_silverpeak: 'q_visit_silverpeak',
            reg_solhaven: 'q_visit_solhaven',
            reg_nordwatch: 'q_visit_nordwatch',
            reg_westport: 'q_visit_westport',
            reg_dawnhaven: 'q_visit_dawnhaven',
            reg_emberhold: 'q_visit_emberhold',
          };
          for (const reg of prev.regions) {
            const qid = visitQuestMap[reg.id];
            if (!qid) continue;
            if (Math.hypot(p.x - reg.centerX, p.z - reg.centerZ) < 16) {
              const qRes = advanceQuestWithRewards(nextQuests, qid, 1, () => {
                toastTimerRef.current = 3.5;
              });
              nextQuests = qRes.quests;
              if (qRes.completedTitle) {
                const [leveledQuestPlayer] = applyPlayerXp(
                  { ...p, coins: p.coins + qRes.rewardCoins },
                  qRes.rewardXp
                );
                p = leveledQuestPlayer;
                audioEngine.playSuccess();
                nextToast = `Misi selesai: ${qRes.completedTitle} (+${qRes.rewardCoins} Koin, +${qRes.rewardXp} XP)`;
                toastTimerRef.current = 3.5;
              }
            }
          }
        }

        let chunkLabel: string;
        if (activeInteriorBld) {
          chunkLabel = `Interior • ${activeInteriorBld.name}`;
        } else {
          const [cx, cz] = TerrainEngine.getChunkCoords(p.x, p.z);
          const biome = TerrainEngine.getBiome(p.x, p.z);
          chunkLabel = `Chunk (${cx}, ${cz}) • ${TERRAIN_BIOME_DISPLAY[biome]}`;
        }

        return {
          ...prev,
          weather: nextWeather,
          windStrength: nextWind,
          player: p,
          livingMythos: nextLivingMythos,
          discoveredRegionIds: nextDiscovered,
          discoveredWildlifeKinds: nextDiscoveredWildlife,
          resourceNodes: nodesChanged ? updatedNodes : prev.resourceNodes,
          chronicle: nextChronicle,
          quests: nextQuests,
          mapWaypoint: nextWaypoint,
          statusToast: nextToast,
          activeChunkLabel: chunkLabel === prev.activeChunkLabel ? prev.activeChunkLabel : chunkLabel,
          lightningFlashAlpha: flashAlpha,
        };
      });

      if (triggerAiStep) {
        scheduleBackgroundAiStep(simDtToRun, shouldAutosave, fixedTicksForBatch);
      }
    }, 33);

    return () => {
      window.clearInterval(interval);
      if (aiTaskTimeoutRef.current !== null) {
        window.clearTimeout(aiTaskTimeoutRef.current);
      }
    };
  }, [updateState]);

  const triggerEmergencyWakeUp = useCallback(() => {
    resetTimeAccumulators();
    updateState((raw) => {
      const prev = LivingMythosOrchestrator.ensureLivingMythosState(raw);
      const nextClock = MasterWorldClock.triggerEmergencyWakeUp(prev.livingMythos!.clock);
      setToastDuration(5);
      return {
        ...prev,
        livingMythos: {
          ...prev.livingMythos!,
          clock: nextClock,
        },
        statusToast: `Emergency Wake-Up! Jaga Kesehatan di Bumi! (AstralDrift ${nextClock.astralDrift})`,
      };
    });
  }, [resetTimeAccumulators, setToastDuration, updateState]);

  const initiateConsciousnessTransfer = useCallback(
    (target: Exclude<DualWorldLocation, 'STRANDED'>) => {
      updateState((raw) => {
        const prev = LivingMythosOrchestrator.ensureLivingMythosState(raw);
        const res = MasterWorldClock.initiateConsciousnessTransfer(prev.livingMythos!.clock, target);
        setToastDuration(4);
        if (!res.ok) {
          return {
            ...prev,
            livingMythos: { ...prev.livingMythos!, clock: res.clock },
            statusToast: res.reason ?? 'Transfer kesadaran gagal.',
          };
        }
        const skills = CompanionMatrixEngine.advancePlayerSkill(
          prev.livingMythos!.playerSkills,
          'ASTRAL_NAVIGATION' as PlayerSkillId,
          1.2
        );
        return {
          ...prev,
          livingMythos: {
            ...prev.livingMythos!,
            clock: res.clock,
            playerSkills: skills,
          },
          statusToast: `Kesadaran berpindah ke ${target === 'EARTH' ? 'Bumi' : target === 'NEUTRAL_ZONE' ? 'Zona Netral' : 'Everworld'}.`,
        };
      });
    },
    [setToastDuration, updateState]
  );

  const performEarthNaturalSleep = useCallback(() => {
    resetTimeAccumulators();
    worldMutationEpochRef.current += 1;
    updateState((raw) => {
      const res = LivingMythosOrchestrator.advanceWorldTime(raw, {
        gameHours: 24,
        locationOverride: 'EARTH',
        driftDelta: ASTRAL_DRIFT_DELTAS.EARTH_NATURAL_SLEEP,
        bypassPause: true,
        ignoreFreeze: true,
      });
      const nextClock = res.state.livingMythos!.clock;
      setToastDuration(4);
      return {
        ...res.state,
        statusToast: `Tidur alami di Bumi (8j Bumi = 24j Everworld, -5 AstralDrift -> ${nextClock.astralDrift}).`,
      };
    });
  }, [resetTimeAccumulators, setToastDuration, updateState]);

  const performNeutralZonePurification = useCallback(() => {
    updateState((raw) => {
      const prev = LivingMythosOrchestrator.ensureLivingMythosState(raw);
      const res = MasterWorldClock.performNeutralZonePurification(
        prev.livingMythos!.clock,
        prev.time.day
      );
      setToastDuration(4);
      if (!res.ok) {
        return { ...prev, statusToast: res.reason ?? 'Pemurnian sedang cooldown.' };
      }
      return {
        ...prev,
        livingMythos: {
          ...prev.livingMythos!,
          clock: res.clock,
        },
        statusToast: `Pemurnian Zona Netral berhasil (-10 AstralDrift -> ${res.clock.astralDrift}).`,
      };
    });
  }, [setToastDuration, updateState]);

  const advanceTaraRecoveryStep = useCallback(
    (stepId: 'SHARED_MEMORIES' | 'PURIFY_ECHO' | 'PROMISE_ANCHOR') => {
      updateState((raw) => {
        const prev = LivingMythosOrchestrator.ensureLivingMythosState(raw);
        const res = CompanionMatrixEngine.advanceTaraRecoveryStep({
          tara: prev.livingMythos!.companions.TARA,
          stepId,
          currentDay: prev.time.day,
        });
        setToastDuration(4.5);
        if (!res.applied) {
          return { ...prev, statusToast: 'Tahap Resonansi Kenangan Tara tersebut sudah diselesaikan.' };
        }
        return {
          ...prev,
          livingMythos: {
            ...prev.livingMythos!,
            companions: {
              ...prev.livingMythos!.companions,
              TARA: res.tara,
            },
          },
          statusToast: `Resonansi Kenangan dengan Tara (Trust ${res.tara.trust}/100)!`,
        };
      });
    },
    [setToastDuration, updateState]
  );

  const setPlayerEndgameChoice = useCallback(
    (choice: PlayerEndgameChoice) => {
      updateState((raw) => {
        const prev = LivingMythosOrchestrator.ensureLivingMythosState(raw);
        setToastDuration(4.5);
        return {
          ...prev,
          livingMythos: {
            ...prev.livingMythos!,
            narrative: {
              ...prev.livingMythos!.narrative,
              playerChoice: choice,
              altarTitikNolIntegrity:
                choice === 'HANCURKAN_ALTAR'
                  ? 0
                  : prev.livingMythos!.narrative.altarTitikNolIntegrity,
            },
          },
          statusToast: `Keputusan Altar Titik Nol ditetapkan: ${choice}.`,
        };
      });
    },
    [setToastDuration, updateState]
  );

  const startRitualTara = useCallback(() => {
    updateState((raw) => {
      const prev = LivingMythosOrchestrator.ensureLivingMythosState(raw);
      setToastDuration(4.5);
      return {
        ...prev,
        livingMythos: {
          ...prev.livingMythos!,
          narrative: {
            ...prev.livingMythos!.narrative,
            act: 5,
            ritualActive: !prev.livingMythos!.narrative.ritualCancelledByTrust,
          },
        },
        statusToast: 'Ritual Tara di Altar Titik Nol dimulai — batas kritis 60 menit Everworld!',
      };
    });
  }, [setToastDuration, updateState]);

  const value: EverworldContextValue = {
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
    interactWithWildlife,
    gatherSelectedNode,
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
    triggerEmergencyWakeUp,
    initiateConsciousnessTransfer,
    performEarthNaturalSleep,
    performNeutralZonePurification,
    advanceTaraRecoveryStep,
    setPlayerEndgameChoice,
    startRitualTara,
  };

  return <EverworldContext.Provider value={value}>{children}</EverworldContext.Provider>;
};

export function useEverworld(): EverworldContextValue {
  const ctx = useContext(EverworldContext);
  if (!ctx) throw new Error('useEverworld must be used within EverworldProvider');
  return ctx;
}
