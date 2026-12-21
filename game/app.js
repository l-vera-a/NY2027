import {
  VIEW, NODES, START, EXIT, FIXED, CHOICES, DEAD, DEAD_ENDS, STAGES, EVENTS,
  DEAD_END_JOKES, FINALE, Walker, dist, lerp, solution, adjacency,
} from './maze.js';
import { SCENERY, RIVER, POND, BRIDGE } from './scenery.js';
import { sound } from './audio.js';

const NS = 'http://www.w3.org/2000/svg';
const $ = s => document.querySelector(s);
function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.append(e);
  return e;
}
const seg = (a, b) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`;
const poly = pts => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
const angle = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
function rnd(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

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

// ---------------- Карта ----------------
const svg = $('#map');
const R = {}; // ссылки на элементы карты
let root;      // группа с рамкой, куда рисуется вся карта

function buildMap() {
  const rand = rnd(2027);
  const defs = el('defs', {}, svg);
  root = el('g', { 'clip-path': 'url(#frame)' }, svg);
  defs.innerHTML = `
    <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1b2c4f"/><stop offset=".5" stop-color="#2a3f66"/><stop offset="1" stop-color="#32496f"/>
    </linearGradient>
    <radialGradient id="warm"><stop offset="0" stop-color="#ffcf76" stop-opacity=".55"/><stop offset="1" stop-color="#ffcf76" stop-opacity="0"/></radialGradient>
    <radialGradient id="portal" cx=".5" cy=".75" r=".7"><stop offset="0" stop-color="#fff6d6"/><stop offset=".45" stop-color="#ffd27a"/><stop offset="1" stop-color="#c77b2b" stop-opacity=".2"/></radialGradient>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="glow-strong" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7"/></filter>
    <pattern id="cobble" width="16" height="14" patternUnits="userSpaceOnUse">
      <rect width="16" height="14" fill="#6f655f"/>
      <rect x=".8" y=".8" width="7" height="5.6" rx="2.4" fill="#8f8379"/>
      <rect x="8.8" y=".8" width="6.4" height="5.6" rx="2.4" fill="#83786f"/>
      <rect x="-3.2" y="7.6" width="7" height="5.6" rx="2.4" fill="#867a71"/>
      <rect x="4.8" y="7.6" width="7" height="5.6" rx="2.4" fill="#968a7f"/>
      <rect x="12.8" y="7.6" width="7" height="5.6" rx="2.4" fill="#867a71"/>
    </pattern>
    <pattern id="stripes" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="8" height="8" fill="#f4efe6"/><rect width="4" height="8" fill="#c8443a"/>
    </pattern>
    <clipPath id="frame"><rect width="${VIEW.w}" height="${VIEW.h}" rx="22"/></clipPath>`;

  // Земля и снег
  el('rect', { width: VIEW.w, height: VIEW.h, fill: 'url(#ground)' }, root);
  const tex = el('g', { opacity: '1' }, root);
  for (let i = 0; i < 70; i++) {
    el('ellipse', { cx: rand() * VIEW.w, cy: rand() * VIEW.h, rx: 20 + rand() * 50, ry: 7 + rand() * 14,
      fill: '#8aa0c6', opacity: (0.06 + rand() * 0.12).toFixed(2) }, tex);
  }
  const sparkle = el('g', {}, root);
  for (let i = 0; i < 140; i++) {
    el('circle', { cx: rand() * VIEW.w, cy: rand() * VIEW.h, r: (0.6 + rand() * 1.1).toFixed(1), fill: '#fff',
      opacity: (0.25 + rand() * 0.5).toFixed(2), class: rand() < 0.3 ? 'twinkle' : '', style: `animation-delay:${(rand() * 2.6).toFixed(2)}s` }, sparkle);
  }

  // Тёплые пятна света от домов
  const pools = el('g', {}, root);
  for (const o of SCENERY) if (o.type === 'house' || o.type === 'church') el('circle', { cx: o.x, cy: o.y + 6, r: 70 * o.s, fill: 'url(#warm)', opacity: '.55' }, pools);

  // Река и пруд
  const river = el('g', {}, root);
  el('path', { d: poly(RIVER), fill: 'none', stroke: '#c5d3e8', 'stroke-width': 40, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, river);
  el('ellipse', { cx: POND.x, cy: POND.y, rx: POND.r + 7, ry: POND.r * 0.8 + 7, fill: '#c5d3e8' }, river);
  el('path', { d: poly(RIVER), fill: 'none', stroke: '#14274a', 'stroke-width': 28, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, river);
  el('ellipse', { cx: POND.x, cy: POND.y, rx: POND.r, ry: POND.r * 0.8, fill: '#14274a' }, river);
  el('path', { d: poly(RIVER), fill: 'none', stroke: '#ffd88f', 'stroke-width': 2.5, 'stroke-dasharray': '6 54', opacity: '.55', class: 'river-shine' }, river);
  el('ellipse', { cx: POND.x - 4, cy: POND.y - 3, rx: POND.r * 0.55, ry: POND.r * 0.28, fill: '#3b5a8a', opacity: '.6' }, river);

  // Декорации, которые стоят «за» дорожками (выше по карте), рисуем сейчас,
  // остальные — после дорожек, чтобы глубина читалась.
  const sceneBack = el('g', {}, root);

  // Дорожки: тень, снежный бортик, бордюр, брусчатка — общими слоями, чтобы стыки
  // на развилках были чистыми. Сменный участок в каждом слое — своя подгруппа:
  // закрытый участок исчезает целиком (все четыре подгруппы), открытый сливается
  // с постоянными дорожками без шва.
  const entrance = [[NODES.S[0], NODES.S[1]], [NODES.S[0], 1040]]; // въезд из-под арки 2026 (декор)
  R.choice = CHOICES.map(() => ({ road: [] }));
  const layer = (stroke, width, extra = {}) => {
    const g = el('g', { fill: 'none', stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra }, root);
    for (const [a, b] of [...FIXED, ...DEAD]) el('path', { d: seg(NODES[a], NODES[b]) }, g);
    el('path', { d: seg(...entrance) }, g);
    CHOICES.forEach((pair, i) => {
      const sub = el('g', { class: 'choice-road', opacity: 0 }, g);
      for (const [a, b] of pair) el('path', { d: seg(NODES[a], NODES[b]) }, sub);
      R.choice[i].road.push(sub);
    });
  };
  layer('#0e1930', 46, { opacity: '.55', transform: 'translate(0 4)' });
  layer('#eef3fa', 40);
  layer('#aebdd3', 34);
  layer('url(#cobble)', 27);

  // Тупики: сугроб в конце
  const drifts = el('g', {}, root);
  for (const [, leaf] of DEAD) {
    const [x, y] = NODES[leaf];
    el('circle', { cx: x, cy: y, r: 15, fill: '#e9eff8' }, drifts);
    el('circle', { cx: x - 4, cy: y - 4, r: 7, fill: '#ffffff' }, drifts);
  }

  // Мост на R–N
  {
    const a = NODES[BRIDGE.a], b = NODES[BRIDGE.b], c = lerp(a, b, BRIDGE.t), ang = angle(a, b);
    const g = el('g', { transform: `translate(${c[0]} ${c[1]}) rotate(${ang})` }, root);
    R.gap = el('rect', { x: -14, y: -14, width: 28, height: 28, fill: '#14274a', opacity: 0, class: 'snowcover' }, g);
    const inner = el('g', { class: 'barrier', style: 'transform-origin:50% 50%;transition-duration:1.2s' }, g);
    el('rect', { x: -26, y: -20, width: 52, height: 40, rx: 6, fill: '#7d736b' }, inner);
    el('rect', { x: -26, y: -20, width: 52, height: 40, rx: 6, fill: 'url(#cobble)' }, inner);
    el('rect', { x: -28, y: -23, width: 56, height: 7, rx: 3.5, fill: '#e8eef7', stroke: '#9fb0c8' }, inner);
    el('rect', { x: -28, y: 16, width: 56, height: 7, rx: 3.5, fill: '#e8eef7', stroke: '#9fb0c8' }, inner);
    const l = el('g', { fill: '#ffd98a', filter: 'url(#glow)' }, inner);
    for (const x of [-22, -8, 6, 20]) { el('circle', { cx: x, cy: -19.5, r: 1.8 }, l); el('circle', { cx: x, cy: 19.5, r: 1.8 }, l); }
    R.bridge = inner;
  }

  // Огоньки вдоль открытых дорожек
  const lightsStatic = el('g', { class: 'lights' }, root);
  const addLights = (a, b, g) => {
    const A = NODES[a], B = NODES[b], L = dist(A, B);
    if (L < 56) return;
    const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L, nx = -uy, ny = ux, trim = 24;
    for (const side of [-19.5, 19.5]) {
      const p = [A[0] + ux * trim + nx * side, A[1] + uy * trim + ny * side];
      const q = [B[0] - ux * trim + nx * side, B[1] - uy * trim + ny * side];
      el('path', { d: seg(p, q), stroke: '#ffd98a', 'stroke-width': 3.4, 'stroke-linecap': 'round', 'stroke-dasharray': '0.01 13', fill: 'none' }, g);
    }
  };
  lightsStatic.setAttribute('filter', 'url(#glow)');
  for (const [a, b] of [...FIXED, ...DEAD]) addLights(a, b, lightsStatic);
  CHOICES.forEach((pair, i) => {
    const g = el('g', { class: 'lights', filter: 'url(#glow)' }, root);
    for (const [a, b] of pair) addLights(a, b, g);
    R.choice[i].lights = g;
  });

  // Преграды на концах закрытых участков
  const barrierG = el('g', {}, root);
  CHOICES.forEach((pair, i) => {
    const kind = EVENTS[Math.floor(i / 2)].kind;
    const ends = [[pair[0][0], pair[0][1]], [pair[1][1], pair[1][0]]];
    R.choice[i].barriers = ends.map(([from, to]) => {
      // 22 ед. от узла — сразу за бортиком открытой дорожки: калитка/ограда стоит
      // в устье закрытого прохода, а не посреди снега, где дорожки уже нет.
      const A = NODES[from], B = NODES[to], p = lerp(A, B, 22 / dist(A, B));
      const g = el('g', { transform: `translate(${p[0].toFixed(1)} ${p[1].toFixed(1)}) rotate(${angle(A, B).toFixed(1)})` }, barrierG);
      return drawBarrier(kind, g);
    });
    R.choice[i].kind = kind;
  });

  // Ворота 2026 и 2027
  drawGate2026();
  drawGate2027();

  // Фонари у дорожек
  const lamps = el('g', {}, root);
  for (const [a, b, side] of [['S', 'A', 1], ['A', 'B', -1], ['B', 'D', 1], ['M', 'F', 1], ['N', 'H', -1], ['D', 'P', -1], ['Q', 'M', 1], ['F', 'T', 1], ['W', 'X', -1], ['F', 'R', -1]]) {
    const A = NODES[a], B = NODES[b], L = dist(A, B), m = lerp(A, B, 0.5);
    const nx = -(B[1] - A[1]) / L * side, ny = (B[0] - A[0]) / L * side;
    drawLamp(m[0] + nx * 27, m[1] + ny * 27, lamps);
  }

  // Декорации
  const sceneFront = el('g', {}, root);
  for (const o of [...SCENERY].sort((p, q) => p.y - q.y)) drawThing(o, sceneFront);

  // Подсказка, линия, голова
  R.hint = el('g', { opacity: 0, style: 'transition:opacity .6s' }, root);
  R.hintPath = el('path', { fill: 'none', stroke: '#fff1c4', 'stroke-width': 6, 'stroke-linecap': 'round', 'stroke-dasharray': '2 10', filter: 'url(#glow)' }, R.hint);
  R.hintRing = el('circle', { r: 24, fill: 'none', stroke: '#ffe7a8', 'stroke-width': 3, class: 'hint-ring' }, R.hint);
  R.hintDot = el('circle', { r: 26, fill: 'none', stroke: '#ffe7a8', 'stroke-width': 1.5, 'stroke-dasharray': '4 6', opacity: '.8' }, R.hint);

  const line = el('g', { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, root);
  R.halo = el('path', { stroke: '#ffc95e', 'stroke-width': 26, opacity: '.25', filter: 'url(#soft)' }, line);
  R.core = el('path', { stroke: '#ffcd62', 'stroke-width': 10, filter: 'url(#glow)' }, line);
  R.inner = el('path', { stroke: '#fff5d6', 'stroke-width': 3.2 }, line);
  R.runner = el('path', { stroke: '#ffffff', 'stroke-width': 9, opacity: 0, filter: 'url(#glow-strong)' }, line);
  R.ghost = el('g', { opacity: 0, fill: 'none', stroke: '#fff3c8', 'stroke-width': 24, 'stroke-linecap': 'round', filter: 'url(#soft)' }, root);
  R.taps = el('g', { fill: '#fff1c4', filter: 'url(#glow)' }, root);
  R.headRing = el('circle', { r: 18, fill: 'none', stroke: '#ffe2a0', 'stroke-width': 3, class: 'head-ring' }, root);
  R.head = el('circle', { r: 8.5, fill: '#fff6dc', filter: 'url(#glow-strong)' }, root);
}

function drawBarrier(kind, g) {
  // Локальные координаты: дорожка идёт вдоль оси x, поперёк — от −18 до 18.
  let inner;
  if (kind === 'gate') {
    el('circle', { cx: 0, cy: -19, r: 4.2, fill: '#4a2f1b' }, g);
    el('circle', { cx: 0, cy: 19, r: 4.2, fill: '#4a2f1b' }, g);
    inner = el('g', { class: 'barrier', style: 'transform-origin:50% 0%' }, g);
    el('rect', { x: -3.5, y: -19, width: 7, height: 38, rx: 2, fill: '#9a6638', stroke: '#4a2f1b', 'stroke-width': 1.5 }, inner);
    for (const y of [-12, -4, 4, 12]) el('line', { x1: -3.5, x2: 3.5, y1: y, y2: y, stroke: '#4a2f1b', 'stroke-width': 1 }, inner);
    el('rect', { x: -4.5, y: -19, width: 3.5, height: 38, rx: 1.7, fill: '#f4f7fc' }, inner);
  } else if (kind === 'turn') {
    inner = el('g', { class: 'barrier', style: 'transform-origin:50% 50%' }, g);
    el('ellipse', { cx: 4, cy: 0, rx: 12, ry: 21, fill: '#e9eff8' }, inner);
    el('rect', { x: -3.5, y: -21, width: 7, height: 42, rx: 3.5, fill: 'url(#stripes)', stroke: '#7b2a24', 'stroke-width': 1 }, inner);
    el('circle', { cx: 0, cy: -21, r: 3, fill: '#ffd98a', filter: 'url(#glow)' }, inner);
  } else {
    inner = el('g', { class: 'barrier', style: 'transform-origin:50% 50%' }, g);
    el('rect', { x: -2.5, y: -21, width: 5, height: 42, rx: 1.5, fill: '#2a3142' }, inner);
    for (const y of [-21, -10.5, 0, 10.5, 21]) {
      el('circle', { cx: 0, cy: y, r: 3.6, fill: '#3a4357', stroke: '#11151f', 'stroke-width': 1 }, inner);
      el('circle', { cx: -1, cy: y - 1.2, r: 2.2, fill: '#f4f7fc' }, inner);
    }
    el('rect', { x: -4, y: -21, width: 2.4, height: 42, rx: 1.2, fill: '#f4f7fc', opacity: '.9' }, inner);
  }
  return inner;
}

function drawLamp(x, y, parent) {
  const g = el('g', { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})` }, parent);
  el('circle', { cx: 0, cy: -10, r: 26, fill: 'url(#warm)', opacity: '.9' }, g);
  el('line', { x1: 0, y1: 4, x2: 0, y2: -10, stroke: '#1e2535', 'stroke-width': 2.4 }, g);
  el('rect', { x: -3.6, y: -17, width: 7.2, height: 8, rx: 1.5, fill: '#ffe4a6', stroke: '#2a2f3d', 'stroke-width': 1.2, filter: 'url(#glow)' }, g);
  el('ellipse', { cx: 0, cy: 4.5, rx: 5, ry: 2, fill: '#eef3fa' }, g);
}

function drawThing(o, parent) {
  const g = el('g', { transform: `translate(${o.x} ${o.y}) scale(${o.flip ? -o.s : o.s} ${o.s})` }, parent);
  el('ellipse', { cx: 0, cy: 22, rx: o.type === 'fir' ? 18 : 30, ry: 6, fill: '#0e1930', opacity: '.35' }, g);
  if (o.type === 'house') {
    el('rect', { x: -24, y: -6, width: 48, height: 30, fill: '#5e4334' }, g);
    el('path', { d: 'M-24 2H24M-24 14H24M-8-6V24M8-6V24', stroke: '#3a281e', 'stroke-width': 1.6 }, g);
    el('rect', { x: 11, y: -32, width: 7, height: 14, fill: '#7b5240' }, g);
    el('rect', { x: 10, y: -34, width: 9, height: 4, rx: 2, fill: '#f4f7fc' }, g);
    el('path', { d: 'M-31-4L0-33L31-4Z', fill: '#33261f' }, g);
    el('path', { d: 'M-33-3L0-36L33-3L28 0Q24 4 20 0Q15 5 10 0Q5 4 0 0Q-5 5-10 0Q-15 4-20 0Q-25 4-28 0Z', fill: '#eef3fa' }, g);
    el('rect', { x: -19, y: 3, width: 10, height: 10, rx: 1, class: 'win', filter: 'url(#glow)' }, g);
    el('rect', { x: 9, y: 3, width: 10, height: 10, rx: 1, class: 'win', filter: 'url(#glow)' }, g);
    el('rect', { x: -4, y: 10, width: 8, height: 14, rx: 3, fill: '#2b1c13' }, g);
    el('path', { d: 'M-30 24Q-15 18 0 24Q15 19 30 24Z', fill: '#eef3fa' }, g);
    const lights = el('g', { fill: '#ffd98a', filter: 'url(#glow)', class: 'twinkle' }, g);
    for (let x = -26; x <= 26; x += 6.5) el('circle', { cx: x, cy: -2 + Math.abs(x) * -0.02, r: 1.4 }, lights);
  } else if (o.type === 'church') {
    el('rect', { x: -26, y: -8, width: 52, height: 34, fill: '#7a6a5e' }, g);
    el('path', { d: 'M-32-6L0-30L32-6Z', fill: '#33261f' }, g);
    el('path', { d: 'M-34-5L0-32L34-5L26-2Q18 2 10-2Q2 2-6-2Q-14 2-22-2Z', fill: '#eef3fa' }, g);
    el('rect', { x: -10, y: -62, width: 20, height: 56, fill: '#857466' }, g);
    el('path', { d: 'M-13-60L0-96L13-60Z', fill: '#2c3550' }, g);
    el('path', { d: 'M-13-60L0-96L-3-60Z', fill: '#eef3fa' }, g);
    el('path', { d: 'M0-96V-104M-3-101H3', stroke: '#ffd98a', 'stroke-width': 1.5 }, g);
    el('path', { d: 'M-5-34V-44A5 5 0 0 1 5-44V-34Z', class: 'win', filter: 'url(#glow)' }, g);
    for (const x of [-18, 10]) el('path', { d: `M${x} 14V2A4 4 0 0 1 ${x + 8} 2V14Z`, class: 'win', filter: 'url(#glow)' }, g);
    el('path', { d: 'M-34 26Q-17 20 0 26Q17 21 34 26Z', fill: '#eef3fa' }, g);
  } else if (o.type === 'fir') {
    el('rect', { x: -2.5, y: 14, width: 5, height: 8, fill: '#3b2a20' }, g);
    for (const [w, y, h] of [[21, 18, 22], [16, 6, 20], [11, -6, 18]]) {
      el('path', { d: `M${-w} ${y}L0 ${y - h - 4}L${w} ${y}Z`, fill: '#1f4638' }, g);
      el('path', { d: `M${-w} ${y}L0 ${y - h - 4}L${-w * 0.2} ${y - 3}Q${w * 0.3} ${y + 1} ${w} ${y}Q0 ${y - 5} ${-w} ${y}Z`, fill: '#eef3fa', opacity: '.92' }, g);
    }
    const lights = el('g', { fill: '#ffd98a', filter: 'url(#glow)', class: 'twinkle' }, g);
    for (const [x, y] of [[-10, 12], [7, 8], [-4, 0], [5, -8], [-2, -16], [12, 14]]) el('circle', { cx: x, cy: y, r: 1.3 }, lights);
  } else if (o.type === 'birch') {
    el('path', { d: 'M0 22V-4M0 6L-14-12M0 0L12-18M0-4L-4-26M-8-4L-20-8M6-8L18-6', stroke: '#c9d1df', 'stroke-width': 2.6, 'stroke-linecap': 'round', fill: 'none' }, g);
    el('path', { d: 'M-14-12L-20-18M12-18L16-26M-4-26L-2-32', stroke: '#c9d1df', 'stroke-width': 1.5, 'stroke-linecap': 'round' }, g);
    const lights = el('g', { fill: '#ffd98a', filter: 'url(#glow)', class: 'twinkle' }, g);
    for (const [x, y] of [[-12, -10], [10, -16], [-4, -24], [-18, -8], [16, -7], [-2, -30], [4, -4]]) el('circle', { cx: x, cy: y, r: 1.4 }, lights);
    el('ellipse', { cx: 0, cy: 22, rx: 14, ry: 4, fill: '#eef3fa' }, g);
  }
}

function drawGate2026() {
  const g = el('g', {}, root), x = NODES.S[0];
  el('circle', { cx: x, cy: 990, r: 60, fill: 'url(#warm)', opacity: '.7' }, g);
  for (const px of [x - 37, x + 23]) {
    el('rect', { x: px, y: 978, width: 14, height: 50, rx: 2, fill: '#b9a487', stroke: '#6d5a45', 'stroke-width': 1.5 }, g);
    el('rect', { x: px - 2, y: 974, width: 18, height: 6, rx: 3, fill: '#f2f6fb' }, g);
  }
  el('path', { d: `M${x - 37} 982Q${x} 938 ${x + 37} 982L${x + 23} 982Q${x} 956 ${x - 23} 982Z`, fill: '#c7b291', stroke: '#6d5a45', 'stroke-width': 1.5 }, g);
  el('path', { d: `M${x - 39} 980Q${x} 934 ${x + 39} 980`, stroke: '#f2f6fb', 'stroke-width': 5, fill: 'none', 'stroke-linecap': 'round' }, g);
  el('rect', { x: x - 21, y: 949, width: 42, height: 17, rx: 5, fill: '#efe3c9', stroke: '#8a7458', 'stroke-width': 1.5 }, g);
  el('text', { x, y: 962, 'text-anchor': 'middle', 'font-family': 'Georgia, serif', 'font-weight': 700, 'font-size': 14, fill: '#4a3420' }, g).textContent = '2026';
  for (const px of [x - 30, x + 30]) el('circle', { cx: px, cy: 994, r: 4, fill: '#ffe4a6', filter: 'url(#glow-strong)' }, g);
}

function drawGate2027() {
  const g = el('g', {}, root), [x] = NODES.X;
  R.portalGlow = el('circle', { cx: x, cy: 80, r: 90, fill: 'url(#warm)', opacity: '.6', class: 'gate2027-glow' }, g);
  el('path', { d: `M${x - 21} 112V58Q${x} 34 ${x + 21} 58V112Z`, fill: 'url(#portal)', filter: 'url(#glow-strong)' }, g);
  for (const px of [x - 35, x + 21]) {
    el('rect', { x: px, y: 54, width: 14, height: 58, rx: 2, fill: '#b9a487', stroke: '#6d5a45', 'stroke-width': 1.5 }, g);
    el('rect', { x: px - 2, y: 50, width: 18, height: 6, rx: 3, fill: '#f2f6fb' }, g);
  }
  el('path', { d: `M${x - 35} 58Q${x} 8 ${x + 35} 58L${x + 21} 58Q${x} 30 ${x - 21} 58Z`, fill: '#c7b291', stroke: '#6d5a45', 'stroke-width': 1.5 }, g);
  el('path', { d: `M${x - 37} 56Q${x} 4 ${x + 37} 56`, stroke: '#f2f6fb', 'stroke-width': 5, fill: 'none', 'stroke-linecap': 'round' }, g);
  el('rect', { x: x - 21, y: 20, width: 42, height: 17, rx: 5, fill: '#efe3c9', stroke: '#8a7458', 'stroke-width': 1.5 }, g);
  el('text', { x, y: 33, 'text-anchor': 'middle', 'font-family': 'Georgia, serif', 'font-weight': 700, 'font-size': 14, fill: '#4a3420' }, g).textContent = '2027';
  for (const px of [x - 28, x + 28]) el('circle', { cx: px, cy: 70, r: 4, fill: '#ffe4a6', filter: 'url(#glow-strong)' }, g);
}

// Открыть/закрыть сменный участок
const OPEN_TF = { gate: 'rotate(-88deg)', turn: 'rotate(200deg) scale(0)', fence: 'scale(0.05, 0)' };
function setChoice(i, open) {
  const c = R.choice[i];
  c.road.forEach(g => g.setAttribute('opacity', open ? 1 : 0));
  c.lights.classList.toggle('closed', false);
  c.lights.style.opacity = open ? '' : '0';
  for (const b of c.barriers) {
    b.style.transform = open ? OPEN_TF[c.kind] : 'none';
    b.style.opacity = open && c.kind !== 'gate' ? 0 : 1;
  }
  if (i === 2) { // мост поворачивается вместе с дорожкой
    R.bridge.style.opacity = open ? 1 : 0;
    R.gap.setAttribute('opacity', open ? 0 : 1);
  }
}
function applyStage(stage, animate) {
  if (!animate) svg.classList.add('no-anim');
  CHOICES.forEach((_, i) => setChoice(i, STAGES[stage].includes(i)));
  if (!animate) { svg.getBoundingClientRect(); requestAnimationFrame(() => svg.classList.remove('no-anim')); }
  document.querySelectorAll('.progress i').forEach(d => d.classList.toggle('done', Number(d.dataset.step) < stage));
}

// ---------------- Состояние игры ----------------
const S = {
  mode: 'splash',            // splash | play | frozen | finale
  walker: new Walker(0),
  dragging: false, pid: null, last: null,
  best: 0, idle: 0, hint: false, joke: 0,
};
const HINT_AFTER = 12000;

function render() {
  const pts = S.walker.points();
  const d = poly(pts.length > 1 ? pts : [pts[0], pts[0]]);
  for (const p of [R.halo, R.core, R.inner]) p.setAttribute('d', d);
  const [hx, hy] = S.walker.head();
  R.head.setAttribute('cx', hx); R.head.setAttribute('cy', hy);
  R.headRing.setAttribute('cx', hx); R.headRing.setAttribute('cy', hy);
  R.headRing.style.display = S.mode === 'play' && !S.dragging ? '' : 'none';
  // Светлые точки у узлов, куда можно нажать: все открытые направления
  // одинаково, включая тупики, — правильный путь они не выдают.
  R.taps.replaceChildren();
  if (S.mode === 'play' && !S.dragging) {
    const w = S.walker, prev = w.trail[w.trail.length - 2];
    for (const n of tapTargets()) {
      if (w.cur ? n === w.last : n === prev) continue; // назад — без точки, но касание работает
      el('circle', { cx: NODES[n][0], cy: NODES[n][1], r: 5, class: 'tap-dot' }, R.taps);
    }
  }
}

let toastTimer = null;
function toast(text, ms = 4200) {
  const t = $('#toast');
  t.textContent = text; t.classList.add('show');
  toastTimer = { t: ms };
  const mine = toastTimer;
  after(ms, () => { if (toastTimer === mine) t.classList.remove('show'); });
}

function progressLen() {
  const sol = solution(S.walker.stage), tr = S.walker.trail;
  let i = 0; while (i < tr.length && tr[i] === sol[i]) i++;
  return i;
}
function noteProgress() {
  const p = progressLen() + S.walker.stage * 100;
  if (p > S.best) { S.best = p; S.idle = 0; hideHint(); }
}

function showHint() {
  const h = S.walker.hintNode();
  if (!h) return;
  const A = NODES[h.node], B = NODES[h.next], p = lerp(A, B, Math.min(0.45, 48 / dist(A, B)));
  R.hintRing.setAttribute('cx', A[0]); R.hintRing.setAttribute('cy', A[1]);
  R.hintDot.setAttribute('cx', A[0]); R.hintDot.setAttribute('cy', A[1]);
  R.hintPath.setAttribute('d', seg(A, p));
  R.hint.setAttribute('opacity', 1);
  S.hint = true;
}
function hideHint() { R.hint.setAttribute('opacity', 0); S.hint = false; }

function showNewPassage(from, to) {
  const a = NODES[from], b = NODES[to];
  R.hintRing.setAttribute('cx', a[0]); R.hintRing.setAttribute('cy', a[1]);
  R.hintDot.setAttribute('cx', a[0]); R.hintDot.setAttribute('cy', a[1]);
  R.hintPath.setAttribute('d', seg(a, lerp(a, b, Math.min(0.48, 58 / dist(a, b)))));
  R.hint.setAttribute('opacity', 1); S.hint = true;
}

function endDrag() {
  if (S.dragging && S.pid != null) { try { svg.releasePointerCapture(S.pid); } catch {} }
  S.dragging = false; S.pid = null; svg.classList.remove('grab');
  render();
}

function onWalkEvent(e) {
  if (e.type === 'offroad') { endDrag(); return false; }
  const n = e.node, w = S.walker;
  if (n === EXIT) { finale(); return false; }
  if (DEAD_ENDS.includes(n)) { deadEnd(); return false; }
  if (w.stage < 3 && EVENTS[w.stage].node === n) { rebuild(); return false; }
  noteProgress();
  return true;
}

function rebuild() {
  const w = S.walker, k = w.stage, ev = EVENTS[k];
  S.mode = 'frozen'; endDrag(); hideHint();
  w.stage = k + 1;
  toast(ev.text, 4600);
  sound.fx('stumble');
  if (ev.kind !== 'turn') sound.fx('gate');
  const board = $('#board');
  board.classList.remove('shake'); void board.offsetWidth; board.classList.add('shake');
  applyStage(w.stage, true);
  if (ev.kind === 'turn') turnGhost();
  after(1500, () => {
    S.mode = 'play'; S.idle = 0; noteProgress(); render();
    const opened = STAGES[k + 1].find(i => !STAGES[k].includes(i));
    showNewPassage(...CHOICES[opened][0]);
    after(2200, hideHint);
  });
}

// «Повернулись дорожки»: светлый след новой дорожки поворачивается на место.
function turnGhost() {
  const [fx, fy] = NODES.F;
  R.ghost.replaceChildren();
  el('path', { d: poly([NODES.F, NODES.T, NODES.N]) }, R.ghost);
  tween(1300, p => {
    const e = 1 - Math.pow(1 - p, 3);
    R.ghost.setAttribute('transform', `rotate(${(1 - e) * 70} ${fx} ${fy})`);
    R.ghost.setAttribute('opacity', (Math.sin(p * Math.PI) * 0.8).toFixed(3));
  }, () => R.ghost.setAttribute('opacity', 0));
}

function deadEnd() {
  S.mode = 'frozen'; endDrag();
  toast(DEAD_END_JOKES[S.joke % DEAD_END_JOKES.length], 3600);
  S.joke++;
  sound.fx('deadend');
  after(1300, () => {
    const L = R.core.getTotalLength();
    const target = S.walker.checkpointTrail();
    const Lc = target.slice(1).reduce((sum, n, i) => sum + dist(NODES[target[i]], NODES[n]), 0);
    const paths = [R.halo, R.core, R.inner];
    paths.forEach(p => p.setAttribute('stroke-dasharray', `${L} ${L + 10}`));
    tween(Math.min(900, 300 + (L - Lc) * 0.6), p => {
      const shown = L - (L - Lc) * p;
      paths.forEach(q => q.setAttribute('stroke-dashoffset', (L - shown).toFixed(1)));
      const pt = R.core.getPointAtLength(shown);
      R.head.setAttribute('cx', pt.x); R.head.setAttribute('cy', pt.y);
    }, () => {
      paths.forEach(q => { q.removeAttribute('stroke-dasharray'); q.removeAttribute('stroke-dashoffset'); });
      S.walker.resetToCheckpoint();   // до последней пройденной перестройки, не вперёд
      S.mode = 'play'; render();
    });
  });
}

function finale() {
  S.mode = 'finale'; endDrag(); hideHint();
  sound.fx('bells');
  render();
  const L = R.core.getTotalLength();
  R.runner.setAttribute('d', R.core.getAttribute('d'));
  R.runner.setAttribute('stroke-dasharray', `110 ${L + 120}`);
  R.runner.setAttribute('opacity', 1);
  tween(1700, p => R.runner.setAttribute('stroke-dashoffset', (110 - (L + 110) * p).toFixed(1)), () => {
    R.runner.setAttribute('opacity', 0);
    svg.classList.add('lit-city');
    R.portalGlow.setAttribute('opacity', 1);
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
  svg.classList.remove('lit-city');
  R.portalGlow.setAttribute('opacity', '.6');
  S.walker = new Walker(0);
  Object.assign(S, { mode: 'play', best: 0, idle: 0, joke: 0 });
  hideHint();
  applyStage(0, false);
  render();
}

// ---------------- Ввод ----------------
function toMap(e) {
  const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  const p = pt.matrixTransform(svg.getScreenCTM().inverse());
  return [p.x, p.y];
}
const pxToMap = px => px / svg.getScreenCTM().a;

// Узлы, до которых можно дойти одним касанием: соседи по открытым дорожкам,
// а если линия остановилась посреди дорожки — два конца этой дорожки.
function tapTargets() {
  const w = S.walker;
  return w.cur ? [w.last, w.cur.to] : adjacency(w.stage)[w.last];
}

svg.addEventListener('pointerdown', e => {
  if (S.mode !== 'play' || S.dragging) return;
  const p = toMap(e), head = S.walker.head();
  if (dist(p, head) > Math.max(36, pxToMap(30))) {
    // Альтернатива точному ведению пальца: нажать на соседнюю развилку.
    // Дальше одного открытого ребра одно касание никогда не продвигает.
    const next = tapTargets()
      .filter(n => dist(p, NODES[n]) < Math.max(28, pxToMap(28)))
      .sort((a, b) => dist(p, NODES[a]) - dist(p, NODES[b]))[0];
    if (next) {
      e.preventDefault();
      S.walker.drag(head, NODES[next], onWalkEvent);
      render();
    }
    return;
  }
  e.preventDefault();
  S.dragging = true; S.pid = e.pointerId; S.last = head;
  svg.setPointerCapture(e.pointerId); svg.classList.add('grab');
  render();
});
svg.addEventListener('pointermove', e => {
  if (!S.dragging || e.pointerId !== S.pid || S.mode !== 'play') return;
  const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  for (const ev of (list.length ? list : [e])) {
    const p = toMap(ev);
    S.walker.drag(S.last, p, onWalkEvent);
    S.last = p;
    if (!S.dragging || S.mode !== 'play') break;
  }
  render();
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  svg.addEventListener(type, e => { if (e.pointerId === S.pid) endDrag(); });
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
  render();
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
    snow.update(dt);
    snow.draw();
    if (S.mode === 'play' && !S.hint) { S.idle += dt; if (S.idle > HINT_AFTER) showHint(); }
  }
  requestAnimationFrame(frame);
}

buildMap();
applyStage(0, false);
render();
requestAnimationFrame(frame);

// Для автотестов: перевод узла карты в экранные координаты.
window.__ny2027 = {
  S, NODES, solution,
  toScreen(node) {
    const pt = svg.createSVGPoint(); [pt.x, pt.y] = node === '@head' ? S.walker.head() : NODES[node];
    const p = pt.matrixTransform(svg.getScreenCTM());
    return [p.x, p.y];
  },
};
