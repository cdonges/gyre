// Compares two versions of the computer player at the same tables:
//   node test/arena.js path/to/other-ai.js [games] [first seed]
// Every setup is played twice with the seats swapped, so faction and seating luck cancel out.
import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { Game } from '../server/engine.js'; import * as current from '../server/ai.js'; import { config } from './sim.js';
const [file, n = 100, from = 1] = process.argv.slice(2); if (!file) { console.error('Usage: node test/arena.js path/to/other-ai.js [games] [first seed]'); process.exit(1); }
const other = await import(pathToFileURL(path.resolve(file))), tally = () => ({ seats: 0, wins: 0 }), T = { current: tally(), other: tally() }, by = {}, turns = []; let ms = 0, slow = 0;
for (let i = +from; i < +from + +n; i++) for (const flip of [0, 1]) {
  const cfg = config(i), g = new Game({ ...cfg, bots: cfg.factions }), side = f => ((cfg.factions.indexOf(f) + flip + i) % 2 ? 'current' : 'other'); let guard = 0;
  while (!g.S.over && ++guard < 3000) for (const f of g.S.order) { if (g.S.over) break; const s = side(f), t = performance.now(); (s === 'current' ? current : other).step(g, f); if (s === 'current') { const d = performance.now() - t; ms += d; slow = Math.max(slow, d); } }
  if (!g.S.over) throw new Error(`Seed ${i} never ended`);
  turns.push(g.S.turn); const w = f => g.S.over.winners.includes(f);
  for (const f of cfg.factions) { T[side(f)].seats++; T[side(f)].wins += w(f); (by[f] ??= { current: tally(), other: tally() })[side(f)].seats++; by[f][side(f)].wins += w(f); }
}
const pc = x => `${(100 * x.wins / x.seats).toFixed(1)}%`;
console.log(JSON.stringify({ games: turns.length, current: T.current, other: T.other, by, early: turns.filter(t => t <= 3).length, slow: Math.round(slow), ms: Math.round(ms) }));
console.error(`current wins ${pc(T.current)} of its seats, other ${pc(T.other)}`);
