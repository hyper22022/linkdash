package io.github.hyper22022.linkdash.wear

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.widget.Toast
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/** Neue Version der Uhr-App im neuesten GitHub-Release. */
data class AppUpdate(val version: String, val url: String, val size: Long, val sha256: String?)

/**
 * Selbst-Update über GitHub: neuestes Release prüfen, APK laden, Größe und SHA-256 prüfen,
 * dann über den Paket-Installer von Android installieren (die Uhr fragt einmal nach Bestätigung).
 * Android installiert das Update nur, wenn es mit demselben Schlüssel signiert ist wie die installierte App.
 */
object Updater {
    private const val REPO = "hyper22022/linkdash"
    private const val UA = "LinkDashWear"

    fun currentVersion(ctx: Context): String = try {
        ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName ?: "0.0.0"
    } catch (e: Exception) {
        "0.0.0"
    }

    private fun parts(v: String): List<Int> = v.trim().trimStart('v', 'V').split('.').map { p -> p.takeWhile(Char::isDigit).toIntOrNull() ?: 0 }

    /** true, wenn a neuer ist als b (Vergleich nach Haupt-, Neben-, Patch-Version). */
    fun isNewer(a: String, b: String): Boolean {
        val x = parts(a)
        val y = parts(b)
        for (i in 0 until maxOf(x.size, y.size, 3)) {
            val d = x.getOrElse(i) { 0 } - y.getOrElse(i) { 0 }
            if (d != 0) return d > 0
        }
        return false
    }

    /** Liefert das Update oder null (aktuell bzw. Release noch ohne APK). Wirft bei Netzwerkfehlern. */
    suspend fun check(ctx: Context): AppUpdate? = withContext(Dispatchers.IO) {
        val c = (URL("https://api.github.com/repos/$REPO/releases/latest").openConnection() as HttpURLConnection).apply {
            connectTimeout = 10_000
            readTimeout = 15_000
            setRequestProperty("Accept", "application/vnd.github+json")
            setRequestProperty("User-Agent", UA)
        }
        try {
            if (c.responseCode != 200) throw IOException("GitHub antwortet mit ${c.responseCode}")
            val o = JSONObject(c.inputStream.use { it.readBytes().toString(Charsets.UTF_8) })
            val version = o.optString("tag_name").trimStart('v', 'V')
            if (version.isBlank() || !isNewer(version, currentVersion(ctx))) return@withContext null
            val assets = o.optJSONArray("assets") ?: return@withContext null
            for (i in 0 until assets.length()) {
                val a = assets.optJSONObject(i) ?: continue
                val name = a.optString("name")
                if (!name.startsWith("LinkDashWear-") || !name.endsWith(".apk")) continue
                val digest = a.optString("digest")
                return@withContext AppUpdate(
                    version = version,
                    url = a.optString("browser_download_url"),
                    size = a.optLong("size"),
                    sha256 = if (digest.startsWith("sha256:")) digest.substring(7).lowercase() else null,
                )
            }
            null
        } finally {
            c.disconnect()
        }
    }

    /** APK in den Cache laden und prüfen. onProgress läuft im Hauptthread (0–100). */
    suspend fun download(ctx: Context, u: AppUpdate, onProgress: (Int) -> Unit): File = withContext(Dispatchers.IO) {
        val url = URL(u.url)
        if (url.protocol != "https" || !url.host.endsWith("github.com")) throw IOException("Unerwartete Download-Adresse")
        val file = File(ctx.cacheDir, "linkdash-update.apk")
        val c = (url.openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000
            readTimeout = 30_000
            instanceFollowRedirects = true // GitHub leitet auf seinen Download-Server weiter
            setRequestProperty("User-Agent", UA)
        }
        try {
            if (c.responseCode != 200) throw IOException("Download fehlgeschlagen (${c.responseCode})")
            val md = MessageDigest.getInstance("SHA-256")
            var done = 0L
            var last = -1
            c.inputStream.use { input ->
                file.outputStream().use { out ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        md.update(buf, 0, n)
                        done += n
                        if (u.size > 0) {
                            val pct = (done * 100 / u.size).toInt().coerceIn(0, 100)
                            if (pct != last) {
                                last = pct
                                withContext(Dispatchers.Main) { onProgress(pct) }
                            }
                        }
                    }
                }
            }
            if (u.size > 0 && done != u.size) throw IOException("Download unvollständig")
            val hex = md.digest().joinToString("") { "%02x".format(it) }
            if (u.sha256 != null && hex != u.sha256) throw IOException("Prüfsumme stimmt nicht – Update verworfen")
            file
        } catch (e: Exception) {
            file.delete()
            throw e
        } finally {
            c.disconnect()
        }
    }

    /** Übergibt die APK an den Paket-Installer; das Ergebnis kommt im [InstallReceiver] an. */
    fun install(ctx: Context, apk: File) {
        val installer = ctx.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        params.setAppPackageName(ctx.packageName)
        val id = installer.createSession(params)
        installer.openSession(id).use { session ->
            session.openWrite("linkdash.apk", 0, apk.length()).use { out ->
                apk.inputStream().use { it.copyTo(out) }
                session.fsync(out)
            }
            val intent = Intent(ctx, InstallReceiver::class.java).setPackage(ctx.packageName)
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
            val pending = PendingIntent.getBroadcast(ctx, id, intent, flags)
            session.commit(pending.intentSender)
        }
    }
}

/** Rückmeldung des Paket-Installers: Bestätigungsdialog anzeigen oder Fehler melden. */
class InstallReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                confirmIntent(intent)?.let {
                    it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    try { ctx.startActivity(it) } catch (e: Exception) { toast(ctx, "Installation konnte nicht gestartet werden") }
                }
            }
            PackageInstaller.STATUS_SUCCESS -> Unit // Android startet die App beim nächsten Öffnen in der neuen Version
            PackageInstaller.STATUS_FAILURE_ABORTED -> toast(ctx, "Update abgebrochen")
            PackageInstaller.STATUS_FAILURE_CONFLICT, PackageInstaller.STATUS_FAILURE_INCOMPATIBLE ->
                toast(ctx, "Update passt nicht zur installierten App (anderer Signaturschlüssel?) – einmal per ADB neu installieren.")
            else -> toast(ctx, "Update fehlgeschlagen ($status): " + (intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: ""))
        }
    }

    @Suppress("DEPRECATION")
    private fun confirmIntent(intent: Intent): Intent? =
        if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
        else intent.getParcelableExtra(Intent.EXTRA_INTENT)

    private fun toast(ctx: Context, text: String) = Toast.makeText(ctx, text, Toast.LENGTH_LONG).show()
}
