using System.Diagnostics;
using System.Net.Http.Headers;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;

namespace LinkDash.Companion;

/// <summary>Neue Version auf GitHub (Release mit passender EXE).</summary>
internal sealed record UpdateInfo(Version Version, string DownloadUrl, long Size, string Sha256, string PageUrl)
{
    public string Text => Updater.Format(Version);
}

/// <summary>
/// Prüft das neueste GitHub-Release und tauscht die laufende EXE aus:
/// herunterladen → Größe und SHA-256 (von GitHub) prüfen → alte EXE in „.old“ umbenennen → neue einsetzen → neu starten.
/// </summary>
internal static class Updater
{
    private const string Repo = "hyper22022/linkdash";
    private static readonly HttpClient Http = CreateClient();

    private static HttpClient CreateClient()
    {
        var h = new HttpClient { Timeout = TimeSpan.FromMinutes(10) };
        h.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("LinkDashCompanion", Format(Current)));
        return h;
    }

    public static Version Current => Normalize(Assembly.GetEntryAssembly()?.GetName().Version ?? new Version(0, 0, 0));

    public static string Format(Version v) => $"{v.Major}.{v.Minor}.{Math.Max(0, v.Build)}";

    private static Version Normalize(Version v) => new(v.Major, v.Minor, Math.Max(0, v.Build));

    /// <summary>Liefert die neuere Version oder null (aktuell, kein passender Download oder GitHub nicht erreichbar).</summary>
    public static async Task<UpdateInfo> CheckAsync(CancellationToken ct = default)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, $"https://api.github.com/repos/{Repo}/releases/latest");
        req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
        using var resp = await Http.SendAsync(req, ct);
        if (!resp.IsSuccessStatusCode) return null;
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync(ct));
        var root = doc.RootElement;
        var tag = root.TryGetProperty("tag_name", out var t) ? t.GetString() ?? "" : "";
        if (!Version.TryParse(tag.TrimStart('v', 'V'), out var latest)) return null;
        latest = Normalize(latest);
        if (latest <= Current) return null;
        if (!root.TryGetProperty("assets", out var assets)) return null;
        foreach (var a in assets.EnumerateArray())
        {
            var name = a.TryGetProperty("name", out var n) ? n.GetString() ?? "" : "";
            if (!name.StartsWith("LinkDashCompanion-", StringComparison.OrdinalIgnoreCase) || !name.EndsWith("-win-x64.exe", StringComparison.OrdinalIgnoreCase)) continue;
            string sha = null;
            if (a.TryGetProperty("digest", out var d) && d.ValueKind == JsonValueKind.String && (d.GetString() ?? "").StartsWith("sha256:", StringComparison.OrdinalIgnoreCase))
                sha = d.GetString()[7..].ToLowerInvariant();
            return new UpdateInfo(
                latest,
                a.GetProperty("browser_download_url").GetString(),
                a.TryGetProperty("size", out var s) ? s.GetInt64() : 0,
                sha,
                root.TryGetProperty("html_url", out var h) ? h.GetString() : $"https://github.com/{Repo}/releases/latest");
        }
        return null; // Release ohne EXE (z. B. wird noch gebaut) → später erneut prüfen
    }

    /// <summary>Lädt das Update, setzt es an die Stelle der laufenden EXE und startet die neue Version.</summary>
    public static async Task InstallAsync(UpdateInfo u, IProgress<int> progress, CancellationToken ct = default)
    {
        var exe = Environment.ProcessPath ?? throw new InvalidOperationException("Programmpfad unbekannt.");
        if (!Uri.TryCreate(u.DownloadUrl, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps || !uri.Host.EndsWith("github.com", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Unerwartete Download-Adresse.");

        var tmp = exe + ".new";
        var old = exe + ".old";
        try
        {
            using (var resp = await Http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, ct))
            {
                resp.EnsureSuccessStatusCode();
                await using var src = await resp.Content.ReadAsStreamAsync(ct);
                await using var dst = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None);
                using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
                var buf = new byte[81920];
                long done = 0;
                int last = -1;
                int read;
                while ((read = await src.ReadAsync(buf, ct)) > 0)
                {
                    await dst.WriteAsync(buf.AsMemory(0, read), ct);
                    hash.AppendData(buf, 0, read);
                    done += read;
                    if (u.Size > 0)
                    {
                        int pct = (int)Math.Min(100, done * 100 / u.Size);
                        if (pct != last) { last = pct; progress?.Report(pct); }
                    }
                }
                if (u.Size > 0 && done != u.Size) throw new InvalidDataException("Download unvollständig.");
                var actual = Convert.ToHexString(hash.GetHashAndReset()).ToLowerInvariant();
                if (u.Sha256 != null && actual != u.Sha256) throw new InvalidDataException("Prüfsumme stimmt nicht – Update verworfen.");
            }

            // Laufende EXE lässt sich umbenennen, aber nicht überschreiben
            if (File.Exists(old)) File.Delete(old);
            File.Move(exe, old);
            try
            {
                File.Move(tmp, exe);
            }
            catch
            {
                File.Move(old, exe); // zurückrollen
                throw;
            }
        }
        catch
        {
            try { File.Delete(tmp); } catch { /* egal */ }
            throw;
        }

        var psi = new ProcessStartInfo(exe) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(exe) };
        psi.ArgumentList.Add("--updated");
        Process.Start(psi);
    }

    /// <summary>Reste eines vorigen Updates entfernen (beim Start der neuen Version).</summary>
    public static void Cleanup()
    {
        try
        {
            var exe = Environment.ProcessPath;
            if (exe == null) return;
            foreach (var f in new[] { exe + ".old", exe + ".new" })
            {
                if (File.Exists(f)) File.Delete(f);
            }
        }
        catch
        {
            // alte Datei evtl. noch gesperrt – beim nächsten Start erneut
        }
    }
}
