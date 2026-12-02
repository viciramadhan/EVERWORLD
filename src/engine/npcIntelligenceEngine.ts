import {
  BUILDING_TYPE_META,
  Building,
  NPC_RELATIONSHIP_TIER_META,
  NpcAiAction,
  NpcAiResponse,
  NpcEmotion,
  NpcEntity,
  NpcGiftItem,
  NpcMemoryCategory,
  NpcMemoryEntry,
  NpcPlayerRelationshipLedger,
  NpcRelationshipTier,
  OCCUPATION_INFO,
  Occupation,
  Personality,
  RESOURCE_ITEM_META,
  ResourceItem,
  SettlementEconomy,
  SettlementRegion,
  WEATHER_INFO,
  WeatherType,
  WorldTimeState,
} from '../model/worldModels';
import { hashString } from './prng';

export const MAX_SHORT_TERM_MEMORIES = 8;
export const MAX_LONG_TERM_MEMORIES = 16;
export const MAX_LEGACY_MEMORY_LOG = 10;

export const GIFTABLE_RESOURCE_ITEMS: readonly ResourceItem[] = [
  ResourceItem.BREAD,
  ResourceItem.BERRIES,
  ResourceItem.HERB,
  ResourceItem.WOOD,
  ResourceItem.STONE,
  ResourceItem.WHEAT,
];

function clampNum(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function normalizeSummaryKey(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim().slice(0, 48);
}

/**
 * Deterministic relationship tier from numeric score [0..100].
 */
export function getRelationshipTier(score: number): NpcRelationshipTier {
  const s = clampNum(score, 0, 100);
  if (s < 15) return 'HOSTILE';
  if (s < 30) return 'STRANGER';
  if (s < 50) return 'ACQUAINTANCE';
  if (s < 70) return 'FRIEND';
  if (s < 85) return 'CLOSE_FRIEND';
  return 'TRUSTED';
}

export function createDefaultPlayerLedger(day = 1, year = 1): NpcPlayerRelationshipLedger {
  return {
    interactionsCount: 0,
    giftsGivenToPlayer: 0,
    giftsReceivedFromPlayer: 0,
    helpCount: 0,
    conflictCount: 0,
    promisesKept: 0,
    promisesBroken: 0,
    lastInteractionDay: day,
    lastInteractionYear: year,
  };
}

/**
 * Derives realistic personal stock for an NPC when inventory has not yet been initialized,
 * ensuring gifts are always grounded in what the villager actually owns.
 */
export function getEffectiveNpcInventory(npc: NpcEntity): Partial<Record<ResourceItem, number>> {
  if (npc.inventory) {
    return { ...npc.inventory };
  }
  switch (npc.occupation) {
    case Occupation.FARMER:
      return { [ResourceItem.WHEAT]: 3, [ResourceItem.BREAD]: 1, [ResourceItem.BERRIES]: 1 };
    case Occupation.WOODCUTTER:
      return { [ResourceItem.WOOD]: 4, [ResourceItem.BERRIES]: 2 };
    case Occupation.MINER:
      return { [ResourceItem.STONE]: 4, [ResourceItem.BREAD]: 1 };
    case Occupation.MERCHANT:
      return { [ResourceItem.BREAD]: 2, [ResourceItem.BERRIES]: 2, [ResourceItem.HERB]: 2 };
    case Occupation.BLACKSMITH:
      return { [ResourceItem.STONE]: 2, [ResourceItem.WOOD]: 2 };
    case Occupation.BUILDER:
      return { [ResourceItem.WOOD]: 3, [ResourceItem.STONE]: 2 };
    case Occupation.GUARD:
      return { [ResourceItem.BREAD]: 1, [ResourceItem.HERB]: 1 };
    case Occupation.STUDENT:
    case Occupation.UNEMPLOYED:
    default:
      return { [ResourceItem.BERRIES]: 2, [ResourceItem.HERB]: 1 };
  }
}

export function listAvailableGiftItems(npc: NpcEntity): ResourceItem[] {
  const inv = getEffectiveNpcInventory(npc);
  return GIFTABLE_RESOURCE_ITEMS.filter((item) => (inv[item] ?? 0) > 0);
}

/**
 * Computes memory priority score used for eviction protection and prompt retrieval.
 */
export function computeNpcMemoryPriority(entry: NpcMemoryEntry, currentDay: number, currentYear: number): number {
  const ageDays = Math.max(0, (currentYear - entry.year) * 120 + (currentDay - entry.day));
  const recencyBonus = Math.max(0, 3.0 - ageDays * 0.08);
  const emotionWeight = Math.abs(clampNum(entry.emotionalImpact, -10, 10)) * 0.65;
  const freqBonus = Math.min(3.0, Math.max(0, entry.frequency - 1) * 0.75);
  const pinnedBonus = entry.pinned ? 12 : 0;
  const categoryBonus =
    entry.category === 'LIFE_EVENT' || entry.category === 'PROMISE' || entry.category === 'CONFLICT'
      ? 2.2
      : entry.category === 'GIFT' || entry.category === 'HELP'
        ? 1.5
        : 0;
  return entry.importance * 1.4 + emotionWeight + freqBonus + recencyBonus + pinnedBonus + categoryBonus;
}

export interface RecordNpcMemoryInput {
  summary: string;
  category: NpcMemoryCategory;
  importance: number; // 1..10
  emotionalImpact: number; // -10..10
  day: number;
  year: number;
  relatedEntityId?: string | null;
  pinned?: boolean;
}

/**
 * Records a structured memory into Short-Term or Long-Term tiers with importance-based retention.
 * High-importance and pinned memories are never displaced by mundane short-term chatter.
 */
export function recordNpcMemory(
  npc: Pick<NpcEntity, 'id' | 'memoryLog' | 'structuredMemories'>,
  input: RecordNpcMemoryInput
): { structuredMemories: NpcMemoryEntry[]; memoryLog: string[] } {
  const cleanSummary = input.summary.replace(/\s+/g, ' ').trim().slice(0, 140);
  if (!cleanSummary) {
    return {
      structuredMemories: npc.structuredMemories ? [...npc.structuredMemories] : [],
      memoryLog: [...npc.memoryLog],
    };
  }

  const importance = Math.round(clampNum(input.importance, 1, 10));
  const emotionalImpact = Math.round(clampNum(input.emotionalImpact, -10, 10));
  const isLongTermCategory =
    input.category === 'GIFT' ||
    input.category === 'PROMISE' ||
    input.category === 'CONFLICT' ||
    input.category === 'HELP' ||
    input.category === 'LIFE_EVENT';
  const tier =
    input.pinned || importance >= 6 || Math.abs(emotionalImpact) >= 6 || isLongTermCategory
      ? 'LONG_TERM'
      : 'SHORT_TERM';

  const existing: NpcMemoryEntry[] = npc.structuredMemories ? [...npc.structuredMemories] : [];
  const normKey = normalizeSummaryKey(cleanSummary);
  const dupIdx = existing.findIndex(
    (e) =>
      normalizeSummaryKey(e.summary) === normKey &&
      (e.relatedEntityId ?? null) === (input.relatedEntityId ?? null)
  );

  if (dupIdx >= 0) {
    const prev = existing[dupIdx];
    const nextFreq = prev.frequency + 1;
    const promotedTier =
      prev.tier === 'LONG_TERM' || tier === 'LONG_TERM' || nextFreq >= 3
        ? 'LONG_TERM'
        : 'SHORT_TERM';
    existing[dupIdx] = {
      ...prev,
      summary: cleanSummary,
      tier: promotedTier,
      importance: Math.min(10, Math.max(prev.importance, importance) + (nextFreq >= 3 ? 1 : 0)),
      emotionalImpact:
        Math.abs(emotionalImpact) >= Math.abs(prev.emotionalImpact)
          ? emotionalImpact
          : prev.emotionalImpact,
      frequency: nextFreq,
      day: input.day,
      year: input.year,
      pinned: Boolean(prev.pinned || input.pinned),
    };
  } else {
    const id = `mem_${npc.id}_${input.year}_${input.day}_${Math.abs(hashString(cleanSummary)).toString(36).slice(0, 6)}`;
    existing.push({
      id,
      summary: cleanSummary,
      tier,
      category: input.category,
      importance,
      emotionalImpact,
      frequency: 1,
      day: input.day,
      year: input.year,
      relatedEntityId: input.relatedEntityId ?? null,
      pinned: Boolean(input.pinned || importance >= 9),
    });
  }

  // Enforce separate Short-Term and Long-Term bounds so mundane chat never evicts vital long-term memories
  const longTerm = existing
    .filter((m) => m.tier === 'LONG_TERM')
    .sort(
      (a, b) =>
        computeNpcMemoryPriority(b, input.day, input.year) -
        computeNpcMemoryPriority(a, input.day, input.year)
    )
    .slice(0, MAX_LONG_TERM_MEMORIES);

  const shortTerm = existing
    .filter((m) => m.tier === 'SHORT_TERM')
    .sort((a, b) => {
      const timeDiff = b.year * 120 + b.day - (a.year * 120 + a.day);
      if (timeDiff !== 0) return timeDiff;
      return b.importance - a.importance;
    })
    .slice(0, MAX_SHORT_TERM_MEMORIES);

  const combined = [...longTerm, ...shortTerm];

  // Keep flat memoryLog synchronized with newest + pinned highlights for legacy UI/tests
  const nextLegacyLog = npc.memoryLog.includes(cleanSummary)
    ? [...npc.memoryLog]
    : [...npc.memoryLog, cleanSummary].slice(-MAX_LEGACY_MEMORY_LOG);

  return {
    structuredMemories: combined,
    memoryLog: nextLegacyLog,
  };
}

/**
 * Selects a compact, token-optimized set of long-term and short-term memories for Gemini prompt context.
 */
export function selectPromptMemories(
  npc: NpcEntity,
  time: WorldTimeState
): { longTerm: string[]; shortTerm: string[] } {
  const structured = npc.structuredMemories ?? [];
  if (structured.length === 0) {
    return {
      longTerm: npc.memoryLog.slice(0, 3),
      shortTerm: npc.memoryLog.slice(-4),
    };
  }

  const longTerm = structured
    .filter((m) => m.tier === 'LONG_TERM')
    .sort(
      (a, b) =>
        computeNpcMemoryPriority(b, time.day, time.year) -
        computeNpcMemoryPriority(a, time.day, time.year)
    )
    .slice(0, 6)
    .map((m) => `[${m.category}${m.pinned ? '*' : ''}] ${m.summary}`);

  const shortTerm = structured
    .filter((m) => m.tier === 'SHORT_TERM')
    .slice(0, 4)
    .map((m) => m.summary);

  return { longTerm, shortTerm };
}

/**
 * Checks if the NPC experienced a recent bereavement/loss memory (within 10 game days).
 */
export function hasRecentBereavement(npc: NpcEntity, time: WorldTimeState): boolean {
  const structured = npc.structuredMemories ?? [];
  const hasStructuredGrief = structured.some((m) => {
    if (m.category !== 'LIFE_EVENT' || m.emotionalImpact > -7) return false;
    const ageDays = Math.max(0, (time.year - m.year) * 120 + (time.day - m.day));
    return ageDays <= 10 && m.summary.toLowerCase().includes('berduka');
  });
  if (hasStructuredGrief) return true;
  return npc.memoryLog.some((m) => m.toLowerCase().includes('berduka'));
}

/**
 * Engine-authoritative emotion transition with emotional inertia, personality modulation,
 * and bereavement/conflict consistency.
 */
export function evaluateEmotionTransition(params: {
  npc: NpcEntity;
  proposedEmotion: NpcEmotion;
  category: NpcMemoryCategory;
  time: WorldTimeState;
  playerGiftedItem?: boolean;
}): { emotion: NpcEmotion; intensity: number; emotionalDelta: number } {
  const { npc, proposedEmotion, category, time, playerGiftedItem = false } = params;
  const curEmotion: NpcEmotion = npc.emotion ?? 'netral';
  const curIntensity = clampNum(npc.emotionIntensity ?? 35, 0, 100);
  const relScore = npc.relationships['player'] ?? 10;
  const isBereaved = hasRecentBereavement(npc, time);

  // Rule 1: An NPC who is strongly angry cannot flip immediately to happy without genuine reconciliation (gift/help)
  if (curEmotion === 'marah' && curIntensity >= 55 && proposedEmotion === 'senang') {
    if (!playerGiftedItem && category !== 'HELP' && category !== 'GIFT') {
      const cooled = Math.max(25, curIntensity - 35);
      return { emotion: 'netral', intensity: cooled, emotionalDelta: 2 };
    }
  }

  // Rule 2: A deeply fearful NPC does not suddenly become cheerful unless trusted or helped
  if (curEmotion === 'takut' && curIntensity >= 60 && proposedEmotion === 'senang') {
    if (!playerGiftedItem && relScore < 55) {
      return { emotion: 'netral', intensity: Math.max(25, curIntensity - 30), emotionalDelta: 1 };
    }
  }

  // Rule 3: Personality modulation
  let resolvedEmotion = proposedEmotion;
  if (npc.personality === Personality.BERANI && resolvedEmotion === 'takut' && category !== 'CONFLICT') {
    resolvedEmotion = 'netral';
  }
  if (isBereaved && resolvedEmotion === 'senang' && !playerGiftedItem) {
    // Bereaved villagers can feel gently comforted (netral) rather than overly jubilant
    return { emotion: 'netral', intensity: 40, emotionalDelta: 1 };
  }

  let nextIntensity = 52;
  let emotionalDelta = 0;
  if (resolvedEmotion === 'senang') {
    const bonus = npc.personality === Personality.RAMAH ? 12 : 0;
    nextIntensity = clampNum(
      (curEmotion === 'senang' ? curIntensity + 14 : 58) + bonus + (playerGiftedItem ? 15 : 0),
      35,
      95
    );
    emotionalDelta = playerGiftedItem ? 7 : 5;
  } else if (resolvedEmotion === 'marah') {
    const resist = npc.personality === Personality.BIJAKSANA ? -10 : 0;
    nextIntensity = clampNum(
      (curEmotion === 'marah' ? curIntensity + 18 : 68) + resist,
      40,
      100
    );
    emotionalDelta = -7;
  } else if (resolvedEmotion === 'takut') {
    const resist = npc.personality === Personality.BERANI ? -15 : 0;
    nextIntensity = clampNum(
      (curEmotion === 'takut' ? curIntensity + 16 : 64) + resist,
      35,
      100
    );
    emotionalDelta = -6;
  } else {
    nextIntensity = clampNum(curIntensity * 0.65, 18, 45);
    emotionalDelta = 1;
  }

  return {
    emotion: resolvedEmotion,
    intensity: Math.round(nextIntensity),
    emotionalDelta,
  };
}

/**
 * Gradual emotion normalization per simulation tick so emotions persist meaningfully
 * yet slowly relax toward natural baseline over game hours.
 */
export function decayNpcEmotionState(
  npc: NpcEntity,
  dtSeconds: number,
  weather: WeatherType
): { emotion: NpcEmotion; emotionIntensity: number } | null {
  if (npc.emotion === undefined && npc.emotionIntensity === undefined) {
    return null;
  }
  const curEmotion: NpcEmotion = npc.emotion ?? 'netral';
  let intensity = clampNum(npc.emotionIntensity ?? 30, 0, 100);

  // Storm increases fear slightly for non-guards outdoors
  if (
    weather === WeatherType.BADAI_PETIR &&
    !npc.insideBuildingId &&
    npc.occupation !== Occupation.GUARD &&
    npc.personality !== Personality.BERANI
  ) {
    return {
      emotion: curEmotion === 'marah' ? 'marah' : 'takut',
      emotionIntensity: Math.round(Math.max(intensity, 52)),
    };
  }

  const decayRate =
    npc.personality === Personality.RAMAH && curEmotion === 'marah'
      ? 1.4
      : npc.personality === Personality.BIJAKSANA
        ? 1.2
        : 0.85;
  intensity = Math.max(0, intensity - decayRate * dtSeconds);

  if (curEmotion !== 'netral' && intensity <= 16) {
    return { emotion: 'netral', emotionIntensity: 16 };
  }
  return { emotion: curEmotion, emotionIntensity: Math.round(intensity) };
}

/**
 * Engine-authoritative relationship progression driven by interaction history, category,
 * emotion consistency, and player charisma — never arbitrary random swings.
 */
export function evaluateRelationshipUpdate(params: {
  npc: NpcEntity;
  resolvedEmotion: NpcEmotion;
  category: NpcMemoryCategory;
  time: WorldTimeState;
  charismaBonus: number;
  playerGiftedItem?: boolean;
}): {
  nextScore: number;
  delta: number;
  tier: NpcRelationshipTier;
  ledger: NpcPlayerRelationshipLedger;
} {
  const { npc, resolvedEmotion, category, time, charismaBonus, playerGiftedItem = false } = params;
  const curScore = clampNum(npc.relationships['player'] ?? 15, 0, 100);
  const curTier = getRelationshipTier(curScore);
  const prevLedger = npc.playerLedger ?? createDefaultPlayerLedger(time.day, time.year);

  const sameDay =
    prevLedger.lastInteractionDay === time.day && prevLedger.lastInteractionYear === time.year;

  let delta = 0;
  if (playerGiftedItem) {
    delta += 10 + charismaBonus;
  } else if (category === 'CONFLICT' || resolvedEmotion === 'marah') {
    // Betrayal/conflict hurts more when trust was high
    delta -= curTier === 'TRUSTED' || curTier === 'CLOSE_FRIEND' ? 12 : 8;
  } else if (resolvedEmotion === 'takut') {
    delta -= 5;
  } else if (category === 'HELP' || category === 'PROMISE') {
    delta += 7 + charismaBonus;
  } else if (resolvedEmotion === 'senang') {
    // Diminishing returns if chatting repeatedly on the same day, recovering slowly from HOSTILE
    const baseGain = curTier === 'HOSTILE' ? 4 : sameDay && prevLedger.interactionsCount >= 3 ? 3 : 6;
    delta += baseGain + charismaBonus;
  } else {
    delta += sameDay && prevLedger.interactionsCount >= 4 ? 1 : 2 + Math.floor(charismaBonus / 2);
  }

  const nextScore = Math.round(clampNum(curScore + delta, 0, 100));
  const nextLedger: NpcPlayerRelationshipLedger = {
    interactionsCount: prevLedger.interactionsCount + 1,
    giftsGivenToPlayer: prevLedger.giftsGivenToPlayer,
    giftsReceivedFromPlayer: prevLedger.giftsReceivedFromPlayer + (playerGiftedItem ? 1 : 0),
    helpCount: prevLedger.helpCount + (category === 'HELP' ? 1 : 0),
    conflictCount:
      prevLedger.conflictCount + (category === 'CONFLICT' || resolvedEmotion === 'marah' ? 1 : 0),
    promisesKept: prevLedger.promisesKept + (category === 'PROMISE' && resolvedEmotion === 'senang' ? 1 : 0),
    promisesBroken: prevLedger.promisesBroken + (category === 'PROMISE' && resolvedEmotion === 'marah' ? 1 : 0),
    lastInteractionDay: time.day,
    lastInteractionYear: time.year,
  };

  return {
    nextScore,
    delta: nextScore - Math.round(curScore),
    tier: getRelationshipTier(nextScore),
    ledger: nextLedger,
  };
}

export interface ValidatedNpcProposal {
  emotion: NpcEmotion;
  emotionIntensity: number;
  action: NpcAiAction;
  actionTimer: number;
  giftItem: ResourceItem | null;
  targetBuildingId: string | null;
  targetBuildingName: string | null;
  targetNpcId: string | null;
  nextInventory: Partial<Record<ResourceItem, number>>;
  relationshipScore: number;
  relationshipTier: NpcRelationshipTier;
  ledger: NpcPlayerRelationshipLedger;
  engineNotes: string[];
}

function findMatchingLandmarkBuilding(
  query: string | undefined,
  npc: NpcEntity,
  buildings: Building[]
): Building | null {
  const q = (query ?? '').trim().toLowerCase();
  const candidates = buildings.filter((b) => b.regionId === npc.homeRegionId);
  const pool = candidates.length > 0 ? candidates : buildings;
  if (pool.length === 0) return null;

  if (q) {
    const matched = pool.find(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        BUILDING_TYPE_META[b.type].displayName.toLowerCase().includes(q)
    );
    if (matched) return matched;
  }

  // Fallback to closest public landmark (Market, Inn, Workshop, Forge, Clinic, Well)
  const publicBlds = pool
    .filter((b) => b.id !== npc.homeBuildingId)
    .sort((a, b) => Math.hypot(a.x - npc.x, a.z - npc.z) - Math.hypot(b.x - npc.x, b.z - npc.z));
  return publicBlds[0] ?? pool[0] ?? null;
}

/**
 * Engine-authoritative validator: Gemini proposes emotion/action/item/location,
 * and the game engine verifies every constraint (inventory, relationship, emotion consistency,
 * energy, storm safety, real world targets) before executing.
 */
export function validateAndApplyNpcProposal(params: {
  npc: NpcEntity;
  proposal: NpcAiResponse;
  allNpcs: NpcEntity[];
  buildings: Building[];
  weather: WeatherType;
  time: WorldTimeState;
  charismaBonus: number;
}): ValidatedNpcProposal {
  const { npc, proposal, allNpcs, buildings, weather, time, charismaBonus } = params;
  const engineNotes: string[] = [];
  const category: NpcMemoryCategory = proposal.kategori_memori ?? 'CONVERSATION';

  const emotionRes = evaluateEmotionTransition({
    npc,
    proposedEmotion: proposal.emosi,
    category,
    time,
  });

  const relRes = evaluateRelationshipUpdate({
    npc,
    resolvedEmotion: emotionRes.emotion,
    category,
    time,
    charismaBonus,
  });

  const nextInventory = getEffectiveNpcInventory(npc);
  const ledger = { ...relRes.ledger };
  let action: NpcAiAction = proposal.aksi;
  let giftItem: ResourceItem | null = null;
  let targetBuildingId: string | null = null;
  let targetBuildingName: string | null = null;
  let targetNpcId: string | null = null;

  // Validate action against Emotion, Relationship, Inventory, Energy & World Reality
  if (action === 'memberi_item') {
    const requestedItem =
      proposal.item !== 'NONE' && Object.values(ResourceItem).includes(proposal.item as ResourceItem)
        ? (proposal.item as ResourceItem)
        : null;

    if (relRes.tier === 'HOSTILE' || emotionRes.emotion === 'marah') {
      action = 'diam';
      engineNotes.push('Hadiah dibatalkan oleh engine karena emosi/relasi sedang bermusuhan.');
    } else if (requestedItem && (nextInventory[requestedItem] ?? 0) > 0) {
      giftItem = requestedItem;
      nextInventory[requestedItem] = Math.max(0, (nextInventory[requestedItem] ?? 0) - 1);
      ledger.giftsGivenToPlayer += 1;
    } else {
      // Check if NPC owns any fallback giftable item when friendly enough
      const fallback =
        relRes.nextScore >= 35
          ? GIFTABLE_RESOURCE_ITEMS.find((it) => (nextInventory[it] ?? 0) > 0) ?? null
          : null;
      if (fallback) {
        giftItem = fallback;
        nextInventory[fallback] = Math.max(0, (nextInventory[fallback] ?? 0) - 1);
        ledger.giftsGivenToPlayer += 1;
        engineNotes.push(`Stok ${requestedItem ?? 'item'} habis; diganti stok milik NPC (${RESOURCE_ITEM_META[fallback].displayName}).`);
      } else {
        action = 'menyapa';
        engineNotes.push('Inventori NPC tidak memiliki item hadiah yang tersedia.');
      }
    }
  } else if (action === 'mengikuti_pemain') {
    const canFollow =
      relRes.nextScore >= 45 &&
      emotionRes.emotion !== 'marah' &&
      emotionRes.emotion !== 'takut' &&
      npc.energy >= 25 &&
      weather !== WeatherType.BADAI_PETIR &&
      !npc.insideBuildingId;
    if (!canFollow) {
      action = relRes.nextScore >= 30 ? 'mendekati_pemain' : 'diam';
      engineNotes.push('Aksi mengikuti pemain ditolak engine (butuh relasi cukup, energi, & cuaca aman).');
    }
  } else if (action === 'mendekati_pemain') {
    if (emotionRes.emotion === 'takut' && emotionRes.intensity >= 55) {
      action = 'menjauh';
      engineNotes.push('NPC terlalu takut untuk mendekat; dialihkan menjadi menjauh.');
    } else if (relRes.tier === 'HOSTILE') {
      action = 'diam';
    }
  } else if (action === 'mengarahkan_lokasi') {
    const landmark = findMatchingLandmarkBuilding(proposal.lokasi_tujuan, npc, buildings);
    if (landmark) {
      targetBuildingId = landmark.id;
      targetBuildingName = landmark.name;
    } else {
      action = 'menyapa';
    }
  } else if (action === 'mengajak_npc_lain') {
    const nearbyPeer = allNpcs
      .filter(
        (other) =>
          other.id !== npc.id &&
          !other.insideBuildingId &&
          Math.hypot(other.x - npc.x, other.z - npc.z) <= 24
      )
      .sort(
        (a, b) =>
          Math.hypot(a.x - npc.x, a.z - npc.z) - Math.hypot(b.x - npc.x, b.z - npc.z)
      )[0];
    if (nearbyPeer) {
      targetNpcId = nearbyPeer.id;
    } else {
      action = 'menyapa';
    }
  }

  const actionTimer =
    action === 'mengikuti_pemain'
      ? 16
      : action === 'menjauh' || action === 'mengajak_npc_lain'
        ? 11
        : action === 'mengarahkan_lokasi'
          ? 10
          : 8;

  return {
    emotion: emotionRes.emotion,
    emotionIntensity: emotionRes.intensity,
    action,
    actionTimer,
    giftItem,
    targetBuildingId,
    targetBuildingName,
    targetNpcId,
    nextInventory,
    relationshipScore: relRes.nextScore,
    relationshipTier: relRes.tier,
    ledger,
    engineNotes,
  };
}

function compassDirectionIndonesian(dx: number, dz: number): string {
  const angle = (Math.atan2(dx, -dz) * 180) / Math.PI;
  const norm = ((angle % 360) + 360) % 360;
  if (norm < 22.5 || norm >= 337.5) return 'Utara';
  if (norm < 67.5) return 'Timur Laut';
  if (norm < 112.5) return 'Timur';
  if (norm < 157.5) return 'Tenggara';
  if (norm < 202.5) return 'Selatan';
  if (norm < 247.5) return 'Barat Daya';
  if (norm < 292.5) return 'Barat';
  return 'Barat Laut';
}

export interface CompactWorldAwareness {
  nearbyLandmarks: string[];
  nearbyNpcs: string[];
  economySummary: string;
  availableInventoryItems: NpcGiftItem[];
  relationshipTierLabel: string;
  socialCircle: string;
}

/**
 * Builds a compact, token-efficient World Awareness snapshot for Gemini prompts.
 */
export function buildNpcWorldAwareness(params: {
  npc: NpcEntity;
  allNpcs: NpcEntity[];
  buildings: Building[];
  economy: SettlementEconomy;
  regions: SettlementRegion[];
}): CompactWorldAwareness {
  const { npc, allNpcs, buildings, economy } = params;

  const nearbyLandmarks = buildings
    .filter((b) => b.regionId === npc.homeRegionId || Math.hypot(b.x - npc.x, b.z - npc.z) <= 45)
    .map((b) => ({
      b,
      dist: Math.hypot(b.x - npc.x, b.z - npc.z),
    }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 4)
    .map(({ b, dist }) => {
      const dir = compassDirectionIndonesian(b.x - npc.x, b.z - npc.z);
      return `${b.name} (${dir} ${Math.round(dist)}m)`;
    });

  const nearbyNpcs = allNpcs
    .filter((o) => o.id !== npc.id && !o.insideBuildingId && Math.hypot(o.x - npc.x, o.z - npc.z) <= 22)
    .sort((a, b) => Math.hypot(a.x - npc.x, a.z - npc.z) - Math.hypot(b.x - npc.x, b.z - npc.z))
    .slice(0, 3)
    .map((o) => {
      const kin =
        o.id === npc.partnerId
          ? 'Pasangan'
          : npc.childrenIds.includes(o.id)
            ? 'Anak'
            : OCCUPATION_INFO[o.occupation].displayName;
      return `${o.name} (${kin}, ${Math.round(Math.hypot(o.x - npc.x, o.z - npc.z))}m)`;
    });

  const foodStatus =
    economy.foodSupply >= 45 ? 'melimpah' : economy.foodSupply >= 20 ? 'cukup' : 'menipis';
  const economySummary = `Pangan ${foodStatus} (${Math.round(economy.foodSupply)}), Kemakmuran ${Math.round(economy.prosperity)}/100`;

  const availableInventoryItems = listAvailableGiftItems(npc) as NpcGiftItem[];
  const playerRel = npc.relationships['player'] ?? 15;
  const tier = getRelationshipTier(playerRel);
  const relationshipTierLabel = NPC_RELATIONSHIP_TIER_META[tier].label;

  const partnerName = npc.partnerId
    ? allNpcs.find((n) => n.id === npc.partnerId)?.name ?? null
    : null;
  const socialCircle = partnerName ? `Pasangan: ${partnerName}` : 'Belum berkeluarga';

  return {
    nearbyLandmarks,
    nearbyNpcs,
    economySummary,
    availableInventoryItems,
    relationshipTierLabel,
    socialCircle,
  };
}

export interface NpcSocialExchangeResult {
  speakerLine: string;
  rumorShared: string | null;
  speakerMemoryUpdate: { structuredMemories: NpcMemoryEntry[]; memoryLog: string[] };
  listenerMemoryUpdate: { structuredMemories: NpcMemoryEntry[]; memoryLog: string[] };
  speakerEmotion: NpcEmotion;
  listenerEmotion: NpcEmotion;
  listenerPlayerRelDelta: number;
  mutualRelBoost: number;
}

/**
 * Executes a real NPC-to-NPC social interaction: builds mutual relationships,
 * exchanges player/world rumors into persistent memory, and produces a natural micro-dialogue.
 */
export function executeNpcSocialExchange(params: {
  speaker: NpcEntity;
  listener: NpcEntity;
  weather: WeatherType;
  economy: SettlementEconomy;
  time: WorldTimeState;
  playerName: string;
}): NpcSocialExchangeResult {
  const { speaker, listener, weather, economy, time, playerName } = params;
  const isKin =
    listener.id === speaker.partnerId ||
    listener.householdId === speaker.householdId ||
    speaker.parentIds.includes(listener.id) ||
    speaker.childrenIds.includes(listener.id);

  const speakerPlayerRel = speaker.relationships['player'] ?? 15;
  const speakerTier = getRelationshipTier(speakerPlayerRel);

  let speakerLine: string;
  let rumorShared: string | null = null;
  let listenerPlayerRelDelta = 0;

  // Priority 1: Share notable player reputation rumor if speaker knows the player well (or dislikes them)
  if (speakerTier === 'TRUSTED' || speakerTier === 'CLOSE_FRIEND') {
    speakerLine = `${listener.name}, ${playerName} sangat bisa dipercaya dan sering membantu desa.`;
    rumorShared = `Mendengar dari ${speaker.name} bahwa ${playerName} warga yang dapat dipercaya.`;
    listenerPlayerRelDelta = 2;
  } else if (speakerTier === 'HOSTILE' || speaker.emotion === 'marah') {
    speakerLine = `Hati-hati dengan ${playerName}, ${listener.name}, aku baru saja berselisih dengannya.`;
    rumorShared = `Diperingatkan oleh ${speaker.name} soal perselisihan dengan ${playerName}.`;
    listenerPlayerRelDelta = -2;
  } else if (weather === WeatherType.BADAI_PETIR || weather === WeatherType.HUJAN) {
    speakerLine = `${WEATHER_INFO[weather].displayName} cukup deras hari ini, semoga ladang tetap aman.`;
    rumorShared = `Berbincang dengan ${speaker.name} tentang cuaca ${WEATHER_INFO[weather].displayName.toLowerCase()}.`;
  } else if (economy.foodSupply < 20) {
    speakerLine = `Persediaan pangan desa mulai menipis, kita harus giat memanen minggu ini.`;
    rumorShared = `Mendengar kabar dari ${speaker.name} bahwa persediaan pangan desa sedang menipis.`;
  } else if (isKin) {
    speakerLine = `Bagaimana harimu, ${listener.name}? Jangan lupa beristirahat nanti malam.`;
  } else {
    const occLabel = OCCUPATION_INFO[speaker.occupation].displayName.toLowerCase();
    speakerLine = `Halo ${listener.name}! Pekerjaan sebagai ${occLabel} hari ini berjalan lancar.`;
  }

  const speakerMemoryUpdate = recordNpcMemory(speaker, {
    summary: `Berbincang akrab dengan ${listener.name} di desa.`,
    category: 'SOCIAL_RUMOR',
    importance: isKin ? 5 : 3,
    emotionalImpact: speakerTier === 'HOSTILE' ? -2 : 3,
    day: time.day,
    year: time.year,
    relatedEntityId: listener.id,
  });

  const listenerMemoryUpdate = recordNpcMemory(listener, {
    summary: rumorShared ?? `Berbincang ramah bersama ${speaker.name}.`,
    category: 'SOCIAL_RUMOR',
    importance: rumorShared && listenerPlayerRelDelta !== 0 ? 6 : 3,
    emotionalImpact: listenerPlayerRelDelta < 0 ? -3 : 3,
    day: time.day,
    year: time.year,
    relatedEntityId: listenerPlayerRelDelta !== 0 ? 'player' : speaker.id,
  });

  const speakerEmotion: NpcEmotion =
    speaker.emotion === 'marah' || speaker.emotion === 'takut'
      ? speaker.emotion
      : isKin || speaker.personality === Personality.RAMAH
        ? 'senang'
        : 'netral';

  const listenerEmotion: NpcEmotion =
    listenerPlayerRelDelta < 0
      ? 'takut'
      : listener.emotion === 'marah'
        ? 'marah'
        : isKin
          ? 'senang'
          : 'netral';

  return {
    speakerLine,
    rumorShared,
    speakerMemoryUpdate,
    listenerMemoryUpdate,
    speakerEmotion,
    listenerEmotion,
    listenerPlayerRelDelta,
    mutualRelBoost: isKin ? 4 : 3,
  };
}
