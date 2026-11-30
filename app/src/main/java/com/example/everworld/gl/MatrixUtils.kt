package com.example.everworld.gl

import android.opengl.Matrix
import com.example.everworld.engine.TerrainEngine
import com.example.everworld.model.Building
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

object MatrixUtils {
    fun buildModelMatrix(
        out: FloatArray,
        tx: Float,
        ty: Float,
        tz: Float,
        rotYDeg: Float = 0f,
        rotXDeg: Float = 0f,
        rotZDeg: Float = 0f,
        sx: Float = 1f,
        sy: Float = 1f,
        sz: Float = 1f
    ) {
        Matrix.setIdentityM(out, 0)
        Matrix.translateM(out, 0, tx, ty, tz)
        if (rotYDeg != 0f) Matrix.rotateM(out, 0, rotYDeg, 0f, 1f, 0f)
        if (rotXDeg != 0f) Matrix.rotateM(out, 0, rotXDeg, 1f, 0f, 0f)
        if (rotZDeg != 0f) Matrix.rotateM(out, 0, rotZDeg, 0f, 0f, 1f)
        if (sx != 1f || sy != 1f || sz != 1f) Matrix.scaleM(out, 0, sx, sy, sz)
    }

    /**
     * Projects a 3D world point (wx, wy, wz) into screen pixel coordinates (sx, sy),
     * returning null if behind the camera.
     */
    fun projectToScreen(
        wx: Float,
        wy: Float,
        wz: Float,
        vpMatrix: FloatArray,
        viewportWidth: Float,
        viewportHeight: Float
    ): Pair<Float, Float>? {
        if (viewportWidth <= 0f || viewportHeight <= 0f) return null
        val worldVec = floatArrayOf(wx, wy, wz, 1f)
        val clipVec = FloatArray(4)
        Matrix.multiplyMV(clipVec, 0, vpMatrix, 0, worldVec, 0)
        val w = clipVec[3]
        if (w <= 0.1f) return null
        val ndcX = clipVec[0] / w
        val ndcY = clipVec[1] / w
        val ndcZ = clipVec[2] / w
        if (ndcZ < -1f || ndcZ > 1f) return null
        val sx = (ndcX * 0.5f + 0.5f) * viewportWidth
        val sy = (1f - (ndcY * 0.5f + 0.5f)) * viewportHeight
        return sx to sy
    }

    fun computeCameraPosition(
        targetX: Float,
        targetY: Float,
        targetZ: Float,
        yawRad: Float,
        pitchRad: Float,
        distance: Float,
        shoulderOffset: Float = 0f
    ): FloatArray {
        val horizDist = cos(pitchRad) * distance
        val rightX = cos(yawRad) * shoulderOffset
        val rightZ = -sin(yawRad) * shoulderOffset
        val cx = targetX - sin(yawRad) * horizDist + rightX
        val cy = targetY + sin(pitchRad) * distance
        val cz = targetZ - cos(yawRad) * horizDist + rightZ
        return floatArrayOf(cx, cy, cz)
    }

    /**
     * Ray-marches between target and desired camera position so terrain slopes and buildings
     * push the camera cleanly forward without clipping inside walls or ground.
     */
    fun resolveCameraCollision(
        targetX: Float,
        targetY: Float,
        targetZ: Float,
        desiredCam: FloatArray,
        buildings: List<Building>
    ): FloatArray {
        val dx = desiredCam[0] - targetX
        val dy = desiredCam[1] - targetY
        val dz = desiredCam[2] - targetZ
        val steps = 8
        var bestT = 1.0f
        for (i in 1..steps) {
            val t = i.toFloat() / steps
            val px = targetX + dx * t
            val py = targetY + dy * t
            val pz = targetZ + dz * t
            val ground = TerrainEngine.getHeight(px, pz) + 0.72f
            if (py < ground) {
                bestT = (t - 0.08f).coerceAtLeast(0.28f)
                break
            }
            val hitBuilding = buildings.any { b ->
                abs(px - b.x) < b.width * 0.48f &&
                    abs(pz - b.z) < b.depth * 0.48f &&
                    py < b.y + 3.2f
            }
            if (hitBuilding) {
                bestT = (t - 0.10f).coerceAtLeast(0.32f)
                break
            }
        }
        val outX = targetX + dx * bestT
        val outZ = targetZ + dz * bestT
        val minY = TerrainEngine.getHeight(outX, outZ) + 0.78f
        val outY = (targetY + dy * bestT).coerceAtLeast(minY)
        return floatArrayOf(outX, outY, outZ)
    }

    /**
     * Extracts 6 normalized frustum planes (Left, Right, Bottom, Top, Near, Far)
     * into a 24-float array from column-major VP matrix.
     */
    fun extractFrustumPlanes(vp: FloatArray, outPlanes: FloatArray) {
        // Row vectors of column-major matrix vp
        val r0x = vp[0]; val r0y = vp[4]; val r0z = vp[8]; val r0w = vp[12]
        val r1x = vp[1]; val r1y = vp[5]; val r1z = vp[9]; val r1w = vp[13]
        val r2x = vp[2]; val r2y = vp[6]; val r2z = vp[10]; val r2w = vp[14]
        val r3x = vp[3]; val r3y = vp[7]; val r3z = vp[11]; val r3w = vp[15]

        setPlane(outPlanes, 0, r3x + r0x, r3y + r0y, r3z + r0z, r3w + r0w) // Left
        setPlane(outPlanes, 1, r3x - r0x, r3y - r0y, r3z - r0z, r3w - r0w) // Right
        setPlane(outPlanes, 2, r3x + r1x, r3y + r1y, r3z + r1z, r3w + r1w) // Bottom
        setPlane(outPlanes, 3, r3x - r1x, r3y - r1y, r3z - r1z, r3w - r1w) // Top
        setPlane(outPlanes, 4, r3x + r2x, r3y + r2y, r3z + r2z, r3w + r2w) // Near
        setPlane(outPlanes, 5, r3x - r2x, r3y - r2y, r3z - r2z, r3w - r2w) // Far
    }

    private fun setPlane(out: FloatArray, index: Int, a: Float, b: Float, c: Float, d: Float) {
        val len = sqrt(a * a + b * b + c * c).coerceAtLeast(0.0001f)
        val base = index * 4
        out[base] = a / len
        out[base + 1] = b / len
        out[base + 2] = c / len
        out[base + 3] = d / len
    }

    fun isSphereInFrustum(planes: FloatArray, x: Float, y: Float, z: Float, radius: Float): Boolean {
        for (i in 0 until 6) {
            val base = i * 4
            val dist = planes[base] * x + planes[base + 1] * y + planes[base + 2] * z + planes[base + 3]
            if (dist < -radius) return false
        }
        return true
    }

    fun lerp(a: Float, b: Float, t: Float): Float = a + (b - a) * t.coerceIn(0f, 1f)

    fun lerpAngleRad(a: Float, b: Float, t: Float): Float {
        var diff = (b - a) % (2f * PI.toFloat())
        if (diff > PI) diff -= 2f * PI.toFloat()
        if (diff < -PI) diff += 2f * PI.toFloat()
        return a + diff * t.coerceIn(0f, 1f)
    }
}
