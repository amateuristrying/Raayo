package com.raayo.app.ui.landing

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.raayo.app.R
import com.raayo.app.ui.components.Ico
import com.raayo.app.ui.motion.Ease
import com.raayo.app.ui.motion.pressable
import com.raayo.app.ui.theme.C
import com.raayo.app.ui.theme.font
import kotlinx.coroutines.delay

/** Print-blue backdrop with the artwork's dotted vertical rules, drifting slowly. */
@Composable
fun HeroBackdrop(modifier: Modifier = Modifier) {
    val drift by rememberInfiniteTransition(label = "drift").animateFloat(0f, 1f, infiniteRepeatable(tween(9000, easing = LinearEasing)), label = "d")
    Canvas(modifier.fillMaxSize()) {
        drawRect(Brush.verticalGradient(listOf(C.HeroTop, C.Hero, C.HeroDeep)))
        val dx = 5.dp.toPx(); val dy = 4.dp.toPx()
        val r = 0.55.dp.toPx()
        val offset = drift * dy
        var x = dx / 2
        var col = 0
        while (x < size.width) {
            val a = if (col % 3 == 0) 0.16f else 0.07f
            var y = -dy + offset
            val pts = ArrayList<Offset>()
            while (y < size.height) { pts.add(Offset(x, y)); y += dy }
            drawPoints(pts, androidx.compose.ui.graphics.PointMode.Points, Color.White.copy(alpha = a), strokeWidth = r * 2, cap = androidx.compose.ui.graphics.StrokeCap.Round)
            x += dx; col++
        }
        drawRect(Brush.radialGradient(listOf(Color(0xFF5B45FF).copy(alpha = 0.22f), Color.Transparent), Offset(size.width / 2, size.height * 0.38f), size.width * 0.8f))
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LandingScreen(onGoogle: () -> Unit, onPhone: () -> Unit, preview: Boolean) {
    var help by remember { mutableStateOf(false) }
    var terms by remember { mutableStateOf(false) }
    val tilt by rememberTilt()

    // Timeline (ms): art develops at 180, wordmark 250, headline 1300, subtitle 1750, buttons 1950, footer 2350.
    val wordmark = remember { Animatable(0f) }
    val helpIn = remember { Animatable(0f) }
    val sub = remember { Animatable(0f) }
    val footer = remember { Animatable(0f) }
    LaunchedEffect(Unit) { delay(250); wordmark.animateTo(1f, tween(900, easing = Ease.ExpoOut)) }
    LaunchedEffect(Unit) { delay(650); helpIn.animateTo(1f, spring(0.45f, Spring.StiffnessLow)) }
    LaunchedEffect(Unit) { delay(1750); sub.animateTo(1f, tween(800, easing = Ease.Power3Out)) }
    LaunchedEffect(Unit) { delay(2350); footer.animateTo(1f, tween(700)) }

    Box(Modifier.fillMaxSize()) {
        HeroBackdrop()
        BoxWithConstraints(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
            val compact = maxHeight < 720.dp
            Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
                // Top bar
                Row(Modifier.fillMaxWidth().padding(start = 24.dp, end = 20.dp, top = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Image(
                        painterResource(R.drawable.raayo_wordmark), "Raayo",
                        colorFilter = ColorFilter.tint(Color.White),
                        modifier = Modifier.height(if (compact) 28.dp else 34.dp).graphicsLayer {
                            alpha = wordmark.value
                            translationY = (1 - wordmark.value) * 18.dp.toPx()
                        }.drawWithContent {
                            // Wipe in from the left like ink across a plate.
                            clipRect(right = size.width * wordmark.value) { this@drawWithContent.drawContent() }
                        },
                    )
                    if (preview) {
                        Spacer(Modifier.width(10.dp))
                        Text("PREVIEW", style = font(10.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.7f), tracking = 0.14.em),
                            modifier = Modifier.graphicsLayer { alpha = wordmark.value }.border(1.dp, Color.White.copy(alpha = 0.35f), CircleShape).padding(horizontal = 8.dp, vertical = 3.dp))
                    }
                    Spacer(Modifier.weight(1f))
                    Box(
                        Modifier.size(46.dp).graphicsLayer { scaleX = helpIn.value; scaleY = helpIn.value; rotationZ = (1 - helpIn.value) * -90f }
                            .clip(CircleShape).border(2.dp, Color.White, CircleShape).pressable { help = true },
                        contentAlignment = Alignment.Center,
                    ) { Text("?", style = font(22.sp, FontWeight.SemiBold, Color.White)) }
                }
                // Artwork
                BoxWithConstraints(Modifier.weight(1f).fillMaxWidth().clipToBounds(), contentAlignment = Alignment.Center) {
                    // Full-bleed when there's room; otherwise fit the height, cropping at most ~8%.
                    val w = minOf(maxWidth, maxHeight * (852f / 1000f) * 1.08f, 520.dp)
                    CrystalBall(Modifier.width(w), tilt)
                }
                // Headline, word by word
                Headline(compact)
                Spacer(Modifier.height(10.dp))
                Text(
                    "Explore the future through the wisdom of the crowd.",
                    style = font(if (compact) 14.sp else 15.5.sp, FontWeight.Medium, C.HeroSoft),
                    textAlign = TextAlign.Center,
                    modifier = Modifier.padding(horizontal = 16.dp).graphicsLayer { alpha = sub.value; translationY = (1 - sub.value) * 14.dp.toPx() },
                )
                Spacer(Modifier.height(if (compact) 20.dp else 30.dp))
                SpringIn(1950) {
                    LandingButton(white = true, onClick = onGoogle) {
                        Image(painterResource(R.drawable.google_g), null, Modifier.size(24.dp))
                        Spacer(Modifier.width(14.dp))
                        Text("Continue with Google", style = font(18.sp, FontWeight.SemiBold, C.HeroInk))
                    }
                }
                Spacer(Modifier.height(14.dp))
                SpringIn(2080) {
                    LandingButton(white = false, onClick = onPhone) {
                        Ico("smartphone", size = 24.dp, tint = Color.White)
                        Spacer(Modifier.width(12.dp))
                        Text("Continue with phone", style = font(18.sp, FontWeight.SemiBold, Color.White))
                    }
                }
                Spacer(Modifier.height(if (compact) 14.dp else 22.dp))
                Text(
                    buildAnnotatedString {
                        append("By continuing, you agree to our ")
                        withStyle(SpanStyle(fontWeight = FontWeight.SemiBold, color = Color.White)) { append("Terms & Privacy Policy") }
                        append(".")
                    },
                    style = font(13.sp, color = C.HeroSoft.copy(alpha = 0.85f)),
                    modifier = Modifier.graphicsLayer { alpha = footer.value }.pressable(haptic = false) { terms = true }.padding(bottom = 12.dp),
                )
            }
        }
    }
    if (help) InfoSheet(onDismiss = { help = false }, title = "How Raayo works", items = listOf(
        "eye" to "Every market is a question about the future, like an election, a match or a policy decision.",
        "chart-line" to "Prices are probabilities. When more people predict an outcome, its price rises.",
        "coins" to "You start with 1,000 virtual points. Points have no cash value: no deposits, no withdrawals.",
        "shield-check" to "Reviewers settle every market against a named official source.",
    ))
    if (terms) InfoSheet(onDismiss = { terms = false }, title = "Terms & Privacy", items = listOf(
        "coins" to "Raayo uses virtual points only. They cannot be bought, sold, withdrawn or exchanged for money.",
        "user" to "We store your phone number or Google email to identify your account, and your predictions and saved items.",
        "lock" to "Sign-in tokens are encrypted on this device and never backed up. We don't sell personal data.",
        "info" to "Probabilities reflect participants' predictions, not advice. Don't make real-world decisions on them alone.",
    ))
}

@Composable
private fun Headline(compact: Boolean) {
    val words = listOf("See", "what", "happens", "next.")
    Row(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.Center) {
        words.forEachIndexed { i, word ->
            val p = remember { Animatable(0f) }
            LaunchedEffect(Unit) { delay(1300L + i * 110); p.animateTo(1f, tween(760, easing = Ease.ExpoOut)) }
            val density = LocalDensity.current
            Text(
                word + if (i < words.lastIndex) " " else "",
                style = font(if (compact) 30.sp else 36.sp, FontWeight.SemiBold, Color.White, tracking = (-0.02).em),
                modifier = Modifier.graphicsLayer {
                    alpha = p.value
                    translationY = (1 - p.value) * with(density) { 26.dp.toPx() }
                    rotationX = (1 - p.value) * 55f
                    cameraDistance = 12f * density.density
                },
            )
        }
    }
}

@Composable
private fun SpringIn(delayMs: Long, content: @Composable () -> Unit) {
    val p = remember { Animatable(0f) }
    LaunchedEffect(Unit) { delay(delayMs); p.animateTo(1f, spring(dampingRatio = 0.62f, stiffness = 260f)) }
    Box(Modifier.graphicsLayer {
        alpha = p.value.coerceIn(0f, 1f)
        translationY = (1 - p.value) * 60.dp.toPx()
        val s = 0.92f + 0.08f * p.value
        scaleX = s; scaleY = s
    }) { content() }
}

@Composable
private fun LandingButton(white: Boolean, onClick: () -> Unit, content: @Composable androidx.compose.foundation.layout.RowScope.() -> Unit) {
    val shine by rememberInfiniteTransition(label = "shine").animateFloat(-0.4f, 1.6f, infiniteRepeatable(tween(3600, delayMillis = 2400, easing = LinearEasing)), label = "s")
    Row(
        Modifier.padding(horizontal = 22.dp).fillMaxWidth().widthIn(max = 460.dp).height(62.dp).clip(CircleShape)
            .then(if (white) Modifier.background(Color.White) else Modifier.border(2.dp, Color.White, CircleShape))
            .drawWithContent {
                drawContent()
                if (white) drawRect(Brush.linearGradient(
                    listOf(Color.Transparent, C.Brand200.copy(alpha = 0.5f), Color.Transparent),
                    start = Offset(size.width * shine - 120f, 0f), end = Offset(size.width * shine + 120f, size.height),
                ))
            }
            .pressable(pressedScale = 0.97f, onClick = onClick),
        horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically, content = content,
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InfoSheet(onDismiss: () -> Unit, title: String, items: List<Pair<String, String>>, footer: @Composable () -> Unit = {}) {
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = Color.White,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp).padding(bottom = 28.dp)) {
            Text(title, style = font(24.sp, FontWeight.SemiBold, C.Ink))
            Spacer(Modifier.height(18.dp))
            items.forEachIndexed { i, (ic, body) ->
                val p = remember { Animatable(0f) }
                LaunchedEffect(Unit) { delay(120L + i * 70); p.animateTo(1f, tween(520, easing = Ease.ExpoOut)) }
                Row(Modifier.padding(vertical = 9.dp).graphicsLayer { alpha = p.value; translationX = (1 - p.value) * 30.dp.toPx() }, verticalAlignment = Alignment.Top) {
                    Box(Modifier.size(38.dp).clip(RoundedCornerShape(12.dp)).background(C.Brand50), contentAlignment = Alignment.Center) { Ico(ic, size = 19.dp, tint = C.Brand600) }
                    Spacer(Modifier.width(14.dp))
                    Text(body, style = font(15.sp, color = C.InkSoft, lineHeight = 21.sp), modifier = Modifier.weight(1f).padding(top = 2.dp))
                }
            }
            footer()
        }
    }
}
