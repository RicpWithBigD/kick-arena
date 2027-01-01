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
| `.\art\build.ps1` | alles bauen | ca. 7 min |
| `.\art\build.ps1 moves` | nur Bewegungen | ca. 20 s |
| `.\art\build.ps1 players` | nur Körper, Kleidung und Schuhe der Spieler | ca. 2,5 min |
| `.\art\build.ps1 heads` | nur Gesichter, Frisuren und Stirnband (braucht einmal `players`) | ca. 2,5 min |
| `.\art\build.ps1 gear` | nur Teile für den Shop: Brille, Maske, Schal, Bandagen, Armling, Zusatzschuhe, Zusatzfrisuren (braucht einmal `players`) | ca. 1 min |
| `.\art\build.ps1 stadium` | nur Tribünen, Tore, Bänke und Geräte | ca. 25 s |
| `.\art\build.ps1 training` | nur Trainingsgelände, Hütchen, Stangen, Puppen, Minitore | ca. 10 s |
| `.\art\build.ps1 street` | nur der Straßenplatz: Häuser, Zaun, Tore, Bänke, Pflanzen | ca. 10 s |
| `.\art\build.ps1 crowd` | nur Zuschauer und Personal | ca. 50 s |

Danach `ASSET_V` in `client/figure.js` erhöhen und `npm test` ausführen.

## Ordner

- `source/human/`: Grundkörper, Gesichtsformen, Hautbilder (MakeHuman, CC0)
- `source/crowd/`: Kleidung, Schuhe, Frisuren und Hautbilder der Zuschauer (MakeHuman, CC0)
- `source/mocap/`: sieben Bewegungsaufnahmen (CMU)
- `pipeline/`: Blender-Python-Skripte
- `build/`: Blender-Projekte `players.blend`, `heads.blend` und `moves.blend` zum Ansehen, dazu Zwischenspeicher. Wird erzeugt und nicht eingecheckt
- Ergebnis in `client/assets/`: `players.glb`, `players.json`, `heads.glb`, `heads.json`, `moves.glb`, `moves.json`, `face*_c`, `head_n`, `scalp`, `body_*`, `hair`, `gear.*`, `gear_m`, `gear_n`, `scalp2`, `kit_*`, `stadium.*`, `crowd.*`, `crowd_*`

| Skript | Aufgabe |
|---|---|
| `human.py` | Grundkörper laden und formen, Gelenke, Knochengewichte |
| `players.py` | **Gesichter und Körperbauten** (`FACES`, `BUILDS`) |
| `head.py`, `hair.py` | Gesicht mit Augen, Brauen und Kopfhaut, **Frisuren** (`STYLES`) und Vollbärte aus Haarkarten |
| `kit.py`, `boots.py`, `paint.py` | Trikot, Hose, Stutzen, Unterhemd, Handschuhe, Handgelenkband, **Schuhmodelle** (`MODELS`) und ihre Texturen |
| `rig.py`, `bl.py` | gemeinsames Skelett, Blender-Hilfen, GLB-Export |
| `motion.py`, `moves.py` | Aufnahmen übertragen, Füße feststellen, 83 Bewegungen |
| `build_player.py`, `build_heads.py`, `mesh.py` | setzen alles zusammen, drei Detailstufen, Export |
| `build_gear.py` | Shop-Paket `gear.glb`: Teile für Gesicht, Hals, Arme und Beine, Schuhe aus `EXTRA` in `boots.py`, Frisuren aus `EXTRA` in `hair.py`. Wird im Spiel erst geladen, wenn jemand ein Teil trägt |
| `training.py` | Trainingspaket `training.glb`: Zaun, Vereinsheim, Ballwagen, Hütchen, Slalomstangen, Freistoßpuppen, Minitor, Holzbank. Wird erst geladen, wenn jemand das Training öffnet |
| `street.py` | Straßenpaket `street.glb`: Hausfronten, Mauer, Zaun, Tore, Laternen, Bänke, Pflanzen. Wird erst geladen, wenn jemand Straßenkick öffnet. Maße des Platzes: `STREET` in `shared/street.js` |
| `stadium.py` | drei Bauformen (`arena`, `offen`, `park`) mit Sitzplan, Lampen und Verschattung, dazu Tor, Bank, Tunnel, Kamera, Fahne, Mast |
| `crowd.py` | zwölf Personen in drei Detailstufen (rund 700, 260 und 84 Dreiecke), zwölf Haltungen, gemeinsame Textur mit Farbmaske |

## Kader erweitern

Ein Spieler ist eine Zeile in `PLAYERS` (`shared/roster.js`): Name, Körperbau, Größe, Frisur, Haarfarbe, Schuhe, Zubehör, Nummer. Er setzt sich aus Bausteinen zusammen, die alle zueinander passen:

| Baustein | Wo | Danach | Kosten |
|---|---|---|---|
| Haarfarbe, Schuhfarbe, Kombination von Zubehör | `TINT`, `BOOTS`, `GEAR` in `shared/roster.js` | nichts, kein Blender | keine |
| Gesicht | `FACES` in `pipeline/players.py`, gleiche Stelle in `PLAYERS` | `build.ps1 heads` | ca. 0,1 MB |
| Frisur | `STYLES` in `pipeline/hair.py`, Name in `HAIR` | `build.ps1 heads` | ca. 0,1 MB |
| Schuhmodell | `MODELS` in `pipeline/boots.py`, Eintrag in `BOOTS` | `build.ps1 players` | ca. 0,05 MB |
| Frisur oder Schuh nur für den Shop | `EXTRA` in `pipeline/hair.py` oder `boots.py`, Eintrag in `HAIR` oder `BOOTS` und `SHOP` (`shared/shop.js`) | `build.ps1 gear` | erst beim Tragen, ca. 0,15 MB |
| Teil für Gesicht, Hals, Arme, Beine | `pipeline/build_gear.py`, Eintrag in `FACE`, `NECK` oder `LIMB` und `SHOP` | `build.ps1 gear` | erst beim Tragen, ca. 0,1 MB |
| Körperbau | `BUILDS` in `pipeline/players.py`, `BUILD`, `SHOULDER` und `WIDE` | `build.ps1 players` | ca. 0,05 MB |

Neues immer hinten anhängen, denn die Nummern gehen über das Netz und stehen in gespeicherten Einstellungen. Im Kopfhautbild (`scalp`) ist Platz für 16 Frisuren, alle 16 sind belegt.

Warum alles zusammenpasst: Schädeldach und Hals sind bei allen Gesichtern gleich (`morph()` in `head.py`), Gesichter und Körperbauten sind nur Verschiebungen derselben Punkte, und alle Teile hängen am selben Skelett. Frisuren ohne neue Gesichtsbilder ausprobieren: `build_heads.py` mit dem Zusatz `-- kurz`.

### Frisuren (`hair.py`)
Eine Frisur ist eine Zeile in `STYLES`; `groom()` baut daraus eine Kappe für das Volumen, eine dichte untere und eine feine obere Lage Strähnen, die der Kämmrichtung ab dem Haarwirbel folgen und zu den Spitzen zusammenlaufen, und feine Härchen am Ansatz. Flechtzöpfe (`plaits()`) und Dreadlocks (`ropes()`) sind eigene Körper. Das Strähnenbild `hair.webp` malt `atlas()`: Rot = Helligkeit, Grün = Kennzahl des Haars (eigener Ton), Blau = Tiefe, Alpha = Deckung. Farbe und Glanz rechnet `hair()` in `client/figure.js`.

Einrasierte Muster (`bolt`) stehen in `scalp2` als Grün minus Rot; dort zeigt das Spiel den Hautton der Figur. Aus dem gemalten Gesichtsbild ginge das nicht, unter dunklen Haaren ist die Haut dort dunkel. `scalp2` hat Platz für vier Frisuren.

### Schuhe (`boots.py`)
Der Leisten entsteht aus dem gemessenen Fuß samt Stutzen (`form()`), nicht aus einem eigenen Modell; deshalb sitzt der Kragen bei jedem Körperbau am Bein. Die drei Detailstufen sind regelmäßige Gitter (`STEPS`), kein nachträgliches Ausdünnen, sonst zerfällt die dünne Sohle.

### Genauigkeit beim Export
Jeder GLB-Export läuft über `bl.precise()`. Blender rundet mit Meshopt sonst Drehungen auf 8 Bit und Orte auf 12 Bit: Stehende Figuren zittern dann um Millimeter, und Nähte an Schuhen und Haaren werden stufig.

## Neue Bewegung anlegen

In `library()` (`pipeline/moves.py`) einen Clip ergänzen, `.\art\build.ps1 moves` starten und den Clip in `PLAYER` oder `KEEPER` (`client/moves.js`) einem Spielzustand zuordnen. Clips dürfen die Figur nicht von der Stelle bewegen: Ort und Drehung kommen immer aus der Spielphysik (`test/graphics.test.js`).

## Stadion ändern

Maße des Feldes liest `stadium.py` aus `shared/core.js`. Eine Bauform ist ein Eintrag in den Stufen der Tribüne; Sitze entstehen als Reihen (`runs` in `stadium.json`) und werden im Browser gefüllt (`client/arena.js`). Materialnamen im Modell (`{Gegenstand}_{Material}`) brauchen eine Farbe in `client/arena.js` (Test vorhanden). Das Tor muss zu den Maßen der Ballphysik passen (`test/arena.test.js`).

## Neue Zuschauer oder Haltungen

Person in `PEOPLE`, Haltung in der Haltungsliste von `pipeline/crowd.py` ergänzen, `.\art\build.ps1 crowd` starten. Kontrollbild aller Personen: `crowd.py` mit dem Zusatz `-- bild`, Ergebnis `art/build/crowd_sheet.png`.

## Neues Trikot

Kein Blender nötig: Farben und Muster stehen in `shared/kits.js`, gezeichnet werden sie im Browser (`kitShader` in `client/figure.js`), das kleine Bild dazu macht `shirt()` in `client/crests.js`. Ab Nummer `OPEN` sind Trikots Belohnungen einer Saison.
