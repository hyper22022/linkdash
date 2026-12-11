namespace LinkDash.Companion;

internal static class Program
{
    /// <summary>Einstieg: nur eine Instanz. Ein zweiter Start öffnet das Popout der laufenden Instanz.</summary>
    [STAThread]
    private static void Main(string[] args)
    {
        bool updated = args.Any(a => string.Equals(a, "--updated", StringComparison.OrdinalIgnoreCase));
        using var mutex = new Mutex(false, @"Local\LinkDashCompanion");
        using var showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\LinkDashCompanion.Show");
        bool first;
        try
        {
            // Nach einem Update wartet die neue Version, bis sich die alte beendet hat
            first = mutex.WaitOne(updated ? TimeSpan.FromSeconds(30) : TimeSpan.Zero);
        }
        catch (AbandonedMutexException)
        {
            first = true; // alte Instanz wurde beendet, ohne freizugeben
        }
        if (!first)
        {
            if (!updated) showEvent.Set();
            return;
        }

        if (updated) Updater.Cleanup();
        ApplicationConfiguration.Initialize();
        bool background = updated || args.Any(a => string.Equals(a, "--background", StringComparison.OrdinalIgnoreCase));
        Application.Run(new TrayContext(showEvent, !background, updated));
        GC.KeepAlive(mutex);
    }
}
