using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace LinkDash.Companion;

/// <summary>Randloses Popout mit der LinkDash-Oberfläche (WebView2, eigener Anmelde-Speicher).</summary>
internal sealed class PopupForm : Form
{
    private readonly WebView2 web = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(16, 18, 21) };
    private Settings settings;
    private bool ready;
    private bool initializing;
    private DateTime suppressBlurUntil = DateTime.MinValue;

    /// <summary>Breite des Randes (logische Pixel), an dem das Popout mit der Maus vergrößert werden kann.</summary>
    private const int Grip = 6;
    private static readonly Color FrameColor = Color.FromArgb(52, 57, 65);

    /// <summary>Zeitpunkt des letzten Ausblendens (verhindert sofortiges Wiederöffnen beim Klick aufs Symbol).</summary>
    public DateTime LastHidden { get; private set; } = DateTime.MinValue;

    public PopupForm(Settings settings)
    {
        this.settings = settings;
        Text = "LinkDash";
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        // Der schmale Rand gehört dem Fenster selbst (nicht der WebView) – dort greift die Maus zum Größe-Ändern
        BackColor = FrameColor;
        Padding = new Padding(Grip);
        MinimumSize = new Size(320, 360);
        AutoScaleMode = AutoScaleMode.Dpi;
        Icon = AppIcon.Load();
        Controls.Add(web);
        Deactivate += (_, _) =>
        {
            if (this.settings.HideOnBlur && DateTime.UtcNow > suppressBlurUntil) HidePopup();
        };
    }

    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.ClassStyle |= 0x20000; // CS_DROPSHADOW
            cp.ExStyle |= 0x80;       // WS_EX_TOOLWINDOW: nicht in Alt+Tab
            return cp;
        }
    }

    private float DpiScale => DeviceDpi / 96f;

    /// <summary>Rand und Ecken melden Windows „hier Größe ändern“ – Mauszeiger und Ziehen übernimmt Windows.</summary>
    protected override void WndProc(ref Message m)
    {
        const int WM_NCHITTEST = 0x84;
        if (m.Msg == WM_NCHITTEST)
        {
            base.WndProc(ref m);
            long lp = m.LParam.ToInt64();
            var pt = PointToClient(new Point((short)(lp & 0xFFFF), (short)((lp >> 16) & 0xFFFF)));
            int g = Math.Max(4, (int)(Grip * DpiScale));
            int corner = g * 3; // Ecken etwas großzügiger
            bool left = pt.X < g, right = pt.X >= ClientSize.Width - g;
            bool top = pt.Y < g, bottom = pt.Y >= ClientSize.Height - g;
            bool nearLeft = pt.X < corner, nearRight = pt.X >= ClientSize.Width - corner;
            bool nearTop = pt.Y < corner, nearBottom = pt.Y >= ClientSize.Height - corner;
            int hit =
                (top && nearLeft) || (left && nearTop) ? 13 :         // HTTOPLEFT
                (top && nearRight) || (right && nearTop) ? 14 :       // HTTOPRIGHT
                (bottom && nearLeft) || (left && nearBottom) ? 16 :   // HTBOTTOMLEFT
                (bottom && nearRight) || (right && nearBottom) ? 17 : // HTBOTTOMRIGHT
                left ? 10 : right ? 11 : top ? 12 : bottom ? 15 : 0;  // HTLEFT/RIGHT/TOP/BOTTOM
            if (hit != 0) m.Result = (IntPtr)hit;
            return;
        }
        base.WndProc(ref m);
    }

    /// <summary>Nach dem Ziehen die neue Größe merken (in logischen Pixeln, damit sie auf jedem Bildschirm passt).</summary>
    protected override void OnResizeEnd(EventArgs e)
    {
        base.OnResizeEnd(e);
        if (!Visible || WindowState != FormWindowState.Normal) return;
        int w = Math.Clamp((int)Math.Round(Width / DpiScale), 320, 1200);
        int h = Math.Clamp((int)Math.Round(Height / DpiScale), 360, 1400);
        if (w == settings.Width && h == settings.Height) return;
        settings.Width = w;
        settings.Height = h;
        try { settings.Save(); } catch { /* Größe gilt dann nur bis zum Beenden */ }
    }

    protected override void OnDpiChanged(DpiChangedEventArgs e)
    {
        base.OnDpiChanged(e);
        ApplyFrame();
    }

    private void ApplyFrame()
    {
        float scale = DpiScale;
        Padding = new Padding(Math.Max(4, (int)(Grip * scale)));
        MinimumSize = new Size((int)(320 * scale), (int)(360 * scale));
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        Native.RoundCorners(Handle);
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        // Alt+F4 blendet nur aus; beendet wird über das Symbol im Infobereich
        if (e.CloseReason == CloseReason.UserClosing)
        {
            e.Cancel = true;
            HidePopup();
            return;
        }
        base.OnFormClosing(e);
    }

    public void ApplySettings(Settings s, bool serverChanged)
    {
        settings = s;
        if (serverChanged && ready) Navigate();
    }

    private string StartUrl => settings.ServerUrl + "/?companion=1";

    private async Task EnsureWebAsync()
    {
        if (ready || initializing) return;
        initializing = true;
        try
        {
            var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LinkDash", "WebView2");
            var env = await CoreWebView2Environment.CreateAsync(null, folder);
            await web.EnsureCoreWebView2Async(env);
            var core = web.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = true;
            // Links, die ein neues Fenster öffnen wollen (Strg+Klick, Mittelklick, target=_blank) → Browser
            core.NewWindowRequested += (_, e) =>
            {
                e.Handled = true;
                if (Browser.Open(e.Uri, settings)) AfterOpen();
            };
            core.WebMessageReceived += OnWebMessage;
            ready = true;
            Navigate();
        }
        catch (WebView2RuntimeNotFoundException)
        {
            MessageBox.Show("Für die Begleit-App wird die Microsoft Edge WebView2 Runtime benötigt (unter Windows 10/11 meist vorinstalliert).\n\nDownload: https://go.microsoft.com/fwlink/p/?LinkId=2124703",
                "LinkDash", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
        catch (Exception ex)
        {
            MessageBox.Show("Die Oberfläche konnte nicht geladen werden:\n" + ex.Message, "LinkDash", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
        finally
        {
            initializing = false;
        }
    }

    private void Navigate()
    {
        if (!ready || string.IsNullOrEmpty(settings.ServerUrl)) return;
        try { web.CoreWebView2.Navigate(StartUrl); } catch { /* ungültige Adresse */ }
    }

    /// <summary>Nachrichten der Seite: {type:"open", url} oder {type:"hide"} – nur von der eigenen Server-Adresse.</summary>
    private void OnWebMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!Uri.TryCreate(e.Source, UriKind.Absolute, out var src) || src.GetLeftPart(UriPartial.Authority) != settings.ServerUrl) return;
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            var root = doc.RootElement;
            var type = root.TryGetProperty("type", out var t) ? t.GetString() : null;
            if (type == "open" && root.TryGetProperty("url", out var u))
            {
                if (Browser.Open(u.GetString(), settings)) AfterOpen();
            }
            else if (type == "hide")
            {
                HidePopup();
            }
        }
        catch
        {
            // ungültige Nachricht ignorieren
        }
    }

    private void AfterOpen()
    {
        if (settings.CloseAfterOpen)
        {
            HidePopup();
        }
        else
        {
            // Der Browser wird aktiv – das Popout soll dabei sichtbar bleiben
            suppressBlurUntil = DateTime.UtcNow.AddSeconds(2);
            BeginInvoke(new Action(async () => { await Task.Delay(400); if (Visible) { Activate(); web.Focus(); } }));
        }
    }

    public async void ShowPopup()
    {
        PlaceOnScreen();
        Show();
        Activate();
        Native.SetForegroundWindow(Handle);
        await EnsureWebAsync();
        if (!ready) return;
        web.Focus();
        try { await web.CoreWebView2.ExecuteScriptAsync("window.ldCompanionShown && window.ldCompanionShown()"); } catch { /* Seite lädt noch */ }
    }

    public void HidePopup()
    {
        if (!Visible) return;
        Hide();
        LastHidden = DateTime.UtcNow;
    }

    public void Toggle()
    {
        if (Visible) HidePopup();
        else ShowPopup();
    }

    /// <summary>Unten rechts über dem Infobereich oder mittig – auf dem Bildschirm mit dem Mauszeiger.</summary>
    private void PlaceOnScreen()
    {
        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        ApplyFrame();
        float scale = DpiScale;
        int w = Math.Max(MinimumSize.Width, Math.Min((int)(settings.Width * scale), area.Width - 24));
        int h = Math.Max(MinimumSize.Height, Math.Min((int)(settings.Height * scale), area.Height - 24));
        int margin = (int)(12 * scale);
        int x, y;
        if (settings.Position == "center")
        {
            x = area.Left + (area.Width - w) / 2;
            y = area.Top + (area.Height - h) / 2;
        }
        else
        {
            x = area.Right - w - margin;
            y = area.Bottom - h - margin;
        }
        SetBounds(x, y, w, h);
    }
}

internal static class AppIcon
{
    private static Icon cached;

    public static Icon Load()
    {
        if (cached != null) return cached;
        try
        {
            using var s = typeof(AppIcon).Assembly.GetManifestResourceStream("app.ico");
            cached = s != null ? new Icon(s) : SystemIcons.Application;
        }
        catch
        {
            cached = SystemIcons.Application;
        }
        return cached;
    }
}
