package io.github.hyper22022.linkdash.wear

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.LruCache
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

// ---------------------------------------------------------------- Datenmodell (Antwort von GET /api/watch)

data class WLink(val id: String, val title: String, val url: String, val icon: String)

data class WGroup(val title: String, val emoji: String, val icon: String, val links: List<WLink>)

data class WBoard(
    val id: String,
    val name: String,
    val emoji: String,
    val icon: String,
    val parent: String,
    val inbox: Boolean,
    val own: Boolean,
    val groups: List<WGroup>,
) {
    val linkCount: Int get() = groups.sumOf { it.links.size }
}

data class WData(val user: String, val appTitle: String, val version: String, val boards: List<WBoard>) {
    fun board(id: String): WBoard? = boards.firstOrNull { it.id == id }

    fun children(id: String): List<WBoard> = boards.filter { it.parent == id }

    /** Reihenfolge wie in der Leiste: „Unsortiert“ (nur wenn gefüllt), eigene Seiten, geteilte Seiten. */
    fun topBoards(): List<WBoard> {
        val top = boards.filter { it.parent.isEmpty() }
        val inbox = top.filter { it.inbox && it.linkCount > 0 }
        return inbox + top.filter { !it.inbox && it.own } + top.filter { !it.inbox && !it.own }
    }

    companion object {
        private fun JSONObject.s(key: String): String = optString(key, "").let { if (it == "null") "" else it }

        private fun <T : Any> JSONArray?.mapObjects(f: (JSONObject) -> T): List<T> {
            if (this == null) return emptyList()
            return (0 until length()).mapNotNull { i -> optJSONObject(i)?.let(f) }
        }

        fun parse(raw: String): WData {
            val o = JSONObject(raw)
            val boards = o.optJSONArray("boards").mapObjects { b ->
                WBoard(
                    id = b.s("id"),
                    name = b.s("name").ifBlank { "Ohne Namen" },
                    emoji = b.s("emoji"),
                    icon = b.s("icon"),
                    parent = b.s("parent"),
                    inbox = b.optBoolean("inbox"),
                    own = b.optBoolean("own", true),
                    groups = b.optJSONArray("groups").mapObjects { g ->
                        WGroup(
                            title = g.s("title"),
                            emoji = g.s("emoji"),
                            icon = g.s("icon"),
                            links = g.optJSONArray("links").mapObjects { l ->
                                WLink(id = l.s("id"), title = l.s("title").ifBlank { l.s("url") }, url = l.s("url"), icon = l.s("icon"))
                            }.filter { it.url.startsWith("http://", true) || it.url.startsWith("https://", true) },
                        )
                    }.filter { it.links.isNotEmpty() },
                )
            }.filter { it.id.isNotEmpty() }
            return WData(user = o.s("user"), appTitle = o.s("appTitle"), version = o.s("version"), boards = boards)
        }
    }
}

// ---------------------------------------------------------------- Einstellungen und Zwischenspeicher

class Prefs(ctx: Context) {
    private val sp = ctx.getSharedPreferences("linkdash", Context.MODE_PRIVATE)
    private val cacheFile = File(ctx.filesDir, "watch.json")

    var server: String
        get() = sp.getString("server", "") ?: ""
        set(v) = sp.edit().putString("server", v).apply()
    var token: String
        get() = sp.getString("token", "") ?: ""
        set(v) = sp.edit().putString("token", v).apply()
    var user: String
        get() = sp.getString("user", "") ?: ""
        set(v) = sp.edit().putString("user", v).apply()
    var closeAfterOpen: Boolean
        get() = sp.getBoolean("closeAfterOpen", false)
        set(v) = sp.edit().putBoolean("closeAfterOpen", v).apply()
    var autoUpdate: Boolean
        get() = sp.getBoolean("autoUpdate", true)
        set(v) = sp.edit().putBoolean("autoUpdate", v).apply()
    var lastUpdateCheck: Long
        get() = sp.getLong("lastUpdateCheck", 0L)
        set(v) = sp.edit().putLong("lastUpdateCheck", v).apply()

    fun readCache(): String? = try { cacheFile.takeIf { it.exists() }?.readText() } catch (e: IOException) { null }

    fun writeCache(raw: String?) {
        try {
            if (raw == null) cacheFile.delete() else cacheFile.writeText(raw)
        } catch (e: IOException) { /* Zwischenspeicher ist optional */ }
    }
}

/** „bookmarks.example.de“ → „https://bookmarks.example.de“, Schrägstriche am Ende weg. Ungültig → null. */
fun normalizeServer(input: String): String? {
    var s = input.trim().replace(" ", "").trimEnd('/')
    if (s.isEmpty()) return null
    if (!s.contains("://")) s = "https://$s"
    val u = Uri.parse(s)
    val scheme = u.scheme?.lowercase()
    if ((scheme != "https" && scheme != "http") || u.host.isNullOrEmpty()) return null
    return s
}

// ---------------------------------------------------------------- Server-Zugriff

class ApiError(message: String, val status: Int = 0) : Exception(message)

object Api {
    private const val UA = "LinkDashWear"

    private fun request(url: String, method: String, token: String?, body: String?): String {
        val c = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 10_000
            readTimeout = 20_000
            instanceFollowRedirects = false
            setRequestProperty("User-Agent", UA)
            setRequestProperty("Accept", "application/json")
            setRequestProperty("X-LinkDash", "1")
            if (token != null) setRequestProperty("Authorization", "Bearer $token")
            if (body != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
            }
        }
        try {
            if (body != null) c.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val status = c.responseCode
            val text = (if (status in 200..299) c.inputStream else c.errorStream)?.use { it.readBytes().toString(Charsets.UTF_8) } ?: ""
            if (status in 300..399) throw ApiError("Weiterleitung – bitte die Server-Adresse mit https:// prüfen.", status)
            if (status !in 200..299) {
                val msg = try { JSONObject(text).optString("error") } catch (e: Exception) { "" }
                throw ApiError(msg.ifBlank { "Fehler $status vom Server" }, status)
            }
            return text
        } finally {
            c.disconnect()
        }
    }

    /** Kopplungscode gegen einen Lese-Zugang tauschen. Rückgabe: Token und Benutzername. */
    suspend fun pair(server: String, code: String, deviceName: String): Pair<String, String> = withContext(Dispatchers.IO) {
        val body = JSONObject().put("code", code).put("name", deviceName).put("scope", "read").toString()
        val o = JSONObject(request("$server/api/ext/pair", "POST", null, body))
        val token = o.optString("token")
        if (token.isBlank()) throw ApiError("Unerwartete Antwort vom Server.")
        token to o.optString("user")
    }

    suspend fun load(server: String, token: String): String = withContext(Dispatchers.IO) {
        val raw = request("$server/api/watch", "GET", token, null)
        WData.parse(raw) // prüft das Format, bevor es zwischengespeichert wird
        raw
    }
}

// ---------------------------------------------------------------- Icons (öffentlich unter /icons/<id>.png, unveränderlich)

object IconCache {
    private const val PX = 72
    private val mem = LruCache<String, ImageBitmap>(120)
    private val idPattern = Regex("^[A-Za-z0-9_-]{6,40}$")

    fun peek(id: String): ImageBitmap? = mem.get(id)

    suspend fun load(ctx: Context, server: String, id: String): ImageBitmap? {
        if (!idPattern.matches(id) || server.isEmpty()) return null
        mem.get(id)?.let { return it }
        return withContext(Dispatchers.IO) {
            val dir = File(ctx.cacheDir, "icons").apply { mkdirs() }
            val file = File(dir, "$id.png")
            val bytes: ByteArray? = try {
                if (file.exists()) file.readBytes() else download("$server/icons/$id.png")?.also { file.writeBytes(it) }
            } catch (e: IOException) {
                null
            }
            if (bytes == null) null else decode(bytes)?.also { mem.put(id, it) }
        }
    }

    private fun download(url: String): ByteArray? {
        val c = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 10_000
            readTimeout = 15_000
            setRequestProperty("User-Agent", "LinkDashWear")
        }
        return try {
            if (c.responseCode != 200) null else c.inputStream.use { it.readBytes() }
        } finally {
            c.disconnect()
        }
    }

    private fun decode(bytes: ByteArray): ImageBitmap? {
        val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
        val scaled = if (bmp.width > PX || bmp.height > PX) {
            val f = PX.toFloat() / maxOf(bmp.width, bmp.height)
            Bitmap.createScaledBitmap(bmp, maxOf(1, (bmp.width * f).toInt()), maxOf(1, (bmp.height * f).toInt()), true)
        } else bmp
        return scaled.asImageBitmap()
    }

    fun clear(ctx: Context) {
        mem.evictAll()
        File(ctx.cacheDir, "icons").listFiles()?.forEach { it.delete() }
    }
}
