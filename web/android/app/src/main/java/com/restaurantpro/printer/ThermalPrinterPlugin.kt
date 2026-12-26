package com.restaurantpro.printer

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.BluetoothSocket
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.util.Base64
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.IOException
import java.util.Timer
import java.util.TimerTask
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@SuppressLint("MissingPermission")
@CapacitorPlugin(
    name = "ThermalPrinter",
    permissions = [Permission(strings = [Manifest.permission.BLUETOOTH_CONNECT], alias = "bluetooth")]
)
class ThermalPrinterPlugin : Plugin() {

    companion object {
        private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
        private const val CONNECT_TIMEOUT_MS = 8000L
        private const val BLE_TIMEOUT_MS = 8000L
        private const val BLE_CHUNK_SIZE = 20
        // Common thermal printer BLE services (Goojprt/MPT, Xprinter, ZJ, ESC/POS BLE, etc.)
        private val BLE_SERVICE_HINTS: List<UUID> = listOf(
            UUID.fromString("000018f0-0000-1000-8000-00805f9b34fb"),
            UUID.fromString("0000ff00-0000-1000-8000-00805f9b34fb"),
            UUID.fromString("0000ffe0-0000-1000-8000-00805f9b34fb"),
            UUID.fromString("0000fff0-0000-1000-8000-00805f9b34fb"),
            UUID.fromString("0000fee7-0000-1000-8000-00805f9b34fb"),
            UUID.fromString("0000ae30-0000-1000-8000-00805f9b34fb"),
            UUID.fromString("49535343-fe7d-4ae5-8fa9-9fafd205e455")
        )
        private val BLE_CHARACTERISTIC_HINTS: List<UUID> = listOf(
            UUID.fromString("00002af1-0000-1000-8000-00805f9b34fb"),
            UUID.fromString("0000ff02-0000-1000-8000-00805f9b34fb"),
            UUID.fromString("0000ffe1-0000-1000-8000-00805f9b34fb"),
            UUID.fromString("0000fff2-0000-1000-8000-00805f9b34fb"),
            UUID.fromString("0000ff01-0000-1000-8000-00805f9b34fb"),
            UUID.fromString("0000ae01-0000-1000-8000-00805f9b34fb"),
            UUID.fromString("49535343-8841-43f4-a8d4-ecbe34729bb3")
        )
    }

    private fun hasBluetoothPermission(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
        }
        return true
    }

    private fun resolveOnUi(call: PluginCall, ret: JSObject) {
        val act = activity
        if (act != null) act.runOnUiThread { call.resolve(ret) } else call.resolve(ret)
    }

    @PluginMethod
    fun requestBluetoothPermission(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || hasBluetoothPermission()) {
            val ret = JSObject()
            ret.put("granted", true)
            call.resolve(ret)
            return
        }
        requestPermissionForAlias("bluetooth", call, "bluetoothPermCallback")
    }

    @PermissionCallback
    private fun bluetoothPermCallback(call: PluginCall) {
        val ret = JSObject()
        ret.put("granted", hasBluetoothPermission())
        call.resolve(ret)
    }

    @PluginMethod
    fun openBluetoothSettings(call: PluginCall) {
        val ret = JSObject()
        try {
            val intent = Intent(Settings.ACTION_BLUETOOTH_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            ret.put("ok", true)
        } catch (e: Exception) {
            ret.put("ok", false)
            ret.put("error", "No se pudo abrir la configuración de Bluetooth.")
        }
        call.resolve(ret)
    }

    @PluginMethod
    fun listDevices(call: PluginCall) {
        if (!hasBluetoothPermission()) {
            val ret = JSObject()
            ret.put("ok", false)
            ret.put("permissionDenied", true)
            ret.put("error", "Se necesita permiso de Bluetooth.")
            call.resolve(ret)
            return
        }
        Thread {
            val out = JSObject()
            try {
                val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
                val adapter = manager.adapter
                if (adapter == null) {
                    out.put("ok", false)
                    out.put("error", "Este dispositivo no tiene Bluetooth.")
                } else if (!adapter.isEnabled) {
                    out.put("ok", false)
                    out.put("error", "Activa Bluetooth y vuelve a intentar.")
                } else {
                    val arr = JSArray()
                    val bonded = adapter.bondedDevices ?: emptySet<BluetoothDevice>()
                    for (d in bonded) {
                        val name = try { d.name } catch (_: Exception) { null } ?: "Impresora Bluetooth"
                        val obj = JSObject()
                        obj.put("name", name)
                        obj.put("address", d.address)
                        arr.put(obj)
                    }
                    out.put("ok", true)
                    out.put("devices", arr)
                }
            } catch (e: Exception) {
                out.put("ok", false)
                out.put("error", "No se pudieron leer los dispositivos Bluetooth: " + (e.message ?: ""))
            }
            resolveOnUi(call, out)
        }.start()
    }

    @PluginMethod
    fun printTicket(call: PluginCall) {
        val address = call.getString("address")?.trim()
        val data = call.getString("data")
        if (address.isNullOrEmpty() || data.isNullOrEmpty()) {
            val ret = JSObject()
            ret.put("ok", false)
            ret.put("error", "Selecciona una impresora Bluetooth.")
            call.resolve(ret)
            return
        }
        if (!hasBluetoothPermission()) {
            val ret = JSObject()
            ret.put("ok", false)
            ret.put("permissionDenied", true)
            ret.put("error", "Se necesita permiso de Bluetooth.")
            call.resolve(ret)
            return
        }
        Thread {
            val out = JSObject()
            var socket: BluetoothSocket? = null
            try {
                val bytes = Base64.decode(data, Base64.DEFAULT)
                val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
                val adapter = manager.adapter
                if (adapter == null) throw IOException("Este dispositivo no tiene Bluetooth.")
                if (!adapter.isEnabled) throw IOException("Activa Bluetooth y vuelve a intentar.")
                try { adapter.cancelDiscovery() } catch (_: Exception) { }
                val device = adapter.getRemoteDevice(address)
                val deviceType = device.type
                val errors = ArrayList<String>()
                var printed = false
                var mode = ""
                // Generic compatibility: try both Classic SPP and BLE for ANY thermal printer.
                // Order depends on the reported device type; the other transport is used as fallback.
                val bleFirst = deviceType == BluetoothDevice.DEVICE_TYPE_LE
                fun trySpp(): Boolean {
                    return try {
                        val s = connectSocket(device, CONNECT_TIMEOUT_MS, deviceType != BluetoothDevice.DEVICE_TYPE_LE)
                        socket = s
                        writeToSocket(s, bytes)
                        true
                    } catch (e: Exception) {
                        errors.add("Bluetooth clasico: " + (e.message ?: "sin respuesta"))
                        try { socket?.close() } catch (_: Exception) { }
                        socket = null
                        false
                    }
                }
                fun tryBle(): Boolean {
                    val ok = printViaBle(device, bytes)
                    if (!ok) errors.add("Bluetooth LE: sin respuesta")
                    return ok
                }
                if (bleFirst) {
                    if (tryBle()) { printed = true; mode = "BLE" }
                    else if (trySpp()) { printed = true; mode = "SPP" }
                } else {
                    if (trySpp()) { printed = true; mode = "SPP" }
                    else if (tryBle()) { printed = true; mode = "BLE" }
                }
                if (!printed) throw IOException(errors.joinToString(" | "))
                try { Thread.sleep(350) } catch (_: InterruptedException) { }
                out.put("ok", true)
                out.put("mode", mode)
            } catch (e: Exception) {
                out.put("ok", false)
                out.put("error", "No se pudo conectar con la impresora. Verifica que esté encendida, emparejada y cerca." + (if (!e.message.isNullOrBlank()) " (" + e.message + ")" else ""))
            } finally {
                try { socket?.close() } catch (_: Exception) { }
            }
            resolveOnUi(call, out)
        }.start()
    }

    private fun writeToSocket(socket: BluetoothSocket, bytes: ByteArray) {
        val output = socket.outputStream
        var offset = 0
        // Small chunks with a short pause work better on low-cost thermal printers.
        while (offset < bytes.size) {
            val len = minOf(256, bytes.size - offset)
            output.write(bytes, offset, len)
            output.flush()
            offset += len
            if (offset < bytes.size) {
                try { Thread.sleep(20) } catch (_: InterruptedException) { }
            }
        }
        output.flush()
    }

    private fun connectSocket(device: BluetoothDevice, timeoutMs: Long, allowReflection: Boolean): BluetoothSocket {
        val candidates = ArrayList<() -> BluetoothSocket>()
        candidates.add { device.createRfcommSocketToServiceRecord(SPP_UUID) }
        candidates.add { device.createInsecureRfcommSocketToServiceRecord(SPP_UUID) }
        if (allowReflection) {
            candidates.add { createReflectedSocket(device, "createRfcommSocket", 1) }
            candidates.add { createReflectedSocket(device, "createInsecureRfcommSocket", 1) }
        }
        var lastError: Exception? = null
        for (factory in candidates) {
            var sock: BluetoothSocket? = null
            try {
                sock = factory()
                val timer = Timer(true)
                timer.schedule(object : TimerTask() {
                    override fun run() { try { sock?.close() } catch (_: Exception) { } }
                }, timeoutMs)
                try {
                    sock.connect()
                } finally {
                    timer.cancel()
                }
                return sock
            } catch (e: Exception) {
                lastError = e
                try { sock?.close() } catch (_: Exception) { }
            }
        }
        throw IOException(lastError?.message ?: "Conexión Bluetooth rechazada")
    }

    private fun createReflectedSocket(device: BluetoothDevice, methodName: String, channel: Int): BluetoothSocket {
        try {
            val method = device.javaClass.getMethod(methodName, Int::class.javaPrimitiveType)
            return method.invoke(device, channel) as BluetoothSocket
        } catch (e: Exception) {
            throw IOException("No disponible: $methodName", e)
        }
    }

    @Suppress("DEPRECATION")
    private fun printViaBle(device: BluetoothDevice, bytes: ByteArray): Boolean {
        val readyLatch = CountDownLatch(1)
        val writeLock = Object()
        var connected = false
        var servicesReady = false
        var pendingWriteLatch: CountDownLatch? = null
        var lastWriteStatus = BluetoothGatt.GATT_FAILURE

        val callback = object : BluetoothGattCallback() {
            override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
                if (newState == BluetoothProfile.STATE_CONNECTED) {
                    connected = true
                    try {
                        if (!gatt.discoverServices()) readyLatch.countDown()
                    } catch (_: Exception) {
                        readyLatch.countDown()
                    }
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    readyLatch.countDown()
                }
            }

            override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
                servicesReady = status == BluetoothGatt.GATT_SUCCESS
                readyLatch.countDown()
            }

            override fun onCharacteristicWrite(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic, status: Int) {
                synchronized(writeLock) {
                    lastWriteStatus = status
                    pendingWriteLatch?.countDown()
                }
            }
        }

        var gatt: BluetoothGatt? = null
        try {
            gatt = device.connectGatt(context, false, callback, BluetoothDevice.TRANSPORT_LE) ?: return false
            if (!readyLatch.await(BLE_TIMEOUT_MS, TimeUnit.MILLISECONDS)) return false
            if (!connected || !servicesReady) return false
            val characteristic = findWritableCharacteristic(gatt) ?: return false
            val supportsWriteWithResponse = (characteristic.properties and BluetoothGattCharacteristic.PROPERTY_WRITE) != 0
            val writeType = if (supportsWriteWithResponse) {
                BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
            } else {
                BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
            }

            var offset = 0
            while (offset < bytes.size) {
                val len = minOf(BLE_CHUNK_SIZE, bytes.size - offset)
                val chunk = bytes.copyOfRange(offset, offset + len)
                characteristic.value = chunk
                characteristic.writeType = writeType
                if (supportsWriteWithResponse) {
                    val latch = CountDownLatch(1)
                    synchronized(writeLock) {
                        lastWriteStatus = BluetoothGatt.GATT_FAILURE
                        pendingWriteLatch = latch
                    }
                    val started = try { gatt.writeCharacteristic(characteristic) } catch (_: Exception) { false }
                    if (!started) {
                        synchronized(writeLock) { pendingWriteLatch = null }
                        return false
                    }
                    val done = latch.await(3000, TimeUnit.MILLISECONDS)
                    val ok = synchronized(writeLock) {
                        pendingWriteLatch = null
                        done && lastWriteStatus == BluetoothGatt.GATT_SUCCESS
                    }
                    if (!ok) return false
                } else {
                    val started = try { gatt.writeCharacteristic(characteristic) } catch (_: Exception) { false }
                    if (!started) return false
                    try { Thread.sleep(50) } catch (_: InterruptedException) { }
                }
                offset += len
            }
            try { Thread.sleep(300) } catch (_: InterruptedException) { }
            return true
        } catch (_: Exception) {
            return false
        } finally {
            try { gatt?.disconnect() } catch (_: Exception) { }
            try { gatt?.close() } catch (_: Exception) { }
        }
    }

    private fun findWritableCharacteristic(gatt: BluetoothGatt): BluetoothGattCharacteristic? {
        var best: BluetoothGattCharacteristic? = null
        var bestScore = 0
        for (service in gatt.services) {
            for (ch in service.characteristics) {
                val writable = (ch.properties and BluetoothGattCharacteristic.PROPERTY_WRITE) != 0 ||
                    (ch.properties and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0
                if (!writable) continue
                var score = 1
                if (BLE_SERVICE_HINTS.contains(service.uuid)) score += 2
                if (BLE_CHARACTERISTIC_HINTS.contains(ch.uuid)) score += 4
                if (score > bestScore) {
                    best = ch
                    bestScore = score
                }
            }
        }
        return best
    }
}
