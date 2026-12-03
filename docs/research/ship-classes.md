# Ship classes at real sizes (ISL-146, addendum E9)

Every authored hull belongs to one of eighteen classes (`SHIP_CLASSES` and `HULL_CLASS` in `src/content/data/shipClasses.ts`). A class carries the real-world bands a hull of that class stands for: overall length, full-load mass, crew, cargo, and prose on armament, drive and what the hold is for. The bands are read at the hull's position inside its hull-point band (`hullLengthM`, `hullCrew`, `hullMassT`), so a 1,050-point frigate reads as a shorter, lighter ship than a 1,900-point one. Figures are rough ("about") and come from the vessels listed under each class; the length is the ship's physical length in flight (ISL-147: the sim collides and the renderer draws at `hullLengthM`; see `scaling.md`, "Ship sizes").

The hull ids, hull points, mount tiers and size classes of the existing hulls are untouched. The class is a map on top of them, so saves and the per-hull research notes (`hulls-*.md`) keep working. The validator checks every base hull has a class, that its size class lies inside the class's band and that its role is one the class is made of.

Addendum E9 sketched wider bands for the biggest classes (battleships to 500 m, cruisers to 300 m). Those exceed any ship that was built: the largest battleship, Yamato, was 263 m and the Kirov battlecruisers 252 m. The table below keeps to real vessels; the XL and capital size variants (`SIZE_MUL` in `shipMakers.ts`) are where the game-only sizes above the real bands live.

## Summary

| id | Class | Group | Length (m) | Mass (t) | Crew | Size classes | Roles |
|---|---|---|---|---|---|---|---|
| `fighter` | Fighter | warship | 15-25 | 10-35 | 1-2 | 1 | war |
| `corvette` | Corvette | warship | 45-90 | 300-2,000 | 20-65 | 2 | war |
| `frigate` | Frigate | warship | 100-140 | 3,000-7,000 | 120-200 | 3 | war |
| `destroyer` | Destroyer | warship | 150-180 | 7,000-10,000 | 150-330 | 3-4 | war |
| `cruiser` | Cruiser | warship | 170-250 | 9,000-28,000 | 300-750 | 4-5 | war |
| `battlecruiser` | Battlecruiser | warship | 240-270 | 28,000-47,000 | 1,300-1,500 | 4-6 | war |
| `battleship` | Battleship | warship | 220-270 | 35,000-72,000 | 1,500-2,800 | 5-6 | war |
| `carrier` | Carrier | warship | 250-340 | 40,000-100,000 | 1,600-5,500 | 5-6 | war |
| `bulk` | Bulk hauler | hauler | 100-300 | 5,000-200,000 | 12-25 | 2-6 | trade |
| `container` | Container ship | hauler | 130-400 | 10,000-230,000 | 13-25 | 1-6 | trade |
| `tanker` | Tanker | hauler | 180-380 | 50,000-320,000 | 20-30 | 2-6 | trade |
| `ore` | Ore carrier | hauler | 180-362 | 30,000-400,000 | 20-32 | 2-6 | mine, trade |
| `liner` | Liner | hauler | 20-350 | 100-150,000 | 2-1,300 | 1-6 | civ, trade |
| `tug` | Tug | hauler | 25-90 | 300-5,000 | 4-25 | 1-3 | trade |
| `mining` | Mining ship | industrial | 15-230 | 300-60,000 | 1-120 | 1-6 | mine |
| `survey` | Survey ship | industrial | 15-130 | 10-15,000 | 1-90 | 1-4 | explore |
| `salvage` | Salvage and lift ship | industrial | 30-275 | 500-120,000 | 10-60 | 1-6 | trade, civ |
| `support` | Support ship | industrial | 40-280 | 1,000-70,000 | 20-1,300 | 1-6 | civ, explore, trade |

Mass is full-load displacement for warships and deadweight tonnage (cargo plus fuel and stores) for merchant hulls, since that is the figure the industry quotes; both are "how much ship" and the table does not mix them inside one class.

## Warships

### `fighter` - Fighter
Real analogues: F-15 Eagle (19.4 m, 30.8 t max take-off, crew 1), Su-27 (21.9 m, 30.5 t, crew 1), F/A-18 Hornet (17.1 m, 23.5 t, crew 1-2).
Armament: one cannon and 6-10 missiles on wing and belly stations. Drive: two afterburning turbofans; in the game a fighter has two main nozzles and no hab. Cargo: none beyond ammunition and fuel. Crew of one or two; the game draws the canopy as the glass on the nose.

### `corvette` - Corvette
Real analogues: Visby class (72 m, 640 t, crew 43), Braunschweig class (89 m, 1,840 t, crew 65), Hamina class (51 m, 250 t, crew 26).
Armament: one 57-76 mm gun, 4-8 anti-ship missiles, a point-defence mount. Drive: diesels or gas turbines for 30-40 knots. Stores for two to three weeks; patrol corvettes carry a boat bay. Crew 20-65.

### `frigate` - Frigate
Real analogues: Type 23 (133 m, 4,900 t, crew 185), Oliver Hazard Perry (138 m, 4,100 t, crew 176), Fridtjof Nansen (134 m, 5,100 t, crew 120).
Armament: one 76-127 mm gun, 16-32 vertical launch cells, torpedoes, a helicopter. Drive: combined diesel-electric and gas turbine, 28-30 knots. Stores for 30-45 days, a hangar and flight deck aft. The frigate is the class the distinctness test renders for every manufacturer, because it is the smallest hull on which every grammar feature (hab, radiators, fins, engine layout) appears.

### `destroyer` - Destroyer
Real analogues: Arleigh Burke (155 m, 9,200 t, crew 300), Type 45 (152 m, 8,000 t, crew 190), Sovremenny (156 m, 8,000 t, crew 350).
Armament: one or two 127 mm guns, 48-96 vertical cells, point defence, torpedoes. Drive: four gas turbines, about 100,000 shp, 30+ knots. Stores for 45 days and two helicopters. In hull points the class straddles size classes 3 and 4, as a modern destroyer is bigger than a Second World War cruiser.

### `cruiser` - Cruiser
Real analogues: Ticonderoga (173 m, 9,800 t, crew 330), Kirov (252 m, 28,000 t, crew 710), Slava (186 m, 11,500 t, crew 480).
Armament: 122 vertical cells and two 127 mm guns on the Ticonderoga; heavy anti-ship missiles with a large point-defence fit on the Russian ships. Drive: gas turbines or nuclear steam, 30+ knots. Stores for 60 days, two helicopters and room for a flag staff.

### `battlecruiser` - Battlecruiser
Real analogues: HMS Hood (262 m, 47,000 t, crew 1,400), Alaska class (246 m, 34,000 t, crew 1,500), Scharnhorst (235 m, 38,000 t, crew 1,700).
Armament: eight or nine 305-381 mm guns in three or four turrets, a secondary battery, light armour for the size. Drive: steam turbines, 28-33 knots: battleship guns at cruiser speed. About 9,000 t of oil fuel and magazines for a long cruise.

### `battleship` - Battleship
Real analogues: Iowa class (270 m, 57,000 t, crew 2,700), Yamato (263 m, 72,000 t, crew 2,500), Bismarck (251 m, 50,000 t, crew 2,100).
Armament: eight or nine 380-460 mm main guns, 12-20 secondary guns, around a hundred light anti-aircraft barrels, 300-400 mm belt armour. Drive: steam turbines of 150,000-212,000 shp, 27-33 knots. Magazines for 1,000+ heavy shells and two months of stores.

### `carrier` - Carrier
Real analogues: Nimitz class (333 m, 100,000 t, crew 5,000+ with the air wing), Queen Elizabeth class (284 m, 65,000 t, crew 1,600), Charles de Gaulle (262 m, 42,000 t, crew 1,950).
Armament: self-defence missiles and point defence only; the air wing of 40-90 aircraft is the weapon. Drive: nuclear steam or gas turbines, 25-30+ knots. Aviation fuel for the wing, ordnance magazines and three months of stores. The grammar shows the hangar as lit bay doors along both flanks.

## Haulers

### `bulk` - Bulk hauler
Real analogues: Handysize bulk carrier (150-200 m, 28,000-40,000 dwt, crew 20), Capesize (290 m, 180,000 dwt, crew 22).
No armament. One slow-speed two-stroke diesel on one screw, 12-15 knots. Dry bulk in five to nine open holds: ore, grain, coal, aggregates. Crews are tiny for the tonnage, which is why the class's crew band barely moves across a forty-fold mass range.

### `container` - Container ship
Real analogues: feeder ship (130-200 m, 1,000-3,000 TEU, crew 15), ultra-large container vessel (400 m, 24,000 TEU, 230,000 dwt, crew 25).
No armament (some armed merchantmen of both world wars carried a light gun battery). One or two slow-speed diesels, 18-25 knots. Standard boxes in cells below deck and stacked above it. Most of the game's trade hulls map here, from the small `tern` and `pigeon` up to the `grandcharter`.

### `tanker` - Tanker
Real analogues: Handymax product tanker (180 m, 50,000 dwt, crew 22), VLCC (330 m, 300,000 dwt, crew 28).
No armament. One slow-speed diesel, 14-16 knots. Crude or product liquids in 12-18 segregated tanks under an inert-gas blanket. The grammar draws the tanks as cylinders along the flanks.

### `ore` - Ore carrier
Real analogues: Valemax (362 m, 400,000 dwt, crew 30), Great Lakes 1,000-footers (305 m, 70,000 t, crew 25).
No armament. One slow-speed diesel, 14-15 knots; lakers add bow and stern thrusters for the locks. Dense ore in short deep holds; the lakers unload themselves by boom. The `laker` hull is named for the second analogue.

### `liner` - Liner
Real analogues: Queen Mary 2 (345 m, 149,000 GT, crew 1,250, 2,600 passengers), an expedition ship (120 m, 10,000 GT, crew 100), and at the small end a Cessna 172 (8 m, 1 t, 4 seats) for the air-taxi class of hull.
No armament (converted liners took 150 mm guns as auxiliary cruisers). Diesel-electric with podded drives, 22-30 knots; the small craft one or two turbofans. People and their baggage, mail and parcels. The band is wide because the role is: the `skiff` and the `grandtour` are both liners.

### `tug` - Tug
Real analogues: harbour tug (30 m, 500 t, crew 6, 70 t bollard pull), ocean-going tug (75 m, 4,000 t, crew 20, 200 t bollard pull).
No armament. Two diesels on azimuth thrusters: 60-200 t bollard pull, 12-15 knots. Towed or pushed loads: barges and casualties; deck cargo on anchor handlers.

## Industrial and auxiliary

### `mining` - Mining ship
Real analogues: Hidden Gem deep-sea mining vessel (228 m, 36,000 GT, crew 90), a trailing suction hopper dredger (130 m, 15,000 t, crew 30), and for the one-seat rigs a Caterpillar 797 haul truck (15 m, 600 t, crew 1).
No armament. Diesel-electric with dynamic positioning; the game shows the drills and processing stacks on the hull. Ore and concentrate in hoppers, with a processing plant aboard the large ones.

### `survey` - Survey ship
Real analogues: RRS Sir David Attenborough (129 m, 15,000 t, crew 30 plus 60 scientists), a coastal survey vessel (45 m, 800 t, crew 12), and for the small fast scouts the U-2 and Global Hawk (20-40 m span, crew 0-1).
No armament. Diesel-electric, quiet running, 12-15 knots; the aircraft types fly high and far. Instruments, sample stores, a moon pool and boat bays. The grammar gives every survey hull a sensor array.

### `salvage` - Salvage and lift ship
Real analogues: salvage tug (70 m, 3,000 t, crew 25), Dockwise Vanguard semi-submersible heavy-lift ship (275 m, 117,000 dwt, crew 40), a floating dry dock (200 m, 60,000 t lift).
No armament. Diesel-electric with dynamic positioning and ballast pumps, 12-14 knots. Casualties and other ships on a submersible deck or in a floating dock.

### `support` - Support ship
Real analogues: USNS Mercy hospital ship (272 m, 69,000 t, crew 1,200), a fleet replenishment oiler (200 m, 40,000 t, crew 150), a cable layer (140 m, 12,000 t, crew 60).
Self-defence point defence at most. Diesels or diesel-electric, 15-20 knots. Fuel, stores, hospital beds, workshops, cable or instruments: whatever the fleet needs. The grab-bag of the game's civilian and explorer hulls that are neither liners nor survey ships maps here.

## Variants: tech tier and size (addendum E9)

A manufacturer build (`makerHull` in `src/content/shipMakers.ts`) applies two axes to an authored base hull and is sold under a parseable id, `<base>~<maker>~m<tier><size>`, so a save needs only the id:

- **Mk I-V.** Each step above Mk II adds 7% hull, 5% drive and 4 power and multiplies the price by 1.3; Mk I is the budget build below the authored hull. The tier shows on the mesh: a Mk I has its plumbing run outside the hull, a Mk IV or V carries a sensor mast, a Mk V an armour belt, and greeble density rises with the tier. The tech requirement of the hull becomes max(base tech, tier).
- **S/M/L/XL/capital.** Hull, mass and cargo scale by 0.8/1/1.2/1.45/1.8; handling falls off as the 0.4 power of the inverse and price climbs as the 1.2 power. Each size step above M adds a utility or defence slot and a pair of flank pods on the mesh; S drops one. Capital is only offered on base hulls of size class 4 and up, so a fighter never becomes a capital ship.

The size class of a variant is recomputed from its hull points, so a `warden` built XL by a Mk IV yard can cross into size class 4 and be drawn with a size-class-4 drive cluster and greeble count.
