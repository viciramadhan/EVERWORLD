import {
  ChronicleCategory,
  ChronicleEntry,
  TechNode,
  VILLAGE_POLICY_META,
  VillagePolicy,
  WorldEvolutionEra,
} from '../model/blueprintModels';
import { Building, BuildingType, EverworldUiState, ResourceItem } from '../model/worldModels';

function makeUniqueChronicleId(chronicle: readonly ChronicleEntry[], baseId: string): string {
  const existing = new Set(chronicle.map((c) => c.id));
  if (!existing.has(baseId)) return baseId;
  let suffix = 2;
  while (existing.has(`${baseId}_${suffix}`)) {
    suffix += 1;
  }
  return `${baseId}_${suffix}`;
}

export const TechAndPoliticsEngine = {
  computeEvolutionEra(
    buildings: Building[],
    population: number,
    prosperity: number,
    year: number,
    unlockedTechCount: number
  ): WorldEvolutionEra {
    const hasCityMonument = buildings.some(
      (b) => b.type === BuildingType.AETHER_SPIRE || b.type === BuildingType.GUARDHOUSE
    );
    if (
      (buildings.length >= 18 && population >= 19 && prosperity >= 68 && hasCityMonument) ||
      (year >= 50 && prosperity >= 58) ||
      unlockedTechCount >= 5
    ) {
      return WorldEvolutionEra.THRIVING_CITY;
    }
    if (
      (buildings.length >= 14 && population >= 17 && prosperity >= 50) ||
      year >= 10 ||
      unlockedTechCount >= 2
    ) {
      return WorldEvolutionEra.GROWING_TOWN;
    }
    return WorldEvolutionEra.SMALL_VILLAGE;
  },

  researchTechnology(state: EverworldUiState, tech: TechNode): EverworldUiState {
    if (state.unlockedTechIds.includes(tech.id)) return state;

    const inv = { ...state.player.inventory };
    const playerOre = inv[ResourceItem.ORE] ?? 0;
    const playerCrystals = inv[ResourceItem.MANA_CRYSTAL] ?? 0;
    const effectiveCoinCost =
      state.society.activePolicy === VillagePolicy.ARCANE_PATRONAGE
        ? Math.max(1, Math.floor(tech.coinCost * 0.85))
        : tech.coinCost;

    if (
      state.player.coins < effectiveCoinCost ||
      playerOre < tech.oreCost ||
      playerCrystals < tech.crystalCost
    ) {
      return {
        ...state,
        statusToast: `Butuh ${effectiveCoinCost} Koin, ${tech.oreCost} Bijih, ${tech.crystalCost} Kristal Aether.`,
      };
    }

    inv[ResourceItem.ORE] = playerOre - tech.oreCost;
    inv[ResourceItem.MANA_CRYSTAL] = playerCrystals - tech.crystalCost;

    const nextUnlocked = [...state.unlockedTechIds, tech.id];
    const prosperityBoost =
      tech.id === 'tech_crystal_lanterns' || tech.id === 'tech_aether_spire' ? 8 : 4;
    const harmonyBoost =
      (tech.id === 'tech_aether_spire' ? 12 : 3) +
      (state.society.activePolicy === VillagePolicy.ARCANE_PATRONAGE ? 2 : 0);

    const nextEcon = {
      ...state.economy,
      prosperity: Math.min(100, state.economy.prosperity + prosperityBoost),
    };
    const nextSociety = {
      ...state.society,
      regionalHarmony: Math.min(100, state.society.regionalHarmony + harmonyBoost),
    };

    const entry: ChronicleEntry = {
      id: makeUniqueChronicleId(
        state.chronicle,
        `chr_tech_${tech.id}_${state.time.year}_${state.time.day}`
      ),
      year: state.time.year,
      day: state.time.day,
      category: ChronicleCategory.TECH_MAGIC,
      title: `Penemuan: ${tech.name}`,
      detail: `${state.player.profile.name} meneliti ${tech.name} (${tech.bonusText}).`,
    };

    const nextEra = this.computeEvolutionEra(
      state.buildings,
      state.npcs.length,
      nextEcon.prosperity,
      state.time.year,
      nextUnlocked.length
    );

    const newXp = state.player.xp + 40;
    return {
      ...state,
      player: {
        ...state.player,
        coins: state.player.coins - effectiveCoinCost,
        xp: newXp,
        level: 1 + Math.floor(newXp / 100),
        inventory: inv,
      },
      economy: nextEcon,
      society: nextSociety,
      unlockedTechIds: nextUnlocked,
      evolutionEra: nextEra,
      chronicle: [...state.chronicle, entry].slice(-40),
      statusToast: `Teknologi ${tech.name} berhasil diteliti!`,
    };
  },

  enactPolicy(state: EverworldUiState, policy: VillagePolicy): EverworldUiState {
    if (state.society.activePolicy === policy) return state;
    const tax =
      policy === VillagePolicy.TAX_RELIEF
        ? 3
        : policy === VillagePolicy.BUILDER_DECREE
          ? 10
          : policy === VillagePolicy.FOOD_SUBSIDY
            ? 6
            : 8;
    const harmonyGain = policy === VillagePolicy.WATCH_PATROL ? 6 : 2;
    const meta = VILLAGE_POLICY_META[policy];
    const entry: ChronicleEntry = {
      id: makeUniqueChronicleId(
        state.chronicle,
        `chr_pol_${policy}_${state.time.year}_${state.time.day}`
      ),
      year: state.time.year,
      day: state.time.day,
      category: ChronicleCategory.SOCIETY,
      title: `Dekrit Dewan: ${meta.displayName}`,
      detail: `Pemukiman memberlakukan kebijakan ${meta.displayName}: ${meta.effectDesc}`,
    };
    return {
      ...state,
      society: {
        ...state.society,
        activePolicy: policy,
        taxRatePct: tax,
        regionalHarmony: Math.min(100, state.society.regionalHarmony + harmonyGain),
      },
      chronicle: [...state.chronicle, entry].slice(-40),
      statusToast: `Kebijakan ${meta.displayName} resmi berlaku!`,
    };
  },

  appendChronicle(
    chronicle: ChronicleEntry[],
    year: number,
    day: number,
    category: ChronicleCategory,
    title: string,
    detail: string
  ): ChronicleEntry[] {
    if (chronicle.length > 0 && chronicle[chronicle.length - 1].title === title) {
      return chronicle;
    }
    const id = makeUniqueChronicleId(chronicle, `chr_${year}_${day}_${chronicle.length + 1}`);
    return [...chronicle, { id, year, day, category, title, detail }].slice(-40);
  },
};
