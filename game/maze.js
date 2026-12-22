// Логика лабиринта «Ну что, в 2027?» — версия 2: три района.
// Модуль не зависит от DOM: его используют и игра, и автопроверки.
//
// Карта выше экрана: игрок поднимается от ворот 2026 (внизу) к воротам 2027
// (вверху) через три района. В каждом районе две постоянные развилки и третья,
// которая возникает при перестройке: старый проход закрывается, а вместо него
// открываются ДВА новых — верный и ложный. Поэтому показ изменений не выдаёт ответ.
// Чертёж всех четырёх состояний: «Схема лабиринта v2 — Ну что, в 2027.html».

export const VIEW = { w: 1208, h: 3400 };

// Узлы заданы на сетке (столбец 0…6, ряд снизу вверх 0…20) с лёгким сдвигом
// [dx, dy], чтобы улицы не выглядели расчерченными по линейке.
const at = (col, row, dx = 0, dy = 0) => [100 + col * 168 + dx, 3180 - row * 150 + dy];

export const NODES = {
  // Район 1 — дворы
  S: at(3, 0), A: at(3, 1, 0, 6),
  r1: at(2, 1, 6, -16), r2: at(1, 2, 14, 6), B: at(2, 3, -6, 10),
  a1: at(4, 2, -12, 4), a2: at(5, 1, -6, -12), a3: at(6, 1, -8, 14), aX: at(6, 2, 0, -4),
  r3: at(3, 4, -14, 12), r4: at(4, 3, 4, -10), E1: at(5, 4, -10, 6),
  b1: at(1, 4, 8, 6), b2: at(0, 4, 0, -14), b3: at(0, 5, 6, 0), bX: at(1, 6, -8, -4),
  o1: at(5, 5, 14, 4), o2: at(4, 6, 10, 18),
  n1: at(4, 5, -4, 12), n2: at(3, 5, 12, -8),
  w1: at(6, 5, -4, 8), w2: at(6, 6, 6, 6), wX: at(5, 7, 0, -8),
  J1: at(3, 6, -4, 0),
  // Район 2 — у реки
  C: at(3, 7, 6, -10),
  c1: at(4, 8, -6, 10), c2: at(5, 8, 0, -8), c3: at(6, 9, -6, 4), cX: at(6, 10, 0, 34),
  r5: at(2, 8, 8, 6), r6: at(1, 8, 10, -12), D: at(1, 9, 0, -6),
  d1: at(0, 10, 4, 10), d2: at(0, 11, 0, -10), dX: at(1, 12, -4, 0),
  r7: at(2, 10, -6, 8), r8: at(3, 9, 0, -10), E2: at(4, 10, -4, 8),
  p1: at(5, 11, 8, 0), p2: at(5, 12, -10, 6),
  q1: at(3, 11, 4, 6), q2: at(3, 12, -10, 0),
  v1: at(4, 11, 6, -14), v2: at(5, 12, 0, 8), v3: at(6, 12, -4, -10), vX: at(6, 13, 4, -4),
  J2: at(4, 13, 0, 4),
  // Район 3 — холм с воротами
  F: at(4, 14, -8, -6),
  f1: at(5, 15, 0, 12), f2: at(6, 15, -6, -8), f3: at(6, 16, 0, 0), fX: at(5, 17, 6, 0),
  r9: at(3, 15, 6, 6), r10: at(2, 14, 0, -4), G: at(1, 15, 8, 4),
  g1: at(0, 15, 0, -10), g2: at(0, 16, 6, 0), g3: at(1, 17, 0, 8), gX: at(0, 18, 4, -6),
  r11: at(2, 16, -4, 10), r12: at(3, 16, 8, -10), E3: at(3, 17, 0, -4),
  h1: at(3, 18, -6, 0), h2: at(2, 19, 10, 6),
  m1: at(4, 18, 0, 6), m2: at(4, 19, 10, 0),
  z1: at(2, 18, 0, 8), z2: at(2, 19, -8, 0), zX: at(1, 20, 0, 0),
  X: at(3, 20, 0, 0),
};

export const START = 'S';
export const EXIT = 'X';

// Цепочка узлов → список рёбер
const chain = str => { const n = str.split(' '); return n.slice(1).map((b, i) => [n[i], b]); };

// Верная дорога между перестройками (постоянная)
export const FIXED = [
  ...chain('S A r1 r2 B r3 r4 E1'),
  ...chain('J1 C r5 r6 D r7 r8 E2'),
  ...chain('J2 F r9 r10 G r11 r12 E3'),
];

// Постоянные ложные ветви: развилка → 2–3 поворота → двор без выхода
export const FALSE_BRANCHES = ['A a1 a2 a3 aX', 'B b1 b2 b3 bX', 'C c1 c2 c3 cX', 'D d1 d2 dX', 'F f1 f2 f3 fX', 'G g1 g2 g3 gX'].map(chain);
export const DEAD = FALSE_BRANCHES.flat();

// Сменные проходы: по три на перестройку — старый, новый верный, новый ложный.
export const CHOICES = [
  chain('E1 o1 o2 J1'), chain('E1 n1 n2 J1'), chain('E1 w1 w2 wX'),
  chain('E2 p1 p2 J2'), chain('E2 q1 q2 J2'), chain('E2 v1 v2 v3 vX'),
  chain('E3 h1 h2 X'),  chain('E3 m1 m2 X'),  chain('E3 z1 z2 zX'),
];
export const eventOf = i => Math.floor(i / 3);     // какой перестройке принадлежит проход
export const isOldPassage = i => i % 3 === 0;

export const DEAD_ENDS = ['aX', 'bX', 'wX', 'cX', 'dX', 'vX', 'fX', 'gX', 'zX'];

// Районы: границы по вертикали и развилки (последняя — после перестройки).
export const DISTRICTS = [
  { name: 'Дворы', from: 'S', to: 'J1', forks: ['A', 'B', 'E1'] },
  { name: 'У реки', from: 'J1', to: 'J2', forks: ['C', 'D', 'E2'] },
  { name: 'Холм', from: 'J2', to: 'X', forks: ['F', 'G', 'E3'] },
];

// Открытые сменные проходы в каждом из четырёх состояний.
export const STAGES = [[0, 3, 6], [1, 2, 3, 6], [1, 2, 4, 5, 6], [1, 2, 4, 5, 7, 8]];

// Перестройка k срабатывает, когда линия приходит в узел EVENTS[k].node
// в состоянии k; после неё лабиринт переходит в состояние k + 1.
export const EVENTS = [
  { node: 'E1', kind: 'gate',  text: '«План был хороший. 2026-й его не согласовал».' },
  { node: 'E2', kind: 'turn',  text: '«Маршрут изменён. Уведомление придёт задним числом».' },
  { node: 'E3', kind: 'fence', text: '«Выход перенесли. А что, в 2026-м вас предупреждали?»' },
];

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

export const ALL_EDGES = [...FIXED, ...CHOICES.flat(), ...DEAD];
const key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);

export function openEdges(stage) {
  return [...FIXED, ...DEAD, ...STAGES[stage].flatMap(i => CHOICES[i])];
}

export function adjacency(stage) {
  const adj = {};
  for (const n of Object.keys(NODES)) adj[n] = [];
  for (const [a, b] of openEdges(stage)) { adj[a].push(b); adj[b].push(a); }
  return adj;
}

export function isOpen(stage, a, b) {
  return openEdges(stage).some(([x, y]) => key(x, y) === key(a, b));
}

// Все простые пути между двумя узлами в данном состоянии.
export function simplePaths(stage, from = START, to = EXIT) {
  const adj = adjacency(stage), out = [];
  (function dfs(n, seen, path) {
    if (n === to) { out.push(path); return; }
    for (const m of adj[n]) if (!seen.has(m)) dfs(m, new Set([...seen, m]), [...path, m]);
  })(from, new Set([from]), [from]);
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

  // Тупик стирает только текущий участок: линия гаснет до последней точки
  // перестройки, которую она ещё проходит. Если игрок вернулся назад за эту
  // точку и свернул в тупик раньше неё, линия гаснет до предыдущей точки
  // (или до входа) — сброс никогда не переносит линию вперёд.
  checkpointTrail() {
    const path = solution(this.stage);
    let common = 0;
    while (common < this.trail.length && this.trail[common] === path[common]) common++;
    let end = 1; // только вход
    for (let k = 0; k < this.stage; k++) {
      const i = path.indexOf(EVENTS[k].node);
      if (i >= 0 && i < common) end = i + 1;
    }
    return path.slice(0, end);
  }

  resetToCheckpoint() { this.trail = this.checkpointTrail(); this.cur = null; }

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
}

// ---------- Камера ----------
// Размер окна в единицах карты: на телефоне узкое и высокое, на компьютере шире.
// Окно намеренно меньше района: конец ложной ветви не виден от развилки.
export function viewSize(boxW, boxH) {
  const k = boxH / boxW;
  if (k >= 1) { const w = 520; return { w, h: Math.min(800, w * k) }; }
  const h = 600; return { w: Math.min(740, h / k), h };
}
export function clampCamera([x, y], v) {
  return [Math.max(v.w / 2, Math.min(VIEW.w - v.w / 2, x)), Math.max(v.h / 2, Math.min(VIEW.h - v.h / 2, y))];
}
export function inView(p, cam, v, margin = 0) {
  return Math.abs(p[0] - cam[0]) < v.w / 2 + margin && Math.abs(p[1] - cam[1]) < v.h / 2 + margin;
}
