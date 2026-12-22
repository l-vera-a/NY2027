// Версии файлов в index.html: node tools/stamp.mjs — запускать после любых правок в game/ или мультфильма.
// Версия — отпечаток содержимого, поэтому после обновления сайта браузер берёт из кэша только то,
// что не менялось, и никогда не смешивает старые файлы с новыми.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), page = join(root, 'index.html');
// Переводы строк Windows на версию не влияют.
const content = f => f.endsWith('.mp4') ? readFileSync(join(root, f)) : readFileSync(join(root, f), 'utf8').replace(/\r/g, '');
const versioned = f => `${f}?v=${createHash('sha1').update(content(f)).digest('hex').slice(0, 8)}`;

export function stamp(html) {
  const scripts = readdirSync(join(root, 'game')).filter(f => f.endsWith('.js')).sort().map(f => 'game/' + f);
  // Скрипты импортируют друг друга по простым именам, адрес с версией подставляет эта карта.
  const map = JSON.stringify({ imports: Object.fromEntries(scripts.map(f => ['./' + f, './' + versioned(f)])) }, null, 2);
  return html
    .replace(/(<script type="importmap">)[^]*?(<\/script>)/, (_, a, b) => `${a}\n${map}\n${b}`)
    .replace(/(src|href)="(game\/[\w.-]+\.(?:js|css)|assets\/[\w.-]+\.mp4)(?:\?v=\w+)?"/g, (_, attr, f) => `${attr}="${versioned(f)}"`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const html = readFileSync(page, 'utf8'), next = stamp(html);
  if (next !== html) writeFileSync(page, next);
  console.log(next === html ? 'Версии уже актуальны' : 'Версии в index.html обновлены');
}
