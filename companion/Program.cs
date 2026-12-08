namespace LinkDash.Companion;

internal static class Program
{
    /// <summary>Einstieg: nur eine Instanz. Ein zweiter Start öffnet das Popout der laufenden Instanz.</summary>
    [STAThread]
    private static void Main(string[] args)
    {
        using var mutex = new Mutex(true, @"Local\LinkDashCompanion", out bool first);
        using var showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\LinkDashCompanion.Show");
        if (!first)
        {
            showEvent.Set();
            return;
        }

        ApplicationConfiguration.Initialize();
        bool background = args.Any(a => string.Equals(a, "--background", StringComparison.OrdinalIgnoreCase));
        Application.Run(new TrayContext(showEvent, !background));
        GC.KeepAlive(mutex);
    }
}
