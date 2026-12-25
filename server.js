// Tiny static server for the app (no dependencies): node server.js, then open http://localhost:8027
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const local = path.resolve((process.env.TRACKER_DATA || '~/Library/Application Support/Player Tracker/data').replace(/^~/, os.homedir())); // the player tracker's data, outside the repo
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'app');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8' };
const port = +process.env.PORT || 8027;
http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(req.url.split('?')[0]); } catch (e) { /* such as /%E0 */ }
  if (!url || url.includes('\0')) { res.writeHead(400); return res.end('bad address'); }
  const [base, rel] = url.startsWith('/local/') ? [local, url.slice(7)] : [root, url === '/' ? 'index.html' : url];
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
}).listen(port, '127.0.0.1', () => console.log(`Mock Draft 2027 running at http://localhost:${port}`));
