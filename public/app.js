import { FACTIONS, FIDS, LEADERS, CARDS, KINDS, TERR, OPTIONS, HAVENS, WARDEN_START, isUndertow, MAX_TURNS } from '/shared/data.js';
import * as R from '/shared/rules.js';
import { drawMap } from './map.js';
import { guide } from './guide.js';
import { readNames, translator, raw, INTRO, factionKey, KEYS } from '/shared/names.js';

const files = await fetch('/names.json').then(r => r.json()).catch(e => { console.warn('names.json could not be read; using the built-in names.', e); return {}; });
const sets = Object.fromEntries(['open', 'original'].map(k => { const { names, warnings } = readNames(files[k]); for (const w of warnings) console.warn(`${k} names:`, w); return [k, { names, tr: translator(names) }]; }));
let names, tr;
// Each table has its own set of names. Away from a table, the open source ones are used.
function useNames(set) {
  const s = sets[set] || sets.open; if (names === s.names) return; ({ names, tr } = s);
  for (const f of FIDS) FACTIONS[f].color = names.factions[factionKey(f)].colour;
  for (const k in names.colours) document.documentElement.style.setProperty(`--chart-${KEYS.colours[k]}`, names.colours[k]);
}
useNames('open');

// ---------- tiny DOM helper: every string shown passes through tr() ----------
const TEXTUAL = new Set(['title', 'aria-label', 'placeholder', 'aria-valuetext']);
export const h = (tag, at, ...kids) => {
  const e = document.createElement(tag);
  for (const k in at || {}) { const v = at[k]; if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list' && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v === true ? '' : TEXTUAL.has(k) ? tr(v) : v); }
  e.append(...kids.flat(9).filter(x => x != null && x !== false).map(x => (typeof x === 'string' ? tr(x) : x))); return e;
};
const $ = q => document.querySelector(q), app = $('#app'), dlg = $('#dlg');
const { key, unkey, size } = R;
const store = { get: () => { try { return JSON.parse(localStorage.gyre || 'null'); } catch { return null; } }, set: v => { v ? localStorage.gyre = JSON.stringify(v) : localStorage.removeItem('gyre'); } };
let me = store.get(), st = null, src = null, tab = 'log', d = {}, dKey = null, shell = null, seen = 0, lastBattle = null, logged = null, starting = false;

const toast = m => { const t = $('#toast'); t.textContent = tr(m); t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 4500); };
// New log lines pop up in the corner, unless the game already shows them elsewhere. They wait while a dialog or another tab hides them.
function popups(log) {
  const box = $('#pops'), fresh = logged == null ? [] : log.slice(logged).filter(l => !l.shown); logged = log.length;
  for (const l of fresh.slice(-8)) { const p = h('p', { class: l.cls ? `pop-${l.cls}` : '' }, l.text), fade = () => setTimeout(() => (dlg.open || document.hidden ? fade() : p.remove()), 7000); box.append(p); fade(); }
  while (box.children.length > 8) box.firstChild.remove();
}
async function post(path, data) {
  try { const r = await fetch('/api/' + path, { method: 'POST', body: JSON.stringify(data) }), j = await r.json(); if (!r.ok) { toast(j.error); return null; } return j; } catch { toast('Cannot reach the server. Check your connection.'); return null; }
}
const act = m => post('act', { ...me, ...m });
const op = o => act({ type: 'op', op: o });
const answer = a => act({ type: 'answer', id: st.game.ask.id, answer: a });

const F = f => FACTIONS[f], fn = f => F(f).name;
const badge = f => h('span', { class: 'badge', style: `--c:${F(f).color}`, title: fn(f), 'aria-hidden': 'true' }, F(f).glyph);
const who = f => h('span', { class: 'who' }, badge(f), fn(f));
const cardName = c => CARDS[c].name;
const tn = t => TERR[t].name;
const cardEl = (c, at = {}) => { const k = KINDS[CARDS[c].kind], slot = { weapon: 'Weapon', defense: 'Defence', leader: 'Leader', any: 'Worthless' }[k.slot] || 'Event'; return h(at.onclick ? 'button' : 'div', { ...at, class: `card ${k.slot || 'event'} ${at.class || ''}` }, h('small', {}, k.name === CARDS[c].name ? slot : `${slot} · ${k.name}`), h('b', {}, CARDS[c].name), h('p', {}, k.text)); };
const btn = (t, on, at = {}) => h('button', { onclick: on, ...at }, t);
const stepper = (label, val, lo, hi, set, by = 1) => h('div', { class: 'stepper' }, h('span', {}, label), h('button', { 'aria-label': `Less ${label}`, disabled: val <= lo, onclick: () => { set(Math.max(lo, val - by)); render(); } }, '−'), h('output', {}, String(val).replace('.5', '½').replace(/^0½/, '½')), h('button', { 'aria-label': `More ${label}`, disabled: val >= hi, onclick: () => { set(Math.min(hi, val + by)); render(); } }, '+'), hi > 2 && h('button', { class: 'max', disabled: val >= hi, onclick: () => { set(hi); render(); } }, 'Max'));
const choice = (items, cur, set, label = x => x) => h('div', { class: 'choices' }, items.map(x => h('button', { class: 'chip', 'aria-pressed': String(x === cur), onclick: () => { set(x); render(); } }, label(x))));
// Leaders in someone's pay, each with the badge of the faction they really belong to.
const paid = ls => (ls.length ? ls.map((l, i) => [i > 0 && ', ', h('span', { class: 'paid' }, badge(LEADERS[l].f), LEADERS[l].name)]) : null);
const leaderLabel = l => (l === 'conj' ? 'The Conjunction · 2' : [badge(LEADERS[l].f), `${LEADERS[l].name} · ${LEADERS[l].v}`]);

// ---------- connection ----------
function connect() {
  src?.close(); if (!me) return home();
  src = new EventSource(`/api/events?code=${me.code}&token=${me.token}`);
  src.onmessage = e => { st = JSON.parse(e.data); st.at = Date.now(); render(); document.body.classList.remove('offline'); };
  src.onerror = async () => { document.body.classList.add('offline'); if (src.readyState === 2) { const r = await fetch(`/api/events?code=${me.code}&token=${me.token}`).catch(() => null); if (r?.status === 400) { toast((await r.json()).error); park(me); leave(); } else { r?.body?.cancel(); setTimeout(connect, 2000); } } };
}
const invite = () => (new URLSearchParams(location.search).get('join') || '').trim().toUpperCase();
// Forget the seat here. An invitation to a different table stays in the address until it is used.
function leave() { if (!invite() || invite() === me?.code) history.replaceState(null, '', '/'); store.set(null); me = st = shell = null; starting = false; $('#pops').replaceChildren(); src?.close(); home(); }
// Seats the server did not recognise, kept in case it was started without its saved games.
const parked = () => { try { return JSON.parse(localStorage.gyreParked || '[]'); } catch { return []; } };
const unpark = s => localStorage.gyreParked = JSON.stringify(parked().filter(x => x.token !== s.token));
const park = s => localStorage.gyreParked = JSON.stringify([s, ...parked().filter(x => x.token !== s.token)].slice(0, 5));
const canSit = s => fetch('/api/seat', { method: 'POST', body: JSON.stringify(s) }).then(r => r.ok, () => false);
// Tell the server too, so the seat and the host's role can pass on.
const giveUp = seat => fetch('/api/act', { method: 'POST', keepalive: true, body: JSON.stringify({ ...seat, type: 'leave' }) }).catch(() => {});
const quit = () => { giveUp(me); leave(); };

// ---------- home ----------
function home() {
  shell = null; useNames('open'); const preset = invite(); let set = 'open';
  const name = h('input', { id: 'nm', maxLength: 24, autocomplete: 'nickname', placeholder: 'Your name' }), code = h('input', { id: 'cd', maxLength: 5, value: preset, placeholder: 'ABCDE', autocapitalize: 'characters' });
  const enter = async (p, x) => { const r = await post(p, { name: name.value, names: set, ...x }); if (r) { if (me) giveUp(me); me = r; store.set(r); history.replaceState(null, '', '/'); connect(); } };
  const back = h('div'), resume = s => { if (me) park(me); unpark(s); me = s; store.set(s); connect(); };
  for (const s of parked()) canSit(s).then(ok => ok && back.append(h('div', { class: 'panel' }, h('p', {}, 'You have a seat in a saved game.'), btn(`Back to table ${raw(s.code)}`, () => resume(s)))));
  app.className = 'home';
  app.replaceChildren(h('section', { class: 'hero' },
    h('h1', {}, 'Gyre'), h('p', { class: 'lede' }, INTRO),
    me && h('div', { class: 'panel' }, h('p', {}, 'You still have a seat at table ', h('b', {}, raw(me.code)), '. Starting or joining another table gives it up.'), btn(`Back to table ${raw(me.code)}`, connect)),
    back,
    h('form', { class: 'panel join', onsubmit: e => { e.preventDefault(); enter(code.value.trim() ? 'join' : 'create', { code: code.value }); } },
      h('label', { for: 'nm' }, 'Name'), name,
      h('fieldset', {}, h('legend', {}, 'Names for a new table'), [['original', 'I own the original game, use original names'], ['open', 'Use open source names']].map(([k, t]) => h('label', { class: 'opt' }, h('input', { type: 'radio', name: 'names', checked: k === set, onchange: () => { set = k; } }), h('span', {}, t)))),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'primary', onclick: () => enter('create') }, 'Start a new table')),
      h('label', { for: 'cd' }, 'Game code'), h('div', { class: 'row' }, code, h('button', { type: 'button', onclick: () => enter('join', { code: code.value }) }, 'Join table'))),
    btn('How to play', () => guide(dlg, h), { class: 'link' })));
}

// ---------- lobby ----------
function lobby() { starting = true;
  shell = null; app.className = 'lobby'; const mine = st.people.find(p => p.me), taken = f => st.people.find(p => p.f === f);
  const link = `${location.origin}/?join=${st.code}`;
  const pickF = (p) => h('select', { 'aria-label': `Faction for ${raw(p.name)}`, onchange: e => act({ type: 'faction', id: p.me ? undefined : p.id, f: e.target.value || null }) }, h('option', { value: '' }, 'Random faction'), FIDS.map(f => h('option', { value: f, selected: p.f === f, disabled: !!taken(f) && p.f !== f }, fn(f))));
  app.replaceChildren(
    h('header', { class: 'bar' }, h('h1', {}, 'Gyre'), h('span', { class: 'code' }, 'Table ', h('b', {}, raw(st.code))), btn('Copy invite link', async () => { try { await navigator.clipboard.writeText(link); toast('Invite link copied.'); } catch { prompt('Invite link', link); } }), btn('How to play', () => guide(dlg, h)), btn('Leave', quit, { class: 'quiet' })),
    h('div', { class: 'cols' },
      h('section', { class: 'panel' }, h('h2', {}, 'Players'),
        h('ul', { class: 'people' }, st.people.map(p => h('li', {}, h('span', { class: 'pname' }, raw(p.name), p.me && ' (you)', p.bot && h('em', {}, ' computer'), !p.online && h('em', {}, ' offline')), p.me || (st.host && p.bot) ? pickF(p) : h('span', {}, p.f ? fn(p.f) : 'Random faction'), st.host && !p.host && btn('Remove', () => act({ type: 'remove', id: p.id }), { class: 'quiet' })))),
        st.host ? h('div', { class: 'row' }, btn('Add computer player', () => act({ type: 'bot' }), { disabled: st.people.length >= 6 }), btn('Fill with computer players', () => act({ type: 'bot', fill: true }), { disabled: st.people.length >= 6 }), btn('Start game', () => act({ type: 'start' }), { class: 'primary', disabled: st.people.length < 2 })) : h('p', {}, 'Waiting for the host to start.'),
        st.people.length < 2 && h('p', { class: 'hint' }, 'You need 2 to 6 players. Any mix of people and computers works.')),
      h('section', { class: 'panel' }, h('h2', {}, 'Rules in play'),
        h('p', { class: 'hint' }, 'With everything off, this is the basic game.'),
        Object.entries(OPTIONS).map(([k, [n, t]]) => h('label', { class: 'opt' }, h('input', { type: 'checkbox', disabled: !st.host, checked: !!st.opts[k], onchange: e => act({ type: 'opts', opts: { ...st.opts, [k]: e.target.checked } }) }), h('span', {}, h('b', {}, n), h('small', {}, t)))),
        h('label', { class: 'opt timer' }, h('span', {}, h('b', {}, 'Time to bid'), h('small', {}, 'At least 30 seconds if you are the only person playing.')), h('select', { disabled: !st.host, onchange: e => act({ type: 'opts', opts: st.opts, timer: +e.target.value }) }, [[10, '10 seconds (standard)'], [15, '15 seconds'], [30, '30 seconds'], [0, 'No limit']].map(([v, t]) => h('option', { value: String(v), selected: st.timer === v }, t))))),
      h('section', { class: 'panel wide' }, h('h2', {}, mine.f ? 'Your faction' : 'The factions'), h('div', { class: 'factions' }, (mine.f ? [mine.f] : FIDS).map(f => factionCard(f, () => act({ type: 'faction', f: mine.f === f ? null : f }), mine.f === f, taken(f) && !taken(f).me))))));
}
const factionCard = (f, onpick, on, gone) => h('article', { class: 'faction', style: `--c:${F(f).color}` }, h('h3', {}, badge(f), fn(f)), h('p', {}, h('i', {}, F(f).blurb)), h('ul', {}, F(f).powers.map(p => h('li', {}, p))), h('p', {}, h('b', {}, 'Allies: '), F(f).ally), h('p', {}, h('b', {}, 'Leaders: '), Object.values(LEADERS).filter(l => l.f === f).map(l => `${l.name} (${l.v})`).join(', ')), h('p', {}, h('b', {}, 'Extra advantages: '), F(f).adv), h('p', { class: 'hint' }, `Starts with ${F(f).start} lumen. Revives ${F(f).free} free each turn.`), onpick && btn(on ? 'Choose a different faction' : gone ? 'Taken' : 'Choose', onpick, { disabled: !!gone }));

// ---------- game ----------
const PH = { storm: 'Squall', bloom: 'Bloom', parley: 'Bloom', bidding: 'Bidding', revival: 'Move', movement: 'Move', battle: 'Battle', collection: 'Harvest' };
function makeShell() {
  logged = null; $('#pops').replaceChildren();
  const chat = h('input', { id: 'say', maxLength: 400, placeholder: 'Message', 'aria-label': 'Message' }), to = h('select', { 'aria-label': 'Send to' });
  const e = shell = { top: h('header', { class: 'bar' }), map: h('div', { class: 'mapwrap' }), act: h('section', { class: 'panel act', 'aria-live': 'polite' }), mine: h('section', { class: 'panel mine' }), seats: h('section', { class: 'panel seats' }), tabs: h('div', { class: 'tabs', role: 'tablist' }), feed: h('div', { class: 'feed', tabindex: '0' }), to,
    form: h('form', { class: 'say', onsubmit: async ev => { ev.preventDefault(); if (chat.value.trim() && await op({ op: 'chat', text: chat.value, to: to.value })) chat.value = ''; } }, to, chat, h('button', {}, 'Send')) };
  app.className = 'game';
  app.replaceChildren(e.top, h('div', { class: 'table' }, h('div', { class: 'left' }, e.map, h('button', { class: 'zoom', onclick: ev => { const on = e.map.classList.toggle('big'); ev.target.textContent = on ? 'Show the whole chart' : 'Enlarge the chart'; if (on) { e.map.scrollLeft = e.map.scrollWidth * .28; e.map.scrollTop = e.map.scrollHeight * .28; } } }, 'Enlarge the chart')), h('div', { class: 'right' }, e.act, e.mine, e.seats, h('section', { class: 'panel talk' }, e.tabs, e.feed, e.form))));
}
function render() {
  if (!st) return; useNames(st.names); if (!st.game) return lobby(); if (!shell) makeShell();
  if (starting) { starting = false; logged = 0; showFactions(st.game); }
  const v = st.game, away = v.you && !v.over && v.bots.includes(v.you), a = away ? null : v.ask, k = a ? a.kind + a.id : '-'; if (k !== dKey) { dKey = k; d = {}; if (a && document.hidden) document.title = tr('Your turn · Gyre'); } if (!a || !document.hidden) document.title = tr('Gyre');
  const order = ['Squall', 'Bloom', 'Bidding', 'Move', 'Battle', 'Harvest'];
  shell.top.replaceChildren(h('h1', {}, 'Gyre'), h('span', { class: 'turn' }, v.turn ? `Turn ${v.turn} of ${MAX_TURNS}` : 'Setting up'), h('ol', { class: 'phases' }, order.map(p => h('li', { class: PH[v.phase] === p ? 'on' : '' }, p))), h('span', { class: 'code' }, 'Table ', h('b', {}, raw(st.code))), btn('How to play', () => guide(dlg, h)), btn('Leave', () => confirmLeave(), { class: 'quiet' }));
  const ui = { lit: [], litT: [] }; const body = v.over ? overPanel(v) : away ? awayPanel(v) : a ? (ASK[a.kind] || (() => []))(a, v, ui) : waitPanel(v);
  shell.act.replaceChildren(...[body].flat(9).filter(Boolean)); shell.act.classList.toggle('mineNow', !!a || !!away); if (a && st.awayIn != null) { shell.act.append(h('p', { class: 'hint awaynote' })); awayNote(); }
  shell.map.replaceChildren(drawMap(v, ui, tr)); mine(v); seats(v); feed(v); popups(v.log);
  if (v.lastBattle && lastBattle != null && v.lastBattle.n !== lastBattle) showBattle(v.lastBattle); lastBattle = v.lastBattle?.n || 0;
}
const span = s => { const [n, u] = s >= 3600 ? [s / 3600, 'hour'] : s >= 120 ? [s / 60, 'minute'] : [s, 'second'], x = Math.round(n * 10) / 10; return `${x} ${u}${x === 1 ? '' : 's'}`; };
const awayPanel = v => [H('The computer is playing for you', st.away ? `You took longer than ${span(st.away)}, so it stepped in to keep the game moving.` : 'It will carry on until you take your seat back.'), row(go('I’m back', () => act({ type: 'computer', id: st.people.find(p => p.me).id, on: false }))), h('div', { class: 'after' }, waitPanel({ ...v, canRetract: false }))];
// Counts down in place, so the panel is not redrawn under the player's hands.
function awayNote() { const e = document.querySelector('.awaynote'); if (!e || !st) return; const s = Math.max(0, Math.ceil((st.awayIn - (Date.now() - st.at)) / 1000)); e.textContent = s <= 20 ? tr(`The computer will play for you in ${s} second${s === 1 ? '' : 's'}.`) : ''; }
setInterval(awayNote, 1000);
const confirmLeave = () => { dlg.replaceChildren(h('h2', {}, 'Leave this table?'), h('p', {}, 'This browser will forget your seat, and the computer will play on in your place. To step away and come back, just close the tab instead. If others are still playing, the computer covers for you until you return.'), h('div', { class: 'row' }, btn('Leave table', () => { dlg.close(); quit(); }), btn('Stay', () => dlg.close(), { class: 'primary' }))); dlg.showModal(); };
const H = (t, ...p) => [h('h2', {}, t), ...p.map(x => (typeof x === 'string' ? h('p', {}, x) : x))];
const row = (...x) => h('div', { class: 'row' }, ...x);
const go = (t, f, at) => btn(t, f, { class: 'primary', ...at });

function waitPanel(v) {
  const w = v.waiting; return [h('h2', {}, w === null ? 'A moment, please' : w.length ? `Waiting for ${w.map(fn).join(', ')}` : 'Resolving'), v.auction && auctionBox(v), v.canRetract && row(btn('Change my answer', () => op({ op: 'retract' }))), !v.you && h('p', {}, 'You are watching this game.')];
}
const auctionBox = v => { const u = v.auction; return h('div', { class: 'auction' }, h('p', {}, `Card ${u.idx} of ${u.total}. `, u.high ? [`High bid ${u.high.amt}, `, who(u.high.f)] : 'No bids yet.'), u.card != null && cardEl(u.card)); };
function overPanel(v) {
  const r = v.reveal; return [h('h2', {}, `${v.over.winners.map(fn).join(' and ')} win${v.over.winners.length > 1 || names.factions[factionKey(v.over.winners[0])].plural ? '' : 's'}`), h('p', {}, v.over.reason[0].toUpperCase() + v.over.reason.slice(1)), r.prophecy && h('p', {}, `The envelope said ${fn(r.prophecy.f)}, turn ${r.prophecy.turn}.`), h('ul', {}, v.order.map(f => h('li', {}, who(f), `: ${r.lumen[f]} lumen, ${R.havenCount(v, [f])} havens. In their pay: `, paid(r.turncoats[f]) || 'nobody', '.'))), row(go('New table', quit))];
}

// Pickers for crews on the chart
const crewSteppers = (have, x) => [have.n > 0 && stepper(have.s ? 'Crews' : 'Crews', x.n ?? 0, 0, have.n, q => x.n = q), have.s > 0 && stepper('Starred crews', x.s ?? 0, 0, have.s, q => x.s = q)];
const nodeName = k => { const { t, s } = unkey(k); return s < 0 || R.SECTORS[t].length === 1 ? tn(t) : `${tn(t)} (sector ${s + 1})`; };

const ASK = {
  prophecy: (a) => { d.f ??= a.others[0]; d.turn ??= 5; return [H('Seal the envelope', 'Who will win, and on which turn? If you are right, you win instead.'), choice(a.others, d.f, x => d.f = x, x => [badge(x), fn(x)]), stepper('Turn', d.turn, 1, a.turns, x => d.turn = x), row(go('Seal it', () => answer({ f: d.f, turn: d.turn })))]; },
  turncoat: (a, v) => [H('Choose your turncoat', `You drew ${a.drawn.length} leaders. One rival leader will be in your pay for the whole game.`), choice(a.rivals, d.l, x => d.l = x, leaderLabel),
    v.loyal.length > 0 && h('p', { class: 'hint' }, 'You also drew these leaders of your own, so they can never betray you: ', paid(v.loyal), '.'), row(go('Put them on the payroll', () => answer({ leader: d.l }), { disabled: !d.l }))],
  place: (a, v, ui) => {
    d.g ??= {}; ui.lit = a.nodes; ui.click = k => { if (a.nodes.includes(k)) { d.at = k; ui.sel = k; render(); } }; ui.sel = d.at; let n = 0, s = 0; for (const k in d.g) { n += d.g[k].n; s += d.g[k].s; }
    const left = a.total - n - s; return [H('Place your crews', `Put 10 crews in Rootholm, Tanglestone or the Ribs. ${left} left to place.`), a.nodes.map(k => { const x = d.g[k] ??= { n: 0, s: 0 }; return h('div', { class: 'placing' }, stepper(nodeName(k), x.n, 0, x.n + left, q => x.n = q), a.stars > 0 && stepper('Starred', x.s, 0, Math.min(x.s + left, x.s + a.stars - s), q => x.s = q)); }), row(go('Confirm placement', () => answer({ groups: Object.entries(d.g).filter(([, g]) => size(g)).map(([at, g]) => ({ at, ...g })) }), { disabled: left !== 0 }))];
  },
  infiltrate: (a, v, ui) => { ui.lit = R.NODES; ui.sel = d.at; ui.click = k => { d.at = k; render(); }; return [H('Send your first player ahead', 'Choose any territory on the chart for one crew.'), row(go(d.at ? `Start in ${nodeName(d.at)}` : 'Choose on the chart', () => answer({ at: d.at }), { disabled: !d.at }))]; },
  dial: a => { d.n ??= a.lo; return [H('Dial the squall', `Pick ${a.lo} to ${a.hi}. The other dialler does the same in secret, and the squall moves the total.`), stepper('Your dial', d.n, a.lo, a.hi, x => d.n = x), row(go('Lock it in', () => answer({ n: d.n })))]; },
  barometer: () => { d.n ??= 0; return [H('Play the Barometer?', 'Decide exactly how far the squall moves this turn.'), stepper('Sectors', d.n, 0, 10, x => d.n = x), row(go(`Move it ${d.n}`, () => answer({ n: d.n })), btn('Keep the card', () => answer({ n: null })))]; },
  charge: () => [H('Set off the Breaching Charge?', 'The squall has been dialled but has not moved yet. This destroys the Breakwater and every crew on it. The Lagoon, Lanternmouth and Inkwharf lose their shelter for the rest of the game.'), row(go('Set it off', () => answer({ use: true })), btn('Keep the card', () => answer({ use: false })))],
  tow: (a, v, ui) => { ui.litT = Object.keys(TERR); ui.sel = d.k; ui.click = k => { d.k = k; render(); }; return [H('Place an extra Undertow', 'It destroys crews only in open water. Yours may ride it.'), row(go(d.k ? `Send it to ${tn(unkey(d.k).t)}` : 'Choose on the chart', () => answer({ t: unkey(d.k).t }), { disabled: !d.k }), btn('Do not place it', () => answer({ t: null })))]; },
  ride: (a, v, ui) => { d.n ??= a.have.n; d.s ??= a.have.s; ui.lit = a.dests; ui.sel = d.to; ui.click = k => { if (a.dests.includes(k)) { d.to = k; render(); } }; return [H('Ride the Undertow', `Your crews in ${tn(a.from)} can go to any territory.`), crewSteppers(a.have, d), row(go(d.to ? `Ride to ${nodeName(d.to)}` : 'Choose on the chart', () => answer({ to: d.to, n: d.n, s: d.s }), { disabled: !d.to || !(d.n + d.s) }), btn('Stay put', () => answer({ to: null })))]; },
  parley: (a, v) => {
    d.m ??= []; const ally = R.alliesOf(v, v.you);
    return [H('Parley', 'Talk it over, then make, join or break alliances. Allies win together and cannot enter each other’s territories.'), ally.length > 0 && h('p', {}, 'You are allied with ', ally.map(who), ' ', btn('Break away', () => op({ op: 'leave' }), { class: 'quiet' })),
      v.parley.proposals.map(p => h('div', { class: 'offer' }, h('p', {}, who(p.by), ' proposes: ', p.members.map(fn).join(' + ')), h('small', {}, `Agreed: ${p.yes.map(fn).join(', ')}`), p.members.includes(v.you) && !p.yes.includes(v.you) && row(go('Join', () => op({ op: 'accept', id: p.id })), btn('Decline', () => op({ op: 'decline', id: p.id }))))),
      h('p', { class: 'hint' }, 'Propose an alliance with:'), h('div', { class: 'choices' }, v.order.filter(f => f !== v.you).map(f => h('button', { class: 'chip', 'aria-pressed': String(d.m.includes(f)), onclick: () => { d.m = d.m.includes(f) ? d.m.filter(x => x !== f) : [...d.m, f]; render(); } }, badge(f), fn(f)))),
      row(btn('Propose', () => op({ op: 'propose', members: d.m }), { disabled: !d.m.length }), go('I’m done talking', () => answer({})))];
  },
  // The slider starts at all of your own lumen; an ally's backing is only used if you raise it further.
  bid: (a, v) => {
    const top = d.veto != null ? 99 : a.max, can = a.min <= top, send = n => answer({ bid: n, veto: d.veto });
    d.bid = Math.min(Math.max(d.bid ?? v.lumen, a.min), Math.max(top, a.min));
    const place = go(`Bid ${d.bid}`, () => send(d.bid)), out = h('output', {}, String(d.bid));
    // Updated in place, because drawing the panel again would interrupt the drag.
    const slide = h('input', { type: 'range', min: String(a.min), max: String(top), value: String(d.bid), 'aria-label': 'Your bid', oninput: e => { d.bid = +e.target.value; out.textContent = d.bid; place.textContent = `Bid ${d.bid}`; } });
    return [H('Your bid'), st.deadline && h('div', { class: 'fuse', style: `--t:${st.deadline - (Date.now() - st.at)}ms` }), auctionBox(v),
      can ? [row([1, 2, 5].map(n => a.min - 1 + n).filter(n => n <= top).map(n => btn(`Bid ${n}`, () => send(n)))), a.min < top && h('div', { class: 'slide' }, slide, out)] : h('p', {}, `You need ${a.min} to stay in, and have ${a.max}.`),
      a.vetoes.length > 0 && h('label', { class: 'opt' }, h('input', { type: 'checkbox', checked: d.veto != null, onchange: e => { d.veto = e.target.checked ? a.vetoes[0] : null; render(); } }), h('span', {}, 'Pay with a Veto if I win')),
      row(can && a.min < top && place, btn('Pass', () => answer({ bid: null })))];
  },
  revive: a => { d.n ??= Math.min(a.have.n, a.free); d.s ??= 0; const c = d.n + d.s, cost = Math.max(0, c - a.free) * 2; return [H('Revive crews', `Up to 3 a turn. ${a.free} free, then 2 lumen each.`), crewSteppers({ n: Math.min(3, a.have.n), s: Math.min(1, a.have.s) }, d), row(go(c ? `Revive ${c}${cost ? ` for ${cost}` : ' free'}` : 'Revive nobody', () => answer({ n: d.n, s: d.s }), { disabled: c > 3 || cost > a.funds }))]; },
  unmask: a => { d.t ??= []; return [H('Drop the act?', 'You are incognito wherever you share a territory. Pick any where you want to count, and fight, as normal crews this turn.'), h('div', { class: 'choices' }, a.terrs.map(t => h('button', { class: 'chip', 'aria-pressed': String(d.t.includes(t)), onclick: () => { d.t = d.t.includes(t) ? d.t.filter(x => x !== t) : [...d.t, t]; render(); } }, tn(t)))), row(go(d.t.length ? 'Reveal yourself there' : 'Stay incognito', () => answer({ terrs: d.t })))]; },
  incognito: a => [H(`Stay incognito in ${tn(a.t)}?`, 'If you do, you cannot fight, hold or harvest there this turn, and nobody can fight you.'), row(go('Stay incognito', () => answer({ hide: true })), btn('Be seen', () => answer({ hide: false })))],
  cutin: a => [H('Take your turn now?', `${fn(a.before)} would move next. You can go at any point in the order.`), row(go('Go now', () => answer({ now: true })), btn('Wait', () => answer({ now: false })))],
  tagalong: a => [H('Slip aboard?', `${fn(a.f)} shipped crews. Send one of yours to ${nodeName(a.to)} for free.`), row(go('Send one', () => answer({ go: true })), btn('Not this time', () => answer({ go: false })))],
  embargo: a => [H('Stop this shipment?', `${fn(a.f)} is shipping ${a.count} to ${nodeName(a.to)}. A Veto will turn them back.`), row(btn('Play a Veto', () => answer({ card: a.cards[0] })), go('Let it through', () => answer({ card: null })))],
  veto: a => [H('Play a Veto?', `${fn(a.owner)}: ${a.label}.`), row(...a.cards.map(c => btn(`Cancel it with ${cardName(c)}`, () => answer({ card: c }))), go('Let it happen', () => answer({ card: null })))],
  turn: turnPanel,
  pick: a => [H('Choose your next battle'), h('div', { class: 'choices' }, a.battles.map(b => btn([badge(b.opp), `${tn(b.t)} against ${fn(b.opp)}`], () => answer(b), { class: 'chip' })))],
  cue: a => { d.play ??= false; return [H(`Cue ${fn(a.target)}`, 'Order them to play, or not play, one kind of card. They obey if they can.'), choice([true, false], d.play, x => d.play = x, x => (x ? 'Must play' : 'Must not play')), choice(a.what, d.what, x => d.what = x, x => KINDS[x].name), row(go('Give the Cue', () => answer({ what: d.what, play: d.play }), { disabled: !d.what }), btn('Say nothing', () => answer({ what: null })))]; },
  foresee: a => [H(`Read ${fn(a.target)}’s plan`, 'They must show you one element, and cannot change it.'), h('div', { class: 'choices' }, [['leader', 'Leader'], ['weapon', 'Weapon'], ['defense', 'Defence'], ['dial', 'Number']].map(([el, t]) => btn(t, () => answer({ el }), { class: 'chip' }))), row(a.whole.length > 0 && btn('Play a Veto to see everything', () => answer({ card: a.whole[0] })), btn('Look away', () => answer({ el: null })))],
  commit: (a, v) => { const el = a.el, name = { leader: 'leader', weapon: 'weapon', defense: 'defence', dial: 'number' }[el]; const list = el === 'leader' ? [...a.leaders, ...a.understudies] : el === 'weapon' ? [...a.weapons, null] : [...a.defenses, null]; if (!(a.leaders.length || a.understudies.length)) list.splice(0, 9, null); if (d.v === undefined && el !== 'dial') d.v = list.at(-1); return [H(`Show the Orrery your ${name}`, `You are fighting ${fn(a.opp)} in ${tn(a.t)}. Whatever you choose is final.`), cueNote(a), el === 'dial' ? dialer(a) : choice(list, d.v, x => d.v = x, x => (x === null ? `No ${name}` : typeof x === 'string' ? leaderLabel(x) : cardName(x))), row(go('Show it', () => answer(el === 'dial' ? { value: d.dial, lumen: d.lumen } : { value: d.v })))]; },
  plan: planPanel,
  treachery: a => [H('Treachery!', `${LEADERS[a.leader].name} is in your pay. Reveal it and win this battle without loss?`), row(go('Reveal the turncoat', () => answer({ call: true })), btn('Say nothing', () => answer({ call: false })))],
  spoils: a => { d.loss ??= 0; d.disc ??= []; return [H('You won', a.losses.length > 1 ? 'Choose which crews to lose, and any cards to throw away.' : 'Discard any cards you no longer want.'), a.losses.length > 1 && choice(a.losses.map((_, i) => i), d.loss, x => d.loss = x, i => `Lose ${a.losses[i].n}${a.losses[i].s ? ` and ${a.losses[i].s} starred` : ''}`), h('div', { class: 'choices' }, a.cards.map(c => h('button', { class: 'chip', 'aria-pressed': String(d.disc.includes(c)), onclick: () => { d.disc = d.disc.includes(c) ? d.disc.filter(x => x !== c) : [...d.disc, c]; render(); } }, `Discard ${cardName(c)}`))), row(go('Done', () => answer({ loss: d.loss, discard: d.disc })))]; },
  capture: a => [H('Take a hostage?', `Take one of ${fn(a.from)}’s leaders at random.`), row(go('Take one', () => answer({ take: true })), btn('Leave them', () => answer({ take: false })))],
  hostage: a => [H(`You have ${LEADERS[a.leader].name}`, `Strength ${LEADERS[a.leader].v}. Keep them to use in one battle, or drown them for 2 lumen.`), row(go('Keep them', () => answer({ kill: false })), btn('Drown them for 2', () => answer({ kill: true })))],
  answer: a => [H(`${fn(a.from)} asks`, h('blockquote', {}, a.text), 'You must answer truthfully.'), row(btn('Yes', () => answer({ yes: true })), btn('No', () => answer({ yes: false })))],
};

function turnPanel(a, v, ui) {
  const f = v.you, res = v.reserves[f], here = Object.keys(v.board).filter(k => v.board[k][f]);
  const modes = [!a.shipped && size(res) && ['in', f === 'warden' ? 'Bring on reserves' : 'Ship from reserve'], !a.shipped && a.guild && here.length && ['cross', 'Ship across'], !a.shipped && a.guild && here.length && ['out', 'Ship home'], (!a.moved || a.wind) && here.length && ['move', a.moved ? 'Move again (Fair Wind)' : 'Move']].filter(Boolean);
  if (!modes.some(m => m[0] === d.mode)) { d.mode = modes[0]?.[0]; d.from = d.to = null; }
  const from = d.mode !== 'in', have = from ? v.board[d.from]?.[f] : res;
  if (from && d.from && !have) d.from = d.to = null;
  const dests = !d.mode || d.mode === 'out' ? [] : d.mode === 'move' ? (d.from ? [...R.reach(v, f, d.from)] : []) : from && !d.from ? [] : R.NODES.filter(k => R.canLand(v, f, k, d.mode === 'in') && !(d.from && unkey(k).t === unkey(d.from).t));
  if (d.to && !dests.includes(d.to)) d.to = null;
  ui.sel = d.to || d.from; ui.lit = dests.length ? dests : from && !d.from ? here : [];
  ui.click = k => { if (dests.includes(k)) d.to = k; else if (from && here.includes(k)) { d.from = k; d.to = null; d.n = v.board[k][f].n; d.s = v.board[k][f].s; } render(); };
  d.n = Math.min(d.n ?? (d.mode === 'in' ? 1 : have?.n ?? 0), have?.n ?? 0); d.s = Math.min(d.s ?? 0, have?.s ?? 0);
  const c = d.n + d.s, cost = d.mode === 'move' || !c || (d.mode !== 'out' && !d.to) ? 0 : R.shipCost(v, f, d.mode, d.to && unkey(d.to).t, c, d.veto != null);
  const ready = c && (from ? d.from : 1) && (d.mode === 'out' || d.to), wind = d.mode === 'move' && a.moved;
  return [H('Your turn', a.shipped ? (a.moved ? 'You have moved.' : 'Now move one group, or end your turn.') : 'Ship first if you want to, then move one group.'),
    modes.length > 0 && choice(modes.map(m => m[0]), d.mode, x => { d = { mode: x }; }, m => modes.find(x => x[0] === m)[1]),
    d.mode && h('p', { class: 'hint' }, from && !d.from ? 'Choose a group on the chart.' : d.mode === 'out' ? `From ${nodeName(d.from)}.` : `${d.from ? `From ${nodeName(d.from)}. ` : ''}${d.to ? `To ${nodeName(d.to)}.` : dests.length ? 'Choose a lit territory on the chart.' : 'There is nowhere they can go.'}`),
    d.mode && have && crewSteppers(have, d),
    d.mode === 'in' && a.vetoes.length > 0 && h('label', { class: 'opt' }, h('input', { type: 'checkbox', checked: d.veto != null, onchange: e => { d.veto = e.target.checked ? a.vetoes[0] : null; render(); } }), h('span', {}, 'Use a Veto to ship at half price')),
    d.mode && row(go(d.mode === 'move' ? `Move ${c}` : `Ship ${c}${cost ? ` for ${cost}` : ''}`, async () => { if (await answer(d.mode === 'move' ? { a: 'move', from: d.from, to: d.to, n: d.n, s: d.s, wind } : { a: 'ship', mode: d.mode, from: d.from, to: d.to, n: d.n, s: d.s, veto: d.veto })) d = {}; }, { disabled: !ready || cost > a.funds }), cost > a.funds && h('span', { class: 'hint' }, `You can spend ${a.funds}.`)),
    a.leaders.length > 0 && h('div', {}, h('p', { class: 'hint' }, 'You may revive one leader as you end your turn:'), choice([null, ...a.leaders.map(l => l.id)], d.leader ?? null, x => d.leader = x, l => (l ? leaderLabel(l) : 'Nobody'))),
    row(btn('End turn', () => answer({ a: 'end', leader: d.leader })))];
}
const cueNote = a => a.voice && h('p', { class: 'cue' }, `The Masque orders you ${a.voice.play ? 'to play' : 'not to play'} ${KINDS[a.voice.what].name}.`);
function dialer(a) {
  d.lumen = Math.min(d.lumen ?? 0, a.funds); const top = a.force.n + a.force.s * a.starVal, vals = []; for (let x = 0; x <= top; x += a.advanced ? .5 : 1) if (R.lossOptions(a.force, x, a.starVal, a.advanced, d.lumen).length) vals.push(x);
  if (!vals.includes(d.dial)) d.dial = vals[0] ?? 0; const i = Math.max(0, vals.indexOf(d.dial)), o = R.lossOptions(a.force, d.dial, a.starVal, a.advanced, d.lumen)[0];
  return [a.advanced && stepper('Lumen to spend', d.lumen, 0, Math.min(a.funds, size(a.force)), x => d.lumen = x), h('label', { class: 'slide' }, h('span', {}, 'Number: ', h('b', {}, String(d.dial).replace('.5', '½').replace(/^0½/, '½'))), h('input', { type: 'range', min: '0', max: String(vals.length - 1), value: String(i), 'aria-valuetext': String(d.dial), oninput: e => { d.dial = vals[+e.target.value]; e.target.previousSibling.lastChild.textContent = String(d.dial).replace('.5', '½').replace(/^0½/, '½'); }, onchange: () => render() })), h('p', { class: 'hint' }, `If you win you lose ${o ? size(o) : 0} of your ${size(a.force)} crews here. If you lose, you lose them all.`)];
}
function planPanel(a, v) {
  const L = a.lock, B = v.battle; if (d.who === undefined) { d.who = L?.el === 'leader' ? L.value : a.leaders[0] ?? a.understudies[0] ?? null; d.w = L?.el === 'weapon' ? L.value : null; d.d = L?.el === 'defense' ? L.value : null; if (L?.el === 'dial') { d.dial = L.value; d.lumen = L.lumen; } }
  const led = d.who !== null, cardL = x => (x === null ? 'None' : cardName(x)), locked = e => L?.el === e;
  const val = typeof d.who === 'string' ? LEADERS[d.who].v : 0, seen = B.seen, open = B.open;
  const body = [H(`Battle in ${tn(a.t)}`), h('p', {}, a.agg ? 'You attack ' : 'You defend against ', who(a.opp), `. They have ${size(a.oppForce)} crew${size(a.oppForce) === 1 ? '' : 's'}${a.oppForce.s ? `, ${a.oppForce.s} starred` : ''}; you have ${size(a.force)}. ${a.agg ? 'You win ties.' : 'They win ties.'}`), cueNote(a),
    seen && h('p', { class: 'cue' }, `${fn(seen.f)} showed: ${seen.el === 'dial' ? `number ${seen.value}` : seen.value === null ? `no ${seen.el === 'defense' ? 'defence' : seen.el}` : typeof seen.value === 'string' ? LEADERS[seen.value].name : cardName(seen.value)}.`),
    open && h('p', { class: 'cue' }, `${fn(open.f)}’s plan: ${planText(open.plan)}.`), L && h('p', { class: 'cue' }, 'What you showed the Orrery is fixed.'),
    h('h3', {}, 'Leader'), locked('leader') ? h('p', {}, typeof L.value === 'string' ? leaderLabel(L.value) : L.value === null ? 'None available' : cardName(L.value)) : led ? choice([...a.leaders, ...a.understudies], d.who, x => d.who = x, x => (typeof x === 'string' ? leaderLabel(x) : `${cardName(x)} · 0`)) : h('p', {}, 'You have no leader, so you cannot play cards.'),
    a.conj && led && h('label', { class: 'opt' }, h('input', { type: 'checkbox', checked: !!d.conj, onchange: e => { d.conj = e.target.checked; render(); } }), h('span', {}, 'Add the Conjunction (+2, cannot turn coat)')),
    led && [h('h3', {}, 'Weapon'), locked('weapon') ? h('p', {}, cardL(L.value)) : choice([null, ...a.weapons], d.w, x => d.w = x, cardL), h('h3', {}, 'Defence'), locked('defense') ? h('p', {}, cardL(L.value)) : choice([null, ...a.defenses], d.d, x => d.d = x, cardL)],
    h('h3', {}, 'Crews'), locked('dial') ? h('p', {}, `Number ${L.value}${L.lumen ? `, ${L.lumen} lumen` : ''}`) : dialer(a)];
  return [...body, h('p', { class: 'sum' }, `Total if your leader lives: ${(d.dial || 0) + val + (d.conj ? 2 : 0)}`), row(go('Commit plan', () => answer({ ...(typeof d.who === 'string' ? { leader: d.who } : { understudy: d.who }), weapon: led ? d.w : null, defense: led ? d.d : null, dial: d.dial || 0, lumen: d.lumen || 0, conj: !!d.conj })))];
}
const planText = p => [`number ${p.dial}`, p.leader ? `${LEADERS[p.leader].name} (${LEADERS[p.leader].v})` : p.understudy != null ? cardName(p.understudy) : 'no leader', p.conj && 'the Conjunction', p.weapon != null && cardName(p.weapon), p.defense != null && cardName(p.defense), p.lumen && `${p.lumen} lumen`].filter(Boolean).join(', ');
// Shown once, when a game starts: your own powers in full and a line about everyone else.
function showFactions(v) {
  const card = f => { const mine = f === v.you; return h('section', { class: 'side won' + (mine ? ' mine' : ''), style: `--c:${F(f).color}` }, h('h3', {}, badge(f), fn(f), mine && ' (you)'), mine ? h('ul', {}, F(f).powers.map(p => h('li', {}, p)), v.opts.adv && h('li', {}, F(f).adv)) : h('p', {}, F(f).brief)); };
  dlg.replaceChildren(h('h2', {}, 'Factions in this game'), h('div', { class: 'versus' }, [...v.order].sort((a, b) => (b === v.you) - (a === v.you)).map(card)), row(go('Start playing', () => dlg.close()))); if (!dlg.open) dlg.showModal();
}
function showFaction(f) { dlg.replaceChildren(factionCard(f), row(go('Close', () => dlg.close()))); if (!dlg.open) dlg.showModal(); }
function showBattle(b) {
  if (dlg.open) return; const side = f => h('div', { class: 'side' + (b.winner === f ? ' won' : ''), style: `--c:${F(f).color}` }, h('h3', {}, badge(f), fn(f)), h('p', { class: 'big' }, String(b.totals?.[f] ?? b.plans[f].dial)), h('p', {}, planText(b.plans[f])));
  dlg.replaceChildren(h('h2', {}, `Battle in ${tn(b.t)}`), h('div', { class: 'versus' }, side(b.agg), side(b.def)), h('p', {}, { battle: `${fn(b.winner)} won.`, treachery: `Treachery! ${fn(b.winner)} won without loss.`, 'double treachery': 'Both leaders turned coat. Everyone lost.', explosion: 'Sunlance met Mail. Nothing there survived.' }[b.how] || ''), b.killed.length > 0 && h('p', {}, `Leaders lost: ${b.killed.map(l => LEADERS[l].name).join(', ')}.`), row(go('Close', () => dlg.close()))); dlg.showModal();
}

// ---------- my hand and things I can do any time ----------
function mine(v) {
  const f = v.you; if (!f) { shell.mine.hidden = true; return; } const has = k => v.hand.find(c => CARDS[c].kind === k), ally = R.alliesOf(v, f), openDeals = v.deals.filter(x => x.to === f && x.state === 'open');
  shell.mine.replaceChildren(...[
    h('div', { class: 'purse' }, who(f), h('span', { class: 'lumen' }, h('b', {}, v.lumen), ' lumen'), btn('My faction', () => showFaction(f), { class: 'quiet' })),
    openDeals.map(x => h('div', { class: 'offer' }, h('p', {}, who(x.by), ` offers a deal: “${raw(x.text)}”${x.amt ? ` They pay ${x.amt}.` : ''}`), row(go('Accept', () => op({ op: 'answerdeal', id: x.id, yes: true })), btn('Refuse', () => op({ op: 'answerdeal', id: x.id, yes: false }))))),
    h('div', { class: 'hand' }, v.hand.length ? v.hand.map(c => cardEl(c)) : h('p', { class: 'hint' }, 'You hold no Intrigue cards.')),
    h('dl', { class: 'facts' }, h('dt', {}, 'In your pay'), h('dd', {}, paid(v.turncoats) || 'Nobody'), v.loyal.length > 0 && [h('dt', {}, 'Sure to be loyal'), h('dd', {}, paid(v.loyal))],
      v.prophecy && [h('dt', {}, 'Your envelope'), h('dd', {}, `${fn(v.prophecy.f)} on turn ${v.prophecy.turn}`)], v.marker && [h('dt', {}, 'Next squall move'), h('dd', {}, v.marker)], v.peek && [h('dt', {}, 'Next Bloom card'), h('dd', {}, isUndertow(v.peek) ? 'Undertow' : tn(v.peek))],
      v.captives.length > 0 && [h('dt', {}, f === 'ledger' ? 'Your hostages' : 'Taken hostage'), h('dd', {}, v.captives.map(l => LEADERS[l].name).join(', '))], v.conj && v.opts.adv && [h('dt', {}, 'The Conjunction'), h('dd', {}, v.conjDead ? 'Lost' : v.conj.from ? `Ready from turn ${v.conj.from}` : `${v.conj.losses} of 7 crews lost`)]),
    !v.over && row(btn('Give or deal', () => dealDialog(v)), ally.length > 0 && btn('Back an ally', () => pledgeDialog(v, ally)), has('question') !== undefined && btn('Ask a Hard Question', () => questionDialog(v)), has('breath') !== undefined && btn('Use Second Breath', () => reviveDialog(v, 'Second Breath', 5, x => ({ op: 'breath', ...x }))), v.opts.special && special(v)),
    v.notes.length > 0 && h('details', {}, h('summary', {}, 'Your private notes'), h('ul', {}, v.notes.slice().reverse().map(n => h('li', {}, `Turn ${n.turn}: ${n.text}`))))].flat(9).filter(Boolean));
}
const vetoesOf = v => v.hand.filter(c => CARDS[c].kind === 'veto' || (v.you === 'masque' && CARDS[c].kind === 'curio'));
function special(v) {
  const c = vetoesOf(v)[0]; if (c === undefined) return null;
  if (v.you === 'mint') return btn('Veto: recover for free', () => reviveDialog(v, 'Recover with a Veto', 3, x => ({ op: 'special', card: c, ...x })));
  if (v.you === 'ledger') return btn('Veto: swap cards', () => { let to = v.order.find(f => f !== v.you); const give = new Set(); form('Swap cards', ['Take cards at random from one player, giving one back for each.', pickPlayer(v, x => to = x), h('div', { class: 'checks' }, v.hand.filter(x => x !== c).map(x => check(`Give ${cardName(x)}`, y => (y ? give.add(x) : give.delete(x)))))], 'Swap', () => op({ op: 'special', card: c, to, give: [...give] })); });
  if (v.you === 'warden') return btn('Veto: call an Undertow', () => { const s = h('select', {}, Object.keys(TERR).map(t => h('option', { value: t }, tn(t)))); form('Call an Undertow', ['It destroys crews only in open water.', s], 'Call it', () => op({ op: 'special', card: c, t: s.value })); });
}
const pickPlayer = (v, set, list = v.order.filter(f => f !== v.you)) => h('select', { 'aria-label': 'Player', onchange: e => set(e.target.value) }, list.map(f => h('option', { value: f }, fn(f))));
const check = (t, on) => h('label', { class: 'opt' }, h('input', { type: 'checkbox', onchange: e => on(e.target.checked) }), h('span', {}, t));
const num = (at = {}) => h('input', { type: 'number', min: '0', value: '0', inputmode: 'numeric', ...at });
function form(title, body, label, submit) { dlg.replaceChildren(h('h2', {}, title), ...body.map(x => (typeof x === 'string' ? h('p', {}, x) : x)), row(go(label, async () => { if (await submit()) dlg.close(); }), btn('Cancel', () => dlg.close()))); dlg.showModal(); }
function dealDialog(v) { let to = v.order.find(f => f !== v.you); const amt = num({ 'aria-label': 'Lumen', max: String(v.lumen) }), text = h('input', { maxLength: 300, placeholder: 'What you both agree to (leave blank for a gift)', 'aria-label': 'Terms' }); form('Give or deal', ['Lumen you add is paid when they accept. A deal is announced to everyone and must be honoured. It cannot involve cards, leaders, crews or powers.', pickPlayer(v, x => to = x), h('label', {}, 'Lumen ', amt), text], 'Send', () => (text.value.trim() ? op({ op: 'deal', to, amt: +amt.value, text: text.value }) : op({ op: 'gift', to, amt: +amt.value }))); }
function pledgeDialog(v, ally) { let to = ally[0]; const amt = num({ 'aria-label': 'Lumen' }); form('Back an ally', [`Your ally can spend up to this much of your lumen on cards and shipments${v.you === 'mint' ? ', and on revivals' : ''}. Set it to 0 to stop.`, pickPlayer(v, x => to = x, ally), h('label', {}, 'Up to ', amt)], 'Set', () => op({ op: 'pledge', to, amt: +amt.value })); }
function reviveDialog(v, title, max, mk) { const f = v.you, dead = v.dead.filter(l => LEADERS[l].f === f), L = h('select', { 'aria-label': 'Leader' }, h('option', { value: '' }, 'Crews instead'), dead.map(l => h('option', { value: l }, `${LEADERS[l].name} (${LEADERS[l].v})`)), f === 'seer' && v.conjDead && max === 5 && h('option', { value: 'conj' }, 'The Conjunction')), n = num({ max: String(v.tanks[f].n), 'aria-label': 'Crews' }), s = num({ max: String(v.tanks[f].s), 'aria-label': 'Starred crews' }); form(title, [`Recover one leader, or up to ${max} crews. You have lost ${size(v.tanks[f])} crews.`, L, h('label', {}, 'Crews ', n), v.tanks[f].s > 0 && h('label', {}, 'Starred ', s)].filter(Boolean), 'Recover', () => op(mk(L.value ? { leader: L.value } : { n: +n.value, s: +s.value }))); }
function questionDialog(v) {
  let to = v.order.find(f => f !== v.you); const box = h('div'), T = h('select', { 'aria-label': 'Question', onchange: () => draw() }); let get;
  const draw = () => { const sel = (o, p) => h('select', { 'aria-label': p }, o.map(([a, b]) => h('option', { value: a }, b))); let e;
    if (T.value === 'holds') { e = sel(Object.entries(KINDS).map(([k, x]) => [k, x.name]), 'Card'); get = () => ({ type: 'holds', kind: e.value }); } else if (T.value === 'turncoat') { e = sel(Object.values(LEADERS).filter(l => v.order.includes(l.f)).map(l => [l.id, `${l.name} (${fn(l.f)})`]), 'Leader'); get = () => ({ type: 'turncoat', leader: e.value }); } else if (T.value === 'lumen') { e = num({ value: '5', 'aria-label': 'Amount' }); get = () => ({ type: 'lumen', n: +e.value }); } else if (T.value === 'prophecy') { e = sel(v.order.filter(f => f !== 'masque').map(f => [f, fn(f)]), 'Faction'); get = () => ({ type: 'prophecy', f: e.value }); } else { e = h('input', { maxLength: 200, placeholder: 'A yes-or-no question', 'aria-label': 'Your question' }); get = () => ({ type: 'text', text: e.value }); } box.replaceChildren(e); };
  const fill = () => { T.replaceChildren(...[['holds', 'Do you hold this kind of card?'], ['turncoat', 'Is this leader in your pay?'], ['lumen', 'Do you have at least this much lumen?'], to === 'masque' && ['prophecy', 'Does your envelope name them?'], !v.bots.includes(to) && ['text', 'Ask something else']].filter(Boolean).map(([a, b]) => h('option', { value: a }, b))); draw(); }; fill();
  form('Ask a Hard Question', ['Listed questions are answered by the game itself, so the answer is always true.', pickPlayer(v, x => { to = x; fill(); }), T, box], 'Ask', () => op({ op: 'question', to, q: get() }));
}

function seats(v) {
  shell.seats.replaceChildren(h('h2', {}, 'Factions'), h('p', { class: 'hint' }, `Hold ${v.needed} havens at the end of a turn to win.`), h('ul', {}, v.turnOrder.map(f => { const p = st.people.find(x => x.f === f), al = R.alliesOf(v, f), dead = v.dead.filter(l => LEADERS[l].f === f), bot = v.bots.includes(f);
    return h('li', { class: v.turnF === f || v.waiting?.includes(f) ? 'on' : '', onclick: e => { if (!e.target.closest('button:not(.fac)')) showFaction(f); } }, h('div', {}, h('button', { class: 'fac', title: 'About this faction' }, who(f)), h('em', {}, raw(p?.name || ''), p?.bot ? ' (computer)' : bot ? ' (computer playing)' : !p?.online ? ' (offline)' : '')), h('small', {}, `Havens ${R.havenCount(v, [f, ...al])} · Reserve ${size(v.reserves[f])} · Lost ${size(v.tanks[f])}${v.handCount ? ` · Cards ${v.handCount[f]}` : ''}`), al.length > 0 && h('small', {}, `Allied with ${al.map(fn).join(', ')}`), dead.length > 0 && h('small', {}, `Leaders lost: ${dead.map(l => LEADERS[l].name).join(', ')}`),
      p && !p.bot && !v.over && (p.me ? btn(bot ? 'Take back my seat' : 'Let the computer play for me', () => act({ type: 'computer', id: p.id, on: !bot }), { class: 'quiet' }) : st.host && !p.online && !bot && btn('Let the computer play', () => act({ type: 'computer', id: p.id, on: true }), { class: 'quiet' }))); })),
    v.discard.length ? h('details', {}, h('summary', {}, `Discarded Intrigue cards (${v.discard.length})`), h('p', {}, v.discard.map(cardName).join(', '))) : '');
}
// Rebuilt only when the list changes, so an open menu or a choice is not lost.
function sendTo(v) {
  const el = shell.to, was = el.value || 'all', list = [['all', 'Everyone'], ['allies', 'Allies only'], ...v.order.filter(f => f !== v.you).map(f => [f, `${fn(f)} only${v.bots.includes(f) ? ' (computer)' : ''}`])], sig = JSON.stringify(list);
  if (el.dataset.sig === sig) return;
  el.dataset.sig = sig; el.replaceChildren(...list.map(([x, t]) => h('option', { value: x }, t))); el.value = was;
}
function feed(v) {
  const names = { log: 'Log', chat: 'Talk', deals: 'Deals' }, count = v.chat.length; if (tab === 'chat') seen = count;
  shell.tabs.replaceChildren(...Object.keys(names).map(t => h('button', { role: 'tab', 'aria-selected': String(t === tab), onclick: () => { tab = t; render(); } }, names[t], t === 'chat' && count > seen && h('i', { class: 'new' }, count - seen))));
  const el = shell.feed, low = el.scrollHeight - el.scrollTop - el.clientHeight < 60 || el.dataset.tab !== tab;
  el.dataset.tab = tab; el.replaceChildren(...(tab === 'log' ? v.log.map(l => h('p', { class: l.cls || '' }, l.text)) : tab === 'chat' ? v.chat.map(c => h('p', {}, badge(c.f), h('b', {}, raw(st.people.find(p => p.f === c.f)?.name || tr(fn(c.f)))), c.to && h('em', {}, !c.only ? ' to allies' : c.only === v.you ? ' to you' : ` to ${fn(c.only)}`), ' ', raw(c.text))) : v.deals.map(x => h('p', {}, who(x.by), ' to ', who(x.to), `: “${raw(x.text)}”${x.amt ? ` for ${x.amt}` : ''} `, h('em', {}, x.state)))));
  if (!el.children.length) el.append(h('p', { class: 'hint' }, tab === 'chat' ? 'Nobody has said anything yet.' : 'No deals yet.')); if (low) el.scrollTop = 1e6; shell.form.hidden = !v.you; sendTo(v);
}
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
if (me && invite() && invite() !== me.code) home(); else connect();
