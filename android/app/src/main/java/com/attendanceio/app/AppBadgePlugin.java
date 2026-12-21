package com.attendanceio.app;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import me.leolin.shortcutbadger.ShortcutBadger;

/** The number on the app icon. Launchers without number badges (Pixel, Motorola) ignore it. */
@CapacitorPlugin(name = "AppBadge")
public class AppBadgePlugin extends Plugin {

    @PluginMethod
    public void set(PluginCall call) {
        ShortcutBadger.applyCount(getContext(), Math.max(0, call.getInt("count", 0)));
        call.resolve();
    }
}
