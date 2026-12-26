package com.restaurantpro.files

import android.app.Activity
import android.content.Intent
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Opens the Android system "Save as" picker (Storage Access Framework) so the user
 * chooses where to store the backup file.
 */
@CapacitorPlugin(name = "FileSaver")
class FileSaverPlugin : Plugin() {

    private var pendingData: String = ""

    @PluginMethod
    fun saveText(call: PluginCall) {
        val data = call.getString("data")
        val filename = call.getString("filename") ?: "respaldo.json"
        val mime = call.getString("mime") ?: "application/json"
        if (data == null) {
            val ret = JSObject()
            ret.put("ok", false)
            ret.put("error", "Sin datos para guardar.")
            call.resolve(ret)
            return
        }
        pendingData = data
        try {
            val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = mime
                putExtra(Intent.EXTRA_TITLE, filename)
            }
            startActivityForResult(call, intent, "onSaveResult")
        } catch (e: Exception) {
            pendingData = ""
            val ret = JSObject()
            ret.put("ok", false)
            ret.put("error", "No se pudo abrir el selector de archivos: " + (e.message ?: ""))
            call.resolve(ret)
        }
    }

    @ActivityCallback
    fun onSaveResult(call: PluginCall?, result: androidx.activity.result.ActivityResult) {
        val c = call ?: return
        val ret = JSObject()
        try {
            if (result.resultCode != Activity.RESULT_OK) {
                ret.put("ok", false)
                ret.put("canceled", true)
                c.resolve(ret)
                return
            }
            val uri = result.data?.data
            if (uri == null) {
                ret.put("ok", false)
                ret.put("error", "No se eligió una ubicación.")
                c.resolve(ret)
                return
            }
            context.contentResolver.openOutputStream(uri)?.use { out ->
                out.write(pendingData.toByteArray(Charsets.UTF_8))
                out.flush()
            } ?: throw IllegalStateException("No se pudo abrir el archivo destino")
            ret.put("ok", true)
            ret.put("path", uri.toString())
        } catch (e: Exception) {
            ret.put("ok", false)
            ret.put("error", "No se pudo guardar el archivo: " + (e.message ?: ""))
        } finally {
            pendingData = ""
        }
        c.resolve(ret)
    }
}
