// Карта и правила. Без DOM: этот же модуль проверяет tests/verify.mjs.
//
// Граф один, расположений два: 'tall' (телефон, снизу вверх) и 'wide'
// (компьютер, слева направо). Имя узла — район, место поперёк хода (0–7)
// и ряд вдоль хода (0–3): b52 — район «b», место 5, ряд 2.
export const DISTRICTS = [
  {
    name: 'Дворы', from: 'a30', to: 'a53',
    roads: [
      'a00 a10 a20',
      'a30 a20 a21',
      'a50 a40 a41',
      'a70 a60 a61',
      'a01 a11 a21 a31',
      'a71 a61 a62 a52',
      'a02 a12 a22',
      'a03 a13 a23',
      'a43 a33 a23 a22 a32 a31 a41 a42 a52 a53 a63 a73',
    ],
    event: { node: 'a31', kind: 'gate', text: '«План был хороший. 2026-й его не согласовал».' },
    // При перестройке отрезок u–v поворачивается вокруг u и соединяет u с w.
    swaps: [{ u: 'a53', v: 'a52', w: 'a43' }, { u: 'a42', v: 'a41', w: 'a43' }],
  },
  {
    name: 'У реки', from: 'b50', to: 'b23',
    roads: [
      'b10 b20 b30',
      'b70 b60 b50 b40 b30 b31',
      'b21 b11 b12 b13',
      'b41 b31 b21 b22 b32',
      'b61 b51 b41 b42 b52',
      'b02 b03 b13 b23',
      'b72 b62 b52 b53',
      'b33 b43 b53 b63 b73',
    ],
    event: { node: 'b31', kind: 'turn', text: '«Маршрут изменён. Уведомление придёт задним числом».' },
    // При перестройке отрезок u–v поворачивается вокруг u и соединяет u с w.
    swaps: [{ u: 'b23', v: 'b13', w: 'b33' }, { u: 'b22', v: 'b21', w: 'b23' }],
  },
  {
    name: 'Холм', from: 'c20', to: 'c43',
    roads: [
      'c10 c11',
      'c40 c30 c20 c21',
      'c60 c50 c51',
      'c70 c71 c61',
      'c01 c11 c21 c31 c41',
      'c12 c02 c03',
      'c22 c12 c13',
      'c43 c33 c23 c22 c32 c42 c41 c51 c61 c62 c63',
      'c53 c63 c73',
      'c73 c72',
    ],
    event: { node: 'c41', kind: 'fence', text: '«Выход перенесли. А что, в 2026-м вас предупреждали?»' },
    // При перестройке отрезок u–v поворачивается вокруг u и соединяет u с w.
    swaps: [{ u: 'c32', v: 'c22', w: 'c33' }, { u: 'c43', v: 'c33', w: 'c53' }],
  },
];
export const EVENTS = DISTRICTS.map(d => d.event);
export const START = DISTRICTS[0].from;
export const EXIT = DISTRICTS[2].to;

const chain = str => str.split(' ').slice(1).map((n, i) => [str.split(' ')[i], n]);
const LINKS = [[DISTRICTS[0].to, DISTRICTS[1].from], [DISTRICTS[1].to, DISTRICTS[2].from]];
export const BASE = [...DISTRICTS.flatMap(d => d.roads.flatMap(chain)), ...LINKS];

// Сменные отрезки: k — номер перестройки; old закрывается, now открывается.
export const SWAPS = DISTRICTS.flatMap((d, k) => d.swaps.map(s => ({ k, ...s, old: [s.u, s.v], now: [s.u, s.w] })));

// ---------- Расположение ----------
export const VIEW = { w: 0, h: 0, mode: '' };
export const NODES = {};
const NAMES = [...new Set(BASE.flat())];
const GAP = 25;                                    // добавка между районами: там река и ряд ёлок
const shift = (n, salt) => {                      // лёгкая неровность, чтобы улицы не были сеткой
  let h = salt; for (const c of n) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 8) % 1000) / 1000 * 18 - 9;
};
export function setLayout(mode) {
  const tall = mode === 'tall';
  Object.assign(VIEW, tall ? { w: 848, h: 1348 } : { w: 1350, h: 730 }, { mode });
  for (const n of NAMES) {
    const k = 'abc'.indexOf(n[0]), c = +n[1], along = (k * 4 + +n[2]) * 100 + k * GAP;
    const d = shift(n, 7), e = shift(n, 99) * .6;      // вдоль хода места меньше
    const p = tall ? [46 + c * 108, 1240 - along] : [100 + along, 56 + c * 88];
    NODES[n] = [Math.round(p[0] + d), Math.round(p[1] + e)];
  }
}
// Какое расположение крупнее в данном окне и во сколько раз его масштабировать.
export function fitLayout(boxW, boxH) {
  const s = { tall: Math.min(boxW / 848, boxH / 1348), wide: Math.min(boxW / 1350, boxH / 730) };
  const mode = s.tall >= s.wide ? 'tall' : 'wide';
  return { mode, scale: s[mode] };
}
setLayout('tall');

export const DEAD_END_JOKES = [
  '«Здесь был выход. По предварительным данным».',
  '«Кратчайший путь до осознания ошибки».',
  '«Навигатор уверен, что всё идёт по плану».',
  '«План Б ушёл искать план В».',
];

export const FINALE = {
  title: 'Ну вот, теперь точно в 2027-м.',
  body: 'Пусть новый год удивляет приятнее, чем этот лабиринт. А если маршрут снова изменится — рядом будут те, с кем и обходной путь хочется пройти.',
  wish: 'С Новым годом!',
};

// ---------- Граф ----------
export const key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
export const ALL_EDGES = [...BASE, ...SWAPS.map(s => s.now)];

const OPEN = [0, 1, 2, 3].map(stage => {
  const done = SWAPS.filter(s => s.k < stage), closed = new Set(done.map(s => key(...s.old)));
  return [...BASE.filter(e => !closed.has(key(...e))), ...done.map(s => s.now)];
});
const ADJ = OPEN.map(edges => {
  const adj = Object.fromEntries(NAMES.map(n => [n, []]));
  for (const [a, b] of edges) { adj[a].push(b); adj[b].push(a); }
  return adj;
});
export const openEdges = stage => OPEN[stage];
export const adjacency = stage => ADJ[stage];
export const isDeadEnd = (stage, n) => ADJ[stage][n].length === 1 && n !== START && n !== EXIT;

// Все простые пути между двумя узлами в данном состоянии.
export function simplePaths(stage, from = START, to = EXIT) {
  const adj = ADJ[stage], out = [], path = [from];
  (function dfs(n) {
    if (n === to) { out.push(path.slice()); return; }
    for (const m of adj[n]) if (!path.includes(m)) { path.push(m); dfs(m); path.pop(); }
  })(from);
  return out;
}
export function solution(stage) {
  const p = simplePaths(stage);
  return p.length === 1 ? p[0] : null;
}

// ---------- Геометрия ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }

// Параметр t проекции точки p на отрезок a→b (без ограничения) и расстояние.
function project(p, a, b) {
  const ab = sub(b, a), t = dot(sub(p, a), ab) / dot(ab, ab);
  const tc = Math.max(0, Math.min(1, t));
  return { t, tc, d: dist(p, lerp(a, b, tc)) };
}

// ---------- Ходок: светящаяся линия ----------
// Линия — цепочка узлов trail плюс отрезок от последнего узла к узлу cur.to
// на долю cur.t. Голова двигается только вдоль открытых дорожек и только
// непрерывно, поэтому перескочить стену быстрым жестом невозможно.
export const ROAD_HALF = 17;        // полуширина дорожки в единицах карты
export const OFF_ROAD = 46;         // дальше этого от дорожки — «вышел с дорожки»
export const SNAP = 6;              // ближе этого к узлу — линия притягивается к нему

export class Walker {
  constructor(stage = 0) { this.stage = stage; this.reset(); }

  reset() { this.trail = [START]; this.cur = null; }

  get last() { return this.trail[this.trail.length - 1]; }

  head() {
    if (!this.cur) return NODES[this.last];
    return lerp(NODES[this.last], NODES[this.cur.to], this.cur.t);
  }

  // Точки ломаной для отрисовки.
  points() {
    const pts = this.trail.map(n => NODES[n]);
    if (this.cur) pts.push(this.head());
    return pts;
  }

  // Двигает голову к точке p. Возвращает список событий:
  // {type:'arrive', node} при достижении узла, {type:'offroad'} если точка
  // слишком далеко от дорожки (линия останавливается без штрафа).
  moveToward(p) {
    const events = [];
    for (let guard = 0; guard < 64; guard++) {
      if (this.cur) {
        const a = NODES[this.last], b = NODES[this.cur.to];
        const pr = project(p, a, b), snap = SNAP / dist(a, b);
        if (pr.t >= 1 - snap && pr.d <= OFF_ROAD) {
          this.trail.push(this.cur.to); this.cur = null;
          events.push({ type: 'arrive', node: this.last });
          return events; // каждое прибытие обрабатывает вызывающий код
        }
        if (pr.t <= snap && pr.d <= OFF_ROAD) { this.cur = null; continue; }
        if (pr.d > OFF_ROAD) {
          // Точка ушла с дорожки: линия останавливается там, где была.
          events.push({ type: 'offroad' });
          return events;
        }
        this.cur.t = pr.t;
        return events;
      }
      // Стоим в узле: выбираем ребро, вдоль которого точка ближе всего.
      const here = NODES[this.last];
      const prev = this.trail.length > 1 ? this.trail[this.trail.length - 2] : null;
      const dHere = dist(p, here);
      if (dHere < 2) return events;
      let best = null;
      for (const m of adjacency(this.stage)[this.last]) {
        if (m !== prev && this.trail.includes(m)) continue;
        const pr = project(p, here, NODES[m]);
        if (pr.t <= 0.001) continue;
        if (!best || pr.d < best.d) best = { m, d: pr.d, back: m === prev };
      }
      if (!best || best.d > OFF_ROAD || best.d >= dHere) {
        if (dHere > OFF_ROAD) events.push({ type: 'offroad' });
        return events;
      }
      if (best.back) {
        // Возврат по своей линии: укорачиваем её.
        const leaving = this.trail.pop();
        this.cur = { to: leaving, t: 1 };
        // следующая итерация спроецирует точку на ребро prev→leaving
      } else {
        this.cur = { to: best.m, t: 0 };
      }
    }
    return events;
  }

  // Протягивает линию от точки from к точке to мелкими шагами (≤ 8 ед.),
  // чтобы быстрый жест не «срезал» угол через стену. onEvent вызывается для
  // каждого события; если он вернёт false, движение прекращается.
  drag(from, to, onEvent) {
    const steps = Math.max(1, Math.ceil(dist(from, to) / 8));
    for (let i = 1; i <= steps; i++) {
      const p = lerp(from, to, i / steps);
      for (let k = 0; k < 8; k++) {
        const ev = this.moveToward(p);
        if (!ev.length) break;
        for (const e of ev) if (onEvent(e) === false) return false;
        if (!ev.some(e => e.type === 'arrive')) break;
      }
    }
    return true;
  }

  // Ближайшая нужная развилка для подсказки (или null). Направление не сообщается.
  hintNode() {
    const sol = solution(this.stage), adj = adjacency(this.stage);
    let i = 0;
    while (i < this.trail.length && this.trail[i] === sol[i]) i++;
    if (i < this.trail.length || (this.cur && this.cur.to !== sol[i])) return sol[i - 1]; // свернул не туда
    for (let j = this.cur ? i : i - 1; j < sol.length - 1; j++) if (adj[sol[j]].length >= 3) return sol[j];
    return null;
  }

  // Нажатие: узлы, которые линия пройдёт до target, или null. По своей линии
  // назад — сколько угодно; вперёд — не дальше первой развилки, за игрока
  // выбор не делается.
  tapPath(target) {
    const adj = adjacency(this.stage), [path] = simplePaths(this.stage, this.last, target);
    const decides = n => !this.trail.includes(n) && (adj[n].length !== 2 || EVENTS[this.stage]?.node === n);
    if (path.slice(1, -1).some(decides)) return null;
    if (!this.cur || path[1] === this.cur.to) path.shift();
    return path.length ? path : null;
  }

  // Ближайшие места выбора (развилка, тупик, точка перестройки) по каждой улице.
  choices() {
    const adj = adjacency(this.stage), prev = this.trail[this.trail.length - 2];
    const starts = this.cur ? [[this.last, this.cur.to]] : adj[this.last].filter(n => n !== prev).map(n => [this.last, n]);
    return starts.map(([a, b]) => {
      while (adj[b].length === 2 && EVENTS[this.stage]?.node !== b) [a, b] = [b, adj[b].find(n => n !== a)];
      return b;
    });
  }
}
