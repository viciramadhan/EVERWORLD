import * as THREE from 'three';
import {
  NatureAssetId,
  TROPICAL_RUIN_LANDMARKS,
  VILLAGE_ENVIRONMENT_PROPS,
  selectTreeAssetForBiome,
} from '../assets/assetManifests';
import { SeededRandom, hashString } from '../engine/prng';
import { TerrainBiome, TerrainEngine } from '../engine/terrainEngine';
import {
  EnvironmentPreset,
  GRAPHICS_QUALITY_META,
  GameFlowStage,
  GraphicsQualityPreset,
  HeroAttireStyle,
  HeroBodyBuild,
  HeroFacePreset,
  HeroGender,
  HeroHairStyle,
  WildlifeKind,
  WorldEvolutionEra,
} from '../model/blueprintModels';
import {
  BUILDING_TYPE_META,
  Building,
  BuildingType,
  EverworldUiState,
  NpcAccessory,
  NpcAiAction,
  NpcEmotion,
  OCCUPATION_INFO,
  Occupation,
  PlayerAnimState,
  ResourceNode,
  RoadSegment,
  SettlementRegion,
  WeatherType,
  WorldSelection,
  computeDaylightFactor,
  getBuildingDepth,
  getBuildingWidth,
  isWorldNight,
} from '../model/worldModels';
import {
  PlantEntity,
  PlantLifecycleStage,
  PlantSpeciesId,
} from '../model/lifeModels';
import { AnimalAnimationController } from './animalAnimationController';
import {
  mapNpcStateToCharacterAnim,
  mapPlayerAnimStateToCharacterAnim,
} from './characterAnimationController';
import {
  createOrganicBioBushGeometry,
  createOrganicBioConiferCanopyGeometry,
  createOrganicBioDeadSnagGeometry,
  createOrganicBioDeciduousCanopyGeometry,
  createOrganicBioHerbGeometry,
  createOrganicBioSproutGeometry,
  createOrganicBioTrunkGeometry,
  createOrganicBioWheatGeometry,
  createOrganicFallbackGrassGeometry,
} from './organicTreeBuilder';
import {
  WaterShaderUniforms,
  buildWaterSurfaceGeometry,
  createRealisticWaterMaterial,
  getBiomeRockInstanceTint,
  getStoneDetailTextures,
} from './environmentDetailBuilder';
import {
  GlbCharacterInstance,
  characterAssetManager,
  selectCharacterVariantForHero,
  selectCharacterVariantForNpc,
} from './characterAssetManager';
import { NatureVariantPrototype, glbAssetManager } from './glbAssetManager';
import { HumanoidRig, createHumanoidRig, updateHumanoidRig } from './humanoidBuilder';
import { SafeRendererBundle, computeEffectivePixelRatio, createSafeWebGLBundle } from './webglUtils';
import {
  buildBuildingGroup,
  buildLandmarksGroup,
  buildResourceNodeGroup,
  buildRoadOrBridgeGroup,
  buildTerrainGeometry,
  buildWildlifeGroup,
  canBuildNodeWithGlb,
  getTerrainDetailTextures,
  getWaterNormalTexture,
  updateConstructionGroup,
} from './worldBuilders';

import {
  clampInteriorCameraPosition,
  getBuildingDoorWorldSpot,
  getIndoorNpcTransform,
  getInteriorArchetype,
  isEnterableBuilding,
} from '../engine/buildingInteriorSystem';
import { InteriorSceneBundle, buildInteriorSceneBundle } from './interiorSceneBuilder';

export type MarkerKind = 'VILLAGE' | 'NPC' | 'BUILDING_ALERT' | 'CONSTRUCTION' | 'DOOR';

export interface ProjectedMarker {
  id: string;
  label: string;
  sx: number;
  sy: number;
  kind: MarkerKind;
  priority?: number;
  emotion?: NpcEmotion;
  aiAction?: NpcAiAction | null;
  speechBubble?: string | null;
}

export interface NpcMarkerCandidate {
  id: string;
  label: string;
  sx: number;
  sy: number;
  dist: number;
  isSelected: boolean;
  emotion?: NpcEmotion;
  aiAction?: NpcAiAction | null;
  speechBubble?: string | null;
}

/**
 * Prioritizes, caps, and suppresses overlapping 2D screen-space NPC nameplates so crowded
 * village plazas remain crisp and readable on both PC and mobile viewports.
 */
export function filterAndDeclutterNpcMarkers(
  candidates: NpcMarkerCandidate[],
  viewportW: number,
  viewportH: number,
  maxVisible = 5,
  maxDist = 18
): ProjectedMarker[] {
  const cx = viewportW * 0.5;
  const cy = viewportH * 0.5;
  const maxCenterDist = Math.max(1, Math.hypot(cx, cy));

  const scored = candidates
    .filter((c) => c.isSelected || Boolean(c.speechBubble) || c.dist <= maxDist)
    .map((c) => {
      const centerDist = Math.hypot(c.sx - cx, c.sy - cy);
      const centerFocus = Math.max(0, 1 - centerDist / maxCenterDist);
      const score =
        (c.isSelected ? 1000 : 0) +
        (c.speechBubble ? 750 : 0) +
        (c.dist <= 4.5 ? 420 : 0) +
        centerFocus * 180 +
        Math.max(0, maxDist - c.dist) * 14;
      return { ...c, score };
    })
    .sort((a, b) => b.score - a.score);

  const accepted: ProjectedMarker[] = [];
  const minDx = viewportW < 640 ? 112 : 132;
  const minDy = 26;

  for (const item of scored) {
    const forceShow = item.isSelected || Boolean(item.speechBubble);
    if (accepted.length >= maxVisible && !forceShow) break;
    const overlaps = accepted.some(
      (other) => Math.abs(other.sx - item.sx) < minDx && Math.abs(other.sy - item.sy) < minDy
    );
    if (overlaps && !forceShow) continue;
    accepted.push({
      id: item.id,
      label: item.label,
      sx: item.sx,
      sy: item.sy,
      kind: 'NPC',
      priority: Math.round(item.score),
      emotion: item.emotion,
      aiAction: item.aiAction,
      speechBubble: item.speechBubble ?? null,
    });
  }
  return accepted;
}

export interface WorldFrameCallbacks {
  onMarkers: (markers: ProjectedMarker[], viewportW: number, viewportH: number) => void;
  onTelemetry: (fps: number, visibleBuildings: number) => void;
  onContextLostChange?: (lost: boolean) => void;
}

const DEFAULT_CAMERA_YAW = 1.15;
const DEFAULT_CAMERA_PITCH = 0.4;
const DEFAULT_CAMERA_DIST = 13.5;
const MAX_CULL_DISTANCE = 80;

export const VEG_CHUNK_SIZE = 24;
export const FALLBACK_GRASS_CHUNK_SIZE = 16;
export const CULL_DISTANCE_HYSTERESIS = 10;
export const CULL_CACHE_EVICT_BUFFER = 18;
export const FRUSTUM_HYSTERESIS_ENTER_PAD = 1.0;
export const FRUSTUM_HYSTERESIS_EXIT_PAD = 3.2;

export interface ChunkPlacementItem {
  kind: 'GRASS' | 'FLOWER_A' | 'FLOWER_B' | 'BUSH' | 'ROCK' | 'TREE';
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  scaleYMult?: number;
  scaleZMult?: number;
  tiltX?: number;
  tiltZ?: number;
  tintHex?: number;
  castShadow?: boolean;
  assetId?: NatureAssetId;
  variantIndex?: number;
  treeAssetId?: NatureAssetId;
  treeVariantIndex?: number;
}

export const BIO_PLANT_CHUNK_SIZE = 24;

export interface FallbackGrassBlade {
  x: number;
  y: number;
  z: number;
  s: number;
  phase: number;
}

export type BioPlantVisualForm =
  | 'SEED'
  | 'SPROUT'
  | 'WHEAT'
  | 'HERB'
  | 'BUSH'
  | 'TREE_CONIFER'
  | 'TREE_DECIDUOUS'
  | 'DEAD_WOOD'
  | 'HUMUS';

export interface PlantVisualSpec {
  plantId: string;
  speciesId: PlantSpeciesId;
  stage: PlantLifecycleStage;
  form: BioPlantVisualForm;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  primaryColorHex: number;
  accentColorHex: number | null;
  accentScale: number;
  opacity: number;
  isDeadOrDecomposing: boolean;
}

export function shouldRenderBioPlantInChunk(
  pl: PlantEntity,
  linkedNodeRemaining?: number
): boolean {
  if (pl.stage === PlantLifecycleStage.DECOMPOSING && pl.decomposedProgress >= 0.55) {
    return false;
  }
  if (pl.linkedNodeId !== null) {
    if (linkedNodeRemaining !== undefined && linkedNodeRemaining > 0) {
      return false;
    }
    return (
      pl.stage === PlantLifecycleStage.SEED ||
      pl.stage === PlantLifecycleStage.GERMINATING ||
      pl.stage === PlantLifecycleStage.DEAD ||
      pl.stage === PlantLifecycleStage.DECOMPOSING
    );
  }
  return true;
}

export function computePlantVisualSpec(
  pl: PlantEntity,
  terrainHeight?: number
): PlantVisualSpec | null {
  if (pl.stage === PlantLifecycleStage.DECOMPOSING && pl.decomposedProgress >= 0.55) {
    return null;
  }

  const seed = Math.abs(hashString(pl.id));
  const yaw = ((seed % 360) * Math.PI) / 180;
  const y = terrainHeight ?? TerrainEngine.getHeight(pl.x, pl.z);
  const baseScale = Math.max(0.28, pl.scale || 1);
  const isTree =
    pl.speciesId === PlantSpeciesId.TREE_OAK ||
    pl.speciesId === PlantSpeciesId.TREE_PINE ||
    pl.speciesId === PlantSpeciesId.TREE_BIRCH ||
    pl.speciesId === PlantSpeciesId.TREE_PALM;
  const isCrop = pl.speciesId === PlantSpeciesId.CROP_WHEAT;
  const isBush = pl.speciesId === PlantSpeciesId.BUSH_BERRY;

  if (pl.stage === PlantLifecycleStage.DECOMPOSING) {
    const fade = Math.max(0.08, 1 - Math.min(1, pl.decomposedProgress / 0.55));
    const spread = (isTree ? 1.45 : isBush ? 0.9 : 0.65) * baseScale * (0.45 + 0.55 * fade);
    return {
      plantId: pl.id,
      speciesId: pl.speciesId,
      stage: pl.stage,
      form: 'HUMUS',
      x: pl.x,
      y: y - 0.02,
      z: pl.z,
      yaw,
      scaleX: spread,
      scaleY: (isTree ? 0.42 : 0.28) * fade,
      scaleZ: spread,
      primaryColorHex: 0x3b2d22,
      accentColorHex: null,
      accentScale: 0,
      opacity: Math.max(0.15, Math.min(0.88, 0.2 + fade * 0.68)),
      isDeadOrDecomposing: true,
    };
  }

  if (pl.stage === PlantLifecycleStage.DEAD || pl.health <= 0) {
    const hScale = (isTree ? 3.2 : isBush ? 0.72 : 0.48) * baseScale;
    const wScale = (isTree ? 0.78 : isBush ? 0.55 : 0.34) * baseScale;
    return {
      plantId: pl.id,
      speciesId: pl.speciesId,
      stage: PlantLifecycleStage.DEAD,
      form: 'DEAD_WOOD',
      x: pl.x,
      y: y - 0.02,
      z: pl.z,
      yaw,
      scaleX: wScale,
      scaleY: hScale,
      scaleZ: wScale,
      primaryColorHex: 0x5c4b3b,
      accentColorHex: null,
      accentScale: 0,
      opacity: 1,
      isDeadOrDecomposing: true,
    };
  }

  if (pl.stage === PlantLifecycleStage.SEED) {
    return {
      plantId: pl.id,
      speciesId: pl.speciesId,
      stage: pl.stage,
      form: 'SEED',
      x: pl.x,
      y: y + 0.02,
      z: pl.z,
      yaw,
      scaleX: 0.24,
      scaleY: 0.16,
      scaleZ: 0.24,
      primaryColorHex: isCrop ? 0xb59142 : 0x6e4e2e,
      accentColorHex: null,
      accentScale: 0,
      opacity: 1,
      isDeadOrDecomposing: false,
    };
  }

  if (pl.stage === PlantLifecycleStage.GERMINATING) {
    return {
      plantId: pl.id,
      speciesId: pl.speciesId,
      stage: pl.stage,
      form: 'SPROUT',
      x: pl.x,
      y,
      z: pl.z,
      yaw,
      scaleX: 0.28,
      scaleY: 0.38,
      scaleZ: 0.28,
      primaryColorHex: 0x76cc49,
      accentColorHex: null,
      accentScale: 0,
      opacity: 1,
      isDeadOrDecomposing: false,
    };
  }

  const stageSizeFactor =
    pl.stage === PlantLifecycleStage.SEEDLING
      ? 0.42
      : pl.stage === PlantLifecycleStage.YOUNG
        ? 0.68
        : pl.stage === PlantLifecycleStage.WILTING
          ? 0.74
          : pl.stage === PlantLifecycleStage.AGING
            ? 0.92
            : 1.0;

  let form: BioPlantVisualForm = 'HERB';
  let baseW = 0.55;
  let baseH = 0.65;
  let healthyHex = 0x3b9c46;
  if (isTree) {
    const conifer = pl.speciesId === PlantSpeciesId.TREE_PINE;
    form = conifer ? 'TREE_CONIFER' : 'TREE_DECIDUOUS';
    baseW = conifer ? 1.55 : 1.75;
    baseH = conifer ? 3.8 : 3.4;
    healthyHex =
      pl.speciesId === PlantSpeciesId.TREE_PINE
        ? 0x286333
        : pl.speciesId === PlantSpeciesId.TREE_BIRCH
          ? 0x529c46
          : pl.speciesId === PlantSpeciesId.TREE_PALM
            ? 0x4ca340
            : 0x347d38;
  } else if (isCrop) {
    form = 'WHEAT';
    baseW = 0.46;
    baseH = 0.95;
    healthyHex = 0x5e9c38;
  } else if (isBush) {
    form = 'BUSH';
    baseW = 0.88;
    baseH = 0.76;
    healthyHex = 0x338239;
  }

  let primaryColorHex = healthyHex;
  let accentColorHex: number | null = null;
  let accentScale = 0;

  switch (pl.stage) {
    case PlantLifecycleStage.SEEDLING:
      primaryColorHex = isCrop ? 0x6ec44f : 0x56b848;
      break;
    case PlantLifecycleStage.YOUNG:
      primaryColorHex = isCrop ? 0x60ab3d : healthyHex;
      break;
    case PlantLifecycleStage.MATURE:
      primaryColorHex = healthyHex;
      break;
    case PlantLifecycleStage.FLOWERING:
      primaryColorHex = isCrop ? 0x8db342 : healthyHex;
      accentColorHex = isCrop ? 0xe8d974 : isTree ? 0xfce1ef : 0xffd966;
      accentScale = (isTree ? 0.42 : 0.24) * baseScale;
      break;
    case PlantLifecycleStage.FRUITING:
      primaryColorHex = isCrop ? 0xd9a838 : healthyHex;
      accentColorHex = isCrop ? 0xf2c144 : isTree ? 0xd9483b : 0xc92a42;
      accentScale = (isTree ? 0.44 : 0.26) * baseScale;
      break;
    case PlantLifecycleStage.AGING:
      primaryColorHex = isCrop ? 0xb58d3a : 0x998e3b;
      break;
    case PlantLifecycleStage.WILTING:
      primaryColorHex = 0x8f6b32;
      break;
  }

  const droopX = pl.stage === PlantLifecycleStage.WILTING ? 0.88 : 1.0;
  return {
    plantId: pl.id,
    speciesId: pl.speciesId,
    stage: pl.stage,
    form,
    x: pl.x,
    y: y - 0.02,
    z: pl.z,
    yaw,
    scaleX: baseW * baseScale * stageSizeFactor * droopX,
    scaleY: baseH * baseScale * stageSizeFactor,
    scaleZ: baseW * baseScale * stageSizeFactor * droopX,
    primaryColorHex,
    accentColorHex,
    accentScale,
    opacity: 1,
    isDeadOrDecomposing: false,
  };
}

export function computeVisibleChunkRange(
  playerX: number,
  playerZ: number,
  chunkSize: number,
  loadRadiusMeters: number
): {
  pcx: number;
  pcz: number;
  loadChunkRadius: number;
  unloadChunkRadius: number;
} {
  const pcx = Math.floor(playerX / chunkSize);
  const pcz = Math.floor(playerZ / chunkSize);
  const loadChunkRadius = Math.max(1, Math.ceil(loadRadiusMeters / chunkSize));
  const unloadChunkRadius = loadChunkRadius + 1;
  return { pcx, pcz, loadChunkRadius, unloadChunkRadius };
}

export function computeDistanceHysteresis(
  wasInRange: boolean,
  distance: number,
  enterMaxDist: number,
  exitMaxDist: number = enterMaxDist + CULL_DISTANCE_HYSTERESIS
): boolean {
  return wasInRange ? distance <= exitMaxDist : distance <= enterMaxDist;
}

export function computeObjectBoundingSphere(
  obj: THREE.Object3D,
  originX: number,
  originY: number,
  originZ: number,
  minRadius: number
): { centerOffsetY: number; radius: number } {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (box.isEmpty()) {
    return { centerOffsetY: 1.8, radius: minRadius };
  }
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const centerOffsetY = Number.isFinite(center.y) ? center.y - originY : 1.8;
  // Measure bounding radius around (originX, center.y, originZ) for world-aligned culling
  const dx = Math.max(Math.abs(box.min.x - originX), Math.abs(box.max.x - originX));
  const dz = Math.max(Math.abs(box.min.z - originZ), Math.abs(box.max.z - originZ));
  const dy = size.y * 0.5;
  const radius = Math.max(minRadius, Math.hypot(dx, dy, dz) + 0.45);
  return { centerOffsetY, radius };
}

function computeBiomeFoliageTint(
  biome: TerrainBiome,
  kind: ChunkPlacementItem['kind'],
  roll: number,
  y: number = 2,
  x: number = 0,
  z: number = 0
): number {
  if (kind === 'ROCK') {
    return getBiomeRockInstanceTint(biome, roll, x, z);
  }
  const v = 0.87 + roll * 0.22;
  let rMult = 1.0;
  let gMult = 1.0;
  let bMult = 0.96;

  // Cool frost-kissed alpine evergreen tone in Frostpeak & high snowline elevations
  const inSnowZone =
    (biome === TerrainBiome.MOUNTAIN && y > 6.4) ||
    (Math.hypot(x - 116, z + 92) < 42 && y > 4.8);

  if (inSnowZone && kind === 'TREE') {
    rMult = 0.92;
    gMult = 0.99;
    bMult = 1.05;
  } else if (biome === TerrainBiome.FOREST) {
    rMult = 0.85;
    gMult = 1.03;
    bMult = 0.86;
  } else if (biome === TerrainBiome.MOUNTAIN) {
    rMult = 0.84;
    gMult = 0.94;
    bMult = 0.91;
  } else if (biome === TerrainBiome.HIGHLAND) {
    rMult = 0.96;
    gMult = 0.98;
    bMult = 0.85;
  } else if (biome === TerrainBiome.BEACH) {
    rMult = 1.04;
    gMult = 1.02;
    bMult = 0.88;
  } else {
    // VALLEY: sunlit warm meadow variation
    rMult = 1.01;
    gMult = 1.02;
    bMult = 0.9;
  }
  const r = Math.min(255, Math.round(255 * v * rMult));
  const g = Math.min(255, Math.round(255 * v * gMult));
  const b = Math.min(255, Math.round(255 * v * bMult));
  return (r << 16) | (g << 8) | b;
}

function sampleVegetationGroveDensity(x: number, z: number): number {
  const n1 = Math.sin(x * 0.042 + z * 0.031) * Math.cos(x * 0.024 - z * 0.047);
  const n2 = Math.sin(x * 0.095 - z * 0.078 + 1.4) * 0.45;
  const n3 = Math.cos((x + z) * 0.019 + 0.6) * 0.35;
  return Math.max(0, Math.min(1, 0.52 + (n1 * 0.5 + n2 * 0.3 + n3 * 0.2) * 0.55));
}

function isNearMajorLandmark(x: number, z: number): boolean {
  if (Math.hypot(x - TerrainEngine.ARCH_X, z - TerrainEngine.ARCH_Z) < 6.8) return true;
  if (Math.hypot(x - TerrainEngine.WATERFALL_X, z - TerrainEngine.WATERFALL_Z) < 7.2) return true;
  if (
    Math.hypot(x - TerrainEngine.VERIDIA_WATERFALL_X, z - TerrainEngine.VERIDIA_WATERFALL_Z) < 8.5
  ) {
    return true;
  }
  if (Math.hypot(x - TerrainEngine.FROSTPEAK_ARCH_X, z - TerrainEngine.FROSTPEAK_ARCH_Z) < 7.8) {
    return true;
  }
  if (
    Math.hypot(x - TerrainEngine.CORALBAY_LIGHTHOUSE_X, z - TerrainEngine.CORALBAY_LIGHTHOUSE_Z) <
    6.5
  ) {
    return true;
  }
  if (
    Math.hypot(x - TerrainEngine.NORDWATCH_CITADEL_X, z - TerrainEngine.NORDWATCH_CITADEL_Z) < 9.0
  ) {
    return true;
  }
  if (
    Math.hypot(x - TerrainEngine.WESTPORT_HARBOR_X, z - TerrainEngine.WESTPORT_HARBOR_Z) < 8.5
  ) {
    return true;
  }
  if (
    Math.hypot(x - TerrainEngine.DAWNHAVEN_PLAZA_X, z - TerrainEngine.DAWNHAVEN_PLAZA_Z) < 8.5
  ) {
    return true;
  }
  if (
    Math.hypot(x - TerrainEngine.EMBERHOLD_FORGE_X, z - TerrainEngine.EMBERHOLD_FORGE_Z) < 9.0
  ) {
    return true;
  }
  return false;
}

export function generateChunkVegetationPlacements(
  cx: number,
  cz: number,
  chunkSize: number,
  grassClusters: number,
  roads: RoadSegment[],
  buildings: Building[],
  regions: SettlementRegion[],
  environmentPreset?: EnvironmentPreset,
  resourceNodes: ReadonlyArray<ResourceNode> = []
): ChunkPlacementItem[] {
  const minX = cx * chunkSize;
  const minZ = cz * chunkSize;
  const rng = new SeededRandom((hashString(`glbveg_${cx}_${cz}`) + 1337) >>> 0);
  const items: ChunkPlacementItem[] = [];

  const groundSlots = Math.max(10, Math.round(grassClusters * 0.92));
  for (let i = 0; i < groundSlots; i++) {
    // Always advance PRNG identically regardless of road/building exclusions so positions stay deterministic
    const gx = minX + rng.nextFloat() * chunkSize;
    const gz = minZ + rng.nextFloat() * chunkSize;
    const yaw = rng.nextFloat() * Math.PI * 2;
    const rRoll = rng.nextFloat();
    const sRoll = rng.nextFloat();
    const vRoll = rng.nextFloat();
    const tiltRoll = rng.nextFloat();

    const gy = TerrainEngine.getHeight(gx, gz);
    const isNearShoreBand =
      gy >= TerrainEngine.WATER_LEVEL + 0.14 && gy < TerrainEngine.WATER_LEVEL + 0.45;
    if (gy < TerrainEngine.WATER_LEVEL + 0.14) continue;
    if (
      TerrainEngine.isOnRoad(gx, gz, roads, 0.9) ||
      TerrainEngine.getRoadProximity(gx, gz, roads) < 1.35
    ) {
      continue;
    }
    const nearbyChunkBlds = TerrainEngine.queryNearbyBuildings(gx, gz, 8.5, buildings);
    if (
      nearbyChunkBlds.some(
        (b) =>
          Math.abs(gx - b.x) < getBuildingWidth(b) * 0.65 + 1.4 &&
          Math.abs(gz - b.z) < getBuildingDepth(b) * 0.65 + 1.4
      )
    ) {
      continue;
    }
    if (
      resourceNodes.length > 0 &&
      resourceNodes.some((n) => Math.hypot(gx - n.x, gz - n.z) < 1.8)
    ) {
      continue;
    }

    const biome = TerrainEngine.getBiome(gx, gz);
    const slope = TerrainEngine.getSlope(gx, gz);
    if (slope > 0.95) continue;
    const slopeSink = Math.min(0.16, slope * 0.19);
    const groveDensity = sampleVegetationGroveDensity(gx, gz);
    const inVeridiaJungle = Math.hypot(gx + 102, gz + 88) < 44;
    const nearRuin = TROPICAL_RUIN_LANDMARKS.some(
      (ruin) => Math.hypot(gx - ruin.x, gz - ruin.z) < 3.6
    );
    const tiltX = (tiltRoll - 0.5) * 0.09;
    const tiltZ = (vRoll - 0.5) * 0.09;

    // Natural waterside pebbles/rocks & river-edge ferns right along damp shorelines (zero trees or dry meadow grass)
    if (isNearShoreBand) {
      if (i % 4 === 0 && rRoll < 0.65) {
        const rockVar = Math.floor(vRoll * 5) % 5;
        items.push({
          kind: 'ROCK',
          x: gx,
          y: gy - 0.08 - slopeSink,
          z: gz,
          yaw,
          scale: 0.44 + sRoll * 0.46,
          scaleYMult: 0.68 + rRoll * 0.28,
          scaleZMult: 0.8 + tiltRoll * 0.38,
          tiltX: tiltX * 1.4,
          tiltZ: tiltZ * 1.4,
          tintHex: computeBiomeFoliageTint(biome, 'ROCK', sRoll, gy, gx, gz),
          castShadow: false,
          assetId: 'rocks',
          variantIndex: rockVar,
        });
      } else if (i % 5 === 0 && rRoll >= 0.55) {
        items.push({
          kind: 'GRASS',
          x: gx,
          y: gy - 0.03 - slopeSink * 0.5,
          z: gz,
          yaw,
          scale: 0.68 + sRoll * 0.36,
          scaleYMult: 0.84 + tiltRoll * 0.24,
          tiltX,
          tiltZ,
          tintHex: computeBiomeFoliageTint(biome, 'GRASS', vRoll, gy, gx, gz),
          castShadow: false,
          assetId: 'fern_cluster',
          variantIndex: 0,
        });
      }
      continue;
    }

    // Sparse alpine zone above snowline: scatter mostly rocks
    if (biome === TerrainBiome.MOUNTAIN && gy > 10.2 && i % 6 !== 0) {
      continue;
    }

    if (
      (i % 8 === 0 && (biome === TerrainBiome.MOUNTAIN || biome === TerrainBiome.HIGHLAND)) ||
      (i % 13 === 0 &&
        (biome === TerrainBiome.BEACH || biome === TerrainBiome.FOREST) &&
        gy < TerrainEngine.WATER_LEVEL + 1.45) ||
      (i % 19 === 0 && biome === TerrainBiome.FOREST && slope > 0.24)
    ) {
      const rockVar = Math.floor(vRoll * 5) % 5;
      items.push({
        kind: 'ROCK',
        x: gx,
        y: gy - 0.07 - slopeSink,
        z: gz,
        yaw,
        scale: 0.62 + sRoll * 0.66,
        scaleYMult: 0.78 + rRoll * 0.36,
        scaleZMult: 0.78 + tiltRoll * 0.42,
        tiltX: tiltX * 1.5,
        tiltZ: tiltZ * 1.5,
        tintHex: computeBiomeFoliageTint(biome, 'ROCK', sRoll, gy, gx, gz),
        castShadow: true,
        assetId: 'rocks',
        variantIndex: rockVar,
      });
    } else if (i % 7 === 0 && biome !== TerrainBiome.MOUNTAIN) {
      let bushAssetId: NatureAssetId = 'bushes';
      let bushVariant = Math.floor(vRoll * 3) % 3;
      let bushScale = 0.72 + sRoll * 0.38;
      if (!nearRuin && (biome === TerrainBiome.FOREST || inVeridiaJungle) && i % 21 === 0) {
        bushAssetId = 'fallen_log';
        bushVariant = 0;
        bushScale = 0.8 + sRoll * 0.28;
      } else if (
        !nearRuin &&
        (biome === TerrainBiome.FOREST || biome === TerrainBiome.HIGHLAND || inVeridiaJungle) &&
        i % 14 === 0
      ) {
        bushAssetId = 'moss_draped_branch';
        bushVariant = 0;
        bushScale = 0.82 + sRoll * 0.28;
      } else if (
        (biome === TerrainBiome.FOREST || biome === TerrainBiome.BEACH || inVeridiaJungle) &&
        (rRoll < (inVeridiaJungle ? 0.76 : 0.55) || groveDensity > 0.66)
      ) {
        bushAssetId = 'undergrowth_patch';
        bushVariant = 0;
        bushScale = 0.82 + sRoll * 0.38;
      }
      items.push({
        kind: 'BUSH',
        x: gx,
        y: gy - 0.03 - slopeSink,
        z: gz,
        yaw,
        scale: bushScale,
        scaleYMult: 0.9 + rRoll * 0.22,
        tiltX,
        tiltZ,
        tintHex: computeBiomeFoliageTint(biome, 'BUSH', vRoll),
        castShadow: false,
        assetId: bushAssetId,
        variantIndex: bushVariant,
      });
    } else if (i % 5 === 0 && (biome === TerrainBiome.VALLEY || biome === TerrainBiome.FOREST)) {
      // Sunlit open glades get slightly more meadow flowers; deep shaded groves keep sparse blooms
      if (biome === TerrainBiome.FOREST && groveDensity > 0.78 && rRoll > 0.55) {
        continue;
      }
      const useBushFlower = i % 15 === 0;
      const isKindA = rRoll < 0.5;
      const flowerAsset: NatureAssetId = useBushFlower ? 'flower_bushes' : 'flowers';
      const flowerVar = useBushFlower
        ? Math.floor(vRoll * 3) % 3
        : isKindA
          ? Math.floor(vRoll * 4) % 4
          : 4 + (Math.floor(vRoll * 3) % 3);
      items.push({
        kind: isKindA ? 'FLOWER_A' : 'FLOWER_B',
        x: gx,
        y: gy - 0.01 - slopeSink * 0.6,
        z: gz,
        yaw,
        scale: (useBushFlower ? 0.76 : 0.82) + sRoll * 0.36,
        scaleYMult: 0.9 + tiltRoll * 0.2,
        tintHex: computeBiomeFoliageTint(biome, 'FLOWER_A', vRoll),
        castShadow: false,
        assetId: flowerAsset,
        variantIndex: flowerVar,
      });
    } else if (biome !== TerrainBiome.MOUNTAIN) {
      let grassAssetId: NatureAssetId = 'grass';
      let grassVariant = vRoll < 0.45 ? 0 : 1;
      let grassScale = 0.84 + sRoll * 0.54;
      if (biome === TerrainBiome.FOREST || inVeridiaJungle) {
        const fernCutoff =
          inVeridiaJungle || environmentPreset === EnvironmentPreset.RIVER_ARCHIPELAGO
            ? 0.68
            : groveDensity > 0.6
              ? 0.54
              : 0.42;
        if (rRoll < fernCutoff) {
          grassAssetId = 'fern_cluster';
          grassVariant = 0;
          grassScale = 0.8 + sRoll * 0.46;
        } else if (rRoll < fernCutoff + 0.18) {
          grassAssetId = 'wild_clover';
          grassVariant = 0;
          grassScale = 0.82 + sRoll * 0.44;
        } else if (rRoll < fernCutoff + 0.34) {
          grassAssetId = 'undergrowth_patch';
          grassVariant = 0;
          grassScale = 0.74 + sRoll * 0.38;
        }
      } else if (biome === TerrainBiome.VALLEY && rRoll < 0.24) {
        grassAssetId = 'wild_clover';
        grassVariant = 0;
        grassScale = 0.78 + sRoll * 0.4;
      } else if (biome === TerrainBiome.BEACH && rRoll < 0.55) {
        grassAssetId = 'fern_cluster';
        grassVariant = 0;
        grassScale = 0.75 + sRoll * 0.38;
      } else if (biome === TerrainBiome.HIGHLAND) {
        grassVariant = 1;
        grassScale = 0.72 + sRoll * 0.42;
      }
      items.push({
        kind: 'GRASS',
        x: gx,
        y: gy - 0.025 - slopeSink * 0.5,
        z: gz,
        yaw,
        scale: grassScale,
        scaleYMult: 0.86 + tiltRoll * 0.28,
        tiltX,
        tiltZ,
        tintHex: computeBiomeFoliageTint(biome, 'GRASS', vRoll),
        castShadow: false,
        assetId: grassAssetId,
        variantIndex: grassVariant,
      });
    }
  }

  const treeSlots = Math.max(3, Math.round(grassClusters / 12));
  for (let t = 0; t < treeSlots; t++) {
    // Always advance PRNG identically regardless of exclusions
    const tx = minX + rng.nextFloat() * chunkSize;
    const tz = minZ + rng.nextFloat() * chunkSize;
    const yaw = rng.nextFloat() * Math.PI * 2;
    const rawScale = 0.82 + rng.nextFloat() * 0.48;
    const yMult = 0.92 + rng.nextFloat() * 0.2;
    const tiltRoll = rng.nextFloat();
    const tintRoll = rng.nextFloat();

    const ty = TerrainEngine.getHeight(tx, tz);
    if (ty < TerrainEngine.WATER_LEVEL + 0.75) continue;
    if (
      TerrainEngine.isOnRoad(tx, tz, roads, 2.1) ||
      TerrainEngine.getRoadProximity(tx, tz, roads) < 2.4
    ) {
      continue;
    }
    if (
      TerrainEngine.queryNearbyBuildings(tx, tz, 8.5, buildings).some(
        (b) => Math.hypot(tx - b.x, tz - b.z) < 7.5
      )
    ) {
      continue;
    }
    if (regions.some((r) => Math.hypot(tx - r.centerX, tz - r.centerZ) < 12)) continue;
    if (
      resourceNodes.length > 0 &&
      resourceNodes.some((n) => Math.hypot(tx - n.x, tz - n.z) < 3.6)
    ) {
      continue;
    }
    if (TROPICAL_RUIN_LANDMARKS.some((ruin) => Math.hypot(tx - ruin.x, tz - ruin.z) < 5.5)) {
      continue;
    }
    if (isNearMajorLandmark(tx, tz)) continue;

    const biome = TerrainEngine.getBiome(tx, tz);
    const slope = TerrainEngine.getSlope(tx, tz);
    if (slope > 0.72) continue;

    // Organic grove vs open-glade clustering and alpine timberline tapering
    const groveDensity = sampleVegetationGroveDensity(tx, tz);
    if (biome === TerrainBiome.MOUNTAIN) {
      if (ty > 10.6) continue;
      if (ty > 8.2 && tintRoll > 0.35) continue;
    } else if (biome === TerrainBiome.VALLEY && groveDensity < 0.34 && tintRoll > 0.38) {
      // Preserve natural open sun-lit meadows in valleys
      continue;
    } else if (biome === TerrainBiome.FOREST && groveDensity < 0.22 && tintRoll > 0.42) {
      // Natural sunlit forest clearings between dense tree stands
      continue;
    }

    const inVeridiaJungle = Math.hypot(tx + 102, tz + 88) < 46;
    const effectivePreset = inVeridiaJungle
      ? EnvironmentPreset.RIVER_ARCHIPELAGO
      : environmentPreset;
    const pick = selectTreeAssetForBiome(
      biome,
      Math.round(tx * 13 + tz * 7 + t),
      effectivePreset
    );
    const groveBoost = groveDensity > 0.68 ? 1.14 : groveDensity < 0.32 ? 0.9 : 1.0;
    // Alpine timberline stunting: trees near high mountain elevations stay wind-sculpted & compact
    const alpineStunt =
      biome === TerrainBiome.MOUNTAIN && ty > 7.6
        ? Math.max(0.62, 1.0 - (ty - 7.6) * 0.12)
        : 1.0;
    items.push({
      kind: 'TREE',
      x: tx,
      y: ty - 0.06 - Math.min(0.18, slope * 0.24),
      z: tz,
      yaw,
      scale: rawScale * groveBoost * alpineStunt,
      scaleYMult: yMult * (alpineStunt < 0.9 ? 0.9 : 1.0),
      tiltX: (tiltRoll - 0.5) * 0.06,
      tiltZ: (tintRoll - 0.5) * 0.06,
      tintHex: computeBiomeFoliageTint(biome, 'TREE', tintRoll, ty, tx, tz),
      castShadow: true,
      treeAssetId: pick.assetId as NatureAssetId,
      treeVariantIndex: pick.variantIndex,
    });
  }

  return items;
}

export function generateFallbackGrassChunk(
  cx: number,
  cz: number,
  chunkSize: number,
  bladesPerChunk: number,
  roads: RoadSegment[]
): FallbackGrassBlade[] {
  const minX = cx * chunkSize;
  const minZ = cz * chunkSize;
  const rng = new SeededRandom((hashString(`fgrass_${cx}_${cz}`) + 977) >>> 0);
  const blades: FallbackGrassBlade[] = [];

  for (let i = 0; i < bladesPerChunk; i++) {
    const gx = minX + rng.nextFloat() * chunkSize;
    const gz = minZ + rng.nextFloat() * chunkSize;
    const s = 0.85 + rng.nextFloat() * 0.54;
    const phase = rng.nextFloat() * Math.PI * 2;

    const gy = TerrainEngine.getHeight(gx, gz);
    if (
      gy < TerrainEngine.WATER_LEVEL + 0.65 ||
      gy > 4.2 ||
      TerrainEngine.isOnRoad(gx, gz, roads, 0.8) ||
      TerrainEngine.getRoadProximity(gx, gz, roads) < 1.35
    ) {
      continue;
    }
    blades.push({ x: gx, y: gy, z: gz, s, phase });
  }

  return blades;
}

function lerp(a: number, b: number, t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return a + (b - a) * c;
}

function lerpAngleRad(a: number, b: number, t: number): number {
  const diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * Math.max(0, Math.min(1, t));
}

function lerpAngleDeg(a: number, b: number, t: number): number {
  const diff = ((b - a + 540) % 360) - 180;
  return a + diff * Math.max(0, Math.min(1, t));
}

interface AtmospherePalette {
  horizon: [number, number, number];
  mid: [number, number, number];
  zenith: [number, number, number];
  sunColor: [number, number, number];
  fillColor: [number, number, number];
  hemiSky: [number, number, number];
  hemiGround: [number, number, number];
  exposure: number;
}

function computeAtmospherePalette(
  hour: number,
  weather: WeatherType,
  flashAlpha: number
): AtmospherePalette {
  let horizon: [number, number, number];
  let mid: [number, number, number];
  let zenith: [number, number, number];
  let sunColor: [number, number, number];
  let fillColor: [number, number, number];
  let hemiSky: [number, number, number];
  let hemiGround: [number, number, number];
  let exposure = 1.06;

  if (hour < 5.5 || hour >= 20.5) {
    horizon = [0.07, 0.12, 0.22];
    mid = [0.04, 0.08, 0.16];
    zenith = [0.02, 0.04, 0.1];
    sunColor = [0.6, 0.74, 1.04];
    fillColor = [0.18, 0.28, 0.48];
    hemiSky = [0.18, 0.28, 0.48];
    hemiGround = [0.08, 0.11, 0.1];
    exposure = 0.96;
  } else if (hour < 7.5) {
    const t = (hour - 5.5) / 2;
    const bell = Math.sin(t * Math.PI);
    horizon = [lerp(0.14, 0.72, t) + bell * 0.2, lerp(0.18, 0.64, t), lerp(0.3, 0.74, t)];
    mid = [lerp(0.08, 0.46, t), lerp(0.14, 0.62, t), lerp(0.28, 0.86, t)];
    zenith = [lerp(0.04, 0.22, t), lerp(0.09, 0.46, t), lerp(0.2, 0.78, t)];
    sunColor = [1.06, lerp(0.68, 0.96, t), lerp(0.46, 0.84, t)];
    fillColor = [0.42, 0.56, 0.82];
    hemiSky = [lerp(0.48, 0.68, t), lerp(0.48, 0.84, t), lerp(0.64, 0.98, t)];
    hemiGround = [0.26, 0.24, 0.18];
    exposure = 1.05;
  } else if (hour < 16.5) {
    horizon = [0.56, 0.78, 0.92];
    mid = [0.34, 0.65, 0.9];
    zenith = [0.17, 0.44, 0.78];
    sunColor = [1.05, 0.98, 0.88];
    fillColor = [0.52, 0.72, 0.96];
    hemiSky = [0.66, 0.85, 1.0];
    hemiGround = [0.26, 0.34, 0.21];
    exposure = 1.08;
  } else {
    const t = Math.max(0, Math.min(1, (hour - 16.5) / 4.0));
    const golden = Math.sin(Math.min(1, t * 1.35) * Math.PI);
    horizon = [
      lerp(0.56, 0.1, t) + golden * 0.34,
      lerp(0.74, 0.14, t) + golden * 0.08,
      lerp(0.88, 0.24, t) - golden * 0.18,
    ];
    mid = [lerp(0.36, 0.06, t) + golden * 0.18, lerp(0.6, 0.1, t), lerp(0.84, 0.2, t)];
    zenith = [lerp(0.18, 0.03, t), lerp(0.42, 0.05, t), lerp(0.74, 0.12, t)];
    sunColor = [
      lerp(1.12, 0.62, t),
      lerp(0.74, 0.7, t),
      lerp(0.42, 1.0, t),
    ];
    fillColor = [0.38, 0.44, 0.76];
    hemiSky = [lerp(0.82, 0.2, t), lerp(0.58, 0.28, t), lerp(0.56, 0.48, t)];
    hemiGround = [lerp(0.24, 0.09, t), lerp(0.22, 0.11, t), lerp(0.17, 0.1, t)];
    exposure = lerp(1.08, 0.96, t);
  }

  if (weather === WeatherType.HUJAN || weather === WeatherType.BADAI_PETIR) {
    const dim = weather === WeatherType.BADAI_PETIR ? 0.56 : 0.68;
    horizon = [horizon[0] * dim + 0.08, horizon[1] * dim + 0.1, horizon[2] * dim + 0.13];
    mid = [mid[0] * dim + 0.05, mid[1] * dim + 0.07, mid[2] * dim + 0.1];
    zenith = [zenith[0] * dim + 0.03, zenith[1] * dim + 0.05, zenith[2] * dim + 0.08];
    sunColor = [sunColor[0] * 0.74, sunColor[1] * 0.78, sunColor[2] * 0.86];
    exposure *= 0.95;
  } else if (weather === WeatherType.KABUT) {
    horizon = [horizon[0] * 0.45 + 0.4, horizon[1] * 0.45 + 0.43, horizon[2] * 0.45 + 0.45];
    mid = [mid[0] * 0.45 + 0.36, mid[1] * 0.45 + 0.4, mid[2] * 0.45 + 0.43];
    zenith = [zenith[0] * 0.5 + 0.28, zenith[1] * 0.5 + 0.33, zenith[2] * 0.5 + 0.38];
    sunColor = [sunColor[0] * 0.82, sunColor[1] * 0.84, sunColor[2] * 0.86];
  }

  if (flashAlpha > 0.01) {
    const f = Math.min(0.85, flashAlpha);
    horizon = [Math.min(1, horizon[0] + f), Math.min(1, horizon[1] + f), Math.min(1, horizon[2] + f)];
    mid = [Math.min(1, mid[0] + f), Math.min(1, mid[1] + f), Math.min(1, mid[2] + f)];
    zenith = [Math.min(1, zenith[0] + f), Math.min(1, zenith[1] + f), Math.min(1, zenith[2] + f)];
  }

  return { horizon, mid, zenith, sunColor, fillColor, hemiSky, hemiGround, exposure };
}

function resolveCameraCollision(
  targetX: number,
  targetY: number,
  targetZ: number,
  camX: number,
  camY: number,
  camZ: number,
  buildings: Building[]
): [number, number, number] {
  const dx = camX - targetX;
  const dy = camY - targetY;
  const dz = camZ - targetZ;
  const steps = 8;
  let bestT = 1.0;

  const nearbyCamBlds = TerrainEngine.queryNearbyBuildings(
    (targetX + camX) * 0.5,
    (targetZ + camZ) * 0.5,
    Math.hypot(dx, dz) * 0.5 + 10,
    buildings
  );

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const px = targetX + dx * t;
    const py = targetY + dy * t;
    const pz = targetZ + dz * t;
    const ground = TerrainEngine.getHeight(px, pz) + 0.72;
    if (py < ground) {
      bestT = Math.max(0.28, t - 0.08);
      break;
    }
    const hitBuilding = nearbyCamBlds.some(
      (b) =>
        Math.abs(px - b.x) < getBuildingWidth(b) * 0.48 &&
        Math.abs(pz - b.z) < getBuildingDepth(b) * 0.48 &&
        py < b.y + 3.2
    );
    if (hitBuilding) {
      bestT = Math.max(0.32, t - 0.1);
      break;
    }
  }

  const outX = targetX + dx * bestT;
  const outZ = targetZ + dz * bestT;
  const minY = TerrainEngine.getHeight(outX, outZ) + 0.78;
  const outY = Math.max(minY, targetY + dy * bestT);
  return [outX, outY, outZ];
}

export class World3DController {
  private container: HTMLElement;
  private bundle: SafeRendererBundle;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private callbacks: WorldFrameCallbacks;

  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private lanternLight: THREE.PointLight;
  private fog: THREE.FogExp2;
  private skyColor = new THREE.Color(0x57a6e0);
  private skyDomeMesh: THREE.Mesh;
  private skyDomeColorsAttr: THREE.BufferAttribute;
  private appliedQualityPreset: GraphicsQualityPreset | null = null;

  // World static/dynamic groups
  private terrainMesh: THREE.Mesh | null = null;
  private terrainMat: THREE.MeshStandardMaterial;
  private terrainCenterX = Number.NaN;
  private terrainCenterZ = Number.NaN;
  private terrainPreset: GraphicsQualityPreset | null = null;
  private terrainRoadCount = -1;

  private waterMesh: THREE.Mesh;
  private waterNormalMap: THREE.DataTexture;
  private waterUniforms: WaterShaderUniforms;
  private sunMoonOrb: THREE.Mesh;
  private cloudsGroup = new THREE.Group();
  private cloudCountBuilt = -1;
  private landmarksGroup: THREE.Group;
  private ruinsContainer = new THREE.Group();
  private ruinLandmarkCache = new Map<
    string,
    {
      key: string;
      group: THREE.Group;
      centerOffsetY: number;
      boundingRadius: number;
      inRange: boolean;
      wasInFrustum: boolean;
    }
  >();
  private villagePropsContainer = new THREE.Group();
  private villagePropCache = new Map<
    string,
    {
      key: string;
      group: THREE.Group;
      baseY: number;
      centerOffsetY: number;
      boundingRadius: number;
      inRange: boolean;
      wasInFrustum: boolean;
    }
  >();
  private plazaDisk: THREE.Mesh;
  private plazaRing: THREE.Mesh;

  // Pooled caches
  private roadCache = new Map<string, { key: string; group: THREE.Group }>();
  private roadsContainer = new THREE.Group();

  private buildingCache = new Map<
    string,
    {
      key: string;
      group: THREE.Group;
      centerOffsetY: number;
      boundingRadius: number;
      inRange: boolean;
      wasInFrustum: boolean;
    }
  >();
  private buildingsContainer = new THREE.Group();

  // Distant City Skyline InstancedMesh LOD (70m-220m, 2 draw calls total)
  private skylineGroup = new THREE.Group();
  private skylineWallsMesh: THREE.InstancedMesh | null = null;
  private skylineRoofsMesh: THREE.InstancedMesh | null = null;
  private skylineCenterX = Number.NaN;
  private skylineCenterZ = Number.NaN;
  private skylineBuildingCount = -1;
  private skylineNightFlag = false;
  private readonly skylineDummy = new THREE.Object3D();
  private readonly skylineColor = new THREE.Color();

  private gravesContainer = new THREE.Group();
  private builtGraveCount = -1;

  private nodeCache = new Map<
    string,
    {
      key: string;
      group: THREE.Group;
      builtScale: number;
      centerOffsetY: number;
      boundingRadius: number;
      inRange: boolean;
      wasInFrustum: boolean;
    }
  >();
  private nodesContainer = new THREE.Group();

  private npcCache = new Map<
    string,
    {
      rig: HumanoidRig;
      glbChar: GlbCharacterInstance | null;
      glbSignature: string;
      lodAccum: number;
      renderX: number;
      renderY: number;
      renderZ: number;
      renderFacingDeg: number;
    }
  >();
  private npcsContainer = new THREE.Group();
  private readonly activeNpcIdsScratch = new Set<string>();
  private readonly activeWildIdsScratch = new Set<string>();
  private lastPerfSnapshot = {
    fps: 60,
    frameTimeMs: 16.6,
    drawCalls: 0,
    triangles: 0,
    activeSkeletons: 0,
    activeMixers: 0,
    activeNpcs: 0,
    activeWildlife: 0,
    visibleBuildings: 0,
  };

  private wildlifeCache = new Map<
    string,
    {
      kind: WildlifeKind;
      group: THREE.Group;
      isGlb: boolean;
      animController: AnimalAnimationController | null;
      lodAccum: number;
      renderX: number;
      renderY: number;
      renderZ: number;
      renderYawRad: number;
    }
  >();
  private wildlifeContainer = new THREE.Group();

  public getRuntimePerfSnapshot() {
    return { ...this.lastPerfSnapshot };
  }

  private heroRig: HumanoidRig;
  private heroGlbChar: GlbCharacterInstance | null = null;
  private heroGlbSignature = '';
  private heroRenderX = Number.NaN;
  private heroRenderY = Number.NaN;
  private heroRenderZ = Number.NaN;
  private heroRenderFacingDeg = Number.NaN;
  private constructionGroup = new THREE.Group();
  private placementHolo: THREE.Mesh;
  private waypointPillar: THREE.Mesh;

  // Instanced fallback grass (chunk-based world space), GLB biome vegetation chunks & rain
  private grassMesh: THREE.InstancedMesh | null = null;
  private grassCapacityBuilt = -1;
  private grassChunkCache = new Map<string, { cx: number; cz: number; key: string; blades: FallbackGrassBlade[] }>();
  private grassPositions: FallbackGrassBlade[] = [];
  private grassChunksDirty = true;
  private glbVegContainer = new THREE.Group();
  private vegChunkCache = new Map<
    string,
    {
      cx: number;
      cz: number;
      key: string;
      group: THREE.Group;
      instanceCount: number;
      centerX: number;
      centerY: number;
      centerZ: number;
      boundingRadius: number;
      inRange: boolean;
      wasInFrustum: boolean;
    }
  >();
  private glbVegInstanceCount = 0;

  // Chunk-based biological plant lifecycle instancing (all 11 stages)
  private bioPlantsContainer = new THREE.Group();
  private bioPlantChunkCache = new Map<
    string,
    {
      cx: number;
      cz: number;
      key: string;
      group: THREE.Group;
      accentGroup: THREE.Group;
      instanceCount: number;
      centerX: number;
      centerY: number;
      centerZ: number;
      boundingRadius: number;
      inRange: boolean;
      wasInFrustum: boolean;
    }
  >();
  private readonly linkedPlantStageMap = new Map<string, PlantLifecycleStage>();
  private readonly nodeRemainingMap = new Map<string, number>();
  private readonly bioGeoSeed = new THREE.SphereGeometry(0.5, 6, 5).translate(0, 0.25, 0);
  private readonly bioGeoSprout = createOrganicBioSproutGeometry();
  private readonly bioGeoWheat = createOrganicBioWheatGeometry();
  private readonly bioGeoHerb = createOrganicBioHerbGeometry();
  private readonly bioGeoBush = createOrganicBioBushGeometry();
  private readonly bioGeoConifer = createOrganicBioConiferCanopyGeometry();
  private readonly bioGeoConiferTrunk = createOrganicBioTrunkGeometry('CONIFER');
  private readonly bioGeoDeciduous = createOrganicBioDeciduousCanopyGeometry();
  private readonly bioGeoDeciduousTrunk = createOrganicBioTrunkGeometry('DECIDUOUS');
  private readonly bioGeoDeadSnag = createOrganicBioDeadSnagGeometry();
  private readonly bioGeoHumus = new THREE.DodecahedronGeometry(0.55, 0).translate(0, 0.2, 0);
  private readonly bioGeoAccent = new THREE.SphereGeometry(0.45, 6, 5);
  private readonly bioMatSolid = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.02,
    flatShading: true,
  });
  private readonly bioMatBark = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0.02,
    flatShading: true,
  });
  private readonly bioMatHumus = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0.0,
    transparent: true,
    opacity: 0.72,
  });
  private readonly bioMatAccent = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.55,
    metalness: 0.04,
  });

  // Animated Training Mannequins (desk-break-50-animations.glb)
  private mannequinContainer = new THREE.Group();
  private mannequinInstances: Array<{
    id: string;
    x: number;
    z: number;
    yawRad: number;
    root: THREE.Group;
    mixer: THREE.AnimationMixer;
    clips: THREE.AnimationClip[];
    activeAction: THREE.AnimationAction | null;
    clipIdx: number;
    switchTimer: number;
    lodAccum: number;
  }> = [];
  private mannequinsBuilt = false;

  private glbRevision = 0;
  private unsubscribeAssets: (() => void) | null = null;
  private unsubscribeCharacters: (() => void) | null = null;

  private rainMesh: THREE.InstancedMesh | null = null;
  private rainCountBuilt = -1;

  // Smoke puff pool
  private smokePuffs: Array<{ mesh: THREE.Mesh; age: number }> = [];
  private smokeTimer = 0;

  // Cached 3D Building Interiors (lazy-created, reused on re-entry, disposed cleanly)
  private interiorContainer = new THREE.Group();
  private interiorCache = new Map<string, InteriorSceneBundle>();
  private renderedInteriorBuildingId: string | null = null;
  private exteriorWorldVisible = true;

  // Camera state
  public cameraYawRad = DEFAULT_CAMERA_YAW;
  public cameraPitchRad = DEFAULT_CAMERA_PITCH;
  public cameraDistance = DEFAULT_CAMERA_DIST;
  private smoothCamX = Number.NaN;
  private smoothCamY = Number.NaN;
  private smoothCamZ = Number.NaN;
  private smoothTargetX = Number.NaN;
  private smoothTargetY = Number.NaN;
  private smoothTargetZ = Number.NaN;

  // Loop & telemetry
  private latestState: EverworldUiState;
  private rafId: number | null = null;
  private timeoutId: number | null = null;
  private disposed = false;
  private contextLost = false;
  private animTime = 0;
  private lastFrameMs = performance.now();
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private lastMarkerEmitMs = 0;
  private lastTelemetryEmitMs = 0;

  // Scratch objects to avoid per-frame allocations
  private readonly _projVec = new THREE.Vector3();
  private readonly _smokeVec = new THREE.Vector3();
  private readonly _dummyObj = new THREE.Object3D();
  private readonly _tempColor = new THREE.Color();
  private readonly _frustum = new THREE.Frustum();
  private readonly _projScreenMatrix = new THREE.Matrix4();
  private readonly _cullSphere = new THREE.Sphere();

  private constructor(
    container: HTMLElement,
    bundle: SafeRendererBundle,
    initialState: EverworldUiState,
    callbacks: WorldFrameCallbacks
  ) {
    this.container = container;
    this.bundle = bundle;
    this.latestState = initialState;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.environment = bundle.envTexture;
    this.scene.environmentIntensity = 0.68;
    this.scene.background = this.skyColor;
    this.fog = new THREE.FogExp2(0x57a6e0, 0.0072);
    this.scene.fog = this.fog;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(50, w / h, 0.35, 310);

    // Lightweight atmospheric sky dome (horizon -> mid -> zenith vertex gradient, WebGL ES safe)
    const skyGeo = new THREE.SphereGeometry(250, 24, 14);
    const skyPos = skyGeo.getAttribute('position');
    const skyColors = new Float32Array(skyPos.count * 3);
    skyGeo.setAttribute('color', new THREE.BufferAttribute(skyColors, 3));
    this.skyDomeColorsAttr = skyGeo.getAttribute('color') as THREE.BufferAttribute;
    this.skyDomeMesh = new THREE.Mesh(
      skyGeo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      })
    );
    this.skyDomeMesh.renderOrder = -10;
    this.skyDomeMesh.frustumCulled = false;
    this.scene.add(this.skyDomeMesh);

    this.hemiLight = new THREE.HemisphereLight(0xa8d8ff, 0x3f5435, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff4de, 1.5);
    this.sunLight.position.set(28, 42, 16);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 140;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.035;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight(0x88b8f0, 0.38);
    this.fillLight.position.set(-24, 18, -18);
    this.fillLight.castShadow = false;
    this.scene.add(this.fillLight);

    this.lanternLight = new THREE.PointLight(0xffad47, 0, 26, 1.5);
    this.scene.add(this.lanternLight);

    const terrainDetail = getTerrainDetailTextures();
    this.terrainMat = new THREE.MeshStandardMaterial({
      map: terrainDetail.albedoMap,
      bumpMap: terrainDetail.bumpMap,
      bumpScale: 0.14,
      vertexColors: true,
      roughness: 0.91,
      metalness: 0.02,
    });

    // World-locked subdivided water plane with exact per-vertex shoreline depth, animated foam & Fresnel reflection
    const initWaterSegs = bundle.isAndroidOrMobile ? 34 : 44;
    const waterGeo = buildWaterSurfaceGeometry(
      initialState.player.x,
      initialState.player.z,
      112,
      initWaterSegs
    );
    this.waterNormalMap = getWaterNormalTexture();
    this.waterNormalMap.repeat.set(1, 1);
    const waterSetup = createRealisticWaterMaterial(this.waterNormalMap);
    this.waterUniforms = waterSetup.uniforms;
    this.waterMesh = new THREE.Mesh(waterGeo, waterSetup.material);
    this.waterMesh.position.set(0, TerrainEngine.WATER_LEVEL, 0);
    this.waterMesh.receiveShadow = true;
    this.waterMesh.renderOrder = 2;
    this.scene.add(this.waterMesh);

    // Sun/Moon orb
    this.sunMoonOrb = new THREE.Mesh(
      new THREE.SphereGeometry(4.4, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff5bd, fog: false })
    );
    this.scene.add(this.sunMoonOrb);

    this.scene.add(this.cloudsGroup);

    // Natural landmarks (stone arch + waterfall), Tropical Ruins & Village Environment Props
    this.landmarksGroup = buildLandmarksGroup();
    this.scene.add(this.landmarksGroup);
    this.scene.add(this.ruinsContainer);
    this.scene.add(this.villagePropsContainer);

    // Village Plaza + textured stone curb ring
    const stoneDetail = getStoneDetailTextures();
    const plazaGeo = new THREE.CylinderGeometry(1, 1, 0.1, 32);
    this.plazaDisk = new THREE.Mesh(
      plazaGeo,
      new THREE.MeshStandardMaterial({
        map: stoneDetail.albedoMap,
        bumpMap: stoneDetail.bumpMap,
        bumpScale: 0.11,
        color: 0xa49c8f,
        roughness: 0.88,
        metalness: 0.03,
      })
    );
    this.plazaDisk.receiveShadow = true;
    this.plazaDisk.visible = false;
    this.scene.add(this.plazaDisk);

    const plazaRingGeo = new THREE.RingGeometry(0.92, 1.04, 32);
    plazaRingGeo.rotateX(-Math.PI / 2);
    this.plazaRing = new THREE.Mesh(
      plazaRingGeo,
      new THREE.MeshStandardMaterial({
        map: stoneDetail.albedoMap,
        bumpMap: stoneDetail.bumpMap,
        bumpScale: 0.12,
        color: 0x767a7e,
        roughness: 0.9,
        metalness: 0.04,
      })
    );
    this.plazaRing.receiveShadow = true;
    this.plazaRing.visible = false;
    this.scene.add(this.plazaRing);

    this.scene.add(this.roadsContainer);
    this.scene.add(this.buildingsContainer);
    this.scene.add(this.skylineGroup);
    this.scene.add(this.gravesContainer);
    this.scene.add(this.nodesContainer);
    this.scene.add(this.bioPlantsContainer);
    this.scene.add(this.glbVegContainer);
    this.scene.add(this.mannequinContainer);
    this.scene.add(this.npcsContainer);
    this.scene.add(this.wildlifeContainer);
    this.scene.add(this.constructionGroup);
    this.interiorContainer.visible = false;
    this.scene.add(this.interiorContainer);

    // Preload Nature, Animal, Structure & Character GLBs asynchronously
    this.unsubscribeAssets = glbAssetManager.subscribe(() => {
      this.glbRevision++;
    });
    void glbAssetManager.preloadWorldEssentials();

    this.unsubscribeCharacters = characterAssetManager.subscribe(() => {
      this.glbRevision++;
    });
    characterAssetManager.preloadCoreCharacters();

    // Hero fallback rig (hidden immediately once rigged GLB human character loads)
    this.heroRig = createHumanoidRig();
    this.scene.add(this.heroRig.root);

    // Placement hologram
    this.placementHolo = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({
        color: 0x40e659,
        emissive: 0x1a591a,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      })
    );
    this.placementHolo.visible = false;
    this.scene.add(this.placementHolo);

    // Waypoint pillar
    this.waypointPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 18, 14),
      new THREE.MeshBasicMaterial({
        color: 0xf2cc47,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      })
    );
    this.waypointPillar.visible = false;
    this.scene.add(this.waypointPillar);

    // Pooled smoke puffs
    const puffGeo = new THREE.SphereGeometry(0.32, 8, 6);
    for (let i = 0; i < 12; i++) {
      const puffMat = new THREE.MeshBasicMaterial({
        color: 0xd8dee4,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const puff = new THREE.Mesh(puffGeo, puffMat);
      puff.visible = false;
      this.scene.add(puff);
      this.smokePuffs.push({ mesh: puff, age: 99 });
    }

    container.appendChild(bundle.renderer.domElement);

    const canvas = bundle.renderer.domElement;
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.applyGraphicsQuality(initialState.graphicsQuality);
    this.resize();
    this.scheduleNextFrame();
  }

  public static create(
    container: HTMLElement,
    initialState: EverworldUiState,
    callbacks: WorldFrameCallbacks
  ): World3DController | null {
    const bundle = createSafeWebGLBundle(container);
    if (!bundle) return null;
    return new World3DController(container, bundle, initialState, callbacks);
  }

  private applyGraphicsQuality(preset: GraphicsQualityPreset): void {
    if (this.appliedQualityPreset === preset) return;
    this.appliedQualityPreset = preset;
    const quality = GRAPHICS_QUALITY_META[preset];

    const effectiveDpr = computeEffectivePixelRatio(
      this.bundle.isSoftwareGl,
      quality.pixelRatioCap
    );
    this.bundle.renderer.setPixelRatio(effectiveDpr);

    const realShadows = quality.enableRealShadows && !this.bundle.isSoftwareGl;
    this.bundle.renderer.shadowMap.enabled = realShadows;
    this.sunLight.castShadow = realShadows;

    if (realShadows) {
      const range = quality.shadowRange;
      const cam = this.sunLight.shadow.camera;
      cam.left = -range;
      cam.right = range;
      cam.top = range;
      cam.bottom = -range;
      cam.updateProjectionMatrix();

      const targetMapSize = this.bundle.isAndroidOrMobile
        ? Math.min(quality.shadowMapSize, 1024)
        : quality.shadowMapSize;
      if (
        this.sunLight.shadow.mapSize.width !== targetMapSize ||
        this.sunLight.shadow.mapSize.height !== targetMapSize
      ) {
        this.sunLight.shadow.mapSize.set(targetMapSize, targetMapSize);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
      }
      this.bundle.renderer.shadowMap.needsUpdate = true;
    }

    this.resize();
  }

  private updateSkyDomeColors(palette: AtmospherePalette): void {
    const pos = this.skyDomeMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const col = this.skyDomeColorsAttr;
    const invRadius = 1 / 165;
    for (let i = 0; i < pos.count; i++) {
      const ny = Math.max(0, Math.min(1, pos.getY(i) * invRadius));
      let r: number;
      let g: number;
      let b: number;
      if (ny < 0.38) {
        const k = ny / 0.38;
        r = lerp(palette.horizon[0], palette.mid[0], k);
        g = lerp(palette.horizon[1], palette.mid[1], k);
        b = lerp(palette.horizon[2], palette.mid[2], k);
      } else {
        const k = (ny - 0.38) / 0.62;
        r = lerp(palette.mid[0], palette.zenith[0], k);
        g = lerp(palette.mid[1], palette.zenith[1], k);
        b = lerp(palette.mid[2], palette.zenith[2], k);
      }
      col.setXYZ(i, r, g, b);
    }
    col.needsUpdate = true;
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.callbacks.onContextLostChange?.(true);
  };

  private handleContextRestored = () => {
    this.contextLost = false;
    this.callbacks.onContextLostChange?.(false);
    this.terrainCenterX = Number.NaN;
    this.appliedQualityPreset = null;
    this.bundle.renderer.shadowMap.needsUpdate = true;
  };

  public updateState(state: EverworldUiState): void {
    this.latestState = state;
  }

  public orbitCamera(deltaYaw: number, deltaPitch: number, zoomFactor = 1): void {
    this.cameraYawRad += deltaYaw;
    this.cameraPitchRad = Math.max(0.18, Math.min(1.15, this.cameraPitchRad + deltaPitch));
    if (zoomFactor !== 1) {
      this.cameraDistance = Math.max(6.5, Math.min(30, this.cameraDistance / zoomFactor));
    }
  }

  public resetCamera(): void {
    this.cameraPitchRad = DEFAULT_CAMERA_PITCH;
    this.cameraDistance = DEFAULT_CAMERA_DIST;
  }

  public resize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.bundle.renderer.setSize(w, h, false);
  }

  public pickEntityAtScreenPoint(sx: number, sy: number): WorldSelection | null {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const state = this.latestState;

    let bestSelection: WorldSelection | null = null;
    let bestDist = 76;

    for (const npc of state.npcs) {
      const pt = this.projectPoint(npc.x, npc.y + 1.1, npc.z, w, h);
      if (!pt) continue;
      const d = Math.hypot(pt[0] - sx, pt[1] - sy);
      if (d < bestDist) {
        bestDist = d;
        bestSelection = { kind: 'npc', npcId: npc.id };
      }
    }

    for (const wild of state.wildlife) {
      const pt = this.projectPoint(wild.x, wild.y + 0.75, wild.z, w, h);
      if (!pt) continue;
      const d = Math.hypot(pt[0] - sx, pt[1] - sy);
      if (d < bestDist) {
        bestDist = d;
        bestSelection = { kind: 'wildlife', wildlifeId: wild.id };
      }
    }

    const nearbyTapBuildings = TerrainEngine.queryNearbyBuildings(
      state.player.x,
      state.player.z,
      68,
      state.buildings
    );
    for (const bld of nearbyTapBuildings) {
      const pt = this.projectPoint(bld.x, bld.y + 1.5, bld.z, w, h);
      if (!pt) continue;
      const d = Math.hypot(pt[0] - sx, pt[1] - sy);
      if (d < bestDist + 24) {
        bestDist = d;
        bestSelection = { kind: 'building', buildingId: bld.id };
      }
    }

    if (!bestSelection) {
      for (const node of state.resourceNodes) {
        if (node.remaining <= 0) continue;
        const pt = this.projectPoint(node.x, node.y + 1.2, node.z, w, h);
        if (!pt) continue;
        const d = Math.hypot(pt[0] - sx, pt[1] - sy);
        if (d < bestDist) {
          bestDist = d;
          bestSelection = { kind: 'node', nodeId: node.id };
        }
      }
    }

    return bestSelection;
  }

  private projectPoint(
    wx: number,
    wy: number,
    wz: number,
    viewportW: number,
    viewportH: number
  ): [number, number] | null {
    this._projVec.set(wx, wy, wz).project(this.camera);
    if (this._projVec.z < -1 || this._projVec.z > 1) return null;
    const sx = (this._projVec.x * 0.5 + 0.5) * viewportW;
    const sy = (-this._projVec.y * 0.5 + 0.5) * viewportH;
    return [sx, sy];
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.bundle.isSoftwareGl) {
      this.timeoutId = window.setTimeout(() => {
        if (!this.disposed) {
          this.rafId = requestAnimationFrame(this.tick);
        }
      }, 16);
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (nowMs: number) => {
    if (this.disposed) return;

    const rawDt = Math.min(0.08, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    this.animTime += rawDt;

    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.max(1, Math.round(this.fpsFrames / this.fpsAccum));
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (!this.contextLost) {
      this.renderFrame(rawDt, nowMs);
    }

    this.scheduleNextFrame();
  };

  private ensureClouds(targetCount: number): void {
    if (this.cloudCountBuilt === targetCount) return;
    this.cloudCountBuilt = targetCount;
    this.cloudsGroup.clear();
    const cloudGeo = new THREE.SphereGeometry(1, 10, 8);
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xf7fafc,
      roughness: 0.95,
      transparent: true,
      opacity: 0.86,
    });
    for (let i = 0; i < targetCount; i++) {
      const puff = new THREE.Group();
      const s = 3.2 + (i % 3) * 1.4;
      const m1 = new THREE.Mesh(cloudGeo, cloudMat);
      m1.scale.set(s * 1.4, s * 0.55, s);
      const m2 = new THREE.Mesh(cloudGeo, cloudMat);
      m2.position.set(s * 0.65, s * 0.14, 0.2);
      m2.scale.set(s * 0.9, s * 0.48, s * 0.8);
      puff.add(m1, m2);
      puff.userData.seed = i;
      this.cloudsGroup.add(puff);
    }
  }

  private ensureGrassMeshCapacity(capacity: number): void {
    if (capacity <= 0) {
      if (this.grassMesh) {
        this.scene.remove(this.grassMesh);
        this.grassMesh.geometry.dispose();
        (this.grassMesh.material as THREE.Material).dispose();
        this.grassMesh = null;
      }
      this.grassCapacityBuilt = 0;
      this.grassPositions = [];
      this.grassChunkCache.clear();
      this.grassChunksDirty = true;
      return;
    }
    if (this.grassMesh && this.grassCapacityBuilt >= capacity) return;

    if (this.grassMesh) {
      this.scene.remove(this.grassMesh);
      this.grassMesh.geometry.dispose();
      (this.grassMesh.material as THREE.Material).dispose();
      this.grassMesh = null;
    }
    this.grassCapacityBuilt = capacity;

    const bladeGeo = createOrganicFallbackGrassGeometry();
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0x529942,
      roughness: 0.9,
      flatShading: true,
    });
    const mesh = new THREE.InstancedMesh(bladeGeo, bladeMat, capacity);
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.grassMesh = mesh;
    this.scene.add(mesh);
    this.grassChunksDirty = true;
  }

  private updateFallbackGrassChunks(
    playerX: number,
    playerZ: number,
    grassClusters: number,
    state: EverworldUiState
  ): void {
    const bladesPerChunk = Math.max(8, Math.round(grassClusters * 0.45));
    const { pcx, pcz, loadChunkRadius, unloadChunkRadius } = computeVisibleChunkRange(
      playerX,
      playerZ,
      FALLBACK_GRASS_CHUNK_SIZE,
      36
    );
    const maxSlots = (unloadChunkRadius * 2 + 1) * (unloadChunkRadius * 2 + 1) * bladesPerChunk;
    this.ensureGrassMeshCapacity(maxSlots);

    let changed = this.grassChunksDirty;

    for (const [key, chunk] of this.grassChunkCache) {
      if (
        Math.abs(chunk.cx - pcx) > unloadChunkRadius ||
        Math.abs(chunk.cz - pcz) > unloadChunkRadius
      ) {
        this.grassChunkCache.delete(key);
        changed = true;
      }
    }

    for (let cz = pcz - loadChunkRadius; cz <= pcz + loadChunkRadius; cz++) {
      for (let cx = pcx - loadChunkRadius; cx <= pcx + loadChunkRadius; cx++) {
        const minX = cx * FALLBACK_GRASS_CHUNK_SIZE;
        const maxX = minX + FALLBACK_GRASS_CHUNK_SIZE;
        const minZ = cz * FALLBACK_GRASS_CHUNK_SIZE;
        const maxZ = minZ + FALLBACK_GRASS_CHUNK_SIZE;
        const gMidX = minX + FALLBACK_GRASS_CHUNK_SIZE * 0.5;
        const gMidZ = minZ + FALLBACK_GRASS_CHUNK_SIZE * 0.5;
        const localRoadSig = TerrainEngine.queryNearbyRoads(
          gMidX,
          gMidZ,
          FALLBACK_GRASS_CHUNK_SIZE * 0.8 + 6,
          state.roads
        )
          .filter(
            (r) =>
              Math.max(r.x1, r.x2) >= minX - 4 &&
              Math.min(r.x1, r.x2) <= maxX + 4 &&
              Math.max(r.z1, r.z2) >= minZ - 4 &&
              Math.min(r.z1, r.z2) <= maxZ + 4
          )
          .map((r) => r.id)
          .join(',');
        const chunkKey = `${cx},${cz}|${bladesPerChunk}|${state.worldConfig.environmentPreset}|${localRoadSig}`;
        const id = `${cx},${cz}`;
        const existing = this.grassChunkCache.get(id);
        if (!existing || existing.key !== chunkKey) {
          const blades = generateFallbackGrassChunk(
            cx,
            cz,
            FALLBACK_GRASS_CHUNK_SIZE,
            bladesPerChunk,
            state.roads
          );
          this.grassChunkCache.set(id, { cx, cz, key: chunkKey, blades });
          changed = true;
        }
      }
    }

    if (changed) {
      const merged: FallbackGrassBlade[] = [];
      for (const chunk of this.grassChunkCache.values()) {
        for (const b of chunk.blades) {
          if (merged.length >= maxSlots) break;
          merged.push(b);
        }
      }
      this.grassPositions = merged;
      this.grassChunksDirty = false;
      if (this.grassMesh) {
        this.grassMesh.count = merged.length;
      }
    }
  }

  private updateBiomeGlbVegetation(
    playerX: number,
    playerZ: number,
    state: EverworldUiState
  ): void {
    const quality = GRAPHICS_QUALITY_META[state.graphicsQuality];
    const clusterCap = Math.max(12, quality.grassClusters);
    const { pcx, pcz, loadChunkRadius, unloadChunkRadius } = computeVisibleChunkRange(
      playerX,
      playerZ,
      VEG_CHUNK_SIZE,
      Math.min(MAX_CULL_DISTANCE, quality.buildingRange)
    );

    // 1. Evict only chunks outside the buffered unload radius (never clear whole container on movement)
    for (const [chunkId, chunk] of this.vegChunkCache) {
      if (
        Math.abs(chunk.cx - pcx) > unloadChunkRadius ||
        Math.abs(chunk.cz - pcz) > unloadChunkRadius
      ) {
        this.glbVegContainer.remove(chunk.group);
        this.vegChunkCache.delete(chunkId);
      }
    }

    const realShadows = quality.enableRealShadows && !this.bundle.isSoftwareGl;

    // 2. Load/refresh only missing or locally invalidated chunks inside loadChunkRadius
    for (let cz = pcz - loadChunkRadius; cz <= pcz + loadChunkRadius; cz++) {
      for (let cx = pcx - loadChunkRadius; cx <= pcx + loadChunkRadius; cx++) {
        const minX = cx * VEG_CHUNK_SIZE;
        const maxX = minX + VEG_CHUNK_SIZE;
        const minZ = cz * VEG_CHUNK_SIZE;
        const maxZ = minZ + VEG_CHUNK_SIZE;
        const midX = minX + VEG_CHUNK_SIZE * 0.5;
        const midZ = minZ + VEG_CHUNK_SIZE * 0.5;

        const localRoadSig = TerrainEngine.queryNearbyRoads(
          midX,
          midZ,
          VEG_CHUNK_SIZE * 0.85 + 10,
          state.roads
        )
          .filter(
            (r) =>
              Math.max(r.x1, r.x2) >= minX - 8 &&
              Math.min(r.x1, r.x2) <= maxX + 8 &&
              Math.max(r.z1, r.z2) >= minZ - 8 &&
              Math.min(r.z1, r.z2) <= maxZ + 8
          )
          .map((r) => r.id)
          .join(',');

        const localBldSig = TerrainEngine.queryNearbyBuildings(
          midX,
          midZ,
          VEG_CHUNK_SIZE * 0.75 + 14,
          state.buildings
        )
          .filter(
            (b) =>
              Math.abs(b.x - midX) <= VEG_CHUNK_SIZE * 0.5 + 12 &&
              Math.abs(b.z - midZ) <= VEG_CHUNK_SIZE * 0.5 + 12
          )
          .map((b) => b.id)
          .join(',');

        const chunkId = `${cx},${cz}`;
        const chunkKey = `${chunkId}|${this.glbRevision}|${state.graphicsQuality}|${state.worldConfig.environmentPreset}|${localRoadSig}|${localBldSig}`;
        const existing = this.vegChunkCache.get(chunkId);
        if (existing && existing.key === chunkKey) {
          continue;
        }

        if (existing) {
          this.glbVegContainer.remove(existing.group);
        }

        const placements = generateChunkVegetationPlacements(
          cx,
          cz,
          VEG_CHUNK_SIZE,
          clusterCap,
          state.roads,
          state.buildings,
          state.regions,
          state.worldConfig.environmentPreset,
          state.resourceNodes
        );

        const batches = new Map<
          string,
          {
            proto: NatureVariantPrototype;
            matrices: THREE.Matrix4[];
            tints: number[];
            castShadow: boolean;
          }
        >();
        let minY = Number.POSITIVE_INFINITY;
        let maxY = Number.NEGATIVE_INFINITY;
        let instanceCount = 0;

        for (const item of placements) {
          let proto: NatureVariantPrototype | null = null;
          switch (item.kind) {
            case 'ROCK':
              proto =
                glbAssetManager.getNatureVariantPrototypeSync('rocks', item.variantIndex ?? 1) ??
                glbAssetManager.getNatureVariantPrototypeSync('rocks', 1);
              break;
            case 'BUSH':
              proto =
                glbAssetManager.getNatureVariantPrototypeSync(
                  item.assetId ?? 'bushes',
                  item.variantIndex ?? 0
                ) ?? glbAssetManager.getNatureVariantPrototypeSync('bushes', 0);
              break;
            case 'FLOWER_A':
              proto =
                glbAssetManager.getNatureVariantPrototypeSync(
                  item.assetId ?? 'flowers',
                  item.variantIndex ?? 0
                ) ?? glbAssetManager.getNatureVariantPrototypeSync('flowers', 0);
              break;
            case 'FLOWER_B':
              proto =
                glbAssetManager.getNatureVariantPrototypeSync(
                  item.assetId ?? 'flowers',
                  item.variantIndex ?? 2
                ) ?? glbAssetManager.getNatureVariantPrototypeSync('flowers', 2);
              break;
            case 'GRASS':
              proto =
                glbAssetManager.getNatureVariantPrototypeSync(
                  item.assetId ?? 'grass',
                  item.variantIndex ?? 0
                ) ?? glbAssetManager.getNatureVariantPrototypeSync('grass', 0);
              break;
            case 'TREE':
              if (item.treeAssetId && item.treeVariantIndex !== undefined) {
                proto =
                  glbAssetManager.getNatureVariantPrototypeSync(
                    item.treeAssetId,
                    item.treeVariantIndex
                  ) ??
                  glbAssetManager.getNatureVariantPrototypeSync('trees', 0) ??
                  glbAssetManager.getNatureVariantPrototypeSync('birch_trees', 0) ??
                  glbAssetManager.getNatureVariantPrototypeSync('pine_trees', 0);
              }
              break;
          }
          if (!proto) continue;

          const batchKey = `${proto.assetId}::${proto.variantName}`;
          let entry = batches.get(batchKey);
          if (!entry) {
            entry = {
              proto,
              matrices: [],
              tints: [],
              castShadow: Boolean(item.castShadow),
            };
            batches.set(batchKey, entry);
          }
          this._dummyObj.position.set(item.x, item.y, item.z);
          this._dummyObj.rotation.set(item.tiltX ?? 0, item.yaw, item.tiltZ ?? 0);
          const sY = item.scale * (item.scaleYMult ?? 1);
          const sZ = item.scale * (item.scaleZMult ?? 1);
          this._dummyObj.scale.set(item.scale, sY, sZ);
          this._dummyObj.updateMatrix();
          entry.matrices.push(this._dummyObj.matrix.clone());
          entry.tints.push(item.tintHex ?? 0xffffff);
          minY = Math.min(minY, item.y);
          maxY = Math.max(maxY, item.y + proto.boundingSize.y * sY);
          instanceCount++;
        }

        const chunkGroup = new THREE.Group();
        chunkGroup.name = `veg_chunk_${cx}_${cz}`;
        for (const { proto, matrices, tints, castShadow } of batches.values()) {
          if (matrices.length === 0) continue;
          glbAssetManager.markNatureRendered(proto.assetId);
          for (const part of proto.parts) {
            const inst = new THREE.InstancedMesh(part.geometry, part.material, matrices.length);
            inst.userData.sharedGlbResource = true;
            inst.userData.allowShadow = castShadow;
            inst.frustumCulled = true;
            inst.castShadow = realShadows && castShadow;
            inst.receiveShadow = false;
            for (let i = 0; i < matrices.length; i++) {
              inst.setMatrixAt(i, matrices[i]);
              this._tempColor.setHex(tints[i]);
              inst.setColorAt(i, this._tempColor);
            }
            inst.instanceMatrix.needsUpdate = true;
            if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
            inst.computeBoundingSphere();
            if (inst.boundingSphere) {
              inst.boundingSphere.radius += 2.0;
            }
            chunkGroup.add(inst);
          }
        }

        this.glbVegContainer.add(chunkGroup);
        const midY = Number.isFinite(minY) && Number.isFinite(maxY) ? (minY + maxY) * 0.5 : TerrainEngine.getHeight(midX, midZ) + 2;
        const halfH = Number.isFinite(minY) && Number.isFinite(maxY) ? Math.max(2, (maxY - minY) * 0.5) : 4;
        const boundingRadius = Math.hypot(VEG_CHUNK_SIZE * 0.5 + 3, halfH, VEG_CHUNK_SIZE * 0.5 + 3);

        this.vegChunkCache.set(chunkId, {
          cx,
          cz,
          key: chunkKey,
          group: chunkGroup,
          instanceCount,
          centerX: midX,
          centerY: midY,
          centerZ: midZ,
          boundingRadius,
          inRange: true,
          wasInFrustum: true,
        });
      }
    }

    // 3. Apply buffered distance, shadow-LOD & frustum hysteresis per chunk without destroying cache
    const enterMax = Math.min(MAX_CULL_DISTANCE, quality.buildingRange) + VEG_CHUNK_SIZE * 0.85;
    const exitMax = enterMax + CULL_DISTANCE_HYSTERESIS;
    let totalVisibleInstances = 0;

    for (const chunk of this.vegChunkCache.values()) {
      const dist = Math.hypot(chunk.centerX - playerX, chunk.centerZ - playerZ);
      chunk.inRange = computeDistanceHysteresis(chunk.inRange, dist, enterMax, exitMax);
      if (!chunk.inRange) {
        chunk.group.visible = false;
        chunk.wasInFrustum = false;
        continue;
      }
      const pad = chunk.wasInFrustum ? FRUSTUM_HYSTERESIS_EXIT_PAD : FRUSTUM_HYSTERESIS_ENTER_PAD;
      const inFrustum = this.isSphereInFrustum(
        chunk.centerX,
        chunk.centerY,
        chunk.centerZ,
        chunk.boundingRadius + pad
      );
      chunk.wasInFrustum = inFrustum;
      chunk.group.visible = inFrustum;
      if (inFrustum) {
        totalVisibleInstances += chunk.instanceCount;
        // Shadow LOD: cast crisp real-time shadows within 44m, skip shadow map cost on distant trees
        const allowChunkShadow = realShadows && dist <= 44;
        for (const child of chunk.group.children) {
          if (child.userData.allowShadow) {
            child.castShadow = allowChunkShadow;
          }
        }
      }
    }
    this.glbVegInstanceCount = totalVisibleInstances;
  }

  private disposeOwnedNodeMaterials(group: THREE.Group): void {
    group.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.userData.ownedDisposableMaterial && mesh.isMesh && mesh.material) {
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material.dispose();
        }
      }
    });
  }

  private updateBioPlantChunks(
    playerX: number,
    playerZ: number,
    state: EverworldUiState
  ): void {
    const plants = state.lifeSim?.plants ?? [];
    const quality = GRAPHICS_QUALITY_META[state.graphicsQuality];
    const maxRange = Math.min(MAX_CULL_DISTANCE, quality.buildingRange);
    const { pcx, pcz, loadChunkRadius, unloadChunkRadius } = computeVisibleChunkRange(
      playerX,
      playerZ,
      BIO_PLANT_CHUNK_SIZE,
      maxRange
    );

    // 1. Evict chunks outside unload radius
    for (const [chunkId, chunk] of this.bioPlantChunkCache) {
      if (
        Math.abs(chunk.cx - pcx) > unloadChunkRadius ||
        Math.abs(chunk.cz - pcz) > unloadChunkRadius
      ) {
        this.bioPlantsContainer.remove(chunk.group);
        this.bioPlantChunkCache.delete(chunkId);
      }
    }

    // 2. Bucket visible biological plants into fixed world chunks
    const chunkBuckets = new Map<string, { cx: number; cz: number; list: PlantEntity[] }>();
    for (const pl of plants) {
      const cx = Math.floor(pl.x / BIO_PLANT_CHUNK_SIZE);
      const cz = Math.floor(pl.z / BIO_PLANT_CHUNK_SIZE);
      if (Math.abs(cx - pcx) > loadChunkRadius || Math.abs(cz - pcz) > loadChunkRadius) {
        continue;
      }
      const linkedRem = pl.linkedNodeId ? this.nodeRemainingMap.get(pl.linkedNodeId) : undefined;
      if (!shouldRenderBioPlantInChunk(pl, linkedRem)) continue;
      const chunkId = `${cx},${cz}`;
      let bucket = chunkBuckets.get(chunkId);
      if (!bucket) {
        bucket = { cx, cz, list: [] };
        chunkBuckets.set(chunkId, bucket);
      }
      bucket.list.push(pl);
    }

    // Remove chunks that no longer contain any renderable biological plants
    for (const [chunkId, chunk] of this.bioPlantChunkCache) {
      if (
        Math.abs(chunk.cx - pcx) <= loadChunkRadius &&
        Math.abs(chunk.cz - pcz) <= loadChunkRadius &&
        !chunkBuckets.has(chunkId)
      ) {
        this.bioPlantsContainer.remove(chunk.group);
        this.bioPlantChunkCache.delete(chunkId);
      }
    }

    const deadTreeProto = glbAssetManager.getNatureVariantPrototypeSync('dead_trees_a', 0);
    const tempColor = new THREE.Color();

    // 3. Build or refresh dirty chunks cleanly using GLB prototypes + organic InstancedMesh fallbacks
    for (const [chunkId, bucket] of chunkBuckets) {
      const { cx, cz, list } = bucket;
      list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      let sig = `${chunkId}|g${this.glbRevision}|${deadTreeProto ? 1 : 0}`;
      for (const pl of list) {
        const decompBucket =
          pl.stage === PlantLifecycleStage.DECOMPOSING
            ? Math.round(pl.decomposedProgress * 10)
            : 0;
        sig += `|${pl.id}:${pl.stage}:${Math.round((pl.scale || 1) * 20)}:${decompBucket}`;
      }

      const existing = this.bioPlantChunkCache.get(chunkId);
      if (existing && existing.key === sig) continue;
      if (existing) this.bioPlantsContainer.remove(existing.group);

      const formBatches = new Map<
        BioPlantVisualForm,
        Array<{ matrix: THREE.Matrix4; colorHex: number }>
      >();
      const coniferTrunkBatch: Array<{ matrix: THREE.Matrix4; colorHex: number }> = [];
      const deciduousTrunkBatch: Array<{ matrix: THREE.Matrix4; colorHex: number }> = [];
      const glbBatches = new Map<
        string,
        {
          proto: NonNullable<ReturnType<typeof glbAssetManager.getNatureVariantPrototypeSync>>;
          matrices: THREE.Matrix4[];
        }
      >();
      const accentInstances: Array<{ matrix: THREE.Matrix4; colorHex: number }> = [];

      let minY = Number.POSITIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      let instanceCount = 0;

      for (const pl of list) {
        const spec = computePlantVisualSpec(pl);
        if (!spec) continue;

        const isTreeSpecies =
          spec.speciesId === PlantSpeciesId.TREE_OAK ||
          spec.speciesId === PlantSpeciesId.TREE_PINE ||
          spec.speciesId === PlantSpeciesId.TREE_BIRCH ||
          spec.speciesId === PlantSpeciesId.TREE_PALM;

        // Prioritize real loaded GLB prototypes for biological trees & dead trees!
        if (isTreeSpecies && (spec.form === 'DEAD_WOOD' || spec.form === 'TREE_CONIFER' || spec.form === 'TREE_DECIDUOUS')) {
          const plantHash = Math.abs(hashString(pl.id));
          let targetAsset: NatureAssetId | null = null;
          let targetVariant = plantHash % 5;

          if (spec.form === 'DEAD_WOOD') {
            targetAsset = plantHash % 3 === 0 ? 'dead_trees_b' : 'dead_trees_a';
          } else if (spec.speciesId === PlantSpeciesId.TREE_PINE) {
            targetAsset = 'pine_trees';
          } else if (spec.speciesId === PlantSpeciesId.TREE_BIRCH) {
            targetAsset = 'birch_trees';
          } else if (spec.speciesId === PlantSpeciesId.TREE_PALM) {
            targetAsset = 'palm_trees';
          } else {
            targetAsset = plantHash % 3 === 0 ? 'maple_trees' : 'trees';
          }

          const proto = targetAsset
            ? glbAssetManager.getNatureVariantPrototypeSync(targetAsset, targetVariant)
            : null;
          if (proto) {
            const protoH = Math.max(1.8, proto.boundingSize.y);
            const uniformScale =
              spec.form === 'DEAD_WOOD'
                ? Math.max(0.4, pl.scale || 1)
                : Math.max(0.24, spec.scaleY / protoH);
            const droopScale = spec.stage === PlantLifecycleStage.WILTING ? 0.9 : 1.0;

            this._dummyObj.position.set(spec.x, spec.y, spec.z);
            this._dummyObj.rotation.set(
              0,
              spec.yaw,
              spec.stage === PlantLifecycleStage.WILTING ? 0.08 : 0
            );
            this._dummyObj.scale.set(
              uniformScale * droopScale,
              uniformScale,
              uniformScale * droopScale
            );
            this._dummyObj.updateMatrix();

            const batchKey = `${targetAsset}:${targetVariant}`;
            let batch = glbBatches.get(batchKey);
            if (!batch) {
              batch = { proto, matrices: [] };
              glbBatches.set(batchKey, batch);
            }
            batch.matrices.push(this._dummyObj.matrix.clone());
            minY = Math.min(minY, spec.y);
            maxY = Math.max(maxY, spec.y + protoH * uniformScale);
            instanceCount++;

            if (spec.accentColorHex !== null && spec.accentScale > 0) {
              this._dummyObj.position.set(
                spec.x,
                spec.y + protoH * uniformScale * 0.72,
                spec.z
              );
              this._dummyObj.rotation.set(0, spec.yaw, 0);
              this._dummyObj.scale.setScalar(spec.accentScale);
              this._dummyObj.updateMatrix();
              accentInstances.push({
                matrix: this._dummyObj.matrix.clone(),
                colorHex: spec.accentColorHex,
              });
            }
            continue;
          }
        }

        // Organic procedural InstancedMesh path (never geometric ConeGeometry!)
        this._dummyObj.position.set(spec.x, spec.y, spec.z);
        this._dummyObj.rotation.set(
          0,
          spec.yaw,
          spec.stage === PlantLifecycleStage.WILTING ? 0.12 : 0
        );
        this._dummyObj.scale.set(spec.scaleX, spec.scaleY, spec.scaleZ);
        this._dummyObj.updateMatrix();
        const instanceMatrix = this._dummyObj.matrix.clone();

        let batch = formBatches.get(spec.form);
        if (!batch) {
          batch = [];
          formBatches.set(spec.form, batch);
        }
        batch.push({
          matrix: instanceMatrix,
          colorHex: spec.primaryColorHex,
        });

        // Pair every procedural tree canopy with a visible tapered organic bark trunk!
        if (spec.form === 'TREE_CONIFER') {
          coniferTrunkBatch.push({
            matrix: instanceMatrix,
            colorHex: 0x563924,
          });
        } else if (spec.form === 'TREE_DECIDUOUS') {
          deciduousTrunkBatch.push({
            matrix: instanceMatrix,
            colorHex:
              spec.speciesId === PlantSpeciesId.TREE_BIRCH
                ? 0xd6cfc2
                : spec.speciesId === PlantSpeciesId.TREE_PALM
                  ? 0x7c5a3c
                  : 0x614027,
          });
        }

        minY = Math.min(minY, spec.y);
        maxY = Math.max(maxY, spec.y + spec.scaleY);
        instanceCount++;

        if (spec.accentColorHex !== null && spec.accentScale > 0) {
          this._dummyObj.position.set(
            spec.x,
            spec.y + spec.scaleY * 0.78,
            spec.z
          );
          this._dummyObj.rotation.set(0, spec.yaw, 0);
          this._dummyObj.scale.setScalar(spec.accentScale);
          this._dummyObj.updateMatrix();
          accentInstances.push({
            matrix: this._dummyObj.matrix.clone(),
            colorHex: spec.accentColorHex,
          });
        }
      }

      const chunkGroup = new THREE.Group();
      chunkGroup.name = `bio_plant_chunk_${cx}_${cz}`;
      const accentGroup = new THREE.Group();

      for (const [form, entries] of formBatches) {
        if (entries.length === 0) continue;
        const geo =
          form === 'SEED'
            ? this.bioGeoSeed
            : form === 'SPROUT'
              ? this.bioGeoSprout
              : form === 'WHEAT'
                ? this.bioGeoWheat
                : form === 'BUSH'
                  ? this.bioGeoBush
                  : form === 'TREE_CONIFER'
                    ? this.bioGeoConifer
                    : form === 'TREE_DECIDUOUS'
                      ? this.bioGeoDeciduous
                      : form === 'DEAD_WOOD'
                        ? this.bioGeoDeadSnag
                        : form === 'HUMUS'
                          ? this.bioGeoHumus
                          : this.bioGeoHerb;
        const mat = form === 'HUMUS' ? this.bioMatHumus : this.bioMatSolid;
        const inst = new THREE.InstancedMesh(geo, mat, entries.length);
        inst.userData.sharedGlbResource = true;
        inst.frustumCulled = true;
        for (let i = 0; i < entries.length; i++) {
          inst.setMatrixAt(i, entries[i].matrix);
          tempColor.setHex(entries[i].colorHex);
          inst.setColorAt(i, tempColor);
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        if (inst.boundingSphere) inst.boundingSphere.radius += 1.5;
        chunkGroup.add(inst);
      }

      // Render paired organic bark trunks for fallback procedural bio-trees
      if (coniferTrunkBatch.length > 0) {
        const inst = new THREE.InstancedMesh(
          this.bioGeoConiferTrunk,
          this.bioMatBark,
          coniferTrunkBatch.length
        );
        inst.userData.sharedGlbResource = true;
        inst.frustumCulled = true;
        for (let i = 0; i < coniferTrunkBatch.length; i++) {
          inst.setMatrixAt(i, coniferTrunkBatch[i].matrix);
          tempColor.setHex(coniferTrunkBatch[i].colorHex);
          inst.setColorAt(i, tempColor);
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        if (inst.boundingSphere) inst.boundingSphere.radius += 1.5;
        chunkGroup.add(inst);
      }

      if (deciduousTrunkBatch.length > 0) {
        const inst = new THREE.InstancedMesh(
          this.bioGeoDeciduousTrunk,
          this.bioMatBark,
          deciduousTrunkBatch.length
        );
        inst.userData.sharedGlbResource = true;
        inst.frustumCulled = true;
        for (let i = 0; i < deciduousTrunkBatch.length; i++) {
          inst.setMatrixAt(i, deciduousTrunkBatch[i].matrix);
          tempColor.setHex(deciduousTrunkBatch[i].colorHex);
          inst.setColorAt(i, tempColor);
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        if (inst.boundingSphere) inst.boundingSphere.radius += 1.5;
        chunkGroup.add(inst);
      }

      // Render real instanced GLB prototypes for living & dead biological trees
      const bioRealShadows = quality.enableRealShadows && !this.bundle.isSoftwareGl;
      for (const batch of glbBatches.values()) {
        if (batch.matrices.length === 0) continue;
        for (const part of batch.proto.parts) {
          const inst = new THREE.InstancedMesh(part.geometry, part.material, batch.matrices.length);
          inst.userData.sharedGlbResource = true;
          inst.frustumCulled = true;
          inst.castShadow = bioRealShadows;
          inst.receiveShadow = false;
          for (let i = 0; i < batch.matrices.length; i++) {
            inst.setMatrixAt(i, batch.matrices[i]);
          }
          inst.instanceMatrix.needsUpdate = true;
          inst.computeBoundingSphere();
          if (inst.boundingSphere) inst.boundingSphere.radius += 2.6;
          chunkGroup.add(inst);
        }
      }

      if (accentInstances.length > 0) {
        const accentInst = new THREE.InstancedMesh(
          this.bioGeoAccent,
          this.bioMatAccent,
          accentInstances.length
        );
        accentInst.userData.sharedGlbResource = true;
        accentInst.frustumCulled = true;
        for (let i = 0; i < accentInstances.length; i++) {
          accentInst.setMatrixAt(i, accentInstances[i].matrix);
          tempColor.setHex(accentInstances[i].colorHex);
          accentInst.setColorAt(i, tempColor);
        }
        accentInst.instanceMatrix.needsUpdate = true;
        if (accentInst.instanceColor) accentInst.instanceColor.needsUpdate = true;
        accentInst.computeBoundingSphere();
        if (accentInst.boundingSphere) accentInst.boundingSphere.radius += 1.2;
        accentGroup.add(accentInst);
        chunkGroup.add(accentGroup);
      }

      this.bioPlantsContainer.add(chunkGroup);
      const midX = cx * BIO_PLANT_CHUNK_SIZE + BIO_PLANT_CHUNK_SIZE * 0.5;
      const midZ = cz * BIO_PLANT_CHUNK_SIZE + BIO_PLANT_CHUNK_SIZE * 0.5;
      const midY =
        Number.isFinite(minY) && Number.isFinite(maxY)
          ? (minY + maxY) * 0.5
          : TerrainEngine.getHeight(midX, midZ) + 1.5;
      const halfH =
        Number.isFinite(minY) && Number.isFinite(maxY) ? Math.max(1.5, (maxY - minY) * 0.5) : 3;
      const boundingRadius = Math.hypot(
        BIO_PLANT_CHUNK_SIZE * 0.5 + 2.5,
        halfH,
        BIO_PLANT_CHUNK_SIZE * 0.5 + 2.5
      );

      this.bioPlantChunkCache.set(chunkId, {
        cx,
        cz,
        key: sig,
        group: chunkGroup,
        accentGroup,
        instanceCount,
        centerX: midX,
        centerY: midY,
        centerZ: midZ,
        boundingRadius,
        inRange: true,
        wasInFrustum: true,
      });
    }

    // 4. Buffered distance, shadow-LOD & frustum hysteresis without regenerating world positions
    const enterMax = maxRange + BIO_PLANT_CHUNK_SIZE * 0.85;
    const exitMax = enterMax + CULL_DISTANCE_HYSTERESIS;
    const bioRealShadowsLod = quality.enableRealShadows && !this.bundle.isSoftwareGl;
    for (const chunk of this.bioPlantChunkCache.values()) {
      const dist = Math.hypot(chunk.centerX - playerX, chunk.centerZ - playerZ);
      chunk.inRange = computeDistanceHysteresis(chunk.inRange, dist, enterMax, exitMax);
      if (!chunk.inRange) {
        chunk.group.visible = false;
        chunk.wasInFrustum = false;
        continue;
      }
      const pad = chunk.wasInFrustum ? FRUSTUM_HYSTERESIS_EXIT_PAD : FRUSTUM_HYSTERESIS_ENTER_PAD;
      const inFrustum = this.isSphereInFrustum(
        chunk.centerX,
        chunk.centerY,
        chunk.centerZ,
        chunk.boundingRadius + pad
      );
      chunk.wasInFrustum = inFrustum;
      chunk.group.visible = inFrustum;
      chunk.accentGroup.visible = inFrustum && dist <= 40;
      if (inFrustum) {
        const castNearBioShadow = bioRealShadowsLod && dist <= 44;
        for (const child of chunk.group.children) {
          if ((child as THREE.InstancedMesh).isInstancedMesh && child !== chunk.accentGroup) {
            child.castShadow = castNearBioShadow;
          }
        }
      }
    }
  }

  private isSphereInFrustum(x: number, y: number, z: number, radius: number): boolean {
    this._cullSphere.center.set(x, y, z);
    this._cullSphere.radius = radius;
    return this._frustum.intersectsSphere(this._cullSphere);
  }

  private updateTropicalRuinLandmarks(
    playerX: number,
    playerZ: number,
    maxDrawRange: number
  ): void {
    const enterDist = maxDrawRange;
    const exitDist = maxDrawRange + CULL_DISTANCE_HYSTERESIS;
    const evictDist = maxDrawRange + CULL_CACHE_EVICT_BUFFER;
    const activeIds = new Set<string>();

    for (const ruin of TROPICAL_RUIN_LANDMARKS) {
      const dist = Math.hypot(ruin.x - playerX, ruin.z - playerZ);
      let entry = this.ruinLandmarkCache.get(ruin.id);
      if (entry && dist > evictDist) continue;
      if (!entry && dist > enterDist) continue;

      const proto = glbAssetManager.getNatureVariantPrototypeSync(ruin.assetId, 0);
      if (!proto) continue;

      activeIds.add(ruin.id);
      const key = `${ruin.id}|${this.glbRevision}`;
      if (!entry || entry.key !== key) {
        if (entry) {
          this.ruinsContainer.remove(entry.group);
        }
        const grp = glbAssetManager.instantiateNatureVariant(ruin.assetId, 0, ruin.scale);
        if (!grp) continue;
        const y = TerrainEngine.getHeight(ruin.x, ruin.z) + ruin.yOffset;
        grp.position.set(ruin.x, y, ruin.z);
        grp.rotation.y = ruin.yawRad;
        grp.traverse((child) => {
          child.userData.sharedGlbResource = true;
          const m = child as THREE.Mesh;
          if (m.isMesh) {
            m.castShadow = true;
            m.receiveShadow = true;
          }
        });
        this.ruinsContainer.add(grp);

        const bounds = computeObjectBoundingSphere(grp, ruin.x, y, ruin.z, 3.2);
        entry = {
          key,
          group: grp,
          centerOffsetY: bounds.centerOffsetY,
          boundingRadius: bounds.radius,
          inRange: entry ? entry.inRange : dist <= enterDist,
          wasInFrustum: entry ? entry.wasInFrustum : true,
        };
        this.ruinLandmarkCache.set(ruin.id, entry);
      }

      entry.inRange = computeDistanceHysteresis(entry.inRange, dist, enterDist, exitDist);
      if (!entry.inRange) {
        entry.group.visible = false;
        entry.wasInFrustum = false;
        continue;
      }

      const pad = entry.wasInFrustum ? FRUSTUM_HYSTERESIS_EXIT_PAD : FRUSTUM_HYSTERESIS_ENTER_PAD;
      const inFrustum = this.isSphereInFrustum(
        ruin.x,
        entry.group.position.y + entry.centerOffsetY,
        ruin.z,
        entry.boundingRadius + pad
      );
      entry.wasInFrustum = inFrustum;
      entry.group.visible = inFrustum;
    }

    for (const [id, entry] of this.ruinLandmarkCache) {
      if (!activeIds.has(id)) {
        this.ruinsContainer.remove(entry.group);
        this.ruinLandmarkCache.delete(id);
      }
    }
  }

  private updateVillageEnvironmentProps(
    playerX: number,
    playerZ: number,
    maxDrawRange: number
  ): void {
    const enterDist = maxDrawRange;
    const exitDist = maxDrawRange + CULL_DISTANCE_HYSTERESIS;
    const evictDist = maxDrawRange + CULL_CACHE_EVICT_BUFFER;
    const structureRev = glbAssetManager.getStructureRevision();
    const activeIds = new Set<string>();

    for (const prop of VILLAGE_ENVIRONMENT_PROPS) {
      const dist = Math.hypot(prop.x - playerX, prop.z - playerZ);
      let entry = this.villagePropCache.get(prop.id);
      if (entry && dist > evictDist) continue;
      if (!entry && dist > enterDist) continue;

      if (!glbAssetManager.hasStructureBundle(prop.assetId)) {
        void glbAssetManager.ensureStructureBundleLoaded(prop.assetId);
        continue;
      }

      activeIds.add(prop.id);
      const key = `${prop.id}|${structureRev}`;
      if (!entry || entry.key !== key) {
        if (entry) {
          this.villagePropsContainer.remove(entry.group);
        }
        const fitMode = prop.scaleMode ?? 'FOOTPRINT';
        const grp = glbAssetManager.instantiateStructureGlbSync(prop.assetId, {
          fitMode,
          targetHeight: fitMode === 'HEIGHT' ? prop.targetMeters : undefined,
          targetWidth: fitMode === 'FOOTPRINT' ? prop.targetMeters : undefined,
        });
        if (!grp) continue;
        const baseY = prop.onWater
          ? TerrainEngine.WATER_LEVEL + 0.03 + (prop.yOffset ?? 0)
          : TerrainEngine.getHeight(prop.x, prop.z) + (prop.yOffset ?? 0);
        grp.position.set(prop.x, baseY, prop.z);
        grp.rotation.y = prop.yawRad;
        this.villagePropsContainer.add(grp);

        const bounds = computeObjectBoundingSphere(grp, prop.x, baseY, prop.z, 2.2);
        entry = {
          key,
          group: grp,
          baseY,
          centerOffsetY: bounds.centerOffsetY,
          boundingRadius: bounds.radius,
          inRange: entry ? entry.inRange : dist <= enterDist,
          wasInFrustum: entry ? entry.wasInFrustum : true,
        };
        this.villagePropCache.set(prop.id, entry);
      }

      entry.inRange = computeDistanceHysteresis(entry.inRange, dist, enterDist, exitDist);
      if (!entry.inRange) {
        entry.group.visible = false;
        entry.wasInFrustum = false;
        continue;
      }

      const pad = entry.wasInFrustum ? FRUSTUM_HYSTERESIS_EXIT_PAD : FRUSTUM_HYSTERESIS_ENTER_PAD;
      const inFrustum = this.isSphereInFrustum(
        prop.x,
        entry.baseY + entry.centerOffsetY,
        prop.z,
        entry.boundingRadius + pad
      );
      entry.wasInFrustum = inFrustum;
      entry.group.visible = inFrustum;

      if (inFrustum && prop.onWater) {
        const phase = prop.bobPhase ?? 0;
        entry.group.position.y = entry.baseY + Math.sin(this.animTime * 1.8 + phase) * 0.032;
        entry.group.rotation.z = Math.cos(this.animTime * 1.3 + phase) * 0.035;
      }
    }

    for (const [id, entry] of this.villagePropCache) {
      if (!activeIds.has(id)) {
        this.villagePropsContainer.remove(entry.group);
        this.villagePropCache.delete(id);
      }
    }
  }

  private ensureRain(count: number): void {
    if (this.rainCountBuilt === count && this.rainMesh) return;
    this.rainCountBuilt = count;
    if (this.rainMesh) {
      this.scene.remove(this.rainMesh);
      this.rainMesh.geometry.dispose();
      (this.rainMesh.material as THREE.Material).dispose();
      this.rainMesh = null;
    }
    if (count <= 0) return;

    const dropGeo = new THREE.BoxGeometry(0.045, 0.85, 0.045);
    const dropMat = new THREE.MeshBasicMaterial({
      color: 0xc2e2fa,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const mesh = new THREE.InstancedMesh(dropGeo, dropMat, count);
    mesh.frustumCulled = false;
    this.rainMesh = mesh;
    this.scene.add(mesh);
  }

  private setExteriorWorldVisible(visible: boolean): void {
    if (this.exteriorWorldVisible === visible) return;
    this.exteriorWorldVisible = visible;
    if (this.terrainMesh) this.terrainMesh.visible = visible;
    this.waterMesh.visible = visible;
    this.skyDomeMesh.visible = visible;
    this.sunMoonOrb.visible = visible;
    this.cloudsGroup.visible = visible;
    this.landmarksGroup.visible = visible;
    this.ruinsContainer.visible = visible;
    this.villagePropsContainer.visible = visible;
    this.plazaDisk.visible = visible && this.plazaDisk.visible;
    this.plazaRing.visible = visible && this.plazaRing.visible;
    this.roadsContainer.visible = visible;
    this.buildingsContainer.visible = visible;
    this.skylineGroup.visible = visible;
    this.gravesContainer.visible = visible;
    this.nodesContainer.visible = visible;
    this.bioPlantsContainer.visible = visible;
    this.glbVegContainer.visible = visible;
    this.mannequinContainer.visible = visible;
    this.wildlifeContainer.visible = visible;
    this.constructionGroup.visible = visible;
    if (this.grassMesh) this.grassMesh.visible = visible;
    if (this.rainMesh) this.rainMesh.visible = visible;
    if (!visible) {
      this.placementHolo.visible = false;
      this.waypointPillar.visible = false;
      for (const puff of this.smokePuffs) puff.mesh.visible = false;
    }
    this.sunLight.visible = visible;
    this.fillLight.visible = visible;
    this.hemiLight.visible = visible;
    this.lanternLight.visible = visible;
    this.interiorContainer.visible = !visible;
  }

  private renderInteriorFrame(
    dt: number,
    nowMs: number,
    state: EverworldUiState,
    bld: Building
  ): void {
    const quality = GRAPHICS_QUALITY_META[state.graphicsQuality];
    const p = state.player;
    const isNight = isWorldNight(state.time);
    const daylight = computeDaylightFactor(state.time);

    if (this.renderedInteriorBuildingId !== bld.id) {
      this.renderedInteriorBuildingId = bld.id;
      this.smoothCamX = Number.NaN;
      this.smoothTargetX = Number.NaN;
      this.heroRenderX = Number.NaN;
    }

    this.setExteriorWorldVisible(false);
    this.interiorContainer.visible = true;

    // Lazy-build & cache interior room by building + archetype + level
    const archetype = getInteriorArchetype(bld, state.npcs);
    const cacheKey = `${bld.id}|${archetype}|${bld.level}`;
    let roomBundle = this.interiorCache.get(cacheKey);
    if (!roomBundle) {
      roomBundle = buildInteriorSceneBundle(bld, state.npcs, isNight);
      this.interiorCache.set(cacheKey, roomBundle);
      this.interiorContainer.add(roomBundle.root);
    }
    for (const [k, entry] of this.interiorCache) {
      entry.root.visible = k === cacheKey;
    }

    const spec = roomBundle.spec;

    // Warm interior background & fog (zero sky/void leak)
    this.skyColor.setHex(spec.ambientHex).multiplyScalar(0.55);
    this.fog.color.copy(this.skyColor);
    this.fog.density = 0.014;
    this.bundle.renderer.toneMappingExposure = isNight ? 1.02 : 1.08;

    // Animate warm hearth flames, window daylight glow & swinging exit door
    roomBundle.hemiLight.intensity = isNight ? 0.78 : 0.92 + daylight * 0.25;
    roomBundle.hearthLight.intensity =
      (isNight ? 3.2 : 2.35) +
      Math.sin(this.animTime * 7.4) * 0.22 +
      Math.cos(this.animTime * 11.3) * 0.14;
    for (let i = 0; i < roomBundle.flameMeshes.length; i++) {
      const fm = roomBundle.flameMeshes[i];
      const flicker = 0.9 + Math.sin(this.animTime * 9.5 + i * 1.7) * 0.15;
      fm.scale.set(flicker, 0.85 + Math.cos(this.animTime * 12.1 + i) * 0.22, flicker);
    }
    for (const paneMat of roomBundle.windowPaneMaterials) {
      paneMat.color.setHex(isNight ? 0x263959 : 0xcce8ff);
      paneMat.emissive.setHex(isNight ? 0x1a2a47 : 0xffe5b8);
      paneMat.emissiveIntensity = isNight ? 0.42 : 0.45 + daylight * 0.55;
    }
    if (roomBundle.doorPivot) {
      const distExit = Math.hypot(p.x - spec.exitDoor.x, p.z - spec.exitDoor.z);
      const targetSwing = distExit < 1.85 ? -0.95 : 0;
      roomBundle.doorPivot.rotation.y = lerp(
        roomBundle.doorPivot.rotation.y,
        targetSwing,
        1 - Math.exp(-9 * dt)
      );
    }

    // Interior camera smoothly chasing hero & clamped strictly inside walls/ceiling
    const desiredTargetX = p.x;
    const desiredTargetY = p.y + 1.32;
    const desiredTargetZ = p.z;
    const targetAlpha = 1 - Math.exp(-16 * dt);
    if (Number.isNaN(this.smoothTargetX)) {
      this.smoothTargetX = desiredTargetX;
      this.smoothTargetY = desiredTargetY;
      this.smoothTargetZ = desiredTargetZ;
    } else {
      this.smoothTargetX = lerp(this.smoothTargetX, desiredTargetX, targetAlpha);
      this.smoothTargetY = lerp(this.smoothTargetY, desiredTargetY, targetAlpha);
      this.smoothTargetZ = lerp(this.smoothTargetZ, desiredTargetZ, targetAlpha);
    }

    const interiorDist = Math.max(3.6, Math.min(6.2, this.cameraDistance * 0.44));
    const interiorPitch = Math.max(0.2, Math.min(0.68, this.cameraPitchRad));
    const horizDist = Math.cos(interiorPitch) * interiorDist;
    const rawCamX = this.smoothTargetX - Math.sin(this.cameraYawRad) * horizDist;
    const rawCamY = this.smoothTargetY + Math.sin(interiorPitch) * interiorDist;
    const rawCamZ = this.smoothTargetZ - Math.cos(this.cameraYawRad) * horizDist;

    const [safeX, safeY, safeZ] = clampInteriorCameraPosition(
      this.smoothTargetX,
      this.smoothTargetY,
      this.smoothTargetZ,
      rawCamX,
      rawCamY,
      rawCamZ,
      spec
    );

    const camAlpha = 1 - Math.exp(-18 * dt);
    if (Number.isNaN(this.smoothCamX)) {
      this.smoothCamX = safeX;
      this.smoothCamY = safeY;
      this.smoothCamZ = safeZ;
    } else {
      this.smoothCamX = lerp(this.smoothCamX, safeX, camAlpha);
      this.smoothCamY = lerp(this.smoothCamY, safeY, camAlpha);
      this.smoothCamZ = lerp(this.smoothCamZ, safeZ, camAlpha);
    }

    this.camera.position.set(this.smoothCamX, this.smoothCamY, this.smoothCamZ);
    this.camera.lookAt(this.smoothTargetX, this.smoothTargetY, this.smoothTargetZ);
    this.camera.updateMatrixWorld();
    this._projScreenMatrix.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse
    );
    this._frustum.setFromProjectionMatrix(this._projScreenMatrix);

    // Render Hero inside room (groundY = 0)
    const targetFacingDeg = 90 - (p.facingAngle * 180) / Math.PI;
    const prevRenderX = this.heroRenderX;
    const prevRenderZ = this.heroRenderZ;
    if (Number.isNaN(this.heroRenderX)) {
      this.heroRenderX = p.x;
      this.heroRenderY = p.y;
      this.heroRenderZ = p.z;
      this.heroRenderFacingDeg = targetFacingDeg;
    } else {
      const heroPosLerp = 1 - Math.exp(-26 * dt);
      const heroRotLerp = 1 - Math.exp(-18 * dt);
      this.heroRenderX = lerp(this.heroRenderX, p.x, heroPosLerp);
      this.heroRenderY = lerp(this.heroRenderY, p.y, heroPosLerp);
      this.heroRenderZ = lerp(this.heroRenderZ, p.z, heroPosLerp);
      this.heroRenderFacingDeg = lerpAngleDeg(
        this.heroRenderFacingDeg,
        targetFacingDeg,
        heroRotLerp
      );
    }

    let activeSkeletonCount = 0;
    let activeControllerCount = 0;

    const heroSpec = selectCharacterVariantForHero(p.profile, p.equippedTool);
    const heroSig = characterAssetManager.getReadinessSignature(heroSpec);
    if (
      characterAssetManager.isCharacterReady(heroSpec) &&
      (!this.heroGlbChar || this.heroGlbSignature !== heroSig)
    ) {
      const nextHero = characterAssetManager.instantiateCharacterSync(heroSpec, 'IDLE', 0);
      if (nextHero) {
        if (this.heroGlbChar) {
          this.scene.remove(this.heroGlbChar.root);
          this.heroGlbChar.dispose();
        }
        this.heroGlbChar = nextHero;
        this.heroGlbSignature = heroSig;
        this.scene.add(nextHero.root);
      }
    }

    if (this.heroGlbChar) {
      this.heroRig.root.visible = false;
      this.heroGlbChar.root.visible = true;
      activeSkeletonCount++;
      activeControllerCount++;
      const movedDist = Number.isNaN(prevRenderX)
        ? 0
        : Math.hypot(this.heroRenderX - prevRenderX, this.heroRenderZ - prevRenderZ);
      const isMovingHoriz = movedDist / Math.max(dt, 0.001) > 0.3;
      const heroAnim = mapPlayerAnimStateToCharacterAnim(
        p.animState,
        p.equippedTool,
        isMovingHoriz
      );
      this.heroGlbChar.setAnimState(heroAnim, p.animState === PlayerAnimState.RUN ? 1.15 : 1.0);
      this.heroGlbChar.updateAnimation(dt);
      this.heroGlbChar.setShadowsEnabled(false, quality.enableShadowDisks);
      this.heroGlbChar.setSelectionVisible(true);
      this.heroGlbChar.setNightMode(false);
      this.heroGlbChar.setTransform(
        this.heroRenderX,
        this.heroRenderY,
        this.heroRenderZ,
        0,
        this.heroRenderFacingDeg
      );
    } else {
      this.heroRig.root.visible = true;
      updateHumanoidRig(
        this.heroRig,
        {
          skinHex: p.profile.skinToneHex,
          tunicHex: p.profile.cloakColorHex,
          accentHex: 0xd9ad5b,
          hairHex: p.profile.hairColorHex,
          eyeHex: p.profile.eyeColorHex,
          bodyBuild: p.profile.bodyBuild,
          gender: p.profile.gender,
          attireStyle: p.profile.attireStyle,
          hairStyle: p.profile.hairStyle,
          facePreset: p.profile.facePreset,
          accessory: NpcAccessory.NONE,
          heldTool: p.equippedTool,
          isHero: true,
          isNight: false,
          showSelectionRing: true,
          enableShadows: quality.enableShadowDisks,
        },
        p.animState,
        this.animTime,
        this.heroRenderX,
        this.heroRenderY,
        this.heroRenderZ,
        0,
        this.heroRenderFacingDeg
      );
    }

    // Render up to 8 indoor NPCs currently inside this building at their assigned room slots
    const indoorNpcs = state.npcs.filter((n) => n.insideBuildingId === bld.id).slice(0, 8);
    const activeIndoorNpcIds = new Set<string>();
    const selectedNpcId =
      state.selectedTarget?.kind === 'npc' ? state.selectedTarget.npcId : null;
    const indoorNpcPositions: Array<{ npc: EverworldUiState['npcs'][number]; x: number; z: number }> = [];

    for (let i = 0; i < indoorNpcs.length; i++) {
      const npc = indoorNpcs[i];
      activeIndoorNpcIds.add(npc.id);
      const slotPos = getIndoorNpcTransform(npc, i, spec);
      indoorNpcPositions.push({ npc, x: slotPos.x, z: slotPos.z });

      let entry = this.npcCache.get(npc.id);
      if (!entry) {
        const rig = createHumanoidRig();
        this.npcsContainer.add(rig.root);
        entry = {
          rig,
          glbChar: null,
          glbSignature: '',
          lodAccum: 0,
          renderX: slotPos.x,
          renderY: 0,
          renderZ: slotPos.z,
          renderFacingDeg: slotPos.facingDeg,
        };
        this.npcCache.set(npc.id, entry);
      } else {
        entry.renderX = slotPos.x;
        entry.renderY = 0;
        entry.renderZ = slotPos.z;
        entry.renderFacingDeg = slotPos.facingDeg;
      }

      const npcSpec = selectCharacterVariantForNpc(npc);
      const desiredSig = characterAssetManager.getReadinessSignature(npcSpec);
      if (
        characterAssetManager.isCharacterReady(npcSpec) &&
        (!entry.glbChar || entry.glbSignature !== desiredSig)
      ) {
        const initAnim = mapNpcStateToCharacterAnim(npc, false, isNight);
        const nextGlb = characterAssetManager.instantiateCharacterSync(npcSpec, initAnim, i * 0.7);
        if (nextGlb) {
          if (entry.glbChar) {
            this.npcsContainer.remove(entry.glbChar.root);
            entry.glbChar.dispose();
          }
          entry.glbChar = nextGlb;
          entry.glbSignature = desiredSig;
          entry.rig.root.visible = false;
          this.npcsContainer.add(nextGlb.root);
        }
      }

      if (entry.glbChar) {
        entry.rig.root.visible = false;
        entry.glbChar.root.visible = true;
        activeSkeletonCount++;
        activeControllerCount++;
        const charAnim = mapNpcStateToCharacterAnim(npc, false, isNight);
        entry.glbChar.setAnimState(charAnim, 1.0);
        entry.glbChar.updateAnimation(dt);
        entry.glbChar.setShadowsEnabled(false, quality.enableShadowDisks);
        entry.glbChar.setNightMode(false);
        entry.glbChar.setSelectionVisible(selectedNpcId === npc.id);
        entry.glbChar.setTransform(slotPos.x, 0, slotPos.z, 0, slotPos.facingDeg);
      } else {
        entry.rig.root.visible = true;
        const occMeta = OCCUPATION_INFO[npc.occupation];
        updateHumanoidRig(
          entry.rig,
          {
            skinHex: npc.appearance.skinColorHex,
            tunicHex: npc.appearance.outfitPrimaryHex ?? occMeta.primaryColorHex,
            accentHex: npc.appearance.outfitAccentHex ?? occMeta.accentColorHex,
            hairHex: npc.appearance.hairColorHex,
            eyeHex: 0x262626,
            bodyBuild: HeroBodyBuild.BALANCED,
            gender: HeroGender.NEUTRAL,
            attireStyle: HeroAttireStyle.TRAVELER,
            hairStyle: HeroHairStyle.SHORT_CROP,
            facePreset: HeroFacePreset.RESOLUTE,
            accessory: npc.appearance.accessory ?? NpcAccessory.NONE,
            heldTool: null,
            glbWeaponId: null,
            isHero: false,
            isNight: false,
            showSelectionRing: selectedNpcId === npc.id,
            enableShadows: quality.enableShadowDisks,
          },
          PlayerAnimState.IDLE,
          this.animTime + i * 0.6,
          slotPos.x,
          0,
          slotPos.z,
          0,
          slotPos.facingDeg
        );
      }
    }

    // Hide all outdoor NPCs while inside
    for (const [id, entry] of this.npcCache) {
      if (!activeIndoorNpcIds.has(id)) {
        entry.rig.root.visible = false;
        if (entry.glbChar) entry.glbChar.root.visible = false;
      }
    }

    this.bundle.renderer.render(this.scene, this.camera);

    // Emit decluttered indoor NPC labels + exit door cue
    if (nowMs - this.lastMarkerEmitMs >= 32) {
      this.lastMarkerEmitMs = nowMs;
      const vw = Math.max(1, this.container.clientWidth);
      const vh = Math.max(1, this.container.clientHeight);
      const markers: ProjectedMarker[] = [];

      const exitPt = this.projectPoint(spec.exitDoor.x, 1.55, spec.exitDoor.z - 0.15, vw, vh);
      if (exitPt && Math.hypot(p.x - spec.exitDoor.x, p.z - spec.exitDoor.z) < 4.5) {
        markers.push({
          id: `door_exit_${bld.id}`,
          label: `Keluar • ${bld.name} (E)`,
          sx: exitPt[0],
          sy: exitPt[1],
          kind: 'DOOR',
        });
      }

      const npcCandidates: NpcMarkerCandidate[] = [];
      for (const item of indoorNpcPositions) {
        const pt = this.projectPoint(item.x, 2.25, item.z, vw, vh);
        if (!pt) continue;
        npcCandidates.push({
          id: item.npc.id,
          label: `${item.npc.name} (${OCCUPATION_INFO[item.npc.occupation].displayName})`,
          sx: pt[0],
          sy: pt[1],
          dist: Math.hypot(item.x - p.x, item.z - p.z),
          isSelected: selectedNpcId === item.npc.id,
          emotion: item.npc.emotion,
          aiAction: (item.npc.aiActionTimer ?? 0) > 0 ? item.npc.aiAction : null,
          speechBubble: (item.npc.lastDialogueTimer ?? 0) > 0 ? item.npc.lastDialogue ?? null : null,
        });
      }
      markers.push(...filterAndDeclutterNpcMarkers(npcCandidates, vw, vh, 5, 12));
      this.callbacks.onMarkers(markers, vw, vh);
    }

    if (nowMs - this.lastTelemetryEmitMs >= 1000) {
      this.lastTelemetryEmitMs = nowMs;
      glbAssetManager.updateRuntimeCounters(activeSkeletonCount, activeControllerCount, 0);
      this.callbacks.onTelemetry(this.currentFps, 1);
    }
  }

  private renderFrame(dt: number, nowMs: number): void {
    const state = this.latestState;
    const quality = GRAPHICS_QUALITY_META[state.graphicsQuality];
    this.applyGraphicsQuality(state.graphicsQuality);
    const p = state.player;
    const inGame = state.flowStage === GameFlowStage.IN_GAME;

    // 0. If player is inside an enterable building interior, render the live 3D interior room
    if (inGame && state.activeInteriorBuildingId) {
      const activeBld = state.buildings.find((b) => b.id === state.activeInteriorBuildingId);
      if (activeBld) {
        this.renderInteriorFrame(dt, nowMs, state, activeBld);
        return;
      }
    }

    if (this.renderedInteriorBuildingId !== null) {
      this.renderedInteriorBuildingId = null;
      this.smoothCamX = Number.NaN;
      this.smoothTargetX = Number.NaN;
      this.heroRenderX = Number.NaN;
    }
    this.setExteriorWorldVisible(true);

    // 1. Terrain mesh rebuild when moved >10m, roads added, or quality preset changed
    const needsTerrain =
      !this.terrainMesh ||
      this.terrainPreset !== state.graphicsQuality ||
      this.terrainRoadCount !== state.roads.length ||
      Math.hypot(p.x - this.terrainCenterX, p.z - this.terrainCenterZ) > 10;

    if (needsTerrain) {
      this.terrainCenterX = p.x;
      this.terrainCenterZ = p.z;
      this.terrainPreset = state.graphicsQuality;
      this.terrainRoadCount = state.roads.length;
      const geo = buildTerrainGeometry(
        p.x,
        p.z,
        state.roads,
        quality.terrainRadius,
        quality.terrainStep
      );
      if (this.terrainMesh) {
        this.terrainMesh.geometry.dispose();
        this.terrainMesh.geometry = geo;
      } else {
        this.terrainMesh = new THREE.Mesh(geo, this.terrainMat);
        this.terrainMesh.receiveShadow = true;
        this.terrainMesh.castShadow = false;
        this.scene.add(this.terrainMesh);
      }

      // Keep world-locked subdivided water mesh aligned with terrain radius & fresh shoreline depth
      const waterRadius = Math.max(quality.terrainRadius + 16, 108);
      const waterSegs = this.bundle.isAndroidOrMobile ? 34 : 44;
      const newWaterGeo = buildWaterSurfaceGeometry(p.x, p.z, waterRadius, waterSegs);
      this.waterMesh.geometry.dispose();
      this.waterMesh.geometry = newWaterGeo;
    }

    // 2. Sky Dome, Fog, 3-Point Sun/Fill Lighting, Texel-Snapped Shadows & Dynamic Lantern
    const daylight = computeDaylightFactor(state.time);
    const h = state.time.minuteOfDay / 60;
    const sunAngle = ((h - 6) / 12) * Math.PI;
    const sunX = Math.cos(sunAngle);
    const sunY = Math.max(0.22, Math.sin(sunAngle));
    const sunZ = 0.35;

    const palette = computeAtmospherePalette(h, state.weather, state.lightningFlashAlpha);
    this.skyColor.setRGB(palette.horizon[0], palette.horizon[1], palette.horizon[2]);
    this.fog.color.copy(this.skyColor);
    this.fog.density =
      state.weather === WeatherType.KABUT
        ? 0.0185
        : state.weather === WeatherType.BADAI_PETIR
          ? 0.013
          : state.weather === WeatherType.HUJAN
            ? 0.0102
            : 0.0052;
    this.updateSkyDomeColors(palette);
    this.skyDomeMesh.position.set(p.x, p.y * 0.15, p.z);

    // Snap shadow anchor to shadow-map texel grid to eliminate shadow shimmer on movement
    const realShadows = quality.enableRealShadows && !this.bundle.isSoftwareGl;
    const shadowMapDim = this.bundle.isAndroidOrMobile
      ? Math.min(quality.shadowMapSize, 1024)
      : Math.max(512, quality.shadowMapSize);
    const texelWorld = realShadows ? (quality.shadowRange * 2) / shadowMapDim : 1;
    const snapAnchorX = Math.round(p.x / texelWorld) * texelWorld;
    const snapAnchorZ = Math.round(p.z / texelWorld) * texelWorld;

    const lightStrength = 0.34 + daylight * 1.24;
    this.sunLight.target.position.set(snapAnchorX, p.y, snapAnchorZ);
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.position.set(
      snapAnchorX + sunX * 48,
      p.y + sunY * 52,
      snapAnchorZ + sunZ * 48
    );
    this.sunLight.color.setRGB(palette.sunColor[0], palette.sunColor[1], palette.sunColor[2]);
    this.sunLight.intensity = lightStrength;

    this.fillLight.position.set(p.x - sunX * 26, p.y + 20, p.z - sunZ * 26);
    this.fillLight.color.setRGB(palette.fillColor[0], palette.fillColor[1], palette.fillColor[2]);
    this.fillLight.intensity = 0.24 + daylight * 0.22;

    this.hemiLight.color.setRGB(palette.hemiSky[0], palette.hemiSky[1], palette.hemiSky[2]);
    this.hemiLight.groundColor.setRGB(
      palette.hemiGround[0],
      palette.hemiGround[1],
      palette.hemiGround[2]
    );
    this.hemiLight.intensity = 0.42 + daylight * 0.56;
    this.bundle.renderer.toneMappingExposure = palette.exposure;

    const isNight = isWorldNight(state.time);
    const crystalLanterns = state.unlockedTechIds.includes('tech_crystal_lanterns');

    if (quality.enableDynamicLights && (isNight || crystalLanterns)) {
      let bestSource: Building | null = null;
      let bestD = 28;
      const nearbyLightBlds = TerrainEngine.queryNearbyBuildings(p.x, p.z, 29, state.buildings);
      for (const b of nearbyLightBlds) {
        if (
          b.type === BuildingType.LANTERN_POST ||
          b.type === BuildingType.CAMPFIRE ||
          b.type === BuildingType.FORGE ||
          b.type === BuildingType.AETHER_SPIRE
        ) {
          const d = Math.hypot(b.x - p.x, b.z - p.z);
          if (d < bestD) {
            bestD = d;
            bestSource = b;
          }
        }
      }
      if (bestSource) {
        this.lanternLight.position.set(bestSource.x, bestSource.y + 2.2, bestSource.z);
        if (
          crystalLanterns &&
          (bestSource.type === BuildingType.LANTERN_POST ||
            bestSource.type === BuildingType.AETHER_SPIRE)
        ) {
          this.lanternLight.color.setRGB(0.35, 0.82, 1.0);
        } else {
          this.lanternLight.color.setRGB(1.0, 0.68, 0.28);
        }
        this.lanternLight.intensity = 3.2;
      } else {
        this.lanternLight.intensity = 0;
      }
    } else {
      this.lanternLight.intensity = 0;
    }

    // 3. Frame-rate-independent dt-based Camera Smooth Chase & Orbit
    const desiredTargetX = inGame ? p.x : TerrainEngine.VILLAGE_CENTER_X;
    const desiredTargetZ = inGame ? p.z : TerrainEngine.VILLAGE_CENTER_Z;
    const desiredTargetY =
      (inGame ? p.y : TerrainEngine.getHeight(desiredTargetX, desiredTargetZ)) + 1.38;

    const targetAlpha = 1 - Math.exp(-14 * dt);
    if (Number.isNaN(this.smoothTargetX)) {
      this.smoothTargetX = desiredTargetX;
      this.smoothTargetY = desiredTargetY;
      this.smoothTargetZ = desiredTargetZ;
    } else {
      this.smoothTargetX = lerp(this.smoothTargetX, desiredTargetX, targetAlpha);
      this.smoothTargetY = lerp(this.smoothTargetY, desiredTargetY, targetAlpha);
      this.smoothTargetZ = lerp(this.smoothTargetZ, desiredTargetZ, targetAlpha);
    }

    const effectiveYaw = inGame ? this.cameraYawRad : this.cameraYawRad + this.animTime * 0.13;
    const effectiveDist = inGame ? this.cameraDistance : 21.5;
    const shoulder = inGame ? 0.52 : 0;

    const horizDist = Math.cos(this.cameraPitchRad) * effectiveDist;
    const rightX = Math.cos(effectiveYaw) * shoulder;
    const rightZ = -Math.sin(effectiveYaw) * shoulder;
    const rawCamX = this.smoothTargetX - Math.sin(effectiveYaw) * horizDist + rightX;
    const rawCamY = this.smoothTargetY + Math.sin(this.cameraPitchRad) * effectiveDist;
    const rawCamZ = this.smoothTargetZ - Math.cos(effectiveYaw) * horizDist + rightZ;

    const [safeX, safeY, safeZ] = resolveCameraCollision(
      this.smoothTargetX,
      this.smoothTargetY,
      this.smoothTargetZ,
      rawCamX,
      rawCamY,
      rawCamZ,
      state.buildings
    );

    const camAlpha = 1 - Math.exp(-16 * dt);
    if (Number.isNaN(this.smoothCamX)) {
      this.smoothCamX = safeX;
      this.smoothCamY = safeY;
      this.smoothCamZ = safeZ;
    } else {
      this.smoothCamX = lerp(this.smoothCamX, safeX, camAlpha);
      this.smoothCamY = lerp(this.smoothCamY, safeY, camAlpha);
      this.smoothCamZ = lerp(this.smoothCamZ, safeZ, camAlpha);
    }

    this.camera.position.set(this.smoothCamX, this.smoothCamY, this.smoothCamZ);
    this.camera.lookAt(this.smoothTargetX, this.smoothTargetY, this.smoothTargetZ);
    this.camera.updateMatrixWorld();
    this._projScreenMatrix.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse
    );
    this._frustum.setFromProjectionMatrix(this._projScreenMatrix);

    // 4. Sun/Moon Orb & Drifting Clouds
    this.sunMoonOrb.position.set(p.x + sunX * 82, Math.max(12, Math.abs(sunY) * 76), p.z - 55);
    (this.sunMoonOrb.material as THREE.MeshBasicMaterial).color.setHex(
      daylight < 0.35 ? 0xd9e8ff : 0xfff5bd
    );

    this.ensureClouds(quality.cloudCount);
    this.cloudsGroup.children.forEach((c) => {
      const i = (c.userData.seed as number) ?? 0;
      const cx = (((i * 29 + this.animTime * (0.9 + state.windStrength * 1.4)) % 140) + 140) % 140 - 70;
      const cz = -45 + (i % 4) * 24;
      c.position.set(p.x + cx, 26 + (i % 3) * 3.5, p.z + cz);
    });

    // 5. Realistic shoreline-aware water shader animation & Landmarks animation
    this.waterMesh.position.set(0, TerrainEngine.WATER_LEVEL, 0);
    this.waterUniforms.uTime.value = this.animTime;
    this.waterUniforms.uWind.value = state.windStrength;
    this.waterUniforms.uSkyColor.value.copy(this.skyColor);
    this.waterUniforms.uShallowColor.value.setRGB(
      lerp(0.11, 0.24, daylight),
      lerp(0.32, 0.72, daylight),
      lerp(0.38, 0.71, daylight)
    );
    this.waterUniforms.uDeepColor.value.setRGB(
      lerp(0.04, 0.08, daylight),
      lerp(0.14, 0.31, daylight),
      lerp(0.22, 0.44, daylight)
    );
    this.waterNormalMap.offset.set(
      (this.animTime * (0.028 + state.windStrength * 0.014)) % 1,
      (this.animTime * 0.019) % 1
    );
    const wMat = this.waterMesh.material as THREE.MeshStandardMaterial;
    wMat.color.setRGB(
      lerp(0.08, 0.14, daylight),
      lerp(0.24, 0.48, daylight),
      lerp(0.34, 0.59, daylight)
    );
    const ribbon = this.landmarksGroup.getObjectByName('waterfall_ribbon') as THREE.Mesh | undefined;
    if (ribbon) {
      const m = ribbon.material as THREE.MeshStandardMaterial;
      m.emissiveIntensity = 0.55 + Math.sin(this.animTime * 6) * 0.22;
    }
    const foam = this.landmarksGroup.getObjectByName('waterfall_foam');
    if (foam) {
      const pulse = 1 + Math.sin(this.animTime * 5) * 0.14;
      foam.scale.set(4.6 * pulse, 0.1, 4.2 * pulse);
    }
    const veridiaRibbon = this.landmarksGroup.getObjectByName(
      'veridia_waterfall_ribbon'
    ) as THREE.Mesh | undefined;
    if (veridiaRibbon) {
      const m = veridiaRibbon.material as THREE.MeshStandardMaterial;
      m.emissiveIntensity = 0.58 + Math.sin(this.animTime * 5.6 + 1.1) * 0.22;
    }
    const veridiaFoam = this.landmarksGroup.getObjectByName('veridia_waterfall_foam');
    if (veridiaFoam) {
      const pulse = 1 + Math.sin(this.animTime * 4.8 + 0.7) * 0.15;
      veridiaFoam.scale.set(5.4 * pulse, 0.1, 5.0 * pulse);
    }
    const frostBeacon = this.landmarksGroup.getObjectByName('frostpeak_beacon_flame');
    if (frostBeacon) {
      const flicker = 0.9 + Math.sin(this.animTime * 9.5) * 0.14;
      frostBeacon.scale.set(0.85 * flicker, 1.55 * flicker, 0.85 * flicker);
    }
    const coralBeacon = this.landmarksGroup.getObjectByName(
      'coralbay_lighthouse_orb'
    ) as THREE.Mesh | undefined;
    if (coralBeacon) {
      const m = coralBeacon.material as THREE.MeshStandardMaterial;
      m.emissiveIntensity = (isNight ? 2.1 : 1.15) + Math.sin(this.animTime * 2.8) * 0.45;
    }
    const nordBeacon = this.landmarksGroup.getObjectByName('nordwatch_beacon_flame');
    if (nordBeacon) {
      const flick = 0.92 + Math.sin(this.animTime * 8.6 + 0.5) * 0.14;
      nordBeacon.scale.set(0.9 * flick, 1.5 * flick, 0.9 * flick);
    }
    const westportBeacon = this.landmarksGroup.getObjectByName(
      'westport_lighthouse_orb'
    ) as THREE.Mesh | undefined;
    if (westportBeacon) {
      const m = westportBeacon.material as THREE.MeshStandardMaterial;
      m.emissiveIntensity = (isNight ? 2.2 : 1.2) + Math.sin(this.animTime * 2.4 + 1.2) * 0.5;
    }
    const emberBrazier = this.landmarksGroup.getObjectByName('emberhold_forge_brazier');
    if (emberBrazier) {
      const pulse = 0.92 + Math.sin(this.animTime * 6.5) * 0.12;
      emberBrazier.scale.set(pulse, 0.95 + Math.sin(this.animTime * 9) * 0.16, pulse);
    }

    // 6. Regional Urban Plaza, Tropical Ruins Landmarks & Curated Village Environment Props
    const maxDrawRange = Math.min(MAX_CULL_DISTANCE, quality.buildingRange);
    this.updateTropicalRuinLandmarks(p.x, p.z, maxDrawRange);
    this.updateVillageEnvironmentProps(p.x, p.z, maxDrawRange);

    let nearestPlazaRegion: SettlementRegion | null = null;
    let nearestPlazaDist = 96;
    for (const reg of state.regions) {
      const d = Math.hypot(reg.centerX - p.x, reg.centerZ - p.z);
      if (d < nearestPlazaDist) {
        nearestPlazaDist = d;
        nearestPlazaRegion = reg;
      }
    }
    const showPlaza =
      nearestPlazaRegion !== null &&
      (state.evolutionEra !== WorldEvolutionEra.SMALL_VILLAGE ||
        nearestPlazaRegion.id !== 'reg_everdale');
    if (showPlaza && nearestPlazaRegion) {
      const plazaR =
        state.evolutionEra === WorldEvolutionEra.THRIVING_CITY ||
        nearestPlazaRegion.id !== 'reg_everdale'
          ? 12.8
          : 9.0;
      const plazaY = TerrainEngine.getHeight(
        nearestPlazaRegion.centerX,
        nearestPlazaRegion.centerZ
      );
      this.plazaDisk.visible = true;
      this.plazaDisk.position.set(
        nearestPlazaRegion.centerX,
        plazaY + 0.04,
        nearestPlazaRegion.centerZ
      );
      this.plazaDisk.scale.set(plazaR, 1, plazaR);
      this.plazaRing.visible = true;
      this.plazaRing.position.set(
        nearestPlazaRegion.centerX,
        plazaY + 0.095,
        nearestPlazaRegion.centerZ
      );
      this.plazaRing.scale.set(plazaR, 1, plazaR);
    } else {
      this.plazaDisk.visible = false;
      this.plazaRing.visible = false;
    }

    // 7. Roads & Bridges (Terrain-conforming Catmull-Rom spline meshes, O(1) spatial query)
    const activeRoadIds = new Set<string>();
    const nearbyRoads = TerrainEngine.queryNearbyRoads(p.x, p.z, maxDrawRange + 32, state.roads);
    for (const road of nearbyRoads) {
      const mx = (road.x1 + road.x2) * 0.5;
      const mz = (road.z1 + road.z2) * 0.5;
      const halfLen = Math.hypot(road.x2 - road.x1, road.z2 - road.z1) * 0.5;
      if (Math.hypot(mx - p.x, mz - p.z) > maxDrawRange + 16 + halfLen) continue;
      activeRoadIds.add(road.id);
      const key = `${road.id}|${road.x1.toFixed(1)},${road.z1.toFixed(1)},${road.x2.toFixed(1)},${road.z2.toFixed(1)}|${road.width.toFixed(1)}|${road.isBridge ? 1 : 0}|${state.roads.length}|${isNight ? 1 : 0}|${crystalLanterns ? 1 : 0}|${state.worldConfig.environmentPreset}`;
      const existing = this.roadCache.get(road.id);
      if (!existing || existing.key !== key) {
        if (existing) {
          existing.group.traverse((child) => {
            if (child.userData.ownedDisposable && (child as THREE.Mesh).isMesh) {
              const m = child as THREE.Mesh;
              m.geometry?.dispose();
              if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
              else m.material?.dispose();
            }
          });
          this.roadsContainer.remove(existing.group);
        }
        const grp = buildRoadOrBridgeGroup(road, isNight, crystalLanterns, state.roads);
        this.roadsContainer.add(grp);
        this.roadCache.set(road.id, { key, group: grp });
      }
    }
    for (const [id, entry] of this.roadCache) {
      if (!activeRoadIds.has(id)) {
        entry.group.traverse((child) => {
          if (child.userData.ownedDisposable && (child as THREE.Mesh).isMesh) {
            const m = child as THREE.Mesh;
            m.geometry?.dispose();
            if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
            else m.material?.dispose();
          }
        });
        this.roadsContainer.remove(entry.group);
        this.roadCache.delete(id);
      }
    }

    // 8. Buildings + Distance & Frustum Hysteresis + O(1) Spatial Query + Distant Skyline LOD
    const weaponGlbsReady =
      glbAssetManager.hasPropBundle('axe_battle') && glbAssetManager.hasPropBundle('hammer_war')
        ? 1
        : 0;
    const structureGlbRev = glbAssetManager.getStructureRevision();
    const activeBldIds = new Set<string>();
    const bldEnterDist = maxDrawRange;
    const bldExitDist = maxDrawRange + CULL_DISTANCE_HYSTERESIS;
    const bldEvictDist = maxDrawRange + CULL_CACHE_EVICT_BUFFER;
    let visibleBldCount = 0;
    const smokePositions: Array<[number, number, number]> = [];
    const nearbyBuildings = TerrainEngine.queryNearbyBuildings(
      p.x,
      p.z,
      bldEvictDist + 10,
      state.buildings
    );
    for (const bld of nearbyBuildings) {
      const dist = Math.hypot(bld.x - p.x, bld.z - p.z);
      let entry = this.buildingCache.get(bld.id);
      if (entry && dist > bldEvictDist) continue;
      if (!entry && dist > bldEnterDist) continue;

      activeBldIds.add(bld.id);
      const key = `${bld.id}|${bld.level}|${bld.needsRepair ? 1 : 0}|${bld.isRepaired ? 1 : 0}|${isNight ? 1 : 0}|${crystalLanterns ? 1 : 0}|${quality.enableShadowDisks ? 1 : 0}|${bld.rotationDeg}|${weaponGlbsReady}|${structureGlbRev}`;
      if (!entry || entry.key !== key) {
        if (entry) this.buildingsContainer.remove(entry.group);
        const grp = buildBuildingGroup(bld, isNight, crystalLanterns, quality.enableShadowDisks);
        this.buildingsContainer.add(grp);
        const bounds = computeObjectBoundingSphere(grp, bld.x, bld.y, bld.z, 6.2);
        entry = {
          key,
          group: grp,
          centerOffsetY: bounds.centerOffsetY,
          boundingRadius: bounds.radius,
          inRange: entry ? entry.inRange : dist <= bldEnterDist,
          wasInFrustum: entry ? entry.wasInFrustum : true,
        };
        this.buildingCache.set(bld.id, entry);
      }

      entry.inRange = computeDistanceHysteresis(entry.inRange, dist, bldEnterDist, bldExitDist);
      if (!entry.inRange) {
        entry.group.visible = false;
        entry.wasInFrustum = false;
        continue;
      }

      const pad = entry.wasInFrustum ? FRUSTUM_HYSTERESIS_EXIT_PAD : FRUSTUM_HYSTERESIS_ENTER_PAD;
      const inFrustum = this.isSphereInFrustum(
        bld.x,
        bld.y + entry.centerOffsetY,
        bld.z,
        entry.boundingRadius + pad
      );
      entry.wasInFrustum = inFrustum;
      entry.group.visible = inFrustum;
      if (!inFrustum) continue;
      visibleBldCount++;

      // Subtle animated parts only when visible inside frustum
      const flame = entry.group.getObjectByName('campfire_flame');
      if (flame) {
        const flick = 0.9 + Math.sin(this.animTime * 11 + bld.x) * 0.2;
        flame.scale.set(0.65 * flick, 1.15 * (1.1 + Math.cos(this.animTime * 13) * 0.2), 0.65 * flick);
      }
      const boat = entry.group.getObjectByName('dock_boat');
      if (boat) {
        boat.rotation.z = Math.sin(this.animTime * 2) * 0.06;
      }
      const orbit = entry.group.getObjectByName('aether_orbit');
      if (orbit) {
        orbit.rotation.y = this.animTime * 0.9;
      }
      const banner = entry.group.getObjectByName('wind_banner');
      if (banner) {
        banner.rotation.y = Math.sin(this.animTime * 4 + bld.z) * (0.14 + state.windStrength * 0.25);
      }
      const millBlades = entry.group.getObjectByName('Mill_Blades');
      if (millBlades) {
        millBlades.rotateY(dt * (0.55 + state.windStrength * 1.45));
      }
      const emitter = entry.group.getObjectByName('smoke_emitter');
      if (emitter && smokePositions.length < 4) {
        emitter.getWorldPosition(this._smokeVec);
        smokePositions.push([this._smokeVec.x, this._smokeVec.y, this._smokeVec.z]);
      }
    }
    for (const [id, entry] of this.buildingCache) {
      if (!activeBldIds.has(id)) {
        this.buildingsContainer.remove(entry.group);
        this.buildingCache.delete(id);
      }
    }

    // 8a. Distant City Skyline InstancedMesh LOD (70m-220m in 2 draw calls)
    this.updateDistantCitySkyline(p.x, p.z, maxDrawRange, isNight, state.buildings);

    // 8b. Cemetery Stone Graves from persistent GraveRecord list
    const graves = state.lifeSim?.cemetery.graves ?? [];
    if (graves.length !== this.builtGraveCount) {
      this.builtGraveCount = graves.length;
      this.gravesContainer.clear();
      if (graves.length > 0) {
        const plinthGeo = new THREE.BoxGeometry(0.56, 0.14, 0.4);
        const stoneGeo = new THREE.BoxGeometry(0.42, 0.68, 0.14);
        const graveMat = new THREE.MeshStandardMaterial({ color: 0x899199, roughness: 0.9 });
        for (const grave of graves) {
          const gy = TerrainEngine.getHeight(grave.x, grave.z);
          const plinth = new THREE.Mesh(plinthGeo, graveMat);
          plinth.position.set(grave.x, gy + 0.07, grave.z);
          const stone = new THREE.Mesh(stoneGeo, graveMat);
          stone.position.set(grave.x, gy + 0.42, grave.z - 0.1);
          this.gravesContainer.add(plinth, stone);
        }
      }
    }

    // Smoke puffs update
    this.smokeTimer += dt;
    if (this.smokeTimer > 0.45 && smokePositions.length > 0) {
      this.smokeTimer = 0;
      const free = this.smokePuffs.find((sp) => sp.age >= 2.2);
      if (free) {
        const [sx, sy, sz] = smokePositions[Math.floor(this.animTime * 3) % smokePositions.length];
        free.mesh.position.set(sx, sy, sz);
        free.age = 0;
        free.mesh.visible = true;
      }
    }
    for (const sp of this.smokePuffs) {
      if (sp.age < 2.2) {
        sp.age += dt;
        const t = sp.age / 2.2;
        sp.mesh.position.y += dt * 1.15;
        sp.mesh.position.x += dt * state.windStrength * 0.8;
        const sc = 0.6 + t * 1.6;
        sp.mesh.scale.setScalar(sc);
        (sp.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.42;
      } else {
        sp.mesh.visible = false;
      }
    }

    // 9. Active AI Construction Scaffolding
    updateConstructionGroup(this.constructionGroup, state.architect.activeProject);

    // 10. Resource Nodes (Buffered Distance & Frustum Hysteresis, Synced Biological Plant Stages)
    this.linkedPlantStageMap.clear();
    if (state.lifeSim?.plants) {
      for (const pl of state.lifeSim.plants) {
        if (pl.linkedNodeId) {
          this.linkedPlantStageMap.set(pl.linkedNodeId, pl.stage);
        }
      }
    }
    this.nodeRemainingMap.clear();
    for (const node of state.resourceNodes) {
      this.nodeRemainingMap.set(node.id, node.remaining);
    }

    const activeNodeIds = new Set<string>();
    const nodeEnterDist = maxDrawRange;
    const nodeExitDist = maxDrawRange + CULL_DISTANCE_HYSTERESIS;
    const nodeEvictDist = maxDrawRange + CULL_CACHE_EVICT_BUFFER;
    for (const node of state.resourceNodes) {
      if (node.remaining <= 0) continue;
      const dist = Math.hypot(node.x - p.x, node.z - p.z);
      let entry = this.nodeCache.get(node.id);
      if (entry && dist > nodeEvictDist) continue;
      if (!entry && dist > nodeEnterDist) continue;

      activeNodeIds.add(node.id);
      const glbReady = canBuildNodeWithGlb(node) ? 1 : 0;
      const linkedStage = this.linkedPlantStageMap.get(node.id);
      const key = `${node.id}|${quality.enableShadowDisks ? 1 : 0}|${glbReady}|${linkedStage ?? 'NONE'}`;
      if (!entry || entry.key !== key) {
        if (entry) {
          this.disposeOwnedNodeMaterials(entry.group);
          this.nodesContainer.remove(entry.group);
        }
        const grp = buildResourceNodeGroup(node, quality.enableShadowDisks, linkedStage);
        this.nodesContainer.add(grp);
        const bounds = computeObjectBoundingSphere(grp, node.x, node.y, node.z, 2.4);
        entry = {
          key,
          group: grp,
          builtScale: Math.max(0.05, node.scale),
          centerOffsetY: bounds.centerOffsetY,
          boundingRadius: bounds.radius,
          inRange: entry ? entry.inRange : dist <= nodeEnterDist,
          wasInFrustum: entry ? entry.wasInFrustum : true,
        };
        this.nodeCache.set(node.id, entry);
      }

      const scaleMult = Math.max(0.25, node.scale / entry.builtScale);
      entry.group.scale.setScalar(Math.abs(scaleMult - 1) > 0.01 ? scaleMult : 1);

      entry.inRange = computeDistanceHysteresis(entry.inRange, dist, nodeEnterDist, nodeExitDist);
      if (!entry.inRange) {
        entry.group.visible = false;
        entry.wasInFrustum = false;
        continue;
      }

      const pad = entry.wasInFrustum ? FRUSTUM_HYSTERESIS_EXIT_PAD : FRUSTUM_HYSTERESIS_ENTER_PAD;
      const inFrustum = this.isSphereInFrustum(
        node.x,
        node.y + entry.centerOffsetY * scaleMult,
        node.z,
        entry.boundingRadius * scaleMult + pad
      );
      entry.wasInFrustum = inFrustum;
      entry.group.visible = inFrustum;
      if (!inFrustum) continue;

      const sway = entry.group.getObjectByName('sway_pivot');
      if (sway) {
        const windAmp = (0.02 + state.windStrength * 0.045) * Math.sin(this.animTime * 2.1 + node.x * 0.4);
        sway.rotation.z = windAmp;
      }
      const crystal = entry.group.getObjectByName('mana_crystal');
      if (crystal) {
        crystal.rotation.y = this.animTime * 1.1;
        crystal.position.y = 1.05 * node.scale + Math.sin(this.animTime * 2.5 + node.x) * 0.1;
      }
    }
    for (const [id, entry] of this.nodeCache) {
      if (!activeNodeIds.has(id)) {
        this.disposeOwnedNodeMaterials(entry.group);
        this.nodesContainer.remove(entry.group);
        this.nodeCache.delete(id);
      }
    }

    // 11. Chunk-Based Biome GLB Vegetation & Biological Plant Lifecycle Chunks
    this.updateBioPlantChunks(p.x, p.z, state);
    this.updateBiomeGlbVegetation(p.x, p.z, state);
    const hasGlbGrass = glbAssetManager.getNatureVariantPrototypeSync('grass', 0) !== null;
    if (hasGlbGrass) {
      this.ensureGrassMeshCapacity(0);
    } else {
      this.updateFallbackGrassChunks(p.x, p.z, quality.grassClusters, state);
      if (this.grassMesh && this.grassPositions.length > 0) {
        let idx = 0;
        for (const gp of this.grassPositions) {
          this._dummyObj.position.set(gp.x, gp.y, gp.z);
          this._dummyObj.rotation.set(
            0,
            gp.phase,
            Math.sin(this.animTime * 2.4 + gp.phase) * (0.08 + state.windStrength * 0.16)
          );
          this._dummyObj.scale.setScalar(gp.s);
          this._dummyObj.updateMatrix();
          this.grassMesh.setMatrixAt(idx++, this._dummyObj.matrix);
        }
        this.grassMesh.count = idx;
        this.grassMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // 12. Rain Streaks
    const isRaining =
      state.weather === WeatherType.HUJAN || state.weather === WeatherType.BADAI_PETIR;
    this.ensureRain(isRaining ? quality.rainDrops : 0);
    if (this.rainMesh && isRaining) {
      for (let i = 0; i < quality.rainDrops; i++) {
        const rx = p.x + Math.sin(i * 19.3) * 18;
        const rz = p.z + Math.cos(i * 11.7) * 18;
        const ry =
          p.y + 12 - ((((this.animTime * 22 + i * 1.37) % 18) + 18) % 18);
        this._dummyObj.position.set(rx, ry, rz);
        this._dummyObj.rotation.set(0, 0, -state.windStrength * 0.25);
        this._dummyObj.scale.set(1, 1, 1);
        this._dummyObj.updateMatrix();
        this.rainMesh.setMatrixAt(i, this._dummyObj.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }

    // 13. Player Placement Hologram & Waypoint Pillar
    if (state.placementType) {
      const meta = BUILDING_TYPE_META[state.placementType];
      const hx = p.x + Math.cos(p.facingAngle) * 4.0;
      const hz = p.z + Math.sin(p.facingAngle) * 4.0;
      const hy = TerrainEngine.getHeight(hx, hz);
      const rotated = Math.abs(state.placementRotationDeg % 180) === 90;
      const footW = rotated ? meta.depth : meta.width;
      const footD = rotated ? meta.width : meta.depth;
      const valid = TerrainEngine.isValidBuildSite(
        hx,
        hz,
        footW,
        footD,
        state.buildings,
        state.resourceNodes
      );
      this.placementHolo.visible = true;
      this.placementHolo.position.set(hx, hy + 1.2, hz);
      this.placementHolo.rotation.y = (state.placementRotationDeg * Math.PI) / 180;
      this.placementHolo.scale.set(meta.width, 2.4, meta.depth);
      const hm = this.placementHolo.material as THREE.MeshStandardMaterial;
      hm.color.setHex(valid ? 0x40e659 : 0xe64059);
      hm.emissive.setHex(valid ? 0x1a591a : 0x590d1a);
    } else {
      this.placementHolo.visible = false;
    }

    if (state.mapWaypoint) {
      const [wx, wz] = state.mapWaypoint;
      const wy = TerrainEngine.getHeight(wx, wz);
      const pulse = 1 + Math.sin(this.animTime * 4) * 0.16;
      this.waypointPillar.visible = true;
      this.waypointPillar.position.set(wx, wy + 9, wz);
      this.waypointPillar.scale.set(pulse, 1, pulse);
    } else {
      this.waypointPillar.visible = false;
    }

    // 14. Autonomous NPCs (Rigged 3D GLB Human Characters + Animation LOD + Frustum Culling; HumanoidRig fallback only)
    const maxActorRange = Math.min(MAX_CULL_DISTANCE, quality.npcRange);
    const actorPosLerp = 1 - Math.exp(-9 * dt);
    const actorRotLerp = 1 - Math.exp(-11 * dt);
    const activeNpcIds = this.activeNpcIdsScratch;
    activeNpcIds.clear();
    const selectedNpcId =
      state.selectedTarget?.kind === 'npc' ? state.selectedTarget.npcId : null;
    let activeSkeletonCount = 0;
    let activeControllerCount = 0;

    for (const npc of state.npcs) {
      // NPCs who entered a building through its door are simulated indoors, not rendered outside walls
      if (npc.insideBuildingId) continue;
      const dist = Math.hypot(npc.x - p.x, npc.z - p.z);
      if (dist > maxActorRange) continue;
      activeNpcIds.add(npc.id);
      let entry = this.npcCache.get(npc.id);
      if (!entry) {
        const rig = createHumanoidRig();
        this.npcsContainer.add(rig.root);
        entry = {
          rig,
          glbChar: null,
          glbSignature: '',
          lodAccum: 0,
          renderX: npc.x,
          renderY: npc.y,
          renderZ: npc.z,
          renderFacingDeg: npc.facingDeg,
        };
        this.npcCache.set(npc.id, entry);
      } else {
        entry.renderX = lerp(entry.renderX, npc.x, actorPosLerp);
        entry.renderY = lerp(entry.renderY, npc.y, actorPosLerp);
        entry.renderZ = lerp(entry.renderZ, npc.z, actorPosLerp);
        entry.renderFacingDeg = lerpAngleDeg(entry.renderFacingDeg, npc.facingDeg, actorRotLerp);
      }

      const moving =
        npc.movementState === 'WALKING' ||
        npc.movementState === 'WALKING_HOME' ||
        npc.movementState === 'ARRIVING' ||
        (npc.movementState === undefined && Math.hypot(npc.targetX - npc.x, npc.targetZ - npc.z) > 0.35);
      const npcSpec = selectCharacterVariantForNpc(npc);
      const desiredSig = characterAssetManager.getReadinessSignature(npcSpec);

      if (
        characterAssetManager.isCharacterReady(npcSpec) &&
        (!entry.glbChar || entry.glbSignature !== desiredSig)
      ) {
        const initialCharAnim = mapNpcStateToCharacterAnim(npc, moving, isNight);
        const phaseOffset = Math.abs(npc.x * 0.73 + npc.z * 1.19) % 3.2;
        const nextGlb = characterAssetManager.instantiateCharacterSync(
          npcSpec,
          initialCharAnim,
          phaseOffset
        );
        if (nextGlb) {
          if (entry.glbChar) {
            this.npcsContainer.remove(entry.glbChar.root);
            entry.glbChar.dispose();
          }
          entry.glbChar = nextGlb;
          entry.glbSignature = desiredSig;
          entry.rig.root.visible = false;
          this.npcsContainer.add(nextGlb.root);
        }
      }

      const inFrustum = this.isSphereInFrustum(entry.renderX, entry.renderY + 1.0, entry.renderZ, 2.2);
      const groundY = TerrainEngine.getSurfaceHeight(entry.renderX, entry.renderZ, state.roads);

      if (entry.glbChar) {
        entry.rig.root.visible = false;
        entry.glbChar.root.visible = inFrustum;
        activeSkeletonCount++;
        if (!inFrustum) continue;

        activeControllerCount++;
        const charAnim = mapNpcStateToCharacterAnim(npc, moving, isNight);
        entry.glbChar.setAnimState(charAnim, moving ? 1.05 : 1.0);

        // Distance-based animation & shadow LOD (PC + Android WebView safe: 60Hz <24m, 20Hz <46m, 8Hz <75m)
        if (dist < 24) {
          entry.glbChar.updateAnimation(dt);
          entry.lodAccum = 0;
          entry.glbChar.setShadowsEnabled(quality.enableRealShadows, quality.enableShadowDisks);
        } else if (dist < 46) {
          entry.lodAccum += dt;
          if (entry.lodAccum >= 0.05) {
            entry.glbChar.updateAnimation(entry.lodAccum);
            entry.lodAccum = 0;
          }
          entry.glbChar.setShadowsEnabled(false, quality.enableShadowDisks);
        } else {
          entry.lodAccum += dt;
          if (entry.lodAccum >= 0.125) {
            entry.glbChar.updateAnimation(entry.lodAccum);
            entry.lodAccum = 0;
          }
          entry.glbChar.setShadowsEnabled(false, false);
        }

        entry.glbChar.setNightMode(isNight);
        entry.glbChar.setSelectionVisible(selectedNpcId === npc.id);
        entry.glbChar.setTransform(
          entry.renderX,
          entry.renderY,
          entry.renderZ,
          groundY,
          entry.renderFacingDeg
        );
        continue;
      }

      // Pre-load / error fallback: procedural HumanoidRig
      entry.rig.root.visible = inFrustum;
      if (!inFrustum) continue;

      const anim = npc.currentAction.includes('Tidur')
        ? PlayerAnimState.IDLE
        : moving
          ? PlayerAnimState.WALK
          : PlayerAnimState.IDLE;
      const occMeta = OCCUPATION_INFO[npc.occupation];
      const npcWeapon: 'axe_battle' | 'hammer_war' | null =
        npc.occupation === Occupation.GUARD || npc.occupation === Occupation.WOODCUTTER
          ? 'axe_battle'
          : npc.occupation === Occupation.BLACKSMITH || npc.occupation === Occupation.MINER
            ? 'hammer_war'
            : null;
      updateHumanoidRig(
        entry.rig,
        {
          skinHex: npc.appearance.skinColorHex,
          tunicHex: npc.appearance.outfitPrimaryHex ?? occMeta.primaryColorHex,
          accentHex: npc.appearance.outfitAccentHex ?? occMeta.accentColorHex,
          hairHex: npc.appearance.hairColorHex,
          eyeHex: 0x262626,
          bodyBuild: HeroBodyBuild.BALANCED,
          gender: HeroGender.NEUTRAL,
          attireStyle: HeroAttireStyle.TRAVELER,
          hairStyle: HeroHairStyle.SHORT_CROP,
          facePreset: HeroFacePreset.RESOLUTE,
          accessory: npc.appearance.accessory ?? NpcAccessory.NONE,
          heldTool: null,
          glbWeaponId: npcWeapon,
          isHero: false,
          isNight,
          showSelectionRing: selectedNpcId === npc.id,
          enableShadows: quality.enableShadowDisks,
        },
        anim,
        this.animTime + npc.x * 0.13,
        entry.renderX,
        entry.renderY,
        entry.renderZ,
        groundY,
        entry.renderFacingDeg
      );
    }
    for (const [id, entry] of this.npcCache) {
      if (!activeNpcIds.has(id)) {
        this.npcsContainer.remove(entry.rig.root);
        if (entry.glbChar) {
          this.npcsContainer.remove(entry.glbChar.root);
          entry.glbChar.dispose();
        }
        this.npcCache.delete(id);
      }
    }

    // 15. Animated GLB Wildlife (O(1) cache reuse, dt-lerped position/rotation, LOD & Frustum Culling)
    const activeWildIds = this.activeWildIdsScratch;
    activeWildIds.clear();

    for (const w of state.wildlife) {
      const dist = Math.hypot(w.x - p.x, w.z - p.z);
      if (dist > maxActorRange) continue;
      activeWildIds.add(w.id);

      let entry = this.wildlifeCache.get(w.id);
      const canUpgradeToGlb =
        w.kind !== WildlifeKind.SPIRIT_WISP &&
        glbAssetManager.hasAnimalBundle(w.kind) &&
        (!entry || !entry.isGlb || entry.kind !== w.kind);

      if (!entry || entry.kind !== w.kind || canUpgradeToGlb) {
        const glbAnimal =
          w.kind !== WildlifeKind.SPIRIT_WISP
            ? glbAssetManager.instantiateAnimalGlbSync(w.kind)
            : null;

        if (entry) {
          entry.animController?.dispose();
          this.wildlifeContainer.remove(entry.group);
        }

        const initialYaw = (w.facingDeg * Math.PI) / 180;
        if (glbAnimal) {
          glbAnimal.root.traverse((child) => {
            child.userData.sharedGlbResource = true;
          });
          const animController = new AnimalAnimationController(
            glbAnimal.modelRoot,
            glbAnimal.clips,
            w.kind,
            glbAnimal.entryId
          );
          this.wildlifeContainer.add(glbAnimal.root);
          entry = {
            kind: w.kind,
            group: glbAnimal.root,
            isGlb: true,
            animController,
            lodAccum: 0,
            renderX: w.x,
            renderY: w.y,
            renderZ: w.z,
            renderYawRad: initialYaw,
          };
        } else {
          const grp = buildWildlifeGroup(w);
          this.wildlifeContainer.add(grp);
          entry = {
            kind: w.kind,
            group: grp,
            isGlb: false,
            animController: null,
            lodAccum: 0,
            renderX: w.x,
            renderY: w.y,
            renderZ: w.z,
            renderYawRad: initialYaw,
          };
        }
        this.wildlifeCache.set(w.id, entry);
      } else {
        entry.renderX = lerp(entry.renderX, w.x, actorPosLerp);
        entry.renderY = lerp(entry.renderY, w.y, actorPosLerp);
        entry.renderZ = lerp(entry.renderZ, w.z, actorPosLerp);
        entry.renderYawRad = lerpAngleRad(
          entry.renderYawRad,
          (w.facingDeg * Math.PI) / 180,
          actorRotLerp
        );
      }

      if (entry.isGlb) activeSkeletonCount++;
      const inFrustum = this.isSphereInFrustum(entry.renderX, entry.renderY + 1.0, entry.renderZ, 2.5);
      entry.group.visible = inFrustum;
      if (!inFrustum) continue;

      if (entry.animController) {
        activeControllerCount++;
        entry.animController.setState(w.animState);
        if (dist < 26) {
          entry.animController.update(dt);
          entry.lodAccum = 0;
        } else if (dist < 50) {
          entry.lodAccum += dt;
          if (entry.lodAccum >= 0.066) {
            entry.animController.update(entry.lodAccum);
            entry.lodAccum = 0;
          }
        } else {
          entry.lodAccum += dt;
          if (entry.lodAccum >= 0.16) {
            entry.animController.update(entry.lodAccum);
            entry.lodAccum = 0;
          }
        }
      }

      const bob =
        w.kind === WildlifeKind.SPIRIT_WISP
          ? Math.sin(this.animTime * 3.5 + w.x) * 0.25
          : 0;
      entry.group.position.set(entry.renderX, entry.renderY + bob, entry.renderZ);
      entry.group.rotation.y = entry.renderYawRad;
    }

    for (const [id, entry] of this.wildlifeCache) {
      if (!activeWildIds.has(id)) {
        entry.animController?.dispose();
        this.wildlifeContainer.remove(entry.group);
        this.wildlifeCache.delete(id);
      }
    }

    // 15b. Animated Wooden Training Mannequins (desk-break-50-animations.glb) at Settlement Training Yards
    if (!this.mannequinsBuilt && glbAssetManager.hasPropBundle('training_mannequin')) {
      this.mannequinsBuilt = true;
      const placements: Array<{
        id: string;
        x: number;
        z: number;
        yawRad: number;
        preferredClips: string[];
      }> = [
        {
          id: 'trainer_everdale_market',
          x: 22.8,
          z: -9.8,
          yawRad: -0.65,
          preferredClips: ['boxer-shuffle', 'alternating-reach-forward', 'arms-back-chest-stretch', 'arm-pendulum'],
        },
        {
          id: 'trainer_everdale_plaza',
          x: 13.8,
          z: 3.4,
          yawRad: 0.9,
          preferredClips: ['balance-slow-march', 'calf-raise-arm-swing', 'arm-circles-small', 'biceps-curl'],
        },
        {
          id: 'trainer_oakhaven_pier',
          x: -40.8,
          z: 12.8,
          yawRad: 1.2,
          preferredClips: ['arms-back-chest-stretch', 'ankle-pumps-standing', 'arm-pendulum'],
        },
        {
          id: 'trainer_ironcrest_forge',
          x: 55.2,
          z: -16.8,
          yawRad: -1.1,
          preferredClips: ['biceps-curl', 'balance-weight-shift-side', 'calf-raise'],
        },
        {
          id: 'trainer_sunmeadow_guard',
          x: 72.5,
          z: 66.2,
          yawRad: 0.75,
          preferredClips: ['boxer-shuffle', 'arm-circles-small', 'balance-slow-march'],
        },
        {
          id: 'trainer_frostpeak_watch',
          x: 112.5,
          z: -95.2,
          yawRad: -0.85,
          preferredClips: ['arms-back-chest-stretch', 'biceps-curl', 'calf-raise-arm-swing'],
        },
      ];
      for (const spot of placements) {
        if (TerrainEngine.isOnRoad(spot.x, spot.z, state.roads, 0.5)) continue;
        const inst = glbAssetManager.instantiateMannequinGlbSync(1.72);
        if (!inst) continue;
        const yGround = TerrainEngine.getSurfaceHeight(spot.x, spot.z, state.roads);
        inst.root.position.set(spot.x, yGround, spot.z);
        inst.root.rotation.y = spot.yawRad;
        this.mannequinContainer.add(inst.root);

        const mixer = new THREE.AnimationMixer(inst.modelRoot);
        const startName = spot.preferredClips[0];
        const firstClip =
          inst.clips.find((c) => c.name === startName) ?? inst.clips[0] ?? null;
        let activeAction: THREE.AnimationAction | null = null;
        if (firstClip) {
          activeAction = mixer.clipAction(firstClip);
          activeAction.play();
        }
        this.mannequinInstances.push({
          id: spot.id,
          x: spot.x,
          z: spot.z,
          yawRad: spot.yawRad,
          root: inst.root,
          mixer,
          clips: inst.clips,
          activeAction,
          clipIdx: 0,
          switchTimer: 3.5 + this.mannequinInstances.length * 1.4,
          lodAccum: 0,
        });
      }
      if (this.mannequinInstances.length > 0) {
        glbAssetManager.setStage('training_mannequin', 'ANIMATED');
      }
    }

    for (const mq of this.mannequinInstances) {
      const dist = Math.hypot(mq.x - p.x, mq.z - p.z);
      if (dist > 56) {
        mq.root.visible = false;
        continue;
      }
      const inFrustum = this.isSphereInFrustum(mq.x, mq.root.position.y + 0.9, mq.z, 1.8);
      mq.root.visible = inFrustum;
      if (!inFrustum) continue;

      activeSkeletonCount++;
      activeControllerCount++;

      // Cycle cleanly through the 50 skeletal animation clips every ~6 seconds
      if (mq.clips.length > 1) {
        mq.switchTimer += dt;
        if (mq.switchTimer >= 6.0) {
          mq.switchTimer = 0;
          mq.clipIdx = (mq.clipIdx + 1) % mq.clips.length;
          const nextClip = mq.clips[mq.clipIdx];
          const nextAction = mq.mixer.clipAction(nextClip);
          nextAction.reset().fadeIn(0.45).play();
          if (mq.activeAction && mq.activeAction !== nextAction) {
            mq.activeAction.crossFadeTo(nextAction, 0.45, true);
          }
          mq.activeAction = nextAction;
        }
      }

      if (dist < 30) {
        mq.mixer.update(dt);
        mq.lodAccum = 0;
      } else {
        mq.lodAccum += dt;
        if (mq.lodAccum >= 0.1) {
          mq.mixer.update(mq.lodAccum);
          mq.lodAccum = 0;
        }
      }
    }

    // 16. Hero Character (Rigged 3D GLB Human Character; procedural HumanoidRig fallback only)
    if (inGame) {
      const targetFacingDeg = 90 - (p.facingAngle * 180) / Math.PI;
      const prevRenderX = this.heroRenderX;
      const prevRenderZ = this.heroRenderZ;
      if (Number.isNaN(this.heroRenderX)) {
        this.heroRenderX = p.x;
        this.heroRenderY = p.y;
        this.heroRenderZ = p.z;
        this.heroRenderFacingDeg = targetFacingDeg;
      } else {
        const heroPosLerp = 1 - Math.exp(-26 * dt);
        const heroRotLerp = 1 - Math.exp(-18 * dt);
        this.heroRenderX = lerp(this.heroRenderX, p.x, heroPosLerp);
        this.heroRenderY = lerp(this.heroRenderY, p.y, heroPosLerp);
        this.heroRenderZ = lerp(this.heroRenderZ, p.z, heroPosLerp);
        this.heroRenderFacingDeg = lerpAngleDeg(
          this.heroRenderFacingDeg,
          targetFacingDeg,
          heroRotLerp
        );
      }

      const groundY = TerrainEngine.getSurfaceHeight(
        this.heroRenderX,
        this.heroRenderZ,
        state.roads
      );

      const heroSpec = selectCharacterVariantForHero(p.profile, p.equippedTool);
      const heroSig = characterAssetManager.getReadinessSignature(heroSpec);
      if (
        characterAssetManager.isCharacterReady(heroSpec) &&
        (!this.heroGlbChar || this.heroGlbSignature !== heroSig)
      ) {
        const nextHero = characterAssetManager.instantiateCharacterSync(heroSpec, 'IDLE', 0);
        if (nextHero) {
          if (this.heroGlbChar) {
            this.scene.remove(this.heroGlbChar.root);
            this.heroGlbChar.dispose();
          }
          this.heroGlbChar = nextHero;
          this.heroGlbSignature = heroSig;
          this.scene.add(nextHero.root);
        }
      }

      if (this.heroGlbChar) {
        this.heroRig.root.visible = false;
        this.heroGlbChar.root.visible = true;
        activeSkeletonCount++;
        activeControllerCount++;

        const movedDist = Number.isNaN(prevRenderX)
          ? 0
          : Math.hypot(this.heroRenderX - prevRenderX, this.heroRenderZ - prevRenderZ);
        const isMovingHoriz = movedDist / Math.max(dt, 0.001) > 0.35;
        const heroAnim = mapPlayerAnimStateToCharacterAnim(
          p.animState,
          p.equippedTool,
          isMovingHoriz
        );
        const animSpeed =
          p.animState === PlayerAnimState.RUN
            ? 1.15
            : p.animState === PlayerAnimState.GATHER
              ? 1.2
              : 1.0;

        this.heroGlbChar.setAnimState(heroAnim, animSpeed);
        this.heroGlbChar.updateAnimation(dt);
        this.heroGlbChar.setShadowsEnabled(quality.enableRealShadows, quality.enableShadowDisks);
        this.heroGlbChar.setSelectionVisible(true);
        this.heroGlbChar.setNightMode(isNight);
        this.heroGlbChar.setTransform(
          this.heroRenderX,
          this.heroRenderY,
          this.heroRenderZ,
          groundY,
          this.heroRenderFacingDeg
        );
      } else {
        this.heroRig.root.visible = true;
        updateHumanoidRig(
          this.heroRig,
          {
            skinHex: p.profile.skinToneHex,
            tunicHex: p.profile.cloakColorHex,
            accentHex: 0xd9ad5b,
            hairHex: p.profile.hairColorHex,
            eyeHex: p.profile.eyeColorHex,
            bodyBuild: p.profile.bodyBuild,
            gender: p.profile.gender,
            attireStyle: p.profile.attireStyle,
            hairStyle: p.profile.hairStyle,
            facePreset: p.profile.facePreset,
            accessory: NpcAccessory.NONE,
            heldTool: p.equippedTool,
            isHero: true,
            isNight,
            showSelectionRing: true,
            enableShadows: quality.enableShadowDisks,
          },
          p.animState,
          this.animTime,
          this.heroRenderX,
          this.heroRenderY,
          this.heroRenderZ,
          groundY,
          this.heroRenderFacingDeg
        );
      }
    } else {
      this.heroRig.root.visible = false;
      if (this.heroGlbChar) this.heroGlbChar.root.visible = false;
    }

    // Render scene
    this.bundle.renderer.render(this.scene, this.camera);

    // 17. Projected 3D Markers (throttled ~30Hz)
    if (nowMs - this.lastMarkerEmitMs >= 32) {
      this.lastMarkerEmitMs = nowMs;
      const vw = Math.max(1, this.container.clientWidth);
      const vh = Math.max(1, this.container.clientHeight);
      const markers: ProjectedMarker[] = [];

      for (const reg of state.regions) {
        if (Math.hypot(reg.centerX - p.x, reg.centerZ - p.z) < 62) {
          const ry = TerrainEngine.getHeight(reg.centerX, reg.centerZ) + 6.5;
          const pop = state.npcs.filter((n) => n.homeRegionId === reg.id).length;
          const pt = this.projectPoint(reg.centerX, ry, reg.centerZ, vw, vh);
          if (pt) {
            markers.push({
              id: reg.id,
              label: `${reg.name.toUpperCase()} • ${pop} Warga`,
              sx: pt[0],
              sy: pt[1],
              kind: 'VILLAGE',
            });
          }
        }
      }

      const npcCandidates: NpcMarkerCandidate[] = [];
      const selectedNpcMarkerId =
        state.selectedTarget?.kind === 'npc' ? state.selectedTarget.npcId : null;
      for (const npc of state.npcs) {
        if (npc.insideBuildingId) continue;
        const dist = Math.hypot(npc.x - p.x, npc.z - p.z);
        const hasActiveBubble = (npc.lastDialogueTimer ?? 0) > 0 && Boolean(npc.lastDialogue);
        if (dist <= 18.5 || selectedNpcMarkerId === npc.id || hasActiveBubble) {
          const pt = this.projectPoint(npc.x, npc.y + 2.35, npc.z, vw, vh);
          if (pt) {
            npcCandidates.push({
              id: npc.id,
              label: `${npc.name} (${OCCUPATION_INFO[npc.occupation].displayName})`,
              sx: pt[0],
              sy: pt[1],
              dist,
              isSelected: selectedNpcMarkerId === npc.id,
              emotion: npc.emotion,
              aiAction: (npc.aiActionTimer ?? 0) > 0 ? npc.aiAction : null,
              speechBubble: hasActiveBubble ? npc.lastDialogue ?? null : null,
            });
          }
        }
      }
      markers.push(...filterAndDeclutterNpcMarkers(npcCandidates, vw, vh, 5, 18));

      // Show a clean door entry prompt for the single nearest enterable building within 5.5m
      let nearestDoorBld: Building | null = null;
      let nearestDoorDist = 5.5;
      const nearbyDoorCandidates = TerrainEngine.queryNearbyBuildings(p.x, p.z, 12, state.buildings);
      for (const bld of nearbyDoorCandidates) {
        if (!isEnterableBuilding(bld) || bld.needsRepair) continue;
        const door = getBuildingDoorWorldSpot(bld);
        const d = Math.hypot(door.doorX - p.x, door.doorZ - p.z);
        if (d < nearestDoorDist) {
          nearestDoorDist = d;
          nearestDoorBld = bld;
        }
      }
      if (nearestDoorBld) {
        const door = getBuildingDoorWorldSpot(nearestDoorBld);
        const dy = TerrainEngine.getHeight(door.doorX, door.doorZ) + 2.15;
        const pt = this.projectPoint(door.doorX, dy, door.doorZ, vw, vh);
        if (pt) {
          markers.push({
            id: `door_enter_${nearestDoorBld.id}`,
            label: `Masuk • ${nearestDoorBld.name}`,
            sx: pt[0],
            sy: pt[1],
            kind: 'DOOR',
          });
        }
      }

      const nearbyAlertCandidates = TerrainEngine.queryNearbyBuildings(p.x, p.z, 36, state.buildings);
      for (const bld of nearbyAlertCandidates) {
        if (bld.needsRepair && Math.hypot(bld.x - p.x, bld.z - p.z) < 35) {
          const pt = this.projectPoint(bld.x, bld.y + 4.4, bld.z, vw, vh);
          if (pt) {
            markers.push({
              id: bld.id,
              label: `${bld.name} • Butuh Perbaikan`,
              sx: pt[0],
              sy: pt[1],
              kind: 'BUILDING_ALERT',
            });
          }
        }
      }

      if (state.architect.activeProject) {
        const proj = state.architect.activeProject;
        const pct = Math.round(proj.progress * 100);
        const pt = this.projectPoint(proj.x, proj.y + 4.2, proj.z, vw, vh);
        if (pt) {
          markers.push({
            id: proj.id,
            label: `${proj.targetName} (${pct}%)`,
            sx: pt[0],
            sy: pt[1],
            kind: 'CONSTRUCTION',
          });
        }
      }

      this.callbacks.onMarkers(markers, vw, vh);
    }

    if (nowMs - this.lastTelemetryEmitMs >= 1000) {
      this.lastTelemetryEmitMs = nowMs;
      const renderInfo = this.bundle.renderer.info.render;
      this.lastPerfSnapshot = {
        fps: this.currentFps,
        frameTimeMs: this.currentFps > 0 ? Number((1000 / this.currentFps).toFixed(2)) : 16.6,
        drawCalls: renderInfo.calls,
        triangles: renderInfo.triangles,
        activeSkeletons: activeSkeletonCount,
        activeMixers: activeControllerCount,
        activeNpcs: this.activeNpcIdsScratch.size,
        activeWildlife: this.activeWildIdsScratch.size,
        visibleBuildings: visibleBldCount,
      };
      glbAssetManager.updateRuntimeCounters(
        activeSkeletonCount,
        activeControllerCount,
        this.glbVegInstanceCount
      );
      this.callbacks.onTelemetry(this.currentFps, visibleBldCount);
    }
  }

  private updateDistantCitySkyline(
    playerX: number,
    playerZ: number,
    maxDrawRange: number,
    isNight: boolean,
    buildings: Building[]
  ): void {
    const moved = Math.hypot(playerX - this.skylineCenterX, playerZ - this.skylineCenterZ);
    if (
      this.skylineWallsMesh &&
      moved < 18 &&
      this.skylineBuildingCount === buildings.length &&
      this.skylineNightFlag === isNight
    ) {
      return;
    }

    this.skylineCenterX = playerX;
    this.skylineCenterZ = playerZ;
    this.skylineBuildingCount = buildings.length;
    this.skylineNightFlag = isNight;

    const skylineMinDist = Math.max(46, maxDrawRange - 4);
    const skylineMaxDist = 225;
    const maxInstances = this.bundle.isAndroidOrMobile ? 420 : 720;

    if (!this.skylineWallsMesh || !this.skylineRoofsMesh) {
      const wallGeo = new THREE.BoxGeometry(1, 1, 1);
      wallGeo.translate(0, 0.5, 0);
      const roofGeo = new THREE.ConeGeometry(0.75, 1, 4);
      roofGeo.rotateY(Math.PI / 4);
      roofGeo.translate(0, 0.5, 0);

      const wallMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.9,
        metalness: 0.04,
      });
      const roofMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.85,
        metalness: 0.06,
      });

      this.skylineWallsMesh = new THREE.InstancedMesh(wallGeo, wallMat, maxInstances);
      this.skylineRoofsMesh = new THREE.InstancedMesh(roofGeo, roofMat, maxInstances);
      this.skylineWallsMesh.frustumCulled = false;
      this.skylineRoofsMesh.frustumCulled = false;
      this.skylineWallsMesh.castShadow = false;
      this.skylineWallsMesh.receiveShadow = false;
      this.skylineRoofsMesh.castShadow = false;
      this.skylineRoofsMesh.receiveShadow = false;
      this.skylineGroup.add(this.skylineWallsMesh, this.skylineRoofsMesh);
    }

    const candidates = TerrainEngine.queryNearbyBuildings(
      playerX,
      playerZ,
      skylineMaxDist,
      buildings
    );

    let count = 0;
    const dummy = this.skylineDummy;
    const color = this.skylineColor;
    const nightDim = isNight ? 0.62 : 1.0;

    for (const b of candidates) {
      if (count >= maxInstances) break;
      if (
        b.type === BuildingType.LANTERN_POST ||
        b.type === BuildingType.CAMPFIRE ||
        b.type === BuildingType.WELL ||
        b.type === BuildingType.FARM
      ) {
        continue;
      }
      const dist = Math.hypot(b.x - playerX, b.z - playerZ);
      if (dist < skylineMinDist || dist > skylineMaxDist) continue;

      const w = getBuildingWidth(b) * 0.92;
      const d = getBuildingDepth(b) * 0.92;
      const h =
        b.type === BuildingType.TOWN_HALL ||
        b.type === BuildingType.TEMPLE ||
        b.type === BuildingType.AETHER_SPIRE
          ? 5.8
          : b.type === BuildingType.SCHOOL ||
              b.type === BuildingType.CIVIC_HALL ||
              b.type === BuildingType.MILL ||
              b.type === BuildingType.TAVERN ||
              b.type === BuildingType.INN
            ? 4.4
            : b.type === BuildingType.TOWNHOUSE
              ? 4.1
              : 3.1;
      const roofH =
        b.type === BuildingType.TEMPLE || b.type === BuildingType.TOWN_HALL
          ? 2.8
          : b.type === BuildingType.WAREHOUSE
            ? 1.3
            : 2.0;

      const rotRad = (b.rotationDeg * Math.PI) / 180;
      dummy.position.set(b.x, b.y - 0.12, b.z);
      dummy.rotation.set(0, rotRad, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      this.skylineWallsMesh.setMatrixAt(count, dummy.matrix);

      // Wall palette per building function
      let wallHex = 0xd6cab7;
      let roofHex = 0x8f4c36;
      if (b.type === BuildingType.TOWN_HALL || b.type === BuildingType.CIVIC_HALL) {
        wallHex = 0xc9c2b5;
        roofHex = 0x3b4d5e;
      } else if (b.type === BuildingType.TEMPLE || b.type === BuildingType.AETHER_SPIRE) {
        wallHex = 0xe8e1cf;
        roofHex = 0xc99c3f;
      } else if (b.type === BuildingType.SCHOOL) {
        wallHex = 0xd6c6b2;
        roofHex = 0x4f5f6b;
      } else if (b.type === BuildingType.WAREHOUSE || b.type === BuildingType.MILL) {
        wallHex = 0x998e80;
        roofHex = 0x574c45;
      } else if (b.type === BuildingType.TAVERN || b.type === BuildingType.BAKERY || b.type === BuildingType.SHOP) {
        wallHex = 0xdecbb0;
        roofHex = 0x9d4732;
      } else if (b.type === BuildingType.GUARDHOUSE || b.type === BuildingType.FORGE) {
        wallHex = 0x868c91;
        roofHex = 0x3a4046;
      }

      color.setHex(wallHex).multiplyScalar(nightDim);
      this.skylineWallsMesh.setColorAt(count, color);

      dummy.position.set(b.x, b.y + h - 0.18, b.z);
      dummy.rotation.set(0, rotRad, 0);
      dummy.scale.set(w * 1.12, roofH, d * 1.12);
      dummy.updateMatrix();
      this.skylineRoofsMesh.setMatrixAt(count, dummy.matrix);

      color.setHex(roofHex).multiplyScalar(nightDim);
      this.skylineRoofsMesh.setColorAt(count, color);
      count++;
    }

    this.skylineWallsMesh.count = count;
    this.skylineRoofsMesh.count = count;
    this.skylineWallsMesh.instanceMatrix.needsUpdate = true;
    this.skylineRoofsMesh.instanceMatrix.needsUpdate = true;
    if (this.skylineWallsMesh.instanceColor) {
      this.skylineWallsMesh.instanceColor.needsUpdate = true;
    }
    if (this.skylineRoofsMesh.instanceColor) {
      this.skylineRoofsMesh.instanceColor.needsUpdate = true;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.timeoutId !== null) window.clearTimeout(this.timeoutId);
    this.unsubscribeAssets?.();
    this.unsubscribeAssets = null;
    this.unsubscribeCharacters?.();
    this.unsubscribeCharacters = null;

    if (this.heroGlbChar) {
      this.scene.remove(this.heroGlbChar.root);
      this.heroGlbChar.dispose();
      this.heroGlbChar = null;
    }

    for (const entry of this.wildlifeCache.values()) {
      entry.animController?.dispose();
    }
    this.wildlifeCache.clear();
    this.vegChunkCache.clear();
    this.bioPlantChunkCache.clear();
    this.bioPlantsContainer.clear();
    this.bioGeoSeed.dispose();
    this.bioGeoSprout.dispose();
    this.bioGeoWheat.dispose();
    this.bioGeoHerb.dispose();
    this.bioGeoBush.dispose();
    this.bioGeoConifer.dispose();
    this.bioGeoConiferTrunk.dispose();
    this.bioGeoDeciduous.dispose();
    this.bioGeoDeciduousTrunk.dispose();
    this.bioGeoDeadSnag.dispose();
    this.bioGeoHumus.dispose();
    this.bioGeoAccent.dispose();
    this.bioMatSolid.dispose();
    this.bioMatBark.dispose();
    this.bioMatHumus.dispose();
    this.bioMatAccent.dispose();
    this.grassChunkCache.clear();
    this.grassPositions = [];
    for (const entry of this.nodeCache.values()) {
      this.disposeOwnedNodeMaterials(entry.group);
    }
    this.nodeCache.clear();
    this.buildingCache.clear();
    if (this.skylineWallsMesh) {
      this.skylineWallsMesh.geometry.dispose();
      (this.skylineWallsMesh.material as THREE.Material).dispose();
      this.skylineWallsMesh = null;
    }
    if (this.skylineRoofsMesh) {
      this.skylineRoofsMesh.geometry.dispose();
      (this.skylineRoofsMesh.material as THREE.Material).dispose();
      this.skylineRoofsMesh = null;
    }
    this.skylineGroup.clear();
    this.ruinLandmarkCache.clear();
    this.ruinsContainer.clear();
    this.villagePropCache.clear();
    this.villagePropsContainer.clear();
    this.roadCache.clear();
    for (const entry of this.npcCache.values()) {
      entry.glbChar?.dispose();
    }
    this.npcCache.clear();
    this.activeNpcIdsScratch.clear();
    this.activeWildIdsScratch.clear();

    for (const entry of this.interiorCache.values()) {
      entry.dispose();
    }
    this.interiorCache.clear();
    this.interiorContainer.clear();

    for (const mq of this.mannequinInstances) {
      mq.mixer.stopAllAction();
      mq.mixer.uncacheRoot(mq.root);
    }
    this.mannequinInstances = [];
    this.mannequinContainer.clear();

    const canvas = this.bundle.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.scene.traverse((obj) => {
      if (obj.userData.sharedGlbResource) return;
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });

    this.bundle.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
