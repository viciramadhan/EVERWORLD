package com.example.everworld.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Casino
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.HistoryEdu
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.ScrollableTabRow
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import com.example.everworld.model.CivilizationTier
import com.example.everworld.model.EnvironmentPreset
import com.example.everworld.model.EverworldUiState
import com.example.everworld.model.GraphicsQualityPreset
import com.example.everworld.model.HeroAttireStyle
import com.example.everworld.model.HeroBackground
import com.example.everworld.model.HeroBodyBuild
import com.example.everworld.model.HeroFacePreset
import com.example.everworld.model.HeroGender
import com.example.everworld.model.HeroHairStyle
import com.example.everworld.model.HeroProfession
import com.example.everworld.model.HeroProfile
import com.example.everworld.model.HeroTrait
import com.example.everworld.model.MagicIntensity
import com.example.everworld.model.WeatherIntensity
import com.example.everworld.model.WorldConfig
import com.example.everworld.model.WorldEvolutionEra
import com.example.everworld.model.WorldType
import com.example.everworld.ui.world.HeroPreviewViewport
import kotlin.math.sin
import kotlin.random.Random

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TitleMenuOverlay(
    state: EverworldUiState,
    onNewWorldSetup: () -> Unit,
    onContinue: () -> Unit,
    onQuickStart: () -> Unit,
    onToggleAudio: () -> Unit,
    onSetSimSpeed: (Float) -> Unit,
    onSelectQuality: (GraphicsQualityPreset) -> Unit,
    onSetCameraSensitivity: (Float) -> Unit
) {
    var showSystemsDialog by remember { mutableStateOf(false) }
    var showSettingsDialog by remember { mutableStateOf(false) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    listOf(Color(0xDE060B0E), Color(0x9E0E1820), Color(0xEC060A0E))
                )
            )
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .padding(16.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .widthIn(max = 600.dp)
                .align(Alignment.Center),
            verticalArrangement = Arrangement.SpaceBetween,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            FlowBreadcrumbStrip(activeIndex = 0)

            Surface(
                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.92f),
                shape = MaterialTheme.shapes.large,
                border = BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.72f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    modifier = Modifier.padding(22.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            Icons.Rounded.Public,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(30.dp)
                        )
                        Text(
                            text = "EVERWORLD",
                            style = MaterialTheme.typography.displaySmall,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                    Text(
                        text = "Dunia yang Tak Pernah Berhenti Hidup",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.secondary
                    )
                    Text(
                        text = "Ciptakan duniamu, bentuk karakter 3D-mu, dan saksikan peradaban NPC otonom, ekologi satwa liar, ekonomi karavan, dan AI World Architect berevolusi dari desa kecil hingga kota jaya.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )

                    Spacer(Modifier.height(2.dp))

                    Button(
                        onClick = onNewWorldSetup,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                            .testTag("create_new_world_flow_button")
                    ) {
                        Icon(Icons.Rounded.Public, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text("Dunia Baru (Kustomisasi Lengkap)")
                    }

                    if (state.hasExistingSave) {
                        Button(
                            onClick = onContinue,
                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.secondary),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(50.dp)
                                .testTag("continue_world_button")
                        ) {
                            Icon(Icons.Rounded.PlayArrow, contentDescription = null)
                            Spacer(Modifier.width(8.dp))
                            Text("Lanjutkan Dunia Tersimpan")
                        }
                    } else {
                        OutlinedButton(
                            onClick = onQuickStart,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(48.dp)
                                .testTag("quick_start_button")
                        ) {
                            Icon(Icons.Rounded.PlayArrow, contentDescription = null)
                            Spacer(Modifier.width(8.dp))
                            Text("Masuk Cepat ke Desa Everdale")
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedButton(
                            onClick = { showSystemsDialog = true },
                            modifier = Modifier
                                .weight(1f)
                                .height(48.dp)
                        ) {
                            Icon(Icons.Rounded.HistoryEdu, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Sistem & Evolusi")
                        }
                        OutlinedButton(
                            onClick = { showSettingsDialog = true },
                            modifier = Modifier
                                .weight(1f)
                                .height(48.dp)
                                .testTag("title_settings_button")
                        ) {
                            Icon(Icons.Rounded.Settings, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Pengaturan")
                        }
                    }
                }
            }

            Surface(
                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.80f),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.SpaceEvenly
                ) {
                    PillarChip("Mesin Hidup")
                    PillarChip("Ekonomi Dunia")
                    PillarChip("Ekologi 3D")
                    PillarChip("Kronik Abadi")
                }
            }
        }
    }

    if (showSystemsDialog) {
        CoreSystemsBlueprintDialog(onDismiss = { showSystemsDialog = false })
    }

    if (showSettingsDialog) {
        AlertDialog(
            onDismissRequest = { showSettingsDialog = false },
            title = { Text("Pengaturan EVERWORLD") },
            text = {
                Column(
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("Suara & Efek Audio", style = MaterialTheme.typography.bodyMedium)
                        Switch(checked = !state.audioMuted, onCheckedChange = { onToggleAudio() })
                    }
                    Text("Kualitas Grafis 3D", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        GraphicsQualityPreset.entries.forEach { preset ->
                            FilterChip(
                                selected = state.graphicsQuality == preset,
                                onClick = { onSelectQuality(preset) },
                                label = { Text(preset.displayName) }
                            )
                        }
                    }
                    Text("Kecepatan Simulasi Waktu", style = MaterialTheme.typography.titleSmall)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(1f to "1x Normal", 2f to "2x Cepat", 3f to "3x Evolusi").forEach { (spd, label) ->
                            FilterChip(
                                selected = state.worldConfig.simulationSpeed == spd,
                                onClick = { onSetSimSpeed(spd) },
                                label = { Text(label) }
                            )
                        }
                    }
                    Column {
                        Text("Sensitivitas Kamera: ${"%.1f".format(state.cameraSensitivity)}x", style = MaterialTheme.typography.titleSmall)
                        Slider(
                            value = state.cameraSensitivity,
                            onValueChange = onSetCameraSensitivity,
                            valueRange = 0.5f..2.0f
                        )
                    }
                }
            },
            confirmButton = {
                Button(onClick = { showSettingsDialog = false }) { Text("Tutup") }
            }
        )
    }
}

@Composable
fun WorldCreationScreen(
    config: WorldConfig,
    onUpdateConfig: (WorldConfig) -> Unit,
    onBack: () -> Unit,
    onNextCharacter: () -> Unit
) {
    BackHandler { onBack() }
    var tab by remember { mutableIntStateOf(0) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    listOf(Color(0xEB070C10), Color(0xDB101A21), Color(0xF0070C10))
                )
            )
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .padding(14.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .widthIn(max = 620.dp)
                .align(Alignment.Center),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            FlowBreadcrumbStrip(activeIndex = 1)

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    "Ciptakan Duniamu",
                    style = MaterialTheme.typography.headlineSmall,
                    color = MaterialTheme.colorScheme.primary
                )
                Text(
                    config.worldType.displayName,
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.secondary
                )
            }

            Surface(
                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.90f),
                shape = MaterialTheme.shapes.medium,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.65f))
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    RotatingPlanetPreview(config = config, modifier = Modifier.size(92.dp))
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedTextField(
                            value = config.worldName,
                            onValueChange = { onUpdateConfig(config.copy(worldName = it.take(26))) },
                            label = { Text("Nama Dunia") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        Text(
                            "${config.environmentPreset.displayName} • Magis ${config.magicRule.displayName}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.secondary
                        )
                    }
                }
            }

            ScrollableTabRow(selectedTabIndex = tab, edgePadding = 4.dp) {
                Tab(selected = tab == 0, onClick = { tab = 0 }, text = { Text("Tipe Dunia") })
                Tab(selected = tab == 1, onClick = { tab = 1 }, text = { Text("Peradaban") })
                Tab(selected = tab == 2, onClick = { tab = 2 }, text = { Text("Lingkungan") })
                Tab(selected = tab == 3, onClick = { tab = 3 }, text = { Text("Aturan Magis") })
            }

            LazyColumn(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                when (tab) {
                    0 -> items(WorldType.entries) { wt ->
                        SelectableOptionCard(
                            title = wt.displayName,
                            subtitle = wt.subtitle,
                            selected = config.worldType == wt,
                            onClick = { onUpdateConfig(config.copy(worldType = wt)) }
                        )
                    }
                    1 -> items(CivilizationTier.entries) { civ ->
                        SelectableOptionCard(
                            title = civ.displayName,
                            subtitle = civ.subtitle,
                            selected = config.civilizationTier == civ,
                            onClick = { onUpdateConfig(config.copy(civilizationTier = civ)) }
                        )
                    }
                    2 -> items(EnvironmentPreset.entries) { env ->
                        SelectableOptionCard(
                            title = env.displayName,
                            subtitle = env.subtitle,
                            selected = config.environmentPreset == env,
                            onClick = { onUpdateConfig(config.copy(environmentPreset = env)) }
                        )
                    }
                    3 -> {
                        item {
                            Text("Intensitas Mana & Kristal Aether", style = MaterialTheme.typography.titleSmall)
                        }
                        items(MagicIntensity.entries) { mag ->
                            SelectableOptionCard(
                                title = "Energi Aether: ${mag.displayName}",
                                subtitle = "Pengali titik kristal mana & kemunculan spirit hutan (${mag.multiplier}x).",
                                selected = config.magicRule == mag,
                                onClick = { onUpdateConfig(config.copy(magicRule = mag)) }
                            )
                        }
                        item {
                            Text("Dinamika Cuaca Dunia", style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 6.dp))
                        }
                        items(WeatherIntensity.entries) { wi ->
                            SelectableOptionCard(
                                title = "Cuaca: ${wi.displayName}",
                                subtitle = "Mengatur frekuensi hujan dan badai petir yang memengaruhi keausan bangunan.",
                                selected = config.weatherIntensity == wi,
                                onClick = { onUpdateConfig(config.copy(weatherIntensity = wi)) }
                            )
                        }
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedButton(
                    onClick = onBack,
                    modifier = Modifier
                        .weight(1f)
                        .height(50.dp)
                ) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = null)
                    Spacer(Modifier.width(6.dp))
                    Text("Menu")
                }
                Button(
                    onClick = onNextCharacter,
                    modifier = Modifier
                        .weight(1.6f)
                        .height(50.dp)
                        .testTag("world_creation_next_button")
                ) {
                    Text("Buat Karakter")
                    Spacer(Modifier.width(6.dp))
                    Icon(Icons.AutoMirrored.Rounded.ArrowForward, contentDescription = null)
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CharacterCreationScreen(
    profile: HeroProfile,
    worldConfig: WorldConfig,
    onUpdateProfile: (HeroProfile) -> Unit,
    onBack: () -> Unit,
    onEnterWorld: () -> Unit
) {
    BackHandler { onBack() }
    var tab by remember { mutableIntStateOf(0) }

    val skinSwatches = listOf(0xFFF3CFAF, 0xFFE6BA95, 0xFFD29B6E, 0xFFB87A4B, 0xFF8C5832)
    val hairSwatches = listOf(0xFF1F1A17, 0xFF4A2E20, 0xFF8A5629, 0xFFD6A84E, 0xFFC7C7C7, 0xFF28587B)
    val eyeSwatches = listOf(0xFF3E6E8C, 0xFF4E8C54, 0xFF7D5836, 0xFF8E6FC8, 0xFFD49A3A, 0xFF3A434D)
    val cloakSwatches = listOf(0xFF286B72, 0xFF3E6B42, 0xFF7D3434, 0xFF364F7B, 0xFF6B4278, 0xFF8B622A)

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    listOf(Color(0xEE070C10), Color(0xE0111A22), Color(0xF2070C10))
                )
            )
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .padding(14.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .widthIn(max = 640.dp)
                .align(Alignment.Center),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            FlowBreadcrumbStrip(activeIndex = 2)

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    "Ciptakan Karaktermu",
                    style = MaterialTheme.typography.headlineSmall,
                    color = MaterialTheme.colorScheme.primary
                )
                OutlinedButton(
                    onClick = {
                        val r = Random(System.currentTimeMillis())
                        onUpdateProfile(
                            profile.copy(
                                gender = HeroGender.entries[r.nextInt(HeroGender.entries.size)],
                                skinToneHex = skinSwatches[r.nextInt(skinSwatches.size)],
                                hairColorHex = hairSwatches[r.nextInt(hairSwatches.size)],
                                eyeColorHex = eyeSwatches[r.nextInt(eyeSwatches.size)],
                                cloakColorHex = cloakSwatches[r.nextInt(cloakSwatches.size)],
                                facePreset = HeroFacePreset.entries[r.nextInt(HeroFacePreset.entries.size)],
                                hairStyle = HeroHairStyle.entries[r.nextInt(HeroHairStyle.entries.size)],
                                bodyBuild = HeroBodyBuild.entries[r.nextInt(HeroBodyBuild.entries.size)],
                                attireStyle = HeroAttireStyle.entries[r.nextInt(HeroAttireStyle.entries.size)]
                            )
                        )
                    },
                    modifier = Modifier.testTag("randomize_hero_button")
                ) {
                    Icon(Icons.Rounded.Casino, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(5.dp))
                    Text("Acak")
                }
            }

            // Live 3D Hero Preview Stage + Name & Gender
            Surface(
                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.92f),
                shape = MaterialTheme.shapes.medium,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.65f))
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        HeroPreviewViewport(
                            profile = profile,
                            modifier = Modifier.size(width = 116.dp, height = 136.dp)
                        )
                        Text(
                            "Geser untuk putar 3D",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 3.dp)
                        )
                    }
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedTextField(
                            value = profile.name,
                            onValueChange = { onUpdateProfile(profile.copy(name = it.take(20))) },
                            label = { Text("Nama Pahlawan") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            HeroGender.entries.forEach { g ->
                                FilterChip(
                                    selected = profile.gender == g,
                                    onClick = { onUpdateProfile(profile.copy(gender = g)) },
                                    label = { Text(g.displayName) }
                                )
                            }
                        }
                        Text(
                            "${profile.profession.displayName} • ${profile.attireStyle.displayName}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                }
            }

            ScrollableTabRow(selectedTabIndex = tab, edgePadding = 4.dp) {
                Tab(selected = tab == 0, onClick = { tab = 0 }, text = { Text("Penampilan") })
                Tab(selected = tab == 1, onClick = { tab = 1 }, text = { Text("Latar & Profesi") })
                Tab(selected = tab == 2, onClick = { tab = 2 }, text = { Text("Sifat (${profile.traits.size}/2)") })
                Tab(selected = tab == 3, onClick = { tab = 3 }, text = { Text("Wilayah Asal") })
            }

            LazyColumn(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                when (tab) {
                    0 -> {
                        item {
                            Text("Bentuk Wajah & Postur", style = MaterialTheme.typography.titleSmall)
                            Spacer(Modifier.height(4.dp))
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                HeroFacePreset.entries.forEach { fp ->
                                    FilterChip(
                                        selected = profile.facePreset == fp,
                                        onClick = { onUpdateProfile(profile.copy(facePreset = fp)) },
                                        label = { Text(fp.displayName) }
                                    )
                                }
                            }
                            Spacer(Modifier.height(6.dp))
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                HeroBodyBuild.entries.forEach { build ->
                                    FilterChip(
                                        selected = profile.bodyBuild == build,
                                        onClick = { onUpdateProfile(profile.copy(bodyBuild = build)) },
                                        label = { Text("Postur ${build.displayName}") }
                                    )
                                }
                            }
                        }
                        item {
                            Text("Gaya Rambut", style = MaterialTheme.typography.titleSmall)
                            Spacer(Modifier.height(4.dp))
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                HeroHairStyle.entries.forEach { hs ->
                                    FilterChip(
                                        selected = profile.hairStyle == hs,
                                        onClick = { onUpdateProfile(profile.copy(hairStyle = hs)) },
                                        label = { Text(hs.displayName) }
                                    )
                                }
                            }
                        }
                        item {
                            Text("Busana & Zirah 3D", style = MaterialTheme.typography.titleSmall)
                            Spacer(Modifier.height(4.dp))
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                HeroAttireStyle.entries.forEach { attire ->
                                    SelectableOptionCard(
                                        title = attire.displayName,
                                        subtitle = attire.subtitle,
                                        selected = profile.attireStyle == attire,
                                        onClick = { onUpdateProfile(profile.copy(attireStyle = attire)) }
                                    )
                                }
                            }
                        }
                        item {
                            Text("Warna Kulit", style = MaterialTheme.typography.titleSmall)
                            Spacer(Modifier.height(6.dp))
                            ColorSwatchRow(skinSwatches, profile.skinToneHex) {
                                onUpdateProfile(profile.copy(skinToneHex = it))
                            }
                        }
                        item {
                            Text("Warna Rambut", style = MaterialTheme.typography.titleSmall)
                            Spacer(Modifier.height(6.dp))
                            ColorSwatchRow(hairSwatches, profile.hairColorHex) {
                                onUpdateProfile(profile.copy(hairColorHex = it))
                            }
                        }
                        item {
                            Text("Warna Mata", style = MaterialTheme.typography.titleSmall)
                            Spacer(Modifier.height(6.dp))
                            ColorSwatchRow(eyeSwatches, profile.eyeColorHex) {
                                onUpdateProfile(profile.copy(eyeColorHex = it))
                            }
                        }
                        item {
                            Text("Warna Jubah Petualang 3D", style = MaterialTheme.typography.titleSmall)
                            Spacer(Modifier.height(6.dp))
                            ColorSwatchRow(cloakSwatches, profile.cloakColorHex) {
                                onUpdateProfile(profile.copy(cloakColorHex = it))
                            }
                        }
                    }
                    1 -> {
                        item { Text("Latar Belakang", style = MaterialTheme.typography.titleSmall) }
                        items(HeroBackground.entries) { bg ->
                            SelectableOptionCard(
                                title = bg.displayName,
                                subtitle = bg.bonusLabel,
                                selected = profile.background == bg,
                                onClick = { onUpdateProfile(profile.copy(background = bg)) }
                            )
                        }
                        item { Text("Profesi Awal", style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 6.dp)) }
                        items(HeroProfession.entries) { prof ->
                            SelectableOptionCard(
                                title = prof.displayName,
                                subtitle = "Alat awal: ${prof.starterTool.displayName}",
                                selected = profile.profession == prof,
                                onClick = {
                                    onUpdateProfile(profile.copy(profession = prof, cloakColorHex = prof.cloakHex))
                                }
                            )
                        }
                    }
                    2 -> {
                        item {
                            Text("Pilih hingga 2 Sifat Unggulan:", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.secondary)
                        }
                        items(HeroTrait.entries) { trait ->
                            val picked = trait in profile.traits
                            SelectableOptionCard(
                                title = trait.displayName,
                                subtitle = trait.effectSummary,
                                selected = picked,
                                onClick = {
                                    val next = if (picked) {
                                        profile.traits - trait
                                    } else if (profile.traits.size < 2) {
                                        profile.traits + trait
                                    } else {
                                        profile.traits.drop(1) + trait
                                    }
                                    onUpdateProfile(profile.copy(traits = next))
                                }
                            )
                        }
                    }
                    3 -> {
                        val baseOrigins = mutableListOf(
                            Triple("reg_everdale", "Desa Everdale (Pusat Lembah)", "Lembah subur dengan Pasar, Ladang, & AI World Architect."),
                            Triple("reg_oakhaven", "Pelabuhan Oakhaven (Sungai Barat)", "Permukiman tepi sungai yang kaya kayu dan perikanan."),
                            Triple("reg_ironcrest", "Pos Tambang Ironcrest (Timur)", "Pos pegunungan mineral dengan pandai besi dan tambang bijih.")
                        )
                        if (worldConfig.worldType != WorldType.REALISTIC || worldConfig.civilizationTier == CivilizationTier.ANCIENT_REALMS) {
                            baseOrigins.add(
                                Triple("reg_aetherion", "Sanctuary Aetherion (Utara)", "Menara Kristal & pusat studi energi aether di lereng utara.")
                            )
                        }
                        items(baseOrigins) { (id, title, desc) ->
                            SelectableOptionCard(
                                title = title,
                                subtitle = desc,
                                selected = profile.originRegionId == id,
                                onClick = { onUpdateProfile(profile.copy(originRegionId = id)) }
                            )
                        }
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedButton(
                    onClick = onBack,
                    modifier = Modifier
                        .weight(1f)
                        .height(50.dp)
                ) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = null)
                    Spacer(Modifier.width(6.dp))
                    Text("Dunia")
                }
                Button(
                    onClick = onEnterWorld,
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.secondary),
                    modifier = Modifier
                        .weight(1.7f)
                        .height(50.dp)
                        .testTag("launch_living_world_button")
                ) {
                    Icon(Icons.Rounded.PlayArrow, contentDescription = null)
                    Spacer(Modifier.width(6.dp))
                    Text("Masuk ke Dunia Hidup")
                }
            }
        }
    }
}

@Composable
private fun FlowBreadcrumbStrip(activeIndex: Int) {
    val steps = listOf("Menu", "Dunia", "Karakter", "Hidup", "Evolusi")
    LazyRow(
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        modifier = Modifier.fillMaxWidth()
    ) {
        items(steps.size) { idx ->
            val active = idx == activeIndex
            Surface(
                color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface.copy(alpha = 0.72f),
                shape = RoundedCornerShape(14.dp),
                border = BorderStroke(1.dp, if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline.copy(alpha = 0.4f))
            ) {
                Text(
                    text = "${idx + 1}. ${steps[idx]}",
                    style = MaterialTheme.typography.labelSmall,
                    color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                )
            }
        }
    }
}

@Composable
fun RotatingPlanetPreview(config: WorldConfig, modifier: Modifier = Modifier) {
    val inf = rememberInfiniteTransition(label = "globe")
    val spin by inf.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(9000, easing = LinearEasing), RepeatMode.Restart),
        label = "spin"
    )
    Canvas(modifier = modifier) {
        val r = size.minDimension * 0.44f
        val cx = size.width * 0.5f
        val cy = size.height * 0.5f

        val ocean = when (config.worldType) {
            WorldType.FANTASY -> Color(0xFF1A4E73)
            WorldType.REALISTIC -> Color(0xFF1B4965)
            WorldType.HYBRID -> Color(0xFF18445E)
            WorldType.BALANCED -> Color(0xFF1A5268)
        }
        val land = when (config.environmentPreset) {
            EnvironmentPreset.ALPINE_FRONTIER -> Color(0xFF6B8E6E)
            EnvironmentPreset.RIVER_ARCHIPELAGO -> Color(0xFF499167)
            EnvironmentPreset.TEMPERATE_VALLEY -> Color(0xFF56A868)
        }

        drawCircle(Color(0x334FD1C5), radius = r * 1.14f, center = Offset(cx, cy))
        drawCircle(ocean, radius = r, center = Offset(cx, cy))

        for (i in 0..4) {
            val phase = (spin + i * 0.21f) % 1f
            val xOff = sin(phase * Math.PI.toFloat() * 2f) * r * 0.52f
            val yOff = (i - 2) * r * 0.28f
            val blobR = r * (0.24f + (i % 2) * 0.12f)
            if (xOff * xOff + yOff * yOff < r * r * 0.65f) {
                drawCircle(land, radius = blobR, center = Offset(cx + xOff, cy + yOff))
            }
        }

        if (config.worldType != WorldType.REALISTIC) {
            drawCircle(
                color = Color(0x8838BDF8),
                radius = r * 0.92f,
                center = Offset(cx, cy),
                style = Stroke(width = 2.2f)
            )
        }
        drawCircle(Color(0x33FFFFFF), radius = r * 0.35f, center = Offset(cx - r * 0.35f, cy - r * 0.35f))
    }
}

@Composable
fun HeroPortraitCanvas(profile: HeroProfile, modifier: Modifier = Modifier) {
    Canvas(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(Color(0xFF121C22))
            .border(1.5.dp, Color(0xFFD9AD5B), RoundedCornerShape(14.dp))
    ) {
        val w = size.width
        val h = size.height
        val skin = Color(profile.skinToneHex)
        val hair = Color(profile.hairColorHex)
        val cloak = Color(profile.cloakColorHex)
        val eye = Color(profile.eyeColorHex)

        val cloakPath = Path().apply {
            moveTo(w * 0.12f, h)
            lineTo(w * 0.22f, h * 0.62f)
            lineTo(w * 0.78f, h * 0.62f)
            lineTo(w * 0.88f, h)
            close()
        }
        drawPath(cloakPath, cloak)
        drawLine(Color(0xFFD9AD5B), Offset(w * 0.26f, h * 0.64f), Offset(w * 0.74f, h * 0.64f), strokeWidth = 4f)

        drawRect(skin, topLeft = Offset(w * 0.42f, h * 0.48f), size = androidx.compose.ui.geometry.Size(w * 0.16f, h * 0.16f))
        drawCircle(skin, radius = w * 0.20f, center = Offset(w * 0.5f, h * 0.38f))
        drawCircle(hair, radius = w * 0.21f, center = Offset(w * 0.5f, h * 0.29f))
        if (profile.hairStyle == HeroHairStyle.LONG_FLOW || profile.gender != HeroGender.MALE) {
            drawRect(hair, topLeft = Offset(w * 0.28f, h * 0.32f), size = androidx.compose.ui.geometry.Size(w * 0.09f, h * 0.25f))
            drawRect(hair, topLeft = Offset(w * 0.63f, h * 0.32f), size = androidx.compose.ui.geometry.Size(w * 0.09f, h * 0.25f))
        }
        drawCircle(eye, radius = w * 0.028f, center = Offset(w * 0.43f, h * 0.38f))
        drawCircle(eye, radius = w * 0.028f, center = Offset(w * 0.57f, h * 0.38f))
    }
}

@Composable
private fun ColorSwatchRow(swatches: List<Long>, selectedHex: Long, onSelect: (Long) -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        swatches.forEach { hex ->
            val selected = hex == selectedHex
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(Color(hex))
                    .border(
                        width = if (selected) 3.dp else 1.dp,
                        color = if (selected) Color(0xFFD9AD5B) else Color(0x66FFFFFF),
                        shape = CircleShape
                    )
                    .clickable { onSelect(hex) }
            )
        }
    }
}

@Composable
private fun SelectableOptionCard(
    title: String,
    subtitle: String,
    selected: Boolean,
    onClick: () -> Unit
) {
    Card(
        colors = CardDefaults.cardColors(
            containerColor = if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant
        ),
        border = if (selected) BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary) else null,
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(title, style = MaterialTheme.typography.titleSmall)
                Text(subtitle, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (selected) {
                Icon(Icons.Rounded.CheckCircle, contentDescription = "Dipilih", tint = MaterialTheme.colorScheme.primary)
            }
        }
    }
}

@Composable
private fun PillarChip(label: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(13.dp))
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface)
    }
}

@Composable
private fun CoreSystemsBlueprintDialog(onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Sistem Inti & Evolusi EVERWORLD") },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text("8 Mesin Simulasi Aktif:", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
                Text("1. Life Engine: NPC dengan kebutuhan, penuaan, pernikahan, kelahiran, & A*.", style = MaterialTheme.typography.bodyMedium)
                Text("2. World Economy: Harga pasar dinamis & karavan dagang antarwilayah.", style = MaterialTheme.typography.bodyMedium)
                Text("3. Living Ecology: Cuaca, musim, dan satwa liar 3D (rusa, rubah, babi hutan, wisp).", style = MaterialTheme.typography.bodyMedium)
                Text("4. Society & Politics: Dekrit kebijakan dewan, pajak, & harmoni wilayah.", style = MaterialTheme.typography.bodyMedium)
                Text("5. Building & Crafting: Konstruksi pemain, perbaikan, & AI World Architect.", style = MaterialTheme.typography.bodyMedium)
                Text("6. Technology & Magic: Riset irigasi, baja, lentera kristal, hingga Menara Aetherion.", style = MaterialTheme.typography.bodyMedium)
                Text("7. World Chronicle: Catatan sejarah abadi tiap tahun dan hari.", style = MaterialTheme.typography.bodyMedium)
                Text("8. Persistent World: Simulasi tetap berjalan saat offline.", style = MaterialTheme.typography.bodyMedium)
                HorizontalDivider(modifier = Modifier.padding(vertical = 4.dp))
                Text("Tahap Evolusi Dunia:", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.secondary)
                WorldEvolutionEra.entries.forEach { era ->
                    Text("• ${era.title}: ${era.subtitle}", style = MaterialTheme.typography.bodyMedium)
                }
            }
        },
        confirmButton = {
            Button(onClick = onDismiss) { Text("Mengerti") }
        }
    )
}
