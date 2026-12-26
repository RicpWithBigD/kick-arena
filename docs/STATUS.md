# Projektstand (26.12.2026, Version 3.0.0)

Geschätzter Gesamtfortschritt zum hochwertigen Zielspiel: **ca. 52 %** (Schätzung, kein Messwert).

## Fertig und getestet
- Gemeinsame Spiellogik für Server und Browser, reproduzierbar über Startwert
- Online: Schnellsuche mit automatischem Start, private Lobby, Bots als Auffüllung, Rematch, Wiedereinstieg innerhalb von 45 s
- Fehler in einem Raum beenden nur diesen Raum
- Eigene Figur reagiert sofort (Vorausberechnung), andere werden 100 ms verzögert geglättet
- Freistoß-Duell: je 5 Schüsse, Sudden Death, Mauer, Mensch oder Bot als Torwart
- Fouls, Karten, Freistoß, Elfmeter, Golden Goal, Ausdauer, drei Bot-Stufen
- Halbrealistische Grafik: vier anatomische Spielermodelle (CC0, MakeHuman) mit Gesichtern, Händen, Trikots und Torwarthandschuhen; Rasen, Stadion, Zuschauer, Flutlicht mit Doppelschatten, TV-Kamera, drei Qualitätsstufen
- Torinszenierung: Jubelkamera mit vier Jubelarten, danach Zeitlupen-Wiederholung (`client/replay.js`), überspringbar mit der Schusstaste; nicht im Duell

## Nicht am echten Gerät bzw. im echten Einsatz geprüft
- Controller, Klang, Spielgefühl durch Menschen, Partien über das Internet, schwächere PCs

## Bekannte Lücken
- Keine Touch-Steuerung (Handy: nur Menüs), keine freie Tastenbelegung
- Bewegungen sind berechnet, keine Aufnahmen echter Spieler (Motion Capture); Gesichter sind starr, Stoff schwingt nicht mit
- Etwa 57.000 Dreiecke je Figur auf allen Grafikstufen, für schwache PCs fehlt eine vereinfachte Fassung
- Schusszeitpunkt wird online erst vom Server bestätigt, es gibt keinen Verzögerungsausgleich bei Zweikämpfen
- Räume liegen nur im Speicher: Server-Neustart beendet laufende Matches

## Fahrplan
1. ~~Fundament~~ 2. ~~Umbau in Module~~ 3. ~~Fairness, Torwart, Ball, Bots (erste Runde)~~ 5. ~~Freistoß-Duell~~
4. Grafik: Grundlage steht. Halbrealistische Figuren, Torjubel und Zeitlupe fertig. Offen: vereinfachte Figuren für schwache PCs, Stoffbewegung, weitere Frisuren und Gesichter
6. Multiplayer: Tests mit Paketverlust und echten Spielern, Verzögerungsausgleich
7. Ausbau: Tastenbelegung, mehrere Stadien/Atmosphären, Trikotauswahl, bessere Klänge, Touch

## Entscheidungen
- 26.12.2026: Three.js/Node.js bleiben. Vollständige Neuschreibung in Module statt Textausschneiden aus `index.html`.
- 26.12.2026: Banden-Arena ohne Aus und Ecken, passend zu kurzen, schnellen Matches.
- 26.12.2026: Der Besitzer hat sich für einen halbrealistischen Look nahe an TV-Fußball entschieden (statt Arcade-Look).
- 26.12.2026: Figuren aus MakeHuman-Daten (CC0) statt Eigenbau: echte Anatomie ohne Lizenzkosten, Umwandlung per `tools/build_human.py`.
