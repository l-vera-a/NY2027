// Собирает чертёж карты из game/maze.js: node tools/build-schema.mjs
import { writeFileSync } from 'node:fs';
import { VIEW, NODES, TRIGGERS, SWAPS, START, EXIT, setLayout, openEdges, adjacency, isDeadEnd, solution } from '../game/maze.js';
const names = ['Начало', 'После калитки', 'После поворота', 'После ограды'];
const L = (e, c, w, x = '') => `<path d="M${NODES[e[0]]}L${NODES[e[1]]}" stroke="${c}" stroke-width="${w}"${x}/>`;
const map = (mode, s) => {
  setLayout(mode);
  const sol = solution(s), all = Object.keys(NODES), adj = adjacency(s);
  const dot = (n, r, c, t = '') => `<circle cx="${NODES[n][0]}" cy="${NODES[n][1]}" r="${r}" fill="${c}"/>${t && `<text x="${NODES[n][0]}" y="${NODES[n][1] + 8}">${t}</text>`}`;
  return `<svg viewBox="0 0 ${VIEW.w} ${VIEW.h}" data-v="${mode}${s}"${mode + s === 'tall0' ? '' : ' hidden'}><g fill="none" stroke-linecap="round">${openEdges(s).map(e => L(e, '#6d82a3', 34)).join('')}${SWAPS.filter(q => q.k < s).map(q => L(q.old, '#ef8a81', 6, ' stroke-dasharray="4 14"')).join('')}${sol.slice(1).map((n, i) => L([sol[i], n], '#ffca62', 10)).join('')}</g>${all.filter(n => isDeadEnd(s, n)).map(n => dot(n, 12, '#ef8a81')).join('')}${all.filter(n => adj[n].length > 2).map(n => dot(n, 9, '#fee0a0')).join('')}${TRIGGERS.map(([n], i) => dot(n, 21, '#fff', i + 1)).join('')}${dot(START, 30, '#9fd0ff', "’26")}${dot(EXIT, 30, '#9fd0ff', "’27")}</svg>`;
};
const btn = (g, v, t, on) => `<button data-g="${g}" data-b="${v}" aria-pressed="${on}">${t}</button>`;
writeFileSync(new URL('../Схема лабиринта v3 — Ну что, в 2027.html', import.meta.url), `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Схема лабиринта v3 — Ну что, в 2027?</title>
<style>body{margin:0 auto;max-width:1100px;padding:20px;background:#111e32;color:#f5efe3;font:16px/1.5 system-ui,sans-serif}h1{font:600 30px Georgia,serif;color:#ffd48b;margin:0 0 8px}svg{display:block;max-width:100%;max-height:88vh;margin:8px auto;background:#1a2c48;border-radius:16px}svg[hidden]{display:none}button{font:inherit;color:#fff;background:#223851;border:1px solid #aab6c3;border-radius:10px;padding:8px 13px;margin:0 6px 8px 0;cursor:pointer}button[aria-pressed=true]{background:#e9b85d;color:#16243a}text{font:700 24px system-ui,sans-serif;text-anchor:middle;fill:#1b2b43}</style>
<h1>Схема лабиринта, версия 3</h1><p>Осторожно, ответ: золотая линия — единственный путь. Цифры 1–3 — места, откуда попытка идти дальше запускает перестройку, светлые точки — развилки, красные — тупики, красный пунктир — закрытые отрезки. Граф на телефоне и компьютере один и тот же. Файл собран командой <code>node tools/build-schema.mjs</code>.</p>
<div>${btn('m', 'tall', 'Телефон', true)}${btn('m', 'wide', 'Компьютер', false)}</div><div>${names.map((n, i) => btn('s', i, n, !i)).join('')}</div>${['tall', 'wide'].flatMap(m => [0, 1, 2, 3].map(s => map(m, s))).join('\n')}
<script>const v={m:'tall',s:'0'};document.querySelectorAll('button').forEach(b=>b.onclick=()=>{v[b.dataset.g]=b.dataset.b;document.querySelectorAll('svg').forEach(s=>s.toggleAttribute('hidden',s.dataset.v!==v.m+v.s));document.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',v[x.dataset.g]===x.dataset.b))})</script></html>`);
