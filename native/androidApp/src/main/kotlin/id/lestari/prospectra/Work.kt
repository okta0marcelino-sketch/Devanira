package id.lestari.prospectra

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.*
import androidx.compose.material3.adaptive.ExperimentalMaterial3AdaptiveApi
import androidx.compose.material3.adaptive.layout.AnimatedPane
import androidx.compose.material3.adaptive.layout.ListDetailPaneScaffoldRole
import androidx.compose.material3.adaptive.navigation.NavigableListDetailPaneScaffold
import androidx.compose.material3.adaptive.navigation.rememberListDetailPaneScaffoldNavigator
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import java.text.NumberFormat
import java.util.Locale
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** One column on a phone; the list beside the opened item on tablets and unfolded phones. */
@OptIn(ExperimentalMaterial3AdaptiveApi::class)
@Composable
fun ListDetail(empty: String, list: @Composable (open: (String) -> Unit) -> Unit, detail: @Composable (id: String, close: (() -> Unit)?) -> Unit) {
    val nav = rememberListDetailPaneScaffoldNavigator<String>()
    val scope = rememberCoroutineScope()
    val both = nav.scaffoldDirective.maxHorizontalPartitions > 1
    NavigableListDetailPaneScaffold(
        nav,
        listPane = { AnimatedPane { list { id -> scope.launch { nav.navigateTo(ListDetailPaneScaffoldRole.Detail, id) } } } },
        detailPane = {
            AnimatedPane {
                val id = nav.currentDestination?.contentKey
                if (id == null) Box(Modifier.padding(24.dp, 28.dp)) { Soft(empty) }
                else key(id) { detail(id, if (both) null else ({ scope.launch { nav.navigateBack() } })) }
            }
        },
    )
}

@Composable
fun Home(me: Me, space: Space, review: () -> Unit, open: (Tab) -> Unit) {
    val t = LocalWords.current
    val data = load { overview() }
    val usage = load { usage() }
    val act = act()
    var stopped by remember(space) { mutableStateOf(space.stopped) }
    var asking by rememberSaveable { mutableStateOf(false) }
    val first = me.name.substringBefore(' ')
    val waiting = data.data?.let { it.toReview + it.replies + it.unclear } ?: 0
    Screen(if (data.data == null) t("Home") else if (waiting > 0) t("{name}, {n} things wait for you.", "name" to first, "n" to waiting) else t("{name}, nothing waits for you.", "name" to first), data) { o ->
        item { Soft(o.lastRun?.let { t("Agents last worked on {when}.", "when" to moment(t.locale, it)) } ?: t("No agent has worked yet."), Modifier.offset(y = (-10).dp)) }
        if (stopped) item { Note(t("Everything is stopped. Agents and messages wait."), bad = true) }
        if (waiting > 0) item {
            Line()
            if (o.toReview > 0) Entry(t.count(o.toReview, "{n} draft to review", "{n} drafts to review"), null, review)
            if (o.replies > 0) Entry(t.count(o.replies, "{n} reply to answer", "{n} replies to answer"), null, { open(Tab.Inbox) })
            if (o.unclear > 0) Column(Modifier.padding(vertical = 12.dp)) { Text(t.count(o.unclear, "{n} email with an unclear outcome", "{n} emails with an unclear outcome")); Soft(t("Settle it in the web application.")) }
        }
        if (o.companies == 0) item { Empty(t("No companies yet"), t("Create an agent in the web application, or add a company there. The results appear here.")) }
        else {
            item { Section(t("Strongest open leads")); Line() }
            if (o.top.isEmpty()) item { Soft(t("No researched company is open right now."), Modifier.padding(top = 12.dp)) }
            items(o.top, { it.id }) { l -> Entry(l.name, t(bands[l.band] ?: l.band), { open(Tab.Discover) }, l.total.toString(), t("Score {n} of 100", "n" to l.total)) { if (l.demo) Demo(); StageTag(l.stage) } }
        }
        item {
            Section(t("Next meeting"))
            o.meeting?.let { Text(it.title, style = MaterialTheme.typography.titleMedium); Soft(moment(t.locale, it.startsAt)) } ?: Soft(t("None planned."))
        }
        usage.data?.let { u ->
            item {
                Section(t("This month"))
                val n = NumberFormat.getIntegerInstance(words(t.locale))
                val usd = NumberFormat.getCurrencyInstance(words(t.locale)).apply { currency = java.util.Currency.getInstance("USD") }
                Meter(t("Companies researched"), t("{used} of {limit}", "used" to n.format(u.research.used), "limit" to n.format(u.research.limit)), u.research.used.toFloat() / maxOf(1, u.research.limit))
                Meter(t("AI cost"), t("{used} of {limit}", "used" to usd.format(u.ai.used / 1e6), "limit" to usd.format(u.ai.limit / 1e6)), u.ai.used.toFloat() / maxOf(1, u.ai.limit))
            }
        }
        if (space.may("agents")) item {
            Section(t("Emergency stop"))
            Soft(t(if (stopped) "Work can start again. Messages that were taken back stay unsent." else "Stops every agent and takes back every message that has not left."), Modifier.padding(bottom = 12.dp))
            OutlinedButton({ asking = true }, enabled = !act.busy, colors = if (stopped) ButtonDefaults.outlinedButtonColors() else ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error)) { Text(t(if (stopped) "Allow work again" else "Stop everything")) }
        }
    }
    if (asking) Confirm(t(if (stopped) "Allow work again" else "Stop everything"), t(if (stopped) "Work can start again. Messages that were taken back stay unsent." else "Stops every agent and takes back every message that has not left."), t(if (stopped) "Allow work again" else "Stop everything"), { asking = false }) {
        val to = !stopped
        act(if (to) "Everything is stopped. Agents and messages wait." else "Work can start again. Messages that were taken back stay unsent.", { stopped = to }) { emergencyStop(to) }
    }
}

// ---- Drafts ----

@Composable
fun Review(space: Space, leave: () -> Unit) {
    val t = LocalWords.current
    BackHandler(onBack = leave)
    var turn by rememberSaveable { mutableIntStateOf(0) }
    ListDetail(t("Choose a draft to read it."), { open ->
        val data = load(turn) { drafts() }
        Screen(t("Drafts to review"), data, leave, t("Nothing is sent before a person has read and approved it, unless you choose otherwise.")) { page ->
            if (page.items.isEmpty()) item { Empty(t("No draft waits for you."), t("New drafts appear here when an agent has written them.")) }
            items(page.items, { it.id }) { d -> Entry(d.company, d.subject, { open(d.id) }) { if (d.demo) Demo(); Soft(moment(t.locale, d.createdAt)) } }
        }
    }) { id, close -> DraftScreen(id, space, close) { turn++ } }
}

@Composable
fun DraftScreen(id: String, space: Space, close: (() -> Unit)?, changed: () -> Unit) {
    val t = LocalWords.current
    val data = load(id) { draft(id) }
    val act = act()
    var editing by rememberSaveable { mutableStateOf(false) }
    var asking by rememberSaveable { mutableStateOf(false) }
    val reload: suspend () -> Unit = { data.run(); changed() }
    Screen(data.data?.company?.name ?: t("Draft"), data, close) { d ->
        item {
            Tags {
                if (d.company.demo) Demo()
                Tag(t(if (d.delivery == "sandbox") "Sandbox: reaches nobody" else "Real email"), if (d.delivery == "sandbox") LocalTones.current.warn else LocalTones.current.good)
                d.message?.let { Tag(t(deliveries[it.state] ?: it.state)) }
            }
            Spacer(Modifier.height(16.dp))
        }
        if (editing) item { Edit(d, act, { editing = false }) { editing = false; reload() } }
        else item {
            Paper {
                SelectionContainer {
                    Column {
                        Soft("${t("From")}  ${d.sender}")
                        Soft("${t("To")}  ${d.recipient}")
                        Text(d.subject, Modifier.padding(vertical = 14.dp), style = MaterialTheme.typography.titleMedium)
                        Text(d.body)
                        Soft(d.footer, Modifier.padding(top = 18.dp))
                    }
                }
            }
        }
        val blocked = d.policy.outcome == "BLOCK" && d.status == "pending"
        if (d.status == "pending" && !editing) item {
            Spacer(Modifier.height(18.dp))
            if (blocked) Note(t(d.policy.detail), bad = true) else if (d.policy.outcome == "DEFER") Note(t(d.policy.detail))
            d.warnings.forEach { Note(t("“{text}” sounds like a promise you may have to prove.", "text" to it)) }
            if (space.may("approve")) {
                // What was read on this screen is what gets approved; the server refuses any other version.
                Button({ asking = true }, Modifier.fillMaxWidth().heightIn(min = 52.dp), enabled = !act.busy && !blocked && data.savedAt == null) { Text(t("Approve and send")) }
                Row(Modifier.padding(top = 8.dp), Arrangement.spacedBy(8.dp)) {
                    if (space.may("draft")) OutlinedButton({ editing = true }, Modifier.weight(1f), enabled = !act.busy) { Text(t("Edit")) }
                    OutlinedButton({ act("Rejected.", reload) { reject(d.id) } }, Modifier.weight(1f), enabled = !act.busy) { Text(t("Reject")) }
                }
            } else Soft(t("Your role cannot approve emails."))
        } else if (!editing) item { d.message?.notBefore?.takeIf { d.message!!.state == "RESERVED" }?.let { Soft(t("Leaves on {when}, in the recipient's working hours.", "when" to moment(t.locale, it)), Modifier.padding(top = 16.dp)) } }
        if (d.facts.isNotEmpty()) {
            item { Section(t("Every statement about the company, and where it comes from.")) }
            items(d.facts) { f -> Column(Modifier.padding(vertical = 8.dp)) { Text(t(f.text)); Tags { Tag(t(levels[f.level] ?: f.level)) } } }
        }
        item {
            Section(t("Rules at this moment"))
            d.policy.checks.filter { !it.ok }.forEach { Text("✕  " + t(checks[it.name] ?: it.name), color = MaterialTheme.colorScheme.error) }
            Soft(t("{n} of {m} checks pass.", "n" to d.policy.checks.count { it.ok }, "m" to d.policy.checks.size))
        }
        if (asking) item {
            Confirm(t("Approve and send"), t("To {address}. The rules are checked once more right before it leaves.", "address" to d.recipient) + if (d.delivery == "sandbox") " " + t("Sandbox: reaches nobody") + "." else "", t("Approve and send"), { asking = false }) {
                act("Approved. It leaves when the rules allow it.", reload) { approveAndSend(d.id, d.version) }
            }
        }
    }
}

@Composable
private fun Edit(d: DraftDetail, act: Act, cancel: () -> Unit, done: suspend () -> Unit) {
    val t = LocalWords.current
    var subject by rememberSaveable { mutableStateOf(d.subject) }
    var body by rememberSaveable { mutableStateOf(d.body) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Field(t("Subject"), subject, { subject = it })
        Field(t("Message"), body, { body = it }, lines = 10, help = t("Your address and the opt-out link are added below the message."))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button({ act("Saved. It needs approval again.", done) { editDraft(d.id, d.version, subject, body) } }, enabled = !act.busy) { Text(t("Save")) }
            TextButton(cancel) { Text(t("Cancel")) }
        }
    }
}

// ---- Companies ----

@Composable
fun rememberIndustries(): Map<String, String> {
    val t = LocalWords.current
    return load(t.locale) { Loaded(industries(t.locale)) }.data.orEmpty()
}

fun place(t: Words, country: String?, industry: String?, names: Map<String, String>, domain: String? = null) = listOfNotNull(
    industry?.let { names[it] },
    country?.let { if (it == "ZZ") t("Demo country") else Locale.Builder().setRegion(it).build().getDisplayCountry(words(t.locale)) }, domain,
).joinToString(" · ")

@Composable
fun Discover(space: Space) {
    val t = LocalWords.current
    val names = rememberIndustries()
    var search by rememberSaveable { mutableStateOf("") }
    var turn by rememberSaveable { mutableIntStateOf(0) }
    ListDetail(t("Choose a company to see what we know."), { open ->
        var asked by rememberSaveable { mutableStateOf(search) }
        LaunchedEffect(search) { delay(350); asked = search }
        val data = load(asked, turn) { leads(asked) }
        val client = LocalGraph.current.client
        val more = remember(data.data) { mutableStateListOf<Lead>() }
        var next by remember(data.data) { mutableStateOf(data.data?.next) }
        val act = act()
        Screen(t("Discover"), data, intro = t("Companies your agents found, strongest first. Each one shows where its facts come from.")) { page ->
            item { Field(t("Name or website"), search, { search = it }, Modifier.padding(bottom = 12.dp)) }
            if (page.items.isEmpty()) item { Empty(t("Nothing found"), t(if (asked.isBlank()) "Create an agent in the web application, or add a company there. The results appear here." else "Try a shorter word.")) }
            items(page.items + more, { it.id }) { l ->
                Entry(l.name, place(t, l.country, l.industry, names, l.domain), { open(l.id) }, l.score?.toString() ?: "–", l.score?.let { t("Score {n} of 100", "n" to it) } ?: t("Not scored yet.")) { if (l.demo) Demo(); StageTag(l.stage) }
            }
            next?.let { cursor -> item { OutlinedButton({ act { client.leads(asked, cursor).data.let { more += it.items; next = it.next } } }, Modifier.padding(top = 16.dp), enabled = !act.busy) { Text(t("Show more")) } } }
        }
    }) { id, close -> Company(id, space, names, close) { turn++ } }
}

@Composable
fun Company(id: String, space: Space, names: Map<String, String>, close: (() -> Unit)?, changed: () -> Unit) {
    val t = LocalWords.current
    val data = load(id) { lead(id) }
    val act = act()
    LaunchedEffect(data.data?.researching) { while (data.data?.researching == true) { delay(4000); data.run() } }
    Screen(data.data?.name ?: t("Company"), data, close) { l ->
        item {
            Soft(place(t, l.country, l.industry, names, l.domain), Modifier.offset(y = (-10).dp))
            Tags { if (l.demo) Demo(); StageTag(l.stage) }
            if (l.summary.isNotBlank()) Text(l.summary, Modifier.padding(top = 14.dp))
            Row(Modifier.padding(top = 16.dp), Arrangement.spacedBy(8.dp)) {
                if (space.may("crm")) OutlinedButton({ act(if (l.saved) "Removed from saved." else "Saved.", { data.run(); changed() }) { save(id, !l.saved) } }, enabled = !act.busy) { Text(t(if (l.saved) "Saved" else "Save")) }
                if (space.may("research")) OutlinedButton({ act("Research is running.", { data.run() }) { research(id) } }, enabled = !act.busy && !l.researching) { Text(t(if (l.researching) "Research is running." else if (l.score == null) "Research now" else "Research again")) }
            }
        }
        l.score?.let { s ->
            item {
                Section(t("Score"))
                Text(t("{n} of 100", "n" to s.total) + ", " + t(bands[s.band] ?: s.band), style = MaterialTheme.typography.titleMedium)
                Soft(t("The score orders your work. It never allows an email by itself."), Modifier.padding(bottom = 12.dp))
                s.parts.forEach { Meter(t(parts[it.part] ?: it.part), t("{used} of {limit}", "used" to it.points, "limit" to it.weight), it.points.toFloat() / maxOf(1, it.weight)) }
            }
        }
        findings(t, l)
        if (l.contacts.isNotEmpty()) item { Section(t("Business contact")); l.contacts.forEach { Text(it.value) } }
        if (l.drafts.isNotEmpty()) item { Section(t("Drafts")); l.drafts.forEach { Text(it.subject); Soft(t(draftStates[it.status] ?: it.status), Modifier.padding(bottom = 8.dp)) } }
    }
}

val draftStates = mapOf("pending" to "To review", "approved" to "Approved", "rejected" to "Rejected", "sent" to "Sent")

private fun LazyListScope.findings(t: Words, l: LeadDetail) {
    item { Section(t("What we know")); Soft(t("Confirmed and observed findings link to their source. Unknown means we did not see it, not that it does not exist.")) }
    items(l.signals, { it.id }) { s ->
        Column(Modifier.padding(vertical = 12.dp)) {
            Text(s.title(t), style = MaterialTheme.typography.titleMedium)
            if (s.explain(t).isNotBlank()) Text(s.explain(t), style = MaterialTheme.typography.bodyMedium)
            Tags { Tag(t(levels[s.level] ?: s.level)) }
            l.sources.firstOrNull { it.id == s.sourceId }?.let { Soft("${it.url}, ${t("read {date}", "date" to moment(t.locale, it.fetchedAt))}", Modifier.padding(top = 6.dp)) }
        }
        Line()
    }
    if (l.signals.isEmpty()) item { Soft(t("Not researched yet."), Modifier.padding(top = 12.dp)) }
}

// ---- Agents ----

@Composable
fun Agents(space: Space) {
    val t = LocalWords.current
    var turn by rememberSaveable { mutableIntStateOf(0) }
    ListDetail(t("Choose an agent to see its work."), { open ->
        val data = load(turn) { agents() }
        Screen(t("Agents"), data) { page ->
            if (page.items.isEmpty()) item { Empty(t("No agents yet"), t("Create an agent in the web application, or add a company there. The results appear here.")) }
            items(page.items, { it.id }) { a -> Entry(a.name, a.lastRun?.let { t("Last run {when}", "when" to moment(t.locale, it.createdAt)) } ?: t("Has not run yet"), { open(a.id) }) { AgentTag(a.status) } }
        }
    }) { id, close -> AgentScreen(id, space, close) { turn++ } }
}

@Composable
private fun AgentTag(status: String) = Tag(LocalWords.current(mapOf("active" to "Active", "paused" to "Paused", "draft" to "Preparation")[status] ?: status), if (status == "active") LocalTones.current.good else LocalTones.current.neutral)

@Composable
fun AgentScreen(id: String, space: Space, close: (() -> Unit)?, changed: () -> Unit) {
    val t = LocalWords.current
    val data = load(id) { agent(id) }
    val act = act()
    val working = data.data?.runs?.firstOrNull()?.state in listOf("QUEUED", "RUNNING")
    LaunchedEffect(working) { while (working) { delay(4000); data.run() } }
    Screen(data.data?.name ?: t("Agent"), data, close) { a ->
        item {
            Tags { AgentTag(a.status) }
            if (a.goal.isNotBlank()) Text(a.goal, Modifier.padding(top = 14.dp))
            a.at?.takeIf { a.status == "active" }?.let { Soft(t("Active. It runs every day at {at}.", "at" to it), Modifier.padding(top = 8.dp)) }
            if (space.may("agents")) Row(Modifier.padding(top = 16.dp), Arrangement.spacedBy(8.dp)) {
                Button({ act("The agent has started.", { data.run(); changed() }) { runAgent(id) } }, enabled = !act.busy && !working) { Text(t(if (working) "Working" else "Run now")) }
                val active = a.status == "active"
                OutlinedButton({ act(if (active) "Paused. Waiting steps were cancelled." else "Activated.", { data.run(); changed() }) { setAgent(id, !active) } }, enabled = !act.busy) { Text(t(if (active) "Pause" else "Activate")) }
            }
        }
        item { Section(t("Runs")); if (a.runs.isEmpty()) Soft(t("Has not run yet")) }
        items(a.runs, { it.id }) { r ->
            Column(Modifier.padding(vertical = 12.dp)) {
                Text(moment(t.locale, r.createdAt), style = MaterialTheme.typography.titleMedium)
                Tags { Tag(t(runStates[r.state] ?: r.state), if (r.state == "SUCCEEDED") LocalTones.current.good else if (r.state == "FAILED") LocalTones.current.bad else LocalTones.current.neutral); if (r.test) Tag(t("Test run")) }
                Soft(r.counts.tasks.entries.joinToString(" · ") { "${t(runStates[it.key] ?: it.key)} ${it.value}" }, Modifier.padding(top = 6.dp))
            }
            Line()
        }
    }
}

// ---- Inbox ----

@Composable
fun InboxScreen(space: Space) {
    val t = LocalWords.current
    var turn by rememberSaveable { mutableIntStateOf(0) }
    ListDetail(t("Choose a reply to read it."), { open ->
        var waiting by rememberSaveable { mutableStateOf(true) }
        val data = load(turn, waiting) { inbox(waiting) }
        Screen(t("Inbox"), data, intro = t("Replies, sorted by what the person wants.")) { page ->
            item {
                SingleChoiceSegmentedButtonRow(Modifier.padding(bottom = 12.dp)) {
                    listOf(true to "Waiting", false to "Handled").forEachIndexed { i, (v, name) -> SegmentedButton(waiting == v, { waiting = v }, SegmentedButtonDefaults.itemShape(i, 2)) { Text(t(name)) } }
                }
            }
            if (page.items.isEmpty()) item { Empty(t(if (waiting) "No reply waits for you" else "Nothing here."), t("Answers to your emails appear here.")) }
            items(page.items, { it.id }) { m -> Entry(m.company ?: m.address, m.subject, { open(m.id) }) { if (m.demo) Demo(); m.category?.let { Tag(t(categories[it] ?: it), if (it == "unsubscribe" || it == "bounce") LocalTones.current.bad else LocalTones.current.good) }; Soft(moment(t.locale, m.createdAt)) } }
        }
    }) { id, close -> Reply(id, space, close) { turn++ } }
}

@Composable
fun Reply(id: String, space: Space, close: (() -> Unit)?, changed: () -> Unit) {
    val t = LocalWords.current
    val data = load(id) { conversation(id) }
    val act = act()
    val clipboard = androidx.compose.ui.platform.LocalClipboard.current
    Screen(data.data?.company?.name ?: t("Reply"), data, close) { c ->
        item { Tags { if (c.company.demo) Demo(); c.message.category?.let { Tag(t(categories[it] ?: it)) } } }
        if (c.message.category == "unsubscribe") item { Spacer(Modifier.height(16.dp)); Note(t("The address is blocked for good and every waiting message was taken back.")) }
        c.message.suggestion?.takeIf { it.isNotBlank() }?.let { s ->
            item {
                Section(t("Suggested answer"))
                Paper { SelectionContainer { Text(s) } }
                Soft(t("Prospectra does not send answers. Copy it into your own mail program."), Modifier.padding(vertical = 8.dp))
                OutlinedButton({ act("Copied.") { clipboard.setClipEntry(androidx.compose.ui.platform.ClipEntry(android.content.ClipData.newPlainText("Prospectra", s))) } }) { Text(t("Copy")) }
            }
        }
        item { Section(t("Conversation")) }
        items(c.thread, { it.id }) { m ->
            Column(Modifier.padding(vertical = 14.dp)) {
                Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) { Text(if (m.direction == "in") m.address else t("You"), Modifier.weight(1f), style = MaterialTheme.typography.titleSmall); Soft(moment(t.locale, m.createdAt)) }
                Text(m.subject, Modifier.padding(vertical = 6.dp), style = MaterialTheme.typography.titleMedium)
                SelectionContainer { Text(m.body) }
            }
            Line()
        }
        if (space.may("crm") && c.message.handledAt == null) item { Button({ act("Marked as handled.", { data.run(); changed() }) { handled(id) } }, Modifier.padding(top = 18.dp), enabled = !act.busy) { Text(t("Mark as handled")) } }
    }
}
