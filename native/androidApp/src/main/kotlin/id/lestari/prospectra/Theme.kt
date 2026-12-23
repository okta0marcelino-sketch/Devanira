package id.lestari.prospectra

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Colours Material has no name for: a badge's paper and its ink. */
data class Tones(val good: Pair<Color, Color>, val warn: Pair<Color, Color>, val bad: Pair<Color, Color>, val neutral: Pair<Color, Color>, val gold: Color)

val LocalTones = staticCompositionLocalOf<Tones> { error("no theme") }
val LocalWords = staticCompositionLocalOf { Words("en") }

private val light = lightColorScheme(
    primary = Color(0xFF193C33), onPrimary = Color.White, secondary = Color(0xFF193C33), background = Color(0xFFF8F7F4), onBackground = Color(0xFF151918),
    surface = Color(0xFFF8F7F4), onSurface = Color(0xFF151918), onSurfaceVariant = Color(0xFF56615D), surfaceContainerLowest = Color.White,
    surfaceContainerLow = Color(0xFFF8F7F4), surfaceContainer = Color(0xFFF8F7F4), surfaceContainerHigh = Color.White, surfaceContainerHighest = Color(0xFFF0EEE8),
    outline = Color(0xFF87918D), outlineVariant = Color(0xFFE2DFD6), secondaryContainer = Color(0xFFE4EDE9), onSecondaryContainer = Color(0xFF193C33),
    error = Color(0xFF713E49), onError = Color.White, errorContainer = Color(0xFFF5E9EC), onErrorContainer = Color(0xFF713E49),
    inverseSurface = Color(0xFF151918), inverseOnSurface = Color(0xFFF8F7F4),
)
private val dark = darkColorScheme(
    primary = Color(0xFFA9CFC0), onPrimary = Color(0xFF10211B), secondary = Color(0xFFA9CFC0), background = Color(0xFF111715), onBackground = Color(0xFFEEECE5),
    surface = Color(0xFF111715), onSurface = Color(0xFFEEECE5), onSurfaceVariant = Color(0xFFA9B4AF), surfaceContainerLowest = Color(0xFF18201D),
    surfaceContainerLow = Color(0xFF111715), surfaceContainer = Color(0xFF111715), surfaceContainerHigh = Color(0xFF18201D), surfaceContainerHighest = Color(0xFF1F2925),
    outline = Color(0xFF74817B), outlineVariant = Color(0xFF2E3934), secondaryContainer = Color(0xFF20322B), onSecondaryContainer = Color(0xFFA9CFC0),
    error = Color(0xFFE5A9B5), onError = Color(0xFF2B1017), errorContainer = Color(0xFF35232A), onErrorContainer = Color(0xFFE5A9B5),
    inverseSurface = Color(0xFFEEECE5), inverseOnSurface = Color(0xFF151918),
)

private fun tones(night: Boolean) = if (night) Tones(
    good = Color(0xFF20322B) to Color(0xFFA9CFC0), warn = Color(0xFF332C1D) to Color(0xFFEEECE5), bad = Color(0xFF35232A) to Color(0xFFE5A9B5),
    neutral = Color(0xFF1F2925) to Color(0xFFEEECE5), gold = Color(0xFFD6BA85),
) else Tones(
    good = Color(0xFFE4EDE9) to Color(0xFF193C33), warn = Color(0xFFF6EEDD) to Color(0xFF151918), bad = Color(0xFFF5E9EC) to Color(0xFF713E49),
    neutral = Color(0xFFF0EEE8) to Color(0xFF151918), gold = Color(0xFFCEAF75),
)

private val serif = FontFamily(Font(R.font.source_serif, FontWeight.Medium))
private fun editorial(size: Int, line: Int) = TextStyle(fontFamily = serif, fontWeight = FontWeight.Medium, fontSize = size.sp, lineHeight = line.sp)
private fun plain(size: Int, line: Int, weight: FontWeight = FontWeight.Normal) =
    TextStyle(fontFamily = FontFamily.SansSerif, fontWeight = weight, fontSize = size.sp, lineHeight = line.sp, fontFeatureSettings = "tnum")

private val type = Typography(
    headlineLarge = editorial(30, 36), headlineMedium = editorial(26, 32), titleLarge = editorial(21, 28), titleMedium = plain(16, 24, FontWeight.Medium),
    titleSmall = plain(14, 20, FontWeight.Medium), bodyLarge = plain(16, 25), bodyMedium = plain(14, 21), bodySmall = plain(13, 18),
    labelLarge = plain(15, 20, FontWeight.Medium), labelMedium = plain(12, 16, FontWeight.Medium), labelSmall = plain(12, 16, FontWeight.Medium),
)

@Composable
fun ProspectraTheme(theme: String, locale: String, content: @Composable () -> Unit) {
    val night = when (theme) { "dark" -> true; "light" -> false; else -> isSystemInDarkTheme() }
    CompositionLocalProvider(LocalTones provides tones(night), LocalWords provides Words(locale)) {
        MaterialTheme(
            if (night) dark else light, typography = type,
            shapes = Shapes(RoundedCornerShape(6.dp), RoundedCornerShape(6.dp), RoundedCornerShape(8.dp), RoundedCornerShape(12.dp), RoundedCornerShape(12.dp)), content = content,
        )
    }
}
