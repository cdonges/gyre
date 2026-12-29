// Draws the chart as SVG. Every shape is generated from the cell grid, so what you see is what the rules use.
import { CELLS, RADII, TERR, TIDS, FACTIONS, STILL } from '/shared/data.js';
import { key, unkey, SECTORS } from '/shared/rules.js';
const NS = 'http://www.w3.org/2000/svg', D = Math.PI / 180, C = 540;
export const s = (tag, at = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in at) if (at[k] != null) k.startsWith('on') ? e.addEventListener(k.slice(2), at[k]) : e.setAttribute(k, at[k]); e.append(...kids.filter(x => x != null)); return e; };
// A gentle warp gives the printed grid its hand-drawn coastlines while keeping all edges shared.
const warp = (r, a) => {
  const x = r * Math.cos(a * D), y = -r * Math.sin(a * D), k = r > 480 ? 0 : 1;
  return [C + x + k * (6 * Math.sin(y / 31 + 1.3) + 3.4 * Math.sin((x + y) / 13)), C + y + k * (6 * Math.sin(x / 29 + 4) + 3.4 * Math.cos((x - y) / 14))];
};
const A = sec => 270 + sec * 20;
const arc = (r, a, b, n = 10) => Array.from({ length: n + 1 }, (_, i) => warp(r, a + (b - a) * i / n));
const line = (r0, r1, a, n = 6) => Array.from({ length: n + 1 }, (_, i) => warp(r0 + (r1 - r0) * i / n, a));
const P = pts => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
const cell = (r, sec) => P([...arc(RADII[r], A(sec), A(sec + 1)), ...line(RADII[r], RADII[r + 1], A(sec + 1)), ...arc(RADII[r + 1], A(sec + 1), A(sec)), ...line(RADII[r + 1], RADII[r], A(sec))]) + 'Z';
const mid = (r, a) => warp(r, a);

const nodeCells = {}, center = { [key(STILL, -1)]: [C, C + 26] }, label = {};
CELLS.forEach((ring, r) => ring.forEach((t, sec) => (nodeCells[key(t, sec)] ??= []).push(r)));
for (const k in nodeCells) { const r = nodeCells[k].at(-1); center[k] = mid((RADII[r] + RADII[r + 1]) / 2 - 12, A(unkey(k).s) + 10); }
{ // Label each territory in the middle of its longest run of cells.
  for (const t of TIDS) {
    let best = null;
    CELLS.forEach((ring, r) => { for (let i = 0; i < 18; i++) { if (ring[i] !== t || ring[(i + 17) % 18] === t) continue; let n = 1; while (ring[(i + n) % 18] === t) n++; const w = n * (RADII[r] + 40); if (!best || w > best.w) best = { w, r, i, n }; } });
    label[t] = best ? mid(RADII[best.r + 1] - 21, A(best.i) + best.n * 10) : [C, C - 24];
  }
}
export const nodeAt = k => center[k];

export function drawMap(v, ui = {}, tr = x => x) {
  const svg = s('svg', { viewBox: '0 0 1080 1080', class: 'chart', role: 'group', 'aria-label': 'The chart' });
  svg.append(s('defs', {},
    s('radialGradient', { id: 'glow' }, s('stop', { offset: '0', class: 'glow0' }), s('stop', { offset: '.45', class: 'glow1', 'stop-opacity': '.85' }), s('stop', { offset: '1', class: 'glow1', 'stop-opacity': '0' })),
    s('pattern', { id: 'reef', width: 9, height: 9, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(35)' }, s('path', { d: 'M0 2h5M4 6.500h5', stroke: '#2b1f2b', 'stroke-width': 1.3, opacity: .32 })),
    s('pattern', { id: 'waves', width: 34, height: 16, patternUnits: 'userSpaceOnUse' }, s('path', { d: 'M0 8q8.500 -6 17 0t17 0', fill: 'none', stroke: '#fff', 'stroke-width': .8, opacity: .11 })),
    s('pattern', { id: 'rain', width: 11, height: 11, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(24)' }, s('path', { d: 'M2 0v7M7 4v7', stroke: '#fff', 'stroke-width': 1.3, opacity: .5 }))));
  svg.append(s('circle', { cx: C, cy: C, r: 531, class: 'rim' }));
  for (let i = 0; i < 90; i++) { const a = i * 4 * D, r = i % 5 ? 494 : 490; svg.append(s('line', { x1: C + r * Math.cos(a), y1: C + r * Math.sin(a), x2: C + 500 * Math.cos(a), y2: C + 500 * Math.sin(a), class: 'tick' })); }
  const lit = new Set(ui.lit || []), litT = new Set(ui.litT || []);
  const place = (k, d, t) => {
    const T = TERR[t], on = lit.has(k) || litT.has(t), cls = ['cell', T.type, T.sheltered && T.type === 'open' && 'lagoon', T.wall && (v.wallDown ? 'broken' : 'wall'), on && 'lit', ui.sel === k && 'sel'].filter(Boolean).join(' ');
    const go = () => ui.click?.(k);
    const p = s('path', { d, class: cls, ...(on ? { tabindex: 0, role: 'button', 'aria-label': tr(`${T.name}, sector ${unkey(k).s + 1}`) } : {}), onclick: go, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } } }, s('title', {}, tr(`${T.name} · ${{ open: T.sheltered ? 'sheltered water' : 'open water', reef: T.wall ? 'reef, shields the Lagoon' : 'reef', haven: T.city ? 'haven, hydrofoil port' : 'haven', still: 'always calm' }[T.type]}`)));
    svg.append(p);
    if (T.type !== 'haven' && T.type !== 'still') svg.append(s('path', { d, fill: `url(#${T.type === 'reef' ? 'reef' : 'waves'})`, 'pointer-events': 'none' }));
  };
  CELLS.forEach((ring, r) => ring.forEach((t, sec) => place(key(t, sec), cell(r, sec), t)));
  place(key(STILL, -1), P(arc(RADII[0], 0, 360, 72)) + 'Z', STILL);
  let faint = '', bold = '';
  CELLS.forEach((ring, r) => ring.forEach((t, sec) => {
    const e = P(line(RADII[r], RADII[r + 1], A(sec + 1))); ring[(sec + 1) % 18] === t ? faint += e : bold += e;
    if (r + 1 < CELLS.length && CELLS[r + 1][sec] !== t) bold += P(arc(RADII[r + 1], A(sec), A(sec + 1)));
    if (!r) bold += P(arc(RADII[0], A(sec), A(sec + 1)));
  }));
  svg.append(s('path', { d: faint, class: 'faint' }), s('path', { d: bold, class: 'coast' }));
  const wedge = P([...line(RADII[0], 488, A(v.storm)), ...arc(488, A(v.storm), A(v.storm + 1)), ...line(488, RADII[0], A(v.storm + 1)), ...arc(RADII[0], A(v.storm + 1), A(v.storm))]) + 'Z';
  if (v.turn) svg.append(s('g', { class: 'squall' }, s('path', { d: wedge, class: 'cloud' }), s('path', { d: wedge, fill: 'url(#rain)' })));

  for (const f of v.order) {
    const a = (A(v.dots[f]) + 10) * D, x = C + 514 * Math.cos(a), y = C - 514 * Math.sin(a);
    svg.append(s('g', { class: 'dot' + (v.turnF === f ? ' active' : '') }, s('circle', { cx: x, cy: y, r: 16, fill: FACTIONS[f].color }), s('text', { x, y: y + 6 }, FACTIONS[f].glyph), s('title', {}, tr(FACTIONS[f].name))));
  }
  for (const t of TIDS) if (TERR[t].bloom) {
    const k = key(t, TERR[t].bloom[0]), [x0, y0] = center[k], x = x0, y = y0 + 27, n = v.pools[t];
    svg.append(n ? s('g', { class: 'pool' }, s('circle', { cx: x, cy: y, r: 23, fill: 'url(#glow)' }), s('text', { x, y: y + 5 }, n)) : s('path', { d: `M${x - 4} ${y}h8M${x} ${y - 4}v8`, class: 'spot' }));
  }
  for (const t of TIDS) {
    const [x, y] = label[t], words = tr(TERR[t].name).replace(/^The /, '').split(' '), txt = s('text', { x, y, class: 'name ' + TERR[t].type });
    const ls = words.length > 1 && !['z'].includes(t) ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : words;
    ls.forEach((w, i) => txt.append(s('tspan', { x, dy: i ? 11 : 0 }, w))); svg.append(txt);
  }
  // Undertows seen this turn, marked with the first letter of their name. They keep clear of crews and lumen.
  for (const t of v.tows) {
    const k = key(t, TERR[t].bloom?.[0] ?? SECTORS[t][SECTORS[t].length >> 1]), [x0, y0] = center[k], held = Object.keys(v.board[k] || {}).length, pool = v.pools[t];
    const x = x0 - (held && pool ? 32 : 0), y = y0 + (held ? 35 : pool ? -5 : 6);
    svg.append(s('g', { class: 'tow' }, s('circle', { cx: x, cy: y, r: 14 }), s('text', { x, y: y + 6 }, tr('Undertow')[0].toUpperCase())));
  }
  for (const k in v.board) {
    const fs = Object.keys(v.board[k]), [x, y] = center[k];
    fs.forEach((f, i) => {
      const g = v.board[k][f], cx = x + (i - (fs.length - 1) / 2) * Math.min(31, 125 / (fs.length - 1 || 1)), cy = y + 4;
      svg.append(s('g', { class: 'crew' + (f === 'masque' && v.opts.adv && fs.length > 1 && !v.hostile.includes(unkey(k).t) ? ' ghost' : ''), 'pointer-events': 'none' },
        s('circle', { cx, cy, r: 16, fill: FACTIONS[f].color }), s('text', { x: cx, y: cy + 6 }, g.n + g.s), g.s ? s('text', { x: cx + 12, y: cy - 9, class: 'star' }, '★'.repeat(Math.min(1, g.s)) + g.s) : null));
    });
  }
  return svg;
}
