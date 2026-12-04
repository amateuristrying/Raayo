package com.raayo.app.ui.components

import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.raayo.app.ui.theme.C

private val cache = HashMap<String, ImageVector>()

/** A lucide line icon by name, built once and cached. Unknown names fall back to "sparkles". */
fun icon(name: String, stroke: Float = 2f): ImageVector = cache.getOrPut("$name@$stroke") {
    val paths = iconPaths[name] ?: iconPaths.getValue("sparkles")
    val builder = ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f)
    paths.forEach { d ->
        builder.addPath(
            pathData = PathParser().parsePathString(d).toNodes(),
            fill = null,
            stroke = SolidColor(Color.Black),
            strokeLineWidth = stroke,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        )
    }
    builder.build()
}

@Composable
fun Ico(name: String, modifier: Modifier = Modifier, size: Dp = 22.dp, tint: Color = C.Ink, stroke: Float = 2f) {
    Icon(icon(name, stroke), contentDescription = null, tint = tint, modifier = modifier.size(size))
}

/** Topic glyph names used by the web app's data, mapped to lucide icons. */
val glyphIcons = mapOf(
    "cricket" to "trophy", "trophy" to "medal", "film" to "clapperboard", "camera" to "video",
    "government" to "landmark", "money" to "coins", "bank" to "building-2", "election" to "vote",
    "ai" to "cpu", "chart" to "chart-line", "rocket" to "rocket", "festival" to "sparkles",
    "flame" to "flame", "drama" to "drama", "football" to "goal", "business" to "briefcase",
    "phone" to "smartphone", "energy" to "zap", "lotus" to "flower-2", "science" to "flask-conical",
    "stadium" to "building-2", "tech" to "monitor", "broom" to "brush", "hand" to "hand",
    "lion" to "paw-print", "tv" to "tv", "star" to "star", "car" to "car", "globe" to "globe",
    "education" to "graduation-cap", "weather" to "cloud-sun", "gaming" to "gamepad-2", "hourglass" to "hourglass",
)

fun glyphIcon(glyph: String?): String = glyphIcons[glyph] ?: "sparkles"
