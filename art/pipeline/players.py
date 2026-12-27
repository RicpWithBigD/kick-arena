"""Bausteine der Spieler: Körperbauten und Gesichter. Frisuren stehen in hair.py (STYLES), Schuhe in boots.py (MODELS).

Wer im Spiel welche Bausteine trägt, steht in shared/roster.js. Reihenfolge von FACES, BUILDS, STYLES und MODELS nie ändern, Neues hinten anhängen.
shape: Mischung der Körper- und Gesichtsformen (Dateien *.target in art/source/human, '*-name' = links und rechts, '../crowd/name' = Ordner der Zuschauer)
"""
_legs = {'*-lowerleg-muscle-incr': .45, '*-upperleg-muscle-incr': .15, '*-lowerarm-muscle-incr': .2, 'neck-scale-horiz-incr': .25}
BODY = {'caucasian-male-young': 1, 'universal-male-young-maxmuscle-averageweight': .55, 'universal-male-young-averagemuscle-minweight': .3, 'torso-vshape-incr': .2, **_legs}

# Körperbauten: 0 ist der gemeinsame Grundkörper, die übrigen verschieben nur Punkte. Skelett, Kleidung und Bewegungen gelten für alle.
BUILDS = [
    ('normal', BODY),
    ('schlank', {'caucasian-male-young': 1, 'universal-male-young-maxmuscle-averageweight': .12, 'universal-male-young-averagemuscle-minweight': .95, **_legs, '*-lowerleg-muscle-incr': .15, '*-lowerarm-muscle-incr': 0}),
    ('kraeftig', {'caucasian-male-young': 1, 'universal-male-young-maxmuscle-averageweight': 1.15, '../crowd/universal-male-young-averagemuscle-maxweight': .16, 'torso-vshape-incr': .45, 'torso-muscle-pectoral-incr': .5, 'torso-muscle-dorsi-incr': .5, **_legs, '*-upperleg-muscle-incr': .8, '*-lowerarm-muscle-incr': .6}),
]

_lean = {'universal-male-young-maxmuscle-averageweight': .45, 'universal-male-young-averagemuscle-minweight': .4, 'neck-scale-horiz-incr': .25}
_thick = {'universal-male-young-maxmuscle-averageweight': .9, 'neck-scale-horiz-incr': .7}
LIGHT, LIGHT2, YOUNG, DARK = 'middleage_lightskinned_male_diffuse.png', 'middleage_lightskinned_male_diffuse2.png', 'young_lightskinned_male_diffuse2.png', 'middleage_darkskinned_male_diffuse.png'

# hair: natürliche Farbe für Brauen und Bart · beard: Bartschatten 0..1 · full: Bart aus Haarkarten (Länge in m) · freck: Sommersprossen
FACES = [
    # 0: kantiges Kinn, Dreitagebart
    {'name': 'mika', 'shape': {'caucasian-male-young': 1, **_lean, 'chin-width-incr': .35, 'chin-bones-incr': .45, 'chin-prominent-incr': .25, 'chin-cleft-incr': .25, '*-cheek-bones-incr': .35, '*-cheek-volume-decr': .35, 'head-rectangular': .35, 'nose-width2-decr': .2, 'nose-hump-incr': .15, 'nose-point-width-decr': .2, '*-eye-height2-decr': .15, 'head-age-incr': .06},
     'skin': LIGHT, 'tone': (.93, .90, .88), 'hair': (.085, .045, .022), 'beard': .75, 'brow': 'eyebrow001', 'iris': ((.13, .20, .26), (.33, .45, .50))},
    # 1: schmales Gesicht, hohe Wangenknochen
    {'name': 'kofi', 'shape': {'african-male-young': 1, **_lean, 'chin-bones-incr': .3, '*-cheek-bones-incr': .4, '*-cheek-volume-decr': .3, 'head-oval': .4, 'mouth-upperlip-volume-decr': .1},
     'skin': DARK, 'tone': (1.25, 1.18, 1.12), 'hair': (.010, .008, .007), 'beard': .35, 'brow': 'eyebrow003', 'browk': 1, 'blush': .3},
    # 2: weiches Kinn, glatte Haut
    {'name': 'ren', 'shape': {'asian-male-young': 1, **_lean, 'chin-bones-incr': .2, 'chin-width-incr': .15, '*-cheek-volume-decr': .25, 'nose-scale-vert-incr': .15},
     'skin': LIGHT2, 'tone': (.96, .92, .86), 'hair': (.014, .011, .010), 'beard': .10, 'brow': 'eyebrow001', 'browk': 1},
    # 3: eckiger Kopf, kräftiger Hals, dichter Bartschatten
    {'name': 'leon', 'shape': {'caucasian-male-young': .72, 'african-male-young': .28, **_thick, 'chin-triangle': .2, 'head-square': .35, '*-cheek-volume-decr': .2, 'nose-width3-incr': .15, 'mouth-lowerlip-volume-incr': .15},
     'skin': YOUNG, 'tone': (.80, .73, .66), 'hair': (.030, .018, .011), 'beard': .95, 'brow': 'eyebrow003'},
    # 4: sehr dunkle Haut, langes Gesicht, breite Nase
    {'name': 'idris', 'shape': {'african-male-young': 1.1, **_lean, 'head-rectangular': .5, 'chin-prominent-incr': .5, 'nose-width3-incr': .5, 'nose-flaring-incr': .5, 'mouth-lowerlip-volume-incr': .4, '*-cheek-volume-decr': .6, '*-cheek-bones-incr': .5},
     'skin': DARK, 'tone': (.72, .66, .66), 'hair': (.008, .007, .006), 'beard': .25, 'brow': 'eyebrow001', 'browk': 1, 'blush': .2},
    # 5: helle Haut, Sommersprossen, spitze Nase
    {'name': 'finn', 'shape': {'caucasian-male-young': 1, **_lean, 'universal-male-young-averagemuscle-minweight': .7, 'head-oval': .5, 'chin-triangle': .55, 'nose-point-up': .8, 'nose-width2-decr': .5, 'nose-width3-decr': .4, 'mouth-angles-up': .5, '*-cheek-volume-decr': .15},
     'skin': YOUNG, 'tone': (1.10, 1.03, 1.00), 'hair': (.230, .070, .020), 'beard': .18, 'brow': 'eyebrow001', 'browk': .8, 'blush': 1.7, 'freck': 1, 'iris': ((.10, .22, .14), (.36, .50, .30))},
    # 6: Höckernase, dichter Vollbart
    {'name': 'tariq', 'shape': {'caucasian-male-young': .8, 'african-male-young': .1, 'asian-male-young': .1, **_lean, 'nose-hump-incr': .9, 'nose-scale-vert-incr': .5, 'head-rectangular': .3, 'chin-width-incr': .3, '*-cheek-bones-incr': .5, '*-eye-height2-decr': .2},
     'skin': LIGHT, 'tone': (.66, .55, .47), 'hair': (.014, .010, .008), 'beard': 1, 'full': .011, 'brow': 'eyebrow003', 'browk': 1, 'browa': 2.2},
    # 7: braune Haut, volle Lippen, schmaler Kinnbart
    {'name': 'nilo', 'shape': {'caucasian-male-young': .45, 'asian-male-young': .30, 'african-male-young': .25, **_lean, 'mouth-scale-horiz-incr': .4, 'mouth-upperlip-volume-incr': .4, 'chin-bones-incr': .4, '*-cheek-volume-decr': .5, 'head-oval': .2},
     'skin': LIGHT2, 'tone': (.60, .48, .39), 'hair': (.020, .012, .008), 'beard': .45, 'brow': 'eyebrow001', 'browk': .9},
    # 8: helle Haut, runder kräftiger Kopf
    {'name': 'samu', 'shape': {'caucasian-male-young': 1, **_thick, 'head-square': .7, 'chin-width-incr': .7, 'nose-width3-incr': .55, 'nose-point-width-decr': -.2, 'mouth-scale-horiz-incr': .3, 'forehead-temple-decr': .3, '*-eye-scale-decr': .3},
     'skin': LIGHT, 'tone': (1.06, 1.0, .97), 'hair': (.160, .100, .050), 'beard': .30, 'brow': 'eyebrow001', 'browk': .7, 'blush': 1.4, 'iris': ((.08, .16, .30), (.30, .48, .66))},
    # 9: langer blonder Bart, tiefe Augen
    {'name': 'jaro', 'shape': {'caucasian-male-young': 1, **_thick, 'head-rectangular': .7, 'chin-prominent-incr': .4, 'chin-bones-incr': .5, 'nose-scale-vert-incr': .4, 'nose-width2-decr': .2, '*-eye-height2-decr': .4, 'head-age-incr': .12, '*-cheek-bones-incr': .5},
     'skin': LIGHT2, 'tone': (1.02, .97, .95), 'hair': (.200, .110, .042), 'beard': .8, 'full': .020, 'brow': 'eyebrow003', 'browk': .7, 'iris': ((.12, .22, .26), (.40, .56, .60))},
    # 10: junges Gesicht, breite Nase, glatt rasiert
    {'name': 'davi', 'shape': {'african-male-young': .65, 'caucasian-male-young': .35, **_lean, 'head-oval': .3, 'nose-flaring-incr': .4, 'mouth-upperlip-volume-incr': .5, 'mouth-angles-up': .4, 'chin-triangle': .3},
     'skin': DARK, 'tone': (2.35, 2.25, 2.15), 'hair': (.016, .010, .007), 'beard': .06, 'brow': 'eyebrow001', 'browk': 1, 'blush': .5, 'iris': ((.20, .11, .04), (.42, .26, .10))},
    # 11: der Älteste, Falten, kurzer grauer Bart
    {'name': 'omar', 'shape': {'african-male-young': .75, 'caucasian-male-young': .25, **_thick, 'head-age-incr': .55, 'head-square': .4, 'chin-width-incr': .4, 'nose-width3-incr': .5, 'forehead-nubian-decr': .4, '*-cheek-bones-incr': .3},
     'skin': DARK, 'tone': (1.55, 1.42, 1.32), 'hair': (.050, .045, .042), 'beard': .8, 'full': .007, 'brow': 'eyebrow003', 'browk': .5, 'blush': .3},
]
