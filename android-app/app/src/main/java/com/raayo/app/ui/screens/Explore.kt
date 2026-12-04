package com.raayo.app.ui.screens

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.raayo.app.data.SavedType
import com.raayo.app.state.AppState
import com.raayo.app.ui.components.Chip
import com.raayo.app.ui.components.EmptyState
import com.raayo.app.ui.components.ErrorState
import com.raayo.app.ui.components.Ico
import com.raayo.app.ui.components.IconCircle
import com.raayo.app.ui.components.SectionTitle
import com.raayo.app.ui.components.SkeletonList
import com.raayo.app.ui.components.Spinner
import com.raayo.app.ui.components.TopBar
import com.raayo.app.ui.components.dayLabel
import com.raayo.app.ui.components.glyphIcon
import com.raayo.app.ui.components.rememberLoad
import com.raayo.app.ui.motion.pressable
import com.raayo.app.ui.motion.reveal
import com.raayo.app.ui.nav.Navigator
import com.raayo.app.ui.nav.Route
import com.raayo.app.ui.theme.C
import com.raayo.app.ui.theme.T
import com.raayo.app.ui.theme.accents
import com.raayo.app.ui.theme.font
import kotlinx.coroutines.delay

@Composable
fun ExploreScreen(app: AppState, nav: Navigator) {
    var tab by rememberSaveable { mutableStateOf(0) }
    Column(Modifier.fillMaxSize()) {
        AppHeader(app, nav)
        Text("Explore", style = T.Display, modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp))
        Segmented(listOf("Categories", "Events"), tab) { tab = it }
        Spacer(Modifier.height(12.dp))
        if (tab == 0) CategoriesGrid(app, nav) else EventsList(app, nav)
    }
}

@Composable
fun Segmented(options: List<String>, selected: Int, onSelect: (Int) -> Unit) {
    BoxWithConstraints(Modifier.padding(horizontal = 20.dp).fillMaxWidth().height(46.dp).clip(CircleShape).background(C.Chip)) {
        val w = maxWidth / options.size
        val x by animateDpAsState(w * selected, spring(0.75f, 420f), label = "seg")
        Box(Modifier.offset(x = x).width(w).fillMaxHeight().padding(4.dp).clip(CircleShape).background(Color.White))
        Row(Modifier.fillMaxSize()) {
            options.forEachIndexed { i, o ->
                Box(Modifier.weight(1f).fillMaxHeight().pressable(haptic = true) { onSelect(i) }, contentAlignment = Alignment.Center) {
                    Text(o, style = font(14.sp, FontWeight.SemiBold, if (i == selected) C.Brand700 else C.Muted))
                }
            }
        }
    }
}

@Composable
private fun CategoriesGrid(app: AppState, nav: Navigator) {
    val cats = rememberLoad(app.repo) { app.repo.categories() }
    val markets = rememberLoad(app.repo, app.tradeTick) { app.repo.markets() }
    val list = cats.data
    when {
        list == null && cats.error != null -> ErrorState(cats.error, cats.retry)
        list == null -> SkeletonList()
        list.isEmpty() -> EmptyState("layout-grid", "No categories yet", "Reviewers publish categories as markets launch.")
        else -> LazyVerticalGrid(GridCells.Fixed(2), contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 120.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            itemsIndexed(list, key = { _, c -> c.id }) { i, c ->
                val (a, b) = accents[c.accent] ?: accents.getValue("indigo")
                val count = markets.data?.count { it.category?.slug == c.slug }
                Box(
                    Modifier.reveal(i, step = 50).aspectRatio(1.05f).clip(RoundedCornerShape(24.dp)).background(Brush.linearGradient(listOf(a, b)))
                        .pressable(pressedScale = 0.96f) { nav.push(Route.Category(c.slug, c.name)) }.clipToBounds(),
                ) {
                    Box(Modifier.align(Alignment.TopEnd).offset(x = 18.dp, y = (-10).dp).graphicsLayer { alpha = 0.2f; rotationZ = -14f }) {
                        Ico(glyphIcon(c.glyph), size = 96.dp, tint = Color.White, stroke = 1.4f)
                    }
                    Column(Modifier.align(Alignment.BottomStart).padding(16.dp)) {
                        Box(Modifier.size(36.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.2f)), contentAlignment = Alignment.Center) {
                            Ico(glyphIcon(c.glyph), size = 18.dp, tint = Color.White)
                        }
                        Spacer(Modifier.height(10.dp))
                        Text(c.name, style = font(18.sp, FontWeight.SemiBold, Color.White))
                        if (count != null) Text(if (count == 1) "1 market" else "$count markets", style = font(12.sp, FontWeight.Medium, Color.White.copy(alpha = 0.8f)))
                    }
                }
            }
        }
    }
}

@Composable
private fun EventsList(app: AppState, nav: Navigator) {
    val events = rememberLoad(app.repo) { app.repo.events() }
    val markets = rememberLoad(app.repo) { app.repo.markets() }
    val list = events.data?.map { e -> if (e.marketCount > 0) e else e.copy(marketCount = markets.data.orEmpty().count { it.eventSlug == e.slug }) }
    when {
        list == null && events.error != null -> ErrorState(events.error, events.retry)
        list == null -> SkeletonList()
        list.isEmpty() -> EmptyState("calendar", "No events yet", "Published events will appear here.")
        else -> LazyColumn(contentPadding = PaddingValues(bottom = 120.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            itemsIndexed(list.sortedBy { it.startsAt }, key = { _, e -> e.id }) { i, e ->
                val (a, b) = accents[e.accent] ?: accents.getValue("indigo")
                Row(Modifier.reveal(i, step = 50).padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
                    // Timeline rail
                    Column(Modifier.width(52.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(e.startsAt?.let { dayLabel(it).substringBefore(' ') } ?: "—", style = font(20.sp, FontWeight.SemiBold, C.Ink))
                        Text(e.startsAt?.let { dayLabel(it).substringAfter(' ').uppercase() } ?: "TBA", style = T.Caption)
                    }
                    Row(
                        Modifier.weight(1f).clip(RoundedCornerShape(20.dp)).background(Color.White).border(1.dp, C.Line, RoundedCornerShape(20.dp))
                            .pressable(pressedScale = 0.97f) { nav.push(Route.Event(e.slug)) }.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(Modifier.size(46.dp).clip(RoundedCornerShape(14.dp)).background(Brush.linearGradient(listOf(a, b))), contentAlignment = Alignment.Center) {
                            Ico(glyphIcon(e.glyph), size = 22.dp, tint = Color.White)
                        }
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(e.title, style = T.BodyStrong, maxLines = 2)
                            Text(listOfNotNull(e.categories.firstOrNull()?.name, if (e.marketCount == 1) "1 market" else if (e.marketCount > 1) "${e.marketCount} markets" else null).joinToString(" · "), style = T.Small)
                        }
                        Ico("chevron-right", size = 18.dp, tint = C.Muted)
                    }
                }
            }
        }
    }
}

@Composable
fun CategoryScreen(app: AppState, nav: Navigator, slug: String, name: String) {
    val markets = rememberLoad(app.repo, slug, app.tradeTick) { app.repo.markets(category = slug) }
    val cats = rememberLoad(app.repo) { app.repo.categories() }
    val cat = cats.data?.firstOrNull { it.slug == slug }
    Column(Modifier.fillMaxSize().background(C.Bg)) {
        TopBar(name, nav::pop) {
            cat?.let { c ->
                val on = app.isSaved(SavedType.CATEGORY, c.id)
                IconCircle(if (on) "circle-check" else "star", tint = if (on) C.Brand600 else C.Ink) {
                    if (app.session == null) app.notify("Sign in to follow categories.", true) else app.toggleSaved(SavedType.CATEGORY, c.id, c.slug, c.name)
                }
            }
        }
        MarketList(markets.data, markets.error, markets.retry, nav)
    }
}

@Composable
fun EventScreen(app: AppState, nav: Navigator, slug: String) {
    val event = rememberLoad(app.repo, slug) { app.repo.event(slug) }
    val markets = rememberLoad(app.repo, slug, app.tradeTick) { app.repo.markets(event = slug) }
    val e = event.data
    Column(Modifier.fillMaxSize().background(C.Bg)) {
        val (a, b) = accents[e?.accent ?: "indigo"] ?: accents.getValue("indigo")
        Box(Modifier.fillMaxWidth().background(Brush.verticalGradient(listOf(a, b))).statusBarsPadding().clipToBounds()) {
            if (e != null) Box(Modifier.align(Alignment.CenterEnd).offset(x = 30.dp).graphicsLayer { alpha = 0.16f; rotationZ = -10f }) {
                Ico(glyphIcon(e.glyph), size = 170.dp, tint = Color.White, stroke = 1.2f)
            }
            Column(Modifier.padding(16.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconCircle("arrow-left", bg = Color.White.copy(alpha = 0.2f), tint = Color.White, onClick = { nav.pop() })
                    Spacer(Modifier.weight(1f))
                    if (e != null) {
                        val on = app.isSaved(SavedType.EVENT, e.id)
                        IconCircle(if (on) "circle-check" else "star", bg = Color.White.copy(alpha = 0.2f), tint = Color.White) {
                            if (app.session == null) app.notify("Sign in to watch events.", true) else app.toggleSaved(SavedType.EVENT, e.id, e.slug, e.title)
                        }
                    }
                }
                Spacer(Modifier.height(26.dp))
                Text(e?.title ?: " ", style = font(28.sp, FontWeight.SemiBold, Color.White, lineHeight = 32.sp), modifier = Modifier.reveal(0))
                Spacer(Modifier.height(8.dp))
                Row(Modifier.reveal(1), verticalAlignment = Alignment.CenterVertically) {
                    Ico("calendar", size = 15.dp, tint = Color.White.copy(alpha = 0.85f))
                    Spacer(Modifier.width(6.dp))
                    Text(e?.startsAt?.let { dayLabel(it) } ?: e?.scheduledDate ?: "Date to be announced",
                        style = font(14.sp, FontWeight.Medium, Color.White.copy(alpha = 0.85f)))
                    e?.categories?.firstOrNull()?.let { Text("  ·  ${it.name}", style = font(14.sp, FontWeight.Medium, Color.White.copy(alpha = 0.85f))) }
                }
                Spacer(Modifier.height(8.dp))
            }
        }
        Spacer(Modifier.height(14.dp))
        SectionTitle("Markets")
        Spacer(Modifier.height(10.dp))
        MarketList(markets.data, markets.error ?: event.error, { markets.retry(); event.retry() }, nav)
    }
}

@Composable
fun MarketList(list: List<com.raayo.app.data.Market>?, error: Throwable?, retry: () -> Unit, nav: Navigator) {
    when {
        list == null && error != null -> ErrorState(error, retry)
        list == null -> SkeletonList()
        list.isEmpty() -> EmptyState("compass", "No markets here yet", "Check back soon, or propose one from the You tab.")
        else -> LazyColumn(contentPadding = PaddingValues(bottom = 40.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            itemsIndexed(list, key = { _, m -> m.id }) { i, m -> Box(Modifier.reveal(i, step = 55)) { MarketRow(m) { nav.push(Route.Market(m.slug)) } } }
        }
    }
}

@Composable
fun SearchScreen(app: AppState, nav: Navigator) {
    var query by rememberSaveable { mutableStateOf("") }
    var debounced by remember { mutableStateOf("") }
    LaunchedEffect(query) { delay(280); debounced = query.trim() }
    val markets = rememberLoad(app.repo, debounced) { if (debounced.isEmpty()) null else app.repo.markets(query = debounced) }
    val events = rememberLoad(app.repo, debounced) { if (debounced.isEmpty()) null else app.repo.events(query = debounced) }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { delay(350); focus.requestFocus() }
    Column(Modifier.fillMaxSize()) {
        AppHeader(app, nav)
        Text("Search", style = T.Display, modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp))
        Row(
            Modifier.padding(horizontal = 20.dp).fillMaxWidth().height(54.dp).clip(CircleShape).background(Color.White).border(1.5.dp, C.Brand200, CircleShape).padding(horizontal = 18.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Ico("search", size = 20.dp, tint = C.Brand600)
            Spacer(Modifier.width(10.dp))
            BasicTextField(query, { query = it.take(120) }, singleLine = true, textStyle = font(16.sp, color = C.Ink), cursorBrush = SolidColor(C.Brand600),
                modifier = Modifier.weight(1f).focusRequester(focus),
                decorationBox = { inner -> if (query.isEmpty()) Text("Markets, events, topics", style = font(16.sp, color = C.Muted)); inner() })
            if (markets.loading && debounced.isNotEmpty()) Spinner(size = 18.dp)
            else if (query.isNotEmpty()) Box(Modifier.pressable { query = "" }) { Ico("x", size = 18.dp, tint = C.Muted) }
        }
        Spacer(Modifier.height(14.dp))
        if (debounced.isEmpty()) {
            Text("TRY", style = T.Caption, modifier = Modifier.padding(horizontal = 20.dp))
            Spacer(Modifier.height(8.dp))
            androidx.compose.foundation.layout.FlowRow(Modifier.padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("RBI", "Budget", "Test", "Election", "IPL", "Sensex", "ISRO").forEach { s -> Chip(s, false, icon = "trending-up") { query = s } }
            }
        } else {
            val ms = markets.data.orEmpty(); val es = events.data.orEmpty()
            if (markets.data != null && ms.isEmpty() && es.isEmpty()) EmptyState("search", "No results", "Nothing matches “$debounced”. Try a broader word.")
            else LazyColumn(contentPadding = PaddingValues(bottom = 120.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (es.isNotEmpty()) {
                    item { SectionTitle("Events") }
                    itemsIndexed(es, key = { _, e -> "e" + e.id }) { i, e ->
                        Row(Modifier.reveal(i, step = 40).padding(horizontal = 20.dp).fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color.White)
                            .pressable { nav.push(Route.Event(e.slug)) }.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                            Ico("calendar", size = 18.dp, tint = C.Brand600)
                            Spacer(Modifier.width(10.dp))
                            Text(e.title, style = T.BodyStrong, modifier = Modifier.weight(1f))
                            Ico("chevron-right", size = 18.dp, tint = C.Muted)
                        }
                    }
                }
                if (ms.isNotEmpty()) {
                    item { SectionTitle("Markets") }
                    itemsIndexed(ms, key = { _, m -> "m" + m.id }) { i, m -> Box(Modifier.reveal(i, step = 40)) { MarketRow(m) { nav.push(Route.Market(m.slug)) } } }
                }
            }
        }
    }
}
