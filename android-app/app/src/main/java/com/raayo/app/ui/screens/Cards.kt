package com.raayo.app.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.layout
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.raayo.app.data.EventInfo
import com.raayo.app.data.Market
import com.raayo.app.ui.components.AreaChart
import com.raayo.app.ui.components.Delta
import com.raayo.app.ui.components.GlyphTile
import com.raayo.app.ui.components.Ico
import com.raayo.app.ui.components.LiveDot
import com.raayo.app.ui.components.ProbabilityBar
import com.raayo.app.ui.components.RCard
import com.raayo.app.ui.components.Sparkline
import com.raayo.app.ui.components.closesIn
import com.raayo.app.ui.components.compact
import com.raayo.app.ui.components.dayLabel
import com.raayo.app.ui.components.glyphIcon
import com.raayo.app.ui.components.pct
import com.raayo.app.ui.motion.Ease
import com.raayo.app.ui.motion.pressable
import com.raayo.app.ui.theme.C
import com.raayo.app.ui.theme.T
import com.raayo.app.ui.theme.accents
import com.raayo.app.ui.theme.font
import kotlin.math.roundToInt

/** The headline market: dark indigo card with a live area chart. */
@Composable
fun HeroMarketCard(m: Market, onClick: () -> Unit) {
    val lead = m.headline
    val p = lead?.probability ?: 0.0
    val count = remember(m.slug) { Animatable(0f) }
    LaunchedEffect(p) { count.animateTo((p * 100).toFloat(), tween(1300, easing = Ease.Power3Out)) }
    Column(
        Modifier.padding(horizontal = 20.dp).fillMaxWidth()
            .shadow(28.dp, RoundedCornerShape(28.dp), spotColor = C.Brand700.copy(alpha = 0.45f))
            .clip(RoundedCornerShape(28.dp))
            .background(Brush.linearGradient(listOf(Color(0xFF2B1A9A), C.Brand900, C.Brand950), start = Offset.Zero, end = Offset(900f, 1400f)))
            .pressable(pressedScale = 0.98f, onClick = onClick)
            .padding(20.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("INDIA'S PULSE", style = font(11.sp, FontWeight.SemiBold, C.Brand300, tracking = 0.14.em))
            Spacer(Modifier.width(8.dp))
            LiveDot(Color(0xFF5BE0A3))
            Spacer(Modifier.weight(1f))
            Text(closesIn(m.locksAt), style = font(12.sp, FontWeight.Medium, Color.White.copy(alpha = 0.6f)))
        }
        Spacer(Modifier.height(12.dp))
        Text(m.question, style = font(23.sp, FontWeight.SemiBold, Color.White, lineHeight = 28.sp, tracking = (-0.01).em))
        Spacer(Modifier.height(14.dp))
        Row(verticalAlignment = Alignment.Bottom) {
            Text("${count.value.roundToInt()}%", style = font(46.sp, FontWeight.SemiBold, Color.White, tracking = (-0.03).em))
            Spacer(Modifier.width(10.dp))
            Column(Modifier.padding(bottom = 9.dp)) {
                Text(lead?.label?.uppercase() ?: "", style = font(12.sp, FontWeight.SemiBold, C.Brand300, tracking = 0.1.em))
                Delta(m.history)
            }
            Spacer(Modifier.weight(1f))
            Column(horizontalAlignment = Alignment.End, modifier = Modifier.padding(bottom = 9.dp)) {
                Text(compact(m.volume) + " pts", style = font(15.sp, FontWeight.SemiBold, Color.White))
                Text("${compact(m.tradeCount.toLong())} predictions", style = font(11.sp, color = Color.White.copy(alpha = 0.55f)))
            }
        }
        if (m.history.size > 1) {
            Spacer(Modifier.height(8.dp))
            AreaChart(m.history, Modifier.fillMaxWidth().height(120.dp), line = Color(0xFFB7A8FF), fill = C.Brand400, dark = true)
        }
        m.whyItMoved?.let {
            Spacer(Modifier.height(12.dp))
            Row(Modifier.clip(RoundedCornerShape(14.dp)).background(Color.White.copy(alpha = 0.08f)).padding(12.dp)) {
                Ico("sparkles", size = 16.dp, tint = C.Brand300)
                Spacer(Modifier.width(8.dp))
                Text(it, style = font(13.sp, color = Color.White.copy(alpha = 0.85f), lineHeight = 18.sp))
            }
        }
    }
}

/** A market in a list: topic tile, question, leading outcome and its probability. */
@Composable
fun MarketRow(m: Market, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val lead = m.headline
    RCard(modifier.padding(horizontal = 20.dp).fillMaxWidth(), onClick = onClick, padding = 14.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            GlyphTile(m.glyph ?: m.category?.glyph, m.category?.accent ?: "indigo", size = 44.dp, rounded = true)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(m.question, style = T.BodyStrong.copy(color = C.Ink), maxLines = 2, overflow = TextOverflow.Ellipsis)
                Spacer(Modifier.height(3.dp))
                Text(listOfNotNull(m.category?.name, if (m.status == "LIVE") closesIn(m.locksAt) else m.status.lowercase().replaceFirstChar { it.uppercase() }).joinToString(" · "),
                    style = T.Small, maxLines = 1)
            }
            Spacer(Modifier.width(10.dp))
            Column(horizontalAlignment = Alignment.End) {
                Text(lead?.probability?.let { pct(it) } ?: "—", style = font(20.sp, FontWeight.SemiBold, C.Ink))
                Text(lead?.label ?: "", style = font(11.sp, FontWeight.Medium, C.Muted), maxLines = 1)
            }
        }
        if (lead?.probability != null) {
            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                ProbabilityBar(lead.probability, Modifier.weight(1f), height = 6.dp)
                if (m.history.size > 1) { Spacer(Modifier.width(12.dp)); Sparkline(m.history.takeLast(24), Modifier.width(54.dp).height(18.dp)) }
            }
        }
    }
}

/** Compact card for horizontal carousels. */
@Composable
fun MarketTile(m: Market, onClick: () -> Unit) {
    val lead = m.headline
    RCard(Modifier.width(232.dp), onClick = onClick, padding = 14.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            GlyphTile(m.glyph ?: m.category?.glyph, m.category?.accent ?: "indigo", size = 30.dp)
            Spacer(Modifier.width(8.dp))
            Text(m.category?.name ?: "", style = T.Small, modifier = Modifier.weight(1f))
            Text(closesIn(m.locksAt).removePrefix("Closes in "), style = font(11.sp, FontWeight.SemiBold, C.Amber))
        }
        Spacer(Modifier.height(10.dp))
        Text(m.question, style = T.BodyStrong.copy(color = C.Ink), maxLines = 2, overflow = TextOverflow.Ellipsis, minLines = 2)
        Spacer(Modifier.height(10.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(lead?.probability?.let { pct(it) } ?: "—", style = font(22.sp, FontWeight.SemiBold, C.Brand700))
            Spacer(Modifier.width(6.dp))
            Text(lead?.label ?: "", style = T.Small, modifier = Modifier.weight(1f), maxLines = 1)
            Delta(m.history)
        }
    }
}

/** Event card with a gradient band, its icon watermark and market count. */
@Composable
fun EventCard(e: EventInfo, onClick: () -> Unit) {
    val (a, b) = accents[e.accent] ?: accents.getValue("indigo")
    Column(Modifier.width(250.dp).shadow(12.dp, RoundedCornerShape(22.dp), spotColor = b.copy(alpha = 0.3f)).clip(RoundedCornerShape(22.dp)).background(Color.White).pressable(pressedScale = 0.97f, onClick = onClick)) {
        Box(Modifier.fillMaxWidth().height(92.dp).background(Brush.linearGradient(listOf(a, b))).clipToBounds()) {
            Box(Modifier.align(Alignment.CenterEnd).padding(end = 12.dp).graphicsLayer { alpha = 0.22f; rotationZ = -12f }) {
                Ico(glyphIcon(e.glyph), size = 76.dp, tint = Color.White, stroke = 1.5f)
            }
            Row(Modifier.align(Alignment.BottomStart).padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                Ico(glyphIcon(e.glyph), size = 18.dp, tint = Color.White)
                Spacer(Modifier.width(8.dp))
                Text(if (e.marketCount == 1) "1 market" else "${e.marketCount} markets", style = font(12.sp, FontWeight.SemiBold, Color.White))
            }
        }
        Column(Modifier.padding(14.dp)) {
            Text(e.title, style = T.H3, maxLines = 2, overflow = TextOverflow.Ellipsis, minLines = 2)
            Spacer(Modifier.height(6.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Ico("calendar", size = 14.dp, tint = C.Muted)
                Spacer(Modifier.width(5.dp))
                Text(e.startsAt?.let { dayLabel(it) } ?: e.scheduledDate ?: "Date to be announced", style = T.Small)
            }
        }
    }
}

/** Endless marquee of live headlines. */
@Composable
fun Ticker(items: List<Pair<String, String>>) {
    if (items.isEmpty()) return
    Row(
        Modifier.fillMaxWidth().height(36.dp).background(Color.White).drawBehind { drawLine(C.Line, Offset(0f, size.height), Offset(size.width, size.height)) }.clipToBounds(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(Modifier.padding(start = 16.dp, end = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            LiveDot(C.Down)
            Spacer(Modifier.width(6.dp))
            Text("LIVE", style = font(11.sp, FontWeight.SemiBold, C.Down, tracking = 0.1.em))
        }
        Row(Modifier.weight(1f).basicMarquee(iterations = Int.MAX_VALUE, velocity = 38.dp), horizontalArrangement = Arrangement.spacedBy(28.dp)) {
            items.forEach { (label, value) ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(label, style = font(13.sp, FontWeight.Medium, C.InkSoft), maxLines = 1)
                    Spacer(Modifier.width(6.dp))
                    Text(value, style = font(13.sp, FontWeight.SemiBold, C.Brand600))
                }
            }
            Spacer(Modifier.width(28.dp))
        }
    }
}

@Composable
fun StatTile(icon: String, value: String, label: String, modifier: Modifier = Modifier) {
    Column(modifier.clip(RoundedCornerShape(18.dp)).background(Color.White).padding(14.dp)) {
        Box(Modifier.size(32.dp).clip(CircleShape).background(C.Brand50), contentAlignment = Alignment.Center) { Ico(icon, size = 16.dp, tint = C.Brand600) }
        Spacer(Modifier.height(10.dp))
        Text(value, style = font(19.sp, FontWeight.SemiBold, C.Ink))
        Text(label, style = T.Small)
    }
}
