import * as THREE from 'three';
import {
  InteriorArchetype,
  InteriorFurnitureItem,
  InteriorRoomSpec,
  getInteriorArchetype,
  getInteriorRoomSpec,
} from '../engine/buildingInteriorSystem';
import { Building, NpcEntity } from '../model/worldModels';
import { glbAssetManager } from './glbAssetManager';

export interface InteriorSceneBundle {
  key: string;
  spec: InteriorRoomSpec;
  root: THREE.Group;
  hearthLight: THREE.PointLight;
  hemiLight: THREE.HemisphereLight;
  flameMeshes: THREE.Mesh[];
  windowPaneMaterials: THREE.MeshStandardMaterial[];
  doorPivot: THREE.Group | null;
  dispose: () => void;
}

// Shared procedural DataTextures (Node-safe, zero DOM canvas dependency)
let cachedPlankTex: THREE.DataTexture | null = null;
let cachedPlasterTex: THREE.DataTexture | null = null;
let cachedStoneFloorTex: THREE.DataTexture | null = null;

function createPlankDataTexture(): THREE.DataTexture {
  if (cachedPlankTex) return cachedPlankTex;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const plankRow = Math.floor(y / 16);
    const seamY = y % 16 === 0;
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const seamX = (x + plankRow * 23) % 32 === 0;
      const grain = Math.sin(x * 0.28 + plankRow * 2.1) * 9 + Math.sin(y * 1.4) * 4;
      const shade = seamY || seamX ? -42 : grain + ((plankRow % 2) * 8 - 4);
      data[idx] = Math.max(0, Math.min(255, 198 + shade));
      data[idx + 1] = Math.max(0, Math.min(255, 174 + shade));
      data[idx + 2] = Math.max(0, Math.min(255, 146 + shade));
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 3.5);
  tex.needsUpdate = true;
  cachedPlankTex = tex;
  return tex;
}

function createPlasterDataTexture(): THREE.DataTexture {
  if (cachedPlasterTex) return cachedPlasterTex;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const n =
        Math.sin(x * 0.45 + y * 0.31) * 7 +
        Math.cos(x * 0.9 - y * 0.65) * 5;
      const base = 228 + n;
      data[idx] = Math.max(0, Math.min(255, base));
      data[idx + 1] = Math.max(0, Math.min(255, base - 4));
      data[idx + 2] = Math.max(0, Math.min(255, base - 10));
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 1.5);
  tex.needsUpdate = true;
  cachedPlasterTex = tex;
  return tex;
}

function createStoneFloorDataTexture(): THREE.DataTexture {
  if (cachedStoneFloorTex) return cachedStoneFloorTex;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / 16);
    const mortarY = y % 16 === 0;
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const mortarX = (x + row * 8) % 16 === 0;
      const speck = Math.sin(x * 0.7 + y * 0.5) * 10 + ((row * 13 + x) % 7) * 2;
      const base = mortarY || mortarX ? 128 : 190 + speck;
      data[idx] = Math.max(0, Math.min(255, base));
      data[idx + 1] = Math.max(0, Math.min(255, base - 2));
      data[idx + 2] = Math.max(0, Math.min(255, base - 5));
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.needsUpdate = true;
  cachedStoneFloorTex = tex;
  return tex;
}

function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  castShadow = true,
  receiveShadow = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

function tryAddGlbStructureProp(
  parent: THREE.Group,
  assetId: 'crate' | 'barrel' | 'cauldron' | 'hay' | 'bench',
  targetMeters: number,
  scaleMode: 'HEIGHT' | 'FOOTPRINT'
): boolean {
  const clone = glbAssetManager.instantiateStructureGlbSync(
    assetId,
    scaleMode === 'HEIGHT'
      ? { fitMode: 'HEIGHT', targetHeight: targetMeters }
      : { fitMode: 'FOOTPRINT', targetWidth: targetMeters }
  );
  if (!clone) return false;
  clone.traverse((child: THREE.Object3D) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  parent.add(clone);
  return true;
}

function buildFurnitureGroup(
  item: InteriorFurnitureItem,
  archetype: InteriorArchetype,
  mats: {
    woodDark: THREE.MeshStandardMaterial;
    woodWarm: THREE.MeshStandardMaterial;
    stone: THREE.MeshStandardMaterial;
    iron: THREE.MeshStandardMaterial;
    fabricPrimary: THREE.MeshStandardMaterial;
    fabricAccent: THREE.MeshStandardMaterial;
    linen: THREE.MeshStandardMaterial;
    brass: THREE.MeshStandardMaterial;
    ember: THREE.MeshStandardMaterial;
    flame: THREE.MeshStandardMaterial;
    sack: THREE.MeshStandardMaterial;
    potion: THREE.MeshStandardMaterial;
  },
  ownedGeos: THREE.BufferGeometry[],
  flameMeshes: THREE.Mesh[]
): THREE.Group {
  const g = new THREE.Group();
  g.name = `interior_prop_${item.id}`;
  g.position.set(item.x, 0, item.z);
  g.rotation.y = item.rotY;

  const track = <T extends THREE.BufferGeometry>(geo: T): T => {
    ownedGeos.push(geo);
    return geo;
  };

  switch (item.kind) {
    case 'RUG': {
      addPart(g, track(new THREE.BoxGeometry(item.w, 0.025, item.d)), mats.fabricPrimary, 0, 0.015, 0, false, true);
      addPart(g, track(new THREE.BoxGeometry(item.w - 0.32, 0.03, item.d - 0.32)), mats.fabricAccent, 0, 0.018, 0, false, true);
      break;
    }
    case 'BED': {
      const w = item.w;
      const d = item.d;
      // Frame + headboard + 4 posts + mattress + blanket + pillow
      addPart(g, track(new THREE.BoxGeometry(w, 0.24, d)), mats.woodDark, 0, 0.28, 0);
      addPart(g, track(new THREE.BoxGeometry(0.14, 0.92, d)), mats.woodDark, -w * 0.5 + 0.07, 0.46, 0);
      addPart(g, track(new THREE.BoxGeometry(0.12, 0.56, d)), mats.woodDark, w * 0.5 - 0.06, 0.28, 0);
      addPart(g, track(new THREE.BoxGeometry(w - 0.24, 0.2, d - 0.16)), mats.linen, 0, 0.48, 0);
      addPart(g, track(new THREE.BoxGeometry(w * 0.64, 0.22, d - 0.12)), mats.fabricPrimary, w * 0.12, 0.5, 0);
      addPart(g, track(new THREE.BoxGeometry(0.42, 0.14, d * 0.58)), mats.linen, -w * 0.3, 0.62, 0);
      break;
    }
    case 'TABLE':
    case 'WORKBENCH':
    case 'APOTHECARY_DESK':
    case 'MAP_TABLE': {
      const h = item.kind === 'WORKBENCH' ? 0.88 : 0.78;
      addPart(g, track(new THREE.BoxGeometry(item.w, 0.1, item.d)), mats.woodWarm, 0, h, 0);
      const lx = item.w * 0.5 - 0.12;
      const lz = item.d * 0.5 - 0.12;
      const legGeo = track(new THREE.BoxGeometry(0.1, h - 0.05, 0.1));
      addPart(g, legGeo, mats.woodDark, -lx, (h - 0.05) * 0.5, -lz);
      addPart(g, legGeo, mats.woodDark, lx, (h - 0.05) * 0.5, -lz);
      addPart(g, legGeo, mats.woodDark, -lx, (h - 0.05) * 0.5, lz);
      addPart(g, legGeo, mats.woodDark, lx, (h - 0.05) * 0.5, lz);
      if (item.kind === 'MAP_TABLE') {
        addPart(g, track(new THREE.BoxGeometry(item.w * 0.76, 0.02, item.d * 0.74)), mats.linen, 0, h + 0.06, 0, false, true);
        addPart(g, track(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 8)), mats.brass, -0.5, h + 0.11, 0.25);
        addPart(g, track(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 8)), mats.fabricPrimary, 0.4, h + 0.11, -0.15);
      } else if (item.kind === 'APOTHECARY_DESK') {
        addPart(g, track(new THREE.CylinderGeometry(0.08, 0.1, 0.24, 8)), mats.potion, -0.45, h + 0.17, -0.1);
        addPart(g, track(new THREE.CylinderGeometry(0.06, 0.08, 0.2, 8)), mats.brass, 0.2, h + 0.15, 0.12);
        addPart(g, track(new THREE.BoxGeometry(0.36, 0.07, 0.28)), mats.fabricPrimary, 0.58, h + 0.09, -0.05);
      } else if (item.kind === 'TABLE') {
        // Candle & tableware accents
        addPart(g, track(new THREE.CylinderGeometry(0.15, 0.12, 0.04, 10)), mats.linen, -0.42, h + 0.07, 0.1);
        addPart(g, track(new THREE.CylinderGeometry(0.15, 0.12, 0.04, 10)), mats.linen, 0.42, h + 0.07, -0.1);
        addPart(g, track(new THREE.CylinderGeometry(0.04, 0.05, 0.18, 8)), mats.linen, 0, h + 0.14, 0);
        const candleFlame = addPart(g, track(new THREE.ConeGeometry(0.04, 0.12, 6)), mats.flame, 0, h + 0.28, 0, false, false);
        flameMeshes.push(candleFlame);
      } else {
        // Workbench tools & ingot bars
        addPart(g, track(new THREE.BoxGeometry(0.36, 0.08, 0.14)), mats.iron, -0.18, h + 0.09, -0.35);
        addPart(g, track(new THREE.BoxGeometry(0.28, 0.08, 0.14)), mats.brass, 0.16, h + 0.09, 0.28);
      }
      break;
    }
    case 'CHAIR': {
      addPart(g, track(new THREE.BoxGeometry(0.48, 0.07, 0.48)), mats.woodWarm, 0, 0.46, 0);
      addPart(g, track(new THREE.BoxGeometry(0.48, 0.52, 0.07)), mats.woodDark, 0, 0.74, -0.2);
      const legGeo = track(new THREE.BoxGeometry(0.06, 0.46, 0.06));
      addPart(g, legGeo, mats.woodDark, -0.19, 0.23, -0.19);
      addPart(g, legGeo, mats.woodDark, 0.19, 0.23, -0.19);
      addPart(g, legGeo, mats.woodDark, -0.19, 0.23, 0.19);
      addPart(g, legGeo, mats.woodDark, 0.19, 0.23, 0.19);
      break;
    }
    case 'BENCH': {
      if (!tryAddGlbStructureProp(g, 'bench', Math.max(item.w, item.d), 'FOOTPRINT')) {
        addPart(g, track(new THREE.BoxGeometry(item.w, 0.09, item.d)), mats.woodWarm, 0, 0.46, 0);
        addPart(g, track(new THREE.BoxGeometry(0.14, 0.44, item.d * 0.85)), mats.woodDark, -item.w * 0.36, 0.22, 0);
        addPart(g, track(new THREE.BoxGeometry(0.14, 0.44, item.d * 0.85)), mats.woodDark, item.w * 0.36, 0.22, 0);
      }
      break;
    }
    case 'HEARTH': {
      const w = item.w;
      const d = item.d;
      addPart(g, track(new THREE.BoxGeometry(w, 0.28, d)), mats.stone, 0, 0.14, 0);
      addPart(g, track(new THREE.BoxGeometry(0.36, 1.45, d * 0.92)), mats.stone, -w * 0.5 + 0.18, 0.88, 0);
      addPart(g, track(new THREE.BoxGeometry(0.36, 1.45, d * 0.92)), mats.stone, w * 0.5 - 0.18, 0.88, 0);
      addPart(g, track(new THREE.BoxGeometry(w, 0.26, d * 0.98)), mats.woodDark, 0, 1.65, 0);
      addPart(g, track(new THREE.BoxGeometry(w * 0.68, 2.05, d * 0.72)), mats.stone, 0, 2.75, -d * 0.08);
      // Glowing logs & animated flame
      addPart(g, track(new THREE.CylinderGeometry(0.08, 0.09, 0.78, 8)), mats.woodDark, 0, 0.34, 0.06).rotation.z = Math.PI / 2;
      addPart(g, track(new THREE.BoxGeometry(w * 0.42, 0.14, 0.42)), mats.ember, 0, 0.32, 0.04, false, false);
      const flame = addPart(g, track(new THREE.ConeGeometry(0.24, 0.62, 7)), mats.flame, 0, 0.66, 0.06, false, false);
      flameMeshes.push(flame);
      break;
    }
    case 'FORGE': {
      const w = item.w;
      const d = item.d;
      addPart(g, track(new THREE.BoxGeometry(w, 0.92, d)), mats.stone, 0, 0.46, 0);
      addPart(g, track(new THREE.BoxGeometry(w * 0.62, 0.18, d * 0.58)), mats.ember, 0, 0.96, 0.06, false, false);
      // Overhead brick chimney hood
      addPart(g, track(new THREE.CylinderGeometry(0.55, 1.15, 1.55, 4)), mats.stone, 0, 2.38, -0.05).rotation.y = Math.PI / 4;
      addPart(g, track(new THREE.BoxGeometry(0.85, 1.4, 0.85)), mats.stone, 0, 3.55, -0.08);
      const forgeFlame = addPart(g, track(new THREE.ConeGeometry(0.34, 0.85, 7)), mats.flame, 0, 1.38, 0.06, false, false);
      flameMeshes.push(forgeFlame);
      break;
    }
    case 'ANVIL': {
      // Heavy oak stump + sculpted iron anvil
      addPart(g, track(new THREE.CylinderGeometry(0.36, 0.42, 0.54, 10)), mats.woodDark, 0, 0.27, 0);
      addPart(g, track(new THREE.BoxGeometry(0.46, 0.14, 0.3)), mats.iron, 0, 0.6, 0);
      addPart(g, track(new THREE.BoxGeometry(0.28, 0.18, 0.2)), mats.iron, 0, 0.74, 0);
      addPart(g, track(new THREE.BoxGeometry(0.74, 0.16, 0.3)), mats.iron, 0.04, 0.88, 0);
      const horn = addPart(g, track(new THREE.ConeGeometry(0.11, 0.34, 8)), mats.iron, -0.46, 0.88, 0);
      horn.rotation.z = Math.PI / 2;
      break;
    }
    case 'QUENCH_BARREL':
    case 'BARREL': {
      if (!tryAddGlbStructureProp(g, 'barrel', 0.94, 'HEIGHT')) {
        addPart(g, track(new THREE.CylinderGeometry(0.34, 0.32, 0.88, 12)), mats.woodWarm, 0, 0.44, 0);
        addPart(g, track(new THREE.TorusGeometry(0.345, 0.025, 6, 14)), mats.iron, 0, 0.24, 0).rotation.x = Math.PI / 2;
        addPart(g, track(new THREE.TorusGeometry(0.345, 0.025, 6, 14)), mats.iron, 0, 0.66, 0).rotation.x = Math.PI / 2;
      }
      if (item.kind === 'QUENCH_BARREL') {
        addPart(g, track(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 12)), mats.potion, 0, 0.84, 0, false, true);
      }
      break;
    }
    case 'CRATE': {
      if (!tryAddGlbStructureProp(g, 'crate', 0.88, 'HEIGHT')) {
        addPart(g, track(new THREE.BoxGeometry(0.84, 0.78, 0.84)), mats.woodWarm, 0, 0.39, 0);
        addPart(g, track(new THREE.BoxGeometry(0.88, 0.1, 0.88)), mats.woodDark, 0, 0.74, 0);
      }
      break;
    }
    case 'CAULDRON': {
      if (!tryAddGlbStructureProp(g, 'cauldron', 0.96, 'HEIGHT')) {
        addPart(g, track(new THREE.SphereGeometry(0.42, 12, 10)), mats.iron, 0, 0.48, 0);
        addPart(g, track(new THREE.CylinderGeometry(0.38, 0.38, 0.08, 12)), mats.potion, 0, 0.78, 0, false, false);
      }
      const glow = addPart(g, track(new THREE.ConeGeometry(0.18, 0.34, 6)), mats.flame, 0, 0.16, 0, false, false);
      flameMeshes.push(glow);
      break;
    }
    case 'HAY_BALE': {
      if (!tryAddGlbStructureProp(g, 'hay', 1.55, 'FOOTPRINT')) {
        addPart(g, track(new THREE.BoxGeometry(item.w * 0.85, 0.82, item.d * 0.8)), mats.sack, 0, 0.41, 0);
      }
      break;
    }
    case 'GRAIN_SACK': {
      const sackGeo = track(new THREE.SphereGeometry(0.36, 10, 8));
      const s1 = addPart(g, sackGeo, mats.sack, -0.24, 0.38, -0.1);
      s1.scale.set(0.95, 1.25, 0.95);
      const s2 = addPart(g, sackGeo, mats.sack, 0.28, 0.36, 0.14);
      s2.scale.set(0.9, 1.15, 0.9);
      const s3 = addPart(g, sackGeo, mats.sack, 0.02, 0.72, -0.02);
      s3.scale.set(0.82, 1.0, 0.82);
      break;
    }
    case 'WARDROBE': {
      addPart(g, track(new THREE.BoxGeometry(item.w, 2.05, item.d)), mats.woodDark, 0, 1.025, 0);
      addPart(g, track(new THREE.BoxGeometry(item.w + 0.08, 0.12, item.d + 0.08)), mats.woodWarm, 0, 2.08, 0);
      addPart(g, track(new THREE.BoxGeometry(0.05, 0.2, 0.05)), mats.brass, -0.1, 1.05, item.d * 0.5 + 0.02);
      addPart(g, track(new THREE.BoxGeometry(0.05, 0.2, 0.05)), mats.brass, 0.1, 1.05, item.d * 0.5 + 0.02);
      break;
    }
    case 'SHELF': {
      addPart(g, track(new THREE.BoxGeometry(item.w, 1.85, 0.1)), mats.woodDark, 0, 0.925, -item.d * 0.5 + 0.05);
      for (const sy of [0.35, 0.92, 1.48]) {
        addPart(g, track(new THREE.BoxGeometry(item.w, 0.07, item.d)), mats.woodWarm, 0, sy, 0);
        // Books, jars, or goods on shelf
        addPart(g, track(new THREE.BoxGeometry(0.28, 0.26, 0.24)), mats.fabricPrimary, -item.w * 0.28, sy + 0.16, 0.02);
        addPart(g, track(new THREE.CylinderGeometry(0.08, 0.1, 0.26, 8)), mats.brass, 0.06, sy + 0.16, 0.02);
        addPart(g, track(new THREE.BoxGeometry(0.32, 0.24, 0.24)), mats.fabricAccent, item.w * 0.26, sy + 0.15, 0.02);
      }
      break;
    }
    case 'MARKET_COUNTER':
    case 'TAVERN_BAR': {
      addPart(g, track(new THREE.BoxGeometry(item.w, 0.96, item.d * 0.85)), mats.woodDark, 0, 0.48, 0);
      addPart(g, track(new THREE.BoxGeometry(item.w + 0.12, 0.12, item.d)), mats.woodWarm, 0, 1.0, 0);
      // Display goods or mugs on counter
      addPart(g, track(new THREE.CylinderGeometry(0.11, 0.12, 0.2, 8)), mats.brass, -item.w * 0.3, 1.16, 0);
      addPart(g, track(new THREE.BoxGeometry(0.45, 0.18, 0.32)), mats.sack, 0.12, 1.15, 0.05);
      addPart(g, track(new THREE.CylinderGeometry(0.08, 0.09, 0.18, 8)), mats.fabricAccent, item.w * 0.32, 1.15, -0.05);
      break;
    }
    case 'CHEST': {
      addPart(g, track(new THREE.BoxGeometry(item.w, 0.56, item.d)), mats.woodDark, 0, 0.28, 0);
      addPart(g, track(new THREE.BoxGeometry(item.w + 0.04, 0.16, item.d + 0.04)), mats.woodWarm, 0, 0.62, 0);
      addPart(g, track(new THREE.BoxGeometry(0.16, 0.18, 0.06)), mats.brass, 0, 0.52, item.d * 0.5 + 0.03);
      break;
    }
    case 'WEAPON_RACK':
    case 'TOOL_RACK': {
      addPart(g, track(new THREE.BoxGeometry(item.w, 0.12, 0.36)), mats.woodDark, 0, 0.06, 0);
      addPart(g, track(new THREE.BoxGeometry(0.1, 1.55, 0.12)), mats.woodDark, -item.w * 0.42, 0.78, 0);
      addPart(g, track(new THREE.BoxGeometry(0.1, 1.55, 0.12)), mats.woodDark, item.w * 0.42, 0.78, 0);
      addPart(g, track(new THREE.BoxGeometry(item.w, 0.09, 0.12)), mats.woodWarm, 0, 1.38, 0);
      // Display iron blades/tools on rack
      for (const ox of [-0.45, 0, 0.45]) {
        addPart(g, track(new THREE.CylinderGeometry(0.03, 0.03, 1.25, 6)), mats.woodWarm, ox, 0.78, 0.08);
        addPart(g, track(new THREE.BoxGeometry(0.18, 0.24, 0.05)), mats.iron, ox, 1.28, 0.08);
      }
      break;
    }
  }

  // Subtle decorative distinction for archetype without adding draw call bloat
  if (archetype === 'INN_TAVERN' && item.kind === 'TAVERN_BAR') {
    const mug = addPart(g, track(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 8)), mats.brass, -0.45, 1.13, 0.18);
    mug.castShadow = false;
  }

  return g;
}

export function buildInteriorSceneBundle(
  bld: Building,
  npcs: NpcEntity[],
  isNight: boolean
): InteriorSceneBundle {
  const archetype = getInteriorArchetype(bld, npcs);
  const spec = getInteriorRoomSpec(archetype);
  const key = `${bld.id}|${archetype}|${bld.level}`;

  const root = new THREE.Group();
  root.name = `interior_room_${bld.id}`;

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const flameMeshes: THREE.Mesh[] = [];
  const windowPaneMaterials: THREE.MeshStandardMaterial[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };

  const useStoneFloor =
    archetype === 'BLACKSMITH_FORGE' || archetype === 'VILLAGE_HALL';
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: spec.floorHex,
      map: useStoneFloor ? createStoneFloorDataTexture() : createPlankDataTexture(),
      roughness: useStoneFloor ? 0.88 : 0.78,
      metalness: 0.04,
    })
  );
  const wallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: spec.wallHex,
      map: createPlasterDataTexture(),
      roughness: 0.9,
      metalness: 0.02,
    })
  );
  const ceilingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: spec.trimHex,
      map: createPlankDataTexture(),
      roughness: 0.88,
      metalness: 0.02,
    })
  );
  const woodDark = trackMat(
    new THREE.MeshStandardMaterial({
      color: spec.trimHex,
      roughness: 0.82,
      metalness: 0.04,
    })
  );
  const woodWarm = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9c6e42,
      roughness: 0.72,
      metalness: 0.04,
    })
  );
  const stone = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x76746e,
      map: createStoneFloorDataTexture(),
      roughness: 0.92,
      metalness: 0.04,
    })
  );
  const iron = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x454a52,
      roughness: 0.36,
      metalness: 0.82,
    })
  );
  const brass = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9ad5b,
      roughness: 0.28,
      metalness: 0.84,
    })
  );
  const fabricPrimary = trackMat(
    new THREE.MeshStandardMaterial({
      color:
        archetype === 'INN_TAVERN'
          ? 0x8f332c
          : archetype === 'HERBAL_CLINIC'
            ? 0x3b7858
            : archetype === 'VILLAGE_HALL'
              ? 0x2f4d78
              : 0x964b34,
      roughness: 0.92,
      metalness: 0.0,
    })
  );
  const fabricAccent = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9ad5b,
      roughness: 0.86,
      metalness: 0.06,
    })
  );
  const linen = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xebe3d3,
      roughness: 0.9,
      metalness: 0.0,
    })
  );
  const ember = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8f240e,
      emissive: 0xff4d14,
      emissiveIntensity: 1.5,
      roughness: 0.8,
    })
  );
  const flame = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffd26a,
      emissive: 0xff8424,
      emissiveIntensity: 2.1,
      roughness: 0.4,
    })
  );
  const sack = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2a46d,
      roughness: 0.94,
      metalness: 0.0,
    })
  );
  const potion = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x42b898,
      emissive: 0x1b6e5c,
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.1,
    })
  );

  const halfW = spec.width * 0.5;
  const halfD = spec.depth * 0.5;
  const H = spec.height;
  const wallT = 0.24;

  // Floor & Ceiling
  const floor = addPart(root, trackGeo(new THREE.PlaneGeometry(spec.width, spec.depth)), floorMat, 0, 0, 0, false, true);
  floor.rotation.x = -Math.PI / 2;

  const ceiling = addPart(root, trackGeo(new THREE.PlaneGeometry(spec.width, spec.depth)), ceilingMat, 0, H, 0, false, false);
  ceiling.rotation.x = Math.PI / 2;

  // Exposed timber ceiling beams & corner pillars for rich architectural silhouette
  const beamGeo = trackGeo(new THREE.BoxGeometry(spec.width - 0.1, 0.2, 0.22));
  for (const bz of [-halfD * 0.55, 0, halfD * 0.55]) {
    addPart(root, beamGeo, woodDark, 0, H - 0.1, bz, false, true);
  }
  const pillarGeo = trackGeo(new THREE.BoxGeometry(0.24, H, 0.24));
  for (const px of [-halfW + 0.12, halfW - 0.12]) {
    for (const pz of [-halfD + 0.12, halfD - 0.12]) {
      addPart(root, pillarGeo, woodDark, px, H * 0.5, pz, true, true);
    }
  }

  // North, East, West solid walls
  addPart(root, trackGeo(new THREE.BoxGeometry(spec.width, H, wallT)), wallMat, 0, H * 0.5, -halfD - wallT * 0.5, false, true);
  addPart(root, trackGeo(new THREE.BoxGeometry(wallT, H, spec.depth)), wallMat, halfW + wallT * 0.5, H * 0.5, 0, false, true);
  addPart(root, trackGeo(new THREE.BoxGeometry(wallT, H, spec.depth)), wallMat, -halfW - wallT * 0.5, H * 0.5, 0, false, true);

  // South wall split cleanly around the exit doorway
  const doorW = spec.exitDoor.width;
  const doorH = 2.35;
  const sideWallW = Math.max(0.5, (spec.width - doorW) * 0.5);
  addPart(root, trackGeo(new THREE.BoxGeometry(sideWallW, H, wallT)), wallMat, -(doorW * 0.5 + sideWallW * 0.5), H * 0.5, halfD + wallT * 0.5, false, true);
  addPart(root, trackGeo(new THREE.BoxGeometry(sideWallW, H, wallT)), wallMat, doorW * 0.5 + sideWallW * 0.5, H * 0.5, halfD + wallT * 0.5, false, true);
  addPart(root, trackGeo(new THREE.BoxGeometry(doorW, H - doorH, wallT)), wallMat, 0, doorH + (H - doorH) * 0.5, halfD + wallT * 0.5, false, true);

  // Wooden door frame, threshold mat & hinged exit door
  addPart(root, trackGeo(new THREE.BoxGeometry(0.14, doorH, 0.3)), woodDark, -doorW * 0.5, doorH * 0.5, halfD);
  addPart(root, trackGeo(new THREE.BoxGeometry(0.14, doorH, 0.3)), woodDark, doorW * 0.5, doorH * 0.5, halfD);
  addPart(root, trackGeo(new THREE.BoxGeometry(doorW + 0.28, 0.16, 0.32)), woodDark, 0, doorH + 0.04, halfD);
  addPart(root, trackGeo(new THREE.BoxGeometry(doorW * 0.9, 0.025, 0.72)), fabricAccent, 0, 0.015, halfD - 0.52, false, true);

  const doorPivot = new THREE.Group();
  doorPivot.position.set(-doorW * 0.5 + 0.07, 0, halfD - 0.04);
  const leafW = doorW - 0.14;
  addPart(doorPivot, trackGeo(new THREE.BoxGeometry(leafW, doorH - 0.06, 0.09)), woodWarm, leafW * 0.5, (doorH - 0.06) * 0.5, 0);
  addPart(doorPivot, trackGeo(new THREE.BoxGeometry(leafW - 0.08, 0.1, 0.12)), woodDark, leafW * 0.5, 0.55, 0);
  addPart(doorPivot, trackGeo(new THREE.BoxGeometry(leafW - 0.08, 0.1, 0.12)), woodDark, leafW * 0.5, 1.65, 0);
  addPart(doorPivot, trackGeo(new THREE.SphereGeometry(0.065, 8, 8)), brass, leafW - 0.2, 1.08, -0.08);
  root.add(doorPivot);

  // Baseboard trim along walls
  addPart(root, trackGeo(new THREE.BoxGeometry(spec.width, 0.18, 0.08)), woodDark, 0, 0.09, -halfD + 0.04, false, true);
  addPart(root, trackGeo(new THREE.BoxGeometry(0.08, 0.18, spec.depth)), woodDark, -halfW + 0.04, 0.09, 0, false, true);
  addPart(root, trackGeo(new THREE.BoxGeometry(0.08, 0.18, spec.depth)), woodDark, halfW - 0.04, 0.09, 0, false, true);

  // Framed windows reflecting outdoor daylight / night sky
  for (const win of spec.windows) {
    const wg = new THREE.Group();
    const paneMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isNight ? 0x263959 : 0xcce8ff,
        emissive: isNight ? 0x182640 : 0xffe4b3,
        emissiveIntensity: isNight ? 0.45 : 0.85,
        roughness: 0.2,
      })
    );
    windowPaneMaterials.push(paneMat);
    addPart(wg, trackGeo(new THREE.BoxGeometry(1.18, 1.05, 0.06)), paneMat, 0, 0, 0, false, false);
    addPart(wg, trackGeo(new THREE.BoxGeometry(1.32, 0.1, 0.12)), woodDark, 0, 0.55, 0.02);
    addPart(wg, trackGeo(new THREE.BoxGeometry(1.32, 0.12, 0.16)), woodDark, 0, -0.55, 0.04);
    addPart(wg, trackGeo(new THREE.BoxGeometry(0.1, 1.15, 0.12)), woodDark, -0.61, 0, 0.02);
    addPart(wg, trackGeo(new THREE.BoxGeometry(0.1, 1.15, 0.12)), woodDark, 0.61, 0, 0.02);
    addPart(wg, trackGeo(new THREE.BoxGeometry(0.06, 1.05, 0.08)), woodDark, 0, 0, 0.03);
    addPart(wg, trackGeo(new THREE.BoxGeometry(1.18, 0.06, 0.08)), woodDark, 0, 0, 0.03);

    if (win.side === 'NORTH') {
      wg.position.set(win.offset, win.y, -halfD + 0.04);
    } else if (win.side === 'EAST') {
      wg.position.set(halfW - 0.04, win.y, win.offset);
      wg.rotation.y = -Math.PI / 2;
    } else {
      wg.position.set(-halfW + 0.04, win.y, win.offset);
      wg.rotation.y = Math.PI / 2;
    }
    root.add(wg);
  }

  // Hanging brass ceiling chandelier/lantern
  const lantern = new THREE.Group();
  lantern.position.set(0, H - 0.68, -0.35);
  addPart(lantern, trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 6)), iron, 0, 0.35, 0, false, false);
  addPart(lantern, trackGeo(new THREE.TorusGeometry(0.28, 0.03, 6, 14)), brass, 0, 0, 0, false, false).rotation.x = Math.PI / 2;
  const lampCore = addPart(lantern, trackGeo(new THREE.SphereGeometry(0.12, 8, 8)), flame, 0, -0.06, 0, false, false);
  flameMeshes.push(lampCore);
  root.add(lantern);

  // Furniture props
  const propMats = {
    woodDark,
    woodWarm,
    stone,
    iron,
    fabricPrimary,
    fabricAccent,
    linen,
    brass,
    ember,
    flame,
    sack,
    potion,
  };
  for (const item of spec.furniture) {
    const fg = buildFurnitureGroup(item, archetype, propMats, ownedGeos, flameMeshes);
    root.add(fg);
  }

  // Mobile-safe warm interior lighting (1 HemisphereLight + 1 local PointLight, zero extra shadow maps)
  const hemiLight = new THREE.HemisphereLight(0xffebd0, spec.ambientHex, isNight ? 0.72 : 1.05);
  hemiLight.position.set(0, H - 0.2, 0);
  root.add(hemiLight);

  const hearthLight = new THREE.PointLight(spec.hearthLightHex, 2.6, 15, 1.4);
  hearthLight.position.set(0, H - 0.9, -0.8);
  hearthLight.castShadow = false;
  root.add(hearthLight);

  const dispose = () => {
    for (const g of ownedGeos) g.dispose();
    for (const m of ownedMats) m.dispose();
    root.clear();
  };

  return {
    key,
    spec,
    root,
    hearthLight,
    hemiLight,
    flameMeshes,
    windowPaneMaterials,
    doorPivot,
    dispose,
  };
}
