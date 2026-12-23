package id.lestari.prospectra.wear

import android.app.Application
import android.content.Context
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.WearableListenerService
import id.lestari.prospectra.Client
import id.lestari.prospectra.Files
import id.lestari.prospectra.Vault
import id.lestari.prospectra.Words
import io.ktor.client.engine.okhttp.OkHttp
import java.io.File
import java.util.Locale

class WearApp : Application() {
    val client by lazy { Client(OkHttp.create(), Vault(this), Files(File(noBackupFilesDir, "answers")), BuildConfig.ORIGIN) }

    var locale: String
        get() = getSharedPreferences("prefs", Context.MODE_PRIVATE).getString("locale", null) ?: if (Locale.getDefault().language in listOf("id", "in")) "id" else "en"
        set(v) = getSharedPreferences("prefs", Context.MODE_PRIVATE).edit().putString("locale", v).apply()
    val words get() = Words(locale)
}

/** Receives the narrow session the phone made for this watch. */
class SessionService : WearableListenerService() {
    override fun onDataChanged(events: DataEventBuffer) {
        val app = application as WearApp
        events.filter { it.type == DataEvent.TYPE_CHANGED && it.dataItem.uri.path == "/session" }.forEach {
            val d = DataMapItem.fromDataItem(it.dataItem).dataMap
            val origin = d.getString("origin") ?: return@forEach
            val token = d.getString("token") ?: return@forEach
            if (app.client.adopt(origin, token, d.getString("workspace").orEmpty())) {
                d.getString("locale")?.let { l -> app.locale = l }
                GlanceTile.refresh(app)
            }
        }
    }
}
