import type { CodexEntry, CodexCategory } from '../schema';

type Unlock = CodexEntry['unlock'];
const e = (id: string, category: CodexCategory, title: string, text: string, by: Unlock['by'], key?: string): CodexEntry =>
  ({ id, category, title, text, unlock: key === undefined ? { by } : { by, key } });
const fac = (id: string, title: string, text: string): CodexEntry =>
  e(`f_${id}`, 'faction', title, text, id === 'concord' || id === 'independent' ? 'start' : 'faction', id === 'concord' || id === 'independent' ? undefined : id);
const maker = (id: string, title: string, text: string): CodexEntry => e(`m_${id}`, 'maker', title, text, 'visit', id);
const star = (slug: string, cls: string, title: string, text: string): CodexEntry => e(`s_${slug}`, 'star', title, text, 'scan', cls);
const com = (id: string, title: string, text: string, by: Unlock['by'] = 'visit'): CodexEntry =>
  e(`c_${id}`, 'commodity', title, text, by, by === 'visit' ? id : undefined);
const person = (id: string, title: string, text: string): CodexEntry => e(`p_${id}`, 'character', title, text, 'campaign');
const pre = (id: string, title: string, text: string, by: Unlock['by'] = 'campaign'): CodexEntry => e(`pre_${id}`, 'precursor', title, text, by);
const place = (id: string, title: string, text: string): CodexEntry => e(`pl_${id}`, 'place', title, text, 'campaign');
/** Unlocks when the player finds an anomaly (key = its contact id) or flies into a void storm (key = 'void-storm'): ISL-27. */
const finding = (id: string, title: string, text: string, key: string): CodexEntry => e(`fd_${id}`, 'place', title, text, 'find', key);

/** Unlocks when a research job finishes (key = its recipe id): ISL-66. */
const research = (id: string, title: string, text: string, key: string): CodexEntry => e(`rs_${id}`, 'place', title, text, 'research', key);

/** Codex entries (design 7.3). The in-game encyclopaedia: spare, concrete, an aside at most. */
export const CODEX: CodexEntry[] = [
  // ---- factions (25)
  fac('concord', 'Meridian Concord', 'A federation of old core worlds. It is bureaucratic, wealthy and well patrolled, and it will fine you for the paperwork it lost. Its customs cutters are polite, thorough and everywhere.'),
  fac('hegemony', 'Vantar Hegemony', 'A militarist state that grows by annexation. Its colonies are tidy, its fleets are large, and its idea of a treaty is a deadline. At war with the Free Holds, and not shy about it.'),
  fac('combine', 'Ostrava Combine', 'A cartel of industrial houses that has bought most of what it needed, including several laws. Prices are posted, fees are itemised, and the itemising never ends. Nothing personal. Everything costs.'),
  fac('freehold', 'Free Holds League', 'Frontier settlers who answer to nobody, and are at war with the Hegemony to keep it that way. Every holding has a militia and an opinion. Visitors get a warm welcome and a long look at their cargo manifest.'),
  fac('covenant', 'Lumen Covenant', 'An order of scholar-monks who catalogue the ruins of whoever came before. They are patient, kind and unsettlingly thorough. Ask a Covenant archivist the time and you may get the history of clocks.'),
  fac('drift', 'Driftborn Clans', 'Nomads who live aboard their ships and mine the deep belts. A clan remembers every debt for generations and is happy to recite them. Ships are inherited, and so are the grudges aboard them.'),
  fac('redwake', 'Red Wake', 'Raiders who prey on shipping lanes. They respect cargo, speed and very little else. A Red Wake crew will take your hold and, if you did not fight, sometimes leave you the air.'),
  fac('ashen', 'Ashen Court', 'A death cult that flies salvaged warships out of dead systems. They hold that the Antecedents chose their own silence, and that the rest of us should learn from it. They do not negotiate. They do not bluff, either.'),
  fac('independent', 'Independent Worlds', 'Unaligned colonies, free ports and company towns. No flag, no fleet, a harbourmaster with a ledger and a strong view on docking fees. Neutral ground, as long as the bills are paid.'),
  fac('korvane', 'Korvane Directorate', 'A technocratic state run by engineers and auditors. It publishes its schedules and keeps them. Its patrols arrive on time, which is more alarming than it sounds.'),
  fac('helix', 'Helix Biosciences', 'A medical and agricultural corporation with its own fleet and a strict idea of neutrality. It will sell medicine to both sides of a war, and invoice both. Its ships carry the cure and the contract.'),
  fac('ironvein', "Ironvein Miners' Union", 'A union that owns its rigs, its ports and, more every year, its own laws. Rates are set by vote. A strike here means a rig parked across the lane, with the kettle on.'),
  fac('aurelian', 'Aurelian Chartered Company', 'A trading company with a monopoly on three lanes and a private navy to defend it. Its charter is older than most of its customers. Its laboratories are famous for work nobody is allowed to see.'),
  fac('thalassa', 'Thalassan League', 'A maritime league of ocean-world cities. Their carriers are cities too, with harbours, markets and tides of a sort. A Thalassan will ask which ship you were born on, and mean it.'),
  fac('orison', 'Order of the Orison', 'A religious order that sails in slow pilgrim fleets. They fight only when the fleet is threatened, which they define generously. Their convoys move at the speed of the slowest hymn.'),
  fac('vesper', 'Vesper Observatory', 'Astronomers and surveyors funded by half the sector and answerable to none. They will measure anything twice and publish the error bars. Their best instruments sit in the quietest systems.'),
  fac('kestrel', 'Kestrel Aerospace Group', 'A defence contractor that sells warships to anyone with a contract and a clean ledger. It builds for both sides of most wars. Its brochures are lovely and its refund policy is short.'),
  fac('brandt', 'Brandt-Okoye Shipwrights', 'An industrial guild of yards and foundries. Every fleet in the sector has a Brandt hull somewhere, usually the one that is still flying. Plain, heavy, repairable. The guild considers that a compliment.'),
  fac('quorum', 'Quorum of Eleven', 'An oligarchic republic governed by eleven standing delegates. Decisions are slow, enforcement is not. A vote of nine is considered a landslide.'),
  fac('stellan', 'Stellan Marches', 'Feudal border houses who pay dues to a distant crown and fight each other when it is convenient. Loyalty is sworn in person, and renegotiated at harvest. Visitors are advised to learn whose banner is whose.'),
  fac('tessera', 'Tessera Data Collective', 'A cooperative of network engineers and archivists. They lay the cables everyone else relies on and keep a copy of what passes through. They say they never read it. They keep it, though.'),
  fac('longhaul', "Longhaul Teamsters' Guild", "A haulers' guild that sets the freight rate, the route and the strike calendar. Members fly long, slow and insured. A Longhaul convoy will not hurry for anyone, including you."),
  fac('rimward', 'Rimward Compact', 'A frontier alliance of small colonies sharing a coast guard and a customs union. It is poor in credits and rich in neighbours. When one colony calls for help, someone arrives.'),
  fac('sable', 'Sable Hand', 'A smuggling syndicate that prefers bribery to boarding, and boards anyway when the bribe fails. Its fixers are courteous and well informed. They know where your cargo is going, and who is waiting.'),
  fac('cinder', 'Cinder Front', 'Insurgents who burn a government\'s ships and then claim they were freeing them. Their cells are small, their slogans are long, and their targets are usually somebody else\'s. Not to be confused with the Ashen Court, who find the comparison rude.'),
  fac('gravewind', 'Gravewind Reavers', 'Corsair crews who fly from storm-wracked belts and board whatever passes the edge. They fly fast and light, and they strip a hull in an hour. Their territory has no charts, only warnings.'),

  // ---- makers (10)
  maker('scrapline', 'Scrapline Reclamation', 'Surplus gear stripped from wrecks, tested briefly and sold cheap. Some of it is excellent, and the price tells you nothing about which. Buy a spare, and a second spare.'),
  maker('dunmark', 'Dunmark Works', 'A yard that turns out surplus-grade modules in large, loud batches. Rugged, heavy and not particular about tolerances. Dunmark parts fit, mostly, and survive, usually.'),
  maker('harbour-gear', 'Harbourgear Supply', 'Standard-grade equipment sold at every port with a chandler. Dull, dependable and cheap to replace. Harbourgear has never won an award and never needed to.'),
  maker('kestrel-fab', 'Kestrel Fabrication', 'The component arm of the Kestrel group. Standard-grade modules built to military spec and priced to civilian patience. Good paperwork, good parts, and a long warranty clause nobody reads.'),
  maker('orrin-ind', 'Orrin Industrial', 'A standard-grade maker of drives and plant equipment. Orrin parts are consistent to a fault, with the fault being that nothing ever stands out. Engineers trust it for exactly that reason.'),
  maker('vael-dyn', 'Vael Dynamics', 'A prime-grade house that builds for those who can afford precision. Fine tolerances, clean power curves, a price to match. Pilots speak of a Vael part the way they speak of a good boot.'),
  maker('meridian-eng', 'Meridian Engineering', 'The Concord\'s state workshop. Prime-grade modules, built to a standard and checked against a regulation. Slow to deliver, very hard to fault, and stamped with a serial number that will be on file forever.'),
  maker('ostrava-house', 'House Ostrava Precision', 'The Combine\'s flagship workshop. Prime-grade equipment, finished to the last decimal and sold at a cost that has also been finished to the last decimal. Every part comes with an invoice shaped like a manual.'),
  maker('lumen-atelier', 'Lumen Atelier', 'Covenant craftsmen who build masterwork modules by hand, and not quickly. A Lumen part is made to last centuries. An Atelier order has a waiting list, and the list has a chapel.'),
  maker('aurelian-lab', 'Aurelian Laboratories', 'The research arm of the Aurelian company. Masterwork modules, often experimental, always expensive. Customers sign a form acknowledging that the lab learned something from them.'),

  // ---- stars (8)
  star('red_dwarf', 'Red dwarf', 'Red dwarf', 'The commonest star there is: small, cool and very long-lived. Its habitable zone sits close in, so planets here swing between cold and cooked. Red dwarfs outlive nearly everything that orbits them.'),
  star('orange', 'Orange star', 'Orange star', 'Cooler and dimmer than a yellow star, and steadier. Planets here get gentle light for billions of years, which is why settlers like them. Few flares, few surprises, and the rent is reasonable.'),
  star('yellow', 'Yellow star', 'Yellow star', 'A middling star of the kind that has produced most of the sector\'s colonies. It burns for ten billion years, warm and unremarkable. The sort of sun people write home about, when they write.'),
  star('white', 'White star', 'White star', 'Hotter and brighter than a yellow star, and much shorter lived. Its light is blue-edged and fierce, and its habitable zone sits far out. Charts show a lot of empty space around them.'),
  star('blue_giant', 'Blue giant', 'Blue giant', 'A huge, furious star that burns through its fuel in a few million years. Radiation is heavy and the heat is worse. It will end in a blast. Most pilots would rather not be on the guest list.'),
  star('red_giant', 'Red giant', 'Red giant', 'A star in its last act, swollen to many times its old size and cool at the surface. Inner worlds have been scoured. Outer worlds are warming for the first time in billions of years, briefly.'),
  star('white_dwarf', 'White dwarf', 'White dwarf', 'The burnt core of a dead star, packed to the size of a planet and still glowing from its past. It is hot to the eye and cold in the long run. Nothing new will happen here for a very long time.'),
  star('neutron', 'Neutron star', 'Neutron star', 'The remains of a collapsed star: a ball of matter perhaps twenty kilometres across, with more mass than a sun. It is tiny, extremely hot and spins fast. Do not park near one.'),
  star('black_hole', 'Black hole', 'Black hole', 'What is left when a very heavy star collapses past even a neutron star: a few solar masses inside a horizon smaller than a city. Alone, it is nearly black; only the thin gas it swallows glows, mostly in X-rays. The Antecedents built some of their busiest gates around these.'),

  // ---- commodities (19)
  com('food', 'Provisions', 'Preserved and fresh food, the cheapest thing worth hauling and the one every port needs. Mining towns and military posts pay extra. Nobody has ever had a surplus for long.', 'start'),
  com('water', 'Purified Water', 'Filtered, tested and sealed. Cheap at a colony with a clean well, dear at a mine or a resort. It is the one cargo whose spoilage is a polite word for leaking.', 'start'),
  com('biologics', 'Biologics', 'Cultured tissues, seed stocks and enzymes. Agricultural worlds make them; research stations and high-tech ports buy them. Handle carefully, and read the label twice.'),
  com('textiles', 'Textiles', 'Woven fibre, cloth and synthetic fabric. Agricultural and trade ports make it by the tonne. It is sold in every port, and nobody wearing it ever thinks of the freight.', 'start'),
  com('medicine', 'Medicine', 'Drugs, vaccines and surgical supplies. Industrial and high-tech worlds make them. Mines, farms and colonies need them, and will pay a premium to have them before the next fever.'),
  com('ferrous', 'Ferrous Ore', 'Raw iron-bearing rock, dug from asteroids and barren worlds. It is heavy, cheap and the backbone of every refinery. A tonne of it is worth little, and a hold of it pays the fuel bill.', 'start'),
  com('rareearth', 'Rare Earths', 'Scarce metals that make magnets, sensors and drive coils. Mined in small amounts and wanted in large ones. High-tech and industrial ports will pay to see them arrive.'),
  com('ice', 'Volatile Ice', 'Frozen water, ammonia and other gases, scooped from comets and outer moons. It becomes air, water and fuel in a refinery. It is cheap, plentiful and always melting.', 'start'),
  com('crystal', 'Lattice Crystal', 'A grown mineral with a perfectly regular structure, prized for optics and shielding. Mines yield it in slow, expensive batches. Research stations and electronics yards are always short.'),
  com('alloys', 'Refined Alloys', 'Smelted and tested hull metal. Refineries make it; shipyards and industrial plants consume it by the container. When alloy prices move, so does the price of everything with a hull.'),
  com('helium', 'Helium-3', 'A rare isotope scooped from gas giants and used as fusion fuel. Every drive wants it. Trade hubs and military posts buy it steadily, and a short supply raises tempers faster than prices.'),
  com('polymers', 'Polymers', 'Synthetic resins, seals and plastics. They are in every wire sheath and every airlock gasket. Refineries make them in bulk, and colonies run out at the worst moment.'),
  com('machinery', 'Machinery', 'Pumps, presses, drill heads and loaders. Industrial worlds make it and everyone else breaks it. Mines and farms pay well for a replacement, and sooner than they say.'),
  com('electronics', 'Electronics', 'Controllers, sensors and communication hardware. A compact, valuable cargo that high-tech worlds turn out in volume. Smugglers like it for the same reasons honest haulers do.'),
  com('luxuries', 'Luxury Goods', 'Fine wine, jewellery, art and spices. Trade hubs make it; resorts and rich ports consume it. A crate weighs little and costs more than your engine, so it attracts company.'),
  com('arms', 'Small Arms', 'Sidearms, carbines and ammunition. Industrial and pirate yards produce them; military posts and mining towns buy them. Legal in most ports, with a permit, and a stare.'),
  com('relics', 'Precursor Relics', 'Objects of Antecedent make, recovered from ruins. Nobody has found a use for one, which does not stop research stations bidding for them. They are warm to hold, and some of them hum.', 'relic'),
  com('glint', 'Glint', 'An illegal stimulant, cut from crystal dust and sold in small glittering vials. It is banned nearly everywhere and made in the lawless ports. Customs scans for it on sight.'),
  com('blackice', 'Black-ICE Cores', 'Illegal intrusion hardware, stolen or copied and sold by the core. It breaks locks on ships, ports and ledgers. Possession is a crime in every jurisdiction that has bothered to write it down.'),

  // ---- characters (18)
  person('ilse', 'Ilse Varga', 'A retired Concord pilot, and the player\'s mentor. She is blunt, generous and tired of being sensible. She flew twenty years for the fleet and owes the Combine money, which she mentions seldom.'),
  person('teodor', 'Brother Teodor Ashe', 'A Covenant archivist. He is gentle, exact and entirely sure the ruins are speaking. He calls the signal a prayer and answers questions with another question, kindly asked.'),
  person('korvath', 'Marshal Dane Korvath', 'Fleet commander of the Vantar Hegemony. He speaks in short sentences and thinks the ruins are armouries. He has not yet been wrong in a way that anyone could prove.'),
  person('cinder', '"Cinder"', 'An Ashen Court hunter. She is quiet, patient and very good at her work. Her survey crew died in a ruin that answered her. She has a theory about why, and she acts on it.'),
  person('oyelaran', 'Mother Oyelaran', 'A Driftborn matriarch. She is unhurried, and she measures time in generations. Her clan has heard the pulse before, and her family wrote it down three hundred years ago.'),
  person('pell', 'Auditor Pell', 'A Combine fixer who prices everything. He is polite, itemised and rarely surprised. He has valued your ship, your debt and, at some point, you. The figure is better than you would guess.'),
  person('dray', 'Commissioner Rhea Dray', 'A Concord customs commissioner. She is tidy, tireless and fond of forms. A relic in your hold is a matter for her desk, and her desk is very long.'),
  person('hale', 'Delegate Anselm Hale', 'A Concord diplomat who speaks for the federation on the matters nobody else will take. Courteous and quick, with a gift for sounding as though he agrees. He does, sometimes.'),
  person('tamsin', 'Captain Ruvi Tamsin', 'The Hegemony officer who keeps Marshal Korvath\'s flagship running and his temper in check. Dry, efficient and not easily impressed. She notes everything and says half.'),
  person('wick', 'Odalys Wick', 'Auditor Pell\'s junior, who runs the Combine\'s dig sites. She is brisk, sunburnt and good with a spreadsheet and a shovel. She would like it noted that she does not enjoy the paperwork.'),
  person('brannock', 'Mace Brannock', 'A Free Holds smuggler boss with a warm laugh and a cold ledger. He runs half a dozen ships and a dozen favours. Nobody is quite sure which he values more.'),
  person('sorrel', 'Wen Sorrel', 'A Free Holds pathfinder who knows the dark lanes the League never charted. She speaks sparingly and draws a map the way others draw breath. She charges by the jump.'),
  person('ines', 'Sister Ines Calloway', 'A Covenant novice and Teodor\'s assistant. She is earnest, curious and takes notes in three colours. She has not yet learned to hide that she is delighted.'),
  person('kesh', 'Tolliver Kesh', 'Mother Oyelaran\'s grandson. A young pilot with a clan\'s patience and a clan\'s stubbornness, in about equal parts. He flies close and talks too much, and his grandmother lets him.'),
  person('marrow', 'Deacon Marrow', 'The second in command of Cinder\'s cell of the Ashen Court. He is gaunt, soft-spoken and loyal to a fault. He speaks of the dead as though they were in the next room.'),
  person('odo', '"Skip" Odo', 'A Red Wake broker who sells passage, protection and information, in descending order of reliability. He is cheerful about all of it. He remembers a favour for exactly as long as it pays.'),
  person('lindqvist', 'Harbourmaster Bea Lindqvist', 'Harbourmaster of an Independent free port. She is plain-spoken, sees every ship that docks and forgets very few. She runs the berths and the gossip, and it is hard to say which pays better.'),
  person('achterberg', 'Dr Noor Achterberg', 'A Vesper Observatory astronomer. She is precise, sceptical and unreasonably kind to junior staff. She has charted the hum for eleven years, and has not yet published a conclusion.'),

  // ---- precursor (14)
  pre('antecedents', 'The Antecedents', 'Whoever built the ruins. No portrait, no name, no body has ever been found. Their buildings are precise, their doors are sealed and their purpose is unknown. Scholars call them the Antecedents, for want of better.'),
  pre('relic_hum', 'The Relic Hum', 'Some relics make a faint, steady sound at the edge of hearing. Recent readings show them in step with each other, across systems, to within a heartbeat. Nobody has explained why. Several people have stopped sleeping near one.'),
  pre('quiet_signal', 'The Quiet Signal', 'A pulse below the noise floor, repeating slowly, from nearly every ruin. The Covenant call it the Prayer. The Ashen Court call it the Dirge. Instruments call it a signal, and decline to say more.'),
  pre('choir', 'The Choir', 'Three deep ruins seem to answer one another: Hollow Reed, Long Throat and the Lectern. Each hums in a different register, and together they match the signal. Scholars who named it a choir have since been asked to stop.'),
  pre('hollow_reed', 'Hollow Reed', 'The first choir site, a spire of pale material rising from a silent moon. It rings faintly when struck, in one clear note. The note was not there before the signal woke, though nobody can prove it.'),
  pre('long_throat', 'Long Throat', 'The second choir site: a channel of dark stone running far into a planet\'s crust. Sound carries down it for kilometres. The lowest chamber stays at a steady temperature that no instrument can explain.'),
  pre('lectern', 'The Lectern', 'The third choir site, a raised platform of glyph-cut stone facing nothing in particular. The glyphs match the other two sites, and a few new ones. Whoever stands at it feels, briefly, expected.'),
  pre('translation', 'The Translation', 'A partial key to the Antecedent glyphs, put together from three sites and a great deal of argument. It reads as instructions, not as history. The first line says something about waiting, and the second something about a door.'),
  pre('silence_rumour', 'The Silence Rumour', 'Told in the Ashen Court and among the Driftborn: that the Antecedents silenced themselves on purpose, and for reasons. Evidence is thin. The Court regards that as the point, and the clans merely nod.'),
  pre('gate', 'The Gate', 'A ring-shaped structure at the far edge of the survey, older than any ruin. It is the size of a small moon and perfectly still. Charts name it the Sill. Everyone else names it a problem.'),
  e('pre_gates', 'precursor', 'Antecedent Gates', 'Every jump lane is a pair of Antecedent gates, and nobody has built one since. The old rings pull a ship across a few light-years for a little helium. Navies keep their own. The Covenant says anyone with relics and patience can build another, and that the hard part is reaching the far end first.', 'start'),
  pre('lee', 'The Lee', 'A sheltered region of perhaps twelve systems beyond the Sill: calm, dim and untouched. The Antecedents left it as a refuge, not a weapon and not a tomb. What they were sheltering from is not recorded.'),
  pre('glyphs', 'Antecedent Glyphs', 'Raised marks found on doors, slabs and walls in every ruin. Over four thousand distinct signs are catalogued, and none has been read. They are always spaced evenly and never worn. Dust avoids them, which scholars find rude.', 'relic'),
  pre('vaults', 'Sealed Vaults', 'Chambers inside ruins with no door, no seam and no dust. Probes show shelves and cases within. A few have opened for no one in particular and shut again. Salvage crews treat them as a policy matter.', 'relic'),
  pre('echo', 'Ruin Echoes', 'Standing in a ruin, a scanner sometimes hears its own pulse return, slightly changed. The change differs from site to site. Researchers argue about whether this is an echo or a reply, and nobody argues quietly.', 'relic'),

  // ---- places (8)
  place('lantern_house', 'Lantern House', 'A Covenant scriptorium built around a ruin fragment that glows faintly in the dark. Shelves of archived scans run to the ceiling. The monks light real lamps, to keep the habit and the dust down.'),
  place('halden_hall', 'Halden Hall', 'A Concord diplomatic hall with high ceilings, thick carpets and soundproofed walls. Treaties are drafted here and then rewritten here. The tea is good, and arrives whether or not talks are going well.'),
  place('vantar_muster', 'Vantar Muster', 'A Hegemony staging yard where fleets form up before a campaign. Hulls sit in neat rows. Signals are crisp, boots are loud, and visitors are escorted. Nothing here is decorative, including the flags.'),
  place('ostrava_exchange', 'Ostrava Exchange', 'The Combine\'s trading floor, with a ticker for every commodity and a clerk for every ticker. Contracts are signed in minutes. The small print is longer than the building, and has its own annex.'),
  place('dark_lane', 'The Dark Lane', 'A route through unlit systems, known to Free Holds navigators and almost nobody else. No beacons, no patrols, no help. It saves four jumps and has a strong word-of-mouth record, mostly from the survivors.'),
  place('hearthwheel', 'Hearthwheel', 'A Driftborn clan station: a slow ring of lashed hulls, with gardens in the spokes and a kitchen at the hub. Everyone eats together at the hub. Strangers eat first, which is hospitality and also a test.'),
  place('sill', 'The Sill', 'The threshold of the gate: a plain ring, a still field and a long approach. Nothing moves. Instruments see a seam where there should be none, and a light behind it that does not reflect anything.'),
  // ---- finds: anomalies and void storms (unlocked by investigating them; see content/data/exploration.ts)
  finding('probe', 'Precursor Probes', 'Slow, cold objects on dead-straight courses, far older than the systems they cross. A probe wakes when a ship matches its velocity, hands over a set of coordinates and goes back to sleep. Every set found so far ends at the Sill.', 'a_probe'),
  finding('lens', 'Gravity Lenses', 'Compact dark masses that bend starlight into rings. Cartographers prize the plates they make, navigators plot around them, and nobody has found one that is not exactly where an older chart says it should be.', 'a_lens'),
  finding('ghost', 'Ghost Signals', 'Beacons with no transmitter, looping a call in a protocol nobody uses. The call carries a trail of neighbouring systems, left for a ship that never came. Following the trail has led more than one survey to places nobody had charted.', 'a_ghost'),
  finding('rift', 'Spatial Rifts', 'A seam in local space that instruments disagree about: how large it is, how deep, whether it is closing. Close approach pays well in data and burns the hull. Nobody has found two in the same place.', 'a_rift'),
  finding('void_storm', 'Void Storms', 'Fronts of charged dust and hard radiation that sweep the Sill on about four days in ten. They strip shields and leave the hull alone, as though the gate preferred its visitors alive. Ships that fly through report the hum rising and falling in step with the storm.', 'void-storm'),
  // ---- research: unlocked by finishing an industry research job (content/jobs.ts)
  research('survey', 'Survey Reduction', 'A raw scan is a pile of numbers until someone calibrates it. A reduced survey cross-references its own errors, sells for more, and sets the standard for every instrument that follows. Missile seekers were first tuned on it.', 'res-survey'),
  research('anomaly', 'Anomaly Papers', 'One strange reading is a rumour. Written up against a second, it is a paper. The analysts who study the finds all say the same thing: the pattern is in how they are spaced, and the spacing points back at the gate.', 'res-anomaly'),
  research('precursor', 'Relic Analysis', 'A relic does not survive being understood. A slice of it is spent on every study, and each study ends the same way: the structure is a tool, the tool is for building something large, and the plans are in the keys.', 'res-precursor'),
  place('lee', 'The Lee', 'A calm pocket of space beyond the Sill, with a dozen quiet systems and no sign of anyone. Light is dim, space is clean, and the hum is gone. It is the quietest place anyone has been, and that is not entirely a comfort.'),
];
