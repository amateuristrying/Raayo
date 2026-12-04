package com.raayo.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.raayo.app.state.AppState
import com.raayo.app.ui.components.Chip
import com.raayo.app.ui.components.EmptyState
import com.raayo.app.ui.components.ErrorState
import com.raayo.app.ui.components.SectionTitle
import com.raayo.app.ui.components.SkeletonList
import com.raayo.app.ui.components.glyphIcon
import com.raayo.app.ui.components.pct
import com.raayo.app.ui.components.rememberLoad
import com.raayo.app.ui.motion.reveal
import com.raayo.app.ui.nav.Navigator
import com.raayo.app.ui.nav.Route
import com.raayo.app.ui.nav.Tab

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(app: AppState, nav: Navigator) {
    var refresh by remember { mutableStateOf(0) }
    val markets = rememberLoad(app.repo, app.tradeTick, refresh) { app.repo.markets() }
    val events = rememberLoad(app.repo, refresh) { app.repo.events() }
    val categories = rememberLoad(app.repo) { app.repo.categories() }
    var filter by remember { mutableStateOf<String?>(null) }

    Column(Modifier.fillMaxSize()) {
        AppHeader(app, nav)
        PullToRefreshBox(isRefreshing = markets.loading && markets.data != null, onRefresh = { refresh++ }, modifier = Modifier.weight(1f)) {
            val list = markets.data
            when {
                list == null && markets.error != null -> ErrorState(markets.error, markets.retry)
                list == null -> SkeletonList()
                list.isEmpty() -> EmptyState("compass", "No markets yet", "Published markets will appear here as reviewers approve them.")
                else -> LazyColumn(contentPadding = PaddingValues(bottom = 120.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    item {
                        Ticker(list.filter { it.trading }.sortedByDescending { it.tradeCount }.take(6).map { m ->
                            m.question.removePrefix("Will ").removeSuffix("?").take(34) to (m.headline?.probability?.let(::pct) ?: "")
                        })
                    }
                    val hero = list.filter { it.trading && it.isBinary }.maxByOrNull { it.volume } ?: list.first()
                    item {
                        // Live list reads carry no history; fetch the hero's chart separately.
                        val history = rememberLoad(app.repo, hero.slug, app.tradeTick) { if (hero.history.size > 1) hero.history else app.repo.history(hero.slug) }
                        Box(Modifier.reveal(0)) { HeroMarketCard(hero.copy(history = history.data ?: hero.history)) { nav.push(Route.Market(hero.slug)) } }
                    }
                    item {
                        LazyRow(contentPadding = PaddingValues(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.reveal(1)) {
                            item { Chip("All", filter == null) { filter = null } }
                            items(categories.data.orEmpty()) { c -> Chip(c.name, filter == c.slug, icon = glyphIcon(c.glyph)) { filter = if (filter == c.slug) null else c.slug } }
                        }
                    }
                    val closing = list.filter { it.trading }.sortedBy { it.locksAt }.take(6)
                    if (closing.isNotEmpty() && filter == null) {
                        item { SectionTitle("Closing soon", Modifier.reveal(2)) }
                        item {
                            LazyRow(contentPadding = PaddingValues(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.reveal(3)) {
                                items(closing, key = { it.id }) { m -> MarketTile(m) { nav.push(Route.Market(m.slug)) } }
                            }
                        }
                    }
                    // Count markets per event here; the API's event reads don't carry counts.
                    val evs = events.data.orEmpty().map { e -> if (e.marketCount > 0) e else e.copy(marketCount = list.count { it.eventSlug == e.slug }) }
                    if (evs.isNotEmpty() && filter == null) {
                        item { SectionTitle("Events to watch", Modifier.reveal(4), action = "All") { nav.replaceTop(Route.Main(Tab.EXPLORE)) } }
                        item {
                            LazyRow(contentPadding = PaddingValues(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.reveal(5)) {
                                items(evs, key = { it.id }) { e -> EventCard(e) { nav.push(Route.Event(e.slug)) } }
                            }
                        }
                    }
                    val shown = list.filter { filter == null || it.category?.slug == filter }.sortedByDescending { it.volume }
                    item { SectionTitle(if (filter == null) "Trending" else categories.data?.firstOrNull { it.slug == filter }?.name ?: "Markets", Modifier.reveal(6)) }
                    itemsIndexed(shown, key = { _, m -> "row-${m.id}" }) { i, m ->
                        Box(Modifier.reveal(7 + i, step = 55).animateItem()) { MarketRow(m) { nav.push(Route.Market(m.slug)) } }
                    }
                    if (shown.isEmpty()) item { EmptyState("search", "Nothing here yet", "No markets in this category right now.") }
                    item { Spacer(Modifier.height(4.dp)) }
                }
            }
        }
    }
}
