/* ============================================================
   Card Crest — scripts/prerender/server.mjs
   A tiny static file server that mimics how vercel.json serves the
   live site: an exact file if one exists, otherwise the app shell
   (index.html) so the client-side router can take over. Used only
   by prerender.mjs in CI, never by the deployed site itself.
   ============================================================ */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..', '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
};

function tryFile(p) {
  try { return fs.statSync(p).isFile() ? p : null; }
  catch (e) { return null; }
}

export function startServer(port) {
  const server = http.createServer((req, res) => {
    var urlPath = decodeURIComponent(req.url.split('?')[0]);
    var safePath = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
    var direct = path.join(ROOT, safePath);

    var filePath = tryFile(direct)
      || tryFile(direct + '.html')
      || tryFile(path.join(direct, 'index.html'))
      || path.join(ROOT, 'index.html');

    fs.readFile(filePath, function (err, data) {
      if (err) { res.writeHead(500); return res.end('Server error'); }
      var ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise(function (resolve) {
    server.listen(port, function () { resolve(server); });
  });
}
