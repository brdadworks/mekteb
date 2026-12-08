package com.mektebiirfan.app.v2;

import android.app.AlarmManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NotificationSettings")
public class NotificationSettingsPlugin extends Plugin {
    @PluginMethod
    public void checkPermission(PluginCall call) {
        AlarmManager alarms = getContext().getSystemService(AlarmManager.class);
        boolean granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.S
            || (alarms != null && alarms.canScheduleExactAlarms());
        call.resolve(new JSObject().put("granted", granted));
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            Intent intent = new Intent(
                Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                Uri.fromParts("package", getContext().getPackageName(), null)
            );
            try {
                getActivity().startActivity(intent);
            } catch (ActivityNotFoundException | SecurityException error) {
                call.reject("Exact alarm settings could not be opened", error);
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void openChannelSettings(PluginCall call) {
        String packageName = getContext().getPackageName();
        Intent intent;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            String channelId = call.getString("channelId");
            if (channelId == null || channelId.isEmpty()) {
                call.reject("A notification channel is required");
                return;
            }
            intent = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                .putExtra(Settings.EXTRA_CHANNEL_ID, channelId);
        } else {
            intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null));
        }
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException | SecurityException error) {
            call.reject("Notification settings could not be opened", error);
        }
    }
}
