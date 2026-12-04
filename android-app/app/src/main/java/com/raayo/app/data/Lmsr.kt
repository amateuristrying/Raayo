package com.raayo.app.data

import kotlin.math.ceil
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.max

/**
 * Pricing model LMSR_V1, the same maths as the server (raayo.lmsr_* in SQL and
 * services/api/src/trading/lmsr.ts). Live mode always uses server quotes; this
 * port prices preview mode and is unit-tested against the same invariants.
 * Quantities are in shares; budgets are whole points.
 */
object Lmsr {
    private class Shifted(val m: Double, val terms: DoubleArray, val sum: Double)

    private fun shifted(q: DoubleArray, b: Double): Shifted {
        val m = q.max() / b
        val terms = DoubleArray(q.size) { i -> val x = q[i] / b - m; if (x > -700) exp(x) else 0.0 }
        return Shifted(m, terms, terms.sum())
    }

    fun cost(q: DoubleArray, b: Double): Double = shifted(q, b).let { b * (it.m + ln(it.sum)) }

    fun prices(q: DoubleArray, b: Double): DoubleArray = shifted(q, b).let { s -> DoubleArray(q.size) { s.terms[it] / s.sum } }

    data class Buy(val shares: Long, val charged: Long)

    /** Largest micro-share quantity of outcome k whose rounded-up cost fits the budget. */
    fun buy(q: DoubleArray, b: Double, k: Int, budget: Long): Buy {
        val none = Buy(0, 0)
        if (budget < 1 || k !in q.indices || budget / b > 600) return none
        val s = shifted(q, b)
        val target = s.sum * exp(budget / b) - (s.sum - s.terms[k])
        var delta = floor((b * (s.m + ln(target)) - q[k]) * MICRO).toLong()
        val base = cost(q, b)
        var step = 1L
        repeat(64) {
            if (delta <= 0) return none
            val next = q.copyOf().also { it[k] = q[k] + delta.toDouble() / MICRO }
            val c = cost(next, b) - base
            if (ceil(c) <= budget) return Buy(delta, max(ceil(c).toLong(), 1))
            delta -= step
            step *= 2
        }
        return none
    }

    /** Inventory that opens a book at the given probabilities (they need not sum exactly to 1). */
    fun inventoryFor(probabilities: List<Double>, b: Double): DoubleArray {
        val floor = probabilities.minOrNull()!!.coerceAtLeast(1e-6)
        return DoubleArray(probabilities.size) { b * ln(probabilities[it].coerceAtLeast(1e-6) / floor) }
    }
}
