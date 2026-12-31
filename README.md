# Gyre

A multiplayer strategy game for 2 to 6 players in the browser. Any seat can be a person or a computer player.

Six factions fight over five havens on an ocean moon, while a permanent squall sweeps the chart. The names, setting, chart, card text and artwork are original.

![Your turn to ship and move, with the latest events in the corner](docs/chart.png)

| Each faction's powers, shown as the game starts | The result of a battle |
| --- | --- |
| ![A summary of the six factions](docs/factions.png) | ![A battle won by treachery](docs/battle.png) |

## Run it

Needs Node 20 or later. There is nothing to install.

    npm start            # http://localhost:8137
    PORT=3000 npm start  # another port
    npm test

Start a table, add computer players or share the invite link, then press Start game. Others on your network can join at `http://<your-address>:8137`. Set `HOST=127.0.0.1` to keep it to this machine. The server uses plain HTTP, so put it behind an HTTPS proxy before opening it to the internet.

Games are saved in `data/` after every action and resume when the server restarts. To start without them, run `GYRE_SAVES=ignore npm start`. The old saves are left untouched and come back the next time you start normally.

Old tables are deleted when the server starts and once a day after that. Finished games, and games everyone has left, go after 7 days without a change. Unfinished games and lobbies go after 30. A table is never deleted while someone is connected to it. Set `GYRE_KEEP_DONE` and `GYRE_KEEP` to other numbers of days, or to `0` to keep them for good. Saves that cannot be loaded are left alone.

If the host leaves, or is offline for a minute, another player becomes host. Leaving a game in progress hands your seat to the computer. If someone takes longer than 60 seconds over a decision, the computer plays for them until they press "I’m back". With only one person in the game, they get 3 hours. Set `GYRE_AWAY` and `GYRE_AWAY_SOLO` to other numbers of seconds, or to `0` to switch either off. `GYRE_AWAY=0` on its own switches off both. The clock stops while nobody is connected.

Each player has 10 seconds to bid before they pass automatically. The host can change this to 15 or 30 seconds, or no limit, before the game starts. Someone playing only against the computer always gets at least 30 seconds.

Computer players take 2.5 seconds over each decision, and a third of that over bids and secret choices. Set `GYRE_PACE` to another number of milliseconds to change this, such as `GYRE_PACE=4000 npm start`.

The server prints a line whenever a game starts, with the table code, the number of people and computer players, and the options chosen. With Docker, see them with `docker compose logs` or `docker logs gyre`.

In the game, messages can go to everyone, your allies or one faction.

## Run it with Docker

    docker build -t gyre .
    docker run -d --name gyre -p 8137:8137 -v gyre-data:/data gyre

The `gyre-data` volume keeps saved games. To use your own names in place of the open source ones, add `-v "$PWD/names.json:/app/names.json:ro"`.

Or use the sample [docker-compose.yml](docker-compose.yml), which runs the published image:

    mkdir -p data && docker compose up -d         # start, saving games in ./data
    docker compose pull && docker compose up -d   # update
    docker compose down                           # stop, keeping saved games

`.github/workflows/docker.yml` runs the tests, checks that the image starts, and publishes it to `ghcr.io/<owner>/<repo>` for Intel and ARM. Pushing to `main` or `master` updates the image, a tag such as `v1.0.0` publishes that version, and pull requests are built but not published. New packages are private until you change their visibility on GitHub.

## Change the names

Whoever starts a table chooses its names: the original game's, for people who own it, or the open source ones. Everyone at the table sees the same names. Games saved before this choice existed use the original names. The game itself is always called Gyre.

The open source names live in `names.json` and the original ones in `names.original.json`: factions, leaders, places, cards and everyday words such as "lumen" and "squall". Edit the text on the **right** of each line and reload the page. There is no need to restart, and saved games keep working.

- The left side is a constant, such as `FACTION_1` or `LEADER_1`, that the game looks up, so leave it alone. [NAMES.md](NAMES.md) says what each one is.
- To use another file for the open source names, start the server with `GYRE_NAMES=<file>`.
- `short` is used in lists, such as "no Ledger, Orrery or Mint crews".
- Set `plural` to `true` for a name like "The Kelp Wardens", so the log says "win" and not "wins".
- `colours` sets the colours of the chart, and each faction's `colour` its crews and badges. Write them like `#2b7583`.
- Keep place names short, because they have to fit on the chart.
- Delete a line to go back to the built-in name. If something is wrong with the file, the server says so when it starts and uses the built-in name.

## How it fits together

| Path | What it does |
| --- | --- |
| `shared/data.js` | Factions, cards, options and the chart |
| `names.json` | The open source names, for you to edit |
| `names.original.json` | The original game's names |
| `NAMES.md` | What each constant in `names.json` stands for |
| `shared/names.js` | Applies those names to on-screen text |
| `shared/rules.js` | Movement, shipping, battles and victory maths, used by server and browser |
| `server/engine.js` | The full turn sequence. It checks every action and decides what each player can see |
| `server/ai.js` | Computer players. They get the same view as a person in that seat |
| `server/index.js` | Lobbies, live updates and saving |
| `public/` | The browser client |
| `test/sim.js` | Plays whole computer-only games and checks nothing is lost: `node test/sim.js 100` |

A save is the list of inputs, replayed through the engine. Changing the engine can therefore make old saves unreadable.

## Rulings

Where the rulebook is silent or unclear, the game does this:

- **Turncoats:** you must choose a rival leader if you drew one. If all four are your own, you have nobody in your pay. Your own leaders that you draw can never betray you, and the game shows you which they are.
- **Hydrofoils:** checked after shipping, so landing in a port gives a three-territory move that turn.
- **Barometer:** cannot be used on turn one, when the squall is being placed.
- **Alms:** paid automatically.
- **Bidding:** a player who passed may bid again if the price rises before the auction ends.
- **Moving within a territory:** changing sector without changing territory is not a move.
- **A stopped shipment:** costs nothing, but uses up that turn's shipment.
- **Winning by treachery:** the winner keeps every card played, including an Understudy.
- **Special Vetoes used at any time:** the Wardens cannot call an Undertow during battles.
- **Swapping cards with a Veto:** the Ledger cannot swap with whoever holds the high bid until the card is sold, or once either side has shown any of a battle plan until that battle is over.
- **Fair Wind:** its extra move counts as moving, so it cannot come before shipping.
- **Leaders:** you must play one if you can. The "by common consent" exception is not offered.
- **Allies already sharing a territory** when they ally may stay there.

The game cannot enforce the wording of a deal, or check answers to free-text Hard Questions. The listed questions are answered by the game itself.

When a Veto could be played, only its holder is asked. Others see "A moment, please", without a name, but a pause can still be a hint.

## Licence

[CC0 1.0](LICENSE): this project is dedicated to the public domain, so you can use, change and share it for any purpose without asking. That covers this project's own work. It does not cover the original game's names in `names.original.json`, which belong to their owners.
