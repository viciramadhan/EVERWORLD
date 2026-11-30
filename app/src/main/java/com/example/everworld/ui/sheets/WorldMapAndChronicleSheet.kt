package com.example.everworld.ui.sheets

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Clear
import androidx.compose.material.icons.rounded.FastForward
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.everworld.engine.TerrainBiome
import com.example.everworld.engine.TerrainEngine
import com.example.everworld.model.ChronicleCategory
import com.example.everworld.model.EverworldUiState
import com.example.everworld.model.WorldEvolutionEra

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun WorldMapAndChronicleContent(
    state: EverworldUiState,
    onSetWaypoint: (Float, Float) -> Unit,
    onClearWaypoint: () -> Unit,
    onSimulateTimeSkip: (Int) -> Unit
) {
    var tab by remember { mutableIntStateOf(0) }
    var showLegend by remember { mutableStateOf(false) }
    var selectedChronicleCat by remember { mutableStateOf<ChronicleCategory?>(null) }

    Column(modifier = Modifier.fillMaxSize()) {
        TabRow(selectedTabIndex = tab) {
            Tab(selected = tab == 0, onClick = { tab = 0 }, text = { Text("Peta Topografi") })
            Tab(selected = tab == 1, onClick = { tab = 1 }, text = { Text("Kronik & Evolusi") })
        }

        when (tab) {
            0 -> LazyColumn(
                contentPadding = PaddingValues(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                "Penjelajahan: ${state.discoveredRegionIds.size}/${state.regions.size} Wilayah",
                                style = MaterialTheme.typography.titleSmall,
                                color = MaterialTheme.colorScheme.primary
                            )
                            Text(
                                "Ketuk peta untuk pasang Pilar Kompas 3D.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        TextButton(onClick = { showLegend = !showLegend }) {
                            Icon(Icons.Rounded.Info, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(if (showLegend) "Tutup Legenda" else "Legenda")
                        }
                    }
                }
                if (showLegend) {
                    item {
                        Surface(
                            color = MaterialTheme.colorScheme.surfaceVariant,
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.5f))
                        ) {
                            FlowRow(
                                modifier = Modifier.padding(10.dp),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                LegendDot("Pahlawan", Color(0xFF10B981))
                                LegendDot("Bangunan", Color(0xFFFBBF24))
                                LegendDot("Karavan", Color(0xFF38BDF8))
                                LegendDot("Warga", Color(0xFF6EE7B7))
                                LegendDot("Air Terjun & Gerbang Batu", Color(0xFF93C5FD))
                                LegendDot("Waypoint", Color(0xFFF59E0B))
                            }
                        }
                    }
                }
                item {
                    InteractiveContinentMap(
                        state = state,
                        onTapWorldCoords = onSetWaypoint
                    )
                }
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        val wp = state.mapWaypoint
                        Text(
                            text = if (wp != null) "Waypoint Aktif: (${wp.first.toInt()}, ${wp.second.toInt()})" else "Belum ada waypoint aktif",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.primary
                        )
                        if (wp != null) {
                            OutlinedButton(onClick = onClearWaypoint) {
                                Icon(Icons.Rounded.Clear, contentDescription = null)
                                Spacer(Modifier.width(4.dp))
                                Text("Hapus")
                            }
                        }
                    }
                }
                items(state.regions) { reg ->
                    val discovered = reg.id in state.discoveredRegionIds
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(10.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(reg.name, style = MaterialTheme.typography.titleSmall)
                                    Surface(
                                        color = if (discovered) Color(0x3356C27D) else Color(0x33AAB8C2),
                                        shape = RoundedCornerShape(6.dp)
                                    ) {
                                        Text(
                                            if (discovered) "Terjelajahi" else "Belum Ditemukan",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = if (discovered) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                        )
                                    }
                                }
                                Text(
                                    "Koordinat (${reg.centerX.toInt()}, ${reg.centerZ.toInt()}) • ${reg.specialty}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            OutlinedButton(onClick = { onSetWaypoint(reg.centerX, reg.centerZ) }) {
                                Icon(Icons.Rounded.Flag, contentDescription = null)
                                Spacer(Modifier.width(4.dp))
                                Text("Tuju")
                            }
                        }
                    }
                }
            }

            1 -> LazyColumn(
                contentPadding = PaddingValues(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Evolusi Peradaban (Persistent)", style = MaterialTheme.typography.titleSmall)
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                WorldEvolutionEra.entries.forEach { era ->
                                    val active = era == state.evolutionEra
                                    Surface(
                                        color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface.copy(alpha = 0.7f),
                                        shape = RoundedCornerShape(10.dp),
                                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.5f)),
                                        modifier = Modifier.weight(1f)
                                    ) {
                                        Column(modifier = Modifier.padding(8.dp)) {
                                            Text(
                                                text = era.title,
                                                style = MaterialTheme.typography.labelSmall,
                                                fontWeight = FontWeight.Bold,
                                                color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface
                                            )
                                            Text(
                                                text = "${era.minBuildings}+ Bgn • ${era.minPopulation}+ Wrg",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant
                                            )
                                        }
                                    }
                                }
                            }
                            Text(state.evolutionEra.subtitle, style = MaterialTheme.typography.bodyMedium)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(
                                    onClick = { onSimulateTimeSkip(12) },
                                    modifier = Modifier.weight(1f).testTag("simulate_12h_button")
                                ) {
                                    Icon(Icons.Rounded.FastForward, contentDescription = null)
                                    Spacer(Modifier.width(4.dp))
                                    Text("Simulasi +12 Jam")
                                }
                                OutlinedButton(
                                    onClick = { onSimulateTimeSkip(24) },
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Text("Simulasi +1 Hari")
                                }
                            }
                        }
                    }
                }
                item {
                    Text("Kronik Sejarah ${state.worldConfig.worldName}", style = MaterialTheme.typography.titleSmall)
                    Spacer(Modifier.height(6.dp))
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        item {
                            FilterChip(
                                selected = selectedChronicleCat == null,
                                onClick = { selectedChronicleCat = null },
                                label = { Text("Semua") }
                            )
                        }
                        items(ChronicleCategory.entries) { cat ->
                            FilterChip(
                                selected = selectedChronicleCat == cat,
                                onClick = { selectedChronicleCat = cat },
                                label = { Text(cat.displayName) }
                            )
                        }
                    }
                }
                val filteredChronicle = state.chronicle.reversed().filter {
                    selectedChronicleCat == null || it.category == selectedChronicleCat
                }
                items(filteredChronicle) { entry ->
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(entry.title, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
                                Text(
                                    "Th ${entry.year}, Hr ${entry.day}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.secondary
                                )
                            }
                            Text(entry.detail, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun LegendDot(label: String, color: Color) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        Box(modifier = Modifier.size(10.dp).clip(CircleShape).background(color))
        Text(label, style = MaterialTheme.typography.labelSmall)
    }
}

@Composable
private fun InteractiveContinentMap(
    state: EverworldUiState,
    onTapWorldCoords: (Float, Float) -> Unit
) {
    val worldMin = -76f
    val worldMax = 76f
    val span = worldMax - worldMin

    val terrainGridColors = remember(state.worldConfig.environmentPreset) {
        val cols = 42
        val rows = 42
        Array(rows) { r ->
            Array(cols) { c ->
                val wx = worldMin + (c + 0.5f) / cols * span
                val wz = worldMin + (r + 0.5f) / rows * span
                val h = TerrainEngine.getHeight(wx, wz)
                val slope = TerrainEngine.getSlope(wx, wz)
                val shade = (1f - slope * 0.30f).coerceIn(0.68f, 1.05f)
                val base = when (TerrainEngine.getBiome(wx, wz)) {
                    TerrainBiome.WATER -> Color(0xFF215A78)
                    TerrainBiome.BEACH -> Color(0xFFD2BE8E)
                    TerrainBiome.VALLEY -> Color(0xFF4F874E)
                    TerrainBiome.FOREST -> Color(0xFF2F663E)
                    TerrainBiome.HIGHLAND -> Color(0xFF677C54)
                    TerrainBiome.MOUNTAIN -> if (h > 6.8f) Color(0xFFC5CCD2) else Color(0xFF7B8086)
                }
                Color(
                    red = (base.red * shade).coerceIn(0f, 1f),
                    green = (base.green * shade).coerceIn(0f, 1f),
                    blue = (base.blue * shade).coerceIn(0f, 1f),
                    alpha = 1f
                )
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .aspectRatio(1.15f)
            .clip(RoundedCornerShape(16.dp))
            .border(2.dp, Color(0xFFD9AD5B).copy(alpha = 0.85f), RoundedCornerShape(16.dp))
            .pointerInput(Unit) {
                detectTapGestures { offset ->
                    val wx = worldMin + (offset.x / size.width) * span
                    val wz = worldMin + (offset.y / size.height) * span
                    onTapWorldCoords(wx.coerceIn(-75f, 75f), wz.coerceIn(-75f, 75f))
                }
            }
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val rows = terrainGridColors.size
            val cols = terrainGridColors[0].size
            val cellW = size.width / cols
            val cellH = size.height / rows

            for (r in 0 until rows) {
                for (c in 0 until cols) {
                    drawRect(
                        color = terrainGridColors[r][c],
                        topLeft = Offset(c * cellW, r * cellH),
                        size = Size(cellW + 1f, cellH + 1f)
                    )
                }
            }

            // Subtle parchment border frame & topographic grid lines
            for (g in 1..3) {
                val gx = size.width * g / 4f
                val gy = size.height * g / 4f
                drawLine(Color(0x22F2ECE0), Offset(gx, 0f), Offset(gx, size.height), strokeWidth = 1f)
                drawLine(Color(0x22F2ECE0), Offset(0f, gy), Offset(size.width, gy), strokeWidth = 1f)
            }

            fun toPx(wx: Float, wz: Float): Offset = Offset(
                ((wx - worldMin) / span) * size.width,
                ((wz - worldMin) / span) * size.height
            )

            // Roads & Bridges
            state.roads.forEach { rd ->
                drawLine(
                    color = if (rd.isBridge) Color(0xFFD9AD5B) else Color(0xBBEADBC0),
                    start = toPx(rd.x1, rd.z1),
                    end = toPx(rd.x2, rd.z2),
                    strokeWidth = if (rd.isBridge) 5.5f else 2.6f
                )
            }

            // Interregional trade route dash between settlements
            if (state.regions.size >= 2) {
                val dash = PathEffect.dashPathEffect(floatArrayOf(10f, 8f), 0f)
                for (i in 0 until state.regions.size - 1) {
                    val a = state.regions[i]
                    val b = state.regions[i + 1]
                    drawLine(
                        color = Color(0x8838BDF8),
                        start = toPx(a.centerX, a.centerZ),
                        end = toPx(b.centerX, b.centerZ),
                        strokeWidth = 2f,
                        pathEffect = dash
                    )
                }
            }

            // Signature Natural Landmarks (Waterfall & Stone Arch)
            drawCircle(Color(0xAA93C5FD), radius = 7f, center = toPx(TerrainEngine.WATERFALL_X, TerrainEngine.WATERFALL_Z))
            drawCircle(Color(0xAACBD5E1), radius = 7f, center = toPx(TerrainEngine.ARCH_X, TerrainEngine.ARCH_Z), style = Stroke(width = 2.5f))

            // Settlement Halos (brighter if discovered)
            state.regions.forEach { reg ->
                val discovered = reg.id in state.discoveredRegionIds
                drawCircle(
                    color = if (discovered) Color(0x55D9AD5B) else Color(0x2294A3B8),
                    radius = 22f,
                    center = toPx(reg.centerX, reg.centerZ)
                )
            }

            // Buildings
            state.buildings.forEach { b ->
                drawCircle(Color(0xFFFBBF24), radius = 4.2f, center = toPx(b.x, b.z))
            }

            // Wildlife
            state.wildlife.forEach { w ->
                drawCircle(Color(0xFFA7F3D0), radius = 2.5f, center = toPx(w.x, w.z))
            }

            // NPCs & Caravans
            state.npcs.forEach { n ->
                drawCircle(
                    color = if (n.isCaravan) Color(0xFF38BDF8) else Color(0xFF6EE7B7),
                    radius = if (n.isCaravan) 4.8f else 3.2f,
                    center = toPx(n.x, n.z)
                )
            }

            // Waypoint flag
            state.mapWaypoint?.let { (wx, wz) ->
                val p = toPx(wx, wz)
                drawCircle(Color(0x66F59E0B), radius = 16f, center = p)
                drawCircle(Color(0xFFF59E0B), radius = 6.5f, center = p)
            }

            // Hero dot
            val hp = toPx(state.player.x, state.player.z)
            drawCircle(Color.White, radius = 7f, center = hp)
            drawCircle(Color(0xFF10B981), radius = 4f, center = hp)
        }
    }
}
