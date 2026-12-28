import test from 'node:test'; import assert from 'node:assert/strict';
import { bench, card } from './util.js';
import * as R from '../shared/rules.js';
const setup = (fs = ['ledger', 'mint'], opts, a = 5, d = 5, t = 'R:2') => { const g = bench(fs, opts); g.put2(fs[0], t, a); g.put2(fs[1], t, d); g.S.phase = 'battle'; g.go(g.battleRound()); return g; };
const spoil = (g, f) => g.ask(f)?.kind === 'spoils' && g.submit(f, {});

test('tie goes to the aggressor; winner loses the dial, loser loses everything', () => {
  const g = setup(); g.submit('ledger', { leader: 'ledger0', dial: 2 }); g.submit('mint', { leader: 'mint0', dial: 2 }); spoil(g, 'ledger');
  assert.equal(g.S.lastBattle.winner, 'ledger'); assert.equal(g.S.tanks.ledger.n, 2); assert.equal(g.S.tanks.mint.n, 5); assert.deepEqual(g.S.dead, []);
});
test('weapons kill leaders unless answered; winner is paid for both, his own included', () => {
  const g = setup(); g.S.hands.ledger = [card('blade')]; g.S.hands.mint = [card('venom')];
  g.submit('ledger', { leader: 'ledger0', dial: 4, weapon: card('blade') }); g.submit('mint', { leader: 'mint1', dial: 3, weapon: card('venom') });
  assert.equal(g.S.lumen.ledger, 20 + 6 + 5); assert.deepEqual([...g.S.dead].sort(), ['ledger0', 'mint1']);
  assert.deepEqual(g.S.hands.mint, []); g.submit('ledger', {}); assert.deepEqual(g.S.hands.ledger, [card('blade')]);
});
test('the matching defence saves a leader', () => {
  const g = setup(); g.S.hands.ledger = [card('blade')]; g.S.hands.mint = [card('mail')];
  g.submit('ledger', { leader: 'ledger4', dial: 0, weapon: card('blade') }); g.submit('mint', { leader: 'mint0', dial: 0, defense: card('mail') });
  assert.equal(g.S.lastBattle.winner, 'mint'); assert.deepEqual(g.S.dead, []);
});
test('lance and mail destroy everything there, bystanders included, and nobody is paid', () => {
  const g = bench(['ledger', 'mint', 'ferry']); for (const f of g.S.order) g.put2(f, 's:4', 4); g.S.pools.s = 8; g.S.phase = 'battle';
  g.S.hands.ledger = [card('lance')]; g.S.hands.mint = [card('mail')]; g.go(g.battleRound()); g.submit('ledger', { t: 's', opp: 'mint' });
  g.submit('ledger', { leader: 'ledger0', dial: 4, weapon: card('lance') }); g.submit('mint', { leader: 'mint0', dial: 1, defense: card('mail') });
  assert.equal(g.S.tanks.ferry.n, 4); assert.equal(g.S.pools.s, undefined); assert.equal(g.S.lumen.ledger, 20); assert.equal(g.S.dead.length, 2); assert.equal(g.S.hands.ledger.length, 0);
});
test('treachery wins at no loss and beats the explosion; it may be declined', () => {
  for (const call of [true, false]) {
    const g = setup(); g.S.turncoats.ledger = ['mint0']; g.S.hands.ledger = [card('lance')]; g.S.hands.mint = [card('mail')];
    g.submit('ledger', { leader: 'ledger0', dial: 5, weapon: card('lance') }); g.submit('mint', { leader: 'mint0', dial: 5, defense: card('mail') });
    g.submit('ledger', { call });
    if (call) { g.submit('ledger', {}); assert.equal(g.S.tanks.ledger.n, 0); assert.equal(g.S.lumen.ledger, 26); assert.ok(g.S.hands.ledger.length); } else assert.equal(g.S.lastBattle.how, 'explosion');
  }
});
test('two turncoats: both sides lose everything, nobody is paid', () => {
  const g = setup(); g.S.turncoats.ledger = ['mint0']; g.S.turncoats.mint = ['ledger0'];
  g.submit('ledger', { leader: 'ledger0', dial: 1 }); g.submit('mint', { leader: 'mint0', dial: 1 }); g.submit('ledger', { call: true }); g.submit('mint', { call: true });
  assert.equal(g.S.tanks.ledger.n + g.S.tanks.mint.n, 10); assert.equal(g.S.lumen.ledger, 20); assert.equal(g.S.dead.length, 2);
});
test('a leader must be played if there is one; without one no cards may be played', () => {
  const g = setup(); g.S.hands.ledger = [card('blade'), card('understudy')];
  assert.throws(() => g.submit('ledger', { dial: 1 }), /must play a leader/);
  assert.throws(() => g.submit('ledger', { leader: 'ledger0', dial: 6 }), /cannot make/);
  assert.throws(() => g.submit('ledger', { leader: 'ledger0', dial: 1, weapon: card('understudy') }), /not a weapon/);
  g.S.dead = [0, 1, 2, 3, 4].map(i => 'ledger' + i); g.S.hands.ledger = [card('blade')];
  assert.throws(() => g.submit('ledger', { dial: 1, weapon: card('blade') }), /Without a leader/); g.submit('ledger', { dial: 1 });
});
test('a leader who fought cannot fight in another territory that round', () => {
  const g = bench(['ledger', 'mint']); for (const k of ['R:2', 'H:6']) { g.put2('ledger', k, 3); g.put2('mint', k, 3); } g.S.phase = 'battle'; g.go(g.battleRound());
  g.submit('ledger', { t: 'R', opp: 'mint' }); g.submit('ledger', { leader: 'ledger0', dial: 0 }); g.submit('mint', { leader: 'mint4', dial: 0 });
  assert.throws(() => g.submit('ledger', { leader: 'ledger0', dial: 0 }), /must play/); g.submit('ledger', { leader: 'ledger1', dial: 0 });
});
test('no battle in the Stillwater, between allies, or across a storm sector', () => {
  const g = bench(['ledger', 'mint']); g.put2('ledger', 'z:-1', 3); g.put2('mint', 'z:-1', 3); assert.equal(R.battlesFor(g.S, 'ledger').length, 0);
  g.put2('ledger', 'd:7', 2); g.put2('mint', 'd:9', 2); assert.equal(R.battlesFor(g.S, 'ledger').length, 1);
  g.S.storm = 8; assert.equal(R.battlesFor(g.S, 'ledger').length, 0);
  g.S.storm = 0; g.S.alliances = [['ledger', 'mint']]; assert.equal(R.battlesFor(g.S, 'ledger').length, 0);
});
test('Cue binds when it can be obeyed, then foresight locks the element shown', () => {
  const g = bench(['ledger', 'masque', 'seer']); g.put2('ledger', 'R:2', 5); g.put2('masque', 'R:2', 5); g.S.phase = 'battle'; g.S.alliances = [['masque', 'seer']];
  g.S.hands.ledger = [card('blade'), card('venom')]; g.go(g.battleRound());
  assert.equal(g.ask('masque').kind, 'cue'); g.submit('masque', { what: 'venom', play: true });
  assert.equal(g.ask('seer').kind, 'foresee'); g.submit('seer', { el: 'weapon' });
  assert.throws(() => g.submit('ledger', { value: card('blade') }), /The Cue/); g.submit('ledger', { value: card('venom') });
  assert.equal(g.view('masque').battle.seen.value, card('venom')); assert.equal(g.view('ledger').battle.seen, null);
  assert.throws(() => g.submit('ledger', { leader: 'ledger0', dial: 0 }), /showed/); g.submit('ledger', { leader: 'ledger0', dial: 0, weapon: card('venom') });
});
test('advanced combat matches the worked examples in the rulebook', () => {
  const ten = { n: 10, s: 0 }, has = (f, d, sv, p, n, s = 0) => R.lossOptions(f, d, sv, true, p).some(o => o.n === n && o.s === s);
  assert.ok(has(ten, 5, 1, 1, 9)); assert.ok(has(ten, 6, 1, 3, 9)); assert.ok(has(ten, 7.5, 1, 6, 9)); assert.ok(has(ten, 9, 1, 9, 9));
  const o = R.lossOptions({ n: 5, s: 1 }, 3, 2, true, 1); assert.ok(o.some(x => x.s === 1 && x.n === 2)); assert.ok(o.some(x => x.s === 0 && x.n === 5));
});
test('advanced: combat lumen goes to the bank win or lose', () => {
  const g = setup(['ledger', 'mint'], { advanced: true }); g.submit('ledger', { leader: 'ledger0', dial: 5, lumen: 5 }); g.submit('mint', { leader: 'mint0', dial: 2.5, lumen: 0 });
  assert.equal(g.S.lumen.ledger, 15); assert.equal(g.S.lastBattle.winner, 'ledger');
});
test('starred crews: Gilded Guard count single against the Wardens, Divers count double', () => {
  const g = bench(['mint', 'warden'], { adv: true }); g.put2('mint', 'R:2', 0, 3); g.put2('warden', 'R:2', 0, 3); g.S.phase = 'battle'; g.go(g.battleRound());
  assert.equal(g.ask('mint').starVal, 1); assert.equal(g.ask('warden').starVal, 2);
});
test('hostages: random, returned after one battle, and still loyal to their owner', () => {
  const g = setup(['ledger', 'mint'], { adv: true }); g.S.captives = { mint0: 'ledger' };
  assert.ok(!g.ask('mint').leaders.includes('mint0')); g.submit('ledger', { leader: 'mint0', dial: 5 }); g.submit('mint', { leader: 'mint1', dial: 1 });
  assert.equal(g.ask('mint').kind, 'treachery'); g.submit('mint', { call: false });
  assert.equal(g.ask('ledger').kind, 'capture'); g.submit('ledger', { take: true }); const l = g.ask('ledger').leader; g.submit('ledger', { kill: true });
  assert.ok(g.S.dead.includes(l)); assert.equal(g.S.lumen.ledger, 22); if (l !== 'mint0') assert.equal(g.S.captives.mint0, undefined);
});
