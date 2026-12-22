// Расстановка декораций. Строится из карты детерминированно (одно и то же при
// каждом запуске); tests/verify.mjs проверяет, что ничто не стоит на дорожках.
import { VIEW, NODES, FIXED, CHOICES, DEAD, DEAD_ENDS, DISTRICTS, isOldPassage, dist, lerp } from './maze.js';

export function rnd(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]);
}
const angle = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
const ALL = [...FIXED, ...DEAD, ...CHOICES.flat()];
export const roadDist = (p, skip) => Math.min(...ALL.filter(e => !skip || !e.includes(skip)).map(([a, b]) => segDist(p, NODES[a], NODES[b])));

// Река: пологая волна во всю ширину второго района.
const riverY = x => 1612 + Math.sin(x / 150) * 9;
export const RIVER = Array.from({ length: 32 }, (_, i) => [i * 40 - 20, riverY(i * 40 - 20)]);

// Мосты — везде, где дорожка пересекает реку.
export const BRIDGES = [];
const addBridges = (edges, choice) => {
  for (const [a, b] of edges) {
    const A = NODES[a], B = NODES[b];
    if ((A[1] - riverY(A[0])) * (B[1] - riverY(B[0])) >= 0) continue;
    let lo = 0, hi = 1;
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2, p = lerp(A, B, m); if ((p[1] - riverY(p[0])) * (A[1] - riverY(A[0])) > 0) lo = m; else hi = m; }
    const slope = Math.abs(B[1] - A[1]) / dist(A, B);
    BRIDGES.push({ p: lerp(A, B, lo), angle: angle(A, B), len: Math.min(96, 58 / slope), choice });
  }
};
addBridges([...FIXED, ...DEAD], null);
CHOICES.forEach((c, i) => addBridges(c, i));

// Преграды: одна на закрытый старый проход, у развилки, в конце короткого пенька.
export const STUB = 56;
export const BARRIERS = CHOICES.flatMap((c, i) => {
  if (!isOldPassage(i)) return [];
  const [A, B] = c[0].map(n => NODES[n]);
  return [{ choice: i, p: lerp(A, B, (STUB + 8) / dist(A, B)), angle: angle(A, B) }];
});

// Фонари
export const LAMPS = [];
ALL.forEach(([a, b], i) => {
  if (i % 2) return;
  const A = NODES[a], B = NODES[b], L = dist(A, B), side = i % 4 ? 1 : -1, m = lerp(A, B, 0.5);
  const p = [m[0] - (B[1] - A[1]) / L * side * 31, m[1] + (B[0] - A[0]) / L * side * 31];
  if (roadDist(p) > 27 && Math.abs(p[1] - riverY(p[0])) > 40) LAMPS.push(p);
});

export const SCENERY = [];
// Ложные ветви приводят к крыльцу дома. Такие же дома стоят и вдоль верной дороги.
for (const n of DEAD_ENDS) SCENERY.push({ type: 'house', x: NODES[n][0], y: NODES[n][1] - 46, r: 34, s: 1.35, leaf: n });

const rand = rnd(77);
const KINDS = [
  ['house', 'house', 'house', 'fir', 'birch', 'church'],
  ['birch', 'birch', 'house', 'house', 'fir', 'fir'],
  ['fir', 'fir', 'fir', 'house', 'birch', 'house'],
];
const SIZE = { house: 34, church: 44, fir: 21, birch: 21 };
export function clear(o) {
  const top = o.type === 'church' ? 80 : 26;         // высокие предметы не должны закрывать дорожку за собой
  return roadDist([o.x, o.y], o.leaf) >= o.r + 24 && roadDist([o.x, o.y - top * o.s], o.leaf) >= 30;
}
let churches = 0;
for (let i = 0; i < 6000 && SCENERY.length < 190; i++) {
  const x = 26 + rand() * (VIEW.w - 52), y = 70 + rand() * (VIEW.h - 100);
  const d = y > NODES[DISTRICTS[0].to][1] ? 0 : y > NODES[DISTRICTS[1].to][1] ? 1 : 2;
  const type = KINDS[d][Math.floor(rand() * 6)];
  if (type === 'church' && churches) continue;
  const s = 1.05 + rand() * 0.3, o = { type, x, y, s, r: SIZE[type] * s, flip: rand() < 0.5 };
  if (!clear(o) || Math.abs(y - riverY(x)) < o.r + 34) continue;
  if (dist([x, y], [NODES.X[0], 90]) < 110 || dist([x, y], [NODES.S[0], VIEW.h - 100]) < 120) continue;
  if (SCENERY.some(q => dist([q.x, q.y], [x, y]) < q.r + o.r + 8)) continue;
  if (type === 'church') churches++;
  SCENERY.push(o);
}
