package id.lestari.prospectra

import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.client.request.HttpRequestData
import io.ktor.http.HttpStatusCode
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.test.runTest

class Memory : Store {
    val map = mutableMapOf<String, String>()
    override fun get(key: String) = map[key]
    override fun set(key: String, value: String?) { if (value == null) map.remove(key) else map[key] = value }
    override fun clear() = map.clear()
}

private const val OVERVIEW = """{"companies":3,"strong_leads":1,"new_today":3,"to_review":2,"replies":0,"unclear_deliveries":0,"top":[],"next_meeting":null,"last_run_at":null,"as_of":"2026-12-01T00:00:00Z","new_field":1}"""

class ClientTest {
    private val vault = Memory()
    private val cache = Memory()
    private val seen = mutableListOf<HttpRequestData>()
    private var down = false
    private var answer: (String) -> Pair<Int, String> = { 200 to "{}" }
    private val client = Client(MockEngine { r ->
        seen += r
        if (down) error("no network")
        val (status, body) = answer(r.url.encodedPath)
        respond(body, HttpStatusCode.fromValue(status))
    }, vault, cache, "https://prospectra.example.com")

    private fun signedIn() { vault.set("token", "secret"); vault.set("workspace", "w1") }

    @Test
    fun aRequestCarriesTheSessionAndWorkspace() = runTest {
        signedIn()
        answer = { 200 to OVERVIEW }
        assertEquals(2, client.overview().data.toReview)
        assertEquals("Bearer secret", seen.single().headers["Authorization"])
        assertEquals("w1", seen.single().headers["X-Workspace"])
    }

    @Test
    fun offlineShowsTheLastAnswerAndSaysSo() = runTest {
        signedIn()
        answer = { 200 to OVERVIEW }
        assertNull(client.overview().savedAt)
        down = true
        assertNotNull(client.overview().savedAt)
        client.workspace = "w2"
        assertTrue(assertFailsWith<ApiError> { client.overview() }.offline)
    }

    @Test
    fun anApprovalIsNeverMadeOffline() = runTest {
        signedIn()
        down = true
        assertTrue(assertFailsWith<ApiError> { client.approveAndSend("d1", 1) }.offline)
        assertEquals(1, seen.size)
    }

    @Test
    fun aRefusedApprovalIsNotSent() = runTest {
        signedIn()
        answer = { 422 to """{"error":{"code":"policy_blocked","message":"Emergency stop is on.","details":{"reason":"workspace_stop"}}}""" }
        val e = assertFailsWith<ApiError> { client.approveAndSend("d1", 4) }
        assertEquals("workspace_stop", e.reason)
        assertEquals(listOf("/v1/drafts/d1/approve"), seen.map { it.url.encodedPath })
        assertContains(seen.single().body.toByteArray().decodeToString(), "\"version\":4")
    }

    @Test
    fun sendingTwiceUsesTheSameKey() = runTest {
        signedIn()
        client.approveAndSend("d1", 4)
        client.approveAndSend("d1", 4)
        assertEquals(1, seen.mapNotNull { it.headers["Idempotency-Key"] }.also { assertEquals(2, it.size) }.toSet().size)
    }

    @Test
    fun anEndedSessionForgetsEverything() = runTest {
        signedIn()
        cache.set("x", "y")
        answer = { 401 to """{"error":{"code":"signed_out","message":"Sign in again."}}""" }
        assertTrue(assertFailsWith<ApiError> { client.overview() }.signedOut)
        assertFalse(client.signedIn)
        assertTrue(cache.map.isEmpty())
    }

    @Test
    fun onlySafeAddressesAreAccepted() {
        signedIn()
        for (bad in listOf("http://prospectra.example.com", "https://", "ftp://a.example", "https://a.example/path", "https://user@evil.example")) assertFalse(client.connect(bad), bad)
        assertTrue(client.signedIn)
        assertTrue(client.connect("Prospectra.Example.com/"))
        assertTrue(client.signedIn)
        assertTrue(client.connect("other.example.com"))
        assertFalse(client.signedIn, "a token must not follow to another server")
        assertEquals("https://other.example.com", client.origin)
    }

    @Test
    fun aPageThatIsNotTheApiIsAnOrdinaryError() = runTest {
        signedIn()
        answer = { 502 to "<html>Bad gateway</html>" }
        assertEquals("server_error", assertFailsWith<ApiError> { client.overview() }.code)
        answer = { 200 to "<html>Wi-Fi sign in</html>" }
        assertEquals("bad_answer", assertFailsWith<ApiError> { client.overview() }.code)
    }

    @Test
    fun meChoosesAWorkspaceThatStillExists() = runTest {
        signedIn()
        answer = { 200 to """{"id":"u","name":"Rani","email":"r@example.com","locale":"id","workspaces":[{"id":"w9","name":"Lestari","mode":"draft","timezone":"Asia/Jakarta","role":"owner","plan":"free","permissions":["read"],"emergency_stop":false}]}""" }
        client.me()
        assertEquals("w9", client.workspace)
    }
}

class WordsTest {
    private val t = Words("id")

    @Test
    fun wordsAreTranslated() {
        assertEquals("Ditemukan", t(stages.getValue("DISCOVERED")))
        assertEquals("Paket Anda mencakup 3 agen.", t("Your plan includes 3 agent(s)."))
        assertEquals("Not in the dictionary", t("Not in the dictionary"))
        assertEquals("7 hari", t("{n} days", "n" to 7))
        assertEquals("Found", Words("en")("Found"))
    }
}
