package com.aliapp.app;

import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.lifecycle.Lifecycle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(CallPipPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    /** Al salir de la app (botón de inicio) con una llamada en curso: cuadro flotante. */
    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        CallPipPlugin pip = CallPipPlugin.get();
        // En Android 12+ entra solo (auto-enter); en versiones anteriores, aquí.
        if (pip != null && pip.isActive() && Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            pip.enterNow();
        }
    }

    @Override
    public void onPictureInPictureModeChanged(boolean inPip, Configuration newConfig) {
        super.onPictureInPictureModeChanged(inPip, newConfig);
        CallPipPlugin pip = CallPipPlugin.get();
        if (pip == null) return;
        pip.notifyPip(inPip);
        // Si se cerró la ventanita (la X o deslizándola) la actividad queda detenida.
        if (!inPip && getLifecycle().getCurrentState() == Lifecycle.State.CREATED) {
            pip.notifyClosed();
        }
    }
}
