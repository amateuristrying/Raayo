package com.raayo.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.raayo.app.data.MarketDraft
import com.raayo.app.data.MarketSummary
import com.raayo.app.data.RaayoException
import com.raayo.app.data.SavedType
import com.raayo.app.state.AppState
import com.raayo.app.ui.components.Chip
import com.raayo.app.ui.components.EmptyState
import com.raayo.app.ui.components.ErrorState
import com.raayo.app.ui.components.Ico
import com.raayo.app.ui.components.PreviewBadge
import com.raayo.app.ui.components.PrimaryButton
import com.raayo.app.ui.components.RCard
import com.raayo.app.ui.components.SkeletonList
import com.raayo.app.ui.components.SoftButton
import com.raayo.app.ui.components.StatusPill
import com.raayo.app.ui.components.TopBar
import com.raayo.app.ui.components.dayLabel
import com.raayo.app.ui.components.rememberLoad
import com.raayo.app.ui.motion.pressable
import com.raayo.app.ui.motion.reveal
import com.raayo.app.ui.motion.shake
import com.raayo.app.ui.nav.Navigator
import com.raayo.app.ui.nav.Route
import com.raayo.app.ui.theme.C
import com.raayo.app.ui.theme.T
import com.raayo.app.ui.theme.font
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.ZoneId
import java.time.temporal.ChronoUnit

@Composable
fun YouScreen(app: AppState, nav: Navigator) {
    val scope = rememberCoroutineScope()
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 120.dp)) {
        AppHeader(app, nav)
        if (app.session == null) { SignInPrompt(nav, "your account"); return }
        val p = app.profile
        val contact = app.session?.contact.orEmpty()
        // "+919876543210" → "+91 98765 43210"
        val shown = Regex("^\\+91(\\d{5})(\\d{5})$").find(contact)?.let { "+91 ${it.groupValues[1]} ${it.groupValues[2]}" } ?: contact
        val name = p?.displayName ?: shown.ifEmpty { "You" }
        var editing by remember { mutableStateOf(false) }
        Row(
            Modifier.reveal(0).padding(20.dp).fillMaxWidth().clip(RoundedCornerShape(26.dp))
                .background(Brush.linearGradient(listOf(C.Brand600, C.Brand800))).pressable(pressedScale = 0.98f) { editing = true }.padding(20.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(58.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.18f)), contentAlignment = Alignment.Center) {
                val initial = name.trim().firstOrNull()?.takeIf { it.isLetter() }
                if (initial != null) Text(initial.uppercase(), style = font(24.sp, FontWeight.SemiBold, Color.White))
                else Ico("user", size = 26.dp, tint = Color.White)
            }
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(name, style = font(19.sp, FontWeight.SemiBold, Color.White), maxLines = 1, modifier = Modifier.weight(1f, fill = false))
                    Spacer(Modifier.width(6.dp))
                    Ico("sliders-horizontal", size = 14.dp, tint = Color.White.copy(alpha = 0.7f))
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(if (p?.isReviewer == true) "Reviewer" else "Member", style = font(13.sp, color = Color.White.copy(alpha = 0.75f)))
                    if (app.previewing) { Spacer(Modifier.width(8.dp)); PreviewBadge(dark = true) }
                }
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(com.raayo.app.ui.components.pts(app.balance ?: 0), style = font(20.sp, FontWeight.SemiBold, Color.White))
                Text("points", style = font(12.sp, color = Color.White.copy(alpha = 0.7f)))
            }
        }
        if (editing) NameSheet(p?.displayName.orEmpty(), onDismiss = { editing = false }) { new ->
            editing = false
            scope.launch { try { app.rename(new); app.notify("Name updated") } catch (e: Throwable) { app.fail(e) } }
        }
        val items = buildList {
            add(Triple("bookmark", "Bookmarks", Route.Saved(SavedType.MARKET) as Route))
            add(Triple("star", "Watchlist", Route.Saved(SavedType.EVENT)))
            add(Triple("circle-plus", "Propose a market", Route.Propose))
            add(Triple("file-text", "My markets", Route.MyMarkets))
            if (p?.isReviewer == true) add(Triple("clipboard-check", if (app.previewing) "Review queue (preview)" else "Review queue", Route.Review))
            add(Triple("book-open", "How Raayo works", Route.Learn))
        }
        RCard(Modifier.padding(horizontal = 20.dp).fillMaxWidth(), padding = 6.dp) {
            items.forEachIndexed { i, (icon, label, route) ->
                Row(Modifier.reveal(i + 1, step = 45).fillMaxWidth().clip(RoundedCornerShape(16.dp)).pressable(pressedScale = 0.98f) { nav.push(route) }.padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(38.dp).clip(RoundedCornerShape(12.dp)).background(C.Brand50), contentAlignment = Alignment.Center) { Ico(icon, size = 18.dp, tint = C.Brand600) }
                    Spacer(Modifier.width(14.dp))
                    Text(label, style = T.BodyStrong, modifier = Modifier.weight(1f))
                    val count = when (route) {
                        is Route.Saved -> app.saved.count { if (route.type == SavedType.MARKET) it.type == SavedType.MARKET else it.type != SavedType.MARKET }
                        else -> null
                    }
                    if (count != null && count > 0) Text("$count", style = font(13.sp, FontWeight.SemiBold, C.Brand600), modifier = Modifier.padding(end = 6.dp))
                    Ico("chevron-right", size = 18.dp, tint = C.Muted)
                }
            }
        }
        Spacer(Modifier.height(14.dp))
        if (app.previewing) SoftButton("Reset preview data", Modifier.padding(horizontal = 20.dp).fillMaxWidth(), icon = "refresh-cw") { app.resetPreview() }
        Spacer(Modifier.height(10.dp))
        SoftButton("Sign out", Modifier.padding(horizontal = 20.dp).fillMaxWidth(), icon = "log-out", tint = C.Down, bg = C.DownSoft) {
            app.signOut(); nav.reset(Route.Landing)
        }
        Spacer(Modifier.height(18.dp))
        Text("Raayo · Virtual points only, no cash value.", style = T.Small, modifier = Modifier.align(Alignment.CenterHorizontally))
    }
}

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
private fun NameSheet(current: String, onDismiss: () -> Unit, onSave: (String?) -> Unit) {
    var value by remember { mutableStateOf(current) }
    androidx.compose.material3.ModalBottomSheet(onDismiss, containerColor = Color.White, shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)) {
        Column(Modifier.padding(horizontal = 22.dp).padding(bottom = 26.dp).imePadding()) {
            Text("Your name", style = T.H2)
            Text("Shown on markets you propose. Leave empty to use your phone or email.", style = T.Body, modifier = Modifier.padding(vertical = 8.dp))
            Field("Display name", value, { value = it.take(80) }, "e.g. Riya")
            Spacer(Modifier.height(12.dp))
            PrimaryButton("Save", Modifier.fillMaxWidth()) { onSave(value.trim().ifEmpty { null }) }
        }
    }
}

@Composable
fun SavedScreen(app: AppState, nav: Navigator, type: SavedType) {
    val markets = type == SavedType.MARKET
    val list = app.saved.filter { if (markets) it.type == SavedType.MARKET else it.type != SavedType.MARKET }
    Column(Modifier.fillMaxSize().background(C.Bg)) {
        TopBar(if (markets) "Bookmarks" else "Watchlist", nav::pop)
        if (list.isEmpty()) EmptyState(if (markets) "bookmark" else "star", if (markets) "No bookmarks yet" else "Not watching anything yet",
            if (markets) "Tap the bookmark on any market to keep it here." else "Tap the star on an event or category to follow it.")
        else LazyColumn(contentPadding = PaddingValues(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            itemsIndexed(list, key = { _, s -> s.type.name + s.id }) { i, s ->
                Row(Modifier.reveal(i, step = 45).animateItem().fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color.White).border(1.dp, C.Line, RoundedCornerShape(18.dp))
                    .pressable {
                        nav.push(when (s.type) { SavedType.MARKET -> Route.Market(s.slug); SavedType.EVENT -> Route.Event(s.slug); SavedType.CATEGORY -> Route.Category(s.slug, s.title) })
                    }.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Ico(when (s.type) { SavedType.MARKET -> "bookmark"; SavedType.EVENT -> "calendar"; SavedType.CATEGORY -> "layout-grid" }, size = 20.dp, tint = C.Brand600)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(s.title, style = T.BodyStrong, maxLines = 2)
                        Text("${s.type.wire.replaceFirstChar { it.uppercase() }} · saved ${dayLabel(s.savedAt)}", style = T.Small)
                    }
                    Box(Modifier.pressable { app.toggleSaved(s.type, s.id, s.slug, s.title) }.padding(6.dp)) { Ico("x", size = 18.dp, tint = C.Muted) }
                }
            }
        }
    }
}

@Composable
private fun Field(label: String, value: String, onChange: (String) -> Unit, placeholder: String, lines: Int = 1, error: Boolean = false) {
    Column(Modifier.padding(vertical = 7.dp)) {
        Text(label, style = font(13.sp, FontWeight.SemiBold, C.InkSoft))
        Spacer(Modifier.height(6.dp))
        BasicTextField(value, onChange, textStyle = font(15.sp, color = C.Ink), cursorBrush = SolidColor(C.Brand600), minLines = lines, maxLines = lines + 3,
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color.White)
                .border(1.5.dp, if (error) C.Down else C.Line, RoundedCornerShape(14.dp)).padding(14.dp),
            decorationBox = { inner -> if (value.isEmpty()) Text(placeholder, style = font(15.sp, color = C.Muted)); inner() })
    }
}

@Composable
fun ProposeScreen(app: AppState, nav: Navigator) {
    val events = rememberLoad(app.repo) { app.repo.events() }
    var eventId by remember { mutableStateOf<String?>(null) }
    var question by remember { mutableStateOf("") }
    var binary by remember { mutableStateOf(true) }
    val outcomes = remember { mutableStateListOf("", "", "") }
    var days by remember { mutableIntStateOf(7) }
    var criteria by remember { mutableStateOf("") }
    var authority by remember { mutableStateOf("") }
    var url by remember { mutableStateOf("https://") }
    var busy by remember { mutableStateOf(false) }
    var shakes by remember { mutableIntStateOf(0) }
    var tried by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val validUrl = Regex("^https://[^\\s/]+(/\\S*)?$").matches(url.trim())
    val valid = eventId != null && question.trim().length >= 10 && criteria.trim().length >= 20 && authority.trim().length >= 2 && validUrl &&
        (binary || outcomes.count { it.isNotBlank() } >= 2)

    Column(Modifier.fillMaxSize().background(C.Bg).imePadding()) {
        TopBar("Propose a market", nav::pop)
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp)) {
            Text("Ask a clear question with an official source. A reviewer checks every market before it goes live.", style = T.Body)
            Spacer(Modifier.height(14.dp))
            Text("Event", style = font(13.sp, FontWeight.SemiBold, C.InkSoft))
            Spacer(Modifier.height(6.dp))
            androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                events.data.orEmpty().forEach { e -> Chip(e.title, eventId == e.id) { eventId = e.id } }
            }
            if (tried && eventId == null) Text("Choose an event.", style = font(13.sp, color = C.Down))
            Field("Question", question, { question = it.take(300) }, "Will ... happen by ...?", error = tried && question.trim().length < 10)
            Text("Answer type", style = font(13.sp, FontWeight.SemiBold, C.InkSoft), modifier = Modifier.padding(top = 7.dp))
            Spacer(Modifier.height(6.dp))
            Segmented(listOf("Yes / No", "Multiple choice"), if (binary) 0 else 1) { binary = it == 0 }
            if (!binary) outcomes.forEachIndexed { i, o -> Field("Outcome ${i + 1}", o, { outcomes[i] = it.take(80) }, "Option ${i + 1}") }
            if (!binary && outcomes.size < 20) SoftButton("Add outcome", icon = "plus") { outcomes.add("") }
            Text("Predictions close in", style = font(13.sp, FontWeight.SemiBold, C.InkSoft), modifier = Modifier.padding(top = 10.dp))
            Spacer(Modifier.height(6.dp))
            androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(1, 3, 7, 14, 30).forEach { d -> Chip(if (d == 1) "1 day" else "$d days", days == d) { days = d } }
            }
            Field("Resolution criteria", criteria, { criteria = it.take(4000) }, "Exactly what counts as each outcome, and which announcement decides it.", lines = 4, error = tried && criteria.trim().length < 20)
            Field("Source authority", authority, { authority = it.take(200) }, "e.g. Election Commission of India", error = tried && authority.trim().length < 2)
            Field("Source link (HTTPS)", url, { url = it.take(2000) }, "https://", error = tried && !validUrl)
            Spacer(Modifier.height(16.dp))
        }
        PrimaryButton("Submit for review", Modifier.padding(20.dp).navigationBarsPadding().fillMaxWidth().shake(shakes), loading = busy) {
            tried = true
            if (!valid) { shakes++; return@PrimaryButton }
            busy = true
            scope.launch {
                try {
                    val locks = Instant.now().plus(days.toLong(), ChronoUnit.DAYS)
                    app.repo.propose(MarketDraft(eventId!!, question.trim(), binary, outcomes.filter { it.isNotBlank() }.map { it.trim() },
                        locks, locks.plus(3, ChronoUnit.DAYS), ZoneId.systemDefault().id, criteria.trim(), authority.trim(), url.trim()))
                    app.notify("Submitted for review")
                    nav.pop(); nav.push(Route.MyMarkets)
                } catch (e: RaayoException) { app.fail(e); shakes++ } finally { busy = false }
            }
        }
    }
}

@Composable
fun MyMarketsScreen(app: AppState, nav: Navigator) {
    var v by remember { mutableIntStateOf(0) }
    val mine = rememberLoad(app.repo, v) { app.repo.myMarkets() }
    val scope = rememberCoroutineScope()
    Column(Modifier.fillMaxSize().background(C.Bg)) {
        TopBar("My markets", nav::pop)
        val list = mine.data
        when {
            list == null && mine.error != null -> ErrorState(mine.error, mine.retry)
            list == null -> SkeletonList()
            list.isEmpty() -> EmptyState("file-text", "No proposals yet", "Propose a question and a reviewer will check it.", "Propose a market") { nav.push(Route.Propose) }
            else -> LazyColumn(contentPadding = PaddingValues(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                itemsIndexed(list, key = { _, m -> m.id }) { i, m ->
                    SummaryCard(m, Modifier.reveal(i, step = 50)) {
                        if (m.status == "LIVE") SoftButton("Open market") { nav.push(Route.Market(m.slug)) }
                        if (m.status == "DRAFT") SoftButton("Resubmit") { scope.launch { runCatching { app.repo.review(m.id, "SUBMIT", "DRAFT", "Resubmitted after changes") }.onFailure(app::fail); v++ } }
                        if (m.status == "DRAFT" || m.status == "PENDING_REVIEW")
                            SoftButton("Withdraw", tint = C.Muted, bg = C.Chip) { scope.launch { runCatching { app.repo.review(m.id, "CANCEL", m.status, "Withdrawn by author") }.onFailure(app::fail); v++ } }
                    }
                }
            }
        }
    }
}

@Composable
private fun SummaryCard(m: MarketSummary, modifier: Modifier = Modifier, actions: @Composable () -> Unit) {
    RCard(modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.Top) {
            Text(m.question, style = T.BodyStrong, modifier = Modifier.weight(1f))
            Spacer(Modifier.width(8.dp))
            StatusPill(m.status)
        }
        Text(listOfNotNull(m.eventTitle, m.creatorName?.let { "by $it" }, m.locksAt?.let { "closes ${dayLabel(it)}" }).joinToString(" · "), style = T.Small, modifier = Modifier.padding(top = 4.dp))
        if (m.outcomes.isNotEmpty()) Text("Outcomes: " + m.outcomes.joinToString(" · ") { it.label }, style = T.Small, modifier = Modifier.padding(top = 4.dp))
        m.lastReason?.takeIf { m.status == "DRAFT" }?.let {
            Text("Reviewer note: $it", style = font(13.sp, color = C.Amber), modifier = Modifier.padding(top = 8.dp).clip(RoundedCornerShape(10.dp)).background(C.AmberSoft).padding(10.dp))
        }
        Spacer(Modifier.height(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { actions() }
    }
}

@Composable
fun ReviewScreen(app: AppState, nav: Navigator) {
    var v by remember { mutableIntStateOf(0) }
    val queue = rememberLoad(app.repo, v) { app.repo.reviewQueue() }
    val scope = rememberCoroutineScope()
    var resolving by remember { mutableStateOf<MarketSummary?>(null) }
    fun act(block: suspend () -> Unit, done: String) = scope.launch {
        try { block(); app.notify(done); v++; app.refreshAccount() } catch (e: Throwable) { app.fail(e) }
    }
    Column(Modifier.fillMaxSize().background(C.Bg)) {
        TopBar("Review", nav::pop)
        val q = queue.data
        when {
            q == null && queue.error != null -> ErrorState(queue.error, queue.retry)
            q == null -> SkeletonList()
            else -> LazyColumn(contentPadding = PaddingValues(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                item { Text("Approve clear questions, lock trading when events begin, and resolve with evidence. You can't review your own markets.", style = T.Body) }
                val pending = q.markets.filter { it.status == "PENDING_REVIEW" }
                // Locked markets are waiting on a decision, so they lead.
                val ready = q.markets.filter { it.status == "LOCKED" || it.status == "RESOLVING" }
                val active = q.markets.filter { it.status == "LIVE" }.sortedBy { it.locksAt }
                item { Text("AWAITING REVIEW (${pending.size})", style = T.Caption) }
                if (pending.isEmpty()) item { Text("Nothing to review.", style = T.Small) }
                itemsIndexed(pending, key = { _, m -> "p" + m.id }) { i, m ->
                    SummaryCard(m, Modifier.reveal(i, step = 50)) {
                        SoftButton("Approve", icon = "check", tint = Color.White, bg = C.Brand700) { act({ app.repo.review(m.id, "APPROVE", "PENDING_REVIEW", "Approved: clear criteria and source") }, "Market is live") }
                        SoftButton("Request changes") { act({ app.repo.review(m.id, "REJECT", "PENDING_REVIEW", "Please make the resolution criteria more specific.") }, "Sent back to the author") }
                    }
                }
                if (ready.isNotEmpty()) {
                    item { Text("READY TO RESOLVE (${ready.size})", style = T.Caption, modifier = Modifier.padding(top = 8.dp)) }
                    itemsIndexed(ready, key = { _, m -> "r" + m.id }) { i, m ->
                        SummaryCard(m, Modifier.reveal(i + pending.size, step = 50)) {
                            SoftButton("Resolve", icon = "shield-check", tint = Color.White, bg = C.Brand700) { resolving = m }
                        }
                    }
                }
                item { Text("LIVE, SOONEST CLOSING FIRST", style = T.Caption, modifier = Modifier.padding(top = 8.dp)) }
                itemsIndexed(active, key = { _, m -> "a" + m.id }) { i, m ->
                    SummaryCard(m, Modifier.reveal(i + pending.size, step = 50)) {
                        if (m.status == "LIVE" && !app.previewing) SoftButton("Lock now") { act({ app.repo.review(m.id, "LOCK", "LIVE", "Locked by reviewer") }, "Predictions closed") }
                        SoftButton("Resolve", icon = "shield-check") { resolving = m }
                    }
                }
            }
        }
    }
    resolving?.let { m ->
        ResolveSheet(m, onDismiss = { resolving = null }) { outcomeId, reason, evidence ->
            resolving = null
            act({ app.repo.resolve(m.id, outcomeId, reason, evidence) }, if (outcomeId == null) "Voided and refunded" else "Resolved and paid out")
        }
    }
}

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
private fun ResolveSheet(m: MarketSummary, onDismiss: () -> Unit, onConfirm: (String?, String, String) -> Unit) {
    var pick by remember { mutableStateOf<String?>(m.outcomes.firstOrNull()?.id) }
    var reason by remember { mutableStateOf("") }
    var evidence by remember { mutableStateOf(m.sources.firstOrNull()?.url ?: "https://") }
    androidx.compose.material3.ModalBottomSheet(onDismiss, containerColor = Color.White, shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)) {
        Column(Modifier.padding(horizontal = 22.dp).padding(bottom = 26.dp)) {
            Text("Resolve market", style = T.H2)
            Text(m.question, style = T.Body, modifier = Modifier.padding(vertical = 8.dp))
            androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                m.outcomes.forEach { o -> Chip(o.label, pick == o.id) { pick = o.id } }
                Chip("Void (refund all)", pick == null, icon = "circle-slash") { pick = null }
            }
            Field("Reason", reason, { reason = it.take(2000) }, "What the official source says")
            Field("Evidence link", evidence, { evidence = it.take(2000) }, "https://")
            Text("Resolution is final and pays out immediately.", style = font(13.sp, color = C.Amber), modifier = Modifier.padding(vertical = 8.dp))
            PrimaryButton("Confirm resolution", Modifier.fillMaxWidth(), enabled = reason.isNotBlank() && evidence.startsWith("https://")) { onConfirm(pick, reason.trim(), evidence.trim()) }
        }
    }
}

@Composable
fun LearnScreen(nav: Navigator) {
    Column(Modifier.fillMaxSize().background(C.Bg)) {
        TopBar("How Raayo works", nav::pop)
        Column(Modifier.verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            listOf(
                Triple("eye", "Markets are questions", "Each market asks about something that will be settled by an official source: an election result, a match, a policy decision."),
                Triple("chart-line", "Prices are probabilities", "Prices come from a market maker (LMSR). When people predict an outcome, its price rises. A price of 62% means the crowd puts it at about 62%."),
                Triple("coins", "Points, not money", "You start with 1,000 virtual points. Spend points to buy shares in an outcome. Points have no cash value: no deposits, no withdrawals."),
                Triple("trophy", "Getting paid", "If your outcome wins, each whole share pays 1 point. If a market is voided, you get back exactly what you spent."),
                Triple("shield-check", "Who decides", "Reviewers resolve each market against its named source and record the evidence. Nobody can approve or resolve their own market."),
                Triple("lock", "Safe retries", "Every prediction carries a unique key, so a dropped connection can never charge you twice. If the price moves more than 2% before you confirm, nothing is charged."),
            ).forEachIndexed { i, (icon, title, body) ->
                RCard(Modifier.reveal(i, step = 70).fillMaxWidth()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(40.dp).clip(RoundedCornerShape(13.dp)).background(C.Brand50), contentAlignment = Alignment.Center) { Ico(icon, size = 20.dp, tint = C.Brand600) }
                        Spacer(Modifier.width(12.dp))
                        Text(title, style = T.H3)
                    }
                    Spacer(Modifier.height(8.dp))
                    Text(body, style = T.Body)
                }
            }
        }
    }
}
