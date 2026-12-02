import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  ANIMAL_ASSET_CATALOG,
  NATURE_ASSET_CATALOG,
  NatureAssetEntry,
  NatureAssetId,
  PROP_ASSET_CATALOG,
  PropAssetEntry,
  PropAssetId,
  STRUCTURE_ASSET_CATALOG,
  StructureAssetEntry,
  StructureAssetId,
  getAnimalAssetEntry,
  getNatureAssetEntry,
  getPropAssetEntry,
  getStructureAssetEntry,
} from '../assets/assetManifests';
import { WildlifeKind } from '../model/blueprintModels';

export type AssetIntegrationStage =
  | 'DISCOVERED'
  | 'PARSED'
  | 'MESH_LOADED'
  | 'MATERIAL_LOADED'
  | 'RENDERED'
  | 'ANIMATED';

export interface NatureVariantPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
}

export interface NatureVariantPrototype {
  assetId: NatureAssetId;
  variantName: string;
  parts: NatureVariantPart[];
  boundingSize: THREE.Vector3;
}

export interface AnimalInstanceResult {
  entryId: string;
  kind: WildlifeKind;
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  clips: THREE.AnimationClip[];
}

export interface MannequinInstanceResult {
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  clips: THREE.AnimationClip[];
}

export interface GlbTelemetry {
  loadedGlbCount: number;
  totalCatalogGlbs: number;
  variantPrototypeCount: number;
  textureCount: number;
  estimatedCpuGpuMb: number;
  activeAnimalSkeletons: number;
  activeAnimControllers: number;
  visibleVegetationInstances: number;
}

export interface CategoryAssetIntegrationSummary {
  registered: number;
  parsed: number;
  meshLoaded: number;
  materialReady: number;
  rendered: number;
  animated: number;
}

export interface AssetIntegrationReport {
  nature: CategoryAssetIntegrationSummary;
  animals: CategoryAssetIntegrationSummary;
  props: CategoryAssetIntegrationSummary;
  structures: CategoryAssetIntegrationSummary;
  totals: CategoryAssetIntegrationSummary;
}

interface LoadedAnimalBundle {
  entryId: string;
  kind: WildlifeKind;
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
  scaleFactor: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
}

export interface StructureInstantiateOptions {
  targetWidth?: number;
  targetDepth?: number;
  targetHeight?: number;
  fitMode?: 'FOOTPRINT' | 'HEIGHT';
  scaleMultiplier?: number;
}

interface LoadedPropBundle {
  entry: PropAssetEntry;
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
  rawHeight: number;
  centerOffsetX: number;
  minY: number;
  centerOffsetZ: number;
}

interface LoadedStructureBundle {
  entry: StructureAssetEntry;
  scene: THREE.Group;
  rawWidth: number;
  rawHeight: number;
  rawDepth: number;
  centerOffsetX: number;
  minY: number;
  centerOffsetZ: number;
}

const STAGE_ORDER: Record<AssetIntegrationStage, number> = {
  DISCOVERED: 0,
  PARSED: 1,
  MESH_LOADED: 2,
  MATERIAL_LOADED: 3,
  RENDERED: 4,
  ANIMATED: 5,
};

function computeGeometryBytes(geom: THREE.BufferGeometry): number {
  let total = 0;
  for (const attr of Object.values(geom.attributes)) {
    if (attr && attr.array) {
      total += attr.array.byteLength;
    }
  }
  if (geom.index && geom.index.array) {
    total += geom.index.array.byteLength;
  }
  return total;
}

/**
 * GLBs encoded with KHR_mesh_quantization often use normalized Int16/Uint16 or interleaved
 * attributes for POSITION and NORMAL. Calling BufferGeometry.applyMatrix4() directly on a
 * normalized integer attribute clamps transformed vertices back to [-1, 1], corrupting scale.
 * Promote POSITION/NORMAL to unnormalized Float32BufferAttribute before applying transforms.
 */
export function dequantizeGeometryForTransform(geom: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const attrName of ['position', 'normal'] as const) {
    const attr = geom.getAttribute(attrName);
    if (!attr) continue;
    const isInterleaved = (attr as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute;
    const isNormalizedOrInt = attr.normalized || !(attr.array instanceof Float32Array);
    if (!isInterleaved && !isNormalizedOrInt) continue;

    const itemSize = attr.itemSize;
    const count = attr.count;
    const out = new Float32Array(count * itemSize);
    for (let i = 0; i < count; i++) {
      out[i * itemSize] = attr.getX(i);
      if (itemSize > 1) out[i * itemSize + 1] = attr.getY(i);
      if (itemSize > 2) out[i * itemSize + 2] = attr.getZ(i);
      if (itemSize > 3) out[i * itemSize + 3] = attr.getW(i);
    }
    geom.setAttribute(attrName, new THREE.BufferAttribute(out, itemSize, false));
  }
  return geom;
}

const METALLIC_NAME_RE = /metal|iron|steel|gold|brass|bronze|blade|ore|silver|copper|crystal|aether|cauldron/i;
const WINDOW_NAME_RE = /window|glass/i;

/**
 * FBX-to-GLB and Kenney kit exports frequently bake fallback PBR values such as
 * metalness=0.4..1.0 and roughness=0.27 onto matte stone, wood, plaster, or foliage.
 * Without a full HDR cubemap those surfaces look pitch-black or metallic plastic.
 * Normalize matte architectural/natural materials while preserving true metals.
 */
export function normalizeGlbMaterial(mat: THREE.Material | THREE.Material[]): void {
  const list = Array.isArray(mat) ? mat : [mat];
  for (const item of list) {
    const std = item as THREE.MeshStandardMaterial;
    if (!std || !std.isMeshStandardMaterial) continue;
    const name = std.name || '';
    if (WINDOW_NAME_RE.test(name)) {
      std.metalness = Math.min(std.metalness ?? 0.2, 0.2);
      std.roughness = Math.max(0.28, Math.min(std.roughness ?? 0.35, 0.55));
      if (std.color && std.color.r < 0.08 && std.color.g < 0.08 && std.color.b < 0.08) {
        std.color.setHex(0x3a4a5e);
      }
      continue;
    }
    if (METALLIC_NAME_RE.test(name)) {
      std.metalness = Math.min(std.metalness ?? 0.65, 0.72);
      std.roughness = Math.max(0.32, Math.min(std.roughness ?? 0.42, 0.58));
      // Prevent ultra-dark metal baseColorFactor from crushing to pure black on mobile GPUs
      if (std.color && std.color.r < 0.14 && std.color.g < 0.14 && std.color.b < 0.14) {
        std.color.offsetHSL(0, 0, 0.14);
      }
      continue;
    }
    // Matte architectural & organic materials (stone, wood, plaster, roof, thatch, cloth, foliage)
    if (!std.metalnessMap) {
      std.metalness = Math.min(std.metalness ?? 0, 0.06);
    }
    if (!std.roughnessMap) {
      std.roughness = Math.max(0.68, Math.min(std.roughness ?? 0.84, 0.94));
    }
  }
}

function collectTexturesFromMaterial(
  mat: THREE.Material | THREE.Material[],
  seenTextures: Set<string>
): number {
  const mats = Array.isArray(mat) ? mat : [mat];
  let bytes = 0;
  const texKeys = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'emissiveMap',
    'aoMap',
    'alphaMap',
  ] as const;

  for (const m of mats) {
    const rec = m as unknown as Record<string, unknown>;
    for (const k of texKeys) {
      const tex = rec[k] as THREE.Texture | null | undefined;
      if (tex && tex.uuid && !seenTextures.has(tex.uuid)) {
        seenTextures.add(tex.uuid);
        const img = tex.image as { width?: number; height?: number } | undefined;
        const w = img?.width ?? 256;
        const h = img?.height ?? 256;
        bytes += w * h * 4;
      }
    }
  }
  return bytes;
}

function findVariantObject(scene: THREE.Group, variantName: string, index: number): THREE.Object3D {
  const exact = scene.getObjectByName(variantName);
  if (exact) return exact;

  const lowerTarget = variantName.toLowerCase();
  let fuzzyMatch: THREE.Object3D | null = null;
  scene.traverse((obj) => {
    if (!fuzzyMatch && obj.name && obj.name.toLowerCase() === lowerTarget) {
      fuzzyMatch = obj;
    }
  });
  if (fuzzyMatch) return fuzzyMatch;

  // Fallback to direct mesh/group children if variant names differ inside GLB
  const candidates: THREE.Object3D[] = [];
  for (const child of scene.children) {
    let hasMesh = false;
    child.traverse((sub) => {
      if ((sub as THREE.Mesh).isMesh) hasMesh = true;
    });
    if (hasMesh) candidates.push(child);
  }
  if (candidates.length > 0) {
    return candidates[index % candidates.length];
  }
  return scene;
}

class GlbAssetManager {
  private readonly loader = new GLTFLoader();
  private readonly listeners = new Set<() => void>();
  private readonly stages = new Map<string, AssetIntegrationStage>();

  private readonly naturePrototypes = new Map<string, NatureVariantPrototype>();
  private readonly naturePromises = new Map<NatureAssetId, Promise<void>>();
  private readonly loadedNatureIds = new Set<NatureAssetId>();

  private readonly animalBundles = new Map<WildlifeKind, LoadedAnimalBundle>();
  private readonly animalPromises = new Map<WildlifeKind, Promise<LoadedAnimalBundle | null>>();

  private readonly propBundles = new Map<PropAssetId, LoadedPropBundle>();
  private readonly propPromises = new Map<PropAssetId, Promise<LoadedPropBundle | null>>();

  private readonly structureBundles = new Map<StructureAssetId, LoadedStructureBundle>();
  private readonly structurePromises = new Map<
    StructureAssetId,
    Promise<LoadedStructureBundle | null>
  >();
  private structureRevision = 0;

  private readonly seenTextureUuids = new Set<string>();
  private estimatedBytes = 0;
  private activeAnimalSkeletons = 0;
  private activeAnimControllers = 0;
  private visibleVegetationInstances = 0;
  private preloadPromise: Promise<void> | null = null;

  constructor() {
    for (const n of NATURE_ASSET_CATALOG) this.stages.set(n.id, 'DISCOVERED');
    for (const a of ANIMAL_ASSET_CATALOG) this.stages.set(a.id, 'DISCOVERED');
    for (const p of PROP_ASSET_CATALOG) this.stages.set(p.id, 'DISCOVERED');
    for (const s of STRUCTURE_ASSET_CATALOG) this.stages.set(s.id, 'DISCOVERED');
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Ignore subscriber UI errors during teardown
      }
    }
  }

  public getStage(id: string): AssetIntegrationStage {
    return this.stages.get(id) ?? 'DISCOVERED';
  }

  public setStage(id: string, stage: AssetIntegrationStage): void {
    const prev = this.stages.get(id) ?? 'DISCOVERED';
    if (STAGE_ORDER[stage] > STAGE_ORDER[prev]) {
      this.stages.set(id, stage);
      this.emitChange();
    }
  }

  public updateRuntimeCounters(
    activeAnimalSkeletons: number,
    activeAnimControllers: number,
    visibleVegetationInstances: number
  ): void {
    this.activeAnimalSkeletons = activeAnimalSkeletons;
    this.activeAnimControllers = activeAnimControllers;
    this.visibleVegetationInstances = visibleVegetationInstances;
  }

  public markNatureRendered(assetId: NatureAssetId): void {
    this.setStage(assetId, 'RENDERED');
  }

  public getAssetIntegrationReport(): AssetIntegrationReport {
    const summarize = (ids: string[]): CategoryAssetIntegrationSummary => {
      const out: CategoryAssetIntegrationSummary = {
        registered: ids.length,
        parsed: 0,
        meshLoaded: 0,
        materialReady: 0,
        rendered: 0,
        animated: 0,
      };
      for (const id of ids) {
        const order = STAGE_ORDER[this.getStage(id)];
        if (order >= STAGE_ORDER.PARSED) out.parsed++;
        if (order >= STAGE_ORDER.MESH_LOADED) out.meshLoaded++;
        if (order >= STAGE_ORDER.MATERIAL_LOADED) out.materialReady++;
        if (order >= STAGE_ORDER.RENDERED) out.rendered++;
        if (order >= STAGE_ORDER.ANIMATED) out.animated++;
      }
      return out;
    };

    const nature = summarize(NATURE_ASSET_CATALOG.map((n) => n.id));
    const animals = summarize(ANIMAL_ASSET_CATALOG.map((a) => a.id));
    const props = summarize(PROP_ASSET_CATALOG.map((p) => p.id));
    const structures = summarize(STRUCTURE_ASSET_CATALOG.map((s) => s.id));
    return {
      nature,
      animals,
      props,
      structures,
      totals: {
        registered: nature.registered + animals.registered + props.registered + structures.registered,
        parsed: nature.parsed + animals.parsed + props.parsed + structures.parsed,
        meshLoaded: nature.meshLoaded + animals.meshLoaded + props.meshLoaded + structures.meshLoaded,
        materialReady:
          nature.materialReady + animals.materialReady + props.materialReady + structures.materialReady,
        rendered: nature.rendered + animals.rendered + props.rendered + structures.rendered,
        animated: nature.animated + animals.animated + props.animated + structures.animated,
      },
    };
  }

  public getTelemetry(): GlbTelemetry {
    const totalCatalogGlbs =
      NATURE_ASSET_CATALOG.length +
      ANIMAL_ASSET_CATALOG.length +
      PROP_ASSET_CATALOG.length +
      STRUCTURE_ASSET_CATALOG.length;
    const loadedGlbCount =
      this.loadedNatureIds.size +
      this.animalBundles.size +
      this.propBundles.size +
      this.structureBundles.size;

    return {
      loadedGlbCount,
      totalCatalogGlbs,
      variantPrototypeCount: this.naturePrototypes.size,
      textureCount: this.seenTextureUuids.size,
      estimatedCpuGpuMb: Math.round((this.estimatedBytes / (1024 * 1024)) * 10) / 10,
      activeAnimalSkeletons: this.activeAnimalSkeletons,
      activeAnimControllers: this.activeAnimControllers,
      visibleVegetationInstances: this.visibleVegetationInstances,
    };
  }

  private loadGltf(url: string): Promise<GLTF> {
    return new Promise((resolve, reject) => {
      this.loader.load(url, resolve, undefined, reject);
    });
  }

  private ensureNaturePackLoaded(natureId: NatureAssetId): Promise<void> {
    if (this.loadedNatureIds.has(natureId)) return Promise.resolve();
    const existing = this.naturePromises.get(natureId);
    if (existing) return existing;

    const entry: NatureAssetEntry = getNatureAssetEntry(natureId);
    const promise = (async () => {
      try {
        const gltf = await this.loadGltf(entry.file);
        this.setStage(entry.id, 'PARSED');
        gltf.scene.updateMatrixWorld(true);

        for (let idx = 0; idx < entry.variants.length; idx++) {
          const variantName = entry.variants[idx];
          const sourceObj = findVariantObject(gltf.scene, variantName, idx);
          const proto = this.buildNatureVariantPrototype(entry, variantName, sourceObj);
          if (proto) {
            this.naturePrototypes.set(`${entry.id}::${idx}`, proto);
          }
        }

        this.loadedNatureIds.add(entry.id);
        this.setStage(entry.id, 'MATERIAL_LOADED');
        this.emitChange();
      } catch (err) {
        console.warn(`[GlbAssetManager] Failed to load nature GLB ${entry.file}:`, err);
      } finally {
        this.naturePromises.delete(natureId);
      }
    })();

    this.naturePromises.set(natureId, promise);
    return promise;
  }

  private buildNatureVariantPrototype(
    entry: NatureAssetEntry,
    variantName: string,
    sourceObj: THREE.Object3D
  ): NatureVariantPrototype | null {
    sourceObj.updateMatrixWorld(true);
    const sourceWorldPos = new THREE.Vector3();
    sourceObj.getWorldPosition(sourceWorldPos);
    const originShift = new THREE.Matrix4().makeTranslation(
      -sourceWorldPos.x,
      -sourceWorldPos.y,
      -sourceWorldPos.z
    );

    const rawParts: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] }> = [];
    const combinedBox = new THREE.Box3();
    let hasBounds = false;

    sourceObj.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;

      const relMatrix = new THREE.Matrix4().multiplyMatrices(originShift, mesh.matrixWorld);
      const geom = dequantizeGeometryForTransform(mesh.geometry.clone());
      geom.applyMatrix4(relMatrix);
      geom.computeBoundingBox();
      if (geom.boundingBox) {
        if (!hasBounds) {
          combinedBox.copy(geom.boundingBox);
          hasBounds = true;
        } else {
          combinedBox.union(geom.boundingBox);
        }
      }

      normalizeGlbMaterial(mesh.material);
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m) continue;
        if ('side' in m && entry.category !== 'ROCK') {
          (m as THREE.Material).side = THREE.DoubleSide;
        }
      }
      this.estimatedBytes += computeGeometryBytes(geom);
      this.estimatedBytes += collectTexturesFromMaterial(mesh.material, this.seenTextureUuids);
      rawParts.push({ geometry: geom, material: mesh.material });
    });

    if (rawParts.length === 0 || !hasBounds) return null;

    const rawSize = new THREE.Vector3();
    const rawCenter = new THREE.Vector3();
    combinedBox.getSize(rawSize);
    combinedBox.getCenter(rawCenter);

    const scaleFactor =
      entry.scaleMode === 'FOOTPRINT' && entry.targetFootprintMeters
        ? entry.targetFootprintMeters / Math.max(0.05, Math.max(rawSize.x, rawSize.z))
        : entry.targetHeightMeters / Math.max(0.05, rawSize.y);

    const normMatrix = new THREE.Matrix4()
      .makeScale(scaleFactor, scaleFactor, scaleFactor)
      .multiply(new THREE.Matrix4().makeTranslation(-rawCenter.x, -combinedBox.min.y, -rawCenter.z));

    for (const part of rawParts) {
      part.geometry.applyMatrix4(normMatrix);
      part.geometry.computeBoundingBox();
      part.geometry.computeBoundingSphere();
    }

    this.setStage(entry.id, 'MESH_LOADED');
    return {
      assetId: entry.id,
      variantName,
      parts: rawParts,
      boundingSize: rawSize.multiplyScalar(scaleFactor),
    };
  }

  public async requestNatureVariant(
    natureId: NatureAssetId,
    variantIndex: number
  ): Promise<NatureVariantPrototype | null> {
    await this.ensureNaturePackLoaded(natureId);
    return this.getNatureVariantPrototypeSync(natureId, variantIndex);
  }

  public getNatureVariantPrototypeSync(
    natureId: NatureAssetId,
    variantIndex: number
  ): NatureVariantPrototype | null {
    const entry = getNatureAssetEntry(natureId);
    const len = Math.max(1, entry.variants.length);
    const safeIdx = ((Math.trunc(variantIndex) % len) + len) % len;
    return this.naturePrototypes.get(`${natureId}::${safeIdx}`) ?? null;
  }

  public instantiateNatureVariant(
    natureId: NatureAssetId,
    variantIndex: number,
    scale = 1,
    castShadow = false
  ): THREE.Group | null {
    const proto = this.getNatureVariantPrototypeSync(natureId, variantIndex);
    if (!proto) return null;

    const group = new THREE.Group();
    group.name = `${natureId}_${proto.variantName}`;
    for (const part of proto.parts) {
      const mesh = new THREE.Mesh(part.geometry, part.material);
      mesh.userData.sharedGlbResource = true;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = false;
      group.add(mesh);
    }
    group.scale.setScalar(scale);
    this.setStage(natureId, 'RENDERED');
    return group;
  }

  private ensureAnimalBundleLoaded(kind: WildlifeKind): Promise<LoadedAnimalBundle | null> {
    const cached = this.animalBundles.get(kind);
    if (cached) return Promise.resolve(cached);

    const existing = this.animalPromises.get(kind);
    if (existing) return existing;

    const entry = getAnimalAssetEntry(kind);
    if (!entry) return Promise.resolve(null);

    const promise = (async () => {
      try {
        const gltf = await this.loadGltf(entry.file);
        this.setStage(entry.id, 'PARSED');

        gltf.scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const safeHeight = Math.max(0.05, size.y);
        const scaleFactor = entry.targetHeightMeters / safeHeight;

        let foundMesh = false;
        gltf.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh && mesh.geometry) {
            foundMesh = true;
            this.estimatedBytes += computeGeometryBytes(mesh.geometry);
            if (mesh.material) {
              normalizeGlbMaterial(mesh.material);
              this.estimatedBytes += collectTexturesFromMaterial(
                mesh.material,
                this.seenTextureUuids
              );
            }
          }
        });
        if (foundMesh) this.setStage(entry.id, 'MESH_LOADED');

        const bundle: LoadedAnimalBundle = {
          entryId: entry.id,
          kind,
          scene: gltf.scene,
          clips: gltf.animations ?? [],
          scaleFactor,
          offsetX: -center.x * scaleFactor,
          offsetY: -box.min.y * scaleFactor,
          offsetZ: -center.z * scaleFactor,
        };

        this.animalBundles.set(kind, bundle);
        this.setStage(entry.id, 'MATERIAL_LOADED');
        this.emitChange();
        return bundle;
      } catch (err) {
        console.warn(`[GlbAssetManager] Failed to load animal GLB ${entry.file}:`, err);
        return null;
      } finally {
        this.animalPromises.delete(kind);
      }
    })();

    this.animalPromises.set(kind, promise);
    return promise;
  }

  public hasAnimalBundle(kind: WildlifeKind): boolean {
    return this.animalBundles.has(kind);
  }

  public async requestAnimalGlb(kind: WildlifeKind): Promise<AnimalInstanceResult | null> {
    await this.ensureAnimalBundleLoaded(kind);
    return this.instantiateAnimalGlbSync(kind);
  }

  public instantiateAnimalGlbSync(kind: WildlifeKind): AnimalInstanceResult | null {
    const bundle = this.animalBundles.get(kind);
    if (!bundle) return null;

    const modelRoot = SkeletonUtils.clone(bundle.scene);
    modelRoot.scale.setScalar(bundle.scaleFactor);
    modelRoot.position.set(bundle.offsetX, bundle.offsetY, bundle.offsetZ);
    modelRoot.traverse((child) => {
      child.userData.sharedGlbResource = true;
    });

    const root = new THREE.Group();
    root.name = `animal_${bundle.entryId}`;
    root.add(modelRoot);

    this.setStage(bundle.entryId, 'RENDERED');
    return {
      entryId: bundle.entryId,
      kind,
      root,
      modelRoot,
      clips: bundle.clips,
    };
  }

  private ensurePropBundleLoaded(id: PropAssetId): Promise<LoadedPropBundle | null> {
    const cached = this.propBundles.get(id);
    if (cached) return Promise.resolve(cached);

    const existing = this.propPromises.get(id);
    if (existing) return existing;

    const entry = getPropAssetEntry(id);
    const promise = (async () => {
      try {
        const gltf = await this.loadGltf(entry.file);
        this.setStage(entry.id, 'PARSED');

        gltf.scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        let foundMesh = false;
        gltf.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh && mesh.geometry) {
            foundMesh = true;
            this.estimatedBytes += computeGeometryBytes(mesh.geometry);
            if (mesh.material) {
              normalizeGlbMaterial(mesh.material);
              this.estimatedBytes += collectTexturesFromMaterial(
                mesh.material,
                this.seenTextureUuids
              );
            }
          }
        });
        if (foundMesh) this.setStage(entry.id, 'MESH_LOADED');

        const bundle: LoadedPropBundle = {
          entry,
          scene: gltf.scene,
          clips: gltf.animations ?? [],
          rawHeight: Math.max(0.05, size.y),
          centerOffsetX: center.x,
          minY: box.min.y,
          centerOffsetZ: center.z,
        };

        this.propBundles.set(id, bundle);
        this.setStage(entry.id, 'MATERIAL_LOADED');
        this.emitChange();
        return bundle;
      } catch (err) {
        console.warn(`[GlbAssetManager] Failed to load prop GLB ${entry.file}:`, err);
        return null;
      } finally {
        this.propPromises.delete(id);
      }
    })();

    this.propPromises.set(id, promise);
    return promise;
  }

  public hasPropBundle(id: PropAssetId): boolean {
    return this.propBundles.has(id);
  }

  public instantiateWeaponGlbSync(
    id: 'axe_battle' | 'hammer_war' | 'war_lance',
    targetHeight?: number
  ): THREE.Group | null {
    const bundle = this.propBundles.get(id);
    if (!bundle) return null;

    const scale = (targetHeight ?? bundle.entry.targetHeightMeters) / bundle.rawHeight;
    const cloned = bundle.scene.clone(true);
    cloned.scale.setScalar(scale);
    cloned.position.set(
      -bundle.centerOffsetX * scale,
      -bundle.minY * scale,
      -bundle.centerOffsetZ * scale
    );
    cloned.traverse((child) => {
      child.userData.sharedGlbResource = true;
    });

    const root = new THREE.Group();
    root.name = `weapon_${id}`;
    root.add(cloned);
    this.setStage(id, 'RENDERED');
    return root;
  }

  public instantiateMannequinGlbSync(targetHeight?: number): MannequinInstanceResult | null {
    const bundle = this.propBundles.get('training_mannequin');
    if (!bundle) return null;

    const scale = (targetHeight ?? bundle.entry.targetHeightMeters) / bundle.rawHeight;
    const modelRoot = SkeletonUtils.clone(bundle.scene);
    modelRoot.scale.setScalar(scale);
    modelRoot.position.set(
      -bundle.centerOffsetX * scale,
      -bundle.minY * scale,
      -bundle.centerOffsetZ * scale
    );
    modelRoot.traverse((child) => {
      child.userData.sharedGlbResource = true;
    });

    const root = new THREE.Group();
    root.name = 'training_mannequin';
    root.add(modelRoot);
    this.setStage('training_mannequin', 'RENDERED');

    return {
      root,
      modelRoot,
      clips: bundle.clips,
    };
  }

  public getStructureRevision(): number {
    return this.structureRevision;
  }

  public hasStructureBundle(id: StructureAssetId): boolean {
    return this.structureBundles.has(id);
  }

  public ensureStructureBundleLoaded(
    id: StructureAssetId
  ): Promise<LoadedStructureBundle | null> {
    const cached = this.structureBundles.get(id);
    if (cached) return Promise.resolve(cached);

    const existing = this.structurePromises.get(id);
    if (existing) return existing;

    const entry = getStructureAssetEntry(id);
    const promise = (async () => {
      try {
        const gltf = await this.loadGltf(entry.file);
        this.setStage(entry.id, 'PARSED');

        // Strip embedded *_collider proxy meshes so they never occlude art geometry or skew bounds
        const colliderMeshes: THREE.Object3D[] = [];
        gltf.scene.traverse((obj) => {
          if (obj.name && /collider/i.test(obj.name)) {
            colliderMeshes.push(obj);
          }
        });
        for (const colObj of colliderMeshes) {
          colObj.visible = false;
          colObj.parent?.remove(colObj);
        }

        // Crucial for prebuilt GLBs with node-level Blender Z-up -> Y-up & cm -> m transforms
        gltf.scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        let foundMesh = false;
        gltf.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh && mesh.geometry) {
            foundMesh = true;
            this.estimatedBytes += computeGeometryBytes(mesh.geometry);
            if (mesh.material) {
              normalizeGlbMaterial(mesh.material);
              this.estimatedBytes += collectTexturesFromMaterial(
                mesh.material,
                this.seenTextureUuids
              );
            }
          }
        });
        if (foundMesh) this.setStage(entry.id, 'MESH_LOADED');

        const bundle: LoadedStructureBundle = {
          entry,
          scene: gltf.scene,
          rawWidth: Math.max(0.05, size.x),
          rawHeight: Math.max(0.05, size.y),
          rawDepth: Math.max(0.05, size.z),
          centerOffsetX: center.x,
          minY: box.min.y,
          centerOffsetZ: center.z,
        };

        this.structureBundles.set(id, bundle);
        this.structureRevision++;
        this.setStage(entry.id, 'MATERIAL_LOADED');
        this.emitChange();
        return bundle;
      } catch (err) {
        console.warn(`[GlbAssetManager] Failed to load structure GLB ${entry.file}:`, err);
        return null;
      } finally {
        this.structurePromises.delete(id);
      }
    })();

    this.structurePromises.set(id, promise);
    return promise;
  }

  public instantiateStructureGlbSync(
    id: StructureAssetId,
    opts?: StructureInstantiateOptions
  ): THREE.Group | null {
    const bundle = this.structureBundles.get(id);
    if (!bundle) return null;

    const fitMode = opts?.fitMode ?? bundle.entry.defaultScaleMode;
    let scale = 1;
    if (fitMode === 'HEIGHT' || opts?.targetHeight !== undefined) {
      const targetH = opts?.targetHeight ?? bundle.entry.targetMeters;
      scale = targetH / bundle.rawHeight;
    } else if (opts?.targetWidth !== undefined && opts?.targetDepth !== undefined) {
      // Uniformly fit inside building collision footprint without distorting proportions
      const sx = opts.targetWidth / bundle.rawWidth;
      const sz = opts.targetDepth / bundle.rawDepth;
      scale = Math.min(sx, sz);
    } else {
      const targetFootprint = opts?.targetWidth ?? opts?.targetDepth ?? bundle.entry.targetMeters;
      scale = targetFootprint / Math.max(bundle.rawWidth, bundle.rawDepth);
    }
    scale *= opts?.scaleMultiplier ?? 1;

    const cloned = bundle.scene.clone(true);
    cloned.scale.setScalar(scale);
    cloned.position.set(
      -bundle.centerOffsetX * scale,
      -bundle.minY * scale,
      -bundle.centerOffsetZ * scale
    );
    cloned.traverse((child) => {
      child.userData.sharedGlbResource = true;
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    const root = new THREE.Group();
    root.name = `structure_${id}`;
    root.add(cloned);
    this.setStage(id, 'RENDERED');
    return root;
  }

  public preloadWorldEssentials(): Promise<void> {
    if (this.preloadPromise) return this.preloadPromise;

    this.preloadPromise = (async () => {
      // Phase 1: Starter village buildings, crops, core ground vegetation & weapons
      await Promise.allSettled([
        this.ensureNaturePackLoaded('grass'),
        this.ensureNaturePackLoaded('flowers'),
        this.ensureNaturePackLoaded('bushes'),
        this.ensureNaturePackLoaded('rocks'),
        this.ensureNaturePackLoaded('trees'),
        this.ensurePropBundleLoaded('axe_battle'),
        this.ensurePropBundleLoaded('hammer_war'),
        this.ensureStructureBundleLoaded('house_a'),
        this.ensureStructureBundleLoaded('house_b'),
        this.ensureStructureBundleLoaded('house_c'),
        this.ensureStructureBundleLoaded('well'),
        this.ensureStructureBundleLoaded('market_stand_a'),
        this.ensureStructureBundleLoaded('market_stand_b'),
        this.ensureStructureBundleLoaded('blacksmith'),
        this.ensureStructureBundleLoaded('crops_wheat_a'),
        this.ensureStructureBundleLoaded('crops_wheat_b'),
        this.ensureStructureBundleLoaded('crop_pumpkin'),
        this.ensureStructureBundleLoaded('fence'),
        this.ensureStructureBundleLoaded('barrel'),
        this.ensureStructureBundleLoaded('crate'),
        this.ensureStructureBundleLoaded('ore_vein'),
        this.ensureStructureBundleLoaded('mine_entrance'),
        this.ensureStructureBundleLoaded('mana_crystal'),
      ]);

      // Phase 2: Secondary village buildings, props, biome trees, Tropical Ruins foliage & mannequin
      await Promise.allSettled([
        this.ensureStructureBundleLoaded('inn'),
        this.ensureStructureBundleLoaded('barracks'),
        this.ensureStructureBundleLoaded('sawmill'),
        this.ensureStructureBundleLoaded('stable'),
        this.ensureStructureBundleLoaded('mill'),
        this.ensureStructureBundleLoaded('bell_tower'),
        this.ensureStructureBundleLoaded('bonfire'),
        this.ensureStructureBundleLoaded('gazebo'),
        this.ensureStructureBundleLoaded('cart'),
        this.ensureStructureBundleLoaded('hay'),
        this.ensureStructureBundleLoaded('cauldron'),
        this.ensureStructureBundleLoaded('bench'),
        this.ensureStructureBundleLoaded('canoe'),
        this.ensureStructureBundleLoaded('canoe_paddle'),
        this.ensureStructureBundleLoaded('tent_open'),
        this.ensureStructureBundleLoaded('sign'),
        this.ensureNaturePackLoaded('birch_trees'),
        this.ensureNaturePackLoaded('maple_trees'),
        this.ensureNaturePackLoaded('pine_trees'),
        this.ensureNaturePackLoaded('palm_trees'),
        this.ensureNaturePackLoaded('dead_trees_a'),
        this.ensureNaturePackLoaded('dead_trees_b'),
        this.ensureNaturePackLoaded('flower_bushes'),
        this.ensureNaturePackLoaded('fern_cluster'),
        this.ensureNaturePackLoaded('undergrowth_patch'),
        this.ensureNaturePackLoaded('palm_sapling'),
        this.ensureNaturePackLoaded('buttress_root_tree'),
        this.ensureNaturePackLoaded('jungle_canopy_tree'),
        this.ensurePropBundleLoaded('training_mannequin'),
      ]);

      // Phase 3: Caves, monuments, river props, Tropical Ruins landmarks & Wildlife GLBs
      await Promise.allSettled([
        this.ensureStructureBundleLoaded('cliff_cave_stone'),
        this.ensureStructureBundleLoaded('log_stack'),
        this.ensureStructureBundleLoaded('stump_round'),
        this.ensureStructureBundleLoaded('statue_obelisk'),
        this.ensureStructureBundleLoaded('statue_column_damaged'),
        this.ensureStructureBundleLoaded('lily_large'),
        this.ensureStructureBundleLoaded('bridge_wood'),
        this.ensureNaturePackLoaded('fallen_log'),
        this.ensureNaturePackLoaded('moss_draped_branch'),
        this.ensureNaturePackLoaded('vine_curtain_ruin'),
        this.ensureNaturePackLoaded('strangler_fig_on_ruin'),
        this.ensureNaturePackLoaded('jungle_floor_tile'),
        this.ensureNaturePackLoaded('wild_clover'),
        this.ensurePropBundleLoaded('war_lance'),
        ...ANIMAL_ASSET_CATALOG.map((animal) => this.ensureAnimalBundleLoaded(animal.kind)),
      ]);

      // Phase 4: Frontier Expansion Landmarks, Fortresses, Ruins & Regional Structures (background non-blocking)
      await Promise.allSettled([
        this.ensureStructureBundleLoaded('castle_keep'),
        this.ensureStructureBundleLoaded('castle_gate'),
        this.ensureStructureBundleLoaded('watch_tower'),
        this.ensureStructureBundleLoaded('windmill_tall'),
        this.ensureStructureBundleLoaded('shipping_port'),
        this.ensureStructureBundleLoaded('wooden_fortress'),
        this.ensureStructureBundleLoaded('wooden_monument'),
        this.ensureStructureBundleLoaded('town_hall'),
        this.ensureStructureBundleLoaded('village_market_plaza'),
        this.ensureStructureBundleLoaded('ancient_temple'),
        this.ensureStructureBundleLoaded('ancient_amphitheater'),
        this.ensureStructureBundleLoaded('ancient_fountain'),
        this.ensureStructureBundleLoaded('ruins_archway'),
        this.ensureStructureBundleLoaded('ruins_statue'),
        this.ensureStructureBundleLoaded('ancient_shrine'),
        this.ensureStructureBundleLoaded('crypt_sanctuary'),
        this.ensureStructureBundleLoaded('graveyard_altar'),
        this.ensureStructureBundleLoaded('gold_ore_vein'),
      ]);
    })();

    return this.preloadPromise;
  }
}

export const glbAssetManager = new GlbAssetManager();
