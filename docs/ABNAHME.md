# Abnahme der öffentlichen Beta 1.0

30.12.2026 · öffentlicher Stand `ae41256` · Empfehlung: **CONDITIONAL GO**

## Abnahmematrix

| Bereich | Ergebnis | Nachweis |
|---|---|---|
| Öffentliche Version | BESTANDEN | Server meldet `ae41256`, gleich GitHub `develop`; Startseite und 74 Dateien stimmen überein; Sicherheitskorrekturen und Torregel enthalten; Railway-Logs der letzten zwei Stände ohne Fehler |
| Multiplayer | BESTANDEN (2 gegen 2 und Duell nur lokal) | Öffentlich: Gegnersuche 1 gegen 1 und Turnier mit simulierten Spielern. Lokal: 2 gegen 2 mit vier Browsern, Duell mit zwei Browsern |
| Straßenkick | BESTANDEN | Öffentlich: zwei Browser bis 2:2, Anzeige bei beiden gleich, Stand nach dem Anstoß erhalten. Lokal: bis 5:3 mit Spielende |
| Weitere Spielmodi | BESTANDEN | Öffentlich: Training, Karrierestand, Kauf, Chat, Solo-Straßenkick. Lokal: Zusammenspiel aller Systeme mit 18 simulierten Spielern, 771 Profile verglichen |
| Desktop | BESTANDEN | Öffentlich: Chrome (1366, 1920), Edge (2560), Firefox (1366): 12 Menüknöpfe geöffnet, Solo-Spiel läuft, keine Fehlermeldung |
| Mobile Emulation | BESTANDEN mit einem Darstellungsfehler | Öffentlich: iPhone-, iPad- und Pixel-Ansicht, Handys hoch und quer. Fehler 2 unten |
| Controller | FEHLGESCHLAGEN (simuliert) | Bewegen, Schuss, Pass, Tackling, Trick, Sprint und Menü gehen; „Start“/„Options“ öffnet im Spiel keine Pause. Fehler 1 unten. Echte Hardware: NICHT GETESTET |
| Speicherung | BESTANDEN | Öffentlich: Kauf, Karriere und Freundschaft überstanden die letzte Veröffentlichung. Lokal: Stufe, XP und Münzen nach Neustart und Neuladen gleich |
| Sicherheit | BESTANDEN (lokal und Codeprüfung) | 47 Angriffe auf den eigenen Testserver abgewehrt, 0 bekannte Lücken in Abhängigkeiten. Auf der öffentlichen Seite keine Angriffe |
| Stabilität | BESTANDEN (kurze Dauer) | Lokal: harter Verbindungsabbruch und Rückkehr ins laufende Match, neues Match nach Spielende. Dauerbetrieb über Tage: NICHT GETESTET |

Die öffentlichen Spieltests mit Testprofilen liefen am 29.12.2026 direkt nach der Veröffentlichung von `ae41256`. Während der Abnahme selbst wurde die öffentliche Seite nur lesend besucht: Alles, was speichern könnte, hielt der Testbrowser zurück.

## Offene Fehler

| Nr. | Schwere | Fehler | Schritte | Stand |
|---|---|---|---|---|
| 1 | Mittel | Controller: „Start“/„Options“ öffnet im laufenden Spiel keine Pause. Tastatur (Esc) und Handy-Knopf gehen | Spiel gegen Bots starten, „Start“ drücken | Korrigiert auf `feature/beta-abnahme`, Test ergänzt, nicht online |
| 2 | Niedrig | Training im Hochformat: „Leicht“ und „Noch nicht gespielt“ liegen übereinander | Handy hochkant, Training öffnen | Korrigiert auf `feature/beta-abnahme`, nicht online |
| 3 | Niedrig | Sehr große Bildschirme (2560 × 1440): Menüschrift wirkt klein | Menü in voller Größe öffnen | Offen, reine Darstellung |
| 4 | Niedrig | Straßenkick: Beim Torjubel kann eine Figur einen Teil des Bildes verdecken | Einmal in Firefox gesehen | Offen, reine Darstellung |

Kein Absturz, kein Datenverlust und kein kritischer Fehler gefunden.

## Nur simuliert
- Alle Mitspieler: Programme oder ferngesteuerte Browser, keine Menschen
- Handys und Tablets: Browser am PC mit passender Bildschirmgröße und simulierter Berührung
- Controller: im Browser nachgestellte DualSense- und Xbox-Controller
- Safari: WebKit unter Windows, ohne Ton. Kein echtes Safari

## Von Hand mit echten Geräten zu prüfen
1. **Controller:** PS5 oder Xbox verbinden, Solo-Spiel: laufen, schießen, passen, „Start“ (Pause erst nach Veröffentlichung der Korrektur)
2. **iPhone (Safari):** Seite öffnen, einmal tippen. Kommt Ton im Menü und im Spiel? Quer und hochkant eine Runde spielen
3. **Android-Handy (Chrome):** dasselbe, zusätzlich auf Ruckler und Wärme nach zehn Minuten achten
4. **Zwei Menschen an verschiedenen Anschlüssen:** 1 gegen 1 über die Gegnersuche. Danach müssen XP bei beiden steigen und Rangpunkte gebucht sein
5. **Straßenkick zu zweit:** bis fünf Tore spielen. Sind Weitschüsse zu leicht?
6. **2 gegen 2 und Freistoß-Duell** mit Freunden über eine private Lobby
7. **Abbruch:** im Spiel kurz WLAN aus und wieder an. Kommst du zurück ins Match?
8. **Speicherung:** am nächsten Tag öffnen. Stufe, Münzen und Ausrüstung unverändert?

## Bedingungen für den offiziellen Release
1. Punkte 1 bis 4 der Liste oben bestanden
2. Betrieb gesichert: Railway zeigte am 29.12.2026 noch „27 Tage oder 4,79 $“ Guthaben. Vor Ablauf muss über den weiteren Betrieb entschieden werden
3. Die Korrekturen 1 und 2 veröffentlicht
4. Regelmäßige Sicherung der Spielerdaten außerhalb von Railway (Anleitung in `DEPLOYMENT.md`)
