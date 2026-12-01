import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  CHARACTER_ANIMATION_LIBRARY,
  CHARACTER_HAIR_CATALOG,
  CHARACTER_MODEL_CATALOG,
  CHARACTER_TEXTURE_VARIATIONS,
  CharacterAnimState,
  CharacterHairAssetId,
  CharacterModelAssetEntry,
  CharacterModelAssetId,
  CharacterTextureVariationId,
  getCharacterModelEntry,
} from '../assets/assetManifests';
import {
  HERO_BODY_META,
  HeroAttireStyle,
  HeroBodyBuild,
  HeroFacePreset,
  HeroGender,
  HeroHairStyle,
  HeroProfile,
} from '../model/blueprintModels';
import {
  LifeStage,
  NpcAccessory,
  NpcEntity,
  OCCUPATION_INFO,
  Occupation,
  ResourceItem,
} from '../model/worldModels';
import { CharacterAnimationController } from './characterAnimationController';
import { AssetIntegrationStage, glbAssetManager } from './glbAssetManager';

export type CharacterRightHandProp =
  | 'NONE'
  | 'AXE_BATTLE'
  | 'HAMMER_WAR'
  | 'FARM_HOE'
  | 'PICKAXE'
  | 'WALKING_STAFF';

export type CharacterLeftHandProp = 'NONE' | 'WOOD_SHIELD' | 'LANTERN';

export type CharacterBackProp = 'NONE' | 'ADVENTURER_PACK' | 'MERCHANT_SATCHEL' | 'STUDENT_SATCHEL';

export interface CharacterVisualSpec {
  variantKey: string;
  modelId: CharacterModelAssetId;
  useAltOutfitTexture: boolean;
  useLightSkinTexture: boolean;
  skinTintHex: number;
  outfitTintHex: number;
  accentHex: number;
  hairAssetId: CharacterHairAssetId | null;
  hairColorHex: number;
  hasBeard: boolean;
  showPauldrons: boolean;
  showHood: boolean;
  showBelts: boolean;
  showBracers: boolean;
  headgear: NpcAccessory;
  rightHandProp: CharacterRightHandProp;
  leftHandProp: CharacterLeftHandProp;
  backProp: CharacterBackProp;
  heightScale: number;
  widthScale: number;
  isHero: boolean;
}

export interface GlbCharacterInstance {
  readonly spec: CharacterVisualSpec;
  readonly root: THREE.Group;
  readonly modelRoot: THREE.Object3D;
  readonly controller: CharacterAnimationController;
  readonly shadowDisk: THREE.Mesh;
  readonly selectionRing: THREE.Mesh;
  readonly lampMaterial: THREE.MeshStandardMaterial | null;
  setShadowsEnabled: (castShadow: boolean, showShadowDisk: boolean) => void;
  setSelectionVisible: (visible: boolean) => void;
  setNightMode: (isNight: boolean) => void;
  setTransform: (x: number, y: number, z: number, groundY: number, facingDeg: number) => void;
  setAnimState: (state: CharacterAnimState, speedMultiplier?: number) => void;
  updateAnimation: (dt: number) => void;
  dispose: () => void;
}

export interface CharacterIntegrationReport {
  modelsRegistered: number;
  modelsLoaded: number;
  hairAssetsRegistered: number;
  hairAssetsLoaded: number;
  animationLibraryLoaded: boolean;
  animationClipCount: number;
  texturesRegistered: number;
  texturesLoaded: number;
  activeInstances: number;
  stages: Record<string, AssetIntegrationStage>;
}

interface LoadedCharacterModelBundle {
  entry: CharacterModelAssetEntry;
  scene: THREE.Group;
  rawHeight: number;
  restMinY: number;
}

interface LoadedHairBundle {
  id: CharacterHairAssetId;
  scene: THREE.Group;
}

// Shared primitive geometries for compact bone-attached headgear/accessories (never re-created per actor)
const GEO_SHADOW_DISK = new THREE.CylinderGeometry(0.42, 0.42, 0.03, 14);
const GEO_SELECTION_RING = new THREE.RingGeometry(0.46, 0.64, 24);
GEO_SELECTION_RING.rotateX(-Math.PI / 2);
const GEO_HAT_BRIM = new THREE.CylinderGeometry(0.28, 0.30, 0.03, 14);
const GEO_HAT_CROWN = new THREE.CylinderGeometry(0.13, 0.16, 0.12, 12);
const GEO_HELM_DOME = new THREE.SphereGeometry(0.145, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62);
const GEO_HELM_CREST = new THREE.BoxGeometry(0.035, 0.11, 0.20);
const GEO_LAMP_BOX = new THREE.BoxGeometry(0.06, 0.05, 0.05);
const GEO_SATCHEL = new THREE.BoxGeometry(0.24, 0.28, 0.12);
const GEO_PACK = new THREE.BoxGeometry(0.30, 0.36, 0.16);
const GEO_BEDROLL = new THREE.CylinderGeometry(0.065, 0.065, 0.34, 10);
GEO_BEDROLL.rotateZ(Math.PI / 2);
const GEO_STAFF = new THREE.CylinderGeometry(0.018, 0.022, 1.45, 8);
const GEO_HANDLE = new THREE.CylinderGeometry(0.016, 0.018, 0.78, 8);
const GEO_HOE_BLADE = new THREE.BoxGeometry(0.16, 0.04, 0.05);
const GEO_PICK_HEAD = new THREE.BoxGeometry(0.26, 0.045, 0.045);
const GEO_SHIELD = new THREE.CylinderGeometry(0.26, 0.24, 0.045, 12);
GEO_SHIELD.rotateX(Math.PI / 2);
const GEO_SHIELD_BOSS = new THREE.SphereGeometry(0.065, 8, 6);
const GEO_LANTERN_BODY = new THREE.CylinderGeometry(0.055, 0.045, 0.14, 8);
const GEO_LANTERN_CAP = new THREE.ConeGeometry(0.075, 0.05, 8);

const STAGE_RANK: Record<AssetIntegrationStage, number> = {
  DISCOVERED: 0,
  PARSED: 1,
  MESH_LOADED: 2,
  MATERIAL_LOADED: 3,
  RENDERED: 4,
  ANIMATED: 5,
};

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function getHexLuminance(hex: number): number {
  const r = ((hex >> 16) & 0xff) / 255;
  const g = ((hex >> 8) & 0xff) / 255;
  const b = (hex & 0xff) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Blend a tint color softly toward white so photographic PBR diffuse maps keep
 * crisp creases and fabric details while visibly reflecting profession/player colors.
 */
function buildSoftTintColor(hex: number, strength: number): THREE.Color {
  const c = new THREE.Color(hex);
  const white = new THREE.Color(0xffffff);
  return white.lerp(c, Math.max(0, Math.min(1, strength)));
}

function resolveHeroGender(gender: HeroGender, name: string): 'MALE' | 'FEMALE' {
  if (gender === HeroGender.FEMALE) return 'FEMALE';
  if (gender === HeroGender.MALE) return 'MALE';
  return hashString(name || 'Hero') % 2 === 0 ? 'FEMALE' : 'MALE';
}

function resolveNpcGender(genderPresentation: string, id: string): 'MALE' | 'FEMALE' {
  const g = (genderPresentation || '').toLowerCase();
  if (
    g.includes('wanita') ||
    g.includes('perempuan') ||
    g.includes('female') ||
    g === 'f' ||
    g === 'w'
  ) {
    return 'FEMALE';
  }
  if (g.includes('pria') || g.includes('laki') || g.includes('male') || g === 'm' || g === 'p') {
    return 'MALE';
  }
  return hashString(id) % 2 === 0 ? 'FEMALE' : 'MALE';
}

export function selectCharacterVariantForHero(
  profile: HeroProfile,
  equippedTool: ResourceItem | null
): CharacterVisualSpec {
  const gender = resolveHeroGender(profile.gender, profile.name);
  const isRangerModel =
    profile.attireStyle === HeroAttireStyle.RANGER_LEATHER ||
    profile.attireStyle === HeroAttireStyle.MILITIA_CHAIN ||
    profile.attireStyle === HeroAttireStyle.ARCANE_ROBE ||
    profile.hairStyle === HeroHairStyle.HOODED;

  const modelId: CharacterModelAssetId =
    gender === 'FEMALE'
      ? isRangerModel
        ? 'human_female_ranger'
        : 'human_female_peasant'
      : isRangerModel
        ? 'human_male_ranger'
        : 'human_male_peasant';

  const useAltOutfitTexture =
    profile.attireStyle === HeroAttireStyle.MILITIA_CHAIN ||
    profile.attireStyle === HeroAttireStyle.ARCANE_ROBE;

  const useLightSkinTexture = getHexLuminance(profile.skinToneHex) >= 0.56;
  const showHood = profile.hairStyle === HeroHairStyle.HOODED && isRangerModel;
  const showPauldrons =
    isRangerModel &&
    (profile.attireStyle === HeroAttireStyle.MILITIA_CHAIN ||
      profile.attireStyle === HeroAttireStyle.RANGER_LEATHER);

  let hairAssetId: CharacterHairAssetId | null = 'hair_parted';
  switch (profile.hairStyle) {
    case HeroHairStyle.SHORT_CROP:
      hairAssetId = 'hair_buzzed';
      break;
    case HeroHairStyle.SWEEPING:
      hairAssetId = 'hair_parted';
      break;
    case HeroHairStyle.LONG_FLOW:
      hairAssetId = 'hair_long';
      break;
    case HeroHairStyle.BRAIDED:
      hairAssetId = 'hair_buns';
      break;
    case HeroHairStyle.HOODED:
      hairAssetId = showHood ? null : 'hair_parted';
      break;
    default:
      hairAssetId = 'hair_parted';
  }

  const hasBeard =
    gender === 'MALE' &&
    (profile.facePreset === HeroFacePreset.RUGGED || profile.facePreset === HeroFacePreset.MYSTIC);

  let rightHandProp: CharacterRightHandProp = 'NONE';
  if (equippedTool === ResourceItem.WOOD_AXE) rightHandProp = 'AXE_BATTLE';
  else if (equippedTool === ResourceItem.STONE_PICK) rightHandProp = 'PICKAXE';
  else if (equippedTool === ResourceItem.IRON_TOOLS) rightHandProp = 'HAMMER_WAR';

  const bodyMeta = HERO_BODY_META[profile.bodyBuild] ?? HERO_BODY_META[HeroBodyBuild.BALANCED];

  const variantKey = [
    'hero',
    modelId,
    useAltOutfitTexture ? 'alt' : 'base',
    useLightSkinTexture ? 'lskin' : 'dskin',
    profile.skinToneHex.toString(16),
    profile.cloakColorHex.toString(16),
    profile.hairColorHex.toString(16),
    hairAssetId ?? 'nohair',
    hasBeard ? 'beard' : 'nobeard',
    showPauldrons ? 'p1' : 'p0',
    showHood ? 'h1' : 'h0',
    rightHandProp,
    profile.bodyBuild,
  ].join(':');

  return {
    variantKey,
    modelId,
    useAltOutfitTexture,
    useLightSkinTexture,
    skinTintHex: profile.skinToneHex,
    outfitTintHex: profile.cloakColorHex,
    accentHex: 0xd9ad5b,
    hairAssetId,
    hairColorHex: profile.hairColorHex,
    hasBeard,
    showPauldrons,
    showHood,
    showBelts: isRangerModel,
    showBracers: isRangerModel,
    headgear: NpcAccessory.NONE,
    rightHandProp,
    leftHandProp: 'NONE',
    backProp: 'ADVENTURER_PACK',
    heightScale: bodyMeta.heightScale,
    widthScale: bodyMeta.widthScale,
    isHero: true,
  };
}

export function selectCharacterVariantForNpc(npc: NpcEntity): CharacterVisualSpec {
  const h = hashString(npc.id);
  const gender = resolveNpcGender(npc.genderPresentation, npc.id);
  const occ = npc.occupation;
  const occMeta = OCCUPATION_INFO[occ] ?? OCCUPATION_INFO[Occupation.UNEMPLOYED];
  const isChild = npc.lifeStage === LifeStage.CHILD;
  const isStudent = npc.lifeStage === LifeStage.STUDENT || occ === Occupation.STUDENT;
  const isElder = npc.lifeStage === LifeStage.ELDER;

  // Choose base body archetype structurally by profession (NOT just color tinting!)
  let useRanger = false;
  let useAltOutfitTexture = false;
  let showPauldrons = false;
  let showHood = false;
  let showBelts = false;
  let showBracers = false;
  let headgear: NpcAccessory = npc.appearance?.accessory ?? NpcAccessory.NONE;
  let rightHandProp: CharacterRightHandProp = 'NONE';
  let leftHandProp: CharacterLeftHandProp = 'NONE';
  let backProp: CharacterBackProp = 'NONE';

  if (isChild || isStudent) {
    useRanger = false;
    useAltOutfitTexture = h % 2 === 1;
    headgear = NpcAccessory.NONE;
    backProp = 'STUDENT_SATCHEL';
  } else {
    switch (occ) {
      case Occupation.GUARD:
        useRanger = true;
        useAltOutfitTexture = h % 2 === 0;
        showPauldrons = true;
        showBelts = true;
        showBracers = true;
        headgear = NpcAccessory.GUARD_CREST;
        rightHandProp = 'AXE_BATTLE';
        leftHandProp = 'WOOD_SHIELD';
        break;
      case Occupation.BLACKSMITH:
        useRanger = true;
        useAltOutfitTexture = true;
        showPauldrons = false;
        showBelts = true;
        showBracers = true;
        headgear = NpcAccessory.NONE;
        rightHandProp = 'HAMMER_WAR';
        break;
      case Occupation.MINER:
        useRanger = true;
        useAltOutfitTexture = false;
        showPauldrons = false;
        showBelts = true;
        showBracers = true;
        headgear = NpcAccessory.MINER_LAMP_HELMET;
        rightHandProp = 'HAMMER_WAR';
        leftHandProp = 'LANTERN';
        break;
      case Occupation.WOODCUTTER:
        useRanger = false;
        useAltOutfitTexture = true;
        headgear = NpcAccessory.WORK_HAT;
        rightHandProp = 'AXE_BATTLE';
        break;
      case Occupation.FARMER:
        useRanger = false;
        useAltOutfitTexture = h % 2 === 1;
        headgear = NpcAccessory.STRAW_HAT;
        rightHandProp = 'FARM_HOE';
        break;
      case Occupation.MERCHANT:
        useRanger = npc.isCaravan || h % 2 === 0;
        useAltOutfitTexture = true;
        showPauldrons = false;
        showHood = useRanger && (npc.isCaravan || h % 3 === 0);
        showBelts = useRanger;
        showBracers = false;
        headgear = showHood ? NpcAccessory.NONE : NpcAccessory.MERCHANT_SASH;
        leftHandProp = 'LANTERN';
        backProp = 'MERCHANT_SATCHEL';
        break;
      case Occupation.BUILDER:
        useRanger = false;
        useAltOutfitTexture = true;
        headgear = NpcAccessory.BUILDER_HARD_HAT;
        rightHandProp = 'HAMMER_WAR';
        break;
      case Occupation.UNEMPLOYED:
      default:
        useRanger = false;
        useAltOutfitTexture = h % 2 === 1;
        headgear = NpcAccessory.NONE;
        if (isElder) {
          rightHandProp = 'WALKING_STAFF';
        }
        break;
    }
  }

  const modelId: CharacterModelAssetId =
    gender === 'FEMALE'
      ? useRanger
        ? 'human_female_ranger'
        : 'human_female_peasant'
      : useRanger
        ? 'human_male_ranger'
        : 'human_male_peasant';

  // Hairstyle variety by gender + deterministic NPC hash + profession
  const maleHairs: CharacterHairAssetId[] = ['hair_parted', 'hair_buzzed', 'hair_long'];
  const femaleHairs: CharacterHairAssetId[] = ['hair_long', 'hair_buns', 'hair_parted'];
  let hairAssetId: CharacterHairAssetId | null =
    gender === 'FEMALE'
      ? femaleHairs[h % femaleHairs.length]
      : occ === Occupation.BLACKSMITH || occ === Occupation.MINER
        ? h % 2 === 0
          ? 'hair_buzzed'
          : 'hair_parted'
        : maleHairs[h % maleHairs.length];

  // Hide scalp hair if hood covers the head (prevents clipping)
  if (showHood) {
    hairAssetId = null;
  }

  // Facial hair for adult/elder males (especially blacksmiths, woodcutters, elders, guards)
  const hasBeard =
    gender === 'MALE' &&
    !isChild &&
    !isStudent &&
    (isElder ||
      occ === Occupation.BLACKSMITH ||
      occ === Occupation.WOODCUTTER ||
      h % 3 === 0);

  const skinHex = npc.appearance?.skinColorHex ?? 0xe2b48d;
  const useLightSkinTexture = getHexLuminance(skinHex) >= 0.54;
  const outfitTintHex = npc.appearance?.outfitPrimaryHex ?? occMeta.primaryColorHex;
  const accentHex = npc.appearance?.outfitAccentHex ?? occMeta.accentColorHex;
  const hairColorHex = isElder
    ? h % 2 === 0
      ? 0xcad0d6
      : 0x9aa3ad
    : (npc.appearance?.hairColorHex ?? 0x3b2c20);

  // Body proportions by life stage & individual subtle variance
  let heightScale = 0.97 + ((h % 7) * 0.01);
  let widthScale = 0.96 + (((h >> 3) % 5) * 0.02);
  if (isChild) {
    heightScale = 0.76 + (h % 4) * 0.02;
    widthScale = 0.84;
  } else if (isStudent) {
    heightScale = 0.86 + (h % 4) * 0.015;
    widthScale = 0.90;
  } else if (isElder) {
    heightScale = 0.94;
    widthScale = 0.95;
  } else if (occ === Occupation.BLACKSMITH || occ === Occupation.GUARD) {
    heightScale = Math.max(heightScale, 1.02);
    widthScale = Math.max(widthScale, 1.06);
  }

  const variantKey = [
    'npc',
    npc.id,
    modelId,
    occ,
    npc.lifeStage,
    useAltOutfitTexture ? 'alt' : 'base',
    useLightSkinTexture ? 'lskin' : 'dskin',
    hairAssetId ?? 'nohair',
    hasBeard ? 'b1' : 'b0',
    showPauldrons ? 'p1' : 'p0',
    showHood ? 'h1' : 'h0',
    headgear,
    rightHandProp,
    leftHandProp,
    backProp,
  ].join(':');

  return {
    variantKey,
    modelId,
    useAltOutfitTexture,
    useLightSkinTexture,
    skinTintHex: skinHex,
    outfitTintHex,
    accentHex,
    hairAssetId,
    hairColorHex,
    hasBeard,
    showPauldrons,
    showHood,
    showBelts,
    showBracers,
    headgear,
    rightHandProp,
    leftHandProp,
    backProp,
    heightScale,
    widthScale,
    isHero: false,
  };
}

class CharacterAssetManager {
  private readonly loader = new GLTFLoader();
  private readonly textureLoader = new THREE.TextureLoader();

  private readonly modelBundles = new Map<CharacterModelAssetId, LoadedCharacterModelBundle>();
  private readonly modelPromises = new Map<CharacterModelAssetId, Promise<LoadedCharacterModelBundle | null>>();

  private readonly hairBundles = new Map<CharacterHairAssetId, LoadedHairBundle>();
  private readonly hairPromises = new Map<CharacterHairAssetId, Promise<LoadedHairBundle | null>>();

  private readonly variationTextures = new Map<CharacterTextureVariationId, THREE.Texture>();
  private readonly texturePromises = new Map<CharacterTextureVariationId, Promise<THREE.Texture | null>>();

  private animationClips: THREE.AnimationClip[] | null = null;
  private animationPromise: Promise<THREE.AnimationClip[] | null> | null = null;

  private readonly stages = new Map<string, AssetIntegrationStage>();
  private readonly listeners = new Set<() => void>();
  private preloadStarted = false;
  private activeInstanceCount = 0;

  constructor() {
    for (const m of CHARACTER_MODEL_CATALOG) this.stages.set(m.id, 'DISCOVERED');
    for (const h of CHARACTER_HAIR_CATALOG) this.stages.set(h.id, 'DISCOVERED');
    this.stages.set(CHARACTER_ANIMATION_LIBRARY.id, 'DISCOVERED');
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange(): void {
    for (const cb of this.listeners) {
      try {
        cb();
      } catch {
        // Ignore subscriber error
      }
    }
  }

  private setStage(id: string, stage: AssetIntegrationStage): void {
    const prev = this.stages.get(id);
    if (!prev || STAGE_RANK[stage] > STAGE_RANK[prev]) {
      this.stages.set(id, stage);
    }
  }

  private loadGltf(url: string): Promise<GLTF> {
    return new Promise((resolve, reject) => {
      this.loader.load(url, resolve, undefined, reject);
    });
  }

  public ensureAnimationsLoaded(): Promise<THREE.AnimationClip[] | null> {
    if (this.animationClips) return Promise.resolve(this.animationClips);
    if (this.animationPromise) return this.animationPromise;

    this.animationPromise = (async () => {
      try {
        const gltf = await this.loadGltf(CHARACTER_ANIMATION_LIBRARY.file);
        this.setStage(CHARACTER_ANIMATION_LIBRARY.id, 'PARSED');
        this.animationClips = gltf.animations ?? [];
        if (this.animationClips.length > 0) {
          this.setStage(CHARACTER_ANIMATION_LIBRARY.id, 'MESH_LOADED');
        }
        this.emitChange();
        return this.animationClips;
      } catch (err) {
        console.warn(`[CharacterAssetManager] Failed to load ${CHARACTER_ANIMATION_LIBRARY.file}:`, err);
        return null;
      } finally {
        this.animationPromise = null;
      }
    })();

    return this.animationPromise;
  }

  public ensureModelLoaded(id: CharacterModelAssetId): Promise<LoadedCharacterModelBundle | null> {
    const cached = this.modelBundles.get(id);
    if (cached) return Promise.resolve(cached);
    const existing = this.modelPromises.get(id);
    if (existing) return existing;

    const entry = getCharacterModelEntry(id);
    const promise = (async () => {
      try {
        const gltf = await this.loadGltf(entry.file);
        this.setStage(id, 'PARSED');
        gltf.scene.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(gltf.scene);
        const size = new THREE.Vector3();
        box.getSize(size);

        let hasMesh = false;
        gltf.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            hasMesh = true;
            mesh.frustumCulled = false;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) {
              if (!m) continue;
              const std = m as THREE.MeshStandardMaterial;
              if (typeof std.roughness === 'number') {
                std.roughness = Math.max(0.45, Math.min(0.92, std.roughness));
              }
              if (typeof std.metalness === 'number') {
                std.metalness = Math.min(0.35, std.metalness);
              }
            }
          }
        });
        if (hasMesh) this.setStage(id, 'MATERIAL_LOADED');

        const bundle: LoadedCharacterModelBundle = {
          entry,
          scene: gltf.scene,
          rawHeight: Math.max(0.5, size.y),
          restMinY: Number.isFinite(box.min.y) ? box.min.y : 0,
        };
        this.modelBundles.set(id, bundle);
        this.emitChange();
        return bundle;
      } catch (err) {
        console.warn(`[CharacterAssetManager] Failed to load character model ${entry.file}:`, err);
        return null;
      } finally {
        this.modelPromises.delete(id);
      }
    })();

    this.modelPromises.set(id, promise);
    return promise;
  }

  public ensureHairLoaded(id: CharacterHairAssetId): Promise<LoadedHairBundle | null> {
    const cached = this.hairBundles.get(id);
    if (cached) return Promise.resolve(cached);
    const existing = this.hairPromises.get(id);
    if (existing) return existing;

    const entry = CHARACTER_HAIR_CATALOG.find((h) => h.id === id);
    if (!entry) return Promise.resolve(null);

    const promise = (async () => {
      try {
        const gltf = await this.loadGltf(entry.file);
        this.setStage(id, 'MATERIAL_LOADED');
        const bundle: LoadedHairBundle = { id, scene: gltf.scene };
        this.hairBundles.set(id, bundle);
        this.emitChange();
        return bundle;
      } catch (err) {
        console.warn(`[CharacterAssetManager] Failed to load hair GLB ${entry.file}:`, err);
        return null;
      } finally {
        this.hairPromises.delete(id);
      }
    })();

    this.hairPromises.set(id, promise);
    return promise;
  }

  public ensureVariationTextureLoaded(id: CharacterTextureVariationId): Promise<THREE.Texture | null> {
    const cached = this.variationTextures.get(id);
    if (cached) return Promise.resolve(cached);
    const existing = this.texturePromises.get(id);
    if (existing) return existing;

    const url = CHARACTER_TEXTURE_VARIATIONS[id];
    const promise = new Promise<THREE.Texture | null>((resolve) => {
      this.textureLoader.load(
        url,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.flipY = false;
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.needsUpdate = true;
          this.variationTextures.set(id, tex);
          this.texturePromises.delete(id);
          this.emitChange();
          resolve(tex);
        },
        undefined,
        (err) => {
          console.warn(`[CharacterAssetManager] Failed to load variation texture ${url}:`, err);
          this.texturePromises.delete(id);
          resolve(null);
        }
      );
    });

    this.texturePromises.set(id, promise);
    return promise;
  }

  /**
   * Non-blocking progressive preload of all 10 character GLBs + 4 variation textures.
   * Animations + body models load first so Hero & NPCs appear immediately.
   */
  public preloadCoreCharacters(): void {
    if (this.preloadStarted) return;
    this.preloadStarted = true;

    void (async () => {
      // Phase 1: animations + primary models
      await Promise.all([
        this.ensureAnimationsLoaded(),
        ...CHARACTER_MODEL_CATALOG.map((m) => this.ensureModelLoaded(m.id)),
      ]);
      // Phase 2: modular hair/beards + variation textures
      await Promise.all([
        ...CHARACTER_HAIR_CATALOG.map((h) => this.ensureHairLoaded(h.id)),
        ...(Object.keys(CHARACTER_TEXTURE_VARIATIONS) as CharacterTextureVariationId[]).map((t) =>
          this.ensureVariationTextureLoaded(t)
        ),
      ]);
    })();
  }

  public isCharacterReady(spec: CharacterVisualSpec): boolean {
    if (!this.animationClips || !this.modelBundles.has(spec.modelId)) return false;
    // Wait briefly for requested hair if it is still loading? No: instantiate immediately if body+anims are ready,
    // and world3DRenderer checks a hair/texture readiness key to hot-upgrade once loaded!
    return true;
  }

  /**
   * Returns a compact signature reflecting the spec PLUS whether its optional hair/textures/weapons
   * are loaded, so renderers automatically hot-upgrade as secondary assets arrive.
   */
  public getReadinessSignature(spec: CharacterVisualSpec): string {
    const hairLoaded = !spec.hairAssetId || this.hairBundles.has(spec.hairAssetId);
    const beardLoaded = !spec.hasBeard || this.hairBundles.has('hair_beard');
    const altTexId: CharacterTextureVariationId | null = spec.useAltOutfitTexture
      ? spec.modelId.includes('ranger')
        ? 'ranger_alt'
        : 'peasant_alt'
      : null;
    const altTexLoaded = !altTexId || this.variationTextures.has(altTexId);
    const lightSkinId: CharacterTextureVariationId | null = spec.useLightSkinTexture
      ? spec.modelId.includes('female')
        ? 'skin_female_light'
        : 'skin_male_light'
      : null;
    const lightSkinLoaded = !lightSkinId || this.variationTextures.has(lightSkinId);
    const weaponLoaded =
      spec.rightHandProp === 'AXE_BATTLE'
        ? glbAssetManager.hasPropBundle('axe_battle')
        : spec.rightHandProp === 'HAMMER_WAR'
          ? glbAssetManager.hasPropBundle('hammer_war')
          : true;

    return `${spec.variantKey}|${hairLoaded ? 1 : 0}${beardLoaded ? 1 : 0}${altTexLoaded ? 1 : 0}${lightSkinLoaded ? 1 : 0}${weaponLoaded ? 1 : 0}`;
  }

  public instantiateCharacterSync(
    spec: CharacterVisualSpec,
    initialAnim: CharacterAnimState = 'IDLE',
    phaseOffsetSec = 0
  ): GlbCharacterInstance | null {
    const bodyBundle = this.modelBundles.get(spec.modelId);
    const clips = this.animationClips;
    if (!bodyBundle || !clips || clips.length === 0) return null;

    const ownedMaterials: THREE.Material[] = [];
    const root = new THREE.Group();
    root.name = spec.isHero ? 'hero_glb_character' : `npc_glb_${spec.modelId}`;

    // Ground shadow disk & selection ring
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x081009,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    ownedMaterials.push(shadowMat);
    const shadowDisk = new THREE.Mesh(GEO_SHADOW_DISK, shadowMat);
    shadowDisk.position.y = 0.025;
    shadowDisk.scale.set(spec.widthScale, 1, spec.widthScale);
    root.add(shadowDisk);

    const selectionMat = new THREE.MeshBasicMaterial({
      color: 0xe0b257,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    ownedMaterials.push(selectionMat);
    const selectionRing = new THREE.Mesh(GEO_SELECTION_RING, selectionMat);
    selectionRing.position.y = 0.035;
    selectionRing.visible = false;
    root.add(selectionRing);

    // Clone rigged skeleton safely via SkeletonUtils.clone()
    const modelRoot = SkeletonUtils.clone(bodyBundle.scene);
    const normalizedScale = (bodyBundle.entry.targetHeightMeters / bodyBundle.rawHeight) * spec.heightScale;
    const widthFactor = spec.widthScale / Math.max(0.5, spec.heightScale);
    modelRoot.scale.set(
      normalizedScale * (0.5 + 0.5 * widthFactor),
      normalizedScale,
      normalizedScale * (0.5 + 0.5 * widthFactor)
    );
    // Lift slightly (+0.02m) so walk-cycle toe flex sits flush on terrain surface without sinking
    modelRoot.position.set(0, -bodyBundle.restMinY * normalizedScale + 0.02, 0);

    // Prepare per-instance variation textures & soft PBR tints
    const altOutfitTexId: CharacterTextureVariationId | null = spec.useAltOutfitTexture
      ? bodyBundle.entry.archetype === 'RANGER'
        ? 'ranger_alt'
        : 'peasant_alt'
      : null;
    const altOutfitTex = altOutfitTexId ? this.variationTextures.get(altOutfitTexId) ?? null : null;

    const lightSkinTexId: CharacterTextureVariationId | null = spec.useLightSkinTexture
      ? bodyBundle.entry.gender === 'FEMALE'
        ? 'skin_female_light'
        : 'skin_male_light'
      : null;
    const lightSkinTex = lightSkinTexId ? this.variationTextures.get(lightSkinTexId) ?? null : null;

    const outfitTint = buildSoftTintColor(spec.outfitTintHex, spec.isHero ? 0.52 : 0.46);
    const skinTint = buildSoftTintColor(spec.skinTintHex, 0.24);
    const hairTint = buildSoftTintColor(spec.hairColorHex, 0.82);

    const skinnedMeshes: THREE.Mesh[] = [];
    const entryMeta = bodyBundle.entry;

    modelRoot.traverse((child) => {
      // Mark all GLB geometry nodes shared so outer scene.dispose() never disposes cached prototype BufferGeometries
      child.userData.sharedGlbResource = true;

      // Toggle modular armor/hood/belt/bracer meshes by profession & attire
      if (entryMeta.pauldronMeshName && child.name === entryMeta.pauldronMeshName) {
        child.visible = spec.showPauldrons;
      } else if (entryMeta.hoodMeshName && child.name === entryMeta.hoodMeshName) {
        child.visible = spec.showHood;
      } else if (entryMeta.beltMeshNames && entryMeta.beltMeshNames.includes(child.name)) {
        child.visible = spec.showBelts;
      } else if (entryMeta.bracerMeshName && child.name === entryMeta.bracerMeshName) {
        child.visible = spec.showBracers;
      }

      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;

      // CRITICAL: Prevent GPU-skinned meshes from disappearing when animated outside rest bounding box
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      skinnedMeshes.push(mesh);

      const cloneMat = (orig: THREE.Material): THREE.Material => {
        const cloned = orig.clone();
        ownedMaterials.push(cloned);
        const std = cloned as THREE.MeshStandardMaterial;
        const mName = orig.name || '';
        if (mName === 'MAT_OUTFIT') {
          if (altOutfitTex) {
            std.map = altOutfitTex;
          }
          std.color.copy(outfitTint);
          std.needsUpdate = true;
        } else if (mName === 'MAT_SKIN') {
          if (lightSkinTex) {
            std.map = lightSkinTex;
          }
          std.color.copy(skinTint);
          std.needsUpdate = true;
        } else if (mName === 'MAT_EYEBROWS') {
          std.color.copy(hairTint);
          std.needsUpdate = true;
        }
        return cloned;
      };

      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(cloneMat);
      } else if (mesh.material) {
        mesh.material = cloneMat(mesh.material);
      }
    });

    root.add(modelRoot);

    // Find skeleton bones for attaching hair, beard, headgear, satchels, and weapons/tools
    const headBone = modelRoot.getObjectByName('Head');
    const spineBone = modelRoot.getObjectByName('spine_02') ?? modelRoot.getObjectByName('spine_03');
    const rightHandBone = modelRoot.getObjectByName('hand_r');
    const leftHandBone = modelRoot.getObjectByName('hand_l');

    let lampMaterial: THREE.MeshStandardMaterial | null = null;

    // Attach 3D Hair & Beard GLBs to Head bone (already pre-baked in Head local space!)
    if (headBone) {
      if (spec.hairAssetId) {
        const hairBundle = this.hairBundles.get(spec.hairAssetId);
        if (hairBundle) {
          const hairClone = this.cloneHairAttachment(hairBundle.scene, hairTint, ownedMaterials);
          headBone.add(hairClone);
          this.setStage(spec.hairAssetId, 'RENDERED');
        }
      }
      if (spec.hasBeard) {
        const beardBundle = this.hairBundles.get('hair_beard');
        if (beardBundle) {
          const beardClone = this.cloneHairAttachment(beardBundle.scene, hairTint, ownedMaterials);
          headBone.add(beardClone);
          this.setStage('hair_beard', 'RENDERED');
        }
      }

      const headgearResult = this.buildHeadgearAttachment(spec.headgear, spec.accentHex, ownedMaterials);
      if (headgearResult) {
        headBone.add(headgearResult.group);
        if (headgearResult.lampMat) lampMaterial = headgearResult.lampMat;
      }
    }

    // Attach Backpack / Satchel to spine_02
    if (spineBone && spec.backProp !== 'NONE') {
      const backGroup = this.buildBackAttachment(spec.backProp, spec.accentHex, ownedMaterials);
      if (backGroup) spineBone.add(backGroup);
    }

    // Attach Weapon / Tool to hand_r
    if (rightHandBone && spec.rightHandProp !== 'NONE') {
      const rhGroup = this.buildRightHandAttachment(spec.rightHandProp, ownedMaterials);
      if (rhGroup) rightHandBone.add(rhGroup);
    }

    // Attach Shield / Lantern to hand_l
    if (leftHandBone && spec.leftHandProp !== 'NONE') {
      const lhResult = this.buildLeftHandAttachment(spec.leftHandProp, spec.accentHex, ownedMaterials);
      if (lhResult) {
        leftHandBone.add(lhResult.group);
        if (lhResult.lampMat) lampMaterial = lhResult.lampMat;
      }
    }

    // AnimationController with real 24-clip library
    const controller = new CharacterAnimationController(modelRoot, clips, initialAnim, phaseOffsetSec);
    this.setStage(spec.modelId, 'ANIMATED');
    this.setStage(CHARACTER_ANIMATION_LIBRARY.id, 'ANIMATED');
    this.activeInstanceCount++;

    let disposed = false;

    return {
      spec,
      root,
      modelRoot,
      controller,
      shadowDisk,
      selectionRing,
      lampMaterial,
      setShadowsEnabled: (castShadow: boolean, showShadowDisk: boolean) => {
        shadowDisk.visible = showShadowDisk;
        for (const m of skinnedMeshes) {
          m.castShadow = castShadow;
        }
      },
      setSelectionVisible: (visible: boolean) => {
        selectionRing.visible = visible;
      },
      setNightMode: (isNight: boolean) => {
        if (lampMaterial) {
          lampMaterial.emissiveIntensity = isNight ? 2.1 : 0.45;
        }
      },
      setTransform: (x: number, y: number, z: number, groundY: number, facingDeg: number) => {
        root.position.set(x, y, z);
        root.rotation.y = (facingDeg * Math.PI) / 180;
        const elevOffset = groundY - y;
        shadowDisk.position.y = elevOffset + 0.025;
        selectionRing.position.y = elevOffset + 0.035;
      },
      setAnimState: (state: CharacterAnimState, speedMultiplier = 1.0) => {
        controller.setState(state, speedMultiplier);
      },
      updateAnimation: (dt: number) => {
        controller.update(dt);
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        this.activeInstanceCount = Math.max(0, this.activeInstanceCount - 1);
        controller.dispose();
        for (const mat of ownedMaterials) {
          mat.dispose();
        }
        ownedMaterials.length = 0;
      },
    };
  }

  private cloneHairAttachment(
    source: THREE.Group,
    hairTint: THREE.Color,
    ownedMaterials: THREE.Material[]
  ): THREE.Group {
    const clone = source.clone(true);
    clone.traverse((child) => {
      child.userData.sharedGlbResource = true;
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      const applyHairMat = (orig: THREE.Material) => {
        const mat = orig.clone();
        ownedMaterials.push(mat);
        const std = mat as THREE.MeshStandardMaterial;
        std.color.copy(hairTint);
        std.roughness = 0.86;
        std.metalness = 0.04;
        std.needsUpdate = true;
        return mat;
      };
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(applyHairMat);
      } else if (mesh.material) {
        mesh.material = applyHairMat(mesh.material);
      }
    });
    return clone;
  }

  private buildHeadgearAttachment(
    accessory: NpcAccessory,
    accentHex: number,
    ownedMaterials: THREE.Material[]
  ): { group: THREE.Group; lampMat: THREE.MeshStandardMaterial | null } | null {
    if (accessory === NpcAccessory.NONE || accessory === NpcAccessory.STUDENT_SATCHEL || accessory === NpcAccessory.MERCHANT_SASH) {
      return null;
    }

    const group = new THREE.Group();
    group.name = `headgear_${accessory}`;
    group.userData.sharedGlbResource = true;
    let lampMat: THREE.MeshStandardMaterial | null = null;

    const addPart = (mesh: THREE.Mesh) => {
      mesh.userData.sharedGlbResource = true;
      mesh.castShadow = true;
      group.add(mesh);
    };

    if (accessory === NpcAccessory.STRAW_HAT) {
      const mat = new THREE.MeshStandardMaterial({ color: 0xdcb86a, roughness: 0.9 });
      const bandMat = new THREE.MeshStandardMaterial({ color: 0x7a4128, roughness: 0.85 });
      ownedMaterials.push(mat, bandMat);
      const brim = new THREE.Mesh(GEO_HAT_BRIM, mat);
      brim.position.set(0, 0.16, 0.01);
      const crown = new THREE.Mesh(GEO_HAT_CROWN, mat);
      crown.position.set(0, 0.22, 0.01);
      const band = new THREE.Mesh(GEO_HAT_CROWN, bandMat);
      band.scale.set(1.03, 0.28, 1.03);
      band.position.set(0, 0.185, 0.01);
      addPart(brim);
      addPart(crown);
      addPart(band);
    } else if (accessory === NpcAccessory.WORK_HAT) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x6b472d, roughness: 0.88 });
      ownedMaterials.push(mat);
      const cap = new THREE.Mesh(GEO_HELM_DOME, mat);
      cap.position.set(0, 0.12, 0.0);
      cap.scale.set(1.05, 0.9, 1.08);
      addPart(cap);
    } else if (accessory === NpcAccessory.BUILDER_HARD_HAT) {
      const mat = new THREE.MeshStandardMaterial({ color: 0xe6b437, roughness: 0.52, metalness: 0.12 });
      ownedMaterials.push(mat);
      const dome = new THREE.Mesh(GEO_HELM_DOME, mat);
      dome.position.set(0, 0.12, 0.0);
      dome.scale.set(1.08, 1.0, 1.12);
      const brim = new THREE.Mesh(GEO_HAT_BRIM, mat);
      brim.scale.set(0.66, 0.7, 0.72);
      brim.position.set(0, 0.14, 0.03);
      addPart(dome);
      addPart(brim);
    } else if (accessory === NpcAccessory.MINER_LAMP_HELMET) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.45, metalness: 0.55 });
      lampMat = new THREE.MeshStandardMaterial({
        color: 0xfff2a6,
        emissive: 0xffcf40,
        emissiveIntensity: 0.9,
        roughness: 0.25,
      });
      ownedMaterials.push(mat, lampMat);
      const dome = new THREE.Mesh(GEO_HELM_DOME, mat);
      dome.position.set(0, 0.12, 0.0);
      dome.scale.set(1.1, 1.02, 1.14);
      const lamp = new THREE.Mesh(GEO_LAMP_BOX, lampMat);
      lamp.position.set(0, 0.18, 0.145);
      addPart(dome);
      addPart(lamp);
    } else if (accessory === NpcAccessory.GUARD_CREST) {
      const steelMat = new THREE.MeshStandardMaterial({ color: 0x8a97a8, roughness: 0.36, metalness: 0.72 });
      const crestMat = new THREE.MeshStandardMaterial({ color: accentHex || 0xd9ad5b, roughness: 0.45, metalness: 0.25 });
      ownedMaterials.push(steelMat, crestMat);
      const dome = new THREE.Mesh(GEO_HELM_DOME, steelMat);
      dome.position.set(0, 0.12, 0.0);
      dome.scale.set(1.12, 1.08, 1.16);
      const crest = new THREE.Mesh(GEO_HELM_CREST, crestMat);
      crest.position.set(0, 0.27, -0.01);
      addPart(dome);
      addPart(crest);
    }

    return { group, lampMat };
  }

  private buildBackAttachment(
    backProp: CharacterBackProp,
    accentHex: number,
    ownedMaterials: THREE.Material[]
  ): THREE.Group | null {
    const group = new THREE.Group();
    group.name = `back_${backProp}`;
    group.userData.sharedGlbResource = true;

    if (backProp === 'ADVENTURER_PACK') {
      const leatherMat = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.82 });
      const rollMat = new THREE.MeshStandardMaterial({ color: 0x3b6355, roughness: 0.88 });
      ownedMaterials.push(leatherMat, rollMat);
      const pack = new THREE.Mesh(GEO_PACK, leatherMat);
      pack.position.set(0, 0.04, -0.17);
      pack.userData.sharedGlbResource = true;
      pack.castShadow = true;
      const roll = new THREE.Mesh(GEO_BEDROLL, rollMat);
      roll.position.set(0, 0.24, -0.17);
      roll.userData.sharedGlbResource = true;
      roll.castShadow = true;
      group.add(pack, roll);
      return group;
    }

    const mat = new THREE.MeshStandardMaterial({
      color: backProp === 'MERCHANT_SATCHEL' ? 0x734226 : (accentHex || 0x4c7a78),
      roughness: 0.82,
    });
    ownedMaterials.push(mat);
    const satchel = new THREE.Mesh(GEO_SATCHEL, mat);
    satchel.position.set(0.06, -0.02, -0.15);
    satchel.rotation.z = -0.12;
    satchel.userData.sharedGlbResource = true;
    satchel.castShadow = true;
    group.add(satchel);
    return group;
  }

  private buildRightHandAttachment(
    prop: CharacterRightHandProp,
    ownedMaterials: THREE.Material[]
  ): THREE.Group | null {
    const group = new THREE.Group();
    group.name = `right_hand_${prop}`;
    group.userData.sharedGlbResource = true;
    // Align with hand_r palm grip (local +Y extends down hand, +Z forward)
    group.position.set(0.0, 0.08, 0.03);
    group.rotation.set(Math.PI * 0.5, 0, 0);

    if (prop === 'AXE_BATTLE') {
      const glb = glbAssetManager.instantiateWeaponGlbSync('axe_battle', 0.92);
      if (glb) {
        glb.position.set(0, -0.22, 0);
        group.add(glb);
        return group;
      }
    } else if (prop === 'HAMMER_WAR') {
      const glb = glbAssetManager.instantiateWeaponGlbSync('hammer_war', 0.82);
      if (glb) {
        glb.position.set(0, -0.18, 0);
        group.add(glb);
        return group;
      }
    }

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4528, roughness: 0.85 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x8e98a6, roughness: 0.35, metalness: 0.72 });
    ownedMaterials.push(woodMat, metalMat);

    if (prop === 'WALKING_STAFF') {
      const staff = new THREE.Mesh(GEO_STAFF, woodMat);
      staff.position.set(0, -0.08, 0);
      staff.userData.sharedGlbResource = true;
      staff.castShadow = true;
      group.add(staff);
      return group;
    }

    const handle = new THREE.Mesh(GEO_HANDLE, woodMat);
    handle.position.set(0, 0.22, 0);
    handle.userData.sharedGlbResource = true;
    handle.castShadow = true;
    group.add(handle);

    const headGeo = prop === 'PICKAXE' || prop === 'HAMMER_WAR' ? GEO_PICK_HEAD : GEO_HOE_BLADE;
    const head = new THREE.Mesh(headGeo, metalMat);
    head.position.set(0, 0.56, prop === 'FARM_HOE' ? 0.06 : 0);
    head.userData.sharedGlbResource = true;
    head.castShadow = true;
    group.add(head);
    return group;
  }

  private buildLeftHandAttachment(
    prop: CharacterLeftHandProp,
    accentHex: number,
    ownedMaterials: THREE.Material[]
  ): { group: THREE.Group; lampMat: THREE.MeshStandardMaterial | null } | null {
    const group = new THREE.Group();
    group.name = `left_hand_${prop}`;
    group.userData.sharedGlbResource = true;

    if (prop === 'WOOD_SHIELD') {
      const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.82 });
      const bossMat = new THREE.MeshStandardMaterial({ color: accentHex || 0xc5d0de, roughness: 0.35, metalness: 0.75 });
      ownedMaterials.push(woodMat, bossMat);
      const shield = new THREE.Mesh(GEO_SHIELD, woodMat);
      shield.position.set(0.06, 0.02, 0.04);
      shield.rotation.y = Math.PI * 0.5;
      shield.userData.sharedGlbResource = true;
      shield.castShadow = true;
      const boss = new THREE.Mesh(GEO_SHIELD_BOSS, bossMat);
      boss.position.set(0.09, 0.02, 0.04);
      boss.userData.sharedGlbResource = true;
      group.add(shield, boss);
      return { group, lampMat: null };
    }

    if (prop === 'LANTERN') {
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x2f353d, roughness: 0.5, metalness: 0.6 });
      const lampMat = new THREE.MeshStandardMaterial({
        color: 0xffe999,
        emissive: 0xffb833,
        emissiveIntensity: 0.85,
        roughness: 0.25,
      });
      ownedMaterials.push(frameMat, lampMat);
      group.position.set(0, 0.12, 0.02);
      group.rotation.set(Math.PI * 0.5, 0, 0);
      const body = new THREE.Mesh(GEO_LANTERN_BODY, lampMat);
      body.position.y = -0.1;
      body.userData.sharedGlbResource = true;
      const cap = new THREE.Mesh(GEO_LANTERN_CAP, frameMat);
      cap.position.y = -0.02;
      cap.userData.sharedGlbResource = true;
      group.add(body, cap);
      return { group, lampMat };
    }

    return null;
  }

  public getCharacterIntegrationReport(): CharacterIntegrationReport {
    const stagesObj: Record<string, AssetIntegrationStage> = {};
    for (const [k, v] of this.stages.entries()) {
      stagesObj[k] = v;
    }
    return {
      modelsRegistered: CHARACTER_MODEL_CATALOG.length,
      modelsLoaded: this.modelBundles.size,
      hairAssetsRegistered: CHARACTER_HAIR_CATALOG.length,
      hairAssetsLoaded: this.hairBundles.size,
      animationLibraryLoaded: Boolean(this.animationClips && this.animationClips.length > 0),
      animationClipCount: this.animationClips?.length ?? 0,
      texturesRegistered: Object.keys(CHARACTER_TEXTURE_VARIATIONS).length,
      texturesLoaded: this.variationTextures.size,
      activeInstances: this.activeInstanceCount,
      stages: stagesObj,
    };
  }
}

export const characterAssetManager = new CharacterAssetManager();
