using System.Runtime.InteropServices;

namespace LinkDash.Companion;

internal static class Native
{
    public const int WM_HOTKEY = 0x0312;
    public const uint MOD_ALT = 0x1, MOD_CONTROL = 0x2, MOD_SHIFT = 0x4, MOD_WIN = 0x8, MOD_NOREPEAT = 0x4000;

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool UnregisterHotKey(IntPtr hWnd, int id);

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

    /// <summary>Abgerundete Ecken unter Windows 11 (ältere Windows-Versionen ignorieren das).</summary>
    public static void RoundCorners(IntPtr hwnd)
    {
        try
        {
            int preference = 2; // DWMWCP_ROUND
            DwmSetWindowAttribute(hwnd, 33, ref preference, sizeof(int)); // DWMWA_WINDOW_CORNER_PREFERENCE
            int dark = 1;
            DwmSetWindowAttribute(hwnd, 20, ref dark, sizeof(int)); // DWMWA_USE_IMMERSIVE_DARK_MODE
        }
        catch
        {
            // nicht verfügbar
        }
    }
}

/// <summary>Globales Tastenkürzel über ein unsichtbares Fenster.</summary>
internal sealed class HotkeyWindow : NativeWindow, IDisposable
{
    private const int Id = 0x4C44; // "LD"
    private readonly Action onHotkey;
    private bool registered;

    public HotkeyWindow(Action onHotkey)
    {
        this.onHotkey = onHotkey;
        CreateHandle(new CreateParams());
    }

    /// <summary>Registriert z. B. "Ctrl+Alt+L". Liefert false, wenn ungültig oder schon von einem anderen Programm belegt.</summary>
    public bool Register(string text)
    {
        Unregister();
        if (!TryParse(text, out uint mods, out uint vk)) return false;
        registered = Native.RegisterHotKey(Handle, Id, mods | Native.MOD_NOREPEAT, vk);
        return registered;
    }

    public void Unregister()
    {
        if (registered) Native.UnregisterHotKey(Handle, Id);
        registered = false;
    }

    public static bool TryParse(string text, out uint mods, out uint vk)
    {
        mods = 0;
        vk = 0;
        if (string.IsNullOrWhiteSpace(text)) return false;
        var parts = text.Split('+', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        foreach (var raw in parts)
        {
            var p = raw.ToLowerInvariant();
            switch (p)
            {
                case "ctrl": case "strg": case "control": mods |= Native.MOD_CONTROL; break;
                case "alt": mods |= Native.MOD_ALT; break;
                case "shift": case "umschalt": mods |= Native.MOD_SHIFT; break;
                case "win": case "windows": mods |= Native.MOD_WIN; break;
                default:
                    if (vk != 0 || !Enum.TryParse(raw, true, out Keys key)) return false;
                    vk = (uint)(key & Keys.KeyCode);
                    break;
            }
        }
        return vk != 0 && mods != 0;
    }

    /// <summary>Tastendruck → Text wie "Ctrl+Alt+L" (für das Einstellungsfenster).</summary>
    public static string Describe(Keys data)
    {
        var key = data & Keys.KeyCode;
        if (key is Keys.ControlKey or Keys.ShiftKey or Keys.Menu or Keys.LWin or Keys.RWin or Keys.None) return null;
        var list = new List<string>();
        if ((data & Keys.Control) != 0) list.Add("Ctrl");
        if ((data & Keys.Alt) != 0) list.Add("Alt");
        if ((data & Keys.Shift) != 0) list.Add("Shift");
        if (list.Count == 0) return null;
        list.Add(key.ToString());
        return string.Join("+", list);
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == Native.WM_HOTKEY && m.WParam.ToInt32() == Id) onHotkey();
        base.WndProc(ref m);
    }

    public void Dispose()
    {
        Unregister();
        DestroyHandle();
    }
}
