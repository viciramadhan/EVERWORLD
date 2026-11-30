package com.example.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp

private val EverworldDarkColorScheme = darkColorScheme(
    primary = SunlitGold,
    onPrimary = EverworldObsidian,
    primaryContainer = SunlitGoldContainer,
    onPrimaryContainer = ParchmentLight,
    secondary = MeadowEmerald,
    onSecondary = EverworldObsidian,
    secondaryContainer = MeadowEmeraldContainer,
    onSecondaryContainer = ParchmentLight,
    tertiary = RiverTeal,
    onTertiary = EverworldObsidian,
    background = EverworldObsidian,
    onBackground = ParchmentLight,
    surface = EverworldSurface,
    onSurface = ParchmentLight,
    surfaceVariant = EverworldSurfaceElevated,
    onSurfaceVariant = ParchmentMuted,
    outline = OutlineForest,
    error = CrimsonAlert,
    onError = ParchmentLight
)

val EverworldShapes = Shapes(
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(22.dp)
)

@Composable
fun EverworldTheme(
    content: @Composable () -> Unit
) {
    MaterialTheme(
        colorScheme = EverworldDarkColorScheme,
        typography = EverworldTypography,
        shapes = EverworldShapes,
        content = content
    )
}
