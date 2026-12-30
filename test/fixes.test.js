import test from 'node:test'; import assert from 'node:assert/strict';
import { bench, card } from './util.js';
import * as R from '../shared/rules.js';
import { Game } from '../server/engine.js'; import { LEADERS } from '../shared/data.js';
const fight = (fs, opts, prep = () => {}) => { const g = bench(fs, opts); g.put2(fs[0], 'R:2', 5); g.put2(fs[1], 'R:2', 5); g.S.phase = 'battle'; prep(g); g.go(g.battleRound()); return g; };
const V = card('veto'), V2 = card('veto', 1), B = card('blade'), M = card('mail');

test('the Ledger cannot swap away cards in a revealed or shown plan', () => {
  const g = fight(['mint', 'seer', 'ledger'], { special: true }, g => { g.S.turncoats.mint = ['seer0']; g.S.hands.ledger = [V, M]; g.S.hands.seer = [B]; });
  g.submit('seer', {}); g.submit('mint', { leader: 'mint0', dial: 1 }); g.submit('seer', { leader: 'seer0', dial: 1, weapon: B });
  assert.equal(g.ask('mint').kind, 'treachery'); assert.throws(() => g.op('ledger', { op: 'special', card: V, to: 'seer', give: [M] }), /battle is over/);
  g.submit('mint', { call: true }); assert.equal(g.S.battle, null); assert.ok(g.S.discard.includes(B));
  const h = fight(['mint', 'seer', 'ledger'], { special: true }, g => { g.S.hands.ledger = [V, M]; g.S.hands.mint = [B]; });
  h.submit('seer', { el: 'weapon' }); h.submit('ledger', {}); h.submit('mint', { value: B }); assert.throws(() => h.op('ledger', { op: 'special', card: V, to: 'mint', give: [M] }), /battle is over/);
});
test('a Veto behind the high bid cannot be spent or swapped, and refusing does not give it away', () => {
  const g = bench(['mint', 'ledger'], { special: true }); g.S.hands.mint = [V]; g.S.hands.ledger = [V2, B]; g.S.reserves.mint.n -= 3; g.S.tanks.mint.n = 3; g.S.deck = g.S.deck.filter(c => ![V, V2, B].includes(c));
  g.go(g.biddingRound()); g.submit('mint', { bid: 1, veto: V });
  assert.throws(() => g.op('mint', { op: 'special', card: V, n: 3 }), /backing your bid/); assert.throws(() => g.op('ledger', { op: 'special', card: V2, to: 'mint', give: [B] }), /card is sold/);
  g.submit('ledger', {}); assert.equal(g.S.hands.mint.length, 1); assert.equal(g.S.lumen.mint, 20);
  const h = bench(['mint', 'ledger'], { special: true }); h.S.hands.ledger = [V2, B]; h.S.hands.mint = [M]; h.S.deck = h.S.deck.filter(c => ![V2, B, M].includes(c)); h.go(h.biddingRound()); h.submit('mint', { bid: 1 });
  assert.throws(() => h.op('ledger', { op: 'special', card: V2, to: 'mint', give: [B] }), /card is sold/);
});
test('a leader captured from the battle just fought stays a hostage; one lent to the battle goes home', () => {
  const g = fight(['ledger', 'mint'], { adv: true }, g => { g.S.dead = [1, 2, 3, 4].map(i => 'mint' + i); });
  g.submit('ledger', { leader: 'ledger0', dial: 3 }); g.submit('mint', { leader: 'mint0', dial: 0 }); while (g.ask('ledger')?.kind === 'spoils') g.submit('ledger', {});
  g.submit('ledger', { take: true }); g.submit('ledger', { kill: false }); assert.deepEqual(g.S.captives, { mint0: 'ledger' });
  const h = fight(['ledger', 'mint'], { adv: true }, g => { g.S.captives = { mint0: 'ledger' }; });
  h.submit('ledger', { leader: 'mint0', dial: 3 }); h.submit('mint', { leader: 'mint1', dial: 0 }); while (h.ask('mint')?.kind === 'treachery') h.submit('mint', { call: false });
  while (h.ask('ledger')) h.submit('ledger', h.ask('ledger').kind === 'capture' ? { take: false } : {}); assert.deepEqual(h.S.captives, {});
});
test('lumen owed for a shipment cannot be given away while the Ferrymen decide', () => {
  const g = bench(['seer', 'mint', 'ferry'], { special: true }); g.S.hands.ferry = [V]; g.S.phase = 'movement'; g.go(g.playTurn('seer'));
  g.submit('seer', { a: 'ship', to: 's:4', n: 10 }); assert.equal(g.ask('ferry').kind, 'embargo');
  assert.throws(() => g.op('seer', { op: 'gift', to: 'mint', amt: 1 }), /already committed/); g.op('mint', { op: 'gift', to: 'seer', amt: 1 }); g.op('seer', { op: 'gift', to: 'mint', amt: 1 });
  g.submit('ferry', {}); assert.equal(g.S.lumen.seer, 0); assert.equal(g.S.lumen.ferry, 40); assert.equal(R.tokensIn(g.S, 's', 'seer').n, 10);
  const h = bench(['seer', 'mint', 'ferry'], { special: true }); h.S.hands.ferry = [V]; h.go(h.playTurn('seer')); h.submit('seer', { a: 'ship', to: 's:4', n: 10 }); h.submit('ferry', { card: V });
  h.op('seer', { op: 'gift', to: 'mint', amt: 20 }); assert.equal(h.S.lumen.seer, 0, 'free again once stopped');
});
test('lumen paid in a battle no longer blocks gifts while spoils are settled', () => {
  const g = fight(['ledger', 'mint', 'ferry'], { advanced: true }, g => { g.S.lumen.ledger = 5; g.S.hands.ledger = [B]; });
  g.submit('ledger', { leader: 'ledger0', dial: 3, lumen: 3, weapon: B });
  assert.throws(() => g.op('ledger', { op: 'gift', to: 'ferry', amt: 3 }), /already committed/); g.submit('mint', { leader: 'mint0', dial: 0 });
  assert.equal(g.ask('ledger').kind, 'spoils'); g.S.lumen.ledger = 2; g.op('mint', { op: 'gift', to: 'ferry', amt: 1 }); g.op('ledger', { op: 'gift', to: 'ferry', amt: 2 }); assert.equal(g.S.lumen.ferry, 23);
});
test('Fair Wind cannot be used to move before shipping', () => {
  const g = bench(['ledger', 'mint']); g.put2('ledger', 'R:2', 3); g.S.hands.ledger = [card('wind')]; g.S.phase = 'movement'; g.go(g.playTurn('ledger'));
  g.submit('ledger', { a: 'move', wind: true, from: 'R:2', to: [...R.reach(g.S, 'ledger', 'R:2').keys()][0], n: 1 });
  assert.equal(g.ask('ledger').shipped, true); assert.equal(g.ask('ledger').moved, false); assert.throws(() => g.submit('ledger', { a: 'ship', to: 's:4', n: 1 }), /before moving/);
});
test('chat goes to everyone, allies or one faction, and nobody else sees it', () => {
  const g = bench(['ledger', 'mint', 'ferry']); g.S.alliances = [['ledger', 'mint']];
  g.op('ledger', { op: 'chat', text: 'open' }); g.op('ledger', { op: 'chat', text: 'pact', to: 'allies' }); g.op('ledger', { op: 'chat', text: 'secret', to: 'ferry' });
  const saw = f => g.view(f).chat.map(c => c.text); assert.deepEqual(saw('ledger'), ['open', 'pact', 'secret']); assert.deepEqual(saw('mint'), ['open', 'pact']); assert.deepEqual(saw('ferry'), ['open', 'secret']); assert.deepEqual(saw(null), ['open']);
  for (const to of ['ledger', 'warden', 'nobody']) assert.throws(() => g.op('ledger', { op: 'chat', text: 'x', to }), /another player/); assert.equal(g.S.chat.length, 3);
});
test('your own leaders in the turncoat draw are shown to you alone, and you must pick a rival', () => {
  let seen = 0;
  for (let seed = 1; seed < 40; seed++) {
    const g = new Game({ factions: ['mint', 'seer', 'ledger'], seed });
    for (const f of ['mint', 'seer']) {
      const v = g.view(f), a = v.ask; if (a?.kind !== 'turncoat') continue;
      const own = a.drawn.filter(l => !a.rivals.includes(l)); assert.deepEqual(v.loyal, own); assert.ok(own.every(l => LEADERS[l].f === f)); if (!own.length) continue;
      assert.throws(() => g.submit(f, { leader: own[0] }), /rival leader you drew/);
      g.submit(f, { leader: a.rivals[0] }); assert.deepEqual(g.view(f).loyal, own); seen++;
    }
    for (const f of g.S.order) for (const l of g.S.loyal[f]) assert.ok(g.S.order.every(x => x === f || !g.S.turncoats[x].includes(l)));
  }
  assert.ok(seen > 5);
});
