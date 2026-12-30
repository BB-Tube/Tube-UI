// Tiny static server with no dependencies: `npm run dev`, then open the printed address.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { networkInterfaces } from 'node:os';
const root = new URL('.', import.meta.url).pathname, port = Number(process.env.PORT) || 5180;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  const file = join(root, path.endsWith('/') ? path + 'index.html' : path);
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  try { res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' }).end(await readFile(file)); }
  catch { res.writeHead(404).end('Not found'); }
}).listen(port, '0.0.0.0', () => {
  console.log(`Simulator on this computer:  http://localhost:${port}`);
  for (const nets of Object.values(networkInterfaces())) for (const n of nets) if (n.family === 'IPv4' && !n.internal) console.log(`On your phone (same Wi-Fi):  http://${n.address}:${port}`);
});
