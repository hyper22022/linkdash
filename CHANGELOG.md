# Änderungsprotokoll

Format nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionierung nach [SemVer](https://semver.org/lang/de/).

## [1.11.0] – 2026-12-11

### Geändert
- **Release-Ablauf für unveränderliche GitHub-Releases:** Das Release wird zuerst als Entwurf angelegt, dann werden Windows-EXE und Wear-APK angehängt, erst danach wird es veröffentlicht. Schlägt ein Build fehl, bleibt es ein Entwurf. Releases deshalb nicht von Hand anlegen – nur den Tag pushen.
- Erste Version mit herunterladbarer Wear-OS-App und Auto-Update in beiden Apps. Die Releases 1.9.0 und 1.10.0 enthalten keine App-Dateien (dort ist nur das Docker-Image vollständig).

## [1.9.0] – 2026-12-11

### Neu
- **Wear-OS-App** (`LinkDashWear-….apk` im Release): Seiten und Unterseiten als Menü mit Icons, Links nach Gruppen, ein Tipp öffnet den Link im Standardbrowser der Uhr. Kopplung mit Server-Adresse und 6-stelligem Code, Offline-Zwischenspeicher, optional „App nach Öffnen schließen“.
- **Auto-Update für beide Apps:** Windows-Begleit-App und Wear-OS-App prüfen das neueste GitHub-Release, laden die neue Version, prüfen Größe und SHA-256 und installieren sie (Windows: Datei tauschen und neu starten; Uhr: Android-Installer mit Bestätigung). Abschaltbar, manuelle Suche im Menü bzw. in den Einstellungen.
- **Lese-Zugänge:** Die Uhr erhält beim Koppeln einen Zugang, der nur lesen darf; er ist in der Geräteliste als „nur lesen“ markiert. Neuer Endpunkt `GET /api/watch`.

### Geändert
- Einstellungs-Tab „Browser-Erweiterung“ heißt jetzt „Erweiterung & Apps“ und beschreibt auch die Wear-OS-App.

## [1.8.0] – 2026-12-08

### Neu
- **OAuth-Anbieter in der Verwaltung einrichten** (*Einstellungen → Verwaltung*): Google, Microsoft und Authelia/OIDC mit Client-ID, Client-Secret (verschlüsselt gespeichert), Mandant bzw. Adresse, Anzeige der Redirect URI zum Kopieren und „Verbindung testen“. Werte aus der `.env` haben weiterhin Vorrang.
- **Windows-Begleit-App** (`LinkDashCompanion-…-win-x64.exe` im Release): Symbol im Infobereich, Popout mit LinkDash unten rechts oder mittig, globales Tastenkürzel (Standard Strg+Alt+L), Links öffnen im Standardbrowser oder in Firefox, Popout danach schließen oder offen lassen, Größe am Rand mit der Maus ziehen (wird gemerkt), Start mit Windows.
- **Gruppen zwischen Seiten verschieben**: Im Bearbeiten-Modus eine Gruppe am Titel auf eine Seite oder Unterseite in der Leiste ziehen (kurz halten öffnet die Seite, dann an die gewünschte Stelle ablegen; Leiste oben: Halten öffnet das Unterseiten-Menü). Alternativ *Gruppe bearbeiten → Verschieben …* (z. B. am Handy).
- **Eigene Icons**: Bilder aus Datei, Bild-URL oder Strg+V werden unter „Eigene“ gesammelt und lassen sich für Seiten, Gruppen und Links wiederverwenden (abschaltbar unter *Darstellung*).

### Geändert
- Automatische Gruppenbreite exakt nach Inhalt statt auf ganze Rasterspalten aufgerundet – Gruppen liegen dichter nebeneinander, weniger leerer Platz.
- Der Farbpunkt vor dem Gruppentitel erscheint nur noch, wenn eine Farbe gewählt ist (kein grauer Punkt mehr).

## [1.7.0] – 2026-12-08

### Neu
- Aussehen der Gruppen (*Einstellungen → Darstellung → Gruppen*): Hintergrund **Standard, Gefüllt, Gruppenfarbe, eigene Farbe oder ohne**; Gruppentitel **mittig**; **Trennlinie** zwischen Titel und Links; Hervorhebung beim Überfahren abschaltbar.
- **Minimal-Ansicht**: blendet Bearbeiten-Knöpfe, Einklapp-Pfeile, Anzahl und Sortierhinweis aus (eingeklappte Gruppen werden dann aufgeklappt gezeigt). Taste E oder Rechtsklick → Bearbeiten zeigt alles wieder.
- Option, Links außerhalb des Bearbeiten-Modus **nicht ziehen** zu können (*Einstellungen → Verhalten*).
- Auswahlmenü für Unterseiten (*Einstellungen → Darstellung*): wählbar, ob ein Klick auf eine Seite mit Unterseiten **nur das Menü öffnet** (aktuelle Seite bleibt offen) oder zuerst die Hauptseite; Symbole der Unterseiten im Menü ein-/ausblendbar; Unterseiten eingerückt oder linksbündig.
- **Beschreibung für Gruppen**: optionaler Text unter dem Gruppentitel (im Gruppen-Dialog), global ein-/ausblendbar.
- **Anmeldung über OAuth / OpenID Connect** mit **Google**, **Microsoft** und **Authelia** (oder jedem anderen OIDC-Anbieter): Konfiguration über `OIDC_…`-Variablen, Verknüpfen unter *Einstellungen → Sicherheit*, Knöpfe auf der Anmeldeseite. PKCE, state, nonce, Signaturprüfung des ID-Tokens; Zuordnung nur über die Kennung des Anbieters; 2FA wird weiterhin abgefragt; automatisches Anlegen von Konten optional.

### Geändert
- Automatische Gruppenbreite bei Listen: ab 10 Links zwei Spalten; die Breite richtet sich nach den meisten Titeln statt nach dem längsten (sehr lange Titel werden gekürzt, voller Titel im Tooltip). Im Bearbeiten-Modus bleibt die Breite wie in der Ansicht.

## [1.6.0] – 2026-12-08

### Neu
- Unterseiten in der oberen Leiste und am Handy wahlweise als **Auswahlmenü**: Pfeil an der Hauptseite (oder erneutes Tippen auf die offene Hauptseite) zeigt Hauptseite und Unterseiten darunter; die gerade offene Unterseite steht klein unter dem Namen der Hauptseite. „Neben der Hauptseite“ bleibt wählbar (*Einstellungen → Darstellung*).
- Wischen: Option „Unterseiten überspringen“ – dann wechselt das Wischen nur zwischen Hauptseiten (*Einstellungen → Verhalten*).

### Behoben
- „Installieren als: Verknüpfung“ wurde von Firefox ignoriert, weil Firefox das App-Manifest nur beim Laden der Seite liest. Die gewählte Variante wird jetzt schon beim Seitenaufbau gesetzt.

## [1.5.0] – 2026-12-08

### Neu
- Handy/Tablet: **Wischen nach links/rechts** wechselt zur nächsten/vorigen Seite (Reihenfolge wie in der Leiste, inkl. Unterseiten); abschaltbar unter *Einstellungen → Verhalten*.
- **Installieren als**: eigenes App-Fenster oder Verknüpfung, die LinkDash als normalen Browser-Tab öffnet – dann öffnen Links als echte neue Tabs (*Einstellungen → Verhalten*).

### Entfernt
- Die Übergabe von Links aus der installierten App an den Browser per Android-Intent: Firefox leitet solche Links an sich selbst zurück ins eingebettete Fenster. Ersatz ist die Installation als Verknüpfung (siehe oben).

## [1.4.0] – 2026-12-08

### Neu
- Farbschema **AMOLED** (echtes Schwarz). Bei „System“ wählbar, ob im Dunkelmodus „Dunkel“ oder „AMOLED“ verwendet wird.
- Optional die **eigene IP-Adresse** neben Uhrzeit und Datum: öffentliche IPv4 (über ipify.org, direkt vom Browser abgefragt) oder so, wie der Server den Browser sieht (*Einstellungen → Darstellung*). Klick kopiert die Adresse.
- **Suchfeld frei positionierbar** (links, Mitte, rechts oder per Schieberegler); auf dem Handy steht es in einer Zeile mit den Symbolen.
- **Unterseiten**: Seiten lassen sich einer Hauptseite unterordnen (z. B. Gaming › Diablo 4). Links eingerückt und einklappbar, in der oberen Leiste und auf dem Handy erscheinen sie neben der geöffneten Hauptseite. Anlegen über „Unterseite“ im Bearbeiten-Modus oder „Unterseite von“ in den Seiten-Einstellungen.
- **Als App installierbar** (PWA) mit eigenem Symbol für Startbildschirm und Taskleiste; Hinweis bzw. Button unter *Einstellungen → Verhalten*.
- Android: In der installierten App öffnen Links im Browser (Firefox: als neuer Tab) statt im App-Fenster – abschaltbar.
- Browser-Erweiterung: **Standard-Ziel** für neue Links („Als Standard-Ziel merken“ im Popup oder in den Erweiterungs-Einstellungen); gilt auch für das Rechtsklick-Menü. Unterseiten erscheinen als „Hauptseite › Unterseite“.

### Behoben
- Mehrere schnell nacheinander geänderte Einstellungen wurden nicht alle gespeichert.
- Handy: Listen mit mehreren Links pro Zeile werden auf schmalen Bildschirmen automatisch einspaltig, damit die Namen lesbar bleiben.
- Release-Workflow bricht nicht mehr ab, wenn das GitHub-Release schon von Hand angelegt wurde.

## [1.3.0] – 2026-12-08

### Neu
- Seitenleiste wahlweise oben wie eine Taskleiste – mit Seitennamen oder nur mit Icons (*Einstellungen → Darstellung*).
- Zahlen in der Leiste (Tastenkürzel 1–9, Anzahl im Eingang) lassen sich ausblenden.
- Feste Startseite: Beim Öffnen erscheint die gewählte Seite statt der zuletzt geöffneten (*Einstellungen → Verhalten*). „Zuletzt geöffnete Seite“ bleibt als Option.
- Seiten-Symbole für die Leiste: große Emoji-Auswahl, Icons aus den Bibliotheken, eigene Datei, Bild-URL oder ein kopiertes Bild per Strg+V.
- Gruppen können neben der Farbe ein **Icon** bekommen: Emoji, aus den Icon-Bibliotheken (Dashboard Icons, selfh.st, Simple Icons), eigene Datei oder Bild-URL. Wird beim Export/Import mitgenommen.
- Rechtsklickmenü eines Links: **Umbenennen** und **Verschieben …** (Zielseite und -gruppe wählen; auf leeren Seiten wird die Gruppe „Links“ angelegt).

### Geändert
- Die Firefox-Erweiterung trägt beim Signieren genau die Versionsnummer von LinkDash (z. B. 1.3.0) statt einer angehängten Build-Nummer. Ist eine Version schon signiert, macht `tools/sign-firefox.js` nichts; kennt Mozilla die Version bereits, erklärt das Skript, wo die signierte Datei zu holen ist.

### Behoben
- Browser-Erweiterung: Seiten ohne Gruppe (z. B. frisch angelegte) fehlten in der Zielauswahl. Sie werden jetzt angeboten; beim Speichern legt LinkDash dort die Gruppe „Links“ an. Für Firefox neu signieren.

## [1.2.0] – 2026-12-07

### Geändert
- Die Browser-Erweiterung trägt jetzt dieselbe Versionsnummer wie LinkDash (1.2.0). Für Firefox einmal neu signieren und über *Einstellungen → Browser-Erweiterung* installieren; Kopplung und Einstellungen bleiben erhalten.

### Behoben
- Firefox-Signieren: Schlug ein Versuch nach dem Hochladen fehl, wurde beim nächsten Mal dieselbe Versionsnummer erneut verwendet („Version … already exists“). Die Nummer wird jetzt vor dem Hochladen gespeichert.
- Release-Workflow: Ein bereits von Hand auf GitHub angelegtes Release führt nicht mehr zu einem Fehler und bleibt unverändert.

## [1.1.0] – 2026-12-07

### Behoben
- Firefox-Signieren im Container schlug mit „web-ext: Permission denied“ fehl, weil `/tmp` als tmpfs ohne Ausführungsrecht eingehängt ist. `tools/sign-firefox.js` startet web-ext jetzt direkt mit Node.

## [1.0.0] – 2026-12-06

Erste veröffentlichte Version.

### Funktionen
- Dashboard mit Seiten (Rubriken), Gruppen und Links; Darstellungen Kacheln, kompakte Liste, Liste mit Beschreibung, nur Icons.
- Automatische oder gezogene Gruppenbreite, Sortierung (manuell, A–Z, Z–A, neueste zuerst), Drag & Drop zwischen Gruppen und Seiten, Löschen mit „Rückgängig“.
- Öffnen im neuen Tab, gleichen Tab, als Popup oder Overlay – mit automatischer Erkennung von Seiten, die keine Einbettung erlauben.
- Icons aus Dashboard Icons, selfh.st und Simple Icons, Website-Icons, Datei, URL, Buchstabe oder Emoji.
- Erreichbarkeitsanzeige je Link.
- Lesezeichen-Eingang „Unsortiert“, Schlagwörter, Suche.
- Archivkopien von Webseiten (Server oder Browser-Erweiterung), optional mit Screenshot.
- Import aus Browser-Lesezeichen (HTML), Linkwarden (JSON) und LinkDash-Export; Export als JSON.
- Browser-Erweiterung für Firefox (Desktop + Android), Chrome und Edge mit Kopplung per Code; Signieren für Firefox im Container.
- Mehrbenutzerbetrieb mit privaten und geteilten Seiten, Verwaltung für Administratoren.
- TOTP-Zwei-Faktor-Anmeldung mit Wiederherstellungscodes, optional verpflichtend.

### Sicherheit
- scrypt-Passwort-Hashing, verschlüsselte 2FA-Geheimnisse, gestaffelte 2FA-Sperre, Einrichtungscode für die Erstinstallation.
- CSRF-Schutz (Header, Origin, Fetch-Metadata), strenge CSP, HSTS hinter HTTPS, `__Host-`-Cookies.
- SSRF-Schutz für alle Server-Abrufe, Sandbox für Archivkopien.
- Gehärteter Container (ohne Root, schreibgeschützt, ohne Zusatzrechte).

[1.8.0]: https://github.com/hyper22022/linkdash/releases/tag/v1.8.0
[1.7.0]: https://github.com/hyper22022/linkdash/releases/tag/v1.7.0
[1.6.0]: https://github.com/hyper22022/linkdash/releases/tag/v1.6.0
[1.5.0]: https://github.com/hyper22022/linkdash/releases/tag/v1.5.0
[1.4.0]: https://github.com/hyper22022/linkdash/releases/tag/v1.4.0
[1.3.0]: https://github.com/hyper22022/linkdash/releases/tag/v1.3.0
[1.2.0]: https://github.com/hyper22022/linkdash/releases/tag/v1.2.0
[1.1.0]: https://github.com/hyper22022/linkdash/releases/tag/v1.1.0
[1.0.0]: https://github.com/hyper22022/linkdash/releases/tag/v1.0.0
