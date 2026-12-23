package id.lestari.prospectra.wear

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import com.github.takahirom.roborazzi.captureRoboImage
import id.lestari.prospectra.Client
import id.lestari.prospectra.Store
import id.lestari.prospectra.Words
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpStatusCode
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

private class Memory : Store {
    val map = mutableMapOf<String, String>()
    override fun get(key: String) = map[key]
    override fun set(key: String, value: String?) { if (value == null) map.remove(key) else map[key] = value }
    override fun clear() = map.clear()
}

@OptIn(ExperimentalTestApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w227dp-h227dp-small-notlong-round-watch-xhdpi-keyshidden-nonav", application = android.app.Application::class)
class GlanceTest {
    @get:Rule val ui = createComposeRule()
    private val calls = mutableListOf<String>()
    private var paused = false
    private var down = false
    private val summary = javaClass.getResource("/answers/watch.json")!!.readText()
    private val client = Client(MockEngine { r ->
        calls += r.method.value + " " + r.url.encodedPath
        if (down) error("no network")
        if (r.url.encodedPath.endsWith("/pause")) paused = true
        respond(if (paused) summary.replace("\"paused\": false", "\"paused\": true") else summary, HttpStatusCode.OK)
    }, Memory(), Memory(), "https://prospectra.example.com")

    private fun start(locale: String = "en") = ui.setContent { WatchTheme { Glance(client, Words(locale)) { true } } }
    private fun see(text: String) = ui.waitUntilAtLeastOneExists(hasText(text, substring = true), 8000)
    private fun shot(name: String) { ui.waitForIdle(); ui.onRoot().captureRoboImage("build/shots/$name.png") }
    private fun askToStop() {
        ui.onNode(hasScrollToNodeAction()).performScrollToNode(hasText("Stop everything"))
        ui.onNodeWithText("Stop everything").performClick()
        see("Only the phone or the web can start work again.")
    }

    @Test
    fun withoutAPhoneItSaysWhatToDo() {
        start()
        see("Open Prospectra on your phone")
        assertTrue(calls.isEmpty())
    }

    @Test
    fun aStopIsShownOnlyAfterTheServerConfirms() {
        client.adopt("https://prospectra.example.com", "narrow", "w1")
        start()
        see("to review")
        shot("watch")
        askToStop()
        shot("watch-confirm")
        assertFalse(calls.any { "pause" in it })
        ui.onAllNodes(hasClickAction()).filterToOne(hasContentDescription("Confirm", substring = true)).performClick()
        see("The server confirmed the stop.")
        assertTrue("POST /v1/watch/pause" in calls)
    }

    @Test
    fun anOfflineStopIsNeverClaimed() {
        client.adopt("https://prospectra.example.com", "narrow", "w1")
        start()
        see("to review")
        askToStop()
        down = true
        ui.onAllNodes(hasClickAction()).filterToOne(hasContentDescription("Confirm", substring = true)).performClick()
        see("Not stopped: the watch is offline. Use your phone.")
        ui.onNodeWithText("The server confirmed the stop.").assertDoesNotExist()
    }

    @Test
    fun theTileNeverHidesAStop() {
        val s = kotlinx.serialization.json.Json { ignoreUnknownKeys = true }.decodeFromString<id.lestari.prospectra.WatchSummary>(summary)
        assertEquals("Stopped", GlanceTile.lines(Words("en"), s.copy(paused = true)).first)
        assertEquals("Buka Prospectra", GlanceTile.lines(Words("id"), null).first)
    }
}
