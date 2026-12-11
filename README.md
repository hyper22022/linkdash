# LinkDash

*Self-hosted link dashboard and bookmark manager with archiving, browser extension, multi-user support and TOTP 2FA – zero dependencies, German UI.*

LinkDash ist ein selbst gehostetes Dashboard für Links und Lesezeichen: Seiten (Rubriken) mit Gruppen, Icons aus freien Icon-Sammlungen, Erreichbarkeitsanzeige, Archivkopien von Webseiten, Browser-Erweiterung für Firefox (Desktop + Android), Chrome und Edge, mehrere Benutzer und Zwei-Faktor-Anmeldung.

- **Keine Abhängigkeiten** – nur Node.js; das Docker-Image ist klein und schnell gebaut.
- **Daten in einem Ordner** (`/data`): JSON-Datenbank, Icons, Archive.
- **Für den Betrieb hinter einem Reverse-Proxy** (Nginx Proxy Manager, Traefik, Caddy) gedacht.

## Funktionen

- **Seiten, Unterseiten und Gruppen:** Leiste links oder oben, Unterseiten (z. B. Gaming › Diablo 4), Symbole als Emoji, Icon oder eigenes Bild; Kacheln, kompakte Liste, Liste mit Beschreibung oder nur Icons; Breite automatisch nach Inhalt oder per Ziehen; Sortierung manuell, A–Z, Z–A oder „Neueste zuerst“.
- **Links verwalten:** Drag & Drop zwischen Gruppen und Seiten (kurz über einer Seite halten öffnet sie), ganze Gruppen auf andere Seiten und Unterseiten ziehen, Rechtsklick-Menü, Löschen mit „Rückgängig“, Schlagwörter, Suche (`/`, `#schlagwort`).
- **Öffnen:** neuer Tab, gleicher Tab, Popup-Fenster oder Overlay. Seiten, die keine Einbettung erlauben, werden erkannt und automatisch anders geöffnet.
- **Icons:** automatisch per Name aus *Dashboard Icons*, *selfh.st* und *Simple Icons* (über jsDelivr), sonst das Website-Icon; außerdem Datei, Bild-URL, Buchstabe oder Emoji. Alles wird verkleinert und lokal gespeichert.
- **Erreichbarkeit:** grüner, gelber oder roter Punkt hinter dem Namen (Prüfung durch den Server).
- **Lesezeichen und Archiv:** Eingang „Unsortiert“, Archivkopien von Seiten (statisch, ohne Skripte, mit eingebetteten Bildern und Schriften), optional mit Screenshot. Import aus Browser-Lesezeichen (HTML), Linkwarden (JSON) und LinkDash-Export.
- **Browser-Erweiterung:** Seite oder Link speichern, Schlagwörter, Zielseite, Archiv. Kopplung mit 6-stelligem Code.
- **Apps:** Windows-Begleit-App (Popout im Infobereich) und Wear-OS-App für die Smartwatch.
- **Als App installierbar** (PWA) auf Handy und PC.
- **Benutzer und Sicherheit:** Rollen Admin/Benutzer, private oder geteilte Seiten, TOTP-2FA (auf Wunsch Pflicht), Wiederherstellungscodes, Sitzungsübersicht.

## Schnellstart mit Docker Compose

```bash
git clone https://github.com/hyper22022/linkdash.git
cd linkdash
cp .env.example .env
# .env anpassen: mindestens PUBLIC_URL und SECRET_KEY (openssl rand -base64 48)
docker compose up -d --build
docker compose logs linkdash     # zeigt den Einrichtungscode
```

Danach die Seite über den Reverse-Proxy öffnen (lokal: <http://127.0.0.1:3210>), den **Einrichtungscode** aus dem Log eingeben und das Admin-Konto anlegen. Ohne diesen Code kann niemand die Erstinstallation übernehmen.

Ein veröffentlichtes Image (`ghcr.io/hyper22022/linkdash:1.10.0`) lässt sich statt des lokalen Builds über `LINKDASH_IMAGE` in der `.env` verwenden (siehe „Veröffentlichen“).

## Reverse-Proxy (z. B. Nginx Proxy Manager)

1. **Proxy Host** anlegen: Domain z. B. `dash.example.com`, Ziel `http://<docker-host>:3210` – oder, wenn NPM im selben Docker-Netz läuft, `http://linkdash:3210` (siehe Kommentar `networks` in `docker-compose.yml`).
2. **SSL:** Zertifikat anfordern, „Force SSL“ und „HTTP/2“ aktivieren. HSTS setzt LinkDash selbst, sobald es über HTTPS aufgerufen wird.
3. In der `.env`: `PUBLIC_URL=https://dash.example.com` und `TRUST_PROXY=1`.
4. Für große Archive/Importe im Proxy die maximale Upload-Größe erhöhen (NPM → *Advanced*: `client_max_body_size 50m;`).

Wichtig: Mit `TRUST_PROXY` vertraut LinkDash den Kopfzeilen `X-Forwarded-For/-Proto`. Der Port darf dann **nur für den Proxy** erreichbar sein (Standard: Bindung an `127.0.0.1`).

## Konfiguration

Alle Einstellungen per Umgebungsvariable (`.env`), vollständige Liste mit Erklärungen in [`.env.example`](.env.example):

| Variable | Standard | Bedeutung |
|---|---|---|
| `PUBLIC_URL` | – | Öffentliche Adresse hinter dem Proxy |
| `TRUST_PROXY` | `1` (Compose) | Anzahl vorgeschalteter Proxys (`0` = keiner) |
| `SECRET_KEY` | – | Schlüssel für die Verschlüsselung der 2FA-Geheimnisse (sonst `data/secret.key`) |
| `SETUP_TOKEN` | zufällig | Einrichtungscode für das erste Konto |
| `OUTBOUND_PRIVATE` | `all` | Server-Abrufe in private Netze: `all`, `admin`, `none` |
| `FETCH_INSECURE_TLS` | `true` | Selbst signierte Zertifikate interner Dienste akzeptieren |
| `ARCHIVE_MAX_MB` / `ARCHIVE_KEEP` | `40` / `5` | Archivgröße und Stände je Link |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error` |
| `LINKDASH_BIND` / `LINKDASH_PORT` | `127.0.0.1` / `3210` | Port-Bindung auf dem Host |

## Anmeldung über Google, Microsoft oder Authelia (OAuth/OIDC)

Optional zusätzlich zum Passwort. Voraussetzung: `PUBLIC_URL` ist gesetzt.

1. Beim Anbieter eine Anwendung anlegen und als **Redirect URI** `https://dash.example.com/auth/oidc/<anbieter>/callback` eintragen (`google`, `microsoft` oder `authelia`).
2. Client-ID und -Secret als Administrator unter *Einstellungen → Verwaltung → Anmeldung über OAuth* eintragen und speichern – oder alternativ in der `.env` (Variablen `OIDC_…`, siehe [`.env.example`](.env.example); diese haben Vorrang).
3. In LinkDash unter *Einstellungen → Sicherheit* das Konto **verknüpfen**. Danach erscheint auf der Anmeldeseite „Mit … anmelden“.

Beispiel für **Authelia** (`configuration.yml`):

```yaml
identity_providers:
  oidc:
    clients:
      - client_id: linkdash
        client_name: LinkDash
        client_secret: '$pbkdf2-sha512$…'   # Hash des Secrets (authelia crypto hash generate)
        public: false
        authorization_policy: two_factor
        redirect_uris: [https://dash.example.com/auth/oidc/authelia/callback]
        scopes: [openid, email, profile]
        token_endpoint_auth_method: client_secret_basic
```

Sicherheit: Authorization Code mit PKCE, `state` und `nonce`; das ID-Token wird mit den Schlüsseln des Anbieters geprüft. Konten werden ausschließlich über die feste Kennung des Anbieters zugeordnet, nie über die E-Mail-Adresse. Neue Konten entstehen nur mit `OIDC_AUTO_CREATE=true`. Ist 2FA aktiv, wird der Code auch nach OAuth abgefragt (`OIDC_REQUIRE_2FA`).

## Browser-Erweiterung

In LinkDash unter **Einstellungen → Erweiterung & Apps**:

- **Chrome/Edge:** ZIP herunterladen, entpacken, unter `chrome://extensions` mit „Entpackte Erweiterung laden“ einbinden.
- **Firefox (Desktop und Android, dauerhaft):** Firefox verlangt eine kostenlose Signatur durch Mozilla; die Erweiterung bleibt dabei privat („nicht gelistet“). API-Schlüssel unter <https://addons.mozilla.org/developers/addon/api/key/> erzeugen, dann:

  ```bash
  docker compose run --rm -e AMO_JWT_ISSUER='user:…' -e AMO_JWT_SECRET='…' linkdash node tools/sign-firefox.js
  ```

  Die signierte Datei landet in `/data/extension-signed/` und wird in LinkDash zum Installieren angeboten – am PC per Klick, am Handy per QR-Code (Firefox für Android: *Einstellungen → Über Firefox → 5× auf das Logo tippen → „Erweiterung aus Datei installieren“*).
- **Verbinden:** In der Erweiterung Server-Adresse und einen in LinkDash erzeugten **Kopplungscode** eingeben. Jedes Gerät erhält einen eigenen Zugang, der sich in LinkDash widerrufen lässt.

## Windows-Begleit-App

Kleines Programm für den Infobereich (Taskleiste): Klick aufs Symbol oder **Strg+Alt+L** öffnet ein Popout mit deinem LinkDash – unten rechts oder in der Bildschirmmitte. Die Größe lässt sich am Rand mit der Maus ziehen und wird gemerkt. Ein Klick auf einen Link öffnet ihn im **Standardbrowser oder in Firefox**; danach schließt sich das Popout oder bleibt offen (einstellbar). Optional **Start mit Windows**.

1. `LinkDashCompanion-<version>-win-x64.exe` aus den [Releases](https://github.com/hyper22022/linkdash/releases/latest) herunterladen (eine Datei, keine Installation; benötigt die Edge WebView2 Runtime, unter Windows 10/11 vorhanden).
2. Starten, Server-Adresse eintragen, im Popout anmelden und „Angemeldet bleiben“ ankreuzen.
3. Rechtsklick aufs Symbol → *Einstellungen*: Tastenkürzel, Position, Größe, Verhalten nach dem Öffnen, Browser, Autostart, Update-Suche.

**Updates:** Die App prüft kurz nach dem Start und danach alle 6 Stunden das neueste Release auf GitHub (abschaltbar). Gibt es eine neue Version, erscheint ein Hinweis; ein Klick darauf (oder *Rechtsklick → Update auf … installieren*) lädt die EXE, prüft Größe und SHA-256-Prüfsumme, tauscht die Datei aus und startet die neue Version. Von Hand: *Rechtsklick → Nach Updates suchen*. Liegt die EXE in einem Ordner ohne Schreibrechte (z. B. „Programme“), öffnet sich stattdessen die Release-Seite.

Die Anmeldung über Google ist im Popout nicht möglich (Google sperrt eingebettete Browser) – dort Passwort oder Authelia/Microsoft verwenden. Quellcode: `companion/` (C#/.NET 8, WinForms + WebView2), gebaut von GitHub Actions.

## Wear-OS-App (Smartwatch)

Deine Seiten und Unterseiten als Menü auf der Uhr (z. B. Galaxy Watch), jeweils mit Icon. Auf einer Seite stehen zuerst ihre Unterseiten, dann die Links nach Gruppen. Ein Tipp auf einen Link übergibt ihn an den **Standardbrowser der Uhr**. Die App läuft eigenständig (WLAN, LTE oder über das gekoppelte Handy), merkt sich die Links für den Offline-Fall und lässt sich mit der Krone bzw. Lünette scrollen.

1. `LinkDashWear-<version>.apk` aus den [Releases](https://github.com/hyper22022/linkdash/releases/latest) herunterladen.
2. Auf der Uhr die Entwickleroptionen einschalten (*Einstellungen → Info zur Uhr → Software → mehrmals auf „Softwareversion“ tippen*), dann unter *Entwickleroptionen* **ADB-Debugging** und **Debuggen über WLAN** einschalten. Uhr und PC müssen im selben WLAN sein.
3. Am PC mit den [Android Platform-Tools](https://developer.android.com/tools/releases/platform-tools) (Ordner entpacken, darin die Eingabeaufforderung öffnen):
   ```
   adb pair <IP>:<Kopplungs-Port>      # Werte unter „Debuggen über WLAN → Neues Gerät koppeln“, Code eingeben
   adb connect <IP>:<Port>             # Werte oben unter „Debuggen über WLAN“
   adb install -r LinkDashWear-<version>.apk
   ```
   Spätere Updates installiert die App selbst (siehe unten); per ADB geht es weiterhin mit `adb install -r …`, die Kopplung bleibt dabei erhalten.
4. App „LinkDash“ auf der Uhr öffnen → **Server-Adresse** (z. B. `bookmarks.example.de`) und **Kopplungscode** eingeben. Den Code erzeugst du in LinkDash unter *Einstellungen → Erweiterung & Apps*. Die Uhr erhält einen Zugang, der **nur lesen** darf und sich dort einzeln widerrufen lässt.

**Updates:** Die App sucht beim Öffnen höchstens alle 12 Stunden nach einem neuen Release auf GitHub (abschaltbar unter *Einstellungen* auf der Uhr, dort auch „Nach Updates suchen“). Ist eines da, erscheint oben „Update auf …“. Ein Tipp lädt die APK, prüft Größe und SHA-256-Prüfsumme und übergibt sie an Android; die Uhr fragt einmal nach Bestätigung. Beim ersten Mal muss LinkDash erlaubt werden, Apps zu installieren („Unbekannte Apps installieren“) – die App öffnet die passende Einstellung, sofern die Uhr sie anbietet. Android installiert ein Update nur, wenn es mit demselben Schlüssel signiert ist wie die installierte App.

Damit ein eigener Browser die Links annimmt, muss er sich in seinem Manifest für Web-Links anmelden (`ACTION_VIEW` mit den Kategorien `DEFAULT` und `BROWSABLE` für `http`/`https`). Ist kein Browser installiert, meldet die App das. Ist mehr als einer installiert, fragt Wear OS einmalig nach dem Standard.

Quellcode: `wear/` (Kotlin, Compose for Wear OS), gebaut von GitHub Actions. Damit Updates ohne Neuinstallation funktionieren, wird die APK mit einem festen Schlüssel signiert: einmalig die Repository-Secrets `ANDROID_KEYSTORE_BASE64` (Keystore als Base64, JKS oder PKCS12) und `ANDROID_KEYSTORE_PASSWORD` anlegen. Optional `ANDROID_KEY_ALIAS` (sonst wird der erste Schlüssel verwendet) und `ANDROID_KEY_PASSWORD` (sonst gleich dem Keystore-Passwort). Ohne sie signiert GitHub mit einem wechselnden Testschlüssel, und vor jedem Update muss die App deinstalliert und neu gekoppelt werden.

## Betrieb

- **Update:** `git pull && docker compose up -d --build` (bzw. neues Image-Tag eintragen). Daten bleiben im Volume.
- **Sicherung:** Volume `linkdash-data` sichern, z. B.
  `docker run --rm -v linkdash_linkdash-data:/data -v "$PWD":/backup alpine tar czf /backup/linkdash-backup.tgz -C /data .`
  Den `SECRET_KEY` getrennt davon aufbewahren – ohne ihn lassen sich 2FA-Geheimnisse nicht entschlüsseln.
- **Protokoll:** `docker compose logs -f linkdash`. Sicherheitsereignisse (fehlgeschlagene Anmeldungen, 2FA-Sperren, Admin-Aktionen) stehen einzeilig im Log und lassen sich mit fail2ban oder CrowdSec auswerten (`auth.login_failed`, `auth.2fa_failed`, …).
- **2FA verloren:** Wiederherstellungscode verwenden oder ein Admin setzt 2FA unter *Einstellungen → Verwaltung* zurück.

## Sicherheit

Kurzüberblick (Details und Meldeweg für Schwachstellen: [SECURITY.md](SECURITY.md)):

- Passwörter mit scrypt (OWASP-Parameter), Sitzungs-Cookies `HttpOnly`, `SameSite=Lax`, hinter HTTPS `Secure` mit `__Host-`-Präfix.
- TOTP-2FA mit verschlüsselten Geheimnissen (AES-256-GCM), Schutz gegen Wiederverwendung von Codes, gestaffelte Sperre bei Fehlversuchen, Wiederherstellungscodes als HMAC.
- Einrichtungscode für die Erstinstallation, Rate-Limits, CSRF-Schutz (eigener Header, Origin- und Fetch-Metadata-Prüfung), strenge Content-Security-Policy ohne Inline-Skripte.
- SSRF-Schutz für Server-Abrufe: Prüfung der aufgelösten IP (auch bei Weiterleitungen), Cloud-Metadaten/Link-Local immer gesperrt, private Netze konfigurierbar.
- Archivkopien laufen in einer Sandbox ohne Skripte und ohne externe Verbindungen.
- Container ohne Root, mit schreibgeschütztem Dateisystem und ohne Zusatzrechte.

## Entwicklung

```bash
npm start     # http://localhost:3210 (Daten in ./data, Einrichtungscode in der Konsole)
npm test      # Integrations- und Sicherheitstests der API
```

Aufbau: `server.js` (HTTP, Middleware), `routes/` (Endpunkte), `lib/` (Sicherheit, Datenmodell, Abrufe, Archiv), `public/` (Oberfläche, Vanilla JS), `extension/` (Browser-Erweiterung, Manifest V3), `companion/` (Windows-App), `wear/` (Wear-OS-App).

### Veröffentlichen

Ein Tag `vX.Y.Z` startet den Workflow `.github/workflows/release.yml`: Tests, Multi-Arch-Image (amd64/arm64) nach `ghcr.io/hyper22022/linkdash` und ein GitHub-Release mit dem Abschnitt aus dem [CHANGELOG](CHANGELOG.md). Das Release entsteht zuerst als Entwurf, bekommt Windows-EXE und Wear-APK angehängt und wird erst dann veröffentlicht – nötig, weil im Repository „unveränderliche Releases“ aktiv sind. **Releases deshalb nicht von Hand anlegen oder veröffentlichen, nur den Tag pushen.**

## Lizenz

[MIT](LICENSE)
