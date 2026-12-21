// Сквозная проверка в браузере: node tests/e2e.mjs
// Проходит все три района мышью (компьютер) и пальцем (телефон) одновременно.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { solution, FALSE_BRANCHES, CHOICES, EVENTS, DISTRICTS } from '../game/maze.js';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8099;
const server = spawn(process.execPath, [join(root, 'tools/serve.mjs'), String(PORT)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 500));
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function run(label, opts, input) {
  const log = []; let failed = 0;
  const check = (name, ok, detail = '') => { if (!ok) failed++; log.push(`  ${ok ? '✓' : '✗'} ${name}${!ok && detail ? ' — ' + detail : ''}`); };
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`http://localhost:${PORT}/`);
    const cdp = input === 'touch' ? await ctx.newCDPSession(page) : null;

    const st = () => page.evaluate(() => { const S = __ny2027.S; return { trail: S.walker.trail.join('-'), last: S.walker.last, mid: !!S.walker.cur, stage: S.walker.stage, mode: S.mode }; });
    const scr = n => page.evaluate(n => __ny2027.toScreen(n), n);
    const toast = () => page.$eval('#toast', t => t.classList.contains('show') ? t.textContent : '');
    const until = (fn, arg, timeout = 9000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
    const idle = () => until(() => __ny2027.S.mode === 'play' && !__ny2027.S.walking);
    const settled = () => until(() => { const c = __ny2027.cam, p = window.__p || [0, 0]; window.__p = [c.x, c.y]; return !c.focus && Math.abs(c.x - p[0]) + Math.abs(c.y - p[1]) < 0.4; });
    const shot = name => page.screenshot({ path: join(root, `tests/last-${input}-${name}.png`) });

    const down = ([x, y]) => input === 'mouse' ? page.mouse.move(x, y).then(() => page.mouse.down()) : cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    const move = ([x, y]) => input === 'mouse' ? page.mouse.move(x, y) : cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] });
    const up = () => input === 'mouse' ? page.mouse.up() : cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // Ведение линии: палец проходит те же смещения, что и дорожка. part < 1 — остановка на полпути последней дорожки.
    async function draw(nodes, { part = 1, release = true } = {}) {
      let at = await scr('@head');
      await down(at);
      for (const [i, n] of nodes.entries()) {
        const [dx, dy] = await page.evaluate(n => { const h = __ny2027.S.walker.head(), t = __ny2027.NODES[n], s = __ny2027.cam.scale; return [(t[0] - h[0]) * s, (t[1] - h[1]) * s]; }, n);
        const q = i === nodes.length - 1 ? part : 1, steps = 10, from = at;
        for (let k = 1; k <= steps; k++) { at = [from[0] + dx * q * k / steps, from[1] + dy * q * k / steps]; await move(at); }
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      }
      // Касания доставляются с задержкой в кадр-другой: ждём, пока линия их отработает.
      await sleep(120);
      if (release) await up();
      return at;
    }
    async function tap(n) { await settled(); await down(await scr(n)); await up(); await sleep(60); await until(() => !__ny2027.S.walking); }
    async function go(to, how = 'tap') {     // по верному пути до узла to
      for (;;) {
        const s = await st(), path = solution(s.stage), i = path.indexOf(s.last);
        if (s.last === to || i < 0) return;
        const next = path[i + 1];
        if (how === 'tap') await tap(next); else await draw([next]);
        if ((await st()).last !== next) { check(`шаг ${s.last} → ${next}`, false, JSON.stringify(await st())); return; }
        if (EVENTS.some(e => e.node === next) && (await st()).mode !== 'play') return;
      }
    }
    const onScreen = n => page.evaluate(n => { const [x, y] = __ny2027.toScreen(n), r = document.querySelector('#stage').getBoundingClientRect(); return x > r.left && x < r.right && y > r.top && y < r.bottom; }, n);

    // --- Заставка и звук
    check('заставка: общий вид городка и утверждённые тексты', await page.evaluate(() =>
      document.querySelector('.title').textContent.replace(/\s/g, ' ') === 'Ну что, в 2027?' && document.querySelector('.subtitle').textContent === 'Маршрут построен. Но это не точно.' &&
      document.querySelector('#go').textContent === 'Пойти' && document.querySelector('.splash-art img').naturalWidth > 0));
    const pressed = () => page.$eval('#splash .sound-toggle', b => b.getAttribute('aria-pressed'));
    await page.click('#splash .sound-toggle'); const off = await pressed();
    await page.click('#splash .sound-toggle'); check('переключатель звука', off === 'false' && await pressed() === 'true');
    await page.click('#go'); await sleep(200);
    check('экран показывает только часть карты', await page.evaluate(() => { const v = __ny2027.cam.v; return v.w < 1208 * .65 && v.h < 3400 * .3; }));

    // --- Управление
    await tap('r2'); check('касание несоседнего узла ничего не делает', (await st()).trail === 'S');
    { const [x, y] = await scr('S'); await down([x, y]); await move([x - 120, y - 260]); await up(); }
    check('резкий бросок не прыгает через дворы', ['S', 'S-A'].includes((await st()).trail), (await st()).trail);
    const before = await page.evaluate(() => __ny2027.cam.y);
    { const s = await st(); await draw(s.last === 'S' ? ['A', 'r1', 'r2'] : ['r1', 'r2'], { release: false }); }
    check('одно ведение проходит несколько дорожек, пока камера едет', (await st()).last === 'r2', JSON.stringify(await st()));
    const still = JSON.stringify(await page.evaluate(() => __ny2027.S.walker.head())); await sleep(500);
    check('неподвижный палец не тянет линию вслед за камерой', still === JSON.stringify(await page.evaluate(() => __ny2027.S.walker.head())));
    await up(); await settled();
    check('камера сместилась вслед за линией, конец линии на экране', await page.evaluate(y => __ny2027.cam.y < y - 50, before) && await onScreen('@head'));
    await draw(['B'], { part: 0.5 });
    check('после отпускания линия остаётся посреди дорожки', (await st()).mid && (await st()).last === 'r2');
    await tap('B'); check('касание продолжает линию с середины', (await st()).last === 'B');

    // --- Три района: ложная ветвь, перестройка, ложный новый проход, возврат
    const joke = /По предварительным данным|осознания ошибки|Навигатор уверен|искать план В/;
    const chain = b => b.map(e => e[1]);
    for (let k = 0; k < 3; k++) {
      const [f1, f2] = DISTRICTS[k].forks, ev = EVENTS[k];
      const fork = k % 2 ? f1 : f2, branch = FALSE_BRANCHES.find(b => b[0][0] === fork);
      await go(fork); await settled();
      const leaf = branch.at(-1)[1];
      check(`район ${k + 1}: от развилки ${fork} не видно, что ветвь тупиковая`, !(await onScreen(leaf)));
      await shot(`d${k + 1}-fork`);
      const checkpoint = k ? EVENTS[k - 1].node : 'S';
      for (const n of chain(branch)) await tap(n);
      check(`район ${k + 1}: тупик ${leaf}, утверждённая шутка`, joke.test(await toast()) && (await st()).mode === 'frozen');
      await idle();
      check(`район ${k + 1}: возврат к ${checkpoint}, состояние ${k} сохранено`, (await st()).last === checkpoint && (await st()).stage === k, JSON.stringify(await st()));
      await go(ev.node, k === 1 ? 'draw' : 'tap');
      check(`перестройка ${k + 1}: реплика и заморозка`, (await toast()) === ev.text && (await st()).mode === 'frozen', await toast());
      const old = CHOICES[k * 3], right = CHOICES[k * 3 + 1], wrong = CHOICES[k * 3 + 2];
      check(`перестройка ${k + 1}: оба новых прохода подсвечены одинаково`, await until(ids => {
        const g = document.querySelector('.flash'), a = [...g.children], by = i => a.filter(p => p.dataset.choice === String(i)).map(p => ['stroke', 'stroke-width', 'opacity'].map(x => p.getAttribute(x)).join()).join(';');
        return +g.getAttribute('opacity') > .5 && a.length === 4 && by(ids[0]) && by(ids[0]) === by(ids[1]);
      }, [k * 3 + 1, k * 3 + 2]));
      check(`перестройка ${k + 1}: изменение видно — оба новых прохода и развилка в кадре`, await onScreen(ev.node) && await onScreen(right[0][1]) && await onScreen(wrong[0][1]));
      await shot(`d${k + 1}-rebuild`);
      check(`перестройка ${k + 1}: старый проход исчез, у него одна преграда`, await page.evaluate(i => {
        const roads = [...document.querySelectorAll(`#world g.choice-road[data-choice="${i}"]`)];
        return roads.length === 4 && roads.every(r => r.getAttribute('opacity') === '0') && [...document.querySelectorAll('.barrier-slot')].filter(b => b.dataset.choice === String(i) && b.getAttribute('opacity') === '1').length === 1;
      }, k * 3));
      await idle(); await settled();
      const wl = wrong.at(-1)[1];
      check(`перестройка ${k + 1}: конец ложного прохода не виден`, !(await onScreen(wl)));
      await tap(old[0][1]); check(`перестройка ${k + 1}: в закрытый проход не войти`, (await st()).last === ev.node && !(await st()).mid);
      for (const n of chain(wrong)) await tap(n);
      await idle();
      check(`ложный новый проход ${wl}: возврат к перестройке ${ev.node}`, (await st()).last === ev.node && (await st()).stage === k + 1, JSON.stringify(await st()));
    }
    // --- Пауза
    const hide = v => page.evaluate(v => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
    await hide(true); check('сворачивание ставит на паузу', await page.evaluate(() => document.body.classList.contains('paused'))); await hide(false);
    // --- Финал
    await go('X');
    check('линия дошла до 2027', (await st()).mode === 'finale');
    check('финал: текст из плана', await until(() => !document.querySelector('#finale').hidden, null, 12000) && await page.evaluate(() =>
      document.querySelector('#fin-title').textContent === 'Ну вот, теперь точно в 2027-м.' && document.querySelector('#fin-wish').textContent === 'С Новым годом!' &&
      document.querySelector('#fin-body').textContent === 'Пусть новый год удивляет приятнее, чем этот лабиринт. А если маршрут снова изменится — рядом будут те, с кем и обходной путь хочется пройти.' && document.querySelector('#world').classList.contains('lit-city')));
    await shot('finale');
    await page.click('#again'); let s = await st();
    check('«Пройти ещё раз» возвращает к началу', s.trail === 'S' && s.stage === 0 && s.mode === 'play' && await onScreen('S'));
    // --- Подсказка: сам узел развилки, без направления
    check('подсказка после ~12 с: кольцо на развилке A, без направления', await until(() => __ny2027.S.hint, null, 16000) && await page.evaluate(() => {
      const g = document.querySelector('.hint'), c = g.querySelector('circle'); return g.children.length === 2 && !g.querySelector('path') && +c.getAttribute('cx') === __ny2027.NODES.A[0] && +c.getAttribute('cy') === __ny2027.NODES.A[1]; }));
    check('без ошибок JavaScript', !errors.length, errors.join('; '));
  } catch (e) { check('прогон завершился', false, e.message.split('\n')[0]); }
  await browser.close();
  console.log(`\n${label}\n${log.join('\n')}`);
  return [log.length, failed];
}

let results;
try {
  results = await Promise.all([
    run('Компьютер 1280×800, мышь', { viewport: { width: 1280, height: 800 } }, 'mouse'),
    run('Телефон (iPhone 13), касание', { ...devices['iPhone 13'], deviceScaleFactor: 2 }, 'touch'),
  ]);
} finally { server.kill(); }
const total = results.reduce((a, r) => a + r[0], 0), bad = results.reduce((a, r) => a + r[1], 0);
console.log(`\nИтого: ${total - bad} пройдено, ${bad} провалено`);
process.exit(bad ? 1 : 0);
