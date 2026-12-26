"""Rechnet für jeden Punkt der Spielermodelle aus, wie viel Umgebungslicht ankommt (Achseln, Schritt, unter Saum und Kinn ist es dunkler).

Aufruf:  python tools/bake_ao.py      (nach tools/build_human.py; benötigt numpy)
Der Wert (0 bis 127) steht im vierten, bisher ungenutzten Byte der Normalen. Die Dateigröße bleibt gleich.
"""
import json, os
import numpy as np

DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'client', 'assets')
CELL, REACH, START = 0.012, 0.34, 0.03
raw = bytearray(open(os.path.join(DIR, 'players.bin'), 'rb').read()); meta = json.load(open(os.path.join(DIR, 'players.json'), encoding='utf8'))
view = lambda c, k, t: np.frombuffer(raw, t, c[k][1], c[k][0])

# 48 Richtungen, gleichmäßig auf der Kugel
i = np.arange(96) + 0.5; ph = np.arccos(1 - 2 * i / 96); th = np.pi * (1 + 5 ** 0.5) * i
DIRS = np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], 1).astype(np.float32)

for c in meta['chars']:
    p = view(c, 'pos', np.int16).reshape(-1, 3) / 8192.0; nor = view(c, 'nor', np.int8).reshape(-1, 4); n = nor[:, :3] / 127.0; idx = view(c, 'idx', np.uint16).reshape(-1, 3)
    lo = p.min(0) - 0.4; dim = np.ceil((p.max(0) + 0.4 - lo) / CELL).astype(int); solid = np.zeros(dim, bool)
    a, b, d = p[idx[:, 0]], p[idx[:, 1]], p[idx[:, 2]]
    for u, v in [(0, 0), (1, 0), (0, 1), (.33, .33), (.5, .5), (.5, 0), (0, .5)]:
        q = ((a * (1 - u - v) + b * u + d * v - lo) / CELL).astype(int); solid[q[:, 0], q[:, 1], q[:, 2]] = True
    seen = np.zeros(len(p)); total = np.zeros(len(p))
    for w in DIRS:
        cos = n @ w; on = np.where(cos > 0.12)[0]; o = p[on] + n[on] * START; free = np.ones(len(on))
        for s in np.arange(CELL, REACH, CELL):
            q = ((o + w * s - lo) / CELL).astype(int); hit = solid[q[:, 0], q[:, 1], q[:, 2]]; free = np.where(hit & (free == 1), 0.999 * s / REACH, free)
        seen[on] += cos[on] * free; total[on] += cos[on]
    ao = seen / np.maximum(total, 1e-6)
    # über Nachbarpunkte glätten
    for _ in range(3):
        s, k = ao.copy(), np.ones(len(p))
        for x, y in ((0, 1), (1, 2), (2, 0)): np.add.at(s, idx[:, x], ao[idx[:, y]]); np.add.at(k, idx[:, x], 1)
        ao = s / k
    out = nor.copy(); out[:, 3] = np.clip(ao ** 1.15 * 127, 0, 127).astype(np.int8); o, m = c['nor']; raw[o:o + m] = out.tobytes()
    print('Verschattung im Mittel %.2f, dunkelste Stellen %.2f' % (ao.mean(), np.percentile(ao, 2)))
open(os.path.join(DIR, 'players.bin'), 'wb').write(raw)
