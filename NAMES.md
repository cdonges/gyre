# What the constants in names.json mean

Edit the text on the right of each line in `names.json` and leave the constant on the left alone. These tables show what each constant is in the game, so that a new name can fit its job.

## Factions

| Constant | Built-in name | What it does |
| --- | --- | --- |
| `FACTION_1` | The Orrery | Bidding: see each Intrigue card before anyone bids on it. |
| `FACTION_2` | The Black Ledger | Every rival leader you draw at the start is in your pay, not just one. |
| `FACTION_3` | The Sovereign Mint | Whenever another player pays for an Intrigue card, they pay you. |
| `FACTION_4` | The Ferrymen’s Union | Ship to the chart, across the chart, or back to reserve, all at half price. |
| `FACTION_5` | The Kelp Wardens | Move two territories instead of one. |
| `FACTION_6` | The Masque | Before the game, write down who will win and on which turn. If you are right, you win instead. |

## Leaders

| Constant | Built-in name | Faction | Strength |
| --- | --- | --- | --- |
| `LEADER_1` | Ione Marrable | `FACTION_1` | 5 |
| `LEADER_2` | Cassian Threlkeld | `FACTION_1` | 5 |
| `LEADER_3` | Odile Farrow | `FACTION_1` | 4 |
| `LEADER_4` | Tam Quillon | `FACTION_1` | 2 |
| `LEADER_5` | Wren Ashdown | `FACTION_1` | 1 |
| `LEADER_6` | Sabine Croke | `FACTION_2` | 6 |
| `LEADER_7` | Mortimer Vail | `FACTION_2` | 4 |
| `LEADER_8` | Hester Pyke | `FACTION_2` | 3 |
| `LEADER_9` | Lucan Drabble | `FACTION_2` | 2 |
| `LEADER_10` | Nib | `FACTION_2` | 1 |
| `LEADER_11` | Augusta Bellwether | `FACTION_3` | 6 |
| `LEADER_12` | Colonel Rusk | `FACTION_3` | 5 |
| `LEADER_13` | Philippa Stane | `FACTION_3` | 3 |
| `LEADER_14` | Dorian Weir | `FACTION_3` | 3 |
| `LEADER_15` | Otto Lamb | `FACTION_3` | 2 |
| `LEADER_16` | Big Anselm Roe | `FACTION_4` | 5 |
| `LEADER_17` | Juno Slack | `FACTION_4` | 3 |
| `LEADER_18` | Pilot Marchetti | `FACTION_4` | 3 |
| `LEADER_19` | Edda Finch | `FACTION_4` | 2 |
| `LEADER_20` | The Apprentice | `FACTION_4` | 1 |
| `LEADER_21` | Bram Holloway | `FACTION_5` | 7 |
| `LEADER_22` | Senna Oake | `FACTION_5` | 6 |
| `LEADER_23` | Marl | `FACTION_5` | 5 |
| `LEADER_24` | Granny Tansy | `FACTION_5` | 3 |
| `LEADER_25` | Little Fitch | `FACTION_5` | 2 |
| `LEADER_26` | Leocadia Finn | `FACTION_6` | 5 |
| `LEADER_27` | Barnaby Thrupp | `FACTION_6` | 5 |
| `LEADER_28` | Isolde Garrick | `FACTION_6` | 5 |
| `LEADER_29` | Mr. Pantaloon | `FACTION_6` | 5 |
| `LEADER_30` | The Prompter | `FACTION_6` | 5 |

## Places

| Constant | Built-in name | What it is |
| --- | --- | --- |
| `PLACE_1` | The Stillwater | Safe centre of the chart |
| `PLACE_2` | Glass Reach | Open water |
| `PLACE_3` | The Ribs | Reef. `FACTION_5` may start here |
| `PLACE_4` | Widow’s Lull | Open water, blooms of 8 |
| `PLACE_5` | Pilot’s Doubt | Open water |
| `PLACE_6` | The Narrows | Open water |
| `PLACE_7` | Cinder Shelf | Reef |
| `PLACE_8` | Slipwater | Open water |
| `PLACE_9` | Bellbuoy Sound | Open water, blooms of 6 |
| `PLACE_10` | Tanglestone | Reef. `FACTION_5` may start here |
| `PLACE_11` | Lampfish Bank | Open water, blooms of 8 |
| `PLACE_12` | The Lagoon | Open water, sheltered by the wall |
| `PLACE_13` | Lanternmouth | Haven, has hydrofoils. `FACTION_1` starts here |
| `PLACE_14` | Inkwharf | Haven, has hydrofoils. `FACTION_2` starts here |
| `PLACE_15` | Copper Shallows | Open water, blooms of 6 |
| `PLACE_16` | The Meander | Open water, blooms of 10 |
| `PLACE_17` | Foglight Deep | Open water, blooms of 8 |
| `PLACE_18` | Rootholm | Haven. `FACTION_5` may start here |
| `PLACE_19` | The Long Drift | Open water, blooms of 10. `FACTION_5` lands near here |
| `PLACE_20` | Gannet Teeth | Reef |
| `PLACE_21` | The Breakwater | Reef, the wall |
| `PLACE_22` | Ferry Rock | Haven. `FACTION_4` starts here |
| `PLACE_23` | Tollman’s Gap | Open water, blooms of 8 |
| `PLACE_24` | Saltback | Reef |
| `PLACE_25` | Outer Hush | Open water, blooms of 10 |
| `PLACE_26` | Drowned Orchard | Open water, blooms of 12 |
| `PLACE_27` | Farholm | Haven |
| `PLACE_28` | Seawall Race | Open water, blooms of 6 |
| `PLACE_29` | Hangman’s Swell | Open water, blooms of 12 |
| `PLACE_30` | Cartographer’s Error | Open water, blooms of 6 |
| `PLACE_31` | The Long Goodbye | Open water, blooms of 10 |
| `PLACE_32` | Edge of Charts | Open water, blooms of 6 |

## Card types

| Constant | Built-in name | What it does |
| --- | --- | --- |
| `CARD_TYPE_1` | Blade | Weapon. Kills the enemy leader unless they play Mail. |
| `CARD_TYPE_2` | Venom | Weapon. Kills the enemy leader unless they play an Antidote. |
| `CARD_TYPE_3` | Sunlance | Weapon with no defence. If anyone plays Mail in the same battle, everything in the territory is destroyed. |
| `CARD_TYPE_4` | Mail | Defence. Protects your leader from Blades. |
| `CARD_TYPE_5` | Antidote | Defence. Protects your leader from Venom. |
| `CARD_TYPE_6` | Understudy | Play in place of a leader. Worth 0. Always discarded. |
| `CARD_TYPE_7` | Curio | Worthless. The only way to be rid of it is to play it as a weapon or defence. |
| `CARD_TYPE_8` | Hard Question | Any time. One player must truthfully answer a yes-or-no question. |
| `CARD_TYPE_9` | Barometer | Start of the squall round. Move the squall 0 to 10 sectors, as you choose. |
| `CARD_TYPE_10` | Fair Wind | During your movement turn. Make one extra move on the chart. |
| `CARD_TYPE_11` | Second Breath | Any time. Recover one leader, or up to 5 crews, for free. |
| `CARD_TYPE_12` | Breaching Charge | After the squall is dialled, if you are on or next to the Breakwater. Destroys it for good. |
| `CARD_TYPE_13` | Veto | Cancel one use of a rival’s advantage, win one card free, or ship once at half price. |

## Cards

| Constant | Built-in name | Card type |
| --- | --- | --- |
| `CARD_1` | Boathook | `CARD_TYPE_1` (Blade) |
| `CARD_2` | Gutting Knife | `CARD_TYPE_1` (Blade) |
| `CARD_3` | Speargun | `CARD_TYPE_1` (Blade) |
| `CARD_4` | Belaying Pin | `CARD_TYPE_1` (Blade) |
| `CARD_5` | Cork Jerkin | `CARD_TYPE_4` (Mail) |
| `CARD_6` | Chain Oilskin | `CARD_TYPE_4` (Mail) |
| `CARD_7` | Whalebone Corset | `CARD_TYPE_4` (Mail) |
| `CARD_8` | Diving Plate | `CARD_TYPE_4` (Mail) |
| `CARD_9` | Lionfish Spine | `CARD_TYPE_2` (Venom) |
| `CARD_10` | Bad Oysters | `CARD_TYPE_2` (Venom) |
| `CARD_11` | Inkcap Tea | `CARD_TYPE_2` (Venom) |
| `CARD_12` | Blue-Ring Kiss | `CARD_TYPE_2` (Venom) |
| `CARD_13` | Charcoal Biscuit | `CARD_TYPE_5` (Antidote) |
| `CARD_14` | Brine Purge | `CARD_TYPE_5` (Antidote) |
| `CARD_15` | Leech Jar | `CARD_TYPE_5` (Antidote) |
| `CARD_16` | Taster’s Spoon | `CARD_TYPE_5` (Antidote) |
| `CARD_17` | Willing Cousin | `CARD_TYPE_6` (Understudy) |
| `CARD_18` | Man in a Borrowed Hat | `CARD_TYPE_6` (Understudy) |
| `CARD_19` | Ship in a Bottle | `CARD_TYPE_7` (Curio) |
| `CARD_20` | Wet Matches | `CARD_TYPE_7` (Curio) |
| `CARD_21` | Commemorative Plate | `CARD_TYPE_7` (Curio) |
| `CARD_22` | Left Boot | `CARD_TYPE_7` (Curio) |
| `CARD_23` | Sea Shanty, Unfinished | `CARD_TYPE_7` (Curio) |
| `CARD_24` | Harder Question | `CARD_TYPE_8` (Hard Question) |
| `CARD_25` | Veto in Triplicate | `CARD_TYPE_13` (Veto) |

A card that shares its type's name, such as the only Sunlance, has no constant of its own. It uses the one under Card types.

## Terms

| Constant | Built-in name | What it is |
| --- | --- | --- |
| `TERM_1` | lumen | The money |
| `TERM_2` | haven | Hold these to win |
| `TERM_3` | crew | The pieces on the chart |
| `TERM_4` | reef | Safe ground |
| `TERM_5` | squall | The storm that circles the chart |
| `TERM_6` | bloom | Where money appears |
| `TERM_7` | undertow | The creature that devours crews |
| `TERM_8` | parley | When alliances change |
| `TERM_9` | alms | Free money before bidding |
| `TERM_10` | harvest | Collecting money from blooms |
| `TERM_11` | turncoat | A leader who betrays their side |
| `TERM_12` | hostage | A leader taken by `FACTION_2` |
| `TERM_13` | hydrofoil | Lets crews move three territories |
| `TERM_14` | intrigue | The cards bought at auction; shown before “card” |
| `TERM_15` | cue | `FACTION_6` ordering a card; also used as a verb (“Cues”) |
| `TERM_16` | envelope | `FACTION_6` guessing the winner |
| `TERM_17` | conjunction | `FACTION_1` adding +2 to a leader |
| `TERM_18` | incognito | `FACTION_6` sharing territories in peace |
| `TERM_19` | open water | Territory the squall and undertows can reach |
| `TERM_20` | sheltered water | Water safe from the squall while `PLACE_21` stands |
| `TERM_21` | port | A haven that gives hydrofoils; shown after `TERM_13` |
| `TERM_22` | always calm | Describes the centre of the chart, where nobody can fight or be harmed |

## Colours

The colours of the chart, each written as `#` and six hex digits. Each faction also has a `colour`, used for its crews and badges.

| Constant | Built-in colour | What it colours |
| --- | --- | --- |
| `COLOUR_1` | #2b7583 | `TERM_19` |
| `COLOUR_2` | #5fb3a8 | `TERM_20` |
| `COLOUR_3` | #8d7680 | `TERM_4` |
| `COLOUR_4` | #6f5a69 | `PLACE_21`, while it stands |
| `COLOUR_5` | #a39a9c | `PLACE_21`, once destroyed |
| `COLOUR_6` | #e9b65c | `TERM_2` |
| `COLOUR_7` | #dcebe6 | `PLACE_1` |
| `COLOUR_8` | #0c2530 | Borders and the rim of the chart |
| `COLOUR_9` | #1a2126 | `TERM_5`, drawn half see-through |
| `COLOUR_10` | #c8f26a | `TERM_1` and the marks where it can appear |
