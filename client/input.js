// Tastatur, Maus und Controller. Erzeugt Eingaben im Format von shared/player.js.
import { emptyInput } from '../shared/player.js';
import { clamp } from '../shared/core.js';

export class Input {
  constructor(canvas) {
    this.keys = {}; this.hits = {}; this.was = {}; this.state = emptyInput(); this.charge = 0; this.mouse = { x: 0, y: 0, used: 0 }; this.pan = { x: 0, y: 0 }; this.onMenu = null; this.pads = {}; this.focus = 0;
    addEventListener('keydown', e => { if (/^(INPUT|SELECT)$/.test(e.target.tagName)) return; if (!e.repeat) this.keys[e.code] = this.hits[e.code] = 1; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) && this.playing) e.preventDefault(); if (e.code === 'Escape') this.onMenu?.(); });
    addEventListener('keyup', e => { this.keys[e.code] = 0; }); addEventListener('blur', () => { this.keys = {}; this.hits = {}; this.charge = 0; });
    canvas.addEventListener('mousedown', e => { this.keys['M' + e.button] = this.hits['M' + e.button] = 1; e.preventDefault(); }); addEventListener('mouseup', e => { this.keys['M' + e.button] = 0; });
    addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => { this.mouse.x = e.clientX / innerWidth * 2 - 1; this.mouse.y = 1 - e.clientY / innerHeight * 2; this.mouse.used = performance.now(); });
  }

  pad() { try { const l = [...(navigator.getGamepads?.() || [])].filter(g => g?.connected); return l.find(g => g.mapping === 'standard') || l[0] || null; } catch { return null; } }
  get padType() { const g = this.pad(); return !g ? '' : /054c|dualsense|dualshock|playstation|wireless controller/i.test(g.id) ? 'ps' : 'xb'; }

  /** Neues Match: Zähler zurücksetzen, damit alte Tastendrücke nicht nachwirken. */
  reset() { this.state = emptyInput(); this.charge = 0; this.hits = {}; this.was = { shoot: 1, pass: 1, tackle: 1, trick: 1 }; }

  /** fwd: Blickrichtung der Kamera als [x, z]; aim(): Zielpunkt der Maus */
  read(dt, fwd, active, aim) {
    const k = { ...this.keys }, g = this.pad(), s = this.state;
    for (const c in this.hits) k[c] = 1; this.hits = {};                    // ganz kurze Tastendrücke zählen auch bei niedriger Bildrate
    let x = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0), y = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
    let sprint = k.ShiftLeft || k.ShiftRight, shootKey = k.Space || k.M0, passKey = k.KeyE || k.M2, tackle = k.KeyQ || k.ControlLeft, trick = k.KeyF || k.M1, curve = k.KeyR, ask = k.KeyC;
    this.pan.x = this.pan.y = 0; let padUsed = false;
    if (g) {
      const stick = (i, j) => { const a = clamp(g.axes[i], -1, 1), b = clamp(g.axes[j], -1, 1), m = Math.hypot(a, b); if (m < 0.17) return [0, 0]; const f = Math.min(1, (m - 0.17) / 0.78) / m; return [a * f, b * f]; }, b = i => !!g.buttons[i]?.pressed;
      const [ax, ay] = stick(0, 1), [rx, ry] = g.axes.length > 3 ? stick(2, 3) : [0, 0];
      if (ax || ay) { x = ax; y = -ay; padUsed = true; } this.pan.x = rx; this.pan.y = -ry;
      padUsed ||= g.buttons.some(q => q.pressed); sprint ||= b(5); shootKey ||= b(2); passKey ||= b(0); tackle ||= b(1); trick ||= b(3); curve ||= b(4) || b(6); ask ||= b(7);
    }
    if (padUsed) this.mouse.used = 0;
    const byMouse = this.mouse.used > 0;
    const len = Math.hypot(x, y); if (len > 1) { x /= len; y /= len; }
    if (!active) { x = y = 0; }
    const right = [-fwd[1], fwd[0]];
    s.x = fwd[0] * y + right[0] * x; s.z = fwd[1] * y + right[1] * x; s.s = sprint && active ? 1 : 0; s.rq = ask && active ? 1 : 0;
    const target = byMouse ? aim() : null; s.m = target ? 1 : 0; if (target) { s.tx = target.x; s.ty = target.y; s.tz = target.z; }
    const now = { shoot: shootKey, pass: passKey, tackle, trick }, hit = n => now[n] && !this.was[n] && active;
    if (!active) this.charge = 0;
    else if (now.shoot && !(this.was.shoot && !this.charge)) this.charge = Math.min(1, this.charge + dt / 0.9);
    else if (this.was.shoot && this.charge) { s.sh++; s.pw = Math.max(0.2, this.charge); s.fs = curve ? (x < -0.25 ? -1 : x > 0.25 ? 1 : (target ? Math.sign(this.mouse.x) || 1 : 1)) : 0; this.charge = 0; }
    if (hit('pass')) s.p++; if (hit('tackle')) s.t++; if (hit('trick')) s.k++;
    const tap = !!shootKey && !this.held; this.held = !!shootKey;           // auch außerhalb des Spiels, z. B. zum Überspringen der Wiederholung
    this.was = now;
    return { target, tap, usesPad: padUsed };
  }

  /** Menübedienung per Controller. */
  menu(buttons, back) {
    this.hits = {};
    const g = this.pad(); if (!g) return;
    const once = (n, v) => { const r = v && !this.pads[n]; this.pads[n] = v; return r; }, b = i => !!g.buttons[i]?.pressed;
    if (once('start', b(9))) { this.onMenu?.(); return; }
    if (once('b', b(1))) back?.();
    if (!buttons.length) return;
    const move = (once('down', b(13) || g.axes[1] > 0.6) ? 1 : 0) - (once('up', b(12) || g.axes[1] < -0.6) ? 1 : 0) + (once('right', b(15)) ? 1 : 0) - (once('left', b(14)) ? 1 : 0);
    if (move) { this.focus = (Math.max(0, buttons.indexOf(document.activeElement)) + move + buttons.length) % buttons.length; buttons[this.focus].focus(); }
    if (once('a', b(0))) (buttons.includes(document.activeElement) ? document.activeElement : buttons[0]).click();
  }

  help() {
    const t = this.padType;
    if (t) { const p = t === 'ps' ? ['R1', '□', '✕', '○', '△', 'L1', 'R2', 'Options'] : ['RB', 'X', 'A', 'B', 'Y', 'LB', 'RT', 'Start']; return [['Stick', 'Bewegen'], [p[0], 'Sprint'], [p[1] + ' halten', 'Schuss'], [p[2], 'Pass'], [p[3], 'Tackling'], [p[4], 'Trick'], [p[5] + ' + Schuss', 'Effet'], [p[6], 'Pass fordern'], [p[7], 'Menü']]; }
    return [['WASD', 'Bewegen'], ['Shift', 'Sprint'], ['Maus', 'Zielen'], ['Linksklick halten', 'Schuss'], ['Rechtsklick / E', 'Pass'], ['Q', 'Tackling'], ['F', 'Trick'], ['R + Schuss', 'Effet (A/D: Richtung)'], ['C', 'Pass fordern'], ['Esc', 'Menü']];
  }
}
