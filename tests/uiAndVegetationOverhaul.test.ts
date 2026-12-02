import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import { NATURE_ASSET_CATALOG, selectTreeAssetForBiome } from '../src/assets/assetManifests';
import { TerrainBiome, TerrainEngine } from '../src/engine/terrainEngine';
import {
  OrganicTreeStyle,
  buildOrganicProceduralTreeGroup,
  createOrganicBioBushGeometry,
  createOrganicBioConiferCanopyGeometry,
  createOrganicBioDeciduousCanopyGeometry,
  createOrganicBioSproutGeometry,
  createOrganicBioTrunkGeometry,
} from '../src/gl/organicTreeBuilder';
import { normalizeGlbMaterial } from '../src/gl/glbAssetManager';
import { buildLandmarksGroup, buildResourceNodeGroup } from '../src/gl/worldBuilders';
import { generateChunkVegetationPlacements } from '../src/gl/world3DRenderer';
import { WorldSimulationFactory } from '../src/engine/worldSimulationFactory';
import { EnvironmentPreset, createDefaultWorldConfig } from '../src/model/blueprintModels';
import { PlantLifecycleStage } from '../src/model/lifeModels';
import { ResourceNodeType, WorldSheet } from '../src/model/worldModels';

function countConeMeshes(root: THREE.Object3D): number {
  let cones = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry?.type === 'ConeGeometry') {
        cones++;
      }
    }
  });
  return cones;
}

function countAllMeshes(root: THREE.Object3D): number {
  let count = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) count++;
  });
  return count;
}

test('Organic procedural trees contain zero ConeGeometry across all styles and have grounded multi-part anatomy', () => {
  const styles: OrganicTreeStyle[] = [
    'CONIFER',
    'DECIDUOUS',
    'BIRCH',
    'MAPLE',
    'PALM',
    'JUNGLE',
    'DEAD',
    'ARCH_PINE',
  ];

  for (let i = 0; i < styles.length; i++) {
    const style = styles[i];
    const group = buildOrganicProceduralTreeGroup({
      style,
      scale: 1.0,
      seed: 1000 + i * 37,
      isDead: style === 'DEAD',
    });

    assert.equal(countConeMeshes(group), 0, `Style ${style} must not use ConeGeometry`);
    const meshCount = countAllMeshes(group);
    assert.ok(meshCount >= 5, `Style ${style} should have multi-part trunk+branch+foliage anatomy, got ${meshCount}`);

    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    assert.ok(box.min.y >= -0.35 && box.min.y <= 0.25, `Style ${style} should be grounded near y=0, got min.y=${box.min.y}`);
    assert.ok(box.max.y > 2.4, `Style ${style} should have natural tree stature, got max.y=${box.max.y}`);
  }
});

test('ResourceNodeType.TREE fallback uses zero ConeGeometry across biomes and lifecycle stages', () => {
  const sampleCoords: Array<{ label: string; x: number; z: number; stage?: PlantLifecycleStage }> = [
    { label: 'valley-mature', x: 12, z: 12, stage: PlantLifecycleStage.MATURE },
    { label: 'forest-flowering', x: -34, z: 26, stage: PlantLifecycleStage.FLOWERING },
    { label: 'highland-fruiting', x: 52, z: -26, stage: PlantLifecycleStage.FRUITING },
    { label: 'mountain-aging', x: 112, z: -90, stage: PlantLifecycleStage.AGING },
    { label: 'beach-wilting', x: -96, z: 92, stage: PlantLifecycleStage.WILTING },
    { label: 'dead-tree', x: 40, z: -18, stage: PlantLifecycleStage.DEAD },
  ];

  for (const sample of sampleCoords) {
    const node = {
      id: `test_tree_${sample.label}`,
      type: ResourceNodeType.TREE,
      x: sample.x,
      y: TerrainEngine.getHeight(sample.x, sample.z),
      z: sample.z,
      remaining: 5,
      maxRemaining: 5,
      respawnTimer: 0,
      scale: 1.05,
    };
    const group = buildResourceNodeGroup(node, false, sample.stage);
    assert.equal(
      countConeMeshes(group),
      0,
      `TREE resource node (${sample.label}) must not contain geometric ConeGeometry`
    );
    assert.ok(
      countAllMeshes(group) >= 5,
      `TREE resource node (${sample.label}) should render multi-part organic tree`
    );
  }
});

test('Instanced bio-plant organic geometries are multi-part, grounded, and expose trunks under canopies', () => {
  const coniferTrunk = createOrganicBioTrunkGeometry('CONIFER');
  const deciduousTrunk = createOrganicBioTrunkGeometry('DECIDUOUS');
  const coniferCanopy = createOrganicBioConiferCanopyGeometry();
  const deciduousCanopy = createOrganicBioDeciduousCanopyGeometry();
  const sprout = createOrganicBioSproutGeometry();
  const bush = createOrganicBioBushGeometry();

  try {
    for (const [name, geo] of [
      ['coniferTrunk', coniferTrunk],
      ['deciduousTrunk', deciduousTrunk],
      ['coniferCanopy', coniferCanopy],
      ['deciduousCanopy', deciduousCanopy],
      ['sprout', sprout],
      ['bush', bush],
    ] as const) {
      geo.computeBoundingBox();
      assert.ok(geo.boundingBox, `${name} must have boundingBox`);
      const pos = geo.getAttribute('position');
      assert.ok(pos && pos.count >= 120, `${name} should be rich multi-part organic geometry, got ${pos?.count} verts`);
    }

    // Trunks, sprouts, and bushes are grounded near y = 0
    assert.ok((coniferTrunk.boundingBox?.min.y ?? 1) <= 0.05);
    assert.ok((deciduousTrunk.boundingBox?.min.y ?? 1) <= 0.05);
    assert.ok((sprout.boundingBox?.min.y ?? 1) <= 0.05);
    assert.ok((bush.boundingBox?.min.y ?? 1) <= 0.08);

    // Canopies start cleanly above ground so the brown bark trunks remain visible below!
    assert.ok((coniferCanopy.boundingBox?.min.y ?? 0) >= 0.22, 'Conifer canopy should expose lower trunk');
    assert.ok((deciduousCanopy.boundingBox?.min.y ?? 0) >= 0.35, 'Deciduous canopy should expose forked trunk');
  } finally {
    coniferTrunk.dispose();
    deciduousTrunk.dispose();
    coniferCanopy.dispose();
    deciduousCanopy.dispose();
    sprout.dispose();
    bush.dispose();
  }
});

test('Stone Arch landmark pines contain zero ConeGeometry while architectural lighthouse cones remain intact', () => {
  const landmarks = buildLandmarksGroup();
  landmarks.updateMatrixWorld(true);

  let archPineCones = 0;
  let totalArchitecturalCones = 0;
  const worldPos = new THREE.Vector3();

  landmarks.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry?.type === 'ConeGeometry') {
        mesh.getWorldPosition(worldPos);
        const distToArch = Math.hypot(
          worldPos.x - TerrainEngine.ARCH_X,
          worldPos.z - TerrainEngine.ARCH_Z
        );
        if (distToArch < 8) {
          archPineCones++;
        } else {
          totalArchitecturalCones++;
        }
      }
    }
  });

  assert.equal(archPineCones, 0, 'Stone Arch pines must use organic trees, not ConeGeometry');
  assert.ok(totalArchitecturalCones >= 2, 'Architectural landmark cones (e.g. Coralbay lighthouse spire) must remain preserved');
});

test('Biome tree selection differentiates species across all biomes and all nature GLB assets exist on disk', () => {
  const byBiome = (biome: TerrainBiome, preset?: EnvironmentPreset) => {
    const ids = new Set<string>();
    for (let s = 0; s < 35; s++) {
      ids.add(selectTreeAssetForBiome(biome, s, preset).assetId);
    }
    return ids;
  };

  const beachTrees = byBiome(TerrainBiome.BEACH);
  const highlandTrees = byBiome(TerrainBiome.HIGHLAND);
  const mountainTrees = byBiome(TerrainBiome.MOUNTAIN);
  const forestTrees = byBiome(TerrainBiome.FOREST);
  const veridiaTrees = byBiome(TerrainBiome.FOREST, EnvironmentPreset.RIVER_ARCHIPELAGO);
  const valleyTrees = byBiome(TerrainBiome.VALLEY);

  assert.ok(beachTrees.has('palm_trees') && beachTrees.has('palm_sapling'));
  assert.ok(highlandTrees.has('pine_trees') && highlandTrees.has('birch_trees'));
  assert.ok(mountainTrees.has('pine_trees') && mountainTrees.has('dead_trees_b'));
  assert.ok(forestTrees.has('trees') && forestTrees.has('birch_trees') && forestTrees.has('maple_trees'));
  assert.ok(veridiaTrees.has('buttress_root_tree') && veridiaTrees.has('jungle_canopy_tree'));
  assert.ok(valleyTrees.has('trees') && !valleyTrees.has('palm_trees'));

  // Verify every nature GLB on disk has valid binary glTF magic header
  for (const entry of NATURE_ASSET_CATALOG) {
    const absPath = path.resolve(process.cwd(), 'public', entry.file.replace(/^\//, ''));
    assert.ok(fs.existsSync(absPath), `Missing nature GLB file: ${entry.file}`);
    const buf = fs.readFileSync(absPath);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'glTF', `Invalid GLB header for ${entry.file}`);
  }
});

test('Chunk vegetation placement stays deterministic and clear of buildings, roads, and settlement plazas', () => {
  const state = WorldSimulationFactory.createNewWorld(createDefaultWorldConfig());
  const sampleChunks: Array<[number, number]> = [
    [0, 0],
    [1, 1],
    [-2, -2],
    [3, -3],
    [-3, 3],
  ];

  let totalTrees = 0;
  for (const [cx, cz] of sampleChunks) {
    const first = generateChunkVegetationPlacements(
      cx,
      cz,
      36,
      56,
      state.roads,
      state.buildings,
      state.regions,
      state.worldConfig.environmentPreset,
      state.resourceNodes
    );
    const second = generateChunkVegetationPlacements(
      cx,
      cz,
      36,
      56,
      state.roads,
      state.buildings,
      state.regions,
      state.worldConfig.environmentPreset,
      state.resourceNodes
    );
    assert.deepEqual(first, second, `Chunk (${cx},${cz}) vegetation placement must be deterministic`);

    for (const item of first) {
      if (item.kind !== 'TREE') continue;
      totalTrees++;
      assert.ok(
        !TerrainEngine.isOnRoad(item.x, item.z, state.roads, 2.0),
        `Tree at (${item.x},${item.z}) must stay clear of roads`
      );
      for (const b of state.buildings) {
        assert.ok(
          Math.hypot(item.x - b.x, item.z - b.z) >= 7.4,
          `Tree at (${item.x},${item.z}) must stay clear of building ${b.id}`
        );
      }
      for (const reg of state.regions) {
        assert.ok(
          Math.hypot(item.x - reg.centerX, item.z - reg.centerZ) >= 11.9,
          `Tree at (${item.x},${item.z}) must stay clear of settlement plaza ${reg.id}`
        );
      }
      for (const node of state.resourceNodes) {
        assert.ok(
          Math.hypot(item.x - node.x, item.z - node.z) >= 3.55,
          `Tree at (${item.x},${item.z}) must stay clear of resource node ${node.id}`
        );
      }
    }
  }
  assert.ok(totalTrees > 0, 'Sample world chunks should place organic trees');
});

test('Vegetation chunk generation performance stays fast across 9 active chunks for PC and Android WebView', () => {
  const state = WorldSimulationFactory.createNewWorld(createDefaultWorldConfig());
  const t0 = performance.now();
  let totalItems = 0;
  for (let cz = -1; cz <= 1; cz++) {
    for (let cx = -1; cx <= 1; cx++) {
      const items = generateChunkVegetationPlacements(
        cx,
        cz,
        36,
        64,
        state.roads,
        state.buildings,
        state.regions,
        state.worldConfig.environmentPreset,
        state.resourceNodes
      );
      totalItems += items.length;
    }
  }
  const elapsedMs = performance.now() - t0;
  assert.ok(totalItems > 40, `Expected rich vegetation count across 9 chunks, got ${totalItems}`);
  assert.ok(
    elapsedMs < 400,
    `9-chunk vegetation placement took ${elapsedMs.toFixed(1)}ms, exceeding mobile performance budget`
  );
});

test('Redesigned RPG HUD preserves all 11 menus without horizontal scrollbars, backdrop-blur, or FPS clutter', () => {
  const hudSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/hud/HudAndControls.tsx'),
    'utf8'
  );

  // Zero horizontal scrollbars on bottom navigation dock
  assert.equal(hudSrc.includes('overflow-x-auto'), false, 'HUD bottom dock must not use horizontal scrollbar');
  assert.equal(hudSrc.includes('overflow-x-scroll'), false, 'HUD bottom dock must not use horizontal scrollbar');
  // Zero backdrop-blur over WebGL
  assert.equal(hudSrc.includes('backdrop-blur'), false, 'HUD must not use backdrop-blur over WebGL');
  // No raw dev FPS telemetry in main HUD
  assert.equal(hudSrc.includes('state.performance.fps'), false, 'Main RPG HUD should not show raw FPS telemetry');

  // Adaptive non-scrolling layouts for Desktop (11 cols + unified xl horizon), Tablet/Landscape (7 cols), and Mobile Portrait (5 cols)
  assert.ok(hudSrc.includes('grid-cols-11'), 'Desktop dock should fit all 11 menus in 11 columns');
  assert.ok(hudSrc.includes('xl:grid-cols-[auto_1fr_auto]'), 'Wide desktop should unify joystick, dock, and actions on one bottom horizon');
  assert.ok(hudSrc.includes('grid-cols-7'), 'Tablet/landscape dock should fit compact primary + Lainnya toggle');
  assert.ok(hudSrc.includes('grid-cols-5'), 'Mobile portrait dock should fit compact 5-button bar + Menu drawer');
  assert.ok(hudSrc.includes('hud-safe-top') && hudSrc.includes('hud-safe-bottom'), 'HUD must respect safe-area insets');
  assert.ok(hudSrc.includes('hud-short-btn-jump') && hudSrc.includes('hud-short-minimap'), 'Short Android landscape rules must be wired');

  // Interactive accessibility & tactile feedback states
  assert.ok(hudSrc.includes('focus-visible:ring-2'), 'HUD buttons should expose clear focus-visible rings');
  assert.ok(hudSrc.includes('active:scale-95'), 'HUD buttons should expose crisp tactile active states');

  // All 11 gameplay menus preserved
  const requiredSheets: WorldSheet[] = [
    WorldSheet.INVENTORY,
    WorldSheet.CRAFTING,
    WorldSheet.BUILD_MODE,
    WorldSheet.MARKET,
    WorldSheet.WORLD_MAP,
    WorldSheet.WILDLIFE_ENCYCLOPEDIA,
    WorldSheet.NATURE_CATALOGUE,
    WorldSheet.TECH_MAGIC,
    WorldSheet.SOCIETY_POLITICS,
    WorldSheet.VILLAGE_ARCHITECT,
    WorldSheet.QUESTS,
  ];
  for (const sheet of requiredSheets) {
    assert.ok(hudSrc.includes(`WorldSheet.${sheet}`), `HUD navigation must retain WorldSheet.${sheet}`);
  }
});

test('Organic procedural trees vary structure deterministically across seeds so neighboring trees are not identical clones', () => {
  const styles: OrganicTreeStyle[] = ['CONIFER', 'DECIDUOUS', 'BIRCH', 'MAPLE', 'PALM', 'JUNGLE', 'DEAD'];

  for (const style of styles) {
    const a1 = buildOrganicProceduralTreeGroup({ style, scale: 1.0, seed: 101, isDead: style === 'DEAD' });
    const a2 = buildOrganicProceduralTreeGroup({ style, scale: 1.0, seed: 101, isDead: style === 'DEAD' });
    const b = buildOrganicProceduralTreeGroup({ style, scale: 1.0, seed: 9876, isDead: style === 'DEAD' });

    a1.updateMatrixWorld(true);
    a2.updateMatrixWorld(true);
    b.updateMatrixWorld(true);

    const boxA1 = new THREE.Box3().setFromObject(a1);
    const boxA2 = new THREE.Box3().setFromObject(a2);
    const boxB = new THREE.Box3().setFromObject(b);

    // Same seed must be 100% reproducible
    assert.equal(countAllMeshes(a1), countAllMeshes(a2), `${style} same seed should match mesh count`);
    assert.ok(
      Math.abs(boxA1.max.y - boxA2.max.y) < 1e-6 && Math.abs(boxA1.min.x - boxA2.min.x) < 1e-6,
      `${style} same seed should produce identical geometry bounds`
    );

    // Different seeds must vary stature/spread/orientation
    const heightDiff = Math.abs(boxA1.max.y - boxB.max.y);
    const spreadDiff = Math.abs((boxA1.max.x - boxA1.min.x) - (boxB.max.x - boxB.min.x));
    assert.ok(
      heightDiff > 0.05 || spreadDiff > 0.05 || countAllMeshes(a1) !== countAllMeshes(b),
      `${style} different seeds should produce distinct structural variation`
    );
  }
});

test('normalizeGlbMaterial converts FBX-baked metallic tree materials to matte organic PBR while preserving metals', () => {
  const leafMat = new THREE.MeshStandardMaterial({
    name: 'Pine_Leaves',
    color: 0x3b6e38,
    metalness: 0.4,
    roughness: 0.3,
  });
  const barkMat = new THREE.MeshStandardMaterial({
    name: 'Birch_Bark',
    color: 0xd8d2c6,
    metalness: 0.4,
    roughness: 0.3,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    name: 'Iron_Blade',
    color: 0x8899aa,
    metalness: 0.85,
    roughness: 0.25,
  });

  try {
    normalizeGlbMaterial([leafMat, barkMat, ironMat]);

    assert.ok(leafMat.metalness <= 0.06, `Foliage metalness should be matte <=0.06, got ${leafMat.metalness}`);
    assert.ok(leafMat.roughness >= 0.68, `Foliage roughness should be matte >=0.68, got ${leafMat.roughness}`);
    assert.ok(barkMat.metalness <= 0.06, `Bark metalness should be matte <=0.06, got ${barkMat.metalness}`);
    assert.ok(barkMat.roughness >= 0.68, `Bark roughness should be matte >=0.68, got ${barkMat.roughness}`);
    assert.ok(ironMat.metalness >= 0.5, `True metal should retain metallic sheen, got ${ironMat.metalness}`);
  } finally {
    leafMat.dispose();
    barkMat.dispose();
    ironMat.dispose();
  }
});

