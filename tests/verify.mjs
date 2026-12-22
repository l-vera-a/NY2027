// Автопроверка карты и правил: node tests/verify.mjs
import {
  NODES, VIEW, isTrigger, START, EXIT, DISTRICTS, TRIGGERS, SWAPS, ALL_EDGES, key, setLayout, fitLayout,
  openEdges, adjacency, simplePaths, solution, isDeadEnd, Walker, dist, lerp,
} from '../game/maze.js';
import { readFileSync } from 'node:fs';
import { stamp } from '../tools/stamp.mjs';
import { buildScenery, clear, roadDist, segDist } from '../game/scenery.js';

let failed = 0, passed = 0;
function check(name, ok, detail = '') {
  if (ok) passed++; else failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${!ok && detail ? ' — ' + detail : ''}`);
}
const names = Object.keys(NODES), edgesOf = p => p.slice(1).map((n, i) => key(p[i], n));
const part = (p, k) => p.slice(p.indexOf(DISTRICTS[k].from), p.indexOf(DISTRICTS[k].to) + 1);

console.log('\n1. Выход достижим, маршрут один');
for (let s = 0; s < 4; s++) {
  check(`состояние ${s}: путей от 2026 к 2027 — ${simplePaths(s).length}`, simplePaths(s).length === 1);
  // Связное дерево: из любого места, куда зашёл игрок, можно вернуться и дойти до выхода.
  check(`состояние ${s}: из каждого узла есть путь к выходу, колец нет`, names.every(n => simplePaths(s, n).length === 1) && openEdges(s).length === names.length - 1);
}

console.log('\n2. Развилки в каждом районе');
for (let k = 0; k < 3; k++) for (const s of [k, k + 1]) {
  const p = part(solution(s), k), adj = adjacency(s), e = p.indexOf(TRIGGERS[k][0]);
  const fork = n => adj[n].length >= 3 || (n === START && adj[n].length > 1);
  const forks = p.filter(fork).length;
  check(`район ${k + 1}, ${s === k ? 'до' : 'после'} перестройки: развилок на верном пути ${forks} (≥ 4)`, forks >= 4);
  if (s === k) check(`район ${k + 1}: до закрывающегося участка развилок ${p.slice(0, e).filter(fork).length} (≥ 2)`, p.slice(0, e).filter(fork).length >= 2);
  else { const w = simplePaths(s, TRIGGERS[k][0], DISTRICTS[k].to)[0].slice(1).filter(fork).length; check(`район ${k + 1}: от этого места в обход развилок ${w} (≥ 2)`, w >= 2); }
  let run = 0, max = 0; for (const n of p) { if (fork(n)) { max = Math.max(max, run); run = 0; } run++; }
  check(`район ${k + 1}, состояние ${s}: без выбора подряд не больше 3 отрезков (${Math.max(max, run - 1)})`, Math.max(max, run - 1) <= 3);
  const depth = (n, from) => 1 + Math.max(0, ...adj[n].filter(m => m !== from).map(m => depth(m, n)));
  const wrong = p.flatMap((n, i) => adj[n].filter(m => m !== p[i - 1] && m !== p[i + 1] && m[0] === n[0]).map(m => depth(m, n)));
  check(`район ${k + 1}, состояние ${s}: ложные ветви не короче 2 отрезков (${wrong.join(', ')})`, wrong.every(d => d >= 2));
}

console.log('\n3. Перестройки');
for (let k = 0; k < 3; k++) {
  const [node, next] = TRIGGERS[k], before = openEdges(k).map(e => key(...e)), after = openEdges(k + 1).map(e => key(...e));
  const a = solution(k), b = solution(k + 1), mine = SWAPS.filter(s => s.k === k);
  check(`${k + 1}: участок ${node} → ${next} закрывается этой перестройкой, без него к выходу не пройти`, edgesOf(a).includes(key(node, next)) && mine.some(s => key(...s.old) === key(node, next)));
  const walked = a.slice(0, a.indexOf(node) + 1);
  check(`${k + 1}: вся пройденная линия до ${node} остаётся целой`, edgesOf(walked).every(e => after.includes(e)));
  check(`${k + 1}: от ${node} к выходу после неё ровно один путь`, simplePaths(k + 1, node).length === 1);
  check(`${k + 1}: закрываются 2 отрезка и открываются 2`, before.filter(e => !after.includes(e)).length === 2 && after.filter(e => !before.includes(e)).length === 2);
  check(`${k + 1}: из двух новых отрезков на верном пути один`, mine.filter(s => edgesOf(b).includes(key(...s.now))).length === 1);
  const A = new Set(edgesOf(a)), fresh = edgesOf(b).filter(e => !A.has(e)).length;
  check(`${k + 1}: верный путь действительно другой, новых отрезков ${fresh} (≥ 5)`, fresh >= 5);
  // Ни одна развилка не теряет все продолжения.
  const [x, y] = [adjacency(k), adjacency(k + 1)];
  const lost = names.filter(n => x[n].length >= 3 && y[n].length < 2);
  check(`${k + 1}: ни на одной развилке не закрыты все варианты`, !lost.length, lost.join());
  check(`${k + 1}: у каждой преграды остаётся открытый проход дальше`, mine.every(s => [s.u, s.v].every(n => n === EXIT || y[n].length >= 2)));
}

console.log('\n4. Когда начинается перестройка');
// Ход правилами игры: на попытку войти на закрывающийся участок этап меняется.
const mover = (w, log = []) => { const cb = e => { log.push(e); if (e.type === 'attempt') { w.stage++; return false; } return true; }; cb.log = log; return cb; };
for (let k = 0; k < 3; k++) {
  const [from, to] = TRIGGERS[k], trail = simplePaths(k, START, from)[0];
  const at = () => { const w = new Walker(k); w.trail = trail.slice(); return w; };
  { // Обойти всё, до чего можно дотянуться, не заходя на участок: ничего не происходит
    const reach = names.filter(n => !simplePaths(k, START, n)[0].some((m, i, p) => i && isTrigger(k, p[i - 1], m)));
    let events = 0;
    for (const n of reach) {
      const w = new Walker(k), path = simplePaths(k, START, n)[0]; let pos = NODES[START];
      for (const m of [...path.slice(1), ...path.slice(0, -1).reverse()]) { w.drag(pos, NODES[m], e => { if (e.type === 'attempt') events++; }); pos = NODES[m]; }
    }
    check(`${k + 1}: обход всех доступных мест (${reach.length}, тупиков ${reach.filter(n => isDeadEnd(k, n)).length}) ничего не запускает`, events === 0 && reach.length > 15);
  }
  { const w = at(), cb = mover(w); const [A, B] = [NODES[from], NODES[to]];
    w.drag(A, lerp(A, B, .1), cb);
    check(`${k + 1}: стоять у участка или чуть шевельнуть пальцем — не попытка`, w.stage === k && w.last === from && !w.cur);
    w.drag(A, lerp(A, B, .5), cb);
    check(`${k + 1}: ведение на участок — перестройка, линия стоит перед ним`, w.stage === k + 1 && w.trail.join() === trail.join() && !w.cur); }
  { const w = at(), cb = mover(w); const far = solution(k)[solution(k).indexOf(to) + 1];
    w.drag(NODES[from], NODES[to], cb) && w.drag(NODES[to], NODES[far], cb);
    check(`${k + 1}: быстрый жест через весь участок её не проскакивает`, w.stage === k + 1 && w.trail.join() === trail.join() && !w.cur); }
  { const w = at(), cb = mover(w), path = w.tapPath(lerp(NODES[from], NODES[to], .6));
    check(`${k + 1}: нажатие на участок — то же самое`, path?.[0] === to && w.go(path, null, 0, cb) === false && w.stage === k + 1 && w.trail.join() === trail.join() && !w.cur); }
  { // нажатия на любую дорогу перед участком сами на него не заводят
    let into = 0;
    for (let i = 1; i < trail.length; i++) { const w = new Walker(k); w.trail = trail.slice(0, i); const path = w.tapPath(lerp(NODES[trail[i - 1]], NODES[trail[i]], .7)); if (path?.includes(to)) into++; }
    check(`${k + 1}: нажатие на дорогу перед участком доводит до него, но не заводит на него`, into === 0); }
}

console.log('\n5. Ход линии');
for (let s = 0; s < 4; s++) {
  // Из каждого тупика каждого состояния: возврат своим ходом и прохождение до конца.
  const dead = names.filter(n => isDeadEnd(s, n) && !simplePaths(s, START, n)[0].some((m, i, p) => i && isTrigger(s, p[i - 1], m)));
  const ok = dead.every(leaf => {
    const w = new Walker(s), cb = mover(w); w.trail = simplePaths(s, START, leaf)[0];
    let guard = 0;
    while (w.last !== EXIT && guard++ < 200) { const to = simplePaths(w.stage, w.last)[0][1]; w.drag(w.head(), NODES[to], cb); if (w.cur) return false; }
    return w.last === EXIT && w.stage === 3 && w.trail.join() === solution(3).join();
  });
  check(`состояние ${s}: из каждого тупика (${dead.length}) можно вернуться и дойти до 2027`, ok && dead.length >= 2);
}
{
  const n = solution(0)[6], w = new Walker(0);
  w.drag(NODES[START], NODES[n], () => true);
  check('рывок напрямик через дворы не проходит', !w.trail.includes(n));
  for (const s of SWAPS) {
    const q = new Walker(s.k + 1); q.trail = simplePaths(s.k + 1, START, s.v)[0];
    q.drag(NODES[s.v], NODES[s.u], e => e.type !== 'attempt');
    check(`закрытый отрезок ${s.v}–${s.u} непроходим`, !(q.cur?.to === s.u) && q.last !== s.u);
  }
}
// Сброс из тупика
for (let s = 0; s < 4; s++) {
  let bad = 0, homes = new Set();
  for (const n of names.filter(n => isDeadEnd(s, n))) {
    const w = new Walker(s), trail = simplePaths(s, START, n)[0]; w.trail = trail.slice();
    const gone = w.rewind(); homes.add(w.last);
    if (w.cur || gone[0] !== w.last || gone.at(-1) !== n || w.trail.join() !== trail.slice(0, w.trail.length).join() || w.stage !== s || simplePaths(s, w.last).length !== 1) bad++;
  }
  check(`состояние ${s}: из любого тупика линия гаснет назад до ${[...homes].join(', ')}, перестройки остаются, путь к выходу один`, !bad && homes.has(START) && homes.size === s + 1, String(bad));
}
// Точки выбора и нажатия на всех состояниях и во всех узлах
for (let s = 0; s < 4; s++) {
  const adj = adjacency(s), bad = { dots: 0, tap: 0 }; let forks = 0;
  for (const n of names) {
    const w = new Walker(s); w.trail = simplePaths(s, START, n)[0];
    const prev = w.trail.at(-2), fwd = adj[n].filter(m => m !== prev), dots = w.choices();
    if (fwd.length > 1) forks++;
    if ((fwd.length > 1 ? fwd : []).sort().join() !== dots.slice().sort().join()) bad.dots++;
    // Нажатие в любом месте карты проходит не дальше первой развилки
    for (let x = 10; x < VIEW.w; x += 40) for (let y = 10; y < VIEW.h; y += 40) {
      const path = w.tapPath([x, y]); if (!path) continue;
      if (path[0] !== prev && path.slice(0, -1).some(m => adj[m].length > 2)) bad.tap++;
    }
  }
  check(`состояние ${s}: точки на всех вариантах развилок (${forks}), в остальных местах точек нет`, !bad.dots);
  check(`состояние ${s}: ни одно нажатие не проходит развилку за игрока`, !bad.tap);
}

console.log('\n6. Палец на узком телефоне');
for (const [w, h] of [[320, 568], [360, 640], [390, 664]]) {
  const f = fitLayout(w - 8, h - 66); setLayout(f.mode, f.h);
  const px = v => v / f.scale;
  let wrong = 0, miss = 0, total = 0;
  for (let s = 0; s < 4; s++) for (const n of names) {
    const wk = new Walker(s); wk.trail = simplePaths(s, START, n)[0];
    for (const m of wk.choices()) for (let i = 0; i < 24; i++) {
      // касание с промахом до 14 px мимо точки
      const r = px(14) * ((i % 3) + 1) / 3, a = i * Math.PI / 12, path = wk.tapPath([NODES[m][0] + Math.cos(a) * r, NODES[m][1] + Math.sin(a) * r]);
      total++; if (!path) miss++; else if (path[0] !== m) wrong++;
    }
  }
  check(`${w}×${h}: промах до 14 px мимо точки ни разу не выбирает соседнюю дорогу (${total} касаний, без ответа ${miss})`, wrong === 0 && miss < total * .02, `${wrong} неверных, ${miss} без ответа`);
  // Небрежное ведение: углы срезаны, палец гуляет на ±9 px
  let seed = 5; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647 * 2 - 1;
  let done = 0; const runs = 40;
  for (let r = 0; r < runs; r++) {
    const wk = new Walker(0), cb = mover(wk); let guard = 0;
    while (wk.last !== EXIT && guard++ < 25) {
      const path = simplePaths(wk.stage, wk.last)[0].map(n => NODES[n]), pts = [];
      for (let i = 1; i < path.length; i++) for (let t = 0; t < 1; t += .1) pts.push(lerp(path[i - 1], path[i], t));
      pts.push(path.at(-1));
      const soft = pts.map((_, i) => { const q = pts.slice(Math.max(0, i - 3), i + 4); return [0, 1].map(j => q.reduce((v, x) => v + x[j], 0) / q.length + rand() * px(9)); });
      let pos = wk.head(); const st = wk.stage;
      for (const q of [...soft, path.at(-1)]) { wk.drag(pos, q, e => cb(e) !== false && !(e.node === EXIT)); pos = q; if (wk.stage !== st || wk.last === EXIT) break; }
    }
    if (wk.last === EXIT && guard <= 8) done++;
  }
  check(`${w}×${h}: небрежное ведение со срезанными углами доходит до 2027 (${done} из ${runs})`, done === runs);
}

console.log('\n7. Оба расположения');
const cross = (a, b, c, d) => { let m = Infinity; for (let i = 0; i <= 20; i++) m = Math.min(m, segDist(lerp(a, b, i / 20), c, d), segDist(lerp(c, d, i / 20), a, b)); return m; };
for (const mode of ['tall', 'wide']) {
  setLayout(mode);
  const P = n => NODES[n], label = mode === 'tall' ? 'телефон' : 'компьютер';
  let gap = Infinity;
  ALL_EDGES.forEach((e, i) => ALL_EDGES.slice(i + 1).forEach(f => { if (!e.some(n => f.includes(n))) gap = Math.min(gap, cross(...e.map(P), ...f.map(P))); }));
  check(`${label}: дорожки не пересекаются, между осями ≥ ${gap.toFixed(0)} (ширина дорожки 42)`, gap > 62);
  check(`${label}: все узлы, вход и выход внутри карты`, names.every(n => P(n)[0] > 30 && P(n)[0] < VIEW.w - 30 && P(n)[1] > 30 && P(n)[1] < VIEW.h - 30));
  const D = buildScenery();
  check(`${label}: декорации (${D.things.length}) и фонари (${D.lamps.length}) не стоят на дорожках`, D.things.length > 60 && D.things.every(clear) && D.lamps.every(p => roadDist(p) > 27));
  check(`${label}: преграда у каждого закрытого отрезка одна`, SWAPS.every((s, i) => D.barriers.filter(b => b.swap === i).length === 1));
  const worst = Math.min(...D.barriers.map(b => {
    const k = SWAPS[b.swap].k, a = b.angle * Math.PI / 180; let m = Infinity;
    for (let s = k + 1; s < 4; s++) for (const [x, y] of openEdges(s)) for (const t of [-19, 0, 19]) m = Math.min(m, segDist([b.p[0] - Math.sin(a) * t, b.p[1] + Math.cos(a) * t], P(x), P(y)));
    return m;
  }));
  check(`${label}: преграды не перекрывают открытые дорожки (${worst.toFixed(0)} ≥ 21)`, worst >= 21);
}
for (const [label, w, h, mode, min] of [['маленький телефон', 320, 568, 'tall', 35], ['iPhone 13', 390, 664, 'tall', 42], ['узкий телефон', 360, 640, 'tall', 40], ['большой телефон', 430, 800, 'tall', 44], ['компьютер', 1280, 800, 'wide', 60], ['ноутбук', 1366, 650, 'wide', 55]]) {
  const f = fitLayout(w - 8, h - 66); setLayout(f.mode, f.h);
  const step = Math.min(...ALL_EDGES.map(e => dist(...e.map(n => NODES[n])))) * f.scale;
  check(`${label} ${w}×${h}: ${f.mode}, соседние узлы не ближе ${step.toFixed(0)} px (≥ ${min})`, f.mode === mode && step >= min);
}

console.log('\n8. Версии файлов');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r/g, '');
check('версии в index.html соответствуют файлам (иначе: node tools/stamp.mjs)', stamp(html) === html);

console.log(`\nИтого: ${passed} пройдено, ${failed} провалено`);
process.exit(failed ? 1 : 0);
