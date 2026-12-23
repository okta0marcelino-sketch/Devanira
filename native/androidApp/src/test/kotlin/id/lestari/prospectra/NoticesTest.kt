package id.lestari.prospectra

import android.app.Application
import android.app.NotificationManager
import androidx.test.core.app.ApplicationProvider
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class)
class NoticesTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val shown get() = shadowOf(app.getSystemService(NotificationManager::class.java)).allNotifications

    @Test
    fun aNoticeIsShownOnceWithoutNamingACompany() = runBlocking {
        shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        val server = Fake()
        server.answers["GET /notifications"] = 200 to """{"items":[{"id":"1","kind":"draft_ready","data":{"company":"Rimba"},"read_at":null,"created_at":"2026-12-01T01:00:00Z"}],"unread":1}"""
        val g = graph(app, server.engine, Memory().apply { set("token", "x") }).apply { prefs.locale = "id"; prefs.lastNotice = "" }
        Notices.check(app, g)
        assertEquals(1, shown.size)
        assertEquals("Ada draf yang siap diperiksa", shown.single().extras.getString("android.title"))
        assertFalse(shown.single().extras.toString().contains("Rimba"))
        app.getSystemService(NotificationManager::class.java).cancelAll()
        Notices.check(app, g)
        assertTrue(shown.isEmpty())
    }

    @Test
    fun nothingIsAskedWithoutPermission() = runBlocking {
        val server = Fake()
        Notices.check(app, graph(app, server.engine, Memory().apply { set("token", "x") }))
        assertTrue(server.calls.isEmpty())
    }
}

class WordsInUseTest {
    /** Every sentence in the two applications exists in Indonesian. */
    @Test
    fun nothingIsLeftUntranslated() {
        val code = listOf("src/main", "../wearApp/src/main").flatMap { File(it).walk().filter { f -> f.extension == "kt" } }.joinToString("\n") { it.readText() }
        val sentences = Regex("\"((?:[A-Z“]|\\{n\\} |\\{name\\})[^\"$]*[a-z.!?}”][^\"$]*)\"").findAll(code).map { it.groupValues[1] }.toSet()
        val same = setOf("Prospectra", "English", "Bahasa Indonesia", "AndroidKeyStore", "AES/GCM/NoPadding", "USD", "SHA-256", "Demo")
        val id = Words("id")
        assertTrue("only ${sentences.size}", sentences.size > 120)
        assertEquals(emptyList<String>(), sentences.filter { it !in same && id(it) == it }.sorted())
    }
}
