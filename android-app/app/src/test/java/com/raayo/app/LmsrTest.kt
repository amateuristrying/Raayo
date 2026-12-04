package com.raayo.app

import com.raayo.app.data.Lmsr
import com.raayo.app.data.MICRO
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.ceil
import kotlin.math.ln

/** Same invariants as services/api/test/lmsr.test.ts, so preview pricing matches the server. */
class LmsrTest {
    @Test fun startsUniformAndSumsToOne() {
        val p = Lmsr.prices(doubleArrayOf(0.0, 0.0), 1000.0)
        assertEquals(0.5, p[0], 1e-12)
        val q = Lmsr.prices(doubleArrayOf(120.0, 40.0, 7.5, 0.0), 300.0)
        assertEquals(1.0, q.sum(), 1e-12)
        assertTrue(q[0] > q[1])
    }

    @Test fun neverChargesMoreThanBudgetAndRoundsForCollateral() {
        var q = doubleArrayOf(0.0, 0.0, 0.0)
        for ((k, budget) in listOf(0 to 1L, 1 to 250L, 2 to 999L, 0 to 37L, 0 to 5000L, 1 to 3L)) {
            val r = Lmsr.buy(q, 1000.0, k, budget)
            assertTrue(r.charged <= budget)
            val next = q.copyOf().also { it[k] += r.shares.toDouble() / MICRO }
            assertTrue(r.charged >= Lmsr.cost(next, 1000.0) - Lmsr.cost(q, 1000.0))
            q = next
        }
    }

    @Test fun worstCaseLossIsBoundedBySubsidy() {
        val b = 500.0
        val q = DoubleArray(4)
        var paid = 0L
        repeat(200) { i ->
            val r = Lmsr.buy(q, b, i % 3, 40L + i % 7)
            q[i % 3] += r.shares.toDouble() / MICRO
            paid += r.charged
        }
        assertTrue(ceil(b * ln(4.0)) + paid >= q.max())
    }

    @Test fun matchesServerReferenceQuote() {
        // services/api reference: a 250-point buy on a fresh binary book (b = 1000).
        val r = Lmsr.buy(doubleArrayOf(0.0, 0.0), 1000.0, 0, 250)
        assertEquals(250L, r.charged)
        assertEquals(449_833_340L, r.shares) // exact value from src/trading/lmsr.ts
    }

    @Test fun inventoryReproducesTargetProbabilities() {
        val q = Lmsr.inventoryFor(listOf(0.22, 0.20, 0.18, 0.16, 0.24), 1000.0)
        val p = Lmsr.prices(q, 1000.0)
        val target = listOf(0.22, 0.20, 0.18, 0.16, 0.24)
        p.forEachIndexed { i, v -> assertEquals(target[i], v, 1e-9) }
    }
}
