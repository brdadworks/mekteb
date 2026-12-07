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

@CapacitorPlugin(name = "ExactAlarm")
public class ExactAlarmPlugin extends Plugin {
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
}
