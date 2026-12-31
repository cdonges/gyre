# Gyre

Browser strategy game for 2–6 players, people or AI. Plain JavaScript (ES modules), Node 20+, **no dependencies and no build step**. Keep it that way unless asked.

## Commands

    npm start                                    # http://localhost:8137
    npm test                                     # all tests
    node --test test/battle.test.js              # one file
    node --test --test-name-pattern="Cue" test/*.test.js
    node test/sim.js 100 5000                    # 100 AI-only games from seed 5000, with audits
    node test/arena.js old-ai.js 100 1           # current AI against another copy of server/ai.js

Environment: `PORT`, `HOST`, `GYRE_DATA` (saves folder), `GYRE_NAMES` (file for the open source names), `GYRE_SAVES=ignore` (start without loading saves), `GYRE_PACE` (ms an AI takes over each decision, 2500 by default; a third of that for bids and secret choices), `GYRE_GRACE` (ms before an offline host is replaced), `GYRE_AWAY` (seconds before the computer plays for a slow person, 0 for never), `GYRE_AWAY_SOLO` (the same when only one person is playing, 10800 by default), `GYRE_KEEP_DONE` and `GYRE_KEEP` (days before finished and unfinished tables are deleted, 7 and 30 by default, 0 for never). When testing by hand, point `GYRE_DATA` at a temporary folder so real saves in `data/` are untouched.

After changing the engine, shared rules or AI, run the tests **and** a few hundred simulated games. Run simulations in parallel with different start seeds. AI choices use `Math.random`, so a seed fixes the setup but not the whole game; to reproduce one exactly, replay its saved inputs.

## Layout

- `shared/data.js`: factions, leaders, cards, options and the chart (five strings of 18 letters, one per cell)
- `shared/rules.js`: pure rule maths used by server, AI and browser
- `shared/names.js`, `names.json` (open source), `names.original.json` (the original game's): display names, one set per table, chosen when it is created and saved as `names`. The title is always Gyre. They are keyed by constants (`FACTION_1`, `LEADER_1`, `PLACE_1`, `CARD_TYPE_1`, `CARD_1`, `TERM_1`), and colours (`COLOUR_1`); `NAMES.md` says what each is
- `server/engine.js`: the whole game as a generator
- `server/ai.js`: computer players. Movement judges the whole chart after each option (`judge`); battle plans are played against sampled opponents (`plan`). Measure changes with `test/arena.js` over 1,000 or more games: smaller runs are mostly noise
- `server/index.js`: HTTP, lobbies, server-sent events, saves
- `public/`: client (`app.js` panels, `map.js` SVG chart, `guide.js` how to play)

## How the engine works

- Rounds are generators that `yield` asks: `{ faction: { kind, data(), check(answer) } }`. The game resumes once every asked faction has answered. `check` validates and returns the normalised answer, or calls `no(message)`.
- Things players can do at any time are `op_*` methods. One that needs a reply returns a generator, which is stacked on top of the current one.
- A new kind of ask needs three parts: the engine, a panel in `ASK` in `public/app.js`, and a case in `answers()` in `server/ai.js`.

## Rules that must hold

- **Deterministic engine.** A save is `{config, inputs}` replayed from the start. In `engine.js`, use `this.rand()`, never `Math.random` or the clock. Changes to rules, setup or the chart can stop old saves from loading, so say so when you make one.
- **Views are pure.** `view()` and every `data()` must not change state.
- **Hidden information stays on the server.** Anything secret goes in the per-faction part of `view(f)`, never the shared part. The AI gets only `view(f)`.
- **The server decides.** Client checks are for convenience only.
- **Built-in names everywhere in code.** Logs, saves and logic use the names in `data.js`. `tr()` swaps in the table's names only when the browser shows text. Never base logic on log text.
- Write log lines with singular verbs, even for the Kelp Wardens; `tr()` fixes plurals.
- Wrap text typed by players in `raw()` so it is not renamed. Build DOM with `h()`, which escapes and translates; don't use `innerHTML`.
- The constants in the names files are numbered by order in `data.js`, `TERMS` and `COLOURS`, so add new entries at the end of their list; inserting one renumbers the user's names. After adding or renaming one, update `NAMES.md` (a test checks it) and both names files, keeping any names the user has changed.

## Releases

- Bump `version` in `package.json` and tag the commit `vX.Y.Z`. Pushing the tag tests and publishes the Docker image.
- **Bump the major version if deploying will disrupt users**: games in progress stop loading or play out differently, or the person running the server must change their settings, names file or data folder. Say what will break before releasing, and in the tag message. A brief reconnect while the server restarts does not count.
- Otherwise, bump the minor version for new features and the patch version for fixes and small changes.
- If unsure whether old saves still load, replay some made with the last release before choosing the version.

## Rules and content

- The mechanics follow the rulebook PDF in this folder. Where it is unclear, the choice made is under "Rulings" in `README.md`; update that list if one changes.
- The setting, names, chart, text and art are original. Don't copy names, wording or artwork from the PDF into the project.
- The PDF and `data/` are kept out of git and the Docker image. `.dockerignore` is an allowlist, so a new runtime file or folder must be added there and to the `Dockerfile`.

## Style

Compact code, comments only for the non-obvious. Player-facing text is short, plain British English ("defence", "colour").
