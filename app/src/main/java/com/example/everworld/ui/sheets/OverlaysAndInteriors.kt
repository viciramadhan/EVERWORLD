package com.example.everworld.ui.sheets

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.Bedtime
import androidx.compose.material.icons.rounded.Build
import androidx.compose.material.icons.rounded.Chair
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DoorFront
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Save
import androidx.compose.material.icons.rounded.Storefront
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import com.example.everworld.model.BuildingType
import com.example.everworld.model.EverworldUiState
import com.example.everworld.model.GraphicsQualityPreset
import com.example.everworld.model.WorldSheet

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PauseMenuOverlay(
    state: EverworldUiState,
    onResume: () -> Unit,
    onSaveGame: () -> Unit,
    onSelectQuality: (GraphicsQualityPreset) -> Unit,
    onSetSimSpeed: (Float) -> Unit,
    onSetCameraSensitivity: (Float) -> Unit,
    onToggleAudio: () -> Unit,
    onReturnToTitle: () -> Unit
) {
    if (!state.isPaused) return
    BackHandler { onResume() }

    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xB805090C))
            .clickable { onResume() }
            .padding(20.dp)
    ) {
        Surface(
            color = MaterialTheme.colorScheme.surface,
            shape = MaterialTheme.shapes.large,
            border = BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.75f)),
            modifier = Modifier
                .widthIn(max = 520.dp)
                .fillMaxWidth()
                .clickable(enabled = false) {}
        ) {
            Column(
                modifier = Modifier
                    .verticalScroll(rememberScrollState())
                    .padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text("Jeda Simulasi", style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.primary)
                        Text("${state.worldConfig.worldName} • ${state.evolutionEra.title}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    IconButton(onClick = onResume, modifier = Modifier.testTag("pause_close_button")) {
                        Icon(Icons.Rounded.Close, contentDescription = "Lanjutkan")
                    }
                }
                HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.5f))

                Button(
                    onClick = onResume,
                    modifier = Modifier.fillMaxWidth().height(48.dp).testTag("resume_game_button")
                ) {
                    Icon(Icons.Rounded.PlayArrow, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Lanjutkan Bermain")
                }

                OutlinedButton(
                    onClick = onSaveGame,
                    modifier = Modifier.fillMaxWidth().height(48.dp).testTag("pause_save_button")
                ) {
                    Icon(Icons.Rounded.Save, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Simpan Dunia Sekarang")
                }

                HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.4f))

                Text("Kualitas Grafis 3D", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    GraphicsQualityPreset.entries.forEach { preset ->
                        FilterChip(
                            selected = state.graphicsQuality == preset,
                            onClick = { onSelectQuality(preset) },
                            label = { Text(preset.displayName) },
                            modifier = Modifier.testTag("quality_chip_${preset.name.lowercase()}")
                        )
                    }
                }

                Text("Kecepatan Simulasi", style = MaterialTheme.typography.titleSmall)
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
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text("Sensitivitas Kamera", style = MaterialTheme.typography.titleSmall)
                        Text("${"%.1f".format(state.cameraSensitivity)}x", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                    }
                    Slider(
                        value = state.cameraSensitivity,
                        onValueChange = onSetCameraSensitivity,
                        valueRange = 0.5f..2.0f
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Suara & Efek Audio", style = MaterialTheme.typography.bodyMedium)
                    Switch(checked = !state.audioMuted, onCheckedChange = { onToggleAudio() })
                }

                HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.4f))

                OutlinedButton(
                    onClick = onReturnToTitle,
                    colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error),
                    modifier = Modifier.fillMaxWidth().height(48.dp).testTag("pause_exit_title_button")
                ) {
                    Icon(Icons.AutoMirrored.Rounded.Logout, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Kembali ke Menu Utama")
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun BuildingInteriorOverlay(
    state: EverworldUiState,
    onExitInterior: () -> Unit,
    onRestAtBuilding: (String) -> Unit,
    onOpenSheet: (WorldSheet) -> Unit
) {
    val bldId = state.activeInteriorBuildingId ?: return
    val bld = state.buildings.firstOrNull { it.id == bldId } ?: return
    BackHandler { onExitInterior() }

    val canRest = bld.type in listOf(
        BuildingType.INN,
        BuildingType.PLAYER_CABIN,
        BuildingType.STARTER_HOUSE,
        BuildingType.CAMPFIRE
    )
    val canCraftInside = bld.type in listOf(BuildingType.WORKSHOP, BuildingType.FORGE, BuildingType.PLAYER_CABIN)
    val isMarket = bld.type == BuildingType.MARKET

    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xC4060A0E))
            .clickable { onExitInterior() }
            .padding(20.dp)
    ) {
        Surface(
            color = MaterialTheme.colorScheme.surface,
            shape = MaterialTheme.shapes.large,
            border = BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.75f)),
            modifier = Modifier
                .widthIn(max = 520.dp)
                .fillMaxWidth()
                .clickable(enabled = false) {}
        ) {
            Column(
                modifier = Modifier.padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Rounded.DoorFront, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                        Column {
                            Text("Interior ${bld.name}", style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.primary)
                            Text("${bld.type.displayName} Lv.${bld.level} • Kondisi ${bld.condition.toInt()}%", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    IconButton(onClick = onExitInterior, modifier = Modifier.testTag("close_interior_button")) {
                        Icon(Icons.Rounded.Close, contentDescription = "Keluar")
                    }
                }

                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Suasana & Perabotan", style = MaterialTheme.typography.titleSmall)
                        val furn = if (bld.furniture.isNotEmpty()) bld.furniture else listOf("Meja Kayu", "Lentera Hangat", "Rak Penyimpanan")
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            furn.forEach { item ->
                                Surface(
                                    color = MaterialTheme.colorScheme.surface,
                                    shape = RoundedCornerShape(10.dp),
                                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.45f))
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp)
                                    ) {
                                        Icon(Icons.Rounded.Chair, contentDescription = null, tint = MaterialTheme.colorScheme.secondary, modifier = Modifier.size(14.dp))
                                        Text(item, style = MaterialTheme.typography.labelSmall)
                                    }
                                }
                            }
                        }
                    }
                }

                if (canRest) {
                    Button(
                        onClick = { onRestAtBuilding(bld.id) },
                        modifier = Modifier.fillMaxWidth().height(48.dp).testTag("rest_building_button")
                    ) {
                        Icon(Icons.Rounded.Bedtime, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text("Istirahat & Pulihkan Diri (+6 Jam)")
                    }
                }
                if (canCraftInside) {
                    OutlinedButton(
                        onClick = {
                            onExitInterior()
                            onOpenSheet(WorldSheet.CRAFTING)
                        },
                        modifier = Modifier.fillMaxWidth().height(48.dp)
                    ) {
                        Icon(Icons.Rounded.Build, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text("Gunakan Meja Rakit / Tungku")
                    }
                }
                if (isMarket) {
                    OutlinedButton(
                        onClick = {
                            onExitInterior()
                            onOpenSheet(WorldSheet.MARKET)
                        },
                        modifier = Modifier.fillMaxWidth().height(48.dp)
                    ) {
                        Icon(Icons.Rounded.Storefront, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text("Buka Bursa Dagang")
                    }
                }

                OutlinedButton(
                    onClick = onExitInterior,
                    modifier = Modifier.fillMaxWidth().height(48.dp).testTag("exit_interior_button")
                ) {
                    Text("Keluar Bangunan")
                }
            }
        }
    }
}
