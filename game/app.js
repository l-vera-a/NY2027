import {
  NODES, EXIT, CHOICES, DEAD_ENDS, STAGES, EVENTS, DEAD_END_JOKES, FINALE,
  Walker, dist, lerp, solution, adjacency, viewSize, clampCamera, inView, eventOf, isOldPassage,
} from './maze.js';
import { buildWorld, setChoice, el, seg, poly } from './scene.js';
import { sound } from './audio.js';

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
// #world — весь городок, большой статичный слой, камера двигает его через transform.
// #map   — слой размером с окно: линия, точки, подсветка; принимает касания.
const world = $('#world'), svg = $('#map'), stageBox = $('#stage');
const W = buildWorld(world);
const R = {};
{
  const g = attrs => el('g', { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...attrs }, svg);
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
  dragging: false, pid: null, last: null, virt: null, walking: false,
  best: 0, idle: 0, hint: false, joke: 0,
  shown: null,               // точка конца линии во время анимации сброса/финала
};
const HINT_AFTER = 12000;
const headPos = () => S.shown || S.walker.head();

// ---------------- Камера ----------------
const cam = { x: 0, y: 0, v: { w: 520, h: 700 }, scale: 1, focus: null };
function layout() {
  const box = $('#board').getBoundingClientRect();
  if (!box.width || !box.height) return;
  cam.v = viewSize(box.width, box.height);
  cam.scale = Math.min(box.width / cam.v.w, box.height / cam.v.h);
  const w = cam.v.w * cam.scale, h = cam.v.h * cam.scale;
  stageBox.style.width = w + 'px'; stageBox.style.height = h + 'px';
  const vb = world.viewBox.baseVal;
  world.style.width = vb.width * cam.scale + 'px'; world.style.height = vb.height * cam.scale + 'px';
  snapCamera();
}
function cameraTarget() {
  if (cam.focus) return clampCamera(cam.focus, cam.v);
  const h = headPos();
  if (!S.dragging) return clampCamera(h, cam.v);
  // Пока линию ведут, карта не дёргается за каждым движением: камера трогается,
  // только когда конец линии выходит из средней части окна.
  const dx = cam.v.w * 0.17, dy = cam.v.h * 0.17;
  const hold = (c, p, d) => (p > c + d ? p - d : p < c - d ? p + d : c);
  return clampCamera([hold(cam.x, h[0], dx), hold(cam.y, h[1], dy)], cam.v);
}
function snapCamera() { [cam.x, cam.y] = clampCamera(cam.focus || headPos(), cam.v); applyCamera(); }
function moveCamera(dt) {
  const [tx, ty] = cameraTarget(), k = 1 - Math.exp(-dt / 280);
  if (Math.abs(tx - cam.x) + Math.abs(ty - cam.y) < 0.05) return;
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
  applyCamera();
}
function applyCamera() {
  const x = cam.x - cam.v.w / 2, y = cam.y - cam.v.h / 2;
  world.style.transform = `translate3d(${(-x * cam.scale).toFixed(2)}px, ${(-y * cam.scale).toFixed(2)}px, 0)`;
  svg.setAttribute('viewBox', `${x.toFixed(2)} ${y.toFixed(2)} ${cam.v.w} ${cam.v.h}`);
}
addEventListener('resize', layout);

function applyStage(stage, animate) {
  if (!animate) world.classList.add('no-anim');
  CHOICES.forEach((_, i) => setChoice(i, stage));
  if (!animate) { world.getBoundingClientRect(); requestAnimationFrame(() => world.classList.remove('no-anim')); }
  document.querySelectorAll('.progress i').forEach(d => d.classList.toggle('done', Number(d.dataset.step) < stage));
}

function render() {
  const pts = S.walker.points();
  const d = poly(pts.length > 1 ? pts : [pts[0], pts[0]]);
  R.line.forEach(p => p.setAttribute('d', d));
  drawHead();
  const ready = S.mode === 'play' && !S.dragging && !S.walking;
  R.headRing.style.display = ready ? '' : 'none';
  // Светлые точки стоят у всех соседних узлов одинаково и не выдают верный путь.
  R.taps.replaceChildren();
  if (ready) {
    const w = S.walker, prev = w.trail[w.trail.length - 2];
    for (const n of tapTargets()) {
      if (w.cur ? n === w.last : n === prev) continue; // назад — без точки, но касание работает
      const [cx, cy] = NODES[n];
      el('circle', { cx, cy, r: 13, fill: '#ffd98a', opacity: '.25' }, R.taps);
      el('circle', { cx, cy, r: 6.5, fill: '#fff1c4', class: 'tap-dot', 'data-node': n }, R.taps);
    }
  }
}
function drawHead() {
  const [x, y] = headPos();
  for (const c of [R.head, R.headGlow, R.headRing]) { c.setAttribute('cx', x); c.setAttribute('cy', y); }
}

let toastId = 0;
function toast(text, ms = 4200) {
  const t = $('#toast'), id = ++toastId;
  t.textContent = text; t.classList.add('show');
  after(ms, () => { if (toastId === id) t.classList.remove('show'); });
}

function noteProgress() {
  const sol = solution(S.walker.stage), tr = S.walker.trail;
  let i = 0; while (i < tr.length && tr[i] === sol[i]) i++;
  const p = i + S.walker.stage * 100;
  if (p > S.best) { S.best = p; S.idle = 0; hideHint(); }
}

// Подсказка: только сама развилка, без направления. Если её не видно, камера
// ненадолго показывает её и возвращается к концу линии.
function showHint() {
  const n = S.walker.hintNode();
  S.hint = true;
  if (!n) return;
  const [x, y] = NODES[n];
  for (const c of [R.hintRing, R.hintDot]) { c.setAttribute('cx', x); c.setAttribute('cy', y); }
  R.hint.setAttribute('opacity', 1);
  if (!inView(NODES[n], [cam.x, cam.y], cam.v, -40)) {
    cam.focus = NODES[n];
    after(2200, () => { if (S.mode === 'play') cam.focus = null; });
  }
}
function hideHint() { R.hint.setAttribute('opacity', 0); S.hint = false; }

function endDrag() {
  if (S.dragging && S.pid != null) { try { svg.releasePointerCapture(S.pid); } catch {} }
  S.dragging = false; S.pid = null;
  render();
}

function onWalkEvent(e) {
  if (e.type === 'offroad') return false;        // линия просто стоит, штрафа нет
  const n = e.node, w = S.walker;
  if (n === EXIT) { finale(); return false; }
  if (DEAD_ENDS.includes(n)) { deadEnd(); return false; }
  if (w.stage < 3 && EVENTS[w.stage].node === n) { rebuild(); return false; }
  noteProgress();
  return true;
}

// ---------------- Перестройка ----------------
// Камера встаёт на развилку, старый проход закрывается, потом открываются оба
// новых. Они подсвечены одинаково: видно, что изменилось, но не куда идти.
function rebuild() {
  const w = S.walker, k = w.stage, ev = EVENTS[k];
  S.mode = 'frozen'; endDrag(); hideHint();
  w.stage = k + 1;                               // правила меняются сразу, картинка — по шагам
  cam.focus = NODES[ev.node];
  toast(ev.text, 5200);
  sound.fx('stumble');
  const mine = CHOICES.map((_, i) => i).filter(i => eventOf(i) === k);
  const old = mine.filter(isOldPassage), fresh = mine.filter(i => STAGES[k + 1].includes(i));
  const strokes = (list, color) => list.flatMap(i => [[26, .3], [9, .9]].map(([sw, op]) =>
    el('path', { d: seg(...CHOICES[i][0].map(n => NODES[n])), stroke: color, 'stroke-width': sw, opacity: op, 'data-choice': i }, R.flash)));
  R.flash.replaceChildren(); R.flash.setAttribute('opacity', 0);
  after(550, () => {
    const board = $('#board');
    board.classList.remove('shake'); void board.offsetWidth; board.classList.add('shake');
    if (ev.kind !== 'turn') sound.fx('gate');
    strokes(old, '#ff9d8a');
    old.forEach(i => setChoice(i, k + 1));
    tween(900, p => R.flash.setAttribute('opacity', Math.sin(p * Math.PI).toFixed(3)), () => {
      R.flash.replaceChildren();
      applyStage(k + 1, true);
      const from = NODES[ev.node], o = NODES[CHOICES[old[0]][0][1]], base = Math.atan2(o[1] - from[1], o[0] - from[0]);
      const lines = strokes(fresh, '#ffe9a8');
      tween(2000, p => {
        R.flash.setAttribute('opacity', Math.min(1, p * 6, (1 - p) * 4).toFixed(3));
        if (ev.kind !== 'turn') return;
        // «Повернулись дорожки»: свет старой дорожки расходится сразу к обеим новым.
        const e = 1 - Math.pow(1 - Math.min(1, p * 2), 3);
        for (const l of lines) {
          const to = NODES[CHOICES[l.dataset.choice][0][1]];
          const d = Math.atan2(to[1] - from[1], to[0] - from[0]) - base;
          l.setAttribute('transform', `rotate(${(-(1 - e) * Math.atan2(Math.sin(d), Math.cos(d)) * 180 / Math.PI).toFixed(1)} ${from[0]} ${from[1]})`);
        }
      }, () => R.flash.replaceChildren());
      after(1100, () => { cam.focus = null; S.mode = 'play'; S.idle = 0; noteProgress(); render(); });
    });
  });
}

// ---------------- Тупик ----------------
function deadEnd() {
  S.mode = 'frozen'; endDrag(); hideHint();
  toast(DEAD_END_JOKES[S.joke++ % DEAD_END_JOKES.length], 4000);
  sound.fx('deadend');
  after(1300, () => {
    const L = R.core.getTotalLength(), target = S.walker.checkpointTrail();
    const Lc = target.slice(1).reduce((sum, n, i) => sum + dist(NODES[target[i]], NODES[n]), 0);
    R.line.forEach(p => p.setAttribute('stroke-dasharray', `${L} ${L + 10}`));
    tween(Math.min(1700, 500 + (L - Lc) * 0.8), p => {
      const e = p * p * (3 - 2 * p), shown = L - (L - Lc) * e, pt = R.core.getPointAtLength(shown);
      R.line.forEach(q => q.setAttribute('stroke-dashoffset', (L - shown).toFixed(1)));
      S.shown = [pt.x, pt.y]; drawHead();
    }, () => {
      R.line.forEach(q => { q.removeAttribute('stroke-dasharray'); q.removeAttribute('stroke-dashoffset'); });
      S.shown = null;
      S.walker.resetToCheckpoint();   // до последней пройденной перестройки, не вперёд
      S.mode = 'play'; S.idle = 0; render();
    });
  });
}

// ---------------- Финал ----------------
function finale() {
  S.mode = 'finale'; endDrag(); hideHint();
  sound.fx('bells');
  const L = R.core.getTotalLength();
  R.runner.setAttribute('opacity', .95);
  tween(3600, p => {                              // свет пробегает весь путь, камера летит за ним
    const e = p * p * (3 - 2 * p), pt = R.core.getPointAtLength(L * e);
    R.runner.setAttribute('cx', pt.x); R.runner.setAttribute('cy', pt.y);
    cam.focus = [pt.x, pt.y];
  }, () => {
    R.runner.setAttribute('opacity', 0);
    cam.focus = null;
    world.classList.add('lit-city');
    after(1300, () => {
      $('#fin-title').textContent = FINALE.title;
      $('#fin-body').textContent = FINALE.body;
      $('#fin-wish').textContent = FINALE.wish;
      $('#finale').hidden = false;
      $('#again').focus({ preventScroll: true });
    });
  });
}

function restart() {
  clearClock();
  $('#finale').hidden = true;
  $('#toast').classList.remove('show');
  world.classList.remove('lit-city');
  R.flash.replaceChildren();
  S.walker = new Walker(0);
  Object.assign(S, { mode: 'play', best: 0, idle: 0, joke: 0, shown: null, walking: false });
  cam.focus = null;
  hideHint(); applyStage(0, false); render(); snapCamera();
}

// ---------------- Ввод ----------------
function toMap(e) {
  const r = stageBox.getBoundingClientRect();
  return [cam.x + (e.clientX - r.left - r.width / 2) / cam.scale, cam.y + (e.clientY - r.top - r.height / 2) / cam.scale];
}

// Узлы, до которых можно дойти одним касанием: соседи по открытым дорожкам,
// а если линия остановилась посреди дорожки — два конца этой дорожки.
function tapTargets() {
  const w = S.walker;
  return w.cur ? [w.last, w.cur.to] : adjacency(w.stage)[w.last];
}

function walkTo(node) {
  const from = S.walker.head(), to = NODES[node];
  let prev = from;
  S.walking = true; cam.focus = null; render();
  tween(140 + dist(from, to) * 1.1, p => {
    if (!S.walking) return;
    const q = lerp(from, to, p), w = S.walker;
    w.drag(prev, q, e => {
      if (e.type !== 'arrive') return false;
      S.walking = false;                         // одно касание — одна дорожка
      onWalkEvent(e);
      return false;
    });
    prev = q; render();
  }, () => { S.walking = false; render(); });
}

svg.addEventListener('pointerdown', e => {
  if (S.mode !== 'play' || S.dragging || S.walking) return;
  const p = toMap(e), head = S.walker.head(), reach = Math.max(34, 30 / cam.scale);
  if (dist(p, head) <= reach) {
    e.preventDefault();
    cam.focus = null;
    S.dragging = true; S.pid = e.pointerId; S.last = [e.clientX, e.clientY]; S.virt = head;
    svg.setPointerCapture(e.pointerId);
    render();
    return;
  }
  const next = tapTargets().filter(n => dist(p, NODES[n]) <= reach)
    .sort((a, b) => dist(p, NODES[a]) - dist(p, NODES[b]))[0];
  if (next) { e.preventDefault(); walkTo(next); }
});

// Линия повторяет движение пальца, а не его место на экране: карта под пальцем
// едет, и иначе линия «убегала» бы сама. Поводок не даёт указателю уйти от
// конца линии дальше LEASH, поэтому упереться в стену и повернуть можно без отрыва.
const LEASH = 34;
svg.addEventListener('pointermove', e => {
  if (!S.dragging || e.pointerId !== S.pid || S.mode !== 'play') return;
  const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  for (const ev of (list.length ? list : [e])) {
    const to = [S.virt[0] + (ev.clientX - S.last[0]) / cam.scale, S.virt[1] + (ev.clientY - S.last[1]) / cam.scale];
    S.last = [ev.clientX, ev.clientY];
    S.walker.drag(S.virt, to, onWalkEvent);
    if (!S.dragging || S.mode !== 'play') break;
    const h = S.walker.head(), d = dist(h, to);
    S.virt = d > LEASH ? lerp(h, to, LEASH / d) : to;
  }
  render();
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  svg.addEventListener(type, e => { if (S.dragging && e.pointerId === S.pid) endDrag(); });
}

// ---------------- Экраны, звук, пауза ----------------
const toggles = document.querySelectorAll('.sound-toggle');
toggles.forEach(b => b.addEventListener('click', () => sound.toggle()));
sound.onChange(on => toggles.forEach(b => {
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', on ? 'Выключить звук' : 'Включить звук');
}));

$('#go').addEventListener('click', () => {
  sound.start();
  $('#splash').hidden = true;
  $('#game').hidden = false;
  S.mode = 'play'; S.idle = 0;
  layout(); render();
  toast('Веди линию — или нажимай на светлые точки впереди', 3500);
});
$('#again').addEventListener('click', restart);
$('#share').addEventListener('click', async () => {
  const data = { title: 'Ну что, в 2027?', text: 'Маршрут построен. Но это не точно.', url: location.href.split('#')[0] };
  const btn = $('#share'), label = btn.textContent;
  try {
    if (navigator.share) { await navigator.share(data); return; }
    await navigator.clipboard.writeText(data.url);
    btn.textContent = 'Ссылка скопирована';
  } catch { btn.textContent = data.url; }
  setTimeout(() => { btn.textContent = label; }, 2200);
});

document.addEventListener('visibilitychange', () => {
  paused = document.hidden;
  document.body.classList.toggle('paused', paused);
  sound.setHidden(paused);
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
    if (S.mode !== 'splash') moveCamera(dt);
    snow.update(dt); snow.draw();
    if (S.mode === 'play' && !S.hint && !S.dragging) { S.idle += dt; if (S.idle > HINT_AFTER) showHint(); }
  }
  requestAnimationFrame(frame);
}

applyStage(0, false);
render();
requestAnimationFrame(frame);

// Для автотестов
window.__ny2027 = {
  S, cam, NODES,
  toScreen(node) {
    const r = stageBox.getBoundingClientRect(), p = node === '@head' ? S.walker.head() : NODES[node];
    return [r.left + r.width / 2 + (p[0] - cam.x) * cam.scale, r.top + r.height / 2 + (p[1] - cam.y) * cam.scale];
  },
};
