// Yerel deneme sunucusu: node tools/serve.mjs -> http://localhost:4173
import http from 'node:http'; import fs from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url))), T = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', webp: 'image/webp', woff2: 'font/woff2', ttf: 'font/ttf' };
http.createServer(async (q, r) => {
  try { let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html'; const f = path.join(root, p); if (!f.startsWith(root + path.sep)) throw 0; const b = await fs.readFile(f); r.writeHead(200, { 'content-type': (T[path.extname(f).slice(1)] || 'application/octet-stream') + ';charset=utf-8', 'cache-control': 'no-store' }); r.end(b); } catch { r.writeHead(404); r.end('yok'); }
}).listen(4173, '127.0.0.1');
