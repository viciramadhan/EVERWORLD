import type {
  NpcChatMessage,
  NpcEmotion,
  NpcMemoryEntry,
  NpcPlayerRelationshipLedger,
  ResourceItem,
} from './worldModels';

export type CosmicFactionId = 'GODS' | 'UNDERWORLD' | 'CELESTIAL';

export const ALL_COSMIC_FACTIONS: readonly CosmicFactionId[] = [
  'GODS',
  'UNDERWORLD',
  'CELESTIAL',
];

export const COSMIC_FACTION_META: Record<
  CosmicFactionId,
  { displayName: string; doctrine: string; accentHex: string }
> = {
  GODS: {
    displayName: 'Dewa Lama',
    doctrine: 'Harmoni tatanan sakral, panen terberkati, dan hukum kuno',
    accentHex: '#e8c468',
  },
  UNDERWORLD: {
    displayName: 'Alam Bawah',
    doctrine: 'Siklus bayangan, akar dalam, dan kekuatan dari ketahanan',
    accentHex: '#b36cf2',
  },
  CELESTIAL: {
    displayName: 'Makhluk Langit',
    doctrine: 'Resonansi aether murni, pengetahuan bintang, dan transendensi',
    accentHex: '#5ac8fa',
  },
};

export type BiomePhaseState =
  | 'NATURAL'
  | 'PHASE_1_BORDER_SIGNALS'
  | 'PHASE_2_TRANSITION'
  | 'PHASE_3_SOVEREIGN'
  | 'GREY_BLIGHT'
  | 'RECOVERY';

export type SettlementTierId =
  | 'KAMP_PENGUNGSI'
  | 'DESA_AGRARIS'
  | 'KOTA_BENTENG'
  | 'NEGARA_KOTA_MANDIRI';

export const SETTLEMENT_TIER_DISPLAY: Record<SettlementTierId, string> = {
  KAMP_PENGUNGSI: 'Kamp Pengungsi',
  DESA_AGRARIS: 'Desa Agraris',
  KOTA_BENTENG: 'Kota Benteng',
  NEGARA_KOTA_MANDIRI: 'Negara-Kota Mandiri',
};

export type DualWorldLocation = 'EARTH' | 'EVERWORLD' | 'NEUTRAL_ZONE' | 'STRANDED';
export type FreezePhase = 'NONE' | 'SLOWDOWN' | 'FROZEN';
export type AstralRiskTier = 'STABLE' | 'BLEED' | 'CRITICAL' | 'STRANDED';

export interface MacroEntityStub {
  id: string;
  kind: 'NPC' | 'FAUNA';
  subtype: string;
  name?: string;
  health: number;
  maxHealth: number;
  ageDays: number;
  occupation?: string;
  mutated?: boolean;
  injured?: boolean;
  regionId: string;
  lastKnownX: number;
  lastKnownZ: number;
  // Optional lossless identity snapshot fields for MACRO <-> ACTIVE round-trips
  homeBuildingId?: string;
  householdId?: string;
  familyId?: string;
  partnerId?: string | null;
  parentIds?: string[];
  childrenIds?: string[];
  relationships?: Record<string, number>;
  coins?: number;
  skillLevel?: number;
  personality?: string;
  genderPresentation?: string;
  isCaravan?: boolean;
  caravanRouteIndex?: number;
  workSpotX?: number;
  workSpotZ?: number;
  memoryLog?: string[];
  structuredMemories?: NpcMemoryEntry[];
  playerLedger?: NpcPlayerRelationshipLedger;
  inventory?: Partial<Record<ResourceItem, number>>;
  emotion?: NpcEmotion;
  emotionIntensity?: number;
  chatHistory?: NpcChatMessage[];
  skinColorHex?: number;
  hairColorHex?: number;
  outfitPrimaryHex?: number;
  outfitAccentHex?: number;
  habitat?: string;
  herdId?: string | null;
  sex?: 'M' | 'F';
  ownerId?: string | null;
}

export interface RegionMacroPopulation {
  npcCount: number;
  herbivoreCount: number;
  predatorCount: number;
  livestockCount: number;
  carryCapacity: number;
  foodReserve: number;
  diseasePrevalence: number; // 0..1
  starvationPressure: number; // 0..1
}

export interface RegionMythosState {
  regionId: string;
  name: string;
  centerX: number;
  centerZ: number;
  radius: number;
  resonance: Record<CosmicFactionId, number>;
  dominanceIndex: Record<CosmicFactionId, number>;
  sovereignFaction: CosmicFactionId | null;
  biomePhase: BiomePhaseState;
  greyBlightLevel: number; // 0..100
  isGreyBlight: boolean;
  altarIntegrity: number; // 0..100
  tradeBlockade: boolean;
  decayBase: number; // 1.5..2.5 normal, 3.5..4.5 blockade/destroyed altar
  prayerActivity: number; // P [0..100]
  shrinePresence: number; // S [0..100]
  ecologySynergy: number; // E [0..100]
  ecologyHealth: number; // 0..100
  securityScore: number; // 0..100
  phase2ProgressDays: number;
  recoveryDaysRemaining: number;
  settlementTier: SettlementTierId;
  macroPopulation: RegionMacroPopulation;
  lodMode: 'ACTIVE' | 'MACRO';
  activeEntityIds: string[];
  macroEntityStubs: MacroEntityStub[];
}

export interface MasterClockState {
  fixedTickCount: number; // 20 Hz fixed simulation ticks
  earthSimulationSeconds: number;
  everworldSimulationSeconds: number;
  realSecondsElapsed: number;
  timeScale: number; // 1.0 normal, 0.05 slowdown, 0.0 freeze
  freezePhase: FreezePhase;
  freezeRealTimerSec: number; // 0..15.0 real-time sec countdown
  isPaused: boolean;
  lastHourlyMacroTick: number;
  lastDailyMacroTick: number;
  lastWatchdogDay: number;
  activeLocation: DualWorldLocation;
  astralDrift: number; // 0..100
  astralRiskTier: AstralRiskTier;
  lastPurificationDay: number; // -999 if unused (3-day Neutral Zone cooldown)
  forcedTransferDelayMinutes: number;
  emergencyWakeUpCount: number;
}

export type WriterDomain =
  | 'SIMULATION_CORE'
  | 'REGION_MANAGER'
  | 'ENTITY_MANAGER'
  | 'NARRATIVE_DIRECTOR'
  | 'SAVE_MANAGER'
  | 'UTILITY_AI'
  | 'COMPANION_AI';

export type EventPriority =
  | 'P0_CRITICAL'
  | 'P1_WORLD_CHANGE'
  | 'P2_SOCIAL'
  | 'P3_AMBIENT';

export interface BusEvent {
  eventUUID: string;
  originTick: number;
  causationId: string | null;
  priority: EventPriority;
  type: string;
  targetDomain: WriterDomain;
  payload: Record<string, unknown>;
  subPass: number;
}

export interface EventBusState {
  deferredQueue: BusEvent[];
  processedEventUUIDs: string[];
  peakDeferredQueueSize: number;
  lastTickEventsProcessed: number;
  lastTickSubPasses: number;
  overflowTicks: number;
  deferredRecoveryTicks: number;
}

export type CompanionId = 'RAKA' | 'NADIA' | 'TARA';

export interface CompanionMemoryEntry {
  id: string;
  text: string;
  emotionalWeight: number; // [-10..+10]
  significance: number; // [0.1..1.0]
  tags: string[];
  createdDay: number;
}

export interface CompanionState {
  id: CompanionId;
  name: string;
  title: string;
  harmonicIndex: number;
  hp: number;
  maxHp: number;
  trust: number; // 0..100
  loyalty: number; // 0..100
  trauma: number; // 0..100
  factionAffinity: Record<CosmicFactionId, number>; // -100..+100
  ideology: string;
  ambition: string;
  regionId: string;
  isCaptured: boolean;
  recoveryPathStarted: boolean;
  recoveryStepsCompleted: string[];
  memoryLog: CompanionMemoryEntry[];
}

export type PlayerSkillId =
  | 'FARMING_ECOLOGY'
  | 'CRAFTING_SMITHING'
  | 'COMBAT_WARDING'
  | 'DIPLOMACY_TRADE'
  | 'LORE_RESONANCE'
  | 'MEDICINE_HERBALISM'
  | 'SURVIVAL_SCOUTING'
  | 'ASTRAL_NAVIGATION';

export const PLAYER_SKILL_LABELS: Record<PlayerSkillId, string> = {
  FARMING_ECOLOGY: 'Ekologi & Agraria',
  CRAFTING_SMITHING: 'Tempa & Konstruksi',
  COMBAT_WARDING: 'Bela & Pertahanan',
  DIPLOMACY_TRADE: 'Diplomasi & Niaga',
  LORE_RESONANCE: 'Pengetahuan Resonansi',
  MEDICINE_HERBALISM: 'Herbal & Medis',
  SURVIVAL_SCOUTING: 'Navigasi Alam Liar',
  ASTRAL_NAVIGATION: 'Navigasi Astral',
};

export type StoryAct = 1 | 2 | 3 | 4 | 5;

export type EndingId =
  | 'COLLAPSED_VEIL'
  | 'ETERNAL_WARDEN'
  | 'SOVEREIGN_MORTALS'
  | 'MYTHIC_ASCENSION';

export type PlayerEndgameChoice = 'NONE' | 'JANGKAR_PENYEIMBANG' | 'HANCURKAN_ALTAR' | 'ASCENSION';

export interface NarrativeDirectorState {
  act: StoryAct;
  ritualActive: boolean;
  ritualElapsedMinutes: number; // 0..60 EW minutes
  ritualPaused: boolean;
  ritualCancelledByTrust: boolean;
  ritualProgress: number; // 0..100
  playerChoice: PlayerEndgameChoice;
  altarTitikNolIntegrity: number; // 0..100
  taraLocationRegionId: string;
  taraRelocationsCount: number;
  activeEnding: EndingId | null;
  winningFaction: CosmicFactionId | null;
  legacyShiftYearsApplied: number;
  playerFactionRep: Record<CosmicFactionId, number>;
  firedMainBeats: string[];
  firedEmergentBeats: string[];
  firedRecoveryBeats: string[];
}

export interface FactionStrategyState {
  targetRegionId: string;
  posture: 'EXPAND' | 'CONSOLIDATE' | 'CONTEST';
  cooldownDays: number;
}

export interface LivingMythosState {
  clock: MasterClockState;
  regions: RegionMythosState[];
  factionStrategyMemory: Record<CosmicFactionId, FactionStrategyState>;
  companions: Record<CompanionId, CompanionState>;
  protagonistHarmonicIndex: number; // 62
  playerSkills: Record<PlayerSkillId, number>;
  narrative: NarrativeDirectorState;
  eventBus: EventBusState;
  deadNpcRegistry: string[];
  extinctSpeciesByRegion: Record<string, string[]>;
  watchdogReport: {
    lastRunDay: number;
    anomaliesFixed: number;
    lastNotes: string[];
  };
  prngState: number;
}
