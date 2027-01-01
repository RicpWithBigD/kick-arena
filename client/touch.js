// Touch-Steuerung: links ein Stick, der dort erscheint, wo der Daumen aufsetzt, rechts Knöpfe.
// Liefert pro Bild Richtung und gedrückte Aktionen an input.js. Schuss antippen zielt über den Stick, Schuss halten und
// ziehen gibt die Richtung frei vor. Beim eigenen Schuss im Duell verschiebt der Stick einen Zielpunkt im Tor.
import { L, W, GW, GH, clamp } from '../shared/core.js';

export const GENTLE = 0.62;                                    // bis zu diesem Ausschlag führt der Stick den Ball eng

/** Handy oder Tablet: Bedienung hauptsächlich mit dem Finger. Steuert Grafikstufe und Tonmischung. */
export const isPhone = (mm, nav) => { const m = q => !!mm?.(q).matches; return m('(hover: none) and (pointer: coarse)') || (nav?.maxTouchPoints > 0 && (m('(pointer: coarse)') || /Android|iPhone|iPad|Mobile/i.test(nav.userAgent || ''))); };      // manche Android-Geräte melden fälschlich eine Maus
export const phone = isPhone(globalThis.matchMedia?.bind(globalThis), globalThis.navigator);
/** Szenen, in denen man nichts steuern kann: Die Bedienung macht dem Bild Platz. Hängt nur am Spielzustand, nie an einer Uhr.
 *  v: Anzeigezustand aus game.js, me: eigene Nummer */
export function staged(v, me) {
  if (!v) return false;
  if (v.drill) return v.ph === 'end' || (v.set?.sh === me && v.set.st !== 'aim');      // Training: nur nach dem eigenen Standard gibt es kurz nichts zu tun
  if (v.duel && v.ph === 'duel') return v.duel.st === 'result' || (v.duel.st === 'flight' && v.duel.sh === me);      // der Torwart braucht seinen Knopf, solange der Ball fliegt
  if (v.ph === 'cd') return (v.s?.ct ?? 0) > 3;               // Einlauf vor dem ersten Anstoß
  return v.ph === 'goal' || v.ph === 'foul' || v.ph === 'end' || !!v.p[me]?.off && !v.duel;
}
/** Zielpunkt für einen Schuss vom Ball aus in Richtung (dx, dz). Aufs gegnerische Tor liegt er auf der Torlinie und in Schusshöhe, sonst flach hinter dem Spielfeldrand. */
export function targetFrom(o, dx, dz, goalX, pw) {
  const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
  const t = (goalX - o.x) / dx, z = o.z + dz * t;
  if (t > 1.5 && t < 90 && Math.abs(z) < GW + 3.5) return { x: goalX, y: 0.35 + pw * 1.5, z, dx, dz };
  const k = Math.min(dx ? ((L + 3) * Math.sign(dx) - o.x) / dx : 1e9, dz ? ((W + 3) * Math.sign(dz) - o.z) / dz : 1e9);
  return { x: clamp(o.x + dx * k, -L - 3, L + 3), y: 0.25, z: clamp(o.z + dz * k, -W - 3, W + 3), dx, dz };
}
const PULL = 16, BACK = 9;                                     // ab 16 Pixeln Zug wird frei gezielt, zurück auf den Knopf hebt es auf
const R = 54, DEAD = 0.16, SPRINT = 1.3;                       // Stickradius in Pixel; ab dem 1,3-fachen Ausschlag wird gesprintet

export class Touch {
  constructor(root = null) {
    this.root = root; this.active = false; this.mode = ''; this.curve = false; this.hidden = false; this.tame = this.far = false; this.center(); this.clear();
    if (!root) return;
    this.base = root.querySelector('#stick'); this.knob = this.base.firstElementChild; this.buttons = [...root.querySelectorAll('[data-t]')]; this.askText = root.querySelector('[data-t=ask] span').textContent;
    this.enable(phone);
    // Wer tippt, bekommt die Touch-Knöpfe; wer eine echte Maus bewegt, nicht.
    addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') return; this.enable(true); if (e.target.id === 'c') e.preventDefault(); }, true);
    addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !phone && (e.movementX || e.movementY)) this.enable(false); }, true);
    for (const t of ['blur', 'pagehide', 'orientationchange']) addEventListener(t, () => this.clear()); document.addEventListener('visibilitychange', () => this.clear());      // Anruf, Appwechsel, Drehen: nichts bleibt gedrückt
    root.addEventListener('touchmove', e => e.preventDefault(), { passive: false });      // ältere Browser: Seite nie mitscrollen
    root.addEventListener('pointerdown', e => {
      e.preventDefault(); const b = e.target.closest('[data-t]'); this.spot = this.hidden && !b ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp } : null;
      if (b) { if (b.dataset.t !== 'menu') this.hold(b, e.pointerId); this.press(b.dataset.t); if (b.dataset.t === 'shoot') this.from = { id: e.pointerId, x: e.clientX, y: e.clientY }; this.draw(); return; }
      if (this.finger !== null || e.clientX > innerWidth * 0.5) return;
      this.finger = e.pointerId; this.cx = e.clientX; this.cy = e.clientY; this.hold(root, e.pointerId); this.draw();
    });
    root.addEventListener('pointermove', e => {
      if (e.pointerId === this.from?.id && this.down.shoot) { this.drag(e.clientX - this.from.x, this.from.y - e.clientY); this.draw(); return; }
      if (e.pointerId !== this.finger) return;
      const dx = e.clientX - this.cx, dy = e.clientY - this.cy, d = Math.hypot(dx, dy), far = R * 1.6; if (d > far) { this.cx += dx * (1 - far / d); this.cy += dy * (1 - far / d); }    // Stick wandert mit
      this.move((e.clientX - this.cx) / R, (this.cy - e.clientY) / R); this.draw();
    });
    const end = e => { const s = this.spot; if (s?.id === e.pointerId) { this.spot = null; if (e.type === 'pointerup' && this.hidden && e.timeStamp - s.t < 350 && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 14) this.hits.skip = true; }
      if (e.pointerId === this.finger) { this.finger = null; this.move(0, 0); } const a = this.held[e.pointerId]; if (a) { delete this.held[e.pointerId]; if (!Object.values(this.held).includes(a)) this.lift(a); } this.draw(); };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) root.addEventListener(t, end);
  }

  hold(el, id) { if (el.dataset.t) this.held[id] = el.dataset.t; try { el.setPointerCapture(id); } catch { /* Finger schon wieder weg */ } }
  enable(on) { if (on === this.active) return; this.active = on; if (!on) this.clear(); if (this.root) document.body.classList.toggle('touch', on); }

  /** Welche Knöpfe sinnvoll sind: 'solo' (1 gegen 1), 'duo' (2 gegen 2), 'shooter' oder 'keeper' im Duell, 'fresh' im freien Training (Knopf für einen neuen Ball) */
  show(mode) { if (mode === this.mode) return; this.mode = mode; this.curve = false; this.pull = null; this.center(); if (this.root) { this.root.className = mode + (this.hidden ? ' staged' : ''); this.root.querySelector('[data-t=shoot] span').textContent = mode === 'keeper' ? 'Hechten' : 'Schuss'; this.root.querySelector('[data-t=ask] span').textContent = mode === 'fresh' ? 'Neuer Ball' : this.askText; this.draw(); } }

  /** Blendet Stick und Knöpfe aus oder ein (Pause bleibt). Gedrückte Knöpfe lösen sich dabei, ein aufliegender Daumen steuert danach sofort weiter. */
  hide(on) { if (on === this.hidden) return; this.hidden = on; this.down = {}; this.hits = {}; this.held = {}; this.pull = null; if (!this.root) return; this.root.classList.toggle('staged', on); document.body.classList.toggle('staged', on); this.draw(); }

  center() { this.goal = { x: L, y: GH / 2, z: 0 }; }
  /** Zielpunkt im Duell, sonst null. Bleibt stehen, wenn der Daumen den Stick loslässt. */
  get aim() { return this.mode === 'shooter' ? this.goal : null; }

  // ---------- Zustand, ohne Browser testbar ----------
  clear() { this.x = this.y = 0; this.sprint = false; this.down = {}; this.hits = {}; this.held = {}; this.finger = null; this.pull = this.from = null; this.load = ''; if (this.base) this.draw(); }
  move(x, y) { const d = Math.hypot(x, y); this.far = d > SPRINT; if (!this.far) this.tame = false; this.sprint = this.far && !this.tame; if (d < DEAD) { this.x = this.y = 0; return; } const k = Math.min(1, (d - DEAD) / (1 - DEAD)) / d; this.x = x * k; this.y = y * k; if (this.mode === 'shooter') { this.goal.z = this.x * (GW + 0.4); this.goal.y = GH / 2 + this.y * (GH / 2 + 0.2); if (this.goal.y < 0.3) this.goal.y = 0.3; } }
  /** Zug vom Schussknopf in Pixeln (y nach oben). Der Stick bleibt davon unberührt. Im Duell gilt weiter der Zielpunkt. */
  drag(x, y) { if (this.mode === 'shooter' || this.mode === 'keeper') return; const d = Math.hypot(x, y); if (d >= (this.pull ? BACK : PULL)) this.pull = { x: x / d, y: y / d }; else this.pull = null; }
  press(a) { if (a === 'shoot') this.pull = null; if (a === 'menu') { this.clear(); this.onMenu?.(); } else if (a === 'curve') this.curve = !this.curve; else this.down[a] = this.hits[a] = true; }
  /** Wer den Sprintknopf loslässt, sprintet nicht mehr, auch wenn der Stick gerade weit gezogen ist. Das zählt erst wieder, wenn der Daumen einmal zurück war. */
  lift(a) { this.down[a] = false; if (a === 'sprint') { this.tame = this.far; this.sprint = false; } }
  /** Einmal pro Bild: kurze Tipper zählen auch, wenn der Finger schon wieder weg ist. */
  frame() { const on = { ...this.down }; for (const a in this.hits) on[a] = true; this.hits = {}; on.curve = this.curve; on.sprint = !!on.sprint || this.sprint; return on; }
  /** Nach einem Schuss sind Effet und Zielrichtung verbraucht. Bis dahin bleibt die Richtung auch nach dem Loslassen erhalten. */
  fired() { this.curve = false; this.pull = null; if (this.root) this.draw(); }

  /** Ladeanzeige direkt am Passknopf */
  loaded(k = '', v = 0) { this.load = k; if (!this.root) return; for (const b of this.buttons) if (b.dataset.t === 'pass' || b.dataset.t === 'high') { const on = b.dataset.t === k; b.classList.toggle('load', on); if (on) b.style.setProperty('--load', `${Math.round(v * 360)}deg`); } }
  /** Rechteck um alle sichtbaren Knöpfe rechts, damit andere Anzeigen ausweichen können */
  area() { const l = (this.buttons || []).filter(b => b.dataset.t !== 'menu' && b.offsetParent).map(b => b.getBoundingClientRect()); return l.length ? { left: Math.min(...l.map(r => r.left)), top: Math.min(...l.map(r => r.top)) } : null; }

  draw() {
    const s = this.base.style, f = this.finger !== null, d = Math.hypot(this.x, this.y), k = this.sprint ? SPRINT : 1;
    s.left = f ? this.cx + 'px' : ''; s.top = f ? this.cy + 'px' : ''; this.base.classList.toggle('on', f); this.base.classList.toggle('sprint', this.sprint); this.base.classList.toggle('close', d > 0 && d < GENTLE); this.knob.style.transform = d ? `translate(${this.x * R * k}px, ${-this.y * R * k}px)` : '';
    this.root.classList.toggle('pull', !!this.pull); if (this.pull) this.root.style.setProperty('--pull', Math.atan2(this.pull.x, this.pull.y) + 'rad');
    for (const b of this.buttons) b.classList.toggle('on', b.dataset.t === 'curve' ? this.curve : !!this.down[b.dataset.t]);
  }
}
