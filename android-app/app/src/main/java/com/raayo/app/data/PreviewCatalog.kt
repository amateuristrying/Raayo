package com.raayo.app.data

import java.time.Instant
import java.time.temporal.ChronoUnit
import kotlin.math.exp
import kotlin.math.ln
import kotlin.random.Random

/**
 * Sample content for preview builds (no backend configured). Every screen that
 * shows it is labelled "Preview". Dates are relative to install time so the
 * catalogue never looks stale. Nothing here is a real forecast.
 */
internal object PreviewCatalog {
    val categories = listOf(
        Category("c-politics", "politics", "Politics", "government", "violet"),
        Category("c-cricket", "cricket", "Cricket", "cricket", "emerald"),
        Category("c-finance", "finance", "Finance", "chart", "indigo"),
        Category("c-movies", "movies", "Movies", "film", "rose"),
        Category("c-tech", "technology", "Technology", "ai", "sky"),
        Category("c-startups", "startups", "Startups", "rocket", "amber"),
        Category("c-science", "science", "Science", "science", "orange"),
    )
    private fun cat(slug: String) = categories.first { it.slug == slug }

    class Seed(
        val slug: String, val question: String, val event: String, val probabilities: List<Double>,
        val labels: List<String> = listOf("Yes", "No"), val closesInDays: Long, val volume: Long, val trades: Int,
        val why: String? = null, val criteria: String, val authority: String, val url: String,
    )

    class EventSeed(val slug: String, val title: String, val category: String, val glyph: String, val accent: String, val inDays: Long)

    val events = listOf(
        EventSeed("india-vs-england-first-test", "India vs England, 1st Test", "cricket", "cricket", "emerald", 6),
        EventSeed("ipl-2027", "IPL 2027 season", "cricket", "trophy", "amber", 110),
        EventSeed("up-assembly-election-2027", "Uttar Pradesh Assembly Election 2027", "politics", "election", "violet", 80),
        EventSeed("rbi-policy-february", "RBI monetary policy, February", "finance", "bank", "indigo", 60),
        EventSeed("union-budget-2027", "Union Budget 2027", "finance", "money", "indigo", 58),
        EventSeed("box-office-q1", "Box office: early 2027 releases", "movies", "film", "rose", 30),
        EventSeed("indic-ai-models", "Indic AI models", "technology", "ai", "sky", 40),
        EventSeed("startup-listings-2027", "Startup listings 2027", "startups", "rocket", "amber", 100),
        EventSeed("gaganyaan-crewed", "Gaganyaan crewed mission", "science", "science", "orange", 200),
    )

    val markets = listOf(
        Seed("india-win-first-test", "Will India win the 1st Test against England?", "india-vs-england-first-test", listOf(0.62, 0.38),
            closesInDays = 6, volume = 18_420, trades = 612, why = "Spin-friendly pitch report and a full-strength home XI.",
            criteria = "Resolves Yes if India wins the match as recorded on the official scorecard. A draw, tie or abandonment resolves No.",
            authority = "BCCI", url = "https://www.bcci.tv"),
        Seed("first-test-150-plus", "Will any batter score 150+ in the 1st Test?", "india-vs-england-first-test", listOf(0.34, 0.66),
            closesInDays = 6, volume = 6_210, trades = 233,
            criteria = "Resolves Yes if any batter from either side scores 150 or more in a single innings of the match.",
            authority = "BCCI", url = "https://www.bcci.tv"),
        Seed("ipl-2027-winner", "Which team will win IPL 2027?", "ipl-2027", listOf(0.22, 0.20, 0.18, 0.16, 0.24),
            labels = listOf("Mumbai", "Chennai", "Bengaluru", "Kolkata", "Another team"), closesInDays = 110, volume = 41_900, trades = 1_480,
            criteria = "Resolves to the team that wins the IPL 2027 final as announced by the league.",
            authority = "IPL", url = "https://www.iplt20.com"),
        Seed("up-single-party-majority", "Will one party win a majority in the UP Assembly election?", "up-assembly-election-2027", listOf(0.58, 0.42),
            closesInDays = 78, volume = 33_150, trades = 1_102, why = "Recent opinion polls show a narrowing but clear lead.",
            criteria = "Resolves Yes if a single party wins at least 202 of 403 seats in the official results.",
            authority = "Election Commission of India", url = "https://results.eci.gov.in"),
        Seed("up-turnout-60", "Will overall turnout in UP exceed 60%?", "up-assembly-election-2027", listOf(0.47, 0.53),
            closesInDays = 78, volume = 9_870, trades = 401,
            criteria = "Resolves Yes if the final turnout published by the Election Commission is above 60.0%.",
            authority = "Election Commission of India", url = "https://www.eci.gov.in"),
        Seed("rbi-cut-february", "Will the RBI cut the repo rate in February?", "rbi-policy-february", listOf(0.41, 0.59),
            closesInDays = 59, volume = 22_480, trades = 864, why = "Inflation cooled for a third month; growth data was soft.",
            criteria = "Resolves Yes if the Monetary Policy Committee announces a reduction in the policy repo rate at its February meeting.",
            authority = "Reserve Bank of India", url = "https://www.rbi.org.in"),
        Seed("sensex-90k-march", "Will the Sensex close above 90,000 on 31 March?", "rbi-policy-february", listOf(0.36, 0.64),
            closesInDays = 116, volume = 15_300, trades = 590,
            criteria = "Resolves Yes if the BSE Sensex closing value on the last trading day of March is above 90,000.",
            authority = "BSE", url = "https://www.bseindia.com"),
        Seed("budget-deficit-target", "Will Budget 2027 target a fiscal deficit below 4.4%?", "union-budget-2027", listOf(0.55, 0.45),
            closesInDays = 57, volume = 12_050, trades = 455,
            criteria = "Resolves Yes if the fiscal deficit target for FY2027-28 in the budget speech is below 4.4% of GDP.",
            authority = "Ministry of Finance", url = "https://www.indiabudget.gov.in"),
        Seed("budget-tax-slabs", "Will Budget 2027 change income tax slabs?", "union-budget-2027", listOf(0.48, 0.52),
            closesInDays = 57, volume = 10_640, trades = 512,
            criteria = "Resolves Yes if the budget changes any income tax slab boundary or rate under the new regime.",
            authority = "Ministry of Finance", url = "https://www.indiabudget.gov.in"),
        Seed("q1-release-500cr", "Will an early-2027 Hindi release cross ₹500 cr worldwide?", "box-office-q1", listOf(0.39, 0.61),
            closesInDays = 120, volume = 8_920, trades = 377,
            criteria = "Resolves Yes if any Hindi film released between 1 January and 31 March 2027 reports worldwide gross above ₹500 crore by 30 June.",
            authority = "Producer announcements", url = "https://www.boxofficeindia.com"),
        Seed("indic-llm-benchmark", "Will an Indian-built model top a major Indic benchmark by June?", "indic-ai-models", listOf(0.44, 0.56),
            closesInDays = 180, volume = 7_430, trades = 298,
            criteria = "Resolves Yes if a model developed primarily in India ranks first on the IndicGLUE or a successor leaderboard before 30 June.",
            authority = "AI4Bharat", url = "https://ai4bharat.iitm.ac.in"),
        Seed("startup-listing-june", "Will a startup valued over \$5B list on NSE by June 2027?", "startup-listings-2027", listOf(0.67, 0.33),
            closesInDays = 150, volume = 11_280, trades = 431,
            criteria = "Resolves Yes if a company last privately valued above \$5 billion begins trading on the NSE before 30 June 2027.",
            authority = "NSE", url = "https://www.nseindia.com"),
        Seed("gaganyaan-2027", "Will Gaganyaan's first crewed flight launch in 2027?", "gaganyaan-crewed", listOf(0.31, 0.69),
            closesInDays = 300, volume = 19_760, trades = 744, why = "Uncrewed test flight schedule moved by a quarter.",
            criteria = "Resolves Yes if ISRO launches a crewed Gaganyaan mission before 31 December 2027.",
            authority = "ISRO", url = "https://www.isro.gov.in"),
    )

    /** Deterministic random walk ending at [end]. */
    fun history(slug: String, end: Double, points: Int = 48): List<Float> {
        val rnd = Random(slug.hashCode())
        val walk = MutableList(points) { 0.0 }
        var x = 0.0
        for (i in points - 1 downTo 0) { walk[i] = x; x += (rnd.nextDouble() - 0.5) * 0.35 }
        val logit = ln(end / (1 - end))
        return walk.mapIndexed { i, w -> (1 / (1 + exp(-(logit + w * (1 - i.toDouble() / points)))) ).toFloat() }
    }

    fun eventInfo(e: EventSeed, now: Instant) = EventInfo(
        id = "e-${e.slug}", slug = e.slug, title = e.title, status = "scheduled",
        scheduledDate = now.plus(e.inDays, ChronoUnit.DAYS).toString().take(10), startsAt = now.plus(e.inDays, ChronoUnit.DAYS),
        categories = listOf(cat(e.category)), glyph = e.glyph, accent = e.accent,
        marketCount = markets.count { it.event == e.slug },
    )

    fun category(eventSlug: String) = cat(events.first { it.slug == eventSlug }.category)
}
