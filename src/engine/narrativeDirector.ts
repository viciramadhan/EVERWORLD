import { ChronicleCategory, ChronicleEntry } from '../model/blueprintModels';
import {
  CompanionId,
  CompanionState,
  CosmicFactionId,
  NarrativeDirectorState,
  RegionMythosState,
  StoryAct,
} from '../model/livingMythosModels';
import {
  computeAverageEcology,
  computeGlobalResonance,
  computeRitualProgress,
  computeTaraHpFromRitual,
  countFreeCities,
  evaluateEndingPriority,
} from './livingMythosMath';
import { TechAndPoliticsEngine } from './techAndPoliticsEngine';

export function createInitialNarrativeState(): NarrativeDirectorState {
  return {
    act: 1,
    ritualActive: false,
    ritualElapsedMinutes: 0,
    ritualPaused: false,
    ritualCancelledByTrust: false,
    ritualProgress: 0,
    playerChoice: 'NONE',
    altarTitikNolIntegrity: 100,
    taraLocationRegionId: 'reg_titik_nol',
    taraRelocationsCount: 0,
    activeEnding: null,
    winningFaction: null,
    legacyShiftYearsApplied: 0,
    playerFactionRep: { GODS: 35, UNDERWORLD: 25, CELESTIAL: 35 },
    firedMainBeats: ['ACT1_AWAKENING'],
    firedEmergentBeats: [],
    firedRecoveryBeats: [],
  };
}

export interface NarrativeStepResult {
  narrative: NarrativeDirectorState;
  companions: Record<CompanionId, CompanionState>;
  chronicle: ChronicleEntry[];
  emittedBeatTitles: string[];
}

export const NarrativeDirector = {
  /**
   * Advances 5-Act story progression, Ritual Tara exact minute math, Tara trust cancellation,
   * 3-layer Chronicle generation (Main, Emergent, Recovery), Ending priority tie-breaker,
   * and 30-year Legacy Shift synthesis.
   */
  stepNarrative(params: {
    narrative: NarrativeDirectorState;
    companions: Record<CompanionId, CompanionState>;
    regions: RegionMythosState[];
    chronicle: ChronicleEntry[];
    year: number;
    day: number;
    ritualElapsedDeltaMinutes?: number;
  }): NarrativeStepResult {
    const {
      narrative,
      companions,
      regions,
      year,
      day,
      ritualElapsedDeltaMinutes = 0,
    } = params;

    let curNarrative = { ...narrative };
    let curCompanions = { ...companions };
    let curChronicle = params.chronicle;
    const emittedBeatTitles: string[] = [];

    const appendBeat = (
      layer: 'MAIN' | 'EMERGENT' | 'RECOVERY',
      beatId: string,
      title: string,
      summary: string,
      category = ChronicleCategory.SOCIETY
    ) => {
      const bucket =
        layer === 'MAIN'
          ? curNarrative.firedMainBeats
          : layer === 'EMERGENT'
            ? curNarrative.firedEmergentBeats
            : curNarrative.firedRecoveryBeats;
      if (bucket.includes(beatId)) return;

      if (layer === 'MAIN') {
        curNarrative = { ...curNarrative, firedMainBeats: [...curNarrative.firedMainBeats, beatId] };
      } else if (layer === 'EMERGENT') {
        curNarrative = {
          ...curNarrative,
          firedEmergentBeats: [...curNarrative.firedEmergentBeats, beatId],
        };
      } else {
        curNarrative = {
          ...curNarrative,
          firedRecoveryBeats: [...curNarrative.firedRecoveryBeats, beatId],
        };
      }
      curChronicle = TechAndPoliticsEngine.appendChronicle(
        curChronicle,
        year,
        day,
        category,
        title,
        summary
      );
      emittedBeatTitles.push(title);
    };

    const globalResonance = computeGlobalResonance(regions);
    const avgEcology = computeAverageEcology(regions);
    const freeCityCount = countFreeCities(regions);
    const sovereignCount = regions.filter((r) => r.sovereignFaction !== null).length;
    const totalDaysElapsed = (year - 1) * 120 + day;

    // 1. Main Act Progression (Acts 1 -> 5)
    let nextAct: StoryAct = curNarrative.act;
    if (nextAct === 1 && (sovereignCount >= 1 || totalDaysElapsed >= 4)) {
      nextAct = 2;
      appendBeat(
        'MAIN',
        'ACT2_FACTION_STIR',
        'Babak II: Gema Tiga Faksi',
        'Dominasi kosmik mulai mengukir tanda di perbatasan lembah; keseimbangan fana diuji.',
        ChronicleCategory.SOCIETY
      );
    }
    if (
      nextAct === 2 &&
      (globalResonance < 35 || totalDaysElapsed >= 20 || regions.some((r) => r.isGreyBlight))
    ) {
      nextAct = 3;
      appendBeat(
        'MAIN',
        'ACT3_RESONANCE_DROP',
        'Babak III: Retaknya Harmoni Global',
        `World Resonance menurun (${globalResonance.toFixed(1)}%), menyingkap kerapuhan segel Altar Titik Nol.`,
        ChronicleCategory.ECOLOGY
      );
    }
    if (
      nextAct === 3 &&
      (curCompanions.TARA.isCaptured || curNarrative.ritualActive || totalDaysElapsed >= 40)
    ) {
      nextAct = 4;
      curCompanions = {
        ...curCompanions,
        TARA: { ...curCompanions.TARA, isCaptured: true },
      };
      appendBeat(
        'MAIN',
        'ACT4_TARA_CATALYST',
        'Babak IV: Katalis di Altar Titik Nol',
        'Tara ditarik menuju Altar Titik Nol saat pusaran faksi kosmik mencapai titik kritis.',
        ChronicleCategory.SOCIETY
      );
    }
    if (
      nextAct === 4 &&
      (curNarrative.ritualActive || curNarrative.playerChoice !== 'NONE' || totalDaysElapsed >= 60)
    ) {
      nextAct = 5;
      appendBeat(
        'MAIN',
        'ACT5_TITIK_NOL_CLIMAX',
        'Babak V: Konfrontasi Altar Titik Nol',
        'Nasib dua dunia ditentukan dalam jendela ritual 60 menit di Altar Titik Nol.',
        ChronicleCategory.SOCIETY
      );
    }
    curNarrative.act = nextAct;

    // 2. Emergent World Layer beats
    const blightRegion = regions.find((r) => r.isGreyBlight);
    if (blightRegion) {
      appendBeat(
        'EMERGENT',
        `EMERGENT_BLIGHT_${blightRegion.regionId}`,
        `Ekspansi Tanah Abu-Abu di ${blightRegion.name}`,
        `Kerusakan ekologi di ${blightRegion.name} menghentikan seluruh dominasi faksi kosmik.`,
        ChronicleCategory.ECOLOGY
      );
    }

    // 3. Recovery Companion Layer beats
    const taraTrust = curCompanions.TARA.trust;
    if (taraTrust >= 65 && !curNarrative.ritualCancelledByTrust) {
      curNarrative.ritualCancelledByTrust = true;
      curNarrative.ritualPaused = true;
      curNarrative.ritualActive = false;
      appendBeat(
        'RECOVERY',
        'TARA_TRUST_CANCELS_RITUAL',
        'Resonansi Kenangan: Ritual Dibatalkan',
        'Kepercayaan Tara (Trust >= 65) mematahkan belenggu katalis dan menghentikan Ritual Pemusnahan.',
        ChronicleCategory.SOCIETY
      );
    }

    // 4. Advance active Ritual Tara with exact minute math (never rounded steps)
    if (
      curNarrative.ritualActive &&
      !curNarrative.ritualPaused &&
      !curNarrative.ritualCancelledByTrust &&
      curNarrative.activeEnding === null &&
      ritualElapsedDeltaMinutes > 0
    ) {
      const nextElapsed = curNarrative.ritualElapsedMinutes + ritualElapsedDeltaMinutes;
      const nextProgress = computeRitualProgress(nextElapsed);
      const nextTaraHp = computeTaraHpFromRitual(nextElapsed);
      curNarrative.ritualElapsedMinutes = nextElapsed;
      curNarrative.ritualProgress = nextProgress;
      curCompanions = {
        ...curCompanions,
        TARA: {
          ...curCompanions.TARA,
          hp: nextTaraHp,
        },
      };
    }

    // 5. Evaluate Priority Tie-Breaker Endings & 30-Year Legacy Shift
    if (curNarrative.activeEnding === null) {
      const endingRes = evaluateEndingPriority({
        ritualProgress: curNarrative.ritualProgress,
        ritualCancelledByTrust: curNarrative.ritualCancelledByTrust,
        taraHp: curCompanions.TARA.hp,
        taraTrust: curCompanions.TARA.trust,
        avgEcology,
        playerChoice: curNarrative.playerChoice,
        altarIntegrity: curNarrative.altarTitikNolIntegrity,
        freeCityCount,
        regions,
        playerFactionRep: curNarrative.playerFactionRep,
      });

      if (endingRes.ending !== null) {
        curNarrative.activeEnding = endingRes.ending;
        curNarrative.winningFaction = endingRes.winningFaction;
        curNarrative.legacyShiftYearsApplied = 30;
        const endingLabelMap = {
          COLLAPSED_VEIL: 'The Collapsed Veil — Tabir Antar Dunia Runtuh',
          ETERNAL_WARDEN: 'The Eternal Warden — Penjaga Abadi Dua Dunia',
          SOVEREIGN_MORTALS: 'The Sovereign Mortals — Kedaulatan Makhluk Fana',
          MYTHIC_ASCENSION: `The Mythic Ascension — Kenaikan Kosmik (${endingRes.winningFaction ?? 'Faksi'})`,
        };
        appendBeat(
          'MAIN',
          `ENDING_${endingRes.ending}`,
          endingLabelMap[endingRes.ending],
          'Tiga puluh tahun berlalu setelah konklusi Titik Nol — warisan keputusan mengubah lanskap peradaban.',
          ChronicleCategory.SOCIETY
        );
      }
    }

    return {
      narrative: curNarrative,
      companions: curCompanions,
      chronicle: curChronicle,
      emittedBeatTitles,
    };
  },

  adjustFactionReputation(
    rep: Record<CosmicFactionId, number>,
    faction: CosmicFactionId,
    delta: number
  ): Record<CosmicFactionId, number> {
    return {
      ...rep,
      [faction]: Math.max(0, Math.min(100, (rep[faction] ?? 0) + delta)),
    };
  },
};
