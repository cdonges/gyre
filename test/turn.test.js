import test from 'node:test'; import assert from 'node:assert/strict';
import { bench, card } from './util.js';
import * as R from '../shared/rules.js';
import { WALL } from '../shared/data.js';

test('squall: open water is swept, reefs, havens and the Lagoon are not, until the wall falls', () => {
  const g = bench(['ledger', 'mint']); g.put2('ledger', 't:8', 3); g.put2('ledger', 'L:8', 3); g.put2('ledger', 'd:8', 3); g.put2('mint', 'C:7', 4); g.S.pools.t = 6; g.S.storm = 6;
  g.moveStorm(3); assert.equal(g.S.tanks.ledger.n, 3); assert.equal(g.S.pools.t, undefined); assert.equal(g.S.tanks.mint.n, 0);
  g.S.wallDown = true; g.S.storm = 7; g.moveStorm(1); assert.equal(g.S.tanks.ledger.n, 6); assert.equal(g.S.tanks.mint.n, 0, 'the sector it already sits on is unaffected');
});
test('Breaching Charge works from a neighbouring territory, drowns the wall and leaves the game', () => {
  const g = bench(['ledger', 'mint']); g.put2('ledger', 'T:11', 2); g.put2('mint', 'd:9', 3); g.S.hands.ledger = [card('charge')]; g.go(g.chargeWindow()); g.submit('ledger', { use: true });
  assert.ok(g.S.wallDown); assert.equal(g.S.tanks.mint.n, 3); assert.deepEqual(g.S.removed, [card('charge')]);
  const h = bench(['ledger', 'mint']); h.put2('ledger', 'R:2', 2); h.S.hands.ledger = [card('charge')]; h.go(h.chargeWindow()); assert.equal(h.ask('ledger'), null);
});
test('first turn: Undertows are set aside and reshuffled, with no parley', () => {
  const g = bench(['ledger', 'mint']); g.S.turn = 1; g.S.last = [null, null]; g.S.bloomDiscard = []; g.S.bloomDeck = ['m', 's', 'U1', 'U2']; g.go(g.bloomRound());
  assert.equal(g.S.pools.s, 12); assert.equal(g.S.bloomDeck.length, 3); assert.ok(!g.said(/Parley/));
});
test('Undertow: parley first, then the last bloom territory is devoured; Wardens ride, their allies are spared', () => {
  const g = bench(['ledger', 'mint', 'warden']); g.S.last = ['s', null]; g.S.pools.s = 9; for (const f of g.S.order) g.put2(f, 's:4', 4);
  g.S.bloomDiscard = []; g.S.bloomDeck = ['m', 'U1']; g.S.storm = 9; g.go(g.bloomRound());
  assert.deepEqual(g.view('mint').tows, ['s'], 'marked on the chart at once'); assert.equal(g.S.tanks.ledger.n, 0); g.op('mint', { op: 'propose', members: ['warden'] }); g.op('warden', { op: 'accept', id: 1 });
  for (const f of g.S.order) g.submit(f, {});
  assert.equal(g.S.tanks.ledger.n, 4); assert.equal(g.S.tanks.mint.n, 0); assert.equal(g.ask('warden').kind, 'ride'); g.submit('warden', { to: 'C:7', n: 4 });
  assert.equal(R.tokensIn(g.S, 'C', 'warden').n, 4); assert.equal(g.S.pools.s, undefined); assert.equal(g.S.pools.m, 8);
});
test('a bloom in the storm sector yields nothing', () => { const g = bench(['ledger', 'mint']); g.S.storm = 4; g.S.bloomDeck = ['s']; g.go(g.bloomRound()); assert.equal(g.S.pools.s, undefined); });
test('auction: limits, order, the Mint is paid, the Ledger draws free, unsold cards return', () => {
  const g = bench(['ledger', 'mint', 'ferry']); g.S.lumen.ferry = 0; g.S.hands.mint = [0, 1, 2, 3]; g.S.deck = g.S.deck.filter(c => c > 3); g.S.discard = [];
  g.go(g.biddingRound()); assert.equal(g.S.lumen.ferry, 2, 'Alms'); assert.equal(g.S.auction.total, 2); const top = g.S.auction.card;
  assert.throws(() => g.submit('ledger', { bid: 21 }), /between/); g.submit('ledger', { bid: 2 }); g.submit('ferry', {});
  assert.equal(g.S.lumen.mint, 22); assert.equal(g.S.hands.ledger.length, 2); assert.equal(g.S.hands.ledger[0], top);
  assert.equal(g.S.auction.turn, 'ferry', 'next opener is to the right of the last'); const second = g.S.auction.card; g.submit('ferry', {}); g.submit('ledger', {});
  assert.equal(g.S.deck.at(-1), second);
});
test('the Orrery alone sees the card; a Veto blinds it for the whole round', () => {
  const g = bench(['ledger', 'seer']); g.go(g.biddingRound()); assert.ok(g.view('seer').auction.card != null); assert.equal(g.view('ledger').auction.card, null);
  const h = bench(['ledger', 'seer']); h.S.hands.ledger = [card('veto')]; h.S.deck = h.S.deck.filter(c => c !== card('veto')); h.go(h.biddingRound()); h.submit('ledger', { card: card('veto') });
  assert.equal(h.view('seer').auction.card, null);
});
test('a Veto buys a card for nothing, beyond what you hold', () => {
  const g = bench(['ledger', 'mint']); g.S.hands.ledger = [card('veto')]; g.S.deck = g.S.deck.filter(c => c !== card('veto')); g.S.lumen.ledger = 1; g.go(g.biddingRound());
  g.submit('ledger', { bid: 30, veto: card('veto') }); g.submit('mint', {}); assert.equal(g.S.lumen.ledger, 1); assert.equal(g.S.hands.ledger.length, 2);
});
test('revival: at most three, free allowance then 2 each, Wardens never pay, one star a turn', () => {
  const g = bench(['ledger', 'warden', 'mint'], { adv: true }); for (const f of g.S.order) { g.put2(f, 'z:-1', 4, f === 'ledger' ? 0 : 2); g.drownAll(f, 'z'); } g.go(g.movementRound());
  assert.throws(() => g.submit('ledger', { n: 4 }), /between/); assert.throws(() => g.submit('mint', { n: 0, s: 2 }), /between/);
  g.submit('ledger', { n: 3 }); g.submit('warden', { n: 2, s: 1 }); g.submit('mint', { n: 1, s: 1 });
  assert.equal(g.S.lumen.ledger, 18); assert.equal(g.S.lumen.warden, 20); assert.equal(g.S.lumen.mint, 18);
});
test('shipping: prices, half price for the Union, payment to the Union, occupancy', () => {
  const g = bench(['ledger', 'ferry', 'mint']); g.S.phase = 'movement'; const run = f => g.go(g.playTurn(f));
  run('ledger'); g.submit('ledger', { a: 'ship', to: 'R:2', n: 5 }); assert.equal(g.S.lumen.ledger, 15); assert.equal(g.S.lumen.ferry, 25);
  assert.throws(() => g.submit('ledger', { a: 'ship', to: 'R:2', n: 1 }), /already shipped/); g.submit('ledger', { a: 'end' });
  run('ferry'); g.submit('ferry', { a: 'ship', to: 'R:2', n: 5 }); assert.equal(g.S.lumen.ferry, 22); g.submit('ferry', { a: 'end' });
  run('mint'); assert.throws(() => g.submit('mint', { a: 'ship', to: 'R:2', n: 1 }), /land there/); assert.throws(() => g.submit('mint', { a: 'ship', to: 'r:0', n: 1 }), /land there/);
  assert.throws(() => g.submit('mint', { a: 'ship', mode: 'out', from: 'R:2', n: 1 }), /Only the Ferrymen/); g.submit('mint', { a: 'ship', to: 's:4', n: 3 }); assert.equal(g.S.lumen.mint, 14);
  g.submit('mint', { a: 'end' }); run('ferry'); g.submit('ferry', { a: 'ship', mode: 'out', from: 'R:2', n: 5 }); assert.equal(g.S.lumen.ferry, 22 + 6 - 3);
});
test('the Union’s allies ship at its prices and pay it', () => {
  const g = bench(['ledger', 'ferry']); g.S.alliances = [['ledger', 'ferry']]; g.put2('ledger', 'R:2', 5); g.S.phase = 'movement'; g.go(g.playTurn('ledger')); g.submit('ledger', { a: 'ship', mode: 'cross', from: 'R:2', to: 's:4', n: 3 });
  assert.equal(g.S.lumen.ledger, 17); assert.equal(g.S.lumen.ferry, 23);
});
test('Wardens land free, only near the Long Drift, and into storm only at half loss', () => {
  const g = bench(['ledger', 'warden']); assert.ok(R.canLand(g.S, 'warden', 'H:6')); assert.ok(!R.canLand(g.S, 'warden', 'F:14')); g.S.storm = 4; assert.ok(!R.canLand(g.S, 'warden', 's:4'));
  const h = bench(['ledger', 'warden'], { adv: true }); h.S.storm = 4; h.S.phase = 'movement'; h.go(h.playTurn('warden')); h.submit('warden', { a: 'ship', to: 's:4', n: 5 }); assert.equal(h.S.tanks.warden.n, 3); assert.equal(h.S.lumen.warden, 20);
});
test('movement: 1 territory, 2 for Wardens, 3 with a city; never through the storm sector', () => {
  const g = bench(['ledger', 'warden']); g.put2('ledger', 'F:14', 5); g.put2('warden', 'R:2', 5); g.S.storm = 9;
  const T = f => new Set([...R.reach(g.S, f, f === 'ledger' ? 'F:14' : 'R:2')].map(k => k.split(':')[0]));
  assert.deepEqual([...T('ledger')].sort(), ['o', 'q', 'w']); assert.ok(T('warden').has('s')); assert.ok(!T('warden').has('H'));
  g.put2('ledger', 'T:11', 1); assert.ok(T('ledger').has('d')); assert.ok(T('ledger').has('e')); assert.ok(!T('ledger').has('y'));
  g.S.storm = 14; assert.equal(T('ledger').size, 0); g.S.storm = 13; assert.ok(![...R.reach(g.S, 'ledger', 'F:14')].some(k => k.endsWith(':13')));
});
test('one move a turn, plus one for Fair Wind; allies’ territories are closed', () => {
  const g = bench(['ledger', 'mint']); g.put2('ledger', 'b:4', 5); g.S.hands.ledger = [card('wind')]; g.S.phase = 'movement'; g.go(g.playTurn('ledger'));
  g.submit('ledger', { a: 'move', from: 'b:4', to: 'p:4', n: 5 }); assert.throws(() => g.submit('ledger', { a: 'move', from: 'p:4', to: 's:4', n: 5 }), /already moved/);
  g.submit('ledger', { a: 'move', from: 'p:4', to: 's:4', n: 5, wind: true }); assert.equal(g.S.hands.ledger.length, 0);
  g.S.alliances = [['ledger', 'mint']]; g.put2('mint', 'H:6', 1); assert.ok(!R.canEnter(g.S, 'ledger', 'H')); assert.ok(R.canEnter(g.S, 'ledger', 'z'));
});
test('leaders come back one a turn, only once all five are lost, and only once each per cycle', () => {
  const g = bench(['ledger', 'mint']), all = [0, 1, 2, 3, 4].map(i => 'ledger' + i); g.S.dead = all.slice(1); assert.equal(g.revivable('ledger').length, 0);
  g.S.dead = [...all]; g.S.phase = 'movement'; g.go(g.playTurn('ledger')); g.submit('ledger', { a: 'end', leader: 'ledger0' }); assert.equal(g.S.lumen.ledger, 14);
  g.kill('ledger0'); assert.ok(!g.revivable('ledger').includes('ledger0')); assert.equal(g.revivable('ledger').length, 4);
});
test('the Masque joins shipments: Stillwater normally, alongside when incognito; never with the Wardens', () => {
  for (const adv of [false, true]) { const g = bench(['ledger', 'masque', 'warden'], { adv }); g.S.phase = 'movement'; g.go(g.playTurn('ledger')); g.submit('ledger', { a: 'ship', to: 'R:2', n: 2 }); assert.equal(g.ask('masque').kind, 'tagalong'); g.submit('masque', { go: true });
    assert.equal(R.tokensIn(g.S, adv ? 'R' : 'z', 'masque').n, 1); assert.equal(R.battlesFor(g.S, 'ledger').length, 0); assert.ok(!R.holds(g.S, 'masque', 'R'));
    g.submit('ledger', { a: 'end' }); g.go(g.playTurn('warden')); g.submit('warden', { a: 'ship', to: 'H:6', n: 1 }); assert.equal(g.ask('masque'), null); }
});
test('harvest: 2 per crew, 3 with a city, only from the bloom’s own sector', () => {
  const g = bench(['ledger', 'mint']); g.S.pools = { s: 12, m: 8 }; g.put2('ledger', 's:4', 2); g.put2('mint', 'm:1', 4); g.collectionRound(); assert.equal(g.S.lumen.ledger, 24); assert.equal(g.S.lumen.mint, 20); assert.equal(g.S.pools.s, 8);
  g.put2('ledger', 'T:11', 1); g.collectionRound(); assert.equal(g.S.lumen.ledger, 30);
});
test('victory: 3 havens, 4 with two players, joint for allies, stolen by the envelope', () => {
  const hold = (g, f, ...ts) => ts.forEach(t => g.put2(f, `${t}:${R.SECTORS[t][0]}`, 1));
  let g = bench(['ledger', 'mint']); hold(g, 'ledger', 'R', 'H', 'F'); assert.equal(g.checkWin(), false); hold(g, 'ledger', 'T'); assert.ok(g.checkWin());
  g = bench(['ledger', 'mint', 'masque']); g.S.alliances = [['ledger', 'mint']]; g.S.prophecy = { f: 'mint', turn: 4 }; hold(g, 'ledger', 'R', 'H'); hold(g, 'mint', 'C'); g.checkWin(); assert.deepEqual(g.S.over.winners, ['ledger', 'mint']);
  g.S.over = null; g.S.prophecy.turn = 3; g.checkWin(); assert.deepEqual(g.S.over.winners, ['masque']);
});
test('end of the last turn: Wardens’ condition, then the Union, then the Wardens, then most havens', () => {
  let g = bench(['warden', 'ferry', 'mint']); g.finish(); assert.deepEqual(g.S.over.winners, ['warden']);
  g = bench(['warden', 'ferry', 'mint']); g.put2('mint', 'F:14', 1); g.finish(); assert.deepEqual(g.S.over.winners, ['ferry']);
  g = bench(['warden', 'mint']); g.put2('mint', 'F:14', 1); g.finish(); assert.deepEqual(g.S.over.winners, ['warden']);
  g = bench(['ledger', 'mint']); g.put2('mint', 'F:14', 1); g.finish(); assert.deepEqual(g.S.over.winners, ['mint']);
});
test('a Curio Veto can itself be vetoed, and both cards are lost', () => {
  const g = bench(['seer', 'masque', 'ledger'], { adv: true }); g.S.hands = { seer: [], masque: [card('curio')], ledger: [card('veto')] }; let out; g.go((function* () { out = yield* g.window('foresight-deck', 'seer', 'x'); })());
  g.submit('masque', { card: card('curio') }); g.submit('ledger', { card: null }); assert.equal(g.ask('ledger').power, 'curio'); 
});
test('committed lumen cannot be given away', () => { const g = bench(['ledger', 'mint']); g.go(g.biddingRound()); g.submit('ledger', { bid: 15 }); assert.throws(() => g.op('ledger', { op: 'gift', to: 'mint', amt: 10 }), /committed/); g.op('ledger', { op: 'gift', to: 'mint', amt: 5 }); });
