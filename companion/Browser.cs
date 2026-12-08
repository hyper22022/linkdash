using System.Diagnostics;
using Microsoft.Win32;

namespace LinkDash.Companion;

/// <summary>Öffnet Links im Standardbrowser oder in Firefox (neuer Tab). Nur http/https.</summary>
internal static class Browser
{
    public static bool Open(string url, Settings settings)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u)) return false;
        if (u.Scheme != Uri.UriSchemeHttp && u.Scheme != Uri.UriSchemeHttps) return false;
        try
        {
            if (settings.Browser == "firefox")
            {
                var firefox = FindFirefox();
                if (firefox != null)
                {
                    var psi = new ProcessStartInfo(firefox) { UseShellExecute = false };
                    psi.ArgumentList.Add("-new-tab");
                    psi.ArgumentList.Add(u.AbsoluteUri);
                    Process.Start(psi);
                    return true;
                }
            }
            Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true });
            return true;
        }
        catch
        {
            return false;
        }
    }

    public static string FindFirefox()
    {
        const string appPath = @"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\firefox.exe";
        foreach (var hive in new[] { Registry.CurrentUser, Registry.LocalMachine })
        {
            try
            {
                using var key = hive.OpenSubKey(appPath);
                if (key?.GetValue("") is string p && File.Exists(p)) return p;
            }
            catch
            {
                // weiter suchen
            }
        }
        foreach (var dir in new[] { Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.ProgramFilesX86 })
        {
            var p = Path.Combine(Environment.GetFolderPath(dir), "Mozilla Firefox", "firefox.exe");
            if (File.Exists(p)) return p;
        }
        return null;
    }
}

/// <summary>Start mit Windows über HKCU\...\Run (ohne Administratorrechte).</summary>
internal static class Autostart
{
    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string Name = "LinkDashCompanion";

    private static string Command => $"\"{Environment.ProcessPath}\" --background";

    public static bool IsEnabled()
    {
        using var key = Registry.CurrentUser.OpenSubKey(RunKey);
        return key?.GetValue(Name) is string v && v.Length > 0;
    }

    public static void Set(bool enabled)
    {
        using var key = Registry.CurrentUser.CreateSubKey(RunKey, true);
        if (enabled) key.SetValue(Name, Command);
        else key.DeleteValue(Name, false);
    }

    /// <summary>Pfad aktualisieren, falls die EXE verschoben wurde.</summary>
    public static void Refresh()
    {
        if (IsEnabled()) Set(true);
    }
}
