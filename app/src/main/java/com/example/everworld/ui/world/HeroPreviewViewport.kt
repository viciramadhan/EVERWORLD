package com.example.everworld.ui.world

import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.opengl.Matrix
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.example.everworld.gl.CharacterRigRenderer3D
import com.example.everworld.gl.MeshLibrary
import com.example.everworld.gl.ShaderProgram
import com.example.everworld.model.HeroProfile
import com.example.everworld.model.PlayerAnimState
import com.example.everworld.model.ResourceItem
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10

private class HeroStageRenderer : GLSurfaceView.Renderer {
    @Volatile
    var profile: HeroProfile = HeroProfile()

    @Volatile
    var equippedTool: ResourceItem? = null

    @Volatile
    var orbitYawDeg: Float = 18f

    private lateinit var shader: ShaderProgram
    private lateinit var meshes: MeshLibrary
    private val projMatrix = FloatArray(16)
    private val viewMatrix = FloatArray(16)
    private val vpMatrix = FloatArray(16)
    private var animTime = 0f

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        GLES20.glEnable(GLES20.GL_DEPTH_TEST)
        GLES20.glEnable(GLES20.GL_CULL_FACE)
        GLES20.glCullFace(GLES20.GL_BACK)
        GLES20.glEnable(GLES20.GL_BLEND)
        GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA)
        shader = ShaderProgram()
        meshes = MeshLibrary()
    }

    override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
        val w = width.coerceAtLeast(1)
        val h = height.coerceAtLeast(1)
        GLES20.glViewport(0, 0, w, h)
        Matrix.perspectiveM(projMatrix, 0, 38f, w.toFloat() / h.toFloat(), 0.25f, 40f)
    }

    override fun onDrawFrame(gl: GL10?) {
        animTime += 0.016f
        GLES20.glClearColor(0.06f, 0.09f, 0.12f, 1f)
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)

        Matrix.setLookAtM(viewMatrix, 0, 0f, 1.38f, 3.65f, 0f, 0.98f, 0f, 0f, 1f, 0f)
        Matrix.multiplyMM(vpMatrix, 0, projMatrix, 0, viewMatrix, 0)

        shader.use()
        GLES20.glUniform3f(shader.uCameraPosLoc, 0f, 1.38f, 3.65f)
        GLES20.glUniform3f(shader.uLightDirLoc, 0.55f, 0.72f, 0.55f)
        GLES20.glUniform3f(shader.uLightColorLoc, 1.02f, 0.96f, 0.88f)
        GLES20.glUniform3f(shader.uAmbientColorLoc, 0.34f, 0.38f, 0.44f)
        GLES20.glUniform3f(shader.uFogColorLoc, 0.06f, 0.09f, 0.12f)
        GLES20.glUniform1f(shader.uFogDensityLoc, 0.01f)
        GLES20.glUniform1f(shader.uTimeLoc, animTime)
        GLES20.glUniform3f(shader.uLanternPosLoc, -1.6f, 1.6f, -1.4f)
        GLES20.glUniform3f(shader.uLanternColorLoc, 0.42f, 0.72f, 0.95f)

        // Carved stone pedestal
        meshes.drawMesh(
            shader, vpMatrix, meshes.octPillar,
            tx = 0f, ty = -0.14f, tz = 0f, rotYDeg = orbitYawDeg,
            sx = 1.65f, sy = 0.28f, sz = 1.65f,
            r = 0.32f, g = 0.36f, b = 0.40f, detailMode = 2f
        )

        CharacterRigRenderer3D.drawHeroRig(
            meshes = meshes,
            shader = shader,
            vpMatrix = vpMatrix,
            x = 0f, y = 0f, z = 0f, groundY = 0f,
            facingDeg = orbitYawDeg,
            profile = profile,
            heldTool = equippedTool ?: profile.profession.starterTool,
            animState = PlayerAnimState.IDLE,
            animTime = animTime,
            showSelectionRing = false,
            enableShadows = true
        )
    }
}

@Composable
fun HeroPreviewViewport(
    profile: HeroProfile,
    equippedTool: ResourceItem? = null,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val renderer = remember { HeroStageRenderer() }
    renderer.profile = profile
    renderer.equippedTool = equippedTool

    val glView = remember {
        GLSurfaceView(context).apply {
            setEGLContextClientVersion(2)
            preserveEGLContextOnPause = true
            setRenderer(renderer)
            renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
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
            glView.onPause()
        }
    }

    Box(
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .border(1.2.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.65f), RoundedCornerShape(16.dp))
            .pointerInput(Unit) {
                detectDragGestures { change, dragAmount ->
                    change.consume()
                    renderer.orbitYawDeg = (renderer.orbitYawDeg + dragAmount.x * 0.6f) % 360f
                }
            }
    ) {
        AndroidView(factory = { glView }, modifier = Modifier.fillMaxSize())
    }
}
