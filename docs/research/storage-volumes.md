# Storage volumes, free storage and property (ISL-148, Addendum E7)

Storage is measured in cubic metres (m³). Nothing is charged by time: the old daily rent and impound are gone. Every station gives 1,000 m³ free (Addendum E15.6); more space is bought once, as property. Real analogues appear only in this note; in-game names are original. Figures are balance-oriented but start from real bulk densities and real dimensions.

Volume of a commodity is `1000 / density` m³ per tonne. Volume of a module is `mass × 1000 / density` m³ (module mass is in tonnes), never less than 0.5 m³. Volume of a parked ship is its hangar footprint by size class.

## Commodity bulk density (kg/m³, packed or crated as shipped)

Sources: bulk-density tables for dry goods and shipping stowage factors (the "stowage factor" a freight forwarder uses is exactly m³ per tonne).

- `food` 700: grain, flour and packaged rations stow at 650 to 800 kg/m³.
- `water` 1000: water.
- `biologics` 600: crated live and fresh produce with air gaps and cooling.
- `textiles` 300: baled cloth, 200 to 400 kg/m³ pressed.
- `medicine` 500: boxed pharmaceuticals.
- `ferrous` 2400: iron ore in bulk, 2,100 to 2,600 kg/m³ (hematite is denser, pellets lighter).
- `rareearth` 2000: mixed rare-earth concentrates, about 1,800 to 2,200 kg/m³.
- `ice` 600: crushed ice in a hold, about 600 kg/m³ (solid ice is 917).
- `crystal` 1500: cut and raw crystal in padded crates, between quartz (2,650) and its packaging.
- `alloys` 3500: ingots and billets stacked with gaps (steel 7,850, aluminium 2,700, so a mixed rack lands near 3,500).
- `helium`: 60: liquid helium-3 is about 59 kg/m³, so a tonne takes about 17 m³ even cold.
- `polymers` 600: plastic pellets, 550 to 700 kg/m³.
- `machinery` 400: crated machinery ships at 300 to 500 kg/m³ because of the voids.
- `electronics` 250: boxed electronics, very low density.
- `luxuries` 200: boxed consumer goods, furniture and fashion, about 150 to 250 kg/m³.
- `arms` 350: crated small arms and ammunition boxes.
- `relics` 800: padded cases around dense artefacts.
- `glint` 500: a powder stowed in drums.
- `blackice` 1000: cryogenic cores packed in insulated casks.

## Module density (kg/m³ installed, housing and packing included)

A module's mass is its dry mass in tonnes (the `mass` field). Density turns it into the room it needs.

- `slot W` 1200: weapon mounts are dense machinery in a housing; a railgun with its capacitors is 1,000 to 1,500 kg/m³.
- `slot T` 1000: turrets add a rotating ring and the empty room they sweep.
- `slot D` 2000: armour plate and shield emitters are dense; armour steel is 7,850 and ceramic 3,900, installed with backing.
- `slot C` 900: reactors, drives and tuners include coolant loops and clearance.
- `slot U` 600: utility gear is mostly empty racks and work room.
- `family cargo` 150: pressurised pods are mostly empty volume; a cargo module carries its own mass in goods at about 150 kg/m³ of shell and fittings.
- `family bulkpod` 150: unpressurised bulk pods, the same logic.
- `family container` 150: standard container (a 40 ft container weighs 3.9 t empty and is 67 m³, about 60 kg/m³; we use 150 to include the rack).
- `family tank` 300: propellant tanks, density between propellant (about 1,000) and the empty shell.
- `family cryotank` 300: insulated tanks with boil-off margins.
- `family rmtank` 300: reaction-mass tanks.
- `family bladder` 200: flexible tanks, lightest of all.

## Fabricated items (m³ per unit, crated as shipped)

Job items from `src/content/jobs.ts`. One unit is one crate or kit. Analogues are the same as in `docs/research/jobs.md`.

- `item ammo-pack` 0.4: a linked-belt cassette crate of 20-30 mm rounds, about 0.4 m³ (a 1 m × 0.8 m × 0.5 m ammunition crate).
- `item missile-pack` 2.5: one canistered missile with rail; a Mk 41 cell is about 0.65 × 0.65 × 7 m, a smaller seeker round about 2.5 m³ crated.
- `item drone-pack` 1.2: a folded loitering drone in a transit canister (Switchblade-class canisters are well under 0.1 m³; the game packs the workshop charge and cradle too).
- `item repair-parts` 0.8: a pallet of ORU-style plating, seals and wiring looms; one standard pallet is about 1.2 × 1.0 × 0.8 m, roughly 1 m³.
- `item outpost-kit` 40: flat-pack pad, tent hab and stakes; about one 20 ft container (33 m³) with margin.
- `item station-kit` 220: a core frame and docking lights; Zarya-class cores are far larger when assembled, but ship folded, here about six 40 ft containers' worth of flat-pack.
- `item gate-kit` 900: frame and coils; ITER toroidal field coils are about 9 m × 17 m, so a kit of coils and frame is several hundred m³ crated.

## Ship hangar footprint (m³ by size class)

Bounding box plus working clearance of a typical hull of the class. Analogues: an F-16 occupies about 15 × 10 × 5 m (750 m³ box), a corvette about 60 × 15 × 12 m, a frigate about 130 × 20 × 15 m, a cruiser about 180 × 25 × 20 m, a battleship about 260 × 40 × 30 m and a capital ship about 400 × 80 × 60 m. The game uses smaller, rounded figures so a 1,000 m³ free store holds one fighter.

- `class 1` 300: fighter.
- `class 2` 1500: corvette.
- `class 3` 6000: frigate.
- `class 4` 25000: cruiser.
- `class 5` 100000: battleship.
- `class 6` 400000: capital.

## Property (one-time purchase, sells back for 70%)

Prices are `m³ × price per m³ × site factor × economy factor`, rounded. Real analogue: commercial storage costs more per m³ for small private units (a self-storage unit) than for a bulk warehouse, and berth rights cost least per m³ at scale.

- `hangar` 2,500 m³ at 6 cr/m³: a private bay (self-storage logic).
- `warehouse` 25,000 m³ at 3 cr/m³: racked bulk storage.
- `berth` 120,000 m³ at 1.5 cr/m³: a docking cradle big enough for a battleship.

The sell-back fraction is `sellFraction` 0.7 of the price paid, so a lot never pays back more than it cost and prices shifting with the economy cannot be exploited by buying and selling.

### Site factor (what kind of site)

- `site station` 1, `site orbital` 1: baseline.
- `site port` 0.8: lower-cost surface ports.
- `site city` 1.5: land inside a city is expensive.
- `site outpost` 0.5: frontier space is cheap.

### Economy factor (the station's economy; richer hubs charge more for floor space)

- `econ trade` 1.3, `econ hightech` 1.25, `econ tourism` 1.2, `econ research` 1.1, `econ industrial` 1, `econ refinery` 0.95, `econ military` 0.9, `econ agri` 0.85, `econ mining` 0.8, `econ pirate` 0.75, `econ colony` 0.7.

## Placement (for later windows and walkable warehouses)

Each stored stack may carry an optional placement `{ lot, x, y, z, rot }` (metres inside a lot or the free storage, yaw in degrees), keyed by item key (`c:<commodity>`, `m:<module>`, `s:<shipId>`). It is cosmetic and never changes capacity; it exists for the drag-and-drop windows (E-D1) and walkable warehouses (E8).
