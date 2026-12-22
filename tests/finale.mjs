// Финал: поздравление → мультфильм → экран с кнопками. node tests/finale.mjs
import { createRequire } from 'node:module';
import { spawn, execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), URL_ = process.env.GAME_URL || 'http://localhost:8097/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const server = process.env.GAME_URL ? null : spawn('node', [join(root, 'tools/serve.mjs'), '8097'], { stdio: 'ignore' });
await sleep(400);
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--autoplay-policy=user-gesture-required'] });
let pass = 0, fail = 0;
const phone = (width, height) => ({ viewport: { width, height }, screen: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const pc = (width, height) => ({ viewport: { width, height } });

async function run(label, opts, o = {}) {
  const out = [], check = (n, ok, d = '') => { ok ? pass++ : fail++; out.push(`  ${ok ? '✓' : '✗'} ${n}${ok || d === '' ? '' : ' — ' + JSON.stringify(d)}`); };
  const ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [], T = { t: Date.now() };
  try {
    page.on('pageerror', e => errors.push(e.message));
    if (o.route) await page.route('**/deer_start.mp4*', o.route);
    await page.addInitScript(({ share, deny }) => {
      window.__ctx = []; const Real = AudioContext; window.AudioContext = class extends Real { constructor(...a) { super(...a); __ctx.push(this); } };
      window.__fx = 0; const st = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { if (!this.loop) __fx++; return st.apply(this, a); };
      window.__shared = []; window.__copied = [];
      Object.defineProperty(navigator, 'share', { configurable: true, value: share ? async d => { __shared.push(d); if (share === 'cancel') throw new DOMException('', 'AbortError'); } : undefined });
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { __copied.push(t); } } });
      // Телефон, который не даёт видео со звуком заиграть без касания
      if (deny) { const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { return this.muted || window.__tapped ? play.call(this) : Promise.reject(new DOMException('', 'NotAllowedError')); };
        document.addEventListener('click', e => { if (e.target.id === 'film-play') window.__tapped = true; }, true); }
    }, { share: o.share, deny: o.deny });
    await page.goto(URL_ + '?from=test#x');
    const tap = q => opts.hasTouch ? page.tap(q) : page.click(q);
    const until = (fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout, polling: 50 }).then(() => true, () => false);
    const st = () => page.evaluate(() => { const v = document.querySelector('#film video'), vis = q => { const e = document.querySelector(q), r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      return { music: __ctx[0]?.state ?? 'none', time: __ctx[0]?.currentTime ?? 0, fx: __fx, film: vis('#film'), card: vis('.card'), buttons: vis('#again') || vis('#share'), more: vis('#more'), start: vis('#film-play'), playing: !v.paused, muted: v.muted, at: v.currentTime, full: !!document.fullscreenElement }; });
    const hide = v => page.evaluate(v => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
    const toExit = async () => {
      await page.evaluate(async () => { const m = await import(new URL('game/maze.js', document.baseURI)), w = __ny2027.S.walker; w.stage = 3; w.trail = m.solution(3).slice(0, -1); w.cur = null; });
      const p = await page.evaluate(() => __ny2027.toScreen('c43')); opts.hasTouch ? await page.touchscreen.tap(...p) : await page.mouse.click(...p);
    };
    const press = async q => { await until(q => !document.querySelector(q).disabled, q); await tap(q); };
    if (o.off) await tap('#splash .sound-toggle');
    await tap('#go'); if (!o.off) await until(() => __ctx[0]?.state === 'running'); await sleep(500);
    const music = o.off ? s => s.music === 'none' : s => s.music === 'running', silent = o.off ? music : s => s.music === 'suspended';
    await toExit();
    check('поздравление открылось без финальных кнопок', await until(() => !document.querySelector('#finale').hidden) && !(await st()).buttons); T.card = Date.now();
    if (o.shot) { await sleep(1000); await page.screenshot({ path: join(root, `tests/last-fin-${o.shot}-1.png`) }); }
    const early = await st(); check('во время поздравления мультфильма ещё нет, звук по настройке', early.card && !early.film && music(early));
    await sleep(o.wait ?? 1500); const still = await st();
    check(`поздравление ждёт нажатия${o.wait ? ` и через ${o.wait / 1000} с` : ''}, на нём только «А ещё...»`, still.card && still.more && !still.film && !still.buttons && music(still), still);
    await press('#more');
    if (o.broken) {
      check('видео не загрузилось — финальный экран с кнопками', await until(() => !document.querySelector('#fin-end').hidden, null, o.broken) && !(await st()).film);
      await sleep(200); check('музыка — по настройке звука', music(await st()), await st());
    } else {
      if (o.deny && !o.off) {
        check('автозапуск запрещён — есть кнопка «Смотреть мультик»', await until(() => !document.querySelector('#film-play').hidden) && await page.textContent('#film-play') === 'Смотреть мультик');
        await page.touchscreen.tap(20, 20); await sleep(300); const s = await st(); check('пока ждём касания, музыка молчит', silent(s) && !s.playing);
        if (o.shot) await page.screenshot({ path: join(root, `tests/last-fin-${o.shot}-b.png`) });
        await tap('#film-play');
      }
      check('мультфильм пошёл сам' + (o.deny && !o.off ? ' после касания' : ''), await until(() => document.querySelector('#film video').currentTime > .3)); T.start = Date.now();
      let s = await st(); const kept = s.time, fx = s.fx;
      check(o.off ? 'звук выключен — мультфильм без звука' : 'мультфильм со звуком', s.muted === !!o.off);
      check('музыка и эффекты молчат, кнопок и карточки нет', silent(s) && !s.buttons && !s.card && !s.start, s);
      const g = await page.evaluate(() => { const v = document.querySelector('#film video'), r = v.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: innerWidth - r.right, b: innerHeight - r.bottom, W: innerWidth, H: innerHeight, ratio: v.videoWidth / v.videoHeight, fit: getComputedStyle(v).objectFit }; });
      const big = o.pc ? Math.abs(g.h / g.H - .8) < .01 : Math.min(g.W - g.w, g.H - g.h) < 1;
      check(`кадр целиком ${Math.round(g.w)}×${Math.round(g.h)} в окне ${g.W}×${g.H}, по центру, ${o.pc ? '80% высоты' : 'максимально крупно'}`, big && Math.abs(g.w / g.h - g.ratio) < .01 && g.fit === 'contain' && Math.min(g.x, g.y, g.r, g.b) > -.5 && Math.abs(g.x - g.r) < 1 && Math.abs(g.y - g.b) < 1, g);
      if (o.shot) { await sleep(2000); await page.screenshot({ path: join(root, `tests/last-fin-${o.shot}-2.png`) }); }
      if (o.hide) {
        await hide(true); await sleep(200); const a = await st(); await sleep(600); const b = await st(); await hide(false); await sleep(600); const c = await st();
        check('свернули и вернулись — мультфильм ждал и продолжился, музыка молчит', !a.playing && a.at === b.at && c.playing && c.at > b.at && silent(c), [a, b, c]);
      }
      if (o.interrupt) {
        await page.evaluate(() => document.querySelector('#film video').pause()); check('телефон прервал видео — появилась кнопка', await until(() => !document.querySelector('#film-play').hidden));
        const a = (await st()).at; await tap('#film-play'); await sleep(300); const b = await st(); check('после касания продолжилось с того же места', b.playing && b.at >= a && b.at < a + 1, [a, b.at]);
      }
      check('после конца — экран с обеими кнопками, видео убрано', await until(() => !document.querySelector('#fin-end').hidden, null, 30000) && !(await st()).film);
      if (!o.hide && !o.interrupt) check(`кнопки появились, когда мультфильм досмотрен (${((Date.now() - T.start) / 1000).toFixed(1)} с)`, Date.now() - T.start > 14500);
      await sleep(300); s = await st();
      check(o.off ? 'звук выключен — музыка не включилась' : 'музыка вернулась с того же места', music(s) && (o.off || (s.time > kept && s.time < kept + 1.5)) && s.fx === fx && !s.full, { s, kept });
      await sleep(900); if (o.shot) await page.screenshot({ path: join(root, `tests/last-fin-${o.shot}-3.png`) });
    }
    check('карточка и кнопки целиком на экране', await page.evaluate(() => ['.card', '#again', '#share'].every(q => { const r = document.querySelector(q).getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })));
    await tap('#share'); await sleep(150);
    const r = await page.evaluate(() => ({ shared: __shared, copied: __copied, text: document.querySelector('#share').textContent }));
    if (o.share) check(`«Поделиться»: меню телефона, ссылка на начало${o.share === 'cancel' ? '; отмена ничего не портит' : ''}`, r.shared[0]?.url === URL_ && !r.copied.length && r.text === 'Поделиться', r);
    else check('«Поделиться»: меню нет — ссылка на начало скопирована', r.copied[0] === URL_ && r.text === 'Ссылка скопирована', r);
    await tap('#again'); await sleep(200);
    check('«Пройти ещё раз»: линия, этап, карта и экраны сброшены', await page.evaluate(() => { const S = __ny2027.S; return S.mode === 'play' && S.walker.stage === 0 && S.walker.trail.length === 1 && !S.walker.cur && document.querySelector('#finale').hidden && document.querySelector('#film').hidden && [...document.querySelectorAll('[data-kind="old"]')].every(g => g.getAttribute('opacity') === '1'); }) && music(await st()));
    if (o.again) {
      await toExit(); await until(() => !document.querySelector('#finale').hidden); await press('#more');
      check('второй раз: снова без кнопок, мультфильм с начала', await until(() => { const v = document.querySelector('#film video'); return !v.paused && v.currentTime > .1 && v.currentTime < 2; }) && !(await st()).buttons);
      await page.evaluate(() => { document.querySelector('#film video').playbackRate = 6; }); check('второй раз: дошёл до кнопок', await until(() => !document.querySelector('#fin-end').hidden));
    }
    check('без ошибок JavaScript', !errors.length, errors);
  } catch (e) { check('прогон завершился', false, e.message.split('\n')[0]); }
  await ctx.close(); console.log([label, ...out].join('\n'));
}
await Promise.all([
  run('Телефон 390×664, звук включён', phone(390, 664), { shot: '390', share: true, again: true, wait: 8000 }),
  run('Телефон 390×664, звук выключен', phone(390, 664), { off: true, deny: true, share: 'cancel' }),
  run('Компьютер 1280×800, звук включён', pc(1280, 800), { pc: true, shot: 'pc' }),
  run('Компьютер 1920×1080, звук выключен', pc(1920, 1080), { pc: true, off: true, again: true }),
]);
await Promise.all([
  run('Телефон 360×640, автозапуск со звуком запрещён', phone(360, 640), { deny: true, shot: '360' }),
  run('Телефон 320×568, сворачивание посреди мультфильма', phone(320, 568), { hide: true, share: true }),
  run('Телефон на боку 740×360, видео прервано звонком', phone(740, 360), { interrupt: true }),
  run('Видео нет на сервере, звук включён', phone(390, 664), { route: r => r.fulfill({ status: 404 }), broken: 3000 }),
  run('Видео нет на сервере, звук выключен', pc(1280, 800), { pc: true, off: true, route: r => r.abort(), broken: 3000 }),
  run('Видео зависло при загрузке', phone(390, 664), { route: () => {}, broken: 16000 }),
]);
await browser.close(); server?.kill();
console.log(`Итого: ${pass} пройдено, ${fail} провалено`);
process.exit(fail ? 1 : 0);
