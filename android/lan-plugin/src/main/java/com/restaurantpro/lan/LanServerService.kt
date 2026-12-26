package com.restaurantpro.lan

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.net.wifi.WifiManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import fi.iki.elonen.NanoHTTPD
import fi.iki.elonen.NanoWSD
import org.json.JSONArray
import org.json.JSONObject
import java.net.Inet4Address
import java.net.NetworkInterface
import java.util.concurrent.ConcurrentHashMap

class LanServerService : Service() {

    private var server: LanHttpServer? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null

    companion object {
        const val CHANNEL_ID = "lan_server"
        const val NOTIF_ID = 42
        const val EXTRA_PORT = "port"
        const val EXTRA_TOKEN = "token"
        @Volatile var running = false
        @Volatile var currentIp = ""
        @Volatile var currentPort = 0
    }

    override fun onCreate() {
        super.onCreate()
        createChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val port = intent?.getIntExtra(EXTRA_PORT, 8099) ?: 8099
        val token = intent?.getStringExtra(EXTRA_TOKEN)
        startForeground(NOTIF_ID, buildNotification(port))
        acquireLocks()
        if (server == null) {
            server = LanHttpServer(port, token)
            server?.start(NanoHTTPD.SOCKET_READ_TIMEOUT, false)
            running = true
            currentIp = getLocalIp()
            currentPort = port
        }
        return START_STICKY
    }

    override fun onDestroy() {
        server?.stop()
        server = null
        running = false
        releaseLocks()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(CHANNEL_ID, "Servidor LAN", NotificationManager.IMPORTANCE_LOW)
            (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(ch)
        }
    }

    private fun buildNotification(port: Int): Notification {
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Restaurant Pro - Servidor LAN")
            .setContentText("Escuchando en puerto $port")
            .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
            .setOngoing(true)
            .build()
    }

    private fun acquireLocks() {
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "restaurantpro:lan").apply { acquire() }
        val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
        wifiLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "restaurantpro:lan").apply { acquire() }
    }

    private fun releaseLocks() {
        wakeLock?.let { if (it.isHeld) it.release() }
        wifiLock?.let { if (it.isHeld) it.release() }
    }

    private fun getLocalIp(): String {
        try {
            val interfaces = NetworkInterface.getNetworkInterfaces()
            while (interfaces.hasMoreElements()) {
                val iface = interfaces.nextElement()
                val addrs = iface.inetAddresses
                while (addrs.hasMoreElements()) {
                    val addr = addrs.nextElement()
                    if (!addr.isLoopbackAddress && addr is Inet4Address) return addr.hostAddress ?: ""
                }
            }
        } catch (_: Exception) {}
        return ""
    }
}

class LanHttpServer(port: Int, private val token: String?) : NanoWSD(port) {

    private val orders = ConcurrentHashMap<String, JSONObject>()
    private val clients = mutableListOf<NanoWSD.WebSocket>()
    private val lock = Any()

    override fun serve(session: IHTTPSession): Response {
        val uri = session.uri
        val method = session.method
        return when {
            uri == "/health" && method == Method.GET -> newFixedLengthResponse(Response.Status.OK, "application/json", "{\"ok\":true}")
            uri == "/pair" && method == Method.POST -> {
                val body = readBody(session)
                val t = JSONObject(body).optString("token", "")
                if (token != null && token != t) newFixedLengthResponse(Response.Status.UNAUTHORIZED, "application/json", "{\"ok\":false}")
                else newFixedLengthResponse(Response.Status.OK, "application/json", "{\"ok\":true}")
            }
            uri == "/snapshot" && method == Method.GET -> {
                val arr = JSONArray()
                synchronized(lock) { orders.values.forEach { arr.put(it) } }
                val payload = JSONObject().put("orders", arr).put("tables", JSONArray()).put("catalog", JSONArray())
                newFixedLengthResponse(Response.Status.OK, "application/json", payload.toString())
            }
            uri == "/orders" && method == Method.POST -> {
                val body = readBody(session)
                val obj = JSONObject(body)
                val id = obj.optString("orderId")
                val eventId = session.headers["x-event-id"]
                synchronized(lock) {
                    if (!orders.containsKey(id)) orders[id] = obj
                }
                broadcast("ORDER_CREATED", obj)
                newFixedLengthResponse(Response.Status.OK, "application/json", "{\"ok\":true,\"orderId\":\"$id\"}")
            }
            uri.startsWith("/kds/") && uri.endsWith("/status") && method == Method.PATCH -> {
                val orderId = uri.removePrefix("/kds/").removeSuffix("/status").trim('/')
                val body = readBody(session)
                val status = JSONObject(body).optString("status")
                val updatedAt = JSONObject(body).optLong("updatedAt", System.currentTimeMillis())
                synchronized(lock) {
                    orders[orderId]?.put("status", status)?.put("updatedAt", updatedAt)
                }
                broadcast("KDS_STATUS_CHANGED", JSONObject().put("orderId", orderId).put("status", status).put("updatedAt", updatedAt))
                newFixedLengthResponse(Response.Status.OK, "application/json", "{\"ok\":true}")
            }
            uri.startsWith("/tables/") && uri.endsWith("/checkout") && method == Method.POST -> {
                val tableId = uri.removePrefix("/tables/").removeSuffix("/checkout").trim('/')
                val closedAt = System.currentTimeMillis()
                broadcast("TABLE_CLOSED", JSONObject().put("tableId", tableId).put("closedAt", closedAt))
                newFixedLengthResponse(Response.Status.OK, "application/json", "{\"ok\":true}")
            }
            else -> newFixedLengthResponse(Response.Status.NOT_FOUND, "application/json", "{\"ok\":false}")
        }
    }

    override fun openWebSocket(handshake: IHTTPSession): NanoWSD.WebSocket {
        val ws = LanWebSocket(handshake, this)
        synchronized(lock) { clients.add(ws) }
        return ws
    }

    fun broadcast(type: String, payload: JSONObject) {
        val msg = JSONObject().put("eventId", java.util.UUID.randomUUID().toString()).put("type", type).put("payload", payload).toString()
        synchronized(lock) {
            val it = clients.iterator()
            while (it.hasNext()) {
                val c = it.next()
                try { c.send(msg) } catch (_: Exception) { it.remove() }
            }
        }
    }

    private fun readBody(session: IHTTPSession): String {
        val len = session.headers["content-length"]?.toIntOrNull() ?: 0
        val buf = ByteArray(len)
        session.inputStream.read(buf, 0, len)
        return String(buf, Charsets.UTF_8)
    }

    inner class LanWebSocket(handshake: IHTTPSession, server: LanHttpServer) : NanoWSD.WebSocket(handshake) {
        override fun onOpen() {}
        override fun onClose(code: NanoWSD.WebSocketFrame.CloseCode?, reason: String?, initiatedByRemote: Boolean) {
            synchronized(lock) { clients.remove(this) }
        }
        override fun onMessage(message: NanoWSD.WebSocketFrame) {}
        override fun onPong(pong: NanoWSD.WebSocketFrame) {}
        override fun onException(exception: java.io.IOException) {
            synchronized(lock) { clients.remove(this) }
        }
    }
}