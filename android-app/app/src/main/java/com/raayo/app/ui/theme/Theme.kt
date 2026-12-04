package com.raayo.app.ui.theme

import androidx.compose.foundation.text.selection.LocalTextSelectionColors
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.raayo.app.R

/** Raayo's indigo system, taken from the web app's Tailwind tokens. */
object C {
    val Brand50 = Color(0xFFF1EFFC)
    val Brand100 = Color(0xFFE7E3FA)
    val Brand200 = Color(0xFFCFC7F4)
    val Brand300 = Color(0xFFAC9DEC)
    val Brand400 = Color(0xFF8875E2)
    val Brand500 = Color(0xFF6A52D4)
    val Brand600 = Color(0xFF4C37B3)
    val Brand700 = Color(0xFF27187E)
    val Brand800 = Color(0xFF1E1263)
    val Brand900 = Color(0xFF150C48)
    val Brand950 = Color(0xFF0E0833)

    /** Landing hero: the print-blue of the crystal-ball artwork. */
    val Hero = Color(0xFF2410A4)
    val HeroTop = Color(0xFF2C14B2)
    val HeroDeep = Color(0xFF160378)
    val HeroInk = Color(0xFF1A0B5E)
    val HeroSoft = Color(0xFFC9BEFF)

    val Bg = Color(0xFFF7F7FF)
    val Surface = Color.White
    val Ink = Color(0xFF150C48)
    val InkSoft = Color(0xFF3D3766)
    val Muted = Color(0xFF8A86A8)
    val Line = Color(0xFFE8E6F4)
    val Chip = Color(0xFFF0EFF8)

    val Up = Color(0xFF12A867)
    val UpSoft = Color(0xFFE6F7EF)
    val Down = Color(0xFFE5484D)
    val DownSoft = Color(0xFFFDECEC)
    val Gold = Color(0xFFF2B43A)
    val Amber = Color(0xFFB7791F)
    val AmberSoft = Color(0xFFFDF5E6)
    val Sky = Color(0xFF2F7FD6)
}

/** Accent gradients for topic tiles (same names as the web's accent palette). */
val accents: Map<String, Pair<Color, Color>> = mapOf(
    "violet" to (Color(0xFF8B5CF6) to Color(0xFF5B21B6)),
    "indigo" to (Color(0xFF6A52D4) to Color(0xFF27187E)),
    "emerald" to (Color(0xFF34D399) to Color(0xFF047857)),
    "rose" to (Color(0xFFFB7185) to Color(0xFFBE123C)),
    "sky" to (Color(0xFF38BDF8) to Color(0xFF0369A1)),
    "amber" to (Color(0xFFFBBF24) to Color(0xFFB45309)),
    "orange" to (Color(0xFFFB923C) to Color(0xFFC2410C)),
    "slate" to (Color(0xFF94A3B8) to Color(0xFF334155)),
)

val Outfit = FontFamily(
    Font(R.font.outfit_light, FontWeight.Light),
    Font(R.font.outfit_regular, FontWeight.Normal),
    Font(R.font.outfit_medium, FontWeight.Medium),
    Font(R.font.outfit_semibold, FontWeight.SemiBold),
    Font(R.font.outfit_semibold, FontWeight.Bold),
)

fun font(
    size: TextUnit,
    weight: FontWeight = FontWeight.Normal,
    color: Color = C.Ink,
    tracking: TextUnit = 0.sp,
    lineHeight: TextUnit = TextUnit.Unspecified,
) = TextStyle(
    fontFamily = Outfit,
    fontSize = size,
    fontWeight = weight,
    color = color,
    letterSpacing = tracking,
    lineHeight = lineHeight,
)

object T {
    val Display = font(34.sp, FontWeight.SemiBold, tracking = (-0.02).em, lineHeight = 38.sp)
    val H1 = font(26.sp, FontWeight.SemiBold, tracking = (-0.015).em, lineHeight = 30.sp)
    val H2 = font(20.sp, FontWeight.SemiBold, tracking = (-0.01).em, lineHeight = 25.sp)
    val H3 = font(16.sp, FontWeight.SemiBold, lineHeight = 21.sp)
    val Body = font(15.sp, lineHeight = 21.sp, color = C.InkSoft)
    val BodyStrong = font(15.sp, FontWeight.Medium, lineHeight = 21.sp)
    val Small = font(13.sp, lineHeight = 18.sp, color = C.Muted)
    val Caption = font(11.sp, FontWeight.Medium, color = C.Muted, tracking = 0.08.em)
    val Number = font(15.sp, FontWeight.SemiBold)
}

@Composable
fun RaayoTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = lightColorScheme(
            primary = C.Brand700,
            onPrimary = Color.White,
            secondary = C.Brand500,
            background = C.Bg,
            surface = C.Surface,
            onSurface = C.Ink,
            onBackground = C.Ink,
            outline = C.Line,
        ),
    ) {
        CompositionLocalProvider(
            LocalTextSelectionColors provides TextSelectionColors(C.Brand500, C.Brand200),
            content = content,
        )
    }
}
