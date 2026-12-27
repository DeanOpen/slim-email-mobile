package email.slim.notifications

import kotlin.math.max
import kotlin.math.min

/**
 * How long the stream may stay silent before a ping. Every ping wakes the
 * phone, so it stretches the silence while the network takes it, and goes back
 * to what is known to work once a connection turns out to have been dropped.
 * Made new for each network: another one forgets silent connections sooner or later.
 */
class Pace(start: Long) {
    var interval = start.coerceIn(SHORTEST, LONGEST)
        private set
    private var good = 0L
    private var bad = Long.MAX_VALUE

    /** An answer came after this much silence. */
    fun survived(silence: Long) {
        good = max(good, silence)
        // Asked sooner than planned: says nothing about longer silences.
        if (silence < interval) return
        val next = min(interval * 3 / 2, LONGEST)
        interval = if (next < bad) next else max(interval, min(good, LONGEST))
    }

    /** None came: somewhere between here and the server it was forgotten. */
    fun died(silence: Long) {
        // Nothing to do with the silence: the server or the network went away.
        if (silence < SHORTEST) return
        bad = min(bad, silence)
        if (good >= bad) good = 0
        interval = (if (good > 0) good else bad / 2).coerceIn(SHORTEST, LONGEST)
    }

    companion object {
        const val SHORTEST = 45_000L
        /** The server closes after an hour, and a sleeping phone can be some minutes late. */
        const val LONGEST = 28 * 60_000L
    }
}

/** 5 seconds, doubling to 15 minutes. Spread, or all phones of a restarted server come back at once. */
class Backoff(private val random: () -> Double = Math::random) {
    private var tries = 0

    fun next(): Long {
        val plain = min(FIRST shl min(tries, 20), LAST)
        tries++
        return (plain * (0.8 + 0.4 * random())).toLong()
    }

    fun reset() {
        tries = 0
    }

    companion object {
        const val FIRST = 5_000L
        const val LAST = 15 * 60_000L
    }
}
