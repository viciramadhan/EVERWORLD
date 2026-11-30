package com.example.everworld.gl

import com.example.everworld.engine.TerrainBiome
import com.example.everworld.engine.TerrainEngine
import com.example.everworld.model.GraphicsQualityPreset
import com.example.everworld.model.ResourceNode
import com.example.everworld.model.ResourceNodeType
import com.example.everworld.model.WeatherType
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.sin

object EnvironmentRenderer3D {

    fun drawSkyAndClouds(
        meshes: MeshLibrary,
        shader: ShaderProgram,
        vpMatrix: FloatArray,
        px: Float, py: Float, pz: Float,
        sunX: Float, sunAngle: Float, sunZ: Float,
        daylight: Float,
        weather: WeatherType,
        quality: GraphicsQualityPreset,
        animTime: Float
    ) {
        val orbDist = 82f
        val orbX = px + sunX * orbDist
        val orbY = (py + sin(sunAngle) * orbDist).coerceAtLeast(11f)
        val orbZ = pz + sunZ * orbDist
        meshes.drawMesh(
            shader, vpMatrix, meshes.sphere,
            tx = orbX, ty = orbY, tz = orbZ,
            sx = 6.2f, sy = 6.2f, sz = 6.2f,
            r = 1f, g = if (daylight > 0.35f) 0.93f else 0.86f, b = if (daylight > 0.35f) 0.72f else 1f,
            emissiveR = 0.95f, emissiveG = 0.85f, emissiveB = if (daylight > 0.35f) 0.55f else 0.95f
        )

        val cloudShade = when (weather) {
            WeatherType.BADAI_PETIR -> 0.40f
            WeatherType.HUJAN -> 0.58f
            else -> 0.72f + daylight * 0.28f
        }
        for (i in 0 until quality.cloudCount) {
            val cx = px + ((i * 27f + animTime * 1.15f) % 104f) - 52f
            val cz = pz + ((i * 21f) % 94f) - 47f
            val cy = 24f + (i % 3) * 3.4f
            meshes.drawMesh(shader, vpMatrix, meshes.sphere, tx = cx, ty = cy, tz = cz, sx = 12.5f, sy = 3.0f, sz = 7.4f, r = cloudShade, g = cloudShade, b = cloudShade + 0.04f, alpha = 0.80f)
            meshes.drawMesh(shader, vpMatrix, meshes.sphere, tx = cx + 4.4f, ty = cy + 0.9f, tz = cz + 1.0f, sx = 8.6f, sy = 2.7f, sz = 5.4f, r = cloudShade, g = cloudShade, b = cloudShade + 0.04f, alpha = 0.78f)
            meshes.drawMesh(shader, vpMatrix, meshes.sphere, tx = cx - 4.0f, ty = cy + 0.5f, tz = cz - 0.8f, sx = 7.8f, sy = 2.4f, sz = 5.0f, r = cloudShade * 0.96f, g = cloudShade * 0.96f, b = cloudShade + 0.03f, alpha = 0.75f)
        }
    }

    /**
     * Renders the signature western cliff natural stone arch and cascading alpine waterfall.
     */
    fun drawCliffLandmarks(
        meshes: MeshLibrary,
        shader: ShaderProgram,
        vpMatrix: FloatArray,
        frustumPlanes: FloatArray,
        px: Float,
        pz: Float,
        wetSpec: Float,
        animTime: Float
    ) {
        // 1. Natural Stone Arch at (ARCH_X, ARCH_Z)
        val ax = TerrainEngine.ARCH_X
        val az = TerrainEngine.ARCH_Z
        if (hypot(ax - px, az - pz) < 78f && MatrixUtils.isSphereInFrustum(frustumPlanes, ax, 4f, az, 12f)) {
            val baseY = TerrainEngine.getHeight(ax, az)
            // Left and right rugged stone pillars
            meshes.drawMesh(meshes.rockCluster, vpMatrix, shader, tx = ax - 4.4f, ty = baseY + 3.2f, tz = az, sx = 3.4f, sy = 7.4f, sz = 3.2f, r = 0.44f, g = 0.45f, b = 0.44f, detailMode = 2f, specStrength = wetSpec)
            meshes.drawMesh(meshes.rockCluster, vpMatrix, shader, tx = ax + 4.4f, ty = baseY + 3.2f, tz = az, sx = 3.4f, sy = 7.4f, sz = 3.2f, r = 0.46f, g = 0.47f, b = 0.46f, detailMode = 2f, specStrength = wetSpec)
            // Overhead natural stone arch span
            meshes.drawMesh(meshes.bridgeArch, vpMatrix, shader, tx = ax, ty = baseY + 6.3f, tz = az, rotYDeg = 90f, sx = 3.2f, sy = 4.2f, sz = 10.6f, r = 0.45f, g = 0.46f, b = 0.45f, detailMode = 2f, specStrength = wetSpec)
            // Pine accents perched atop the cliff arch
            meshes.drawMesh(meshes.pineCone, vpMatrix, shader, tx = ax - 2.6f, ty = baseY + 8.5f, tz = az, sx = 2.0f, sy = 2.8f, sz = 2.0f, r = 0.16f, g = 0.36f, b = 0.19f, detailMode = 1f)
            meshes.drawMesh(meshes.pineCone, vpMatrix, shader, tx = ax + 2.4f, ty = baseY + 8.3f, tz = az + 0.4f, sx = 1.8f, sy = 2.5f, sz = 1.8f, r = 0.18f, g = 0.39f, b = 0.21f, detailMode = 1f)
            // Hanging cliff vines
            for (vx in listOf(-1.6f, 0.2f, 1.8f)) {
                val sway = sin(animTime * 1.8f + vx) * 4f
                meshes.drawMesh(meshes.cyl, vpMatrix, shader, tx = ax + vx, ty = baseY + 5.4f, tz = az + 0.9f, rotZDeg = sway, sx = 0.12f, sy = 2.2f, sz = 0.12f, r = 0.18f, g = 0.42f, b = 0.18f)
            }
        }

        // 2. Cascading Waterfall at (WATERFALL_X, WATERFALL_Z)
        val wx = TerrainEngine.WATERFALL_X
        val wz = TerrainEngine.WATERFALL_Z
        if (hypot(wx - px, wz - pz) < 82f && MatrixUtils.isSphereInFrustum(frustumPlanes, wx, 4f, wz, 14f)) {
            val baseY = TerrainEngine.WATER_LEVEL
            val topY = 9.5f
            val fallH = topY - baseY
            // Cliff backdrop behind waterfall
            meshes.drawMesh(meshes.rockCluster, vpMatrix, shader, tx = wx - 1.2f, ty = baseY + fallH * 0.45f, tz = wz - 2.2f, sx = 8.5f, sy = fallH * 1.15f, sz = 5.0f, r = 0.42f, g = 0.44f, b = 0.45f, detailMode = 2f, specStrength = wetSpec + 0.12f)
            // Falling water ribbons (animated pulsing glow + shimmer)
            val shimmer = 0.82f + sin(animTime * 9f) * 0.08f
            meshes.drawMesh(
                meshes.cube, vpMatrix, shader,
                tx = wx, ty = baseY + fallH * 0.5f, tz = wz - 0.1f,
                sx = 2.6f, sy = fallH, sz = 0.55f,
                r = 0.72f * shimmer, g = 0.91f * shimmer, b = 0.98f,
                emissiveR = 0.10f, emissiveG = 0.22f, emissiveB = 0.28f,
                alpha = 0.78f, specStrength = 0.8f, detailMode = 4f
            )
            // Foam rings & rising mist puffs at splash pool
            val ringPulse = 1f + sin(animTime * 5f) * 0.12f
            meshes.drawMesh(
                meshes.cyl, vpMatrix, shader,
                tx = wx, ty = TerrainEngine.WATER_LEVEL + 0.07f, tz = wz + 0.6f,
                sx = 4.6f * ringPulse, sy = 0.10f, sz = 4.2f * ringPulse,
                r = 0.88f, g = 0.96f, b = 1f,
                emissiveR = 0.16f, emissiveG = 0.24f, emissiveB = 0.30f, alpha = 0.62f
            )
            for (i in 0..2) {
                val pPhase = (animTime * 0.6f + i * 0.33f) % 1f
                meshes.drawMesh(
                    meshes.sphere, vpMatrix, shader,
                    tx = wx + sin(animTime + i) * 0.9f, ty = TerrainEngine.WATER_LEVEL + 0.4f + pPhase * 2.1f, tz = wz + 0.8f,
                    sx = 1.4f + pPhase, sy = 0.9f, sz = 1.4f + pPhase,
                    r = 0.92f, g = 0.97f, b = 1f, alpha = (1f - pPhase) * 0.42f
                )
            }
        }
    }

    fun drawResourceNode3D(
        meshes: MeshLibrary,
        shader: ShaderProgram,
        vpMatrix: FloatArray,
        node: ResourceNode,
        wind: Float,
        wetSpec: Float,
        enableShadows: Boolean,
        animTime: Float
    ) {
        val s = node.scale
        when (node.type) {
            ResourceNodeType.TREE -> {
                val sway = sin(animTime * 1.9f + node.x * 0.7f) * (1.2f + wind * 4.2f)
                val isConifer = TerrainEngine.getBiome(node.x, node.z) == TerrainBiome.HIGHLAND || node.z < -12f || ((node.x.toInt() + node.z.toInt()) and 1) == 0
                if (enableShadows) {
                    meshes.drawMesh(shader, vpMatrix, meshes.cyl, tx = node.x + 0.35f, ty = node.y + 0.03f, tz = node.z + 0.25f, sx = 2.6f * s, sy = 0.04f, sz = 2.6f * s, r = 0.05f, g = 0.10f, b = 0.05f, alpha = 0.40f)
                }
                // Flared root + bark trunk
                meshes.drawMesh(shader, vpMatrix, meshes.cone, tx = node.x, ty = node.y + 0.45f * s, tz = node.z, sx = 1.05f * s, sy = 0.9f * s, sz = 1.05f * s, r = 0.34f, g = 0.21f, b = 0.12f, detailMode = 3f)
                meshes.drawMesh(shader, vpMatrix, meshes.cyl, tx = node.x, ty = node.y + 1.65f * s, tz = node.z, rotZDeg = sway * 0.35f, sx = 0.50f * s, sy = 3.3f * s, sz = 0.50f * s, r = 0.40f, g = 0.25f, b = 0.14f, detailMode = 3f)

                if (isConifer) {
                    // Layered alpine pine tiers
                    meshes.drawMesh(shader, vpMatrix, meshes.pineCone, tx = node.x + sway * 0.015f, ty = node.y + 2.6f * s, tz = node.z, rotYDeg = node.x * 19f, rotZDeg = sway * 0.4f, sx = 2.9f * s, sy = 2.0f * s, sz = 2.9f * s, r = 0.14f, g = 0.35f, b = 0.17f, detailMode = 1f, specStrength = wetSpec)
                    meshes.drawMesh(shader, vpMatrix, meshes.pineCone, tx = node.x + sway * 0.025f, ty = node.y + 3.6f * s, tz = node.z, rotYDeg = node.z * 23f, rotZDeg = sway * 0.5f, sx = 2.3f * s, sy = 1.9f * s, sz = 2.3f * s, r = 0.17f, g = 0.41f, b = 0.20f, detailMode = 1f, specStrength = wetSpec)
                    meshes.drawMesh(shader, vpMatrix, meshes.pineCone, tx = node.x + sway * 0.035f, ty = node.y + 4.5f * s, tz = node.z, rotZDeg = sway * 0.6f, sx = 1.55f * s, sy = 1.7f * s, sz = 1.55f * s, r = 0.21f, g = 0.48f, b = 0.23f, detailMode = 1f, specStrength = wetSpec)
                } else {
                    // Broadleaf valley oak crown
                    meshes.drawMesh(shader, vpMatrix, meshes.sphere, tx = node.x + sway * 0.02f, ty = node.y + 3.25f * s, tz = node.z, sx = 2.9f * s, sy = 2.1f * s, sz = 2.9f * s, r = 0.18f, g = 0.44f, b = 0.19f, detailMode = 1f, specStrength = wetSpec)
                    meshes.drawMesh(shader, vpMatrix, meshes.sphere, tx = node.x + 0.65f * s + sway * 0.03f, ty = node.y + 3.85f * s, tz = node.z - 0.35f * s, sx = 2.15f * s, sy = 1.85f * s, sz = 2.15f * s, r = 0.24f, g = 0.53f, b = 0.23f, detailMode = 1f, specStrength = wetSpec)
                    meshes.drawMesh(shader, vpMatrix, meshes.sphere, tx = node.x - 0.55f * s + sway * 0.04f, ty = node.y + 4.35f * s, tz = node.z + 0.4f * s, sx = 1.75f * s, sy = 1.6f * s, sz = 1.75f * s, r = 0.27f, g = 0.58f, b = 0.26f, detailMode = 1f, specStrength = wetSpec)
                }
            }
            ResourceNodeType.SHRUB, ResourceNodeType.HERB_PATCH -> {
                val sway = sin(animTime * 2.6f + node.z) * (1.4f + wind * 4f)
                val isHerb = node.type == ResourceNodeType.HERB_PATCH
                meshes.drawMesh(shader, vpMatrix, meshes.bladeTuft, tx = node.x, ty = node.y, tz = node.z, rotZDeg = sway, sx = 1.15f * s, sy = 0.95f * s, sz = 1.15f * s, r = if (isHerb) 0.18f else 0.19f, g = if (isHerb) 0.58f else 0.48f, b = if (isHerb) 0.42f else 0.20f, detailMode = 1f)
                meshes.drawMesh(shader, vpMatrix, meshes.sphere, tx = node.x + 0.25f * s, ty = node.y + 0.65f * s, tz = node.z + 0.15f * s, sx = 0.24f * s, sy = 0.24f * s, sz = 0.24f * s, r = if (isHerb) 0.45f else 0.90f, g = if (isHerb) 0.95f else 0.22f, b = if (isHerb) 0.72f else 0.34f)
            }
            ResourceNodeType.STONE_ROCK, ResourceNodeType.ORE_VEIN -> {
                meshes.drawMesh(shader, vpMatrix, meshes.rockCluster, tx = node.x, ty = node.y + 0.52f * s, tz = node.z, rotYDeg = (node.x * 37f) % 360f, sx = 1.75f * s, sy = 1.25f * s, sz = 1.55f * s, r = 0.47f, g = 0.50f, b = 0.52f, detailMode = 2f, specStrength = wetSpec + 0.12f)
                if (node.type == ResourceNodeType.ORE_VEIN) {
                    meshes.drawMesh(shader, vpMatrix, meshes.cone, tx = node.x + 0.28f * s, ty = node.y + 0.92f * s, tz = node.z, rotYDeg = 35f, rotZDeg = 22f, sx = 0.50f * s, sy = 0.65f * s, sz = 0.50f * s, r = 0.94f, g = 0.74f, b = 0.26f, emissiveR = 0.24f, emissiveG = 0.15f, emissiveB = 0.02f, specStrength = 0.85f, specPower = 36f, detailMode = 5f)
                }
            }
            ResourceNodeType.CAVE_ENTRANCE -> {
                meshes.drawMesh(shader, vpMatrix, meshes.rockCluster, tx = node.x, ty = node.y + 1.35f * s, tz = node.z, sx = 4.6f * s, sy = 3.5f * s, sz = 4.2f * s, r = 0.36f, g = 0.38f, b = 0.41f, detailMode = 2f)
                meshes.drawMesh(shader, vpMatrix, meshes.cube, tx = node.x, ty = node.y + 0.95f * s, tz = node.z + 1.55f * s, sx = 1.9f * s, sy = 2.0f * s, sz = 1.2f * s, r = 0.03f, g = 0.04f, b = 0.06f)
                // Torch beside cave entrance
                meshes.drawMesh(shader, vpMatrix, meshes.cyl, tx = node.x + 1.4f * s, ty = node.y + 0.75f, tz = node.z + 1.6f * s, sx = 0.14f, sy = 1.5f, sz = 0.14f, r = 0.36f, g = 0.22f, b = 0.12f, detailMode = 3f)
                meshes.drawMesh(shader, vpMatrix, meshes.cone, tx = node.x + 1.4f * s, ty = node.y + 1.65f, tz = node.z + 1.6f * s, sx = 0.32f, sy = 0.48f, sz = 0.32f, r = 1f, g = 0.62f, b = 0.16f, emissiveR = 0.95f, emissiveG = 0.52f, emissiveB = 0.08f)
            }
            ResourceNodeType.MANA_SHARD -> {
                val pulse = 0.45f + sin(animTime * 3.2f + node.x) * 0.22f
                meshes.drawMesh(shader, vpMatrix, meshes.rockCluster, tx = node.x, ty = node.y + 0.18f, tz = node.z, sx = 1.45f * s, sy = 0.45f, sz = 1.45f * s, r = 0.34f, g = 0.38f, b = 0.45f, detailMode = 2f)
                meshes.drawMesh(shader, vpMatrix, meshes.cone, tx = node.x, ty = node.y + 1.05f * s, tz = node.z, rotYDeg = animTime * 18f, sx = 0.72f * s, sy = 1.85f * s, sz = 0.72f * s, r = 0.28f, g = 0.84f, b = 0.98f, emissiveR = 0.14f, emissiveG = pulse, emissiveB = pulse * 1.4f, specStrength = 0.85f, specPower = 40f, detailMode = 5f)
                meshes.drawMesh(shader, vpMatrix, meshes.cone, tx = node.x + 0.36f * s, ty = node.y + 0.72f * s, tz = node.z + 0.2f * s, rotZDeg = -22f, sx = 0.42f * s, sy = 1.05f * s, sz = 0.42f * s, r = 0.45f, g = 0.68f, b = 0.98f, emissiveR = 0.15f, emissiveG = 0.34f, emissiveB = 0.76f)
            }
        }
    }

    /**
     * Draws swaying grass/fern clusters on valley/forest soil around the player, scaled by GraphicsQualityPreset.
     */
    fun drawGrassField(
        meshes: MeshLibrary,
        shader: ShaderProgram,
        vpMatrix: FloatArray,
        frustumPlanes: FloatArray,
        px: Float,
        pz: Float,
        wind: Float,
        quality: GraphicsQualityPreset,
        animTime: Float
    ) {
        val count = quality.grassClusters
        if (count <= 0) return
        val baseX = floor(px / 4f) * 4f
        val baseZ = floor(pz / 4f) * 4f
        for (i in 0 until count) {
            val angle = i * 2.39996f
            val dist = 3.5f + (i % 9) * 2.6f
            val gx = baseX + cos(angle) * dist
            val gz = baseZ + sin(angle) * dist
            val gy = TerrainEngine.getHeight(gx, gz)
            if (gy < TerrainEngine.WATER_LEVEL + 0.85f || gy > 3.2f) continue
            if (!MatrixUtils.isSphereInFrustum(frustumPlanes, gx, gy + 0.4f, gz, 1.2f)) continue
            val sway = sin(animTime * 2.8f + gx * 0.6f + gz * 0.4f) * (3.5f + wind * 8f)
            val tint = 0.85f + ((i % 4) * 0.06f)
            meshes.drawMesh(
                shader, vpMatrix, meshes.bladeTuft,
                tx = gx, ty = gy - 0.04f, tz = gz,
                rotYDeg = (i * 47f) % 360f, rotZDeg = sway,
                sx = 0.78f, sy = 0.62f, sz = 0.78f,
                r = 0.24f * tint, g = 0.56f * tint, b = 0.22f * tint,
                detailMode = 1f
            )
        }
    }

    fun drawRainStreaks(
        meshes: MeshLibrary,
        shader: ShaderProgram,
        vpMatrix: FloatArray,
        px: Float, py: Float, pz: Float,
        weather: WeatherType,
        windStrength: Float,
        quality: GraphicsQualityPreset,
        animTime: Float
    ) {
        if (weather != WeatherType.HUJAN && weather != WeatherType.BADAI_PETIR) return
        val count = if (weather == WeatherType.BADAI_PETIR) quality.rainDrops else (quality.rainDrops * 0.65f).toInt()
        for (i in 0 until count) {
            val angle = i * 2.399f
            val rad = 3f + (i % 14) * 1.4f
            val rx = px + cos(angle) * rad
            val rz = pz + sin(angle) * rad
            val fall = ((animTime * 15.5f + i * 1.7f) % 14f)
            val ry = py + 12f - fall
            meshes.drawMesh(
                shader, vpMatrix, meshes.cube,
                tx = rx, ty = ry, tz = rz, rotZDeg = windStrength * 14f,
                sx = 0.035f, sy = 0.78f, sz = 0.035f,
                r = 0.78f, g = 0.89f, b = 1f,
                emissiveR = 0.16f, emissiveG = 0.20f, emissiveB = 0.28f,
                alpha = 0.58f
            )
        }
    }

    private fun MeshLibrary.drawMesh(
        mesh: GlMesh, vpMatrix: FloatArray, shader: ShaderProgram,
        tx: Float, ty: Float, tz: Float,
        rotYDeg: Float = 0f, rotXDeg: Float = 0f, rotZDeg: Float = 0f,
        sx: Float = 1f, sy: Float = 1f, sz: Float = 1f,
        r: Float, g: Float, b: Float,
        emissiveR: Float = 0f, emissiveG: Float = 0f, emissiveB: Float = 0f,
        alpha: Float = 1f, specStrength: Float = 0.05f, detailMode: Float = 0f
    ) = drawMesh(shader, vpMatrix, mesh, tx, ty, tz, rotYDeg, rotXDeg, rotZDeg, sx, sy, sz, r, g, b, emissiveR, emissiveG, emissiveB, alpha, specStrength, 16f, detailMode)
}
