package com.example.everworld.gl

import android.opengl.GLES20

class ShaderProgram {
    val programId: Int

    val uMvpMatrixLoc: Int
    val uModelMatrixLoc: Int
    val uCameraPosLoc: Int
    val uLightDirLoc: Int
    val uLightColorLoc: Int
    val uAmbientColorLoc: Int
    val uFogColorLoc: Int
    val uFogDensityLoc: Int
    val uTintColorLoc: Int
    val uEmissiveLoc: Int
    val uAlphaLoc: Int
    val uSpecStrengthLoc: Int
    val uSpecPowerLoc: Int
    val uDetailModeLoc: Int
    val uTimeLoc: Int
    val uLanternPosLoc: Int
    val uLanternColorLoc: Int

    val aPositionLoc: Int
    val aNormalLoc: Int
    val aColorLoc: Int

    init {
        val vertexSrc = """
            uniform mat4 uMVPMatrix;
            uniform mat4 uModelMatrix;
            attribute vec3 aPosition;
            attribute vec3 aNormal;
            attribute vec4 aColor;
            varying vec3 vWorldPos;
            varying vec3 vWorldNormal;
            varying vec4 vColor;
            void main() {
                vec4 wp = uModelMatrix * vec4(aPosition, 1.0);
                vWorldPos = wp.xyz;
                vWorldNormal = normalize(mat3(uModelMatrix) * aNormal);
                vColor = aColor;
                gl_Position = uMVPMatrix * vec4(aPosition, 1.0);
            }
        """.trimIndent()

        val fragmentSrc = """
            precision mediump float;
            uniform vec3 uCameraPos;
            uniform vec3 uLightDir;
            uniform vec3 uLightColor;
            uniform vec3 uAmbientColor;
            uniform vec3 uFogColor;
            uniform float uFogDensity;
            uniform vec3 uTintColor;
            uniform vec3 uEmissive;
            uniform float uAlpha;
            uniform float uSpecStrength;
            uniform float uSpecPower;
            uniform float uDetailMode;
            uniform float uTime;
            uniform vec3 uLanternPos;
            uniform vec3 uLanternColor;
            varying vec3 vWorldPos;
            varying vec3 vWorldNormal;
            varying vec4 vColor;

            float hashNoise(vec2 p) {
                return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
            }

            float valueNoise(vec2 p) {
                vec2 i = floor(p);
                vec2 f = fract(p);
                f = f * f * (3.0 - 2.0 * f);
                float a = hashNoise(i);
                float b = hashNoise(i + vec2(1.0, 0.0));
                float c = hashNoise(i + vec2(0.0, 1.0));
                float d = hashNoise(i + vec2(1.0, 1.0));
                return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
            }

            vec3 acesFilmic(vec3 x) {
                return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
            }

            void main() {
                vec3 N = normalize(vWorldNormal);
                vec3 L = normalize(uLightDir);
                vec3 V = normalize(uCameraPos - vWorldPos);
                vec3 H = normalize(L + V);

                float detailMod = 1.0;
                float aoFactor = 1.0;
                float localSpec = uSpecStrength;

                if (uDetailMode > 0.5 && uDetailMode < 1.5) {
                    // Terrain: organic grass grain + rock strata striations on steep cliffs
                    float n1 = valueNoise(vWorldPos.xz * 0.85);
                    float n2 = valueNoise(vWorldPos.xz * 3.4);
                    float slopeFactor = 1.0 - clamp(N.y, 0.0, 1.0);
                    float strata = sin(vWorldPos.y * 4.8 + n1 * 3.0) * 0.10 * slopeFactor;
                    detailMod = 0.90 + n1 * 0.14 + n2 * 0.08 + strata;
                    aoFactor = mix(1.0, 0.84, slopeFactor * 0.7);
                } else if (uDetailMode >= 1.5 && uDetailMode < 2.5) {
                    // Stone masonry / rock wall mortar + weathered blocks
                    float row = floor(vWorldPos.y * 3.0);
                    float col = floor((vWorldPos.x + vWorldPos.z) * 1.65 + mod(row, 2.0) * 0.5);
                    float mortar = step(0.89, fract(vWorldPos.y * 3.0)) + step(0.91, fract((vWorldPos.x + vWorldPos.z) * 1.65 + mod(row, 2.0) * 0.5));
                    float blockShade = (hashNoise(vec2(col, row)) - 0.5) * 0.16;
                    float microGrain = (valueNoise(vWorldPos.xz * 4.5 + vWorldPos.y) - 0.5) * 0.08;
                    detailMod = 1.0 + blockShade + microGrain - clamp(mortar, 0.0, 1.0) * 0.22;
                    aoFactor = 1.0 - clamp(mortar, 0.0, 1.0) * 0.18;
                } else if (uDetailMode >= 2.5 && uDetailMode < 3.5) {
                    // Timber planks & roof shingle courses
                    float grain = sin(vWorldPos.y * 8.5 + sin(vWorldPos.x * 2.8 + vWorldPos.z * 2.8) * 1.4) * 0.08;
                    float shingle = step(0.85, fract(vWorldPos.y * 4.2)) * (1.0 - abs(N.y)) * 0.16;
                    detailMod = 1.0 + grain - shingle;
                } else if (uDetailMode >= 3.5 && uDetailMode < 4.5) {
                    // Dual-ripple Fresnel sky-reflected water with shallow foam
                    float w1 = sin(vWorldPos.x * 1.35 + uTime * 2.1) * cos(vWorldPos.z * 1.15 - uTime * 1.7);
                    float w2 = cos(vWorldPos.x * 2.7 - vWorldPos.z * 2.1 + uTime * 2.9) * 0.45;
                    N = normalize(vec3((w1 + w2) * 0.15, 1.0, (sin(vWorldPos.z * 1.6 + uTime * 2.0) + w2) * 0.15));
                    detailMod = 0.96 + (w1 + w2) * 0.10;
                    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
                    localSpec = max(uSpecStrength, 0.45 + fresnel * 0.55);
                } else if (uDetailMode >= 4.5) {
                    // Forged metal / armor fresnel sheen
                    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.5);
                    float brushed = (valueNoise(vWorldPos.xz * 7.0 + vWorldPos.y * 5.0) - 0.5) * 0.08;
                    detailMod = 1.0 + brushed;
                    localSpec = max(uSpecStrength, 0.50 + fresnel * 0.42);
                }

                float ndotl = max(dot(N, L), 0.0);
                float hemi = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
                vec3 skyAmbient = uAmbientColor * 1.20;
                vec3 groundAmbient = uAmbientColor * vec3(0.55, 0.58, 0.50);
                vec3 ambient = mix(groundAmbient, skyAmbient, hemi) * aoFactor;

                float spec = pow(max(dot(N, H), 0.0), max(uSpecPower, 2.0)) * localSpec;
                float rim = pow(1.0 - max(dot(N, V), 0.0), 3.2) * 0.16 * max(L.y, 0.15);

                // Warm dynamic point light from nearby lantern / campfire
                vec3 lanternContrib = vec3(0.0);
                if (dot(uLanternColor, uLanternColor) > 0.001) {
                    vec3 toLight = uLanternPos - vWorldPos;
                    float dLight = length(toLight);
                    float atten = 1.0 / (1.0 + 0.09 * dLight + 0.045 * dLight * dLight);
                    float lndotl = max(dot(N, normalize(toLight + vec3(0.0001))), 0.25);
                    lanternContrib = uLanternColor * (atten * lndotl * 1.35);
                }

                vec3 baseRgb = vColor.rgb * uTintColor * detailMod;
                vec3 litRgb = baseRgb * (ambient + uLightColor * ndotl * 0.96 + lanternContrib)
                    + uLightColor * (spec + rim)
                    + uEmissive;

                // Filmic tone compression before atmospheric fog
                litRgb = mix(litRgb, acesFilmic(litRgb * 1.12), 0.55);

                float dist = length(vWorldPos - uCameraPos);
                float heightAtten = exp(-max(vWorldPos.y - 2.0, 0.0) * 0.035);
                float fogFactor = clamp(1.0 - exp(-pow(dist * uFogDensity * heightAtten, 1.65)), 0.0, 1.0);
                vec3 finalRgb = mix(litRgb, uFogColor, fogFactor);
                gl_FragColor = vec4(finalRgb, vColor.a * uAlpha);
            }
        """.trimIndent()

        val vs = compileShader(GLES20.GL_VERTEX_SHADER, vertexSrc)
        val fs = compileShader(GLES20.GL_FRAGMENT_SHADER, fragmentSrc)
        programId = GLES20.glCreateProgram().also { prog ->
            GLES20.glAttachShader(prog, vs)
            GLES20.glAttachShader(prog, fs)
            GLES20.glLinkProgram(prog)
        }
        GLES20.glDeleteShader(vs)
        GLES20.glDeleteShader(fs)

        uMvpMatrixLoc = GLES20.glGetUniformLocation(programId, "uMVPMatrix")
        uModelMatrixLoc = GLES20.glGetUniformLocation(programId, "uModelMatrix")
        uCameraPosLoc = GLES20.glGetUniformLocation(programId, "uCameraPos")
        uLightDirLoc = GLES20.glGetUniformLocation(programId, "uLightDir")
        uLightColorLoc = GLES20.glGetUniformLocation(programId, "uLightColor")
        uAmbientColorLoc = GLES20.glGetUniformLocation(programId, "uAmbientColor")
        uFogColorLoc = GLES20.glGetUniformLocation(programId, "uFogColor")
        uFogDensityLoc = GLES20.glGetUniformLocation(programId, "uFogDensity")
        uTintColorLoc = GLES20.glGetUniformLocation(programId, "uTintColor")
        uEmissiveLoc = GLES20.glGetUniformLocation(programId, "uEmissive")
        uAlphaLoc = GLES20.glGetUniformLocation(programId, "uAlpha")
        uSpecStrengthLoc = GLES20.glGetUniformLocation(programId, "uSpecStrength")
        uSpecPowerLoc = GLES20.glGetUniformLocation(programId, "uSpecPower")
        uDetailModeLoc = GLES20.glGetUniformLocation(programId, "uDetailMode")
        uTimeLoc = GLES20.glGetUniformLocation(programId, "uTime")
        uLanternPosLoc = GLES20.glGetUniformLocation(programId, "uLanternPos")
        uLanternColorLoc = GLES20.glGetUniformLocation(programId, "uLanternColor")

        aPositionLoc = GLES20.glGetAttribLocation(programId, "aPosition")
        aNormalLoc = GLES20.glGetAttribLocation(programId, "aNormal")
        aColorLoc = GLES20.glGetAttribLocation(programId, "aColor")
    }

    fun use() {
        GLES20.glUseProgram(programId)
    }

    private fun compileShader(type: Int, source: String): Int {
        val shader = GLES20.glCreateShader(type)
        GLES20.glShaderSource(shader, source)
        GLES20.glCompileShader(shader)
        return shader
    }
}
