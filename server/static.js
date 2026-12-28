// Liefert ausschließlich freigegebene Ordner aus.
import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MOUNTS = [
  ['/client/', path.join(ROOT, 'client')],
  ['/shared/', path.join(ROOT, 'shared')],
  ['/vendor/three/build/', path.join(ROOT, 'node_modules/three/build')],
  ['/vendor/three/addons/', path.join(ROOT, 'node_modules/three/examples/jsm')],
];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.bin': 'application/octet-stream', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };
const TEXT = new Set(['.html', '.js', '.css', '.svg', '.json', '.bin', '.glb']);
const zipped = new Map(), pack = promisify(gzip);          // nebenläufig, damit laufende Matches nicht stocken

/** Schutz des Profilschlüssels im Browser: Es läuft nur Code von diesem Server und das, was fest in der Seite steht. Eingeschleuste Skripte, fremde Rahmen und fremde Formulare sind gesperrt. "unsafe-eval" braucht der Modellentpacker (WebAssembly) in älteren Safari-Versionen. */
function guard(html) {
  const own = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${createHash('sha256').update(m[1].replace(/\r\n/g, '\n')).digest('base64')}'`).join(' ');
  return `default-src 'self'; script-src 'self' 'unsafe-eval' ${own}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' data: blob: ws: wss:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
}

export function resolveFile(url) {
  let p;
  try { p = decodeURIComponent(url.split('?')[0]); } catch { return null; }
  if (p === '/' || p === '/index.html') p = '/client/index.html'; else if (p === '/audiotest') p = '/client/audiotest.html'; else if (p === '/moderation') p = '/client/mod/index.html';
  if (p.includes('\0') || p.includes('\\')) return null;
  for (const [prefix, dir] of MOUNTS) {
    if (!p.startsWith(prefix)) continue;
    const file = path.join(dir, p.slice(prefix.length));
    return file.startsWith(dir + path.sep) && TYPES[path.extname(file)] ? file : null;
  }
  return null;
}

export async function serve(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  if (req.url === '/health' || req.url === '/health/') { res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok'); return; }
  const file = resolveFile(req.url);
  try {
    if (!file) throw new Error('nicht gefunden');
    const info = await stat(file), tag = `"${info.size}-${Math.floor(info.mtimeMs)}"`, ext = path.extname(file);
    const head = { 'Content-Type': TYPES[ext], 'Cache-Control': /^\/(vendor|client\/assets)\//.test(req.url) ? 'public, max-age=3600' : 'no-cache', 'Referrer-Policy': 'same-origin', ETag: tag, 'X-Content-Type-Options': 'nosniff', Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, head).end(); return; }
    let body = await readFile(file); if (ext === '.html') head['Content-Security-Policy'] = guard(body.toString('utf8'));
    if (TEXT.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      let z = zipped.get(file);
      if (!z || z.tag !== tag) { z = { tag, body: await pack(body) }; zipped.set(file, z); }
      body = z.body; head['Content-Encoding'] = 'gzip';
    }
    head['Content-Length'] = body.length;
    res.writeHead(200, head).end(req.method === 'HEAD' ? undefined : body);
  } catch { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Nicht gefunden'); }
}
