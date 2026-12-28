// Plays complete computer-only games and checks that nothing is ever created or lost.
import { Game } from '../server/engine.js';
import { step } from '../server/ai.js';
import { FIDS, CARDS, BLOOMS, HAVENS, STILL } from '../shared/data.js';
import * as R from '../shared/rules.js';

export function audit(g) {
  const S = g.S, bad = m => { throw new Error(`Audit: ${m} (seed ${g.config.seed}, turn ${S.turn}, ${S.phase})`); };
  for (const f of S.order) {
    let n = S.reserves[f].n + S.tanks[f].n, s = S.reserves[f].s + S.tanks[f].s;
    for (const c of Object.values(S.board)) if (c[f]) { n += c[f].n; s += c[f].s; if (c[f].n < 0 || c[f].s < 0) bad('negative crews'); }
    if (n + s !== 20) bad(`${f} has ${n + s} crews`);
    if (!Number.isInteger(S.lumen[f]) || S.lumen[f] < 0) bad(`${f} lumen ${S.lumen[f]}`);
    if (S.hands[f].length > g.limit(f) ) bad(`${f} holds ${S.hands[f].length}`);
  }
  const row = S.auction && S.auction.card != null ? null : 0;
  const held = [...S.deck, ...S.discard, ...S.removed, ...S.order.flatMap(f => S.hands[f])];
  if (new Set(held).size !== held.length) bad('duplicate card');
  if (S.phase !== 'bidding' && row === 0 && S.turn > 0 && held.length !== CARDS.length) bad(`${held.length} cards`);
  const bl = [...S.bloomDeck, ...S.bloomDiscard]; if (new Set(bl).size !== bl.length) bad('duplicate bloom');
  if (!['bloom', 'parley', 'setup'].includes(S.phase) && bl.length !== BLOOMS.length) bad(`${bl.length} blooms`);
  if (S.phase === 'movement') for (const t of HAVENS) if (R.present(S, t).filter(f => !(f === 'masque' && S.hostile.includes(t))).length > 2) bad(`3 factions in ${t}`);
  if (S.phase === 'collection' || S.phase === 'storm') for (const f of S.order) if (R.battlesFor(S, f).some(b => S.phase === 'collection')) bad('unfought battle');
}
export function play(cfg) {
  const g = new Game({ ...cfg, bots: cfg.factions });
  let n = 0;
  while (!g.S.over) {
    let did = false;
    for (const f of g.S.order) { if (g.S.over) break; if (step(g, f)) { did = true; audit(g); } }
    if (!did) throw new Error('Stalled: ' + JSON.stringify(g.waiting()));
    if (++n > 3000) throw new Error('Endless game');
  }
  return g;
}
export function config(seed) {
  let r = seed * 7919; const rnd = n => (r = (r * 1103515245 + 12345) % 2147483648) % n;
  const fs = [...FIDS]; for (let i = 5; i > 0; i--) { const j = rnd(i + 1); [fs[i], fs[j]] = [fs[j], fs[i]]; }
  const o = {}; for (const k of ['adv', 'weather', 'special', 'flow', 'advanced', 'noAlliances', 'longer', 'wallCounts']) o[k] = (rnd(97) % 2) === 1;
  if (seed % 5 === 0) for (const k in o) o[k] = false;
  return { factions: fs.slice(0, 2 + seed % 5), opts: o, seed };
}
if (process.argv[1]?.endsWith('sim.js')) {
  const N = +process.argv[2] || 200, from = +process.argv[3] || 1, wins = {}, turns = {}, how = {}, seats = {}; let fail = 0; const errs = {};
  for (let i = from; i < from + N; i++) try {
    const g = play(config(i));
    g.config.factions.forEach(f => seats[f] = (seats[f] || 0) + 1);
    g.S.over.winners.forEach(w => wins[w] = (wins[w] || 0) + 1); turns[g.S.turn] = (turns[g.S.turn] || 0) + 1;
    const h = g.S.over.reason.replace(/\d+/g, '#').slice(0, 30); how[h] = (how[h] || 0) + 1;
  } catch (e) { fail++; const m = e.stack.split('\n').slice(0, 3).join(' | ').slice(0, 420); const k = e.message.replace(/\d+/g, '#').slice(0, 60); (errs[k] ??= [0, m])[0]++; }
  console.log({ N, fail, wins, seats, turns, how }); for (const k in errs) console.log(errs[k]);
}
