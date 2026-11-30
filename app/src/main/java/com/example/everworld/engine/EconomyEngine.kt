package com.example.everworld.engine

import com.example.everworld.model.Building
import com.example.everworld.model.NpcEntity
import com.example.everworld.model.Occupation
import com.example.everworld.model.ResourceItem
import com.example.everworld.model.SettlementEconomy
import com.example.everworld.model.SettlementRegion
import kotlin.math.roundToInt

/**
 * Handles regional prosperity, employment rate, wages, supply-demand market pricing,
 * and interregional trade caravan balancing across Everdale, Oakhaven, and Ironcrest.
 */
object EconomyEngine {

    fun updateSettlementEconomy(
        economy: SettlementEconomy,
        npcs: List<NpcEntity>,
        buildings: List<Building>,
        regions: List<SettlementRegion>
    ): Pair<SettlementEconomy, List<SettlementRegion>> {
        val adultWorkers = npcs.filter { it.occupation != Occupation.STUDENT && it.occupation != Occupation.UNEMPLOYED }
        val adultsTotal = npcs.count { it.occupation != Occupation.STUDENT }.coerceAtLeast(1)
        val employmentRate = ((adultWorkers.size.toFloat() / adultsTotal) * 100f).roundToInt().coerceIn(0, 100)

        val newPrices = economy.marketPrices.toMutableMap()
        newPrices[ResourceItem.WHEAT] = when {
            economy.foodSupply < 15 -> 6
            economy.foodSupply > 60 -> 2
            else -> 3
        }
        newPrices[ResourceItem.WOOD] = when {
            economy.woodSupply < 10 -> 7
            economy.woodSupply > 45 -> 3
            else -> 4
        }
        newPrices[ResourceItem.STONE] = when {
            economy.stoneSupply < 10 -> 8
            economy.stoneSupply > 40 -> 4
            else -> 5
        }
        newPrices[ResourceItem.ORE] = when {
            economy.oreSupply < 4 -> 15
            economy.oreSupply > 20 -> 9
            else -> 11
        }

        val avgHappiness = if (npcs.isNotEmpty()) npcs.map { it.happiness }.average().toFloat() else 55f
        val avgCond = if (buildings.isNotEmpty()) buildings.map { it.condition }.average().toFloat() else 80f
        val prosperity = (
            avgHappiness * 0.38f +
                avgCond * 0.14f +
                buildings.size * 2.1f +
                minOf(economy.foodSupply, 60) * 0.32f +
                minOf(economy.treasury, 350) * 0.04f
            ).roundToInt().coerceIn(10, 100)

        val updatedRegions = regions.map { reg ->
            val regBldCount = buildings.count { it.regionId == reg.id }
            val regNpcHappiness = npcs.filter { it.homeRegionId == reg.id }
                .map { it.happiness }
                .average()
                .takeIf { !it.isNaN() }?.toFloat() ?: avgHappiness
            val regPros = (regNpcHappiness * 0.55f + regBldCount * 6f).roundToInt().coerceIn(15, 100)
            reg.copy(prosperity = regPros)
        }

        return economy.copy(
            prosperity = prosperity,
            employmentRate = employmentRate,
            marketPrices = newPrices
        ) to updatedRegions
    }

    fun processCaravanTrade(
        economy: SettlementEconomy,
        caravanName: String,
        regionName: String
    ): SettlementEconomy {
        val bonusFood = if (regionName.contains("Oakhaven")) 4 else 1
        val bonusOre = if (regionName.contains("Ironcrest")) 2 else 0
        val bonusWood = if (regionName.contains("Oakhaven")) 3 else 1
        val profit = 14
        return economy.copy(
            foodSupply = economy.foodSupply + bonusFood,
            woodSupply = economy.woodSupply + bonusWood,
            oreSupply = economy.oreSupply + bonusOre,
            treasury = economy.treasury + profit,
            tradeHistory = (economy.tradeHistory + "Karavan $caravanName tiba dari $regionName (+$profit Koin kas)").takeLast(12)
        )
    }
}
