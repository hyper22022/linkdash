namespace LinkDash.Companion;

/// <summary>Symbol im Infobereich, Tastenkürzel und Menü. Lebt, bis „Beenden“ gewählt wird.</summary>
internal sealed class TrayContext : ApplicationContext
{
    private readonly NotifyIcon tray;
    private readonly PopupForm popup;
    private readonly HotkeyWindow hotkey;
    private readonly ToolStripMenuItem autostartItem;
    private readonly RegisteredWaitHandle showWait;
    private readonly ToolStripMenuItem updateItem;
    private readonly System.Windows.Forms.Timer updateTimer;
    private Settings settings;
    private UpdateInfo pendingUpdate;
    private Version notifiedVersion;
    private bool installing;

    public TrayContext(EventWaitHandle showEvent, bool showOnStart, bool justUpdated = false)
    {
        settings = Settings.Load();
        popup = new PopupForm(settings);
        _ = popup.Handle; // Fensterhandle anlegen, damit BeginInvoke sofort funktioniert

        hotkey = new HotkeyWindow(() => popup.Toggle());

        var menu = new ContextMenuStrip();
        updateItem = new ToolStripMenuItem("Update installieren") { Visible = false, Font = new Font(menu.Font, FontStyle.Bold) };
        updateItem.Click += async (_, _) => await InstallUpdate();
        menu.Items.Add(updateItem);
        menu.Items.Add("LinkDash öffnen", null, (_, _) => popup.ShowPopup());
        menu.Items.Add("Im Browser öffnen", null, (_, _) => { if (settings.ServerUrl.Length > 0) Browser.Open(settings.ServerUrl, settings); });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Einstellungen …", null, (_, _) => ShowSettings());
        autostartItem = new ToolStripMenuItem("Mit Windows starten") { CheckOnClick = true };
        autostartItem.Click += (_, _) => SetAutostart(autostartItem.Checked);
        menu.Items.Add(autostartItem);
        menu.Items.Add("Nach Updates suchen", null, async (_, _) => await CheckForUpdate(manual: true));
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Beenden", null, (_, _) => ExitThread());
        menu.Opening += (_, _) => autostartItem.Checked = SafeAutostartEnabled();

        tray = new NotifyIcon { Icon = AppIcon.Load(), Text = "LinkDash", ContextMenuStrip = menu, Visible = true };
        tray.MouseClick += (_, e) =>
        {
            if (e.Button != MouseButtons.Left) return;
            // Klick aufs Symbol schließt das Popout (Fokusverlust) – nicht gleich wieder öffnen
            if (!popup.Visible && (DateTime.UtcNow - popup.LastHidden).TotalMilliseconds < 350) return;
            popup.Toggle();
        };

        // Zweiter Programmstart → Popout der laufenden Instanz zeigen
        showWait = ThreadPool.RegisterWaitForSingleObject(showEvent, (_, _) => popup.BeginInvoke(new Action(popup.ShowPopup)), null, -1, false);

        try { Autostart.Refresh(); } catch { /* egal */ }
        ApplyHotkey(showHint: false);

        // Updates: kurz nach dem Start und danach alle 6 Stunden prüfen
        tray.BalloonTipClicked += async (_, _) => { if (pendingUpdate != null) await InstallUpdate(); };
        updateTimer = new System.Windows.Forms.Timer { Interval = 20_000 };
        updateTimer.Tick += async (_, _) =>
        {
            updateTimer.Interval = 6 * 60 * 60 * 1000;
            if (settings.AutoUpdate) await CheckForUpdate(manual: false);
        };
        updateTimer.Start();
        if (justUpdated)
        {
            tray.ShowBalloonTip(5000, "LinkDash", $"Aktualisiert auf Version {Updater.Format(Updater.Current)}.", ToolTipIcon.Info);
        }

        if (string.IsNullOrEmpty(settings.ServerUrl))
        {
            popup.BeginInvoke(new Action(() => ShowSettings(firstRun: true)));
        }
        else if (showOnStart)
        {
            popup.BeginInvoke(new Action(popup.ShowPopup));
        }
    }

    private async Task CheckForUpdate(bool manual)
    {
        if (installing) return;
        UpdateInfo u;
        try
        {
            u = await Updater.CheckAsync();
        }
        catch (Exception ex)
        {
            if (manual) tray.ShowBalloonTip(5000, "LinkDash", "GitHub ist nicht erreichbar: " + ex.Message, ToolTipIcon.Warning);
            return;
        }
        pendingUpdate = u;
        updateItem.Visible = u != null;
        if (u == null)
        {
            if (manual) tray.ShowBalloonTip(3000, "LinkDash", $"Version {Updater.Format(Updater.Current)} ist aktuell.", ToolTipIcon.Info);
            return;
        }
        updateItem.Text = $"Update auf {u.Text} installieren";
        if (manual || notifiedVersion != u.Version)
        {
            notifiedVersion = u.Version;
            tray.ShowBalloonTip(8000, "LinkDash – Update verfügbar", $"Version {u.Text} ist verfügbar (installiert: {Updater.Format(Updater.Current)}). Hier klicken zum Installieren.", ToolTipIcon.Info);
        }
    }

    private async Task InstallUpdate()
    {
        var u = pendingUpdate;
        if (u == null || installing) return;
        installing = true;
        updateItem.Enabled = false;
        var progress = new Progress<int>(p => updateItem.Text = $"Update wird geladen … {p} %");
        bool done = false;
        try
        {
            await Updater.InstallAsync(u, progress);
            done = true;
            ExitThread(); // die neue Version startet bereits und übernimmt
        }
        catch (UnauthorizedAccessException)
        {
            MessageBox.Show($"Keine Schreibrechte im Programmordner.\nDie Release-Seite wird geöffnet – bitte die neue Version {u.Text} von Hand herunterladen.", "LinkDash", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            Browser.Open(u.PageUrl, new Settings());
        }
        catch (Exception ex)
        {
            MessageBox.Show("Das Update ist fehlgeschlagen:\n" + ex.Message, "LinkDash", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
        finally
        {
            installing = false;
        }
        if (!done)
        {
            updateItem.Enabled = true;
            if (pendingUpdate != null) updateItem.Text = $"Update auf {pendingUpdate.Text} installieren";
        }
    }

    private static bool SafeAutostartEnabled()
    {
        try { return Autostart.IsEnabled(); } catch { return false; }
    }

    private void SetAutostart(bool on)
    {
        try { Autostart.Set(on); }
        catch (Exception ex) { MessageBox.Show("Autostart konnte nicht geändert werden:\n" + ex.Message, "LinkDash"); }
    }

    private void ApplyHotkey(bool showHint)
    {
        bool ok = hotkey.Register(settings.Hotkey);
        tray.Text = ok ? $"LinkDash ({settings.Hotkey})" : "LinkDash";
        if (!ok)
        {
            tray.ShowBalloonTip(5000, "LinkDash", $"Das Tastenkürzel „{settings.Hotkey}“ ist ungültig oder wird von einem anderen Programm verwendet. Bitte in den Einstellungen ein anderes wählen.", ToolTipIcon.Warning);
        }
        else if (showHint)
        {
            tray.ShowBalloonTip(3000, "LinkDash", $"Läuft im Infobereich. Öffnen mit {settings.Hotkey} oder Klick auf das Symbol.", ToolTipIcon.Info);
        }
    }

    private bool settingsOpen;

    private void ShowSettings(bool firstRun = false)
    {
        if (settingsOpen) return;
        settingsOpen = true;
        popup.HidePopup();
        try
        {
            using var dlg = new SettingsForm(settings, SafeAutostartEnabled(), firstRun);
            if (dlg.ShowDialog() != DialogResult.OK)
            {
                if (firstRun && string.IsNullOrEmpty(settings.ServerUrl)) ExitThread();
                return;
            }
            var old = settings.ServerUrl;
            settings = dlg.Result;
            settings.Save();
            SetAutostart(dlg.AutostartChecked);
            popup.ApplySettings(settings, old != settings.ServerUrl);
            ApplyHotkey(showHint: firstRun);
            if (firstRun) popup.ShowPopup();
        }
        finally
        {
            settingsOpen = false;
        }
    }

    protected override void ExitThreadCore()
    {
        updateTimer.Stop();
        updateTimer.Dispose();
        showWait.Unregister(null);
        hotkey.Dispose();
        tray.Visible = false;
        tray.Dispose();
        popup.Dispose();
        base.ExitThreadCore();
    }
}
