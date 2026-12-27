package email.slim.notifications

/** Why a stream ended or never began. */
sealed interface End {
    /** Try again, but not before what the server asked for. */
    data class Lost(
        val retryAfter: Long = 0,
        /** It broke off without a word, as when something on the way forgets a silent connection. */
        val cut: Boolean = false,
    ) : End
    /** The server doesn't know the token. Only the app can get a new one. */
    data object Subscribe : End
    /** Someone else answers at this address. The token must not go there again. */
    data object Other : End
    /** A newer stream of this subscription. */
    data object Replaced : End
    /** Not the certificate the phone was paired with, or not a valid one. */
    data object Certificate : End
    /** Android 17 keeps the app from the home network until the person allows it. */
    data object Local : End
}

interface Stream {
    fun send(text: String)
    fun close()
}

/** Opens streams. The answers may come on any thread; [Engine] brings them to its own. */
fun interface Opener {
    fun open(server: Server, heard: Heard): Stream
}

interface Heard {
    fun opened()
    fun text(text: String)
    fun ended(why: End)
}

/** Where messages go. [handle] has shown it and stored its cursor when it returns. */
interface Outlet {
    fun handle(server: Server, message: Message.Queued)
    fun heard(server: Server)
    /** The service can't go on without the app. */
    fun stopped(server: Server, state: State)
}

enum class State(val word: String) {
    Connecting("connecting"),
    Connected("connected"),
    Offline("offline"),
    Retrying("retrying"),
    Certificate("certificate"),
    Local("local"),
    // From here on only the app can start it again.
    Subscribe("subscribe"),
    Other("other"),
    Replaced("replaced");

    val final get() = ordinal >= Subscribe.ordinal

    companion object {
        fun of(word: String?) = entries.find { it.word == word }
    }
}

/**
 * The stream of one server. It has no clock, thread or alarm of its own: it is
 * told the time, and says in [wake] when it wants to hear it next.
 */
class Link(
    server: Server,
    private val opener: Opener,
    private val outlet: Outlet,
    private val now: () -> Long,
    random: () -> Double = Math::random,
) {
    /** With the cursor of the last message handled. */
    var server = server
        private set
    var state = server.stopped ?: State.Offline
        private set
    /** When [tick] has something to do. */
    var wake: Long? = null
        private set
    /** It waits for an answer, so the phone may not fall asleep until [wake]. */
    val urgent get() = state == State.Connecting || pinged != null
    /** Since when nothing came, while connected. */
    val quiet get() = if (state == State.Connected) now() - last else 0

    private var pace = Pace(server.ping)
    private val backoff = Backoff(random)
    private var stream: Stream? = null
    /** Answers of streams given up on don't count. */
    private var turn = 0
    private var openedAt = 0L
    private var last = 0L
    private var pinged: Long? = null
    private var online = false

    /** [fresh]: another network than before, so what was open on the old one is gone. */
    fun network(online: Boolean, fresh: Boolean) {
        this.online = online
        if (state.final) return
        if (!online) {
            drop()
            rest(State.Offline, null)
        } else if (fresh || state == State.Offline) {
            pace = Pace(server.ping)
            backoff.reset()
            open()
        }
    }

    /** The person did something about it, or is looking: don't wait for the next try. */
    fun hurry() {
        if (online && !state.final && state != State.Connected && state != State.Connecting) open()
    }

    fun tick() {
        val at = wake ?: return
        if (now() < at) return
        when (state) {
            State.Connecting -> lost(End.Lost())
            State.Connected -> {
                val silence = pinged
                if (silence != null) {
                    pace.died(silence)
                    drop()
                    // It was the network, not the server: it is likely to be there.
                    open()
                } else {
                    pinged = now() - last
                    stream?.send(Wire.PING)
                    wake = now() + ANSWER
                }
            }
            else -> open()
        }
    }

    fun stop() {
        drop()
        wake = null
    }

    private fun open() {
        drop()
        rest(State.Connecting, now() + PATIENCE)
        val mine = turn
        stream = opener.open(server, object : Heard {
            override fun opened() {
                if (mine != turn) return
                openedAt = now()
                last = openedAt
                outlet.heard(server)
                rest(State.Connected, last + pace.interval)
            }

            override fun text(text: String) {
                if (mine == turn && state == State.Connected) read(text)
            }

            override fun ended(why: End) {
                if (mine == turn) lost(why)
            }
        })
    }

    private fun read(text: String) {
        last = now()
        outlet.heard(server)
        val message = Wire.read(text)
        // Anything at all shows that the connection works.
        pinged?.let { pace.survived(it) }
        pinged = null
        if (message is Message.Queued) {
            // Already shown, but the acknowledgement was lost.
            if (message.cursor > server.cursor) {
                outlet.handle(server, message)
                server = server.copy(cursor = message.cursor)
            }
            stream?.send(Wire.ack(message.cursor))
        }
        wake = last + pace.interval
    }

    private fun lost(why: End) {
        if (state == State.Connected) {
            if (now() - openedAt >= STEADY) backoff.reset()
            if (why is End.Lost && why.cut) pace.died(now() - last)
        }
        drop()
        when (why) {
            is End.Lost -> rest(State.Retrying, now() + maxOf(backoff.next(), why.retryAfter.coerceIn(0, Backoff.LAST)))
            // It can be the page of a hotel's network that answers. Slowly on.
            End.Certificate -> rest(State.Certificate, now() + Backoff.LAST)
            End.Local -> rest(State.Local, now() + Backoff.LAST)
            End.Subscribe -> finish(State.Subscribe)
            End.Other -> finish(State.Other)
            End.Replaced -> finish(State.Replaced)
        }
    }

    private fun finish(state: State) {
        rest(state, null)
        outlet.stopped(server, state)
    }

    private fun rest(state: State, wake: Long?) {
        this.state = state
        this.wake = wake
    }

    private fun drop() {
        turn++
        pinged = null
        stream?.close()
        stream = null
    }

    companion object {
        /** For connecting, all of it. */
        const val PATIENCE = 40_000L
        const val ANSWER = 20_000L
        /** A connection that lasted this long was a good one. */
        const val STEADY = 60_000L
    }
}
