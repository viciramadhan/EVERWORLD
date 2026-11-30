import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveRepository } from '../src/data/saveRepository';
import { NavigationEngine } from '../src/engine/navigationEngine';
import { NpcLifeSimulator } from '../src/engine/npcLifeSimulator';
import { TerrainEngine } from '../src/engine/terrainEngine';
import { WorldSimulationFactory } from '../src/engine/worldSimulationFactory';
import { Building, BuildingType } from '../src/model/worldModels';

test('all initial villagers spawn outside their houses and walk to work/trade routes', () => {
  const world = WorldSimulationFactory.createNewWorld();
  for (const npc of world.npcs) {
    const inside = world.buildings.find((b) =>
      TerrainEngine.isPointInsideBuilding(npc.x, npc.z, b, 0.2)
    );
    assert.equal(inside, undefined, `${npc.name} spawned inside ${inside?.name}`);
  }

  let cur = world;
  const startPositions = new Map(cur.npcs.map((n) => [n.id, [n.x, n.z] as const]));

  for (let i = 0; i < 40; i++) {
    const res = NpcLifeSimulator.stepNpcs({
      npcs: cur.npcs,
      buildings: cur.buildings,
      roads: cur.roads,
      regions: cur.regions,
      economy: cur.economy,
      time: cur.time,
      weather: cur.weather,
      activeProject: null,
      playerX: cur.player.x,
      playerZ: cur.player.z,
      unlockedTechIds: cur.unlockedTechIds,
      policy: cur.society.activePolicy,
      dtSeconds: 0.5,
      gameMinutesElapsed: 1.25,
      dayRolledOver: false,
      skipDemographics: true,
    });
    cur = { ...cur, npcs: res.npcs, economy: res.economy, regions: res.regions };
  }

  let movedCount = 0;
  for (const npc of cur.npcs) {
    const [sx, sz] = startPositions.get(npc.id)!;
    if (Math.hypot(npc.x - sx, npc.z - sz) > 2.0) movedCount++;
    const inside = cur.buildings.find((b) =>
      TerrainEngine.isPointInsideBuilding(npc.x, npc.z, b, 0.05)
    );
    assert.equal(inside, undefined, `${npc.name} ended up stuck inside ${inside?.name}`);
  }

  assert.ok(movedCount >= cur.npcs.length - 1, `Expected villagers to leave houses, moved=${movedCount}/${cur.npcs.length}`);

  const lestari = cur.npcs.find((n) => n.id === 'npc_08');
  assert.ok(lestari, 'Lestari should exist');
  assert.ok(lestari.currentAction.includes('Karavan'), `Caravan trader Lestari should travel, got: ${lestari.currentAction}`);
});

test('villagers rest at night and exit cleanly again in the morning without getting trapped', () => {
  let cur = WorldSimulationFactory.createNewWorld();
  cur = { ...cur, time: { ...cur.time, minuteOfDay: 1380 } }; // 23:00

  for (let i = 0; i < 50; i++) {
    const res = NpcLifeSimulator.stepNpcs({
      npcs: cur.npcs,
      buildings: cur.buildings,
      roads: cur.roads,
      regions: cur.regions,
      economy: cur.economy,
      time: cur.time,
      weather: cur.weather,
      activeProject: null,
      playerX: 18,
      playerZ: 0,
      unlockedTechIds: [],
      policy: cur.society.activePolicy,
      dtSeconds: 0.5,
      gameMinutesElapsed: 1.25,
      dayRolledOver: false,
      skipDemographics: true,
    });
    cur = { ...cur, npcs: res.npcs };
  }

  // Morning wakeup at 08:00
  cur = { ...cur, time: { ...cur.time, minuteOfDay: 480 } };
  for (let i = 0; i < 50; i++) {
    const res = NpcLifeSimulator.stepNpcs({
      npcs: cur.npcs,
      buildings: cur.buildings,
      roads: cur.roads,
      regions: cur.regions,
      economy: cur.economy,
      time: cur.time,
      weather: cur.weather,
      activeProject: null,
      playerX: 18,
      playerZ: 0,
      unlockedTechIds: [],
      policy: cur.society.activePolicy,
      dtSeconds: 0.5,
      gameMinutesElapsed: 1.25,
      dayRolledOver: false,
      skipDemographics: true,
    });
    cur = { ...cur, npcs: res.npcs };
  }

  for (const npc of cur.npcs) {
    const home = cur.buildings.find((b) => b.id === npc.homeBuildingId);
    assert.ok(home);
    if (!npc.isCaravan) {
      const distFromHome = Math.hypot(npc.x - home.x, npc.z - home.z);
      assert.ok(distFromHome > 3.0, `${npc.name} stayed stuck near home (${distFromHome.toFixed(2)}m)`);
    }
    const inside = cur.buildings.find((b) =>
      TerrainEngine.isPointInsideBuilding(npc.x, npc.z, b, 0.05)
    );
    assert.equal(inside, undefined, `${npc.name} stuck inside ${inside?.name} in the morning`);
  }
});

test('NavigationEngine and SaveRepository rescue NPCs trapped inside rotated or large buildings', () => {
  const world = WorldSimulationFactory.createNewWorld();
  const inn: Building = {
    id: 'bld_test_inn',
    type: BuildingType.INN,
    name: 'Penginapan Uji',
    x: 18,
    z: 12,
    y: TerrainEngine.getHeight(18, 12),
    regionId: 'reg_everdale',
    rotationDeg: 90,
    condition: 100,
    needsRepair: false,
    isRepaired: true,
    level: 1,
    ownerNpcIds: [],
    isPlayerBuilt: true,
    builtByArchitect: false,
    hasInterior: true,
    furniture: [],
  };
  const buildings = [...world.buildings, inn];
  const path = NavigationEngine.findPath(18, 12, 18, 0, buildings, world.roads);
  assert.ok(path.length >= 1, 'Expected escape path out of rotated INN');
  assert.equal(
    TerrainEngine.isPointInsideBuilding(path[0][0], path[0][1], inn, 0.2),
    false,
    'First escape waypoint should be outside the building footprint'
  );

  const trappedState = {
    ...world,
    buildings,
    npcs: world.npcs.map((n, idx) =>
      idx === 0 ? { ...n, x: inn.x, z: inn.z, homeBuildingId: inn.id } : n
    ),
  };
  const migrated = SaveRepository.migrateState(trappedState);
  assert.equal(
    TerrainEngine.isPointInsideBuilding(migrated.npcs[0].x, migrated.npcs[0].z, inn, 0.15),
    false,
    'SaveRepository.migrateState should rescue NPC trapped inside building'
  );
});
