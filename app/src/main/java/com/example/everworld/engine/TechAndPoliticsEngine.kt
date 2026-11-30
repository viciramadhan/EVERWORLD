package com.example.everworld.engine

import com.example.everworld.model.Building
import com.example.everworld.model.BuildingType
import com.example.everworld.model.ChronicleCategory
import com.example.everworld.model.ChronicleEntry
import com.example.everworld.model.EverworldUiState
import com.example.everworld.model.GameTechTree
import com.example.everworld.model.ResourceItem
import com.example.everworld.model.TechNode
import com.example.everworld.model.VillagePolicy
import com.example.everworld.model.WorldEvolutionEra

/**
 * Manages Technology & Magic research, Village Politics & Charter Policies,
 * World Evolution milestones (Year 1 Village -> Year 10 Town -> Year 50 City),
 * and the persistent World Chronicle.
 */
object TechAndPoliticsEngine {

    fun computeEvolutionEra(
        buildings: List<Building>,
        population: Int,
        prosperity: Int,
        year: Int,
        unlockedTechCount: Int
    ): WorldEvolutionEra {
        val hasCityMonument = buildings.any { it.type == BuildingType.AETHER_SPIRE || it.type == BuildingType.GUARDHOUSE }
        return when {
            (buildings.size >= 18 && population >= 19 && prosperity >= 68 && hasCityMonument) ||
                (year >= 50 && prosperity >= 58) ||
                unlockedTechCount >= 5 -> WorldEvolutionEra.THRIVING_CITY

            (buildings.size >= 14 && population >= 17 && prosperity >= 50) ||
                year >= 10 ||
                unlockedTechCount >= 2 -> WorldEvolutionEra.GROWING_TOWN

            else -> WorldEvolutionEra.SMALL_VILLAGE
        }
    }

    fun researchTechnology(state: EverworldUiState, tech: TechNode): EverworldUiState {
        if (tech.id in state.unlockedTechIds) return state

        val inv = state.player.inventory.toMutableMap()
        val playerOre = inv[ResourceItem.ORE] ?: 0
        val playerCrystals = inv[ResourceItem.MANA_CRYSTAL] ?: 0
        val effectiveCoinCost = if (state.society.activePolicy == VillagePolicy.ARCANE_PATRONAGE) {
            (tech.coinCost * 0.85f).toInt().coerceAtLeast(1)
        } else {
            tech.coinCost
        }

        if (state.player.coins < effectiveCoinCost || playerOre < tech.oreCost || playerCrystals < tech.crystalCost) {
            return state.copy(
                statusToast = "Butuh $effectiveCoinCost Koin, ${tech.oreCost} Bijih, ${tech.crystalCost} Kristal Aether."
            )
        }

        inv[ResourceItem.ORE] = playerOre - tech.oreCost
        inv[ResourceItem.MANA_CRYSTAL] = playerCrystals - tech.crystalCost

        val nextUnlocked = state.unlockedTechIds + tech.id
        val prosperityBoost = if (tech.id == "tech_crystal_lanterns" || tech.id == "tech_aether_spire") 8 else 4
        val harmonyBoost = (if (tech.id == "tech_aether_spire") 12 else 3) +
            if (state.society.activePolicy == VillagePolicy.ARCANE_PATRONAGE) 2 else 0
        val nextEcon = state.economy.copy(prosperity = (state.economy.prosperity + prosperityBoost).coerceAtMost(100))
        val nextSociety = state.society.copy(regionalHarmony = (state.society.regionalHarmony + harmonyBoost).coerceAtMost(100))

        val entry = ChronicleEntry(
            id = "chr_tech_${tech.id}_${state.time.year}_${state.time.day}",
            year = state.time.year,
            day = state.time.day,
            category = ChronicleCategory.TECH_MAGIC,
            title = "Penemuan: ${tech.name}",
            detail = "${state.player.profile.name} meneliti ${tech.name} (${tech.bonusText})."
        )

        val nextEra = computeEvolutionEra(
            buildings = state.buildings,
            population = state.npcs.size,
            prosperity = nextEcon.prosperity,
            year = state.time.year,
            unlockedTechCount = nextUnlocked.size
        )

        return state.copy(
            player = state.player.copy(
                coins = state.player.coins - effectiveCoinCost,
                xp = state.player.xp + 40,
                level = 1 + (state.player.xp + 40) / 100,
                inventory = inv
            ),
            economy = nextEcon,
            society = nextSociety,
            unlockedTechIds = nextUnlocked,
            evolutionEra = nextEra,
            chronicle = (state.chronicle + entry).takeLast(40),
            statusToast = "Teknologi ${tech.name} berhasil diteliti!"
        )
    }

    fun enactPolicy(state: EverworldUiState, policy: VillagePolicy): EverworldUiState {
        if (state.society.activePolicy == policy) return state
        val tax = when (policy) {
            VillagePolicy.TAX_RELIEF -> 3
            VillagePolicy.BUILDER_DECREE -> 10
            VillagePolicy.FOOD_SUBSIDY -> 6
            else -> 8
        }
        val harmonyGain = if (policy == VillagePolicy.WATCH_PATROL) 6 else 2
        val entry = ChronicleEntry(
            id = "chr_pol_${policy.name}_${state.time.year}_${state.time.day}",
            year = state.time.year,
            day = state.time.day,
            category = ChronicleCategory.SOCIETY,
            title = "Dekrit Dewan: ${policy.displayName}",
            detail = "Pemukiman memberlakukan kebijakan ${policy.displayName}: ${policy.effectDesc}"
        )
        return state.copy(
            society = state.society.copy(
                activePolicy = policy,
                taxRatePct = tax,
                regionalHarmony = (state.society.regionalHarmony + harmonyGain).coerceAtMost(100)
            ),
            chronicle = (state.chronicle + entry).takeLast(40),
            statusToast = "Kebijakan ${policy.displayName} resmi berlaku!"
        )
    }

    fun appendChronicle(
        chronicle: List<ChronicleEntry>,
        year: Int,
        day: Int,
        category: ChronicleCategory,
        title: String,
        detail: String
    ): List<ChronicleEntry> {
        val id = "chr_${year}_${day}_${chronicle.size + 1}"
        if (chronicle.lastOrNull()?.title == title) return chronicle
        return (chronicle + ChronicleEntry(id, year, day, category, title, detail)).takeLast(40)
    }
}
