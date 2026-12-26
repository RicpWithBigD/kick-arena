# Herkunft des Publikumsklangs

Alle MP3-Dateien in diesem Ordner sind Ausschnitte und Mischungen aus **einer echten Aufnahme**:

- Titel: „Football, Austria vs. Sweden“, EM-Qualifikation, Ernst-Happel-Stadion Wien, 8. September 2014, aufgenommen mitten im Publikum
- Urheber: Torsten Nilsson / Work With Sounds (http://www.workwithsounds.eu)
- Quelle: https://commons.wikimedia.org/wiki/File:WWS_FootballAustriavs.Sweden.ogg
- Lizenz: Creative Commons Namensnennung 4.0 (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/deed.de. Nutzung, Bearbeitung und kommerzielle Verwendung sind erlaubt, **der Urheber muss genannt werden** (im Spiel unter „Einstellungen“)
- Original: Ogg Vorbis, 44,1 kHz, Stereo, 227 s, SHA-256 `F9C69FBFEF8134E325F763D07E16E3EA5D8D825F2143EB77441F2FF4ACC3A422`
- Änderungen: geschnitten, nahtlos geschleift, in der Lautstärke angeglichen, Wind- und Bandgeräusche abgesenkt, teilweise übereinandergelegt

Neu erzeugen: `python tools/build_crowd.py <Originaldatei.ogg>` (benötigt numpy und ffmpeg; zum Spielen nicht nötig). Danach `CROWD_V` in `client/audio.js` erhöhen.
