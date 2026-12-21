package com.attendanceio.app;

import androidx.annotation.NonNull;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;
import me.leolin.shortcutbadger.ShortcutBadger;

/**
 * Applies the server's silent "icon_badge" messages to the app icon, also while the app is closed.
 * Everything else goes to the push plugin's own service, which this replaces in the manifest.
 */
public class BadgeMessagingService extends MessagingService {

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        if (!"icon_badge".equals(message.getData().get("type"))) {
            super.onMessageReceived(message);
            return;
        }
        try {
            ShortcutBadger.applyCount(getApplicationContext(), Math.max(0, Integer.parseInt(message.getData().get("badge"))));
        } catch (NumberFormatException ignored) {
            // No usable number: leave the icon as it is
        }
    }
}
