package id.lestari.prospectra

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.unit.dp
import com.google.android.gms.common.api.ApiException

@Composable
fun SignIn(done: () -> Unit) {
    val t = LocalWords.current
    val graph = LocalGraph.current
    val act = act()
    val links = LocalUriHandler.current
    var mode by rememberSaveable { mutableStateOf("in") }
    var name by rememberSaveable { mutableStateOf("") }
    var email by rememberSaveable { mutableStateOf("") }
    // Not kept with the screen's saved state, which Android may write to disk.
    var password by remember { mutableStateOf("") }
    var server by rememberSaveable { mutableStateOf(graph.client.origin.removePrefix("https://")) }
    var other by rememberSaveable { mutableStateOf(false) }
    var sent by rememberSaveable { mutableStateOf<String?>(null) }
    var wrong by rememberSaveable { mutableStateOf(false) }
    // Without an answer the button stays; the server decides again anyway.
    val signup by produceState(true, sent, other) { value = try { graph.client.config().signupOpen } catch (_: ApiError) { true } }
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(24.dp), Arrangement.Center, Alignment.CenterHorizontally) {
        Column(Modifier.widthIn(max = 420.dp), Arrangement.spacedBy(12.dp)) {
            Text("Prospectra", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.primary)
            if (sent != null) {
                Head(t("Check your email"), intro = t(sent!!))
                OutlinedButton({ sent = null; mode = "in" }) { Text(t("Sign in")) }
                return@Column
            }
            Head(t(when (mode) { "new" -> "Create an account"; "forgot" -> "Forgot your password?"; else -> "Sign in" }))
            if (mode == "new") Field(t("Your name"), name, { name = it }, Modifier.semantics { contentType = ContentType.PersonFullName })
            Field(t("Email address"), email, { email = it }, Modifier.semantics { contentType = ContentType.Username + ContentType.EmailAddress }, email = true)
            if (mode != "forgot") Field(t("Password"), password, { password = it }, Modifier.semantics { contentType = if (mode == "new") ContentType.NewPassword else ContentType.Password }, secret = true, help = if (mode == "new") t("At least 10 characters") else null)
            if (other) Field(t("Server address"), server, { server = it; wrong = false }, help = if (wrong) t("Use an address like prospectra.example.com.") else null)
            Button({
                if (!graph.client.connect(server)) { other = true; wrong = true } else when (mode) {
                    "new" -> act(null, { sent = "We sent a link to confirm your address. It works for 24 hours." }) { register(name, email, password, t.locale) }
                    "forgot" -> act(null, { sent = "If this address has an account, a link to choose a new password is on its way." }) { forgotPassword(email) }
                    else -> act(null, done) { signIn(email, password, Build.MODEL); try { me() } catch (e: ApiError) { if (!e.offline) throw e } }
                }
            }, Modifier.fillMaxWidth().heightIn(min = 52.dp), enabled = !act.busy && email.isNotBlank()) { Text(t(when (mode) { "new" -> "Create an account"; "forgot" -> "Send a link"; else -> "Sign in" })) }
            if (mode == "in") {
                TextButton({ mode = "forgot" }) { Text(t("Forgot your password?")) }
                if (signup) TextButton({ mode = "new" }) { Text(t("Create an account")) } else Soft(t("New accounts are by invitation only."), Modifier.padding(12.dp, 8.dp))
            } else TextButton({ mode = "in" }) { Text(t("I already have an account")) }
            if (!other) TextButton({ other = true }) { Text(t("Server address") + ": " + server) }
            TextButton({ links.openUri(graph.client.origin + "/privacy") }) { Text(t("Privacy")) }
        }
    }
}

@Composable
fun You(me: Me, space: Space, look: Appearance, choose: (String) -> Unit) {
    val t = LocalWords.current
    val graph = LocalGraph.current
    val context = LocalContext.current
    val links = LocalUriHandler.current
    val out = LocalSignedOut.current
    val say = LocalSay.current
    val act = act()
    val notices = load { notices() }
    var asking by rememberSaveable { mutableStateOf<String?>(null) }
    var allowed by remember { mutableStateOf(Notices.allowed(context)) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed = it }
    var watch by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) { watch = Watch.name(context) }
    Screen(me.name, notices, intro = me.email) { n ->
        item {
            Section(t("Notifications"))
            if (!allowed) {
                Soft(t("Your phone tells you about new drafts and replies within about 15 minutes."), Modifier.padding(bottom = 10.dp))
                OutlinedButton({
                    if (Build.VERSION.SDK_INT >= 33) ask.launch(Manifest.permission.POST_NOTIFICATIONS)
                    else context.startActivity(android.content.Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, context.packageName))
                }) { Text(t("Turn on notifications")) }
            }
            if (n.items.isEmpty()) Soft(t("Nothing yet."))
            n.items.take(8).forEach { Column(Modifier.padding(vertical = 8.dp)) { Text(t(events[it.kind] ?: it.kind), style = if (it.readAt == null) MaterialTheme.typography.titleMedium else MaterialTheme.typography.bodyLarge); Soft(moment(t.locale, it.createdAt)) } }
            if (n.unread > 0) TextButton({ act(null, { notices.run() }) { readNotices() } }, Modifier.offset(x = (-12).dp)) { Text(t("Mark all as read")) }
        }
        if (me.workspaces.size > 1) item { Section(t("Workspace")); Choice(me.workspaces.map { it.id to it.name }, space.id, choose) }
        item { Section(t("Language")); Choice(listOf("en" to "English", "id" to "Bahasa Indonesia"), look.locale) { look.setLocale(it); act { saveLocale(it) } } }
        item { Section(t("Colours")); Choice(listOf("system" to t("Like the device"), "light" to t("Light"), "dark" to t("Dark")), look.theme, look.setTheme) }
        watch?.let { name ->
            item {
                Section(t("Watch"))
                Soft(t("{name} can show today's summary and stop the agents. It can never approve or send.", "name" to name), Modifier.padding(bottom = 10.dp))
                OutlinedButton({
                    act("The watch is connected.") { try { Watch.connect(context, graph, name) } catch (_: ApiException) { throw ApiError(-1, "watch", "The watch did not answer. Open Prospectra on it and try again.") } }
                }, enabled = !act.busy) { Text(t("Connect the watch")) }
            }
        }
        item {
            Section(t("Account"))
            Fact(t("Role"), t(roles[space.role] ?: space.role))
            Fact(t("Plan"), space.plan.replaceFirstChar { it.uppercase() })
            Row(Modifier.padding(top = 8.dp), Arrangement.spacedBy(8.dp)) {
                OutlinedButton({ links.openUri(graph.client.origin + "/privacy") }) { Text(t("Privacy")) }
                OutlinedButton({ act(null, out) { signOut() } }, enabled = !act.busy) { Text(t("Sign out")) }
            }
            TextButton({ asking = "delete" }, Modifier.padding(top = 8.dp).offset(x = (-12).dp), colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error)) { Text(t("Delete account")) }
            Soft("Prospectra ${BuildConfig.VERSION_NAME}")
        }
    }
    if (asking != null) Confirm(t("Delete your account"), t("Your account and its sessions are removed for good. Workspaces you own alone must be deleted in the web application first."), t("Delete account"), { asking = null }) { act(null, out) { deleteAccount() } }
}

@Composable
private fun Choice(options: List<Pair<String, String>>, chosen: String, choose: (String) -> Unit) = Column(Modifier.selectableGroup()) {
    options.forEach { (key, name) ->
        Row(Modifier.fillMaxWidth().selectable(chosen == key, role = Role.RadioButton) { choose(key) }.heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
            RadioButton(chosen == key, null)
            Text(name, Modifier.padding(start = 12.dp))
        }
    }
}
