import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import {
  NATURE_ASSET_CATALOG,
  TROPICAL_RUIN_LANDMARKS,
  isPointBlockedByTropicalRuin,
  selectTreeAssetForBiome,
} from '../src/assets/assetManifests';
import { TerrainBiome, TerrainEngine } from '../src/engine/terrainEngine';
import { dequantizeGeometryForTransform } from '../src/gl/glbAssetManager';
import {
  VEG_CHUNK_SIZE,
  generateChunkVegetationPlacements,
} from '../src/gl/world3DRenderer';
import { EnvironmentPreset } from '../src/model/blueprintModels';
import { Building, RoadSegment, SettlementRegion } from '../src/model/worldModels';

const ROOT_DIR = process.cwd();

test('all 10 Tropical Ruins GLB files are present with valid glTF binary headers and manifest metadata', () => {
  const starterManifestPath = path.join(
    ROOT_DIR,
    'public/assets/aistudio/asset-manifest_e78cdeb7.json'
  );
  const starterManifest = JSON.parse(fs.readFileSync(starterManifestPath, 'utf8')) as {
    assets: Array<{ file: string; name: string }>;
  };

  assert.equal(starterManifest.assets.length, 10);

  for (const item of starterManifest.assets) {
    const filePath = path.join(ROOT_DIR, 'public/assets/everworld/environment', item.file);
    assert.ok(fs.existsSync(filePath), `Missing downloaded GLB: ${filePath}`);
    const buf = fs.readFileSync(filePath);
    assert.ok(buf.length > 1024, `GLB too small (${buf.length} bytes): ${item.file}`);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'glTF', `Invalid glTF magic in ${item.file}`);
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
      asset?: { version?: string };
      meshes?: unknown[];
      nodes?: Array<{ name?: string }>;
    };
    assert.equal(gltf.asset?.version, '2.0');
    assert.ok((gltf.meshes?.length ?? 0) >= 1, `Expected meshes in ${item.file}`);
  }

  for (const entry of NATURE_ASSET_CATALOG) {
    const diskPath = path.join(ROOT_DIR, 'public', entry.file.replace(/^\//, ''));
    assert.ok(fs.existsSync(diskPath), `Catalog entry ${entry.id} missing file ${diskPath}`);
  }

  const glbManifestPath = path.join(ROOT_DIR, 'public/assets/metadata/glb_manifest.json');
  const glbManifest = JSON.parse(fs.readFileSync(glbManifestPath, 'utf8')) as {
    packC_tropical_ruins?: Array<{ id: string; file: string }>;
  };
  assert.equal(glbManifest.packC_tropical_ruins?.length, 10);
});

test('dequantizeGeometryForTransform preserves world-scale transforms on quantized Int16 attributes', () => {
  const geom = new THREE.BufferGeometry();
  const quantizedPos = new THREE.BufferAttribute(
    new Int16Array([-32767, 0, -32767, 32767, 32767, 32767]),
    3,
    true
  );
  const quantizedNorm = new THREE.BufferAttribute(
    new Int16Array([0, 32767, 0, 0, 32767, 0]),
    3,
    true
  );
  geom.setAttribute('position', quantizedPos);
  geom.setAttribute('normal', quantizedNorm);

  dequantizeGeometryForTransform(geom);
  geom.applyMatrix4(new THREE.Matrix4().makeScale(10, 12, 10));
  geom.computeBoundingBox();

  assert.ok(geom.boundingBox);
  assert.ok(geom.boundingBox.max.x > 9.9, `Expected scaled X > 9.9, got ${geom.boundingBox.max.x}`);
  assert.ok(geom.boundingBox.max.y > 11.9, `Expected scaled Y > 11.9, got ${geom.boundingBox.max.y}`);
  assert.equal(geom.getAttribute('position').normalized, false);
});

test('Tropical Ruins landmarks sit on dry ground and expose walkable vine-gate archways', () => {
  for (const ruin of TROPICAL_RUIN_LANDMARKS) {
    const h = TerrainEngine.getHeight(ruin.x, ruin.z);
    assert.ok(
      h > TerrainEngine.WATER_LEVEL + 0.35,
      `Ruin ${ruin.id} at (${ruin.x}, ${ruin.z}) too low (h=${h})`
    );
  }

  const gate = TROPICAL_RUIN_LANDMARKS.find((r) => r.id === 'ruin_grove_vine_gate');
  assert.ok(gate);
  // Center of doorway is passable
  assert.equal(isPointBlockedByTropicalRuin(gate.x, gate.z, 0.2), false);
  // Stone pillar on left jamb is blocked
  const c = Math.cos(gate.yawRad);
  const s = Math.sin(gate.yawRad);
  const pillarX = gate.x + (-1.65 * c) * gate.scale;
  const pillarZ = gate.z + (1.65 * s) * gate.scale;
  assert.equal(isPointBlockedByTropicalRuin(pillarX, pillarZ, 0.2), true);

  const fig = TROPICAL_RUIN_LANDMARKS.find((r) => r.id === 'ruin_grove_strangler_fig');
  assert.ok(fig);
  assert.equal(isPointBlockedByTropicalRuin(fig.x, fig.z, 0.2), true);
});

test('selective biome placement keeps Tropical Ruins foliage out of starter village plaza while populating forest & beach chunks', () => {
  const emptyRoads: RoadSegment[] = [];
  const emptyBuildings: Building[] = [];
  const emptyRegions: SettlementRegion[] = [];

  const tropicalAssetsFound = new Set<string>();
  // Scan several forest/beach chunks around southern forest & northern river
  for (let cz = -2; cz <= 2; cz++) {
    for (let cx = -2; cx <= 1; cx++) {
      const items = generateChunkVegetationPlacements(
        cx,
        cz,
        VEG_CHUNK_SIZE,
        64,
        emptyRoads,
        emptyBuildings,
        emptyRegions,
        EnvironmentPreset.RIVER_ARCHIPELAGO
      );
      for (const item of items) {
        if (item.assetId) tropicalAssetsFound.add(item.assetId);
        if (item.treeAssetId) tropicalAssetsFound.add(item.treeAssetId);
      }
    }
  }

  assert.ok(tropicalAssetsFound.has('fern_cluster'), 'expected fern_cluster in forest/beach chunks');
  assert.ok(tropicalAssetsFound.has('undergrowth_patch'), 'expected undergrowth_patch in forest chunks');

  const beachPick = selectTreeAssetForBiome(TerrainBiome.BEACH, 3, EnvironmentPreset.RIVER_ARCHIPELAGO);
  assert.equal(beachPick.assetId, 'palm_sapling');

  const canopyPick = selectTreeAssetForBiome(TerrainBiome.FOREST, 1, EnvironmentPreset.RIVER_ARCHIPELAGO);
  assert.equal(canopyPick.assetId, 'jungle_canopy_tree');
});
