"""Fußballschuhe nach eigenem Entwurf, aus den Maßen des Fußes gebaut.

Aufbau wie beim echten Schuh: Schaft (Ringe von der Sohlenkante bis zum gepolsterten Rand), Laufsohle mit Kante, Stollen, Schnürung.
Das Netz ist ein regelmäßiges Gitter. Alle Detailstufen sind Auszüge desselben Gitters, deshalb bleiben Kanten glatt und Bilder passen auf jede Stufe.
Eigene Formensprache von Kick Arena: ein gebrochener Kristall an der Außenseite. Keine Marken, keine fremden Zeichen.
Lokale Achsen: z von der Ferse (0) zur Spitze (Z), y nach oben ab Stollenspitze, x nach außen (linker Fuß). x = 0 ist die Fußachse.
"""
import numpy as np
import human as H
from human import step, unit

# Reihenfolge = Nummer im Spiel (shared/roster.js), Neues hinten anhängen.
# rim: Höhe des Rands hinten, an den Seiten, vorn (m) · laces: Schnürung · knit: Strick · flap: umgeschlagene Zunge · quilt: Steppnähte · fins: Rippen auf der Schussfläche
MODELS = {
    'splitter': dict(rim=(.089, .077, .101), laces=1),                       # flacher Schuh mit Schnürung und Kristall
    'strick': dict(rim=(.138, .133, .141), knit=1, fins=1),                  # hoher Strickschaft ohne Schnürung
    'klassik': dict(rim=(.087, .076, .100), laces=1, flap=1, quilt=1),       # Lederschuh mit umgeschlagener Zunge und Steppnähten
}
# Modelle aus dem Shop: Nummern laufen nach MODELS weiter, gebaut von build_gear.py mit eigenem Bild, damit die übrigen Texturen unverändert bleiben · strap: breiter Riegel über dem Spann · cage: Rippen auf dem Mittelfuß
EXTRA = {
    'riegel': dict(rim=(.090, .079, .104), laces=1, strap=1),
    'kaefig': dict(rim=(.124, .114, .130), knit=1, cage=1),
}
LIFT = .0115                                                                 # Stollenhöhe
NT, NV, NL = 192, 64, 8                                                      # Gitter: um den Fuß, Sohle bis Rand, Umschlag des Rands. Vielfache von 16
STEPS = (4, 8, 16)                                                           # Auszug je Detailstufe
UPPER, SOLE, STUD, LACE, STRAP = 0, 2, 3, 4, 6                                         # Bauteile
curve = lambda z, *p: np.interp(z, [a for a, _ in p], [b for _, b in p])


def soft(z, *p, r=.012):
    """Verlauf durch Stützpunkte, weich verrundet."""
    return sum(curve(z + d * r, *p) * w for d, w in ((-1.5, .1), (-1, .15), (-.5, .16), (0, .18), (.5, .16), (1, .15), (1.5, .1)))


arch = lambda z, Z: .0030 * np.exp(-((z - Z * .40) / (Z * .13)) ** 2) + .010 * np.clip((z - Z * .74) / (Z * .26), 0, 1) ** 2      # Sprengung: Gewölbe und Spitze heben sich ab
edge = lambda z, Z: .0048 + .0042 * step(z, Z * .30, Z * .06) + .0028 * step(z, Z * .86, Z * .99)                                # Höhe der Sohlenkante


def plan(z, Z):
    """Grundriss: Außen- und Innenrand (x) an der breitesten Stelle, aus den Maßen des Fußes."""
    s = z / Z * .287; k = lambda t, r, e: (1 - np.clip(1 - t / r, 0, 1) ** e) ** (1 / e); heel, toe = k(z, .034, 2.15), k(Z - z, .056, 2.1); far = z > Z / 2; cap = np.where(far, toe, heel); tip = np.where(far, -.0135, -.0085)
    out = soft(s, (.0, .0225), (.03, .0240), (.07, .0300), (.11, .0375), (.15, .0475), (.185, .0505), (.22, .0480), (.25, .0425), (.29, .034)); inn = soft(s, (.0, -.0390), (.03, -.0400), (.07, -.0395), (.11, -.0400), (.15, -.0455), (.19, -.0505), (.225, -.0495), (.255, -.0455), (.29, -.040))
    return tip + (out - tip) * cap, tip + (inn - tip) * cap, cap


def form(p, Z):
    """Glatte Grundform des Leistens als Funktion: innen negativ, außen positiv (etwa Meter)."""
    x, y, z = np.moveaxis(p, -1, 0); y = y - LIFT - arch(z, Z); lean = (.0085 * step(y, .040, .105) - .0025 * step(y, .030, .004)) * step(z, Z * .30, 0); zz = np.clip(z - lean, 1e-5, Z - 1e-5); o, i, cap = plan(zz, Z); c, w = (o + i) / 2, np.maximum((o - i) / 2, 1e-4); s = zz / Z * .287
    top = soft(s, (.0, .150), (.095, .150), (.125, .116), (.145, .0915), (.165, .0760), (.185, .0660), (.205, .0585), (.225, .0510), (.245, .0445), (.265, .0385), (.29, .0340)) * np.where(z > Z / 2, .30 + .70 * cap ** .85, 1); w = w * (1 - .055 * np.clip(1 - y / .012, 0, 1) ** 2)
    crown = (x - c) * step(s, .10, .15); top = top - .10 * crown * step(s, .27, .2)                         # Rist liegt zur Innenseite
    n = 2.25 + .25 * step(s, .12, .2); r = (np.abs((x - c) / w) ** n + np.abs(np.maximum(y, 0) / top) ** n + 1e-12) ** (1 / n); over = np.maximum(np.maximum(-(z - lean), z - Z), 0); return (r - 1) * np.minimum(w, top) * .8 + over


def grad(f, p, e=3e-4): return np.stack([f(p + d) - f(p - d) for d in np.eye(3) * e], -1) / (2 * e)


def project(f, p, n=6, cap=.006):
    for _ in range(n): v = f(p); g = grad(f, p); d = v[..., None] * g / np.maximum((g * g).sum(-1, keepdims=True), .05); l = np.linalg.norm(d, axis=-1, keepdims=True); p = p - d * np.minimum(1, cap / np.maximum(l, 1e-9))
    return p


def rim(model, a):
    """Höhe des Rands rund um den Knöchel. a: 0 hinten, pi vorn."""
    b, s, f = model['rim']; c = np.cos(a); return s + (b - s) * step(c, .0, 1.) + (f - s) * step(-c, .0, 1.)


def shard(x, y, z, Z, model={}):
    """Abstand zum Zeichen auf der Seite: ein gebrochener Kristall aus zwei Keilen, kein Streifenmuster."""
    def wedge(pts):
        d = -np.ones(np.broadcast(y, z).shape)
        for i in range(len(pts)): (a, b), (c, e) = pts[i], pts[(i + 1) % len(pts)]; l = np.hypot(c - a, e - b); d = np.maximum(d, ((z - a) * (e - b) - (y - b) * (c - a)) / l)
        return d
    if model.get('cage'): return np.ones(np.broadcast(y, z).shape)
    if model.get('knit'): return np.minimum(wedge([(Z * .20, .014), (Z * .50, .012), (Z * .32, .052)]), wedge([(Z * .43, .036), (Z * .53, .012), (Z * .72, .010)]))
    if model.get('flap'): return wedge([(Z * .30, .014), (Z * .47, .014), (Z * .43, .040)])
    return np.minimum(wedge([(Z * .22, .016), (Z * .47, .012), (Z * .40, .038)]), wedge([(Z * .425, .035), (Z * .495, .012), (Z * .63, .010)]))


# ---------- Merkmale auf dem Schaft ----------
def ribs(x, y, z, Z):
    """Käfig: Abstand zur nächsten Rippe. Schräge Bänder laufen von der Sohle zum Spann und kreuzen sich, oben und unten fasst sie ein Rand."""
    s = z / Z; k = np.full(np.broadcast(y, z).shape, 9.); lean = .55
    for c in (.30, .41, .52, .63): k = np.minimum(k, np.abs(z - Z * c - lean * (y - .012)) / np.hypot(1, lean))
    for c in (.47, .60, .73): k = np.minimum(k, np.abs(z - Z * c + .75 * (y - .012)) / np.hypot(1, .75))
    top = .062 - .10 * np.clip(s - .42, 0, 1); k = np.where(y > top, 9., k); k = np.minimum(k, np.where((s > .27) & (s < .735), np.abs(y - top), 9.)); return np.where((s > .255) & (s < .75), k, 9.)
SLOT = (.700, .445)                                                          # Schnürung: vorderes und hinteres Ende (Anteil der Länge)
mid = lambda z, Z: -.0060 - .003 * step(z, Z * .45, Z * .7)                   # Mittellinie der Schnürung, folgt dem Rist
half = lambda z, Z: .0105 + .0045 * np.clip((Z * SLOT[0] - z) / (Z * .2), 0, 1.3)
ROWS = [SLOT[0] - .022 - i * .040 for i in range(6)]


def slot(x, z, Z):
    """Abstand zum Rand der Schnüröffnung (innen negativ)."""
    return np.maximum(np.abs(x - mid(z, Z)) - half(z, Z), z - Z * SLOT[0])


def relief(p, h, v, Z, model):
    """Feine Höhen auf dem Schaft in Metern: Nähte, Polster, Schnüröffnung, Struktur. h: Höhe über der Sohle, v: 0 Sohle, 1 Rand."""
    x, y, z = np.moveaxis(p, -1, 0); d = np.zeros(x.shape); line = lambda q, w=.0011: step(np.abs(q), w, w * .25); top = step(h, .030, .040); fore = step(z, Z * .56, Z * .62) * (step(slot(x, z, Z), .010, .013) if model.get('laces') else 1)
    d += .0011 * np.sin(np.pi * np.clip((v - .84) / .16, 0, 1)) * (0 if model.get('knit') else 1)                                      # gepolsterter Rand
    d -= .0009 * line(np.abs(shard(x, h, z, Z, model)), .0014) * (np.abs(x + .004) > .012) * step(h, .008, .011); d += .0006 * step(shard(x, h, z, Z, model), .0006, -.0008) * (np.abs(x + .004) > .012) * step(h, .008, .011)
    cup = h - (.046 + .30 * np.clip(.050 - z, 0, .05)); cz = z - (Z * .235 - .28 * (h - .03)); q = np.maximum(cup, cz); d += .0008 * step(q, .0008, -.0012); d -= .0006 * line(q + .0032, .0008)                            # Fersenkappe mit Naht
    if model.get('laces'): s = slot(x, z, Z); d -= .0016 * step(s, .0006, -.0012) * top; d += .0007 * step(np.abs(s - .0050), .0048, .0030) * top; d -= .0005 * line(s - .0088, .0008) * top      # Öffnung, Ösenleiste
    if model.get('cage'): r = ribs(x, h, z, Z); d += .0017 * step(r, .0034, .0020) * step(h, .004, .008); w = np.sin((z + x) / .0036 * np.pi) * np.sin((z - x) / .0036 * np.pi); d += .00020 * np.abs(w) * step(z, Z * .97, Z * .92)
    if model.get('fins'): r = np.abs(((z - .55 * np.abs(x + .006)) / .0085) % 1 - .5) * 2; d += .0007 * step(r, .62, .30) * fore * step(z, Z * .93, Z * .87) * step(h, .012, .020)
    elif not model.get('quilt'): a, b = np.sin((z + x) / .0042 * np.pi), np.sin((z - x) / .0042 * np.pi); d += .00022 * np.abs(a * b) * fore * step(z, Z * .97, Z * .92) * step(h, .010, .016)
    if model.get('quilt'): g = np.minimum(np.abs((z / .0135) % 1 - .5) * .0135, np.abs(((x + .006) / .0150 + .5) % 1 - .5) * .0150); d -= .0010 * step(g, .0016, .0002) * step(z, Z * .60, Z * .63) * step(z, Z * .90, Z * .87) * step(h, .018, .026); d -= .0009 * line(z - Z * .905)
    if model.get('knit'): k = step(h, .040, .050) * step(z, Z * .66, Z * .56); d += .00030 * np.sin(np.arctan2(x + .006, z - .06) * 74) * k; d -= .0010 * line(v - .93, .012)
    return d


def grid(Z, model):
    """Punkte des Schafts, (NV + 1, NT): Zeilen von der Sohle zum Rand, Spalten von der Ferse außen herum zur Spitze und innen zurück."""
    k = np.arange(NT); a = k / NT * 2 * np.pi; f = lambda p: form(p, Z); s = (1 - np.cos(a)) / 2; z = Z * (.84 * s + .16 * (np.where(k <= NT / 2, k, NT - k) / (NT / 2))); z = np.clip(z, 2e-5, Z - 2e-5); y = LIFT + arch(z, Z) + edge(z, Z); o, i, _ = plan(z, Z); x = np.where(k <= NT / 2, o, i); x[0], x[NT // 2] = -.0085, -.0135; low = project(f, np.stack([x, y, z], 1)); low[:, 1] = y
    c = np.array([-.0055, .058]); r = np.zeros(NT); yr = rim(model, a); d = np.stack([np.sin(a), -np.cos(a)], 1); t = np.linspace(.01, .13, 500)
    for j in range(NT): q = np.stack([c[0] + d[j, 0] * t, np.full(500, yr[j]), c[1] + d[j, 1] * t], 1); v = f(q); r[j] = t[np.argmax(v > 0)] if (v > 0).any() else .055
    for _ in range(6): r = (np.roll(r, 1) + 2 * r + np.roll(r, -1)) / 4
    high = np.stack([c[0] + d[:, 0] * r, yr, c[1] + d[:, 1] * r], 1); v = np.linspace(0, 1, NV + 1)[:, None, None]; b = np.sin(np.pi * v); front = step(-np.cos(a), -.2, .7)[None, :, None]; out = np.stack([d[:, 0], 0 * a, d[:, 1]], 1)[None]
    P = low * (1 - v) + high * v + b * (np.array([0, .040, 0]) * front + out * .012 * (1 - front)); P = project(f, P, 12)
    for n in range(260):                                                      # gleichmäßig verteilen, dabei auf der Form bleiben
        Q = P.copy(); m = (P[:-2] + P[2:]) * .25 + (np.roll(P, 1, 1) + np.roll(P, -1, 1))[1:-1] * .25; Q[1:-1] = P[1:-1] * .3 + m * .7; P = project(f, Q, 1 if n < 255 else 6); P[0], P[-1] = low, high
    return P, a


def grid_normals(P):
    """Normalen eines rundum geschlossenen Gitters, nach außen."""
    du = np.roll(P, -1, 1) - np.roll(P, 1, 1); dv = np.gradient(P, axis=0); return unit(np.cross(dv, du))


def quads(rows, cols, stride=1, wrap=None):
    """Dreiecke eines Gitters mit Auszug. wrap: Spalten schließen sich nach so vielen Punkten."""
    r = np.arange(0, rows + 1, stride); c = np.arange(0, cols + 1, stride); R, C = np.meshgrid(np.arange(len(r) - 1), np.arange(len(c) - 1), indexing='ij'); R, C = R.ravel(), C.ravel(); q = [(r[R], c[C]), (r[R], c[C + 1]), (r[R + 1], c[C + 1]), (r[R + 1], c[C])]; return np.stack([np.stack(x, 1) for x in q], 1)      # (n, 4, [Zeile, Spalte])


def build(B, log=print, model={}, sock=None):
    """Linker Schuh am Fuß des Körpers. sock(p) -> (Abstand, Normale, Gewichte) zum Stutzen. Liefert das feine Netz und die Detailstufen."""
    J = B.J; m = np.zeros(len(B.v), bool); m[H.USED] = (H.WEI[H.USED][:, [H.BI['footL'], H.BI['toeL']]].sum(1) > .5); ft = B.v[m]; heel = ft[(ft[:, 2] < np.percentile(ft[:, 2], 22)) & (ft[:, 1] < .06)].mean(0); far = ft[ft[:, 2] > np.percentile(ft[:, 2], 72)].mean(0); a0 = heel * [1, 0, 1]; d = unit(np.array([far[0] - heel[0], 0, far[2] - heel[2]])); r = np.array([d[2], 0, -d[0]])
    along = (ft - a0) @ d; z0 = along.min() - .0065; Z = along.max() + .0095 - z0; world = lambda p: a0 + p[..., [0]] * r + p[..., [1]] * [0, 1., 0] + (p[..., [2]] + z0) * d; local = lambda q: np.stack([(q - a0) @ r, q[..., 1], (q - a0) @ d - z0], -1)
    P, a = grid(Z, model); W = world(P); v = np.linspace(0, 1, NV + 1)[:, None]
    # ---- Der Rand folgt dem Stutzen: rundum gleicher Abstand ----
    T = P[-1]; c0 = np.array([-.0055, 0, .058]); g = unit((T - c0) * [1, 0, 1]); t = np.linspace(.015, .10, 86)[:, None, None]; e = np.nan_to_num(sock(world(c0 + T * [0, 1, 0] + t * g))[0], nan=-1) > 0; r1 = .015 + .001 * np.argmax(e, 0); r1 = np.median([np.roll(r1, i) for i in range(-4, 5)], 0)
    F = np.fft.rfft(r1); F[9:] = 0; r1 = np.maximum(np.fft.irfft(F, NT), 0); r1 = r1 + .0026; W = W + (world(c0 + T * [0, 1, 0] + g * r1[:, None]) - W[-1]) * step(v, .35, 1.)[..., None]
    # ---- An Fuß und Stutzen anpassen: nirgends enger als der Fuß, am Rand liegt der Schuh am Stutzen an ----
    t = np.concatenate([H.QUADS[:, [0, 1, 2]], H.QUADS[:, [0, 2, 3]]]); near_ft = t[(B.v[t][:, :, 1].max(1) < .24) & (B.v[t][:, :, 0].min(1) > 0)]; foot = surface(H.smooth(B.v, H.QUADS, 2), near_ft); tight = 0
    for _ in range(3):
        n = grid_normals(W); e, _n = foot(W); need = np.nan_to_num(np.maximum(.0042 - e, 0)); s, sn, sw = sock(W); lim = .0026 + .0012 * v; k = step(W[..., 1], .062, .078); need = np.maximum(need, np.nan_to_num(np.maximum(lim - s, 0)) * k); 
        wide = np.max([np.roll(need, i, 1) for i in range(-5, 6)], 0); g = np.exp(-(np.arange(-14, 15) / 6.) ** 2); g /= g.sum(); blur = lambda A: sum(np.roll(A, i - 14, 1) * x for i, x in enumerate(g)); need = blur(wide); tight = max(tight, float(need.max()))      # weit gezogen: kein Zacken am Rand
        for _ in range(5): need[1:-1] = need[1:-1] * .4 + (need[:-2] + need[2:]) * .15 + (np.roll(need, 1, 1) + np.roll(need, -1, 1))[1:-1] * .15; need[-1] = need[-1] * .5 + (np.roll(need[-1], 1) + np.roll(need[-1], -1)) * .25
        need[0] = 0; need = need * (1 - step(v, .88, 1.)); W = W + n * need[..., None]
    n = grid_normals(W); up = np.array([0, 1., 0]); top = W[-1]; along_ = unit(np.roll(top, -3, 0) - np.roll(top, 3, 0)); o = unit(top - top.mean(0) - up * (top - top.mean(0))[:, [1]]); o = unit(sum(np.roll(o, i, 0) for i in range(-6, 7))); o = unit(o - along_ * (o * along_).sum(1, keepdims=True)); rise = np.cross(along_, o); rise = rise * np.sign(rise[:, [1]]); prof = np.array([(.0007, .0010), (.0004, .0022), (-.0006, .0028), (-.0017, .0021), (-.0023, .0004), (-.0025, -.0030), (-.0026, -.0070), (-.0027, -.0120)])      # Umschlag des Rands: nach außen, nach oben
    lip = np.stack([top + o * x + rise * y for x, y in prof]); G = np.concatenate([W, lip]); L = local(G); h = L[..., 1] - LIFT - arch(L[..., 2], Z); vv = np.concatenate([np.repeat(v, NT, 1), np.full((NL, NT), 1.02)]); N = grid_normals(G)
    s, sn, sw = sock(G); k = step(h, .045, .080)[..., None]; ball = (J['toeL'] - a0) @ d - z0; toe = step(L[..., 2], ball - .030, ball + .030); w = np.zeros((*G.shape[:2], len(H.BONES))); w[..., H.BI['toeL']] = toe; w[..., H.BI['footL']] = 1 - toe; w = w * (1 - k) + sw * k; w[NV:] = w[NV]
    fine = G + N * (relief(L, h, vv, Z, model) * (vv <= 1))[..., None]; Nf = grid_normals(fine); parts = [dict(kind=UPPER, P=G, F=fine, n=N, nf=Nf, w=w, h=h)]
    # ---- Laufsohle: Kante und Unterseite ----
    q = L[0]; y0 = LIFT + arch(q[:, 2], Z); side = unit(local(world(q) + n[0]) - q); side = unit(side * [1, 0, 1]); rows = [q + side * -.0012 + [0, .0010, 0], q + side * .0011 + [0, .0004, 0], q + side * .0013 - np.stack([0 * y0, (q[:, 1] - y0) * .55, 0 * y0], 1), np.stack([q[:, 0], y0 + .0009, q[:, 2]], 1) + side * .0006, np.stack([q[:, 0], y0, q[:, 2]], 1) - side * .0016]; S = np.stack(rows)
    m_ = NT // 2; cross = 16; A_ = S[-1][np.arange(0, m_ + 1)]; Bt = S[-1][(-np.arange(0, m_ + 1)) % NT]; u = np.linspace(0, 1, cross + 1)[:, None, None]; bot = A_ * (1 - u) + Bt * u; bot[..., 1] = LIFT + arch(bot[..., 2], Z); x_, z_ = bot[..., 0], bot[..., 2]
    ridge = .0010 * step(np.abs(np.abs(x_ - (plan(z_, Z)[0] + plan(z_, Z)[1]) / 2) - .011), .0035, .0015) * step(z_, Z * .14, Z * .22) * step(z_, Z * .66, Z * .58) + .0005 * step(np.abs(((z_ + np.abs(x_)) / .011) % 1 - .5) * 2, .5, .8) * step(z_, Z * .56, Z * .62); parts += [dict(kind=SOLE, rows=world(S), loc=S, y0=y0, side=side), dict(kind=SOLE, flat=world(bot), fine=world(bot - ridge[..., None] * up), loc=bot)]
    log('Schuh', 'Länge %.3f' % Z, 'geweitet um %.1f mm' % (tight * 1000)); return assemble(parts, a, Z, model, world, local, ball)


def surface(p, t):
    """Abstand mit Vorzeichen zu einem Netz und Normale dort. Neben einem offenen Rand gibt es keinen Abstand (nan)."""
    from mathutils.bvhtree import BVHTree
    tr = BVHTree.FromPolygons(p.tolist(), t.tolist()); nn = H.normals(p, t)
    def f(q):
        s = q.shape[:-1]; r = [tr.find_nearest(x) for x in q.reshape(-1, 3).tolist()]; c = np.array([list(x[0]) for x in r]); i = np.array([x[2] for x in r]); b = 1 / (np.linalg.norm(p[t[i]] - c[:, None], axis=2) + 1e-4); b /= b.sum(1, keepdims=True); n = unit((nn[t[i]] * b[..., None]).sum(1)); g = q.reshape(-1, 3) - c; e = (g * n).sum(1); return np.where(np.linalg.norm(g - e[:, None] * n, axis=1) > .003 + .5 * np.abs(e), np.nan, e).reshape(s), n.reshape(*s, 3)
    return f


STUDS = [(-.0295, .030, .0, 1), (.0120, .029, .0, 1), (-.0300, .068, .0, 1), (.0190, .067, .0, 1), (-.0345, .585, .25, 0), (.0350, .570, -.25, 0), (-.0385, .715, .35, 0), (.0365, .700, -.35, 0), (-.0300, .845, .5, 0), (.0110, .850, -.5, 0), (-.0010, .640, 0, 2)]      # x, z (bis .07 in m, sonst Anteil), Drehung, Art


def assemble(parts, a, Z, model, world, local, ball):
    """Bauteile zu einem Netz je Stufe zusammensetzen. Stufe -1 ist das feine Netz zum Backen."""
    up = parts[0]; rowsN = NV + NL
    def level(s, fine=False):
        P_, T_, U_, N_, W_, K_, R_, o = [], [], [], [], [], [], [], 0
        def put(p, t, uv, n, w, kind, reg):
            nonlocal o; P_.append(p); T_.append(t + o); U_.append(uv); N_.append(n); W_.append(w); K_.append(np.full(len(t), kind)); R_.append(np.broadcast_to(reg, len(t))); o += len(p)
        def rigid(p):                                                         # Sohle, Stollen: Fuß und Zehen wie der Schaft darüber
            w = np.zeros((len(p), len(H.BONES))); t = step(local(p)[:, 2], ball - .030, ball + .030); w[:, H.BI['toeL']] = t; w[:, H.BI['footL']] = 1 - t; return w
        def sheet(P, N, w, uv, kind, reg, s, flip=False, sr=None):
            """Gitter (Zeilen, Spalten) als Netz; Punkte, die niemand braucht, fallen weg."""
            R, C = P.shape[:2]; sr = sr or s; r = sorted({*range(0, R - 1, sr), R - 1}); c = sorted({*range(0, C - 1, s), C - 1}); ix = np.arange(len(r) * len(c)).reshape(len(r), len(c)); q = np.stack([ix[:-1, :-1], ix[:-1, 1:], ix[1:, 1:], ix[1:, :-1]], -1).reshape(-1, 4); q = q[:, ::-1] if flip else q; t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); g = lambda A: A[np.ix_(r, c)].reshape(-1, A.shape[-1]); u = g(uv)[t]; rr = reg(g) if callable(reg) else reg; put(g(P), t, u, g(N), g(w), kind, rr[t].min(1) if np.ndim(rr) else rr)
        close = lambda A: np.concatenate([A, A[:, :1]], 1)
        UV = up['uv']; L = local(up['P']); knit = (step(up['h'], .044, .046) * step(L[..., 2], Z * .60, Z * .56) > .5) if model.get('knit') else np.zeros(up['h'].shape, bool); knit[NV + 1:] = True; reg = lambda g: np.where(g(close(knit[..., None].astype(float)))[:, 0] > .5, 3.75, 4.)
        sheet(close(up['F'] if fine else up['P']), close(up['nf'] if fine else up['n']), close(up['w']), UV, UPPER, reg, s)
        # Sohle
        S = parts[1]; R = S['rows']; k = np.arange(0, NT, s); nn = unit(np.cross(np.gradient(R, axis=0), np.roll(R, -1, 1) - np.roll(R, 1, 1))); nn = np.where((nn * (world(S['loc'] + S['side']) - R)).sum(-1, keepdims=True).mean() < 0, -nn, nn); l = S['loc']; out = np.array([.0085, .0072, .0045, .0012, 0])[:, None]; uv = np.stack([-(l[..., 0] + S['side'][:, 0] * out), l[..., 2] + S['side'][:, 2] * out], -1); wS = np.stack([up['w'][0]] * len(R))
        if s < 16: sheet(close(R), close(nn), close(wS), close(uv), SOLE, 4.25, s, flip=True, sr=1 if s < 8 else 2)
        F = parts[2]; b = F['fine'] if fine else F['flat']; nb = unit(np.cross(np.gradient(b, axis=0), np.gradient(b, axis=1))); nb = nb * -np.sign(nb[..., [1]].mean()); lb = F['loc']; sheet(b, nb, rigid(b.reshape(-1, 3)).reshape(*b.shape[:2], -1), np.stack([-lb[..., 0], lb[..., 2]], -1), SOLE, 4.25, s, flip=False, sr=1 if fine else 4 if s < 8 else 8)
        # Stollen: Klingen vorn, Kegel an der Ferse
        if s < 16:
            m = 8 if s < 8 else 4
            for sx, sz, turn, art in STUDS:
                z = sz if sz < .1 else sz * Z; an = np.arange(m) / m * 2 * np.pi + (np.pi / m if m == 4 else 0); ca, sa = np.cos(turn), np.sin(turn); rx, rz = ((.0062, .0066), (.0066, .0066), (.0040, .0040))[art] if art else (.0046, .0085); y0 = LIFT + arch(np.array(z), Z); ln = LIFT * (.8 if art == 2 else 1); sup = lambda c_: np.sign(c_) * np.abs(c_) ** .8; prof = ((1.28, .0008), (1.0, -.0022), (.74, -ln + .0012), (.60, -ln)) if m == 8 else ((1.2, .0008), (.70, -ln)); ring = np.stack([np.stack([sx + sup(np.cos(an)) * rx * f * ca - sup(np.sin(an)) * rz * f * sa, np.full(m, y0 + y), z + sup(np.cos(an)) * rx * f * sa + sup(np.sin(an)) * rz * f * ca], 1) for f, y in prof])
                p = np.concatenate([ring.reshape(-1, 3), [[sx, y0 - ln - .0002, z]]]); t = []; R_n = len(prof)
                for i in range(R_n - 1):
                    for j in range(m): q = (i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j); t += [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]
                t += [[(R_n - 1) * m + j, (R_n - 1) * m + (j + 1) % m, R_n * m] for j in range(m)]; t = np.array(t); nr = H.normals(world(p), t); c = world(np.array([[sx, y0, z]])); sg = np.sign((nr[:m] * (world(p)[:m] - c)).sum()); t = t if sg > 0 else t[:, ::-1]; nr = nr * sg; rad = np.concatenate([np.repeat([.0135, .0110, .0055, .0040][:R_n] if m == 8 else [.0135, .0040], m), [0]]); aa = np.concatenate([np.tile(an, R_n), [0]]); uv = np.stack([np.cos(aa) * rad, np.sin(aa) * rad], 1); put(world(p), t, uv[t], nr, rigid(world(p)), STUD, 4.25)
        # Schnürung und umgeschlagene Zunge
        if s < 8 and model.get('laces'):
            at = up['near']
            for i, zf in enumerate(ROWS):
                if i > (3 if model.get('flap') else 2 if model.get('strap') else 4): continue
                for cross_ in (0, 1):
                    zc = zf * Z; zn = (ROWS[i + 1] * Z if i + 1 < len(ROWS) else zc - .002) if i else zc; if_ = 1 if cross_ else -1
                    if i == 0 and cross_: continue
                    u = np.linspace(-1, 1, 7); g = half(zc, Z) + .0042; zz = zc + (zn - zc) * .0 + (.0030 if i else 0) * u * if_; xx = mid(zc, Z) + u * g; c_, nn_ = at(xx, zz); lift = .0014 + (.0010 if cross_ else 0) * np.cos(u * np.pi / 2) - .0022 * (np.abs(u) > .98); tan = unit(np.gradient(c_, axis=0)); sd = unit(np.cross(nn_, tan)); wd = .0031; cs = np.array([(-1, 0), (-.45, 1), (.45, 1), (1, 0)]); p = np.stack([c_ + sd * wd * x + nn_ * (lift[:, None] * .3 + .0013 * y) for x, y in cs]); nl = np.stack([unit(nn_ * (.6 + .4 * y) + sd * x * .8) for x, y in cs]); uv = np.stack(np.broadcast_arrays((np.arange(4) / 3 * .0075)[:, None], (u * .5 + .5)[None] * .036), -1); wl = rigid(p.reshape(-1, 3)).reshape(4, 7, -1); sheet(p, nl, wl, uv, LACE, 3.75, 1, flip=False)
            if model.get('strap'):                                            # Riegel: Querschnitte über den Spann, außen und innen bis kurz über die Sohle
                from mathutils.bvhtree import BVHTree
                W = up['P'][:NV + 1]; ix = np.arange((NV + 1) * NT).reshape(NV + 1, NT); jx = np.roll(ix, -1, 1); q = np.stack([ix[:-1], jx[:-1], jx[1:], ix[1:]], -1).reshape(-1, 4); tr = BVHTree.FromPolygons(local(W).reshape(-1, 3).tolist(), q.tolist()); fi, cz = np.linspace(-.30, np.pi + .30, 21), np.linspace(-1, 1, 7); lift = .0030 * (1 - np.abs(cz) ** 6) - .0006; p = np.zeros((21, 7, 3)); n0 = np.zeros((21, 7, 3))
                for a, f_ in enumerate(fi):
                    for b, c_ in enumerate(cz):
                        zz = Z * (.500 - .030 * np.sin(np.clip(f_, 0, np.pi))) + c_ * .0165; o0 = np.array([-.006, .046, zz]); dr = np.array([np.cos(f_), np.sin(f_), 0]); h_, nn_, _i, _d = tr.ray_cast((o0 + dr * .12).tolist(), (-dr).tolist()); p[a, b] = np.array(h_) if h_ is not None else o0 + dr * .04; n0[a, b] = dr
                for _ in range(2): p[1:-1] = p[1:-1] * .5 + (p[:-2] + p[2:]) * .25; p[:, 1:-1] = p[:, 1:-1] * .5 + (p[:, :-2] + p[:, 2:]) * .25
                ns = unit(np.cross(np.gradient(p, axis=0), np.gradient(p, axis=1))); ns = ns * np.sign((ns * n0).sum()); p = p + ns * (lift + .0012)[None, :, None] * np.interp(np.arange(21), [0, 1, 19, 20], [.2, 1, 1, .2])[:, None, None]; arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p[:, 3], axis=0), axis=1))]); uv = np.stack(np.broadcast_arrays(arc[:, None], (cz * .0175)[None]), -1); pw_ = world(p); nw_ = unit(world(p + ns) - pw_); sheet(pw_, nw_, rigid(pw_.reshape(-1, 3)).reshape(21, 7, -1), uv, STRAP, 4., 1 if s < 8 else 2)
            if model.get('flap'):
                u, vq = np.meshgrid(np.linspace(-1, 1, 9), np.linspace(0, 1, 6), indexing='ij'); zz = Z * (.445 + .110 * vq); wd = (.0190 - .0015 * vq) * np.sqrt(np.clip(1 - .35 * vq ** 6, 0, 1)); c_, nn_ = at((mid(zz, Z) + u * wd).ravel(), (zz - .004 * vq ** 3 * u * u).ravel()); lift = (.0050 - .0032 * np.abs(u) ** 3 - .0022 * vq ** 4).ravel(); p = (c_ + nn_ * lift[:, None]).reshape(9, 6, 3); nf_ = unit(np.cross(np.gradient(p, axis=0), np.gradient(p, axis=1))); nf_ = nf_ * np.sign((nf_.reshape(-1, 3) * nn_).sum()); sheet(p, nf_, rigid(p.reshape(-1, 3)).reshape(9, 6, -1), np.stack([-u * .019, vq * .03], -1), LACE + 1, 4., 1, flip=False)
        t = np.concatenate(T_); p = np.concatenate(P_); n = np.concatenate(N_); fn = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); bad = (fn * n[t].mean(1)).sum(1) < 0; uv = np.concatenate(U_).copy(); t[bad] = t[bad][:, ::-1]; uv[bad] = uv[bad][:, ::-1]; l = local(p); return dict(p=p, t=t, uv=uv, n=n, w=np.concatenate(W_), lab=np.concatenate(K_), reg=np.concatenate(R_), loc=np.concatenate([l, (l[:, 1] - LIFT - arch(l[:, 2], Z))[:, None]], 1))
    # Abwicklung des Schafts: an der Ferse aufgeschnitten, flach gelegt und von oben gesehen ausgerichtet
    import kit
    R, C = up['P'].shape[:2]; st = 4; r = np.arange(0, R, st); c = np.arange(0, C, st); g = up['P'][np.ix_(r, c)]; ix = np.arange(len(r) * len(c)).reshape(len(r), len(c)); jx = np.roll(ix, -1, 1); q = np.stack([ix[:-1], jx[:-1], jx[1:], ix[1:]], -1).reshape(-1, 4); t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); seam = np.stack([ix[:-1, 0], ix[1:, 0]], 1); uv, _ = kit.flatten(g.reshape(-1, 3), t, seam, lambda k: np.stack([-k[:, 0], k[:, 2]], 1)); m = len(c); UV = np.zeros((len(r), m + 1, 2)); cell = np.arange(len(q))
    for (a_, b_), (dr, dc) in (((0, 0), (0, 0)), ((0, 1), (0, 1)), ((0, 2), (1, 1)), ((1, 2), (1, 0))): UV[cell // m + dr, cell % m + dc] = uv[cell + a_ * len(q), b_]
    from numpy import interp; full = np.zeros((R, C + 1, 2)); tmp = np.stack([[interp(np.arange(C + 1), np.arange(m + 1) * st, UV[i, :, k]) for k in (0, 1)] for i in range(len(r))]); full = np.stack([[interp(np.arange(R), r, tmp[:, k, j]) for k in (0, 1)] for j in range(C + 1)]).transpose(2, 0, 1); up['uv'] = full
    LL = local(up['P'][:NV + 1]); flat = LL[..., [0, 2]].reshape(-1, 2); hi_ = (LL[..., 1] > .035).ravel(); flat, idx = flat[hi_], np.nonzero(hi_)[0]; pw, nw = up['P'][:NV + 1].reshape(-1, 3), up['n'][:NV + 1].reshape(-1, 3)
    def nearest(x, z):
        d2 = (flat[None, :, 0] - np.asarray(x)[:, None]) ** 2 + (flat[None, :, 1] - np.asarray(z)[:, None]) ** 2; j = np.argsort(d2, 1)[:, :6]; w = 1 / (np.take_along_axis(d2, j, 1) + 1e-7); w /= w.sum(1, keepdims=True); return (pw[idx[j]] * w[..., None]).sum(1), unit((nw[idx[j]] * w[..., None]).sum(1))
    up['near'] = nearest; hi = level(1, True); lods = [level(s) for s in STEPS]; return dict(**hi, Z=Z, model=model, lods=lods, ground=float(hi['p'][:, 1].min()))


def paint(loc, Z, part, model={}):
    """Farbanteile je Bildpunkt: (Akzent, hell). loc: lokale Lage (x, y, z, Höhe über Sohle), part: Bauteil."""
    x, z, y = loc[..., 0], loc[..., 2], loc[..., 3]; up = part == UPPER; ac = np.zeros(x.shape); li = np.zeros(x.shape); side = np.abs(x + .004) > .012
    ac += side * step(shard(x, y, z, Z, model), .0002, -.0006) * up; cup = np.maximum(y - (.046 + .30 * np.clip(.050 - z, 0, .05)), z - (Z * .235 - .28 * (y - .03))); ac = np.maximum(ac, step(cup, .0004, -.0004) * up * (0 if model.get('flap') else 1))
    if model.get('laces'): s = slot(x, z, Z); on = up * (y > .03); ac = np.maximum(ac, step(s, .0004, -.0004) * on * .75); eye = np.zeros(x.shape); [np.maximum(eye, step(np.hypot(np.abs(x - mid(z, Z)) - half(z, Z) - .0042, z - r * Z), .0024, .0018), out=eye) for r in ROWS]; ac = ac * (1 - eye * on) + eye * on * .9
    if model.get('cage'): ac = np.maximum(ac, up * step(ribs(x, y, z, Z), .0030, .0024) * (y > .004))
    elif model.get('knit'): ac = np.maximum(ac, up * step(y, .044 + .0 * z, .0455) * step(z, Z * .60 + .002, Z * .60 - .002))
    if model.get('quilt'): ac = np.maximum(ac, up * step(z, Z * .925, Z * .930) * 0)
    if model.get('strap'): b = part == STRAP; ac = np.where(b, 1., ac)
    ac = np.where(part == LACE + 1, .0, ac); lace = part == LACE; li = np.where(lace, 1., li); ac = np.where(lace, 0, ac); sole = part == SOLE; stud = part == STUD
    ac = np.where(sole, 1. - .55 * step(np.abs(((z + np.abs(x)) / .011) % 1 - .5) * 2, .5, .8) * step(z, Z * .56, Z * .62) * (y < .0006), ac); ac = np.where(stud, 1, ac); li = np.where(stud, step(loc[..., 1], .0055, .0045) * .85, li); return np.clip(ac, 0, 1), np.clip(li, 0, 1)
