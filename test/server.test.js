import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import { spawn } from 'node:child_process';
import { Game } from '../server/engine.js'; import { step } from '../server/ai.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gyre-test-')), sleep = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const root = path.join(import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname), '..');
const port = await freePort(), url = `http://127.0.0.1:${port}`;
// A saved game that stops at the first bid, with people in every seat.
{ const g = new Game({ factions: ['ledger', 'mint'], seed: 5 }); while (g.top.pending.asks[g.waiting()[0]].kind !== 'bid') step(g, g.waiting()[0]);
  fs.writeFileSync(path.join(dir, 'BBBBB.json'), JSON.stringify({ code: 'BBBBB', opts: {}, timer: 5, players: [{ id: 1, name: 'A', f: 'ledger', bot: false, host: true, token: 'a' }, { id: 2, name: 'B', f: 'mint', bot: false, token: 'b' }], config: g.config, inputs: g.inputs }));
  const bid = JSON.parse(fs.readFileSync(path.join(dir, 'BBBBB.json'))); fs.writeFileSync(path.join(dir, 'first-bid.txt'), JSON.stringify({ ...bid, timer: 0 })); }
const proc = spawn(process.execPath, ['server/index.js'], { cwd: root, env: { ...process.env, PORT: port, HOST: '127.0.0.1', GYRE_DATA: dir, GYRE_PACE: 20, GYRE_GRACE: 300 }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => proc.stdout.once('data', r));
test.after(() => { proc.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

const post = async (p, m) => { const r = await fetch(`${url}/api/${p}`, { method: 'POST', body: JSON.stringify(m) }); return { status: r.status, ...await r.json() }; };
async function watch(seat) {
  const c = new AbortController(), w = { state: null, ended: false, stop: () => c.abort() }, r = await fetch(`${url}/api/events?code=${seat.code}&token=${seat.token}`, { signal: c.signal }); w.status = r.status;
  (async () => { let s = ''; const d = new TextDecoder(); try { for await (const x of r.body) { s += d.decode(x, { stream: true }); const parts = s.split('\n\n'); s = parts.pop(); for (const p of parts) if (p.startsWith('data: ')) w.state = JSON.parse(p.slice(6)); } } catch { /* stopped */ } w.ended = true; })(); return w;
}
const until = async (what, f) => { for (let i = 0; i < 150; i++) { if (f()) return; await sleep(20); } assert.fail('Timed out: ' + what); };
const table = async () => { const a = await post('create', { name: 'Ann' }), b = await post('join', { code: a.code, name: 'Bob' }); return [a, b, await watch(a), await watch(b)]; };

test('starting without saved games leaves them alone', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gyre-test-')), f = path.join(d, 'BBBBB.json'); fs.copyFileSync(path.join(dir, 'BBBBB.json'), f); const before = fs.readFileSync(f, 'utf8'), port2 = await freePort(), u = `http://127.0.0.1:${port2}/api/`;
  const run = async (saves, fn) => { const p = spawn(process.execPath, ['server/index.js'], { cwd: root, env: { ...process.env, PORT: port2, HOST: '127.0.0.1', GYRE_DATA: d, GYRE_SAVES: saves }, stdio: ['ignore', 'pipe', 'inherit'] }); try { await new Promise(r => p.stdout.on('data', x => /running/.test(x) && r())); await fn((q, m) => fetch(u + q, { method: 'POST', body: JSON.stringify(m) }).then(async r => ({ status: r.status, ...await r.json() }))); } finally { p.kill(); await new Promise(r => (p.exitCode ?? p.signalCode) !== null ? r() : p.once('exit', r)); } };
  const old = { code: 'BBBBB', token: 'a' }; let fresh;
  await run('ignore', async ask => { assert.equal((await ask('seat', old)).status, 400); fresh = await ask('create', { name: 'Ann' }); assert.equal(fresh.status, 200); });
  assert.equal(fs.readFileSync(f, 'utf8'), before);
  await run('use', async ask => { for (const s of [old, fresh]) assert.equal((await ask('seat', { code: s.code, token: s.token })).status, 200); }); fs.rmSync(d, { recursive: true, force: true });
});
test('a malformed address gets a 400 and the server carries on', async () => {
  const reply = await new Promise(r => { const s = net.connect(port, '127.0.0.1', () => s.write('GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n')); let t = ''; s.on('data', d => t += d); s.on('close', () => r(t)); });
  assert.match(reply, /^HTTP\/1\.1 400/); assert.equal((await fetch(url)).status, 200);
});
test('the host can fill the empty seats with computer players', async () => {
  const [a, b, wa, wb] = await table(); assert.equal((await post('act', { ...b, type: 'bot', fill: true })).status, 400);
  await post('act', { ...a, type: 'bot' }); await until('one', () => wa.state?.people.length === 3); await post('act', { ...a, type: 'bot', fill: true }); await until('full', () => wa.state.people.length === 6);
  assert.equal(wa.state.people.filter(p => p.bot).length, 4); assert.equal(new Set(wa.state.people.map(p => p.name)).size, 6); assert.equal((await post('act', { ...a, type: 'bot', fill: true })).status, 400);
  let out = ''; proc.stdout.on('data', x => out += x);
  await post('act', { ...a, type: 'start' }); await until('start', () => wa.state.game?.order.length === 6); await until('log line', () => out.includes(`Game ${a.code} started: 2 people, 4 computer`)); wa.stop(); wb.stop();
});
test('someone removed from the lobby is disconnected and turned away', async () => {
  const [a, b, wa, wb] = await table(); await until('lobby', () => wa.state?.people.length === 2);
  await post('act', { ...a, type: 'remove', id: wa.state.people.find(p => !p.me).id }); await until('stream closed', () => wb.ended); assert.equal((await watch(b)).status, 400); assert.equal(wa.state.people.length, 1); wa.stop();
});
test('the host role passes on when the host leaves; an empty lobby is cleared away', async () => {
  const [a, b, wa, wb] = await table(); await post('act', { ...a, type: 'leave' }); await until('new host', () => wb.state?.host && wb.state.people.length === 1); assert.ok(wa.ended); assert.equal((await post('act', { ...a, type: 'start' })).status, 400);
  const f = path.join(dir, b.code + '.json'); assert.ok(fs.existsSync(f)); await post('act', { ...b, type: 'leave' }); assert.ok(!fs.existsSync(f)); assert.equal((await post('join', { code: b.code, name: 'Cy' })).status, 400);
});
test('the host role passes on when the host stays offline, but not for a short drop', async () => {
  const [a, , wa, wb] = await table(); wa.stop(); await sleep(80); const again = await watch(a); await sleep(500); assert.equal(wb.state.host, false);
  again.stop(); await until('new host', () => wb.state.host); wb.stop();
});
test('leaving a game hands the seat to the computer and the host role to someone else', async () => {
  const [a, b, , wb] = await table(); await post('act', { ...a, type: 'opts', opts: {}, timer: 0 }); await post('act', { ...a, type: 'start' }); await until('start', () => wb.state?.game);
  await post('act', { ...a, type: 'leave' }); await until('handover', () => wb.state.host && wb.state.game.bots.length === 1);
  const gone = wb.state.people.find(p => !p.me); assert.match((await post('act', { ...b, type: 'computer', id: gone.id, on: false })).error, /left the table/); wb.stop();
});

test('each table keeps the names chosen when it was created', async () => {
  const sets = await (await fetch(url + '/names.json')).json(); assert.equal(sets.open.factions.FACTION_1.name, 'The Orrery'); assert.notEqual(sets.original.factions.FACTION_1.name, 'The Orrery');
  for (const [names, want] of [['original', 'original'], ['open', 'open'], [undefined, 'open'], ['x', 'open']]) {
    const a = await post('create', { name: 'Ann', names }), b = await post('join', { code: a.code, name: 'Bob', names: 'open' }), w = await watch(b); await until('state', () => w.state);
    assert.equal(w.state.names, want); assert.equal(JSON.parse(fs.readFileSync(path.join(dir, a.code + '.json'))).names, want); w.stop();
  }
});

// A second server whose people are given only a moment to answer.
const serve = async (d, env) => { const port = await freePort(), p = spawn(process.execPath, ['server/index.js'], { cwd: root, env: { ...process.env, PORT: port, HOST: '127.0.0.1', GYRE_DATA: d, GYRE_PACE: 20, ...env }, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise(r => p.stdout.on('data', x => /running/.test(x) && r()));
  return { stop: () => p.kill(), act: (token, m) => fetch(`http://127.0.0.1:${port}/api/act`, { method: 'POST', body: JSON.stringify({ code: 'BBBBB', token, ...m }) }).then(r => r.json()),
    watch: async token => { const c = new AbortController(), w = { state: null, stop: () => c.abort() }, r = await fetch(`http://127.0.0.1:${port}/api/events?code=BBBBB&token=${token}`, { signal: c.signal }); (async () => { let s = ''; const t = new TextDecoder(); try { for await (const x of r.body) { s += t.decode(x, { stream: true }); const q = s.split('\n\n'); s = q.pop(); for (const y of q) if (y.startsWith('data: ')) w.state = JSON.parse(y.slice(6)); } } catch { /* stopped */ } })(); await until('state', () => w.state); return w; } }; };
const waitingGame = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gyre-test-')); fs.copyFileSync(path.join(dir, 'first-bid.txt'), path.join(d, 'BBBBB.json')); return d; };
test('the computer covers for a slow player until they are back', async () => {
  const d = waitingGame(), s = await serve(d, { GYRE_AWAY: '0.6' });
  try {
    await sleep(900); const a = await s.watch('a'); assert.deepEqual(a.state.game.bots, [], 'the clock stops while nobody is connected');
    const f = a.state.game.auction.turn, tok = f === a.state.game.you ? 'a' : 'b', w = tok === 'a' ? a : await s.watch('b'), id = w.state.people.find(p => p.me).id;
    for (let i = 0; i < 4; i++) { await sleep(300); await s.act(tok, { type: 'op', op: { op: 'chat', text: 'thinking' } }); } assert.ok(!w.state.game.bots.includes(f), 'anything they do shows they are there');
    await until('takeover', () => w.state.game.bots.includes(f)); assert.equal(w.state.away, 0.6);
    await s.act(tok, { type: 'computer', id, on: false }); await until('back', () => !w.state.game.bots.includes(f)); assert.equal(w.state.away, null);
  } finally { s.stop(); fs.rmSync(d, { recursive: true, force: true }); }
});
test('a save from before tables chose their names uses the original ones, and a recorded choice is kept', async () => {
  for (const [names, want] of [[undefined, 'original'], ['open', 'open'], ['original', 'original']]) {
    const d = waitingGame(), f = path.join(d, 'BBBBB.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f)), names })); const s = await serve(d, {});
    try { const w = await s.watch('a'); assert.equal(w.state.names, want); w.stop(); } finally { s.stop(); fs.rmSync(d, { recursive: true, force: true }); }
  }
});
test('GYRE_AWAY=0 never takes over', async () => {
  const d = waitingGame(), s = await serve(d, { GYRE_AWAY: '0' });
  try { const w = await s.watch('a'); await sleep(700); assert.deepEqual(w.state.game.bots, []); assert.equal(w.state.awayIn, null); } finally { s.stop(); fs.rmSync(d, { recursive: true, force: true }); }
});
test('the only person left in a game gets the longer time', async () => {
  for (const [env, limit] of [[{ GYRE_AWAY: '2', GYRE_AWAY_SOLO: '0.6' }, 0.6], [{ GYRE_AWAY: '0.6' }, 10800], [{ GYRE_AWAY: '0' }, 0]]) {
    const d = waitingGame(), s = await serve(d, env);
    try {
      const a = await s.watch('a'), mine = a.state.game.auction.turn === a.state.game.you, stay = mine ? 'a' : 'b', w = mine ? a : await s.watch('b'), f = w.state.game.you;
      await s.act(mine ? 'b' : 'a', { type: 'leave' }); await until('one person', () => w.state.game.bots.length === 1);
      if (limit === 0.6) { await until('takeover', () => w.state.game.bots.includes(f)); assert.equal(w.state.away, 0.6); }
      else { await sleep(800); assert.ok(!w.state.game.bots.includes(f), stay); if (limit) assert.ok(w.state.awayIn > 10790e3 && w.state.awayIn <= 10800e3); else assert.equal(w.state.awayIn, null); }
    } finally { s.stop(); fs.rmSync(d, { recursive: true, force: true }); }
  }
});
test('covering a secret decision does not reveal who had to make it', async () => {
  let g, seed = 1; const secret = () => !g.S.over && g.view(null).waiting === null;
  do { g = new Game({ factions: ['ledger', 'mint', 'ferry', 'seer'], seed: seed++ }); while (!g.S.over && !secret()) for (const f of g.S.order) if (!g.S.over && !secret()) step(g, f); } while (g.S.over);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gyre-test-')), holder = g.waiting()[0], seq = g.S.seq;
  fs.writeFileSync(path.join(d, 'BBBBB.json'), JSON.stringify({ code: 'BBBBB', opts: {}, timer: 0, players: g.S.order.map((f, i) => ({ id: i + 1, name: f, f, bot: false, host: !i, token: f })), config: g.config, inputs: g.inputs }));
  const s = await serve(d, { GYRE_AWAY: '0.5' });
  try { const w = await s.watch(g.S.order.find(f => f !== holder)); assert.equal(w.state.game.waiting, null); await until('answered', () => w.state.game.seq > seq || w.state.game.waiting !== null); assert.deepEqual(w.state.game.bots, []); assert.ok(!w.state.game.log.some(l => /now played by/.test(l.text))); } finally { s.stop(); fs.rmSync(d, { recursive: true, force: true }); }
});
test('bidders get 10 seconds, or 30 against only the computer', async () => {
  for (const [timer, alone, want] of [[5, false, 10], [10, false, 10], [10, true, 30], [15, true, 30], [0, true, null]]) {
    const d = waitingGame(), file = path.join(d, 'BBBBB.json'), save = JSON.parse(fs.readFileSync(file)); save.timer = timer; const turn = Game.replay(save.config, save.inputs).waiting()[0]; save.players.find(p => p.f !== turn).left = alone; fs.writeFileSync(file, JSON.stringify(save));
    const s = await serve(d, {});
    try { const { deadline } = (await s.watch(save.players.find(p => p.f === turn).token)).state; if (want) assert.ok(deadline > want * 1000 - 3000 && deadline <= want * 1000, `${timer} ${alone}: ${deadline}`); else assert.equal(deadline, null); } finally { s.stop(); fs.rmSync(d, { recursive: true, force: true }); }
  }
});
test('a bid gets the longer time once the computer has every other seat', async () => {
  for (const how of ['leave', 'computer']) {
    const d = waitingGame(), file = path.join(d, 'BBBBB.json'), save = JSON.parse(fs.readFileSync(file)); save.timer = 10; fs.writeFileSync(file, JSON.stringify(save));
    const s = await serve(d, {});
    try {
      const a = await s.watch('a'), mine = a.state.game.auction.turn === a.state.game.you, other = mine ? 'b' : 'a', w = mine ? a : await s.watch('b'), id = save.players.find(p => p.token === other).id;
      await sleep(1000); assert.ok(w.state.deadline <= 10000);
      await s.act(other, how === 'leave' ? { type: 'leave' } : { type: 'computer', id, on: true }); await until('more time', () => w.state.deadline > 20000); assert.ok(w.state.deadline < 29200, 'time already used still counts');
      if (how === 'computer') { await s.act(other, { type: 'computer', id, on: false }); await until('return', () => !w.state.game.bots.length); assert.ok(w.state.deadline > 20000, 'time is not taken back'); }
    } finally { s.stop(); fs.rmSync(d, { recursive: true, force: true }); }
  }
});
test('old tables are deleted, finished ones sooner', async () => {
  const base = JSON.parse(fs.readFileSync(path.join(dir, 'first-bid.txt'))), g = new Game({ factions: ['ledger', 'mint'], seed: 1 }); while (!g.S.over) for (const f of g.S.order) if (!g.S.over) step(g, f);
  const over = { config: g.config, inputs: g.inputs }, left = { players: base.players.map(p => ({ ...p, left: true })) }, lobby = { config: undefined, inputs: undefined };
  const files = { OLDAA: [31, {}], NEWAA: [29, {}], OLDBB: [8, over], NEWBB: [6, over], OLDCC: [8, left], NEWCC: [6, left], OLDDD: [31, lobby], NEWDD: [29, lobby], BADAA: [99, null] };
  const all = Object.keys(files).sort(), fresh = all.filter(c => !c.startsWith('OLD'));
  for (const [env, want] of [[{}, fresh], [{ GYRE_KEEP: 'x', GYRE_KEEP_DONE: '' }, fresh], [{ GYRE_KEEP: '0', GYRE_KEEP_DONE: '0' }, all], [{ GYRE_SAVES: 'ignore' }, all]]) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gyre-test-'));
    for (const [code, [age, x]] of Object.entries(files)) { const f = path.join(d, code + '.json'), t = Date.now() / 1000 - age * 86400; fs.writeFileSync(f, x ? JSON.stringify({ ...base, ...x, code }) : '{'); fs.utimesSync(f, t, t); }
    const s = await serve(d, env); try { assert.deepEqual(fs.readdirSync(d).map(f => f.slice(0, 5)).sort(), want); } finally { s.stop(); fs.rmSync(d, { recursive: true, force: true }); }
  }
});
test('chat and switching to the computer and back do not extend the time to bid', async () => {
  // The computer is slow here, so it cannot act in the moment it holds the seat.
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gyre-test-')); fs.writeFileSync(path.join(d, 'BBBBB.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(dir, 'first-bid.txt'))), timer: 5 }));
  const s = await serve(d, { GYRE_PACE: 3000 });
  try {
  const w = await s.watch('a'); const f = w.state.game.auction.turn, me = f === 'ledger' ? 'a' : 'b', id = f === 'ledger' ? 1 : 2, seq = w.state.game.seq, t0 = Date.now();
  const passed = () => w.state.game.log.some(l => /passes/.test(l.text)); let n = 0, swapped = false;
  while (!passed() && Date.now() - t0 < 14000) { await sleep(400); if (passed()) break; await s.act('a', { type: 'op', op: { op: 'chat', text: 'hm' } }); n++; if (!swapped && Date.now() - t0 > 3000) { swapped = true; await Promise.all([true, false].map(on => s.act(me, { type: 'computer', id, on }))); } }
  assert.ok(passed(), 'the automatic pass came'); assert.ok(swapped && Date.now() - t0 < 12500, `took ${Date.now() - t0} ms`); assert.ok(n > 3); assert.ok(w.state.game.seq > seq);
  } finally { s.stop(); fs.rmSync(d, { recursive: true, force: true }); }
});
