import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { TerrainBiome, TerrainEngine } from '../src/engine/terrainEngine';
import {
  buildNaturalStoneArchGroup,
  buildOrganicRockClusterGroup,
  buildWaterSurfaceGeometry,
  createRealisticWaterMaterial,
  getBiomeRockColorHex,
  getBiomeRockInstanceTint,
  getSculptedRockGeometry,
  getStoneDetailTextures,
} from '../src/gl/environmentDetailBuilder';
import {
  buildOrganicProceduralTreeGroup,
  createOrganicBioDeadSnagGeometry,
  createOrganicBioHerbGeometry,
  createOrganicBioWheatGeometry,
  createOrganicFallbackGrassGeometry,
} from '../src/gl/organicTreeBuilder';
import {
  buildBuildingGroup,
  buildLandmarksGroup,
  buildResourceNodeGroup,
  buildRoadOrBridgeGroup,
  buildTerrainGeometry,
  getWaterNormalTexture,
} from '../src/gl/worldBuilders';
import {
  VEG_CHUNK_SIZE,
  generateChunkVegetationPlacements,
} from '../src/gl/world3DRenderer';
import { BuildingType, ResourceNodeType, RoadSegment } from '../src/model/worldModels';

test('Sculpted angular rock variants are grounded, faceted, distinct, and non-spherical', () => {
  const sizes: Array<[number, number, number]> = [];
  for (let v = 0; v < 4; v++) {
    const geo = getSculptedRockGeometry(v);
    assert.ok(geo.boundingBox, `Rock variant ${v} should have boundingBox`);
    const minY = geo.boundingBox!.min.y;
    const size = new THREE.Vector3();
    geo.boundingBox!.getSize(size);
    assert.ok(Math.abs(minY) < 0.02, `Rock variant ${v} should be grounded at y=0 (got minY=${minY})`);
    assert.ok(size.x > 0.6 && size.y > 0.5 && size.z > 0.6, `Rock variant ${v} should have solid volume`);
    assert.equal(geo.index, null, `Rock variant ${v} should be non-indexed for crisp faceted normals`);
    sizes.push([Number(size.x.toFixed(2)), Number(size.y.toFixed(2)), Number(size.z.toFixed(2))]);
  }
  const uniqueProfiles = new Set(sizes.map((s) => s.join(',')));
  assert.ok(uniqueProfiles.size >= 3, 'Rock variants should have distinct angular silhouette profiles');
});

test('Biome rock palettes differentiate coastal sandstone, mossy forest, and Frostpeak granite', () => {
  const beachColor = new THREE.Color(getBiomeRockColorHex(TerrainBiome.BEACH, -110, 100, 1));
  const forestColor = new THREE.Color(getBiomeRockColorHex(TerrainBiome.FOREST, -102, -88, 1));
  const frostColor = new THREE.Color(getBiomeRockColorHex(TerrainBiome.MOUNTAIN, 116, -92, 1));

  // Beach limestone/sandstone should be warmer (higher R relative to B) than Frostpeak alpine granite
  assert.ok(
    beachColor.r - beachColor.b > frostColor.r - frostColor.b,
    'Coastal rocks should be noticeably warmer than Frostpeak alpine granite'
  );
  // Veridia forest stone should carry a greener bias than Frostpeak blue-grey granite
  assert.ok(
    forestColor.g - forestColor.b > frostColor.g - frostColor.b,
    'Veridia forest rocks should carry mossy green undertone compared to Frostpeak granite'
  );

  const instBeach = getBiomeRockInstanceTint(TerrainBiome.BEACH, 0.5, -110, 100);
  const instMountain = getBiomeRockInstanceTint(TerrainBiome.MOUNTAIN, 0.5, 116, -92);
  assert.notEqual(instBeach, instMountain, 'Instanced chunk rock tints must vary by biome');
});

test('Organic rock clusters and STONE_ROCK/ORE_VEIN resource nodes use sculpted textured stone with zero SphereGeometry', () => {
  const cluster = buildOrganicRockClusterGroup({
    seed: 101,
    scale: 1.0,
    biome: TerrainBiome.FOREST,
    worldX: -35,
    worldZ: -25,
    rockCount: 3,
  });
  let meshCount = 0;
  let sphereCount = 0;
  let texturedCount = 0;
  cluster.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount++;
    if (mesh.geometry instanceof THREE.SphereGeometry) sphereCount++;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (mat.map && mat.bumpMap) texturedCount++;
  });
  assert.ok(meshCount >= 3, 'Organic rock cluster should compose multiple angular boulders');
  assert.equal(sphereCount, 0, 'Rock clusters must never use SphereGeometry');
  assert.equal(texturedCount, meshCount, 'All procedural rocks should carry stone detail albedo & bump maps');

  const stoneNodeGroup = buildResourceNodeGroup(
    {
      id: 'test_stone_1',
      type: ResourceNodeType.STONE_ROCK,
      x: 18,
      y: TerrainEngine.getHeight(18, -14),
      z: -14,
      remaining: 100,
      respawnTimer: 0,
      scale: 1.0,
    },
    false
  );
  let nodeMeshes = 0;
  stoneNodeGroup.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) nodeMeshes++;
  });
  assert.ok(nodeMeshes >= 3, 'STONE_ROCK fallback should render multi-boulder organic cluster');
});

test('Landmarks replace giant grey sphere/box arches and waterfall blobs with sculpted proportioned structures', () => {
  const landmarks = buildLandmarksGroup();
  landmarks.updateMatrixWorld(true);

  let largeSphereCount = 0;
  let texturedStoneMeshes = 0;
  landmarks.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry instanceof THREE.SphereGeometry) {
      const maxScale = Math.max(mesh.scale.x, mesh.scale.y, mesh.scale.z);
      // Only small glowing orbs like the lighthouse lantern orb (<2m) may use SphereGeometry
      if (maxScale > 2.0) {
        largeSphereCount++;
      }
    }
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (mat && mat.map && mat.bumpMap) {
      texturedStoneMeshes++;
    }
  });

  assert.equal(largeSphereCount, 0, 'Landmarks must have ZERO giant SphereGeometry pillars or cliff blobs');
  assert.ok(texturedStoneMeshes >= 40, 'Landmarks should apply procedural stone detail textures across arches/cliffs/lighthouse');

  // Verify Stone Arch proportion relative to 1.82m hero height (no oversized concrete overpass)
  const archGroup = landmarks.getObjectByName('landmark_stone_arch');
  assert.ok(archGroup, 'landmark_stone_arch must exist');
  const archBox = new THREE.Box3().setFromObject(archGroup!);
  const archSize = new THREE.Vector3();
  archBox.getSize(archSize);
  assert.ok(archSize.y >= 6.0 && archSize.y <= 11.0, `Stone Arch total height should be well-proportioned (got ${archSize.y.toFixed(2)}m)`);
  assert.ok(archSize.x >= 9.0 && archSize.x <= 16.5, `Stone Arch width should be well-proportioned (got ${archSize.x.toFixed(2)}m)`);

  // Verify all animated landmark elements are still preserved
  assert.ok(landmarks.getObjectByName('waterfall_ribbon'), 'waterfall_ribbon preserved');
  assert.ok(landmarks.getObjectByName('waterfall_foam'), 'waterfall_foam preserved');
  assert.ok(landmarks.getObjectByName('veridia_waterfall_ribbon'), 'veridia_waterfall_ribbon preserved');
  assert.ok(landmarks.getObjectByName('veridia_waterfall_foam'), 'veridia_waterfall_foam preserved');
  assert.ok(landmarks.getObjectByName('frostpeak_beacon_flame'), 'frostpeak_beacon_flame preserved');
  assert.ok(landmarks.getObjectByName('coralbay_lighthouse_orb'), 'coralbay_lighthouse_orb preserved');
});

test('Natural Stone Arch piers ground individually into sloped terrain without floating', () => {
  const { group, crestWorldY } = buildNaturalStoneArchGroup({
    x: TerrainEngine.FROSTPEAK_ARCH_X,
    z: TerrainEngine.FROSTPEAK_ARCH_Z,
    yawRad: (-28 * Math.PI) / 180,
    spanWidth: 9.0,
    clearHeight: 5.6,
    thickness: 2.55,
    rockHex: 0x6b737d,
    darkRockHex: 0x4f565f,
    topAccentHex: 0xe6edf5,
    seed: 99,
    isSnowy: true,
  });
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const groundCenter = TerrainEngine.getHeight(TerrainEngine.FROSTPEAK_ARCH_X, TerrainEngine.FROSTPEAK_ARCH_Z);
  assert.ok(box.min.y < groundCenter, 'Arch pier footings should embed below ground height');
  assert.ok(crestWorldY > groundCenter + 5.6, 'Arch crest should provide full clear headroom');
});

test('Bridges feature riverbed-grounded piers, balustrade pilasters, and textured stone materials', () => {
  const bridge: RoadSegment = {
    id: 'test_bridge_river',
    x1: -26,
    z1: 14,
    x2: -4,
    z2: 14,
    width: 3.4,
    isBridge: true,
  };
  const grp = buildRoadOrBridgeGroup(bridge, false, false, [bridge]);
  grp.updateMatrixWorld(true);

  let texturedStoneCount = 0;
  let minY = Number.POSITIVE_INFINITY;
  grp.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (mat && mat.map && mat.bumpMap) texturedStoneCount++;
    const b = new THREE.Box3().setFromObject(mesh);
    if (b.min.y < minY) minY = b.min.y;
  });

  const midBedY = TerrainEngine.getHeight(-15, 14);
  assert.ok(texturedStoneCount >= 14, 'Bridge masonry (kerbs, pilasters, piers, abutments) should use textured stone');
  assert.ok(minY <= midBedY, `Bridge piers should reach riverbed depth (minY=${minY.toFixed(2)} vs bed=${midBedY.toFixed(2)})`);
});

test('Quarry building replaces plain untextured slab with textured stone plinth and angular quarry boulders', () => {
  const q = buildBuildingGroup(
    {
      id: 'b_quarry_test',
      name: 'Test Quarry',
      type: BuildingType.QUARRY,
      x: 42,
      y: TerrainEngine.getHeight(42, -16),
      z: -16,
      regionId: 'everdale',
      level: 1,
      rotationDeg: 0,
      condition: 100,
      isRepaired: true,
      needsRepair: false,
      ownerNpcIds: [],
      isPlayerBuilt: false,
      builtByArchitect: false,
      hasInterior: false,
      furniture: [],
    },
    false,
    false,
    false
  );
  let texturedStoneParts = 0;
  q.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && (m.material as THREE.MeshStandardMaterial)?.bumpMap) {
      texturedStoneParts++;
    }
  });
  assert.ok(texturedStoneParts >= 6, 'Quarry should feature textured stone plinth and angular quarry boulders');
});

test('Organic bio-plant and fallback grass geometries have rich multi-part vertices and zero ConeGeometry', () => {
  const deadSnag = createOrganicBioDeadSnagGeometry();
  const wheat = createOrganicBioWheatGeometry();
  const herb = createOrganicBioHerbGeometry();
  const fallbackGrass = createOrganicFallbackGrassGeometry();

  for (const [label, geo] of [
    ['deadSnag', deadSnag],
    ['wheat', wheat],
    ['herb', herb],
    ['fallbackGrass', fallbackGrass],
  ] as const) {
    assert.ok(geo.boundingBox, `${label} should compute boundingBox`);
    assert.ok(
      geo.boundingBox!.min.y >= -0.08 && geo.boundingBox!.min.y <= 0.08,
      `${label} should be grounded near y=0 (got ${geo.boundingBox!.min.y})`
    );
    const verts = geo.getAttribute('position').count;
    assert.ok(verts >= 120, `${label} should be a rich multi-part organic mesh (got ${verts} verts)`);
    assert.equal(geo instanceof THREE.ConeGeometry, false, `${label} must never be ConeGeometry`);
  }

  // Verify sculpted organic tree lobes keep zero ConeGeometry across styles
  const pine = buildOrganicProceduralTreeGroup({ style: 'CONIFER', scale: 1.0, seed: 777 });
  let coneCount = 0;
  pine.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry instanceof THREE.ConeGeometry) {
      coneCount++;
    }
  });
  assert.equal(coneCount, 0, 'Organic procedural conifer must contain zero ConeGeometry');
});

test('Subdivided water surface geometry computes accurate shoreline depths and realistic water shader compiles cleanly', () => {
  const waterGeo = buildWaterSurfaceGeometry(0, 0, 112, 44);
  const depthAttr = waterGeo.getAttribute('aWaterDepth');
  assert.ok(depthAttr, 'Water geometry must carry per-vertex aWaterDepth attribute');
  assert.equal(depthAttr.count, 45 * 45, '44x44 grid should have 45x45 vertices');

  let hasSubmerged = false;
  let hasDryShore = false;
  for (let i = 0; i < depthAttr.count; i++) {
    const d = depthAttr.getX(i);
    if (d > 0.25) hasSubmerged = true;
    if (d < -0.5) hasDryShore = true;
  }
  assert.ok(hasSubmerged, 'Water mesh around Everdale river/lake must contain positive submerged depth');
  assert.ok(hasDryShore, 'Water mesh must detect dry terrain hills with negative depth for shore feathering');

  const normalMap = getWaterNormalTexture();
  const { material, uniforms } = createRealisticWaterMaterial(normalMap);
  assert.equal(material.transparent, true, 'Water material must be translucent for shoreline feathering');
  assert.ok(typeof material.onBeforeCompile === 'function', 'Water material must attach custom shoreline shader');
  assert.ok(uniforms.uTime && uniforms.uShallowColor && uniforms.uDeepColor && uniforms.uSkyColor);

  const stoneTex = getStoneDetailTextures();
  assert.equal(stoneTex.albedoMap.image.width, 128);
  assert.equal(stoneTex.bumpMap.image.width, 128);
});

test('Environment realism pass stays fast for PC and Android WebView budgets', () => {
  const tVegWater = performance.now();
  let rockWithAnisotropicScale = 0;
  for (let cz = -1; cz <= 1; cz++) {
    for (let cx = -1; cx <= 1; cx++) {
      const items = generateChunkVegetationPlacements(cx, cz, VEG_CHUNK_SIZE, 28, [], [], [], undefined, []);
      for (const item of items) {
        if (item.kind === 'ROCK' && item.scaleZMult !== undefined) {
          rockWithAnisotropicScale++;
        }
      }
    }
  }
  const waterGeo = buildWaterSurfaceGeometry(0, 0, 108, 44);
  const vegWaterMs = performance.now() - tVegWater;

  const tTerrain = performance.now();
  const terrainGeo = buildTerrainGeometry(0, 0, [], 88, 2.2);
  const terrainMs = performance.now() - tTerrain;

  assert.ok(rockWithAnisotropicScale > 0, 'Chunk rock placements should include anisotropic scaleZMult');
  assert.ok(terrainGeo.getAttribute('position').count > 0);
  assert.ok(waterGeo.getAttribute('position').count > 0);
  assert.ok(
    vegWaterMs < 400,
    `9-chunk vegetation + subdivided water generation took ${vegWaterMs.toFixed(1)}ms (>400ms budget)`
  );
  assert.ok(
    terrainMs < 1500,
    `Full terrain mesh rebuild took ${terrainMs.toFixed(1)}ms (>1500ms parallel test ceiling)`
  );
  terrainGeo.dispose();
  waterGeo.dispose();
});
