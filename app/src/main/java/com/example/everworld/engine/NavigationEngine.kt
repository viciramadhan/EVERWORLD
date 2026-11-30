package com.example.everworld.engine

import com.example.everworld.model.Building
import com.example.everworld.model.RoadSegment
import java.util.PriorityQueue
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.roundToInt

/**
 * Grid-based A* navigation engine supporting bridges over water,
 * obstacle avoidance around buildings, and road-cost preference.
 */
object NavigationEngine {

    private const val CELL_SIZE = 3.0f
    private const val MAX_EXPANSIONS = 2600

    private data class GridKey(val gx: Int, val gz: Int)

    private data class PathNode(
        val key: GridKey,
        val g: Float,
        val f: Float
    ) : Comparable<PathNode> {
        override fun compareTo(other: PathNode): Int = f.compareTo(other.f)
    }

    fun findPath(
        startX: Float,
        startZ: Float,
        goalX: Float,
        goalZ: Float,
        buildings: List<Building>,
        roads: List<RoadSegment>
    ): List<Pair<Float, Float>> {
        val distDirect = hypot(goalX - startX, goalZ - startZ)
        if (distDirect < 8f && !isSegmentBlocked(startX, startZ, goalX, goalZ, buildings, roads)) {
            return listOf(goalX to goalZ)
        }

        val startKey = toGrid(startX, startZ)
        val goalKey = toGrid(goalX, goalZ)
        if (startKey == goalKey) return listOf(goalX to goalZ)

        val open = PriorityQueue<PathNode>()
        val gScore = HashMap<GridKey, Float>()
        val cameFrom = HashMap<GridKey, GridKey>()
        val closed = HashSet<GridKey>()

        gScore[startKey] = 0f
        open.add(PathNode(startKey, 0f, heuristic(startKey, goalKey)))

        var expansions = 0
        var reached: GridKey? = null
        var closestToGoal = startKey
        var closestH = heuristic(startKey, goalKey)

        val dirs = arrayOf(
            1 to 0, -1 to 0, 0 to 1, 0 to -1,
            1 to 1, 1 to -1, -1 to 1, -1 to -1
        )

        while (open.isNotEmpty() && expansions < MAX_EXPANSIONS) {
            val current = open.poll() ?: break
            if (current.key in closed) continue
            if (current.key == goalKey) {
                reached = current.key
                break
            }
            closed.add(current.key)
            expansions++

            val curH = heuristic(current.key, goalKey)
            if (curH < closestH) {
                closestH = curH
                closestToGoal = current.key
            }

            for ((dx, dz) in dirs) {
                val nk = GridKey(current.key.gx + dx, current.key.gz + dz)
                if (nk in closed) continue
                val wx = nk.gx * CELL_SIZE
                val wz = nk.gz * CELL_SIZE

                if (abs(wx) > 95f || abs(wz) > 95f) continue
                if (nk != goalKey && isCellBlocked(wx, wz, buildings, roads)) continue

                val stepCost = if (dx != 0 && dz != 0) 1.414f else 1.0f
                val roadDiscount = if (isNearRoad(wx, wz, roads)) 0.68f else 1.0f
                val tentativeG = (gScore[current.key] ?: Float.MAX_VALUE) + stepCost * roadDiscount

                if (tentativeG < (gScore[nk] ?: Float.MAX_VALUE)) {
                    cameFrom[nk] = current.key
                    gScore[nk] = tentativeG
                    open.add(PathNode(nk, tentativeG, tentativeG + heuristic(nk, goalKey)))
                }
            }
        }

        val endKey = reached ?: closestToGoal
        val rawPath = mutableListOf<Pair<Float, Float>>()
        var cur: GridKey? = endKey
        while (cur != null && cur != startKey) {
            rawPath.add(cur.gx * CELL_SIZE to cur.gz * CELL_SIZE)
            cur = cameFrom[cur]
        }
        rawPath.reverse()
        if (rawPath.isEmpty() || reached != null) {
            rawPath.add(goalX to goalZ)
        }
        return smoothPath(startX, startZ, rawPath, buildings, roads)
    }

    private fun smoothPath(
        startX: Float,
        startZ: Float,
        raw: List<Pair<Float, Float>>,
        buildings: List<Building>,
        roads: List<RoadSegment>
    ): List<Pair<Float, Float>> {
        if (raw.size <= 2) return raw
        val smoothed = mutableListOf<Pair<Float, Float>>()
        var anchorX = startX
        var anchorZ = startZ
        var idx = 0
        while (idx < raw.size) {
            var farthest = idx
            var probe = (idx + 1).coerceAtMost(raw.size - 1)
            while (probe < raw.size) {
                val (px, pz) = raw[probe]
                if (!isSegmentBlocked(anchorX, anchorZ, px, pz, buildings, roads)) {
                    farthest = probe
                    probe++
                } else {
                    break
                }
            }
            val chosen = raw[farthest]
            smoothed.add(chosen)
            anchorX = chosen.first
            anchorZ = chosen.second
            idx = farthest + 1
        }
        return smoothed
    }

    private fun toGrid(x: Float, z: Float): GridKey =
        GridKey((x / CELL_SIZE).roundToInt(), (z / CELL_SIZE).roundToInt())

    private fun heuristic(a: GridKey, b: GridKey): Float =
        hypot((a.gx - b.gx).toFloat(), (a.gz - b.gz).toFloat())

    private fun isCellBlocked(
        wx: Float,
        wz: Float,
        buildings: List<Building>,
        roads: List<RoadSegment>
    ): Boolean {
        val onBridge = roads.any { it.isBridge && distToSegment(wx, wz, it.x1, it.z1, it.x2, it.z2) < it.width * 0.9f }
        if (!onBridge && TerrainEngine.getHeight(wx, wz) < TerrainEngine.WATER_LEVEL + 0.1f) {
            return true
        }
        return buildings.any { b -> TerrainEngine.isPointInsideBuilding(wx, wz, b, padding = 0.45f) }
    }

    private fun isSegmentBlocked(
        x1: Float,
        z1: Float,
        x2: Float,
        z2: Float,
        buildings: List<Building>,
        roads: List<RoadSegment>
    ): Boolean {
        val steps = (hypot(x2 - x1, z2 - z1) / 1.0f).toInt().coerceIn(4, 160)
        for (i in 1 until steps) {
            val t = i.toFloat() / steps
            val px = x1 + (x2 - x1) * t
            val pz = z1 + (z2 - z1) * t
            val onBridge = roads.any { it.isBridge && distToSegment(px, pz, it.x1, it.z1, it.x2, it.z2) < it.width * 0.9f }
            if (!onBridge && TerrainEngine.getHeight(px, pz) < TerrainEngine.WATER_LEVEL + 0.1f) return true
            if (buildings.any { TerrainEngine.isPointInsideBuilding(px, pz, it, padding = 0.25f) }) return true
        }
        return false
    }

    private fun isNearRoad(wx: Float, wz: Float, roads: List<RoadSegment>): Boolean {
        return roads.any { distToSegment(wx, wz, it.x1, it.z1, it.x2, it.z2) < it.width + 1.0f }
    }

    private fun distToSegment(px: Float, pz: Float, x1: Float, z1: Float, x2: Float, z2: Float): Float {
        val vx = x2 - x1
        val vz = z2 - z1
        val lenSq = vx * vx + vz * vz
        if (lenSq < 0.001f) return hypot(px - x1, pz - z1)
        val t = (((px - x1) * vx + (pz - z1) * vz) / lenSq).coerceIn(0f, 1f)
        val projX = x1 + t * vx
        val projZ = z1 + t * vz
        return hypot(px - projX, pz - projZ)
    }
}
