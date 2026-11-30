package com.example.everworld.engine

import com.example.everworld.model.Building
import com.example.everworld.model.EnvironmentPreset
import com.example.everworld.model.ResourceNode
import com.example.everworld.model.WorldConfig
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

enum class TerrainBiome(val displayName: String) {
    WATER("Sungai & Danau"),
    BEACH("Pantai Pasir"),
    VALLEY("Lembah Everdale"),
    FOREST("Hutan Rimba"),
    HIGHLAND("Perbukitan"),
    MOUNTAIN("Pegunungan Batu")
}

object TerrainEngine {
    const val CHUNK_SIZE = 128f
    const val WATER_LEVEL = -2.25f
    const val VILLAGE_CENTER_X = 18f
    const val VILLAGE_CENTER_Z = 0f

    const val WATERFALL_X = -26f
    const val WATERFALL_Z = -34f
    const val ARCH_X = -15f
    const val ARCH_Z = -33f

    @Volatile
    var activePreset: EnvironmentPreset = EnvironmentPreset.TEMPERATE_VALLEY
        private set

    fun configure(config: WorldConfig) {
        activePreset = config.environmentPreset
    }

    fun getChunkCoords(x: Float, z: Float): Pair<Int, Int> {
        val cx = floor(x / CHUNK_SIZE).toInt()
        val cz = floor(z / CHUNK_SIZE).toInt()
        return cx to cz
    }

    /**
     * Deterministic heightmap matching Everdale valley plateau at (18, 0, ~0.66),
     * river channel west/south-west, dramatic northern waterfall cliffs, rolling hills,
     * and eastern mineral ridges.
     */
    fun getHeight(x: Float, z: Float): Float {
        val mountainAmp = if (activePreset == EnvironmentPreset.ALPINE_FRONTIER) 1.38f else 1.0f
        val riverSpread = if (activePreset == EnvironmentPreset.RIVER_ARCHIPELAGO) 64f else 48f

        // Multi-frequency trigonometric + value noise terrain with ridged mountain folds
        val broad = sin(x * 0.032f) * cos(z * 0.028f) * 3.1f +
            sin((x + z) * 0.017f) * 2.2f
        val ridge = (1f - abs(sin(x * 0.041f - z * 0.034f))) * 1.15f
        val detail = sin(x * 0.11f + 0.7f) * cos(z * 0.09f - 0.4f) * 0.55f +
            cos(x * 0.23f - z * 0.19f) * 0.18f

        // Eastern mountain rise for quarry & caves
        val eastRise = if (x > 34f) ((x - 34f) * 0.14f * mountainAmp).coerceAtMost(9.5f) else 0f

        // Northern alpine cliff ridge behind the river valley (feeds the waterfall)
        val northCliff = if (z < -36f) ((-36f - z) * 0.28f * mountainAmp).coerceAtMost(12.5f) else 0f

        // River winding across x ≈ -26 .. -14
        val riverCenterX = -20f + sin(z * 0.055f) * 6.5f
        val riverDist = abs(x - riverCenterX)
        val riverCarve = exp(-(riverDist * riverDist) / riverSpread) * 4.6f

        // Southern lake basin around (10, 44)
        val lakeDist = hypot(x - 10f, z - 44f)
        val lakeCarve = exp(-(lakeDist * lakeDist) / 140f) * 4.4f

        var h = broad + ridge * 0.45f + detail + eastRise + northCliff - riverCarve - lakeCarve

        // Flatten Desa Everdale plateau smoothly around (18, 0) to ~0.66m
        val distToVillage = hypot(x - VILLAGE_CENTER_X, z - VILLAGE_CENTER_Z)
        if (distToVillage < 28f) {
            val blend = (1f - (distToVillage / 28f)).coerceIn(0f, 1f)
            val smoothBlend = blend * blend * (3f - 2f * blend)
            h = h * (1f - smoothBlend) + 0.66f * smoothBlend
        }

        // Flatten Pelabuhan Oakhaven west-bank terrace around (-41, 11) so port structures, roads,
        // and the west bridge approach sit above water while preserving the river channel at x ≈ -20.
        val distToOakhaven = hypot(x + 41f, z - 11f)
        if (distToOakhaven < 22.5f) {
            val rawBlend = ((22.5f - distToOakhaven) / 11.5f).coerceIn(0f, 1f)
            val smoothBlend = rawBlend * rawBlend * (3f - 2f * rawBlend)
            h = h * (1f - smoothBlend) + 0.55f * smoothBlend
        }

        // Flatten spawn bridge/clearing around (0, 0)
        val distToSpawn = hypot(x, z)
        if (distToSpawn < 8f) {
            val blend = (1f - (distToSpawn / 8f)).coerceIn(0f, 1f)
            h = h * (1f - blend * 0.7f) + 0.85f * (blend * 0.7f)
        }

        return h
    }

    /**
     * Returns walkable surface height taking bridge decks into account so hero and NPCs
     * cross rivers cleanly on bridges instead of dropping into the riverbed.
     */
    fun getSurfaceHeight(x: Float, z: Float, roads: List<com.example.everworld.model.RoadSegment>): Float {
        val terrainH = getHeight(x, z)
        val onBridge = roads.any { rd ->
            rd.isBridge && distToSegment(x, z, rd.x1, rd.z1, rd.x2, rd.z2) <= rd.width * 0.65f
        }
        return if (onBridge) max(terrainH, WATER_LEVEL + 0.83f) else terrainH
    }

    fun getRoadProximity(x: Float, z: Float, roads: List<com.example.everworld.model.RoadSegment>): Float {
        var best = Float.MAX_VALUE
        for (rd in roads) {
            if (rd.isBridge) continue
            val d = distToSegment(x, z, rd.x1, rd.z1, rd.x2, rd.z2) / rd.width.coerceAtLeast(1f)
            if (d < best) best = d
        }
        return best
    }

    private fun distToSegment(px: Float, pz: Float, x1: Float, z1: Float, x2: Float, z2: Float): Float {
        val vx = x2 - x1
        val vz = z2 - z1
        val lenSq = vx * vx + vz * vz
        if (lenSq < 0.001f) return hypot(px - x1, pz - z1)
        val t = (((px - x1) * vx + (pz - z1) * vz) / lenSq).coerceIn(0f, 1f)
        return hypot(px - (x1 + t * vx), pz - (z1 + t * vz))
    }

    fun getBiome(x: Float, z: Float): TerrainBiome {
        val h = getHeight(x, z)
        return when {
            h < WATER_LEVEL -> TerrainBiome.WATER
            h < WATER_LEVEL + 0.85f -> TerrainBiome.BEACH
            h > 4.4f -> TerrainBiome.MOUNTAIN
            h > 2.3f -> TerrainBiome.HIGHLAND
            hypot(x - VILLAGE_CENTER_X, z - VILLAGE_CENTER_Z) < 25f -> TerrainBiome.VALLEY
            sin(x * 0.08f + z * 0.06f) > 0.1f -> TerrainBiome.FOREST
            else -> TerrainBiome.VALLEY
        }
    }

    fun getSlope(x: Float, z: Float): Float {
        val step = 1.5f
        val hL = getHeight(x - step, z)
        val hR = getHeight(x + step, z)
        val hD = getHeight(x, z - step)
        val hU = getHeight(x, z + step)
        val dx = (hR - hL) / (2f * step)
        val dz = (hU - hD) / (2f * step)
        return hypot(dx, dz)
    }

    fun isWater(x: Float, z: Float): Boolean = getHeight(x, z) < WATER_LEVEL

    /**
     * Validates a candidate building site: checks center + 4 footprint corners for
     * water distance, slope, and collision against existing buildings & trees/rocks.
     */
    fun isValidBuildSite(
        x: Float,
        z: Float,
        width: Float,
        depth: Float,
        existingBuildings: List<Building>,
        resourceNodes: List<ResourceNode>,
        ignoreBuildingId: String? = null
    ): Boolean {
        val halfW = width * 0.5f + 1.2f
        val halfD = depth * 0.5f + 1.2f
        val samplePoints = listOf(
            x to z,
            (x - halfW) to (z - halfD),
            (x + halfW) to (z - halfD),
            (x - halfW) to (z + halfD),
            (x + halfW) to (z + halfD)
        )

        var minH = Float.MAX_VALUE
        var maxH = -Float.MAX_VALUE
        for ((px, pz) in samplePoints) {
            val h = getHeight(px, pz)
            // Reject too close to water
            if (h < WATER_LEVEL + 0.55f) return false
            if (getSlope(px, pz) > 0.52f) return false
            minH = min(minH, h)
            maxH = max(maxH, h)
        }
        // Reject steep height difference across footprint
        if (maxH - minH > 1.7f) return false

        // Reject overlap with existing buildings
        for (b in existingBuildings) {
            if (b.id == ignoreBuildingId) continue
            val minSepX = (width + b.width) * 0.5f + 2.2f
            val minSepZ = (depth + b.depth) * 0.5f + 2.2f
            if (abs(x - b.x) < minSepX && abs(z - b.z) < minSepZ) {
                return false
            }
        }

        // Reject overlap with major trees/rocks/caves
        for (node in resourceNodes) {
            if (node.remaining <= 0) continue
            val radius = max(width, depth) * 0.5f + 1.4f
            if (hypot(x - node.x, z - node.z) < radius) {
                return false
            }
        }

        return true
    }

    fun isPointInsideBuilding(px: Float, pz: Float, building: Building, padding: Float = 0f): Boolean {
        val dx = px - building.x
        val dz = pz - building.z
        val rotDeg = building.rotationDeg
        val (lx, lz) = if (abs(rotDeg % 360f) < 0.01f) {
            dx to dz
        } else {
            val rad = Math.toRadians(-rotDeg.toDouble())
            val c = cos(rad).toFloat()
            val s = sin(rad).toFloat()
            (dx * c - dz * s) to (dx * s + dz * c)
        }
        return abs(lx) < building.type.width * 0.5f + padding &&
            abs(lz) < building.type.depth * 0.5f + padding
    }

    /**
     * Finds a navigable step around building footprints or water obstacles.
     */
    fun steerAroundObstacles(
        fromX: Float,
        fromZ: Float,
        targetX: Float,
        targetZ: Float,
        buildings: List<Building>,
        allowWater: Boolean = false
    ): Pair<Float, Float> {
        val dx = targetX - fromX
        val dz = targetZ - fromZ
        val dist = hypot(dx, dz)
        if (dist < 0.05f) return 0f to 0f

        val baseAngle = kotlin.math.atan2(dz, dx)
        val probeAngles = floatArrayOf(0f, 0.45f, -0.45f, 0.9f, -0.9f, 1.4f, -1.4f, 2.1f, -2.1f)
        val probeDist = min(1.8f, dist)

        for (offset in probeAngles) {
            val ang = baseAngle + offset
            val nx = fromX + cos(ang) * probeDist
            val nz = fromZ + sin(ang) * probeDist
            if (!allowWater && getHeight(nx, nz) < WATER_LEVEL + 0.15f) continue
            val blocked = buildings.any { b -> isPointInsideBuilding(nx, nz, b, padding = 0.55f) }
            if (!blocked) {
                return cos(ang) to sin(ang)
            }
        }
        return cos(baseAngle) to sin(baseAngle)
    }
}
