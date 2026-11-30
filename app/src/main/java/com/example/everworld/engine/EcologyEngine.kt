package com.example.everworld.engine

import com.example.everworld.model.Building
import com.example.everworld.model.MagicIntensity
import com.example.everworld.model.WeatherType
import com.example.everworld.model.WildlifeEntity
import com.example.everworld.model.WildlifeKind
import com.example.everworld.model.WorldConfig
import com.example.everworld.model.WorldType
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin
import kotlin.random.Random

/**
 * Living Ecology engine: spawns and simulates wild fauna (deer, foxes, boars)
 * and mana spirit wisps across valleys, forests, and riverbanks.
 */
object EcologyEngine {

    fun spawnInitialWildlife(config: WorldConfig, buildings: List<Building>): List<WildlifeEntity> {
        val rng = Random(config.worldName.hashCode() + 9012)
        val list = mutableListOf<WildlifeEntity>()
        val targetCount = when (config.worldType) {
            WorldType.FANTASY -> 22
            WorldType.HYBRID -> 20
            else -> 18
        }
        val includeWisps = config.worldType != WorldType.REALISTIC && config.magicRule != MagicIntensity.LOW

        var attempts = 0
        while (list.size < targetCount && attempts < 500) {
            attempts++
            val x = rng.nextFloat() * 140f - 62f
            val z = rng.nextFloat() * 130f - 65f
            val h = TerrainEngine.getHeight(x, z)
            if (h < TerrainEngine.WATER_LEVEL + 0.5f) continue
            if (buildings.any { hypot(x - it.x, z - it.z) < 9f }) continue

            val kind = when {
                includeWisps && list.size % 5 == 0 -> WildlifeKind.SPIRIT_WISP
                h > 2.5f -> WildlifeKind.BOAR
                list.size % 2 == 0 -> WildlifeKind.DEER
                else -> WildlifeKind.FOX
            }
            list.add(
                WildlifeEntity(
                    id = "wild_${list.size + 1}",
                    kind = kind,
                    x = x,
                    z = z,
                    y = h,
                    targetX = x + (rng.nextFloat() - 0.5f) * 14f,
                    targetZ = z + (rng.nextFloat() - 0.5f) * 14f,
                    facingDeg = rng.nextFloat() * 360f
                )
            )
        }
        return list
    }

    fun stepWildlife(
        wildlife: List<WildlifeEntity>,
        buildings: List<Building>,
        playerX: Float,
        playerZ: Float,
        playerSprinting: Boolean,
        playerCrouching: Boolean = false,
        weather: WeatherType,
        dtSeconds: Float,
        rng: Random
    ): List<WildlifeEntity> {
        val speedScale = if (weather == WeatherType.BADAI_PETIR) 0.65f else 1.0f
        val alertDist = when {
            playerCrouching -> 2.4f
            playerSprinting -> 9.5f
            else -> 5.5f
        }

        return wildlife.map { w ->
            val distToPlayer = hypot(w.x - playerX, w.z - playerZ)
            var tx = w.targetX
            var tz = w.targetZ
            var speedMult = speedScale

            // Flee gently if player approaches closely or sprints nearby (reduced when crouching)
            if (distToPlayer < alertDist && w.kind != WildlifeKind.SPIRIT_WISP) {
                val awayAng = atan2(w.z - playerZ, w.x - playerX)
                tx = (w.x + cos(awayAng) * 14f).coerceIn(-82f, 82f)
                tz = (w.z + sin(awayAng) * 14f).coerceIn(-82f, 82f)
                speedMult = 1.55f
            } else if (hypot(tx - w.x, tz - w.z) < 1.5f || rng.nextFloat() < 0.025f) {
                val ang = rng.nextFloat() * Math.PI.toFloat() * 2f
                val radius = 8f + rng.nextFloat() * 14f
                val candX = (w.x + cos(ang) * radius).coerceIn(-80f, 80f)
                val candZ = (w.z + sin(ang) * radius).coerceIn(-80f, 80f)
                if (TerrainEngine.getHeight(candX, candZ) > TerrainEngine.WATER_LEVEL + 0.35f) {
                    tx = candX
                    tz = candZ
                }
            }

            val dx = tx - w.x
            val dz = tz - w.z
            val d = hypot(dx, dz)
            if (d < 0.4f) return@map w.copy(targetX = tx, targetZ = tz)

            val step = (w.kind.speed * speedMult * dtSeconds).coerceAtMost(d)
            val nx = w.x + (dx / d) * step
            val nz = w.z + (dz / d) * step
            val nh = TerrainEngine.getHeight(nx, nz)
            val blocked = nh < TerrainEngine.WATER_LEVEL + 0.15f || buildings.any {
                TerrainEngine.isPointInsideBuilding(nx, nz, it, padding = 0.45f)
            }

            if (blocked) {
                w.copy(targetX = w.x - dx * 0.5f, targetZ = w.z - dz * 0.5f)
            } else {
                val facing = Math.toDegrees(atan2(dx.toDouble(), dz.toDouble())).toFloat()
                w.copy(
                    x = nx,
                    z = nz,
                    y = nh,
                    targetX = tx,
                    targetZ = tz,
                    facingDeg = facing
                )
            }
        }
    }
}
