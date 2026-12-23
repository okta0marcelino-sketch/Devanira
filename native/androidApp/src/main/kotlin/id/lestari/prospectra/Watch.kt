package id.lestari.prospectra

import android.content.Context
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.tasks.await

/** Gives the paired watch its own session: it can read a summary and pause, nothing else. */
object Watch {
    /** The name of the connected watch, or null. */
    suspend fun name(context: Context): String? = runCatching { Wearable.getNodeClient(context).connectedNodes.await().firstOrNull()?.displayName }.getOrNull()

    suspend fun connect(context: Context, graph: Graph, name: String) {
        val token = graph.client.watchToken(name)
        // The Data Layer is encrypted and only reaches this same application on the user's own watch.
        val request = PutDataMapRequest.create("/session").apply {
            dataMap.putString("origin", graph.client.origin)
            dataMap.putString("token", token)
            dataMap.putString("workspace", graph.client.workspace.orEmpty())
            dataMap.putString("locale", graph.prefs.locale)
            dataMap.putLong("at", System.currentTimeMillis())
        }.asPutDataRequest().setUrgent()
        Wearable.getDataClient(context).putDataItem(request).await()
    }
}
