// Сквозная проверка в браузере: node tests/e2e.mjs
// Поднимает локальный сервер, проходит игру мышью (компьютер) и пальцем (телефон).
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8099;
const server = spawn(process.execPath, [join(root, 'tools/serve.mjs'), String(PORT)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 500));

let failed = 0, passed = 0;
const check = (name, ok, detail = '') => {
  if (ok) { passed++; console.log('  ✓ ' + name); } else { failed++; console.log('  ✗ ' + name + (detail ? ' — ' + detail : '')); }
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function run(label, ctxOpts, input) {
  console.log(`\n${label}`);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`http://localhost:${PORT}/`);
  const cdp = input === 'touch' ? await ctx.newCDPSession(page) : null;

  const st = () => page.evaluate(() => ({ trail: __ny2027.S.walker.trail.join('-'), stage: __ny2027.S.walker.stage, mode: __ny2027.S.mode }));
  const scr = n => page.evaluate(n => __ny2027.toScreen(n), n);
  const toast = () => page.$eval('#toast', t => t.classList.contains('show') ? t.textContent : '');

  // Жест: нажать в первой точке, провести через остальные, отпустить.
  async function gesture(points, { release = true } = {}) {
    // Жест начинается с конца линии (там, где игрок её «берёт»), если не задано иное.
    const pts = [];
    for (const [i, p] of points.entries()) pts.push(typeof p !== 'string' ? p : await scr(i === 0 ? '@head' : p));
    if (input === 'mouse') {
      await page.mouse.move(...pts[0]); await page.mouse.down();
      for (let i = 1; i < pts.length; i++) {
        const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        await page.mouse.move(...pts[i], { steps: Math.max(2, Math.round(d / 6)) });
      }
      if (release) await page.mouse.up();
    } else {
      const tp = ([x, y]) => [{ x, y, id: 1 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(pts[0]) });
      let prev = pts[0];
      for (let i = 1; i < pts.length; i++) {
        const d = Math.hypot(pts[i][0] - prev[0], pts[i][1] - prev[1]), n = Math.max(2, Math.round(d / 6));
        for (let k = 1; k <= n; k++) {
          const p = [prev[0] + (pts[i][0] - prev[0]) * k / n, prev[1] + (pts[i][1] - prev[1]) * k / n];
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(p) });
        }
        prev = pts[i];
      }
      if (release) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
  }
  async function tapNode(node) {
    const [x, y] = await scr(node);
    if (input === 'mouse') await page.mouse.click(x, y);
    else {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
  }
  // Резкий бросок одним событием (проверка «прыжка через стену»).
  async function fling(a, b) {
    const A = await scr(a), B = await scr(b);
    if (input === 'mouse') { await page.mouse.move(...A); await page.mouse.down(); await page.mouse.move(...B, { steps: 1 }); await page.mouse.up(); }
    else {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: A[0], y: A[1], id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: B[0], y: B[1], id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
  }
  const waitPlay = async () => { for (let i = 0; i < 60; i++) { if ((await st()).mode === 'play') return; await sleep(100); } };

  check('заставка: заголовок, подпись, кнопка «Пойти»', await page.evaluate(() =>
    document.querySelector('.title').textContent.replace(/\s/g, ' ') === 'Ну что, в 2027?' &&
    document.querySelector('.subtitle').textContent === 'Маршрут построен. Но это не точно.' &&
    document.querySelector('#go').textContent === 'Пойти'));
  // Звук
  await page.click('#splash .sound-toggle');
  check('переключатель звука выключает', await page.$eval('#splash .sound-toggle', b => b.getAttribute('aria-pressed')) === 'false');
  await page.click('#splash .sound-toggle');
  check('переключатель звука включает', await page.$eval('#splash .sound-toggle', b => b.getAttribute('aria-pressed')) === 'true');

  await page.click('#go'); await sleep(300);
  check('после «Пойти» открыта карта', await page.isVisible('#map'));

  // Касание не у конца линии ничего не делает
  await gesture([await scr('B'), await scr('D')]);
  check('касание в другом месте экрана не двигает линию', (await st()).trail === 'S');

  // Прыжок через стену
  await fling('S', 'Q');
  check('резкий бросок к Q не перепрыгивает стену', !(await st()).trail.includes('Q'), (await st()).trail);

  // Тупик a1 в состоянии 0
  await gesture(['S', 'A', 'a1']);
  check('тупик: появилась шутка', /По предварительным данным|осознания ошибки|Навигатор|План Б/.test(await toast()), await toast());
  await sleep(2600); await waitPlay();
  let s = await st();
  check('тупик: линия погасла до входа, состояние 0 сохранено', s.trail === 'S' && s.stage === 0, JSON.stringify(s));

  // Можно выбрать соседнюю развилку одним касанием, затем продолжить линию.
  await tapNode('A');
  check('касание соседней развилки проводит линию по одному ребру', (await st()).trail === 'S-A');
  await gesture(['A', 'B']);
  check('после отпускания линия остаётся', (await st()).trail === 'S-A-B', (await st()).trail);
  // Перестройка 1 — продолжаем с конца линии
  await gesture(['B', 'D']);
  s = await st();
  check('перестройка 1 (калитка) в точке D', s.stage === 1 && s.mode === 'frozen', JSON.stringify(s));
  check('реплика калитки', (await toast()).includes('2026-й его не согласовал'), await toast());
  await sleep(300);
  await gesture(['D', 'Q']);
  check('во время перестройки ввод заморожен', (await st()).trail === 'S-A-B-D');
  await waitPlay();
  // Закрытый проход
  await gesture(['D', 'P']);
  check('закрытый проход D→P не пускает', !(await st()).trail.includes('P'), (await st()).trail);
  check('линия не исчезла после выхода с дорожки', (await st()).trail.startsWith('S-A-B-D'));
  // Тупик m1 после перестройки 1
  await gesture(['D', 'Q', 'M', 'm1']);
  await sleep(2600); await waitPlay();
  s = await st();
  check('тупик m1: сброс к калитке, перестройка 1 сохранена', s.trail === 'S-A-B-D' && s.stage === 1, JSON.stringify(s));
  // До перестройки 2
  await gesture(['D', 'Q', 'M', 'F']);
  s = await st();
  check('перестройка 2 (поворот) в точке F', s.stage === 2, JSON.stringify(s));
  check('реплика поворота', (await toast()).includes('задним числом'), await toast());
  await waitPlay();
  check('после поворота закрытая дорожка исчезла, новая видна', await page.evaluate(() => {
    const r = [...document.querySelectorAll('.choice-road')];
    return r[2].getAttribute('opacity') === '0' && r[3].getAttribute('opacity') === '1';
  }));
  // Тупик f1
  await gesture(['F', 'f1']);
  await sleep(2600); await waitPlay();
  s = await st();
  check('тупик f1: сброс к повороту, состояние 2 сохранено', s.trail === 'S-A-B-D-Q-M-F' && s.stage === 2, JSON.stringify(s));
  // Старый путь через R закрыт
  await gesture(['F', 'R']);
  check('после поворота путь через мост R закрыт', !(await st()).trail.includes('R'), (await st()).trail);
  await gesture(['F', 'T', 'N', 'H']);
  s = await st();
  check('перестройка 3 (ограда) в точке H', s.stage === 3, JSON.stringify(s));
  check('реплика ограды', (await toast()).includes('Выход перенесли'), await toast());
  await waitPlay();
  // Пауза при сворачивании
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  check('сворачивание ставит на паузу', await page.evaluate(() => document.body.classList.contains('paused')));
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  // Короткий выход закрыт
  await gesture(['H', 'V']);
  check('короткий выход через V закрыт', !(await st()).trail.includes('V'));
  // Тупик n1 после всех перестроек, затем финал с нуля
  await gesture(['H', 'N', 'n1']);
  await sleep(2600); await waitPlay();
  s = await st();
  // Тупик n1 ответвляется до ограды (у N), поэтому линия гаснет до поворота F, а не вперёд до H.
  check('тупик n1 (до ограды): сброс к повороту F, все три перестройки сохранены', s.trail === 'S-A-B-D-Q-M-F' && s.stage === 3, JSON.stringify(s));
  // Касание, когда линия остановилась посреди дорожки
  const [fx, fy] = await scr('F'), [tx, ty] = await scr('T');
  await gesture(['@head', [(fx + tx) / 2, (fy + ty) / 2]]);
  check('линия остановилась посреди дорожки F–T', (await st()).trail === 'S-A-B-D-Q-M-F');
  await tapNode('T');
  check('касание конца дорожки продолжает линию с середины', (await st()).trail === 'S-A-B-D-Q-M-F-T', (await st()).trail);
  await tapNode('W');
  check('касание дальнего узла (не соседа) ничего не делает', (await st()).trail === 'S-A-B-D-Q-M-F-T');
  await gesture(['T', 'N', 'H', 'W', 'X']);
  check('линия дошла до 2027', (await st()).mode === 'finale');
  await page.waitForSelector('#finale:not([hidden])', { timeout: 6000 }).catch(() => {});
  const fin = await page.evaluate(() => [document.querySelector('#fin-title').textContent, document.querySelector('#fin-wish').textContent, document.querySelector('#fin-body').textContent]);
  check('финал: поздравление из плана', fin[0] === 'Ну вот, теперь точно в 2027-м.' && fin[1] === 'С Новым годом!' && fin[2].startsWith('Пусть новый год удивляет'), fin.join(' | '));
  check('финал: город загорелся', await page.evaluate(() => document.querySelector('#map').classList.contains('lit-city')));
  await page.screenshot({ path: join(root, `tests/last-finale-${input}.png`) });
  await page.click('#again');
  s = await st();
  check('«Пройти ещё раз» возвращает к началу', s.trail === 'S' && s.stage === 0 && s.mode === 'play', JSON.stringify(s));
  // Подсказка после бездействия
  const t0 = Date.now(); let hinted = false;
  while (Date.now() - t0 < 16000 && !(hinted = await page.evaluate(() => __ny2027.S.hint))) await sleep(250);
  const hintAt = (Date.now() - t0) / 1000;
  check(`после ~12 с без движения подсвечена ближайшая развилка (${hintAt.toFixed(1)} с)`, hinted && hintAt > 11);
  check('подсказка указывает на первую развилку A, а не на весь путь', await page.evaluate(() => __ny2027.S.walker.hintNode().node === 'A'));
  await page.screenshot({ path: join(root, `tests/last-hint-${input}.png`) });
  check('без ошибок JavaScript', errors.length === 0, errors.join('; '));
  await browser.close();
}

try {
  await run('Компьютер, мышь', { viewport: { width: 1280, height: 800 } }, 'mouse');
  await run('Телефон, касание (iPhone 13)', { ...devices['iPhone 13'] }, 'touch');
} finally {
  server.kill();
}
console.log(`\nИтого: ${passed} пройдено, ${failed} провалено\n`);
process.exit(failed ? 1 : 0);
