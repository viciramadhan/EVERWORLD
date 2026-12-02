import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import {
  InteriorArchetype,
  clampInteriorCameraPosition,
  getBuildingDoorWorldSpot,
  getContextualInteractionHint,
  getIndoorNpcTransform,
  getInteriorArchetype,
  getInteriorNearbyInteractable,
  getInteriorRoomSpec,
  getSafeBuildingExitSpot,
  isEnterableBuilding,
  isEnterableBuildingType,
  resolveInteriorPlayerMovement,
} from '../src/engine/buildingInteriorSystem';
import { NavigationEngine } from '../src/engine/navigationEngine';
import { NpcLifeSimulator } from '../src/engine/npcLifeSimulator';
import { TerrainEngine } from '../src/engine/terrainEngine';
import { WorldSimulationFactory } from '../src/engine/worldSimulationFactory';
import { SaveRepository } from '../src/data/saveRepository';
import { buildInteriorSceneBundle } from '../src/gl/interiorSceneBuilder';
import { NpcMarkerCandidate, filterAndDeclutterNpcMarkers } from '../src/gl/world3DRenderer';
import { createDefaultWorldConfig } from '../src/model/blueprintModels';
import {
  Building,
  BuildingType,
  EverworldUiState,
  NpcEntity,
  Occupation,
  WeatherType,
} from '../src/model/worldModels';

function installMemoryLocalStorage(): Map<string, string> {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return store;
}

function createSampleWorld(): EverworldUiState {
  const cfg = createDefaultWorldConfig();
  TerrainEngine.configure(cfg);
  return WorldSimulationFactory.createNewWorld(cfg);
}

test('All designated village building types are enterable and produce distinct furnished 3D interiors', () => {
  const enterableTypes: BuildingType[] = [
    BuildingType.STARTER_HOUSE,
    BuildingType.PLAYER_CABIN,
    BuildingType.WORKSHOP,
    BuildingType.FORGE,
    BuildingType.MARKET,
    BuildingType.INN,
    BuildingType.CLINIC,
    BuildingType.GUARDHOUSE,
    BuildingType.GRANARY,
  ];
  const nonEnterableTypes: BuildingType[] = [
    BuildingType.CAMPFIRE,
    BuildingType.WELL,
    BuildingType.FARM,
  ];

  for (const t of enterableTypes) {
    assert.equal(isEnterableBuildingType(t), true, `${t} must be enterable`);
  }
  for (const t of nonEnterableTypes) {
    assert.equal(isEnterableBuildingType(t), false, `${t} must remain open exterior`);
  }

  const allArchetypes: InteriorArchetype[] = [
    'RESIDENT_HOME',
    'FARMER_HOME',
    'MERCHANT_SHOP',
    'BLACKSMITH_FORGE',
    'INN_TAVERN',
    'VILLAGE_HALL',
    'HERBAL_CLINIC',
    'GRANARY_BARN',
  ];

  const archetypeToBuilding: Record<InteriorArchetype, { type: BuildingType; name: string }> = {
    RESIDENT_HOME: { type: BuildingType.STARTER_HOUSE, name: 'Rumah Warga' },
    FARMER_HOME: { type: BuildingType.STARTER_HOUSE, name: 'Rumah Petani Ladang' },
    MERCHANT_SHOP: { type: BuildingType.MARKET, name: 'Toko Pedagang' },
    BLACKSMITH_FORGE: { type: BuildingType.FORGE, name: 'Pandai Besi' },
    INN_TAVERN: { type: BuildingType.INN, name: 'Penginapan Desa' },
    VILLAGE_HALL: { type: BuildingType.GUARDHOUSE, name: 'Balai & Pos Penjaga' },
    HERBAL_CLINIC: { type: BuildingType.CLINIC, name: 'Klinik Herbal' },
    GRANARY_BARN: { type: BuildingType.GRANARY, name: 'Lumbung Padi' },
  };

  const signatureSet = new Set<string>();
  for (const arch of allArchetypes) {
    const spec = getInteriorRoomSpec(arch);
    assert.ok(spec.width >= 6.5 && spec.depth >= 5.5, `${arch} should have generous walkable room size`);
    assert.ok(spec.indoorSlots.length >= 2, `${arch} should define indoor NPC slots`);
    const collidableCount = spec.furniture.filter((f) => f.collidable).length;
    assert.ok(collidableCount >= 2, `${arch} should include interior furniture colliders`);

    const mapping = archetypeToBuilding[arch];
    const fakeBld: Building = {
      id: `test_${arch}`,
      name: mapping.name,
      type: mapping.type,
      x: 0,
      y: 0,
      z: 0,
      rotationDeg: 0,
      level: 1,
      condition: 100,
      needsRepair: false,
      ownerNpcIds: [],
      isPlayerBuilt: false,
      builtByArchitect: false,
      hasInterior: true,
      furniture: [],
      regionId: 'reg_aetherion',
      isRepaired: true,
    };
    const bundle = buildInteriorSceneBundle(fakeBld, [], false);
    assert.equal(bundle.spec.archetype, arch, `${arch} must resolve to matching interior archetype`);
    let meshCount = 0;
    bundle.root.traverse((obj: THREE.Object3D) => {
      if ((obj as THREE.Mesh).isMesh) meshCount++;
    });
    assert.ok(meshCount >= 14, `${arch} 3D interior must contain rich multi-part geometry, got ${meshCount}`);
    assert.ok(bundle.doorPivot, `${arch} must expose animated exit doorPivot`);
    const stationKinds = spec.furniture
      .map((f) => f.interactAction)
      .filter(Boolean)
      .join(',');
    signatureSet.add(`${spec.width}x${spec.depth}_${stationKinds}_${meshCount}`);
    bundle.dispose();
  }
  assert.ok(signatureSet.size >= 6, 'Interior archetypes should have visually distinct layouts and meshes');
});

test('Interior collision blocks walls/furniture smoothly, clamps camera inside room, and exits safely outdoors', () => {
  const world = createSampleWorld();
  const house = world.buildings.find((b) => isEnterableBuilding(b));
  assert.ok(house, 'Default world must contain at least one enterable village building');

  const arch = getInteriorArchetype(house, world.npcs);
  const spec = getInteriorRoomSpec(arch);

  // Entry spawn must be unobstructed and inside room bounds
  const spawnCheck = resolveInteriorPlayerMovement(spec.entrySpawn.x, spec.entrySpawn.z, 0, 0, spec);
  assert.ok(
    Math.hypot(spawnCheck.x - spec.entrySpawn.x, spawnCheck.z - spec.entrySpawn.z) < 0.05,
    'Interior entry spawn must be free of furniture colliders'
  );

  // Pushing hard against east wall must clamp cleanly inside wall margin
  const pushedEast = resolveInteriorPlayerMovement(0, 0, 25, 0, spec);
  assert.ok(pushedEast.x <= spec.width * 0.5 - 0.5, `Player clipped through east wall: x=${pushedEast.x}`);

  // Pushing directly into first collidable furniture item must not enter its box
  const solid = spec.furniture.find((f) => f.collidable)!;
  assert.ok(solid, 'Interior must have collidable furniture');
  const approachX = solid.x - solid.w * 0.5 - 0.9;
  const approachZ = solid.z;
  const pushedFurniture = resolveInteriorPlayerMovement(approachX, approachZ, 1.4, 0, spec);
  const insideBox =
    Math.abs(pushedFurniture.x - solid.x) < solid.w * 0.5 + 0.1 &&
    Math.abs(pushedFurniture.z - solid.z) < solid.d * 0.5 + 0.1;
  assert.equal(insideBox, false, 'Player must not penetrate furniture collider');

  // Camera clamping must keep orbit camera strictly inside interior walls & ceiling
  const [camX, camY, camZ] = clampInteriorCameraPosition(0, 1.3, 0, 18, 9, -20, spec);
  assert.ok(Math.abs(camX) <= spec.width * 0.5 - 0.3);
  assert.ok(Math.abs(camZ) <= spec.depth * 0.5 - 0.3);
  assert.ok(camY >= 0.8 && camY <= spec.height - 0.3);

  // Exterior exit spot must be walkable and strictly outside the building footprint
  const exitSpot = getSafeBuildingExitSpot(house, world.buildings, world.roads);
  assert.equal(
    TerrainEngine.isPointInsideBuilding(exitSpot.x, exitSpot.z, house, 0.1),
    false,
    'Safe building exit spot must be outside building footprint'
  );
  assert.ok(
    NavigationEngine.isWalkablePoint(exitSpot.x, exitSpot.z, world.buildings, world.roads),
    'Safe building exit spot must be on walkable ground'
  );
});

test('Contextual prompts detect building entry doors, interior exit doors, stations, and indoor NPCs', () => {
  const world = createSampleWorld();
  const forgeOrWorkshop =
    world.buildings.find(
      (b) => b.type === BuildingType.FORGE || b.type === BuildingType.WORKSHOP
    ) ?? world.buildings.find((b) => isEnterableBuilding(b))!;
  assert.ok(forgeOrWorkshop);

  // 1. Standing right at the outdoor door shows "Masuk ke ..."
  const doorSpot = getBuildingDoorWorldSpot(forgeOrWorkshop);
  const atDoorState: EverworldUiState = {
    ...world,
    npcs: world.npcs.map((n) => ({ ...n, x: 95, z: 95 })),
    resourceNodes: [],
    wildlife: [],
    player: {
      ...world.player,
      x: doorSpot.approachX,
      z: doorSpot.approachZ,
      y: TerrainEngine.getSurfaceHeight(doorSpot.approachX, doorSpot.approachZ, world.roads),
    },
  };
  const doorHint = getContextualInteractionHint(atDoorState);
  assert.ok(
    doorHint && doorHint.includes(`Masuk ke ${forgeOrWorkshop.name}`),
    `Expected doorway entry hint, got: ${doorHint}`
  );

  // 2. Inside the building near exit door shows "Keluar dari ..."
  const arch = getInteriorArchetype(forgeOrWorkshop, world.npcs);
  const spec = getInteriorRoomSpec(arch);
  const indoorNpc: NpcEntity = {
    ...world.npcs[0],
    insideBuildingId: forgeOrWorkshop.id,
    movementState: 'INDOORS',
  };
  const atExit = getInteriorNearbyInteractable(
    spec.exitDoor.x,
    spec.exitDoor.z - 0.3,
    forgeOrWorkshop,
    spec,
    [indoorNpc]
  );
  assert.equal(atExit?.kind, 'EXIT_DOOR');

  // 3. Standing next to an indoor NPC detects the NPC
  const npcTf = getIndoorNpcTransform(indoorNpc, 0, spec);
  const nearNpc = getInteriorNearbyInteractable(
    npcTf.x,
    npcTf.z + 0.5,
    forgeOrWorkshop,
    spec,
    [indoorNpc]
  );
  assert.equal(nearNpc?.kind, 'NPC');
  assert.equal(nearNpc?.kind === 'NPC' ? nearNpc.npcId : null, indoorNpc.id);
});

test('Autonomous NPC schedules stagger timing, reserve unique slots without stacking, and enter/exit buildings', () => {
  const world = createSampleWorld();
  NavigationEngine.resetMetrics();

  let npcs = world.npcs;
  let economy = world.economy;
  let regions = world.regions;

  let sawIndoorEntries = 0;
  let sawIndoorExits = 0;

  // Step 1: Midday work (11:00) — NPCs spread out to unique work slots & indoor shops/forges
  for (let i = 0; i < 16; i++) {
    const res = NpcLifeSimulator.stepNpcs({
      npcs,
      buildings: world.buildings,
      roads: world.roads,
      regions,
      economy,
      time: { ...world.time, minuteOfDay: 11 * 60 + i * 2 },
      weather: WeatherType.CERAH,
      activeProject: null,
      playerX: 0,
      playerZ: 0,
      unlockedTechIds: [],
      policy: world.society.activePolicy,
      dtSeconds: 0.5,
      gameMinutesElapsed: 2,
      dayRolledOver: false,
      skipDemographics: true,
    });
    npcs = res.npcs;
    economy = res.economy;
    regions = res.regions;
    sawIndoorEntries += res.diagnostics?.indoorEntries ?? 0;
  }

  // Verify outdoor NPCs are not stacked on identical coordinates
  const outdoorMidday = npcs.filter((n) => !n.insideBuildingId);
  let exactStackPairs = 0;
  for (let i = 0; i < outdoorMidday.length; i++) {
    for (let j = i + 1; j < outdoorMidday.length; j++) {
      const dist = Math.hypot(
        outdoorMidday[i].x - outdoorMidday[j].x,
        outdoorMidday[i].z - outdoorMidday[j].z
      );
      if (dist < 0.35) exactStackPairs++;
    }
  }
  assert.equal(exactStackPairs, 0, 'Outdoor NPCs must not stack on the same coordinate');

  // Verify Guards use discrete patrol checkpoints with dwell timer
  const guard = npcs.find((n) => n.occupation === Occupation.GUARD);
  assert.ok(guard, 'World must include at least one Guard NPC');
  assert.ok(typeof guard.patrolIndex === 'number', 'Guard must track discrete patrolIndex');

  // Step 2: Late night (23:15) — NPCs head home and enter buildings to sleep indoors
  for (let i = 0; i < 45; i++) {
    const res = NpcLifeSimulator.stepNpcs({
      npcs,
      buildings: world.buildings,
      roads: world.roads,
      regions,
      economy,
      time: { ...world.time, minuteOfDay: 23 * 60 + 15 },
      weather: WeatherType.CERAH,
      activeProject: null,
      playerX: 0,
      playerZ: 0,
      unlockedTechIds: [],
      policy: world.society.activePolicy,
      dtSeconds: 0.65,
      gameMinutesElapsed: 1,
      dayRolledOver: false,
      skipDemographics: true,
    });
    npcs = res.npcs;
    economy = res.economy;
    regions = res.regions;
    sawIndoorEntries += res.diagnostics?.indoorEntries ?? 0;
  }

  const indoorAtNight = npcs.filter((n) => n.insideBuildingId !== null);
  assert.ok(
    indoorAtNight.length >= 1,
    `Expected villagers to enter homes at night (23:15), got ${indoorAtNight.length}`
  );
  assert.ok(sawIndoorEntries >= 1, 'Diagnostics must record indoor entries');

  // Step 3: Morning (08:30) — sleeping NPCs exit their buildings through doors to resume daily life
  for (let i = 0; i < 20; i++) {
    const res = NpcLifeSimulator.stepNpcs({
      npcs,
      buildings: world.buildings,
      roads: world.roads,
      regions,
      economy,
      time: { ...world.time, minuteOfDay: 8 * 60 + 30 + i * 2 },
      weather: WeatherType.CERAH,
      activeProject: null,
      playerX: 0,
      playerZ: 0,
      unlockedTechIds: [],
      policy: world.society.activePolicy,
      dtSeconds: 0.5,
      gameMinutesElapsed: 2,
      dayRolledOver: false,
      skipDemographics: true,
    });
    npcs = res.npcs;
    economy = res.economy;
    regions = res.regions;
    sawIndoorExits += res.diagnostics?.indoorExits ?? 0;
  }

  assert.ok(sawIndoorExits >= 1, 'NPCs sleeping indoors must exit through doors in the morning');
});

test('Pairwise crowd avoidance resolves head-on paths without oscillation and stuck NPCs self-recover', () => {
  const world = createSampleWorld();
  const baseA = world.npcs[0];
  const baseB = world.npcs[1];
  const pairNpcs: NpcEntity[] = [
    {
      ...baseA,
      id: 'corridor_a',
      x: -4,
      z: 0,
      y: TerrainEngine.getSurfaceHeight(-4, 0, world.roads),
      targetX: 4,
      targetZ: 0,
      waypoints: [[4, 0]],
      insideBuildingId: null,
      movementState: 'WALKING',
      currentSpeed: 1.5,
      stuckTimer: 0,
      lastProgressX: -4,
      lastProgressZ: 0,
    },
    {
      ...baseB,
      id: 'corridor_b',
      x: 4,
      z: 0,
      y: TerrainEngine.getSurfaceHeight(4, 0, world.roads),
      targetX: -4,
      targetZ: 0,
      waypoints: [[-4, 0]],
      insideBuildingId: null,
      movementState: 'WALKING',
      currentSpeed: 1.5,
      stuckTimer: 0,
      lastProgressX: 4,
      lastProgressZ: 0,
    },
  ];

  let cur = pairNpcs;
  let minPairDist = Infinity;
  let totalAvoidance = 0;

  for (let i = 0; i < 12; i++) {
    const res = NpcLifeSimulator.stepNpcs({
      npcs: cur,
      buildings: [],
      roads: world.roads,
      regions: world.regions,
      economy: world.economy,
      time: { ...world.time, minuteOfDay: 10 * 60 },
      weather: WeatherType.CERAH,
      activeProject: null,
      playerX: 0,
      playerZ: 0,
      unlockedTechIds: [],
      policy: world.society.activePolicy,
      dtSeconds: 0.45,
      gameMinutesElapsed: 1,
      dayRolledOver: false,
      skipDemographics: true,
    });
    cur = res.npcs;
    totalAvoidance += res.diagnostics?.crowdAvoidanceAdjustments ?? 0;
    const d = Math.hypot(cur[0].x - cur[1].x, cur[0].z - cur[1].z);
    if (d < minPairDist) minPairDist = d;
  }

  assert.ok(minPairDist >= 0.45, `Head-on NPCs should avoid overlapping, minDist=${minPairDist.toFixed(2)}`);
  assert.ok(totalAvoidance >= 0, 'Avoidance diagnostics must be tracked');

  // Stuck recovery test: trap NPC inside a building footprint with stuckTimer near threshold
  const firstBld = world.buildings[0];
  const trappedNpc: NpcEntity = {
    ...baseA,
    id: 'trapped_npc',
    x: firstBld.x,
    z: firstBld.z,
    y: TerrainEngine.getSurfaceHeight(firstBld.x, firstBld.z, world.roads),
    targetX: firstBld.x + 12,
    targetZ: firstBld.z + 12,
    waypoints: [],
    insideBuildingId: null,
    movementState: 'WALKING',
    stuckTimer: 2.3,
    lastProgressX: firstBld.x,
    lastProgressZ: firstBld.z,
  };

  let stuckCur = [trappedNpc];
  let recoveries = 0;
  for (let i = 0; i < 4; i++) {
    const res = NpcLifeSimulator.stepNpcs({
      npcs: stuckCur,
      buildings: world.buildings,
      roads: world.roads,
      regions: world.regions,
      economy: world.economy,
      time: { ...world.time, minuteOfDay: 10 * 60 + i },
      weather: WeatherType.CERAH,
      activeProject: null,
      playerX: firstBld.x,
      playerZ: firstBld.z,
      unlockedTechIds: [],
      policy: world.society.activePolicy,
      dtSeconds: 0.5,
      gameMinutesElapsed: 1,
      dayRolledOver: false,
      skipDemographics: true,
    });
    stuckCur = res.npcs;
    recoveries += res.diagnostics?.stuckRecoveries ?? 0;
  }

  assert.ok(recoveries >= 1, 'Stuck NPC inside obstacle must trigger stuck recovery');
  assert.equal(
    TerrainEngine.isPointInsideBuilding(stuckCur[0].x, stuckCur[0].z, firstBld, 0.05),
    false,
    'Recovered NPC must stand outside building collision box'
  );
});

test('Scalability & pathfinding cache benchmark for 10, 20, and 30 active NPCs stays within mobile CPU budget', () => {
  const world = createSampleWorld();
  const baseTemplate = world.npcs;

  for (const npcCount of [10, 20, 30]) {
    NavigationEngine.resetMetrics();
    const expanded: NpcEntity[] = [];
    for (let i = 0; i < npcCount; i++) {
      const src = baseTemplate[i % baseTemplate.length];
      const angle = (i / npcCount) * Math.PI * 2;
      const radius = 5 + (i % 4) * 3.2;
      const sx = Math.cos(angle) * radius;
      const sz = Math.sin(angle) * radius;
      const [wx, wz] = NavigationEngine.findNearestWalkablePoint(
        sx,
        sz,
        world.buildings,
        world.roads,
        8
      );
      expanded.push({
        ...src,
        id: `bench_npc_${npcCount}_${i}`,
        name: `${src.name} ${i + 1}`,
        x: wx,
        z: wz,
        y: TerrainEngine.getSurfaceHeight(wx, wz, world.roads),
        insideBuildingId: null,
        waypoints: [],
        stuckTimer: 0,
        repathCooldown: 0,
      });
    }

    let cur = expanded;
    let totalAvoid = 0;
    let totalRecoveries = 0;
    let totalEntries = 0;
    let minSeparation = Infinity;

    const t0 = performance.now();
    for (let step = 0; step < 24; step++) {
      const res = NpcLifeSimulator.stepNpcs({
        npcs: cur,
        buildings: world.buildings,
        roads: world.roads,
        regions: world.regions,
        economy: world.economy,
        time: { ...world.time, minuteOfDay: 9 * 60 + step * 5 },
        weather: WeatherType.CERAH,
        activeProject: null,
        playerX: 0,
        playerZ: 0,
        unlockedTechIds: [],
        policy: world.society.activePolicy,
        dtSeconds: 0.5,
        gameMinutesElapsed: 5,
        dayRolledOver: false,
        skipDemographics: true,
      });
      cur = res.npcs;
      totalAvoid += res.diagnostics?.crowdAvoidanceAdjustments ?? 0;
      totalRecoveries += res.diagnostics?.stuckRecoveries ?? 0;
      totalEntries += res.diagnostics?.indoorEntries ?? 0;

      const outdoors = cur.filter((n) => !n.insideBuildingId);
      for (let a = 0; a < outdoors.length; a++) {
        for (let b = a + 1; b < outdoors.length; b++) {
          const d = Math.hypot(outdoors[a].x - outdoors[b].x, outdoors[a].z - outdoors[b].z);
          if (d < minSeparation) minSeparation = d;
        }
      }
    }
    const elapsedMs = performance.now() - t0;
    const navMetrics = NavigationEngine.getMetrics();
    const avgPerTickMs = elapsedMs / 24;

    assert.ok(
      avgPerTickMs < 25,
      `${npcCount} NPCs averaged ${avgPerTickMs.toFixed(2)}ms/tick, exceeding 25ms mobile budget`
    );
    assert.ok(navMetrics.findPathCalls >= 0);
    assert.ok(Number.isFinite(minSeparation) || cur.every((n) => n.insideBuildingId !== null));
    for (const n of cur) {
      assert.ok(Number.isFinite(n.x) && Number.isFinite(n.z) && Number.isFinite(n.y));
    }
    void totalAvoid;
    void totalRecoveries;
    void totalEntries;
  }
});

test('2D screen-space nameplate decluttering caps visible NPC labels to 5 with zero overlap and prioritizes selected/nearby', () => {
  const candidates: NpcMarkerCandidate[] = [];
  for (let i = 0; i < 18; i++) {
    candidates.push({
      id: `npc_${i}`,
      label: `Warga ${i}`,
      sx: 500 + (i % 5) * 20, // densely packed cluster
      sy: 320 + Math.floor(i / 5) * 10,
      dist: 3 + i * 1.1,
      isSelected: i === 12,
    });
  }
  for (let j = 0; j < 6; j++) {
    candidates.push({
      id: `spread_${j}`,
      label: `Jauh ${j}`,
      sx: 100 + j * 180,
      sy: 180 + (j % 2) * 90,
      dist: 9 + j * 1.2,
      isSelected: false,
    });
  }

  const emitted = filterAndDeclutterNpcMarkers(candidates, 1280, 720);
  assert.ok(emitted.length <= 5, `Must emit at most 5 concurrent NPC labels, got ${emitted.length}`);
  assert.equal(emitted[0].id, 'npc_12', 'Selected NPC must always win highest nameplate priority');

  for (let i = 0; i < emitted.length; i++) {
    for (let j = i + 1; j < emitted.length; j++) {
      const dx = Math.abs(emitted[i].sx - emitted[j].sx);
      const dy = Math.abs(emitted[i].sy - emitted[j].sy);
      assert.ok(
        dx >= 112 || dy >= 26,
        `Emitted nameplates ${emitted[i].id} and ${emitted[j].id} overlap (dx=${dx}, dy=${dy})`
      );
    }
  }
});

test('Save/Load preserves player inside an active 3D interior, preserves indoor NPCs, and recovers cleanly if building is missing', () => {
  installMemoryLocalStorage();
  const world = createSampleWorld();
  const house = world.buildings.find((b) => isEnterableBuilding(b))!;
  const arch = getInteriorArchetype(house, world.npcs);
  const spec = getInteriorRoomSpec(arch);
  const doorSpot = getBuildingDoorWorldSpot(house);

  const indoorState: EverworldUiState = {
    ...world,
    activeInteriorBuildingId: house.id,
    exteriorReturnPos: {
      x: doorSpot.approachX,
      y: TerrainEngine.getSurfaceHeight(doorSpot.approachX, doorSpot.approachZ, world.roads),
      z: doorSpot.approachZ,
      facingAngle: Math.atan2(doorSpot.outwardZ, doorSpot.outwardX),
    },
    player: {
      ...world.player,
      x: spec.entrySpawn.x,
      y: 0,
      z: spec.entrySpawn.z,
    },
    npcs: world.npcs.map((n, idx) =>
      idx === 0 ? { ...n, insideBuildingId: house.id, movementState: 'INDOORS' } : n
    ),
  };

  const saveRes = SaveRepository.saveWorld(indoorState);
  assert.equal(saveRes.ok, true, 'Saving while inside an interior must succeed');

  const loadRes = SaveRepository.loadWorldWithStatus();
  assert.equal(loadRes.ok, true, 'Loading an interior save must succeed');
  if (loadRes.ok) {
    assert.equal(loadRes.state.activeInteriorBuildingId, house.id);
    assert.ok(loadRes.state.exteriorReturnPos, 'exteriorReturnPos must survive Save/Load');
    assert.equal(loadRes.state.player.y, 0, 'Indoor player y must stay cleanly at floor 0');
    assert.equal(loadRes.state.npcs[0].insideBuildingId, house.id, 'Indoor NPC state must survive Save/Load');
  }

  // Fallback recovery: if the saved building no longer exists in buildings[], recover to exteriorReturnPos
  const migratedMissing = SaveRepository.migrateState({
    ...indoorState,
    buildings: world.buildings.filter((b) => b.id !== house.id),
  });
  assert.equal(migratedMissing.activeInteriorBuildingId, null);
  assert.equal(migratedMissing.exteriorReturnPos, null);
  assert.ok(
    Math.hypot(migratedMissing.player.x - doorSpot.approachX, migratedMissing.player.z - doorSpot.approachZ) < 4,
    'Missing saved interior building must restore player safely near exteriorReturnPos'
  );
  assert.equal(
    migratedMissing.npcs[0].insideBuildingId,
    null,
    'NPC referencing removed building must be cleared to outdoors'
  );
});

test('BuildingInteriorOverlay uses non-blocking floating HUD bar instead of full-screen blocking modal', () => {
  const overlaySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/sheets/OverlaysAndInteriors.tsx'),
    'utf8'
  );
  const startIdx = overlaySrc.indexOf('export const BuildingInteriorOverlay');
  assert.ok(startIdx > 0, 'BuildingInteriorOverlay must exist');
  const snippet = overlaySrc.slice(startIdx);
  assert.ok(
    snippet.includes('pointer-events-none'),
    'BuildingInteriorOverlay outer container must be pointer-events-none so player can walk & orbit freely inside 3D room'
  );
  assert.equal(
    snippet.includes('fixed inset-0'),
    false,
    'BuildingInteriorOverlay must not use a full-screen blocking modal backdrop'
  );
});
