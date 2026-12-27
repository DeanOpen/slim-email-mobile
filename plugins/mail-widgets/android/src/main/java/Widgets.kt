package email.slim.mailwidgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.text.format.DateFormat
import android.text.format.DateUtils
import android.view.View
import android.widget.RemoteViews
import androidx.core.widget.RemoteViewsCompat
import java.util.Date

const val SCHEME = "slimemail"

object Widgets {
    private val all = listOf(InboxWidget::class.java, AgendaWidget::class.java, UnreadWidget::class.java, ActionsWidget::class.java)

    fun refresh(context: Context) {
        val manager = AppWidgetManager.getInstance(context) ?: return
        val snapshot = Snapshot.read(context)
        for (kind in all) {
            val ids = manager.getAppWidgetIds(ComponentName(context, kind))
            if (ids.isNotEmpty()) kind.getDeclaredConstructor().newInstance().draw(context, manager, ids, snapshot)
        }
    }

    /** Opens the app at one of its own places: `thread/12`, `compose`, `search`, `calendar` or `inbox`. */
    fun intent(context: Context, place: String?): Intent {
        val start = context.packageManager.getLaunchIntentForPackage(context.packageName)!!
        return Intent(Intent.ACTION_VIEW, place?.let { Uri.parse("$SCHEME://$it") })
            .setComponent(start.component)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }

    fun tap(context: Context, place: String): PendingIntent =
        PendingIntent.getActivity(context, 0, intent(context, place), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    /** For the rows of a list: each fills in its own place, so this one has to stay open to changes. */
    fun rowTap(context: Context): PendingIntent {
        val open = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
        return PendingIntent.getActivity(context, 1, intent(context, null), PendingIntent.FLAG_UPDATE_CURRENT or open)
    }

    fun rowPlace(place: String): Intent = Intent().setData(Uri.parse("$SCHEME://$place"))

    fun time(context: Context, at: Long): String = DateFormat.getTimeFormat(context).format(Date(at))

    fun shortTime(context: Context, at: Long): String =
        if (DateUtils.isToday(at)) time(context, at)
        else DateUtils.formatDateTime(context, at, DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_ABBREV_MONTH or DateUtils.FORMAT_NO_YEAR)
}

abstract class Widget : AppWidgetProvider() {
    abstract fun view(context: Context, id: Int, snapshot: Snapshot): RemoteViews

    fun draw(context: Context, manager: AppWidgetManager, ids: IntArray, snapshot: Snapshot) {
        for (id in ids) manager.updateAppWidget(id, view(context, id, snapshot))
    }

    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = draw(context, manager, ids, Snapshot.read(context))

    protected fun rows(context: Context, id: Int, views: RemoteViews, rows: List<Pair<Long, RemoteViews>>, empty: String) {
        val items = RemoteViewsCompat.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(1)
        for ((key, row) in rows) items.addItem(key, row)
        RemoteViewsCompat.setRemoteAdapter(context, views, id, R.id.mw_list, items.build())
        views.setPendingIntentTemplate(R.id.mw_list, Widgets.rowTap(context))
        views.setTextViewText(R.id.mw_empty, empty)
        views.setEmptyView(R.id.mw_list, R.id.mw_empty)
    }
}

class InboxWidget : Widget() {
    override fun view(context: Context, id: Int, snapshot: Snapshot): RemoteViews {
        val views = RemoteViews(context.packageName, R.layout.mw_list)
        views.setTextViewText(R.id.mw_title, snapshot.word(context, "inbox", R.string.mw_inbox))
        views.setTextViewText(R.id.mw_count, count(snapshot.unread))
        views.setViewVisibility(R.id.mw_count, if (snapshot.unread > 0) View.VISIBLE else View.GONE)
        views.setOnClickPendingIntent(R.id.mw_head, Widgets.tap(context, "inbox"))
        views.setImageViewResource(R.id.mw_action, R.drawable.mw_pen)
        views.setContentDescription(R.id.mw_action, snapshot.word(context, "compose", R.string.mw_compose))
        views.setOnClickPendingIntent(R.id.mw_action, Widgets.tap(context, "compose"))
        val rows = snapshot.mails.map { mail ->
            mail.id to RemoteViews(context.packageName, R.layout.mw_row).apply {
                setTextViewText(R.id.mw_name, mail.from)
                setTextViewText(R.id.mw_text, mail.subject)
                setTextViewText(R.id.mw_time, Widgets.shortTime(context, mail.at))
                setViewVisibility(R.id.mw_dot, if (mail.unread) View.VISIBLE else View.INVISIBLE)
                setOnClickFillInIntent(R.id.mw_row, Widgets.rowPlace("thread/${mail.id}"))
            }
        }
        val empty = if (snapshot.content) snapshot.word(context, "noMail", R.string.mw_no_mail) else snapshot.word(context, "hidden", R.string.mw_hidden)
        rows(context, id, views, rows, empty)
        return views
    }
}

class AgendaWidget : Widget() {
    override fun view(context: Context, id: Int, snapshot: Snapshot): RemoteViews {
        val views = RemoteViews(context.packageName, R.layout.mw_list)
        val now = System.currentTimeMillis()
        views.setTextViewText(R.id.mw_title, DateUtils.formatDateTime(context, now, DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_SHOW_WEEKDAY or DateUtils.FORMAT_ABBREV_ALL or DateUtils.FORMAT_NO_YEAR))
        views.setViewVisibility(R.id.mw_count, View.GONE)
        views.setOnClickPendingIntent(R.id.mw_head, Widgets.tap(context, "calendar"))
        views.setImageViewResource(R.id.mw_action, R.drawable.mw_plus)
        views.setContentDescription(R.id.mw_action, snapshot.word(context, "newEvent", R.string.mw_new_event))
        views.setOnClickPendingIntent(R.id.mw_action, Widgets.tap(context, "event"))
        val rows = snapshot.events.filter { it.end > now }.mapIndexed { i, event ->
            // Occurrences of one series share an id, so the row's own place counts.
            i.toLong() to RemoteViews(context.packageName, R.layout.mw_row).apply {
                setTextViewText(R.id.mw_name, event.title)
                setTextViewText(R.id.mw_text, listOf(times(context, snapshot, event), event.place).filter { it.isNotEmpty() }.joinToString(", "))
                setTextViewText(R.id.mw_time, if (DateUtils.isToday(event.start) || event.start < now) "" else Widgets.shortTime(context, event.start))
                setViewVisibility(R.id.mw_dot, View.VISIBLE)
                setOnClickFillInIntent(R.id.mw_row, Widgets.rowPlace("calendar/${event.start}"))
            }
        }
        val empty = if (snapshot.content) snapshot.word(context, "noEvents", R.string.mw_no_events) else snapshot.word(context, "hidden", R.string.mw_hidden)
        rows(context, id, views, rows, empty)
        return views
    }

    private fun times(context: Context, snapshot: Snapshot, event: Event) =
        if (event.allDay) snapshot.word(context, "allDay", R.string.mw_all_day)
        else "${Widgets.time(context, event.start)} - ${Widgets.time(context, event.end)}"
}

class UnreadWidget : Widget() {
    override fun view(context: Context, id: Int, snapshot: Snapshot): RemoteViews {
        val views = RemoteViews(context.packageName, R.layout.mw_unread)
        views.setTextViewText(R.id.mw_count, count(snapshot.unread))
        views.setContentDescription(R.id.mw_root, "${snapshot.word(context, "unread", R.string.mw_unread)}: ${snapshot.unread}")
        views.setOnClickPendingIntent(R.id.mw_root, Widgets.tap(context, "inbox"))
        return views
    }
}

class ActionsWidget : Widget() {
    override fun view(context: Context, id: Int, snapshot: Snapshot): RemoteViews {
        val views = RemoteViews(context.packageName, R.layout.mw_actions)
        val search = snapshot.word(context, "search", R.string.mw_search)
        views.setTextViewText(R.id.mw_search_text, search)
        views.setContentDescription(R.id.mw_calendar, snapshot.word(context, "calendar", R.string.mw_calendar))
        views.setContentDescription(R.id.mw_compose, snapshot.word(context, "compose", R.string.mw_compose))
        views.setOnClickPendingIntent(R.id.mw_search, Widgets.tap(context, "search"))
        views.setOnClickPendingIntent(R.id.mw_calendar, Widgets.tap(context, "calendar"))
        views.setOnClickPendingIntent(R.id.mw_compose, Widgets.tap(context, "compose"))
        return views
    }
}

private fun count(unread: Int) = if (unread > 999) "999+" else unread.toString()
