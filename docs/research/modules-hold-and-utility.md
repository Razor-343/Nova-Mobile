# Hold, crew, tools, tanks and utility modules

Cargo, berths, salvage and mining tools, tanks and environmental systems (slots U and C). `cargo` is tonnes of hold, `cabins` passenger berths, `tractor` pull range, `fuel` jump fuel units. Every module id is named in backticks under its family. Real analogues appear only here and in each module's `ref`; in-game names are original.

## Fuel Cell (family `tank`)
Real analogue: Apollo Service Module propellant tanks (about 18 t of Aerozine-50 and N2O4).

The Apollo Service Module carried about 18 t of Aerozine-50 and nitrogen tetroxide in four tanks for the main engine. Extra tanks extend range at the cost of mass.

Game use: Extra jump fuel. Slot C. Marks (balance figures, not derived from the analogue):
- `tank1` Fuel Cell I: tech 1, size 1, mass 4, power +0, cost 1500; fuel +3.
- `tank2` Fuel Cell II: tech 2, size 2, mass 9, power +0, cost 5100; fuel +5.
- `tank3` Fuel Cell III: tech 3, size 3, mass 18, power +0, cost 15000; fuel +7.
In-game name: Fuel Cell (original).

## Cargo Pod (family `cargo`)
Real analogue: ISS Multi-Purpose Logistics Module Leonardo (about 9 t of cargo).

The ISS Multi-Purpose Logistics Module Leonardo carried about 9 t of cargo in a pressurised module. Cargo pods are the simplest way to add hold.

Game use: More hold space. Slot U. Marks (balance figures, not derived from the analogue):
- `cargo1` Cargo Pod I: tech 1, size 1, mass 2, power +0, cost 1200; cargo +15.
- `cargo2` Cargo Pod II: tech 2, size 2, mass 4, power +0, cost 4100; cargo +40.
- `cargo3` Cargo Pod III: tech 3, size 3, mass 9, power +0, cost 12000; cargo +110.
In-game name: Cargo Pod (original).

## Fuel Scoop (family `scoop`)
Real analogue: Atmospheric mining studies for Uranus and Saturn helium-3 (NASA Glenn, Palaszewski).

Bryan Palaszewski (NASA Glenn) published studies of mining helium-3 and hydrogen from the atmospheres of Uranus and Saturn with orbiting scoops and ships. No such craft exists.

Game use: Skims fuel and helium-3 from gas giants. Slot U. Marks (balance figures, not derived from the analogue):
- `scoop1` Fuel Scoop I: tech 2, size 1, mass 4, power -3, cost 4200; scoop +1.
- `scoop2` Fuel Scoop II: tech 3, size 2, mass 9, power -6, cost 14300; scoop +2.
In-game name: Fuel Scoop (original).

## Tractor Beam (family `tractor`)
Real analogue: Gravity tractor concept (Lu and Love, 2005) and optical and acoustic tweezers.

Lu and Love (2005) proposed a gravity tractor: a spacecraft hovering near an asteroid that tows it with mutual gravity. Optical and acoustic tweezers move microscopic objects with light and sound. A tractor beam in the game is a loose analogy.

Game use: Pulls in ore and cargo pods from a distance. Slot U. Marks (balance figures, not derived from the analogue):
- `tractor1` Tractor Beam I: tech 1, size 1, mass 3, power -4, cost 2600; tractor +420.
- `tractor2` Tractor Beam II: tech 2, size 2, mass 7, power -8, cost 8850; tractor +640.
In-game name: Tractor Beam (original).

## Ore Refinery II (family `refinery`)
Real analogue: Molten regolith electrolysis (ESA and Metalysis lunar oxygen and metal, 2022-23).

ESA and Metalysis (2022 to 2023) demonstrated extraction of oxygen and metals from simulated lunar regolith by molten regolith electrolysis. The same process could turn raw ore into alloy while flying.

Game use: Converts raw ore into alloys while you fly. Slot U. Marks (balance figures, not derived from the analogue):
- `refinery2` Ore Refinery II: tech 3, size 2, mass 26, power -15, cost 30600; refine +1.
- `refinery3` Ore Refinery III: tech 4, size 3, mass 54, power -27, cost 90000; refine +2.
In-game name: Ore Refinery II (original).

## Passenger Cabins (family `cabins`)
Real analogue: ISS crew quarters (about 2 cubic metres per astronaut).

Each ISS crew member has a crew quarters of about 2 cubic metres, about the size of a phone booth, with a sleeping bag, laptop and storage. Passenger cabins scale this up.

Game use: Berths for paying passengers. Slot U. Marks (balance figures, not derived from the analogue):
- `cabins1` Passenger Cabins I: tech 1, size 1, mass 5, power -1, cost 3000; cabins +4.
- `cabins2` Passenger Cabins II: tech 2, size 2, mass 11, power -2, cost 10200; cabins +10.
- `cabins3` Passenger Cabins III: tech 3, size 3, mass 23, power -3, cost 30000; cabins +24.
In-game name: Passenger Cabins (original).

## Thermal Plating (family `thermal`)
Real analogue: Space Shuttle thermal protection: LI-900 silica tiles (about 1,260 C) and RCC (about 1,650 C).

Space Shuttle tiles (LI-900 silica, about 1,260 C) and reinforced carbon-carbon (about 1,650 C) protected the orbiter on re-entry. Thermal plating lets a hull survive scorched worlds and close star passes.

Game use: Allows landing on scorched and toxic worlds, and close star passes. Slot U. Marks (balance figures, not derived from the analogue):
- `thermal1` Thermal Plating I: tech 2, size 1, mass 6, power +0, cost 5200; heat +1.
- `thermal2` Thermal Plating II: tech 3, size 2, mass 13, power +0, cost 17700; heat +2.
In-game name: Thermal Plating (original).

## Repair Drones (family `drones`)
Real analogue: NASA Astrobee free-flying robots (ISS, 2019; 32 cm cubes).

NASA's Astrobee free-flying robots (32 cm cubes using fans) began working inside the ISS in 2019, doing inspection and routine tasks. Repair drones extend this idea to hull patching.

Game use: Slowly repair the hull in flight. Slot U. Marks (balance figures, not derived from the analogue):
- `drones1` Repair Drones I: tech 2, size 1, mass 4, power -5, cost 6200; repair +1.5.
- `drones2` Repair Drones II: tech 3, size 2, mass 9, power -9, cost 21100; repair +2.8499999999999996.
- `drones3` Repair Drones III: tech 4, size 3, mass 18, power -17, cost 62000; repair +5.25.
In-game name: Repair Drones (original).

## Shielded Hold (family `smuggler`)
Real analogue: Customs gamma and X-ray container scanners (VACIS) and the shielded containers that defeat them.

Customs gamma and X-ray scanners (such as VACIS) image a container's contents. Lead-lined or dense-packed hidden compartments and shielded containers are the real countermeasure the game assumes.

Game use: Hides illegal cargo from customs scans. Slot U. Marks (balance figures, not derived from the analogue):
- `smuggler1` Shielded Hold I: tech 2, size 1, mass 3, power -1, cost 7000; stealth +0.35.
- `smuggler2` Shielded Hold II: tech 3, size 2, mass 7, power -2, cost 23800; stealth +0.7.
In-game name: Shielded Hold (original).

## Hidden Compartment (family `compartment`)
Real analogue: Concealed smuggling compartments in road and sea freight (false walls, double floors) found by customs X-ray and density checks.

Customs services routinely find false walls, double floors and modified fuel tanks in freight. The tools are density meters, X-ray and gamma imaging, and fibre-optic scopes; a well-built compartment still passes a quick inspection, which is what the game models.

Game use: Keeps a few tonnes of cargo out of customs scans (ISL-39, design 8.5). Slot U. Marks (balance figures, not derived from the analogue; capacity in `content/data/world.ts` `LAW.compartments`, a scan finds it with chance `LAW.hiddenDetect`):
- `compartment1` Hidden Compartment I: tech 2, size 1, mass 2, power 0, cost 5500; hides 6 t.
- `compartment2` Hidden Compartment II: tech 3, size 2, mass 4, power 0, cost 18700; hides 18 t.
In-game name: Hidden Compartment (original).

## Probe Launcher (family `probes`)
Real analogue: Huygens probe (Cassini, 2005; 318 kg, about 2.5 h descent through Titan).

Huygens (Cassini mission, 2005) was a 318 kg probe that descended through Titan's atmosphere in about 2.5 hours and operated about 72 minutes on the surface. Surface probes give richer survey data.

Game use: Surface probes: richer survey data and safer expeditions. Slot U. Marks (balance figures, not derived from the analogue):
- `probes1` Probe Launcher I: tech 2, size 1, mass 4, power -2, cost 5200; probes +1.
- `probes2` Probe Launcher II: tech 3, size 2, mass 9, power -4, cost 17700; probes +2.
In-game name: Probe Launcher (original).

## Salvage Rig (family `salvage`)
Real analogue: Shuttle-era on-orbit servicing: Solar Max repair (STS-41-C, 1984) and Hubble servicing missions.

Shuttle servicing missions repaired Solar Max (STS-41-C, 1984) and Hubble (five missions, 1993 to 2009), capturing and working on a live satellite in orbit. Salvage rigs are the same idea applied to wrecks.

Game use: Cutters and grapples. More from wrecks and derelicts. Slot U. Marks (balance figures, not derived from the analogue):
- `salvage1` Salvage Rig I: tech 1, size 1, mass 5, power -2, cost 4000; salvage +1.
- `salvage2` Salvage Rig II: tech 2, size 2, mass 11, power -4, cost 13600; salvage +2.
In-game name: Salvage Rig (original).

## Core Drill (family `drill`)
Real analogue: Apollo Lunar Surface Drill (cores about 2-3 m deep) and Rosetta SD2 drill.

Apollo Lunar Surface Drill cores reached about 2 to 3 m deep. Rosetta's SD2 drill sampled comet 67P down to about 23 cm. A core drill anchors to the body and bores deep for ore.

Game use: Deep-core drilling when anchored to a large asteroid or landed at a dig site. Slot U. Marks (balance figures, not derived from the analogue):
- `drill1` Core Drill I: tech 2, size 1, mass 9, power -5, cost 5600; drill +1.
- `drill2` Core Drill II: tech 3, size 2, mass 20, power -9, cost 19050; drill +2.
- `drill3` Core Drill III: tech 4, size 3, mass 41, power -17, cost 56000; drill +3.
In-game name: Core Drill (original).

## Lift Compensator (family `grav`)
Real analogue: Apollo Lunar Module descent engine (about 45 kN, throttleable about 10-60%).

The Apollo Lunar Module's descent engine gave about 45 kN and could be throttled from about 10 to 60 percent of full thrust, the first throttleable crewed landing engine. A lift compensator is the game's version for high-gravity landings.

Game use: Allows landing on high-gravity worlds. Slot U. Marks (balance figures, not derived from the analogue):
- `grav1` Lift Compensator I: tech 2, size 1, mass 5, power -4, cost 4800; grav +1.
In-game name: Lift Compensator (original).

## Bulk Hold (family `bulkpod`)
Real analogue: Valemax dry-bulk carriers (about 400,000 dwt).

Valemax bulk carriers (Vale, about 400,000 dwt, about 362 m long) show the economics of very large simple holds: low cost per tonne, with no frills.

Game use: A bare hopper. A lot of hold for the price, and heavy. Slot U. Marks (balance figures, not derived from the analogue):
- `bulkpod1` Bulk Hold I: tech 1, size 1, mass 4, power +0, cost 900; cargo +25.
- `bulkpod2` Bulk Hold II: tech 2, size 2, mass 9, power +0, cost 3050; cargo +70.
- `bulkpod3` Bulk Hold III: tech 3, size 3, mass 18, power +0, cost 9000; cargo +190.
In-game name: Bulk Hold (original).

## Container Rack (family `container`)
Real analogue: ISO 20-foot container (TEU).

A 20-foot ISO container (TEU) is about 6.06 m by 2.44 m by 2.59 m, about 33 cubic metres, with a maximum gross mass of about 30 t. Standard sizes make loading and swapping fast.

Game use: Stacked standard boxes. Quick to load and swap. Slot U. Marks (balance figures, not derived from the analogue):
- `container1` Container Rack I: tech 1, size 1, mass 3, power +0, cost 1400; cargo +20.
- `container2` Container Rack II: tech 2, size 2, mass 7, power +0, cost 4750; cargo +55.
- `container3` Container Rack III: tech 3, size 3, mass 14, power +0, cost 14000; cargo +150.
In-game name: Container Rack (original).

## Closed-Loop Life Support (family `ecls`)
Real analogue: ISS environmental control and life support (oxygen generation, Sabatier, water recovery).

ISS environmental control and life support systems include an Oxygen Generation Assembly (water electrolysis), a Sabatier reactor that turns CO2 and hydrogen into water and methane, and a water recovery system that reclaimed about 98 percent of water by 2023.

Game use: Recycles air and water for a lot of berths. Slot U. Marks (balance figures, not derived from the analogue):
- `ecls1` Closed-Loop Life Support I: tech 2, size 1, mass 4, power -4, cost 3200; cabins +5.
- `ecls2` Closed-Loop Life Support II: tech 3, size 2, mass 9, power -8, cost 10900; cabins +12.
- `ecls3` Closed-Loop Life Support III: tech 4, size 3, mass 18, power -14, cost 32000; cabins +28.
In-game name: Closed-Loop Life Support (original).

## Bioregenerative Garden (family `bios`)
Real analogue: BIOS-3 (Krasnoyarsk, 1972) and ESA MELiSSA closed ecosystems.

BIOS-3 (Krasnoyarsk, 1972 to 1984) sealed up to three people in a 315 cubic metre facility with algae and wheat for months at a time; the longest stay was about 180 days. ESA's MELiSSA is a modern closed-loop ecosystem research programme.

Game use: A closed garden: some berths and a little extra hold. Slot U. Marks (balance figures, not derived from the analogue):
- `bios1` Bioregenerative Garden I: tech 2, size 1, mass 6, power -3, cost 3800; cabins +3, cargo +3.
- `bios2` Bioregenerative Garden II: tech 3, size 2, mass 13, power -6, cost 12900; cabins +8, cargo +6.
- `bios3` Bioregenerative Garden III: tech 4, size 3, mass 27, power -10, cost 38000; cabins +18, cargo +10.
In-game name: Bioregenerative Garden (original).

## Sleeper Pods (family `sleeper`)
Real analogue: Capsule hotels (Nakagin Capsule Tower, Tokyo, 1972).

The Nakagin Capsule Tower (Tokyo, 1972, Kisho Kurokawa) stacked 140 prefabricated capsules of about 2.3 m by 3.8 m by 2.1 m. Capsule hotels in Japan use the same idea for sleeping berths.

Game use: Stacked sleeping capsules. Many berths, little comfort. Slot U. Marks (balance figures, not derived from the analogue):
- `sleeper1` Sleeper Pods I: tech 1, size 1, mass 3, power -1, cost 2200; cabins +6.
- `sleeper2` Sleeper Pods II: tech 2, size 2, mass 7, power -2, cost 7500; cabins +16.
- `sleeper3` Sleeper Pods III: tech 3, size 3, mass 14, power -3, cost 22000; cabins +36.
In-game name: Sleeper Pods (original).

## Troop Berths (family `troop`)
Real analogue: Troop berthing on amphibious assault ships (Wasp class, about 1,700 troops).

Wasp-class amphibious assault ships carry about 1,700 Marines in dense troop berthing. The design is crowded and basic but fits the most people per square metre.

Game use: Bunks stacked to the deckhead. The most berths per credit. Slot U. Marks (balance figures, not derived from the analogue):
- `troop1` Troop Berths I: tech 1, size 1, mass 4, power -1, cost 1800; cabins +8.
- `troop2` Troop Berths II: tech 2, size 2, mass 9, power -2, cost 6100; cabins +20.
- `troop3` Troop Berths III: tech 3, size 3, mass 18, power -3, cost 18000; cabins +48.
In-game name: Troop Berths (original).

## Medical Bay (family `sickbay`)
Real analogue: Hospital ship USNS Mercy (1,000 beds).

USNS Mercy, a hospital ship, has 1,000 beds and 12 operating rooms. A smaller medical bay gives treatment spaces rather than mass berths.

Game use: Treatment rooms: a few berths and some hull repair. Slot U. Marks (balance figures, not derived from the analogue):
- `sickbay1` Medical Bay I: tech 2, size 1, mass 6, power -3, cost 4600; cabins +2, repair +0.5.
- `sickbay2` Medical Bay II: tech 3, size 2, mass 13, power -6, cost 15650; cabins +5, repair +0.9.
- `sickbay3` Medical Bay III: tech 4, size 3, mass 27, power -10, cost 46000; cabins +10, repair +1.5.
In-game name: Medical Bay (original).

## Manipulator Arm (family `arm`)
Real analogue: Canadarm2 (ISS, 17.6 m, handles up to 116 t).

Canadarm2 on the ISS is 17.6 m long, with seven joints, a mass of about 1,500 kg and can handle payloads up to about 116 t. It grapples visiting vehicles and moves modules.

Game use: A jointed arm for grabbing wrecks and cargo. Slot U. Marks (balance figures, not derived from the analogue):
- `arm1` Manipulator Arm I: tech 1, size 1, mass 4, power -3, cost 3400; salvage +1, tractor +80.
- `arm2` Manipulator Arm II: tech 2, size 2, mass 9, power -6, cost 11550; salvage +2, tractor +150.
- `arm3` Manipulator Arm III: tech 3, size 3, mass 18, power -10, cost 34000; salvage +3, tractor +260.
In-game name: Manipulator Arm (original).

## Harpoon Tether (family `harpoon`)
Real analogue: RemoveDEBRIS harpoon (2019) and Rosetta lander anchors.

RemoveDEBRIS (2019) fired a harpoon into a target panel in orbit as a debris-capture test. Rosetta's Philae lander carried anchoring harpoons (2014) which did not fire on touchdown.

Game use: A fired tether reels in cargo pods from a distance. Slot U. Marks (balance figures, not derived from the analogue):
- `harpoon1` Harpoon Tether I: tech 1, size 1, mass 3, power -1, cost 2600; tractor +300.
- `harpoon2` Harpoon Tether II: tech 2, size 2, mass 7, power -2, cost 8850; tractor +420.
- `harpoon3` Harpoon Tether III: tech 3, size 3, mass 14, power -3, cost 26000; tractor +560.
In-game name: Harpoon Tether (original).

## Rotary-Percussive Drill (family `rotary`)
Real analogue: Curiosity rotary-percussive drill (2012).

The Curiosity rover's rotary-percussive drill (2012) cuts holes about 1.6 cm wide and 6.5 cm deep for rock sample collection. It is small and light compared with a core drill.

Game use: A light drill for small outcrops. Weaker than a core drill. Slot U. Marks (balance figures, not derived from the analogue):
- `rotary1` Rotary-Percussive Drill I: tech 1, size 1, mass 5, power -3, cost 3800; drill +1.
- `rotary2` Rotary-Percussive Drill II: tech 2, size 2, mass 11, power -6, cost 12900; drill +1.6.
- `rotary3` Rotary-Percussive Drill III: tech 3, size 3, mass 23, power -10, cost 38000; drill +2.4.
In-game name: Rotary-Percussive Drill (original).

## Arc Furnace (family `smelter`)
Real analogue: Electric arc furnaces (steelmaking, about 100 t heats).

Electric arc furnaces melt scrap and ore in heats of about 100 t, using roughly 400 kWh per tonne of steel. They need very large electrical supplies, which is why the game rates the arc furnace as power-hungry.

Game use: Melts ore into alloy while you fly. Hungry for power. Slot U. Marks (balance figures, not derived from the analogue):
- `smelter1` Arc Furnace I: tech 2, size 1, mass 10, power -10, cost 7800; refine +1.
- `smelter2` Arc Furnace II: tech 3, size 2, mass 22, power -19, cost 26500; refine +2.
- `smelter3` Arc Furnace III: tech 4, size 3, mass 45, power -34, cost 78000; refine +3.
In-game name: Arc Furnace (original).

## Air-Breathing Scoop (family `abep`)
Real analogue: ESA air-breathing electric propulsion (DISCOVERER, RAM-EP) and atmospheric mining studies (NASA Glenn).

ESA's DISCOVERER and RAM-EP studies (about 2018 to 2021) examine air-breathing electric propulsion that collects residual atmosphere at very low Earth orbit (about 200 km) and ionises it as propellant. NASA Glenn studies looked at scooping gas from outer planet atmospheres.

Game use: Collects thin gas for fuel. Better than a plain scoop. Slot U. Marks (balance figures, not derived from the analogue):
- `abep1` Air-Breathing Scoop I: tech 2, size 1, mass 4, power -4, cost 4800; scoop +1.
- `abep2` Air-Breathing Scoop II: tech 3, size 2, mass 9, power -8, cost 16300; scoop +2.
- `abep3` Air-Breathing Scoop III: tech 4, size 3, mass 18, power -14, cost 48000; scoop +3.
In-game name: Air-Breathing Scoop (original).

## Ablative Heat Shield (family `heatshield`)
Real analogue: Avcoat (Apollo, Orion) and PICA-X (Dragon) ablative heat shields.

Apollo's Avcoat heat shield protected return at about 11 km/s. Orion's Exploration Flight Test 1 (2014) re-entered at about 8.9 km/s with Avcoat. PICA-X protects SpaceX Dragon. All are ablative and are consumed in use.

Game use: A burn-away shield for scorched worlds and star passes. Slot U. Marks (balance figures, not derived from the analogue):
- `heatshield1` Ablative Heat Shield I: tech 2, size 1, mass 7, power +0, cost 4600; heat +1.
- `heatshield2` Ablative Heat Shield II: tech 3, size 2, mass 15, power +0, cost 15650; heat +2.
- `heatshield3` Ablative Heat Shield III: tech 4, size 3, mass 32, power +0, cost 46000; heat +3.
In-game name: Ablative Heat Shield (original).

## Droplet Radiator (family `droplet`)
Real analogue: NASA liquid droplet radiator studies.

The NASA Liquid Droplet Radiator concept sprays hot liquid droplets through space and recollects them, with studies claiming up to about ten times lower mass than conventional panel radiators. It was tested on the ground only.

Game use: A spray of cooling droplets. Handles heat and speeds energy recovery. Slot U. Marks (balance figures, not derived from the analogue):
- `droplet1` Droplet Radiator I: tech 3, size 1, mass 3, power -2, cost 6000; heat +1, eregen +1.
- `droplet2` Droplet Radiator II: tech 4, size 2, mass 7, power -4, cost 20400; heat +2, eregen +2.
- `droplet3` Droplet Radiator III: tech 5, size 3, mass 14, power -7, cost 60000; heat +3, eregen +3.
In-game name: Droplet Radiator (original).

## Rotorcraft Scout (family `rotorcraft`)
Real analogue: Ingenuity Mars helicopter (2021).

Ingenuity (Mars, 2021) was a 1.8 kg helicopter that made 72 flights between 2021 and 2024, far exceeding its planned five. Rotorcraft give rapid, short-range survey and scouting.

Game use: Small flying scouts for surveys. Slot U. Marks (balance figures, not derived from the analogue):
- `rotorcraft1` Rotorcraft Scout I: tech 2, size 1, mass 3, power -2, cost 4400; probes +1.
- `rotorcraft2` Rotorcraft Scout II: tech 3, size 2, mass 7, power -4, cost 14950; probes +2.
- `rotorcraft3` Rotorcraft Scout III: tech 4, size 3, mass 14, power -7, cost 44000; probes +3.
In-game name: Rotorcraft Scout (original).

## Penetrator Darts (family `penetrator`)
Real analogue: Deep Space 2 penetrator microprobes (1999).

Deep Space 2 (1999) was a pair of 3.6 kg microprobes designed to hit Mars at about 200 m/s and penetrate up to about 1 m; contact was lost. Penetrators are cheap but hard to recover data from.

Game use: Cheap darts that drive into the ground and report. Slot U. Marks (balance figures, not derived from the analogue):
- `penetrator1` Penetrator Darts I: tech 1, size 1, mass 3, power -1, cost 3600; probes +1.
- `penetrator2` Penetrator Darts II: tech 2, size 2, mass 7, power -2, cost 12250; probes +2.
- `penetrator3` Penetrator Darts III: tech 3, size 3, mass 14, power -3, cost 36000; probes +2.5.
In-game name: Penetrator Darts (original).

## Landing Legs (family `legs`)
Real analogue: Apollo Lunar Module landing gear; Falcon 9 landing legs.

The Apollo Lunar Module landing gear used crushable aluminium honeycomb in its legs, designed for landing at up to about 3 m/s vertically. Falcon 9 landing legs are carbon-fibre and aluminium honeycomb, reused across flights.

Game use: Crushable legs for heavy-gravity landings. Slot U. Marks (balance figures, not derived from the analogue):
- `legs1` Landing Legs I: tech 1, size 1, mass 5, power +0, cost 2000; grav +1.
- `legs2` Landing Legs II: tech 2, size 2, mass 11, power +0, cost 6800; grav +1.5.
- `legs3` Landing Legs III: tech 3, size 3, mass 23, power +0, cost 20000; grav +2.
In-game name: Landing Legs (original).

## Fuel Bladder (family `bladder`)
Real analogue: Collapsible military fuel bladders (blivets).

Collapsible fuel bladders (military 'blivets', often 50,000 gallon sizes) store large volumes in a soft, cheap container, a common military logistics item.

Game use: A soft tank in a frame. A lot of fuel for the price. Slot C. Marks (balance figures, not derived from the analogue):
- `bladder1` Fuel Bladder I: tech 1, size 1, mass 7, power +0, cost 1100; fuel +4.
- `bladder2` Fuel Bladder II: tech 2, size 2, mass 15, power +0, cost 3750; fuel +8.
- `bladder3` Fuel Bladder III: tech 3, size 3, mass 32, power +0, cost 11000; fuel +13.
In-game name: Fuel Bladder (original).

## Cryogenic Tank (family `cryotank`)
Real analogue: Space Shuttle External Tank liquid-hydrogen tank.

The Space Shuttle External Tank held about 103,000 kg of liquid hydrogen in a tank of about 1,500 cubic metres, with spray-on foam insulation. Cryogenic tanks give large, light storage but lose propellant to boil-off.

Game use: Insulated tank for very cold propellant. Big and light. Slot C. Marks (balance figures, not derived from the analogue):
- `cryotank1` Cryogenic Tank I: tech 2, size 1, mass 5, power -1, cost 2600; fuel +5.
- `cryotank2` Cryogenic Tank II: tech 3, size 2, mass 11, power -2, cost 8850; fuel +9.
- `cryotank3` Cryogenic Tank III: tech 4, size 3, mass 23, power -3, cost 26000; fuel +14.
In-game name: Cryogenic Tank (original).

## Xenon Pressure Tank (family `xenon`)
Real analogue: Dawn spacecraft xenon tank (425 kg of xenon).

Dawn carried 425 kg of xenon, stored as a supercritical fluid at high pressure in a single tank. Xenon is dense, inert and ideal for electric propulsion, but a small tank holds little fuel.

Game use: A small high-pressure tank. Compact, little fuel. Slot C. Marks (balance figures, not derived from the analogue):
- `xenon1` Xenon Pressure Tank I: tech 2, size 1, mass 2, power +0, cost 2800; fuel +2.
- `xenon2` Xenon Pressure Tank II: tech 3, size 2, mass 4, power +0, cost 9500; fuel +3.5.
- `xenon3` Xenon Pressure Tank III: tech 4, size 3, mass 9, power +0, cost 28000; fuel +5.5.
In-game name: Xenon Pressure Tank (original).
