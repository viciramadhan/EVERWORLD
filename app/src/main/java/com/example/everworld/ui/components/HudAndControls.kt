package com.example.everworld.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.DirectionsRun
import androidx.compose.material.icons.automirrored.rounded.RotateRight
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.AccountBalance
import androidx.compose.material.icons.rounded.ArrowDownward
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Backpack
import androidx.compose.material.icons.rounded.Build
import androidx.compose.material.icons.rounded.CenterFocusStrong
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Construction
import androidx.compose.material.icons.rounded.Explore
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.Gavel
import androidx.compose.material.icons.rounded.Handshake
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.Science
import androidx.compose.material.icons.rounded.Speed
import androidx.compose.material.icons.rounded.Storefront
import androidx.compose.material.icons.rounded.WaterDrop
import androidx.compose.material.icons.rounded.WbSunny
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.everworld.model.EverworldUiState
import com.example.everworld.model.WeatherType
import com.example.everworld.model.WorldSheet
import com.example.everworld.ui.screens.HeroPortraitCanvas
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.hypot

@Composable
fun TopHudOverlay(
    state: EverworldUiState,
    cameraYawRad: Float,
    onOpenArchitect: () -> Unit,
    onOpenQuests: () -> Unit,
    onOpenPause: () -> Unit,
    onCycleSimSpeed: () -> Unit,
    onToggleMinimap: () -> Unit,
    onToggleAudio: () -> Unit,
    onResetCamera: () -> Unit,
    modifier: Modifier = Modifier
) {
    val activeQuest = state.quests.firstOrNull { !it.isCompleted }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .windowInsetsPadding(WindowInsets.statusBars)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Top
        ) {
            // Left: Hero Portrait + Name + Vitals (HP / Lapar / Stamina / Mana) + Coins
            Surface(
                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.90f),
                shape = MaterialTheme.shapes.medium,
                tonalElevation = 4.dp,
                modifier = Modifier
                    .weight(1f, fill = false)
                    .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f), MaterialTheme.shapes.medium)
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(9.dp)
                ) {
                    HeroPortraitCanvas(
                        profile = state.player.profile,
                        modifier = Modifier.size(44.dp)
                    )
                    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Text(
                                text = state.player.profile.name,
                                style = MaterialTheme.typography.titleSmall,
                                color = MaterialTheme.colorScheme.primary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = "Lv.${state.player.level} • ${state.player.coins} Koin",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.secondary
                            )
                            if (state.player.isSwimming) {
                                Text(
                                    text = "Berenang",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.tertiary
                                )
                            } else if (state.player.isCrouching) {
                                Text(
                                    text = "Merunduk",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.secondary
                                )
                            }
                        }
                        VitalBar("HP", state.player.health / state.player.maxHealth.coerceAtLeast(1f), Color(0xFFDF5959))
                        VitalBar("Lapar", state.player.hunger / 100f, Color(0xFFD9AD5B))
                        VitalBar("Stamina", state.player.stamina / state.player.maxStamina.coerceAtLeast(1f), MaterialTheme.colorScheme.secondary)
                        VitalBar("Mana", state.player.mana / state.player.maxMana.coerceAtLeast(1f), Color(0xFF3E96A8))
                    }
                }
            }

            Spacer(Modifier.width(8.dp))

            // Right: Time, Weather, Pause, Minimap & Compass Strip
            Column(
                horizontalAlignment = Alignment.End,
                verticalArrangement = Arrangement.spacedBy(5.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Surface(
                        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.90f),
                        shape = MaterialTheme.shapes.medium,
                        modifier = Modifier
                            .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f), MaterialTheme.shapes.medium)
                            .clickable { onToggleMinimap() }
                            .testTag("minimap_toggle")
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Icon(
                                imageVector = when (state.weather) {
                                    WeatherType.CERAH -> Icons.Rounded.WbSunny
                                    WeatherType.HUJAN, WeatherType.BADAI_PETIR -> Icons.Rounded.WaterDrop
                                    WeatherType.KABUT -> Icons.Rounded.Explore
                                },
                                contentDescription = "Cuaca",
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(16.dp)
                            )
                            Column {
                                Text(
                                    text = "Th ${state.time.year} • Hr ${state.time.day} • ${state.time.formattedClock}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurface
                                )
                                Text(
                                    text = "${state.weather.displayName} • ${state.time.season.displayName}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }

                    Surface(
                        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.90f),
                        shape = CircleShape,
                        modifier = Modifier
                            .size(48.dp)
                            .border(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.65f), CircleShape)
                            .clip(CircleShape)
                            .clickable { onOpenPause() }
                            .testTag("pause_menu_button")
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.Rounded.Pause,
                                contentDescription = "Menu Jeda",
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(20.dp)
                            )
                        }
                    }
                }

                if (state.showMinimap) {
                    WorldMinimap(state = state)
                }

                CompassStripBadge(
                    cameraYawRad = cameraYawRad,
                    playerX = state.player.x,
                    playerZ = state.player.z,
                    waypoint = state.mapWaypoint
                )
            }
        }

        // AI World Architect Live Status Pill + Sim Speed + Audio + FPS
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Surface(
                color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.90f),
                shape = RoundedCornerShape(20.dp),
                modifier = Modifier
                    .weight(1f, fill = false)
                    .clickable { onOpenArchitect() }
                    .testTag("architect_status_pill")
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.AutoAwesome,
                        contentDescription = "AI World Architect",
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(15.dp)
                    )
                    Text(
                        text = state.architect.statusLabel,
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }

            Spacer(Modifier.width(6.dp))

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Surface(
                    color = MaterialTheme.colorScheme.surface.copy(alpha = 0.88f),
                    shape = RoundedCornerShape(18.dp),
                    modifier = Modifier
                        .heightIn(min = 48.dp)
                        .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.55f), RoundedCornerShape(18.dp))
                        .clip(RoundedCornerShape(18.dp))
                        .clickable { onCycleSimSpeed() }
                        .testTag("sim_speed_button")
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Icon(
                            Icons.Rounded.Speed,
                            contentDescription = "Kecepatan Simulasi",
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(15.dp)
                        )
                        Text(
                            text = "${state.worldConfig.simulationSpeed.toInt()}x",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                    }
                }

                Surface(
                    color = MaterialTheme.colorScheme.surface.copy(alpha = 0.84f),
                    shape = CircleShape,
                    modifier = Modifier
                        .size(48.dp)
                        .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.55f), CircleShape)
                        .clip(CircleShape)
                        .clickable { onToggleAudio() }
                        .testTag("audio_mute_button")
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = if (state.audioMuted) Icons.AutoMirrored.Rounded.VolumeOff else Icons.AutoMirrored.Rounded.VolumeUp,
                            contentDescription = if (state.audioMuted) "Aktifkan Suara" else "Bisukan Suara",
                            tint = if (state.audioMuted) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }

                Surface(
                    color = MaterialTheme.colorScheme.surface.copy(alpha = 0.84f),
                    shape = CircleShape,
                    modifier = Modifier
                        .size(48.dp)
                        .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.55f), CircleShape)
                        .clip(CircleShape)
                        .clickable { onResetCamera() }
                        .testTag("reset_camera_button")
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Rounded.CenterFocusStrong,
                            contentDescription = "Reset Kamera",
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }
            }
        }

        // Era + Active Quest Tracker Row
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Surface(
                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.82f),
                shape = RoundedCornerShape(14.dp)
            ) {
                Text(
                    text = "${state.evolutionEra.title} • ${state.performance.fps} FPS",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.secondary,
                    modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp)
                )
            }
            if (activeQuest != null) {
                Surface(
                    color = MaterialTheme.colorScheme.surface.copy(alpha = 0.86f),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.5f), RoundedCornerShape(14.dp))
                        .clickable { onOpenQuests() }
                        .testTag("active_quest_pill")
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp)
                    ) {
                        Icon(Icons.Rounded.Flag, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(13.dp))
                        Text(
                            text = "${activeQuest.title} (${activeQuest.currentCount}/${activeQuest.targetCount})",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }
        }

        // Toast Feedback Banner
        state.statusToast?.let { toast ->
            Surface(
                color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.95f),
                shape = MaterialTheme.shapes.small,
                modifier = Modifier.align(Alignment.CenterHorizontally)
            ) {
                Text(
                    text = toast,
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSecondaryContainer,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp)
                )
            }
        }
    }
}

@Composable
private fun VitalBar(label: String, ratio: Float, color: Color) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.width(48.dp)
        )
        LinearProgressIndicator(
            progress = { ratio.coerceIn(0f, 1f) },
            color = color,
            trackColor = Color(0x33FFFFFF),
            modifier = Modifier
                .width(76.dp)
                .height(6.dp)
                .clip(RoundedCornerShape(4.dp))
        )
    }
}

@Composable
private fun CompassStripBadge(
    cameraYawRad: Float,
    playerX: Float,
    playerZ: Float,
    waypoint: Pair<Float, Float>?
) {
    // Camera forward vector is (sin(yaw), cos(yaw)), where -Z = Utara, +X = Timur
    val bearingDeg = ((((Math.toDegrees(atan2(kotlin.math.sin(cameraYawRad).toDouble(), (-kotlin.math.cos(cameraYawRad)).toDouble())) % 360.0) + 360.0) % 360.0)).toInt()
    val cardinal = when {
        bearingDeg < 23 || bearingDeg >= 338 -> "U"
        bearingDeg < 68 -> "TL"
        bearingDeg < 113 -> "T"
        bearingDeg < 158 -> "TG"
        bearingDeg < 203 -> "S"
        bearingDeg < 248 -> "BD"
        bearingDeg < 293 -> "B"
        else -> "BL"
    }
    val wpText = waypoint?.let { (wx, wz) ->
        val dist = hypot(wx - playerX, wz - playerZ).toInt()
        " • Pin ${dist}m"
    } ?: ""

    Surface(
        color = Color(0xCC11181E),
        shape = RoundedCornerShape(10.dp),
        modifier = Modifier
            .border(1.dp, if (waypoint != null) Color(0xFFD9AD5B) else MaterialTheme.colorScheme.outline.copy(alpha = 0.6f), RoundedCornerShape(10.dp))
            .testTag("compass_strip")
    ) {
        Text(
            text = "Kompas: $cardinal ($bearingDeg°)$wpText",
            style = MaterialTheme.typography.labelSmall,
            color = if (waypoint != null) Color(0xFFD9AD5B) else MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
        )
    }
}

@Composable
private fun WorldMinimap(state: EverworldUiState) {
    Surface(
        color = Color(0xCC0D1611),
        shape = RoundedCornerShape(14.dp),
        modifier = Modifier
            .size(96.dp)
            .border(1.5.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(14.dp))
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val scale = size.width / 155f
            val cx = size.width * 0.5f
            val cy = size.height * 0.5f

            fun mapPt(wx: Float, wz: Float): Offset {
                return Offset(
                    (cx + (wx - state.player.x) * scale).coerceIn(4f, size.width - 4f),
                    (cy + (wz - state.player.z) * scale).coerceIn(4f, size.height - 4f)
                )
            }

            // Settlement regions (Everdale, Oakhaven, Ironcrest, Aetherion)
            state.regions.forEach { reg ->
                val ringColor = when (reg.id) {
                    "reg_oakhaven" -> Color(0x5538BDF8)
                    "reg_ironcrest" -> Color(0x55F97316)
                    "reg_aetherion" -> Color(0x55A78BFA)
                    else -> Color(0x5556C27D)
                }
                drawCircle(ringColor, radius = 12f, center = mapPt(reg.centerX, reg.centerZ))
            }

            // Buildings
            state.buildings.forEach { b ->
                drawCircle(
                    color = if (b.needsRepair) Color(0xFFF59E0B) else Color(0xFFE6B655),
                    radius = 2.4f,
                    center = mapPt(b.x, b.z)
                )
            }
            // NPCs (caravans highlighted in cyan)
            state.npcs.forEach { n ->
                drawCircle(
                    color = if (n.isCaravan) Color(0xFF38BDF8) else Color(0xFF7BE8B7),
                    radius = if (n.isCaravan) 2.5f else 1.8f,
                    center = mapPt(n.x, n.z)
                )
            }
            // Active Waypoint
            state.mapWaypoint?.let { (wx, wz) ->
                drawCircle(Color(0xFFF59E0B), radius = 3.8f, center = mapPt(wx, wz))
            }
            // Hero center
            drawCircle(Color.White, radius = 3.6f, center = Offset(cx, cy))
        }
    }
}

@Composable
fun BottomTouchControlsAndDock(
    state: EverworldUiState,
    onMoveInput: (Float, Float) -> Unit,
    onJump: () -> Unit,
    onToggleSprint: () -> Unit,
    onToggleCrouch: () -> Unit,
    onInteract: () -> Unit,
    onOpenSheet: (WorldSheet) -> Unit,
    onRotatePlacement: () -> Unit,
    onConfirmPlacement: () -> Unit,
    onCancelPlacement: () -> Unit,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .windowInsetsPadding(WindowInsets.navigationBars)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        // Placement Confirmation Strip when Player Building Mode is active
        if (state.placementType != null) {
            Surface(
                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.94f),
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, MaterialTheme.colorScheme.primary, MaterialTheme.shapes.medium)
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = "Pasang ${state.placementType.displayName} (${state.placementRotationDeg.toInt()}°)",
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier.weight(1f)
                    )
                    IconButton(onClick = onRotatePlacement, modifier = Modifier.testTag("rotate_building_button")) {
                        Icon(Icons.AutoMirrored.Rounded.RotateRight, contentDescription = "Putar Bangunan", tint = MaterialTheme.colorScheme.primary)
                    }
                    IconButton(onClick = onCancelPlacement, modifier = Modifier.testTag("cancel_building_button")) {
                        Icon(Icons.Rounded.Close, contentDescription = "Batal", tint = MaterialTheme.colorScheme.error)
                    }
                    Button(
                        onClick = onConfirmPlacement,
                        colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.secondary),
                        modifier = Modifier.testTag("confirm_building_button")
                    ) {
                        Icon(Icons.Rounded.Check, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Pasang")
                    }
                }
            }
        }

        // Virtual Joystick + Jump / Sprint / Context Action Controls
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Bottom
        ) {
            VirtualJoystick(
                onMove = onMoveInput,
                modifier = Modifier.testTag("virtual_joystick")
            )

            Column(
                horizontalAlignment = Alignment.End,
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                state.activeInteractionHint?.let { hint ->
                    Surface(
                        color = MaterialTheme.colorScheme.primary,
                        shape = RoundedCornerShape(18.dp),
                        modifier = Modifier
                            .clickable { onInteract() }
                            .testTag("interact_context_button")
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Icon(Icons.Rounded.Handshake, contentDescription = hint, tint = MaterialTheme.colorScheme.onPrimary, modifier = Modifier.size(18.dp))
                            Text(
                                text = hint,
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onPrimary
                            )
                        }
                    }
                }

                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    // Crouch stealth toggle
                    Surface(
                        color = if (state.player.isCrouching) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface.copy(alpha = 0.85f),
                        shape = CircleShape,
                        modifier = Modifier
                            .size(50.dp)
                            .border(1.5.dp, MaterialTheme.colorScheme.outline, CircleShape)
                            .clip(CircleShape)
                            .clickable { onToggleCrouch() }
                            .testTag("crouch_button")
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.Rounded.ArrowDownward,
                                contentDescription = "Merunduk (Stealth)",
                                tint = if (state.player.isCrouching) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface
                            )
                        }
                    }

                    // Sprint toggle
                    Surface(
                        color = if (state.player.isRunning) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.surface.copy(alpha = 0.85f),
                        shape = CircleShape,
                        modifier = Modifier
                            .size(50.dp)
                            .border(1.5.dp, MaterialTheme.colorScheme.outline, CircleShape)
                            .clip(CircleShape)
                            .clickable { onToggleSprint() }
                            .testTag("sprint_button")
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.DirectionsRun,
                                contentDescription = "Lari",
                                tint = if (state.player.isRunning) MaterialTheme.colorScheme.onSecondary else MaterialTheme.colorScheme.onSurface
                            )
                        }
                    }

                    // Context Interact
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.90f),
                        shape = CircleShape,
                        modifier = Modifier
                            .size(54.dp)
                            .border(1.5.dp, MaterialTheme.colorScheme.primary, CircleShape)
                            .clickable { onInteract() }
                            .testTag("interact_button")
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Text(
                                text = "AKSI",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }
                    }

                    // LOMPAT (Jump with buffer & coyote time)
                    Surface(
                        color = MaterialTheme.colorScheme.primary,
                        shape = CircleShape,
                        tonalElevation = 6.dp,
                        modifier = Modifier
                            .size(64.dp)
                            .clickable { onJump() }
                            .testTag("jump_button")
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.ArrowUpward,
                                contentDescription = "Lompat",
                                tint = MaterialTheme.colorScheme.onPrimary,
                                modifier = Modifier.size(22.dp)
                            )
                            Text(
                                text = "LOMPAT",
                                fontSize = 9.sp,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.onPrimary
                            )
                        }
                    }
                }
            }
        }

        // Bottom Gameplay Dock (Scrollable 9 core system tabs)
        Surface(
            color = MaterialTheme.colorScheme.surface.copy(alpha = 0.93f),
            shape = MaterialTheme.shapes.large,
            tonalElevation = 6.dp,
            modifier = Modifier
                .fillMaxWidth()
                .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f), MaterialTheme.shapes.large)
        ) {
            LazyRow(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 6.dp, vertical = 5.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                item {
                    DockActionItem("Tas", Icons.Rounded.Backpack, state.activeSheet == WorldSheet.INVENTORY, "dock_inventory") {
                        onOpenSheet(WorldSheet.INVENTORY)
                    }
                }
                item {
                    DockActionItem("Rakit", Icons.Rounded.Build, state.activeSheet == WorldSheet.CRAFTING, "dock_crafting") {
                        onOpenSheet(WorldSheet.CRAFTING)
                    }
                }
                item {
                    DockActionItem("Bangun", Icons.Rounded.Construction, state.activeSheet == WorldSheet.BUILD_MODE, "dock_build") {
                        onOpenSheet(WorldSheet.BUILD_MODE)
                    }
                }
                item {
                    DockActionItem("Pasar", Icons.Rounded.Storefront, state.activeSheet == WorldSheet.MARKET, "dock_market") {
                        onOpenSheet(WorldSheet.MARKET)
                    }
                }
                item {
                    DockActionItem("Peta", Icons.Rounded.Map, state.activeSheet == WorldSheet.WORLD_MAP, "dock_map") {
                        onOpenSheet(WorldSheet.WORLD_MAP)
                    }
                }
                item {
                    DockActionItem("Tekno", Icons.Rounded.Science, state.activeSheet == WorldSheet.TECH_MAGIC, "dock_tech") {
                        onOpenSheet(WorldSheet.TECH_MAGIC)
                    }
                }
                item {
                    DockActionItem("Politik", Icons.Rounded.Gavel, state.activeSheet == WorldSheet.SOCIETY_POLITICS, "dock_politics") {
                        onOpenSheet(WorldSheet.SOCIETY_POLITICS)
                    }
                }
                item {
                    DockActionItem("Desa", Icons.Rounded.AccountBalance, state.activeSheet == WorldSheet.VILLAGE_ARCHITECT, "dock_village") {
                        onOpenSheet(WorldSheet.VILLAGE_ARCHITECT)
                    }
                }
                item {
                    DockActionItem("Misi", Icons.Rounded.Flag, state.activeSheet == WorldSheet.QUESTS, "dock_quests") {
                        onOpenSheet(WorldSheet.QUESTS)
                    }
                }
            }
        }
    }
}

@Composable
private fun DockActionItem(
    label: String,
    icon: ImageVector,
    selected: Boolean,
    tag: String,
    onClick: () -> Unit
) {
    val bg = if (selected) MaterialTheme.colorScheme.primaryContainer else Color.Transparent
    val tint = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
        modifier = Modifier
            .heightIn(min = 48.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(bg)
            .clickable { onClick() }
            .padding(horizontal = 10.dp, vertical = 6.dp)
            .testTag(tag)
    ) {
        Icon(icon, contentDescription = label, tint = tint, modifier = Modifier.size(20.dp))
        Text(text = label, style = MaterialTheme.typography.labelSmall, color = tint)
    }
}

@Composable
private fun VirtualJoystick(
    onMove: (Float, Float) -> Unit,
    modifier: Modifier = Modifier
) {
    var knobOffset by remember { mutableStateOf(Offset.Zero) }
    val maxRadiusPx = 82f

    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier
            .size(112.dp)
            .clip(CircleShape)
            .background(Color(0x66121F18))
            .border(1.5.dp, Color(0x88E6B655), CircleShape)
            .pointerInput(Unit) {
                detectDragGestures(
                    onDragEnd = {
                        knobOffset = Offset.Zero
                        onMove(0f, 0f)
                    },
                    onDragCancel = {
                        knobOffset = Offset.Zero
                        onMove(0f, 0f)
                    },
                    onDrag = { change, dragAmount ->
                        change.consume()
                        val raw = knobOffset + dragAmount
                        val dist = hypot(raw.x, raw.y)
                        val clamped = if (dist > maxRadiusPx) {
                            Offset(raw.x / dist * maxRadiusPx, raw.y / dist * maxRadiusPx)
                        } else raw
                        knobOffset = clamped
                        onMove(clamped.x / maxRadiusPx, clamped.y / maxRadiusPx)
                    }
                )
            }
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val center = Offset(size.width * 0.5f, size.height * 0.5f)
            drawCircle(
                color = Color(0x33FFFFFF),
                radius = size.minDimension * 0.34f,
                center = center
            )
            drawCircle(
                color = Color(0xFFE6B655),
                radius = 22.dp.toPx(),
                center = center + knobOffset
            )
        }
    }
}
