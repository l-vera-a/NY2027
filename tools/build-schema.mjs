// Собирает чертёж карты из game/maze.js: node tools/build-schema.mjs
import { writeFileSync } from 'node:fs';
import { VIEW, NODES, FIXED, DEAD, CHOICES, STAGES, EVENTS, DISTRICTS, DEAD_ENDS, solution } from '../game/maze.js';
const L = (e, c, w) => `<path d="M${NODES[e[0]]}L${NODES[e[1]]}" stroke="${c}" stroke-width="${w}"/>`;
const names = ['Начало', 'После калитки', 'После поворота', 'После ограды'];
const map = s => {
  const sol = solution(s), open = [...FIXED, ...DEAD, ...STAGES[s].flatMap(i => CHOICES[i])];
  const right = sol.slice(1).map((n, i) => [sol[i], n]);
  return `<svg viewBox="0 0 ${VIEW.w} ${VIEW.h}" data-s="${s}"${s ? ' hidden' : ''}><g fill="none" stroke-linecap="round">${open.map(e => L(e, '#6d82a3', 34)).join('')}${right.map(e => L(e, '#ffca62', 12)).join('')}</g>
${DISTRICTS.slice(0, 2).map(d => `<path d="M0 ${NODES[d.to][1]}H${VIEW.w}" stroke="#ef8a81" stroke-width="4" stroke-dasharray="16 14"/>`).join('')}
${DISTRICTS.map((d, i) => `<text x="24" y="${NODES[d.from][1] - 24}" class="d">Район ${i + 1}</text>`).join('')}
${DISTRICTS.flatMap(d => d.forks).map(n => `<circle cx="${NODES[n][0]}" cy="${NODES[n][1]}" r="26" fill="#fee0a0"/><text x="${NODES[n][0]}" y="${NODES[n][1] + 9}" class="n">${EVENTS.some(e => e.node === n) ? EVENTS.findIndex(e => e.node === n) + 1 : n}</text>`).join('')}
${DEAD_ENDS.filter(n => open.some(e => e.includes(n))).map(n => `<circle cx="${NODES[n][0]}" cy="${NODES[n][1]}" r="18" fill="#ef8a81"/>`).join('')}
<text x="${NODES.S[0]}" y="${NODES.S[1] + 70}" class="y">2026</text><text x="${NODES.X[0]}" y="${NODES.X[1] - 50}" class="y">2027</text></svg>`;
};
writeFileSync(new URL('../Схема лабиринта v2 — Ну что, в 2027.html', import.meta.url), `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Схема лабиринта v2 — Ну что, в 2027?</title>
<style>body{margin:0 auto;max-width:760px;padding:20px;background:#111e32;color:#f5efe3;font:16px/1.5 system-ui,sans-serif}h1{font:600 30px Georgia,serif;color:#ffd48b;margin:0 0 8px}svg{width:100%;background:#1a2c48;border-radius:16px}svg[hidden]{display:none}button{font:inherit;color:#fff;background:#223851;border:1px solid #aab6c3;border-radius:10px;padding:8px 13px;margin:0 6px 10px 0;cursor:pointer}button[aria-pressed=true]{background:#e9b85d;color:#16243a}text{font-family:system-ui,sans-serif}.n{font-size:26px;font-weight:800;text-anchor:middle;fill:#1b2b43}.d{font-size:34px;fill:#ffb3ac}.y{font-size:48px;font-weight:700;text-anchor:middle;fill:#ffe2a0}</style>
<h1>Схема лабиринта, версия 2</h1><p>Золотая линия — единственный путь. Буквы — постоянные развилки, цифры 1–3 — точки перестроек, красные круги — тупики. Файл собран из карты игры командой <code>node tools/build-schema.mjs</code>.</p>
<div>${names.map((n, i) => `<button data-b="${i}" aria-pressed="${!i}">${n}</button>`).join('')}</div>${[0, 1, 2, 3].map(map).join('\n')}
<script>document.querySelectorAll('button').forEach(b=>b.onclick=()=>{document.querySelectorAll('svg').forEach(s=>s.toggleAttribute('hidden',s.dataset.s!==b.dataset.b));document.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b))})</script></html>`);
