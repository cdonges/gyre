// Computer players. They receive only game.view(faction) - exactly what a person in that seat sees -
// and return a ranked list of answers. The engine accepts the first legal one.
import { TERR, TIDS, HAVENS, CARDS, LEADERS, FACTIONS, STILL, WALL, DRIFT, isUndertow } from '../shared/data.js';
import * as R from '../shared/rules.js';
const { key, unkey, size, tokensIn, present, allied, alliesOf } = R;
const kind = c => CARDS[c]?.kind;
const rnd = Math.random, pick = a => a[Math.floor(rnd() * a.length)];
const lv = l => LEADERS[l]?.v ?? 0;
const team = v => [v.you, ...alliesOf(v, v.you)];
const rivals = v => v.order.filter(f => !team(v).includes(f));
const enemiesIn = (v, t) => present(v, t).filter(f => f !== v.you && !allied(v, v.you, f));
const stars = (v, f) => (v.opts.adv && FACTIONS[f].stars ? 2 : 1);
const might = (v, t, f) => { const g = tokensIn(v, t, f); return g.n + g.s * stars(v, f); };

function winChance(v, mine, t) {
  const foes = enemiesIn(v, t); if (!foes.length) return 1;
  const armed = v.hand.some(c => ['blade', 'venom', 'lance'].includes(kind(c))) * 1.5 + v.hand.some(c => ['mail', 'antidote'].includes(kind(c))) * 1;
  return foes.reduce((p, f) => { const o = might(v, t, f) + (f === 'ledger' ? 2 : 0.8); return p / (1 + Math.exp(-(mine + armed - 1 - o) / 2.2)); }, 1);
}
function worth(v, t) {
  if (!R.goals(v).includes(t)) return 0;
  const me = team(v), need = R.havensNeeded(v), have = R.havenCount(v, me);
  let w = TERR[t].city ? 14 : 11;
  if (v.opts.flow && ['C', 'T', 'F'].includes(t)) w += 2;
  const mine = present(v, t).some(f => me.includes(f));
  if (!mine && have + 1 >= need) w += 45; else if (!mine && have + 2 >= need) w += 6;
  // Dislodge anyone who is winning or one haven away.
  for (const f of enemiesIn(v, t)) { const c = R.havenCount(v, R.teamOf(v, f)); if (c >= need) w += 60; else if (c === need - 1) w += 20; }
  // Do not leave an empty haven for a rival who still has to move and could win with it.
  if (!present(v, t).length) {
    const later = v.turnOrder.slice(v.turnOrder.indexOf(v.you) + 1).filter(f => !me.includes(f));
    const threat = Math.max(0, ...later.map(f => R.havenCount(v, R.teamOf(v, f)) + 2 - need));
    w += threat * 10;
  }
  return w;
}
function placeScore(v, node, n) {
  const { t, s } = unkey(node), had = might(v, t, v.you), p = winChance(v, had + n, t);
  let val = 0;
  const w = worth(v, t);
  if (w) { const held = present(v, t).includes(v.you); val += held ? Math.min(4, n * 0.8) * (had < 5 ? 1 : 0.2) : w; if (!held && !enemiesIn(v, t).length && n < 3) val -= 4; }
  const pool = v.pools[t];
  if (pool && TERR[t].bloom[0] === s) {
    const already = size(v.board[node]?.[v.you]) * (R.hasCity(v, v.you) ? 3 : 2);
    val += Math.max(0, Math.min(pool - already, n * (R.hasCity(v, v.you) ? 3 : 2))) * 1.1;
  }
  const risk = R.exposed(v, t) && ((s - v.storm + 18) % 18) <= 6 && ((s - v.storm + 18) % 18) > 0 ? 0.35 : TERR[t].type === 'open' ? 0.1 : 0;
  return val * p - (1 - p) * n * 0.9 - n * risk;
}

// ---------- battle plans: play every option against a sample of what the opponent might do ----------
const WEAPONS = ['blade', 'venom', 'lance'], GUARDS = ['mail', 'antidote'];
const leadersOf = (v, f, t) => Object.keys(LEADERS).filter(l => LEADERS[l].f === f && !v.dead.includes(l) && (!v.used[l] || v.used[l] === t));
const kills = (w, d) => w === 'lance' || (w === 'blade' && d !== 'mail') || (w === 'venom' && d !== 'antidote');
// Chance that a rival has one of my leaders in their pay. They tend to keep the strongest they drew. My own four draws are ruled out.
const betrayal = (v, l, f) => (v.loyal.includes(l) ? 0 : LEADERS[l].f === f ? 1 : (f === 'ledger' ? 0.8 : 0.12 + 0.07 * lv(l)) * 4 / (5 * v.order.length - 4));
function guesses(v, a, n) {
  const known = v.battle?.open?.f === a.opp ? v.battle.open.plan : null, el = v.battle?.seen?.f === a.opp ? v.battle.seen : null, cue = v.battle?.voice?.f === a.opp ? v.battle.voice : null;
  const gone = new Set([...v.hand, ...v.discard]), pool = CARDS.filter(c => !gone.has(c.id)).map(c => c.kind), heads = leadersOf(v, a.opp, a.t).sort((x, y) => lv(y) - lv(x));
  const top = a.oppForce.n + a.oppForce.s * stars(v, a.opp), out = [];
  // Cards they won with last time and kept.
  const lb = v.lastBattle, kept = lb && lb.winner === a.opp ? [lb.plans[a.opp].weapon, lb.plans[a.opp].defense].filter(c => c != null && !gone.has(c)).map(kind) : [];
  if (known) return [{ leader: known.leader, stand: known.understudy != null, w: kind(known.weapon), d: kind(known.defense), dial: known.dial, conj: known.conj }];
  for (let i = 0; i < n; i++) {
    const hand = [...kept, ...Array.from({ length: Math.max(0, (a.opp === 'ledger' ? 5 : 3) - kept.length) }, () => pick(pool))], g = { stand: false, conj: false };
    const choose = (list, slot) => {
      if (el?.el === slot) return kind(el.value);
      let c = hand.filter(k => list.includes(k)); if (cue && !cue.play) c = c.filter(k => k !== cue.what); if (cue?.play && list.includes(cue.what) && hand.includes(cue.what)) return cue.what;
      return c.length && rnd() < 0.92 ? pick(c) : undefined;
    };
    g.w = choose(WEAPONS, 'weapon'); g.d = choose(GUARDS, 'defense'); if (g.w === 'lance' && g.d === 'mail') g.d = undefined;
    if (el?.el === 'leader') { g.leader = LEADERS[el.value] ? el.value : null; g.stand = !g.leader && el.value != null; } else { const r = rnd(); g.leader = heads[r < 0.6 ? 0 : r < 0.8 ? Math.min(1, heads.length - 1) : Math.floor(rnd() * heads.length)] ?? null; if (hand.includes('understudy') && rnd() < 0.3) { g.leader = null; g.stand = true; } }
    if (!g.leader && !g.stand) g.w = g.d = undefined;
    const most = a.advanced ? top * (0.5 + 0.5 * Math.min(1, rnd() * 1.6)) : top, share = rnd() < 0.3 ? 1 : 0.35 + rnd() * 0.65;
    g.dial = el?.el === 'dial' ? el.value : a.advanced ? Math.round(most * share * 2) / 2 : Math.round(most * share); out.push(g);
  }
  return out;
}
// The rival whose win this turn would be the Masque's too, because it was foretold.
const oracle = v => (v.prophecy?.turn === v.turn && !team(v).includes(v.prophecy.f) ? v.prophecy.f : null);
// What winning or losing here is worth, in lumen.
function stake(v, t, opp) {
  const need = R.havensNeeded(v), me = team(v), foe = R.teamOf(v, opp), goal = R.goals(v).includes(t);
  if (!goal) return { win: 2 + (v.pools[t] ? Math.min(8, v.pools[t]) : 0), lose: 0 };
  const mine = R.havenCount(v, me), theirs = R.havenCount(v, foe), base = TERR[t].city ? 13 : 11;
  if (foe.includes(oracle(v))) return { win: mine >= need ? base + 60 : 0, lose: theirs >= need ? 70 : theirs === need - 1 ? 8 : 0 };
  return { win: base + (mine >= need ? 60 : mine === need - 1 ? 6 : 0), lose: theirs >= need ? -60 : theirs === need - 1 ? -6 : 0 };
}
function plan(v, a) {
  const L = a.lock, S = guesses(v, a, 90), { win, lose } = stake(v, a.t, a.opp), all = size(a.force), top = a.force.n + a.force.s * a.starVal, out = [];
  const cardCost = c => (c == null ? 0 : ({ curio: -1.5, understudy: 1.5 }[kind(c)] ?? 2.5));
  // The cheapest way to reach each number.
  const dials = [];
  if (L?.el === 'dial') dials.push({ dial: L.value, lumen: L.lumen || 0 });
  else for (let x = 0; x <= top; x += a.advanced ? 0.5 : 1) {
    let best = null;
    for (let paid = 0; paid <= (a.advanced ? Math.min(a.funds, all) : 0); paid++) { const o = R.lossOptions(a.force, x, a.starVal, a.advanced, paid); if (!o.length) continue; const q = { dial: x, lumen: paid, lost: Math.min(...o.map(g => g.n + g.s * 1.8)) }; if (!best || q.lost * 1.1 + paid * 0.8 < best.lost * 1.1 + best.lumen * 0.8) best = q; }
    if (best) dials.push(best);
  }
  // Winning with nobody left standing takes the ground from them, but does not hold it.
  for (const x of dials) { const o = R.lossOptions(a.force, x.dial, a.starVal, a.advanced, x.lumen); x.lost ??= Math.min(all, x.dial); x.win = o.some(g => size(g) < all) ? win : 1.5; }
  const who = [...a.leaders.map(l => ({ leader: l })), ...a.understudies.map(u => ({ understudy: u }))]; if (!who.length) who.push({});
  const crew = all * 1.1;
  for (const p of who) {
    if (L?.el === 'leader' && (p.leader ?? p.understudy ?? null) !== L.value) continue;
    const led = p.leader || p.understudy != null, conj = !!(a.conj && led), mine = lv(p.leader) + (conj ? 2 : 0), risk = p.leader && !conj ? betrayal(v, p.leader, a.opp) : 0;
    const own = led ? 1 : 0, seenPair = new Set();
    for (const w of own ? [...a.weapons, null] : [null]) for (const d of own ? [...a.defenses, null] : [null]) {
      if (w != null && w === d) continue;
      if ((L?.el === 'weapon' && w !== L.value) || (L?.el === 'defense' && d !== L.value)) continue;
      const kw = kind(w), kd = kind(d), tag = `${kw},${kd}`; if (seenPair.has(tag) && !L) continue; seenPair.add(tag);
      const cards = cardCost(w) + cardCost(d) + cardCost(p.understudy), sc = dials.map(() => 0), stay = (kw === 'curio' ? -1.5 : 0) + (kd === 'curio' ? -1.5 : 0) + (p.understudy != null ? 1.5 : 0);
      const lostLead = p.leader ? 1.5 + lv(p.leader) * 1.1 : 0, beaten = lose - crew - cards;
      for (const g of S) {
        if (g.leader && !g.conj && v.turncoats.includes(g.leader)) { for (let i = 0; i < sc.length; i++) sc[i] += win + lv(g.leader) * 1.4 + 2; continue; }
        const boom = (kw === 'lance' || g.w === 'lance') && (kd === 'mail' || g.d === 'mail');
        if (boom) { for (let i = 0; i < sc.length; i++) sc[i] += -crew - cards - lostLead + (g.leader ? lv(g.leader) * 0.4 : 0) - dials[i].lumen * 0.8; continue; }
        const iDie = own && kills(g.w, kd), theyDie = (g.leader || g.stand) && kills(kw, g.d), bounty = (iDie && p.leader ? lv(p.leader) : 0) + (theyDie && g.leader ? lv(g.leader) : 0);
        const need = g.dial + (theyDie ? 0 : lv(g.leader) + (g.conj ? 2 : 0)) - (iDie ? 0 : mine);
        const dead = iDie ? lostLead : 0, hurt = theyDie && g.leader ? lv(g.leader) * 0.4 : 0;
        for (let i = 0; i < sc.length; i++) { const x = dials[i]; sc[i] += (a.agg ? x.dial >= need : x.dial > need) ? x.win + bounty * 0.9 - x.lost * 1.1 - stay - dead + hurt - x.lumen * 0.8 : beaten - dead + hurt - bounty * 0.4 - x.lumen * 0.8; }
      }
      for (let i = 0; i < sc.length; i++) { const e = sc[i] / S.length; out.push({ sc: e * (1 - risk) + risk * (beaten - lostLead - lv(p.leader)) + rnd() * 0.8, x: { ...p, dial: dials[i].dial, lumen: dials[i].lumen, weapon: w, defense: d, conj } }); }
    }
  }
  return out.sort((m, n) => n.sc - m.sc).map(q => q.x);
}

// ---------- movement: imagine the chart after each option and judge the whole position ----------
const STEPS = Object.fromEntries(TIDS.map(t => { const d = { [t]: 0 }, q = [t]; while (q.length) { const x = q.shift(); for (const y of R.TADJ[x]) if (d[y] == null) { d[y] = d[x] + 1; q.push(y); } } return [t, d]; }));
const shift = (v, from, to, g) => {
  const b = { ...v.board }, f = v.you, add = (k, m) => { const c = { ...b[k] }, x = c[f] || { n: 0, s: 0 }, y = { n: x.n + m * g.n, s: x.s + m * g.s }; if (size(y)) c[f] = y; else delete c[f]; b[k] = c; };
  if (from) add(from, -1); add(to, 1); return { ...v, board: b };
};
// Rough fighting strength a faction brings besides its crews.
function edge(v, f, t) {
  const best = leadersOf(v, f, t).reduce((m, l) => Math.max(m, lv(l)), 0);
  if (f !== v.you) return best * 0.6 + (f === 'ledger' ? 3 : 2);
  const w = v.hand.some(c => WEAPONS.includes(kind(c))), d = GUARDS.filter(k => v.hand.some(c => kind(c) === k)).length;
  return best * 0.6 + (w ? 2 : 0) + d * 1.3 + (f === 'seer' || f === 'masque' ? 1 : 0);
}
function context(v) {
  const E = {}, trust = {}; for (const f of v.order) { E[f] = edge(v, f, null); const ls = leadersOf(v, f, null); trust[f] = ls.length ? v.turncoats.filter(l => ls.includes(l)).reduce((s, l) => s + (lv(l) >= 4 ? 0.4 : 0.15), 0) : 0; }
  const later = v.turnOrder.slice(v.turnOrder.indexOf(v.you) + 1).filter(f => !team(v).includes(f)), seen = new Set(), teams = [];
  for (const f of v.order) if (!seen.has(f)) { const m = R.teamOf(v, f); m.forEach(x => seen.add(x)); teams.push(m); }
  return { oracle: oracle(v), E, trust, later, teams, mine: team(v), teamOf: Object.fromEntries(teams.flatMap((m, i) => m.map(x => [x, i]))), need: R.havensNeeded(v), goals: R.goals(v) };
}
const muscle = (v, f, m) => (v.opts.advanced ? m * 0.5 + Math.min(m, f === v.you ? v.lumen : 4) * 0.4 : m);
const WHERE = Object.fromEntries(R.NODES.map(k => [k, unkey(k)])), NOBODY = {};
// The same answers as R.present and might, worked out once for the whole chart because judge() runs thousands of times a turn.
function survey(v) {
  const at = {}, here = {};
  for (const k in v.board) { const o = v.board[k], x = at[WHERE[k].t] ??= {}; for (const f in o) x[f] = (x[f] || 0) + o[f].n + o[f].s * stars(v, f); }
  for (const t in at) { const l = Object.keys(at[t]).filter(f => at[t][f] > 0); here[t] = l.length > 1 && l.includes('masque') && v.opts.adv && t !== STILL && !v.hostile.includes(t) ? l.filter(f => f !== 'masque') : l; }
  return { might: (t, f) => (at[t] || NOBODY)[f] || 0, here: t => here[t] || [] };
}
function beats(v, c, z, a, b, t) {
  const p = 1 / (1 + Math.exp(-(muscle(v, a, z.might(t, a)) + c.E[a] - muscle(v, b, z.might(t, b)) - c.E[b]) / 2.6));
  return a === v.you ? p + (1 - p) * Math.min(0.7, c.trust[b]) : b === v.you ? p * (1 - Math.min(0.7, c.trust[a])) : p;
}
function judge(v, c) {
  const f = v.you, z = survey(v), hold = {}, city = z.here('C').includes(f) || z.here('T').includes(f), foesIn = t => z.here(t).filter(x => !c.mine.includes(x)); let sc = 0;
  const pal = (x, y) => c.teamOf[x] === c.teamOf[y];
  for (const t of c.goals) {
    const occ = z.here(t), o = hold[t] = {}; for (const x of occ) { o[x] = 1; for (const y of occ) if (!pal(x, y)) o[x] *= beats(v, c, z, x, y, t); }
    if (o[f] != null) {
      const m = muscle(v, f, z.might(t, f)) + c.E[f]; let keep = 1;
      if (occ.length < 2) for (const g of c.later) keep *= 1 - 0.16 / (1 + Math.exp((m - c.E[g] - 5) / 2.6));
      o[f] *= keep; sc += o[f] * (10 + (TERR[t].city ? 2 : 0) + (v.opts.flow && 'CTF'.includes(t) ? 1.5 : 0));
    }
    for (const x of occ) if (!c.mine.includes(x)) sc -= 2.5 * o[x]; else if (x !== f) sc += 4 * o[x];
  }
  for (const m of c.teams) {
    let d = [1]; for (const t of c.goals) { let p = 0; for (const x of m) p += hold[t][x] || 0; if (!p) continue; p = Math.min(1, p); const n = Array(d.length + 1).fill(0); d.forEach((q, i) => { n[i] += q * (1 - p); n[i + 1] += q * p; }); d = n; }
    let now = 0, near = d[c.need - 1] || 0; for (let k = c.need; k < d.length; k++) now += d[k];
    if (m.includes(f)) sc += now * 85 + near * 7; else if (m.includes(c.oracle)) sc += now * 80 + near * 8; else sc -= now * 75 + near * (m.some(x => c.later.includes(x)) ? 22 : 7);
  }
  const rate = city ? 3 : 2;
  for (const k in v.board) {
    const g = v.board[k][f]; if (!g) continue;
    const { t, s } = WHERE[k], n = size(g), foes = t === STILL ? [] : foesIn(t); let p = 1, they = 0; for (const x of foes) { p *= beats(v, c, z, f, x, t); they += z.might(t, x); }
    if (foes.length) sc -= (1 - p) * n * 1.1 + p * Math.min(n, they * 0.6) * 0.7;
    if (v.pools[t] && TERR[t].bloom[0] === s) sc += Math.min(v.pools[t], n * rate) * 0.95 * p;
    if (R.exposed(v, t)) { const ahead = (s - v.storm + 18) % 18; sc -= n * (ahead > 0 && ahead <= 6 ? 0.45 : 0.12) * (f === 'warden' && v.opts.adv ? 0.5 : 1); }
    if (!c.goals.includes(t) && !v.pools[t]) { let near = 9; for (const h of c.goals) if (STEPS[t][h] < near && (n > 4 || !foesIn(h).length)) near = STEPS[t][h]; sc += Math.min(n, 6) * 0.35 / near; }
  }
  return sc;
}
const counts = (total, foes) => [...new Set([1, 2, 3, 4, 5, 6, 8, 10, foes + 2, foes + 5, total])].filter(n => n >= 1 && n <= total);
const useful = (v, c, t) => c.goals.includes(t) || v.pools[t] || t === STILL;
const foesAt = (v, t) => Math.round(enemiesIn(v, t).reduce((s, g) => s + might(v, t, g), 0));
function split(v, g, n, hard) { const s = Math.min(g.s, hard ? n : Math.max(0, n - g.n)); return { n: n - s, s }; }
// `quick` looks at fewer group sizes, for judging what could follow a landing.
function moves(v, c, wind, quick) {
  const f = v.you, out = [];
  for (const from of Object.keys(v.board)) {
    const g = v.board[from][f]; if (!g) continue; const all = size(g), been = new Set();
    for (const to of R.reach(v, f, from)) {
      const t = unkey(to).t; if (!useful(v, c, t)) { if (all < 3 || been.has(t)) continue; been.add(t); }
      if (v.pools[t] && !c.goals.includes(t) && TERR[t].bloom[0] !== unkey(to).s) continue;
      const foes = foesAt(v, t), ns = quick ? [all, all - 2] : useful(v, c, t) ? new Set([all, all - 1, all - 2, all - 4, Math.ceil(all / 2), 2, foes + 4]) : [all, all - 2];
      for (const n of ns) { if (n < 1 || n > all) continue; const h = split(v, g, n, foes > 0); out.push({ x: { a: 'move', from, to, ...h, wind }, v: shift(v, from, to, h) }); }
    }
  }
  for (const m of out) m.sc = judge(m.v, c); return out.sort((p, q) => q.sc - p.sc);
}
function ships(v, a, c) {
  const f = v.you, rs = v.reserves[f], total = size(rs), out = [], price = v.lumen > 16 ? 0.45 : v.lumen > 9 ? 0.6 : 0.75;
  const nodes = R.NODES.filter(k => R.canLand(v, f, k) && unkey(k).s !== v.storm);
  for (const to of nodes) {
    const t = unkey(to).t; if (!total || (!useful(v, c, t) && f !== 'warden')) continue; if (v.pools[t] && !c.goals.includes(t) && TERR[t].bloom[0] !== unkey(to).s) continue;
    const foes = foesAt(v, t);
    for (const n of counts(total, foes)) { const cost = R.shipCost(v, f, 'in', t, n); if (cost > a.funds) continue; const h = split(v, rs, n, foes > 0); out.push({ x: { a: 'ship', mode: 'in', to, ...h }, v: shift(v, null, to, h), fee: cost * price + n * 0.12 }); }
  }
  if (a.guild) for (const from of Object.keys(v.board)) {
    const g = v.board[from][f]; if (!g) continue;
    for (const to of R.NODES) { const t = unkey(to).t; if (t === unkey(from).t || t === STILL || !useful(v, c, t) || !R.canLand(v, f, to, false)) continue; if (v.pools[t] && !c.goals.includes(t) && TERR[t].bloom[0] !== unkey(to).s) continue;
      for (const n of new Set([size(g), size(g) - 1, size(g) - 3])) { if (n < 1) continue; const cost = R.shipCost(v, f, 'cross', t, n); if (cost > a.funds) continue; const h = split(v, g, n, false); out.push({ x: { a: 'ship', mode: 'cross', from, to, ...h }, v: shift(v, from, to, h), fee: cost * price }); } }
  }
  for (const s of out) s.sc = judge(s.v, c) - s.fee; return out.sort((p, q) => q.sc - p.sc);
}
function turn(v, a) {
  const c = context(v), here = judge(v, c), l = a.leaders.filter(x => x.cost <= a.reviveFunds).sort((x, y) => y.cost - x.cost)[0], end = l ? [{ a: 'end', leader: l.id }, { a: 'end' }] : [{ a: 'end' }];
  const free = !a.moved ? moves(v, c, false) : a.wind ? moves(v, c, true) : [], best = free[0]?.sc ?? -1e9;
  if (!a.shipped) {
    // Judge each landing together with the best move that could follow it.
    const seen = new Set(), S = ships(v, a, c).filter(s => { const k = `${s.x.from || ''}>${s.x.to}`, n = [...seen].filter(z => z.startsWith(k + '#')).length; if (n >= 2) return false; seen.add(`${k}#${n}`); return true; }).slice(0, 7);
    for (const s of S) if (!a.moved) s.sc = Math.max(s.sc, (moves(s.v, c, false, true)[0]?.sc ?? -1e9) - s.fee);
    S.sort((p, q) => q.sc - p.sc); if (S[0] && S[0].sc > Math.max(here, best) + 0.5) return [...S.slice(0, 3).map(s => s.x), ...end];
  }
  return best > here + (a.moved ? 8 : 0.3) ? [...free.slice(0, 3).map(m => m.x), ...end] : end;
}

function cardValue(v, c) {
  if (c == null) return 3.2 + (v.hand.length < 2 ? 1.5 : 0);
  const k = kind(c), dup = v.hand.filter(x => kind(x) === k).length;
  return ({ blade: 5, venom: 5, lance: 5, mail: 5, antidote: 5, understudy: 3, curio: 0, question: 1.5, barometer: 2.5, wind: 3, breath: 4, charge: 2, veto: 5 })[k] - dup * 1.5;
}

export function answers(v) {
  const a = v.ask, f = v.you;
  switch (a.kind) {
    case 'prophecy': {
      // Weighted by who tends to win, and when: games with fewer players end sooner. The Union's win at the very end cannot be foretold.
      const odds = { ledger: 6, ferry: 4, mint: 3, seer: 2, warden: 2 }, n = a.others.length;
      const when = n < 3 ? [1, 2, 2, 2, 3] : n < 4 ? [1, 2, 2, 3, 3, 4] : [2, 3, 3, 4, 4, 5];
      return [{ f: pick(a.others.flatMap(x => Array(odds[x]).fill(x))), turn: pick(when) }];
    }
    case 'turncoat': return [{ leader: [...a.rivals].sort((x, y) => lv(y) - lv(x))[0] }];
    case 'place': { const at = t => a.nodes.find(k => unkey(k).t === t); return [{ groups: [{ at: at('R'), n: 5 - Math.min(2, a.stars), s: Math.min(2, a.stars) }, { at: at('b'), n: 5 - (a.stars > 2 ? 1 : 0), s: a.stars > 2 ? 1 : 0 }] }]; }
    case 'infiltrate': return [{ at: pick([key('H', 6), key('R', 2), key(STILL, -1)]) }];
    case 'dial': return [{ n: a.lo + Math.floor(rnd() * (a.hi - a.lo + 1)) }];
    case 'barometer': {
      let best = 0, bn = null;
      for (let n = 0; n <= 10; n++) { let sc = 0; for (let i = 1; i <= n; i++) { const s = (v.storm + i) % 18; for (const t of TIDS) { if (!R.SECTORS[t].includes(s) || !R.exposed(v, t)) continue; const g = v.board[key(t, s)] || {}; for (const x in g) sc += size(g[x]) * (x === f ? -1.6 : team(v).includes(x) ? -1.2 : 0.8); } } if (sc > best + 2) { best = sc; bn = n; } }
      return [{ n: bn }];
    }
    case 'charge': { const bal = ['C', 'T'].reduce((s, t) => s + v.order.reduce((q, x) => q + size(tokensIn(v, t, x)) * (team(v).includes(x) ? -1 : 1), 0), 0); return [{ use: bal >= 8 && !size(tokensIn(v, WALL, f)) }]; }
    case 'tow': { const best = TIDS.filter(t => TERR[t].type === 'open').map(t => ({ t, sc: rivals(v).reduce((s, x) => s + size(tokensIn(v, t, x)), 0) + (size(tokensIn(v, t, f)) ? 1 : 0) })).sort((x, y) => y.sc - x.sc)[0]; return [{ t: best.sc > 0 ? best.t : null }]; }
    case 'ride': {
      const n = size(a.have), c = a.dests.map(to => ({ to, sc: placeScore(v, to, n) })).sort((x, y) => y.sc - x.sc)[0];
      return c?.sc > 2 ? [{ to: c.to, ...a.have }, { to: null }] : [{ to: null }];
    }
    case 'parley': return [{}];
    case 'bid': {
      if (a.card === null && f === 'seer') { /* foresight was cancelled: bid blind */ }
      let lim = cardValue(v, a.card) + Math.max(0, v.lumen - 10) * 0.25 - Math.max(0, v.hand.length - 2) * 1 + (f === 'ledger' ? 2 : f === 'mint' ? 1 : 0) + rnd() * 1.6 - 0.8;
      if (v.turn > 1 && v.lumen < 6 && v.hand.length >= 2) lim -= 2;
      return a.min <= Math.min(lim, a.max) ? [{ bid: a.min }, { bid: null }] : [{ bid: null }];
    }
    case 'revive': {
      const s = Math.min(1, a.have.s), tot = Math.min(3, size(a.have)), rich = v.lumen > 9 ? 2 : v.lumen > 6 ? 1 : 0, c = Math.min(tot, a.free + rich);
      return [{ s: Math.min(s, c), n: Math.min(a.have.n, c - Math.min(s, c)) }, { n: Math.min(a.have.n, a.free, 3), s: 0 }, { n: 0, s: 0 }];
    }
    case 'unmask': return [{ terrs: a.terrs.filter(t => { const m = might(v, t, f), o = present(v, t).filter(x => x !== f).reduce((s, x) => s + might(v, t, x), 0); return HAVENS.includes(t) && !present(v, t).some(x => allied(v, f, x)) && m > o + 1; }) }, { terrs: [] }];
    case 'incognito': { const foes = R.occupants(v, a.t).filter(x => x !== f); if (foes.some(x => allied(v, f, x))) return [{ hide: true }]; return [{ hide: !(HAVENS.includes(a.t) && might(v, a.t, f) > foes.reduce((s, x) => s + might(v, a.t, x), 0) + 1) }]; }
    case 'cutin': { const rest = v.turnOrder.indexOf(a.before); return [{ now: false && rest === 0 }]; }
    case 'tagalong': return [{ go: true }];
    case 'embargo': { const t = unkey(a.to).t; const hot = rivals(v).includes(a.f) && HAVENS.includes(t) && R.havenCount(v, R.teamOf(v, a.f)) + 1 >= v.needed; return [{ card: hot ? a.cards[0] : null }]; }
    case 'turn': return turn(v, a);
    case 'pick': return [...a.battles].sort((x, y) => winChance(v, might(v, y.t, f), y.t) - winChance(v, might(v, x.t, f), x.t)).map(b => ({ t: b.t, opp: b.opp }));
    case 'cue': {
      const side = v.battle.agg === a.target ? v.battle.def : v.battle.agg;
      if (side !== f && !allied(v, side, f)) return [{ what: null }];
      const my = k => v.hand.some(c => kind(c) === k);
      if (my('blade')) return [{ what: 'mail', play: false }]; if (my('venom')) return [{ what: 'antidote', play: false }];
      if (my('mail')) return [{ what: 'venom', play: false }]; return [{ what: rnd() < 0.5 ? 'venom' : 'blade', play: false }];
    }
    case 'foresee': { const w = v.hand.some(c => ['blade', 'venom'].includes(kind(c))), d = v.hand.filter(c => ['mail', 'antidote'].includes(kind(c))).length; return [{ el: w && d < 2 ? 'defense' : d ? 'weapon' : 'dial' }]; }
    case 'commit': {
      const ps = plan(v, { ...a, lock: null, conj: false });
      return ps.map(p => (a.el === 'leader' ? { value: p.leader ?? p.understudy ?? null } : a.el === 'dial' ? { value: p.dial, lumen: p.lumen } : { value: p[a.el] ?? null })).concat([{ value: null }]);
    }
    case 'plan': return plan(v, a);
    case 'treachery': return [{ call: !(oracle(v) && R.teamOf(v, a.against).includes(oracle(v)) && stake(v, v.battle.t, a.against).lose > 0) }];
    case 'spoils': { const best = a.losses.map((l, i) => ({ i, sc: size(l) + l.s * 1.5 })).sort((x, y) => x.sc - y.sc)[0]; return [{ loss: best?.i ?? 0, discard: a.cards.filter(c => kind(c) === 'curio') }]; }
    case 'capture': return [{ take: true }];
    case 'hostage': return [{ kill: lv(a.leader) <= 2 || rnd() < 0.3 }];
    case 'answer': return [{ yes: null }];
    case 'veto': {
      const foe = !team(v).includes(a.owner), b = v.battle, mine = b && [b.agg, b.def].some(x => x === f);
      const hot = { stars: mine, conj: mine, capture: foe && a.detail !== 0 && mine, cue: mine, 'foresight-battle': mine, undertow: foe, undertow2: false, freecard: rnd() < 0.15, 'ferry-order': false, curio: true }[a.power];
      return [{ card: foe && hot && rnd() < 0.6 ? a.cards[0] : null }];
    }
  }
  return [{}];
}

// Out-of-turn actions: alliances, deals and recovery cards. Returns one operation or null.
export function operation(v) {
  const f = v.you, held = k => v.hand.find(c => kind(c) === k);
  const deal = v.deals.find(d => d.to === f && d.state === 'open');
  if (deal) return { op: 'answerdeal', id: deal.id, yes: false };
  if (v.parley && v.ask?.kind === 'parley') {
    const mine = alliesOf(v, f), strength = x => R.havenCount(v, [x]) * 3 + (20 - v.reserves[x].n - v.tanks[x].n) * 0.2;
    const offer = v.parley.proposals.find(p => p.members.includes(f) && !p.yes.includes(f));
    if (offer) {
      const big = offer.members.length > Math.max(2, Math.floor(v.order.length / 2));
      const strong = v.turn >= 4 && R.havenCount(v, offer.members) >= v.needed;
      return !big && (strong || (!mine.length && offer.members.length <= 3)) ? { op: 'accept', id: offer.id } : { op: 'decline', id: offer.id };
    }
    if (!mine.length && v.order.length > 2 && !v.parley.asked.includes(f)) {
      const free = v.order.filter(x => x !== f && !alliesOf(v, x).length).sort((x, y) => strength(y) - strength(x));
      if (free.length) return { op: 'propose', members: [free[0]] };
    }
    return null;
  }
  if (held('breath') !== undefined && v.phase !== 'battle' && v.ask) {
    const l = v.dead.filter(x => LEADERS[x].f === f).sort((x, y) => lv(y) - lv(x)), t = v.tanks[f];
    if (l.length >= 3 && lv(l[0]) >= 5) return { op: 'breath', leader: l[0] };
    if (size(t) >= 5) { const s = Math.min(t.s, 5); return { op: 'breath', s, n: 5 - s }; }
  }
  if (v.opts.special && f === 'mint' && held('veto') !== undefined && size(v.tanks[f]) >= 6 && v.ask && v.phase !== 'battle') { const s = Math.min(3, v.tanks[f].s); return { op: 'special', card: held('veto'), s, n: 3 - s }; }
  if (held('question') !== undefined && v.battle && v.ask?.kind === 'plan' && v.ask.leaders.length) {
    const top = [...v.ask.leaders].sort((x, y) => lv(y) - lv(x))[0];
    if (LEADERS[top].f === f && !v.loyal.includes(top)) return { op: 'question', to: v.ask.opp, q: { type: 'turncoat', leader: top } };
  }
  const ally = alliesOf(v, f)[0];
  if (ally && f === 'mint' && v.lumen > 12 && !(v.pledges[ally] > 0)) return { op: 'pledge', to: ally, amt: 5 };
  return null;
}

// Play one step for a computer seat. Returns true if anything happened.
export function step(game, f) {
  let v = game.view(f);
  const o = operation(v);
  if (o) try { game.op(f, o); return true; } catch { /* not allowed right now */ }
  v = game.view(f);
  if (!v.ask) return false;
  let err;
  for (const x of answers(v)) try { game.submit(f, x); return true; } catch (e) { if (e.constructor.name !== 'RuleError') throw e; err = e; }
  throw new Error(`AI ${f} stuck on ${v.ask.kind}: ${err?.message} ${JSON.stringify(v.ask)}`);
}
