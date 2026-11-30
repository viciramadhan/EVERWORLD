package com.example.everworld.engine

import com.example.everworld.model.Building
import com.example.everworld.model.BuildingType
import com.example.everworld.model.WeatherType

/**
 * Simulates weather-driven wear and structural integrity checks on buildings.
 */
object ObjectRepairEngine {

    fun applyWeatherWear(
        buildings: List<Building>,
        weather: WeatherType,
        gameMinutesElapsed: Float,
        policy: com.example.everworld.model.VillagePolicy = com.example.everworld.model.VillagePolicy.BALANCED_CHARTER
    ): List<Building> {
        val patrolFactor = if (policy == com.example.everworld.model.VillagePolicy.WATCH_PATROL) 0.50f else 1.0f
        val wearRate = when (weather) {
            WeatherType.BADAI_PETIR -> 0.032f
            WeatherType.HUJAN -> 0.009f
            WeatherType.KABUT -> 0.003f
            WeatherType.CERAH -> 0.001f
        } * gameMinutesElapsed * patrolFactor

        if (wearRate <= 0f) return buildings

        return buildings.map { b ->
            if (b.type == BuildingType.CAMPFIRE || b.type == BuildingType.FARM) return@map b
            val resistance = if (b.isRepaired || b.builtByArchitect) 0.55f else 1.0f
            val nextCond = (b.condition - wearRate * resistance).coerceIn(15f, 100f)
            val needsRep = b.needsRepair || nextCond < 65f
            b.copy(condition = nextCond, needsRepair = needsRep)
        }
    }

    fun validateAndCompleteRepair(building: Building): Building {
        return building.copy(
            condition = 100f,
            needsRepair = false,
            isRepaired = true,
            furniture = (building.furniture + "Tiang Penyangga Baru").distinct()
        )
    }
}
