# Herkunft der Modelle, Bewegungen und Texturen

Neu erzeugen: `.\art\build.ps1` (Anleitung in `art/README.md`; zum Spielen nicht nötig).

## Spieler (`players.glb`, `heads.glb`, `face*`, `head_n`, `scalp`, `body*`, `hair`, `kit*`, `gear*`, `scalp2`)

Grundkörper, Gesichtsformen, Hautbilder, Augenbrauen und Wimpern stammen aus dem MakeHuman-Projekt (https://www.makehumancommunity.org) und wurden für Kick Arena umgeformt, neu bemalt und verkleinert.

- Quellen: https://github.com/makehumancommunity/makehuman (Ordner `makehuman/data`) und Paket `makehuman_system_assets_cc0.zip`
- Lizenz: CC0 1.0 (gemeinfrei). Nutzung, Veränderung und Verkauf sind ohne Namensnennung erlaubt.
- Alle zwölf Spieler sind erfunden, ihre Gesichter sind aus den Grundformen gemischt und stellen keine echten Personen dar.
- Frisuren, Bärte, Trikots, Hosen, Stutzen, Handschuhe, Schuhe und alle Teile aus dem Shop (Brillen, Masken, Schals, Bandagen, Armling) sind eigene, berechnete Formen ohne echte Vereins- oder Markenzeichen.
- Straßenplatz mit Häusern, Zaun und Geräten (`street.glb`, dazu im Browser berechnete Bodenbemalung und Wandbilder) sowie sein Menübild (`menu/street.webp`, Aufnahme aus dem Spiel) sind vollständig eigene Arbeit. Das Referenzbild diente nur als Anregung.
- Trainingsgelände und Geräte (`training.glb`) sowie die Vorschaubilder der Übungen (`menu/t-*.webp`, Aufnahmen aus dem Spiel) sind vollständig eigene Arbeit.

## Bewegungen (`moves.glb`)

Gehen, Laufen, Sprinten, Stehen, Schuss, Pass und Sprung beruhen auf Aufnahmen der Carnegie Mellon University, die übrigen Bewegungen sind selbst gestaltet. Die Nutzung ist frei, auch in kommerziellen Produkten; die Aufnahmen selbst dürfen nicht weiterverkauft werden.

> The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

Verwendete Aufnahmen: 07_01, 10_05, 11_01, 13_39, 16_45, 35_17, 77_02 (BVH-Fassung: https://github.com/una-dinosauria/cmu-mocap).

## Zuschauer und Personal (`crowd.glb`, `crowd.json`, `crowd_c.webp`, `crowd_m.webp`)

Körper, Kleidung, Schuhe, Frisuren und Hautbilder stammen aus dem MakeHuman-Projekt, Lizenz CC0 1.0 (gemeinfrei), und wurden stark vereinfacht, umgefärbt und verkleinert.

- Quellen: Paket https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip und Körperformen aus https://github.com/makehumancommunity/makehuman (Ordner `makehuman/data/targets/macrodetails`)
- Verwendet: `male_casualsuit01` bis `05`, `female_casualsuit01`, `shoes02`, `shoes04`, `shoes05`, `short02` bis `04`, `bob01`, `long01`, `ponytail01`, `afro01`. Das MakeHuman-Zeichen auf den Hemden ist übermalt.
- Schals, Mützen, Warnwesten, Trainingsanzüge und alle zwölf Haltungen sind selbst gestaltet.

## Stadion (`stadium.glb`, `stadium.json`)

Tribünen, Dach, Trainerbänke, Tore, Eckfahnen, Kameras, Strahler, Masten, Tunnel und Geräte sind eigene, in Blender berechnete Formen (`art/pipeline/stadium.py`). Werbung, Banner und Fahnen zeigen nur eigene Texte und Muster, keine echten Vereine oder Marken.

## Rasen und Ball

`grass_*.webp` und `ball_*.webp` sind selbst berechnet (`tools/build_textures.py`), ohne fremde Bilder und ohne Markenzeichen.

## Schriften (`fonts/`)

Barlow und Barlow Condensed, © 2017 The Barlow Project Authors (https://github.com/jpt/barlow), SIL Open Font License 1.1 (`fonts/OFL.txt`), unverändert aus den npm-Paketen `@fontsource/barlow` und `@fontsource/barlow-condensed`. Verwendet für Oberfläche, Rückennummern, Banden und Videowand.
