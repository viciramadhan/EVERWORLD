import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import {
  STRUCTURE_ASSET_CATALOG,
  VILLAGE_ENVIRONMENT_PROPS,
} from '../src/assets/assetManifests';
import { TerrainEngine } from '../src/engine/terrainEngine';
import { WorldSimulationFactory } from '../src/engine/worldSimulationFactory';
import { glbAssetManager } from '../src/gl/glbAssetManager';
import {
  buildBuildingGroup,
  buildResourceNodeGroup,
  canBuildNodeWithGlb,
} from '../src/gl/worldBuilders';
import {
  BUILDING_TYPE_META,
  Building,
  BuildingType,
  ResourceNode,
  ResourceNodeType,
} from '../src/model/worldModels';

const ROOT_DIR = process.cwd();

test('all 57 curated village, envkit, and expansion GLB files exist on disk with valid glTF 2.0 headers and meshes', () => {
  assert.equal(STRUCTURE_ASSET_CATALOG.length, 57);

  const ids = new Set<string>();
  for (const entry of STRUCTURE_ASSET_CATALOG) {
    assert.ok(!ids.has(entry.id), `Duplicate structure asset id: ${entry.id}`);
    ids.add(entry.id);

    const diskPath = path.join(ROOT_DIR, 'public', entry.file.replace(/^\//, ''));
    assert.ok(fs.existsSync(diskPath), `Missing structure GLB: ${diskPath}`);
    const buf = fs.readFileSync(diskPath);
    assert.ok(buf.length > 512, `GLB too small (${buf.length} bytes): ${entry.file}`);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'glTF', `Invalid glTF header: ${entry.file}`);

    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
      asset?: { version?: string };
      meshes?: unknown[];
      nodes?: Array<{ name?: string }>;
      images?: Array<{ uri?: string }>;
    };
    assert.equal(gltf.asset?.version, '2.0', `Expected glTF 2.0 in ${entry.file}`);
    assert.ok((gltf.meshes?.length ?? 0) >= 1, `Expected >= 1 mesh in ${entry.file}`);

    for (const img of gltf.images ?? []) {
      if (img.uri && !img.uri.startsWith('data:')) {
        const texPath = path.resolve(path.dirname(diskPath), img.uri);
        assert.ok(
          fs.existsSync(texPath),
          `Missing external texture "${img.uri}" referenced by ${entry.file} (expected at ${texPath})`
        );
      }
    }

    if (entry.id === 'mill') {
      const nodeNames = (gltf.nodes ?? []).map((n) => n.name);
      assert.ok(nodeNames.includes('Mill_Blades'), 'Expected Mill_Blades node inside mill.glb');
    }
  }

  // Ensure raw source libraries stay outside public/ to keep Vite/Android bundles lean
  assert.equal(
    fs.existsSync(path.join(ROOT_DIR, 'public/assets/models/newzippack')),
    false,
    'Raw source library public/assets/models/newzippack must stay outside public/'
  );
  assert.equal(
    fs.existsSync(path.join(ROOT_DIR, 'public/assets/models/assetglb')),
    false,
    'Duplicate raw pack public/assets/models/assetglb must stay outside public/'
  );
});

test('all 18 BuildingTypes and CAVE_ENTRANCE build cleanly with shadows and telemetry tracks structure catalog', () => {
  const telemetry = glbAssetManager.getTelemetry();
  assert.ok(
    telemetry.totalCatalogGlbs >= STRUCTURE_ASSET_CATALOG.length + 34,
    `Expected telemetry catalog to include all 36 structure GLBs, got ${telemetry.totalCatalogGlbs}`
  );

  const allTypes = Object.values(BuildingType);
  assert.ok(allTypes.length >= 16);

  for (const type of allTypes) {
    const bld: Building = {
      id: `test_${type.toLowerCase()}`,
      type,
      name: `Test ${type}`,
      x: 18,
      z: 0,
      y: TerrainEngine.getHeight(18, 0),
      regionId: 'reg_everdale',
      rotationDeg: 0,
      condition: 100,
      needsRepair: false,
      isRepaired: false,
      level: 1,
      ownerNpcIds: [],
      isPlayerBuilt: false,
      builtByArchitect: false,
      hasInterior: true,
      furniture: [],
    };

    const dayGroup = buildBuildingGroup(bld, false, false, true);
    const nightGroup = buildBuildingGroup(bld, true, true, true);
    assert.ok(dayGroup.children.length > 0, `Empty group for ${type}`);
    assert.ok(nightGroup.children.length > 0, `Empty night group for ${type}`);

    let shadowCasterCount = 0;
    dayGroup.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.castShadow) shadowCasterCount++;
    });
    assert.ok(shadowCasterCount > 0, `Expected shadow-casting meshes for ${type}`);
  }

  const caveNode: ResourceNode = {
    id: 'test_cave_1',
    type: ResourceNodeType.CAVE_ENTRANCE,
    x: 52,
    z: -16,
    y: TerrainEngine.getHeight(52, -16),
    remaining: 100,
    respawnTimer: 0,
    scale: 1.0,
  };
  assert.equal(canBuildNodeWithGlb(caveNode), false);
  const caveGroup = buildResourceNodeGroup(caveNode, true);
  assert.ok(caveGroup.children.length > 0, 'Expected cave group children');
});

test('VILLAGE_ENVIRONMENT_PROPS sit on valid terrain or water elevations clear of starter buildings', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const validIds = new Set(STRUCTURE_ASSET_CATALOG.map((s) => s.id));

  for (const prop of VILLAGE_ENVIRONMENT_PROPS) {
    assert.ok(validIds.has(prop.assetId), `Unknown structure assetId ${prop.assetId} on ${prop.id}`);
    const h = TerrainEngine.getHeight(prop.x, prop.z);

    if (prop.onWater) {
      assert.ok(
        h < TerrainEngine.WATER_LEVEL + 0.15,
        `Water prop ${prop.id} at (${prop.x}, ${prop.z}) should be in/at river or lake (h=${h.toFixed(2)}, water=${TerrainEngine.WATER_LEVEL})`
      );
    } else {
      assert.ok(
        h > TerrainEngine.WATER_LEVEL + 0.1,
        `Land prop ${prop.id} at (${prop.x}, ${prop.z}) submerged (h=${h.toFixed(2)})`
      );
      // Ensure land props do not overlap starter building collision boxes
      for (const bld of world.buildings) {
        const meta = BUILDING_TYPE_META[bld.type];
        const halfW = meta.width * 0.5 + 0.35;
        const halfD = meta.depth * 0.5 + 0.35;
        const inside =
          Math.abs(prop.x - bld.x) < halfW && Math.abs(prop.z - bld.z) < halfD;
        assert.equal(
          inside,
          false,
          `Prop ${prop.id} at (${prop.x}, ${prop.z}) overlaps building ${bld.id} at (${bld.x}, ${bld.z})`
        );
      }
    }
  }
});
