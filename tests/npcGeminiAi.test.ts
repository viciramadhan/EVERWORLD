import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveRepository } from '../src/data/saveRepository';
import { EntityLodManager } from '../src/engine/entityLodManager';
import { LivingMythosOrchestrator } from '../src/engine/livingMythosOrchestrator';
import { NavigationEngine } from '../src/engine/navigationEngine';
import {
  MAX_LONG_TERM_MEMORIES,
  MAX_SHORT_TERM_MEMORIES,
  buildNpcWorldAwareness,
  decayNpcEmotionState,
  evaluateEmotionTransition,
  evaluateRelationshipUpdate,
  executeNpcSocialExchange,
  getRelationshipTier,
  recordNpcMemory,
  selectPromptMemories,
  validateAndApplyNpcProposal,
} from '../src/engine/npcIntelligenceEngine';
import { NpcLifeSimulator } from '../src/engine/npcLifeSimulator';
import { SeededRandom } from '../src/engine/prng';
import { TerrainEngine } from '../src/engine/terrainEngine';
import { WorldSimulationFactory } from '../src/engine/worldSimulationFactory';
import {
  GEMINI_NPC_MODEL,
  enforceMaxTwoSentences,
  mapGeminiApiError,
  parseAndSanitizeNpcAiResponse,
  validateNpcChatPayload,
  withTimeout,
} from '../src/server/npcAiService';
import { createDefaultHeroProfile, createDefaultWorldConfig } from '../src/model/blueprintModels';
import { NpcEntity, Personality, ResourceItem, WeatherType } from '../src/model/worldModels';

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

test('validateNpcChatPayload validates and sanitizes V2 player chat requests with token caps', () => {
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
      emotionIntensity: 72,
      relationshipWithPlayer: 58,
      relationshipTier: 'Teman',
      energy: 82,
      hunger: 76,
      happiness: 84,
      availableInventoryItems: ['BREAD', 'WHEAT', 'INVALID_ITEM'],
      longTermMemories: Array.from({ length: 12 }, (_, i) => `Memori panjang #${i + 1}`),
      shortTermMemories: Array.from({ length: 10 }, (_, i) => `Memori pendek #${i + 1}`),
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
      economySummary: 'Pangan cukup (34), Kemakmuran 64/100',
      nearbyLandmarks: ['Pasar Utama (Timur 14m)', 'Bengkel Besi (Utara 22m)'],
      nearbyNpcs: ['Raka (Penjaga, 8m)'],
      recentEvents: ['Pasar desa ramai dikunjungi karavan.'],
    },
  });

  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.ok(valid.data.npc.memoryLog.length <= 12);
    assert.ok(valid.data.npc.longTermMemories.length <= 6);
    assert.ok(valid.data.npc.shortTermMemories.length <= 4);
    assert.deepEqual(valid.data.npc.availableInventoryItems, ['BREAD', 'WHEAT']);
    assert.equal(valid.data.npc.currentEmotion, 'senang');
    assert.equal(valid.data.npc.emotionIntensity, 72);
    assert.equal(valid.data.npc.chatHistory.length, 2);
  }
});

test('parseAndSanitizeNpcAiResponse enforces max 2 sentences and V2 structured enum fields', () => {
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
      kategori_memori: 'GIFT',
      kepentingan_memori: 8,
      ringkasan_memori: 'Pemain menyapa ramah dan diberi roti hangat.',
    })
  );
  assert.equal(parsedGift.emosi, 'senang');
  assert.equal(parsedGift.aksi, 'memberi_item');
  assert.equal(parsedGift.item, 'BREAD');
  assert.equal(parsedGift.kategori_memori, 'GIFT');
  assert.equal(parsedGift.kepentingan_memori, 8);
  assert.equal(
    parsedGift.dialog,
    'Terima kasih sudah membantu desa! Ambillah roti hangat ini untuk perjalananmu.'
  );

  const parsedGuide = parseAndSanitizeNpcAiResponse(
    JSON.stringify({
      dialog: 'Pasar ada di sebelah timur balai desa. Mari kutunjukkan arahnya!',
      emosi: 'senang',
      aksi: 'mengarahkan_lokasi',
      item: 'NONE',
      lokasi_tujuan: 'Pasar',
      kategori_memori: 'HELP',
      kepentingan_memori: 6,
      ringkasan_memori: 'Mengarahkan pemain menuju Pasar desa.',
    })
  );
  assert.equal(parsedGuide.aksi, 'mengarahkan_lokasi');
  assert.equal(parsedGuide.lokasi_tujuan, 'Pasar');

  const parsedFlee = parseAndSanitizeNpcAiResponse(
    '```json\n{"dialog":"Menjauhlah dariku sekarang!","emosi":"takut","aksi":"menjauh","item":"BREAD","ringkasan_memori":"Merasa terancam oleh ucapan pemain."}\n```'
  );
  assert.equal(parsedFlee.emosi, 'takut');
  assert.equal(parsedFlee.aksi, 'menjauh');
  // Item is forced to NONE when aksi !== memberi_item
  assert.equal(parsedFlee.item, 'NONE');
});

test('Persistent memory protects pinned Long-Term memories from mundane Short-Term chatter and survives save/load', () => {
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = createMemoryStorage();
  try {
    const config = createDefaultWorldConfig();
    TerrainEngine.configure(config);
    const world = WorldSimulationFactory.createNewWorld(config, createDefaultHeroProfile());
    const targetId = world.npcs[0].id;
    let npc = { ...world.npcs[0] };

    // Record vital pinned long-term memory
    const vitalRes = recordNpcMemory(npc, {
      summary: 'Menerima hadiah Roti Hangat dari Aria saat musim paceklik.',
      category: 'GIFT',
      importance: 9,
      emotionalImpact: 8,
      day: 2,
      year: 1,
      relatedEntityId: 'player',
      pinned: true,
    });
    npc = {
      ...npc,
      structuredMemories: vitalRes.structuredMemories,
      memoryLog: vitalRes.memoryLog,
    };

    // Flood with 16 mundane short-term chats
    for (let i = 1; i <= 16; i++) {
      const chatRes = recordNpcMemory(npc, {
        summary: `Obrolan ringan ke-${i} tentang angin sore.`,
        category: 'CONVERSATION',
        importance: 2,
        emotionalImpact: 1,
        day: 2 + i,
        year: 1,
        relatedEntityId: 'player',
      });
      npc = {
        ...npc,
        structuredMemories: chatRes.structuredMemories,
        memoryLog: chatRes.memoryLog,
      };
    }

    const longTerm = (npc.structuredMemories ?? []).filter((m) => m.tier === 'LONG_TERM');
    const shortTerm = (npc.structuredMemories ?? []).filter((m) => m.tier === 'SHORT_TERM');

    assert.ok(longTerm.length >= 1 && longTerm.length <= MAX_LONG_TERM_MEMORIES);
    assert.equal(shortTerm.length, MAX_SHORT_TERM_MEMORIES);
    assert.ok(
      longTerm.some((m) => m.summary.includes('Roti Hangat') && m.pinned),
      'Pinned long-term memory must never be evicted by mundane short-term chatter'
    );

    const promptMems = selectPromptMemories(npc, world.time);
    assert.ok(promptMems.longTerm.some((line) => line.includes('Roti Hangat')));

    // Save and reload via SaveRepository
    world.npcs[0] = {
      ...npc,
      emotion: 'senang',
      emotionIntensity: 68,
      inventory: { [ResourceItem.BREAD]: 2, [ResourceItem.HERB]: 1 },
      playerLedger: {
        interactionsCount: 5,
        giftsGivenToPlayer: 1,
        giftsReceivedFromPlayer: 2,
        helpCount: 1,
        conflictCount: 0,
        promisesKept: 1,
        promisesBroken: 0,
        lastInteractionDay: 18,
        lastInteractionYear: 1,
      },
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
    assert.equal(loadedNpc.emotionIntensity, 68);
    assert.equal(loadedNpc.inventory?.[ResourceItem.BREAD], 2);
    assert.equal(loadedNpc.playerLedger?.giftsReceivedFromPlayer, 2);
    assert.ok(
      loadedNpc.structuredMemories?.some((m) => m.summary.includes('Roti Hangat') && m.pinned)
    );
    assert.equal(loadedNpc.chatHistory?.length, 2);
  } finally {
    if (prevStorage) {
      (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  }
});

test('Emotion engine enforces emotional inertia, bereavement consistency, personality modulation, and gradual decay', () => {
  const config = createDefaultWorldConfig();
  TerrainEngine.configure(config);
  const world = WorldSimulationFactory.createNewWorld(config, createDefaultHeroProfile());

  // 1. Strongly angry NPC cannot jump straight to 'senang' on mundane chat
  const angryNpc: NpcEntity = {
    ...world.npcs[0],
    emotion: 'marah',
    emotionIntensity: 80,
    relationships: { ...world.npcs[0].relationships, player: 18 },
  };
  const casualReconcile = evaluateEmotionTransition({
    npc: angryNpc,
    proposedEmotion: 'senang',
    category: 'CONVERSATION',
    time: world.time,
  });
  assert.equal(casualReconcile.emotion, 'netral');

  // Genuine gift CAN reconcile an angry NPC
  const giftReconcile = evaluateEmotionTransition({
    npc: angryNpc,
    proposedEmotion: 'senang',
    category: 'GIFT',
    time: world.time,
    playerGiftedItem: true,
  });
  assert.equal(giftReconcile.emotion, 'senang');

  // 2. Bereaved NPC tempers casual joy
  const griefMem = recordNpcMemory(world.npcs[0], {
    summary: 'Berduka atas wafatnya pasangan tercinta.',
    category: 'LIFE_EVENT',
    importance: 10,
    emotionalImpact: -9,
    day: world.time.day,
    year: world.time.year,
    pinned: true,
  });
  const bereavedNpc: NpcEntity = {
    ...world.npcs[0],
    structuredMemories: griefMem.structuredMemories,
    memoryLog: griefMem.memoryLog,
  };
  const bereavedRes = evaluateEmotionTransition({
    npc: bereavedNpc,
    proposedEmotion: 'senang',
    category: 'CONVERSATION',
    time: world.time,
  });
  assert.equal(bereavedRes.emotion, 'netral');

  // 3. Brave personality resists casual fear
  const braveNpc: NpcEntity = {
    ...world.npcs[0],
    personality: Personality.BERANI,
  };
  const braveFear = evaluateEmotionTransition({
    npc: braveNpc,
    proposedEmotion: 'takut',
    category: 'CONVERSATION',
    time: world.time,
  });
  assert.equal(braveFear.emotion, 'netral');

  // 4. Gradual decay normalizes emotion to netral over time
  const decayed = decayNpcEmotionState(
    { ...world.npcs[0], emotion: 'marah', emotionIntensity: 20, insideBuildingId: null },
    10,
    WeatherType.CERAH
  );
  assert.ok(decayed);
  assert.equal(decayed.emotion, 'netral');
});

test('Relationship progression and engine-authoritative proposal validation enforce inventory & world constraints', () => {
  const config = createDefaultWorldConfig();
  TerrainEngine.configure(config);
  const world = WorldSimulationFactory.createNewWorld(config, createDefaultHeroProfile());

  assert.equal(getRelationshipTier(10), 'HOSTILE');
  assert.equal(getRelationshipTier(25), 'STRANGER');
  assert.equal(getRelationshipTier(42), 'ACQUAINTANCE');
  assert.equal(getRelationshipTier(60), 'FRIEND');
  assert.equal(getRelationshipTier(78), 'CLOSE_FRIEND');
  assert.equal(getRelationshipTier(92), 'TRUSTED');

  // 1. Gift validation deducts real NPC inventory stock
  const merchantNpc: NpcEntity = {
    ...world.npcs[0],
    emotion: 'netral',
    emotionIntensity: 30,
    relationships: { ...world.npcs[0].relationships, player: 55 },
    inventory: { [ResourceItem.BREAD]: 1 },
  };
  const validGift = validateAndApplyNpcProposal({
    npc: merchantNpc,
    proposal: {
      dialog: 'Ambillah roti hangat ini!',
      emosi: 'senang',
      aksi: 'memberi_item',
      item: 'BREAD',
      kategori_memori: 'GIFT',
      kepentingan_memori: 7,
      ringkasan_memori: 'Memberi roti kepada pemain.',
    },
    allNpcs: world.npcs,
    buildings: world.buildings,
    weather: WeatherType.CERAH,
    time: world.time,
    charismaBonus: 0,
  });
  assert.equal(validGift.action, 'memberi_item');
  assert.equal(validGift.giftItem, ResourceItem.BREAD);
  assert.equal(validGift.nextInventory[ResourceItem.BREAD], 0);
  assert.equal(validGift.ledger.giftsGivenToPlayer, 1);

  // 2. Empty NPC inventory rejects gift proposal and downgrades action
  const brokeNpc: NpcEntity = {
    ...merchantNpc,
    inventory: {},
  };
  const rejectedGift = validateAndApplyNpcProposal({
    npc: brokeNpc,
    proposal: {
      dialog: 'Aku ingin memberimu roti.',
      emosi: 'senang',
      aksi: 'memberi_item',
      item: 'BREAD',
      ringkasan_memori: 'Mencoba memberi roti.',
    },
    allNpcs: world.npcs,
    buildings: world.buildings,
    weather: WeatherType.CERAH,
    time: world.time,
    charismaBonus: 0,
  });
  assert.equal(rejectedGift.giftItem, null);
  assert.equal(rejectedGift.action, 'menyapa');

  // 3. Follow proposal rejected during thunderstorm & low relationship
  const stormReject = validateAndApplyNpcProposal({
    npc: { ...merchantNpc, relationships: { player: 65 }, energy: 80, insideBuildingId: null },
    proposal: {
      dialog: 'Ayo aku ikut!',
      emosi: 'senang',
      aksi: 'mengikuti_pemain',
      item: 'NONE',
      ringkasan_memori: 'Mengusulkan ikut pemain.',
    },
    allNpcs: world.npcs,
    buildings: world.buildings,
    weather: WeatherType.BADAI_PETIR,
    time: world.time,
    charismaBonus: 0,
  });
  assert.notEqual(stormReject.action, 'mengikuti_pemain');

  // 4. Guide location resolves real world building
  const guideProposal = validateAndApplyNpcProposal({
    npc: merchantNpc,
    proposal: {
      dialog: 'Pasar ada di sebelah sana.',
      emosi: 'senang',
      aksi: 'mengarahkan_lokasi',
      item: 'NONE',
      lokasi_tujuan: 'Pasar',
      ringkasan_memori: 'Menunjukkan arah pasar.',
    },
    allNpcs: world.npcs,
    buildings: world.buildings,
    weather: WeatherType.CERAH,
    time: world.time,
    charismaBonus: 0,
  });
  assert.equal(guideProposal.action, 'mengarahkan_lokasi');
  assert.ok(guideProposal.targetBuildingId);

  // 5. Betrayal hurts more at high relationship tier
  const trustedNpc: NpcEntity = { ...merchantNpc, relationships: { player: 90 } };
  const conflictRes = evaluateRelationshipUpdate({
    npc: trustedNpc,
    resolvedEmotion: 'marah',
    category: 'CONFLICT',
    time: world.time,
    charismaBonus: 0,
  });
  assert.equal(conflictRes.delta, -12);
  assert.equal(conflictRes.ledger.conflictCount, 1);

  // 6. World Awareness builds compact context with landmarks & inventory
  const awareness = buildNpcWorldAwareness({
    npc: merchantNpc,
    allNpcs: world.npcs,
    buildings: world.buildings,
    economy: world.economy,
    regions: world.regions,
  });
  assert.ok(awareness.nearbyLandmarks.length > 0);
  assert.ok(awareness.economySummary.includes('Kemakmuran'));
  assert.deepEqual(awareness.availableInventoryItems, ['BREAD']);
});

test('NPC-to-NPC social interaction propagates player reputation rumors and grows mutual relationships', () => {
  const config = createDefaultWorldConfig();
  TerrainEngine.configure(config);
  const world = WorldSimulationFactory.createNewWorld(config, createDefaultHeroProfile());

  const speaker: NpcEntity = {
    ...world.npcs[0],
    relationships: { ...world.npcs[0].relationships, player: 88 }, // TRUSTED
  };
  const listener: NpcEntity = {
    ...world.npcs[1],
    relationships: { ...world.npcs[1].relationships, player: 20 },
  };

  const positiveExchange = executeNpcSocialExchange({
    speaker,
    listener,
    weather: WeatherType.CERAH,
    economy: world.economy,
    time: world.time,
    playerName: 'Aria',
  });
  assert.ok(positiveExchange.rumorShared?.includes('Aria'));
  assert.equal(positiveExchange.listenerPlayerRelDelta, 2);
  assert.ok(positiveExchange.mutualRelBoost >= 3);
  assert.ok(
    positiveExchange.listenerMemoryUpdate.structuredMemories.some(
      (m) => m.category === 'SOCIAL_RUMOR' && m.summary.includes('Aria')
    )
  );

  // Hostile speaker spreads warning rumor
  const hostileSpeaker: NpcEntity = {
    ...speaker,
    emotion: 'marah',
    relationships: { ...speaker.relationships, player: 8 },
  };
  const negativeExchange = executeNpcSocialExchange({
    speaker: hostileSpeaker,
    listener,
    weather: WeatherType.CERAH,
    economy: world.economy,
    time: world.time,
    playerName: 'Aria',
  });
  assert.equal(negativeExchange.listenerPlayerRelDelta, -2);
  assert.equal(negativeExchange.listenerEmotion, 'takut');
});

test('NpcLifeSimulator executes autonomous approaches, retreats, following, social exchanges, and clean expiry', () => {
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

  // 2. mengikuti_pemain tracks player smoothly
  let followNpcs: NpcEntity[] = [
    {
      ...baseNpc,
      emotion: 'senang',
      aiAction: 'mengikuti_pemain',
      aiActionTimer: 12,
    },
  ];
  for (let i = 0; i < 8; i++) {
    const res = NpcLifeSimulator.stepNpcs({
      npcs: followNpcs,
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
    followNpcs = res.npcs;
  }
  const afterFollowDist = Math.hypot(followNpcs[0].x - playerX, followNpcs[0].z - playerZ);
  assert.ok(afterFollowDist < initialDist - 0.8);
  assert.equal(followNpcs[0].currentAction, 'Mengikuti Pemain');

  // 3. menjauh moves farther away from player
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

  // 4. Autonomous NPC-to-NPC social interaction via mengajak_npc_lain
  const peerNpc: NpcEntity = {
    ...world.npcs[1],
    insideBuildingId: null,
    isCaravan: false,
    x: startNpcX + 1.6,
    z: startNpcZ + 0.4,
    y: TerrainEngine.getSurfaceHeight(startNpcX + 1.6, startNpcZ + 0.4, world.roads),
    targetX: startNpcX + 1.6,
    targetZ: startNpcZ + 0.4,
    waypoints: [],
    energy: 90,
    hunger: 90,
    socialChatCooldown: 0,
  };
  const speakerNpc: NpcEntity = {
    ...baseNpc,
    relationships: { ...baseNpc.relationships, player: 86 },
    aiAction: 'mengajak_npc_lain',
    aiActionTimer: 10,
    aiActionTargetNpcId: peerNpc.id,
    socialChatCooldown: 0,
  };
  const socialRes = NpcLifeSimulator.stepNpcs({
    npcs: [speakerNpc, peerNpc],
    buildings: world.buildings,
    roads: world.roads,
    regions: world.regions,
    economy: world.economy,
    time: { ...world.time, minuteOfDay: 1050 }, // 17:30 social window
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
  const [afterSpeaker, afterPeer] = socialRes.npcs;
  assert.ok(
    (afterSpeaker.relationships[afterPeer.id] ?? 0) > (speakerNpc.relationships[peerNpc.id] ?? 0),
    'Autonomous NPC social interaction should grow mutual relationship'
  );
  assert.ok(
    (afterPeer.structuredMemories ?? []).some((m) => m.category === 'SOCIAL_RUMOR'),
    'Listener NPC should record rumor from peer conversation'
  );
  assert.ok((afterSpeaker.socialChatCooldown ?? 0) > 0);
  assert.ok(afterSpeaker.lastDialogue && afterSpeaker.lastDialogue.length > 0);

  // 5. Timer expiration cleanly clears aiAction back to null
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

test('EntityLodManager preserves NPC AI structuredMemories, ledger, inventory, emotion, and chatHistory across MACRO <-> ACTIVE travel', () => {
  const config = createDefaultWorldConfig();
  TerrainEngine.configure(config);
  const rawWorld = WorldSimulationFactory.createNewWorld(config, createDefaultHeroProfile());
  const world = LivingMythosOrchestrator.ensureLivingMythosState(rawWorld);
  const targetNpc = world.npcs[0];
  const memUpdate = recordNpcMemory(targetNpc, {
    summary: 'Aria memberi roti hangat saat badai petir.',
    category: 'GIFT',
    importance: 9,
    emotionalImpact: 8,
    day: 3,
    year: 1,
    relatedEntityId: 'player',
    pinned: true,
  });

  const enrichedNpcs: NpcEntity[] = world.npcs.map((n, idx) =>
    idx === 0
      ? {
          ...n,
          emotion: 'senang',
          emotionIntensity: 74,
          relationships: { ...n.relationships, player: 68 },
          inventory: { [ResourceItem.BREAD]: 3, [ResourceItem.HERB]: 2 },
          playerLedger: {
            interactionsCount: 7,
            giftsGivenToPlayer: 1,
            giftsReceivedFromPlayer: 2,
            helpCount: 1,
            conflictCount: 0,
            promisesKept: 1,
            promisesBroken: 0,
            lastInteractionDay: 3,
            lastInteractionYear: 1,
          },
          structuredMemories: memUpdate.structuredMemories,
          memoryLog: memUpdate.memoryLog,
          chatHistory: [
            { role: 'player', text: 'Halo, ingat aku?', ts: 100 },
            { role: 'npc', text: 'Tentu, kamu Aria!', emotion: 'senang', action: 'menyapa', ts: 101 },
          ],
        }
      : n
  );

  // Player travels 230m away -> target NPC offloaded to MACRO stub
  const awaySync = EntityLodManager.reconcileEntityLod({
    playerX: targetNpc.x + 230,
    playerZ: targetNpc.z + 230,
    npcs: enrichedNpcs,
    wildlife: world.wildlife,
    regions: world.livingMythos!.regions,
    deadNpcRegistry: [],
    extinctSpeciesByRegion: {},
    rng: new SeededRandom(42),
  });
  assert.equal(
    awaySync.npcs.some((n) => n.id === targetNpc.id),
    false,
    'NPC >150m away should be offloaded to MACRO stub'
  );

  // Player returns next to target NPC -> unpacked back to ACTIVE with zero memory loss
  const returnSync = EntityLodManager.reconcileEntityLod({
    playerX: targetNpc.x,
    playerZ: targetNpc.z,
    npcs: awaySync.npcs,
    wildlife: awaySync.wildlife,
    regions: awaySync.regions,
    deadNpcRegistry: [],
    extinctSpeciesByRegion: {},
    rng: new SeededRandom(43),
  });
  const restored = returnSync.npcs.find((n) => n.id === targetNpc.id);
  assert.ok(restored, 'NPC should be unpacked back when player returns');
  assert.equal(restored.emotion, 'senang');
  assert.equal(restored.emotionIntensity, 74);
  assert.equal(restored.relationships['player'], 68);
  assert.equal(restored.inventory?.[ResourceItem.BREAD], 3);
  assert.equal(restored.playerLedger?.giftsReceivedFromPlayer, 2);
  assert.equal(restored.chatHistory?.length, 2);
  assert.ok(
    restored.structuredMemories?.some((m) => m.summary.includes('Aria memberi roti hangat') && m.pinned),
    'Pinned long-term memory must survive MACRO <-> ACTIVE LOD round-trip'
  );
});

test('Gemini API timeout guard and error mapping return clean 504/403/429 errors without fake replies', async () => {
  await assert.rejects(
    async () => {
      await withTimeout(new Promise(() => {}), 25);
    },
    (err: unknown) => {
      assert.ok(err instanceof Error);
      assert.equal((err as Error & { statusCode?: number }).statusCode, 504);
      const mapped = mapGeminiApiError(err);
      assert.equal((mapped as Error & { statusCode?: number }).statusCode, 504);
      assert.ok(mapped.message.includes('batas waktu'));
      return true;
    }
  );

  const authErr = mapGeminiApiError(new Error('403 PERMISSION_DENIED: API_KEY_INVALID'));
  assert.equal((authErr as Error & { statusCode?: number }).statusCode, 403);

  const quotaErr = mapGeminiApiError(new Error('429 RESOURCE_EXHAUSTED'));
  assert.equal((quotaErr as Error & { statusCode?: number }).statusCode, 429);
});


