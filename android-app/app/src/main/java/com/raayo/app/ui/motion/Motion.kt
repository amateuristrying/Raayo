package com.raayo.app.ui.motion

import android.view.HapticFeedbackConstants
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.random.Random

/**
 * A small GSAP-style motion kit for Compose.
 * GSAP itself is a JavaScript library and can't run in a native Kotlin app, so these
 * helpers reproduce its signature moves: staggered timelines, back/expo eases,
 * springy presses, number tweens, shakes and particle bursts.
 */
object Ease {
    /** GSAP "power3.out" */
    val Power3Out = CubicBezierEasing(0.215f, 0.61f, 0.355f, 1f)
    /** GSAP "expo.out" */
    val ExpoOut = CubicBezierEasing(0.16f, 1f, 0.3f, 1f)
    /** GSAP "back.out(1.7)" */
    val BackOut = CubicBezierEasing(0.34f, 1.56f, 0.64f, 1f)
}

/**
 * Staggered entrance: fades, lifts and slightly scales the element in, `index * step` ms
 * after it first appears — like `gsap.from(items, { y: 24, opacity: 0, stagger: 0.06 })`.
 */
fun Modifier.reveal(
    index: Int = 0,
    step: Int = 60,
    offsetY: Dp = 24.dp,
    duration: Int = 620,
    baseDelay: Int = 0,
    fromScale: Float = 0.97f,
): Modifier = composed {
    var done by rememberSaveable { androidx.compose.runtime.mutableStateOf(false) }
    val progress = remember { Animatable(if (done) 1f else 0f) }
    LaunchedEffect(Unit) {
        if (!done) {
            delay((baseDelay + index * step).toLong())
            progress.animateTo(1f, tween(duration, easing = Ease.ExpoOut))
            done = true
        }
    }
    val px = with(LocalDensity.current) { offsetY.toPx() }
    graphicsLayer {
        val p = progress.value
        alpha = p.coerceIn(0f, 1f)
        translationY = (1f - p) * px
        val s = fromScale + (1f - fromScale) * p
        scaleX = s; scaleY = s
    }
}

/** Springy press feedback with a haptic tick — the "squish" on every tappable thing. */
fun Modifier.pressable(
    enabled: Boolean = true,
    pressedScale: Float = 0.96f,
    haptic: Boolean = true,
    onClick: () -> Unit,
): Modifier = composed {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(
        if (pressed && enabled) pressedScale else 1f,
        spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium),
        label = "press",
    )
    val view = LocalView.current
    this
        .graphicsLayer { scaleX = scale; scaleY = scale }
        .clickable(interactionSource = interaction, indication = null, enabled = enabled) {
            if (haptic) view.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK)
            onClick()
        }
}

/** Gentle infinite bob, used on the logo and mascot moments. */
fun Modifier.floating(amplitude: Dp = 6.dp, periodMs: Int = 3200): Modifier = composed {
    val t = rememberInfiniteTransition(label = "float")
    val y by t.animateFloat(-1f, 1f, infiniteRepeatable(tween(periodMs / 2, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "y")
    val px = with(LocalDensity.current) { amplitude.toPx() }
    graphicsLayer { translationY = y * px }
}

/** Little flame / icon wiggle. */
fun Modifier.wiggle(degrees: Float = 8f, periodMs: Int = 1400): Modifier = composed {
    val t = rememberInfiniteTransition(label = "wiggle")
    val r by t.animateFloat(
        0f, 0f,
        infiniteRepeatable(keyframes {
            durationMillis = periodMs
            0f at 0; degrees at periodMs / 8; -degrees at periodMs / 4; degrees / 2 at periodMs * 3 / 8; 0f at periodMs / 2
        }),
        label = "r",
    )
    graphicsLayer { rotationZ = r }
}

/** Horizontal shake whenever [trigger] changes to a new non-zero value (wrong answer). */
fun Modifier.shake(trigger: Int): Modifier = composed {
    val x = remember { Animatable(0f) }
    LaunchedEffect(trigger) {
        if (trigger != 0) {
            for (v in listOf(14f, -12f, 9f, -6f, 3f, 0f)) x.animateTo(v, tween(55, easing = LinearEasing))
        }
    }
    graphicsLayer { translationX = x.value }
}

/** Pop (scale up then settle) whenever [trigger] changes — correct answer, selection. */
fun Modifier.pop(trigger: Any?, peak: Float = 1.06f): Modifier = composed {
    val s = remember { Animatable(1f) }
    var first by remember { androidx.compose.runtime.mutableStateOf(true) }
    LaunchedEffect(trigger) {
        if (first) { first = false; return@LaunchedEffect }
        s.snapTo(peak)
        s.animateTo(1f, spring(dampingRatio = 0.35f, stiffness = 500f))
    }
    graphicsLayer { scaleX = s.value; scaleY = s.value }
}

/** Number tween (gsap.to(obj, { val: n, snap: 1 })). */
@Composable
fun CountUp(
    target: Double,
    style: TextStyle,
    decimals: Int = 0,
    durationMs: Int = 1100,
    delayMs: Int = 150,
    prefix: String = "",
    suffix: String = "",
    modifier: Modifier = Modifier,
    grouped: Boolean = true,
) {
    val anim = remember { Animatable(0f) }
    LaunchedEffect(target) {
        delay(delayMs.toLong())
        anim.animateTo(target.toFloat(), tween(durationMs, easing = Ease.Power3Out))
    }
    val v = anim.value
    val text = if (decimals == 0) (if (grouped) java.text.NumberFormat.getIntegerInstance(java.util.Locale("en", "IN")).format(v.roundToInt()) else v.roundToInt().toString()) else "%.${decimals}f".format(v)
    Text("$prefix$text$suffix", style = style, modifier = modifier)
}

/** Animated 0→target fraction for bars, rings and gauges. */
@Composable
fun animatedFraction(target: Float, durationMs: Int = 1000, delayMs: Int = 200): Float {
    val anim = remember { Animatable(0f) }
    LaunchedEffect(target) {
        delay(delayMs.toLong())
        anim.animateTo(target.coerceIn(0f, 1f), tween(durationMs, easing = Ease.ExpoOut))
    }
    return anim.value
}

// ─── Confetti burst ──────────────────────────────────────────────────────────

private data class Particle(val angle: Float, val speed: Float, val size: Float, val color: Color, val spin: Float, val rect: Boolean)

// Raayo indigo, violet, mint and gold.
private val confettiColors = listOf(
    Color(0xFF6A52D4), Color(0xFFAC9DEC), Color(0xFF12B76A), Color(0xFFF4C542), Color(0xFF27187E), Color(0xFFFFFFFF),
)

/** Particle burst that fires each time [trigger] increments. Draw it over the content (fillMaxSize). */
@Composable
fun ConfettiBurst(trigger: Int, modifier: Modifier = Modifier, origin: Offset? = null, count: Int = 46) {
    if (trigger == 0) return
    val progress = remember(trigger) { Animatable(0f) }
    val particles = remember(trigger) {
        List(count) {
            Particle(
                angle = (-160f + Random.nextFloat() * 140f) * (Math.PI.toFloat() / 180f),
                speed = 600f + Random.nextFloat() * 900f,
                size = 6f + Random.nextFloat() * 8f,
                color = confettiColors.random(),
                spin = Random.nextFloat() * 720f - 360f,
                rect = Random.nextBoolean(),
            )
        }
    }
    LaunchedEffect(trigger) {
        launch { progress.animateTo(1f, tween(1500, easing = LinearEasing)) }
    }
    val p = progress.value
    if (p >= 1f) return
    Canvas(modifier.fillMaxSize()) {
        val o = origin ?: Offset(size.width / 2f, size.height * 0.55f)
        val t = p * 1.5f
        particles.forEach { pt ->
            val x = o.x + cos(pt.angle) * pt.speed * t * 0.6f
            val y = o.y + sin(pt.angle) * pt.speed * t * 0.6f + 900f * t * t
            val alpha = (1f - p).coerceIn(0f, 1f)
            val c = pt.color.copy(alpha = alpha)
            if (pt.rect) {
                drawRect(c, topLeft = Offset(x, y), size = Size(pt.size, pt.size * 0.55f))
            } else {
                drawCircle(c, radius = pt.size / 2f, center = Offset(x, y))
            }
        }
    }
}
