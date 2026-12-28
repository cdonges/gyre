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

function turn(v, a) {
  const f = v.you, out = [];
  const end = () => { const l = a.leaders.filter(x => x.cost <= a.reviveFunds).sort((x, y) => y.cost - x.cost)[0]; return l ? [{ a: 'end', leader: l.id }, { a: 'end' }] : [{ a: 'end' }]; };
  if (!a.shipped) {
    const rs = v.reserves[f], total = size(rs), c = [];
    const nodes = R.NODES.filter(k => R.canLand(v, f, k) && unkey(k).s !== v.storm && k !== '__');
    if (total) for (const to of nodes) {
      const { t } = unkey(to); if (t !== STILL && !worth(v, t) && !v.pools[t]) continue;
      const foes = enemiesIn(v, t).reduce((s, g) => s + might(v, t, g), 0);
      for (const n of new Set([2, 3, 4, 6, 8, 10, foes + 3, foes + 6, total])) {
        if (n < 1 || n > total) continue;
        const cost = R.shipCost(v, f, 'in', t, n); if (cost > a.funds) continue;
        const s = Math.min(rs.s, foes || worth(v, t) > 30 ? rs.s : 0, n), m = n + s * (stars(v, f) - 1);
        c.push({ x: { a: 'ship', mode: 'in', to, n: n - s, s }, sc: placeScore(v, to, m) - cost * (v.lumen > 14 ? 0.55 : 0.85) - n * 0.12 });
      }
    }
    if (a.guild) for (const from of Object.keys(v.board)) {
      const g = v.board[from][f], ft = unkey(from).t; if (!g || worth(v, ft) || v.pools[ft]) continue;
      for (const to of nodes) { const t = unkey(to).t; if (t === ft || !(worth(v, t) || v.pools[t]) || !R.canLand(v, f, to, false)) continue; const cost = R.shipCost(v, f, 'cross', t, size(g)); if (cost <= a.funds) c.push({ x: { a: 'ship', mode: 'cross', from, to, ...g }, sc: placeScore(v, to, size(g)) - cost * 0.7 }); }
    }
    c.sort((p, q) => q.sc - p.sc);
    if (c[0]?.sc > 1.5) out.push(...c.slice(0, 3).map(q => q.x));
  }
  if (!a.moved || a.wind) {
    const c = [];
    for (const from of Object.keys(v.board)) {
      const g = v.board[from][f]; if (!g) continue;
      const { t: ft } = unkey(from), guard = worth(v, ft);
      const dests = R.reach(v, f, from);
      for (const to of dests) for (const n of new Set([size(g), size(g) - 3, size(g) - 5, 2, 4])) {
        if (n < 1 || n > size(g)) continue;
        const t = unkey(to).t; if (!worth(v, t) && !v.pools[t] && t !== STILL && !(R.exposed(v, ft) && !R.exposed(v, t))) continue;
        const left = size(g) - n;
        let sc = placeScore(v, to, n);
        if (guard) sc -= left === 0 ? guard : left < 3 ? 5 - left : 0;
        const pool = v.pools[ft] && TERR[ft].bloom[0] === unkey(from).s ? v.pools[ft] : 0;
        if (pool) { const r = R.hasCity(v, f) ? 3 : 2; sc -= Math.min(pool, size(g) * r) - Math.min(pool, left * r); }
        if (R.exposed(v, ft) && !R.exposed(v, t)) sc += n * 0.4;
        const s = Math.min(g.s, n); c.push({ x: { a: 'move', from, to, n: n - s, s, wind: a.moved }, sc });
      }
    }
    c.sort((p, q) => q.sc - p.sc);
    if (c[0]?.sc > (a.moved ? 8 : 0.6)) out.push(...c.slice(0, 3).map(q => q.x));
  }
  return [...out, ...end()];
}

function plan(v, a, whole) {
  const L = a.lock, out = [], seen = v.battle?.open?.plan, el = v.battle?.seen?.f === a.opp ? v.battle.seen : null;
  const W = a.weapons.filter(c => kind(c) !== 'curio'), D = a.defenses.filter(c => kind(c) !== 'curio'), junk = a.weapons.filter(c => kind(c) === 'curio');
  const oppW = seen ? kind(seen.weapon) : el?.el === 'weapon' ? kind(el.value) : undefined;
  const oppD = seen ? kind(seen.defense) : el?.el === 'defense' ? kind(el.value) : undefined;
  const knowW = seen || el?.el === 'weapon', knowD = seen || el?.el === 'defense', stop = { mail: 'blade', antidote: 'venom' };
  const wScore = c => (c == null ? 0 : kind(c) === 'curio' ? 0.3 : knowD ? (oppD === 'mail' && kind(c) === 'lance' ? -9 : stop[oppD] === kind(c) ? 0.2 : 4) : kind(c) === 'lance' ? 3.4 : 3);
  const dScore = c => (c == null ? 0 : kind(c) === 'curio' ? 0.3 : knowW ? (oppW === stop[kind(c)] ? 4 : oppW === 'lance' && kind(c) === 'mail' ? -9 : 0.1) : 2.5);
  const w = [...W, ...junk, null].sort((x, y) => wScore(y) - wScore(x)), d = [...D, ...junk, null].sort((x, y) => dScore(y) - dScore(x));
  const safe = knowW ? oppW == null || oppW === 'curio' || D.some(c => stop[kind(c)] === oppW) : D.length > 0;
  const oppLead = seen ? lv(seen.leader) : el?.el === 'leader' ? lv(el.value) : 4;
  const kills = knowD ? W.some(c => stop[oppD] !== kind(c)) : W.length > 0;
  const est = (seen ? seen.dial : el?.el === 'dial' ? el.value : Math.ceil((a.oppForce.n + a.oppForce.s * stars(v, a.opp)) * (a.advanced ? 0.55 : 0.7))) + (kills && (knowD || rnd() < 0.55) ? 0 : oppLead);
  const heads = [...a.leaders].sort((x, y) => lv(y) - lv(x));
  const order = safe || rnd() < 0.5 ? heads : [...heads.slice(1), ...heads.slice(0, 1)];
  const who = [...order.map(l => ({ leader: l })), ...a.understudies.map(u => ({ understudy: u }))];
  if (!safe && a.understudies.length && rnd() < 0.35) who.unshift(who.pop());
  if (!who.length) who.push({});
  const dials = who1 => {
    const val = (safe || rnd() < 0.5 ? lv(who1.leader) : 0) + (a.conj ? 2 : 0), want = est - val + (a.agg ? 0 : a.advanced ? 0.5 : 1), c = [];
    const top = a.force.n + a.force.s * a.starVal;
    for (let paid = 0; paid <= (a.advanced ? Math.min(a.funds, size(a.force)) : 0); paid++)
      for (let x = 0; x <= top; x += a.advanced ? 0.5 : 1) {
        const o = R.lossOptions(a.force, x, a.starVal, a.advanced, paid); if (!o.length) continue;
        const lost = Math.min(...o.map(size));
        c.push({ dial: x, lumen: paid, sc: (x >= want ? 100 : 100 - (want - x) * 6) - lost * 1 - paid * 0.6 - (lost === size(a.force) && worth(v, a.t) ? 4 : 0) });
      }
    return c.sort((x, y) => y.sc - x.sc).slice(0, 1).map(({ dial, lumen }) => ({ dial, lumen }));
  };
  for (const p of who) {
    if (L?.el === 'leader' && (p.leader ?? p.understudy ?? null) !== L.value) continue;
    const ds = L?.el === 'dial' ? [{ dial: L.value, lumen: L.lumen }] : dials(p);
    for (const x of ds) {
      const c = [];
      for (const ww of p.leader || p.understudy != null ? w : [null]) for (const dd of p.leader || p.understudy != null ? d : [null]) {
        if (ww != null && ww === dd) continue;
        if (kind(ww) === 'lance' && kind(dd) === 'mail') continue;
        if ((L?.el === 'weapon' && ww !== L.value) || (L?.el === 'defense' && dd !== L.value)) continue;
        c.push({ sc: wScore(ww) + dScore(dd), x: { ...p, ...x, weapon: ww, defense: dd, conj: !!(a.conj && (p.leader || p.understudy != null)) } });
      }
      // A Cue or a shown card can force the pairing we would rather avoid.
      if (L || a.voice) for (const ww of w) for (const dd of d) if (ww == null || ww !== dd) c.push({ sc: -20, x: { ...p, ...x, weapon: ww, defense: dd } });
      out.push(...c.sort((m, n) => n.sc - m.sc).map(q => q.x));
    }
  }
  return whole ? out : out.slice(0, 400);
}

function cardValue(v, c) {
  if (c == null) return 3.2 + (v.hand.length < 2 ? 1.5 : 0);
  const k = kind(c), dup = v.hand.filter(x => kind(x) === k).length;
  return ({ blade: 5, venom: 5, lance: 5, mail: 5, antidote: 5, understudy: 3, curio: 0, question: 1.5, barometer: 2.5, wind: 3, breath: 4, charge: 2, veto: 5 })[k] - dup * 1.5;
}

export function answers(v) {
  const a = v.ask, f = v.you;
  switch (a.kind) {
    case 'prophecy': return [{ f: pick(a.others), turn: 3 + Math.floor(rnd() * 5) }];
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
      const ps = plan(v, { ...a, lock: null, conj: false }, true);
      return ps.map(p => (a.el === 'leader' ? { value: p.leader ?? p.understudy ?? null } : a.el === 'dial' ? { value: p.dial, lumen: p.lumen } : { value: p[a.el] ?? null })).concat([{ value: null }]);
    }
    case 'plan': return plan(v, a);
    case 'treachery': return [{ call: true }];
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
      return !big && (strong || (!mine.length && offer.members.length <= 3 && (v.turn >= 4 || !v.bots.includes(offer.by)))) ? { op: 'accept', id: offer.id } : { op: 'decline', id: offer.id };
    }
    const danger = rivals(v).some(x => R.havenCount(v, R.teamOf(v, x)) >= v.needed - 1);
    if ((v.turn >= 4 || (danger && v.turn > 2)) && !mine.length && v.order.length > 2 && !v.parley.asked.includes(f)) {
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
    if (LEADERS[top].f === f) return { op: 'question', to: v.ask.opp, q: { type: 'turncoat', leader: top } };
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
