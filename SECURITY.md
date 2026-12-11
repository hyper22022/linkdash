# Sicherheit

## Schwachstellen melden

Bitte Sicherheitslücken **nicht** als öffentliches Issue melden, sondern über *Security → Report a vulnerability* (GitHub Private Vulnerability Reporting) in diesem Repository. Wir bestätigen den Eingang zeitnah und veröffentlichen eine Korrektur samt Hinweis im [CHANGELOG](CHANGELOG.md).

Unterstützt wird jeweils die neueste Version.

## Sicherheitskonzept

### Anmeldung und Sitzungen
- Passwörter: scrypt (N=2^15, r=8, p=3), mindestens 10 Zeichen; Altwerte werden bei der Anmeldung neu gehasht. Gleichzeitige Berechnungen sind begrenzt (Schutz vor Überlastung).
- Unbekannte Benutzernamen kosten genauso viel Zeit wie bekannte; Fehlermeldungen verraten nicht, ob ein Konto existiert.
- Rate-Limits (nur Fehlversuche): 20 je IP und 10 je Benutzername in 15 Minuten.
- Sitzungstoken: 256 Bit Zufall, gespeichert wird nur der SHA-256-Hash. Cookie `HttpOnly`, `SameSite=Lax`, hinter HTTPS `Secure` mit `__Host-`-Präfix. Gleitender Ablauf (12 h bzw. 30 Tage mit „angemeldet bleiben“), spätestens nach 90 Tagen neu anmelden.
- Neue Sitzung nach jeder Anmeldung; andere Sitzungen enden bei Passwortänderung, beim Ein- oder Ausschalten von 2FA und bei Admin-Eingriffen.
- Erstinstallation nur mit Einrichtungscode aus dem Server-Log.

### Anmeldung über OAuth/OpenID Connect (optional)
- Authorization Code Flow mit PKCE (S256), `state` (an ein HttpOnly-Cookie gebunden, 10 Minuten, einmalig) und `nonce`.
- ID-Token: Signatur über die JWKS des Anbieters, Aussteller, Empfänger (`aud`/`azp`), Ablauf und `nonce` werden geprüft.
- Zuordnung nur über Aussteller + `sub`, nie über die E-Mail-Adresse. Verknüpfen nur aus einer angemeldeten Sitzung über eine einmalige, 2 Minuten gültige Adresse (CSRF-geschützt erzeugt).
- Automatisches Anlegen von Konten ist standardmäßig aus; wenn an, nur mit bestätigter E-Mail und optionaler Positivliste.
- Bei aktivem TOTP wird der Code standardmäßig auch nach OAuth abgefragt.

### Zwei-Faktor-Anmeldung (TOTP, RFC 6238)
- 160-Bit-Geheimnis, verschlüsselt mit AES-256-GCM und an das Benutzerkonto gebunden. Schlüssel aus `SECRET_KEY` (empfohlen) oder `data/secret.key`.
- Jeder Code ist nur einmal gültig (Schutz gegen Wiederverwendung), Toleranz ±30 Sekunden.
- Gestaffelte Sperre: nach je 5 Fehlversuchen 15 min, 30 min, 1 h … bis 24 h; zusätzlich höchstens 5 Versuche je Anmeldevorgang.
- 8 Wiederherstellungscodes mit je 60 Bit, gespeichert als HMAC-SHA-256; jeder Code ist einmalig.
- Abschalten von 2FA und neue Wiederherstellungscodes erfordern Passwort **und** aktuellen Code.
- Administratoren können 2FA für alle Konten vorschreiben.

### Webanwendung
- CSRF: schreibende Anfragen brauchen den Header `X-LinkDash`, eine passende `Origin` und werden bei `Sec-Fetch-Site: cross-site` abgewiesen.
- Der Browser verbindet sich nur mit dem eigenen Server; einzige Ausnahme ist `api.ipify.org`, und nur wenn die Anzeige der öffentlichen IP eingeschaltet ist (standardmäßig aus).
- Content-Security-Policy ohne `unsafe-inline` für Skripte und Styles, `frame-ancestors 'self'`, `X-Content-Type-Options`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy`, HSTS bei HTTPS.
- Alle Eingaben werden serverseitig geprüft und bereinigt; gefährliche URL-Schemata (`javascript:`, `data:` …) werden abgelehnt. Die Oberfläche setzt Inhalte nur als Text ein.
- Seiten-Rechte: privat, geteilt (lesen) oder geteilt (bearbeiten); Link-IDs sind global eindeutig, damit keine fremden Archive erreichbar sind.

### Server-Abrufe (Icons, Status, Archiv, Einbettungsprüfung)
- Nur `http`/`https`, ohne Zugangsdaten in der Adresse; Größen- und Zeitlimits.
- Die **aufgelöste** IP-Adresse wird geprüft – auch nach jeder Weiterleitung und gegen DNS-Rebinding (verbunden wird mit der geprüften Adresse).
- Immer gesperrt: Link-Local und Cloud-Metadaten (`169.254.0.0/16`, `fe80::/10`, `fd00:ec2::/32`), `0.0.0.0/8`, Multicast, reservierte Bereiche.
- Private Netze (`10/8`, `172.16/12`, `192.168/16`, `127/8`, `100.64/10`, `fc00::/7` …) über `OUTBOUND_PRIVATE` steuerbar: `all` (Homelab), `admin` oder `none` (öffentliche Instanzen).

### Archiv
- Archivkopien enthalten keine Skripte, Frames oder Ereignis-Attribute und werden mit `Content-Security-Policy: sandbox` ohne externe Verbindungen ausgeliefert – auch beim direkten Aufruf.
- Zugriff nur für angemeldete Benutzer mit Leserecht auf den Link.

### Browser-Erweiterung
- Zugangstoken (256 Bit) je Gerät, nur als Hash gespeichert, nur für die Erweiterungs-Endpunkte gültig, jederzeit widerrufbar. Die Wear-OS-App erhält einen Lese-Zugang: Er wird bei jeder nicht lesenden Anfrage (alles außer GET) abgewiesen.
- Kopplungscode: 6 Ziffern, 10 Minuten gültig, einmalig; Versuche je IP und global begrenzt.
- CORS nur für Erweiterungs-Herkünfte und nur auf `/api/ext/`.

### Betrieb
- Container als Benutzer `node`, schreibgeschütztes Dateisystem, `cap_drop: ALL`, `no-new-privileges`.
- Datenbank mit Dateirechten `0600`, atomar geschrieben.
- Sicherheitsereignisse werden einzeilig protokolliert (für fail2ban/CrowdSec).

## Empfehlungen für den Betrieb
- Nur über HTTPS (Reverse-Proxy) erreichbar machen und `PUBLIC_URL` sowie `TRUST_PROXY` setzen.
- `SECRET_KEY` setzen und getrennt von Datensicherungen aufbewahren.
- 2FA für alle Konten vorschreiben (*Einstellungen → Verwaltung*).
- Bei fremden Benutzern `OUTBOUND_PRIVATE=none` oder `admin` verwenden.
