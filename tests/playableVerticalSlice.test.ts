import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveRepository } from '../src/data/saveRepository';
import { EconomyEngine } from '../src/engine/economyEngine';
import { LivingMythosOrchestrator } from '../src/engine/livingMythosOrchestrator';
import { NpcLifeSimulator } from '../src/engine/npcLifeSimulator';
import { ObjectRepairEngine } from '../src/engine/objectRepairEngine';
import { TechAndPoliticsEngine } from '../src/engine/techAndPoliticsEngine';
import { TerrainEngine } from '../src/engine/terrainEngine';
import { WorldSimulationFactory } from '../src/engine/worldSimulationFactory';
import {
  GAME_TECH_TREE,
  VillagePolicy,
  WorldType,
  createDefaultWorldConfig,
} from '../src/model/blueprintModels';
import {
  BUILDING_TYPE_META,
  Building,
  BuildingType,
  GAME_RECIPES,
  NpcLodTier,
  Occupation,
  RESOURCE_NODE_META,
  ResourceItem,
  Season,
  WeatherType,
  WorldSheet,
} from '../src/model/worldModels';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (idx: number) => Array.from(store.keys())[idx] ?? null,
    get length() {
      return store.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return { store, mockStorage };
}

test('Vertical Slice 1 — Runtime spatial integrity across all 8 regions, bridges, and build bounds', () => {
  const survivalWorld = WorldSimulationFactory.createNewWorld();
  assert.equal(survivalWorld.regions.length, 10, 'Survival world should contain 10 core, outer & frontier settlements');

  const world = WorldSimulationFactory.createNewWorld({
    ...createDefaultWorldConfig(),
    worldType: WorldType.FANTASY,
  });
  assert.equal(world.regions.length, 11, 'Fantasy world should contain all 11 settlements/regions');

  // Every region has finite terrain height, valid chunk coordinates, and at least one building
  for (const reg of world.regions) {
    const h = TerrainEngine.getHeight(reg.centerX, reg.centerZ);
    assert.ok(Number.isFinite(h), `Finite height at ${reg.name}`);
    const [cx, cz] = TerrainEngine.getChunkCoords(reg.centerX, reg.centerZ);
    assert.ok(Number.isInteger(cx) && Number.isInteger(cz), `Integer chunk coords for ${reg.name}`);
    const localBlds = world.buildings.filter((b) => b.regionId === reg.id);
    assert.ok(localBlds.length > 0, `${reg.name} should contain initial structures`);
  }

  // Bridges lift walkable surface above WATER_LEVEL
  const bridges = world.roads.filter((r) => r.isBridge);
  assert.ok(bridges.length >= 1, 'World should include road bridges over water');
  for (const br of bridges) {
    const mx = (br.x1 + br.x2) * 0.5;
    const mz = (br.z1 + br.z2) * 0.5;
    const surf = TerrainEngine.getSurfaceHeight(mx, mz, world.roads);
    assert.ok(surf > TerrainEngine.WATER_LEVEL, `Bridge midpoint surface (${surf}) must stay above water`);
    assert.ok(TerrainEngine.isOnBridge(mx, mz, world.roads), 'Bridge midpoint must register as on-bridge');
  }

  // No initial NPC spawns inside a building
  for (const npc of world.npcs) {
    const inside = world.buildings.find((b) =>
      TerrainEngine.isPointInsideBuilding(npc.x, npc.z, b, 0.05)
    );
    assert.equal(inside, undefined, `Initial NPC ${npc.name} must not spawn inside ${inside?.name}`);
  }

  // Build site boundary guard rejects out-of-bounds placements
  assert.equal(
    TerrainEngine.isValidBuildSite(TerrainEngine.WORLD_MAX + 24, 0, 4, 4, world.buildings, world.resourceNodes),
    false,
    'Out-of-bounds build site must be rejected'
  );
  assert.equal(
    TerrainEngine.isValidBuildSite(Number.NaN, 0, 4, 4, world.buildings, world.resourceNodes),
    false,
    'NaN build site must be rejected'
  );
});

test('Vertical Slice 2 — Living Civilization: daily routines, Inn socializing, 6-region caravans, and distant BACKGROUND LOD safety', () => {
  const world = WorldSimulationFactory.createNewWorld();

  // A. Daytime work step (09:00)
  const dayRes = NpcLifeSimulator.stepNpcs({
    npcs: world.npcs,
    buildings: world.buildings,
    roads: world.roads,
    regions: world.regions,
    economy: world.economy,
    time: { minuteOfDay: 9 * 60, day: 1, year: 1, season: Season.SEMI },
    weather: WeatherType.CERAH,
    activeProject: null,
    playerX: 18,
    playerZ: 0,
    unlockedTechIds: [],
    policy: VillagePolicy.BALANCED_CHARTER,
    dtSeconds: 1.5,
    gameMinutesElapsed: 20,
    dayRolledOver: false,
    skipDemographics: true,
  });
  const activeWorkers = dayRes.npcs.filter(
    (n) =>
      n.occupation !== Occupation.STUDENT &&
      n.occupation !== Occupation.UNEMPLOYED &&
      !n.isCaravan
  );
  assert.ok(activeWorkers.length >= 10, 'World should have active working citizens across professions');
  assert.ok(
    activeWorkers.some((n) => n.currentAction.length > 0 && !n.currentAction.startsWith('Beristirahat')),
    'Workers should execute daytime profession routines'
  );

  // B. Evening socializing at BOTH Plaza AND Inn (18:30)
  // Place citizens close to their evening spots with lowered social need to verify recovery
  const eveSeedNpcs = dayRes.npcs.map((n) => ({
    ...n,
    social: 40,
  }));
  // Run multiple steps at 18:30 so evening destinations assign & arrival recovers social need
  let eveNpcs = eveSeedNpcs;
  let eveEcon = dayRes.economy;
  let eveRegions = dayRes.regions;
  for (let i = 0; i < 2; i++) {
    const step = NpcLifeSimulator.stepNpcs({
      npcs: eveNpcs.map((n) => ({ ...n, x: n.targetX || n.x, z: n.targetZ || n.z })),
      buildings: world.buildings,
      roads: world.roads,
      regions: eveRegions,
      economy: eveEcon,
      time: { minuteOfDay: 18 * 60 + 30, day: 1, year: 1, season: Season.SEMI },
      weather: WeatherType.CERAH,
      activeProject: null,
      playerX: 18,
      playerZ: 0,
      unlockedTechIds: [],
      policy: VillagePolicy.BALANCED_CHARTER,
      dtSeconds: 1.0,
      gameMinutesElapsed: 25,
      dayRolledOver: false,
      skipDemographics: true,
    });
    eveNpcs = step.npcs;
    eveEcon = step.economy;
    eveRegions = step.regions;
  }
  const innSocializers = eveNpcs.filter((n) => n.currentAction.startsWith('Berkumpul di'));
  const plazaSocializers = eveNpcs.filter((n) => n.currentAction.startsWith('Bersosialisasi'));
  assert.ok(innSocializers.length > 0, 'Some evening citizens should gather at the Inn');
  assert.ok(plazaSocializers.length > 0, 'Some evening citizens should socialize at the Plaza');
  assert.ok(
    innSocializers.some((n) => n.social > 40),
    'Citizens gathering at the Inn must recover social need'
  );

  // C. Nighttime sleep step (23:00) restores energy when at home
  const nightNpcsAtHome = eveNpcs.map((n) => {
    const homeBld = world.buildings.find((b) => b.id === n.homeBuildingId);
    const [hx, hz] = homeBld
      ? TerrainEngine.getSafeBuildingApproachSpot(homeBld, world.buildings, world.roads, 0, 1.0)
      : [n.x, n.z];
    return {
      ...n,
      energy: 35,
      x: hx,
      z: hz,
    };
  });
  const nightRes = NpcLifeSimulator.stepNpcs({
    npcs: nightNpcsAtHome,
    buildings: world.buildings,
    roads: world.roads,
    regions: eveRegions,
    economy: eveEcon,
    time: { minuteOfDay: 23 * 60, day: 1, year: 1, season: Season.SEMI },
    weather: WeatherType.CERAH,
    activeProject: null,
    playerX: 18,
    playerZ: 0,
    unlockedTechIds: [],
    policy: VillagePolicy.BALANCED_CHARTER,
    dtSeconds: 1.0,
    gameMinutesElapsed: 30,
    dayRolledOver: false,
    skipDemographics: true,
  });
  const sleepers = nightRes.npcs.filter((n) => !n.isCaravan && n.currentAction.startsWith('Beristirahat'));
  assert.ok(sleepers.length > 0, 'Citizens should rest at night');
  assert.ok(
    sleepers.some((n) => n.energy > 35),
    'Resting citizens at home must recover energy'
  );

  // D. All 6 caravan stops yield authentic regional trade goods & treasury
  let caravanEcon = world.economy;
  const stops = [
    'Pelabuhan Oakhaven',
    'Pos Tambang Ironcrest',
    'Pasar Sunmeadow',
    'Teluk Coralbay',
    'Benteng Frostpeak',
    'Pasar Everdale',
  ];
  const initFood = caravanEcon.foodSupply;
  const initWood = caravanEcon.woodSupply;
  const initStone = caravanEcon.stoneSupply;
  const initOre = caravanEcon.oreSupply;
  const initTreasury = caravanEcon.treasury;
  for (const stop of stops) {
    caravanEcon = EconomyEngine.processCaravanTrade(caravanEcon, 'Karavan Uji', stop);
  }
  assert.ok(caravanEcon.foodSupply > initFood + 10, 'Caravan circuit increases food supply');
  assert.ok(caravanEcon.woodSupply > initWood + 5, 'Caravan circuit increases wood supply');
  assert.ok(caravanEcon.stoneSupply >= initStone + 4, 'Caravan circuit delivers stone from mining regions');
  assert.ok(caravanEcon.oreSupply >= initOre + 5, 'Caravan circuit delivers ore from Ironcrest & Frostpeak');
  assert.ok(caravanEcon.treasury >= initTreasury + 95, 'Caravan circuit grows settlement treasury');

  // E. Distant BACKGROUND LOD NPCs stay outside buildings & off deep water over 20 steps
  let bgNpcs = world.npcs;
  let bgEcon = world.economy;
  let bgRegions = world.regions;
  for (let tick = 0; tick < 20; tick++) {
    const res = NpcLifeSimulator.stepNpcs({
      npcs: bgNpcs,
      buildings: world.buildings,
      roads: world.roads,
      regions: bgRegions,
      economy: bgEcon,
      time: { minuteOfDay: 10 * 60 + tick * 5, day: 1, year: 1, season: Season.SEMI },
      weather: WeatherType.CERAH,
      activeProject: null,
      playerX: -145, // Far away so almost all NPCs are in BACKGROUND LOD
      playerZ: -145,
      unlockedTechIds: [],
      policy: VillagePolicy.BALANCED_CHARTER,
      dtSeconds: 1.0,
      gameMinutesElapsed: 5,
      dayRolledOver: false,
      skipDemographics: true,
    });
    bgNpcs = res.npcs;
    bgEcon = res.economy;
    bgRegions = res.regions;
  }
  const backgroundTierNpcs = bgNpcs.filter((n) => n.lodTier === NpcLodTier.BACKGROUND);
  assert.ok(backgroundTierNpcs.length > 0, 'Distant player should put village NPCs in BACKGROUND LOD');
  for (const npc of backgroundTierNpcs) {
    assert.ok(Number.isFinite(npc.x) && Number.isFinite(npc.z), `Finite position for distant NPC ${npc.name}`);
    const trapped = world.buildings.find((b) =>
      TerrainEngine.isPointInsideBuilding(npc.x, npc.z, b, 0.05)
    );
    assert.equal(trapped, undefined, `Distant NPC ${npc.name} must not clip inside ${trapped?.name}`);
  }
});

test('Vertical Slice 3 — Connected Gameplay Loop: Gather -> Craft -> Build/Repair -> Trade -> Tech/Policy', () => {
  const world = WorldSimulationFactory.createNewWorld();

  // 1. Gathering simulation: harvest wood & stone nodes
  const treeNode = world.resourceNodes.find((n) => n.remaining > 0 && RESOURCE_NODE_META[n.type].yieldItem === ResourceItem.WOOD);
  const rockNode = world.resourceNodes.find((n) => n.remaining > 0 && RESOURCE_NODE_META[n.type].yieldItem === ResourceItem.STONE);
  assert.ok(treeNode && rockNode, 'World must have harvestable wood and stone nodes');

  const inv: Partial<Record<ResourceItem, number>> = { ...world.player.inventory };
  inv[ResourceItem.WOOD] = (inv[ResourceItem.WOOD] ?? 0) + 12;
  inv[ResourceItem.STONE] = (inv[ResourceItem.STONE] ?? 0) + 10;
  inv[ResourceItem.ORE] = (inv[ResourceItem.ORE] ?? 0) + 4;

  // 2. Crafting: craft Plank from Wood
  const plankRecipe = GAME_RECIPES.find((r) => r.output === ResourceItem.PLANK);
  assert.ok(plankRecipe, 'Plank recipe must exist');
  for (const [k, req] of Object.entries(plankRecipe.ingredients)) {
    const ri = k as ResourceItem;
    assert.ok((inv[ri] ?? 0) >= (req ?? 0), `Enough ${ri} to craft ${plankRecipe.output}`);
    inv[ri] = (inv[ri] ?? 0) - (req ?? 0);
  }
  inv[plankRecipe.output] = (inv[plankRecipe.output] ?? 0) + plankRecipe.outputAmount;
  assert.ok((inv[ResourceItem.PLANK] ?? 0) >= plankRecipe.outputAmount);

  // 3. Building & Repair -> Economy & Era recalculation
  const cabinMeta = BUILDING_TYPE_META[BuildingType.PLAYER_CABIN];
  assert.ok(cabinMeta.woodCost > 0 && cabinMeta.stoneCost > 0, 'Player cabin has valid material costs');
  const playerCabin: Building = {
    id: 'bld_player_slice_1',
    type: BuildingType.PLAYER_CABIN,
    name: 'Pondok Pengembara #1',
    x: 4,
    z: 6,
    y: TerrainEngine.getHeight(4, 6),
    regionId: 'reg_everdale',
    rotationDeg: 0,
    condition: 60,
    needsRepair: true,
    isRepaired: false,
    level: 1,
    ownerNpcIds: [],
    isPlayerBuilt: true,
    builtByArchitect: false,
    hasInterior: true,
    furniture: ['Tempat Tidur', 'Peti Simpan'],
  };
  const repairedCabin = ObjectRepairEngine.validateAndCompleteRepair(playerCabin);
  assert.equal(repairedCabin.condition, 100, 'Repair restores building condition to 100');
  assert.equal(repairedCabin.needsRepair, false, 'Repair clears needsRepair flag');

  const nextBuildings = [...world.buildings, repairedCabin];
  const [econAfterBuild, regionsAfterBuild] = EconomyEngine.updateSettlementEconomy(
    world.economy,
    world.npcs,
    nextBuildings,
    world.regions
  );
  assert.ok(econAfterBuild.prosperity >= world.economy.prosperity, 'Building & repair maintain/improve prosperity');
  assert.ok(
    econAfterBuild.marketPrices[ResourceItem.BREAD] !== undefined &&
      econAfterBuild.marketPrices[ResourceItem.PLANK] !== undefined &&
      econAfterBuild.marketPrices[ResourceItem.INGOT] !== undefined,
    'Derived goods (BREAD, PLANK, INGOT) must have live dynamic prices'
  );

  // 4. Trading: Buy, Sell, and Donate dynamically update supplies, treasury, tradeHistory & prices
  const woodBeforeBuy = econAfterBuild.woodSupply;
  const treasuryBeforeBuy = econAfterBuild.treasury;
  const [econAfterBuy, regAfterBuy] = EconomyEngine.applyPlayerBuy(
    econAfterBuild,
    ResourceItem.WOOD,
    4,
    world.npcs,
    nextBuildings,
    regionsAfterBuild
  );
  assert.equal(econAfterBuy.woodSupply, Math.max(0, woodBeforeBuy - 1), 'Buying wood decrements woodSupply');
  assert.equal(econAfterBuy.treasury, treasuryBeforeBuy + 4, 'Buying wood increments village treasury');
  assert.ok(
    econAfterBuy.tradeHistory[econAfterBuy.tradeHistory.length - 1].includes('membeli'),
    'Buy trade logged in tradeHistory'
  );

  const [econAfterSell, regAfterSell] = EconomyEngine.applyPlayerSell(
    econAfterBuy,
    ResourceItem.PLANK,
    8,
    world.npcs,
    nextBuildings,
    regAfterBuy
  );
  assert.equal(econAfterSell.woodSupply, econAfterBuy.woodSupply + 2, 'Selling plank adds 2 woodSupply');
  assert.equal(econAfterSell.treasury, Math.max(0, econAfterBuy.treasury - 8), 'Selling plank spends village treasury');

  const [econAfterDonate] = EconomyEngine.applyPlayerDonation(
    econAfterSell,
    4,
    3,
    world.npcs,
    nextBuildings,
    regAfterSell
  );
  assert.equal(econAfterDonate.woodSupply, econAfterSell.woodSupply + 4, 'Donation boosts woodSupply');
  assert.equal(econAfterDonate.stoneSupply, econAfterSell.stoneSupply + 3, 'Donation boosts stoneSupply');
  assert.ok(econAfterDonate.prosperity >= econAfterSell.prosperity, 'Donation improves prosperity');

  // 5. Tech & Politics progression
  const firstTech = GAME_TECH_TREE[0];
  const richState = {
    ...world,
    buildings: nextBuildings,
    economy: econAfterDonate,
    player: {
      ...world.player,
      coins: 500,
      inventory: {
        ...inv,
        [ResourceItem.ORE]: 20,
        [ResourceItem.MANA_CRYSTAL]: 20,
      },
    },
  };
  const afterTech = TechAndPoliticsEngine.researchTechnology(richState, firstTech);
  assert.ok(afterTech.unlockedTechIds.includes(firstTech.id), 'Tech research unlocks selected node');
  const afterPolicy = TechAndPoliticsEngine.enactPolicy(afterTech, VillagePolicy.FOOD_SUBSIDY);
  assert.equal(afterPolicy.society.activePolicy, VillagePolicy.FOOD_SUBSIDY, 'Policy enactment updates activePolicy');
});

test('Vertical Slice 4 — Save v8 continuity, corruption recovery with primary self-healing, trapped player rescue, and bounded offline catch-up', () => {
  const { store } = installMemoryLocalStorage();
  const world = WorldSimulationFactory.createNewWorld();

  // Save #1 (will rotate into rolling snap_0 after Save #3)
  const state1 = {
    ...world,
    isPaused: true,
    placementType: BuildingType.CAMPFIRE,
    activeSheet: WorldSheet.MARKET,
    player: { ...world.player, coins: 111 },
  };
  assert.equal(SaveRepository.saveWorld(state1).ok, true);

  // Save #2 (will rotate into _bak after Save #3)
  const state2 = { ...world, player: { ...world.player, coins: 222 } };
  assert.equal(SaveRepository.saveWorld(state2).ok, true);

  // Save #3 (primary)
  const state3 = { ...world, player: { ...world.player, coins: 333 } };
  assert.equal(SaveRepository.saveWorld(state3).ok, true);

  // Round-trip load sanitizes transient flags and preserves coins
  const loadOk = SaveRepository.loadWorldWithStatus();
  assert.equal(loadOk.ok, true);
  if (loadOk.ok) {
    assert.equal(loadOk.recoveredFromBackup, false);
    assert.equal(loadOk.state.player.coins, 333);
    assert.equal(loadOk.state.isPaused, false);
    assert.equal(loadOk.state.placementType, null);
    assert.equal(loadOk.state.activeSheet, WorldSheet.NONE);
  }

  // Corrupt primary save -> recover from _bak (coins === 222) cleanly without mutating storage
  store.set('everworld_world_save', '{"broken_json":');
  const recBak = SaveRepository.loadWorldWithStatus();
  assert.equal(recBak.ok, true);
  if (recBak.ok) {
    assert.equal(recBak.recoveredFromBackup, true, 'Should recover from backup when primary is corrupt');
    assert.equal(recBak.state.player.coins, 222, 'Recovered backup must match state #2');
  }

  // Corrupt BOTH primary AND backup -> recover from rolling snapshot (coins === 111)
  store.set('everworld_world_save', 'CORRUPT_PRIMARY');
  store.set('everworld_world_save_bak', 'CORRUPT_BACKUP');
  const recSnap = SaveRepository.loadWorldWithStatus();
  assert.equal(recSnap.ok, true);
  if (recSnap.ok) {
    assert.equal(recSnap.recoveredFromBackup, true, 'Should recover from rolling snapshot');
    assert.equal(recSnap.state.player.coins, 111, 'Rolling snapshot must restore state #1');
  }

  // Migrate rescues trapped player (inside a building) and clears ghost equippedTool
  const targetBld = world.buildings[0];
  const brokenPlayerState = {
    ...world,
    isPaused: true,
    placementType: BuildingType.FORGE,
    player: {
      ...world.player,
      x: targetBld.x,
      z: targetBld.z,
      equippedTool: ResourceItem.IRON_TOOLS,
      inventory: { [ResourceItem.WOOD]: 5 },
    },
  };
  const migrated = SaveRepository.migrateState(brokenPlayerState);
  assert.equal(
    TerrainEngine.isPointInsideBuilding(migrated.player.x, migrated.player.z, targetBld, 0.1),
    false,
    'Trapped player must be rescued outside building on migrate'
  );
  assert.equal(migrated.player.equippedTool, null, 'Ghost equippedTool with 0 inventory must be cleared');
  assert.equal(migrated.isPaused, false, 'Migrated state must not remain paused');
  assert.equal(migrated.placementType, null, 'Migrated state must clear placementType');

  // Bounded offline catch-up advances clock monotonically with zero NaN
  const prevSec = migrated.livingMythos!.clock.everworldSimulationSeconds;
  const catchup = SaveRepository.runBoundedOfflineCatchup(migrated, 6);
  const nextSec = catchup.state.livingMythos!.clock.everworldSimulationSeconds;
  assert.ok(nextSec > prevSec, 'Offline catch-up must advance authoritative MasterWorldClock forward');
  assert.equal(catchup.summary.simulatedGameHours, 6, 'Offline catch-up summary reports 6 simulated hours');
  assert.ok(Number.isFinite(catchup.state.economy.prosperity), 'Prosperity remains finite after offline catch-up');

  // Verify advanceWorldTime time-skip also preserves all invariants
  const timeSkip = LivingMythosOrchestrator.advanceWorldTime(catchup.state, {
    gameHours: 4,
    bypassPause: true,
    ignoreFreeze: true,
    replenishMinerals: true,
  });
  assert.equal(timeSkip.simulatedHours, 4);
  assert.ok(
    timeSkip.state.livingMythos!.clock.everworldSimulationSeconds > nextSec,
    'Time-skip advances authoritative clock cleanly'
  );
});
