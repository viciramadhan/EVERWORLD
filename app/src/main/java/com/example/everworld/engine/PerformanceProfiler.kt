package com.example.everworld.engine

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.util.concurrent.Semaphore
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin

class PerformanceProfiler {
    private var frameCount = 0
    private var windowStartMs = System.currentTimeMillis()
    var lastFps: Int = 60
        private set

    fun recordFrame(): Int {
        frameCount++
        val now = System.currentTimeMillis()
        val elapsed = now - windowStartMs
        if (elapsed >= 1000L) {
            lastFps = ((frameCount * 1000f) / elapsed.coerceAtLeast(1L)).toInt().coerceIn(1, 120)
            frameCount = 0
            windowStartMs = now
        }
        return lastFps
    }
}

/**
 * Self-contained procedural PCM audio synthesizer for tactile game feedback
 * (jump, gather, craft, build, trade, footsteps, UI) without external audio asset files.
 * Uses OnPlaybackPositionUpdateListener and a bounded semaphore to avoid pool exhaustion.
 */
class AudioAmbienceEngine {
    @Volatile
    var isMuted: Boolean = false

    private val scope = CoroutineScope(Dispatchers.Default)
    private val trackPermits = Semaphore(4)
    private var lastStepMs: Long = 0L

    fun playJump() = playTone(freqStart = 280f, freqEnd = 520f, durationMs = 110, gain = 0.22f)
    fun playGather() = playTone(freqStart = 190f, freqEnd = 130f, durationMs = 95, gain = 0.22f)
    fun playSuccess() = playTone(freqStart = 520f, freqEnd = 780f, durationMs = 160, gain = 0.20f)
    fun playCoin() = playTone(freqStart = 880f, freqEnd = 1180f, durationMs = 130, gain = 0.18f)
    fun playUiClick() = playTone(freqStart = 640f, freqEnd = 720f, durationMs = 45, gain = 0.10f)

    fun playFootstep(surface: String) {
        val now = System.currentTimeMillis()
        if (now - lastStepMs < 320L) return
        lastStepMs = now
        when (surface) {
            "water" -> playTone(freqStart = 220f, freqEnd = 140f, durationMs = 70, gain = 0.12f)
            "wood" -> playTone(freqStart = 160f, freqEnd = 115f, durationMs = 50, gain = 0.12f)
            "stone" -> playTone(freqStart = 260f, freqEnd = 190f, durationMs = 45, gain = 0.11f)
            else -> playTone(freqStart = 135f, freqEnd = 95f, durationMs = 48, gain = 0.08f)
        }
    }

    private fun playTone(freqStart: Float, freqEnd: Float, durationMs: Int, gain: Float) {
        if (isMuted || !trackPermits.tryAcquire()) return
        scope.launch {
            var track: AudioTrack? = null
            var listenerAttached = false
            try {
                val sampleRate = 22050
                val numSamples = ((sampleRate * durationMs) / 1000).coerceAtLeast(256)
                val samples = ShortArray(numSamples)
                var phase = 0.0
                for (i in 0 until numSamples) {
                    val t = i.toFloat() / numSamples
                    val freq = freqStart + (freqEnd - freqStart) * t
                    phase += 2.0 * PI * freq / sampleRate
                    val envelope = exp(-t * 3.8f) * gain
                    samples[i] = (sin(phase) * envelope * Short.MAX_VALUE).toInt().toShort()
                }
                val bufBytes = numSamples * 2
                track = AudioTrack.Builder()
                    .setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_GAME)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build()
                    )
                    .setAudioFormat(
                        AudioFormat.Builder()
                            .setSampleRate(sampleRate)
                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                            .build()
                    )
                    .setBufferSizeInBytes(bufBytes)
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .build()
                track.write(samples, 0, numSamples)
                track.notificationMarkerPosition = numSamples - 1
                track.setPlaybackPositionUpdateListener(object : AudioTrack.OnPlaybackPositionUpdateListener {
                    override fun onMarkerReached(t: AudioTrack?) {
                        runCatching { t?.release() }
                        trackPermits.release()
                    }
                    override fun onPeriodicNotification(t: AudioTrack?) = Unit
                })
                listenerAttached = true
                track.play()
            } catch (_: Exception) {
                runCatching { track?.release() }
                if (!listenerAttached) trackPermits.release()
            }
        }
    }
}
