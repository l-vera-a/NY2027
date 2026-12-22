// Локальный сервер без зависимостей: node tools/serve.mjs [порт]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.argv[2] || process.env.PORT || 8027);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4',
  '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.json': 'application/json', '.md': 'text/markdown; charset=utf-8' };

createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(root, path));
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  try {
    if (!(await stat(file)).isFile()) throw 0;
    const data = await readFile(file), head = { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'Accept-Ranges': 'bytes' };
    const part = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');      // видео браузер качает частями
    if (part && +part[1] < data.length) {
      const from = +part[1], to = Math.min(part[2] ? +part[2] : Infinity, data.length - 1);
      res.writeHead(206, { ...head, 'Content-Range': `bytes ${from}-${to}/${data.length}`, 'Content-Length': to - from + 1 });
      res.end(data.subarray(from, to + 1));
      return;
    }
    res.writeHead(200, { ...head, 'Content-Length': data.length });
    res.end(data);
  } catch { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Не найдено'); }
}).listen(port, '0.0.0.0', () => console.log(`«Ну что, в 2027?» → http://localhost:${port}/`));
