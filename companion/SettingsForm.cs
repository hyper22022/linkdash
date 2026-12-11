namespace LinkDash.Companion;

/// <summary>Einstellungen der Begleit-App.</summary>
internal sealed class SettingsForm : Form
{
    private readonly TextBox server = new() { Dock = DockStyle.Fill, PlaceholderText = "https://dash.example.com" };
    private readonly TextBox hotkeyBox = new() { Dock = DockStyle.Fill, ReadOnly = true, Cursor = Cursors.Hand };
    private readonly ComboBox position = new() { Dock = DockStyle.Fill, DropDownStyle = ComboBoxStyle.DropDownList };
    private readonly ComboBox afterOpen = new() { Dock = DockStyle.Fill, DropDownStyle = ComboBoxStyle.DropDownList };
    private readonly ComboBox browser = new() { Dock = DockStyle.Fill, DropDownStyle = ComboBoxStyle.DropDownList };
    private readonly CheckBox hideOnBlur = new() { AutoSize = true, Text = "Popout schließen, wenn ein anderes Fenster aktiv wird" };
    private readonly CheckBox autostart = new() { AutoSize = true, Text = "Mit Windows starten (im Hintergrund)" };
    private readonly CheckBox autoUpdate = new() { AutoSize = true, Text = "Automatisch nach Updates suchen (GitHub)" };
    private readonly NumericUpDown width = new() { Minimum = 320, Maximum = 1200, Increment = 20, Width = 80 };
    private readonly NumericUpDown height = new() { Minimum = 360, Maximum = 1400, Increment = 20, Width = 80 };
    private readonly Label error = new() { AutoSize = true, ForeColor = Color.Firebrick };
    private string hotkey;

    public Settings Result { get; private set; }
    public bool AutostartChecked => autostart.Checked;

    public SettingsForm(Settings current, bool autostartOn, bool firstRun)
    {
        Text = firstRun ? "LinkDash einrichten" : "LinkDash – Einstellungen";
        Icon = AppIcon.Load();
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        Padding = new Padding(16);
        Font = new Font("Segoe UI", 9.5f);
        TopMost = true;

        server.Text = current.ServerUrl;
        hotkey = current.Hotkey;
        hotkeyBox.Text = hotkey;
        hotkeyBox.KeyDown += (_, e) =>
        {
            e.SuppressKeyPress = true;
            e.Handled = true;
            var text = HotkeyWindow.Describe(e.KeyData);
            if (text != null) { hotkey = text; hotkeyBox.Text = text; }
        };
        position.Items.AddRange(new object[] { "Unten rechts (über dem Infobereich)", "Bildschirmmitte" });
        position.SelectedIndex = current.Position == "center" ? 1 : 0;
        afterOpen.Items.AddRange(new object[] { "Popout schließen", "Popout geöffnet lassen" });
        afterOpen.SelectedIndex = current.CloseAfterOpen ? 0 : 1;
        browser.Items.AddRange(new object[] { "Standardbrowser", "Firefox (neuer Tab)" });
        browser.SelectedIndex = current.Browser == "firefox" ? 1 : 0;
        hideOnBlur.Checked = current.HideOnBlur;
        autoUpdate.Checked = current.AutoUpdate;
        autostart.Checked = autostartOn || firstRun;
        width.Value = Math.Clamp(current.Width, 320, 1200);
        height.Value = Math.Clamp(current.Height, 360, 1400);

        var grid = new TableLayoutPanel { ColumnCount = 2, AutoSize = true, Dock = DockStyle.Fill, Width = 560 };
        grid.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        grid.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 340));
        void Row(string label, Control c)
        {
            grid.Controls.Add(new Label { Text = label, AutoSize = true, Anchor = AnchorStyles.Left, Margin = new Padding(0, 8, 12, 8) });
            c.Margin = new Padding(0, 4, 0, 4);
            grid.Controls.Add(c);
        }
        void Full(Control c)
        {
            c.Margin = new Padding(0, 6, 0, 2);
            grid.Controls.Add(c);
            grid.SetColumnSpan(c, 2);
        }

        if (firstRun)
        {
            Full(new Label { Text = "Adresse deines LinkDash-Servers eingeben. Die Anmeldung erfolgt danach direkt im Popout\n(„Angemeldet bleiben“ ankreuzen, dann bleibt die App angemeldet).", AutoSize = true, MaximumSize = new Size(540, 0) });
        }
        Row("Server-Adresse", server);
        Row("Tastenkürzel", hotkeyBox);
        Full(new Label { Text = "Ins Feld klicken und die gewünschte Kombination drücken, z. B. Strg+Alt+L.", AutoSize = true, ForeColor = SystemColors.GrayText });
        Row("Popout-Position", position);
        var size = new FlowLayoutPanel { AutoSize = true, WrapContents = false, Margin = Padding.Empty };
        size.Controls.Add(width);
        size.Controls.Add(new Label { Text = "×", AutoSize = true, Margin = new Padding(6, 6, 6, 0) });
        size.Controls.Add(height);
        size.Controls.Add(new Label { Text = "Pixel (oder am Rand des Popouts ziehen)", AutoSize = true, Margin = new Padding(6, 6, 0, 0) });
        Row("Größe", size);
        Row("Nach dem Öffnen eines Links", afterOpen);
        Row("Links öffnen in", browser);
        Full(hideOnBlur);
        Full(autostart);
        Full(autoUpdate);
        Full(new Label { Text = $"Version {Updater.Format(Updater.Current)} · Updates werden nach einem Klick auf den Hinweis installiert.", AutoSize = true, ForeColor = SystemColors.GrayText });
        Full(error);

        var ok = new Button { Text = firstRun ? "Starten" : "Speichern", AutoSize = true, DialogResult = DialogResult.None };
        var cancel = new Button { Text = "Abbrechen", AutoSize = true, DialogResult = DialogResult.Cancel };
        ok.Click += (_, _) => Accept();
        var buttons = new FlowLayoutPanel { FlowDirection = FlowDirection.RightToLeft, AutoSize = true, Dock = DockStyle.Fill, Margin = new Padding(0, 12, 0, 0) };
        buttons.Controls.Add(cancel);
        buttons.Controls.Add(ok);
        Full(buttons);

        AcceptButton = ok;
        CancelButton = cancel;
        Controls.Add(grid);
    }

    private void Accept()
    {
        var url = Settings.NormalizeServer(server.Text);
        if (url == null)
        {
            error.Text = "Bitte eine gültige Adresse eingeben, z. B. https://dash.example.com";
            server.Focus();
            return;
        }
        if (!HotkeyWindow.TryParse(hotkey, out _, out _))
        {
            error.Text = "Das Tastenkürzel braucht mindestens eine Taste plus Strg, Alt oder Umschalt.";
            hotkeyBox.Focus();
            return;
        }
        Result = new Settings
        {
            ServerUrl = url,
            Hotkey = hotkey,
            Position = position.SelectedIndex == 1 ? "center" : "corner",
            CloseAfterOpen = afterOpen.SelectedIndex == 0,
            HideOnBlur = hideOnBlur.Checked,
            Browser = browser.SelectedIndex == 1 ? "firefox" : "default",
            Width = (int)width.Value,
            Height = (int)height.Value,
            AutoUpdate = autoUpdate.Checked,
        };
        DialogResult = DialogResult.OK;
        Close();
    }
}
