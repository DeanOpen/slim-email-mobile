package email.slim.mailwidgets

import android.annotation.SuppressLint
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

/** "New email" in the quick settings panel. */
class ComposeTile : TileService() {
    override fun onStartListening() {
        val tile = qsTile ?: return
        tile.state = Tile.STATE_INACTIVE
        tile.label = Snapshot.read(this).word(this, "compose", R.string.mw_compose)
        tile.updateTile()
    }

    override fun onClick() = if (isLocked) unlockAndRun(::open) else open()

    @SuppressLint("StartActivityAndCollapseDeprecated")
    private fun open() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) startActivityAndCollapse(Widgets.tap(this, "compose"))
        else @Suppress("DEPRECATION") startActivityAndCollapse(Widgets.intent(this, "compose"))
    }
}
