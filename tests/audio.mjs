// Звук: что, когда и сколько раз звучит. node tests/audio.mjs
// Слушать тест не умеет: он следит за запусками звуков и измеряет громкость и стык цикла.
import { createRequire } from 'node:module';
import { spawn, execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { solution, simplePaths, adjacency, isDeadEnd, EXIT, TRIGGERS } from '../game/maze.js';

const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), URL_ = process.env.GAME_URL || 'http://localhost:8098/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`  ${ok ? '✓' : '✗'} ${n}${ok || !d ? '' : ' — ' + d}`); };
const server = process.env.GAME_URL ? null : spawn('node', [join(root, 'tools/serve.mjs'), '8098'], { stdio: 'ignore' });
await sleep(400);
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--autoplay-policy=user-gesture-required'] });

// Подсматриваем за Web Audio: каждый запуск источника попадает в __log.
const spy = () => {
  window.__log = []; window.__ctx = [];
  const Real = AudioContext;
  window.AudioContext = class extends Real { constructor(...a) { super(...a); __ctx.push(this); } };
  const names = { 1.2: 'whistle', 6.5: 'gate', 14: 'bells', 2.2: 'fail' }, start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) {
    const d = this.buffer.duration, k = Object.keys(names).find(x => Math.abs(x - d) < .15);
    const e = { name: names[k] || (d > 50 ? 'music' : '?' + d), at: performance.now(), loop: this.loop, src: this };
    // что на экране — сразу после текущего шага игры
    queueMicrotask(() => Object.assign(e, { flash: !!document.querySelector('.flash')?.children.length, card: !!document.querySelector('#event.show'), fin: !document.querySelector('#finale').hidden, note: !!document.querySelector('#dead.show') }));
    this.addEventListener('ended', () => { e.ended = performance.now(); });
    __log.push(e); return start.apply(this, a);
  };
};
async function open(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, screen: { width: 390, height: 664 }, isMobile: true, hasTouch: true, ...opts });
  const page = await ctx.newPage(), errors = [], media = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.url().includes('/audio/')) media.push(`${r.status()} ${r.url().split('/').pop()}`); });
  await page.addInitScript(spy); await page.goto(URL_);
  const log = () => page.evaluate(() => __log.map(({ src, ...e }) => e)), state = () => page.evaluate(() => __ctx[0]?.state);
  const count = async n => (await log()).filter(e => e.name === n).length;
  const scr = n => page.evaluate(n => __ny2027.toScreen(n), n);
  const st = () => page.evaluate(() => { const S = __ny2027.S; return { last: S.walker.last, mid: !!S.walker.cur, stage: S.walker.stage, mode: S.mode }; });
  const until = (fn, arg, timeout = 12000) => page.waitForFunction(fn, arg, { timeout, polling: 50 }).then(() => true, () => false);
  const tap = async p => { await page.touchscreen.tap(...p); await sleep(50); await until(() => !__ny2027.S.walking); };
  const go = async to => {
    for (let i = 0; i < 40; i++) {
      const s = await st(); if ((s.last === to && !s.mid) || s.mode !== 'play') return;
      const next = simplePaths(s.stage, s.last, to)[0][1], a = await scr('@head'), b = await scr(next);
      await tap([a[0] + (b[0] - a[0]) * .9, a[1] + (b[1] - a[1]) * .9]);
    }
  };
  const press = async q => { await until(q => !document.querySelector(q).disabled, q); await page.tap(q); await sleep(60); };
  const music = () => until(() => __log.some(e => e.name === 'music') && __ctx[0].state === 'running');
  const hide = v => page.evaluate(v => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  return { ctx, page, errors, media, log, state, count, scr, st, until, tap, press, go, music, hide };
}
const leafOf = k => {                             // тупик района k, до участка перестройки
  const sol = solution(k), adj = adjacency(k), fork = sol.slice(0, sol.indexOf(TRIGGERS[k][0])).findLast(n => adj[n].some(m => !sol.includes(m)));
  let leaf = adj[fork].find(m => !sol.includes(m)), prev = fork;
  while (!isDeadEnd(k, leaf)) [prev, leaf] = [leaf, adj[leaf].find(m => m !== prev)];
  return [fork, leaf, prev];
};

async function playthrough() {
  const g = await open();
  await sleep(700); await g.page.touchscreen.tap(200, 300); await sleep(200);
  check('до «Пойти» тишина, даже после касания заставки', !(await g.log()).length && await g.state() === undefined);
  check('файлы звука скачаны заранее, все пять найдены', new Set(g.media).size === 5 && g.media.every(m => /^20[06]/.test(m)), g.media.join());
  await g.page.tap('#go');
  check('после «Пойти» играет музыка, по кругу', await g.music() && (await g.log())[0].loop);
  for (let round = 1; round <= 2; round++) {
    const base = {}; for (const n of ['whistle', 'gate', 'bells', 'fail']) base[n] = await g.count(n);
    const added = async n => await g.count(n) - base[n];
    const [fork, leaf, prev] = leafOf(0);
    await g.go(leaf); const last = (await g.log()).at(-1);
    check(`проход ${round}: тупик — один тихий звук вместе с плашкой`, last.name === 'fail' && last.note && await added('fail') === 1);
    if (round === 1) {
      const a = await g.scr(leaf), b = await g.scr(prev), cdp = await g.ctx.newCDPSession(g.page);
      const T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x == null ? [] : [{ x, y, id: 1 }] });
      await T('touchStart', ...a); for (let i = 0; i < 6; i++) { const t = i % 2 ? 0 : .3; await T('touchMove', a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); await sleep(30); } await T('touchEnd');
      await g.tap(a); await sleep(1500);
      check('пока игрок стоит в тупике и дрожит пальцем, звук не повторяется', await added('fail') === 1);
    }
    await g.press('#retry'); await sleep(350); await g.go(fork);
    if (round === 1) { await g.go(leaf); check('снова пришёл в тупик — звук снова один раз', await added('fail') === 2); await g.press('#retry'); await sleep(350); await g.go(fork); }
    for (let k = 0; k < 3; k++) {
      const [from, to] = TRIGGERS[k];
      await g.go(from); await sleep(500);
      check(`проход ${round}, перестройка ${k + 1}: на подходе тихо`, await added('whistle') === k && await added('gate') === Math.min(k, 1));
      const a = await g.scr(from), b = await g.scr(to);
      await g.page.touchscreen.tap(a[0] + (b[0] - a[0]) * .8, a[1] + (b[1] - a[1]) * .8); await sleep(150);
      await g.page.touchscreen.tap(...b);        // нетерпеливый второй тап
      await sleep(1500); check(`проход ${round}, перестройка ${k + 1}: пока карточка открыта, калитка молчит`, await added('gate') === Math.min(k, 1));
      await g.press('#onward');
      await g.until(() => __ny2027.S.mode === 'play');
      const L = await g.log(), w = L.filter(e => e.name === 'whistle').at(-1), d = L.filter(e => e.name === 'gate').at(-1);
      check(`проход ${round}, перестройка ${k + 1}: свисток ровно один, вместе с карточкой`, await added('whistle') === k + 1 && w.card);
      if (k === 0) check(`проход ${round}: калитка один раз, когда дороги уже движутся (через ${((d.at - w.at) / 1000).toFixed(1)} с)`, await added('gate') === 1 && d.flash && !d.card && d.at - w.at > 1500);
      else check(`проход ${round}, перестройка ${k + 1}: калитки в ней нет, звука калитки тоже`, await added('gate') === 1);
    }
    await g.go(EXIT); await sleep(1000);
    check(`проход ${round}: колокольчики не раньше поздравления`, await added('bells') === 0);
    await g.until(() => !document.querySelector('#finale').hidden); await sleep(300);
    check(`проход ${round}: колокольчики один раз вместе с карточкой финала`, await added('bells') === 1 && (await g.log()).at(-1).fin);
    await g.page.evaluate(() => { document.querySelector('#film video').playbackRate = 6; }); await g.press('#more');
    await g.until(() => !document.querySelector('#fin-end').hidden, null, 30000);
    await g.page.tap('#again'); await sleep(450);
    check(`проход ${round}: «Пройти ещё раз» — колокольчики стихли, музыка не прервалась и не удвоилась`, !!(await g.log()).filter(e => e.name === 'bells').at(-1).ended && await g.count('music') === 1 && await g.state() === 'running');
  }
  check('без ошибок JavaScript', !g.errors.length, g.errors.join());
  await g.ctx.close();
}

async function switches() {
  const g = await open(), time = () => g.page.evaluate(() => __ctx[0].currentTime);
  await g.page.tap('#go'); await g.music(); await sleep(400);
  await g.hide(true); await sleep(200); const t1 = await time(); await sleep(500); const t2 = await time();
  check('страницу свернули — музыка стоит', await g.state() === 'suspended' && t1 === t2);
  await g.hide(false); await sleep(500);
  check('вернулись — музыка продолжилась с того же места, второй не появилось', await g.state() === 'running' && await time() > t2 && await time() < t2 + .7 && await g.count('music') === 1);
  await g.page.evaluate(() => __ctx[0].suspend()); await sleep(100); await g.page.touchscreen.tap(200, 30); await sleep(200);
  check('звук остановил телефон (звонок) — возвращается при касании', await g.state() === 'running');
  await g.page.tap('#game .sound-toggle'); await sleep(200);
  check('выключатель: музыка молчит', await g.state() === 'suspended');
  await g.hide(true); await g.hide(false); await g.page.touchscreen.tap(200, 30); await sleep(200);
  check('звук выключен — сворачивание и касания его не включают', await g.state() === 'suspended');
  const [, leaf] = leafOf(0), n = (await g.log()).length; await g.go(leaf);
  check('звук выключен — эффекты молчат', (await g.log()).length === n);
  await g.page.tap('#game .sound-toggle'); await sleep(200);
  check('включили обратно — музыка продолжается, пропущенные эффекты не догоняют', await g.state() === 'running' && (await g.log()).length === n);
  await g.page.tap('#game .sound-toggle'); await g.page.reload(); await g.page.tap('#go'); await sleep(500);
  check('выбор «без звука» помнится после перезагрузки', await g.state() === undefined);
  await g.page.tap('#game .sound-toggle');
  check('и включается кнопкой уже во время игры', await g.music());
  check('без ошибок JavaScript ', !g.errors.length, g.errors.join());
  await g.ctx.close();
}

async function measure() {
  const g = await open();
  const r = await g.page.evaluate(async () => {
    const src = await (await fetch('game/audio.js')).text(), num = n => +src.match(new RegExp(n + ' = ([\\d.]+)'))[1];
    const S = num('LOOP_START'), L = num('LOOP_LENGTH'), sr = 44100, oc = new OfflineAudioContext(2, sr * 125, sr);
    const buf = await oc.decodeAudioData(await (await fetch('audio/music-loop.mp3')).arrayBuffer());
    const s = oc.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = S; s.loopEnd = S + L; s.connect(oc.destination); s.start();
    const x = (await oc.startRendering()).getChannelData(0), rms = (a, n) => { let e = 0; for (let i = 0; i < n; i++) e += x[a + i] ** 2; return 10 * Math.log10(e / n + 1e-12); };
    const step = t => { let m = 0; for (let i = Math.round(t * sr) - 300; i < t * sr + 300; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); return m; };
    const low = (from, to) => { let q = 0; for (let t = from; t < to; t += .1) q = Math.min(q, rms(Math.round(t * sr), sr * .2)); return q; };
    const seam = low(S + L - 4, S + L + .5), body = low(S, S + L - 4);
    let err = 0, en = 0; const a = buf.getChannelData(0), o = Math.round((S - .1) * sr), l = Math.round(L * sr); for (let i = 0; i < sr * .2; i++) { err += (a[o + i] - a[o + i + l]) ** 2; en += a[o + i] ** 2; }
    let peak = 0; for (const v of a) peak = Math.max(peak, Math.abs(v));
    return { seam, body, match: 10 * Math.log10(err / en), jump: step(S + L), usual: Math.max(...[.3, .7, 1.1, 1.9].map(d => step(S + L + d))), peak, len: buf.duration };
  });
  console.log('   ', JSON.stringify(r));
  check('стык: звук по обе стороны одинаков, щелчка нет', r.match < -12 && r.jump <= r.usual * 2);
  check(`на повторе нет паузы: самое тихое место там ${r.seam.toFixed(0)} дБ, внутри пьесы ${r.body.toFixed(0)} дБ`, r.seam >= r.body - .5);
  check('запись без перегруза', r.peak < 1);
  await g.ctx.close();
}
await Promise.all([playthrough(), switches(), measure()].map(p => p.catch(e => check('прогон завершился', false, e.message))));
await browser.close(); server?.kill();
console.log(`Итого: ${pass} пройдено, ${fail} провалено`);
process.exit(fail ? 1 : 0);
