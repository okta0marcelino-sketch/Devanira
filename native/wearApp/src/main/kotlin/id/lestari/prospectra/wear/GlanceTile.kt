package id.lestari.prospectra.wear

import android.content.Context
import androidx.concurrent.futures.SuspendToFutureAdapter
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.LayoutElementBuilders.LayoutElement
import androidx.wear.protolayout.ModifiersBuilders.Clickable
import androidx.wear.protolayout.ResourceBuilders.Resources
import androidx.wear.protolayout.TimelineBuilders.Timeline
import androidx.wear.protolayout.material3.materialScope
import androidx.wear.protolayout.material3.primaryLayout
import androidx.wear.protolayout.material3.text
import androidx.wear.protolayout.material3.textEdgeButton
import androidx.wear.protolayout.types.layoutString
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders.Tile
import androidx.wear.tiles.TileService
import com.google.common.util.concurrent.ListenableFuture
import id.lestari.prospectra.ApiError
import id.lestari.prospectra.WatchSummary
import id.lestari.prospectra.Words

/** The same summary one swipe away from the watch face, read again every half hour. */
class GlanceTile : TileService() {
    override fun onTileRequest(request: RequestBuilders.TileRequest): ListenableFuture<Tile> = SuspendToFutureAdapter.launchFuture {
        val app = application as WearApp
        val data = if (!app.client.signedIn) null else try { app.client.watchSummary().data } catch (_: ApiError) { null }
        Tile.Builder().setResourcesVersion("1").setFreshnessIntervalMillis(30 * 60_000L)
            .setTileTimeline(Timeline.fromLayoutElement(layout(this@GlanceTile, request, app.words, data))).build()
    }

    override fun onTileResourcesRequest(request: RequestBuilders.ResourcesRequest): ListenableFuture<Resources> =
        SuspendToFutureAdapter.launchFuture { Resources.Builder().setVersion("1").build() }

    companion object {
        fun refresh(context: Context) = getUpdater(context).requestUpdate(GlanceTile::class.java)

        fun lines(t: Words, d: WatchSummary?) = when {
            d == null -> t("Open Prospectra") to ""
            d.paused -> t("Stopped") to t("Only the phone or the web can start work again.")
            else -> t.count(d.toReview, "{n} draft to review", "{n} drafts to review") to t.count(d.replies, "{n} reply to answer", "{n} replies to answer")
        }

        private fun layout(context: Context, request: RequestBuilders.TileRequest, t: Words, d: WatchSummary?): LayoutElement {
            val open = Clickable.Builder().setId("open").setOnClick(
                ActionBuilders.LaunchAction.Builder().setAndroidActivity(
                    ActionBuilders.AndroidActivity.Builder().setPackageName(context.packageName).setClassName(WatchActivity::class.java.name).build(),
                ).build(),
            ).build()
            val (first, second) = lines(t, d)
            return materialScope(context, request.deviceConfiguration) {
                primaryLayout(
                    titleSlot = { text("Prospectra".layoutString) },
                    mainSlot = { text((if (second.isEmpty()) first else "$first\n$second").layoutString, maxLines = 4) },
                    bottomSlot = { textEdgeButton(open) { text(t("Open").layoutString) } },
                )
            }
        }
    }
}
