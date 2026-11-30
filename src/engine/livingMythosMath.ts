import {
  ALL_COSMIC_FACTIONS,
  AstralRiskTier,
  CompanionMemoryEntry,
  CosmicFactionId,
  EndingId,
  PlayerEndgameChoice,
  RegionMythosState,
} from '../model/livingMythosModels';

export const K_PROD_RESONANCE = 0.11; // QA Addendum v1.2.2a override (replaces 0.08)
export const RITUAL_DURATION_EW_MINUTES = 60;
export const MEMORY_LOG_MAX_ENTRIES = 50;
export const ACTIVE_NPC_CAP = 150;
export const ACTIVE_FAUNA_CAP = 300;
export const LOD_ACTIVE_RADIUS_METERS = 150;
export const BACKGROUND_AI_BUDGET_PER_TICK = 15;

export function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export interface ResonanceInputs {
  prayer: number; // P [0..100]
  shrine: number; // S [0..100]
  ecology: number; // E [0..100]
}

/**
 * Formula: ΔR_faksi = k_prod * (0.45*P + 0.35*S + 0.20*E) * (1 - R_lama / 100) - D_region
 * k_prod = 0.11 (QA Addendum v1.2.2a).
 */
export function computeFactionResonanceDelta(params: {
  oldResonance: number;
  prayer: number;
  shrine: number;
  ecology: number;
  decayBase: number;
  kProd?: number;
}): { delta: number; newResonance: number; weightedInput: number } {
  const rOld = clamp(params.oldResonance, 0, 100);
  const p = clamp(params.prayer, 0, 100);
  const s = clamp(params.shrine, 0, 100);
  const e = clamp(params.ecology, 0, 100);
  const kProd = params.kProd ?? K_PROD_RESONANCE;
  const decay = Math.max(0, params.decayBase);

  const weightedInput = 0.45 * p + 0.35 * s + 0.20 * e;
  const delta = kProd * weightedInput * (1 - rOld / 100) - decay;
  const newResonance = clamp(rOld + delta, 0, 100);
  return { delta, newResonance, weightedInput };
}

/**
 * Computes resonance updates for all 3 cosmic factions simultaneously from the same old snapshot
 * so processing order never biases results (PDEP WP-01 / WP-05).
 */
export function computeSimultaneousResonanceStep(params: {
  oldResonance: Record<CosmicFactionId, number>;
  inputs: Record<CosmicFactionId, ResonanceInputs>;
  decayBase: number;
  kProd?: number;
}): Record<CosmicFactionId, number> {
  const { oldResonance, inputs, decayBase, kProd = K_PROD_RESONANCE } = params;
  const next = {} as Record<CosmicFactionId, number>;
  for (const faction of ALL_COSMIC_FACTIONS) {
    const fInput = inputs[faction];
    next[faction] = computeFactionResonanceDelta({
      oldResonance: oldResonance[faction],
      prayer: fInput.prayer,
      shrine: fInput.shrine,
      ecology: fInput.ecology,
      decayBase,
      kProd,
    }).newResonance;
  }
  return next;
}

/**
 * DI_faksi = R_faksi - max(R_lawan_1, R_lawan_2)
 */
export function computeDominanceIndex(
  resonance: Record<CosmicFactionId, number>
): Record<CosmicFactionId, number> {
  return {
    GODS: resonance.GODS - Math.max(resonance.UNDERWORLD, resonance.CELESTIAL),
    UNDERWORLD: resonance.UNDERWORLD - Math.max(resonance.GODS, resonance.CELESTIAL),
    CELESTIAL: resonance.CELESTIAL - Math.max(resonance.GODS, resonance.UNDERWORLD),
  };
}

export interface RegionControlStatus {
  dominanceIndex: Record<CosmicFactionId, number>;
  sovereignFaction: CosmicFactionId | null;
  leadingFaction: CosmicFactionId;
  atrophyFactions: CosmicFactionId[];
  isContested: boolean;
}

export function evaluateRegionControl(
  resonance: Record<CosmicFactionId, number>,
  isGreyBlight: boolean
): RegionControlStatus {
  const dominanceIndex = computeDominanceIndex(resonance);
  let leadingFaction: CosmicFactionId = 'GODS';
  let bestVal = -1;
  const atrophyFactions: CosmicFactionId[] = [];
  let sovereignFaction: CosmicFactionId | null = null;

  for (const faction of ALL_COSMIC_FACTIONS) {
    const r = resonance[faction];
    if (r > bestVal) {
      bestVal = r;
      leadingFaction = faction;
    }
    if (r < 10.0) {
      atrophyFactions.push(faction);
    }
    if (!isGreyBlight && r >= 50.0 && dominanceIndex[faction] >= 15.0) {
      sovereignFaction = faction;
    }
  }

  return {
    dominanceIndex,
    sovereignFaction,
    leadingFaction,
    atrophyFactions,
    isContested: !isGreyBlight && sovereignFaction === null && bestVal >= 35.0,
  };
}

export const ASTRAL_DRIFT_DELTAS = {
  MINOR_ARTIFACT: 3,
  MEDIUM_SPELL: 8,
  MYTHIC_POTION: 12,
  FORCED_TRANSFER: 15,
  EARTH_NATURAL_SLEEP: -5,
  NEUTRAL_ZONE_PURIFICATION: -10,
} as const;

export function applyAstralDriftDelta(currentDrift: number, delta: number): number {
  return clamp(currentDrift + delta, 0, 100);
}

export function getAstralRiskTier(drift: number): AstralRiskTier {
  const clamped = clamp(drift, 0, 100);
  if (clamped >= 100) return 'STRANDED';
  if (clamped >= 80) return 'CRITICAL';
  if (clamped >= 40) return 'BLEED';
  return 'STABLE';
}

export function canUseConsciousTransfer(drift: number): boolean {
  return clamp(drift, 0, 100) < 80;
}

export function canPurifyInNeutralZone(currentDay: number, lastPurificationDay: number): boolean {
  if (lastPurificationDay < 0) return true;
  return currentDay - lastPurificationDay >= 3;
}

/**
 * QA Addendum v1.2.2a:
 * Always compute from exact elapsed time: clamp((elapsedMinutes / 60) * 100, 0, 100).
 */
export function computeRitualProgress(elapsedMinutes: number): number {
  return clamp((Math.max(0, elapsedMinutes) / RITUAL_DURATION_EW_MINUTES) * 100, 0, 100);
}

/**
 * QA Addendum v1.2.2a:
 * Tara_HP = clamp(100 - 1.2 * activeMinutes, 0, 100) -> 0m:100, 30m:64, 60m:28.
 */
export function computeTaraHpFromRitual(activeMinutes: number): number {
  return clamp(100 - 1.2 * Math.max(0, activeMinutes), 0, 100);
}

export type UtilityRoleArchetype =
  | 'FARMER_GATHERER'
  | 'MERCHANT_ARTISAN'
  | 'GUARD_SOLDIER'
  | 'HEALER_ELDER';

export interface UtilityRoleWeights {
  wN: number;
  wE: number;
  wS: number;
}

export const UTILITY_ROLE_WEIGHTS: Record<UtilityRoleArchetype, UtilityRoleWeights> = {
  FARMER_GATHERER: { wN: 0.50, wE: 0.30, wS: 0.20 },
  MERCHANT_ARTISAN: { wN: 0.30, wE: 0.55, wS: 0.15 },
  GUARD_SOLDIER: { wN: 0.35, wE: 0.15, wS: 0.50 },
  HEALER_ELDER: { wN: 0.40, wE: 0.15, wS: 0.45 },
};

export interface UtilityCandidate {
  id: string;
  needUrgency: number; // [0..1]
  economicGain: number; // [0..1]
  socialNorm: number; // [0..1]
  riskFactor: number; // [0..1]
  isSurvivalAction?: boolean;
}

/**
 * QA Addendum v1.2.2a:
 * UtilityScore = (w_n*NeedUrgency + w_e*EconomicGain + w_s*SocialNorm) * (1 - RiskFactor)
 */
export function computeUtilityScore(
  candidate: Omit<UtilityCandidate, 'id' | 'isSurvivalAction'>,
  weights: UtilityRoleWeights
): number {
  const n = clamp(candidate.needUrgency, 0, 1);
  const e = clamp(candidate.economicGain, 0, 1);
  const s = clamp(candidate.socialNorm, 0, 1);
  const risk = clamp(candidate.riskFactor, 0, 1);
  const base = weights.wN * n + weights.wE * e + weights.wS * s;
  return clamp(base * (1 - risk), 0, 1);
}

export interface UtilitySelectionResult {
  chosenId: string;
  chosenScore: number;
  hardInterrupted: boolean;
  hysteresisHeld: boolean;
  scores: Record<string, number>;
}

export function selectUtilityActionWithHysteresis(params: {
  candidates: UtilityCandidate[];
  weights: UtilityRoleWeights;
  currentActionId: string | null;
  criticalNeedUrgency: number;
  hysteresisThreshold?: number;
}): UtilitySelectionResult {
  const {
    candidates,
    weights,
    currentActionId,
    criticalNeedUrgency,
    hysteresisThreshold = 0.05,
  } = params;

  const scores: Record<string, number> = {};
  for (const c of candidates) {
    scores[c.id] = computeUtilityScore(c, weights);
  }

  if (candidates.length === 0) {
    return {
      chosenId: currentActionId ?? 'IDLE',
      chosenScore: 0,
      hardInterrupted: false,
      hysteresisHeld: false,
      scores,
    };
  }

  // Hard interrupt when NeedUrgency >= 0.85
  if (criticalNeedUrgency >= 0.85) {
    const survival =
      candidates
        .filter((c) => c.isSurvivalAction)
        .sort((a, b) => scores[b.id] - scores[a.id])[0] ??
      candidates.slice().sort((a, b) => b.needUrgency - a.needUrgency)[0];

    return {
      chosenId: survival.id,
      chosenScore: scores[survival.id],
      hardInterrupted: true,
      hysteresisHeld: false,
      scores,
    };
  }

  let best = candidates[0];
  for (let i = 1; i < candidates.length; i++) {
    const cur = candidates[i];
    if (scores[cur.id] > scores[best.id]) {
      best = cur;
    }
  }

  if (currentActionId && Object.prototype.hasOwnProperty.call(scores, currentActionId)) {
    const currentScore = scores[currentActionId];
    if (best.id !== currentActionId && scores[best.id] - currentScore < hysteresisThreshold) {
      return {
        chosenId: currentActionId,
        chosenScore: currentScore,
        hardInterrupted: false,
        hysteresisHeld: true,
        scores,
      };
    }
  }

  return {
    chosenId: best.id,
    chosenScore: scores[best.id],
    hardInterrupted: false,
    hysteresisHeld: false,
    scores,
  };
}

export function computeMemoryRelevance(entryTags: readonly string[], contextTags: readonly string[]): number {
  if (contextTags.length === 0 || entryTags.length === 0) return 0.5;
  let matches = 0;
  for (const t of contextTags) {
    if (entryTags.includes(t)) matches += 1;
  }
  return clamp(0.5 + matches * 0.5, 0.5, 2.0);
}

export function computeMemoryScore(
  entry: Pick<CompanionMemoryEntry, 'emotionalWeight' | 'significance' | 'tags'>,
  contextTags: readonly string[]
): number {
  const absWeight = Math.abs(clamp(entry.emotionalWeight, -10, 10));
  const sig = clamp(entry.significance, 0.1, 1.0);
  const rel = computeMemoryRelevance(entry.tags, contextTags);
  return absWeight * sig * rel;
}

export function selectTopMemories(
  entries: readonly CompanionMemoryEntry[],
  contextTags: readonly string[],
  limit = 5
): CompanionMemoryEntry[] {
  return entries
    .slice()
    .sort((a, b) => {
      const diff = computeMemoryScore(b, contextTags) - computeMemoryScore(a, contextTags);
      if (Math.abs(diff) > 1e-6) return diff;
      return b.createdDay - a.createdDay;
    })
    .slice(0, Math.max(0, limit));
}

export function decayMemoryLog(
  entries: readonly CompanionMemoryEntry[],
  daysElapsed = 1
): CompanionMemoryEntry[] {
  const days = Math.max(0, daysElapsed);
  if (days === 0) return entries.slice(0, MEMORY_LOG_MAX_ENTRIES);

  const next: CompanionMemoryEntry[] = [];
  for (const entry of entries) {
    const absW = Math.abs(entry.emotionalWeight);
    const ratePerDay = absW >= 8.0 ? 0.03 : 0.15;
    const dec = ratePerDay * days;
    const nextAbs = Math.max(0, absW - dec);
    // Keep core trauma/bliss above minimal threshold or drop faded minor memories
    if (nextAbs < 0.1 && absW < 8.0) continue;
    const sign = entry.emotionalWeight >= 0 ? 1 : -1;
    next.push({
      ...entry,
      emotionalWeight: Number((sign * nextAbs).toFixed(4)),
    });
  }

  return next
    .sort((a, b) => Math.abs(b.emotionalWeight) * b.significance - Math.abs(a.emotionalWeight) * a.significance)
    .slice(0, MEMORY_LOG_MAX_ENTRIES);
}

export function appendMemoryLogEntry(
  entries: readonly CompanionMemoryEntry[],
  newEntry: CompanionMemoryEntry
): CompanionMemoryEntry[] {
  const filtered = entries.filter((e) => e.id !== newEntry.id);
  const combined = [...filtered, newEntry];
  if (combined.length <= MEMORY_LOG_MAX_ENTRIES) return combined;
  // Keep highest impact + newest entries up to cap 50
  return combined
    .sort((a, b) => {
      const scoreDiff =
        Math.abs(b.emotionalWeight) * b.significance - Math.abs(a.emotionalWeight) * a.significance;
      if (Math.abs(scoreDiff) > 1e-4) return scoreDiff;
      return b.createdDay - a.createdDay;
    })
    .slice(0, MEMORY_LOG_MAX_ENTRIES);
}

export function computeGlobalResonance(regions: readonly RegionMythosState[]): number {
  if (regions.length === 0) return 0;
  let sum = 0;
  for (const r of regions) {
    const maxR = Math.max(r.resonance.GODS, r.resonance.UNDERWORLD, r.resonance.CELESTIAL);
    const effective = r.isGreyBlight ? maxR * 0.25 : maxR;
    sum += effective;
  }
  return clamp(sum / regions.length, 0, 100);
}

export function computeAverageEcology(regions: readonly RegionMythosState[]): number {
  if (regions.length === 0) return 0;
  const sum = regions.reduce((acc, r) => acc + clamp(r.ecologyHealth, 0, 100), 0);
  return clamp(sum / regions.length, 0, 100);
}

export function countFreeCities(regions: readonly RegionMythosState[]): number {
  return regions.filter(
    (r) =>
      !r.isGreyBlight &&
      r.sovereignFaction === null &&
      (r.settlementTier === 'KOTA_BENTENG' || r.settlementTier === 'NEGARA_KOTA_MANDIRI')
  ).length;
}

export interface EndingEvaluationInput {
  ritualProgress: number;
  ritualCancelledByTrust: boolean;
  taraHp: number;
  taraTrust: number;
  avgEcology: number;
  playerChoice: PlayerEndgameChoice;
  altarIntegrity: number;
  freeCityCount: number;
  regions: readonly RegionMythosState[];
  playerFactionRep: Record<CosmicFactionId, number>;
}

/**
 * Evaluates ending conditions strictly in deterministic priority order (1 -> 2 -> 3 -> 4).
 * Implements QA Addendum v1.2.2a threshold refinements.
 */
export function evaluateEndingPriority(input: EndingEvaluationInput): {
  ending: EndingId | null;
  winningFaction: CosmicFactionId | null;
} {
  // 1. The Collapsed Veil (Highest Priority - Bad Ending)
  if ((input.ritualProgress >= 100 && !input.ritualCancelledByTrust) || input.taraHp <= 0) {
    return { ending: 'COLLAPSED_VEIL', winningFaction: null };
  }

  // 2. The Eternal Warden (Sacrifice / Duty)
  if (
    input.taraTrust >= 65 &&
    input.avgEcology < 45.0 &&
    input.playerChoice === 'JANGKAR_PENYEIMBANG'
  ) {
    return { ending: 'ETERNAL_WARDEN', winningFaction: null };
  }

  // 3. The Sovereign Mortals (True Balance)
  if (
    input.altarIntegrity === 0 &&
    input.avgEcology >= 55.0 &&
    input.freeCityCount >= 2 &&
    input.taraHp > 20
  ) {
    return { ending: 'SOVEREIGN_MORTALS', winningFaction: null };
  }

  // 4. The Mythic Ascension (Faction Victory - Addendum DI >= 30 on >= 60% regions)
  if (input.altarIntegrity > 0 && input.taraHp > 20 && input.regions.length > 0) {
    const requiredRegionCount = Math.ceil(input.regions.length * 0.6);
    let bestFaction: CosmicFactionId | null = null;
    let bestScore = -1;

    for (const faction of ALL_COSMIC_FACTIONS) {
      if ((input.playerFactionRep[faction] ?? 0) < 75) continue;
      let matchingRegions = 0;
      let totalRes = 0;
      for (const region of input.regions) {
        const di = region.dominanceIndex?.[faction] ?? computeDominanceIndex(region.resonance)[faction];
        if (!region.isGreyBlight && region.resonance[faction] >= 50 && di >= 30) {
          matchingRegions += 1;
          totalRes += region.resonance[faction];
        }
      }
      if (matchingRegions >= requiredRegionCount && totalRes > bestScore) {
        bestScore = totalRes;
        bestFaction = faction;
      }
    }

    if (bestFaction) {
      return { ending: 'MYTHIC_ASCENSION', winningFaction: bestFaction };
    }
  }

  return { ending: null, winningFaction: null };
}

export interface NetPopulationInput {
  initialPop: number;
  births: number;
  immigration: number;
  deathsOldAge: number;
  deathsStarvation: number;
  deathsPredation: number;
  deathsDisease: number;
  deathsDisaster: number;
  huntedByNpc: number;
  huntedByPlayer: number;
  emigration: number;
}

/**
 * QA Addendum v1.2.2a Net Population Reconciliation:
 * N_baru = N_awal + (N_lahir + N_imigrasi) - (N_usia + N_lapar + N_predasi + N_penyakit + N_bencana + N_buru_NPC + N_buru_pemain + N_emigrasi)
 */
export function reconcileNetPopulation(input: NetPopulationInput): number {
  const inflows = Math.max(0, input.births) + Math.max(0, input.immigration);
  const outflows =
    Math.max(0, input.deathsOldAge) +
    Math.max(0, input.deathsStarvation) +
    Math.max(0, input.deathsPredation) +
    Math.max(0, input.deathsDisease) +
    Math.max(0, input.deathsDisaster) +
    Math.max(0, input.huntedByNpc) +
    Math.max(0, input.huntedByPlayer) +
    Math.max(0, input.emigration);
  return Math.max(0, Math.round(input.initialPop + inflows - outflows));
}
