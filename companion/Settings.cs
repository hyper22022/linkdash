using System.Text.Json;
using System.Text.Json.Serialization;

namespace LinkDash.Companion;

/// <summary>Einstellungen in %APPDATA%\LinkDash\companion.json</summary>
internal sealed class Settings
{
    /// <summary>Adresse des LinkDash-Servers, z. B. https://dash.example.com</summary>
    public string ServerUrl { get; set; } = "";

    /// <summary>Tastenkürzel zum Ein-/Ausblenden, z. B. "Ctrl+Alt+L"</summary>
    public string Hotkey { get; set; } = "Ctrl+Alt+L";

    /// <summary>"corner" = unten rechts über dem Infobereich, "center" = Bildschirmmitte</summary>
    public string Position { get; set; } = "corner";

    /// <summary>Popout nach dem Öffnen eines Links schließen</summary>
    public bool CloseAfterOpen { get; set; } = true;

    /// <summary>Popout schließen, sobald ein anderes Fenster aktiv wird</summary>
    public bool HideOnBlur { get; set; } = true;

    /// <summary>"default" = Standardbrowser, "firefox" = Firefox (neuer Tab)</summary>
    public string Browser { get; set; } = "default";

    /// <summary>Regelmäßig auf GitHub nach einer neuen Version suchen</summary>
    public bool AutoUpdate { get; set; } = true;

    public int Width { get; set; } = 460;
    public int Height { get; set; } = 680;

    [JsonIgnore]
    public static string Folder => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "LinkDash");

    [JsonIgnore]
    private static string FilePath => Path.Combine(Folder, "companion.json");

    private static readonly JsonSerializerOptions Json = new() { WriteIndented = true };

    public static Settings Load()
    {
        try
        {
            if (File.Exists(FilePath))
            {
                var s = JsonSerializer.Deserialize<Settings>(File.ReadAllText(FilePath), Json);
                if (s != null) return s.Sanitized();
            }
        }
        catch
        {
            // defekte Datei: mit Standardwerten weiter
        }
        return new Settings();
    }

    public void Save()
    {
        Directory.CreateDirectory(Folder);
        File.WriteAllText(FilePath, JsonSerializer.Serialize(Sanitized(), Json));
    }

    private Settings Sanitized()
    {
        ServerUrl = NormalizeServer(ServerUrl) ?? "";
        if (Position != "center") Position = "corner";
        if (Browser != "firefox") Browser = "default";
        Width = Math.Clamp(Width, 320, 1200);
        Height = Math.Clamp(Height, 360, 1400);
        if (string.IsNullOrWhiteSpace(Hotkey)) Hotkey = "Ctrl+Alt+L";
        return this;
    }

    /// <summary>„dash.example.com“ → „https://dash.example.com“; nur http/https, ohne Pfadreste.</summary>
    public static string NormalizeServer(string value)
    {
        var v = (value ?? "").Trim().TrimEnd('/');
        if (v.Length == 0) return null;
        if (!v.Contains("://")) v = "https://" + v;
        if (!Uri.TryCreate(v, UriKind.Absolute, out var u)) return null;
        if (u.Scheme != Uri.UriSchemeHttps && u.Scheme != Uri.UriSchemeHttp) return null;
        return u.GetLeftPart(UriPartial.Authority);
    }
}
