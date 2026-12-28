import test from 'node:test'; import assert from 'node:assert/strict';
import { bench, card } from './util.js';
import { step } from '../server/ai.js';
import * as R from '../shared/rules.js';
const often = (n, f) => { let c = 0; for (let i = 0; i < n; i++) c += !!f(); return c / n; };
const move = g => { while (g.S.turnF === 'ledger' || g.ask('ledger')?.kind === 'turn') if (!step(g, 'ledger')) break; };

test('the computer takes an empty haven that wins the game', () => {
  assert.ok(often(10, () => { const g = bench(['ledger', 'mint', 'ferry']); g.S.phase = 'movement'; g.put2('ledger', 'T:11', 4); g.put2('ledger', 'C:7', 4); g.put2('mint', 'R:2', 3); g.put2('ferry', 'F:14', 3); g.go(g.playTurn('ledger')); move(g); return R.havenCount(g.S, ['ledger']) >= 3; }) >= 0.9);
});
test('the computer contests a rival who is about to win', () => {
  assert.ok(often(10, () => { const g = bench(['mint', 'ledger', 'ferry']); g.S.phase = 'movement'; for (const k of ['R:2', 'H:6', 'C:7']) g.put2('mint', k, 2); g.put2('ledger', 'T:11', 5); g.go(g.playTurn('ledger')); move(g); return ['R', 'H', 'C'].some(t => R.tokensIn(g.S, t, 'ledger').n); }) >= 0.9);
});
const fight = prep => { const g = bench(['ledger', 'mint']); g.put2('ledger', 'R:2', 6); g.put2('mint', 'R:2', 6); g.S.phase = 'battle'; prep?.(g); g.go(g.battleRound()); step(g, 'ledger'); return g.top.pending.answers.ledger; };
test('the computer keeps someone back to hold what it wins', () => {
  assert.ok(often(20, () => fight().dial < 6) >= 0.9);
});
test('the computer takes its weapon into battle, and never sets off its own explosion', () => {
  assert.ok(often(20, () => { const p = fight(g => { g.S.hands.ledger = [card('blade'), card('mail')]; }); return p.weapon != null; }) >= 0.9);
  assert.equal(often(20, () => { const p = fight(g => { g.S.hands.ledger = [card('lance'), card('mail')]; }); return p.weapon != null && p.defense != null; }), 0);
});
