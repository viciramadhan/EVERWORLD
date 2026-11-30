package com.example.everworld.ui.world

import android.opengl.GLSurfaceView
import android.os.Handler
import android.os.Looper
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.example.everworld.gl.Everworld3DRenderer
import com.example.everworld.gl.MarkerKind
import com.example.everworld.gl.MatrixUtils
import com.example.everworld.gl.ProjectedMarker
import com.example.everworld.model.EverworldUiState
import com.example.everworld.model.WorldSelection
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.hypot
import kotlin.math.roundToInt

@Composable
fun World3DViewport(
    state: EverworldUiState,
    cameraYawRad: Float,
    cameraResetTrigger: Int = 0,
    onCameraOrbit: (deltaYaw: Float, deltaPitch: Float, zoomScale: Float) -> Unit,
    onSelectTarget: (WorldSelection) -> Unit,
    onTelemetry: (fps: Int, visibleBuildings: Int) -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val mainHandler = remember { Handler(Looper.getMainLooper()) }
    val lastUiSyncMs = remember { AtomicLong(0L) }
    val lastTelemetryMs = remember { AtomicLong(0L) }

    var projectedMarkers by remember { mutableStateOf<List<ProjectedMarker>>(emptyList()) }
    var lastVpMatrix by remember { mutableStateOf(FloatArray(16)) }
    var viewportSize by remember { mutableStateOf(1 to 1) }

    val renderer = remember {
        Everworld3DRenderer { markers, vp, w, h, fps, visBld ->
            val now = android.os.SystemClock.uptimeMillis()
            if (now - lastUiSyncMs.get() >= 32L) {
                lastUiSyncMs.set(now)
                mainHandler.post {
                    projectedMarkers = markers
                    lastVpMatrix = vp
                    viewportSize = w to h
                    if (now - lastTelemetryMs.get() >= 1000L) {
                        lastTelemetryMs.set(now)
                        onTelemetry(fps, visBld)
                    }
                }
            }
        }
    }

    renderer.latestState = state
    renderer.cameraYawRad = cameraYawRad

    val glView = remember {
        GLSurfaceView(context).apply {
            setEGLContextClientVersion(2)
            preserveEGLContextOnPause = true
            setRenderer(renderer)
            renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
        }
    }

    LaunchedEffect(cameraResetTrigger) {
        if (cameraResetTrigger > 0) {
            renderer.resetCameraView()
        }
    }

    DisposableEffect(lifecycleOwner, glView) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> glView.onResume()
                Lifecycle.Event.ON_PAUSE -> glView.onPause()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            mainHandler.removeCallbacksAndMessages(null)
            glView.onPause()
            renderer.shutdown()
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .pointerInput(state.cameraSensitivity) {
                detectTransformGestures { _, pan, zoom, _ ->
                    val sens = state.cameraSensitivity.coerceIn(0.4f, 2.2f)
                    val dYaw = -pan.x * 0.0055f * sens
                    val dPitch = pan.y * 0.0045f * sens
                    onCameraOrbit(dYaw, dPitch, zoom)
                    renderer.cameraPitchRad = (renderer.cameraPitchRad + dPitch).coerceIn(0.18f, 1.15f)
                    if (zoom != 1f) {
                        renderer.cameraDistance = (renderer.cameraDistance / zoom).coerceIn(6.5f, 30f)
                    }
                }
            }
            .pointerInput(state.npcs, state.buildings, state.resourceNodes) {
                detectTapGestures { tap ->
                    val (w, h) = viewportSize
                    val wF = w.toFloat()
                    val hF = h.toFloat()

                    var bestSelection: WorldSelection? = null
                    var bestDist = 76f

                    state.npcs.forEach { npc ->
                        MatrixUtils.projectToScreen(npc.x, npc.y + 1.1f, npc.z, lastVpMatrix, wF, hF)?.let { (sx, sy) ->
                            val d = hypot(sx - tap.x, sy - tap.y)
                            if (d < bestDist) {
                                bestDist = d
                                bestSelection = WorldSelection.SelectedNpc(npc.id)
                            }
                        }
                    }

                    state.buildings.forEach { bld ->
                        MatrixUtils.projectToScreen(bld.x, bld.y + 1.5f, bld.z, lastVpMatrix, wF, hF)?.let { (sx, sy) ->
                            val d = hypot(sx - tap.x, sy - tap.y)
                            if (d < bestDist + 24f) {
                                bestDist = d
                                bestSelection = WorldSelection.SelectedBuilding(bld.id)
                            }
                        }
                    }

                    if (bestSelection == null) {
                        state.resourceNodes.filter { it.remaining > 0 }.forEach { node ->
                            MatrixUtils.projectToScreen(node.x, node.y + 1.2f, node.z, lastVpMatrix, wF, hF)?.let { (sx, sy) ->
                                val d = hypot(sx - tap.x, sy - tap.y)
                                if (d < bestDist) {
                                    bestDist = d
                                    bestSelection = WorldSelection.SelectedNode(node.id)
                                }
                            }
                        }
                    }

                    bestSelection?.let(onSelectTarget)
                }
            }
    ) {
        AndroidView(
            factory = { glView },
            modifier = Modifier.fillMaxSize()
        )

        projectedMarkers.forEach { marker ->
            if (marker.sx in 20f..(viewportSize.first - 20f) && marker.sy in 40f..(viewportSize.second - 40f)) {
                val (bg, border) = when (marker.kind) {
                    MarkerKind.VILLAGE -> Color(0xCC121E17) to Color(0xFFE6B655)
                    MarkerKind.BUILDING_ALERT -> Color(0xCCF59E0B) to Color(0xFFFFE5B4)
                    MarkerKind.CONSTRUCTION -> Color(0xDD1A2C22) to Color(0xFF56C27D)
                    MarkerKind.NPC -> Color(0xAA0E1713) to Color.Transparent
                }
                Box(
                    modifier = Modifier
                        .offset { IntOffset((marker.sx - 64).roundToInt(), (marker.sy - 16).roundToInt()) }
                        .background(bg, RoundedCornerShape(12.dp))
                        .then(
                            if (border != Color.Transparent) Modifier.border(1.dp, border, RoundedCornerShape(12.dp))
                            else Modifier
                        )
                        .clickable {
                            when (marker.kind) {
                                MarkerKind.NPC -> onSelectTarget(WorldSelection.SelectedNpc(marker.id))
                                MarkerKind.BUILDING_ALERT -> onSelectTarget(WorldSelection.SelectedBuilding(marker.id))
                                else -> Unit
                            }
                        }
                        .padding(horizontal = 8.dp, vertical = 3.dp)
                ) {
                    Text(
                        text = marker.label,
                        fontSize = if (marker.kind == MarkerKind.NPC) 10.sp else 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                }
            }
        }
    }
}
