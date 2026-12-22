package com.attendanceio.app;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The number on the app icon (see IconBadge). */
@CapacitorPlugin(name = "AppBadge")
public class AppBadgePlugin extends Plugin {

    @PluginMethod
    public void set(PluginCall call) {
        IconBadge.set(getContext(), call.getInt("count", 0));
        call.resolve();
    }
}
