package com.innovyx.peoplesuite

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.widget.RemoteViews

/** Home screen widget: today's check-in, as the app last saw it. Checking in itself happens in the app, which knows the location rules. */
class CheckInWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = ids.forEach { manager.updateAppWidget(it, view(context)) }

    companion object {
        private const val STORE = "check_in_widget"

        fun save(context: Context, title: String?, line: String?, button: String?, until: Long, color: Int) {
            context.getSharedPreferences(STORE, Context.MODE_PRIVATE).edit().apply {
                if (title == null) clear() else putString("title", title).putString("line", line).putString("button", button).putLong("until", until).putInt("color", color)
            }.apply()
            val manager = AppWidgetManager.getInstance(context) ?: return
            manager.updateAppWidget(ComponentName(context, CheckInWidget::class.java), view(context))
        }

        private fun view(context: Context): RemoteViews {
            val saved = context.getSharedPreferences(STORE, Context.MODE_PRIVATE)
            val fresh = saved.getLong("until", 0) > System.currentTimeMillis()
            fun text(key: String, other: Int) = (if (fresh) saved.getString(key, null) else null) ?: context.getString(other)
            val open = Intent(context, MainActivity::class.java)
                .setAction("com.innovyx.peoplesuite.CHECK_IN")
                .putExtra(MainActivity.OPEN, "/employee/dashboard")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            return RemoteViews(context.packageName, R.layout.check_in_widget).apply {
                setTextViewText(R.id.widget_title, text("title", R.string.widget_title))
                setTextViewText(R.id.widget_line, text("line", R.string.widget_line))
                setTextViewText(R.id.widget_button, text("button", R.string.widget_button))
                setInt(R.id.widget_pill, "setColorFilter", saved.getInt("color", Color.parseColor("#004AAD")))
                setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(context, 1, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
            }
        }
    }
}
