# Kick Arena öffentlich betreiben

Stand: 26.12.2026. Preise und Limits aus der offiziellen Dokumentation der Anbieter, sie können sich ändern.

## Öffentliche Adresse
https://kick-arena-production-98c8f890.up.railway.app (seit 26.12.2026)

## Anbieter: Railway
| | Railway | Render | Fly.io |
| --- | --- | --- | --- |
| Kostenlos | 30 Tage Probe mit 5 $ Guthaben, danach 5 $ Nutzung pro Monat | ja, 0,1 CPU, 5 GB Datenverkehr | 5 $ Nutzung pro Monat |
| Kreditkarte nötig | nein | nein | ja |
| Region in Europa | Probe und Hobby: Amsterdam wählbar. Kostenloser Tarif: **Railway bestimmt die Region** | wählbar | Frankfurt |
| Schlaf bei Leerlauf | Probe nein, kostenlos nach 5 bis 10 min, Hobby nein | nach 15 min, Start etwa 1 min | einstellbar |
| Dauerbetrieb | 5 $ pro Monat (Hobby) | 7 $ pro Monat | ab etwa 2,50 $ pro Monat |

Gewählt wurde Railway: ohne Karte, WebSockets ohne Zeitlimit, bis 1 vCPU im kostenlosen Tarif, einfache Bedienung. Render hat kostenlos nur 0,1 CPU, das ist knapp für 60 Rechenschritte pro Sekunde. Fly.io ist günstig, verlangt aber eine Karte und eine Kommandozeile.

Nach der Probezeit bitte den Ping prüfen. Ist er im kostenlosen Tarif schlecht (Server womöglich in den USA), hilft der Hobby-Tarif für 5 $ pro Monat. Ist das Guthaben aufgebraucht, stoppt der Dienst bis zum nächsten Monat.

## Aufbau
Ein einziger Node-Prozess liefert die Spieldateien, hält die WebSocket-Verbindungen und berechnet alle Matches. Railway davor übernimmt HTTPS. Der Browser leitet die Adresse (`wss://`) aus der aufgerufenen Seite ab, es ist nirgends eine Adresse eingetragen.

- Nur **eine** Instanz betreiben: Lobbys liegen im Arbeitsspeicher. Ein Neustart beendet laufende Matches, die Browser verbinden sich danach von selbst neu. Turniere überstehen ihn: Der Baum liegt auf dem Volume, unterbrochene Turniermatches werden mit fünf Minuten Frist neu aufgerufen und von vorn gespielt.
- Keine Datenbank, keine Zugangsdaten. Spielerprofile sind kleine Dateien (siehe „Profile dauerhaft speichern“).
- `railway.json` enthält Startbefehl, Zustandsprüfung (`/health`) und Neustart nach Absturz.

## Einmalig einrichten
1. Auf https://railway.com mit GitHub anmelden.
2. „New Project“, „Deploy from GitHub repo“, `RicpWithBigD/kick-arena` freigeben und auswählen.
3. Im Dienst unter „Settings“: Branch **`develop`** einstellen, Region **EU West (Amsterdam)**, Replicas 1.
4. Unter „Settings“, „Networking“: „Generate Domain“. Das ist die öffentliche Adresse.

## Aktualisieren und neu starten
- **Aktualisieren:** Neues auf einem eigenen Branch entwickeln, nach Zustimmung in `develop` übernehmen und `develop` hochladen. Railway baut und startet ihn selbst, die Adresse bleibt gleich. Am besten, wenn niemand spielt.
- **Neu starten:** im Dienst unter „Deployments“ beim aktiven Eintrag im Menü „Restart“.
- **Zurück zur alten Fassung:** unter „Deployments“ beim älteren Eintrag „Rollback“ bzw. „Redeploy“.
- **Fehlersuche:** „Deployments“, „View logs“. Dort stehen Start, Matches und Fehler. `https://ADRESSE/health` muss `ok` zeigen, `/health?json` zeigt die Auslastung ohne persönliche Daten. `suche` nennt dort Suchende je Modus (1 gegen 1, 2 gegen 2), gebildete Matches seit dem Start und die mittlere Wartezeit und den mittleren Punkteabstand der letzten 200. `turniere` nennt offene Anmeldungen und laufende Turniere; vor einer Veröffentlichung sollte `laufend` 0 sein. `freunde` nennt Freundschaften, Gruppen und offene Einladungen; steht dort `stoerung`, konnten die Freundesdaten nicht geladen werden (dann ist nur dieser Teil abgeschaltet, die Datei wird nicht überschrieben).

## Einstellungen (alle freiwillig, unter „Variables“)
| Name | Bedeutung | Standard |
| --- | --- | --- |
| `PORT` | setzt der Anbieter selbst | 8080 |
| `HOST` | Netzwerkadresse | alle |
| `MAX_PER_IP` | Verbindungen je Internetanschluss | 24 |
| `TRUST_PROXY` | `1`/`0`: Spieleradresse aus den Kopfzeilen des Anbieters lesen | bei Railway, Render, Fly automatisch an |
| `ALLOWED_ORIGINS` | weitere erlaubte Webseiten, mit Komma getrennt | nur die eigene |
| `DATA_DIR` | Ordner für Spielerprofile, Turniere (`.turniere/`), Freunde (`.freunde/`), Nachrichten (`.chat/`), Fair Play (`.schutz/`) und Saisonarchiv (`.saison/`) | Volume des Anbieters, sonst `data/` |
| `MODERATORS` | Spieler-IDs mit Zugang zur Moderation, mit Komma getrennt | leer, Moderation aus |
| `MODERATOR_CODE` | Zugangscode der Moderation, mindestens 12 Zeichen | leer, Moderation aus |
| `DRAIN_SECONDS` | Wartezeit für laufende Matches beim Beenden. Unter `drainingSeconds` in `railway.json` (10) bleiben | 0 |

## Profile dauerhaft speichern
Auf Railway ist ein Volume eingerichtet und aktiv (der Server meldet dem Browser `keep: 1`, dann fehlt der Hinweis im Profil). Ohne Volume lägen die Profile im Container und wären nach jedem Update weg; das Spiel sagt das im Profil. So wurde es eingerichtet, das kann nur der Besitzer im Railway-Konto:
1. Im Projekt Rechtsklick auf die freie Fläche (oder Strg+K), „Volume“, dem Dienst zuordnen, Mount Path `/data`.
2. „Deploy“ bestätigen. Mehr ist nicht nötig: Railway setzt `RAILWAY_VOLUME_MOUNT_PATH`, der Server liest es selbst.

Kosten laut Railway (Stand 27.12.2026): 0,15 $ je GB und Monat für belegten Platz, verrechnet mit dem Guthaben. Probe und kostenloser Tarif erlauben 0,5 GB; ein Profil belegt wenige KB. Quellen: https://docs.railway.com/volumes und https://docs.railway.com/pricing/plans

### Was im Datenordner liegt
- `ab/<Kennung>.json`: ein Profil je Datei. Es entsteht, sobald ein Spieler einen Namen hat, auch ohne Match. Darin steht auch seine Spieler-ID; aus diesen Dateien baut der Server beim Start das Verzeichnis für die Freundessuche auf. Neue Profile sind begrenzt (240 je Anschluss und 600 insgesamt pro Stunde), damit niemand den Speicher füllt
- `.journal/`: Matches, die gerade gebucht werden. Nach einem Absturz holt der Server sie beim Start nach. Normalerweise leer
- `.sicherung/JJJJ-MM-TT.json.gz`: tägliche Sicherung aller Profile, 14 Tage. Sie liegt auf demselben Volume, schützt also nicht vor dessen Verlust
- `.freunde/`: Freundschaften, Anfragen und Blockierungen. `stand.json` ist der Gesamtstand, `log.jsonl` jede Änderung seitdem, `sicherung/` je Tag eine Kopie (14 Tage). Einen beschädigten Stand ersetzt der Server selbst aus der letzten Sicherung
- Münzen, gekaufte Gegenstände und die angelegte Ausrüstung stehen ebenfalls im Profil (`ab/`, Felder `coins`, `own`, `look`, `kit`, `nr`, `eq`), ohne eigene Datei. Profile von vor dem Shop bekommen beim ersten Lesen 150 Münzen Startguthaben
- Training: Bestwerte, Medaillen und Durchläufe stehen im Profil (`ab/`, Feld `tr`), ohne eigene Datei. Startnummern laufender Übungen liegen nur im Speicher: Nach einem Neustart zählt ein gerade gespielter Durchlauf nur auf dem Gerät.
- Spielberichte: die letzten 20 je Spieler im Profil (Feld `reps`, nur gezählte Werte, Namen und Aussehen der Beteiligten), ohne eigene Datei. Ältere fallen weg. Torszenen liegen nur im Arbeitsspeicher, solange der Raum besteht, und werden nie gespeichert.
- Karriere: Liga, Spielplan, Ergebnisse und frühere Saisons (höchstens 40 je Modus) stehen im Profil (Feld `car`), ohne eigene Datei. Läuft beim Neustart gerade ein Ligaspiel, zählt es nicht und wird neu angepfiffen.
- `.saison/<Nummer>.json`: Bestenliste je beendeter Saison, eine kleine Datei. Der eigene Fortschritt, abgeholte Belohnungen und die Sammlung stehen im Profil (`ab/`). War der Server beim Wechsel aus, holt er ihn beim Start nach; die Plätze der Rangliste fehlen nur, wenn er eine ganze Saison lang aus war

`/health?json` nennt unter `saison` die laufende Nummer (`nr`), die restlichen Tage (`rest`) und die Zahl der Archive (`archiv`). Der Saisonwechsel richtet sich allein nach der Uhr des Servers und braucht keine Veröffentlichung.

### Nachrichten (`.chat/`)
Aufbau wie `.freunde/`, Sicherungen 3 Tage. Damit der Speicher nicht voll läuft, räumt der Server beim Start und alle sechs Stunden auf:

| Was | Bleibt |
| --- | --- |
| Direktnachrichten | die neuesten 200 je Gespräch, höchstens 180 Tage |
| Gruppen- und Lobby-Chat | die neuesten 200, nach dem Ende noch 7 Tage lesbar |
| alles zusammen | höchstens 40.000 Nachrichten, die ältesten fallen zuerst weg |

Ganz voll gemessen: 6 MB auf der Platte, dazu die Sicherungen, und 31 ms Pause beim Aufräumen (Entwicklungs-PC). Die Grenzen stehen als `KEEP` in `server/messages.js`. `/health?json` nennt unter `chat` die Zahl der Verläufe, Nachrichten und Meldungen, ohne Inhalte. Steht dort `stoerung`, konnten die Daten nicht gelesen werden; der Chat ist dann aus, das Spiel läuft weiter.

### Fair Play (`.schutz/`)
Aufbau wie `.freunde/`, Sicherungen 14 Tage. Meldungen aus dem früheren Chat ziehen beim ersten Start von selbst hierher um.

| Was | Bleibt |
| --- | --- |
| Offene Meldungen | 180 Tage |
| Erledigte Meldungen | 90 Tage, zusammen höchstens 2.000 |
| Auffälligkeiten | 30 Tage, höchstens 2.000 |
| Maßnahmen | 1 Jahr nach ihrem Ende, laufende Sperren solange sie gelten |
| Protokoll der Moderation | 1 Jahr, höchstens 5.000 Einträge |

Die Grenzen stehen als `KEEP` in `server/cases.js`. Löscht jemand sein Profil, verschwindet sein Name aus eigenen Meldungen; Maßnahmen gegen ihn bleiben, sonst wäre Löschen ein Ausweg aus jeder Sperre.

**Meldungen ohne Moderationsseite lesen:** `node tools/meldungen.js <Datenordner>` zeigt Grund, Spieler-IDs und die letzten Nachrichten, ohne etwas zu ändern. Auf Railway müsste der Befehl auf dem Server selbst laufen (`railway ssh`, dann `node tools/meldungen.js /data`); das ist noch nicht ausprobiert.

### Sicherung zurückholen
Beschädigte Profile ersetzt der Server selbst aus der letzten Sicherung. Von Hand, bei ausgeschaltetem Server:
- `node tools/restore.js data` zeigt die Sicherungen
- `node tools/restore.js data 2026-12-27` holt fehlende Profile zurück
- mit `--alle` am Ende werden alle Profile auf diesen Stand gesetzt, neuere Matches gehen dabei verloren

## Moderation einschalten
Ohne diese Schritte ist die Moderation ganz abgeschaltet, Meldungen werden trotzdem gespeichert. Das kann nur der Besitzer im Railway-Konto:
1. Im Spiel unter „Freunde“ die eigene Spieler-ID ablesen (Muster `ABC-DEF-GHJ`).
2. In Railway beim Dienst unter „Variables“ anlegen: `MODERATORS` mit dieser ID und `MODERATOR_CODE` mit einem selbst gewählten Code ab 12 Zeichen. Den Code nirgends sonst verwenden und nicht weitergeben.
3. „Deploy“ bestätigen. Laufende Matches enden dabei.
4. Im selben Browser wie das Spiel `https://ADRESSE/moderation` öffnen und mit dem Code anmelden.

Die Anmeldung endet nach 30 Minuten ohne Aktion, spätestens nach 8 Stunden, und nach fünf Fehlversuchen ist 15 Minuten Pause. Zugang entziehen: ID aus `MODERATORS` löschen. Jede Entscheidung braucht eine Begründung und steht unter „Protokoll“. Schutz und Restrisiken: `docs/SICHERHEIT.md`.

### Spielerdaten auf den eigenen PC sichern
Eigene Sicherungen des Volumes gibt es bei Railway nur im Pro-Tarif. Kostenlos geht es mit Railways Kommandozeile (`@railway/cli`): anmelden mit `railway login`, vorübergehend einen SSH-Schlüssel hinterlegen (`railway ssh keys add`), dann `railway volume files download / <Zielordner>` (Ziel außerhalb des Projekts, enthält private Nachrichten). Danach Schlüssel entfernen und `railway logout`. Die Befehle `upload`, `delete` und `rename` nie benutzen. Zuletzt am 29.12.2026 vor der Veröffentlichung von `e7bc1d1`.

### Wenn der Speicherplatz knapp wird
`/health?json` nennt den freien Platz als `platzMB` und die Auslastung durch Matches als `last` (0 bis 1). Unter 40 MB meldet das Protokoll „Speicher fast voll“, neue Spieler und neue Tagessicherungen warten dann, damit der Fortschritt der vorhandenen Spieler weiter gespeichert werden kann. Abhilfe: Volume vergrößern.

## Schutz
Der Server berechnet alles selbst und nimmt nur begrenzte Eingaben an. Fremde Webseiten, zu viele Verbindungen, Nachrichtenfluten, übergroße Nachrichten und stumme Verbindungen werden abgewiesen (`test/online.test.js`, `test/fair.test.js`). Downloads sind je Anschluss auf 600 MB in 10 Minuten und 5 GB am Tag begrenzt, laufende freie Matches auf 12 (`TRAFFIC` in `server/app.js`, `PER_NET` in `server/rooms.js`). Einzelheiten und verbleibende Risiken: `docs/SICHERHEIT.md`. `npm run angriff` greift einen eigenen, frisch gestarteten Server auf diesem Rechner an, nie den öffentlichen.

## Last messen
`node tools/loadtest.js 4 20` startet einen eigenen Server mit 4 Matches für 20 s. Mit einer Adresse als drittem Wert wird der öffentliche Server gemessen. Dort nur wenige Matches verwenden, denn das verbraucht Guthaben und stört Spieler.

Am Entwicklungs-PC (Ryzen 7 3800X, simulierte Spieler):

| Matches | Spieler | CPU eines Kerns | Speicher | Daten je Spieler |
| --- | --- | --- | --- | --- |
| 1 | 2 | 2,3 % | 48 MB | 12 KB/s |
| 6 | 18 | 8,5 % | 55 MB | 14 KB/s |
| 20 | 60 | 16,8 % | 64 MB | 14 KB/s |
| 40 | 120 | 26,4 % | 84 MB | 15 KB/s |

Öffentlicher Server (Railway, 26.12.2026): 4 Matches mit 12 simulierten Spielern brauchten 14,5 % eines Kerns und 91 MB, Ping 29 ms, keine Abbrüche. Ein vollständiges 1 gegen 1 und 2 gegen 2 mit simulierten Spielern liefen gleichzeitig bis zum Abpfiff, samt Abbruch, Rückkehr und Rematch. Im 2 gegen 2 gab es zwei Lücken über 250 ms, die längste 0,9 s, Ursache nicht geklärt.
