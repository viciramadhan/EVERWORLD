import {
  CompanionId,
  CompanionMemoryEntry,
  CompanionState,
  CosmicFactionId,
  PlayerSkillId,
  RegionMythosState,
} from '../model/livingMythosModels';
import {
  appendMemoryLogEntry,
  clamp,
  decayMemoryLog,
  selectTopMemories,
} from './livingMythosMath';

export function createInitialPlayerSkills(): Record<PlayerSkillId, number> {
  return {
    FARMING_ECOLOGY: 15,
    CRAFTING_SMITHING: 12,
    COMBAT_WARDING: 14,
    DIPLOMACY_TRADE: 16,
    LORE_RESONANCE: 10,
    MEDICINE_HERBALISM: 12,
    SURVIVAL_SCOUTING: 18,
    ASTRAL_NAVIGATION: 8,
  };
}

export function createInitialCompanions(
  currentDay = 1
): Record<CompanionId, CompanionState> {
  return {
    RAKA: {
      id: 'RAKA',
      name: 'Raka',
      title: 'Penjaga Perbatasan Everdale',
      harmonicIndex: 54,
      hp: 100,
      maxHp: 100,
      trust: 56,
      loyalty: 60,
      trauma: 14,
      factionAffinity: { GODS: 32, UNDERWORLD: -15, CELESTIAL: 12 },
      ideology: 'Perlindungan warga fana dan ketertiban perbatasan',
      ambition: 'Membangun garis pertahanan desa bebas dari korupsi aether',
      regionId: 'reg_everdale',
      isCaptured: false,
      recoveryPathStarted: false,
      recoveryStepsCompleted: [],
      memoryLog: [
        {
          id: 'mem_raka_init',
          text: 'Menjaga gerbang Everdale saat langit bergetar oleh resonansi awal.',
          emotionalWeight: 4.5,
          significance: 0.7,
          tags: ['defense', 'everdale'],
          createdDay: currentDay,
        },
      ],
    },
    NADIA: {
      id: 'NADIA',
      name: 'Nadia',
      title: 'Arsiparis & Peneliti Resonansi',
      harmonicIndex: 58,
      hp: 100,
      maxHp: 100,
      trust: 62,
      loyalty: 58,
      trauma: 10,
      factionAffinity: { GODS: 14, UNDERWORLD: 5, CELESTIAL: 44 },
      ideology: 'Pengetahuan terbuka dan keseimbangan antara Bumi & Everworld',
      ambition: 'Memecahkan cetak biru Altar Titik Nol tanpa mengorbankan nyawa',
      regionId: 'reg_aetherion',
      isCaptured: false,
      recoveryPathStarted: false,
      recoveryStepsCompleted: [],
      memoryLog: [
        {
          id: 'mem_nadia_init',
          text: 'Mencatat anomali frekuensi pertama di Menara Kristal Aetherion.',
          emotionalWeight: 5.0,
          significance: 0.75,
          tags: ['research', 'aether', 'altar'],
          createdDay: currentDay,
        },
      ],
    },
    TARA: {
      id: 'TARA',
      name: 'Tara',
      title: 'Katalis Harmonik (Indeks 96)',
      harmonicIndex: 96,
      hp: 100,
      maxHp: 100,
      trust: 50,
      loyalty: 52,
      trauma: 24,
      factionAffinity: { GODS: 10, UNDERWORLD: 10, CELESTIAL: 10 },
      ideology: 'Tidak ada dunia yang boleh hidup di atas penderitaan dunia lain',
      ambition: 'Membebaskan diri dari takdir katalis dan menyembuhkan tabir retak',
      regionId: 'reg_titik_nol',
      isCaptured: false,
      recoveryPathStarted: false,
      recoveryStepsCompleted: [],
      memoryLog: [
        {
          id: 'mem_tara_init',
          text: 'Merasakan gema dua dunia yang menarik kesadaran sejak hari pertama.',
          emotionalWeight: -6.0,
          significance: 0.9,
          tags: ['ritual', 'tara', 'memory'],
          createdDay: currentDay,
        },
      ],
    },
  };
}

export const CompanionMatrixEngine = {
  advancePlayerSkill(
    skills: Record<PlayerSkillId, number>,
    skillId: PlayerSkillId,
    gain: number
  ): Record<PlayerSkillId, number> {
    if (gain <= 0) return skills;
    const prev = skills[skillId] ?? 0;
    const next = clamp(Number((prev + gain).toFixed(3)), 0, 100);
    if (next === prev) return skills;
    return {
      ...skills,
      [skillId]: next,
    };
  },

  recordCompanionMemory(
    companion: CompanionState,
    entry: CompanionMemoryEntry,
    matrixDelta?: {
      trust?: number;
      loyalty?: number;
      trauma?: number;
      factionAffinityDelta?: Partial<Record<CosmicFactionId, number>>;
    }
  ): CompanionState {
    const nextAffinity = { ...companion.factionAffinity };
    if (matrixDelta?.factionAffinityDelta) {
      for (const key of Object.keys(matrixDelta.factionAffinityDelta) as CosmicFactionId[]) {
        nextAffinity[key] = clamp(
          (nextAffinity[key] ?? 0) + (matrixDelta.factionAffinityDelta[key] ?? 0),
          -100,
          100
        );
      }
    }
    return {
      ...companion,
      trust: clamp(companion.trust + (matrixDelta?.trust ?? 0), 0, 100),
      loyalty: clamp(companion.loyalty + (matrixDelta?.loyalty ?? 0), 0, 100),
      trauma: clamp(companion.trauma + (matrixDelta?.trauma ?? 0), 0, 100),
      factionAffinity: nextAffinity,
      memoryLog: appendMemoryLogEntry(companion.memoryLog, entry),
    };
  },

  getContextualDialogueMemories(
    companion: CompanionState,
    contextTags: readonly string[],
    limit = 5
  ): CompanionMemoryEntry[] {
    return selectTopMemories(companion.memoryLog, contextTags, limit);
  },

  /**
   * Executes Tara Recovery Path ("Resonansi Kenangan") step safely.
   * Requires progressive emotional grounding & boosts Tara Trust -> >= 65 cancels Ritual Tara cleanly!
   */
  advanceTaraRecoveryStep(params: {
    tara: CompanionState;
    stepId: 'SHARED_MEMORIES' | 'PURIFY_ECHO' | 'PROMISE_ANCHOR';
    currentDay: number;
  }): { tara: CompanionState; applied: boolean } {
    const { tara, stepId, currentDay } = params;
    if (tara.recoveryStepsCompleted.includes(stepId)) {
      return { tara, applied: false };
    }
    const trustGain = stepId === 'SHARED_MEMORIES' ? 10 : stepId === 'PURIFY_ECHO' ? 12 : 15;
    const traumaRelief = stepId === 'PURIFY_ECHO' ? -12 : -6;
    const textMap = {
      SHARED_MEMORIES: 'Resonansi Kenangan: Tara mengingat kehangatan persahabatan fana di Bumi.',
      PURIFY_ECHO: 'Gema Batin Dimurnikan: Beban trauma katalis mulai surut perlahan.',
      PROMISE_ANCHOR: 'Janji Jangkar Terucap: Tara memercayai jalan keselamatan bersama protagonis.',
    };
    const updated = this.recordCompanionMemory(
      {
        ...tara,
        recoveryPathStarted: true,
        recoveryStepsCompleted: [...tara.recoveryStepsCompleted, stepId],
      },
      {
        id: `tara_rec_${stepId}_${currentDay}`,
        text: textMap[stepId],
        emotionalWeight: 9.0,
        significance: 0.95,
        tags: ['tara', 'recovery', 'memory'],
        createdDay: currentDay,
      },
      {
        trust: trustGain,
        loyalty: 8,
        trauma: traumaRelief,
      }
    );
    return { tara: updated, applied: true };
  },

  stepCompanionsDaily(params: {
    companions: Record<CompanionId, CompanionState>;
    regions: RegionMythosState[];
    daysElapsed?: number;
  }): {
    companions: Record<CompanionId, CompanionState>;
    taraRelocatedTo: string | null;
  } {
    const { companions, regions, daysElapsed = 1 } = params;
    const next = { ...companions };
    let taraRelocatedTo: string | null = null;

    for (const id of ['RAKA', 'NADIA', 'TARA'] as CompanionId[]) {
      const comp = companions[id];
      const decayedMem = decayMemoryLog(comp.memoryLog, daysElapsed);
      let nextRegionId = comp.regionId;
      let nextTrust = comp.trust;
      let nextTrauma = comp.trauma;

      const currentReg = regions.find((r) => r.regionId === comp.regionId);
      // Dynamic Tara relocation if captured and holding region turns grey blighted or unsafe
      if (id === 'TARA' && comp.isCaptured && currentReg && (currentReg.isGreyBlight || currentReg.securityScore < 35)) {
        const altRegion = regions.find(
          (r) => r.regionId !== comp.regionId && !r.isGreyBlight && r.sovereignFaction !== null
        );
        if (altRegion) {
          nextRegionId = altRegion.regionId;
          taraRelocatedTo = altRegion.regionId;
          nextTrauma = clamp(nextTrauma + 4, 0, 100);
        }
      }

      if (currentReg?.isGreyBlight && !comp.isCaptured) {
        nextTrauma = clamp(nextTrauma + 1.5, 0, 100);
      } else if (comp.recoveryPathStarted) {
        nextTrauma = clamp(nextTrauma - 0.8, 0, 100);
      }

      next[id] = {
        ...comp,
        regionId: nextRegionId,
        trust: nextTrust,
        trauma: nextTrauma,
        memoryLog: decayedMem,
      };
    }

    return { companions: next, taraRelocatedTo };
  },
};
