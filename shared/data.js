// Static game data: factions, leaders, cards and the chart. Shared by server and browser.

export const FACTIONS = {
  seer: {
    name: 'The Orrery', color: '#4fb389', glyph: '◎', start: 10, free: 2,
    blurb: 'Tide-astronomers who read what has not happened yet.',
    brief: 'Sees cards before the bidding, the next bloom, and part of an opponent’s battle plan.',
    leaders: [['Ione Marrable', 5], ['Cassian Threlkeld', 5], ['Odile Farrow', 4], ['Tam Quillon', 2], ['Wren Ashdown', 1]],
    powers: [
      'Bidding: see each Intrigue card before anyone bids on it.',
      'Movement: see the top card of the Bloom deck.',
      'Battle: force your opponent to show one element of their plan (leader, weapon, defence or number).'],
    ally: 'You may use your battle foresight on your allies’ opponents.',
    adv: 'The Conjunction: from the turn after you have lost 7 crews in battle, add +2 to one leader or Understudy each turn. A leader under the Conjunction cannot turn coat.',
  },
  ledger: {
    name: 'The Black Ledger', color: '#7d8597', glyph: '✒', start: 10, free: 2,
    blurb: 'Blackmailers. Everybody owes them something.',
    brief: 'Has more turncoats, holds up to 8 Intrigue cards, and draws a free one with each it buys.',
    leaders: [['Sabine Croke', 6], ['Mortimer Vail', 4], ['Hester Pyke', 3], ['Lucan Drabble', 2], ['Nib', 1]],
    powers: [
      'Every rival leader you draw at the start is in your pay, not just one.',
      'Hold up to 8 Intrigue cards. Start with 2, and draw a free card whenever you buy one.'],
    ally: 'Leaders in your pay also betray your allies’ opponents.',
    adv: 'Hostages: after winning a battle, take a random leader from the loser. Drown them for 2 lumen, or use them once in battle.',
  },
  mint: {
    name: 'The Sovereign Mint', color: '#d9564a', glyph: '♛', start: 10, free: 1, stars: 5, starName: 'Gilded Guard',
    blurb: 'Bankers to every port. They own the auction house, too.',
    brief: 'Collects the lumen other players pay for Intrigue cards.',
    leaders: [['Augusta Bellwether', 6], ['Colonel Rusk', 5], ['Philippa Stane', 3], ['Dorian Weir', 3], ['Otto Lamb', 2]],
    powers: ['Whenever another player pays for an Intrigue card, they pay you.'],
    ally: 'You may pay for your allies’ cards, revivals and shipments.',
    adv: 'Gilded Guard: five starred crews count double in battle, except against the Kelp Wardens.',
  },
  ferry: {
    name: 'The Ferrymen’s Union', color: '#e08b3c', glyph: '⚓', start: 5, free: 1,
    blurb: 'Nothing crosses the water without their stamp.',
    brief: 'Ships at half price, is paid when others ship, and wins if nobody else has by the end.',
    leaders: [['Big Anselm Roe', 5], ['Juno Slack', 3], ['Pilot Marchetti', 3], ['Edda Finch', 2], ['The Apprentice', 1]],
    powers: [
      'Ship to the chart, across the chart, or back to reserve, all at half price.',
      'Others pay you for shipping from reserve.',
      'If nobody has won by the end of the last turn, you win.'],
    ally: 'Allies may ship the way you do, at your prices. They share your end-of-game win.',
    adv: 'You may take your movement turn at any point in the order.',
  },
  warden: {
    name: 'The Kelp Wardens', color: '#d8bd45', glyph: '❦', start: 3, free: 3, stars: 3, starName: 'Riptide Divers',
    blurb: 'Reef farmers who were here first and would like you to leave.',
    brief: 'Moves two territories, lands for free near the Long Drift, and rides the Undertow.',
    leaders: [['Bram Holloway', 7], ['Senna Oake', 6], ['Marl', 5], ['Granny Tansy', 3], ['Little Fitch', 2]],
    powers: [
      'Move two territories instead of one.',
      'Bring reserves on for free, within two territories of the Long Drift. This is your only way to land.',
      'The Undertow does not destroy your crews. They may ride it to any territory.',
      'If the last turn ends with nobody but you in Rootholm and Farholm, and no Ledger, Orrery or Mint crews in Ferry Rock, you win.'],
    ally: 'The Undertow spares your allies. They share your end-of-game win.',
    adv: 'Riptide Divers: three starred crews count double. You place extra Undertows and lose only half your crews to the squall.',
  },
  masque: {
    name: 'The Masque', color: '#7e8be0', glyph: '❖', start: 5, free: 1,
    blurb: 'A touring theatre company. The play is always about you.',
    brief: 'Can win by naming the winner in advance, lands free crews when others ship, and controls a card its opponent plays.',
    leaders: [['Leocadia Finn', 5], ['Barnaby Thrupp', 5], ['Isolde Garrick', 5], ['Mr. Pantaloon', 5], ['The Prompter', 5]],
    powers: [
      'Before the game, write down who will win and on which turn. If you are right, you win instead.',
      'When another player ships from off-chart, send one free crew to the Stillwater.',
      'Cue: order your opponent to play, or not play, one kind of card in battle.'],
    ally: 'You may Cue your allies’ opponents.',
    adv: 'Incognito: your crews can share territories peacefully. Free crews travel with the shipment, and you collect Alms every turn.',
  },
};
export const FIDS = Object.keys(FACTIONS);

// Leader ids are `${faction}${index}`
export const LEADERS = {};
for (const f of FIDS) FACTIONS[f].leaders.forEach(([name, v], i) => { LEADERS[f + i] = { id: f + i, f, name, v }; });

export const KINDS = {
  blade: { name: 'Blade', slot: 'weapon', text: 'Weapon. Kills the enemy leader unless they play Mail.' },
  venom: { name: 'Venom', slot: 'weapon', text: 'Weapon. Kills the enemy leader unless they play an Antidote.' },
  lance: { name: 'Sunlance', slot: 'weapon', text: 'Weapon with no defence. If anyone plays Mail in the same battle, everything in the territory is destroyed.' },
  mail: { name: 'Mail', slot: 'defense', text: 'Defence. Protects your leader from Blades.' },
  antidote: { name: 'Antidote', slot: 'defense', text: 'Defence. Protects your leader from Venom.' },
  understudy: { name: 'Understudy', slot: 'leader', text: 'Play in place of a leader. Worth 0. Always discarded.' },
  curio: { name: 'Curio', slot: 'any', text: 'Worthless. The only way to be rid of it is to play it as a weapon or defence.' },
  question: { name: 'Hard Question', text: 'Any time. One player must truthfully answer a yes-or-no question.' },
  barometer: { name: 'Barometer', text: 'Start of the squall round. Move the squall 0 to 10 sectors, as you choose.' },
  wind: { name: 'Fair Wind', text: 'During your movement turn. Make one extra move on the chart.' },
  breath: { name: 'Second Breath', text: 'Any time. Recover one leader, or up to 5 crews, for free.' },
  charge: { name: 'Breaching Charge', text: 'After the squall is dialled, if you are on or next to the Breakwater. Destroys it for good.' },
  veto: { name: 'Veto', text: 'Cancel one use of a rival’s advantage, win one card free, or ship once at half price.' },
};
const C = [];
const add = (kind, ...names) => names.forEach(name => C.push({ id: C.length, kind, name }));
add('blade', 'Boathook', 'Gutting Knife', 'Speargun', 'Belaying Pin');
add('mail', 'Cork Jerkin', 'Chain Oilskin', 'Whalebone Corset', 'Diving Plate');
add('venom', 'Lionfish Spine', 'Bad Oysters', 'Inkcap Tea', 'Blue-Ring Kiss');
add('antidote', 'Charcoal Biscuit', 'Brine Purge', 'Leech Jar', 'Taster’s Spoon');
add('lance', 'Sunlance');
add('understudy', 'Understudy', 'Willing Cousin', 'Man in a Borrowed Hat');
add('curio', 'Ship in a Bottle', 'Wet Matches', 'Commemorative Plate', 'Left Boot', 'Sea Shanty, Unfinished');
add('question', 'Hard Question', 'Harder Question');
add('barometer', 'Barometer'); add('wind', 'Fair Wind'); add('breath', 'Second Breath'); add('charge', 'Breaching Charge');
add('veto', 'Veto', 'Veto in Triplicate');
export const CARDS = C;

// ---- The chart. Five rings by eighteen sectors; one letter per cell. ----
const RINGS = [
  'aaabbcccyyyeeeffgg',
  'hhibbjjLLLLLkkfflg',
  'hmiibndCLLLTkoofll',
  'mmRppnnddddddoFqql',
  'rrrpssHttuuvvwwwqx',
];
export const RADII = [78, 160, 242, 324, 406, 488];
export const CELLS = RINGS.map(r => [...r]);

// type: open (exposed water), reef, haven, still. bloom: [sector, amount]
export const TERR = {
  z: { name: 'The Stillwater', type: 'still' },
  a: { name: 'Glass Reach', type: 'open' },
  b: { name: 'The Ribs', type: 'reef' },
  c: { name: 'Widow’s Lull', type: 'open', bloom: [6, 8] },
  y: { name: 'Pilot’s Doubt', type: 'open' },
  e: { name: 'The Narrows', type: 'open' },
  f: { name: 'Cinder Shelf', type: 'reef' },
  g: { name: 'Slipwater', type: 'open' },
  h: { name: 'Bellbuoy Sound', type: 'open', bloom: [1, 6] },
  i: { name: 'Tanglestone', type: 'reef' },
  j: { name: 'Lampfish Bank', type: 'open', bloom: [5, 8] },
  L: { name: 'The Lagoon', type: 'open', sheltered: true },
  C: { name: 'Lanternmouth', type: 'haven', city: true, sheltered: true },
  T: { name: 'Inkwharf', type: 'haven', city: true, sheltered: true },
  k: { name: 'Copper Shallows', type: 'open', bloom: [12, 6] },
  l: { name: 'The Meander', type: 'open', bloom: [16, 10] },
  m: { name: 'Foglight Deep', type: 'open', bloom: [0, 8] },
  R: { name: 'Rootholm', type: 'haven' },
  p: { name: 'The Long Drift', type: 'open', bloom: [3, 10] },
  n: { name: 'Gannet Teeth', type: 'reef' },
  d: { name: 'The Breakwater', type: 'reef', wall: true },
  F: { name: 'Ferry Rock', type: 'haven' },
  o: { name: 'Tollman’s Gap', type: 'open', bloom: [13, 8] },
  q: { name: 'Saltback', type: 'reef' },
  r: { name: 'Outer Hush', type: 'open', bloom: [1, 10] },
  s: { name: 'Drowned Orchard', type: 'open', bloom: [4, 12] },
  H: { name: 'Farholm', type: 'haven' },
  t: { name: 'Seawall Race', type: 'open', bloom: [8, 6] },
  u: { name: 'Hangman’s Swell', type: 'open', bloom: [9, 12] },
  v: { name: 'Cartographer’s Error', type: 'open', bloom: [11, 6] },
  w: { name: 'The Long Goodbye', type: 'open', bloom: [14, 10] },
  x: { name: 'Edge of Charts', type: 'open', bloom: [17, 6] },
};
export const TIDS = Object.keys(TERR);
export const HAVENS = TIDS.filter(t => TERR[t].type === 'haven');
export const WALL = 'd', STILL = 'z', DRIFT = 'p';

// Bloom deck: 15 territories + 6 Undertows (numbered so they are distinct cards)
export const BLOOMS = [...TIDS.filter(t => TERR[t].bloom), 'U1', 'U2', 'U3', 'U4', 'U5', 'U6'];
export const isUndertow = c => c[0] === 'U';

export const START = {
  seer: { C: 10 }, ledger: { T: 10 }, mint: {}, ferry: { F: 5 }, masque: { z: 1 }, warden: {},
};
export const WARDEN_START = ['R', 'i', 'b'];

export const DOTS = [1, 4, 7, 10, 13, 16];
export const SEATING = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5] };

export const OPTIONS = {
  adv: ['Extra faction advantages', 'Each faction gains its additional powers, including starred crews, hostages and going incognito.'],
  weather: ['Squall markers', 'The squall moves by a hidden marker (1–6) that the Kelp Wardens see a turn ahead. Needs the Wardens in play.'],
  special: ['Special Veto powers', 'Each faction can use a Veto for one unique effect.'],
  flow: ['Richer havens', 'Holding Lanternmouth or Inkwharf pays 2 lumen a turn, and Ferry Rock pays 1.'],
  advanced: ['Advanced game', 'Two blooms a turn, and crews fight at half strength unless paid for. Includes Richer havens.'],
  noAlliances: ['Longer game: no alliances', 'Nobody can ally.'],
  longer: ['Longer game: one more haven', 'Winning takes one more haven than usual.'],
  wallCounts: ['Longer game: the Breakwater counts', 'The Breakwater counts toward victory. Needs one more haven switched on.'],
};
export const MAX_TURNS = 15;
