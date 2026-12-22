// Автопроверка карты и правил: node tests/verify.mjs
import {
  NODES, START, EXIT, VIEW, CHOICES, EVENTS, DEAD_ENDS, ALL_EDGES, FALSE_BRANCHES, DISTRICTS,
  simplePaths, adjacency, openEdges, solution, Walker, dist, lerp, viewSize, clampCamera, inView, eventOf, isOldPassage,
} from '../game/maze.js';
import { SCENERY, BARRIERS, LAMPS, BRIDGES, clear, roadDist, segDist } from '../game/scenery.js';

let failed = 0, passed = 0;
function check(name, ok, detail = '') {
  if (ok) passed++; else failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${!ok && detail ? ' — ' + detail : ''}`);
}
const P = n => NODES[n];
const key = ([a, b]) => [a, b].sort().join('|');
const nodesOf = branch => [branch[0][0], ...branch.map(e => e[1])];
const branches = [...FALSE_BRANCHES, ...CHOICES.filter((_, i) => i % 3 === 2)];
const stagesOf = leaf => [0, 1, 2, 3].filter(s => adjacency(s)[leaf].length);

console.log('\n1. Один путь 2026 → 2027 в каждом состоянии, колец нет');
for (let s = 0; s < 4; s++) {
  const p = simplePaths(s), adj = adjacency(s);
  check(`состояние ${s}: путей ${p.length}`, p.length === 1);
  const seen = new Set([START]), q = [START];
  while (q.length) for (const m of adj[q.shift()]) if (!seen.has(m)) { seen.add(m); q.push(m); }
  check(`состояние ${s}: все открытые дорожки связаны и образуют дерево`,
    openEdges(s).length === seen.size - 1 && openEdges(s).every(e => e.every(n => seen.has(n))));
  const leaves = [...seen].filter(n => adj[n].length === 1 && n !== START && n !== EXIT);
  check(`состояние ${s}: единственные концы — тупики ложных ветвей (${leaves.length})`, leaves.every(n => DEAD_ENDS.includes(n)));
}

console.log('\n2. Районы и развилки');
const sol3 = solution(3);
DISTRICTS.forEach((d, k) => {
  const part = sol3.slice(sol3.indexOf(d.from), sol3.indexOf(d.to) + 1);
  const forks = part.filter(n => adjacency(3)[n].length >= 3);
  check(`район ${k + 1} «${d.name}»: содержательных развилок ${forks.length} (2–3)`, forks.join() === d.forks.join() && forks.length >= 2 && forks.length <= 3, forks.join());
  check(`район ${k + 1}: лежит выше предыдущего`, P(d.to)[1] < P(d.from)[1]);
});

console.log('\n3. Ложные ветви: 2–3 поворота, тупик не виден от развилки');
const screens = { 'телефон 390×540': [390, 540], 'телефон 360×440': [360, 440], 'высокий телефон 430×760': [430, 760], 'планшет 768×850': [768, 850], 'компьютер 1280×640': [1280, 640] };
for (const b of branches) {
  const n = nodesOf(b), fork = n[0], leaf = n.at(-1);
  let turns = 0;
  for (let i = 1; i < n.length - 1; i++) {
    const [a, c, e] = [P(n[i - 1]), P(n[i]), P(n[i + 1])];
    let q = Math.abs(Math.atan2(e[1] - c[1], e[0] - c[0]) - Math.atan2(c[1] - a[1], c[0] - a[0])) * 180 / Math.PI;
    if (q > 180) q = 360 - q;
    if (q >= 25) turns++;
  }
  check(`${fork} → ${leaf}: поворотов ${turns}`, turns >= 2 && turns <= 3);
  const bad = Object.entries(screens).filter(([, sz]) => { const v = viewSize(...sz); return inView([P(leaf)[0], P(leaf)[1] - 10], clampCamera(P(fork), v), v); });
  check(`${fork} → ${leaf}: конца не видно от развилки ни на одном экране`, !bad.length, bad.map(x => x[0]).join());
}

console.log('\n4. Перестройки: обязательны, по порядку, не выдают ответ');
for (let k = 0; k < 3; k++) {
  const mine = CHOICES.map((_, i) => i).filter(i => eventOf(i) === k), node = EVENTS[k].node;
  check(`точка ${k + 1} (${node}) лежит на любом пути к выходу`, simplePaths(k).every(p => p.includes(node)));
  const before = new Set(openEdges(k).map(key)), after = new Set(openEdges(k + 1).map(key));
  const [prefix] = simplePaths(k, START, node);
  check(`перестройка ${k + 1}: пройденный путь остаётся открытым`, prefix.slice(1).every((n, i) => after.has(key([prefix[i], n]))));
  const opened = [...after].filter(e => !before.has(e));
  const mouths = opened.filter(e => e.split('|').includes(node));
  const right = solution(k + 1)[solution(k + 1).indexOf(node) + 1];
  check(`перестройка ${k + 1}: у развилки открываются два прохода, верный и ложный`, mouths.length === 2 && mouths.some(e => e.split('|').includes(right)));
  check(`перестройка ${k + 1}: закрывается весь старый проход и только он`, [...before].filter(e => !after.has(e)).join() === CHOICES[mine[0]].map(key).join());
}

console.log('\n5. Ни один переход не выглядит закрытым с обеих сторон');
CHOICES.forEach((c, i) => {
  const n = BARRIERS.filter(b => b.choice === i).length;
  check(`проход ${nodesOf(c).join('-')}: преград ${n}`, n === (isOldPassage(i) ? 1 : 0));
});
for (const b of BARRIERS) {
  const k = eventOf(b.choice), fork = CHOICES[b.choice][0][0], a = b.angle * Math.PI / 180;
  check(`преграда ${k + 1} стоит у развилки ${fork}`, dist(b.p, P(fork)) < 80);
  let min = Infinity;
  for (let s = k + 1; s < 4; s++) for (const [x, y] of openEdges(s)) for (const t of [-26, 0, 26])
    min = Math.min(min, segDist([b.p[0] - Math.sin(a) * t, b.p[1] + Math.cos(a) * t], P(x), P(y)));
  check(`преграда ${k + 1} не задевает открытые дорожки (${min.toFixed(0)} > 20)`, min > 20);
}

console.log('\n6. Тупик: возврат к последней пройденной перестройке, игра проходима');
for (let s = 0; s < 4; s++) for (const leaf of DEAD_ENDS) {
  if (!stagesOf(leaf).includes(s)) continue;
  const w = new Walker(s), [toDead] = simplePaths(s, START, leaf), sol = solution(s);
  // В состоянии s игрок уже прошёл точку s; он мог и вернуться назад.
  w.trail = toDead.slice(); w.resetToCheckpoint();
  const passedEvents = EVENTS.slice(0, s).map(e => e.node).filter(n => toDead.includes(n));
  const want = passedEvents.at(-1) || START;
  const ok = w.last === want && w.trail.every((n, i) => sol[i] === n) && sol.indexOf(w.last) <= sol.indexOf(toDead.findLast(n => sol.includes(n)));
  // Доигрываем от точки сброса по правилам, с настоящими перестройками.
  let pos = NODES[w.last], guard = 0; const rebuilt = [];
  while (w.last !== EXIT && guard++ < 80) {
    const path = solution(w.stage), next = path[path.indexOf(w.last) + 1];
    w.drag(pos, P(next), e => {
      if (e.type === 'arrive' && w.stage < 3 && EVENTS[w.stage].node === e.node) { w.stage++; rebuilt.push(w.stage); return false; }
      return true;
    });
    pos = w.head();
  }
  check(`состояние ${s}, ${leaf}: линия гаснет до ${want}, дальше игра проходится`, ok && w.last === EXIT && w.stage === 3 && rebuilt.length === 3 - s, w.trail.join('-'));
}

console.log('\n7. Ход линии');
{
  const w = new Walker(0);
  w.drag(P('S'), P('B'), e => e.type !== 'offroad');
  check('рывок напрямик через дворы не проходит', !w.trail.includes('B'));
  const w2 = new Walker(1); w2.trail = solution(1).slice(0, solution(1).indexOf('E1') + 1);
  w2.drag(P('E1'), P('o1'), e => e.type !== 'offroad');
  check('в закрытый проход войти нельзя', !w2.trail.includes('o1') && w2.cur?.to !== 'o1');
  const w3 = new Walker(0); w3.trail = ['S', 'A', 'a1']; 
  check('подсказка с ложной ветви указывает на её развилку', w3.hintNode() === 'A');
}

console.log('\n8. Геометрия');
const segGap = (a, b, c, d) => { let m = Infinity; for (let i = 0; i <= 40; i++) m = Math.min(m, segDist(lerp(a, b, i / 40), c, d), segDist(lerp(c, d, i / 40), a, b)); return m; };
for (let s = 0; s < 4; s++) {
  const E = openEdges(s); let min = Infinity;
  E.forEach((e, i) => E.slice(i + 1).forEach(f => { if (!e.some(n => f.includes(n))) min = Math.min(min, segGap(...e.map(P), ...f.map(P))); }));
  check(`состояние ${s}: зазор между дорожками ${min.toFixed(0)} (> 85)`, min > 85);
}
const longest = Math.max(...ALL_EDGES.map(e => dist(...e.map(P))));
check(`соседний узел всегда на экране (самая длинная дорожка ${longest.toFixed(0)})`, ALL_EDGES.every(([a, b]) => Object.values(screens).every(sz => { const v = viewSize(...sz); return [[a, b], [b, a]].every(([x, y]) => inView(P(y), clampCamera(P(x), v), v, -8)); })));
check(`декорации (${SCENERY.length}) не стоят на дорожках`, SCENERY.every(clear));
check(`фонари (${LAMPS.length}) не стоят на дорожках`, LAMPS.every(p => roadDist(p) > 27));
check(`все дома-тупики на месте, мостов ${BRIDGES.length}`, DEAD_ENDS.every(n => SCENERY.some(o => o.leaf === n)));
check('узлы внутри карты', Object.values(NODES).every(([x, y]) => x > 40 && x < VIEW.w - 40 && y > 100 && y < VIEW.h - 100));

console.log(`\nИтого: ${passed} пройдено, ${failed} провалено`);
process.exit(failed ? 1 : 0);
