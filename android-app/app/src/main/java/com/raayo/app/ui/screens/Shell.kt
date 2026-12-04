package com.raayo.app.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.raayo.app.R
import com.raayo.app.state.AppState
import com.raayo.app.ui.components.Ico
import com.raayo.app.ui.components.PreviewBadge
import com.raayo.app.ui.motion.CountUp
import com.raayo.app.ui.motion.Ease
import com.raayo.app.ui.motion.pressable
import com.raayo.app.ui.nav.Navigator
import com.raayo.app.ui.nav.Route
import com.raayo.app.ui.nav.Tab
import com.raayo.app.ui.theme.C
import com.raayo.app.ui.theme.font

@Composable
fun MainShell(app: AppState, nav: Navigator, tab: Tab) {
    Box(Modifier.fillMaxSize().background(C.Bg)) {
        AnimatedContent(tab, transitionSpec = {
            (fadeIn(tween(320)) + slideInVertically(tween(420, easing = Ease.ExpoOut)) { it / 18 }) togetherWith fadeOut(tween(160))
        }, label = "tab") { t ->
            when (t) {
                Tab.HOME -> HomeScreen(app, nav)
                Tab.EXPLORE -> ExploreScreen(app, nav)
                Tab.SEARCH -> SearchScreen(app, nav)
                Tab.PORTFOLIO -> PortfolioScreen(app, nav)
                Tab.YOU -> YouScreen(app, nav)
            }
        }
        BottomBar(tab, Modifier.align(Alignment.BottomCenter)) { nav.replaceTop(Route.Main(it)) }
    }
}

@Composable
private fun BottomBar(selected: Tab, modifier: Modifier, onSelect: (Tab) -> Unit) {
    BoxWithConstraints(
        modifier.navigationBarsPadding().padding(horizontal = 16.dp, vertical = 10.dp).fillMaxWidth().height(66.dp)
            .shadow(24.dp, CircleShape, ambientColor = C.Brand900.copy(alpha = 0.18f), spotColor = C.Brand900.copy(alpha = 0.25f))
            .clip(CircleShape).background(C.Brand950),
    ) {
        val slot = maxWidth / Tab.entries.size
        val x by animateDpAsState(slot * selected.ordinal, spring(dampingRatio = 0.72f, stiffness = 380f), label = "x")
        Box(Modifier.offset(x = x).width(slot).fillMaxHeight().padding(7.dp).clip(CircleShape)
            .background(Brush.linearGradient(listOf(C.Brand500, C.Brand600))))
        Row(Modifier.fillMaxSize()) {
            Tab.entries.forEach { t ->
                val on = t == selected
                Column(
                    Modifier.weight(1f).fillMaxHeight().pressable(pressedScale = 0.9f) { onSelect(t) },
                    horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = androidx.compose.foundation.layout.Arrangement.Center,
                ) {
                    Ico(t.icon, size = 20.dp, tint = if (on) Color.White else Color.White.copy(alpha = 0.55f))
                    Spacer(Modifier.height(2.dp))
                    Text(t.label, style = font(10.sp, FontWeight.SemiBold, if (on) Color.White else Color.White.copy(alpha = 0.55f)))
                }
            }
        }
    }
}

/** Screen header: indigo wordmark, preview badge and the live points balance. */
@Composable
fun AppHeader(app: AppState, nav: Navigator) {
    Row(Modifier.fillMaxWidth().statusBarsPadding().padding(start = 20.dp, end = 16.dp, top = 10.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Image(painterResource(R.drawable.raayo_wordmark), "Raayo", colorFilter = ColorFilter.tint(C.Brand700), modifier = Modifier.height(22.dp))
        if (app.previewing) { Spacer(Modifier.width(10.dp)); PreviewBadge() }
        Spacer(Modifier.weight(1f))
        app.balance?.let { b ->
            Row(
                Modifier.clip(CircleShape).background(C.Brand50).border(1.dp, C.Brand100, CircleShape)
                    .pressable { nav.replaceTop(Route.Main(Tab.PORTFOLIO)) }.padding(horizontal = 12.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.size(18.dp).clip(CircleShape).background(Brush.linearGradient(listOf(C.Gold, Color(0xFFE08A1E)))), contentAlignment = Alignment.Center) {
                    Text("R", style = font(10.sp, FontWeight.Bold, Color.White))
                }
                Spacer(Modifier.width(6.dp))
                CountUp(b.toDouble(), font(14.sp, FontWeight.SemiBold, C.Brand800), durationMs = 900)
                Text(" pts", style = font(12.sp, FontWeight.Medium, C.Brand500))
            }
        }
    }
}

