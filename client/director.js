// Regie: macht aus Ereignissen und Spielzustand Kameraschnitte, Wiederholungen und Reaktionen der Figuren.
// Reine Anzeige ohne Three.js (test/director.test.js). Liest nur, was der Server schickt, und ändert nie den Spielstand.
// Liefert die Regie nichts (null), gilt immer die normale Spielkamera: So kommt das Spiel nach jeder Szene sicher zurück.
import { L, W, GD, GW, ACT, clamp, wrap } from '../shared/core.js';
import { Replay, Reel, unpack } from './replay.js';
import { lens } from './lenses.js';

const CUT = 0.55, REPLAY = 3.1;                  // Torszene: so lange bleibt das Spielbild, dann Jubel, ab REPLAY die Wiederholung, zum Schluss die Gegner
export const FINAL = 4.8;                                     // Abpfiff bis zur Ergebnistafel
const inside = (x, z) => { const X = L - 0.6, Z = W - 0.6; return [clamp(x, -X, X), clamp(z, -Z, Z)]; };      // Maße erst beim Aufruf lesen: Auf der Straße ist der Platz kleiner

export class Director {
  /** at(art, nr): Lage einer gezeichneten Figur { x, z, ry, head }, art = 'p' Spieler, 'g' Torwart, 'r' Schiedsrichter. */
  constructor(at) { this.at = at; this.replay = new Replay(); this.reset(null); }
  reset(game) { this.game = game; this.replay.clear(); this.scene = null; this.last = null; this.wait = []; this.key = ''; this.ang = 0; this.ph = ''; this.phT = 0; this.nr = 0; this.stage = ''; }

  // ---------- Ereignisse ----------
  /** Reaktion einer Figur vormerken: Oberkörperbewegung, die das Laufen nicht stört. */
  react(kind, j, clip, after, time) { this.wait.push({ kind, j, clip, after, time }); }
  event([type, who, a, b], v) {
    const g = this.game; if (!g) return; const team = j => g.roster[j]?.team;
    if (type === 'shot') { this.last = { j: who, t: 0 }; this.replay.mark(v.p[who]?.x ?? v.b.x, v.p[who]?.z ?? v.b.z); }
    else if (type === 'goal') {
      if (v.duel) return; const hero = v.s.he >= 0 ? v.s.he : who, kind = b % 10; this.last = null; this.wait = []; this.replay.goal(v.b);
      const won = team(hero), foes = v.p.map((p, j) => j).filter(j => team(j) !== won && !v.p[j].off), keeper = this.nr++ % 2 && !v.g[1 - won]?.off;
      this.scene = { t: 0, hero, won, kind, side: v.b.x > 0 ? 1 : -1, foe: keeper || !foes.length ? ['g', 1 - won] : ['p', foes[0]], nr: v.s.sc[0] * 3 + v.s.sc[1] * 5 + hero, z: v.b.z < 0 ? -1 : 1 };
    } else if (['save', 'catch', 'post', 'board'].includes(type) && this.last?.t < 2.6) {
      if (type === 'board' && !(Math.abs(v.b.x) > L - 1.6 && Math.abs(v.b.z) < GW + 2.4)) return;
      const j = this.last.j, mate = g.roster.findIndex((r, k) => k !== j && r.team === team(j)); this.last = null; this.react('p', j, 'ohno', 0.35, 1.5);
      if (type === 'save') this.react('g', 1 - team(j), 'cheer2', 1.1, 1.3); if (mate >= 0) this.react('p', mate, 'clap', 0.6, 1.3);
    } else if (type === 'foul' && !v.fc) this.react('p', who, 'protest', 0.7, 1.4);
    else if (type === 'card') this.react('p', who, a === 2 ? 'ohno' : 'protest', 0.55, 1.5);
  }

  /** Läuft gerade etwas, das man überspringen kann? */
  get skippable() { return this.ph === 'goal' && !!this.scene && this.scene.t > 1.2 || this.ph === 'end' && this.phT > 1; }
  skip() { if (this.scene) this.scene.skip = true; }

  // ---------- Ablauf ----------
  /** Einmal je Bild. Liefert { cam, v, dt, slow, net, react, wipe }; cam = null: normale Spielkamera. */
  update(v, dt, aspect = 1.78) {
    const o = { cam: null, v, dt, slow: false, net: false, wipe: false, react: this.wait.filter(w => (w.after -= dt) <= 0) }; this.wait = this.wait.filter(w => w.after > 0);
    if (this.last) this.last.t += dt; if (v.ph !== this.ph) { this.ph = v.ph; this.phT = 0; if (v.ph !== 'goal' && this.scene) { this.scene = null; this.replay.clear(); } this.stage = ''; } this.phT += dt; this.aspect = aspect;
    if (!v.duel) this.replay.record(v, dt);
    const s = this.pick(v, dt, o); if (s) { const cut = s.key !== this.key; if (cut) this.sceneT = 0; this.sceneT += dt; this.key = s.key; o.cam = { mode: 'scene', key: s.key, soft: !!s.soft, ...this[s.shot](o.v, dt, s, cut) }; } else this.key = ''; return o;
  }

  pick(v, dt, o) {
    const s = this.scene, r = v.r?.act;
    if (v.ph === 'cd') return v.s.ct > 3 ? { key: 'opening', shot: 'opening', soft: 1 } : null;
    if (v.ph === 'end') return this.phT < 0.5 ? null : this.final(v);
    if (v.ph === 'duel') return this.duel(v);
    if (v.ph === 'foul' && v.fc) return this.foul(v, r);
    if (v.ph !== 'goal' || !s) return null;
    const was = s.t; s.t += dt; if (s.skip || s.t < CUT) return null;
    if (was < REPLAY - 0.2 && s.t >= REPLAY - 0.2) o.wipe = true;
    if (s.t < REPLAY) return { key: 'hero', shot: 'body', who: ['p', s.hero], mate: v };
    if (!s.ran) { const clip = this.game.scene?.(v.s.sc), q = clip && unpack(clip, this.game.mode); if (q) { s.ran = 3; s.reel = new Reel(q, { nr: s.nr, twice: !!s.kind }); } }
    if (s.reel) {
      const f = s.reel.view(dt); if (!f) { s.reel = null; s.ran = 2; s.left = 0; return { key: 'foe', shot: 'body', who: s.foe, far: 3.5 }; }
      if (f.left < 0.2 && !s.out) { s.out = 1; o.wipe = true; } Object.assign(o, { v: f.v, dt: f.dt, net: f.net, slow: f.part }); return { key: 'replay' + f.part, shot: 'film', cam: f.cam, t: f.t, eye: s.reel.o.eye };
    }
    if (!s.ran) { s.ran = 1; s.left = this.replay.start(); } if (!s.left) return s.ran === 2 ? { key: 'foe', shot: 'body', who: s.foe, far: 3.5 } : { key: 'hero', shot: 'body', who: ['p', s.hero], mate: v };
    const f = this.replay.view(dt); if (!f) { s.left = 0; s.ran = 2; return { key: 'foe', shot: 'body', who: s.foe, far: 3.5 }; }
    const on = this.replay.on; if (on && on.t > on.len - 0.2 && !s.out) { s.out = 1; o.wipe = true; }
    Object.assign(o, { v: f.v, dt: f.dt, net: f.net, slow: true }); const two = f.second; return { key: 'replay' + (two ? 2 : 1), shot: two || this.replay.on?.cut === null && s.nr % 2 ? 'goalside' : 'shotside' };
  }

  foul(v, act) {
    const by = v.s.fw, p = v.p[by]; if (!p) return null;
    if (p.off) { if (this.stage !== 'off') { this.stage = 'off'; this.phT = 0; } return this.phT < 3 && p.off === 1 ? { key: 'off', shot: 'leave', who: ['p', by] } : null; }
    const shown = { key: 'guilty', shot: 'body', who: ['p', by], far: 2.9 }; if (this.stage === 'card' && !act) return v.fc === 3 ? { key: 'card', shot: 'shoulder', by } : shown;      // Ausführung wird vorbereitet: Einstellung halten
    if (act === ACT.REF_CARD || act === ACT.REF_POCKET || act === ACT.REF_WARN) {
      if (this.stage !== 'card') { this.stage = 'card'; this.phT = 0; }
      return act === ACT.REF_CARD && this.phT > 2 ? shown : { key: 'card', shot: 'shoulder', by };
    }
    if (this.phT < 0.45) return null; return { key: 'pair', shot: 'pair', by, on: act === ACT.REF_WHISTLE && v.s.fo >= 0 ? ['p', v.s.fo] : ['r', 0] };
  }

  duel(v) {
    const d = v.duel, t = 2.4 - d.t; if (d.st !== 'result' || t < 0.95) return null;
    return d.g || v.g[1].act < 6 ? { key: 'duel', shot: 'body', who: ['p', d.sh], far: 3.6 } : { key: 'duel', shot: 'body', who: ['g', 1], far: 3.8 };
  }

  final(v) {
    const win = v.s.sc[0] > v.s.sc[1] ? 0 : 1, j = v.p.findIndex((p, k) => this.game?.roster[k].team === win && !p.off); if (this.scene?.skip) return { key: 'wide', shot: 'wide' };
    this.scene ??= { t: 0 }; return j >= 0 && this.phT < 3 ? { key: 'winner', shot: 'body', who: ['p', j], far: 4.2 } : { key: 'wide', shot: 'wide' };
  }

  // ---------- Einstellungen: Kamerapunkt x/y/z, Blickpunkt lx/ly/lz, Bildwinkel fov ----------
  fov(f) { return this.aspect < 0.8 ? f * 1.42 : f; }

  /** Figur von schräg vorn. Weicht Banden und anderen Figuren aus, indem sie um die Figur herumwandert. */
  body(v, dt, s, cut) {
    const [kind, j] = s.who, f = this.at(kind, j), at = { x: f.x, z: f.z }; let far = s.far ?? 4.6, want = 0.5, head = f.head, near = null; const q = (kind === 'p' ? v.p : v.g)[j], vx = (q.vx || 0) * 0.7, vz = kind === 'p' ? (q.vz || 0) * 0.7 : 0;      // wohin die Figur läuft: Dort muss für die Kamera noch Platz sein
    if (kind === 'p' && s.mate) for (const [k, p] of v.p.entries()) if (k !== j && !p.off && this.game.roster[k].team === this.game.roster[j].team && Math.hypot(p.x - f.x, p.z - f.z) < 1.2) near = [k, p];
    if (near) { at.x = (f.x + near[1].x) / 2; at.z = (f.z + near[1].z) / 2; want = Math.PI / 2; far = 3.9; }
    far -= Math.min(0.5, this.sceneT * 0.18); if (this.aspect < 0.8) far *= 1.12;
    const others = [...v.p.flatMap((p, k) => (p.off || (kind === 'p' && k === j) || k === near?.[0] ? [] : [p])), ...v.g.filter((g, k) => !g.off && !(kind === 'g' && k === j)), ...(v.r && !v.duel && !v.street ? [v.r] : [])];
    let best = this.ang, low = 1e9;
    for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 12, sx = Math.sin(a), sz = Math.cos(a), [x, z] = inside(at.x + vx + sx * far, at.z + vz + sz * far), d = Math.hypot(x - at.x - vx, z - at.z - vz);
      let c = Math.abs(Math.abs(wrap(a - f.ry)) - want) + (cut ? 0 : Math.abs(wrap(a - this.ang)) * 0.4) + Math.max(0, far * 0.8 - d) * 2.5;
      for (const p of others) { const t = clamp(((p.x - at.x) * sx + (p.z - at.z) * sz) / far, 0, 1.1) * far, e = Math.hypot(at.x + sx * t - p.x, at.z + sz * t - p.z); if (t > 0.3 && e < 0.9) c += (0.9 - e) * 3; }
      if (c < low) { low = c; best = a; }
    }
    this.ang = cut ? best : wrap(this.ang + clamp(wrap(best - this.ang) * Math.min(1, dt * 3), -1.5 * dt, 1.5 * dt));
    const [x, z] = inside(at.x + Math.sin(this.ang) * far, at.z + Math.cos(this.ang) * far), aim = Math.max(0.55, head - 0.42);
    return { x, y: Math.max(0.55, aim + 0.12 - Math.min(0.25, this.sceneT * 0.06)), z, lx: at.x, ly: aim, lz: at.z, fov: this.fov(near ? 40 : 36), ease: 9 };
  }

  /** Zwei Figuren von der Seite, Abstand passt sich an. */
  pair(v, dt, s, cut) {
    const a = this.at('p', s.by), b = this.at(...s.on), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, gap = Math.hypot(a.x - b.x, a.z - b.z), far = clamp(gap * 1.05, 4.6, 15), n = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2;
    if (cut) { const room = q => { const [x, z] = inside(mx + Math.sin(q) * far, mz + Math.cos(q) * far); return Math.hypot(x - mx, z - mz); }; this.ang = room(n) >= room(n + Math.PI) ? n : n + Math.PI; }
    const near = Math.abs(wrap(n - this.ang)) < Math.PI / 2 ? n : n + Math.PI; this.ang = wrap(this.ang + clamp(wrap(near - this.ang) * Math.min(1, dt * 2), -1.2 * dt, 1.2 * dt));
    const [x, z] = inside(mx + Math.sin(this.ang) * far, mz + Math.cos(this.ang) * far); return { x, y: 1.5 + far * 0.09, z, lx: mx, ly: 0.95, lz: mz, fov: this.fov(42), ease: 5 };
  }

  /** Über die Schulter des Bestraften auf Schiedsrichter und Karte. */
  shoulder(v, dt, s) {
    const p = this.at('p', s.by), r = this.at('r', 0), a = Math.atan2(p.x - r.x, p.z - r.z), k = this.aspect < 0.8 ? 0.42 : 0.62, x = p.x + Math.sin(a) * 1.25 + Math.cos(a) * k, z = p.z + Math.cos(a) * 1.25 - Math.sin(a) * k;
    return { x: clamp(x, -L - 0.5, L + 0.5), y: 1.72, z: clamp(z, -W - 0.4, W + 0.4), lx: r.x, ly: 1.92, lz: r.z, fov: this.fov(39) - Math.min(4, this.sceneT * 1.6), ease: 7 };
  }

  /** Platzverweis: Die Kamera bleibt stehen und sieht dem Spieler nach. */
  leave(v, dt, s, cut) {
    const p = this.at(...s.who); if (cut) { const a = Math.atan2(p.x, p.z + W); [this.hx, this.hz] = inside(p.x + Math.sin(a) * 4 + Math.cos(a) * 1.5, p.z + Math.cos(a) * 4 - Math.sin(a) * 1.5); }
    return { x: this.hx, y: 1.35, z: this.hz, lx: p.x, ly: 1.05, lz: p.z, fov: this.fov(40), ease: 5 };
  }

  /** Wiederholung aus der Szene des Servers. Dieselben Kameras bietet der Abspieler nach dem Spiel an (theatre.js). */
  film(v, dt, s) { return lens(s.cam, s.eye, s.t, this.aspect); }
  /** Wiederholung aus der eigenen Aufzeichnung, Teil 1: vom Schützen aus. */
  shotside(v) {
    const s = this.scene, q = this.replay.shot, side = s.side, a = Math.atan2(side * L - q.x, -q.z), h = s.nr % 3, k = q.z > 0 ? -1 : 1, b = v.b; let x, y, z, fov;
    if (h === 0) { x = q.x - Math.sin(a) * 5.4 + Math.cos(a) * 1.3 * side * k; z = q.z - Math.cos(a) * 5.4 - Math.sin(a) * 1.3 * side * k; y = 1.7; fov = 42; }      // hinter dem Schützen
    else { x = q.x + side * (h === 1 ? 2.5 : -1); z = q.z + k * 7.5; y = h === 1 ? 0.7 : 2.2; fov = 38; }                                              // flach oder halbhoch von der Seite
    [x, z] = inside(x, z); return { x, y, z, lx: b.x, ly: Math.max(0.7, b.y * 0.8), lz: b.z, fov: this.fov(fov), ease: 8 };
  }
  /** Wiederholung, Teil 2: am Tor. */
  goalside(v) {
    const s = this.scene, h = (s.nr >> 1) % 3, b = v.b, S = s.side, k = -s.z; let c;
    if (h === 0) c = [S * (L + GD + 1.7), 2.3, k * 3.2, 48]; else if (h === 1) c = [S * (L - 7), 2.1, k * (W - 3), 29]; else c = [S * (L - 6), 6.2, k * 8, 42];
    return { x: c[0], y: c[1], z: c[2], lx: (b.x + S * L) / 2, ly: Math.max(0.9, b.y * 0.7), lz: b.z / 2, fov: this.fov(c[3]), ease: 8 };
  }

  /** Einlauf: Schwenk von der Haupttribüne, geht weich in die Spielkamera über. */
  opening(v) { const u = clamp(this.sceneT / 2.4, 0, 1), e = u * u * (3 - 2 * u), dir = this.game?.roster[this.game.me]?.team ? -1 : 1; return { x: -dir * (4 + e * 12), y: 13 - e * 3.5, z: W + 9 - e * 9, lx: dir * (6 - e * 4), ly: 3.5 - e * 3, lz: -5 + e * 4, fov: this.fov(48), ease: 6 }; }
  /** Nach dem Abpfiff: langsamer Flug über den Platz, auch hinter der Ergebnistafel. */
  wide() { const a = 0.9 + this.sceneT * 0.045; return { x: Math.cos(a) * 21, y: 6.5 + Math.min(3, this.sceneT * 0.35), z: Math.sin(a) * 14, lx: 0, ly: 1.4, lz: 0, fov: this.fov(48), ease: 3 }; }
}
