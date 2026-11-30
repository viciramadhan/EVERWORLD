package com.example.everworld.ui.sheets

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Gavel
import androidx.compose.material.icons.rounded.Pets
import androidx.compose.material.icons.rounded.Science
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.example.everworld.model.EverworldUiState
import com.example.everworld.model.GameTechTree
import com.example.everworld.model.ResourceItem
import com.example.everworld.model.TechNode
import com.example.everworld.model.VillagePolicy
import com.example.everworld.model.WildlifeKind

@Composable
fun TechAndMagicContent(
    state: EverworldUiState,
    onResearch: (TechNode) -> Unit
) {
    val ore = state.player.inventory[ResourceItem.ORE] ?: 0
    val crystal = state.player.inventory[ResourceItem.MANA_CRYSTAL] ?: 0

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Riset Teknologi & Ilmu Aether", style = MaterialTheme.typography.titleSmall)
                    Text(
                        "Sumber Daya Risetmu: ${state.player.coins} Koin • $ore Bijih Besi • $crystal Kristal Aether",
                        style = MaterialTheme.typography.labelMedium
                    )
                    Text(
                        "Teknologi Terbuka: ${state.unlockedTechIds.size}/${GameTechTree.all.size}",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
            }
        }
        items(GameTechTree.all) { tech ->
            val unlocked = tech.id in state.unlockedTechIds
            val canAfford = state.player.coins >= tech.coinCost && ore >= tech.oreCost && crystal >= tech.crystalCost
            Card(
                colors = CardDefaults.cardColors(
                    containerColor = if (unlocked) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.65f) else MaterialTheme.colorScheme.surfaceVariant
                ),
                border = if (unlocked) BorderStroke(1.dp, MaterialTheme.colorScheme.primary) else null
            ) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(tech.name, style = MaterialTheme.typography.titleSmall)
                            Text(tech.branch, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.secondary)
                        }
                        if (unlocked) {
                            Icon(Icons.Rounded.CheckCircle, contentDescription = "Aktif", tint = MaterialTheme.colorScheme.primary)
                        } else {
                            Icon(Icons.Rounded.Science, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    Text(tech.description, style = MaterialTheme.typography.bodyMedium)
                    Text("Efek: ${tech.bonusText}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                    if (!unlocked) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                "Biaya: ${tech.coinCost} Koin, ${tech.oreCost} Bijih, ${tech.crystalCost} Kristal",
                                style = MaterialTheme.typography.labelSmall,
                                color = if (canAfford) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.error
                            )
                            Button(onClick = { onResearch(tech) }, enabled = canAfford) {
                                Text("Teliti")
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun SocietyAndPoliticsContent(
    state: EverworldUiState,
    onEnactPolicy: (VillagePolicy) -> Unit
) {
    val deerCount = state.wildlife.count { it.kind == WildlifeKind.DEER }
    val foxCount = state.wildlife.count { it.kind == WildlifeKind.FOX }
    val boarCount = state.wildlife.count { it.kind == WildlifeKind.BOAR }
    val wispCount = state.wildlife.count { it.kind == WildlifeKind.SPIRIT_WISP }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.Gavel, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Dewan & Politik Permukiman", style = MaterialTheme.typography.titleSmall)
                    }
                    Text(
                        "Pemimpin Dewan: ${state.society.councilLeaderName} • Harmoni Wilayah: ${state.society.regionalHarmony}%",
                        style = MaterialTheme.typography.bodyMedium
                    )
                    Text(
                        "Pajak Aktif: ${state.society.taxRatePct}% • Kebijakan: ${state.society.activePolicy.displayName}",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.Pets, contentDescription = null, tint = MaterialTheme.colorScheme.secondary, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Ekologi Satwa Liar Hidup (${state.wildlife.size})", style = MaterialTheme.typography.titleSmall)
                    }
                    Text(
                        "Rusa Lembah: $deerCount • Rubah Hutan: $foxCount • Babi Rimba: $boarCount • Kunang Aether: $wispCount",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Text(
                        "Iklim: ${state.time.season.displayName} • Cuaca: ${state.weather.displayName}",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.secondary
                    )
                }
            }
        }
        item {
            Text("Pilih Kebijakan & Dekrit Desa", style = MaterialTheme.typography.titleSmall)
        }
        items(VillagePolicy.entries) { policy ->
            val active = state.society.activePolicy == policy
            Card(
                colors = CardDefaults.cardColors(
                    containerColor = if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant
                ),
                border = if (active) BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary) else null,
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onEnactPolicy(policy) }
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(policy.displayName, style = MaterialTheme.typography.titleSmall)
                        Text(policy.effectDesc, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    if (active) {
                        Icon(Icons.Rounded.AutoAwesome, contentDescription = "Berlaku", tint = MaterialTheme.colorScheme.primary)
                    }
                }
            }
        }
    }
}
