import {
  NODES, VIEW, EXIT, SWAPS, EVENTS, DEAD_END_JOKES, FINALE,
  Walker, dist, solution, adjacency, setLayout, fitLayout, isDeadEnd,
} from './maze.js';
import { buildWorld, setStage, setBarrier, turnRoad, el, seg, poly } from './scene.js';
import { sound } from './audio.js';
import * as film from './film.js';

const $ = s => document.querySelector(s);

// ---------------- Игровые часы (стоят, пока страница скрыта) ----------------
let paused = false;
let timers = [], tweens = [];
const after = (ms, fn) => timers.push({ t: ms, fn });
const tween = (ms, step, done) => tweens.push({ t: 0, ms, step, done });
function clearClock() { timers = []; tweens = []; }
function tick(dt) {
  for (const tw of [...tweens]) {
    tw.t += dt; const p = Math.min(1, tw.t / tw.ms); tw.step(p);
    if (p >= 1) { tweens.splice(tweens.indexOf(tw), 1); tw.done && tw.done(); }
  }
  for (const tm of [...timers]) {
    tm.t -= dt;
    if (tm.t <= 0) { timers.splice(timers.indexOf(tm), 1); tm.fn(); }
  }
}

// ---------------- Слои карты ----------------
// #world — городок и дорожки, #map — линия, точки, подсветка и касания.
// Оба слоя одного размера и показывают лабиринт целиком, от 2026 до 2027.
const world = $('#world'), svg = $('#map'), stageBox = $('#stage');
const R = {};
{
  const g = attrs => el('g', { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...attrs }, svg);
  R.veil = el('rect', { x: -50, y: -50, width: 3000, height: 3000, fill: '#081226', opacity: 0 }, svg);
  R.flash = g({ class: 'flash' });
  R.hint = g({ class: 'hint', opacity: 0 });
  R.hintRing = el('circle', { r: 30, stroke: '#ffe7a8', 'stroke-width': 4, class: 'ring' }, R.hint);
  R.hintDot = el('circle', { r: 28, stroke: '#ffe7a8', 'stroke-width': 2, 'stroke-dasharray': '5 7' }, R.hint);
  const line = g({});
  R.line = [['#ffc95e', 30, .13], ['#ffc95e', 20, .28], ['#ffcd62', 10, 1], ['#fff5d6', 3.4, 1]]
    .map(([stroke, w, opacity]) => el('path', { stroke, 'stroke-width': w, opacity }, line));
  R.core = R.line[2];
  R.runner = el('circle', { r: 15, fill: '#fff', opacity: 0 }, svg);
  R.taps = el('g', {}, svg);
  R.headRing = el('circle', { r: 20, fill: 'none', stroke: '#ffe2a0', 'stroke-width': 3, class: 'ring' }, svg);
  R.headGlow = el('circle', { r: 17, fill: '#ffd98a', opacity: '.35' }, svg);
  R.head = el('circle', { r: 9, fill: '#fff6dc' }, svg);
}

// ---------------- Состояние игры ----------------
const S = {
  mode: 'splash',            // splash | play | frozen | finale
  walker: new Walker(0),
  dragging: false, pid: null, last: null, walking: false,
  best: 0, idle: 0, hint: false, joke: 0, asking: null,
};
const HINT_AFTER = 12000;

// ---------------- Размер поля ----------------
// Расположение выбирается по форме окна: вертикальное или горизонтальное.
// Граф один и тот же, поэтому поворот телефона не сбивает прохождение.
let scale = 1;
function layout() {
  const box = $('#board'), cs = getComputedStyle(box);
  const w = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const h = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  if (w <= 0 || h <= 0) return;
  const fit = fitLayout(w, h), same = world.firstChild && fit.mode === VIEW.mode && Math.abs(fit.h - VIEW.h) < 12;
  if (!same && (S.mode !== 'frozen' || S.asking)) {   // пока дороги поворачиваются, карту не перекладываем
    endDrag(); hideHint(); setLayout(fit.mode, fit.h); buildWorld(world);
    applyStage(S.walker.stage - (S.asking === 'event'));   // карточка ещё открыта — дороги прежние
  }
  scale = Math.min(w / VIEW.w, h / VIEW.h);
  stageBox.style.width = VIEW.w * scale + 'px'; stageBox.style.height = VIEW.h * scale + 'px';
  svg.setAttribute('viewBox', `0 0 ${VIEW.w} ${VIEW.h}`);
  // Конец линии и точки выбора не мельче, чем нужно глазу: размер в пикселях.
  const k = Math.max(1, .52 / scale);
  R.head.setAttribute('r', 9 * k); R.headGlow.setAttribute('r', 17 * k); R.headRing.setAttribute('r', 20 * k);
  R.dot = k;
  render();
  if (S.asking === 'dead') placeNote();
}
addEventListener('resize', layout);

function applyStage(stage) {
  world.classList.add('no-anim');
  setStage(stage);
  world.getBoundingClientRect(); requestAnimationFrame(() => world.classList.remove('no-anim'));
  markProgress(stage);
}
function markProgress(stage) {
  document.querySelectorAll('.progress i').forEach(d => d.classList.toggle('done', Number(d.dataset.step) < stage));
}

function render() {
  const pts = S.walker.points();
  const d = poly(pts.length > 1 ? pts : [pts[0], pts[0]]);
  R.line.forEach(p => p.setAttribute('d', d));
  drawHead();
  const ready = S.mode === 'play' && !S.dragging && !S.walking;
  R.headRing.style.display = ready ? '' : 'none';
  // Светлые точки — только при настоящем выборе: по одной на каждую улицу
  // развилки, все одинаковые. Где продолжение одно, точек нет.
  R.taps.replaceChildren();
  if (ready) for (const n of S.walker.choices()) {
    const [cx, cy] = NODES[n];
    el('circle', { cx, cy, r: 17 * R.dot, fill: '#ffd98a', opacity: '.3' }, R.taps);
    el('circle', { cx, cy, r: 9 * R.dot, fill: '#fff1c4', class: 'tap-dot', 'data-node': n }, R.taps);
  }
}
function drawHead() {
  const [x, y] = S.walker.head();
  for (const c of [R.head, R.headGlow, R.headRing]) { c.setAttribute('cx', x); c.setAttribute('cy', y); }
}

// «2026-й» и подобные слова не рвём на переносе
function setText(e, text) {
  e.replaceChildren(...text.split(/(\S*-\S*)/).map((w, i) => {
    if (i % 2 === 0) return w;
    const n = document.createElement('span'); n.style.whiteSpace = 'nowrap'; n.textContent = w; return n;
  }));
}
let toastId = 0;
function toast(text, ms = 4200) {                // только стартовая подсказка в шапке
  const t = $('#toast'), id = ++toastId;
  setText(t, text); t.classList.add('show');
  after(ms, () => { if (toastId === id) t.classList.remove('show'); });
}

// Окно с одной кнопкой: игра ждёт её нажатия. Первые полсекунды кнопка не
// срабатывает — палец мог уже опускаться на дорогу, когда окно открылось.
const ARM_MS = 500;
function arm(btn) {
  btn.disabled = true;
  after(ARM_MS, () => { btn.disabled = false; btn.focus({ preventScroll: true }); });
}
function ask(id, btn) {
  S.mode = 'frozen'; S.asking = id; endDrag(); hideHint();
  $('#toast').classList.remove('show');
  $('#' + id).classList.add('show'); arm(btn);
}
function answered(id) {
  if (S.asking !== id) return false;
  closeAsk(); return true;
}
function closeAsk() {
  S.asking = null;
  document.querySelectorAll('.ask').forEach(b => b.classList.remove('show'));
}

// Плашка тупика — рядом с концом линии, целиком в поле, по возможности не на пути назад.
function placeNote() {
  const box = $('#note'), W = stageBox.clientWidth, H = stageBox.clientHeight, w = S.walker, gap = 6;
  const bw = box.offsetWidth, bh = box.offsetHeight, px = n => NODES[n].map(v => v * scale), adj = adjacency(w.stage);
  // Путь назад — до ближайшей развилки включительно и на шаг дальше; остальная линия менее важна.
  const back = w.trail.slice().reverse(), f = back.findIndex((n, i) => i && adj[n].length > 2), must = f < 0 ? back.length : f + 1;
  const dots = [];
  back.slice(1).forEach((n, i) => {
    const [a, b] = [px(back[i]), px(n)];
    for (let t = 0; t <= 1; t += .125) dots.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, i < must ? 1000 : 1]);
  });
  const head = px(w.last), road = 21 * scale + 3;
  let best = null;
  for (let x = gap; x <= W - bw - gap; x += 6) for (let y = gap; y <= H - bh - gap; y += 6) {
    const near = Math.hypot(Math.max(x - head[0], 0, head[0] - x - bw), Math.max(y - head[1], 0, head[1] - y - bh));
    let cost = near + Math.abs(x + bw / 2 - head[0]) * .1;
    for (const [dx, dy, c] of dots) if (dx > x - road && dx < x + bw + road && dy > y - road && dy < y + bh + road) cost += c;
    if (!best || cost < best.cost) best = { cost, x, y };
  }
  box.style.left = best.x + 'px'; box.style.top = best.y + 'px';
}
function deadEnd() {
  setText($('#note-text'), DEAD_END_JOKES[S.joke++ % DEAD_END_JOKES.length]);
  placeNote(); ask('dead', $('#retry'));
  sound.fx('deadend');
}
// «Попробую ещё раз»: линия гаснет до точки сброса, перестройки остаются.
$('#retry').addEventListener('click', () => {
  if (!answered('dead')) return;
  const gone = S.walker.rewind().map(n => NODES[n]);
  const ghost = el('path', { d: poly(gone), fill: 'none', stroke: '#ffd98a', 'stroke-width': 12, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: 'ghost' }, R.line[0].parentNode);
  tween(700, p => ghost.setAttribute('opacity', (.8 * (1 - p)).toFixed(2)), () => ghost.remove());
  S.mode = 'play'; S.idle = 0; render();
});

function noteProgress() {
  const sol = solution(S.walker.stage), tr = S.walker.trail;
  let i = 0; while (i < tr.length && tr[i] === sol[i]) i++;
  const p = i + S.walker.stage * 100;
  if (p > S.best) { S.best = p; S.idle = 0; hideHint(); }
}

// Подсказка: только сама развилка, без направления.
function showHint() {
  const n = S.walker.hintNode();
  S.hint = true;
  if (!n) return;
  const [x, y] = NODES[n];
  for (const c of [R.hintRing, R.hintDot]) { c.setAttribute('cx', x); c.setAttribute('cy', y); }
  R.hint.setAttribute('opacity', 1);
}
function hideHint() { R.hint.setAttribute('opacity', 0); S.hint = false; }

function endDrag() {
  if (S.dragging && S.pid != null) { try { svg.releasePointerCapture(S.pid); } catch {} }
  S.dragging = false; S.pid = null;
  render();
}

function onWalkEvent(e) {
  if (e.type === 'attempt') { rebuild(); return false; }   // шаг на участок, который сейчас закроется
  const n = e.node, w = S.walker;
  if (n === EXIT) { finale(); return false; }
  if (isDeadEnd(w.stage, n)) { deadEnd(); return false; }
  noteProgress();
  return true;
}

// ---------------- Перестройка ----------------
// Два отрезка впереди поворачиваются вокруг своих развилок и соединяют другие
// улицы. Один меняет верный путь, другой — ложный; выглядят они одинаково.
// Начинается только при попытке войти на закрывающийся участок (Walker.go);
// линия стоит перед ним, и под ней ничего не меняется.
// Порядок: карточка с шуткой в центре → «Идём дальше» → дороги меняются на
// притемнённом поле, где ярко видны только сменные отрезки.
function rebuild() {
  const w = S.walker;
  setText($('#event-text'), EVENTS[w.stage].text);
  w.stage++;                                     // правила меняются сразу, картинка — после кнопки
  ask('event', $('#onward'));
  sound.fx('stumble');
}
$('#onward').addEventListener('click', () => {
  const k = S.walker.stage - 1;
  if (answered('event')) after(400, () => turnRoads(k, EVENTS[k]));
});
function turnRoads(k, ev) {
  const mine = SWAPS.map((_, i) => i).filter(i => SWAPS[i].k === k);
  const glow = (edge, i, color) => [[52, .45], [18, 1]].map(([sw, op]) =>
    el('path', { d: seg(...edge.map(n => NODES[n])), stroke: color, 'stroke-width': sw, opacity: op, 'data-swap': i }, R.flash));
  const pulse = p => R.flash.setAttribute('opacity', (.55 + .45 * Math.cos(p * Math.PI * 4)).toFixed(3));
  R.flash.replaceChildren(); R.flash.setAttribute('opacity', 1);
  mine.forEach(i => glow(SWAPS[i].old, i, '#ff8a78'));
  tween(300, p => R.veil.setAttribute('opacity', (p * .6).toFixed(2)));
  tween(1000, pulse, () => {                      // 1. что закроется
    R.flash.replaceChildren(); R.flash.setAttribute('opacity', 1);
    const board = $('#board');
    board.classList.remove('shake'); void board.offsetWidth; board.classList.add('shake');
    if (ev.kind === 'gate') sound.fx('gate');      // калитка есть только в первой перестройке
    mine.forEach(i => setBarrier(i, true));
    const arms = mine.map(i => glow(SWAPS[i].now, i, '#ffe9a8'));
    tween(1200, p => mine.forEach((i, j) => {     // 2. поворот
      const turn = turnRoad(i, p * p * (3 - 2 * p));
      arms[j].forEach(a => a.setAttribute('transform', turn));
    }), () => {
      setStage(k + 1); markProgress(k + 1);
      if (k > 0) film.prepare();                  // впереди последний район — пора качать мультфильм
      tween(1500, pulse, () => {                  // 3. что открылось
        tween(700, p => { R.veil.setAttribute('opacity', (.6 * (1 - p)).toFixed(2)); R.flash.setAttribute('opacity', (1 - p).toFixed(2)); }, () => R.flash.replaceChildren());
        S.mode = 'play'; S.idle = 0; noteProgress(); layout();
      });
    });
  });
}

// ---------------- Финал ----------------
function finale() {
  S.mode = 'finale'; endDrag(); hideHint();
  const L = R.core.getTotalLength();
  R.runner.setAttribute('opacity', .95);
  tween(3600, p => {                              // свет пробегает весь путь, он проходит через весь городок
    const e = p * p * (3 - 2 * p), pt = R.core.getPointAtLength(L * e);
    R.runner.setAttribute('cx', pt.x); R.runner.setAttribute('cy', pt.y);
  }, () => {
    R.runner.setAttribute('opacity', 0);
    world.classList.add('lit-city');
    after(1300, () => {                           // 1. поздравление ждёт «А ещё...»
      $('#fin-title').textContent = FINALE.title;
      $('#fin-body').textContent = FINALE.body;
      $('#fin-wish').textContent = FINALE.wish;
      $('#fin-more').hidden = false; $('#fin-end').hidden = true;
      $('#finale').hidden = false; arm($('#more'));
      sound.fx('bells');
    });
  });
}
// Мультфильм запускается прямо из нажатия: так телефон разрешает ему звук.
$('#more').addEventListener('click', () => {
  $('#finale').hidden = true;
  sound.hold(true);                              // 2. музыка ждёт
  film.play(() => {                              // 3. финальный экран
    $('#fin-more').hidden = true; $('#fin-end').hidden = false;
    $('#finale').hidden = false;
    sound.hold(false);
    $('#again').focus({ preventScroll: true });
  });
});

function restart() {
  clearClock(); film.stop(); sound.stopFx(); sound.hold(false);
  $('#finale').hidden = true;
  $('#toast').classList.remove('show'); closeAsk();
  R.veil.setAttribute('opacity', 0);
  world.classList.remove('lit-city');
  R.flash.replaceChildren();
  S.walker = new Walker(0);
  Object.assign(S, { mode: 'play', best: 0, idle: 0, joke: 0, walking: false });
  hideHint(); applyStage(0); layout();
}

// ---------------- Ввод ----------------
function toMap(e) {
  const r = stageBox.getBoundingClientRect();
  return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale];
}

// Нажатие на дорогу ведёт линию по ней до следующей развилки, нажатие на свою
// линию — назад до этого места. Идёт теми же шагами Walker.go, что и ведение.
function walkAlong(path) {
  const w = S.walker, node = path[0];
  if (node == null || !S.walking || S.mode !== 'play') { S.walking = false; render(); return; }
  const back = w.cur && node === w.last, a = back ? w.cur.to : w.last;
  const t0 = !w.cur ? 0 : back ? 1 - w.cur.t : w.cur.t;
  let going = true;
  tween(60 + dist(NODES[a], NODES[node]) * (1 - t0) * 1.2, p => {
    if (!going || S.mode !== 'play') return;
    going = p < 1 ? w.go([], [a, node], t0 + (1 - t0) * p, onWalkEvent) : w.go([node], null, 0, onWalkEvent);
    render();
  }, () => {
    if (going) walkAlong(path.slice(1)); else { S.walking = false; render(); }
  });
}
function tapRoad(p) {
  const path = S.walker.tapPath(p);
  if (path) { S.walking = true; render(); walkAlong(path); }
}

const SLOP = 7;                                    // меньше этого сдвига, px, — нажатие, а не ведение
svg.addEventListener('pointerdown', e => {
  if (S.mode !== 'play' || S.dragging || S.walking) return;
  e.preventDefault();
  const p = toMap(e), head = S.walker.head();
  if (dist(p, head) * scale > 24) { tapRoad(p); return; }
  // Палец у конца линии: начнётся ведение, а если он не сдвинется — это нажатие.
  // Палец редко попадает точно в конец линии; эта поправка тает по мере движения.
  S.dragging = true; S.pid = e.pointerId; S.moved = false; S.travel = 0;
  S.start = p; S.finger = p; S.last = head; S.off = [p[0] - head[0], p[1] - head[1]];
  svg.setPointerCapture(e.pointerId);
  render();
});

svg.addEventListener('pointermove', e => {
  if (!S.dragging || e.pointerId !== S.pid || S.mode !== 'play') return;
  const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  for (const ev of (list.length ? list : [e])) {
    const f = toMap(ev);
    if (!S.moved && dist(f, S.start) * scale < SLOP) continue;
    S.moved = true; S.travel += dist(f, S.finger); S.finger = f;
    const k = Math.max(0, 1 - S.travel / 120), p = [f[0] - S.off[0] * k, f[1] - S.off[1] * k];
    S.walker.drag(S.last, p, onWalkEvent);
    S.last = p;
    if (!S.dragging || S.mode !== 'play') break;
  }
  render();
});
svg.addEventListener('pointerup', e => {
  if (!S.dragging || e.pointerId !== S.pid) return;
  const tap = !S.moved && S.start;
  if (S.mode === 'play') S.walker.settle(13 / scale, onWalkEvent);
  endDrag();
  if (tap && S.mode === 'play') tapRoad(tap);
});
for (const type of ['pointercancel', 'lostpointercapture']) {
  svg.addEventListener(type, e => { if (S.dragging && e.pointerId === S.pid) endDrag(); });
}

// ---------------- Экраны, звук, пауза ----------------
const toggles = document.querySelectorAll('.sound-toggle');
toggles.forEach(b => b.addEventListener('click', () => sound.toggle()));
sound.onChange(on => film.setMuted(!on));
sound.onChange(on => toggles.forEach(b => {
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', on ? 'Выключить звук' : 'Включить звук');
}));

$('#go').addEventListener('click', () => {
  sound.start();
  $('#splash').hidden = true;
  $('#game').hidden = false;
  S.mode = 'play'; S.idle = 0;
  layout();
  toast('Веди линию — или нажимай на дорогу', 3500);
});
$('#again').addEventListener('click', restart);
$('#share').addEventListener('click', async () => {
  const data = { title: 'Ну что, в 2027?', text: 'Маршрут построен. Но это не точно.', url: location.origin + location.pathname };
  const btn = $('#share'), say = text => { btn.textContent = text; setTimeout(() => { btn.textContent = 'Поделиться'; }, 2200); };
  if (navigator.share) {
    try { await navigator.share(data); return; }
    catch (e) { if (e.name === 'AbortError') return; }   // передумали делиться; иначе — копируем
  }
  try { await navigator.clipboard.writeText(data.url); say('Ссылка скопирована'); }
  catch { say(data.url); }
});

document.addEventListener('visibilitychange', () => {
  paused = document.hidden;
  document.body.classList.toggle('paused', paused);
  sound.setHidden(paused); film.setHidden(paused);
  if (paused) endDrag();
});

// ---------------- Снег ----------------
const snow = (() => {
  const c = $('#snow'), ctx = c.getContext('2d');
  let W = 0, H = 0, flakes = [];
  function resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight; c.width = W * dpr; c.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.min(170, Math.round(W * H / 7000));
    flakes = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 0.6 + Math.random() * 2.2, v: 12 + Math.random() * 30, ph: Math.random() * 6.28, a: 0.35 + Math.random() * 0.5 }));
  }
  addEventListener('resize', resize); resize();
  return {
    update(dt) {
      const s = dt / 1000;
      for (const f of flakes) {
        f.y += f.v * s * (0.6 + f.r / 3); f.ph += s * 0.9; f.x += Math.sin(f.ph) * 10 * s;
        if (f.y > H + 4) { f.y = -4; f.x = Math.random() * W; }
      }
    },
    draw() {
      ctx.clearRect(0, 0, W, H);
      for (const f of flakes) { ctx.globalAlpha = f.a; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fillStyle = '#fff'; ctx.fill(); }
    },
  };
})();

// ---------------- Главный цикл ----------------
let lastTs = performance.now();
function frame(ts) {
  const dt = Math.min(250, ts - lastTs); lastTs = ts;
  if (!paused) {
    tick(dt);
    snow.update(dt); snow.draw();
    if (S.mode === 'play' && !S.hint && !S.dragging) { S.idle += dt; if (S.idle > HINT_AFTER) showHint(); }
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

// Для автотестов
window.__ny2027 = {
  S, NODES, VIEW, get scale() { return scale; },
  toScreen(node) {
    const r = stageBox.getBoundingClientRect(), p = node === '@head' ? S.walker.head() : NODES[node];
    return [r.left + p[0] * scale, r.top + p[1] * scale];
  },
};
