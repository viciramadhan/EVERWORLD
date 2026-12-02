import * as THREE from 'three';
import { StructureAssetId, selectTreeAssetForBiome } from '../assets/assetManifests';
import { hashString } from '../engine/prng';
import { TerrainEngine } from '../engine/terrainEngine';
import { WildlifeEntity, WildlifeKind } from '../model/blueprintModels';
import {
  BUILDING_TYPE_META,
  Building,
  BuildingType,
  ConstructionProject,
  ResourceNode,
  ResourceNodeType,
  RoadSegment,
} from '../model/worldModels';
import { PlantLifecycleStage } from '../model/lifeModels';
import { StructureInstantiateOptions, glbAssetManager } from './glbAssetManager';
import { buildOrganicProceduralTreeGroup, resolveOrganicTreeStyle } from './organicTreeBuilder';
import {
  buildNaturalStoneArchGroup,
  buildOrganicRockClusterGroup,
  buildWaterfallCliffGroup,
  createTexturedStoneMaterial,
  getBiomeRockColorHex,
  getSculptedRockGeometry,
} from './environmentDetailBuilder';

// Shared geometries for pooled builders
const GEO_BOX = new THREE.BoxGeometry(1, 1, 1);
const GEO_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
const GEO_OCT = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
const GEO_CONE = new THREE.ConeGeometry(0.5, 1, 8);
const GEO_SPHERE = new THREE.SphereGeometry(0.5, 10, 8);
const GEO_ORE_CHUNK = new THREE.DodecahedronGeometry(0.5, 0);

function createGableRoofGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const hw = 0.54;
  const hd = 0.56;
  const h = 1.0;
  // Triangles for front/back gables + left/right roof slopes
  const positions = new Float32Array([
    // Left slope
    -hw, 0, -hd,  -hw, 0, hd,  0, h, hd,
    -hw, 0, -hd,  0, h, hd,    0, h, -hd,
    // Right slope
    hw, 0, hd,   hw, 0, -hd,  0, h, -hd,
    hw, 0, hd,   0, h, -hd,   0, h, hd,
    // Front gable
    -hw, 0, hd,  hw, 0, hd,   0, h, hd,
    // Back gable
    hw, 0, -hd,  -hw, 0, -hd, 0, h, -hd,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

const GEO_ROOF = createGableRoofGeometry();

function stdMat(
  color: number,
  roughness = 0.78,
  metalness = 0.05,
  emissive = 0x000000,
  emissiveIntensity = 0
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
  });
}

const SHARED_ACCENT_MATS = new Map<string, THREE.MeshStandardMaterial>();
function sharedAccentMat(color: number, roughness = 0.62): THREE.MeshStandardMaterial {
  const key = `${color}_${roughness}`;
  let mat = SHARED_ACCENT_MATS.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04 });
    SHARED_ACCENT_MATS.set(key, mat);
  }
  return mat;
}

function applyTintedCloneMaterial(root: THREE.Object3D, tintColorHex: number, lerpFactor: number): void {
  const tint = new THREE.Color(tintColorHex);
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => {
        const cloned = m.clone();
        if ('color' in cloned && (cloned as THREE.MeshStandardMaterial).color) {
          (cloned as THREE.MeshStandardMaterial).color.lerp(tint, lerpFactor);
        }
        return cloned;
      });
    } else {
      const cloned = mesh.material.clone();
      if ('color' in cloned && (cloned as THREE.MeshStandardMaterial).color) {
        (cloned as THREE.MeshStandardMaterial).color.lerp(tint, lerpFactor);
      }
      mesh.material = cloned;
    }
    mesh.userData.sharedGlbResource = true;
    mesh.userData.ownedDisposableMaterial = true;
  });
}

function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  if (rx || ry || rz) {
    m.rotation.set((rx * Math.PI) / 180, (ry * Math.PI) / 180, (rz * Math.PI) / 180);
  }
  parent.add(m);
  return m;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerpRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function enableShadowHierarchy(root: THREE.Object3D, cast: boolean, receive: boolean): void {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material;
    const isBasic =
      mat instanceof THREE.MeshBasicMaterial ||
      (Array.isArray(mat) && mat.some((m) => m instanceof THREE.MeshBasicMaterial));
    if (isBasic) {
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      return;
    }
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
  });
}

let cachedTerrainDetailTextures: {
  albedoMap: THREE.DataTexture;
  bumpMap: THREE.DataTexture;
} | null = null;

export function getTerrainDetailTextures(): {
  albedoMap: THREE.DataTexture;
  bumpMap: THREE.DataTexture;
} {
  if (cachedTerrainDetailTextures) return cachedTerrainDetailTextures;
  const size = 128;
  const albedoData = new Uint8Array(size * size * 4);
  const bumpData = new Uint8Array(size * size * 4);
  const tau = Math.PI * 2;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Seamless periodic multi-octave organic grain (tiling-safe across chunk seams)
      const n1 = Math.sin(u * tau * 3 + Math.cos(v * tau * 3) * 0.7);
      const n2 = Math.cos(v * tau * 7 - u * tau * 5) * 0.55;
      const n3 = Math.sin((u + v) * tau * 13 + 1.1) * 0.3;
      const hVal = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const micro = (hVal - Math.floor(hVal) - 0.5) * 0.32;
      const combined = Math.max(-1, Math.min(1, n1 * 0.45 + n2 * 0.35 + n3 * 0.25 + micro));

      // Keep albedo near white (226..255) so multiplying with vertexColors adds crisp grain without darkening
      const lum = Math.round(241 + combined * 13);
      const warmShift = Math.round(combined * 3);
      const idx = (y * size + x) * 4;
      albedoData[idx] = Math.max(216, Math.min(255, lum + warmShift));
      albedoData[idx + 1] = Math.max(216, Math.min(255, lum + 1));
      albedoData[idx + 2] = Math.max(214, Math.min(255, lum - warmShift));
      albedoData[idx + 3] = 255;

      const bump = Math.round(128 + combined * 96);
      bumpData[idx] = bump;
      bumpData[idx + 1] = bump;
      bumpData[idx + 2] = bump;
      bumpData[idx + 3] = 255;
    }
  }

  const albedoMap = new THREE.DataTexture(albedoData, size, size, THREE.RGBAFormat);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.magFilter = THREE.LinearFilter;
  albedoMap.minFilter = THREE.LinearMipmapLinearFilter;
  albedoMap.generateMipmaps = true;
  albedoMap.needsUpdate = true;

  const bumpMap = new THREE.DataTexture(bumpData, size, size, THREE.RGBAFormat);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.magFilter = THREE.LinearFilter;
  bumpMap.minFilter = THREE.LinearMipmapLinearFilter;
  bumpMap.generateMipmaps = true;
  bumpMap.needsUpdate = true;

  cachedTerrainDetailTextures = { albedoMap, bumpMap };
  return cachedTerrainDetailTextures;
}

let cachedWaterNormalTexture: THREE.DataTexture | null = null;

export function getWaterNormalTexture(): THREE.DataTexture {
  if (cachedWaterNormalTexture) return cachedWaterNormalTexture;
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const tau = Math.PI * 2;

  const sampleWave = (u: number, v: number): number => {
    const a = Math.sin(u * tau * 3 + v * tau * 2) * 0.45;
    const b = Math.cos(u * tau * 5 - v * tau * 4) * 0.3;
    const c = Math.sin(u * tau * 8 + v * tau * 7 + 0.8) * 0.16;
    const d = Math.cos((u - v) * tau * 11) * 0.09;
    return a + b + c + d;
  };

  const eps = 1 / size;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const dhdu = (sampleWave(u + eps, v) - sampleWave(u - eps, v)) * 1.35;
      const dhdv = (sampleWave(u, v + eps) - sampleWave(u, v - eps)) * 1.35;
      let nx = -dhdu;
      let ny = -dhdv;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  cachedWaterNormalTexture = tex;
  return tex;
}

export function buildTerrainGeometry(
  centerX: number,
  centerZ: number,
  roads: RoadSegment[],
  radiusMeters: number,
  step: number
): THREE.BufferGeometry {
  const snapX = Math.floor(centerX / 8) * 8;
  const snapZ = Math.floor(centerZ / 8) * 8;
  const cols = Math.max(8, Math.floor((radiusMeters * 2) / step));
  const vertsPerCell = 6;
  const totalVerts = cols * cols * vertsPerCell;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  const gridCount = cols + 1;
  const heights = new Float32Array(gridCount * gridCount);
  const startX = snapX - radiusMeters;
  const startZ = snapZ - radiusMeters;

  for (let rz = 0; rz < gridCount; rz++) {
    const wz = startZ + rz * step;
    for (let cx = 0; cx < gridCount; cx++) {
      const wx = startX + cx * step;
      heights[rz * gridCount + cx] = TerrainEngine.getRoadConformedHeight(wx, wz, roads);
    }
  }

  let ptr = 0;
  const d = 0.8;

  const emitVertex = (wx: number, wz: number, preH?: number) => {
    const h = preH !== undefined ? preH : TerrainEngine.getRoadConformedHeight(wx, wz, roads);
    const hL = TerrainEngine.getRoadConformedHeight(wx - d, wz, roads);
    const hR = TerrainEngine.getRoadConformedHeight(wx + d, wz, roads);
    const hD = TerrainEngine.getRoadConformedHeight(wx, wz - d, roads);
    const hU = TerrainEngine.getRoadConformedHeight(wx, wz + d, roads);
    const nx = hL - hR;
    const ny = 2 * d;
    const nz = hD - hU;
    const len = Math.max(0.001, Math.hypot(nx, ny, nz));
    const nyn = ny / len;

    // Multi-frequency organic hue variation for natural grass/soil patches & sunlit clearings
    const broadPatch = Math.sin(wx * 0.065 + wz * 0.052) * 0.036;
    const microClearing = Math.cos(wx * 0.095 - wz * 0.088 + 0.7) * 0.024;
    const tintNoise =
      Math.sin(wx * 0.17 + wz * 0.13) * 0.038 +
      Math.cos(wx * 0.43 - wz * 0.37) * 0.02 +
      Math.sin(wx * 0.85 + wz * 0.72) * 0.01;
    const roadProx = TerrainEngine.getRoadProximity(wx, wz, roads);

    // 1. Base valley meadow blended smoothly into lush forest floor & warm loamy clearings
    let rgb: [number, number, number] = [
      0.29 + tintNoise + broadPatch * 0.65 + microClearing * 0.4,
      0.55 + tintNoise * 1.02 + broadPatch + microClearing * 0.35,
      0.23 + broadPatch * 0.25,
    ];

    const distVillage = Math.hypot(
      wx - TerrainEngine.VILLAGE_CENTER_X,
      wz - TerrainEngine.VILLAGE_CENTER_Z
    );
    const forestMask =
      smoothstep01(-0.08, 0.28, Math.sin(wx * 0.08 + wz * 0.06)) *
      smoothstep01(22, 31, distVillage);
    if (forestMask > 0.001) {
      // Deep mossy woodland humus mixed with dappled leaf-litter warmth
      const leafLitter = smoothstep01(0.18, 0.72, Math.sin(wx * 0.21 - wz * 0.19) * 0.5 + 0.5);
      const forestRgb: [number, number, number] = [
        0.18 + leafLitter * 0.07 + tintNoise * 0.7,
        0.41 - leafLitter * 0.03 + tintNoise * 0.85,
        0.19 - leafLitter * 0.02 + tintNoise * 0.3,
      ];
      rgb = lerpRgb(rgb, forestRgb, forestMask);
    }

    // 2. Smooth highland -> mountain rock -> alpine snow transitions
    const highlandBlend = smoothstep01(1.85, 3.35, h);
    if (highlandBlend > 0.001) {
      rgb = lerpRgb(
        rgb,
        [0.29 + tintNoise * 0.75, 0.45 + tintNoise * 0.7, 0.24 + tintNoise * 0.4],
        highlandBlend
      );
    }

    const rockElevBlend = smoothstep01(3.75, 5.35, h);
    if (rockElevBlend > 0.001) {
      // Subtle warm lichen & granite tone variation across alpine elevation
      const lichen = smoothstep01(0.35, 0.85, Math.cos(wx * 0.24 + wz * 0.28) * 0.5 + 0.5) * 0.04;
      rgb = lerpRgb(
        rgb,
        [0.44 + tintNoise * 0.75 + lichen * 0.4, 0.45 + tintNoise * 0.7 + lichen, 0.47 + tintNoise * 0.6],
        rockElevBlend
      );
    }

    const snowBlend = smoothstep01(6.35, 7.9, h);
    if (snowBlend > 0.001) {
      rgb = lerpRgb(rgb, [0.87 + tintNoise * 0.2, 0.9 + tintNoise * 0.2, 0.94], snowBlend);
    }

    // 3. Smooth steep-slope cliff strata exposure with subtle mineral banding
    const slopeRock =
      smoothstep01(0.86, 0.71, nyn) *
      smoothstep01(TerrainEngine.WATER_LEVEL + 0.15, TerrainEngine.WATER_LEVEL + 0.9, h);
    if (slopeRock > 0.001) {
      const strataBand = Math.sin(h * 3.8 + wx * 0.12) * 0.035;
      rgb = lerpRgb(
        rgb,
        [0.41 + tintNoise * 0.8 + strataBand, 0.42 + tintNoise * 0.75 + strataBand, 0.43 + tintNoise * 0.6 + strataBand * 0.8],
        slopeRock * 0.92
      );
    }

    // 4. Multi-stage natural shoreline: lush bank loam -> warm sand/pebbles -> damp shore -> shallow bed -> deep silt
    const bankLoamMask =
      (1 - smoothstep01(TerrainEngine.WATER_LEVEL + 0.85, TerrainEngine.WATER_LEVEL + 1.55, h)) *
      smoothstep01(TerrainEngine.WATER_LEVEL + 0.35, TerrainEngine.WATER_LEVEL + 0.95, h);
    if (bankLoamMask > 0.001) {
      rgb = lerpRgb(rgb, [0.43 + tintNoise * 0.5, 0.44 + tintNoise * 0.45, 0.31], bankLoamMask * 0.46);
    }

    const beachMask =
      1 - smoothstep01(TerrainEngine.WATER_LEVEL + 0.32, TerrainEngine.WATER_LEVEL + 1.15, h);
    if (beachMask > 0.001) {
      const pebbleVar = Math.sin(wx * 0.7 + wz * 0.65) * 0.03;
      const sandRgb: [number, number, number] = [
        0.79 + tintNoise * 0.85 + pebbleVar,
        0.71 + tintNoise * 0.75 + pebbleVar * 0.8,
        0.53 + tintNoise * 0.45 + pebbleVar * 0.4,
      ];
      rgb = lerpRgb(rgb, sandRgb, beachMask);
    }

    // Damp darkened shoreline strip right where waves lap against sand/pebbles
    const wetShoreMask =
      1 - smoothstep01(TerrainEngine.WATER_LEVEL - 0.14, TerrainEngine.WATER_LEVEL + 0.34, h);
    if (wetShoreMask > 0.001) {
      rgb = lerpRgb(rgb, [0.42 + tintNoise * 0.35, 0.41 + tintNoise * 0.35, 0.33], wetShoreMask * 0.76);
    }

    // Submerged sandy shallows transitioning into deep dark riverbed silt
    const riverbedMask =
      1 - smoothstep01(TerrainEngine.WATER_LEVEL - 0.95, TerrainEngine.WATER_LEVEL - 0.06, h);
    if (riverbedMask > 0.001) {
      rgb = lerpRgb(rgb, [0.16, 0.27, 0.28], riverbedMask);
    }

    // 5. Smooth packed-earth road shoulders & sunlit cobble verges
    if (roadProx < 1.38 && h >= TerrainEngine.WATER_LEVEL + 0.08) {
      const roadBlend = smoothstep01(1.38, 0.48, roadProx);
      const rRoad = 0.56 + tintNoise * 0.65;
      const gRoad = 0.49 + tintNoise * 0.55;
      const bRoad = 0.38 + tintNoise * 0.4;
      rgb = lerpRgb(rgb, [rRoad, gRoad, bRoad], roadBlend);
    }

    const i2 = ptr * 2;
    uvs[i2] = wx * 0.24;
    uvs[i2 + 1] = wz * 0.24;

    const i3 = ptr * 3;
    positions[i3] = wx;
    positions[i3 + 1] = h;
    positions[i3 + 2] = wz;
    normals[i3] = nx / len;
    normals[i3 + 1] = nyn;
    normals[i3 + 2] = nz / len;
    colors[i3] = Math.max(0, Math.min(1, rgb[0]));
    colors[i3 + 1] = Math.max(0, Math.min(1, rgb[1]));
    colors[i3 + 2] = Math.max(0, Math.min(1, rgb[2]));
    ptr++;
  };

  for (let rz = 0; rz < cols; rz++) {
    const z0 = startZ + rz * step;
    const z1 = z0 + step;
    for (let cx = 0; cx < cols; cx++) {
      const x0 = startX + cx * step;
      const x1 = x0 + step;
      const h00 = heights[rz * gridCount + cx];
      const h01 = heights[(rz + 1) * gridCount + cx];
      const h11 = heights[(rz + 1) * gridCount + cx + 1];
      const h10 = heights[rz * gridCount + cx + 1];

      emitVertex(x0, z0, h00);
      emitVertex(x0, z1, h01);
      emitVertex(x1, z1, h11);
      emitVertex(x0, z0, h00);
      emitVertex(x1, z1, h11);
      emitVertex(x1, z0, h10);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeBoundingSphere();
  return geo;
}

export function buildRoadOrBridgeGroup(
  road: RoadSegment,
  isNight: boolean,
  crystalLanterns: boolean,
  allRoads: RoadSegment[] = [road]
): THREE.Group {
  const g = new THREE.Group();
  const dx = road.x2 - road.x1;
  const dz = road.z2 - road.z1;
  const len = Math.hypot(dx, dz);
  if (len <= 0.2) return g;

  if (road.isBridge) {
    const samples = TerrainEngine.getRoadSplineSamples(road, 0.75);
    const cols = 3;
    const widthFracs = [-0.5, 0, 0.5];
    const vertCount = samples.length * cols;
    const pos = new Float32Array(vertCount * 3);
    const norm = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const rx = s.tz;
      const rz = -s.tx;
      const yDeck = TerrainEngine.getBridgeDeckHeight(s.x, s.z, road, s.t);
      const yPrev = TerrainEngine.getBridgeDeckHeight(
        s.x - s.tx * 0.5,
        s.z - s.tz * 0.5,
        road,
        Math.max(0, s.t - 0.03)
      );
      const yNext = TerrainEngine.getBridgeDeckHeight(
        s.x + s.tx * 0.5,
        s.z + s.tz * 0.5,
        road,
        Math.min(1, s.t + 0.03)
      );
      const slopeTan = yNext - yPrev;
      const nx = -s.tx * slopeTan;
      const ny = 1.0;
      const nz = -s.tz * slopeTan;
      const nLen = Math.hypot(nx, ny, nz);

      for (let c = 0; c < cols; c++) {
        const wOff = widthFracs[c] * road.width;
        const idx = (i * cols + c) * 3;
        pos[idx] = s.x + rx * wOff;
        pos[idx + 1] = yDeck + (c === 1 ? 0.17 : 0.14);
        pos[idx + 2] = s.z + rz * wOff;
        norm[idx] = nx / nLen;
        norm[idx + 1] = ny / nLen;
        norm[idx + 2] = nz / nLen;
        const plankShade = (i % 2 === 0 ? 0.03 : -0.02) + (c === 1 ? 0.03 : -0.04);
        colors[idx] = 0.54 + plankShade;
        colors[idx + 1] = 0.46 + plankShade;
        colors[idx + 2] = 0.37 + plankShade;
      }
    }

    const indices: number[] = [];
    for (let i = 0; i < samples.length - 1; i++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = i * cols + c;
        const b = (i + 1) * cols + c;
        const d = (i + 1) * cols + (c + 1);
        const e = i * cols + (c + 1);
        indices.push(a, b, d, a, d, e);
      }
    }

    const deckGeo = new THREE.BufferGeometry();
    deckGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    deckGeo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    deckGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    deckGeo.setIndex(indices);
    deckGeo.computeBoundingSphere();

    const deckMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.85,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: THREE.DoubleSide,
    });
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.receiveShadow = true;
    deckMesh.userData.ownedDisposable = true;
    g.add(deckMesh);

    const stoneMat = createTexturedStoneMaterial(0x7c7e82, 0.88, 0.04, 0.16);
    const darkStoneMat = createTexturedStoneMaterial(0x5d6066, 0.91, 0.04, 0.18);
    const woodMat = stdMat(0x5b3f28, 0.84, 0.04);
    const emOn = isNight || crystalLanterns;
    const orbMat = stdMat(
      crystalLanterns ? 0x73e0ff : 0xffe06b,
      0.25,
      0.1,
      crystalLanterns ? 0x33b8ff : 0xffaa2e,
      emOn ? 1.15 : 0.2
    );

    // Textured low stone bridge kerbs + timber handrail + spaced stone balustrade pilasters
    for (let i = 0; i < samples.length - 1; i += 2) {
      const a = samples[i];
      const b = samples[Math.min(samples.length - 1, i + 2)];
      const segDx = b.x - a.x;
      const segDz = b.z - a.z;
      const segLen = Math.hypot(segDx, segDz);
      const yA = TerrainEngine.getBridgeDeckHeight(a.x, a.z, road, a.t);
      const yB = TerrainEngine.getBridgeDeckHeight(b.x, b.z, road, b.t);
      const midX = (a.x + b.x) * 0.5;
      const midZ = (a.z + b.z) * 0.5;
      const midY = (yA + yB) * 0.5;
      const yawDeg = (Math.atan2(segDx, segDz) * 180) / Math.PI;
      const rx = a.tz;
      const rz = -a.tx;
      for (const side of [-1, 1]) {
        const edgeX = midX + rx * side * road.width * 0.49;
        const edgeZ = midZ + rz * side * road.width * 0.49;
        // Low dressed-stone kerb base (leaves bridge open & proportional to 1.82m hero)
        const kerb = addPart(
          g,
          GEO_BOX,
          stoneMat,
          edgeX,
          midY + 0.24,
          edgeZ,
          0.26,
          0.32,
          segLen * 1.03,
          0,
          yawDeg,
          0
        );
        kerb.castShadow = true;
        kerb.receiveShadow = true;

        // Warm weathered oak top handrail spanning between stone pilasters
        const rail = addPart(
          g,
          GEO_BOX,
          woodMat,
          edgeX,
          midY + 0.78,
          edgeZ,
          0.16,
          0.12,
          segLen * 1.03,
          0,
          yawDeg,
          0
        );
        rail.castShadow = true;
        rail.receiveShadow = true;

        // Spaced carved stone balustrade posts at segment joints
        if (i % 4 === 0) {
          const postX = a.x + rx * side * road.width * 0.49;
          const postZ = a.z + rz * side * road.width * 0.49;
          const pilaster = addPart(
            g,
            GEO_BOX,
            darkStoneMat,
            postX,
            yA + 0.48,
            postZ,
            0.34,
            0.84,
            0.34,
            0,
            yawDeg,
            0
          );
          pilaster.castShadow = true;
          pilaster.receiveShadow = true;
          // Coping stone cap on pilaster
          const cap = addPart(
            g,
            GEO_BOX,
            stoneMat,
            postX,
            yA + 0.92,
            postZ,
            0.4,
            0.1,
            0.4,
            0,
            yawDeg,
            0
          );
          cap.receiveShadow = true;
        }
      }
    }

    // Riverbed-grounded stone masonry piers (dynamically reach actual terrain depth so piers never float!)
    for (const u of [0.22, 0.5, 0.78]) {
      const idx = Math.min(samples.length - 1, Math.floor(u * (samples.length - 1)));
      const s = samples[idx];
      const deckY = TerrainEngine.getBridgeDeckHeight(s.x, s.z, road, s.t);
      const bedY = TerrainEngine.getHeight(s.x, s.z) - 0.65;
      const pierH = Math.max(1.8, deckY + 0.1 - bedY);
      const pierCenterY = bedY + pierH * 0.5;
      const rx = s.tz;
      const rz = -s.tx;
      const yawDeg = (Math.atan2(s.tx, s.tz) * 180) / Math.PI;
      for (const side of [-0.34, 0.34]) {
        const px = s.x + rx * side * road.width;
        const pz = s.z + rz * side * road.width;
        const pier = addPart(g, GEO_OCT, darkStoneMat, px, pierCenterY, pz, 0.62, pierH, 0.68, 0, yawDeg, 0);
        pier.castShadow = true;
        pier.receiveShadow = true;
      }
      // Crossbeam stone arch brace directly beneath deck
      const beam = addPart(g, GEO_BOX, stoneMat, s.x, deckY - 0.14, s.z, road.width * 0.96, 0.34, 0.58, 0, yawDeg, 0);
      beam.castShadow = true;
      beam.receiveShadow = true;
    }

    // Grounded stone bank abutments at both ends so bridge approaches merge smoothly with riverbanks
    for (const u of [0.02, 0.98]) {
      const idx = Math.min(samples.length - 1, Math.floor(u * (samples.length - 1)));
      const s = samples[idx];
      const deckY = TerrainEngine.getBridgeDeckHeight(s.x, s.z, road, s.t);
      const bankY = TerrainEngine.getHeight(s.x, s.z) - 0.55;
      const abutH = Math.max(0.85, deckY + 0.08 - bankY);
      const yawDeg = (Math.atan2(s.tx, s.tz) * 180) / Math.PI;
      const abut = addPart(
        g,
        GEO_BOX,
        darkStoneMat,
        s.x,
        bankY + abutH * 0.5,
        s.z,
        road.width * 1.1,
        abutH,
        0.95,
        0,
        yawDeg,
        0
      );
      abut.castShadow = true;
      abut.receiveShadow = true;
    }

    for (const u of [0.12, 0.88]) {
      const idx = Math.min(samples.length - 1, Math.floor(u * (samples.length - 1)));
      const s = samples[idx];
      const deckY = TerrainEngine.getBridgeDeckHeight(s.x, s.z, road, s.t);
      const rx = s.tz;
      const rz = -s.tx;
      const lx = s.x + rx * road.width * 0.49;
      const lz = s.z + rz * road.width * 0.49;
      const post = addPart(g, GEO_CYL, woodMat, lx, deckY + 1.02, lz, 0.16, 1.3, 0.16);
      post.castShadow = true;
      // Lantern hood cap
      addPart(g, GEO_OCT, darkStoneMat, lx, deckY + 1.82, lz, 0.34, 0.14, 0.34);
      addPart(g, GEO_SPHERE, orbMat, lx, deckY + 1.62, lz, 0.3, 0.3, 0.3);
    }
    return g;
  }

  // Terrain-conforming subdivided Catmull-Rom road mesh (~0.65m longitudinal step, 5 cross columns)
  const samples = TerrainEngine.getRoadSplineSamples(road, 0.65);
  const crossFracs = [-0.62, -0.38, 0, 0.38, 0.62];
  const crossLift = [-0.025, 0.042, 0.058, 0.042, -0.025];
  const cols = crossFracs.length;
  const rows = samples.length;
  const vertCount = rows * cols;

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  const nStep = 0.55;
  for (let i = 0; i < rows; i++) {
    const s = samples[i];
    // Right perpendicular matching CCW +Y triangle winding with forward tangent (s.tx, s.tz)
    const rx = s.tz;
    const rz = -s.tx;
    // Slightly tuck very first/last end-row inner heights into ground to avoid terminal seam lip
    const endTaper = i === 0 || i === rows - 1 ? 0.02 : 0;

    for (let c = 0; c < cols; c++) {
      const lateral = crossFracs[c] * road.width;
      const wx = s.x + rx * lateral;
      const wz = s.z + rz * lateral;

      const groundH = TerrainEngine.getRoadConformedHeight(wx, wz, allRoads);
      const lift = crossLift[c] - (crossLift[c] > 0 ? endTaper : 0);
      const wy = groundH + lift;

      // Finite-difference slope-aligned terrain normal
      const hL = TerrainEngine.getRoadConformedHeight(wx - nStep, wz, allRoads);
      const hR = TerrainEngine.getRoadConformedHeight(wx + nStep, wz, allRoads);
      const hD = TerrainEngine.getRoadConformedHeight(wx, wz - nStep, allRoads);
      const hU = TerrainEngine.getRoadConformedHeight(wx, wz + nStep, allRoads);
      const nx = hL - hR;
      const ny = 2 * nStep;
      const nz = hD - hU;
      const nLen = Math.max(0.001, Math.hypot(nx, ny, nz));

      const vIdx = (i * cols + c) * 3;
      positions[vIdx] = wx;
      positions[vIdx + 1] = wy;
      positions[vIdx + 2] = wz;
      normals[vIdx] = nx / nLen;
      normals[vIdx + 1] = ny / nLen;
      normals[vIdx + 2] = nz / nLen;

      const isUrbanAvenue = road.id.startsWith('urban_rd_') || road.width >= 2.8;
      const cobbleNoise =
        Math.sin(wx * 1.35 + wz * 1.15) * 0.032 + Math.cos(wx * 0.45 - wz * 0.55) * 0.02;
      if (isUrbanAvenue) {
        if (c === 2) {
          // Dressed cobblestone boulevard carriageway
          colors[vIdx] = 0.5 + cobbleNoise * 1.1;
          colors[vIdx + 1] = 0.51 + cobbleNoise * 1.1;
          colors[vIdx + 2] = 0.54 + cobbleNoise * 1.1;
        } else if (c === 1 || c === 3) {
          // Raised warm flagstone sidewalk & stone curb strip
          positions[vIdx + 1] += 0.055;
          colors[vIdx] = 0.72 + cobbleNoise * 0.75;
          colors[vIdx + 1] = 0.69 + cobbleNoise * 0.75;
          colors[vIdx + 2] = 0.62 + cobbleNoise * 0.7;
        } else {
          // Tapered stone curb gutter into urban turf
          colors[vIdx] = 0.46 + cobbleNoise * 0.65;
          colors[vIdx + 1] = 0.45 + cobbleNoise * 0.65;
          colors[vIdx + 2] = 0.42 + cobbleNoise * 0.6;
        }
      } else if (c === 2) {
        // Center packed gravel/sandstone crown
        colors[vIdx] = 0.62 + cobbleNoise;
        colors[vIdx + 1] = 0.56 + cobbleNoise;
        colors[vIdx + 2] = 0.45 + cobbleNoise * 0.8;
      } else if (c === 1 || c === 3) {
        // Walkways / wagon tracks
        colors[vIdx] = 0.55 + cobbleNoise;
        colors[vIdx + 1] = 0.48 + cobbleNoise;
        colors[vIdx + 2] = 0.38 + cobbleNoise * 0.8;
      } else {
        // Tapered earth shoulder blending smoothly into surrounding terrain
        colors[vIdx] = 0.43 + cobbleNoise * 0.7;
        colors[vIdx + 1] = 0.39 + cobbleNoise * 0.7;
        colors[vIdx + 2] = 0.3 + cobbleNoise * 0.5;
      }
    }
  }

  for (let i = 0; i < rows - 1; i++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = i * cols + c;
      const b = (i + 1) * cols + c;
      const d = (i + 1) * cols + (c + 1);
      const e = i * cols + (c + 1);
      indices.push(a, b, d, a, d, e);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  roadGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  roadGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  roadGeo.setIndex(indices);
  roadGeo.computeBoundingSphere();

  const roadMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.93,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: THREE.FrontSide,
  });

  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  roadMesh.castShadow = false;
  roadMesh.userData.ownedDisposable = true;
  g.add(roadMesh);
  return g;
}

function placeStructureProp(
  parent: THREE.Object3D,
  id: StructureAssetId,
  x: number,
  y: number,
  z: number,
  yawRad = 0,
  opts?: StructureInstantiateOptions
): THREE.Group | null {
  const inst = glbAssetManager.instantiateStructureGlbSync(id, opts);
  if (!inst) return null;
  inst.position.set(x, y, z);
  inst.rotation.y = yawRad;
  parent.add(inst);
  return inst;
}

export function buildBuildingGroup(
  bld: Building,
  isNight: boolean,
  crystalLanterns: boolean,
  enableShadows: boolean
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(bld.x, bld.y, bld.z);
  g.rotation.y = (bld.rotationDeg * Math.PI) / 180;
  g.userData.buildingId = bld.id;

  const meta = BUILDING_TYPE_META[bld.type];
  const w = meta.width;
  const d = meta.depth;
  const seed = Math.abs(hashString(bld.id));
  const levelScale = 1 + Math.min(2, Math.max(0, bld.level - 1)) * 0.08;
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x0b120c,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  switch (bld.type) {
    case BuildingType.FARM: {
      addPart(g, GEO_BOX, stdMat(0x5c4026, 0.94), 0, 0.08, 0, w, 0.16, d);
      const hasWheatB = glbAssetManager.hasStructureBundle('crops_wheat_b');
      const hasWheatA = glbAssetManager.hasStructureBundle('crops_wheat_a');
      if (hasWheatB || hasWheatA) {
        const wheatId: StructureAssetId = hasWheatB ? 'crops_wheat_b' : 'crops_wheat_a';
        const altWheatId: StructureAssetId = hasWheatA ? 'crops_wheat_a' : 'crops_wheat_b';
        for (let rz = -2; rz <= 2; rz++) {
          const zPos = rz * (d * 0.17);
          for (let cx = -2; cx <= 2; cx++) {
            const xPos = cx * (w * 0.17);
            const usePumpkin = rz === 2 && cx >= 1 && glbAssetManager.hasStructureBundle('crop_pumpkin');
            if (usePumpkin) {
              placeStructureProp(g, 'crop_pumpkin', xPos, 0.14, zPos, ((cx + rz) * 0.9) % Math.PI, {
                fitMode: 'HEIGHT',
                targetHeight: 0.56,
              });
            } else {
              const id = (Math.abs(cx + rz + seed) % 3 === 0) ? altWheatId : wheatId;
              placeStructureProp(g, id, xPos, 0.14, zPos, ((cx * 17 + rz * 31) % 6) * 0.45, {
                fitMode: 'HEIGHT',
                targetHeight: id === 'crops_wheat_b' ? 0.96 : 0.74,
              });
            }
          }
        }
        // Wooden rural fence perimeter + hay bale
        const fenceReady = glbAssetManager.hasStructureBundle('fence');
        if (fenceReady) {
          for (const fx of [-w * 0.48, w * 0.48]) {
            placeStructureProp(g, 'fence', fx, 0.04, -d * 0.24, Math.PI * 0.5, {
              fitMode: 'FOOTPRINT',
              targetWidth: d * 0.46,
            });
            placeStructureProp(g, 'fence', fx, 0.04, d * 0.24, Math.PI * 0.5, {
              fitMode: 'FOOTPRINT',
              targetWidth: d * 0.46,
            });
          }
          placeStructureProp(g, 'fence', -w * 0.24, 0.04, -d * 0.48, 0, {
            fitMode: 'FOOTPRINT',
            targetWidth: w * 0.46,
          });
          placeStructureProp(g, 'fence', w * 0.24, 0.04, -d * 0.48, 0, {
            fitMode: 'FOOTPRINT',
            targetWidth: w * 0.46,
          });
        }
        placeStructureProp(g, 'hay', -w * 0.36, 0.14, d * 0.38, 0.4, {
          fitMode: 'FOOTPRINT',
          targetWidth: 1.3,
        });
      } else {
        const wheatMat = stdMat(0xdbb542, 0.85);
        for (let row = -2; row <= 2; row++) {
          addPart(g, GEO_BOX, wheatMat, 0, 0.48, row * 0.92, w * 0.86, 0.68, 0.34);
        }
        const postMat = stdMat(0x6b4729, 0.85);
        for (const fx of [-w * 0.48, w * 0.48]) {
          for (const fz of [-d * 0.46, 0, d * 0.46]) {
            addPart(g, GEO_CYL, postMat, fx, 0.55, fz, 0.14, 1.1, 0.14);
          }
        }
      }
      break;
    }

    case BuildingType.DOCK: {
      const deckY = Math.max(bld.y, TerrainEngine.WATER_LEVEL + 0.75);
      g.position.y = deckY;
      const wood = stdMat(0x8c5e36, 0.8);
      const darkWood = stdMat(0x614024, 0.85);
      addPart(g, GEO_BOX, wood, 0, 0, 0, w, 0.3, d);
      for (const [ox, oz] of [
        [-w * 0.44, -d * 0.42],
        [w * 0.44, -d * 0.42],
        [-w * 0.44, d * 0.42],
        [w * 0.44, d * 0.42],
      ]) {
        addPart(g, GEO_CYL, darkWood, ox, -0.6, oz, 0.32, 2.4, 0.32);
      }

      const dockCrate = placeStructureProp(g, 'crate', -1.45, 0.15, -0.65, 0.25, {
        fitMode: 'HEIGHT',
        targetHeight: 0.82,
      });
      if (!dockCrate) {
        addPart(g, GEO_BOX, wood, -1.4, 0.42, -0.7, 0.75, 0.6, 0.75);
      }
      placeStructureProp(g, 'barrel', -1.55, 0.15, 0.55, 0.4, {
        fitMode: 'HEIGHT',
        targetHeight: 0.88,
      });
      const paddle = placeStructureProp(g, 'canoe_paddle', 1.4, 0.16, -0.85, 0.5, {
        fitMode: 'HEIGHT',
        targetHeight: 1.5,
      });
      if (paddle) {
        paddle.rotation.z = 0.28;
      }

      const canoeY = TerrainEngine.WATER_LEVEL - deckY + 0.06;
      const canoe = placeStructureProp(g, 'canoe', 3.7, canoeY, 0, Math.PI * 0.48, {
        fitMode: 'FOOTPRINT',
        targetWidth: 3.1,
      });
      if (canoe) {
        canoe.name = 'dock_boat';
      } else {
        const boat = addPart(
          g,
          GEO_BOX,
          stdMat(0x7a4d29, 0.78),
          3.8,
          TerrainEngine.WATER_LEVEL - deckY + 0.25,
          0,
          2.4,
          0.55,
          1.2
        );
        boat.name = 'dock_boat';
      }
      break;
    }

    case BuildingType.FORGE: {
      if (enableShadows) addPart(g, GEO_BOX, shadowMat, 0.2, 0.02, 0.2, w + 0.8, 0.04, d + 0.8);
      const glbForge = placeStructureProp(g, 'blacksmith', 0, 0, 0, 0, {
        targetWidth: w * 1.12,
        targetDepth: d * 1.12,
        fitMode: 'FOOTPRINT',
        scaleMultiplier: levelScale,
      });
      if (glbForge) {
        // Warm forge hearth glow + barrels & firewood outside
        addPart(
          g,
          GEO_SPHERE,
          stdMat(0xff7a1f, 0.3, 0, 0xf2660f, isNight ? 1.5 : 0.95),
          0.35,
          0.95,
          d * 0.36,
          0.48,
          0.42,
          0.32
        );
        placeStructureProp(g, 'barrel', -w * 0.44, 0, d * 0.42, 0.2, {
          fitMode: 'HEIGHT',
          targetHeight: 0.9,
        });
        placeStructureProp(g, 'log_stack', w * 0.48, 0, -d * 0.2, 0.4, {
          fitMode: 'FOOTPRINT',
          targetWidth: 1.65,
        });
      } else {
        addPart(g, GEO_BOX, stdMat(0x70757a, 0.85), 0, 1.35, 0, w, 2.7, d);
        addPart(g, GEO_ROOF, stdMat(0x523d36, 0.85), 0, 2.7, 0, w, 1.55, d);
        addPart(g, GEO_BOX, stdMat(0x63666b, 0.88), 1.7, 3.5, -1.1, 1.15, 2.9, 1.15);
        addPart(
          g,
          GEO_SPHERE,
          stdMat(0xff7a1f, 0.3, 0, 0xf2660f, 1.1),
          0,
          1.05,
          d * 0.51,
          0.95,
          0.75,
          0.28
        );
        addPart(g, GEO_BOX, stdMat(0x3d424a, 0.35, 0.75), -1.5, 0.5, d * 0.5 + 0.8, 0.68, 0.65, 0.42);
      }

      const forgeHammer = glbAssetManager.instantiateWeaponGlbSync('hammer_war', 0.82);
      if (forgeHammer) {
        forgeHammer.position.set(-1.35, 0.42, d * 0.5 + 0.45);
        forgeHammer.rotation.set(0.4, 0.2, -1.28);
        g.add(forgeHammer);
      }
      const forgeAxe = glbAssetManager.instantiateWeaponGlbSync('axe_battle', 1.0);
      if (forgeAxe) {
        forgeAxe.position.set(w * 0.48, 0.08, d * 0.46);
        forgeAxe.rotation.set(0.18, 0.6, -0.25);
        g.add(forgeAxe);
      }
      const smoke = new THREE.Group();
      smoke.name = 'smoke_emitter';
      smoke.position.set(1.2, 5.2, -0.9);
      g.add(smoke);
      break;
    }

    case BuildingType.LANTERN_POST: {
      addPart(g, GEO_CYL, stdMat(0x523d29, 0.85), 0, 1.6, 0, 0.22, 3.2, 0.22);
      addPart(g, GEO_BOX, stdMat(0x473324, 0.85), 0.22, 3.1, 0, 0.55, 0.12, 0.12);
      const emColor = crystalLanterns ? 0x38c7fa : 0xf2b833;
      const emInt = isNight || crystalLanterns ? 1.2 : 0.3;
      addPart(
        g,
        GEO_SPHERE,
        stdMat(crystalLanterns ? 0x73e6ff : 0xffe66b, 0.2, 0, emColor, emInt),
        0.42,
        2.95,
        0,
        0.46,
        0.54,
        0.46
      );
      if (isNight || crystalLanterns) {
        const pool = new THREE.Mesh(
          GEO_CYL,
          new THREE.MeshBasicMaterial({
            color: emColor,
            transparent: true,
            opacity: 0.22,
            depthWrite: false,
          })
        );
        pool.scale.set(5.5, 0.04, 5.5);
        pool.position.y = 0.05;
        g.add(pool);
      }
      break;
    }

    case BuildingType.AETHER_SPIRE: {
      const glbTower = placeStructureProp(g, 'bell_tower', 0, 0, 0, 0, {
        fitMode: 'HEIGHT',
        targetHeight: 8.6 * levelScale,
      });
      if (!glbTower) {
        addPart(g, GEO_OCT, stdMat(0x525c70, 0.65, 0.25), 0, 0.5, 0, 5.2, 1.0, 5.2);
        addPart(g, GEO_OCT, stdMat(0x42597a, 0.45, 0.45), 0, 4.2, 0, 2.6, 6.8, 2.6);
      }
      // Glowing Aether crystal crown + orbiting shards
      addPart(
        g,
        GEO_CONE,
        stdMat(0x52d9fa, 0.15, 0.4, 0x2985d9, 1.1),
        0,
        glbTower ? 9.6 * levelScale : 9.2,
        0,
        2.4,
        3.2,
        2.4
      );
      const orbit = new THREE.Group();
      orbit.name = 'aether_orbit';
      const crystalMat = stdMat(0x8cebff, 0.15, 0.2, 0x40a6f2, 0.95);
      for (let i = 0; i < 3; i++) {
        const ang = i * 2.09;
        addPart(orbit, GEO_CONE, crystalMat, Math.cos(ang) * 2.5, 6.8, Math.sin(ang) * 2.5, 0.45, 1.05, 0.45);
      }
      g.add(orbit);
      const banner = addPart(
        g,
        GEO_BOX,
        stdMat(0x42b8eb, 0.6, 0.1, 0x1a5985, 0.5),
        1.55,
        5.6,
        0,
        0.95,
        1.6,
        0.08
      );
      banner.name = 'wind_banner';
      break;
    }

    case BuildingType.CAMPFIRE: {
      const glbBonfire = placeStructureProp(g, 'bonfire', 0, 0, 0, (seed % 6) * 0.5, {
        fitMode: 'FOOTPRINT',
        targetWidth: 1.9,
      });
      if (!glbBonfire) {
        addPart(g, GEO_OCT, stdMat(0x70757a, 0.9), 0, 0.16, 0, 1.5, 0.36, 1.5);
        const logMat = stdMat(0x5c381f, 0.85);
        addPart(g, GEO_CYL, logMat, 0, 0.24, 0, 0.16, 1.1, 0.16, 0, 35, 78);
        addPart(g, GEO_CYL, logMat, 0, 0.24, 0, 0.16, 1.1, 0.16, 0, -45, 78);
      }
      const flame = addPart(
        g,
        GEO_CONE,
        stdMat(0xff8c1f, 0.2, 0, 0xf27a14, 1.45),
        0,
        0.65,
        0,
        0.6,
        1.1,
        0.6
      );
      flame.name = 'campfire_flame';
      break;
    }

    case BuildingType.WELL: {
      const glbWell = placeStructureProp(g, 'well', 0, 0, 0, 0, {
        fitMode: 'HEIGHT',
        targetHeight: 3.1,
      });
      if (!glbWell) {
        addPart(g, GEO_OCT, stdMat(0x8a9199, 0.85), 0, 0.55, 0, 2.0, 1.1, 2.0);
        addPart(g, GEO_CYL, stdMat(0x2e7a99, 0.15, 0.2), 0, 1.1, 0, 1.45, 0.1, 1.45);
        const post = stdMat(0x613d21, 0.85);
        addPart(g, GEO_CYL, post, -0.82, 1.55, 0, 0.14, 1.2, 0.14);
        addPart(g, GEO_CYL, post, 0.82, 1.55, 0, 0.14, 1.2, 0.14);
        addPart(g, GEO_ROOF, stdMat(0x8a4a2e, 0.85), 0, 2.05, 0, 2.15, 0.92, 2.15);
      }
      break;
    }

    case BuildingType.GRANARY: {
      if (enableShadows) addPart(g, GEO_BOX, shadowMat, 0.2, 0.02, 0.2, w + 0.7, 0.04, d + 0.7);
      const glbMill = placeStructureProp(g, 'mill', 0, 0, 0, 0, {
        targetWidth: w * 1.15,
        targetDepth: d * 1.15,
        fitMode: 'FOOTPRINT',
        scaleMultiplier: levelScale,
      });
      if (glbMill) {
        placeStructureProp(g, 'hay', -w * 0.45, 0, d * 0.4, 0.5, {
          fitMode: 'FOOTPRINT',
          targetWidth: 1.45,
        });
        placeStructureProp(g, 'cart', w * 0.52, 0, d * 0.35, -0.45, {
          fitMode: 'FOOTPRINT',
          targetWidth: 2.15,
        });
      } else {
        addPart(g, GEO_OCT, stdMat(0xc7a36b, 0.82), 0, 1.8, 0, 3.8, 3.6, 3.8);
        addPart(g, GEO_CONE, stdMat(0x8f4730, 0.82), 0, 4.4, 0, 4.4, 2.0, 4.4);
      }
      break;
    }

    case BuildingType.GUARDHOUSE: {
      if (enableShadows) addPart(g, GEO_BOX, shadowMat, 0.25, 0.02, 0.25, w + 0.8, 0.04, d + 0.8);
      const glbBarracks = placeStructureProp(g, 'barracks', 0, 0, 0, 0, {
        targetWidth: w * 1.1,
        targetDepth: d * 1.1,
        fitMode: 'FOOTPRINT',
        scaleMultiplier: levelScale,
      });
      if (glbBarracks) {
        placeStructureProp(g, 'crate', w * 0.48, 0, d * 0.42, 0.2, {
          fitMode: 'HEIGHT',
          targetHeight: 0.86,
        });
        placeStructureProp(g, 'barrel', w * 0.48, 0, d * 0.14, 0.4, {
          fitMode: 'HEIGHT',
          targetHeight: 0.9,
        });
      } else {
        addPart(g, GEO_BOX, stdMat(0x858c94, 0.85), 0, 1.45, 0, w, 2.9, d);
        addPart(g, GEO_BOX, stdMat(0x78828c, 0.85), 1.1, 3.9, -0.8, 2.3, 3.4, 2.3);
        addPart(g, GEO_CONE, stdMat(0x385475, 0.78), 1.1, 6.3, -0.8, 2.9, 1.75, 2.9);
        addPart(g, GEO_BOX, stdMat(0x4d301c, 0.82), 0, 1.0, d * 0.5 + 0.05, 1.1, 1.8, 0.16);
        addPart(g, GEO_CYL, stdMat(0xa3adb8, 0.35, 0.7), 1.1, 7.45, -0.8, 0.1, 1.45, 0.1);
      }

      // Weapon rack outside guardhouse with real GLB Battle Axe & War Hammer
      const rackMat = stdMat(0x5c381f, 0.85);
      addPart(g, GEO_BOX, rackMat, -w * 0.46, 0.55, d * 0.5 + 0.28, 1.15, 0.12, 0.26);
      addPart(g, GEO_CYL, rackMat, -w * 0.46 - 0.5, 0.45, d * 0.5 + 0.28, 0.1, 0.9, 0.1);
      addPart(g, GEO_CYL, rackMat, -w * 0.46 + 0.5, 0.45, d * 0.5 + 0.28, 0.1, 0.9, 0.1);
      const guardAxe = glbAssetManager.instantiateWeaponGlbSync('axe_battle', 1.02);
      if (guardAxe) {
        guardAxe.position.set(-w * 0.46 - 0.24, 0.08, d * 0.5 + 0.34);
        guardAxe.rotation.set(-0.22, 0.15, 0.06);
        g.add(guardAxe);
      }
      const guardHammer = glbAssetManager.instantiateWeaponGlbSync('hammer_war', 0.9);
      if (guardHammer) {
        guardHammer.position.set(-w * 0.46 + 0.24, 0.08, d * 0.5 + 0.34);
        guardHammer.rotation.set(-0.2, -0.15, -0.06);
        g.add(guardHammer);
      }
      const banner = addPart(
        g,
        GEO_BOX,
        stdMat(0x2e5cad, 0.7),
        glbBarracks ? w * 0.36 : 1.65,
        glbBarracks ? 4.8 : 7.75,
        glbBarracks ? d * 0.36 : -0.8,
        1.05,
        0.52,
        0.06
      );
      banner.name = 'wind_banner';
      break;
    }

    case BuildingType.QUARRY: {
      const quarryStoneMat = createTexturedStoneMaterial(0x74787d, 0.91, 0.04, 0.18);
      const quarryCurbMat = createTexturedStoneMaterial(0x5c6066, 0.93, 0.05, 0.2);
      // Grounded stepped stone plinth extending slightly below y = 0 so slopes never leave air gaps
      addPart(g, GEO_BOX, quarryCurbMat, 0, 0.06, 0, w + 0.35, 0.62, d + 0.35);
      addPart(g, GEO_BOX, quarryStoneMat, 0, 0.34, 0, w * 0.96, 0.36, d * 0.96);
      // Natural quarried angular boulders framing the excavation corners
      const qBiome = TerrainEngine.getBiome(bld.x, bld.z);
      const cornerRockA = buildOrganicRockClusterGroup({
        seed: 8801 + Math.round(bld.x * 7),
        scale: 0.72,
        biome: qBiome,
        worldX: bld.x - w * 0.42,
        worldZ: bld.z - d * 0.38,
        withMossCap: false,
        rockCount: 2,
      });
      cornerRockA.position.set(-w * 0.42, 0.48, -d * 0.38);
      g.add(cornerRockA);
      const cornerRockB = buildOrganicRockClusterGroup({
        seed: 8847 + Math.round(bld.z * 7),
        scale: 0.64,
        biome: qBiome,
        worldX: bld.x + w * 0.44,
        worldZ: bld.z - d * 0.34,
        withMossCap: false,
        rockCount: 2,
      });
      cornerRockB.position.set(w * 0.44, 0.48, -d * 0.34);
      g.add(cornerRockB);

      const glbTent = placeStructureProp(g, 'tent_open', -1.25, 0.52, -0.45, 0.45, {
        fitMode: 'FOOTPRINT',
        targetWidth: 3.1,
      });
      if (!glbTent) {
        addPart(g, GEO_BOX, stdMat(0xa68052, 0.84), -1.5, 1.2, 0, 1.4, 1.6, 1.4);
      }
      placeStructureProp(g, 'cart', 1.45, 0.52, 0.75, -0.6, {
        fitMode: 'FOOTPRINT',
        targetWidth: 2.1,
      });
      placeStructureProp(g, 'crate', 1.55, 0.52, -1.1, 0.2, {
        fitMode: 'HEIGHT',
        targetHeight: 0.84,
      });
      placeStructureProp(g, 'log_stack', -1.4, 0.52, 1.45, 0.3, {
        fitMode: 'FOOTPRINT',
        targetWidth: 1.7,
      });
      const quarryHammer = glbAssetManager.instantiateWeaponGlbSync('hammer_war', 0.88);
      if (quarryHammer) {
        quarryHammer.position.set(-0.4, 0.56, 0.65);
        quarryHammer.rotation.set(0.28, 0.45, -0.2);
        g.add(quarryHammer);
      }
      break;
    }

    case BuildingType.CLINIC: {
      if (enableShadows) addPart(g, GEO_BOX, shadowMat, 0.25, 0.02, 0.25, w + 0.8, 0.04, d + 0.8);
      const glbClinic = placeStructureProp(g, 'house_c', 0, 0, 0, 0, {
        targetWidth: w * 1.08,
        targetDepth: d * 1.08,
        fitMode: 'FOOTPRINT',
        scaleMultiplier: levelScale,
      });
      if (glbClinic) {
        placeStructureProp(g, 'cauldron', -w * 0.44, 0, d * 0.44, 0.3, {
          fitMode: 'HEIGHT',
          targetHeight: 0.92,
        });
        placeStructureProp(g, 'barrel', w * 0.44, 0, d * 0.42, 0.2, {
          fitMode: 'HEIGHT',
          targetHeight: 0.88,
        });
        // Glowing emerald herbal healer cross emblem
        const crossMat = stdMat(0x3ba874, 0.5, 0.1, 0x1e6644, isNight ? 0.9 : 0.45);
        addPart(g, GEO_BOX, crossMat, 0, 2.3, d * 0.52, 0.24, 0.72, 0.08);
        addPart(g, GEO_BOX, crossMat, 0, 2.3, d * 0.52, 0.72, 0.24, 0.08);
      } else {
        addPart(g, GEO_BOX, stdMat(0x788087, 0.88), 0, 0.3, 0, w + 0.3, 0.6, d + 0.3);
        addPart(g, GEO_BOX, stdMat(0xf0eadc, 0.82), 0, 1.8, 0, w, 2.4, d);
        addPart(g, GEO_ROOF, stdMat(0x2e7d5e, 0.78), 0, 3.0, 0, w + 0.2, 1.5, d + 0.2);
        const crossMat = stdMat(0x3ba874, 0.55, 0.1, 0x1e6644, 0.45);
        addPart(g, GEO_BOX, crossMat, 0, 2.1, d * 0.5 + 0.06, 0.26, 0.78, 0.08);
        addPart(g, GEO_BOX, crossMat, 0, 2.1, d * 0.5 + 0.06, 0.78, 0.26, 0.08);
        addPart(g, GEO_BOX, stdMat(0x6e4a2e, 0.85), -1.4, 0.4, d * 0.5 + 0.35, 1.1, 0.4, 0.45);
        addPart(g, GEO_BOX, stdMat(0x4f9c54, 0.8), -1.4, 0.68, d * 0.5 + 0.35, 0.95, 0.28, 0.35);
      }
      break;
    }

    case BuildingType.CEMETERY: {
      addPart(g, GEO_BOX, stdMat(0x4f6148, 0.95), 0, 0.03, 0, w, 0.06, d);
      const glbObelisk = placeStructureProp(g, 'statue_obelisk', 0, 0.05, -d * 0.34, 0, {
        fitMode: 'HEIGHT',
        targetHeight: 3.1,
      });
      const glbColL = placeStructureProp(g, 'statue_column_damaged', -1.25, 0.05, d * 0.46, 0.2, {
        fitMode: 'HEIGHT',
        targetHeight: 2.35,
      });
      const glbColR = placeStructureProp(g, 'statue_column_damaged', 1.25, 0.05, d * 0.46, -0.4, {
        fitMode: 'HEIGHT',
        targetHeight: 2.35,
      });
      if (glbObelisk || glbColL || glbColR) {
        if (glbAssetManager.hasStructureBundle('fence')) {
          for (const fx of [-w * 0.48, w * 0.48]) {
            placeStructureProp(g, 'fence', fx, 0.04, -d * 0.22, Math.PI * 0.5, {
              fitMode: 'FOOTPRINT',
              targetWidth: d * 0.44,
            });
            placeStructureProp(g, 'fence', fx, 0.04, d * 0.22, Math.PI * 0.5, {
              fitMode: 'FOOTPRINT',
              targetWidth: d * 0.44,
            });
          }
          placeStructureProp(g, 'fence', 0, 0.04, -d * 0.48, 0, {
            fitMode: 'FOOTPRINT',
            targetWidth: w * 0.82,
          });
        }
      } else {
        const stoneMat = stdMat(0x7e858c, 0.9);
        const darkStone = stdMat(0x5b6269, 0.92);
        addPart(g, GEO_BOX, stoneMat, -1.0, 1.25, d * 0.5, 0.45, 2.5, 0.45);
        addPart(g, GEO_BOX, stoneMat, 1.0, 1.25, d * 0.5, 0.45, 2.5, 0.45);
        addPart(g, GEO_BOX, darkStone, 0, 2.6, d * 0.5, 2.6, 0.38, 0.52);
        for (const [cx, cz] of [
          [-w * 0.48, -d * 0.48],
          [w * 0.48, -d * 0.48],
          [-w * 0.48, d * 0.48],
          [w * 0.48, d * 0.48],
        ]) {
          addPart(g, GEO_BOX, darkStone, cx, 0.48, cz, 0.36, 0.96, 0.36);
        }
        addPart(g, GEO_BOX, darkStone, 0, 0.3, -d * 0.35, 1.1, 0.6, 1.1);
        addPart(g, GEO_BOX, stoneMat, 0, 1.3, -d * 0.35, 0.55, 1.6, 0.55);
      }
      break;
    }

    case BuildingType.TOWNHOUSE: {
      if (enableShadows) addPart(g, GEO_BOX, shadowMat, 0.2, 0.02, 0.2, w + 0.6, 0.04, d + 0.6);
      const variant = Math.abs(Math.round(bld.x * 7 + bld.z * 13)) % 4;
      const wallPalette = [0xeae0cc, 0xdfd1bb, 0xd8dce0, 0xe7d6c1];
      const roofPalette = [0x8b4434, 0x455666, 0x6b4734, 0x3b5949];
      const stonePlinthMat = createTexturedStoneMaterial(0x74777c, 0.9, 0.04, 0.16);
      const wallMat = stdMat(wallPalette[variant], 0.84);
      const timberMat = stdMat(0x523824, 0.82);
      const roofMat = stdMat(roofPalette[variant], 0.78);
      const winMat = stdMat(
        isNight ? 0xffe49c : 0x6c8da6,
        0.25,
        0.15,
        isNight ? 0xffb347 : 0x000000,
        isNight ? 1.05 : 0
      );
      // Grounded stone plinth + 1st floor + slightly overhanging 2nd story
      addPart(g, GEO_BOX, stonePlinthMat, 0, 0.3, 0, w + 0.25, 0.8, d + 0.25);
      addPart(g, GEO_BOX, wallMat, 0, 1.55, 0, w * 0.94, 1.8, d * 0.92);
      addPart(g, GEO_BOX, timberMat, 0, 2.48, 0, w * 1.02, 0.16, d * 1.0);
      addPart(g, GEO_BOX, wallMat, 0, 3.38, 0, w * 1.0, 1.68, d * 0.98);
      addPart(g, GEO_ROOF, roofMat, 0, 4.22, 0, w + 0.35, 1.55, d + 0.35);
      // Brick chimney
      addPart(g, GEO_BOX, stdMat(0x7b4c3d, 0.88), w * 0.28, 4.95, -d * 0.2, 0.52, 1.35, 0.52);
      // Door + step + glowing 1st & 2nd floor windows
      addPart(g, GEO_BOX, stonePlinthMat, 0, 0.18, d * 0.52, 1.15, 0.36, 0.45);
      addPart(g, GEO_BOX, timberMat, 0, 1.32, d * 0.47, 0.92, 1.48, 0.12);
      addPart(g, GEO_BOX, winMat, -w * 0.28, 1.55, d * 0.47, 0.68, 0.72, 0.08);
      addPart(g, GEO_BOX, winMat, w * 0.28, 1.55, d * 0.47, 0.68, 0.72, 0.08);
      addPart(g, GEO_BOX, winMat, -w * 0.26, 3.4, d * 0.5, 0.72, 0.78, 0.08);
      addPart(g, GEO_BOX, winMat, w * 0.26, 3.4, d * 0.5, 0.72, 0.78, 0.08);
      break;
    }

    case BuildingType.SHOP: {
      if (enableShadows) addPart(g, GEO_BOX, shadowMat, 0.2, 0.02, 0.2, w + 0.6, 0.04, d + 0.6);
      const awningColors = [0xb93c36, 0x2f6a99, 0x2e7d57, 0xc7852b];
      const awningHex = awningColors[Math.abs(Math.round(bld.x * 5 + bld.z * 11)) % awningColors.length];
      const stoneMat = createTexturedStoneMaterial(0x7d7e80, 0.88, 0.04, 0.16);
      const wallMat = stdMat(0xf0e4ce, 0.84);
      const woodMat = stdMat(0x5b3c24, 0.82);
      const winMat = stdMat(
        isNight ? 0xffe6a6 : 0x7ca2bd,
        0.22,
        0.15,
        isNight ? 0xffb84d : 0x000000,
        isNight ? 1.15 : 0
      );
      addPart(g, GEO_BOX, stoneMat, 0, 0.26, 0, w + 0.22, 0.72, d + 0.22);
      addPart(g, GEO_BOX, wallMat, 0, 1.75, 0, w * 0.96, 2.35, d * 0.94);
      addPart(g, GEO_ROOF, stdMat(0x6b4735, 0.8), 0, 2.92, 0, w + 0.3, 1.35, d + 0.3);
      // Storefront striped canopy awning & display sill
      addPart(g, GEO_BOX, stdMat(awningHex, 0.74), 0, 2.32, d * 0.62, w * 0.92, 0.18, 0.95, 18, 0, 0);
      addPart(g, GEO_BOX, stdMat(0xf7f1e3, 0.78), 0, 2.35, d * 0.64, w * 0.28, 0.19, 0.92, 18, 0, 0);
      addPart(g, GEO_BOX, woodMat, -w * 0.26, 1.25, d * 0.48, 0.92, 1.48, 0.12);
      addPart(g, GEO_BOX, winMat, w * 0.18, 1.48, d * 0.48, 1.45, 0.98, 0.1);
      addPart(g, GEO_BOX, woodMat, w * 0.18, 0.92, d * 0.56, 1.55, 0.18, 0.36);
      // Hanging merchant signboard
      addPart(g, GEO_BOX, stdMat(0xd4a44a, 0.65, 0.2), -w * 0.42, 2.75, d * 0.58, 0.62, 0.48, 0.08);
      break;
    }

    case BuildingType.BAKERY: {
      if (enableShadows) addPart(g, GEO_BOX, shadowMat, 0.2, 0.02, 0.2, w + 0.6, 0.04, d + 0.6);
      const brickMat = createTexturedStoneMaterial(0x9a5d46, 0.88, 0.04, 0.18);
      const plasterMat = stdMat(0xf4e6cc, 0.84);
      const woodMat = stdMat(0x5e3d24, 0.84);
      const ovenGlow = stdMat(0xffd07a, 0.25, 0.08, 0xff8c2b, isNight ? 1.3 : 0.75);
      addPart(g, GEO_BOX, brickMat, 0, 0.3, 0, w + 0.2, 0.78, d + 0.2);
      addPart(g, GEO_BOX, plasterMat, 0, 1.72, 0, w * 0.94, 2.2, d * 0.94);
      addPart(g, GEO_ROOF, stdMat(0x9e4b34, 0.78), 0, 2.82, 0, w + 0.3, 1.38, d + 0.3);
      // Side brick bread-oven dome & tall chimney
      addPart(g, GEO_BOX, brickMat, w * 0.52, 1.2, -d * 0.08, 0.95, 1.4, 1.4);
      addPart(g, GEO_BOX, brickMat, w * 0.52, 2.95, -d * 0.08, 0.56, 2.4, 0.56);
      // Warm cream/ochre bakery awning & glowing window
      addPart(g, GEO_BOX, stdMat(0xd4963f, 0.74), 0, 2.26, d * 0.6, w * 0.86, 0.16, 0.86, 16, 0, 0);
      addPart(g, GEO_BOX, woodMat, -w * 0.24, 1.25, d * 0.48, 0.9, 1.48, 0.12);
      addPart(g, GEO_BOX, ovenGlow, w * 0.2, 1.48, d * 0.48, 1.25, 0.88, 0.1);
      break;
    }

    case BuildingType.TAVERN: {
      if (enableShadows) addPart(g, GEO_BOX, shadowMat, 0.25, 0.02, 0.25, w + 0.7, 0.04, d + 0.7);
      const stoneMat = createTexturedStoneMaterial(0x6d7076, 0.9, 0.04, 0.18);
      const wallMat = stdMat(0xe3d1b3, 0.84);
      const timberMat = stdMat(0x472d1c, 0.82);
      const roofMat = stdMat(0x6a372a, 0.78);
      const warmWin = stdMat(
        isNight ? 0xffd984 : 0x7d94a8,
        0.22,
        0.12,
        isNight ? 0xff9f38 : 0x000000,
        isNight ? 1.25 : 0.15
      );
      addPart(g, GEO_BOX, stoneMat, 0, 0.32, 0, w + 0.3, 0.82, d + 0.3);
      addPart(g, GEO_BOX, wallMat, 0, 1.72, 0, w * 0.96, 2.1, d * 0.92);
      addPart(g, GEO_BOX, timberMat, 0, 2.8, 0, w * 1.04, 0.18, d * 1.0);
      addPart(g, GEO_BOX, wallMat, 0, 3.68, 0, w * 1.02, 1.65, d * 0.98);
      addPart(g, GEO_ROOF, roofMat, 0, 4.5, 0, w + 0.45, 1.68, d + 0.45);
      // Heavy stone hearth chimney
      addPart(g, GEO_BOX, stoneMat, -w * 0.42, 3.4, -d * 0.18, 0.82, 4.9, 0.82);
      // Covered tavern porch, lantern, wide double door & bay windows
      addPart(g, GEO_BOX, timberMat, 0, 2.48, d * 0.62, w * 0.78, 0.16, 0.9, 12, 0, 0);
      addPart(g, GEO_BOX, timberMat, 0, 1.35, d * 0.47, 1.28, 1.58, 0.14);
      addPart(g, GEO_BOX, warmWin, -w * 0.32, 1.52, d * 0.48, 0.92, 0.88, 0.1);
      addPart(g, GEO_BOX, warmWin, w * 0.32, 1.52, d * 0.48, 0.92, 0.88, 0.1);
      addPart(g, GEO_BOX, warmWin, -w * 0.24, 3.68, d * 0.5, 0.82, 0.8, 0.08);
      addPart(g, GEO_BOX, warmWin, w * 0.24, 3.68, d * 0.5, 0.82, 0.8, 0.08);
      addPart(g, GEO_CYL, stdMat(0x7c502c, 0.84), w * 0.44, 0.62, d * 0.58, 0.42, 0.72, 0.42);
      break;
    }

    case BuildingType.TOWN_HALL: {
      if (enableShadows) addPart(g, GEO_BOX, shadowMat, 0.3, 0.02, 0.3, w + 0.9, 0.04, d + 0.9);
      const marbleMat = createTexturedStoneMaterial(0xd8d3c8, 0.82, 0.05, 0.14);
      const plinthMat = createTexturedStoneMaterial(0x888b92, 0.88, 0.04, 0.16);
      const roofMat = stdMat(0x364a63, 0.74, 0.08);
      const goldMat = stdMat(0xdca944, 0.38, 0.55);
      const winMat = stdMat(
        isNight ? 0xffe8a8 : 0x6f93b0,
        0.22,
        0.18,
        isNight ? 0xffb84d : 0x000000,
        isNight ? 1.15 : 0
      );
      // Grand stepped civic terrace & main hall body
      addPart(g, GEO_BOX, plinthMat, 0, 0.32, 0, w + 0.45, 0.88, d + 0.45);
      addPart(g, GEO_BOX, marbleMat, 0, 2.35, 0, w * 0.96, 3.35, d * 0.88);
      addPart(g, GEO_ROOF, roofMat, 0, 4.02, 0, w + 0.4, 1.85, d + 0.3);
      // 4 Classical front portico columns & pediment
      for (const cx of [-w * 0.34, -w * 0.12, w * 0.12, w * 0.34]) {
        addPart(g, GEO_CYL, marbleMat, cx, 2.2, d * 0.48, 0.36, 3.1, 0.36);
      }
      addPart(g, GEO_BOX, marbleMat, 0, 3.85, d * 0.48, w * 0.82, 0.34, 0.85);
      // Central civic clock/bell tower & golden spire
      addPart(g, GEO_BOX, marbleMat, 0, 5.45, 0, 1.85, 2.15, 1.85);
      addPart(g, GEO_CYL, goldMat, 0, 5.55, 0.95, 0.82, 0.12, 0.82, 90, 0, 0);
      addPart(g, GEO_CONE, roofMat, 0, 7.15, 0, 2.15, 1.5, 2.15);
      addPart(g, GEO_SPHERE, goldMat, 0, 7.98, 0, 0.34, 0.34, 0.34);
      // Tall civic windows & ceremonial doorway
      addPart(g, GEO_BOX, stdMat(0x4b311e, 0.8), 0, 1.65, d * 0.44, 1.45, 2.0, 0.14);
      for (const wx of [-w * 0.28, w * 0.28]) {
        addPart(g, GEO_BOX, winMat, wx, 2.45, d * 0.45, 0.82, 1.32, 0.08);
      }
      break;
    }

    case BuildingType.SCHOOL: {
      if (enableShadows) addPart(g, GEO_BOX, shadowMat, 0.25, 0.02, 0.25, w + 0.8, 0.04, d + 0.8);
      const baseMat = createTexturedStoneMaterial(0x7c8188, 0.88, 0.04, 0.16);
      const wallMat = stdMat(0xeadcc5, 0.84);
      const roofMat = stdMat(0x3a6354, 0.78);
      const woodMat = stdMat(0x5a3b24, 0.82);
      const winMat = stdMat(
        isNight ? 0xffe6a0 : 0x7ea5bf,
        0.22,
        0.15,
        isNight ? 0xffbb52 : 0x000000,
        isNight ? 1.05 : 0
      );
      addPart(g, GEO_BOX, baseMat, 0, 0.28, 0, w + 0.3, 0.76, d + 0.3);
      addPart(g, GEO_BOX, wallMat, 0, 2.0, 0, w * 0.96, 2.8, d * 0.92);
      addPart(g, GEO_ROOF, roofMat, 0, 3.4, 0, w + 0.35, 1.6, d + 0.35);
      // Schoolhouse bell cupola turret
      addPart(g, GEO_BOX, wallMat, 0, 4.65, d * 0.12, 1.25, 1.15, 1.25);
      addPart(g, GEO_CONE, roofMat, 0, 5.65, d * 0.12, 1.55, 1.05, 1.55);
      addPart(g, GEO_CYL, stdMat(0xd4a442, 0.35, 0.6), 0, 4.65, d * 0.12, 0.42, 0.48, 0.42);
      // Entrance steps, double doors & tall classroom windows
      addPart(g, GEO_BOX, baseMat, 0, 0.2, d * 0.56, 2.0, 0.38, 0.65);
      addPart(g, GEO_BOX, woodMat, 0, 1.48, d * 0.47, 1.25, 1.72, 0.12);
      for (const wx of [-w * 0.34, -w * 0.18, w * 0.18, w * 0.34]) {
        addPart(g, GEO_BOX, winMat, wx, 2.05, d * 0.47, 0.68, 1.15, 0.08);
      }
      break;
    }

    case BuildingType.TEMPLE: {
      if (enableShadows) addPart(g, GEO_BOX, shadowMat, 0.3, 0.02, 0.3, w + 0.9, 0.04, d + 0.9);
      const stoneMat = createTexturedStoneMaterial(0xd7d1c3, 0.84, 0.04, 0.15);
      const plinthMat = createTexturedStoneMaterial(0x9a958b, 0.88, 0.04, 0.18);
      const domeMat = stdMat(0xcfa14b, 0.36, 0.45);
      const roseGlow = stdMat(
        isNight ? 0xffe9a3 : 0x8cc9e8,
        0.2,
        0.15,
        isNight ? 0xffc864 : 0x4fa3d1,
        isNight ? 1.35 : 0.4
      );
      // Stepped sanctuary terrace & nave
      addPart(g, GEO_BOX, plinthMat, 0, 0.34, 0, w + 0.4, 0.9, d + 0.4);
      addPart(g, GEO_BOX, stoneMat, 0, 2.45, 0, w * 0.86, 3.5, d * 0.88);
      // Sanctuary vaulted dome & spire finial
      addPart(g, GEO_CYL, stoneMat, 0, 4.55, 0, w * 0.58, 0.95, w * 0.58);
      addPart(g, GEO_SPHERE, domeMat, 0, 5.45, 0, w * 0.56, 2.35, w * 0.56);
      addPart(g, GEO_CYL, domeMat, 0, 7.15, 0, 0.16, 1.25, 0.16);
      // Flanking sanctuary pillars & stained-glass rose window
      addPart(g, GEO_CYL, stoneMat, -w * 0.34, 2.25, d * 0.46, 0.42, 3.2, 0.42);
      addPart(g, GEO_CYL, stoneMat, w * 0.34, 2.25, d * 0.46, 0.42, 3.2, 0.42);
      addPart(g, GEO_BOX, stdMat(0x523722, 0.82), 0, 1.55, d * 0.45, 1.35, 1.88, 0.14);
      addPart(g, GEO_CYL, roseGlow, 0, 3.18, d * 0.46, 1.15, 0.12, 1.15, 90, 0, 0);
      break;
    }

    case BuildingType.WAREHOUSE: {
      if (enableShadows) addPart(g, GEO_BOX, shadowMat, 0.25, 0.02, 0.25, w + 0.7, 0.04, d + 0.7);
      const stoneMat = createTexturedStoneMaterial(0x6e7178, 0.91, 0.04, 0.18);
      const plankMat = stdMat(0x7c593a, 0.86);
      const beamMat = stdMat(0x4b331f, 0.84);
      const roofMat = stdMat(0x4f555e, 0.82, 0.1);
      addPart(g, GEO_BOX, stoneMat, 0, 0.36, 0, w + 0.28, 0.92, d + 0.28);
      addPart(g, GEO_BOX, plankMat, 0, 2.15, 0, w * 0.96, 2.85, d * 0.94);
      addPart(g, GEO_ROOF, roofMat, 0, 3.58, 0, w + 0.32, 1.48, d + 0.32);
      // Double industrial cargo doors, loading dock & crates
      addPart(g, GEO_BOX, beamMat, 0, 1.65, d * 0.48, 2.25, 2.15, 0.14);
      addPart(g, GEO_BOX, plankMat, 0, 0.32, d * 0.62, 2.8, 0.44, 0.75);
      addPart(g, GEO_BOX, stdMat(0x9a7144, 0.85), -w * 0.36, 0.68, d * 0.58, 0.78, 0.78, 0.78);
      addPart(g, GEO_BOX, stdMat(0x886138, 0.85), w * 0.36, 0.62, d * 0.56, 0.68, 0.68, 0.68);
      break;
    }

    case BuildingType.MILL: {
      if (enableShadows) addPart(g, GEO_BOX, shadowMat, 0.25, 0.02, 0.25, w + 0.7, 0.04, d + 0.7);
      const stoneMat = createTexturedStoneMaterial(0x767572, 0.9, 0.04, 0.18);
      const brickMat = createTexturedStoneMaterial(0x8f523e, 0.88, 0.04, 0.18);
      const woodMat = stdMat(0x5c3e26, 0.84);
      const roofMat = stdMat(0x4b4f56, 0.82);
      addPart(g, GEO_BOX, stoneMat, 0, 0.45, 0, w + 0.25, 1.05, d + 0.25);
      addPart(g, GEO_BOX, brickMat, 0, 2.2, 0, w * 0.92, 2.65, d * 0.9);
      addPart(g, GEO_ROOF, roofMat, 0, 3.52, 0, w + 0.3, 1.42, d + 0.3);
      // Tall industrial foundry/mill smokestack
      addPart(g, GEO_CYL, brickMat, -w * 0.36, 3.85, -d * 0.28, 0.88, 5.4, 0.88);
      addPart(g, GEO_CYL, stoneMat, -w * 0.36, 6.6, -d * 0.28, 1.02, 0.28, 1.02);
      // Side wooden mill wheel assembly
      addPart(g, GEO_CYL, woodMat, w * 0.54, 1.75, 0, 2.15, 0.32, 2.15, 0, 0, 90);
      addPart(g, GEO_BOX, woodMat, 0, 1.42, d * 0.46, 1.28, 1.75, 0.12);
      break;
    }

    case BuildingType.CIVIC_HALL: {
      if (enableShadows) addPart(g, GEO_BOX, shadowMat, 0.25, 0.02, 0.25, w + 0.75, 0.04, d + 0.75);
      const stoneMat = createTexturedStoneMaterial(0xc8c0b0, 0.84, 0.04, 0.15);
      const plinthMat = createTexturedStoneMaterial(0x7c7f85, 0.88, 0.04, 0.16);
      const roofMat = stdMat(0x5c3b4a, 0.78);
      const woodMat = stdMat(0x513521, 0.82);
      const winMat = stdMat(
        isNight ? 0xffe49c : 0x7398b5,
        0.22,
        0.15,
        isNight ? 0xffb347 : 0x000000,
        isNight ? 1.15 : 0
      );
      addPart(g, GEO_BOX, plinthMat, 0, 0.3, 0, w + 0.3, 0.8, d + 0.3);
      addPart(g, GEO_BOX, stoneMat, 0, 2.08, 0, w * 0.96, 2.95, d * 0.92);
      addPart(g, GEO_ROOF, roofMat, 0, 3.56, 0, w + 0.38, 1.55, d + 0.38);
      addPart(g, GEO_BOX, woodMat, 0, 1.5, d * 0.47, 1.36, 1.8, 0.14);
      addPart(g, GEO_BOX, winMat, -w * 0.3, 2.15, d * 0.47, 0.82, 1.15, 0.08);
      addPart(g, GEO_BOX, winMat, w * 0.3, 2.15, d * 0.47, 0.82, 1.15, 0.08);
      // Hanging guild/community banners
      const bannerL = addPart(g, GEO_BOX, stdMat(0x2d6d8e, 0.72), -w * 0.16, 2.4, d * 0.5, 0.38, 1.15, 0.05);
      const bannerR = addPart(g, GEO_BOX, stdMat(0xc78932, 0.72), w * 0.16, 2.4, d * 0.5, 0.38, 1.15, 0.05);
      bannerL.name = 'wind_banner';
      bannerR.name = 'wind_banner';
      break;
    }

    default: {
      if (bld.type === BuildingType.MARKET) {
        const standA = placeStructureProp(g, 'market_stand_a', -w * 0.25, 0, -d * 0.14, 0.16, {
          fitMode: 'FOOTPRINT',
          targetWidth: w * 0.52,
        });
        const standB = placeStructureProp(g, 'market_stand_b', w * 0.25, 0, -d * 0.1, -0.18, {
          fitMode: 'FOOTPRINT',
          targetWidth: w * 0.52,
        });
        if (standA || standB) {
          if (enableShadows) addPart(g, GEO_BOX, shadowMat, 0.25, 0.02, 0.25, w + 0.9, 0.04, d + 0.9);
          addPart(g, GEO_BOX, stdMat(0x8e8373, 0.92), 0, 0.04, 0, w * 0.96, 0.08, d * 0.92);
          placeStructureProp(g, 'cart', -w * 0.36, 0.06, d * 0.34, 0.55, {
            fitMode: 'FOOTPRINT',
            targetWidth: 2.1,
          });
          placeStructureProp(g, 'barrel', w * 0.38, 0.06, d * 0.32, 0.2, {
            fitMode: 'HEIGHT',
            targetHeight: 0.9,
          });
          placeStructureProp(g, 'crate', w * 0.2, 0.06, d * 0.38, -0.3, {
            fitMode: 'HEIGHT',
            targetHeight: 0.84,
          });
          const banner = addPart(
            g,
            GEO_BOX,
            stdMat(0xd9a33d, 0.72),
            0,
            3.15,
            -d * 0.36,
            0.54,
            0.95,
            0.06
          );
          banner.name = 'wind_banner';
          break;
        }
      }

      // Try high-detail prebuilt medieval GLB for houses, inn, workshop, cabin, storage shed
      const houseVariants: StructureAssetId[] = ['house_a', 'house_b', 'house_c'];
      const structureId: StructureAssetId | null =
        bld.type === BuildingType.STARTER_HOUSE
          ? houseVariants[seed % houseVariants.length]
          : bld.type === BuildingType.PLAYER_CABIN
            ? 'house_a'
            : bld.type === BuildingType.INN
              ? 'inn'
              : bld.type === BuildingType.WORKSHOP
                ? 'sawmill'
                : bld.type === BuildingType.STORAGE_SHED
                  ? 'stable'
                  : null;

      if (structureId) {
        const glbBuilding = placeStructureProp(g, structureId, 0, 0, 0, 0, {
          targetWidth: w * 1.12,
          targetDepth: d * 1.12,
          fitMode: 'FOOTPRINT',
          scaleMultiplier: levelScale,
        });
        if (glbBuilding) {
          if (enableShadows) addPart(g, GEO_BOX, shadowMat, 0.25, 0.02, 0.25, w + 0.8, 0.04, d + 0.8);

          // Contextual props & atmosphere per building role
          if (bld.type === BuildingType.STARTER_HOUSE || bld.type === BuildingType.PLAYER_CABIN) {
            placeStructureProp(g, 'barrel', w * 0.46, 0, d * 0.38, 0.3, {
              fitMode: 'HEIGHT',
              targetHeight: 0.88,
            });
            if (bld.type === BuildingType.PLAYER_CABIN) {
              placeStructureProp(g, 'log_stack', -w * 0.48, 0, d * 0.32, 0.4, {
                fitMode: 'FOOTPRINT',
                targetWidth: 1.75,
              });
            } else if (seed % 2 === 0) {
              placeStructureProp(g, 'bench', -w * 0.28, 0, d * 0.54, 0, {
                fitMode: 'FOOTPRINT',
                targetWidth: 1.65,
              });
            } else {
              placeStructureProp(g, 'crate', -w * 0.44, 0, d * 0.42, 0.25, {
                fitMode: 'HEIGHT',
                targetHeight: 0.8,
              });
            }
            const smoke = new THREE.Group();
            smoke.name = 'smoke_emitter';
            smoke.position.set(w * 0.2, 4.9 * levelScale, -d * 0.16);
            g.add(smoke);
          } else if (bld.type === BuildingType.INN) {
            placeStructureProp(g, 'bench', -w * 0.3, 0, d * 0.54, 0, {
              fitMode: 'FOOTPRINT',
              targetWidth: 1.8,
            });
            placeStructureProp(g, 'barrel', w * 0.46, 0, d * 0.44, 0.5, {
              fitMode: 'HEIGHT',
              targetHeight: 0.92,
            });
            placeStructureProp(g, 'sign', -w * 0.54, 0, d * 0.48, 0.35, {
              fitMode: 'HEIGHT',
              targetHeight: 1.7,
            });
            const smoke = new THREE.Group();
            smoke.name = 'smoke_emitter';
            smoke.position.set(w * 0.22, 5.8 * levelScale, -d * 0.15);
            g.add(smoke);
            const banner = addPart(
              g,
              GEO_BOX,
              stdMat(0xc7943d, 0.72),
              -w * 0.38,
              2.65,
              d * 0.52,
              0.46,
              0.92,
              0.06
            );
            banner.name = 'wind_banner';
          } else if (bld.type === BuildingType.WORKSHOP) {
            placeStructureProp(g, 'log_stack', -w * 0.48, 0, d * 0.38, 0.25, {
              fitMode: 'FOOTPRINT',
              targetWidth: 1.9,
            });
            placeStructureProp(g, 'stump_round', w * 0.5, 0, d * 0.36, 0.8, {
              fitMode: 'FOOTPRINT',
              targetWidth: 1.05,
            });
            placeStructureProp(g, 'crate', w * 0.36, 0, d * 0.5, -0.2, {
              fitMode: 'HEIGHT',
              targetHeight: 0.84,
            });
            const smoke = new THREE.Group();
            smoke.name = 'smoke_emitter';
            smoke.position.set(w * 0.18, 4.6 * levelScale, -d * 0.14);
            g.add(smoke);
          } else if (bld.type === BuildingType.STORAGE_SHED) {
            placeStructureProp(g, 'hay', -w * 0.46, 0, d * 0.36, 0.35, {
              fitMode: 'FOOTPRINT',
              targetWidth: 1.4,
            });
            placeStructureProp(g, 'crate', w * 0.44, 0, d * 0.38, 0.15, {
              fitMode: 'HEIGHT',
              targetHeight: 0.84,
            });
            placeStructureProp(g, 'barrel', w * 0.24, 0, d * 0.46, 0.4, {
              fitMode: 'HEIGHT',
              targetHeight: 0.88,
            });
          }

          // Subtle warm doorway lantern orb at night so village feels alive after dusk
          if (isNight) {
            addPart(
              g,
              GEO_SPHERE,
              stdMat(0xffe07d, 0.2, 0, 0xffae33, 1.3),
              0,
              2.05,
              d * 0.52,
              0.24,
              0.28,
              0.24
            );
          }
          break;
        }
      }

      // Procedural fallback half-timbered house, market, workshop, inn, cabin, storage shed
      const wallH = 2.25 + (bld.level - 1) * 1.1;
      const hasOverhang =
        bld.type === BuildingType.INN || bld.type === BuildingType.MARKET || bld.level >= 2;
      const upperW = hasOverhang ? w + 0.42 : w;
      const upperD = hasOverhang ? d + 0.42 : d;

      if (enableShadows) addPart(g, GEO_BOX, shadowMat, 0.3, 0.02, 0.3, w + 1.0, 0.04, d + 1.0);

      const plinthMat = stdMat(0x737880, 0.88);
      addPart(g, GEO_BOX, plinthMat, 0, 0.32, 0, w + 0.35, 0.64, d + 0.35);
      addPart(g, GEO_BOX, plinthMat, 0, 0.16, d * 0.5 + 0.35, 1.35, 0.32, 0.55);

      const wallColor =
        bld.type === BuildingType.WORKSHOP || bld.type === BuildingType.STORAGE_SHED
          ? 0xad8259
          : bld.type === BuildingType.MARKET
            ? 0xdbccad
            : bld.type === BuildingType.INN
              ? 0xd6c4a6
              : 0xe0d4ba;
      addPart(g, GEO_BOX, stdMat(wallColor, 0.85), 0, 0.64 + wallH * 0.5, 0, upperW, wallH, upperD);

      const beamMat = stdMat(0x4d331f, 0.85);
      const hx = upperW * 0.49;
      const hz = upperD * 0.49;
      for (const [ox, oz] of [
        [-hx, hz],
        [hx, hz],
        [-hx, -hz],
        [hx, -hz],
      ]) {
        addPart(g, GEO_BOX, beamMat, ox, 0.64 + wallH * 0.5, oz, 0.22, wallH + 0.06, 0.22);
      }
      addPart(g, GEO_BOX, beamMat, 0, 0.64 + wallH * 0.52, 0, upperW + 0.1, 0.18, upperD + 0.1);
      addPart(
        g,
        GEO_BOX,
        beamMat,
        -upperW * 0.3,
        0.64 + wallH * 0.76,
        upperD * 0.5 + 0.02,
        0.14,
        wallH * 0.52,
        0.12,
        0,
        0,
        38
      );
      addPart(
        g,
        GEO_BOX,
        beamMat,
        upperW * 0.3,
        0.64 + wallH * 0.76,
        upperD * 0.5 + 0.02,
        0.14,
        wallH * 0.52,
        0.12,
        0,
        0,
        -38
      );

      const roofColor = bld.needsRepair
        ? 0x664f45
        : bld.isRepaired
          ? 0xa34a33
          : bld.type === BuildingType.MARKET
            ? 0xad3847
            : bld.type === BuildingType.INN
              ? 0x47576b
              : 0x524a45;
      addPart(g, GEO_ROOF, stdMat(roofColor, 0.82), 0, 0.64 + wallH, 0, upperW, 1.75, upperD);
      addPart(g, GEO_BOX, beamMat, 0, 0.64 + wallH + 1.73, 0, 0.22, 0.18, upperD * 1.18);

      if (
        bld.type === BuildingType.STARTER_HOUSE ||
        bld.type === BuildingType.WORKSHOP ||
        bld.type === BuildingType.PLAYER_CABIN ||
        bld.type === BuildingType.INN
      ) {
        addPart(
          g,
          GEO_BOX,
          plinthMat,
          upperW * 0.26,
          0.64 + wallH + 1.15,
          -upperD * 0.22,
          0.68,
          1.9,
          0.68
        );
        const smoke = new THREE.Group();
        smoke.name = 'smoke_emitter';
        smoke.position.set(upperW * 0.26, 0.64 + wallH + 2.25, -upperD * 0.22);
        g.add(smoke);
      }

      addPart(g, GEO_BOX, stdMat(0x4d2e17, 0.82), 0, 1.25, upperD * 0.5 + 0.04, 0.96, 1.62, 0.14);
      addPart(g, GEO_BOX, plinthMat, 0, 2.12, upperD * 0.5 + 0.08, 1.24, 0.2, 0.22);

      const winMat = isNight
        ? stdMat(0xffd670, 0.25, 0, 0xe0a642, 0.95)
        : stdMat(0x4d758f, 0.25, 0.2);
      const planterMat = stdMat(0x388c38, 0.85);
      for (const wx of [-upperW * 0.28, upperW * 0.28]) {
        addPart(g, GEO_BOX, winMat, wx, 1.65, upperD * 0.5 + 0.04, 0.76, 0.76, 0.12);
        addPart(g, GEO_BOX, beamMat, wx, 1.2, upperD * 0.5 + 0.1, 0.88, 0.16, 0.2);
        addPart(g, GEO_SPHERE, planterMat, wx, 1.32, upperD * 0.5 + 0.12, 0.48, 0.22, 0.22);
      }

      if (bld.type === BuildingType.MARKET || bld.type === BuildingType.INN) {
        addPart(
          g,
          GEO_BOX,
          stdMat(bld.type === BuildingType.MARKET ? 0xc2423d : 0x52753d, 0.82),
          0,
          2.08,
          upperD * 0.5 + 0.55,
          upperW * 0.72,
          0.1,
          1.15,
          22,
          0,
          0
        );
        addPart(
          g,
          GEO_CYL,
          stdMat(0x754a29, 0.8),
          upperW * 0.38,
          0.42,
          upperD * 0.5 + 0.38,
          0.46,
          0.68,
          0.46
        );
        const banner = addPart(
          g,
          GEO_BOX,
          stdMat(bld.type === BuildingType.MARKET ? 0xd9a33d : 0xc7943d, 0.75),
          -upperW * 0.4,
          2.45,
          upperD * 0.5 + 0.22,
          0.46,
          0.92,
          0.06
        );
        banner.name = 'wind_banner';
      }
      break;
    }
  }

  enableShadowHierarchy(g, true, true);
  return g;
}

function markSharedGlb(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    child.userData.sharedGlbResource = true;
  });
}

export function canBuildNodeWithGlb(node: ResourceNode): boolean {
  const seed = hashString(node.id);
  const biome = TerrainEngine.getBiome(node.x, node.z);
  switch (node.type) {
    case ResourceNodeType.TREE: {
      const pick = selectTreeAssetForBiome(biome, seed);
      return glbAssetManager.getNatureVariantPrototypeSync(pick.assetId, pick.variantIndex) !== null;
    }
    case ResourceNodeType.SHRUB:
      return glbAssetManager.getNatureVariantPrototypeSync('bushes', Math.abs(seed) % 3) !== null;
    case ResourceNodeType.HERB_PATCH:
      return (
        glbAssetManager.getNatureVariantPrototypeSync(
          Math.abs(seed) % 2 === 0 ? 'flower_bushes' : 'flowers',
          Math.abs(seed) % 3
        ) !== null
      );
    case ResourceNodeType.STONE_ROCK:
      return glbAssetManager.getNatureVariantPrototypeSync('rocks', Math.abs(seed) % 5) !== null;
    case ResourceNodeType.ORE_VEIN:
      return glbAssetManager.hasStructureBundle('ore_vein');
    case ResourceNodeType.CAVE_ENTRANCE:
      return glbAssetManager.hasStructureBundle('mine_entrance');
    case ResourceNodeType.MANA_SHARD:
      return glbAssetManager.hasStructureBundle('mana_crystal');
    default:
      return true;
  }
}

export function buildResourceNodeGroup(
  node: ResourceNode,
  enableShadows: boolean,
  plantStage?: PlantLifecycleStage
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(node.x, node.y, node.z);
  g.userData.nodeId = node.id;
  g.userData.isGlb = false;
  const s = node.scale;
  const seed = Math.abs(hashString(node.id));
  const biome = TerrainEngine.getBiome(node.x, node.z);
  const isFlowering = plantStage === PlantLifecycleStage.FLOWERING;
  const isFruiting = plantStage === PlantLifecycleStage.FRUITING;
  const isAging = plantStage === PlantLifecycleStage.AGING;
  const isWilting = plantStage === PlantLifecycleStage.WILTING;
  const isDead =
    plantStage === PlantLifecycleStage.DEAD || plantStage === PlantLifecycleStage.DECOMPOSING;

  switch (node.type) {
    case ResourceNodeType.TREE: {
      const pick = isDead
        ? { assetId: 'dead_trees_a' as const, variantIndex: seed % 5 }
        : selectTreeAssetForBiome(biome, seed);
      const glbTree = glbAssetManager.instantiateNatureVariant(
        pick.assetId,
        pick.variantIndex,
        s,
        enableShadows && !isDead
      );

      if (enableShadows && !isDead) {
        const sh = new THREE.Mesh(
          GEO_CYL,
          new THREE.MeshBasicMaterial({
            color: 0x0d1a0d,
            transparent: true,
            opacity: 0.36,
            depthWrite: false,
          })
        );
        sh.position.set(0.35, 0.03, 0.25);
        sh.scale.set(2.5 * s, 0.04, 2.5 * s);
        g.add(sh);
      }

      if (glbTree) {
        markSharedGlb(glbTree);
        const canopyPivot = new THREE.Group();
        canopyPivot.name = 'sway_pivot';
        glbTree.rotation.y = ((seed % 360) * Math.PI) / 180;
        if (isWilting) {
          applyTintedCloneMaterial(glbTree, 0x8f6b32, 0.62);
          canopyPivot.scale.set(0.95, 0.86, 0.95);
          canopyPivot.rotation.z = 0.06;
        } else if (isAging) {
          applyTintedCloneMaterial(glbTree, 0xa8923e, 0.45);
          canopyPivot.scale.set(0.98, 0.94, 0.98);
        } else if (isDead && pick.assetId !== 'dead_trees_a') {
          applyTintedCloneMaterial(glbTree, 0x5c4b3b, 0.85);
        }
        canopyPivot.add(glbTree);
        if (isFlowering || isFruiting) {
          const accentMat = sharedAccentMat(isFruiting ? 0xd9483b : 0xfce1ef);
          const offsets: ReadonlyArray<[number, number, number]> = [
            [0.95, 3.2, 0.6],
            [-0.85, 3.5, 0.7],
            [0.5, 4.0, -0.85],
            [-0.75, 2.95, -0.75],
            [0.15, 4.45, 0.35],
          ];
          for (const [ox, oy, oz] of offsets) {
            addPart(canopyPivot, GEO_SPHERE, accentMat, ox * s, oy * s, oz * s, 0.25 * s, 0.25 * s, 0.25 * s);
          }
        }
        g.add(canopyPivot);
        g.userData.isGlb = true;
        break;
      }

      const organicStyle = resolveOrganicTreeStyle(biome, pick.assetId, isDead);
      const canopyPivot = buildOrganicProceduralTreeGroup({
        style: organicStyle,
        scale: s,
        seed,
        isDead,
        isWilting,
        isAging,
        isFlowering,
        isFruiting,
      });
      g.add(canopyPivot);
      break;
    }

    case ResourceNodeType.SHRUB:
    case ResourceNodeType.HERB_PATCH: {
      const isHerb = node.type === ResourceNodeType.HERB_PATCH;
      const sway = new THREE.Group();
      sway.name = 'sway_pivot';

      const glbBush = isHerb
        ? glbAssetManager.instantiateNatureVariant(
            seed % 2 === 0 ? 'flower_bushes' : 'flowers',
            seed % 3,
            s * 1.15
          )
        : glbAssetManager.instantiateNatureVariant('bushes', seed % 3, s * 1.15);

      if (glbBush) {
        markSharedGlb(glbBush);
        glbBush.rotation.y = ((seed % 360) * Math.PI) / 180;
        if (isDead) {
          applyTintedCloneMaterial(glbBush, 0x5c4b3b, 0.82);
          sway.scale.set(0.85, 0.62, 0.85);
        } else if (isWilting) {
          applyTintedCloneMaterial(glbBush, 0x8c6b32, 0.65);
          sway.scale.set(0.92, 0.78, 0.92);
          sway.rotation.z = 0.1;
        } else if (isAging) {
          applyTintedCloneMaterial(glbBush, 0x9c8e3a, 0.42);
        }
        sway.add(glbBush);
        if (isFlowering || isFruiting) {
          const accentMat = sharedAccentMat(
            isFruiting ? 0xc92a42 : isHerb ? 0xffd966 : 0xf7a8c4
          );
          addPart(sway, GEO_SPHERE, accentMat, 0.26 * s, 0.62 * s, 0.18 * s, 0.2 * s, 0.2 * s, 0.2 * s);
          addPart(sway, GEO_SPHERE, accentMat, -0.22 * s, 0.56 * s, -0.16 * s, 0.18 * s, 0.18 * s, 0.18 * s);
        }
        g.add(sway);
        g.userData.isGlb = true;
        break;
      }

      const bodyColor = isDead
        ? 0x5c4b3b
        : isWilting
          ? 0x8a6a32
          : isAging
            ? 0x8e8638
            : isHerb
              ? 0x2e946b
              : 0x307a33;
      addPart(
        sway,
        GEO_SPHERE,
        stdMat(bodyColor, 0.85),
        0,
        0.38 * s,
        0,
        1.05 * s,
        (isWilting ? 0.58 : 0.75) * s,
        1.05 * s
      );
      if (!isDead && !isWilting) {
        const dotColor = isFruiting
          ? 0xc92a42
          : isFlowering
            ? isHerb
              ? 0xffdf6b
              : 0xf7a8c4
            : isHerb
              ? 0x73f2b8
              : 0xe63857;
        addPart(
          sway,
          GEO_SPHERE,
          stdMat(dotColor, 0.5),
          0.25 * s,
          0.65 * s,
          0.15 * s,
          0.24 * s,
          0.24 * s,
          0.24 * s
        );
        if (isFlowering || isFruiting) {
          addPart(
            sway,
            GEO_SPHERE,
            stdMat(dotColor, 0.5),
            -0.22 * s,
            0.58 * s,
            -0.18 * s,
            0.2 * s,
            0.2 * s,
            0.2 * s
          );
        }
      }
      g.add(sway);
      break;
    }

    case ResourceNodeType.STONE_ROCK:
    case ResourceNodeType.ORE_VEIN: {
      const isOre = node.type === ResourceNodeType.ORE_VEIN;
      const nodeBiome = TerrainEngine.getBiome(node.x, node.z);
      const nodeSlope = TerrainEngine.getSlope(node.x, node.z);
      const slopeSink = Math.min(0.18, nodeSlope * 0.22);

      if (isOre) {
        const glbOre = placeStructureProp(
          g,
          'ore_vein',
          0,
          -0.06 * s - slopeSink,
          0,
          ((seed % 360) * Math.PI) / 180,
          {
            fitMode: 'FOOTPRINT',
            targetWidth: 2.05 * s,
          }
        );
        if (glbOre) {
          g.userData.isGlb = true;
          break;
        }
      }

      const rockScale = isOre ? s * 1.18 : s * 1.2;
      const glbRock = glbAssetManager.instantiateNatureVariant('rocks', seed % 5, rockScale);
      if (glbRock) {
        markSharedGlb(glbRock);
        // Subtle anisotropic proportioning + slope-conforming sink so boulders never float or look cloned
        const asymX = 0.92 + ((seed % 19) / 19) * 0.22;
        const asymY = 0.86 + (((seed >> 3) % 17) / 17) * 0.28;
        const asymZ = 0.9 + (((seed >> 5) % 13) / 13) * 0.24;
        glbRock.scale.multiply(new THREE.Vector3(asymX, asymY, asymZ));
        glbRock.position.y = -0.07 * s - slopeSink;
        glbRock.rotation.set(
          (((seed % 11) / 11) - 0.5) * 0.14,
          ((seed % 360) * Math.PI) / 180,
          ((((seed >> 2) % 11) / 11) - 0.5) * 0.14
        );
        if (isOre) {
          applyTintedCloneMaterial(glbRock, 0x383d46, 0.46);
        } else {
          const biomeRockHex = getBiomeRockColorHex(nodeBiome, node.x, node.z, seed);
          applyTintedCloneMaterial(glbRock, biomeRockHex, 0.32);
        }
        g.add(glbRock);
        g.userData.isGlb = true;
      } else {
        const rockCluster = buildOrganicRockClusterGroup({
          seed,
          scale: s * 0.95,
          biome: nodeBiome,
          worldX: node.x,
          worldZ: node.z,
          isOre,
          rockCount: 3,
        });
        rockCluster.position.y = -slopeSink;
        g.add(rockCluster);
      }

      if (isOre) {
        const ironMetallicMat = new THREE.MeshStandardMaterial({
          color: 0xb6bec9,
          roughness: 0.28,
          metalness: 0.86,
          emissive: 0x1e2530,
          emissiveIntensity: 0.18,
          flatShading: true,
        });
        const copperGoldVeinMat = new THREE.MeshStandardMaterial({
          color: 0xd49b4b,
          roughness: 0.25,
          metalness: 0.88,
          emissive: 0x3a2208,
          emissiveIntensity: 0.24,
          flatShading: true,
        });
        const oreGroup = new THREE.Group();
        oreGroup.rotation.y = ((seed % 360) * Math.PI) / 180;
        const pockets: ReadonlyArray<[number, number, number, number, number, number, number, boolean]> = [
          [0.44, 0.56, 0.24, 0.44, 0.34, 0.36, 22, true],
          [-0.42, 0.48, 0.3, 0.4, 0.32, 0.38, -34, false],
          [0.14, 0.72, -0.34, 0.46, 0.3, 0.4, 48, true],
          [-0.22, 0.32, -0.48, 0.38, 0.28, 0.34, 15, false],
        ];
        for (const [ox, oy, oz, sx, sy, sz, rotY, isWarmVein] of pockets) {
          addPart(
            oreGroup,
            GEO_ORE_CHUNK,
            isWarmVein ? copperGoldVeinMat : ironMetallicMat,
            ox * s,
            oy * s,
            oz * s,
            sx * s,
            sy * s,
            sz * s,
            rotY * 0.45,
            rotY,
            rotY * 0.3
          );
        }
        g.add(oreGroup);
      }
      break;
    }

    case ResourceNodeType.CAVE_ENTRANCE: {
      const glbMine = placeStructureProp(g, 'mine_entrance', 0, -0.06 * s, 0, 0, {
        fitMode: 'FOOTPRINT',
        targetWidth: 5.0 * s,
      });
      if (glbMine) {
        g.userData.isGlb = true;
        // Subtle glowing mine torch & crate beside the real 3D mine entrance
        addPart(g, GEO_CYL, stdMat(0x5c381f, 0.85), 1.65 * s, 0.75 * s, 1.55 * s, 0.12, 1.45, 0.12);
        const torchFlame = addPart(
          g,
          GEO_CONE,
          stdMat(0xff9e29, 0.2, 0, 0xf28514, 1.4),
          1.65 * s,
          1.62 * s,
          1.55 * s,
          0.26,
          0.42,
          0.26
        );
        torchFlame.name = 'campfire_flame';
        placeStructureProp(g, 'crate', -1.85 * s, 0, 1.55 * s, 0.35, {
          fitMode: 'HEIGHT',
          targetHeight: 0.78 * s,
        });
        break;
      }

      // Sculpted angular mountain mine cavern fallback when mine_entrance.glb is loading
      const caveBiome = TerrainEngine.getBiome(node.x, node.z);
      const caveRockHex = getBiomeRockColorHex(caveBiome, node.x, node.z, seed);
      const cliffMat = createTexturedStoneMaterial(caveRockHex, 0.92, 0.04, 0.22, true);
      const darkCliffMat = createTexturedStoneMaterial(
        new THREE.Color(caveRockHex).multiplyScalar(0.76).getHex(),
        0.94,
        0.04,
        0.2,
        true
      );
      addPart(g, getSculptedRockGeometry(2), cliffMat, -1.75 * s, -0.18 * s, 0.15 * s, 2.55 * s, 2.95 * s, 2.5 * s, 0, 18, 5);
      addPart(g, getSculptedRockGeometry(0), cliffMat, 1.75 * s, -0.18 * s, 0.15 * s, 2.55 * s, 2.95 * s, 2.5 * s, 0, -24, -5);
      addPart(g, getSculptedRockGeometry(1), cliffMat, 0, 2.05 * s, -0.22 * s, 4.4 * s, 1.65 * s, 2.85 * s, 0, 10, 0);
      addPart(g, getSculptedRockGeometry(3), darkCliffMat, 0, -0.15 * s, -1.4 * s, 4.7 * s, 3.35 * s, 2.75 * s, 0, 42, 0);
      addPart(g, getSculptedRockGeometry(0), darkCliffMat, -2.5 * s, -0.16 * s, 1.05 * s, 1.3 * s, 0.95 * s, 1.2 * s, 0, 31, 0);
      addPart(g, getSculptedRockGeometry(3), darkCliffMat, 2.45 * s, -0.16 * s, 1.1 * s, 1.25 * s, 0.88 * s, 1.15 * s, 0, -40, 0);
      const caveVoidMat = new THREE.MeshBasicMaterial({ color: 0x090b10 });
      const voidMesh = addPart(g, GEO_CYL, caveVoidMat, 0, 1.05 * s, -0.35 * s, 2.15 * s, 2.2 * s, 1.15 * s);
      voidMesh.castShadow = false;
      voidMesh.receiveShadow = false;
      const timberMat = stdMat(0x5a3a21, 0.88);
      addPart(g, GEO_BOX, timberMat, -1.08 * s, 1.05 * s, 0.92 * s, 0.26 * s, 2.15 * s, 0.26 * s);
      addPart(g, GEO_BOX, timberMat, 1.08 * s, 1.05 * s, 0.92 * s, 0.26 * s, 2.15 * s, 0.26 * s);
      addPart(g, GEO_BOX, timberMat, 0, 2.18 * s, 0.92 * s, 2.7 * s, 0.28 * s, 0.3 * s);
      break;
    }

    case ResourceNodeType.MANA_SHARD: {
      const glbMana = placeStructureProp(g, 'mana_crystal', 0, -0.04 * s, 0, ((seed % 360) * Math.PI) / 180, {
        fitMode: 'HEIGHT',
        targetHeight: 2.15 * s,
      });
      if (glbMana) {
        glbMana.name = 'mana_crystal';
        g.userData.isGlb = true;
        break;
      }

      addPart(g, GEO_OCT, stdMat(0x576173, 0.85), 0, 0.18, 0, 1.45 * s, 0.45, 1.45 * s);
      const mainCrystal = addPart(
        g,
        GEO_CONE,
        stdMat(0x47d6fa, 0.15, 0.3, 0x2499e0, 1.0),
        0,
        1.05 * s,
        0,
        0.72 * s,
        1.85 * s,
        0.72 * s
      );
      mainCrystal.name = 'mana_crystal';
      addPart(
        g,
        GEO_CONE,
        stdMat(0x73adfa, 0.2, 0.3, 0x2657c2, 0.8),
        0.36 * s,
        0.72 * s,
        0.2 * s,
        0.42 * s,
        1.05 * s,
        0.42 * s,
        0,
        0,
        -22
      );
      g.userData.isGlb = true;
      break;
    }
  }

  enableShadowHierarchy(g, true, true);
  return g;
}

export function buildWildlifeGroup(w: WildlifeEntity): THREE.Group {
  const g = new THREE.Group();
  g.position.set(w.x, w.y, w.z);
  g.rotation.y = (w.facingDeg * Math.PI) / 180;

  if (w.kind === WildlifeKind.SPIRIT_WISP) {
    const orb = addPart(
      g,
      GEO_SPHERE,
      stdMat(0x7af2ff, 0.15, 0, 0x59d9fa, 1.3),
      0,
      1.3,
      0,
      0.4,
      0.4,
      0.4
    );
    orb.name = 'wisp_orb';
    const spark = addPart(
      g,
      GEO_SPHERE,
      stdMat(0xccffff, 0.1, 0, 0x99e6ff, 1.4),
      0.45,
      1.45,
      0,
      0.15,
      0.15,
      0.15
    );
    spark.name = 'wisp_spark';
    return g;
  }

  // Procedural fallback silhouette while GLB loads asynchronously
  const colorByKind: Record<WildlifeKind, number> = {
    [WildlifeKind.ALPACA]: 0xe8dfd1,
    [WildlifeKind.BULL]: 0x453226,
    [WildlifeKind.COW]: 0xd9d2c5,
    [WildlifeKind.DONKEY]: 0x7d7670,
    [WildlifeKind.HORSE]: 0x75492c,
    [WildlifeKind.WHITE_HORSE]: 0xf2f0eb,
    [WildlifeKind.HUSKY]: 0x8a99a8,
    [WildlifeKind.SHIBA_INU]: 0xd4843d,
    [WildlifeKind.DEER]: 0x9e6e42,
    [WildlifeKind.STAG]: 0x7a4f2d,
    [WildlifeKind.FOX]: 0xd66329,
    [WildlifeKind.WOLF]: 0x626973,
    [WildlifeKind.BOAR]: 0x523d33,
    [WildlifeKind.SPIRIT_WISP]: 0x7af2ff,
  };
  const scaleFactor =
    w.kind === WildlifeKind.FOX || w.kind === WildlifeKind.SHIBA_INU
      ? 0.65
      : w.kind === WildlifeKind.HUSKY || w.kind === WildlifeKind.WOLF
        ? 0.85
        : w.kind === WildlifeKind.HORSE ||
            w.kind === WildlifeKind.WHITE_HORSE ||
            w.kind === WildlifeKind.STAG
          ? 1.18
          : 1.0;

  const coat = stdMat(colorByKind[w.kind] ?? 0x9e6e42, 0.84);
  addPart(g, GEO_BOX, coat, 0, 0.72 * scaleFactor, 0, 0.45 * scaleFactor, 0.44 * scaleFactor, 1.0 * scaleFactor);
  for (const lx of [-0.14 * scaleFactor, 0.14 * scaleFactor]) {
    for (const lz of [-0.34 * scaleFactor, 0.34 * scaleFactor]) {
      addPart(g, GEO_CYL, coat, lx, 0.34 * scaleFactor, lz, 0.1 * scaleFactor, 0.68 * scaleFactor, 0.1 * scaleFactor);
    }
  }
  addPart(g, GEO_SPHERE, coat, 0, 1.15 * scaleFactor, 0.48 * scaleFactor, 0.28 * scaleFactor, 0.26 * scaleFactor, 0.34 * scaleFactor);
  enableShadowHierarchy(g, true, true);
  return g;
}

export function buildLandmarksGroup(): THREE.Group {
  const g = new THREE.Group();

  // 1. Natural Stratified Stone Arch (-15, -33) — proportioned to 1.82m hero (~5.2m clear passage, curved stone vault)
  const ax = TerrainEngine.ARCH_X;
  const az = TerrainEngine.ARCH_Z;
  const archBaseY = TerrainEngine.getHeight(ax, az);
  const stoneArchBuilt = buildNaturalStoneArchGroup({
    x: ax,
    z: az,
    yawRad: 0,
    spanWidth: 8.2,
    clearHeight: 5.2,
    thickness: 2.35,
    rockHex: 0x6c726b,
    darkRockHex: 0x525852,
    topAccentHex: 0x3b6e39,
    seed: 1409,
    isSnowy: false,
  });
  stoneArchBuilt.group.name = 'landmark_stone_arch';
  g.add(stoneArchBuilt.group);

  const archCrestY = stoneArchBuilt.crestWorldY;
  const archPineLeft =
    glbAssetManager.instantiateNatureVariant('pine_trees', 1, 0.56) ??
    buildOrganicProceduralTreeGroup({ style: 'ARCH_PINE', scale: 0.88, seed: 4101 });
  archPineLeft.position.set(ax - 2.3, archCrestY - 0.35, az);
  if (archPineLeft.userData?.isGlb || archPineLeft.name !== 'sway_pivot') {
    markSharedGlb(archPineLeft);
  }
  g.add(archPineLeft);

  const archPineRight =
    glbAssetManager.instantiateNatureVariant('pine_trees', 3, 0.48) ??
    buildOrganicProceduralTreeGroup({ style: 'ARCH_PINE', scale: 0.78, seed: 4207 });
  archPineRight.position.set(ax + 2.2, archCrestY - 0.4, az + 0.3);
  if (archPineRight.userData?.isGlb || archPineRight.name !== 'sway_pivot') {
    markSharedGlb(archPineRight);
  }
  g.add(archPineRight);

  const vineMat = stdMat(0x2e6b2e, 0.86);
  for (const vx of [-2.2, -1.1, 0.15, 1.35, 2.3]) {
    const vineLen = 1.65 + (Math.abs(vx) < 0.8 ? 0.55 : 0.15);
    const vine = addPart(
      g,
      GEO_CYL,
      vineMat,
      ax + vx,
      archBaseY + 4.35 - Math.abs(vx) * 0.16,
      az + 0.85,
      0.09,
      vineLen,
      0.09
    );
    vine.name = `vine_${vx}`;
  }

  // 2. Main Cascading Waterfall (-26, -34) — terraced angular cliff ledges + wet basalt pool rocks
  const wx = TerrainEngine.WATERFALL_X;
  const wz = TerrainEngine.WATERFALL_Z;
  const baseY = TerrainEngine.WATER_LEVEL;
  const topY = 9.2;
  const mainWaterfall = buildWaterfallCliffGroup({
    x: wx,
    z: wz,
    baseY,
    topY,
    width: 3.1,
    yawRad: 0,
    rockHex: 0x646b6e,
    wetRockHex: 0x41484c,
    mossHex: 0x3b6e39,
    waterColorHex: 0xbcebfa,
    waterEmissiveHex: 0x1c4052,
    foamColorHex: 0xe3f7ff,
    ribbonName: 'waterfall_ribbon',
    foamName: 'waterfall_foam',
    seed: 2213,
  });
  mainWaterfall.group.name = 'landmark_main_waterfall';
  g.add(mainWaterfall.group);

  // 3. Veridia Rainforest Grand Waterfall (-115, -95) — lush mossy tiered jungle cliff cascade
  const vx = TerrainEngine.VERIDIA_WATERFALL_X;
  const vz = TerrainEngine.VERIDIA_WATERFALL_Z;
  const vTopY = Math.max(TerrainEngine.WATER_LEVEL + 8.4, TerrainEngine.getHeight(vx - 6, vz - 6));
  const veridiaWaterfall = buildWaterfallCliffGroup({
    x: vx,
    z: vz,
    baseY,
    topY: vTopY,
    width: 3.9,
    yawRad: (42 * Math.PI) / 180,
    rockHex: 0x56625a,
    wetRockHex: 0x38433d,
    mossHex: 0x2f6b36,
    waterColorHex: 0xaef5ea,
    waterEmissiveHex: 0x16524b,
    foamColorHex: 0xdffcf7,
    ribbonName: 'veridia_waterfall_ribbon',
    foamName: 'veridia_waterfall_foam',
    seed: 3329,
  });
  veridiaWaterfall.group.name = 'landmark_veridia_waterfall';
  g.add(veridiaWaterfall.group);

  // 4. Frostpeak Alpine Stone Arch & Watch-Beacon (102, -76) — carved alpine granite arch with snow mantle
  const fx = TerrainEngine.FROSTPEAK_ARCH_X;
  const fz = TerrainEngine.FROSTPEAK_ARCH_Z;
  const frostArchBuilt = buildNaturalStoneArchGroup({
    x: fx,
    z: fz,
    yawRad: (-28 * Math.PI) / 180,
    spanWidth: 9.0,
    clearHeight: 5.6,
    thickness: 2.55,
    rockHex: 0x6b737d,
    darkRockHex: 0x4f565f,
    topAccentHex: 0xe6edf5,
    seed: 4481,
    isSnowy: true,
  });
  frostArchBuilt.group.name = 'landmark_frostpeak_arch';
  g.add(frostArchBuilt.group);

  // Mountain pass brazier beacon grounded cleanly beside eastern pier
  const bx = fx + 6.1;
  const bz = fz - 1.3;
  const beaconGroundY = TerrainEngine.getHeight(bx, bz);
  const graniteMat = createTexturedStoneMaterial(0x6b737d, 0.9, 0.05, 0.2);
  addPart(g, GEO_OCT, graniteMat, bx, beaconGroundY + 0.15, bz, 1.55, 0.7, 1.55);
  addPart(g, GEO_OCT, graniteMat, bx, beaconGroundY + 1.15, bz, 1.1, 1.7, 1.1);
  addPart(g, GEO_CYL, stdMat(0x3a3f46, 0.45, 0.58), bx, beaconGroundY + 2.15, bz, 1.32, 0.38, 1.32);
  const frostBeacon = addPart(
    g,
    GEO_CONE,
    stdMat(0xffa633, 0.2, 0, 0xf27b13, 1.45),
    bx,
    beaconGroundY + 2.9,
    bz,
    0.78,
    1.45,
    0.78
  );
  frostBeacon.name = 'frostpeak_beacon_flame';

  // 5. Coralbay Coastal Sea-Stack & Maritime Lighthouse Bluff (-114, 104)
  const cx = TerrainEngine.CORALBAY_LIGHTHOUSE_X;
  const cz = TerrainEngine.CORALBAY_LIGHTHOUSE_Z;
  const coralBaseY = Math.max(TerrainEngine.WATER_LEVEL + 0.35, TerrainEngine.getHeight(cx, cz));
  const limestoneMat = createTexturedStoneMaterial(0x9a9181, 0.9, 0.03, 0.2, true);
  const towerPlasterMat = createTexturedStoneMaterial(0xeae2d2, 0.84, 0.02, 0.09);
  const roofRedMat = stdMat(0x9c4534, 0.78, 0.04);
  const galleryWoodMat = stdMat(0x4c3726, 0.84, 0.04);
  const darkOpeningMat = stdMat(0x22262b, 0.9, 0.08);

  // Rugged coastal sea-stack rock plinth + flanking limestone outcrops grounded into bluff
  addPart(g, GEO_OCT, limestoneMat, cx, coralBaseY + 0.35, cz, 5.2, 2.2, 5.0);
  addPart(g, GEO_OCT, limestoneMat, cx, coralBaseY + 1.55, cz, 4.1, 0.45, 4.1);
  const seaStackOffsets: ReadonlyArray<[number, number, number, number, number]> = [
    [-2.8, 1.1, 1.9, 1.35, 1.7],
    [2.7, -1.2, 2.1, 1.5, 1.85],
    [-1.4, -2.7, 1.65, 1.15, 1.55],
    [2.2, 2.2, 1.75, 1.1, 1.6],
  ];
  for (let i = 0; i < seaStackOffsets.length; i++) {
    const [ox, oz, sx, sy, sz] = seaStackOffsets[i];
    const rY = TerrainEngine.getHeight(cx + ox, cz + oz) - 0.35;
    addPart(g, getSculptedRockGeometry(i % 4), limestoneMat, cx + ox, rY, cz + oz, sx, sy, sz, 0, i * 67, 0);
  }

  // Tapered textured masonry lighthouse shaft + maritime red bands + architectural doorway & slit windows
  addPart(g, GEO_CYL, towerPlasterMat, cx, coralBaseY + 5.2, cz, 2.95, 7.2, 2.95);
  addPart(g, GEO_CYL, roofRedMat, cx, coralBaseY + 3.4, cz, 3.06, 1.05, 3.06);
  addPart(g, GEO_CYL, roofRedMat, cx, coralBaseY + 6.75, cz, 3.06, 1.15, 3.06);
  // Arched maritime oak entrance doorway facing the harbor (+Z)
  addPart(g, GEO_BOX, galleryWoodMat, cx, coralBaseY + 2.45, cz + 1.48, 1.05, 1.65, 0.32);
  addPart(g, GEO_BOX, limestoneMat, cx, coralBaseY + 3.32, cz + 1.5, 1.24, 0.24, 0.4);
  // Recessed maritime slit windows up the tower
  for (const [wy, angDeg] of [
    [4.75, 0],
    [6.1, 90],
    [7.4, 180],
    [5.2, 270],
  ] as const) {
    const rad = (angDeg * Math.PI) / 180;
    addPart(
      g,
      GEO_BOX,
      darkOpeningMat,
      cx + Math.sin(rad) * 1.46,
      coralBaseY + wy,
      cz + Math.cos(rad) * 1.46,
      0.34,
      0.68,
      0.16,
      0,
      angDeg,
      0
    );
  }

  // Lantern gallery platform + 8 perimeter iron/timber railing posts
  addPart(g, GEO_CYL, galleryWoodMat, cx, coralBaseY + 8.95, cz, 3.75, 0.36, 3.75);
  for (let p = 0; p < 8; p++) {
    const a = (p / 8) * Math.PI * 2;
    addPart(
      g,
      GEO_CYL,
      galleryWoodMat,
      cx + Math.cos(a) * 1.72,
      coralBaseY + 9.48,
      cz + Math.sin(a) * 1.72,
      0.1,
      0.78,
      0.1
    );
  }
  addPart(g, GEO_CONE, roofRedMat, cx, coralBaseY + 11.2, cz, 3.35, 2.15, 3.35);
  const lighthouseOrb = addPart(
    g,
    GEO_SPHERE,
    stdMat(0xfff0a3, 0.15, 0.1, 0xffbe3b, 1.65),
    cx,
    coralBaseY + 9.8,
    cz,
    1.48,
    1.48,
    1.48
  );
  lighthouseOrb.name = 'coralbay_lighthouse_orb';

  // 6. Greenheart Ancient Sanctuary Stone Circle (-184, 4)
  const gx = TerrainEngine.GREENHEART_MONUMENT_X;
  const gz = TerrainEngine.GREENHEART_MONUMENT_Z;
  const ghBaseY = TerrainEngine.getHeight(gx, gz);
  const mossStoneMat = stdMat(0x5b6b56, 0.92);
  const runeGlowMat = stdMat(0x86efac, 0.25, 0.1, 0x34d399, 1.1);
  for (let s = 0; s < 6; s++) {
    const ang = (s / 6) * Math.PI * 2;
    const sx = gx + Math.cos(ang) * 3.8;
    const sz = gz + Math.sin(ang) * 3.8;
    const sy = TerrainEngine.getHeight(sx, sz);
    const pillar = addPart(g, GEO_BOX, mossStoneMat, sx, sy + 1.2, sz, 0.72, 2.4, 0.62);
    pillar.rotation.y = ang;
  }
  const greenheartStone = addPart(g, GEO_SPHERE, runeGlowMat, gx, ghBaseY + 2.1, gz, 0.75, 1.1, 0.75);
  greenheartStone.name = 'greenheart_sanctuary_orb';

  // 7. Silverpeak Highland Fortress Signal Brazier (186, -16)
  const spx = TerrainEngine.SILVERPEAK_KEEP_X;
  const spz = TerrainEngine.SILVERPEAK_KEEP_Z;
  const spBaseY = TerrainEngine.getHeight(spx, spz);
  const silverGraniteMat = createTexturedStoneMaterial(0x646c75, 0.88, 0.05, 0.2);
  addPart(g, GEO_CYL, silverGraniteMat, spx, spBaseY + 2.4, spz, 2.3, 4.8, 2.3);
  addPart(g, GEO_CYL, stdMat(0x3f434a, 0.7, 0.35), spx, spBaseY + 5.05, spz, 1.6, 0.55, 1.6);
  const silverBeacon = addPart(
    g,
    GEO_SPHERE,
    stdMat(0xffd27d, 0.2, 0.1, 0xf59e0b, 1.5),
    spx,
    spBaseY + 5.7,
    spz,
    1.15,
    1.15,
    1.15
  );
  silverBeacon.name = 'silverpeak_beacon_flame';

  // 8. Solhaven Southern Crossroads Welcome Lantern Arch (10, 148)
  const shx = TerrainEngine.SOLHAVEN_FOUNTAIN_X;
  const shz = TerrainEngine.SOLHAVEN_FOUNTAIN_Z - 26;
  const shBaseY = TerrainEngine.getHeight(shx, shz);
  const warmStoneMat = stdMat(0xb8a384, 0.86);
  addPart(g, GEO_BOX, warmStoneMat, shx - 3.1, shBaseY + 2.2, shz, 0.9, 4.4, 0.9);
  addPart(g, GEO_BOX, warmStoneMat, shx + 3.1, shBaseY + 2.2, shz, 0.9, 4.4, 0.9);
  const solBanner = addPart(g, GEO_BOX, stdMat(0x9a3412, 0.78), shx, shBaseY + 4.35, shz, 7.1, 0.75, 0.68);
  solBanner.name = 'solhaven_crossroads_arch';

  // 9. Nordwatch Northern Alpine Citadel Beacon (0, -360)
  const nwx = TerrainEngine.NORDWATCH_CITADEL_X;
  const nwz = TerrainEngine.NORDWATCH_CITADEL_Z;
  const nwBaseY = TerrainEngine.getHeight(nwx, nwz);
  addPart(g, GEO_CYL, silverGraniteMat, nwx, nwBaseY + 3.4, nwz, 2.6, 6.8, 2.6);
  addPart(g, GEO_CYL, stdMat(0x3a4859, 0.72, 0.25), nwx, nwBaseY + 7.1, nwz, 3.0, 0.55, 3.0);
  const nordBeacon = addPart(
    g,
    GEO_SPHERE,
    stdMat(0x9be2ff, 0.18, 0.12, 0x38bdf8, 1.65),
    nwx,
    nwBaseY + 7.9,
    nwz,
    1.35,
    1.35,
    1.35
  );
  nordBeacon.name = 'nordwatch_citadel_beacon';

  // 10. Westport Grand Harbor Lighthouse (-365, 195)
  const wpx = TerrainEngine.WESTPORT_HARBOR_X;
  const wpz = TerrainEngine.WESTPORT_HARBOR_Z;
  const wpBaseY = TerrainEngine.getHeight(wpx, wpz);
  addPart(g, GEO_CYL, stdMat(0xede6d8, 0.82), wpx, wpBaseY + 3.2, wpz, 2.4, 6.4, 2.4);
  addPart(g, GEO_CYL, stdMat(0xb93832, 0.8), wpx, wpBaseY + 6.9, wpz, 2.05, 1.8, 2.05);
  addPart(g, GEO_CONE, stdMat(0x9a2c26, 0.78), wpx, wpBaseY + 9.2, wpz, 2.55, 1.85, 2.55);
  const westBeacon = addPart(
    g,
    GEO_SPHERE,
    stdMat(0xfff1a6, 0.15, 0.1, 0xffbe3b, 1.65),
    wpx,
    wpBaseY + 8.2,
    wpz,
    1.25,
    1.25,
    1.25
  );
  westBeacon.name = 'westport_harbor_beacon';

  // 11. Dawnhaven Golden Sun Triumphal Arch (355, 220)
  const dhx = TerrainEngine.DAWNHAVEN_PLAZA_X;
  const dhz = TerrainEngine.DAWNHAVEN_PLAZA_Z;
  const dhBaseY = TerrainEngine.getHeight(dhx, dhz);
  addPart(g, GEO_BOX, warmStoneMat, dhx - 3.0, dhBaseY + 2.6, dhz, 1.05, 5.2, 1.05);
  addPart(g, GEO_BOX, warmStoneMat, dhx + 3.0, dhBaseY + 2.6, dhz, 1.05, 5.2, 1.05);
  addPart(g, GEO_BOX, warmStoneMat, dhx, dhBaseY + 5.2, dhz, 7.4, 0.95, 1.15);
  addPart(g, GEO_SPHERE, stdMat(0xf5c34c, 0.28, 0.45, 0xd99b26, 0.65), dhx, dhBaseY + 6.15, dhz, 0.9, 0.9, 0.9);

  // 12. Emberhold Foundry Arch & Molten Brazier (370, -250)
  const ehx = TerrainEngine.EMBERHOLD_FORGE_X;
  const ehz = TerrainEngine.EMBERHOLD_FORGE_Z;
  const ehBaseY = TerrainEngine.getHeight(ehx, ehz);
  const basaltMat = createTexturedStoneMaterial(0x474a50, 0.9, 0.12, 0.22);
  addPart(g, GEO_CYL, basaltMat, ehx, ehBaseY + 2.8, ehz, 2.5, 5.6, 2.5);
  addPart(g, GEO_CYL, stdMat(0x3a3533, 0.65, 0.4), ehx, ehBaseY + 5.8, ehz, 2.0, 0.5, 2.0);
  const emberBeacon = addPart(
    g,
    GEO_SPHERE,
    stdMat(0xff9f45, 0.18, 0.1, 0xff5a1f, 1.75),
    ehx,
    ehBaseY + 6.55,
    ehz,
    1.3,
    1.3,
    1.3
  );
  emberBeacon.name = 'emberhold_foundry_beacon';

  enableShadowHierarchy(g, true, true);
  mainWaterfall.ribbon.castShadow = false;
  veridiaWaterfall.ribbon.castShadow = false;
  frostBeacon.castShadow = false;
  lighthouseOrb.castShadow = false;
  greenheartStone.castShadow = false;
  silverBeacon.castShadow = false;
  nordBeacon.castShadow = false;
  westBeacon.castShadow = false;
  emberBeacon.castShadow = false;
  return g;
}

export function updateConstructionGroup(
  group: THREE.Group,
  proj: ConstructionProject | null
): void {
  if (!proj) {
    group.visible = false;
    return;
  }
  group.visible = true;
  if (group.userData.projKey !== `${proj.id}|${Math.floor(proj.progress * 20)}`) {
    group.userData.projKey = `${proj.id}|${Math.floor(proj.progress * 20)}`;
    group.clear();
    const meta = BUILDING_TYPE_META[proj.buildingType];
    const w = meta.width;
    const d = meta.depth;
    addPart(group, GEO_BOX, stdMat(0x858c94, 0.9), 0, 0.22, 0, w, 0.44, d);
    const h = 2.9 * Math.max(0.22, proj.progress);
    const poleMat = stdMat(0x996933, 0.85);
    for (const [ox, oz] of [
      [-w * 0.45, d * 0.45],
      [w * 0.45, d * 0.45],
      [-w * 0.45, -d * 0.45],
      [w * 0.45, -d * 0.45],
    ]) {
      addPart(group, GEO_BOX, poleMat, ox, h * 0.5, oz, 0.25, h, 0.25);
    }
    if (proj.progress >= 0.25) {
      const wallRatio = Math.max(0.1, Math.min(1, (proj.progress - 0.25) / 0.75));
      addPart(
        group,
        GEO_BOX,
        stdMat(0xc2a375, 0.85),
        0,
        0.44 + wallRatio * 1.1,
        0,
        w * 0.92,
        wallRatio * 2.2,
        d * 0.92
      );
    }
    enableShadowHierarchy(group, true, true);
  }
  group.position.set(proj.x, proj.y, proj.z);
}
