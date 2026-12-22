// Автопроверка карты и правил: node tests/verify.mjs
import {
  NODES, VIEW, START, EXIT, DISTRICTS, EVENTS, SWAPS, ALL_EDGES, key, setLayout, fitLayout,
  openEdges, adjacency, simplePaths, solution, isDeadEnd, Walker, dist, lerp,
} from '../game/maze.js';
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
  const p = part(solution(s), k), adj = adjacency(s), e = p.indexOf(EVENTS[k].node);
  const fork = n => adj[n].length >= 3 || (n === START && adj[n].length > 1);
  const forks = p.filter(fork).length;
  check(`район ${k + 1}, ${s === k ? 'до' : 'после'} перестройки: развилок на верном пути ${forks} (≥ 4)`, forks >= 4);
  if (s === k) check(`район ${k + 1}: до точки перестройки развилок ${p.slice(0, e).filter(fork).length} (≥ 2)`, p.slice(0, e).filter(fork).length >= 2);
  else check(`район ${k + 1}: после неё развилок ${p.slice(e + 1).filter(fork).length} (≥ 2)`, p.slice(e + 1).filter(fork).length >= 2);
  let run = 0, max = 0; for (const n of p) { if (fork(n)) { max = Math.max(max, run); run = 0; } run++; }
  check(`район ${k + 1}, состояние ${s}: без выбора подряд не больше 3 отрезков (${Math.max(max, run - 1)})`, Math.max(max, run - 1) <= 3);
  const depth = (n, from) => 1 + Math.max(0, ...adj[n].filter(m => m !== from).map(m => depth(m, n)));
  const wrong = p.flatMap((n, i) => adj[n].filter(m => m !== p[i - 1] && m !== p[i + 1] && m[0] === n[0]).map(m => depth(m, n)));
  check(`район ${k + 1}, состояние ${s}: ложные ветви не короче 2 отрезков (${wrong.join(', ')})`, wrong.every(d => d >= 2));
}

console.log('\n3. Перестройки');
for (let k = 0; k < 3; k++) {
  const node = EVENTS[k].node, before = openEdges(k).map(e => key(...e)), after = openEdges(k + 1).map(e => key(...e));
  const a = solution(k), b = solution(k + 1), mine = SWAPS.filter(s => s.k === k);
  check(`${k + 1}: точка ${node} на верном пути, миновать её нельзя`, a.includes(node) && b.includes(node));
  check(`${k + 1}: пройденный путь до точки не меняется`, a.slice(0, a.indexOf(node) + 1).join() === b.slice(0, b.indexOf(node) + 1).join());
  check(`${k + 1}: закрываются 2 отрезка и открываются 2`, before.filter(e => !after.includes(e)).length === 2 && after.filter(e => !before.includes(e)).length === 2);
  check(`${k + 1}: из двух новых отрезков на верном пути один`, mine.filter(s => edgesOf(b).includes(key(...s.now))).length === 1);
  const A = new Set(edgesOf(a)), fresh = edgesOf(b).filter(e => !A.has(e)).length;
  check(`${k + 1}: верный путь действительно другой, новых отрезков ${fresh} (≥ 5)`, fresh >= 5);
  // Ни одна развилка не теряет все продолжения.
  const [x, y] = [adjacency(k), adjacency(k + 1)];
  const lost = names.filter(n => x[n].length >= 3 && y[n].length < 2);
  check(`${k + 1}: ни на одной развилке не закрыты все варианты`, !lost.length, lost.join());
  check(`${k + 1}: у каждой преграды остаётся открытый проход дальше`, mine.every(s => [s.u, s.v].every(n => n === EXIT || y[n].length >= 2)));
  check(`${k + 1}: у точки перестройки остаётся выбор (${y[node].length - 1})`, y[node].length >= 3);
}

console.log('\n4. Ход линии');
for (let s = 0; s < 4; s++) {
  // Из каждого тупика каждого состояния: возврат без сброса и прохождение до конца.
  const dead = names.filter(n => isDeadEnd(s, n) && !(s < 3 && simplePaths(s, START, n)[0].includes(EVENTS[s].node)));
  const ok = dead.every(leaf => {
    const w = new Walker(s); w.trail = simplePaths(s, START, leaf)[0];
    let pos = NODES[leaf], guard = 0;
    while (w.last !== EXIT && guard++ < 200) {
      const path = simplePaths(w.stage, w.last)[0], to = NODES[path[1]];
      w.drag(pos, to, e => { if (w.stage < 3 && e.node === EVENTS[w.stage].node) { w.stage++; return false; } return true; });
      if (w.cur) return false;
      pos = w.head();
    }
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
    q.drag(NODES[s.v], NODES[s.u], () => true);
    check(`закрытый отрезок ${s.v}–${s.u} непроходим`, !(q.cur?.to === s.u) && q.last !== s.u);
  }
  const t = new Walker(0), adj = adjacency(0);
  check('нажатие не проскакивает развилку', names.every(m => { const p = m !== START && t.tapPath(m); return !p || p.slice(0, -1).every(x => adj[x].length === 2); }));
  t.trail = solution(0).slice(0, 5);
  check('нажатие возвращает назад по своей линии', t.tapPath(START)?.join() === t.trail.slice(0, -1).reverse().join());
}

console.log('\n5. Оба расположения');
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
for (const [label, w, h, mode, min] of [['iPhone 13', 390, 664, 'tall', 38], ['узкий телефон', 360, 640, 'tall', 36], ['большой телефон', 430, 800, 'tall', 44], ['компьютер', 1280, 800, 'wide', 60], ['ноутбук', 1366, 650, 'wide', 55]]) {
  const f = fitLayout(w - 8, h - 70); setLayout(f.mode);
  const step = Math.min(...ALL_EDGES.map(e => dist(...e.map(n => NODES[n])))) * f.scale;
  check(`${label} ${w}×${h}: ${f.mode}, соседние узлы не ближе ${step.toFixed(0)} px (≥ ${min})`, f.mode === mode && step >= min);
}

console.log(`\nИтого: ${passed} пройдено, ${failed} провалено`);
process.exit(failed ? 1 : 0);
