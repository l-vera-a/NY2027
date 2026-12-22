// Расстановка декораций для текущего расположения карты. Одинакова при каждом
// запуске; tests/verify.mjs проверяет, что ничто не стоит на дорожках.
import { VIEW, NODES, ALL_EDGES, borderAt, adjacency, SWAPS, DISTRICTS, START, EXIT, dist, lerp } from './maze.js';

export function rnd(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]);
}
export const angle = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
export const roadDist = p => Math.min(...ALL_EDGES.map(([a, b]) => segDist(p, NODES[a], NODES[b])));

// На сколько градусов поворачивается сменный отрезок: от нового положения к старому.
export function swing(s) {
  const d = angle(NODES[s.u], NODES[s.v]) - angle(NODES[s.u], NODES[s.w]);
  const r = ((d + 540) % 360) - 180;
  if (Math.abs(r) < 120) return r;
  // Почти разворот: поворачиваем через ту сторону, что ближе к середине карты.
  const u = NODES[s.u], a0 = angle(u, NODES[s.w]), far = t => { const a = (a0 + t / 2) * Math.PI / 180; return dist([u[0] + Math.cos(a) * 90, u[1] + Math.sin(a) * 90], [VIEW.w / 2, VIEW.h / 2]); };
  const other = r - Math.sign(r) * 360;
  return far(r) <= far(other) ? r : other;
}

export const STUB = 30;       // короткий остаток закрытого отрезка у развилки v
const SIZE = { house: 34, church: 44, fir: 21, birch: 21 };
const TOP = { house: 34, church: 96, fir: 34, birch: 32 };
export function clear(o) {
  return roadDist([o.x, o.y]) >= SIZE[o.type] * o.s * .8 + 21 && roadDist([o.x, o.y - TOP[o.type] * o.s]) >= 23 && roadDist([o.x, o.y + 22 * o.s]) >= 23;
}

export function buildScenery() {
  const tall = VIEW.mode === 'tall', rand = rnd(77);
  // Граница между районами: середина отрезка, который их соединяет.
  const border = k => {
    const [a, b] = [NODES[DISTRICTS[k].to], NODES[DISTRICTS[k + 1].from]], at = lerp(a, b, .5);
    return { mid: borderAt(k), at, angle: angle(a, b) };
  };
  const rv = border(0), wave = t => rv.mid + Math.sin(t / 120) * 4;
  const river = Array.from({ length: 48 }, (_, i) => { const t = i * 30 - 20; return tall ? [t, wave(t)] : [wave(t), t]; });
  const nearRiver = (p, r) => Math.abs((tall ? p[1] : p[0]) - rv.mid) < 26 + r;

  const barriers = SWAPS.map((s, i) => {
    const V = NODES[s.v], U = NODES[s.u];
    return { swap: i, p: lerp(V, U, (STUB + 5) / dist(U, V)), angle: angle(V, U) };
  });

  // Место, которое занимают ворота, и полоса, по которой поворачиваются дорожки.
  const gates = gatePlaces();
  const sweep = SWAPS.flatMap(s => {
    const u = NODES[s.u], a0 = angle(u, NODES[s.w]), d = swing(s);
    return [.25, .5, .75].map(t => { const a = (a0 + d * t) * Math.PI / 180; return [u, [u[0] + Math.cos(a) * 95, u[1] + Math.sin(a) * 95]]; });
  });

  // У развилок декора нет: там палец выбирает дорогу.
  const forks = Object.keys(NODES).filter(n => [0, 1, 2, 3].some(s => adjacency(s)[n].length > 2)).map(n => NODES[n]);
  const things = [];
  const add = (type, x, y, s, pad = 3) => {
    const o = { type, x: Math.round(x), y: Math.round(y), s: +s.toFixed(2), r: SIZE[type] * s, flip: rand() < .5 };
    if (x < o.r || x > VIEW.w - o.r || y < TOP[type] * s || y > VIEW.h - 24 * s) return false;
    if (!clear(o) || nearRiver([x, y], o.r) || nearRiver([x, y - TOP[type] * s], 0)) return false;
    if (gates.some(g => Math.abs(x - g.x) < 40 + o.r && y > g.y - 45 - o.r * .5 && y - TOP[type] * s < g.y + 55)) return false;
    if (gates.some(({ label: l }) => Math.abs(x - l.x) < l.w / 2 + o.r + 4 && y + 24 * s > l.y - l.h / 2 - 4 && y - TOP[type] * s < l.y + l.h / 2 + 4)) return false;
    if (sweep.some(([a, b]) => segDist([x, y], a, b) < o.r * .8 + 18)) return false;
    if (forks.some(f => dist(f, [x, y]) < o.r * .8 + 38 || dist(f, [x, y - TOP[type] * s]) < 34)) return false;
    if (barriers.some(b => dist(b.p, [x, y]) < o.r + 18)) return false;
    if (things.some(q => dist([q.x, q.y], [x, y]) < (q.r + o.r) * .95 + pad)) return false;
    if (things.some(q => q.type === 'church' && dist([q.x, q.y - 60 * q.s], [x, y]) < o.r + 16)) return false;   // не под колокольней
    things.push(o); return true;
  };
  // Ряд ёлок между вторым и третьим районом
  const fr = border(1);
  for (let t = 14; t < (tall ? VIEW.w : VIEW.h); t += 31) add('fir', ...(tall ? [t, fr.mid + 3] : [fr.mid, t]), .72, -3);
  for (let i = 0; i < 1500 && !add('church', rand() * VIEW.w, rand() * VIEW.h, .78); i++);
  const mix = ['house', 'house', 'fir', 'birch', 'house', 'fir'];
  for (const [s, tries] of [[1.15, 500], [.95, 700], [.8, 1000], [.68, 1600], [.56, 2600]])
    for (let i = 0; i < tries; i++) add(mix[Math.floor(rand() * mix.length)], rand() * VIEW.w, rand() * VIEW.h, s * (.95 + rand() * .1), 5);

  const lamps = [];
  ALL_EDGES.forEach(([a, b], i) => {
    if (i % 4) return;
    const A = NODES[a], B = NODES[b], L = dist(A, B), m = lerp(A, B, .5);
    const p = [m[0] - (B[1] - A[1]) / L * 30, m[1] + (B[0] - A[0]) / L * 30];
    if (gates.some(({ label: l }) => Math.abs(p[0] - l.x) < l.w / 2 + 14 && Math.abs(p[1] - 6 - l.y) < l.h / 2 + 18)) return;
    if (roadDist(p) > 27 && !nearRiver(p, 10) && !things.some(q => dist([q.x, q.y], p) < q.r + 9) && !sweep.some(([x, y]) => segDist(p, x, y) < 26) && !barriers.some(q => dist(q.p, p) < 26)) lamps.push(p);
  });
  return { things, lamps, barriers, river, bridge: { p: tall ? [rv.at[0], wave(rv.at[0])] : [wave(rv.at[1]), rv.at[1]], angle: rv.angle }, gates };
}

// Ворота: x — середина, y — верх пролёта (высота пролёта 46), road — подъезд.
function gatePlaces() {
  const [sx, sy] = NODES[START], [ex, ey] = NODES[EXIT];
  // Подпись: x, y — середина плашки; size — кегль в единицах карты (на телефоне 320 px это 12,5 px).
  const start = { year: '2026', color: 'coral', text: 'СТАРТ · 2026' }, finish = { year: '2027', color: 'teal', text: 'ФИНИШ · 2027', portal: true };
  return VIEW.mode === 'tall'
    ? [{ ...start, x: sx, y: sy + 50, road: [[sx, sy], [sx, VIEW.h + 30]], label: { x: sx + 198, y: VIEW.h - 34, w: 290, h: 50, size: 34 } },
       { ...finish, x: ex, y: ey - 48, road: null, label: { x: ex + 206, y: 33, w: 306, h: 50, size: 34 } }]
    : [{ ...start, x: sx - 52, y: sy - 38, road: [[sx, sy], [-30, sy]], label: { x: 88, y: sy + 44, w: 162, h: 34, size: 19 } },
       { ...finish, x: ex + 52, y: ey - 38, road: [[ex, ey], [ex + 52, ey]], label: { x: Math.min(ex + 111, VIEW.w - 90), y: ey + 55, w: 170, h: 34, size: 19 } }];
}
