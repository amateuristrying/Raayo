package com.raayo.app.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.raayo.app.data.Position
import com.raayo.app.state.AppState
import com.raayo.app.ui.components.EmptyState
import com.raayo.app.ui.components.ErrorState
import com.raayo.app.ui.components.Ico
import com.raayo.app.ui.components.PrimaryButton
import com.raayo.app.ui.components.RCard
import com.raayo.app.ui.components.SkeletonList
import com.raayo.app.ui.components.dayLabel
import com.raayo.app.ui.components.pct
import com.raayo.app.ui.components.pts
import com.raayo.app.ui.components.rememberLoad
import com.raayo.app.ui.motion.CountUp
import com.raayo.app.ui.motion.animatedFraction
import com.raayo.app.ui.motion.reveal
import com.raayo.app.ui.nav.Navigator
import com.raayo.app.ui.nav.Route
import com.raayo.app.ui.nav.Tab
import com.raayo.app.ui.theme.C
import com.raayo.app.ui.theme.T
import com.raayo.app.ui.theme.font

@Composable
fun SignInPrompt(nav: Navigator, what: String) {
    Column(Modifier.fillMaxWidth().padding(28.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(72.dp).clip(CircleShape).background(C.Brand50), contentAlignment = Alignment.Center) { Ico("lock", size = 30.dp, tint = C.Brand600) }
        Spacer(Modifier.height(14.dp))
        Text("Sign in to see $what", style = T.H3)
        Spacer(Modifier.height(6.dp))
        Text("New accounts start with 1,000 virtual points.", style = T.Body)
        Spacer(Modifier.height(18.dp))
        PrimaryButton("Sign in", Modifier.fillMaxWidth()) { nav.push(Route.Landing) }
    }
}

@Composable
fun PortfolioScreen(app: AppState, nav: Navigator) {
    var tab by rememberSaveable { mutableIntStateOf(0) }
    Column(Modifier.fillMaxSize()) {
        AppHeader(app, nav)
        Text("Portfolio", style = T.Display, modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp))
        if (app.session == null) { SignInPrompt(nav, "your portfolio"); return }
        val portfolio = rememberLoad(app.repo, app.tradeTick) { app.repo.portfolio() }
        val activity = rememberLoad(app.repo, app.tradeTick) { app.repo.activity() }
        val p = portfolio.data
        when {
            p == null && portfolio.error != null -> ErrorState(portfolio.error, portfolio.retry)
            p == null -> SkeletonList()
            else -> LazyColumn(contentPadding = PaddingValues(bottom = 120.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                item { BalanceCard(p.balance, p.invested, p.estimatedValue, p.settledPayout) }
                item { Box(Modifier.reveal(1)) { Segmented(listOf("Open", "Settled", "Activity"), tab) { tab = it } } }
                item {
                    AnimatedContent(tab, transitionSpec = { fadeIn(tween(260)) togetherWith fadeOut(tween(120)) }, label = "ptab") { t ->
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            when (t) {
                                0, 1 -> {
                                    val list = p.positions.filter { (it.resolutionKind == null) == (t == 0) }
                                    if (list.isEmpty()) EmptyState(if (t == 0) "chart-line" else "circle-check",
                                        if (t == 0) "No open predictions" else "Nothing settled yet",
                                        if (t == 0) "Pick a market and back the outcome you believe in." else "Resolved markets and payouts show up here.",
                                        if (t == 0) "Browse markets" else null) { nav.replaceTop(Route.Main(Tab.HOME)) }
                                    list.forEachIndexed { i, pos -> Box(Modifier.reveal(i, step = 50)) { PositionCard(pos) { nav.push(Route.Market(pos.marketSlug)) } } }
                                }
                                else -> RCard(Modifier.padding(horizontal = 20.dp).fillMaxWidth(), padding = 4.dp) {
                                    val items = activity.data?.items.orEmpty()
                                    if (items.isEmpty()) Text("No activity yet.", style = T.Body, modifier = Modifier.padding(16.dp))
                                    items.forEachIndexed { i, a ->
                                        Row(Modifier.reveal(i, step = 35).padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                                            val (icon, title) = when (a.kind) {
                                                "SIGNUP_GRANT" -> "sparkles" to "Welcome points"
                                                "PREDICTION" -> "trending-up" to "Predicted ${a.outcomeLabel ?: ""}"
                                                "PAYOUT" -> "trophy" to "Payout"
                                                else -> "refresh-cw" to "Refund"
                                            }
                                            Box(Modifier.size(36.dp).clip(CircleShape).background(if (a.amount > 0) C.UpSoft else C.Brand50), contentAlignment = Alignment.Center) {
                                                Ico(icon, size = 17.dp, tint = if (a.amount > 0) C.Up else C.Brand600)
                                            }
                                            Spacer(Modifier.width(12.dp))
                                            Column(Modifier.weight(1f)) {
                                                Text(title, style = T.BodyStrong)
                                                Text(a.question ?: dayLabel(a.createdAt), style = T.Small, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            }
                                            Text((if (a.amount > 0) "+" else "") + pts(a.amount), style = font(15.sp, FontWeight.SemiBold, if (a.amount > 0) C.Up else C.Ink))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun BalanceCard(balance: Long, invested: Long, estimated: Double, won: Long) {
    val total = (balance + invested).coerceAtLeast(1)
    val sweep = animatedFraction(invested.toFloat() / total, durationMs = 1300)
    Row(
        Modifier.reveal(0).padding(horizontal = 20.dp).fillMaxWidth().shadow(24.dp, RoundedCornerShape(26.dp), spotColor = C.Brand700.copy(alpha = 0.4f))
            .clip(RoundedCornerShape(26.dp)).background(Brush.linearGradient(listOf(Color(0xFF2B1A9A), C.Brand900), Offset.Zero, Offset(900f, 700f))).padding(20.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text("AVAILABLE", style = font(11.sp, FontWeight.SemiBold, C.Brand300, tracking = 0.14.em))
            Row(verticalAlignment = Alignment.Bottom) {
                CountUp(balance.toDouble(), font(40.sp, FontWeight.SemiBold, Color.White, tracking = (-0.02).em))
                Text(" pts", style = font(15.sp, FontWeight.Medium, C.Brand300), modifier = Modifier.padding(bottom = 7.dp))
            }
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                Mini("In play", pts(invested)); Mini("Worth now", "~" + pts(estimated.toLong())); Mini("Won", pts(won))
            }
        }
        Box(Modifier.size(86.dp), contentAlignment = Alignment.Center) {
            Canvas(Modifier.size(86.dp)) {
                val s = Stroke(10.dp.toPx(), cap = StrokeCap.Round)
                drawArc(Color.White.copy(alpha = 0.12f), 0f, 360f, false, style = s)
                drawArc(Brush.sweepGradient(listOf(C.Brand300, Color(0xFF7CF0C0), C.Brand300)), -90f, 360f * sweep, false, style = s)
            }
            Text(pct(invested.toDouble() / total), style = font(15.sp, FontWeight.SemiBold, Color.White))
        }
    }
}

@Composable
private fun Mini(label: String, value: String) = Column {
    Text(value, style = font(15.sp, FontWeight.SemiBold, Color.White))
    Text(label, style = font(11.sp, color = Color.White.copy(alpha = 0.6f)))
}

@Composable
private fun PositionCard(p: Position, onClick: () -> Unit) {
    val won = p.resolutionKind == "OUTCOME" && (p.payout ?: 0) > 0
    RCard(Modifier.padding(horizontal = 20.dp).fillMaxWidth(), onClick = onClick, padding = 14.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(42.dp).clip(RoundedCornerShape(14.dp)).background(when {
                p.resolutionKind == null -> C.Brand50; won || p.resolutionKind == "VOID" -> C.UpSoft; else -> C.Chip
            }), contentAlignment = Alignment.Center) {
                Ico(when { p.resolutionKind == null -> "clock"; p.resolutionKind == "VOID" -> "circle-slash"; won -> "trophy"; else -> "x" }, size = 19.dp,
                    tint = when { p.resolutionKind == null -> C.Brand600; won || p.resolutionKind == "VOID" -> C.Up; else -> C.Muted })
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(p.question, style = T.BodyStrong, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text("${p.outcomeLabel} · ${"%.2f".format(p.shares / 1e6)} shares · cost ${pts(p.cost)}", style = T.Small, maxLines = 1)
            }
            Spacer(Modifier.width(8.dp))
            Column(horizontalAlignment = Alignment.End) {
                if (p.resolutionKind != null) {
                    Text("${pts(p.payout ?: 0)} pts", style = font(16.sp, FontWeight.SemiBold, if ((p.payout ?: 0) > 0) C.Up else C.Muted))
                    Text(if (p.resolutionKind == "VOID") "Refunded" else if (won) "Won" else "Lost", style = T.Small)
                } else {
                    Text(p.probability?.let(::pct) ?: "—", style = font(16.sp, FontWeight.SemiBold, C.Ink))
                    Text("~${pts((p.estimatedValue ?: 0.0).toLong())} pts", style = T.Small)
                }
            }
        }
    }
}
