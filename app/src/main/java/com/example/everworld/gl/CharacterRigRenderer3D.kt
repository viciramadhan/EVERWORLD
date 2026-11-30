package com.example.everworld.gl

import com.example.everworld.engine.TerrainEngine
import com.example.everworld.model.EverworldUiState
import com.example.everworld.model.HeroAttireStyle
import com.example.everworld.model.HeroBodyBuild
import com.example.everworld.model.HeroFacePreset
import com.example.everworld.model.HeroGender
import com.example.everworld.model.HeroHairStyle
import com.example.everworld.model.HeroProfile
import com.example.everworld.model.NpcAccessory
import com.example.everworld.model.NpcEntity
import com.example.everworld.model.Occupation
import com.example.everworld.model.PlayerAnimState
import com.example.everworld.model.ResourceItem
import com.example.everworld.model.WildlifeEntity
import com.example.everworld.model.WildlifeKind
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

object CharacterRigRenderer3D {

    fun drawHero3D(
        meshes: MeshLibrary,
        shader: ShaderProgram,
        vpMatrix: FloatArray,
        state: EverworldUiState,
        animTime: Float
    ) {
        val p = state.player
        val prof = p.profile
        val yawDeg = Math.toDegrees(p.facingAngle.toDouble()).toFloat()
        val groundY = TerrainEngine.getSurfaceHeight(p.x, p.z, state.roads)

        drawHeroRig(
            meshes = meshes,
            shader = shader,
            vpMatrix = vpMatrix,
            x = p.x,
            y = p.y,
            z = p.z,
            groundY = groundY,
            facingDeg = 90f - yawDeg,
            profile = prof,
            heldTool = p.equippedTool,
            animState = p.animState,
            animTime = animTime,
            showSelectionRing = true,
            enableShadows = state.graphicsQuality.enableShadowDisks
        )
    }

    fun drawHeroRig(
        meshes: MeshLibrary,
        shader: ShaderProgram,
        vpMatrix: FloatArray,
        x: Float,
        y: Float,
        z: Float,
        groundY: Float,
        facingDeg: Float,
        profile: HeroProfile,
        heldTool: ResourceItem?,
        animState: PlayerAnimState,
        animTime: Float,
        showSelectionRing: Boolean,
        enableShadows: Boolean
    ) {
        val skin = profile.skinToneHex
        val cloak = profile.cloakColorHex
        val hair = profile.hairColorHex
        val eye = profile.eyeColorHex

        drawArticulatedHumanoid(
            meshes = meshes,
            shader = shader,
            vpMatrix = vpMatrix,
            x = x, y = y, z = z, groundY = groundY,
            facingDeg = facingDeg,
            skinR = ((skin shr 16) and 0xFF) / 255f,
            skinG = ((skin shr 8) and 0xFF) / 255f,
            skinB = (skin and 0xFF) / 255f,
            tunicR = ((cloak shr 16) and 0xFF) / 255f,
            tunicG = ((cloak shr 8) and 0xFF) / 255f,
            tunicB = (cloak and 0xFF) / 255f,
            accentR = 0.85f, accentG = 0.68f, accentB = 0.36f,
            hairR = ((hair shr 16) and 0xFF) / 255f,
            hairG = ((hair shr 8) and 0xFF) / 255f,
            hairB = (hair and 0xFF) / 255f,
            eyeR = ((eye shr 16) and 0xFF) / 255f,
            eyeG = ((eye shr 8) and 0xFF) / 255f,
            eyeB = (eye and 0xFF) / 255f,
            bodyBuild = profile.bodyBuild,
            gender = profile.gender,
            attireStyle = profile.attireStyle,
            hairStyle = profile.hairStyle,
            facePreset = profile.facePreset,
            accessory = NpcAccessory.NONE,
            heldTool = heldTool,
            animState = animState,
            animTime = animTime,
            isHero = true,
            isNight = false,
            showSelectionRing = showSelectionRing,
            enableShadows = enableShadows
        )
    }

    fun drawNpc3D(
        meshes: MeshLibrary,
        shader: ShaderProgram,
        vpMatrix: FloatArray,
        npc: NpcEntity,
        roads: List<com.example.everworld.model.RoadSegment>,
        isNight: Boolean,
        enableShadows: Boolean,
        animTime: Float
    ) {
        val dx = npc.targetX - npc.x
        val dz = npc.targetZ - npc.z
        val moving = hypot(dx, dz) > 0.8f
        val facingDeg = npc.facingDeg
        val isBuildingActive = npc.occupation == Occupation.BUILDER && npc.currentAction.startsWith("Membangun") && !moving
        val anim = when {
            isBuildingActive -> PlayerAnimState.GATHER
            moving -> PlayerAnimState.WALK
            else -> PlayerAnimState.IDLE
        }
        val heldTool = when (npc.occupation) {
            Occupation.WOODCUTTER, Occupation.BUILDER -> ResourceItem.WOOD_AXE
            Occupation.MINER -> ResourceItem.STONE_PICK
            Occupation.BLACKSMITH -> ResourceItem.IRON_TOOLS
            else -> null
        }
        val skin = npc.appearance.skinColorHex
        val pri = npc.appearance.outfitPrimaryHex
        val acc = npc.appearance.outfitAccentHex
        val hair = npc.appearance.hairColorHex
        val groundY = TerrainEngine.getSurfaceHeight(npc.x, npc.z, roads)

        drawArticulatedHumanoid(
            meshes = meshes,
            shader = shader,
            vpMatrix = vpMatrix,
            x = npc.x, y = npc.y, z = npc.z, groundY = groundY,
            facingDeg = facingDeg,
            skinR = ((skin shr 16) and 0xFF) / 255f,
            skinG = ((skin shr 8) and 0xFF) / 255f,
            skinB = (skin and 0xFF) / 255f,
            tunicR = ((pri shr 16) and 0xFF) / 255f,
            tunicG = ((pri shr 8) and 0xFF) / 255f,
            tunicB = (pri and 0xFF) / 255f,
            accentR = ((acc shr 16) and 0xFF) / 255f,
            accentG = ((acc shr 8) and 0xFF) / 255f,
            accentB = (acc and 0xFF) / 255f,
            hairR = ((hair shr 16) and 0xFF) / 255f,
            hairG = ((hair shr 8) and 0xFF) / 255f,
            hairB = (hair and 0xFF) / 255f,
            eyeR = 0.14f, eyeG = 0.16f, eyeB = 0.20f,
            bodyBuild = HeroBodyBuild.BALANCED,
            gender = HeroGender.NEUTRAL,
            attireStyle = HeroAttireStyle.TRAVELER,
            hairStyle = HeroHairStyle.SHORT_CROP,
            facePreset = HeroFacePreset.RESOLUTE,
            accessory = npc.appearance.accessory,
            heldTool = heldTool,
            animState = anim,
            animTime = animTime + npc.x * 0.37f,
            isHero = false,
            isNight = isNight,
            showSelectionRing = false,
            enableShadows = enableShadows
        )
    }

    private fun drawArticulatedHumanoid(
        meshes: MeshLibrary,
        shader: ShaderProgram,
        vpMatrix: FloatArray,
        x: Float, y: Float, z: Float, groundY: Float,
        facingDeg: Float,
        skinR: Float, skinG: Float, skinB: Float,
        tunicR: Float, tunicG: Float, tunicB: Float,
        accentR: Float, accentG: Float, accentB: Float,
        hairR: Float, hairG: Float, hairB: Float,
        eyeR: Float, eyeG: Float, eyeB: Float,
        bodyBuild: HeroBodyBuild,
        gender: HeroGender,
        attireStyle: HeroAttireStyle,
        hairStyle: HeroHairStyle,
        facePreset: HeroFacePreset,
        accessory: NpcAccessory,
        heldTool: ResourceItem?,
        animState: PlayerAnimState,
        animTime: Float,
        isHero: Boolean,
        isNight: Boolean,
        showSelectionRing: Boolean,
        enableShadows: Boolean
    ) {
        val wScale = bodyBuild.widthScale * (if (gender == HeroGender.FEMALE) 0.92f else 1.0f)
        val hScale = bodyBuild.heightScale

        // Procedural animation curves per PlayerAnimState
        val isCrouch = animState == PlayerAnimState.CROUCH
        val freq = when (animState) {
            PlayerAnimState.RUN -> 12.5f
            PlayerAnimState.WALK -> 7.8f
            PlayerAnimState.CROUCH -> 4.8f
            PlayerAnimState.SWIM -> 6.5f
            PlayerAnimState.GATHER -> 16f
            else -> 2.1f
        }
        val phase = animTime * freq
        val legSwing = when (animState) {
            PlayerAnimState.WALK -> sin(phase) * 28f
            PlayerAnimState.RUN -> sin(phase) * 46f
            PlayerAnimState.CROUCH -> -32f + sin(phase) * 10f
            PlayerAnimState.JUMP -> 22f
            PlayerAnimState.FALL -> -18f
            PlayerAnimState.LAND -> 14f
            PlayerAnimState.SWIM -> sin(phase) * 24f
            else -> 0f
        }
        val armSwing = when (animState) {
            PlayerAnimState.GATHER -> -65f + sin(phase) * 48f
            PlayerAnimState.SWIM -> 70f + cos(phase) * 32f
            PlayerAnimState.FALL -> 125f
            PlayerAnimState.JUMP -> 45f
            PlayerAnimState.CROUCH -> -16f + sin(phase) * 8f
            else -> -legSwing * 0.85f
        }
        val breathBob = when (animState) {
            PlayerAnimState.IDLE -> sin(animTime * 2.2f) * 0.018f
            PlayerAnimState.RUN -> abs(sin(phase)) * 0.06f
            PlayerAnimState.WALK -> abs(sin(phase)) * 0.03f
            PlayerAnimState.CROUCH -> abs(sin(phase)) * 0.015f
            PlayerAnimState.LAND -> -0.10f
            else -> 0f
        }
        val leanForward = when (animState) {
            PlayerAnimState.RUN -> 14f
            PlayerAnimState.WALK -> 5f
            PlayerAnimState.CROUCH -> 24f
            PlayerAnimState.SWIM -> 32f
            PlayerAnimState.LAND -> 10f
            else -> 0f
        }

        // Contact shadow & hero subtle ring
        if (enableShadows) {
            meshes.drawMesh(shader, vpMatrix, meshes.cyl, tx = x, ty = groundY + 0.03f, tz = z, sx = 0.82f * wScale, sy = 0.03f, sz = 0.82f * wScale, r = 0.04f, g = 0.07f, b = 0.04f, alpha = 0.42f)
        }
        if (showSelectionRing) {
            meshes.drawMesh(shader, vpMatrix, meshes.cyl, tx = x, ty = groundY + 0.04f, tz = z, sx = 1.12f, sy = 0.04f, sz = 1.12f, r = 0.88f, g = 0.70f, b = 0.34f, emissiveR = 0.22f, emissiveG = 0.16f, emissiveB = 0.04f, alpha = 0.62f)
        }

        val rootY = y + breathBob * hScale - (if (isCrouch) 0.24f * hScale else 0f)

        // Articulated Legs (upper trousers + leather/iron boots)
        for (side in listOf(-1f, 1f)) {
            val swing = if (isCrouch) {
                if (side < 0f) legSwing else -32f - sin(phase) * 10f
            } else {
                if (side < 0f) legSwing else -legSwing
            }
            // Thigh
            meshes.drawLocalPart(
                shader, vpMatrix, meshes.cyl,
                x, rootY + 0.72f * hScale, z, facingDeg,
                lx = side * 0.14f * wScale, ly = -0.18f * hScale,
                localRotXDeg = swing,
                sx = 0.17f * wScale, sy = 0.38f * hScale, sz = 0.18f * wScale,
                r = 0.23f, g = 0.20f, b = 0.18f
            )
            // Knee-high booted shin
            val bootYOff = if (isCrouch) -0.44f * hScale else -0.52f * hScale
            val kneeZ = -sin(Math.toRadians(swing.toDouble())).toFloat() * 0.22f
            val shinRot = if (isCrouch) 52f + swing * 0.4f else swing * 0.75f
            meshes.drawLocalPart(
                shader, vpMatrix, meshes.cyl,
                x, rootY + 0.72f * hScale, z, facingDeg,
                lx = side * 0.14f * wScale, ly = bootYOff, lz = kneeZ,
                localRotXDeg = shinRot,
                sx = 0.16f * wScale, sy = 0.38f * hScale, sz = 0.19f * wScale,
                r = if (attireStyle == HeroAttireStyle.MILITIA_CHAIN) 0.38f else 0.28f,
                g = if (attireStyle == HeroAttireStyle.MILITIA_CHAIN) 0.40f else 0.19f,
                b = if (attireStyle == HeroAttireStyle.MILITIA_CHAIN) 0.44f else 0.13f,
                detailMode = if (attireStyle.accentMetal) 5f else 0f
            )
        }

        // Pelvis & Layered Torso / Leather Vest / Chainmail / Arcane Robe
        val torsoY = rootY + 1.06f * hScale
        meshes.drawLocalPart(
            shader, vpMatrix, meshes.cube,
            x, torsoY, z, facingDeg,
            localRotXDeg = leanForward,
            sx = 0.50f * wScale, sy = 0.64f * hScale, sz = 0.29f * wScale,
            r = tunicR, g = tunicG, b = tunicB
        )
        // Outer cuirass / leather vest / chain vest
        if (isHero && attireStyle != HeroAttireStyle.TRAVELER) {
            val vestR = when (attireStyle) {
                HeroAttireStyle.RANGER_LEATHER -> 0.34f
                HeroAttireStyle.MILITIA_CHAIN -> 0.48f
                HeroAttireStyle.ARCANE_ROBE -> tunicR * 0.72f
                HeroAttireStyle.TRAVELER -> tunicR
            }
            val vestG = when (attireStyle) {
                HeroAttireStyle.RANGER_LEATHER -> 0.22f
                HeroAttireStyle.MILITIA_CHAIN -> 0.51f
                HeroAttireStyle.ARCANE_ROBE -> tunicG * 0.72f
                HeroAttireStyle.TRAVELER -> tunicG
            }
            val vestB = when (attireStyle) {
                HeroAttireStyle.RANGER_LEATHER -> 0.15f
                HeroAttireStyle.MILITIA_CHAIN -> 0.56f
                HeroAttireStyle.ARCANE_ROBE -> tunicB * 0.85f
                HeroAttireStyle.TRAVELER -> tunicB
            }
            meshes.drawLocalPart(
                shader, vpMatrix, meshes.cube,
                x, torsoY + 0.04f * hScale, z, facingDeg,
                localRotXDeg = leanForward,
                sx = 0.53f * wScale, sy = 0.48f * hScale, sz = 0.32f * wScale,
                r = vestR, g = vestG, b = vestB,
                detailMode = if (attireStyle == HeroAttireStyle.MILITIA_CHAIN) 5f else 0f,
                specStrength = if (attireStyle.accentMetal) 0.45f else 0.10f
            )
            // Shoulder pauldrons
            for (side in listOf(-1f, 1f)) {
                meshes.drawLocalPart(
                    shader, vpMatrix, meshes.sphere,
                    x, torsoY + 0.26f * hScale, z, facingDeg,
                    lx = side * 0.32f * wScale,
                    sx = 0.24f * wScale, sy = 0.18f * hScale, sz = 0.26f * wScale,
                    r = vestR * 1.15f, g = vestG * 1.15f, b = vestB * 1.15f,
                    detailMode = if (attireStyle == HeroAttireStyle.MILITIA_CHAIN) 5f else 0f
                )
            }
        }
        // Leather Belt & Buckle
        meshes.drawLocalPart(
            shader, vpMatrix, meshes.cube,
            x, rootY + 0.84f * hScale, z, facingDeg,
            sx = 0.53f * wScale, sy = 0.12f * hScale, sz = 0.31f * wScale,
            r = 0.26f, g = 0.17f, b = 0.10f
        )
        meshes.drawLocalPart(
            shader, vpMatrix, meshes.cube,
            x, rootY + 0.84f * hScale, z, facingDeg,
            lz = 0.16f * wScale,
            sx = 0.12f, sy = 0.11f, sz = 0.04f,
            r = accentR, g = accentG, b = accentB, detailMode = 5f
        )

        // Hero Backpack & Tapered Flowing Cape
        if (isHero) {
            meshes.drawLocalPart(
                shader, vpMatrix, meshes.cube,
                x, torsoY + 0.05f * hScale, z, facingDeg,
                lz = -0.21f * wScale, localRotXDeg = leanForward,
                sx = 0.36f * wScale, sy = 0.44f * hScale, sz = 0.20f * wScale,
                r = 0.44f, g = 0.29f, b = 0.16f, detailMode = 3f
            )
            meshes.drawLocalPart(
                shader, vpMatrix, meshes.cape,
                x, torsoY - 0.12f * hScale, z, facingDeg,
                lz = -0.26f * wScale,
                localRotXDeg = 10f + leanForward + abs(legSwing) * 0.32f + sin(animTime * 3.1f) * 3.5f,
                sx = 0.92f * wScale, sy = 0.95f * hScale, sz = 1f,
                r = tunicR * 0.84f, g = tunicG * 0.84f, b = tunicB * 0.84f
            )
        }

        // Articulated Arms (upper sleeve + leather/bracer forearm + hand)
        for (side in listOf(-1f, 1f)) {
            val swing = if (side > 0f && animState == PlayerAnimState.GATHER) armSwing else if (side < 0f) -armSwing else armSwing
            meshes.drawLocalPart(
                shader, vpMatrix, meshes.cyl,
                x, torsoY + 0.22f * hScale, z, facingDeg,
                lx = side * 0.34f * wScale, ly = -0.14f * hScale,
                localRotXDeg = swing,
                sx = 0.15f * wScale, sy = 0.32f * hScale, sz = 0.15f * wScale,
                r = tunicR, g = tunicG, b = tunicB
            )
            val handZ = sin(Math.toRadians(swing.toDouble())).toFloat() * 0.18f
            meshes.drawLocalPart(
                shader, vpMatrix, meshes.cyl,
                x, torsoY + 0.22f * hScale, z, facingDeg,
                lx = side * 0.34f * wScale, ly = -0.40f * hScale, lz = handZ,
                localRotXDeg = swing * 1.05f,
                sx = 0.13f * wScale, sy = 0.26f * hScale, sz = 0.13f * wScale,
                r = 0.34f, g = 0.22f, b = 0.14f
            )
            meshes.drawLocalPart(
                shader, vpMatrix, meshes.sphere,
                x, torsoY + 0.22f * hScale, z, facingDeg,
                lx = side * 0.34f * wScale, ly = -0.54f * hScale, lz = handZ * 1.3f,
                sx = 0.12f, sy = 0.12f, sz = 0.12f,
                r = skinR, g = skinG, b = skinB
            )
        }

        // Held Tool in Right Hand
        if (heldTool != null) {
            val metalTint = if (heldTool == ResourceItem.IRON_TOOLS) Triple(0.76f, 0.82f, 0.88f) else Triple(0.56f, 0.58f, 0.62f)
            val toolSwing = if (animState == PlayerAnimState.GATHER) armSwing else 55f
            meshes.drawLocalPart(
                shader, vpMatrix, meshes.cyl,
                x, torsoY - 0.12f, z, facingDeg,
                lx = 0.39f * wScale, lz = 0.24f,
                localRotXDeg = toolSwing,
                sx = 0.055f, sy = 0.88f, sz = 0.055f,
                r = 0.44f, g = 0.28f, b = 0.14f, detailMode = 3f
            )
            meshes.drawLocalPart(
                shader, vpMatrix, meshes.cube,
                x, torsoY + 0.06f, z, facingDeg,
                lx = 0.39f * wScale, lz = 0.54f,
                localRotXDeg = toolSwing - 55f,
                sx = 0.10f, sy = 0.25f, sz = 0.32f,
                r = metalTint.first, g = metalTint.second, b = metalTint.third,
                specStrength = 0.72f, detailMode = 5f
            )
        }

        // Neck + Sculpted Head + Eyes + Brow + Face Preset + HairStyle
        val headY = rootY + 1.62f * hScale
        meshes.drawLocalPart(shader, vpMatrix, meshes.cyl, x, headY - 0.18f, z, facingDeg, sx = 0.18f, sy = 0.18f, sz = 0.18f, r = skinR * 0.94f, g = skinG * 0.94f, b = skinB * 0.94f)
        val jawWidth = when (facePreset) {
            HeroFacePreset.RESOLUTE -> 0.40f
            HeroFacePreset.NOBLE -> 0.38f
            HeroFacePreset.RUGGED -> 0.43f
            HeroFacePreset.MYSTIC -> 0.37f
        }
        meshes.drawLocalPart(shader, vpMatrix, meshes.sphere, x, headY, z, facingDeg, sx = jawWidth, sy = 0.44f, sz = 0.41f, r = skinR, g = skinG, b = skinB)
        // Nose bridge
        meshes.drawLocalPart(shader, vpMatrix, meshes.cube, x, headY - 0.01f, z, facingDeg, lz = 0.19f, sx = 0.06f, sy = 0.10f, sz = 0.07f, r = skinR * 0.92f, g = skinG * 0.90f, b = skinB * 0.88f)
        // Eyes (iris color!)
        for (side in listOf(-1f, 1f)) {
            meshes.drawLocalPart(shader, vpMatrix, meshes.sphere, x, headY + 0.03f, z, facingDeg, lx = side * 0.075f, lz = 0.175f, sx = 0.052f, sy = 0.042f, sz = 0.03f, r = eyeR, g = eyeG, b = eyeB)
        }
        // Rugged beard / stubble for RUGGED male preset
        if (facePreset == HeroFacePreset.RUGGED && gender != HeroGender.FEMALE) {
            meshes.drawLocalPart(shader, vpMatrix, meshes.sphere, x, headY - 0.10f, z, facingDeg, lz = 0.08f, sx = 0.34f, sy = 0.19f, sz = 0.32f, r = hairR * 0.85f, g = hairG * 0.85f, b = hairB * 0.85f)
        }

        // HairStyles
        when (hairStyle) {
            HeroHairStyle.SHORT_CROP -> {
                meshes.drawLocalPart(shader, vpMatrix, meshes.sphere, x, headY + 0.09f, z, facingDeg, lz = -0.02f, sx = 0.43f, sy = 0.28f, sz = 0.43f, r = hairR, g = hairG, b = hairB)
            }
            HeroHairStyle.SWEEPING -> {
                meshes.drawLocalPart(shader, vpMatrix, meshes.sphere, x, headY + 0.09f, z, facingDeg, lz = -0.02f, sx = 0.45f, sy = 0.30f, sz = 0.45f, r = hairR, g = hairG, b = hairB)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, x, headY - 0.04f, z, facingDeg, lx = -0.17f, lz = 0.02f, localRotZDeg = 12f, sx = 0.09f, sy = 0.26f, sz = 0.18f, r = hairR, g = hairG, b = hairB)
            }
            HeroHairStyle.LONG_FLOW -> {
                meshes.drawLocalPart(shader, vpMatrix, meshes.sphere, x, headY + 0.09f, z, facingDeg, lz = -0.02f, sx = 0.46f, sy = 0.31f, sz = 0.46f, r = hairR, g = hairG, b = hairB)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, x, headY - 0.14f, z, facingDeg, lz = -0.14f, localRotXDeg = -8f, sx = 0.38f, sy = 0.46f, sz = 0.14f, r = hairR, g = hairG, b = hairB)
            }
            HeroHairStyle.BRAIDED -> {
                meshes.drawLocalPart(shader, vpMatrix, meshes.sphere, x, headY + 0.09f, z, facingDeg, lz = -0.02f, sx = 0.44f, sy = 0.28f, sz = 0.44f, r = hairR, g = hairG, b = hairB)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cyl, x, headY - 0.18f, z, facingDeg, lz = -0.18f, localRotXDeg = -14f, sx = 0.12f, sy = 0.52f, sz = 0.12f, r = hairR, g = hairG, b = hairB)
            }
            HeroHairStyle.HOODED -> {
                meshes.drawLocalPart(shader, vpMatrix, meshes.sphere, x, headY + 0.04f, z, facingDeg, lz = -0.03f, sx = 0.52f, sy = 0.48f, sz = 0.52f, r = tunicR * 0.85f, g = tunicG * 0.85f, b = tunicB * 0.85f)
            }
        }

        // NPC Occupation Accessories
        when (accessory) {
            NpcAccessory.STRAW_HAT -> {
                meshes.drawLocalPart(shader, vpMatrix, meshes.cyl, x, headY + 0.18f, z, facingDeg, sx = 0.78f, sy = 0.07f, sz = 0.78f, r = 0.88f, g = 0.76f, b = 0.42f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cyl, x, headY + 0.28f, z, facingDeg, sx = 0.44f, sy = 0.18f, sz = 0.44f, r = 0.82f, g = 0.68f, b = 0.32f)
            }
            NpcAccessory.BUILDER_HARD_HAT -> {
                meshes.drawLocalPart(shader, vpMatrix, meshes.sphere, x, headY + 0.18f, z, facingDeg, sx = 0.52f, sy = 0.26f, sz = 0.52f, r = 0.94f, g = 0.72f, b = 0.16f, specStrength = 0.4f)
            }
            NpcAccessory.MINER_LAMP_HELMET -> {
                meshes.drawLocalPart(shader, vpMatrix, meshes.sphere, x, headY + 0.18f, z, facingDeg, sx = 0.50f, sy = 0.26f, sz = 0.50f, r = 0.28f, g = 0.35f, b = 0.40f, detailMode = 5f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.sphere, x, headY + 0.20f, z, facingDeg, lz = 0.22f, sx = 0.15f, sy = 0.15f, sz = 0.15f, r = 1f, g = 0.94f, b = 0.45f, emissiveR = if (isNight) 0.9f else 0.4f, emissiveG = if (isNight) 0.8f else 0.3f, emissiveB = 0.1f)
            }
            NpcAccessory.WORK_HAT -> {
                meshes.drawLocalPart(shader, vpMatrix, meshes.cyl, x, headY + 0.18f, z, facingDeg, sx = 0.50f, sy = 0.16f, sz = 0.50f, r = 0.52f, g = 0.33f, b = 0.20f)
            }
            NpcAccessory.GUARD_CREST -> {
                meshes.drawLocalPart(shader, vpMatrix, meshes.sphere, x, headY + 0.18f, z, facingDeg, sx = 0.52f, sy = 0.30f, sz = 0.52f, r = 0.62f, g = 0.68f, b = 0.75f, specStrength = 0.75f, detailMode = 5f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cyl, x, rootY + 1.25f, z, facingDeg, lx = 0.44f, sx = 0.08f, sy = 2.2f, sz = 0.08f, r = 0.46f, g = 0.31f, b = 0.18f, detailMode = 3f)
            }
            NpcAccessory.STUDENT_SATCHEL -> {
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, x, torsoY, z, facingDeg, lx = -0.24f, sx = 0.20f, sy = 0.34f, sz = 0.34f, r = 0.48f, g = 0.30f, b = 0.18f)
            }
            else -> Unit
        }
    }

    fun drawWildlife3D(
        meshes: MeshLibrary,
        shader: ShaderProgram,
        vpMatrix: FloatArray,
        w: WildlifeEntity,
        animTime: Float
    ) {
        val gait = sin(animTime * 8f + w.x) * 20f
        when (w.kind) {
            WildlifeKind.SPIRIT_WISP -> {
                val bob = sin(animTime * 3.5f + w.x) * 0.35f
                meshes.drawMesh(shader, vpMatrix, meshes.sphere, tx = w.x, ty = w.y + 1.3f + bob, tz = w.z, sx = 0.40f, sy = 0.40f, sz = 0.40f, r = 0.48f, g = 0.95f, b = 1f, emissiveR = 0.35f, emissiveG = 0.85f, emissiveB = 0.98f, alpha = 0.88f)
                meshes.drawMesh(shader, vpMatrix, meshes.sphere, tx = w.x + cos(animTime * 4f) * 0.45f, ty = w.y + 1.45f + bob, tz = w.z + sin(animTime * 4f) * 0.45f, sx = 0.15f, sy = 0.15f, sz = 0.15f, r = 0.8f, g = 1f, b = 1f, emissiveR = 0.6f, emissiveG = 0.9f, emissiveB = 1f)
            }
            WildlifeKind.DEER -> {
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, w.x, w.y + 0.78f, w.z, w.facingDeg, sx = 0.46f, sy = 0.44f, sz = 1.05f, r = 0.62f, g = 0.43f, b = 0.26f)
                for (lx in listOf(-0.14f, 0.14f)) {
                    for (lz in listOf(-0.36f, 0.36f)) {
                        meshes.drawLocalPart(shader, vpMatrix, meshes.cyl, w.x, w.y + 0.38f, w.z, w.facingDeg, lx = lx, lz = lz, localRotXDeg = if (lz > 0) gait else -gait, sx = 0.10f, sy = 0.72f, sz = 0.10f, r = 0.56f, g = 0.38f, b = 0.22f)
                    }
                }
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, w.x, w.y + 1.15f, w.z, w.facingDeg, lz = 0.44f, localRotXDeg = 22f, sx = 0.24f, sy = 0.52f, sz = 0.24f, r = 0.62f, g = 0.43f, b = 0.26f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.sphere, w.x, w.y + 1.42f, w.z, w.facingDeg, lz = 0.56f, sx = 0.28f, sy = 0.26f, sz = 0.36f, r = 0.66f, g = 0.46f, b = 0.28f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cyl, w.x, w.y + 1.68f, w.z, w.facingDeg, lz = 0.54f, sx = 0.46f, sy = 0.26f, sz = 0.12f, r = 0.82f, g = 0.72f, b = 0.54f)
            }
            WildlifeKind.FOX -> {
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, w.x, w.y + 0.38f, w.z, w.facingDeg, sx = 0.32f, sy = 0.30f, sz = 0.74f, r = 0.84f, g = 0.39f, b = 0.16f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.sphere, w.x, w.y + 0.52f, w.z, w.facingDeg, lz = 0.38f, sx = 0.26f, sy = 0.24f, sz = 0.32f, r = 0.88f, g = 0.44f, b = 0.18f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.cone, w.x, w.y + 0.42f, w.z, w.facingDeg, lz = -0.46f, localRotYDeg = 180f, localRotXDeg = 72f, sx = 0.22f, sy = 0.48f, sz = 0.22f, r = 0.92f, g = 0.86f, b = 0.78f)
            }
            WildlifeKind.BOAR -> {
                meshes.drawLocalPart(shader, vpMatrix, meshes.cube, w.x, w.y + 0.42f, w.z, w.facingDeg, sx = 0.50f, sy = 0.44f, sz = 0.86f, r = 0.32f, g = 0.24f, b = 0.20f)
                meshes.drawLocalPart(shader, vpMatrix, meshes.sphere, w.x, w.y + 0.44f, w.z, w.facingDeg, lz = 0.42f, sx = 0.34f, sy = 0.32f, sz = 0.36f, r = 0.36f, g = 0.27f, b = 0.22f)
            }
        }
    }
}
