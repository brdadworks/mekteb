package com.mektebiirfan.app.v2;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.view.Surface;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

/** Absolute magnetic heading independent of the WebView's URL scheme. */
@CapacitorPlugin(name = "QiblaCompass")
public class QiblaCompassPlugin extends Plugin implements SensorEventListener {
    private SensorManager sensorManager;
    private Sensor rotationSensor;
    private boolean requested;
    private boolean running;
    private boolean paused;
    private String sessionId;
    private final float[] rotation = new float[9];
    private final float[] adjusted = new float[9];
    private final float[] angles = new float[3];

    @Override
    public void load() {
        sensorManager = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        if (sensorManager != null) {
            rotationSensor = sensorManager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
            if (rotationSensor == null) {
                rotationSensor = sensorManager.getDefaultSensor(Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR);
            }
        }
        // TYPE_GAME_ROTATION_VECTOR deliberately excluded: it has no north reference.
    }

    @PluginMethod
    public void start(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            String nextSession = call.getString("sessionId");
            if (nextSession == null) {
                call.reject("A compass session is required", "INVALID_ARGUMENT");
                return;
            }
            if (rotationSensor == null || sensorManager == null) {
                call.reject("An absolute compass sensor is unavailable", "UNAVAILABLE");
                return;
            }
            sessionId = nextSession;
            requested = true;
            if (!paused && !registerSensor()) {
                requested = false;
                call.reject("The compass sensor could not be started", "UNAVAILABLE");
                return;
            }
            publish(null, "calibrating");
            call.resolve();
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (sessionId != null && sessionId.equals(call.getString("sessionId"))) {
                requested = false;
                unregisterSensor();
                sessionId = null;
            }
            call.resolve();
        });
    }

    private boolean registerSensor() {
        if (!running) {
            running = sensorManager.registerListener(this, rotationSensor, SensorManager.SENSOR_DELAY_UI);
        }
        return running;
    }

    private void unregisterSensor() {
        if (sensorManager != null) sensorManager.unregisterListener(this);
        running = false;
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (!running || !requested || paused) return;
        if (event.accuracy < SensorManager.SENSOR_STATUS_ACCURACY_MEDIUM) {
            publish(null, "calibrating");
            return;
        }
        SensorManager.getRotationMatrixFromVector(rotation, event.values);
        // R[8] is cos(screen normal, vertical); reject steep or face-down poses.
        if (Float.isNaN(rotation[8]) || rotation[8] < Math.cos(Math.PI / 4)) {
            publish(null, "tilted");
            return;
        }
        int x = SensorManager.AXIS_X;
        int y = SensorManager.AXIS_Y;
        switch (getActivity().getWindowManager().getDefaultDisplay().getRotation()) {
            case Surface.ROTATION_90:
                x = SensorManager.AXIS_Y;
                y = SensorManager.AXIS_MINUS_X;
                break;
            case Surface.ROTATION_180:
                x = SensorManager.AXIS_MINUS_X;
                y = SensorManager.AXIS_MINUS_Y;
                break;
            case Surface.ROTATION_270:
                x = SensorManager.AXIS_MINUS_Y;
                y = SensorManager.AXIS_X;
                break;
            default:
                break;
        }
        SensorManager.remapCoordinateSystem(rotation, x, y, adjusted);
        SensorManager.getOrientation(adjusted, angles);
        double heading = (Math.toDegrees(angles[0]) + 360) % 360;
        if (!Double.isNaN(heading) && !Double.isInfinite(heading)) {
            publish(heading, "ready");
        } else {
            publish(null, "calibrating");
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        if (running && requested && accuracy < SensorManager.SENSOR_STATUS_ACCURACY_MEDIUM) {
            publish(null, "calibrating");
        }
    }

    private void publish(Double heading, String status) {
        JSObject data = new JSObject();
        data.put("heading", heading == null ? JSONObject.NULL : heading);
        data.put("status", status);
        data.put("sessionId", sessionId);
        notifyListeners("heading", data);
    }

    @Override
    protected void handleOnPause() {
        paused = true;
        if (requested) publish(null, "calibrating");
        unregisterSensor();
    }

    @Override
    protected void handleOnResume() {
        paused = false;
        if (requested && rotationSensor != null && registerSensor()) publish(null, "calibrating");
    }

    @Override
    protected void handleOnDestroy() {
        requested = false;
        unregisterSensor();
        sessionId = null;
    }
}
