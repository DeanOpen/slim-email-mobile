package email.slim.notifications

import java.net.InetAddress
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.Headers.Companion.headersOf
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okhttp3.tls.HandshakeCertificates
import okhttp3.tls.HeldCertificate
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class SocketTest {
    private val held = HeldCertificate.Builder().commonName("somewhere else").build()
    private val print = java.security.MessageDigest.getInstance("SHA-256").digest(held.certificate.encoded).joinToString("") { "%02x".format(it) }
    private val web = MockWebServer()
    private val events = LinkedBlockingQueue<Any>()
    private fun event() = events.poll(10, TimeUnit.SECONDS)

    private val heard = object : Heard {
        override fun opened() { events += "opened" }
        override fun text(text: String) { events += text }
        override fun ended(why: End) { events += why }
    }

    @Before fun begin() {
        web.useHttps(HandshakeCertificates.Builder().heldCertificate(held).build().sslSocketFactory())
        web.start()
    }

    @After fun end() = web.close()

    private fun server(certificate: String? = print, url: String = "https://127.0.0.1:${web.port}") = Server("id-1", "Home", url, certificate, "n_secret", 42, 60_000)
    private fun answers(serverSide: WebSocketListener) = web.enqueue(MockResponse.Builder().webSocketUpgrade(serverSide).build())

    @Test fun `opens with the token in the header, talks and hears the end`() {
        answers(object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) { webSocket.send("hello") }
            override fun onMessage(webSocket: WebSocket, text: String) { webSocket.close(if (text == Wire.PING) 4001 else 4000, null) }
        })
        val stream = Sockets().open(server(), heard)
        assertEquals("opened", event())
        assertEquals("hello", event())
        stream.send(Wire.PING)
        assertEquals(End.Subscribe, event())
        val asked = web.takeRequest()
        assertEquals("/v1/notifications?after=42", asked.target)
        assertEquals("Bearer n_secret", asked.headers["Authorization"])
        assertEquals("id-1", asked.headers["slim-server"])
        assertEquals("1", asked.headers["slim-protocol"])
    }

    @Test fun `accepts the paired certificate also written with colons`() {
        answers(object : WebSocketListener() {})
        Sockets().open(server(print.uppercase().chunked(2).joinToString(":")), heard)
        assertEquals("opened", event())
    }

    @Test fun `another certificate gets nothing at all`() {
        Sockets().open(server("00".repeat(32)), heard)
        assertEquals(End.Certificate, event())
        // Nor does one nobody vouches for, when none was paired.
        Sockets().open(server(null), heard)
        assertEquals(End.Certificate, event())
        assertNull(web.takeRequest(200, TimeUnit.MILLISECONDS))
    }

    @Test fun `never without encryption`() {
        Sockets().open(server(url = "http://127.0.0.1:${web.port}"), heard)
        assertTrue(event() is End.Lost)
        assertEquals(0, web.requestCount)
    }

    @Test fun `tells the refusals apart`() {
        val busy = """{"code":"busy","message":"Later","retryAfterMs":7000}"""
        for ((code, body, end) in listOf(Triple(401, "{}", End.Subscribe), Triple(421, "{}", End.Other), Triple(503, busy, End.Lost(7000)), Triple(429, busy, End.Lost(7000)), Triple(502, "<html>", End.Lost(0)))) {
            web.enqueue(MockResponse(code = code, body = body))
            Sockets().open(server(), heard)
            assertEquals("$code", end, event())
        }
    }

    @Test fun `does not follow anyone elsewhere with the token`() {
        web.enqueue(MockResponse(302, headersOf("Location", "https://127.0.0.1:${web.port}/other")))
        Sockets().open(server(), heard)
        assertTrue(event() is End.Lost)
        assertNotNull(web.takeRequest(1, TimeUnit.SECONDS))
        assertNull(web.takeRequest(300, TimeUnit.MILLISECONDS))
    }

    @Test fun `a restarting server is no reason to ping more often`() {
        answers(object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) { webSocket.close(1001, null) }
        })
        Sockets().open(server(), heard)
        assertEquals("opened", event())
        assertEquals(End.Lost(cut = false), event())
    }

    @Test fun `knows which addresses are at home`() {
        val local = listOf("192.168.1.20", "10.0.0.3", "172.20.1.1", "169.254.3.3", "100.64.0.1", "100.127.9.9", "fd12::1", "fe80::1")
        val not = listOf("127.0.0.1", "8.8.8.8", "100.128.0.1", "100.63.0.1", "172.32.0.1", "2606:4700::1111", "::1")
        assertEquals(emptyList<String>(), local.filterNot { Sockets.isLocal(InetAddress.getByName(it)) })
        assertEquals(emptyList<String>(), not.filter { Sockets.isLocal(InetAddress.getByName(it)) })
    }

    @Test fun `says so when the phone may not use the home network`() {
        Sockets { true }.open(server(url = "https://192.168.255.254:9"), heard)
        assertEquals(End.Local, event())
        answers(object : WebSocketListener() {})
        Sockets { true }.open(server(), heard)
        assertEquals("this device itself isn't the network", "opened", event())
    }

    @Test fun `a token never shows up in a log line`() {
        assertFalse(server().toString().contains("secret"))
    }
}

class ServerTest {
    private val server = Server("id", "Home", "https://a.example", "ab", "n_1", 7, 60_000, mapOf(1L to "a@example.com", 2L to "b@example.com"), "sender", listOf(1L), State.Other, 99)

    @Test fun `comes back from disk as it was`() {
        val saved = server.toJson { "x$it" }
        assertEquals("xn_1", saved.getString("token"))
        assertEquals(server, Server.of(org.json.JSONObject(saved.toString())) { it.drop(1) })
        val plain = server.copy(certificate = null, announced = null, stopped = null)
        assertEquals(plain, Server.of(org.json.JSONObject(plain.toJson { it }.toString())) { it })
    }

    @Test fun `a token that can't be read asks for a new one`() {
        assertEquals(State.Subscribe, Server.of(server.copy(stopped = null).toJson { it }) { null }.stopped)
    }

    @Test fun `mail without a subject line or with too much of it`() {
        val show = Wire.read("""{"type":"show","cursor":1,"key":"k","account":1,"thread":2,"message":3,"at":4}""") as Message.Show
        assertNull(show.title)
        assertNull(show.body)
        val long = Wire.read("""{"type":"show","cursor":1,"key":"k","account":1,"thread":2,"message":3,"title":"${"a".repeat(5000)}","body":" ","at":4}""") as Message.Show
        assertEquals(300, long.title!!.length)
        assertNull(long.body)
    }
}
