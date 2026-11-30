package com.example.everworld.gl

import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.opengl.Matrix
import com.example.everworld.engine.PerformanceProfiler
import com.example.everworld.engine.TerrainEngine
import com.example.everworld.model.BuildingType
import com.example.everworld.model.EverworldUiState
import com.example.everworld.model.GameFlowStage
import com.example.everworld.model.GraphicsQualityPreset
import com.example.everworld.model.WeatherType
import com.example.everworld.model.WorldEvolutionEra
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

data class ProjectedMarker(
    val id: String,
    val label: String,
    val sx: Float,
    val sy: Float,
    val kind: MarkerKind
)

enum class MarkerKind {
    VILLAGE, NPC, BUILDING_ALERT, CONSTRUCTION
}

class Everworld3DRenderer(
    private val onFrameTelemetry: (List<ProjectedMarker>, FloatArray, Int, Int, Int, Int) -> Unit
) : GLSurfaceView.Renderer {

    @Volatile
    var latestState: EverworldUiState = EverworldUiState()

    @Volatile
    var cameraYawRad: Float = 1.15f

    @Volatile
    var cameraPitchRad: Float = 0.40f

    @Volatile
    var cameraDistance: Float = 13.5f

    private val profiler = PerformanceProfiler()

    private lateinit var shader: ShaderProgram
    private lateinit var meshes: MeshLibrary

    private var terrainMesh: GlMesh? = null
    private var terrainCenterX: Float = Float.NaN
    private var terrainCenterZ: Float = Float.NaN
    private var terrainPreset: GraphicsQualityPreset? = null

    private val terrainExecutor = Executors.newSingleThreadExecutor()
    private val terrainBuildInFlight = AtomicBoolean(false)
    private val pendingTerrainData = AtomicReference<RawMeshData?>(null)

    private val projMatrix = FloatArray(16)
    private val viewMatrix = FloatArray(16)
    private val vpMatrix = FloatArray(16)
    private val frustumPlanes = FloatArray(24)

    private var smoothCamX = Float.NaN
    private var smoothCamY = Float.NaN
    private var smoothCamZ = Float.NaN
    private var smoothTargetX = Float.NaN
    private var smoothTargetY = Float.NaN
    private var smoothTargetZ = Float.NaN

    private var viewportW = 1
    private var viewportH = 1
    private var animTime = 0f

    fun resetCameraView() {
        cameraPitchRad = 0.40f
        cameraDistance = 13.5f
    }

    fun shutdown() {
        terrainExecutor.shutdownNow()
    }

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        GLES20.glEnable(GLES20.GL_DEPTH_TEST)
        GLES20.glEnable(GLES20.GL_CULL_FACE)
        GLES20.glCullFace(GLES20.GL_BACK)
        GLES20.glEnable(GLES20.GL_BLEND)
        GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA)

        shader = ShaderProgram()
        meshes = MeshLibrary()
        terrainMesh = null
        terrainCenterX = Float.NaN
        terrainCenterZ = Float.NaN
    }

    override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
        viewportW = width.coerceAtLeast(1)
        viewportH = height.coerceAtLeast(1)
        GLES20.glViewport(0, 0, viewportW, viewportH)
        val aspect = viewportW.toFloat() / viewportH.toFloat()
        Matrix.perspectiveM(projMatrix, 0, 50f, aspect, 0.35f, 185f)
    }

    override fun onDrawFrame(gl: GL10?) {
        animTime += 0.016f
        val fps = profiler.recordFrame()
        val state = latestState
        val quality = state.graphicsQuality
        val p = state.player

        // Double-buffered async terrain mesh rebuild
        pendingTerrainData.getAndSet(null)?.let { raw ->
            terrainMesh?.dispose()
            terrainMesh = GlMesh(raw.vertices)
        }
        val needsTerrainRebuild = terrainMesh == null ||
            terrainPreset != quality ||
            hypot(p.x - terrainCenterX, p.z - terrainCenterZ) > 10f
        if (needsTerrainRebuild && terrainBuildInFlight.compareAndSet(false, true)) {
            val snapX = p.x
            val snapZ = p.z
            val roads = state.roads
            terrainCenterX = snapX
            terrainCenterZ = snapZ
            terrainPreset = quality
            if (terrainMesh == null) {
                // Synchronous first-frame terrain build so frame 1 is never empty
                val raw = Terrain3DMeshBuilder.buildTerrainMeshData(snapX, snapZ, roads, quality.terrainRadius, quality.terrainStep)
                terrainMesh = GlMesh(raw.vertices)
                terrainBuildInFlight.set(false)
            } else {
                terrainExecutor.execute {
                    try {
                        val raw = Terrain3DMeshBuilder.buildTerrainMeshData(snapX, snapZ, roads, quality.terrainRadius, quality.terrainStep)
                        pendingTerrainData.set(raw)
                    } finally {
                        terrainBuildInFlight.set(false)
                    }
                }
            }
        }

        val daylight = state.time.daylightFactor
        val h = state.time.minuteOfDay / 60f
        val sunAngle = ((h - 6f) / 12f) * PI.toFloat()
        val sunX = cos(sunAngle)
        val sunY = sin(sunAngle).coerceAtLeast(0.18f)
        val sunZ = 0.35f

        val (skyR, skyG, skyB) = computeSkyColor(h, state.weather, state.lightningFlashAlpha)
        GLES20.glClearColor(skyR, skyG, skyB, 1f)
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)

        val inGame = state.flowStage == GameFlowStage.IN_GAME
        val desiredTargetX = if (inGame) p.x else TerrainEngine.VILLAGE_CENTER_X
        val desiredTargetZ = if (inGame) p.z else TerrainEngine.VILLAGE_CENTER_Z
        val desiredTargetY = (if (inGame) p.y else TerrainEngine.getHeight(desiredTargetX, desiredTargetZ)) + 1.38f

        if (smoothTargetX.isNaN()) {
            smoothTargetX = desiredTargetX; smoothTargetY = desiredTargetY; smoothTargetZ = desiredTargetZ
        } else {
            smoothTargetX = MatrixUtils.lerp(smoothTargetX, desiredTargetX, 0.22f)
            smoothTargetY = MatrixUtils.lerp(smoothTargetY, desiredTargetY, 0.22f)
            smoothTargetZ = MatrixUtils.lerp(smoothTargetZ, desiredTargetZ, 0.22f)
        }

        val effectiveYaw = if (inGame) cameraYawRad else cameraYawRad + animTime * 0.13f
        val effectiveDist = if (inGame) cameraDistance else 21.5f
        val shoulder = if (inGame) 0.52f else 0f

        val rawCamPos = MatrixUtils.computeCameraPosition(
            smoothTargetX, smoothTargetY, smoothTargetZ,
            effectiveYaw, cameraPitchRad, effectiveDist, shoulder
        )
        val safeCamPos = MatrixUtils.resolveCameraCollision(
            smoothTargetX, smoothTargetY, smoothTargetZ, rawCamPos, state.buildings
        )
        if (smoothCamX.isNaN()) {
            smoothCamX = safeCamPos[0]; smoothCamY = safeCamPos[1]; smoothCamZ = safeCamPos[2]
        } else {
            smoothCamX = MatrixUtils.lerp(smoothCamX, safeCamPos[0], 0.24f)
            smoothCamY = MatrixUtils.lerp(smoothCamY, safeCamPos[1], 0.24f)
            smoothCamZ = MatrixUtils.lerp(smoothCamZ, safeCamPos[2], 0.24f)
        }

        Matrix.setLookAtM(
            viewMatrix, 0,
            smoothCamX, smoothCamY, smoothCamZ,
            smoothTargetX, smoothTargetY, smoothTargetZ,
            0f, 1f, 0f
        )
        Matrix.multiplyMM(vpMatrix, 0, projMatrix, 0, viewMatrix, 0)
        MatrixUtils.extractFrustumPlanes(vpMatrix, frustumPlanes)

        shader.use()
        GLES20.glUniform3f(shader.uCameraPosLoc, smoothCamX, smoothCamY, smoothCamZ)
        GLES20.glUniform3f(shader.uLightDirLoc, sunX, sunY, sunZ)
        GLES20.glUniform1f(shader.uTimeLoc, animTime)

        val lightStrength = 0.28f + daylight * 0.80f
        val warmSunset = if (h in 16.5f..19.5f || h in 5.5f..7.5f) 0.24f else 0f
        GLES20.glUniform3f(
            shader.uLightColorLoc,
            (lightStrength + warmSunset).coerceAtMost(1.12f),
            lightStrength * 0.96f,
            lightStrength * (if (daylight < 0.35f) 1.25f else 0.90f)
        )
        GLES20.glUniform3f(
            shader.uAmbientColorLoc,
            0.22f + daylight * 0.26f,
            0.25f + daylight * 0.28f,
            0.30f + daylight * 0.24f
        )
        GLES20.glUniform3f(shader.uFogColorLoc, skyR, skyG, skyB)
        val fogDensity = when (state.weather) {
            WeatherType.KABUT -> 0.023f
            WeatherType.BADAI_PETIR -> 0.017f
            WeatherType.HUJAN -> 0.013f
            WeatherType.CERAH -> 0.0078f
        }
        GLES20.glUniform1f(shader.uFogDensityLoc, fogDensity)

        val isNight = daylight < 0.58f
        val crystalLanterns = "tech_crystal_lanterns" in state.unlockedTechIds
        // Nearest lantern / campfire / forge / aether spire point light
        if (quality.enableDynamicLights && (isNight || crystalLanterns)) {
            val lightSource = state.buildings
                .filter {
                    it.type in listOf(
                        BuildingType.LANTERN_POST,
                        BuildingType.CAMPFIRE,
                        BuildingType.FORGE,
                        BuildingType.AETHER_SPIRE
                    )
                }
                .minByOrNull { hypot(it.x - p.x, it.z - p.z) }
            if (lightSource != null && hypot(lightSource.x - p.x, lightSource.z - p.z) < 28f) {
                GLES20.glUniform3f(shader.uLanternPosLoc, lightSource.x, lightSource.y + 2.2f, lightSource.z)
                if (crystalLanterns && (lightSource.type == BuildingType.LANTERN_POST || lightSource.type == BuildingType.AETHER_SPIRE)) {
                    GLES20.glUniform3f(shader.uLanternColorLoc, 0.35f, 0.82f, 1.0f)
                } else {
                    GLES20.glUniform3f(shader.uLanternColorLoc, 1.0f, 0.68f, 0.28f)
                }
            } else {
                GLES20.glUniform3f(shader.uLanternColorLoc, 0f, 0f, 0f)
            }
        } else {
            GLES20.glUniform3f(shader.uLanternColorLoc, 0f, 0f, 0f)
        }

        val rainWetSpec = if (state.weather == WeatherType.HUJAN || state.weather == WeatherType.BADAI_PETIR) 0.28f else 0.05f

        // 1. Sky orb & Clouds
        EnvironmentRenderer3D.drawSkyAndClouds(
            meshes, shader, vpMatrix,
            p.x, p.y, p.z, sunX, sunAngle, sunZ, daylight, state.weather, quality, animTime
        )

        // 2. Terrain Mesh
        terrainMesh?.let { mesh ->
            Matrix.setIdentityM(meshes.modelMatrix, 0)
            meshes.drawCurrentMesh(shader, vpMatrix, mesh, 1f, 1f, 1f, specStrength = rainWetSpec, specPower = 18f, detailMode = 1f)
        }

        // 3. Natural Cliff Stone Arch & Animated Cascading Waterfall
        EnvironmentRenderer3D.drawCliffLandmarks(
            meshes, shader, vpMatrix, frustumPlanes, p.x, p.z, rainWetSpec, animTime
        )

        // 4. Roads & Arched River Bridges
        state.roads.forEach { road ->
            val mx = (road.x1 + road.x2) * 0.5f
            val mz = (road.z1 + road.z2) * 0.5f
            if (hypot(mx - p.x, mz - p.z) < quality.buildingRange + 8f) {
                ArchitectureRenderer3D.drawRoadOrBridge(meshes, shader, vpMatrix, road, isNight, crystalLanterns, rainWetSpec)
            }
        }

        // 5. Swaying Grass Field & Resource Nodes (Trees, Rocks, Caves, Mana Shards)
        EnvironmentRenderer3D.drawGrassField(
            meshes, shader, vpMatrix, frustumPlanes, p.x, p.z, state.windStrength, quality, animTime
        )
        state.resourceNodes.forEach { node ->
            if (node.remaining > 0 &&
                hypot(node.x - p.x, node.z - p.z) < quality.buildingRange &&
                MatrixUtils.isSphereInFrustum(frustumPlanes, node.x, node.y + 2.2f, node.z, 3.8f * node.scale)
            ) {
                EnvironmentRenderer3D.drawResourceNode3D(
                    meshes, shader, vpMatrix, node, state.windStrength, rainWetSpec, quality.enableShadowDisks, animTime
                )
            }
        }

        // 6. Village Plaza, Buildings & Active AI Construction
        if (state.evolutionEra != WorldEvolutionEra.SMALL_VILLAGE) {
            val plazaRadius = if (state.evolutionEra == WorldEvolutionEra.THRIVING_CITY) 13.5f else 9.0f
            val wellY = TerrainEngine.getHeight(TerrainEngine.VILLAGE_CENTER_X, TerrainEngine.VILLAGE_CENTER_Z)
            meshes.drawMesh(
                shader, vpMatrix, meshes.cyl,
                tx = TerrainEngine.VILLAGE_CENTER_X, ty = wellY + 0.04f, tz = TerrainEngine.VILLAGE_CENTER_Z,
                sx = plazaRadius, sy = 0.08f, sz = plazaRadius,
                r = 0.62f, g = 0.60f, b = 0.56f, detailMode = 2f
            )
        }
        var visibleBldCount = 0
        state.buildings.forEach { bld ->
            if (hypot(bld.x - p.x, bld.z - p.z) < quality.buildingRange &&
                MatrixUtils.isSphereInFrustum(frustumPlanes, bld.x, bld.y + 2f, bld.z, 6.5f)
            ) {
                visibleBldCount++
                ArchitectureRenderer3D.drawBuilding3D(
                    meshes, shader, vpMatrix, bld, isNight, rainWetSpec, crystalLanterns, quality.enableShadowDisks, animTime
                )
            }
        }
        state.architect.activeProject?.let { proj ->
            ArchitectureRenderer3D.drawConstructionSite3D(meshes, shader, vpMatrix, proj)
        }

        // 7. Player Placement Hologram & Map Waypoint Light Pillar
        val placement = state.placementType
        if (placement != null) {
            val px = p.x + cos(p.facingAngle) * 4.0f
            val pz = p.z + sin(p.facingAngle) * 4.0f
            val py = TerrainEngine.getHeight(px, pz)
            val valid = TerrainEngine.isValidBuildSite(px, pz, placement.width, placement.depth, state.buildings, state.resourceNodes)
            meshes.drawMesh(
                shader, vpMatrix, meshes.cube,
                tx = px, ty = py + 1.2f, tz = pz, rotYDeg = state.placementRotationDeg,
                sx = placement.width, sy = 2.4f, sz = placement.depth,
                r = if (valid) 0.25f else 0.90f, g = if (valid) 0.90f else 0.25f, b = 0.35f,
                emissiveR = if (valid) 0.1f else 0.35f, emissiveG = if (valid) 0.35f else 0.05f, emissiveB = 0.1f,
                alpha = 0.55f
            )
        }
        state.mapWaypoint?.let { (wx, wz) ->
            val wy = TerrainEngine.getHeight(wx, wz)
            meshes.drawMesh(
                shader, vpMatrix, meshes.cyl,
                tx = wx, ty = wy + 9f, tz = wz,
                sx = 0.72f + sin(animTime * 4f) * 0.12f, sy = 18f, sz = 0.72f + sin(animTime * 4f) * 0.12f,
                r = 0.95f, g = 0.80f, b = 0.28f,
                emissiveR = 0.8f, emissiveG = 0.6f, emissiveB = 0.15f,
                alpha = 0.48f
            )
        }

        // 8. Autonomous NPCs, Wildlife & Hero
        state.npcs.forEach { npc ->
            if (hypot(npc.x - p.x, npc.z - p.z) < quality.npcRange &&
                MatrixUtils.isSphereInFrustum(frustumPlanes, npc.x, npc.y + 1.0f, npc.z, 2.2f)
            ) {
                CharacterRigRenderer3D.drawNpc3D(
                    meshes, shader, vpMatrix, npc, state.roads, isNight, quality.enableShadowDisks, animTime
                )
            }
        }
        state.wildlife.forEach { w ->
            if (hypot(w.x - p.x, w.z - p.z) < quality.npcRange &&
                MatrixUtils.isSphereInFrustum(frustumPlanes, w.x, w.y + 0.8f, w.z, 2.0f)
            ) {
                CharacterRigRenderer3D.drawWildlife3D(meshes, shader, vpMatrix, w, animTime)
            }
        }
        if (inGame) {
            CharacterRigRenderer3D.drawHero3D(meshes, shader, vpMatrix, state, animTime)
        }

        // 9. Translucent Specular 3D Water Plane & Weather Streaks
        GLES20.glDepthMask(false)
        val waveBob = sin(animTime * 2.1f) * 0.03f
        meshes.drawMesh(
            shader, vpMatrix, meshes.water,
            tx = p.x, ty = TerrainEngine.WATER_LEVEL + waveBob, tz = p.z,
            r = 1f, g = 1f, b = 1f,
            emissiveR = 0.02f, emissiveG = 0.06f, emissiveB = 0.09f,
            alpha = 0.78f, specStrength = 0.68f, specPower = 48f, detailMode = 4f
        )
        EnvironmentRenderer3D.drawRainStreaks(
            meshes, shader, vpMatrix, p.x, p.y, p.z, state.weather, state.windStrength, quality, animTime
        )
        GLES20.glDepthMask(true)

        // 10. Projected 3D Markers
        val markers = mutableListOf<ProjectedMarker>()
        val wF = viewportW.toFloat()
        val hF = viewportH.toFloat()

        state.regions.forEach { reg ->
            if (hypot(reg.centerX - p.x, reg.centerZ - p.z) < 62f) {
                val regY = TerrainEngine.getHeight(reg.centerX, reg.centerZ) + 6.5f
                val pop = state.npcs.count { it.homeRegionId == reg.id }
                MatrixUtils.projectToScreen(reg.centerX, regY, reg.centerZ, vpMatrix, wF, hF)?.let { (sx, sy) ->
                    markers += ProjectedMarker(reg.id, "${reg.name.uppercase()} • $pop Warga", sx, sy, MarkerKind.VILLAGE)
                }
            }
        }
        state.npcs.forEach { npc ->
            if (hypot(npc.x - p.x, npc.z - p.z) < 28f) {
                MatrixUtils.projectToScreen(npc.x, npc.y + 2.35f, npc.z, vpMatrix, wF, hF)?.let { (sx, sy) ->
                    markers += ProjectedMarker(npc.id, "${npc.name} (${npc.occupation.displayName})", sx, sy, MarkerKind.NPC)
                }
            }
        }
        state.buildings.filter { it.needsRepair && hypot(it.x - p.x, it.z - p.z) < 35f }.forEach { bld ->
            MatrixUtils.projectToScreen(bld.x, bld.y + 4.4f, bld.z, vpMatrix, wF, hF)?.let { (sx, sy) ->
                markers += ProjectedMarker(bld.id, "${bld.name} • Butuh Perbaikan", sx, sy, MarkerKind.BUILDING_ALERT)
            }
        }
        state.architect.activeProject?.let { proj ->
            val pct = (proj.progress * 100).toInt()
            MatrixUtils.projectToScreen(proj.x, proj.y + 4.2f, proj.z, vpMatrix, wF, hF)?.let { (sx, sy) ->
                markers += ProjectedMarker(proj.id, "${proj.targetName} ($pct%)", sx, sy, MarkerKind.CONSTRUCTION)
            }
        }

        onFrameTelemetry(markers, vpMatrix.copyOf(), viewportW, viewportH, fps, visibleBldCount)
    }

    private fun computeSkyColor(hour: Float, weather: WeatherType, flashAlpha: Float): Triple<Float, Float, Float> {
        var r: Float
        var g: Float
        var b: Float
        when {
            hour < 5.5f || hour >= 20.5f -> { r = 0.04f; g = 0.08f; b = 0.16f }
            hour < 7.5f -> {
                val t = (hour - 5.5f) / 2f
                r = 0.04f + t * 0.56f; g = 0.08f + t * 0.46f; b = 0.16f + t * 0.58f
            }
            hour < 17f -> { r = 0.34f; g = 0.65f; b = 0.88f }
            else -> {
                val t = ((hour - 17f) / 3.5f).coerceIn(0f, 1f)
                r = 0.34f + (1f - t) * 0.34f - t * 0.24f
                g = 0.65f - t * 0.48f
                b = 0.88f - t * 0.64f
            }
        }
        if (weather == WeatherType.HUJAN || weather == WeatherType.BADAI_PETIR) {
            r *= 0.68f; g *= 0.72f; b *= 0.78f
        } else if (weather == WeatherType.KABUT) {
            r = r * 0.5f + 0.38f; g = g * 0.5f + 0.41f; b = b * 0.5f + 0.43f
        }
        if (flashAlpha > 0.01f) {
            r = (r + flashAlpha).coerceAtMost(1f)
            g = (g + flashAlpha).coerceAtMost(1f)
            b = (b + flashAlpha).coerceAtMost(1f)
        }
        return Triple(r, g, b)
    }
}
