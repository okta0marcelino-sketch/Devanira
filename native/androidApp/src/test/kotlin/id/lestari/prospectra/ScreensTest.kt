package id.lestari.prospectra

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.test.core.app.ApplicationProvider
import com.github.takahirom.roborazzi.captureRoboImage
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.client.request.HttpRequestData
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

class Memory : Store {
    val map = mutableMapOf<String, String>()
    override fun get(key: String) = map[key]
    override fun set(key: String, value: String?) { if (value == null) map.remove(key) else map[key] = value }
    override fun clear() = map.clear()
}

/** The server's side, from answers the real API gave. */
class Fake {
    val calls = mutableListOf<HttpRequestData>()
    var down = false
    val answers = mutableMapOf<String, Pair<Int, String>>()
    private fun file(name: String) = 200 to javaClass.getResource("/answers/$name.json")!!.readText()

    val engine = MockEngine { r ->
        calls += r
        if (down) error("no network")
        val path = r.url.encodedPath.removePrefix("/v1")
        val (status, text) = answers["${r.method.value} $path"] ?: if (r.method != HttpMethod.Get) (200 to """{"token":"new"}""") else when {
            path == "/me" -> file("me")
            path.startsWith("/leads/") -> file("lead")
            path.startsWith("/drafts/") -> file("draft")
            path.startsWith("/inbox/") -> file("conversation")
            path.startsWith("/agents/") -> file("agent")
            else -> file(path.trim('/').substringBefore('?'))
        }
        respond(text, HttpStatusCode.fromValue(status))
    }

    fun posts() = calls.filter { it.method != HttpMethod.Get }.map { it.method.value + " " + it.url.encodedPath.removePrefix("/v1") }
}

private const val PHONE = "w390dp-h844dp-xhdpi"
private const val TABLET = "w1100dp-h800dp-land-hdpi"

@OptIn(ExperimentalTestApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = PHONE, application = android.app.Application::class)
class ScreensTest {
    @get:Rule val ui = createComposeRule()
    private val server = Fake()
    private val vault = Memory()
    private val opened = MutableStateFlow<String?>(null)
    private lateinit var graph: Graph

    private fun start(locale: String = "en", theme: String = "light", signedIn: Boolean = true) {
        if (signedIn) vault.set("token", "secret")
        graph = graph(ApplicationProvider.getApplicationContext(), server.engine, vault)
        graph.prefs.locale = locale
        graph.prefs.theme = theme
        ui.setContent { Root(graph, opened) }
    }

    private fun see(text: String) = ui.waitUntilAtLeastOneExists(hasText(text, substring = true), 8000)
    private fun tap(text: String) = ui.onAllNodes(hasText(text) and hasClickAction()).onFirst().performClick()
    private fun reach(text: String) { ui.onAllNodes(hasScrollToNodeAction()).onLast().performScrollToNode(hasText(text)); ui.onAllNodesWithText(text).onFirst().assertExists() }
    private fun shot(name: String) { ui.waitForIdle(); ui.onRoot().captureRoboImage("build/shots/$name.png") }

    @Test
    fun signInKeepsTheSessionAndNeverThePassword() {
        start(signedIn = false)
        see("Sign in")
        shot("signin")
        ui.onNode(hasText("Email address") and hasSetTextAction()).performTextInput("rani@example.com")
        ui.onNode(hasText("Password") and hasSetTextAction()).performTextInput("a-long-password-1")
        tap("Sign in")
        see("things wait for you.")
        assertEquals("new", vault.get("token"))
        assertFalse(vault.map.values.any { "a-long-password-1" in it })
    }

    @Test
    fun aWrongPasswordIsExplained() {
        server.answers["POST /auth/login"] = 401 to """{"error":{"code":"wrong_login","message":"The email address or password is not right."}}"""
        start(signedIn = false)
        ui.onNode(hasText("Email address") and hasSetTextAction()).performTextInput("rani@example.com")
        tap("Sign in")
        see("The email address or password is not right.")
        assertFalse(graph.client.signedIn)
    }

    @Test
    fun aDraftIsReadApprovedAndSentOnce() {
        start()
        see("things wait for you.")
        shot("home")
        ui.onAllNodes(hasText("to review", substring = true) and hasClickAction()).onFirst().performClick()
        see("Drafts to review")
        ui.onAllNodes(hasText("Nusa", substring = true) and hasClickAction()).onFirst().performClick()
        see("Sandbox: reaches nobody")
        shot("draft")
        reach("Approve and send")
        tap("Approve and send")
        see("The rules are checked once more")
        assertTrue("asking is not sending", server.posts().isEmpty())
        shot("draft-confirm")
        ui.onAllNodes(hasText("Approve and send") and hasClickAction()).onLast().performClick()
        see("Approved. It leaves when the rules allow it.")
        assertEquals(listOf("approve", "send"), server.posts().map { it.substringAfterLast('/') })
        val approve = server.calls.first { it.method == HttpMethod.Post }
        assertTrue(runBlocking { approve.body.toByteArray().decodeToString() }.contains("\"version\":1"))
    }

    @Test
    fun aBlockedDraftCannotBeApproved() {
        val text = javaClass.getResource("/answers/draft.json")!!.readText()
        val id = Regex("\"id\": \"([^\"]+)\"").find(javaClass.getResource("/answers/drafts.json")!!.readText())!!.groupValues[1]
        server.answers["GET /drafts/$id"] = 200 to text.replace(Regex("\"outcome\": \"\\w+\""), "\"outcome\": \"BLOCK\"")
        opened.value = "review"
        start()
        see("Drafts to review")
        ui.onAllNodes(hasText("(demo)", substring = true) and hasClickAction()).onFirst().performClick()
        see("Sandbox: reaches nobody")
        reach("Approve and send")
        ui.onNodeWithText("Approve and send").assertIsNotEnabled()
    }

    @Test
    fun offlineShowsEarlierDataAndCannotApprove() {
        start()
        see("things wait for you.")
        opened.value = "review"
        see("Drafts to review")
        ui.onAllNodes(hasText("(demo)", substring = true) and hasClickAction()).onFirst().performClick()
        see("Sandbox: reaches nobody")
        server.down = true
        opened.value = "home"
        see("You are offline. This is what you saw on")
        shot("offline")
        opened.value = "review"
        see("Drafts to review")
        // The list keeps the opened draft beside or above it, read again without a network.
        if (ui.onAllNodesWithText("Sandbox: reaches nobody").fetchSemanticsNodes().isEmpty())
            ui.onAllNodes(hasText("(demo)", substring = true) and hasClickAction()).onFirst().performClick()
        see("Sandbox: reaches nobody")
        reach("Approve and send")
        ui.onNodeWithText("Approve and send").assertIsNotEnabled()
    }

    @Test
    fun theEmergencyStopAsksFirst() {
        start()
        see("things wait for you.")
        reach("Stop everything")
        tap("Stop everything")
        assertTrue(server.posts().isEmpty())
        ui.onAllNodes(hasText("Stop everything") and hasClickAction()).onLast().performClick()
        see("Everything is stopped. Agents and messages wait.")
        assertEquals(listOf("POST /workspace/emergency-stop"), server.posts())
    }

    @Test
    fun anEndedSessionReturnsToSignIn() {
        server.answers["GET /overview"] = 401 to """{"error":{"code":"signed_out","message":"Sign in again."}}"""
        start()
        see("Email address")
        assertFalse(graph.client.signedIn)
    }

    @Test
    fun aViewerSeesNoActions() {
        val me = javaClass.getResource("/answers/me.json")!!.readText()
        server.answers["GET /me"] = 200 to me.replace(Regex("\"permissions\": \\[[^]]*]"), "\"permissions\": [\"read\"]")
        opened.value = "review"
        start()
        see("Drafts to review")
        ui.onAllNodes(hasText("(demo)", substring = true) and hasClickAction()).onFirst().performClick()
        see("Sandbox: reaches nobody")
        reach("Your role cannot approve emails.")
        ui.onNodeWithText("Approve and send").assertDoesNotExist()
    }

    @Test
    fun everyTabInIndonesianAndDark() {
        start("id", "dark")
        see("hal yang menunggu Anda")
        shot("id-home")
        for ((tab, sign) in listOf("discover" to "Nama atau situs web", "agents" to "Demo agent", "inbox" to "Balasan", "you" to "rani@example.com")) {
            opened.value = tab
            see(sign)
            shot("id-$tab")
        }
    }

    @Test
    fun aCompanyShowsItsEvidence() {
        opened.value = "discover"
        start("id")
        see("Rimba")
        ui.onAllNodes(hasText("Rimba", substring = true) and hasClickAction()).onFirst().performClick()
        see("dari 100")
        shot("company")
        ui.onAllNodes(hasScrollToNodeAction()).onLast().performScrollToNode(hasText("https://", substring = true))
        shot("company-evidence")
    }

    @Test
    @Config(qualifiers = TABLET)
    fun aTabletShowsTheListBesideTheDraft() {
        opened.value = "review"
        start()
        see("Choose a draft to read it.")
        ui.onAllNodes(hasText("(demo)", substring = true) and hasClickAction()).onFirst().performClick()
        see("Sandbox: reaches nobody")
        ui.onNodeWithText("Drafts to review").assertIsDisplayed()
        shot("tablet-review")
    }

    @Test
    @Config(qualifiers = "w673dp-h841dp-xhdpi")
    fun anUnfoldedPhone() {
        opened.value = "discover"
        start("en", "dark")
        see("Rimba")
        shot("fold-discover")
    }

    @Test
    @Config(qualifiers = "w320dp-h640dp-xhdpi", fontScale = 2f)
    fun largeTextOnASmallPhoneStillReachesTheButtons() {
        opened.value = "review"
        start("id")
        see("Draf untuk diperiksa")
        ui.onAllNodes(hasText("(demo)", substring = true) and hasClickAction()).onFirst().performClick()
        see("Sandbox")
        shot("large-text")
        reach("Setujui dan kirim")
        shot("large-text-buttons")
    }
}
