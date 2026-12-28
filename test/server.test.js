import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import { spawn } from 'node:child_process';
import { Game } from '../server/engine.js'; import { step } from '../server/ai.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gyre-test-')), sleep = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const root = path.join(import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname), '..');
const port = await freePort(), url = `http://127.0.0.1:${port}`;
// A saved game that stops at the first bid, with people in every seat.
{ const g = new Game({ factions: ['ledger', 'mint'], seed: 5 }); while (g.top.pending.asks[g.waiting()[0]].kind !== 'bid') step(g, g.waiting()[0]);
  fs.writeFileSync(path.join(dir, 'BBBBB.json'), JSON.stringify({ code: 'BBBBB', opts: {}, timer: 5, players: [{ id: 1, name: 'A', f: 'ledger', bot: false, host: true, token: 'a' }, { id: 2, name: 'B', f: 'mint', bot: false, token: 'b' }], config: g.config, inputs: g.inputs })); }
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
  await post('act', { ...a, type: 'start' }); await until('start', () => wa.state.game?.order.length === 6); wa.stop(); wb.stop();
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
test('chat and switching to the computer and back do not extend the time to bid', async () => {
  const w = await watch({ code: 'BBBBB', token: 'a' }); await until('state', () => w.state); const f = w.state.game.auction.turn, me = f === 'ledger' ? 'a' : 'b', id = f === 'ledger' ? 1 : 2, seq = w.state.game.seq, t0 = Date.now();
  const passed = () => w.state.game.log.some(l => /passes/.test(l.text)); let n = 0;
  while (!passed() && Date.now() - t0 < 8000) { await sleep(400); if (passed()) break; await post('act', { code: 'BBBBB', token: 'a', type: 'op', op: { op: 'chat', text: 'hm' } }); n++; if (n === 3) { await Promise.all([true, false].map(on => post('act', { code: 'BBBBB', token: me, type: 'computer', id, on }))); } }
  assert.ok(passed(), 'the automatic pass came'); assert.ok(Date.now() - t0 < 6500, `took ${Date.now() - t0} ms`); assert.ok(n > 5); assert.ok(w.state.game.seq > seq); w.stop();
});
