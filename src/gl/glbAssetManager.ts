import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  ANIMAL_ASSET_CATALOG,
  NATURE_ASSET_CATALOG,
  NatureAssetId,
  PROP_ASSET_CATALOG,
  PropAssetId,
  getAnimalAssetEntry,
  getNatureAssetEntry,
  getPropAssetEntry,
} from '../assets/assetManifests';
import { WildlifeKind } from '../model/blueprintModels';

export type AssetIntegrationStage =
  | 'DISCOVERED'
  | 'PARSED'
  | 'MESH_LOADED'
  | 'MATERIAL_LOADED'
  | 'RENDERED'
  | 'ANIMATED';

export interface GlbBinaryValidationReport {
  valid: boolean;
  magic: string;
  version: number;
  byteLength: number;
  meshCount: number;
  materialCount: number;
  imageCount: number;
  skinCount: number;
  maxJoints: number;
  animationCount: number;
  interpolations: string[];
  warnings: string[];
}

export interface NatureMeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

export interface NatureVariantPrototype {
  assetId: NatureAssetId;
  variantName: string;
  parts: NatureMeshPart[];
  height: number;
}

export interface LoadedGlbBundle {
  url: string;
  gltf: GLTF;
  validation: GlbBinaryValidationReport;
  clipNames: string[];
  textureCount: number;
  vertexCount: number;
}

export interface AssetTelemetrySnapshot {
  loadedGlbCount: number;
  totalCatalogGlbs: number;
  variantPrototypeCount: number;
  textureCount: number;
  activeAnimalSkeletons: number;
  activeAnimControllers: number;
  visibleVegetationInstances: number;
  estimatedCpuGpuMb: number;
}

export function validateGlbBinaryBuffer(buffer: ArrayBuffer, url: string): GlbBinaryValidationReport {
  const warnings: string[] = [];
  if (buffer.byteLength < 20) {
    return {
      valid: false,
      magic: '',
      version: 0,
      byteLength: buffer.byteLength,
      meshCount: 0,
      materialCount: 0,
      imageCount: 0,
      skinCount: 0,
      maxJoints: 0,
      animationCount: 0,
      interpolations: [],
      warnings: [`GLB terlalu kecil (${buffer.byteLength} bytes) untuk ${url}`],
    };
  }

  const view = new DataView(buffer);
  const magic = String.fromCharCode(
    view.getUint8(0),
    view.getUint8(1),
    view.getUint8(2),
    view.getUint8(3)
  );
  const version = view.getUint32(4, true);
  const declaredLen = view.getUint32(8, true);

  if (magic !== 'glTF' || version !== 2) {
    return {
      valid: false,
      magic,
      version,
      byteLength: buffer.byteLength,
      meshCount: 0,
      materialCount: 0,
      imageCount: 0,
      skinCount: 0,
      maxJoints: 0,
      animationCount: 0,
      interpolations: [],
      warnings: [`Header GLB tidak valid (${magic} v${version}) pada ${url}`],
    };
  }

  if (declaredLen > buffer.byteLength) {
    warnings.push(`Panjang header (${declaredLen}) melebihi ukuran buffer (${buffer.byteLength})`);
  }

  const jsonLen = view.getUint32(12, true);
  const jsonChunkType = view.getUint32(16, true);
  if (jsonChunkType !== 0x4e4f534a || 20 + jsonLen > buffer.byteLength) {
    return {
      valid: false,
      magic,
      version,
      byteLength: buffer.byteLength,
      meshCount: 0,
      materialCount: 0,
      imageCount: 0,
      skinCount: 0,
      maxJoints: 0,
      animationCount: 0,
      interpolations: [],
      warnings: [`Chunk JSON GLB tidak valid pada ${url}`],
    };
  }

  const decoder = new TextDecoder('utf-8');
  const jsonText = decoder.decode(new Uint8Array(buffer, 20, jsonLen));
  const gltfJson = JSON.parse(jsonText) as {
    meshes?: unknown[];
    materials?: unknown[];
    images?: unknown[];
    skins?: Array<{ joints?: number[] }>;
    animations?: Array<{ samplers?: Array<{ interpolation?: string }> }>;
  };

  const skins = gltfJson.skins ?? [];
  const maxJoints = skins.reduce((max, s) => Math.max(max, s.joints?.length ?? 0), 0);
  const anims = gltfJson.animations ?? [];
  const interpSet = new Set<string>();
  for (const a of anims) {
    for (const s of a.samplers ?? []) {
      interpSet.add(s.interpolation ?? 'LINEAR');
    }
  }

  if (interpSet.has('CUBICSPLINE')) {
    warnings.push('Menggunakan interpolasi CUBICSPLINE (didukung penuh oleh Three.js KeyframeTrack)');
  }

  return {
    valid: true,
    magic,
    version,
    byteLength: buffer.byteLength,
    meshCount: gltfJson.meshes?.length ?? 0,
    materialCount: gltfJson.materials?.length ?? 0,
    imageCount: gltfJson.images?.length ?? 0,
    skinCount: skins.length,
    maxJoints,
    animationCount: anims.length,
    interpolations: Array.from(interpSet),
    warnings,
  };
}

type GlbMaterialKind = 'FOLIAGE' | 'WEAPON' | 'SOLID';

function normalizeGlbMaterial(mat: THREE.Material, kind: GlbMaterialKind): THREE.Material {
  if (mat instanceof THREE.MeshStandardMaterial) {
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 4;
      mat.map.needsUpdate = true;
    }
    if (mat.emissiveMap) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
    }
    if (mat.transparent || mat.alphaTest > 0 || kind === 'FOLIAGE') {
      // Alpha-tested foliage avoids WebGL sorting artifacts while staying double-sided
      if (mat.map && mat.transparent) {
        mat.alphaTest = Math.max(mat.alphaTest, 0.42);
        mat.transparent = false;
        mat.depthWrite = true;
      }
      mat.side = THREE.DoubleSide;
    } else {
      // Solid opaque meshes (animals, weapons, rocks, trunks) use hardware back-face culling
      mat.side = THREE.FrontSide;
    }
    if (kind === 'WEAPON') {
      mat.roughness = Math.max(0.22, Math.min(0.88, mat.roughness || 0.42));
      mat.metalness = Math.max(0.15, Math.min(0.92, mat.metalness ?? 0.65));
      mat.envMapIntensity = 0.85;
    } else {
      mat.roughness = Math.max(0.45, Math.min(0.95, mat.roughness || 0.78));
      mat.metalness = Math.min(0.28, mat.metalness || 0.04);
      mat.envMapIntensity = 0.58;
    }
    mat.needsUpdate = true;
  }
  return mat;
}

class GlbAssetManagerImpl {
  private readonly loadingManager = new THREE.LoadingManager();
  private readonly gltfLoader: GLTFLoader;
  private readonly bundleCache = new Map<string, Promise<LoadedGlbBundle>>();
  private readonly loadedBundles = new Map<string, LoadedGlbBundle>();
  private readonly natureVariantCache = new Map<string, NatureVariantPrototype>();
  private readonly statusMap = new Map<string, AssetIntegrationStage>();
  private readonly listeners = new Set<() => void>();

  private activeAnimalSkeletons = 0;
  private activeAnimControllers = 0;
  private visibleVegetationInstances = 0;

  constructor() {
    this.gltfLoader = new GLTFLoader(this.loadingManager);
    for (const n of NATURE_ASSET_CATALOG) this.statusMap.set(n.id, 'DISCOVERED');
    for (const a of ANIMAL_ASSET_CATALOG) this.statusMap.set(a.id, 'DISCOVERED');
    for (const p of PROP_ASSET_CATALOG) this.statusMap.set(p.id, 'DISCOVERED');
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  public setStage(id: string, stage: AssetIntegrationStage): void {
    const order: AssetIntegrationStage[] = [
      'DISCOVERED',
      'PARSED',
      'MESH_LOADED',
      'MATERIAL_LOADED',
      'RENDERED',
      'ANIMATED',
    ];
    const prev = this.statusMap.get(id) ?? 'DISCOVERED';
    if (order.indexOf(stage) > order.indexOf(prev)) {
      this.statusMap.set(id, stage);
      this.emit();
    }
  }

  public getStage(id: string): AssetIntegrationStage {
    return this.statusMap.get(id) ?? 'DISCOVERED';
  }

  public updateRuntimeCounters(
    activeSkeletons: number,
    activeControllers: number,
    visibleVegInstances: number
  ): void {
    this.activeAnimalSkeletons = activeSkeletons;
    this.activeAnimControllers = activeControllers;
    this.visibleVegetationInstances = visibleVegInstances;
  }

  public getTelemetry(): AssetTelemetrySnapshot {
    let textures = 0;
    let totalBytes = 0;
    for (const b of this.loadedBundles.values()) {
      textures += b.textureCount;
      totalBytes += b.validation.byteLength;
    }
    return {
      loadedGlbCount: this.loadedBundles.size,
      totalCatalogGlbs:
        NATURE_ASSET_CATALOG.length + ANIMAL_ASSET_CATALOG.length + PROP_ASSET_CATALOG.length,
      variantPrototypeCount: this.natureVariantCache.size,
      textureCount: textures,
      activeAnimalSkeletons: this.activeAnimalSkeletons,
      activeAnimControllers: this.activeAnimControllers,
      visibleVegetationInstances: this.visibleVegetationInstances,
      estimatedCpuGpuMb: Number(((totalBytes * 1.8) / (1024 * 1024)).toFixed(1)),
    };
  }

  public getLoadedBundleSync(url: string): LoadedGlbBundle | null {
    return this.loadedBundles.get(url) ?? null;
  }

  public hasAnimalBundle(kind: WildlifeKind): boolean {
    const entry = getAnimalAssetEntry(kind);
    return entry ? this.loadedBundles.has(entry.file) : false;
  }

  public loadGlb(url: string, catalogId?: string): Promise<LoadedGlbBundle> {
    const cached = this.bundleCache.get(url);
    if (cached) return cached;

    const promise = (async () => {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Gagal memuat GLB ${url}: HTTP ${response.status}`);
      }
      const buffer = await response.arrayBuffer();
      const validation = validateGlbBinaryBuffer(buffer, url);
      if (!validation.valid) {
        throw new Error(validation.warnings.join('; ') || `GLB tidak valid: ${url}`);
      }
      if (catalogId) this.setStage(catalogId, 'PARSED');

      const gltf = await new Promise<GLTF>((resolve, reject) => {
        this.gltfLoader.parse(buffer, '', resolve, reject);
      });

      const seenTextures = new Set<string>();
      const seenMaterials = new Set<THREE.Material>();
      let vertexCount = 0;
      const isFoliagePack =
        url.includes('/nature/') && !url.includes('rocks.glb') && !url.includes('dead_trees');
      const matKind: GlbMaterialKind = url.includes('/weapon/')
        ? 'WEAPON'
        : isFoliagePack
          ? 'FOLIAGE'
          : 'SOLID';

      gltf.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          const pos = mesh.geometry?.attributes?.position;
          if (pos) vertexCount += pos.count;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => {
            if (!m || seenMaterials.has(m)) return;
            seenMaterials.add(m);
            normalizeGlbMaterial(m, matKind);
            if (m instanceof THREE.MeshStandardMaterial) {
              if (m.map) seenTextures.add(m.map.uuid);
              if (m.normalMap) seenTextures.add(m.normalMap.uuid);
              if (m.roughnessMap) seenTextures.add(m.roughnessMap.uuid);
            }
          });
        }
      });

      const clipNames = gltf.animations.map((c) => c.name);
      const bundle: LoadedGlbBundle = {
        url,
        gltf,
        validation,
        clipNames,
        textureCount: seenTextures.size,
        vertexCount,
      };
      this.loadedBundles.set(url, bundle);
      if (catalogId) {
        this.setStage(catalogId, 'MESH_LOADED');
        this.setStage(catalogId, 'MATERIAL_LOADED');
      }
      this.emit();
      return bundle;
    })();

    promise.catch(() => {
      this.bundleCache.delete(url);
    });
    this.bundleCache.set(url, promise);
    return promise;
  }

  public async preloadWorldEssentials(): Promise<void> {
    const tasks: Array<Promise<unknown>> = [
      ...NATURE_ASSET_CATALOG.map((n) => this.loadGlb(n.file, n.id).catch(() => null)),
      ...ANIMAL_ASSET_CATALOG.map((a) => this.loadGlb(a.file, a.id).catch(() => null)),
      ...PROP_ASSET_CATALOG.map((p) => this.loadGlb(p.file, p.id).catch(() => null)),
    ];
    await Promise.all(tasks);
  }

  public getNatureVariantPrototypeSync(
    assetId: NatureAssetId,
    variantIndex = 0
  ): NatureVariantPrototype | null {
    const entry = getNatureAssetEntry(assetId);
    const bundle = this.loadedBundles.get(entry.file);
    if (!bundle) return null;

    const safeIdx = Math.abs(variantIndex) % entry.variants.length;
    const variantName = entry.variants[safeIdx];
    const cacheKey = `${assetId}::${variantName}`;
    const existing = this.natureVariantCache.get(cacheKey);
    if (existing) return existing;

    const targetObj =
      bundle.gltf.scene.getObjectByName(variantName) ??
      bundle.gltf.scene.children[0]?.children[safeIdx] ??
      bundle.gltf.scene;

    const parts: NatureMeshPart[] = [];
    const rootClone = targetObj.clone(true);
    // Strip horizontal atlas layout offset so variant stands centered on origin
    rootClone.position.set(0, 0, 0);
    rootClone.updateMatrixWorld(true);

    const rawBox = new THREE.Box3().setFromObject(rootClone);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    rawBox.getSize(size);
    rawBox.getCenter(center);

    const rawHeight = Math.max(0.001, size.y);
    const uniformScale = entry.targetHeightMeters / rawHeight;

    const normMatrix = new THREE.Matrix4();
    const bakeGroup = new THREE.Group();
    bakeGroup.add(rootClone);
    rootClone.position.set(-center.x * uniformScale, -rawBox.min.y * uniformScale, -center.z * uniformScale);
    rootClone.scale.multiplyScalar(uniformScale);
    // Recompute properly: scale rootClone around origin first, then shift!
    rootClone.scale.copy(targetObj.scale).multiplyScalar(uniformScale);
    rootClone.position.set(0, 0, 0);
    rootClone.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(rootClone);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);
    const shiftX = -scaledCenter.x;
    const shiftY = -scaledBox.min.y;
    const shiftZ = -scaledCenter.z;

    rootClone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        const geo = m.geometry.clone();
        normMatrix.makeTranslation(shiftX, shiftY, shiftZ).multiply(m.matrixWorld);
        geo.applyMatrix4(normMatrix);
        geo.computeBoundingBox();
        geo.computeBoundingSphere();

        const mats = Array.isArray(m.material) ? m.material : [m.material];
        if (Array.isArray(m.material) && geo.groups.length > 0) {
          // Multi-material primitive split for clean InstancedMesh & Group reuse
          for (let i = 0; i < mats.length; i++) {
            const grp = geo.groups[i];
            if (!grp) continue;
            const sub = i === 0 ? geo : geo.clone();
            sub.clearGroups();
            sub.setDrawRange(grp.start, grp.count);
            parts.push({ geometry: sub, material: mats[i] });
          }
          if (parts.length === 0 && mats[0]) {
            parts.push({ geometry: geo, material: mats[0] });
          }
        } else {
          parts.push({ geometry: geo, material: mats[0] });
        }
      }
    });

    const proto: NatureVariantPrototype = {
      assetId,
      variantName,
      parts,
      height: entry.targetHeightMeters,
    };
    this.natureVariantCache.set(cacheKey, proto);
    this.setStage(assetId, 'RENDERED');
    return proto;
  }

  public instantiateNatureVariant(
    assetId: NatureAssetId,
    variantIndex = 0,
    scale = 1
  ): THREE.Group | null {
    const proto = this.getNatureVariantPrototypeSync(assetId, variantIndex);
    if (!proto) return null;
    const grp = new THREE.Group();
    for (const part of proto.parts) {
      const mesh = new THREE.Mesh(part.geometry, part.material);
      grp.add(mesh);
    }
    grp.scale.setScalar(scale);
    return grp;
  }

  public requestNatureVariant(assetId: NatureAssetId, variantIndex = 0): Promise<NatureVariantPrototype | null> {
    const entry = getNatureAssetEntry(assetId);
    return this.loadGlb(entry.file, entry.id)
      .then(() => this.getNatureVariantPrototypeSync(assetId, variantIndex))
      .catch(() => null);
  }

  public instantiateAnimalGlbSync(kind: WildlifeKind): {
    root: THREE.Group;
    modelRoot: THREE.Object3D;
    clips: THREE.AnimationClip[];
    entryId: string;
  } | null {
    const entry = getAnimalAssetEntry(kind);
    if (!entry) return null;
    const bundle = this.loadedBundles.get(entry.file);
    if (!bundle) return null;

    const cloned = SkeletonUtils.clone(bundle.gltf.scene);
    cloned.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const rawH = Math.max(0.05, size.y);
    const scaleFactor = entry.targetHeightMeters / rawH;

    const wrapper = new THREE.Group();
    cloned.scale.multiplyScalar(scaleFactor);
    cloned.position.set(
      -center.x * scaleFactor,
      -box.min.y * scaleFactor,
      -center.z * scaleFactor
    );
    wrapper.add(cloned);

    this.setStage(entry.id, 'RENDERED');
    return {
      root: wrapper,
      modelRoot: cloned,
      clips: bundle.gltf.animations,
      entryId: entry.id,
    };
  }

  public requestAnimalGlb(kind: WildlifeKind): Promise<{
    root: THREE.Group;
    modelRoot: THREE.Object3D;
    clips: THREE.AnimationClip[];
    entryId: string;
  } | null> {
    const entry = getAnimalAssetEntry(kind);
    if (!entry) return Promise.resolve(null);
    return this.loadGlb(entry.file, entry.id)
      .then(() => this.instantiateAnimalGlbSync(kind))
      .catch(() => null);
  }

  public hasPropBundle(id: PropAssetId): boolean {
    const entry = getPropAssetEntry(id);
    return this.loadedBundles.has(entry.file);
  }

  public instantiateWeaponGlbSync(
    id: 'axe_battle' | 'hammer_war',
    targetLengthMeters?: number
  ): THREE.Group | null {
    const entry = getPropAssetEntry(id);
    const bundle = this.loadedBundles.get(entry.file);
    if (!bundle) return null;

    const cloned = bundle.gltf.scene.clone(true);
    cloned.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const rawH = Math.max(0.05, size.y);
    const scaleFactor = (targetLengthMeters ?? entry.targetHeightMeters) / rawH;

    const wrapper = new THREE.Group();
    cloned.scale.multiplyScalar(scaleFactor);
    cloned.position.set(
      -center.x * scaleFactor,
      -box.min.y * scaleFactor,
      -center.z * scaleFactor
    );
    wrapper.add(cloned);
    wrapper.traverse((child) => {
      child.userData.sharedGlbResource = true;
    });
    this.setStage(entry.id, 'RENDERED');
    return wrapper;
  }

  public instantiateMannequinGlbSync(targetHeightMeters = 1.72): {
    root: THREE.Group;
    modelRoot: THREE.Object3D;
    clips: THREE.AnimationClip[];
    entryId: PropAssetId;
  } | null {
    const entry = getPropAssetEntry('training_mannequin');
    const bundle = this.loadedBundles.get(entry.file);
    if (!bundle) return null;

    const cloned = SkeletonUtils.clone(bundle.gltf.scene);
    cloned.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const rawH = Math.max(0.1, size.y);
    const scaleFactor = targetHeightMeters / rawH;

    const wrapper = new THREE.Group();
    cloned.scale.multiplyScalar(scaleFactor);
    cloned.position.set(
      -center.x * scaleFactor,
      -box.min.y * scaleFactor,
      -center.z * scaleFactor
    );
    wrapper.add(cloned);
    wrapper.traverse((child) => {
      child.userData.sharedGlbResource = true;
    });
    this.setStage(entry.id, 'RENDERED');
    return {
      root: wrapper,
      modelRoot: cloned,
      clips: bundle.gltf.animations,
      entryId: 'training_mannequin',
    };
  }
}

export const glbAssetManager = new GlbAssetManagerImpl();
