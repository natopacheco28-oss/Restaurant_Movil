package com.restaurantpro.android;

import android.graphics.Color;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.restaurantpro.files.FileSaverPlugin;
import com.restaurantpro.lan.LanServerPlugin;
import com.restaurantpro.printer.ThermalPrinterPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    protected void load() {
        registerPlugin(LanServerPlugin.class);
        registerPlugin(ThermalPrinterPlugin.class);
        registerPlugin(FileSaverPlugin.class);
        super.load();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Dark WebView background so there is never a white flash while React starts.
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().setBackgroundColor(Color.parseColor("#0b1020"));
            }
        } catch (Exception ignored) { }
    }
}
