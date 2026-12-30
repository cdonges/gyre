// Gyre rules engine. The game is a generator that yields questions ("asks") for one or more players.
// Everything is deterministic given (config, seed, inputs), so a saved game is just its input log.
import { FACTIONS, LEADERS, CARDS, KINDS, TERR, TIDS, HAVENS, STILL, BLOOMS, isUndertow, START, WARDEN_START, DOTS, SEATING, MAX_TURNS, WALL } from '../shared/data.js';
import * as R from '../shared/rules.js';
import { raw } from '../shared/names.js';
const plain = s => String(s || '').replace(/[\u0001\u0002]/g, '').trim();
const { key, unkey, size, allied, alliesOf, tokensIn, present, canEnter } = R;

export class RuleError extends Error {}
const no = m => { throw new RuleError(m); };
const int = (v, lo, hi, what = 'Number') => (Number.isInteger(v) && v >= lo && v <= hi ? v : no(`${what} must be between ${lo} and ${hi}.`));
const kind = id => CARDS[id]?.kind;
const cname = id => CARDS[id].name + (CARDS[id].name === KINDS[kind(id)].name ? '' : ` (${KINDS[kind(id)].name})`);
const fname = f => FACTIONS[f].name;
const lname = l => LEADERS[l]?.name;
const tname = t => TERR[t].name;
const crews = g => { const c = size(g); return `${c} crew${c === 1 ? '' : 's'}${g.s ? ` (${g.s} starred)` : ''}`; };
export const VOICES = ['blade', 'mail', 'venom', 'antidote', 'lance', 'curio'];

export class Game {
  constructor({ factions, opts = {}, seed = 1, bots = [] }) {
    if (factions.length < 2 || factions.length > 6 || new Set(factions).size !== factions.length) no('Gyre needs 2 to 6 different factions.');
    opts = { ...opts };
    if (opts.advanced) opts.flow = true;
    if (!factions.includes('warden')) opts.weather = false;
    this.config = { factions: [...factions], opts, seed, bots: [...bots] };
    this.inputs = [];
    const per = v => Object.fromEntries(factions.map(f => [f, typeof v === 'function' ? v(f) : v]));
    this.S = {
      order: [...factions], opts, bots: [...bots], rng: seed >>> 0, turn: 0, phase: 'setup',
      dots: Object.fromEntries(factions.map((f, i) => [f, DOTS[SEATING[factions.length][i]]])),
      turnOrder: [...factions], board: {}, pools: {}, storm: 0, wallDown: false, alliances: [], hostile: [],
      lumen: per(f => FACTIONS[f].start), hands: per(() => []), pledges: {},
      reserves: per(f => { const s = opts.adv ? FACTIONS[f].stars || 0 : 0; return { n: 20 - s, s }; }),
      tanks: per(() => ({ n: 0, s: 0 })),
      dead: [], captives: {}, used: {}, cycle: {}, turncoats: per(() => []), loyal: per(() => []), prophecy: null,
      deck: [], discard: [], removed: [], bloomDeck: [], bloomDiscard: [], last: [null, null], tows: [],
      marker: null, wheelers: null, auction: null, battle: null, parley: null, turnF: null, peek: false, sight: false,
      losses: 0, conjTurn: null, conjUsed: 0, conjDead: false,
      log: [], chat: [], deals: [], notes: per(() => []), over: null, lastBattle: null, dial: null, seq: 0,
    };
    this.stack = [{ gen: this.run(), pending: null }];
    this.pump();
  }

  // ---------- driver ----------
  get top() { return this.stack[this.stack.length - 1]; }
  pump(answers) {
    let val = answers;
    while (this.stack.length) {
      const fr = this.top;
      const r = fr.gen.next(val); val = undefined;
      if (r.done) {
        this.stack.pop();
        if (!this.stack.length) return;
        this.recheck();
        if (!this.ready()) return;
        val = this.collect();
        continue;
      }
      if (!Object.keys(r.value).length) { val = {}; continue; }
      fr.pending = { asks: r.value, answers: {}, id: ++this.S.seq };
      return;
    }
  }
  // Something changed while players were deciding: drop answers that are no longer legal.
  recheck() {
    const p = this.top?.pending; if (!p) return;
    for (const f of Object.keys(p.answers)) try { p.answers[f] = p.asks[f].check(p.raw?.[f] ?? p.answers[f]); } catch { delete p.answers[f]; }
  }
  ready() { const p = this.top.pending; return p && Object.keys(p.asks).every(f => f in p.answers); }
  collect() { const a = this.top.pending.answers; this.top.pending = null; return a; }
  waiting() { const p = this.top?.pending; return p ? Object.keys(p.asks).filter(f => !(f in p.answers)) : []; }

  submit(f, ans) {
    const p = this.top?.pending;
    if (!p || !p.asks[f] || f in p.answers) no('There is nothing for you to decide right now.');
    const ok = p.asks[f].check(ans ?? {});
    (p.raw ??= {})[f] = ans ?? {};
    p.answers[f] = ok === undefined ? ans : ok;
    this.inputs.push([f, 'a', ans ?? {}]);
    if (this.ready()) this.pump(this.collect());
  }
  op(f, o) {
    const fn = this['op_' + o?.op];
    if (!fn || this.S.over && o.op !== 'chat') no('You cannot do that now.');
    const g = fn.call(this, f, o);
    this.inputs.push([f, 'o', o]);
    if (g && g.next) { this.stack.push({ gen: g, pending: null }); this.pump(); } else if (this.top?.pending) {
      this.recheck();
      if (this.ready()) this.pump(this.collect());
    }
  }
  static replay(config, inputs) {
    const g = new Game(config);
    for (const [f, k, v] of inputs) k === 'a' ? g.submit(f, v) : g.op(f, v);
    return g;
  }

  // ---------- small helpers ----------
  rand(n) { let t = (this.S.rng = (this.S.rng + 0x6D2B79F5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * n); }
  shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = this.rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  // `shown` marks lines the browser already shows elsewhere, such as in the battle window, so they get no popup.
  log(text, cls, shown) {
    // Written with singular verbs; the browser adjusts them for factions marked plural in names.json.
    this.S.log.push({ i: this.S.log.length, turn: this.S.turn, text, cls, shown });
  }
  note(f, text) { this.S.notes[f]?.push({ turn: this.S.turn, text }); }
  in(f) { return this.S.order.includes(f); }
  *one(f, ask) { return (yield { [f]: ask })[f]; }

  limit(f) { return f === 'ledger' ? 8 : 4; }
  drawCard() {
    const S = this.S;
    if (!S.deck.length) { S.deck = this.shuffle(S.discard); S.discard = []; if (S.deck.length) this.log('The Intrigue discards are reshuffled.'); }
    return S.deck.pop();
  }
  discard(f, ids) { for (const id of ids) { const h = this.S.hands[f], i = h.indexOf(id); if (i < 0) no('You do not hold that card.'); h.splice(i, 1); this.S.discard.push(id); } }
  has(f, k) { return this.S.hands[f].find(id => kind(id) === k); }

  put(f, k, g) { const c = (this.S.board[k] ??= {}), x = (c[f] ??= { n: 0, s: 0 }); x.n += g.n; x.s += g.s; }
  take(f, k, g) {
    const x = this.S.board[k]?.[f];
    if (!x || x.n < g.n || x.s < g.s) no('You do not have those crews there.');
    x.n -= g.n; x.s -= g.s;
    if (!size(x)) delete this.S.board[k][f];
    if (!Object.keys(this.S.board[k]).length) delete this.S.board[k];
  }
  drown(f, k, g) { this.take(f, k, g); this.S.tanks[f].n += g.n; this.S.tanks[f].s += g.s; }
  drownAll(f, t) { let c = 0; for (const s of R.SECTORS[t]) { const g = this.S.board[key(t, s)]?.[f]; if (g) { c += size(g); this.drown(f, key(t, s), { ...g }); } } return c; }
  group(a, have) {
    const g = { n: int(a?.n ?? 0, 0, 20, 'Crews'), s: int(a?.s ?? 0, 0, 20, 'Starred crews') };
    if (!size(g)) no('Choose at least one crew.');
    if (!have || g.n > have.n || g.s > have.s) no('You do not have that many crews there.');
    return g;
  }
  node(k) { return R.NODES.includes(k) ? k : no('That is not a place on the chart.'); }

  pledgeFrom(g, f) { return Math.min(this.S.pledges[g]?.[f] || 0, this.S.lumen[g]); }
  helpers(f, use) { return alliesOf(this.S, f).filter(g => use !== 'revive' || g === 'mint'); }
  capacity(f, use) { return this.S.lumen[f] + this.helpers(f, use).reduce((s, g) => s + this.pledgeFrom(g, f), 0); }
  pay(f, amt, to, use) {
    const S = this.S;
    if (this.capacity(f, use) < amt) no('You cannot afford that.');
    let left = amt;
    for (const g of this.helpers(f, use)) { const x = Math.min(left, this.pledgeFrom(g, f)); if (x) { S.lumen[g] -= x; S.pledges[g][f] -= x; left -= x; this.log(`${fname(g)} pays ${x} toward ${fname(f)}’s costs.`); } }
    S.lumen[f] -= left;
    if (to) S.lumen[to] += amt;
  }

  // ---------- Vetoes ----------
  vetoCards(f) { return this.S.hands[f].filter(id => kind(id) === 'veto' || (f === 'masque' && kind(id) === 'curio' && (this.S.opts.adv || this.S.opts.special))); }
  // Offer everyone but the owner a chance to cancel a power. Returns true if it was cancelled.
  *window(power, owner, label, detail) {
    if (!this.in(owner)) return false;
    const hold = this.S.turnOrder.filter(f => f !== owner && this.vetoCards(f).length);
    if (!hold.length) return false;
    const ans = yield Object.fromEntries(hold.map(f => [f, {
      kind: 'veto', data: () => ({ power, owner, label, detail, cards: this.vetoCards(f) }),
      check: a => { if (a.card == null) return { card: null }; if (!this.vetoCards(f).includes(a.card)) no('That card cannot be used as a Veto.'); return { card: a.card }; },
    }]));
    for (const f of hold) if (ans[f].card != null && this.vetoCards(f).includes(ans[f].card)) {
      this.log(`${fname(f)} plays a Veto against ${fname(owner)}: ${label}.`, 'veto');
      if (yield* this.spendVeto(f, ans[f].card)) return true;
    }
    return false;
  }
  *spendVeto(f, card) {
    const curio = kind(card) === 'curio';
    this.discard(f, [card]);
    if (curio && (yield* this.window('curio', f, 'using a Curio as a Veto'))) { this.log('The Curio is just a Curio after all. Both cards are discarded.', 'veto'); return false; }
    return true;
  }

  // ---------- the game ----------
  *run() {
    const S = this.S;
    yield* this.setup();
    for (S.turn = 1; S.turn <= MAX_TURNS; S.turn++) {
      this.log(`Turn ${S.turn}`, 'turn', true);
      S.used = {}; S.tows = []; S.hostile = S.hostile.filter(t => size(tokensIn(S, t, 'masque')));
      yield* this.stormRound();
      yield* this.bloomRound();
      yield* this.biddingRound();
      yield* this.movementRound();
      yield* this.battleRound();
      this.collectionRound();
      if (this.checkWin()) return;
    }
    S.turn = MAX_TURNS;
    this.finish();
  }

  *setup() {
    const S = this.S;
    if (this.in('masque')) {
      const others = S.order.filter(f => f !== 'masque');
      S.prophecy = yield* this.one('masque', {
        kind: 'prophecy', data: () => ({ others, turns: MAX_TURNS }),
        check: a => { if (!others.includes(a.f)) no('Choose another player.'); return { f: a.f, turn: int(a.turn, 1, MAX_TURNS, 'Turn') }; },
      });
      this.log('The Masque seals an envelope.');
    }
    const pile = this.shuffle(Object.keys(LEADERS).filter(l => this.in(LEADERS[l].f)));
    const drawn = Object.fromEntries(S.order.map(f => [f, pile.splice(0, 4)]));
    const asks = {};
    for (const f of S.order) {
      const rivals = drawn[f].filter(l => LEADERS[l].f !== f);
      // Nobody else can have drawn these, so they can never betray their owner.
      S.loyal[f] = drawn[f].filter(l => LEADERS[l].f === f);
      if (f === 'ledger') { S.turncoats[f] = rivals; continue; }
      if (!rivals.length) continue;
      asks[f] = { kind: 'turncoat', data: () => ({ drawn: drawn[f], rivals }), check: a => (rivals.includes(a.leader) ? { leader: a.leader } : no('Choose a rival leader you drew.')) };
    }
    const picks = yield asks;
    for (const f in picks) S.turncoats[f] = [picks[f].leader];
    for (const f of S.order) for (const [t, n] of Object.entries(START[f])) {
      if (f === 'masque' && S.opts.adv) continue;
      this.muster(f, key(t, R.SECTORS[t][0]), { n, s: 0 });
    }
    S.deck = this.shuffle(CARDS.map(c => c.id));
    for (const f of S.order) for (let i = 0; i < (f === 'ledger' ? 2 : 1); i++) S.hands[f].push(this.drawCard());
    S.bloomDeck = this.shuffle([...BLOOMS]);
    if (this.in('warden')) {
      const nodes = WARDEN_START.flatMap(t => R.SECTORS[t].map(s => key(t, s)));
      const a = yield* this.one('warden', {
        kind: 'place', data: () => ({ nodes, total: 10, stars: S.reserves.warden.s }),
        check: a => {
          const out = []; let n = 0, s = 0;
          for (const p of Array.isArray(a.groups) ? a.groups : no('Place your crews.')) {
            if (!nodes.includes(p.at)) no('Your crews start in Rootholm, Tanglestone or the Ribs.');
            const g = this.group(p, S.reserves.warden); n += g.n; s += g.s; out.push({ at: p.at, ...g });
          }
          if (n + s !== 10 || s > S.reserves.warden.s) no('Place exactly 10 crews.');
          return { groups: out };
        },
      });
      for (const g of a.groups) this.muster('warden', g.at, g);
      this.log('The Kelp Wardens takes the first places on the reefs.');
    }
    if (this.in('masque') && S.opts.adv) {
      const a = yield* this.one('masque', { kind: 'infiltrate', data: () => ({}), check: a => ({ at: this.node(a.at) }) });
      this.muster('masque', a.at, { n: 1, s: 0 });
      this.log(`A member of the Masque turns up in ${tname(unkey(a.at).t)}.`);
    }
  }
  muster(f, k, g) { const r = this.S.reserves[f]; if (r.n < g.n || r.s < g.s) no('Not enough crews in reserve.'); r.n -= g.n; r.s -= g.s; this.put(f, k, g); }

  // ---------- 1. squall ----------
  *stormRound() {
    const S = this.S; S.phase = 'storm';
    let move;
    const dialBoth = function* (fs, lo, hi) {
      const a = yield Object.fromEntries(fs.map(f => [f, { kind: 'dial', data: () => ({ lo, hi }), check: a => ({ n: int(a.n, lo, hi, 'The dial') }) }]));
      this.log(`${fs.map(f => `${fname(f)} dials ${a[f].n}`).join(', ')}.`);
      return fs.reduce((s, f) => s + a[f].n, 0);
    }.bind(this);
    if (S.turn === 1) {
      const by = [...S.order].sort((a, b) => S.dots[a] - S.dots[b]);
      S.wheelers = [by[0], by[by.length - 1]];
      move = yield* dialBoth(S.wheelers, 0, 20);
    } else {
      const f = S.order.find(x => this.has(x, 'barometer') !== undefined);
      let forced = null;
      if (f) {
        const a = yield* this.one(f, { kind: 'barometer', data: () => ({}), check: a => (a.n == null ? { n: null } : { n: int(a.n, 0, 10, 'The squall') }) });
        const c = this.has(f, 'barometer');
        if (a.n != null && c !== undefined) { this.discard(f, [c]); forced = a.n; this.log(`${fname(f)} plays the Barometer and moves the squall ${a.n}.`, 'card'); }
      }
      if (forced != null) move = forced;
      else if (S.opts.weather) { move = S.marker; this.log(`The squall marker shows ${move}.`); }
      else move = yield* dialBoth(S.wheelers, 1, 3);
    }
    yield* this.chargeWindow();
    this.moveStorm(move);
    if (S.opts.weather) { S.marker = 1 + this.rand(6); this.note('warden', `Next turn the squall will move ${S.marker}.`); }
    S.turnOrder = [...S.order].sort((a, b) => ((S.dots[a] - S.storm + 17) % 18) - ((S.dots[b] - S.storm + 17) % 18));
    this.log(`${fname(S.turnOrder[0])} will act first.`);
  }
  *chargeWindow() {
    const S = this.S, near = f => [WALL, ...R.TADJ[WALL]].some(t => size(tokensIn(S, t, f)));
    const f = S.order.find(x => this.has(x, 'charge') !== undefined);
    if (!f || !near(f)) return;
    const a = yield* this.one(f, { kind: 'charge', data: () => ({}), check: a => ({ use: !!a.use }) });
    const c = this.has(f, 'charge');
    if (!a.use || c === undefined || !near(f)) return;
    S.hands[f] = S.hands[f].filter(x => x !== c); S.removed.push(c); S.wallDown = true;
    this.log(`${fname(f)} blows the Breakwater apart! The Lagoon, Lanternmouth and Inkwharf are open to the squall.`, 'boom');
    for (const g of S.order) { const n = this.drownAll(g, WALL); if (n) this.log(`${fname(g)} loses ${n} on the Breakwater.`); }
  }
  moveStorm(n) {
    const S = this.S;
    for (let i = 0; i < n; i++) {
      S.storm = (S.storm + 1) % 18;
      for (const t of TIDS) {
        if (t === STILL || !R.SECTORS[t].includes(S.storm)) continue;
        if (S.pools[t] && TERR[t].bloom[0] === S.storm) { this.log(`The squall scatters ${S.pools[t]} lumen in ${tname(t)}.`); delete S.pools[t]; }
        if (R.exposed(S, t)) for (const f of S.order) {
          const g = S.board[key(t, S.storm)]?.[f]; if (!g) continue;
          const lost = this.stormLoss(f, g);
          this.drown(f, key(t, S.storm), lost); this.log(`The squall takes ${crews(lost)} of ${fname(f)} in ${tname(t)}.`, 'key');
        }
      }
    }
    this.log(`The squall ${n ? `moves ${n}` : 'holds still'}.`);
  }
  stormLoss(f, g) {
    if (f !== 'warden' || !this.S.opts.adv) return { ...g };
    const k = Math.ceil(size(g) / 2), n = Math.min(g.n, k); return { n, s: k - n };
  }

  // ---------- 2. bloom ----------
  drawBloom() {
    const S = this.S;
    if (!S.bloomDeck.length) { S.bloomDeck = this.shuffle(S.bloomDiscard); S.bloomDiscard = []; this.log('The Bloom deck is reshuffled.'); }
    return S.bloomDeck.pop();
  }
  *bloomRound() {
    const S = this.S; S.phase = 'bloom'; S.peek = false;
    const aside = [];
    for (let pile = 0; pile < (S.opts.advanced ? 2 : 1); pile++) {
      let tows = 0;
      for (;;) {
        const c = this.drawBloom();
        if (isUndertow(c)) {
          if (S.turn === 1) { aside.push(c); continue; }
          S.bloomDiscard.push(c); tows++;
          if (tows === 1) {
            this.log(`The Undertow rises${S.last[pile] ? ` in ${tname(S.last[pile])}` : ''}!`, 'boom');
            if (S.last[pile]) this.surface(S.last[pile]);
            if (!S.opts.noAlliances) yield* this.parleyRound();
            if (S.last[pile]) yield* this.undertow(S.last[pile], true);
          } else if (S.opts.adv && this.in('warden')) {
            if (yield* this.window('undertow2', 'warden', 'placing an extra Undertow')) continue;
            const a = yield* this.one('warden', { kind: 'tow', data: () => ({ optional: true }), check: a => (a.t == null ? { t: null } : { t: TERR[a.t] ? a.t : no('Choose a territory.') }) });
            if (a.t) { this.log(`The Kelp Wardens sends another Undertow to ${tname(a.t)}.`, 'boom'); yield* this.undertow(a.t, true); }
          } else this.log('Another Undertow passes without effect.');
          continue;
        }
        S.bloomDiscard.push(c);
        const [sec, amt] = TERR[c].bloom;
        if (sec === S.storm) this.log(`A bloom in ${tname(c)} is lost to the squall.`);
        else { S.pools[c] = (S.pools[c] || 0) + amt; this.log(`${amt} lumen appears in ${tname(c)}.`, 'bloom key'); }
        S.last[pile] = c;
        break;
      }
    }
    if (aside.length) { S.bloomDeck.push(...aside); this.shuffle(S.bloomDeck); }
  }
  // Territories an Undertow has struck this turn, for the chart.
  surface(t) { if (!this.S.tows.includes(t)) this.S.tows.push(t); }
  *undertow(t, ride) {
    const S = this.S; this.surface(t);
    if (S.pools[t]) { this.log(`${S.pools[t]} lumen is dragged under.`); delete S.pools[t]; }
    if (TERR[t].type === 'open') for (const f of S.order) {
      if (f === 'warden' || allied(S, f, 'warden')) continue;
      const n = this.drownAll(f, t); if (n) this.log(`${fname(f)} loses ${n} to the Undertow.`, 'key');
    }
    if (!size(tokensIn(S, t, 'warden'))) return;
    if (TERR[t].type === 'open' && (yield* this.window('undertow', 'warden', `riding the Undertow in ${tname(t)}`))) { this.log(`The Kelp Wardens loses ${this.drownAll('warden', t)}.`); return; }
    if (!ride) return;
    const dests = () => R.NODES.filter(k => unkey(k).t !== t && R.canLand(S, 'warden', k, false));
    const a = yield* this.one('warden', {
      kind: 'ride', data: () => ({ from: t, have: tokensIn(S, t, 'warden'), dests: dests() }),
      check: a => { if (a.to == null) return { to: null }; if (!dests().includes(a.to)) no('The Undertow cannot take you there.'); return { to: a.to, ...this.group(a, tokensIn(S, t, 'warden')) }; },
    });
    if (!a.to) return;
    let { n, s } = a;
    for (const sec of R.SECTORS[t]) { const g = S.board[key(t, sec)]?.warden; if (!g) continue; const x = { n: Math.min(n, g.n), s: Math.min(s, g.s) }; this.take('warden', key(t, sec), x); n -= x.n; s -= x.s; }
    const before = this.others('warden', unkey(a.to).t);
    this.put('warden', a.to, a);
    this.log(`The Kelp Wardens rides the Undertow to ${tname(unkey(a.to).t)} with ${crews(a)}.`);
    yield* this.arrived('warden', unkey(a.to).t, before);
  }
  others(f, t) { return { had: size(tokensIn(this.S, t, f)) > 0, others: R.occupants(this.S, t).filter(x => x !== f) }; }

  *parleyRound() {
    const S = this.S, prev = S.phase; S.phase = 'parley'; S.parley = { proposals: [], next: 1, asked: [] };
    this.log('Parley: alliances may be made and broken.', 'key');
    yield Object.fromEntries(S.order.map(f => [f, { kind: 'parley', data: () => ({}), check: () => ({ done: true }) }]));
    S.parley = null; S.phase = prev;
    this.log(S.alliances.length ? `Alliances: ${S.alliances.map(m => m.map(fname).join(' + ')).join('; ')}.` : 'Nobody is allied.');
  }
  unready(fs) { const p = this.stack[0].pending; for (const f of fs) if (p?.asks[f]?.kind === 'parley') { delete p.answers[f]; delete p.raw?.[f]; } }
  inParley() { if (!this.S.parley || this.stack.length > 1) no('Alliances can only change during a parley.'); }
  leaveAlliance(f) { const S = this.S; S.alliances = S.alliances.map(m => m.filter(x => x !== f)).filter(m => m.length > 1); }
  op_propose(f, { members }) {
    this.inParley(); const S = this.S;
    members = [...new Set([f, ...(Array.isArray(members) ? members : [])])];
    if (members.length < 2 || members.some(m => !this.in(m))) no('Choose at least one other player.');
    S.parley.proposals = S.parley.proposals.filter(p => p.by !== f);
    if (!S.parley.asked.includes(f)) S.parley.asked.push(f);
    S.parley.proposals.push({ id: S.parley.next++, by: f, members, yes: [f] });
    this.log(`${fname(f)} proposes an alliance: ${members.map(fname).join(' + ')}.`);
    this.unready(members);
  }
  op_accept(f, { id }) {
    this.inParley(); const S = this.S, p = S.parley.proposals.find(x => x.id === id);
    if (!p || !p.members.includes(f)) no('That proposal is gone.');
    if (!p.yes.includes(f)) p.yes.push(f);
    if (p.yes.length < p.members.length) return;
    for (const m of p.members) this.leaveAlliance(m);
    S.alliances.push([...p.members]);
    S.parley.proposals = S.parley.proposals.filter(x => !x.members.some(m => p.members.includes(m)));
    this.log(`${p.members.map(fname).join(' + ')} are now allied.`, 'bloom key');
  }
  op_decline(f, { id }) { this.inParley(); const P = this.S.parley, p = P.proposals.find(x => x.id === id); if (!p || !p.members.includes(f)) no('That proposal is gone.'); P.proposals = P.proposals.filter(x => x !== p); this.log(`${fname(f)} declines an alliance.`); }
  op_leave(f) { this.inParley(); if (!alliesOf(this.S, f).length) no('You are not in an alliance.'); this.leaveAlliance(f); this.log(`${fname(f)} breaks from their alliance.`, 'boom'); }

  // ---------- 3. bidding ----------
  *biddingRound() {
    const S = this.S; S.phase = 'bidding';
    for (const f of S.turnOrder) if (S.lumen[f] === 0 || (f === 'masque' && S.opts.adv && S.turn >= 2)) { S.lumen[f] += 2; this.log(`${fname(f)} collects 2 lumen in Alms.`); }
    const can = f => S.hands[f].length < this.limit(f);
    const count = S.order.filter(can).length, row = [];
    for (let i = 0; i < count; i++) { const c = this.drawCard(); if (c === undefined) break; row.push(c); }
    if (!row.length) return;
    this.log(`${row.length} card${row.length > 1 ? 's' : ''} up for auction.`);
    S.sight = this.in('seer') && !(yield* this.window('foresight-bid', 'seer', 'seeing this turn’s auction cards'));
    let opener = S.turnOrder.find(can), idx = 0;
    const next = f => { let i = S.turnOrder.indexOf(f); for (let k = 0; k < S.order.length; k++) { i = (i + 1) % S.order.length; if (can(S.turnOrder[i])) return S.turnOrder[i]; } return null; };
    while (idx < row.length) {
      if (!opener || !can(opener)) opener = next(opener ?? S.turnOrder[0]);
      if (!opener) break;
      const au = S.auction = { card: row[idx], idx: idx + 1, total: row.length, high: null, turn: opener, passed: [] };
      while (au.passed.length < S.order.filter(can).length - (au.high ? 1 : 0)) {
        const f = au.turn;
        const a = yield* this.one(f, {
          kind: 'bid', data: () => ({ min: (au.high?.amt || 0) + 1, max: this.capacity(f, 'bid'), vetoes: this.vetoCards(f), card: f === 'seer' && S.sight ? au.card : null }),
          check: a => {
            if (a.bid == null || a.bid === 0) return { bid: null };
            const veto = a.veto ?? null;
            if (veto != null && !this.vetoCards(f).includes(veto)) no('That card cannot be used as a Veto.');
            int(a.bid, (au.high?.amt || 0) + 1, veto != null ? 99 : Math.max(0, this.capacity(f, 'bid')), 'Your bid');
            return { bid: a.bid, veto };
          },
        });
        if (a.bid == null) { au.passed.push(f); this.log(`${fname(f)} passes.`, 'minor', true); } else { au.high = { f, amt: a.bid, veto: a.veto }; au.passed = []; this.log(`${fname(f)} bids ${a.bid}.`, 'minor', true); }
        au.turn = next(f);
      }
      if (!au.high) { this.log('Nobody wants it. The remaining cards go back on the deck.'); break; }
      const { f, amt, veto } = au.high;
      let free = false;
      if (veto != null) { this.log(`${fname(f)} plays a Veto to take the card without paying.`, 'veto'); free = yield* this.spendVeto(f, veto); }
      if (!free && this.capacity(f, 'bid') < amt) {
        this.log(`${fname(f)} cannot pay, so the card is auctioned again.`); continue;
      }
      if (!free) this.pay(f, amt, f !== 'mint' && this.in('mint') ? 'mint' : null, 'bid');
      S.hands[f].push(au.card); S.auction = { ...au, card: null, turn: null };
      this.note(f, `You bought ${cname(au.card)}.`);
      if (S.sight) this.note('seer', `${fname(f)} bought ${cname(au.card)}.`);
      this.log(`${fname(f)} buys card ${idx + 1} for ${free ? 'nothing' : amt}.`);
      idx++;
      if (f === 'ledger' && S.hands.ledger.length < 8 && !(yield* this.window('freecard', 'ledger', 'drawing a free card'))) {
        const c = this.drawCard(); if (c !== undefined) { S.hands.ledger.push(c); this.note('ledger', `Your free card is ${cname(c)}.`); this.log('The Black Ledger draws a free card.'); }
      }
      opener = next(opener);
    }
    S.deck.push(...row.slice(idx).reverse());
    S.auction = null; S.sight = false;
  }

  // ---------- 4. revival and movement ----------
  reviveCost(f, c) { return Math.max(0, c - FACTIONS[f].free) * 2; }
  *movementRound() {
    const S = this.S; S.phase = 'revival';
    const mk = f => ({
      kind: 'revive', data: () => ({ have: S.tanks[f], free: FACTIONS[f].free, max: 3, funds: this.capacity(f, 'revive') }),
      check: a => {
        const g = { n: int(a.n ?? 0, 0, 3, 'Crews'), s: int(a.s ?? 0, 0, 1, 'Starred crews') };
        if (size(g) > 3) no('You can revive at most 3 crews a turn.');
        if (g.n > S.tanks[f].n || g.s > S.tanks[f].s) no('You do not have that many crews to revive.');
        if (this.reviveCost(f, size(g)) > this.capacity(f, 'revive')) no('You cannot afford that.');
        return g;
      },
    });
    const who = S.turnOrder.filter(f => size(S.tanks[f]));
    const asks = Object.fromEntries(who.map(f => [f, mk(f)]));
    const ans = yield asks;
    for (const f of who) {
      let g = ans[f];
      try { g = asks[f].check(g); } catch { g = yield* this.one(f, mk(f)); }
      if (!size(g)) continue;
      this.pay(f, this.reviveCost(f, size(g)), null, 'revive');
      this.recover(f, g); this.log(`${fname(f)} revives ${crews(g)}.`);
    }

    S.phase = 'movement';
    if (this.in('seer') && !(yield* this.window('foresight-deck', 'seer', 'seeing the next Bloom card'))) {
      if (!S.bloomDeck.length) { S.bloomDeck = this.shuffle(S.bloomDiscard); S.bloomDiscard = []; }
      S.peek = true; const c = S.bloomDeck.at(-1);
      this.note('seer', `The next Bloom card is ${isUndertow(c) ? 'an Undertow' : tname(c)}.`);
    }
    if (this.in('masque') && S.opts.adv) {
      const shared = () => TIDS.filter(t => t !== STILL && size(tokensIn(S, t, 'masque')) && R.occupants(S, t).length > 1);
      S.hostile = [];
      if (shared().length) {
        const a = yield* this.one('masque', { kind: 'unmask', data: () => ({ terrs: shared() }), check: a => ({ terrs: (a.terrs || []).every(t => shared().includes(t)) ? [...new Set(a.terrs || [])] : no('You can only unmask where you share a territory.') }) });
        S.hostile = a.terrs;
        for (const t of a.terrs) this.log(`The Masque drops the act in ${tname(t)}.`);
      }
    }
    const flexible = S.opts.adv && this.in('ferry') && !(yield* this.window('ferry-order', 'ferry', 'choosing when to move'));
    let gone = false;
    for (const f of S.turnOrder) {
      if (flexible && f === 'ferry') continue;
      if (flexible && !gone) {
        const a = yield* this.one('ferry', { kind: 'cutin', data: () => ({ before: f }), check: a => ({ now: !!a.now }) });
        if (a.now) { gone = true; yield* this.playTurn('ferry'); }
      }
      yield* this.playTurn(f);
    }
    if (flexible && !gone) yield* this.playTurn('ferry');
    S.turnF = null;
  }
  recover(f, g) { const S = this.S; S.tanks[f].n -= g.n; S.tanks[f].s -= g.s; S.reserves[f].n += g.n; S.reserves[f].s += g.s; }

  // Leader revival opens once every leader is lost, and lasts until each has come back once.
  roster(f) { return Object.keys(LEADERS).filter(l => LEADERS[l].f === f); }
  isDead(l) { return this.S.dead.includes(l); }
  kill(l) { if (!this.isDead(l)) this.S.dead.push(l); delete this.S.captives[l]; }
  // Pure: views call this, so it must never change the game. raise() records progress through the cycle.
  cycleOf(f) {
    const S = this.S; if (S.cycle[f]?.length) return S.cycle[f];
    const all = this.roster(f);
    if (all.some(l => !this.isDead(l) && !S.captives[l])) return [];
    return [...all.filter(l => this.isDead(l)), ...(f === 'seer' && S.conjDead ? ['conj'] : [])];
  }
  revivable(f) { return this.cycleOf(f).filter(l => (l === 'conj' ? this.S.conjDead : this.isDead(l))); }
  raise(f, l) {
    const S = this.S;
    S.cycle[f] = this.cycleOf(f).filter(x => x !== l);
    if (l === 'conj') S.conjDead = false; else S.dead = S.dead.filter(x => x !== l);
    if (S.phase === 'battle' && l !== 'conj') S.used[l] = '-';
  }
  leaderCost(l) { return l === 'conj' ? 2 : LEADERS[l].v; }

  *playTurn(f) {
    const S = this.S, st = { shipped: false, moved: false, f }; S.turnF = f; S.step = st;
    const board = (k) => S.board[k]?.[f];
    const guildlike = () => f === 'ferry' || allied(S, f, 'ferry');
    const check = a => {
      if (a.a === 'end') {
        if (a.leader == null) return { a: 'end' };
        if (!this.revivable(f).includes(a.leader)) no('You cannot revive that leader now.');
        if (this.leaderCost(a.leader) > this.capacity(f, 'revive')) no('You cannot afford that.');
        return { a: 'end', leader: a.leader };
      }
      if (a.a === 'ship') {
        if (st.shipped) no('You have already shipped this turn.');
        if (st.moved || st.shippedLocked) no('Shipping comes before moving.');
        const mode = a.mode || 'in';
        if (!['in', 'cross', 'out'].includes(mode) || (mode !== 'in' && !guildlike())) no('Only the Ferrymen and their allies can ship that way.');
        const veto = a.veto ?? null;
        if (veto != null && (mode !== 'in' || halfNow() || f === 'warden' || !this.vetoCards(f).includes(veto))) no('You cannot use a Veto on that shipment.');
        const g = this.group(a, mode === 'in' ? S.reserves[f] : board(this.node(a.from)));
        if (mode !== 'out') {
          this.node(a.to);
          if (mode === 'cross' && unkey(a.to).t === unkey(a.from).t) no('Ship to a different territory.');
          if (!R.canLand(S, f, a.to, mode === 'in')) no('You cannot land there.');
        }
        const cost = R.shipCost(S, f, mode, mode === 'out' ? null : unkey(a.to).t, size(g), veto != null);
        if (cost > this.capacity(f, 'ship')) no(`That costs ${cost} lumen, which is more than you have.`);
        return { a: 'ship', mode, ...g, from: a.from, to: a.to, veto, cost };
      }
      if (a.a === 'move') {
        const wind = !!a.wind;
        if (wind ? this.has(f, 'wind') === undefined : st.moved) no(wind ? 'You do not hold Fair Wind.' : 'You have already moved this turn.');
        const g = this.group(a, board(this.node(a.from)));
        if (!R.reach(S, f, a.from).has(a.to)) no('Your crews cannot reach that.');
        return { a: 'move', ...g, from: a.from, to: a.to, wind };
      }
      no('Choose something to do.');
    };
    const halfNow = () => R.halfRate(S, f);
    for (;;) {
      const a = yield* this.one(f, {
        kind: 'turn', check,
        data: () => ({ shipped: st.shipped || st.moved || !!st.shippedLocked, moved: st.moved, wind: this.has(f, 'wind') !== undefined, funds: this.capacity(f, 'ship'), guild: guildlike(), vetoes: halfNow() || f === 'warden' ? [] : this.vetoCards(f), leaders: this.revivable(f).map(l => ({ id: l, cost: this.leaderCost(l) })), reviveFunds: this.capacity(f, 'revive') }),
      });
      if (a.a === 'end') {
        if (a.leader) { this.pay(f, this.leaderCost(a.leader), null, 'revive'); this.raise(f, a.leader); this.log(`${fname(f)} revives ${lname(a.leader) || 'the Conjunction'}.`); }
        break;
      }
      if (a.a === 'ship') { st.due = a.cost; yield* this.ship(f, a, st); st.due = 0; continue; }
      if (a.wind) { this.discard(f, [this.has(f, 'wind')]); this.log(`${fname(f)} catches a Fair Wind.`, 'card'); } else st.moved = true;
      if (a.wind) st.shippedLocked = true;
      const t = unkey(a.to).t, before = this.others(f, t);
      this.take(f, a.from, a); this.put(f, a.to, a);
      this.log(`${fname(f)} moves ${crews(a)} from ${tname(unkey(a.from).t)} to ${tname(t)}.`);
      yield* this.arrived(f, t, before);
    }
    S.step = null;
  }
  *ship(f, a, st) {
    const S = this.S, g = { n: a.n, s: a.s }, t = a.to && unkey(a.to).t;
    if (a.veto != null) {
      this.log(`${fname(f)} plays a Veto to ship at half price.`, 'veto');
      if (!(yield* this.spendVeto(f, a.veto))) return;
    }
    st.shipped = true;
    if (a.mode === 'in' && S.opts.special && this.in('ferry') && f !== 'ferry' && f !== 'warden' && this.vetoCards('ferry').length) {
      const r = yield* this.one('ferry', { kind: 'embargo', data: () => ({ f, to: a.to, count: size(g), cards: this.vetoCards('ferry') }), check: x => ({ card: x.card == null ? null : this.vetoCards('ferry').includes(x.card) ? x.card : no('That card cannot be used as a Veto.') }) });
      if (r.card != null) { this.log(`The Ferrymen’s Union stops ${fname(f)}’s shipment to ${tname(t)}.`, 'veto'); this.discard('ferry', [r.card]); return; }
    }
    st.due = 0;
    this.pay(f, a.cost, a.veto == null && f !== 'ferry' && this.in('ferry') && f !== 'warden' || (allied(S, f, 'ferry') && a.mode !== 'in') ? 'ferry' : null, 'ship');
    if (a.mode === 'out') {
      this.take(f, a.from, g); S.reserves[f].n += g.n; S.reserves[f].s += g.s;
      this.log(`${fname(f)} ships ${crews(g)} from ${tname(unkey(a.from).t)} back to reserve for ${a.cost}.`); return;
    }
    const before = this.others(f, t);
    if (a.mode === 'cross') { this.take(f, a.from, g); this.put(f, a.to, g); } else {
      this.muster(f, a.to, g);
      if (unkey(a.to).s === S.storm) { const l = this.stormLoss(f, g); this.drown(f, a.to, l); this.log(`The squall takes ${crews(l)} on the way in.`); }
    }
    this.log(`${fname(f)} ships ${crews(g)} to ${tname(t)}${f === 'warden' ? '' : ` for ${a.cost}`}.`);
    yield* this.arrived(f, t, before);
    if (a.mode === 'in' && f !== 'masque' && f !== 'warden' && this.in('masque') && size(S.reserves.masque)) {
      const to = S.opts.adv ? a.to : key(STILL, -1);
      if (S.opts.adv && S.hostile.includes(t)) return;
      const r = yield* this.one('masque', { kind: 'tagalong', data: () => ({ f, to }), check: x => ({ go: !!x.go }) });
      if (!r.go || (yield* this.window('attend', 'masque', `joining a shipment to ${tname(t)}`))) return;
      if (!size(S.reserves.masque)) return;
      this.muster('masque', to, { n: 1, s: 0 }); this.log(`A member of the Masque slips aboard and lands in ${tname(unkey(to).t)}.`);
    }
  }
  // The Masque states whether it is incognito as soon as it first shares a territory.
  *arrived(f, t, before) {
    const S = this.S;
    if (!S.opts.adv || t === STILL || !this.in('masque')) return;
    const fresh = f === 'masque' ? !before.had && before.others.length > 0 : before.others.length === 1 && before.others[0] === 'masque';
    if (!fresh || S.hostile.includes(t)) return;
    const o = R.occupants(S, t); if (o.length < 2 || !o.includes('masque')) return;
    const a = yield* this.one('masque', { kind: 'incognito', data: () => ({ t, f }), check: a => ({ hide: a.hide !== false }) });
    if (!a.hide) { S.hostile.push(t); this.log(`The Masque makes its presence known in ${tname(t)}.`); }
  }

  // ---------- 5. battle ----------
  *battleRound() {
    const S = this.S; S.phase = 'battle';
    for (const f of S.turnOrder) for (;;) {
      const list = R.battlesFor(S, f); if (!list.length) break;
      let pick = list[0];
      if (list.length > 1) { const a = yield* this.one(f, { kind: 'pick', data: () => ({ battles: R.battlesFor(S, f) }), check: a => R.battlesFor(S, f).find(b => b.t === a.t && b.opp === a.opp) || no('Choose one of your battles.') }); pick = a; }
      yield* this.fight(f, pick.opp, pick.t);
    }
    // Hostages stay with the Ledger until used; everything else resets with S.used next turn.
  }
  available(f, t) {
    const S = this.S, free = l => !S.used[l] || S.used[l] === t;
    return Object.keys(LEADERS).filter(l => !this.isDead(l) && free(l) && (S.captives[l] ? f === 'ledger' : LEADERS[l].f === f));
  }
  force(f) { const S = this.S, b = S.battle, r = { n: 0, s: 0 }; for (const s of b.sectors[f]) { const g = S.board[key(b.t, s)]?.[f]; if (g) { r.n += g.n; r.s += g.s; } } return r; }
  starVal(f) { const b = this.S.battle, opp = f === b.agg ? b.def : b.agg; return !this.S.opts.adv || b.noStar.includes(f) || (f === 'mint' && opp === 'warden') ? 1 : 2; }
  conjReady() { const S = this.S; return S.opts.adv && this.in('seer') && S.conjTurn != null && S.turn >= S.conjTurn && !S.conjDead && S.conjUsed !== S.turn && !S.battle?.noConj; }

  *fight(agg, def, t) {
    const S = this.S, c = R.combatants(S, t, agg, def);
    const b = S.battle = { t, agg, def, sectors: c, voice: null, locks: {}, seen: null, noStar: [], noConj: false, plans: null, open: null };
    const both = [agg, def], opp = f => (f === agg ? def : agg);
    S.wheelers = both;
    this.log(`Battle in ${tname(t)}: ${fname(agg)} attacks ${fname(def)}.`, 'battle');
    const sideOf = f => (both.includes(f) ? f : both.find(x => allied(S, x, f)));

    if (S.opts.adv) {
      for (const [f, power, label] of [['warden', 'stars', 'counting Riptide Divers double'], ['mint', 'stars', 'counting Gilded Guard double']])
        if (both.includes(f) && this.force(f).s && this.starVal(f) === 2 && (yield* this.window(power, f, label))) b.noStar.push(f);
      if (both.includes('seer') && this.conjReady() && (yield* this.window('conj', 'seer', 'using the Conjunction'))) b.noConj = true;
    }
    // The Cue always comes before foresight.
    if (this.in('masque') && sideOf('masque')) {
      const target = opp(sideOf('masque'));
      const a = yield* this.one('masque', { kind: 'cue', data: () => ({ target, what: VOICES }), check: a => (a.what == null ? { what: null } : VOICES.includes(a.what) ? { what: a.what, play: !!a.play } : no('You can only Cue weapons, defences and Curios.')) });
      if (a.what) {
        const label = `ordering ${fname(target)} ${a.play ? 'to play' : 'not to play'} ${KINDS[a.what].name}`;
        this.log(`The Masque Cues ${fname(target)}: ${a.play ? 'play' : 'do not play'} ${KINDS[a.what].name}.`);
        if (!(yield* this.window('cue', 'masque', label))) b.voice = { f: target, what: a.what, play: a.play };
      }
    }
    let whole = null;
    if (this.in('seer') && sideOf('seer')) {
      const me = sideOf('seer'), target = opp(me);
      const whole_ok = () => (S.opts.special ? this.vetoCards('seer') : []);
      const a = yield* this.one('seer', {
        kind: 'foresee', data: () => ({ target, whole: whole_ok() }),
        check: a => ({ el: a.el == null ? null : ['leader', 'weapon', 'defense', 'dial'].includes(a.el) ? a.el : no('Choose an element of the plan.'), card: a.card == null ? null : whole_ok().includes(a.card) ? a.card : no('That card cannot be used as a Veto.') }),
      });
      if (a.card != null) { this.discard('seer', [a.card]); this.log(`The Orrery plays a Veto to read ${fname(target)}’s whole plan.`, 'veto'); whole = target; } else if (a.el && !(yield* this.window('foresight-battle', 'seer', `foreseeing ${fname(target)}’s ${a.el === 'dial' ? 'number' : a.el}`))) {
        const lock = yield* this.one(target, { kind: 'commit', data: () => ({ el: a.el, ...this.planData(target) }), check: x => this.checkLock(target, a.el, x) });
        b.locks[target] = lock; b.seen = { f: target, el: a.el, value: lock.value, lumen: lock.lumen, to: ['seer', me] };
        this.log(`${fname(target)} shows their ${a.el === 'dial' ? 'number' : a.el} to the Orrery.`);
      }
    }
    const ask = f => ({ kind: 'plan', data: () => this.planData(f), check: a => this.checkPlan(f, a) });
    let P;
    if (whole) {
      P = yield { [whole]: ask(whole) };
      b.open = { f: whole, plan: P[whole], to: ['seer', opp(whole)] };
      P = { ...P, ...(yield { [opp(whole)]: ask(opp(whole)) }) };
    } else P = yield { [agg]: ask(agg), [def]: ask(def) };
    b.plans = P;
    for (const f of both) this.log(`${fname(f)} plays ${this.planText(P[f])}.`, 'battle', true);

    const serving = both.map(f => P[f].leader).filter(l => l && S.captives[l]);
    // Turncoats
    const calls = {};
    for (const f of both) {
      const l = P[opp(f)].leader; if (!l || P[opp(f)].conj) continue;
      const callers = [f, ...(allied(S, f, 'ledger') ? ['ledger'] : [])].filter(x => S.turncoats[x].includes(l) || (x === f && S.captives[l] && LEADERS[l].f === f));
      for (const x of callers) calls[x] = { side: f, ask: { kind: 'treachery', data: () => ({ leader: l, against: opp(f) }), check: a => ({ call: !!a.call }) } };
    }
    const ca = yield Object.fromEntries(Object.entries(calls).map(([x, v]) => [x, v.ask]));
    const betrayed = both.filter(f => Object.entries(ca).some(([x, v]) => v.call && calls[x].side === opp(f)));

    for (const f of both) { if (P[f].conj) S.conjUsed = S.turn; if (P[f].leader) S.used[P[f].leader] = t; }
    const res = S.lastBattle = { t, agg, def, plans: P, turn: S.turn, winner: null, killed: [], n: (S.lastBattle?.n || 0) + 1, force: { [agg]: this.force(agg), [def]: this.force(def) } };
    if (betrayed.length === 2) {
      res.how = 'double treachery';
      this.log('Both leaders turn coat! Everyone loses.', 'boom', true);
      for (const f of both) { this.spend(f, P[f]); this.kill(P[f].leader); res.killed.push(P[f].leader); this.routed(f); this.dump(f, P[f]); }
    } else if (betrayed.length === 1) {
      const loser = betrayed[0], win = opp(loser), l = P[loser].leader;
      res.how = 'treachery'; res.winner = win; res.killed.push(l);
      this.log(`Treachery! ${lname(l)} was in ${allied(S, win, 'ledger') && S.turncoats.ledger.includes(l) && ca.ledger?.call ? 'the Black Ledger' : fname(win)}’s pay. ${fname(win)} wins without loss.`, 'boom', true);
      this.spend(loser, P[loser]);
      this.kill(l); this.routed(loser); this.dump(loser, P[loser]); S.lumen[win] += LEADERS[l].v;
      yield* this.spoils(win, loser, { ...P[win], dial: 0, lumen: 0 }, true);
    } else if (both.some(f => kind(P[f].weapon) === 'lance') && both.some(f => kind(P[f].defense) === 'mail')) {
      res.how = 'explosion';
      this.log(`Sunlance meets Mail. ${tname(t)} is burned clean.`, 'boom', true);
      for (const f of both) { this.spend(f, P[f]); if (P[f].leader) { this.kill(P[f].leader); res.killed.push(P[f].leader); } if (P[f].conj) S.conjDead = true; this.dump(f, P[f]); }
      for (const f of S.order) { const n = this.drownAll(f, t); if (both.includes(f)) this.bled(f, n); }
      delete S.pools[t];
    } else {
      const dead = f => { const w = kind(P[opp(f)].weapon), d = kind(P[f].defense); return !!(P[f].leader || P[f].understudy != null) && (w === 'lance' || (w === 'blade' && d !== 'mail') || (w === 'venom' && d !== 'antidote')); };
      const total = f => P[f].dial + (dead(f) ? 0 : (P[f].leader ? LEADERS[P[f].leader].v : 0) + (P[f].conj ? 2 : 0));
      const D = { [agg]: dead(agg), [def]: dead(def) }, T = { [agg]: total(agg), [def]: total(def) };
      const win = T[agg] >= T[def] ? agg : def, loser = opp(win);
      Object.assign(res, { how: 'battle', winner: win, totals: T });
      let bounty = 0;
      for (const f of both) if (D[f] && P[f].leader) { this.kill(P[f].leader); res.killed.push(P[f].leader); bounty += LEADERS[P[f].leader].v; this.log(`${lname(P[f].leader)} is killed.`, 'key', true); }
      this.log(`${fname(win)} wins, ${T[win]} to ${T[loser]}.`, 'battle', true);
      for (const f of both) this.spend(f, P[f]);
      this.routed(loser); this.dump(loser, P[loser]);
      if (bounty) { S.lumen[win] += bounty; this.log(`${fname(win)} collects ${bounty} lumen for the fallen.`); }
      yield* this.spoils(win, loser, P[win], false);
    }
    // A hostage serves in one battle, then goes home. One taken in this battle stays.
    for (const l of serving) if (S.captives[l]) { delete S.captives[l]; this.log(`${lname(l)} is returned to ${fname(LEADERS[l].f)}.`); }
    this.freeHostages();
    S.battle = null;
  }
  freeHostages() { const S = this.S; if (Object.keys(S.captives).length && this.roster('ledger').every(l => this.isDead(l))) { S.captives = {}; this.log('With every Ledger leader lost, all hostages go home.'); } }
  planText(p) { return [`${p.dial}`, p.leader ? lname(p.leader) : p.understudy != null ? cname(p.understudy) : 'no leader', p.conj && 'the Conjunction', p.weapon != null && cname(p.weapon), p.defense != null && cname(p.defense), p.lumen && `${p.lumen} lumen`].filter(Boolean).join(', '); }
  spend(f, p) { this.S.battle.spent = true; if (p.lumen) this.S.lumen[f] -= p.lumen; }
  bled(f, n) { const S = this.S; if (f !== 'seer') return; S.losses += n; if (S.losses >= 7 && S.conjTurn == null) S.conjTurn = S.turn + 1; }
  routed(f) { const S = this.S, b = S.battle; let c = 0; for (const s of b.sectors[f]) { const g = S.board[key(b.t, s)]?.[f]; if (g) { c += size(g); this.drown(f, key(b.t, s), { ...g }); } } this.bled(f, c); if (c) this.log(`${fname(f)} loses ${c} crew${c > 1 ? 's' : ''}.`); }
  dump(f, p) { this.discard(f, [p.weapon, p.defense, p.understudy].filter(x => x != null)); }
  *spoils(win, loser, p, treachery) {
    const S = this.S, b = S.battle;
    const opts = R.lossOptions(this.force(win), p.dial, this.starVal(win), S.opts.advanced, p.lumen || 0);
    const cards = [p.weapon, p.defense].filter(x => x != null);
    if (p.understudy != null) { if (treachery) cards.push(p.understudy); else this.discard(win, [p.understudy]); }
    let loss = opts[0] || { n: 0, s: 0 };
    if (opts.length > 1 || cards.length) {
      const a = yield* this.one(win, { kind: 'spoils', data: () => ({ losses: opts, cards }), check: a => ({ loss: opts[int(a.loss ?? 0, 0, Math.max(0, opts.length - 1), 'Losses')] || loss, discard: (a.discard || []).every(c => cards.includes(c)) ? [...new Set(a.discard || [])] : no('You did not play that card.') }) });
      loss = a.loss; if (a.discard.length) { this.discard(win, a.discard.filter(c => S.hands[win].includes(c))); this.log(`${fname(win)} discards ${a.discard.map(cname).join(' and ')}.`); }
    }
    let { n, s } = loss; const pool = TERR[b.t].bloom?.[0];
    for (const sec of [...b.sectors[win]].sort((x, y) => (x === pool) - (y === pool))) { const g = S.board[key(b.t, sec)]?.[win]; if (!g) continue; const x = { n: Math.min(n, g.n), s: Math.min(s, g.s) }; if (size(x)) this.drown(win, key(b.t, sec), x); n -= x.n; s -= x.s; }
    if (size(loss)) this.log(`${fname(win)} loses ${crews(loss)}.`);
    this.bled(win, size(loss));

    if (win !== 'ledger' || !S.opts.adv || this.roster('ledger').every(l => this.isDead(l))) return;
    const pick = () => this.roster(loser).filter(l => !this.isDead(l) && !S.captives[l] && (!S.used[l] || S.used[l] === b.t));
    if (!pick().length) return;
    const a = yield* this.one('ledger', { kind: 'capture', data: () => ({ from: loser }), check: a => ({ take: !!a.take }) });
    if (!a.take || (yield* this.window('capture', 'ledger', `taking a leader from ${fname(loser)}`))) return;
    const pool2 = pick(); if (!pool2.length) return;
    const l = pool2[this.rand(pool2.length)];
    S.captives[l] = 'ledger'; this.log(`The Black Ledger takes a hostage from ${fname(loser)}.`, 'key');
    this.note(loser, `${lname(l)} has been taken hostage.`);
    const k = yield* this.one('ledger', { kind: 'hostage', data: () => ({ leader: l }), check: a => ({ kill: !!a.kill }) });
    if (k.kill) { this.kill(l); S.lumen.ledger += 2; this.log(`${lname(l)} is drowned for 2 lumen.`, 'key'); }
  }

  planData(f) {
    const S = this.S, b = S.battle, force = this.force(f);
    return { t: b.t, opp: f === b.agg ? b.def : b.agg, agg: b.agg === f, force, oppForce: this.force(f === b.agg ? b.def : b.agg), starVal: this.starVal(f), leaders: this.available(f, b.t), understudies: S.hands[f].filter(c => kind(c) === 'understudy'), weapons: S.hands[f].filter(c => ['weapon', 'any'].includes(KINDS[kind(c)].slot)), defenses: S.hands[f].filter(c => ['defense', 'any'].includes(KINDS[kind(c)].slot)), lock: b.locks[f] || null, voice: b.voice?.f === f ? b.voice : null, advanced: !!S.opts.advanced, funds: S.lumen[f], conj: f === 'seer' && this.conjReady() };
  }
  // The Cue binds only when it can be obeyed.
  obeys(d, w, df, partial) {
    const v = d.voice; if (!v || !(d.leaders.length || d.understudies.length)) return;
    const K = KINDS[v.what].name;
    if (!v.play) { if (kind(w) === v.what || kind(df) === v.what) no(`The Cue forbids you to play ${K}.`); return; }
    const inW = d.weapons.some(c => kind(c) === v.what), inD = d.defenses.some(c => kind(c) === v.what);
    if (partial === 'weapon' ? inW && !inD && kind(w) !== v.what : partial === 'defense' ? inD && !inW && kind(df) !== v.what : (inW || inD) && kind(w) !== v.what && kind(df) !== v.what) no(`The Cue orders you to play ${K}.`);
  }
  checkLock(f, el, a) {
    const d = this.planData(f), val = a.value ?? null;
    const fighter = d.leaders.length || d.understudies.length;
    if (el === 'leader') {
      if (fighter ? !(d.leaders.includes(val) || d.understudies.includes(val)) : val !== null) no('Choose a leader or an Understudy you can play.');
      return { el, value: val };
    }
    if (el === 'dial') { const lumen = d.advanced ? int(a.lumen ?? 0, 0, d.funds, 'Lumen') : 0; this.checkDial(d, val, lumen); return { el, value: val, lumen }; }
    const list = fighter ? (el === 'weapon' ? d.weapons : d.defenses) : [];
    if (val !== null && !list.includes(val)) no('You cannot play that card there.');
    this.obeys(d, el === 'weapon' ? val : undefined, el === 'defense' ? val : undefined, el);
    return { el, value: val };
  }
  checkDial(d, dial, lumen) {
    if (typeof dial !== 'number' || dial < 0 || dial * 2 % 1 || (!d.advanced && dial % 1)) no('That is not a number on the dial.');
    if (!R.lossOptions(d.force, dial, d.starVal, d.advanced, lumen).length) no(d.advanced ? `You cannot make exactly ${dial} by paying for ${lumen} crews.` : `Your crews cannot make exactly ${dial}.`);
  }
  checkPlan(f, a) {
    const d = this.planData(f), p = { leader: a.leader ?? null, understudy: a.understudy ?? null, weapon: a.weapon ?? null, defense: a.defense ?? null, dial: a.dial ?? 0, lumen: d.advanced ? int(a.lumen ?? 0, 0, d.funds, 'Lumen') : 0, conj: !!a.conj };
    if (p.leader && p.understudy != null) no('Play a leader or an Understudy, not both.');
    if (p.leader ? !d.leaders.includes(p.leader) : p.understudy != null ? !d.understudies.includes(p.understudy) : d.leaders.length || d.understudies.length) no('You must play a leader or an Understudy you have available.');
    const led = p.leader || p.understudy != null;
    if (!led && (p.weapon != null || p.defense != null)) no('Without a leader you cannot play cards.');
    if (p.weapon != null && !d.weapons.includes(p.weapon)) no('That is not a weapon you hold.');
    if (p.defense != null && !d.defenses.includes(p.defense)) no('That is not a defence you hold.');
    if (p.weapon != null && p.weapon === p.defense) no('You cannot play the same card twice.');
    if (p.conj && (!d.conj || !led)) no('You cannot use the Conjunction here.');
    this.checkDial(d, p.dial, p.lumen);
    const L = d.lock;
    if (L) {
      const mine = L.el === 'leader' ? p.leader ?? p.understudy : p[L.el];
      if (mine !== L.value || (L.el === 'dial' && p.lumen !== (L.lumen || 0))) no('You must play what you showed the Orrery.');
    }
    if (led) this.obeys(d, p.weapon, p.defense);
    return p;
  }

  // ---------- 6. collection and victory ----------
  collectionRound() {
    const S = this.S; S.phase = 'collection';
    for (const t of Object.keys(S.pools)) {
      const k = key(t, TERR[t].bloom[0]);
      for (const f of S.turnOrder) {
        const g = S.board[k]?.[f]; if (!g || !S.pools[t] || !present(S, t).includes(f)) continue;
        const got = Math.min(S.pools[t], size(g) * (R.hasCity(S, f) ? 3 : 2));
        S.lumen[f] += got; S.pools[t] -= got; this.log(`${fname(f)} harvests ${got} lumen from ${tname(t)}.`, 'bloom');
      }
      if (!S.pools[t]) delete S.pools[t];
    }
    if (S.opts.flow) for (const [t, n] of [['C', 2], ['T', 2], ['F', 1]]) for (const f of present(S, t)) { S.lumen[f] += n; this.log(`${fname(f)} collects ${n} from ${tname(t)}.`); }
  }
  end(winners, reason) { this.S.over = { winners, reason }; this.S.phase = 'over'; this.log(`${winners.map(fname).join(' and ')} win${winners.length > 1 ? '' : 's'}: ${reason}`, 'boom', true); return true; }
  checkWin() {
    const S = this.S, need = R.havensNeeded(S);
    const teams = [...S.alliances, ...S.order.filter(f => !alliesOf(S, f).length).map(f => [f])];
    const win = teams.find(m => R.havenCount(S, m) >= need);
    if (!win) return false;
    if (S.prophecy && S.prophecy.turn === S.turn && win.includes(S.prophecy.f)) return this.end(['masque'], `the envelope named ${fname(S.prophecy.f)} on turn ${S.turn}.`);
    return this.end([...win], `${need} havens held at the end of turn ${S.turn}.`);
  }
  finish() {
    const S = this.S, only = (t, ok) => present(S, t).every(ok);
    if (this.in('warden') && only('R', f => f === 'warden') && only('H', f => f === 'warden') && only('F', f => !['ledger', 'seer', 'mint'].includes(f)))
      return this.end(R.teamOf(S, 'warden'), 'the reefs were kept free to the last.');
    if (this.in('ferry')) return this.end(R.teamOf(S, 'ferry'), 'nobody took control, so the Ferrymen kept it.');
    if (this.in('warden')) return this.end(R.teamOf(S, 'warden'), 'nobody took control of the reefs.');
    const best = Math.max(...S.order.map(f => R.havenCount(S, [f])));
    this.end(S.order.filter(f => R.havenCount(S, [f]) === best), 'most havens held at the end.');
  }

  // ---------- things players may do at any time ----------
  top_only() { if (this.stack.length > 1) no('Wait until the current question is settled.'); }
  // Never let someone move lumen that already backs a standing bid, a shipment under way or a committed battle plan.
  guarded(fn) {
    const S = this.S, snap = JSON.stringify([S.lumen, S.pledges]);
    fn();
    const h = S.auction?.high; let bad = h && h.veto == null && this.capacity(h.f, 'bid') < h.amt;
    if (S.step?.due && this.capacity(S.step.f, 'ship') < S.step.due) bad = true;
    const b = S.battle; if (b && !b.spent) for (const f of [b.agg, b.def]) {
      const p = b.plans?.[f] || (b.open?.f === f && b.open.plan) || this.top?.pending?.answers?.[f];
      if (Math.max(p?.lumen || 0, b.locks[f]?.lumen || 0) > S.lumen[f]) bad = true;
    }
    if (bad) { [S.lumen, S.pledges] = JSON.parse(snap); no('That lumen is already committed.'); }
  }
  op_gift(f, { to, amt }) {
    if (to === f || !this.in(to)) no('Choose another player.');
    int(amt, 1, this.S.lumen[f], 'The gift');
    this.guarded(() => { this.S.lumen[f] -= amt; this.S.lumen[to] += amt; });
    this.log(`${fname(f)} gives ${fname(to)} ${amt} lumen.`);
  }
  op_pledge(f, { to, amt }) {
    if (!allied(this.S, f, to)) no('You can only back an ally.');
    int(amt, 0, 999, 'The pledge');
    this.guarded(() => { (this.S.pledges[f] ??= {})[to] = amt; });
  }
  // `to` is 'all', 'allies' or one faction.
  op_chat(f, { text, to = 'all' }) {
    text = plain(text).slice(0, 400); if (!text) no('Say something first.');
    const S = this.S, one = !['all', 'allies'].includes(to); if (one && (to === f || !this.in(to))) no('Choose another player.');
    S.chat.push({ f, text, to: one ? [f, to] : to === 'allies' ? [f, ...alliesOf(S, f)] : null, ...(one ? { only: to } : {}), turn: S.turn });
  }
  op_deal(f, { to, text, amt = 0 }) {
    if (to === f || !this.in(to)) no('Choose another player.');
    text = plain(text).slice(0, 300); if (!text) no('Say what the deal is.');
    int(amt, 0, this.S.lumen[f], 'The payment');
    this.S.deals.push({ id: this.S.deals.length + 1, by: f, to, text, amt, state: 'open', turn: this.S.turn });
    this.log(`${fname(f)} offers ${fname(to)} a deal: “${raw(text)}”${amt ? ` with ${amt} lumen` : ''}.`);
  }
  op_answerdeal(f, { id, yes }) {
    const S = this.S, d = S.deals.find(x => x.id === id && x.to === f && x.state === 'open'); if (!d) no('That deal is closed.');
    if (yes) {
      if (S.lumen[d.by] < d.amt) no('They can no longer pay for this.');
      if (d.amt) this.guarded(() => { S.lumen[d.by] -= d.amt; S.lumen[f] += d.amt; });
    }
    d.state = yes ? 'binding' : 'refused'; this.log(`${fname(f)} ${yes ? 'accepts' : 'refuses'} the deal “${raw(d.text)}”.`);
  }
  op_bot(f, { on }) { const S = this.S; S.bots = S.bots.filter(x => x !== f); if (on) S.bots.push(f); this.log(`${fname(f)} is now played by ${on ? 'the computer' : 'a person'}.`); }
  // Take back a simultaneous decision while others are still thinking.
  op_retract(f) {
    const p = this.top?.pending; if (!p || !(f in p.answers) || !['plan', 'dial', 'revive', 'parley', 'turncoat'].includes(p.asks[f].kind)) no('There is nothing to take back.');
    delete p.answers[f]; delete p.raw[f];
  }
  op_breath(f, a) {
    const S = this.S, c = this.has(f, 'breath'); if (c === undefined) no('You do not hold Second Breath.');
    this.top_only();
    if (a.leader) {
      if (a.leader === 'conj' ? !(f === 'seer' && S.conjDead) : !(LEADERS[a.leader]?.f === f && this.isDead(a.leader))) no('That leader is not lost.');
      this.discard(f, [c]); this.raise(f, a.leader); this.log(`${fname(f)} plays Second Breath and recovers ${lname(a.leader) || 'the Conjunction'}.`, 'card');
    } else { const g = this.group(a, S.tanks[f]); if (size(g) > 5) no('At most 5 crews.'); this.discard(f, [c]); this.recover(f, g); this.log(`${fname(f)} plays Second Breath and recovers ${crews(g)}.`, 'card'); }
  }
  op_question(f, { to, q }) {
    const S = this.S, c = this.has(f, 'question'); if (c === undefined) no('You do not hold a Hard Question.');
    this.top_only();
    if (to === f || !this.in(to)) no('Choose another player.');
    let text, ans = null;
    if (q?.type === 'holds' && KINDS[q.kind]) { text = `Do you hold a card of type ${KINDS[q.kind].name}?`; ans = this.has(to, q.kind) !== undefined; } else if (q?.type === 'turncoat' && LEADERS[q.leader]) { text = `Is ${lname(q.leader)} in your pay?`; ans = S.turncoats[to].includes(q.leader); } else if (q?.type === 'lumen') { int(q.n, 1, 999, 'The amount'); text = `Do you have at least ${q.n} lumen?`; ans = S.lumen[to] >= q.n; } else if (q?.type === 'prophecy' && to === 'masque' && this.in(q.f)) { text = `Does your envelope name ${fname(q.f)}?`; ans = S.prophecy?.f === q.f; } else if (q?.type === 'text') { text = plain(q.text).slice(0, 200); if (!text) no('Ask something.'); text = raw(text); if (S.bots.includes(to)) no('Computer players only answer the listed questions.'); } else no('Ask something.');
    this.discard(f, [c]);
    this.log(`${fname(f)} asks ${fname(to)} a Hard Question: “${text}”`, 'card');
    if (ans !== null) { this.log(`${fname(to)} must answer: ${ans ? 'yes' : 'no'}.`, 'card'); return; }
    return this.freeQuestion(f, to, text, c);
  }
  *freeQuestion(f, to, text, c) {
    const S = this.S;
    const a = yield* this.one(to, { kind: 'answer', data: () => ({ from: f, text }), check: a => ({ yes: a.yes == null ? null : !!a.yes }) });
    if (a.yes === null) { S.discard = S.discard.filter(x => x !== c); S.hands[f].push(c); this.log('The question goes unanswered, and the card is returned.'); } else this.log(`${fname(to)} answers: ${a.yes ? 'yes' : 'no'}.`, 'card');
  }
  // Has this player already shown or revealed part of a battle plan?
  committed(f) { const b = this.S.battle; return !!b && [b.agg, b.def].includes(f) && !!(b.plans || b.locks[f] || b.open?.f === f); }
  // Special Veto powers that are played at a moment of the owner's choosing.
  op_special(f, a) {
    const S = this.S; if (!S.opts.special) no('Special Veto powers are not in play.');
    this.top_only();
    if (!this.vetoCards(f).includes(a.card)) no('You need a Veto for that.');
    const give = [...new Set(Array.isArray(a.give) ? a.give : [])], high = S.auction?.card != null ? S.auction.high : null;
    if (high?.f === f && high.veto != null && [a.card, ...give].includes(high.veto)) no('That card is backing your bid.');
    if (f === 'ledger') {
      if (a.to === f || !this.in(a.to)) no('Choose another player.');
      if (this.committed(f) || this.committed(a.to)) no('Wait until this battle is over.');
      // Refused for any high bidder, so that it never reveals a bid backed by a Veto.
      if (high?.f === a.to) no('Wait until this card is sold.');
      if (!give.length || give.length > S.hands[a.to].length || give.some(c => c === a.card || !S.hands.ledger.includes(c))) no('Give one card for each card you take.');
      this.discard(f, [a.card]);
      const got = this.shuffle([...S.hands[a.to]]).slice(0, give.length);
      S.hands[a.to] = S.hands[a.to].filter(c => !got.includes(c)).concat(give); S.hands.ledger = S.hands.ledger.filter(c => !give.includes(c)).concat(got);
      this.log(`The Black Ledger plays a Veto and swaps ${give.length} card${give.length > 1 ? 's' : ''} with ${fname(a.to)}.`, 'veto');
      this.note('ledger', `You took ${got.map(cname).join(', ')}.`); this.note(a.to, `The Black Ledger took ${got.map(cname).join(', ')} and left ${give.map(cname).join(', ')}.`);
    } else if (f === 'mint') {
      if (a.leader) { if (LEADERS[a.leader]?.f !== f || !this.isDead(a.leader)) no('That leader is not lost.'); this.discard(f, [a.card]); this.raise(f, a.leader); this.log(`The Sovereign Mint plays a Veto and recovers ${lname(a.leader)}.`, 'veto'); } else { const g = this.group(a, S.tanks[f]); if (size(g) > 3) no('At most 3 crews.'); this.discard(f, [a.card]); this.recover(f, g); this.log(`The Sovereign Mint plays a Veto and recovers ${crews(g)}.`, 'veto'); }
    } else if (f === 'warden') {
      if (S.phase === 'battle' || S.phase === 'setup') no('Not during battles or setup.');
      if (!TERR[a.t]) no('Choose a territory.');
      this.discard(f, [a.card]); this.log(`The Kelp Wardens plays a Veto: an Undertow is called to ${tname(a.t)}.`, 'veto');
      return this.undertow(a.t, true);
    } else no('Your special Veto power is offered when it applies.');
  }

  // ---------- what one player is allowed to see (f = null for a spectator) ----------
  view(f) {
    const S = this.S, p = this.top?.pending, wait = this.waiting();
    const secret = wait.some(x => ['veto', 'barometer', 'charge', 'treachery', 'embargo'].includes(p.asks[x].kind));
    const b = S.battle;
    const v = {
      you: f, order: S.order, opts: S.opts, turn: S.turn, phase: S.phase, dots: S.dots, turnOrder: S.turnOrder, board: S.board, pools: S.pools,
      storm: S.storm, wallDown: S.wallDown, alliances: S.alliances, hostile: S.hostile, tanks: S.tanks, dead: S.dead, conjDead: S.conjDead,
      reserves: S.reserves, bots: S.bots, last: S.last, tows: S.tows, bloomDiscard: S.bloomDiscard, bloomLeft: S.bloomDeck.length, discard: S.discard, deckLeft: S.deck.length,
      parley: S.parley, turnF: S.turnF, log: S.log, chat: S.chat.filter(c => !c.to || c.to.includes(f)), deals: S.deals, over: S.over, lastBattle: S.lastBattle,
      handCount: S.phase === 'bidding' ? Object.fromEntries(S.order.map(x => [x, S.hands[x].length])) : null,
      auction: S.auction && { idx: S.auction.idx, total: S.auction.total, high: S.auction.high && { f: S.auction.high.f, amt: S.auction.high.amt }, turn: S.auction.turn, card: f === 'seer' && S.sight ? S.auction.card : null },
      battle: b && { t: b.t, agg: b.agg, def: b.def, voice: b.voice, seen: b.seen?.to.includes(f) ? b.seen : null, open: b.open?.to.includes(f) ? b.open : null },
      waiting: secret ? null : wait, seq: S.seq,
      used: S.used, needed: R.havensNeeded(S),
    };
    if (f) Object.assign(v, {
      lumen: S.lumen[f], hand: S.hands[f], turncoats: S.turncoats[f], loyal: S.loyal[f], notes: S.notes[f], pledges: S.pledges[f] || {},
      backing: Object.fromEntries(alliesOf(S, f).map(g => [g, S.pledges[g]?.[f] || 0])),
      captives: Object.keys(S.captives).filter(l => f === 'ledger' || LEADERS[l].f === f),
      prophecy: f === 'masque' ? S.prophecy : null, marker: f === 'warden' ? S.marker : null,
      peek: f === 'seer' && S.peek ? S.bloomDeck.at(-1) : null,
      conj: f === 'seer' ? { losses: S.losses, from: S.conjTurn } : null,
      ask: p?.asks[f] && !(f in p.answers) ? { kind: p.asks[f].kind, id: p.id, ...p.asks[f].data() } : null,
      canRetract: !!(p && f in p.answers && ['plan', 'dial', 'revive', 'parley', 'turncoat'].includes(p.asks[f].kind)),
    });
    if (S.over) Object.assign(v, { reveal: { prophecy: S.prophecy, turncoats: S.turncoats, lumen: S.lumen, hands: S.hands } });
    return v;
  }
}
