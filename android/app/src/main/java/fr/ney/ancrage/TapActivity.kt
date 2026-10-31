package fr.ney.ancrage

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle

/* A tap in the widget's list, which takes a single click action: a task's icon (extras space, task, done) finishes or reopens it;
   the task itself (extra url) opens it in Ancrage. No window: done at once, then gone. */
class TapActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val url = intent.getStringExtra("url")
        if (url != null) runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
        else TasksWidget.tap(this, intent)
        finish()
        @Suppress("DEPRECATION") overridePendingTransition(0, 0)
    }
}
