package com.attendanceio.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.util.Log;
import java.util.LinkedHashSet;
import java.util.Set;
import me.leolin.shortcutbadger.ShortcutBadger;

/**
 * Puts a number on the app icon. ShortcutBadger knows each brand's way; the common one, a BADGE_COUNT_UPDATE
 * broadcast, is also sent here addressed to the launcher, since Android 8 and later drop it when it is not.
 * Both only work for launchers this app may see: the queries in AndroidManifest.xml. Launchers without
 * number badges (Pixel, Motorola) ignore it.
 */
final class IconBadge {
    private static final String ACTION = "android.intent.action.BADGE_COUNT_UPDATE";

    private IconBadge() {}

    static void set(Context context, int count) {
        int number = Math.max(0, count);
        boolean applied = ShortcutBadger.applyCount(context, number);

        PackageManager packages = context.getPackageManager();
        Intent launch = packages.getLaunchIntentForPackage(context.getPackageName());
        ComponentName app = launch == null ? null : launch.getComponent();
        if (app == null) return;

        Intent update = new Intent(ACTION)
            .putExtra("badge_count", number)
            .putExtra("badge_count_package_name", app.getPackageName())
            .putExtra("badge_count_class_name", app.getClassName());
        Set<String> targets = new LinkedHashSet<>();
        Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
        for (ResolveInfo found : packages.queryIntentActivities(home, PackageManager.MATCH_DEFAULT_ONLY)) {
            targets.add(found.activityInfo.packageName);
        }
        for (ResolveInfo found : packages.queryBroadcastReceivers(update, 0)) {
            targets.add(found.activityInfo.packageName);
        }
        for (String target : targets) {
            try {
                context.sendBroadcast(new Intent(update).setPackage(target));
            } catch (RuntimeException e) {
                Log.w("IconBadge", "Refused by " + target, e);
            }
        }
        Log.i("IconBadge", "Number " + number + ", library " + applied + ", sent to " + targets);
    }
}
