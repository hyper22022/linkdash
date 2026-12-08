namespace LinkDash.Companion;

/// <summary>Symbol im Infobereich, Tastenkürzel und Menü. Lebt, bis „Beenden“ gewählt wird.</summary>
internal sealed class TrayContext : ApplicationContext
{
    private readonly NotifyIcon tray;
    private readonly PopupForm popup;
    private readonly HotkeyWindow hotkey;
    private readonly ToolStripMenuItem autostartItem;
    private readonly RegisteredWaitHandle showWait;
    private Settings settings;

    public TrayContext(EventWaitHandle showEvent, bool showOnStart)
    {
        settings = Settings.Load();
        popup = new PopupForm(settings);
        _ = popup.Handle; // Fensterhandle anlegen, damit BeginInvoke sofort funktioniert

        hotkey = new HotkeyWindow(() => popup.Toggle());

        var menu = new ContextMenuStrip();
        menu.Items.Add("LinkDash öffnen", null, (_, _) => popup.ShowPopup());
        menu.Items.Add("Im Browser öffnen", null, (_, _) => { if (settings.ServerUrl.Length > 0) Browser.Open(settings.ServerUrl, settings); });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Einstellungen …", null, (_, _) => ShowSettings());
        autostartItem = new ToolStripMenuItem("Mit Windows starten") { CheckOnClick = true };
        autostartItem.Click += (_, _) => SetAutostart(autostartItem.Checked);
        menu.Items.Add(autostartItem);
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

        if (string.IsNullOrEmpty(settings.ServerUrl))
        {
            popup.BeginInvoke(new Action(() => ShowSettings(firstRun: true)));
        }
        else if (showOnStart)
        {
            popup.BeginInvoke(new Action(popup.ShowPopup));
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
        showWait.Unregister(null);
        hotkey.Dispose();
        tray.Visible = false;
        tray.Dispose();
        popup.Dispose();
        base.ExitThreadCore();
    }
}
