// Display names. The engine, AI and saved games always use the built-in names from data.js;
// tr() swaps in the ones from names.json at the moment text is shown.
import { FACTIONS, FIDS, LEADERS, CARDS, KINDS, TERR } from './data.js';

export const INTRO = 'A strategy game for 2 to 6 players, against people or the computer. Bid, bluff, make alliances and break them to take control of the map.';
// Everyday words of the setting: [singular, plural]. Matched in any case; capitals are kept.
export const TERMS = [
  ['lumen', 'lumen'], ['haven', 'havens'], ['crew', 'crews'], ['reef', 'reefs'], ['squall', 'squalls'], ['bloom', 'blooms'], ['undertow', 'undertows'], ['parley', 'parleys'],
  ['alms', 'alms'], ['harvest', 'harvests'], ['turncoat', 'turncoats'], ['hostage', 'hostages'], ['hydrofoil', 'hydrofoils'], ['intrigue', 'intrigue'], ['cue', 'cues'], ['envelope', 'envelopes'], ['conjunction', 'conjunctions'], ['incognito', 'incognito'],
  ['open water', 'open water'], ['sheltered water', 'sheltered water'], ['port', 'ports'], ['always calm', 'always calm'],
];
// Chart colours. The browser sets each one as the CSS variable --chart-<name>.
export const COLOURS = {
  open: '#2b7583', sheltered: '#5fb3a8', reef: '#8d7680', wall: '#6f5a69', broken: '#a39a9c', haven: '#e9b65c', centre: '#dcebe6', line: '#0c2530', squall: '#1a2126', lumen: '#c8f26a',
};
const HEX = /^#[0-9a-f]{6}$/i;
const uniq = a => [...new Set(a)];
const SHORT = { seer: 'Orrery', ledger: 'Ledger', mint: 'Mint', ferry: 'Ferrymen', warden: 'Wardens', masque: 'Masque' };
const KIND_PLURAL = { veto: 'Vetoes' };

// names.json refers to everything by a constant, numbered in the order of data.js, TERMS and COLOURS above. NAMES.md lists them.
const number = (prefix, list) => Object.fromEntries(list.map((x, i) => [`${prefix}_${i + 1}`, x]));
export const KEYS = {
  factions: number('FACTION', FIDS),
  leaders: number('LEADER', Object.values(LEADERS).map(l => l.name)),
  places: number('PLACE', Object.values(TERR).map(t => t.name)),
  cardTypes: number('CARD_TYPE', Object.keys(KINDS)),
  cards: number('CARD', CARDS.map(c => c.name).filter(n => !Object.values(KINDS).some(k => k.name === n))),
  terms: number('TERM', TERMS.map(t => t[0])),
  colours: number('COLOUR', Object.keys(COLOURS)),
};
export const factionKey = id => `FACTION_${FIDS.indexOf(id) + 1}`;
const each = (o, fn) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fn(v)]));

export const defaults = () => ({
  introduction: INTRO,
  factions: each(KEYS.factions, id => { const f = FACTIONS[id]; return { name: f.name, short: SHORT[id], plural: id === 'warden', tagline: f.blurb, colour: f.color, ...(f.starName ? { starredCrews: f.starName } : {}) }; }),
  leaders: { ...KEYS.leaders },
  places: { ...KEYS.places },
  cardTypes: each(KEYS.cardTypes, k => ({ singular: KINDS[k].name, plural: KIND_PLURAL[k] || KINDS[k].name + 's' })),
  cards: { ...KEYS.cards },
  terms: each(KEYS.terms, w => { const [singular, plural] = TERMS.find(t => t[0] === w); return { singular, plural }; }),
  colours: each(KEYS.colours, k => COLOURS[k]),
});

// The game is always called Gyre, so a title in an older names file is ignored.
// Fill gaps from the defaults and report anything unusable, so a slip in the file never stops a game.
export function readNames(raw) {
  const warnings = [], base = defaults();
  const merge = (d, r, path) => {
    if (r === undefined) return d;
    if (d && typeof d === 'object') {
      if (!r || typeof r !== 'object' || Array.isArray(r)) { warnings.push(`${path} should be a { } group; using the built-in names.`); return d; }
      for (const k in r) if (!Object.hasOwn(d, k) && (path || k !== 'title')) warnings.push(`${path ? path + ' > ' : ''}“${k}” is not one of the constants listed in NAMES.md. Change the text on the right, not the left.`);
      return Object.fromEntries(Object.keys(d).map(k => [k, merge(d[k], Object.hasOwn(r, k) ? r[k] : undefined, path ? `${path} > ${k}` : k)]));
    }
    if (typeof r !== typeof d || (typeof r === 'string' && !r.trim())) { warnings.push(`${path} is not usable; using “${d}”.`); return d; }
    if (HEX.test(d) && !HEX.test(r.trim())) { warnings.push(`${path} should be a colour like ${d}; using that.`); return d; }
    return typeof r === 'string' ? r.trim() : r;
  };
  const names = merge(base, raw ?? {}, '');
  for (const [what, list] of [['factions', Object.values(names.factions).map(f => f.name)], ['leaders', Object.values(names.leaders)], ['places', Object.values(names.places)], ['card types', Object.values(names.cardTypes).map(k => k.singular)]])
    for (const n of uniq(list.filter((x, i) => list.indexOf(x) !== i))) warnings.push(`Two ${what} are both called “${n}”.`);
  return { names, warnings };
}

// Text typed by players is wrapped by raw() and never altered.
export const raw = s => `\u0001${s}\u0002`;
const the = /^The /, cap = s => s[0].toUpperCase() + s.slice(1), esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s');
const plainVerb = v => ({ is: 'are', has: 'have', was: 'were' }[v] || (/(ss|ch|sh|x)es$/.test(v) ? v.slice(0, -2) : v.slice(0, -1)));

export function translator(names) {
  const map = new Map(), loose = new Map(), put = (k, fn) => { if (!map.has(k)) map.set(k, fn); }, lit = v => () => v;
  // "The X" and "the X" keep the case of the article; a bare X takes the new name without one.
  const proper = (from, to) => {
    const mid = to.replace(the, 'the ');
    if (the.test(from)) { put(from, lit(to)); put(from.replace(the, 'the '), lit(mid)); put(from.replace(the, ''), lit(to.replace(the, ''))); } else put(from, lit(to));
  };
  put(INTRO, lit(names.introduction));
  const plural = [];
  for (const [id, f] of Object.entries(FACTIONS)) {
    const n = names.factions[factionKey(id)]; if (n.plural) plural.push(f.name);
    proper(f.name, n.name); put('The ' + SHORT[id], lit(n.name)); put('the ' + SHORT[id], lit(n.name.replace(the, 'the '))); put(SHORT[id], lit(n.short)); put(f.blurb, lit(n.tagline)); if (f.starName) put(f.starName, lit(n.starredCrews));
  }
  for (const [k, v] of Object.entries(names.leaders)) proper(KEYS.leaders[k], v);
  for (const [k, v] of Object.entries(names.places)) proper(KEYS.places[k], v);
  const base = defaults();
  for (const [k, v] of Object.entries(names.cardTypes)) { const d = base.cardTypes[k]; put(d.singular, lit(v.singular)); put(d.plural, lit(v.plural)); }
  // The log writes "Boathook (Blade)"; a card named after its own type is written once.
  for (const [k, v] of Object.entries(names.cards)) {
    const from = KEYS.cards[k], type = KINDS[CARDS.find(c => c.name === from).kind].name, to = map.get(type)();
    put(from, lit(v)); put(`${from} (${type})`, lit(v === to ? v : `${v} (${to})`));
  }
  for (const [k, v] of Object.entries(names.terms)) { const d = base.terms[k]; for (const [a, b] of [[d.singular, v.singular], [d.plural, v.plural]]) if (!loose.has(a)) loose.set(a, b); }
  // "a haven" must become "an outpost", so articles are matched along with what follows them.
  const alt = [...map.keys(), ...[...loose.keys()].flatMap(k => [k, cap(k)])].sort((a, b) => b.length - a.length).map(esc).join('|');
  const re = new RegExp(`\u0001[^\u0002]*\u0002|(?<![\\p{L}\\d])(?:([Aa]n?) )?(${alt})(?![\\p{L}\\d])`, 'gu');
  const verbs = new RegExp(`(\u0001[^\u0002]*\u0002)|(${plural.map(esc).join('|') || '(?!)'}) (Cues|[a-z]+s)(?=[ .,])`, 'gu');
  return text => String(text).replace(verbs, (m, r, n, v) => (r ? r : `${n} ${plainVerb(v)}`)).replace(re, (m, art, w) => {
    if (m[0] === '\u0001') return m.slice(1, -1);
    const out = map.has(w) ? map.get(w)() : loose.has(w) ? loose.get(w) : cap(loose.get(w[0].toLowerCase() + w.slice(1)));
    if (!art) return out;
    return out === w ? m : `${art[0]}${/^[aeiou]/i.test(out) ? 'n' : ''} ${out}`;
  });
}
