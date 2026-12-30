package com.restaurantpro.lan

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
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
import java.util.Collections
import java.util.concurrent.ConcurrentHashMap

class LanServerService : Service() {

    private var server: LanHttpServer? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null
    private var nsdManager: NsdManager? = null
    private var nsdListener: NsdManager.RegistrationListener? = null

    companion object {
        const val CHANNEL_ID = "lan_server"
        const val ALERT_CHANNEL_ID = "alerts"
        const val NOTIF_ID = 42
        const val EXTRA_PORT = "port"
        const val EXTRA_TOKEN = "token"
        const val NSD_SERVICE_TYPE = "_restaurantmovil._tcp."
        const val NSD_SERVICE_NAME = "RestaurantMovil-CAJA"
        val clientDevices = ConcurrentHashMap<String, JSONObject>()
        val clientSockets = ConcurrentHashMap<NanoWSD.WebSocket, String>()
        private val SKIP_IFACE_PREFIXES = listOf("lo", "rmnet", "ccmni", "tun", "ppp", "p2p", "dummy", "sit", "ip6tnl", "usb", "bt", "wg", "v4-")
        private val PREFERRED_IFACE_PREFIXES = listOf("wlan", "eth", "swlan", "ap", "wifi")
        @Volatile var appContext: Context? = null
        @Volatile var running = false
        @Volatile var currentIp = ""
        @Volatile var currentPort = 0
        var onOrderReceived: ((org.json.JSONObject) -> Unit)? = null
        var onKdsStatus: ((org.json.JSONObject) -> Unit)? = null
        var onAccountClosed: ((org.json.JSONObject) -> Unit)? = null
        var onSaleCreated: ((org.json.JSONObject) -> Unit)? = null

        // Pick the Wi-Fi/Ethernet IPv4 address, ignoring mobile data, VPN and other virtual interfaces.
        fun pickLanIp(): String {
            var fallback = ""
            try {
                val ifaces = NetworkInterface.getNetworkInterfaces() ?: return ""
                val all = Collections.list(ifaces).sortedBy { iface ->
                    val n = iface.name.lowercase()
                    if (PREFERRED_IFACE_PREFIXES.any { n.startsWith(it) }) 0 else 1
                }
                for (iface in all) {
                    val n = iface.name.lowercase()
                    if (SKIP_IFACE_PREFIXES.any { n.startsWith(it) }) continue
                    if (!iface.isUp) continue
                    val addrs = Collections.list(iface.inetAddresses)
                    for (addr in addrs) {
                        if (addr is Inet4Address && !addr.isLoopbackAddress) {
                            val ip = addr.hostAddress ?: continue
                            if (ip.startsWith("169.254.")) continue
                            if (PREFERRED_IFACE_PREFIXES.any { n.startsWith(it) }) return ip
                            if (fallback.isBlank()) fallback = ip
                        }
                    }
                }
            } catch (_: Exception) { }
            return fallback
        }
        fun showAlert(title: String, message: String) {
            val ctx = appContext ?: return
            val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val ch = NotificationChannel(ALERT_CHANNEL_ID, "Alertas", NotificationManager.IMPORTANCE_DEFAULT)
                nm.createNotificationChannel(ch)
            }
            val notif = NotificationCompat.Builder(ctx, ALERT_CHANNEL_ID)
                .setContentTitle(title)
                .setContentText(message)
                .setSmallIcon(android.R.drawable.stat_sys_warning)
                .setAutoCancel(true)
                .build()
            nm.notify((System.currentTimeMillis() % Int.MAX_VALUE).toInt(), notif)
        }

    }

    override fun onCreate() {
        super.onCreate()
        appContext = applicationContext
        createChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val port = intent?.getIntExtra(EXTRA_PORT, 8099) ?: 8099
        val token = intent?.getStringExtra(EXTRA_TOKEN)
        startForeground(NOTIF_ID, buildNotification(port))
        acquireLocks()
        if (server == null) {
            try {
                val s = LanHttpServer(port, token)
                // Timeout 0: keep sockets (including WebSockets) open when there is no traffic.
                s.start(0, false)
                server = s
                running = true
                currentPort = port
                currentIp = pickLanIp()
                registerNsd(port)
            } catch (e: Exception) {
                server = null
                running = false
                currentIp = ""
                currentPort = 0
                android.util.Log.e("LanServer", "No se pudo iniciar el servidor LAN", e)
            }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        try { server?.stop() } catch (_: Exception) { }
        server = null
        unregisterNsd()
        running = false
        currentIp = ""
        currentPort = 0
        releaseLocks()
        super.onDestroy()
    }

    // Advertise the server on the local network so client devices can find it when the IP changes.
    private fun registerNsd(port: Int) {
        try {
            unregisterNsd()
            val mgr = applicationContext.getSystemService(Context.NSD_SERVICE) as NsdManager
            val info = NsdServiceInfo().apply {
                serviceName = NSD_SERVICE_NAME
                serviceType = NSD_SERVICE_TYPE
                this.port = port
            }
            val listener = object : NsdManager.RegistrationListener {
                override fun onServiceRegistered(serviceInfo: NsdServiceInfo) { currentIp = pickLanIp() }
                override fun onRegistrationFailed(serviceInfo: NsdServiceInfo, errorCode: Int) { }
                override fun onServiceUnregistered(serviceInfo: NsdServiceInfo) { }
                override fun onUnregistrationFailed(serviceInfo: NsdServiceInfo, errorCode: Int) { }
            }
            mgr.registerService(info, NsdManager.PROTOCOL_DNS_SD, listener)
            nsdManager = mgr
            nsdListener = listener
        } catch (_: Exception) { }
    }

    private fun unregisterNsd() {
        try { nsdListener?.let { nsdManager?.unregisterService(it) } } catch (_: Exception) { }
        nsdManager = null
        nsdListener = null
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
            .setContentTitle("Restaurant Movil - Servidor LAN")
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
}

class LanHttpServer(port: Int, private val token: String?) : NanoWSD("0.0.0.0", port) {

    private val orders = ConcurrentHashMap<String, JSONObject>()
    private val sales = ConcurrentHashMap<String, JSONObject>()
    private val lock = Any()
    private var catalog: JSONObject = JSONObject()

    fun snapshotJson(): JSONObject {
        val arr = JSONArray()
        val salesArr = JSONArray()
        val cat: JSONObject
        synchronized(lock) {
            orders.values.forEach { arr.put(it) }
            sales.values.forEach { salesArr.put(it) }
            cat = catalog
        }
        return JSONObject().put("orders", arr).put("sales", salesArr).put("tables", JSONArray()).put("catalog", cat).put("clients", clientListJson())
    }

    fun clientListJson(): JSONArray {
        val arr = JSONArray()
        synchronized(lock) {
            LanServerService.clientDevices.values.forEach { info ->
                if (info.optString("role") != "CAJA") arr.put(info)
            }
        }
        return arr
    }

    override fun serve(session: IHTTPSession): Response {
        val upgrade = session.headers["upgrade"]
        if (upgrade != null && upgrade.equals("websocket", ignoreCase = true)) {
            return super.serve(session)
        }
        val uri = session.uri
        val method = session.method
        if (method == Method.OPTIONS) {
            val r = newFixedLengthResponse(Response.Status.NO_CONTENT, MIME_PLAINTEXT, "")
            addCors(r)
            return r
        }
        val resp = when {
            uri == "/health" && method == Method.GET -> newFixedLengthResponse(Response.Status.OK, "application/json", "{\"ok\":true}")
            uri == "/pair" && method == Method.POST -> {
                val body = readBody(session)
                val t = try { JSONObject(body).optString("token", "") } catch (_: Exception) { "" }
                if (token != null && token != t) newFixedLengthResponse(Response.Status.UNAUTHORIZED, "application/json", "{\"ok\":false}")
                else newFixedLengthResponse(Response.Status.OK, "application/json", "{\"ok\":true}")
            }
            uri == "/snapshot" && method == Method.GET -> {
                newFixedLengthResponse(Response.Status.OK, "application/json", snapshotJson().toString())
            }
            uri == "/orders" && method == Method.POST -> {
                val body = readBody(session)
                val obj = try { JSONObject(body) } catch (_: Exception) { null }
                if (obj == null) {
                    newFixedLengthResponse(Response.Status.BAD_REQUEST, "application/json", "{\"ok\":false}")
                } else {
                    val id = obj.optString("orderId")
                    var isNew = false
                    synchronized(lock) {
                        if (id.isNotBlank() && !orders.containsKey(id)) { orders[id] = obj; isNew = true }
                    }
                    if (isNew) {
                        LanServerService.onOrderReceived?.invoke(obj)
                        broadcast("ORDER_CREATED", obj)
                    }
                    newFixedLengthResponse(Response.Status.OK, "application/json", "{\"ok\":true,\"orderId\":\"$id\"}")
                }
            }
            uri.startsWith("/kds/") && uri.endsWith("/status") && method == Method.PATCH -> {
                val orderId = uri.removePrefix("/kds/").removeSuffix("/status").trim('/')
                val body = readBody(session)
                val parsed = try { JSONObject(body) } catch (_: Exception) { JSONObject() }
                val status = parsed.optString("status")
                val updatedAt = parsed.optLong("updatedAt", System.currentTimeMillis())
                synchronized(lock) {
                    orders[orderId]?.put("status", status)?.put("updatedAt", updatedAt)
                }
                val evt = JSONObject().put("orderId", orderId).put("status", status).put("updatedAt", updatedAt)
                LanServerService.onKdsStatus?.invoke(evt)
                broadcast("KDS_STATUS_CHANGED", evt)
                newFixedLengthResponse(Response.Status.OK, "application/json", "{\"ok\":true}")
            }
            uri == "/catalog" && method == Method.POST -> {
                val body = readBody(session)
                val obj = try { JSONObject(body) } catch (_: Exception) { null }
                if (obj == null) {
                    newFixedLengthResponse(Response.Status.BAD_REQUEST, "application/json", "{\"ok\":false}")
                } else {
                    synchronized(lock) { catalog = obj }
                    broadcast("CATALOG_UPDATED", obj)
                    newFixedLengthResponse(Response.Status.OK, "application/json", "{\"ok\":true}")
                }
            }
            uri == "/reset" && method == Method.POST -> {
                synchronized(lock) { orders.clear(); sales.clear(); catalog = JSONObject() }
                broadcast("SNAPSHOT", snapshotJson())
                newFixedLengthResponse(Response.Status.OK, "application/json", "{\"ok\":true}")
            }
            uri.startsWith("/tables/") && uri.endsWith("/close-account") && method == Method.POST -> {
                val tableId = uri.removePrefix("/tables/").removeSuffix("/close-account").trim('/')
                val body = readBody(session)
                val parsed = try { JSONObject(body) } catch (_: Exception) { JSONObject() }
                val closedAt = parsed.optLong("closedAt", System.currentTimeMillis())
                val orderIds = JSONArray()
                val removedOrderIds = JSONArray()
                var mergedOrder: JSONObject? = null
                synchronized(lock) {
                    val tableOrders = orders.values.filter { it.optString("tableId") == tableId }.sortedBy { it.optLong("createdAt") }
                    if (tableOrders.size <= 1) {
                        for (o in tableOrders) {
                            o.put("accountClosed", true)
                            o.put("accountClosedAt", closedAt)
                            orderIds.put(o.optString("orderId"))
                        }
                        mergedOrder = tableOrders.firstOrNull()
                    } else {
                        val rep = tableOrders.first()
                        val mergedItems = JSONArray()
                        for (o in tableOrders) {
                            val its = o.optJSONArray("items")
                            if (its != null) for (i in 0 until its.length()) mergedItems.put(its.get(i))
                        }
                        rep.put("items", mergedItems)
                        rep.put("accountClosed", true)
                        rep.put("accountClosedAt", closedAt)
                        rep.put("status", tableOrders.last().optString("status"))
                        rep.put("updatedAt", closedAt)
                        for (o in tableOrders.drop(1)) {
                            orders.remove(o.optString("orderId"))
                            removedOrderIds.put(o.optString("orderId"))
                        }
                        orderIds.put(rep.optString("orderId"))
                        mergedOrder = rep
                    }
                }
                val evt = JSONObject().put("tableId", tableId).put("orderIds", orderIds).put("closedAt", closedAt)
                    .put("removedOrderIds", removedOrderIds)
                if (mergedOrder != null) evt.put("mergedOrder", mergedOrder)
                if (mergedOrder != null) evt.put("mergedOrderId", mergedOrder!!.optString("orderId"))
                LanServerService.onAccountClosed?.invoke(evt)
                broadcast("TABLE_ACCOUNT_CLOSED", evt)
                newFixedLengthResponse(Response.Status.OK, "application/json", JSONObject().put("ok", true).put("orderIds", orderIds).toString())
            }
            uri == "/pay" && method == Method.POST -> {
                val body = readBody(session)
                val parsed = try { JSONObject(body) } catch (_: Exception) { null }
                val sale = parsed?.optJSONObject("sale")
                if (sale == null || sale.optString("saleId").isBlank()) {
                    newFixedLengthResponse(Response.Status.BAD_REQUEST, "application/json", "{\"ok\":false}")
                } else {
                    val orderIds = parsed.optJSONArray("orderIds") ?: sale.optJSONArray("orderIds") ?: JSONArray()
                    val chargedAt = sale.optLong("createdAt", System.currentTimeMillis())
                    synchronized(lock) {
                        for (i in 0 until orderIds.length()) {
                            val id = orderIds.optString(i)
                            if (id.isNotBlank()) {
                                orders[id]?.put("charged", true)?.put("chargedAt", chargedAt)
                            }
                        }
                        sales[sale.optString("saleId")] = sale
                    }
                    val payload = JSONObject().put("sale", sale).put("orderIds", orderIds)
                    LanServerService.onSaleCreated?.invoke(payload)
                    broadcast("SALE_CREATED", payload)
                    newFixedLengthResponse(Response.Status.OK, "application/json", JSONObject().put("ok", true).put("saleId", sale.optString("saleId")).toString())
                }
            }
            uri == "/clients" && method == Method.GET -> {
                newFixedLengthResponse(Response.Status.OK, "application/json", JSONObject().put("clients", clientListJson()).toString())
            }
            uri == "/notify" && method == Method.POST -> {
                val body = readBody(session)
                val parsed = try { JSONObject(body) } catch (_: Exception) { null }
                val title = parsed?.optString("title") ?: ""
                val message = parsed?.optString("message") ?: ""
                if (title.isNotBlank()) LanServerService.showAlert(title, message)
                newFixedLengthResponse(Response.Status.OK, "application/json", "{\"ok\":true}")
            }
            uri.startsWith("/tables/") && uri.endsWith("/checkout") && method == Method.POST -> {
                val tableId = uri.removePrefix("/tables/").removeSuffix("/checkout").trim('/')
                val closedAt = System.currentTimeMillis()
                synchronized(lock) {
                    val iterator = orders.entries.iterator()
                    while (iterator.hasNext()) {
                        val e = iterator.next()
                        if (e.value.optString("tableId") == tableId) iterator.remove()
                    }
                }
                broadcast("TABLE_CLOSED", JSONObject().put("tableId", tableId).put("closedAt", closedAt))
                newFixedLengthResponse(Response.Status.OK, "application/json", "{\"ok\":true}")
            }
            else -> newFixedLengthResponse(Response.Status.NOT_FOUND, "application/json", "{\"ok\":false}")
        }
        addCors(resp)
        return resp
    }

    private fun addCors(resp: Response) {
        resp.addHeader("Access-Control-Allow-Origin", "*")
        resp.addHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS")
        resp.addHeader("Access-Control-Allow-Headers", "Content-Type, X-Event-Id")
    }

    override fun openWebSocket(handshake: IHTTPSession): NanoWSD.WebSocket {
        val deviceId = handshake.parms["deviceId"] ?: "desconocido"
        val role = handshake.parms["role"] ?: "desconocido"
        val deviceName = handshake.parms["deviceName"] ?: ""
        val ws = LanWebSocket(handshake, this, deviceId, role, deviceName)
        synchronized(lock) {
            LanServerService.clientDevices[deviceId] = JSONObject().put("deviceId", deviceId).put("role", role).put("deviceName", deviceName).put("connectedAt", System.currentTimeMillis())
            LanServerService.clientSockets[ws] = deviceId
        }
        return ws
    }

    fun broadcast(type: String, payload: JSONObject) {
        val msg = JSONObject()
            .put("eventId", java.util.UUID.randomUUID().toString())
            .put("type", type)
            .put("payload", payload)
            .toString()
        synchronized(lock) {
            val it = LanServerService.clientSockets.keys.iterator()
            while (it.hasNext()) {
                val c = it.next()
                try { c.send(msg) } catch (_: Exception) { val d = LanServerService.clientSockets.remove(c); it.remove(); if (d != null) LanServerService.clientDevices.remove(d) }
            }
        }
    }

    private fun readBody(session: IHTTPSession): String {
        return try {
            val len = session.headers["content-length"]?.toIntOrNull() ?: 0
            if (len <= 0) return ""
            val buf = ByteArray(len)
            var total = 0
            val input = session.inputStream
            while (total < len) {
                val read = input.read(buf, total, len - total)
                if (read <= 0) break
                total += read
            }
            String(buf, 0, total, Charsets.UTF_8)
        } catch (_: Exception) {
            ""
        }
    }

    inner class LanWebSocket(handshake: IHTTPSession, server: LanHttpServer, val deviceId: String, val role: String, val deviceName: String = "") : NanoWSD.WebSocket(handshake) {
        override fun onOpen() {
            try {
                val msg = JSONObject()
                    .put("eventId", java.util.UUID.randomUUID().toString())
                    .put("type", "SNAPSHOT")
                    .put("payload", this@LanHttpServer.snapshotJson())
                    .toString()
                send(msg)
            } catch (_: Exception) { }
            this@LanHttpServer.broadcast("CLIENTS_CHANGED", JSONObject().put("clients", this@LanHttpServer.clientListJson()))
        }
        override fun onClose(code: NanoWSD.WebSocketFrame.CloseCode?, reason: String?, initiatedByRemote: Boolean) {
            synchronized(lock) { LanServerService.clientDevices.remove(this.deviceId); LanServerService.clientSockets.remove(this) }
            broadcast("CLIENTS_CHANGED", JSONObject().put("clients", clientListJson()))
        }
        override fun onMessage(message: NanoWSD.WebSocketFrame) { }
        override fun onPong(pong: NanoWSD.WebSocketFrame) { }
        override fun onException(exception: java.io.IOException) {
            synchronized(lock) { LanServerService.clientDevices.remove(this.deviceId); LanServerService.clientSockets.remove(this) }
            broadcast("CLIENTS_CHANGED", JSONObject().put("clients", clientListJson()))
        }
    }
}
