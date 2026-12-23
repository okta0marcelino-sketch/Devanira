package id.lestari.prospectra

import android.app.Application
import android.content.Context
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.okhttp.OkHttp
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob

/** What the screens need. Tests build one with their own engine. */
class Graph(val client: Client, val prefs: Prefs) {
    /** An approval must finish even when the screen turns meanwhile. */
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
}

class App : Application() {
    val graph by lazy { graph(this, OkHttp.create()) }

    override fun onCreate() {
        super.onCreate()
        Notices.schedule(this)
    }
}

fun graph(context: Context, engine: HttpClientEngine, vault: Store = Vault(context)) =
    Graph(Client(engine, vault, Files(File(context.noBackupFilesDir, "answers")), BuildConfig.ORIGIN), Prefs(context))

class Prefs(context: Context) {
    private val p = context.getSharedPreferences("prefs", Context.MODE_PRIVATE)
    var locale: String
        get() = p.getString("locale", null) ?: if (java.util.Locale.getDefault().language in listOf("id", "in")) "id" else "en"
        set(v) = p.edit().putString("locale", v).apply()
    /** light, dark or system */
    var theme: String
        get() = p.getString("theme", "system")!!
        set(v) = p.edit().putString("theme", v).apply()
    var lastNotice: String
        get() = p.getString("notice", "")!!
        set(v) = p.edit().putString("notice", v).apply()
}
