package com.raayo.app.ui.landing

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PointMode
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.imageResource
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.sp
import com.raayo.app.R
import com.raayo.app.ui.motion.Ease
import com.raayo.app.ui.theme.Outfit
import kotlinx.coroutines.delay
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.random.Random

// Geometry of the glass in the artwork, as fractions of its width/height.
private const val ART_W = 852f
private const val ART_H = 1000f
private const val BALL_CX = 0.4953f
private const val BALL_CY = 0.508f
private const val BALL_RX = 0.3545f
private const val BALL_RY = 0.316f

/** Gentle device-tilt parallax from the accelerometer, low-pass filtered, in -1..1. */
@Composable
fun rememberTilt(): MutableState<Offset> {
    val context = LocalContext.current
    val tilt = remember { mutableStateOf(Offset.Zero) }
    DisposableEffect(Unit) {
        val sm = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
        val sensor = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
        var x = 0f; var y = 0f
        val listener = object : SensorEventListener {
            override fun onSensorChanged(e: SensorEvent) {
                x += ((-e.values[0] / 4.5f).coerceIn(-1f, 1f) - x) * 0.08f
                y += (((e.values[1] - 6.5f) / 4.5f).coerceIn(-1f, 1f) - y) * 0.08f
                tilt.value = Offset(x, y)
            }
            override fun onAccuracyChanged(s: Sensor?, a: Int) {}
        }
        sensor?.let { sm.registerListener(listener, it, SensorManager.SENSOR_DELAY_GAME) }
        onDispose { sm.unregisterListener(listener) }
    }
    return tilt
}

private class Token(val kind: Int, val x: Float, val y: Float, val size: Float, val period: Float, val phase: Float, val bold: Boolean)

// Floating readings inside the glass: kind 0 = "Yes", 1 = "No", 2 = percent, 3 = points, 4 = "Buy", 5 = volume.
private val tokens = listOf(
    Token(2, 0.56f, 0.10f, 30f, 7.0f, 0.00f, true), Token(2, 0.36f, 0.16f, 15f, 5.5f, 0.40f, false),
    Token(0, 0.40f, 0.30f, 20f, 6.0f, 0.15f, false), Token(1, 0.44f, 0.38f, 22f, 6.4f, 0.55f, false),
    Token(2, 0.70f, 0.33f, 40f, 8.0f, 0.30f, true), Token(2, 0.22f, 0.40f, 18f, 6.6f, 0.70f, false),
    Token(0, 0.15f, 0.47f, 38f, 7.4f, 0.85f, true), Token(3, 0.52f, 0.49f, 16f, 5.2f, 0.25f, false),
    Token(0, 0.50f, 0.60f, 19f, 6.2f, 0.45f, false), Token(0, 0.70f, 0.60f, 20f, 7.0f, 0.10f, false),
    Token(2, 0.86f, 0.58f, 40f, 8.4f, 0.60f, true), Token(1, 0.70f, 0.67f, 34f, 7.6f, 0.95f, true),
    Token(3, 0.20f, 0.70f, 17f, 5.8f, 0.35f, false), Token(4, 0.47f, 0.73f, 17f, 6.0f, 0.75f, false),
    Token(1, 0.48f, 0.81f, 40f, 7.2f, 0.20f, true), Token(2, 0.63f, 0.81f, 26f, 6.8f, 0.65f, true),
    Token(3, 0.79f, 0.76f, 17f, 6.2f, 0.05f, false), Token(5, 0.47f, 0.89f, 17f, 7.8f, 0.50f, false),
    Token(0, 0.80f, 0.86f, 38f, 7.0f, 0.40f, true), Token(2, 0.68f, 0.90f, 17f, 6.0f, 0.90f, false),
)

private class Spark(val x: Float, val speed: Float, val size: Float, val phase: Float)
private val sparks = List(26) { val r = Random(it * 31 + 7); Spark(r.nextFloat(), 0.04f + r.nextFloat() * 0.07f, 1f + r.nextFloat() * 2.2f, r.nextFloat()) }

/** Smooth, endless "price" signal: layered sines, jagged at high frequency like a live chart. */
private fun signal(u: Float, seed: Int): Float {
    val s = seed * 1.7f
    return (0.55f * sin(u * 1.3f + s) + 0.28f * sin(u * 3.1f + s * 2.3f) + 0.14f * sin(u * 7.9f + s * 0.7f) +
        0.08f * sin(u * 19f + s * 5.1f) + 0.05f * sin(u * 41f + s * 1.9f))
}

/**
 * The landing artwork, alive: halftone "development" from the glass outward, a
 * rotating globe grid, live price lines, readings that flicker in and out like
 * visions, rising sparks, a travelling rim highlight and tilt parallax.
 */
@Composable
fun CrystalBall(modifier: Modifier = Modifier, tilt: Offset = Offset.Zero) {
    val base = ImageBitmap.imageResource(R.drawable.raayo_art_base)
    val hands = ImageBitmap.imageResource(R.drawable.raayo_art_hands)
    val measurer = rememberTextMeasurer(cacheSize = 64)
    val develop = remember { Animatable(0f) }
    val visions = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        delay(180)
        develop.animateTo(1f, tween(2100, easing = Ease.Power3Out))
    }
    LaunchedEffect(Unit) {
        delay(1150)
        visions.animateTo(1f, tween(1400, easing = Ease.Power3Out))
    }
    val time by produceState(0f) {
        var start = -1L
        while (true) androidx.compose.runtime.withFrameNanos { now ->
            if (start < 0) start = now
            value = (now - start) / 1e9f
        }
    }
    val layouts = remember { HashMap<String, TextLayoutResult>() }

    Canvas(modifier.aspectRatio(ART_W / ART_H).graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }) {
        val w = size.width; val h = size.height
        val center = Offset(w * BALL_CX, h * BALL_CY)
        val rx = w * BALL_RX; val ry = h * BALL_RY
        val shift = Offset(tilt.x * w * 0.012f, tilt.y * h * 0.008f)
        val dev = develop.value
        val breathe = 1f + 0.006f * sin(time * 0.9f)

        withTransform({
            translate(shift.x, shift.y)
            scale(breathe, breathe, center)
        }) {
            masked(dev, center) { drawArt(base) }

            // Inside the glass, drawn behind the fingers, with deeper parallax.
            val glass = Path().apply { addOval(Rect(center.x - rx, center.y - ry, center.x + rx, center.y + ry)) }
            clipPath(glass) {
                translate(tilt.x * w * 0.018f, tilt.y * h * 0.012f) {
                    drawVisions(time, visions.value, center, rx, ry, measurer, layouts)
                }
            }
            drawRimHighlight(time, visions.value, center, rx * 1.03f, ry * 1.025f)
            masked(dev, center) { drawArt(hands) }
        }
        // Melt the artwork's top and bottom edges into the backdrop.
        drawRect(
            Brush.verticalGradient(0f to Color.Transparent, 0.07f to Color.Black, 0.90f to Color.Black, 1f to Color.Transparent),
            blendMode = BlendMode.DstIn,
        )
    }
}

private fun DrawScope.drawArt(image: ImageBitmap) =
    drawImage(image, srcOffset = IntOffset.Zero, srcSize = IntSize(image.width, image.height), dstSize = IntSize(size.width.roundToInt(), size.height.roundToInt()))

/** Draws [content] through a halftone mask that "develops" outward from the glass. */
private inline fun DrawScope.masked(progress: Float, origin: Offset, content: DrawScope.() -> Unit) {
    if (progress >= 1f) { content(); return }
    val maxD = max(hypot(origin.x, origin.y), max(hypot(size.width - origin.x, origin.y), max(hypot(origin.x, size.height - origin.y), hypot(size.width - origin.x, size.height - origin.y))))
    val band = maxD * 0.32f
    val outer = progress * (maxD + band)
    val inner = outer - band
    drawIntoCanvas { canvas ->
        canvas.saveLayer(Rect(Offset.Zero, size), Paint())
        if (inner > 0) drawCircle(Color.White, inner, origin)
        val step = size.width / 110f
        val buckets = Array(7) { ArrayList<Offset>() }
        var y = step / 2
        while (y < size.height) {
            var x = step / 2
            while (x < size.width) {
                val d = hypot(x - origin.x, y - origin.y)
                if (d in inner..outer) {
                    val f = ((outer - d) / band).coerceIn(0f, 1f)
                    buckets[min(6, (f * 7).toInt())].add(Offset(x, y))
                }
                x += step
            }
            y += step
        }
        buckets.forEachIndexed { i, pts ->
            if (pts.isNotEmpty()) drawPoints(pts, PointMode.Points, Color.White, strokeWidth = step * (0.25f + i * 0.17f), cap = StrokeCap.Round)
        }
        canvas.saveLayer(Rect(Offset.Zero, size), Paint().apply { blendMode = BlendMode.SrcIn })
        content()
        canvas.restore()
        canvas.restore()
    }
}

private fun DrawScope.drawVisions(t: Float, inAlpha: Float, c: Offset, rx: Float, ry: Float, measurer: TextMeasurer, layouts: HashMap<String, TextLayoutResult>) {
    if (inAlpha <= 0f) return
    val white = Color.White
    // Inner glow, breathing.
    drawCircle(
        Brush.radialGradient(listOf(Color(0xFF8E7BFF).copy(alpha = 0.30f * inAlpha * (0.8f + 0.2f * sin(t * 1.1f))), Color.Transparent), c.copy(y = c.y - ry * 0.15f), rx * 1.05f),
        radius = rx * 1.05f, center = c.copy(y = c.y - ry * 0.15f),
    )
    // Globe grid, slowly turning.
    val grid = white.copy(alpha = 0.10f * inAlpha)
    for (k in -3..3) {
        val yy = c.y + ry * k / 4f
        val half = rx * kotlin.math.sqrt((1f - (k / 4f) * (k / 4f)).coerceAtLeast(0f))
        drawOval(grid, Offset(c.x - half, yy - ry * 0.05f), Size(half * 2, ry * 0.10f), style = Stroke(1f))
    }
    for (k in 0 until 6) {
        val a = (t * 0.18f + k * PI.toFloat() / 6f) % PI.toFloat()
        val half = abs(cos(a)) * rx
        drawOval(grid, Offset(c.x - half, c.y - ry), Size(half * 2, ry * 2), style = Stroke(1f))
    }
    // Live price lines scrolling through the glass.
    val left = c.x - rx; val width = rx * 2
    for (s in 0 until 3) {
        val baseY = c.y + ry * (-0.18f + s * 0.24f)
        val amp = ry * (0.20f - s * 0.03f)
        val path = Path()
        val n = 90
        for (i in 0..n) {
            val u = i / n.toFloat()
            val x = left + u * width
            val y = baseY + amp * signal(u * 4.2f + t * (0.22f + s * 0.07f), s + 1) - (if (s == 0) u * ry * 0.35f else 0f)
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        val alpha = inAlpha * (0.9f - s * 0.22f)
        drawPath(path, white.copy(alpha = alpha * 0.16f), style = Stroke(7f, cap = StrokeCap.Round))
        drawPath(path, white.copy(alpha = alpha), style = Stroke(2.3f, cap = StrokeCap.Round))
    }
    // Readings that appear, drift up and dissolve, each on its own rhythm.
    tokens.forEachIndexed { i, tk ->
        val cycle = t / tk.period + tk.phase
        val local = cycle - floor(cycle)
        val a = (if (local < 0.18f) local / 0.18f else if (local > 0.72f) (1 - local) / 0.28f else 1f).coerceIn(0f, 1f)
        val alpha = a * inAlpha * (if (tk.bold) 0.95f else 0.75f)
        if (alpha <= 0.01f) return@forEachIndexed
        val r = Random(i * 997 + floor(cycle).toInt())
        val text = when (tk.kind) {
            0 -> "Yes"; 1 -> "No"; 4 -> "Buy"
            2 -> if (tk.size > 35 && r.nextInt(5) == 0) "<1%" else "${r.nextInt(1, 100)}%"
            3 -> "${r.nextInt(12, 420)} pts"
            else -> "%,d".format(r.nextInt(8, 96) * 1000)
        }
        val key = "$text@${tk.size}@${tk.bold}"
        val layout = layouts.getOrPut(key) {
            measurer.measure(text, TextStyle(fontFamily = Outfit, fontSize = (tk.size * 0.62f).sp, fontWeight = if (tk.bold) FontWeight.SemiBold else FontWeight.Medium, color = Color.White))
        }
        val px = c.x - rx + tk.x * rx * 2 - layout.size.width / 2f
        val py = c.y - ry + tk.y * ry * 2 - layout.size.height / 2f - local * ry * 0.06f
        drawText(layout, color = white, topLeft = Offset(px, py), alpha = alpha)
    }
    // "Chance" gauge, sweeping to a new reading every few seconds.
    val gc = Offset(c.x - rx * 0.42f, c.y + ry * 0.52f)
    val gr = rx * 0.13f
    val g = (t / 4.5f) - floor(t / 4.5f)
    val value = Random(floor(t / 4.5f).toInt()).nextInt(18, 88) / 100f
    val sweep = 180f * value * min(1f, g * 3f)
    drawArc(white.copy(alpha = 0.25f * inAlpha), 180f, 180f, false, Offset(gc.x - gr, gc.y - gr), Size(gr * 2, gr * 2), style = Stroke(3f, cap = StrokeCap.Round))
    drawArc(white.copy(alpha = 0.9f * inAlpha), 180f, sweep, false, Offset(gc.x - gr, gc.y - gr), Size(gr * 2, gr * 2), style = Stroke(3f, cap = StrokeCap.Round))
    val label = layouts.getOrPut("gauge${(value * 100).roundToInt()}") {
        measurer.measure("${(value * 100).roundToInt()}%", TextStyle(fontFamily = Outfit, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Color.White))
    }
    drawText(label, color = white, topLeft = Offset(gc.x - label.size.width / 2f, gc.y - label.size.height * 0.95f), alpha = inAlpha)
    // Sparks rising through the glass.
    sparks.forEach { sp ->
        val p = (t * sp.speed + sp.phase) % 1f
        val x = c.x - rx + sp.x * rx * 2 + sin(t * 1.3f + sp.phase * 9) * rx * 0.03f
        val y = c.y + ry - p * ry * 2
        val tw = (0.5f + 0.5f * sin(t * 4f + sp.phase * 20)) * sin(p * PI.toFloat())
        drawCircle(white.copy(alpha = 0.7f * tw * inAlpha), sp.size, Offset(x, y))
    }
}

/** A specular glint travelling around the rim of the glass. */
private fun DrawScope.drawRimHighlight(t: Float, inAlpha: Float, c: Offset, rx: Float, ry: Float) {
    if (inAlpha <= 0f) return
    val head = (t * 38f) % 360f
    // A comet: bright head, fading tail of short arcs.
    for (i in 0 until 12) {
        val a = (1f - i / 12f)
        drawArc(
            Color.White.copy(alpha = 0.6f * a * a * inAlpha), head - i * 4f, 5f, false,
            Offset(c.x - rx, c.y - ry), Size(rx * 2, ry * 2), style = Stroke(4f * a + 1f, cap = StrokeCap.Round),
        )
    }
}
