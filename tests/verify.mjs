// Автопроверка логики лабиринта: node tests/verify.mjs
import {
  NODES, START, EXIT, CHOICES, STAGES, EVENTS, DEAD_ENDS, ALL_EDGES,
  simplePaths, adjacency, openEdges, Walker, dist,
} from '../game/maze.js';
import { SCENERY, RIVER, POND } from '../game/scenery.js';

let failed = 0, passed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log('  ✓ ' + name); }
  else { failed++; console.log('  ✗ ' + name + (detail ? ' — ' + detail : '')); }
}
const k = (a, b) => (a < b ? a + '|' + b : b + '|' + a);

console.log('\n1. В каждом состоянии ровно один путь 2026 → 2027');
for (let s = 0; s < 4; s++) {
  const p = simplePaths(s);
  check(`состояние ${s}: путей ${p.length}`, p.length === 1, p.map(x => x.join('-')).join(' / '));
  if (p.length === 1) console.log('      ' + p[0].join(' → '));
}

console.log('\n2. Каждое состояние — дерево (нет колец, все развилки кроме пути — тупики)');
for (let s = 0; s < 4; s++) {
  const adj = adjacency(s), seen = new Set([START]), q = [START];
  while (q.length) { const n = q.shift(); for (const m of adj[n]) if (!seen.has(m)) { seen.add(m); q.push(m); } }
  const edges = openEdges(s).filter(([a, b]) => seen.has(a) && seen.has(b)).length;
  check(`состояние ${s}: рёбер ${edges}, узлов ${seen.size}`, edges === seen.size - 1);
  const leaves = [...seen].filter(n => adj[n].length === 1 && n !== START && n !== EXIT);
  check(`состояние ${s}: все листья — 5 тупиков`, leaves.length === 5 && leaves.every(n => DEAD_ENDS.includes(n)), leaves.join(','));
}

// Модель игры: состояние = (узел, этап). Переход по открытому ребру;
// прибытие в узел события текущего этапа переводит на следующий этап.
function step(node, stage, next) {
  let st = stage;
  if (st < 3 && EVENTS[st].node === next) st++;
  return [next, st];
}
function reachable(from, stage) {
  const seen = new Set([from + '@' + stage]), q = [[from, stage]], res = [];
  while (q.length) {
    const [n, s] = q.shift(); res.push([n, s]);
    if (n === EXIT || DEAD_ENDS.includes(n)) continue; // финал / тупик со сбросом
    for (const m of adjacency(s)[n]) {
      const [m2, s2] = step(n, s, m), id = m2 + '@' + s2;
      if (!seen.has(id)) { seen.add(id); q.push([m2, s2]); }
    }
  }
  return res;
}

console.log('\n3. Все три перестройки обязательны и идут по порядку');
for (let s = 0; s < 3; s++) {
  const paths = simplePaths(s);
  check(`в состоянии ${s} любой путь к выходу проходит точку ${s + 1} (${EVENTS[s].node})`,
    paths.every(p => p.includes(EVENTS[s].node)));
  // путь до точки события в состоянии s не содержит других точек событий впереди
  const toEvt = simplePaths(s, START, EVENTS[s].node);
  check(`точка ${s + 1} достижима в состоянии ${s} единственным путём`, toEvt.length === 1);
}
const fromStart = reachable(START, 0);
const exits = fromStart.filter(([n]) => n === EXIT);
check('выход достижим только после трёх перестроек', exits.length > 0 && exits.every(([, s]) => s === 3),
  exits.map(([, s]) => s).join(','));
// Удаление любой точки события делает выход недостижимым.
for (let e = 0; e < 3; e++) {
  const seen = new Set(), q = [[START, 0]];
  let ok = false;
  while (q.length) {
    const [n, s] = q.shift();
    if (n === EXIT) { ok = true; break; }
    for (const m of adjacency(s)[n]) {
      if (m === EVENTS[e].node) continue;
      const [m2, s2] = step(n, s, m), id = m2 + '@' + s2;
      if (!seen.has(id)) { seen.add(id); q.push([m2, s2]); }
    }
  }
  check(`без точки ${e + 1} до 2027 не дойти`, !ok);
}

console.log('\n4. Перестройка меняет только дорожки впереди; пройденное не перекрывается');
for (let s = 0; s < 3; s++) {
  const before = new Set(openEdges(s).map(([a, b]) => k(a, b)));
  const after = new Set(openEdges(s + 1).map(([a, b]) => k(a, b)));
  const closed = [...before].filter(x => !after.has(x));
  const [prefix] = simplePaths(s, START, EVENTS[s].node);
  const prefixEdges = prefix.slice(1).map((n, i) => k(prefix[i], n));
  check(`перестройка ${s + 1}: закрытые ${closed.join(', ')} не на пройденном пути`,
    prefixEdges.every(e => after.has(e)) && closed.every(e => !prefixEdges.includes(e)));
  // Все рёбра, открытые раньше на пути игрока (любые пройденные участки), остаются
  const [solBefore] = simplePaths(s);
  const evIdx = solBefore.indexOf(EVENTS[s].node);
  const walked = solBefore.slice(1, evIdx + 1).map((n, i) => k(solBefore[i], n));
  check(`перестройка ${s + 1}: путь до точки ${s + 1} остаётся открытым`, walked.every(e => after.has(e)));
}

console.log('\n5. Сброс из любого тупика: игру можно закончить');
const deadSeen = new Set();
for (let s = 0; s < 4; s++) {
  const deadHits = reachable(START, s).filter(([n, st]) => DEAD_ENDS.includes(n) && !deadSeen.has(n + st) && deadSeen.add(n + st));
  for (const [n, st] of deadHits) {
    // Линия игрока в момент тупика — единственный путь от входа до этого тупика.
    const [toDead] = simplePaths(st, START, n);
    const w = new Walker(st); w.trail = toDead.slice();
    w.resetToCheckpoint();
    const sol = simplePaths(st)[0];
    const fork = toDead[toDead.length - 2];            // откуда игрок свернул в тупик
    const passed = EVENTS.slice(0, st).map(e => e.node).filter(x => toDead.includes(x));
    const expected = passed.length ? passed[passed.length - 1] : START;
    const isPrefix = w.trail.every((x, i) => sol[i] === x);
    check(`тупик ${n} в состоянии ${st}: линия гаснет до ${expected === START ? 'входа' : 'точки ' + expected}`,
      w.last === expected && isPrefix, w.trail.join('-'));
    check(`тупик ${n} в состоянии ${st}: сброс не переносит линию вперёд`, sol.indexOf(w.last) <= sol.indexOf(fork));
    const after = reachable(w.last, st);
    check(`тупик ${n} в состоянии ${st}: после сброса выход достижим`, after.some(([m, s3]) => m === EXIT && s3 === 3));
    check(`тупик ${n} в состоянии ${st}: ровно один путь от точки сброса и от 2026`,
      simplePaths(st, w.last, EXIT).length === 1 && simplePaths(st).length === 1);
  }
}
const allDeadVisited = new Set(fromStart.filter(([n]) => DEAD_ENDS.includes(n)).map(([n]) => n));
check('все 5 тупиков реально достижимы', allDeadVisited.size === 5, [...allDeadVisited].join(','));

console.log('\n6. Ход линии: только по дорожкам, без прыжков через стены');
{
  const w = new Walker(0);
  // Прямой бросок из S через пустое поле к Q (минуя дорожки) — не должен продвинуть линию.
  w.drag(NODES.S, NODES.Q, () => true);
  check('рывок напрямую от 2026 к Q не проходит сквозь стену', w.trail.length === 1 && (!w.cur || w.cur.t < 0.5), w.trail.join('-'));
  // Рывок с B к P «наискосок» через газон.
  const w2 = new Walker(0); w2.trail = ['S', 'A', 'B'];
  w2.drag(NODES.B, NODES.M, () => true);
  check('рывок от B к M напрямую не проходит', !w2.trail.includes('M'), w2.trail.join('-'));
  // Закрытый проход нельзя пройти даже точно по нему.
  const w3 = new Walker(0); w3.trail = ['S', 'A', 'B', 'D'];
  w3.drag(NODES.D, NODES.Q, () => true);
  check('в состоянии 0 проход D→Q закрыт', !w3.trail.includes('Q') && !(w3.cur && w3.cur.to === 'Q'));
  // Полное прохождение по правильным путям, с перестройками.
  const w4 = new Walker(0); let pos = NODES.S; const seenEvents = [];
  let guard = 0;
  while (w4.last !== EXIT && guard++ < 40) {
    const sol = simplePaths(w4.stage)[0];
    const next = sol[sol.indexOf(w4.last) + 1];
    w4.drag(pos, NODES[next], e => {
      if (e.type === 'arrive' && w4.stage < 3 && EVENTS[w4.stage].node === e.node) { seenEvents.push(e.node); w4.stage++; return false; }
      return true;
    });
    pos = w4.head();
  }
  check('прохождение мышью по дорожкам доходит до 2027', w4.last === EXIT, w4.trail.join('-'));
  check('по пути сработали все три перестройки', seenEvents.join('') === 'DFH', seenEvents.join(''));
  // Возврат по своей линии укорачивает её.
  const w5 = new Walker(1); w5.trail = ['S', 'A', 'B', 'D'];
  w5.drag(NODES.D, NODES.A, () => true);
  check('движение назад укорачивает линию', w5.trail.join('-') === 'S-A-B' || w5.trail.join('-') === 'S-A', w5.trail.join('-'));
}

console.log('\n7. Геометрия: дорожки не пересекаются, декорации не лежат на дорожках');
function segDist(a, b, c, d) {
  let m = Infinity;
  for (let i = 0; i <= 60; i++) {
    const p = [a[0] + (b[0] - a[0]) * i / 60, a[1] + (b[1] - a[1]) * i / 60];
    const ab = [d[0] - c[0], d[1] - c[1]], t = Math.max(0, Math.min(1, ((p[0] - c[0]) * ab[0] + (p[1] - c[1]) * ab[1]) / (ab[0] ** 2 + ab[1] ** 2)));
    m = Math.min(m, dist(p, [c[0] + ab[0] * t, c[1] + ab[1] * t]));
  }
  return m;
}
let minGap = Infinity;
for (let i = 0; i < ALL_EDGES.length; i++) for (let j = i + 1; j < ALL_EDGES.length; j++) {
  const [a, b] = ALL_EDGES[i], [c, d] = ALL_EDGES[j];
  if ([a, b].some(x => x === c || x === d)) continue;
  minGap = Math.min(minGap, segDist(NODES[a], NODES[b], NODES[c], NODES[d]));
}
check(`зазор между несмежными дорожками ${minGap.toFixed(0)} ед. (> 60)`, minGap > 60);
const roadDist = p => Math.min(...ALL_EDGES.map(([a, b]) => segDist(p, p, NODES[a], NODES[b])));
const bad = SCENERY.filter(o => roadDist([o.x, o.y]) < o.r + 22);
check('декорации не заходят на дорожки', bad.length === 0, bad.map(o => `${o.type}@${o.x},${o.y}`).join(' '));
const riverBad = [];
for (let i = 0; i + 1 < RIVER.length; i++) {
  for (const [a, b] of ALL_EDGES) {
    if (a === 'R' && b === 'N') continue; // под мостом
    if (segDist(RIVER[i], RIVER[i + 1], NODES[a], NODES[b]) < 30) riverBad.push(a + b);
  }
}
check('река пересекает только мост R–N', riverBad.length === 0, [...new Set(riverBad)].join(','));
check('пруд не задевает дорожки', roadDist([POND.x, POND.y]) > POND.r + 22);

console.log(`\nИтого: ${passed} пройдено, ${failed} провалено\n`);
process.exit(failed ? 1 : 0);
