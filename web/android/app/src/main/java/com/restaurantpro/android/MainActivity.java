package com.restaurantpro.android;

import android.Manifest;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.restaurantpro.files.FileSaverPlugin;
import com.restaurantpro.lan.LanServerPlugin;
import com.restaurantpro.printer.ThermalPrinterPlugin;

public class MainActivity extends BridgeActivity {

    private static final int PERM_REQUEST_CODE = 1001;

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
        requestAllPermissions();
    }

    private void requestAllPermissions() {
        java.util.List<String> perms = new java.util.ArrayList<>();
        perms.add(Manifest.permission.CAMERA);
        perms.add(Manifest.permission.ACCESS_FINE_LOCATION);
        perms.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        perms.add(Manifest.permission.BLUETOOTH_CONNECT);
        perms.add(Manifest.permission.BLUETOOTH_SCAN);
        perms.add(Manifest.permission.RECORD_AUDIO);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            perms.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        java.util.List<String> toRequest = new java.util.ArrayList<>();
        for (String p : perms) {
            if (ContextCompat.checkSelfPermission(this, p) != PackageManager.PERMISSION_GRANTED) {
                toRequest.add(p);
            }
        }
        if (!toRequest.isEmpty()) {
            ActivityCompat.requestPermissions(this, toRequest.toArray(new String[0]), PERM_REQUEST_CODE);
        }
    }
}