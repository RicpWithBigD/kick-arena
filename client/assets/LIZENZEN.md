# Herkunft der Modelle, Bewegungen und Texturen

Neu erzeugen: `.\art\build.ps1` (Anleitung in `art/README.md`; zum Spielen nicht nötig).

## Spieler (`players.glb`, `head*`, `body*`, `hair`, `kit*`)

Grundkörper, Gesichtsformen, Hautbilder, Augenbrauen und Wimpern stammen aus dem MakeHuman-Projekt (https://www.makehumancommunity.org) und wurden für Kick Arena umgeformt, neu bemalt und verkleinert.

- Quellen: https://github.com/makehumancommunity/makehuman (Ordner `makehuman/data`) und Paket `makehuman_system_assets_cc0.zip`
- Lizenz: CC0 1.0 (gemeinfrei). Nutzung, Veränderung und Verkauf sind ohne Namensnennung erlaubt.
- Frisuren, Trikots, Hosen, Stutzen, Handschuhe und Schuhe sind eigene, berechnete Formen ohne echte Vereins- oder Markenzeichen.

## Bewegungen (`moves.glb`)

Gehen, Laufen, Sprinten, Stehen, Schuss, Pass und Sprung beruhen auf Aufnahmen der Carnegie Mellon University, die übrigen Bewegungen sind selbst gestaltet. Die Nutzung ist frei, auch in kommerziellen Produkten; die Aufnahmen selbst dürfen nicht weiterverkauft werden.

> The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

Verwendete Aufnahmen: 07_01, 10_05, 11_01, 13_39, 16_45, 35_17, 77_02 (BVH-Fassung: https://github.com/una-dinosauria/cmu-mocap).

## Rasen und Ball

`grass_*.webp` und `ball_*.webp` sind selbst berechnet (`tools/build_textures.py`), ohne fremde Bilder und ohne Markenzeichen.
