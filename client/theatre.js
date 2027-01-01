// Abspieler für Torszenen nach dem Spiel: Pause, Zeitleiste, Spulen, Zeitlupe, vier Kameras.
// Er spielt nur fertige Szenen des Servers ab (shared/film.js). Er kennt weder Match noch Netz und kann deshalb nichts auslösen: kein Tor, keine Punkte, keine Eingabe ans Spiel.
import { clamp } from '../shared/core.js';
import { LENSES, lens } from './lenses.js';
import { frameAt, unpack } from './replay.js';
import { icon } from './icons.js';
import { esc } from './views.js';

const SLOW = 0.3, AUTO = 'auto', WARM = 0.8;                  // WARM: so viele Sekunden vor dem Sprungziel werden unsichtbar durchlaufen, damit jede Bewegung an der richtigen Stelle steht
export const CAMS = [[AUTO, 'Regie'], ...LENSES];

/** Zustand des Abspielers, ohne Browser (test/theatre.test.js). */
export class Projector {
  constructor(clips, mode) { Object.assign(this, { clips, mode, i: -1, o: null, t: 0, run: false, slow: false, cam: AUTO, cut: 0, jump: true, done: false }); }
  /** Szene wählen. Es ist immer nur eine ausgepackt. */
  load(i) { this.i = clamp(i, 0, this.clips.length - 1); this.o = unpack(this.clips[this.i], this.mode); if (!this.o) return false; this.start = Math.max(0, this.o.eye.kick.t - 1.9); this.t = this.start; this.run = true; this.done = false; this.slow = false; this.land(); return true; }
  free() { this.o = null; this.run = false; }
  land() { this.cut++; this.jump = true; }
  get length() { return this.o ? this.o.end - this.start : 0; }
  get at() { return this.o ? clamp((this.t - this.start) / this.length, 0, 1) : 0; }
  seek(part) { if (!this.o) return; this.t = this.start + clamp(part, 0, 1) * this.length; this.done = this.t >= this.o.end - 1e-6; if (this.done) this.run = false; this.land(); }
  step(sec) { this.seek(this.at + sec / (this.length || 1)); }
  toggle() { if (!this.o) return; if (this.done || this.t >= this.o.end - 1e-6) { this.t = this.start; this.done = false; this.land(); this.run = true; } else this.run = !this.run; }
  pick(cam) { if (!CAMS.some(c => c[0] === cam)) return; this.cam = cam; this.land(); }
  turn(d) { const k = CAMS.findIndex(c => c[0] === this.cam); this.pick(CAMS[(k + d + CAMS.length) % CAMS.length][0]); }
  /** Regie: Übertragung bis kurz vor dem Schuss, dann reihum eine der nahen Kameras, der Schuss in Zeitlupe. */
  plan() { const s = this.o.eye.kick.t; if (this.t < s - 0.25) return ['tv', 1]; return [['net', 'kino', 'nah'][this.i % 3], this.t < this.o.at + 0.25 ? 0.42 : 0.8]; }
  /** Nächstes Bild: { v, dt, cam, cues, net, warm } · dt: verstrichene Zeit in der Szene (fast 0 in der Pause) · warm: Bilder zum Anlaufen nach einem Sprung */
  frame(dt, aspect) {
    const o = this.o; if (!o) return null; const auto = this.cam === AUTO, [name, pace] = auto ? this.plan() : [this.cam, 1], from = this.t; if (this.run) { this.t = Math.min(o.end, this.t + dt * (this.slow ? SLOW : pace)); if (this.t >= o.end) { this.run = false; this.done = true; } }
    const jumped = this.jump || name !== this.name; if (jumped) { if (!this.jump) this.cut++; this.jump = false; this.name = name; } const moved = this.t > from, hit = t => moved && t > from && t <= this.t;
    const warm = jumped ? Array.from({ length: Math.ceil(Math.min(WARM, this.t) * 30) }, (_, k, a) => frameAt(o, this.t - (Math.ceil(Math.min(WARM, this.t) * 30) - k) / 30)) : null;
    return { v: frameAt(o, this.t), dt: Math.max(1e-4, this.t - from), cues: moved ? o.cues.filter(c => hit(c.t)) : [], net: o.k === 'goal' && hit(o.at), warm, cam: { mode: 'scene', key: 'film' + this.cut, slow: this.cut, panX: 0, panY: 0, dir: 1, ...lens(name, o.eye, this.t, aspect) } };
  }
}

/** Bedienung. app: { $, show, world, sound, res, open(), close() } · open/close stellen den Platz des Matches bereit und räumen ihn wieder ab */
export function createTheatre(app) {
  const { $ } = app; let p = null, drag = false, was = false, old = ''; const on = () => app.screen() === 'film' && !!p?.o;
  const label = c => { const r = app.res(), who = j => r.rep.pl[j]?.n ?? '', save = c.k === 'save'; return [save ? `Parade ${who(c.gk)}` : c.own ? `Eigentor ${who(c.by)}` : `Tor ${who(c.by)}`, r.duel ? `Schuss ${c.sec + 1} · ${c.sc[0]} : ${c.sc[1]}` : `${Math.floor(Math.max(0, c.sec) / 60) + 1}. Minute · ${c.sc[0]} : ${c.sc[1]}`]; };
  const draw = () => {
    if (!p) return; const c = p.clips[p.i], [a, b] = label(c); $('#filmName').innerHTML = `<b>${esc(a)}</b><span>${esc(b)}</span>`; $('#filmCams').innerHTML = CAMS.map(([id, n]) => `<button data-a="filmCam:${id}" class="${p.cam === id ? 'on' : ''}" aria-pressed="${p.cam === id}">${n}</button>`).join('');
    $('#filmNr').textContent = `${p.i + 1} von ${p.clips.length}`; for (const [id, off] of [['#filmPrev', p.i < 1], ['#filmNext', p.i >= p.clips.length - 1]]) $(id).disabled = off; const s = $('#filmSlow'); s.classList.toggle('on', p.slow); s.setAttribute('aria-pressed', p.slow); $('#filmGoal').style.left = `${(p.o.at - p.start) / p.length * 100}%`; old = ''; play();
  };
  const play = () => { const k = p.run ? 'pause' : 'play'; if (k === old) return; old = k; const b = $('#filmPlay'); b.innerHTML = icon(k); b.setAttribute('aria-label', p.run ? 'Pause' : 'Abspielen'); };
  const load = i => { if (p.load(i)) draw(); else { app.say('Diese Szene lässt sich nicht abspielen.'); shut(); } };
  const free = () => { p?.free(); p = null; drag = false; }, shut = () => { if (p) { free(); app.close(); } };
  const bar = $('#filmBar'), set = () => { p.seek(bar.value / 1000); play(); };
  bar.oninput = () => { if (on()) set(); }; bar.onpointerdown = () => { if (!on()) return; drag = true; was = p.run && !p.done; p.run = false; }; for (const e of ['pointerup', 'pointercancel']) bar.addEventListener(e, () => { if (drag && p) { drag = false; if (was && !p.done) p.run = true; play(); } });
  const act = {
    film: i => { const r = app.res(); if (!r?.clips?.length) return; p = new Projector(r.clips, r.rep.mode); app.open(r); load(+i || 0); $('#filmPlay').focus({ preventScroll: true }); },
    filmPlay: () => { if (on()) { p.toggle(); play(); } }, filmStep: v => { if (on()) { p.step(+v); play(); } }, filmSlow: () => { if (on()) { p.slow = !p.slow; draw(); } }, filmCam: c => { if (on()) { p.pick(c); draw(); } }, filmGo: d => { if (on()) load(p.i + +d); }, filmShut: shut,
  };
  const KEYS = { Space: () => act.filmPlay(), ArrowLeft: () => act.filmStep(-0.5), ArrowRight: () => act.filmStep(0.5), KeyS: () => act.filmSlow(), KeyC: () => { p.turn(1); draw(); }, KeyN: () => act.filmGo(1), KeyP: () => act.filmGo(-1), Home: () => { p.seek(0); play(); } };
  addEventListener('keydown', e => { if (!on() || e.ctrlKey || e.metaKey || e.altKey) return; const n = /^Digit([1-5])$/.exec(e.code)?.[1], f = n ? () => act.filmCam(CAMS[n - 1][0]) : KEYS[e.code]; if (!f) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat || e.code.startsWith('Arrow')) f(); }, true);
  return {
    act, free, get on() { return on(); }, back() { if (!on()) return false; shut(); return true; },
    /** Schultertasten: L1/R1 wechseln die Kamera, L2/R2 spulen. */
    side(d, far) { if (far) act.filmStep(d * 0.5); else { p.turn(d); draw(); } },
    /** Einmal je Bild. Liefert { v, dt, cam } für world.render oder null. */
    frame(dt, aspect) {
      if (!on()) return null; const f = p.frame(dt, aspect); if (f.warm) app.world().rewind(f.warm, f.cam.slow); for (const c of f.cues) if (c.type !== 'goal') { const w = ['tackle', 'trick'].includes(c.type) ? f.v.p[c.who] : null; if (p.cam !== AUTO || p.run) app.sound[c.type]?.(c.type === 'bounce' ? 3 : 8, w || f.v.b); } if (f.net) { app.sound.goal(1, f.v.b); f.cam.net = true; }
      if (!drag) { const v = Math.round(p.at * 1000); if (+bar.value !== v) bar.value = v; } play(); return f;
    },
  };
}
