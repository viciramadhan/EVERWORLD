package com.example.everworld.gl

import android.opengl.GLES20
import android.opengl.Matrix

class MeshLibrary {
    val cube: GlMesh = MeshPrimitives.createUnitCube()
    val roof: GlMesh = MeshPrimitives.createGableRoof()
    val cone: GlMesh = MeshPrimitives.createCone(12)
    val pineCone: GlMesh = MeshPrimitives.createPineConeTier(12)
    val cyl: GlMesh = MeshPrimitives.createCylinder(12)
    val octPillar: GlMesh = MeshPrimitives.createOctagonPillar()
    val sphere: GlMesh = MeshPrimitives.createSphere(8, 12)
    val rockCluster: GlMesh = MeshPrimitives.createRockCluster()
    val bridgeArch: GlMesh = MeshPrimitives.createBridgeArch(8)
    val cape: GlMesh = MeshPrimitives.createCapeMesh()
    val bladeTuft: GlMesh = MeshPrimitives.createBladeTuft()
    val water: GlMesh = Terrain3DMeshBuilder.buildWaterPlane(88f)

    val modelMatrix = FloatArray(16)
    val mvpMatrix = FloatArray(16)

    fun drawMesh(
        shader: ShaderProgram,
        vpMatrix: FloatArray,
        mesh: GlMesh,
        tx: Float, ty: Float, tz: Float,
        rotYDeg: Float = 0f, rotXDeg: Float = 0f, rotZDeg: Float = 0f,
        sx: Float = 1f, sy: Float = 1f, sz: Float = 1f,
        r: Float, g: Float, b: Float,
        emissiveR: Float = 0f, emissiveG: Float = 0f, emissiveB: Float = 0f,
        alpha: Float = 1f,
        specStrength: Float = 0.05f,
        specPower: Float = 16f,
        detailMode: Float = 0f
    ) {
        MatrixUtils.buildModelMatrix(modelMatrix, tx, ty, tz, rotYDeg, rotXDeg, rotZDeg, sx, sy, sz)
        drawCurrentMesh(shader, vpMatrix, mesh, r, g, b, emissiveR, emissiveG, emissiveB, alpha, specStrength, specPower, detailMode)
    }

    /**
     * Draws a mesh in a parent object's local coordinate space rotated around (originX, originY, originZ) by parentRotYDeg.
     */
    fun drawLocalPart(
        shader: ShaderProgram,
        vpMatrix: FloatArray,
        mesh: GlMesh,
        originX: Float, originY: Float, originZ: Float,
        parentRotYDeg: Float,
        lx: Float = 0f, ly: Float = 0f, lz: Float = 0f,
        localRotYDeg: Float = 0f, localRotXDeg: Float = 0f, localRotZDeg: Float = 0f,
        sx: Float = 1f, sy: Float = 1f, sz: Float = 1f,
        r: Float, g: Float, b: Float,
        emissiveR: Float = 0f, emissiveG: Float = 0f, emissiveB: Float = 0f,
        alpha: Float = 1f,
        specStrength: Float = 0.05f,
        specPower: Float = 16f,
        detailMode: Float = 0f
    ) {
        Matrix.setIdentityM(modelMatrix, 0)
        Matrix.translateM(modelMatrix, 0, originX, originY, originZ)
        if (parentRotYDeg != 0f) Matrix.rotateM(modelMatrix, 0, parentRotYDeg, 0f, 1f, 0f)
        if (lx != 0f || ly != 0f || lz != 0f) Matrix.translateM(modelMatrix, 0, lx, ly, lz)
        if (localRotYDeg != 0f) Matrix.rotateM(modelMatrix, 0, localRotYDeg, 0f, 1f, 0f)
        if (localRotXDeg != 0f) Matrix.rotateM(modelMatrix, 0, localRotXDeg, 1f, 0f, 0f)
        if (localRotZDeg != 0f) Matrix.rotateM(modelMatrix, 0, localRotZDeg, 0f, 0f, 1f)
        if (sx != 1f || sy != 1f || sz != 1f) Matrix.scaleM(modelMatrix, 0, sx, sy, sz)
        drawCurrentMesh(shader, vpMatrix, mesh, r, g, b, emissiveR, emissiveG, emissiveB, alpha, specStrength, specPower, detailMode)
    }

    fun drawCurrentMesh(
        shader: ShaderProgram,
        vpMatrix: FloatArray,
        mesh: GlMesh,
        r: Float, g: Float, b: Float,
        er: Float = 0f, eg: Float = 0f, eb: Float = 0f,
        alpha: Float = 1f,
        specStrength: Float = 0.05f,
        specPower: Float = 16f,
        detailMode: Float = 0f
    ) {
        Matrix.multiplyMM(mvpMatrix, 0, vpMatrix, 0, modelMatrix, 0)
        GLES20.glUniformMatrix4fv(shader.uMvpMatrixLoc, 1, false, mvpMatrix, 0)
        GLES20.glUniformMatrix4fv(shader.uModelMatrixLoc, 1, false, modelMatrix, 0)
        GLES20.glUniform3f(shader.uTintColorLoc, r, g, b)
        GLES20.glUniform3f(shader.uEmissiveLoc, er, eg, eb)
        GLES20.glUniform1f(shader.uAlphaLoc, alpha)
        GLES20.glUniform1f(shader.uSpecStrengthLoc, specStrength)
        GLES20.glUniform1f(shader.uSpecPowerLoc, specPower)
        GLES20.glUniform1f(shader.uDetailModeLoc, detailMode)
        mesh.draw(shader)
    }

    fun dispose() {
        cube.dispose()
        roof.dispose()
        cone.dispose()
        pineCone.dispose()
        cyl.dispose()
        octPillar.dispose()
        sphere.dispose()
        rockCluster.dispose()
        bridgeArch.dispose()
        cape.dispose()
        bladeTuft.dispose()
        water.dispose()
    }
}
