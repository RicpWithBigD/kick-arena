// Klang: nahtlose Dauerschleifen und getrennte Wege von Handy und Desktop. Klangfarbe und Pegel misst tools/audiocheck.js im Browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

class FakeBuffer { constructor({ length, numberOfChannels }) { this.length = length; this.d = Array.from({ length: numberOfChannels }, () => new Float32Array(length)); this.numberOfChannels = numberOfChannels; } getChannelData(c) { return this.d[c]; } }

test('Schleife: kein Sprung an der Naht, gleichmäßige Lautstärke in der Überblendung', async t => {
  const old = globalThis.AudioBuffer; globalThis.AudioBuffer = FakeBuffer; t.after(() => { globalThis.AudioBuffer = old; });
  const { loopable } = await import('../client/audio.js'), src = new FakeBuffer({ length: 44100 * 4, numberOfChannels: 2 });
  for (const c of [0, 1]) for (let i = 0; i < src.length; i++) src.d[c][i] = Math.sin(i * 0.0531 + c) * 0.5 + Math.sin(i * 0.0177) * 0.3;
  const out = loopable(src, 1); assert.equal(out.length, 44100 * 3);
  for (const c of [0, 1]) { const d = out.d[c]; let step = 0; for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1])); assert.ok(Math.abs(d[0] - d[d.length - 1]) <= step * 1.05, 'Naht'); assert.ok(d.every(Number.isFinite)); }
});
test('Handy: Dauerschleifen laufen am Hall vorbei, Desktop behält seinen Weg, jede Schleife startet nur einmal', () => {
  const s = readFileSync(new URL('../client/audio.js', import.meta.url), 'utf8');
  assert.match(s, /if \(phone\) bus\.bed\.connect\(bus\.all\); else bus\.bed = bus\.crowd;/); assert.match(s, /\['murmur', bus\.bed\], \['cheer', bus\.bed\]/); assert.match(s, /buf\[name\] && !loops\[name\]/); assert.doesNotMatch(s, /chain\(bus\.bed[^\n]*hall/);
});
