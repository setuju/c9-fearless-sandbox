# Item recommendations: sources and rules

> Cross-reference: the `/intel` Item intel card (commit `5d15a30`, `itemIntel` in `public/lol-intel.json`) shows measured purchased-item counts per player from GRID `player-purchased-item` events, with shares suppressed below three feed games. It is a separate, measured view and does not feed this item recommender.

The item panel is a draft-time training aid. It is not a build optimizer trained on GRID purchase data, and it does not estimate item win rates. Riot Data Dragon supplies the current item/champion data; the item catalog is cached in server memory and only purchasable Summoner's Rift items are returned by `GET /api/items`.

## Recommendation sources

| Group | Input | Interpretation |
|---|---|---|
| Core | `championFull.json` recommended build when available; otherwise `damageType`, `attackStyle`, and tags in `src/champion-roles.json` matched to Riot item tags/stats | Official build IDs are labeled `Riot recommended`. Fallbacks are labeled `Archetype heuristic`, not a purchase pattern. |
| Counter | Curated threat tags on the same-role revealed opponent, mapped through the table below | Guidance from a committed rule table. It is not derived from GRID draft/purchase outcomes. |
| Team synergy | Already visible ally picks, role assignments, champion tags, and damage types | Composition heuristics only; no future picks are read. |

At Data Dragon `16.23.1`, the `recommended` blocks contained no item IDs for any of the 71 champions in the curated role map. With user approval, those entries currently use empty `recommendedCoreItems` and `heuristicOnly: true`; role/tag heuristics provide core choices while retaining the source distinction. Four scenario-only champions were added to the role map to ensure every picked row can receive a curated role; their Data Dragon recommendation blocks were also empty. If no compatible catalog items are available, the UI says so instead of inventing an item.

The champions with empty Riot recommendation blocks are: `K'Sante`, `Gnar`, `Jax`, `Renekton`, `Rumble`, `Aatrox`, `Camille`, `Fiora`, `Gwen`, `Ornn`, `Poppy`, `Jayce`, `Corki`, `Malphite`, `Ambessa`, `Dr. Mundo`, `Vi`, `Nocturne`, `Lee Sin`, `Sejuani`, `Nidalee`, `Lillia`, `Xin Zhao`, `Wukong`, `Viego`, `Maokai`, `Ivern`, `Skarner`, `Kindred`, `Hecarim`, `Ahri`, `Galio`, `Azir`, `Orianna`, `Sylas`, `Aurora`, `Hwei`, `Yone`, `Akali`, `Syndra`, `Viktor`, `LeBlanc`, `Taliyah`, `Ryze`, `Jinx`, `Aphelios`, `Xayah`, `Kai'Sa`, `Caitlyn`, `Ezreal`, `Varus`, `Ashe`, `Zeri`, `Smolder`, `Tristana`, `Jhin`, `Kalista`, `Sivir`, `Zyra`, `Rakan`, `Nautilus`, `Leona`, `Renata Glasc`, `Lulu`, `Nami`, `Milio`, `Rell`, `Alistar`, `Bard`, `Thresh`, and `Braum`.

## Curated threat-to-counter map

The engine considers the row champion's damage type (`AD` or `AP`), adds generic entries where defined, and adds `TANK` entries only when the defending champion has the `TANK` archetype. Only item IDs present in the filtered current catalog are emitted. Anti-heal and anti-shield items are additionally gated to `HEAVY_HEAL` and `HEAVY_SHIELD`, respectively.

| Threat tag | AD | AP | Generic | Tank-specific |
|---|---|---|---|---|
| `HEAVY_HEAL` | `3033`, `3036`, `3071` | `3165`, `3916` | — | `3075` |
| `HEAVY_SHIELD` | `3074` | `3124` | — | — |
| `HEAVY_CC` | — | — | `3009`, `3139` | `3110` |
| `ARMOR_STACK` | `3036`, `3033` | `3135`, `4645` | — | — |
| `MR_STACK` | `3035`, `3033` | `3135`, `4628` | — | — |
| `HIGH_BURST` | — | — | `3157`, `3026` | `3110` |

The listed values are item IDs from the requested curated table; Data Dragon may omit some IDs in a future version, in which case those entries are skipped. A counter suggestion appears only when its mapped ID exists in the current item catalog. An anti-heal item is never emitted for a non-`HEAVY_HEAL` threat even if another mapping references that item.

## Team-synergy rules

Rules are evaluated for each picked champion and limited to one team-synergy item per role row. They use visible picks only.

| Visible composition condition | Eligible role | Candidate |
|---|---|---|
| At least two allies have `ENGAGE` | `SUPPORT` | Locket (`3190`) or Redemption (`3107`) |
| At least two allies have `TANK` | Tank-archetype holder | Abyssal Mask (`3001`) |
| At least two allies have `TANK` | `SUPPORT` | Knight's Vow (`3109`) |
| At least two allies are `AP` | `AP` champion | Void Staff (`3135`) |
| At least two allies are `AD` | `BRUISER` champion | Black Cleaver (`3071`) |
| No visible ally has a frontline archetype | `SUPPORT` | Mikael's Blessing (`3222`) |

Candidate IDs are checked against the live filtered catalog and support/jungle items are role-restricted. Riot's current support-quest items use `GoldPer` and `Lane` tags; jungle companions use the `Jungle` tag without the generic `Lane` tag. The implementation also explicitly restricts the current support-only utility IDs `3107`, `3109`, `3190`, and `3222`. The panel assigns champions to the first still-empty curated role when multiple roles are possible; without lane assignment data this is a display heuristic, not a claim about the actual lane.

## Data limits and exclusions

The fixture does not include player item purchases. Therefore **item win rates and player-level purchase patterns are not available from this fixture**. Item recommendations do not claim historical usage, performance, or match-outcome correctness. The endpoint repeats this limitation and provides only currently revealed picks in its session-specific response.

Mutually exclusive groups are enforced before output: Last Whisper family (`3036`, `3033`, `3035`, `3094`, `6676`); Lifeline family (`3026`, `3153`, `6672`, `6673`, `6675`); boots (`3006`, `3009`, `3020`, `3047`, `3111`, `3158`, `3170`, `3174`, `3199`); spell-shield pair (`3102`, `3211`); and the requested Sorcerer's Shoes/Plated Steelcaps pair (`3020`, `3047`). When a conflict is removed, its ID appears in `excludedByGroup` and the item drawer describes the choice.

To add a counter, update `COUNTER_ITEM_MAP` in `src/itemRecommender.mjs`, verify the item ID and tactical tags against the current Data Dragon catalog, and add an exclusive group to `EXCLUSIVE_GROUPS` in `src/items.mjs` if needed. Add a focused test for the threat gate, role restriction, and exclusivity behavior. Do not add a counter based on an unobserved GRID purchase or outcome.