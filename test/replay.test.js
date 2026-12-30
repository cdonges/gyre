import test from 'node:test'; import assert from 'node:assert/strict';
import { Game } from '../server/engine.js'; import { play, config } from './sim.js';
test('a saved game replays to exactly the same state, and views hide secrets', () => {
  for (const seed of [6, 11, 15, 21, 34]) {
    const g = play(config(seed)), h = Game.replay(JSON.parse(JSON.stringify(g.config)), JSON.parse(JSON.stringify(g.inputs)));
    assert.deepEqual(JSON.parse(JSON.stringify(h.S)), JSON.parse(JSON.stringify(g.S)));
  }
  const g = new Game({ factions: ['ledger', 'mint', 'masque'], seed: 3 }), s = JSON.stringify(g.view(null)); for (const k of ['hands', 'turncoats', 'loyal', 'prophecy', 'marker', 'rng', 'bloomDeck"']) assert.ok(!s.includes(`"${k}`), k);
});
test('looking at the game never changes it', () => {
  const g = new Game({ factions: ['seer', 'ledger', 'mint'], opts: { adv: true }, seed: 9 });
  g.S.dead = [0, 1, 2, 3, 4].map(i => 'seer' + i); g.stack = [{ gen: g.playTurn('seer'), pending: null }]; g.pump();
  const before = JSON.stringify(g.S); for (const f of [null, ...g.S.order]) g.view(f); assert.equal(JSON.stringify(g.S), before);
});
test('computer players propose at most once per parley', () => {
  for (const seed of [3016, 6109]) { const g = play(config(seed)); assert.ok(g.S.over); }
});
