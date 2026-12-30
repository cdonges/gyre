import { Game } from '../server/engine.js';
import { CARDS } from '../shared/data.js';
import { step } from '../server/ai.js';
export const card = (k, i = 0) => CARDS.filter(c => c.kind === k)[i].id;
// A game past setup with an empty chart, ready for one phase to be run by hand.
export function bench(factions, opts = {}) {
  const g = new Game({ factions, opts, seed: 5 });
  while (g.S.phase === 'setup') for (const f of factions) if (g.view(f).ask) { step(g, f); break; }
  const S = g.S;
  S.board = {}; S.turn = 3; S.storm = 0; S.pools = {}; S.hostile = []; S.wheelers = [factions[0], factions[1]];
  for (const f of factions) { S.hands[f] = []; S.turncoats[f] = []; S.loyal[f] = []; S.lumen[f] = 20; const s = opts.adv ? { mint: 5, warden: 3 }[f] || 0 : 0; S.reserves[f] = { n: 20 - s, s }; S.tanks[f] = { n: 0, s: 0 }; }
  S.turnOrder = [...factions]; S.log = []; S.dead = [];
  g.put2 = (f, k, n, s = 0) => g.muster(f, k, { n, s });
  g.go = gen => { g.stack = [{ gen, pending: null }]; g.pump(); return g; };
  g.ask = f => g.view(f).ask;
  g.said = re => S.log.some(l => re.test(l.text));
  return g;
}
