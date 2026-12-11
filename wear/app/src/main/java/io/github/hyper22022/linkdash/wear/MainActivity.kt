package io.github.hyper22022.linkdash.wear

import android.app.Activity
import android.app.RemoteInput
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material.Chip
import androidx.wear.compose.material.ChipDefaults
import androidx.wear.compose.material.CircularProgressIndicator
import androidx.wear.compose.material.Colors
import androidx.wear.compose.material.CompactChip
import androidx.wear.compose.material.ListHeader
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.PositionIndicator
import androidx.wear.compose.material.Scaffold
import androidx.wear.compose.material.Switch
import androidx.wear.compose.material.Text
import androidx.wear.compose.material.TimeText
import androidx.wear.compose.material.ToggleChip
import androidx.wear.compose.material.Vignette
import androidx.wear.compose.material.VignettePosition
import androidx.wear.compose.navigation.SwipeDismissableNavHost
import androidx.wear.compose.navigation.composable
import androidx.wear.compose.navigation.rememberSwipeDismissableNavController
import androidx.wear.input.RemoteInputIntentHelper
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import javax.net.ssl.SSLException

private val Accent = Color(0xFFE0A43A)
private val AccentDim = Color(0xFF9A7130)
private val ErrorColor = Color(0xFFFF8A80)
private const val KEY_SERVER = "server"
private const val KEY_CODE = "code"

class MainActivity : ComponentActivity() {
    /** Wird beim Zurückkehren in die App aufgerufen (Daten auffrischen, wenn älter als eine Minute). */
    var onResumeHook: (() -> Unit)? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { LinkDashApp(this) }
    }

    override fun onResume() {
        super.onResume()
        onResumeHook?.invoke()
    }
}

// ---------------------------------------------------------------- Zustand

class AppState(private val ctx: Context, private val scope: CoroutineScope) {
    private val prefs = Prefs(ctx)
    var server by mutableStateOf(prefs.server)
    var token by mutableStateOf(prefs.token)
    var user by mutableStateOf(prefs.user)
    var closeAfterOpen by mutableStateOf(prefs.closeAfterOpen)
    var data by mutableStateOf(prefs.readCache()?.let { runCatching { WData.parse(it) }.getOrNull() })
    var loading by mutableStateOf(false)
    var error by mutableStateOf<String?>(null)
    private var lastLoad = 0L

    // Selbst-Update über GitHub
    var autoUpdate by mutableStateOf(prefs.autoUpdate)
    var update by mutableStateOf<AppUpdate?>(null)
    var updateStatus by mutableStateOf<String?>(null)
    var updateBusy by mutableStateOf(false)

    /** Neueste Version auf GitHub suchen – automatisch höchstens alle 12 Stunden. */
    fun checkUpdate(manual: Boolean) {
        if (updateBusy) return
        if (!manual && (!autoUpdate || System.currentTimeMillis() - prefs.lastUpdateCheck < 12 * 3600_000L)) return
        updateBusy = true
        if (manual) updateStatus = "Suche …"
        scope.launch {
            try {
                val u = Updater.check(ctx)
                prefs.lastUpdateCheck = System.currentTimeMillis()
                update = u
                updateStatus = if (u == null && manual) "Version ${Updater.currentVersion(ctx)} ist aktuell" else null
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (manual) updateStatus = "GitHub nicht erreichbar"
            } finally {
                updateBusy = false
            }
        }
    }

    /** Update laden und installieren (Android fragt einmal nach Bestätigung). */
    fun installUpdate(activity: Activity) {
        val u = update ?: return
        if (updateBusy) return
        if (!activity.packageManager.canRequestPackageInstalls()) {
            // Erstes Mal: Erlaubnis „Unbekannte Apps installieren“ für LinkDash erteilen
            try {
                activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.packageName)))
                updateStatus = "LinkDash erlauben, dann erneut tippen"
                return
            } catch (e: ActivityNotFoundException) {
                // keine Einstellungsseite auf dieser Uhr – Android fragt beim Installieren selbst
            }
        }
        updateBusy = true
        updateStatus = "Lädt … 0 %"
        scope.launch {
            try {
                val apk = Updater.download(ctx, u) { p -> updateStatus = "Lädt … $p %" }
                updateStatus = "Bitte bestätigen …"
                withContext(Dispatchers.IO) { Updater.install(ctx, apk) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                updateStatus = "Update fehlgeschlagen: " + (e.message ?: e.javaClass.simpleName)
            } finally {
                updateBusy = false
            }
        }
    }

    fun updateAutoUpdate(v: Boolean) {
        autoUpdate = v
        prefs.autoUpdate = v
        if (v) checkUpdate(manual = false)
    }

    fun refresh(force: Boolean = true) {
        if (token.isEmpty() || loading) return
        if (!force && System.currentTimeMillis() - lastLoad < 60_000) return
        loading = true
        error = null
        scope.launch {
            try {
                val raw = Api.load(server, token)
                data = WData.parse(raw)
                prefs.writeCache(raw)
                lastLoad = System.currentTimeMillis()
            } catch (e: ApiError) {
                error = if (e.status == 401) "Zugang ungültig oder widerrufen – unter Einstellungen neu koppeln." else e.message
            } catch (e: CancellationException) {
                throw e
            } catch (e: SSLException) {
                error = "HTTPS-Fehler – Zertifikat des Servers prüfen."
            } catch (e: Exception) {
                error = if (data != null) "Offline – zeige gespeicherte Links." else "Keine Verbindung zum Server."
            } finally {
                loading = false
            }
        }
    }

    /** Kopplungscode einlösen. Rückgabe: Fehlermeldung oder null bei Erfolg. */
    suspend fun pair(serverInput: String, code: String, deviceName: String): String? {
        val srv = normalizeServer(serverInput) ?: return "Ungültige Server-Adresse."
        return try {
            val (tk, u) = Api.pair(srv, code, deviceName)
            prefs.server = srv
            prefs.user = u
            prefs.token = tk
            prefs.writeCache(null)
            server = srv
            user = u
            data = null
            error = null
            lastLoad = 0
            token = tk // zuletzt: schaltet auf die Link-Ansicht um
            null
        } catch (e: ApiError) {
            e.message
        } catch (e: CancellationException) {
            throw e
        } catch (e: SSLException) {
            "HTTPS-Fehler – Zertifikat des Servers prüfen."
        } catch (e: Exception) {
            "Server nicht erreichbar – Adresse und Verbindung prüfen."
        }
    }

    fun unpair() {
        prefs.token = ""
        prefs.writeCache(null)
        IconCache.clear(ctx)
        data = null
        error = null
        token = ""
    }

    fun updateCloseAfterOpen(v: Boolean) {
        closeAfterOpen = v
        prefs.closeAfterOpen = v
    }

    /** Link an den Standardbrowser der Uhr übergeben. */
    fun open(activity: Activity, link: WLink) {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(link.url)).addCategory(Intent.CATEGORY_BROWSABLE)
        try {
            activity.startActivity(intent)
            if (closeAfterOpen) activity.finish()
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(activity, "Kein Browser auf der Uhr gefunden", Toast.LENGTH_LONG).show()
        }
    }
}

private fun deviceName(ctx: Context): String {
    val name = try { Settings.Global.getString(ctx.contentResolver, Settings.Global.DEVICE_NAME) } catch (e: Exception) { null }
    return (name?.takeIf { it.isNotBlank() } ?: Build.MODEL ?: "Wear-OS-Uhr").take(50)
}

// ---------------------------------------------------------------- App und Navigation

@Composable
fun LinkDashApp(activity: MainActivity) {
    val scope = rememberCoroutineScope()
    val st = remember { AppState(activity.applicationContext, scope) }
    DisposableEffect(Unit) {
        activity.onResumeHook = {
            st.refresh(force = false)
            if (st.token.isNotEmpty()) st.checkUpdate(manual = false)
        }
        onDispose { activity.onResumeHook = null }
    }
    MaterialTheme(
        colors = Colors(
            primary = Accent, primaryVariant = AccentDim, secondary = Accent, secondaryVariant = AccentDim,
            onPrimary = Color.Black, onSecondary = Color.Black,
        ),
    ) {
        if (st.token.isEmpty()) SetupScreen(st) else MainNav(st, activity)
    }
}

@Composable
fun MainNav(st: AppState, activity: Activity) {
    val nav = rememberSwipeDismissableNavController()
    LaunchedEffect(Unit) {
        st.refresh(force = false)
        st.checkUpdate(manual = false)
    }
    SwipeDismissableNavHost(navController = nav, startDestination = "home") {
        composable("home") {
            HomeScreen(st, onBoard = { nav.navigate("board/$it") }, onSettings = { nav.navigate("settings") })
        }
        composable("board/{id}") { entry ->
            BoardScreen(
                st,
                id = entry.arguments?.getString("id") ?: "",
                onBoard = { nav.navigate("board/$it") },
                onOpen = { st.open(activity, it) },
            )
        }
        composable("settings") { SettingsScreen(st) }
    }
}

// ---------------------------------------------------------------- Bausteine

@Composable
fun ListScreen(content: ScalingLazyListScope.() -> Unit) {
    val state = rememberScalingLazyListState()
    Scaffold(
        timeText = { TimeText() },
        vignette = { Vignette(vignettePosition = VignettePosition.TopAndBottom) },
        positionIndicator = { PositionIndicator(scalingLazyListState = state) },
    ) {
        ScalingLazyColumn(
            modifier = Modifier.fillMaxSize(),
            state = state,
            contentPadding = PaddingValues(start = 8.dp, end = 8.dp, top = 28.dp, bottom = 40.dp),
            content = content,
        )
    }
}

@Composable
fun Hint(text: String, color: Color = MaterialTheme.colors.onSurfaceVariant) {
    Text(
        text = text,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 6.dp),
        textAlign = TextAlign.Center,
        style = MaterialTheme.typography.caption2,
        color = color,
    )
}

@Composable
fun Letter(text: String, size: Dp) {
    Box(
        modifier = Modifier.size(size).clip(CircleShape).background(Accent.copy(alpha = 0.22f)),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = text.trim().take(1).uppercase().ifEmpty { "?" },
            color = Accent,
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
        )
    }
}

/** Symbol einer Seite, Gruppe oder eines Links: eigenes Icon vom Server, sonst Emoji, sonst Anfangsbuchstabe. */
@Composable
fun Symbol(st: AppState, icon: String, emoji: String, name: String, size: Dp = 26.dp) {
    if (icon.isNotEmpty()) {
        val ctx = LocalContext.current
        val img: ImageBitmap? by produceState(initialValue = IconCache.peek(icon), icon, st.server) {
            if (value == null) value = IconCache.load(ctx, st.server, icon)
        }
        val bmp = img
        if (bmp != null) {
            Image(
                bitmap = bmp,
                contentDescription = null,
                modifier = Modifier.size(size).clip(RoundedCornerShape(6.dp)),
                contentScale = ContentScale.Fit,
            )
        } else {
            Letter(name, size)
        }
    } else if (emoji.isNotEmpty()) {
        Box(modifier = Modifier.size(size), contentAlignment = Alignment.Center) {
            Text(text = emoji, fontSize = 17.sp, maxLines = 1)
        }
    } else {
        Letter(name, size)
    }
}

@Composable
fun BoardChip(st: AppState, b: WBoard, subCount: Int, onClick: () -> Unit) {
    val info = buildList {
        add(if (b.linkCount == 1) "1 Link" else "${b.linkCount} Links")
        if (subCount > 0) add(if (subCount == 1) "1 Unterseite" else "$subCount Unterseiten")
    }.joinToString(" · ")
    Chip(
        modifier = Modifier.fillMaxWidth(),
        onClick = onClick,
        label = { Text(b.name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
        secondaryLabel = { Text(info, maxLines = 1, overflow = TextOverflow.Ellipsis) },
        icon = { Symbol(st, b.icon, b.emoji, b.name) },
        colors = ChipDefaults.secondaryChipColors(),
    )
}

@Composable
fun LinkChip(st: AppState, l: WLink, onClick: () -> Unit) {
    Chip(
        modifier = Modifier.fillMaxWidth(),
        onClick = onClick,
        label = { Text(l.title, maxLines = 2, overflow = TextOverflow.Ellipsis) },
        icon = { Symbol(st, l.icon, "", l.title) },
        colors = ChipDefaults.secondaryChipColors(),
    )
}

// ---------------------------------------------------------------- Bildschirme

@Composable
fun HomeScreen(st: AppState, onBoard: (String) -> Unit, onSettings: () -> Unit) {
    val d = st.data
    val err = st.error
    val activity = LocalContext.current as Activity
    val upd = st.update
    ListScreen {
        item { ListHeader { Text(d?.appTitle?.takeIf { it.isNotBlank() } ?: "LinkDash", color = Accent) } }
        if (upd != null) item { UpdateChip(st, upd, activity) }
        if (err != null) item { Hint(err, ErrorColor) }
        if (d == null) {
            item {
                if (st.loading) CircularProgressIndicator(modifier = Modifier.size(32.dp))
                else Hint("Noch keine Links geladen.")
            }
        } else {
            val top = d.topBoards()
            if (top.isEmpty()) item { Hint("Keine Seiten mit Links.") }
            items(top, key = { it.id }) { b ->
                BoardChip(st, b, d.children(b.id).size) { onBoard(b.id) }
            }
        }
        item {
            CompactChip(
                onClick = { st.refresh(force = true) },
                label = { Text(if (st.loading) "Lädt …" else "Neu laden") },
                colors = ChipDefaults.secondaryChipColors(),
            )
        }
        item {
            CompactChip(
                onClick = onSettings,
                label = { Text("Einstellungen") },
                colors = ChipDefaults.secondaryChipColors(),
            )
        }
    }
}

@Composable
fun UpdateChip(st: AppState, u: AppUpdate, activity: Activity) {
    Chip(
        modifier = Modifier.fillMaxWidth(),
        enabled = !st.updateBusy,
        onClick = { st.installUpdate(activity) },
        label = { Text("Update auf ${u.version}", maxLines = 1) },
        secondaryLabel = { Text(st.updateStatus ?: "Antippen zum Installieren", maxLines = 2, overflow = TextOverflow.Ellipsis) },
        colors = ChipDefaults.primaryChipColors(),
    )
}

@Composable
fun BoardScreen(st: AppState, id: String, onBoard: (String) -> Unit, onOpen: (WLink) -> Unit) {
    val d = st.data
    val b = d?.board(id)
    ListScreen {
        if (d == null || b == null) {
            item { Hint("Seite nicht gefunden – bitte neu laden.") }
        } else {
            item { ListHeader { Text(b.name, color = Accent, maxLines = 2, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center) } }
            val kids = d.children(b.id)
            items(kids, key = { "b-" + it.id }) { k ->
                BoardChip(st, k, 0) { onBoard(k.id) }
            }
            val showHeaders = b.groups.size > 1 || kids.isNotEmpty() || b.groups.any { it.title.isNotBlank() }
            b.groups.forEachIndexed { gi, g ->
                if (showHeaders) {
                    item(key = "g-$gi") {
                        ListHeader {
                            if (g.icon.isNotEmpty() || g.emoji.isNotEmpty()) {
                                Symbol(st, g.icon, g.emoji, g.title, size = 18.dp)
                                Spacer(Modifier.width(6.dp))
                            }
                            Text(g.title.ifBlank { "Links" }, color = Accent, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
                items(g.links, key = { "l-$gi-" + it.id }) { l ->
                    LinkChip(st, l) { onOpen(l) }
                }
            }
            if (kids.isEmpty() && b.groups.isEmpty()) item { Hint("Keine Links auf dieser Seite.") }
        }
    }
}

@Composable
fun SettingsScreen(st: AppState) {
    val ctx = LocalContext.current
    var confirmUnpair by remember { mutableStateOf(false) }
    val appVersion = remember {
        try { ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName ?: "" } catch (e: Exception) { "" }
    }
    ListScreen {
        item { ListHeader { Text("Einstellungen", color = Accent) } }
        item {
            ToggleChip(
                modifier = Modifier.fillMaxWidth(),
                checked = st.closeAfterOpen,
                onCheckedChange = { st.updateCloseAfterOpen(it) },
                label = { Text("App nach Öffnen schließen", maxLines = 2) },
                toggleControl = { Switch(checked = st.closeAfterOpen) },
            )
        }
        item {
            Chip(
                modifier = Modifier.fillMaxWidth(),
                onClick = { st.refresh(force = true) },
                label = { Text(if (st.loading) "Lädt …" else "Jetzt neu laden") },
                secondaryLabel = { Text(st.error ?: "Links vom Server holen", maxLines = 2, overflow = TextOverflow.Ellipsis) },
                colors = ChipDefaults.secondaryChipColors(),
            )
        }
        item {
            Chip(
                modifier = Modifier.fillMaxWidth(),
                onClick = { },
                label = { Text(st.user.ifBlank { "Konto" }, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                secondaryLabel = { Text(st.server.removePrefix("https://").removePrefix("http://"), maxLines = 2, overflow = TextOverflow.Ellipsis) },
                colors = ChipDefaults.secondaryChipColors(),
            )
        }
        item {
            Chip(
                modifier = Modifier.fillMaxWidth(),
                onClick = { if (confirmUnpair) st.unpair() else confirmUnpair = true },
                label = { Text(if (confirmUnpair) "Wirklich trennen?" else "Neu koppeln") },
                secondaryLabel = { Text(if (confirmUnpair) "Nochmal tippen" else "Zugang auf der Uhr löschen", maxLines = 1) },
                colors = ChipDefaults.chipColors(backgroundColor = Color(0xFF3A2020)),
            )
        }
        val upd = st.update
        if (upd != null) {
            item { UpdateChip(st, upd, ctx as Activity) }
        } else {
            item {
                Chip(
                    modifier = Modifier.fillMaxWidth(),
                    enabled = !st.updateBusy,
                    onClick = { st.checkUpdate(manual = true) },
                    label = { Text("Nach Updates suchen") },
                    secondaryLabel = { Text(st.updateStatus ?: "Version $appVersion", maxLines = 2, overflow = TextOverflow.Ellipsis) },
                    colors = ChipDefaults.secondaryChipColors(),
                )
            }
        }
        item {
            ToggleChip(
                modifier = Modifier.fillMaxWidth(),
                checked = st.autoUpdate,
                onCheckedChange = { st.updateAutoUpdate(it) },
                label = { Text("Updates automatisch suchen", maxLines = 2) },
                toggleControl = { Switch(checked = st.autoUpdate) },
            )
        }
        item { Hint("Den Zugang auf dem Server widerrufst du in LinkDash unter Einstellungen → Erweiterung & Apps.") }
        item { Hint("LinkDash Wear $appVersion" + (st.data?.version?.takeIf { it.isNotBlank() }?.let { " · Server $it" } ?: "")) }
    }
}

@Composable
fun SetupScreen(st: AppState) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var server by remember { mutableStateOf(st.server) }
    var code by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var msg by remember { mutableStateOf<String?>(null) }

    // Texteingabe über die System-Tastatur bzw. Spracheingabe der Uhr
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        val intent = res.data ?: return@rememberLauncherForActivityResult
        val results = RemoteInput.getResultsFromIntent(intent) ?: return@rememberLauncherForActivityResult
        results.getCharSequence(KEY_SERVER)?.toString()?.let { server = it.trim(); msg = null }
        results.getCharSequence(KEY_CODE)?.toString()?.let { code = it.filter(Char::isDigit).take(6); msg = null }
    }
    fun ask(key: String, label: String) {
        val intent = RemoteInputIntentHelper.createActionRemoteInputIntent()
        RemoteInputIntentHelper.putRemoteInputsExtra(intent, listOf(RemoteInput.Builder(key).setLabel(label).build()))
        try {
            launcher.launch(intent)
        } catch (e: ActivityNotFoundException) {
            msg = "Keine Texteingabe auf der Uhr verfügbar."
        }
    }

    val canPair = !busy && server.isNotBlank() && code.length == 6
    ListScreen {
        item { ListHeader { Text("LinkDash koppeln", color = Accent) } }
        item { Hint("In LinkDash: Einstellungen → Erweiterung & Apps → „Kopplungscode erzeugen“.") }
        item {
            Chip(
                modifier = Modifier.fillMaxWidth(),
                onClick = { ask(KEY_SERVER, "Server-Adresse") },
                label = { Text("Server-Adresse") },
                secondaryLabel = { Text(server.ifBlank { "antippen zum Eingeben" }, maxLines = 2, overflow = TextOverflow.Ellipsis) },
                colors = ChipDefaults.secondaryChipColors(),
            )
        }
        item {
            Chip(
                modifier = Modifier.fillMaxWidth(),
                onClick = { ask(KEY_CODE, "Kopplungscode (6 Ziffern)") },
                label = { Text("Kopplungscode") },
                secondaryLabel = { Text(if (code.isEmpty()) "6 Ziffern" else code.chunked(3).joinToString(" ")) },
                colors = ChipDefaults.secondaryChipColors(),
            )
        }
        item {
            Chip(
                modifier = Modifier.fillMaxWidth(),
                enabled = canPair,
                onClick = {
                    busy = true
                    msg = null
                    scope.launch {
                        msg = st.pair(server, code, deviceName(ctx))
                        busy = false
                    }
                },
                label = { Text(if (busy) "Kopple …" else "Koppeln") },
                colors = ChipDefaults.primaryChipColors(),
            )
        }
        msg?.let { m -> item { Hint(m, ErrorColor) } }
    }
}
