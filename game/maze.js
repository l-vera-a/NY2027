// Логика лабиринта «Ну что, в 2027?».
// Граф перенесён один в один из «Схема лабиринта — Ну что, в 2027.html»:
// те же узлы, координаты (viewBox 760×1020), постоянные рёбра, пары сменных
// участков, тупики и четыре состояния. Модуль не зависит от DOM:
// его используют и игра, и автопроверки (tests/verify.mjs).

export const VIEW = { w: 760, h: 1020 };

export const NODES = {
  S: [85, 930], A: [215, 845], B: [120, 755], D: [230, 660], P: [390, 655],
  Q: [225, 535], M: [390, 530], F: [480, 445], R: [600, 420], T: [360, 345],
  N: [505, 305], H: [535, 245], V: [650, 225], W: [525, 145], X: [675, 120],
  a1: [80, 835], b1: [185, 740], m1: [325, 460], f1: [615, 510], n1: [375, 270],
};

export const START = 'S';
export const EXIT = 'X';

export const FIXED = [['S', 'A'], ['A', 'B'], ['B', 'D'], ['M', 'F'], ['N', 'H']];

// Шесть сменных проходов (по два на каждую из трёх перестроек).
export const CHOICES = [
  [['D', 'P'], ['P', 'M']], // 0 — прямой путь через калитку
  [['D', 'Q'], ['Q', 'M']], // 1 — обход между домиками
  [['F', 'R'], ['R', 'N']], // 2 — дорожка через мост у реки
  [['F', 'T'], ['T', 'N']], // 3 — повернувшаяся дорожка
  [['H', 'V'], ['V', 'X']], // 4 — короткий выход
  [['H', 'W'], ['W', 'X']], // 5 — освещённая тропа
];

export const DEAD = [['A', 'a1'], ['B', 'b1'], ['M', 'm1'], ['F', 'f1'], ['N', 'n1']];
export const DEAD_ENDS = DEAD.map(e => e[1]);

// Открытые сменные проходы в каждом из четырёх состояний.
export const STAGES = [[0, 2, 4], [1, 2, 4], [1, 3, 4], [1, 3, 5]];

// Перестройка k срабатывает, когда линия приходит в узел EVENTS[k].node
// в состоянии k; после неё лабиринт переходит в состояние k + 1.
export const EVENTS = [
  { node: 'D', kind: 'gate',  text: '«План был хороший. 2026-й его не согласовал».' },
  { node: 'F', kind: 'turn',  text: '«Маршрут изменён. Уведомление придёт задним числом».' },
  { node: 'H', kind: 'fence', text: '«Выход перенесли. А что, в 2026-м вас предупреждали?»' },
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

  // Ближайшая нужная развилка для подсказки (или null).
  hintNode() {
    const sol = solution(this.stage);
    if (!sol) return null;
    let i = 0;
    while (i < this.trail.length && this.trail[i] === sol[i]) i++;
    // i — длина совпавшего префикса; последний совпавший узел sol[i-1]
    const adj = adjacency(this.stage);
    const onTrack = i === this.trail.length;
    if (!onTrack) return { node: sol[i - 1], next: sol[i] }; // сюда вернуться и свернуть иначе
    for (let j = i - 1; j < sol.length - 1; j++) {
      if (adj[sol[j]].length >= 3) return { node: sol[j], next: sol[j + 1] };
    }
    return null;
  }
}
