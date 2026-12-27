package email.slim.notifications

import java.math.BigInteger
import java.security.KeyFactory
import java.security.PrivateKey
import java.security.PublicKey
import java.security.spec.ECPrivateKeySpec
import java.util.Base64
import java.util.TimeZone
import javax.crypto.KeyAgreement
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.Headers.Companion.headersOf
import okhttp3.OkHttpClient
import okhttp3.tls.HandshakeCertificates
import okhttp3.tls.HeldCertificate
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Against the example in the server's relay/test/vector.json, so both sides mean the same. */
class LetterTest {
    private val publicKey = Base64.getUrlDecoder().decode("BOty342XcWXegEmVMqJoUwzWB3ddFg67WIgy_1GGl2VhR3QeGatV_mFSMjhrdCJLfvX63iB4CLbNE3Mc9Sc_ZAI")
    private val mine: PrivateKey = KeyFactory.getInstance("EC").generatePrivate(ECPrivateKeySpec(BigInteger("01080f161d242b323940474e555c636a71787f868d949ba2a9b0b7bec5ccd3da", 16), Letter.curve))
    private fun agree(with: PublicKey) = KeyAgreement.getInstance("ECDH").run { init(mine); doPhase(with, true); generateSecret() }
    private fun open(text: String, key: ByteArray = publicKey) = Letter.open(text, key, ::agree)

    @Test fun `opens the server's example`() {
        assertEquals(TEXT, open(LETTER)?.trimEnd())
    }

    @Test fun `opens nothing that was changed, cut or meant for another key`() {
        assertNull(open(LETTER.dropLast(8) + "AAAAAAAA"))
        assertNull(open(LETTER.take(200)))
        assertNull(open(""))
        assertNull(open("not base64!"))
        assertNull(open("A".repeat(9000)))
        assertNull(open(LETTER, publicKey.copyOf().also { it[10] = (it[10] + 1).toByte() }))
    }

    @Test fun `refuses points beside the curve`() {
        assertArrayEquals(publicKey, Letter.bytes(Letter.point(publicKey)))
        assertThrows(IllegalArgumentException::class.java) { Letter.point(publicKey.copyOf().also { it[64] = (it[64] + 1).toByte() }) }
        assertThrows(IllegalArgumentException::class.java) { Letter.point(ByteArray(65).also { it[0] = 4 }) }
    }

    private companion object {
        const val TEXT = "{\"server\":\"s1\",\"subscription\":\"9f\",\"message\":{\"type\":\"test\",\"cursor\":1798390000004}}"
        const val LETTER = "BCkvhZJ6jx9a8nKQjgIWonPB1Vv1dexOEQcd_q4cExYGkpbAsX-DosqY7guPyPJmCaWwcUu4Lkl_BU1wB1hxuXDWuUM-7Yk_eCe6DxMJ9DQUTLR9TwIj9QuUwBEkzrjf5jCn1oa8LltM7mqD0ncPwb" +
        "E0Dfg8VGW_JroF59Y0qMEj-JXgSi0O7vfWF7zEQ5zxM1sR0RqQaQPlAy7xp0MnH-wrpuleKfBcYNyKYd7HaBX1U_oT2vbzZkiyBvD51jeW1QIHK73rqgqVNSlWy8pred_IvS9LyJAXzRumYCzKiyv3" +
        "XJVMSkjFFPOupO7pLT2Nr_ZFmi1ajIw1bwiu4QTkpbwUlgn-SOeUSd2TGprQbewr33oVF2z_nE_a9Mk2fH2R5e1pGICJfAkcry7MiEoEW5OVj8GjTNFLINjqmJVLTW-PqIThCQsNc3nZTBFpNkrhNb" +
        "5FU0hfS0FFrUTqewDmblfUghz9-DDWDnBVR4KSEztAQ6du3DbA1U6WnrrFqSivu7ZnO91VSuq0WZRKYGCriI3demAOBGDuDaCQpoIT8KYHwBb5UfVSBZfSZv93EPnQX_x8XUgdb_YvzY1CrHprtIGQ" +
        "PRluDgWcDU4dPAk9XcuFaQYhIaAZGY06Q22TVVd-ZTiwCsygJPAeesDdgUTQVRezuEAIpHoOppsMu3P5oeLezqHB-_csXT1_-Q8KKSmtbP5mV47UNWk9-THQTXZTk0D-PvomLqRzlfbno6USY5cLrk" +
        "jq8FdhvFVuhCr7PXFQdfkSCWAxqbDdWRWrWkS4Z-asuPeeiShwRfTAeaz9ldbiboM3KgM7rkTY_p_O5XdNRdfFY33FMQpqmfgSC65eWEw8_rcF_JsBVJdWC9x0hL0mTdx-j0TzU1cPFuxeokUfeA5A" +
        "B2S4gCW8Ob19UkTh8VrWhnzyKePaZ1QFN4rxPxI67c7Sy_dpEMkNX3fKVDf5aPhlNf7ANziYzK8L_R8Gj6_QK4csNEdstZsoPThiZeTgji0ohQjUqfL2FDVR10YmvwvGobcbyKKzQBnjA-b0UAeee8" +
        "GnnN4AXJAxQnA4VT371g-YH1k1LFxtxhN5JPV4fCJeQpuOMDh2XmW8EHVUid7Sa6abpSsXT9qZhepz1o_DDFD7PgHe-QoBsb6CJ--OIt8ABGVKjjoau2zw0xrqy-mh_UFmfMBTo39G66_omEuaKwaA" +
        "gwHE75EPZ-veNFh4nuxGEKMLBC_CHQj6zcCZDsRF5EYEWiFDbKvDfIEotqirugvZihnAy2JOvr7YqznQhU0L4geI-lYhxpnhIm897WQle6soOTyCVX3Wg-C_y-AB61UxJvE787Xj1Ws1zTAbHYZNOY" +
        "4SEVqKaJRLSDX8CrYAfAQzVkTnEaNwy6ZDQ_vlvkO9AILz5_b0ewNbtLwS-MKr-YOyT99uP8rYT5hMUs0fGxgU2cC3q5Q1RcOvfDWjX0NkyaN3Hqoo2zvw8Mq0NuD0J5yrYdcNpprb4IxmzRY5bm68" +
        "rNpZZ2yOQymo2sWMLcPyqNttyY9tweCFOVwcLTo9qmGPdzDi_mrbO59k-BfTm8sW3Eu0baODA1TgB3vd86fZbZvwSuxIWqToxpMiDaVzZAFuV-BKOcmf0poCzAAfR2XPsUwkfi-uM_sTXSRNfEB2_G" +
        "P9fzOcF-eaM-OsfX2IOKZWWyXrOJdgt1XiDNGHNrC4hpbZqLK4Dx3-XPqvyto7dzdSHl6DxMSNMxC9PCXHC-lKZ_APeHR_cTKtJA2xVv3GArzdqbkGZ2_wItt9_ymoq36JD8TPFVCTZ-zWH5tAeWa5" +
        "0SVGSCsl5zBp_crcqAKGF6Y0x9hXOtu3O28uLMR8sMl71nhiEygWKvK1MTO4irxrkwNF8BCDfPol9Vi7mwXG2y93ayY6N-RnCGnY9TfgYLngDnLhYSzioDSQAQ4acQKuXlGiAAszcjQ2p9zCVyTVnU" +
        "7OV1VRSG4lqASUUKJgLPjBsDSH56f7HjW9PrX3sXdh1HfbmSbtrBFZvygsZEqR95bh1jO1Sfp2XHjnISsTy0bdFnFlte1dnn1FgJC6bXMl0HhqSDv5bKujE7XEu2ocKo0763T6Gdfu94jhS4sq6lgh" +
        "3Z-7OTR8TlzigrSyaR8LQ6v6haXwiPako4gbHShijV49h2MeYIKt-c6Yd7I37fFwzHIB5DkEa8HCfQRWLQAQvYHV9P9sWCDa5ywcUxqoCekbcxHV0Rgo0ochiRNtLzXdWWTaANTH4plT-sedp6Y7UK" +
        "PLMJSbQ8L6NDALAwbPyOjq0OPUp5Dd9JQ7q9nmuQZgUiFcNl8-Yxfd4A8gmBUT5JZ9h3VFePh0JHZuobOA4x2dVPnDmlsHJZvjM0qeBayhBe90vNyv8TwP4xtAcONcceYcK__zSsio73sRBwydr14f" +
        "FHnxr_rVSIdHF7j32QHx4Hxf6kAM5BqFJ33JeNsgaRsilQ1yv-fxUT84Pl7jPnHdDM0bUdEr5kVUlCRrFTYnuaizi13Dt47Onih-McaEuNaiTJGEAgYV3z5H_1qzQiPNWqiurSOfrsZEkyYD9OAMix" +
        "uf7l0EFP-3dOAMaEZcXBzIdmLRQ0maau4yCJCAN02gH5Y5_OFByKv7ZRJjN7Nee4vLorRoKeKL_G_DaCAzTgTd_s3ru84yRWRlunRrWCReD8iwbrn91TffoatZiKxM9DX7ehfA_VtFubTu-t6u2Of5" +
        "QjG5QhWCvV8e2mg__x2VU2VwHt_6zfzd0ep8AjB4gWhcTKkNGpVWci66u7c_JlaVQhwIF6DAfoE6y3pKIzwLIlcZPV7gsv4QHNiU7bt-hkWXQwIPl4tAvUAeBZQMQ2YNfpxSlrpGU-Q"
    }
}

class RecentTest {
    private fun show(cursor: Long, key: String = "m$cursor") = Message.Show(cursor, key, 1, 1, null, null, 0)

    @Test fun `the same message twice is shown once`() {
        val recent = Recent()
        assertTrue(recent.take("a", show(1), 100))
        assertFalse(recent.take("a", show(1), 200))
        assertTrue("another server has cursors of its own", recent.take("b", show(1), 200))
    }

    @Test fun `what was read elsewhere stays away when it comes after that`() {
        val recent = Recent()
        assertTrue(recent.take("a", Message.Clear(5, listOf("m1")), 100))
        assertFalse(recent.take("a", show(1), 200))
        assertTrue(recent.take("a", show(2), 200))
        assertTrue("for a day", recent.take("a", show(1), 100 + 25 * 3_600_000L))
    }

    @Test fun `survives the process and forgets a server`() {
        val recent = Recent().apply { take("a", Message.Clear(5, listOf("m1")), 100); take("b", Message.Clear(5, listOf("m1")), 100) }
        val again = Recent.of(recent.toJson())
        assertFalse(again.take("a", show(1), 200))
        again.forget("a")
        assertTrue(again.take("a", show(1), 200))
        assertFalse(again.take("b", show(1), 200))
    }
}

class RelayTest {
    private val held = HeldCertificate.Builder().addSubjectAlternativeName("127.0.0.1").build()
    private val web = MockWebServer()
    private val client = HandshakeCertificates.Builder().addTrustedCertificate(held.certificate).build().let {
        OkHttpClient.Builder().sslSocketFactory(it.sslSocketFactory(), it.trustManager).followRedirects(false).followSslRedirects(false).build()
    }

    @Before fun begin() {
        web.useHttps(HandshakeCertificates.Builder().heldCertificate(held).build().sslSocketFactory())
        web.start()
    }

    @After fun end() = web.close()

    private fun relay() = Relay("https://127.0.0.1:${web.port}/", client)
    private fun says(code: Int, body: String) = web.enqueue(MockResponse(code, headersOf(), body))
    private fun code(what: () -> Unit) = assertThrows(RelayError::class.java) { what() }.code

    @Test fun `takes the project from the relay and gives it the token`() {
        says(200, """{"version":1,"firebase":{"projectId":"p","appId":"1:2:android:3","apiKey":"k","senderId":"2"},"apple":null}""")
        assertEquals(Project("p", "1:2:android:3", "k", "2"), relay().project())
        assertEquals("/v1/config", web.takeRequest().target)
        says(200, """{"address":"abc_-9"}""")
        assertEquals("abc_-9", relay().register("tok", "3b"))
        val asked = web.takeRequest()
        assertEquals("/v1/register", asked.target)
        assertEquals("""{"platform":"fcm","token":"tok","serverKey":"3b"}""".length, asked.body?.size)
        assertTrue(asked.body!!.utf8().contains("\"serverKey\":\"3b\""))
    }

    @Test fun `tells apart what can be wrong`() {
        says(200, """{"version":1,"firebase":null}""")
        assertEquals("relay_not_offered", code { relay().project() })
        says(200, "<html>")
        assertEquals("relay_invalid", code { relay().project() })
        says(302, "")
        assertEquals("relay_invalid", code { relay().project() })
        says(503, "{}")
        assertEquals("relay_unreachable", code { relay().project() })
        says(404, """{"code":"not_offered","message":""}""")
        assertEquals("relay_not_offered", code { relay().register("t", "k") })
        says(403, """{"code":"banned","message":""}""")
        assertEquals("relay_banned", code { relay().register("t", "k") })
        says(429, "{}")
        assertEquals("relay_busy", code { relay().register("t", "k") })
        says(200, """{"address":"with space"}""")
        assertEquals("relay_invalid", code { relay().register("t", "k") })
    }

    @Test fun `only takes an https address and nothing behind it`() {
        assertEquals("https://apn.slim.email", Relay(" https://apn.slim.email/ ").origin)
        assertEquals("https://relay.example:8443", Relay("https://relay.example:8443").origin)
        for (x in listOf("http://relay.example", "https://relay.example/path", "https://a:b@relay.example", "https://relay.example/?x=1", "relay", ""))
            assertEquals(x, "relay_address", code { Relay(x) })
    }
}

class AgendaTest {
    private val minute = 60_000L
    private fun meeting(start: Long, lead: Long = 10 * minute, key: String = "k$start") = Reminder(key, "Plan", null, start, start + 30 * minute, start - lead)

    @Test fun `never late by more than a few minutes, however late the alarms are`() {
        for (away in listOf(minute, 10 * minute, 8 * 60 * minute, 30 * 24 * 60 * minute)) for (late in listOf(0.0, 0.3, 0.75)) {
            var now = 1_000_000L
            val at = now + away
            var alarms = 0
            while (now < at) {
                val next = Agenda.aim(now, at)
                assertTrue(next > now)
                now = next + ((next - now) * late).toLong()
                alarms++
            }
            assertTrue("$away $late: ${now - at}", now - at <= Agenda.NEAR * 3 / 4)
            assertTrue("$alarms alarms", alarms <= 25)
        }
    }

    @Test fun `each once, and none for what is long over`() {
        val now = 100 * 60 * minute
        val all = listOf(meeting(now + 5 * minute), meeting(now + 60 * minute), meeting(now - 11 * minute), meeting(now - 5 * minute))
        assertEquals(listOf(all[3], all[0]), Agenda.due(all, emptySet(), now))
        assertEquals(emptyList<Reminder>(), Agenda.due(all, setOf(all[0].key, all[3].key), now))
        assertEquals(Agenda.aim(now, all[1].at), Agenda.next(all, setOf(all[0].key, all[3].key), now))
        assertNull(Agenda.next(all, all.map { it.key }.toSet(), now))
    }

    @Test fun `holds the moment when the time zone changes`() {
        val before = TimeZone.getDefault()
        try {
            val one = Reminder.of(meeting(5_000_000_000).toJson())
            TimeZone.setDefault(TimeZone.getTimeZone("Pacific/Auckland"))
            assertEquals(one, Reminder.of(one.toJson()))
        } finally {
            TimeZone.setDefault(before)
        }
    }
}
