import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  CULL_DISTANCE_HYSTERESIS,
  FALLBACK_GRASS_CHUNK_SIZE,
  VEG_CHUNK_SIZE,
  computeDistanceHysteresis,
  computeObjectBoundingSphere,
  computeVisibleChunkRange,
  generateChunkVegetationPlacements,
  generateFallbackGrassChunk,
} from '../src/gl/world3DRenderer';
import { Building, BuildingType, RoadSegment, SettlementRegion } from '../src/model/worldModels';

function makeBuilding(id: string, x: number, z: number): Building {
  return {
    id,
    name: `Building ${id}`,
    type: BuildingType.STARTER_HOUSE,
    x,
    y: 1,
    z,
    rotationDeg: 0,
    level: 1,
    condition: 1,
    needsRepair: false,
    isRepaired: true,
    ownerNpcIds: [],
    isPlayerBuilt: true,
    builtByArchitect: false,
    hasInterior: false,
    furniture: [],
    regionId: 'everdale',
  };
}

function makeRegion(id: string, centerX: number, centerZ: number): SettlementRegion {
  return {
    id,
    name: id,
    centerX,
    centerZ,
    specialty: 'Lembah',
    prosperity: 0.6,
  };
}

test('generateChunkVegetationPlacements produces deterministic world-locked coordinates inside chunk bounds', () => {
  const roads: RoadSegment[] = [
    { id: 'r1', x1: -12, z1: 0, x2: 12, z2: 0, width: 3.0, isBridge: false },
  ];
  const buildings = [makeBuilding('b1', 4, 6)];
  const regions = [makeRegion('everdale', 0, 0)];

  const pass1 = generateChunkVegetationPlacements(1, -1, VEG_CHUNK_SIZE, 64, roads, buildings, regions);
  const pass2 = generateChunkVegetationPlacements(1, -1, VEG_CHUNK_SIZE, 64, roads, buildings, regions);

  assert.deepEqual(pass1, pass2);
  assert.ok(pass1.length > 0, 'expected placements in chunk (1, -1)');

  const minX = 1 * VEG_CHUNK_SIZE;
  const maxX = minX + VEG_CHUNK_SIZE;
  const minZ = -1 * VEG_CHUNK_SIZE;
  const maxZ = minZ + VEG_CHUNK_SIZE;

  for (const item of pass1) {
    assert.ok(item.x >= minX && item.x < maxX, `x=${item.x} out of [${minX}, ${maxX})`);
    assert.ok(item.z >= minZ && item.z < maxZ, `z=${item.z} out of [${minZ}, ${maxZ})`);
    assert.ok(Number.isFinite(item.y) && Number.isFinite(item.yaw) && Number.isFinite(item.scale));
  }
});

test('adding a building only filters nearby slots without shifting unaffected vegetation coordinates', () => {
  const emptyRoads: RoadSegment[] = [];
  const regions: SettlementRegion[] = [];
  const baseline = generateChunkVegetationPlacements(2, 2, VEG_CHUNK_SIZE, 64, emptyRoads, [], regions);
  assert.ok(baseline.length > 3);

  const target = baseline[0];
  const blocker = makeBuilding('blocker', target.x, target.z);
  const withBuilding = generateChunkVegetationPlacements(
    2,
    2,
    VEG_CHUNK_SIZE,
    64,
    emptyRoads,
    [blocker],
    regions
  );

  // Target slot near blocker is filtered out, while surviving items retain identical world coordinates
  assert.ok(withBuilding.length < baseline.length);
  for (const item of withBuilding) {
    const match = baseline.find(
      (b) => b.kind === item.kind && b.x === item.x && b.z === item.z && b.yaw === item.yaw
    );
    assert.ok(match, 'surviving vegetation item shifted coordinates unexpectedly');
  }
});

test('generateFallbackGrassChunk produces fixed world-space coordinates independent of player movement', () => {
  const roads: RoadSegment[] = [];
  const bladesA = generateFallbackGrassChunk(0, 1, FALLBACK_GRASS_CHUNK_SIZE, 36, roads);
  const bladesB = generateFallbackGrassChunk(0, 1, FALLBACK_GRASS_CHUNK_SIZE, 36, roads);

  assert.deepEqual(bladesA, bladesB);
  const minX = 0;
  const maxX = FALLBACK_GRASS_CHUNK_SIZE;
  const minZ = FALLBACK_GRASS_CHUNK_SIZE;
  const maxZ = FALLBACK_GRASS_CHUNK_SIZE * 2;
  for (const blade of bladesA) {
    assert.ok(blade.x >= minX && blade.x < maxX);
    assert.ok(blade.z >= minZ && blade.z < maxZ);
  }
});

test('computeVisibleChunkRange keeps unload buffer larger than load radius across chunk border steps', () => {
  const before = computeVisibleChunkRange(23.9, 23.9, VEG_CHUNK_SIZE, 60);
  const after = computeVisibleChunkRange(24.1, 24.1, VEG_CHUNK_SIZE, 60);

  assert.equal(before.pcx, 0);
  assert.equal(after.pcx, 1);
  assert.ok(after.unloadChunkRadius > after.loadChunkRadius, 'expected unload buffer radius > load radius');

  // Every chunk that was inside before's load radius remains inside after's unload radius after stepping across border
  for (let cz: number = before.pcz - before.loadChunkRadius; cz <= before.pcz + before.loadChunkRadius; cz++) {
    for (let cx: number = before.pcx - before.loadChunkRadius; cx <= before.pcx + before.loadChunkRadius; cx++) {
      assert.ok(
        Math.abs(cx - after.pcx) <= after.unloadChunkRadius &&
          Math.abs(cz - after.pcz) <= after.unloadChunkRadius,
        `chunk (${cx},${cz}) evicted prematurely right after stepping 0.2m across border`
      );
    }
  }
});

test('computeDistanceHysteresis prevents popping when oscillating across draw distance boundary', () => {
  const enterMax = 60;
  const exitMax = enterMax + CULL_DISTANCE_HYSTERESIS;

  // Enters only when <= enterMax
  assert.equal(computeDistanceHysteresis(false, 61, enterMax, exitMax), false);
  assert.equal(computeDistanceHysteresis(false, 60, enterMax, exitMax), true);

  // Stays visible if oscillating slightly beyond enterMax (e.g., 60 -> 63 -> 59)
  assert.equal(computeDistanceHysteresis(true, 63, enterMax, exitMax), true);
  assert.equal(computeDistanceHysteresis(true, exitMax, enterMax, exitMax), true);

  // Only hides once past exitMax, and then requires <= enterMax to re-appear
  assert.equal(computeDistanceHysteresis(true, exitMax + 0.1, enterMax, exitMax), false);
  assert.equal(computeDistanceHysteresis(false, exitMax - 1, enterMax, exitMax), false);
});

test('computeObjectBoundingSphere computes real bounding volume from object geometry', () => {
  const smallGroup = new THREE.Group();
  smallGroup.position.set(10, 2, -5);
  const smallMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  smallMesh.position.set(0, 0.5, 0);
  smallGroup.add(smallMesh);

  const tallGroup = new THREE.Group();
  tallGroup.position.set(10, 2, -5);
  const tallMesh = new THREE.Mesh(new THREE.BoxGeometry(4, 12, 4));
  tallMesh.position.set(0, 6, 0);
  tallGroup.add(tallMesh);

  const smallBounds = computeObjectBoundingSphere(smallGroup, 10, 2, -5, 2.4);
  const tallBounds = computeObjectBoundingSphere(tallGroup, 10, 2, -5, 2.4);

  assert.equal(smallBounds.radius, 2.4, 'small object honors minimum bounding radius');
  assert.ok(Math.abs(smallBounds.centerOffsetY - 0.5) < 0.01);
  assert.ok(tallBounds.radius > 6.5, `tall object radius (${tallBounds.radius}) should match real geometry`);
  assert.ok(Math.abs(tallBounds.centerOffsetY - 6) < 0.01);
});
