// HTTP server: static files, lobbies, live updates (server-sent events) and saved games. No dependencies.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Game, RuleError } from './engine.js';
import { step, answers } from './ai.js';
import { readNames, defaults } from '../shared/names.js';
import { FIDS, OPTIONS } from '../shared/data.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = process.env.GYRE_DATA || path.join(ROOT, 'data');
const PORT = +process.env.PORT || 8137, HOST = process.env.HOST || '0.0.0.0';
// Milliseconds a computer player takes over a decision. Anything unusable means the default.
const pace = parseFloat(process.env.GYRE_PACE), PACE = pace >= 0 ? pace : 2500;
// They take a third of the time over bids, which come in long runs, and over the choices view() keeps secret, so a pause gives less away.
const QUICK = new Set(['bid', 'veto', 'barometer', 'charge', 'treachery', 'embargo']);
// How long the host may be away before someone else takes over.
const GRACE = +(process.env.GYRE_GRACE ?? 60000);
// Seconds a person may take over a decision before the computer plays for them. 0 switches this off.
const AWAY = Math.max(0, Number(process.env.GYRE_AWAY || 60)) || 0;
// The same when only one person is playing, so nobody else is kept waiting. Three hours, unless GYRE_AWAY is off or longer.
const AWAY_SOLO = Math.max(0, Number(process.env.GYRE_AWAY_SOLO || (AWAY && Math.max(AWAY, 10800)))) || 0;
// Seconds to bid, the standard first, and the least that someone playing only against computers gets.
const TIMERS = [10, 15, 30, 0], BID_SOLO = 30;
// Days without a change before a table nobody is connected to is deleted: finished games, then everything else. 0 keeps them for good.
const days = (v, d) => { const n = parseFloat(v); return n >= 0 ? n : d; };
const KEEP_DONE = days(process.env.GYRE_KEEP_DONE, 7), KEEP = days(process.env.GYRE_KEEP, 30);
// Saved games can be left alone for one run. They are neither loaded nor changed.
const FRESH = process.env.GYRE_SAVES === 'ignore';
fs.mkdirSync(DATA, { recursive: true });
const rooms = new Map();
const no = m => { throw new RuleError(m); };
// Names are read afresh on each request, so edits show up when a player reloads the page.
// Each table uses one of these two sets, chosen when it is created.
const NAMES = { open: process.env.GYRE_NAMES || path.join(ROOT, 'names.json'), original: path.join(ROOT, 'names.original.json') };
function namesFile(set) {
  try { return readNames(JSON.parse(fs.readFileSync(NAMES[set], 'utf8'))); } catch (e) { return { names: defaults(), warnings: [`could not be read, so the built-in names are used (${e.message})`] }; }
}
for (const set in NAMES) for (const w of namesFile(set).warnings) console.warn(`${path.basename(NAMES[set])}:`, w);
const token = () => crypto.randomBytes(18).toString('base64url');
const newCode = () => { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let c; do c = Array.from({ length: 5 }, () => A[crypto.randomInt(A.length)]).join(''); while (rooms.has(c) || fs.existsSync(path.join(DATA, c + '.json'))); return c; };
const clean = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 24) || no('Enter your name.');

const here = q => !q.bot && !q.left;

class Room {
  constructor(d) { Object.assign(this, { players: [], opts: {}, timer: TIMERS[0], names: 'open', game: null, ...d }); if (!TIMERS.includes(this.timer)) this.timer = TIMERS[0]; this.streams = new Map(); this.due = new Map(); this.next = this.players.length + 1; }
  save() {
    const d = { code: this.code, players: this.players, opts: this.opts, timer: this.timer, names: this.names, config: this.game?.config, inputs: this.game?.inputs };
    const f = path.join(DATA, this.code + '.json'); fs.writeFileSync(f + '.tmp', JSON.stringify(d)); fs.renameSync(f + '.tmp', f);
  }
  online(p) { return (this.streams.get(p.token)?.size || 0) > 0; }
  state(p) {
    const people = this.players.map(q => ({ id: q.id, name: q.name, f: q.f, bot: q.bot, host: !!q.host, online: q.bot || this.online(q), me: q === p }));
    return { code: this.code, host: !!p.host, people, away: p.away ? this.patience() || null : null, awayIn: this.dueFor(p.f) ? this.dueFor(p.f) - Date.now() : null, opts: this.opts, timer: this.timer, names: this.names, deadline: this.deadline ? this.deadline - Date.now() : null, game: this.game ? this.game.view(p.f) : null };
  }
  push() { for (const p of this.players) for (const res of this.streams.get(p.token) || []) res.write(`data: ${JSON.stringify(this.state(p))}\n\n`); }
  changed() { if (!rooms.has(this.code)) return; this.clock(); this.watchAway(); this.save(); this.push(); this.wake(); }
  // The rulebook gives each bidder five seconds before they are taken to have passed. Here it is longer, and longer still for a lone player.
  // Chat and other actions do not extend that; a question that interrupts the bid pauses it.
  clock() {
    clearTimeout(this.bidTimer); this.deadline = null;
    const g = this.game; if (!g || !this.timer || g.S.over) return;
    const f = g.waiting()[0], p = g.top?.pending, now = Date.now(); let b = this.bid;
    if (!f || p.asks[f].kind !== 'bid') { if (b?.since) { b.used += now - b.since; b.since = null; } return; }
    if (b?.id !== p.id) b = this.bid = { id: p.id, used: 0, since: null, limit: this.timer };
    // Time is added if the other people go partway through a bid, and not taken back if they return.
    if (!this.players.some(q => here(q) && q.f && q.f !== f && !g.S.bots.includes(q.f))) b.limit = Math.max(b.limit, BID_SOLO);
    b.since ??= now; const due = b.since - b.used + b.limit * 1000;
    if (g.S.bots.includes(f)) return;
    this.deadline = due;
    this.bidTimer = setTimeout(() => {
      if (g.top?.pending?.id !== b.id) return;
      try { g.submit(f, { bid: null }); this.changed(); } catch (e) { console.error(`[${this.code}]`, e); }
    }, Math.max(0, due - now));
  }
  // Anyone who has kept the table waiting too long is played by the computer until they say they are back.
  // The clock only runs while somebody is connected, so a table left alone is still there later.
  occupied() { return this.players.some(q => here(q) && this.online(q)); }
  patience() { return this.players.filter(q => here(q) && q.f).length === 1 ? AWAY_SOLO : AWAY; }
  // `due` holds when each wait began, so the limit follows people leaving.
  dueFor(f) { const t = this.due.get(`${this.game?.top?.pending?.id}:${f}`); return t && t + this.patience() * 1000; }
  active(p) { for (const k of this.due.keys()) if (k.endsWith(':' + p.f)) this.due.delete(k); }
  watchAway() {
    clearTimeout(this.awayTimer); const g = this.game, was = this.due; this.due = new Map();
    if (!this.patience() || !g || g.S.over || !this.occupied()) return;
    for (const f of g.waiting()) if (!g.S.bots.includes(f)) { const k = `${g.top.pending.id}:${f}`; this.due.set(k, was.get(k) ?? Date.now()); }
    if (this.due.size) this.awayTimer = setTimeout(() => this.takeOver(), Math.min(2 ** 31 - 1, Math.max(0, Math.min(...this.due.values()) + this.patience() * 1000 - Date.now())));
  }
  takeOver() {
    const g = this.game, late = g.waiting().filter(f => this.dueFor(f) <= Date.now() + 5);
    for (const f of late) try {
      if (g.S.over || !g.waiting().includes(f) || g.S.bots.includes(f)) continue;
      this.due.delete(`${g.top.pending.id}:${f}`);
      // Handing over the seat would show everyone who holds the card in question, so only this answer is given.
      if (g.view(null).waiting === null) { for (const x of answers(g.view(f))) try { g.submit(f, x); break; } catch (e) { if (!(e instanceof RuleError)) throw e; } continue; }
      g.op(f, { op: 'bot', on: true }); const p = this.players.find(q => q.f === f); if (p) p.away = true;
    } catch (e) { console.error(`[${this.code}]`, e); }
    this.changed();
  }
  // Close a player's connections and make their token useless.
  drop(p) { const open = this.streams.get(p.token) || []; this.streams.delete(p.token); p.token = token(); for (const res of open) res.end(); }
  leave(p) {
    const g = this.game; this.drop(p);
    if (g && p.f) { p.left = true; if (!g.S.over && !g.S.bots.includes(p.f)) g.op(p.f, { op: 'bot', on: true }); } else this.players = this.players.filter(q => q !== p);
    if (p.host) { p.host = false; this.passHost(); }
    // Nobody can get back into a lobby without people.
    if (!g && !this.players.some(here)) this.remove();
  }
  remove() { for (const t of [this.hostTimer, this.bidTimer, this.awayTimer, this.botTimer]) clearTimeout(t); rooms.delete(this.code); fs.rmSync(path.join(DATA, this.code + '.json'), { force: true }); }
  // A game everyone has left counts as finished. The file's date is when the table last changed.
  tidy() {
    if (this.players.some(q => this.online(q))) return;
    const done = this.game && (this.game.S.over || !this.players.some(here)), keep = done ? KEEP_DONE : KEEP; if (!keep) return;
    const age = (Date.now() - fs.statSync(path.join(DATA, this.code + '.json')).mtimeMs) / 864e5; if (age < keep) return;
    this.remove(); console.log(`${new Date().toISOString()} Table ${this.code} deleted: ${done ? 'finished' : 'unfinished'}, unchanged for ${Math.floor(age)} days`);
  }
  // Prefer someone connected, then someone with a seat.
  passHost(connected) {
    const rank = q => 2 * this.online(q) + !!q.f, q = this.players.filter(q => here(q) && !q.host && (!connected || this.online(q))).sort((a, b) => rank(b) - rank(a))[0];
    if (!q) return false;
    for (const x of this.players) x.host = x === q; return true;
  }
  // Called whenever someone connects or disconnects.
  watchHost() {
    const h = this.players.find(q => q.host);
    if (h && this.online(h)) { clearTimeout(this.hostTimer); this.hostTimer = null; return; }
    if (!h) { if (this.passHost(true)) this.changed(); return; }
    this.hostTimer ??= setTimeout(() => { this.hostTimer = null; if (!this.online(h) && this.passHost(true)) this.changed(); }, GRACE);
  }
  wake() {
    const g = this.game; if (!g || g.S.over || !this.occupied()) return;
    // Each new decision gets its full pause; other changes, such as chat, leave the clock running.
    const p = g.top?.pending; if (this.botTimer && this.botFor === p?.id) return;
    clearTimeout(this.botTimer); this.botFor = p?.id;
    const quick = g.waiting().some(f => g.S.bots.includes(f) && QUICK.has(p.asks[f].kind));
    this.botTimer = setTimeout(() => {
      this.botTimer = null; let did = false;
      try { for (const f of g.S.order) { if (g.S.over || g.top?.pending?.id !== p?.id) break; if (g.S.bots.includes(f) && step(g, f)) did = true; } } catch (e) { console.error(`[${this.code}]`, e); }
      if (did) this.changed();
    }, quick ? PACE / 3 : PACE);
  }
  act(p, m) {
    const host = () => p.host || no('Only the host can do that.');
    if (m.type === 'leave') return this.leave(p);
    if (this.game) {
      const g = this.game;
      if (m.type === 'answer') { if (!p.f) no('You are watching this game.'); if (m.id !== g.top?.pending?.id) no('That decision has already moved on.'); g.submit(p.f, m.answer); } else if (m.type === 'op') { if (!p.f) no('You are watching this game.'); if (m.op?.op === 'bot') no('You cannot do that.'); g.op(p.f, m.op); } else if (m.type === 'computer') {
        const q = this.players.find(x => x.id === m.id && x.f && !x.bot) || no('No such player.');
        if (q.left) no('That player has left the table.');
        if (q !== p) { host(); if (m.on && this.online(q)) no('That player is still connected.'); }
        g.op(q.f, { op: 'bot', on: !!m.on }); q.away = false;
      } else no('Unknown action.');
      return;
    }
    switch (m.type) {
      case 'faction': { const q = m.id ? (host(), this.players.find(x => x.id === m.id && x.bot)) : p; if (!q) no('No such player.'); if (m.f && (!FIDS.includes(m.f) || this.players.some(x => x !== q && x.f === m.f))) no('That faction is taken.'); q.f = m.f || null; break; }
      case 'bot': host(); if (this.players.length >= 6) no('The table is full.'); do this.players.push({ id: this.next++, name: ['Tidewright', 'Gull', 'Barnacle', 'Old Salt', 'Petrel', 'Kelpie'].find(n => !this.players.some(q => q.name === n)), f: null, bot: true, token: token() }); while (m.fill && this.players.length < 6); break;
      case 'remove': { host(); const q = this.players.find(x => x.id === m.id && !x.host) || no('No such player.'); this.players = this.players.filter(x => x !== q); this.drop(q); break; }
      case 'opts': host(); this.opts = Object.fromEntries(Object.keys(OPTIONS).map(k => [k, !!m.opts?.[k]])); if (TIMERS.includes(m.timer)) this.timer = m.timer; break;
      case 'start': {
        host(); if (this.players.length < 2) no('Add at least one opponent.');
        const free = FIDS.filter(f => !this.players.some(q => q.f === f));
        for (const q of this.players) if (!q.f) q.f = free.splice(crypto.randomInt(free.length), 1)[0];
        this.game = new Game({ factions: this.players.map(q => q.f), opts: this.opts, seed: crypto.randomInt(2 ** 31), bots: this.players.filter(q => q.bot).map(q => q.f) });
        const people = this.players.filter(q => !q.bot).length, on = Object.keys(OPTIONS).filter(k => this.opts[k]);
        console.log(`${new Date().toISOString()} Game ${this.code} started: ${people} ${people === 1 ? 'person' : 'people'}, ${this.players.length - people} computer, options: ${on.join(', ') || 'none'}`); break;
      }
      default: no('Unknown action.');
    }
  }
}
if (!FRESH) for (const f of fs.readdirSync(DATA).filter(x => x.endsWith('.json'))) try {
  const { config, inputs, ...d } = JSON.parse(fs.readFileSync(path.join(DATA, f)));
  // Saves from before tables chose their names use the original ones.
  const r = new Room({ names: 'original', ...d, game: config ? Game.replay(config, inputs) : null }); r.next = Math.max(0, ...r.players.map(p => p.id)) + 1; rooms.set(r.code, r); r.clock(); r.wake();
} catch (e) { console.error('Could not restore', f, e.message); }
const tidy = () => { for (const r of [...rooms.values()]) try { r.tidy(); } catch (e) { console.error(`[${r.code}]`, e.message); } };
tidy(); setInterval(tidy, 864e5).unref();

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const body = req => new Promise((ok, bad) => { let s = ''; req.on('data', c => { s += c; if (s.length > 20000) { bad(new RuleError('That is too much data.')); req.destroy(); } }); req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch { bad(new RuleError('Bad request.')); } }); });
const find = (code, tok) => { const r = rooms.get(String(code || '').toUpperCase()) || no('That table is not open on the server at the moment.'); const p = r.players.find(x => !x.bot && x.token === tok) || no('You are not in that game.'); return [r, p]; };

export const server = http.createServer(async (req, res) => {
  const json = (c, d) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(JSON.stringify(d)); };
  let url; try { url = new URL(req.url, 'http://x'); } catch { return json(400, { error: 'Bad request.' }); }
  try {
    if (url.pathname === '/api/events') {
      const [r, p] = find(url.searchParams.get('code'), url.searchParams.get('token'));
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      const tok = p.token; if (!r.online(p)) r.active(p);
      if (!r.streams.has(tok)) r.streams.set(tok, new Set());
      r.streams.get(tok).add(res); r.watchHost(); r.watchAway(); r.push(); r.wake();
      const beat = setInterval(() => res.write(': \n\n'), 20000);
      req.on('close', () => { clearInterval(beat); r.streams.get(tok)?.delete(res); r.watchHost(); r.watchAway(); r.push(); });
      return;
    }
    if (req.method === 'POST') {
      const m = await body(req);
      if (url.pathname === '/api/create') { const r = new Room({ code: newCode(), names: m.names === 'original' ? 'original' : 'open' }); const p = { id: r.next++, name: clean(m.name), f: null, bot: false, host: true, token: token() }; r.players.push(p); rooms.set(r.code, r); r.save(); return json(200, { code: r.code, token: p.token }); }
      if (url.pathname === '/api/join') {
        const r = rooms.get(String(m.code || '').trim().toUpperCase()) || no('There is no game with that code.');
        if (!r.game && r.players.length >= 6) no('That table is full.');
        const p = { id: r.next++, name: clean(m.name), f: null, bot: false, token: token() }; r.players.push(p); r.save(); r.push(); return json(200, { code: r.code, token: p.token });
      }
      if (url.pathname === '/api/seat') { find(m.code, m.token); return json(200, { ok: true }); }
      if (url.pathname === '/api/act') { const [r, p] = find(m.code, m.token); r.act(p, m); r.active(p); r.changed(); return json(200, { ok: true }); }
      return json(404, { error: 'Not found' });
    }
    if (url.pathname === '/names.json') return json(200, Object.fromEntries(Object.keys(NAMES).map(set => [set, namesFile(set).names])));
    const name = url.pathname === '/' ? '/public/index.html' : url.pathname.startsWith('/shared/') ? url.pathname : '/public' + url.pathname;
    const file = path.normalize(path.join(ROOT, name));
    if (![path.join(ROOT, 'public') + path.sep, path.join(ROOT, 'shared') + path.sep].some(d => file.startsWith(d)) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'content-type': (TYPES[path.extname(file)] || 'application/octet-stream') + '; charset=utf-8', 'cache-control': 'no-cache' }); fs.createReadStream(file).pipe(res);
  } catch (e) {
    if (e instanceof RuleError) return json(400, { error: e.message });
    console.error(e); if (!res.headersSent) json(500, { error: 'Something went wrong on the server.' });
  }
});
server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${PORT} is already in use, by another program or another copy of Gyre. Stop that, or choose another port, for example: PORT=${PORT + 1} npm start`);
  else if (e.code === 'EACCES') console.error(`Not allowed to use port ${PORT}. Choose one above 1023, for example: PORT=8137 npm start`);
  else console.error(e);
  process.exit(1);
});
server.listen(PORT, HOST, () => { if (FRESH) console.log('Starting without the saved games. They are kept for next time.'); console.log(`Gyre is running at http://localhost:${server.address().port}`); });
// Every action is already saved, so stop at once when asked (containers send SIGTERM).
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => process.exit(0));
