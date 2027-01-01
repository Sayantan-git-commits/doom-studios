// Shows dist/ the way Vercel does: /scenes opens scenes.html. Run: node preview.mjs [port]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist'), port = +process.argv[2] || 4173;
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
http.createServer((q, s) => { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = [u === '/' ? '/index.html' : u, u + '.html'].map(p => path.join(ROOT, p)).find(p => p.startsWith(ROOT) && fs.existsSync(p) && fs.statSync(p).isFile()); const file = f || path.join(ROOT, '404.html'), size = fs.statSync(file).size, r = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), h = { 'content-type': T[path.extname(file)] || 'application/octet-stream', 'accept-ranges': 'bytes' };
  if (r) { const a = +r[1], b = r[2] ? +r[2] : size - 1; s.writeHead(206, { ...h, 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1 }); return fs.createReadStream(file, { start: a, end: b }).pipe(s); }
  s.writeHead(f ? 200 : 404, { ...h, 'content-length': size }); fs.createReadStream(file).pipe(s); }).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
