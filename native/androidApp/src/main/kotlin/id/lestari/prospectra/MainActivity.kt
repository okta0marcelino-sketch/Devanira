package id.lestari.prospectra

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteDefaults
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffold
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private val opened = MutableStateFlow<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (savedInstanceState == null) onNewIntent(intent)
        val graph = (application as App).graph
        setContent { Root(graph, opened) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // Any application can send this, so it only ever chooses one of our screens.
        intent.data?.takeIf { it.scheme == "prospectra" }?.lastPathSegment?.let { opened.value = it }
    }
}

enum class Tab(val key: String, val label: String, val icon: Int) {
    Home("home", "Home", R.drawable.home), Discover("discover", "Discover", R.drawable.discover), Agents("agents", "Agents", R.drawable.agents),
    Inbox("inbox", "Inbox", R.drawable.inbox), You("you", "You", R.drawable.you),
}

@Composable
fun Root(graph: Graph, opened: MutableStateFlow<String?> = MutableStateFlow(null)) {
    var locale by remember { mutableStateOf(graph.prefs.locale) }
    var theme by remember { mutableStateOf(graph.prefs.theme) }
    var signedIn by remember { mutableStateOf(graph.client.signedIn) }
    var workspace by remember { mutableStateOf(graph.client.workspace) }
    val bar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    ProspectraTheme(theme, locale) {
        CompositionLocalProvider(LocalGraph provides graph, LocalSay provides { scope.launch { bar.currentSnackbarData?.dismiss(); bar.showSnackbar(it) } }, LocalSignedOut provides { signedIn = false }) {
            Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                Box {
                    if (!signedIn) SignIn { workspace = graph.client.workspace; signedIn = true }
                    // A new workspace starts with clean screens, so nothing of the old one stays visible.
                    else key(workspace) {
                        Shell(opened, Appearance(theme, locale, { theme = it; graph.prefs.theme = it }, { locale = it; graph.prefs.locale = it }), { graph.client.workspace = it; workspace = it })
                    }
                    SnackbarHost(bar, Modifier.align(androidx.compose.ui.Alignment.BottomCenter).navigationBarsPadding().imePadding().padding(bottom = 72.dp))
                }
            }
        }
    }
}

/** Five names share one row, so they grow with the text size only a little. The icon and screen reader stay complete. */
@Composable
private fun Label(text: String) {
    val d = LocalDensity.current
    CompositionLocalProvider(LocalDensity provides Density(d.density, d.fontScale.coerceAtMost(1.2f))) { Text(text, maxLines = 1, softWrap = false) }
}

class Appearance(val theme: String, val locale: String, val setTheme: (String) -> Unit, val setLocale: (String) -> Unit)

@Composable
fun Shell(opened: MutableStateFlow<String?>, look: Appearance, choose: (String) -> Unit) {
    val t = LocalWords.current
    val me = load { me() }
    var tab by rememberSaveable { mutableStateOf(Tab.Home) }
    var review by rememberSaveable { mutableStateOf(false) }
    val screens = rememberSaveableStateHolder()
    val link by opened.collectAsState()
    LaunchedEffect(link) {
        val to = link ?: return@LaunchedEffect
        review = to == "review"
        tab = Tab.entries.firstOrNull { it.key == to } ?: Tab.Home
        opened.value = null
    }
    NavigationSuiteScaffold(
        navigationSuiteItems = {
            Tab.entries.forEach { x -> item(tab == x, { if (tab == x && x == Tab.Home) review = false; tab = x }, { Icon(painterResource(x.icon), null) }, label = { Label(t(x.label)) }) }
        },
        navigationSuiteColors = NavigationSuiteDefaults.colors(navigationBarContainerColor = MaterialTheme.colorScheme.surfaceContainer, navigationRailContainerColor = MaterialTheme.colorScheme.surfaceContainer),
        containerColor = MaterialTheme.colorScheme.background,
    ) {
        Box(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)).imePadding()) {
            val space = me.data?.let { m -> m.workspaces.firstOrNull { it.id == LocalGraph.current.client.workspace } }
            when {
                me.data == null -> Screen("Prospectra", me) {}
                space == null -> Screen("Prospectra", me) { item { Empty(t("Set up your business first"), t("Open Prospectra in a browser once to describe your business. After that everything is here.")) } }
                else -> screens.SaveableStateProvider(tab.key) {
                    when (tab) {
                        Tab.Home -> if (review) Review(space) { review = false } else Home(me.data!!, space, { review = true }, { tab = it })
                        Tab.Discover -> Discover(space)
                        Tab.Agents -> Agents(space)
                        Tab.Inbox -> InboxScreen(space)
                        Tab.You -> You(me.data!!, space, look, choose)
                    }
                }
            }
        }
    }
}
