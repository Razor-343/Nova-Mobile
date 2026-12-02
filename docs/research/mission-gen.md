# Procedural missions: archetypes, complications, twists and arcs (ISL-144, Addendum E5)

Every record in `src/content/data/missionGen.ts` has a `ref` pointing here. This is the research note the content validator checks: each id appears in backticks with the real-world or game analogue it follows and the design choice it makes. Regenerate the skeleton with `npx vite-node scripts/gen-mission-research.ts > docs/research/mission-gen.md`; analogues are taken from the data, the notes below the tables are authored.

## Reward curve

Reward = clamp(base × (1 + 0.45 × √jumps) × size × (1 + 0.06 × (tech − 1)) × complication pay + min(4% of the target hull's price, 6000), 300, 40000). Pay grows with the square root of lane jumps because freight rates in EVE Online, Elite Dangerous and real shipping all fall per unit of distance as trips lengthen (fixed handling cost plus a distance term), and because a linear term would rebuild the ISL-139 payout bug (`radius × 1.2` paid billions). The curve never reads body radius, orbital distance or light-years. The cap 40000 cr is a hard ceiling; ISL-139 (E-A1) owns the global economy caps and may lower `REWARD.cap`.

## Goal archetypes

| id | goal | steps | analogue |
|---|---|---|---|
| `courier-parcel` | Deliver a sealed parcel | carry@port | Elite Dangerous courier missions; EV Nova mail runs |
| `bulk-freight` | Haul bulk freight | carry@port | Elite Dangerous cargo delivery; X4 freight orders |
| `rush-freight` | Rush a shipment against the clock | carry@port | Just-in-time logistics; EVE Online courier contracts |
| `cold-chain` | Carry perishables before they spoil | carry@port | Cold-chain logistics; Star Citizen hauling |
| `spares-run` | Fetch spares for a stranded outpost | carry@remote | Frontier supply runs; No Man's Sky settlement requests |
| `supply-chain` | Run a two-hop supply chain | carry@port → carry@far | X4 trade routes; EVE Online freight chains |
| `deliver-and-return` | Deliver, then bring something back | carry@port → bring@here | Elite Dangerous trade-and-return; barter contracts |
| `medevac` | Fly a patient to a hospital | pax@port | Medical evacuation flights; Elite Dangerous passenger missions |
| `evacuation` | Evacuate people from a failing site | pax@remote | Elite Dangerous evacuation missions; disaster response |
| `pilgrim-transport` | Carry pilgrims to a holy site | pax@port | Charter pilgrimage flights; The Expanse colonist transports |
| `vip-escort` | Carry and guard a VIP | pax@port | Elite Dangerous VIP transport; Star Citizen escort |
| `refugee-relocation` | Relocate a refugee family | pax@far | Humanitarian relocation; The Expanse Belter migration |
| `rescue-stranded` | Rescue stranded spacers and bring them home | dock@remote → pax@here | Elite Dangerous rescue missions; Star Citizen search and rescue |
| `mine-to-order` | Mine and deliver ore to a refinery | bring@here | EVE Online mining agent missions; X4 production orders |
| `harvest-ice` | Bring in volatiles or water | bring@here | Colony water logistics; The Expanse ice haulers |
| `buy-and-bring` | Source a trade good elsewhere and bring it here | dock@port → bring@here | Elite Dangerous trade orders; Eve Online import contracts |
| `prospect-claim` | Scout a claim, then bring a sample | scan@dark → bring@here | No Man's Sky prospecting; EVE Online sovereignty scouting |
| `relic-recovery` | Recover an artefact from old ruins | dock@remote → carry@here | Elite Dangerous Guardian sites; Star Citizen salvage and recovery |
| `survey-body` | Survey a world | scan@body | Elite Dangerous exploration; No Man's Sky planetary survey |
| `map-dark-system` | Map an unclaimed system | scan@dark | Elite Dangerous first-discovery bonuses; Star Trek style stellar cartography |
| `survey-pair` | Survey two worlds for comparison | scan@body → scan@far | Comparative planetology survey; Mass Effect planet scanning |
| `investigate-signal` | Investigate an odd signal and report back | scan@body → dock@here | The Expanse protomolecule hunt; Elite Dangerous unknown signals |
| `survey-and-report` | Scan a world and file the data | scan@body → dock@port | Cartographic data hand-in; Elite Dangerous Universal Cartographics |
| `black-box-retrieval` | Retrieve a black box | scan@body → carry@here | Air crash investigation; Elite Dangerous Thargoid wreck data |
| `plant-beacon` | Plant a navigation beacon | scan@body → dock@port | Navigation aid deployment; Star Citizen beacon contracts |
| `census-tour` | Complete a three-stop census tour | dock@port → dock@far → dock@here | Survey tour contracts; courier relay circuits |
| `bounty-hunt` | Hunt a wanted pirate | kill@near | Elite Dangerous bounty hunting; EV Nova bounty missions |
| `patrol-sweep` | Clear raiders from a lane | kill@near | Naval patrol contracts; Elite Dangerous conflict zones |
| `assassinate-fixer` | Eliminate a named rival | kill@near | Elite Dangerous assassination missions; EV Nova mercenary work |
| `pirate-suppression` | Break a pirate warlord | kill@near | Pirate warlord hunts; Star Citizen high-value targets |
| `defend-station` | Defend this system from a raid | kill@home | Station defence missions; Elite Dangerous conflict zone defence |
| `hunt-the-hunter` | Turn on a pursuer | kill@home | Counter-surveillance; Elite Dangerous interdictor hunts |
| `recover-stolen-cargo` | Chase down a thief and return the cargo | kill@near → carry@here | Cargo theft recovery; Elite Dangerous stolen goods missions |
| `blockade-run` | Run a blockade with urgent cargo | carry@rival | Siege supply runs; The Expanse blockade scenes |
| `smuggle-run` | Move contraband past customs | carry@port | Elite Dangerous smuggling; EV Nova contraband runs |
| `sabotage-depot` | Sabotage a rival depot | dock@rival → dock@here | Corporate sabotage; Elite Dangerous power play undermining |
| `infiltrate-station` | Infiltrate a rival station | dock@rival | Espionage drops; Star Citizen covert ops |
| `courier-intel` | Carry intelligence between contacts | carry@port → carry@far | Spycraft dead drops; Elite Dangerous data courier |
| `fuel-relief` | Deliver fuel to a stranded colony | carry@remote | Colony relief convoys; The Expanse Ceres supply |
| `salvage-run` | Salvage a wreck and bring back the haul | dock@remote → carry@here | Star Citizen salvage; Elite Dangerous wreck recovery |
| `relay-tour` | Service a chain of comms relays | dock@port → dock@far | Comms relay maintenance; Star Citizen contract delivery chains |
| `escort-convoy` | Meet and shepherd a convoy | dock@far | Elite Dangerous convoy escort; X4 escort orders |
| `diplomatic-courier` | Carry a diplomatic envoy | pax@rival | Diplomatic transport; The Expanse UN envoys |
| `lost-colony-lead` | Follow a lead about a lost colony ship | scan@dark → dock@here | The Expanse generation ships; Elite Dangerous Colonia expeditions |

## Complications

| id | pay × | time × | escorts | analogue |
|---|---|---|---|---|
| `ambush` | 1.25 | 1 | 2 | Elite Dangerous interdiction; EV Nova ambush encounters |
| `flare` | 1.1 | 1.15 | 0 | Stellar flare activity on young and M-dwarf stars (E4 space weather) |
| `betrayal` | 1.3 | 1 | 1 | Double-cross contracts; Star Citizen mission betrayals |
| `rival` | 1.2 | 0.9 | 1 | Competing contractors; EVE Online contract competition |
| `tight` | 1.2 | 0.7 | 0 | Time-limited contracts |
| `law` | 1.2 | 1 | 0 | Customs scans; Elite Dangerous security patrols |
| `damaged` | 1.1 | 1.1 | 0 | Degraded equipment hazards |
| `decoy` | 1.15 | 1 | 1 | Decoy and spoofed transponders; Star Citizen piracy |
| `storm` | 1.15 | 1.2 | 0 | Nebula ion storms (E4 space weather) |
| `cheap` | 0.85 | 1.3 | 0 | Low-budget clients; EV Nova cheap contracts |
| `gunboat` | 1.3 | 1 | 3 | Defended objectives; Elite Dangerous hostile NPC wings |
| `crowd` | 1 | 1 | 0 | Contested mission boards |
| `quiet` | 1.05 | 1 | 0 | Discreet contracts |
| `mystery` | 1.2 | 1 | 0 | Mystery layer hooks (E5) |
| `fee` | 0.9 | 1 | 0 | Port charges |

## Twists (revealed on completion)

| id | pay × | rep | analogue |
|---|---|---|---|
| `none` | 1 | 0 | No twist: most jobs are what they say |
| `bonus` | 1.15 | 1 | Tips and bonuses |
| `skimmed` | 0.85 | 0 | Broker fees |
| `grateful` | 1 | 3 | Reputation word of mouth |
| `lied` | 1.1 | -1 | Mislabelled cargo |
| `rival-paid` | 1.25 | -2 | Double payments |
| `secret` | 1 | 1 | Mystery hooks |
| `fake` | 0.9 | 0 | Decoy contracts |
| `friend` | 1.05 | 2 | Familiar faces |
| `audit` | 0.95 | 1 | Auditing |
| `tip` | 1.1 | 0 | Tips |
| `warning` | 1 | 2 | Warnings from clients |

## Arc themes (3 to 10 steps)

| id | name | analogue |
|---|---|---|
| `lost-convoy` | The Lost Convoy | The Expanse lost ship plots; mystery trails |
| `antecedent-signal` | Antecedent Signal | Antecedent network mystery layer (E5); Elite Dangerous Guardian trail |
| `dead-archive` | The Dead Archive | Dead civilisation archive (E5) |
| `rival-house` | A Rival House | Faction storyline arcs |
| `plague-ship` | Plague Ship | Outbreak response arcs |
| `border-war` | Border Incident | Elite Dangerous BGS conflict arcs |
| `prospector-rush` | Prospector Rush | Gold rush arcs; EVE Online mining booms |
| `cold-signal` | Signals from the Core | Signals from the core (E5 mystery layer) |

## Notes

- Patrons are the posting site's own faction and a seeded NPC of a role that fits the site (dockmaster on a lawful station, fixer at a free port, foreman at a mine). Arc steps keep the same contact.
- Locations come from the real world: ports and outposts are real `Site` records of systems within four jumps, scan targets are real planets and moons, kill targets are real hulls (`SHIPS`) sized by the posting site's tech level.
- Complications are numeric modifiers plus extra hostile ships (`escorts`) that the arena spawns at the step's system. Their text is flavour; the numbers are the rules.
- Twists never block completion. They adjust pay or reputation and add a line when the contract is paid out.
- The mystery arcs (`antecedent-signal`, `dead-archive`, `cold-signal`, `lost-convoy`) are the first threads of the E5 mystery layer: they chain contracts across stations now, and later mystery content can hang off the same `ArcState`.

