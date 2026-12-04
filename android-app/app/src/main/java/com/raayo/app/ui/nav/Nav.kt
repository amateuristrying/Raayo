package com.raayo.app.ui.nav

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.raayo.app.data.SavedType
import com.raayo.app.ui.motion.Ease

sealed interface Route {
    data object Landing : Route
    data object Phone : Route
    data class Main(val tab: Tab = Tab.HOME) : Route
    data class Market(val slug: String) : Route
    data class Event(val slug: String) : Route
    data class Category(val slug: String, val name: String) : Route
    data class Saved(val type: SavedType) : Route
    data object Propose : Route
    data object MyMarkets : Route
    data object Review : Route
    data object Learn : Route
}

enum class Tab(val label: String, val icon: String) {
    HOME("Home", "house"), EXPLORE("Explore", "compass"), SEARCH("Search", "search"), PORTFOLIO("Portfolio", "chart-pie"), YOU("You", "user")
}

class Navigator(start: Route) {
    var stack by mutableStateOf(listOf(start)); private set
    var forward by mutableStateOf(true); private set
    val current get() = stack.last()

    fun push(r: Route) { forward = true; stack = stack + r }
    fun pop(): Boolean { if (stack.size <= 1) return false; forward = false; stack = stack.dropLast(1); return true }
    fun reset(r: Route) { forward = true; stack = listOf(r) }
    fun replaceTop(r: Route) { stack = stack.dropLast(1) + r }
}

private fun transition(forward: Boolean, from: Route, to: Route): ContentTransform {
    // Signing in blooms the app open; everything else slides with depth.
    if (from is Route.Landing || from is Route.Phone) if (to is Route.Main)
        return (fadeIn(tween(520)) + scaleIn(tween(700, easing = Ease.ExpoOut), initialScale = 1.08f)) togetherWith
            (fadeOut(tween(380)) + scaleOut(tween(500), targetScale = 0.94f))
    val dir = if (forward) 1 else -1
    return (slideInHorizontally(tween(460, easing = Ease.ExpoOut)) { w -> dir * w / 3 } + fadeIn(tween(300)) +
        scaleIn(tween(460, easing = Ease.ExpoOut), initialScale = if (forward) 0.98f else 1f)) togetherWith
        (slideOutHorizontally(tween(420, easing = Ease.ExpoOut)) { w -> -dir * w / 5 } + fadeOut(tween(260)) +
            scaleOut(tween(420), targetScale = if (forward) 0.97f else 1.01f))
}

@Composable
fun RouteHost(nav: Navigator, content: @Composable (Route) -> Unit) {
    AnimatedContent(
        nav.current,
        transitionSpec = { transition(nav.forward, initialState, targetState) },
        contentKey = { r -> if (r is Route.Main) "main" else r },
        label = "routes",
    ) { r -> content(r) }
}
