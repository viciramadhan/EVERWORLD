import {
  ALL_COSMIC_FACTIONS,
  BiomePhaseState,
  CosmicFactionId,
  FactionStrategyState,
  RegionMythosState,
  SettlementTierId,
} from '../model/livingMythosModels';
import { EcosystemCell } from '../model/lifeModels';
import { Building, BuildingType, NpcEntity, SettlementRegion } from '../model/worldModels';
import {
  ResonanceInputs,
  clamp,
  computeAverageEcology,
  computeDominanceIndex,
  computeSimultaneousResonanceStep,
  evaluateRegionControl,
} from './livingMythosMath';
import { SeededRandom } from './prng';

export function classifySettlementTier(params: {
  npcCount: number;
  defenseStructures: number;
  prosperity: number;
  ecologyHealth: number;
}): SettlementTierId {
  const { npcCount, defenseStructures, prosperity, ecologyHealth } = params;
  if (npcCount < 8 || prosperity < 25 || ecologyHealth < 25) {
    return 'KAMP_PENGUNGSI';
  }
  if (npcCount >= 60 && prosperity >= 72 && defenseStructures >= 2) {
    return 'NEGARA_KOTA_MANDIRI';
  }
  if (npcCount >= 25 && (defenseStructures >= 1 || prosperity >= 58)) {
    return 'KOTA_BENTENG';
  }
  return 'DESA_AGRARIS';
}

export const RegionStateManager = {
  createInitialMythosRegions(params: {
    settlementRegions: SettlementRegion[];
    buildings: Building[];
    npcs: NpcEntity[];
    cells: EcosystemCell[];
  }): RegionMythosState[] {
    const { settlementRegions, buildings, npcs, cells } = params;
    const baseRegions: SettlementRegion[] = [...settlementRegions];

    if (!baseRegions.some((r) => r.id === 'reg_aetherion')) {
      baseRegions.push({
        id: 'reg_aetherion',
        name: 'Benteng Aetherion',
        centerX: -2,
        centerZ: -48,
        specialty: 'Riset Kristal & Menara Aether',
        prosperity: 48,
      });
    }
    if (!baseRegions.some((r) => r.id === 'reg_titik_nol')) {
      baseRegions.push({
        id: 'reg_titik_nol',
        name: 'Lembah Altar Titik Nol',
        centerX: 4,
        centerZ: 56,
        specialty: 'Nexus Resonansi & Penjaga Segel',
        prosperity: 40,
      });
    }

    const avgEcoGlobal =
      cells.length > 0
        ? (cells.reduce((s, c) => s + c.biodiversityIndex * 100, 0) / cells.length)
        : 68;

    return baseRegions.map((reg, index) => {
      const localNpcs = npcs.filter((n) => n.homeRegionId === reg.id);
      const localBuildings = buildings.filter((b) => b.regionId === reg.id);
      const defenseCount = localBuildings.filter((b) => b.type === BuildingType.GUARDHOUSE).length;
      const nearbyCells = cells.filter(
        (c) => Math.hypot(c.centerX - reg.centerX, c.centerZ - reg.centerZ) <= 36
      );
      const ecoHealth =
        nearbyCells.length > 0
          ? clamp(
              (nearbyCells.reduce(
                (s, c) => s + (c.biodiversityIndex * 0.5 + c.soilFertility * 0.3 + c.waterQuality * 0.2) * 100,
                0
              ) /
                nearbyCells.length),
              15,
              98
            )
          : clamp(avgEcoGlobal, 20, 95);

      const initialResonance: Record<CosmicFactionId, number> =
        index === 0
          ? { GODS: 44, UNDERWORLD: 24, CELESTIAL: 26 }
          : index === 1
            ? { GODS: 28, UNDERWORLD: 25, CELESTIAL: 41 }
            : index === 2
              ? { GODS: 24, UNDERWORLD: 43, CELESTIAL: 22 }
              : index === 3
                ? { GODS: 22, UNDERWORLD: 28, CELESTIAL: 46 }
                : { GODS: 36, UNDERWORLD: 35, CELESTIAL: 36 };

      const control = evaluateRegionControl(initialResonance, false);
      const npcCount = Math.max(localNpcs.length, index >= 3 ? 8 : localNpcs.length);

      return {
        regionId: reg.id,
        name: reg.name,
        centerX: reg.centerX,
        centerZ: reg.centerZ,
        radius: 38,
        resonance: initialResonance,
        dominanceIndex: control.dominanceIndex,
        sovereignFaction: control.sovereignFaction,
        biomePhase: control.sovereignFaction ? 'PHASE_1_BORDER_SIGNALS' : 'NATURAL',
        greyBlightLevel: 0,
        isGreyBlight: false,
        altarIntegrity: 100,
        tradeBlockade: false,
        decayBase: 1.9,
        prayerActivity: 58,
        shrinePresence: 56,
        ecologySynergy: Math.round(ecoHealth),
        ecologyHealth: Math.round(ecoHealth),
        securityScore: 72,
        phase2ProgressDays: 0,
        recoveryDaysRemaining: 0,
        settlementTier: classifySettlementTier({
          npcCount,
          defenseStructures: defenseCount,
          prosperity: reg.prosperity,
          ecologyHealth: ecoHealth,
        }),
        macroPopulation: {
          npcCount,
          herbivoreCount: 14 + (index % 3) * 4,
          predatorCount: 3 + (index % 2),
          livestockCount: 8 + (index === 0 ? 4 : 0),
          carryCapacity: 60,
          foodReserve: 65,
          diseasePrevalence: 0,
          starvationPressure: 0,
        },
        lodMode: index === 0 ? 'ACTIVE' : 'MACRO',
        activeEntityIds: localNpcs.map((n) => n.id),
        macroEntityStubs: [],
      };
    });
  },

  createInitialFactionStrategy(): Record<CosmicFactionId, FactionStrategyState> {
    return {
      GODS: { targetRegionId: 'reg_everdale', posture: 'CONSOLIDATE', cooldownDays: 0 },
      UNDERWORLD: { targetRegionId: 'reg_ironcrest', posture: 'EXPAND', cooldownDays: 0 },
      CELESTIAL: { targetRegionId: 'reg_oakhaven', posture: 'EXPAND', cooldownDays: 0 },
    };
  },

  stepFactionStrategyAI(params: {
    regions: RegionMythosState[];
    strategy: Record<CosmicFactionId, FactionStrategyState>;
  }): Record<CosmicFactionId, FactionStrategyState> {
    const { regions, strategy } = params;
    if (regions.length === 0) return strategy;

    const next = { ...strategy };
    for (const faction of ALL_COSMIC_FACTIONS) {
      const current = strategy[faction];
      if (current.cooldownDays > 0) {
        next[faction] = { ...current, cooldownDays: current.cooldownDays - 1 };
        continue;
      }

      // Evaluate strategic value: prioritize high-resonance non-blighted frontier regions near sovereignty
      let bestRegion = regions[0];
      let bestScore = -999;

      for (const reg of regions) {
        if (reg.isGreyBlight) continue;
        const rVal = reg.resonance[faction];
        const di = reg.dominanceIndex[faction];
        let score = rVal + di * 0.5;
        if (reg.sovereignFaction === null && rVal >= 32) {
          score += 18; // Contest opportunity
        } else if (reg.sovereignFaction === faction && di < 22) {
          score += 14; // Consolidate vulnerable hold
        }
        if (reg.tradeBlockade || reg.altarIntegrity < 30) {
          score -= 12;
        }
        if (score > bestScore) {
          bestScore = score;
          bestRegion = reg;
        }
      }

      const posture: FactionStrategyState['posture'] =
        bestRegion.sovereignFaction === faction
          ? 'CONSOLIDATE'
          : bestRegion.sovereignFaction === null
            ? 'EXPAND'
            : 'CONTEST';

      next[faction] = {
        targetRegionId: bestRegion.regionId,
        posture,
        cooldownDays: bestRegion.regionId === current.targetRegionId ? 1 : 2,
      };
    }
    return next;
  },

  /**
   * Advances daily Cosmic Resonance, Dominance Index, Biome Transition Phases (1-3 + Recovery),
   * Grey Blight spread/cleansing, and dynamic Settlement Tier classification.
   */
  stepRegionsDaily(params: {
    regions: RegionMythosState[];
    strategy: Record<CosmicFactionId, FactionStrategyState>;
    buildings: Building[];
    cells: EcosystemCell[];
    rng: SeededRandom;
    globalHarmonicMod?: number;
  }): {
    regions: RegionMythosState[];
    strategy: Record<CosmicFactionId, FactionStrategyState>;
    events: string[];
    avgEcology: number;
  } {
    const {
      regions,
      strategy,
      buildings,
      cells,
      rng,
      globalHarmonicMod = 1.0,
    } = params;
    const events: string[] = [];
    const nextStrategy = this.stepFactionStrategyAI({ regions, strategy });

    const nextRegions = regions.map((reg) => {
      const localCells = cells.filter(
        (c) => Math.hypot(c.centerX - reg.centerX, c.centerZ - reg.centerZ) <= reg.radius
      );
      const localBuildings = buildings.filter((b) => b.regionId === reg.regionId);
      const defenseStructures = localBuildings.filter(
        (b) => b.type === BuildingType.GUARDHOUSE
      ).length;
      const shrineCount = localBuildings.filter(
        (b) => b.type === BuildingType.AETHER_SPIRE || b.type === BuildingType.WELL
      ).length;

      // Sync ecology health softly toward biological cells while preventing shattered/blockaded macro collapse from artificially snapping upward
      let ecologyHealth = reg.ecologyHealth;
      if (localCells.length > 0) {
        const cellEco =
          (localCells.reduce(
            (s, c) =>
              s + (c.biodiversityIndex * 0.5 + c.soilFertility * 0.3 + c.waterQuality * 0.2) * 100,
            0
          ) /
            localCells.length);
        if (reg.tradeBlockade || reg.altarIntegrity < 25) {
          ecologyHealth = clamp(Math.min(ecologyHealth, ecologyHealth * 0.7 + cellEco * 0.3), 0, 100);
        } else {
          ecologyHealth = clamp(ecologyHealth * 0.7 + cellEco * 0.3, 0, 100);
        }
      }

      if (reg.isGreyBlight) {
        ecologyHealth = clamp(ecologyHealth - 1.2, 0, 100);
      } else if (reg.biomePhase === 'RECOVERY') {
        ecologyHealth = clamp(ecologyHealth + 1.4, 0, 100);
      }

      const decayBase =
        reg.tradeBlockade || reg.altarIntegrity <= 25
          ? 3.8
          : clamp(1.8 + reg.macroPopulation.starvationPressure * 0.6, 1.5, 2.5);

      const totalRes = Math.max(
        1,
        reg.resonance.GODS + reg.resonance.UNDERWORLD + reg.resonance.CELESTIAL
      );
      const inputs = {} as Record<CosmicFactionId, ResonanceInputs>;
      for (const faction of ALL_COSMIC_FACTIONS) {
        const share = reg.resonance[faction] / totalRes;
        const isStrategicTarget = nextStrategy[faction].targetRegionId === reg.regionId;
        const isSovereign = reg.sovereignFaction === faction;
        const factionAffinity = clamp(
          0.42 + share * 0.85 + (isStrategicTarget ? 0.24 : 0) + (isSovereign ? 0.14 : 0),
          0.35,
          1.22
        );
        const basePrayer =
          reg.prayerActivity * factionAffinity + (isStrategicTarget ? 10 : 0) + (reg.isGreyBlight ? -28 : 0);
        const baseShrine =
          (reg.shrinePresence + shrineCount * 5) * factionAffinity +
          (isStrategicTarget ? 6 : 0) -
          (100 - reg.altarIntegrity) * 0.35;
        const baseEco = ecologyHealth * globalHarmonicMod + (rng.nextFloat() - 0.5) * 2;

        inputs[faction] = {
          prayer: clamp(basePrayer, 0, 100),
          shrine: clamp(baseShrine, 0, 100),
          ecology: clamp(baseEco, 0, 100),
        };
      }

      // Compute simultaneously from same snapshot
      const nextResonance = computeSimultaneousResonanceStep({
        oldResonance: reg.resonance,
        inputs,
        decayBase,
      });

      // Evaluate Grey Blight trigger or recovery
      let isGreyBlight = reg.isGreyBlight;
      let greyBlightLevel = reg.greyBlightLevel;
      const maxRes = Math.max(
        nextResonance.GODS,
        nextResonance.UNDERWORLD,
        nextResonance.CELESTIAL
      );

      if (!isGreyBlight && (ecologyHealth < 22 || (maxRes < 12 && reg.altarIntegrity < 20))) {
        isGreyBlight = true;
        greyBlightLevel = Math.max(55, greyBlightLevel + 35);
        events.push(`Tanah Abu-Abu (Grey Blight) mulai menyelimuti ${reg.name}!`);
      } else if (isGreyBlight && ecologyHealth >= 42 && reg.altarIntegrity >= 40) {
        isGreyBlight = false;
        greyBlightLevel = 0;
        events.push(`${reg.name} pulih dari Tanah Abu-Abu dan memasuki fase pemulihan bioma.`);
      }

      const control = evaluateRegionControl(nextResonance, isGreyBlight);

      // Biome Phase Transitions & 14-30 day Recovery
      let biomePhase: BiomePhaseState = reg.biomePhase;
      let phase2ProgressDays = reg.phase2ProgressDays;
      let recoveryDaysRemaining = reg.recoveryDaysRemaining;

      if (isGreyBlight) {
        biomePhase = 'GREY_BLIGHT';
        phase2ProgressDays = 0;
        recoveryDaysRemaining = 0;
      } else if (recoveryDaysRemaining > 0) {
        recoveryDaysRemaining = Math.max(0, recoveryDaysRemaining - 1);
        biomePhase = recoveryDaysRemaining > 0 ? 'RECOVERY' : 'NATURAL';
      } else if (
        reg.sovereignFaction !== null &&
        control.sovereignFaction !== reg.sovereignFaction
      ) {
        // Sovereign lost dominance -> enter 18-day ecological recovery phase (within 14-30 day spec)
        biomePhase = 'RECOVERY';
        recoveryDaysRemaining = 18;
        phase2ProgressDays = 0;
        events.push(
          `Dominasi di ${reg.name} memudar; bioma memasuki masa pemulihan 18 hari.`
        );
      } else if (control.sovereignFaction !== null) {
        if (phase2ProgressDays < 2) {
          biomePhase = 'PHASE_1_BORDER_SIGNALS';
          phase2ProgressDays += 1;
        } else if (phase2ProgressDays < 5) {
          biomePhase = 'PHASE_2_TRANSITION';
          phase2ProgressDays += 1;
        } else {
          if (biomePhase !== 'PHASE_3_SOVEREIGN') {
            events.push(
              `${reg.name} bertransformasi menjadi Bioma Berdaulat (Fase 3) di bawah pengaruh ${control.sovereignFaction}.`
            );
          }
          biomePhase = 'PHASE_3_SOVEREIGN';
        }
      } else {
        biomePhase = 'NATURAL';
        phase2ProgressDays = Math.max(0, phase2ProgressDays - 1);
      }

      const dominanceIndex: Record<CosmicFactionId, number> =
        control.dominanceIndex ?? computeDominanceIndex(nextResonance);

      const settlementTier = classifySettlementTier({
        npcCount: reg.macroPopulation.npcCount,
        defenseStructures,
        prosperity: clamp(
          reg.macroPopulation.foodReserve * 0.5 + (100 - reg.macroPopulation.starvationPressure * 80) * 0.5,
          10,
          100
        ),
        ecologyHealth,
      });

      return {
        ...reg,
        resonance: nextResonance,
        dominanceIndex,
        sovereignFaction: control.sovereignFaction,
        biomePhase,
        greyBlightLevel,
        isGreyBlight,
        decayBase,
        ecologyHealth,
        ecologySynergy: ecologyHealth,
        phase2ProgressDays,
        recoveryDaysRemaining,
        settlementTier,
      };
    });

    return {
      regions: nextRegions,
      strategy: nextStrategy,
      events,
      avgEcology: computeAverageEcology(nextRegions),
    };
  },
};
