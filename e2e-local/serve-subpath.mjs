// Serves dist/ under /driftline/ (like GitHub Pages) on :5392. Tests can stop it to simulate going offline via context.setOffline.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, normalize } from 'node:path';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const root = join(process.cwd(), 'dist');
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/healthz') { res.end('ok'); return; }
  if (!url.pathname.startsWith('/driftline/')) { res.statusCode = 404; res.end(); return; }
  let rel = normalize(decodeURIComponent(url.pathname.slice('/driftline/'.length)) || '.'); if (rel === '.' || rel.endsWith('/')) rel = join(rel, 'index.html');
  try { const b = await readFile(join(root, rel)); res.setHeader('content-type', types[extname(rel)] ?? 'application/octet-stream'); res.end(b); }
  catch { res.statusCode = 404; res.end('not found'); }
}).listen(5392);
