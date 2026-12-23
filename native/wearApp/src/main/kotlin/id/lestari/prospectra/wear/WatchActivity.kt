package id.lestari.prospectra.wear

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.*
import androidx.wear.remote.interactions.RemoteActivityHelper
import id.lestari.prospectra.ApiError
import id.lestari.prospectra.Client
import id.lestari.prospectra.WatchSummary
import id.lestari.prospectra.Words
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import kotlinx.coroutines.guava.await
import kotlinx.coroutines.launch

class WatchActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = application as WearApp
        setContent {
            WatchTheme { Glance(app.client, app.words) { screen -> openOnPhone(screen) } }
        }
    }

    private suspend fun openOnPhone(screen: String) = runCatching {
        RemoteActivityHelper(this).startRemoteActivity(Intent(Intent.ACTION_VIEW, Uri.parse("prospectra://open/$screen")).addCategory(Intent.CATEGORY_BROWSABLE)).await()
    }.isSuccess
}

@Composable
fun WatchTheme(content: @Composable () -> Unit) = MaterialTheme(
    ColorScheme(
        primary = Color(0xFFA9CFC0), onPrimary = Color(0xFF10211B), primaryContainer = Color(0xFF193C33), onPrimaryContainer = Color(0xFFE4EDE9),
        secondary = Color(0xFFCEAF75), onSecondary = Color(0xFF151918), surfaceContainer = Color(0xFF1F2925), surfaceContainerLow = Color(0xFF18201D),
        onSurface = Color(0xFFEEECE5), onSurfaceVariant = Color(0xFFA9B4AF), error = Color(0xFFE5A9B5), onError = Color(0xFF2B1017),
        errorContainer = Color(0xFF713E49), onErrorContainer = Color.White, background = Color.Black, onBackground = Color(0xFFEEECE5),
    ),
    content = content,
)

fun shortTime(locale: String, iso: String): String = OffsetDateTime.parse(iso).atZoneSameInstant(ZoneId.systemDefault())
    .format(DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT).withLocale(Locale.forLanguageTag(if (locale == "id") "id-ID" else "en-GB")))

/** Everything the watch does: today at a glance, and a pause the server has to confirm. Never approve or send. */
@Composable
fun Glance(client: Client, t: Words, openOnPhone: suspend (String) -> Boolean) {
    var data by remember { mutableStateOf<WatchSummary?>(null) }
    var savedAt by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<ApiError?>(null) }
    var note by remember { mutableStateOf<String?>(null) }
    var asking by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    suspend fun read() {
        if (!client.signedIn) return
        try { client.watchSummary().let { data = it.data; savedAt = it.savedAt?.toString(); error = null } } catch (e: ApiError) { error = e; if (e.signedOut) data = null }
    }
    LifecycleResumeEffect(Unit) {
        val job = scope.launch { read() }
        onPauseOrDispose { job.cancel() }
    }

    val list = rememberTransformingLazyColumnState()
    AppScaffold {
        ScreenScaffold(list) { padding ->
            TransformingLazyColumn(Modifier.fillMaxSize(), list, padding, verticalArrangement = Arrangement.spacedBy(6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                val d = data
                item { ListHeader { Text(d?.workspace ?: "Prospectra", maxLines = 2, textAlign = TextAlign.Center) } }
                when {
                    !client.signedIn -> item { Center(t("Open Prospectra on your phone, then choose Watch under You.")) }
                    d == null && error != null -> {
                        item { Center(t(error!!.message!!)) }
                        item { FilledTonalButton({ scope.launch { read() } }, Modifier.fillMaxWidth()) { Text(t("Try again")) } }
                    }
                    d == null -> item { CircularProgressIndicator() }
                    else -> {
                        if (d.paused) item { Center(t("Everything is stopped. Agents and messages wait."), MaterialTheme.colorScheme.error) }
                        savedAt?.let { item { Center(t("You are offline. This is what you saw on {when}.", "when" to shortTime(t.locale, it))) } }
                        item { Row(t.count(d.toReview, "{n} draft to review", "{n} drafts to review")) { scope.launch { note = sent(t, openOnPhone("review")) } } }
                        item { Row(t.count(d.replies, "{n} reply to answer", "{n} replies to answer")) { scope.launch { note = sent(t, openOnPhone("inbox")) } } }
                        item { Center(d.meeting?.let { "${it.title}\n${shortTime(t.locale, it.startsAt)}" } ?: t("No meeting planned.")) }
                        item { Center(d.lastRun?.let { t("Agents last worked on {when}.", "when" to shortTime(t.locale, it)) } ?: t("No agent has worked yet."), MaterialTheme.colorScheme.onSurfaceVariant) }
                        if (d.canPause && !d.paused) item {
                            Button({ asking = true }, Modifier.fillMaxWidth(), enabled = !busy, colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.errorContainer, contentColor = MaterialTheme.colorScheme.onErrorContainer)) {
                                Text(t(if (busy) "Asking the server" else "Stop everything"))
                            }
                        }
                    }
                }
                note?.let { item { Center(it) } }
            }
        }
        AlertDialog(
            asking, { asking = false },
            confirmButton = {
                AlertDialogDefaults.ConfirmButton({
                    asking = false; busy = true
                    scope.launch {
                        // "Stopped" appears only after the server said so.
                        note = try { client.watchPause(); read(); t("The server confirmed the stop.") } catch (e: ApiError) { t(if (e.offline) "Not stopped: the watch is offline. Use your phone." else e.message!!) }
                        busy = false
                    }
                })
            },
            title = { Text(t("Stop everything"), textAlign = TextAlign.Center) },
            text = { Text(t("Only the phone or the web can start work again."), textAlign = TextAlign.Center) },
        )
    }
}

private fun sent(t: Words, ok: Boolean) = t(if (ok) "Opened on your phone." else "Your phone did not answer.")

@Composable
private fun Row(text: String, click: () -> Unit) = FilledTonalButton(click, Modifier.fillMaxWidth()) { Text(text) }

@Composable
private fun Center(text: String, color: Color = MaterialTheme.colorScheme.onSurface) =
    Text(text, Modifier.fillMaxWidth().padding(8.dp, 4.dp).semantics { liveRegion = LiveRegionMode.Polite }, color = color, textAlign = TextAlign.Center, style = MaterialTheme.typography.bodyMedium)
