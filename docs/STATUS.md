# Projektstand (27.12.2026, Version 3.0.0)

Geschätzter Gesamtfortschritt zum hochwertigen Zielspiel: **ca. 96 %** (Schätzung, kein Messwert).

## Fertig und getestet
- Gemeinsame Spiellogik für Server und Browser, reproduzierbar über Startwert
- Öffentlich spielbar unter https://kick-arena-production-98c8f890.up.railway.app (`docs/DEPLOYMENT.md`): Schutz vor Missbrauch, sauberes Beenden, Zustandsprüfung, Einladungslink, private Lobby bleibt bei kurzer Abwesenheit 3 min erhalten
- Online: Gegnersuche für die Rangliste, Schnellsuche für das Freistoß-Duell, private Lobby, Bots als Auffüllung, Rematch, Wiedereinstieg innerhalb von 45 s
- Fehler in einem Raum beenden nur diesen Raum
- Eigene Figur reagiert sofort (Vorausberechnung), andere werden geglättet, die Verzögerung passt sich der Leitung an (75 bis 320 ms)
- Schlechte Leitung (`npm run netcheck`): verspätete Eingaben werden nachgerechnet, tote Verbindungen nach etwa 5 bis 7 s ersetzt, Torereignisse gehen bei verstopfter Leitung nicht verloren
- Zweikämpfe: Der Server prüft Grätschen an der Stelle, die der Spieler gesehen hat, höchstens 250 ms zurück
- Freistoß-Duell: je 5 Schüsse, Sudden Death, Mauer, Mensch oder Bot als Torwart
- Karten nach festen Punkten ohne Zufall (`judge()` in `shared/referee.js`): von hinten 2 (schräg 1), Ball beim Absprung über 5 m weg 2, Notbremse 2, Strafraum 1. Ab 4 direkt Rot; sonst zählen frühere Fouls mit (höchstens 2): ab 2 Gelb, bei 1 Verwarnung. Zweite Gelbe = Gelb-Rot. Sperre bis zum nächsten Tor, auch im 1 gegen 1; danach beginnt der Spieler ohne Vorbelastung
- Kartentafel mit Name und Grund, Ring um den Bestraften, Kamera bleibt bei Kartenszenen dort, Hinweis auf Sperre und Rückkehr (`test/cards.test.js`)
- Freies Zielen am Handy: Schuss halten und ziehen, Pfeil auf dem Rasen zeigt Richtung, Kraft und Streuung; Antippen zielt wie bisher über den Stick (`test/aim.test.js`)
- Ballphysik (`shared/ball.js`): Luftwiderstand ∝ v² mit Strömungsumschlag bei 13 m/s, Magnus-Kraft aus echtem 3D-Drall, Aufprall mit Reibung und Drallübertragung (Hohlkugel), Rutschen → Rollen, Rollwiderstand. Mittelpunktverfahren, 30 bis 240 Schritte/s ergeben dieselbe Bahn (unter 20 cm Abweichung). Schwerkraft 12 statt 17 m/s²
- Schüsse und Heber werden über die echte Flugbahn gelöst (`solveShot`, 10 cm genau), Pässe über Ankunftstempo (`solveRoll`). Drall folgt aus dem Treffpunkt (`strike` in `shared/kick.js`)
- Körper: Bälle prallen in Teilschritten an Spielern ab (auch an Gestürzten), Körperkontakt überträgt Schwung, Ball lässt sich abschirmen, harte Bälle springen beim ersten Kontakt weiter weg. Antritt bis Vollsprint 0,5 s
- Torwart: verkürzt den Winkel, Reflexparade im Stand, schwankende Reaktionszeit, unterschätzt Effet, fängt aus kurzer Distanz kaum noch sicher
- Bots: laufen zum echten Landepunkt, prüfen Pässe nach Zeitvorsprung, legen quer, suchen die Lücke neben dem Torwart. Gegen die alte Logik auf gleicher Physik 96:4 (1 gegen 1) und 94:6 (2 gegen 2) Siege. Verteidiger stellen sich mit Vorausschau zwischen Ball und Tor
- Gemessen (`npm run physics`, `npm run balance`): Torquote der Bots 36 bis 38 % (vorher 53 bis 60 %), Tore je Match 6,5 (1 gegen 1) und 8,1 (2 gegen 2)
- Farbvorteil im 2 gegen 2 behoben (Dribbelwahl hing von der Prüfreihenfolge ab, Effet roter Bots war nicht gespiegelt). Spiegelprobe in `test/physics.test.js` sichert das ab
- Freistoß, Elfmeter, Golden Goal, Ausdauer, drei Bot-Stufen
- Grafik 1.0: Stil „TV-Abendspiel“, halbrealistisch mit eigener Marke (Nachtblau, Weiß, Limette). Rasen aus gezeichneten Halmen mit Mähstreifen, Ball aus 12 Fünf- und 20 Sechsecken, Sechsecknetz, LED-Banden, geschlossenes Dach mit Fachwerk und Strahlern, Logen, Videowände (Logo, bei Toren „TOR!“), Eckfahnen
- Licht: Umgebungslicht wird je Stadion aus dem Stadion selbst aufgenommen (`reflect()`), eigene Farbkurve, bis zu vier Schatten je Spieler auf „Hoch“, Kontaktschatten unter Füßen und Ball auf allen Stufen, vorberechnete Körperschatten
- Leistung (RTX 2060, 1600×900, Hoch): 5 bis 7 statt 4,9 ms je Bild. Handy-Nachbildung: Flächenlast wie vorher. Zusätzliche Ladegröße knapp 1 MB
- Halbrealistische Grafik: Rasen, Stadion, Zuschauer, Flutlicht mit Doppelschatten, TV-Kamera, drei Qualitätsstufen
- Bei dauerhaft unter 42 Bildern/s sinkt die Auflösung schrittweise
- Freie Tastenbelegung für Tastatur, Maus und Controller (zwei Tasten je Aktion, Tausch bei Doppelbelegung). Strg ist gesperrt, weil Strg+W den Browser-Tab schließt
- Neun Trikots (neu: „Splitter“ mit eigenem Kristallmuster) mit Heim- und Auswärtsfassung, Rückennummer 1 bis 99, Vorschau in 3D. Ähnliche Teams weichen automatisch aus, Torwarte, Schiedsrichter und Fans passen sich an
- Klang: aufgenommenes Publikum mit Sprechchören und Klatschen, Trillerpfeife, Stadionhall, Richtung und Entfernung, getrennte Regler. Pegel gemessen, aber noch nicht von Menschen angehört
- Vier Stadien (Flutlicht-Arena, Abendrot, Stadtpark, Regennacht) mit eigenem Licht, Himmel und Klang; in der privaten Lobby wählt der Host, in der Schnellsuche der Zufall
- Touch-Steuerung: Stick links (weit ziehen = Sprint), Knöpfe rechts passend zum Modus, im Duell sichtbarer Zielpunkt; quer und hochkant
- Handy-Fassung (nach Test auf echtem Smartphone): Grafikstufe „Automatisch“ mit vier Stufen nach Bildrate, 0,65 statt 2,9 Mio. Dreiecke pro Bild, GPU-Zeit im Labor 1,55 statt 3,8 ms. Ausdauer im Ring unter der eigenen Figur, Anzeigen in zehn Bildschirmgrößen auf Überlagerung geprüft
- Ton auf dem Handy: Freigabe bei jeder Berührung, iPhone-Stummschalter berücksichtigt, lautere Mischung für kleine Lautsprecher, „Ton testen“ und „Messwerte anzeigen“ in den Einstellungen
- Bedienung am Handy weicht bei Tor, Foul, Abpfiff, eigenem Platzverweis und Duell-Ergebnis aus dem Bild (`staged()` in `client/touch.js`, nur nach Spielzustand, `test/stage.test.js`). Pause und Spielstand bleiben, kurzes Tippen überspringt die Wiederholung
- Umkleide am Handy mit eigener Anordnung: Figur füllt die freie Fläche, lässt sich mit dem Finger drehen und zeigt beim Ändern der Nummer den Rücken. Hauptmenü und Einstellungen am Handy verdichtet, Tastaturbelegung nur bei verbundenem Controller
- Alte Figuren werden erst nach dem Zeichnen der neuen freigegeben, das spart am PC etwa 20 ms je Menü- oder Matchwechsel. Achtung beim Messen: Bildlücken von genau 1000 ms im Testfenster sind Drosselung des Browsers, nicht das Spiel
- Publikum ist eine echte Stadionaufnahme (CC BY 4.0, `client/assets/crowd/LIZENZEN.md`), geschnitten mit `tools/build_crowd.py`: zwei Dauerschleifen (33 und 21 s) und acht Reaktionen, 1,6 MB. Das frühere berechnete Publikum war Ursache des Rauschens am Handy und ist entfernt
- Testansicht `/audiotest`: Publikum einzeln auf drei Wegen (A Datei direkt, B Browser-Audio, C Spielkette), D nachgespieltes Match ohne 3D-Grafik, Schleifenübergang, Reaktionen, technische Angaben. Erreichbar über die Einstellungen
- Handy ohne Live-Hall: Der Hall der Spielgeräusche wird beim Laden vorberechnet (`echo()`, 16 MB Speicher). Live kostete er rund neunmal so viel Rechenzeit wie das Publikum allein. Tonvorrat 40 ms, Lautstärkebefehle höchstens zweimal pro Sekunde. „Messwerte anzeigen“ nennt Aussetzer, Verzögerung und Zahl der Schleifen
- Visual Polish 1.1, Kamera (`client/camera.js`): Abstand wird gelöst statt fest eingestellt, mit eigenen Ausschnitten für PC, quer und hochkant. Rechnung über ein Raster des ganzen Platzes, Ball bis 15 m entfernt: eigene Figur immer im Bild (vorher hochkant 64 %), mittlere Höhe 19,6 % des Bildes am PC und 22,2 % quer (vorher 11,5 %), hochkant 10,4 % (vorher 11,5 %). Ball im Bild PC und quer 99 %, hochkant 72 % (vorher 53 %); sonst zeigt ein Pfeil am Rand zum Ball
- Visual Polish 1.1, Anzeigen: Spielstand nur noch einmal (nicht mehr auf der Videowand), Ausdauer als Ring unter der eigenen Figur, Schusskraft an der Figur, Namensschilder in fester Größe, Touch-Knöpfe kleiner mit Symbolen im Bogen um „Schuss“, Tastaturhinweise auf Touch-Geräten immer aus (`isPhone()`)
- Visual Polish 1.1, Figuren: Durchschwung und Ausklang bei Schuss und Pass, Ausholen beim Laden, tiefer Schwerpunkt beim Bremsen und Wenden, lockere Hände, Haare mit Strähnen, bessere Abhebung vom Rasen aus der Ferne. Schütze im Duell steht schräg neben dem Ball (nur Darstellung, `runUp()`)
- Leistung nach 1.1 unverändert: PC 1920×1080 „Hoch“ 5,6 ms (vorher 5,6), Handy-Nachbildung quer 2,8 (2,8), hochkant 2,8 ms (2,7). Keine neuen Modelldateien
- Character Development 1.0 (Zweig `feature/characters-1.0`): neue Spieler aus einer Blender-Pipeline (`art/README.md`, Blender 5.3.1 ohne Installation im System). Vier eigene Köpfe mit Haarkarten, Augen und Bartschatten auf gemeinsamem Körper und Skelett, Kleidung mit Faltenrelief, Rücken-, Brust- und Hosennummer. Drei Detailstufen: ca. 32.000, 10.700 und 4.000 Dreiecke je Spieler
- 42 Bewegungen (`client/moves.js`, `AnimationMixer`): Gangarten, Schuss und Stand aus Bewegungsaufnahmen, der Rest gestaltet. Standfuß rutscht je nach Tempo 0,2 bis 0,8 m/s, keine Sprünge zwischen Zuständen, Figur und Spielphysik auf den Zentimeter gleich (`test/graphics.test.js`)
- Leistung mit neuen Figuren: PC 1920×1080 „Hoch“ 5,2 bis 5,9 ms (vorher 5,6), Handy-Nachbildung quer 2,6 ms (vorher 2,8). Modelle, Bewegungen und Spielertexturen zusammen 3,2 MB statt 7,5 MB
- Stadium & Atmosphere 1.0 (Zweig `feature/stadium-1.0`): Stadion und Publikum aus Blender. Drei Bauformen (Arena mit zwei Rängen, Logen und Dach, 7280 Plätze; offenes Rund 4776; Stadtpark 1528), farbiger Umlauf, Pflaster, Trainerbänke mit Ersatzspielern, Spielertunnel, Fotografen, Ordner, TV-Kameras, Schwenkfahnen, Banner, Eckfahnen im Wind, neue Tore in den Maßen der Ballphysik
- Zuschauer (`client/crowd.js`): zwölf Personen in drei Detailstufen und zwölf Haltungen, bis zu rund 7000 gleichzeitig. Bewegung rechnet die Grafikkarte aus einer Datentextur, der Browser verteilt nur Nähe und Sichtbarkeit (unter 0,1 ms). Fans tragen Vereinsfarben, bei Toren jubelt die eigene Seite
- Leistung des neuen Stadions, abwechselnd gegen die Online-Version gemessen (RTX 2060, 1920×1080, „Hoch“): 6,1 statt 5,1 ms je Bild, Zeichenaufrufe 337 statt 331, Dreiecke 0,74 statt 1,72 Mio. Handy-Nachbildung quer 740×360 auf demselben PC: 3,9 statt 3,4 ms. Zusätzliche Ladegröße 0,7 MB
- Match Presentation 1.0 (Zweig `feature/presentation-1.0`): ereignisgesteuerte Regie (`client/director.js`) für Einlauf, Tor, Foul, Karte, Platzverweis, Duell-Ergebnis und Abpfiff, dazu eigene Kamera für Freistoß und Elfmeter. Reaktionen auf vergebene Chancen, Karten und Paraden laufen als Oberkörpergesten, ohne das Spiel anzuhalten
- Torjubel (`shared/party.js`): Schütze läuft zur Ecke, Knierutscher oder Jubel, Mitspieler umarmt ihn, Gegner und Torwart hadern und trotten zurück. Rechnet der Server in der Torpause; der Anstoß setzt alles zurück. Neun neue Bewegungen aus Blender, zusammen 51
- Wiederholung nur bei besonderen Toren (Golden Goal, Freistoß, Elfmeter, Kopfball, ab 16 m, sehr hart, Innenpfosten, letzte 30 s): Zeitlupe aus zwei Kameras, am langsamsten bei Schuss und Torlinie. Aufzeichnung statt zweiter Simulation, rund 1 MB. Überspringen verkürzt die Pause, wenn alle Menschen zustimmen
- Geprüft: `test/director.test.js` (10 Tests), zwei Browserfenster (PC und Handygröße) in echten Online-Matches über einen lokalen Server: 1439 und 671 verglichene Spielstände ohne Abweichung, Tor, Gelb, Rot, Abpfiff, Überspringen allein und gemeinsam
- Leistung (RTX 2060, 1920×1080, „Hoch“): Szenen 6,2 bis 6,4 ms, normales Spiel 6,5 ms je Bild. Handy-Nachbildung 740×360: 3,1 bis 3,6 gegen 3,8 ms. Fairness unverändert (2 gegen 2, 400 Spiele: 204 zu 196). Zusätzliche Ladegröße rund 0,1 MB
- Nach 1.0 behoben (Zweig `feature/presentation-1.0.1`): Im Solo-Spiel sprang die Anzeige nach dem Abpfiff zeitweise auf den vorletzten Spielstand zurück, dadurch startete die Siegerkamera immer wieder neu (`client/game.js`, Test in `test/director.test.js`). Anzeige „Endstand“ statt „Sudden Death“ nach dem Duell
- Player Roster & Customization 1.0 (Zweig `feature/roster-1.0`, online seit 27.12.2026 als `ec96226`; auf dem öffentlichen Server mit zwei Fenstern geprüft, 901 Spielstände gleich): zwölf Spieler mit eigenem Gesicht, eigener Frisur, Größe (1,74 bis 1,91 m), Körperbau, Schuhen, Zubehör und Nummer (`shared/roster.js`). Bausteine aus Blender: 12 Gesichter, 14 Frisuren (zwei davon nur gemalt), 3 Körperbauten, 3 Schuhmodelle in 8 Ausführungen, lange Ärmel, Stirnband, Handgelenkband. Alle teilen sich Skelett und die 51 Bewegungen. Erweitern: `art/README.md`, „Kader erweitern“
- Umkleide mit vier Bereichen (Spieler, Frisur, Ausrüstung, Trikot), Vorschaubilder entstehen im Spiel selbst. Wechsel ohne Neuladen: Aussehen unter 0,1 ms, Trikot mit Name und Nummer 0,1 bis 0,3 ms. Nach 504 Wechseln unverändert viele Netze und Texturen
- Bots, Torwarte, Schiedsrichter und Mauer werden aus dem Kader besetzt, kein Gesicht doppelt; Bots heißen wie ihr Spieler. Online legt der Server das Aussehen fest
- Geprüft: 140 Tests in 17 Dateien. Echtes Online-Match (2 gegen 2, zwei Browserfenster in PC- und Handygröße, lokaler Server): 3839 verglichene Spielstände und alle vier Figuren gleich, mit Tor, Gelb, Rot, Abpfiff; danach Frisur-, Spieler- und Teamwechsel in der Lobby und zweites Match
- Leistung abwechselnd gegen die Online-Version `64eff9a` (RTX 2060, „Hoch“, 1920×1080): 7,1 statt 6,9 ms je Bild, 355 statt 328 Zeichenaufrufe, Dreiecke gleich (0,7 Mio.). Handy-Nachbildung 740×360: 3,9 bis 4,0 statt 3,5 bis 3,8 ms. Ladegröße der Seite 7,8 statt 6,2 MB (übertragen); übrige Gesichter laden nach dem Start
- Character Polish 1.1 (Zweig `feature/character-polish-1.1`, online seit 27.12.2026 als `d1d7d75`; dort Umkleide und kurzes Match in privater Lobby mit zwei Fenstern geprüft):
  - Zittern im Stand: Blenders Export rundete Drehungen auf 8 Bit. Mit `bl.precise()` 0,06 statt 1,27 mm Ruck je Bild an der Hüfte; Test „atmet ruhig“, die Fassung `ec96226` fällt durch ihn durch. Neue ruhige Standbewegung mit Atmung. Die Schatten der Umkleide waren gemessen nicht beteiligt und sind unverändert
  - Schuhe (`boots.py`): Leisten aus dem gemessenen Fuß, Stutzen steckt im Kragen, eigene Sohle, Stollen und Schnürung, drei Detailstufen ohne nachträgliches Ausdünnen
  - Haare (`hair.py`): Strähnen folgen der Kämmrichtung ab dem Wirbel, feine Härchen am Ansatz, Flechtzöpfe und Dreadlocks als eigene Körper, Glanzband quer zum Haar. Strähnenbild 1024 Punkte
  - Geprüft: 141 Tests in 17 Dateien, `netcheck`, Umkleide am PC und in Handygröße (hoch und quer), kurzes Online-Match mit zwei Fenstern über den lokalen Server. Bildzeit gegen `ec96226`: PC 5,8 statt 5,7 ms, Handy-Nachbildung 4,0 bis 4,3 statt 4,3 bis 4,4 ms

- Main Menu & Complete Game Experience 1.1 (Zweig `feature/menu-1.1`, online seit 27.12.2026 als `2db54c5`; dort Startseite, private Lobby und Matchbeginn mit zwei Fenstern geprüft, Wertung, Wiederkehr und Löschen mit zwei Testprofilen): neue Startseite, Moduswahl, Freunde, Lobby, Profil und Ergebnisbildschirm, am Handy mit eigener Anordnung hoch und quer
  - Menüs zeigen das echte Stadion und die echten Figuren (`client/stage.js`), zwei neue Bewegungen (`carry`, `akimbo`), Bilder der Moduskarten aus dem Spiel fotografiert, Kapitänsbinde an den Ärmel jeder Statur angepasst (Nachtrag nach `2db54c5`), eigenes Logo, freie Schrift Barlow (OFL)
  - Lobby auf dem Server: Bots je Platz, Teamtausch bei vollen Teams, Bereitschaft, Revanche sobald alle wollen, Rückkehr in die Lobby, Code und Einladungslink
  - Vorlagen und Spielerwerte zählt die Spiellogik (`shared/stats.js`). Profile, Verlauf und Statistik je Modus speichert allein der Server (`server/profiles.js`), ohne Konto: geheimer Schlüssel im Browser, 8-stelliger Code für ein zweites Gerät, Löschen jederzeit
  - Solo-Spiele zählen getrennt nur auf dem Gerät und bringen keine Stufe, weil der Server sie nicht prüfen kann
  - Geprüft: 170 Tests, `netcheck`, `balance`, `loadtest`. Lokaler Server: zwei Browserfenster (PC- und Handygröße) von der Lobby über Match, Ergebnis, Revanche und Neuladen mitten im Match zurück zur Lobby; vier simulierte Spieler mit Tausch, Revanche, Weggang und Bot-Ersatz
  - Leistung (RTX 2060, „Hoch“, 1920×1080): Menü 6,0 ms, Match 7,2 ms je Bild, erstes Bild eines Matches einmalig 70 ms
- Progression & Competitive System 1.0 (Zweig `feature/progression-1.0`, online seit 27.12.2026 als `2dfd19d`; dort mit zwei Testprofilen geprüft: Profile aus der alten Version bleiben erhalten, privates Match einmal gebucht, keine Rangpunkte aus privater Lobby, Löschen. Gewertete Schnellsuche nur lokal geprüft): Stufen, Ränge, Rangliste, Erfolge, neues Profil
  - Rangpunkte (`shared/progress.js`): Elo mit Teamdurchschnitt, getrennt für 1 gegen 1 und 2 gegen 2, Start 1000, mindestens 500. Bewegung K 64 in den 3 Einstufungsspielen, 40 bis zum 30. Spiel, danach 30. Tordifferenz zählt nicht. Ränge: Bronze unter 900, Silber 900, Gold 1050, Platin 1200, Diamant 1350, Elite 1500, je drei Unterstufen außer Elite
  - Gewertet wird nur die Schnellsuche mit lauter verschiedenen Menschen an verschiedenen Internetanschlüssen. Private Lobbys, Bots und Freistoß-Duell bringen XP, aber keine Punkte. Gegen denselben Gegner zählen am Tag 3 Spiele voll, 2 halb, dann keines
  - XP sind davon getrennt: Match 50, Sieg 50, Tore, Vorlagen, Paraden (gedeckelt), zu null 15; mit Bots halb, bei Aufgabe 0
  - 26 Erfolge; Belohnungen sind nur Titel und sechs Schuhfarben, ohne Einfluss aufs Spiel
  - Verbuchung genau einmal: Matchkennung im Profil und Journal vor dem Schreiben. Harter Absturz mitten im Buchen (6 × 40 Matches) ergab keine doppelte und keine halbe Buchung. Verloren geht ein Match nur, wenn der Server abstürzt, bevor der Journaleintrag geschrieben ist (im Test etwa die ersten 15 ms nach Abpfiff), oder während es noch läuft
  - Tagessicherung und `tools/restore.js` (`docs/DEPLOYMENT.md`)
- Competitive Matchmaking 1.0 (Zweig `feature/matchmaking-1.0`, online seit 27.12.2026 als `21b58e6`; dort mit zwei eigenen Testprofilen geprüft: Suche, Abbruch, Annahme, automatischer Start, einmalige Buchung. Beide am selben Anschluss, deshalb ohne Rangpunkte; die Buchung von Rangpunkten ist nur lokal geprüft): automatische Gegnersuche für 1 gegen 1 und 2 gegen 2, allein oder als Duo
  - Aufbau: `server/matchmaker.js` rechnet, wer zu wem passt (ohne Uhr und Netz, deshalb simulierbar). `server/queue.js` verwaltet Aufträge, Annahme (12 s), Abbruch, Rückkehr (20 s) und Sperren. Gespielt und gewertet wird im vorhandenen Lobby- und Matchsystem, die Rangberechnung ist unverändert
  - Erlaubter Punkteabstand: ±70, ab 3 s Wartezeit 8 Punkte je Sekunde mehr, höchstens 300. Es zählt der engere Bereich der beiden. Zuschlag für unsichere Bewertungen (unter 3 Spielen 120, unter 10 60, unter 30 20), absolute Grenze 400. Teams dürfen sich nur um 60 % davon unterscheiden, Duos zählen 35 Punkte stärker
  - Gleicher Internetanschluss oder heute schon fünfmal gegeneinander: erst nach 20 s, nur als letzte Wahl, ohne Rangpunkte und mit Hinweis vor dem Anpfiff
  - Ablauf: Suche mit Leiste in allen Menüs, Üben gegen Bots während der Suche, „Match gefunden“ mit Annahme, Gegenüberstellung mit Rängen und den Punkten, um die es geht, Match, danach Revanche, neuer Gegner oder zurück ins Team. Bots kommen in Ranglistenspielen nie dazu
  - Nicht angenommen, im Countdown gegangen oder ein laufendes Ranglistenspiel verlassen: das erste Mal ohne Folgen für die Suche, danach 30 s, 2 min, 5 min Sperre (innerhalb von 30 min). Die anderen suchen mit ihrer Wartezeit weiter
  - Simuliert (`npm run matchsim`, erfundene Spieler, 2 Stunden): 1 gegen 1 mit 30 Spielern 8 s Wartezeit und 68 Punkte Abstand (Mitte), mit 12 Spielern 14 s und 88. 2 gegen 2 mit 40 Spielern 18 s und 32 Punkte zwischen den Teams, mit 8 Spielern 41 s, dort geben 11 % nach vier Minuten auf. Ohne Grenzen läge der Abstand bei 91 bis 178 Punkten
  - Echte Verbindungen, lokaler Server: 120 Clients mit 28 Ablehnungen und 19 Verbindungsabbrüchen, 272 Starts und 272 Buchungen, Punktesumme 0, kein Auftrag doppelt oder verwaist, höchstens 2 ms Rechenzeit. Browser: 1 gegen 1, 2 gegen 2 und Duo in PC- und Handygröße, zwei Browserfenster (PC gegen Handy) gegeneinander
  - Geprüft: 215 Tests, `netcheck`, `balance`, `loadtest`, Absturztest
- Tournament System 1.0 (Zweig `feature/tournament-1.0`, online seit 27.12.2026 als `25f8dcc`; dort ein privates Turnier mit drei eigenen Testprofilen am selben Anschluss bis zum Sieger geprüft, Matches durch Aufgabe verkürzt, mit Verbindungsabbruch und Rückkehr ins Match): eigene K.-o.-Turniere mit 4, 8 oder 16 Spielern oder Zweierteams, öffentlich oder nur mit Code
  - Aufbau: `shared/cup.js` rechnet den Baum (Setzliste, faire Auslosung, Freilose, Weiterkommen), `server/cups.js` führt Anmeldung, Aufruf, Ergebnis und Speicherung. Gespielt wird im vorhandenen Lobby- und Matchsystem, Identität, XP und Erfolge sind die bisherigen
  - Ablauf: anmelden, volles Turnier startet nach 30 s oder vorher durch den Gastgeber (ab 3 Teilnehmern, Rest Freilose), Baum, Aufruf mit 3 min Frist, Gegenüberstellung, Match, Sieger rückt vor, Siegerehrung. Nicht erschienen: kampflos. Golden Goal bei Gleichstand
  - 2 gegen 2: Partner per Team-Code oder zugelost. Teams stehen ab der Auslosung fest; fehlt der Partner, spielt ein Bot unter seinem Namen, nie ein anderer Mensch
  - Manipulation: Ergebnisse entstehen nur aus Serverräumen, jedes Match wird genau einmal entschieden, ein Profil steckt in höchstens einem Turnier und einem Raum. Der Browser kennt keine Kennungen anderer
  - Belohnung einmalig am Ende: Teilnahme 30, je Runde 20, Finale 40, Sieg 100 XP, fünf Erfolge und zwei Titel, höchstens drei Turniere am Tag und nur mit mindestens drei verschiedenen Internetanschlüssen. Nie Rangpunkte. Die Matches bringen dazu die üblichen Match-XP
  - Speicherung: eine Datei je Turnier unter `DATA_DIR/.turniere/`, 30 Tage. Nach einem Neustart werden unterbrochene Matches mit 5 min Frist neu aufgerufen, beendete zählen weiter
  - Oberfläche: Übersicht, Erstellen, Teilnehmer, zweiseitiger Baum mit Pokal am Bildschirm, eine Runde je Seite am Handy, Spieleliste, Match-Detail, Leiste zum eigenen Match in allen Menüs, Siegerehrung mit den Figuren der Sieger und einem eigenen Pokal
  - Simuliert (`npm run cupsim`): über 800 Turniere mit Ausfällen, Aufgaben und rund einem Serverneustart je Turnier ohne Regelverstoß; übliche Dauer 20 bis 25 min
  - Echte Verbindungen, lokaler Server: alle Größen in beiden Modi mit verkürzten Matches (`test/cups.test.js`); dazu ein 1 gegen 1 mit 4 Spielern und ein 2 gegen 2 mit 4 Teams in voller Matchlänge auf dem unveränderten Server (13 min), mit einem Verbindungsabbruch im Halbfinale und einem hart beendeten Server nach den Halbfinals: richtige Sieger, Teams unverändert, jede Belohnung einmal, nach erneutem Neustart alles gleich
  - Browser: 8 Spieler im 1 gegen 1, 16 Teams im 2 gegen 2 und ein privates Turnier mit einem PC- und einem Handyfenster als Team, bis zur Siegerehrung, mit verkürzten Matches und simulierten Gegnern
  - Geprüft: 251 Tests, `netcheck`, `balance`, `matchsim`, `cupsim`, `loadtest`

## Nicht am echten Gerät bzw. im echten Einsatz geprüft
- Controller, Klang, Spielgefühl durch Menschen, Partien zwischen echten Menschen über das Internet (nur mit simulierten Spielern geprüft), schwächere PCs

## Bekannte Lücken
- Tagessicherungen liegen auf demselben Volume wie die Profile: Sie helfen bei beschädigten oder gelöschten Dateien, nicht beim Verlust des ganzen Volumes. Gelöschte Profile bleiben bis zu 14 Tage in den Sicherungen
- Zwei Gegner am selben Internetanschluss (etwa PC und Handy im selben WLAN) bekommen XP, aber keine Rangpunkte. Das verhindert Punkteschieberei, trifft aber auch ehrliche Mitbewohner
- Gegnersuche noch nicht mit echten Menschen über das Internet geprüft. Bei wenigen Spielern kommt ein gewertetes 2 gegen 2 selten zustande, weil es vier Menschen braucht; „Match gefunden“ meldet sich nur, solange die Seite offen ist. Aufträge und Sperren liegen im Speicher und enden mit einem Neustart des Servers. Regionen gibt es nicht, der Ping fließt nur leicht ein. Rangstufen sind Startwerte und müssen mit echten Spielerzahlen überprüft werden
- Keine Freundesliste, keine Konten: Wer Browserdaten löscht und weder Sicherungsschlüssel noch Code hat, verliert sein Profil. Absprachen über verschiedene Anschlüsse sind durch Tagesgrenzen begrenzt, aber nicht ausgeschlossen; neue Profile kann jeder anlegen
- Turniere noch nicht mit echten Menschen über das Internet gespielt, nur mit simulierten Mitspielern, auf dem lokalen Server in voller Länge und auf dem öffentlichen verkürzt. Auf einem echten Smartphone nicht geprüft
- Turniere: nur K.-o., keine Gruppenphase, kein Spiel um Platz 3, kein Zuschauen im laufenden Match (nur Live-Stand). Wer die Seite schließt, erfährt nichts vom Aufruf. Freunde im selben WLAN zählen als ein Internetanschluss, reine Heimrunden bringen deshalb nur Match-XP
- Neue Menüs nur am PC und in der Handy-Nachbildung geprüft, nicht auf einem echten Smartphone
- Spielerkader nur am PC und in der Handy-Nachbildung geprüft, nicht auf einem echten Smartphone. Vollbärte wirken aus nächster Nähe noch etwas grob, in Spielentfernung nicht. Alle Spieler sind Männer, Körperbau ändert nur das Aussehen, nie die Spielwerte
- Match Presentation nur am PC und in der Handy-Nachbildung gesehen, nicht auf einem echten Smartphone und nicht mit echten Mitspielern. Auf dem öffentlichen Server mit zwei Fenstern geprüft. Gesichter bleiben beim Jubel starr, bei der Umarmung können sich Stoff und Arme leicht durchdringen
- Bots sind auf jeder Stufe deutlich stärker als vorher; ob „Normal“ für Menschen passt, muss sich beim Spielen zeigen
- Neue Physik, Torwart und Bots nur in Simulationen und kurzen Browser-Matches geprüft, Spielgefühl durch Menschen offen
- Bots treffen im Freistoß-Duell auf Normal nur etwa jeden fünften Schuss; gute menschliche Schüsse 30 bis 55 %
- Pfosten wird bei rund jedem siebten Bot-Schuss getroffen (wie vorher), mehr als im echten Fußball
- Freies Zielen und neue Kartenanzeige noch nicht auf einem echten Smartphone geprüft
- Rauschen im Match am Handy: Der Besitzer hört die Testansicht sauber, das Match nicht. Wahrscheinliche Ursache (Überlastung der Tonausgabe) ist behoben, am PC aber nicht nachstellbar. Bestätigung auf dem echten Handy steht aus, Safari/iPhone ungetestet
- Neue Figuren auf einem echten Smartphone noch nicht geprüft (nur Nachbildung am PC). Gesichter bewegen sich nicht, Trikotstoff wird nicht simuliert
- 1 gegen 1: Nach einem Platzverweis steht nur noch der Torwart da; wer führt, könnte bis zum Abpfiff auf Zeit spielen, statt das Tor zu schießen, das die Sperre beendet
- Handy: Öffnen und Spielen auf einem echten Gerät bestätigt. Ton, neue Anordnung und Bildrate nach der Überarbeitung nur in der Nachbildung am PC geprüft, Safari/iPhone gar nicht
- Hochkant ist der Bildausschnitt schmal: Liegt der Ball weit weg, ist er nur über den Pfeil am Rand zu finden. Auf sehr kleinen Handys (320 Punkte breit) berühren Knöpfe in etwa 6 % der Bilder die eigene Figur
- Mitspieler, Gegner und Ball können weiterhin hinter Stick und Knöpfen liegen
- Visual Polish 1.1 nur am PC und mit nachgestellten Berührungen geprüft, nicht auf einem echten Smartphone; Tablets gar nicht
- Handy-Überarbeitung 2 noch nicht am echten Gerät geprüft. In der Nachbildung nachgeholt und in Ordnung: Ton im Match (48 kHz, Spitze 0,81, keine Aussetzer, jede Schleife einmal), Online-Tor mit ausweichender Bedienung, Desktop (Menü, Umkleide, 2 gegen 2, Tor, Duell), Figur in der Umkleide vollständig in sieben Größen
- Neues Stadion nur am PC und in der Handy-Nachbildung geprüft. Ob ältere Smartphones das volle Publikum flüssig zeichnen, ist offen; die Automatik dünnt es bei niedriger Bildrate bis auf 55 % aus
- Zuschauer werfen keine echten Schatten, aus nächster Nähe sind sie kantig; Wände und Hochhäuser im Hintergrund sind einfach gehalten
- Laufen am Controller fest auf dem linken Stick
- Bewegungen sind berechnet, keine Aufnahmen echter Spieler (Motion Capture); Gesichter sind starr, Frisuren haben Strähnen, aber weiterhin eine geschlossene Form, Schuhe und Hosen sind einfach
- Grafik 1.0 nur am PC und in der Handy-Nachbildung geprüft, nicht auf einem echten Smartphone oder schwächeren PC
- Schüsse und Pässe werden online erst vom Server bestätigt, Verzögerungsausgleich gibt es nur bei Grätschen
- Sehr schlechte Leitung (240 ms, 6 % Verlust): andere Figuren stehen in etwa 13 % der Bilder kurz still
- Nachgerechnete Bewegung nach einem Aussetzer (höchstens 0,6 s) beachtet Zusammenstöße mit anderen Figuren nicht
- Räume liegen nur im Speicher: Server-Neustart beendet laufende Matches (Turniermatches werden danach neu gespielt)

## Fahrplan
1. ~~Fundament~~ 2. ~~Umbau in Module~~ 3. ~~Fairness, Torwart, Ball, Bots (erste Runde)~~ 5. ~~Freistoß-Duell~~
4. Grafik: Grundlage steht. Halbrealistische Figuren, Torjubel und Zeitlupe fertig. Grafik 1.0 (Licht, Rasen, Stadion, Stoff, Gang) fertig. Visual Polish 1.1 (Kamera, Anzeigen, Schussbewegung) fertig. Character Development 1.0 (neue Figuren und Bewegungen) fertig. Stadium & Atmosphere 1.0 (Stadion, Publikum, Licht) fertig. Match Presentation 1.0 (Regie, Jubel, Wiederholung) fertig. Player Roster 1.0 (zwölf Spieler, Umkleide) fertig. Offen: Mimik, Torwartbewegungen
6. Multiplayer: Paketverlust, Verzögerungsausgleich und Gegnersuche fertig. Offen: Partien mit echten Spielern über das Internet
7. Ausbau: Tastenbelegung, Trikots, Klänge, Stadien, Touch und wählbares Aussehen fertig

## Entscheidungen
- 27.12.2026: Turniere geben keine Rangpunkte. Teilnehmer suchen sich ihre Gegner selbst aus, Freunde könnten sich Siege schenken.
- 27.12.2026: Von den Referenzbildern der Turniere übernommen ist der Aufbau (zweiseitiger Baum, Finale in der Mitte, Siegerfeld). Farben, Pokal und Figuren sind eigene. Am Handy gibt es statt eines verkleinerten Baums eine Seite je Runde.
- 27.12.2026: Gefundene Matches müssen angenommen werden, und der Gegner wird erst danach gezeigt. So startet kein Match gegen jemanden, der gerade nicht am Gerät ist, und niemand kann sich Gegner aussuchen.
- 27.12.2026: Aus dem Referenzbild übernommen sind Gegenüberstellung, Ranglistenkarte und Suchleiste, umgesetzt mit den eigenen Figuren und dem blau-weißen Stil.
- 27.12.2026: Rangpunkte nur in der Schnellsuche. In privaten Lobbys könnten sich Freunde Siege schenken. Die Rangliste entsteht beim Start aus den Profilen und liegt im Speicher, eine Datenbank ist dafür nicht nötig.
- 27.12.2026: Spielstände und Profile als einzelne JSON-Dateien statt Datenbank: keine Kosten, kein Zusatzdienst. Der Zugriff steckt allein in `server/profiles.js` und lässt sich dort gegen eine Datenbank tauschen.
- 27.12.2026: Vom Referenzbild des Menüs übernommen sind Stimmung und Aufbau. Weggelassen: „Beenden“ (eine Webseite kann sich nicht selbst schließen) und „Ranglisten“ (gibt es nicht, also kein leerer Knopf).
- 27.12.2026: Aussehen und Körperbau sind reine Darstellung. So bleibt jeder Spieler gleich stark, und niemand muss aus taktischen Gründen eine Figur wählen, die ihm nicht gefällt.
- 27.12.2026: Jubelwege rechnet der Server, Kameras jeder Browser selbst: Alle sehen dieselben Figuren, und eine Szene kann nie den Spielstand verändern.
- 27.12.2026: Wiederholungen nur bei besonderen Toren, sonst nur die kurze Torpause. Bei rund sechs bis acht Toren in fünf Minuten würde eine Zeitlupe nach jedem Tor den Spielfluss stören.
- 26.12.2026: Auch für Visual Polish 1.1 kein Blender: Was in Spielentfernung störte, waren Kameraabstand, Kontrast und Bewegungsablauf, nicht die Modelle. Nötig wird Blender für neue Frisuren, Schuhe und handgemachte Animationen (systemweite Installation, vorher fragen).
- 26.12.2026: Kein Blender: Figuren und Texturen entstehen reproduzierbar mit eigenen Python-Werkzeugen, ein zusätzlicher Export brächte derzeit keinen Vorteil. Sinnvoll wird Blender für Frisuren und handgemachte Animationen.
- 26.12.2026: „Eine Runde“ Platzverweis bleibt wie in der ersten Fassung: bis zum nächsten Tor. Der Schutz des letzten Feldspielers ist entfallen, weil er Rot im 1 gegen 1 immer in Gelb verwandelte.
- 26.12.2026: Hosting bei Railway (keine Karte nötig, WebSockets ohne Zeitlimit). Vergleich in `docs/DEPLOYMENT.md`.
- 26.12.2026: Three.js/Node.js bleiben. Vollständige Neuschreibung in Module statt Textausschneiden aus `index.html`.
- 26.12.2026: Banden-Arena ohne Aus und Ecken, passend zu kurzen, schnellen Matches.
- 26.12.2026: Der Besitzer hat sich für einen halbrealistischen Look nahe an TV-Fußball entschieden (statt Arcade-Look).
- 26.12.2026: Handys bekommen eine eigene Grafikstufe statt einer kleineren Auflösung, weil die Dreiecke bremsten und nicht die Pixel. Desktop-Grafik bleibt unverändert.
- 26.12.2026: Klänge werden berechnet statt heruntergeladen: keine Lizenzen, keine Ladezeit. Ausnahme seit der Rausch-Analyse: das Publikum, weil berechnete Stimmen auf Handy-Lautsprechern wie Rauschen klangen. Regen und Stadion ändern nur Optik und Klang, nie die Physik.
- 26.12.2026: Figuren aus MakeHuman-Daten (CC0) statt Eigenbau: echte Anatomie ohne Lizenzkosten, Umwandlung per `tools/build_human.py`.
- 27.12.2026: Vom Referenzbild des Besitzers übernommen sind Stimmung und Aufbau (Nachthimmel, Lichtkegel, blauer Umlauf, dichtes Publikum, Personal am Rand), keine Marken oder Vereine. Banden und Glas bleiben direkt am Feld, weil der Ball dort abprallt.
- 27.12.2026: Figuren und Bewegungen entstehen per Skript in Blender (`art/`), Export als GLB. Damit ist ein neuer Spieler ein Listeneintrag statt Handarbeit. `tools/build_human.py` und `tools/bake_ao.py` entfallen.
