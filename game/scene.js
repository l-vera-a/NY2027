// Отрисовка городка и дорожек. Весь лабиринт целиком, один статичный слой.
import { VIEW, NODES, BASE, SWAPS, EVENTS, ALL_EDGES, key, dist, lerp } from './maze.js';
import { buildScenery, rnd, segDist, swing, STUB } from './scenery.js';

const NS = 'http://www.w3.org/2000/svg';
export function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.append(e);
  return e;
}
export const seg = (a, b) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`;
export const poly = pts => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');

let R = null;

export function buildWorld(svg) {
  const rand = rnd(2027), tall = VIEW.mode === 'tall', D = buildScenery();
  R = { swap: SWAPS.map(() => ({ old: [], now: [], stub: [] })) };
  svg.replaceChildren();
  svg.setAttribute('viewBox', `0 0 ${VIEW.w} ${VIEW.h}`);
  el('defs', {}, svg).innerHTML = `
    <linearGradient id="ground" ${tall ? 'x1="0" y1="0"' : 'x1="1" y1="0"'} ${tall ? 'x2="0" y2="1"' : 'x2="0" y2="0"'}>
      <stop offset="0" stop-color="#1c2850"/><stop offset=".3" stop-color="#223763"/>
      <stop offset=".5" stop-color="#24426a"/><stop offset=".7" stop-color="#2b4369"/><stop offset="1" stop-color="#354a6e"/>
    </linearGradient>
    <radialGradient id="warm"><stop offset="0" stop-color="#ffcf76" stop-opacity=".55"/><stop offset="1" stop-color="#ffcf76" stop-opacity="0"/></radialGradient>
    <radialGradient id="coral"><stop offset="0" stop-color="#ff7a63" stop-opacity=".95"/><stop offset=".45" stop-color="#ff5a4d" stop-opacity=".55"/><stop offset="1" stop-color="#ff5a4d" stop-opacity="0"/></radialGradient>
    <radialGradient id="teal"><stop offset="0" stop-color="#5ffff0" stop-opacity=".95"/><stop offset=".45" stop-color="#19e3d6" stop-opacity=".55"/><stop offset="1" stop-color="#19e3d6" stop-opacity="0"/></radialGradient>
    <radialGradient id="portal" cx=".5" cy=".75" r=".7"><stop offset="0" stop-color="#f2fffd"/><stop offset=".45" stop-color="#58f5e6"/><stop offset="1" stop-color="#0fa79d" stop-opacity=".3"/></radialGradient>
    <pattern id="cobble" width="16" height="14" patternUnits="userSpaceOnUse">
      <rect width="16" height="14" fill="#6f655f"/>
      <rect x=".8" y=".8" width="7" height="5.6" rx="2.4" fill="#8f8379"/><rect x="8.8" y=".8" width="6.4" height="5.6" rx="2.4" fill="#83786f"/>
      <rect x="-3.2" y="7.6" width="7" height="5.6" rx="2.4" fill="#867a71"/><rect x="4.8" y="7.6" width="7" height="5.6" rx="2.4" fill="#968a7f"/>
      <rect x="12.8" y="7.6" width="7" height="5.6" rx="2.4" fill="#867a71"/>
    </pattern>
    <pattern id="stripes" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#f4efe6"/><rect width="4" height="8" fill="#c8443a"/></pattern>`;

  // Земля, сугробы, искры
  el('rect', { width: VIEW.w, height: VIEW.h, fill: 'url(#ground)' }, svg);
  for (let i = 0; i < 90; i++) el('ellipse', { cx: rand() * VIEW.w, cy: rand() * VIEW.h, rx: 20 + rand() * 50, ry: 7 + rand() * 13, fill: '#9db2d6', opacity: (0.05 + rand() * 0.12).toFixed(2) }, svg);
  for (let i = 0; i < 200; i++) el('circle', { cx: rand() * VIEW.w, cy: rand() * VIEW.h, r: (0.7 + rand() * 1.1).toFixed(1), fill: '#fff', opacity: (0.2 + rand() * 0.5).toFixed(2) }, svg);
  for (const o of D.things) if (o.type === 'house' || o.type === 'church') el('circle', { cx: o.x, cy: o.y + 6, r: 70 * o.s, fill: 'url(#warm)', opacity: '.6' }, svg);

  // Река отделяет первый район от второго
  const water = { d: poly(D.river), fill: 'none', 'stroke-linejoin': 'round' };
  el('path', { ...water, stroke: '#c5d3e8', 'stroke-width': 44 }, svg);
  el('path', { ...water, stroke: '#14274a', 'stroke-width': 35 }, svg);
  el('path', { ...water, stroke: '#2a4a7c', 'stroke-width': 15, opacity: '.55' }, svg);
  el('path', { ...water, stroke: '#ffd88f', 'stroke-width': 2.5, 'stroke-dasharray': '9 60', opacity: '.6' }, svg);

  // Дорожки: общие слои, чтобы на развилках не было швов. У каждого сменного
  // отрезка своя подгруппа в каждом слое; от закрытого остаётся короткий
  // «пенёк» у развилки v, за которым стоит преграда.
  const swapped = new Set(SWAPS.map(s => key(...s.old)));
  const fixed = BASE.filter(e => !swapped.has(key(...e)));
  const sub = (i, kind, g) => { const x = el('g', { class: 'swap-road', 'data-swap': i, 'data-kind': kind, opacity: 0 }, g); R.swap[i][kind].push(x); return x; };
  const layer = (stroke, width, extra = {}) => {
    const g = el('g', { fill: 'none', stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra }, svg);
    for (const [a, b] of fixed) el('path', { d: seg(NODES[a], NODES[b]) }, g);
    for (const q of D.gates) if (q.road) el('path', { d: seg(...q.road) }, g);
    SWAPS.forEach((s, i) => {
      const [U, V, W] = [s.u, s.v, s.w].map(n => NODES[n]);
      el('path', { d: seg(U, V) }, sub(i, 'old', g));
      el('path', { d: seg(U, W) }, sub(i, 'now', g));
      el('path', { d: seg(V, lerp(V, U, STUB / dist(U, V))), 'stroke-linecap': 'butt' }, sub(i, 'stub', g));
    });
  };
  layer('#0e1930', 47, { opacity: '.5', transform: 'translate(0 3)' });
  layer('#eef3fa', 42);
  layer('#aebdd3', 36);
  layer('url(#cobble)', 30);

  // Каменные перила моста
  const br = el('g', { transform: `translate(${D.bridge.p[0].toFixed(1)} ${D.bridge.p[1].toFixed(1)}) rotate(${D.bridge.angle.toFixed(1)})` }, svg);
  for (const y of [-25, 17]) el('rect', { x: -27, y, width: 54, height: 8, rx: 4, fill: '#e8eef7', stroke: '#7f8ea6', 'stroke-width': 1.5 }, br);

  // Гирлянды по бортикам: точки, попавшие на соседнюю дорожку, пропускаем.
  const lights = (e, parent) => {
    const [A, B] = e.map(n => NODES[n]), L = dist(A, B), ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L;
    let d = '';
    for (const side of [-20, 20]) for (let t = 9; t < L; t += 16) {
      const p = [A[0] + ux * t - uy * side, A[1] + uy * t + ux * side];
      if (ALL_EDGES.some(o => o !== e && key(...o) !== key(...e) && segDist(p, NODES[o[0]], NODES[o[1]]) < 20.5)) continue;
      d += `M${p[0].toFixed(1)} ${p[1].toFixed(1)}h.01`;
    }
    const g = el('g', { fill: 'none', 'stroke-linecap': 'round' }, parent);
    el('path', { d, stroke: '#ffc75e', 'stroke-width': 9, opacity: '.2' }, g);
    el('path', { d, stroke: '#ffe0a0', 'stroke-width': 3.6 }, g);
  };
  fixed.forEach(e => lights(e, svg));
  SWAPS.forEach((s, i) => { lights(s.old, sub(i, 'old', svg)); lights(s.now, sub(i, 'now', svg)); });

  // Преграда — одна на закрытый отрезок. С другой стороны следов нет: дорожка повернулась.
  for (const b of D.barriers) {
    const g = el('g', { class: 'barrier-slot', 'data-swap': b.swap, opacity: 0, transform: `translate(${b.p[0].toFixed(1)} ${b.p[1].toFixed(1)}) rotate(${b.angle.toFixed(1)})` }, svg);
    R.swap[b.swap].slot = g;
    R.swap[b.swap].barrier = drawBarrier(EVENTS[SWAPS[b.swap].k].kind, g);
  }
  for (const [x, y] of D.lamps) drawLamp(x, y, svg);
  for (const o of [...D.things].sort((p, q) => p.y - q.y)) drawThing(o, svg);
  for (const g of D.gates) { drawGate(svg, g); drawLabel(svg, g); }
}

const HIDDEN = { gate: 'rotate(-88deg)', turn: 'rotate(200deg) scale(0)', fence: 'scale(.05, 0)' };
const show = (list, on) => list.forEach(g => g.setAttribute('opacity', on ? 1 : 0));

// Состояние карты без анимации.
export function setStage(stage) {
  SWAPS.forEach((s, i) => {
    const r = R.swap[i], done = s.k < stage;
    show(r.old, !done); show(r.now, done); show(r.stub, done);
    r.now.forEach(g => g.removeAttribute('transform'));
    setBarrier(i, done);
  });
}
export function setBarrier(i, on) {
  R.swap[i].slot.setAttribute('opacity', on ? 1 : 0);
  R.swap[i].barrier.style.transform = on ? 'none' : HIDDEN[EVENTS[SWAPS[i].k].kind];
}
// Поворот отрезка вокруг u: p = 0 — старое положение, p = 1 — новое.
export function turnRoad(i, p) {
  const r = R.swap[i], s = SWAPS[i], [x, y] = NODES[s.u];
  show(r.old, false); show(r.now, true); show(r.stub, true);
  const turn = `rotate(${(swing(s) * (1 - p)).toFixed(2)} ${x} ${y})`;
  r.now.forEach(g => g.setAttribute('transform', turn));
  return turn;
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
    el('circle', { cx: 0, cy: -21, r: 3, fill: '#ffd98a' }, inner);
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
  el('rect', { x: -3.6, y: -17, width: 7.2, height: 8, rx: 1.5, fill: '#ffe4a6', stroke: '#2a2f3d', 'stroke-width': 1.2 }, g);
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
    el('rect', { x: -19, y: 3, width: 10, height: 10, rx: 1, class: 'win' }, g);
    el('rect', { x: 9, y: 3, width: 10, height: 10, rx: 1, class: 'win' }, g);
    el('rect', { x: -4, y: 10, width: 8, height: 14, rx: 3, fill: '#2b1c13' }, g);
    el('path', { d: 'M-30 24Q-15 18 0 24Q15 19 30 24Z', fill: '#eef3fa' }, g);
    const lights = el('g', { fill: '#ffd98a', class: 'twinkle' }, g);
    for (let x = -26; x <= 26; x += 6.5) el('circle', { cx: x, cy: -2 + Math.abs(x) * -0.02, r: 1.4 }, lights);
  } else if (o.type === 'church') {
    el('rect', { x: -26, y: -8, width: 52, height: 34, fill: '#7a6a5e' }, g);
    el('path', { d: 'M-32-6L0-30L32-6Z', fill: '#33261f' }, g);
    el('path', { d: 'M-34-5L0-32L34-5L26-2Q18 2 10-2Q2 2-6-2Q-14 2-22-2Z', fill: '#eef3fa' }, g);
    el('rect', { x: -10, y: -62, width: 20, height: 56, fill: '#857466' }, g);
    el('path', { d: 'M-13-60L0-96L13-60Z', fill: '#2c3550' }, g);
    el('path', { d: 'M-13-60L0-96L-3-60Z', fill: '#eef3fa' }, g);
    el('path', { d: 'M0-96V-104M-3-101H3', stroke: '#ffd98a', 'stroke-width': 1.5 }, g);
    el('path', { d: 'M-5-34V-44A5 5 0 0 1 5-44V-34Z', class: 'win' }, g);
    for (const x of [-18, 10]) el('path', { d: `M${x} 14V2A4 4 0 0 1 ${x + 8} 2V14Z`, class: 'win' }, g);
    el('path', { d: 'M-34 26Q-17 20 0 26Q17 21 34 26Z', fill: '#eef3fa' }, g);
  } else if (o.type === 'fir') {
    el('rect', { x: -2.5, y: 14, width: 5, height: 8, fill: '#3b2a20' }, g);
    for (const [w, y, h] of [[21, 18, 22], [16, 6, 20], [11, -6, 18]]) {
      el('path', { d: `M${-w} ${y}L0 ${y - h - 4}L${w} ${y}Z`, fill: '#1f4638' }, g);
      el('path', { d: `M${-w} ${y}L0 ${y - h - 4}L${-w * 0.2} ${y - 3}Q${w * 0.3} ${y + 1} ${w} ${y}Q0 ${y - 5} ${-w} ${y}Z`, fill: '#eef3fa', opacity: '.92' }, g);
    }
    const lights = el('g', { fill: '#ffd98a', class: 'twinkle' }, g);
    for (const [x, y] of [[-10, 12], [7, 8], [-4, 0], [5, -8], [-2, -16], [12, 14]]) el('circle', { cx: x, cy: y, r: 1.3 }, lights);
  } else if (o.type === 'birch') {
    el('path', { d: 'M0 22V-4M0 6L-14-12M0 0L12-18M0-4L-4-26M-8-4L-20-8M6-8L18-6', stroke: '#c9d1df', 'stroke-width': 2.6, 'stroke-linecap': 'round', fill: 'none' }, g);
    el('path', { d: 'M-14-12L-20-18M12-18L16-26M-4-26L-2-32', stroke: '#c9d1df', 'stroke-width': 1.5, 'stroke-linecap': 'round' }, g);
    const lights = el('g', { fill: '#ffd98a', class: 'twinkle' }, g);
    for (const [x, y] of [[-12, -10], [10, -16], [-4, -24], [-18, -8], [16, -7], [-2, -30], [4, -4]]) el('circle', { cx: x, cy: y, r: 1.4 }, lights);
    el('ellipse', { cx: 0, cy: 22, rx: 14, ry: 4, fill: '#eef3fa' }, g);
  }
}


// Вход и выход: коралловый и бирюзовый, чтобы не спорить с золотой линией.
const PAINT = { coral: { edge: '#ff7a63', fill: '#ff6a55', ink: '#2b0d0a' }, teal: { edge: '#3ff2e2', fill: '#2fe6d8', ink: '#04302f' } };

// Ворота: y — верх пролёта, пролёт 74 единицы высотой.
function drawGate(svg, { x, y, year, color, portal }) {
  const paint = PAINT[color];
  const g = el('g', { transform: `translate(${x} ${y}) scale(.8)` }, svg);
  el('circle', { cx: 0, cy: 20, r: 135, fill: `url(#${color})`, class: 'gate-glow' }, g);
  if (portal) el('path', { d: 'M-21 58V4Q0-20 21 4V58Z', fill: 'url(#portal)' }, g);
  const stone = { fill: '#b9a487', stroke: paint.edge, 'stroke-width': 2.5 };
  for (const px of [-35, 21]) {
    el('rect', { x: px, y: 0, width: 14, height: 58, rx: 2, ...stone }, g);
    el('rect', { x: px - 2, y: -4, width: 18, height: 6, rx: 3, fill: '#f2f6fb' }, g);
  }
  el('path', { d: 'M-35 4Q0-46 35 4L21 4Q0-24-21 4Z', ...stone, fill: '#c7b291' }, g);
  el('path', { d: 'M-37 2Q0-50 37 2', stroke: '#f2f6fb', 'stroke-width': 5, fill: 'none', 'stroke-linecap': 'round' }, g);
  el('rect', { x: -22, y: -34, width: 44, height: 18, rx: 5, fill: '#efe3c9', stroke: '#8a7458', 'stroke-width': 1.5 }, g);
  el('text', { x: 0, y: -20, 'text-anchor': 'middle', 'font-family': 'Georgia, serif', 'font-weight': 700, 'font-size': 14, fill: '#4a3420' }, g).textContent = year;
  for (const px of [-28, 28]) { el('circle', { cx: px, cy: 16, r: 11, fill: 'url(#warm)' }, g); el('circle', { cx: px, cy: 16, r: 4, fill: '#ffe4a6' }, g); }
}

function drawLabel(svg, { text, color, label: l }) {
  const paint = PAINT[color], g = el('g', { class: 'gate-label', 'data-color': color }, svg);
  el('rect', { x: l.x - l.w / 2, y: l.y - l.h / 2, width: l.w, height: l.h, rx: l.h / 2, fill: paint.fill, stroke: '#fff', 'stroke-width': l.h * .05 }, g);
  el('text', { x: l.x, y: l.y + l.size * .35, 'text-anchor': 'middle', 'font-family': 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', 'font-weight': 800, 'font-size': l.size, fill: paint.ink }, g).textContent = text;
}
