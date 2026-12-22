// Сквозная проверка в браузере: node tests/e2e.mjs
// Компьютер (мышь) и телефон (касание) проходят игру одновременно; рядом
// проверяется, что поле целиком помещается в окнах разных размеров.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { solution, simplePaths, adjacency, isDeadEnd, START, EVENTS, SWAPS, DISTRICTS } from '../game/maze.js';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8099, URL_ = `http://localhost:${PORT}/`;
const server = spawn(process.execPath, [join(root, 'tools/serve.mjs'), String(PORT)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 500));
const sleep = ms => new Promise(r => setTimeout(r, ms));

function report(label) {
  const log = []; let failed = 0;
  return {
    check(name, ok, detail = '') { if (!ok) failed++; log.push(`  ${ok ? '✓' : '✗'} ${name}${!ok && detail ? ' — ' + detail : ''}`); },
    done() { console.log(`\n${label}\n${log.join('\n')}`); return [log.length, failed]; },
  };
}
// Всё поле, оба конца и каждый узел видны без прокрутки.
const whole = page => page.evaluate(() => {
  const r = document.querySelector('#stage').getBoundingClientRect(), in_ = (x, y) => x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight;
  const gates = [...document.querySelectorAll('#world text')].filter(t => /^202[67]$/.test(t.textContent)).map(t => t.getBoundingClientRect());
  return in_(r.left, r.top) && in_(r.right, r.bottom) && r.width > 100 && Object.keys(__ny2027.NODES).every(n => in_(...__ny2027.toScreen(n))) &&
    gates.length === 2 && gates.every(g => g.left >= r.left && g.right <= r.right && g.top >= r.top && g.bottom <= r.bottom) &&
    document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth;
});

async function play(label, opts, input) {
  const { check, done } = report(label);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(URL_);
    const cdp = input === 'touch' ? await ctx.newCDPSession(page) : null;
    const st = () => page.evaluate(() => { const S = __ny2027.S; return { trail: S.walker.trail.join('-'), last: S.walker.last, mid: !!S.walker.cur, stage: S.walker.stage, mode: S.mode }; });
    const scr = n => page.evaluate(n => __ny2027.toScreen(n), n);
    const toast = () => page.$eval('#toast', t => t.classList.contains('show') ? t.textContent : '');
    const until = (fn, arg, timeout = 9000) => page.waitForFunction(fn, arg, { timeout, polling: 50 }).then(() => true, () => false);
    const idle = () => until(() => !__ny2027.S.walking && __ny2027.S.mode !== 'frozen');
    const shot = name => page.screenshot({ path: join(root, `tests/last-${input}-${name}.png`) });
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    const down = ([x, y]) => cdp ? touch('touchStart', [{ x, y, id: 1 }]) : page.mouse.move(x, y).then(() => page.mouse.down());
    const move = ([x, y]) => cdp ? touch('touchMove', [{ x, y, id: 1 }]) : page.mouse.move(x, y);
    const up = () => cdp ? touch('touchEnd', []) : page.mouse.up();
    async function draw(nodes, part = 1) {
      let at = await scr('@head'); await down(at);
      for (const [i, n] of nodes.entries()) {
        const to = await scr(n), q = i === nodes.length - 1 ? part : 1, from = at;
        for (let k = 1; k <= 6; k++) { at = [from[0] + (to[0] - from[0]) * q * k / 6, from[1] + (to[1] - from[1]) * q * k / 6]; await move(at); }
      }
      await sleep(80); await up(); await sleep(40);
    }
    async function tap(n) { await down(await scr(n)); await up(); await sleep(50); await until(() => !__ny2027.S.walking); }
    // Дойти до узла: ведением или нажатиями по светлым точкам.
    async function go(to, how) {
      for (let guard = 0; guard < 40; guard++) {
        const s = await st(); if (s.last === to && !s.mid) return;
        const path = simplePaths(s.stage, s.last, to)[0];
        if (how === 'draw') await draw(path.slice(1));
        else {
          const dots = await page.$$eval('.tap-dot', d => d.map(x => x.dataset.node)), back = s.trail.split('-');
          await tap(back.includes(to) ? to : path.slice(1).find(n => dots.includes(n) || n === to) || path[1]);
        }
        if ((await st()).last === s.last && !s.mid) { check(`ход ${s.last} → ${to} (${how})`, false, JSON.stringify(await st())); return; }
      }
    }

    check('заставка: утверждённые тексты и общий вид', await page.evaluate(() =>
      document.querySelector('.title').textContent.replace(/\s/g, ' ') === 'Ну что, в 2027?' && document.querySelector('.subtitle').textContent === 'Маршрут построен. Но это не точно.' &&
      document.querySelector('#go').textContent === 'Пойти' && document.querySelector('.splash-art img').naturalWidth > 0));
    const pressed = () => page.$eval('#splash .sound-toggle', b => b.getAttribute('aria-pressed'));
    await page.click('#splash .sound-toggle'); const off = await pressed();
    await page.click('#splash .sound-toggle'); check('переключатель звука', off === 'false' && await pressed() === 'true');
    await page.click('#go'); await sleep(300);
    check('весь лабиринт, 2026 и 2027 видны сразу, прокрутки нет', await whole(page));
    const frame = () => page.evaluate(() => { const w = document.querySelector('#world'), r = w.getBoundingClientRect(); return [w.getAttribute('viewBox'), r.x, r.y, r.width, document.querySelector('#map').getAttribute('viewBox')].join(); });
    const frame0 = await frame();
    await shot('0');

    const far = solution(0)[4];
    await tap(far); check('касание далёкого узла ничего не делает', (await st()).trail === START);
    await draw([solution(0)[6]]); check('бросок напрямик не прыгает через дворы', !(await st()).trail.includes(solution(0)[6]));
    await go(START, 'tap');
    await draw([solution(0)[1]], .5);
    check('после отпускания линия остаётся посреди дорожки', (await st()).mid);
    await tap(solution(0)[1]); check('касание продолжает линию с середины', (await st()).last === solution(0)[1] && !(await st()).mid);

    const joke = /По предварительным данным|осознания ошибки|Навигатор уверен|искать план В/;
    for (let k = 0; k < 3; k++) {
      // Тупик: ветвь от развилки перед точкой перестройки
      const sol = solution(k), adj = adjacency(k), e = sol.indexOf(EVENTS[k].node), start = k ? sol.indexOf(DISTRICTS[k].from) : 0;
      const fork = sol.slice(start, e).findLast((n, i) => adj[n].some(m => !sol.includes(m)));
      let leaf = adj[fork].find(m => !sol.includes(m)), prev = fork;
      while (!isDeadEnd(k, leaf)) [prev, leaf] = [leaf, adj[leaf].find(m => m !== prev)];
      await go(leaf, k === 1 ? 'draw' : 'tap');
      const s1 = await st(); await sleep(1500); const s2 = await st();
      check(`район ${k + 1}: тупик ${leaf} — шутка и никакого штрафа, линия на месте`, joke.test(await toast()) && s1.last === leaf && s2.trail === s1.trail && s2.mode === 'play', JSON.stringify(s2));
      await go(fork, k === 1 ? 'draw' : 'tap'); check(`район ${k + 1}: возврат к развилке ${fork}`, (await st()).last === fork);

      await go(EVENTS[k].node, k === 1 ? 'draw' : 'tap');
      const s = await st(), mine = SWAPS.map((_, i) => i).filter(i => SWAPS[i].k === k);
      check(`перестройка ${k + 1}: реплика и заморозка`, await toast() === EVENTS[k].text && s.mode === 'frozen' && s.stage === k + 1, await toast());
      check(`перестройка ${k + 1}: дорожки поворачиваются на глазах`, await until(i => /rotate\((?!0\.00)/.test(document.querySelector(`[data-swap="${i}"][data-kind="now"]`).getAttribute('transform') || ''), mine[0]));
      await sleep(350); await shot(`${k + 1}-turn`);
      check(`перестройка ${k + 1}: обе новые дорожки подсвечены одинаково`, await until(ids => {
        const g = document.querySelector('.flash'), by = i => [...g.children].filter(p => p.dataset.swap === String(i)).map(p => ['stroke', 'stroke-width', 'opacity'].map(x => p.getAttribute(x)).join()).join(';');
        return +g.getAttribute('opacity') > .7 && by(ids[0]).includes('ffe9a8') && by(ids[0]) === by(ids[1]);
      }, mine));
      await shot(`${k + 1}`);
      check(`перестройка ${k + 1}: старый отрезок исчез, новый открыт, преграда одна`, await page.evaluate(ids => ids.every(i => {
        const op = kind => [...document.querySelectorAll(`[data-swap="${i}"][data-kind="${kind}"]`)].map(g => g.getAttribute('opacity'));
        return op('old').length === 5 && op('old').every(x => x === '0') && op('now').every(x => x === '1') && document.querySelectorAll(`.barrier-slot[data-swap="${i}"][opacity="1"]`).length === 1;
      }), mine));
      await idle();
      check(`перестройка ${k + 1}: линия игрока не тронута`, (await st()).trail === s.trail && (await st()).mode === 'play');
      const sw = SWAPS[mine[0]], at = [sw.u, sw.v].includes(EVENTS[k].node);
      if (at) { await draw([sw.u === EVENTS[k].node ? sw.v : sw.u]); check(`перестройка ${k + 1}: по закрытому отрезку не пройти`, ![sw.u, sw.v].filter(n => n !== EVENTS[k].node).includes((await st()).last)); }
      if (k === 0 && !cdp) {
        // Смена формы окна посреди игры: другое расположение, то же прохождение
        const t = (await st()).trail;
        await page.setViewportSize({ width: 420, height: 760 }); await sleep(200);
        check('узкое окно: вертикальное расположение, линия сохранилась, всё видно', await page.evaluate(() => __ny2027.VIEW.mode) === 'tall' && (await st()).trail === t && await whole(page));
        await page.setViewportSize(opts.viewport); await sleep(200);
      }
    }
    const hide = v => page.evaluate(v => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
    await hide(true); check('сворачивание ставит на паузу', await page.evaluate(() => document.body.classList.contains('paused'))); await hide(false);
    check('карта за всю игру не сдвинулась и не изменила масштаб', await frame() === frame0);
    await go(solution(3).at(-1), 'tap');
    check('линия дошла до 2027', (await st()).mode === 'finale');
    check('финал: текст из плана', await until(() => !document.querySelector('#finale').hidden, null, 12000) && await page.evaluate(() =>
      document.querySelector('#fin-title').textContent === 'Ну вот, теперь точно в 2027-м.' && document.querySelector('#fin-wish').textContent === 'С Новым годом!' &&
      document.querySelector('#fin-body').textContent === 'Пусть новый год удивляет приятнее, чем этот лабиринт. А если маршрут снова изменится — рядом будут те, с кем и обходной путь хочется пройти.' && document.querySelector('#world').classList.contains('lit-city')));
    await sleep(1000); await shot('finale');
    await page.click('#again'); const s = await st();
    check('«Пройти ещё раз» возвращает к началу', s.trail === START && s.stage === 0 && s.mode === 'play' && await page.evaluate(() => [...document.querySelectorAll('[data-kind="old"]')].every(g => g.getAttribute('opacity') === '1')));
    check('подсказка после ~12 с: только кольцо на развилке', await until(() => __ny2027.S.hint, null, 16000) && await page.evaluate(() => {
      const g = document.querySelector('.hint'), n = __ny2027.NODES[__ny2027.S.walker.hintNode()]; return !g.querySelector('path') && +g.querySelector('circle').getAttribute('cx') === n[0]; }));
    check('без ошибок JavaScript', !errors.length, errors.join('; '));
  } catch (e) { check('прогон завершился', false, e.message.split('\n')[0]); }
  await browser.close();
  return done();
}

async function sizes() {
  const { check, done } = report('Поле целиком в окнах разных размеров');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  for (const [width, height] of [[320, 568], [360, 640], [390, 664], [430, 860], [768, 1024], [844, 390], [1024, 768], [1366, 650], [1920, 1080]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(URL_); await page.click('#go'); await sleep(150);
    check(`${width}×${height}`, await whole(page)); await page.close();
  }
  await browser.close();
  return done();
}

let results;
try {
  results = await Promise.all([
    play('Компьютер 1280×800, мышь', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }, 'mouse'),
    play('Телефон (iPhone 13), касание', { ...devices['iPhone 13'], deviceScaleFactor: 2 }, 'touch'),
    sizes(),
  ]);
} finally { server.kill(); }
const total = results.reduce((a, r) => a + r[0], 0), bad = results.reduce((a, r) => a + r[1], 0);
console.log(`\nИтого: ${total - bad} пройдено, ${bad} провалено`);
process.exit(bad ? 1 : 0);
