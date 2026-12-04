package com.raayo.app.data

import java.time.Instant

/*
 * One domain model for both live mode (the Raayo API) and preview mode
 * (bundled sample data). Points are whole integers; shares are micro-shares.
 */

const val MICRO = 1_000_000L

data class Category(val id: String, val slug: String, val name: String, val glyph: String? = null, val accent: String = "indigo")

data class EventInfo(
    val id: String,
    val slug: String,
    val title: String,
    val status: String,
    val scheduledDate: String?,
    val startsAt: Instant?,
    val categories: List<Category> = emptyList(),
    val glyph: String? = null,
    val accent: String = "indigo",
    val marketCount: Int = 0,
)

data class Outcome(val id: String, val label: String, val probability: Double?)

data class Rules(
    val version: Int,
    val criteria: String,
    val resolutionDeadline: Instant,
    val timezone: String,
    val ambiguity: String,
    val cancellation: String,
    val postponement: String,
    val voidRefund: String,
)

data class Source(val authority: String, val url: String, val primary: Boolean)

data class Resolution(val kind: String, val outcomeId: String?, val reason: String, val evidenceUrl: String, val resolvedAt: Instant)

data class Market(
    val id: String,
    val slug: String,
    val question: String,
    val eventId: String,
    val eventSlug: String,
    val eventTitle: String?,
    val marketType: String,
    val status: String,
    val opensAt: Instant?,
    val locksAt: Instant,
    val resolutionDeadline: Instant,
    /** All outcomes on detail reads; the leading ones on list reads. */
    val outcomes: List<Outcome>,
    val volume: Long,
    val tradeCount: Int,
    val liquidity: Int? = null,
    val bookVersion: Long? = null,
    val category: Category? = null,
    val glyph: String? = null,
    /** Probability of the first outcome over time, oldest first (preview only). */
    val history: List<Float> = emptyList(),
    val rules: Rules? = null,
    val sources: List<Source> = emptyList(),
    val resolution: Resolution? = null,
    val whyItMoved: String? = null,
) {
    val isBinary get() = marketType == "binary"
    val leading get() = outcomes.filter { it.probability != null }.maxByOrNull { it.probability!! }
    /** What a card headlines: "Yes" for binary markets, the leader otherwise. Matches [history]. */
    val headline get() = if (isBinary) outcomes.firstOrNull() else leading
    val trading get() = status == "LIVE" && locksAt.isAfter(Instant.now()) && bookVersion != null
}

data class Quote(
    val points: Long,
    val shares: Long,
    val probabilityBefore: Double,
    val probabilityAfter: Double,
    val potentialPayout: Long,
)

data class PredictionResult(
    val points: Long,
    val shares: Long,
    val probabilityAfter: Double,
    val balance: Long,
    val replayed: Boolean,
)

enum class Role { USER, MODERATOR, ADMIN }

data class Profile(val id: String, val displayName: String?, val role: Role, val contact: String?) {
    val isReviewer get() = role != Role.USER
}

data class Position(
    val marketId: String,
    val marketSlug: String,
    val question: String,
    val marketStatus: String,
    val locksAt: Instant,
    val outcomeId: String,
    val outcomeLabel: String,
    val shares: Long,
    val cost: Long,
    val probability: Double?,
    val estimatedValue: Double?,
    val resolutionKind: String?,
    val payout: Long?,
)

data class Portfolio(
    val balance: Long,
    val positions: List<Position>,
    val invested: Long,
    val estimatedValue: Double,
    val settledPayout: Long,
)

data class Activity(
    val id: String,
    val sequence: Long,
    val kind: String,
    val amount: Long,
    val createdAt: Instant,
    val marketSlug: String?,
    val question: String?,
    val outcomeLabel: String?,
)

data class ActivityPage(val items: List<Activity>, val nextBefore: Long?)

enum class SavedType(val wire: String) { MARKET("market"), EVENT("event"), CATEGORY("category") }

data class SavedItem(val type: SavedType, val id: String, val slug: String, val title: String, val status: String?, val savedAt: Instant)

data class MarketDraft(
    val eventId: String,
    val question: String,
    val binary: Boolean,
    val outcomes: List<String>,
    val locksAt: Instant,
    val resolutionDeadline: Instant,
    val timezone: String,
    val criteria: String,
    val sourceAuthority: String,
    val sourceUrl: String,
)

data class MarketSummary(
    val id: String,
    val slug: String,
    val question: String,
    val status: String,
    val eventTitle: String,
    val eventPublished: Boolean,
    val locksAt: Instant?,
    val creatorName: String?,
    val outcomes: List<Outcome>,
    val criteria: String?,
    val sources: List<Source>,
    val lastReason: String?,
)

data class CatalogRecord(val id: String, val slug: String, val title: String, val state: String, val version: Long)

data class ReviewQueue(val markets: List<MarketSummary>, val categories: List<CatalogRecord>, val events: List<CatalogRecord>)

/** A safe, user-facing failure. Messages come from the API's fixed set or are written here. */
class RaayoException(val status: Int, val code: String, message: String) : Exception(message)
