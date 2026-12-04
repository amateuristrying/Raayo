package com.raayo.app.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.raayo.app.data.RaayoException
import com.raayo.app.state.Toast
import com.raayo.app.ui.motion.Ease
import com.raayo.app.ui.motion.pressable
import com.raayo.app.ui.theme.C
import com.raayo.app.ui.theme.T
import com.raayo.app.ui.theme.accents
import com.raayo.app.ui.theme.font
import java.text.NumberFormat
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToInt

// ── Formatting ──────────────────────────────────────────────────────────────
private val indian = NumberFormat.getIntegerInstance(Locale("en", "IN"))
fun pts(n: Long) = indian.format(n)
fun pct(p: Double) = when {
    p >= 0.995 && p < 1 -> "99%"
    p <= 0.005 && p > 0 -> "<1%"
    else -> "${(p * 100).roundToInt()}%"
}
fun compact(n: Long): String = when {
    n >= 10_000_000 -> "%.1fCr".format(n / 10_000_000.0)
    n >= 100_000 -> "%.1fL".format(n / 100_000.0)
    n >= 1_000 -> "%.1fK".format(n / 1_000.0)
    else -> n.toString()
}
fun closesIn(at: Instant): String {
    val d = Duration.between(Instant.now(), at)
    return when {
        d.isNegative -> "Closed"
        d.toDays() >= 60 -> "Closes " + DateTimeFormatter.ofPattern("d MMM yyyy").withZone(ZoneId.systemDefault()).format(at)
        d.toDays() >= 1 -> "Closes in ${d.toDays()}d ${d.toHoursPart()}h"
        d.toHours() >= 1 -> "Closes in ${d.toHours()}h ${d.toMinutesPart()}m"
        else -> "Closes in ${d.toMinutes().coerceAtLeast(1)}m"
    }
}
fun dayLabel(at: Instant): String = DateTimeFormatter.ofPattern("d MMM").withZone(ZoneId.systemDefault()).format(at)

// ── Surfaces ────────────────────────────────────────────────────────────────
val CardShape = RoundedCornerShape(20.dp)

@Composable
fun RCard(modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, padding: Dp = 16.dp, content: @Composable ColumnScope.() -> Unit) {
    var m = modifier
        .shadow(10.dp, CardShape, ambientColor = C.Brand700.copy(alpha = 0.05f), spotColor = C.Brand700.copy(alpha = 0.10f))
        .clip(CardShape)
        .background(C.Surface)
        .border(1.dp, C.Line, CardShape)
    if (onClick != null) m = m.pressable(pressedScale = 0.975f, onClick = onClick)
    Column(m.padding(padding), content = content)
}

@Composable
fun PrimaryButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, loading: Boolean = false, icon: String? = null, onClick: () -> Unit) {
    val bg by animateFloatAsState(if (enabled) 1f else 0.45f, label = "bg")
    Row(
        modifier.height(54.dp).clip(CircleShape).background(C.Brand700.copy(alpha = bg))
            .pressable(enabled = enabled && !loading, onClick = onClick).padding(horizontal = 22.dp),
        horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
    ) {
        if (loading) Spinner(color = Color.White) else {
            if (icon != null) { Ico(icon, size = 18.dp, tint = Color.White); Spacer(Modifier.width(8.dp)) }
            Text(text, style = font(16.sp, FontWeight.SemiBold, Color.White))
        }
    }
}

@Composable
fun SoftButton(text: String, modifier: Modifier = Modifier, icon: String? = null, tint: Color = C.Brand700, bg: Color = C.Brand50, onClick: () -> Unit) {
    Row(
        modifier.height(40.dp).clip(CircleShape).background(bg).pressable(onClick = onClick).padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) { Ico(icon, size = 16.dp, tint = tint); Spacer(Modifier.width(6.dp)) }
        Text(text, style = font(14.sp, FontWeight.SemiBold, tint))
    }
}

@Composable
fun Chip(text: String, selected: Boolean, modifier: Modifier = Modifier, icon: String? = null, onClick: () -> Unit) {
    val p by animateFloatAsState(if (selected) 1f else 0f, tween(260), label = "chip")
    Row(
        modifier.height(38.dp).clip(CircleShape)
            .background(androidx.compose.ui.graphics.lerp(C.Surface, C.Brand700, p))
            .border(1.dp, androidx.compose.ui.graphics.lerp(C.Line, C.Brand700, p), CircleShape)
            .pressable(onClick = onClick).padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        val c = androidx.compose.ui.graphics.lerp(C.InkSoft, Color.White, p)
        if (icon != null) { Ico(icon, size = 15.dp, tint = c); Spacer(Modifier.width(6.dp)) }
        Text(text, style = font(14.sp, FontWeight.Medium, c))
    }
}

@Composable
fun IconCircle(name: String, modifier: Modifier = Modifier, tint: Color = C.Ink, bg: Color = C.Surface, size: Dp = 42.dp, onClick: () -> Unit) {
    Box(
        modifier.size(size).clip(CircleShape).background(bg).border(1.dp, C.Line, CircleShape).pressable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Ico(name, size = 20.dp, tint = tint) }
}

/** Gradient topic tile with a line icon — replaces the web's old emoji artwork. */
@Composable
fun GlyphTile(glyph: String?, accent: String, modifier: Modifier = Modifier, size: Dp = 42.dp, rounded: Boolean = false) {
    val (a, b) = accents[accent] ?: accents.getValue("indigo")
    Box(
        modifier.size(size).clip(if (rounded) RoundedCornerShape(size / 3.2f) else CircleShape)
            .background(Brush.linearGradient(listOf(a, b))),
        contentAlignment = Alignment.Center,
    ) { Ico(glyphIcon(glyph), size = size * 0.46f, tint = Color.White, stroke = 1.9f) }
}

@Composable
fun StatusPill(status: String, modifier: Modifier = Modifier) {
    val (bg, fg) = when (status) {
        "LIVE" -> C.UpSoft to C.Up
        "PENDING_REVIEW" -> C.AmberSoft to C.Amber
        "LOCKED", "RESOLVING" -> Color(0xFFE8F1FC) to C.Sky
        "RESOLVED" -> C.Brand50 to C.Brand700
        else -> C.Chip to C.Muted
    }
    Row(modifier.clip(CircleShape).background(bg).padding(horizontal = 9.dp, vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
        if (status == "LIVE") { LiveDot(fg); Spacer(Modifier.width(5.dp)) }
        Text(status.replace('_', ' ').lowercase().replaceFirstChar { it.uppercase() }, style = font(11.sp, FontWeight.SemiBold, fg))
    }
}

@Composable
fun LiveDot(color: Color = C.Up, size: Dp = 7.dp) {
    val t = rememberInfiniteTransition(label = "live")
    val pulse by t.animateFloat(0f, 1f, infiniteRepeatable(tween(1400, easing = LinearEasing)), label = "p")
    Canvas(Modifier.size(size)) {
        drawCircle(color.copy(alpha = (1 - pulse) * 0.5f), radius = this.size.minDimension / 2 * (1 + pulse * 1.2f))
        drawCircle(color, radius = this.size.minDimension / 2)
    }
}

@Composable
fun PreviewBadge(modifier: Modifier = Modifier, dark: Boolean = false) {
    Row(
        modifier.clip(CircleShape).background(if (dark) Color.White.copy(alpha = 0.14f) else C.AmberSoft).padding(horizontal = 10.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Ico("eye", size = 13.dp, tint = if (dark) Color.White else C.Amber)
        Spacer(Modifier.width(5.dp))
        Text("Preview data", style = font(11.sp, FontWeight.SemiBold, if (dark) Color.White else C.Amber))
    }
}

// ── Data visual ─────────────────────────────────────────────────────────────

/** A probability bar that grows to its value and glides on every change. */
@Composable
fun ProbabilityBar(value: Double, modifier: Modifier = Modifier, color: Color = C.Brand500, track: Color = C.Chip, height: Dp = 8.dp) {
    val anim = remember { Animatable(0f) }
    LaunchedEffect(value) { anim.animateTo(value.toFloat().coerceIn(0f, 1f), tween(900, easing = Ease.ExpoOut)) }
    Box(modifier.height(height).clip(CircleShape).background(track)) {
        Box(Modifier.fillMaxWidth(anim.value).height(height).clip(CircleShape).background(Brush.horizontalGradient(listOf(color.copy(alpha = 0.75f), color))))
    }
}

/**
 * Area chart that draws itself left to right, with a glowing head dot.
 * Values are probabilities in 0..1.
 */
@Composable
fun AreaChart(values: List<Float>, modifier: Modifier = Modifier, line: Color = C.Brand500, fill: Color = C.Brand500, dark: Boolean = false, key: Any? = values.size) {
    if (values.size < 2) return
    val draw = remember(key) { Animatable(0f) }
    LaunchedEffect(key) { draw.animateTo(1f, tween(1400, easing = Ease.Power3Out)) }
    val glow = rememberInfiniteTransition(label = "glow").animateFloat(0.6f, 1f, infiniteRepeatable(tween(900), RepeatMode.Reverse), label = "g")
    Canvas(modifier) {
        val lo = (values.min() - 0.05f).coerceAtLeast(0f)
        val hi = (values.max() + 0.05f).coerceAtMost(1f)
        val span = (hi - lo).coerceAtLeast(0.05f)
        fun pt(i: Int) = Offset(size.width * i / (values.size - 1), size.height * (1 - (values[i] - lo) / span))
        val path = Path().apply { moveTo(pt(0).x, pt(0).y); for (i in 1 until values.size) {
            val a = pt(i - 1); val b = pt(i); val mx = (a.x + b.x) / 2
            cubicTo(mx, a.y, mx, b.y, b.x, b.y)
        } }
        val area = Path().apply { addPath(path); lineTo(size.width, size.height); lineTo(0f, size.height); close() }
        if (!dark) for (g in 1..3) {
            val y = size.height * g / 4
            drawLine(C.Line, Offset(0f, y), Offset(size.width, y), strokeWidth = 1f)
        }
        clipRect(right = size.width * draw.value) {
            drawPath(area, Brush.verticalGradient(listOf(fill.copy(alpha = if (dark) 0.45f else 0.22f), fill.copy(alpha = 0f))))
            drawPath(path, line, style = Stroke(width = 2.4.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
        val head = pt(((values.size - 1) * draw.value).roundToInt())
        drawCircle(line.copy(alpha = 0.25f * glow.value), radius = 10.dp.toPx() * glow.value, center = head)
        drawCircle(if (dark) Color.White else line, radius = 4.dp.toPx(), center = head)
    }
}

@Composable
fun Sparkline(values: List<Float>, modifier: Modifier = Modifier, color: Color = C.Brand500) {
    if (values.size < 2) return
    Canvas(modifier) {
        val lo = values.min(); val hi = values.max(); val span = (hi - lo).coerceAtLeast(0.02f)
        val path = Path()
        values.forEachIndexed { i, v ->
            val x = size.width * i / (values.size - 1); val y = size.height * (1 - (v - lo) / span)
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        drawPath(path, color, style = Stroke(1.8.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
fun Delta(values: List<Float>, modifier: Modifier = Modifier) {
    if (values.size < 2) return
    val d = values.last() - values[maxOf(0, values.size - 12)]
    val up = d >= 0
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Ico(if (up) "trending-up" else "trending-down", size = 14.dp, tint = if (up) C.Up else C.Down)
        Spacer(Modifier.width(3.dp))
        Text("${(abs(d) * 100).roundToInt()}%", style = font(12.sp, FontWeight.SemiBold, if (up) C.Up else C.Down))
    }
}

// ── States ──────────────────────────────────────────────────────────────────

@Composable
fun Spinner(color: Color = C.Brand600, size: Dp = 20.dp) {
    val t = rememberInfiniteTransition(label = "spin")
    val r by t.animateFloat(0f, 360f, infiniteRepeatable(tween(900, easing = LinearEasing)), label = "r")
    Canvas(Modifier.size(size)) {
        drawArc(color.copy(alpha = 0.2f), 0f, 360f, false, style = Stroke(2.5.dp.toPx()))
        drawArc(color, r, 110f, false, style = Stroke(2.5.dp.toPx(), cap = StrokeCap.Round))
    }
}

/** Shimmering placeholder block. */
@Composable
fun Skeleton(modifier: Modifier = Modifier, shape: androidx.compose.ui.graphics.Shape = RoundedCornerShape(14.dp)) {
    val t = rememberInfiniteTransition(label = "shimmer")
    val x by t.animateFloat(-1f, 2f, infiniteRepeatable(tween(1300, easing = LinearEasing)), label = "x")
    Box(modifier.clip(shape).background(C.Chip).drawWithContent {
        drawRect(Brush.linearGradient(listOf(Color.Transparent, Color.White.copy(alpha = 0.7f), Color.Transparent),
            start = Offset(size.width * x - size.width * 0.4f, 0f), end = Offset(size.width * x, size.height)))
    })
}

@Composable
fun SkeletonList(rows: Int = 4) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        repeat(rows) { Skeleton(Modifier.fillMaxWidth().height(if (it == 0) 180.dp else 96.dp)) }
    }
}

@Composable
fun ErrorState(error: Throwable, onRetry: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Ico("refresh-cw", size = 28.dp, tint = C.Muted)
        Spacer(Modifier.height(10.dp))
        Text((error as? RaayoException)?.message ?: "Something went wrong.", style = T.Body, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        Spacer(Modifier.height(14.dp))
        SoftButton("Try again", icon = "refresh-cw", onClick = onRetry)
    }
}

@Composable
fun EmptyState(icon: String, title: String, body: String, action: String? = null, onAction: () -> Unit = {}) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 32.dp, vertical = 40.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(64.dp).clip(CircleShape).background(C.Brand50), contentAlignment = Alignment.Center) { Ico(icon, size = 28.dp, tint = C.Brand600) }
        Spacer(Modifier.height(14.dp))
        Text(title, style = T.H3)
        Spacer(Modifier.height(6.dp))
        Text(body, style = T.Body, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        if (action != null) { Spacer(Modifier.height(16.dp)); SoftButton(action, onClick = onAction) }
    }
}

/** Loads with retry; keeps the last data while refreshing so screens never flash. */
class Load<T>(val data: T?, val error: Throwable?, val loading: Boolean, val retry: () -> Unit)

@Composable
fun <T> rememberLoad(vararg keys: Any?, block: suspend () -> T): Load<T> {
    var data by remember(*keys) { mutableStateOf<T?>(null) }
    var error by remember(*keys) { mutableStateOf<Throwable?>(null) }
    var attempt by remember { mutableIntStateOf(0) }
    var loading by remember(*keys) { mutableStateOf(true) }
    LaunchedEffect(*keys, attempt) {
        loading = true
        try { data = block(); error = null } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Throwable) { error = e }
        loading = false
    }
    return Load(data, error, loading) { attempt++ }
}

// ── Chrome ──────────────────────────────────────────────────────────────────

@Composable
fun TopBar(title: String?, onBack: (() -> Unit)?, modifier: Modifier = Modifier, actions: @Composable RowScope.() -> Unit = {}) {
    Row(
        modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) IconCircle("arrow-left", onClick = onBack)
        if (title != null) {
            Spacer(Modifier.width(12.dp))
            Text(title, style = T.H2, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
        } else Spacer(Modifier.weight(1f))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), content = actions)
    }
}

@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier, action: String? = null, onAction: () -> Unit = {}) {
    Row(modifier.fillMaxWidth().padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, style = T.H3, modifier = Modifier.weight(1f))
        if (action != null) Row(Modifier.pressable(onClick = onAction), verticalAlignment = Alignment.CenterVertically) {
            Text(action, style = font(13.sp, FontWeight.SemiBold, C.Brand600))
            Ico("chevron-right", size = 16.dp, tint = C.Brand600)
        }
    }
}

@Composable
fun BoxScope.ToastHost(toast: Toast?) {
    AnimatedVisibility(
        toast != null,
        enter = slideInVertically { it } + fadeIn(), exit = slideOutVertically { it } + fadeOut(),
        modifier = Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 92.dp, start = 20.dp, end = 20.dp),
    ) {
        val t = toast ?: return@AnimatedVisibility
        Row(
            Modifier.shadow(18.dp, RoundedCornerShape(18.dp)).clip(RoundedCornerShape(18.dp)).background(C.Brand950).padding(horizontal = 16.dp, vertical = 13.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Ico(if (t.error) "info" else "circle-check", size = 18.dp, tint = if (t.error) Color(0xFFFF8A8F) else Color(0xFF5BE0A3))
            Spacer(Modifier.width(10.dp))
            Text(t.message, style = font(14.sp, FontWeight.Medium, Color.White))
        }
    }
}

@Composable
fun Divider(modifier: Modifier = Modifier) = Box(modifier.fillMaxWidth().height(1.dp).background(C.Line))

@Composable
fun FullScreen(content: @Composable BoxScope.() -> Unit) = Box(Modifier.fillMaxSize().background(C.Bg), content = content)
