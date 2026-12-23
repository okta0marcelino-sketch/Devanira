package id.lestari.prospectra

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

val LocalGraph = staticCompositionLocalOf<Graph> { error("no graph") }
val LocalSay = staticCompositionLocalOf<(String) -> Unit> { {} }
/** Called when the server ended the session. */
val LocalSignedOut = staticCompositionLocalOf<() -> Unit> { {} }

fun words(locale: String): Locale = Locale.forLanguageTag(if (locale == "id") "id-ID" else "en-GB")
fun moment(locale: String, iso: String): String = OffsetDateTime.parse(iso).atZoneSameInstant(ZoneId.systemDefault())
    .format(DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT).withLocale(words(locale)))

/** One answer of the server with every state a screen has to show. */
class Load<T>(private val fetch: suspend () -> Loaded<T>) {
    var data by mutableStateOf<T?>(null)
    var savedAt by mutableStateOf<String?>(null)
    var error by mutableStateOf<ApiError?>(null)
    var busy by mutableStateOf(false)

    suspend fun run() {
        busy = true
        try {
            val r = fetch()
            data = r.data
            savedAt = r.savedAt?.toString()
            error = null
        } catch (e: ApiError) {
            error = e
        } finally {
            busy = false
        }
    }
}

@Composable
fun <T> load(vararg keys: Any?, fetch: suspend Client.() -> Loaded<T>): Load<T> {
    val client = LocalGraph.current.client
    val signedOut = LocalSignedOut.current
    val l = remember(client.workspace, *keys) { Load { client.fetch() } }
    LaunchedEffect(l) { l.run() }
    LaunchedEffect(l.error) { if (l.error?.signedOut == true) signedOut() }
    return l
}

/** Runs one change at a time and tells the person what came of it. */
class Act(private val graph: Graph, private val say: (String) -> Unit, private val signedOut: () -> Unit) {
    var busy by mutableStateOf(false)
    operator fun invoke(done: String? = null, after: suspend () -> Unit = {}, work: suspend Client.() -> Unit) {
        if (busy) return
        busy = true
        val session = graph.client.signedIn // a wrong password also answers 401
        graph.scope.launch {
            try {
                graph.client.work()
                done?.let(say)
                after()
            } catch (e: ApiError) {
                if (e.signedOut && session) signedOut() else say(e.message!!)
            } catch (e: CancellationException) {
                throw e
            } finally {
                busy = false
            }
        }
    }
}

@Composable
fun act(): Act {
    val graph = LocalGraph.current
    val t = LocalWords.current
    val say = LocalSay.current
    val out = LocalSignedOut.current
    return remember(graph, t) { Act(graph, { say(t(it)) }, out) }
}

/** A scrolling page: title, state of the data, then [content]. */
@Composable
fun <T> Screen(title: String, load: Load<T>, back: (() -> Unit)? = null, intro: String? = null, content: LazyListScope.(T) -> Unit) {
    val t = LocalWords.current
    val scope = rememberCoroutineScope()
    PullToRefreshBox(load.busy && load.data != null, { scope.launch { load.run() } }, Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().widthIn(max = 760.dp), contentPadding = PaddingValues(20.dp, 8.dp, 20.dp, 48.dp)) {
            item { Head(title, back, intro) }
            load.savedAt?.let { item { Note(t("You are offline. This is what you saw on {when}.", "when" to moment(t.locale, it))) } }
            val data = load.data
            val error = load.error
            when {
                data != null -> {
                    if (error != null) item { Note(t(error.message!!), bad = true) }
                    content(data)
                }
                error != null -> item { Failure(error) { scope.launch { load.run() } } }
                else -> item { Waiting() }
            }
        }
    }
}

@Composable
fun Head(title: String, back: (() -> Unit)? = null, intro: String? = null) {
    val t = LocalWords.current
    Column(Modifier.padding(bottom = 20.dp)) {
        if (back != null) TextButton(back, Modifier.offset(x = (-12).dp)) { Icon(painterResource(R.drawable.back), null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp)); Text(t("Back")) }
        else Spacer(Modifier.height(12.dp))
        Text(title, Modifier.semantics { heading() }, style = MaterialTheme.typography.headlineLarge)
        if (intro != null) Text(intro, Modifier.padding(top = 8.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

// The web's square-shouldered buttons in place of Material's pills.
@Composable
fun Button(click: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, content: @Composable RowScope.() -> Unit) =
    androidx.compose.material3.Button(click, modifier, enabled, MaterialTheme.shapes.medium, content = content)

@Composable
fun OutlinedButton(click: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, colors: ButtonColors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.onSurface), content: @Composable RowScope.() -> Unit) =
    androidx.compose.material3.OutlinedButton(click, modifier, enabled, MaterialTheme.shapes.medium, colors, border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outline), content = content)

@Composable
fun Section(title: String) = Text(title, Modifier.padding(top = 32.dp, bottom = 10.dp).semantics { heading() }, style = MaterialTheme.typography.titleLarge)

@Composable
fun Soft(text: String, modifier: Modifier = Modifier) = Text(text, modifier, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)

@Composable
fun Line() = HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

@Composable
fun Waiting() {
    val t = LocalWords.current
    val name = t("Loading")
    Column(Modifier.semantics { contentDescription = name }, Arrangement.spacedBy(14.dp)) {
        repeat(5) { Box(Modifier.fillMaxWidth(if (it % 2 == 0) 1f else 0.7f).height(20.dp).clip(MaterialTheme.shapes.small).background(MaterialTheme.colorScheme.surfaceContainerHighest)) }
    }
}

@Composable
fun Failure(error: ApiError, retry: () -> Unit) {
    val t = LocalWords.current
    val title = when { error.offline -> "You are offline"; error.status == 403 -> "You have no access to this"; error.status == 404 -> "This is not here"; else -> "This did not load" }
    Column(Modifier.semantics { liveRegion = LiveRegionMode.Polite }, Arrangement.spacedBy(12.dp)) {
        Text(t(title), style = MaterialTheme.typography.titleLarge)
        Soft(t(if (error.offline) "Nothing is saved for this screen yet. Connect and try again." else error.message!!))
        OutlinedButton(retry) { Text(t("Try again")) }
    }
}

@Composable
fun Empty(title: String, text: String) = Column(Modifier.padding(vertical = 16.dp), Arrangement.spacedBy(8.dp)) {
    Text(title, style = MaterialTheme.typography.titleLarge)
    Soft(text)
}

/** A sentence that needs attention, with the champagne rule from the web. */
@Composable
fun Note(text: String, bad: Boolean = false) = Row(Modifier.padding(bottom = 16.dp).height(IntrinsicSize.Min)) {
    Box(Modifier.width(2.dp).fillMaxHeight().background(if (bad) MaterialTheme.colorScheme.error else LocalTones.current.gold))
    Text(text, Modifier.padding(start = 14.dp, top = 4.dp, bottom = 4.dp), style = MaterialTheme.typography.bodyMedium, color = if (bad) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
fun Tag(text: String, tone: Pair<Color, Color> = LocalTones.current.neutral) =
    Text(text, Modifier.clip(MaterialTheme.shapes.small).background(tone.first).padding(7.dp, 3.dp), color = tone.second, style = MaterialTheme.typography.labelMedium)

@Composable
fun Demo() = Tag(LocalWords.current("Demo"), LocalTones.current.warn)

@Composable
fun StageTag(stage: String) {
    val tones = LocalTones.current
    val tone = when (stage) {
        "OPTED_OUT", "BOUNCED", "POLICY_BLOCKED", "LOST" -> tones.bad
        "NEEDS_REVIEW", "BUDGET_PAUSED", "DRAFTED", "REPLIED" -> tones.warn
        "WON", "APPROVED", "CONTACTED", "MEETING" -> tones.good
        else -> tones.neutral
    }
    Tag(LocalWords.current(stages[stage] ?: stage), tone)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Tags(content: @Composable () -> Unit) = FlowRow(Modifier.padding(top = 6.dp), Arrangement.spacedBy(6.dp), Arrangement.spacedBy(6.dp)) { content() }

/** A list row that opens something. */
@Composable
fun Entry(title: String, subtitle: String?, onClick: () -> Unit, lead: String? = null, leadName: String? = null, tags: (@Composable () -> Unit)? = null) {
    Row(Modifier.fillMaxWidth().clickable(onClick = onClick).heightIn(min = 64.dp).padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        if (lead != null) Text(lead, Modifier.width(48.dp).semantics { leadName?.let { contentDescription = it } }, style = MaterialTheme.typography.titleLarge)
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (!subtitle.isNullOrBlank()) Soft(subtitle)
            tags?.let { Tags(it) }
        }
    }
    Line()
}

@Composable
fun Fact(name: String, value: String) = Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), Arrangement.spacedBy(16.dp)) {
    Soft(name, Modifier.weight(0.4f))
    Text(value, Modifier.weight(0.6f), style = MaterialTheme.typography.bodyMedium)
}

@Composable
fun Meter(name: String, used: String, share: Float) = Column(Modifier.padding(bottom = 14.dp)) {
    Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) { Text(name, style = MaterialTheme.typography.bodyMedium); Soft(used) }
    LinearProgressIndicator({ share.coerceIn(0f, 1f) }, Modifier.padding(top = 6.dp).fillMaxWidth(), trackColor = MaterialTheme.colorScheme.surfaceContainerHighest, drawStopIndicator = {})
}

@Composable
fun Paper(content: @Composable ColumnScope.() -> Unit) =
    Column(Modifier.fillMaxWidth().clip(MaterialTheme.shapes.large).background(MaterialTheme.colorScheme.surfaceContainerLowest).border(1.dp, MaterialTheme.colorScheme.outlineVariant, MaterialTheme.shapes.large).padding(18.dp), content = content)

/** Asks once more before something that stops work or cannot be undone. */
@Composable
fun Confirm(title: String, text: String, action: String, close: () -> Unit, run: () -> Unit) {
    val t = LocalWords.current
    AlertDialog(close, { TextButton({ close(); run() }) { Text(action) } }, dismissButton = { TextButton(close) { Text(t("Cancel")) } }, title = { Text(title, style = MaterialTheme.typography.titleLarge) }, text = { Text(text) })
}

@Composable
fun Field(name: String, value: String, change: (String) -> Unit, modifier: Modifier = Modifier, secret: Boolean = false, email: Boolean = false, lines: Int = 1, help: String? = null) = OutlinedTextField(
    value, change, modifier.fillMaxWidth(), label = { Text(name) }, singleLine = lines == 1, minLines = lines,
    supportingText = help?.let { { Text(it) } },
    visualTransformation = if (secret) androidx.compose.ui.text.input.PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(
        keyboardType = when { secret -> androidx.compose.ui.text.input.KeyboardType.Password; email -> androidx.compose.ui.text.input.KeyboardType.Email; else -> androidx.compose.ui.text.input.KeyboardType.Text },
    ),
)
