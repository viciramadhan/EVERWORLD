package com.example.everworld.gl

import com.example.everworld.engine.TerrainBiome
import com.example.everworld.engine.TerrainEngine
import com.example.everworld.model.RoadSegment
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.sin

object Terrain3DMeshBuilder {

    fun buildTerrainMeshData(
        centerX: Float,
        centerZ: Float,
        roads: List<RoadSegment>,
        radiusMeters: Float = 58f,
        step: Float = 1.8f
    ): RawMeshData {
        val snapX = floor(centerX / 8f) * 8f
        val snapZ = floor(centerZ / 8f) * 8f
        val cols = ((radiusMeters * 2f) / step).toInt().coerceAtLeast(8)
        val verts = ArrayList<Float>(cols * cols * 6 * 10)

        fun heightAndNormal(wx: Float, wz: Float): Pair<Float, FloatArray> {
            val h = TerrainEngine.getHeight(wx, wz)
            val d = 0.8f
            val hL = TerrainEngine.getHeight(wx - d, wz)
            val hR = TerrainEngine.getHeight(wx + d, wz)
            val hD = TerrainEngine.getHeight(wx, wz - d)
            val hU = TerrainEngine.getHeight(wx, wz + d)
            val nx = hL - hR
            val ny = 2f * d
            val nz = hD - hU
            val len = hypot(hypot(nx, ny), nz).coerceAtLeast(0.001f)
            return h to floatArrayOf(nx / len, ny / len, nz / len)
        }

        fun vertexColor(wx: Float, wz: Float, h: Float, ny: Float): FloatArray {
            val tintNoise = sin(wx * 0.17f + wz * 0.13f) * 0.045f
            val roadProx = TerrainEngine.getRoadProximity(wx, wz, roads)
            if (roadProx < 1.15f && h >= TerrainEngine.WATER_LEVEL + 0.1f) {
                val blend = ((1.15f - roadProx) / 0.65f).coerceIn(0f, 1f)
                val rRoad = 0.56f + tintNoise * 0.6f
                val gRoad = 0.49f + tintNoise * 0.5f
                val bRoad = 0.39f + tintNoise * 0.4f
                val base = floatArrayOf(0.31f + tintNoise, 0.56f + tintNoise, 0.27f, 1f)
                return floatArrayOf(
                    base[0] + (rRoad - base[0]) * blend,
                    base[1] + (gRoad - base[1]) * blend,
                    base[2] + (bRoad - base[2]) * blend,
                    1f
                )
            }
            // Steep cliff rock strata (especially northern waterfall & eastern slopes)
            if (ny < 0.78f && h > TerrainEngine.WATER_LEVEL + 0.3f) {
                return floatArrayOf(0.41f + tintNoise, 0.43f + tintNoise, 0.44f, 1f)
            }
            return when {
                h < TerrainEngine.WATER_LEVEL - 0.5f -> floatArrayOf(0.20f, 0.28f, 0.28f, 1f)
                h < TerrainEngine.WATER_LEVEL + 0.85f -> floatArrayOf(0.83f + tintNoise, 0.73f + tintNoise, 0.52f, 1f)
                h > 7.0f -> floatArrayOf(0.88f, 0.90f, 0.94f, 1f)
                h > 4.2f -> floatArrayOf(0.44f + tintNoise, 0.46f + tintNoise, 0.48f, 1f)
                h > 2.3f -> floatArrayOf(0.26f + tintNoise, 0.47f + tintNoise, 0.24f, 1f)
                TerrainEngine.getBiome(wx, wz) == TerrainBiome.FOREST ->
                    floatArrayOf(0.20f + tintNoise, 0.45f + tintNoise, 0.22f, 1f)
                else ->
                    floatArrayOf(0.31f + tintNoise, 0.57f + tintNoise, 0.27f, 1f)
            }
        }

        fun emitVertex(wx: Float, wz: Float) {
            val (h, n) = heightAndNormal(wx, wz)
            val c = vertexColor(wx, wz, h, n[1])
            verts.add(wx); verts.add(h); verts.add(wz)
            verts.add(n[0]); verts.add(n[1]); verts.add(n[2])
            verts.add(c[0]); verts.add(c[1]); verts.add(c[2]); verts.add(c[3])
        }

        val startX = snapX - radiusMeters
        val startZ = snapZ - radiusMeters
        for (rz in 0 until cols) {
            val z0 = startZ + rz * step
            val z1 = z0 + step
            for (cx in 0 until cols) {
                val x0 = startX + cx * step
                val x1 = x0 + step
                emitVertex(x0, z0); emitVertex(x0, z1); emitVertex(x1, z1)
                emitVertex(x0, z0); emitVertex(x1, z1); emitVertex(x1, z0)
            }
        }

        return RawMeshData(verts.toFloatArray())
    }

    fun buildWaterPlane(radius: Float = 88f): GlMesh {
        val grid = 24
        val verts = ArrayList<Float>(grid * grid * 6 * 10)
        val step = (radius * 2f) / grid
        val r = 0.13f
        val g = 0.40f
        val b = 0.49f
        val a = 0.80f

        fun emit(x: Float, z: Float) {
            verts.add(x); verts.add(0f); verts.add(z)
            verts.add(0f); verts.add(1f); verts.add(0f)
            verts.add(r); verts.add(g); verts.add(b); verts.add(a)
        }

        for (rz in 0 until grid) {
            val z0 = -radius + rz * step
            val z1 = z0 + step
            for (cx in 0 until grid) {
                val x0 = -radius + cx * step
                val x1 = x0 + step
                emit(x0, z0); emit(x0, z1); emit(x1, z1)
                emit(x0, z0); emit(x1, z1); emit(x1, z0)
            }
        }
        return GlMesh(verts.toFloatArray())
    }
}
