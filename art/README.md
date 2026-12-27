# Blender-Pipeline: Spieler, Stadion und Zuschauer

Aus frei nutzbaren Grundformen und Bewegungsaufnahmen entstehen hier per Skript alle Spieler, Zuschauer und Stadien von Kick Arena. Nichts wird von Hand nachbearbeitet, deshalb lässt sich jedes Ergebnis jederzeit neu erzeugen.

## Einrichtung

- Blender **5.3.1**, offizielles ZIP von download.blender.org, Prüfsumme und Signatur kontrolliert
- Ort: `%USERPROFILE%\Tools\Blender\blender-5.3.1-windows-x64\blender.exe` (anderer Ort: Umgebungsvariable `BLENDER` setzen)
- Pillow 13.0.0 für Bilddateien liegt daneben in `python-zusatz`; am Windows-System wird nichts verändert
- Neuer Rechner: `.\art\setup.ps1`

## Befehle

| Befehl | Wirkung | Dauer |
|---|---|---|
| `.\art\build.ps1` | alles bauen | ca. 5 min |
| `.\art\build.ps1 moves` | nur Bewegungen | ca. 20 s |
| `.\art\build.ps1 players` | nur Modelle und Texturen der Spieler | ca. 3,5 min |
| `.\art\build.ps1 stadium` | nur Tribünen, Tore, Bänke und Geräte | ca. 25 s |
| `.\art\build.ps1 crowd` | nur Zuschauer und Personal | ca. 50 s |

Danach `ASSET_V` in `client/figure.js` erhöhen und `npm test` ausführen.

## Ordner

- `source/human/`: Grundkörper, Gesichtsformen, Hautbilder (MakeHuman, CC0)
- `source/crowd/`: Kleidung, Schuhe, Frisuren und Hautbilder der Zuschauer (MakeHuman, CC0)
- `source/mocap/`: sieben Bewegungsaufnahmen (CMU)
- `pipeline/`: Blender-Python-Skripte
- `build/`: Blender-Projekte `players.blend` und `moves.blend` zum Ansehen, dazu Zwischenspeicher. Wird erzeugt und nicht eingecheckt
- Ergebnis in `client/assets/`: `players.glb`, `players.json`, `moves.glb`, `moves.json`, `head*_c`, `head_n`, `body_*`, `hair`, `kit_*`, `stadium.*`, `crowd.*`, `crowd_*`

| Skript | Aufgabe |
|---|---|
| `human.py` | Grundkörper laden und formen, Gelenke, Knochengewichte |
| `players.py` | **Liste der Spieler** (Gesicht, Haut, Haare, Bart, Augen) |
| `head.py`, `hair.py` | Gesicht mit Augen und Brauen, Frisuren aus Haarkarten |
| `kit.py`, `boots.py`, `paint.py` | Trikot, Hose, Stutzen, Handschuhe, Schuhe und ihre Texturen |
| `rig.py`, `bl.py` | gemeinsames Skelett, Blender-Hilfen, GLB-Export |
| `motion.py`, `moves.py` | Aufnahmen übertragen, Füße feststellen, 51 Bewegungen |
| `build_player.py` | setzt alles zusammen, drei Detailstufen |
| `stadium.py` | drei Bauformen (`arena`, `offen`, `park`) mit Sitzplan, Lampen und Verschattung, dazu Tor, Bank, Tunnel, Kamera, Fahne, Mast |
| `crowd.py` | zwölf Personen in drei Detailstufen (rund 700, 260 und 84 Dreiecke), zwölf Haltungen, gemeinsame Textur mit Farbmaske |

## Neuen Spieler anlegen

Eintrag in `CHARS` (`pipeline/players.py`) ergänzen und `.\art\build.ps1 players` starten. Körper, Skelett, Kleidung und Bewegungen gelten sofort für ihn, das Spiel findet ihn über `players.json` von selbst. Jeder weitere Kopf kostet rund 0,3 MB Ladegröße.

## Neue Bewegung anlegen

In `library()` (`pipeline/moves.py`) einen Clip ergänzen, `.\art\build.ps1 moves` starten und den Clip in `PLAYER` oder `KEEPER` (`client/moves.js`) einem Spielzustand zuordnen. Clips dürfen die Figur nicht von der Stelle bewegen: Ort und Drehung kommen immer aus der Spielphysik (`test/graphics.test.js`).

## Stadion ändern

Maße des Feldes liest `stadium.py` aus `shared/core.js`. Eine Bauform ist ein Eintrag in den Stufen der Tribüne; Sitze entstehen als Reihen (`runs` in `stadium.json`) und werden im Browser gefüllt (`client/arena.js`). Materialnamen im Modell (`{Gegenstand}_{Material}`) brauchen eine Farbe in `client/arena.js` (Test vorhanden). Das Tor muss zu den Maßen der Ballphysik passen (`test/arena.test.js`).

## Neue Zuschauer oder Haltungen

Person in `PEOPLE`, Haltung in der Haltungsliste von `pipeline/crowd.py` ergänzen, `.\art\build.ps1 crowd` starten. Kontrollbild aller Personen: `crowd.py` mit dem Zusatz `-- bild`, Ergebnis `art/build/crowd_sheet.png`.

## Neues Trikot

Kein Blender nötig: Farben und Muster stehen in `shared/kits.js`, gezeichnet werden sie im Browser (`kitShader` in `client/figure.js`).
