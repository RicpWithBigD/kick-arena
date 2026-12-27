"""Alle Spieler von Kick Arena. Ein neuer Spieler ist ein neuer Eintrag in CHARS, danach art/build.ps1 aufrufen.

BODY gilt für alle: gemeinsamer Körper, gemeinsames Skelett, gemeinsame Kleidung und Bewegungen.
shape: Mischung der Gesichtsformen (Dateien *.target in art/source/human, '*-name' = links und rechts)
"""
BODY = {'caucasian-male-young': 1, 'universal-male-young-maxmuscle-averageweight': .55, 'universal-male-young-averagemuscle-minweight': .3, 'torso-vshape-incr': .2, '*-lowerleg-muscle-incr': .45, '*-upperleg-muscle-incr': .15, '*-lowerarm-muscle-incr': .2, 'neck-scale-horiz-incr': .25}
_lean = {'universal-male-young-maxmuscle-averageweight': .45, 'universal-male-young-averagemuscle-minweight': .4, 'neck-scale-horiz-incr': .25}

CHARS = [
    # 0: Referenzspieler, kantiges Kinn, Dreitagebart, Seitenscheitel
    {'name': 'mika', 'shape': {'caucasian-male-young': 1, **_lean, 'chin-width-incr': .35, 'chin-bones-incr': .45, 'chin-prominent-incr': .25, 'chin-cleft-incr': .25, '*-cheek-bones-incr': .35, '*-cheek-volume-decr': .35, 'head-rectangular': .35, 'nose-width2-decr': .2, 'nose-hump-incr': .15, 'nose-point-width-decr': .2, '*-eye-height2-decr': .15, 'head-age-incr': .06},
     'skin': 'middleage_lightskinned_male_diffuse.png', 'tone': (.93, .90, .88), 'hair': (.085, .045, .022), 'beard': .75, 'brow': 'eyebrow001', 'iris': ((.13, .20, .26), (.33, .45, .50)), 'style': 'scheitel'},
    # 1: kurze Locken, schmales Gesicht
    {'name': 'kofi', 'shape': {'african-male-young': 1, **_lean, 'chin-bones-incr': .3, '*-cheek-bones-incr': .4, '*-cheek-volume-decr': .3, 'head-oval': .4, 'mouth-upperlip-volume-decr': .1},
     'skin': 'middleage_darkskinned_male_diffuse.png', 'tone': (1.25, 1.18, 1.12), 'hair': (.010, .008, .007), 'beard': .55, 'brow': 'eyebrow003', 'browk': 1, 'blush': .3, 'style': 'locken'},
    # 2: glattes schwarzes Haar, nach vorn getragen
    {'name': 'ren', 'shape': {'asian-male-young': 1, **_lean, 'chin-bones-incr': .2, 'chin-width-incr': .15, '*-cheek-volume-decr': .25, 'nose-scale-vert-incr': .15},
     'skin': 'middleage_lightskinned_male_diffuse2.png', 'tone': (.96, .92, .86), 'hair': (.014, .011, .010), 'beard': .12, 'brow': 'eyebrow001', 'browk': 1, 'style': 'fransen'},
    # 3: dunkelblond, kurz und stachelig, Vollbartschatten
    {'name': 'leon', 'shape': {'caucasian-male-young': .72, 'african-male-young': .28, **_lean, 'chin-triangle': .2, 'head-square': .25, '*-cheek-volume-decr': .2, 'nose-width3-incr': .15, 'mouth-lowerlip-volume-incr': .15},
     'skin': 'young_lightskinned_male_diffuse2.png', 'tone': (.80, .73, .66), 'hair': (.030, .018, .011), 'beard': .95, 'brow': 'eyebrow003', 'style': 'kurz'},
]
