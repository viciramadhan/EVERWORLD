package com.example.everworld.ui.sheets

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Build
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.DoorFront
import androidx.compose.material.icons.rounded.Save
import androidx.compose.material.icons.rounded.VolunteerActivism
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import com.example.everworld.model.BuildingType
import com.example.everworld.model.CraftingRecipe
import com.example.everworld.model.EverworldUiState
import com.example.everworld.model.GameRecipes
import com.example.everworld.model.ItemCategory
import com.example.everworld.model.NpcEntity
import com.example.everworld.model.OfflineSimulationSummary
import com.example.everworld.model.ResourceItem
import com.example.everworld.model.TechNode
import com.example.everworld.model.VillagePolicy
import com.example.everworld.model.WorldSelection
import com.example.everworld.model.WorldSheet
import com.example.everworld.model.WorldType
import com.example.everworld.ui.world.HeroPreviewViewport

@Composable
fun OfflineCatchupDialog(
    summary: OfflineSimulationSummary,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Laporan Simulasi Offline", style = MaterialTheme.typography.headlineSmall) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    "Selama kamu pergi, dunia EVERWORLD terus berjalan selama ${summary.simulatedGameHours} jam game:",
                    style = MaterialTheme.typography.bodyMedium
                )
                Text("• Produksi Pangan: +${summary.foodProduced}", style = MaterialTheme.typography.bodyMedium)
                Text("• Produksi Kayu: +${summary.woodProduced}", style = MaterialTheme.typography.bodyMedium)
                Text("• Produksi Batu: +${summary.stoneProduced}", style = MaterialTheme.typography.bodyMedium)
                if (summary.architectEvents.isNotEmpty()) {
                    HorizontalDivider(modifier = Modifier.padding(vertical = 4.dp))
                    Text("Keputusan AI World Architect:", style = MaterialTheme.typography.titleSmall)
                    summary.architectEvents.forEach { ev ->
                        Text("• $ev", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary)
                    }
                }
            }
        },
        confirmButton = {
            Button(onClick = onDismiss) {
                Text("Lanjutkan Bermain")
            }
        }
    )
}

@Composable
fun ActiveSheetHost(
    state: EverworldUiState,
    onClose: () -> Unit,
    onConsumeItem: (ResourceItem) -> Unit,
    onEquipTool: (ResourceItem) -> Unit,
    onCraft: (CraftingRecipe) -> Unit,
    onEnterPlacement: (BuildingType) -> Unit,
    onBuyMarket: (ResourceItem) -> Unit,
    onSellMarket: (ResourceItem) -> Unit,
    onDonateVillage: () -> Unit,
    onForceArchitect: () -> Unit,
    onSaveGame: () -> Unit,
    onResetWorld: () -> Unit,
    onRepairBuilding: (String) -> Unit,
    onRemovePlayerBuilding: (String) -> Unit,
    onSelectNpc: (String) -> Unit,
    onTalkToNpc: (String) -> Unit,
    onGatherNode: (String) -> Unit,
    onResearchTech: (TechNode) -> Unit,
    onEnactPolicy: (VillagePolicy) -> Unit,
    onSetWaypoint: (Float, Float) -> Unit,
    onClearWaypoint: () -> Unit,
    onSimulateTimeSkip: (Int) -> Unit,
    onEnterInterior: (String) -> Unit,
    onReturnToTitle: () -> Unit
) {
    if (state.activeSheet == WorldSheet.NONE) return

    BackHandler { onClose() }

    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0x99000000))
            .clickable { onClose() }
            .padding(16.dp)
    ) {
        Surface(
            color = MaterialTheme.colorScheme.surface,
            shape = MaterialTheme.shapes.large,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
            modifier = Modifier
                .widthIn(max = 600.dp)
                .fillMaxWidth()
                .fillMaxHeight(0.84f)
                .clickable(enabled = false) {}
        ) {
            Column(modifier = Modifier.fillMaxSize()) {
                // Header
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 18.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    val title = when (state.activeSheet) {
                        WorldSheet.INVENTORY -> "Tas & Peralatan"
                        WorldSheet.CRAFTING -> "Meja Rakit"
                        WorldSheet.BUILD_MODE -> "Konstruksi Pemain"
                        WorldSheet.MARKET -> "Pasar Everdale"
                        WorldSheet.VILLAGE_ARCHITECT -> "Desa Everdale & AI Architect"
                        WorldSheet.WORLD_MAP -> "Peta Dunia & Kronik"
                        WorldSheet.TECH_MAGIC -> "Teknologi & Ilmu Aether"
                        WorldSheet.SOCIETY_POLITICS -> "Masyarakat, Politik & Ekologi"
                        WorldSheet.QUESTS -> "Misi & Panduan"
                        WorldSheet.ENTITY_INSPECTOR -> "Inspeksi Dunia"
                        WorldSheet.NONE -> ""
                    }
                    Text(title, style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.primary)
                    IconButton(onClick = onClose, modifier = Modifier.testTag("close_sheet_button")) {
                        Icon(Icons.Rounded.Close, contentDescription = "Tutup")
                    }
                }
                HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.5f))

                when (state.activeSheet) {
                    WorldSheet.INVENTORY -> InventoryContent(state, onConsumeItem, onEquipTool)
                    WorldSheet.CRAFTING -> CraftingContent(state, onCraft)
                    WorldSheet.BUILD_MODE -> BuildMenuContent(state, onEnterPlacement)
                    WorldSheet.MARKET -> MarketContent(state, onBuyMarket, onSellMarket)
                    WorldSheet.VILLAGE_ARCHITECT -> VillageArchitectContent(
                        state = state,
                        onDonateVillage = onDonateVillage,
                        onForceArchitect = onForceArchitect,
                        onSaveGame = onSaveGame,
                        onResetWorld = onResetWorld,
                        onSelectNpc = onSelectNpc,
                        onReturnToTitle = onReturnToTitle
                    )
                    WorldSheet.WORLD_MAP -> WorldMapAndChronicleContent(
                        state = state,
                        onSetWaypoint = onSetWaypoint,
                        onClearWaypoint = onClearWaypoint,
                        onSimulateTimeSkip = onSimulateTimeSkip
                    )
                    WorldSheet.TECH_MAGIC -> TechAndMagicContent(
                        state = state,
                        onResearch = onResearchTech
                    )
                    WorldSheet.SOCIETY_POLITICS -> SocietyAndPoliticsContent(
                        state = state,
                        onEnactPolicy = onEnactPolicy
                    )
                    WorldSheet.QUESTS -> QuestsContent(state)
                    WorldSheet.ENTITY_INSPECTOR -> EntityInspectorContent(
                        state = state,
                        onRepairBuilding = onRepairBuilding,
                        onRemovePlayerBuilding = onRemovePlayerBuilding,
                        onEnterInterior = onEnterInterior,
                        onTalkToNpc = onTalkToNpc,
                        onGatherNode = onGatherNode
                    )
                    WorldSheet.NONE -> Unit
                }
            }
        }
    }
}

@Composable
private fun InventoryContent(
    state: EverworldUiState,
    onConsume: (ResourceItem) -> Unit,
    onEquip: (ResourceItem) -> Unit
) {
    var selectedCategory by remember { mutableStateOf<ItemCategory?>(null) }
    val allEntries = state.player.inventory.entries.filter { it.value > 0 }
    val filteredEntries = if (selectedCategory == null) allEntries else allEntries.filter { it.key.category == selectedCategory }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.5f))
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    HeroPreviewViewport(
                        profile = state.player.profile,
                        equippedTool = state.player.equippedTool,
                        modifier = Modifier.size(width = 106.dp, height = 132.dp)
                    )
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            "${state.player.profile.name} • Lv.${state.player.level}",
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Text(
                            "${state.player.profile.profession.displayName} • ${state.player.profile.attireStyle.displayName}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.secondary
                        )
                        HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.4f))
                        Text(
                            "Alat Aktif: ${state.player.equippedTool?.displayName ?: "Tangan Kosong"}",
                            style = MaterialTheme.typography.labelMedium
                        )
                        Text(
                            "HP ${state.player.health.toInt()}/${state.player.maxHealth.toInt()} • Stamina ${state.player.stamina.toInt()}% • Mana ${state.player.mana.toInt()}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text(
                            "Koin: ${state.player.coins} • XP: ${state.player.xp}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                }
            }
        }
        item {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                item {
                    FilterChip(
                        selected = selectedCategory == null,
                        onClick = { selectedCategory = null },
                        label = { Text("Semua (${allEntries.size})") }
                    )
                }
                items(ItemCategory.entries) { cat ->
                    FilterChip(
                        selected = selectedCategory == cat,
                        onClick = { selectedCategory = cat },
                        label = { Text(cat.displayName) }
                    )
                }
            }
        }
        if (filteredEntries.isEmpty()) {
            item {
                Text(
                    "Belum ada barang di kategori ini.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(vertical = 12.dp)
                )
            }
        } else {
            items(filteredEntries) { (item, qty) ->
                val rarityColor = Color(item.rarity.colorHex)
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
                    border = BorderStroke(1.dp, rarityColor.copy(alpha = 0.55f))
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Text("${item.displayName} (x$qty)", style = MaterialTheme.typography.titleSmall)
                                Surface(
                                    color = rarityColor.copy(alpha = 0.18f),
                                    shape = RoundedCornerShape(6.dp)
                                ) {
                                    Text(
                                        item.rarity.label,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = rarityColor,
                                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                    )
                                }
                            }
                            if (item.description.isNotBlank()) {
                                Text(item.description, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Text(
                                "Nilai: ${item.basePrice} Koin • ${item.category.displayName}",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        when {
                            item.isEdible -> {
                                Button(onClick = { onConsume(item) }) { Text("Makan") }
                            }
                            item.category == com.example.everworld.model.ItemCategory.TOOL -> {
                                val equipped = state.player.equippedTool == item
                                OutlinedButton(onClick = { onEquip(item) }, enabled = !equipped) {
                                    Text(if (equipped) "Dipakai" else "Pakai")
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CraftingContent(state: EverworldUiState, onCraft: (CraftingRecipe) -> Unit) {
    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        items(GameRecipes.all) { recipe ->
            val canCraft = recipe.ingredients.all { (item, req) -> (state.player.inventory[item] ?: 0) >= req }
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("${recipe.output.displayName} x${recipe.outputAmount}", style = MaterialTheme.typography.titleSmall)
                        Text(recipe.description, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        val reqText = recipe.ingredients.entries.joinToString(", ") { (k, v) ->
                            val have = state.player.inventory[k] ?: 0
                            "${k.displayName} $have/$v"
                        }
                        Text(
                            reqText,
                            style = MaterialTheme.typography.labelSmall,
                            color = if (canCraft) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.error
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                    Button(onClick = { onCraft(recipe) }, enabled = canCraft) {
                        Text("Rakit")
                    }
                }
            }
        }
    }
}

@Composable
private fun BuildMenuContent(state: EverworldUiState, onSelectType: (BuildingType) -> Unit) {
    val playerBuildOptions = listOf(
        BuildingType.CAMPFIRE,
        BuildingType.STORAGE_SHED,
        BuildingType.PLAYER_CABIN,
        BuildingType.FARM,
        BuildingType.LANTERN_POST,
        BuildingType.DOCK,
        BuildingType.FORGE,
        BuildingType.AETHER_SPIRE
    )
    val wood = state.player.inventory[ResourceItem.WOOD] ?: 0
    val stone = state.player.inventory[ResourceItem.STONE] ?: 0
    val spireUnlocked = "tech_aether_spire" in state.unlockedTechIds || state.worldConfig.worldType == WorldType.FANTASY

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Text(
                "Bahan di Tas: $wood Kayu • $stone Batu (Bangunanmu tersimpan permanen di dunia).",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        items(playerBuildOptions) { type ->
            val affordable = wood >= type.woodCost && stone >= type.stoneCost
            val locked = type == BuildingType.AETHER_SPIRE && !spireUnlocked
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(type.displayName, style = MaterialTheme.typography.titleSmall)
                        Text(
                            if (locked) "Butuh Riset 'Menara Kristal Aetherion' di tab Tekno"
                            else "Biaya: ${type.woodCost} Kayu, ${type.stoneCost} Batu",
                            style = MaterialTheme.typography.labelSmall,
                            color = if (!locked && affordable) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.error
                        )
                    }
                    Button(onClick = { onSelectType(type) }, enabled = affordable && !locked) {
                        Text(if (locked) "Terkunci" else "Pilih Lokasi")
                    }
                }
            }
        }
    }
}

@Composable
private fun MarketContent(
    state: EverworldUiState,
    onBuy: (ResourceItem) -> Unit,
    onSell: (ResourceItem) -> Unit
) {
    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Ekonomi Everdale • Kemakmuran ${state.economy.prosperity}%", style = MaterialTheme.typography.titleSmall)
                    Text(
                        "Koinmu: ${state.player.coins} • Kas Desa: ${state.economy.treasury} Koin • Stok Pangan: ${state.economy.foodSupply}",
                        style = MaterialTheme.typography.labelSmall
                    )
                }
            }
        }
        items(ResourceItem.entries) { item ->
            val price = state.economy.marketPrices[item] ?: item.basePrice
            val sellPrice = (price * 0.85f).toInt().coerceAtLeast(1)
            val owned = state.player.inventory[item] ?: 0
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("${item.displayName} (Punya: $owned)", style = MaterialTheme.typography.titleSmall)
                        Text("Beli: $price Koin • Jual: $sellPrice Koin", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedButton(onClick = { onSell(item) }, enabled = owned > 0) {
                            Text("Jual")
                        }
                        Button(onClick = { onBuy(item) }, enabled = state.player.coins >= price) {
                            Text("Beli")
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun VillageArchitectContent(
    state: EverworldUiState,
    onDonateVillage: () -> Unit,
    onForceArchitect: () -> Unit,
    onSaveGame: () -> Unit,
    onResetWorld: () -> Unit,
    onSelectNpc: (String) -> Unit,
    onReturnToTitle: () -> Unit
) {
    var tabIndex by remember { mutableIntStateOf(0) }
    var confirmReset by remember { mutableStateOf(false) }

    Column(modifier = Modifier.fillMaxSize()) {
        TabRow(selectedTabIndex = tabIndex) {
            Tab(selected = tabIndex == 0, onClick = { tabIndex = 0 }, text = { Text("Architect") })
            Tab(selected = tabIndex == 1, onClick = { tabIndex = 1 }, text = { Text("Warga (${state.npcs.size})") })
            Tab(selected = tabIndex == 2, onClick = { tabIndex = 2 }, text = { Text("Wilayah") })
            Tab(selected = tabIndex == 3, onClick = { tabIndex = 3 }, text = { Text("Simpan") })
        }

        when (tabIndex) {
            0 -> LazyColumn(
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("Telemetri Desa Everdale", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
                            Text(
                                "Populasi: ${state.npcs.size} / Kapasitas Hunian: ${state.housingCapacity} • Dewasa: ${state.adultCount}",
                                style = MaterialTheme.typography.bodyMedium
                            )
                            Text(
                                "Pangan: ${state.economy.foodSupply} • Kayu: ${state.economy.woodSupply} • Batu: ${state.economy.stoneSupply} • Bijih: ${state.economy.oreSupply}",
                                style = MaterialTheme.typography.labelSmall
                            )
                            Text(
                                "Kemakmuran: ${state.economy.prosperity}% • Bangunan: ${state.buildings.size}",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.secondary
                            )
                        }
                    }
                }
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        Button(
                            onClick = onForceArchitect,
                            modifier = Modifier.weight(1f).testTag("force_architect_button")
                        ) {
                            Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Evaluasi AI")
                        }
                        OutlinedButton(
                            onClick = onDonateVillage,
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Rounded.VolunteerActivism, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Sumbang Bahan")
                        }
                    }
                }
                state.architect.activeProject?.let { proj ->
                    item {
                        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text("Proyek Aktif: ${proj.targetName}", style = MaterialTheme.typography.titleSmall)
                                Text("Tahap: ${proj.stage.displayName} • Pekerja: ${proj.assignedWorkerIds.size} Builder", style = MaterialTheme.typography.bodyMedium)
                                LinearProgressIndicator(
                                    progress = { proj.progress },
                                    modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp))
                                )
                            }
                        }
                    }
                }
                item {
                    Text("Log Keputusan AI World Architect", style = MaterialTheme.typography.titleSmall)
                }
                items(state.architect.eventLog.reversed()) { log ->
                    Text("• $log", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }

            1 -> LazyColumn(
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(state.npcs) { npc ->
                    Card(
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
                        modifier = Modifier.clickable { onSelectNpc(npc.id) }
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    "${npc.name} (${npc.ageYears} th • ${npc.lifeStage.displayName})",
                                    style = MaterialTheme.typography.titleSmall
                                )
                                Text(
                                    "${npc.occupation.displayName} • ${npc.currentAction}",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.primary
                                )
                            }
                            Text("${npc.happiness.toInt()}% Senang", style = MaterialTheme.typography.labelSmall)
                        }
                    }
                }
            }

            2 -> LazyColumn(
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                            Text("Telemetri Engine Real-Time", style = MaterialTheme.typography.titleSmall)
                            Text(
                                "Render: ${state.performance.fps} FPS • Chunk Aktif: ${state.performance.activeChunks} • Bangunan Terlihat: ${state.performance.visibleBuildings}/${state.buildings.size}",
                                style = MaterialTheme.typography.bodyMedium
                            )
                            Text(
                                "AI NPC: ${state.performance.fullAiNpcs} Penuh (A*) • ${state.performance.backgroundAiNpcs} Latar Belakang",
                                style = MaterialTheme.typography.labelSmall
                            )
                            Text(
                                "Tingkat Pekerjaan: ${state.economy.employmentRate}% • Kemakmuran Global: ${state.economy.prosperity}%",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }
                    }
                }
                item {
                    Text("Jaringan Permukiman & Wilayah", style = MaterialTheme.typography.titleSmall)
                }
                items(state.regions) { reg ->
                    val localPop = state.npcs.count { it.homeRegionId == reg.id }
                    val localBld = state.buildings.count { it.regionId == reg.id }
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(reg.name, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
                                Text(
                                    "(${reg.centerX.toInt()}, ${reg.centerZ.toInt()})",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Text("Spesialisasi: ${reg.specialty}", style = MaterialTheme.typography.bodyMedium)
                            Text(
                                "Warga: $localPop • Bangunan: $localBld • Kemakmuran: ${reg.prosperity}%",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.secondary
                            )
                            LinearProgressIndicator(
                                progress = { (reg.prosperity / 100f).coerceIn(0f, 1f) },
                                modifier = Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(4.dp))
                            )
                        }
                    }
                }
                if (state.economy.tradeHistory.isNotEmpty()) {
                    item {
                        Text("Log Niaga & Karavan Antarkota", style = MaterialTheme.typography.titleSmall)
                    }
                    items(state.economy.tradeHistory.reversed()) { trade ->
                        Text("• $trade", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }

            3 -> Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    "Simpanan menggunakan skema JSON berversi dengan cadangan otomatis (.bak) untuk mencegah kehilangan progres.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Button(
                    onClick = onSaveGame,
                    modifier = Modifier.fillMaxWidth().height(48.dp).testTag("manual_save_button")
                ) {
                    Icon(Icons.Rounded.Save, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Simpan Dunia & AI Architect Sekarang")
                }
                OutlinedButton(
                    onClick = onReturnToTitle,
                    modifier = Modifier.fillMaxWidth().height(48.dp).testTag("return_to_title_button")
                ) {
                    Icon(Icons.AutoMirrored.Rounded.Logout, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Kembali ke Menu Utama")
                }
                OutlinedButton(
                    onClick = { confirmReset = true },
                    colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error),
                    modifier = Modifier.fillMaxWidth().height(48.dp)
                ) {
                    Icon(Icons.Rounded.Delete, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Reset & Buat Dunia Baru")
                }
            }
        }
    }

    if (confirmReset) {
        AlertDialog(
            onDismissRequest = { confirmReset = false },
            title = { Text("Buat Dunia Baru?") },
            text = { Text("Semua bangunan, warga, dan progres tersimpan saat ini akan diganti dengan Desa Everdale yang baru.") },
            confirmButton = {
                Button(
                    onClick = {
                        confirmReset = false
                        onResetWorld()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error)
                ) { Text("Reset Dunia") }
            },
            dismissButton = {
                TextButton(onClick = { confirmReset = false }) { Text("Batal") }
            }
        )
    }
}

@Composable
private fun QuestsContent(state: EverworldUiState) {
    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        items(state.quests) { q ->
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(q.title, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
                        if (q.isCompleted) {
                            Icon(Icons.Rounded.CheckCircle, contentDescription = "Selesai", tint = MaterialTheme.colorScheme.secondary)
                        }
                    }
                    Text(q.description, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    LinearProgressIndicator(
                        progress = { q.progressRatio },
                        modifier = Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(4.dp))
                    )
                    Text(
                        "Progres: ${q.currentCount}/${q.targetCount} • Hadiah: ${q.rewardCoins} Koin, ${q.rewardXp} XP",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Panduan Kontrol Sentuh & PC", style = MaterialTheme.typography.titleSmall)
                    Text("• Joystick Kiri / WASD: Berjalan & Berenang di air", style = MaterialTheme.typography.bodyMedium)
                    Text("• LOMPAT / SPACE: Lompat dengan jump buffer & coyote time", style = MaterialTheme.typography.bodyMedium)
                    Text("• Merunduk (C) / Lari (Shift): Stealth dekat satwa atau lari cepat", style = MaterialTheme.typography.bodyMedium)
                    Text("• AKSI (E) / Ketuk objek: Tebang pohon, tambang batu, bicara warga, atau periksa bangunan", style = MaterialTheme.typography.bodyMedium)
                    Text("• Reset Kamera (R): Mengembalikan sudut pandang kamera ke posisi standar", style = MaterialTheme.typography.bodyMedium)
                }
            }
        }
    }
}

@Composable
private fun EntityInspectorContent(
    state: EverworldUiState,
    onRepairBuilding: (String) -> Unit,
    onRemovePlayerBuilding: (String) -> Unit,
    onEnterInterior: (String) -> Unit,
    onTalkToNpc: (String) -> Unit,
    onGatherNode: (String) -> Unit
) {
    val target = state.selectedTarget ?: return
    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        when (target) {
            is WorldSelection.SelectedNpc -> {
                val npc: NpcEntity? = state.npcs.firstOrNull { it.id == target.npcId }
                if (npc != null) {
                    val playerRelation = npc.relationships["player"] ?: 10
                    item {
                        Text("${npc.name} • ${npc.occupation.displayName}", style = MaterialTheme.typography.headlineSmall)
                        Text(
                            "Usia ${npc.ageYears} th (${npc.lifeStage.displayName}) • Sifat: ${npc.personality.displayName} • Koin: ${npc.coins}",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    item {
                        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
                            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text("Aktivitas Saat Ini: ${npc.currentAction}", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
                                Text("Keahlian: Lv.${npc.skillLevel}/5 • Relasi denganmu: $playerRelation/100", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.secondary)
                                Text("Energi: ${npc.energy.toInt()}% • Kenyang: ${npc.hunger.toInt()}% • Sosial: ${npc.social.toInt()}%", style = MaterialTheme.typography.labelSmall)
                                val partnerName = npc.partnerId?.let { pid -> state.npcs.firstOrNull { it.id == pid }?.name } ?: "Belum menikah"
                                val childrenNames = npc.childrenIds.mapNotNull { cid -> state.npcs.firstOrNull { it.id == cid }?.name }
                                Text("Pasangan: $partnerName", style = MaterialTheme.typography.bodyMedium)
                                if (childrenNames.isNotEmpty()) {
                                    Text("Anak: ${childrenNames.joinToString(", ")}", style = MaterialTheme.typography.bodyMedium)
                                }
                            }
                        }
                    }
                    item {
                        Button(
                            onClick = { onTalkToNpc(npc.id) },
                            modifier = Modifier.fillMaxWidth().testTag("talk_npc_button")
                        ) {
                            Text("Ajak Bicara (+Relasi & XP)")
                        }
                    }
                    item { Text("Memori & Riwayat Hidup", style = MaterialTheme.typography.titleSmall) }
                    items(npc.memoryLog.reversed()) { mem ->
                        Text("• $mem", style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }

            is WorldSelection.SelectedBuilding -> {
                val bld = state.buildings.firstOrNull { it.id == target.buildingId }
                if (bld != null) {
                    item {
                        Text(bld.name, style = MaterialTheme.typography.headlineSmall)
                        Text(
                            "Tipe: ${bld.type.displayName} Lv.${bld.level} • Kondisi: ${bld.condition.toInt()}%",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        if (bld.builtByArchitect) {
                            Text("Dibangun secara otonom oleh AI World Architect", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                        } else if (bld.isPlayerBuilt) {
                            Text("Dibangun oleh Pemain", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.secondary)
                        }
                    }
                    if (bld.hasInterior) {
                        item {
                            Button(
                                onClick = { onEnterInterior(bld.id) },
                                modifier = Modifier.fillMaxWidth().testTag("enter_interior_button")
                            ) {
                                Icon(Icons.Rounded.DoorFront, contentDescription = null)
                                Spacer(Modifier.width(8.dp))
                                Text("Masuk ke Interior")
                            }
                        }
                    }
                    if (bld.furniture.isNotEmpty()) {
                        item {
                            Text("Interior & Perabot: ${bld.furniture.joinToString(", ")}", style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                    if (bld.needsRepair || bld.condition < 90f) {
                        item {
                            Button(onClick = { onRepairBuilding(bld.id) }, modifier = Modifier.fillMaxWidth()) {
                                Icon(Icons.Rounded.Build, contentDescription = null)
                                Spacer(Modifier.width(8.dp))
                                Text("Perbaiki Bangunan (2 Kayu, 1 Batu)")
                            }
                        }
                    }
                    if (bld.isPlayerBuilt) {
                        item {
                            OutlinedButton(
                                onClick = { onRemovePlayerBuilding(bld.id) },
                                colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text("Bongkar Bangunan (Kembalikan 50% Bahan)")
                            }
                        }
                    }
                }
            }

            is WorldSelection.SelectedNode -> {
                val node = state.resourceNodes.firstOrNull { it.id == target.nodeId }
                if (node != null) {
                    item {
                        Text(node.type.displayName, style = MaterialTheme.typography.headlineSmall)
                        Text(
                            "Menghasilkan: ${node.type.yieldItem.displayName} • Tersisa: ${node.remaining} unit",
                            style = MaterialTheme.typography.bodyMedium
                        )
                        Text(
                            "Dekati objek ini lalu tekan Kumpulkan atau tombol AKSI untuk menambang atau memanen.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    item {
                        Button(
                            onClick = { onGatherNode(node.id) },
                            enabled = node.remaining > 0,
                            modifier = Modifier.fillMaxWidth().testTag("gather_node_button")
                        ) {
                            Text(if (node.remaining > 0) "Kumpulkan ${node.type.yieldItem.displayName}" else "Menunggu Tumbuh Kembali")
                        }
                    }
                }
            }
        }
    }
}
