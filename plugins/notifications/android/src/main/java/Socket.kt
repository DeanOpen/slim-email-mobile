package email.slim.notifications

import java.io.IOException
import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketAddress
import java.security.MessageDigest
import java.security.cert.Certificate
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.concurrent.TimeUnit
import javax.net.SocketFactory
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLPeerUnverifiedException
import javax.net.ssl.X509TrustManager
import okhttp3.ConnectionSpec
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject

/** The network stopped it before anything was sent. */
class LocalNetworkRefused : IOException("The home network is not allowed")

/** WebSockets over https, and nothing else: no redirects, no plain connections. */
class Sockets(private val localRefused: () -> Boolean = { false }) : Opener {
    private val plain = OkHttpClient.Builder()
        .connectionSpecs(listOf(ConnectionSpec.MODERN_TLS))
        .followRedirects(false)
        .followSslRedirects(false)
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        // Pings are ours: OkHttp's would stop while the phone sleeps.
        .pingInterval(0, TimeUnit.SECONDS)
        .socketFactory(Watched(localRefused))
        .build()

    override fun open(server: Server, heard: Heard): Stream {
        val url = server.url.toHttpUrlOrNull()?.takeIf { it.isHttps }
        if (url == null) {
            heard.ended(End.Lost(Backoff.LAST))
            return NOTHING
        }
        val request = Request.Builder()
            .url(url.newBuilder().addPathSegments("v1/notifications").addQueryParameter("after", server.cursor.toString()).build())
            .header("Authorization", "Bearer ${server.token}")
            .header("slim-protocol", "1")
            .header("slim-server", server.id)
            .build()
        val client = server.certificate?.let(::pinned) ?: plain
        val socket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) = heard.opened()
            override fun onMessage(webSocket: WebSocket, text: String) = heard.text(text)

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(1000, null)
                heard.ended(when (code) {
                    4000 -> End.Replaced
                    4001 -> End.Subscribe
                    else -> End.Lost()
                })
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = heard.ended(why(t, response))
        })
        return object : Stream {
            override fun send(text: String) {
                socket.send(text)
            }

            override fun close() {
                // Says goodbye if it can. A dead connection would keep it waiting for a minute.
                if (!socket.close(1000, null)) socket.cancel()
            }
        }
    }

    private fun pinned(certificate: String): OkHttpClient {
        val trust = OnlyThis(certificate)
        val tls = SSLContext.getInstance("TLS").apply { init(null, arrayOf(trust), null) }
        return plain.newBuilder()
            .sslSocketFactory(tls.socketFactory, trust)
            // It may be reached by a name or number that isn't in it: the certificate itself is the proof.
            .hostnameVerifier { _, session -> runCatching { trust.matches(session.peerCertificates[0]) }.getOrDefault(false) }
            .build()
    }

    companion object {
        private val NOTHING = object : Stream {
            override fun send(text: String) = Unit
            override fun close() = Unit
        }

        internal fun why(error: Throwable, response: Response?): End = when (response?.code) {
            null -> {
                val causes = generateSequence(error) { it.cause }.take(10).flatMap { sequenceOf(it) + it.suppressed }.toList()
                when {
                    causes.any { it is LocalNetworkRefused } -> End.Local
                    causes.any { it is CertificateException || it is SSLPeerUnverifiedException } -> End.Certificate
                    else -> End.Lost(cut = true)
                }
            }
            401 -> End.Subscribe
            421 -> End.Other
            else -> End.Lost(runCatching { JSONObject(response.body.string().take(4096)).getLong("retryAfterMs") }.getOrDefault(0))
        }

        /** As Android 17 draws the line: https://developer.android.com/privacy-and-security/local-network-permission */
        internal fun isLocal(address: InetAddress): Boolean {
            if (address.isLoopbackAddress) return false
            if (address.isLinkLocalAddress || address.isSiteLocalAddress) return true
            val b = address.address
            return when (address) {
                is Inet4Address -> b[0].toInt() == 100 && (b[1].toInt() and 0xC0) == 64
                is Inet6Address -> (b[0].toInt() and 0xFE) == 0xFC
                else -> false
            }
        }
    }

    /** Accepts the one certificate with this fingerprint, whoever signed it and until whenever. */
    private class OnlyThis(fingerprint: String) : X509TrustManager {
        private val wanted = fingerprint.filter { it != ':' }.lowercase()

        fun matches(certificate: Certificate): Boolean {
            val found = MessageDigest.getInstance("SHA-256").digest(certificate.encoded).joinToString("") { "%02x".format(it) }
            return MessageDigest.isEqual(found.toByteArray(), wanted.toByteArray())
        }

        override fun checkServerTrusted(chain: Array<X509Certificate>?, authType: String?) {
            if (chain.isNullOrEmpty() || !matches(chain[0])) throw CertificateException("Another certificate than the one this phone was paired with")
        }

        override fun checkClientTrusted(chain: Array<X509Certificate>?, authType: String?) = throw CertificateException("Not a server")

        override fun getAcceptedIssuers() = emptyArray<X509Certificate>()
    }

    /** Without the permission a connection to the home network only times out, so it is told apart here. */
    private class Watched(private val refused: () -> Boolean) : SocketFactory() {
        override fun createSocket(): Socket = object : Socket() {
            override fun connect(endpoint: SocketAddress?, timeout: Int) {
                val to = (endpoint as? InetSocketAddress)?.address
                if (to != null && isLocal(to) && refused()) throw LocalNetworkRefused()
                super.connect(endpoint, timeout)
            }
        }

        override fun createSocket(host: String?, port: Int) = createSocket().apply { connect(InetSocketAddress(host, port)) }
        override fun createSocket(host: InetAddress?, port: Int) = createSocket().apply { connect(InetSocketAddress(host, port)) }
        override fun createSocket(host: String?, port: Int, localHost: InetAddress?, localPort: Int) = createSocket(host, port)
        override fun createSocket(address: InetAddress?, port: Int, localAddress: InetAddress?, localPort: Int) = createSocket(address, port)
    }
}
