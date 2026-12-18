package com.aliapp.app;

import android.app.Activity;
import android.app.PictureInPictureParams;
import android.os.Build;
import android.util.Rational;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Cuadro flotante (Picture-in-Picture) durante una videollamada, como en
 * WhatsApp: al salir de Aliapp con una llamada en curso, la llamada sigue en
 * una ventanita sobre las demás apps.
 */
@CapacitorPlugin(name = "CallPip")
public class CallPipPlugin extends Plugin {

    private static CallPipPlugin instance;
    private volatile boolean active = false;

    static CallPipPlugin get() {
        return instance;
    }

    @Override
    public void load() {
        instance = this;
    }

    boolean isActive() {
        return active;
    }

    private PictureInPictureParams params(boolean autoEnter) {
        PictureInPictureParams.Builder b = new PictureInPictureParams.Builder()
            .setAspectRatio(new Rational(9, 16));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            b.setAutoEnterEnabled(autoEnter);
            b.setSeamlessResizeEnabled(true);
        }
        return b.build();
    }

    /** La web avisa si hay una llamada en curso (para entrar solo cuando la hay). */
    @PluginMethod
    public void setActive(PluginCall call) {
        active = Boolean.TRUE.equals(call.getBoolean("active", false));
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                try {
                    activity.setPictureInPictureParams(params(active));
                } catch (Exception ignored) {
                    // Dispositivo sin PiP: no pasa nada.
                }
            });
        }
        call.resolve();
    }

    @PluginMethod
    public void enter(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            enterNow();
            call.resolve();
        });
    }

    boolean enterNow() {
        Activity activity = getActivity();
        if (activity == null) return false;
        try {
            return activity.enterPictureInPictureMode(params(active));
        } catch (Exception e) {
            return false;
        }
    }

    void notifyPip(boolean inPip) {
        JSObject data = new JSObject();
        data.put("inPip", inPip);
        notifyListeners("pipChanged", data);
    }

    void notifyClosed() {
        notifyListeners("pipClosed", new JSObject());
    }
}
