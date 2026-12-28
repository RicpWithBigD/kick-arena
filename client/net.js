// Verbindung zum Server mit automatischem Wiederverbinden.
export class Net {
  constructor(on) { this.on = on; this.ws = null; this.id = ''; this.tries = 0; this.ping = 0; this.waiting = []; try { this.token = sessionStorage.getItem('ka_token') || ''; } catch { this.token = ''; } }

  url() { const q = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && new URLSearchParams(location.search).get('server'); return q && /^wss?:\/\//.test(q) ? q : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`; }
  /** Schlüssel des Profils: liegt nur in diesem Browser, der Server kennt nur einen Fingerabdruck davon. */
  key() { try { return localStorage.getItem('ka_key') || this.own || ''; } catch { return this.own || ''; } }
  /** Neu anmelden, z. B. nachdem ein anderes Profil übernommen wurde. */
  renew() { this.token = ''; try { sessionStorage.removeItem('ka_token'); } catch { /* egal */ } this.send('leave'); this.rest(); this.wake(); }
  get online() { return this.ws?.readyState === 1 && !!this.id; }

  connect() {
    if (this.ws && this.ws.readyState < 2) return;
    let ws; try { ws = new WebSocket(this.url()); } catch { this.retry(); return; }
    this.ws = ws; this.rx = performance.now();
    ws.onopen = () => { ws.send(JSON.stringify({ k: 'hello', d: { token: this.token, key: this.key() } })); };
    ws.onmessage = e => {
      if (this.ws !== ws) return; this.rx = performance.now();
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.k === 'hi') { if (m.d.key) this.own = m.d.key; this.id = m.d.id; this.token = m.d.token; this.tries = 0; try { sessionStorage.setItem('ka_token', this.token); } catch { /* privater Modus */ } this.on.hi?.(m.d); this.on.state?.(true, m.d.resumed); this.beat(); this.waiting.splice(0).forEach(f => f(true)); }
      else if (m.k === 'pong') this.ping = Math.round(performance.now() - m.d.t);
      else this.on[m.k]?.(m.d, m.me);
    };
    ws.onclose = e => {
      if (this.ws !== ws) return;
      if (e?.code === 4001) { this.token = ''; this.on.err?.('Das Spiel wurde in einem anderen Tab fortgesetzt.'); }
      this.ws = null; this.id = ''; clearInterval(this.timer); this.on.state?.(false); this.waiting.splice(0).forEach(f => f(false)); this.retry();
    };
  }

  beat() { clearInterval(this.timer); const f = () => {
      const ws = this.ws; if (ws && performance.now() - this.rx > 4500) { const end = ws.onclose; ws.onclose = null; end(); try { ws.close(); } catch { /* schon zu */ } return; }   // Leitung tot, ohne dass der Browser es merkt
      this.send('ping', { t: performance.now() });
    }; f(); this.timer = setInterval(f, 2000); }
  retry() { clearTimeout(this.again); this.again = setTimeout(() => this.connect(), Math.min(8000, 600 * 1.7 ** this.tries++)); }
  ready() { if (this.online) return Promise.resolve(true); this.tries = 0; this.connect(); return new Promise(ok => { this.waiting.push(ok); setTimeout(() => ok(this.online), 5000); }); }
  /** Vergessene Tabs im Hintergrund trennen, damit ein kostenloser Server schlafen darf. Beim Zurückkehren sofort wieder verbinden. */
  rest() { clearInterval(this.timer); clearTimeout(this.again); const ws = this.ws; this.ws = null; this.id = ''; if (ws) { ws.onclose = null; ws.close(); } }
  wake() { if (this.ws && this.ws.readyState < 2) return; this.tries = 0; clearTimeout(this.again); this.connect(); }
  send(k, d) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ k, d })); }
}
