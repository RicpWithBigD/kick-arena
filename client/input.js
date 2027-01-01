// Tastatur, Maus und Controller mit freier Belegung. Erzeugt Eingaben im Format von shared/player.js.
import { emptyInput } from '../shared/player.js';
import { clamp } from '../shared/core.js';
import { GENTLE } from './touch.js';

/** Aktion: [Name, Standardtasten (zwei Plätze), Controller-Taste]. M0/M1/M2 = linke/mittlere/rechte Maustaste. */
export const ACTIONS = {
  up: ['Nach vorn', ['KeyW', 'ArrowUp']], down: ['Zurück', ['KeyS', 'ArrowDown']], left: ['Links', ['KeyA', 'ArrowLeft']], right: ['Rechts', ['KeyD', 'ArrowRight']],
  sprint: ['Sprint', ['ShiftLeft', 'ShiftRight'], 5], shoot: ['Schuss (halten)', ['M0', 'Space'], 2], pass: ['Pass (halten)', ['M2', 'KeyE'], 0], tackle: ['Tackling', ['KeyQ', ''], 1],
  trick: ['Trick', ['KeyF', 'M1'], 3], curve: ['Effet (mit Schuss)', ['KeyR', ''], 4], ask: ['Pass anfordern', ['KeyC', ''], 7],
  high: ['Hoher Pass (halten)', ['KeyV', ''], 6], close: ['Enge Ballführung (halten)', ['KeyX', 'IntlBackslash'], 10],
};
/** Schultertasten in den Menüs: [Merker, Taste, Richtung, 1 = hintere Taste] */
const SIDES = [['l1', 4, -1, 0], ['r1', 5, 1, 0], ['l2', 6, -1, 1], ['r2', 7, 1, 1]];
const NAMES = Object.keys(ACTIONS), PADS = NAMES.filter(a => ACTIONS[a].length > 2);
const ADDED = ['high', 'close'];                             // später dazugekommen: fehlen in älteren gespeicherten Belegungen
/** Passstärke: nach PASS_TIME Sekunden voll, ein kurzes Antippen ist der schwächste Pass. PASS_FULL in shared/fair.js muss dazu passen. */
export const PASS_TIME = 0.7, TAP = 0.08;
// Strg, Alt und die Windows-Taste lösen im Browser Kurzbefehle aus (Strg+W schließt den Tab), Esc öffnet das Menü.
const BLOCKED = /^(Control|Alt|Meta|OS|ContextMenu|F\d|Escape|Print|Caps|NumLock|Scroll|Unidentified|$)/, PAD_BLOCKED = [8, 9, 16];
const KEY_NAMES = { Space: 'Leertaste', ShiftLeft: 'Shift links', ShiftRight: 'Shift rechts', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: 'Enter', Tab: 'Tab', Backspace: 'Rücktaste', Delete: 'Entf', Insert: 'Einfg', Home: 'Pos1', End: 'Ende', PageUp: 'Bild ↑', PageDown: 'Bild ↓', M0: 'Linksklick', M1: 'Mausrad', M2: 'Rechtsklick' };
const PAD_NAMES = { ps: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', '', '', 'L3', 'R3', '↑', '↓', '←', '→'], xb: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', '', '', 'LS', 'RS', '↑', '↓', '←', '→'] };

export const defaultBinds = () => ({ keys: Object.fromEntries(NAMES.map(a => [a, [...ACTIONS[a][1]]])), pad: Object.fromEntries(PADS.map(a => [a, ACTIONS[a][2]])) });

/** Gespeicherte Belegung prüfen: Unbekanntes, Gesperrtes und Doppeltes fällt weg. */
export function cleanBinds(raw) {
  const std = defaultBinds(), out = { keys: {}, pad: {} }, seen = new Set(), pads = new Set();
  const ok = c => typeof c === 'string' && c.length < 24 && !BLOCKED.test(c) && !seen.has(c) && !!seen.add(c);
  if (!raw || typeof raw !== 'object' || !raw.keys || typeof raw.keys !== 'object') return std;
  const known = (a, o) => (a in (o || {}) ? 0 : 1), old = o => (x, y) => known(x, o) - known(y, o);      // neue Aktionen kommen zuletzt dran: Sie nehmen einer eigenen Belegung nie die Taste weg
  for (const a of [...NAMES].sort(old(raw.keys))) { const l = Array.isArray(raw.keys[a]) ? raw.keys[a] : std.keys[a]; out.keys[a] = [0, 1].map(i => (ok(l[i]) ? l[i] : '')); }
  for (const a of [...PADS].sort(old(raw.pad))) { const b = raw.pad && !(a in raw.pad) && ADDED.includes(a) ? std.pad[a] : raw.pad?.[a]; out.pad[a] = Number.isInteger(b) && b >= 0 && b < 16 && !PAD_BLOCKED.includes(b) && !pads.has(b) ? b : -1; if (out.pad[a] >= 0) pads.add(b); }
  return out;
}

export class Input {
  constructor(canvas, binds) {
    this.binds = cleanBinds(binds); this.layout = null; this.touch = null; this.capture = null; this.held = {}; this.swallow = 0;
    this.keys = {}; this.hits = {}; this.was = {}; this.state = emptyInput(); this.charge = 0; this.load = null; this.mouse = { x: 0, y: 0, used: 0 }; this.pan = { x: 0, y: 0 }; this.onMenu = null; this.pads = {}; this.focus = 0; this.lock = null;
    addEventListener('keydown', e => {
      if (this.capture) { e.preventDefault(); if (!e.repeat) this.caught(e.code); return; }
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      if (!e.repeat) this.keys[e.code] = this.hits[e.code] = 1;
      if (this.playing && !e.ctrlKey && !e.metaKey && !e.altKey && NAMES.some(a => this.binds.keys[a].includes(e.code))) e.preventDefault();
      if (e.code === 'Escape') this.onMenu?.();
    });
    addEventListener('keyup', e => { this.keys[e.code] = 0; }); addEventListener('blur', () => { this.keys = {}; this.hits = {}; this.charge = 0; this.load = null; });
    addEventListener('mousedown', e => { if (!this.capture) return; e.preventDefault(); e.stopPropagation(); this.swallow = performance.now(); this.caught('M' + e.button); }, true);
    addEventListener('click', e => { if (this.swallow && performance.now() - this.swallow < 800) { e.preventDefault(); e.stopPropagation(); } this.swallow = 0; }, true);
    canvas.addEventListener('mousedown', e => { this.keys['M' + e.button] = this.hits['M' + e.button] = 1; e.preventDefault(); }); addEventListener('mouseup', e => { this.keys['M' + e.button] = 0; });
    addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => { this.mouse.x = e.clientX / innerWidth * 2 - 1; this.mouse.y = 1 - e.clientY / innerHeight * 2; this.mouse.used = performance.now(); });
    globalThis.navigator?.keyboard?.getLayoutMap?.().then(m => { this.layout = m; }, () => {});     // Beschriftung passend zur echten Tastatur (Y/Z)
  }

  // ---------- Belegung ----------
  /** Wartet auf die nächste Taste. slot: 0/1 Tastatur und Maus, 'pad' Controller. done(ok, Meldung) */
  listen(action, slot, done) {
    this.held = {}; this.pad()?.buttons.forEach((b, i) => { this.held[i] = b.pressed; });
    this.capture = { action, slot, done };
  }
  finish(ok, text = '') { const c = this.capture; this.capture = null; this.keys = {}; this.hits = {}; c?.done(ok, text); }
  caught(code) {
    const { action, slot } = this.capture, k = this.binds.keys;
    if (code === 'Escape') return this.finish(false);
    if (slot === 'pad') return this.finish(false, 'Bitte eine Taste am Controller drücken');
    if (code === 'Delete' || code === 'Backspace') { if (!k[action][1 - slot]) return this.finish(false, 'Eine Taste muss belegt bleiben'); k[action][slot] = ''; return this.finish(true); }
    if (BLOCKED.test(code) || /^M[3-9]/.test(code)) return this.finish(false, 'Diese Taste ist für den Browser reserviert');
    this.finish(true, this.assign(action, slot, code));
  }
  /** Belegt eine Taste. War sie vergeben, tauschen beide Aktionen. */
  assign(action, slot, code) {
    const k = this.binds.keys, old = k[action][slot]; let note = '';
    for (const a of NAMES) for (const i of [0, 1]) if (k[a][i] === code && !(a === action && i === slot)) {
      if (a === action) { k[a][i] = ''; continue; }
      if (!old && !k[a][1 - i]) return `„${this.keyName(code)}“ ist die einzige Taste für „${ACTIONS[a][0]}“`;       // sonst wäre die andere Aktion nicht mehr bedienbar
      k[a][i] = old; note = old ? `Getauscht mit „${ACTIONS[a][0]}“` : `Von „${ACTIONS[a][0]}“ übernommen`;
    }
    k[action][slot] = code; return note;
  }
  assignPad(action, button) {
    const p = this.binds.pad, old = p[action]; let note = '';
    for (const a of PADS) if (a !== action && p[a] === button) { p[a] = old; note = `Getauscht mit „${ACTIONS[a][0]}“`; }
    p[action] = button; return note;
  }

  keyName(code) {
    if (!code) return '';
    if (KEY_NAMES[code]) return KEY_NAMES[code];
    const l = this.layout?.get?.(code); if (l) return l === 'ß' ? l : l.toUpperCase();
    return code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
  }
  padName(b) { return !(b >= 0) ? '' : PAD_NAMES[this.padType === 'ps' ? 'ps' : 'xb'][b] || 'Taste ' + b; }
  /** Zeilen für die Einstellungen: [Aktion, Name, Taste 1, Taste 2, Controller oder null] */
  rows() { return NAMES.map(a => [a, ACTIONS[a][0], ...this.binds.keys[a].map(c => this.keyName(c)), a in this.binds.pad ? this.padName(this.binds.pad[a]) : null]); }
  key(action) { return this.keyName(this.binds.keys[action].find(Boolean)) || '–'; }
  /** Kurzname einer Aktion für Hinweise im Spiel. */
  label(action) { return this.padType && this.binds.pad[action] >= 0 ? this.padName(this.binds.pad[action]) : this.key(action); }

  // ---------- Spiel ----------
  pad() { try { const l = [...(navigator.getGamepads?.() || [])].filter(g => g?.connected); return l.find(g => g.mapping === 'standard') || l[0] || null; } catch { return null; } }
  get padType() { const g = this.pad(); return !g ? '' : /054c|dualsense|dualshock|playstation|wireless controller/i.test(g.id) ? 'ps' : 'xb'; }

  /** Neues Match: Zähler zurücksetzen, damit alte Tastendrücke nicht nachwirken. */
  reset() { this.touch?.clear(); this.state = emptyInput(); this.charge = 0; this.load = null; this.lock = null; this.hits = {}; this.was = { shoot: 1, pass: 1, high: 1, tackle: 1, trick: 1 }; }
  /** Aufgeladene Passstärke 0 bis 1, null = es wird kein Pass vorbereitet. load: { k: 'pass' | 'high', t: Sekunden } */
  get power() { return this.load ? clamp((this.load.t - TAP) / (PASS_TIME - TAP), 0, 1) : null; }

  /** fwd: Blickrichtung der Kamera als [x, z]; aim(): Zielpunkt der Maus; along(Zug, Kraft): Zielpunkt beim Ziehen vom Schussknopf */
  read(dt, fwd, active, aim, along) {
    const k = { ...this.keys }, g = this.pad(), s = this.state;
    for (const c in this.hits) k[c] = 1; this.hits = {};                    // ganz kurze Tastendrücke zählen auch bei niedriger Bildrate
    const finger = this.touch?.active ? this.touch.frame() : null;
    const on = a => !!finger?.[a] || this.binds.keys[a].some(c => c && k[c]) || (!!g && this.binds.pad[a] >= 0 && !!g.buttons[this.binds.pad[a]]?.pressed);
    let x = on('right') - on('left'), y = on('up') - on('down');
    const sprint = on('sprint'), curve = on('curve'), ask = on('ask'), now = { shoot: on('shoot'), pass: on('pass'), high: on('high'), tackle: on('tackle'), trick: on('trick') };
    this.pan.x = this.pan.y = 0; let padUsed = false, soft = on('close');
    if (g) {
      const stick = (i, j) => { const a = clamp(g.axes[i], -1, 1), b = clamp(g.axes[j], -1, 1), m = Math.hypot(a, b); if (m < 0.17) return [0, 0]; const f = Math.min(1, (m - 0.17) / 0.78) / m; return [a * f, b * f]; };
      const [ax, ay] = stick(0, 1), [rx, ry] = g.axes.length > 3 ? stick(2, 3) : [0, 0];
      if (ax || ay) { x = ax; y = -ay; padUsed = true; soft ||= Math.hypot(ax, ay) < GENTLE; } this.pan.x = rx; this.pan.y = -ry;
      padUsed ||= g.buttons.some(q => q.pressed);
    }
    if (finger) { if (this.touch.x || this.touch.y) { x = this.touch.x; y = this.touch.y; soft ||= Math.hypot(x, y) < GENTLE; } this.mouse.used = 0; }
    if (padUsed) { this.mouse.used = 0; this.touch?.enable(false); }
    const byMouse = this.mouse.used > 0;
    const len = Math.hypot(x, y); if (len > 1) { x /= len; y /= len; }
    if (!active) { x = y = 0; }
    const right = [-fwd[1], fwd[0]];
    s.x = fwd[0] * y + right[0] * x; s.z = fwd[1] * y + right[1] * x; s.s = sprint && active ? 1 : 0; s.rq = ask && active ? 1 : 0; s.c = soft && active && !(sprint && !on('close')) ? 1 : 0;
    const pull = finger && active && along ? this.touch.pull : null, target = byMouse ? aim() : pull ? along(pull, Math.max(0.2, this.charge)) : finger && active ? this.touch.aim : null;
    // Nach einem gezogenen Schuss bleibt das Ziel kurz stehen: Sonst ginge es verloren, wenn genau diese Eingabe nicht gesendet wird.
    if (!active || pull || byMouse || now.pass || now.high || (now.shoot && !this.was.shoot) || (this.lock && (this.lock.t -= dt) <= 0)) this.lock = null;
    const point = target || this.lock?.p; s.m = point ? 1 : 0; if (point) { s.tx = point.x; s.ty = point.y; s.tz = point.z; }
    const hit = n => now[n] && !this.was[n] && active, tap = (now.shoot && !this.was.shoot) || !!finger?.skip;            // tap: auch außerhalb des Spiels, z. B. zum Überspringen der Wiederholung
    if (!active) this.charge = 0;
    else if (now.shoot && !(this.was.shoot && !this.charge)) this.charge = Math.min(1, this.charge + dt / 0.9);
    else if (this.was.shoot && this.charge) { s.sh++; s.pw = Math.max(0.2, this.charge); s.fs = curve ? (x < -0.25 ? -1 : x > 0.25 ? 1 : (target ? Math.sign(this.mouse.x) || 1 : 1)) : 0; this.charge = 0; if (pull) this.lock = { p: target, t: 0.3 }; if (finger) this.touch.fired(); }
    this.loading(now, active, dt, s); if (hit('tackle')) s.t++; if (hit('trick')) s.k++;
    this.was = now;
    if (g) { this.pads.a = !!g.buttons[0]?.pressed; this.pads.b = !!g.buttons[1]?.pressed; for (const [n, i] of SIDES) this.pads[n] = !!g.buttons[i]?.pressed; const start = !!g.buttons[9]?.pressed, menu = start && !this.pads.start; this.pads.start = start; if (menu) this.onMenu?.(); }      // „Start“/„Options“ öffnet die Pause; geschlossen wird sie in menu()
    return { target, tap, usesPad: padUsed };
  }

  /** Flacher und hoher Pass: Drücken lädt, Loslassen spielt ab. Schuss, Tackling oder der andere Pass brechen ab, ebenso jede Unterbrechung des Spiels. */
  loading(now, active, dt, s) {
    for (const k of ['pass', 'high']) if (now[k] && !this.was[k] && active) this.load = { k, t: 0 };
    const l = this.load; if (!l) return; if (!active || (now[l.k] && this.was[l.k] && ((now.shoot && !this.was.shoot) || (now.tackle && !this.was.tackle)))) { this.load = null; return; }
    if (now[l.k]) { l.t = Math.min(PASS_TIME, l.t + dt); return; }
    s.pp = this.power; s[l.k === 'pass' ? 'p' : 'hp']++; this.load = null;
  }

  /** Menübedienung per Controller. side(Richtung, hintere Taste): Schultertasten, zum Beispiel für Reiter */
  menu(buttons, back, side) {
    this.hits = {}; this.load = null; this.touch?.clear();
    const g = this.pad(), c = this.capture; if (!g) return;
    if (c) {                                                                // neue Controller-Taste wird gesucht
      const i = g.buttons.findIndex((b, j) => b.pressed && !this.held[j]); g.buttons.forEach((b, j) => { if (!b.pressed) this.held[j] = false; });
      if (i < 0) return;
      for (const n of ['start', 'a', 'b', 'up', 'down', 'left', 'right']) this.pads[n] = true;      // dieser Druck bedient nicht zugleich das Menü
      if (i === 9) this.finish(false);
      else if (c.slot !== 'pad') this.finish(false, 'Bitte eine Taste an Tastatur oder Maus drücken');
      else if (PAD_BLOCKED.includes(i) || i > 15) this.finish(false, 'Diese Taste ist reserviert');
      else this.finish(true, this.assignPad(c.action, i));
      return;
    }
    const once = (n, v) => { const r = v && !this.pads[n]; this.pads[n] = v; return r; }, b = i => !!g.buttons[i]?.pressed;
    if (once('start', b(9))) { this.onMenu?.(); return; }
    if (once('b', b(1))) back?.();
    for (const [n, i, d, far] of SIDES) if (once(n, b(i))) side?.(d, far);
    if (!buttons.length) return;
    const move = (once('down', b(13) || g.axes[1] > 0.6) ? 1 : 0) - (once('up', b(12) || g.axes[1] < -0.6) ? 1 : 0) + (once('right', b(15)) ? 1 : 0) - (once('left', b(14)) ? 1 : 0);
    if (move) { this.focus = (Math.max(0, buttons.indexOf(document.activeElement)) + move + buttons.length) % buttons.length; buttons[this.focus].focus(); }
    if (once('a', b(0))) (buttons.includes(document.activeElement) ? document.activeElement : buttons[0]).click();
  }

  help() {
    const t = this.padType, l = a => this.label(a), move = ['up', 'left', 'down', 'right'].map(a => this.key(a));
    const rest = [[l('shoot') + ' halten', 'Schuss'], [l('pass') + ' halten', 'Pass'], [l('high') + ' halten', 'Hoher Pass'], [l('tackle'), 'Tackling'], [l('trick') + ' + Richtung', 'Trick'], [l('close') + ' halten', 'Eng führen'], [l('curve') + ' + Schuss', 'Effet'], [l('ask'), 'Pass anfordern']];
    if (t) return [['Stick', 'Bewegen'], [l('sprint'), 'Sprint'], ...rest, [t === 'ps' ? 'Options' : 'Start', 'Menü']];
    return [[move.join(move.every(m => m.length === 1) ? '' : ' '), 'Bewegen'], [l('sprint'), 'Sprint'], ['Maus', 'Zielen'], ...rest, ['Esc', 'Menü']];
  }
}
