package com.raayo.app.data

import com.raayo.app.BuildConfig
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.time.Instant

interface Repository {
    val preview: Boolean
    suspend fun markets(query: String? = null, category: String? = null, event: String? = null): List<Market>
    suspend fun market(slug: String): Market
    /** Probability of the headline outcome over time, oldest first. */
    suspend fun history(slug: String): List<Float>
    suspend fun updateName(name: String?): Profile
    suspend fun events(category: String? = null, query: String? = null): List<EventInfo>
    suspend fun event(slug: String): EventInfo
    suspend fun categories(): List<Category>
    suspend fun quote(slug: String, outcomeId: String, points: Long): Quote
    suspend fun predict(marketId: String, outcomeId: String, points: Long, minShares: Long, key: String): PredictionResult
    suspend fun profile(): Profile
    suspend fun wallet(): Long
    suspend fun portfolio(): Portfolio
    suspend fun activity(before: Long? = null): ActivityPage
    suspend fun saved(): List<SavedItem>
    suspend fun setSaved(type: SavedType, id: String, on: Boolean)
    suspend fun propose(draft: MarketDraft): String
    suspend fun myMarkets(): List<MarketSummary>
    suspend fun review(marketId: String, action: String, expectedStatus: String, reason: String, liquidity: Int? = null): String
    suspend fun reviewQueue(): ReviewQueue
    suspend fun resolve(marketId: String, outcomeId: String?, reason: String, evidenceUrl: String)
}

/** The Raayo API. Every account call carries a verified Supabase access token. */
class ApiRepository(private val auth: Auth) : Repository {
    override val preview = false
    private val base = BuildConfig.API_URL.trimEnd('/') + "/api/v1/"

    private suspend fun call(path: String, method: String = "GET", body: JSONObject? = null, signed: Boolean = false, idempotency: String? = null): JSONObject {
        suspend fun send(token: String?): Http.Response {
            val headers = buildMap {
                if (token != null) put("Authorization", "Bearer $token")
                if (idempotency != null) put("Idempotency-Key", idempotency)
            }
            return Http.request(base + path, method, body, headers)
        }
        var token = if (signed) auth.accessToken() ?: throw RaayoException(401, "AUTH_REQUIRED", "Sign in to continue.") else null
        var r = send(token)
        if (r.status == 401 && signed) {
            token = auth.accessToken(force = true) ?: throw RaayoException(401, "AUTH_REQUIRED", "Your session ended. Sign in again.")
            r = send(token)
        }
        if (r.status in 200..299) return r.body ?: JSONObject()
        val error = r.body?.optJSONObject("error")
        val code = error?.str("code") ?: "UNAVAILABLE"
        throw RaayoException(
            r.status, code,
            when {
                code == "ACCOUNT_INELIGIBLE" -> "Confirm your phone number or email to use your account."
                r.status == 503 && error == null -> "Raayo is unavailable right now. Try again shortly."
                else -> error?.str("message") ?: "Something went wrong. Please try again."
            },
        )
    }

    private fun q(vararg pairs: Pair<String, String?>) = pairs.filter { it.second != null }
        .joinToString("&") { "${it.first}=${URLEncoder.encode(it.second, "UTF-8")}" }

    override suspend fun markets(query: String?, category: String?, event: String?) =
        call("markets?" + q("limit" to "50", "q" to query, "category" to category, "event" to event)).getJSONArray("items").map { marketFrom(it) }

    override suspend fun market(slug: String): Market {
        val m = marketFrom(call("markets/$slug"))
        return m.copy(history = runCatching { history(slug, m) }.getOrDefault(emptyList()))
    }

    override suspend fun history(slug: String): List<Float> = history(slug, null)

    private suspend fun history(slug: String, known: Market?): List<Float> {
        val o = call("markets/$slug/history?points=120")
        val ids = o.getJSONArray("outcomes").map { it.getString("id") }
        val points = o.getJSONArray("points").map { p -> p.getJSONArray("probabilities").let { a -> List(a.length()) { a.getDouble(it) } } }
        if (points.isEmpty()) return emptyList()
        // Binary: chart "Yes". Multi: chart whichever outcome leads now.
        val idx = if (ids.size == 2) 0 else known?.headline?.id?.let(ids::indexOf)?.takeIf { it >= 0 }
            ?: points.last().indices.maxBy { points.last()[it] }
        return points.map { it[idx].toFloat() }
    }

    override suspend fun updateName(name: String?): Profile {
        val o = call("me", "PATCH", JSONObject().put("displayName", name ?: JSONObject.NULL), signed = true)
        return Profile(o.getString("id"), o.str("displayName"), runCatching { Role.valueOf(o.getString("role")) }.getOrDefault(Role.USER), auth.session?.contact)
    }

    override suspend fun events(category: String?, query: String?) =
        call("events?" + q("limit" to "50", "category" to category, "q" to query)).getJSONArray("items").map { eventFrom(it) }

    override suspend fun event(slug: String) = eventFrom(call("events/$slug"))

    override suspend fun categories() =
        call("categories?limit=50").getJSONArray("items").map { categoryStyle(it.getString("slug"), it.getString("name")).copy(id = it.getString("id")) }

    override suspend fun quote(slug: String, outcomeId: String, points: Long): Quote {
        val o = call("markets/$slug/quote", "POST", JSONObject().put("outcomeId", outcomeId).put("points", points))
        return Quote(o.getLong("points"), o.getLong("shares"), o.getDouble("probabilityBefore"), o.getDouble("probabilityAfter"), o.getLong("potentialPayout"))
    }

    override suspend fun predict(marketId: String, outcomeId: String, points: Long, minShares: Long, key: String): PredictionResult {
        val o = call("predictions", "POST", JSONObject().put("marketId", marketId).put("outcomeId", outcomeId).put("points", points).put("minShares", minShares), signed = true, idempotency = key)
        return PredictionResult(o.getLong("points"), o.getLong("shares"), o.getDouble("probabilityAfter"), o.getLong("balance"), o.optBoolean("replayed"))
    }

    override suspend fun profile(): Profile {
        val o = call("me", signed = true)
        return Profile(o.getString("id"), o.str("displayName"), runCatching { Role.valueOf(o.getString("role")) }.getOrDefault(Role.USER), auth.session?.contact)
    }

    override suspend fun wallet() = call("me/wallet", signed = true).getLong("balance")

    override suspend fun portfolio(): Portfolio {
        val o = call("me/portfolio", signed = true)
        val s = o.getJSONObject("summary")
        return Portfolio(
            o.getLong("balance"),
            o.getJSONArray("positions").map { p ->
                val r = p.optJSONObject("resolution")
                Position(
                    p.getString("marketId"), p.getString("marketSlug"), p.getString("question"), p.getString("marketStatus"),
                    Instant.parse(p.getString("locksAt")), p.getString("outcomeId"), p.getString("outcomeLabel"),
                    p.getLong("shares"), p.getLong("cost"),
                    if (p.isNull("probability")) null else p.getDouble("probability"),
                    if (p.isNull("estimatedValue")) null else p.getDouble("estimatedValue"),
                    r?.getString("kind"), r?.getLong("payout"),
                )
            },
            s.getLong("invested"), s.getDouble("estimatedValue"), s.getLong("settledPayout"),
        )
    }

    override suspend fun activity(before: Long?): ActivityPage {
        val o = call("me/activity?" + q("limit" to "30", "before" to before?.toString()), signed = true)
        return ActivityPage(
            o.getJSONArray("items").map { a ->
                val m = a.optJSONObject("market")
                Activity(a.getString("id"), a.getLong("sequence"), a.getString("kind"), a.getLong("amount"), Instant.parse(a.getString("createdAt")),
                    m?.getString("slug"), m?.getString("question"), a.str("outcomeLabel"))
            },
            if (o.isNull("nextBefore")) null else o.getLong("nextBefore"),
        )
    }

    override suspend fun saved() = call("me/saved", signed = true).getJSONArray("items").map {
        SavedItem(SavedType.entries.first { t -> t.wire == it.getString("type") }, it.getString("id"), it.getString("slug"),
            it.getString("title"), it.str("status"), Instant.parse(it.getString("savedAt")))
    }

    override suspend fun setSaved(type: SavedType, id: String, on: Boolean) {
        call("me/saved/${type.wire}/$id", if (on) "PUT" else "DELETE", signed = true)
    }

    override suspend fun propose(draft: MarketDraft): String {
        val body = JSONObject()
            .put("eventId", draft.eventId).put("question", draft.question)
            .put("marketType", if (draft.binary) "binary" else "multi_outcome")
            .put("locksAt", draft.locksAt.toString()).put("resolutionDeadline", draft.resolutionDeadline.toString())
            .put("timezone", draft.timezone).put("criteria", draft.criteria)
            .put("source", JSONObject().put("authority", draft.sourceAuthority).put("url", draft.sourceUrl))
            .put("submit", true)
        if (!draft.binary) body.put("outcomes", JSONArray(draft.outcomes))
        return call("market-drafts", "POST", body, signed = true).getString("id")
    }

    override suspend fun myMarkets() = call("me/markets", signed = true).getJSONArray("items").map { summaryFrom(it) }

    override suspend fun review(marketId: String, action: String, expectedStatus: String, reason: String, liquidity: Int?): String {
        val body = JSONObject().put("action", action).put("expectedStatus", expectedStatus).put("reason", reason)
        if (liquidity != null) body.put("liquidity", liquidity)
        return call("markets/$marketId/review", "POST", body, signed = true).getString("status")
    }

    override suspend fun reviewQueue(): ReviewQueue {
        val o = call("review/queue", signed = true)
        fun records(a: JSONArray, title: String) = a.map { CatalogRecord(it.getString("id"), it.getString("slug"), it.getString(title), it.getString("state"), it.getLong("version")) }
        return ReviewQueue(o.getJSONArray("markets").map { summaryFrom(it) }, records(o.getJSONArray("categories"), "name"), records(o.getJSONArray("events"), "title"))
    }

    override suspend fun resolve(marketId: String, outcomeId: String?, reason: String, evidenceUrl: String) {
        call("review/markets/$marketId/resolve", "POST",
            JSONObject().put("outcomeId", outcomeId ?: JSONObject.NULL).put("reason", reason).put("evidenceUrl", evidenceUrl), signed = true)
    }

    // ── Mapping ──
    // Database JSON uses offsets ("…+00:00"); API DTOs use "Z". Accept both.
    private fun instant(o: JSONObject, key: String) = o.str(key)?.let {
        runCatching { Instant.parse(it) }.recoverCatching { _ -> java.time.OffsetDateTime.parse(it).toInstant() }.getOrNull()
    }

    private fun marketFrom(o: JSONObject): Market {
        val book = o.optJSONObject("book")
        val pricing = o.optJSONObject("pricing")
        val outcomes = o.optJSONArray("outcomes")?.map { Outcome(it.getString("id"), it.getString("label"), if (it.isNull("probability")) null else it.getDouble("probability")) }
            ?: pricing?.getJSONArray("top")?.map { Outcome(it.getString("outcomeId"), it.getString("label"), it.getDouble("probability")) }
            ?: emptyList()
        val rules = o.optJSONObject("rules")?.let {
            Rules(it.getInt("version"), it.getString("criteria"), Instant.parse(it.getString("resolutionDeadline")), it.getString("timezone"),
                it.getString("ambiguityPolicy"), it.getString("cancellationPolicy"), it.getString("postponementPolicy"), it.getString("voidRefundPolicy"))
        }
        val resolution = o.optJSONObject("resolution")?.let {
            Resolution(it.getString("kind"), it.str("outcomeId"), it.getString("reason"), it.getString("evidenceUrl"), Instant.parse(it.getString("resolvedAt")))
        }
        return Market(
            id = o.getString("id"), slug = o.getString("slug"), question = o.getString("question"),
            eventId = o.getString("eventId"), eventSlug = o.getString("eventSlug"), eventTitle = o.str("eventTitle"),
            marketType = o.getString("marketType"), status = o.getString("status"),
            opensAt = instant(o, "opensAt"), locksAt = instant(o, "locksAt")!!, resolutionDeadline = instant(o, "resolutionDeadline")!!,
            outcomes = outcomes,
            volume = book?.getLong("volume") ?: pricing?.getLong("volume") ?: 0,
            tradeCount = book?.getInt("tradeCount") ?: pricing?.getInt("tradeCount") ?: 0,
            liquidity = book?.getInt("liquidity"), bookVersion = book?.getLong("version") ?: pricing?.let { 0L },
            rules = rules,
            sources = o.optJSONArray("sources")?.map { Source(it.getString("authority"), it.getString("url"), it.optBoolean("primary")) } ?: emptyList(),
            resolution = resolution,
            category = o.optJSONObject("category")?.let { c -> categoryStyle(c.getString("slug"), c.getString("name")) },
        ).let { it.copy(glyph = it.category?.glyph) }
    }

    private fun eventFrom(o: JSONObject) = EventInfo(
        o.getString("id"), o.getString("slug"), o.getString("title"), o.getString("status"), o.str("scheduledDate"), instant(o, "startsAt"),
        o.optJSONArray("categories")?.map { categoryStyle(it.getString("slug"), it.getString("name")).copy(id = it.getString("id")) } ?: emptyList(),
    ).let { e -> e.categories.firstOrNull()?.let { c -> e.copy(glyph = c.glyph, accent = c.accent) } ?: e }

    private fun summaryFrom(o: JSONObject) = MarketSummary(
        o.getString("id"), o.getString("slug"), o.getString("question"), o.getString("status"), o.getString("eventTitle"),
        o.optBoolean("eventPublished"), instant(o, "locksAt"), o.str("creatorName"),
        o.getJSONArray("outcomes").map { Outcome(it.getString("id"), it.getString("label"), null) },
        o.str("criteria"), o.getJSONArray("sources").map { Source(it.getString("authority"), it.getString("url"), true) }, o.str("lastReason"),
    )
}

internal fun <T> JSONArray.map(f: (JSONObject) -> T): List<T> = List(length()) { f(getJSONObject(it)) }

/** Topic artwork for a category slug: same icon and accent the preview catalogue uses. */
internal fun categoryStyle(slug: String, name: String): Category {
    val (glyph, accent) = when {
        "polit" in slug || "elect" in slug -> "government" to "violet"
        "cricket" in slug || "sport" in slug || "ipl" in slug -> "cricket" to "emerald"
        "financ" in slug || "econom" in slug || "market" in slug -> "chart" to "indigo"
        "movie" in slug || "film" in slug || "bollywood" in slug -> "film" to "rose"
        "tech" in slug || "ai" == slug -> "ai" to "sky"
        "startup" in slug || "business" in slug -> "rocket" to "amber"
        "science" in slug || "space" in slug -> "science" to "orange"
        else -> "sparkles" to "slate"
    }
    return Category(slug, slug, name, glyph, accent)
}
