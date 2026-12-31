import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { defaults, readNames, translator, raw, KEYS } from '../shared/names.js';
import { play, config } from './sim.js';
test('both names files are valid and complete', () => {
  const shape = o => (o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map(k => [k, shape(o[k])])) : typeof o);
  for (const n of ['names.json', 'names.original.json']) { const f = JSON.parse(fs.readFileSync(new URL('../' + n, import.meta.url))); assert.deepEqual(readNames(f).warnings, []); assert.deepEqual(shape(f), shape(defaults())); }
});
test('the title cannot be changed, and one in an older file is ignored', () => {
  const { names, warnings } = readNames({ title: 'Other' }); assert.deepEqual(warnings, []); assert.equal(names.title, undefined); assert.equal(translator(names)('Your turn · Gyre'), 'Your turn · Gyre');
});
test('NAMES.md describes every constant', () => {
  const md = fs.readFileSync(new URL('../NAMES.md', import.meta.url), 'utf8'), d = defaults();
  for (const g in KEYS) for (const k in KEYS[g]) { const v = d[g][k]; assert.ok(md.includes(`| \`${k}\` | ${v.name ?? v.singular ?? v} |`), k); }
});
test('built-in names leave text unchanged apart from plural verbs', () => {
  const tr = translator(defaults());
  assert.equal(tr('A haven, an Undertow and the Black Ledger’s Veto.'), 'A haven, an Undertow and the Black Ledger’s Veto.');
  assert.equal(tr('The Kelp Wardens passes. The Kelp Wardens loses 3. The Kelp Wardens is now played. The Masque passes.'), 'The Kelp Wardens pass. The Kelp Wardens lose 3. The Kelp Wardens are now played. The Masque passes.'); assert.equal(tr('The Kelp Wardens wins, 8 to 1.'), 'The Kelp Wardens win, 8 to 1.');
});
test('renaming covers articles, plurals, short forms and swaps, and never touches player text', () => {
  const n = defaults(); n.factions.FACTION_2 = { ...n.factions.FACTION_2, name: 'House Example', short: 'Example', plural: true };
  n.cardTypes.CARD_TYPE_4.singular = 'Venom'; n.cardTypes.CARD_TYPE_2.singular = 'Mail'; n.terms.TERM_2 = { singular: 'outpost', plural: 'outposts' }; n.places.PLACE_21 = 'Long Wall';
  const tr = translator(n);
  assert.equal(tr('The Black Ledger wins. No Ledger near the Black Ledger.'), 'House Example win. No Example near House Example.');
  assert.equal(tr('Mail beats Venom'), 'Venom beats Mail'); assert.equal(tr('Havens: a haven'), 'Outposts: an outpost'); assert.equal(tr('the Breakwater'), 'Long Wall');
  assert.equal(tr(`He said ${raw('a haven for The Black Ledger wins')}.`), 'He said a haven for The Black Ledger wins.');
});
test('a card named after its type is shown once, and plural names take a plural Cue', () => {
  const n = defaults(); n.cards.CARD_5 = 'Shield'; n.cardTypes.CARD_TYPE_4.singular = 'Shield'; n.factions.FACTION_6.plural = true;
  const tr = translator(n); assert.equal(tr('plays 2, Cork Jerkin (Mail), Boathook (Blade), Chain Oilskin (Mail).'), 'plays 2, Shield, Boathook (Blade), Chain Oilskin (Shield).');
  assert.equal(tr('The Masque Cues The Orrery: play Venom.'), 'The Masque Cue The Orrery: play Venom.');
});
test('mistakes fall back to built-in names with a warning', () => {
  const { names, warnings } = readNames({ introduction: '', leaders: { LEADER_10: 7, Nib: 'x' }, places: 'oops' }); assert.equal(names.introduction, defaults().introduction); assert.equal(names.leaders.LEADER_10, 'Nib'); assert.equal(warnings.length, 4);
});
test('colours must be six-digit hex', () => {
  const { names, warnings } = readNames({ colours: { COLOUR_1: 'sand', COLOUR_2: '#ABCDEF' }, factions: { FACTION_1: { colour: '#12' } } });
  assert.equal(names.colours.COLOUR_1, '#2b7583'); assert.equal(names.colours.COLOUR_2, '#ABCDEF'); assert.equal(names.factions.FACTION_1.colour, '#4fb389'); assert.equal(warnings.length, 2);
});
test('with everything renamed, no built-in name survives in any game log', () => {
  const n = defaults(), olds = []; let i = 0; const w = () => 'Zq' + String.fromCharCode(97 + (i / 26 | 0), 97 + i++ % 26);
  for (const k in n.factions) { olds.push(n.factions[k].name.replace(/^The /, ''), n.factions[k].short); Object.assign(n.factions[k], { name: w(), short: w(), tagline: w() }); }
  for (const g of ['leaders', 'places', 'cards']) for (const k in n[g]) { olds.push(n[g][k]); n[g][k] = w(); }
  for (const g of ['cardTypes', 'terms']) for (const k in n[g]) { olds.push(n[g][k].singular, n[g][k].plural); n[g][k] = { singular: w(), plural: w() }; }
  const tr = translator(n), re = new RegExp(`(?<!\\p{L})(${olds.join('|')})(?!\\p{L})`, 'iu');
  for (const seed of [6, 11, 21, 33, 39]) for (const l of play(config(seed)).S.log) assert.ok(!re.test(tr(l.text)), `${l.text} -> ${tr(l.text)}`);
});
