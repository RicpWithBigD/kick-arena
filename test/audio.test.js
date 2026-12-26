// Klang: Publikumsaufnahmen vorhanden und ausgeliefert, nahtlose Schleifen, kein berechnetes Publikum mehr. Klangwerte misst tools/audiocheck.js im Browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { CROWD, CROWD_V, LOOPS, LEAD, crowdUrl, loopable } from '../client/audio.js';
import { resolveFile } from '../server/static.js';
import { createApp } from '../server/app.js';

const dir = new URL('../client/assets/crowd/', import.meta.url), files = Object.values(CROWD).flat(), source = readFileSync(new URL('../client/audio.js', import.meta.url), 'utf8');
/** Dauer einer MP3-Datei aus ihren Rahmen (MPEG-1 Layer 3, 48 kHz). */
function seconds(b) {
  const kbit = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]; let i = 0, n = 0; if (b.toString('latin1', 0, 3) === 'ID3') i = 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]);
  while (i + 4 < b.length) { assert.ok(b[i] === 0xff && (b[i + 1] & 0xfe) === 0xfa, 'MP3-Rahmen'); assert.equal((b[i + 2] >> 2) & 3, 1, '48 kHz'); i += Math.floor(144000 * kbit[b[i + 2] >> 4] / 48000) + ((b[i + 2] >> 1) & 1); n++; } return n * 1152 / 48000;
}

test('Publikumsdateien: vollständig, klein genug, Lizenz dokumentiert und im Spiel genannt', () => {
  assert.deepEqual(readdirSync(dir).filter(f => f.endsWith('.mp3')).sort(), files.map(f => f + '.mp3').sort()); let sum = 0; for (const f of files) sum += statSync(new URL(f + '.mp3', dir)).size; assert.ok(sum < 2e6, `${sum}`);
  for (const f of ['../client/assets/crowd/LIZENZEN.md', '../client/index.html', '../client/audiotest.html']) assert.match(readFileSync(new URL(f, import.meta.url), 'utf8'), /Torsten Nilsson[\s\S]*CC BY 4\.0/, f);
});
test('Schleifen: Überhang reicht auf beiden Seiten für jeden MP3-Dekoder', () => {
  for (const [name, len] of Object.entries(LOOPS)) { const s = seconds(readFileSync(new URL(CROWD[name][0] + '.mp3', dir))); assert.ok(s >= len + 0.5 && s < len + 0.65, `${name} ${s}`); assert.ok(LEAD > 0.1 && LEAD + len < len + 0.5); }
});
test('Kein berechnetes Publikum mehr, kein Dauerhall, jede Schleife startet nur einmal', () => {
  assert.doesNotMatch(source, /voices\(|people\(|VOWEL/); assert.doesNotMatch(source, /chain\(bus\.crowd/); assert.match(source, /buf\[name\] && !loops\[name\]/);
});
test('Auslieferung: richtiger Typ, Version in der Adresse, Testansicht erreichbar', async t => {
  const app = createApp({ log: () => {} }); await new Promise(r => app.http.listen(0, '127.0.0.1', r)); t.after(() => app.close()); const at = 'http://127.0.0.1:' + app.http.address().port;
  for (const f of files) { const u = new URL(crowdUrl(f)); assert.equal(u.searchParams.get('v'), String(CROWD_V)); const r = await fetch(`${at}/client/assets/crowd/${f}.mp3${u.search}`); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'audio/mpeg'); assert.equal((await r.arrayBuffer()).byteLength, statSync(new URL(f + '.mp3', dir)).size); }
  const page = await fetch(at + '/audiotest'); assert.equal(page.status, 200); assert.match(await page.text(), /Publikum testen/); assert.equal(page.headers.get('cache-control'), 'no-cache'); assert.ok(resolveFile('/audiotest'));
});
test('Berechnete Schleife (Regen): kein Sprung an der Naht', t => {
  const old = globalThis.AudioBuffer; t.after(() => { globalThis.AudioBuffer = old; }); globalThis.AudioBuffer = class { constructor({ length, numberOfChannels }) { this.length = length; this.d = Array.from({ length: numberOfChannels }, () => new Float32Array(length)); } getChannelData(c) { return this.d[c]; } };
  const src = new AudioBuffer({ length: 44100 * 4, numberOfChannels: 2 }); for (const c of [0, 1]) for (let i = 0; i < src.length; i++) src.d[c][i] = Math.sin(i * 0.0531 + c) * 0.5;
  const out = loopable(src, 1); assert.equal(out.length, 44100 * 3); for (const d of out.d) { let step = 0; for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1])); assert.ok(Math.abs(d[0] - d[d.length - 1]) <= step * 1.05); }
});
test('Handy: kein Live-Hall im Match, Hall je Geräusch vorberechnet, Lautstärkebefehle gebremst', () => {
  assert.match(source, /if \(!hall && buf\.hall && !phone\)/); assert.match(source, /if \(phone\) await jobs\([^\n]*echo\(k\)/); assert.equal(source.match(/ctx\.createConvolver\(\)/g).length, 1); assert.match(source, /g\.next = t \+ 0\.5/);
});
