package com.restaurantpro.lan

import android.Manifest
import android.content.Context
import android.content.Intent
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import java.net.Inet4Address
import java.util.concurrent.atomic.AtomicBoolean
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import org.json.JSONObject

@CapacitorPlugin(
    name = "LanServer",
    permissions = [Permission(strings = [Manifest.permission.CAMERA], alias = "camera")]
)
class LanServerPlugin : Plugin() {

    private fun notifyOnUi(eventName: String, data: JSONObject) {
        val o = JSObject()
        data.keys().forEach { k -> o.put(k, data.get(k)) }
        activity?.runOnUiThread {
            notifyListeners(eventName, o)
        }
    }

    @PluginMethod
    fun startServer(call: PluginCall) {
        val port = call.getInt("port") ?: 8099
        val token = call.getString("pairingToken")
        LanServerService.onOrderReceived = { data -> notifyOnUi("orderReceived", data) }
        LanServerService.onKdsStatus = { data -> notifyOnUi("kdsStatusUpdated", data) }
        LanServerService.onAccountClosed = { data -> notifyOnUi("tableAccountClosed", data) }
        LanServerService.onSaleCreated = { data -> notifyOnUi("saleCreated", data) }
        val intent = Intent(context, LanServerService::class.java).apply {
            putExtra(LanServerService.EXTRA_PORT, port)
            putExtra(LanServerService.EXTRA_TOKEN, token)
        }
        context.startForegroundService(intent)
        val ip = LanServerService.currentIp.ifBlank { LanServerService.pickLanIp() }
        val ret = JSObject()
        ret.put("ok", true)
        ret.put("ip", ip)
        ret.put("port", port)
        call.resolve(ret)
    }

    @PluginMethod
    fun stopServer(call: PluginCall) {
        context.stopService(Intent(context, LanServerService::class.java))
        LanServerService.onOrderReceived = null
        LanServerService.onKdsStatus = null
        LanServerService.onAccountClosed = null
        LanServerService.onSaleCreated = null
        val ret = JSObject(); ret.put("ok", true); call.resolve(ret)
    }

    @PluginMethod
    fun getLocalIp(call: PluginCall) {
        val ret = JSObject(); ret.put("ip", LanServerService.pickLanIp()); call.resolve(ret)
    }

    @PluginMethod
    fun requestCameraPermission(call: PluginCall) {
        requestPermissionForAlias("camera", call, "cameraPermCallback")
    }

    @PermissionCallback
    private fun cameraPermCallback(call: PluginCall) {
        val granted = getPermissionState("camera") == com.getcapacitor.PermissionState.GRANTED
        val ret = JSObject(); ret.put("granted", granted); call.resolve(ret)
    }

    // Finds the CAJA server on the local network by its mDNS service name.
    @PluginMethod
    fun discoverServer(call: PluginCall) {
        val timeoutMs = (call.getInt("timeoutMs") ?: 3000).toLong()
        val handler = Handler(Looper.getMainLooper())
        val done = AtomicBoolean(false)
        var manager: NsdManager? = null
        var activeListener: NsdManager.DiscoveryListener? = null
        var multicastLock: WifiManager.MulticastLock? = null

        fun finish(ip: String?, port: Int) {
            if (!done.compareAndSet(false, true)) return
            try { activeListener?.let { manager?.stopServiceDiscovery(it) } } catch (_: Exception) { }
            try { if (multicastLock?.isHeld == true) multicastLock?.release() } catch (_: Exception) { }
            val ret = JSObject()
            ret.put("ok", ip != null)
            if (ip != null) {
                ret.put("ip", ip)
                ret.put("port", port)
            }
            val act = activity
            if (act != null) act.runOnUiThread { call.resolve(ret) } else call.resolve(ret)
        }

        handler.post {
            try {
                manager = context.getSystemService(Context.NSD_SERVICE) as NsdManager
                try {
                    val wm = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
                    multicastLock = wm.createMulticastLock("restaurantpro_discover").apply {
                        setReferenceCounted(false)
                        acquire()
                    }
                } catch (_: Exception) { }
                val listener = object : NsdManager.DiscoveryListener {
                    override fun onDiscoveryStarted(regType: String) { }
                    override fun onServiceFound(service: NsdServiceInfo) {
                        if (done.get()) return
                        try {
                            manager?.resolveService(service, object : NsdManager.ResolveListener {
                                override fun onResolveFailed(serviceInfo: NsdServiceInfo, errorCode: Int) { }
                                override fun onServiceResolved(serviceInfo: NsdServiceInfo) {
                                    val host = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                                        serviceInfo.hostAddresses.firstOrNull { it is Inet4Address }?.hostAddress
                                            ?: serviceInfo.hostAddresses.firstOrNull()?.hostAddress
                                    } else {
                                        @Suppress("DEPRECATION")
                                        serviceInfo.host?.hostAddress
                                    }
                                    if (!host.isNullOrBlank()) finish(host, serviceInfo.port)
                                }
                            })
                        } catch (_: Exception) { }
                    }
                    override fun onServiceLost(service: NsdServiceInfo) { }
                    override fun onDiscoveryStopped(serviceType: String) { }
                    override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
                        try { activeListener?.let { manager?.stopServiceDiscovery(it) } } catch (_: Exception) { }
                        finish(null, 0)
                    }
                    override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) { }
                }
                activeListener = listener
                manager?.discoverServices(LanServerService.NSD_SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, listener)
                handler.postDelayed({ finish(null, 0) }, timeoutMs)
            } catch (_: Exception) {
                finish(null, 0)
            }
        }
    }

    @PluginMethod
    fun broadcastEvent(call: PluginCall) {
        // No-op stub: server broadcasts internally; clients receive via WebSocket.
        val ret = JSObject(); ret.put("ok", true); call.resolve(ret)
    }
}
