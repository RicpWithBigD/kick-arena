# Herkunft der Modelle und Texturen

Die Spielermodelle, Haut-, Haar- und Augenbilder in diesem Ordner stammen aus dem MakeHuman-Projekt (https://www.makehumancommunity.org) und wurden für Kick Arena umgeformt, eingekleidet und verkleinert.

- Körper, Formen, Skelettgewichte, Augen: https://github.com/makehumancommunity/makehuman (Ordner `makehuman/data`)
- Haut, Haare, Augenbrauen: Paket `makehuman_system_assets_cc0.zip`
- Lizenz: CC0 1.0 (gemeinfrei). Nutzung, Veränderung und Verkauf sind ohne Namensnennung erlaubt.
- Trikots, Hosen, Stutzen, Handschuhe und Schuhe wurden selbst berechnet und enthalten keine echten Vereins- oder Markenzeichen.

Neu erzeugen: `python tools/build_human.py <Ordner mit den Originaldateien>` (benötigt Python mit numpy und Pillow; zum Spielen nicht nötig).

## Rasen, Ball und Körperschatten

`grass_*.webp` und `ball_*.webp` sind selbst berechnet (`tools/build_textures.py`), ohne fremde Bilder und ohne Markenzeichen. Die Körperschatten in `players.bin` berechnet `tools/bake_ao.py` aus den Modellen.
