// Карта и правила. Без DOM: этот же модуль проверяет tests/verify.mjs.
//
// Граф один, расположений два: 'tall' (телефон, снизу вверх) и 'wide'
// (компьютер, слева направо). Имя узла — район, место поперёк хода (0–7)
// и ряд вдоль хода (0–3): b52 — район «b», место 5, ряд 2.
// swaps: при перестройке отрезок u–v поворачивается вокруг u и соединяет u с w.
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
    event: { kind: 'gate', text: '«План был хороший. 2026-й его не согласовал».' },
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
    event: { kind: 'turn', text: '«Маршрут изменён. Уведомление придёт задним числом».' },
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
    event: { kind: 'fence', text: '«Выход перенесли. А что, в 2026-м вас предупреждали?»' },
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
// На телефоне ширина карты постоянна, а высота подстраивается под окно: дороги
// расходятся на всё свободное место, вместо того чтобы карта уменьшалась.
export const VIEW = { w: 0, h: 0, mode: '', step: 0 };
export const NODES = {};
const NAMES = [...new Set(BASE.flat())];
const GAP = 25;                                    // добавка между районами: там река и ряд ёлок
const TALL = { w: 848, min: 1250, max: 1700 }, WIDE = { w: 1452, h: 730 };   // справа место под подпись финиша
const shift = (n, salt) => {                      // лёгкая неровность, чтобы улицы не были сеткой
  let h = salt; for (const c of n) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 8) % 1000) / 1000 * 18 - 9;
};
const along = (k, r) => (k * 4 + r) * VIEW.step + k * GAP;   // расстояние от входа вдоль хода
export function setLayout(mode, h = 1348) {
  const tall = mode === 'tall';
  Object.assign(VIEW, tall ? { w: TALL.w, h, step: (h - 198 - 2 * GAP) / 11 } : { ...WIDE, step: 100 }, { mode });
  for (const n of NAMES) {
    const t = along('abc'.indexOf(n[0]), +n[2]), c = +n[1], d = shift(n, 7), e = shift(n, 99) * .6;
    // На телефоне неровность меньше: важнее расстояние между соседними дорогами.
    const p = tall ? [36 + c * 111 + d * .45, h - 108 - t + e * .7] : [100 + t + d, 56 + c * 88 + e];
    NODES[n] = p.map(Math.round);
  }
}
// Середина промежутка между районами k и k + 1 поперёк карты.
export const borderAt = k => { const t = along(k, 3) + (VIEW.step + GAP) / 2; return VIEW.mode === 'tall' ? VIEW.h - 108 - t : 100 + t; };
// Какое расположение крупнее в данном окне и во сколько раз его масштабировать.
export function fitLayout(boxW, boxH) {
  const h = Math.round(Math.max(TALL.min, Math.min(TALL.max, TALL.w * boxH / boxW)));
  const s = { tall: Math.min(boxW / TALL.w, boxH / h), wide: Math.min(boxW / WIDE.w, boxH / WIDE.h) };
  const mode = s.tall >= s.wide ? 'tall' : 'wide';
  return { mode, scale: s[mode], h: mode === 'tall' ? h : WIDE.h };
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
  const ab = sub(b, a), t = dot(sub(p, a), ab) / (dot(ab, ab) || 1);
  const tc = Math.max(0, Math.min(1, t));
  return { t, tc, d: dist(p, lerp(a, b, tc)) };
}

// ---------- Перестройка: попытка войти на закрывающийся участок ----------
// Участок, вход на который запускает перестройку k: первый из закрывающихся
// отрезков на верном пути. Второй закрывающийся отрезок может лежать на ложной
// ветви; пока игрок исследует тупик, ничего не происходит.
export const TRIGGERS = EVENTS.map((_, k) => {
  const path = solution(k), old = SWAPS.filter(s => s.k === k).map(s => key(...s.old));
  const i = path.findIndex((n, j) => j && old.includes(key(path[j - 1], n)));
  return [path[i - 1], path[i]];
});
export const isTrigger = (stage, a, b) => stage < 3 && key(a, b) === key(...TRIGGERS[stage]);

// ---------- Ходок: светящаяся линия ----------
// Линия — цепочка узлов trail плюс отрезок от последнего узла к узлу cur.to
// на долю cur.t. Все движения, ведение и нажатие, проходят через один метод
// go(), поэтому перескочить стену или перестройку нельзя ни одним из них.
export const ROAD_HALF = 21;        // полуширина дорожки в единицах карты
export const SNAP = 6;              // ближе этого к узлу — линия притягивается к нему
export const NEAR = 75;             // насколько далеко от дорожки может быть палец
export const REACH = 170;           // насколько далеко по дорожке линия догоняет палец за шаг
export const ATTEMPT = 22;          // насколько надо зайти на участок, чтобы это была попытка входа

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

  // Пройти по узлам path и встать на отрезке edge = [a, b] на доле t от a.
  // onEvent получает {type:'arrive', node} на каждом новом узле и
  // {type:'attempt'} при попытке войти на закрывающийся участок: линия при этом
  // стоит в узле перед ним. Если onEvent вернёт false, движение прекращается.
  go(path, edge, t, onEvent) {
    for (const n of path) {
      const prev = this.trail[this.trail.length - 2];
      if (this.cur) {
        if (n === this.last) { this.cur = null; continue; }
        if (n !== this.cur.to) return false;
      } else if (n === prev) { this.trail.pop(); continue; }
      else if (isTrigger(this.stage, this.last, n)) { onEvent({ type: 'attempt' }); return false; }
      this.trail.push(n); this.cur = null;
      if (onEvent({ type: 'arrive', node: n }) === false) return false;
    }
    if (!edge) return true;
    const [a, b] = edge, len = dist(NODES[a], NODES[b]);
    if (this.cur) { this.cur.t = this.cur.to === b ? t : 1 - t; return true; }
    if (b === this.trail[this.trail.length - 2]) { this.trail.pop(); this.cur = { to: a, t: 1 - t }; return true; }
    if (isTrigger(this.stage, a, b)) {
      if (t * len < ATTEMPT) return true;
      onEvent({ type: 'attempt' }); return false;
    }
    this.cur = { to: b, t };
    return true;
  }

  // Ближайшее к точке p место на дорожках, до которого не больше REACH по
  // дороге. Изгибы можно срезать, соседнюю улицу за двором — нет.
  nearest(p) {
    const adj = adjacency(this.stage);
    let best = null;
    const look = (path, a, b, from, left, whole) => {
      const L = dist(NODES[a], NODES[b]), q = project(p, NODES[a], NODES[b]);
      const t = Math.min(q.tc, whole ? 1 : from + left / L), way = path.way + Math.abs(t - from) * L;
      const d = dist(p, lerp(NODES[a], NODES[b], t)), score = d + way * .12;
      if (!best || score < best.score - 1e-6) best = { score, d, path: path.nodes, a, b, t, L };
    };
    const spread = (nodes, way, n, from) => {
      for (const m of adj[n]) {
        if (m === from) continue;
        look({ nodes, way }, n, m, 0, REACH - way);
        const next = way + dist(NODES[n], NODES[m]);
        if (next < REACH && !isTrigger(this.stage, n, m)) spread([...nodes, m], next, m, n);
      }
    };
    if (this.cur) {
      const { to, t } = this.cur, a = this.last, L = dist(NODES[a], NODES[to]);
      look({ nodes: [], way: 0 }, a, to, t, REACH, true);
      spread([a], t * L, a, to); spread([to], (1 - t) * L, to, a);
    } else spread([], 0, this.last, null);
    return best;
  }

  // Ведение: палец прошёл от from к to. Идём мелкими шагами, на каждом линия
  // догоняет ближайшее место дороги; если дороги рядом нет — просто стоит.
  drag(from, to, onEvent) {
    const steps = Math.max(1, Math.ceil(dist(from, to) / 8));
    for (let i = 1; i <= steps; i++) {
      const q = this.nearest(lerp(from, to, i / steps));
      if (!q || q.d > NEAR) continue;
      const snap = SNAP / q.L;
      const ok = q.t >= 1 - snap ? this.go([...q.path, q.b], null, 0, onEvent)
        : q.t <= snap ? this.go(this.cur && !q.path.length ? [q.a] : q.path, null, 0, onEvent)
        : this.go(q.path, [q.a, q.b], q.t, onEvent);
      if (!ok) return false;
    }
    return true;
  }

  // Куда гаснет линия из тупика: к началу обхода последней пройденной перестройки,
  // до первой — ко входу. Всегда место на самой линии, поэтому вперёд она не прыгает.
  checkpoint() {
    for (let k = this.stage - 1; k >= 0; k--) {
      const walked = solution(k), now = solution(k + 1), end = walked.indexOf(TRIGGERS[k][0]);
      const fork = walked.slice(0, end + 1).findLast((n, i) => now[i] === n);
      if (this.trail.includes(fork)) return fork;
    }
    return START;
  }

  // Сброс после тупика; перестройки остаются. Возвращает погасшую часть линии.
  rewind() {
    const i = this.trail.indexOf(this.checkpoint()), gone = this.trail.slice(i);
    this.trail = this.trail.slice(0, i + 1); this.cur = null;
    return gone;
  }

  // Палец отпустили у самого узла: линия встаёт точно в него.
  settle(radius, onEvent) {
    if (!this.cur) return;
    const { to, t } = this.cur, L = dist(NODES[this.last], NODES[to]);
    if (t * L <= radius) this.cur = null;
    else if ((1 - t) * L <= radius) this.go([to], null, 0, onEvent);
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

  // Варианты впереди: улицы из текущего места без той, по которой пришли.
  // Каждая — цепочка узлов до следующей развилки, тупика или выхода.
  ways(cur = this.cur) {
    const adj = adjacency(this.stage), prev = this.trail[this.trail.length - 2];
    const first = cur ? [[this.last, cur.to]] : adj[this.last].filter(n => n !== prev).map(n => [this.last, n]);
    return first.map(way => {
      for (let [a, b] = way; adj[b].length === 2;) { const c = adj[b].find(n => n !== a); way.push(c); [a, b] = [b, c]; }
      return way;
    });
  }

  // Настоящий выбор: линия стоит на развилке, впереди больше одной улицы.
  // Возвращает соседние узлы, по одному на улицу; иначе пусто.
  choices() {
    const w = this.cur ? [] : this.ways();
    return w.length > 1 ? w.map(([, n]) => n) : [];
  }

  // Нажатие на дорогу в точке p. Возвращает узлы, которые пройдёт линия:
  // вперёд по нажатой улице до следующей развилки или назад по своей линии до
  // нажатого места. null — если нажатие мимо дорог, на дорогу, куда отсюда не
  // попасть без нового выбора, или одинаково близко к двум разным улицам.
  tapPath(p) {
    const roads = [], used = new Set(), head = this.head();
    const add = (a, b, id, path, A = NODES[a], B = NODES[b]) => { used.add(key(a, b)); roads.push({ d: project(p, A, B).d, id, path }); };
    // Линия чуть зашла на улицу — остальные улицы той же развилки всё ещё доступны.
    const adj = adjacency(this.stage), side = this.cur ? this.ways(null).filter(w => w[1] !== this.cur.to) : [];
    [...this.ways(), ...side].forEach((w, i) => {
      const path = this.cur && i ? w : w.slice(1), end = w.at(-1);
      // Нажали до закрывающегося участка — линия дойдёт до него и подождёт;
      // войти на него можно, только нажав на него самого или дальше.
      const stop = w.findIndex((n, j) => j && isTrigger(this.stage, w[j - 1], n)), short = path.slice(0, path.length - w.length + stop);
      w.slice(1).forEach((n, j) => add(w[j], n, i, stop > 1 && j + 1 < stop ? short : path, this.cur && !i && !j ? head : undefined));
      // Касание у дальней развилки — тоже эта улица, даже если палец чуть заехал за неё.
      for (const n of adj[end]) if (n !== w.at(-2)) roads.push({ d: project(p, NODES[end], lerp(NODES[end], NODES[n], 45 / dist(NODES[end], NODES[n]))).d, id: i, path });
    });
    const back = this.trail.slice().reverse(), first = this.cur ? 0 : 1;
    if (this.cur) add(this.cur.to, this.last, 'back', [this.last], head);
    back.slice(1).forEach((n, i) => {
      // На своей линии — к ближайшему концу нажатого отрезка, но хотя бы на шаг назад.
      const near = i >= first && dist(p, NODES[back[i]]) < dist(p, NODES[n]) ? i : i + 1;
      add(back[i], n, 'back', back.slice(first, near + 1));
    });
    for (const [a, b] of openEdges(this.stage)) if (!used.has(key(a, b))) roads.push({ d: project(p, NODES[a], NODES[b]).d, id: null });
    roads.sort((x, y) => x.d - y.d || (x.id === null) - (y.id === null));
    const hit = roads.find(r => r.id !== null);
    if (!hit || hit.d > 56) return null;
    // Чужая дорога ближе или две доступные почти одинаково близко — не угадываем.
    if (roads.some(r => r.id === null ? r.d < hit.d - 2 : r.id !== hit.id && r.d < hit.d + 8)) return null;
    return hit.path;
  }
}
