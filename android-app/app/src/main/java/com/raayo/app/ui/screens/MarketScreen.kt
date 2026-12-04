package com.raayo.app.ui.screens

import android.content.Intent
import android.net.Uri
import android.view.HapticFeedbackConstants
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.raayo.app.data.Market
import com.raayo.app.data.Quote
import com.raayo.app.data.RaayoException
import com.raayo.app.data.SavedType
import com.raayo.app.state.AppState
import com.raayo.app.ui.components.AreaChart
import com.raayo.app.ui.components.Delta
import com.raayo.app.ui.components.ErrorState
import com.raayo.app.ui.components.GlyphTile
import com.raayo.app.ui.components.Ico
import com.raayo.app.ui.components.IconCircle
import com.raayo.app.ui.components.ProbabilityBar
import com.raayo.app.ui.components.RCard
import com.raayo.app.ui.components.SkeletonList
import com.raayo.app.ui.components.Spinner
import com.raayo.app.ui.components.StatusPill
import com.raayo.app.ui.components.TopBar
import com.raayo.app.ui.components.closesIn
import com.raayo.app.ui.components.compact
import com.raayo.app.ui.components.dayLabel
import com.raayo.app.ui.components.pct
import com.raayo.app.ui.components.pts
import com.raayo.app.ui.components.rememberLoad
import com.raayo.app.ui.motion.ConfettiBurst
import com.raayo.app.ui.motion.Ease
import com.raayo.app.ui.motion.pressable
import com.raayo.app.ui.motion.reveal
import com.raayo.app.ui.nav.Navigator
import com.raayo.app.ui.nav.Route
import com.raayo.app.ui.theme.C
import com.raayo.app.ui.theme.T
import com.raayo.app.ui.theme.font
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.UUID
import kotlin.math.roundToInt
import kotlin.math.roundToLong

@Composable
fun MarketScreen(app: AppState, nav: Navigator, slug: String) {
    var version by remember { mutableIntStateOf(0) }
    val load = rememberLoad(app.repo, slug, version) { app.repo.market(slug) }
    var sheetFor by remember { mutableStateOf<String?>(null) }
    var celebrate by remember { mutableIntStateOf(0) }
    val context = LocalContext.current
    // Prices move as others predict: refresh quietly while the screen is open.
    LaunchedEffect(load.data?.status) { while (load.data?.status == "LIVE") { delay(15_000); version++ } }

    Box(Modifier.fillMaxSize().background(C.Bg)) {
        val m = load.data
        Column(Modifier.fillMaxSize()) {
            TopBar(null, nav::pop) {
                if (m != null) {
                    val on = app.isSaved(SavedType.MARKET, m.id)
                    IconCircle(if (on) "bookmark-check" else "bookmark", tint = if (on) C.Brand600 else C.Ink) {
                        if (app.session == null) app.notify("Sign in to bookmark markets.", true)
                        else { app.toggleSaved(SavedType.MARKET, m.id, m.slug, m.question, m.status); if (!on) app.notify("Bookmarked") }
                    }
                    IconCircle("share-2") {
                        context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain")
                            .putExtra(Intent.EXTRA_TEXT, "${m.question} Now at ${m.leading?.probability?.let(::pct) ?: ""} on Raayo."), "Share market"))
                    }
                }
            }
            // The signed-in user's holdings in this market, if any.
            val mine = rememberLoad(app.repo, slug, version, app.session) {
                if (app.session == null) emptyList() else app.repo.portfolio().positions.filter { it.marketSlug == slug }
            }
            when {
                m == null && load.error != null -> ErrorState(load.error, load.retry)
                m == null -> SkeletonList()
                else -> MarketBody(m, mine.data.orEmpty(), Modifier.weight(1f)) { sheetFor = it }
            }
            if (m != null && m.trading) TradeBar(m) { sheetFor = it }
        }
        ConfettiBurst(celebrate)
        val m2 = load.data
        if (sheetFor != null && m2 != null) TradeSheet(app, m2, sheetFor!!, onDismiss = { sheetFor = null }, onPlaced = {
            sheetFor = null; celebrate++; version++
        }, onSignIn = { sheetFor = null; nav.push(Route.Landing) })
    }
}

@Composable
private fun MarketBody(m: Market, mine: List<com.raayo.app.data.Position>, modifier: Modifier, onPick: (String) -> Unit) {
    val context = LocalContext.current
    Column(modifier.verticalScroll(rememberScrollState()).padding(bottom = 24.dp)) {
        Row(Modifier.padding(horizontal = 20.dp).reveal(0), verticalAlignment = Alignment.CenterVertically) {
            GlyphTile(m.glyph ?: m.category?.glyph, m.category?.accent ?: "indigo", size = 28.dp)
            Spacer(Modifier.width(8.dp))
            Text(m.category?.name ?: m.eventTitle ?: "Market", style = font(13.sp, FontWeight.SemiBold, C.InkSoft))
            Spacer(Modifier.width(8.dp))
            StatusPill(m.status)
        }
        Spacer(Modifier.height(12.dp))
        Text(m.question, style = T.H1, modifier = Modifier.padding(horizontal = 20.dp).reveal(1))
        m.eventTitle?.let { Text(it, style = T.Small, modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp).reveal(2)) }
        Spacer(Modifier.height(14.dp))

        val lead = m.headline
        if (m.resolution != null) ResolutionBanner(m)
        else if (lead?.probability != null) {
            val count = remember(m.slug) { Animatable(0f) }
            LaunchedEffect(lead.probability) { count.animateTo((lead.probability * 100).toFloat(), tween(1200, easing = Ease.Power3Out)) }
            Row(Modifier.padding(horizontal = 20.dp).reveal(3), verticalAlignment = Alignment.Bottom) {
                Text("${count.value.roundToInt()}%", style = font(52.sp, FontWeight.SemiBold, C.Brand700, tracking = (-0.03).em))
                Spacer(Modifier.width(10.dp))
                Column(Modifier.padding(bottom = 10.dp)) {
                    Text("chance of ${lead.label}", style = font(14.sp, FontWeight.Medium, C.InkSoft))
                    Delta(m.history)
                }
            }
        }
        if (m.history.size > 1 && m.resolution == null) {
            AreaChart(m.history, Modifier.padding(horizontal = 20.dp).fillMaxWidth().height(170.dp).reveal(4))
            Row(Modifier.padding(horizontal = 20.dp, vertical = 4.dp).fillMaxWidth()) {
                Text(m.opensAt?.let { "Opened ${dayLabel(it)}" } ?: "Opened", style = T.Small); Spacer(Modifier.weight(1f)); Text("Now", style = T.Small)
            }
        }
        Spacer(Modifier.height(14.dp))
        RCard(Modifier.padding(horizontal = 20.dp).fillMaxWidth().reveal(5)) {
            Text("Outcomes", style = T.H3)
            Spacer(Modifier.height(6.dp))
            m.outcomes.forEach { o ->
                val won = m.resolution?.outcomeId == o.id
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).pressable(enabled = m.trading) { onPick(o.id) }.padding(vertical = 10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(o.label, style = T.BodyStrong, modifier = Modifier.weight(1f))
                        if (won) { Ico("circle-check", size = 18.dp, tint = C.Up); Spacer(Modifier.width(6.dp)) }
                        Text(o.probability?.let(::pct) ?: if (won) "Won" else "", style = font(17.sp, FontWeight.SemiBold, if (won) C.Up else C.Ink))
                        if (m.trading) { Spacer(Modifier.width(8.dp)); Ico("chevron-right", size = 16.dp, tint = C.Muted) }
                    }
                    if (o.probability != null) { Spacer(Modifier.height(8.dp)); ProbabilityBar(o.probability, Modifier.fillMaxWidth()) }
                }
            }
        }
        if (mine.isNotEmpty()) {
            Spacer(Modifier.height(12.dp))
            Column(Modifier.padding(horizontal = 20.dp).fillMaxWidth().clip(RoundedCornerShape(20.dp))
                .background(Brush.linearGradient(listOf(C.Brand600, C.Brand800))).padding(16.dp).reveal(5)) {
                Text("YOUR POSITION", style = font(11.sp, FontWeight.SemiBold, C.Brand200, tracking = 0.12.em))
                mine.forEach { p ->
                    Spacer(Modifier.height(8.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("${p.outcomeLabel} · ${"%.2f".format(p.shares / 1e6)} shares", style = font(16.sp, FontWeight.SemiBold, Color.White))
                            Text("Cost ${pts(p.cost)} pts · pays ${pts(p.shares / 1_000_000)} if it wins", style = font(13.sp, color = Color.White.copy(alpha = 0.75f)))
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            val value = p.payout ?: (p.estimatedValue ?: 0.0).toLong()
                            Text("${if (p.payout == null) "~" else ""}${pts(value)} pts", style = font(16.sp, FontWeight.SemiBold, Color.White))
                            Text(if (p.resolutionKind != null) "Settled" else "Worth now", style = font(12.sp, color = Color.White.copy(alpha = 0.7f)))
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        Row(Modifier.padding(horizontal = 20.dp).reveal(6), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            StatTile("coins", compact(m.volume), "Points traded", Modifier.weight(1f))
            StatTile("users", compact(m.tradeCount.toLong()), "Predictions", Modifier.weight(1f))
            val closing = closesIn(m.locksAt)
            StatTile("clock",
                if (m.trading) closing.removePrefix("Closes in ").removePrefix("Closes ") else dayLabel(m.locksAt),
                when { !m.trading -> "Closed"; closing.startsWith("Closes in") -> "Left to predict"; else -> "Closes" },
                Modifier.weight(1f))
        }
        m.whyItMoved?.let {
            Spacer(Modifier.height(12.dp))
            Row(Modifier.padding(horizontal = 20.dp).fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(C.Brand50).padding(14.dp).reveal(7)) {
                Ico("sparkles", size = 18.dp, tint = C.Brand600)
                Spacer(Modifier.width(10.dp))
                Column { Text("Why it moved", style = font(13.sp, FontWeight.SemiBold, C.Brand700)); Text(it, style = T.Body) }
            }
        }
        m.rules?.let { r ->
            Spacer(Modifier.height(18.dp))
            Text("How it resolves", style = T.H3, modifier = Modifier.padding(horizontal = 20.dp))
            Spacer(Modifier.height(8.dp))
            RCard(Modifier.padding(horizontal = 20.dp).fillMaxWidth()) {
                Text(r.criteria, style = T.Body)
                Spacer(Modifier.height(10.dp))
                Text("Resolves by ${dayLabel(r.resolutionDeadline)} · ${r.timezone}", style = T.Small)
            }
            Spacer(Modifier.height(10.dp))
            listOf("If unclear" to r.ambiguity, "If cancelled" to r.cancellation, "If postponed" to r.postponement, "Refunds" to r.voidRefund)
                .forEach { (title, body) -> Expandable(title, body) }
        }
        if (m.sources.isNotEmpty()) {
            Spacer(Modifier.height(18.dp))
            Text("Official sources", style = T.H3, modifier = Modifier.padding(horizontal = 20.dp))
            Spacer(Modifier.height(8.dp))
            m.sources.forEach { s ->
                Row(Modifier.padding(horizontal = 20.dp, vertical = 4.dp).fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color.White)
                    .border(1.dp, C.Line, RoundedCornerShape(16.dp))
                    .pressable { if (s.url.startsWith("https://")) context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(s.url))) }
                    .padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Ico("shield-check", size = 18.dp, tint = C.Up)
                    Spacer(Modifier.width(10.dp))
                    Column(Modifier.weight(1f)) {
                        Text(s.authority, style = T.BodyStrong)
                        Text(Uri.parse(s.url).host ?: s.url, style = T.Small)
                    }
                    Ico("arrow-up-right", size = 16.dp, tint = C.Muted)
                }
            }
        }
        Spacer(Modifier.height(10.dp))
        Text("Virtual points only. No cash value, deposits or withdrawals.", style = T.Small, modifier = Modifier.padding(horizontal = 20.dp))
    }
}

@Composable
private fun ResolutionBanner(m: Market) {
    val r = m.resolution ?: return
    val void = r.kind == "VOID"
    Row(Modifier.padding(horizontal = 20.dp).fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(if (void) C.AmberSoft else C.UpSoft).padding(16.dp).reveal(3),
        verticalAlignment = Alignment.Top) {
        Ico(if (void) "circle-slash" else "circle-check", size = 24.dp, tint = if (void) C.Amber else C.Up)
        Spacer(Modifier.width(12.dp))
        Column {
            Text(if (void) "Voided. Every prediction was refunded." else "Resolved: ${m.outcomes.firstOrNull { it.id == r.outcomeId }?.label}", style = T.H3)
            Text(r.reason, style = T.Body)
        }
    }
}

@Composable
private fun Expandable(title: String, body: String) {
    var open by remember { mutableStateOf(false) }
    val rot by animateFloatAsState(if (open) 180f else 0f, label = "rot")
    Column(Modifier.padding(horizontal = 20.dp, vertical = 4.dp).fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color.White)
        .border(1.dp, C.Line, RoundedCornerShape(16.dp)).pressable(pressedScale = 0.99f) { open = !open }.padding(14.dp).animateContentSize(spring(0.8f, 380f))) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(title, style = T.BodyStrong, modifier = Modifier.weight(1f))
            Ico("chevron-down", size = 18.dp, tint = C.Muted, modifier = Modifier.graphicsLayer { rotationZ = rot })
        }
        if (open) { Spacer(Modifier.height(8.dp)); Text(body, style = T.Body) }
    }
}

@Composable
private fun TradeBar(m: Market, onPick: (String) -> Unit) {
    Row(Modifier.fillMaxWidth().background(Color.White).navigationBarsPadding().padding(horizontal = 20.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        if (m.isBinary) m.outcomes.forEachIndexed { i, o ->
            Row(
                Modifier.weight(1f).height(56.dp).clip(RoundedCornerShape(18.dp))
                    .background(if (i == 0) Brush.linearGradient(listOf(C.Brand500, C.Brand700)) else Brush.linearGradient(listOf(C.Brand50, C.Brand50)))
                    .pressable { onPick(o.id) },
                horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(o.label, style = font(17.sp, FontWeight.SemiBold, if (i == 0) Color.White else C.Brand700))
                Spacer(Modifier.width(8.dp))
                Text(o.probability?.let(::pct) ?: "", style = font(15.sp, FontWeight.Medium, if (i == 0) Color.White.copy(alpha = 0.8f) else C.Brand500))
            }
        } else Row(
            Modifier.weight(1f).height(56.dp).clip(RoundedCornerShape(18.dp)).background(Brush.linearGradient(listOf(C.Brand500, C.Brand700)))
                .pressable { onPick(m.leading?.id ?: m.outcomes.first().id) },
            horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
        ) { Text("Make a prediction", style = font(17.sp, FontWeight.SemiBold, Color.White)) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TradeSheet(app: AppState, m: Market, initial: String, onDismiss: () -> Unit, onPlaced: () -> Unit, onSignIn: () -> Unit) {
    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var outcome by remember { mutableStateOf(initial) }
    var points by remember { mutableStateOf(100L) }
    var quote by remember { mutableStateOf<Quote?>(null) }
    var quoteError by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var intent by remember { mutableStateOf<Pair<String, String>?>(null) }
    val scope = rememberCoroutineScope()
    val balance = app.balance ?: 0L
    val o = m.outcomes.first { it.id == outcome }

    LaunchedEffect(outcome, points) {
        delay(200)
        try { quote = app.repo.quote(m.slug, outcome, points); quoteError = null }
        catch (e: RaayoException) { quote = null; quoteError = e.message }
    }

    ModalBottomSheet(onDismiss, sheetState = sheet, containerColor = Color.White, shape = RoundedCornerShape(topStart = 30.dp, topEnd = 30.dp)) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 22.dp).padding(bottom = 26.dp)) {
            Text(m.question, style = T.H3, maxLines = 2)
            Spacer(Modifier.height(14.dp))
            if (app.session == null) {
                Text("Sign in to make predictions. New accounts start with 1,000 virtual points.", style = T.Body)
                Spacer(Modifier.height(18.dp))
                com.raayo.app.ui.components.PrimaryButton("Sign in", Modifier.fillMaxWidth(), onClick = onSignIn)
                return@Column
            }
            // Outcome picker
            Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(C.Chip).padding(4.dp)) {
                m.outcomes.take(if (m.isBinary) 2 else 0).forEach { x ->
                    val on = x.id == outcome
                    val bg by animateFloatAsState(if (on) 1f else 0f, label = "o")
                    Box(Modifier.weight(1f).height(46.dp).clip(RoundedCornerShape(14.dp)).background(Color.White.copy(alpha = bg)).pressable { outcome = x.id },
                        contentAlignment = Alignment.Center) {
                        Text("${x.label} ${x.probability?.let(::pct) ?: ""}", style = font(15.sp, FontWeight.SemiBold, if (on) C.Brand700 else C.Muted))
                    }
                }
            }
            if (!m.isBinary) Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                m.outcomes.forEach { x ->
                    val on = x.id == outcome
                    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(if (on) C.Brand50 else Color.Transparent)
                        .border(1.5.dp, if (on) C.Brand400 else C.Line, RoundedCornerShape(14.dp)).pressable { outcome = x.id }.padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically) {
                        Text(x.label, style = T.BodyStrong, modifier = Modifier.weight(1f))
                        Text(x.probability?.let(::pct) ?: "", style = font(15.sp, FontWeight.SemiBold, C.Brand700))
                    }
                }
            }
            Spacer(Modifier.height(20.dp))
            // Amount
            Text("POINTS TO SPEND", style = T.Caption)
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconCircle("minus", size = 40.dp) { points = (points - 25).coerceAtLeast(1) }
                AnimatedContent(points, transitionSpec = {
                    (fadeIn(tween(180)) + scaleIn(tween(240), initialScale = 0.85f)) togetherWith fadeOut(tween(120))
                }, label = "pts", modifier = Modifier.weight(1f)) { p ->
                    Text(pts(p), style = font(44.sp, FontWeight.SemiBold, C.Ink, tracking = (-0.02).em), textAlign = androidx.compose.ui.text.style.TextAlign.Center, modifier = Modifier.fillMaxWidth())
                }
                IconCircle("plus", size = 40.dp) { points = (points + 25).coerceAtMost(maxOf(1, minOf(balance, 100_000))) }
            }
            Slider(
                value = points.toFloat(), onValueChange = { points = it.roundToLong().coerceAtLeast(1) },
                valueRange = 1f..maxOf(2f, minOf(balance, 5_000).toFloat()),
                colors = SliderDefaults.colors(thumbColor = C.Brand700, activeTrackColor = C.Brand500, inactiveTrackColor = C.Brand100),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(50L, 100L, 250L, 500L).forEach { q -> com.raayo.app.ui.components.Chip(q.toString(), points == q, Modifier.weight(1f)) { points = q } }
            }
            Text("Available: ${pts(balance)} pts", style = T.Small, modifier = Modifier.padding(top = 8.dp))
            Spacer(Modifier.height(16.dp))
            // Quote
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(C.Bg).padding(16.dp).animateContentSize()) {
                val q = quote
                if (q == null) Row(verticalAlignment = Alignment.CenterVertically) {
                    if (quoteError == null) { Spinner(size = 16.dp); Spacer(Modifier.width(8.dp)) }
                    Text(quoteError ?: "Pricing...", style = T.Small)
                } else {
                    Row { Text("You get", style = T.Small, modifier = Modifier.weight(1f)); Text("%.2f shares".format(q.shares / 1e6), style = T.BodyStrong) }
                    Spacer(Modifier.height(6.dp))
                    Row { Text("Pays if ${o.label} wins", style = T.Small, modifier = Modifier.weight(1f)); Text("${pts(q.potentialPayout)} pts", style = font(15.sp, FontWeight.SemiBold, C.Up)) }
                    Spacer(Modifier.height(6.dp))
                    Row { Text("Moves ${o.label}", style = T.Small, modifier = Modifier.weight(1f)); Text("${pct(q.probabilityBefore)} → ${pct(q.probabilityAfter)}", style = T.BodyStrong) }
                }
            }
            Spacer(Modifier.height(18.dp))
            HoldToConfirm(
                label = if (busy) "Placing..." else "Hold to predict ${o.label}",
                enabled = quote != null && !busy && (quote?.points ?: 0) <= balance,
            ) {
                val q = quote ?: return@HoldToConfirm
                val minShares = maxOf(1L, (q.shares * 0.98).toLong())
                val signature = "${m.id}|$outcome|$points|$minShares"
                // Same intent keeps its key, so a retry after a network drop can never double-spend.
                if (intent?.first != signature) intent = signature to "app_${UUID.randomUUID().toString().replace("-", "")}"
                busy = true
                scope.launch {
                    try {
                        val r = app.repo.predict(m.id, outcome, points, minShares, intent!!.second)
                        intent = null
                        app.onPredicted(r.balance)
                        app.notify("Prediction placed: ${o.label} for ${pts(r.points)} pts")
                        onPlaced()
                    } catch (e: RaayoException) {
                        if (e.code == "PRICE_MOVED") intent = null
                        app.fail(e)
                    } finally { busy = false }
                }
            }
            Text("Virtual points only. No cash value.", style = T.Small, modifier = Modifier.align(Alignment.CenterHorizontally).padding(top = 10.dp))
        }
    }
}

/** Press and hold to confirm: a progress sweep fills the button, with haptic ticks. */
@Composable
private fun HoldToConfirm(label: String, enabled: Boolean, onConfirm: () -> Unit) {
    val progress = remember { Animatable(0f) }
    val scope = rememberCoroutineScope()
    val view = LocalView.current
    Box(
        Modifier.fillMaxWidth().height(60.dp).clip(CircleShape).background(if (enabled) C.Brand900 else C.Brand200)
            .pointerInput(enabled) {
                if (!enabled) return@pointerInput
                detectTapGestures(onPress = {
                    view.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
                    val job = scope.launch {
                        progress.animateTo(1f, tween(((1 - progress.value) * 750).toInt(), easing = LinearEasing))
                        view.performHapticFeedback(HapticFeedbackConstants.CONFIRM)
                        onConfirm()
                        progress.snapTo(0f)
                    }
                    tryAwaitRelease()
                    if (progress.value < 1f) { job.cancel(); scope.launch { progress.animateTo(0f, tween(260)) } }
                })
            },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.fillMaxSize()) {
            drawRect(Brush.horizontalGradient(listOf(C.Brand500, C.Brand400)), size = Size(size.width * progress.value, size.height))
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Canvas(Modifier.size(20.dp)) {
                drawArc(Color.White.copy(alpha = 0.3f), 0f, 360f, false, style = Stroke(2.5.dp.toPx()))
                drawArc(Color.White, -90f, 360f * progress.value, false, style = Stroke(2.5.dp.toPx(), cap = StrokeCap.Round))
            }
            Spacer(Modifier.width(10.dp))
            Text(label, style = font(17.sp, FontWeight.SemiBold, Color.White))
        }
    }
}
