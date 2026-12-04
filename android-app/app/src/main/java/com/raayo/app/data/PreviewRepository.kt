package com.raayo.app.data

import android.content.Context
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.temporal.ChronoUnit

/**
 * Preview mode: the full app experience on bundled sample data with a local
 * points ledger that follows the server's rules (1,000-point grant, LMSR_V1
 * pricing, slippage guard, idempotent retries, payouts of one point per whole
 * share, refunds on void). Nothing leaves the device.
 */
class PreviewRepository(context: Context) : Repository {
    override val preview = true
    private val prefs = context.getSharedPreferences("raayo_preview", Context.MODE_PRIVATE)
    private val lock = Mutex()
    private val b = 1000.0

    private data class Pos(var shares: Long, var cost: Long)
    private data class Proposal(val id: String, val question: String, val event: String, val binary: Boolean, val outcomes: List<String>,
        val locksAt: Instant, val criteria: String, val authority: String, val url: String, val creator: String, var status: String, var reason: String?)

    private var installed: Instant = Instant.now()
    private var balance = 1000L
    private val inventory = HashMap<String, DoubleArray>()
    private val versions = HashMap<String, Long>()
    private val volume = HashMap<String, Long>()
    private val trades = HashMap<String, Int>()
    private val extraHistory = HashMap<String, MutableList<Float>>()
    private val positions = LinkedHashMap<String, Pos>()       // "slug|index"
    private val activity = mutableListOf<Activity>()
    private val replies = HashMap<String, PredictionResult>()  // idempotency key → result
    private val savedItems = mutableListOf<SavedItem>()
    private val proposals = mutableListOf<Proposal>()
    private val resolutions = HashMap<String, Pair<String, Int?>>() // slug → kind, winning index


    // ── Catalogue ──
    /** The outcome charted for a market: Yes for binary, the opening favourite otherwise. */
    private fun headIndex(s: PreviewCatalog.Seed) = if (s.labels.size == 2) 0 else s.probabilities.indices.maxBy { s.probabilities[it] }

    /** Approved preview proposals become real, tradeable markets alongside the catalogue. */
    private val approved = mutableListOf<PreviewCatalog.Seed>()
    private fun allSeeds() = PreviewCatalog.markets + approved
    private fun seed(slug: String) = allSeeds().firstOrNull { it.slug == slug } ?: throw RaayoException(404, "NOT_FOUND", "This market isn't available.")
    private fun isCatalogue(slug: String) = PreviewCatalog.markets.any { it.slug == slug }
    private var displayName: String? = null

    private fun seedFor(p: Proposal) = PreviewCatalog.Seed(
        slug = p.id, question = p.question, event = p.event, probabilities = List(p.outcomes.size) { 1.0 / p.outcomes.size },
        labels = p.outcomes, closesInDays = maxOf(1, java.time.Duration.between(installed, p.locksAt).toDays()),
        volume = 0, trades = 0, criteria = p.criteria, authority = p.authority, url = p.url,
    )
    private fun book(slug: String) = inventory.getOrPut(slug) { Lmsr.inventoryFor(seed(slug).probabilities, b) }

    private fun toMarket(s: PreviewCatalog.Seed, detail: Boolean): Market {
        val event = PreviewCatalog.events.first { it.slug == s.event }
        val resolved = resolutions[s.slug]
        val p = Lmsr.prices(book(s.slug), b)
        val locks = installed.plus(s.closesInDays, ChronoUnit.DAYS)
        val outcomes = s.labels.mapIndexed { i, l -> Outcome("${s.slug}:$i", l, if (resolved != null) null else p[i]) }
        val status = when {
            resolved != null -> "RESOLVED"
            locks.isBefore(Instant.now()) -> "LOCKED"
            else -> "LIVE"
        }
        return Market(
            id = s.slug, slug = s.slug, question = s.question, eventId = "e-${event.slug}", eventSlug = event.slug, eventTitle = event.title,
            marketType = if (s.labels.size == 2 && s.labels[0] == "Yes") "binary" else "multi_outcome", status = status,
            opensAt = installed.minus(20, ChronoUnit.DAYS), locksAt = locks, resolutionDeadline = locks.plus(3, ChronoUnit.DAYS),
            outcomes = if (detail || s.labels.size == 2) outcomes else outcomes.sortedByDescending { it.probability ?: 0.0 }.take(3),
            volume = s.volume + (volume[s.slug] ?: 0), tradeCount = s.trades + (trades[s.slug] ?: 0),
            liquidity = b.toInt(), bookVersion = versions[s.slug] ?: 0,
            category = PreviewCatalog.category(s.event), glyph = event.glyph,
            history = (if (isCatalogue(s.slug)) PreviewCatalog.history(s.slug, s.probabilities[headIndex(s)]) else listOf(s.probabilities[headIndex(s)].toFloat())) +
                (extraHistory[s.slug] ?: emptyList()),
            rules = Rules(1, s.criteria, locks.plus(3, ChronoUnit.DAYS), "Asia/Kolkata",
                "If the source is unclear or contradictory, reviewers may extend resolution or void the market.",
                "If the event is cancelled, the market is voided and every prediction is refunded.",
                "If the event is postponed beyond the deadline, the market is voided and refunded.",
                "Voided markets refund the points each participant spent. Points have no cash value."),
            sources = listOf(Source(s.authority, s.url, true)),
            resolution = resolved?.let { (kind, idx) -> Resolution(kind, idx?.let { "${s.slug}:$it" }, "Resolved in preview", s.url, Instant.now()) },
            whyItMoved = s.why,
        )
    }

    override suspend fun markets(query: String?, category: String?, event: String?): List<Market> = lock.withLock {
        delay(220)
        allSeeds()
            .filter { query == null || it.question.contains(query, ignoreCase = true) }
            .filter { event == null || it.event == event }
            .filter { category == null || PreviewCatalog.category(it.event).slug == category }
            .map { toMarket(it, detail = false) }
    }

    override suspend fun market(slug: String) = lock.withLock { delay(160); toMarket(seed(slug), detail = true) }

    override suspend fun history(slug: String) = lock.withLock { toMarket(seed(slug), detail = true).history }

    override suspend fun updateName(name: String?): Profile = lock.withLock {
        displayName = name?.trim()?.takeIf { it.isNotEmpty() }
        save()
        Profile("preview-user", displayName, Role.MODERATOR, "Preview account")
    }

    override suspend fun events(category: String?, query: String?) = lock.withLock {
        delay(180)
        PreviewCatalog.events.map { PreviewCatalog.eventInfo(it, installed) }
            .filter { category == null || it.categories.any { c -> c.slug == category } }
            .filter { query == null || it.title.contains(query, ignoreCase = true) }
    }

    override suspend fun event(slug: String) = lock.withLock {
        PreviewCatalog.eventInfo(PreviewCatalog.events.firstOrNull { it.slug == slug } ?: throw RaayoException(404, "NOT_FOUND", "This event isn't available."), installed)
    }

    override suspend fun categories() = PreviewCatalog.categories

    // ── Pricing and predictions ──
    private fun index(slug: String, outcomeId: String): Int =
        outcomeId.removePrefix("$slug:").toIntOrNull()?.takeIf { it in seed(slug).labels.indices }
            ?: throw RaayoException(400, "INVALID_OUTCOME", "That outcome does not belong to this market")

    override suspend fun quote(slug: String, outcomeId: String, points: Long): Quote = lock.withLock {
        delay(90)
        val m = toMarket(seed(slug), true)
        if (!m.trading) throw RaayoException(409, "MARKET_NOT_TRADING", "This market is not open for predictions")
        val k = index(slug, outcomeId)
        val q = book(slug)
        val buy = Lmsr.buy(q, b, k, points)
        if (buy.shares <= 0) throw RaayoException(400, "AMOUNT_TOO_SMALL", "Amount is too small to buy any shares")
        val after = q.copyOf().also { it[k] += buy.shares.toDouble() / MICRO }
        Quote(buy.charged, buy.shares, Lmsr.prices(q, b)[k], Lmsr.prices(after, b)[k], buy.shares / MICRO)
    }

    override suspend fun predict(marketId: String, outcomeId: String, points: Long, minShares: Long, key: String): PredictionResult = lock.withLock {
        delay(420)
        replies[key]?.let { return it.copy(replayed = true) }
        val slug = marketId
        if (!toMarket(seed(slug), true).trading) throw RaayoException(409, "MARKET_NOT_TRADING", "This market is not open for predictions")
        val k = index(slug, outcomeId)
        val q = book(slug)
        val buy = Lmsr.buy(q, b, k, points)
        if (buy.shares <= 0) throw RaayoException(400, "AMOUNT_TOO_SMALL", "Amount is too small to buy any shares")
        if (buy.shares < minShares) throw RaayoException(409, "PRICE_MOVED", "The price moved. Review the new quote and try again")
        if (buy.charged > balance) throw RaayoException(409, "INSUFFICIENT_POINTS", "Not enough points for this prediction")
        q[k] += buy.shares.toDouble() / MICRO
        balance -= buy.charged
        versions[slug] = (versions[slug] ?: 0) + 1
        volume[slug] = (volume[slug] ?: 0) + buy.charged
        trades[slug] = (trades[slug] ?: 0) + 1
        val p = Lmsr.prices(q, b)
        extraHistory.getOrPut(slug) { mutableListOf() }.add(p[headIndex(seed(slug))].toFloat())
        positions.getOrPut("$slug|$k") { Pos(0, 0) }.apply { shares += buy.shares; cost += buy.charged }
        record("PREDICTION", -buy.charged, slug, seed(slug).labels[k])
        val result = PredictionResult(buy.charged, buy.shares, p[k], balance, replayed = false)
        replies[key] = result
        save()
        result
    }

    private fun record(kind: String, amount: Long, slug: String?, label: String?) {
        val s = slug?.let { seed(it) }
        activity.add(0, Activity("a${activity.size + 1}", (activity.size + 1).toLong(), kind, amount, Instant.now(), slug, s?.question, label))
    }

    // ── Account ──
    override suspend fun profile() = lock.withLock { Profile("preview-user", displayName, Role.MODERATOR, "Preview account") }
    override suspend fun wallet() = lock.withLock { balance }

    override suspend fun portfolio(): Portfolio = lock.withLock {
        delay(200)
        val list = positions.map { (key, pos) ->
            val (slug, idx) = key.split('|').let { it[0] to it[1].toInt() }
            val s = seed(slug)
            val m = toMarket(s, true)
            val r = resolutions[slug]
            val prob = if (r == null) Lmsr.prices(book(slug), b)[idx] else null
            Position(slug, slug, s.question, m.status, m.locksAt, "$slug:$idx", s.labels[idx], pos.shares, pos.cost, prob,
                prob?.let { pos.shares.toDouble() / MICRO * it },
                r?.first, r?.let { (kind, win) -> if (kind == "VOID") pos.cost else if (win == idx) pos.shares / MICRO else 0 })
        }.reversed()
        val open = list.filter { it.resolutionKind == null }
        Portfolio(balance, list, open.sumOf { it.cost }, open.sumOf { it.estimatedValue ?: 0.0 }, list.sumOf { it.payout ?: 0 })
    }

    override suspend fun activity(before: Long?) = lock.withLock {
        ActivityPage(activity.filter { before == null || it.sequence < before }.take(30), null)
    }

    override suspend fun saved() = lock.withLock { savedItems.toList() }

    override suspend fun setSaved(type: SavedType, id: String, on: Boolean) = lock.withLock {
        savedItems.removeAll { it.type == type && it.id == id }
        if (on) {
            val (slug, title, status) = when (type) {
                SavedType.MARKET -> seed(id).let { Triple(it.slug, it.question, toMarket(it, false).status) }
                SavedType.EVENT -> PreviewCatalog.events.first { "e-${it.slug}" == id }.let { Triple(it.slug, it.title, null) }
                SavedType.CATEGORY -> PreviewCatalog.categories.first { it.id == id }.let { Triple(it.slug, it.name, null) }
            }
            savedItems.add(0, SavedItem(type, id, slug, title, status, Instant.now()))
        }
        save()
    }

    // ── Proposals and review (preview reviewer tools) ──
    override suspend fun propose(draft: MarketDraft): String = lock.withLock {
        delay(500)
        val id = "p${System.currentTimeMillis()}"
        proposals.add(0, Proposal(id, draft.question, draft.eventId.removePrefix("e-"), draft.binary,
            if (draft.binary) listOf("Yes", "No") else draft.outcomes, draft.locksAt, draft.criteria, draft.sourceAuthority, draft.sourceUrl,
            "You", "PENDING_REVIEW", null))
        save()
        id
    }

    private fun summary(p: Proposal) = MarketSummary(p.id, p.id, p.question, p.status,
        PreviewCatalog.events.firstOrNull { it.slug == p.event }?.title ?: "Event", true, p.locksAt, p.creator,
        p.outcomes.mapIndexed { i, l -> Outcome("${p.id}:$i", l, null) }, p.criteria, listOf(Source(p.authority, p.url, true)), p.reason)

    override suspend fun myMarkets() = lock.withLock { proposals.filter { it.creator == "You" }.map { summary(it) } }

    override suspend fun review(marketId: String, action: String, expectedStatus: String, reason: String, liquidity: Int?): String = lock.withLock {
        delay(300)
        proposals.firstOrNull { it.id == marketId }?.let { p ->
            if (p.status != expectedStatus) throw RaayoException(409, "STALE_STATUS", "The market changed. Refresh and try again")
            if (action == "APPROVE" && p.creator == "You") throw RaayoException(403, "SELF_REVIEW", "Reviewers cannot approve or resolve their own markets")
            p.status = when (action) { "APPROVE" -> "LIVE"; "REJECT" -> "DRAFT"; "CANCEL" -> "CANCELLED"; "SUBMIT" -> "PENDING_REVIEW"; else -> p.status }
            p.reason = reason
            if (p.status == "LIVE" && approved.none { it.slug == p.id }) approved.add(seedFor(p))
            save()
            return p.status
        }
        throw RaayoException(409, "PREVIEW", "In preview, sample markets can be resolved but not locked.")
    }

    override suspend fun reviewQueue(): ReviewQueue = lock.withLock {
        delay(200)
        val live = (approved + PreviewCatalog.markets).filter { resolutions[it.slug] == null }.take(6).map { s ->
            val m = toMarket(s, true)
            MarketSummary(s.slug, s.slug, s.question, m.status, m.eventTitle ?: "", true, m.locksAt,
                proposals.firstOrNull { it.id == s.slug }?.creator ?: "Raayo team",
                m.outcomes.map { it.copy(probability = null) }, s.criteria, m.sources, null)
        }
        ReviewQueue(proposals.filter { it.status == "PENDING_REVIEW" }.map { summary(it) } + live, emptyList(), emptyList())
    }

    override suspend fun resolve(marketId: String, outcomeId: String?, reason: String, evidenceUrl: String) = lock.withLock {
        delay(400)
        val s = seed(marketId)
        if (resolutions.containsKey(s.slug)) throw RaayoException(409, "STALE_STATUS", "This market is already resolved")
        val win = outcomeId?.let { index(s.slug, it) }
        resolutions[s.slug] = (if (win == null) "VOID" else "OUTCOME") to win
        var paid = 0L
        positions.filterKeys { it.startsWith("${s.slug}|") }.forEach { (key, pos) ->
            val idx = key.substringAfter('|').toInt()
            paid += if (win == null) pos.cost else if (idx == win) pos.shares / MICRO else 0
        }
        if (paid > 0) { balance += paid; record(if (win == null) "REFUND" else "PAYOUT", paid, s.slug, null) }
        save()
    }

    fun reset() {
        prefs.edit().clear().apply()
        load()
    }

    // Runs after every property above is initialised (declaration order matters).
    init { load() }

    // ── Persistence ──
    private fun save() {
        val o = JSONObject()
        o.put("installed", installed.toString()).put("balance", balance).put("name", displayName ?: "")
        o.put("inventory", JSONObject().apply { inventory.forEach { (k, v) -> put(k, JSONArray(v.toList())) } })
        o.put("versions", JSONObject(versions as Map<*, *>)).put("volume", JSONObject(volume as Map<*, *>)).put("trades", JSONObject(trades as Map<*, *>))
        o.put("history", JSONObject().apply { extraHistory.forEach { (k, v) -> put(k, JSONArray(v.map { it.toDouble() })) } })
        o.put("positions", JSONObject().apply { positions.forEach { (k, v) -> put(k, JSONArray(listOf(v.shares, v.cost))) } })
        o.put("activity", JSONArray(activity.map { JSONObject().put("id", it.id).put("seq", it.sequence).put("kind", it.kind).put("amount", it.amount)
            .put("at", it.createdAt.toString()).put("slug", it.marketSlug ?: "").put("label", it.outcomeLabel ?: "") }))
        o.put("saved", JSONArray(savedItems.map { JSONObject().put("type", it.type.name).put("id", it.id).put("slug", it.slug).put("title", it.title).put("at", it.savedAt.toString()) }))
        o.put("proposals", JSONArray(proposals.map { JSONObject().put("id", it.id).put("q", it.question).put("event", it.event).put("binary", it.binary)
            .put("outcomes", JSONArray(it.outcomes)).put("locks", it.locksAt.toString()).put("criteria", it.criteria).put("authority", it.authority)
            .put("url", it.url).put("creator", it.creator).put("status", it.status).put("reason", it.reason ?: "") }))
        o.put("resolutions", JSONObject().apply { resolutions.forEach { (k, v) -> put(k, JSONArray(listOf(v.first, v.second ?: -1))) } })
        prefs.edit().putString("state", o.toString()).apply()
    }

    private fun load() {
        listOf(inventory, versions, volume, trades, extraHistory, positions, replies, resolutions).forEach { it.clear() }
        activity.clear(); savedItems.clear(); proposals.clear(); approved.clear(); displayName = null
        val raw = prefs.getString("state", null)
        if (raw == null) {
            installed = Instant.now(); balance = 1000
            record("SIGNUP_GRANT", 1000, null, null)
            seedProposals()
            save(); return
        }
        runCatching {
            val o = JSONObject(raw)
            installed = Instant.parse(o.getString("installed")); balance = o.getLong("balance")
            displayName = o.optString("name").ifEmpty { null }
            o.getJSONObject("inventory").let { inv -> inv.keys().forEach { k -> val a = inv.getJSONArray(k); inventory[k] = DoubleArray(a.length()) { a.getDouble(it) } } }
            o.getJSONObject("versions").let { v -> v.keys().forEach { versions[it] = v.getLong(it) } }
            o.getJSONObject("volume").let { v -> v.keys().forEach { volume[it] = v.getLong(it) } }
            o.getJSONObject("trades").let { v -> v.keys().forEach { trades[it] = v.getInt(it) } }
            o.getJSONObject("history").let { h -> h.keys().forEach { k -> val a = h.getJSONArray(k); extraHistory[k] = MutableList(a.length()) { a.getDouble(it).toFloat() } } }
            o.getJSONObject("positions").let { p -> p.keys().forEach { k -> val a = p.getJSONArray(k); positions[k] = Pos(a.getLong(0), a.getLong(1)) } }
            o.getJSONArray("activity").map { a -> Activity(a.getString("id"), a.getLong("seq"), a.getString("kind"), a.getLong("amount"), Instant.parse(a.getString("at")),
                a.getString("slug").ifEmpty { null }, a.getString("slug").ifEmpty { null }?.let { s -> allSeeds().firstOrNull { it.slug == s }?.question },
                a.getString("label").ifEmpty { null }) }.let { activity.addAll(it) }
            o.getJSONArray("saved").map { SavedItem(SavedType.valueOf(it.getString("type")), it.getString("id"), it.getString("slug"), it.getString("title"), null, Instant.parse(it.getString("at"))) }
                .let { savedItems.addAll(it) }
            o.getJSONArray("proposals").map { p -> Proposal(p.getString("id"), p.getString("q"), p.getString("event"), p.getBoolean("binary"),
                List(p.getJSONArray("outcomes").length()) { p.getJSONArray("outcomes").getString(it) }, Instant.parse(p.getString("locks")),
                p.getString("criteria"), p.getString("authority"), p.getString("url"), p.getString("creator"), p.getString("status"),
                p.getString("reason").ifEmpty { null }) }.let { proposals.addAll(it) }
            proposals.filter { it.status == "LIVE" }.forEach { approved.add(seedFor(it)) }
            o.getJSONObject("resolutions").let { r -> r.keys().forEach { k -> val a = r.getJSONArray(k); resolutions[k] = a.getString(0) to a.getInt(1).takeIf { it >= 0 } } }
        }.onFailure { prefs.edit().clear().apply(); load() }
    }

    private fun seedProposals() {
        val now = Instant.now()
        proposals += Proposal("p-seed-1", "Will India's Q3 GDP growth print above 7%?", "union-budget-2027", true, listOf("Yes", "No"),
            now.plus(70, ChronoUnit.DAYS), "Resolves Yes if the first advance estimate for Q3 real GDP growth published by MoSPI is above 7.0%.",
            "MoSPI", "https://mospi.gov.in", "Asha (preview)", "PENDING_REVIEW", null)
        proposals += Proposal("p-seed-2", "Who will top the run charts in the 1st Test?", "india-vs-england-first-test", false,
            listOf("An Indian batter", "An English batter"), now.plus(6, ChronoUnit.DAYS),
            "Resolves to the side of the batter with the most runs across both innings on the official scorecard.",
            "BCCI", "https://www.bcci.tv", "Kabir (preview)", "PENDING_REVIEW", null)
    }

}
