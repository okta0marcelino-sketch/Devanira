package com.letsngoffice.devanira

import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import android.os.Bundle
import io.flutter.embedding.android.FlutterActivity

class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Channels let people mute the brief and the recap separately.
        // The server sends channel_id "brief" or "recap"; Wear OS mirrors both.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(
                NotificationChannel(
                    "brief",
                    getString(R.string.channel_brief),
                    NotificationManager.IMPORTANCE_DEFAULT,
                ),
            )
            manager.createNotificationChannel(
                NotificationChannel(
                    "recap",
                    getString(R.string.channel_recap),
                    NotificationManager.IMPORTANCE_LOW,
                ),
            )
        }
    }
}
