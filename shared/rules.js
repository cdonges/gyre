// Pure rule helpers that need only public state: { order, board, storm, wallDown, alliances, hostile, opts }.
// board: { 'terr:sector': { faction: { n, s } } }   (n = ordinary crews, s = starred crews)
import { CELLS, TERR, TIDS, HAVENS, STILL, DRIFT, FIDS } from './data.js';

export const key = (t, s) => `${t}:${s}`;
export const unkey = k => { const [t, s] = k.split(':'); return { t, s: +s }; };

export const SECTORS = { [STILL]: [-1] };   // territory -> sectors it covers
export const NADJ = {};                     // node -> neighbouring nodes
export const TADJ = Object.fromEntries(TIDS.map(t => [t, new Set()]));
{
  const link = (a, b) => {
    if (a === b) return;
    (NADJ[a] ??= new Set()).add(b); (NADJ[b] ??= new Set()).add(a);
    const x = a.split(':')[0], y = b.split(':')[0];
    if (x !== y) { TADJ[x].add(y); TADJ[y].add(x); }
  };
  CELLS.forEach((ring, r) => ring.forEach((t, s) => {
    if (!(SECTORS[t] ??= []).includes(s)) SECTORS[t].push(s);
    link(key(t, s), key(ring[(s + 1) % 18], (s + 1) % 18));
    if (r + 1 < CELLS.length) link(key(t, s), key(CELLS[r + 1][s], s));
    if (r === 0) link(key(t, s), key(STILL, -1));
  }));
}
export const NODES = Object.keys(NADJ);

export const size = g => (g ? g.n + g.s : 0);
export const allied = (st, a, b) => a !== b && st.alliances.some(m => m.includes(a) && m.includes(b));
export const alliesOf = (st, f) => (st.alliances.find(m => m.includes(f)) || []).filter(x => x !== f);

export function tokensIn(st, t, f) {
  const r = { n: 0, s: 0 };
  for (const s of SECTORS[t]) { const g = st.board[key(t, s)]?.[f]; if (g) { r.n += g.n; r.s += g.s; } }
  return r;
}
export const occupants = (st, t) => st.order.filter(f => size(tokensIn(st, t, f)) > 0);
// The Masque only counts as incognito while somebody else is there.
export const incognito = (st, t) => {
  if (!st.opts.adv || t === STILL || st.hostile.includes(t)) return false;
  const o = occupants(st, t);
  return o.includes('masque') && o.length > 1;
};
export const present = (st, t) => {
  const o = occupants(st, t);
  return incognito(st, t) ? o.filter(f => f !== 'masque') : o;
};
export const holds = (st, f, t) => present(st, t).includes(f);

export function canEnter(st, f, t) {
  if (t === STILL) return true;
  const others = present(st, t).filter(x => x !== f);
  if (others.some(x => allied(st, f, x))) return false;
  return !(TERR[t].type === 'haven' && others.length >= 2);
}
export const exposed = (st, t) => (TERR[t].sheltered ? st.wallDown : TERR[t].type === 'open');

export const hasCity = (st, f) => ['C', 'T'].some(t => holds(st, f, t));
export const moveRange = (st, f) => (hasCity(st, f) ? 3 : f === 'warden' ? 2 : 1);

// Nodes a group may finish in. Territory changes cost 1; changing sector inside a territory is free;
// no step may enter or leave a sector in storm.
export function reach(st, f, from, range = moveRange(st, f)) {
  const a = unkey(from);
  if (a.s === st.storm) return new Set();
  const dist = { [from]: 0 }, buckets = [[from]];
  for (let d = 0; d <= range; d++) {
    const q = buckets[d] || [];
    for (let i = 0; i < q.length; i++) {
      const u = q[i]; if (dist[u] !== d) continue;
      const ut = unkey(u).t;
      for (const v of NADJ[u]) {
        const b = unkey(v);
        if (b.s === st.storm) continue;
        const nd = d + (b.t === ut ? 0 : 1);
        if (nd > range || (dist[v] ?? 99) <= nd) continue;
        if (b.t !== ut && b.t !== a.t && !canEnter(st, f, b.t)) continue;
        dist[v] = nd;
        nd === d ? q.push(v) : (buckets[nd] ??= []).push(v);
      }
    }
  }
  return new Set(Object.keys(dist).filter(k => unkey(k).t !== a.t));
}

export const WARDEN_RANGE = (() => {
  const r = new Set([DRIFT]);
  for (let i = 0; i < 2; i++) for (const t of [...r]) for (const u of TADJ[t]) r.add(u);
  return r;
})();

export function canLand(st, f, node, fromReserve = true) {
  const { t, s } = unkey(node);
  if (!canEnter(st, f, t)) return false;
  if (f === 'warden' && fromReserve) {
    if (!WARDEN_RANGE.has(t)) return false;
    if (s === st.storm) return !!st.opts.adv;
    return true;
  }
  return s !== st.storm;
}
export const halfRate = (st, f) => f === 'ferry' || allied(st, f, 'ferry');
export function shipCost(st, f, mode, t, count, veto = false) {
  if (mode === 'out') return Math.ceil(count / 2);
  if (f === 'warden' && mode === 'in') return 0;
  const full = count * (TERR[t].type === 'haven' ? 1 : 2);
  return halfRate(st, f) || veto ? Math.ceil(full / 2) : full;
}

// Forces of a and b in t able to reach one another: only a storm sector strictly between them separates them.
export function combatants(st, t, a, b) {
  const secs = f => SECTORS[t].filter(s => size(st.board[key(t, s)]?.[f]));
  const joined = (x, y) => {
    if (x === y) return true;
    const seen = new Set([x]), q = [x];
    while (q.length) {
      const u = q.pop();
      if (u === y) return true;
      if (u === st.storm && u !== x) continue;
      for (const v of NADJ[key(t, u)]) { const n = unkey(v); if (n.t === t && !seen.has(n.s)) { seen.add(n.s); q.push(n.s); } }
    }
    return false;
  };
  const A = secs(a), B = secs(b);
  return { [a]: A.filter(x => B.some(y => joined(x, y))), [b]: B.filter(y => A.some(x => joined(x, y))) };
}
export function battlesFor(st, f) {
  const out = [];
  for (const t of TIDS) {
    if (t === STILL) continue;
    const p = present(st, t);
    if (!p.includes(f)) continue;
    for (const g of p) if (g !== f && !allied(st, f, g) && combatants(st, t, f, g)[f].length) out.push({ t, opp: g });
  }
  return out;
}

// Every way to lose crews that matches a dialled strength exactly.
// starVal: 1 or 2. In the advanced game `paid` crews count in full and the rest count half.
export function lossOptions(force, dial, starVal, advanced, paid = 0) {
  const out = new Map();
  for (let s = 0; s <= force.s; s++) for (let n = 0; n <= force.n; n++) {
    if (!advanced) { if (s * starVal + n === dial) out.set(`${n},${s}`, { n, s }); continue; }
    if (n + s < paid) continue;
    for (let sp = Math.max(0, paid - n); sp <= Math.min(s, paid); sp++) {
      const np = paid - sp;
      if (sp * starVal + np + ((s - sp) * starVal + (n - np)) / 2 === dial) out.set(`${n},${s}`, { n, s });
    }
  }
  return [...out.values()];
}
export const maxDial = (force, starVal, advanced, paid) => {
  let best = 0;
  const top = force.n + force.s * starVal;
  for (let d = top; d >= 0; d -= advanced ? 0.5 : 1) if (lossOptions(force, d, starVal, advanced, paid).length) { best = d; break; }
  return best;
};

export function havensNeeded(st) { return (st.order.length === 2 ? 4 : 3) + (st.opts.longer ? 1 : 0); }
export const goals = st => (st.opts.wallCounts && st.opts.longer ? [...HAVENS, 'd'] : HAVENS);
export const teamOf = (st, f) => [f, ...alliesOf(st, f)];
export const havenCount = (st, team) => goals(st).filter(t => present(st, t).some(f => team.includes(f))).length;
export { FIDS };
