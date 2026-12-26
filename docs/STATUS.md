# Projektstand (26.12.2026, Version 3.0.0)

Geschätzter Gesamtfortschritt zum hochwertigen Zielspiel: **ca. 45 %** (Schätzung, kein Messwert).

## Fertig und getestet
- Gemeinsame Spiellogik für Server und Browser, reproduzierbar über Startwert
- Online: Schnellsuche mit automatischem Start, private Lobby, Bots als Auffüllung, Rematch, Wiedereinstieg innerhalb von 45 s
- Fehler in einem Raum beenden nur diesen Raum
- Eigene Figur reagiert sofort (Vorausberechnung), andere werden 100 ms verzögert geglättet
- Freistoß-Duell: je 5 Schüsse, Sudden Death, Mauer, Mensch oder Bot als Torwart
- Fouls, Karten, Freistoß, Elfmeter, Golden Goal, Ausdauer, drei Bot-Stufen
- Neue Grafik: Rasen, Stadion, animierte Zuschauer, Gelenkfiguren, Licht, Bloom, drei Qualitätsstufen

## Nicht am echten Gerät bzw. im echten Einsatz geprüft
- Controller, Klang, Spielgefühl durch Menschen, Partien über das Internet, schwächere PCs

## Bekannte Lücken
- Keine Touch-Steuerung (Handy: nur Menüs), keine freie Tastenbelegung
- Figuren sind berechnete Modelle, Trikotsäume wirken aus nächster Nähe leicht unregelmäßig, Hände ohne Finger
- Schusszeitpunkt wird online erst vom Server bestätigt, es gibt keinen Verzögerungsausgleich bei Zweikämpfen
- Bots passen im 1v1 ziellos nach vorne statt nur zu dribbeln
- Räume liegen nur im Speicher: Server-Neustart beendet laufende Matches

## Fahrplan
1. ~~Fundament~~ 2. ~~Umbau in Module~~ 3. ~~Fairness, Torwart, Ball, Bots (erste Runde)~~ 5. ~~Freistoß-Duell~~
4. Grafik: Grundlage steht. Offen: verfeinerte Figuren (z. B. Blender), Nahaufnahmen, Torjubel, Zeitlupe
6. Multiplayer: Tests mit Paketverlust und echten Spielern, Verzögerungsausgleich
7. Ausbau: Tastenbelegung, mehrere Stadien/Atmosphären, Trikotauswahl, bessere Klänge, Touch

## Entscheidungen
- 26.12.2026: Three.js/Node.js bleiben. Vollständige Neuschreibung in Module statt Textausschneiden aus `index.html`.
- 26.12.2026: Banden-Arena ohne Aus und Ecken, passend zu kurzen, schnellen Matches.
- 26.12.2026: Vorläufige Stilrichtung "stilisierter Premium-Arcade-Look" (Vorschlag A), vom Besitzer noch nicht bestätigt.
