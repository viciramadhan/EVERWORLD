package com.example.everworld.gl

import com.example.everworld.engine.TerrainEngine
import com.example.everworld.model.Building
import com.example.everworld.model.BuildingType
import com.example.everworld.model.ConstructionProject
import com.example.everworld.model.RoadSegment
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

object ArchitectureRenderer3D {

    fun drawRoadOrBridge(
        meshes: MeshLibrary,
        shader: ShaderProgram,
        vpMatrix: FloatArray,
        road: RoadSegment,
        isNight: Boolean,
        crystalLanterns: Boolean,
        wetSpec: Float
    ) {
        val dx = road.x2 - road.x1
        val dz = road.z2 - road.z1
        val len = hypot(dx, dz)
        if (len <= 0.2f) return
        val midX = (road.x1 + road.x2) * 0.5f
        val midZ = (road.z1 + road.z2) * 0.5f
        val yawDeg = Math.toDegrees(atan2(dx.toDouble(), dz.toDouble())).toFloat()

        if (road.isBridge) {
            val deckY = maxOf(TerrainEngine.getHeight(midX, midZ), TerrainEngine.WATER_LEVEL + 0.83f)
            // Arched stone & oak river bridge
            meshes.drawMesh(
                shader, vpMatrix, meshes.bridgeArch,
                tx = midX, ty = deckY, tz = midZ, rotYDeg = yawDeg,
                sx = road.width, sy = 1.25f, sz = len,
                r = 0.52f, g = 0.45f, b = 0.36f, detailMode = 2f, specStrength = wetSpec
            )
            // Side stone parapet walls + bridge end lanterns
            for (side in listOf(-1f, 1f)) {
                meshes.drawLocalPart(
                    shader, vpMatrix, meshes.cube,
                    midX, deckY, midZ, yawDeg,
                    lx = side * (road.width * 0.48f), ly = 0.36f, lz = 0f,
                    sx = 0.28f, sy = 0.58f, sz = len * 0.96f,
                    r = 0.47f, g = 0.48f, b = 0.50f, detailMode = 2f
                )
            }
            for (t in listOf(-0.34f, 0f, 0.34f)) {
                meshes.drawLocalPart(
                    shader, vpMatrix, meshes.cyl,
                    midX, deckY, midZ, yawDeg,
                    lx = 0f, ly = -1.25f, lz = len * t,
                    sx = 0.55f, sy = 2.6f, sz = 0.55f,
                    r = 0.38f, g = 0.39f, b = 0.41f, detailMode = 2f
                )
            }
            for (endZ in listOf(-len * 0.44f, len * 0.44f)) {
                meshes.drawLocalPart(
                    shader, vpMatrix, meshes.cyl,
                    midX, deckY, midZ, yawDeg,
                    lx = road.width * 0.48f, ly = 0.92f, lz = endZ,
                    sx = 0.18f, sy = 1.15f, sz = 0.18f,
                    r = 0.32f, g = 0.22f, b = 0.14f, detailMode = 3f
                )
                val em = if (isNight || crystalLanterns) 0.92f else 0.20f
                meshes.drawLocalPart(
                    shader, vpMatrix, meshes.sphere,
                    midX, deckY, midZ, yawDeg,
                    lx = road.width * 0.48f, ly = 1.56f, lz = endZ,
                    sx = 0.36f, sy = 0.36f, sz = 0.36f,
                    r = if (crystalLanterns) 0.45f else 1f, g = 0.88f, b = if (crystalLanterns) 1f else 0.42f,
                    emissiveR = if (crystalLanterns) 0.2f else em, emissiveG = em * 0.78f, emissiveB = if (crystalLanterns) em else em * 0.2f
                )
            }
        } else {
            val midY = TerrainEngine.getHeight(midX, midZ) + 0.05f
            meshes.drawMesh(
                shader, vpMatrix, meshes.cube,
                tx = midX, ty = midY, tz = midZ, rotYDeg = yawDeg,
                sx = road.width * 0.85f, sy = 0.08f, sz = len,
                r = 0.58f, g = 0.52f, b = 0.42f, detailMode = 2f
            )
        }
    }

    fun drawBuilding3D(
        meshes: MeshLibrary,
        shader: ShaderProgram,
        vpMatrix: FloatArray,
        bld: Building,
        isNight: Boolean,
        wetSpec: Float,
        crystalLanterns: Boolean,
        enableShadows: Boolean,
        animTime: Float
    ) {
        val rot = bld.rotationDeg
        val w = bld.type.width
        val d = bld.type.depth
        when (bld.type) {
            BuildingType.FARM -> {
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, ly = 0.10f, sx = w, sy = 0.20f, sz = d, r = 0.38f, g = 0.27f, b = 0.17f, detailMode = 1f)
                for (row in -2..2) {
                    meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, ly = 0.48f, lz = row * 0.92f, sx = w * 0.86f, sy = 0.68f, sz = 0.34f, r = 0.86f, g = 0.71f, b = 0.26f)
                }
                for (fx in listOf(-w * 0.48f, w * 0.48f)) {
                    for (fz in listOf(-d * 0.46f, 0f, d * 0.46f)) {
                        meshes.drawLocalPart(shader, vpMatrix, meshes.cyl, bld.x, bld.y, bld.z, rot, lx = fx, ly = 0.55f, lz = fz, sx = 0.14f, sy = 1.1f, sz = 0.14f, r = 0.42f, g = 0.28f, b = 0.16f, detailMode = 3f)
                    }
                }
            }
            BuildingType.DOCK -> {
                val deckY = maxOf(bld.y, TerrainEngine.WATER_LEVEL + 0.75f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, deckY, bld.z, rot, sx = w, sy = 0.30f, sz = d, r = 0.55f, g = 0.37f, b = 0.21f, detailMode = 3f)
                for ((ox, oz) in listOf(-w * 0.44f to -d * 0.42f, w * 0.44f to -d * 0.42f, -w * 0.44f to d * 0.42f, w * 0.44f to d * 0.42f)) {
                    meshes.drawLocalPart(shader, vpMatrix, meshes.cyl, bld.x, deckY, bld.z, rot, lx = ox, ly = -0.6f, lz = oz, sx = 0.32f, sy = 2.4f, sz = 0.32f, r = 0.38f, g = 0.25f, b = 0.14f, detailMode = 3f)
                }
                // Cargo crates & moored bobbing wooden boat
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, deckY, bld.z, rot, lx = -1.4f, ly = 0.42f, lz = -0.7f, sx = 0.75f, sy = 0.60f, sz = 0.75f, r = 0.52f, g = 0.35f, b = 0.19f, detailMode = 3f)
                meshes.drawMesh(
                    shader, vpMatrix, meshes.cube,
                    tx = bld.x + 3.8f, ty = TerrainEngine.WATER_LEVEL + 0.25f + sin(animTime * 2.2f) * 0.06f, tz = bld.z,
                    rotYDeg = rot, rotZDeg = sin(animTime * 1.8f) * 3f,
                    sx = 2.4f, sy = 0.55f, sz = 1.2f, r = 0.48f, g = 0.30f, b = 0.16f, detailMode = 3f
                )
            }
            BuildingType.FORGE -> {
                if (enableShadows) {
                    meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, lx = 0.2f, ly = 0.02f, lz = 0.2f, sx = w + 0.8f, sy = 0.04f, sz = d + 0.8f, r = 0.05f, g = 0.07f, b = 0.05f, alpha = 0.38f)
                }
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, ly = 1.35f, sx = w, sy = 2.7f, sz = d, r = 0.44f, g = 0.46f, b = 0.48f, detailMode = 2f, specStrength = wetSpec)
                meshes.drawLocalPart(shader, vpMatrix, meshes.roof, bld.x, bld.y, bld.z, rot, ly = 2.7f, sx = w, sy = 1.55f, sz = d, r = 0.32f, g = 0.24f, b = 0.21f, detailMode = 3f, specStrength = wetSpec)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, lx = 1.7f, ly = 3.5f, lz = -1.1f, sx = 1.15f, sy = 2.9f, sz = 1.15f, r = 0.39f, g = 0.40f, b = 0.42f, detailMode = 2f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.sphere, bld.x, bld.y, bld.z, rot, ly = 1.05f, lz = d * 0.51f, sx = 0.95f, sy = 0.75f, sz = 0.28f, r = 1f, g = 0.48f, b = 0.12f, emissiveR = 0.95f, emissiveG = 0.40f, emissiveB = 0.06f)
                // Outdoor anvil
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, lx = -1.5f, ly = 0.50f, lz = d * 0.5f + 0.8f, sx = 0.68f, sy = 0.65f, sz = 0.42f, r = 0.24f, g = 0.26f, b = 0.29f, detailMode = 5f, specStrength = 0.6f)
                drawSmokePuffs(meshes, shader, vpMatrix, bld.x + 1.4f, bld.y + 5.1f, bld.z - 1.0f, animTime)
            }
            BuildingType.LANTERN_POST -> {
                meshes.drawMesh(shader, vpMatrix, meshes.cyl, tx = bld.x, ty = bld.y + 1.6f, tz = bld.z, sx = 0.22f, sy = 3.2f, sz = 0.22f, r = 0.32f, g = 0.24f, b = 0.16f, detailMode = 3f)
                meshes.drawMesh(shader, vpMatrix, meshes.cube, tx = bld.x + 0.22f, ty = bld.y + 3.1f, tz = bld.z, sx = 0.55f, sy = 0.12f, sz = 0.12f, r = 0.28f, g = 0.20f, b = 0.14f, detailMode = 3f)
                val emR = if (crystalLanterns) 0.22f else if (isNight) 0.95f else 0.25f
                val emG = if (crystalLanterns) 0.78f else if (isNight) 0.72f else 0.18f
                val emB = if (crystalLanterns) 0.98f else if (isNight) 0.20f else 0.05f
                meshes.drawMesh(shader, vpMatrix, meshes.sphere, tx = bld.x + 0.42f, ty = bld.y + 2.95f, tz = bld.z, sx = 0.46f, sy = 0.54f, sz = 0.46f, r = if (crystalLanterns) 0.45f else 1f, g = 0.90f, b = if (crystalLanterns) 1f else 0.42f, emissiveR = emR, emissiveG = emG, emissiveB = emB)
                if (isNight || crystalLanterns) {
                    meshes.drawMesh(shader, vpMatrix, meshes.cyl, tx = bld.x, ty = bld.y + 0.05f, tz = bld.z, sx = 5.5f, sy = 0.04f, sz = 5.5f, r = if (crystalLanterns) 0.35f else 1f, g = 0.85f, b = if (crystalLanterns) 1f else 0.45f, emissiveR = emR * 0.35f, emissiveG = emG * 0.35f, emissiveB = emB * 0.35f, alpha = 0.26f)
                }
            }
            BuildingType.AETHER_SPIRE -> {
                meshes.drawMesh(shader, vpMatrix, meshes.octPillar, tx = bld.x, ty = bld.y + 0.5f, tz = bld.z, sx = 5.2f, sy = 1.0f, sz = 5.2f, r = 0.32f, g = 0.36f, b = 0.44f, detailMode = 2f)
                meshes.drawMesh(shader, vpMatrix, meshes.octPillar, tx = bld.x, ty = bld.y + 4.2f, tz = bld.z, sx = 2.6f, sy = 6.8f, sz = 2.6f, r = 0.26f, g = 0.35f, b = 0.48f, detailMode = 2f, specStrength = 0.45f)
                meshes.drawMesh(shader, vpMatrix, meshes.cone, tx = bld.x, ty = bld.y + 9.2f, tz = bld.z, sx = 3.1f, sy = 3.6f, sz = 3.1f, r = 0.32f, g = 0.85f, b = 0.98f, emissiveR = 0.16f, emissiveG = 0.52f, emissiveB = 0.85f, specStrength = 0.9f, detailMode = 5f)
                for (i in 0..2) {
                    val ang = animTime * 1.4f + i * 2.09f
                    meshes.drawMesh(shader, vpMatrix, meshes.cone, tx = bld.x + cos(ang) * 2.4f, ty = bld.y + 6.5f + sin(animTime * 2.5f + i) * 0.45f, tz = bld.z + sin(ang) * 2.4f, rotYDeg = animTime * 40f, sx = 0.45f, sy = 1.05f, sz = 0.45f, r = 0.55f, g = 0.92f, b = 1f, emissiveR = 0.25f, emissiveG = 0.65f, emissiveB = 0.95f)
                }
                meshes.drawLocalPart(
                    shader, vpMatrix, meshes.cube,
                    bld.x, bld.y, bld.z, rot,
                    lx = 1.35f, ly = 5.4f, lz = 0f,
                    localRotZDeg = sin(animTime * 3.6f + bld.x) * 8f,
                    sx = 0.95f, sy = 1.6f, sz = 0.08f,
                    r = 0.26f, g = 0.72f, b = 0.92f, emissiveR = 0.10f, emissiveG = 0.35f, emissiveB = 0.52f
                )
            }
            BuildingType.CAMPFIRE -> {
                meshes.drawMesh(shader, vpMatrix, meshes.rockCluster, tx = bld.x, ty = bld.y + 0.16f, tz = bld.z, sx = 1.5f, sy = 0.36f, sz = 1.5f, r = 0.44f, g = 0.46f, b = 0.48f, detailMode = 2f)
                meshes.drawMesh(shader, vpMatrix, meshes.cyl, tx = bld.x, ty = bld.y + 0.24f, tz = bld.z, rotYDeg = 35f, rotZDeg = 78f, sx = 0.16f, sy = 1.1f, sz = 0.16f, r = 0.36f, g = 0.22f, b = 0.12f, detailMode = 3f)
                meshes.drawMesh(shader, vpMatrix, meshes.cyl, tx = bld.x, ty = bld.y + 0.24f, tz = bld.z, rotYDeg = -45f, rotZDeg = 78f, sx = 0.16f, sy = 1.1f, sz = 0.16f, r = 0.36f, g = 0.22f, b = 0.12f, detailMode = 3f)
                val flameScale = 0.65f + sin(animTime * 12f) * 0.16f
                meshes.drawMesh(shader, vpMatrix, meshes.cone, tx = bld.x, ty = bld.y + 0.68f, tz = bld.z, rotYDeg = animTime * 60f, sx = flameScale, sy = 1.15f, sz = flameScale, r = 1f, g = 0.55f, b = 0.12f, emissiveR = 0.95f, emissiveG = 0.48f, emissiveB = 0.08f)
            }
            BuildingType.WELL -> {
                meshes.drawMesh(shader, vpMatrix, meshes.octPillar, tx = bld.x, ty = bld.y + 0.55f, tz = bld.z, sx = 2.0f, sy = 1.1f, sz = 2.0f, r = 0.54f, g = 0.57f, b = 0.60f, detailMode = 2f)
                meshes.drawMesh(shader, vpMatrix, meshes.cyl, tx = bld.x, ty = bld.y + 1.10f, tz = bld.z, sx = 1.45f, sy = 0.1f, sz = 1.45f, r = 0.18f, g = 0.48f, b = 0.60f, specStrength = 0.7f, detailMode = 4f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cyl, bld.x, bld.y, bld.z, rot, lx = -0.82f, ly = 1.55f, sx = 0.14f, sy = 1.2f, sz = 0.14f, r = 0.38f, g = 0.24f, b = 0.13f, detailMode = 3f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cyl, bld.x, bld.y, bld.z, rot, lx = 0.82f, ly = 1.55f, sx = 0.14f, sy = 1.2f, sz = 0.14f, r = 0.38f, g = 0.24f, b = 0.13f, detailMode = 3f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.roof, bld.x, bld.y, bld.z, rot, ly = 2.05f, sx = 2.15f, sy = 0.92f, sz = 2.15f, r = 0.54f, g = 0.29f, b = 0.18f, detailMode = 3f)
            }
            BuildingType.GRANARY -> {
                meshes.drawMesh(shader, vpMatrix, meshes.octPillar, tx = bld.x, ty = bld.y + 1.8f, tz = bld.z, sx = 3.8f, sy = 3.6f, sz = 3.8f, r = 0.78f, g = 0.64f, b = 0.42f, detailMode = 3f)
                meshes.drawMesh(shader, vpMatrix, meshes.cone, tx = bld.x, ty = bld.y + 4.4f, tz = bld.z, sx = 4.4f, sy = 2.0f, sz = 4.4f, r = 0.56f, g = 0.28f, b = 0.19f, detailMode = 3f)
            }
            BuildingType.GUARDHOUSE -> {
                if (enableShadows) {
                    meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, lx = 0.25f, ly = 0.02f, lz = 0.25f, sx = w + 0.8f, sy = 0.04f, sz = d + 0.8f, r = 0.05f, g = 0.08f, b = 0.05f, alpha = 0.38f)
                }
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, ly = 1.45f, sx = w, sy = 2.9f, sz = d, r = 0.52f, g = 0.55f, b = 0.58f, detailMode = 2f, specStrength = wetSpec)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, lx = 1.1f, ly = 3.9f, lz = -0.8f, sx = 2.3f, sy = 3.4f, sz = 2.3f, r = 0.47f, g = 0.51f, b = 0.55f, detailMode = 2f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cone, bld.x, bld.y, bld.z, rot, lx = 1.1f, ly = 6.3f, lz = -0.8f, sx = 2.9f, sy = 1.75f, sz = 2.9f, r = 0.22f, g = 0.33f, b = 0.46f, detailMode = 3f)
                // Watchtower door & wind-swaying heraldic banner
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, ly = 1.0f, lz = d * 0.5f + 0.05f, sx = 1.1f, sy = 1.8f, sz = 0.16f, r = 0.30f, g = 0.19f, b = 0.11f, detailMode = 3f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cyl, bld.x, bld.y, bld.z, rot, lx = 1.1f, ly = 7.45f, lz = -0.8f, sx = 0.10f, sy = 1.45f, sz = 0.10f, r = 0.64f, g = 0.68f, b = 0.72f, detailMode = 5f)
                meshes.drawLocalPart(
                    shader, vpMatrix, meshes.cube,
                    bld.x, bld.y, bld.z, rot,
                    lx = 1.65f, ly = 7.75f, lz = -0.8f,
                    localRotZDeg = sin(animTime * 3.4f + bld.x) * 9f,
                    sx = 1.05f, sy = 0.52f, sz = 0.06f,
                    r = 0.18f, g = 0.36f, b = 0.68f
                )
            }
            BuildingType.QUARRY -> {
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, ly = 0.35f, sx = w, sy = 0.7f, sz = d, r = 0.48f, g = 0.50f, b = 0.53f, detailMode = 2f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, lx = -1.5f, ly = 1.2f, sx = 1.4f, sy = 1.6f, sz = 1.4f, r = 0.65f, g = 0.50f, b = 0.32f, detailMode = 3f)
            }
            else -> {
                // Detailed half-timbered medieval house, inn, market, workshop, cabin, storage shed
                val wallH = 2.25f + (bld.level - 1) * 1.1f
                val hasOverhang = bld.type == BuildingType.INN || bld.type == BuildingType.MARKET || bld.level >= 2
                val upperW = if (hasOverhang) w + 0.42f else w
                val upperD = if (hasOverhang) d + 0.42f else d

                if (enableShadows) {
                    meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, lx = 0.3f, ly = 0.02f, lz = 0.3f, sx = w + 1.0f, sy = 0.04f, sz = d + 1.0f, r = 0.05f, g = 0.08f, b = 0.05f, alpha = 0.38f)
                }

                // 1. Stone masonry foundation plinth + front stone steps
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, ly = 0.32f, sx = w + 0.35f, sy = 0.64f, sz = d + 0.35f, r = 0.45f, g = 0.47f, b = 0.50f, detailMode = 2f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, ly = 0.16f, lz = d * 0.5f + 0.35f, sx = 1.35f, sy = 0.32f, sz = 0.55f, r = 0.48f, g = 0.50f, b = 0.52f, detailMode = 2f)

                // 2. Main plaster / timber walls (lower & cantilevered upper story)
                val (wr, wg, wb) = when (bld.type) {
                    BuildingType.WORKSHOP, BuildingType.STORAGE_SHED -> Triple(0.68f, 0.51f, 0.35f)
                    BuildingType.MARKET -> Triple(0.86f, 0.80f, 0.68f)
                    BuildingType.INN -> Triple(0.84f, 0.77f, 0.65f)
                    else -> Triple(0.88f, 0.83f, 0.73f)
                }
                val wallDetail = if (bld.type == BuildingType.WORKSHOP || bld.type == BuildingType.STORAGE_SHED) 3f else 0f
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, ly = 0.64f + wallH * 0.5f, sx = upperW, sy = wallH, sz = upperD, r = wr, g = wg, b = wb, detailMode = wallDetail, specStrength = wetSpec)

                // 3. Exposed dark oak half-timbered corner posts, horizontal lintel & diagonal braces
                val beamR = 0.30f; val beamG = 0.20f; val beamB = 0.12f
                val hx = upperW * 0.49f; val hz = upperD * 0.49f
                for ((ox, oz) in listOf(-hx to hz, hx to hz, -hx to -hz, hx to -hz)) {
                    meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, lx = ox, ly = 0.64f + wallH * 0.5f, lz = oz, sx = 0.22f, sy = wallH + 0.06f, sz = 0.22f, r = beamR, g = beamG, b = beamB, detailMode = 3f)
                }
                // Mid-wall horizontal timber belt
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, ly = 0.64f + wallH * 0.52f, sx = upperW + 0.10f, sy = 0.18f, sz = upperD + 0.10f, r = beamR, g = beamG, b = beamB, detailMode = 3f)
                // Diagonal front timber braces
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, lx = -upperW * 0.30f, ly = 0.64f + wallH * 0.76f, lz = upperD * 0.5f + 0.02f, localRotZDeg = 38f, sx = 0.14f, sy = wallH * 0.52f, sz = 0.12f, r = beamR, g = beamG, b = beamB, detailMode = 3f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, lx = upperW * 0.30f, ly = 0.64f + wallH * 0.76f, lz = upperD * 0.5f + 0.02f, localRotZDeg = -38f, sx = 0.14f, sy = wallH * 0.52f, sz = 0.12f, r = beamR, g = beamG, b = beamB, detailMode = 3f)

                // 4. Shingled gable roof + ridge beam
                val (rr, rg, rb) = when {
                    bld.needsRepair -> Triple(0.40f, 0.31f, 0.27f)
                    bld.isRepaired -> Triple(0.64f, 0.29f, 0.20f)
                    bld.type == BuildingType.MARKET -> Triple(0.68f, 0.22f, 0.28f)
                    bld.type == BuildingType.INN -> Triple(0.28f, 0.34f, 0.42f)
                    else -> Triple(0.32f, 0.29f, 0.27f) // Slate charcoal-brown medieval shingles
                }
                meshes.drawLocalPart(shader, vpMatrix, meshes.roof, bld.x, bld.y, bld.z, rot, ly = 0.64f + wallH, sx = upperW, sy = 1.75f, sz = upperD, r = rr, g = rg, b = rb, detailMode = 3f, specStrength = wetSpec)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, ly = 0.64f + wallH + 1.73f, sx = 0.22f, sy = 0.18f, sz = upperD * 1.18f, r = beamR, g = beamG, b = beamB, detailMode = 3f)

                // 5. Stone chimney + smoke
                if (bld.type == BuildingType.STARTER_HOUSE || bld.type == BuildingType.WORKSHOP || bld.type == BuildingType.PLAYER_CABIN || bld.type == BuildingType.INN) {
                    meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, lx = upperW * 0.26f, ly = 0.64f + wallH + 1.15f, lz = -upperD * 0.22f, sx = 0.68f, sy = 1.9f, sz = 0.68f, r = 0.45f, g = 0.46f, b = 0.48f, detailMode = 2f)
                    val rad = Math.toRadians(rot.toDouble()).toFloat()
                    val sxOff = upperW * 0.26f * cos(rad) - upperD * 0.22f * sin(rad)
                    val szOff = -upperW * 0.26f * sin(rad) - upperD * 0.22f * cos(rad)
                    drawSmokePuffs(meshes, shader, vpMatrix, bld.x + sxOff, bld.y + 0.64f + wallH + 2.25f, bld.z + szOff, animTime)
                }

                // 6. Recessed Oak Door with Stone Arch Trim + Glowing Mullion Windows + Flower Box
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, ly = 1.25f, lz = upperD * 0.5f + 0.04f, sx = 0.96f, sy = 1.62f, sz = 0.14f, r = 0.30f, g = 0.18f, b = 0.09f, detailMode = 3f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, ly = 2.12f, lz = upperD * 0.5f + 0.08f, sx = 1.24f, sy = 0.20f, sz = 0.22f, r = 0.47f, g = 0.49f, b = 0.52f, detailMode = 2f)
                val winEm = if (isNight) 0.88f else 0.04f
                for (wx in listOf(-upperW * 0.28f, upperW * 0.28f)) {
                    meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, lx = wx, ly = 1.65f, lz = upperD * 0.5f + 0.04f, sx = 0.76f, sy = 0.76f, sz = 0.12f, r = if (isNight) 1f else 0.30f, g = if (isNight) 0.84f else 0.46f, b = if (isNight) 0.44f else 0.56f, emissiveR = winEm, emissiveG = winEm * 0.74f, emissiveB = winEm * 0.30f, specStrength = 0.55f)
                    // Timber shutter / window frame
                    meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, lx = wx, ly = 1.20f, lz = upperD * 0.5f + 0.10f, sx = 0.88f, sy = 0.16f, sz = 0.20f, r = beamR, g = beamG, b = beamB, detailMode = 3f)
                    // Colorful meadow flowers in window planter
                    meshes.drawLocalPart(shader, vpMatrix, meshes.sphere, bld.x, bld.y, bld.z, rot, lx = wx, ly = 1.32f, lz = upperD * 0.5f + 0.12f, sx = 0.48f, sy = 0.22f, sz = 0.22f, r = 0.22f, g = 0.55f, b = 0.22f)
                }

                // 7. Market Awning / Inn Signboard & Wind-Swaying Cloth Banner + Exterior Barrels
                if (bld.type == BuildingType.MARKET || bld.type == BuildingType.INN) {
                    meshes.drawLocalPart(shader, vpMatrix, meshes.cube, bld.x, bld.y, bld.z, rot, ly = 2.08f, lz = upperD * 0.5f + 0.55f, localRotXDeg = 22f, sx = upperW * 0.72f, sy = 0.10f, sz = 1.15f, r = if (bld.type == BuildingType.MARKET) 0.76f else 0.32f, g = if (bld.type == BuildingType.MARKET) 0.26f else 0.46f, b = 0.24f, detailMode = 0f)
                    meshes.drawLocalPart(shader, vpMatrix, meshes.cyl, bld.x, bld.y, bld.z, rot, lx = upperW * 0.38f, ly = 0.42f, lz = upperD * 0.5f + 0.38f, sx = 0.46f, sy = 0.68f, sz = 0.46f, r = 0.46f, g = 0.29f, b = 0.16f, detailMode = 3f)
                    meshes.drawLocalPart(
                        shader, vpMatrix, meshes.cube,
                        bld.x, bld.y, bld.z, rot,
                        lx = -upperW * 0.40f, ly = 2.45f, lz = upperD * 0.5f + 0.22f,
                        localRotZDeg = sin(animTime * 3.1f + bld.x) * 7f,
                        sx = 0.46f, sy = 0.92f, sz = 0.06f,
                        r = if (bld.type == BuildingType.MARKET) 0.85f else 0.78f,
                        g = if (bld.type == BuildingType.MARKET) 0.64f else 0.58f,
                        b = 0.24f
                    )
                }
            }
        }
    }

    fun drawConstructionSite3D(
        meshes: MeshLibrary,
        shader: ShaderProgram,
        vpMatrix: FloatArray,
        proj: ConstructionProject
    ) {
        val w = proj.buildingType.width
        val d = proj.buildingType.depth
        meshes.drawMesh(shader, vpMatrix, meshes.cube, tx = proj.x, ty = proj.y + 0.22f, tz = proj.z, sx = w, sy = 0.44f, sz = d, r = 0.52f, g = 0.55f, b = 0.58f, detailMode = 2f)
        val h = 2.9f * proj.progress.coerceAtLeast(0.22f)
        for ((ox, oz) in listOf(-w * 0.45f to d * 0.45f, w * 0.45f to d * 0.45f, -w * 0.45f to -d * 0.45f, w * 0.45f to -d * 0.45f)) {
            meshes.drawMesh(shader, vpMatrix, meshes.cube, tx = proj.x + ox, ty = proj.y + h * 0.5f, tz = proj.z + oz, sx = 0.25f, sy = h, sz = 0.25f, r = 0.60f, g = 0.41f, b = 0.20f, detailMode = 3f)
        }
        if (proj.progress >= 0.25f) {
            val wallRatio = ((proj.progress - 0.25f) / 0.75f).coerceIn(0.1f, 1f)
            meshes.drawMesh(shader, vpMatrix, meshes.cube, tx = proj.x, ty = proj.y + 0.44f + wallRatio * 1.1f, tz = proj.z, sx = w * 0.92f, sy = wallRatio * 2.2f, sz = d * 0.92f, r = 0.76f, g = 0.64f, b = 0.46f, detailMode = 3f)
        }
    }

    private fun drawSmokePuffs(
        meshes: MeshLibrary,
        shader: ShaderProgram,
        vpMatrix: FloatArray,
        cx: Float,
        baseY: Float,
        cz: Float,
        animTime: Float
    ) {
        for (i in 0 until 3) {
            val phase = (animTime * 0.42f + i * 0.33f) % 1f
            val py = baseY + phase * 2.7f
            val px = cx + sin(animTime + i) * 0.28f * phase
            val size = 0.32f + phase * 0.46f
            meshes.drawMesh(shader, vpMatrix, meshes.sphere, tx = px, ty = py, tz = cz, sx = size, sy = size * 0.8f, sz = size, r = 0.78f, g = 0.80f, b = 0.83f, alpha = (1f - phase) * 0.42f)
        }
    }
}
