package email.slim.notifications

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private const val SECOND = 1000L
private const val MINUTE = 60 * SECOND

class LinkTest {
    private var now = 1_000_000L
    private val opened = mutableListOf<Fake>()
    private val shown = mutableListOf<Message.Queued>()
    private var stopped: State? = null
    private var breakShow = false

    private class Fake(val server: Server, val heard: Heard) : Stream {
        val sent = mutableListOf<String>()
        var closed = false
        override fun send(text: String) { sent += text }
        override fun close() { closed = true }
    }

    private val outlet = object : Outlet {
        override fun handle(server: Server, message: Message.Queued) {
            check(!breakShow)
            shown += message
        }
        override fun heard(server: Server) = Unit
        override fun stopped(server: Server, state: State) { stopped = state }
    }
    private val server = Server("s", "Home", "https://mail.example", null, "n_1", cursor = 100, ping = 4 * MINUTE)
    private fun link(server: Server = this.server) = Link(server, { s, heard -> Fake(s, heard).also { opened += it } }, outlet, { now }, { 0.5 })
    private fun Link.pass(ms: Long) { now += ms; tick() }
    /** To the moment it asked for. */
    private fun Link.next(): Long { val wait = wake!! - now; pass(wait); return wait }
    private val stream get() = opened.last()
    private fun show(cursor: Long, key: String = "m$cursor") = """{"type":"show","cursor":$cursor,"key":"$key","account":1,"thread":7,"message":8,"title":"Bob","body":"Lunch?","at":5}"""
    private fun connected(server: Server = this.server) = link(server).also { it.network(online = true, fresh = true); stream.heard.opened() }

    @Test fun `connects when there is a network, and not before`() {
        val link = link()
        assertEquals(State.Offline, link.state)
        link.tick()
        assertTrue(opened.isEmpty())
        link.network(online = true, fresh = true)
        assertEquals(State.Connecting, link.state)
        assertTrue(link.urgent)
        stream.heard.opened()
        assertEquals(State.Connected, link.state)
        assertFalse(link.urgent)
    }

    @Test fun `acknowledges after showing, and goes on from there`() {
        val link = connected()
        stream.heard.text(show(101))
        assertEquals(listOf("""{"type":"ack","cursor":101}"""), stream.sent)
        stream.heard.ended(End.Lost())
        link.next()
        assertEquals(101L, stream.server.cursor)
    }

    @Test fun `what could not be shown is not acknowledged`() {
        connected()
        breakShow = true
        runCatching { stream.heard.text(show(101)) }
        assertTrue(stream.sent.isEmpty())
        breakShow = false
        stream.heard.text(show(101))
        assertEquals(1, shown.size)
    }

    @Test fun `a repeat is acknowledged and not shown again`() {
        connected()
        stream.heard.text(show(101))
        stream.heard.text(show(101))
        assertEquals(1, shown.size)
        assertEquals(2, stream.sent.size)
    }

    @Test fun `messages of a newer server are passed over, broken ones ignored`() {
        connected()
        stream.heard.text("""{"type":"confetti","cursor":101}""")
        stream.heard.text("""{"type":"show","cursor":"x"}""")
        stream.heard.text("not json")
        assertEquals(listOf(Wire.ack(101)), stream.sent)
    }

    @Test fun `waits 5 seconds, then twice as long each time, up to 15 minutes`() {
        val link = connected()
        stream.heard.ended(End.Lost())
        val waits = List(10) { link.next().also { stream.heard.ended(End.Lost()) } }
        assertEquals(listOf(5L, 10, 20, 40, 80, 160, 320, 640, 900, 900).map { it * SECOND }, waits)
    }

    @Test fun `starts over after a connection that lasted, not after one that didn't`() {
        val link = connected()
        repeat(3) { stream.heard.ended(End.Lost()); link.next() }
        stream.heard.opened()
        now += 5 * SECOND
        stream.heard.ended(End.Lost())
        assertEquals(40 * SECOND, link.next())
        stream.heard.opened()
        now += 2 * MINUTE
        stream.heard.ended(End.Lost())
        assertEquals(5 * SECOND, link.next())
    }

    @Test fun `waits as long as the server asks, but never forever`() {
        val link = connected()
        stream.heard.ended(End.Lost(retryAfter = 3 * MINUTE))
        assertEquals(3 * MINUTE, link.next())
        stream.heard.ended(End.Lost(retryAfter = Long.MAX_VALUE))
        assertEquals(15 * MINUTE, link.next())
    }

    @Test fun `gives up on a connection that never opens`() {
        val link = link()
        link.network(online = true, fresh = true)
        assertEquals(Link.PATIENCE, link.next())
        assertTrue(stream.closed)
        assertEquals(State.Retrying, link.state)
    }

    @Test fun `pings after silence, and mail counts as life`() {
        val link = connected()
        now += 3 * MINUTE
        stream.heard.text(show(101))
        assertEquals(4 * MINUTE, link.next())
        assertEquals(Wire.PING, stream.sent.last())
        assertTrue(link.urgent)
        stream.heard.text("""{"type":"pong"}""")
        assertFalse(link.urgent)
        assertEquals(6 * MINUTE, link.next())
    }

    @Test fun `an unanswered ping opens a new stream at once, and pings sooner from then on`() {
        val link = connected()
        link.next()
        stream.heard.text(Wire.PING.replace("ping", "pong"))
        link.next()
        val dead = stream
        assertEquals(Link.ANSWER, link.next())
        assertTrue(dead.closed)
        assertEquals(State.Connecting, link.state)
        stream.heard.opened()
        assertEquals("back to what worked", 4 * MINUTE, link.next())
        // The old one still has something to say.
        dead.heard.ended(End.Subscribe)
        dead.heard.text(show(150))
        assertEquals(State.Connected, link.state)
        assertTrue(shown.isEmpty())
    }

    @Test fun `without a network it rests, with another one it starts anew`() {
        val link = connected()
        link.network(online = false, fresh = false)
        assertTrue(stream.closed)
        assertEquals(State.Offline, link.state)
        assertNull(link.wake)
        link.network(online = true, fresh = true)
        assertEquals(2, opened.size)
        stream.heard.opened()
        link.network(online = true, fresh = false)
        assertEquals("the same network changes nothing", 2, opened.size)
        link.network(online = true, fresh = true)
        assertEquals(3, opened.size)
    }

    @Test fun `stops for good when only the app can help`() {
        for ((end, state) in listOf(End.Subscribe to State.Subscribe, End.Other to State.Other, End.Replaced to State.Replaced)) {
            val link = connected()
            stream.heard.ended(end)
            assertEquals(state, link.state)
            assertEquals(state, stopped)
            assertNull(link.wake)
            val count = opened.size
            link.network(online = false, fresh = false)
            link.network(online = true, fresh = true)
            link.hurry()
            link.pass(24 * 60 * MINUTE)
            assertEquals("the token isn't sent again", count, opened.size)
        }
    }

    @Test fun `a server that was given up on stays so after a restart`() {
        val link = link(server.copy(stopped = State.Other))
        link.network(online = true, fresh = true)
        assertTrue(opened.isEmpty())
    }

    @Test fun `a wrong certificate is tried again slowly, and at once when someone looks`() {
        val link = link()
        link.network(online = true, fresh = true)
        stream.heard.ended(End.Certificate)
        assertEquals(State.Certificate, link.state)
        assertEquals(15 * MINUTE, link.next())
        stream.heard.ended(End.Local)
        assertEquals(State.Local, link.state)
        link.hurry()
        assertEquals(State.Connecting, link.state)
    }
}

class PaceTest {
    @Test fun `stretches to 28 minutes when the network takes it`() {
        val pace = Pace(4 * MINUTE)
        repeat(10) { pace.survived(pace.interval) }
        assertEquals(28 * MINUTE, pace.interval)
    }

    @Test fun `finds the longest silence a proxy takes, and stays there`() {
        val cut = 100 * SECOND
        val pace = Pace(90 * SECOND)
        var broke = 0
        repeat(50) { if (pace.interval < cut) pace.survived(pace.interval) else { broke++; pace.died(pace.interval) } }
        assertEquals(1, broke)
        assertEquals(90 * SECOND, pace.interval)
    }

    @Test fun `comes down when even the first silence was too long`() {
        val pace = Pace(4 * MINUTE)
        pace.died(4 * MINUTE)
        assertEquals(2 * MINUTE, pace.interval)
        pace.died(2 * MINUTE)
        assertEquals(1 * MINUTE, pace.interval)
    }

    @Test fun `a break right after a message says nothing about silence`() {
        val pace = Pace(4 * MINUTE)
        pace.died(3 * SECOND)
        assertEquals(4 * MINUTE, pace.interval)
    }

    @Test fun `nonsense from a server stays within bounds`() {
        assertEquals(Pace.SHORTEST, Pace(0).interval)
        assertEquals(Pace.LONGEST, Pace(Long.MAX_VALUE).interval)
    }

    @Test fun `phones don't come back all at once`() {
        assertEquals(4 * SECOND, Backoff { 0.0 }.next())
        assertEquals(6 * SECOND, Backoff { 1.0 }.next())
    }
}
