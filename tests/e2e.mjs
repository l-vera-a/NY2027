// Сквозная проверка в браузере: node tests/e2e.mjs
// Три телефона (касание) и компьютер (мышь) проходят игру одновременно; рядом
// проверяется, что поле целиком помещается в окнах разных размеров.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { solution, simplePaths, adjacency, isDeadEnd, START, EXIT, EVENTS, TRIGGERS, SWAPS, DISTRICTS } from '../game/maze.js';

const { chromium } = createRequire(import.meta.url)('playwright');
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

// how: 'tap' — только нажатия, 'draw' — ведение с неровной рукой, 'mix' — попеременно
async function play(label, name, opts, how, wide) {
  const { check, done } = report(label);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [];
    // Georgia в Windows и на Mac шире здешней замены: одни прогоны идут с обычным шрифтом, другие — с широким
    if (wide) await page.addInitScript(() => addEventListener('DOMContentLoaded', () => document.documentElement.style.setProperty('--serif', '"DejaVu Serif"')));
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(URL_);
    const cdp = opts.hasTouch ? await ctx.newCDPSession(page) : null;
    const st = () => page.evaluate(() => { const S = __ny2027.S; return { trail: S.walker.trail.join('-'), last: S.walker.last, mid: !!S.walker.cur, stage: S.walker.stage, mode: S.mode, dots: [...document.querySelectorAll('.tap-dot')].map(d => d.dataset.node) }; });
    const scr = n => page.evaluate(n => __ny2027.toScreen(n), n);
    const toast = () => page.$eval('#toast', t => t.classList.contains('show') ? t.textContent : '');
    const says = q => page.$eval(q, t => getComputedStyle(t).visibility === 'visible' ? t.textContent : '');
    const until = (fn, arg, timeout = 9000) => page.waitForFunction(fn, arg, { timeout, polling: 50 }).then(() => true, () => false);
    const shot = n => page.screenshot({ path: join(root, `tests/last-${name}-${n}.png`) });
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    const down = ([x, y]) => cdp ? touch('touchStart', [{ x, y, id: 1 }]) : page.mouse.move(x, y).then(() => page.mouse.down());
    const move = ([x, y]) => cdp ? touch('touchMove', [{ x, y, id: 1 }]) : page.mouse.move(x, y);
    const up = () => cdp ? touch('touchEnd', []) : page.mouse.up();
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    // Ведение одним жестом: палец начинает на 8 px мимо линии и срезает углы.
    async function draw(nodes, part = 1) {
      const pts = [await scr('@head')]; for (const n of nodes) pts.push(await scr(n));
      if (part < 1) pts[pts.length - 1] = mix(pts.at(-2), pts.at(-1), part);
      await down([pts[0][0] + 6, pts[0][1] - 5]);
      for (let i = 1; i < pts.length; i++) {
        const last = i === pts.length - 1;
        for (const t of [.2, .45, .7, ...(last ? [.85, 1] : [])]) await move(mix(pts[i - 1], pts[i], t));
      }
      await sleep(60); await up(); await sleep(40);
    }
    async function tapAt(p) { await down(p); await up(); await sleep(50); await until(() => !__ny2027.S.walking); }
    let turn = 0;
    // Дойти до узла to, не дальше.
    async function go(to) {
      for (let guard = 0; guard < 40; guard++) {
        const s = await st(); if ((s.last === to && !s.mid) || s.mode !== 'play') return s;
        const path = simplePaths(s.stage, s.last, to)[0], byTap = how === 'tap' || (how === 'mix' && turn++ % 2);
        if (byTap) {
          const mine = s.trail.split('-');
          if (mine.includes(to)) await tapAt(await scr(to));
          else await tapAt(mix(await scr('@head'), await scr(path[1]), .75));   // в дорогу, а не в узел
        } else await draw(path.slice(1, 7));
        const e = await st();
        if (e.last === s.last && e.mid === s.mid && e.mode === 'play') { check(`ход ${s.last} → ${to}`, false, JSON.stringify(e)); return e; }
      }
    }
    const press = async q => { await until(q => !document.querySelector(q).disabled, q); await (cdp ? page.tap(q) : page.click(q)); await sleep(60); };
    // Кнопка: целиком на экране, не мельче 48 px (палец), подпись в одну строку и не обрезана
    const button = q => page.$eval(q, b => { const r = b.getBoundingClientRect(), t = document.createRange(); t.selectNodeContents(b); const q = t.getBoundingClientRect(); return { text: b.textContent, pad: Math.round(Math.min(q.left - r.left, r.right - q.right)), ok: r.height >= 48 && r.width >= 48 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && q.left - r.left >= 8 && Math.abs((q.left - r.left) - (r.right - q.right)) < 2 && r.height < 75, w: Math.round(r.width), h: Math.round(r.height) }; });
    // Окно открыто: касания и ведение по дорогам ничего не меняют, само оно не закрывается
    const holds = async (win, btn, far, long) => {
      const a = await st();
      const h = await scr('@head'), f = await scr(far);
      for (const q of [f, await scr(START), h]) { const hit = await page.evaluate(([x, y, b]) => !!document.elementFromPoint(x, y)?.closest(b), [...q, btn]); if (!hit) { await down(q); await up(); } }
      await down(h); await move(mix(h, f, .5)); await move(f); await up();
      await sleep(long ? 5000 : 700); const b = await st();
      return b.trail === a.trail && !b.mid && b.stage === a.stage && b.mode === 'frozen' && await says(win) !== '';
    };
    const pathOpen = () => page.evaluate(async () => { const m = await import('/game/maze.js'), w = __ny2027.S.walker; return m.simplePaths(w.stage, w.last).length === 1 && w.trail.slice(1).every((n, i) => m.adjacency(w.stage)[w.trail[i]].includes(n)); });

    check('масштаб страницы 100%', await page.evaluate(() => visualViewport.scale === 1 && innerWidth === screen.width || innerWidth >= 1280));
    check('заставка: тексты, картинка и кнопка целиком на экране', await page.evaluate(() => {
      const ok = s => { const r = document.querySelector(s).getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; };
      return document.querySelector('.title').textContent.replace(/\s/g, ' ') === 'Ну что, в 2027?' && document.querySelector('.subtitle').textContent === 'Маршрут построен. Но это не точно.' &&
        document.querySelector('.splash-art img').naturalWidth > 0 && ['.title', '.subtitle', '#go'].every(ok);
    }));
    await shot('splash');
    const pressed = () => page.$eval('#splash .sound-toggle', b => b.getAttribute('aria-pressed'));
    await page.click('#splash .sound-toggle'); const off = await pressed();
    await page.click('#splash .sound-toggle'); check('переключатель звука', off === 'false' && await pressed() === 'true');
    await page.click('#go'); await sleep(300);
    check('весь лабиринт, 2026 и 2027 видны сразу, прокрутки нет', await whole(page));
    check('подписи СТАРТ · 2026 и ФИНИШ · 2027 целиком видны, не мельче 12 px, не на дорогах', await page.evaluate(async () => {
      const m = await import('/game/maze.js'), sc = await import('/game/scenery.js'), L = [...document.querySelectorAll('.gate-label')], g = document.querySelector('#stage').getBoundingClientRect();
      return L.map(l => l.textContent).join() === 'СТАРТ · 2026,ФИНИШ · 2027' && L.every(l => { const r = l.getBoundingClientRect(), t = l.querySelector('text'), tb = t.getBBox(), b = l.querySelector('rect').getBBox();
        const free = [0, .25, .5, .75, 1].every(q => [b.y, b.y + b.height].every(y => sc.roadDist([b.x + b.width * q, y]) >= 21));
        return r.left >= g.left && r.right <= g.right && r.top >= g.top && r.bottom <= g.bottom && t.getAttribute('font-size') * __ny2027.scale >= 12 && tb.width < b.width - 8 && free; });
    }));
    const frame = () => page.evaluate(() => { const w = document.querySelector('#world'), r = w.getBoundingClientRect(); return [w.getAttribute('viewBox'), r.x, r.y, r.width, document.querySelector('#map').getAttribute('viewBox')].join(); });
    const frame0 = await frame();
    await shot('game');

    async function pass(first) {
      check('у входа выбора нет — точек нет', (await st()).dots.length === 0);
      if (first) {
        await tapAt(await scr(solution(0)[6])); check('касание далёкой дороги ничего не делает', (await st()).trail === START);
        await tapAt(mix(await scr(START), await scr(solution(0)[1]), .8));
        const s = await st();
        check('касание дороги доводит линию до развилки', s.last === solution(0)[1]);
        check('на развилке точки на всех вариантах', s.dots.sort().join() === adjacency(0)[s.last].filter(n => n !== START).sort().join());
        check('точки одинаковы: размер, цвет, анимация', await page.evaluate(() => new Set([...document.querySelectorAll('.tap-dot')].map(d => { const c = getComputedStyle(d), g = getComputedStyle(d.previousSibling); return [d.getAttribute('r'), c.fill, c.opacity, c.animationName, c.animationDuration, c.animationDelay, g.fill, g.opacity, g.r].join(); })).size === 1));
        await shot('fork');
        await tapAt(await scr(START)); check('нажатие на свою линию возвращает назад', (await st()).trail === START);
        await draw([solution(0)[1]], .6); const m = await st();
        check('отпустили на полпути — линия стоит, точек нет', m.mid && m.trail === START && !m.dots.length);
        check('ведение не сбрасывает линию', (await go(solution(0)[1])).last === solution(0)[1]);
      }
      const joke = /По предварительным данным|осознания ошибки|Навигатор уверен|искать план В/;
      for (let k = 0; k < 3; k++) {
        const [from, to] = TRIGGERS[k], sol = solution(k), adj = adjacency(k), start = k ? sol.indexOf(DISTRICTS[k].from) : 0;
        if (first) {
          // Тупик до перестройки: по возможности через ложный закрывающийся отрезок
          const fork = sol.slice(start, sol.indexOf(from)).findLast((n, i) => adj[n].some(m => !sol.includes(m)));
          let leaf = adj[fork].find(m => !sol.includes(m)), prev = fork;
          while (!isDeadEnd(k, leaf)) [prev, leaf] = [leaf, adj[leaf].find(m => m !== prev)];
          await go(leaf); const s1 = await st(), said = await says('#note-text');
          const at = await page.evaluate(async ([back, n]) => {
            const r = document.querySelector('#note').getBoundingClientRect(), g = document.querySelector('#stage').getBoundingClientRect();
            const hit = [...back, n].slice(1).some((m, i) => { const a = __ny2027.toScreen([...back, n][i]), b = __ny2027.toScreen(m); for (let t = 0; t <= 1; t += .05) { const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; if (x > r.left && x < r.right && y > r.top && y < r.bottom) return true; } return false; });
            const h = __ny2027.toScreen('@head');
            return { inside: r.left >= g.left && r.right <= g.right && r.top >= g.top && r.bottom <= g.bottom, hit, far: Math.hypot(Math.max(r.left - h[0], 0, h[0] - r.right), Math.max(r.top - h[1], 0, h[1] - r.bottom)), font: parseFloat(getComputedStyle(document.querySelector('#note-text')).fontSize) };
          }, [[leaf, ...simplePaths(k, leaf, fork)[0].slice(1, -1)], fork]);
          check(`район ${k + 1}: плашка у конца пути, в пределах поля, шапка пуста`, at.inside && at.far < 75 && at.font >= 16 && !joke.test(await toast()), JSON.stringify(at));
          check(`район ${k + 1}: плашка ждёт кнопки${k ? '' : ' и через 5 секунд'}, касания сквозь неё не рисуют`, await holds('#note-text', '#retry', prev, !k), JSON.stringify(await st()));
          await shot(`${k + 1}n`);
          const b1 = await button('#retry'), s2 = await st();
          check(`район ${k + 1}: тупик ${leaf} — шутка, кнопка «Попробую ещё раз» ${b1.w}×${b1.h}`, joke.test(said) && s1.last === leaf && s2.trail === s1.trail && s2.stage === k && !s2.dots.length && b1.ok && b1.text === 'Попробую ещё раз', JSON.stringify([s2, b1]));
          await press('#retry'); await sleep(350); const s3 = await st();
          check(`район ${k + 1}: линия осталась в тупике, управление вернулось`, s3.trail === s1.trail && s3.stage === k && s3.mode === 'play' && await says('#note-text') === '', JSON.stringify(s3));
          const h = await scr('@head'), q = mix(h, await scr(prev), .2); await down(h); for (const m of [q, h, q, h]) await move(m); await up(); await sleep(300);
          check(`район ${k + 1}: дрожание пальца плашку снова не открывает`, await says('#note-text') === '' && (await st()).mode === 'play');
          await go(fork); check(`район ${k + 1}: игрок сам вернулся к развилке ${fork}`, (await st()).last === fork);
        }
        await go(from); await sleep(400); let s = await st();
        check(`перестройка ${k + 1}: у закрывающегося участка (${from}) ещё ничего не началось`, s.last === from && s.stage === k && s.mode === 'play', JSON.stringify(s));
        if (first) await shot(`${k + 1}a`);
        const before = s.trail, far = sol[sol.indexOf(to) + 1];
        // Попытка войти: нажатием или одним быстрым жестом через весь участок
        if (how === 'tap' || (how === 'mix' && k % 2)) await tapAt(mix(await scr(from), await scr(to), .8));
        else { const [a, b, c] = [await scr(from), await scr(to), await scr(far)]; await down(a); await move(b); await move(c); await up(); await sleep(60); }
        s = await st();
        check(`перестройка ${k + 1}: в первые полсекунды кнопка от случайного касания не срабатывает`, await page.evaluate(() => { const b = document.querySelector('#onward'); if (!b.disabled) return true; b.click(); return document.querySelector('#event').classList.contains('show'); }));
        check(`перестройка ${k + 1}: попытка войти её запускает, линия стоит перед участком`, s.mode === 'frozen' && s.stage === k + 1 && s.trail === before && !s.mid && await says('#event-text') === EVENTS[k].text && !await toast(), JSON.stringify(s));
        check(`перестройка ${k + 1}: карточка в центре поля, целиком, дороги ещё не меняются`, await page.evaluate(i => { const r = document.querySelector('.event-card').getBoundingClientRect(), g = document.querySelector('#stage').getBoundingClientRect(); return r.left >= g.left && r.right <= g.right && Math.abs((r.top + r.bottom - g.top - g.bottom) / 2) < 3 && !document.querySelector('.flash').children.length && document.querySelector(`[data-swap="${i}"][data-kind="old"]`).getAttribute('opacity') === '1'; }, k * 2));
        if (first) { await sleep(350); await shot(`${k + 1}c`); }
        check(`перестройка ${k + 1}: карточка ждёт кнопки${k ? '' : ' и через 5 секунд'}, касания сквозь неё не рисуют, дороги стоят`, await holds('#event-text', '#onward', to, first && !k) && await page.evaluate(() => !document.querySelector('.flash').children.length));
        const b2 = await button('#onward'); check(`перестройка ${k + 1}: кнопка «Идём дальше» ${b2.w}×${b2.h}`, b2.ok && b2.text === 'Идём дальше', JSON.stringify(b2));
        await press('#onward');
        const mine = SWAPS.map((_, i) => i).filter(i => SWAPS[i].k === k);
        check(`перестройка ${k + 1}: дорожки поворачиваются на глазах`, await until(i => /rotate\((?!0\.00)/.test(document.querySelector(`[data-swap="${i}"][data-kind="now"]`).getAttribute('transform') || ''), mine[0]));
        check(`перестройка ${k + 1}: карточки во время анимации уже нет`, await says('#event-text') === '');
        check(`перестройка ${k + 1}: новые дорожки подсвечены одинаково`, await until(ids => {
          const g = document.querySelector('.flash'), by = i => [...g.children].filter(p => p.dataset.swap === String(i)).map(p => ['stroke', 'stroke-width', 'opacity'].map(x => p.getAttribute(x)).join()).join(';');
          return +g.getAttribute('opacity') > .7 && by(ids[0]).includes('ffe9a8') && by(ids[0]) === by(ids[1]);
        }, mine));
        if (first) await shot(`${k + 1}b`);
        await until(() => __ny2027.S.mode === 'play');
        check(`перестройка ${k + 1}: линия цела, управление вернулось, путь к выходу один`, (await st()).trail === before && await pathOpen());
        if (first) { await draw([to]); s = await st(); check(`перестройка ${k + 1}: на закрытый участок не войти, повторно не срабатывает`, s.stage === k + 1 && !s.trail.split('-').includes(to) && s.mode === 'play', JSON.stringify(s)); }
      }
      await go(EXIT);
      check('линия дошла до 2027', (await st()).mode === 'finale');
      check('финал: текст из плана', await until(() => !document.querySelector('#finale').hidden, null, 12000) && await page.evaluate(() =>
        document.querySelector('#fin-title').textContent === 'Ну вот, теперь точно в 2027-м.' && document.querySelector('#fin-wish').textContent === 'С Новым годом!' &&
        document.querySelector('#fin-body').textContent === 'Пусть новый год удивляет приятнее, чем этот лабиринт. А если маршрут снова изменится — рядом будут те, с кем и обходной путь хочется пройти.'));
      if (first) await sleep(5000);
      const b3 = await button('#more');
      check(`финал: поздравление ждёт, на нём одна кнопка «А ещё...» ${b3.w}×${b3.h}`, b3.ok && b3.text === 'А ещё...' && await page.evaluate(() => document.querySelector('#fin-end').hidden && document.querySelector('#film').hidden));
      await press('#more');
      await page.evaluate(() => { document.querySelector('#film video').playbackRate = 6; });   // в своём темпе — tests/finale.mjs
      check('финал: после мультфильма — карточка с кнопками', await until(() => !document.querySelector('#finale').hidden && !document.querySelector('#fin-end').hidden, null, 30000));
      await sleep(1000);
      check('финал: карточка, текст и обе кнопки целиком на экране, шрифт не мельче 18 px', await page.evaluate(() => ['.card', '#fin-title', '#fin-body', '#fin-wish', '#again', '#share'].every(q => { const r = document.querySelector(q).getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }) && parseFloat(getComputedStyle(document.querySelector('#fin-body')).fontSize) >= 18));
      if (first) await shot('finale');
      const ends = [await button('#again'), await button('#share')]; check('финал: обе кнопки удобны для пальца', ends.every(b => b.ok), JSON.stringify(ends));
      check('карта за проход не сдвинулась и не изменила масштаб', await frame() === frame0);
      await page.click('#again'); const s = await st();
      check('«Пройти ещё раз» возвращает к началу', s.trail === START && s.stage === 0 && s.mode === 'play' && await page.evaluate(() => [...document.querySelectorAll('[data-kind="old"]')].every(g => g.getAttribute('opacity') === '1')));
    }
    await pass(true);
    if (name === '320' || name === 'pc') { log2(check, 'повторное прохождение'); await pass(false); }
    else {
      check('подсказка после ~12 с: только кольцо на развилке', await until(() => __ny2027.S.hint, null, 16000) && await page.evaluate(() => {
        const g = document.querySelector('.hint'), n = __ny2027.NODES[__ny2027.S.walker.hintNode()]; return !g.querySelector('path') && +g.querySelector('circle').getAttribute('cx') === n[0]; }));
      const hide = v => page.evaluate(v => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
      await hide(true); check('сворачивание ставит на паузу', await page.evaluate(() => document.body.classList.contains('paused'))); await hide(false);
      // Поворот телефона при открытом окне: плашка переезжает к новому концу линии и работает
      await go('a43'); await sleep(550); await page.setViewportSize({ width: 740, height: 360 }); await until(() => __ny2027.VIEW.mode === 'wide'); await sleep(300);
      check('поворот при открытой плашке: она цела и целиком в поле', await says('#note-text') !== '' && (await button('#retry')).ok && await page.evaluate(() => { const r = document.querySelector('#note').getBoundingClientRect(), g = document.querySelector('#stage').getBoundingClientRect(); return r.left >= g.left && r.right <= g.right && r.top >= g.top && r.bottom <= g.bottom; }));
      await shot('turn'); await press('#retry'); check('и линия остаётся в тупике', (await st()).last === 'a43');
      await page.setViewportSize(opts.viewport); await until(() => __ny2027.VIEW.mode === 'tall'); await sleep(300);
      await go(TRIGGERS[0][0]); await tapAt(mix(await scr(TRIGGERS[0][0]), await scr(TRIGGERS[0][1]), .8)); await sleep(550);
      await page.setViewportSize({ width: 740, height: 360 }); await until(() => __ny2027.VIEW.mode === 'wide'); await sleep(300);
      const b4 = await button('#onward');
      check('поворот при открытой карточке: дороги ещё прежние, кнопка на экране', b4.ok && await page.evaluate(() => document.querySelector('[data-swap="0"][data-kind="old"]').getAttribute('opacity') === '1'), JSON.stringify(b4));
      await shot('turn2'); await press('#onward'); check('и перестройка идёт', await until(() => __ny2027.S.mode === 'play') && await page.evaluate(() => document.querySelector('[data-swap="0"][data-kind="old"]').getAttribute('opacity') === '0'));
      await page.setViewportSize(opts.viewport); await until(() => __ny2027.VIEW.mode === 'tall'); await sleep(300); await page.evaluate(() => document.querySelector('#again').click());
      await go(solution(0)[2]); const t = (await st()).trail;
      await page.setViewportSize({ width: 740, height: 360 }); await sleep(250);
      check('поворот телефона: другое расположение, линия сохранилась, всё видно', await page.evaluate(() => __ny2027.VIEW.mode) === 'wide' && (await st()).trail === t && await whole(page));
    }
    check('без ошибок JavaScript', !errors.length, errors.join('; '));
  } catch (e) { check('прогон завершился', false, e.message.split('\n')[0]); }
  await browser.close();
  return done();
}
const log2 = (check, t) => check(`— ${t} —`, true);

// Все надписи на кнопках, плашках и карточках помещаются — с обычным и с широким шрифтом
async function texts(wide) {
  const { check, done } = report(`Надписи, шрифт ${wide ? 'широкий' : 'обычный'}`);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  await Promise.all([[320, 568], [390, 664], [740, 360], [1280, 800], [1920, 1080]].map(async ([w, h]) => {
    try {
      const page = await browser.newPage({ viewport: { width: w, height: h } }), bad = []; let seen = 0;
      await page.goto(URL_);
      if (wide) await page.evaluate(() => document.documentElement.style.setProperty('--serif', '"DejaVu Serif"'));
      // У каждой видимой надписи: текст внутри своей рамки, рамка на экране
      const look = async where => { const r = await page.evaluate(() => { const out = []; let n = 0;
        for (const b of document.querySelectorAll('button, #note p, .event-card p, .card h2, .card p')) {
          const r = b.getBoundingClientRect(), css = getComputedStyle(b); if (!r.width || css.visibility !== 'visible' || !b.textContent.trim()) continue; n++;
          const t = document.createRange(); t.selectNodeContents(b); const q = t.getBoundingClientRect(), box = b.closest('.note, .event-card, .card')?.getBoundingClientRect() || { left: 0, top: 0, right: innerWidth, bottom: innerHeight }, pad = b.tagName === 'BUTTON' ? 8 : -1;
          if (q.left < r.left + pad || q.right > r.right - pad || r.left < box.left || r.right > box.right || r.top < box.top || r.bottom > box.bottom || box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) out.push(b.textContent.slice(0, 24) + ` текст ${Math.round(q.width)} в ${Math.round(r.width)}`);
        } return { out, n }; }); seen += r.n; bad.push(...r.out.map(x => `${where}: ${x}`)); };
      await look('заставка');
      if (await page.evaluate(() => { const t = document.createRange(); t.selectNodeContents(document.querySelector('.title')); const a = t.getBoundingClientRect(), b = document.querySelector('#splash .sound-toggle').getBoundingClientRect(); return a.left < 0 || a.right > innerWidth || (a.right > b.left && a.top + 4 < b.bottom); })) bad.push('заголовок заставки задевает край или кнопку звука'); await page.click('#go');
      const at = (stage, trail, to) => page.evaluate(([stage, trail, to]) => { const S = __ny2027.S; S.walker.stage = stage; S.walker.trail = trail; S.walker.cur = null; const a = __ny2027.toScreen('@head'), b = __ny2027.toScreen(to); return [a[0] + (b[0] - a[0]) * .85, a[1] + (b[1] - a[1]) * .85]; }, [stage, trail, to]);
      const open = async (q, p) => { await page.mouse.click(...p); await page.waitForSelector(q + '.show'); await sleep(600); };
      for (const [i, leaf] of ['a00', 'a70', 'b10', 'c60'].entries()) {
        const t = simplePaths(0, START, leaf)[0]; await open('#dead', await at(0, t.slice(0, -1), leaf)); await look(`тупик ${i + 1}`);
        if (wide && !i) await page.screenshot({ path: join(root, `tests/last-wide-${w}.png`) });
        await page.click('#retry'); await page.waitForSelector('#dead', { state: 'hidden' });
      }
      for (let k = 0; k < 3; k++) {
        const t = simplePaths(k, START, TRIGGERS[k][0])[0]; await open('#event', await at(k, t, TRIGGERS[k][1])); await look(`карточка ${k + 1}`);
        await page.click('#onward'); await page.waitForFunction(() => __ny2027.S.mode === 'play');
      }
      const t = solution(3); await page.mouse.click(...await at(3, t.slice(0, -1), EXIT)); await page.waitForSelector('#finale:not([hidden])'); await sleep(1000); await look('поздравление');
      await page.evaluate(() => { document.querySelector('#fin-more').hidden = true; document.querySelector('#fin-end').hidden = false; }); await look('финальный экран');
      await page.evaluate(() => { document.querySelector('#finale').hidden = true; document.querySelector('#film').hidden = false; document.querySelector('#film-play').hidden = false; }); await look('видео');
      check(`${w}×${h}: все надписи (${seen}) помещаются`, !bad.length && seen > 20, bad.join('; '));
    } catch (e) { check(`${w}×${h}: прогон завершился`, false, e.message.split('\n')[0]); }
  }));
  await browser.close(); return done();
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

const phone = (width, height) => ({ viewport: { width, height }, screen: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
// Можно запустить часть: node tests/e2e.mjs play | texts
const part = process.argv[2];
let results;
try {
  results = part === 'texts' ? [] : await Promise.all([
    play('Телефон 320×568, только нажатия', '320', phone(320, 568), 'tap', true),
    play('Телефон 360×640, только ведение неровной рукой', '360', phone(360, 640), 'draw'),
    play('Телефон 390×664, ведение и нажатия', '390', phone(390, 664), 'mix'),
    play('Компьютер 1280×800, мышь', 'pc', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }, 'mix', true),
    sizes(),
  ]);
  if (part !== 'play') results.push(...await Promise.all([texts(false), texts(true)]));
} finally { server.kill(); }
const total = results.reduce((a, r) => a + r[0], 0), bad = results.reduce((a, r) => a + r[1], 0);
console.log(`\nИтого: ${total - bad} пройдено, ${bad} провалено`);
process.exit(bad ? 1 : 0);
