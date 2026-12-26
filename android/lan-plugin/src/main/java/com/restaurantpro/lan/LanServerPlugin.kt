package com.restaurantpro.lan

import android.content.Intent
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "LanServer")
class LanServerPlugin : Plugin() {

    @PluginMethod
    fun startServer(call: PluginCall) {
        val port = call.getInt("port") ?: 8099
        val token = call.getString("pairingToken")
        val intent = Intent(context, LanServerService::class.java).apply {
            putExtra(LanServerService.EXTRA_PORT, port)
            putExtra(LanServerService.EXTRA_TOKEN, token)
        }
        context.startForegroundService(intent)
        val ip = LanServerService.currentIp.ifBlank { getLocalIp() }
        val ret = JSObject()
        ret.put("ok", true)
        ret.put("ip", ip)
        ret.put("port", port)
        call.resolve(ret)
    }

    @PluginMethod
    fun stopServer(call: PluginCall) {
        context.stopService(Intent(context, LanServerService::class.java))
        val ret = JSObject(); ret.put("ok", true); call.resolve(ret)
    }

    @PluginMethod
    fun getLocalIp(call: PluginCall) {
        val ret = JSObject(); ret.put("ip", getLocalIp()); call.resolve(ret)
    }

    @PluginMethod
    fun broadcastEvent(call: PluginCall) {
        // No-op stub: server broadcasts internally; clients receive via WebSocket.
        val ret = JSObject(); ret.put("ok", true); call.resolve(ret)
    }

    private fun getLocalIp(): String {
        try {
            val interfaces = java.net.NetworkInterface.getNetworkInterfaces()
            while (interfaces.hasMoreElements()) {
                val iface = interfaces.nextElement()
                val addrs = iface.inetAddresses
                while (addrs.hasMoreElements()) {
                    val addr = addrs.nextElement()
                    if (!addr.isLoopbackAddress && addr is java.net.Inet4Address) return addr.hostAddress ?: ""
                }
            }
        } catch (_: Exception) {}
        return ""
    }
}