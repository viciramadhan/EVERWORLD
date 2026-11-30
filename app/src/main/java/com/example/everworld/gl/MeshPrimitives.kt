package com.example.everworld.gl

import android.opengl.GLES20
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

data class RawMeshData(val vertices: FloatArray)

class GlMesh(vertices: FloatArray) {
    val vertexCount: Int = vertices.size / FLOATS_PER_VERTEX
    private var vboId: Int = 0
    private var fallbackBuffer: FloatBuffer? = null

    init {
        val byteBuf = ByteBuffer
            .allocateDirect(vertices.size * 4)
            .order(ByteOrder.nativeOrder())
            .asFloatBuffer()
            .apply {
                put(vertices)
                position(0)
            }

        val buffers = IntArray(1)
        GLES20.glGenBuffers(1, buffers, 0)
        if (buffers[0] != 0) {
            vboId = buffers[0]
            GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, vboId)
            GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, vertices.size * 4, byteBuf, GLES20.GL_STATIC_DRAW)
            GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
        } else {
            fallbackBuffer = byteBuf
        }
    }

    fun draw(shader: ShaderProgram) {
        if (vertexCount <= 0) return
        val stride = FLOATS_PER_VERTEX * 4
        if (vboId != 0) {
            GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, vboId)
            GLES20.glEnableVertexAttribArray(shader.aPositionLoc)
            GLES20.glVertexAttribPointer(shader.aPositionLoc, 3, GLES20.GL_FLOAT, false, stride, 0)

            GLES20.glEnableVertexAttribArray(shader.aNormalLoc)
            GLES20.glVertexAttribPointer(shader.aNormalLoc, 3, GLES20.GL_FLOAT, false, stride, 3 * 4)

            GLES20.glEnableVertexAttribArray(shader.aColorLoc)
            GLES20.glVertexAttribPointer(shader.aColorLoc, 4, GLES20.GL_FLOAT, false, stride, 6 * 4)

            GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, vertexCount)
            GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
        } else {
            val buf = fallbackBuffer ?: return
            buf.position(0)
            GLES20.glEnableVertexAttribArray(shader.aPositionLoc)
            GLES20.glVertexAttribPointer(shader.aPositionLoc, 3, GLES20.GL_FLOAT, false, stride, buf)

            buf.position(3)
            GLES20.glEnableVertexAttribArray(shader.aNormalLoc)
            GLES20.glVertexAttribPointer(shader.aNormalLoc, 3, GLES20.GL_FLOAT, false, stride, buf)

            buf.position(6)
            GLES20.glEnableVertexAttribArray(shader.aColorLoc)
            GLES20.glVertexAttribPointer(shader.aColorLoc, 4, GLES20.GL_FLOAT, false, stride, buf)

            GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, vertexCount)
        }
    }

    fun dispose() {
        if (vboId != 0) {
            GLES20.glDeleteBuffers(1, intArrayOf(vboId), 0)
            vboId = 0
        }
        fallbackBuffer = null
    }

    companion object {
        const val FLOATS_PER_VERTEX = 10 // pos(3) + normal(3) + rgba(4)
    }
}

object MeshPrimitives {

    fun createUnitCube(): GlMesh {
        val verts = ArrayList<Float>(36 * 10)
        fun addFace(
            p0: FloatArray, p1: FloatArray, p2: FloatArray, p3: FloatArray,
            nx: Float, ny: Float, nz: Float
        ) {
            addTri(verts, p0, p1, p2, nx, ny, nz)
            addTri(verts, p0, p2, p3, nx, ny, nz)
        }
        val h = 0.5f
        addFace(floatArrayOf(-h, -h, h), floatArrayOf(h, -h, h), floatArrayOf(h, h, h), floatArrayOf(-h, h, h), 0f, 0f, 1f)
        addFace(floatArrayOf(h, -h, -h), floatArrayOf(-h, -h, -h), floatArrayOf(-h, h, -h), floatArrayOf(h, h, -h), 0f, 0f, -1f)
        addFace(floatArrayOf(h, -h, h), floatArrayOf(h, -h, -h), floatArrayOf(h, h, -h), floatArrayOf(h, h, h), 1f, 0f, 0f)
        addFace(floatArrayOf(-h, -h, -h), floatArrayOf(-h, -h, h), floatArrayOf(-h, h, h), floatArrayOf(-h, h, -h), -1f, 0f, 0f)
        addFace(floatArrayOf(-h, h, h), floatArrayOf(h, h, h), floatArrayOf(h, h, -h), floatArrayOf(-h, h, -h), 0f, 1f, 0f)
        addFace(floatArrayOf(-h, -h, -h), floatArrayOf(h, -h, -h), floatArrayOf(h, -h, h), floatArrayOf(-h, -h, h), 0f, -1f, 0f)
        return GlMesh(verts.toFloatArray())
    }

    /**
     * Pitched gable roof prism centered at origin, spanning -0.58..0.58 in X/Z (wide eave overhang) and 0..1 in Y.
     */
    fun createGableRoof(): GlMesh {
        val verts = ArrayList<Float>()
        val h = 0.58f
        addTri(verts, floatArrayOf(-h, 0f, h), floatArrayOf(0f, 1f, h), floatArrayOf(0f, 1f, -h), -0.72f, 0.69f, 0f)
        addTri(verts, floatArrayOf(-h, 0f, h), floatArrayOf(0f, 1f, -h), floatArrayOf(-h, 0f, -h), -0.72f, 0.69f, 0f)
        addTri(verts, floatArrayOf(0f, 1f, h), floatArrayOf(h, 0f, h), floatArrayOf(h, 0f, -h), 0.72f, 0.69f, 0f)
        addTri(verts, floatArrayOf(0f, 1f, h), floatArrayOf(h, 0f, -h), floatArrayOf(0f, 1f, -h), 0.72f, 0.69f, 0f)
        addTri(verts, floatArrayOf(-h, 0f, h), floatArrayOf(h, 0f, h), floatArrayOf(0f, 1f, h), 0f, 0f, 1f)
        addTri(verts, floatArrayOf(h, 0f, -h), floatArrayOf(-h, 0f, -h), floatArrayOf(0f, 1f, -h), 0f, 0f, -1f)
        // Underside soffit
        addTri(verts, floatArrayOf(-h, 0f, -h), floatArrayOf(h, 0f, -h), floatArrayOf(h, 0f, h), 0f, -1f, 0f)
        addTri(verts, floatArrayOf(-h, 0f, -h), floatArrayOf(h, 0f, h), floatArrayOf(-h, 0f, h), 0f, -1f, 0f)
        return GlMesh(verts.toFloatArray())
    }

    fun createCone(segments: Int = 10): GlMesh {
        val verts = ArrayList<Float>()
        val r = 0.5f
        val top = floatArrayOf(0f, 0.5f, 0f)
        for (i in 0 until segments) {
            val a0 = (i.toFloat() / segments) * (2f * PI.toFloat())
            val a1 = ((i + 1).toFloat() / segments) * (2f * PI.toFloat())
            val p0 = floatArrayOf(cos(a0) * r, -0.5f, sin(a0) * r)
            val p1 = floatArrayOf(cos(a1) * r, -0.5f, sin(a1) * r)
            val midA = (a0 + a1) * 0.5f
            addTri(verts, p1, p0, top, cos(midA) * 0.8f, 0.6f, sin(midA) * 0.8f)
            addTri(verts, floatArrayOf(0f, -0.5f, 0f), p0, p1, 0f, -1f, 0f)
        }
        return GlMesh(verts.toFloatArray())
    }

    /**
     * Scalloped conifer branch tier for realistic multi-tiered pine trees.
     */
    fun createPineConeTier(segments: Int = 12): GlMesh {
        val verts = ArrayList<Float>()
        val top = floatArrayOf(0f, 0.55f, 0f)
        for (i in 0 until segments) {
            val a0 = (i.toFloat() / segments) * (2f * PI.toFloat())
            val a1 = ((i + 1).toFloat() / segments) * (2f * PI.toFloat())
            val r0 = if (i % 2 == 0) 0.54f else 0.42f
            val r1 = if ((i + 1) % 2 == 0) 0.54f else 0.42f
            val y0 = if (i % 2 == 0) -0.52f else -0.44f
            val y1 = if ((i + 1) % 2 == 0) -0.52f else -0.44f
            val p0 = floatArrayOf(cos(a0) * r0, y0, sin(a0) * r0)
            val p1 = floatArrayOf(cos(a1) * r1, y1, sin(a1) * r1)
            val midA = (a0 + a1) * 0.5f
            addTri(verts, p1, p0, top, cos(midA) * 0.78f, 0.62f, sin(midA) * 0.78f)
            addTri(verts, floatArrayOf(0f, -0.45f, 0f), p0, p1, 0f, -1f, 0f)
        }
        return GlMesh(verts.toFloatArray())
    }

    fun createCylinder(segments: Int = 10): GlMesh {
        val verts = ArrayList<Float>()
        val r = 0.5f
        for (i in 0 until segments) {
            val a0 = (i.toFloat() / segments) * (2f * PI.toFloat())
            val a1 = ((i + 1).toFloat() / segments) * (2f * PI.toFloat())
            val x0 = cos(a0) * r
            val z0 = sin(a0) * r
            val x1 = cos(a1) * r
            val z1 = sin(a1) * r
            val midA = (a0 + a1) * 0.5f
            val nx = cos(midA)
            val nz = sin(midA)

            val b0 = floatArrayOf(x0, -0.5f, z0)
            val b1 = floatArrayOf(x1, -0.5f, z1)
            val t0 = floatArrayOf(x0, 0.5f, z0)
            val t1 = floatArrayOf(x1, 0.5f, z1)
            addTri(verts, b1, b0, t0, nx, 0f, nz)
            addTri(verts, b1, t0, t1, nx, 0f, nz)
            addTri(verts, floatArrayOf(0f, 0.5f, 0f), t1, t0, 0f, 1f, 0f)
            addTri(verts, floatArrayOf(0f, -0.5f, 0f), b0, b1, 0f, -1f, 0f)
        }
        return GlMesh(verts.toFloatArray())
    }

    fun createOctagonPillar(): GlMesh = createCylinder(8)

    fun createSphere(stacks: Int = 7, slices: Int = 12): GlMesh {
        val verts = ArrayList<Float>()
        val r = 0.5f
        for (i in 0 until stacks) {
            val phi0 = (-0.5f + i.toFloat() / stacks) * PI.toFloat()
            val phi1 = (-0.5f + (i + 1).toFloat() / stacks) * PI.toFloat()
            for (j in 0 until slices) {
                val th0 = (j.toFloat() / slices) * (2f * PI.toFloat())
                val th1 = ((j + 1).toFloat() / slices) * (2f * PI.toFloat())

                val p00 = spherePt(r, phi0, th0)
                val p10 = spherePt(r, phi0, th1)
                val p01 = spherePt(r, phi1, th0)
                val p11 = spherePt(r, phi1, th1)

                addVert(verts, p00, normPt(p00))
                addVert(verts, p10, normPt(p10))
                addVert(verts, p11, normPt(p11))

                addVert(verts, p00, normPt(p00))
                addVert(verts, p11, normPt(p11))
                addVert(verts, p01, normPt(p01))
            }
        }
        return GlMesh(verts.toFloatArray())
    }

    /**
     * Faceted natural boulder cluster (displaced sphere vertices with flat-faceted face normals).
     */
    fun createRockCluster(): GlMesh {
        val verts = ArrayList<Float>()
        val stacks = 5
        val slices = 8
        fun rockPt(phi: Float, theta: Float): FloatArray {
            val baseR = 0.5f + 0.09f * sin(theta * 3f + phi * 2f) + 0.06f * cos(theta * 5f - phi * 3f)
            val cp = cos(phi)
            val y = sin(phi) * baseR * 0.85f
            return floatArrayOf(baseR * cp * cos(theta), y, baseR * cp * sin(theta))
        }
        for (i in 0 until stacks) {
            val phi0 = (-0.5f + i.toFloat() / stacks) * PI.toFloat()
            val phi1 = (-0.5f + (i + 1).toFloat() / stacks) * PI.toFloat()
            for (j in 0 until slices) {
                val th0 = (j.toFloat() / slices) * (2f * PI.toFloat())
                val th1 = ((j + 1).toFloat() / slices) * (2f * PI.toFloat())
                val p00 = rockPt(phi0, th0)
                val p10 = rockPt(phi0, th1)
                val p01 = rockPt(phi1, th0)
                val p11 = rockPt(phi1, th1)
                addComputedTri(verts, p00, p10, p11)
                addComputedTri(verts, p00, p11, p01)
            }
        }
        return GlMesh(verts.toFloatArray())
    }

    /**
     * Arched deck segment spanning Z = -0.5..0.5, X = -0.5..0.5, curving upward in the middle.
     */
    fun createBridgeArch(segments: Int = 8): GlMesh {
        val verts = ArrayList<Float>()
        val hw = 0.5f
        val thick = 0.28f
        for (i in 0 until segments) {
            val t0 = i.toFloat() / segments
            val t1 = (i + 1).toFloat() / segments
            val z0 = -0.5f + t0
            val z1 = -0.5f + t1
            val arch0 = sin(t0 * PI.toFloat()) * 0.35f
            val arch1 = sin(t1 * PI.toFloat()) * 0.35f

            val tl0 = floatArrayOf(-hw, arch0, z0)
            val tr0 = floatArrayOf(hw, arch0, z0)
            val tl1 = floatArrayOf(-hw, arch1, z1)
            val tr1 = floatArrayOf(hw, arch1, z1)

            val bl0 = floatArrayOf(-hw, arch0 - thick, z0)
            val br0 = floatArrayOf(hw, arch0 - thick, z0)
            val bl1 = floatArrayOf(-hw, arch1 - thick, z1)
            val br1 = floatArrayOf(hw, arch1 - thick, z1)

            // Top road surface
            addComputedTri(verts, tl0, tl1, tr1)
            addComputedTri(verts, tl0, tr1, tr0)
            // Bottom underside
            addComputedTri(verts, bl0, br1, bl1)
            addComputedTri(verts, bl0, br0, br1)
            // Left side
            addComputedTri(verts, bl0, bl1, tl1)
            addComputedTri(verts, bl0, tl1, tl0)
            // Right side
            addComputedTri(verts, br0, tr1, br1)
            addComputedTri(verts, br0, tr0, tr1)
        }
        return GlMesh(verts.toFloatArray())
    }

    /**
     * Tapered flowing cape trapezoid hanging from shoulders (y=0.5) down to hem (y=-0.5).
     */
    fun createCapeMesh(): GlMesh {
        val verts = ArrayList<Float>()
        val topHalf = 0.28f
        val botHalf = 0.44f
        val thickness = 0.03f
        // Front & back faces
        val tl = floatArrayOf(-topHalf, 0.5f, thickness)
        val tr = floatArrayOf(topHalf, 0.5f, thickness)
        val bl = floatArrayOf(-botHalf, -0.5f, 0.14f)
        val br = floatArrayOf(botHalf, -0.5f, 0.14f)
        val mid = floatArrayOf(0f, -0.54f, 0.16f)

        addComputedTri(verts, tl, bl, mid)
        addComputedTri(verts, tl, mid, tr)
        addComputedTri(verts, tr, mid, br)
        // Reverse face so visible from any angle
        addComputedTri(verts, tl, mid, bl)
        addComputedTri(verts, tl, tr, mid)
        addComputedTri(verts, tr, br, mid)
        return GlMesh(verts.toFloatArray())
    }

    /**
     * 3 crossed vertical grass/fern blades anchored at y=0..1 for lush meadows.
     */
    fun createBladeTuft(): GlMesh {
        val verts = ArrayList<Float>()
        val angles = floatArrayOf(0f, 1.047f, 2.094f)
        for (ang in angles) {
            val cx = cos(ang) * 0.42f
            val cz = sin(ang) * 0.42f
            val nx = -sin(ang)
            val nz = cos(ang)
            val b0 = floatArrayOf(-cx, 0f, -cz)
            val b1 = floatArrayOf(cx, 0f, cz)
            val tip = floatArrayOf(cx * 0.18f, 1.0f, cz * 0.18f)
            addTri(verts, b0, b1, tip, nx, 0.35f, nz)
            addTri(verts, b1, b0, tip, -nx, 0.35f, -nz)
        }
        return GlMesh(verts.toFloatArray())
    }

    private fun spherePt(r: Float, phi: Float, theta: Float): FloatArray {
        val cp = cos(phi)
        return floatArrayOf(r * cp * cos(theta), r * sin(phi), r * cp * sin(theta))
    }

    private fun normPt(p: FloatArray): FloatArray = floatArrayOf(p[0] * 2f, p[1] * 2f, p[2] * 2f)

    private fun addComputedTri(out: MutableList<Float>, a: FloatArray, b: FloatArray, c: FloatArray) {
        val ux = b[0] - a[0]; val uy = b[1] - a[1]; val uz = b[2] - a[2]
        val vx = c[0] - a[0]; val vy = c[1] - a[1]; val vz = c[2] - a[2]
        var nx = uy * vz - uz * vy
        var ny = uz * vx - ux * vz
        var nz = ux * vy - uy * vx
        val len = sqrt(nx * nx + ny * ny + nz * nz).coerceAtLeast(0.0001f)
        nx /= len; ny /= len; nz /= len
        addTri(out, a, b, c, nx, ny, nz)
    }

    private fun addTri(
        out: MutableList<Float>,
        a: FloatArray,
        b: FloatArray,
        c: FloatArray,
        nx: Float,
        ny: Float,
        nz: Float
    ) {
        addVert(out, a, floatArrayOf(nx, ny, nz))
        addVert(out, b, floatArrayOf(nx, ny, nz))
        addVert(out, c, floatArrayOf(nx, ny, nz))
    }

    private fun addVert(out: MutableList<Float>, pos: FloatArray, norm: FloatArray) {
        out.add(pos[0]); out.add(pos[1]); out.add(pos[2])
        out.add(norm[0]); out.add(norm[1]); out.add(norm[2])
        out.add(1f); out.add(1f); out.add(1f); out.add(1f)
    }
}
