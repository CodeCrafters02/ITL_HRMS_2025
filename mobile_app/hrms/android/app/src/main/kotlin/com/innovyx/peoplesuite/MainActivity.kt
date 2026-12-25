package com.innovyx.peoplesuite

import android.content.Intent
import io.flutter.embedding.android.FlutterFragmentActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

// Google Sign-In account picker expects a FragmentActivity host.
class MainActivity : FlutterFragmentActivity() {
    private var home: MethodChannel? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        home = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "people_suite/home").apply {
            setMethodCallHandler { call, result ->
                when (call.method) {
                    "takeOpen" -> result.success(takeOpen(intent))
                    "widget" -> {
                        CheckInWidget.save(
                            applicationContext, call.argument("title"), call.argument("line"), call.argument("button"),
                            call.argument<Number>("until")?.toLong() ?: 0L, call.argument<Number>("color")?.toInt() ?: 0,
                        )
                        result.success(null)
                    }
                    else -> result.notImplemented()
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        takeOpen(intent)?.let { home?.invokeMethod("open", it) }
    }

    /** The page the widget asked for, once. Coming back from the recent apps list does not ask again. */
    private fun takeOpen(from: Intent?): String? {
        val page = from?.getStringExtra(OPEN) ?: return null
        from.removeExtra(OPEN)
        return if (from.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) null else page
    }

    companion object {
        const val OPEN = "open_page"
    }
}
