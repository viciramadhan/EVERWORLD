import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveRepository } from '../src/data/saveRepository';
import { NavigationEngine } from '../src/engine/navigationEngine';
import { NpcLifeSimulator } from '../src/engine/npcLifeSimulator';
import { TerrainEngine } from '../src/engine/terrainEngine';
import { WorldSimulationFactory } from '../src/engine/worldSimulationFactory';
import {
  GEMINI_NPC_MODEL,
  enforceMaxTwoSentences,
  parseAndSanitizeNpcAiResponse,
  validateNpcChatPayload,
} from '../src/server/npcAiService';
import { createDefaultHeroProfile, createDefaultWorldConfig } from '../src/model/blueprintModels';
import { NpcEntity, WeatherType } from '../src/model/worldModels';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

test('Gemini NPC AI uses latest Gemini Flash model alias', () => {
  assert.equal(GEMINI_NPC_MODEL, 'gemini-4-hydrogen');
});

test('validateNpcChatPayload validates and sanitizes player chat requests', () => {
  const rejectedEmpty = validateNpcChatPayload({
    playerMessage: '   ',
    npc: { id: 'npc_1', name: 'Budi' },
  });
  assert.equal(rejectedEmpty.ok, false);

  const rejectedNoNpc = validateNpcChatPayload({
    playerMessage: 'Halo!',
  });
  assert.equal(rejectedNoNpc.ok, false);

  const valid = validateNpcChatPayload({
    playerMessage: 'Halo, bagaimana hasil panenmu hari ini?',
    npc: {
      id: 'npc_farmer_1',
      name: 'Sari',
      ageYears: 28,
      occupation: 'Petani',
      personality: 'Ramah',
      currentAction: 'Menggarap Ladang Pagi',
      currentEmotion: 'senang',
      relationshipWithPlayer: 45,
      energy: 82,
      hunger: 76,
      happiness: 84,
      memoryLog: Array.from({ length: 18 }, (_, i) => `Memori ke-${i + 1}`),
      chatHistory: [
        { role: 'player', text: 'Selamat pagi!' },
        { role: 'npc', text: 'Pagi juga, pengembara!' },
      ],
    },
    worldContext: {
      worldName: 'Everworld',
      playerName: 'Aria',
      regionName: 'Lembah Everdale',
      timeFormatted: '09:15',
      season: 'Musim Semi',
      weather: 'Cerah',
      day: 3,
      year: 1,
      recentEvents: ['Pasar desa ramai dikunjungi karavan.'],
    },
  });

  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.npc.memoryLog.length, 12);
    assert.equal(valid.data.npc.currentEmotion, 'senang');
    assert.equal(valid.data.npc.chatHistory.length, 2);
  }
});

test('parseAndSanitizeNpcAiResponse enforces max 2 sentences and structured enum fields', () => {
  const twoSentenceClip = enforceMaxTwoSentences(
    'Selamat datang di ladang kami! Panen gandum tahun ini sangat melimpah. Semoga kau betah tinggal di desa ini selamanya.'
  );
  assert.equal(
    twoSentenceClip,
    'Selamat datang di ladang kami! Panen gandum tahun ini sangat melimpah.'
  );

  const parsedGift = parseAndSanitizeNpcAiResponse(
    JSON.stringify({
      dialog: 'Terima kasih sudah membantu desa! Ambillah roti hangat ini untuk perjalananmu. Jangan lupa mampir lagi.',
      emosi: 'senang',
      aksi: 'memberi_item',
      item: 'BREAD',
      ringkasan_memori: 'Pemain menyapa ramah dan diberi roti hangat.',
    })
  );
  assert.equal(parsedGift.emosi, 'senang');
  assert.equal(parsedGift.aksi, 'memberi_item');
  assert.equal(parsedGift.item, 'BREAD');
  assert.equal(
    parsedGift.dialog,
    'Terima kasih sudah membantu desa! Ambillah roti hangat ini untuk perjalananmu.'
  );

  const parsedFlee = parseAndSanitizeNpcAiResponse(
    '```json\n{"dialog":"Menjauhlah dariku sekarang!","emosi":"takut","aksi":"menjauh","item":"BREAD","ringkasan_memori":"Merasa terancam oleh ucapan pemain."}\n```'
  );
  assert.equal(parsedFlee.emosi, 'takut');
  assert.equal(parsedFlee.aksi, 'menjauh');
  // Item is forced to NONE when aksi !== memberi_item
  assert.equal(parsedFlee.item, 'NONE');
});

test('NpcLifeSimulator executes autonomous mendekati_pemain, menjauh, diam and expires cleanly', () => {
  const config = createDefaultWorldConfig();
  TerrainEngine.configure(config);
  const world = WorldSimulationFactory.createNewWorld(config, createDefaultHeroProfile());

  // Pick guaranteed walkable open coordinates near village spawn
  const playerX = world.player.x;
  const playerZ = world.player.z;
  const [startNpcX, startNpcZ] = NavigationEngine.findNearestWalkablePoint(
    playerX + 5.5,
    playerZ + 1.5,
    world.buildings,
    world.roads,
    12
  );

  const baseNpc = {
    ...world.npcs[0],
    insideBuildingId: null,
    isCaravan: false,
    x: startNpcX,
    z: startNpcZ,
    y: TerrainEngine.getSurfaceHeight(startNpcX, startNpcZ, world.roads),
    targetX: startNpcX,
    targetZ: startNpcZ,
    waypoints: [] as Array<[number, number]>,
    energy: 90,
    hunger: 90,
  };

  // 1. mendekati_pemain moves closer to player
  let approachNpcs: NpcEntity[] = [
    {
      ...baseNpc,
      emotion: 'senang',
      aiAction: 'mendekati_pemain',
      aiActionTimer: 8,
      lastDialogue: 'Ayo sini, ada kabar baik!',
      lastDialogueTimer: 8,
    },
  ];
  const initialDist = Math.hypot(approachNpcs[0].x - playerX, approachNpcs[0].z - playerZ);
  for (let i = 0; i < 8; i++) {
    const res = NpcLifeSimulator.stepNpcs({
      npcs: approachNpcs,
      buildings: world.buildings,
      roads: world.roads,
      regions: world.regions,
      economy: world.economy,
      time: { ...world.time, minuteOfDay: 600 },
      weather: WeatherType.CERAH,
      activeProject: null,
      playerX,
      playerZ,
      unlockedTechIds: [],
      policy: world.society.activePolicy,
      dtSeconds: 0.25,
      gameMinutesElapsed: 0.25,
      dayRolledOver: false,
    });
    approachNpcs = res.npcs;
  }
  const afterApproachDist = Math.hypot(approachNpcs[0].x - playerX, approachNpcs[0].z - playerZ);
  assert.ok(
    afterApproachDist < initialDist - 1.0,
    `Expected NPC to approach player (before=${initialDist.toFixed(2)}, after=${afterApproachDist.toFixed(2)})`
  );
  assert.equal(approachNpcs[0].currentAction, 'Mendekati Pemain');

  // 2. menjauh moves farther away from player
  let fleeNpcs: NpcEntity[] = [
    {
      ...baseNpc,
      emotion: 'takut',
      aiAction: 'menjauh',
      aiActionTimer: 8,
    },
  ];
  for (let i = 0; i < 8; i++) {
    const res = NpcLifeSimulator.stepNpcs({
      npcs: fleeNpcs,
      buildings: world.buildings,
      roads: world.roads,
      regions: world.regions,
      economy: world.economy,
      time: { ...world.time, minuteOfDay: 600 },
      weather: WeatherType.CERAH,
      activeProject: null,
      playerX,
      playerZ,
      unlockedTechIds: [],
      policy: world.society.activePolicy,
      dtSeconds: 0.25,
      gameMinutesElapsed: 0.25,
      dayRolledOver: false,
    });
    fleeNpcs = res.npcs;
  }
  const afterFleeDist = Math.hypot(fleeNpcs[0].x - playerX, fleeNpcs[0].z - playerZ);
  assert.ok(
    afterFleeDist > initialDist + 1.0,
    `Expected NPC to flee from player (before=${initialDist.toFixed(2)}, after=${afterFleeDist.toFixed(2)})`
  );
  assert.equal(fleeNpcs[0].currentAction, 'Menjauh dari Pemain');

  // 3. Timer expiration cleanly clears aiAction back to null
  let expiringNpcs = [
    {
      ...baseNpc,
      aiAction: 'diam' as const,
      aiActionTimer: 0.2,
      lastDialogue: 'Baiklah.',
      lastDialogueTimer: 0.2,
    },
  ];
  const expiredRes = NpcLifeSimulator.stepNpcs({
    npcs: expiringNpcs,
    buildings: world.buildings,
    roads: world.roads,
    regions: world.regions,
    economy: world.economy,
    time: { ...world.time, minuteOfDay: 600 },
    weather: WeatherType.CERAH,
    activeProject: null,
    playerX,
    playerZ,
    unlockedTechIds: [],
    policy: world.society.activePolicy,
    dtSeconds: 0.5,
    gameMinutesElapsed: 0.5,
    dayRolledOver: false,
  });
  assert.equal(expiredRes.npcs[0].aiAction, null);
  assert.equal(expiredRes.npcs[0].aiActionTimer, 0);
  assert.equal(expiredRes.npcs[0].lastDialogue, null);
});

test('SaveRepository preserves NPC AI emotion, memoryLog, and chatHistory across save/load', () => {
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = createMemoryStorage();
  try {
    const config = createDefaultWorldConfig();
    TerrainEngine.configure(config);
    const world = WorldSimulationFactory.createNewWorld(config, createDefaultHeroProfile());
    const targetId = world.npcs[0].id;
    world.npcs[0] = {
      ...world.npcs[0],
      emotion: 'senang',
      memoryLog: [...world.npcs[0].memoryLog, 'Berbincang hangat soal panen gandum.'],
      chatHistory: [
        { role: 'player', text: 'Bagaimana panenmu?', ts: 1000 },
        { role: 'npc', text: 'Panen tahun ini luar biasa!', emotion: 'senang', action: 'diam', ts: 1001 },
      ],
    };

    const writeRes = SaveRepository.saveWorld(world);
    assert.equal(writeRes.ok, true);

    const loaded = SaveRepository.loadWorld();
    assert.ok(loaded);
    const loadedNpc = loaded.state.npcs.find((n) => n.id === targetId);
    assert.ok(loadedNpc);
    assert.equal(loadedNpc.emotion, 'senang');
    assert.ok(loadedNpc.memoryLog.includes('Berbincang hangat soal panen gandum.'));
    assert.equal(loadedNpc.chatHistory?.length, 2);
    assert.equal(loadedNpc.chatHistory?.[1].text, 'Panen tahun ini luar biasa!');
  } finally {
    if (prevStorage) {
      (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  }
});
